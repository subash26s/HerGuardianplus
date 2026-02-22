/**
 * HERGUARDIAN+ SIMULATION ENGINE
 * Allows demonstration of AI Safety features without real-world movement.
 */

import { activateEmergency } from './hardwareTrigger.js';

export const DemoLocations = {
    SAFE_ZONE: { lat: 12.9716, lng: 77.5946, name: "MG Road (Safe)" },
    RED_ZONE: { lat: 12.9352, lng: 77.6245, name: "Isolated Alley (High Risk)" },
    HOSPITAL_NEARBY: { lat: 12.9763, lng: 77.5929, name: "St. Philomena's" }
};

export function initSimulationHub() {
    console.log("🛠️ Simulation Hub Initialized");
}

window.simulateMove = (locationKey) => {
    const loc = DemoLocations[locationKey];
    if (!loc) return;

    window.lastSimCoords = loc; // Track for night mode updates
    console.log(`🚀 Simulating movement to: ${loc.name}`);

    // Inject into MapController if present
    if (window.MapController) {
        window.MapController.updateUserLocation(loc.lat, loc.lng, 10, 0);
    }

    // Show a small toast
    showSimToast(`Moved to ${loc.name}`);
};

window.toggleDemoNight = () => {
    const isNight = document.body.classList.toggle('force-night');
    console.log(`🌙 Night Mode ${isNight ? 'Forced' : 'Reset'}`);

    // Trigger a refresh of the safety engine calculations by re-sending current location
    if (window.MapController && window.lastSimCoords) {
        window.MapController.updateUserLocation(window.lastSimCoords.lat, window.lastSimCoords.lng, 10, 0);
    }

    showSimToast(isNight ? "AI: Chronometric Risk Penalty (+15%) Active" : "Daytime baseline restored");
};

function showSimToast(msg) {
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed; bottom: 100px; right: 20px; 
        background: var(--purple); color: #fff; 
        padding: 10px 20px; border-radius: 8px; 
        z-index: 10000; font-weight: 600; font-size: 0.8rem;
        box-shadow: 0 4px 15px rgba(0,0,0,0.3);
        animation: fadeIn 0.3s ease;
    `;
    toast.innerText = `SIM: ${msg}`;
    document.body.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.5s';
        setTimeout(() => toast.remove(), 500);
    }, 3000);
}
