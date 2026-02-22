const CACHE_NAME = 'herguardian-v1';
const ASSETS_TO_CACHE = [
    '/',
    '/index.html',
    '/login.html',
    '/register.html',
    '/user-dashboard.html',
    '/guardian-dashboard.html',
    '/police-overview.html',
    '/police-live-case.html',
    '/police-monitoring.html',
    '/police-infrastructure.html',
    '/police-history.html',
    '/police-reports.html',
    '/css/theme.css',
    '/js/auth.js',
    '/js/localRTDB.js',
    '/js/emergencyEngine.js',
    '/js/hardwareTrigger.js',
    '/js/safetyEngine.js',
    '/js/map.js',
    '/js/pwa.js',
    '/manifest.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => {
                console.log('Opened cache');
                return cache.addAll(ASSETS_TO_CACHE);
            })
    );
});

self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request)
            .then((response) => {
                // Cache hit - return response
                if (response) {
                    return response;
                }
                return fetch(event.request);
            })
    );
});

self.addEventListener('activate', (event) => {
    const cacheAllowlist = [CACHE_NAME];
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheAllowlist.indexOf(cacheName) === -1) {
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
});
