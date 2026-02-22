/**
 * HERGUARDIAN+ LOCAL REAL-TIME DATABASE SIMULATOR
 * Uses localStorage + Storage Events to sync state between tabs.
 * Supports cross-portal emergency propagation via broadcast.
 */

const DB_KEY = 'herguardian_rtdb';

const INITIAL_STATE = {
    emergencies: {},
    timeline: []
};

// Initialize DB once
if (!localStorage.getItem(DB_KEY)) {
    localStorage.setItem(DB_KEY, JSON.stringify(INITIAL_STATE));
}

export function getData() {
    return JSON.parse(localStorage.getItem(DB_KEY)) || INITIAL_STATE;
}

export function saveData(data) {
    localStorage.setItem(DB_KEY, JSON.stringify(data));
    // Manually dispatch storage event for same-tab listeners (storage event won't fire for same window)
    window.dispatchEvent(new CustomEvent('rtdb_updated', { detail: data }));
}

// 1. Emergency Operations
export function triggerSOS(user, location) {
    const data = getData();
    const id = 'SOS-' + Date.now();

    data.emergencies[id] = {
        id,
        userId: user.id || 'u-' + Date.now(),
        userName: user.name || 'Unknown User',
        location,
        status: 'active',
        timestamp: Date.now(),
        riskScore: 0
    };

    data.timeline.push({
        emergencyId: id,
        event: 'SOS Triggered',
        details: `Emergency initiated by ${user.name || 'User'}. Lat: ${location.lat?.toFixed(4)}, Lng: ${location.lng?.toFixed(4)}`,
        timestamp: Date.now()
    });

    saveData(data);
    return id;
}

export function updateEmergencyLocation(emergencyId, location) {
    const data = getData();
    if (data.emergencies[emergencyId]) {
        data.emergencies[emergencyId].location = location;
        data.emergencies[emergencyId].lastUpdated = Date.now();
        saveData(data);
    }
}

export function updateEmergencyRisk(emergencyId, riskScore) {
    const data = getData();
    if (data.emergencies[emergencyId]) {
        data.emergencies[emergencyId].riskScore = riskScore;
        saveData(data);
    }
}

export function resolveSOS(emergencyId) {
    const data = getData();
    if (data.emergencies[emergencyId]) {
        data.emergencies[emergencyId].status = 'resolved';
        data.emergencies[emergencyId].resolvedAt = Date.now();
        data.timeline.push({
            emergencyId,
            event: 'Incident Resolved',
            details: 'Marked safe. Emergency closed.',
            timestamp: Date.now()
        });
        saveData(data);
    }
}

export function addTimelineEvent(emergencyId, event, details) {
    const data = getData();
    data.timeline.push({
        emergencyId,
        event,
        details,
        timestamp: Date.now()
    });
    saveData(data);
}

export function getActiveEmergency() {
    const data = getData();
    return Object.values(data.emergencies).find(e => e.status === 'active') || null;
}

// 2. Real-time Subscription (cross-tab + same-tab)
export function onDataChange(callback) {
    // Cross-tab: standard localStorage storage event
    window.addEventListener('storage', (e) => {
        if (e.key === DB_KEY) {
            callback(JSON.parse(e.newValue));
        }
    });

    // Same-tab: custom event from saveData()
    window.addEventListener('rtdb_updated', (e) => {
        callback(e.detail);
    });

    // Trigger immediately on subscribe
    callback(getData());
}
