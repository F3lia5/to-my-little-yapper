/* Service Worker — çevrimdışı çalışma.
   Uygulama dosyalarını önbelleğe alır; açılışta önbellekten sunar,
   arka planda günceller. Dosyaları değiştirdiğinde VERSION'u artır. */
const VERSION = 'v2';
const APP_CACHE = 'lale-bahcesi-' + VERSION;
const FONT_CACHE = 'lale-bahcesi-fonts';
const ASSETS = [
    './',
    './index.html',
    './style.css',
    './app.js',
    './masa.css',
    './masa.js',
    './zombi.html',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(APP_CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
    e.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== APP_CACHE && k !== FONT_CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    if (url.origin === location.origin) {
        e.respondWith(
            caches.match(req, { ignoreSearch: true }).then(hit => {
                const net = fetch(req).then(res => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(APP_CACHE).then(c => c.put(req, copy));
                    }
                    return res;
                }).catch(() => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
                return hit || net;
            })
        );
    } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
        e.respondWith(
            caches.open(FONT_CACHE).then(cache =>
                cache.match(req).then(hit => {
                    const net = fetch(req).then(res => {
                        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
                        return res;
                    }).catch(() => hit || Response.error());
                    return hit || net;
                })
            )
        );
    }
});
