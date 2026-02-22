// Import firebase libraries inside Service Worker
importScripts("https://www.gstatic.com/firebasejs/10.9.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.9.0/firebase-messaging-compat.js");

// We need a minimal config here for the SW to initialize Firebase
const firebaseConfig = {
    apiKey: "API_KEY",
    authDomain: "PROJECT_ID.firebaseapp.com",
    databaseURL: "https://PROJECT_ID-default-rtdb.firebaseio.com",
    projectId: "PROJECT_ID",
    storageBucket: "PROJECT_ID.appspot.com",
    messagingSenderId: "SENDER_ID",
    appId: "APP_ID"
};

// Only initialize if not already done
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}

const messaging = firebase.messaging();

// Handle Background Messages
messaging.onBackgroundMessage((payload) => {
    console.log("[firebase-messaging-sw.js] Received background message ", payload);

    const notificationTitle = payload.notification.title || "🚨 SOS Alert - HerGuardian+";
    const notificationOptions = {
        body: payload.notification.body || "Emergency triggered. Tap to track live location.",
        icon: "/favicon.ico",
        vibrate: [200, 100, 200, 100, 200, 100, 200], // Aggressive SOS vibration
        actions: [
            { action: 'open_dashboard', title: 'Track Now' }
        ]
    };

    return self.registration.showNotification(notificationTitle, notificationOptions);
});

// Handle Notification Clicks when backgrounded
self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
            // Check if there is already a window/tab open with the target URL
            // In a real app we'd parse the eventId from payload data to inject to URL or state
            for (let i = 0; i < windowClients.length; i++) {
                let client = windowClients[i];
                // If guardian/police tab is open, focus it
                if (client.url.includes('guardian.html') || client.url.includes('police.html')) {
                    return client.focus();
                }
            }
            // If no window is open, open a new one
            if (clients.openWindow) {
                return clients.openWindow('/login.html'); // login.html routes to correct portal
            }
        })
    );
});
