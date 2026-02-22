// Geolocation logic modified for the local demo.
import { updateStatus } from './statusMonitor.js';

let geoWatchId = null;

export function startGeolocationTracking(eventId) {
    if (!navigator.geolocation) {
        console.error("Geolocation is not supported.");
        return false;
    }

    geoWatchId = navigator.geolocation.watchPosition(
        (position) => {
            console.log(`📍 Local GPS Location: ${position.coords.latitude}, ${position.coords.longitude}`);
            updateStatus('gps', 'Active 🟢');

            const locationStatusEl = document.getElementById('location-status');
            if (locationStatusEl) {
                locationStatusEl.innerHTML = `📍 Live GPS (Simulated) Active <br><small>Accuracy: ${Math.round(position.coords.accuracy)}m</small>`;
                locationStatusEl.style.display = 'block';
            }
        },
        (error) => console.error("GPS Error:", error.message),
        { enableHighAccuracy: true }
    );

    return true;
}

export function stopGeolocationTracking() {
    if (geoWatchId !== null) {
        navigator.geolocation.clearWatch(geoWatchId);
        geoWatchId = null;
        updateStatus('gps', 'Inactive ⚪');
        console.log("Stopped local GPS tracking.");
    }
}
