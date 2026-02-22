/**
 * ============================================================
 * HERGUARDIAN+ MASTER HARDWARE EMERGENCY TRIGGER SYSTEM
 * ============================================================
 * Handles: Hardware SOS → Global State → Cross-portal Alert
 * ============================================================
 */

import { getData, saveData, triggerSOS, addTimelineEvent, resolveSOS } from './localRTDB.js';
import { getCurrentUser } from './auth.js';

// ─────────────────────────────────────────────
// 1. GLOBAL EMERGENCY STATE KEY
// ─────────────────────────────────────────────
const EMERGENCY_STATE_KEY = 'herguardianEmergency'; // Keeping for legacy Fallback ONLY if backend dies
let _timerInterval = null;
let _timerSeconds = 0;

let _globalEmergencyState = { active: false, timestamp: null, lat: null, lng: null };
let _localLastTimestamp = null; // To prevent duplicate triggers

// ─────────────────────────────────────────────
// 2. EMERGENCY STATE MANAGER (Backend Snapshot)
// ─────────────────────────────────────────────
export function getEmergencyState() {
    return _globalEmergencyState;
}

function setEmergencyState(state) {
    // localstorage fallback
    localStorage.setItem(EMERGENCY_STATE_KEY, JSON.stringify(state));
}

function clearEmergencyState() {
    localStorage.setItem(EMERGENCY_STATE_KEY, JSON.stringify({ active: false, resolvedAt: Date.now() }));
}

// ─────────────────────────────────────────────
// 3. ACTIVATE EMERGENCY (Master Function)
// ─────────────────────────────────────────────
export function activateEmergency(triggerSource = 'manual', forcedCoords = null) {
    let user = getCurrentUser();

    if (!user) {
        user = { id: 'guest-demo', name: 'Demo User', role: 'user', email: 'demo@herguardian.com' };
        console.warn('[HardwareTrigger] No active session — using Demo User identity for simulation.');
    }

    const existing = getEmergencyState();
    if (existing.active) {
        console.warn('[HardwareTrigger] Emergency already active. Ignoring duplicate trigger.');
        return;
    }

    console.log(`🚨 [HardwareTrigger] Emergency ACTIVATED — Source: ${triggerSource}`);

    const requestLocation = (callback) => {
        if (forcedCoords) {
            callback(forcedCoords);
            return;
        }

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => callback({ lat: 12.93, lng: 77.53 }),
                () => callback({ lat: 12.93, lng: 77.53 })
            );
        } else {
            callback({ lat: 12.93, lng: 77.53 });
        }
    };

    requestLocation(async (location) => {
        const caseId = triggerSOS(user, location);

        addTimelineEvent(caseId, `SOS via ${triggerSource.toUpperCase()}`,
            `Emergency triggered via ${triggerSource}. Location: ${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`);

        // Force Backend Global Update
        try {
            await fetch('/api/emergency-trigger', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat: location.lat, lng: location.lng, caseId })
            });
        } catch (e) {
            console.error("Backend Sync Failed:", e);
        }

        const stateObj = {
            active: true,
            triggeredBy: triggerSource,
            triggeredAt: Date.now(),
            lat: location.lat,
            lng: location.lng,
            riskScore: 0,
            caseId,
            userName: user.name || 'User'
        };
        _globalEmergencyState = stateObj;
        _localLastTimestamp = stateObj.triggeredAt; // Sync local tracker

        window.dispatchEvent(new CustomEvent('emergencyActivated', { detail: stateObj }));
        _startTimer(caseId);
    });
}

// ─────────────────────────────────────────────
// 4. RESOLVE EMERGENCY
// ─────────────────────────────────────────────
export async function resolveEmergency() {
    const state = getEmergencyState();
    if (!state.active) return;

    console.log('[HardwareTrigger] Emergency RESOLVED.');

    if (state.caseId) {
        resolveSOS(state.caseId);
        addTimelineEvent(state.caseId, 'Emergency Resolved',
            `Incident resolved. Total response time: ${_formatTime(_timerSeconds)}.`);
    }

    try {
        await fetch('/api/emergency-resolve', { method: 'POST' });
    } catch (e) {
        console.error("Backend resolve sync failed:", e);
    }

    clearEmergencyState();
    _stopTimer();

    window.dispatchEvent(new CustomEvent('emergencyResolved', {
        detail: { resolvedAt: Date.now(), duration: _timerSeconds }
    }));
}

// ─────────────────────────────────────────────
// 5. HARDWARE TRIGGER LISTENERS
// ─────────────────────────────────────────────

export function listenForHardwareSOS_BLE() {
    if (!navigator.bluetooth) {
        console.warn('[HardwareTrigger] Bluetooth not supported. Using simulation mode.');
        return;
    }

    console.log('[HardwareTrigger] BLE trigger listener armed.');

    import('./bluetooth.js').then(({ connectGuardianBand }) => {
        connectGuardianBand(() => {
            console.log('🔵 [BLE] Hardware SOS signal received!');
            activateEmergency('bluetooth-band');
        });
    });
}

/**
 * 📡 CENTRALIZED BACKEND POLLING ENGINE
 */
export function startHardwarePolling() {
    console.log('[HardwareTrigger] 📡 Backend Cloud Sync Polling Engine Online.');

    const checkStatus = async () => {
        try {
            const response = await fetch('/api/emergency-status?t=' + Date.now());
            if (!response.ok) return;

            const data = await response.json();
            _globalEmergencyState = data;

            // Trigger SOS if New Timestamp detected
            if (data.active === true && data.timestamp !== _localLastTimestamp) {
                _localLastTimestamp = data.timestamp;
                console.log('🚨 [HardwareTrigger] Sync: Centralized Emergency Active Detected.');

                const stateObj = {
                    active: true,
                    triggeredBy: 'network',
                    triggeredAt: data.timestamp,
                    lat: data.lat,
                    lng: data.lng,
                    location_history: data.location_history || [],
                    caseId: 'global-' + data.timestamp,
                    userName: data.userName || 'User'
                };

                window.dispatchEvent(new CustomEvent('emergencyActivated', { detail: stateObj }));
                if (!_timerInterval) _startTimer(stateObj.caseId);
            }
            // Detect location shift during active emergency
            else if (data.active === true && (data.lat !== _globalEmergencyState.lat || data.lng !== _globalEmergencyState.lng)) {
                window.dispatchEvent(new CustomEvent('emergencyLocationUpdated', { detail: data }));
            }
            else if (data.active === false && data.timestamp !== _localLastTimestamp) {
                if (_localLastTimestamp !== null) {
                    console.log('✅ [HardwareTrigger] Sync: Centralized Emergency Resolved Detected.');
                    window.dispatchEvent(new CustomEvent('emergencyResolved', { detail: data }));
                    _stopTimer();
                }
                _localLastTimestamp = data.timestamp;
            }
        } catch (e) { }
    };

    checkStatus();
    setInterval(checkStatus, 3000);
}

export function simulateHardwareTrigger() {
    console.log('🔧 [SIMULATION] Hardware SOS simulated.');
    activateEmergency('hardware-simulation');
}

window.simulateHardwareTrigger = simulateHardwareTrigger;
window.resolveEmergency = resolveEmergency;
window.activateEmergency = activateEmergency;

// ─────────────────────────────────────────────
// 6. LEGACY STORAGE EVENT LISTENER DEPRECATED
// ─────────────────────────────────────────────

// ─────────────────────────────────────────────
// 7. RESPONSE TIMER ENGINE
// ─────────────────────────────────────────────
function _startTimer(caseId) {
    _timerSeconds = 0;
    _stopTimer();

    _timerInterval = setInterval(() => {
        _timerSeconds++;
        const formatted = _formatTime(_timerSeconds);

        document.querySelectorAll('[data-emergency-timer]').forEach(el => {
            el.innerText = formatted;
        });

        window.dispatchEvent(new CustomEvent('emergencyTick', {
            detail: { seconds: _timerSeconds, formatted, caseId }
        }));
    }, 1000);
}

function _stopTimer() {
    if (_timerInterval) {
        clearInterval(_timerInterval);
        _timerInterval = null;
    }
}

function _formatTime(s) {
    const h = Math.floor(s / 3600).toString().padStart(2, '0');
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${h}:${m}:${sec}`;
}

export { _formatTime };
