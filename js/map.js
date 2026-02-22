import { initSafetyEngine, calculateRiskForCoordinate, setSafetyEngineEmergencyMode } from './safetyEngine.js';
import { onDataChange } from './localRTDB.js';

let map = null;
let emergencyMarkers = {};
let userMarker = null;
let userTrail = null;
let locationHistory = [];
let localEmergencyActive = false;

let currentLat = null;
let currentLng = null;
let isMapInitialized = false;

// Simulated routing lines
let safeRouteLine = null;
let shortestRouteLine = null;

// Provide Map Controller API globally immediately
window.MapController = {
    updateUserLocation: handleUserLocationUpdate,
    setEmergencyMode: (isActive) => {
        localEmergencyActive = isActive;
        setSafetyEngineEmergencyMode(isActive);
        if (userMarker && map) {
            map.removeLayer(userMarker);
            createUserMarker(userMarker.getLatLng(), isActive);
        }
    },
    flyTo: (lat, lng, zoom = 17) => {
        if (map) {
            map.flyTo([lat, lng], zoom);
            setTimeout(() => map.invalidateSize(), 300);
        }
    },
    simulateSafeRoute: simulateSafeRoute,
    resize: () => { if (map) map.invalidateSize(); }
};

document.addEventListener("DOMContentLoaded", () => {
    // Start listening for RTDB updates
    const currentUser = JSON.parse(localStorage.getItem('herguardianUser'));
    onDataChange((data) => {
        updateEmergencyMarkers(data.emergencies, currentUser?.id);
    });

    // Restore movement history from Backend if active
    fetch('/api/emergency-status')
        .then(r => r.json())
        .then(state => {
            if (state.active && state.location_history) {
                locationHistory = state.location_history.map(pt => [pt.lat, pt.lng]);
                if (userTrail) userTrail.setLatLngs(locationHistory);
                if (state.lat) handleUserLocationUpdate(state.lat, state.lng, 0, 0);
            }
        });

    // Handle map resize globally
    window.addEventListener('resize', () => {
        if (map) map.invalidateSize();
    });
});

function initDefaultMap(lat, lng) {
    if (isMapInitialized) return;

    const mapContainer = document.getElementById('map');
    if (!mapContainer) return;

    if (map) {
        map.remove();
        map = null;
    }

    // Use actual location
    map = L.map('map', { zoomControl: false }).setView([lat, lng], 16);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    console.log("🗺️ Map Initialized upon valid Location data");
    isMapInitialized = true;

    // Initialize Safety Engine (The Grid)
    initSafetyEngine(map);

    // Initialize User Trail Polyline
    userTrail = L.polyline([], {
        color: '#00E0C6', // Neon Cyan
        weight: 4,
        opacity: 0.8,
        dashArray: '10, 10',
        lineJoin: 'round'
    }).addTo(map);
}

function createUserMarker(latLng, isEmergency) {
    const color = isEmergency ? '#FF4D6D' : '#00E0C6';
    const shadowColor = isEmergency ? 'rgba(255, 77, 109, 0.5)' : 'rgba(0, 224, 198, 0.4)';

    const glowingIcon = L.divIcon({
        className: 'custom-user-marker',
        html: `<div style="
            width: 16px; 
            height: 16px; 
            background: ${color}; 
            border-radius: 50%; 
            border: 2px solid #fff;
            box-shadow: 0 0 15px 5px ${shadowColor};
            animation: ${isEmergency ? 'pulse 0.8s infinite' : 'glow 2s infinite'};
        "></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });

    userMarker = L.marker(latLng, { icon: glowingIcon, zIndexOffset: 1000 }).addTo(map);
}

function handleUserLocationUpdate(lat, lng, accuracy, speed) {
    currentLat = lat;
    currentLng = lng;

    if (!isMapInitialized) {
        initDefaultMap(lat, lng);
    }

    if (!map) return;

    const latLng = [lat, lng];
    locationHistory.push(latLng);

    // Update trail
    userTrail.setLatLngs(locationHistory);

    // Update or create marker
    if (!userMarker) {
        createUserMarker(latLng, localEmergencyActive);
        map.setView(latLng, 16); // Initial center
    } else {
        userMarker.setLatLng(latLng);
    }

    // Fetch full risk analysis for this exact coordinate
    const riskData = calculateRiskForCoordinate(lat, lng);

    // Emit intelligent event
    window.dispatchEvent(new CustomEvent('safetyZoneChange', {
        detail: riskData
    }));
}

function updateEmergencyMarkers(emergencies, myUserId) {
    if (!map) return;

    Object.keys(emergencyMarkers).forEach(id => {
        if (!emergencies[id] || emergencies[id].status !== 'active') {
            map.removeLayer(emergencyMarkers[id]);
            delete emergencyMarkers[id];
        }
    });

    Object.values(emergencies).forEach(e => {
        if (e.userId === myUserId) return;

        if (e.status === 'active' && e.location) {
            const { lat, lng } = e.location;

            if (emergencyMarkers[e.id]) {
                emergencyMarkers[e.id].setLatLng([lat, lng]);
            } else {
                emergencyMarkers[e.id] = L.circleMarker([lat, lng], {
                    radius: 12,
                    fillColor: "#FF4D6D",
                    color: "#fff",
                    weight: 2,
                    opacity: 1,
                    fillOpacity: 0.8
                }).addTo(map);

                emergencyMarkers[e.id].bindPopup(`<b>EMERGENCY: ${e.userName}</b>`).openPopup();
            }
        }
    });
}

function simulateSafeRoute() {
    if (!map) return;

    // Clear previous simulated routes
    if (safeRouteLine) map.removeLayer(safeRouteLine);
    if (shortestRouteLine) map.removeLayer(shortestRouteLine);

    // Get current location from marker or history, else default
    let startLat = 12.9716, startLng = 77.5946;
    if (locationHistory.length > 0) {
        startLat = locationHistory[locationHistory.length - 1][0];
        startLng = locationHistory[locationHistory.length - 1][1];
    } else if (userMarker) {
        const p = userMarker.getLatLng();
        startLat = p.lat; startLng = p.lng;
    }

    // Simulated short risky route (Red Line)
    shortestRouteLine = L.polyline([
        [startLat, startLng],
        [startLat + 0.005, startLng + 0.005],
        [startLat + 0.010, startLng + 0.008]
    ], { color: '#FF4D6D', weight: 4, dashArray: '5,10', opacity: 0.7 }).addTo(map);

    shortestRouteLine.bindPopup('<b>Shortest Route (High Risk)</b><br>Passes through poorly lit areas.').openPopup();

    // Simulated Safe Route avoiding risky cells (Green Line)
    safeRouteLine = L.polyline([
        [startLat, startLng],
        [startLat + 0.002, startLng + 0.012], // detour avoiding red
        [startLat + 0.008, startLng + 0.014],
        [startLat + 0.010, startLng + 0.008]  // destination
    ], { color: '#00E0C6', weight: 5, opacity: 1 }).addTo(map);

    safeRouteLine.bindPopup('<b>Safest AI Route</b><br>Adds 4 mins, avoids high crime grids.');

    map.fitBounds(safeRouteLine.getBounds(), { padding: [50, 50] });
}
