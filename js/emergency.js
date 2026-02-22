import { onDataChange, resolveSOS, getData, updateEmergencyLocation, addTimelineEvent, triggerSOS } from './localRTDB.js';
import { getCurrentUser } from './auth.js';
import { calculateRiskForCoordinate } from './safetyEngine.js';

let mappedActiveEmergencies = {};
let selectedEmergencyId = null;
let policeUser = null;
let simulationInterval = null;
let responseTimerInterval = null;

// Simulated locations for Infra calculation (around Bangalore)
const INFRA_LOCS = {
    police: [
        { name: "Cubbon Park Police Stn", lat: 12.9778, lng: 77.5925 },
        { name: "Indiranagar Police Stn", lat: 12.9784, lng: 77.6408 },
        { name: "Koramangala Police Stn", lat: 12.9279, lng: 77.6271 }
    ],
    hospital: [
        { name: "Manipal Hospital", lat: 12.9591, lng: 77.6468 },
        { name: "Fortis Hospital", lat: 12.8936, lng: 77.6006 },
        { name: "Apollo Hospital", lat: 12.8986, lng: 77.5980 }
    ],
    public: [
        { name: "MG Road Metro Station", lat: 12.9755, lng: 77.6060 },
        { name: "Lalbagh Botanical Garden", lat: 12.9507, lng: 77.5848 }
    ]
};

// Simulated CCTV Network Matrix
const CCTV_NETWORK = Array.from({ length: 100 }, () => ({
    lat: 12.9716 + (Math.random() - 0.5) * 0.1,
    lng: 77.5946 + (Math.random() - 0.5) * 0.1
}));

export function initMonitoring() {
    policeUser = getCurrentUser();
    if (!policeUser || policeUser.role !== 'police') return;

    const alertsList = document.getElementById('police-alerts-list');

    onDataChange((data) => {
        const actives = Object.values(data.emergencies).filter(e => e.status === 'active');
        const resolved = Object.values(data.emergencies).filter(e => e.status === 'resolved');

        document.getElementById('stat-active').innerText = actives.length;
        document.getElementById('stat-resolved').innerText = resolved.length;

        // Cleanup stale records in mappedActiveEmergencies
        Object.keys(mappedActiveEmergencies).forEach(id => {
            if (!data.emergencies[id]) delete mappedActiveEmergencies[id];
        });

        if (alertsList) {
            alertsList.innerHTML = '';

            if (actives.length === 0) {
                alertsList.innerHTML = '<li style="padding: 1rem; color: var(--text-muted); font-style: italic; text-align: center;">Scanning for active signals...</li>';
                resetIntelPanel();
                selectedEmergencyId = null;
                stopSimulation();
            } else {
                actives.forEach(e => {
                    if (!mappedActiveEmergencies[e.id]) {
                        mappedActiveEmergencies[e.id] = {
                            ...e,
                            coordHistory: [],
                            lastRisk: 0,
                            lastZone: '',
                            lastMoveType: '',
                            startTime: e.timestamp || Date.now()
                        };
                    }

                    // Sync latest location from DB
                    if (e.location) {
                        const hist = mappedActiveEmergencies[e.id].coordHistory;
                        const lastCoord = hist.length > 0 ? hist[hist.length - 1] : null;

                        if (!lastCoord || lastCoord.lat !== e.location.lat || lastCoord.lng !== e.location.lng) {
                            hist.push({ lat: e.location.lat, lng: e.location.lng, time: Date.now() });
                        }
                    }

                    const li = document.createElement('li');
                    li.className = selectedEmergencyId === e.id ? 'active-item' : '';
                    li.style.cssText = `
                        padding: 1rem;
                        border-bottom: 1px solid rgba(255,255,255,0.05);
                        border-left: 4px solid var(--red-glow);
                        cursor: pointer;
                        display: flex;
                        flex-direction: column;
                        gap: 5px;
                        transition: all 0.2s;
                        background: ${selectedEmergencyId === e.id ? 'rgba(255,77,109,0.1)' : 'transparent'};
                    `;

                    li.innerHTML = `
                        <div style="font-weight: bold; color: var(--text-primary);">${e.userName}</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted); font-family: monospace;">${e.id}</div>
                        <div style="font-size: 0.75rem; color: var(--text-secondary);">Last Ping: ${new Date(e.timestamp || Date.now()).toLocaleTimeString()}</div>
                    `;
                    li.onclick = () => selectEmergency(e);
                    alertsList.appendChild(li);
                });

                if (selectedEmergencyId && mappedActiveEmergencies[selectedEmergencyId]) {
                    updateIntelPanel(mappedActiveEmergencies[selectedEmergencyId], data.timeline);
                }

                startSimulation();
            }
        }

        updateHistoryTable(resolved);
    });

    document.getElementById('stat-high-risk').innerText = Math.floor(Math.random() * 30) + 10;
}

function selectEmergency(e) {
    selectedEmergencyId = e.id;
    const allData = getData();
    updateIntelPanel(mappedActiveEmergencies[e.id] || e, allData.timeline);

    if (window.MapController && e.location) {
        window.MapController.flyTo(e.location.lat, e.location.lng, 17);
    }
}

function resetIntelPanel() {
    document.getElementById('emergency-intel-empty').style.display = 'block';
    document.getElementById('emergency-intel-content').style.display = 'none';
    clearInterval(responseTimerInterval);
}

function updateIntelPanel(e, fullTimeline) {
    document.getElementById('emergency-intel-empty').style.display = 'none';
    const contentBox = document.getElementById('emergency-intel-content');
    contentBox.style.display = 'flex';

    document.getElementById('intel-name').innerText = e.userName;
    document.getElementById('intel-id').innerText = e.id;

    if (!e.location) return;

    const lat = e.location.lat;
    const lng = e.location.lng;
    const hist = e.coordHistory || [];

    /* 1. Situation Indicators */
    // Simulated GPS Accuracy
    const accuracy = Math.random() * 25;
    const gpsVal = document.getElementById('ind-gps').querySelector('.sit-value');
    if (accuracy < 10) gpsVal.innerText = `Strong (±${accuracy.toFixed(1)}m)`;
    else if (accuracy < 20) gpsVal.innerText = `Medium (±${accuracy.toFixed(1)}m)`;
    else gpsVal.innerText = `Weak (±${accuracy.toFixed(1)}m)`;

    // Network fluctuation
    const netVal = document.getElementById('ind-net').querySelector('.sit-value');
    const netStatus = Math.random() > 0.1 ? "Stable" : "Unstable";
    netVal.innerText = netStatus;
    netVal.style.color = netStatus === "Stable" ? "var(--teal)" : "var(--red-glow)";

    let speedObj = { text: "Stationary (<1 km/h)", color: "var(--text-muted)", type: 'stationary' };
    let dirText = "Detecting...";

    if (hist.length > 1) {
        const p1 = hist[hist.length - 2];
        const p2 = hist[hist.length - 1];
        const d = getHaversineDist(p1.lat, p1.lng, p2.lat, p2.lng) * 1000;
        const t = (p2.time - p1.time) / 1000;

        if (t > 0) {
            const ms = d / t;
            const kmh = ms * 3.6;
            if (kmh > 12) speedObj = { text: `Vehicle (${kmh.toFixed(1)} km/h)`, color: "var(--red-glow)", type: 'vehicle' };
            else if (kmh > 6) speedObj = { text: `Running (${kmh.toFixed(1)} km/h)`, color: "#f97316", type: 'running' };
            else if (kmh > 1) speedObj = { text: `Walking (${kmh.toFixed(1)} km/h)`, color: "var(--teal)", type: 'walking' };

            const dLat = p2.lat - p1.lat;
            const dLng = p2.lng - p1.lng;
            if (Math.abs(dLat) > 0.00001 || Math.abs(dLng) > 0.00001) {
                if (Math.abs(dLat) > Math.abs(dLng)) dirText = dLat > 0 ? "North" : "South";
                else dirText = dLng > 0 ? "East" : "West";
            }
        }
    }

    let moveEl = document.getElementById('ind-move').querySelector('.sit-value');
    moveEl.innerText = speedObj.text;
    moveEl.style.color = speedObj.color;
    document.getElementById('ind-dir').querySelector('.sit-value').innerText = dirText;

    // Night Risk
    const hour = new Date().getHours();
    const isNight = hour >= 19 || hour < 6;
    const nightEl = document.getElementById('ind-night').querySelector('.sit-value');
    nightEl.innerText = isNight ? "Active (+15 Penalty)" : "Inactive (Day)";
    nightEl.style.color = isNight ? "var(--red-glow)" : "var(--teal)";

    /* 2. Infrastructure & CCTV */
    document.getElementById('infra-police').innerText = getNearestStr(INFRA_LOCS.police, lat, lng);
    document.getElementById('infra-hosp').innerText = getNearestStr(INFRA_LOCS.hospital, lat, lng);
    document.getElementById('infra-pub').innerText = getNearestStr(INFRA_LOCS.public, lat, lng);

    const cctvCount = CCTV_NETWORK.filter(c => getHaversineDist(lat, lng, c.lat, c.lng) < 0.5).length;
    const cStatus = document.getElementById('cctv-status');
    const cDesc = document.getElementById('cctv-desc');

    if (cctvCount > 3) {
        cStatus.innerText = "High Coverage"; cStatus.style.color = "var(--teal)";
    } else if (cctvCount > 0) {
        cStatus.innerText = "Medium Coverage"; cStatus.style.color = "#f97316";
    } else {
        cStatus.innerText = "No Coverage"; cStatus.style.color = "var(--red-glow)";
    }
    cDesc.innerText = `${cctvCount} Smart Cameras within 500m.`;

    /* 3. Logic: Auto Timeline Events & Risk Engine */
    const riskData = calculateRiskForCoordinate(lat, lng);
    // Add Speed Penalty to Risk
    let finalRisk = riskData.riskScore;
    if (speedObj.type === 'running' || speedObj.type === 'vehicle') finalRisk += 10;
    if (cctvCount === 0) finalRisk += 10;
    if (finalRisk > 100) finalRisk = 100;

    // Timeline Logs
    if (finalRisk >= 70 && e.lastRisk < 70) {
        addTimelineEvent(e.id, 'Critical Risk Detected', `Risk escalated to ${finalRisk}% in current zone.`);
    }
    if (riskData.riskLevel !== e.lastZone) {
        addTimelineEvent(e.id, 'Zone Transition', `User entered a ${riskData.riskLevel} area.`);
    }
    if (speedObj.type !== e.lastMoveType) {
        addTimelineEvent(e.id, 'Movement Change', `Pattern shifted to ${speedObj.type}.`);
    }

    // Update state for next cycle
    e.lastRisk = finalRisk;
    e.lastZone = riskData.riskLevel;
    e.lastMoveType = speedObj.type;

    /* 4. Response Timer */
    updateResponseTimer(e.startTime);

    /* 5. Pre-fill Report Data */
    populateReport(e, riskData, finalRisk, accuracy, cctvCount, fullTimeline);

    const resolveBtn = document.getElementById('resolve-btn');
    resolveBtn.onclick = () => {
        if (confirm(`Do you want to mark case ${e.id} as RESOLVED?`)) {
            resolveSOS(e.id);
            resetIntelPanel();
            selectedEmergencyId = null;
        }
    };
}

function updateResponseTimer(startTime) {
    clearInterval(responseTimerInterval);
    const timerUI = document.getElementById('response-timer');
    if (!timerUI) return;

    responseTimerInterval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const m = Math.floor(elapsed / 60);
        const s = elapsed % 60;
        timerUI.innerText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }, 1000);
}

function startSimulation() {
    if (simulationInterval) return;
    simulationInterval = setInterval(() => {
        const data = getData();
        Object.values(data.emergencies).forEach(e => {
            if (e.status === 'active') {
                // Random walk move
                const newLoc = {
                    lat: e.location.lat + (Math.random() - 0.5) * 0.001,
                    lng: e.location.lng + (Math.random() - 0.5) * 0.001
                };
                updateEmergencyLocation(e.id, newLoc);
            }
        });
    }, 5000);
}

function stopSimulation() {
    clearInterval(simulationInterval);
    simulationInterval = null;
}

function populateReport(e, riskData, finalRisk, accuracy, cctvCount, fullTimeline) {
    document.getElementById('rep-id').innerText = e.id;
    document.getElementById('rep-name').innerText = e.userName;
    document.getElementById('rep-age-region').innerText = `24 / ${(policeUser.regionId || 'Unassigned').replace('_', ' ').toUpperCase()}`;

    const startTime = e.startTime || e.timestamp;
    const durationMins = Math.floor((Date.now() - startTime) / 60000);
    const durationSecs = Math.floor(((Date.now() - startTime) % 60000) / 1000);
    document.getElementById('rep-duration').innerText = `${durationMins}m ${durationSecs}s Active Time`;
    document.getElementById('rep-status').innerText = 'ACTIVE OPERATION';

    document.getElementById('rep-risk-crime').innerText = riskData.raw.crimeScore;
    document.getElementById('rep-risk-light').innerText = riskData.raw.lightingScore;
    document.getElementById('rep-risk-crowd').innerText = riskData.raw.crowdScore;
    document.getElementById('rep-risk-night').innerText = riskData.isNight ? '+15' : 'None';

    const tlContainer = document.getElementById('rep-timeline');
    tlContainer.innerHTML = '';
    fullTimeline.filter(t => t.emergencyId === e.id).slice(-10).forEach(t => {
        const li = document.createElement('li');
        li.innerHTML = `<strong>${new Date(t.timestamp).toLocaleTimeString()}:</strong> ${t.event} - <span style="color:#666;">${t.details}</span>`;
        tlContainer.appendChild(li);
    });

    const crdContainer = document.getElementById('rep-coords-list');
    crdContainer.innerHTML = '';
    if (e.coordHistory) {
        e.coordHistory.slice(-20).forEach((c, idx) => {
            crdContainer.innerHTML += `[${idx + 1}] Lat: ${c.lat.toFixed(6)}, Lng: ${c.lng.toFixed(6)} @ ${new Date(c.time).toLocaleTimeString()}<br>`;
        });
    }
}

function updateHistoryTable(resolvedList) {
    const tbody = document.getElementById('history-table-body');
    if (!tbody) return;
    if (resolvedList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); font-style: italic;">No resolved incidents.</td></tr>';
        return;
    }
    tbody.innerHTML = '';
    resolvedList.forEach(e => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${e.id}</td>
            <td>${e.userName}</td>
            <td>${new Date(e.timestamp).toLocaleString()}</td>
            <td><span class="bg-teal">LOW RISK</span></td>
            <td><span class="bg-teal">RESOLVED</span></td>
        `;
        tbody.appendChild(tr);
    });
}

function getHaversineDist(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getNearestStr(list, lat, lng) {
    let closest = null, minD = Infinity;
    list.forEach(i => {
        const d = getHaversineDist(lat, lng, i.lat, i.lng);
        if (d < minD) { minD = d; closest = i; }
    });
    return closest ? `${closest.name} (${minD.toFixed(1)} km)` : "--";
}

window.triggerDemoSOS = () => {
    triggerSOS({ name: "Demo Subject (Simulation)" }, { lat: 12.9716, lng: 77.5946 });
    if (window.switchTab) window.switchTab('emergencies');
};

document.addEventListener("DOMContentLoaded", initMonitoring);
window.addEventListener('beforeunload', stopSimulation);
