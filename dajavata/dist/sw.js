/* DAJAVATA Lightweight PWA Service Worker (Network-First for Data & API) */
const SW_CACHE = 'dajavata-static-v100';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== SW_CACHE).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    // API, 실시간 JSON 데이터, 외부 도메인은 절대 가로채지 않고 항상 최신 네트워크 응답 사용
    if (
        url.origin !== self.location.origin ||
        url.pathname.startsWith('/api/') ||
        url.pathname.includes('/data/') ||
        url.pathname.endsWith('.json')
    ) {
        return;
    }

    // HTML / CSS / JS 정적 파일은 Network-First (오프라인 시 캐시 폴백, 미캐시 시 503 응답 보장)
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.ok && res.type === 'basic') {
                    const clone = res.clone();
                    caches.open(SW_CACHE).then((c) => c.put(req, clone)).catch(() => {});
                }
                return res;
            })
            .catch(() => caches.match(req).then((hit) => {
                if (hit) return hit;
                if (req.mode === 'navigate') {
                    return caches.match('/').then((homeHit) => homeHit || new Response('Offline — 네트워크 연결을 확인해주세요.', {
                        status: 503,
                        statusText: 'Service Unavailable',
                        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                    }));
                }
                return new Response('Offline — 네트워크 연결을 확인해주세요.', {
                    status: 503,
                    statusText: 'Service Unavailable',
                    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                });
            }))
    );
});
