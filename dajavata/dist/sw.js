/* DAJAVATA Lightweight PWA Service Worker (Network-First for Data & API) */
const SW_CACHE = 'dajavata-static-v120';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            // [P2-09] dajavata-static- 접두사 캐시만 정리하여 향후 데이터/이미지 캐시 보호
            Promise.all(keys.filter((k) => k.startsWith('dajavata-static-') && k !== SW_CACHE).map((k) => caches.delete(k)))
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

    // [P2-09] SPA 루트 셸(/ 또는 /index.html?view=...)만 '/' 키로 정규화하고,
    // 독립 정적 HTML(/company/, /learning/, /math/, /about, /privacy, /terms, /contact 등)은 개별 경로 보존
    const isRootSpaNav = req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html');
    const cacheKey = isRootSpaNav ? new Request(url.origin + '/', { method: 'GET' }) : req;

    // HTML / CSS / JS 정적 파일은 Network-First (오프라인 시 캐시 폴백, 미캐시 시 503 응답 보장)
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.ok && res.type === 'basic') {
                    const clone = res.clone();
                    caches.open(SW_CACHE).then((c) => c.put(cacheKey, clone)).catch(() => {});
                }
                return res;
            })
            .catch(() => caches.match(cacheKey).then((hit) => {
                if (hit) return hit;
                if (isRootSpaNav) {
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
