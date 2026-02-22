import { getCurrentUser } from './auth.js';
import { triggerSOS, updateEmergencyLocation, resolveSOS, onDataChange } from './localRTDB.js';

let watchId = null;
let activeEmergencyId = null;
let isEmergency = false;
let lastUpdateTimestamp = 0;
let tabActive = true;

// UI Elements
const sosBtn = document.getElementById('sos-btn');
const resolveBtn = document.getElementById('resolve-sos-btn');
const locationStatus = document.getElementById('location-status');
const statusText = document.getElementById('status-text');
const statusCard = document.getElementById('main-status-card');
const scoreCircle = document.getElementById('score-circle');
const timelineContainer = document.getElementById('dashboard-timeline');
const floatCard = document.getElementById('floating-location-card');
const locLat = document.getElementById('loc-lat');
const locLng = document.getElementById('loc-lng');
const locSpd = document.getElementById('loc-spd');
const locAcc = document.getElementById('loc-acc');

export function initEmergencyEngine() {
    console.log("🚀 Emergency Engine Framework Online");

    const user = getCurrentUser();
    if (!user) return; // Silent return if not logged in

    // 1. Geolocation Tracking on Load
    startLocationTracking(user);

    // 2. Listen for Activity Timeline Sync
    onDataChange((data) => {
        if (!timelineContainer) return;

        // Filter events related to this user's active emergency
        const relevantEvents = data.timeline.filter(e => !activeEmergencyId || e.emergencyId === activeEmergencyId);

        timelineContainer.innerHTML = '';
        if (relevantEvents.length === 0) {
            timelineContainer.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem; text-align: center; margin-top: 1rem;">No tracking operations logged.</p>';
        } else {
            relevantEvents.slice().reverse().forEach(event => {
                const div = document.createElement('div');
                div.style.padding = '10px';
                div.style.background = 'rgba(255,255,255,0.03)';
                div.style.borderRadius = '8px';
                div.style.borderLeft = '3px solid ' + (event.event.includes('Resolved') ? 'var(--teal)' : 'var(--red-glow)');
                div.innerHTML = `
                    <div style="font-weight: bold; font-size: 0.85rem; color: ${event.event.includes('Resolved') ? 'var(--teal)' : 'var(--red-glow)'};">${event.event}</div>
                    <div style="font-size: 0.8rem; color: var(--text-secondary);">${event.details}</div>
                    <div style="font-size: 0.7rem; color: var(--text-muted);">${new Date(event.timestamp).toLocaleTimeString()}</div>
                `;
                timelineContainer.appendChild(div);
            });
        }

        // Auto-resolve if police resolved it
        if (activeEmergencyId && data.emergencies[activeEmergencyId]?.status === 'resolved') {
            deactivateEmergency();
        }
    });

    // 3. Tab Visibility Logic (Performance)
    document.addEventListener("visibilitychange", () => {
        tabActive = !document.hidden;
        if (!tabActive) console.log("⏸️ Tracking paused (Tab Inactive)");
        else console.log("▶️ Tracking resumed");
    });

    // 4. Safety Zone Warning (Fired from Map.js)
    let lastZoneState = null;
    let nightAlertShown = false;

    window.addEventListener('safetyZoneChange', (e) => {
        if (isEmergency) return; // Ignore risk zones during actual active emergency

        const data = e.detail;
        if (!data || !data.riskLevel) return; // Wait for full engine boot

        const currentZone = data.riskLevel; // "High Risk", "Medium Risk", "Low Risk"
        const safetyScorePercent = data.safetyScore; // 100 to 0
        const isNight = data.isNight;

        // Auto Night Alert specific check
        if (isNight && currentZone === 'High Risk' && !nightAlertShown) {
            nightAlertShown = true;
            // Native highly-visible dialog
            alert("🛑 HIGH RISK ALERT\n\nYou are entering a Red Zone at Night.\nStaying alert or calling a Guardian is recommended.");
        }

        if (currentZone !== lastZoneState) {
            lastZoneState = currentZone;

            let textColor, borderColor, boxColor, toastMsg;

            if (currentZone === 'High Risk') {
                statusText.innerText = 'HIGH RISK AREA';
                textColor = 'var(--red-glow)';
                borderColor = 'var(--red-dim)';
                boxColor = 'rgba(255, 77, 109, 0.5)';
                toastMsg = '⚠ You are in a High Risk Zone. Be alert.';
            } else if (currentZone === 'Medium Risk') {
                statusText.innerText = 'MODERATE RISK';
                textColor = '#f97316'; // Orange
                borderColor = 'rgba(249, 115, 22, 0.4)';
                boxColor = 'rgba(249, 115, 22, 0.3)';
                toastMsg = '⚠ Moderate Risk Area.';
            } else {
                statusText.innerText = 'READY (SAFE ZONE)';
                textColor = 'var(--teal)';
                borderColor = 'var(--teal-dim)';
                boxColor = 'var(--teal-glow)';
                toastMsg = 'Safe Zone Entered.';
                nightAlertShown = false; // Reset night alert if we leave high risk
            }

            statusText.style.color = textColor;
            if (scoreCircle) {
                scoreCircle.style.color = textColor;
                scoreCircle.style.borderColor = borderColor;
                scoreCircle.style.boxShadow = `0 0 20px ${boxColor}`;
                scoreCircle.innerText = `${safetyScorePercent}%`;
            }

            // Show localized warning toast
            if (currentZone !== 'Low Risk') {
                const toast = document.createElement('div');
                toast.className = 'risk-toast';
                toast.innerHTML = toastMsg;
                toast.style.cssText = `position:fixed; bottom:20px; left:50%; transform:translateX(-50%); background:${textColor}; color:#fff; padding:12px 24px; border-radius:30px; z-index:9999; font-weight:bold; box-shadow:0 0 20px ${boxColor}; font-size: 0.9rem; transition: opacity 0.5s;`;
                document.body.appendChild(toast);

                setTimeout(() => {
                    toast.style.opacity = '0';
                    setTimeout(() => toast.remove(), 500);
                }, 4000);
            }
        } else {
            // Just update score dynamically as we move within the same broad zone
            if (scoreCircle) scoreCircle.innerText = `${safetyScorePercent}%`;
        }
    });

    window.triggerSOSManually = () => {
        if (isEmergency) return;
        window.switchTab('emergency'); // force tab switch

        // Dispatch to central hardwareTrigger to ensure global sync
        if (window.activateEmergency) {
            window.activateEmergency('manual');
        } else {
            console.error('Core Emergency API unavailable.');
        }
    };

    if (resolveBtn) {
        resolveBtn.addEventListener('click', () => {
            if (activeEmergencyId) {
                resolveSOS(activeEmergencyId);
            }
            if (window.resolveEmergency) {
                window.resolveEmergency();
            } else {
                deactivateEmergency(); // Fallback
            }
            window.switchTab('dashboard');
        });
    }

    // 5. Global State Sync (Hardware/Cross-portal triggers)
    window.addEventListener('emergencyActivated', (e) => {
        const state = e.detail;
        if (!isEmergency) {
            console.log('🔗 Syncing state: Emergency activated elsewhere.');

            // If the trigger provided coordinates (like ESP32), jump to them
            const coords = {
                latitude: state.lat || 12.93,
                longitude: state.lng || 77.53
            };

            triggerEmergencyFlow(user, coords, state.caseId);
        }
    });

    window.addEventListener('emergencyResolved', () => {
        if (isEmergency) {
            console.log('🔗 Syncing state: Emergency resolved elsewhere.');
            deactivateEmergency();
        }
    });

    // Handle existing emergency state on load
    if (window.getEmergencyState) {
        const existingState = window.getEmergencyState();
        if (existingState && existingState.active) {
            console.log('🔗 Booting into Active Emergency State.');
            const coords = {
                latitude: existingState.lat || 12.93,
                longitude: existingState.lng || 77.53
            };
            triggerEmergencyFlow(user, coords, existingState.caseId);
        }
    }
}

function startLocationTracking(user) {
    const gpsStatusBadge = document.getElementById('gps-status-badge');
    const emergencyLocStatus = document.getElementById('emergency-loc-status');
    const liveCoordsDisplay = document.getElementById('live-coords-display');

    if (!navigator.geolocation) {
        console.warn("Geolocation API unavailable. Ensure HTTPS or localhost.");
        if (gpsStatusBadge) {
            gpsStatusBadge.style.display = 'flex';
            gpsStatusBadge.innerHTML = '⚠ Location requires HTTPS or localhost';
            gpsStatusBadge.style.background = 'rgba(255, 77, 109, 0.2)';
            gpsStatusBadge.style.color = 'var(--text-primary)';
        }

        // Feed mock data so map initializes even on failure!
        if (window.MapController) window.MapController.updateUserLocation(12.93, 77.53, 10, 0);
        return;
    }

    // Show initial awaiting message
    if (gpsStatusBadge) {
        gpsStatusBadge.style.display = 'flex';
        gpsStatusBadge.innerHTML = 'Scanning for satellites...';
    }

    watchId = navigator.geolocation.watchPosition(
        (pos) => {
            if (!tabActive) return; // Pause if inactive

            let { latitude, longitude, accuracy, speed } = pos.coords;
            const now = Date.now();

            // Override location for Demo when in Emergency
            if (isEmergency) {
                latitude = 12.93;
                longitude = 77.53;
            }

            // Throttle Map & DB updates
            const throttleTime = isEmergency ? 3000 : 8000;
            if (now - lastUpdateTimestamp < throttleTime) return;
            lastUpdateTimestamp = now;

            // 1. Update UI Telemetry
            if (floatCard) floatCard.style.display = 'block';
            if (locLat) locLat.innerText = latitude.toFixed(5);
            if (locLng) locLng.innerText = longitude.toFixed(5);
            if (locAcc) locAcc.innerText = Math.round(accuracy) + ' m';
            if (locSpd) locSpd.innerText = speed ? Math.round(speed) + ' m/s' : '0 m/s';

            if (liveCoordsDisplay) liveCoordsDisplay.innerHTML = `Lat: ${latitude.toFixed(5)} <br> Lng: ${longitude.toFixed(5)}`;

            if (gpsStatusBadge && !isEmergency) {
                gpsStatusBadge.innerHTML = `📍 GPS Active`;
            }

            // 2. Dispatch to MapController (Draw Trail & Marker)
            if (window.MapController) {
                window.MapController.updateUserLocation(latitude, longitude, accuracy, speed);
            }

            // 3. Dispatch to RTDB and Backend if in Emergency
            if (isEmergency && activeEmergencyId) {
                updateEmergencyLocation(activeEmergencyId, { lat: latitude, lng: longitude });

                // Sync to Central Backend for Cross-Portal Visibility
                fetch('/api/emergency-update', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ lat: latitude, lng: longitude })
                }).catch(e => console.error("Location sync failed:", e));

                if (emergencyLocStatus) {
                    emergencyLocStatus.style.display = 'flex';
                    emergencyLocStatus.innerHTML = `📍 TRANSMITTING: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
                }
            }
        },
        (err) => {
            console.error("GPS Error:", err);
            let errMsg = '⚠ Location Error';
            if (err.code === err.PERMISSION_DENIED) errMsg = '⚠ Location Permission Denied';
            else if (err.code === err.TIMEOUT) errMsg = '⚠ Location Request Timeout';

            if (gpsStatusBadge) gpsStatusBadge.innerHTML = errMsg;

            // Feed mock data so map initializes even on failure!
            if (window.MapController) window.MapController.updateUserLocation(12.93, 77.53, 10, 0);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
}

function triggerEmergencyFlow(user, coords, existingCaseId = null) {
    isEmergency = true;
    const location = { lat: coords.latitude, lng: coords.longitude };

    // Core Engine Call
    activeEmergencyId = existingCaseId || triggerSOS(user, location);

    // Map Engine Call
    if (window.MapController) window.MapController.setEmergencyMode(true);

    // UI Updates
    const mainSosBtn = document.getElementById('sos-btn-main');
    if (mainSosBtn) {
        mainSosBtn.classList.add('active');
        mainSosBtn.innerHTML = "SOS ACTIVE";
    }
    const quickSosBtn = document.getElementById('sos-btn-quick');
    if (quickSosBtn) quickSosBtn.innerHTML = "🚨 ACTIVE";

    if (resolveBtn) resolveBtn.style.display = 'block';

    document.body.classList.add('emergency-mode');
    if (statusCard) statusCard.classList.add('emergency-active-ui');
    if (statusText) {
        statusText.innerText = 'CRITICAL ALERT';
        statusText.className = 'status-emergency';
    }

    if (scoreCircle) {
        scoreCircle.style.color = 'var(--red-glow)';
        scoreCircle.style.borderColor = 'var(--red-dim)';
        scoreCircle.style.boxShadow = '0 0 30px var(--red-dim)';
        scoreCircle.innerText = '!!';
    }
}

function deactivateEmergency() {
    isEmergency = false;
    activeEmergencyId = null;

    // Map Engine Call
    if (window.MapController) window.MapController.setEmergencyMode(false);

    // UI Resets
    const mainSosBtn = document.getElementById('sos-btn-main');
    if (mainSosBtn) {
        mainSosBtn.classList.remove('active');
        mainSosBtn.innerHTML = 'TRIGGER SOS';
    }

    const quickSosBtn = document.getElementById('sos-btn-quick');
    if (quickSosBtn) quickSosBtn.innerHTML = 'SOS';

    if (resolveBtn) resolveBtn.style.display = 'none';

    document.body.classList.remove('emergency-mode');
    if (statusCard) statusCard.classList.remove('emergency-active-ui');

    if (statusText) {
        statusText.innerText = 'READY';
        statusText.className = 'status-ready';
        statusText.style.color = 'var(--teal)';
    }

    if (scoreCircle) {
        scoreCircle.style.color = 'var(--teal)';
        scoreCircle.style.borderColor = 'var(--teal-dim)';
        scoreCircle.style.boxShadow = '0 0 20px var(--teal-glow)';
        // Score value will be dynamically pushed back by map engine next tick.
    }

    const emergencyLocStatus = document.getElementById('emergency-loc-status');
    if (emergencyLocStatus) emergencyLocStatus.style.display = 'none';
}

document.addEventListener("DOMContentLoaded", initEmergencyEngine);
