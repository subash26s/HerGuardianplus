// Constants for BLE standard UUIDs.
// Note: ESP32 requires programming to match these precise UUIDs.
const primarySOSServiceUUID = 0x180A; // Generic/Placeholder Service UUID
const sosCharacteristicUUID = 0x2A50; // Generic/Placeholder Characteristic UUID
const batteryServiceUUID = 0x180F;    // Standard Battery Service
const batteryCharacteristicUUID = 0x2A19; // Standard Battery Level

// Connection States
const STATE = {
    DISCONNECTED: 'DISCONNECTED',
    CONNECTING: 'CONNECTING',
    CONNECTED: 'CONNECTED',
    RECONNECTING: 'RECONNECTING',
    ERROR: 'ERROR'
};

let currentState = STATE.DISCONNECTED;
let bluetoothDevice = null;
let sosCharacteristic = null;
let batteryCharacteristic = null;

let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;
let batteryInterval = null;

/**
 * Update UI and State Machine
 */
function updateState(newState, message = '') {
    currentState = newState;
    console.log(`[Bluetooth/Band] State: ${currentState} ${message ? `-> ${message}` : ''}`);

    const statusEl = document.getElementById('band-status');
    if (!statusEl) return;

    statusEl.style.display = 'inline-block';

    switch (newState) {
        case STATE.DISCONNECTED:
            statusEl.innerHTML = `🔴 Band Disconnected`;
            statusEl.className = 'status-badge error';
            break;
        case STATE.CONNECTING:
            statusEl.innerHTML = `🟡 Connecting to Guardian Band...`;
            statusEl.className = 'status-badge warning';
            break;
        case STATE.CONNECTED:
            statusEl.innerHTML = `🟢 Band Connected & Active`;
            statusEl.className = 'status-badge success';
            reconnectAttempts = 0; // Reset counter
            break;
        case STATE.RECONNECTING:
            statusEl.innerHTML = `🟡 Connection Lost. Reconnecting... (Attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`;
            statusEl.className = 'status-badge warning';
            break;
        case STATE.ERROR:
            statusEl.innerHTML = `🔴 Bluetooth Error: ${message}`;
            statusEl.className = 'status-badge error';
            break;
    }
}

/**
 * Request Device and Connect
 */
export async function connectGuardianBand(triggerSosCallback) {
    if (!navigator.bluetooth) {
        updateState(STATE.ERROR, "Web Bluetooth API not supported in this browser.");
        return;
    }

    try {
        updateState(STATE.CONNECTING);

        // 1. Prompt User to select the ESP32 Guardian Band
        bluetoothDevice = await navigator.bluetooth.requestDevice({
            filters: [{ services: [primarySOSServiceUUID] }],
            optionalServices: [batteryServiceUUID]
        });

        // Add Disconnect Listener
        bluetoothDevice.addEventListener('gattserverdisconnected', () => handleDisconnection(triggerSosCallback));

        // 2. Connect GATT Server
        const server = await bluetoothDevice.gatt.connect();

        // 3. Setup SOS Characteristic
        const sosService = await server.getPrimaryService(primarySOSServiceUUID);
        sosCharacteristic = await sosService.getCharacteristic(sosCharacteristicUUID);

        await sosCharacteristic.startNotifications();
        sosCharacteristic.addEventListener('characteristicvaluechanged', () => {
            // HARDWARE BUTTON PRESSED!
            console.log("Hardware SOS Triggered via BLE Band!");
            if (triggerSosCallback) triggerSosCallback();
        });

        // 4. Setup Battery Characteristic (Optional, hence try/catch)
        try {
            const batteryService = await server.getPrimaryService(batteryServiceUUID);
            batteryCharacteristic = await batteryService.getCharacteristic(batteryCharacteristicUUID);
            startBatteryPolling();
        } catch (batteryErr) {
            console.warn("Battery Service not found on this band model.");
        }

        updateState(STATE.CONNECTED);

    } catch (error) {
        if (error.name === 'NotFoundError') {
            updateState(STATE.DISCONNECTED, "Pairing cancelled.");
            setTimeout(() => {
                const statusEl = document.getElementById('band-status');
                if (statusEl) statusEl.style.display = 'none';
            }, 3000);
        } else {
            updateState(STATE.ERROR, error.message);
        }
    }
}

/**
 * Failsafe Reconnect Logic
 */
async function handleDisconnection(triggerSosCallback) {
    console.warn("Bluetooth device disconnected natively.");
    stopBatteryPolling();

    // The Failsafe Emergency Logic demands we don't break the web app
    // If the emergency is ACTIVE in emergency.js, it continues relying on GPS.js

    if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        reconnectAttempts++;
        updateState(STATE.RECONNECTING);

        setTimeout(async () => {
            console.log(`Attempting reconnect ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}...`);
            try {
                if (bluetoothDevice.gatt.connected) return; // Already re-established elsewhere?

                const server = await bluetoothDevice.gatt.connect();
                // Re-bind characteristic listeners
                const sosService = await server.getPrimaryService(primarySOSServiceUUID);
                sosCharacteristic = await sosService.getCharacteristic(sosCharacteristicUUID);
                await sosCharacteristic.startNotifications();
                sosCharacteristic.addEventListener('characteristicvaluechanged', () => {
                    console.log("Hardware SOS Triggered via BLE Band after Reconnect!");
                    if (triggerSosCallback) triggerSosCallback();
                });

                // Re-bind Battery
                if (batteryCharacteristic) {
                    const batteryService = await server.getPrimaryService(batteryServiceUUID);
                    batteryCharacteristic = await batteryService.getCharacteristic(batteryCharacteristicUUID);
                    startBatteryPolling();
                }

                updateState(STATE.CONNECTED);

            } catch (err) {
                console.error("Reconnect failed:", err.message);
                if (reconnectAttempts === MAX_RECONNECT_ATTEMPTS) {
                    updateState(STATE.ERROR, "Max reconnect attempts reached.");
                }
            }
        }, 3000); // Wait 3 seconds before retrying
    } else {
        updateState(STATE.ERROR, "Max reconnect attempts reached. Band offline.");
    }
}

/**
 * Battery Monitoring
 */
function startBatteryPolling() {
    // Read immediately
    readBatteryLevel();

    // Poll every 60 seconds
    batteryInterval = setInterval(readBatteryLevel, 60000);
}

function stopBatteryPolling() {
    if (batteryInterval) clearInterval(batteryInterval);
}

async function readBatteryLevel() {
    if (!batteryCharacteristic) return;
    try {
        const value = await batteryCharacteristic.readValue();
        const batteryPercentage = value.getUint8(0);

        console.log(`Band Battery Level: ${batteryPercentage}%`);

        const battUI = document.getElementById('band-battery');
        if (battUI) {
            battUI.style.display = 'inline-block';
            battUI.innerText = `🔋 Battery: ${batteryPercentage}%`;

            if (batteryPercentage < 20) {
                battUI.className = 'status-badge error';
                battUI.innerText = `⚠ Low Battery: ${batteryPercentage}%`;
            } else {
                battUI.className = 'status-badge info';
            }
        }
    } catch (err) {
        console.warn("Failed to read battery level:", err.message);
    }
}
// Handle Button Linkage
document.addEventListener('DOMContentLoaded', () => {
    const connectBtn = document.getElementById('connect-band-btn');
    if (connectBtn) {
        connectBtn.addEventListener('click', () => {
            // Import triggerSOS for hardware button
            import('./emergencyEngine.js').then(module => {
                // Re-using the engine's listener might be tricky,
                // so we just trigger a click on the SOS button if hardware button is pressed
                const sosBtn = document.getElementById('sos-btn');
                connectGuardianBand(() => {
                    if (sosBtn) sosBtn.click();
                });
            });
        });
    }
});
