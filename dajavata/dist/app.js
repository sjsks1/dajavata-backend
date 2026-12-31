// =========================================================================
// [C-02 / H-08] 전역 국내/미국 종목 판별기 및 부호 퍼센트 포맷터
// =========================================================================
window.dajavataIsUsStock = function (stockOrCode, marketHint) {
    const isObj = typeof stockOrCode === 'object' && stockOrCode !== null;
    const code = String(isObj ? (stockOrCode.code || stockOrCode.symbol || '') : (stockOrCode || '')).trim().toUpperCase();
    const market = String(isObj ? (stockOrCode.market || stockOrCode.exchange || marketHint || '') : (marketHint || '')).trim().toUpperCase();
    const currency = String(isObj ? (stockOrCode.currency || '') : '').trim().toUpperCase();
    if (code.startsWith('KRW-') || ['KOSPI', 'KOSDAQ', 'KONEX', 'KRX', 'KR', 'UPBIT', 'CRYPTO'].includes(market) || currency === 'KRW') return false;
    if (/^\^(?:KS11|KQ11|KS200)$/.test(code)) return false;
    if (['NASDAQ', 'NYSE', 'AMEX', 'US', 'US MARKET', 'US ETF', 'NYSE/NASDAQ', 'NMS', 'NYQ', 'PCX', 'BTS', 'ARCA'].includes(market) || currency === 'USD') return true;
    if (/^\d{6}$/.test(code) || /^Q\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code)) return false;
    if (/^\^[A-Z0-9._-]+$/.test(code) || /^[A-Z0-9]{1,6}=F$/.test(code)) return true;
    return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(code);
};

window.dajavataFormatSignedPct = function (v, digits = 1) {
    if (v === null || v === undefined || v === '') return '-';
    const n = Number(v);
    if (!Number.isFinite(n)) return '-';
    const d = Number.isFinite(Number(digits)) ? Math.max(0, Math.floor(Number(digits))) : 1;
    const threshold = 0.5 * Math.pow(10, -d);
    const safeNum = Math.abs(n) < threshold ? 0 : n;
    const fixed = safeNum.toFixed(d);
    return safeNum > 0 ? `+${fixed}%` : `${fixed}%`;
};

// [v179 U-01 / v197 T01] Unified cross-module asset price & precision formatter (KR equity / US equity / Upbit KRW / Ratio)
window.dajavataFormatAssetPrice = function (val, opts) {
    if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) return '-';
    const n = Number(val);
    if (!Number.isFinite(n)) return '-';
    const o = (opts && typeof opts === 'object')
        ? opts
        : (typeof opts === 'string' && opts.trim() ? { code: opts.trim() } : {});
    if (o.isRatio) return n.toFixed(4);
    const code = String(o.code || '').trim().toUpperCase();
    const isCr = code.startsWith('KRW-') || o.isCryptoKrw === true;
    const isUs = !isCr && (typeof o.isUs === 'boolean' ? o.isUs : (code ? window.dajavataIsUsStock(code) : false));
    const abs = Math.abs(n);
    if (isUs) {
        const dec = (abs > 0 && abs < 1) ? 4 : 2;
        return `$${n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
    }
    if ((isCr || (abs > 0 && abs < 100)) && abs > 0 && abs < 1000) {
        const dec = abs < 0.00001 ? 8 : (abs < 0.0001 ? 7 : (abs < 0.001 ? 6 : (abs < 0.01 ? 5 : (abs < 0.1 ? 5 : (abs < 10 ? 4 : 2)))));
        return `${n.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}원`;
    }
    return `${Math.round(n).toLocaleString('ko-KR')}원`;
};

// [v180 D-12 / v197 T01] Unified numeric price rounder preserving sub-1,000 KRW Upbit (up to 8 dec) & sub-$1 US precision
window.dajavataRoundAssetPrice = function (val, codeOrOpts, marketHint) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    const opts = (codeOrOpts && typeof codeOrOpts === 'object')
        ? codeOrOpts
        : { code: String(codeOrOpts || ''), market: marketHint || '' };
    const codeU = String(opts.code || '').trim().toUpperCase();
    const isCr = opts.isCryptoKrw === true || codeU.startsWith('KRW-');
    const isUs = !isCr && (opts.isUs === true || (codeU ? window.dajavataIsUsStock(codeU, opts.market) : false));
    const abs = Math.abs(n);
    if (isUs) {
        const dec = abs > 0 && abs < 1 ? 4 : 2;
        return Number(n.toFixed(dec));
    }
    if (isCr && abs > 0 && abs < 1000) {
        const dec = abs < 0.00001 ? 8 : (abs < 0.0001 ? 7 : (abs < 0.001 ? 6 : (abs < 0.01 ? 5 : (abs < 0.1 ? 5 : (abs < 10 ? 4 : 2)))));
        return Number(n.toFixed(dec));
    }
    return Math.round(n);
};

function dajavataIsValidHigh52Candidate(s) {
    if (!s) return false;
    const px = Number(s.current_price || 0);
    if (!Number.isFinite(px) || px <= 0) return false;
    if (s.high52 === null || s.high52 === undefined || s.high52 === '') return false;
    const h52 = Number(s.high52);
    const l52 = (s.low52 !== null && s.low52 !== undefined && s.low52 !== '') ? Number(s.low52) : null;
    if (!Number.isFinite(h52)) return false;
    if (h52 === 0 && (l52 === null || l52 === 0)) return false;
    const hasZeroVol = s.volume !== undefined && s.volume !== null && Number(s.volume) === 0;
    const isAllFlat = Number(s.day1 || 0) === 0 && Number(s.day3 || 0) === 0;
    if (hasZeroVol && isAllFlat) return false;
    return h52 < 5;
}

// =========================================================================
// [U-1] Cross-Site Unified Live Quote Bus (window.DajavataLiveQuotes)
// =========================================================================
(function initDajavataLiveQuotesBus() {
    if (window.DajavataLiveQuotes) return;
    const LIVE_API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:8001'
        : 'https://dajavata-backend.onrender.com';
    let _inFlightPromise = null;
    let _quotesBc = null;
    const _extraQuotesByCode = Object.create(null);

    function normalizeSingleQuote(raw, fallbackTs) {
        if (!raw || typeof raw !== 'object') return null;
        const px = Number(raw.price ?? raw.current_price);
        if (!Number.isFinite(px) || px <= 0) return null;
        const chgRaw = (raw.chg !== undefined && raw.chg !== null) ? raw.chg : raw.day1;
        const chg = (chgRaw !== undefined && chgRaw !== null && Number.isFinite(Number(chgRaw))) ? Number(chgRaw) : null;
        const mcRaw = raw.marcap_eok ?? raw.marcapEok ?? (Number(raw.marcap) > 0 ? Number(raw.marcap) / 1e8 : null);
        const marcap_eok = (mcRaw !== null && mcRaw !== undefined && Number.isFinite(Number(mcRaw)) && Number(mcRaw) > 0) ? Number(mcRaw) : null;
        return {
            price: px,
            chg,
            marcap_eok,
            ts: Number(raw.ts || fallbackTs || Date.now())
        };
    }

    function mergeIntoStore(quoteMap, ts) {
        if (!quoteMap || typeof quoteMap !== 'object') return {};
        const nowTs = Number(ts || Date.now());
        const normalized = {};
        const hmStocks = (window._dajavataHeatmapLiveCache && window._dajavataHeatmapLiveCache.data && window._dajavataHeatmapLiveCache.data.stocks)
            ? window._dajavataHeatmapLiveCache.data.stocks
            : null;
        for (const [rawCode, rawInfo] of Object.entries(quoteMap)) {
            const up = String(rawCode || '').trim().toUpperCase();
            if (!up) continue;
            const norm = normalizeSingleQuote(rawInfo, nowTs);
            if (!norm) continue;
            const prev = _extraQuotesByCode[up];
            if (prev && Number(prev.ts || 0) > norm.ts) continue;
            // 기존 marcap_eok 보존 (단발 realtime API는 marcap_eok를 안 주는 경우가 있음)
            if (norm.marcap_eok === null) {
                const prevMc = (prev && prev.marcap_eok) || (hmStocks && hmStocks[up] && Number(hmStocks[up].marcap_eok) > 0 ? Number(hmStocks[up].marcap_eok) : null);
                if (prevMc) norm.marcap_eok = prevMc;
            }
            _extraQuotesByCode[up] = norm;
            normalized[up] = norm;
            if (hmStocks) {
                const prevHm = hmStocks[up] || {};
                hmStocks[up] = {
                    price: norm.price,
                    chg: norm.chg !== null ? norm.chg : prevHm.chg,
                    marcap_eok: norm.marcap_eok !== null ? norm.marcap_eok : prevHm.marcap_eok
                };
            }
        }
        return normalized;
    }

    function isKrOrUsMarketHours() {
        try {
            const now = new Date();
            const krParts = new Intl.DateTimeFormat('en-US', {
                timeZone: 'Asia/Seoul',
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(now);
            const krMap = {};
            krParts.forEach(p => { krMap[p.type] = p.value; });
            const krWk = !['Sat', 'Sun'].includes(krMap.weekday);
            const krMin = (Number(krMap.hour) % 24) * 60 + Number(krMap.minute);
            if (krWk && krMin >= 530 && krMin <= 940) return true; // 08:50 ~ 15:40 KST

            const usParts = new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/New_York',
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(now);
            const usMap = {};
            usParts.forEach(p => { usMap[p.type] = p.value; });
            const usWk = !['Sat', 'Sun'].includes(usMap.weekday);
            const usMin = (Number(usMap.hour) % 24) * 60 + Number(usMap.minute);
            if (usWk && usMin >= 560 && usMin <= 980) return true; // 09:20 ~ 16:20 ET
        } catch (e) {}
        return false;
    }

    try {
        if (typeof BroadcastChannel !== 'undefined') {
            _quotesBc = new BroadcastChannel('dajavata_quotes_v1');
            _quotesBc.onmessage = (ev) => {
                try {
                    const msg = ev && ev.data;
                    if (!msg) return;
                    if (msg.type === 'quotes' && msg.data && msg.data.ok) {
                        const msgTs = Number(msg.ts || 0);
                        const curCache = window._dajavataHeatmapLiveCache;
                        const msgWarming = msg.data.warming === true;
                        const curIsLive = Boolean(curCache && curCache.data && curCache.data.warming !== true);
                        // [v180 D-15] Never overwrite fresh live quotes/FX with stale warming:true cold seeds
                        if (msgWarming && curIsLive) return;
                        if (curCache && Number(curCache.ts || 0) >= msgTs) return;
                        window._dajavataHeatmapLiveCache = { ts: msgTs || Date.now(), data: msg.data };
                        if (msg.data.stocks) mergeIntoStore(msg.data.stocks, msgTs || Date.now());
                        if (msg.data.indices && msg.data.indices.USDKRW) {
                            const u = msg.data.indices.USDKRW;
                            const px = Number(u.price || u.val || 0);
                            const prevFx = window._dajavataMarketIndicesCache;
                            if (px > 900 && px < 2500 && (!msgWarming || !(prevFx && prevFx._isLive))) {
                                if (!window._dajavataMarketIndicesCache) window._dajavataMarketIndicesCache = { indices: {} };
                                if (!window._dajavataMarketIndicesCache.indices) window._dajavataMarketIndicesCache.indices = {};
                                window._dajavataMarketIndicesCache.indices.USDKRW = u;
                                window._dajavataMarketIndicesCache._isLive = !msgWarming;
                                window.dispatchEvent(new CustomEvent('dajavata:fx-updated', { detail: { rate: px, source: msgWarming ? 'warming' : 'live', fromTab: true, updatedAt: msg.data.updated_at || null } }));
                            }
                        }
                        if (msg.data.updated_at && !msgWarming) window._mainHomeLiveUpdatedAt = String(msg.data.updated_at);
                        if (!msgWarming) applyToGlobalPools(msg.data);
                        if (typeof window.updateDajavataHeaderBadge === 'function') window.updateDajavataHeaderBadge();
                        const count = (msg.data.stocks && typeof msg.data.stocks === 'object') ? Object.keys(msg.data.stocks).length : 0;
                        window.dispatchEvent(new CustomEvent('dajavata:live-quotes-updated', { detail: { ts: msgTs || Date.now(), count, fromTab: true, source: 'broadcast', quotes: msg.data.stocks || {} } }));
                    } else if (msg.type === 'upsert' && msg.quotes && typeof msg.quotes === 'object') {
                        upsertQuotes(msg.quotes, { source: msg.source || 'broadcast', market: msg.market || 'MIXED', updatedAt: msg.updatedAt || null, fromTab: true, ts: Number(msg.ts || Date.now()) });
                    }
                } catch (e) {}
            };
        }
    } catch (e) {
        _quotesBc = null;
    }

    function applyToGlobalPools(payload) {
        const stMap = payload && payload.stocks;
        if (!stMap || typeof stMap !== 'object') return 0;
        const _keys = Object.keys(stMap);
        if (!_keys.length || _keys.every(k => String(k).toUpperCase().startsWith('KRW-'))) return 0;
        const nowTs = Date.now();
        let patched = 0;

        const patchRow = (item) => {
            if (!item) return;
            const cd = String(item.code || item.symbol || '').trim();
            if (!cd) return;
            const info = stMap[cd] || stMap[cd.toUpperCase()];
            if (!info || !(Number(info.price) > 0)) return;
            item.current_price = Number(info.price);
            if (info.chg !== null && info.chg !== undefined && Number.isFinite(Number(info.chg))) {
                item.day1 = Number(info.chg);
            }
            if (Number(info.marcap_eok) > 0) {
                item.marcap = Number(info.marcap_eok) * 1e8;
            }
            item._liveLocked = true;
            item._liveQuoteTs = nowTs;
            patched += 1;
        };

        if (Array.isArray(window.allStocks)) {
            window.allStocks.forEach(patchRow);
        }
        if (window.globalThemeDetailsStore && typeof window.globalThemeDetailsStore === 'object') {
            Object.values(window.globalThemeDetailsStore).forEach((arr) => {
                if (Array.isArray(arr)) arr.forEach(patchRow);
            });
        }
        return patched;
    }

    function getStockQuote(code) {
        const cd = String(code || '').trim().toUpperCase();
        if (!cd) return null;
        const extra = _extraQuotesByCode[cd] || null;
        const cache = window._dajavataHeatmapLiveCache;
        const stMap = cache && cache.data && cache.data.stocks;
        const rawHm = (stMap && typeof stMap === 'object') ? (stMap[cd] || stMap[String(code || '').trim()]) : null;
        const hmNorm = rawHm ? normalizeSingleQuote(rawHm, Number(cache.ts || Date.now())) : null;
        if (extra && hmNorm) {
            const best = extra.ts >= hmNorm.ts ? extra : hmNorm;
            return {
                price: best.price,
                chg: best.chg !== null ? best.chg : (extra.chg !== null ? extra.chg : hmNorm.chg),
                marcap_eok: best.marcap_eok !== null ? best.marcap_eok : (extra.marcap_eok || hmNorm.marcap_eok || null),
                ts: best.ts
            };
        }
        return extra || hmNorm || null;
    }

    function getAllQuotes() {
        const merged = Object.create(null);
        const cache = window._dajavataHeatmapLiveCache;
        const stMap = cache && cache.data && cache.data.stocks;
        if (stMap && typeof stMap === 'object') {
            const cTs = Number(cache.ts || Date.now());
            for (const [k, v] of Object.entries(stMap)) {
                const norm = normalizeSingleQuote(v, cTs);
                if (norm) merged[String(k).toUpperCase()] = norm;
            }
        }
        for (const [k, v] of Object.entries(_extraQuotesByCode)) {
            if (!merged[k] || Number(v.ts || 0) >= Number(merged[k].ts || 0)) {
                merged[k] = {
                    price: v.price,
                    chg: v.chg !== null ? v.chg : (merged[k] ? merged[k].chg : null),
                    marcap_eok: v.marcap_eok !== null ? v.marcap_eok : (merged[k] ? merged[k].marcap_eok : null),
                    ts: v.ts
                };
            }
        }
        return merged;
    }

    function upsertQuotes(quoteMap, opts = {}) {
        const nowTs = Number(opts.ts || Date.now());
        const normalized = mergeIntoStore(quoteMap, nowTs);
        const keys = Object.keys(normalized);
        if (keys.length === 0) return 0;
        applyToGlobalPools({ stocks: normalized });
        if (opts.updatedAt) {
            window._mainHomeLiveUpdatedAt = String(opts.updatedAt);
            if (typeof window.updateDajavataHeaderBadge === 'function') window.updateDajavataHeaderBadge();
        }
        if (!opts.fromTab && _quotesBc) {
            try {
                _quotesBc.postMessage({
                    type: 'upsert',
                    ts: nowTs,
                    source: opts.source || 'upsert',
                    market: opts.market || 'MIXED',
                    updatedAt: opts.updatedAt || null,
                    quotes: normalized
                });
            } catch (e) {}
        }
        if (!opts.silent) {
            try {
                window.dispatchEvent(new CustomEvent('dajavata:live-quotes-updated', {
                    detail: {
                        ts: nowTs,
                        count: keys.length,
                        source: opts.source || 'upsert',
                        market: opts.market || 'MIXED',
                        fromTab: !!opts.fromTab,
                        quotes: normalized
                    }
                }));
            } catch (e) {}
        }
        return keys.length;
    }

    async function fetchOrReuse(force = false, ttlMs = 60000) {
        const cache = window._dajavataHeatmapLiveCache;
        const wasWarming = !!(cache && cache.data && cache.data.warming === true);
        const effectiveTtl = wasWarming ? Math.min(ttlMs, 4500) : ttlMs;
        if (!force && cache && cache.data && cache.data.stocks && Object.keys(cache.data.stocks).length > 0) {
            if ((Date.now() - Number(cache.ts || 0)) < effectiveTtl) {
                return cache.data;
            }
        }
        if (_inFlightPromise && !force) {
            return _inFlightPromise;
        }
        if (_inFlightPromise && force) {
            try { await _inFlightPromise; } catch (e) {}
        }

        const url = `${LIVE_API_BASE}/api/market/heatmap-live${force ? `?refresh=true&t=${Date.now()}` : (wasWarming ? `?t=${Date.now()}` : `?t=${Math.floor(Date.now() / 30000)}`)}`;
        const p = (async () => {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 35000);
            try {
                const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
                clearTimeout(tid);
                if (!res || !res.ok) return null;
                const data = await res.json();
                if (!data || !data.ok) return null;
                const nowTs = Date.now();
                const isWarmingPayload = data.warming === true;
                const prevLiveCache = window._dajavataHeatmapLiveCache;
                const prevWasLive = Boolean(prevLiveCache && prevLiveCache.data && prevLiveCache.data.warming !== true);
                const prevUpd = String((prevLiveCache && prevLiveCache.data && prevLiveCache.data.updated_at) || '');
                const nextUpd = String(data.updated_at || '');
                const isOlderWarming = isWarmingPayload && prevUpd && nextUpd && nextUpd < prevUpd;
                if ((!isWarmingPayload || !prevWasLive) && !isOlderWarming) {
                    window._dajavataHeatmapLiveCache = { ts: nowTs, data };
                }
                // [v138 U-02] Sync live Yahoo/Naver USD/KRW FX into global cache + notify TraderRoom/Pro/Suite
                if (data.indices && data.indices.USDKRW && Number(data.indices.USDKRW.price) >= 900) {
                    const isLiveFx = !isWarmingPayload;
                    const prevFx = window._dajavataMarketIndicesCache;
                    if (isLiveFx || !(prevFx && prevFx._isLive)) {
                        window._dajavataMarketIndicesCache = {
                            ...(prevFx || {}),
                            indices: { ...((prevFx && prevFx.indices) || {}), ...data.indices },
                            updated_at: data.updated_at || (prevFx && prevFx.updated_at) || '',
                            _isLive: isLiveFx
                        };
                        try {
                            window.dispatchEvent(new CustomEvent('dajavata:fx-updated', {
                                detail: { rate: Number(data.indices.USDKRW.price), updatedAt: data.updated_at || '', isLive: isLiveFx }
                            }));
                        } catch (e) {}
                    }
                }
                const mergedBatch = (!isWarmingPayload || !prevWasLive) && data.stocks ? mergeIntoStore(data.stocks, nowTs) : {};
                if (data.updated_at && !isWarmingPayload) {
                    window._mainHomeLiveUpdatedAt = String(data.updated_at);
                }
                if (!isWarmingPayload) {
                    applyToGlobalPools(data);
                }
                if (typeof window.updateDajavataHeaderBadge === 'function') {
                    window.updateDajavataHeaderBadge();
                }
                const count = (data.stocks && typeof data.stocks === 'object') ? Object.keys(data.stocks).length : 0;
                if (!isWarmingPayload) {
                    try {
                        if (_quotesBc) _quotesBc.postMessage({ type: 'quotes', ts: nowTs, data });
                    } catch (e) {}
                }
                try {
                    window.dispatchEvent(new CustomEvent('dajavata:live-quotes-updated', { detail: { ts: nowTs, count, source: 'heatmap-live', market: 'KR', quotes: mergedBatch } }));
                } catch (e) {}
                return data;
            } catch (e) {
                clearTimeout(tid);
                return null;
            } finally {
                if (_inFlightPromise === p) _inFlightPromise = null;
            }
        })();
        _inFlightPromise = p;
        return p;
    }

    window.DajavataLiveQuotes = {
        fetchOrReuse,
        applyToGlobalPools,
        getStockQuote,
        getAllQuotes,
        upsertQuotes,
    };

    try {
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            if (!isKrOrUsMarketHours()) return;
            const cache = window._dajavataHeatmapLiveCache;
            const age = (cache && cache.ts) ? (Date.now() - Number(cache.ts)) : Infinity;
            if (age > 180000) {
                fetchOrReuse(false, 180000);
            }
        });
    } catch (e) {}
})();

document.addEventListener('DOMContentLoaded', () => {
    const tbody = document.getElementById('table-body');
    const headerTitle = document.querySelector('.header-title h1');
    const themeBadge = document.querySelector('.theme-badge');
    
    // 모바일 햄버거 메뉴 토글 ([v199 U01] Mobile closed drawer inert + Escape + ARIA state)
    const menuToggleBtn = document.getElementById('menu-toggle-btn');
    const sidebar = document.getElementById('sidebar');
    const sidebarOverlay = document.getElementById('sidebar-overlay');

    function syncSidebarA11y() {
        if (!sidebar) return;
        const isMobile = window.innerWidth <= 768;
        const isOpen = sidebar.classList.contains('open');
        const shouldHide = isMobile && !isOpen;
        try { sidebar.inert = shouldHide; } catch (e) {}
        if (shouldHide) sidebar.setAttribute('aria-hidden', 'true');
        else sidebar.removeAttribute('aria-hidden');
        if (menuToggleBtn) {
            menuToggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            menuToggleBtn.setAttribute('aria-controls', 'sidebar');
        }
    }

    function openSidebar() {
        if (!sidebar) return;
        sidebar.classList.add('open');
        if (sidebarOverlay) sidebarOverlay.classList.add('visible');
        syncSidebarA11y();
        const firstFocus = sidebar.querySelector('input, button, a, li[tabindex], [tabindex="0"]');
        if (firstFocus && typeof firstFocus.focus === 'function') {
            try { firstFocus.focus({ preventScroll: true }); } catch (e) {}
        }
    }
    function closeSidebar(restoreFocus = false) {
        if (!sidebar) return;
        sidebar.classList.remove('open');
        if (sidebarOverlay) sidebarOverlay.classList.remove('visible');
        syncSidebarA11y();
        if (restoreFocus && menuToggleBtn && typeof menuToggleBtn.focus === 'function') {
            try { menuToggleBtn.focus({ preventScroll: true }); } catch (e) {}
        }
    }

    window.closeMobileSidebarDrawer = closeSidebar;
    syncSidebarA11y();
    window.addEventListener('resize', syncSidebarA11y);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sidebar && sidebar.classList.contains('open') && window.innerWidth <= 768) {
            e.preventDefault();
            closeSidebar(true);
        }
    });

    if (menuToggleBtn) {
        menuToggleBtn.addEventListener('click', () => {
            sidebar.classList.contains('open') ? closeSidebar(true) : openSidebar();
        });
    }
    if (sidebarOverlay) {
        sidebarOverlay.addEventListener('click', () => closeSidebar(true));
    }

    // 모바일에서 메뉴 항목을 클릭하면 사이드바 자동으로 닫기
    document.querySelectorAll('.menu-section li').forEach(li => {
        li.addEventListener('click', () => {
            if (window.innerWidth <= 768) closeSidebar();
        });
    });

    // API URL
    const API_BASE = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? 'http://localhost:8001' : 'https://dajavata-backend.onrender.com';
    const API_URL = `${API_BASE}/api/themes`;
    const INSIGHTS_API_URL = `${API_BASE}/api/insights`;

    function fetchWithTimeout(url, options = {}, timeoutMs = 2500) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        const opts = { ...options, signal: controller.signal };
        return fetch(url, opts).finally(() => clearTimeout(timeoutId));
    }
    
    // Store fetched data globally for filtering
    window.allThemes = [];
    window.allStocks = [];
    window.allInsights = [];

    // =========================================================================
    // [SEO & Deep-Linking] URL 라우터 및 동적 메타태그 관리
    // =========================================================================
    const DEFAULT_SITE_TITLE = "DAJAVATA(다자바타) - 주식 테마 수급 분석 & AI 차트 스캐너";
    const DEFAULT_SITE_DESC = "실시간 국내외 주식 테마 수급 분석, AI 차트 스캐너, ICT 스마트 머니 시그널 및 심층 기업 분석 칼럼 제공";

    function buildCanonicalUrl(explicitUrl) {
        if (explicitUrl) return String(explicitUrl).replace(/^https?:\/\/www\.dajavata\.com/i, 'https://dajavata.com');
        try {
            const cur = new URL(window.location.href);
            const viewParam = cur.searchParams.get('view');
            const idParam = cur.searchParams.get('id');
            if (viewParam === 'company') return 'https://dajavata.com/company/';
            if (viewParam === 'company-detail' && idParam && /^[A-Za-z0-9._-]+$/.test(idParam)) {
                return `https://dajavata.com/company/${encodeURIComponent(idParam)}`;
            }
            if (viewParam === 'learning') return 'https://dajavata.com/learning/';
            if (viewParam === 'learning-detail' && idParam && /^[A-Za-z0-9._-]+$/.test(idParam)) {
                return `https://dajavata.com/learning/${encodeURIComponent(idParam)}`;
            }
            if (viewParam === 'books' || viewParam === 'math') return 'https://dajavata.com/books/';
            if ((viewParam === 'books-detail' || viewParam === 'math-detail') && idParam && /^[A-Za-z0-9._-]+$/.test(idParam)) {
                return `https://dajavata.com/books/${encodeURIComponent(idParam)}`;
            }
            return 'https://dajavata.com/';
        } catch (e) {
            return 'https://dajavata.com/';
        }
    }

    function setArticleJsonLd(post, urlStr, descStr) {
        try {
            const old = document.getElementById('dajavata-article-jsonld');
            if (!post) {
                if (old) old.remove();
                return;
            }
            const firstImg = (post.blocks || []).find(b => b && b.type === 'image' && b.url);
            const imgUrl = firstImg
                ? (String(firstImg.url).startsWith('http') ? firstImg.url : `https://dajavata.com/${String(firstImg.url).replace(/^\/+/, '')}`)
                : 'https://dajavata.com/og-image.png';
            const kstTodayStr = (() => {
                try {
                    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
                } catch (e) {
                    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                }
            })();
            const schema = {
                '@context': 'https://schema.org',
                '@type': 'Article',
                headline: post.title || DEFAULT_SITE_TITLE,
                description: descStr || DEFAULT_SITE_DESC,
                datePublished: post.date || kstTodayStr,
                dateModified: post.date || kstTodayStr,
                mainEntityOfPage: { '@type': 'WebPage', '@id': urlStr },
                image: [imgUrl],
                author: { '@type': 'Organization', name: 'DAJAVATA' },
                publisher: { '@type': 'Organization', name: 'DAJAVATA', url: 'https://dajavata.com/' }
            };
            const el = old || document.createElement('script');
            el.type = 'application/ld+json';
            el.id = 'dajavata-article-jsonld';
            el.textContent = JSON.stringify(schema);
            if (!old) document.head.appendChild(el);
        } catch (e) {}
    }

    function setRobotsMeta(content) {
        try {
            const p = window.location.pathname || '/';
            const isRoot = (p === '/' || p === '/index.html');
            let el = document.querySelector('meta[name="robots"]');
            if (content) {
                if (!el) {
                    el = document.createElement('meta');
                    el.name = 'robots';
                    document.head.appendChild(el);
                }
                el.content = content;
            } else if (el && isRoot) {
                el.remove();
            }
        } catch (e) {}
    }

    function setPageSeo(title, desc, canonicalUrl, articlePost = null) {
        try {
            setRobotsMeta(null);
            document.title = title ? `${title} | DAJAVATA(다자바타)` : DEFAULT_SITE_TITLE;
            
            let metaDesc = document.querySelector('meta[name="description"]');
            if (!metaDesc) {
                metaDesc = document.createElement('meta');
                metaDesc.name = 'description';
                document.head.appendChild(metaDesc);
            }
            metaDesc.content = desc || DEFAULT_SITE_DESC;

            const finalCanon = buildCanonicalUrl(canonicalUrl);

            let ogTitle = document.querySelector('meta[property="og:title"]');
            if (ogTitle) ogTitle.content = document.title;
            
            let ogDesc = document.querySelector('meta[property="og:description"]');
            if (ogDesc) ogDesc.content = desc || DEFAULT_SITE_DESC;

            let ogUrl = document.querySelector('meta[property="og:url"]');
            if (ogUrl) ogUrl.content = finalCanon;

            let linkCanon = document.querySelector('link[rel="canonical"]');
            if (linkCanon) linkCanon.href = finalCanon;

            setArticleJsonLd(articlePost, finalCanon, desc || DEFAULT_SITE_DESC);
        } catch (e) {
            console.warn('setPageSeo failed:', e);
        }
    }

    window.dajavataUpdateSeoMeta = setPageSeo;
    let isHandlingPopState = false;
    let _scannerRouteSeq = 0;
    let _scannerPresetTimer = null;
    let _scannerCmpTimer = null;
    let _scannerQlTimer = null;
    function cancelPendingScannerRouteTimers() {
        _scannerRouteSeq += 1;
        if (_scannerPresetTimer) { clearTimeout(_scannerPresetTimer); _scannerPresetTimer = null; }
        if (_scannerCmpTimer) { clearTimeout(_scannerCmpTimer); _scannerCmpTimer = null; }
        if (_scannerQlTimer) { clearTimeout(_scannerQlTimer); _scannerQlTimer = null; }
    }
    window._dajavataUserNavigated = false;

    const VIEW_ALLOWED_URL_PARAMS = {
        home: ['view'],
        scanner: ['view', 'code', 'symbol', 'tf', 'preset', 'ql', 'ql2', 'ql3', 'cmp', 'compare', 'market'],
        'formula-vault': ['view'],
        trader: ['view', 'tab', 'sub', 'code', 'action'],
        quant: ['view', 'tab', 'market', 'sub', 'cat', 'month', 'code'],
        'news-wire': ['view', 'tab', 'q', 'code'],
        news: ['view', 'tab', 'q', 'code'],
        'market-note': ['view', 'tab'],
        'market-intel': ['view', 'tab'],
        community: ['view', 'tab'],
        screener: ['view', 'tab'],
        watchlist: ['view', 'tab'],
        themes: ['view', 'action', 'page', 'name'],
        theme: ['view', 'name', 'page'],
        'theme-detail': ['view', 'name', 'page'],
        stocks: ['view', 'action', 'page', 'name', 'filter', 'q'],
        'all-stocks': ['view', 'page', 'name', 'filter', 'q'],
        insights: ['view', 'page'],
        insight: ['view', 'id', 'name'],
        'insights-detail': ['view', 'id', 'name'],
        company: ['view', 'page'],
        'company-detail': ['view', 'id', 'name'],
        learning: ['view', 'page'],
        'learning-detail': ['view', 'id', 'name'],
        books: ['view', 'page', 'cat'],
        'books-detail': ['view', 'id', 'name'],
        math: ['view', 'page'],
        'math-detail': ['view', 'id', 'name']
    };

    function getAllowedParamsForView(viewName) {
        const v = String(viewName || '').trim();
        if (!v) return null;
        if (VIEW_ALLOWED_URL_PARAMS[v]) return VIEW_ALLOWED_URL_PARAMS[v];
        if (v.startsWith('trader')) return VIEW_ALLOWED_URL_PARAMS.trader;
        if (v.startsWith('quant')) return VIEW_ALLOWED_URL_PARAMS.quant;
        return ['view', 'tab', 'page', 'id', 'name', 'action'];
    }

    function updateUrlState(params, replace = false) {
        if (isHandlingPopState) return;
        if (!replace) window._dajavataUserNavigated = true;
        try {
            const url = new URL(window.location.href);
            // [P1-14] 뷰 전환 시 이전 뷰의 잔여 쿼리 파라미터(sub, code, market, preset 등) 화이트리스트 기반 자동 정리
            if ('view' in params) {
                const targetView = params.view;
                const allowed = targetView ? new Set(getAllowedParamsForView(targetView)) : new Set();
                Array.from(url.searchParams.keys()).forEach((k) => {
                    if (!(k in params) && !allowed.has(k)) {
                        url.searchParams.delete(k);
                    }
                });
            }
            if (params.view !== 'quant' && !('market' in params) && params.view !== 'scanner') {
                url.searchParams.delete('market');
            }
            if (!('page' in params) && params.view !== undefined) {
                url.searchParams.delete('page');
            }
            if (!('code' in params) && params.view !== 'scanner' && params.view !== 'trader') {
                url.searchParams.delete('code');
            }
            Object.keys(params).forEach(k => {
                if (params[k] === null || params[k] === undefined || params[k] === '') {
                    url.searchParams.delete(k);
                } else {
                    url.searchParams.set(k, params[k]);
                }
            });
            const nextUrl = url.toString();
            if (replace) {
                window.history.replaceState({ ...params }, '', nextUrl);
            } else if (nextUrl !== window.location.href) {
                window.history.pushState({ ...params }, '', nextUrl);
            }
        } catch (e) {
            console.warn('updateUrlState failed:', e);
        }
    }
    window._dajavataUpdateUrlState = updateUrlState;

    // 간단한 토스트 알림 헬퍼
    function showToast(message) {
        let toast = document.getElementById('dajavata-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'dajavata-toast';
            toast.style.cssText = 'position:fixed; bottom:30px; left:50%; transform:translateX(-50%); background:rgba(15,23,42,0.95); color:#fff; border:1px solid #3b82f6; padding:10px 22px; border-radius:8px; font-size:13px; font-weight:600; z-index:99999; box-shadow:0 8px 24px rgba(0,0,0,0.5); opacity:0; transition:opacity 0.2s ease; pointer-events:none;';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.style.opacity = '1';
        if (toast._hideTimer) clearTimeout(toast._hideTimer);
        toast._hideTimer = setTimeout(() => {
            toast.style.opacity = '0';
            toast._hideTimer = null;
        }, 2200);
    }

    // 브라우저 5MB 쿼터 초과(QuotaExceededError) 방지 안전 로컬스토리지 헬퍼
    function safeSetLocalStorage(key, val) {
        try {
            localStorage.setItem(key, val);
        } catch (e) {
            console.warn(`[LocalStorage] Failed to set ${key} (QuotaExceededError):`, e);
        }
    }

    // KST(한국시간 UTC+9) 변환 — 모든 타임존 브라우저·크롤러에서 이중 시프트 없이 정확한 UTC Epoch Date 반환
    function getRawKstDate(d) {
        const nowEpoch = Date.now();
        const nowKstParts = new Date(nowEpoch + 9 * 3600000);
        if (typeof d === 'string') {
            const s = d.trim();
            const m = s.match(/^(\d{2})\.(\d{2})\s+(\d{2}):(\d{2})$/);
            if (m) {
                const mo = parseInt(m[1], 10) - 1;
                const dd = parseInt(m[2], 10);
                const hh = parseInt(m[3], 10);
                const mi = parseInt(m[4], 10);
                let yr = nowKstParts.getUTCFullYear();
                if (mo === 11 && nowKstParts.getUTCMonth() === 0) yr -= 1;
                else if (mo === 0 && nowKstParts.getUTCMonth() === 11) yr += 1;
                return new Date(Date.UTC(yr, mo, dd, hh - 9, mi, 0));
            }
            const isoKst = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
            if (isoKst) {
                return new Date(Date.UTC(
                    parseInt(isoKst[1], 10),
                    parseInt(isoKst[2], 10) - 1,
                    parseInt(isoKst[3], 10),
                    parseInt(isoKst[4], 10) - 9,
                    parseInt(isoKst[5], 10),
                    parseInt(isoKst[6] || '0', 10)
                ));
            }
        }
        const base = d ? (d instanceof Date ? new Date(d.getTime()) : new Date(d)) : new Date();
        return !isNaN(base.getTime()) ? base : new Date();
    }

    function getKstDate(d) {
        return getRawKstDate(d);
    }

    function formatKstTime(rawVal, fallbackDate) {
        const activeDate = fallbackDate || window._themeUpdatedAt || window._stockUpdatedAt;
        const target = activeDate || rawVal;
        const kst = new Date(getKstDate(target).getTime() + 9 * 3600000);
        const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(kst.getUTCDate()).padStart(2, '0');
        const hh = String(kst.getUTCHours()).padStart(2, '0');
        const mi = String(kst.getUTCMinutes()).padStart(2, '0');
        return `${mm}.${dd} ${hh}:${mi}`;
    }

    function formatFullKstHeader(fallbackDate) {
        const kst = new Date(getKstDate(fallbackDate || window._themeUpdatedAt || window._stockUpdatedAt).getTime() + 9 * 3600000);
        const yyyy = kst.getUTCFullYear();
        const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(kst.getUTCDate()).padStart(2, '0');
        const hh = String(kst.getUTCHours()).padStart(2, '0');
        const mi = String(kst.getUTCMinutes()).padStart(2, '0');
        return `최근 업데이트: ${yyyy}.${mm}.${dd} ${hh}:${mi} (KST)`;
    }

    function updateHeaderBadge() {
        const badgeText = document.getElementById('header-update-text');
        const badgeWrap = document.getElementById('header-update-badge');
        if (!badgeText) return;
        if (currentMode === 'insights') {
            if (badgeWrap) badgeWrap.style.display = 'none';
            return;
        }
        if (badgeWrap) badgeWrap.style.display = 'inline-flex';
        let targetDate = (currentMode === 'stocks') ? (window._stockUpdatedAt || window._themeUpdatedAt) : (window._themeUpdatedAt || window._stockUpdatedAt);
        const liveUpdatedRaw = window._mainHomeLiveUpdatedAt || (window._dajavataHeatmapLiveCache && window._dajavataHeatmapLiveCache.data && window._dajavataHeatmapLiveCache.data.updated_at);
        if (liveUpdatedRaw) {
            const liveDt = getKstDate(liveUpdatedRaw);
            if (!targetDate || (liveDt && liveDt.getTime() > targetDate.getTime())) {
                targetDate = liveDt;
            }
        }
        badgeText.textContent = formatFullKstHeader(targetDate);
    }
    window.updateDajavataHeaderBadge = updateHeaderBadge;

    // 전체 종목 데이터를 로드하는 Promise (동일 출처 Fresh-First + 싱글톤 중복 방지 + 폴백)
    let _allStocksInFlight = null;
    async function loadAllStocks() {
        if (window.allStocks && window.allStocks.length > 50) return window.allStocks;
        if (_allStocksInFlight) return _allStocksInFlight;

        _allStocksInFlight = (async () => {
        const cacheBuster = Math.floor(Date.now() / 180000);
        const isLocalHost = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

        const tryFetchJson = async (url, timeoutMs) => {
            try {
                const res = await fetchWithTimeout(url, { cache: 'no-cache' }, timeoutMs);
                if (!res || !res.ok) return null;
                const serverDate = res.headers.get('date');
                const text = await res.text();
                if (text.trim().startsWith('<')) return null;
                const parsed = JSON.parse(text);
                const list = Array.isArray(parsed) ? parsed : (parsed.stocks || []);
                if (!list || list.length <= 50) return null;
                const sampleUpd = parsed.updated_at || (list[0] && list[0].update) || serverDate || null;
                return { list, updated: sampleUpd };
            } catch (e) {
                return null;
            }
        };

        const isFreshStockSnapshot = (upd) => {
            const dt = upd ? getRawKstDate(upd) : null;
            if (!dt || isNaN(dt.getTime())) return false;
            const ageMin = (Date.now() - dt.getTime()) / 60000;
            const kstNow = new Date(Date.now() + 9 * 3600000);
            const day = kstNow.getUTCDay();
            const mins = kstNow.getUTCHours() * 60 + kstNow.getUTCMinutes();
            const isMarketWindow = (day >= 1 && day <= 5 && mins >= 480 && mins <= 1290);
            return ageMin <= (isMarketWindow ? 75 : 840);
        };

        // 1. Cloudflare 동일 출처 정적 JSON(50ms) 우선 조회 → 최신이면 GitHub Raw 중복 다운로드 생략
        let best = await tryFetchJson(`data/all_stocks.json?t=${cacheBuster}`, 2500);
        if (!isLocalHost && (!best || !isFreshStockSnapshot(best.updated))) {
            const rawRes = await tryFetchJson(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/all_stocks.json?t=${cacheBuster}`, 3000);
            if (rawRes) {
                if (!best) {
                    best = rawRes;
                } else {
                    const rDt = rawRes.updated ? getRawKstDate(rawRes.updated) : null;
                    const bDt = best.updated ? getRawKstDate(best.updated) : null;
                    if (rDt && bDt && rDt.getTime() > bDt.getTime()) {
                        best = rawRes;
                    }
                }
            }
        }

        // 정적/Raw 모두 실패한 경우에만 백엔드 API 및 jsDelivr CDN 폴백
        if (!best) {
            best = await tryFetchJson(`${API_BASE}/api/stocks/fundamentals`, 3000);
        }
        if (!best) {
            best = await tryFetchJson(`https://cdn.jsdelivr.net/gh/sjsks1/dajavata-backend@main/data/all_stocks.json?t=${cacheBuster}`, 3500);
        }

        if (best && best.list && best.list.length > 50) {
            window.allStocks = best.list;
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.applyToGlobalPools === 'function') {
                const allLiveQuotes = typeof window.DajavataLiveQuotes.getAllQuotes === 'function'
                    ? window.DajavataLiveQuotes.getAllQuotes()
                    : (window._dajavataHeatmapLiveCache && window._dajavataHeatmapLiveCache.data && window._dajavataHeatmapLiveCache.data.stocks);
                if (allLiveQuotes && Object.keys(allLiveQuotes).length > 0) {
                    window.DajavataLiveQuotes.applyToGlobalPools({ stocks: allLiveQuotes });
                }
            }
            window._stockUpdatedAt = getKstDate(best.updated || new Date());
            updateHeaderBadge();
            const defViewEl = document.getElementById('default-view-container');
            const mhEl = document.getElementById('main-home-dashboard');
            const isHomeVis = !!(currentMode === 'home' && mhEl && mhEl.style.display !== 'none' && (!defViewEl || defViewEl.style.display !== 'none'));
            if (isHomeVis && window.MainHome && typeof window.MainHome.syncLivePrices === 'function') {
                window.MainHome.syncLivePrices(false);
            }
            return window.allStocks;
        }

        return window.allStocks || [];
        })();
        try {
            return await _allStocksInFlight;
        } finally {
            _allStocksInFlight = null;
        }
    }

    async function loadInsights() {
        if (window.allInsights && Array.isArray(window.allInsights) && window.allInsights.length > 0) {
            return window.allInsights;
        }

        // 1. Cloudflare 정적 JSON (data/insights_db.json, ~50ms) 최우선 로드 (불필요한 Render 2초 타임아웃 제거)
        const staticUrls = [
            'data/insights_db.json',
            '/data/insights_db.json',
            'https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/insights_db.json'
        ];
        for (const url of staticUrls) {
            try {
                const res = await fetchWithTimeout(url, { cache: 'no-cache' }, 2500);
                if (res.ok) {
                    const text = await res.text();
                    if (!text.trim().startsWith('<')) {
                        const data = JSON.parse(text);
                        if (data && Array.isArray(data.posts)) {
                            window.allInsights = data.posts;
                            try { localStorage.setItem('dajavata_local_insights_db', JSON.stringify(data)); } catch (e) {}
                            if (!window._insightsApiSyncStarted) {
                                window._insightsApiSyncStarted = true;
                                fetchWithTimeout(INSIGHTS_API_URL, { cache: 'no-cache' }, 3000)
                                    .then(r => (r && r.ok ? r.json() : null))
                                    .then(d => {
                                        if (d && Array.isArray(d.posts) && d.posts.length > (window.allInsights || []).length) {
                                            window.allInsights = d.posts;
                                            try { localStorage.setItem('dajavata_local_insights_db', JSON.stringify(d)); } catch (e) {}
                                        }
                                    })
                                    .catch(() => {});
                            }
                            return window.allInsights;
                        }
                    }
                }
            } catch (err) {}
        }

        // 2. 백엔드 실시간 API 폴백
        try {
            const response = await fetchWithTimeout(INSIGHTS_API_URL, { cache: 'no-cache' }, 2500);
            if (response.ok) {
                const data = await response.json();
                if (data && Array.isArray(data.posts)) {
                    window.allInsights = data.posts;
                    try { localStorage.setItem('dajavata_local_insights_db', JSON.stringify(data)); } catch (e) {}
                    return window.allInsights;
                }
            }
        } catch (error) {}

        // 3. 브라우저 로컬 저장소 확인 (오프라인 폴백)
        try {
            const localSaved = localStorage.getItem('dajavata_local_insights_db');
            if (localSaved) {
                const parsed = JSON.parse(localSaved);
                if (parsed && Array.isArray(parsed.posts)) {
                    window.allInsights = parsed.posts;
                    return window.allInsights;
                }
            }
        } catch (e) {}

        return window.allInsights || [];
    }

    // =========================================================================
    // [기업 개요 및 차트 분석] 독립 데이터 로더 (자체 CMS & 3-디렉터리 동기화)
    // =========================================================================
    window.allCompanyPosts = [];

    async function loadCompanyPosts() {
        if (window.allCompanyPosts && Array.isArray(window.allCompanyPosts) && window.allCompanyPosts.length > 0) {
            return window.allCompanyPosts;
        }

        // 백그라운드에서 최신 Render API와 조용히 동기화 (관리자 방금 작성 글 반영, 초기 렌더 블로킹 0ms)
        const syncApiInBackground = () => {
            if (window._companyApiSyncStarted) return;
            window._companyApiSyncStarted = true;
            fetchWithTimeout(`${API_BASE}/api/company`, { cache: 'no-cache' }, 3000)
                .then(res => (res && res.ok ? res.json() : null))
                .then(data => {
                    if (data && Array.isArray(data.posts) && data.posts.length > 0) {
                        const curLen = (window.allCompanyPosts || []).length;
                        if (data.posts.length >= curLen) {
                            window.allCompanyPosts = data.posts;
                            try { localStorage.setItem('dajavata_local_company_db', JSON.stringify(data)); } catch (e) {}
                        }
                    }
                })
                .catch(() => {});
        };

        // 1. Cloudflare 정적 JSON (data/company_db.json, ~50ms) 최우선 즉시 로드 (Googlebot & 방문자 체감 0.1초)
        const staticUrls = [
            'data/company_db.json',
            '/data/company_db.json',
            'https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/company_db.json'
        ];
        for (const url of staticUrls) {
            try {
                const res = await fetchWithTimeout(url, { cache: 'no-cache' }, 2500);
                if (res.ok) {
                    const text = await res.text();
                    if (!text.trim().startsWith('<')) {
                        const data = JSON.parse(text);
                        if (data && Array.isArray(data.posts) && data.posts.length > 0) {
                            window.allCompanyPosts = data.posts;
                            try { localStorage.setItem('dajavata_local_company_db', JSON.stringify(data)); } catch (e) {}
                            syncApiInBackground();
                            return window.allCompanyPosts;
                        }
                    }
                }
            } catch (err) {}
        }

        // 2. 정적 파일 실패 시 백엔드 실시간 API 폴백
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/company`, { cache: 'no-cache' }, 2500);
            if (res.ok) {
                const data = await res.json();
                if (data && Array.isArray(data.posts)) {
                    window.allCompanyPosts = data.posts;
                    try { localStorage.setItem('dajavata_local_company_db', JSON.stringify(data)); } catch (e) {}
                    return window.allCompanyPosts;
                }
            }
        } catch (e) {}

        // 3. 오프라인 로컬 저장소 폴백
        try {
            const localSaved = localStorage.getItem('dajavata_local_company_db');
            if (localSaved) {
                const parsed = JSON.parse(localSaved);
                if (parsed && Array.isArray(parsed.posts)) {
                    window.allCompanyPosts = parsed.posts;
                    return window.allCompanyPosts;
                }
            }
        } catch (e) {}

        return window.allCompanyPosts || [];
    }

    // =========================================================================
    // [학습 자료 (Learning Hub)] 독립 데이터 로더 (노션 완전 분리)
    // =========================================================================
    window.allLearningPosts = [];

    async function loadLearningPosts() {
        if (window.allLearningPosts && Array.isArray(window.allLearningPosts) && window.allLearningPosts.length > 0) {
            return window.allLearningPosts;
        }

        // 1. 정적 JSON (data/learning_db.json, ~50ms) 최우선 즉시 로드
        const staticUrls = [
            'data/learning_db.json',
            '/data/learning_db.json',
            'https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/learning_db.json'
        ];
        for (const url of staticUrls) {
            try {
                const res = await fetchWithTimeout(url, { cache: 'no-cache' }, 2500);
                if (res.ok) {
                    const text = await res.text();
                    if (!text.trim().startsWith('<')) {
                        const data = JSON.parse(text);
                        if (data && Array.isArray(data.posts) && data.posts.length > 0) {
                            window.allLearningPosts = data.posts;
                            try { localStorage.setItem('dajavata_local_learning_db', JSON.stringify(data)); } catch (e) {}
                            return window.allLearningPosts;
                        }
                    }
                }
            } catch (err) {}
        }

        // 2. 백엔드 실시간 API 폴백
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/learning`, { cache: 'no-cache' }, 2500);
            if (res.ok) {
                const data = await res.json();
                if (data && Array.isArray(data.posts)) {
                    window.allLearningPosts = data.posts;
                    try { localStorage.setItem('dajavata_local_learning_db', JSON.stringify(data)); } catch (e) {}
                    return window.allLearningPosts;
                }
            }
        } catch (e) {}

        // 3. 브라우저 로컬 저장소 확인 (오프라인 폴백)
        try {
            const localSaved = localStorage.getItem('dajavata_local_learning_db');
            if (localSaved) {
                const parsed = JSON.parse(localSaved);
                if (parsed && Array.isArray(parsed.posts)) {
                    window.allLearningPosts = parsed.posts;
                    return window.allLearningPosts;
                }
            }
        } catch (e) {}

        return window.allLearningPosts || [];
    }

    // =========================================================================
    // [투자 아카이브 (투자 서재 · 북리뷰)] 독립 데이터 로더 · 분야 필터 · 연관 도구 연동 (+ math 하위호환)
    // =========================================================================
    window.allBookPosts = [];
    window.allMathPosts = window.allBookPosts;
    window._activeBookCategory = 'all';

    const BOOK_CATEGORY_META = {
        stock: { label: '주식', icon: '📈', cls: 'book-cat-stock' },
        economy: { label: '경제·거시', icon: '🌍', cls: 'book-cat-economy' },
        realestate: { label: '부동산', icon: '🏠', cls: 'book-cat-realestate' },
        mindset: { label: '마인드·심리', icon: '🧠', cls: 'book-cat-mindset' }
    };

    const BOOK_LINKED_TOOL_META = {
        scanner: { label: 'AI 차트 스캐너 열기', icon: 'ph-chart-line-up' },
        quant: { label: '글로벌 퀀트 허브 열기', icon: 'ph-globe-hemisphere-west' },
        risk: { label: '1R 리스크 계산기 열기', icon: 'ph-calculator' },
        'market-note': { label: '마켓 인텔리전스 열기', icon: 'ph-pulse' },
        themes: { label: '주도 테마 수급 보기', icon: 'ph-squares-four' }
    };

    function getBookCatKey(post) {
        const bm = post && post.book_meta && typeof post.book_meta === 'object' ? post.book_meta : {};
        const raw = String(bm.bookCategory || bm.category || post?.book_category || 'stock').trim().toLowerCase();
        return BOOK_CATEGORY_META[raw] ? raw : 'stock';
    }

    function formatBookStars(rawRating) {
        const n = Number(rawRating);
        if (!Number.isFinite(n) || n <= 0) return '';
        const clamped = Math.min(5, Math.max(1, n));
        const full = Math.floor(clamped);
        const half = (clamped - full) >= 0.45 ? 1 : 0;
        const empty = Math.max(0, 5 - full - half);
        return '★'.repeat(full) + (half ? '☆' : '') + '☆'.repeat(empty) + ` ${clamped.toFixed(1)}`;
    }

    function openLinkedBookTool(toolKey) {
        const k = String(toolKey || '').trim().toLowerCase();
        if (k === 'scanner') {
            const li = document.querySelector('#scanner-menu-list li[data-action="chart-scanner"]');
            if (li) li.click();
            else if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
                currentMode = 'scanner';
                updateUrlState({ view: 'scanner', id: null, cat: null });
                window.ChartScanner.show();
            } else window.location.href = '/?view=scanner';
        } else if (k === 'quant') {
            const li = document.querySelector('#quant-menu-list li[data-action="quant-rising"]');
            if (li) li.click();
            else window.location.href = '/?view=quant&tab=quant-rising';
        } else if (k === 'risk') {
            const li = document.querySelector('#trader-menu-list li[data-action="trader-calc"]');
            if (li) li.click();
            else if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                updateUrlState({ view: 'trader', tab: 'trader-calc', id: null, cat: null });
                window.TraderRoom.navigate('trader-calc');
            } else window.location.href = '/?view=trader&tab=trader-calc';
        } else if (k === 'market-note') {
            const li = document.querySelector('#home-menu-list li[data-action="market-note"]');
            if (li) li.click();
            else if (window.MarketNote && typeof window.MarketNote.open === 'function') window.MarketNote.open();
            else window.location.href = '/?view=market-note';
        } else if (k === 'themes') {
            const li = document.querySelector('#theme-menu-list li[data-action="rising"]');
            if (li) li.click();
            else window.location.href = '/?view=themes&action=rising';
        }
    }

    async function loadBookPosts(forceReload = false) {
        if (!forceReload && window.allBookPosts && Array.isArray(window.allBookPosts) && window.allBookPosts.length > 0) {
            return window.allBookPosts;
        }
        const cb = Math.floor(Date.now() / 60000);
        const staticUrls = [
            `data/books_db.json?t=${cb}`,
            `/data/books_db.json?t=${cb}`,
            `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/books_db.json?t=${cb}`
        ];
        for (const url of staticUrls) {
            try {
                const res = await fetchWithTimeout(url, { cache: 'no-cache' }, 2500);
                if (res.ok) {
                    const text = await res.text();
                    if (!text.trim().startsWith('<')) {
                        const data = JSON.parse(text);
                        if (data && Array.isArray(data.posts)) {
                            window.allBookPosts = data.posts;
                            window.allMathPosts = window.allBookPosts;
                            try { localStorage.setItem('dajavata_local_books_db', JSON.stringify(data)); } catch (e) {}
                            return window.allBookPosts;
                        }
                    }
                }
            } catch (err) {}
        }
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/books`, { cache: 'no-cache' }, 2500);
            if (res.ok) {
                const data = await res.json();
                if (data && Array.isArray(data.posts)) {
                    window.allBookPosts = data.posts;
                    window.allMathPosts = window.allBookPosts;
                    try { localStorage.setItem('dajavata_local_books_db', JSON.stringify(data)); } catch (e) {}
                    return window.allBookPosts;
                }
            }
        } catch (e) {}
        try {
            const localSaved = localStorage.getItem('dajavata_local_books_db');
            if (localSaved) {
                const parsed = JSON.parse(localSaved);
                if (parsed && Array.isArray(parsed.posts)) {
                    window.allBookPosts = parsed.posts;
                    window.allMathPosts = window.allBookPosts;
                    return window.allBookPosts;
                }
            }
        } catch (e) {}
        return window.allBookPosts || [];
    }
    const loadMathPosts = loadBookPosts;

    let _dajavataKatexPromise = null;
    function loadKatexOnDemand() {
        if (typeof window.renderMathInElement === 'function') return Promise.resolve(true);
        if (_dajavataKatexPromise) return _dajavataKatexPromise;
        _dajavataKatexPromise = new Promise((resolve) => {
            if (!document.getElementById('dajavata-katex-css')) {
                const link = document.createElement('link');
                link.id = 'dajavata-katex-css';
                link.rel = 'stylesheet';
                link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
                link.crossOrigin = 'anonymous';
                document.head.appendChild(link);
            }
            const loadScript = (src, cb) => {
                const s = document.createElement('script');
                s.src = src;
                s.crossOrigin = 'anonymous';
                s.onload = () => cb(true);
                s.onerror = () => cb(false);
                document.head.appendChild(s);
            };
            loadScript('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js', (ok1) => {
                if (!ok1) return resolve(false);
                loadScript('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js', (ok2) => {
                    resolve(!!ok2 && typeof window.renderMathInElement === 'function');
                });
            });
        });
        return _dajavataKatexPromise;
    }

    function renderMathFormulasOnDemand(rootEl) {
        if (!rootEl) return;
        const txt = rootEl.textContent || '';
        if (!/(\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/.test(txt)) return;
        loadKatexOnDemand().then((ready) => {
            if (!ready || typeof window.renderMathInElement !== 'function') return;
            try {
                window.renderMathInElement(rootEl, {
                    delimiters: [
                        { left: '$$', right: '$$', display: true },
                        { left: '$', right: '$', display: false },
                        { left: '\\(', right: '\\)', display: false },
                        { left: '\\[', right: '\\]', display: true }
                    ],
                    throwOnError: false
                });
            } catch (e) {}
        });
    }

    window.loadAllStocks = loadAllStocks;
    // [v153 U-01] Defer 470KB all_stocks.json on Main Home until search focus or idle (cuts initial transfer ~45% with zero regression)
    let allStocksPromise = null;
    function getAllStocksPromise() {
        if (!allStocksPromise) allStocksPromise = loadAllStocks();
        return allStocksPromise;
    }
    try {
        const _initSp = new URLSearchParams(window.location.search || '');
        const _initView = (_initSp.get('view') || '').toLowerCase();
        if (_initView && _initView !== 'home' && _initView !== 'main-home') {
            allStocksPromise = loadAllStocks();
        } else {
            const _kickStocks = () => { getAllStocksPromise(); };
            document.querySelectorAll('.search-box input, #mobile-quick-search-btn').forEach(el => {
                el.addEventListener('focus', _kickStocks, { once: true });
                el.addEventListener('pointerdown', _kickStocks, { once: true });
            });
            window.addEventListener('load', () => {
                const ric = window.requestIdleCallback || ((cb) => setTimeout(cb, 1800));
                ric(() => getAllStocksPromise(), { timeout: 2800 });
            }, { once: true });
        }
    } catch (e) {
        allStocksPromise = loadAllStocks();
    }

    // 테마 상세 저장소 백그라운드 사전 로드 (지연 시간 0ms 달성)
    let themeDetailsStorePromise = null;
    function getThemeDetailsStore() {
        if (window.globalThemeDetailsStore && Object.keys(window.globalThemeDetailsStore).length > 20) {
            return Promise.resolve(window.globalThemeDetailsStore);
        }
        if (themeDetailsStorePromise) return themeDetailsStorePromise;

        themeDetailsStorePromise = (async () => {
            const cb = Math.floor(Date.now() / 180000);
            const cdnUrls = [
                `data/theme_details.json?t=${cb}`,
                `/data/theme_details.json?t=${cb}`,
                `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/theme_details.json?t=${cb}`,
                'https://cdn.jsdelivr.net/gh/sjsks1/dajavata-backend@main/data/theme_details.json',
                'https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/dajavata_backend/data/theme_details.json',
                'https://cdn.jsdelivr.net/gh/sjsks1/dajavata-backend@main/dajavata_backend/data/theme_details.json'
            ];
            for (const url of cdnUrls) {
                try {
                    const res = await fetch(url, { cache: 'no-cache' });
                    if (res.ok) {
                        const text = await res.text();
                        if (!text.trim().startsWith('<')) {
                            const parsed = JSON.parse(text);
                            if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 20) {
                                window.globalThemeDetailsStore = parsed;
                                return parsed;
                            }
                        }
                    }
                } catch (e) {}
            }
            return null;
        })();
        return themeDetailsStorePromise;
    }
    window.dajavataGetThemeDetailsStore = getThemeDetailsStore;
    // 초기 메인 홈/차트 대역폭 보호: 4.5초(비테마 딥링크는 9초) 유휴 시 백그라운드 프리페치 (테마/브리핑/피어 클릭 시에는 즉시 로드)
    const _tdInitView = (() => { try { return (new URLSearchParams(window.location.search || '').get('view') || '').toLowerCase(); } catch (e) { return ''; } })();
    const _tdPrefetchDelay = (_tdInitView && _tdInitView !== 'themes' && _tdInitView !== 'home' && _tdInitView !== 'main-home') ? 9000 : 4500;
    setTimeout(() => {
        if (!window.globalThemeDetailsStore) {
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(() => getThemeDetailsStore(), { timeout: 3000 });
            } else {
                getThemeDetailsStore();
            }
        }
    }, _tdPrefetchDelay);

    // Pagination State
    let currentDataList = [];
    let currentMode = 'themes';
    let currentPage = 1;
    let isThemeDetail = false;
    const itemsPerPage = 50;

    let previousState = {
        dataList: [],
        mode: 'themes',
        headerTitle: '전체 테마',
        themeBadge: '테마',
        page: 1
    };

    const searchInput = document.querySelector('.search-box input');

    // =========================================================================
    // [Deep-Linking Router] URL 파라미터 기반 뷰 디스패처 & 브라우저 히스토리 연동
    // =========================================================================
    async function dispatchRouteFromUrl(isInitial = false) {
        try {
            const params = new URLSearchParams(window.location.search);
            const view = params.get('view');
            const id = params.get('id');
            const name = params.get('name');
            const tab = params.get('tab');
            const action = params.get('action');

            // 1. 특정 인사이트 글 단독 조회 (?view=insight&id=xxx 또는 ?view=insights-detail&id=xxx)
            if ((view === 'insight' || view === 'insights-detail') && id) {
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const insightLi = document.querySelector('#insight-menu-list li[data-action="insights"]');
                if (insightLi) insightLi.classList.add('active');

                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">칼럼 본문을 불러오는 중입니다...</td></tr>';
                const insights = (window.allInsights && window.allInsights.length > 0) ? window.allInsights : await loadInsights();
                
                // ID 또는 종목코드/제목으로 일치하는 글 탐색
                const targetPost = insights.find(p => String(p.id) === String(id) || (p.title && p.title.includes(id)));
                if (targetPost) {
                    renderSingleInsight(targetPost, false);
                    return true;
                } else {
                    renderTable(insights, 'insights');
                    return true;
                }
            }

            // 2. 이것저것 목록 (?view=insights 또는 ?view=etc)
            if (view === 'insights' || view === 'etc') {
                currentMode = 'insights';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const insightLi = document.querySelector('#insight-menu-list li[data-action="insights"]');
                if (insightLi) insightLi.classList.add('active');

                headerTitle.textContent = "이것저것";
                themeBadge.textContent = "칼럼";
                if (previousState) {
                    previousState.mode = 'insights';
                    previousState.headerTitle = headerTitle.textContent;
                    previousState.themeBadge = themeBadge.textContent;
                }
                setPageSeo("이것저것", "다자바타 이것저것 시장 분석 칼럼");
                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">칼럼 데이터를 불러오는 중입니다...</td></tr>';
                const insights = (window.allInsights && window.allInsights.length > 0) ? window.allInsights : await loadInsights();
                const thead = document.querySelector('#theme-table thead');
                if (thead) {
                    thead.innerHTML = `<tr><th style="width: 15%">작성일</th><th style="width: 85%">이것저것 칼럼</th></tr>`;
                }
                renderTable(insights, 'insights');
                return true;
            }

            // 2-1. 특정 기업개요 및 차트분석 글 단독 조회 (?view=company-detail&id=xxx 또는 ?view=company&id=xxx)
            if ((view === 'company-detail' || view === 'company') && id) {
                currentMode = 'company';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const compLi = document.querySelector('#insight-menu-list li[data-action="company"]');
                if (compLi) compLi.classList.add('active');

                headerTitle.textContent = "기업개요 및 차트분석";
                themeBadge.textContent = "기업분석";
                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">기업 개요 분석을 불러오는 중입니다...</td></tr>';
                const posts = (window.allCompanyPosts && window.allCompanyPosts.length > 0) ? window.allCompanyPosts : await loadCompanyPosts();
                const targetPost = posts.find(p => String(p.id) === String(id) || (p.title && p.title.includes(id)));
                if (targetPost) {
                    renderSingleCompany(targetPost, false);
                    return true;
                } else {
                    if (previousState) {
                        previousState.mode = 'company';
                        previousState.headerTitle = "기업개요 및 차트분석";
                        previousState.themeBadge = "기업분석";
                    }
                    setPageSeo("기업개요 및 차트분석", "다자바타 기업 개요 및 차트 분석 자료실", "https://dajavata.com/company/");
                    setRobotsMeta('noindex, follow');
                    renderTable(posts, 'company');
                    return true;
                }
            }

            // 2-2. 기업개요 및 차트분석 목록 (?view=company)
            if (view === 'company') {
                currentMode = 'company';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const compLi = document.querySelector('#insight-menu-list li[data-action="company"]');
                if (compLi) compLi.classList.add('active');

                headerTitle.textContent = "기업개요 및 차트분석";
                themeBadge.textContent = "기업분석";
                if (previousState) {
                    previousState.mode = 'company';
                    previousState.headerTitle = headerTitle.textContent;
                    previousState.themeBadge = themeBadge.textContent;
                }
                setPageSeo("기업개요 및 차트분석", "다자바타 기업 개요 및 차트 분석 자료실", "https://dajavata.com/company/");
                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">기업 개요 데이터를 불러오는 중입니다...</td></tr>';
                const posts = (window.allCompanyPosts && window.allCompanyPosts.length > 0) ? window.allCompanyPosts : await loadCompanyPosts();
                renderTable(posts, 'company');
                return true;
            }

            // 2-3. 특정 학습 자료 글 단독 조회 (?view=learning-detail&id=xxx 또는 ?view=learning&id=xxx)
            if ((view === 'learning-detail' || view === 'learning') && id) {
                currentMode = 'learning';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const learnLi = document.querySelector('#insight-menu-list li[data-action="learning"]');
                if (learnLi) learnLi.classList.add('active');

                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">학습 자료를 불러오는 중입니다...</td></tr>';
                const posts = (window.allLearningPosts && window.allLearningPosts.length > 0) ? window.allLearningPosts : await loadLearningPosts();
                const targetPost = posts.find(p => String(p.id) === String(id) || (p.title && p.title.includes(id)));
                if (targetPost) {
                    renderSingleLearning(targetPost, false);
                    return true;
                } else {
                    renderTable(posts, 'learning');
                    return true;
                }
            }

            // 2-4. 학습 자료 목록 (?view=learning)
            if (view === 'learning') {
                currentMode = 'learning';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const learnLi = document.querySelector('#insight-menu-list li[data-action="learning"]');
                if (learnLi) learnLi.classList.add('active');

                headerTitle.textContent = "학습 자료";
                themeBadge.textContent = "아카데미";
                if (previousState) {
                    previousState.mode = 'learning';
                    previousState.headerTitle = headerTitle.textContent;
                    previousState.themeBadge = themeBadge.textContent;
                }
                setPageSeo("학습 자료", "다자바타 실전 주식 투자 및 차트 분석 학습 자료실");
                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">학습 자료를 불러오는 중입니다...</td></tr>';
                const posts = (window.allLearningPosts && window.allLearningPosts.length > 0) ? window.allLearningPosts : await loadLearningPosts();
                renderTable(posts, 'learning');
                return true;
            }

            // 2-5. 특정 투자 서재 · 북리뷰 단독 조회 (?view=books-detail&id=xxx 또는 ?view=books&id=xxx, 구 math 하위호환)
            if ((view === 'books-detail' || view === 'math-detail' || view === 'books' || view === 'math') && id) {
                currentMode = 'books';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const booksLi = document.querySelector('#books-menu-list li[data-action="books"]');
                if (booksLi) booksLi.classList.add('active');

                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">투자 서재 · 북리뷰를 불러오는 중입니다...</td></tr>';
                const posts = (window.allBookPosts && window.allBookPosts.length > 0) ? window.allBookPosts : await loadBookPosts();
                const targetPost = posts.find(p => String(p.id) === String(id) || (p.title && p.title.includes(id)));
                if (targetPost) {
                    renderSingleBook(targetPost, false);
                    return true;
                } else {
                    renderTable(posts, 'books');
                    return true;
                }
            }

            // 2-6. 투자 서재 · 북리뷰 목록 (?view=books, 구 ?view=math 하위호환)
            if (view === 'books' || view === 'math') {
                currentMode = 'books';
                const catParam = String(params.get('cat') || 'all').trim().toLowerCase();
                window._activeBookCategory = BOOK_CATEGORY_META[catParam] ? catParam : 'all';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const booksLi = document.querySelector('#books-menu-list li[data-action="books"]');
                if (booksLi) booksLi.classList.add('active');

                headerTitle.textContent = "투자 서재 · 북리뷰";
                themeBadge.textContent = "투자 아카이브";
                if (previousState) {
                    previousState.mode = 'books';
                    previousState.headerTitle = headerTitle.textContent;
                    previousState.themeBadge = themeBadge.textContent;
                }
                setPageSeo("투자 서재 · 북리뷰", "다자바타 투자 아카이브 — 주식·경제·거시·부동산·투자심리 필독서 실전 북리뷰와 핵심 통찰 아카이브", "https://dajavata.com/books/");
                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">투자 서재 · 북리뷰를 불러오는 중입니다...</td></tr>';
                const posts = await loadBookPosts();
                renderTable(posts, 'books');
                return true;
            }

            // 3. 특정 테마 상세 (?view=theme&name=xxx)
            if (view === 'theme' && name) {
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const safeThemeAct = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(previousState.themeAction || 'all') : String(previousState.themeAction || 'all').replace(/["\\]/g, '');
                const activeThemeLi = document.querySelector(`#theme-menu-list li[data-action="${safeThemeAct}"]`);
                if (activeThemeLi) activeThemeLi.classList.add('active');
                await loadThemeDetails(name);
                return true;
            }

            // 3-1. 조건별 종목 목록 (?view=stocks&action=stock-xxx)
            if (view === 'stocks') {
                const stockAction = action || 'stock-rising';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const safeStockAct = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(stockAction) : String(stockAction).replace(/["\\]/g, '');
                const stockLi = document.querySelector(`#stock-menu-list li[data-action="${safeStockAct}"]`);
                if (stockLi) stockLi.classList.add('active');
                const titleText = stockLi ? stockLi.textContent.trim() : '조건별 종목';
                headerTitle.textContent = titleText;
                themeBadge.textContent = "종목";
                if (previousState) {
                    previousState.headerTitle = titleText;
                    previousState.themeBadge = "종목";
                }
                setPageSeo(titleText, `다자바타 조건별 종목 분석 - ${titleText}`);
                const stocks = await loadAllStocks();
                let filtered = [...(stocks || [])];
                if (stockAction === 'stock-rising') {
                    filtered = filtered.filter(s => s.day3 > 0).sort((a, b) => b.day3 - a.day3);
                } else if (stockAction === 'stock-falling') {
                    filtered = filtered.filter(s => s.day3 < 0).sort((a, b) => a.day3 - b.day3);
                } else if (stockAction === 'stock-low-pbr') {
                    filtered = filtered.filter(s => s.PBR > 0).sort((a, b) => a.PBR - b.PBR);
                } else if (stockAction === 'stock-low-per') {
                    filtered = filtered.filter(s => s.PER > 0).sort((a, b) => a.PER - b.PER);
                } else if (stockAction === 'stock-high-marcap') {
                    filtered = filtered.sort((a, b) => (b.marcap || 0) - (a.marcap || 0));
                } else if (stockAction === 'stock-high52') {
                    filtered = filtered.filter(dajavataIsValidHigh52Candidate).sort((a, b) => (a.high52 || 0) - (b.high52 || 0));
                }
                const targetPage = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
                renderTable(filtered, 'stocks', false);
                if (targetPage > 1) {
                    currentPage = targetPage;
                    renderCurrentPage();
                }
                return true;
            }

            // 3-2. PRO 나만의 조건검색식 / 실시간 워치리스트 (?view=screener | ?view=watchlist | ?view=pro-watchlist)
            if ((view === 'screener' || view === 'watchlist' || view === 'pro-watchlist') && window.DajavataPro) {
                currentMode = view === 'screener' ? 'screener' : 'watchlist';
                if (window.ChartScanner) window.ChartScanner.hide();
                if (view === 'screener') {
                    setPageSeo("나만의 조건검색식", "다자바타 PRO 맞춤형 종목 조건검색식 스크리너");
                } else {
                    setPageSeo("관심종목 워치리스트", "다자바타 PRO 실시간 관심종목 워치리스트 및 목표가·손절가 알림");
                }
                window.DajavataPro.navigate(view === 'screener' ? 'custom-screener' : 'pro-watchlist', false);
                return true;
            }

            // 4-B. 커스텀 수식 저장고 (?view=formula-vault)
            if (view === 'formula-vault') {
                await showFormulaVaultView(false);
                return true;
            }

            // 4. AI 차트 스캐너 (?view=scanner&code=NVDA&tf=15m&preset=classic&cmp=005930)
            if (view === 'scanner') {
                cancelPendingScannerRouteTimers();
                const myRouteSeq = _scannerRouteSeq;
                currentMode = 'scanner';
                if (!(window.ChartScanner && window.ChartScanner.__loaded) && typeof window.ensureChartScannerLoaded === 'function') {
                    await window.ensureChartScannerLoaded();
                }
                if (currentMode !== 'scanner' || myRouteSeq !== _scannerRouteSeq) return true;
                if (window.ChartScanner) {
                    const isPopState = isHandlingPopState;
                    window.ChartScanner.show();
                    const codeParam = params.get('code') || params.get('symbol');
                    const tfParam = params.get('tf');
                    const presetParam = params.get('preset');
                    const cmpParam = params.get('cmp') || params.get('compare');
                    const curState = typeof window.ChartScanner.getState === 'function' ? window.ChartScanner.getState() : null;
                    const alreadySelected = curState && codeParam && String(curState.selectedStockCode || '').toUpperCase() === String(codeParam).trim().toUpperCase();
                    // [P1-13] 1m(1분봉) vs 1M(월봉) 대소문자 보존 비교 (기존 .toLowerCase() 충돌 수정)
                    const normTfExact = (v) => {
                        const s = String(v || '').trim();
                        if (!s) return '';
                        if (s === '1M' || s === '1m') return s;
                        if (/^\d+m$/i.test(s) && !s.endsWith('M')) return s.toLowerCase();
                        if (/^\d+h$/i.test(s)) return s.toLowerCase();
                        return s.toUpperCase();
                    };
                    const tfChanged = !!(tfParam && curState && normTfExact(curState.activeTimeframe) !== normTfExact(tfParam));
                    if (codeParam && (!alreadySelected || tfChanged) && typeof window.ChartScanner.selectStock === 'function') {
                        window.ChartScanner.selectStock(codeParam, '', {
                            skipUrlSync: isPopState,
                            tfOverride: tfParam || undefined
                        });
                    } else if (!codeParam && tfChanged && typeof window.ChartScanner.setTimeframe === 'function') {
                        window.ChartScanner.setTimeframe(tfParam, true);
                    }
                    // [v135 P1-11] Route-seq guarded timers + clear compare overlay when popstate removes ?cmp=
                    if (presetParam && typeof window.ChartScanner.applyQuantPreset === 'function') {
                        _scannerPresetTimer = setTimeout(() => {
                            _scannerPresetTimer = null;
                            if (myRouteSeq !== _scannerRouteSeq || currentMode !== 'scanner') return;
                            window.ChartScanner.applyQuantPreset(presetParam, { preview: true });
                        }, 120);
                    }
                    if (typeof window.ChartScanner.applyCompare === 'function') {
                        const curCmp = curState ? String(curState.compareSymbol || '').trim().toUpperCase() : '';
                        const targetCmp = String(cmpParam || '').trim().toUpperCase();
                        if (targetCmp && curCmp !== targetCmp) {
                            _scannerCmpTimer = setTimeout(() => {
                                _scannerCmpTimer = null;
                                if (myRouteSeq !== _scannerRouteSeq || currentMode !== 'scanner') return;
                                window.ChartScanner.applyCompare(cmpParam);
                            }, 260);
                        } else if (!targetCmp && curCmp) {
                            window.ChartScanner.applyCompare('');
                        }
                    }
                    const qlParam = params.get('ql');
                    const ql2Param = params.get('ql2');
                    const ql3Param = params.get('ql3');
                    if (qlParam || ql2Param !== null || ql3Param !== null) {
                        _scannerQlTimer = setTimeout(() => {
                            _scannerQlTimer = null;
                            if (myRouteSeq !== _scannerRouteSeq || currentMode !== 'scanner') return;
                            if (qlParam && typeof window.ChartScanner.applyQuantKeys === 'function') {
                                window.ChartScanner.applyQuantKeys(qlParam);
                            }
                            if (ql2Param !== null && window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
                                const ql2Arr = ql2Param.split(',').map(s => s.trim()).filter(Boolean);
                                window.ChartQuantLabV2.applyCustomKeys(ql2Arr, { persist: false });
                            }
                            if (ql3Param !== null && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.applyCustomKeys === 'function') {
                                const ql3Arr = ql3Param.split(',').map(s => s.trim()).filter(Boolean);
                                window.ChartQuantLabV3.applyCustomKeys(ql3Arr, { persist: false });
                            }
                        }, 160);
                    }
                    const activeCsSt = (window.ChartScanner && typeof window.ChartScanner.getState === 'function')
                        ? window.ChartScanner.getState().currentStock
                        : null;
                    const fmtScannerTitleName = (nm, cd) => {
                        const cleanNm = String(nm || '').trim();
                        const cleanCd = String(cd || '').trim();
                        if (!cleanNm) return cleanCd;
                        if (!cleanCd || cleanNm.toUpperCase() === cleanCd.toUpperCase()) return cleanCd;
                        const suffix = `(${cleanCd})`;
                        if (cleanNm.toUpperCase().endsWith(suffix.toUpperCase())) return cleanNm;
                        return `${cleanNm} (${cleanCd})`;
                    };
                    const csTitle = (activeCsSt && activeCsSt.code)
                        ? `${fmtScannerTitleName(activeCsSt.name, activeCsSt.code)} AI 차트 스캐너`
                        : (codeParam ? `${codeParam} AI 차트 스캐너` : 'AI 차트 스캐너');
                    setPageSeo(csTitle, "다자바타 AI 실시간 차트 분석 및 시그널 랩");
                    return true;
                }
            }

            // 5. 트레이더 룸 (?view=trader&tab=xxx 또는 ?view=trader-room / ?view=trader-today 등 단축 별칭 지원)
            const traderAliases = ['trader-today', 'trader-calc', 'trader-plan', 'trader-journal', 'trader-analytics', 'trader-vault'];
            if (view === 'trader' || view === 'trader-room' || traderAliases.includes(view)) {
                if (window.ChartScanner) window.ChartScanner.hide();
                if (window.TraderRoom) {
                    currentMode = 'trader';
                    const resolvedTab = traderAliases.includes(view) ? view : (tab || 'trader-today');
                    const navSeq = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : 0;
                    const runTraderNav = (trMod) => {
                        if (!trMod || trMod.__isStub) return;
                        if (navSeq && window._dajavataNavSeq && navSeq !== window._dajavataNavSeq) return;
                        let restoredParams = {};
                        if (resolvedTab === 'trader-calc' && typeof trMod.resolveCalcHandoff === 'function') {
                            restoredParams = trMod.resolveCalcHandoff(window.history.state, params.get('code')) || {};
                        }
                        trMod.navigate(resolvedTab, restoredParams, { skipUrlPush: true });
                        const calcName = restoredParams && (restoredParams.stockName || restoredParams.symbol || restoredParams.code);
                        if (resolvedTab === 'trader-calc' && calcName) {
                            setPageSeo(`리스크 계산기 · ${calcName}`, "다자바타 트레이더 맞춤형 포지션 사이징 및 리스크 계산기");
                        }
                    };
                    // [v153 P1-08] Await lazy TraderRoom before calling resolveCalcHandoff on cold deep-link / popstate
                    if (window.TraderRoom.__isStub && typeof window.ensureTraderRoomLoaded === 'function') {
                        window.ensureTraderRoomLoaded().then(runTraderNav).catch(() => {});
                    } else {
                        runTraderNav(window.TraderRoom);
                    }
                    return true;
                }
            }
            if ((view === 'quant' || view === 'crypto-desk' || (view && view.startsWith('quant-'))) && window.QuantHub) {
                currentMode = 'quant';
                if (window.ChartScanner) window.ChartScanner.hide();
                const marketParam = params.get('market');
                const resolvedMarket = (marketParam === 'KR' || marketParam === 'US') ? marketParam : undefined;
                if (resolvedMarket) window.QuantHub.market = resolvedMarket;
                const resolvedQTab = view === 'crypto-desk' ? 'quant-crypto-desk' : ((view && view.startsWith('quant-')) ? view : (tab || 'quant-rising'));
                setPageSeo("글로벌 퀀트 & 마켓 허브", "다자바타 국내주식(KRX) 및 미국주식(US) 8대 퀀트 스크리너");
                window.QuantHub.navigate(resolvedQTab, { skipUrlPush: true, market: resolvedMarket });
                return true;
            }
            if ((view === 'community' || view === 'community-hub') && window.CommunityHub) {
                currentMode = 'community';
                if (window.ChartScanner) window.ChartScanner.hide();
                window.CommunityHub.navigate(tab || 'community-vault', { skipUrlPush: true });
                setPageSeo("다자바타 알파 라운지", "다자바타 알파 차트·시나리오 볼트 및 투자자 집단지성 커뮤니티");
                return true;
            }
            if ((view === 'market-note' || view === 'market-intel') && window.MarketNote) {
                currentMode = 'market-note';
                if (window.ChartScanner) window.ChartScanner.hide();
                window.MarketNote.open(tab || 'pulse', false);
                setPageSeo("마켓 인텔리전스 (PULSE)", "장전 반도체 상관, 한·미 공포탐욕·20일 ADR, 관세청 10대 수출 모멘텀, SEIBro 의무보유 해제, 공모주 청약, 5년 시장 밸류에이션");
                return true;
            }
            if ((view === 'news-wire' || view === 'news') && window.NewsWire) {
                currentMode = 'news-wire';
                if (window.ChartScanner) window.ChartScanner.hide();
                window.NewsWire.open(tab || 'all', false, params.get('q') || null);
                setPageSeo("실시간 속보 · 공시 와이어 (LIVE)", "국내 실시간 주식 속보·특징주·DART 전자공시와 미국 외신 한글번역·SEC EDGAR(8-K/Form 4) 공시 통합 피드");
                return true;
            }
            // 6. 테마 목록 (?view=themes&action=all|rising|falling|high-return|neglected)
            if (view === 'themes' || action) {
                const themeAction = action || 'all';
                showDefaultView();
                document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
                const safeThAct2 = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(themeAction) : String(themeAction).replace(/["\\]/g, '');
                const targetLi = document.querySelector(`#theme-menu-list li[data-action="${safeThAct2}"]`);
                if (targetLi) targetLi.classList.add('active');
                const titleText = targetLi ? targetLi.textContent.trim() : '전체 테마';
                headerTitle.textContent = titleText;
                themeBadge.textContent = "테마";
                if (previousState) {
                    previousState.headerTitle = titleText;
                    previousState.themeBadge = "테마";
                    previousState.themeAction = themeAction;
                }
                setPageSeo(titleText, `다자바타 ${titleText} 수급 분석`);
                let filteredThemes = [...(window.allThemes || [])];
                const parseThemeDay1 = (t) => {
                    const v = parseFloat(String(t.day1 || '0').replace(/[%+,]/g, ''));
                    return isNaN(v) ? 0 : v;
                };
                if (themeAction === 'rising') filteredThemes = filteredThemes.filter(t => parseThemeDay1(t) > 0);
                else if (themeAction === 'falling') filteredThemes = filteredThemes.filter(t => parseThemeDay1(t) < 0);
                else if (themeAction === 'high-return') filteredThemes.sort((a, b) => parseFloat(b.expReturn) - parseFloat(a.expReturn));
                else if (themeAction === 'neglected') filteredThemes.sort((a, b) => parseFloat(b.neglect52) - parseFloat(a.neglect52));
                const targetPage = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
                renderTable(filteredThemes, 'themes', false);
                if (targetPage > 1) {
                    currentPage = targetPage;
                    renderCurrentPage();
                }
                return true;
            }

            // 7. 파라미터가 없는 기본 URL(dajavata.com/)로 뒤로가기 시 메인 홈 정상 복원
            if (!isInitial) {
                showMainHomeView(false);
                return true;
            }
        } catch (e) {
            console.warn('dispatchRouteFromUrl error:', e);
        }
        return false;
    }

    // 브라우저 뒤로가기 / 앞으로가기 이벤트 연동 (popstate 처리 중 중복 pushState 완벽 차단)
    window.addEventListener('popstate', async () => {
        cancelPendingScannerRouteTimers();
        if (typeof hideArticleProgressBar === 'function') hideArticleProgressBar();
        if (typeof window.closeStockBriefingModal === 'function') {
            window.closeStockBriefingModal();
        } else {
            const briefingModal = document.getElementById('stock-briefing-modal-overlay');
            if (briefingModal) briefingModal.classList.remove('active');
        }
        isHandlingPopState = true;
        try {
            await dispatchRouteFromUrl(false);
        } finally {
            isHandlingPopState = false;
        }
    });

    tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">데이터를 불러오는 중입니다...<br><span style="font-size: 13px;">(무료 서버 특성상 첫 접속 시 최대 1분 정도 소요될 수 있습니다)</span></td></tr>';
    
    // 원시 theme_cache.json 항목을 프론트엔드 표 형식으로 변환
    function normalizeRawTheme(t, fallbackUpdate) {
        if (!t) return null;
        if (typeof t.day1 === 'string' && t.day1.includes('%')) return t;
        const fmtPct = (v, digits = 1) => window.dajavataFormatSignedPct(v, digits);
        const fmtInt = (v) => (v !== null && v !== undefined && !isNaN(Number(v))) ? `${Math.round(Number(v))}` : '-';
        const d1 = t.day1Pos !== undefined ? Number(t.day1Pos) : Number(t.day1 || 0);
        const d3 = t.day3Pos !== undefined ? Number(t.day3Pos) : Number(t.day3 || 0);
        const h52 = Number(t.high52);
        const l52 = Number(t.low52);
        const n52 = Number(t.neglect52);
        const h3y = Number(t.high3y);
        const l3y = Number(t.low3y);
        const n3y = Number(t.neglect3y);
        const exp = Number(t.expReturn);
        return {
            name: t.name || '',
            theme_id: t.theme_id || '',
            desc: t.desc || `${t.name || ''} 테마 구성종목 평균 데이터입니다.`,
            day1: fmtPct(d1, 2),
            day1Pos: !isNaN(d1) ? d1 >= 0 : true,
            day3: fmtPct(d3, 2),
            day3Pos: !isNaN(d3) ? d3 >= 0 : true,
            high52: fmtPct(h52, 1),
            high52Pos: !isNaN(h52) ? h52 >= 0 : true,
            low52: fmtPct(l52, 1),
            low52Pos: !isNaN(l52) ? l52 >= 0 : true,
            neglect52: fmtInt(n52),
            high3y: fmtPct(h3y, 1),
            high3yPos: !isNaN(h3y) ? h3y >= 0 : true,
            low3y: fmtPct(l3y, 1),
            low3yPos: !isNaN(l3y) ? l3y >= 0 : true,
            neglect3y: fmtInt(n3y),
            expReturn: !isNaN(exp) ? `${Math.round(exp)}%` : '-',
            rsi_d: t.rsi_d || '-',
            rsi_w: t.rsi_w || '-',
            rsi_m: t.rsi_m || '-',
            update: t.update || fallbackUpdate || '-',
            score: t.score || 100
        };
    }

    function filterThemesByAction(themes, themeAction) {
        const list = [...(themes || [])];
        const parseThemeDay1 = (t) => {
            const v = parseFloat(String(t.day1 || '0').replace(/[%+,]/g, ''));
            return isNaN(v) ? 0 : v;
        };
        if (themeAction === 'rising') return list.filter(t => parseThemeDay1(t) > 0);
        if (themeAction === 'falling') return list.filter(t => parseThemeDay1(t) < 0);
        if (themeAction === 'high-return') return list.sort((a, b) => parseFloat(b.expReturn) - parseFloat(a.expReturn));
        if (themeAction === 'neglected') return list.sort((a, b) => parseFloat(b.neglect52) - parseFloat(a.neglect52));
        return list;
    }

    async function fetchThemesWithFallback(isBackgroundRefresh = false) {
        let bestThemes = [];
        let bestUpdatedAt = null;

        const considerCandidate = (themesArr, updatedDateObj) => {
            if (!Array.isArray(themesArr) || themesArr.length <= 20) return;
            const candDt = updatedDateObj ? getRawKstDate(updatedDateObj) : null;
            const curDt = bestUpdatedAt ? getRawKstDate(bestUpdatedAt) : null;
            if (!bestThemes.length || (candDt && curDt && candDt.getTime() > curDt.getTime())) {
                bestThemes = themesArr;
                if (candDt) bestUpdatedAt = candDt;
            }
        };

        const cacheBuster = Math.floor(Date.now() / 60000);
        const fetchWithAbort = async (url, timeoutMs) => {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
                const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
                clearTimeout(tid);
                return res;
            } catch (e) {
                clearTimeout(tid);
                return null;
            }
        };

        // 1. 로컬 정적 캐시(50ms)와 백엔드 API(2.2초)를 우선 조회 (중복 GitHub Raw 요청은 1차가 실패하거나 90분 이상 오래된 경우에만 폴백)
        // [v221 Lossless Speed] Reuse <head> preloaded theme_cache.json promise on initial load (0ms wait, zero duplicate fetch)
        let earlyThemeP = null;
        if (!isBackgroundRefresh && window._dajavataEarlyThemesPromise) {
            earlyThemeP = window._dajavataEarlyThemesPromise;
            window._dajavataEarlyThemesPromise = null;
        }
        const [apiRes, localRes] = await Promise.all([
            fetchWithAbort(API_URL, 2200),
            earlyThemeP ? earlyThemeP.then(r => (r && r.ok) ? r : fetchWithAbort(`data/theme_cache.json?t=${cacheBuster}`, 2000)).catch(() => fetchWithAbort(`data/theme_cache.json?t=${cacheBuster}`, 2000))
                        : fetchWithAbort(`data/theme_cache.json?t=${cacheBuster}`, 2000)
        ]);

        let apiThemesSucceeded = false;
        if (apiRes && apiRes.ok) {
            try {
                const serverDate = apiRes.headers.get('date');
                const data = await apiRes.json();
                if (data && Array.isArray(data.themes) && data.themes.length > 0) {
                    if (data.warming !== true) apiThemesSucceeded = true;
                    const dt = data.updated_at ? getKstDate(data.updated_at) : (serverDate ? new Date(serverDate) : new Date());
                    considerCandidate(data.themes, dt);
                }
            } catch (e) {}
        }

        if (localRes && localRes.ok) {
            try {
                const txt = await localRes.text();
                if (!txt.trim().startsWith('<')) {
                    const rawArr = JSON.parse(txt);
                    if (Array.isArray(rawArr) && rawArr.length > 20) {
                        const sampleUpd = rawArr[0] && rawArr[0].update ? rawArr[0].update : null;
                        const norm = rawArr.map(item => normalizeRawTheme(item, sampleUpd)).filter(Boolean);
                        considerCandidate(norm, sampleUpd);
                    }
                }
            } catch (e) {}
        }

        // 1차 소스 결과가 없거나 90분 이상 오래됐을 때만 GitHub Raw 최신본 폴백 조회
        const bestTsMs = bestUpdatedAt ? bestUpdatedAt.getTime() : 0;
        if (bestThemes.length === 0 || !bestTsMs || (Date.now() - bestTsMs) > 90 * 60 * 1000) {
            const rawRes = await fetchWithAbort(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/theme_cache.json?t=${cacheBuster}`, 3000);
            if (rawRes && rawRes.ok) {
                try {
                    const txt = await rawRes.text();
                    if (!txt.trim().startsWith('<')) {
                        const rawArr = JSON.parse(txt);
                        if (Array.isArray(rawArr) && rawArr.length > 20) {
                            const sampleUpd = rawArr[0] && rawArr[0].update ? rawArr[0].update : null;
                            const norm = rawArr.map(item => normalizeRawTheme(item, sampleUpd)).filter(Boolean);
                            considerCandidate(norm, sampleUpd);
                        }
                    }
                } catch (e) {}
            }
        }

        // 모든 1차 소스 실패 시 CDN 폴백
        if (bestThemes.length === 0) {
            const cdnRes = await fetchWithAbort(`https://cdn.jsdelivr.net/gh/sjsks1/dajavata-backend@main/data/theme_cache.json?t=${cacheBuster}`, 3500);
            if (cdnRes && cdnRes.ok) {
                try {
                    const rawArr = await cdnRes.json();
                    if (Array.isArray(rawArr) && rawArr.length > 20) {
                        const sampleUpd = rawArr[0] && rawArr[0].update ? rawArr[0].update : null;
                        considerCandidate(rawArr.map(item => normalizeRawTheme(item, sampleUpd)).filter(Boolean), sampleUpd);
                    }
                } catch (e) {}
            }
        }

        if (bestThemes.length > 0) {
            window.allThemes = bestThemes;
            window._themeUpdatedAt = getKstDate(bestUpdatedAt || new Date());
            updateHeaderBadge();
            if (currentMode === 'home' && window.MainHome && typeof window.MainHome.refreshBriefing === 'function') {
                const mhEl = document.getElementById('main-home-dashboard');
                if (mhEl && mhEl.style.display !== 'none') {
                    window.MainHome.refreshBriefing();
                }
            }
            if (!isBackgroundRefresh) {
                // 사용자가 이미 초기 로딩 도중 다른 메뉴를 클릭했거나 초기 딥링크가 이미 실행됐다면 덮어쓰기 차단
                if (!window._dajavataUserNavigated && !initialDeepLinkDispatched) {
                    const dispatched = await dispatchRouteFromUrl(true);
                    if (!dispatched) {
                        renderTable(window.allThemes, 'themes');
                        const mhAlready = document.querySelector('#main-home-dashboard .mh-idx-top-grid, #main-home-dashboard .mh-idx-card');
                        if (!mhAlready || currentMode !== 'home') {
                            showMainHomeView(false);
                        } else if (window.MainHome && typeof window.MainHome.refreshBriefing === 'function') {
                            window.MainHome.refreshBriefing();
                        }
                    }
                }
            } else if (currentMode === 'home') {
                const defViewEl = document.getElementById('default-view-container');
                const mhDash = document.getElementById('main-home-dashboard');
                if (mhDash && mhDash.style.display !== 'none' && (!defViewEl || defViewEl.style.display !== 'none') && window.MainHome) {
                    const hmTab = (typeof window.MainHome.getHeatmapTab === 'function') ? window.MainHome.getHeatmapTab() : '';
                    if (hmTab === 'THEME' || hmTab === 'RRG') {
                        if (typeof window.MainHome.renderSafe === 'function') window.MainHome.renderSafe(true);
                        else if (typeof window.MainHome.render === 'function') window.MainHome.render();
                    }
                }
            } else if (currentMode === 'themes' && !isThemeDetail) {
                currentDataList = filterThemesByAction(window.allThemes, previousState && previousState.themeAction ? previousState.themeAction : 'all');
                renderCurrentPage();
            }
            // [v136.1] 초기 2.2초 타임아웃으로 백엔드 /api/themes가 미도착했으면 비블로킹으로 1회 마저 수신해 헤더 시각·실시간 등락률 자동 갱신
            if (!isBackgroundRefresh && !apiThemesSucceeded && !window._themesBgRetryDone) {
                window._themesBgRetryDone = true;
                fetchWithAbort(API_URL, 9000).then(async (bgRes) => {
                    if (!bgRes || !bgRes.ok) return;
                    const bgData = await bgRes.json().catch(() => null);
                    if (!bgData || !Array.isArray(bgData.themes) || bgData.themes.length <= 20) return;
                    const bgDt = getKstDate(bgData.updated_at || new Date());
                    if (!window._themeUpdatedAt || (bgDt && bgDt.getTime() > window._themeUpdatedAt.getTime())) {
                        window.allThemes = bgData.themes;
                        window._themeUpdatedAt = bgDt;
                        updateHeaderBadge();
                        if (currentMode === 'home' && window.MainHome && typeof window.MainHome.refreshBriefing === 'function') {
                            window.MainHome.refreshBriefing();
                        } else if (currentMode === 'themes' && !isThemeDetail) {
                            currentDataList = filterThemesByAction(window.allThemes, previousState && previousState.themeAction ? previousState.themeAction : 'all');
                            renderCurrentPage();
                        }
                    }
                }).catch(() => {});
            }
        } else if (!isBackgroundRefresh && !window._dajavataUserNavigated && !initialDeepLinkDispatched) {
            tbody.innerHTML = '<tr><td colspan="15" class="center">데이터를 불러올 수 없습니다. API 연결을 확인해주세요.</td></tr>';
        }
    }

    // 테마 데이터 없이 즉시 렌더링 가능한 딥링크(?view=company, company-detail 등)는 0ms 즉시 최우선 실행
    let initialDeepLinkDispatched = false;
    (function bootstrapFastDeepLink() {
        try {
            const v = new URLSearchParams(window.location.search).get('view');
            const fastViews = new Set([
                'company', 'company-detail',
                'insights', 'insight', 'insights-detail', 'etc',
                'learning', 'learning-detail',
                'books', 'books-detail',
                'math', 'math-detail',
                'trader', 'trader-room', 'trader-today', 'trader-calc', 'trader-plan', 'trader-journal', 'trader-analytics', 'trader-vault',
                'quant', 'quant-rising', 'quant-promising', 'quant-market-view', 'quant-peer',
                'quant-etf-finder', 'quant-calendar', 'quant-guru', 'quant-money-flow', 'quant-crypto-desk',
                'market-note', 'market-intel',
                'news-wire', 'news',
                'community', 'community-hub',
                'formula-vault', 'scanner', 'screener', 'watchlist', 'pro-watchlist', 'crypto-desk'
            ]);
            if (v && fastViews.has(v)) {
                initialDeepLinkDispatched = true;
                queueMicrotask(() => {
                    dispatchRouteFromUrl(true);
                    requestAnimationFrame(() => { document.documentElement.classList.remove('dj-deeplink-loading'); });
                });
            }
        } catch (e) {}
    })();

    fetchThemesWithFallback(false);

    // 5분 주기로 백그라운드 자동 동기화 (브라우저를 켜두어도 매시 15분 업데이트 즉시 반영, 비활성 탭 절전 가드)
    setInterval(() => {
        if (document.hidden) return;
        fetchThemesWithFallback(true);
    }, 5 * 60 * 1000);

    // 검색창 이벤트
    if (searchInput) {
        let _searchPrevMode = null;
        let _searchPrevTitle = null;
        let _searchPrevBadge = null;
        searchInput.addEventListener('input', async () => {
            const qNow = searchInput.value.trim();
            if (qNow && !_searchPrevMode) {
                _searchPrevMode = currentMode;
                if (headerTitle && _searchPrevTitle === null) _searchPrevTitle = headerTitle.textContent;
                if (themeBadge && _searchPrevBadge === null) _searchPrevBadge = themeBadge.textContent;
            }
            if (!qNow && _searchPrevMode === 'home') {
                _searchPrevMode = null;
                _searchPrevTitle = null;
                _searchPrevBadge = null;
                if (typeof showMainHomeView === 'function') { showMainHomeView(false); return; }
            }
            showDefaultView(false);
            if (qNow) {
                if (headerTitle) headerTitle.textContent = '통합 검색';
                if (themeBadge) themeBadge.textContent = '검색 결과';
            } else {
                if (headerTitle && _searchPrevTitle !== null) headerTitle.textContent = _searchPrevTitle;
                if (themeBadge && _searchPrevBadge !== null) themeBadge.textContent = _searchPrevBadge;
                _searchPrevMode = null;
                _searchPrevTitle = null;
                _searchPrevBadge = null;
            }
            currentPage = 1;

            // 아직 전체 종목 데이터가 없으면, 로딩 중임을 표시하고 완료될 때까지 기다렸다가 검색
            if (window.allStocks.length === 0) {
                tbody.innerHTML = '<tr><td colspan="15" class="center" style="padding:40px;">종목 데이터를 불러오는 중입니다... 잠시만 기다려주세요.</td></tr>';
                window.allStocks = await getAllStocksPromise();

                // 실패했을 경우 재시도 (다음 입력을 기다리지 않고 즉시 재시도)
                if (window.allStocks.length === 0) {
                    allStocksPromise = loadAllStocks();
                }
            }
            
            const tblElSearch = document.getElementById('theme-table');
            if (tblElSearch) {
                tblElSearch.classList.remove('single-insight-table');
                const tc = tblElSearch.closest('.table-container');
                if (tc) tc.classList.remove('is-article-view');
            }
            const validTableModes = new Set(['themes', 'stocks', 'insights', 'company', 'learning', 'books', 'math']);
            if (!searchInput.value.trim()) {
                if (!validTableModes.has(currentMode)) {
                    if (Array.isArray(window.allThemes) && window.allThemes.length > 0) {
                        currentDataList = window.allThemes;
                        currentMode = 'themes';
                    }
                } else if ((!currentDataList || currentDataList.length === 0) && Array.isArray(window.allThemes) && window.allThemes.length > 0) {
                    currentDataList = window.allThemes;
                    currentMode = 'themes';
                }
            }
            renderCurrentPage();
        });
    }

    // 테이블 렌더링 초기화 함수
    function renderTable(dataList, mode = 'themes', fromThemeDetail = false) {
        if (typeof hideArticleProgressBar === 'function') hideArticleProgressBar();
        const tblEl = document.getElementById('theme-table');
        if (tblEl) {
            tblEl.classList.remove('single-insight-table');
            const tc = tblEl.closest('.table-container');
            if (tc) tc.classList.remove('is-article-view');
        }
        currentDataList = dataList;
        currentMode = mode;
        currentPage = 1;
        isThemeDetail = fromThemeDetail;
        if (searchInput) searchInput.value = ''; // 탭 전환 시 검색어 초기화
        updateHeaderBadge();
        renderCurrentPage();
        if (typeof window.updateAdminUI === 'function') window.updateAdminUI();
    }

    // Helper functions for Notion Blocks
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sanitizeSafeUrl(rawUrl, allowDataImage = false) {
        const raw = String(rawUrl || '').trim();
        if (!raw) return '#';
        if (/["'<>\u0000-\u001f\u007f]/.test(raw)) return '#';
        const cleaned = raw.replace(/\s+/g, '');
        if (!cleaned) return '#';
        // Allow http(s), hash anchors, and single-slash root-relative paths (block protocol-relative //evil.com & /\evil.com)
        if (/^(?:https?:\/\/|#(?!)|\/(?![\/\\]))/i.test(cleaned)) return raw;
        // Allow safe site-relative asset paths (e.g. data/company_images/..., ./data/..., images/..., assets/...) without traversal or scheme
        if (!cleaned.includes('..') && !cleaned.includes(':') && /^(?:\.\/)?(?:data|images|img|assets)\/[a-zA-Z0-9._\-\/%]+$/i.test(cleaned)) {
            return raw;
        }
        if (allowDataImage && /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(cleaned)) {
            return raw;
        }
        return '#';
    }

    function sanitizeInlineStyle(rawStyle) {
        const allowedProps = new Set([
            'color', 'background-color', 'font-family', 'font-size', 'font-weight',
            'font-style', 'text-decoration', 'text-align', 'line-height',
            'margin', 'margin-top', 'margin-bottom', 'padding', 'border-radius', 'max-width'
        ]);
        const safeParts = [];
        String(rawStyle || '').split(';').forEach(decl => {
            const idx = decl.indexOf(':');
            if (idx <= 0) return;
            const prop = decl.slice(0, idx).trim().toLowerCase();
            const rawVal = decl.slice(idx + 1).trim();
            const val = rawVal.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\\/g, '').trim();
            if (!allowedProps.has(prop) || !val) return;
            if (/(?:expression|url\s*\(|javascript:|vbscript:|behavior|@import|-moz-binding)/i.test(val)) return;
            safeParts.push(`${prop}: ${val}`);
        });
        return safeParts.join('; ');
    }

    function sanitizeRichHtmlDom(rawHtml) {
        try {
            const tpl = document.createElement('template');
            tpl.innerHTML = String(rawHtml || '');
            const blockedTags = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'APPLET', 'SVG', 'MATH', 'FORM', 'STYLE', 'META', 'BASE', 'LINK', 'TEXTAREA', 'INPUT', 'BUTTON', 'TEMPLATE']);
            const blockedAttrs = new Set(['srcdoc', 'formaction', 'srcset', 'poster']);
            const walk = (node) => {
                Array.from(node.childNodes).forEach((child) => {
                    if (child.nodeType === 1) {
                        if (blockedTags.has(child.tagName)) {
                            child.remove();
                            return;
                        }
                        Array.from(child.attributes).forEach((attr) => {
                            const n = attr.name.toLowerCase();
                            const v = String(attr.value || '');
                            if (n.startsWith('on') || blockedAttrs.has(n)) {
                                child.removeAttribute(attr.name);
                            } else if (n === 'style') {
                                const safeS = sanitizeInlineStyle(v);
                                if (safeS) child.setAttribute('style', safeS);
                                else child.removeAttribute('style');
                            } else if (n === 'href' || n === 'src' || n === 'action' || n === 'xlink:href') {
                                const allowImg = (child.tagName === 'IMG' && n === 'src');
                                child.setAttribute(attr.name, sanitizeSafeUrl(v, allowImg));
                            }
                        });
                        walk(child);
                    }
                });
            };
            walk(tpl.content);
            return tpl.innerHTML;
        } catch (e) {
            return escapeHtml(String(rawHtml || ''));
        }
    }

    function getSafeBlockHtml(block) {
        if (block && block.html && typeof block.html === 'string') {
            const trimmed = block.html.trim();
            if (trimmed !== '' && trimmed.toLowerCase() !== 'none' && trimmed.toLowerCase() !== 'null') {
                return sanitizeRichHtmlDom(block.html);
            }
        }
        return null;
    }

    function blocksToHtml(blocks) {
        if (!blocks || blocks.length === 0) {
            return '<p style="color: var(--text-muted);">본문 내용이 없습니다.</p>';
        }
        
        let html = '';
        let listBuffer = null; // 'ul' | 'ol' | null
        
        function closeList() {
            if (listBuffer) {
                html += listBuffer === 'ul' ? '</ul>' : '</ol>';
                listBuffer = null;
            }
        }
        
        blocks.forEach(block => {
            const safeH = getSafeBlockHtml(block);
            const safeText = (block.text && block.text !== 'None' && block.text !== 'null') ? block.text : '';

            if (block.type === 'bulleted_list_item') {
                if (listBuffer !== 'ul') { closeList(); html += '<ul style="margin:8px 0 16px 20px; padding:0;">'; listBuffer = 'ul'; }
                const content = safeH || escapeHtml(safeText);
                html += `<li style="margin-bottom:6px; color:var(--text-main);">${content}</li>`;
                return;
            }
            if (block.type === 'numbered_list_item') {
                if (listBuffer !== 'ol') { closeList(); html += '<ol style="margin:8px 0 16px 20px; padding:0;">'; listBuffer = 'ol'; }
                const content = safeH || escapeHtml(safeText);
                html += `<li style="margin-bottom:6px; color:var(--text-main);">${content}</li>`;
                return;
            }
            
            closeList();
            
            if (block.type === 'heading') {
                const sizes = { 1: '24px', 2: '20px', 3: '17px', 4: '15.5px' };
                const level = Math.min(4, Math.max(1, Number(block.level) || 2));
                const content = safeH || escapeHtml(safeText);
                const extraBorder = level === 2 ? ' padding-bottom:6px; border-bottom:1px solid var(--border);' : '';
                html += `<h${level} style="font-size:${sizes[level] || '17px'}; margin:${level === 2 ? '28px 0 12px' : '20px 0 10px'}; color:var(--text-main); line-height:1.42; word-break:keep-all;${extraBorder}">${content}</h${level}>`;
            } else if (block.type === 'paragraph') {
                const content = safeH || escapeHtml(safeText).replace(/\n/g, '<br>');
                html += `<p style="margin-bottom:14px; line-height:1.78; word-break:keep-all; color: var(--text-main);">${content}</p>`;
            } else if (block.type === 'image') {
                const safeImgUrl = sanitizeSafeUrl(block.url, true);
                html += `<figure style="margin:20px 0; text-align:center;">
                            <img src="${escapeHtml(safeImgUrl)}" loading="lazy" decoding="async" class="dj-zoomable-img" title="클릭하여 크게 보기" style="max-width:100%; height:auto; border-radius:10px; border:1px solid var(--border);">
                            ${block.caption ? `<figcaption style="font-size:12.5px; color:var(--text-muted); margin-top:8px; line-height:1.5; text-align:center; word-break:keep-all;">${escapeHtml(block.caption)}</figcaption>` : ''}
                         </figure>`;
            } else if (block.type === 'table') {
                html += '<div style="overflow-x:auto; margin:18px 0; width:100%; border-radius:8px; border:1px solid var(--border);"><table style="width:100%; min-width:0 !important; border-collapse:collapse; font-size:13.5px; text-align:left;">';
                block.rows.forEach((row, i) => {
                    const isHeader = block.has_header && i === 0;
                    const tag = isHeader ? 'th' : 'td';
                    const bgStyle = isHeader ? 'background:var(--bg-card-hover, rgba(255,255,255,0.06)); font-weight:700; color:var(--text-main);' : '';
                    html += `<tr style="${bgStyle}">`;
                    row.forEach(cell => {
                        const cellStr = String(cell == null ? '' : cell);
                        const wrapStyle = (!isHeader && cellStr.length > 22)
                            ? 'white-space:normal; min-width:150px; line-height:1.58; word-break:keep-all;'
                            : (isHeader && cellStr.length > 16 ? 'white-space:normal; min-width:110px; line-height:1.45; word-break:keep-all;' : 'white-space:nowrap;');
                        html += `<${tag} style="border:1px solid var(--border); padding:10px 14px; color:var(--text-main); vertical-align:top; ${wrapStyle}">${escapeHtml(cellStr)}</${tag}>`;
                    });
                    html += '</tr>';
                });
                html += '</table></div>';
            } else if (block.type === 'callout') {
                const content = safeH || escapeHtml(safeText).replace(/\n/g, '<br>');
                html += `<div class="editor-callout-box" style="background: rgba(59,130,246,0.08); border-left: 4px solid var(--primary); padding: 14px 16px; border-radius: 8px; margin: 18px 0; font-size: 14px; line-height: 1.72; word-break: keep-all; color: var(--text-main);">${content}</div>`;
            } else if (block.type === 'quote') {
                const content = safeH || escapeHtml(safeText).replace(/\n/g, '<br>');
                html += `<blockquote style="border-left: 3px solid var(--accent); padding: 8px 16px; margin: 16px 0; color: var(--text-muted); background: rgba(255,255,255,0.02); border-radius: 0 4px 4px 0;">${content}</blockquote>`;
            } else if (block.type === 'divider') {
                html += '<hr style="border:none; border-top:1px solid var(--border); margin:24px 0;">';
            }
        });
        
        closeList();
        return html;
    }

    function getBlocksText(blocks) {
        if (!blocks) return '';
        return blocks
            .filter(b => b.type === 'paragraph' || b.type === 'heading')
            .map(b => (b.text && b.text !== 'None' && b.text !== 'null') ? b.text : '')
            .join(' ');
    }

    // 현재 페이지 렌더링
    function renderCurrentPage() {
        const thead = document.querySelector('#theme-table thead');
        tbody.innerHTML = ''; // 초기화

        // 1. 검색 필터링
        let filteredList = currentDataList;
        let displayMode = currentMode;

        if (searchInput && searchInput.value.trim()) {
            const rawTerm = searchInput.value.trim();
            const term = rawTerm.toLowerCase();
            
            // 검색 시 헤더 타이틀 및 뱃지를 검색 모드로 즉각 갱신
            if (headerTitle) headerTitle.textContent = `"${rawTerm}" 검색 결과`;
            if (themeBadge) themeBadge.textContent = "검색";

            let themeResults = window.allThemes.filter(item => {
                const name = (item.name || '').toLowerCase();
                const desc = (item.desc || '').toLowerCase();
                return name.includes(term) || desc.includes(term);
            });
            
            let stockResults = (window.allStocks && window.allStocks.length > 0) 
                ? window.allStocks.filter(item => {
                    const name = (item.name || '').toLowerCase();
                    const code = (item.code || '').toLowerCase();
                    return name.includes(term) || code.includes(term);
                }) 
                : currentDataList.filter(item => {
                    const name = (item.name || '').toLowerCase();
                    const code = (item.code || '').toLowerCase();
                    return name.includes(term) || code.includes(term);
                });

            // [v174 P2-06 / v175 U-03 / v176 D-18] Unified sidebar crypto search with automatic post-load re-evaluation
            if (searchInput && !searchInput._imeBound) {
                searchInput._imeBound = true;
                searchInput.addEventListener('compositionstart', () => { searchInput._isComposing = true; });
                searchInput.addEventListener('compositionend', () => { searchInput._isComposing = false; });
            }
            if (!window._dajavataSidebarCryptoPool && !window._dajavataSidebarCryptoLoading) {
                window._dajavataSidebarCryptoLoading = true;
                const reqTermSnap = rawTerm;
                fetch('data/crypto_desk_cache.json', { cache: 'default' })
                    .then(r => (r.ok ? r.json() : null))
                    .then(d => {
                        window._dajavataSidebarCryptoPool = (d && Array.isArray(d.kimp_rows)) ? d.kimp_rows : [];
                        const defCont = document.getElementById('default-view-container');
                        const defVis = !!(defCont && defCont.style.display !== 'none');
                        if (window._dajavataSidebarCryptoPool.length && defVis && searchInput && !searchInput._isComposing && searchInput.value.trim() === reqTermSnap) {
                            renderCurrentPage();
                        }
                    })
                    .catch(() => { window._dajavataSidebarCryptoPool = []; })
                    .finally(() => { window._dajavataSidebarCryptoLoading = false; });
            }
            const _upperTerm = term.trim().toUpperCase();
            if (Array.isArray(window._dajavataSidebarCryptoPool) && window._dajavataSidebarCryptoPool.length) {
                const crHits = window._dajavataSidebarCryptoPool.filter(c => {
                    if (!c || !c.symbol) return false;
                    const sym = String(c.symbol).toUpperCase();
                    const code = `KRW-${sym}`;
                    const ko = String(c.name_ko || '').toLowerCase();
                    return sym.includes(_upperTerm) || code.includes(_upperTerm) || ko.includes(term);
                }).slice(0, 6);
                crHits.reverse().forEach(c => {
                    const code = `KRW-${String(c.symbol).toUpperCase()}`;
                    if (!stockResults.some(s => String(s.code || '').toUpperCase() === code)) {
                        const kpStr = c.kimp_pct != null ? ` · 김프 ${Number(c.kimp_pct) >= 0 ? '+' : ''}${Number(c.kimp_pct).toFixed(2)}%` : '';
                        stockResults.unshift({
                            code,
                            name: `🪙 ${c.name_ko || c.symbol} (${c.symbol})${kpStr}`,
                            market: 'UPBIT',
                            current_price: Number(c.upbit_krw) || null,
                            day1: Number.isFinite(Number(c.chg_24h)) ? Number(c.chg_24h) : null
                        });
                    }
                });
            }
            if (/^KRW-[A-Z0-9]{1,12}$/.test(_upperTerm) && !stockResults.some(s => String(s.code || '').toUpperCase() === _upperTerm)) {
                stockResults.unshift({
                    code: _upperTerm,
                    name: `🪙 ${_upperTerm.replace('KRW-', '')} (업비트 실시간 코인)`,
                    market: 'UPBIT',
                    current_price: null,
                    day1: null
                });
            }

            // 검색된 종목들의 주가를 globalThemeDetailsStore의 최신 실시간 시세로 동기화
            if (stockResults.length > 0 && window.globalThemeDetailsStore) {
                const freshMap = new Map();
                Object.values(window.globalThemeDetailsStore).forEach(arr => {
                    if (Array.isArray(arr)) {
                        arr.forEach(s => {
                            if (s.code && s.current_price != null && s.current_price > 0) freshMap.set(s.code, s);
                            if (s.name && s.current_price != null && s.current_price > 0) freshMap.set(s.name, s);
                        });
                    }
                });
                stockResults = stockResults.map(s => {
                    const fresh = freshMap.get(s.code) || freshMap.get(s.name);
                    if (fresh) {
                        return {
                            ...s,
                            current_price: fresh.current_price,
                            day1: fresh.day1 !== undefined && fresh.day1 !== null ? fresh.day1 : s.day1,
                            update: fresh.update || s.update
                        };
                    }
                    return s;
                });
            }
                
            // [v140 P0-02 / v148 P0-01 / v150 P1-12] 투자 서재 모드에서는 도서 검색 우선, 0건이면 주식/테마 폴백 후 없으면 빈 상태 표시
            let bookMatched = false;
            if ((currentMode === 'books' || currentMode === 'math') && Array.isArray(window.allBookPosts)) {
                const bookResults = window.allBookPosts.filter(p => {
                    const bm = (p && p.book_meta) || {};
                    const hay = `${p?.title || ''} ${bm.bookTitle || ''} ${bm.bookAuthor || ''} ${bm.oneLiner || ''}`.toLowerCase();
                    return hay.includes(term);
                });
                if (bookResults.length > 0) {
                    filteredList = bookResults;
                    displayMode = 'books';
                    bookMatched = true;
                }
            }
            if (!bookMatched) {
                if (themeResults.length > 0 && stockResults.length === 0) {
                    filteredList = themeResults;
                    displayMode = 'themes';
                } else if (stockResults.length > 0 && themeResults.length === 0) {
                    filteredList = stockResults;
                    displayMode = 'stocks';
                } else if (stockResults.length > 0 && themeResults.length > 0) {
                    if (currentMode === 'themes') {
                        filteredList = themeResults;
                        displayMode = 'themes';
                    } else {
                        filteredList = stockResults;
                        displayMode = 'stocks';
                    }
                } else {
                    filteredList = [];
                    displayMode = currentMode;
                }
            }
        } else {
            // 검색어가 없을 때 테마 상세가 아니면 기본 헤더 유지
            if (!isThemeDetail && headerTitle && previousState.headerTitle) {
                headerTitle.textContent = previousState.headerTitle;
                if (themeBadge && previousState.themeBadge) themeBadge.textContent = previousState.themeBadge;
            }
        }

        // [v140 P0-01] 게시글/투자 서재 목록 테이블에 .is-article-list 부여 (모바일 145px 짤림 방지)
        const themeTableEl = document.getElementById('theme-table');
        if (themeTableEl) {
            const isArticleList = (displayMode === 'books' || displayMode === 'math' || displayMode === 'company' || displayMode === 'learning' || displayMode === 'insights');
            themeTableEl.classList.toggle('is-article-list', isArticleList);
        }

        // [v140 P0-02 / v152 U-09] 투자 서재 분야 + 개인 독서 현황 필터를 totalPages 계산 이전에 선행 적용
        if (displayMode === 'books' || displayMode === 'math') {
            const activeCatPre = BOOK_CATEGORY_META[window._activeBookCategory] ? window._activeBookCategory : 'all';
            if (activeCatPre !== 'all') {
                filteredList = filteredList.filter(p => getBookCatKey(p) === activeCatPre);
            }
            const prefFilter = window._activeBookPrefFilter || 'all';
            if (prefFilter !== 'all') {
                try {
                    const bpAll = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}') || {};
                    filteredList = filteredList.filter(p => {
                        const pr = bpAll[String(p.id)];
                        if (!pr || typeof pr !== 'object') return false;
                        if (prefFilter === 'done') return pr.status === 'done';
                        if (prefFilter === 'reading') return pr.status === 'reading';
                        if (prefFilter === 'memo') {
                            const txt = typeof pr.memo === 'string' ? pr.memo : (typeof pr.note === 'string' ? pr.note : '');
                            return txt.trim().length > 0;
                        }
                        return true;
                    });
                } catch (e) {}
            }
        }

        if (filteredList.length === 0 && displayMode !== 'books' && displayMode !== 'math') {
            tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px;">데이터가 없습니다.</td></tr>';
            return;
        }

        // 2. 페이지네이션 계산
        const totalPages = Math.ceil(filteredList.length / itemsPerPage);
        if (currentPage > totalPages) currentPage = totalPages;
        if (currentPage < 1) currentPage = 1;

        const startIndex = (currentPage - 1) * itemsPerPage;
        const paginatedList = filteredList.slice(startIndex, startIndex + itemsPerPage);

        // 3. 헤더 및 데이터 렌더링
        if (displayMode === 'themes') {
            thead.innerHTML = `
                <tr>
                    <th>테마명</th>
                    <th class="right">전일비</th>
                    <th class="right">3일합산</th>
                    <th class="right">52주 상승률</th>
                    <th class="right">52주 하락률</th>
                    <th class="center">52주 소외지수</th>
                    <th class="right">3년 상승률</th>
                    <th class="right">3년 하락률</th>
                    <th class="center">3년 소외지수</th>
                    <th class="center">업데이트</th>
                </tr>
            `;

            paginatedList.forEach(theme => {
                const tr = document.createElement('tr');
                const safeThemeName = escapeHtml(theme.name || '');
                const safeThemeDesc = escapeHtml(theme.desc || '');
                tr.innerHTML = `
                    <td>
                        <div class="theme-name-cell" title="${safeThemeDesc}">
                            <a href="#" class="theme-link" data-theme-name="${safeThemeName}" style="text-decoration: none; color: inherit; cursor: pointer;">${safeThemeName}</a>
                            <i class="ph ph-info" style="color: var(--text-muted); margin-left: 4px; font-size: 14px; cursor: help;"></i>
                        </div>
                    </td>
                    <td class="right"><span class="${theme.day1Pos ? 'pos' : 'neg'} price-main">${theme.day1}</span></td>
                    <td class="right"><span class="${theme.day3Pos ? 'pos' : 'neg'} price-main">${theme.day3}</span></td>
                    <td class="right"><span class="${theme.high52Pos ? 'pos' : 'neg'} price-main">${theme.high52}</span></td>
                    <td class="right"><span class="${theme.low52Pos ? 'pos' : 'neg'} price-main">${theme.low52}</span></td>
                    <td class="center"><span class="price-main" style="color: var(--text-main); font-weight: 800;">${theme.neglect52}</span></td>
                    <td class="right"><span class="${theme.high3yPos ? 'pos' : 'neg'} price-main">${theme.high3y}</span></td>
                    <td class="right"><span class="${theme.low3yPos ? 'pos' : 'neg'} price-main">${theme.low3y}</span></td>
                    <td class="center"><span class="price-main" style="color: var(--text-main); font-weight: 800;">${theme.neglect3y}</span></td>
                    <td class="center" style="color: var(--text-muted); font-size: 12px;" title="데이터 업데이트 시간 (한국시간)">${formatKstTime(theme.update, window._themeUpdatedAt)}</td>
                `;
                tbody.appendChild(tr);
            });

            // 테마 이름 클릭 이벤트 바인딩
            document.querySelectorAll('.theme-link').forEach(link => {
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    
                    previousState = {
                        dataList: currentDataList,
                        mode: currentMode,
                        headerTitle: headerTitle.textContent,
                        themeBadge: themeBadge.textContent,
                        themeAction: previousState.themeAction || 'all',
                        page: currentPage
                    };

                    const themeName = e.currentTarget.getAttribute('data-theme-name') || e.target.getAttribute('data-theme-name');
                    if (themeName) {
                        loadThemeDetails(themeName);
                    }
                });
            });

        } else if (displayMode === 'stocks') {
            thead.innerHTML = `
                <tr>
                    <th>종목명</th>
                    <th class="right">현재가격</th>
                    <th class="right">등락률</th>
                    <th class="right">3일합산</th>
                    <th class="right">52주 최고최저</th>
                    <th class="center">52주 소외지수</th>
                    <th class="right">3년 최고최저</th>
                    <th class="center">3년 소외지수</th>
                    <th class="right">PBR</th>
                    <th class="right">PER</th>
                    <th class="right">EPS</th>
                    <th class="right">시가총액</th>
                    <th class="center">업데이트</th>
                </tr>
            `;

            paginatedList.forEach(stock => {
                const tr = document.createElement('tr');
                tr.setAttribute('data-stock-code', stock.code);
                
                const price = new Intl.NumberFormat('ko-KR').format(Number.isFinite(Number(stock.current_price)) ? Number(stock.current_price) : 0);
                const day1Val = Number(stock.day1);
                const day1 = Number.isFinite(day1Val) ? day1Val.toFixed(2) : '0.00';
                const day1Class = (Number.isFinite(day1Val) && day1Val < 0) ? 'neg' : 'pos';
                const day1Sign = (Number.isFinite(day1Val) && day1Val > 0) ? '+' : '';
                
                const day3Val = Number(stock.day3);
                const day3 = Number.isFinite(day3Val) ? day3Val.toFixed(2) : '0.00';
                const day3Class = (Number.isFinite(day3Val) && day3Val < 0) ? 'neg' : 'pos';
                const day3Sign = (Number.isFinite(day3Val) && day3Val > 0) ? '+' : '';
                
                const high52Num = (stock.high52 !== null && stock.high52 !== undefined && stock.high52 !== '') ? Number(stock.high52) : null;
                const low52Num = (stock.low52 !== null && stock.low52 !== undefined && stock.low52 !== '') ? Number(stock.low52) : null;
                const high52Str = (high52Num !== null && Number.isFinite(high52Num)) ? window.dajavataFormatSignedPct(high52Num, 1) : '-';
                const low52Str = (low52Num !== null && Number.isFinite(low52Num)) ? window.dajavataFormatSignedPct(low52Num, 1) : '-';
                const high52Class = (high52Num !== null && high52Num < 0) ? 'neg' : 'pos';
                const low52Class = (low52Num !== null && low52Num > 0) ? 'pos' : 'neg';
                const neg52Val = Number(stock.neglect52);
                const neglect52 = (stock.neglect52 !== null && stock.neglect52 !== undefined && Number.isFinite(neg52Val)) ? neg52Val.toFixed(0) : '0';
                
                const high3yNum = (stock.high3y !== null && stock.high3y !== undefined && stock.high3y !== '') ? Number(stock.high3y) : null;
                const low3yNum = (stock.low3y !== null && stock.low3y !== undefined && stock.low3y !== '') ? Number(stock.low3y) : null;
                const high3yStr = (high3yNum !== null && Number.isFinite(high3yNum)) ? window.dajavataFormatSignedPct(high3yNum, 1) : '-';
                const low3yStr = (low3yNum !== null && Number.isFinite(low3yNum)) ? window.dajavataFormatSignedPct(low3yNum, 1) : '-';
                const high3yClass = (high3yNum !== null && high3yNum < 0) ? 'neg' : 'pos';
                const low3yClass = (low3yNum !== null && low3yNum > 0) ? 'pos' : 'neg';
                const neg3yVal = Number(stock.neglect3y);
                const neglect3y = (stock.neglect3y !== null && stock.neglect3y !== undefined && Number.isFinite(neg3yVal)) ? neg3yVal.toFixed(0) : '0';
                
                const pbrVal = Number(stock.PBR);
                const perVal = Number(stock.PER);
                const epsVal = Number(stock.EPS);
                const pbr = (stock.PBR !== null && stock.PBR !== undefined && stock.PBR !== '' && Number.isFinite(pbrVal) && pbrVal !== 0) ? pbrVal.toFixed(2) : '-';
                const per = (stock.PER !== null && stock.PER !== undefined && stock.PER !== '' && Number.isFinite(perVal) && perVal !== 0) ? perVal.toFixed(2) : '-';
                const eps = (stock.EPS !== null && stock.EPS !== undefined && stock.EPS !== '' && Number.isFinite(epsVal) && epsVal !== 0) ? new Intl.NumberFormat('ko-KR').format(Math.round(epsVal)) : '-';
                
                let marcapStr = '-';
                if (stock.marcap) {
                    const jo = Math.floor(stock.marcap / 1000000000000);
                    const eok = Math.floor((stock.marcap % 1000000000000) / 100000000);
                    marcapStr = jo > 0 ? `${jo}조 ${eok}억원` : `${eok}억원`;
                }

                tr.classList.add('stock-clickable-row');
                tr.setAttribute('tabindex', '0');
                tr.setAttribute('role', 'button');
                const safeName = escapeHtml(stock.name || '');
                const safeCode = escapeHtml(stock.code || '');
                tr.title = `${stock.name} (${stock.code}) 클릭 시 기술적 차트 및 수급·테마·뉴스 종합 브리핑 열기`;
                tr.innerHTML = `
                    <td>
                        <div class="theme-name-cell">
                            <span class="stock-name" style="font-weight: 600;">${safeName}</span>
                            <span style="font-size: 11px; color: var(--text-muted); margin-left: 5px;">${safeCode}</span>
                            <span class="stock-briefing-pill"><i class="ph ph-chart-line-up"></i> 차트·수급</span>
                        </div>
                    </td>
                    <td class="right"><span class="price-main cell-stock-price" style="color: var(--text-main);">${price}</span></td>
                    <td class="right"><span class="${day1Class} price-main cell-stock-day1">${day1Sign}${day1}%</span></td>
                    <td class="right"><span class="${day3Class} price-main">${day3Sign}${day3}%</span></td>
                    <td class="right" title="52주 고점까지 복귀 여력(+) / 52주 저점 대비 이격(-)"><span class="price-main"><span class="${high52Class}">${high52Str}</span> / <span class="${low52Class}">${low52Str}</span></span></td>
                    <td class="center"><span class="price-main" style="color: var(--text-main); font-weight: 800;">${neglect52}</span></td>
                    <td class="right" title="3년 고점까지 복귀 여력(+) / 3년 저점 대비 이격(-)"><span class="price-main"><span class="${high3yClass}">${high3yStr}</span> / <span class="${low3yClass}">${low3yStr}</span></span></td>
                    <td class="center"><span class="price-main" style="color: var(--text-main); font-weight: 800;">${neglect3y}</span></td>
                    <td class="right"><span class="price-main">${pbr}</span></td>
                    <td class="right"><span class="price-main">${per}</span></td>
                    <td class="right"><span class="price-main">${eps}</span></td>
                    <td class="right"><span class="price-main" style="font-size: 12px; color: var(--text-muted);">${marcapStr}</span></td>
                    <td class="center" style="color: var(--text-muted); font-size: 12px;" title="실제 데이터 수집 기준 시각 (한국시간)">${formatKstTime(stock.update, window._stockUpdatedAt)}</td>
                `;
                tr.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.openStockBriefingModal) {
                        window.openStockBriefingModal(stock);
                    }
                });
                tr.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (window.openStockBriefingModal) {
                            window.openStockBriefingModal(stock);
                        }
                    }
                });
                tbody.appendChild(tr);
            });

            // 네이버 실시간 호가/시세 동기화 (현재 15개 종목)
            syncRealtimeStockQuotes(paginatedList);
        } else if (displayMode === 'insights') {
            thead.innerHTML = `
                <tr>
                    <th style="width: 15%">작성일</th>
                    <th style="width: 85%">이것저것 칼럼</th>
                </tr>
            `;

            paginatedList.forEach(post => {
                const tr = document.createElement('tr');
                
                let rawText = getBlocksText(post.blocks);
                const textPreview = rawText.length > 200 ? rawText.substring(0, 200) + '...' : rawText;
                const formattedContent = escapeHtml(textPreview).replace(/\n/g, '<br>');
                
                const adminBtnsHtml = window.isDajavataAdmin ? `
                    <button class="admin-edit-btn" data-id="${post.id}" style="margin-left: 8px; background: rgba(59,130,246,0.15); border: 1px solid #3b82f6; color: #60a5fa; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-pencil-simple"></i> 수정</button>
                    <button class="admin-delete-btn" data-id="${post.id}" style="margin-left: 6px; background: rgba(239,68,68,0.15); border: 1px solid #ef4444; color: #f87171; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-trash"></i> 삭제</button>
                ` : '';

                tr.innerHTML = `
                    <td style="vertical-align: top; padding-top: 20px; color: var(--text-muted);">${escapeHtml(post.date)}</td>
                    <td style="padding: 20px 10px;">
                        <h3 style="margin-top: 0; margin-bottom: 10px; color: var(--text-main); font-size: 1.2rem;">${escapeHtml(post.title)}${buildReadStatusPillHtml(post.id)}</h3>
                        <div style="line-height: 1.6; color: var(--text-muted); font-size: 0.95rem;">${formattedContent}</div>
                        <div style="display: flex; align-items: center; margin-top: 15px;">
                            <button class="read-more-btn" data-id="${escapeHtml(post.id)}" style="background: transparent; border: 1px solid var(--border); color: var(--text-main); padding: 5px 15px; border-radius: 4px; cursor: pointer;">자세히 읽기</button>
                            ${adminBtnsHtml}
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            // Bind read more buttons
            document.querySelectorAll('.read-more-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = window.allInsights.find(p => p.id === id);
                    if (post) {
                        renderSingleInsight(post);
                    }
                });
            });

            // Bind admin edit buttons
            document.querySelectorAll('.admin-edit-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = (window.allInsights || []).find(p => String(p.id) === String(id));
                    if (post && window.openEditorModal) {
                        window.openEditorModal(post, 'insights');
                    }
                });
            });

            // Bind admin delete buttons
            document.querySelectorAll('.admin-delete-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    if (window.deleteInsightPost) {
                        window.deleteInsightPost(id);
                    }
                });
            });
        } else if (displayMode === 'company') {
            thead.innerHTML = `
                <tr>
                    <th style="width: 15%">작성일</th>
                    <th style="width: 85%">기업 개요 및 차트 분석</th>
                </tr>
            `;

            paginatedList.forEach(post => {
                const tr = document.createElement('tr');
                
                let rawText = getBlocksText(post.blocks);
                const textPreview = rawText.length > 200 ? rawText.substring(0, 200) + '...' : rawText;
                const formattedContent = escapeHtml(textPreview).replace(/\n/g, '<br>');
                
                const adminBtnsHtml = window.isDajavataAdmin ? `
                    <button class="admin-edit-company-btn" data-id="${post.id}" style="margin-left: 8px; background: rgba(59,130,246,0.15); border: 1px solid #3b82f6; color: #60a5fa; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-pencil-simple"></i> 수정</button>
                    <button class="admin-delete-company-btn" data-id="${post.id}" style="margin-left: 6px; background: rgba(239,68,68,0.15); border: 1px solid #ef4444; color: #f87171; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-trash"></i> 삭제</button>
                ` : '';

                const postHref = `/company/${encodeURIComponent(post.id)}`;
                tr.innerHTML = `
                    <td style="vertical-align: top; padding-top: 20px; color: var(--text-muted);">${escapeHtml(post.date || '')}</td>
                    <td style="padding: 20px 10px;">
                        <h3 style="margin-top: 0; margin-bottom: 10px; color: var(--text-main); font-size: 1.2rem;"><a href="${postHref}" class="read-company-btn" data-id="${escapeHtml(post.id)}" style="color: inherit; text-decoration: none;">${escapeHtml(post.title || '')}</a>${buildReadStatusPillHtml(post.id)}</h3>
                        <div style="line-height: 1.6; color: var(--text-muted); font-size: 0.95rem;">${formattedContent}</div>
                        <div style="display: flex; align-items: center; margin-top: 15px;">
                            <a href="${postHref}" class="read-company-btn" data-id="${escapeHtml(post.id)}" style="display: inline-block; background: transparent; border: 1px solid var(--border); color: var(--text-main); padding: 5px 15px; border-radius: 4px; cursor: pointer; text-decoration: none; font-size: 13.5px;">자세히 읽기</a>
                            ${adminBtnsHtml}
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            // Bind read company links (SPA instant open on left-click, real static href for crawlers & new-tab)
            document.querySelectorAll('.read-company-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = (window.allCompanyPosts || []).find(p => String(p.id) === String(id));
                    if (post) {
                        renderSingleCompany(post);
                    }
                });
            });

            // Bind admin edit buttons
            document.querySelectorAll('.admin-edit-company-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = (window.allCompanyPosts || []).find(p => String(p.id) === String(id));
                    if (post && window.openEditorModal) {
                        window.openEditorModal(post, 'company');
                    }
                });
            });

            // Bind admin delete buttons
            document.querySelectorAll('.admin-delete-company-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    if (window.deleteCompanyPost) {
                        window.deleteCompanyPost(id);
                    }
                });
            });
        } else if (displayMode === 'learning') {
            thead.innerHTML = `
                <tr>
                    <th style="width: 15%">작성일</th>
                    <th style="width: 85%">학습 자료 및 실전 분석</th>
                </tr>
            `;

            paginatedList.forEach(post => {
                const tr = document.createElement('tr');
                
                let rawText = getBlocksText(post.blocks);
                const textPreview = rawText.length > 200 ? rawText.substring(0, 200) + '...' : rawText;
                const formattedContent = escapeHtml(textPreview).replace(/\n/g, '<br>');
                
                const adminBtnsHtml = window.isDajavataAdmin ? `
                    <button class="admin-edit-learning-btn" data-id="${post.id}" style="margin-left: 8px; background: rgba(59,130,246,0.15); border: 1px solid #3b82f6; color: #60a5fa; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-pencil-simple"></i> 수정</button>
                    <button class="admin-delete-learning-btn" data-id="${post.id}" style="margin-left: 6px; background: rgba(239,68,68,0.15); border: 1px solid #ef4444; color: #f87171; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-trash"></i> 삭제</button>
                ` : '';

                tr.innerHTML = `
                    <td style="vertical-align: top; padding-top: 20px; color: var(--text-muted);">${escapeHtml(post.date)}</td>
                    <td style="padding: 20px 10px;">
                        <h3 style="margin-top: 0; margin-bottom: 10px; color: var(--text-main); font-size: 1.2rem;">${escapeHtml(post.title)}${buildReadStatusPillHtml(post.id)}</h3>
                        <div style="line-height: 1.6; color: var(--text-muted); font-size: 0.95rem;">${formattedContent}</div>
                        <div style="display: flex; align-items: center; margin-top: 15px;">
                            <button class="read-learning-btn" data-id="${escapeHtml(post.id)}" style="background: transparent; border: 1px solid var(--border); color: var(--text-main); padding: 5px 15px; border-radius: 4px; cursor: pointer;">자세히 읽기</button>
                            ${adminBtnsHtml}
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            // Bind read learning buttons
            document.querySelectorAll('.read-learning-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = (window.allLearningPosts || []).find(p => String(p.id) === String(id));
                    if (post) {
                        renderSingleLearning(post);
                    }
                });
            });

            // Bind admin edit buttons
            document.querySelectorAll('.admin-edit-learning-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = (window.allLearningPosts || []).find(p => String(p.id) === String(id));
                    if (post && window.openEditorModal) {
                        window.openEditorModal(post, 'learning');
                    }
                });
            });

            // Bind admin delete buttons
            document.querySelectorAll('.admin-delete-learning-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    if (window.deleteLearningPost) {
                        window.deleteLearningPost(id);
                    }
                });
            });
        } else if (displayMode === 'books' || displayMode === 'math') {
            const allBooks = Array.isArray(window.allBookPosts) ? window.allBookPosts : [];
            const activeCat = BOOK_CATEGORY_META[window._activeBookCategory] ? window._activeBookCategory : 'all';
            const catCounts = { all: allBooks.length, stock: 0, economy: 0, realestate: 0, mindset: 0 };
            allBooks.forEach(p => {
                const k = getBookCatKey(p);
                catCounts[k] = (catCounts[k] || 0) + 1;
            });

            const bookSlice = paginatedList;

            thead.innerHTML = `
                <tr>
                    <th style="width: 15%">작성일</th>
                    <th style="width: 85%">투자 서재 · 북리뷰 (주식 · 경제 · 부동산 · 마인드)</th>
                </tr>
            `;

            const filterRow = document.createElement('tr');
            const filterDefs = [
                { key: 'all', icon: '📚', label: '전체' },
                { key: 'stock', icon: '📈', label: '주식' },
                { key: 'economy', icon: '🌍', label: '경제·거시' },
                { key: 'realestate', icon: '🏠', label: '부동산' },
                { key: 'mindset', icon: '🧠', label: '마인드·심리' }
            ];
            const activePrefFilter = window._activeBookPrefFilter || 'all';
            const bookPrefsSummaryHtml = (() => {
                // [v150 U-08 / v152 P1-07 & U-09] Personal Reading Tracker Summary Bar (counts both memo & legacy note + clickable filter chips)
                try {
                    const bpAll = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}') || {};
                    const vals = Object.values(bpAll).filter(v => v && typeof v === 'object');
                    const doneCnt = vals.filter(v => v.status === 'done').length;
                    const readingCnt = vals.filter(v => v.status === 'reading').length;
                    const noteCnt = vals.filter(v => {
                        const txt = typeof v.memo === 'string' ? v.memo : (typeof v.note === 'string' ? v.note : '');
                        return txt.trim().length > 0;
                    }).length;
                    return `<div id="books-reading-summary-bar" class="books-reading-summary-bar">
                        <strong style="color:var(--text-main);">📌 내 독서 현황</strong>
                        <button type="button" class="book-pref-chip is-done${activePrefFilter === 'done' ? ' is-active' : ''}" data-book-pref-filter="done">✅ 완독 ${doneCnt}권</button>
                        <button type="button" class="book-pref-chip is-reading${activePrefFilter === 'reading' ? ' is-active' : ''}" data-book-pref-filter="reading">📖 읽는 중 ${readingCnt}권</button>
                        <button type="button" class="book-pref-chip is-memo${activePrefFilter === 'memo' ? ' is-active' : ''}" data-book-pref-filter="memo">📝 내 매매 원칙 ${noteCnt}개</button>
                        <button type="button" class="book-pref-chip is-drawer" id="books-principles-drawer-btn" title="저장해 둔 모든 도서의 1줄 매매 원칙을 한눈에 모아보고 마크다운 복사 및 체크리스트로 일괄 고정">📋 원칙 모음 서랍</button>
                        ${activePrefFilter !== 'all' ? `<button type="button" class="book-pref-chip is-clear" data-book-pref-filter="all">✕ 필터 해제</button>` : ''}
                    </div>
                    <div id="books-principles-drawer" style="display:none; margin-top:10px; padding:12px 14px; border-radius:10px; border:1px solid var(--border); background:var(--bg-card);"></div>`;
                } catch (e) { return ''; }
            })();
            filterRow.innerHTML = `<td colspan="10" style="padding: 12px 10px 4px; border-bottom: none;">
                <div class="book-filter-bar" role="tablist" aria-label="투자 서재 분야 필터">
                    ${filterDefs.map(f => `
                        <button type="button" class="book-filter-pill${activeCat === f.key ? ' active' : ''}" data-book-cat="${f.key}" role="tab" aria-selected="${activeCat === f.key ? 'true' : 'false'}">
                            <span>${f.icon} ${f.label}</span>
                            <span style="opacity:0.75; font-size:11px;">(${catCounts[f.key] || 0})</span>
                        </button>
                    `).join('')}
                </div>
                ${bookPrefsSummaryHtml}
            </td>`;
            tbody.appendChild(filterRow);
            filterRow.querySelectorAll('.book-filter-pill').forEach(btn => {
                btn.addEventListener('click', () => {
                    const nextCat = btn.getAttribute('data-book-cat') || 'all';
                    window._activeBookCategory = nextCat;
                    currentPage = 1;
                    updateUrlState({ view: 'books', cat: nextCat === 'all' ? null : nextCat, page: null });
                    renderTable(window.allBookPosts || [], 'books');
                });
            });
            filterRow.querySelectorAll('[data-book-pref-filter]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const nextPf = btn.getAttribute('data-book-pref-filter') || 'all';
                    window._activeBookPrefFilter = (window._activeBookPrefFilter === nextPf) ? 'all' : nextPf;
                    currentPage = 1;
                    renderTable(window.allBookPosts || [], 'books');
                });
            });
            // [v162 U-14 / v166 U-11a] Unified Trading Principles Drawer (view all 1-line rules, per-rule delete, Markdown copy & batch pin)
            const drawerBtn = filterRow.querySelector('#books-principles-drawer-btn');
            const drawerEl = filterRow.querySelector('#books-principles-drawer');
            if (drawerBtn && drawerEl) {
                const renderPrinciplesDrawer = () => {
                    let bpAll = {};
                    try { bpAll = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}') || {}; } catch (e) {}
                    const booksMap = new Map((window.allBookPosts || []).map(b => [String(b.id), b]));
                    const rules = Object.entries(bpAll)
                        .filter(([, v]) => v && String(v.memo || v.note || '').trim().length > 0)
                        .map(([id, v]) => {
                            const b = booksMap.get(String(id));
                            const title = (b && ((b.book_meta && b.book_meta.bookTitle) || b.title)) || `도서 #${id}`;
                            return { id, title, memo: String(v.memo || v.note).trim(), rating: Number(v.rating || 0) };
                        });
                    drawerEl.innerHTML = `
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                            <strong style="font-size:13px; color:var(--text-main);">📌 내 투자 서재 매매 원칙 모음 (${rules.length}개)</strong>
                            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                <button type="button" id="books-drawer-copy-md" class="book-snap-btn">📋 마크다운 복사</button>
                                <button type="button" id="books-drawer-pin-all" class="book-pin-btn">📌 체크리스트 일괄 고정</button>
                            </div>
                        </div>
                        ${rules.length ? `
                            <ul style="margin:0; padding-left:18px; display:flex; flex-direction:column; gap:6px; font-size:12.5px; color:var(--text-main);">
                                ${rules.map(r => `<li style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;"><span><b>${escapeHtml(r.title)}</b>${r.rating ? ` (★${r.rating})` : ''}: ${escapeHtml(r.memo)}</span><button type="button" class="book-snap-btn" data-book-rule-del="${escapeHtml(r.id)}" style="padding:2px 7px; font-size:11px;" title="이 도서의 1줄 원칙 삭제 및 체크리스트 고정 해제">✕ 해제</button></li>`).join('')}
                            </ul>
                        ` : '<div style="font-size:12px; color:var(--text-muted);">저장된 1줄 매매 원칙이 아직 없습니다. 각 서평 상세 페이지의 "내 독서 트래커"에서 원칙을 적어두면 여기에 자동으로 모입니다.</div>'}
                    `;
                    drawerEl.style.display = 'block';
                    drawerEl.querySelectorAll('[data-book-rule-del]').forEach(delBtn => {
                        delBtn.addEventListener('click', () => {
                            const bid = String(delBtn.getAttribute('data-book-rule-del') || '');
                            const targetRule = rules.find(x => String(x.id) === bid);
                            try {
                                let curBp = {};
                                try { curBp = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}') || {}; } catch (e) {}
                                if (curBp[bid]) {
                                    delete curBp[bid].memo;
                                    delete curBp[bid].note;
                                    localStorage.setItem('dajavata_books_prefs_v1', JSON.stringify(curBp));
                                }
                                if (targetRule) {
                                    const DB_KEY = 'dajavata_trader_db_v1';
                                    const raw = localStorage.getItem(DB_KEY);
                                    if (raw) {
                                        const db = JSON.parse(raw);
                                        if (Array.isArray(db.focusList)) {
                                            const exactTxt = `[북리뷰 원칙 · ${targetRule.title}] ${targetRule.memo}`;
                                            db.focusList = db.focusList.filter(c => !(c && String(c.text || '').trim() === exactTxt));
                                            localStorage.setItem(DB_KEY, JSON.stringify(db));
                                        }
                                    }
                                }
                                try { window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated')); } catch (ev) {}
                            } catch (e) {}
                            // [v167 P1-07] Sync summary chip count, filtered table & keep drawer open
                            window._keepBookPrinciplesDrawerOpen = true;
                            renderTable(window.allBookPosts || [], 'books');
                        });
                    });
                    const copyMd = drawerEl.querySelector('#books-drawer-copy-md');
                    if (copyMd) {
                        copyMd.addEventListener('click', async () => {
                            const md = `# 내 투자 서재 매매 원칙 (${rules.length}개)\n\n` + rules.map(r => `- **${r.title}**: ${r.memo}`).join('\n');
                            let ok = false;
                            try {
                                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                                    await navigator.clipboard.writeText(md);
                                    ok = true;
                                }
                            } catch (e) { ok = false; }
                            copyMd.textContent = ok ? '✅ 복사 완료' : '⚠️ 클립보드 권한 거부';
                            setTimeout(() => { copyMd.textContent = '📋 마크다운 복사'; }, 2000);
                        });
                    }
                    const pinAll = drawerEl.querySelector('#books-drawer-pin-all');
                    if (pinAll) {
                        pinAll.addEventListener('click', () => {
                            if (!rules.length) return;
                            try {
                                // [v163 BOK-01] Write to real TraderRoom db.focusList ({ id, text, done: false }) matching single-book pin
                                const DB_KEY = 'dajavata_trader_db_v1';
                                const raw = localStorage.getItem(DB_KEY);
                                const db = raw ? JSON.parse(raw) : { profile: {}, plans: [], journal: [], skipLogs: [], focusList: [] };
                                if (!Array.isArray(db.focusList)) db.focusList = [];
                                let added = 0;
                                rules.forEach(r => {
                                    const txt = `[북리뷰 원칙 · ${r.title}] ${r.memo}`;
                                    if (!db.focusList.some(c => c && String(c.text || '').trim() === txt)) {
                                        db.focusList.unshift({ id: Date.now() + added, text: txt, done: false });
                                        added++;
                                    }
                                });
                                localStorage.setItem(DB_KEY, JSON.stringify(db));
                                try { window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated')); } catch (ev) {}
                                pinAll.textContent = `✅ ${added}건 고정됨`;
                            } catch (e) {}
                        });
                    }
                };
                drawerBtn.addEventListener('click', () => {
                    if (drawerEl.style.display !== 'none') {
                        drawerEl.style.display = 'none';
                        return;
                    }
                    renderPrinciplesDrawer();
                });
                if (window._keepBookPrinciplesDrawerOpen) {
                    window._keepBookPrinciplesDrawerOpen = false;
                    renderPrinciplesDrawer();
                }
            }

            if (!bookSlice || bookSlice.length === 0) {
                const emptyTr = document.createElement('tr');
                if (allBooks.length === 0) {
                    const adminNote = window.isDajavataAdmin
                        ? '<div style="margin-bottom:14px; color:#fbbf24; font-weight:700;">관리자 안내: 로컬 글 발행 스튜디오(📚 투자 서재 · 북리뷰 탭)에서 도서명·저자·분야·별점·한 줄 통찰과 함께 첫 서평을 바로 발행할 수 있습니다.</div>'
                        : '';
                    emptyTr.innerHTML = `<td colspan="10" style="padding: 28px 20px;">
                        <div style="max-width:720px; margin:0 auto; text-align:center; background:linear-gradient(135deg, rgba(245,158,11,0.06), rgba(16,185,129,0.05)); border:1px solid rgba(245,158,11,0.3); border-radius:14px; padding:30px 22px;">
                            ${adminNote}
                            <div style="font-size:17px; font-weight:800; color:var(--text-main); margin-bottom:8px;">📚 주식 · 경제 · 부동산 · 투자심리 북리뷰를 준비하고 있습니다</div>
                            <p style="font-size:13.5px; color:var(--text-muted); margin:0 0 18px; line-height:1.7;">실전 투자에 도움이 되는 필독서의 핵심 통찰, 별점, 한 줄 요약과 다자바타 분석 도구 연계 리뷰가 순차적으로 기록됩니다.</p>
                            <div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:center;">
                                <a href="/learning/" style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:linear-gradient(135deg,#f59e0b,#10b981); color:#052e16; font-weight:800; font-size:13px; text-decoration:none;">📘 3D 도해 학습 자료 보기 →</a>
                                <a href="/company/" style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:rgba(59,130,246,0.14); border:1px solid rgba(59,130,246,0.35); color:#60a5fa; font-weight:700; font-size:13px; text-decoration:none;">📊 기업개요 및 차트분석 →</a>
                                <button type="button" id="books-empty-open-scanner" style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:rgba(255,255,255,0.05); border:1px solid var(--border); color:var(--text-main); font-weight:700; font-size:13px; cursor:pointer; font-family:inherit;">📈 AI 차트 스캐너 →</button>
                            </div>
                        </div>
                    </td>`;
                } else {
                    emptyTr.innerHTML = `<td colspan="10" style="padding: 32px 20px; text-align:center;">
                        <div style="color:var(--text-muted); font-size:14px; margin-bottom:12px;">선택한 분야에 등록된 북리뷰가 아직 없습니다.</div>
                        <button type="button" id="books-reset-cat-btn" class="book-read-btn" style="padding:7px 16px; border-radius:8px; font-weight:700; cursor:pointer; font-family:inherit;">전체 북리뷰 보기</button>
                    </td>`;
                }
                tbody.appendChild(emptyTr);
                const openScBtn = document.getElementById('books-empty-open-scanner');
                if (openScBtn) openScBtn.addEventListener('click', () => openLinkedBookTool('scanner'));
                const resetCatBtn = document.getElementById('books-reset-cat-btn');
                if (resetCatBtn) resetCatBtn.addEventListener('click', () => {
                    window._activeBookCategory = 'all';
                    window._activeBookPrefFilter = 'all';
                    updateUrlState({ view: 'books', cat: null, page: null });
                    renderTable(window.allBookPosts || [], 'books');
                });
                return;
            }

            bookSlice.forEach(post => {
                const tr = document.createElement('tr');
                const bm = (post.book_meta && typeof post.book_meta === 'object') ? post.book_meta : {};
                const catKey = getBookCatKey(post);
                const catInfo = BOOK_CATEGORY_META[catKey] || BOOK_CATEGORY_META.stock;
                const starsTxt = formatBookStars(bm.rating);
                const bookSub = [bm.bookTitle ? `『${bm.bookTitle}』` : '', bm.bookAuthor ? `${bm.bookAuthor} 저` : ''].filter(Boolean).join(' · ');
                const rawText = bm.oneLiner || (post.quick_scan && post.quick_scan.summary) || getBlocksText(post.blocks);
                const textPreview = rawText.length > 200 ? rawText.substring(0, 200) + '...' : rawText;
                const formattedContent = escapeHtml(textPreview).replace(/\n/g, '<br>');
                const toolMeta = bm.linkedTool && BOOK_LINKED_TOOL_META[bm.linkedTool] ? BOOK_LINKED_TOOL_META[bm.linkedTool] : null;

                const adminBtnsHtml = window.isDajavataAdmin ? `
                    <button class="admin-delete-book-btn" data-id="${escapeHtml(post.id)}" style="margin-left: 8px; background: rgba(239,68,68,0.15); border: 1px solid #ef4444; color: #f87171; padding: 5px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><i class="ph ph-trash"></i> 삭제</button>
                ` : '';
                let myBookPref = null;
                try {
                    const bpAll = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}');
                    myBookPref = bpAll && bpAll[String(post.id)] ? bpAll[String(post.id)] : null;
                } catch (e) {}
                const myStatusBadge = myBookPref && myBookPref.status === 'done'
                    ? `<span class="book-status-badge is-done">✅ 완독${myBookPref.rating ? ` ★${myBookPref.rating}` : ''}</span>`
                    : (myBookPref && myBookPref.status === 'reading'
                        ? `<span class="book-status-badge is-reading">📖 읽는 중${myBookPref.rating ? ` ★${myBookPref.rating}` : ''}</span>`
                        : '');

                tr.innerHTML = `
                    <td style="vertical-align: top; padding-top: 20px; color: var(--text-muted);">${escapeHtml(post.date || '-')}</td>
                    <td style="padding: 18px 10px;">
                        <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:7px;">
                            <span class="book-cat-badge ${catInfo.cls}">${catInfo.icon} ${catInfo.label}</span>
                            ${starsTxt ? `<span class="book-rating-badge">${escapeHtml(starsTxt)}</span>` : ''}
                            ${myStatusBadge}
                            ${bookSub ? `<span style="font-size:12px; color:var(--text-muted); font-weight:600;">${escapeHtml(bookSub)}</span>` : ''}
                        </div>
                        <h3 style="margin-top: 0; margin-bottom: 8px; color: var(--text-main); font-size: 1.18rem;"><a href="/books/${encodeURIComponent(post.id)}" class="book-title-link" data-id="${escapeHtml(post.id)}" style="color:inherit; text-decoration:none;">${escapeHtml(post.title || '')}</a>${buildReadStatusPillHtml(post.id)}</h3>
                        <div class="book-preview-snippet" style="line-height: 1.65; color: var(--text-muted); font-size: 0.94rem;">${formattedContent}</div>
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px;">
                            <button class="read-book-btn book-read-btn" data-id="${escapeHtml(post.id)}">서평 자세히 읽기</button>
                            ${toolMeta ? `<button type="button" class="book-tool-cta" data-book-tool="${escapeHtml(bm.linkedTool)}"><i class="ph ${toolMeta.icon}"></i> ${toolMeta.label}</button>` : ''}
                            ${adminBtnsHtml}
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);
            });
            renderMathFormulasOnDemand(tbody);

            document.querySelectorAll('.read-book-btn, .book-title-link').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                    e.preventDefault();
                    const id = e.currentTarget.getAttribute('data-id');
                    const post = (window.allBookPosts || []).find(p => String(p.id) === String(id));
                    if (post) renderSingleBook(post);
                });
            });
            document.querySelectorAll('.book-tool-cta[data-book-tool]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    openLinkedBookTool(e.currentTarget.getAttribute('data-book-tool'));
                });
            });
            document.querySelectorAll('.admin-delete-book-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.currentTarget.getAttribute('data-id');
                    if (window.deleteBookPost) window.deleteBookPost(id);
                });
            });
        }

        // 4. 하단 컨트롤 버튼 (뒤로가기 + 페이지네이션)
        if (totalPages > 1 || isThemeDetail) {
            const footerTr = document.createElement('tr');
            
            let backButtonHtml = '';
            if (isThemeDetail) {
                const backText = previousState.headerTitle ? `${previousState.headerTitle}로 돌아가기` : '테마 리스트로 돌아가기';
                backButtonHtml = `
                    <button id="back-to-themes" style="padding: 10px 20px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border); border-radius: 5px; cursor: pointer; font-family: inherit; margin-right: 20px;">
                        <i class="ph ph-arrow-left"></i> ${backText}
                    </button>
                `;
            }

            let paginationHtml = '';
            if (totalPages > 1) {
                paginationHtml += `<div class="pagination-container" style="display: inline-flex; align-items: center; gap: 5px; margin: 0; padding: 0; background: transparent; border: none; box-shadow: none;">`;
                paginationHtml += `<button class="page-btn" ${currentPage === 1 ? 'disabled' : ''} data-page="prev">이전</button>`;
                
                let startPage = Math.max(1, currentPage - 2);
                let endPage = Math.min(totalPages, startPage + 4);
                if (endPage - startPage < 4) {
                    startPage = Math.max(1, endPage - 4);
                }

                for (let i = startPage; i <= endPage; i++) {
                    paginationHtml += `<button class="page-btn ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
                }
                
                paginationHtml += `<button class="page-btn" ${currentPage === totalPages ? 'disabled' : ''} data-page="next">다음</button>`;
                paginationHtml += `</div>`;
            }

            footerTr.innerHTML = `
                <td colspan="15" class="center" style="padding: 20px 10px;">
                    <div style="display: flex; justify-content: center; align-items: center;">
                        ${backButtonHtml}
                        ${paginationHtml}
                    </div>
                </td>
            `;
            tbody.appendChild(footerTr);

            // 이벤트 바인딩
            const backBtn = document.getElementById('back-to-themes');
            if (backBtn) {
                backBtn.addEventListener('click', () => {
                    const prevAction = previousState.themeAction || 'all';
                    const prevPage = previousState.page || 1;
                    updateUrlState({
                        view: 'themes',
                        action: prevAction,
                        name: null,
                        id: null,
                        tab: null,
                        market: null,
                        page: prevPage > 1 ? prevPage : null
                    });
                    setPageSeo();
                    headerTitle.textContent = previousState.headerTitle || "전체 테마";
                    themeBadge.textContent = previousState.themeBadge || "테마";
                    renderTable(previousState.dataList && previousState.dataList.length ? previousState.dataList : window.allThemes, previousState.mode || 'themes', false);
                    currentPage = prevPage;
                    renderCurrentPage();
                });
            }

            footerTr.querySelectorAll('.page-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const page = e.target.getAttribute('data-page');
                    let pageChanged = false;
                    if (page === 'prev' && currentPage > 1) {
                        currentPage--;
                        pageChanged = true;
                    } else if (page === 'next' && currentPage < totalPages) {
                        currentPage++;
                        pageChanged = true;
                    } else if (!isNaN(page)) {
                        currentPage = parseInt(page);
                        pageChanged = true;
                    }
                    if (pageChanged) {
                        updateUrlState({ page: currentPage > 1 ? currentPage : null }, true);
                        renderCurrentPage();
                    }
                    
                    // 테이블 맨 위로 스크롤
                    const tableContainer = document.querySelector('.table-container');
                    if (tableContainer) tableContainer.scrollTop = 0;
                });
            });
        }
    }

    // 🌟 [핵심 해결] 상세 페이지 진입 시 화면 스크롤을 즉각 맨 위(0,0)로 강제 초기화하는 공통 함수
    function scrollToTopInstantly() {
        const containers = [
            document.querySelector('.table-container'),
            document.getElementById('default-view-container'),
            document.querySelector('.main-content'),
            document.documentElement,
            document.body
        ];
        const doReset = () => {
            containers.forEach(el => {
                if (el) {
                    el.scrollTop = 0;
                    el.scrollLeft = 0;
                }
            });
            window.scrollTo(0, 0);
        };

        // 1단계: 동기식 즉각 리셋
        doReset();
        // 2단계: DOM 렌더링 프레임 직후 리셋
        requestAnimationFrame(doReset);
        // 3단계: 이미지/차트 레이아웃 계산 후 리셋 (50ms)
        setTimeout(doReset, 50);
        // 4단계: 외부 리소스 로딩 대비 최종 리셋 (150ms)
        setTimeout(doReset, 150);
    }

    function buildArticleQuickScanHtml(post) {
        const blocks = Array.isArray(post && post.blocks) ? post.blocks : [];
        let charsNoSpace = 0;
        blocks.forEach((blk) => {
            if (!blk || typeof blk !== 'object') return;
            const t = String(blk.text || '').trim();
            if (t && ['heading', 'paragraph', 'bulleted_list_item', 'numbered_list_item', 'callout', 'quote'].includes(blk.type)) {
                charsNoSpace += t.replace(/\s+/g, '').length;
            }
        });
        const readMin = Math.max(1, Math.round(charsNoSpace / 550));
        const qs = post && post.quick_scan && typeof post.quick_scan === 'object' ? post.quick_scan : null;
        const hl = qs ? String(qs.highlight || '').trim() : '';
        const sm = qs ? String(qs.summary || '').trim() : '';
        const html = (hl || sm) ? `
            <section class="company-quick-scan" aria-label="핵심 요약">
                <div class="company-quick-scan-title">📌 핵심 요약 (Quick Scan)</div>
                ${hl ? `<div class="company-quick-scan-metrics">${escapeHtml(hl)}</div>` : ''}
                ${sm ? `<p class="company-quick-scan-text">${escapeHtml(sm)}</p>` : ''}
            </section>
        ` : '';
        return { readMin, quickScanHtml: html };
    }

    function mountArticleToc(containerEl, slotSelector, prefix) {
        if (!containerEl) return;
        const tocSlot = containerEl.querySelector(slotSelector);
        const bodyH2s = Array.from(containerEl.querySelectorAll('.insight-body-content h2'));
        if (!tocSlot || bodyH2s.length < 2) return;
        const tocNav = document.createElement('nav');
        tocNav.className = 'company-toc-box';
        tocNav.setAttribute('aria-label', '글 목차');
        const tocTitle = document.createElement('div');
        tocTitle.className = 'company-toc-title';
        tocTitle.textContent = '목차 (바로가기)';
        const tocUl = document.createElement('ul');
        tocUl.className = 'company-toc-list';
        bodyH2s.forEach((h2El, idx) => {
            h2El.id = `${prefix}-sec-${idx + 1}`;
            h2El.style.scrollMarginTop = '24px';
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = (h2El.textContent || '').trim();
            btn.addEventListener('click', () => {
                h2El.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
            li.appendChild(btn);
            tocUl.appendChild(li);
        });
        tocNav.appendChild(tocTitle);
        tocNav.appendChild(tocUl);
        tocSlot.appendChild(tocNav);
    }

    // =========================================================================
    // [U3 #9 + U6] CMS Article Reading Studio (진행률 바 · 읽기 이력 · 자동 티커 칩 · 라이트박스 · 폰트 조절 · 이전/다음 글)
    // =========================================================================
    const READER_FONT_STORAGE_KEY = 'dajavata_reader_font_v1';
    const READ_ARTICLES_KEY = 'dajavata_read_articles_v1';
    const MAX_READ_ARTICLES = 100;
    const READER_FONT_SIZES = [14, 16, 18];
    let _articleProgressScrollBound = false;
    let _articleProgressObserverBound = false;
    let _activeReadingArticleId = null;
    let _readHistorySaveTimer = null;

    function loadReadArticlesMap() {
        try {
            const raw = localStorage.getItem(READ_ARTICLES_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function saveReadArticleProgress(articleId, pctVal) {
        const key = String(articleId || '').trim();
        if (!key) return;
        const pct = Math.max(0, Math.min(100, Math.round(Number(pctVal) || 0)));
        try {
            const map = loadReadArticlesMap();
            const prev = map[key];
            const prevPct = prev ? Number(prev.pct || 0) : 0;
            const nextPct = prevPct >= 92 ? Math.max(prevPct, pct) : (pct >= 5 ? pct : prevPct);
            if (nextPct <= 0 && !prev) return;
            map[key] = { pct: nextPct, at: Date.now() };
            const keys = Object.keys(map);
            if (keys.length > MAX_READ_ARTICLES) {
                keys.sort((a, b) => (Number((map[b] || {}).at) || 0) - (Number((map[a] || {}).at) || 0));
                keys.slice(MAX_READ_ARTICLES).forEach((oldK) => delete map[oldK]);
            }
            localStorage.setItem(READ_ARTICLES_KEY, JSON.stringify(map));
        } catch (e) {}
    }

    function buildReadStatusPillHtml(articleId) {
        const key = String(articleId || '').trim();
        if (!key) return '';
        const rec = loadReadArticlesMap()[key];
        if (!rec) return '';
        const pct = Math.round(Number(rec.pct || 0));
        if (pct >= 92) return '<span class="dj-read-pill done">✓ 읽음</span>';
        if (pct >= 15) return `<span class="dj-read-pill resume">이어서 (${pct}%)</span>`;
        return '';
    }

    function extractKrxTickerFromArticle(title, postId) {
        const t = String(title || '');
        const mTitle = t.match(/\(\s*([0-9][0-9A-Z]{5})\s*\)/i);
        const mId = String(postId || '').match(/_([0-9][0-9A-Z]{5})$/i);
        const code = ((mTitle && mTitle[1]) || (mId && mId[1]) || '').toUpperCase();
        if (!code) return null;
        const nmMatch = t.match(new RegExp(`([가-힣A-Za-z0-9·&]+)\\s*\\(\\s*${code}\\s*\\)`, 'i'));
        const name = nmMatch ? nmMatch[1].trim() : code;
        return { code, name };
    }

    function applyArticleInitialScroll(postId) {
        const key = String(postId || '').trim();
        const rec = key ? loadReadArticlesMap()[key] : null;
        const pct = rec ? Number(rec.pct || 0) : 0;
        if (pct >= 15 && pct < 92) {
            const ratio = pct / 100;
            const doRestore = () => {
                let applied = false;
                ['.table-container', '.main-content', '#default-view-container'].forEach((sel) => {
                    const sc = document.querySelector(sel);
                    if (sc) {
                        const maxSc = sc.scrollHeight - sc.clientHeight;
                        if (maxSc > 40) {
                            sc.scrollTop = Math.round(maxSc * ratio);
                            applied = true;
                        }
                    }
                });
                if (!applied) {
                    const docEl = document.documentElement;
                    const winMax = (docEl.scrollHeight || 0) - (window.innerHeight || 0);
                    if (winMax > 40) window.scrollTo(0, Math.round(winMax * ratio));
                }
                updateArticleProgressBar();
            };
            requestAnimationFrame(doRestore);
            setTimeout(doRestore, 140);
            showToast(`📖 이전 읽던 위치(${Math.round(pct)}%)로 이어서 이동했습니다.`);
            return;
        }
        scrollToTopInstantly();
    }

    function getSavedReaderFontSize() {
        try {
            const v = Number(localStorage.getItem(READER_FONT_STORAGE_KEY));
            if (READER_FONT_SIZES.includes(v)) return v;
        } catch (e) {}
        return 16;
    }

    function setSavedReaderFontSize(px) {
        const clamped = READER_FONT_SIZES.includes(px) ? px : 16;
        try { localStorage.setItem(READER_FONT_STORAGE_KEY, String(clamped)); } catch (e) {}
        document.querySelectorAll('.insight-body-content').forEach((el) => {
            el.style.fontSize = `${clamped}px`;
        });
        document.querySelectorAll('.dj-reader-font-val').forEach((el) => {
            el.textContent = `${clamped}px`;
        });
        return clamped;
    }

    function ensureArticleProgressBar() {
        let bar = document.getElementById('dj-article-progress-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'dj-article-progress-bar';
            bar.setAttribute('aria-hidden', 'true');
            bar.innerHTML = '<div class="dj-apb-fill"></div>';
            document.body.appendChild(bar);
        }
        if (!_articleProgressScrollBound) {
            _articleProgressScrollBound = true;
            const onScroll = () => updateArticleProgressBar();
            window.addEventListener('scroll', onScroll, { passive: true });
            ['.main-content', '.table-container', '#default-view-container'].forEach((sel) => {
                const sc = document.querySelector(sel);
                if (sc) sc.addEventListener('scroll', onScroll, { passive: true });
            });
        }
        if (!_articleProgressObserverBound && typeof MutationObserver !== 'undefined') {
            const defBox = document.getElementById('default-view-container');
            if (defBox) {
                _articleProgressObserverBound = true;
                new MutationObserver(() => {
                    if (defBox.style.display === 'none' || defBox.offsetParent === null) {
                        hideArticleProgressBar();
                    }
                }).observe(defBox, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
            }
        }
        bar.style.display = 'block';
        updateArticleProgressBar();
    }

    function updateArticleProgressBar() {
        const bar = document.getElementById('dj-article-progress-bar');
        if (!bar || bar.style.display === 'none') return;
        const fill = bar.querySelector('.dj-apb-fill');
        if (!fill) return;
        const tableEl = document.getElementById('theme-table');
        const defBox = document.getElementById('default-view-container');
        if (!tableEl || !tableEl.classList.contains('single-insight-table') || tableEl.offsetParent === null || !defBox || defBox.offsetParent === null || defBox.style.display === 'none') {
            hideArticleProgressBar();
            return;
        }
        let maxRatio = 0;
        const docEl = document.documentElement;
        const winMax = (docEl.scrollHeight || 0) - (window.innerHeight || 0);
        if (winMax > 20) maxRatio = Math.max(maxRatio, (window.scrollY || docEl.scrollTop || 0) / winMax);
        ['.table-container', '.main-content', '#default-view-container'].forEach((sel) => {
            const sc = document.querySelector(sel);
            if (sc) {
                const maxSc = sc.scrollHeight - sc.clientHeight;
                if (maxSc > 20) maxRatio = Math.max(maxRatio, sc.scrollTop / maxSc);
            }
        });
        const pct = Math.max(0, Math.min(100, maxRatio * 100));
        fill.style.width = `${pct.toFixed(1)}%`;
        if (_activeReadingArticleId && pct >= 5) {
            const targetId = _activeReadingArticleId;
            if (_readHistorySaveTimer) clearTimeout(_readHistorySaveTimer);
            _readHistorySaveTimer = setTimeout(() => saveReadArticleProgress(targetId, pct), 220);
        }
    }

    function hideArticleProgressBar() {
        const bar = document.getElementById('dj-article-progress-bar');
        if (bar) bar.style.display = 'none';
        _activeReadingArticleId = null;
    }

    function ensureArticleLightbox() {
        let lb = document.getElementById('dj-img-lightbox');
        if (lb) return lb;
        lb = document.createElement('div');
        lb.id = 'dj-img-lightbox';
        lb.className = 'dj-img-lightbox';
        lb.setAttribute('role', 'dialog');
        lb.setAttribute('aria-modal', 'true');
        lb.setAttribute('aria-label', '이미지 확대 보기');
        lb.innerHTML = `
            <div class="dj-lb-toolbar">
                <span class="dj-lb-caption" id="dj-lb-caption"></span>
                <div class="dj-lb-btns">
                    <button type="button" class="dj-lb-btn" id="dj-lb-zoom-btn" title="1배/2배 확대 전환">🔍 2x 확대</button>
                    <button type="button" class="dj-lb-btn close" id="dj-lb-close-btn" aria-label="닫기">✕</button>
                </div>
            </div>
            <div class="dj-lb-stage" id="dj-lb-stage">
                <img id="dj-lb-img" src="" alt="" />
            </div>
        `;
        document.body.appendChild(lb);

        const img = lb.querySelector('#dj-lb-img');
        const zoomBtn = lb.querySelector('#dj-lb-zoom-btn');
        const closeBtn = lb.querySelector('#dj-lb-close-btn');
        const stage = lb.querySelector('#dj-lb-stage');

        const toggleZoom = () => {
            const zoomed = lb.classList.toggle('zoomed');
            if (zoomBtn) zoomBtn.textContent = zoomed ? '🔎 1x 원본' : '🔍 2x 확대';
        };
        const closeLb = () => {
            lb.classList.remove('active', 'zoomed');
            if (zoomBtn) zoomBtn.textContent = '🔍 2x 확대';
        };
        if (zoomBtn) zoomBtn.addEventListener('click', toggleZoom);
        if (img) img.addEventListener('click', (e) => { e.stopPropagation(); toggleZoom(); });
        if (closeBtn) closeBtn.addEventListener('click', closeLb);
        if (stage) stage.addEventListener('click', (e) => { if (e.target === stage) closeLb(); });
        lb.addEventListener('click', (e) => { if (e.target === lb) closeLb(); });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && lb.classList.contains('active')) closeLb();
        });
        return lb;
    }

    function openArticleLightbox(imgEl) {
        if (!imgEl || !imgEl.getAttribute('src')) return;
        const lb = ensureArticleLightbox();
        const lbImg = lb.querySelector('#dj-lb-img');
        const lbCap = lb.querySelector('#dj-lb-caption');
        const zoomBtn = lb.querySelector('#dj-lb-zoom-btn');
        if (lbImg) {
            lbImg.src = imgEl.getAttribute('src');
            lbImg.alt = imgEl.getAttribute('alt') || '';
        }
        const fig = imgEl.closest('figure');
        const capTxt = (fig && fig.querySelector('figcaption') && fig.querySelector('figcaption').textContent.trim()) || imgEl.getAttribute('alt') || '';
        if (lbCap) lbCap.textContent = capTxt;
        lb.classList.remove('zoomed');
        if (zoomBtn) zoomBtn.textContent = '🔍 2x 확대';
        lb.classList.add('active');
    }

    function mountArticleReadingStudio(tr, post, listArr, openFn) {
        if (!tr || !post) return;
        _activeReadingArticleId = String(post.id || '').trim() || null;

        // 1. Reader font-size toolbar + auto-detected 6-digit KRX ticker briefing preview chip in .insight-meta-bar
        const metaBar = tr.querySelector('.insight-meta-bar');
        const bodyEl = tr.querySelector('.insight-body-content');
        const curSize = getSavedReaderFontSize();
        if (bodyEl) bodyEl.style.fontSize = `${curSize}px`;

        if (metaBar) {
            const actionWrap = metaBar.children[1] || metaBar;
            if (!metaBar.querySelector('.company-briefing-chip')) {
                const detectedTicker = extractKrxTickerFromArticle(post.title, post.id);
                if (detectedTicker && detectedTicker.code) {
                    const brBtn = document.createElement('button');
                    brBtn.type = 'button';
                    brBtn.className = 'company-briefing-chip';
                    brBtn.title = `${detectedTicker.name} (${detectedTicker.code}) 종목 트레이딩 브리핑 모달 즉시 열기`;
                    brBtn.textContent = '🔍 종목 브리핑';
                    brBtn.addEventListener('click', () => {
                        const found = (window.allStocks || []).find(s => s && String(s.code) === detectedTicker.code);
                        const stockPayload = found || { code: detectedTicker.code, name: detectedTicker.name };
                        if (typeof window.openStockBriefingModal === 'function') {
                            window.openStockBriefingModal(stockPayload);
                        } else if (typeof window.openInDajavataScanner === 'function') {
                            window.openInDajavataScanner(detectedTicker.code, detectedTicker.name);
                        }
                    });
                    const scannerBtn = actionWrap.querySelector('#company-open-scanner-btn');
                    if (scannerBtn && scannerBtn.nextSibling) {
                        actionWrap.insertBefore(brBtn, scannerBtn.nextSibling);
                    } else if (scannerBtn) {
                        actionWrap.appendChild(brBtn);
                    } else {
                        actionWrap.insertBefore(brBtn, actionWrap.firstChild);
                    }
                }
            }
            if (!metaBar.querySelector('.dj-reader-font-ctrl')) {
                const ctrl = document.createElement('div');
                ctrl.className = 'dj-reader-font-ctrl';
                ctrl.title = '본문 글자 크기 조절 (자동 저장)';
                ctrl.innerHTML = `
                    <button type="button" class="dj-rf-btn" data-rf-step="-1" aria-label="글자 작게">가-</button>
                    <span class="dj-reader-font-val">${curSize}px</span>
                    <button type="button" class="dj-rf-btn" data-rf-step="1" aria-label="글자 크게">가+</button>
                `;
                actionWrap.insertBefore(ctrl, actionWrap.firstChild);
                ctrl.querySelectorAll('.dj-rf-btn').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const step = Number(btn.getAttribute('data-rf-step')) || 0;
                        const idx = READER_FONT_SIZES.indexOf(getSavedReaderFontSize());
                        const nextIdx = Math.max(0, Math.min(READER_FONT_SIZES.length - 1, (idx === -1 ? 1 : idx) + step));
                        setSavedReaderFontSize(READER_FONT_SIZES[nextIdx]);
                    });
                });
            }
        }

        // 2. Click-to-Zoom Lightbox on every article image
        if (bodyEl) {
            bodyEl.querySelectorAll('img').forEach((imgEl) => {
                imgEl.classList.add('dj-zoomable-img');
                if (!imgEl.getAttribute('title')) imgEl.setAttribute('title', '클릭하여 크게 보기');
                imgEl.addEventListener('click', () => openArticleLightbox(imgEl));
            });
        }

        // 3. Bottom Prev / Next Article Navigation Cards
        const articleWrap = tr.querySelector('.insight-article-container');
        if (articleWrap && Array.isArray(listArr) && listArr.length > 1 && typeof openFn === 'function') {
            const idx = listArr.findIndex((p) => p && String(p.id) === String(post.id));
            if (idx !== -1) {
                const newerPost = idx > 0 ? listArr[idx - 1] : null;
                const olderPost = idx < listArr.length - 1 ? listArr[idx + 1] : null;
                if (newerPost || olderPost) {
                    const navEl = document.createElement('nav');
                    navEl.id = 'dj-article-prevnext';
                    navEl.className = 'dj-article-prevnext';
                    navEl.setAttribute('aria-label', '이전/다음 글 이동');
                    navEl.innerHTML = `
                        ${newerPost ? `
                            <button type="button" class="dj-pn-card prev" data-pn-dir="prev">
                                <span class="dj-pn-label">← 이전 글 (최신)</span>
                                <strong class="dj-pn-title">${escapeHtml(newerPost.title || '')}</strong>
                                <span class="dj-pn-date">${escapeHtml(newerPost.date || '')}</span>
                            </button>
                        ` : '<div class="dj-pn-spacer"></div>'}
                        ${olderPost ? `
                            <button type="button" class="dj-pn-card next" data-pn-dir="next">
                                <span class="dj-pn-label">다음 글 →</span>
                                <strong class="dj-pn-title">${escapeHtml(olderPost.title || '')}</strong>
                                <span class="dj-pn-date">${escapeHtml(olderPost.date || '')}</span>
                            </button>
                        ` : '<div class="dj-pn-spacer"></div>'}
                    `;
                    const discCard = articleWrap.querySelector('.insight-disclaimer-card');
                    if (discCard) articleWrap.insertBefore(navEl, discCard);
                    else articleWrap.appendChild(navEl);

                    const prevBtn = navEl.querySelector('[data-pn-dir="prev"]');
                    if (prevBtn && newerPost) prevBtn.addEventListener('click', () => openFn(newerPost, true));
                    const nextBtn = navEl.querySelector('[data-pn-dir="next"]');
                    if (nextBtn && olderPost) nextBtn.addEventListener('click', () => openFn(olderPost, true));
                }
            }
        }

        // 4. Sticky 3px Reading Progress Bar
        ensureArticleProgressBar();
    }

    function renderSingleInsight(post, updateHistory = true) {
        if (!post) return;
        currentMode = 'insights';
        if (typeof window.updateAdminUI === 'function') window.updateAdminUI();
        
        headerTitle.textContent = post.title;
        themeBadge.textContent = "칼럼 전문";

        const tableEl = document.getElementById('theme-table');
        if (tableEl) {
            tableEl.classList.add('single-insight-table');
            const tc = tableEl.closest('.table-container');
            if (tc) tc.classList.add('is-article-view');
        }

        const thead = document.querySelector('#theme-table thead');
        if (thead) thead.innerHTML = '';
        
        tbody.innerHTML = '';
        const tr = document.createElement('tr');
        const formattedContent = blocksToHtml(post.blocks);
        
        // SEO 메타태그 및 딥링크 URL 갱신
        const summaryText = getBlocksText(post.blocks).substring(0, 140).replace(/\s+/g, ' ');
        setPageSeo(post.title, summaryText || `${post.title} - 다자바타 기업 분석 칼럼`);
        if (updateHistory) {
            updateUrlState({ view: 'insight', id: post.id });
        }

        const { readMin: insReadMin, quickScanHtml: insQuickScanHtml } = buildArticleQuickScanHtml(post);

        tr.innerHTML = `
            <td colspan="10" style="padding: 24px 20px;">
                <div class="insight-article-container">
                    <!-- Google AdSense Top Slot (상단 배너 광고 공간) -->
                    <div class="dajavata-ad-slot ad-slot-top" id="ad-insight-top">
                        <!-- 구글 애드센스 승인 후 아래 주석 해제 및 코드 활성화 -->
                    </div>

                    <div class="insight-meta-bar">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <i class="ph ph-calendar"></i>
                            <span>작성일: ${escapeHtml(post.date || '-')} · 읽기 약 ${insReadMin}분</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <button id="copy-insight-link-btn" style="background:rgba(255,255,255,0.06); border:1px solid var(--border); color:var(--text-main); padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                <i class="ph ph-share-network"></i> 링크 복사
                            </button>
                            ${window.isDajavataAdmin ? `
                                <button id="single-admin-edit-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(59,130,246,0.18); border:1px solid #3b82f6; color:#93c5fd; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-pencil-simple"></i> 칼럼 수정
                                </button>
                                <button id="single-admin-delete-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(239,68,68,0.18); border:1px solid #ef4444; color:#fca5a5; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-trash"></i> 삭제
                                </button>
                            ` : ''}
                        </div>
                    </div>

                    ${insQuickScanHtml}
                    <div id="insight-spa-toc-slot"></div>

                    <div class="insight-body-content">
                        ${formattedContent}
                    </div>

                    <!-- Google AdSense Bottom Slot (하단 피드 광고 공간) -->
                    <div class="dajavata-ad-slot ad-slot-bottom" id="ad-insight-bottom">
                    </div>

                    <!-- 법적 면책 고지 카드 (Google YMYL & 애드센스 필수 충족) -->
                    <div class="insight-disclaimer-card">
                        <div class="insight-disclaimer-header">
                            <i class="ph-bold ph-warning-circle"></i> 투자 유의사항 및 법적 면책 고지 (Disclaimer)
                        </div>
                        <p class="insight-disclaimer-text">
                            본 기업 분석 및 투자 인사이트는 금융감독원 전자공시시스템(DART), 한국IR협의회, 한국거래소(KRX) 공시 등 신뢰할 수 있는 공개 자료를 바탕으로 작성되었으나, 데이터의 완전성과 정확성을 100% 보장할 수는 없습니다.<br>
                            본 칼럼은 <strong>정보 제공 및 기술적 연구 목적으로만 제공</strong>되며, 특정 증권 또는 금융투자상품의 매수·매도를 추천하거나 투자 수익을 보장하지 않습니다. 모든 매매 판단과 그에 따른 투자 결과의 법적 책임은 <strong>투자자 본인</strong>에게 귀속됩니다.
                        </p>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
        mountArticleToc(tr, '#insight-spa-toc-slot', 'insight-spa');
        mountArticleReadingStudio(tr, post, window.allInsights, renderSingleInsight);

        // 링크 복사 이벤트 바인딩
        const copyBtn = document.getElementById('copy-insight-link-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const currentUrl = window.location.href;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(currentUrl).then(() => {
                        showToast('칼럼 고유 링크가 클립보드에 복사되었습니다.');
                    }).catch(() => {
                        showToast('링크 복사에 실패했습니다.');
                    });
                } else {
                    showToast('링크 복사 기능이 지원되지 않는 브라우저입니다.');
                }
            });
        }

        // 관리자 전용 수정/삭제 버튼 이벤트 바인딩
        const singleEditBtn = document.getElementById('single-admin-edit-btn');
        if (singleEditBtn) {
            singleEditBtn.addEventListener('click', () => {
                if (window.openEditorModal) {
                    window.openEditorModal(post);
                }
            });
        }
        const singleDeleteBtn = document.getElementById('single-admin-delete-btn');
        if (singleDeleteBtn) {
            singleDeleteBtn.addEventListener('click', () => {
                if (window.deleteInsightPost) {
                    window.deleteInsightPost(post.id);
                }
            });
        }

        // Add back button
        const footerTr = document.createElement('tr');
        footerTr.innerHTML = `
            <td colspan="10" class="center" style="padding: 24px 10px 40px;">
                <button id="back-to-insights" style="padding: 10px 22px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s ease;">
                    <i class="ph ph-arrow-left"></i> 목록으로 돌아가기
                </button>
            </td>
        `;
        tbody.appendChild(footerTr);

        document.getElementById('back-to-insights').addEventListener('click', () => {
            const currentTableEl = document.getElementById('theme-table');
            if (currentTableEl) {
                currentTableEl.classList.remove('single-insight-table');
                const tc = currentTableEl.closest('.table-container');
                if (tc) tc.classList.remove('is-article-view');
            }

            headerTitle.textContent = "이것저것";
            themeBadge.textContent = "칼럼";
            updateUrlState({ view: 'insights', id: null });
            setPageSeo("이것저것", "다자바타 이것저것 시장 분석 칼럼");

            scrollToTopInstantly();
            renderTable(window.allInsights, 'insights');
        });

        // 🌟 칼럼 상세 진입 시 읽기 이력 복원 또는 상단 초기화
        applyArticleInitialScroll(post.id);
    }

    // =========================================================================
    // [기업 개요 및 차트 분석 단독 상세 뷰] renderSingleCompany (자체 CMS 전용)
    // =========================================================================
    function renderSingleCompany(post, updateHistory = true) {
        if (!post) return;
        currentMode = 'company';
        if (typeof window.updateAdminUI === 'function') window.updateAdminUI();
        
        headerTitle.textContent = post.title;
        themeBadge.textContent = "기업분석";

        const tableEl = document.getElementById('theme-table');
        if (tableEl) {
            tableEl.classList.add('single-insight-table');
            const tc = tableEl.closest('.table-container');
            if (tc) tc.classList.add('is-article-view');
        }

        const thead = document.querySelector('#theme-table thead');
        if (thead) thead.innerHTML = '';
        
        tbody.innerHTML = '';
        const tr = document.createElement('tr');
        const formattedContent = blocksToHtml(post.blocks);
        
        const summaryText = getBlocksText(post.blocks).substring(0, 140).replace(/\s+/g, ' ');
        if (updateHistory) {
            updateUrlState({ view: 'company-detail', id: post.id });
        }
        const postCanon = `https://dajavata.com/company/${encodeURIComponent(post.id)}`;
        setPageSeo(post.title, summaryText || `${post.title} - 다자바타 기업 개요 및 차트 분석`, postCanon, post);

        // Quick Scan 요약, 예상 읽기 시간, 종목코드 추출 (정적 SEO 리포트와 동일 디자인·데이터)
        const postBlocks = Array.isArray(post.blocks) ? post.blocks : [];
        let charsNoSpace = 0;
        let metricsLine = '';
        let closingLine = '';
        postBlocks.forEach((blk) => {
            if (!blk || typeof blk !== 'object') return;
            const bt = blk.type;
            const txt = String(blk.text || '').trim();
            if (txt && (bt === 'heading' || bt === 'paragraph' || bt === 'bulleted_list_item' || bt === 'numbered_list_item' || bt === 'callout' || bt === 'quote')) {
                charsNoSpace += txt.replace(/\s+/g, '').length;
            }
            if (bt === 'callout' && txt) {
                if (txt.startsWith('핵심 관전 포인트 요약:')) {
                    closingLine = txt.slice('핵심 관전 포인트 요약:'.length).trim();
                } else if (!metricsLine && (txt.includes('|') || /시가총액|PER|PBR/.test(txt))) {
                    metricsLine = txt;
                }
            }
        });
        const readMin = Math.max(1, Math.round(charsNoSpace / 550));
        const quickSummaryText = closingLine || summaryText;
        const quickScanHtml = (metricsLine || quickSummaryText) ? `
            <section class="company-quick-scan" aria-label="리포트 핵심 요약">
                <div class="company-quick-scan-title">📌 리포트 핵심 요약 (Quick Scan)</div>
                ${metricsLine ? `<div class="company-quick-scan-metrics">${escapeHtml(metricsLine)}</div>` : ''}
                ${quickSummaryText ? `<p class="company-quick-scan-text">${escapeHtml(quickSummaryText)}</p>` : ''}
            </section>
        ` : '';

        const idCodeMatch = String(post.id || '').match(/_(\d[0-9A-Za-z]{5})$/);
        const titleCodeMatch = String(post.title || '').match(/\(\s*(\d[0-9A-Za-z]{5})\s*\)/);
        const tickerCode = (idCodeMatch ? idCodeMatch[1] : (titleCodeMatch ? titleCodeMatch[1] : '')).toUpperCase();
        const nameMatch = tickerCode ? String(post.title || '').match(new RegExp(`([가-힣A-Za-z0-9·&]+)\\s*\\(\\s*${tickerCode}\\s*\\)`)) : null;
        const tickerName = nameMatch ? nameMatch[1].trim() : '';

        const learningClusterHtml = `
            <aside class="company-toc-box company-learning-cluster" aria-label="리포트 지표 학습 가이드">
                <div class="company-toc-title">📖 이 리포트에 쓰인 차트 지표 해설 (인터랙티브 학습 가이드)</div>
                <ul class="company-toc-list">
                    <li><a href="/learning/learn_20261213_investor_accum" class="company-learn-jump" data-learn-id="learn_20261213_investor_accum">외국인·기관 매집 가격대(추정 평단가) &amp; 미국 VPVR 원리</a></li>
                    <li><a href="/learning/learn_20261210_ict_smc" class="company-learn-jump" data-learn-id="learn_20261210_ict_smc">ICT·SMC 스마트머니 8대 구조(OB·FVG·IFVG·BPR) 해석법</a></li>
                    <li><a href="/learning/learn_20261210_ma_volume" class="company-learn-jump" data-learn-id="learn_20261210_ma_volume">이동평균선(5·20·60·120·240일) 배열과 거래량 추세 읽기</a></li>
                    <li><a href="/learning/learn_20261210_bb_rsi" class="company-learn-jump" data-learn-id="learn_20261210_bb_rsi">볼린저밴드(%B·밴드폭)와 Wilder RSI(14) 모멘텀 해석법</a></li>
                </ul>
            </aside>
        `;

        tr.innerHTML = `
            <td colspan="10" style="padding: 24px 20px;">
                <div class="insight-article-container">
                    <div class="insight-meta-bar">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <i class="ph ph-calendar"></i>
                            <span>작성일: ${escapeHtml(post.date || '-')} · 작성: DAJAVATA 리서치 · 읽기 약 ${readMin}분</span>
                            <span style="background:rgba(59,130,246,0.15); color:#60a5fa; padding:2px 8px; border-radius:4px; font-size:11px; font-weight:700; margin-left:4px;">기업분석</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            ${tickerCode ? `
                                <button id="company-open-scanner-btn" type="button" class="company-scanner-btn">
                                    실시간 AI 차트 분석 →
                                </button>
                            ` : ''}
                            <button id="copy-company-link-btn" style="background:rgba(255,255,255,0.06); border:1px solid var(--border); color:var(--text-main); padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                <i class="ph ph-share-network"></i> 링크 복사
                            </button>
                            ${window.isDajavataAdmin ? `
                                <button id="single-admin-edit-company-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(59,130,246,0.18); border:1px solid #3b82f6; color:#93c5fd; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-pencil-simple"></i> 수정
                                </button>
                                <button id="single-admin-delete-company-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(239,68,68,0.18); border:1px solid #ef4444; color:#fca5a5; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-trash"></i> 삭제
                                </button>
                            ` : ''}
                        </div>
                    </div>

                    ${quickScanHtml}
                    <div id="company-spa-toc-slot"></div>

                    <div class="insight-body-content">
                        ${formattedContent}
                    </div>

                    ${learningClusterHtml}

                    <!-- 법적 면책 고지 카드 -->
                    <div class="insight-disclaimer-card">
                        <div class="insight-disclaimer-header">
                            <i class="ph-bold ph-warning-circle"></i> 투자 유의사항 및 법적 면책 고지 (Disclaimer)
                        </div>
                        <p class="insight-disclaimer-text">
                            본 기업 분석 및 투자 인사이트는 금융감독원 전자공시시스템(DART), 한국IR협의회, 한국거래소(KRX) 공시 등 신뢰할 수 있는 공개 자료를 바탕으로 작성되었으나, 데이터의 완전성과 정확성을 100% 보장할 수는 없습니다.<br>
                            본 자료는 <strong>정보 제공 및 기술적 연구 목적으로만 제공</strong>되며, 특정 증권의 매수·매도를 추천하거나 투자 수익을 보장하지 않습니다. 모든 매매 판단의 법적 책임은 <strong>투자자 본인</strong>에게 귀속됩니다.
                        </p>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
        mountArticleReadingStudio(tr, post, window.allCompanyPosts, renderSingleCompany);

        // 목차 (바로가기) 동적 생성 및 부드러운 섹션 이동
        const tocSlot = tr.querySelector('#company-spa-toc-slot');
        const bodyH2s = Array.from(tr.querySelectorAll('.insight-body-content h2'));
        if (tocSlot && bodyH2s.length >= 3) {
            const tocNav = document.createElement('nav');
            tocNav.className = 'company-toc-box';
            tocNav.setAttribute('aria-label', '리포트 목차');
            const tocTitle = document.createElement('div');
            tocTitle.className = 'company-toc-title';
            tocTitle.textContent = '목차 (바로가기)';
            const tocUl = document.createElement('ul');
            tocUl.className = 'company-toc-list';
            bodyH2s.forEach((h2El, idx) => {
                const secId = `company-spa-sec-${idx + 1}`;
                h2El.id = secId;
                h2El.style.scrollMarginTop = '24px';
                const li = document.createElement('li');
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = (h2El.textContent || '').trim();
                btn.addEventListener('click', () => {
                    h2El.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
                li.appendChild(btn);
                tocUl.appendChild(li);
            });
            tocNav.appendChild(tocTitle);
            tocNav.appendChild(tocUl);
            tocSlot.appendChild(tocNav);
        }

        // 실시간 AI 차트 분석 원클릭 이동
        const scannerJumpBtn = tr.querySelector('#company-open-scanner-btn');
        if (scannerJumpBtn && tickerCode) {
            scannerJumpBtn.addEventListener('click', () => {
                if (typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(tickerCode, tickerName || tickerCode);
                } else {
                    window.location.href = `/?view=scanner&code=${encodeURIComponent(tickerCode)}`;
                }
            });
        }

        // 하단 4대 인터랙티브 학습 가이드 원클릭 SPA 이동
        tr.querySelectorAll('.company-learn-jump').forEach((linkEl) => {
            linkEl.addEventListener('click', async (ev) => {
                const learnId = linkEl.getAttribute('data-learn-id');
                if (!learnId) return;
                ev.preventDefault();
                try {
                    if (!Array.isArray(window.allLearningPosts) || window.allLearningPosts.length === 0) {
                        if (typeof loadLearningPosts === 'function') {
                            await loadLearningPosts();
                        }
                    }
                    const foundLearn = (window.allLearningPosts || []).find((p) => p && p.id === learnId);
                    if (foundLearn) {
                        document.querySelectorAll('.menu-section li').forEach((el) => el.classList.remove('active'));
                        const learnLi = document.querySelector('.menu-section li[data-action="learning"]');
                        if (learnLi) learnLi.classList.add('active');
                        renderSingleLearning(foundLearn, true);
                        return;
                    }
                } catch (e) {}
                window.location.href = `/?view=learning-detail&id=${encodeURIComponent(learnId)}`;
            });
        });

        // 링크 복사
        const copyBtn = document.getElementById('copy-company-link-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const currentUrl = window.location.href;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(currentUrl).then(() => {
                        showToast('기업 분석 링크가 클립보드에 복사되었습니다.');
                    }).catch(() => {
                        showToast('링크 복사에 실패했습니다.');
                    });
                }
            });
        }

        // 수정/삭제 버튼 바인딩
        const singleEditBtn = document.getElementById('single-admin-edit-company-btn');
        if (singleEditBtn) {
            singleEditBtn.addEventListener('click', () => {
                if (window.openEditorModal) {
                    window.openEditorModal(post, 'company');
                }
            });
        }
        const singleDeleteBtn = document.getElementById('single-admin-delete-company-btn');
        if (singleDeleteBtn) {
            singleDeleteBtn.addEventListener('click', () => {
                if (window.deleteCompanyPost) {
                    window.deleteCompanyPost(post.id);
                }
            });
        }

        // 목록으로 돌아가기
        const footerTr = document.createElement('tr');
        footerTr.innerHTML = `
            <td colspan="10" class="center" style="padding: 24px 10px 40px;">
                <button id="back-to-company" style="padding: 10px 22px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s ease;">
                    <i class="ph ph-arrow-left"></i> 기업개요 및 차트분석 목록으로 돌아가기
                </button>
            </td>
        `;
        tbody.appendChild(footerTr);

        document.getElementById('back-to-company').addEventListener('click', () => {
            const currentTableEl = document.getElementById('theme-table');
            if (currentTableEl) {
                currentTableEl.classList.remove('single-insight-table');
                const tc = currentTableEl.closest('.table-container');
                if (tc) tc.classList.remove('is-article-view');
            }

            headerTitle.textContent = "기업개요 및 차트분석";
            themeBadge.textContent = "기업분석";
            updateUrlState({ view: 'company', id: null });
            setPageSeo("기업개요 및 차트분석", "다자바타 기업 개요 및 차트 분석 자료실");

            scrollToTopInstantly();
            renderTable(window.allCompanyPosts, 'company');
        });

        // 🌟 읽기 이력 복원 또는 스크롤 상단 즉각 리셋
        applyArticleInitialScroll(post.id);
    }

    // =========================================================================
    // [학습 자료 단독 상세 뷰] renderSingleLearning (노션 분리 & 자체 작성 글 전용)
    // =========================================================================
    function renderSingleLearning(post, updateHistory = true) {
        if (!post) return;
        currentMode = 'learning';
        if (typeof window.updateAdminUI === 'function') window.updateAdminUI();
        
        headerTitle.textContent = post.title;
        themeBadge.textContent = "학습 자료";

        const tableEl = document.getElementById('theme-table');
        if (tableEl) {
            tableEl.classList.add('single-insight-table');
            const tc = tableEl.closest('.table-container');
            if (tc) tc.classList.add('is-article-view');
        }

        const thead = document.querySelector('#theme-table thead');
        if (thead) thead.innerHTML = '';
        
        tbody.innerHTML = '';
        const tr = document.createElement('tr');
        const formattedContent = blocksToHtml(post.blocks);
        
        // SEO 메타태그, JSON-LD Article 및 정적 canonical 연동
        const summaryText = getBlocksText(post.blocks).substring(0, 140).replace(/\s+/g, ' ');
        if (updateHistory) {
            updateUrlState({ view: 'learning-detail', id: post.id });
        }
        const learnCanon = `https://dajavata.com/learning/${encodeURIComponent(post.id)}`;
        setPageSeo(post.title, summaryText || `${post.title} - 다자바타 학습 자료`, learnCanon, post);

        // 인터랙티브 3D 아이소메트릭 도해 동일 출처 격리 임베드 (기존 SPA CSS/JS와 완전 분리)
        const ANATOMY_LEARNING_EMBEDS = {
            'learn_20261210_ict_smc': '/learning/embed_ict_smc?v=2',
            'learn_20261213_investor_accum': '/learning/embed_investor_accum?v=2'
        };
        const embedSrc = ANATOMY_LEARNING_EMBEDS[String(post.id || '')] || '';
        const anatomyEmbedHtml = embedSrc ? `
            <div class="dajavata-anatomy-embed-wrap" style="margin: 0 0 24px 0;">
                <iframe
                    class="dajavata-anatomy-frame"
                    data-anatomy-id="${escapeHtml(post.id)}"
                    src="${embedSrc}"
                    title="${escapeHtml(post.title)} 인터랙티브 3D 도해"
                    scrolling="no"
                    style="width:100%; height:700px; border:1px solid rgba(148,163,184,0.18); border-radius:12px; display:block; background:#101521; overflow:hidden;"
                ></iframe>
            </div>
        ` : '';
        if (embedSrc && !window._dajavataAnatomyMsgBound) {
            window._dajavataAnatomyMsgBound = true;
            window.addEventListener('message', (ev) => {
                if (ev.origin !== window.location.origin) return;
                const d = ev.data;
                if (!d || d.type !== 'dajavata_anatomy_height' || !d.id) return;
                const h = Math.max(360, Math.min(920, Number(d.height) || 0));
                if (!h) return;
                const fr = document.querySelector(`iframe.dajavata-anatomy-frame[data-anatomy-id="${CSS.escape(String(d.id))}"]`);
                if (fr) fr.style.height = `${h}px`;
            });
        }

        const { readMin: learnReadMin, quickScanHtml: learnQuickScanHtml } = buildArticleQuickScanHtml(post);

        tr.innerHTML = `
            <td colspan="10" style="padding: 24px 20px;">
                <div class="insight-article-container">
                    <div class="insight-meta-bar">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <i class="ph ph-calendar"></i>
                            <span>작성일: ${escapeHtml(post.date || '-')} · 읽기 약 ${learnReadMin}분</span>
                            <span style="background:rgba(59,130,246,0.15); color:#60a5fa; padding:2px 8px; border-radius:4px; font-size:11px; font-weight:700; margin-left:6px;">학습자료</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <button id="copy-learning-link-btn" style="background:rgba(255,255,255,0.06); border:1px solid var(--border); color:var(--text-main); padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                <i class="ph ph-share-network"></i> 링크 복사
                            </button>
                            ${window.isDajavataAdmin ? `
                                <button id="single-admin-edit-learning-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(59,130,246,0.18); border:1px solid #3b82f6; color:#93c5fd; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-pencil-simple"></i> 학습자료 수정
                                </button>
                                <button id="single-admin-delete-learning-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(239,68,68,0.18); border:1px solid #ef4444; color:#fca5a5; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-trash"></i> 삭제
                                </button>
                            ` : ''}
                        </div>
                    </div>

                    ${learnQuickScanHtml}
                    <div id="learning-spa-toc-slot"></div>

                    <div class="insight-body-content">
                        ${anatomyEmbedHtml}
                        ${formattedContent}
                    </div>

                    <!-- 법적 면책 고지 카드 -->
                    <div class="insight-disclaimer-card">
                        <div class="insight-disclaimer-header">
                            <i class="ph-bold ph-warning-circle"></i> 투자 유의사항 및 학습 목적 안내 (Disclaimer)
                        </div>
                        <p class="insight-disclaimer-text">
                            본 학습 자료는 투자 기법 및 차트 분석 연구, 교육 목적으로 작성되었으며 특정 금융상품의 매수·매도를 권유하지 않습니다.<br>
                            모든 투자의 최종 결정과 손익의 책임은 투자자 본인에게 귀속됩니다.
                        </p>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
        mountArticleToc(tr, '#learning-spa-toc-slot', 'learning-spa');
        mountArticleReadingStudio(tr, post, window.allLearningPosts, renderSingleLearning);

        // 링크 복사
        const copyBtn = document.getElementById('copy-learning-link-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const currentUrl = window.location.href;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(currentUrl).then(() => {
                        showToast('학습 자료 링크가 클립보드에 복사되었습니다.');
                    }).catch(() => {
                        showToast('링크 복사에 실패했습니다.');
                    });
                }
            });
        }

        // 수정/삭제 버튼 바인딩
        const singleEditBtn = document.getElementById('single-admin-edit-learning-btn');
        if (singleEditBtn) {
            singleEditBtn.addEventListener('click', () => {
                if (window.openEditorModal) {
                    window.openEditorModal(post, 'learning');
                }
            });
        }
        const singleDeleteBtn = document.getElementById('single-admin-delete-learning-btn');
        if (singleDeleteBtn) {
            singleDeleteBtn.addEventListener('click', () => {
                if (window.deleteLearningPost) {
                    window.deleteLearningPost(post.id);
                }
            });
        }

        // 목록으로 돌아가기
        const footerTr = document.createElement('tr');
        footerTr.innerHTML = `
            <td colspan="10" class="center" style="padding: 24px 10px 40px;">
                <button id="back-to-learning" style="padding: 10px 22px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s ease;">
                    <i class="ph ph-arrow-left"></i> 학습 자료 목록으로 돌아가기
                </button>
            </td>
        `;
        tbody.appendChild(footerTr);

        document.getElementById('back-to-learning').addEventListener('click', () => {
            const currentTableEl = document.getElementById('theme-table');
            if (currentTableEl) {
                currentTableEl.classList.remove('single-insight-table');
                const tc = currentTableEl.closest('.table-container');
                if (tc) tc.classList.remove('is-article-view');
            }

            headerTitle.textContent = "학습 자료";
            themeBadge.textContent = "아카데미";
            updateUrlState({ view: 'learning', id: null });
            setPageSeo("학습 자료", "다자바타 실전 주식 투자 및 차트 분석 학습 자료실");

            scrollToTopInstantly();
            renderTable(window.allLearningPosts, 'learning');
        });

        // 🌟 읽기 이력 복원 또는 스크롤 상단 즉각 리셋 (모든 스크롤러 0으로 강제 초기화)
        applyArticleInitialScroll(post.id);
    }

    // =========================================================================
    // [투자 서재 · 북리뷰 단독 상세 뷰] renderSingleBook (도서 정보 카드 + Quick Scan + 목차)
    // =========================================================================
    function renderSingleBook(post, updateHistory = true) {
        if (!post) return;
        currentMode = 'books';
        if (typeof window.updateAdminUI === 'function') window.updateAdminUI();

        headerTitle.textContent = post.title;
        themeBadge.textContent = "투자 서재 · 북리뷰";

        const tableEl = document.getElementById('theme-table');
        if (tableEl) {
            tableEl.classList.add('single-insight-table');
            const tc = tableEl.closest('.table-container');
            if (tc) tc.classList.add('is-article-view');
        }

        const thead = document.querySelector('#theme-table thead');
        if (thead) thead.innerHTML = '';

        tbody.innerHTML = '';
        const tr = document.createElement('tr');
        const formattedContent = blocksToHtml(post.blocks);

        const bm = (post.book_meta && typeof post.book_meta === 'object') ? post.book_meta : {};
        const catKey = getBookCatKey(post);
        const catInfo = BOOK_CATEGORY_META[catKey] || BOOK_CATEGORY_META.stock;
        const starsTxt = formatBookStars(bm.rating);
        const toolMeta = bm.linkedTool && BOOK_LINKED_TOOL_META[bm.linkedTool] ? BOOK_LINKED_TOOL_META[bm.linkedTool] : null;

        const summaryText = bm.oneLiner
            || (post.quick_scan && post.quick_scan.summary)
            || getBlocksText(post.blocks).substring(0, 140).replace(/\s+/g, ' ');
        if (updateHistory) {
            updateUrlState({ view: 'books-detail', id: post.id });
        }
        const bookCanon = `https://dajavata.com/books/${encodeURIComponent(post.id)}`;
        setPageSeo(post.title, summaryText || `${post.title} - 다자바타 투자 서재 · 북리뷰`, bookCanon, post);

        const { readMin: bookReadMin, quickScanHtml: bookQuickScanHtml } = buildArticleQuickScanHtml(post);
        const hasBookMeta = Boolean(bm.bookTitle || bm.bookAuthor || bm.oneLiner || bm.targetReader || starsTxt || toolMeta);
        const bookMetaCardHtml = hasBookMeta ? `
            <div class="book-meta-card">
                <div class="book-meta-top">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span class="book-cat-badge ${catInfo.cls}">${catInfo.icon} ${catInfo.label}</span>
                        ${bm.bookTitle ? `<span class="book-meta-title">『${escapeHtml(bm.bookTitle)}』</span>` : ''}
                        ${bm.bookAuthor ? `<span style="font-size:13px; color:var(--text-muted);">${escapeHtml(bm.bookAuthor)} 저</span>` : ''}
                    </div>
                    ${starsTxt ? `<span class="book-rating-badge">${escapeHtml(starsTxt)}</span>` : ''}
                </div>
                ${bm.oneLiner ? `<div class="book-meta-oneliner">💡 <strong>한 줄 통찰:</strong> ${escapeHtml(bm.oneLiner)}</div>` : ''}
                <div class="book-meta-foot">
                    <span>${bm.targetReader ? `🎯 추천 독자: ${escapeHtml(bm.targetReader)}` : '📚 DAJAVATA 투자 아카이브 큐레이션 서평'}</span>
                    ${toolMeta ? `<button type="button" class="book-tool-cta" id="book-detail-tool-btn" data-book-tool="${escapeHtml(bm.linkedTool)}"><i class="ph ${toolMeta.icon}"></i> ${toolMeta.label} →</button>` : ''}
                </div>
            </div>
        ` : '';

        tr.innerHTML = `
            <td colspan="10" style="padding: 24px 20px;">
                <div class="insight-article-container">
                    <div class="insight-meta-bar">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <i class="ph ph-calendar"></i>
                            <span>작성일: ${escapeHtml(post.date || '-')} · 읽기 약 ${bookReadMin}분</span>
                            <span class="book-cat-badge ${catInfo.cls}" style="margin-left:6px;">${catInfo.icon} 투자 서재 · ${catInfo.label}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <button id="snap-book-card-btn" type="button" class="book-snap-btn" title="이 북리뷰의 핵심 통찰을 2x 고해상도 PNG 카드로 저장·공유">
                                📸 북리뷰 카드
                            </button>
                            <button id="copy-book-link-btn" style="background:rgba(255,255,255,0.06); border:1px solid var(--border); color:var(--text-main); padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                <i class="ph ph-share-network"></i> 링크 복사
                            </button>
                            ${window.isDajavataAdmin ? `
                                <button id="single-admin-delete-book-btn" data-id="${escapeHtml(post.id)}" style="background:rgba(239,68,68,0.18); border:1px solid #ef4444; color:#fca5a5; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:5px; transition:all 0.2s ease;">
                                    <i class="ph ph-trash"></i> 삭제
                                </button>
                            ` : ''}
                        </div>
                    </div>

                    ${bookMetaCardHtml}
                    ${(() => {
                        let pref = { status: '', rating: 0, memo: '' };
                        try {
                            const allP = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}');
                            if (allP && allP[String(post.id)]) pref = Object.assign(pref, allP[String(post.id)]);
                        } catch (e) {}
                        const catExecMap = {
                            stock: { act: 'screener', lbl: '🔎 이 책 전략으로 조건검색식 실행' },
                            economy: { act: 'market-note', lbl: '🌍 마켓 인텔리전스 거시지표 점검' },
                            realestate: { act: 'moneyflow', lbl: '💧 머니 플로우 금리·유동성 점검' },
                            mindset: { act: 'calc', lbl: '🧮 트레이더 룸 리스크 1R 계산기' }
                        };
                        const defExec = catExecMap[catKey] || catExecMap.stock;
                        const relTickers = Array.isArray(bm.relatedTickers) ? bm.relatedTickers.slice(0, 4) : [];
                        return `
                            <div id="book-reading-tracker" style="margin:12px 0 16px; padding:12px 14px; border-radius:10px; border:1px solid rgba(56,189,248,0.28); background:rgba(56,189,248,0.06); display:flex; flex-direction:column; gap:9px;">
                                <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                        <strong style="font-size:12px; color:var(--text-main);">📌 내 독서 트래커:</strong>
                                        <button type="button" class="book-pref-status-btn" data-bstatus="" style="padding:3px 9px; border-radius:999px; font-size:11.5px; font-weight:700; cursor:pointer; border:1px solid ${!pref.status ? '#38bdf8' : 'var(--border)'}; background:${!pref.status ? 'rgba(56,189,248,0.2)' : 'transparent'}; color:var(--text-main);">미독</button>
                                        <button type="button" class="book-pref-status-btn" data-bstatus="reading" style="padding:3px 9px; border-radius:999px; font-size:11.5px; font-weight:700; cursor:pointer; border:1px solid ${pref.status === 'reading' ? '#38bdf8' : 'var(--border)'}; background:${pref.status === 'reading' ? 'rgba(56,189,248,0.22)' : 'transparent'}; color:${pref.status === 'reading' ? '#38bdf8' : 'var(--text-muted)'};">📖 읽는 중</button>
                                        <button type="button" class="book-pref-status-btn" data-bstatus="done" style="padding:3px 9px; border-radius:999px; font-size:11.5px; font-weight:700; cursor:pointer; border:1px solid ${pref.status === 'done' ? '#10b981' : 'var(--border)'}; background:${pref.status === 'done' ? 'rgba(16,185,129,0.22)' : 'transparent'}; color:${pref.status === 'done' ? '#34d399' : 'var(--text-muted)'};">✅ 완독</button>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:4px;" aria-label="내 별점">
                                        <span style="font-size:11.5px; color:var(--text-muted); margin-right:2px;">내 별점:</span>
                                        ${[1, 2, 3, 4, 5].map(st => `<button type="button" class="book-pref-star-btn" data-bstar="${st}" style="border:none; background:none; cursor:pointer; font-size:15px; padding:0 2px; color:${Number(pref.rating) >= st ? '#f59e0b' : 'var(--text-muted)'};" title="${st}점">★</button>`).join('')}
                                    </div>
                                </div>
                                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                    <input type="text" id="book-pref-memo-inp" value="${escapeHtml(pref.memo || '')}" maxlength="160" placeholder="이 책에서 내 매매에 바로 적용할 1줄 원칙을 적어두세요 (브라우저 자동 저장)..." style="flex:1; min-width:200px; padding:6px 10px; border-radius:7px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); font-size:12px;">
                                    <button type="button" id="book-pref-pin-checklist" class="book-pin-btn" title="작성한 1줄 원칙을 트레이더 룸 오늘의 매매 체크리스트에 고정">📌 매매 체크리스트 고정</button>
                                    <button type="button" id="book-pref-exec-btn" class="book-exec-btn" data-bexec="${defExec.act}">${defExec.lbl} →</button>
                                    <button type="button" id="book-pref-xray-btn" class="book-xray-btn">🧬 X-Ray 백테스트</button>
                                    ${relTickers.map(tk => `<button type="button" class="book-pref-ticker-btn" data-bticker="${escapeHtml(tk)}" style="padding:5px 9px; border-radius:7px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); font-size:11.5px; font-weight:700; cursor:pointer;">📈 ${escapeHtml(tk)}</button>`).join('')}
                                </div>
                            </div>
                        `;
                    })()}
                    ${bookQuickScanHtml}
                    <div id="book-spa-toc-slot"></div>

                    <div class="insight-body-content" id="book-spa-body-content">
                        ${formattedContent}
                    </div>

                    <div class="insight-disclaimer-card book-disclaimer-card">
                        <div class="insight-disclaimer-header book-disclaimer-hdr">
                            <i class="ph-bold ph-books"></i> 투자 서재 · 북리뷰 안내 및 면책 고지
                        </div>
                        <p class="insight-disclaimer-text">
                            본 서평은 도서 학습 기록 및 투자 사고력 확장을 위한 개인 리뷰이며, 특정 종목·부동산·금융상품의 매수·매도 권유나 수익 보장이 아닙니다. 모든 투자 판단의 책임은 본인에게 있습니다.
                        </p>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
        mountArticleToc(tr, '#book-spa-toc-slot', 'book-spa');
        mountArticleReadingStudio(tr, post, window.allBookPosts, renderSingleBook);
        renderMathFormulasOnDemand(tr);

        const toolBtn = document.getElementById('book-detail-tool-btn');
        if (toolBtn) {
            toolBtn.addEventListener('click', () => openLinkedBookTool(toolBtn.getAttribute('data-book-tool')));
        }
        // [v148 U-08] 독서 트래커 (완독/읽는중 · 별점 · 1줄 메모) & 전략 실행 CTA 바인딩
        const trackerBox = document.getElementById('book-reading-tracker');
        if (trackerBox) {
            const saveBookPrefPatch = (patch) => {
                try {
                    const allP = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}');
                    const cur = (allP && allP[String(post.id)]) ? allP[String(post.id)] : { status: '', rating: 0, memo: '' };
                    allP[String(post.id)] = Object.assign(cur, patch, { updatedAt: Date.now() });
                    localStorage.setItem('dajavata_books_prefs_v1', JSON.stringify(allP));
                    return allP[String(post.id)];
                } catch (e) { return patch; }
            };
            trackerBox.querySelectorAll('.book-pref-status-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const stVal = btn.getAttribute('data-bstatus') || '';
                    saveBookPrefPatch({ status: stVal });
                    trackerBox.querySelectorAll('.book-pref-status-btn').forEach(b => {
                        const v = b.getAttribute('data-bstatus') || '';
                        const active = v === stVal;
                        b.style.borderColor = active ? (v === 'done' ? '#10b981' : '#38bdf8') : 'var(--border)';
                        b.style.background = active ? (v === 'done' ? 'rgba(16,185,129,0.22)' : 'rgba(56,189,248,0.22)') : 'transparent';
                        b.style.color = active ? (v === 'done' ? '#34d399' : '#38bdf8') : 'var(--text-muted)';
                    });
                    showToast(stVal === 'done' ? '✅ 완독으로 기록했습니다.' : (stVal === 'reading' ? '📖 읽는 중으로 기록했습니다.' : '독서 상태를 초기화했습니다.'));
                });
            });
            trackerBox.querySelectorAll('.book-pref-star-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const star = Number(btn.getAttribute('data-bstar') || 0);
                    saveBookPrefPatch({ rating: star });
                    trackerBox.querySelectorAll('.book-pref-star-btn').forEach(b => {
                        b.style.color = Number(b.getAttribute('data-bstar')) <= star ? '#f59e0b' : 'var(--text-muted)';
                    });
                    showToast(`★${star}점 개인 별점이 저장되었습니다.`);
                });
            });
            const memoInp = trackerBox.querySelector('#book-pref-memo-inp');
            if (memoInp) {
                let mT = null;
                memoInp.addEventListener('input', () => {
                    clearTimeout(mT);
                    mT = setTimeout(() => { saveBookPrefPatch({ memo: memoInp.value.trim() }); }, 350);
                });
                memoInp.addEventListener('blur', () => { saveBookPrefPatch({ memo: memoInp.value.trim() }); });
            }
            const execBtn = trackerBox.querySelector('#book-pref-exec-btn');
            if (execBtn) {
                execBtn.addEventListener('click', () => {
                    const act = execBtn.getAttribute('data-bexec');
                    if (act === 'screener' && window.DajavataPro && typeof window.DajavataPro.navigate === 'function') window.DajavataPro.navigate('custom-screener');
                    else if (act === 'market-note' && window.MarketNote) window.MarketNote.open('pulse');
                    else if (act === 'moneyflow' && window.QuantHub) window.QuantHub.navigate('quant-money-flow');
                    else if (act === 'calc' && window.TraderRoom) window.TraderRoom.navigate('trader-calc');
                    else openLinkedBookTool('scanner');
                });
            }
            const pinChkBtn = trackerBox.querySelector('#book-pref-pin-checklist');
            if (pinChkBtn) {
                pinChkBtn.addEventListener('click', () => {
                    const txt = (memoInp && memoInp.value ? memoInp.value.trim() : '') || (post.book_meta && post.book_meta.oneLiner ? String(post.book_meta.oneLiner).trim() : '');
                    if (!txt) {
                        showToast('먼저 1줄 매매 원칙을 입력해 주세요.');
                        if (memoInp) memoInp.focus();
                        return;
                    }
                    saveBookPrefPatch({ memo: txt });
                    try {
                        const dbKey = 'dajavata_trader_db_v1';
                        const db = JSON.parse(localStorage.getItem(dbKey) || '{}') || {};
                        if (!Array.isArray(db.focusList)) db.focusList = [];
                        const bTitle = (post.book_meta && post.book_meta.bookTitle) || post.title || '투자 서재';
                        const entryTxt = `[북리뷰 원칙 · ${bTitle}] ${txt}`;
                        if (!db.focusList.some(c => c && String(c.text || '').trim() === entryTxt)) {
                            db.focusList.unshift({ id: Date.now(), text: entryTxt, done: false });
                        }
                        localStorage.setItem(dbKey, JSON.stringify(db));
                        try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated', { detail: { source: 'book-checklist' } })); } catch (e) {}
                        showToast('📌 트레이더 룸 오늘의 매매 체크리스트에 고정되었습니다!');
                    } catch (e) {
                        showToast('체크리스트 저장 중 오류가 발생했습니다.');
                    }
                });
            }
            const xrayBtn = trackerBox.querySelector('#book-pref-xray-btn');
            if (xrayBtn) {
                xrayBtn.addEventListener('click', () => {
                    if (window.TraderRoom) {
                        Promise.resolve(window.TraderRoom.navigate('trader-analytics')).then(() => {
                            let tries = 20;
                            const clickXray = () => {
                                const xb = document.querySelector('#dj-analytics-tabs [data-atab="xray"]');
                                if (xb) { xb.click(); return; }
                                if (tries-- > 0) setTimeout(clickXray, 80);
                            };
                            clickXray();
                        });
                    }
                });
            }
            trackerBox.querySelectorAll('.book-pref-ticker-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tk = btn.getAttribute('data-bticker');
                    if (tk && typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(tk, tk);
                });
            });
        }
        const snapBookBtn = document.getElementById('snap-book-card-btn');
        if (snapBookBtn) {
            snapBookBtn.addEventListener('click', () => {
                if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                    window.DajavataSuite.openSnapshotModal('book', {
                        title: post.title,
                        bookTitle: bm.bookTitle || post.title,
                        bookAuthor: bm.bookAuthor || '',
                        ratingText: starsTxt || '★★★★★',
                        oneLiner: bm.oneLiner || summaryText,
                        targetReader: bm.targetReader || '주식·경제·부동산 실전 투자자',
                        catLabel: catInfo.label || '투자 서재',
                        toolLabel: toolMeta ? toolMeta.label : 'DAJAVATA AI 차트 스캐너',
                        date: post.date || ''
                    });
                }
            });
        }
        const copyBtn = document.getElementById('copy-book-link-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const currentUrl = window.location.href;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(currentUrl).then(() => {
                        showToast('북리뷰 링크가 클립보드에 복사되었습니다.');
                    }).catch(() => {
                        showToast('링크 복사에 실패했습니다.');
                    });
                }
            });
        }
        const singleDelBtn = document.getElementById('single-admin-delete-book-btn');
        if (singleDelBtn) {
            singleDelBtn.addEventListener('click', () => {
                if (window.deleteBookPost) window.deleteBookPost(post.id);
            });
        }

        const footerTr = document.createElement('tr');
        footerTr.innerHTML = `
            <td colspan="10" class="center" style="padding: 24px 10px 40px;">
                <button id="back-to-books" style="padding: 10px 22px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s ease;">
                    <i class="ph ph-arrow-left"></i> 투자 서재 · 북리뷰 목록으로 돌아가기
                </button>
            </td>
        `;
        tbody.appendChild(footerTr);
        document.getElementById('back-to-books').addEventListener('click', () => {
            const currentTableEl = document.getElementById('theme-table');
            if (currentTableEl) {
                currentTableEl.classList.remove('single-insight-table');
                const tc = currentTableEl.closest('.table-container');
                if (tc) tc.classList.remove('is-article-view');
            }
            headerTitle.textContent = "투자 서재 · 북리뷰";
            themeBadge.textContent = "투자 아카이브";
            updateUrlState({ view: 'books', id: null });
            setPageSeo("투자 서재 · 북리뷰", "다자바타 투자 아카이브 — 주식·경제·거시·부동산·투자심리 필독서 실전 북리뷰와 핵심 통찰 아카이브", "https://dajavata.com/books/");
            scrollToTopInstantly();
            renderTable(window.allBookPosts, 'books');
        });

        applyArticleInitialScroll(post.id);
    }
    const renderSingleMath = renderSingleBook;

    // 테마 상세 로드 (3단계 장애 방지 캐싱 & 글로벌 프리페치 엔진)
    let _themeDetailFallbackTimer = null;
    async function loadThemeDetails(themeName) {
        window.loadThemeDetails = loadThemeDetails;
        if (_themeDetailFallbackTimer) { clearTimeout(_themeDetailFallbackTimer); _themeDetailFallbackTimer = null; }
        const myNavSeq = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : ((window._dajavataNavSeq = (window._dajavataNavSeq || 0) + 1));
        headerTitle.textContent = themeName + " 테마주";
        themeBadge.textContent = "테마상세";
        tbody.innerHTML = '<tr><td colspan="12" class="center" style="padding: 40px; color: var(--text-muted);">해당 테마의 종목 데이터를 불러오는 중입니다...</td></tr>';

        // URL 및 SEO 갱신
        updateUrlState({ view: 'theme', name: themeName, id: null, tab: null, action: null });
        setPageSeo(`${themeName} 테마주 분석`, `${themeName} 관련 종목 실시간 수급 및 시세 지표`);

        // 0단계: 메모리 캐시 확인 (0ms 즉시 렌더링)
        if (window.themeDetailsCache && window.themeDetailsCache[themeName]) {
            renderTable(window.themeDetailsCache[themeName], 'stocks', true);
            return;
        }

        let stocks = null;

        // 1단계: 백엔드 API 시도
        // 1단계: 초고속 정적 CDN / 로컬 theme_details.json 최우선 매칭 (0~30ms 로딩)
        try {
            const store = await getThemeDetailsStore();
            if (store) {
                if (store[themeName]) {
                    stocks = store[themeName];
                } else if (store[themeName.trim()]) {
                    stocks = store[themeName.trim()];
                } else {
                    const cleanStr = s => (s || '').replace(/[\s\/\(\)\[\]\-_]/g, '').toLowerCase();
                    const normTarget = cleanStr(themeName);
                    for (const [key, val] of Object.entries(store)) {
                        if (cleanStr(key) === normTarget) {
                            stocks = val;
                            break;
                        }
                    }
                    if (!stocks) {
                        for (const [key, val] of Object.entries(store)) {
                            const normKey = cleanStr(key);
                            if (normKey.includes(normTarget) || normTarget.includes(normKey)) {
                                stocks = val;
                                break;
                            }
                        }
                    }
                }
            }
        } catch (cdnErr) {
            console.warn('CDN theme details store error:', cdnErr);
        }

        // 2단계: 정적 캐시에 없는 신규 테마인 경우에만 백엔드 API 시도 (2초 타임아웃)
        if (!stocks) {
            const candidateUrls = [
                `${API_BASE}/api/themes/detail?name=${encodeURIComponent(themeName)}`,
                `${API_URL}/${encodeURIComponent(themeName)}`
            ];
            for (const url of candidateUrls) {
                try {
                    const res = await fetchWithTimeout(url, {}, 2000);
                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.stocks && data.stocks.length > 0) {
                            stocks = data.stocks;
                            break;
                        }
                    }
                } catch (e) {}
            }
        }

        if (myNavSeq !== window._dajavataNavSeq) return;
        if (stocks && stocks.length > 0) {
            // 전체 종목(allStocks) 최신 데이터와 매핑하여 주가/등락률/지표 즉시 최신화
            if (!window.allStocks || window.allStocks.length === 0) {
                try {
                    window.allStocks = await getAllStocksPromise();
                } catch (e) {}
            }
            if (window.allStocks && window.allStocks.length > 0) {
                const stockMap = new Map();
                window.allStocks.forEach(s => {
                    if (s.code) stockMap.set(s.code, s);
                    if (s.name) stockMap.set(s.name, s);
                });
                stocks = stocks.map(item => {
                    const latest = stockMap.get(item.code) || stockMap.get(item.name);
                    // item이 이미 최신 실시간 시세(current_price > 0)를 가지고 있다면 구버전 latest로 덮어쓰지 않고 최우선 보존
                    const hasValidItemPrice = item.current_price != null && item.current_price > 0;
                    const hasValidItemDay1 = item.day1 != null;

                    if (latest) {
                        return {
                            ...latest,
                            ...item,
                            name: item.name || latest.name,
                            code: item.code || latest.code,
                            current_price: hasValidItemPrice ? item.current_price : (latest.current_price || item.current_price),
                            day1: hasValidItemDay1 ? item.day1 : (latest.day1 != null ? latest.day1 : item.day1),
                            day3: item.day3 != null ? item.day3 : latest.day3,
                            high52: latest.high52 !== undefined ? latest.high52 : item.high52,
                            low52: latest.low52 !== undefined ? latest.low52 : item.low52,
                            neglect52: latest.neglect52 !== undefined ? latest.neglect52 : item.neglect52,
                            high3y: latest.high3y !== undefined ? latest.high3y : item.high3y,
                            low3y: latest.low3y !== undefined ? latest.low3y : item.low3y,
                            neglect3y: latest.neglect3y !== undefined ? latest.neglect3y : item.neglect3y,
                            PBR: latest.PBR !== undefined ? latest.PBR : item.PBR,
                            PER: latest.PER !== undefined ? latest.PER : item.PER,
                            EPS: latest.EPS !== undefined ? latest.EPS : item.EPS,
                            marcap: latest.marcap !== undefined ? latest.marcap : item.marcap,
                            update: item.update || latest.update
                        };
                    }
                    return item;
                });
            }

            if (myNavSeq !== window._dajavataNavSeq) return;
            if (!window.themeDetailsCache) window.themeDetailsCache = {};
            window.themeDetailsCache[themeName] = stocks;
            renderTable(stocks, 'stocks', true);
        } else {
            if (myNavSeq !== window._dajavataNavSeq) return;
            console.error('Error fetching theme details for:', themeName);
            tbody.innerHTML = '<tr><td colspan="12" class="center" style="padding: 40px; color: var(--danger);">상세 데이터를 불러오는 데 실패했습니다. 잠시 후 테마 목록으로 돌아갑니다.</td></tr>';
            _themeDetailFallbackTimer = setTimeout(() => {
                _themeDetailFallbackTimer = null;
                if (myNavSeq !== window._dajavataNavSeq) return;
                headerTitle.textContent = previousState.headerTitle || "전체 테마";
                themeBadge.textContent = previousState.themeBadge || "테마";
                renderTable(previousState.dataList || window.allThemes, previousState.mode || 'themes', false);
                currentPage = previousState.page || 1;
                renderCurrentPage();
            }, 2500);
        }
    }
    window.loadThemeDetails = loadThemeDetails;

    // 네이버 실시간 호가/시세 동기화 함수
    async function syncRealtimeStockQuotes(list) {
        if (!list || list.length === 0) return;
        const codes = list.map(s => String(s && s.code || '').trim().toUpperCase()).filter(c => {
            if (!c || c.startsWith('KRW-')) return false;
            if (typeof window.dajavataIsUsStock === 'function' && window.dajavataIsUsStock(c)) return false;
            return /^[0-9][0-9A-Z]{5}$/.test(c);
        });
        if (codes.length === 0) return;

        try {
            const res = await fetch(`${API_BASE}/api/stocks/realtime?codes=${codes.join(',')}`);
            if (!res.ok) return;
            const data = await res.json();
            const realtimeMap = data.realtime || {};
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function' && Object.keys(realtimeMap).length > 0) {
                window.DajavataLiveQuotes.upsertQuotes(realtimeMap, { source: 'table-realtime', market: 'KR' });
            }

            Object.keys(realtimeMap).forEach(code => {
                const info = realtimeMap[code];
                if (!info || info.current_price == null) return;

                                // 1. 메모리 객체 갱신 (list, currentDataList, window.allStocks 모두 갱신)
                const updateItem = (item) => {
                    if (item && item.code === code) {
                        item.current_price = info.current_price;
                        if (info.day1 != null) item.day1 = info.day1;
                    }
                };
                if (Array.isArray(list)) list.forEach(updateItem);
                if (Array.isArray(currentDataList)) currentDataList.forEach(updateItem);
                if (Array.isArray(window.allStocks)) window.allStocks.forEach(updateItem);

                // 모달이 열려 있다면 모달 상단 시세도 실시간 동기화
                if (typeof window.updateModalHeroPrice === 'function') {
                    window.updateModalHeroPrice(code, info.current_price, info.day1);
                }

                // 2. 화면 행(Row) DOM 갱신
                const tr = tbody.querySelector(`tr[data-stock-code="${code}"]`);
                if (tr) {
                    const priceSpan = tr.querySelector('.cell-stock-price');
                    const day1Span = tr.querySelector('.cell-stock-day1');
                    if (priceSpan) {
                        priceSpan.textContent = new Intl.NumberFormat('ko-KR').format(info.current_price);
                    }
                    if (day1Span && info.day1 != null) {
                        const day1Class = info.day1 >= 0 ? 'pos' : 'neg';
                        const day1Sign = info.day1 > 0 ? '+' : '';
                        day1Span.className = `${day1Class} price-main cell-stock-day1`;
                        day1Span.textContent = `${day1Sign}${info.day1.toFixed(2)}%`;
                    }
                }
            });
        } catch (err) {
            // 조용히 통과 (오프라인/에러 시 기존 캐시 가격 유지)
        }
    }

    // [U-1] 통합 실시간 시세 버스 갱신 이벤트 수신 시 현재 테이블 종목 셀만 무중단 패치
    if (!window._dajavataLiveQuotesTableListenerBound) {
        window._dajavataLiveQuotesTableListenerBound = true;
        window.addEventListener('dajavata:live-quotes-updated', () => {
            if (!window.DajavataLiveQuotes || typeof window.DajavataLiveQuotes.getStockQuote !== 'function') return;
            if (Array.isArray(currentDataList) && currentDataList.length > 0) {
                currentDataList.forEach(item => {
                    if (!item || !item.code) return;
                    const q = window.DajavataLiveQuotes.getStockQuote(item.code);
                    if (q && q.price > 0) {
                        item.current_price = q.price;
                        if (q.chg !== null) item.day1 = q.chg;
                        if (q.marcap_eok) item.marcap = q.marcap_eok * 1e8;
                        item._liveLocked = true;
                        item._liveQuoteTs = q.ts;
                    }
                });
            }
            // 열려있는 브리핑 모달의 활성 종목 현재가는 테이블 행 유무와 무관하게 1회 즉시 갱신
            const modalOv = document.getElementById('stock-briefing-modal-overlay');
            if (modalOv && modalOv.classList.contains('active') && typeof window.updateModalHeroPrice === 'function') {
                const modalCodeEl = document.getElementById('sb-stock-code');
                const modalCode = modalCodeEl ? String(modalCodeEl.textContent || '').trim() : '';
                if (modalCode) {
                    const mq = window.DajavataLiveQuotes.getStockQuote(modalCode);
                    if (mq && mq.price > 0) {
                        window.updateModalHeroPrice(modalCode, mq.price, mq.chg);
                    }
                }
            }
            const tbl = document.getElementById('theme-table');
            if (!tbl) return;
            const rows = tbl.querySelectorAll('tbody tr[data-stock-code]');
            if (!rows || !rows.length) return;
            const krFmt = new Intl.NumberFormat('ko-KR');
            rows.forEach(tr => {
                const code = tr.getAttribute('data-stock-code');
                if (!code) return;
                const q = window.DajavataLiveQuotes.getStockQuote(code);
                if (!q || !(q.price > 0)) return;
                const priceSpan = tr.querySelector('.cell-stock-price');
                const day1Span = tr.querySelector('.cell-stock-day1');
                if (priceSpan) {
                    priceSpan.textContent = krFmt.format(q.price);
                }
                if (day1Span && q.chg !== null) {
                    const day1Class = q.chg >= 0 ? 'pos' : 'neg';
                    const day1Sign = q.chg > 0 ? '+' : '';
                    day1Span.className = `${day1Class} price-main cell-stock-day1`;
                    day1Span.textContent = `${day1Sign}${Number(q.chg).toFixed(2)}%`;
                }
            });
        });
    }

    function bindDefaultViewAriaSync() {
        const defaultView = document.getElementById('default-view-container');
        if (!defaultView) return;
        const sync = () => {
            const hidden = defaultView.style.display === 'none' || getComputedStyle(defaultView).display === 'none';
            defaultView.setAttribute('aria-hidden', hidden ? 'true' : 'false');
        };
        if (!defaultView.dataset.ariaSyncBound) {
            defaultView.dataset.ariaSyncBound = '1';
            try {
                new MutationObserver(sync).observe(defaultView, { attributes: true, attributeFilter: ['style'] });
            } catch (e) {}
        }
        sync();
    }
    bindDefaultViewAriaSync();

    function showDefaultView(isHome = false) {
        document.documentElement.classList.remove('dj-deeplink-loading');
        if (typeof window._dajavataBumpNavSeq === 'function') window._dajavataBumpNavSeq();
        bindDefaultViewAriaSync();
        const defaultView = document.getElementById('default-view-container');
        const mainHomeBox = document.getElementById('main-home-dashboard');
        const tableSection = document.getElementById('default-table-section');
        const workspace = document.getElementById('trader-workspace-container');
        const scanner = document.getElementById('chart-scanner-container');
        const quantHub = document.getElementById('quant-hub-container');
        const communityHub = document.getElementById('community-hub-container');
        const proBox = document.getElementById('pro-workspace-container');
        const marketNoteBox = document.getElementById('market-note-container');
        const newsWireBox = document.getElementById('news-wire-container');
        const formulaVaultBox = document.getElementById('formula-vault-container');
        if (formulaVaultBox) formulaVaultBox.style.display = 'none';
        if (defaultView) defaultView.style.display = 'flex';
        if (isHome && typeof hideArticleProgressBar === 'function') hideArticleProgressBar();
        if (mainHomeBox) mainHomeBox.style.display = isHome ? 'flex' : 'none';
        if (tableSection) tableSection.style.display = isHome ? 'none' : 'block';
        if (workspace) workspace.style.display = 'none';
        if (window.ChartScanner && window.ChartScanner.__loaded && typeof window.ChartScanner.hide === 'function') {
            window.ChartScanner.hide();
        } else if (scanner) {
            scanner.style.display = 'none';
        }
        if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
        else if (quantHub) quantHub.style.display = 'none';
        if (communityHub) communityHub.style.display = 'none';
        if (proBox) proBox.style.display = 'none';
        if (marketNoteBox) marketNoteBox.style.display = 'none';
        if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
        else if (newsWireBox) newsWireBox.style.display = 'none';
    }

    function showMainHomeView(pushHistory = true) {
        currentMode = 'home';
        if (typeof hideArticleProgressBar === 'function') hideArticleProgressBar();
        showDefaultView(true);
        document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
        const homeLi = document.querySelector('#home-menu-list li[data-action="main-home"]');
        if (homeLi) homeLi.classList.add('active');
        if (headerTitle) headerTitle.textContent = "다자바타 마켓 커맨드 센터";
        if (themeBadge) themeBadge.textContent = "MAIN HOME";
        if (pushHistory) {
            updateUrlState({ view: null, id: null, name: null, tab: null, action: null, code: null, market: null, page: null });
        } else {
            // 메인 홈인데 URL에 잔여 ?code= 파라미터만 남아있는 경우 주소창 깔끔히 정리
            try {
                const sp = new URLSearchParams(window.location.search);
                if (!sp.get('view') && (sp.get('code') || sp.get('market') || sp.get('page'))) {
                    updateUrlState({ view: null, id: null, name: null, tab: null, action: null, code: null, market: null, page: null }, true);
                }
            } catch (e) {}
        }
        setPageSeo();
        if (window.updateAdminUI) window.updateAdminUI();
        if (window.MainHome && typeof window.MainHome.render === 'function') {
            window.MainHome.render();
        }
    }

    // 메인 홈 메뉴 및 전업 트레이더 증시노트 · 좌측 상단 브랜드 로고 클릭 이벤트
    const homeMenus = document.querySelectorAll('#home-menu-list li');
    homeMenus.forEach(menu => {
        menu.addEventListener('click', (e) => {
            e.preventDefault();
            const act = menu.getAttribute('data-action');
            if (act === 'market-note') {
                window._dajavataUserNavigated = true;
                currentMode = 'market-note';
                if (window.updateAdminUI) window.updateAdminUI();
                setPageSeo('마켓 인텔리전스 (PULSE)', '장전 반도체 상관, 한·미 공포탐욕·20일 ADR, 관세청 10대 수출 모멘텀, SEIBro 의무보유 해제, 공모주 청약, 5년 시장 밸류에이션');
                if (window.MarketNote) window.MarketNote.open(undefined, true);
                const sidebar = document.querySelector('.sidebar');
                if (sidebar) sidebar.classList.remove('open', 'mobile-open');
                const sbOv = document.getElementById('sidebar-overlay');
                if (sbOv) sbOv.classList.remove('visible');
                return;
            }
            if (act === 'news-wire') {
                window._dajavataUserNavigated = true;
                currentMode = 'news-wire';
                if (window.updateAdminUI) window.updateAdminUI();
                setPageSeo('실시간 속보 · 공시 와이어 (LIVE)', '국내 실시간 주식 속보·특징주·DART 전자공시와 미국 외신 한글번역·SEC EDGAR(8-K/Form 4) 공시 통합 피드');
                if (window.NewsWire) window.NewsWire.open(undefined, true);
                const sidebar = document.querySelector('.sidebar');
                if (sidebar) sidebar.classList.remove('open', 'mobile-open');
                const sbOv = document.getElementById('sidebar-overlay');
                if (sbOv) sbOv.classList.remove('visible');
                return;
            }
            showMainHomeView(true);
        });
    });
    const brandLogoEl = document.getElementById('dajavata-brand-logo');
    if (brandLogoEl && brandLogoEl.parentElement) {
        brandLogoEl.parentElement.addEventListener('click', (e) => {
            e.preventDefault();
            showMainHomeView(true);
        });
    }

    // MainHome에서 기존 테마/칼럼 기능과 100% 호환 연동하기 위한 브리지
    window.DajavataApp = {
        openTheme(themeName) {
            showDefaultView(false);
            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            const allLi = document.querySelector('#theme-menu-list li[data-action="all"]');
            if (allLi) allLi.classList.add('active');
            loadThemeDetails(themeName);
        },
        openThemeMenu(action) {
            const li = document.querySelector(`#theme-menu-list li[data-action="${action || 'all'}"]`);
            if (li) li.click();
        },
        async getAllPosts() {
            const [company, learning, insights, books] = await Promise.all([
                loadCompanyPosts(),
                loadLearningPosts(),
                loadInsights(),
                loadBookPosts()
            ]);
            return { company, learning, insights, books, math: books };
        },
        async openArticle(cat, id) {
            showDefaultView(false);
            if (cat === 'company') {
                currentMode = 'company';
                const posts = await loadCompanyPosts();
                const post = (posts || []).find(p => String(p.id) === String(id));
                if (post) renderSingleCompany(post);
            } else if (cat === 'learning') {
                currentMode = 'learning';
                const posts = await loadLearningPosts();
                const post = (posts || []).find(p => String(p.id) === String(id));
                if (post) renderSingleLearning(post);
            } else if (cat === 'books' || cat === 'math') {
                currentMode = 'books';
                const posts = await loadBookPosts();
                const post = (posts || []).find(p => String(p.id) === String(id));
                if (post) renderSingleBook(post);
            } else {
                currentMode = 'insights';
                const posts = await loadInsights();
                const post = (posts || []).find(p => String(p.id) === String(id));
                if (post) renderSingleInsight(post);
            }
        }
    };

    // 테마 메뉴 클릭 이벤트
    const themeMenus = document.querySelectorAll('#theme-menu-list li');
    themeMenus.forEach(menu => {
        menu.addEventListener('click', (e) => {
            e.preventDefault();
            showDefaultView();
            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            menu.classList.add('active');

            const action = menu.getAttribute('data-action');
            headerTitle.textContent = menu.textContent.trim();
            themeBadge.textContent = "테마";
            if (previousState) {
                previousState.headerTitle = headerTitle.textContent;
                previousState.themeBadge = themeBadge.textContent;
                previousState.themeAction = action || 'all';
            }

            // URL 및 SEO 갱신 (전체 테마도 메인 홈과 구분되는 전용 URL 부여)
            updateUrlState({ view: 'themes', action: action || 'all', id: null, name: null, tab: null, market: null, page: null });
            setPageSeo();

            if (window.allThemes.length === 0) {
                tbody.innerHTML = '<tr><td colspan="12" class="center" style="padding: 40px; color: var(--text-muted);">데이터를 불러오는 중입니다...</td></tr>';
                return;
            }

            let filteredThemes = [...window.allThemes];
            const parseThemeDay1 = (t) => {
                const v = parseFloat(String(t.day1 || '0').replace(/[%+,]/g, ''));
                return isNaN(v) ? 0 : v;
            };
            if (action === 'rising') filteredThemes = filteredThemes.filter(t => parseThemeDay1(t) > 0);
            else if (action === 'falling') filteredThemes = filteredThemes.filter(t => parseThemeDay1(t) < 0);
            else if (action === 'high-return') filteredThemes.sort((a, b) => parseFloat(b.expReturn) - parseFloat(a.expReturn));
            else if (action === 'neglected') filteredThemes.sort((a, b) => parseFloat(b.neglect52) - parseFloat(a.neglect52));

            renderTable(filteredThemes, 'themes');
        });
    });

    // 조건별 종목 메뉴 클릭 이벤트
    const stockMenus = document.querySelectorAll('#stock-menu-list li');
    stockMenus.forEach(menu => {
        menu.addEventListener('click', async (e) => {
            const _actStock = menu.getAttribute('data-action');
            if (_actStock === 'custom-screener') return; // [v224 P1-01] Handled exclusively by dajavata_pro.js
            e.preventDefault();
            showDefaultView();
            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            menu.classList.add('active');

            const action = menu.getAttribute('data-action');
            headerTitle.textContent = menu.textContent.trim();
            themeBadge.textContent = "종목";
            if (previousState) {
                previousState.headerTitle = headerTitle.textContent;
                previousState.themeBadge = themeBadge.textContent;
            }

            // URL 및 SEO 갱신
            updateUrlState({ view: 'stocks', action: action, id: null, name: null, tab: null });
            setPageSeo(headerTitle.textContent, `다자바타 조건별 종목 분석 - ${headerTitle.textContent}`);

            tbody.innerHTML = '<tr><td colspan="12" class="center" style="padding: 40px; color: var(--text-muted);">전 종목 데이터를 불러오는 중입니다...</td></tr>';

            try {
                let stocks = await loadAllStocks();
                if (!stocks || stocks.length === 0) {
                    throw new Error("No stocks loaded");
                }
                updateHeaderBadge();

                let filtered = [...stocks];
                if (action === 'stock-rising') {
                    filtered = filtered.filter(s => s.day3 > 0).sort((a, b) => b.day3 - a.day3);
                } else if (action === 'stock-falling') {
                    filtered = filtered.filter(s => s.day3 < 0).sort((a, b) => a.day3 - b.day3);
                } else if (action === 'stock-low-pbr') {
                    filtered = filtered.filter(s => s.PBR > 0).sort((a, b) => a.PBR - b.PBR);
                } else if (action === 'stock-low-per') {
                    filtered = filtered.filter(s => s.PER > 0).sort((a, b) => a.PER - b.PER);
                } else if (action === 'stock-high-marcap') {
                    filtered = filtered.sort((a, b) => (b.marcap || 0) - (a.marcap || 0));
                } else if (action === 'stock-high52') {
                    filtered = filtered.filter(dajavataIsValidHigh52Candidate).sort((a, b) => (a.high52 || 0) - (b.high52 || 0));
                }
                
                renderTable(filtered, 'stocks');
            } catch (error) {
                console.error('Error fetching stock data:', error);
                tbody.innerHTML = `<tr><td colspan="12" class="center" style="padding: 40px;">
                    <div style="color: #ef4444; font-weight: 600; margin-bottom: 8px;">종목 데이터를 불러오는 데 실패했습니다.</div>
                    <button type="button" class="dj-stock-retry-reload" style="background: var(--primary, #3b82f6); color: #fff; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 13px;">새로고침</button>
                </td></tr>`;
                const retryBtn = tbody.querySelector('.dj-stock-retry-reload');
                if (retryBtn) retryBtn.addEventListener('click', () => window.location.reload());
            }
        });
    });

    // 인사이트 / 기업분석 / 학습자료 메뉴 클릭 이벤트
    const insightMenus = document.querySelectorAll('#insight-menu-list li');
    insightMenus.forEach(menu => {
        menu.addEventListener('click', async (e) => {
            e.preventDefault();
            showDefaultView();
            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            menu.classList.add('active');

            const action = menu.getAttribute('data-action');
            currentMode = action; // 🌟 클릭 즉시 currentMode를 'company' | 'learning' | 'insights'로 확정!

            if (action === 'company') {
                // === 기업개요 및 차트분석 (자체 CMS & 3-디렉터리 동기화) ===
                headerTitle.textContent = "기업개요 및 차트분석";
                themeBadge.textContent = "기업분석";
                if (previousState) {
                    previousState.mode = 'company';
                    previousState.headerTitle = headerTitle.textContent;
                    previousState.themeBadge = themeBadge.textContent;
                }

                updateUrlState({ view: 'company', id: null, name: null, tab: null, action: null });
                setPageSeo("기업개요 및 차트분석", "다자바타 기업 개요 및 차트 분석 자료실", "https://dajavata.com/company/");
                if (window.updateAdminUI) window.updateAdminUI();

                const thead = document.querySelector('#theme-table thead');
                thead.innerHTML = `
                    <tr>
                        <th style="width: 15%">작성일</th>
                        <th style="width: 85%">기업 개요 및 차트 분석</th>
                    </tr>
                `;

                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">기업 개요 데이터를 불러오는 중입니다...</td></tr>';

                const posts = await loadCompanyPosts();

                if (!posts || posts.length === 0) {
                    const msg = window.isDajavataAdmin
                        ? '등록된 기업 개요 글이 없습니다. 상단 [기업분석 글 작성]을 눌러 첫 기업 분석 글을 작성해보세요!'
                        : '새로운 기업개요 및 차트분석 리포트를 준비 중입니다.';
                    tbody.innerHTML = `<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">${msg}</td></tr>`;
                    return;
                }
                renderTable(posts, 'company');
                return;
            }

            if (action === 'learning') {
                // === 학습 자료 (노션 분리 & 자체 작성 글 전용) ===
                headerTitle.textContent = "학습 자료";
                themeBadge.textContent = "아카데미";
                if (previousState) {
                    previousState.mode = 'learning';
                    previousState.headerTitle = headerTitle.textContent;
                    previousState.themeBadge = themeBadge.textContent;
                }

                updateUrlState({ view: 'learning', id: null, name: null, tab: null, action: null });
                setPageSeo("학습 자료", "다자바타 실전 주식 투자 및 차트 분석 학습 자료실", "https://dajavata.com/learning/");
                if (window.updateAdminUI) window.updateAdminUI();

                const thead = document.querySelector('#theme-table thead');
                thead.innerHTML = `
                    <tr>
                        <th style="width: 15%">작성일</th>
                        <th style="width: 85%">학습 자료 및 실전 분석</th>
                    </tr>
                `;

                tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">학습 자료를 불러오는 중입니다...</td></tr>';

                const posts = await loadLearningPosts();

                if (!posts || posts.length === 0) {
                    const msg = window.isDajavataAdmin
                        ? '등록된 학습 자료가 없습니다. 상단 [학습 자료 작성]을 눌러 첫 학습 자료를 등록해보세요!'
                        : '차트 및 재무 분석 학습 자료를 업데이트 중입니다. <a href="/company/" style="color:#60a5fa; text-decoration:underline; margin-left:6px;">최신 기업분석 리포트 보기 →</a>';
                    tbody.innerHTML = `<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">${msg}</td></tr>`;
                    return;
                }
                renderTable(posts, 'learning');
                return;
            }

            // === 이것저것 (기존 노션 연동 칼럼) ===
            headerTitle.textContent = "이것저것";
            themeBadge.textContent = "칼럼";
            if (previousState) {
                previousState.mode = 'insights';
                previousState.headerTitle = headerTitle.textContent;
                previousState.themeBadge = themeBadge.textContent;
            }

            // URL 및 SEO 갱신
            updateUrlState({ view: 'insights', id: null, name: null, tab: null, action: null });
            setPageSeo("이것저것", "다자바타 이것저것 시장 분석 칼럼");
            if (window.updateAdminUI) window.updateAdminUI();

            const thead = document.querySelector('#theme-table thead');
            thead.innerHTML = `
                <tr>
                    <th style="width: 15%">작성일</th>
                    <th style="width: 85%">이것저것 칼럼</th>
                </tr>
            `;

            tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">칼럼 데이터를 불러오는 중입니다...</td></tr>';

            const insights = await loadInsights();

            if (!insights || insights.length === 0) {
                const adminNote = window.isDajavataAdmin
                    ? '<div style="margin-bottom:16px; color:#60a5fa; font-weight:700;">관리자 안내: 상단 [새 칼럼 작성] 또는 로컬 글 발행 스튜디오에서 새 글을 등록할 수 있습니다.</div>'
                    : '';
                tbody.innerHTML = `<tr><td colspan="10" style="padding: 36px 20px;">
                    <div style="max-width:680px; margin:0 auto; text-align:center; background:rgba(148,163,184,0.06); border:1px solid var(--border); border-radius:14px; padding:28px 22px;">
                        ${adminNote}
                        <div style="font-size:16px; font-weight:800; color:var(--text-main); margin-bottom:8px;">시장 인사이트 칼럼을 순차적으로 준비하고 있습니다</div>
                        <p style="font-size:13.5px; color:var(--text-muted); margin:0 0 20px; line-height:1.65;">새 인사이트 글이 게시되기 전, 다자바타의 최신 기업분석 리포트와 인터랙티브 차트 학습 가이드를 먼저 살펴보세요.</p>
                        <div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:center;">
                            <a href="/company/" style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:linear-gradient(135deg,#2563eb,#1d4ed8); color:#fff; font-weight:700; font-size:13px; text-decoration:none;">📊 기업개요 및 차트분석 보기 →</a>
                            <a href="/learning/" style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:rgba(16,185,129,0.14); border:1px solid rgba(16,185,129,0.35); color:#10b981; font-weight:700; font-size:13px; text-decoration:none;">📘 3D 도해 학습 자료 보기 →</a>
                            <a href="/?view=market-note" rel="nofollow" style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.35); color:#38bdf8; font-weight:700; font-size:13px; text-decoration:none;">⚡ 마켓 인텔리전스 (PULSE) →</a>
                        </div>
                    </div>
                </td></tr>`;
                return;
            }
            renderTable(insights, 'insights');
        });
    });

    // 투자 아카이브 (투자 서재 · 북리뷰) 메뉴 클릭 이벤트
    const booksMenus = document.querySelectorAll('#books-menu-list li, #math-menu-list li');
    booksMenus.forEach(menu => {
        menu.addEventListener('click', async (e) => {
            e.preventDefault();
            currentMode = 'books';
            window._activeBookCategory = 'all';
            showDefaultView();
            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            menu.classList.add('active');

            headerTitle.textContent = "투자 서재 · 북리뷰";
            themeBadge.textContent = "투자 아카이브";
            if (previousState) {
                previousState.mode = 'books';
                previousState.headerTitle = headerTitle.textContent;
                previousState.themeBadge = themeBadge.textContent;
            }
            updateUrlState({ view: 'books', id: null, name: null, tab: null, action: null, cat: null });
            setPageSeo("투자 서재 · 북리뷰", "다자바타 투자 아카이브 — 주식·경제·거시·부동산·투자심리 필독서 실전 북리뷰와 핵심 통찰 아카이브", "https://dajavata.com/books/");
            if (window.updateAdminUI) window.updateAdminUI();

            tbody.innerHTML = '<tr><td colspan="10" class="center" style="padding: 40px; color: var(--text-muted);">투자 서재 · 북리뷰를 불러오는 중입니다...</td></tr>';
            const posts = await loadBookPosts(true);
            renderTable(posts, 'books');
        });
    });

    // [v124] 커스텀 수식 저장고(?view=formula-vault) 전용 뷰 전환 및 타 뷰 진입 시 자동 숨김 가드
    (function bindFormulaVaultAutoHide() {
        const peerIds = [
            'default-view-container', 'trader-workspace-container', 'chart-scanner-container',
            'quant-hub-container', 'community-hub-container', 'pro-workspace-container',
            'market-note-container', 'news-wire-container'
        ];
        const obs = new MutationObserver(() => {
            const fv = document.getElementById('formula-vault-container');
            if (!fv || fv.style.display === 'none') return;
            for (let i = 0; i < peerIds.length; i++) {
                const el = document.getElementById(peerIds[i]);
                if (el && el.style.display && el.style.display !== 'none') {
                    fv.style.display = 'none';
                    break;
                }
            }
        });
        peerIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) obs.observe(el, { attributes: true, attributeFilter: ['style'] });
        });
    })();

    async function showFormulaVaultView(pushHistory = true) {
        window._dajavataUserNavigated = true;
        const myNavSeq = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : 0;
        currentMode = 'formula-vault';
        if (typeof hideArticleProgressBar === 'function') hideArticleProgressBar();
        if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
        if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
        if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
        [
            'default-view-container', 'trader-workspace-container', 'chart-scanner-container',
            'quant-hub-container', 'community-hub-container', 'pro-workspace-container',
            'market-note-container', 'news-wire-container'
        ].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        const fvBox = document.getElementById('formula-vault-container');
        if (fvBox) fvBox.style.display = 'block';
        document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
        const fvLi = document.querySelector('#scanner-menu-list li[data-action="formula-vault"]');
        if (fvLi) fvLi.classList.add('active');
        if (pushHistory) {
            updateUrlState({ view: 'formula-vault', id: null, name: null, tab: null, action: null });
        }
        setPageSeo('보조지표 도서관', '다자바타 큐레이션 커스텀 보조지표 · 캔들색칠 · 전략 및 패턴 신호 안내 및 원클릭 차트 적용');
        if (fvBox && !window.ChartFormulaStudio) {
            fvBox.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:80px 20px; color:var(--text-muted); gap:10px;"><div style="font-size:28px;">📚</div><div style="font-size:14px; font-weight:700; color:var(--text-main);">보조지표 도서관을 불러오는 중입니다...</div><div style="font-size:12px;">큐레이션 보조지표·캔들색칠·전략 신호 목록을 준비하고 있습니다.</div></div>`;
        }
        try {
            if (!(window.ChartScanner && window.ChartScanner.__loaded) && typeof window.ensureChartScannerLoaded === 'function') {
                await window.ensureChartScannerLoaded();
            }
        } catch (err) {
            if (currentMode === 'formula-vault' && fvBox) {
                fvBox.innerHTML = `<div style="text-align:center; padding:72px 20px; color:var(--text-muted);"><div style="font-size:15px; font-weight:700; color:#f87171; margin-bottom:10px;">보조지표 도서관 스크립트를 불러오지 못했습니다.</div><button type="button" id="fv-retry-load-btn" style="padding:8px 16px; border-radius:8px; background:#3b82f6; color:#fff; border:none; font-weight:700; cursor:pointer;">다시 시도</button></div>`;
                fvBox.querySelector('#fv-retry-load-btn')?.addEventListener('click', () => showFormulaVaultView(false));
            }
            return;
        }
        if (currentMode !== 'formula-vault' || (myNavSeq && window._dajavataNavSeq && myNavSeq !== window._dajavataNavSeq)) return;
        if (fvBox && window.ChartFormulaStudio && typeof window.ChartFormulaStudio.renderVaultPage === 'function') {
            window.ChartFormulaStudio.renderVaultPage(fvBox);
        }
        const sidebar = document.querySelector('.sidebar');
        if (sidebar) sidebar.classList.remove('open', 'mobile-open');
        const sbOv = document.getElementById('sidebar-overlay');
        if (sbOv) sbOv.classList.remove('visible');
    }

    // AI 차트 스캐너 & 수식 저장고 메뉴 클릭 이벤트
    const scannerMenus = document.querySelectorAll('#scanner-menu-list li');
    scannerMenus.forEach(menu => {
        menu.addEventListener('click', async (e) => {
            e.preventDefault();
            const act = menu.getAttribute('data-action');
            if (act === 'formula-vault') {
                await showFormulaVaultView(true);
                return;
            }
            const myNavSeq = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : 0;
            currentMode = 'scanner';
            if (window.updateAdminUI) window.updateAdminUI();
            updateUrlState({ view: 'scanner', id: null, name: null, tab: null, action: null });
            setPageSeo("AI 차트 스캐너", "다자바타 AI 실시간 차트 분석 및 시그널 랩");
            try {
                if (!(window.ChartScanner && window.ChartScanner.__loaded) && typeof window.ensureChartScannerLoaded === 'function') {
                    await window.ensureChartScannerLoaded();
                }
            } catch (err) {
                if (typeof showToast === 'function') showToast('⚠️ AI 차트 스캐너 모듈 로드에 실패했습니다. 네트워크 확인 후 다시 클릭해 주세요.');
                return;
            }
            if (currentMode !== 'scanner' || (myNavSeq && window._dajavataNavSeq && myNavSeq !== window._dajavataNavSeq)) return;
            if (window.ChartScanner) {
                window.ChartScanner.show();
            }
        });
    });

    // 글로벌 퀀트 & 마켓 인텔리전스 메뉴 클릭 이벤트
    const quantMenus = document.querySelectorAll('#quant-menu-list li');
    quantMenus.forEach(menu => {
        menu.addEventListener('click', (e) => {
            e.preventDefault();
            currentMode = 'quant';
            if (window.updateAdminUI) window.updateAdminUI();
            const action = menu.getAttribute('data-action');
            const mkt = (window.QuantHub && window.QuantHub.market) ? window.QuantHub.market : 'KR';
            updateUrlState({ view: 'quant', tab: action, market: mkt, id: null, name: null, action: null });
            setPageSeo(menu.textContent.trim(), "다자바타 국내주식(KRX) & 미국주식(US) 통합 퀀트 인텔리전스 허브");
            if (window.ChartScanner) {
                window.ChartScanner.hide();
            }
            if (window.QuantHub) {
                window.QuantHub.navigate(action, { skipUrlPush: true });
            }
        });
    });

    // PRO 나만의 조건검색식 / 실시간 워치리스트 사이드바 클릭 시 currentMode & document.title 동기화
    document.querySelectorAll('li[data-action="custom-screener"], li[data-action="pro-watchlist"]').forEach(li => {
        li.addEventListener('click', () => {
            const act = li.getAttribute('data-action');
            if (act) currentMode = act;
            if (typeof window._dajavataBumpNavSeq === 'function') window._dajavataBumpNavSeq();
            if (act === 'custom-screener') {
                setPageSeo("나만의 조건검색식", "다자바타 PRO 맞춤형 종목 조건검색식 스크리너");
            } else if (act === 'pro-watchlist') {
                setPageSeo("관심종목 워치리스트", "다자바타 PRO 실시간 관심종목 워치리스트 및 목표가·손절가 알림");
            }
        });
    });

    // 트레이더 룸 메뉴 클릭 이벤트
    const traderMenus = document.querySelectorAll('#trader-menu-list li');
    traderMenus.forEach(menu => {
        menu.addEventListener('click', (e) => {
            const action = menu.getAttribute('data-action');
            if (action === 'pro-watchlist') return; // [v224 P1-01] Handled exclusively by dajavata_pro.js
            e.preventDefault();
            currentMode = 'trader';
            if (window.updateAdminUI) window.updateAdminUI();
            updateUrlState({ view: 'trader', tab: action, id: null, name: null, action: null });
            setPageSeo("트레이더 룸", "다자바타 트레이더 맞춤형 매매 시나리오 및 리스크 관리 도구");
            if (window.ChartScanner) {
                window.ChartScanner.hide();
            }
            if (window.TraderRoom) {
                window.TraderRoom.navigate(action);
            }
        });
    });

    // 알파 라운지 & 커뮤니티 메뉴 클릭 이벤트
    const communityMenus = document.querySelectorAll('#community-menu-list li');
    communityMenus.forEach(menu => {
        menu.addEventListener('click', (e) => {
            e.preventDefault();
            currentMode = 'community';
            if (window.updateAdminUI) window.updateAdminUI();
            const action = menu.getAttribute('data-action');
            updateUrlState({ view: 'community', tab: action, id: null, name: null, action: null });
            setPageSeo("다자바타 알파 라운지", "다자바타 알파 차트·시나리오 볼트 및 투자자 집단지성 커뮤니티");
            if (window.ChartScanner) {
                window.ChartScanner.hide();
            }
            if (window.CommunityHub) {
                window.CommunityHub.navigate(action, { skipUrlPush: true });
            }
        });
    });

    // =============================================================
    // [신규] 글로벌 푸터 법적 정책 모달 & 테마 전환 이벤트 핸들러
    // =============================================================
    const legalModal = document.getElementById('dajavata-legal-modal');
    const modalCloseBtn = document.getElementById('modal-close-btn');
    const footerLinkBtns = document.querySelectorAll('.footer-link-btn[data-legal]');
    const modalTabBtns = document.querySelectorAll('.modal-tab-btn');
    const modalPanes = document.querySelectorAll('.modal-tab-pane');
    const footerThemeToggle = document.getElementById('footer-theme-toggle');
    const footerThemeLabel = document.getElementById('footer-theme-label');

    let _legalPrevFocus = null;
    function openLegalModal(tabId) {
        if (!legalModal) return;
        _legalPrevFocus = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : null;
        legalModal.style.display = 'flex';
        void legalModal.offsetWidth;
        legalModal.classList.add('active');
        switchLegalTab(tabId || 'terms');
        if (modalCloseBtn && typeof modalCloseBtn.focus === 'function') {
            setTimeout(() => { try { modalCloseBtn.focus(); } catch (e) {} }, 20);
        }
    }

    function closeLegalModal() {
        if (!legalModal) return;
        legalModal.classList.remove('active');
        setTimeout(() => {
            if (!legalModal.classList.contains('active')) {
                legalModal.style.display = 'none';
                if (_legalPrevFocus && _legalPrevFocus.isConnected && typeof _legalPrevFocus.focus === 'function') {
                    try { _legalPrevFocus.focus(); } catch (e) {}
                }
                _legalPrevFocus = null;
            }
        }, 250);
    }

    function switchLegalTab(tabId) {
        modalTabBtns.forEach(btn => {
            const isAct = btn.getAttribute('data-tab') === tabId;
            btn.classList.toggle('active', isAct);
            btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });
        modalPanes.forEach(pane => {
            if (pane.id === `pane-${tabId}`) {
                pane.classList.add('active');
            } else {
                pane.classList.remove('active');
            }
        });
    }

    footerLinkBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            const tabId = btn.getAttribute('data-legal');
            if (!tabId) return;
            e.preventDefault();
            openLegalModal(tabId);
        });
    });

    if (modalCloseBtn) {
        modalCloseBtn.addEventListener('click', closeLegalModal);
    }

    if (legalModal) {
        legalModal.addEventListener('click', (e) => {
            if (e.target === legalModal) {
                closeLegalModal();
            }
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && legalModal && legalModal.classList.contains('active')) {
            closeLegalModal();
        }
    });

    modalTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            switchLegalTab(tabId);
        });
    });

    // 라이트/다크/OLED 테마 토글 (+ 모바일 브라우저 상단바 theme-color 실시간 동기화)
    function syncThemeColorMeta(isLight) {
        const meta = document.querySelector('meta[name="theme-color"]');
        const isOled = !isLight && document.body && document.body.classList.contains('oled-black-theme');
        if (meta) meta.setAttribute('content', isLight ? '#f8fafc' : (isOled ? '#000000' : '#0a0b10'));
    }
    function applySavedThemePreference() {
        const savedTheme = localStorage.getItem('dajavata_theme') || 'dark';
        const isLight = savedTheme === 'light';
        if (isLight) {
            document.documentElement.setAttribute('data-theme', 'light');
            document.body.classList.add('light-theme');
            // [v234 B08] 라이트 전환 시 OLED 클래스를 즉시 제거해 1프레임 암전/혼합 충돌 원천 차단
            document.body.classList.remove('oled-black-theme');
            syncThemeColorMeta(true);
            if (footerThemeLabel) footerThemeLabel.textContent = '다크 테마로';
            const icon = footerThemeToggle && footerThemeToggle.querySelector('i');
            if (icon) icon.className = 'ph ph-moon';
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.body.classList.remove('light-theme');
            let wantOled = false;
            try {
                if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getPrefs === 'function') {
                    wantOled = !!window.DajavataWorkspaceUX.getPrefs().oledBlack;
                } else {
                    const rawUx = JSON.parse(localStorage.getItem('dajavata_workspace_prefs_v1') || '{}');
                    wantOled = !!(rawUx && rawUx.oledBlack);
                }
            } catch (e) {}
            document.body.classList.toggle('oled-black-theme', wantOled);
            syncThemeColorMeta(false);
            if (footerThemeLabel) footerThemeLabel.textContent = '라이트 테마로';
            const icon = footerThemeToggle && footerThemeToggle.querySelector('i');
            if (icon) icon.className = 'ph ph-sun';
        }
        try { window.dispatchEvent(new CustomEvent('dajavata:theme-changed', { detail: { isLight } })); } catch (e) {}
    }
    applySavedThemePreference();
    if (footerThemeToggle) {
        footerThemeToggle.addEventListener('click', () => {
            const isLight = document.documentElement.getAttribute('data-theme') === 'light';
            try { localStorage.setItem('dajavata_theme', isLight ? 'dark' : 'light'); } catch (e) {}
            applySavedThemePreference();
        });
    }
    window.addEventListener('dajavata:vault-restored', () => {
        applySavedThemePreference();
    });
    window.addEventListener('dajavata:translate-failed', () => {
        if (typeof showToast === 'function') showToast('⚠️ 번역 스크립트 로드에 실패했습니다(광고차단기/네트워크 확인). 한국어로 유지됩니다.');
    });

    // =========================================================================
    // [v164 E-05] 로컬 성능 진단 미니 배지 (Opt-in · 100% 브라우저 내 측정 · 외부 전송 0건)
    // =========================================================================
    (function initLocalPerfDiagnostics() {
        const perfLog = window._dajavataPerfLog || (window._dajavataPerfLog = []);
        const recordViewTiming = (label, ms) => {
            try {
                perfLog.unshift({
                    at: new Date().toTimeString().slice(0, 8),
                    label: String(label || 'view'),
                    ms: Math.max(0, Number(ms || 0))
                });
                if (perfLog.length > 12) perfLog.length = 12;
            } catch (e) {}
        };
        window.DajavataPerfDiag = {
            recordViewTiming,
            getSnapshot() {
                let dclMs = null, loadMs = null;
                try {
                    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
                    if (nav) {
                        dclMs = Math.round(nav.domContentLoadedEventEnd || 0);
                        loadMs = Math.round(nav.loadEventEnd || 0);
                    }
                } catch (e) {}
                let resTotal = 0, dupUrls = 0;
                const dupSamples = [];
                try {
                    const entries = performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
                    resTotal = entries.length;
                    const counts = new Map();
                    entries.forEach(en => {
                        const rawName = String(en.name || '');
                        if (!rawName || rawName.startsWith('data:')) return;
                        const key = rawName.split('#')[0];
                        counts.set(key, (counts.get(key) || 0) + 1);
                    });
                    counts.forEach((cnt, url) => {
                        if (cnt > 1) {
                            dupUrls += (cnt - 1);
                            if (dupSamples.length < 4) dupSamples.push(`${url.replace(/^https?:\/\/[^/]+/, '')} (×${cnt})`);
                        }
                    });
                } catch (e) {}
                const domNodes = document.getElementsByTagName('*').length;
                let heapMb = null;
                try {
                    if (performance.memory && Number.isFinite(performance.memory.usedJSHeapSize)) {
                        heapMb = Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1));
                    }
                } catch (e) {}
                return { dclMs, loadMs, resTotal, dupUrls, dupSamples, domNodes, heapMb, recentViews: perfLog.slice(0, 6) };
            }
        };

        // Passive view switch observer (measures local paint time after sidebar/nav click)
        document.addEventListener('click', (ev) => {
            const navEl = ev.target && ev.target.closest ? ev.target.closest('.menu-group li[data-action], [data-view], .nav-item, .mobile-bnav-btn') : null;
            if (!navEl) return;
            const t0 = performance.now();
            const lbl = navEl.getAttribute('data-action') || navEl.getAttribute('data-view') || navEl.getAttribute('data-bnav') || (navEl.textContent || '').trim().slice(0, 18) || 'view';
            requestAnimationFrame(() => {
                requestAnimationFrame(() => recordViewTiming(lbl, performance.now() - t0));
            });
        }, true);

        const btn = document.getElementById('footer-perf-btn');
        if (!btn) return;
        let popEl = null;
        const closePop = () => {
            if (popEl) { popEl.remove(); popEl = null; }
            document.removeEventListener('keydown', onEsc);
            document.removeEventListener('click', onDocClick);
        };
        const onEsc = (e) => { if (e.key === 'Escape') closePop(); };
        const onDocClick = (e) => {
            if (popEl && !popEl.contains(e.target) && e.target !== btn && !btn.contains(e.target)) closePop();
        };
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (popEl) { closePop(); return; }
            const snap = window.DajavataPerfDiag.getSnapshot();
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            popEl = document.createElement('div');
            popEl.id = 'dj-local-perf-popover';
            popEl.setAttribute('role', 'dialog');
            popEl.setAttribute('aria-label', '로컬 성능 진단');
            const popBottom = window.innerWidth <= 768 ? 'calc(68px + env(safe-area-inset-bottom, 0px))' : '46px';
            popEl.style.cssText = `position:fixed; right:16px; bottom:${popBottom}; z-index:9650; width:min(92vw, 340px); padding:12px 14px; border-radius:12px; font-size:12px; line-height:1.5; box-shadow:0 14px 36px rgba(2,6,23,0.45); border:1px solid ${isLight ? '#cbd5e1' : 'rgba(56,189,248,0.32)'}; background:${isLight ? '#ffffff' : '#0f172a'}; color:${isLight ? '#0f172a' : '#e2e8f0'};`;
            const muted = isLight ? '#475569' : '#94a3b8';
            const accent = isLight ? '#0369a1' : '#38bdf8';
            popEl.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <strong style="font-size:13px; color:${accent};">⚡ 로컬 성능 진단 (Opt-in)</strong>
                    <button type="button" id="dj-perf-close" aria-label="닫기" style="background:none; border:none; cursor:pointer; color:${muted}; font-size:14px; padding:2px 6px;">✕</button>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px; font-family:monospace; font-size:11.5px;">
                    <div style="padding:6px 8px; border-radius:7px; background:${isLight ? '#f8fafc' : 'rgba(30,41,59,0.75)'};">DOM Ready<br><b>${snap.dclMs != null ? snap.dclMs + 'ms' : '-'}</b></div>
                    <div style="padding:6px 8px; border-radius:7px; background:${isLight ? '#f8fafc' : 'rgba(30,41,59,0.75)'};">DOM 노드<br><b>${snap.domNodes.toLocaleString()}개</b></div>
                    <div style="padding:6px 8px; border-radius:7px; background:${isLight ? '#f8fafc' : 'rgba(30,41,59,0.75)'};">요청 / 중복<br><b>${snap.resTotal} / ${snap.dupUrls}건</b></div>
                    <div style="padding:6px 8px; border-radius:7px; background:${isLight ? '#f8fafc' : 'rgba(30,41,59,0.75)'};">JS 힙 메모리<br><b>${snap.heapMb != null ? snap.heapMb + ' MB' : '미지원'}</b></div>
                </div>
                ${snap.dupSamples.length ? `<div style="font-size:11px; color:${muted}; margin-bottom:6px;">중복 감지: ${snap.dupSamples.map(s => escapeHtml(s)).join(', ')}</div>` : ''}
                ${snap.recentViews.length ? `<div style="font-size:11px; color:${muted}; margin-bottom:6px;">최근 전환: ${snap.recentViews.map(v => `${escapeHtml(v.label)}(${v.ms.toFixed(0)}ms)`).join(' · ')}</div>` : ''}
                <div style="font-size:11px; color:${muted}; border-top:1px solid ${isLight ? '#e2e8f0' : 'rgba(148,163,184,0.2)'}; padding-top:6px;">🔒 100% 브라우저 로컬 측정 · 외부 서버 전송 0건</div>
            `;
            document.body.appendChild(popEl);
            popEl.querySelector('#dj-perf-close')?.addEventListener('click', closePop);
            setTimeout(() => {
                document.addEventListener('keydown', onEsc);
                document.addEventListener('click', onDocClick);
            }, 0);
        });
    })();

    // =========================================================================
    // [다자바타 자체 관리자 웹 에디터 (CMS)] 통합 컨트롤러
    // =========================================================================
    function canvasToBlocks(canvasEl) {
        const blocks = [];

        function parseNode(node) {
            if (!node) return;

            // 1. 순수 텍스트 노드
            if (node.nodeType === Node.TEXT_NODE) {
                const t = node.textContent.trim();
                if (t.length > 0) {
                    blocks.push({ type: 'paragraph', text: t });
                }
                return;
            }

            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const el = node;
            const tag = el.tagName ? el.tagName.toLowerCase() : '';
            const txt = el.innerText ? el.innerText.trim() : '';
            const innerHtml = el.innerHTML ? el.innerHTML.trim() : '';

            // 서식(색상, 폰트, 크기, 볼드 등)이 적용되었는지 판단하여 유효한 html 보존
            const hasFormatting = /style=|color=|font-|<span|<strong|<b|<em|<i|<u|<s/i.test(innerHtml);
            const htmlToSave = (hasFormatting && innerHtml) ? innerHtml : null;

            // 2. 단일 IMG 태그
            if (tag === 'img') {
                if (el.src) {
                    let cap = el.alt || '';
                    if (cap === '[사진 설명 입력]') cap = '';
                    blocks.push({
                        type: 'image',
                        url: el.src,
                        caption: cap
                    });
                }
                return;
            }

            // 3. 단일 FIGURE 태그 (이미지 + 캡션)
            if (tag === 'figure') {
                const img = el.querySelector('img');
                const figcaption = el.querySelector('figcaption');
                if (img && img.src) {
                    let cap = figcaption ? figcaption.innerText.trim() : '';
                    if (cap === '[사진 설명 입력]') cap = '';
                    blocks.push({
                        type: 'image',
                        url: img.src,
                        caption: cap
                    });
                }
                return;
            }

            // 4. 제목 태그 (H1, H2, H3)
            if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
                const lvl = tag === 'h1' ? 1 : (tag === 'h2' ? 2 : 3);
                const b = { type: 'heading', level: lvl, text: txt };
                if (htmlToSave) b.html = htmlToSave;
                blocks.push(b);
                return;
            }

            // 5. 구분선 (HR)
            if (tag === 'hr') {
                blocks.push({ type: 'divider' });
                return;
            }

            // 6. 비순서형 리스트 (UL)
            if (tag === 'ul') {
                el.querySelectorAll('li').forEach(li => {
                    const liTxt = li.innerText.trim();
                    const liHtml = /style=|color=|font-|<span|<strong|<b|<em|<i|<u|<s/i.test(li.innerHTML) ? li.innerHTML.trim() : null;
                    if (liTxt) {
                        const b = { type: 'bulleted_list_item', text: liTxt };
                        if (liHtml) b.html = liHtml;
                        blocks.push(b);
                    }
                });
                return;
            }

            // 7. 순서형 리스트 (OL)
            if (tag === 'ol') {
                el.querySelectorAll('li').forEach(li => {
                    const liTxt = li.innerText.trim();
                    const liHtml = /style=|color=|font-|<span|<strong|<b|<em|<i|<u|<s/i.test(li.innerHTML) ? li.innerHTML.trim() : null;
                    if (liTxt) {
                        const b = { type: 'numbered_list_item', text: liTxt };
                        if (liHtml) b.html = liHtml;
                        blocks.push(b);
                    }
                });
                return;
            }

            // 8. 인용구 (BLOCKQUOTE)
            if (tag === 'blockquote') {
                const b = { type: 'quote', text: txt };
                if (htmlToSave) b.html = htmlToSave;
                blocks.push(b);
                return;
            }

            // 9. 콜아웃 박스
            if (el.classList && el.classList.contains('editor-callout-box')) {
                const b = { type: 'callout', text: txt };
                if (htmlToSave) b.html = htmlToSave;
                blocks.push(b);
                return;
            }

            // 10. 테이블 (TABLE)
            if (tag === 'table') {
                const rows = [];
                let hasHeader = false;
                el.querySelectorAll('tr').forEach(tr => {
                    const rowCells = [];
                    tr.querySelectorAll('th, td').forEach(c => {
                        if (c.tagName.toLowerCase() === 'th') hasHeader = true;
                        rowCells.push(c.innerText.trim());
                    });
                    if (rowCells.length > 0) rows.push(rowCells);
                });
                if (rows.length > 0) {
                    blocks.push({ type: 'table', has_header: hasHeader || true, rows: rows });
                }
                return;
            }

            // 🌟 11. 복합 컨테이너 (DIV, P, SECTION 등) 내부에 이미지(IMG)나 FIGURE 또는 블록 요소가 포함된 경우!!
            // (핵심 버그 수정: 여러 장의 이미지나 이미지 뒤의 텍스트가 첫 이미지에 의해 무시되던 문제 완전 해결)
            const subImages = el.querySelectorAll('img, figure');
            const subHeaders = el.querySelectorAll('h1, h2, h3, table, ul, ol, blockquote');
            if (subImages.length > 0 || subHeaders.length > 0) {
                // 인라인 노드들을 문단 단위로 깔끔하게 묶어주고 블록 요소는 순차 분해
                let inlineBuffer = [];
                function flushInline() {
                    if (inlineBuffer.length === 0) return;
                    const tempSpan = document.createElement('span');
                    inlineBuffer.forEach(n => tempSpan.appendChild(n.cloneNode(true)));
                    const t = tempSpan.innerText ? tempSpan.innerText.trim() : '';
                    const h = tempSpan.innerHTML ? tempSpan.innerHTML.trim() : '';
                    if (t.length > 0 || (h.length > 0 && h !== '<br>')) {
                        const hasFmt = /style=|color=|font-|<span|<strong|<b|<em|<i|<u|<s/i.test(h);
                        const b = { type: 'paragraph', text: t };
                        if (hasFmt && h) b.html = h;
                        blocks.push(b);
                    }
                    inlineBuffer = [];
                }

                Array.from(el.childNodes).forEach(childNode => {
                    if (childNode.nodeType === Node.TEXT_NODE) {
                        inlineBuffer.push(childNode);
                    } else if (childNode.nodeType === Node.ELEMENT_NODE) {
                        const cTag = childNode.tagName.toLowerCase();
                        const isBlock = /^(h1|h2|h3|h4|h5|h6|p|div|figure|img|ul|ol|table|blockquote|hr|section|article)$/i.test(cTag);
                        if (isBlock) {
                            flushInline();
                            parseNode(childNode);
                        } else {
                            inlineBuffer.push(childNode);
                        }
                    }
                });
                flushInline();
                return;
            }

            // 12. 순수 텍스트 문단 (P, DIV, SPAN 등)
            if (txt.length > 0 || innerHtml.length > 0) {
                if (txt.length === 0 && (innerHtml === '<br>' || innerHtml === '')) {
                    return; // 빈 줄 스킵
                }
                const b = { type: 'paragraph', text: txt };
                if (htmlToSave) b.html = htmlToSave;
                blocks.push(b);
            }
        }

        const rootNodes = Array.from(canvasEl.childNodes);
        if (rootNodes.length === 0) {
            const raw = canvasEl.innerText.trim();
            const rawHtml = canvasEl.innerHTML.trim();
            if (raw.length > 0) {
                const hasFormatting = /style=|color=|font-|<span|<strong|<b|<em|<i|<u|<s/i.test(rawHtml);
                const b = { type: 'paragraph', text: raw };
                if (hasFormatting && rawHtml) b.html = rawHtml;
                blocks.push(b);
            }
            return blocks;
        }

        rootNodes.forEach(node => {
            parseNode(node);
        });

        return blocks;
    }

    // 홈페이지 공개 관리자 로그인 경로 제거됨 (콘텐츠 발행은 로컬 전용 스튜디오/API만 사용)
    function initAdminCMS() {
        try {
            sessionStorage.removeItem('dajavata_admin');
            sessionStorage.removeItem('dajavata_admin_token');
            sessionStorage.removeItem('dajavata_admin_key');
            sessionStorage.removeItem('dajavata_admin_fails');
            sessionStorage.removeItem('dajavata_admin_lockout');
        } catch (e) {}

        window.isDajavataAdmin = false;

        function hideResidualAdminElements() {
            const adminIds = [
                'admin-new-post-btn', 'admin-active-badge', 'footer-admin-btn', 'footer-admin-dot',
                'btn-admin-mode', 'btn-new-insight', 'btn-admin-logout',
                'dajavata-admin-auth-modal', 'dajavata-cms-editor-modal', 'dajavata-editor-modal'
            ];
            adminIds.forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    el.classList.remove('active');
                    el.style.display = 'none';
                }
            });
        }

        function updateAdminUI() {
            window.isDajavataAdmin = false;
            hideResidualAdminElements();
            if (window.CommunityHub && typeof window.CommunityHub.syncHeaderAuthWidget === 'function') {
                window.CommunityHub.syncHeaderAuthWidget();
            }
        }
        window.updateAdminUI = updateAdminUI;
        window.openEditorModal = function () {};
        window.deleteInsightPost = async function () {};
        window.deleteCompanyPost = async function () {};
        window.deleteLearningPost = async function () {};
        window.deleteBookPost = async function () {};
        window.deleteMathPost = window.deleteBookPost;
        updateAdminUI();
    }

    // =========================================================================
    // [방식 A] 개별 종목 실전 매수·매도 종합 브리핑 & 타점 분석 모달 엔진
    // =========================================================================
    function initStockBriefingModal() {
        if (document.getElementById('stock-briefing-modal-overlay')) return;

        const overlay = document.createElement('div');
        overlay.id = 'stock-briefing-modal-overlay';
        overlay.className = 'dajavata-modal-overlay';
        overlay.innerHTML = `
            <div class="sb-modal-card" id="sb-modal-card">
                <button type="button" class="sb-close-btn" id="sb-btn-close" title="닫기 (ESC)" aria-label="닫기">
                    <i class="ph ph-x"></i>
                </button>
                <div class="sb-modal-header">
                    <div class="sb-title-group">
                        <span class="sb-market-badge" id="sb-market-badge">KRX</span>
                        <span class="sb-stock-name" id="sb-stock-name">종목명</span>
                        <span class="sb-stock-code" id="sb-stock-code">000000</span>
                        <span class="sb-price-hero" id="sb-price-hero">0원</span>
                        <span id="sb-change-hero" style="font-size:14px; font-weight:800;">0.00%</span>
                        <span class="sb-verdict-badge" id="sb-verdict-badge">AI 분석 중...</span>
                    </div>
                    <div class="sb-header-actions">
                        <button type="button" class="sb-action-btn primary" id="sb-btn-open-scanner" title="AI 차트 스캐너 전체화면에서 15종 작도 도구와 ICT 구름대로 정밀 분석">
                            <i class="ph ph-corners-out"></i> AI 차트 스캐너 크게 열기
                        </button>
                        <button type="button" class="sb-action-btn calc" id="sb-btn-open-calc" title="현재가·손절가·목표가를 트레이더 룸 리스크 계산기로 즉시 전송하여 적정 매수 주식 수 계산">
                            <i class="ph ph-calculator"></i> 리스크 계산기로 타점 전송
                        </button>
                        <button type="button" class="sb-action-btn star" id="sb-btn-add-focus" title="트레이더 룸 [오늘의 매매] 관심종목 체크리스트에 즉시 추가">
                            <i class="ph ph-star"></i> 오늘의 관심종목 등록
                        </button>
                        <button type="button" class="sb-action-btn" id="sb-btn-thesis-check" title="0-LLM 종목별 투자 논리(Thesis) 및 자동 킬스위치 규칙 설정">
                            <i class="ph ph-shield-check"></i> 🛡️ 논리·킬스위치
                        </button>
                        <button type="button" class="sb-action-btn" id="sb-btn-add-watchlist" title="AI 자동 산출 1차 목표가(TP1)와 시나리오 무효화 기준가(SL)를 실시간 워치리스트 알림에 1클릭 등록" style="border-color:rgba(245,158,11,0.45); color:#fbbf24;">
                            <i class="ph ph-bell-ringing"></i> TP/SL 알림 등록
                        </button>
                        <button type="button" class="sb-action-btn" id="sb-btn-snapshot" title="종목 브리핑 요약 카드를 1200x630 PNG 이미지로 저장하거나 클립보드에 복사">
                            <i class="ph ph-camera"></i> 브리핑 카드
                        </button>
                    </div>
                </div>
                <div class="sb-data-trust-strip" id="sb-data-trust-strip" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; padding:6px 20px; font-size:11.5px; color:#94a3b8; background:rgba(15,23,42,0.55); border-bottom:1px solid rgba(148,163,184,0.16);">
                    <span id="sb-trust-meta">데이터 기준일 확인 중 · 출처: KRX/Naver · 상태: 조회 중</span>
                    <span style="font-size:11px; opacity:0.85;">※ 기술적 지표 참고용 (투자 판단 책임은 본인에게 있습니다)</span>
                </div>

                <div class="sb-modal-body">
                    <!-- 1. AI 매수/매도 핵심 타점 4단 매트릭스 -->
                    <div class="sb-target-grid">
                        <div class="sb-target-box" style="border-left: 3px solid #38bdf8;">
                            <div class="lbl"><span>🎯 기술적 관찰 가격 구간</span><span style="color:#38bdf8;">ENTRY</span></div>
                            <div class="val" id="sb-val-entry">-</div>
                            <div class="sub" id="sb-sub-entry">현재가 및 1차 눌림 지지선 기준</div>
                        </div>
                        <div class="sb-target-box" style="border-left: 3px solid #ef4444;">
                            <div class="lbl"><span>✂️ 시나리오 무효화 기준가</span><span style="color:#f87171;">STOP (-1R)</span></div>
                            <div class="val" id="sb-val-stop" style="color:#f87171;">-</div>
                            <div class="sub" id="sb-sub-stop">ATR 변동성 및 직전 스윙 저점</div>
                        </div>
                        <div class="sb-target-box" style="border-left: 3px solid #10b981;">
                            <div class="lbl"><span>🚀 1차 / 2차 익절 목표가</span><span style="color:#34d399;">TARGET (+2R)</span></div>
                            <div class="val" id="sb-val-target" style="color:#34d399;">-</div>
                            <div class="sub" id="sb-sub-target">손익비 1:2.0 및 전고점 매물대</div>
                        </div>
                        <div class="sb-target-box" style="border-left: 3px solid #f59e0b;">
                            <div class="lbl"><span>⚡ 기술적 체력 & 회전율</span><span style="color:#fbbf24;">MOMENTUM</span></div>
                            <div class="val" id="sb-val-tech" style="font-size:1.0rem;">-</div>
                            <div class="sub" id="sb-sub-tech">RSI(14) · 거래량 배수 · 소외지수</div>
                        </div>
                    </div>

                    <!-- [v141 Track 2] DAJAVATA 0-LLM 5축 100점 정량 스코어카드 (SVG 오각형 레이더 + 근거 공개) -->
                    <div id="sb-scorecard-slot" style="display:none;"></div>

                    <!-- [v107 #3] 반박 리스크 레이더 (Devil's Advocate · 0-LLM 객관 점검) -->
                    <div id="sb-devils-advocate-box" class="sb-da-box" style="display:none;"></div>

                    <!-- [Package H-1] 교차 시그널 · 리스크 레이더 리본 (매칭 시그널이 있을 때만 자동 노출) -->
                    <div id="sb-catalyst-ribbon" class="sb-catalyst-ribbon" style="display:none; margin:0 0 12px; padding:9px 12px; border-radius:9px; background:rgba(30,41,59,0.58); border:1px solid rgba(56,189,248,0.28); align-items:center; flex-wrap:wrap; gap:6px; font-size:11.5px;"></div>

                    <!-- [U3 #11] 동종 테마/섹터 Top 5 피어 미니 스트립 (0ms 즉시 전환) -->
                    <div id="sb-peer-strip" class="sb-peer-strip" style="display:none;"></div>

                    <!-- [U3 #11] 종목별 로컬 1줄 메모 & 전략 태그 (Zero-PII 브라우저 로컬 저장) -->
                    <div id="sb-local-memo-bar" class="sb-local-memo-bar">
                        <div class="sb-memo-row">
                            <span class="sb-memo-lbl">📝 내 종목 메모</span>
                            <input type="text" id="sb-memo-input" class="sb-memo-input" aria-label="내 종목 한 줄 메모" maxlength="140" placeholder="진입 조건·손절 메모·핵심 모멘텀 한 줄 기록 (자동 저장)..." autocomplete="off">
                            <span id="sb-memo-saved" class="sb-memo-saved"></span>
                        </div>
                        <div class="sb-tag-row" id="sb-tag-row">
                            <button type="button" class="sb-tag-pill" data-sb-tag="#돌파대기">#돌파대기</button>
                            <button type="button" class="sb-tag-pill" data-sb-tag="#눌림관찰">#눌림관찰</button>
                            <button type="button" class="sb-tag-pill" data-sb-tag="#실적모멘텀">#실적모멘텀</button>
                            <button type="button" class="sb-tag-pill" data-sb-tag="#분할매수">#분할매수</button>
                            <button type="button" class="sb-tag-pill" data-sb-tag="#주의">#주의</button>
                        </div>
                        <div id="sb-note-wikilinks" class="sb-note-wikilinks" style="display:none;"></div>
                    </div>

                    <!-- 2. 인터랙티브 멀티 타임프레임 캔들 차트 + 타점 가이드라인 -->
                    <div class="sb-chart-panel">
                        <div class="sb-chart-toolbar">
                            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                <span style="font-size:13px; font-weight:800; color:#e2e8f0;"><i class="ph ph-chart-candlestick" style="color:#38bdf8;"></i> 실전 타점 미니 차트 (이평선 · 매물대 · 손절/목표 라인)</span>
                                <div class="sb-tf-group" id="sb-tf-group">
                                    <button type="button" class="sb-tf-btn active" data-tf="dayCandle">일봉</button>
                                    <button type="button" class="sb-tf-btn" data-tf="weekCandle">주봉</button>
                                    <button type="button" class="sb-tf-btn" data-tf="minute60">60분봉</button>
                                    <button type="button" class="sb-tf-btn" data-tf="minute15">15분봉</button>
                                    <button type="button" class="sb-tf-btn" data-tf="minute5">5분봉</button>
                                </div>
                            </div>
                            <div class="sb-chart-legend">
                                <span><b style="color:#f59e0b;">━</b> 5선</span>
                                <span><b style="color:#ec4899;">━</b> 20선</span>
                                <span><b style="color:#10b981;">━</b> 60선</span>
                                <span><b style="color:#34d399;">┄</b> 1차목표(TP1)</span>
                                <span><b style="color:#38bdf8;">┄</b> AI지지선</span>
                                <span><b style="color:#f87171;">┄</b> 손절선(SL)</span>
                            </div>
                        </div>
                        <div class="sb-canvas-wrap">
                            <div class="sb-chart-tooltip" id="sb-chart-tooltip">차트에 마우스를 올리면 봉 상세 시세와 수급이 표시됩니다.</div>
                            <canvas id="sb-chart-canvas"></canvas>
                        </div>
                    </div>

                    <!-- 3. 소속 테마 & 테마 내 대장주 판별기 -->
                    <div class="sb-section-card">
                        <div class="sb-section-title">
                            <span><i class="ph ph-crown" style="color:#fbbf24;"></i> 소속 테마 & 테마 내 대장주 판별기 (클릭 시 해당 테마 또는 대장주로 즉시 이동)</span>
                            <span id="sb-theme-count-badge" style="font-size:11.5px; color:#94a3b8; font-weight:600;">연관 테마 탐색 중...</span>
                        </div>
                        <div class="sb-theme-chips" id="sb-theme-chips"></div>
                    </div>

                    <!-- 4. 하단 2단: 외국인·기관 수급 추이 + 실시간 특징주 뉴스/리포트 -->
                    <div class="sb-bottom-grid">
                        <!-- 좌측: 수급 & 투자지표 -->
                        <div class="sb-section-card">
                            <div class="sb-section-title">
                                <span><i class="ph ph-users-three" style="color:#38bdf8;"></i> 외국인·기관·개인 최근 수급 추이 & 핵심 투자지표</span>
                                <span id="sb-flow-summary-badge" style="font-size:11.5px; font-weight:700; color:#38bdf8;">수급 조회 중...</span>
                            </div>
                            <div id="sb-key-metrics-bar" style="display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-bottom:12px;"></div>
                            <div style="overflow-x:auto;">
                                <table class="sb-flow-table">
                                    <thead>
                                        <tr>
                                            <th>일자</th>
                                            <th>종가</th>
                                            <th>외국인 순매수</th>
                                            <th>기관 순매수</th>
                                            <th>개인 순매수</th>
                                            <th>외인보유율</th>
                                            <th>거래량</th>
                                        </tr>
                                    </thead>
                                    <tbody id="sb-flow-tbody">
                                        <tr><td colspan="7" style="text-align:center; padding:18px; color:#64748b;">투자자별 수급 데이터를 불러오는 중입니다...</td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <!-- 우측: 실시간 특징주 뉴스 & 증권사 리포트 -->
                        <div class="sb-section-card">
                            <div class="sb-section-title">
                                <span><i class="ph ph-newspaper-clipping" style="color:#a855f7;"></i> 실시간 특징주 재료 뉴스 & 증권사 리포트</span>
                                <a id="sb-naver-External-link" href="#" target="_blank" rel="noopener" style="font-size:11.5px; color:#60a5fa; text-decoration:none; font-weight:700;">네이버 금융 원문 ↗</a>
                            </div>
                            <div id="sb-research-box" style="margin-bottom:10px;"></div>
                            <div class="sb-news-list" id="sb-news-list">
                                <div style="text-align:center; padding:18px; color:#64748b; font-size:12.5px;">실시간 종목 뉴스를 불러오는 중입니다...</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        let activeStock = null;
        let activeTimeframe = 'dayCandle';
        let activeCandles = [];
        let activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };
        let activeDaCtx = { isFlatOrHalted: false, frnNet: null, orgNet: null, matchedThemes: null, candles52High: null, recent5GainPct: null };
        let hoverIndex = -1;
        let briefingSessionId = 0;
        let chartAbortCtrl = null;
        let briefingAbortCtrl = null;
        const briefingChartCache = new Map();  // key: `${code}_${tf}` -> { ts, candles }
        const briefingDetailCache = new Map(); // key: code -> { ts, data }
        const BRIEFING_CACHE_TTL_MS = 180000;
        const BRIEFING_CACHE_MAX_ENTRIES = 40;

        function setBriefingCacheCapped(cacheMap, key, value) {
            if (cacheMap.has(key)) cacheMap.delete(key);
            cacheMap.set(key, value);
            while (cacheMap.size > BRIEFING_CACHE_MAX_ENTRIES) {
                const oldestKey = cacheMap.keys().next().value;
                if (oldestKey === undefined) break;
                cacheMap.delete(oldestKey);
            }
        }

        function formatBriefingCandleDate(rawDt) {
            const raw = String(rawDt || '').trim();
            if (!raw) return '-';
            const fullMatch = raw.match(/^((?:19|20)\d{2})[-./](\d{1,2})[-./](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2}))?/);
            if (fullMatch) {
                const [, y, mo, d, hh, mi] = fullMatch;
                const datePart = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
                return (hh !== undefined && mi !== undefined)
                    ? `${datePart} ${hh.padStart(2, '0')}:${mi}`
                    : datePart;
            }
            const mdTimeMatch = raw.match(/^(\d{1,2})[./-](\d{1,2})\s+(\d{1,2}):(\d{2})/);
            if (mdTimeMatch) {
                const [, mo, d, hh, mi] = mdTimeMatch;
                const kstYear = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(new Date());
                return `${kstYear}-${mo.padStart(2, '0')}-${d.padStart(2, '0')} ${hh.padStart(2, '0')}:${mi}`;
            }
            const mdOnlyMatch = raw.match(/^(\d{1,2})[./-](\d{1,2})$/);
            if (mdOnlyMatch) {
                const [, mo, d] = mdOnlyMatch;
                return `${mo.padStart(2, '0')}.${d.padStart(2, '0')}`;
            }
            const s = raw.replace(/[^0-9]/g, '');
            if ((s.startsWith('20') || s.startsWith('19')) && s.length >= 12) {
                return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}`;
            }
            if ((s.startsWith('20') || s.startsWith('19')) && s.length >= 8) {
                return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
            }
            return raw;
        }

        function updateBriefingTrustStrip({ dateStr, sourceStr, statusStr }) {
            const metaEl = document.getElementById('sb-trust-meta');
            if (!metaEl) return;
            const dPart = dateStr ? `기준일: ${dateStr}` : '기준일: 확인 중';
            const sPart = sourceStr ? `출처: ${sourceStr}` : '출처: KRX/Naver';
            const stPart = statusStr ? `상태: ${statusStr}` : '상태: 실측 시세';
            metaEl.textContent = `${dPart} · ${sPart} · ${stPart}`;
        }

        // [P2-07] 종목 브리핑 모달 완전한 다이얼로그 접근성 (role="dialog", aria-modal, inert, 포커스 트랩 & 복귀)
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'sb-stock-name');
        overlay.setAttribute('aria-hidden', 'true');
        try { overlay.inert = true; } catch (e) {}
        let briefingPrevFocus = null;

        function getBriefingFocusables() {
            return Array.from(overlay.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
                .filter(el => el.offsetParent !== null && !el.closest('[style*="display: none"]'));
        }

        function closeBriefingModal() {
            briefingSessionId++;
            if (chartAbortCtrl) { try { chartAbortCtrl.abort(); } catch (e) {} chartAbortCtrl = null; }
            if (briefingAbortCtrl) { try { briefingAbortCtrl.abort(); } catch (e) {} briefingAbortCtrl = null; }
            overlay.classList.remove('active');
            overlay.setAttribute('aria-hidden', 'true');
            try { overlay.inert = true; } catch (e) {}
            const scSlot = document.getElementById('sb-scorecard-slot');
            if (scSlot) { scSlot.innerHTML = ''; scSlot.style.display = 'none'; }
            if (briefingPrevFocus && typeof briefingPrevFocus.focus === 'function' && document.contains(briefingPrevFocus)) {
                try { briefingPrevFocus.focus({ preventScroll: true }); } catch (e) {}
            }
            briefingPrevFocus = null;
        }
        window.closeStockBriefingModal = closeBriefingModal;

        document.getElementById('sb-btn-close').addEventListener('click', closeBriefingModal);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeBriefingModal();
        });
        document.addEventListener('keydown', (e) => {
            if (!overlay.classList.contains('active')) return;
            if (e.key === 'Tab') {
                const fList = getBriefingFocusables();
                if (fList.length > 0) {
                    const first = fList[0];
                    const last = fList[fList.length - 1];
                    if (e.shiftKey) {
                        if (document.activeElement === first || !overlay.contains(document.activeElement)) {
                            e.preventDefault();
                            last.focus();
                        }
                    } else {
                        if (document.activeElement === last || !overlay.contains(document.activeElement)) {
                            e.preventDefault();
                            first.focus();
                        }
                    }
                }
                return;
            }
            if (e.key === 'Escape') {
                const cmdkOv = document.getElementById('pro-cmdk-overlay');
                if (cmdkOv && cmdkOv.classList.contains('open')) return;
                const snapOv = document.getElementById('dj-snap-modal-overlay');
                if (snapOv && snapOv.classList.contains('active')) return;
                const thModal = document.getElementById('pro-thesis-modal');
                if (thModal && thModal.classList.contains('open')) return;
                const wikiPop = document.getElementById('pro-wiki-ac-pop');
                if (wikiPop && wikiPop.classList.contains('open')) return;
                closeBriefingModal();
            }
        });
        // Redraw briefing mini-chart & hero price colors automatically if Dark/Light/OLED/Global-Color changes while open
        if (typeof MutationObserver !== 'undefined' && document.body) {
            new MutationObserver(() => {
                if (!overlay.classList.contains('active')) return;
                if (activeCandles && activeCandles.length > 0) drawBriefingCanvas();
                if (activeStock) {
                    const lastC = activeCandles && activeCandles.length ? activeCandles[activeCandles.length - 1] : null;
                    const curPx = Number(activeStock.current_price || activeStock.price || (lastC && lastC.close) || 0);
                    const curD1 = activeStock.day1 != null ? Number(activeStock.day1) : null;
                    if (curPx > 0 || curD1 != null) updateModalHeroPrice(curPx, curD1, activeStock.day3);
                }
            }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }

        // 1. AI 차트 스캐너 전체화면 연동
        document.getElementById('sb-btn-open-scanner').addEventListener('click', async () => {
            if (!activeStock) return;
            const targetCode = activeStock.code;
            const targetName = activeStock.name;
            closeBriefingModal();
            if (window.openInDajavataScanner) {
                window.openInDajavataScanner(targetCode, targetName);
            } else {
                if (!(window.ChartScanner && window.ChartScanner.__loaded) && typeof window.ensureChartScannerLoaded === 'function') {
                    await window.ensureChartScannerLoaded();
                }
                if (window.ChartScanner) {
                    window.ChartScanner.show();
                    window.ChartScanner.selectStock(targetCode, targetName);
                }
            }
        });

        // 2. 리스크 계산기로 타점 즉시 전송
        document.getElementById('sb-btn-open-calc').addEventListener('click', () => {
            if (!activeStock) return;
            if (!activeTargets) activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };
            closeBriefingModal();
            if (window.TraderRoom) {
                const codeStr = String(activeStock.code || '').trim().toUpperCase();
                const isCrypto = codeStr.startsWith('KRW-');
                const isUs = !isCrypto && window.dajavataIsUsStock(activeStock);
                const rawP = Number(activeTargets.entry || activeStock.current_price || 0);
                const roundCalcPx = (v) => (typeof window.dajavataRoundAssetPrice === 'function'
                    ? window.dajavataRoundAssetPrice(v, { code: codeStr, isUs, isCryptoKrw: isCrypto })
                    : (isUs ? Number(Number(v).toFixed(2)) : Math.round(Number(v))));
                const price = roundCalcPx(rawP);
                const stopP = roundCalcPx(activeTargets.stop || rawP * 0.96);
                const targetP = roundCalcPx(activeTargets.tp1 || rawP * 1.08);
                updateUrlState({ view: 'trader', tab: 'trader-calc', code: activeStock.code, id: null, name: null, action: null });
                window.TraderRoom.navigate('trader-calc', {
                    assetType: isCrypto ? 'crypto_krw' : (isUs ? 'us' : 'krx'),
                    currency: isUs ? 'USD' : 'KRW',
                    stockName: activeStock.name,
                    symbol: activeStock.code,
                    code: activeStock.code,
                    market: isCrypto ? 'UPBIT' : (isUs ? (activeStock.market || 'US') : (activeStock.market || activeTargets.market || 'KOSDAQ')),
                    atrEstimated: !!activeTargets.atrEstimated,
                    source: activeTargets.atrEstimated ? '종목 브리핑 (ATR 결측 · 3.5% 가정 기준)' : '종목 브리핑',
                    entryPrice: price,
                    stopPrice: stopP,
                    targetPrice: targetP
                });
                setTimeout(() => {
                    const entryEl = document.getElementById('calc-entry-price');
                    const stopEl = document.getElementById('calc-stop-loss');
                    const targetEl = document.getElementById('calc-target-price');
                    const nameEl = document.getElementById('calc-item-name');
                    if (nameEl) nameEl.value = activeStock.name;
                    if (entryEl && price > 0) entryEl.value = price;
                    if (stopEl && stopP > 0) stopEl.value = stopP;
                    if (targetEl && targetP > 0) {
                        targetEl.value = targetP;
                        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                }, 80);
            }
        });

        // 3. 오늘의 매매 관심종목 등록
        document.getElementById('sb-btn-snapshot')?.addEventListener('click', () => {
            if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                window.DajavataSuite.openSnapshotModal('briefing');
            }
        });
        document.getElementById('sb-btn-add-focus').addEventListener('click', () => {
            if (!activeStock) return;
            if (!activeTargets) activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };
            try {
                const dbKey = 'dajavata_trader_db_v1';
                const raw = localStorage.getItem(dbKey);
                const db = raw ? JSON.parse(raw) : { focusList: [] };
                if (!Array.isArray(db.focusList)) db.focusList = [];
                const isUsFocus = window.dajavataIsUsStock(activeStock);
                const fmtFocusPrice = (n) => isUsFocus
                    ? `$${Number(n || 0).toFixed(2)}`
                    : `${new Intl.NumberFormat('ko-KR').format(Math.round(n || 0))}원`;
                const memoText = `[관심종목] ${activeStock.name}(${activeStock.code}) · 현재가 ${fmtFocusPrice(activeTargets.entry)} | 손절 ${fmtFocusPrice(activeTargets.stop)} | 1차목표 ${fmtFocusPrice(activeTargets.tp1)}`;
                db.focusList.unshift({
                    id: Date.now(),
                    text: memoText,
                    done: false
                });
                localStorage.setItem(dbKey, JSON.stringify(db));
                try { window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated')); } catch (e) {}
                showToast(`⭐ [${activeStock.name}] 종목이 트레이더 룸 '오늘의 매매' 체크리스트에 등록되었습니다!`);
            } catch (err) {
                showToast('관심종목 저장 중 오류가 발생했습니다.');
            }
        });

        // [v107 #2] 0-LLM 종목별 투자 논리 & 킬스위치 버튼 연동
        function refreshBriefingThesisBtn(stock) {
            const btn = document.getElementById('sb-btn-thesis-check');
            if (!btn || !stock || !stock.code) return;
            btn.classList.remove('sb-th-trig', 'sb-th-clear');
            if (!window.DajavataThesisChecks || typeof window.DajavataThesisChecks.evaluateForCode !== 'function') {
                btn.innerHTML = '<i class="ph ph-shield-check"></i> 🛡️ 논리·킬스위치';
                return;
            }
            const ev = window.DajavataThesisChecks.evaluateForCode(stock.code, stock);
            if (ev.triggeredCount > 0) {
                btn.classList.add('sb-th-trig');
                btn.innerHTML = `🚨 킬스위치 ${ev.triggeredCount}건`;
            } else if (ev.results.length > 0) {
                btn.classList.add('sb-th-clear');
                btn.innerHTML = `🛡️ 논리 Clear ${ev.clearCount}/${ev.results.length}`;
            } else if (ev.thesis) {
                btn.classList.add('sb-th-clear');
                btn.innerHTML = `🛡️ 논리 기록됨`;
            } else {
                btn.innerHTML = '<i class="ph ph-shield-check"></i> 🛡️ 논리·킬스위치';
            }
        }

        const btnThesisCheck = document.getElementById('sb-btn-thesis-check');
        if (btnThesisCheck) {
            btnThesisCheck.addEventListener('click', () => {
                if (!activeStock || !activeStock.code) return;
                if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.openEditorModal === 'function') {
                    window.DajavataThesisChecks.openEditorModal(
                        activeStock.code,
                        activeStock.name || activeStock.code,
                        () => {
                            refreshBriefingThesisBtn(activeStock);
                            renderBriefingDevilsAdvocate(activeStock, briefingSessionId);
                        },
                        activeStock
                    );
                } else {
                    showToast('논리·킬스위치 모듈을 불러오는 중입니다.');
                }
            });
        }

        window.addEventListener('dajavata:thesis-checks-updated', () => {
            if (overlay.classList.contains('active') && activeStock) {
                refreshBriefingThesisBtn(activeStock);
                renderBriefingDevilsAdvocate(activeStock, briefingSessionId);
            }
        });

        // [v107 #3] 반박 리스크 레이더 (Devil's Advocate · 0-LLM 객관 점검)
        function renderBriefingDevilsAdvocate(stock, sessionId) {
            if (sessionId !== briefingSessionId) return;
            const box = document.getElementById('sb-devils-advocate-box');
            if (!box || !stock || !stock.code) return;
            const upCode = String(stock.code).trim().toUpperCase();
            const flags = [];

            // (a) Triggered 0-LLM Thesis Checks
            try {
                if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                    const ev = window.DajavataThesisChecks.evaluateForCode(upCode, stock);
                    (ev.results || []).filter(r => r.status === 'triggered').forEach(r => {
                        flags.push({
                            tone: 'high',
                            text: `🚨 킬스위치 발동: ${r.label}${r.actualText ? ` (${r.actualText})` : ''}`
                        });
                    });
                }
            } catch (e) {}

            // (b) 52W overextension / Deep drawdown / Flat or zero-volume
            try {
                let off52 = null;
                if (stock.high52 !== undefined && stock.high52 !== null && stock.high52 !== '') {
                    const h52 = Number(stock.high52);
                    if (Number.isFinite(h52)) {
                        if (h52 >= 0) off52 = -100 * h52 / (100 + h52);
                        else if (h52 > -99) off52 = h52;
                    }
                }
                if (off52 === null && activeDaCtx.candles52High > 0 && Number(stock.current_price) > 0) {
                    off52 = ((Number(stock.current_price) - activeDaCtx.candles52High) / activeDaCtx.candles52High) * 100;
                }
                const d1 = Number(stock.day1 || 0);
                const d3 = Number(stock.day3 || 0);
                const g5 = Number(activeDaCtx.recent5GainPct || 0);
                if (activeDaCtx.isFlatOrHalted) {
                    flags.push({
                        tone: 'warn',
                        text: '⏸️ 거래 정지 또는 무거래 보합 구간 · 유동성 제약 관찰'
                    });
                } else if (off52 !== null && off52 >= -3 && (d1 >= 5 || d3 >= 12 || g5 >= 12)) {
                    flags.push({
                        tone: 'warn',
                        text: `⚠️ 52주 고점 근접(${off52.toFixed(1)}%) · 단기 급등 후 변동성 경계`
                    });
                } else if (off52 !== null && off52 <= -35) {
                    flags.push({
                        tone: 'info',
                        text: `📉 52주 고점 대비 낙폭 심화(${off52.toFixed(1)}%) · 상단 매물대 부담 관찰`
                    });
                }
            } catch (e) {}

            // (c) Foreign + Institutional recent net sell dominance
            if (activeDaCtx.frnNet !== null && activeDaCtx.orgNet !== null && activeDaCtx.frnNet < 0 && activeDaCtx.orgNet < 0) {
                flags.push({
                    tone: 'warn',
                    text: '🏛️ 최근 외인·기관 동반 순매도 우위 · 수급 이탈 여부 확인 필요'
                });
            }

            // (d) Upcoming 14-day SEIBro lockup, earnings, or negative-catalyst disclosure risk
            try {
                const mn = window._dajavataMarketNoteCache;
                const nmLow = String(stock.name || '').trim().toLowerCase();
                const hasKrNm = nmLow.length >= 2 && /[가-힣]/.test(nmLow);
                if (mn && mn.lockup_schedule && Array.isArray(mn.lockup_schedule.items)) {
                    let bestD = 999;
                    mn.lockup_schedule.items.forEach(x => {
                        if (!x) return;
                        const xCode = String(x.code || '').trim().toUpperCase();
                        const xName = String(x.name || x.stockName || '').trim().toLowerCase();
                        const matched = (xCode && xCode === upCode) || (hasKrNm && xName === nmLow);
                        if (!matched) return;
                        const d = calcBriefingKstDDay(x.date);
                        if (d != null && d >= 0 && d <= 14 && d < bestD) bestD = d;
                    });
                    if (bestD <= 14) {
                        flags.push({
                            tone: 'high',
                            text: `🔓 SEIBro 의무보유 해제 ${bestD === 0 ? '오늘(D-DAY)' : `D-${bestD}`} · 단기 물량 출회 가능성 관찰`
                        });
                    }
                }
                const qh = window._dajavataQuantHubCache;
                if (qh && qh.calendar) {
                    const earnPool = [];
                    if (qh.calendar.months && typeof qh.calendar.months === 'object') {
                        Object.values(qh.calendar.months).forEach(m => {
                            if (!m) return;
                            if (Array.isArray(m.earnings)) earnPool.push(...m.earnings);
                            else if (m.earnings && typeof m.earnings === 'object') {
                                Object.entries(m.earnings).forEach(([dt, arr]) => {
                                    if (Array.isArray(arr)) arr.forEach(e => earnPool.push({ ...e, date: (e && e.date) || dt }));
                                });
                            }
                        });
                    }
                    if (Array.isArray(qh.calendar.us_earnings)) earnPool.push(...qh.calendar.us_earnings);
                    let bestEd = 999;
                    earnPool.forEach(e => {
                        if (!e) return;
                        const sym = String(e.symbol || e.ticker || e.code || '').trim().toUpperCase();
                        if (sym !== upCode || !e.date) return;
                        const d = calcBriefingKstDDay(e.date);
                        if (d != null && d >= 0 && d <= 14 && d < bestEd) bestEd = d;
                    });
                    if (bestEd <= 14) {
                        flags.push({
                            tone: 'warn',
                            text: `📅 실적발표 ${bestEd === 0 ? '오늘(D-DAY)' : `D-${bestEd}`} 임박 · 이벤트 전후 변동성 확대 구간`
                        });
                    }
                }
                if (typeof window.dajavataFindNegativeCatalysts === 'function') {
                    const negCats = window.dajavataFindNegativeCatalysts(upCode, stock.name);
                    negCats.forEach(nc => {
                        const shortTitle = String(nc.title || '').trim();
                        const clipped = shortTitle.length > 44 ? `${shortTitle.slice(0, 44)}…` : shortTitle;
                        flags.push({
                            tone: 'high',
                            text: `🚨 공시/속보 경고 (${nc.keyword}): ${clipped}`
                        });
                    });
                }
            } catch (e) {}

            // (e) Primary theme leader gap (H-04: primary theme only, skip if #1 in any theme or < 3 stocks, same-source comparison)
            try {
                if (Array.isArray(activeDaCtx.matchedThemes) && activeDaCtx.matchedThemes.length > 0) {
                    const isLeaderAnywhere = activeDaCtx.matchedThemes.some(t => t && t.rank === 1);
                    const primary = activeDaCtx.matchedThemes[0];
                    if (!isLeaderAnywhere && primary && primary.rank > 1 && (primary.total || 0) >= 3 && primary.leader) {
                        const lCode = String(primary.leader.code || '').trim().toUpperCase();
                        const qBus = window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function'
                            ? window.DajavataLiveQuotes
                            : null;
                        const myLive = qBus ? qBus.getStockQuote(upCode) : null;
                        const lLive = (qBus && lCode) ? qBus.getStockQuote(lCode) : null;
                        const hasBothLive = myLive && lLive && Number.isFinite(Number(myLive.chg)) && Number.isFinite(Number(lLive.chg));
                        const myDay1 = hasBothLive
                            ? Number(myLive.chg)
                            : (primary.selfDay1 != null && Number.isFinite(Number(primary.selfDay1)) ? Number(primary.selfDay1) : Number(stock.day1 || 0));
                        const lDay1 = hasBothLive
                            ? Number(lLive.chg)
                            : Number(primary.leader.day1 || 0);
                        const gap = lDay1 - myDay1;
                        if (Number.isFinite(gap) && gap >= 3) {
                            flags.push({
                                tone: 'info',
                                text: `👑 대표 소속 테마(#${primary.themeName}) 1위 대장주(${primary.leader.name || primary.leader.code}) 대비 일간 ${gap.toFixed(1)}%p 후행 관찰`
                            });
                        }
                    }
                }
            } catch (e) {}

            box.style.display = 'flex';
            if (flags.length === 0) {
                box.className = 'sb-da-box clear';
                box.innerHTML = `
                    <div class="sb-da-head">
                        <span class="sb-da-title">😈 반박 리스크 레이더 (0-LLM)</span>
                        <span class="sb-da-ok-pill">✅ 특이 반박 리스크 미감지</span>
                    </div>
                `;
                return;
            }
            box.className = 'sb-da-box has-flags';
            box.innerHTML = `
                <div class="sb-da-head">
                    <span class="sb-da-title">😈 반박 리스크 레이더 (0-LLM 객관 점검 · ${flags.length}건 관찰)</span>
                    <span class="sb-da-sub">객관적 지표 기반 참고용</span>
                </div>
                <div class="sb-da-chips">
                    ${flags.map(f => `<span class="sb-da-chip ${escapeHtml(f.tone)}">${escapeHtml(f.text)}</span>`).join('')}
                </div>
            `;
        }

        // [Package H-1] 1클릭 워치리스트 TP/SL 알림 등록
        const btnAddWl = document.getElementById('sb-btn-add-watchlist');
        if (btnAddWl) {
            btnAddWl.addEventListener('click', () => {
                if (!activeStock) return;
                const isUsWl = window.dajavataIsUsStock(activeStock);
                const curPx = Number((activeTargets && activeTargets.entry) || activeStock.current_price || 0);
                const tpPx = Number((activeTargets && activeTargets.tp1) || (curPx > 0 ? curPx * 1.1 : 0));
                const slPx = Number((activeTargets && activeTargets.stop) || (curPx > 0 ? curPx * 0.95 : 0));
                const rPx = (v) => isUsWl ? Number(v.toFixed(2)) : Math.round(v);
                if (window.DajavataPro && typeof window.DajavataPro.addToWatchlist === 'function') {
                    window.DajavataPro.addToWatchlist({
                        code: activeStock.code,
                        name: activeStock.name || activeStock.code,
                        current_price: rPx(curPx),
                        avgPrice: rPx(curPx),
                        targetPrice: rPx(tpPx),
                        stopPrice: rPx(slPx),
                        memo: '[브리핑 AI타점]'
                    });
                    showToast(`🔔 [${activeStock.name}] 목표가·손절가가 실시간 워치리스트에 등록되었습니다!`);
                }
            });
        }

        const STOCK_NOTES_KEY = 'dajavata_stock_notes_v1';
        let _memoSavedTimer = null;

        function loadAllStockNotes() {
            try {
                const raw = localStorage.getItem(STOCK_NOTES_KEY);
                const parsed = raw ? JSON.parse(raw) : {};
                return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
            } catch (e) {
                return {};
            }
        }

        function saveStockNote(code, memo, tags) {
            const key = String(code || '').trim().toUpperCase();
            if (!key) return;
            try {
                const all = loadAllStockNotes();
                const cleanMemo = String(memo || '').slice(0, 140);
                const cleanTags = Array.isArray(tags) ? tags.slice(0, 8) : [];
                if (!cleanMemo.trim() && cleanTags.length === 0) {
                    delete all[key];
                } else {
                    all[key] = { memo: cleanMemo, tags: cleanTags, updatedAt: Date.now() };
                }
                localStorage.setItem(STOCK_NOTES_KEY, JSON.stringify(all));
                try { window.dispatchEvent(new CustomEvent('dajavata:stock-notes-updated', { detail: { code: key, source: 'briefing' } })); } catch (e) {}
                const savedEl = document.getElementById('sb-memo-saved');
                if (savedEl) {
                    savedEl.textContent = '✓ 로컬 저장됨';
                    savedEl.style.opacity = '1';
                    if (_memoSavedTimer) clearTimeout(_memoSavedTimer);
                    _memoSavedTimer = setTimeout(() => { if (savedEl) savedEl.style.opacity = '0.55'; }, 1600);
                }
            } catch (e) {}
        }

        function renderBriefingMemoWikilinks(memoText) {
            const box = document.getElementById('sb-note-wikilinks');
            if (!box) return;
            const raw = String(memoText || '');
            if (/\[\[([^\]\n]{1,40})\]\]/.test(raw) && typeof window.dajavataRenderWikiNoteHtml === 'function') {
                box.style.display = 'flex';
                box.innerHTML = `<span class="sb-wikilink-lbl">🔗 종목 링크:</span><span class="sb-wikilink-body">${window.dajavataRenderWikiNoteHtml(raw)}</span>`;
            } else {
                box.style.display = 'none';
                box.innerHTML = '';
            }
        }

        function hydrateBriefingLocalMemo(stock) {
            const inputEl = document.getElementById('sb-memo-input');
            const tagRow = document.getElementById('sb-tag-row');
            const savedEl = document.getElementById('sb-memo-saved');
            if (!inputEl || !tagRow || !stock || !stock.code) return;
            const key = String(stock.code).trim().toUpperCase();
            const all = loadAllStockNotes();
            const rec = all[key] || { memo: '', tags: [] };
            inputEl.value = rec.memo || '';
            renderBriefingMemoWikilinks(rec.memo || '');
            const activeTags = new Set(Array.isArray(rec.tags) ? rec.tags : []);
            tagRow.querySelectorAll('.sb-tag-pill').forEach((btn) => {
                const t = btn.getAttribute('data-sb-tag');
                btn.classList.toggle('active', activeTags.has(t));
            });
            if (savedEl) {
                savedEl.textContent = (rec.memo || activeTags.size) ? '저장 기록 있음' : '';
                savedEl.style.opacity = '0.7';
            }
        }

        // Bind once for memo input & strategy tag pills
        const sbMemoInput = document.getElementById('sb-memo-input');
        const sbTagRow = document.getElementById('sb-tag-row');
        if (sbMemoInput) {
            if (typeof window.dajavataAttachWikiAutocomplete === 'function') {
                window.dajavataAttachWikiAutocomplete(sbMemoInput);
            }
            sbMemoInput.addEventListener('input', () => {
                if (!activeStock || !activeStock.code) return;
                const tags = sbTagRow
                    ? Array.from(sbTagRow.querySelectorAll('.sb-tag-pill.active')).map((b) => b.getAttribute('data-sb-tag'))
                    : [];
                saveStockNote(activeStock.code, sbMemoInput.value, tags);
                renderBriefingMemoWikilinks(sbMemoInput.value);
            });
        }
        if (sbTagRow) {
            sbTagRow.addEventListener('click', (e) => {
                const pill = e.target.closest('.sb-tag-pill');
                if (!pill || !activeStock || !activeStock.code) return;
                pill.classList.toggle('active');
                const tags = Array.from(sbTagRow.querySelectorAll('.sb-tag-pill.active')).map((b) => b.getAttribute('data-sb-tag'));
                saveStockNote(activeStock.code, sbMemoInput ? sbMemoInput.value : '', tags);
            });
        }

        async function renderBriefingPeerStrip(stock, sessionId) {
            const stripEl = document.getElementById('sb-peer-strip');
            if (!stripEl || !stock || !stock.code) return;
            stripEl.style.display = 'none';
            stripEl.innerHTML = '';

            const upCode = String(stock.code).trim().toUpperCase();
            const isKr = !window.dajavataIsUsStock(stock);
            let label = '';
            let peers = [];

            try {
                if (isKr) {
                    const store = await getThemeDetailsStore();
                    if (sessionId !== briefingSessionId) return;
                    if (store) {
                        let bestTheme = null;
                        let bestArr = null;
                        for (const [tName, arr] of Object.entries(store)) {
                            if (!Array.isArray(arr) || arr.length < 2) continue;
                            if (arr.some((s) => String(s.code || '').toUpperCase() === upCode)) {
                                if (!bestArr || arr.length < bestArr.length) {
                                    bestTheme = tName;
                                    bestArr = arr;
                                }
                            }
                        }
                        if (bestArr) {
                            label = `#${bestTheme} 피어`;
                            peers = bestArr
                                .filter((s) => s && s.code && String(s.code).toUpperCase() !== upCode)
                                .sort((a, b) => (Number(b.day1) || 0) - (Number(a.day1) || 0))
                                .slice(0, 5)
                                .map((s) => ({
                                    code: s.code,
                                    name: s.name || s.code,
                                    current_price: Number(s.current_price || 0),
                                    day1: Number(s.day1 || 0),
                                    day3: s.day3,
                                    market: s.market || 'KRX'
                                }));
                        }
                    }
                    if (!peers.length && window.MainHome && typeof window.MainHome.getSectorTrees === 'function') {
                        const krTree = (window.MainHome.getSectorTrees() || {}).kr || [];
                        const hitSec = krTree.find((sec) => Array.isArray(sec.stocks) && sec.stocks.some((st) => String(st.code || '').toUpperCase() === upCode));
                        if (hitSec) {
                            label = `${hitSec.sector} 피어`;
                            peers = hitSec.stocks
                                .filter((st) => String(st.code || '').toUpperCase() !== upCode)
                                .slice(0, 5)
                                .map((st) => ({
                                    code: st.code,
                                    name: st.name || st.code,
                                    current_price: Number(st.price || 0),
                                    day1: Number(st.chg || 0),
                                    market: 'KRX'
                                }));
                        }
                    }
                } else {
                    // US: 1) MainHome US_SECTOR_TREE -> 2) quant_hub_cache.json promising.us / market_view.us
                    if (window.MainHome && typeof window.MainHome.getSectorTrees === 'function') {
                        const usTree = (window.MainHome.getSectorTrees() || {}).us || [];
                        const hitSec = usTree.find((sec) => Array.isArray(sec.stocks) && sec.stocks.some((st) => String(st.code || '').toUpperCase() === upCode));
                        if (hitSec) {
                            label = `${hitSec.sector} Peers`;
                            peers = hitSec.stocks
                                .filter((st) => String(st.code || '').toUpperCase() !== upCode)
                                .slice(0, 5)
                                .map((st) => ({
                                    code: st.code,
                                    name: st.fullName || st.name || st.code,
                                    shortName: st.name || st.code,
                                    current_price: Number(st.price || 0),
                                    day1: Number(st.chg || 0),
                                    market: 'US MARKET',
                                    isOverseas: true
                                }));
                        }
                    }
                    if (!peers.length && window._dajavataQuantHubCache) {
                        const qh = window._dajavataQuantHubCache;
                        const promUs = (qh.promising && Array.isArray(qh.promising.us)) ? qh.promising.us : [];
                        const meProm = promUs.find((x) => String(x.s || '').toUpperCase() === upCode);
                        if (meProm && (meProm.ind || meProm.sec)) {
                            label = `${meProm.ind || meProm.sec} Peers`;
                            peers = promUs
                                .filter((x) => String(x.s || '').toUpperCase() !== upCode && (x.ind === meProm.ind || x.sec === meProm.sec))
                                .sort((a, b) => (Number(b.mc) || 0) - (Number(a.mc) || 0))
                                .slice(0, 5)
                                .map((x) => ({
                                    code: x.s,
                                    name: x.n || x.s,
                                    shortName: x.s,
                                    current_price: Number(x.px || 0),
                                    day1: Number(x.chg || 0),
                                    market: 'US MARKET',
                                    isOverseas: true
                                }));
                        }
                        if (!peers.length && qh.market_view && Array.isArray(qh.market_view.us)) {
                            const mvUs = qh.market_view.us;
                            label = 'US 대표 대형주 피어';
                            peers = mvUs
                                .filter((x) => String(x.ticker || '').toUpperCase() !== upCode)
                                .slice(0, 5)
                                .map((x) => ({
                                    code: x.ticker,
                                    name: x.name || x.ticker,
                                    shortName: x.ticker,
                                    current_price: Number(x.price || 0),
                                    day1: Number(x.chg || 0),
                                    market: 'US MARKET',
                                    isOverseas: true
                                }));
                        }
                    }
                }
            } catch (e) {}

            if (sessionId !== briefingSessionId || !peers.length) return;

            stripEl.style.display = 'flex';
            stripEl.innerHTML = `
                <span class="sb-peer-lbl">🤝 ${escapeHtml(label || '동종 피어 Top 5')}:</span>
                <div class="sb-peer-list">
                    ${peers.map((p, idx) => {
                        const chg = Number(p.day1 || 0);
                        const cls = chg > 0 ? 'up' : (chg < 0 ? 'dn' : 'flat');
                        const sign = chg > 0 ? '+' : '';
                        const dispName = isKr ? p.name : `${p.code}`;
                        return `<button type="button" class="sb-peer-chip ${cls}" data-sb-peer-idx="${idx}" title="${escapeHtml(p.name)} (${escapeHtml(p.code)}) 즉시 브리핑 전환"><span>${escapeHtml(dispName)}</span><b>${sign}${chg.toFixed(2)}%</b></button>`;
                    }).join('')}
                </div>
            `;
            stripEl.querySelectorAll('[data-sb-peer-idx]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const p = peers[Number(btn.getAttribute('data-sb-peer-idx'))];
                    if (p) window.openStockBriefingModal(p);
                });
            });
        }

        function calcBriefingKstDDay(dateStr) {
            if (!dateStr || String(dateStr).length < 10) return null;
            try {
                const todayIso = new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
                }).format(new Date());
                const t0 = new Date(`${todayIso}T00:00:00+09:00`).getTime();
                const t1 = new Date(`${String(dateStr).slice(0, 10)}T00:00:00+09:00`).getTime();
                if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
                return Math.round((t1 - t0) / 86400000);
            } catch (e) {
                return null;
            }
        }

        async function hydrateBriefingCatalystRibbon(stock, sessionId) {
            const box = document.getElementById('sb-catalyst-ribbon');
            if (!box || !stock || !stock.code) return;
            box.style.display = 'none';
            box.innerHTML = '';
            const upCode = String(stock.code).trim().toUpperCase();
            const badges = [];
            try {
                // 1) Market Note 캐시 (의무보유 해제 — KST D-Day 동적 계산 + ratioPct)
                let mn = window._dajavataMarketNoteCache;
                if (!mn) {
                    try {
                        const r = await fetch('data/market_note_cache.json', { cache: 'no-cache' });
                        if (r && r.ok) { mn = await r.json(); window._dajavataMarketNoteCache = mn; }
                    } catch (e) {}
                }
                if (sessionId !== briefingSessionId) return;
                if (mn && mn.lockup_schedule && Array.isArray(mn.lockup_schedule.items)) {
                    const nmLowCat = String(stock.name || '').trim().toLowerCase();
                    const hasKrNmCat = nmLowCat.length >= 2 && /[가-힣]/.test(nmLowCat);
                    let bestLk = null;
                    let bestD = 999;
                    mn.lockup_schedule.items.forEach(x => {
                        if (!x) return;
                        const xCode = String(x.code || '').trim().toUpperCase();
                        const xName = String(x.name || x.stockName || '').trim().toLowerCase();
                        if (!((xCode && xCode === upCode) || (hasKrNmCat && xName === nmLowCat))) return;
                        const d = calcBriefingKstDDay(x.date);
                        if (d != null && d >= 0 && d <= 30 && d < bestD) {
                            bestD = d;
                            bestLk = x;
                        }
                    });
                    if (bestLk) {
                        const dTxt = bestD === 0 ? '오늘' : `D-${bestD}`;
                        const rPct = bestLk.ratioPct != null ? bestLk.ratioPct : bestLk.ratio;
                        badges.push({ text: `🚨 의무보유 해제 ${dTxt}${rPct != null ? ` (${Number(rPct).toFixed(1)}%)` : ''}`, clr: '#f59e0b', act: 'lockup' });
                    }
                }
                // 2) Quant Hub 캐시 (FINRA 공매도 · 실적/배당 D-day · 대가 보유 · 급등초입)
                const qh = window._dajavataQuantHubCache;
                if (qh) {
                    const finra = qh.money_flow && qh.money_flow.finraShortVolume && qh.money_flow.finraShortVolume.items;
                    if (Array.isArray(finra)) {
                        const fh = finra.find(x => String(x.symbol || x.ticker || '').toUpperCase() === upCode);
                        const sPct = fh ? Number(fh.shortRatioPct != null ? fh.shortRatioPct : (fh.shortRatio != null ? fh.shortRatio : (fh.ratio || 0))) : 0;
                        if (fh && sPct >= 45) {
                            badges.push({ text: `🔥 FINRA 공매도 ${sPct.toFixed(1)}%`, clr: '#f43f5e', act: 'moneyflow' });
                        }
                    }
                    const cal = qh.calendar;
                    if (cal) {
                        const earnPool = [];
                        if (cal.months && typeof cal.months === 'object') {
                            Object.values(cal.months).forEach(m => {
                                if (m && Array.isArray(m.earnings)) earnPool.push(...m.earnings);
                            });
                        }
                        if (Array.isArray(cal.us_earnings)) earnPool.push(...cal.us_earnings);
                        let bestEarnD = 999;
                        earnPool.forEach(e => {
                            if (String(e.symbol || e.code || '').toUpperCase() !== upCode || !e.date) return;
                            const dd = calcBriefingKstDDay(e.date);
                            if (dd != null && dd >= 0 && dd <= 21 && dd < bestEarnD) bestEarnD = dd;
                        });
                        if (bestEarnD <= 21) {
                            badges.push({ text: `📅 실적발표 ${bestEarnD === 0 ? '오늘' : `D-${bestEarnD}`}`, clr: '#38bdf8', act: 'calendar' });
                        }
                    }
                    const isKr = !window.dajavataIsUsStock(stock);
                    const riseList = isKr ? (qh.rising && qh.rising.kr && qh.rising.kr.top) : (qh.rising && qh.rising.us && qh.rising.us.top);
                    if (Array.isArray(riseList) && riseList.some(r => String(r.s || r.ticker || r.code || '').toUpperCase() === upCode)) {
                        badges.push({ text: '⚡ 급등초입 Top Picks 포착', clr: '#10b981', act: 'rising' });
                    }
                    let inGuru = false;
                    if (isKr && qh.guru) {
                        if (Array.isArray(qh.guru.kr)) {
                            inGuru = qh.guru.kr.some(g => Array.isArray(g.holdings) && g.holdings.some(h => String(h.symbol || h.s || h.code || '').toUpperCase() === upCode));
                        } else if (qh.guru.kr && Array.isArray(qh.guru.kr.stocks)) {
                            inGuru = qh.guru.kr.stocks.some(g => String(g.symbol || g.s || g.code || '').toUpperCase() === upCode);
                        }
                    } else if (!isKr && qh.guru && qh.guru.us) {
                        const hs = qh.guru.us.holdingsSample || {};
                        inGuru = Object.values(hs).some(arr => Array.isArray(arr) && arr.some(h => String(h.symbol || h.s || h.code || '').toUpperCase() === upCode));
                        if (!inGuru && Array.isArray(qh.guru.us.items)) {
                            inGuru = qh.guru.us.items.some(it => Array.isArray(it.holdings) && it.holdings.some(h => String((typeof h === 'string' ? h : (h.symbol || h.s || h.code)) || '').toUpperCase() === upCode));
                        }
                        if (!inGuru && Array.isArray(qh.guru.us.stocks)) {
                            inGuru = qh.guru.us.stocks.some(g => String(g.symbol || g.s || g.code || '').toUpperCase() === upCode);
                        }
                    }
                    if (inGuru) {
                        badges.push({ text: '👑 대가·기관 포트폴리오 보유', clr: '#a78bfa', act: 'guru' });
                    }
                }
                // 3) News Wire 캐시 (관련 속보·공시)
                let nw = window._dajavataNewsWireCache;
                if (!nw) {
                    try {
                        const r = await fetch('data/news_wire_cache.json', { cache: 'no-cache' });
                        if (r && r.ok) { nw = await r.json(); window._dajavataNewsWireCache = nw; }
                    } catch (e) {}
                }
                if (sessionId !== briefingSessionId) return;
                if (nw && Array.isArray(nw.items)) {
                    const hitCnt = nw.items.filter(it => Array.isArray(it.tickers) && it.tickers.some(t => String(t.code || '').toUpperCase() === upCode)).length;
                    if (hitCnt > 0) {
                        badges.push({ text: `⚡ DART/SEC·속보 ${hitCnt}건`, clr: '#38bdf8', act: 'news' });
                    }
                }
            } catch (e) {}

            if (!badges.length) {
                renderBriefingDevilsAdvocate(stock, sessionId);
                return;
            }
            renderBriefingDevilsAdvocate(stock, sessionId);
            box.style.display = 'flex';
            box.innerHTML = `<strong style="color:#38bdf8; margin-right:4px;">⚡ 교차 레이더:</strong>` + badges.map(b =>
                `<button type="button" data-sb-cat-act="${b.act}" style="cursor:pointer; border:1px solid ${b.clr}66; background:${b.clr}1a; color:${b.clr}; font-weight:800; font-size:11px; padding:3px 9px; border-radius:999px;">${b.text} →</button>`
            ).join('');
            box.querySelectorAll('[data-sb-cat-act]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const a = btn.getAttribute('data-sb-cat-act');
                    if (typeof window.closeStockBriefingModal === 'function') {
                        window.closeStockBriefingModal();
                    } else {
                        const ov = document.getElementById('stock-briefing-modal-overlay');
                        if (ov) ov.classList.remove('active');
                    }
                    if (a === 'lockup' && window.MarketNote) window.MarketNote.open('lockup');
                    else if (a === 'moneyflow' && window.QuantHub) window.QuantHub.navigate('quant-money-flow');
                    else if (a === 'calendar' && window.QuantHub) window.QuantHub.navigate('quant-calendar');
                    else if (a === 'rising' && window.QuantHub) window.QuantHub.navigate('quant-rising');
                    else if (a === 'guru' && window.QuantHub) window.QuantHub.navigate('quant-guru');
                    else if (a === 'news' && window.NewsWire) {
                        const isUsStock = typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(stock.code) : !/^[0-9][0-9A-Z]{5}$/i.test(String(stock.code || ''));
                        const qNews = isUsStock ? String(stock.code || '') : String(stock.name || stock.code || '');
                        window.NewsWire.open('all', true, qNews || null);
                    }
                });
            });
        }

        // 타임프레임 탭 전환
        document.querySelectorAll('#sb-tf-group .sb-tf-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#sb-tf-group .sb-tf-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                activeTimeframe = btn.getAttribute('data-tf') || 'dayCandle';
                if (activeStock) {
                    loadAndDrawChart(activeStock, activeTimeframe, briefingSessionId);
                }
            });
        });

        // 캔버스 마우스 크로스헤어 이벤트
        const canvas = document.getElementById('sb-chart-canvas');
        canvas.addEventListener('mousemove', (e) => {
            if (!activeCandles || activeCandles.length === 0) return;
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const padLeft = 12;
            const padRight = 86;
            const plotW = Math.max(10, rect.width - padLeft - padRight);
            if (mx < padLeft || mx > padLeft + plotW) {
                hoverIndex = -1;
                drawBriefingCanvas();
                return;
            }
            const idx = Math.min(activeCandles.length - 1, Math.max(0, Math.floor(((mx - padLeft) / plotW) * activeCandles.length)));
            if (idx !== hoverIndex) {
                hoverIndex = idx;
                drawBriefingCanvas();
            }
        });
        canvas.addEventListener('mouseleave', () => {
            hoverIndex = -1;
            drawBriefingCanvas();
        });

        function calcWilderRSI(candles, period = 14) {
            if (!candles || candles.length < period + 1) return null;
            let avgGain = 0, avgLoss = 0;
            for (let i = 1; i <= period; i++) {
                const diff = candles[i].close - candles[i - 1].close;
                if (diff >= 0) avgGain += diff;
                else avgLoss -= diff;
            }
            avgGain /= period;
            avgLoss /= period;
            for (let i = period + 1; i < candles.length; i++) {
                const diff = candles[i].close - candles[i - 1].close;
                const gain = diff > 0 ? diff : 0;
                const loss = diff < 0 ? -diff : 0;
                avgGain = (avgGain * (period - 1) + gain) / period;
                avgLoss = (avgLoss * (period - 1) + loss) / period;
            }
            if (avgGain === 0 && avgLoss === 0) return null;
            if (avgLoss === 0) return 100;
            const rs = avgGain / avgLoss;
            return 100 - (100 / (1 + rs));
        }

        function calcATR(candles, period = 14) {
            if (!candles || candles.length < 2) return 0;
            const trs = [];
            for (let i = 1; i < candles.length; i++) {
                const c = candles[i];
                const pc = candles[i - 1].close;
                const tr = Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
                trs.push(tr);
            }
            const recent = trs.slice(-period);
            return recent.reduce((a, b) => a + b, 0) / (recent.length || 1);
        }

        async function loadAndDrawChart(stock, tf, sessionId = briefingSessionId) {
            const tooltip = document.getElementById('sb-chart-tooltip');
            const isUsModal = window.dajavataIsUsStock(stock);
            const srcLabel = isUsModal ? 'Yahoo / US' : 'KRX / Naver';
            const applyCandles = (parsed, fromCache = false) => {
                if (sessionId !== briefingSessionId) return;
                activeCandles = parsed.slice(-75);
                const last = activeCandles[activeCandles.length - 1];
                const prev = activeCandles.length >= 2 ? activeCandles[activeCandles.length - 2] : last;

                if (last && last.dt) {
                    updateBriefingTrustStrip({
                        dateStr: formatBriefingCandleDate(last.dt),
                        sourceStr: srcLabel,
                        statusStr: fromCache ? '캐시 (3분 TTL)' : '실측 API'
                    });
                }

                if (tf === 'dayCandle' && last && last.close > 0) {
                    const hasOfficialDay1 = !isUsModal && stock.day1 !== undefined && stock.day1 !== null && !isNaN(Number(stock.day1));
                    const candleChg = (prev && prev.close > 0) ? (((last.close - prev.close) / prev.close) * 100) : (stock.day1 || 0);
                    const finalDay1 = hasOfficialDay1 ? Number(stock.day1) : candleChg;
                    stock.current_price = last.close;
                    stock.day1 = finalDay1;
                    updateModalHeroPrice(last.close, finalDay1, stock.day3);
                }
                if (tf === 'dayCandle') {
                    computeAndRenderTargets(stock, activeCandles);
                    renderChartFallbackFlowsIfNeeded(activeCandles);
                    if (window.DajavataScorecard && typeof window.DajavataScorecard.renderInto === 'function') {
                        window.DajavataScorecard.renderInto(document.getElementById('sb-scorecard-slot'), stock, {
                            candles: activeCandles,
                            briefingData: window._lastBriefingApiData || {},
                            daCtx: activeDaCtx
                        });
                    }
                }
                drawBriefingCanvas();
            };

            const cacheKey = `${stock.code}_${tf}`;
            const cached = briefingChartCache.get(cacheKey);
            if (cached && (Date.now() - cached.ts) < BRIEFING_CACHE_TTL_MS && cached.candles.length > 0) {
                applyCandles(cached.candles, true);
                return;
            }

            if (tooltip) {
                tooltip.style.display = 'block';
                tooltip.textContent = '차트 데이터를 불러오는 중입니다...';
            }

            if (chartAbortCtrl) { try { chartAbortCtrl.abort(); } catch (e) {} }
            chartAbortCtrl = new AbortController();

            try {
                const res = await fetch(`${API_BASE}/api/chart/${stock.code}?periodType=${tf}`, {
                    cache: 'no-cache',
                    signal: chartAbortCtrl.signal
                });
                if (sessionId !== briefingSessionId) return;
                if (res.ok) {
                    const data = await res.json();
                    if (sessionId !== briefingSessionId) return;
                    const rawList = data.priceInfos || data.datas || [];
                    const parsed = rawList.map(it => {
                        const dt = String(it.localDate || it.localDateTime || it.dt || '');
                        const open = parseFloat(String(it.openPrice || it.open || 0).replace(/,/g, ''));
                        const high = parseFloat(String(it.highPrice || it.high || 0).replace(/,/g, ''));
                        const low = parseFloat(String(it.lowPrice || it.low || 0).replace(/,/g, ''));
                        const close = parseFloat(String(it.closePrice || it.close || 0).replace(/,/g, ''));
                        const volume = parseFloat(String(it.accumulatedTradingVolume || it.volume || 0).replace(/,/g, ''));
                        const frnRate = it.foreignRetentionRate !== undefined ? parseFloat(it.foreignRetentionRate) : null;
                        return { dt, open, high, low, close, volume, frnRate };
                    }).filter(c => c.close > 0 && c.high > 0 && c.low > 0);

                    if (parsed.length > 0) {
                        setBriefingCacheCapped(briefingChartCache, cacheKey, { ts: Date.now(), candles: parsed });
                        applyCandles(parsed, false);
                        return;
                    }
                }
            } catch (err) {
                if (err && err.name === 'AbortError') return;
                console.warn('Chart fetch failed:', err);
            }
            if (sessionId === briefingSessionId && tooltip) {
                tooltip.style.display = 'block';
                tooltip.textContent = '차트 데이터를 불러올 수 없습니다.';
            }
        }

        function computeAndRenderTargets(stock, candles) {
            if (!activeTargets) activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };
            const isCryptoKrw = String(stock && stock.code || '').trim().toUpperCase().startsWith('KRW-');
            const isUs = !isCryptoKrw && window.dajavataIsUsStock(stock);
            const fmt = (n) => window.dajavataFormatAssetPrice(n, { code: stock.code, isUs, isCryptoKrw });
            const roundPx = (v) => window.dajavataRoundAssetPrice(v, { code: stock.code, isUs, isCryptoKrw });
            const last = candles[candles.length - 1];
            const prev = candles.length >= 2 ? candles[candles.length - 2] : last;
            const curPrice = last ? last.close : (stock.current_price || 0);
            // [P1-12] ATR 결측 시 3.5% 가정 사용 여부를 명시적으로 기록·표시
            const rawAtr = calcATR(candles, 14);
            const atrEstimated = !(Number.isFinite(rawAtr) && rawAtr > 0);
            const atr = atrEstimated ? (curPrice * 0.035) : rawAtr;
            const rsi = calcWilderRSI(candles, 14);

            // 이동평균선 계산
            const sliceAvg = (n) => {
                const sub = candles.slice(-n);
                return sub.reduce((acc, c) => acc + c.close, 0) / (sub.length || 1);
            };
            const ma5 = sliceAvg(5);
            const ma20 = sliceAvg(20);
            const ma60 = sliceAvg(60);

            // 최근 15봉 스윙 저점/고점
            const recent15 = candles.slice(-15);
            const swingLow = Math.min(...recent15.map(c => c.low));
            const swingHigh = Math.max(...recent15.map(c => c.high));

            // 1차 지지선 & 손절가 & 목표가 산출
            const support = roundPx(Math.max(swingLow, curPrice - atr * 1.15));
            let stopLoss = roundPx(Math.min(curPrice * 0.965, Math.max(curPrice * 0.91, curPrice - atr * 1.7)));
            if (stopLoss >= curPrice) stopLoss = roundPx(curPrice * 0.96);

            const riskPerShare = Math.max(curPrice - stopLoss, curPrice * 0.03);
            const tp1 = roundPx(curPrice + riskPerShare * 2.0);
            const tp2 = roundPx(Math.max(swingHigh, curPrice + riskPerShare * 3.2));

            activeTargets.entry = curPrice;
            activeTargets.support = support;
            activeTargets.stop = stopLoss;
            activeTargets.tp1 = tp1;
            activeTargets.tp2 = tp2;
            activeTargets.atrEstimated = atrEstimated;

            const stopPct = curPrice > 0 ? (((stopLoss - curPrice) / curPrice) * 100).toFixed(2) : '0.00';
            const tp1Pct = curPrice > 0 ? (((tp1 - curPrice) / curPrice) * 100).toFixed(2) : '0.00';
            const tp2Pct = curPrice > 0 ? (((tp2 - curPrice) / curPrice) * 100).toFixed(2) : '0.00';

            // 거래량 폭발 배수 (최근 20일 평균 대비 당일 거래량 · 무거래/보합 완벽 방어)
            const recent20 = candles.slice(-20);
            const volSum = recent20.reduce((a, b) => a + (Number(b.volume) || 0), 0);
            const vol20 = candles.slice(-21, -1);
            const avgVol20 = vol20.length > 0 ? (vol20.reduce((a, b) => a + (Number(b.volume) || 0), 0) / vol20.length) : 0;
            const isZeroVol = (avgVol20 === 0 || volSum === 0);
            const volRatio = isZeroVol ? 0 : Math.round(((Number(last.volume) || 0) / avgVol20) * 100);

            const recentCloses = recent20.map(c => c.close);
            const isFlatPrice = recentCloses.length >= 2 && (Math.max(...recentCloses) === Math.min(...recentCloses));
            const isFlatOrHalted = isZeroVol || isFlatPrice || rsi === null;
            activeDaCtx.isFlatOrHalted = isFlatOrHalted;
            if (candles.length >= 20) {
                const maxHi = Math.max(...candles.map(c => Number(c.high || c.close || 0)));
                if (maxHi > 0) activeDaCtx.candles52High = maxHi;
            }
            if (candles.length >= 6) {
                const base5 = Number(candles[candles.length - 6].close || 0);
                if (base5 > 0 && curPrice > 0) activeDaCtx.recent5GainPct = ((curPrice - base5) / base5) * 100;
            }
            renderBriefingDevilsAdvocate(stock, briefingSessionId);

            const isAligned = !isFlatOrHalted && curPrice > ma20 && ma5 > ma20;
            let alignText;
            if (isFlatOrHalted || (ma5 === ma20 && ma20 === ma60) || volSum === 0) {
                alignText = '횡보 (보합/무거래)';
            } else if (ma5 > ma20 && ma20 > ma60) {
                alignText = '정배열 강세';
            } else if (ma5 < ma20 && ma20 < ma60) {
                alignText = '역배열';
            } else if (isAligned) {
                alignText = '단기 상승추세';
            } else if (curPrice < ma20 && curPrice >= support) {
                alignText = '눌림목 지지권';
            } else {
                alignText = '횡보/조정권';
            }

            // 상단 4개 타점 박스 업데이트
            document.getElementById('sb-val-entry').textContent = `${fmt(support)} ~ ${fmt(curPrice)}`;
            document.getElementById('sb-sub-entry').textContent = `1차 핵심 지지선: ${fmt(support)} (20일선 ${fmt(ma20)})`;

            document.getElementById('sb-val-stop').textContent = `${fmt(stopLoss)} (${stopPct}%)`;
            document.getElementById('sb-sub-stop').textContent = `이탈 시 추세 무효화 · 1주 손실폭 ${fmt(curPrice - stopLoss)}${atrEstimated ? ' · (ATR 결측 · 3.5% 가정 기준)' : ''}`;

            document.getElementById('sb-val-target').textContent = `1차 ${fmt(tp1)} (+${tp1Pct}%)`;
            document.getElementById('sb-sub-target').textContent = `2차 목표가: ${fmt(tp2)} (+${tp2Pct}%) · 손익비 1 : 2.0${atrEstimated ? ' (3.5% 가정)' : ''}`;

            const neglect52 = stock.neglect52 !== undefined ? Math.round(stock.neglect52) : '-';
            const rsiHtml = (rsi === null)
                ? `RSI <span style="color:#94a3b8">산출 불가 (무거래/보합)</span>`
                : `RSI <span style="color:${rsi >= 70 ? '#f87171' : (rsi <= 35 ? '#38bdf8' : '#34d399')}">${rsi.toFixed(1)}</span>`;
            const volHtml = isZeroVol
                ? `거래량 <span style="color:#94a3b8">0% (거래 없음)</span>`
                : `거래량 <span style="color:${volRatio >= 200 ? '#fbbf24' : '#e2e8f0'}">${volRatio}%</span>`;
            document.getElementById('sb-val-tech').innerHTML = `${rsiHtml} · ${volHtml}`;
            document.getElementById('sb-sub-tech').textContent = `${alignText} · 52주 바닥권 소외지수: ${neglect52}`;

            // 종합 기술적 관찰 배지 (무거래/정지 및 중립 YMYL 문구 준수)
            const verdictEl = document.getElementById('sb-verdict-badge');
            if (verdictEl) {
                verdictEl.style.cssText = '';
                verdictEl.classList.remove('sb-verdict-neutral', 'sb-verdict-hot', 'sb-verdict-bull', 'sb-verdict-oversold', 'sb-verdict-trend');
                if (isFlatOrHalted) {
                    verdictEl.textContent = '⏸️ 거래 정지 또는 무거래 보합 구간 — 기술적 지표 산출 제한';
                    verdictEl.classList.add('sb-verdict-neutral');
                } else if (rsi >= 74) {
                    verdictEl.textContent = '⚠️ 단기 과열 · 변동성 확대 관찰 (추격 유의)';
                    verdictEl.classList.add('sb-verdict-hot');
                } else if (isAligned && volRatio >= 150 && rsi >= 50 && rsi < 74) {
                    verdictEl.textContent = '🔥 수급·거래량 유입 강세 (돌파 및 눌림 관찰 구간)';
                    verdictEl.classList.add('sb-verdict-bull');
                } else if (rsi <= 38 || (stock.neglect52 !== undefined && stock.neglect52 <= 20)) {
                    verdictEl.textContent = '🛡️ 과매도 바닥 지지권 (지지선 이탈 여부 관찰)';
                    verdictEl.classList.add('sb-verdict-oversold');
                } else if (isAligned) {
                    verdictEl.textContent = '📈 이평선 지지 양호 (지지선 기준 추세 관찰)';
                    verdictEl.classList.add('sb-verdict-trend');
                } else {
                    verdictEl.textContent = '⏳ 박스권·조정 탐색 구간 (20일선 돌파·지지 여부 관찰)';
                    verdictEl.classList.add('sb-verdict-neutral');
                }
            }
        }

        function drawBriefingCanvas() {
            const canvas = document.getElementById('sb-chart-canvas');
            if (!canvas || !activeCandles || activeCandles.length === 0) return;
            if (!activeTargets) activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };

            const isLight = document.body.classList.contains('light-theme');
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();
            const W = rect.width || 800;
            const H = rect.height || 290;
            canvas.width = W * dpr;
            canvas.height = H * dpr;

            const ctx = canvas.getContext('2d');
            ctx.scale(dpr, dpr);

            // 배경 클리어 (다크/라이트/OLED 테마 대응)
            const isOledCanvas = !isLight && document.body.classList.contains('oled-black-theme');
            const isGlCanvas = document.body.classList.contains('global-colors-theme');
            ctx.fillStyle = isLight ? '#f8fafc' : (isOledCanvas ? '#000000' : '#090e1a');
            ctx.fillRect(0, 0, W, H);

            const padLeft = 12;
            const padRight = 86;
            const padTop = 16;
            const padBot = 24;
            const volH = 46;
            const priceH = H - padTop - padBot - volH - 8;
            const plotW = W - padLeft - padRight;

            const candles = activeCandles;
            const n = candles.length;

            const isCryptoCanvas = !!(activeStock && String(activeStock.code || '').trim().toUpperCase().startsWith('KRW-'));
            const isUsCanvas = !isCryptoCanvas && !!(activeStock && window.dajavataIsUsStock(activeStock));
            const fmtAxis = (v) => {
                if (isUsCanvas) return `$${Number(v || 0).toFixed(Math.abs(v) > 0 && Math.abs(v) < 1 ? 4 : 2)}`;
                if (isCryptoCanvas && Math.abs(v) > 0 && Math.abs(v) < 1000) {
                    const dec = Math.abs(v) < 0.1 ? 5 : (Math.abs(v) < 10 ? 4 : 2);
                    return Number(v).toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
                }
                return new Intl.NumberFormat('ko-KR').format(Math.round(v || 0));
            };

            // 가격 범위 산출 (타점 라인 포함)
            let minP = Math.min(...candles.map(c => c.low));
            let maxP = Math.max(...candles.map(c => c.high));
            if (activeTimeframe === 'dayCandle') {
                if (activeTargets.stop > 0) minP = Math.min(minP, activeTargets.stop * 0.99);
                if (activeTargets.tp1 > 0) maxP = Math.max(maxP, activeTargets.tp1 * 1.01);
            }
            const rangeP = Math.max(maxP - minP, minP * 0.02, isCryptoCanvas ? 1e-8 : (isUsCanvas ? 0.05 : 1));
            minP -= rangeP * 0.05;
            maxP += rangeP * 0.05;
            const finalRange = maxP - minP;

            const yOfPrice = (p) => padTop + (1 - (p - minP) / finalRange) * priceH;
            const maxVol = Math.max(...candles.map(c => c.volume || 0), 1);

            // 수평 그리드
            ctx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.08)';
            ctx.lineWidth = 1;
            for (let i = 0; i <= 4; i++) {
                const gy = padTop + (priceH / 4) * i;
                ctx.beginPath();
                ctx.moveTo(padLeft, gy);
                ctx.lineTo(padLeft + plotW, gy);
                ctx.stroke();

                const gp = maxP - (finalRange / 4) * i;
                ctx.fillStyle = isLight ? '#475569' : '#64748b';
                ctx.font = '10.5px sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(fmtAxis(gp), padLeft + plotW + 6, gy + 3);
            }

            // ICT 매물대/FVG 구름대 (최근 상승/하락 FVG 자동 감지)
            for (let i = 2; i < n; i++) {
                const c0 = candles[i - 2];
                const c2 = candles[i];
                const xStart = padLeft + ((i - 2) / n) * plotW;
                if (c2.low > c0.high && (c2.low - c0.high) / c0.high > 0.008) {
                    const yTop = yOfPrice(c2.low);
                    const yBot = yOfPrice(c0.high);
                    ctx.fillStyle = 'rgba(16, 185, 129, 0.09)';
                    ctx.fillRect(xStart, yTop, padLeft + plotW - xStart, Math.max(2, yBot - yTop));
                } else if (c2.high < c0.low && (c0.low - c2.high) / c0.low > 0.008) {
                    const yTop = yOfPrice(c0.low);
                    const yBot = yOfPrice(c2.high);
                    ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
                    ctx.fillRect(xStart, yTop, padLeft + plotW - xStart, Math.max(2, yBot - yTop));
                }
            }

            // 캔들 및 거래량 그리기
            const stepX = plotW / n;
            const candleW = Math.max(2, Math.min(12, stepX * 0.72));
            const volBaseY = H - padBot;

            const upCandleCol = isGlCanvas ? '#10b981' : '#ef4444';
            const dnCandleCol = isGlCanvas ? '#ef4444' : '#3b82f6';
            const upVolCol = isGlCanvas ? 'rgba(16, 185, 129, 0.42)' : 'rgba(239, 68, 68, 0.42)';
            const dnVolCol = isGlCanvas ? 'rgba(239, 68, 68, 0.42)' : 'rgba(59, 130, 246, 0.42)';
            for (let i = 0; i < n; i++) {
                const c = candles[i];
                const cx = padLeft + (i + 0.5) * stepX;
                const isUp = c.close >= c.open;
                const color = isUp ? upCandleCol : dnCandleCol;

                // 심지
                ctx.strokeStyle = color;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(cx, yOfPrice(c.high));
                ctx.lineTo(cx, yOfPrice(c.low));
                ctx.stroke();

                // 몸통
                const yOpen = yOfPrice(c.open);
                const yClose = yOfPrice(c.close);
                const bodyTop = Math.min(yOpen, yClose);
                const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
                ctx.fillStyle = color;
                ctx.fillRect(cx - candleW / 2, bodyTop, candleW, bodyH);

                // 거래량 바
                const vh = ((c.volume || 0) / maxVol) * (volH - 4);
                ctx.fillStyle = isUp ? upVolCol : dnVolCol;
                ctx.fillRect(cx - candleW / 2, volBaseY - vh, candleW, vh);
            }

            // 이동평균선 (5, 20, 60)
            const drawMA = (period, strokeColor) => {
                ctx.strokeStyle = strokeColor;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                let started = false;
                for (let i = 0; i < n; i++) {
                    if (i + 1 < period) continue;
                    let sum = 0;
                    for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
                    const avg = sum / period;
                    const cx = padLeft + (i + 0.5) * stepX;
                    const cy = yOfPrice(avg);
                    if (!started) {
                        ctx.moveTo(cx, cy);
                        started = true;
                    } else {
                        ctx.lineTo(cx, cy);
                    }
                }
                ctx.stroke();
            };
            drawMA(5, '#f59e0b');
            drawMA(20, '#ec4899');
            drawMA(60, '#10b981');

            // 타점 수평 가이드라인 (일봉 기준 또는 가격 범위 내일 때)
            const drawPriceLine = (price, label, color, dash = [4, 4]) => {
                if (!price || price < minP || price > maxP) return;
                const py = yOfPrice(price);
                ctx.save();
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.2;
                ctx.setLineDash(dash);
                ctx.beginPath();
                ctx.moveTo(padLeft, py);
                ctx.lineTo(padLeft + plotW, py);
                ctx.stroke();
                ctx.setLineDash([]);

                // 우측 라벨 태그
                ctx.fillStyle = color;
                ctx.fillRect(padLeft + plotW + 2, py - 8, padRight - 4, 16);
                ctx.fillStyle = isLight ? '#ffffff' : '#090e1a';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(label, padLeft + plotW + (padRight / 2), py + 3.5);
                ctx.restore();
            };

            const fmtCompact = (p) => fmtAxis(p);
            drawPriceLine(activeTargets.tp1, `TP1 ${fmtCompact(activeTargets.tp1)}`, isLight ? '#059669' : '#34d399', [4, 3]);
            drawPriceLine(activeTargets.support, `지지 ${fmtCompact(activeTargets.support)}`, isLight ? '#0284c7' : '#38bdf8', [3, 3]);
            drawPriceLine(activeTargets.stop, `손절 ${fmtCompact(activeTargets.stop)}`, isLight ? '#dc2626' : '#f87171', [4, 3]);

            // X축 날짜/시간 라벨
            ctx.fillStyle = isLight ? '#475569' : '#64748b';
            ctx.font = '10.5px sans-serif';
            ctx.textAlign = 'center';
            const stepLabel = Math.max(1, Math.floor(n / 6));
            for (let i = 0; i < n; i += stepLabel) {
                const rawDt = candles[i].dt;
                let lbl = rawDt;
                if (rawDt.length >= 12 && activeTimeframe !== 'dayCandle' && activeTimeframe !== 'weekCandle') {
                    lbl = `${rawDt.slice(4, 6)}.${rawDt.slice(6, 8)} ${rawDt.slice(8, 10)}:${rawDt.slice(10, 12)}`;
                } else if (rawDt.length >= 8) {
                    lbl = `${rawDt.slice(4, 6)}.${rawDt.slice(6, 8)}`;
                }
                const cx = padLeft + (i + 0.5) * stepX;
                ctx.fillText(lbl, cx, H - 7);
            }

            // 마우스 오버 크로스헤어 & 상단 툴팁 업데이트
            const targetIdx = (hoverIndex >= 0 && hoverIndex < n) ? hoverIndex : (n - 1);
            const hc = candles[targetIdx];
            const prevC = targetIdx > 0 ? candles[targetIdx - 1] : hc;
            const rawChgNum = prevC.close > 0 ? (((hc.close - prevC.close) / prevC.close) * 100) : 0;
            const normChgNum = Math.abs(rawChgNum) < 0.005 ? 0 : rawChgNum;
            const chgPctStr = `${normChgNum > 0 ? '+' : ''}${normChgNum.toFixed(2)}%`;
            const fmtVol = (v) => new Intl.NumberFormat('ko-KR').format(Math.round(v || 0));

            if (hoverIndex >= 0 && hoverIndex < n) {
                const hx = padLeft + (hoverIndex + 0.5) * stepX;
                ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.25)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(hx, padTop);
                ctx.lineTo(hx, H - padBot);
                ctx.stroke();
            }

            const tooltip = document.getElementById('sb-chart-tooltip');
            if (tooltip && hc) {
                const dtStr = hc.dt.length >= 12 && activeTimeframe !== 'dayCandle' && activeTimeframe !== 'weekCandle'
                    ? `${hc.dt.slice(0, 4)}.${hc.dt.slice(4, 6)}.${hc.dt.slice(6, 8)} ${hc.dt.slice(8, 10)}:${hc.dt.slice(10, 12)}`
                    : (hc.dt.length >= 8 ? `${hc.dt.slice(0, 4)}.${hc.dt.slice(4, 6)}.${hc.dt.slice(6, 8)}` : hc.dt);
                const frnStr = hc.frnRate != null && !isNaN(hc.frnRate) ? ` · 외인 ${hc.frnRate.toFixed(2)}%` : '';
                const closeSuffix = isUsCanvas ? '' : '원';
                tooltip.style.display = 'block';
                tooltip.innerHTML = `<b>${dtStr}</b> &nbsp; 시: ${fmtAxis(hc.open)} &nbsp; 고: <span style="color:var(--pos)">${fmtAxis(hc.high)}</span> &nbsp; 저: <span style="color:var(--neg)">${fmtAxis(hc.low)}</span> &nbsp; 종: <b>${fmtAxis(hc.close)}${closeSuffix} (${chgPctStr})</b> &nbsp; 거래량: ${fmtVol(hc.volume)}${frnStr}`;
            }
        }

        // 소속 테마 & 대장주 순위 렌더링
        async function renderThemeLeadership(stock, sessionId = briefingSessionId) {
            const chipsEl = document.getElementById('sb-theme-chips');
            const badgeEl = document.getElementById('sb-theme-count-badge');
            if (!chipsEl) return;

            const store = await getThemeDetailsStore();
            if (sessionId !== briefingSessionId) return;
            if (!store) {
                chipsEl.innerHTML = `<span style="color:#64748b; font-size:12.5px;">소속 테마 정보를 불러올 수 없습니다.</span>`;
                return;
            }

            const matchedThemes = [];
            Object.entries(store).forEach(([themeName, stockArr]) => {
                if (!Array.isArray(stockArr)) return;
                const foundIdx = stockArr.findIndex(s => s.code === stock.code || s.name === stock.name);
                if (foundIdx !== -1) {
                    const sorted = [...stockArr].sort((a, b) => (b.day1 || 0) - (a.day1 || 0));
                    const rank = sorted.findIndex(s => s.code === stock.code || s.name === stock.name) + 1;
                    const leader = sorted[0];
                    const avgDay1 = stockArr.reduce((acc, s) => acc + (s.day1 || 0), 0) / (stockArr.length || 1);
                    matchedThemes.push({
                        themeName,
                        rank,
                        total: stockArr.length,
                        avgDay1,
                        leader,
                        selfDay1: stockArr[foundIdx] && stockArr[foundIdx].day1 != null ? Number(stockArr[foundIdx].day1) : null
                    });
                }
            });

            matchedThemes.sort((a, b) => a.rank - b.rank || b.avgDay1 - a.avgDay1);
            activeDaCtx.matchedThemes = matchedThemes;
            renderBriefingDevilsAdvocate(stock, sessionId);
            if (badgeEl) {
                badgeEl.textContent = matchedThemes.length > 0
                    ? `총 ${matchedThemes.length}개 핵심 테마 편입 (대장주 여부 즉시 판별)`
                    : `개별 이슈/독립 종목 (집계된 테마 없음)`;
            }

            if (matchedThemes.length === 0) {
                chipsEl.innerHTML = `<div style="color:#94a3b8; font-size:12.5px; padding:6px 0;">현재 네이버 테마 분류에 중복 편입된 테마가 없는 개별 모멘텀 종목입니다.</div>`;
                return;
            }

            chipsEl.innerHTML = matchedThemes.map(t => {
                const isLeader = t.rank === 1;
                const isSecond = t.rank === 2;
                const rankBadge = isLeader
                    ? `<span style="background:rgba(245,158,11,0.2); color:#fbbf24; border:1px solid rgba(245,158,11,0.5); padding:1px 7px; border-radius:4px; font-size:11px; font-weight:800;">👑 테마 내 1위 대장주</span>`
                    : (isSecond
                        ? `<span style="background:rgba(56,189,248,0.18); color:#38bdf8; border:1px solid rgba(56,189,248,0.4); padding:1px 7px; border-radius:4px; font-size:11px; font-weight:800;">🥈 2위 부대장 (${t.rank}/${t.total})</span>`
                        : `<span style="background:rgba(148,163,184,0.15); color:#cbd5e1; padding:1px 6px; border-radius:4px; font-size:11px; font-weight:700;">테마 내 ${t.rank}위 / ${t.total}종목</span>`);
                const avgCls = t.avgDay1 >= 0 ? 'text-up' : 'text-down';
                const avgSign = t.avgDay1 > 0 ? '+' : '';
                const leaderDay1 = t.leader && t.leader.day1 !== undefined ? `${t.leader.day1 > 0 ? '+' : ''}${Number(t.leader.day1).toFixed(2)}%` : '';

                return `
                    <div class="sb-theme-card">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                            <a href="#" class="sb-jump-theme" data-theme="${escapeHtml(t.themeName)}" style="color:#ffffff; font-weight:800; font-size:13px; text-decoration:none;">
                                #${escapeHtml(t.themeName)} <span class="${avgCls}" style="font-size:12px;">(${avgSign}${t.avgDay1.toFixed(2)}%)</span>
                            </a>
                            ${rankBadge}
                        </div>
                        <div style="font-size:11.5px; color:#94a3b8; margin-top:3px;">
                            ${isLeader
                                ? `<span style="color:#fbbf24;">★ 현재 이 테마의 1등 주도주(대장주)입니다!</span>`
                                : `현재 1등 대장주: <a href="#" class="sb-jump-stock" data-code="${t.leader.code}" style="color:#60a5fa; font-weight:700; text-decoration:underline;">${escapeHtml(t.leader.name)} (${leaderDay1})</a>`
                            }
                        </div>
                    </div>
                `;
            }).join('');

            // 테마 클릭 시 해당 테마 상세로 이동
            chipsEl.querySelectorAll('.sb-jump-theme').forEach(link => {
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    const tName = link.getAttribute('data-theme');
                    closeBriefingModal();
                    if (tName) loadThemeDetails(tName);
                });
            });

            // 대장주 클릭 시 해당 대장주 브리핑으로 즉시 전환
            chipsEl.querySelectorAll('.sb-jump-stock').forEach(link => {
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    const code = link.getAttribute('data-code');
                    const found = (window.allStocks || []).find(s => s.code === code) || { code, name: link.textContent.split('(')[0].trim() };
                    window.openStockBriefingModal(found);
                });
            });
        }

        // 일봉 캔들의 외인소진율/거래량 기반 폴백 수급 표 (미국주식은 $ 기반 일별 시세·거래량 추이로 깔끔 렌더링)
        function renderChartFallbackFlowsIfNeeded(candles) {
            const tbodyEl = document.getElementById('sb-flow-tbody');
            if (!tbodyEl || tbodyEl.getAttribute('data-loaded') === 'true') return;
            const isUs = !!(activeStock && window.dajavataIsUsStock(activeStock));
            const tableEl = tbodyEl.closest('table');
            const theadRow = tableEl && tableEl.querySelector('thead tr');
            const recent = candles.slice(-6).reverse();
            const fmtInt = (n) => new Intl.NumberFormat('ko-KR').format(Math.round(n || 0));
            const fmtUsd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

            if (isUs) {
                if (theadRow) {
                    theadRow.innerHTML = '<th>일자</th><th>종가 ($)</th><th>등락률</th><th>시가 ($)</th><th>고가 ($)</th><th>저가 ($)</th><th>거래량</th>';
                }
                const flowBadge = document.getElementById('sb-flow-summary-badge');
                if (flowBadge) {
                    flowBadge.textContent = '미국주식 일별 시세·거래량 추이';
                    flowBadge.style.color = '';
                    flowBadge.classList.remove('sb-flow-neutral', 'sb-flow-both', 'sb-flow-frn', 'sb-flow-org', 'sb-flow-sell');
                    flowBadge.classList.add('sb-flow-frn');
                }
                tbodyEl.innerHTML = recent.map((c, idx) => {
                    const prev = recent[idx + 1] || c;
                    const chgPct = prev.close > 0 ? (((c.close - prev.close) / prev.close) * 100) : 0;
                    const chgCls = chgPct > 0 ? 'pos' : (chgPct < 0 ? 'neg' : '');
                    const chgSign = chgPct > 0 ? '+' : '';
                    const dtFmt = c.dt.length >= 8 ? `${c.dt.slice(4, 6)}.${c.dt.slice(6, 8)}` : c.dt;
                    return `
                        <tr>
                            <td>${dtFmt}</td>
                            <td style="color:#fff; font-weight:700;">${fmtUsd(c.close)}</td>
                            <td><span class="${chgCls}" style="font-weight:700;">${chgSign}${chgPct.toFixed(2)}%</span></td>
                            <td>${fmtUsd(c.open)}</td>
                            <td style="color:#f87171;">${fmtUsd(c.high)}</td>
                            <td style="color:#60a5fa;">${fmtUsd(c.low)}</td>
                            <td>${fmtInt(c.volume)}</td>
                        </tr>
                    `;
                }).join('');
                return;
            }

            if (theadRow) {
                theadRow.innerHTML = '<th>일자</th><th>종가</th><th>외국인 순매수</th><th>기관 순매수</th><th>개인 순매수</th><th>외인보유율</th><th>거래량</th>';
            }
            tbodyEl.innerHTML = recent.map((c, idx) => {
                const prev = recent[idx + 1] || c;
                const frnDiff = (c.frnRate != null && prev.frnRate != null) ? (c.frnRate - prev.frnRate) : 0;
                const frnDiffStr = frnDiff > 0 ? `<span class="pos">+${frnDiff.toFixed(2)}%p 유입</span>` : (frnDiff < 0 ? `<span class="neg">${frnDiff.toFixed(2)}%p 이탈</span>` : `<span style="color:#94a3b8;">보합</span>`);
                const dtFmt = c.dt.length >= 8 ? `${c.dt.slice(4, 6)}.${c.dt.slice(6, 8)}` : c.dt;
                return `
                    <tr>
                        <td>${dtFmt}</td>
                        <td style="color:#fff; font-weight:700;">${fmtInt(c.close)}원</td>
                        <td>${frnDiffStr}</td>
                        <td style="color:#94a3b8;">집계중</td>
                        <td style="color:#94a3b8;">집계중</td>
                        <td>${c.frnRate != null ? c.frnRate.toFixed(2) + '%' : '-'}</td>
                        <td>${fmtInt(c.volume)}</td>
                    </tr>
                `;
            }).join('');
        }

        // 수급·투자지표·뉴스·리포트 종합 로드 (백엔드 API + 브라우저 프록시 하이브리드 + 세션/캐시 보호)
        async function loadStockBriefingDetails(stock, sessionId = briefingSessionId) {
            const tbodyEl = document.getElementById('sb-flow-tbody');
            const flowBadge = document.getElementById('sb-flow-summary-badge');
            const metricsBar = document.getElementById('sb-key-metrics-bar');
            const newsListEl = document.getElementById('sb-news-list');
            const researchBox = document.getElementById('sb-research-box');

            // 기본 펀더멘털 바 먼저 표시
            const fmt = (n) => new Intl.NumberFormat('ko-KR').format(Math.round(n || 0));
            let marcapStr = '-';
            if (stock.marcap) {
                const jo = Math.floor(stock.marcap / 1000000000000);
                const eok = Math.floor((stock.marcap % 1000000000000) / 100000000);
                marcapStr = jo > 0 ? `${jo}조 ${eok}억` : `${eok}억원`;
            }
            if (metricsBar) {
                metricsBar.innerHTML = `
                    <div style="background:rgba(30,41,59,0.6); padding:7px 10px; border-radius:7px;">
                        <div style="font-size:11px; color:#94a3b8;">시가총액</div>
                        <div style="font-size:13px; font-weight:800; color:#fff;" id="sb-m-marcap">${marcapStr}</div>
                    </div>
                    <div style="background:rgba(30,41,59,0.6); padding:7px 10px; border-radius:7px;">
                        <div style="font-size:11px; color:#94a3b8;">당일 거래대금</div>
                        <div style="font-size:13px; font-weight:800; color:#38bdf8;" id="sb-m-trval">집계중</div>
                    </div>
                    <div style="background:rgba(30,41,59,0.6); padding:7px 10px; border-radius:7px;">
                        <div style="font-size:11px; color:#94a3b8;">PER / PBR</div>
                        <div style="font-size:13px; font-weight:800; color:#fff;" id="sb-m-perpbr">${stock.PER ? stock.PER.toFixed(1) + '배' : '-'} / ${stock.PBR ? stock.PBR.toFixed(2) + '배' : '-'}</div>
                    </div>
                    <div style="background:rgba(30,41,59,0.6); padding:7px 10px; border-radius:7px;">
                        <div style="font-size:11px; color:#94a3b8;">목표주가 컨센서스</div>
                        <div style="font-size:13px; font-weight:800; color:#34d399;" id="sb-m-target">조회중</div>
                    </div>
                `;
            }

            let briefingData = null;
            const cachedDet = briefingDetailCache.get(stock.code);
            if (cachedDet && (Date.now() - cachedDet.ts) < BRIEFING_CACHE_TTL_MS) {
                briefingData = cachedDet.data;
            }

            if (!briefingData) {
                if (briefingAbortCtrl) { try { briefingAbortCtrl.abort(); } catch (e) {} }
                briefingAbortCtrl = new AbortController();

                // 1차: 백엔드 /api/stocks/briefing/{code} 호출
                try {
                    const res = await fetch(`${API_BASE}/api/stocks/briefing/${stock.code}`, {
                        cache: 'no-cache',
                        signal: briefingAbortCtrl.signal
                    });
                    if (sessionId !== briefingSessionId) return;
                    if (res.ok) {
                        briefingData = await res.json();
                    }
                } catch (e) {
                    if (e && e.name === 'AbortError') return;
                }
                if (sessionId !== briefingSessionId) return;
            }

            // 2차: 국내 종목이면서 백엔드 미배포 시에만 브라우저 CORS 프록시로 네이버 모바일 API 직접 조회 (미국 종목 및 업비트 KRW-* 코인은 절대 네이버 국내 API 호출 금지)
            const isCryptoCodeForProxy = String(stock.code || '').trim().toUpperCase().startsWith('KRW-');
            const isKrCodeForProxy = !window.dajavataIsUsStock(stock) && !isCryptoCodeForProxy;
            if (isKrCodeForProxy && (!briefingData || (!briefingData.dealTrends?.length && !briefingData.news?.length))) {
                const fetchViaProxy = async (targetUrl) => {
                    const proxies = [
                        `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
                        `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`
                    ];
                    for (const pUrl of proxies) {
                        const pCtrl = new AbortController();
                        const pTimer = setTimeout(() => pCtrl.abort(), 6000);
                        try {
                            const r = await fetch(pUrl, { signal: pCtrl.signal });
                            if (r.ok) return await r.json();
                        } catch (err) {
                        } finally {
                            clearTimeout(pTimer);
                        }
                    }
                    return null;
                };

                const [integJson, newsJson] = await Promise.all([
                    fetchViaProxy(`https://m.stock.naver.com/api/stock/${stock.code}/integration`),
                    fetchViaProxy(`https://m.stock.naver.com/api/news/stock/${stock.code}?pageSize=6&page=1`)
                ]);

                if (integJson || newsJson) {
                    const infoMap = {};
                    if (integJson && Array.isArray(integJson.totalInfos)) {
                        integJson.totalInfos.forEach(it => {
                            const k = it.code || it.key;
                            if (k) infoMap[k] = { label: it.key || k, value: it.value };
                        });
                    }
                    const newsItems = [];
                    if (Array.isArray(newsJson)) {
                        newsJson.forEach(grp => {
                            (grp.items || []).forEach(it => {
                                if (newsItems.length >= 6) return;
                                const dtRaw = String(it.datetime || '');
                                const dtFmt = dtRaw.length >= 12 ? `${dtRaw.slice(4, 6)}.${dtRaw.slice(6, 8)} ${dtRaw.slice(8, 10)}:${dtRaw.slice(10, 12)}` : dtRaw;
                                const oid = it.officeId || '';
                                const aid = it.articleId || '';
                                newsItems.push({
                                    title: it.titleFull || it.title || '',
                                    office: it.officeName || '',
                                    datetime: dtFmt,
                                    url: it.mobileNewsUrl || (oid && aid ? `https://n.news.naver.com/mnews/article/${oid}/${aid}` : '#')
                                });
                            });
                        });
                    }
                    const prevBrief = briefingData || {};
                    briefingData = {
                        ...prevBrief,
                        code: stock.code,
                        name: (integJson && integJson.stockName) || prevBrief.name || stock.name,
                        market: prevBrief.market || 'KRX',
                        totalInfos: Object.keys(infoMap).length ? infoMap : (prevBrief.totalInfos || {}),
                        dealTrends: (integJson && integJson.dealTrendInfos) ? integJson.dealTrendInfos.slice(0, 7) : (prevBrief.dealTrends || []),
                        consensus: (integJson && integJson.consensusInfo) || prevBrief.consensus || {},
                        researches: (integJson && integJson.researches) ? integJson.researches.slice(0, 4) : (prevBrief.researches || []),
                        news: newsItems.length ? newsItems : (prevBrief.news || [])
                    };
                }
            }

            if (sessionId !== briefingSessionId) return;
            if (briefingData) {
                setBriefingCacheCapped(briefingDetailCache, stock.code, { ts: Date.now(), data: briefingData });
                // 네이버 실시간 체결가 및 등락률로 모달 상단 및 당일 캔들 즉시 동기화
                const ti = briefingData.totalInfos || {};
                const rawClose = briefingData.closePrice || (ti.now && ti.now.value) || (ti.closePrice && ti.closePrice.value);
                const rawRatio = briefingData.fluctuationsRatio || (ti.fluctuationsRatio && ti.fluctuationsRatio.value);
                if (rawClose) {
                    const liveP = parseFloat(String(rawClose).replace(/[^0-9.\-]/g, ''));
                    const liveR = rawRatio != null ? parseFloat(String(rawRatio).replace(/[^0-9.\-+]/g, '')) : null;
                    if (!isNaN(liveP) && liveP > 0) {
                        stock.current_price = liveP;
                        if (liveR != null && !isNaN(liveR)) stock.day1 = liveR;
                        updateModalHeroPrice(liveP, (liveR != null && !isNaN(liveR)) ? liveR : stock.day1, stock.day3);

                        // 일봉 모드이고 오늘 날짜 캔들이라면, 실시간 체결가로 캔들 종가 및 지지/저항/손절 라인 동기화
                        if (activeTimeframe === 'dayCandle' && activeCandles && activeCandles.length > 0) {
                            const lastCandle = activeCandles[activeCandles.length - 1];
                            lastCandle.close = liveP;
                            if (liveP > lastCandle.high) lastCandle.high = liveP;
                            if (liveP < lastCandle.low) lastCandle.low = liveP;
                            computeAndRenderTargets(stock, activeCandles);
                            drawBriefingCanvas();
                        }
                    }
                }
            }

            if (!briefingData) return;

            // 시장 배지 업데이트
            if (briefingData.market && briefingData.market !== 'KRX') {
                if (!activeTargets) activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };
                activeTargets.market = briefingData.market;
                const mBadge = document.getElementById('sb-market-badge');
                if (mBadge) mBadge.textContent = briefingData.market;
            }

            // 핵심 지표 바 업데이트 + US/KR 펀더멘털 activeStock 동기화 (H-09)
            const ti = briefingData.totalInfos || {};
            const parseBriefNum = (entry) => {
                if (!entry || entry.value == null) return null;
                const cleaned = String(entry.value).replace(/[^0-9.\-]/g, '');
                if (!cleaned) return null;
                const n = Number(cleaned);
                return Number.isFinite(n) ? n : null;
            };
            let fundUpdated = false;
            const parsedPer = parseBriefNum(ti.per);
            const parsedPbr = parseBriefNum(ti.pbr);
            const parsedHigh52 = parseBriefNum(ti.highPriceOf52Weeks);
            if (parsedPer !== null) {
                stock.PER = parsedPer;
                if (activeStock && activeStock.code === stock.code) activeStock.PER = parsedPer;
                fundUpdated = true;
            }
            if (parsedPbr !== null) {
                stock.PBR = parsedPbr;
                if (activeStock && activeStock.code === stock.code) activeStock.PBR = parsedPbr;
                fundUpdated = true;
            }
            if (parsedHigh52 !== null && parsedHigh52 > 0) {
                stock.high52Price = parsedHigh52;
                if (activeStock && activeStock.code === stock.code) activeStock.high52Price = parsedHigh52;
                fundUpdated = true;
            }
            if (fundUpdated && sessionId === briefingSessionId) {
                refreshBriefingThesisBtn(stock);
                renderBriefingDevilsAdvocate(stock, sessionId);
            }
            if (document.getElementById('sb-m-trval')) {
                if (ti.accumulatedTradingValue && ti.accumulatedTradingValue.value) {
                    document.getElementById('sb-m-trval').textContent = ti.accumulatedTradingValue.value;
                } else if (ti.highPriceOf52Weeks && ti.lowPriceOf52Weeks) {
                    document.getElementById('sb-m-trval').textContent = `${ti.lowPriceOf52Weeks.value} ~ ${ti.highPriceOf52Weeks.value}`;
                } else if (!isKrCodeForProxy) {
                    document.getElementById('sb-m-trval').textContent = '-';
                }
            }
            if (ti.marketValue && document.getElementById('sb-m-marcap')) {
                document.getElementById('sb-m-marcap').textContent = ti.marketValue.value || marcapStr;
            }
            if ((ti.per || ti.pbr) && document.getElementById('sb-m-perpbr')) {
                const perStr = (ti.per && ti.per.value) ? String(ti.per.value).trim() : (stock.PER ? stock.PER.toFixed(1) + '배' : '-');
                const pbrStr = (ti.pbr && ti.pbr.value) ? String(ti.pbr.value).trim() : (stock.PBR ? stock.PBR.toFixed(2) + '배' : '-');
                document.getElementById('sb-m-perpbr').textContent = `${perStr} / ${pbrStr}`;
            }
            const cnsTarget = briefingData.consensus && briefingData.consensus.priceTargetMean;
            if (document.getElementById('sb-m-target')) {
                const cnsStr = cnsTarget ? String(cnsTarget).trim() : '';
                const hasUnit = cnsStr.startsWith('$') || cnsStr.endsWith('원');
                document.getElementById('sb-m-target').textContent = cnsStr ? (hasUnit ? cnsStr : `${cnsStr}원`) : '컨센서스 없음';
            }

            // 투자자별 매매동향 표 렌더링
            const trends = briefingData.dealTrends || [];
            if (trends.length > 0 && tbodyEl) {
                tbodyEl.setAttribute('data-loaded', 'true');
                let frnSum = 0, orgSum = 0;
                const parseQty = (s) => parseInt(String(s || '0').replace(/,/g, ''), 10) || 0;
                const fmtSigned = (rawStr) => {
                    const v = parseQty(rawStr);
                    const cls = v > 0 ? 'pos' : (v < 0 ? 'neg' : '');
                    const sign = v > 0 && !String(rawStr).startsWith('+') ? '+' : '';
                    return `<span class="${cls}" style="font-weight:700;">${sign}${escapeHtml(rawStr || '0')}</span>`;
                };

                tbodyEl.innerHTML = trends.slice(0, 6).map(d => {
                    const bz = String(d.bizdate || '');
                    const dtStr = bz.length === 8 ? `${bz.slice(4, 6)}.${bz.slice(6, 8)}` : bz;
                    frnSum += parseQty(d.foreignerPureBuyQuant);
                    orgSum += parseQty(d.organPureBuyQuant);
                    const closeDisplay = d.closePrice
                        ? (String(d.closePrice).startsWith('$') || String(d.closePrice).endsWith('원') ? String(d.closePrice) : `${d.closePrice}원`)
                        : '-';
                    return `
                        <tr>
                            <td>${escapeHtml(dtStr)}</td>
                            <td style="color:#fff; font-weight:700;">${escapeHtml(closeDisplay)}</td>
                            <td>${fmtSigned(d.foreignerPureBuyQuant)}</td>
                            <td>${fmtSigned(d.organPureBuyQuant)}</td>
                            <td>${fmtSigned(d.individualPureBuyQuant)}</td>
                            <td>${escapeHtml(d.foreignerHoldRatio || '-')}</td>
                            <td style="color:#cbd5e1;">${escapeHtml(d.accumulatedTradingVolume || '-')}</td>
                        </tr>
                    `;
                }).join('');

                activeDaCtx.frnNet = frnSum;
                activeDaCtx.orgNet = orgSum;
                if (flowBadge) {
                    flowBadge.style.color = '';
                    flowBadge.classList.remove('sb-flow-neutral', 'sb-flow-both', 'sb-flow-frn', 'sb-flow-org', 'sb-flow-sell');
                    if (frnSum === 0 && orgSum === 0) {
                        flowBadge.textContent = '⏸️ 수급 중립 (거래 없음)';
                        flowBadge.classList.add('sb-flow-neutral');
                    } else if (frnSum > 0 && orgSum > 0) {
                        flowBadge.textContent = '🔥 최근 외인·기관 동반 쌍끌이 순매수 유입!';
                        flowBadge.classList.add('sb-flow-both');
                    } else if (frnSum > 0) {
                        flowBadge.textContent = '📈 최근 외국인 누적 순매수 우위';
                        flowBadge.classList.add('sb-flow-frn');
                    } else if (orgSum > 0) {
                        flowBadge.textContent = '🏛️ 최근 기관 누적 순매수 우위';
                        flowBadge.classList.add('sb-flow-org');
                    } else {
                        flowBadge.textContent = '⚠️ 최근 외인·기관 차익실현 매도 우위 (수급 확인 필요)';
                        flowBadge.classList.add('sb-flow-sell');
                    }
                }
            }

            // [v150 P1-14] Always update briefing cache & 5-axis Scorecard (even when dealTrends=[] on US stocks)
            window._lastBriefingApiData = briefingData;
            renderBriefingDevilsAdvocate(stock, sessionId);
            if (window.DajavataScorecard && typeof window.DajavataScorecard.renderInto === 'function') {
                window.DajavataScorecard.renderInto(document.getElementById('sb-scorecard-slot'), stock, {
                    candles: activeCandles,
                    briefingData,
                    daCtx: activeDaCtx
                });
            }

            // [v158 A-01 / A-02] Render US Wall-Street Consensus & Options OR KR Peer Relative Valuation strip
            if (researchBox) {
                let quantIntelHtml = '';
                const usCns = briefingData.analystConsensus;
                const usOpt = briefingData.optionsSnapshot;
                const krVal = briefingData.sectorValuation;
                if ((usCns && Object.keys(usCns).length > 0) || (usOpt && Object.keys(usOpt).length > 0)) {
                    const chips = [];
                    const tgtNum = usCns ? Number(usCns.targetMean) : NaN;
                    const upNum = usCns && usCns.upsidePct != null ? Number(usCns.upsidePct) : NaN;
                    const fwdNum = usCns ? Number(usCns.forwardPe) : NaN;
                    const ma200Num = usCns && usCns.ma200GapPct != null ? Number(usCns.ma200GapPct) : NaN;
                    const pcrNum = usOpt && usOpt.putCallOiRatio != null ? Number(usOpt.putCallOiRatio) : NaN;
                    const ivNum = usOpt && usOpt.atmIvPct != null ? Number(usOpt.atmIvPct) : NaN;
                    if (Number.isFinite(tgtNum) && tgtNum > 0) {
                        const upStr = Number.isFinite(upNum) ? ` (${upNum >= 0 ? '+' : ''}${upNum.toFixed(1)}%)` : '';
                        chips.push(`<span class="sb-qi-chip">🎯 월가 목표가 <b>$${escapeHtml(tgtNum.toLocaleString())}</b>${escapeHtml(upStr)}</span>`);
                    }
                    if (Number.isFinite(fwdNum) && fwdNum > 0) chips.push(`<span class="sb-qi-chip">📊 Fwd PER <b>${escapeHtml(fwdNum.toFixed(1))}배</b></span>`);
                    if (Number.isFinite(ma200Num)) chips.push(`<span class="sb-qi-chip">📈 200일선 이격 <b>${ma200Num >= 0 ? '+' : ''}${escapeHtml(ma200Num.toFixed(1))}%</b></span>`);
                    if (Number.isFinite(pcrNum)) chips.push(`<span class="sb-qi-chip">⚖️ 옵션 P/C OI <b>${escapeHtml(pcrNum.toFixed(2))}</b>${usOpt.sentiment ? ` · ${escapeHtml(usOpt.sentiment)}` : ''}</span>`);
                    if (Number.isFinite(ivNum) && ivNum > 0) chips.push(`<span class="sb-qi-chip">🌊 ATM 내재변동성(IV) <b>${escapeHtml(ivNum.toFixed(1))}%</b></span>`);
                    if (chips.length) {
                        quantIntelHtml = `<div id="sb-us-consensus-strip" class="sb-quant-intel-strip"><div class="sb-qi-title">🌐 월가 컨센서스 · 옵션 심리지표${usOpt && usOpt.expiry ? ` (만기 ${escapeHtml(usOpt.expiry)})` : ''}</div><div class="sb-qi-chips">${chips.join('')}</div></div>`;
                    }
                } else if (krVal && (krVal.sectorMedianPer || krVal.sectorMedianPbr)) {
                    const chips = [];
                    const peerCnt = Number.isFinite(Number(krVal.peerCount)) ? Math.max(0, Math.round(Number(krVal.peerCount))) : 0;
                    const stPerN = Number(krVal.stockPer), medPerN = Number(krVal.sectorMedianPer);
                    const stPbrN = Number(krVal.stockPbr), medPbrN = Number(krVal.sectorMedianPbr);
                    chips.push(`<span class="sb-qi-chip">🏷️ <b>${escapeHtml(krVal.verdict || '업종 평균')}</b> (${escapeHtml(krVal.sectorName || '동일 테마')} ${peerCnt}종목)</span>`);
                    if (Number.isFinite(stPerN) && stPerN > 0 && Number.isFinite(medPerN) && medPerN > 0) chips.push(`<span class="sb-qi-chip">PER <b>${escapeHtml(stPerN.toFixed(1))}배</b> vs 중앙값 <b>${escapeHtml(medPerN.toFixed(1))}배</b></span>`);
                    if (Number.isFinite(stPbrN) && stPbrN > 0 && Number.isFinite(medPbrN) && medPbrN > 0) chips.push(`<span class="sb-qi-chip">PBR <b>${escapeHtml(stPbrN.toFixed(2))}배</b> vs 중앙값 <b>${escapeHtml(medPbrN.toFixed(2))}배</b></span>`);
                    if (krVal.foreignRate) chips.push(`<span class="sb-qi-chip">외인소진율 <b>${escapeHtml(krVal.foreignRate)}</b></span>`);
                    if (krVal.dividendYield) chips.push(`<span class="sb-qi-chip">배당수익률 <b>${escapeHtml(krVal.dividendYield)}</b></span>`);
                    quantIntelHtml = `<div id="sb-kr-sector-val-strip" class="sb-quant-intel-strip"><div class="sb-qi-title">🇰🇷 동일 테마 대비 상대 밸류에이션 & 수급 요약</div><div class="sb-qi-chips">${chips.join('')}</div></div>`;
                }

                // 증권사 리포트 렌더링
                const researches = briefingData.researches || [];
                if (researches.length > 0) {
                    researchBox.innerHTML = quantIntelHtml + `
                        <div style="font-size:11.5px; color:#94a3b8; font-weight:700; margin-bottom:5px;">📊 최신 증권사 애널리스트 리포트</div>
                        ${researches.slice(0, 2).map(r => `
                            <div style="font-size:12px; padding:5px 8px; background:rgba(56,189,248,0.08); border-left:3px solid #38bdf8; border-radius:4px; margin-bottom:4px; display:flex; justify-content:space-between; gap:8px;">
                                <span style="color:#f8fafc; font-weight:600;">[${escapeHtml(r.bnm || '증권사')}] ${escapeHtml(r.tit || '')}</span>
                                <span style="color:#94a3b8; font-size:11px; white-space:nowrap;">${escapeHtml(r.wdt || '')}</span>
                            </div>
                        `).join('')}
                    `;
                } else {
                    researchBox.innerHTML = quantIntelHtml;
                }
            }

            // 실시간 종목 뉴스 렌더링
            const news = briefingData.news || [];
            if (newsListEl) {
                if (news.length > 0) {
                    newsListEl.innerHTML = news.map(n => {
                        const rawU = String(n.url || '').trim();
                        const safeU = /^https?:\/\//i.test(rawU) ? rawU : '#';
                        return `
                        <a href="${escapeHtml(safeU)}" target="_blank" rel="noopener noreferrer" class="sb-news-item">
                            <div style="font-size:12.5px; font-weight:700; color:#f8fafc; line-height:1.4; margin-bottom:3px;">${escapeHtml(n.title)}</div>
                            <div style="font-size:11px; color:#94a3b8; display:flex; justify-content:space-between;">
                                <span>${escapeHtml(n.office)}</span>
                                <span>${escapeHtml(n.datetime)}</span>
                            </div>
                        </a>
                    `;
                    }).join('');
                } else {
                    const isUsNews = !!(activeStock && window.dajavataIsUsStock(activeStock));
                    const extSourceLabel = isUsNews ? 'Yahoo Finance 원문 ↗' : '네이버 금융 원문 ↗';
                    newsListEl.innerHTML = `<div style="padding:14px; color:#94a3b8; font-size:12.5px; text-align:center;">최근 집계된 특징주 뉴스가 없습니다. 우측 상단 '${extSourceLabel}'에서 공시를 확인하세요.</div>`;
                }
            }
        }

        function updateModalHeroPrice(price, day1, day3) {
            const isCryptoKrw = !!(activeStock && String(activeStock.code || '').trim().toUpperCase().startsWith('KRW-'));
            const isUs = !isCryptoKrw && !!(activeStock && window.dajavataIsUsStock(activeStock));
            const heroPriceEl = document.getElementById('sb-price-hero');
            if (heroPriceEl && price > 0) {
                heroPriceEl.textContent = window.dajavataFormatAssetPrice(price, { code: activeStock && activeStock.code, isUs, isCryptoKrw });
                heroPriceEl.style.color = '';
                if (day1 != null) {
                    heroPriceEl.classList.toggle('pos', Number(day1) >= 0);
                    heroPriceEl.classList.toggle('neg', Number(day1) < 0);
                } else {
                    heroPriceEl.classList.remove('pos', 'neg');
                }
            }
            const chgEl = document.getElementById('sb-change-hero');
            if (chgEl && day1 != null) {
                const num1 = Number(day1);
                const s1 = num1 > 0 ? '+' : '';
                const d3 = (day3 !== undefined && day3 !== null && !isUs) ? Number(day3) : null;
                const s3 = (d3 !== null) ? (d3 > 0 ? `+${d3.toFixed(2)}` : d3.toFixed(2)) : '';
                chgEl.innerHTML = `<span class="${num1 >= 0 ? 'pos' : 'neg'}">${s1}${num1.toFixed(2)}%</span> ${s3 ? `<span style="color:#94a3b8; font-size:12px; font-weight:600; margin-left:4px;">(3일합산 ${s3}%)</span>` : ''}`;
            }
        }
        window.updateModalHeroPrice = function(code, price, day1) {
            if (activeStock && activeStock.code === code) {
                activeStock.current_price = price;
                if (day1 != null) activeStock.day1 = day1;
                updateModalHeroPrice(price, day1, activeStock.day3);
            }
        };

        window.openStockBriefingModal = function(stock) {
            if (!stock || !stock.code) return;
            briefingSessionId++;
            const mySessionId = briefingSessionId;
            if (chartAbortCtrl) { try { chartAbortCtrl.abort(); } catch (e) {} chartAbortCtrl = null; }
            if (briefingAbortCtrl) { try { briefingAbortCtrl.abort(); } catch (e) {} briefingAbortCtrl = null; }

            // 0. 최신 실시간 시세가 메모리 풀 / 통합 라이브 버스에 있으면 즉시 우선 반영
            const pool = [...(window.allStocks || []), ...(currentDataList || [])];
            const fresh = pool.find(s => s && s.code === stock.code && s.current_price > 0);
            if (fresh && fresh.current_price > 0) {
                stock = {
                    ...stock,
                    current_price: fresh.current_price,
                    day1: fresh.day1 != null ? fresh.day1 : stock.day1
                };
            }
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function') {
                const liveQ = window.DajavataLiveQuotes.getStockQuote(stock.code);
                if (liveQ && liveQ.price > 0) {
                    stock = {
                        ...stock,
                        current_price: liveQ.price,
                        day1: liveQ.chg != null ? liveQ.chg : stock.day1,
                        marcap: liveQ.marcap_eok ? liveQ.marcap_eok * 1e8 : stock.marcap
                    };
                }
            }

            activeStock = stock;
            activeCandles = [];
            activeDaCtx = { isFlatOrHalted: false, frnNet: null, orgNet: null, matchedThemes: null, candles52High: null, recent5GainPct: null };
            window._lastBriefingApiData = {};
            hoverIndex = -1;
            if (window.DajavataScorecard && typeof window.DajavataScorecard.renderInto === 'function') {
                window.DajavataScorecard.renderInto(document.getElementById('sb-scorecard-slot'), stock, { candles: [], briefingData: {}, daCtx: activeDaCtx });
            }

            // 이전 종목 차트/타점 잔상 즉시 초기화 (종목 섞임 원천 차단 — B-01 null crash 방지)
            const oldCanvas = document.getElementById('sb-chart-canvas');
            if (oldCanvas) {
                const octx = oldCanvas.getContext('2d');
                if (octx) octx.clearRect(0, 0, oldCanvas.width, oldCanvas.height);
            }
            activeTargets = { entry: 0, support: 0, stop: 0, tp1: 0, tp2: 0, market: 'KOSDAQ' };
            ['sb-val-entry', 'sb-val-stop', 'sb-val-target', 'sb-val-tech', 'sb-sub-entry', 'sb-sub-stop', 'sb-sub-target', 'sb-sub-tech', 'sb-m-marcap', 'sb-m-trval', 'sb-m-perpbr', 'sb-m-target'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = '-';
            });
            const isUs = window.dajavataIsUsStock(stock);
            updateBriefingTrustStrip({
                dateStr: stock.update ? formatBriefingCandleDate(stock.update) : '확인 중',
                sourceStr: isUs ? 'Yahoo / US' : 'KRX / Naver',
                statusStr: '조회 중'
            });
            const flowBadge = document.getElementById('sb-flow-summary-badge');
            if (flowBadge) {
                flowBadge.textContent = isUs ? '미국주식 일별 시세·거래량 추이' : '수급 조회 중...';
                flowBadge.style.cssText = isUs ? 'color:#38bdf8;' : '';
            }
            const tTip = document.getElementById('sb-chart-tooltip');
            if (tTip) tTip.style.display = 'none';
            const vBadge = document.getElementById('sb-verdict-badge');
            if (vBadge) {
                vBadge.textContent = 'AI 분석 중...';
                vBadge.style.cssText = '';
            }
            const newsEl = document.getElementById('sb-news-list');
            if (newsEl) newsEl.innerHTML = '<div style="text-align:center; padding:18px; color:#64748b; font-size:12.5px;">실시간 종목 뉴스를 불러오는 중입니다...</div>';
            const resBox = document.getElementById('sb-research-box');
            if (resBox) resBox.innerHTML = '';

            const day1 = stock.day1 !== undefined ? Number(stock.day1) : 0;
            const day3 = stock.day3 !== undefined ? Number(stock.day3) : 0;

            document.getElementById('sb-stock-name').textContent = stock.name || stock.code;
            document.getElementById('sb-stock-code').textContent = stock.code;
            document.getElementById('sb-market-badge').textContent = stock.market || (isUs ? 'US MARKET' : 'KRX');
            updateModalHeroPrice(stock.current_price, day1, day3);

            const extLink = document.getElementById('sb-naver-External-link');
            if (typeof window.dajavataAttachWikiAutocomplete === 'function') {
                window.dajavataAttachWikiAutocomplete(document.getElementById('sb-memo-input'));
            }
            refreshBriefingThesisBtn(stock);
            renderBriefingDevilsAdvocate(stock, mySessionId);
            if (typeof window.dajavataEnsureIntelCaches === 'function') {
                window.dajavataEnsureIntelCaches().then(() => {
                    if (mySessionId === briefingSessionId && activeStock) {
                        refreshBriefingThesisBtn(activeStock);
                        renderBriefingDevilsAdvocate(activeStock, mySessionId);
                    }
                }).catch(() => {});
            }
            hydrateBriefingCatalystRibbon(stock, mySessionId);
            hydrateBriefingLocalMemo(stock);
            renderBriefingPeerStrip(stock, mySessionId);
            const isCryptoKrw = String(stock.code || '').trim().toUpperCase().startsWith('KRW-');
            if (extLink) {
                if (isCryptoKrw) {
                    extLink.href = `https://upbit.com/exchange?code=CRIX.UPBIT.${encodeURIComponent(stock.code)}`;
                    extLink.textContent = '업비트 원문 ↗';
                } else if (isUs) {
                    extLink.href = `https://finance.yahoo.com/quote/${encodeURIComponent(stock.code)}`;
                    extLink.textContent = 'Yahoo Finance 원문 ↗';
                } else {
                    extLink.href = `https://finance.naver.com/item/main.naver?code=${stock.code}`;
                    extLink.textContent = '네이버 금융 원문 ↗';
                }
            }

            const tbodyEl = document.getElementById('sb-flow-tbody');
            if (tbodyEl) {
                const tblEl = tbodyEl.closest('table');
                const theadRow = tblEl && tblEl.querySelector('thead tr');
                if (theadRow) {
                    theadRow.innerHTML = isUs
                        ? '<th>일자</th><th>종가 ($)</th><th>등락률</th><th>시가 ($)</th><th>고가 ($)</th><th>저가 ($)</th><th>거래량</th>'
                        : '<th>일자</th><th>종가</th><th>외국인 순매수</th><th>기관 순매수</th><th>개인 순매수</th><th>외인보유율</th><th>거래량</th>';
                }
                tbodyEl.removeAttribute('data-loaded');
                tbodyEl.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:18px; color:#64748b;">${isUs ? '미국주식 일별 시세·거래량 추이를 불러오는 중입니다...' : '투자자별 수급 데이터를 불러오는 중입니다...'}</td></tr>`;
            }

            // 기본 일봉 탭 활성화
            activeTimeframe = 'dayCandle';
            document.querySelectorAll('#sb-tf-group .sb-tf-btn').forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-tf') === 'dayCandle');
            });

            briefingPrevFocus = document.activeElement;
            overlay.removeAttribute('inert');
            try { overlay.inert = false; } catch (e) {}
            overlay.setAttribute('aria-hidden', 'false');
            overlay.classList.add('active');
            requestAnimationFrame(() => {
                const closeBtn = document.getElementById('sb-btn-close');
                if (closeBtn && typeof closeBtn.focus === 'function') {
                    try { closeBtn.focus({ preventScroll: true }); } catch (e) {}
                }
            });

            // 1) 차트 및 타점 계산 로드
            loadAndDrawChart(stock, 'dayCandle', mySessionId);
            // 2) 소속 테마 & 대장주 판별 로드
            renderThemeLeadership(stock, mySessionId);
            // 3) 외인·기관 수급, 컨센서스, 뉴스 로드
            loadStockBriefingDetails(stock, mySessionId);
        };
    }

    initStockBriefingModal();

    // CMS 초기화 실행
    initAdminCMS();

    // =========================================================================
    // 🌐 실시간 한글 / 영어 (KO / EN) 원클릭 전체 번역 시스템 (Google Translate 연동)
    // =========================================================================
    function initLanguageSwitcher() {
        const headerBtn = document.getElementById('header-lang-btn');
        const headerLabel = document.getElementById('header-lang-label');
        const mobileBtn = document.getElementById('mobile-lang-btn');
        const mobileLabel = document.getElementById('mobile-lang-label');
        const footerBtn = document.getElementById('footer-lang-btn');
        const footerLabel = document.getElementById('footer-lang-label');

        function getCookie(name) {
            const v = document.cookie.match('(^|;) ?' + name + '=([^;]*)(;|$)');
            return v ? v[2] : null;
        }

        function isEnglishActive() {
            const saved = localStorage.getItem('dajavata_user_lang');
            if (saved === 'en') return true;
            if (saved === 'ko') return false;
            const transCookie = getCookie('googtrans');
            return !!(transCookie && transCookie.includes('/en'));
        }

        function updateUI(isEn) {
            if (headerBtn) headerBtn.classList.toggle('active-en', isEn);
            if (mobileBtn) mobileBtn.classList.toggle('active-en', isEn);
            if (footerBtn) footerBtn.classList.toggle('active-en', isEn);

            if (headerLabel) headerLabel.textContent = isEn ? 'KO' : 'EN';
            if (mobileLabel) mobileLabel.textContent = isEn ? 'KO' : 'EN';
            if (footerLabel) footerLabel.textContent = isEn ? '한국어로 보기' : 'English로 보기';

            const titleText = isEn ? '한국어로 전환 (Switch to Korean)' : '영어로 전환 (Switch to English)';
            if (headerBtn) headerBtn.title = titleText;
            if (mobileBtn) mobileBtn.title = titleText;
            if (footerBtn) footerBtn.title = titleText;
        }

        // 초기 UI 상태 반영 (영어 모드일 때만 Google Translate 지연 로드)
        const initialEn = isEnglishActive();
        updateUI(initialEn);
        if (initialEn && typeof window.loadGoogleTranslateWidget === 'function') {
            window.loadGoogleTranslateWidget();
        }

        function switchLanguage(targetLang) {
            const host = window.location.hostname;
            const parts = host.split('.');
            const rootDomain = parts.length > 2 ? '.' + parts.slice(-2).join('.') : '.' + host;

            if (targetLang === 'ko') {
                // 한국어 원복: googtrans 쿠키 완전 제거 및 원래 페이지 복원
                const domains = ['', host, '.' + host, rootDomain];
                const paths = ['/', ''];
                domains.forEach(d => {
                    paths.forEach(p => {
                        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=${p};${d ? ' domain=' + d + ';' : ''}`;
                        document.cookie = `googtrans=/ko/ko; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=${p};${d ? ' domain=' + d + ';' : ''}`;
                    });
                });
                try { localStorage.setItem('dajavata_user_lang', 'ko'); } catch (e) {}
                showToast('한국어 모드로 전환되었습니다.');

                const combo = document.querySelector('.goog-te-combo');
                if (combo) {
                    combo.value = 'ko';
                    combo.dispatchEvent(new Event('change'));
                }
                setTimeout(() => {
                    window.location.reload();
                }, 200);
            } else {
                // 영어 전환 (On-Demand Google Translate 지연 로드)
                document.cookie = `googtrans=/ko/en; path=/;`;
                document.cookie = `googtrans=/ko/en; domain=${host}; path=/;`;
                if (rootDomain !== host) {
                    document.cookie = `googtrans=/ko/en; domain=${rootDomain}; path=/;`;
                }
                try { localStorage.setItem('dajavata_user_lang', 'en'); } catch (e) {}
                showToast('영어로 전환 중입니다. (English Mode Activated)');

                const applyEn = () => {
                    const combo = document.querySelector('.goog-te-combo');
                    if (combo) {
                        combo.value = 'en';
                        combo.dispatchEvent(new Event('change'));
                        updateUI(true);
                        return true;
                    }
                    return false;
                };

                if (!applyEn()) {
                    if (typeof window.loadGoogleTranslateWidget === 'function') {
                        window.loadGoogleTranslateWidget(() => {
                            setTimeout(() => {
                                if (!applyEn()) window.location.reload();
                            }, 350);
                        });
                    } else {
                        setTimeout(() => window.location.reload(), 250);
                    }
                }
            }
        }

        function handleToggle() {
            const nextLang = isEnglishActive() ? 'ko' : 'en';
            switchLanguage(nextLang);
        }

        if (headerBtn) headerBtn.addEventListener('click', handleToggle);
        if (mobileBtn) mobileBtn.addEventListener('click', handleToggle);
        if (footerBtn) footerBtn.addEventListener('click', handleToggle);
    }

    // 언어 전환기 초기화 실행
    initLanguageSwitcher();

    // [v184] PC TradingView-Style Top Mega-Menu & Context Sub-Tab Pill Bar Controller
    function initDajavataTopNav() {
        const topnav = document.getElementById('dj-topnav');
        const sidebarEl = document.getElementById('sidebar');
        const subnavBar = document.getElementById('dj-subnav-bar');
        if (!topnav || !sidebarEl) return;

        const items = Array.from(topnav.querySelectorAll('.dj-tn-item'));
        const ACTION_TO_GROUP = {
            'main-home': 'market',
            'market-note': 'market',
            'news-wire': 'market',
            'all': 'themes-stocks',
            'rising': 'themes-stocks',
            'falling': 'themes-stocks',
            'high-return': 'themes-stocks',
            'neglected': 'themes-stocks',
            'stock-rising': 'themes-stocks',
            'stock-falling': 'themes-stocks',
            'stock-low-pbr': 'themes-stocks',
            'stock-low-per': 'themes-stocks',
            'stock-high-marcap': 'themes-stocks',
            'stock-high52': 'themes-stocks',
            'custom-screener': 'themes-stocks',
            'chart-scanner': 'chart',
            'formula-vault': 'chart',
            'quant-rising': 'quant',
            'quant-promising': 'quant',
            'quant-market-view': 'quant',
            'quant-peer': 'quant',
            'quant-etf-finder': 'quant',
            'quant-calendar': 'quant',
            'quant-guru': 'quant',
            'quant-money-flow': 'quant',
            'quant-crypto-desk': 'quant',
            'trader-today': 'trader',
            'trader-plan': 'trader',
            'trader-calc': 'trader',
            'trader-journal': 'trader',
            'trader-analytics': 'trader',
            'trader-vault': 'trader',
            'pro-watchlist': 'trader',
            'company': 'research-community',
            'learning': 'research-community',
            'books': 'research-community',
            'insights': 'research-community',
            'community-vault': 'research-community',
            'community-lounge': 'research-community',
            'community-research': 'research-community',
            'community-support': 'research-community',
        };

        const SUBNAV_GROUPS = {
            themes: {
                placeholder: '테마명·종목 필터...',
                pills: [
                    { action: 'all', label: '전체 테마' },
                    { action: 'rising', label: '상승중인 테마' },
                    { action: 'falling', label: '하락중인 테마' },
                    { action: 'high-return', label: '52주 고점 복귀 여력' },
                    { action: 'neglected', label: '많이 소외된 테마' },
                ],
            },
            stocks: {
                placeholder: '종목명·코드 필터...',
                pills: [
                    { action: 'stock-rising', label: '상승 종목' },
                    { action: 'stock-falling', label: '하락 종목' },
                    { action: 'stock-low-pbr', label: '저PBR' },
                    { action: 'stock-low-per', label: '저PER' },
                    { action: 'stock-high-marcap', label: '시가총액 TOP' },
                    { action: 'stock-high52', label: '52주 신고점' },
                    { action: 'custom-screener', label: '조건검색식 PRO' },
                ],
            },
            research: {
                placeholder: '제목·키워드 필터...',
                pills: [
                    { action: 'company', label: '기업개요 및 차트분석' },
                    { action: 'learning', label: '학습 자료' },
                    { action: 'books', label: '투자 서재 · 북리뷰' },
                    { action: 'insights', label: '이것저것' },
                ],
            },
        };

        function getSubnavGroupForAction(act) {
            if (['all', 'rising', 'falling', 'high-return', 'neglected'].includes(act)) return 'themes';
            if (['stock-rising', 'stock-falling', 'stock-low-pbr', 'stock-low-per', 'stock-high-marcap', 'stock-high52'].includes(act)) return 'stocks';
            if (['company', 'learning', 'books', 'insights'].includes(act)) return 'research';
            return '';
        }

        // [v185] Safe-Triangle diagonal hover-intent + 320ms close grace so moving mouse diagonally
        // from a top trigger toward the 2nd column of its mega-menu never accidentally closes or switches!
        let activeOpenItem = null;
        let globalCloseTimer = null;
        let switchIntentTimer = null;
        const mouseTrail = [];

        function clearNavTimers() {
            if (globalCloseTimer) { clearTimeout(globalCloseTimer); globalCloseTimer = null; }
            if (switchIntentTimer) { clearTimeout(switchIntentTimer); switchIntentTimer = null; }
        }

        function closeAllDropdowns() {
            clearNavTimers();
            activeOpenItem = null;
            items.forEach(it => {
                it.classList.remove('is-open');
                const trig = it.querySelector('.dj-tn-trigger');
                if (trig) trig.setAttribute('aria-expanded', 'false');
            });
        }

        function openDropdown(item) {
            clearNavTimers();
            activeOpenItem = item;
            items.forEach(it => {
                const open = it === item;
                it.classList.toggle('is-open', open);
                const trig = it.querySelector('.dj-tn-trigger');
                if (trig) trig.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
            const mega = item && item.querySelector('.dj-tn-mega');
            if (mega) {
                mega.style.marginLeft = '';
                requestAnimationFrame(() => {
                    const r = mega.getBoundingClientRect();
                    const vw = window.innerWidth || 1280;
                    if (r.right > vw - 8) {
                        mega.style.marginLeft = `${Math.round(vw - 8 - r.right)}px`;
                    } else if (r.left < 8) {
                        mega.style.marginLeft = `${Math.round(8 - r.left)}px`;
                    }
                });
            }
        }

        function scheduleCloseDropdowns(delayMs = 320) {
            if (globalCloseTimer) clearTimeout(globalCloseTimer);
            globalCloseTimer = setTimeout(() => {
                // [v186] Ironclad guard: NEVER close while pointer is still hovering inside active item or its mega panel!
                if (activeOpenItem && activeOpenItem.matches(':hover')) return;
                closeAllDropdowns();
            }, delayMs);
        }

        // Geometric point-in-triangle check for diagonal cursor motion toward currently open mega-menu
        function isMovingTowardOpenMega(curX, curY) {
            if (!activeOpenItem || mouseTrail.length < 2) return false;
            const mega = activeOpenItem.querySelector('.dj-tn-mega');
            if (!mega) return false;
            const r = mega.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return false;
            const prev = mouseTrail[0];
            // Only protect if pointer is above the mega-menu and moving downward/diagonally into its top span
            if (curY > r.top + 8) return false;
            const dy = curY - prev.y;
            if (dy < 1) return false;
            // Triangle: prev -> (r.left - 14, r.top) -> (r.right + 14, r.top)
            const ax = prev.x, ay = prev.y;
            const bx = r.left - 14, by = r.top + 6;
            const cx = r.right + 14, cy = r.top + 6;
            const sign = (px, py, x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
            const d1 = sign(curX, curY, ax, ay, bx, by);
            const d2 = sign(curX, curY, bx, by, cx, cy);
            const d3 = sign(curX, curY, cx, cy, ax, ay);
            const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
            const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
            return !(hasNeg && hasPos);
        }

        topnav.addEventListener('mousemove', (e) => {
            if (!activeOpenItem) return;
            mouseTrail.push({ x: e.clientX, y: e.clientY, t: Date.now() });
            if (mouseTrail.length > 4) mouseTrail.shift();
        }, { passive: true });

        function triggerSidebarMenu(action) {
            if (!action) return;
            closeAllDropdowns();
            const safeAct = String(action).replace(/[^a-z0-9_-]/gi, '');
            const li = sidebarEl.querySelector(`li[data-action="${safeAct}"]`);
            if (li) li.click();
        }

        // Hover-intent + Safe-Triangle + click handlers for each mega-menu item
        items.forEach(item => {
            const megaEl = item.querySelector('.dj-tn-mega');
            if (megaEl) {
                megaEl.addEventListener('mouseenter', () => {
                    clearNavTimers();
                });
                megaEl.addEventListener('mousemove', () => {
                    if (globalCloseTimer) { clearTimeout(globalCloseTimer); globalCloseTimer = null; }
                    if (switchIntentTimer) { clearTimeout(switchIntentTimer); switchIntentTimer = null; }
                }, { passive: true });
                megaEl.addEventListener('mouseleave', () => {
                    if (activeOpenItem === item) scheduleCloseDropdowns(320);
                });
            }

            item.addEventListener('mouseenter', (e) => {
                if (activeOpenItem === item) {
                    clearNavTimers();
                    return;
                }
                // If another mega-menu is open and cursor is moving diagonally toward its columns, hold off switching
                if (activeOpenItem && isMovingTowardOpenMega(e.clientX, e.clientY)) {
                    if (switchIntentTimer) clearTimeout(switchIntentTimer);
                    switchIntentTimer = setTimeout(() => {
                        const activeMega = activeOpenItem ? activeOpenItem.querySelector('.dj-tn-mega') : null;
                        if (activeMega && activeMega.matches(':hover')) return;
                        if (item.matches(':hover')) openDropdown(item);
                    }, 300);
                    return;
                }
                // Smooth short switch delay (100ms) when gliding horizontally across topbar, instant (0ms) on first open
                if (activeOpenItem) {
                    if (switchIntentTimer) clearTimeout(switchIntentTimer);
                    switchIntentTimer = setTimeout(() => {
                        const activeMega = activeOpenItem ? activeOpenItem.querySelector('.dj-tn-mega') : null;
                        if (activeMega && activeMega.matches(':hover')) return;
                        if (item.matches(':hover')) openDropdown(item);
                    }, 100);
                } else {
                    openDropdown(item);
                }
            });

            item.addEventListener('mouseleave', () => {
                if (switchIntentTimer) { clearTimeout(switchIntentTimer); switchIntentTimer = null; }
                // [v186] CRITICAL FIX: ONLY schedule close when leaving the CURRENTLY OPEN item —
                // leaving a brushed-over sibling item (e.g., passing over Quant Hub while moving diagonally
                // from Trader Room into Trader Room's dropdown) must NEVER schedule a close!
                if (activeOpenItem === item) {
                    scheduleCloseDropdowns(320);
                }
            });
            item.addEventListener('focusout', (ev) => {
                if (activeOpenItem === item && (!ev.relatedTarget || !item.contains(ev.relatedTarget))) {
                    setTimeout(() => {
                        if (activeOpenItem === item && !item.contains(document.activeElement) && !item.matches(':hover')) {
                            closeAllDropdowns();
                        }
                    }, 0);
                }
            });

            const trig = item.querySelector('.dj-tn-trigger');
            if (trig) {
                trig.addEventListener('click', (e) => {
                    e.preventDefault();
                    // Clicking the caret toggles dropdown without navigating; on hoverless touch tablets, first tap opens dropdown
                    const isTouchTablet = window.matchMedia && window.matchMedia('(hover: none)').matches;
                    if (e.target.closest('.dj-tn-caret') || (isTouchTablet && activeOpenItem !== item)) {
                        if (activeOpenItem === item) closeAllDropdowns();
                        else openDropdown(item);
                        return;
                    }
                    const act = trig.getAttribute('data-tn-action');
                    if (act) triggerSidebarMenu(act);
                });
                trig.addEventListener('keydown', (e) => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        openDropdown(item);
                        const firstLink = item.querySelector('.dj-tn-link');
                        if (firstLink) firstLink.focus();
                    }
                });
            }
        });

        // Delegate all dropdown item clicks & logo click (allow Ctrl/Meta/Shift/Middle-click native new tab!)
        topnav.addEventListener('click', (e) => {
            const link = e.target.closest('.dj-tn-link, #dj-topnav-logo');
            if (!link) return;
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button === 1) return;
            e.preventDefault();
            const act = link.getAttribute('data-tn-action');
            if (act) triggerSidebarMenu(act);
        });

        document.addEventListener('click', (e) => {
            if (!topnav.contains(e.target)) closeAllDropdowns();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && activeOpenItem) {
                const trigToFocus = activeOpenItem.querySelector('.dj-tn-trigger');
                closeAllDropdowns();
                if (trigToFocus && typeof trigToFocus.focus === 'function') {
                    try { trigToFocus.focus(); } catch (err) {}
                }
            }
        });

        // Search pill -> canonical Ctrl+K Command Palette
        const searchBtn = document.getElementById('dj-topnav-search-btn');
        if (searchBtn) {
            searchBtn.addEventListener('click', () => {
                closeAllDropdowns();
                if (window.DajavataPro && typeof window.DajavataPro.openCommandPalette === 'function') {
                    window.DajavataPro.openCommandPalette();
                    return;
                }
                const origBtn = document.querySelector('.pro-cmdk-trigger');
                if (origBtn) origBtn.click();
            });
        }

        // Language toggle sync
        const tnLangBtn = document.getElementById('dj-topnav-lang-btn');
        const tnLangLbl = document.getElementById('dj-topnav-lang-label');
        const hdrLangBtn = document.getElementById('header-lang-btn');
        const hdrLangLbl = document.getElementById('header-lang-label');
        if (tnLangBtn && hdrLangBtn) {
            tnLangBtn.addEventListener('click', () => hdrLangBtn.click());
        }
        if (tnLangLbl && hdrLangLbl) {
            const syncLang = () => { tnLangLbl.textContent = hdrLangLbl.textContent || 'EN'; };
            syncLang();
            new MutationObserver(syncLang).observe(hdrLangLbl, { childList: true, characterData: true, subtree: true });
        }

        // Theme toggle sync
        const tnThemeBtn = document.getElementById('dj-topnav-theme-btn');
        const tnThemeIcon = document.getElementById('dj-topnav-theme-icon');
        const syncThemeIcon = () => {
            const isLight = document.body.classList.contains('light-theme');
            if (typeof syncThemeColorMeta === 'function') syncThemeColorMeta(isLight);
            if (!tnThemeIcon) return;
            tnThemeIcon.className = isLight ? 'ph ph-moon' : 'ph ph-sun';
            if (tnThemeBtn) tnThemeBtn.title = isLight ? '다크 모드로 전환' : '라이트 모드로 전환';
        };
        if (tnThemeBtn) {
            tnThemeBtn.addEventListener('click', () => {
                const orig = document.getElementById('footer-theme-toggle');
                if (orig) orig.click();
            });
        }
        syncThemeIcon();
        new MutationObserver(syncThemeIcon).observe(document.body, { attributes: true, attributeFilter: ['class'] });

        // [v226 U1 / v229 P1-01] PC Topbar Quick Display Popover (Light/Dark · OLED Pure Black · Global Color Flip)
        const tnUxBtn = document.getElementById('dj-topnav-ux-btn');
        if (tnUxBtn && !tnUxBtn.dataset.uxPopBound) {
            tnUxBtn.dataset.uxPopBound = '1';
            let activeOutHandler = null;
            let activeEscHandler = null;
            const closeUxPop = (restoreFocus = false) => {
                const p = document.getElementById('dj-topnav-ux-pop');
                if (p) p.remove();
                if (activeOutHandler) { document.removeEventListener('click', activeOutHandler); activeOutHandler = null; }
                if (activeEscHandler) { document.removeEventListener('keydown', activeEscHandler); activeEscHandler = null; }
                tnUxBtn.setAttribute('aria-expanded', 'false');
                if (restoreFocus && typeof tnUxBtn.focus === 'function') {
                    try { tnUxBtn.focus(); } catch (e) {}
                }
            };
            tnUxBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (document.getElementById('dj-topnav-ux-pop')) { closeUxPop(); return; }
                if (typeof closeAllDropdowns === 'function') closeAllDropdowns();
                const isLight = document.body.classList.contains('light-theme');
                const isOled = document.body.classList.contains('oled-black-theme') && !isLight;
                const isGlobal = document.body.classList.contains('global-colors-theme');
                const rightOffset = document.body.classList.contains('tvd-rail-visible') ? '52px' : '14px';
                const popBg = isLight ? '#ffffff' : (isOled ? '#000000' : '#0f172a');
                const pop = document.createElement('div');
                pop.id = 'dj-topnav-ux-pop';
                pop.setAttribute('role', 'dialog');
                pop.setAttribute('aria-label', '화면 테마·색상 빠른 설정');
                pop.style.cssText = `position:fixed;top:56px;right:${rightOffset};z-index:2100;width:256px;padding:12px;border-radius:12px;background:${popBg};color:${isLight ? '#0f172a' : '#f1f5f9'};border:1px solid ${isLight ? '#cbd5e1' : 'rgba(56,189,248,0.36)'};box-shadow:0 14px 36px rgba(0,0,0,0.42);font-size:12.5px;`;
                const rowStyle = `display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:8px 10px;border-radius:8px;border:1px solid ${isLight ? '#e2e8f0' : 'rgba(148,163,184,0.2)'};background:${isLight ? '#f8fafc' : (isOled ? '#0a0a0a' : 'rgba(30,41,59,0.55)')};color:inherit;cursor:pointer;font-size:12px;font-weight:700;margin-top:6px;text-align:left;`;
                pop.innerHTML = `
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                        <strong style="font-size:12.5px;">🎨 화면 빠른 설정</strong>
                        <button type="button" id="dj-ux-pop-x" style="background:none;border:none;color:inherit;opacity:0.7;cursor:pointer;font-size:13px;" aria-label="닫기">✕</button>
                    </div>
                    <button type="button" id="dj-ux-pop-theme" style="${rowStyle}"><span>${isLight ? '🌙 다크 모드' : '☀️ 라이트 모드'}</span><span style="opacity:0.75;font-size:11px;">${isLight ? '라이트 중' : '다크 중'}</span></button>
                    <button type="button" id="dj-ux-pop-oled" style="${rowStyle}"><span>🖤 OLED 순수 블랙</span><span class="${isOled ? 'dj-ux-val-on' : 'dj-ux-val-off'}">${isOled ? 'ON' : 'OFF'}</span></button>
                    <button type="button" id="dj-ux-pop-flip" style="${rowStyle}"><span>🌐 글로벌 색상반전 (녹↑적↓)</span><span class="${isGlobal ? 'dj-ux-val-on' : 'dj-ux-val-off'}">${isGlobal ? 'ON' : 'OFF'}</span></button>
                `;
                document.body.appendChild(pop);
                tnUxBtn.setAttribute('aria-expanded', 'true');
                pop.querySelector('#dj-ux-pop-x').addEventListener('click', closeUxPop);
                pop.querySelector('#dj-ux-pop-theme').addEventListener('click', () => {
                    const orig = document.getElementById('footer-theme-toggle');
                    if (orig) orig.click();
                    closeUxPop();
                });
                pop.querySelector('#dj-ux-pop-oled').addEventListener('click', () => {
                    if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleOled === 'function') {
                        window.DajavataWorkspaceUX.toggleOled();
                    } else {
                        if (document.body.classList.contains('light-theme')) {
                            const orig = document.getElementById('footer-theme-toggle');
                            if (orig) orig.click();
                        }
                        document.body.classList.toggle('oled-black-theme');
                    }
                    closeUxPop();
                });
                pop.querySelector('#dj-ux-pop-flip').addEventListener('click', () => {
                    if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleGlobalColors === 'function') {
                        window.DajavataWorkspaceUX.toggleGlobalColors();
                    } else {
                        document.body.classList.toggle('global-colors-theme');
                    }
                    closeUxPop();
                });
                activeOutHandler = (e2) => {
                    if (!pop.isConnected) { closeUxPop(); return; }
                    if (!pop.contains(e2.target) && !tnUxBtn.contains(e2.target)) {
                        closeUxPop();
                    }
                };
                activeEscHandler = (e2) => {
                    if (e2.key === 'Escape') {
                        e2.stopPropagation();
                        closeUxPop(true);
                    }
                };
                setTimeout(() => {
                    if (activeOutHandler) document.addEventListener('click', activeOutHandler);
                    if (activeEscHandler) document.addEventListener('keydown', activeEscHandler);
                }, 0);
            });
        }

        // Render context sub-tab pill bar & sync inline filter bidirectionally with sidebar searchInput
        let lastSubGroup = '';
        function renderSubnav(activeAction) {
            if (!subnavBar) return;
            const gKey = getSubnavGroupForAction(activeAction);
            if (!gKey || !SUBNAV_GROUPS[gKey]) {
                subnavBar.style.display = 'none';
                lastSubGroup = '';
                return;
            }
            const cfg = SUBNAV_GROUPS[gKey];
            subnavBar.style.display = '';
            if (lastSubGroup !== gKey) {
                lastSubGroup = gKey;
                const pillsHtml = cfg.pills.map(p =>
                    `<button type="button" class="dj-subnav-pill${p.action === activeAction ? ' is-active' : ''}" data-sub-action="${p.action}">${p.label}</button>`
                ).join('');
                subnavBar.innerHTML =
                    `<div class="dj-subnav-pills">${pillsHtml}</div>` +
                    `<div class="dj-subnav-filter-wrap">` +
                    `<i class="ph ph-magnifying-glass" aria-hidden="true"></i>` +
                    `<input type="text" id="dj-subnav-filter" class="dj-subnav-filter-input" placeholder="${cfg.placeholder}" aria-label="${cfg.placeholder}">` +
                    `</div>`;
                const sideInput = sidebarEl.querySelector('.search-box input');
                const subInput = subnavBar.querySelector('#dj-subnav-filter');
                if (subInput && sideInput) {
                    subInput.value = sideInput.value || '';
                    subInput.addEventListener('input', () => {
                        sideInput.value = subInput.value;
                        sideInput.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                }
            } else {
                subnavBar.querySelectorAll('.dj-subnav-pill').forEach(btn => {
                    btn.classList.toggle('is-active', btn.getAttribute('data-sub-action') === activeAction);
                });
                const sideInput = sidebarEl.querySelector('.search-box input');
                const subInput = subnavBar.querySelector('#dj-subnav-filter');
                if (subInput && sideInput && document.activeElement !== subInput) {
                    subInput.value = sideInput.value || '';
                }
            }
        }

        if (subnavBar) {
            subnavBar.addEventListener('click', (e) => {
                const btn = e.target.closest('.dj-subnav-pill');
                if (!btn) return;
                const act = btn.getAttribute('data-sub-action');
                if (act) triggerSidebarMenu(act);
            });
        }

        // Sync active top-level group + active mega-menu link + subnav bar from canonical #sidebar active li
        function syncFromSidebar() {
            const activeLi = sidebarEl.querySelector('li.active[data-action]');
            const act = activeLi ? activeLi.getAttribute('data-action') : 'main-home';
            const grp = ACTION_TO_GROUP[act] || '';
            items.forEach(it => {
                it.classList.toggle('is-active', it.getAttribute('data-tn-group') === grp);
            });
            topnav.querySelectorAll('.dj-tn-link').forEach(lnk => {
                lnk.classList.toggle('is-active', lnk.getAttribute('data-tn-action') === act);
            });
            renderSubnav(act);
        }

        syncFromSidebar();
        new MutationObserver(syncFromSidebar).observe(sidebarEl, {
            attributes: true,
            attributeFilter: ['class'],
            subtree: true,
        });
    }
    initDajavataTopNav();
});

// [v150 U-09] Shared Single Source of Truth for normalized stock metadata across all modules
window.dajavataResolveStockMeta = function (stockOrCode) {
    const isObj = stockOrCode && typeof stockOrCode === 'object';
    const rawCode = isObj ? (stockOrCode.code || stockOrCode.symbol || stockOrCode.ticker || '') : String(stockOrCode || '');
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return null;
    const isUs = (typeof window.dajavataIsUsStock === 'function')
        ? window.dajavataIsUsStock(isObj ? stockOrCode : code)
        : (/^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(code) && !/^[0-9][0-9A-Z]{5}$/.test(code));
    const krRow = Array.isArray(window.allStocks) ? window.allStocks.find(s => s && String(s.code || '').toUpperCase() === code) : null;
    const liveQ = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
        ? window.DajavataLiveQuotes.getStockQuote(code) : null;
    const base = isObj ? stockOrCode : {};
    const price = Number(
        (liveQ && liveQ.price > 0 ? liveQ.price : 0)
        || base.current_price || base.price
        || (krRow && (krRow.current_price || krRow.price))
        || 0
    );
    const liveChgRaw = liveQ ? (liveQ.chg ?? liveQ.day1) : null;
    const day1Raw = (liveChgRaw != null && Number.isFinite(Number(liveChgRaw))) ? Number(liveChgRaw)
        : (base.day1 != null ? Number(base.day1) : (krRow && krRow.day1 != null ? Number(krRow.day1) : null));
    const perRaw = base.PER ?? base.per ?? base.pe ?? (krRow && (krRow.PER ?? krRow.per));
    const pbrRaw = base.PBR ?? base.pbr ?? base.pb ?? (krRow && (krRow.PBR ?? krRow.pbr));
    return {
        code,
        name: String(base.name || (krRow && krRow.name) || code),
        isUs: !!isUs,
        market: String(base.market || (krRow && krRow.market) || (isUs ? 'US Equity' : 'KOSPI')),
        price: Number.isFinite(price) && price > 0 ? price : 0,
        day1: Number.isFinite(day1Raw) ? day1Raw : null,
        per: perRaw != null && Number.isFinite(Number(perRaw)) ? Number(perRaw) : null,
        pbr: pbrRaw != null && Number.isFinite(Number(pbrRaw)) ? Number(pbrRaw) : null,
        marcap: base.marcap || base.marketCap || (krRow && krRow.marcap) || null
    };
};
