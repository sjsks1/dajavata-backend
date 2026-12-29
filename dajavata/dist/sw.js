/* DAJAVATA Lightweight PWA Service Worker (Cache-First for ?v= Static Assets, Network-First for HTML/Data/API) */
const SW_CACHE = 'dajavata-static-v213';

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(SW_CACHE)
            .then((cache) => cache.addAll(['/', '/manifest.json']))
            .catch(() => { })
            .then(() => self.skipWaiting())
    );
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
        url.pathname === '/ads.txt' ||
        url.pathname.startsWith('/api/') ||
        url.pathname.includes('/data/') ||
        (url.pathname.endsWith('.json') && url.pathname !== '/manifest.json')
    ) {
        return;
    }

    // [v133] ?v= 버전 쿼리가 명시된 불변 정적 JS/CSS 자산은 Cache-First (재방문 시 0ms 로드),
    // HTML 문서 및 비버전 파일은 항상 Network-First 유지
    const isVersionedAsset = /\.(?:js|css)$/i.test(url.pathname) && url.searchParams.has('v');
    if (isVersionedAsset) {
        event.respondWith(
            caches.match(req).then((hit) => {
                if (hit) return hit;
                return fetch(req)
                    .then((res) => {
                        const ct = (res && res.headers && res.headers.get('content-type')) || '';
                        const mimeOk = /(?:javascript|ecmascript|css)/i.test(ct);
                        if (res && res.ok && !res.redirected && res.type === 'basic' && mimeOk) {
                            const clone = res.clone();
                            event.waitUntil(
                                caches.open(SW_CACHE).then((c) =>
                                    c.keys().then((existing) =>
                                        Promise.all(
                                            existing
                                                .filter((k) => {
                                                    try {
                                                        const ku = new URL(k.url);
                                                        return ku.pathname === url.pathname && ku.href !== req.url;
                                                    } catch (e) { return false; }
                                                })
                                                .map((k) => c.delete(k))
                                        )
                                    ).then(() => c.put(req, clone))
                                ).catch(() => { })
                            );
                        }
                        return res;
                    })
                    .catch(() => caches.match(req, { ignoreSearch: true }).then((stale) => stale || new Response('Offline — 자산 캐시 없음', {
                        status: 503,
                        statusText: 'Service Unavailable',
                        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                    })));
            })
        );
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
                if (res && res.ok && !res.redirected && res.type === 'basic') {
                    const clone = res.clone();
                    event.waitUntil(caches.open(SW_CACHE).then((c) => c.put(cacheKey, clone)).catch(() => { }));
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
