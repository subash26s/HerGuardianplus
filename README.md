# HerGuardian+ 🛡️
### AI-Powered Real-Time Women Safety Ecosystem

**HerGuardian+** is a comprehensive, multi-portal safety platform designed to provide intelligent prevention, instant response, and connected protection for women.

## 🚀 Key Features

*   **AI Safety Engine**: Real-time risk analysis based on location, time of day (Chronometric Risk Penalty), and historical data.
*   **Triple-Portal Command System**:
    *   **User Dashboard**: Personal safety tracking, AI Heatmaps, Smart Routing, and Emergency SOS.
    *   **Guardian Dashboard**: Real-time tracking and instant alerts for trusted contacts.
    *   **Police Command Center**: Regional situational awareness, live case management, and tactical infrastructure monitoring.
*   **Hardware Integration**: Native support for ESP32/WiFi SOS buttons and BLE Guardian Bands.
*   **Dynamic Risk Heatmap**: Visualizes city safety levels with interactive risk cells.
*   **Response Timer Engine**: Tracks and logs responder arrival times for audit and reporting.

## 🛠️ Technology Stack

*   **Frontend**: Vanilla HTML5, CSS3 (Glassmorphism), JavaScript (ES Modules).
*   **Mapping**: Leaflet.js with custom Safety Overlay.
*   **Real-Time Data**: `localRTDB.js` (Simulated real-time database via localStorage/Storage Events).
*   **Hardware Bridge**: Python-based Hybrid Socket Server for ESP32/WiFi triggers.
*   **PWA**: Service Worker integration for offline-ready assets.

## 📡 Hardware Setup (ESP32)

1. Connect the ESP32 to your local WiFi.
2. Flash the Arduino code (found in documentation/snippets).
3. The hardware sends a JSON POST request to `/alert` on the local bridge.
4. The dashboard automatically detects the physical trigger and initiates the SOS flow.

---

## 👨‍💻 Developed for [Hackathon Name/Purpose]
*Connected Protection for a Safer Tomorrow.*
