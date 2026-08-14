const CACHE_NAME = 'travel-guide-cache-v16';

// Only precache files we are 100% sure exist at these exact URLs 
// (the ones in the public directory and the CDN)
const ASSETS_TO_CACHE = [
    '/',
    '/index.html',
    '/trip-config.json',
    '/guide.md',
    '/manifest.json',
    '/offline.html',
    '/favicon.ico',
    '/favicon.svg',
    '/apple-touch-icon.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/icon-192-maskable.png',
    '/icons/icon-512-maskable.png'
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => {
                console.log('Opened cache, precaching static assets');
                // Use Promise.allSettled or just addAll. 
                // We map and add individually to not fail the whole cache if one file fails
                return Promise.allSettled(
                    ASSETS_TO_CACHE.map(url => cache.add(url).catch(err => console.warn(`Cache add failed for ${url}:`, err)))
                );
            })
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    // We want to handle only GET requests
    if (event.request.method !== 'GET') return;
    
    // Do not cache API requests or Firebase/Firestore requests
    const url = new URL(event.request.url);
    if (url.hostname.includes('googleapis.com') || 
        url.hostname.includes('firebase') || 
        url.hostname.includes('gstatic.com')) {
        return; 
    }

    // Network-first strategy for config, markdown, and index.html
    if (event.request.url.includes('.md') || event.request.url.includes('trip-config.json') || event.request.mode === 'navigate' || event.request.url.endsWith('/') || event.request.url.endsWith('index.html')) {
        event.respondWith(
            fetch(event.request)
                .then((response) => {
                    const responseClone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone);
                    });
                    return response;
                })
                .catch(() => caches.match(event.request))
        );
        return;
    } 
    
    // Cache-first for all other assets (HTML, JS, CSS, images)
    event.respondWith(
        caches.match(event.request)
            .then((response) => {
                if (response) {
                    return response; // Found in cache
                }
                // Not in cache, fetch from network
                return fetch(event.request).then(
                    (networkResponse) => {
                        // Don't cache if not a valid response or not basic/cors type
                        if (!networkResponse || networkResponse.status !== 200 || 
                           (networkResponse.type !== 'basic' && networkResponse.type !== 'cors')) {
                            return networkResponse;
                        }
                        
                        const responseToCache = networkResponse.clone();
                        caches.open(CACHE_NAME)
                            .then((cache) => {
                                cache.put(event.request, responseToCache);
                            });
                        return networkResponse;
                    }
                ).catch((err) => {
                    console.error('Fetch failed for', event.request.url, err);
                    // Return offline fallback for navigation requests
                    if (event.request.mode === 'navigate') {
                        return caches.match('/offline.html');
                    }
                });
            })
    );
});



self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});
