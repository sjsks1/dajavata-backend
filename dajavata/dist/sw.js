/* DAJAVATA Lightweight PWA Service Worker (Cache-First for ?v= Static Assets, Network-First + Bounded Runtime Cache for HTML/Pages) */
const SW_CACHE = 'dajavata-static-v255';
const SW_RUNTIME_CACHE = 'dajavata-runtime-v1';
const SW_DATA_OFFLINE_CACHE = 'dajavata-data-offline-v1';
const SW_RUNTIME_MAX = 80;
const HOME_OFFLINE_DATA_PATHS = new Set([
    '/data/market_indices_cache.json',
    '/data/daily_briefing.json',
    '/data/news_ticker.json',
    '/data/theme_cache.json',
    '/data/crypto_desk_cache.json'
]);

function trimRuntimeCache(cache) {
    return cache.keys().then((keys) => {
        if (keys.length <= SW_RUNTIME_MAX) return;
        const drop = keys.slice(0, keys.length - SW_RUNTIME_MAX);
        return Promise.all(drop.map((k) => cache.delete(k)));
    }).catch(() => { });
}

function buildOfflineResponse(isNav) {
    if (!isNav) {
        return new Response('Offline — 네트워크 연결을 확인해주세요.', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
    }
    const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>오프라인 — 다자바타 (DAJAVATA)</title>
<style>
:root{color-scheme:dark light;--bg:#0b1220;--card:#111c30;--bd:rgba(148,163,184,.24);--tx:#e2e8f0;--mu:#94a3b8;--ac:#38bdf8}
@media(prefers-color-scheme:light){:root{--bg:#f8fafc;--card:#ffffff;--bd:#cbd5e1;--tx:#0f172a;--mu:#475569;--ac:#0284c7}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--tx);font-family:-apple-system,BlinkMacSystemFont,'Pretendard','Noto Sans KR',sans-serif;padding:24px}
.box{max-width:440px;width:100%;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:28px 24px;text-align:center;box-shadow:0 16px 40px rgba(0,0,0,.22)}
.ico{font-size:38px;margin-bottom:10px}
h1{margin:0 0 8px;font-size:20px;font-weight:800}
p{margin:0 0 18px;font-size:14px;line-height:1.6;color:var(--mu)}
.btns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
a,button{padding:10px 16px;border-radius:10px;font-weight:700;font-size:13.5px;cursor:pointer;text-decoration:none;border:1px solid var(--bd)}
.pri{background:var(--ac);color:#fff;border-color:transparent}
.sec{background:transparent;color:var(--tx)}
</style>
</head>
<body>
<main class="box">
  <div class="ico" aria-hidden="true">📡</div>
  <h1>네트워크 연결이 끊겼습니다</h1>
  <p>현재 오프라인 상태이며 이 페이지는 로컬 캐시에 저장되어 있지 않습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>
  <div class="btns">
    <a class="pri" href="">↻ 다시 시도</a>
    <a class="sec" href="/">🏠 다자바타 홈으로</a>
  </div>
</main>
</body>
</html>`;
    return new Response(html, {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(SW_CACHE)
            .then((cache) => cache.addAll(['/', '/manifest.json']))
            .then(() => self.skipWaiting())
            .catch(() => { })
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            // [P2-09] dajavata-static- 접두사 구버전 캐시만 정리하여 런타임 캐시 보존
            Promise.all(keys.filter((k) => (k.startsWith('dajavata-static-') && k !== SW_CACHE) || (k.startsWith('dajavata-runtime-') && k !== SW_RUNTIME_CACHE) || (k.startsWith('dajavata-data-offline-') && k !== SW_DATA_OFFLINE_CACHE)).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    // [v226 U10] Core Home 4 JSONs: Network-First (100% live when online) with last-good offline fallback
    if (url.origin === self.location.origin && HOME_OFFLINE_DATA_PATHS.has(url.pathname)) {
        const cleanKey = new Request(url.origin + url.pathname, { method: 'GET' });
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.ok && !res.redirected && res.type === 'basic') {
                        const clone = res.clone();
                        event.waitUntil(
                            caches.open(SW_DATA_OFFLINE_CACHE).then((c) => c.put(cleanKey, clone)).catch(() => { })
                        );
                        return res;
                    }
                    if (res && res.status >= 500) {
                        return caches.match(cleanKey).then((hit) => hit || res);
                    }
                    return res;
                })
                .catch(() => caches.match(cleanKey).then((hit) => hit || buildOfflineResponse(false)))
        );
        return;
    }

    // API, 기타 JSON 데이터, 외부 도메인은 절대 가로채지 않고 항상 최신 네트워크 응답 사용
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
                            event.waitUntil(caches.open(SW_CACHE).then((c) =>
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
                            ).catch(() => { }));
                        } else if (res && res.status >= 500) {
                            return caches.match(req, { ignoreSearch: true }).then((stale) => stale || res);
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

    // [P2-09 / v217] SPA 루트 셸(/ 또는 /index.html?view=...)만 '/' 키로 SW_CACHE에 보존하고,
    // 기타 비버전 런타임 HTML/자산은 최대 80건 FIFO 제한이 걸린 SW_RUNTIME_CACHE에 보관
    const isRootSpaNav = req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html');
    const isManifest = url.pathname === '/manifest.json';
    const cacheKey = isRootSpaNav ? new Request(url.origin + '/', { method: 'GET' }) : req;
    const targetCacheName = (isRootSpaNav || isManifest) ? SW_CACHE : SW_RUNTIME_CACHE;

    // HTML / CSS / JS 정적 파일은 Network-First (오프라인 시 캐시 폴백, 미캐시 시 브랜디드 503 응답 보장)
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.ok && !res.redirected && res.type === 'basic') {
                    const clone = res.clone();
                    event.waitUntil(
                        caches.open(targetCacheName)
                            .then((c) => c.put(cacheKey, clone).then(() => targetCacheName === SW_RUNTIME_CACHE ? trimRuntimeCache(c) : undefined))
                            .catch(() => { })
                    );
                } else if (res && res.status >= 500) {
                    return caches.match(cacheKey).then((cached) => cached || res);
                }
                return res;
            })
            .catch(() => caches.match(cacheKey).then((hit) => {
                if (hit) return hit;
                if (isRootSpaNav) {
                    return caches.match('/').then((homeHit) => homeHit || buildOfflineResponse(true));
                }
                return buildOfflineResponse(req.mode === 'navigate');
            }))
    );
});
