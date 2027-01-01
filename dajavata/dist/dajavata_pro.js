/**
 * DAJAVATA PRO MODULE (Independent Zero-Conflict Add-on)
 * 1) Global Command Palette (Ctrl+K) — KR/US 10,000+ Stocks, Themes & Menus
 * 2) Custom Multi-Condition Screener — Client-side Multi-Factor Filter + Presets + CSV
 * 3) Real-Time Watchlist, Price Alert (TP/SL) & Live Unrealized P&L Board
 */
(function () {
    'use strict';

    const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:8001'
        : 'https://dajavata-backend.onrender.com';

    const WATCHLIST_KEY = 'dajavata_watchlist_v1';
    const WL_SECTIONS_KEY = 'dajavata_wl_sections_v1';
    const SCREENER_PRESETS_KEY = 'dajavata_custom_screeners_v1';
    const RECENT_STOCKS_KEY = 'dajavata_recent_stocks_v1';
    const THESIS_CHECKS_KEY = 'dajavata_thesis_checks_v1';
    const THEME_CAP_KEY = 'dajavata_theme_cap_v1';

    function getLiveUsdKrw() {
        try {
            const winMi = window._dajavataMarketIndicesCache && window._dajavataMarketIndicesCache.indices && window._dajavataMarketIndicesCache.indices.USDKRW;
            if (winMi && Number(winMi.price || winMi.val) > 900) return Number(winMi.price || winMi.val);
            if (window.DajavataSuite && typeof window.DajavataSuite.getLiveUsdKrw === 'function') {
                const v = Number(window.DajavataSuite.getLiveUsdKrw());
                if (v > 900) return v;
            }
        } catch (e) {}
        return 1380;
    }

    function loadRecentStocks() {
        try {
            const arr = JSON.parse(localStorage.getItem(RECENT_STOCKS_KEY) || '[]');
            return Array.isArray(arr) ? arr.slice(0, 8) : [];
        } catch (e) {
            return [];
        }
    }

    function getLiveBusQuote(code) {
        try {
            const c = String(code || '').trim().toUpperCase();
            if (!c) return null;
            const q = window.DajavataLiveQuotes?.getStockQuote?.(c);
            if (!q || typeof q !== 'object') return null;
            const pxRaw = q.price != null ? q.price : q.current_price;
            const px = (pxRaw !== undefined && pxRaw !== null && pxRaw !== '') ? Number(pxRaw) : NaN;
            const chgRaw = q.chg != null ? q.chg : (q.day1 != null ? q.day1 : q.changeRate);
            const chg = (chgRaw !== undefined && chgRaw !== null && chgRaw !== '') ? Number(chgRaw) : NaN;
            if (!(Number.isFinite(px) && px > 0) && !Number.isFinite(chg)) return null;
            return {
                price: (Number.isFinite(px) && px > 0) ? px : null,
                chg: Number.isFinite(chg) ? chg : null
            };
        } catch (e) {
            return null;
        }
    }

    function resolveLivePriceChg(code, fallbackPx, fallbackChg) {
        const lq = getLiveBusQuote(code);
        const px = (lq && lq.price !== null) ? lq.price : Number(fallbackPx || 0);
        const chg = (lq && lq.chg !== null) ? lq.chg : Number(fallbackChg || 0);
        return {
            price: Number.isFinite(px) ? px : 0,
            chg: Number.isFinite(chg) ? chg : 0
        };
    }

    function recordRecentStock(stockObj) {
        try {
            if (!stockObj || !stockObj.code) return;
            const code = String(stockObj.code).trim().toUpperCase();
            if (!code) return;
            const isUs = isUsStockSafe(stockObj);
            const name = String(stockObj.name || code).trim();
            const fallbackPx = Number(stockObj.current_price || stockObj.price || stockObj.lastPrice || 0);
            const fallbackChg = Number(stockObj.day1 != null ? stockObj.day1 : (stockObj.chg != null ? stockObj.chg : 0));
            const live = resolveLivePriceChg(code, fallbackPx, fallbackChg);
            const list = loadRecentStocks().filter(x => String(x.code || '').toUpperCase() !== code);
            list.unshift({
                code,
                name,
                kind: isUs ? 'us' : 'kr',
                price: live.price,
                chg: live.chg,
                ts: Date.now()
            });
            localStorage.setItem(RECENT_STOCKS_KEY, JSON.stringify(list.slice(0, 8)));
        } catch (e) {}
    }

    function fmtMarcapUsd(marcapUsd) {
        const v = Number(marcapUsd || 0);
        if (!v || v <= 0) return '-';
        if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
        if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
        return `$${Math.round(v / 1e6).toLocaleString()}M`;
    }

    function isUsStockSafe(stockOrCode) {
        if (typeof window.dajavataIsUsStock === 'function') {
            try { return !!window.dajavataIsUsStock(stockOrCode); } catch (e) {}
        }
        if (!stockOrCode) return false;
        let code = '';
        let market = '';
        let currency = '';
        if (typeof stockOrCode === 'object') {
            code = String(stockOrCode.code || stockOrCode.symbol || stockOrCode.stockCode || '').trim().toUpperCase();
            market = String(stockOrCode.market || stockOrCode.exchange || '').trim().toUpperCase();
            currency = String(stockOrCode.currency || '').trim().toUpperCase();
        } else {
            code = String(stockOrCode).trim().toUpperCase();
        }
        if (code.startsWith('KRW-') || currency === 'KRW' || /\b(KOSPI|KOSDAQ|KONEX|KRX)\b/.test(market)) return false;
        if (/^\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code)) return false;
        if (currency === 'USD' || /\b(NASDAQ|NYSE|AMEX|US|NMS|NYQ|ASE|ARCA|BATS)\b/.test(market)) return true;
        return /^[A-Z][A-Z0-9.\-^=]{0,11}$/.test(code);
    }

    // 국내 6자리 종목코드(숫자 6자리 + 영문 혼합 우선주/ETF 예: 005930, 38380K, 0120X0, 0233A0) 공용 판정
    function isKrStockCode(code) {
        const c = String(code || '').trim().toUpperCase();
        if (/^\d{6}$/.test(c)) return true;
        return /^[0-9][0-9A-Z]{5}$/.test(c);
    }

    function isUsStockCode(stockOrCode) {
        return isUsStockSafe(stockOrCode);
    }

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtNum(n, digits = 0) {
        if (n === null || n === undefined || isNaN(Number(n))) return '-';
        return Number(n).toLocaleString('ko-KR', {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits
        });
    }

    function fmtMarcapEok(marcapWon) {
        const eok = Number(marcapWon || 0) / 1e8;
        if (!eok || eok <= 0) return '-';
        if (eok >= 10000) return `${(eok / 10000).toFixed(1)}조`;
        return `${Math.round(eok).toLocaleString()}억`;
    }

    function calcOffHigh52(stock) {
        if (stock && stock.high52 !== null && stock.high52 !== undefined && stock.high52 !== '') {
            const h52 = Number(stock.high52);
            if (!isNaN(h52)) {
                if (h52 >= 0) return -100 * h52 / (100 + h52);
                if (h52 > -99) return h52;
            }
        }
        const directRaw = stock ? (stock.offHigh52Direct !== undefined && stock.offHigh52Direct !== null && stock.offHigh52Direct !== ''
            ? stock.offHigh52Direct
            : stock.fromHigh52) : null;
        if (directRaw !== null && directRaw !== undefined && directRaw !== '') {
            const dNum = Number(directRaw);
            if (Number.isFinite(dNum) && dNum > -99.9 && dNum <= 10) return dNum;
        }
        return null;
    }

    // =========================================================================
    // 0-0. Shared 0-LLM Intel Cache Loader (H-03) & Negative-Catalyst Bridge (U-2)
    // =========================================================================
    const _intelCacheInFlight = {};
    const NEGATIVE_CATALYST_RE = /유상증자|전환사채|\bCB\b|신주인수권|\bBW\b|무상감자|감자 결정|횡령|배임|거래정지|상장폐지|불성실공시|Form\s*4.*(매도|Sell)|Secondary\s*Offering|Share\s*Dilution|SEC\s*Investigation/i;

    async function _fetchIntelJson(url, timeoutMs = 5500) {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
            if (!res || !res.ok) return null;
            return await res.json();
        } catch (e) {
            return null;
        } finally {
            clearTimeout(tid);
        }
    }

    function ensureIntelCaches(opts = {}) {
        const needList = Array.isArray(opts && opts.need) && opts.need.length > 0
            ? opts.need
            : ['marketNote', 'quantHub', 'newsWire', 'themeDetails'];
        const cb = Math.floor(Date.now() / 120000);
        const loadedNow = [];
        const jobs = [];

        if (needList.includes('marketNote') && !window._dajavataMarketNoteCache) {
            if (!_intelCacheInFlight.marketNote) {
                const mnLoader = (window.DajavataMarketNoteBus && typeof window.DajavataMarketNoteBus.getOrFetch === 'function')
                    ? window.DajavataMarketNoteBus.getOrFetch(5500)
                    : _fetchIntelJson(`data/market_note_cache.json?t=${cb}`, 5500);
                _intelCacheInFlight.marketNote = mnLoader
                    .then(d => {
                        if (d && typeof d === 'object') {
                            window._dajavataMarketNoteCache = d;
                            loadedNow.push('marketNote');
                            return d;
                        }
                        return null;
                    })
                    .catch(() => null)
                    .finally(() => { delete _intelCacheInFlight.marketNote; });
            }
            jobs.push(_intelCacheInFlight.marketNote);
        }

        const _hasFullQh = !!(window._dajavataQuantHubCache && window._dajavataQuantHubCache.rising && window._dajavataQuantHubCache.rising.kr && window._dajavataQuantHubCache.rising.us);
        if (needList.includes('quantHub') && !_hasFullQh) {
            if (!_intelCacheInFlight.quantHub) {
                _intelCacheInFlight.quantHub = (async () => {
                    let qh = null;
                    if (window._dajavataQuantHubPromise) {
                        try { qh = await window._dajavataQuantHubPromise; } catch (e) {}
                    }
                    if (!qh && typeof window.dajavataLoadQuantHubCache === 'function') {
                        try { qh = await window.dajavataLoadQuantHubCache(); } catch (e) {}
                    }
                    if (!qh) {
                        const [krS, usS] = await Promise.all([
                            _fetchIntelJson(`data/quant_hub_kr.json?t=${cb}`, 5000),
                            _fetchIntelJson(`data/quant_hub_us.json?t=${cb}`, 5000)
                        ]);
                        if (krS || usS) {
                            // [v241 V03] Deep-merge all 7 nested sections so peer.kr/etf_finder.kr/guru.kr/money_flow are never wiped
                            if (typeof window.dajavataMergeQuantSlices === 'function') {
                                qh = window.dajavataMergeQuantSlices(krS, usS);
                            } else {
                                qh = Object.assign({}, krS || {}, usS || {});
                                ['market_view', 'rising', 'promising', 'ranking', 'peer', 'etf_finder', 'guru'].forEach(sec => {
                                    if ((krS && krS[sec]) || (usS && usS[sec])) qh[sec] = Object.assign({}, (krS && krS[sec]) || {}, (usS && usS[sec]) || {});
                                });
                                qh.money_flow = Object.assign({}, (usS && usS.money_flow) || {}, (krS && krS.money_flow) || {});
                            }
                        } else {
                            qh = await _fetchIntelJson(`data/quant_hub_cache.json?t=${cb}`, 7000);
                        }
                    }
                    if (qh && typeof qh === 'object' && (qh.market_view || qh.rising || qh.calendar)) {
                        window._dajavataQuantHubCache = (typeof window.dajavataMergeQuantSlices === 'function')
                            ? window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, qh)
                            : qh;
                        proState.quantCache = window._dajavataQuantHubCache;
                        if (!Array.isArray(proState.usScreenerPool) || proState.usScreenerPool.length === 0) {
                            try { proState.usScreenerPool = buildUsScreenerPool(qh); } catch (e) {}
                        }
                        loadedNow.push('quantHub');
                        return qh;
                    }
                    return null;
                })().catch(() => null).finally(() => { delete _intelCacheInFlight.quantHub; });
            }
            jobs.push(_intelCacheInFlight.quantHub);
        }

        // [v243 Z11] On-demand calendar split slice for Watchlist / Catalyst Radar (0KB added to Main Home)
        const _hasCalQh = !!(window._dajavataQuantHubCache && window._dajavataQuantHubCache.calendar && window._dajavataQuantHubCache.calendar.months && Object.keys(window._dajavataQuantHubCache.calendar.months).length > 0);
        if (needList.includes('calendar') && !_hasCalQh) {
            if (!_intelCacheInFlight.calendar) {
                _intelCacheInFlight.calendar = _fetchIntelJson(`data/quant_hub_calendar.json?t=${cb}`, 5500)
                    .then(calD => {
                        if (calD && calD.calendar) {
                            const baseQh = window._dajavataQuantHubCache || proState.quantCache || {};
                            window._dajavataQuantHubCache = (typeof window.dajavataMergeQuantSlices === 'function')
                                ? window.dajavataMergeQuantSlices(baseQh, calD)
                                : Object.assign({}, baseQh, { calendar: calD.calendar });
                            proState.quantCache = window._dajavataQuantHubCache;
                            loadedNow.push('calendar');
                            return calD;
                        }
                        return null;
                    })
                    .catch(() => null)
                    .finally(() => { delete _intelCacheInFlight.calendar; });
            }
            jobs.push(_intelCacheInFlight.calendar);
        }

        if (needList.includes('newsWire') && !window._dajavataNewsWireCache) {
            if (!_intelCacheInFlight.newsWire) {
                _intelCacheInFlight.newsWire = _fetchIntelJson(`data/news_wire_cache.json?t=${cb}`, 5500)
                    .then(d => {
                        if (d && typeof d === 'object' && Array.isArray(d.items)) {
                            window._dajavataNewsWireCache = d;
                            loadedNow.push('newsWire');
                            return d;
                        }
                        return null;
                    })
                    .catch(() => null)
                    .finally(() => { delete _intelCacheInFlight.newsWire; });
            }
            jobs.push(_intelCacheInFlight.newsWire);
        }

        if (needList.includes('themeDetails') && (!window.globalThemeDetailsStore || Object.keys(window.globalThemeDetailsStore).length <= 20)) {
            if (!_intelCacheInFlight.themeDetails) {
                const fetcher = (typeof window.dajavataGetThemeDetailsStore === 'function')
                    ? Promise.resolve(window.dajavataGetThemeDetailsStore()).catch(() => null)
                    : _fetchIntelJson(`data/theme_details.json?t=${Math.floor(Date.now() / 180000)}`, 6000);
                _intelCacheInFlight.themeDetails = fetcher
                    .then(d => {
                        if (d && typeof d === 'object' && Object.keys(d).length > 20) {
                            window.globalThemeDetailsStore = d;
                            loadedNow.push('themeDetails');
                            return d;
                        }
                        return null;
                    })
                    .catch(() => null)
                    .finally(() => { delete _intelCacheInFlight.themeDetails; });
            }
            jobs.push(_intelCacheInFlight.themeDetails);
        }

        if (jobs.length === 0) {
            return Promise.resolve({
                loaded: [],
                marketNote: window._dajavataMarketNoteCache || null,
                quantHub: window._dajavataQuantHubCache || null,
                newsWire: window._dajavataNewsWireCache || null,
                themeDetails: window.globalThemeDetailsStore || null
            });
        }

        return Promise.allSettled(jobs).then(() => {
            if (loadedNow.length > 0) {
                try {
                    window.dispatchEvent(new CustomEvent('dajavata:intel-caches-ready', { detail: { loaded: loadedNow } }));
                } catch (e) {}
            }
            return {
                loaded: loadedNow,
                marketNote: window._dajavataMarketNoteCache || null,
                quantHub: window._dajavataQuantHubCache || null,
                newsWire: window._dajavataNewsWireCache || null,
                themeDetails: window.globalThemeDetailsStore || null
            };
        });
    }

    function findNegativeCatalysts(code, name) {
        const nw = window._dajavataNewsWireCache;
        const items = (nw && Array.isArray(nw.items)) ? nw.items : [];
        if (items.length === 0) return [];
        const upCode = String(code || '').trim().toUpperCase();
        const nmStr = String(name || '').trim();
        const nmLow = nmStr.toLowerCase();
        const hasKrName = nmLow.length >= 2 && /[가-힣]/.test(nmLow);
        if (!upCode && !hasKrName) return [];

        const codeWordRe = (upCode && /^[A-Z0-9.\-]{1,6}$/.test(upCode) && !isKrStockCode(upCode))
            ? new RegExp(`(?:^|[^A-Z0-9])${upCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^A-Z0-9])`, 'i')
            : null;

        const out = [];
        const seenTitle = new Set();
        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (!it) continue;
            const title = String(it.title || '').trim();
            const summary = String(it.summary || '').trim();
            const hay = `${title} ${summary}`;
            const kwMatch = hay.match(NEGATIVE_CATALYST_RE);
            if (!kwMatch) continue;

            let matched = false;
            if (Array.isArray(it.tickers) && it.tickers.length > 0) {
                matched = it.tickers.some(t => {
                    if (!t) return false;
                    const tc = String(t.code || t.symbol || '').trim().toUpperCase();
                    const tn = String(t.name || '').trim().toLowerCase();
                    return (upCode && tc === upCode) || (hasKrName && tn === nmLow);
                });
            }
            if (!matched) {
                if (upCode && isKrStockCode(upCode) && hay.includes(upCode)) matched = true;
                else if (codeWordRe && codeWordRe.test(hay)) matched = true;
                else if (hasKrName && hay.toLowerCase().includes(nmLow)) matched = true;
            }
            if (!matched) continue;

            const normT = title.replace(/\s+/g, ' ').slice(0, 48).toLowerCase();
            if (seenTitle.has(normT)) continue;
            seenTitle.add(normT);

            const dtRaw = String(it.publishedAt || it.published || it.timeStr || '').trim();
            out.push({
                title: title || '(제목 없음)',
                source: String(it.source || it.badge || '속보/공시').trim(),
                date: dtRaw.slice(0, 16),
                url: String(it.url || '').trim(),
                keyword: String(kwMatch[0] || '').trim()
            });
            if (out.length >= 2) break;
        }
        return out;
    }

    window.dajavataEnsureIntelCaches = ensureIntelCaches;
    window.dajavataFindNegativeCatalysts = findNegativeCatalysts;

    function showProToast(msg, isAlert = false) {
        let el = document.getElementById('dajavata-pro-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'dajavata-pro-toast';
            el.style.cssText = 'position:fixed; bottom:28px; right:24px; z-index:99999; max-width:380px; padding:12px 18px; border-radius:10px; font-size:13px; font-weight:700; color:#fff; box-shadow:0 12px 32px rgba(0,0,0,0.5); transition:opacity 0.25s ease; opacity:0; pointer-events:none;';
            document.body.appendChild(el);
        }
        el.style.background = isAlert ? 'linear-gradient(135deg, #b91c1c, #dc2626)' : 'rgba(15,23,42,0.96)';
        el.style.border = isAlert ? '1px solid #f87171' : '1px solid #38bdf8';
        el.textContent = msg;
        el.style.opacity = '1';
        clearTimeout(el._tid);
        el._tid = setTimeout(() => { el.style.opacity = '0'; }, isAlert ? 5500 : 2800);
    }

    function playAlertBeep(isTarget = true) {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = isTarget ? 880 : 440;
            gain.gain.value = 0.08;
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.18);
        } catch (e) {}
    }

    const proState = {
        activeView: null, // 'custom-screener' | 'pro-watchlist'
        usPool: [],
        usPoolLoaded: false,
        usScreenerPool: [],
        screenerMarket: 'KR', // 'KR' | 'US'
        screenerViewMode: 'table', // 'table' | 'heatmap' | 'cards'
        wlActiveSection: 'ALL', // [v194 TV2-05] 'ALL' | section name
        wlViewTab: 'overview',  // [v194 TV2-05] 'overview' | 'perf' | 'val'
        screenerOnlyDrawn: false,
        screenerOnlyWatch: false,
        activeAutoIndicators: [],
        screenerSort: { col: 'marcap', dir: 'desc' },
        screenerFilters: {
            query: '',
            minMarcapEok: '',
            maxMarcapEok: '',
            minDay1: '',
            maxDay1: '',
            minDay3: '',
            maxDay3: '',
            minPer: '',
            maxPer: '',
            minPbr: '',
            maxPbr: '',
            minOffHigh52: '',
            maxOffHigh52: '',
            minNeglect52: '',
            maxNeglect52: ''
        },
        activePresetName: '',
        watchlistTimer: null,
        watchlistSound: true,
        watchlistLastUpdated: '',
        watchlistOnlyTriggered: false,
        alertedStates: {} // { code: 'TP' | 'SL' }
    };

    // =========================================================================
    // 0-A. [[종목링크]] 렌더링 & Obsidian (.md) 일괄 내보내기 (Feature #6)
    // =========================================================================
    function renderWikiNoteHtml(rawText) {
        const safe = esc(rawText == null ? '' : String(rawText));
        if (!safe) return '';
        return safe.replace(/\[\[([^\]\n]{1,40})\]\]/g, (m, inner) => {
            const trimmed = inner.trim();
            if (!trimmed) return m;
            return `<button type="button" class="pro-wikilink-chip" data-wl-jump-term="${trimmed}" title="${trimmed} 차트/브리핑으로 이동">[[${trimmed}]]</button>`;
        });
    }

    const WIKI_US_ALIAS_MAP = {
        apple: { code: 'AAPL', name: 'Apple' },
        '애플': { code: 'AAPL', name: '애플' },
        nvidia: { code: 'NVDA', name: 'NVIDIA' },
        '엔비디아': { code: 'NVDA', name: '엔비디아' },
        tesla: { code: 'TSLA', name: 'Tesla' },
        '테슬라': { code: 'TSLA', name: '테슬라' },
        microsoft: { code: 'MSFT', name: 'Microsoft' },
        '마이크로소프트': { code: 'MSFT', name: '마이크로소프트' },
        google: { code: 'GOOGL', name: 'Alphabet' },
        alphabet: { code: 'GOOGL', name: 'Alphabet' },
        '구글': { code: 'GOOGL', name: '구글' },
        '알파벳': { code: 'GOOGL', name: '알파벳' },
        amazon: { code: 'AMZN', name: 'Amazon' },
        '아마존': { code: 'AMZN', name: '아마존' },
        meta: { code: 'META', name: 'Meta Platforms' },
        '메타': { code: 'META', name: '메타' },
        tsmc: { code: 'TSM', name: 'TSMC' },
        '대만반도체': { code: 'TSM', name: 'TSMC' },
        broadcom: { code: 'AVGO', name: 'Broadcom' },
        '브로드컴': { code: 'AVGO', name: '브로드컴' },
        amd: { code: 'AMD', name: 'AMD' },
        netflix: { code: 'NFLX', name: 'Netflix' },
        '넷플릭스': { code: 'NFLX', name: '넷플릭스' },
        palantir: { code: 'PLTR', name: 'Palantir' },
        '팔란티어': { code: 'PLTR', name: '팔란티어' },
        'eli lilly': { code: 'LLY', name: 'Eli Lilly' },
        '일라이릴리': { code: 'LLY', name: '일라이릴리' },
        berkshire: { code: 'BRK-B', name: 'Berkshire Hathaway' },
        '버크셔': { code: 'BRK-B', name: '버크셔 해서웨이' }
    };

    function collectWikiLookupPools() {
        const krPool = Array.isArray(window.allStocks) ? window.allStocks : [];
        const usPool = Array.isArray(proState.usPool) ? proState.usPool : [];
        const usScr = Array.isArray(proState.usScreenerPool) ? proState.usScreenerPool : [];
        const scState = (window.ChartScanner && typeof window.ChartScanner.getState === 'function')
            ? window.ChartScanner.getState()
            : null;
        const scStocks = (scState && Array.isArray(scState.stocks)) ? scState.stocks : [];
        const scUs = (scState && Array.isArray(scState.overseasUniverse)) ? scState.overseasUniverse : [];
        const wl = (() => {
            try {
                const a = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
                return Array.isArray(a) ? a : [];
            } catch (e) { return []; }
        })();

        const mhUs = [];
        try {
            const trees = window.MainHome && typeof window.MainHome.getSectorTrees === 'function'
                ? window.MainHome.getSectorTrees()
                : null;
            if (trees && Array.isArray(trees.us)) {
                trees.us.forEach(sec => {
                    (sec.stocks || []).forEach(st => {
                        if (st && st.code) mhUs.push({ code: st.code, name: st.fullName || st.name || st.code });
                    });
                });
            }
        } catch (e) {}

        const qhUs = [];
        try {
            const qh = window._dajavataQuantHubCache || proState.quantCache;
            if (qh) {
                (qh.market_view && Array.isArray(qh.market_view.us) ? qh.market_view.us : []).forEach(it => {
                    if (it && (it.ticker || it.s)) qhUs.push({ code: it.ticker || it.s, name: it.name || it.ticker || it.s });
                });
                (qh.promising && Array.isArray(qh.promising.us) ? qh.promising.us : []).forEach(it => {
                    if (it && it.s) qhUs.push({ code: it.s, name: it.n || it.s });
                });
                if (qh.rising && qh.rising.us && qh.rising.us.info && typeof qh.rising.us.info === 'object') {
                    Object.entries(qh.rising.us.info).forEach(([sym, info]) => {
                        if (sym && info) qhUs.push({ code: sym, name: info.n || sym });
                    });
                }
            }
        } catch (e) {}

        return [krPool, wl, mhUs, usScr, usPool, qhUs, scStocks, scUs];
    }

    function resolveStockByWikiTerm(rawTerm) {
        const term = String(rawTerm || '').trim();
        if (!term) return null;
        const up = term.toUpperCase();
        const low = term.toLowerCase();

        // 0) Built-in KR/EN US Mega-Cap alias map
        if (Object.prototype.hasOwnProperty.call(WIKI_US_ALIAS_MAP, low)) {
            return { ...WIKI_US_ALIAS_MAP[low] };
        }

        const pools = collectWikiLookupPools();
        // 1) Exact code match
        for (const p of pools) {
            const hit = p.find(s => s && String(s.code || s.symbol || '').trim().toUpperCase() === up);
            if (hit) return { code: String(hit.code || hit.symbol).trim().toUpperCase(), name: String(hit.name || hit.code || up).trim() };
        }
        // 2) Exact name match (case-insensitive)
        for (const p of pools) {
            const hit = p.find(s => s && String(s.name || '').trim().toLowerCase() === low);
            if (hit) return { code: String(hit.code || hit.symbol).trim().toUpperCase(), name: String(hit.name || hit.code).trim() };
        }
        // 3) Partial name match (only when term length >= 2)
        if (low.length >= 2) {
            for (const p of pools) {
                const hit = p.find(s => s && String(s.name || '').trim().toLowerCase().includes(low));
                if (hit) return { code: String(hit.code || hit.symbol).trim().toUpperCase(), name: String(hit.name || hit.code).trim() };
            }
        }
        // 4) Strict ALL-CAPS US ticker or 6-char KRX code fallback (prevents [[Apple]] -> APPLE)
        if (isKrStockCode(up) || /^[A-Z]{1,5}([.-][A-Z])?$/.test(term)) {
            return { code: up, name: up };
        }
        return null;
    }

    // U-5: [[ Live Autocomplete Popover (#pro-wiki-ac-pop)
    let _wikiAcPopEl = null;
    let _wikiAcState = null;

    function closeWikiAutocomplete() {
        if (_wikiAcPopEl) {
            _wikiAcPopEl.classList.remove('open');
            _wikiAcPopEl.innerHTML = '';
        }
        _wikiAcState = null;
    }

    function queryWikiSuggestions(rawQ, limit = 6) {
        const q = String(rawQ || '').trim().toLowerCase();
        const qUp = q.toUpperCase();
        const out = [];
        const seen = new Set();
        const pushItem = (code, name, kind) => {
            const c = String(code || '').trim().toUpperCase();
            if (!c || seen.has(c)) return;
            seen.add(c);
            out.push({ code: c, name: String(name || c).trim(), kind });
        };

        // 1) Alias exact/prefix matches
        Object.entries(WIKI_US_ALIAS_MAP).forEach(([k, v]) => {
            if (!q || k.includes(q) || v.code.toLowerCase().includes(q) || v.name.toLowerCase().includes(q)) {
                if (q) pushItem(v.code, v.name, 'us');
            }
        });

        // 2) Watchlist & Recent stocks first when query is empty or matches
        const wl = loadWatchlist();
        wl.forEach(w => {
            if (!w || !w.code) return;
            const c = String(w.code).toUpperCase();
            const n = String(w.name || c);
            if (!q || c.toLowerCase().includes(q) || n.toLowerCase().includes(q)) {
                pushItem(c, n, isUsStockCode(c) ? 'us' : 'kr');
            }
        });

        // 3) KR allStocks (sorted by exact/startsWith/marcap)
        const krPool = Array.isArray(window.allStocks) ? window.allStocks : [];
        if (q) {
            krPool
                .filter(s => s && (String(s.name || '').toLowerCase().includes(q) || String(s.code || '').toLowerCase().includes(q)))
                .sort((a, b) => {
                    const ae = String(a.name || '').toLowerCase().startsWith(q) || String(a.code || '').toLowerCase() === q;
                    const be = String(b.name || '').toLowerCase().startsWith(q) || String(b.code || '').toLowerCase() === q;
                    if (ae !== be) return ae ? -1 : 1;
                    return (Number(b.marcap) || 0) - (Number(a.marcap) || 0);
                })
                .slice(0, 6)
                .forEach(s => pushItem(s.code, s.name, 'kr'));
        } else if (out.length < limit) {
            krPool.slice(0, 4).forEach(s => pushItem(s.code, s.name, 'kr'));
        }

        // 4) US Sector Tree + US Pool + QuantHub
        if (q && out.length < limit + 4) {
            const pools = collectWikiLookupPools().slice(2);
            for (const p of pools) {
                for (let i = 0; i < p.length && out.length < limit + 6; i++) {
                    const s = p[i];
                    if (!s) continue;
                    const c = String(s.code || s.symbol || '').trim().toUpperCase();
                    const n = String(s.name || c).trim();
                    if (!c || seen.has(c)) continue;
                    if (c === qUp || c.toLowerCase().startsWith(q) || n.toLowerCase().includes(q)) {
                        pushItem(c, n, isUsStockCode(c) ? 'us' : 'kr');
                    }
                }
            }
        }
        return out.slice(0, limit);
    }

    function ensureWikiAcPopover() {
        if (_wikiAcPopEl && document.body.contains(_wikiAcPopEl)) return _wikiAcPopEl;
        const el = document.createElement('div');
        el.id = 'pro-wiki-ac-pop';
        el.className = 'pro-wiki-ac-pop';
        el.setAttribute('role', 'listbox');
        document.body.appendChild(el);
        _wikiAcPopEl = el;
        return el;
    }

    function applyWikiAcSelection(item) {
        if (!_wikiAcState || !item) return;
        const { inputEl, startIdx, cursorPos } = _wikiAcState;
        const val = String(inputEl.value || '');
        const label = isUsStockCode(item.code) ? item.code : (item.name || item.code);
        const before = val.slice(0, startIdx);
        let after = val.slice(cursorPos);
        if (after.startsWith(']]')) after = after.slice(2);
        const inserted = `[[${label}]]`;
        inputEl.value = before + inserted + after;
        const nextPos = before.length + inserted.length;
        try {
            inputEl.focus();
            inputEl.setSelectionRange(nextPos, nextPos);
        } catch (e) {}
        closeWikiAutocomplete();
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function renderWikiAcPopover() {
        if (!_wikiAcState) return closeWikiAutocomplete();
        const { inputEl, items, activeIdx } = _wikiAcState;
        if (!items.length) return closeWikiAutocomplete();
        const pop = ensureWikiAcPopover();
        pop.innerHTML = items.map((it, idx) => `
            <button type="button" class="pro-wiki-ac-item ${idx === activeIdx ? 'active' : ''}" data-wac-idx="${idx}" role="option">
                <span class="pro-wiki-ac-left">
                    <span class="pro-wiki-ac-badge ${it.kind === 'us' ? 'us' : 'kr'}">${it.kind === 'us' ? 'US' : 'KRX'}</span>
                    <strong class="pro-wiki-ac-name">${esc(it.name)}</strong>
                </span>
                <span class="pro-wiki-ac-code">${esc(it.code)}</span>
            </button>
        `).join('');

        const rect = inputEl.getBoundingClientRect();
        const popW = Math.min(310, Math.max(220, window.innerWidth - 20));
        const left = Math.max(10, Math.min(rect.left, window.innerWidth - popW - 10));
        const spaceBelow = window.innerHeight - rect.bottom;
        const estH = Math.min(240, items.length * 36 + 12);
        const top = spaceBelow >= estH + 8
            ? rect.bottom + 4
            : Math.max(10, rect.top - estH - 4);
        pop.style.width = `${popW}px`;
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
        pop.classList.add('open');

        pop.querySelectorAll('.pro-wiki-ac-item').forEach(btn => {
            btn.addEventListener('mousedown', (ev) => {
                ev.preventDefault();
                const i = Number(btn.getAttribute('data-wac-idx'));
                if (_wikiAcState && _wikiAcState.items[i]) applyWikiAcSelection(_wikiAcState.items[i]);
            });
            btn.addEventListener('mouseenter', () => {
                if (!_wikiAcState) return;
                _wikiAcState.activeIdx = Number(btn.getAttribute('data-wac-idx'));
                pop.querySelectorAll('.pro-wiki-ac-item').forEach((b, j) => b.classList.toggle('active', j === _wikiAcState.activeIdx));
            });
        });
    }

    function attachWikiAutocomplete(inputEl) {
        if (!inputEl || inputEl._dajavataWikiAcBound) return;
        inputEl._dajavataWikiAcBound = true;

        const updateFromInput = () => {
            const val = String(inputEl.value || '');
            const cursorPos = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : val.length;
            const before = val.slice(0, cursorPos);
            const m = before.match(/\[\[([^\]\[\n]{0,30})$/);
            if (!m) {
                if (_wikiAcState && _wikiAcState.inputEl === inputEl) closeWikiAutocomplete();
                return;
            }
            const query = m[1];
            const startIdx = cursorPos - m[0].length;
            const items = queryWikiSuggestions(query, 6);
            if (!items.length) {
                closeWikiAutocomplete();
                return;
            }
            _wikiAcState = { inputEl, startIdx, cursorPos, items, activeIdx: 0 };
            renderWikiAcPopover();
        };

        inputEl.addEventListener('input', updateFromInput);
        inputEl.addEventListener('click', updateFromInput);
        inputEl.addEventListener('blur', () => {
            setTimeout(() => {
                if (_wikiAcState && _wikiAcState.inputEl === inputEl) closeWikiAutocomplete();
            }, 140);
        });
        inputEl.addEventListener('keydown', (e) => {
            if (!_wikiAcState || _wikiAcState.inputEl !== inputEl || !_wikiAcPopEl || !_wikiAcPopEl.classList.contains('open')) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                _wikiAcState.activeIdx = (_wikiAcState.activeIdx + 1) % _wikiAcState.items.length;
                renderWikiAcPopover();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                _wikiAcState.activeIdx = (_wikiAcState.activeIdx - 1 + _wikiAcState.items.length) % _wikiAcState.items.length;
                renderWikiAcPopover();
            } else if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                e.stopPropagation();
                applyWikiAcSelection(_wikiAcState.items[_wikiAcState.activeIdx]);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeWikiAutocomplete();
            }
        });
    }

    window.dajavataAttachWikiAutocomplete = attachWikiAutocomplete;

    if (!window._dajavataWikilinkBound) {
        window._dajavataWikilinkBound = true;
        document.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('.pro-wikilink-chip') : null;
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const term = btn.getAttribute('data-wl-jump-term') || '';
            const resolved = resolveStockByWikiTerm(term);
            if (!resolved || !resolved.code) {
                showProToast(`'${term}' 종목을 찾지 못했습니다. (종목명 또는 코드 확인)`, true);
                return;
            }
            if (typeof window.closeStockBriefingModal === 'function') {
                window.closeStockBriefingModal();
            } else {
                const briefOv = document.getElementById('stock-briefing-modal-overlay');
                if (briefOv) briefOv.classList.remove('active');
            }
            const thOv = document.getElementById('pro-thesis-modal');
            if (thOv) thOv.classList.remove('open');
            closeWikiAutocomplete();
            if (typeof window.openInDajavataScanner === 'function') {
                window.openInDajavataScanner(resolved.code, resolved.name || resolved.code);
            } else {
                openStockInScanner(resolved.code, resolved.name || resolved.code);
            }
        });
    }

    function exportNotesMarkdown() {
        let notesObj = {};
        let thesisObj = {};
        let wlArr = [];
        try {
            const r = JSON.parse(localStorage.getItem('dajavata_stock_notes_v1') || '{}');
            if (r && typeof r === 'object' && !Array.isArray(r)) notesObj = r;
        } catch (e) {}
        try {
            const r = JSON.parse(localStorage.getItem(THESIS_CHECKS_KEY) || '{}');
            if (r && typeof r === 'object' && !Array.isArray(r)) thesisObj = r;
        } catch (e) {}
        try {
            const r = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
            if (Array.isArray(r)) wlArr = r;
        } catch (e) {}

        const wlMap = new Map();
        wlArr.forEach(w => {
            if (!w || !w.code) return;
            wlMap.set(String(w.code).trim().toUpperCase(), w);
        });

        const codeSet = new Set();
        Object.keys(notesObj).forEach(k => {
            const rec = notesObj[k];
            if (rec && (String(rec.memo || '').trim() || (Array.isArray(rec.tags) && rec.tags.length > 0))) {
                codeSet.add(String(k).trim().toUpperCase());
            }
        });
        Object.keys(thesisObj).forEach(k => {
            const rec = thesisObj[k];
            if (rec && (String(rec.thesis || '').trim() || (Array.isArray(rec.checks) && rec.checks.length > 0))) {
                codeSet.add(String(k).trim().toUpperCase());
            }
        });
        wlArr.forEach(w => {
            if (w && w.code && String(w.memo || '').trim()) {
                codeSet.add(String(w.code).trim().toUpperCase());
            }
        });

        const codes = Array.from(codeSet).sort();
        if (codes.length === 0) {
            showProToast('내보낼 종목 메모·투자 논리가 없습니다.', true);
            return false;
        }

        const nowIso = new Date().toISOString();
        const kstYmd = getProKstTodayIso().replace(/-/g, '');
        const lines = [
            '---',
            'title: "DAJAVATA 종목 리서치 노트"',
            `exported_at: "${nowIso}"`,
            'source: DAJAVATA',
            `count: ${codes.length}`,
            '---',
            '',
            '# DAJAVATA 종목 리서치 노트',
            ''
        ];

        const resolveName = (cd) => {
            const w = wlMap.get(cd);
            if (w && w.name) return w.name;
            const kr = (window.allStocks || []).find(s => String(s.code || '').toUpperCase() === cd);
            if (kr && kr.name) return kr.name;
            const us = (proState.usPool || []).find(u => String(u.code || '').toUpperCase() === cd);
            if (us && us.name) return us.name;
            return cd;
        };

        const indentMd = (str) => String(str || '').trim().replace(/\r?\n/g, '\n  ');

        // U-5: Build Backlinks map across all notes / thesis / watchlist memos
        const nameByCodeMap = new Map();
        codes.forEach(cd => nameByCodeMap.set(cd, resolveName(cd)));
        const backlinksMap = new Map(); // targetCode -> Array<{ fromCode, fromName }>
        const backlinkSeen = new Set();
        const addBacklink = (targetCode, fromCode) => {
            const t = String(targetCode || '').trim().toUpperCase();
            const f = String(fromCode || '').trim().toUpperCase();
            if (!t || !f || t === f) return;
            const k = `${t}<-${f}`;
            if (backlinkSeen.has(k)) return;
            backlinkSeen.add(k);
            if (!backlinksMap.has(t)) backlinksMap.set(t, []);
            backlinksMap.get(t).push({ fromCode: f, fromName: nameByCodeMap.get(f) || resolveName(f) });
        };

        codes.forEach(srcCode => {
            const noteRec = notesObj[srcCode] || null;
            const thRec = thesisObj[srcCode] || null;
            const wlRec = wlMap.get(srcCode) || null;
            const combinedText = [
                thRec && thRec.thesis ? String(thRec.thesis) : '',
                noteRec && noteRec.memo ? String(noteRec.memo) : '',
                wlRec && wlRec.memo ? String(wlRec.memo) : ''
            ].join('\n');
            const matches = combinedText.matchAll(/\[\[([^\]\n]{1,40})\]\]/g);
            for (const m of matches) {
                const rawTerm = String(m[1] || '').trim();
                if (!rawTerm) continue;
                const res = resolveStockByWikiTerm(rawTerm);
                if (res && res.code) {
                    addBacklink(res.code, srcCode);
                } else {
                    const lowT = rawTerm.toLowerCase();
                    for (const [candCode, candName] of nameByCodeMap.entries()) {
                        if (candCode.toLowerCase() === lowT || String(candName || '').toLowerCase() === lowT) {
                            addBacklink(candCode, srcCode);
                            break;
                        }
                    }
                }
            }
        });

        codes.forEach(cd => {
            const nm = nameByCodeMap.get(cd) || cd;
            const noteRec = notesObj[cd] || null;
            const thRec = thesisObj[cd] || null;
            const wlRec = wlMap.get(cd) || null;
            const ev = DajavataThesisChecks.evaluateForCode(cd);

            lines.push(`## [[${nm}]] (${cd})`);
            if (noteRec && Array.isArray(noteRec.tags) && noteRec.tags.length > 0) {
                lines.push(`- **태그:** ${noteRec.tags.join(' ')}`);
            }
            if (thRec && String(thRec.thesis || '').trim()) {
                lines.push(`- **투자 논리 (Thesis):** ${indentMd(thRec.thesis)}`);
            }
            if (ev && Array.isArray(ev.results) && ev.results.length > 0) {
                lines.push('- **0-LLM 킬스위치 규칙:**');
                ev.results.forEach(chk => {
                    const mark = chk.status === 'triggered' ? 'x' : ' ';
                    const stLbl = chk.status === 'triggered' ? '🚨 발동' : (chk.status === 'clear' ? '✅ 정상' : '⏳ 대기');
                    lines.push(`  - [${mark}] ${chk.label || chk.metric} (${stLbl}${chk.actualText ? ` · ${chk.actualText}` : ''})`);
                });
            }
            if (noteRec && String(noteRec.memo || '').trim()) {
                lines.push(`- **개인 메모:** ${indentMd(noteRec.memo)}`);
            }
            if (wlRec && String(wlRec.memo || '').trim()) {
                lines.push(`- **워치리스트 메모:** ${indentMd(wlRec.memo)}`);
            }
            if (wlRec && (Number(wlRec.targetPrice) > 0 || Number(wlRec.stopPrice) > 0)) {
                const isUs = isUsStockCode(cd);
                const fp = (v) => isUs ? `$${fmtNum(v, 2)}` : `${fmtNum(v)}원`;
                const parts = [];
                if (Number(wlRec.avgPrice) > 0) parts.push(`평단 ${fp(wlRec.avgPrice)}`);
                if (Number(wlRec.targetPrice) > 0) parts.push(`목표가 ${fp(wlRec.targetPrice)}`);
                if (Number(wlRec.stopPrice) > 0) parts.push(`손절가 ${fp(wlRec.stopPrice)}`);
                if (parts.length) lines.push(`- **감시 기준선:** ${parts.join(' / ')}`);
            }
            const bl = backlinksMap.get(cd);
            if (Array.isArray(bl) && bl.length > 0) {
                lines.push('### 🔗 역링크 (Backlinks)');
                bl.forEach(b => {
                    lines.push(`- [[${b.fromName}]] (${b.fromCode})`);
                });
            }
            lines.push('');
        });

        try {
            const mdText = lines.join('\n');
            const blob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `dajavata_research_notes_${kstYmd}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showProToast(`📥 Obsidian(.md) 리서치 노트 ${codes.length}종목 내보내기 완료!`);
            return true;
        } catch (e) {
            showProToast('Markdown 파일 생성 중 오류가 발생했습니다.', true);
            return false;
        }
    }

    window.dajavataRenderWikiNoteHtml = renderWikiNoteHtml;
    window.dajavataExportNotesMarkdown = exportNotesMarkdown;

    // =========================================================================
    // 0-B. 0-LLM 종목별 투자 논리 & 킬스위치 자동 감시 (Feature #2)
    // =========================================================================
    const THESIS_METRICS = [
        { key: 'price_lte', label: '현재가 ≤ 기준가 (무효화/지지 이탈)', needsValue: true, unit: '가격', placeholder: '예: 70000 또는 120.5' },
        { key: 'price_gte', label: '현재가 ≥ 기준가 (목표/돌파 도달)', needsValue: true, unit: '가격', placeholder: '예: 90000 또는 165' },
        { key: 'dd52_gte', label: '52주 고점 대비 낙폭 ≥ N%', needsValue: true, unit: '%', placeholder: '예: 25' },
        { key: 'per_gte', label: 'PER ≥ N배 (밸류 상단)', needsValue: true, unit: '배', placeholder: '예: 30' },
        { key: 'pbr_gte', label: 'PBR ≥ N배', needsValue: true, unit: '배', placeholder: '예: 3.5' },
        { key: 'lockup_d14', label: 'SEIBro 의무보유 해제 14일 이내', needsValue: false, unit: '일', placeholder: '14' },
        { key: 'earnings_d14', label: '실적발표 14일 이내', needsValue: false, unit: '일', placeholder: '14' }
    ];

    function formatThesisCheckDefaultLabel(metric, value, code) {
        const isUs = isUsStockCode(code);
        const vNum = Number(value);
        const pxStr = Number.isFinite(vNum) ? (isUs ? `$${fmtNum(vNum, 2)}` : `${fmtNum(vNum)}원`) : String(value ?? '');
        switch (metric) {
            case 'price_lte': return `현재가 ≤ ${pxStr} (무효화/지지 이탈)`;
            case 'price_gte': return `현재가 ≥ ${pxStr} (목표/돌파 도달)`;
            case 'dd52_gte': return `52주 고점 대비 낙폭 ≥ ${value}%`;
            case 'per_gte': return `PER ≥ ${value}배 (밸류 상단)`;
            case 'pbr_gte': return `PBR ≥ ${value}배`;
            case 'lockup_d14': return 'SEIBro 의무보유 해제 14일 이내';
            case 'earnings_d14': return '실적발표 14일 이내';
            default: return String(metric || '규칙');
        }
    }

    function lookupSyncStockSnapshot(code, stockHint) {
        const up = String(code || '').trim().toUpperCase();
        if (!up) return {};
        const isUs = isUsStockCode(up);
        const krMatch = Array.isArray(window.allStocks) ? window.allStocks.find(s => s && String(s.code || '').toUpperCase() === up) : null;
        const usPoolMatch = Array.isArray(proState.usPool) ? proState.usPool.find(u => u && String(u.code || '').toUpperCase() === up) : null;
        const usScrMatch = Array.isArray(proState.usScreenerPool) ? proState.usScreenerPool.find(u => u && String(u.code || '').toUpperCase() === up) : null;

        // H-09: Synchronous US fundamentals fallback from window._dajavataQuantHubCache
        let qhMatch = null;
        if (isUs) {
            const qh = window._dajavataQuantHubCache || proState.quantCache;
            if (qh && typeof qh === 'object') {
                const promHit = (qh.promising && Array.isArray(qh.promising.us))
                    ? qh.promising.us.find(it => it && String(it.s || '').trim().toUpperCase() === up)
                    : null;
                const mvHit = (qh.market_view && Array.isArray(qh.market_view.us))
                    ? qh.market_view.us.find(it => it && String(it.ticker || it.s || '').trim().toUpperCase() === up)
                    : null;
                const riseHit = (qh.rising && qh.rising.us && qh.rising.us.info && qh.rising.us.info[up]) || null;
                if (promHit || mvHit || riseHit) {
                    qhMatch = {
                        code: up,
                        name: (mvHit && mvHit.name) || (promHit && promHit.n) || (riseHit && riseHit.n) || up,
                        price: Number((mvHit && mvHit.price) || (promHit && promHit.px) || (riseHit && riseHit.p) || 0),
                        PER: (promHit && promHit.pe != null && promHit.pe !== '') ? Number(promHit.pe) : ((mvHit && mvHit.per != null) ? Number(mvHit.per) : undefined),
                        PBR: (promHit && promHit.pb != null && promHit.pb !== '') ? Number(promHit.pb) : ((mvHit && mvHit.pbr != null) ? Number(mvHit.pbr) : undefined),
                        offHigh52Direct: (promHit && promHit.fh != null && promHit.fh !== '' && Number.isFinite(Number(promHit.fh))) ? Number(promHit.fh) : undefined
                    };
                }
            }
        }

        let wlMatch = null;
        try {
            const rawWl = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
            if (Array.isArray(rawWl)) wlMatch = rawWl.find(w => w && String(w.code || '').toUpperCase() === up) || null;
        } catch (e) {}

        const liveQ = getLiveBusQuote(up);
        const base = Object.assign({}, usPoolMatch || {}, qhMatch || {}, usScrMatch || {}, krMatch || {}, stockHint || {});
        const fallbackPx = Number(
            (stockHint && (stockHint.current_price || stockHint.price || stockHint.lastPrice))
            || (wlMatch && wlMatch.lastPrice)
            || (krMatch && krMatch.current_price)
            || (usScrMatch && usScrMatch.current_price)
            || (qhMatch && qhMatch.price)
            || (usPoolMatch && usPoolMatch.price)
            || 0
        );
        const price = (liveQ && liveQ.price !== null) ? liveQ.price : fallbackPx;
        const name = String(
            (stockHint && stockHint.name)
            || (wlMatch && wlMatch.name)
            || (krMatch && krMatch.name)
            || (usScrMatch && usScrMatch.name)
            || (qhMatch && qhMatch.name)
            || (usPoolMatch && usPoolMatch.name)
            || up
        ).trim();

        let offHigh52 = calcOffHigh52(base);
        if (offHigh52 === null && krMatch) offHigh52 = calcOffHigh52(krMatch);
        if (offHigh52 === null && usScrMatch) offHigh52 = calcOffHigh52(usScrMatch);
        if (offHigh52 === null && qhMatch) offHigh52 = calcOffHigh52(qhMatch);
        if (offHigh52 === null && Number(base.high52Price) > 0 && price > 0) {
            offHigh52 = ((price - Number(base.high52Price)) / Number(base.high52Price)) * 100;
        }

        const pickFinite = (...vals) => {
            for (const v of vals) {
                if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) return Number(v);
            }
            return null;
        };
        const per = pickFinite(stockHint && stockHint.PER, stockHint && stockHint.per, base.PER, base.per, krMatch && krMatch.PER, usScrMatch && usScrMatch.PER, qhMatch && qhMatch.PER);
        const pbr = pickFinite(stockHint && stockHint.PBR, stockHint && stockHint.pbr, base.PBR, base.pbr, krMatch && krMatch.PBR, usScrMatch && usScrMatch.PBR, qhMatch && qhMatch.PBR);

        return { code: up, name, isUs, price: Number.isFinite(price) ? price : 0, offHigh52, per, pbr };
    }

    function getCombinedLockupEntries(mn) {
        if (!mn || !mn.lockup_schedule || typeof mn.lockup_schedule !== 'object') return null;
        const conf = Array.isArray(mn.lockup_schedule.items) ? mn.lockup_schedule.items : [];
        const est = Array.isArray(mn.lockup_schedule.upcomingEstimated) ? mn.lockup_schedule.upcomingEstimated : [];
        if (!conf.length && !est.length && !Array.isArray(mn.lockup_schedule.items)) return null;
        return [...conf, ...est.map(x => ({ ...x, isEstimated: true }))];
    }

    function findNearestLockupWithinDays(code, name, maxDays = 14) {
        const mn = window._dajavataMarketNoteCache;
        const allLockups = getCombinedLockupEntries(mn);
        if (!allLockups) {
            return { loaded: false, hit: null };
        }
        const up = String(code || '').trim().toUpperCase();
        const nmLow = String(name || '').trim().toLowerCase();
        const kstTodayMs = new Date(`${getProKstTodayIso()}T00:00:00+09:00`).getTime();
        let best = null;
        for (const x of allLockups) {
            if (!x) continue;
            const xCode = String(x.code || '').trim().toUpperCase();
            const xName = String(x.name || x.stockName || '').trim().toLowerCase();
            const match = (xCode && xCode === up) || (nmLow.length >= 2 && /[가-힣]/.test(nmLow) && xName === nmLow);
            if (!match) continue;
            const dtStr = String(x.date || '').slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) continue;
            const dDiff = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
            if (dDiff >= 0 && dDiff <= maxDays && (!best || dDiff < best.dDiff)) {
                best = { dDiff, date: dtStr, ratioPct: x.ratioPct != null ? x.ratioPct : x.ratio, isEstimated: !!x.isEstimated, milestone: x.milestone || '' };
            }
        }
        return { loaded: true, hit: best };
    }

    function findNearestEarningsWithinDays(code, maxDays = 14) {
        const qh = window._dajavataQuantHubCache || proState.quantCache;
        const qCal = qh && qh.calendar;
        if (!qCal || typeof qCal !== 'object') {
            return { loaded: false, hit: null };
        }
        const up = String(code || '').trim().toUpperCase();
        const kstTodayMs = new Date(`${getProKstTodayIso()}T00:00:00+09:00`).getTime();
        const earnPool = [];
        if (Array.isArray(qCal.us_earnings)) earnPool.push(...qCal.us_earnings);
        if (qCal.months && typeof qCal.months === 'object') {
            Object.values(qCal.months).forEach(mo => {
                if (!mo || typeof mo !== 'object') return;
                if (Array.isArray(mo.earnings)) earnPool.push(...mo.earnings);
                else if (mo.earnings && typeof mo.earnings === 'object') {
                    Object.entries(mo.earnings).forEach(([dt, arr]) => {
                        if (Array.isArray(arr)) arr.forEach(x => earnPool.push({ ...x, date: (x && x.date) || dt }));
                    });
                }
                if (Array.isArray(mo.us_earnings)) earnPool.push(...mo.us_earnings);
            });
        }
        ['us', 'kr'].forEach(mk => {
            if (qCal[mk] && Array.isArray(qCal[mk].earnings)) earnPool.push(...qCal[mk].earnings);
        });
        let best = null;
        for (const e of earnPool) {
            if (!e) continue;
            const sym = String(e.symbol || e.ticker || e.code || e.s || '').trim().toUpperCase();
            if (sym !== up) continue;
            const dtStr = String(e.date || e.d || '').slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) continue;
            const dDiff = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
            if (dDiff >= 0 && dDiff <= maxDays && (!best || dDiff < best.dDiff)) {
                best = { dDiff, date: dtStr };
            }
        }
        return { loaded: true, hit: best };
    }

    const DajavataThesisChecks = {
        THESIS_CHECKS_KEY,
        METRICS: THESIS_METRICS,

        loadAll() {
            try {
                const raw = localStorage.getItem(THESIS_CHECKS_KEY);
                const parsed = raw ? JSON.parse(raw) : {};
                return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
            } catch (e) {
                return {};
            }
        },

        getForCode(code) {
            const up = String(code || '').trim().toUpperCase();
            if (!up) return { thesis: '', updatedAt: '', checks: [] };
            const all = this.loadAll();
            const rec = all[up];
            if (!rec || typeof rec !== 'object') return { thesis: '', updatedAt: '', checks: [] };
            return {
                thesis: String(rec.thesis || ''),
                updatedAt: String(rec.updatedAt || ''),
                checks: Array.isArray(rec.checks) ? rec.checks.filter(c => c && typeof c === 'object') : []
            };
        },

        saveForCode(code, entry) {
            const up = String(code || '').trim().toUpperCase();
            if (!up) return false;
            try {
                const all = this.loadAll();
                const cleanThesis = String((entry && entry.thesis) || '').trim().slice(0, 600);
                const cleanChecks = Array.isArray(entry && entry.checks)
                    ? entry.checks
                        .filter(c => c && c.metric)
                        .slice(0, 15)
                        .map((c, idx) => ({
                            id: String(c.id || `tc_${Date.now().toString(36)}_${idx}`),
                            metric: String(c.metric),
                            value: c.value !== undefined && c.value !== null && c.value !== '' ? Number(c.value) : null,
                            label: String(c.label || formatThesisCheckDefaultLabel(c.metric, c.value, up)).trim().slice(0, 80)
                        }))
                    : [];
                if (!cleanThesis && cleanChecks.length === 0) {
                    delete all[up];
                } else {
                    all[up] = {
                        thesis: cleanThesis,
                        updatedAt: new Date().toISOString(),
                        checks: cleanChecks
                    };
                }
                localStorage.setItem(THESIS_CHECKS_KEY, JSON.stringify(all));
                try {
                    window.dispatchEvent(new CustomEvent('dajavata:thesis-checks-updated', { detail: { code: up } }));
                } catch (e) {}
                return true;
            } catch (e) {
                return false;
            }
        },

        evaluateSingleCheck(chk, snap) {
            const metric = String((chk && chk.metric) || '');
            const val = chk && chk.value !== null && chk.value !== undefined && chk.value !== '' ? Number(chk.value) : NaN;
            const fmtPx = (v) => snap.isUs ? `$${fmtNum(v, 2)}` : `${fmtNum(v)}원`;
            let status = 'pending';
            let actualText = '데이터 대기';

            if (metric === 'price_lte') {
                if (snap.price > 0 && Number.isFinite(val)) {
                    status = snap.price <= val ? 'triggered' : 'clear';
                    actualText = `현재가 ${fmtPx(snap.price)}`;
                }
            } else if (metric === 'price_gte') {
                if (snap.price > 0 && Number.isFinite(val)) {
                    status = snap.price >= val ? 'triggered' : 'clear';
                    actualText = `현재가 ${fmtPx(snap.price)}`;
                }
            } else if (metric === 'dd52_gte') {
                if (snap.offHigh52 !== null && Number.isFinite(val)) {
                    const ddPct = Math.max(0, -snap.offHigh52);
                    status = ddPct >= val ? 'triggered' : 'clear';
                    actualText = `52주 고점 대비 -${ddPct.toFixed(1)}%`;
                }
            } else if (metric === 'per_gte') {
                if (snap.per !== null && Number.isFinite(snap.per) && Number.isFinite(val)) {
                    if (snap.per <= 0) {
                        status = 'clear';
                        actualText = '적자/산출불가';
                    } else {
                        status = snap.per >= val ? 'triggered' : 'clear';
                        actualText = `현재 PER ${snap.per.toFixed(1)}배`;
                    }
                }
            } else if (metric === 'pbr_gte') {
                if (snap.pbr !== null && Number.isFinite(snap.pbr) && Number.isFinite(val)) {
                    if (snap.pbr <= 0) {
                        status = 'clear';
                        actualText = '적자/산출불가';
                    } else {
                        status = snap.pbr >= val ? 'triggered' : 'clear';
                        actualText = `현재 PBR ${snap.pbr.toFixed(2)}배`;
                    }
                }
            } else if (metric === 'lockup_d14') {
                const maxD = Number.isFinite(val) && val > 0 ? val : 14;
                const lk = findNearestLockupWithinDays(snap.code, snap.name, maxD);
                if (!lk.loaded) {
                    status = 'pending';
                    actualText = 'SEIBro 캐시 대기';
                } else if (lk.hit) {
                    status = 'triggered';
                    actualText = `${lk.hit.dDiff === 0 ? 'D-DAY' : `D-${lk.hit.dDiff}`} (${lk.hit.date})`;
                } else {
                    status = 'clear';
                    actualText = `${maxD}일 내 해제 없음`;
                }
            } else if (metric === 'earnings_d14') {
                const maxD = Number.isFinite(val) && val > 0 ? val : 14;
                const er = findNearestEarningsWithinDays(snap.code, maxD);
                if (!er.loaded) {
                    status = 'pending';
                    actualText = '캘린더 캐시 대기';
                } else if (er.hit) {
                    status = 'triggered';
                    actualText = `${er.hit.dDiff === 0 ? 'D-DAY' : `D-${er.hit.dDiff}`} (${er.hit.date})`;
                } else {
                    status = 'clear';
                    actualText = `${maxD}일 내 발표 없음`;
                }
            }
            return {
                ...chk,
                label: chk.label || formatThesisCheckDefaultLabel(metric, val, snap.code),
                status,
                actualText
            };
        },

        evaluateForCode(code, stockHint) {
            const up = String(code || '').trim().toUpperCase();
            const rec = this.getForCode(up);
            const snap = lookupSyncStockSnapshot(up, stockHint);
            const results = (rec.checks || []).map(chk => this.evaluateSingleCheck(chk, snap));
            let triggeredCount = 0;
            let clearCount = 0;
            let pendingCount = 0;
            results.forEach(r => {
                if (r.status === 'triggered') triggeredCount++;
                else if (r.status === 'clear') clearCount++;
                else pendingCount++;
            });
            return {
                code: up,
                thesis: rec.thesis,
                updatedAt: rec.updatedAt,
                results,
                triggeredCount,
                clearCount,
                pendingCount
            };
        },

        evaluateAll(codes) {
            const all = this.loadAll();
            const targetCodes = Array.isArray(codes)
                ? Array.from(new Set(codes.map(c => String(c || '').trim().toUpperCase()).filter(Boolean)))
                : Object.keys(all);
            const byCode = {};
            let totalChecks = 0;
            let triggeredCount = 0;
            let clearCount = 0;
            let pendingCount = 0;
            const triggeredCodes = [];
            const checkedCodes = [];

            targetCodes.forEach(cd => {
                const ev = this.evaluateForCode(cd);
                byCode[cd] = ev;
                if (ev.results.length > 0 || ev.thesis) checkedCodes.push(cd);
                totalChecks += ev.results.length;
                triggeredCount += ev.triggeredCount;
                clearCount += ev.clearCount;
                pendingCount += ev.pendingCount;
                if (ev.triggeredCount > 0) triggeredCodes.push(cd);
            });

            return { byCode, totalChecks, triggeredCount, clearCount, pendingCount, triggeredCodes, checkedCodes };
        },

        openEditorModal(code, name, onSaved, stockHint) {
            const up = String(code || '').trim().toUpperCase();
            if (!up) return;
            const snap = lookupSyncStockSnapshot(up, stockHint || { code: up, name });
            const displayName = String(name || snap.name || up).trim();
            const existing = this.getForCode(up);
            let draftChecks = (existing.checks || []).map(c => ({ ...c }));

            let modal = document.getElementById('pro-thesis-modal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'pro-thesis-modal';
                modal.className = 'pro-thesis-overlay';
                modal.setAttribute('role', 'dialog');
                modal.setAttribute('aria-modal', 'true');
                document.body.appendChild(modal);

                modal.addEventListener('click', (e) => {
                    if (e.target === modal) {
                        closeWikiAutocomplete();
                        modal.classList.remove('open');
                    }
                });
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && modal.classList.contains('open')) {
                        if (_wikiAcPopEl && _wikiAcPopEl.classList.contains('open')) {
                            closeWikiAutocomplete();
                            return;
                        }
                        modal.classList.remove('open');
                    }
                });
            }

            const fmtPx = (v) => snap.isUs ? `$${fmtNum(v, 2)}` : `${fmtNum(v)}원`;
            const pxBadge = snap.price > 0 ? `현재가 ${fmtPx(snap.price)}` : '현재가 조회 대기';

            modal.innerHTML = `
                <div class="pro-thesis-card">
                    <div class="pro-thesis-head">
                        <div class="pro-thesis-title-wrap">
                            <h3>🛡️ 0-LLM 투자 논리 & 킬스위치</h3>
                            <div class="pro-thesis-sub">
                                <strong>${esc(displayName)}</strong>
                                <span class="pro-thesis-code">${esc(up)}</span>
                                <span class="pro-thesis-px">${esc(pxBadge)}</span>
                            </div>
                        </div>
                        <button type="button" class="pro-thesis-close" id="pro-th-close" aria-label="닫기">✕</button>
                    </div>
                    <div class="pro-thesis-body">
                        <div class="pro-thesis-field">
                            <label for="pro-th-text">핵심 투자 논리 (Thesis) — <code>[[종목명]]</code> 링크 지원</label>
                            <textarea id="pro-th-text" class="pro-input pro-thesis-textarea" rows="3" maxlength="600" placeholder="예: HBM 증설 수혜 관찰, [[SK하이닉스]]와 동조화 여부 체크. 영업이익률 꺾이면 가설 재검토...">${esc(existing.thesis || '')}</textarea>
                            <div id="pro-th-wiki-prev" class="pro-thesis-wiki-prev" style="display:none;"></div>
                        </div>

                        <div class="pro-thesis-quick-row">
                            <span class="pro-thesis-quick-lbl">빠른 규칙:</span>
                            ${snap.price > 0 ? `
                                <button type="button" class="pro-btn sm" data-th-quick="sl7">현재가 -7% 무효화</button>
                                <button type="button" class="pro-btn sm" data-th-quick="tp15">현재가 +15% 목표</button>
                            ` : ''}
                            <button type="button" class="pro-btn sm" data-th-quick="lockup">🔓 의무보유 14일</button>
                            <button type="button" class="pro-btn sm" data-th-quick="earn">📅 실적발표 14일</button>
                        </div>

                        <div class="pro-thesis-add-box">
                            <div class="pro-thesis-add-grid">
                                <select id="pro-th-metric" class="pro-select">
                                    ${THESIS_METRICS.map(m => `<option value="${esc(m.key)}">${esc(m.label)}</option>`).join('')}
                                </select>
                                <input type="number" step="any" id="pro-th-val" class="pro-input" placeholder="기준값 입력">
                                <input type="text" id="pro-th-lbl" class="pro-input" maxlength="80" placeholder="메모 라벨 (선택)">
                                <button type="button" class="pro-btn primary" id="pro-th-add-btn">+ 규칙 추가</button>
                            </div>
                        </div>

                        <div class="pro-thesis-list-head">
                            <span>등록된 0-LLM 자동 감시 규칙 (실시간 평가 미리보기)</span>
                            <span id="pro-th-eval-summary" class="pro-thesis-eval-sum"></span>
                        </div>
                        <div id="pro-th-check-list" class="pro-thesis-check-list"></div>
                    </div>
                    <div class="pro-thesis-foot">
                        <button type="button" class="pro-btn danger" id="pro-th-clear">초기화</button>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="pro-btn" id="pro-th-cancel">취소</button>
                            <button type="button" class="pro-btn primary" id="pro-th-save">💾 저장</button>
                        </div>
                    </div>
                </div>
            `;

            const textEl = modal.querySelector('#pro-th-text');
            const wikiPrevEl = modal.querySelector('#pro-th-wiki-prev');
            const metricEl = modal.querySelector('#pro-th-metric');
            const valEl = modal.querySelector('#pro-th-val');
            const lblEl = modal.querySelector('#pro-th-lbl');
            const listEl = modal.querySelector('#pro-th-check-list');
            const sumEl = modal.querySelector('#pro-th-eval-summary');

            const syncWikiPrev = () => {
                const v = textEl.value || '';
                if (/\[\[([^\]\n]{1,40})\]\]/.test(v)) {
                    wikiPrevEl.style.display = 'flex';
                    wikiPrevEl.innerHTML = `<span class="pro-muted" style="font-size:11px;">🔗 링크 미리보기:</span> <span>${renderWikiNoteHtml(v)}</span>`;
                } else {
                    wikiPrevEl.style.display = 'none';
                    wikiPrevEl.innerHTML = '';
                }
            };
            syncWikiPrev();
            textEl.addEventListener('input', syncWikiPrev);
            attachWikiAutocomplete(textEl);

            const syncMetricInput = () => {
                const meta = THESIS_METRICS.find(m => m.key === metricEl.value) || THESIS_METRICS[0];
                if (meta.needsValue) {
                    valEl.disabled = false;
                    valEl.style.opacity = '1';
                    valEl.placeholder = meta.placeholder || '기준값';
                } else {
                    valEl.value = '';
                    valEl.disabled = true;
                    valEl.style.opacity = '0.45';
                    valEl.placeholder = '자동 (14일 이내)';
                }
            };
            syncMetricInput();
            metricEl.addEventListener('change', syncMetricInput);

            const renderDraftList = () => {
                if (draftChecks.length === 0) {
                    sumEl.textContent = '규칙 없음';
                    listEl.innerHTML = '<div class="pro-thesis-empty">등록된 킬스위치 규칙이 없습니다. 위에서 가격·밸류·일정 조건을 추가하면 0-LLM으로 실시간 감시합니다.</div>';
                    return;
                }
                const evaluated = draftChecks.map(c => this.evaluateSingleCheck(c, snap));
                const trig = evaluated.filter(r => r.status === 'triggered').length;
                const clr = evaluated.filter(r => r.status === 'clear').length;
                sumEl.innerHTML = `<span class="pro-th-pill clear">Clear ${clr}</span> <span class="pro-th-pill ${trig > 0 ? 'trig' : 'idle'}">Triggered ${trig}</span>`;
                listEl.innerHTML = evaluated.map((r, idx) => {
                    const stCls = r.status === 'triggered' ? 'trig' : (r.status === 'clear' ? 'clear' : 'pend');
                    const stTxt = r.status === 'triggered' ? '🚨 발동' : (r.status === 'clear' ? '✅ 정상' : '⏳ 대기');
                    return `
                        <div class="pro-thesis-row ${stCls}">
                            <div class="pro-thesis-row-main">
                                <span class="pro-th-pill ${stCls}">${stTxt}</span>
                                <span class="pro-thesis-row-lbl">${esc(r.label)}</span>
                                <span class="pro-thesis-row-act">${esc(r.actualText)}</span>
                            </div>
                            <button type="button" class="pro-btn sm danger" data-th-del="${idx}" title="규칙 삭제">삭제</button>
                        </div>
                    `;
                }).join('');
                listEl.querySelectorAll('[data-th-del]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const i = Number(btn.getAttribute('data-th-del'));
                        draftChecks.splice(i, 1);
                        renderDraftList();
                    });
                });
            };
            renderDraftList();

            modal.querySelector('#pro-th-add-btn').addEventListener('click', () => {
                const metric = metricEl.value;
                const meta = THESIS_METRICS.find(m => m.key === metric);
                let val = null;
                if (meta && meta.needsValue) {
                    const parsed = Number(valEl.value);
                    if (!valEl.value.trim() || !Number.isFinite(parsed) || parsed <= 0) {
                        showProToast('유효한 숫자 기준값을 입력하세요.', true);
                        valEl.focus();
                        return;
                    }
                    val = parsed;
                } else {
                    val = 14;
                }
                const customLbl = String(lblEl.value || '').trim();
                draftChecks.push({
                    id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                    metric,
                    value: val,
                    label: customLbl || formatThesisCheckDefaultLabel(metric, val, up)
                });
                valEl.value = '';
                lblEl.value = '';
                renderDraftList();
            });

            modal.querySelectorAll('[data-th-quick]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const q = btn.getAttribute('data-th-quick');
                    const rThesisPx = (raw) => (typeof window.dajavataRoundAssetPrice === 'function'
                        ? window.dajavataRoundAssetPrice(raw, { code: up, isUs: snap.isUs, isCryptoKrw: up.startsWith('KRW-') })
                        : (snap.isUs ? Number(raw.toFixed(raw < 1 ? 4 : 2)) : Math.round(raw)));
                    if (q === 'sl7' && snap.price > 0) {
                        const v = rThesisPx(snap.price * 0.93);
                        draftChecks.push({ id: `tc_${Date.now().toString(36)}_sl`, metric: 'price_lte', value: v, label: formatThesisCheckDefaultLabel('price_lte', v, up) });
                    } else if (q === 'tp15' && snap.price > 0) {
                        const v = rThesisPx(snap.price * 1.15);
                        draftChecks.push({ id: `tc_${Date.now().toString(36)}_tp`, metric: 'price_gte', value: v, label: formatThesisCheckDefaultLabel('price_gte', v, up) });
                    } else if (q === 'lockup') {
                        if (!draftChecks.some(c => c.metric === 'lockup_d14')) {
                            draftChecks.push({ id: `tc_${Date.now().toString(36)}_lk`, metric: 'lockup_d14', value: 14, label: 'SEIBro 의무보유 해제 14일 이내' });
                        }
                    } else if (q === 'earn') {
                        if (!draftChecks.some(c => c.metric === 'earnings_d14')) {
                            draftChecks.push({ id: `tc_${Date.now().toString(36)}_er`, metric: 'earnings_d14', value: 14, label: '실적발표 14일 이내' });
                        }
                    }
                    renderDraftList();
                });
            });

            const closeModal = () => modal.classList.remove('open');
            modal.querySelector('#pro-th-close').addEventListener('click', closeModal);
            modal.querySelector('#pro-th-cancel').addEventListener('click', closeModal);
            modal.querySelector('#pro-th-clear').addEventListener('click', () => {
                if (!confirm(`[${displayName}]의 투자 논리와 킬스위치 규칙을 모두 초기화하시겠습니까?`)) return;
                this.saveForCode(up, { thesis: '', checks: [] });
                showProToast(`🗑️ [${displayName}] 논리·킬스위치 규칙이 초기화되었습니다.`);
                closeModal();
                if (typeof onSaved === 'function') onSaved(this.evaluateForCode(up, snap));
            });
            modal.querySelector('#pro-th-save').addEventListener('click', () => {
                this.saveForCode(up, { thesis: textEl.value, checks: draftChecks });
                const ev = this.evaluateForCode(up, snap);
                showProToast(`🛡️ [${displayName}] 투자 논리·킬스위치 저장 완료 (규칙 ${ev.results.length}건${ev.triggeredCount > 0 ? ` · 🚨 발동 ${ev.triggeredCount}건` : ''})`);
                closeModal();
                if (typeof onSaved === 'function') onSaved(ev);
            });

            modal.classList.add('open');
        }
    };

    window.DajavataThesisChecks = DajavataThesisChecks;

    function getThemeCapPct() {
        try {
            const raw = Number(localStorage.getItem(THEME_CAP_KEY));
            if ([30, 40, 50, 60].includes(raw)) return raw;
        } catch (e) {}
        return 40;
    }

    function buildUsSectorCodeMap() {
        const map = new Map();
        try {
            const trees = window.MainHome && typeof window.MainHome.getSectorTrees === 'function'
                ? window.MainHome.getSectorTrees()
                : null;
            if (trees && Array.isArray(trees.us)) {
                trees.us.forEach(sec => {
                    const sName = String(sec.sector || '').trim();
                    if (!sName) return;
                    (sec.stocks || []).forEach(st => {
                        if (st && st.code) map.set(String(st.code).trim().toUpperCase(), sName);
                    });
                });
            }
        } catch (e) {}
        try {
            const qh = window._dajavataQuantHubCache || proState.quantCache;
            const mvUs = (qh && qh.market_view && Array.isArray(qh.market_view.us)) ? qh.market_view.us : [];
            mvUs.forEach(it => {
                if (!it) return;
                const sym = String(it.ticker || it.s || '').trim().toUpperCase();
                const sec = String(it.sector || it.industry || '').trim();
                if (sym && sec && !map.has(sym)) map.set(sym, sec);
            });
        } catch (e) {}
        return map;
    }

    function computeWatchlistThemeOverlap(list) {
        const liveFx = getLiveUsdKrw();
        const krList = [];
        const usList = [];
        (Array.isArray(list) ? list : []).forEach(it => {
            const cd = String(it && it.code || '').trim().toUpperCase();
            if (!cd) return;
            if (isUsStockCode(cd)) usList.push(it);
            else krList.push(it);
        });

        // 1) US Sector Overlap (independent of KR theme store)
        const usHasPositions = usList.some(it => Number(it.qty || 0) > 0 && Number(it.lastPrice || it.avgPrice || 0) > 0);
        const usSectorMap = buildUsSectorCodeMap();
        const usBySec = new Map();
        let usTotalW = 0;
        usList.forEach(it => {
            const cd = String(it.code || '').trim().toUpperCase();
            const w = usHasPositions
                ? (Number(it.qty || 0) > 0 ? Number(it.lastPrice || it.avgPrice || 1) * Number(it.qty) : 0)
                : 1;
            if (w <= 0) return;
            const secName = usSectorMap.get(cd) || 'US 기타 섹터';
            if (!usBySec.has(secName)) usBySec.set(secName, { sectorName: secName, members: [], wSum: 0 });
            const bucket = usBySec.get(secName);
            bucket.members.push({ code: cd, name: String(it.name || cd).trim(), weight: w });
            bucket.wSum += w;
            usTotalW += w;
        });
        const usAllSectors = Array.from(usBySec.values()).map(b => ({
            sectorName: b.sectorName,
            members: b.members,
            count: b.members.length,
            pct: usTotalW > 0 ? (b.wSum / usTotalW) * 100 : 0,
            isOverlap: b.members.length >= 2
        }));
        const usOverlaps = usAllSectors.filter(s => s.isOverlap).sort((a, b) => b.pct - a.pct || b.count - a.count);
        const usSectors = (usOverlaps.length > 0 ? usOverlaps : usAllSectors.sort((a, b) => b.pct - a.pct)).slice(0, 5);

        // 2) KR Theme Overlap (uses KR-only position check so US qty>0 never zeroes out KR stocks!)
        const store = window.globalThemeDetailsStore;
        const krHasPositions = krList.some(it => Number(it.qty || 0) > 0 && Number(it.lastPrice || it.avgPrice || 0) > 0);
        if (!store || typeof store !== 'object' || Object.keys(store).length === 0) {
            return {
                loaded: false,
                items: [],
                hasPositions: krHasPositions,
                krCount: krList.length,
                usCount: usList.length,
                usSectors,
                usHasPositions
            };
        }

        const krEntries = [];
        let krTotalW = 0;
        krList.forEach(it => {
            const cd = String(it.code || '').trim().toUpperCase();
            const w = krHasPositions
                ? (Number(it.qty || 0) > 0 ? Number(it.lastPrice || it.avgPrice || 1) * Number(it.qty) : 0)
                : 1;
            if (w > 0) {
                krEntries.push({ code: cd, name: String(it.name || cd).trim(), weight: w });
                krTotalW += w;
            }
        });

        const results = [];
        if (krTotalW > 0 && krEntries.length > 0) {
            Object.entries(store).forEach(([themeName, stockArr]) => {
                if (!Array.isArray(stockArr) || stockArr.length === 0) return;
                const themeCodes = new Set();
                const themeNames = new Set();
                stockArr.forEach(s => {
                    if (!s) return;
                    if (s.code) themeCodes.add(String(s.code).trim().toUpperCase());
                    if (s.name) themeNames.add(String(s.name).trim());
                });
                const members = krEntries.filter(it => themeCodes.has(it.code) || themeNames.has(it.name));
                if (members.length === 0) return;
                const wSum = members.reduce((acc, m) => acc + m.weight, 0);
                const pct = (wSum / krTotalW) * 100;
                results.push({
                    themeName,
                    members,
                    count: members.length,
                    pct,
                    isOverlap: members.length >= 2
                });
            });
        }

        const overlaps = results.filter(r => r.isOverlap).sort((a, b) => b.pct - a.pct || b.count - a.count);
        const finalItems = overlaps.length > 0
            ? overlaps.slice(0, 5)
            : results.sort((a, b) => b.pct - a.pct).slice(0, 5);

        return {
            loaded: true,
            items: finalItems,
            hasOverlap: overlaps.length > 0,
            hasPositions: krHasPositions,
            krCount: krList.length,
            usCount: usList.length,
            usSectors,
            usHasPositions,
            liveFx
        };
    }

    function lazyFetchThemeStoreForWatchlist() {
        if (window.globalThemeDetailsStore && Object.keys(window.globalThemeDetailsStore).length > 20) return;
        if (proState._themeStoreFetched) return;
        proState._themeStoreFetched = true;
        ensureIntelCaches({ need: ['themeDetails'] }).then((res) => {
            if (!res || !res.themeDetails) {
                proState._themeStoreFetched = false;
                return;
            }
            const box = document.getElementById('pro-workspace-container');
            if (proState.activeView === 'pro-watchlist' && box && box.style.display !== 'none') {
                const latest = loadWatchlist();
                if (!updateWatchlistPartial(box, latest)) {
                    renderWatchlistView(box, false);
                }
            }
        }).catch(() => {
            proState._themeStoreFetched = false;
        });
    }

    // =========================================================================
    // 0-C. Morning Action Triage Queue Builder (U-6)
    // =========================================================================
    function buildMorningTriageItems() {
        const items = [];
        const seen = new Set();
        const pushUnique = (obj) => {
            if (!obj || !obj.id || seen.has(obj.id)) return;
            seen.add(obj.id);
            items.push(obj);
        };

        // Gather user's active universe: Watchlist + Thesis Checks + TraderRoom Focus/Plans + X-Ray holdings
        const stockMap = new Map(); // code -> { code, name, price }
        const regStock = (codeRaw, nameRaw, pxRaw) => {
            const c = String(codeRaw || '').trim().toUpperCase();
            if (!c) return;
            const prev = stockMap.get(c);
            const n = String(nameRaw || (prev && prev.name) || c).trim();
            const px = Number(pxRaw || (prev && prev.price) || 0);
            stockMap.set(c, { code: c, name: (n && n !== c) ? n : ((prev && prev.name) || c), price: px });
        };

        loadWatchlist().forEach(w => { if (w && w.code) regStock(w.code, w.name, w.lastPrice || w.avgPrice); });
        try {
            const thAll = DajavataThesisChecks.loadAll();
            Object.keys(thAll).forEach(cd => regStock(cd, cd, 0));
        } catch (e) {}
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            (Array.isArray(tdb.plans) ? tdb.plans : []).forEach(pl => {
                if (!pl || pl.isSample === true || pl.id === 'plan-sample-1') return;
                if (pl.status && pl.status !== '진행중' && pl.status !== '초안' && pl.status !== '대기' && pl.status !== '관찰중') return;
                if (pl.stockCode || pl.code) regStock(pl.stockCode || pl.code, pl.stockName || pl.name, pl.entryPrice);
            });
        } catch (e) {}
        try {
            const xr = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
            // [v150 P2-09] Ignore unedited default X-Ray presets
            if (xr && xr.userEdited === true && Array.isArray(xr.holdings)) {
                xr.holdings.forEach(h => {
                    if (h && (h.code || h.symbol)) regStock(h.code || h.symbol, h.name, 0);
                });
            }
        } catch (e) {}

        // Enrich names from global allStocks / usPool
        stockMap.forEach((st, cd) => {
            if (st.name === cd) {
                const kr = Array.isArray(window.allStocks) ? window.allStocks.find(s => s && String(s.code || '').toUpperCase() === cd) : null;
                if (kr && kr.name) st.name = kr.name;
            }
        });

        const universe = Array.from(stockMap.values());
        if (universe.length === 0) return [];

        // (a) Triggered 0-LLM Kill-Switches
        try {
            const evAll = DajavataThesisChecks.evaluateAll(universe.map(u => u.code));
            (evAll.triggeredCodes || []).forEach(cd => {
                const ev = evAll.byCode[cd];
                const st = stockMap.get(cd) || { code: cd, name: cd };
                const firstTrig = ev && Array.isArray(ev.results) ? ev.results.find(r => r.status === 'triggered') : null;
                pushUnique({
                    id: `ks:${cd}`,
                    kind: 'killswitch',
                    priority: 1,
                    tone: 'high',
                    badge: `🚨 킬스위치 ${ev.triggeredCount}건`,
                    code: cd,
                    name: st.name || cd,
                    detail: firstTrig ? `${firstTrig.label}${firstTrig.actualText ? ` (${firstTrig.actualText})` : ''}` : '등록된 킬스위치 규칙 발동 관찰',
                    date: getProKstTodayIso()
                });
            });
        } catch (e) {}

        // (b) Negative-Catalyst alerts (U-2)
        universe.forEach(st => {
            const cats = findNegativeCatalysts(st.code, st.name);
            if (cats.length > 0) {
                const top = cats[0];
                pushUnique({
                    id: `cat:${st.code}:${top.keyword}`,
                    kind: 'catalyst',
                    priority: 2,
                    tone: 'high',
                    badge: `📰 공시·속보 (${top.keyword})`,
                    code: st.code,
                    name: st.name || st.code,
                    detail: top.title,
                    date: top.date || getProKstTodayIso(),
                    url: top.url || ''
                });
            }
        });

        // (c) D-7 SEIBro lockup releases
        universe.forEach(st => {
            const lk = findNearestLockupWithinDays(st.code, st.name, 7);
            if (lk && lk.hit) {
                const dTxt = lk.hit.dDiff === 0 ? 'D-DAY' : `D-${lk.hit.dDiff}`;
                const rTxt = lk.hit.ratioPct != null ? ` · 물량 ${Number(lk.hit.ratioPct).toFixed(1)}%` : '';
                pushUnique({
                    id: `lk:${st.code}:${lk.hit.date}`,
                    kind: 'lockup',
                    priority: 3,
                    tone: 'warn',
                    badge: `🔓 의무보유 ${dTxt}`,
                    code: st.code,
                    name: st.name || st.code,
                    detail: `SEIBro 의무보유 해제 예정 (${lk.hit.date}${rTxt})`,
                    date: lk.hit.date
                });
            }
        });

        // (d) D-7 Earnings for watched/held stocks
        universe.forEach(st => {
            const er = findNearestEarningsWithinDays(st.code, 7);
            if (er && er.hit) {
                const dTxt = er.hit.dDiff === 0 ? 'D-DAY' : `D-${er.hit.dDiff}`;
                pushUnique({
                    id: `er:${st.code}:${er.hit.date}`,
                    kind: 'earnings',
                    priority: 4,
                    tone: 'info',
                    badge: `📅 실적발표 ${dTxt}`,
                    code: st.code,
                    name: st.name || st.code,
                    detail: `실적발표 예정 (${er.hit.date})`,
                    date: er.hit.date
                });
            }
        });

        items.sort((a, b) => a.priority - b.priority || String(a.date || '').localeCompare(String(b.date || '')));
        return items.slice(0, 12);
    }

    window.dajavataBuildMorningTriageItems = buildMorningTriageItems;

    // =========================================================================
    // 0. Data Helpers (KR + US Stock Pool)
    // =========================================================================
    async function ensureStocksLoaded() {
        if (Array.isArray(window.allStocks) && window.allStocks.length > 50) {
            return window.allStocks;
        }
        if (typeof window.loadAllStocks === 'function') {
            try {
                const res = await window.loadAllStocks();
                if (Array.isArray(res) && res.length > 0) return res;
            } catch (e) {}
        }
        return window.allStocks || [];
    }

    async function ensureUsPoolLoaded() {
        if (proState.usPoolLoaded && proState.usScreenerPool.length > 0) return proState.usPool;
        const map = new Map();
        try {
            const scannerState = typeof window.ChartScanner?.getState === 'function' ? window.ChartScanner.getState() : null;
            const csPool = scannerState?.overseasUniverse || [];
            csPool.forEach(s => {
                if (s && s.code) map.set(String(s.code).toUpperCase(), { code: String(s.code).toUpperCase(), name: s.name || s.code, price: s.price || 0, chg: s.changeRate || 0 });
            });
        } catch (e) {}

        if (!proState.quantCache || proState.usScreenerPool.length === 0) {
            try {
                // [v242 S05] Never skip US slice fetch when _dajavataQuantHubCache only holds KR slice
                let qh = (window._dajavataQuantHubCache && window._dajavataQuantHubCache.rising && window._dajavataQuantHubCache.rising.us)
                    ? window._dajavataQuantHubCache
                    : null;
                if (!qh && window._dajavataQuantHubPromise) {
                    const pQh = await window._dajavataQuantHubPromise;
                    if (pQh && pQh.rising && pQh.rising.us) qh = pQh;
                }
                if (!qh && typeof window.dajavataLoadQuantHubCache === 'function') {
                    const sQh = await window.dajavataLoadQuantHubCache();
                    if (sQh && sQh.rising && sQh.rising.us) qh = sQh;
                }
                if (!qh) {
                    const cb = Math.floor(Date.now() / 180000);
                    const fetchQ = async (u) => {
                        const ctrl = new AbortController();
                        const tid = setTimeout(() => ctrl.abort(), 4000);
                        try {
                            const r = await fetch(u, { cache: 'no-cache', signal: ctrl.signal });
                            if (!r.ok) return null;
                            const d = await r.json();
                            return (d && (d.market_view || d.rising)) ? d : null;
                        } catch (e) {
                            return null;
                        } finally {
                            clearTimeout(tid);
                        }
                    };
                    const [krS, usS] = await Promise.all([
                        fetchQ(`data/quant_hub_kr.json?t=${cb}`),
                        fetchQ(`data/quant_hub_us.json?t=${cb}`)
                    ]);
                    if (krS || usS) {
                        if (typeof window.dajavataMergeQuantSlices === 'function') {
                            qh = window.dajavataMergeQuantSlices(krS, usS);
                        } else {
                            qh = Object.assign({}, krS || {}, usS || {});
                            ['market_view', 'rising', 'promising', 'ranking', 'peer', 'etf_finder', 'guru'].forEach(sec => {
                                if ((krS && krS[sec]) || (usS && usS[sec])) qh[sec] = Object.assign({}, (krS && krS[sec]) || {}, (usS && usS[sec]) || {});
                            });
                            qh.money_flow = Object.assign({}, (usS && usS.money_flow) || {}, (krS && krS.money_flow) || {});
                        }
                    } else {
                        qh = await fetchQ(`data/quant_hub_cache.json?t=${cb}`)
                            || await fetchQ(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/quant_hub_cache.json?t=${cb}`);
                    }
                    if (qh) {
                        window._dajavataQuantHubCache = (typeof window.dajavataMergeQuantSlices === 'function')
                            ? window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, qh)
                            : qh;
                        qh = window._dajavataQuantHubCache;
                    }
                }
                if (qh) {
                    proState.quantCache = qh;
                    const addRows = (arr, kSym, kName, kPx, kChg) => {
                        (arr || []).forEach(it => {
                            const sym = String(it[kSym] || '').trim().toUpperCase();
                            if (sym && !map.has(sym)) {
                                map.set(sym, {
                                    code: sym,
                                    name: it[kName] || sym,
                                    price: Number(it[kPx] || 0),
                                    chg: Number(it[kChg] || 0)
                                });
                            }
                        });
                    };
                    addRows(qh?.market_view?.us, 'ticker', 'name', 'price', 'chg');
                    addRows(qh?.etf_finder?.us, 'ticker', 'name', 'price', 'chg');
                    addRows(qh?.promising?.us, 's', 'n', 'px', 'chg');
                    if (qh?.rising?.us?.info && typeof qh.rising.us.info === 'object') {
                        Object.entries(qh.rising.us.info).forEach(([sym, info]) => {
                            const u = String(sym || '').trim().toUpperCase();
                            if (u && !map.has(u) && info) {
                                map.set(u, { code: u, name: info.n || u, price: Number(info.p || 0), chg: Number(info.d || 0) });
                            }
                        });
                    }
                    proState.usScreenerPool = buildUsScreenerPool(qh);
                }
            } catch (e) {}
        }
        proState.usPool = Array.from(map.values());
        proState.usPoolLoaded = proState.usScreenerPool.length > 0;
        return proState.usPool;
    }

    function buildUsScreenerPool(qh) {
        const bySym = new Map();
        const upsert = (sym, patch) => {
            const code = String(sym || '').trim().toUpperCase();
            if (!code) return;
            const cur = bySym.get(code) || {
                code,
                name: code,
                current_price: 0,
                day1: 0,
                day3: 0,
                marcap: 0,
                PER: 0,
                PBR: 0,
                offHigh52Direct: null,
                neglect52: undefined,
                isOverseas: true,
                market: 'US'
            };
            Object.entries(patch).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && Number.isNaN(v))) {
                    if ((k === 'current_price' || k === 'marcap') && Number(v) <= 0) return;
                    if (k === 'name' && cur.name !== code && v === code) return;
                    cur[k] = v;
                }
            });
            bySym.set(code, cur);
        };

        // 1) market_view.us (실시간 대표 시총/거래대금/전일비)
        (qh?.market_view?.us || []).forEach(it => {
            upsert(it.ticker || it.s, {
                name: it.name || it.ticker,
                current_price: Number(it.price || 0),
                day1: Number(it.chg || 0),
                marcap: Number(it.marketCap || 0),
                market: it.exchange || 'US'
            });
        });

        // 2) rising.us.info (급등 초입 유니버스: 일간 d, 1개월 m1, 시총 c, 현재가 p)
        if (qh?.rising?.us?.info && typeof qh.rising.us.info === 'object') {
            Object.entries(qh.rising.us.info).forEach(([sym, info]) => {
                if (!info) return;
                const existing = bySym.get(String(sym).toUpperCase());
                upsert(sym, {
                    name: info.n || sym,
                    current_price: Number(info.p || 0),
                    day1: (existing && existing.day1) ? existing.day1 : Number(info.d || 0),
                    day3: Number(info.m1 || 0),
                    marcap: Number(info.c || 0)
                });
            });
        }

        // 3) promising.us (밸류에이션 PER/PBR, 52주고점대비 fh, 반등 rb, 시총 mc)
        (qh?.promising?.us || []).forEach(it => {
            const sym = String(it.s || '').trim().toUpperCase();
            if (!sym) return;
            const existing = bySym.get(sym);
            const fh = Number(it.fh);
            upsert(sym, {
                name: it.n || sym,
                current_price: Number(it.px || 0),
                marcap: Number(it.mc || 0),
                PER: Number(it.pe || 0),
                PBR: Number(it.pb || 0),
                offHigh52Direct: Number.isFinite(fh) ? fh : null,
                neglect52: Number.isFinite(Number(it.dd)) ? Math.min(100, Math.max(0, Number(it.dd))) : undefined,
                day3: (existing && existing.day3) ? existing.day3 : (Number.isFinite(Number(it.rb)) ? Number(it.rb) : 0),
                market: it.ex || 'US'
            });
        });

        return Array.from(bySym.values()).filter(x => Number(x.current_price || 0) > 0);
    }

    function openStockBriefingOrScanner(stockObj) {
        if (!stockObj || !stockObj.code) return;
        recordRecentStock(stockObj);
        if (typeof window.openStockBriefingModal === 'function') {
            window.openStockBriefingModal(stockObj);
        } else if (typeof window.openInDajavataScanner === 'function') {
            window.openInDajavataScanner(stockObj.code, stockObj.name || stockObj.code);
        }
    }

    function openStockInScanner(code, name, opts = {}) {
        if (!code) return;
        recordRecentStock({ code, name: name || code });
        const autoIndicators = Array.isArray(opts && opts.autoIndicators) ? opts.autoIndicators.filter(Boolean) : [];
        if (typeof window.openInDajavataScanner === 'function') {
            window.openInDajavataScanner(code, name || code, autoIndicators.length ? { autoIndicators } : undefined);
        } else if (window.ChartScanner) {
            window.ChartScanner.show();
            window.ChartScanner.selectStock(code, name || code);
            if (autoIndicators.length > 0 && window.ChartQuantLab && typeof window.ChartQuantLab.applyCustomKeys === 'function') {
                const slugMap = {
                    avwap: 'avwap', showavwap: 'avwap',
                    vcp: 'vcp', showvcp: 'vcp',
                    smc: 'smc', showsmc: 'smc',
                    autofib: 'fib', fib: 'fib', showautofib: 'fib',
                    ml: 'ml', cipher: 'cipher', mdiv: 'mdiv', atrend: 'atrend',
                    nw: 'nw', oneil: 'oneil', stockbee: 'stockbee', volsr: 'vsr', vsr: 'vsr',
                    klc: 'klc', mtf: 'mtf', acp: 'acp', top5: 'top5', classic: 'classic'
                };
                const idMap = { avwap: 'cs-chk-ql-avwap', vcp: 'cs-chk-ql-vcp', smc: 'cs-chk-ql-smc', fib: 'cs-chk-ql-fib', autofib: 'cs-chk-ql-fib' };
                const slugs = autoIndicators.map(ind => {
                    const low = String(ind || '').trim().toLowerCase();
                    return slugMap[low] || low;
                }).filter(Boolean);
                if (slugs.length > 0) {
                    try { window.ChartQuantLab.applyCustomKeys(slugs, { persist: false }); } catch (e) {}
                }
                slugs.forEach(slug => {
                    const chkId = idMap[slug];
                    const chk = chkId ? document.getElementById(chkId) : null;
                    if (chk) chk.checked = true;
                });
            }
        }
    }

    function getProKstTodayIso() {
        try {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
            }).format(new Date());
        } catch (e) {
            return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        }
    }

    function roundAssetPrice(val, isUs, isCr) {
        const v = Number(val);
        if (!Number.isFinite(v) || v <= 0) return 0;
        if (isUs) return Number(v.toFixed(v < 1 ? 4 : 2));
        if (isCr) {
            if (v < 0.1) return Number(v.toFixed(5));
            if (v < 10) return Number(v.toFixed(4));
            if (v < 1000) return Number(v.toFixed(2));
            return Math.round(v);
        }
        return Math.round(v);
    }

    function sendStockToCalc(stockObj) {
        if (!stockObj || !window.TraderRoom) return;
        recordRecentStock(stockObj);
        const rawCode = String(stockObj.code || '').trim().toUpperCase();
        const isCr = rawCode.startsWith('KRW-');
        const isUs = !isCr && isUsStockSafe(stockObj);
        const live = resolveLivePriceChg(stockObj.code, stockObj.current_price || stockObj.price || 0, stockObj.day1 || 0);
        const px = live.price;
        if (typeof window._dajavataUpdateUrlState === 'function') {
            window._dajavataUpdateUrlState({ view: 'trader', tab: 'trader-calc', id: null, name: null, action: null, market: null, page: null });
        }
        let resolvedMkt = stockObj.market || '';
        if (!resolvedMkt && !isUs && !isCr && window.allStocks && Array.isArray(window.allStocks)) {
            const hit = window.allStocks.find(x => x && String(x.code) === String(stockObj.code) && x.market);
            if (hit && hit.market) resolvedMkt = hit.market;
        }
        // [v178 B-10] Route KRW-* coins to crypto_krw (UPBIT) and preserve sub-1000 KRW decimals
        window.TraderRoom.navigate('trader-calc', {
            assetType: isCr ? 'crypto_krw' : (isUs ? 'us' : 'krx'),
            stockName: stockObj.name || stockObj.code,
            symbol: rawCode || stockObj.code,
            code: rawCode || stockObj.code,
            market: isCr ? 'UPBIT' : (resolvedMkt || (isUs ? 'NASDAQ' : 'KRX')),
            source: '워치리스트·조건검색',
            entryPrice: px > 0 ? roundAssetPrice(px, isUs, isCr) : '',
            stopPrice: px > 0 ? roundAssetPrice(px * 0.96, isUs, isCr) : '',
            targetPrice: px > 0 ? roundAssetPrice(px * 1.08, isUs, isCr) : ''
        });
    }

    // =========================================================================
    // 1. GLOBAL COMMAND PALETTE (Ctrl+K)
    // =========================================================================
    const NAV_SHORTCUTS = [
        { label: '메인 홈 · 마켓 커맨드 센터', action: 'main-home', keywords: '홈 메인 지수 히트맵 home' },
        { label: '마켓 인텔리전스 (PULSE · 야간선물 · VIX · FRED · 의무보유)', action: 'market-note', keywords: '마켓 인텔리전스 펄스 야간선물 공포탐욕 의무보유 pulse macro' },
        { label: '실시간 속보 · 공시 와이어 (LIVE · DART · SEC)', action: 'news-wire', keywords: '속보 뉴스 공시 다트 특징주 live news dart sec' },
        { label: '투자 서재 · 북리뷰 (주식 · 경제 · 부동산 · 마인드)', action: 'books', keywords: '서재 북리뷰 책 도서 독서 주식 경제 부동산 마인드 books' },
        { label: '전체 테마 수급 동향', action: 'all', keywords: '테마 전체 수급 theme' },
        { label: '기업개요 및 차트분석 리포트', action: 'company', keywords: '기업분석 기업개요 리포트 재무 company' },
        { label: '기술적 분석 학습 자료 (3D 도해)', action: 'learning', keywords: '학습 자료 공부 매집 ict smc learning' },
        { label: '나만의 조건검색식 (커스텀 스크리너)', action: 'custom-screener', keywords: '조건검색 스크리너 필터 per pbr screener' },
        { label: '실시간 워치리스트 & 목표가 알림', action: 'pro-watchlist', keywords: '워치리스트 관심종목 알림 목표가 손절가 평가손익 watchlist alert' },
        { label: 'AI 차트 스캐너 (15종 작도 · ICT)', action: 'chart-scanner', keywords: '차트 스캐너 작도 피보나치 chart scanner' },
        { label: '보조지표 도서관 (80종 지표 · 캔들색칠 · 패턴 신호)', action: 'formula-vault', keywords: '보조지표 도서관 수식 캔들색칠 패턴 formula vault library' },
        { label: '급등 초입 포착 (Rising KR/US)', action: 'quant-rising', keywords: '급등 라이징 퀀트 rising quant' },
        { label: '낙폭과대 우량주 랭킹 (Promising)', action: 'quant-promising', keywords: '낙폭과대 우량주 저평가 promising' },
        { label: '글로벌 마켓 뷰 (수급/회전율)', action: 'quant-market-view', keywords: '마켓뷰 회전율 시총 market view' },
        { label: '섹터·동종업계 비교 (Peer)', action: 'quant-peer', keywords: '섹터 동종업계 peer' },
        { label: '한·미 ETF 파인더', action: 'quant-etf-finder', keywords: 'etf 파인더 finder' },
        { label: '증시 일정 캘린더 (실적·IPO·배당·경제)', action: 'quant-calendar', keywords: '캘린더 일정 실적 배당 fomc cpi calendar' },
        { label: '대가·큰손 포트폴리오 (Guru 13F)', action: 'quant-guru', keywords: '대가 큰손 버핏 국민연금 guru' },
        { label: '머니 플로우 (IPO·예탁금·금리·유동성)', action: 'quant-money-flow', keywords: '머니플로우 유동성 예탁금 ipo cot money flow' },
        { label: '트레이더 룸 · 오늘의 매매', action: 'trader-today', keywords: '트레이더룸 오늘의매매 trader' },
        { label: '트레이더 룸 · 리스크 & 비중 계산기', action: 'trader-calc', keywords: '리스크 계산기 비중 손절 calc' },
        { label: '📦 전체 워크스페이스 통합 백업 (Vault v3 JSON)', action: 'workspace-backup-v2', keywords: '백업 저장 내보내기 볼트 vault backup json' },
        { label: '알파 차트·시나리오 볼트 (커뮤니티)', action: 'community-vault', keywords: '커뮤니티 볼트 라운지 community' }
    ];

    let cmdkActiveIdx = 0;
    let cmdkFlatItems = [];

    const SLASH_COMMANDS = [
        { cmd: '/heat', needsTicker: false, label: '/heat', desc: '실시간 Portfolio Heat % · 잔여 리스크 한도 · 연패 현황 즉시 조회' },
        { cmd: '/note', needsTicker: true, label: '/note <종목> <메모>', desc: '종목별 개인 메모(dajavata_stock_notes_v1) 즉시 저장' },
        { cmd: '/wl', needsTicker: false, label: '/wl', desc: '실시간 워치리스트 & 목표가/손절가 알림으로 즉시 이동' },
        { cmd: '/calc', needsTicker: true, label: '/calc <종목>', desc: '리스크 & 포지션 사이징 계산기로 바로 열기' },
        { cmd: '/avwap', needsTicker: true, label: '/avwap <종목>', desc: 'AI 차트 스캐너 + 섀넌 AVWAP 지표 즉시 활성화' },
        { cmd: '/scanner', needsTicker: true, label: '/scanner <종목>', desc: 'AI 차트 스캐너에서 종목 차트 즉시 열기' },
        { cmd: '/watch', needsTicker: true, label: '/watch <종목>', desc: '실시간 워치리스트에 종목 즉시 등록' },
        { cmd: '/xray', needsTicker: false, label: '/xray', desc: '포트폴리오 X-Ray 백테스트 & 상관계수 열기' },
        { cmd: '/oled', needsTicker: false, label: '/oled', desc: 'OLED 순수 블랙 테마 즉시 토글' },
        { cmd: '/flip', needsTicker: false, label: '/flip', desc: '글로벌 상승·하락 색상 반전(초록↑/빨강↓) 즉시 토글' },
        { cmd: '/dock', needsTicker: false, label: '/dock', desc: '우측 퀵 유틸리티 독 표시/숨김 토글' },
        { cmd: '/mtf', needsTicker: false, label: '/mtf', desc: '차트 인과적 MTF 합류 매트릭스 토글 (0-API)' },
        { cmd: '/cal', needsTicker: false, label: '/cal', desc: '우측 독 캘린더 레이더(또는 퀀트 캘린더) 즉시 열기' },
        { cmd: '/alert', needsTicker: false, label: '/alert <가격>', desc: '현재 차트 종목에 로컬 가격 알림선 즉시 등록' },
        { cmd: '/news', needsTicker: false, label: '/news [검색어]', desc: '실시간 속보·공시 와이어 열기 (검색어 자동 필터 지원)' },
        { cmd: '/crypto', needsTicker: false, label: '/crypto', desc: '실시간 크립토 김프·펀딩비 차익 데스크 열기' },
        { cmd: '/book', needsTicker: false, label: '/book', desc: '투자 서재 · 북리뷰 아카이브로 즉시 이동' },
        { cmd: '/backup', needsTicker: false, label: '/backup', desc: '전체 워크스페이스 통합 백업 (Vault v3 JSON) 즉시 저장' },
        { cmd: '/theme', needsTicker: false, label: '/theme', desc: '다크 / 라이트 테마 즉시 전환' }
    ];

    function computeCmdkLiveHeat() {
        const fx = getLiveUsdKrw();
        let capKrw = 0, maxHeatPct = 5.0, openPlans = 0, curLossStreak = 0;
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            const prof = (tdb && tdb.profile) || {};
            // [v241 V11] Unified strict nullish capital calculation matching Trader Room (honors explicit 0 USD for KR-only traders)
            const parseCapField = (val, defVal) => {
                if (val === undefined || val === null || val === '') return defVal;
                const n = Number(val);
                return Number.isFinite(n) && n >= 0 ? n : defVal;
            };
            const baseKrw = parseCapField(prof.accountBalance, 10000000);
            const baseUsd = parseCapField(prof.usdAccountBalance, 10000);
            capKrw = baseKrw + baseUsd * fx;
            maxHeatPct = Number(prof.maxHeatPct) || 5.0;
            const plans = Array.isArray(tdb.plans) ? tdb.plans : [];
            openPlans = plans.filter(p => p && !p.isSample && p.id !== 'plan-sample-1' && (p.status === '진행중' || p.status === '초안')).length;
            const journal = (Array.isArray(tdb.journal) ? tdb.journal : [])
                .filter(j => j && !j.isSample && j.id !== 'journal-sample-1' && j.status !== 'snapshot' && Number(j.shares || 0) > 0 && String(j.exitDate || '').trim() !== '')
                .slice()
                .reverse()
                .sort((a, b) => String(a.exitDate || a.entryDate || '').localeCompare(String(b.exitDate || b.entryDate || '')));
            for (let i = journal.length - 1; i >= 0; i--) {
                const r = parseFloat(journal[i].realizedR) || 0;
                if (r < 0) curLossStreak++;
                else break;
            }
        } catch (e) {}

        let openRiskKrw = 0, heldCount = 0, noStopCount = 0;
        try {
            const wl = loadWatchlist();
            wl.forEach(it => {
                const qty = Number(it.qty || 0);
                const avg = Number(it.avgPrice || 0);
                const sl = Number(it.stopPrice || 0);
                if (qty > 0 && avg > 0) {
                    heldCount++;
                    const isUs = isUsStockCode(it.code);
                    const isShort = it.direction === 'Short';
                    if (isShort) {
                        if (sl > avg) openRiskKrw += (sl - avg) * qty * (isUs ? fx : 1);
                        else if (!(sl > 0)) noStopCount++;
                    } else {
                        if (sl > 0 && sl < avg) openRiskKrw += (avg - sl) * qty * (isUs ? fx : 1);
                        else if (!(sl > 0)) noStopCount++;
                    }
                }
            });
        } catch (e) {}

        const budgetKrw = capKrw > 0 ? capKrw * (maxHeatPct / 100) : 0;
        const heatPct = capKrw > 0 ? (openRiskKrw / capKrw) * 100 : 0;
        const remainKrw = Math.max(0, budgetKrw - openRiskKrw);
        return { capKrw, maxHeatPct, budgetKrw, openRiskKrw, remainKrw, heatPct, openPlans, curLossStreak, heldCount, noStopCount };
    }

    function getExistingStockNote(code) {
        const key = String(code || '').trim().toUpperCase();
        if (!key) return '';
        try {
            const raw = localStorage.getItem('dajavata_stock_notes_v1');
            if (!raw) return '';
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
            const rec = parsed[key];
            return (rec && typeof rec.memo === 'string') ? rec.memo.trim() : '';
        } catch (e) {
            return '';
        }
    }

    function saveQuickStockNote(code, name, memoText, mode = 'overwrite') {
        const key = String(code || '').trim().toUpperCase();
        const cleanMemo = String(memoText || '').trim().slice(0, 140);
        if (!key || !cleanMemo) return false;
        try {
            const raw = localStorage.getItem('dajavata_stock_notes_v1');
            const parsed = raw ? JSON.parse(raw) : {};
            const all = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
            const prev = (all[key] && typeof all[key] === 'object') ? all[key] : {};
            const prevMemo = typeof prev.memo === 'string' ? prev.memo.trim() : '';
            let finalMemo = cleanMemo;
            if (mode === 'append' && prevMemo) {
                finalMemo = `${prevMemo} | ${cleanMemo}`;
                if (finalMemo.length > 140) finalMemo = finalMemo.slice(finalMemo.length - 140);
            }
            const tags = Array.isArray(prev.tags) ? prev.tags.slice(0, 8) : [];
            all[key] = { memo: finalMemo, tags, updatedAt: Date.now() };
            localStorage.setItem('dajavata_stock_notes_v1', JSON.stringify(all));
            try {
                window.dispatchEvent(new CustomEvent('dajavata:stock-notes-updated', { detail: { code: key } }));
            } catch (e) {}
            const modeLabel = (mode === 'append' && prevMemo) ? '덧붙이기' : '저장';
            showProToast(`📝 [${name || key}(${key})] 개인 메모 ${modeLabel} 완료: "${finalMemo}"`);
            return true;
        } catch (e) {
            showProToast('메모 저장 중 오류가 발생했습니다.', true);
            return false;
        }
    }

    function parseNoteCommandArg(argPart) {
        const trimmed = String(argPart || '').trim();
        if (!trimmed) return { matches: [], memoBody: '' };
        const low = trimmed.toLowerCase();

        // 1. 유니버스(KRX + US)에서 공백 포함 종목명/티커 최장 prefix 우선 매칭 (예: "KODEX 200 지지 확인")
        let bestPrefixMatch = null;
        let bestPrefixLen = 0;
        let bestPrefixScore = -1;

        const considerPrefix = (candidateStr, kind, code, name, rawObj, marcapNum) => {
            const cand = String(candidateStr || '').trim();
            if (!cand) return;
            const cLow = cand.toLowerCase();
            if (low === cLow || low.startsWith(cLow + ' ')) {
                const len = cLow.length;
                const score = Number(marcapNum || 0);
                if (len > bestPrefixLen || (len === bestPrefixLen && score > bestPrefixScore)) {
                    bestPrefixLen = len;
                    bestPrefixScore = score;
                    const live = resolveLivePriceChg(code, rawObj.current_price ?? rawObj.price ?? 0, rawObj.day1 ?? rawObj.chg ?? 0);
                    bestPrefixMatch = {
                        kind,
                        code,
                        name,
                        price: live.price,
                        chg: live.chg,
                        raw: { ...rawObj, code, name, current_price: live.price, day1: live.chg, isOverseas: kind === 'us' }
                    };
                }
            }
        };

        const krStocks = Array.isArray(window.allStocks) ? window.allStocks : [];
        for (let i = 0; i < krStocks.length; i++) {
            const s = krStocks[i];
            if (!s) continue;
            const mc = Number(s.marcap || 0);
            if (s.name) considerPrefix(s.name, 'kr', s.code, s.name, s, mc);
            if (s.code) considerPrefix(s.code, 'kr', s.code, s.name || s.code, s, mc + 1);
        }
        const usPool = Array.isArray(proState.usPool) ? proState.usPool : [];
        for (let i = 0; i < usPool.length; i++) {
            const u = usPool[i];
            if (!u) continue;
            if (u.code) considerPrefix(u.code, 'us', u.code, u.name || u.code, u, 2);
            if (u.name) considerPrefix(u.name, 'us', u.code, u.name, u, 1);
        }

        if (bestPrefixMatch) {
            const memoBody = trimmed.slice(bestPrefixLen).trim();
            return { matches: [bestPrefixMatch], memoBody };
        }

        // 2. 공백 포함 종목명을 아직 입력 중인 경우(예: "KODEX 20") 전체 문자열 매칭 우선
        if (/\s/.test(trimmed)) {
            const wholeMatches = findCombinedTickerMatches(trimmed, 5);
            if (wholeMatches.length > 0) {
                return { matches: wholeMatches, memoBody: '' };
            }
        }

        // 3. 기본 첫 토큰 분리 폴백
        const noteMatch = trimmed.match(/^(\S+)(?:\s+([\s\S]+))?$/);
        const tickerQuery = noteMatch ? noteMatch[1] : '';
        const memoBody = noteMatch && noteMatch[2] ? noteMatch[2].trim() : '';
        return { matches: findCombinedTickerMatches(tickerQuery, 5), memoBody };
    }

    function getWatchlistStatusBadgesHtml(code, fallbackPx = 0) {
        try {
            const up = String(code || '').trim().toUpperCase();
            if (!up) return '';
            const wl = loadWatchlist();
            const hit = wl.find(x => String(x.code || '').toUpperCase() === up);
            const busQ = hit ? getLiveBusQuote(up) : null;
            const px = hit ? ((busQ && busQ.price !== null) ? busQ.price : Number(hit.lastPrice || fallbackPx || 0)) : 0;
            const isShort = !!(hit && hit.direction === 'Short');
            const badges = [];
            const isTp = !!(hit && hit.targetPrice > 0 && px > 0 && (isShort ? px <= hit.targetPrice : px >= hit.targetPrice));
            const isSl = !!(hit && hit.stopPrice > 0 && px > 0 && (isShort ? px >= hit.stopPrice : px <= hit.stopPrice));
            if (isTp) {
                badges.push(`<span class="pro-cmdk-wl-pill tp">🎯 TP</span>`);
            } else if (isSl) {
                badges.push(`<span class="pro-cmdk-wl-pill sl">🚨 SL</span>`);
            }
            if (hit && hit.avgPrice > 0 && hit.qty > 0 && px > 0) {
                const pct = isShort
                    ? ((hit.avgPrice - px) / hit.avgPrice) * 100
                    : ((px - hit.avgPrice) / hit.avgPrice) * 100;
                badges.push(`<span class="pro-cmdk-wl-pill ${pct >= 0 ? 'pos' : 'neg'}">${isShort ? '숏 ' : '보유 '}${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span>`);
            } else if (hit && !badges.length) {
                badges.push(`<span class="pro-cmdk-wl-pill watch">⭐ 감시</span>`);
            }
            // [v149 P1-11 / S2] 공식 킬스위치 평가기(DajavataThesisChecks.evaluateForCode) 단일 원천 + 5축 스코어카드 마이크로 배지
            try {
                if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                    const stObj = (Array.isArray(window.allStocks) ? window.allStocks.find(s => s && String(s.code || '').toUpperCase() === up) : null)
                        || (hit ? { code: up, name: hit.name, current_price: px } : { code: up, current_price: fallbackPx });
                    const ksEval = window.DajavataThesisChecks.evaluateForCode(up, stObj);
                    if (ksEval && ksEval.triggeredCount > 0) {
                        badges.push(`<span class="pro-cmdk-wl-pill sl" title="투자 논리 킬스위치 ${ksEval.triggeredCount}건 발동">🚨 킬스위치(${ksEval.triggeredCount})</span>`);
                    }
                }
            } catch (e) {}
            try {
                if (window.DajavataScorecard && typeof window.DajavataScorecard.evaluateForCode === 'function') {
                    const sc = window.DajavataScorecard.evaluateForCode(up);
                    if (sc && Number.isFinite(sc.total)) {
                        badges.push(`<span class="pro-cmdk-wl-pill ${sc.total >= 65 ? 'pos' : 'watch'}" title="스냅샷 기준 5축 점수 (${sc.grade}등급)">${sc.total}점·${sc.grade}</span>`);
                    }
                }
            } catch (e) {}
            return badges.join('');
        } catch (e) {
            return '';
        }
    }

    function findCombinedTickerMatches(argQuery, limit = 7) {
        const q = String(argQuery || '').trim().toLowerCase();
        const qUpper = q.toUpperCase();
        const results = [];
        const seen = new Set();

        const krStocks = Array.isArray(window.allStocks) ? window.allStocks : [];
        if (q) {
            krStocks.filter(s =>
                String(s.name || '').toLowerCase().includes(q) || String(s.code || '').toLowerCase().includes(q)
            ).sort((a, b) => {
                const ae = String(a.code || '').toLowerCase() === q || String(a.name || '').toLowerCase() === q;
                const be = String(b.code || '').toLowerCase() === q || String(b.name || '').toLowerCase() === q;
                if (ae !== be) return ae ? -1 : 1;
                return (Number(b.marcap) || 0) - (Number(a.marcap) || 0);
            }).slice(0, 5).forEach(s => {
                const c = String(s.code || '').toUpperCase();
                if (!seen.has(c)) {
                    seen.add(c);
                    const live = resolveLivePriceChg(c, s.current_price, s.day1);
                    results.push({ kind: 'kr', code: s.code, name: s.name, price: live.price, chg: live.chg, raw: { ...s, current_price: live.price, day1: live.chg } });
                }
            });

            proState.usPool.filter(u =>
                u.code.toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)
            ).sort((a, b) => {
                const ae = a.code === qUpper;
                const be = b.code === qUpper;
                if (ae !== be) return ae ? -1 : 1;
                return 0;
            }).slice(0, 5).forEach(u => {
                if (!seen.has(u.code)) {
                    seen.add(u.code);
                    const live = resolveLivePriceChg(u.code, u.price, u.chg);
                    results.push({ kind: 'us', code: u.code, name: u.name, price: live.price, chg: live.chg, raw: { code: u.code, name: u.name, current_price: live.price, day1: live.chg, isOverseas: true } });
                }
            });

            // [v175 U-03 / v176 D-23] Lazy-indexed Upbit KRW crypto pool in Ctrl+K (shared by slash & general search)
            ensureCryptoPoolLoaded();
            if (Array.isArray(proState.cryptoPool) && proState.cryptoPool.length) {
                proState.cryptoPool.filter(c =>
                    c.code.toLowerCase().includes(q) || c.sym.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
                ).slice(0, 4).forEach(c => {
                    if (!seen.has(c.code)) {
                        seen.add(c.code);
                        const kpTxt = (c.kimp != null && Number.isFinite(c.kimp)) ? ` · 김프 ${c.kimp >= 0 ? '+' : ''}${c.kimp.toFixed(2)}%` : '';
                        results.push({ kind: 'kr', code: c.code, name: `🪙 ${c.name}${kpTxt}`, price: c.price, chg: c.chg, raw: { code: c.code, name: c.name, current_price: c.price, day1: c.chg, market: 'UPBIT', isCrypto: true } });
                    }
                });
            }

            if (/^KRW-[A-Z0-9]{1,12}$/.test(qUpper) && !seen.has(qUpper)) {
                seen.add(qUpper);
                results.unshift({ kind: 'kr', code: qUpper, name: `🪙 ${qUpper} (업비트 실시간 코인)`, price: 0, chg: 0, raw: { code: qUpper, name: qUpper, current_price: 0, day1: 0, market: 'UPBIT', isCrypto: true } });
            } else if (/^[A-Z]{1,6}([.-][A-Z])?$/.test(qUpper) && !seen.has(qUpper)) {
                const live = resolveLivePriceChg(qUpper, 0, 0);
                results.unshift({ kind: 'us', code: qUpper, name: `${qUpper} (미국 티커)`, price: live.price, chg: live.chg, raw: { code: qUpper, name: qUpper, current_price: live.price, day1: live.chg, isOverseas: true } });
            }
        } else {
            loadRecentStocks().slice(0, limit).forEach(r => {
                if (!seen.has(r.code)) {
                    seen.add(r.code);
                    const live = resolveLivePriceChg(r.code, r.price, r.chg);
                    results.push({ kind: r.kind || (isUsStockCode(r.code) ? 'us' : 'kr'), code: r.code, name: r.name, price: live.price, chg: live.chg, raw: { code: r.code, name: r.name, current_price: live.price, day1: live.chg, isOverseas: isUsStockCode(r.code) } });
                }
            });
        }
        return results.slice(0, limit);
    }

    function ensureCryptoPoolLoaded(onReady) {
        if (Array.isArray(proState.cryptoPool)) {
            return Promise.resolve(proState.cryptoPool);
        }
        if (proState._cryptoPoolPromise) {
            if (typeof onReady === 'function') proState._cryptoPoolPromise.then(onReady);
            return proState._cryptoPoolPromise;
        }
        proState._cryptoPoolLoading = true;
        proState._cryptoPoolPromise = fetch('data/crypto_desk_cache.json', { cache: 'default' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => {
                const rows = (d && Array.isArray(d.kimp_rows)) ? d.kimp_rows : [];
                proState.cryptoPool = rows.filter(x => x && x.symbol).map(x => ({
                    code: `KRW-${String(x.symbol).toUpperCase()}`,
                    sym: String(x.symbol).toUpperCase(),
                    name: `${x.name_ko || x.symbol} (${String(x.symbol).toUpperCase()})`,
                    price: Number(x.upbit_krw) || 0,
                    chg: Number(x.chg_24h) || 0,
                    kimp: x.kimp_pct != null ? Number(x.kimp_pct) : null
                }));
                if (typeof onReady === 'function') onReady(proState.cryptoPool);
                return proState.cryptoPool;
            })
            .catch(() => {
                proState.cryptoPool = [];
                return [];
            })
            .finally(() => {
                proState._cryptoPoolLoading = false;
                proState._cryptoPoolPromise = null;
            });
        return proState._cryptoPoolPromise;
    }

    function executeSlashCommand(cmd, stockObj = null, extraText = '', noteMode = 'overwrite') {
        if (cmd === '/wl') {
            navigateProView('pro-watchlist');
            return;
        }
        if (cmd === '/crypto') {
            const go = () => { if (window.QuantHub && typeof window.QuantHub.navigate === 'function') window.QuantHub.navigate('quant-crypto-desk'); };
            if (typeof window.ensureQuantHubLoaded === 'function') Promise.resolve(window.ensureQuantHubLoaded()).then(go);
            else go();
            return;
        }
        if (cmd === '/heat') {
            if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                window.TraderRoom.navigate('trader-calc');
            }
            return;
        }
        if (cmd === '/note') {
            if (stockObj && stockObj.code && extraText) {
                saveQuickStockNote(stockObj.code, stockObj.name || stockObj.code, extraText, noteMode || 'overwrite');
            }
            return;
        }
        if (cmd === '/xray') {
            if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                window.TraderRoom.navigate('trader-analytics');
                setTimeout(() => {
                    const xBtn = document.querySelector('#dj-analytics-tabs [data-atab="xray"]');
                    if (xBtn) xBtn.click();
                }, 120);
            }
            return;
        }
        if (cmd === '/news') {
            if (window.NewsWire && typeof window.NewsWire.open === 'function') {
                // [v149 P1-21] Pass initialQuery directly into NewsWire.open (zero fixed-timer race on lazy first load)
                window.NewsWire.open('all', true, extraText || '');
            }
            return;
        }
        if (cmd === '/book') {
            const li = document.querySelector('.menu-section li[data-action="books"]');
            if (li) li.click();
            return;
        }
        if (cmd === '/backup') {
            if (window.TraderRoom && typeof window.TraderRoom.exportWorkspaceV2 === 'function') {
                window.TraderRoom.exportWorkspaceV2();
                showProToast('📦 전체 워크스페이스 통합 백업(Vault v3) 파일을 다운로드했습니다.');
            }
            return;
        }
        if (cmd === '/oled') {
            if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleOled === 'function') {
                const activeNow = window.DajavataWorkspaceUX.toggleOled();
                showProToast(activeNow ? '🖤 OLED 순수 블랙 모드 활성화' : '🌙 기본 다크 모드 복귀');
            } else {
                const isOled = document.body.classList.toggle('oled-black-theme');
                showProToast(isOled ? '🖤 OLED 순수 블랙 모드 활성화' : '🌙 기본 다크 모드 복귀');
            }
            return;
        }
        if (cmd === '/flip') {
            if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleGlobalColors === 'function') {
                const isFlip = window.DajavataWorkspaceUX.toggleGlobalColors();
                showProToast(isFlip ? '🌐 글로벌 색상 반전 활성화 (초록↑/빨강↓)' : '🇰🇷 한국 표준 색상 복귀 (빨강↑/파랑↓)');
            } else {
                const isFlip = document.body.classList.toggle('global-colors-theme');
                showProToast(isFlip ? '🌐 글로벌 색상 반전 활성화 (초록↑/빨강↓)' : '🇰🇷 한국 표준 색상 복귀 (빨강↑/파랑↓)');
            }
            return;
        }
        if (cmd === '/dock') {
            const hideBtn = document.getElementById('tvd-rail-hide');
            const restBtn = document.getElementById('tvd-restore-tab');
            if (document.body.classList.contains('tvd-rail-visible') && hideBtn) hideBtn.click();
            else if (restBtn) restBtn.click();
            return;
        }
        if (cmd === '/mtf') {
            if (window.DajavataTvWave2 && typeof window.DajavataTvWave2.toggleMtfConfluenceMatrix === 'function') {
                window.DajavataTvWave2.toggleMtfConfluenceMatrix();
            } else {
                showProToast('AI 차트 스캐너에서 /mtf 명령을 실행하면 MTF 합류 매트릭스가 열립니다.');
            }
            return;
        }
        if (cmd === '/cal') {
            if (window.innerWidth >= 1280 && window.DajavataRightDock && typeof window.DajavataRightDock.openTab === 'function') {
                window.DajavataRightDock.openTab('calendar');
                showProToast('📅 우측 독 캘린더 레이더를 열었습니다.');
            } else {
                const li = document.querySelector('#sidebar li[data-action="quant-calendar"]');
                if (li) li.click();
            }
            return;
        }
        if (cmd === '/alert') {
            const rawArg = String(extraText || '').trim();
            const tokens = rawArg.split(/\s+/).filter(Boolean);
            let targetCode = '';
            let targetName = '';
            let pxNum = 0;
            const stCur = (window.ChartScanner && typeof window.ChartScanner.getState === 'function') ? window.ChartScanner.getState() : null;
            const curStock = stCur && stCur.currentStock;
            if (tokens.length >= 2) {
                // [v212 P2-1] Support `/alert NVDA 150` or `/alert 005930 75000`
                const maybePrice = Number(String(tokens[tokens.length - 1]).replace(/[,원$]/g, ''));
                const symQ = tokens.slice(0, -1).join(' ');
                if (maybePrice > 0) {
                    pxNum = maybePrice;
                    const hits = findCombinedTickerMatches(symQ, 1);
                    if (hits && hits.length > 0) {
                        targetCode = String(hits[0].code || '').toUpperCase();
                        targetName = hits[0].name || targetCode;
                    } else if (/^[A-Za-z0-9.-]{1,12}$/.test(symQ)) {
                        targetCode = symQ.toUpperCase();
                        targetName = targetCode;
                    }
                }
            }
            if (!pxNum && tokens.length === 1) {
                pxNum = Number(String(tokens[0]).replace(/[,원$]/g, ''));
            }
            if (!targetCode && curStock && curStock.code) {
                targetCode = String(curStock.code).toUpperCase();
                targetName = curStock.name || targetCode;
            }
            if (!targetCode) {
                showProToast('⚠️ 종목과 목표가를 함께 입력하거나 차트를 연 뒤 입력해 주세요 (예: `/alert NVDA 150` 또는 `/alert 75000`).');
                return;
            }
            if (!(pxNum > 0)) {
                showProToast(`⚠️ 목표 가격을 함께 입력해 주세요 (예: /alert ${targetCode} 75000)`);
                return;
            }
            const lastCandlePx = (stCur && stCur.currentStock && String(stCur.currentStock.code || '').toUpperCase() === targetCode && Array.isArray(stCur.currentCandles) && stCur.currentCandles.length)
                ? Number(stCur.currentCandles[stCur.currentCandles.length - 1].close || 0)
                : 0;
            const curPx = lastCandlePx > 0 ? lastCandlePx : Number((curStock && String(curStock.code || '').toUpperCase() === targetCode ? curStock.current_price : 0) || 0);
            const dir = curPx > 0 && pxNum < curPx ? 'below' : 'above';
            if (window.ChartScanner && window.ChartScanner._alertsApi && typeof window.ChartScanner._alertsApi.add === 'function') {
                window.ChartScanner._alertsApi.add({ code: targetCode, name: targetName || targetCode, price: pxNum, dir, note: 'Ctrl+K 퀵 알림' });
            } else {
                try {
                    const arr = JSON.parse(localStorage.getItem('dajavata_price_alerts_v1') || '[]');
                    arr.unshift({ id: 'al-' + Date.now(), code: targetCode, name: targetName || targetCode, price: pxNum, dir, note: 'Ctrl+K 퀵 알림', triggered: false, createdAt: new Date().toISOString().slice(0, 16).replace('T', ' ') });
                    localStorage.setItem('dajavata_price_alerts_v1', JSON.stringify(arr.slice(0, 40)));
                    window.dispatchEvent(new CustomEvent('dajavata:alerts-changed'));
                } catch (e) {}
            }
            const pxDisp = typeof window.dajavataFormatAssetPrice === 'function'
                ? window.dajavataFormatAssetPrice(pxNum, targetCode)
                : pxNum.toLocaleString();
            showProToast(`🔔 [${targetName || targetCode}] ${pxDisp} ${dir === 'above' ? '돌파(↑)' : '이탈(↓)'} 알림 등록 완료`);
            return;
        }
        if (cmd === '/theme') {
            const themeBtn = document.getElementById('footer-theme-toggle')
                || document.getElementById('theme-toggle-btn')
                || document.querySelector('[data-action="toggle-theme"]');
            if (themeBtn) {
                themeBtn.click();
            } else {
                const isLight = document.body.classList.toggle('light-theme');
                if (isLight) document.documentElement.setAttribute('data-theme', 'light');
                else document.documentElement.removeAttribute('data-theme');
                try { localStorage.setItem('dajavata_theme', isLight ? 'light' : 'dark'); } catch (e) {}
                try { window.dispatchEvent(new CustomEvent('dajavata:theme-changed', { detail: { isLight } })); } catch (e) {}
            }
            showProToast(`🎨 ${document.body.classList.contains('light-theme') ? '라이트' : '다크'} 테마로 전환했습니다.`);
            return;
        }
        if (!stockObj || !stockObj.code) return;
        if (cmd === '/calc') {
            sendStockToCalc(stockObj);
        } else if (cmd === '/avwap') {
            openStockInScanner(stockObj.code, stockObj.name || stockObj.code, { autoIndicators: ['avwap'] });
            showProToast(`⚓ [${stockObj.name || stockObj.code}] AVWAP 지표로 차트를 열었습니다.`);
        } else if (cmd === '/scanner') {
            openStockInScanner(stockObj.code, stockObj.name || stockObj.code);
        } else if (cmd === '/watch') {
            addToWatchlist(stockObj);
            showProToast(`🔔 [${stockObj.name || stockObj.code}(${stockObj.code})] 실시간 워치리스트에 추가되었습니다.`);
        }
    }

    function ensureCmdkModal() {
        let ov = document.getElementById('pro-cmdk-overlay');
        if (ov) return ov;

        ov = document.createElement('div');
        ov.id = 'pro-cmdk-overlay';
        ov.className = 'pro-cmdk-overlay';
        ov.innerHTML = `
            <div class="pro-cmdk-dialog" role="dialog" aria-label="다자바타 통합 커맨드 팔레트">
                <div class="pro-cmdk-input-wrap">
                    <i class="ph-bold ph-magnifying-glass"></i>
                    <input type="text" id="pro-cmdk-input" class="pro-cmdk-input" placeholder="종목·티커·테마 또는 /명령어 (/heat, /note NVDA 메모, /wl, /calc, /avwap)..." autocomplete="off">
                    <button type="button" class="pro-btn sm" id="pro-cmdk-close">ESC</button>
                </div>
                <div class="pro-cmdk-results" id="pro-cmdk-results"></div>
                <div class="pro-cmdk-footer">
                    <span>↑↓ 이동 · Enter 실행 · /heat · /note · /wl · /calc · ESC 닫기</span>
                    <span>국내 4,300+ · 미국 6,000+ · 테마 265+</span>
                </div>
            </div>
        `;
        document.body.appendChild(ov);

        ov.addEventListener('click', (e) => {
            if (e.target === ov) closeCommandPalette();
        });
        ov.querySelector('#pro-cmdk-close').addEventListener('click', closeCommandPalette);

        const inp = ov.querySelector('#pro-cmdk-input');
        inp.addEventListener('input', () => renderCmdkResults(inp.value));
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeCommandPalette();
                return;
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (cmdkFlatItems.length > 0) {
                    cmdkActiveIdx = (cmdkActiveIdx + 1) % cmdkFlatItems.length;
                    highlightCmdkRow();
                }
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (cmdkFlatItems.length > 0) {
                    cmdkActiveIdx = (cmdkActiveIdx - 1 + cmdkFlatItems.length) % cmdkFlatItems.length;
                    highlightCmdkRow();
                }
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                const chosen = cmdkFlatItems[cmdkActiveIdx];
                if (chosen) executeCmdkItem(chosen);
            }
        });
        return ov;
    }

    function highlightCmdkRow() {
        const rows = document.querySelectorAll('#pro-cmdk-results .pro-cmdk-item');
        rows.forEach((r, idx) => {
            r.classList.toggle('active', idx === cmdkActiveIdx);
            if (idx === cmdkActiveIdx) r.scrollIntoView({ block: 'nearest' });
        });
    }

    function executeCmdkItem(item, subAction = 'default') {
        if (item.kind === 'slash-fill') {
            const inp = document.getElementById('pro-cmdk-input');
            if (inp) {
                inp.value = item.fillValue || `${item.cmd} `;
                inp.focus();
                renderCmdkResults(inp.value);
            }
            return;
        }
        closeCommandPalette({ skipRestoreFocus: true });
        if (item.kind === 'slash-exec') {
            const effMode = (subAction === 'append' || subAction === 'overwrite') ? subAction : (item.noteMode || 'overwrite');
            executeSlashCommand(item.cmd, item.raw || null, item.extraText || '', effMode);
            return;
        }
        if (item.kind === 'nav') {
            if (item.action === 'workspace-backup-v2') {
                if (window.TraderRoom && typeof window.TraderRoom.exportWorkspaceV2 === 'function') {
                    window.TraderRoom.exportWorkspaceV2();
                    showProToast('📦 전체 워크스페이스 통합 백업(Vault v3) 파일을 다운로드했습니다.');
                }
                return;
            }
            const li = document.querySelector(`.menu-section li[data-action="${item.action}"]`);
            if (li) li.click();
            else if (item.action === 'custom-screener' || item.action === 'pro-watchlist') navigateProView(item.action);
            return;
        }
        if (item.kind === 'theme') {
            if (window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                window.DajavataApp.openTheme(item.name);
            }
            return;
        }
        if (item.kind === 'kr' || item.kind === 'us') {
            const st = item.raw || { code: item.code, name: item.name, current_price: item.price || 0, day1: item.chg || 0 };
            if (subAction === 'chart') openStockInScanner(st.code, st.name);
            else if (subAction === 'calc') sendStockToCalc(st);
            else if (subAction === 'watch') {
                addToWatchlist(st);
                showProToast(`🔔 [${st.name}(${st.code})] 실시간 워치리스트에 추가되었습니다.`);
            } else {
                openStockBriefingOrScanner(st);
            }
        }
    }

    function renderCmdkResults(rawQuery) {
        const box = document.getElementById('pro-cmdk-results');
        if (!box) return;
        const rawTrim = String(rawQuery || '').trim();
        const q = rawTrim.toLowerCase();
        const qUpper = q.toUpperCase();
        cmdkFlatItems = [];
        cmdkActiveIdx = 0;

        let html = '';

        // 0. / 또는 > 터미널 커맨드 OS 모드 (v148 U-09: >calc, >xray, >news, >book 지원)
        if (rawTrim.startsWith('/') || rawTrim.startsWith('>')) {
            const normalizedTrim = rawTrim.startsWith('>') ? '/' + rawTrim.slice(1).trimStart() : rawTrim;
            const parts = normalizedTrim.split(/\s+/);
            const cmdPart = parts[0].toLowerCase();
            const argPart = parts.slice(1).join(' ').trim();
            const exactCmd = SLASH_COMMANDS.find(c => c.cmd === cmdPart);

            if (exactCmd && exactCmd.cmd === '/heat') {
                const ht = computeCmdkLiveHeat();
                const isOver = ht.capKrw > 0 && ht.heatPct >= ht.maxHeatPct;
                html += `<div class="pro-cmdk-group-title">🔥 실시간 Portfolio Heat & 리스크 가드레일 (로컬 즉시 연산)</div>`;
                html += `
                    <div class="pro-cmdk-heat-card">
                        <div class="pro-cmdk-heat-head">
                            <span>계좌 오픈 리스크 현황 (${ht.heldCount}종목 보유)</span>
                            <span class="${isOver ? 'pro-sec-warn' : 'pro-sec-ok'}">${ht.capKrw > 0 ? `${ht.heatPct.toFixed(2)}% / 한도 ${ht.maxHeatPct}%${isOver ? ' ⚠️ 초과' : ' ✓ 안전'}` : '자본금 미설정'}</span>
                        </div>
                        <div class="pro-cmdk-heat-grid">
                            <div class="pro-cmdk-heat-stat">
                                <span class="hlbl">사용 중인 리스크 (KRW)</span>
                                <strong class="hval">${fmtNum(Math.round(ht.openRiskKrw))}원</strong>
                                <span class="hsub">${ht.noStopCount > 0 ? `손절 미설정 ${ht.noStopCount}종목` : '전 종목 손절가 확인'}</span>
                            </div>
                            <div class="pro-cmdk-heat-stat">
                                <span class="hlbl">잔여 리스크 한도</span>
                                <strong class="hval">${fmtNum(Math.round(ht.remainKrw))}원</strong>
                                <span class="hsub">총 한도 ${fmtNum(Math.round(ht.budgetKrw))}원</span>
                            </div>
                            <div class="pro-cmdk-heat-stat">
                                <span class="hlbl">진행 중 시나리오</span>
                                <strong class="hval">${ht.openPlans}건</strong>
                                <span class="hsub">진행중·초안 기준</span>
                            </div>
                            <div class="pro-cmdk-heat-stat">
                                <span class="hlbl">현재 연속 손실 스트릭</span>
                                <strong class="hval ${ht.curLossStreak >= 2 ? 'pro-pos' : ''}">${ht.curLossStreak}연패</strong>
                                <span class="hsub">${ht.curLossStreak >= 2 ? '🛡️ 1R 비중 축소 권장' : '정상 심리 구간'}</span>
                            </div>
                        </div>
                    </div>
                `;
                const idxCalc = cmdkFlatItems.length;
                cmdkFlatItems.push({ kind: 'slash-exec', cmd: '/heat' });
                html += `
                    <div class="pro-cmdk-item active" data-cmdk-idx="${idxCalc}">
                        <div class="pro-cmdk-item-main">
                            <span class="pro-cmdk-badge cmd">/heat</span>
                            <span class="pro-cmdk-name">포지션 & 리스크 사이징 계산기 열기</span>
                            <span class="pro-cmdk-meta">계좌 1R · 최대 Heat 설정 수정</span>
                        </div>
                        <div class="pro-cmdk-actions"><span class="pro-cmdk-act-btn">Enter</span></div>
                    </div>
                `;
                const idxWl = cmdkFlatItems.length;
                cmdkFlatItems.push({ kind: 'slash-exec', cmd: '/wl' });
                html += `
                    <div class="pro-cmdk-item" data-cmdk-idx="${idxWl}">
                        <div class="pro-cmdk-item-main">
                            <span class="pro-cmdk-badge cmd">/wl</span>
                            <span class="pro-cmdk-name">실시간 워치리스트에서 손절가(SL) 점검</span>
                            <span class="pro-cmdk-meta">보유 ${ht.heldCount}종목 관리</span>
                        </div>
                        <div class="pro-cmdk-actions"><span class="pro-cmdk-act-btn">이동</span></div>
                    </div>
                `;
            } else if (exactCmd && exactCmd.cmd === '/note' && (argPart.length > 0 || rawQuery.endsWith(' '))) {
                const { matches, memoBody } = parseNoteCommandArg(argPart);
                html += `<div class="pro-cmdk-group-title">📝 /note 종목 개인 메모 즉시 저장 (Enter 저장)</div>`;
                if (matches.length > 0 && memoBody) {
                    matches.forEach(m => {
                        const existingMemo = getExistingStockNote(m.code);
                        const shortNew = `${memoBody.slice(0, 56)}${memoBody.length > 56 ? '…' : ''}`;
                        if (existingMemo) {
                            const shortPrev = `${existingMemo.slice(0, 42)}${existingMemo.length > 42 ? '…' : ''}`;
                            const idxApp = cmdkFlatItems.length;
                            cmdkFlatItems.push({ kind: 'slash-exec', cmd: '/note', raw: m.raw, extraText: memoBody, noteMode: 'append' });
                            html += `
                                <div class="pro-cmdk-item ${idxApp === 0 ? 'active' : ''}" data-cmdk-idx="${idxApp}">
                                    <div class="pro-cmdk-item-main" style="flex-wrap:wrap; row-gap:3px;">
                                        <span class="pro-cmdk-badge cmd">/note</span>
                                        <span class="pro-cmdk-badge ${m.kind === 'us' ? 'us' : 'kr'}">${m.kind === 'us' ? 'US' : 'KRX'}</span>
                                        <span class="pro-cmdk-name">${esc(m.name)} (${esc(m.code)})</span>
                                        <span class="pro-cmdk-meta">➕ 기존 메모에 덧붙이기: "${esc(shortNew)}"</span>
                                        <span class="pro-cmdk-note-prev">기존 메모: "${esc(shortPrev)}"</span>
                                    </div>
                                    <div class="pro-cmdk-actions">
                                        <button type="button" class="pro-cmdk-act-btn" data-sub="append">➕ 덧붙이기 (Enter)</button>
                                        <button type="button" class="pro-cmdk-act-btn" data-sub="overwrite">✏️ 덮어쓰기</button>
                                    </div>
                                </div>
                            `;
                            const idxOv = cmdkFlatItems.length;
                            cmdkFlatItems.push({ kind: 'slash-exec', cmd: '/note', raw: m.raw, extraText: memoBody, noteMode: 'overwrite' });
                            html += `
                                <div class="pro-cmdk-item" data-cmdk-idx="${idxOv}">
                                    <div class="pro-cmdk-item-main">
                                        <span class="pro-cmdk-badge cmd">/note</span>
                                        <span class="pro-cmdk-badge ${m.kind === 'us' ? 'us' : 'kr'}">${m.kind === 'us' ? 'US' : 'KRX'}</span>
                                        <span class="pro-cmdk-name">${esc(m.name)} (${esc(m.code)})</span>
                                        <span class="pro-cmdk-meta">✏️ 새 메모로 덮어쓰기: "${esc(shortNew)}"</span>
                                    </div>
                                    <div class="pro-cmdk-actions"><button type="button" class="pro-cmdk-act-btn" data-sub="overwrite">덮어쓰기</button></div>
                                </div>
                            `;
                        } else {
                            const idx = cmdkFlatItems.length;
                            cmdkFlatItems.push({ kind: 'slash-exec', cmd: '/note', raw: m.raw, extraText: memoBody, noteMode: 'overwrite' });
                            html += `
                                <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                                    <div class="pro-cmdk-item-main">
                                        <span class="pro-cmdk-badge cmd">/note</span>
                                        <span class="pro-cmdk-badge ${m.kind === 'us' ? 'us' : 'kr'}">${m.kind === 'us' ? 'US' : 'KRX'}</span>
                                        <span class="pro-cmdk-name">${esc(m.name)} (${esc(m.code)})</span>
                                        <span class="pro-cmdk-meta">"${esc(shortNew)}"</span>
                                    </div>
                                    <div class="pro-cmdk-actions"><span class="pro-cmdk-act-btn">Enter 저장</span></div>
                                </div>
                            `;
                        }
                    });
                } else if (matches.length > 0) {
                    matches.forEach(m => {
                        const existingMemo = getExistingStockNote(m.code);
                        const idx = cmdkFlatItems.length;
                        cmdkFlatItems.push({ kind: 'slash-fill', cmd: '/note', fillValue: `/note ${m.code} ` });
                        html += `
                            <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                                <div class="pro-cmdk-item-main">
                                    <span class="pro-cmdk-badge cmd">/note</span>
                                    <span class="pro-cmdk-badge ${m.kind === 'us' ? 'us' : 'kr'}">${m.kind === 'us' ? 'US' : 'KRX'}</span>
                                    <span class="pro-cmdk-name">${esc(m.name)}</span>
                                    <span class="pro-cmdk-meta">${esc(m.code)} · ${existingMemo ? `기존: "${esc(existingMemo.slice(0, 32))}${existingMemo.length > 32 ? '…' : ''}"` : '뒤에 메모 내용을 입력하세요'}</span>
                                </div>
                                <div class="pro-cmdk-actions"><span class="pro-cmdk-act-btn">선택</span></div>
                            </div>
                        `;
                    });
                } else {
                    html += `<div style="padding:18px; text-align:center; font-size:12.5px;" class="pro-muted">사용법: <code>/note NVDA 20일선 지지 확인</code> 또는 <code>/note KODEX 200 지지 확인</code></div>`;
                }
            } else if (exactCmd && !exactCmd.needsTicker) {
                const idx = cmdkFlatItems.length;
                cmdkFlatItems.push({ kind: 'slash-exec', cmd: exactCmd.cmd, extraText: argPart });
                html += `<div class="pro-cmdk-group-title">⚡ 즉시 실행 명령</div>`;
                html += `
                    <div class="pro-cmdk-item active" data-cmdk-idx="${idx}">
                        <div class="pro-cmdk-item-main">
                            <span class="pro-cmdk-badge cmd">CMD</span>
                            <span class="pro-cmdk-name">${esc(exactCmd.label)}${argPart ? ` "${esc(argPart)}"` : ''}</span>
                            <span class="pro-cmdk-meta">${esc(exactCmd.desc)}</span>
                        </div>
                        <div class="pro-cmdk-actions"><span class="pro-cmdk-act-btn">Enter 실행</span></div>
                    </div>
                `;
            } else if (exactCmd && exactCmd.needsTicker && (argPart.length > 0 || rawQuery.endsWith(' '))) {
                const matches = findCombinedTickerMatches(argPart, 7);
                html += `<div class="pro-cmdk-group-title">⚡ ${esc(exactCmd.cmd)} 대상 종목 선택 — ${esc(exactCmd.desc)}</div>`;
                if (matches.length > 0) {
                    matches.forEach(m => {
                        const idx = cmdkFlatItems.length;
                        const wlBadges = getWatchlistStatusBadgesHtml(m.code, m.price);
                        cmdkFlatItems.push({ kind: 'slash-exec', cmd: exactCmd.cmd, raw: m.raw });
                        html += `
                            <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                                <div class="pro-cmdk-item-main">
                                    <span class="pro-cmdk-badge cmd">${esc(exactCmd.cmd)}</span>
                                    <span class="pro-cmdk-badge ${m.kind === 'us' ? 'us' : 'kr'}">${m.kind === 'us' ? 'US' : 'KRX'}</span>
                                    <span class="pro-cmdk-name">${esc(m.name)}</span>
                                    <span class="pro-cmdk-meta">${esc(m.code)}</span>
                                    ${wlBadges}
                                </div>
                                <div class="pro-cmdk-actions"><span class="pro-cmdk-act-btn">실행</span></div>
                            </div>
                        `;
                    });
                } else {
                    html += `<div style="padding:18px; text-align:center; color:#64748b; font-size:12.5px;">실행할 종목명 또는 티커를 입력하세요. (예: <code>${esc(exactCmd.cmd)} NVDA</code> 또는 <code>${esc(exactCmd.cmd)} 삼성전자</code>)</div>`;
                }
            } else {
                const matchedCmds = SLASH_COMMANDS.filter(c => c.cmd.startsWith(cmdPart) || c.desc.toLowerCase().includes(cmdPart.slice(1)));
                html += `<div class="pro-cmdk-group-title">⌘ Quant OS 슬래시 명령어</div>`;
                matchedCmds.forEach(c => {
                    const idx = cmdkFlatItems.length;
                    cmdkFlatItems.push({ kind: c.needsTicker ? 'slash-fill' : 'slash-exec', cmd: c.cmd });
                    html += `
                        <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                            <div class="pro-cmdk-item-main">
                                <span class="pro-cmdk-badge cmd">CMD</span>
                                <span class="pro-cmdk-name">${esc(c.label)}</span>
                                <span class="pro-cmdk-meta">${esc(c.desc)}</span>
                            </div>
                        </div>
                    `;
                });
            }

            box.innerHTML = html || `<div style="padding:24px; text-align:center; color:#64748b; font-size:13px;">지원하는 슬래시 명령어가 없습니다. <code>/</code>만 입력해 전체 목록을 확인하세요.</div>`;
            box.querySelectorAll('.pro-cmdk-item').forEach(row => {
                row.addEventListener('mouseenter', () => {
                    cmdkActiveIdx = Number(row.getAttribute('data-cmdk-idx'));
                    highlightCmdkRow();
                });
                row.addEventListener('click', (e) => {
                    const idx = Number(row.getAttribute('data-cmdk-idx'));
                    const item = cmdkFlatItems[idx];
                    const subBtn = e && e.target && e.target.closest ? e.target.closest('.pro-cmdk-act-btn') : null;
                    const subAct = subBtn ? (subBtn.getAttribute('data-sub') || 'default') : 'default';
                    if (item) executeCmdkItem(item, subAct);
                });
            });
            return;
        }

        // 0.5 빈 검색어 시 최근 조회 8종목 즉시 노출
        if (!q) {
            const recents = loadRecentStocks();
            if (recents.length > 0) {
                html += `<div class="pro-cmdk-group-title">🕒 최근 조회 종목 (${recents.length})</div>`;
                recents.forEach(r => {
                    const idx = cmdkFlatItems.length;
                    const isUs = r.kind === 'us' ? isUsStockSafe(r) : isUsStockSafe(r.code);
                    const liveKr = !isUs ? (window.allStocks || []).find(x => String(x.code) === String(r.code)) : null;
                    const fallbackPx = liveKr ? Number(liveKr.current_price || 0) : Number(r.price || 0);
                    const fallbackChg = liveKr ? Number(liveKr.day1 || 0) : Number(r.chg || 0);
                    const live = resolveLivePriceChg(r.code, fallbackPx, fallbackChg);
                    const px = live.price;
                    const chg = live.chg;
                    const wlBadges = getWatchlistStatusBadgesHtml(r.code, px);
                    const rawObj = liveKr
                        ? { ...liveKr, current_price: px, day1: chg }
                        : { code: r.code, name: r.name, current_price: px, day1: chg, isOverseas: isUs };
                    cmdkFlatItems.push({ kind: isUs ? 'us' : 'kr', code: r.code, name: r.name, price: px, chg, raw: rawObj });
                    const pxMeta = px > 0 ? (isUs ? `$${fmtNum(px, 2)}` : `${fmtNum(px)}원`) : '';
                    const chgMeta = px > 0 ? ` · <span class="${chg >= 0 ? 'pro-pos' : 'pro-neg'}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span>` : '';
                    html += `
                        <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                            <div class="pro-cmdk-item-main">
                                <span class="pro-cmdk-badge recent">최근</span>
                                <span class="pro-cmdk-badge ${isUs ? 'us' : 'kr'}">${isUs ? 'US' : 'KRX'}</span>
                                <span class="pro-cmdk-name">${esc(r.name)}</span>
                                <span class="pro-cmdk-meta">${esc(r.code)}${pxMeta ? ` · ${pxMeta}${chgMeta}` : ''}</span>
                                ${wlBadges}
                            </div>
                            <div class="pro-cmdk-actions">
                                <button type="button" class="pro-cmdk-act-btn" data-sub="default">브리핑</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="chart">AI차트</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="calc">계산기</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="watch">+감시</button>
                            </div>
                        </div>
                    `;
                });
            }
        }

        // 1. 국내 주식 검색
        const krStocks = Array.isArray(window.allStocks) ? window.allStocks : [];
        let krMatches = [];
        if (q.length >= 1) {
            krMatches = krStocks.filter(s => {
                const nm = String(s.name || '').toLowerCase();
                const cd = String(s.code || '').toLowerCase();
                return nm.includes(q) || cd.includes(q);
            }).sort((a, b) => {
                const aExact = String(a.code || '').toLowerCase() === q || String(a.name || '').toLowerCase() === q;
                const bExact = String(b.code || '').toLowerCase() === q || String(b.name || '').toLowerCase() === q;
                if (aExact !== bExact) return aExact ? -1 : 1;
                const aStarts = String(a.name || '').toLowerCase().startsWith(q);
                const bStarts = String(b.name || '').toLowerCase().startsWith(q);
                if (aStarts !== bStarts) return aStarts ? -1 : 1;
                return (Number(b.marcap) || 0) - (Number(a.marcap) || 0);
            }).slice(0, 7);
        } else {
            krMatches = [...krStocks].sort((a, b) => (Number(b.marcap) || 0) - (Number(a.marcap) || 0)).slice(0, 5);
        }

        if (krMatches.length > 0) {
            html += `<div class="pro-cmdk-group-title">${q ? '🇰🇷 국내 주식 검색 결과' : '🇰🇷 국내 대표 대형주 빠른 이동'}</div>`;
            krMatches.forEach(s => {
                const idx = cmdkFlatItems.length;
                const live = resolveLivePriceChg(s.code, s.current_price, s.day1);
                const d1 = live.chg;
                const wlBadges = getWatchlistStatusBadgesHtml(s.code, live.price);
                cmdkFlatItems.push({ kind: 'kr', code: s.code, name: s.name, price: live.price, chg: d1, raw: { ...s, current_price: live.price, day1: d1 } });
                html += `
                    <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                        <div class="pro-cmdk-item-main">
                            <span class="pro-cmdk-badge kr">KRX</span>
                            <span class="pro-cmdk-name">${esc(s.name)}</span>
                            <span class="pro-cmdk-meta">${esc(s.code)} · ${fmtNum(live.price)}원 · <span class="${d1 >= 0 ? 'pro-pos' : 'pro-neg'}">${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%</span></span>
                            ${wlBadges}
                        </div>
                        <div class="pro-cmdk-actions">
                            <button type="button" class="pro-cmdk-act-btn" data-sub="default">브리핑</button>
                            <button type="button" class="pro-cmdk-act-btn" data-sub="chart">AI차트</button>
                            <button type="button" class="pro-cmdk-act-btn" data-sub="calc">계산기</button>
                            <button type="button" class="pro-cmdk-act-btn" data-sub="watch">+감시</button>
                        </div>
                    </div>
                `;
            });
        }

        // 2. 미국 주식/ETF 검색 + 임의 티커 직접 열기
        if (q.length >= 1) {
            let usMatches = proState.usPool.filter(u =>
                u.code.toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)
            ).sort((a, b) => {
                const ae = a.code === qUpper;
                const be = b.code === qUpper;
                if (ae !== be) return ae ? -1 : 1;
                const as = a.code.startsWith(qUpper);
                const bs = b.code.startsWith(qUpper);
                if (as !== bs) return as ? -1 : 1;
                return 0;
            }).slice(0, 6);

            if (/^[A-Z]{1,6}([.-][A-Z])?$/.test(qUpper) && !usMatches.some(u => u.code === qUpper)) {
                usMatches.unshift({ code: qUpper, name: `${qUpper} (미국 티커 즉시 조회)`, price: 0, chg: 0 });
            }

            if (usMatches.length > 0) {
                html += `<div class="pro-cmdk-group-title">🇺🇸 미국 주식 · ETF</div>`;
                usMatches.forEach(u => {
                    const idx = cmdkFlatItems.length;
                    const live = resolveLivePriceChg(u.code, u.price, u.chg);
                    const chg = live.chg;
                    const pxStr = live.price > 0
                        ? `$${fmtNum(live.price, 2)} · <span class="${chg >= 0 ? 'pro-pos' : 'pro-neg'}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span>`
                        : '실시간 조회';
                    const wlBadges = getWatchlistStatusBadgesHtml(u.code, live.price);
                    cmdkFlatItems.push({ kind: 'us', code: u.code, name: u.name, price: live.price, chg, raw: { code: u.code, name: u.name, current_price: live.price, day1: chg, isOverseas: true } });
                    html += `
                        <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                            <div class="pro-cmdk-item-main">
                                <span class="pro-cmdk-badge us">US</span>
                                <span class="pro-cmdk-name">${esc(u.code)}</span>
                                <span class="pro-cmdk-meta">${esc(u.name)} · ${pxStr}</span>
                                ${wlBadges}
                            </div>
                            <div class="pro-cmdk-actions">
                                <button type="button" class="pro-cmdk-act-btn" data-sub="default">브리핑</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="chart">AI차트</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="calc">계산기</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="watch">+감시</button>
                            </div>
                        </div>
                    `;
                });
            }

            // [v176 D-23] 2.5. 업비트 원화 코인 통합 검색 (한글/영문/KRW-*)
            ensureCryptoPoolLoaded(() => {
                const ov = document.getElementById('pro-cmdk-overlay');
                const inp = document.getElementById('pro-cmdk-input');
                if (ov && ov.classList.contains('open') && inp && inp.value.trim()) {
                    renderCmdkResults(inp.value);
                }
            });
            const crMatches = [];
            const crSeen = new Set();
            if (Array.isArray(proState.cryptoPool) && proState.cryptoPool.length) {
                proState.cryptoPool.filter(c =>
                    c.code.toLowerCase().includes(q) || c.sym.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
                ).slice(0, 5).forEach(c => {
                    if (!crSeen.has(c.code)) {
                        crSeen.add(c.code);
                        crMatches.push(c);
                    }
                });
            }
            if (/^KRW-[A-Z0-9]{1,12}$/.test(qUpper) && !crSeen.has(qUpper)) {
                crMatches.unshift({ code: qUpper, sym: qUpper.replace('KRW-', ''), name: `${qUpper} (업비트 실시간 코인)`, price: 0, chg: 0, kimp: null });
            }
            if (crMatches.length > 0) {
                html += `<div class="pro-cmdk-group-title">🪙 업비트 원화 코인 (실시간 차트)</div>`;
                crMatches.forEach(c => {
                    const idx = cmdkFlatItems.length;
                    const pxDisp = c.price > 0
                        ? (c.price >= 1000 ? `${Math.round(c.price).toLocaleString()}원` : `${c.price.toFixed(c.price < 0.1 ? 5 : (c.price < 10 ? 4 : 2))}원`)
                        : '실시간 조회';
                    const kpDisp = (c.kimp != null && Number.isFinite(c.kimp)) ? ` · 김프 ${c.kimp >= 0 ? '+' : ''}${c.kimp.toFixed(2)}%` : '';
                    const chgDisp = Number.isFinite(c.chg) ? ` · <span class="${c.chg >= 0 ? 'pro-pos' : 'pro-neg'}">${c.chg >= 0 ? '+' : ''}${c.chg.toFixed(2)}%</span>` : '';
                    cmdkFlatItems.push({ kind: 'kr', code: c.code, name: c.name, price: c.price, chg: c.chg, raw: { code: c.code, name: c.name, current_price: c.price, day1: c.chg, market: 'UPBIT', isCrypto: true } });
                    html += `
                        <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                            <div class="pro-cmdk-item-main">
                                <span class="pro-cmdk-badge kr" style="background:rgba(245,158,11,0.18);color:#f59e0b;">COIN</span>
                                <span class="pro-cmdk-name">${esc(c.name)}</span>
                                <span class="pro-cmdk-meta">${esc(c.code)} · ${pxDisp}${chgDisp}${kpDisp}</span>
                            </div>
                            <div class="pro-cmdk-actions">
                                <button type="button" class="pro-cmdk-act-btn" data-sub="chart">AI차트</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="calc">계산기</button>
                                <button type="button" class="pro-cmdk-act-btn" data-sub="watch">+감시</button>
                            </div>
                        </div>
                    `;
                });
            }
        }

        // 3. 테마 검색
        const themes = Array.isArray(window.allThemes) ? window.allThemes : [];
        if (q.length >= 1 && themes.length > 0) {
            const tMatches = themes.filter(t => String(t.name || '').toLowerCase().includes(q)).slice(0, 5);
            if (tMatches.length > 0) {
                html += `<div class="pro-cmdk-group-title">🔥 관련 테마</div>`;
                tMatches.forEach(t => {
                    const idx = cmdkFlatItems.length;
                    cmdkFlatItems.push({ kind: 'theme', name: t.name });
                    html += `
                        <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                            <div class="pro-cmdk-item-main">
                                <span class="pro-cmdk-badge theme">THEME</span>
                                <span class="pro-cmdk-name">${esc(t.name)}</span>
                                <span class="pro-cmdk-meta">전일비 ${esc(t.day1 || '-')}</span>
                            </div>
                            <div class="pro-cmdk-actions">
                                <button type="button" class="pro-cmdk-act-btn" data-sub="default">테마 열기</button>
                            </div>
                        </div>
                    `;
                });
            }
        }

        // 4. 메뉴 / 도구 바로가기
        const navMatches = q
            ? NAV_SHORTCUTS.filter(n => n.label.toLowerCase().includes(q) || n.keywords.toLowerCase().includes(q)).slice(0, 6)
            : NAV_SHORTCUTS.slice(0, 6);

        if (navMatches.length > 0) {
            html += `<div class="pro-cmdk-group-title">⚡ 메뉴 · 프로 기능 바로가기</div>`;
            navMatches.forEach(n => {
                const idx = cmdkFlatItems.length;
                cmdkFlatItems.push({ kind: 'nav', action: n.action, label: n.label });
                html += `
                    <div class="pro-cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
                        <div class="pro-cmdk-item-main">
                            <span class="pro-cmdk-badge nav">MENU</span>
                            <span class="pro-cmdk-name">${esc(n.label)}</span>
                        </div>
                    </div>
                `;
            });
        }

        if (!html) {
            html = `<div style="padding:28px; text-align:center; color:#64748b; font-size:13px;">일치하는 종목·테마·메뉴가 없습니다.</div>`;
        }

        box.innerHTML = html;

        box.querySelectorAll('.pro-cmdk-item').forEach(row => {
            row.addEventListener('mouseenter', () => {
                cmdkActiveIdx = Number(row.getAttribute('data-cmdk-idx'));
                highlightCmdkRow();
            });
            row.addEventListener('click', (e) => {
                const idx = Number(row.getAttribute('data-cmdk-idx'));
                const item = cmdkFlatItems[idx];
                if (!item) return;
                const actBtn = e.target.closest('.pro-cmdk-act-btn');
                executeCmdkItem(item, actBtn ? actBtn.getAttribute('data-sub') : 'default');
            });
        });
    }

    let _cmdkReturnFocusEl = null;

    async function openCommandPalette() {
        const curActive = document.activeElement;
        if (curActive && curActive !== document.body && curActive !== document.documentElement) {
            _cmdkReturnFocusEl = curActive;
        }
        const ov = ensureCmdkModal();
        ov.classList.add('open');
        const inp = ov.querySelector('#pro-cmdk-input');
        inp.value = '';
        if (!window._proCmdkGlobalEsc) {
            window._proCmdkGlobalEsc = (e) => {
                if (e.key === 'Escape') {
                    const o = document.getElementById('pro-cmdk-overlay');
                    if (o && o.classList.contains('open')) {
                        e.preventDefault();
                        e.stopPropagation();
                        closeCommandPalette();
                    }
                }
            };
            document.addEventListener('keydown', window._proCmdkGlobalEsc, true);
        }
        renderCmdkResults('');
        setTimeout(() => { if (ov.classList.contains('open')) inp.focus(); }, 20);
        await Promise.all([ensureStocksLoaded(), ensureUsPoolLoaded()]);
        if (!ov.classList.contains('open')) return;
        renderCmdkResults(inp.value || '');
    }

    function closeCommandPalette(opts) {
        const ov = document.getElementById('pro-cmdk-overlay');
        if (ov) ov.classList.remove('open');
        const skipRestore = !!(opts && opts.skipRestoreFocus);
        const retEl = _cmdkReturnFocusEl;
        _cmdkReturnFocusEl = null;
        if (!skipRestore && retEl && retEl.isConnected && typeof retEl.focus === 'function') {
            try {
                const st = getComputedStyle(retEl);
                if (st.display !== 'none' && st.visibility !== 'hidden') retEl.focus();
            } catch (e) {}
        }
    }

    // =========================================================================
    // 2. CUSTOM MULTI-CONDITION SCREENER (나만의 조건검색식 빌더 · KR + US)
    // =========================================================================
    const BUILTIN_PRESETS = [
        {
            name: '💎 저PBR 밸류업 턴어라운드',
            filters: { minMarcapEok: '2000', maxPbr: '0.85', minPbr: '0.1', maxPer: '15', minPer: '1', minDay3: '0.5' },
            usFilters: { minMarcapEok: '2000', maxPbr: '1.5', minPbr: '0.1', maxPer: '18', minPer: '1' }
        },
        {
            name: '🚀 52주 신고가 돌파 임박',
            autoIndicators: ['vcp'],
            filters: { minMarcapEok: '1000', minOffHigh52: '-8', maxOffHigh52: '0', minDay1: '0.5' },
            usFilters: { minMarcapEok: '1000', minOffHigh52: '-8', maxOffHigh52: '0', minDay1: '0.3' }
        },
        {
            name: '🛡️ 낙폭과대 우량주 반등',
            filters: { minMarcapEok: '3000', maxOffHigh52: '-25', minPer: '1', maxPer: '20', minDay1: '0' },
            usFilters: { minMarcapEok: '2000', maxOffHigh52: '-25', minPer: '1', maxPer: '25', minDay1: '0' }
        },
        {
            name: '🔥 단기 3일 수급 강세',
            usName: '🔥 최근 모멘텀 강세',
            filters: { minMarcapEok: '1000', minDay1: '2', minDay3: '5' },
            usFilters: { minMarcapEok: '1000', minDay1: '1.5', minDay3: '5' }
        },
        {
            name: '👑 초우량 대형주 (시총 3조↑ / $50B↑)',
            filters: { minMarcapEok: '30000' },
            usFilters: { minMarcapEok: '50000' }
        },
        {
            name: '⚓ 섀넌 AVWAP 눌림·재안착 후보',
            autoAvwap: true,
            autoIndicators: ['avwap'],
            filters: { minMarcapEok: '1000', minOffHigh52: '-35', maxOffHigh52: '-3', minDay1: '0.3', minDay3: '0.5' },
            usFilters: { minMarcapEok: '1000', minOffHigh52: '-35', maxOffHigh52: '-3', minDay1: '0.2' }
        }
    ];

    function getDrawnCodeSet() {
        if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.getDrawnCodes === 'function') {
            return window.DajavataDrawingsVault.getDrawnCodes();
        }
        const set = new Set();
        try {
            const rawD = JSON.parse(localStorage.getItem('dajavata_user_drawings_v1') || '{}');
            const src = (rawD && rawD.items && typeof rawD.items === 'object') ? rawD.items : rawD;
            Object.keys(src || {}).forEach(k => { if (Array.isArray(src[k]) && src[k].length > 0) set.add(k.toUpperCase()); });
        } catch (e) {}
        return set;
    }

    function getWatchCodeSet() {
        const set = new Set();
        loadWatchlist().forEach(x => {
            if (x && x.code) set.add(String(x.code).trim().toUpperCase());
        });
        return set;
    }

    function loadSavedPresets() {
        try {
            const raw = localStorage.getItem(SCREENER_PRESETS_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
        } catch (e) {
            return [];
        }
    }

    function saveUserPresets(arr) {
        try {
            localStorage.setItem(SCREENER_PRESETS_KEY, JSON.stringify(arr));
        } catch (e) {}
    }

    function filterScreenerStocks(stocks, market = 'KR') {
        const isUsMkt = market === 'US';
        const f = proState.screenerFilters;
        const q = String(f.query || '').trim().toLowerCase();
        const num = (v) => (v !== '' && v !== null && v !== undefined && !isNaN(Number(v))) ? Number(v) : null;
        const drawnSet = proState.screenerOnlyDrawn ? getDrawnCodeSet() : null;
        const watchSet = proState.screenerOnlyWatch ? getWatchCodeSet() : null;
        // [v241 UP241-08 / v242 S06] 0ms multi-factor cross-signal filter sets (strict finite day1 + US guru object holdingsSample)
        const leaderSet = (() => {
            if (!proState.screenerOnlyThemeLeader || isUsMkt) return null;
            const s = new Set();
            const store = window.globalThemeDetailsStore;
            if (store && typeof store === 'object') {
                Object.values(store).forEach(arr => {
                    if (!Array.isArray(arr) || !arr.length) return;
                    let best = null;
                    let bestD1 = -Infinity;
                    arr.forEach(st => {
                        if (!st || !st.code) return;
                        const d1 = (st.day1 !== '' && st.day1 !== null && st.day1 !== undefined && Number.isFinite(Number(st.day1))) ? Number(st.day1) : -999;
                        if (!best || d1 > bestD1) { best = st; bestD1 = d1; }
                    });
                    if (best && best.code) s.add(String(best.code).trim().toUpperCase());
                });
            }
            return s;
        })();
        const crossFactorSet = (() => {
            if (!proState.screenerOnlyCrossSignal) return null;
            const s = new Set();
            const qh = window._dajavataQuantHubCache || proState.quantCache;
            if (qh) {
                const mk = isUsMkt ? 'us' : 'kr';
                const riseTop = (qh.rising && qh.rising[mk] && Array.isArray(qh.rising[mk].top)) ? qh.rising[mk].top : [];
                const guruRaw = qh.guru ? qh.guru[mk] : null;
                const guruSet = new Set();
                if (Array.isArray(guruRaw)) {
                    guruRaw.forEach(g => (g.holdings || []).forEach(h => { if (h && h.symbol) guruSet.add(String(h.symbol).trim().toUpperCase()); }));
                } else if (guruRaw && typeof guruRaw === 'object') {
                    Object.values(guruRaw.holdingsSample || {}).forEach(arr => {
                        if (Array.isArray(arr)) arr.forEach(h => {
                            const sym = String((h && (h.symbol || h.ticker || h.code)) || '').trim().toUpperCase();
                            if (sym) guruSet.add(sym);
                        });
                    });
                    (Array.isArray(guruRaw.items) ? guruRaw.items : []).forEach(g => {
                        (g.holdings || g.topHoldings || []).forEach(h => {
                            const sym = String((typeof h === 'string' ? h : (h && (h.symbol || h.ticker || h.code))) || '').trim().toUpperCase();
                            if (sym) guruSet.add(sym);
                        });
                    });
                }
                riseTop.forEach(r => {
                    const c = String(r.s || r.code || r.ticker || '').trim().toUpperCase();
                    const hasGuruHit = Array.isArray(r.hits) && r.hits.includes('guru');
                    if (c && (hasGuruHit || !guruSet.size || guruSet.has(c))) s.add(c);
                });
                if (!s.size) {
                    riseTop.forEach(r => { const c = String(r.s || r.code || r.ticker || '').trim().toUpperCase(); if (c) s.add(c); });
                    guruSet.forEach(c => s.add(c));
                }
            }
            return s;
        })();

        const minMc = num(f.minMarcapEok);
        const maxMc = num(f.maxMarcapEok);
        const minD1 = num(f.minDay1);
        const maxD1 = num(f.maxDay1);
        const minD3 = num(f.minDay3);
        const maxD3 = num(f.maxDay3);
        const minPer = num(f.minPer);
        const maxPer = num(f.maxPer);
        const minPbr = num(f.minPbr);
        const maxPbr = num(f.maxPbr);
        const minOff = num(f.minOffHigh52);
        const maxOff = num(f.maxOffHigh52);
        const minNeg = num(f.minNeglect52);
        const maxNeg = num(f.maxNeglect52);

        const out = [];
        for (const s of (stocks || [])) {
            if (!s || !s.code || !s.name) continue;
            const upCode = String(s.code).trim().toUpperCase();
            if (leaderSet && !leaderSet.has(upCode)) continue;
            if (crossFactorSet && !crossFactorSet.has(upCode)) continue;
            const live = resolveLivePriceChg(upCode, s.current_price, s.day1);
            if (live.price <= 0) continue;
            if (drawnSet && !drawnSet.has(upCode)) continue;
            if (watchSet && !watchSet.has(upCode)) continue;
            if (q && !String(s.name).toLowerCase().includes(q) && !String(s.code).toLowerCase().includes(q)) continue;

            // KR: 억원 단위(/1e8), US: 백만달러($M) 단위(/1e6)
            const mcUnit = isUsMkt ? (Number(s.marcap || 0) / 1e6) : (Number(s.marcap || 0) / 1e8);
            if (minMc !== null && mcUnit < minMc) continue;
            if (maxMc !== null && mcUnit > maxMc) continue;

            const d1 = live.chg;
            if (minD1 !== null && d1 < minD1) continue;
            if (maxD1 !== null && d1 > maxD1) continue;

            const d3 = Number(s.day3 || 0);
            if (minD3 !== null && d3 < minD3) continue;
            if (maxD3 !== null && d3 > maxD3) continue;

            const per = Number(s.PER || 0);
            if (minPer !== null && (per <= 0 || per < minPer)) continue;
            if (maxPer !== null && (per <= 0 || per > maxPer)) continue;

            const pbr = Number(s.PBR || 0);
            if (minPbr !== null && (pbr <= 0 || pbr < minPbr)) continue;
            if (maxPbr !== null && (pbr <= 0 || pbr > maxPbr)) continue;

            const off52 = s.offHigh52Direct !== undefined ? s.offHigh52Direct : calcOffHigh52(s);
            if (minOff !== null && (off52 === null || off52 < minOff)) continue;
            if (maxOff !== null && (off52 === null || off52 > maxOff)) continue;

            const neg52 = (s.neglect52 === null || s.neglect52 === undefined || s.neglect52 === '') ? NaN : Number(s.neglect52);
            if (minNeg !== null && (isNaN(neg52) || neg52 < minNeg)) continue;
            if (maxNeg !== null && (isNaN(neg52) || neg52 > maxNeg)) continue;

            out.push({ ...s, current_price: live.price, day1: d1, _offHigh52: off52, _mcEok: mcUnit });
        }

        const { col, dir } = proState.screenerSort;
        const mul = dir === 'asc' ? 1 : -1;
        out.sort((a, b) => {
            const rawA = col === 'offHigh52' ? a._offHigh52 : a[col];
            const rawB = col === 'offHigh52' ? b._offHigh52 : b[col];
            const missA = rawA === null || rawA === undefined || rawA === '' || Number.isNaN(Number(rawA)) || ((col === 'PER' || col === 'PBR' || col === 'marcap') && Number(rawA) <= 0);
            const missB = rawB === null || rawB === undefined || rawB === '' || Number.isNaN(Number(rawB)) || ((col === 'PER' || col === 'PBR' || col === 'marcap') && Number(rawB) <= 0);
            if (missA && missB) return 0;
            if (missA) return 1; // 결손값('-')은 오름차순/내림차순 무관 항상 하단 배치
            if (missB) return -1;
            return (Number(rawA) - Number(rawB)) * mul;
        });
        return out;
    }

    function csvSafeCell(v) {
        let s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
    }

    function exportScreenerCsv(rows) {
        if (!rows || rows.length === 0) {
            showProToast('내보낼 검색 결과가 없습니다.');
            return;
        }
        const isUsMkt = proState.screenerMarket === 'US';
        const headers = isUsMkt
            ? ['티커', '종목명', '현재가($)', '전일비(%)', '1M/반등(%)', '시가총액($M)', 'PER', 'PBR', '52주고점대비(%)', '낙폭지수']
            : ['종목코드', '종목명', '현재가', '전일비(%)', '3일합산(%)', '시가총액(억)', 'PER', 'PBR', '52주고점대비(%)', '52주소외지수'];
        const lines = [headers.join(',')];
        rows.slice(0, 500).forEach(s => {
            lines.push([
                `"\t${String(s.code || '').replace(/"/g, '""')}"`,
                csvSafeCell(s.name || ''),
                (typeof window.dajavataRoundAssetPrice === 'function')
                    ? window.dajavataRoundAssetPrice(s.current_price || 0, { code: s.code, isUs: isUsMkt })
                    : (isUsMkt ? (Number(s.current_price || 0) > 0 && Number(s.current_price || 0) < 1 ? Number(s.current_price || 0).toFixed(4) : Number(s.current_price || 0).toFixed(2)) : Math.round(s.current_price || 0)),
                Number(s.day1 || 0).toFixed(2),
                (s.day3 !== null && s.day3 !== undefined && s.day3 !== '' && Number.isFinite(Number(s.day3))) ? Number(s.day3).toFixed(2) : '',
                Math.round(s._mcEok || 0),
                Number(s.PER) > 0 ? Number(s.PER).toFixed(2) : '',
                Number(s.PBR) > 0 ? Number(s.PBR).toFixed(2) : '',
                s._offHigh52 !== null ? s._offHigh52.toFixed(2) : '',
                (s.neglect52 !== undefined && s.neglect52 !== null && s.neglect52 !== '' && Number.isFinite(Number(s.neglect52))) ? Math.round(Number(s.neglect52)) : ''
            ].join(','));
        });
        const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `dajavata_screener_${isUsMkt ? 'us' : 'kr'}_${getProKstTodayIso()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showProToast(`📊 조건검색 결과 ${Math.min(rows.length, 500)}종목을 CSV로 저장했습니다.`);
    }

    async function renderCustomScreenerView(container) {
        const myRenderSeq = (proState._renderSeq = (proState._renderSeq || 0) + 1);
        document.title = '나만의 조건검색식 (PRO) | DAJAVATA(다자바타)';
        // [v240 UP-08] Hydrate shared screener filter query params (scr_mkt, scr_q, scr_*) once per page load
        if (!proState._scrUrlHydrated) {
            proState._scrUrlHydrated = true;
            try {
                const sp = new URLSearchParams(window.location.search);
                const mktP = (sp.get('scr_mkt') || '').toUpperCase();
                if (mktP === 'US' || mktP === 'KR') proState.screenerMarket = mktP;
                Object.keys(proState.screenerFilters).forEach(k => {
                    const v = sp.get('scr_' + k);
                    if (v !== null && v !== '') proState.screenerFilters[k] = v;
                });
            } catch (err) {}
        }
        const isUsMkt = proState.screenerMarket === 'US';
        let stocks = [];
        if (isUsMkt) {
            await ensureUsPoolLoaded();
            stocks = proState.usScreenerPool || [];
        } else {
            stocks = await ensureStocksLoaded();
        }
        // [v242 S06] On cold Screener load, ensure themeDetails / quantHub caches are hydrated whenever multi-factor chips are ON
        const _needScrIntel = [];
        if (proState.screenerOnlyThemeLeader && !isUsMkt && !(window.globalThemeDetailsStore && Object.keys(window.globalThemeDetailsStore).length)) {
            _needScrIntel.push('themeDetails');
        }
        if (proState.screenerOnlyCrossSignal) {
            const _qhNow = window._dajavataQuantHubCache || proState.quantCache;
            const _mkNow = isUsMkt ? 'us' : 'kr';
            if (!(_qhNow && _qhNow.rising && _qhNow.rising[_mkNow])) _needScrIntel.push('quantHub');
        }
        if (_needScrIntel.length && typeof ensureIntelCaches === 'function') {
            await ensureIntelCaches({ need: _needScrIntel });
            if (window._dajavataQuantHubCache) proState.quantCache = window._dajavataQuantHubCache;
        }
        if (myRenderSeq !== proState._renderSeq || proState.activeView !== 'custom-screener' || !container || container.style.display === 'none') return;
        const filtered = filterScreenerStocks(stocks, proState.screenerMarket);
        const savedPresets = loadSavedPresets();
        const f = proState.screenerFilters;
        const sortIcon = (c) => proState.screenerSort.col === c ? (proState.screenerSort.dir === 'asc' ? ' ▲' : ' ▼') : '';
        const fmtScrPx = (v, sObj) => (isUsMkt && (!sObj || isUsStockSafe(sObj))) ? `$${fmtNum(v, 2)}` : `${fmtNum(v)}원`;
        const fmtScrMc = (v, sObj) => (isUsMkt && (!sObj || isUsStockSafe(sObj))) ? fmtMarcapUsd(v) : fmtMarcapEok(v);

        const buildRowsHtml = (listNow) => {
            const drawnSet = getDrawnCodeSet();
            const watchSet = getWatchCodeSet();
            if (listNow.length === 0) {
                return `<tr><td colspan="10" style="text-align:center; padding:32px; color:#64748b;">조건에 부합하는 종목이 없습니다. 필터 범위를 넓히거나 빠른 필터를 해제해 보세요.</td></tr>`;
            }
            return listNow.slice(0, 150).map(s => {
                const d1 = Number(s.day1 || 0);
                const d3 = Number(s.day3 || 0);
                const rawOff = (s._offHigh52 !== undefined && s._offHigh52 !== null) ? Number(s._offHigh52) : calcOffHigh52(s);
                const off = Number.isFinite(rawOff) ? rawOff : null;
                const upC = String(s.code || '').toUpperCase();
                const hasDraw = drawnSet.has(upC);
                const inWatch = watchSet.has(upC);
                let scrScoreTag = '';
                if (proState.screenerShowScore && window.DajavataScorecard && typeof window.DajavataScorecard.compute === 'function') {
                    try {
                        const sc = window.DajavataScorecard.compute(s, {});
                        if (sc && Number.isFinite(sc.total)) {
                            const tip = (sc.axes || []).map(a => `${a.label}: ${a.score}/20 (${a.reason})`).join(' | ');
                            scrScoreTag = `<span class="pro-inline-tag draw" title="${esc(tip)}">🏆 ${sc.total}점(${esc(sc.grade)})</span>`;
                        }
                    } catch (e) {}
                }
                return `
                    <tr data-scr-code="${esc(s.code)}" style="cursor:pointer;">
                        <td style="text-align:center;"><input type="checkbox" class="pro-scr-chk" data-chk-code="${esc(s.code)}" data-chk-name="${esc(s.name)}" aria-label="${esc(s.name)} 선택"></td>
                        <td>
                            <strong class="pro-strong-title">${esc(s.name)}</strong>
                            <span style="font-size:11px; color:#64748b; margin-left:4px; font-family:monospace;">${esc(s.code)}</span>
                            ${hasDraw ? `<span title="차트 작도 저장됨" class="pro-inline-tag draw">✏️ 작도</span>` : ''}
                            ${inWatch ? `<span title="워치리스트 감시 중" class="pro-inline-tag watch">⭐ 감시</span>` : ''}
                            ${scrScoreTag}
                        </td>
                        <td class="right">${fmtScrPx(s.current_price, s)}</td>
                        <td class="right ${d1 >= 0 ? 'pro-pos' : 'pro-neg'}">${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%</td>
                        <td class="right ${d3 >= 0 ? 'pro-pos' : 'pro-neg'}">${d3 ? `${d3 >= 0 ? '+' : ''}${d3.toFixed(2)}%` : '-'}</td>
                        <td class="right">${fmtScrMc(s.marcap, s)}</td>
                        <td class="right">${Number(s.PER || 0) > 0 ? Number(s.PER).toFixed(1) : '-'}</td>
                        <td class="right">${Number(s.PBR || 0) > 0 ? Number(s.PBR).toFixed(2) : '-'}</td>
                        <td class="right ${off !== null && off <= -20 ? 'pro-neg' : ''}">${off !== null ? `${off.toFixed(1)}%` : '-'}</td>
                        <td class="center">
                            <button type="button" class="pro-btn sm" data-scr-act="chart" data-code="${esc(s.code)}">${proState.activeAutoIndicators.length ? `차트(${proState.activeAutoIndicators.map(x => x.toUpperCase()).join('+')})` : '차트'}</button>
                            <button type="button" class="pro-btn sm" data-scr-act="watch" data-code="${esc(s.code)}">+감시</button>
                        </td>
                    </tr>
                `;
            }).join('');
        };

        container.innerHTML = `
            <div class="pro-header">
                <div>
                    <h2><i class="ph-fill ph-sliders-horizontal" style="color:#38bdf8;"></i> 나만의 멀티 조건검색식 (한·미 커스텀 스크리너)</h2>
                    <div class="pro-header-sub">${isUsMkt ? `🇺🇸 미국 주식 ${fmtNum(stocks.length)}개 종목(로컬 캐시 0ms)` : `🇰🇷 코스피·코스닥 ${fmtNum(stocks.length)}개 전 종목`}을 서버 지연 없이 즉시 복합 필터링합니다. 행을 클릭하면 AI 브리핑 모달이 열립니다.</div>
                </div>
                <div class="pro-btn-row">
                    <div class="pro-mkt-toggle" id="pro-scr-mkt-toggle">
                        <button type="button" class="pro-mkt-btn ${!isUsMkt ? 'active' : ''}" data-scr-mkt="KR">🇰🇷 국내 (KRX)</button>
                        <button type="button" class="pro-mkt-btn ${isUsMkt ? 'active' : ''}" data-scr-mkt="US">🇺🇸 미국 (US)</button>
                    </div>
                    <button type="button" class="pro-btn" id="pro-scr-save-preset"><i class="ph ph-floppy-disk"></i> 현재 조건식 저장</button>
                    <button type="button" class="pro-btn" id="pro-scr-share-url" title="현재 조건검색식 필터를 공유/북마크 가능한 URL로 복사합니다"><i class="ph ph-link"></i> 조건 URL 복사</button>
                    <button type="button" class="pro-btn" id="pro-scr-top3-xray" title="현재 검색 결과 상위 3종목을 포트폴리오 X-Ray로 즉시 백테스트합니다"><i class="ph ph-dna"></i> TOP3 X-Ray</button>
                    <button type="button" class="pro-btn success" id="pro-scr-csv"><i class="ph ph-download-simple"></i> CSV 내보내기</button>
                    <button type="button" class="pro-btn danger" id="pro-scr-reset"><i class="ph ph-arrow-counter-clockwise"></i> 조건 초기화</button>
                </div>
            </div>

            <div class="pro-card" style="display:flex; flex-direction:column; gap:14px;">
                <div class="pro-preset-bar">
                    <span class="pro-muted" style="font-size:12px; font-weight:800; margin-right:4px;">⚡ 원클릭 전략 프리셋:</span>
                    ${BUILTIN_PRESETS.map((p, i) => {
                        const presetLabel = (isUsMkt && p.usName) ? p.usName : p.name;
                        const isActive = proState.activePresetName === p.name || (p.usName && proState.activePresetName === p.usName);
                        return `<button type="button" class="pro-preset-chip ${isActive ? 'active' : ''}" data-builtin-preset="${i}">${esc(presetLabel)}</button>`;
                    }).join('')}
                    ${savedPresets.map((p, i) => `
                        <span class="pro-preset-chip user-saved ${proState.activePresetName === p.name ? 'active' : ''}" data-user-preset="${i}">
                            ⭐ ${esc(p.name)}
                            <i class="ph ph-x" data-del-preset="${i}" title="프리셋 삭제" style="margin-left:3px; opacity:0.8;"></i>
                        </span>
                    `).join('')}
                </div>

                <div class="pro-preset-bar" style="padding-top:2px;">
                    <span class="pro-muted" style="font-size:12px; font-weight:800; margin-right:4px;">🔍 개인화 빠른 필터:</span>
                    <button type="button" class="pro-preset-chip pro-quick-toggle ${proState.screenerOnlyDrawn ? 'active' : ''}" id="pro-scr-toggle-drawn">✏️ 작도 종목만</button>
                    <button type="button" class="pro-preset-chip pro-quick-toggle ${proState.screenerOnlyWatch ? 'active' : ''}" id="pro-scr-toggle-watch">⭐ 워치리스트만</button>
                    <button type="button" class="pro-preset-chip pro-quick-toggle ${proState.screenerShowScore ? 'active' : ''}" id="pro-scr-toggle-score" title="상위 150종목에 0-API 5축 정량 점수를 즉시 표시합니다">🏆 5축 점수</button>
                    ${!isUsMkt ? `<button type="button" class="pro-preset-chip pro-quick-toggle ${proState.screenerOnlyThemeLeader ? 'active' : ''}" id="pro-scr-toggle-leader" title="각 테마별 당일 1위 대장주만 0ms 필터링">👑 테마 1위 대장주</button>` : ''}
                    <button type="button" class="pro-preset-chip pro-quick-toggle ${proState.screenerOnlyCrossSignal ? 'active' : ''}" id="pro-scr-toggle-cross" title="퀀트 급등초입 ∩ 대가·큰손 보유 교집합 0ms 필터링">⚡ 급등초입·대가 ∩</button>
                    ${proState.activeAutoIndicators.length ? `<span class="pro-inline-tag draw" style="font-size:11px; padding:4px 9px;">⚡ 차트 자동 지표 연동: <b>${esc(proState.activeAutoIndicators.map(x => x.toUpperCase()).join(' · '))}</b></span>` : ''}
                </div>

                <div class="pro-filter-grid">
                    <div class="pro-filter-field">
                        <label>종목명 / ${isUsMkt ? '티커' : '종목코드'} 검색</label>
                        <input type="text" class="pro-input" data-sf="query" aria-label="종목명 또는 코드 검색" value="${esc(f.query)}" placeholder="${isUsMkt ? '예: NVDA, Apple, TSLA' : '예: 삼성, 반도체, 005930'}">
                    </div>
                    <div class="pro-filter-field">
                        <label>${isUsMkt ? '시가총액 ($M, 백만달러)' : '시가총액 (억 원)'}</label>
                        <div class="pro-range-row">
                            <input type="number" class="pro-input" data-sf="minMarcapEok" aria-label="최소 시가총액" value="${esc(f.minMarcapEok)}" placeholder="${isUsMkt ? '최소(예: 1000=$1B)' : '최소(예: 1000)'}">
                            <span>~</span>
                            <input type="number" class="pro-input" data-sf="maxMarcapEok" aria-label="최대 시가총액" value="${esc(f.maxMarcapEok)}" placeholder="최대">
                        </div>
                    </div>
                    <div class="pro-filter-field">
                        <label>당일 등락률 (%)</label>
                        <div class="pro-range-row">
                            <input type="number" step="0.5" class="pro-input" data-sf="minDay1" aria-label="최소 당일 등락률" value="${esc(f.minDay1)}" placeholder="최소">
                            <span>~</span>
                            <input type="number" step="0.5" class="pro-input" data-sf="maxDay1" aria-label="최대 당일 등락률" value="${esc(f.maxDay1)}" placeholder="최대">
                        </div>
                    </div>
                    <div class="pro-filter-field">
                        <label>${isUsMkt ? '1M / 반등 모멘텀 (%)' : '3일 합산 등락률 (%)'}</label>
                        <div class="pro-range-row">
                            <input type="number" step="0.5" class="pro-input" data-sf="minDay3" aria-label="최소 3일 등락률" value="${esc(f.minDay3)}" placeholder="최소">
                            <span>~</span>
                            <input type="number" step="0.5" class="pro-input" data-sf="maxDay3" aria-label="최대 3일 등락률" value="${esc(f.maxDay3)}" placeholder="최대">
                        </div>
                    </div>
                    <div class="pro-filter-field">
                        <label>PER (배, 적자 제외 시 최소 1)</label>
                        <div class="pro-range-row">
                            <input type="number" step="0.5" class="pro-input" data-sf="minPer" aria-label="최소 PER" value="${esc(f.minPer)}" placeholder="최소(예: 1)">
                            <span>~</span>
                            <input type="number" step="0.5" class="pro-input" data-sf="maxPer" aria-label="최대 PER" value="${esc(f.maxPer)}" placeholder="최대(예: 15)">
                        </div>
                    </div>
                    <div class="pro-filter-field">
                        <label>PBR (배)</label>
                        <div class="pro-range-row">
                            <input type="number" step="0.1" class="pro-input" data-sf="minPbr" aria-label="최소 PBR" value="${esc(f.minPbr)}" placeholder="최소(예: 0.2)">
                            <span>~</span>
                            <input type="number" step="0.1" class="pro-input" data-sf="maxPbr" aria-label="최대 PBR" value="${esc(f.maxPbr)}" placeholder="최대(예: 1.0)">
                        </div>
                    </div>
                    <div class="pro-filter-field">
                        <label>52주 고점 대비 낙폭 (% 음수)</label>
                        <div class="pro-range-row">
                            <input type="number" step="1" class="pro-input" data-sf="minOffHigh52" aria-label="최소 52주 고점 대비 낙폭" value="${esc(f.minOffHigh52)}" placeholder="최소(예: -50)">
                            <span>~</span>
                            <input type="number" step="1" class="pro-input" data-sf="maxOffHigh52" aria-label="최대 52주 고점 대비 낙폭" value="${esc(f.maxOffHigh52)}" placeholder="최대(예: -15)">
                        </div>
                    </div>
                    <div class="pro-filter-field">
                        <label>${isUsMkt ? '고점 대비 낙폭지수 (0~100)' : '52주 바닥권 소외지수 (0~100)'}</label>
                        <div class="pro-range-row">
                            <input type="number" step="5" class="pro-input" data-sf="minNeglect52" aria-label="최소 소외지수" value="${esc(f.minNeglect52)}" placeholder="최소">
                            <span>~</span>
                            <input type="number" step="5" class="pro-input" data-sf="maxNeglect52" aria-label="최대 소외지수" value="${esc(f.maxNeglect52)}" placeholder="최대">
                        </div>
                    </div>
                </div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <span id="pro-scr-count-wrap" class="pro-strong-title" style="font-size:13px; font-weight:700;">
                    검색 결과: <strong style="color:#38bdf8;">${fmtNum(filtered.length)}종목</strong> ${filtered.length > 150 ? '<span style="color:#64748b; font-weight:500;">(상위 150종목 표시 · CSV는 최대 500종목)</span>' : ''}
                </span>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div class="pro-view-switcher" id="pro-scr-view-switcher" role="tablist" aria-label="조건검색 결과 보기 전환">
                        <button type="button" role="tab" aria-selected="${proState.screenerViewMode === 'table' ? 'true' : 'false'}" class="pro-preset-chip ${proState.screenerViewMode === 'table' ? 'active' : ''}" data-scr-view="table">📋 표</button>
                        <button type="button" role="tab" aria-selected="${proState.screenerViewMode === 'heatmap' ? 'true' : 'false'}" class="pro-preset-chip ${proState.screenerViewMode === 'heatmap' ? 'active' : ''}" data-scr-view="heatmap">🟦 히트맵</button>
                        <button type="button" role="tab" aria-selected="${proState.screenerViewMode === 'cards' ? 'true' : 'false'}" class="pro-preset-chip ${proState.screenerViewMode === 'cards' ? 'active' : ''}" data-scr-view="cards">📈 미니차트 카드</button>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;" id="pro-scr-batch-bar">
                        <span id="pro-scr-sel-cnt" class="pro-muted" style="font-size:11.5px;">체크박스로 종목 선택(최대 8종) →</span>
                        <button type="button" class="pro-btn sm" id="pro-scr-batch-watch" disabled>⭐ 워치리스트 일괄 추가</button>
                        <button type="button" class="pro-btn sm" id="pro-scr-batch-multichart" title="선택 종목(또는 상위 6종)을 6분할 멀티차트에서 바로 열기">📺 멀티차트</button>
                        <button type="button" class="pro-btn sm primary" id="pro-scr-batch-xray" disabled>🧬 선택 종목 X-Ray 즉시 백테스트</button>
                    </div>
                </div>
            </div>
            <!-- [v200 M1 / v231 P2-12] 조건검색 직전 대비 변화함 (Dark/Light/OLED 테마 대응 클래스화) -->
            <div id="pro-scr-delta-bar" class="pro-scr-delta-bar">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;" id="pro-scr-delta-pills"></div>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span id="pro-scr-delta-meta" class="pro-muted" style="font-size:11px;"></span>
                    <button type="button" class="pro-btn sm" id="pro-scr-save-baseline" title="현재 조건식 검색 결과를 기기 내 비교 기준점으로 저장">📌 기준점 저장</button>
                </div>
            </div>

            <div id="pro-scr-heatmap-wrap" style="display:${proState.screenerViewMode === 'heatmap' ? 'block' : 'none'}; margin-top:10px;"></div>
            <div id="pro-scr-cards-wrap" style="display:${proState.screenerViewMode === 'cards' ? 'grid' : 'none'}; margin-top:10px;" class="pro-scr-cards-grid"></div>

            <div class="pro-table-wrap" id="pro-scr-table-wrap" style="display:${proState.screenerViewMode === 'table' ? 'block' : 'none'};">
                <table class="pro-table pro-screener-table">
                    <thead>
                        <tr>
                            <th style="width:28px; text-align:center;">✓</th>
                            <th>종목명 / ${isUsMkt ? '티커' : '코드'}</th>
                            <th class="right" data-sort="current_price">현재가${sortIcon('current_price')}</th>
                            <th class="right" data-sort="day1">전일비${sortIcon('day1')}</th>
                            <th class="right" data-sort="day3">${isUsMkt ? '1M/반등' : '3일합산'}${sortIcon('day3')}</th>
                            <th class="right" data-sort="marcap">시가총액${sortIcon('marcap')}</th>
                            <th class="right" data-sort="PER">PER${sortIcon('PER')}</th>
                            <th class="right" data-sort="PBR">PBR${sortIcon('PBR')}</th>
                            <th class="right" data-sort="offHigh52">52주고점대비${sortIcon('offHigh52')}</th>
                            <th class="center">원클릭 연동</th>
                        </tr>
                    </thead>
                    <tbody id="pro-scr-tbody">
                        ${buildRowsHtml(filtered)}
                    </tbody>
                </table>
            </div>
        `;

        // 현재 필터 결과를 DOM <input> 파괴 없이 결과 행과 카운트만 즉시 부분 갱신 (한글 IME 조합 완벽 보존)
        let currentFilteredRef = filtered;
        let currentViewListRef = filtered;
        const selectedScrCodes = new Map();
        const updateBatchBar = () => {
            const cnt = selectedScrCodes.size;
            const lbl = container.querySelector('#pro-scr-sel-cnt');
            const bW = container.querySelector('#pro-scr-batch-watch');
            const bX = container.querySelector('#pro-scr-batch-xray');
            if (lbl) lbl.textContent = cnt > 0 ? `${cnt}종목 선택됨:` : '체크박스로 종목 선택(최대 8종) →';
            if (bW) bW.disabled = cnt === 0;
            if (bX) bX.disabled = cnt === 0;
            // [v234 UP-08] 스크리너 체크 선택도 공용 비교 바스켓(2~4종)과 실시간 동기화
            if (typeof syncCompareBasketFromMap === 'function') syncCompareBasketFromMap(selectedScrCodes);
        };
        // [v235 S03] 바스켓 해제 시 스크리너 내부 Map 및 배지 동기 초기화 훅
        proState._clearScreenerSelection = () => {
            selectedScrCodes.clear();
            const lbl = container.querySelector('#pro-scr-sel-cnt');
            const bW = container.querySelector('#pro-scr-batch-watch');
            const bX = container.querySelector('#pro-scr-batch-xray');
            if (lbl) lbl.textContent = '체크박스로 종목 선택(최대 8종) →';
            if (bW) bW.disabled = true;
            if (bX) bX.disabled = true;
        };
        const bWatchBtn = container.querySelector('#pro-scr-batch-watch');
        if (bWatchBtn) {
            bWatchBtn.addEventListener('click', () => {
                let added = 0;
                selectedScrCodes.forEach((st) => { addToWatchlist(st); added++; });
                showProToast(`⭐ 선택한 ${added}종목을 실시간 워치리스트에 일괄 추가했습니다.`);
            });
        }
        const bXrayBtn = container.querySelector('#pro-scr-batch-xray');
        if (bXrayBtn) {
            bXrayBtn.addEventListener('click', () => {
                const picked = Array.from(selectedScrCodes.values()).slice(0, 8);
                if (!picked.length) return;
                const eq = Math.floor(100 / picked.length);
                const holdings = picked.map((s, i) => ({
                    code: String(s.code).toUpperCase(),
                    name: s.name || s.code,
                    weight: i === 0 ? (100 - eq * (picked.length - 1)) : eq
                }));
                try {
                    const prev = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
                    localStorage.setItem('dajavata_xray_state_v1', JSON.stringify({ ...prev, userEdited: true, holdings }));
                    window.dispatchEvent(new CustomEvent('dajavata:xray-updated', { detail: { source: 'screener-batch', count: holdings.length } }));
                } catch (e) {}
                // [v225 P2-16] Promise+poll lazy-load handoff matching [data-wl-avg] (no 120ms cold-load race)
                if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                    Promise.resolve(window.TraderRoom.navigate('trader-analytics')).then(() => {
                        let tries = 0;
                        const waitXray = setInterval(() => {
                            tries++;
                            const xBtn = document.querySelector('#dj-analytics-tabs [data-atab="xray"]');
                            if (xBtn) {
                                clearInterval(waitXray);
                                xBtn.click();
                            } else if (tries >= 25) {
                                clearInterval(waitXray);
                            }
                        }, 80);
                    }).catch(() => {});
                }
            });
        }

        const bindScreenerRows = (listNow) => {
            const tbodyEl = container.querySelector('#pro-scr-tbody');
            if (!tbodyEl) return;
            const smapNow = new Map(listNow.slice(0, 150).map(s => [s.code, s]));
            tbodyEl.querySelectorAll('.pro-scr-chk').forEach(chk => {
                const cd = chk.getAttribute('data-chk-code');
                chk.checked = selectedScrCodes.has(cd);
                chk.addEventListener('click', (e) => e.stopPropagation());
                chk.addEventListener('change', () => {
                    const st = smapNow.get(cd);
                    if (chk.checked) {
                        if (selectedScrCodes.size >= 8) {
                            chk.checked = false;
                            showProToast('X-Ray 바스켓은 최대 8종목까지 선택할 수 있습니다.');
                            return;
                        }
                        if (st) selectedScrCodes.set(cd, st);
                    } else {
                        selectedScrCodes.delete(cd);
                    }
                    updateBatchBar();
                });
            });
            tbodyEl.querySelectorAll('tr[data-scr-code]').forEach(tr => {
                tr.addEventListener('click', (e) => {
                    if (e.target.closest('.pro-scr-chk')) return;
                    const code = tr.getAttribute('data-scr-code');
                    const st = smapNow.get(code);
                    if (!st) return;
                    const actBtn = e.target.closest('[data-scr-act]');
                    if (actBtn) {
                        e.stopPropagation();
                        const act = actBtn.getAttribute('data-scr-act');
                        if (act === 'chart') {
                            const autoInds = proState.activeAutoIndicators.length
                                ? [...proState.activeAutoIndicators]
                                : (String(proState.activePresetName || '').includes('AVWAP') ? ['avwap'] : []);
                            openStockInScanner(st.code, st.name, autoInds.length ? { autoIndicators: autoInds } : {});
                        }
                        else if (act === 'watch') {
                            addToWatchlist(st);
                            showProToast(`🔔 [${st.name}] 실시간 워치리스트에 추가되었습니다.`);
                        }
                        return;
                    }
                    openStockBriefingOrScanner(st);
                });
            });
        };

        const renderScreenerAltViews = (list) => {
            const mode = proState.screenerViewMode || 'table';
            const hmWrap = container.querySelector('#pro-scr-heatmap-wrap');
            const cdWrap = container.querySelector('#pro-scr-cards-wrap');
            const tbWrap = container.querySelector('#pro-scr-table-wrap');
            if (tbWrap) tbWrap.style.display = mode === 'table' ? 'block' : 'none';
            if (hmWrap) hmWrap.style.display = mode === 'heatmap' ? 'block' : 'none';
            if (cdWrap) cdWrap.style.display = mode === 'cards' ? 'grid' : 'none';

            if (mode === 'heatmap' && hmWrap) {
                const items = (list || []).slice(0, 72).map(s => {
                    const mc = Math.max(1, Number(s.marcap) || 1);
                    return {
                        code: String(s.code || '').toUpperCase(),
                        name: s.name || s.code,
                        shortName: isUsMkt ? String(s.code || '').toUpperCase() : String(s.name || s.code).slice(0, 10),
                        market: isUsMkt ? 'US' : 'KR',
                        weight: Math.pow(mc, 0.58),
                        pct: Number.isFinite(Number(s.day1)) ? Number(s.day1) : 0,
                        sub: isUsMkt ? fmtScrPx(s.current_price, s) : `${fmtNum(s.current_price)}원`,
                        meta: `PER ${s.PER > 0 ? Number(s.PER).toFixed(1) : '-'} · PBR ${s.PBR > 0 ? Number(s.PBR).toFixed(2) : '-'}`
                    };
                });
                hmWrap.innerHTML = (window.DajavataTreemap && typeof window.DajavataTreemap.renderHtml === 'function')
                    ? window.DajavataTreemap.renderHtml(items, {
                        height: 480,
                        maxScale: 6,
                        emptyMsg: '조건에 맞는 종목이 없습니다.'
                    })
                    : '<div class="pro-muted" style="padding:20px;text-align:center;">히트맵 엔진 로딩 중...</div>';
                hmWrap.querySelectorAll('[data-tvtm-code]').forEach(tile => {
                    tile.addEventListener('click', () => {
                        const code = tile.getAttribute('data-tvtm-code');
                        const name = tile.getAttribute('data-tvtm-name') || code;
                        const autoInds = proState.activeAutoIndicators.length ? [...proState.activeAutoIndicators] : [];
                        openStockInScanner(code, name, autoInds.length ? { autoIndicators: autoInds } : {});
                    });
                });
            }

            if (mode === 'cards' && cdWrap) {
                const slice = (list || []).slice(0, 48);
                if (!slice.length) {
                    cdWrap.innerHTML = '<div class="pro-muted" style="grid-column:1/-1;text-align:center;padding:28px;">조건에 맞는 종목이 없습니다.</div>';
                } else {
                    cdWrap.innerHTML = slice.map(s => {
                        const d1 = Number(s.day1) || 0;
                        const d3 = Number(s.day3) || 0;
                        const rawOff = (s._offHigh52 != null && Number.isFinite(Number(s._offHigh52)))
                            ? Number(s._offHigh52)
                            : ((s.offHigh52 != null && Number.isFinite(Number(s.offHigh52))) ? Number(s.offHigh52) : calcOffHigh52(s));
                        const off52 = (rawOff != null && Number.isFinite(rawOff)) ? rawOff : null;
                        // [v239 F03] Honest auto-scaled 3-day compound trajectory (zero ceiling clip, zero 0% upward bias, zero sign inversion)
                        const pos52 = off52 == null ? 50 : Math.max(4, Math.min(98, 100 + off52 * 1.45));
                        const p0 = 100;
                        const p2 = Math.max(0.01, 100 * (1 + d3 / 100));
                        const denom1 = 1 + d1 / 100;
                        const p1 = denom1 > 0.05 ? Math.max(0.01, p2 / denom1) : p0;
                        const sPts = [p0, p1, p2];
                        const sMin = Math.min(...sPts);
                        const sMax = Math.max(...sPts);
                        const sSpan = sMax - sMin;
                        const toScrY = (v) => (sSpan > 1e-9 ? (5 + (1 - (v - sMin) / sSpan) * 28) : 19);
                        const y0 = toScrY(p0);
                        const y1 = toScrY(p1);
                        const y2 = toScrY(p2);
                        const strokeCol = d3 > 0.005
                            ? 'var(--tvp-buy, #ef4444)'
                            : (d3 < -0.005 ? 'var(--tvp-sell, #3b82f6)' : '#94a3b8');
                        const d1Cls = d1 > 0 ? 'pro-pos' : (d1 < 0 ? 'pro-neg' : 'pro-muted');
                        const pxTxt = isUsMkt ? fmtScrPx(s.current_price, s) : `${fmtNum(s.current_price)}원`;
                        let cardScoreBadge = '';
                        if (proState.screenerShowScore && window.DajavataScorecard && typeof window.DajavataScorecard.compute === 'function') {
                            try {
                                const sc = window.DajavataScorecard.compute(s, {});
                                if (sc && Number.isFinite(sc.total)) {
                                    cardScoreBadge = `<span class="pro-inline-tag draw" style="margin-left:4px;font-size:10px;">🏆 ${sc.total}점(${esc(sc.grade)})</span>`;
                                }
                            } catch (e) {}
                        }
                        return `
                            <div class="pro-scr-card" data-scr-card-code="${esc(s.code)}" data-scr-card-name="${esc(s.name)}">
                                <div class="pro-scr-card-top">
                                    <div>
                                        <div class="pro-scr-card-name">${esc(s.name)}${cardScoreBadge}</div>
                                        <div class="pro-scr-card-code">${esc(s.code)}</div>
                                    </div>
                                    <div style="text-align:right;">
                                        <div class="pro-scr-card-px">${esc(pxTxt)}</div>
                                        <div class="pro-scr-card-chg ${d1Cls}">${d1 > 0 ? '+' : ''}${d1.toFixed(2)}%</div>
                                    </div>
                                </div>
                                <svg class="pro-scr-spark" viewBox="0 0 120 38" preserveAspectRatio="none" aria-hidden="true" data-scr-spark="3d">
                                    <line x1="4" y1="${y0.toFixed(1)}" x2="116" y2="${y0.toFixed(1)}" stroke="rgba(148,163,184,0.32)" stroke-width="1" stroke-dasharray="2.5 2.5" />
                                    <polyline fill="none" stroke="${strokeCol}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
                                        points="4,${y0.toFixed(1)} 60,${y1.toFixed(1)} 116,${y2.toFixed(1)}" />
                                    <circle cx="116" cy="${y2.toFixed(1)}" r="2.8" fill="${strokeCol}" />
                                </svg>
                                <div class="pro-scr-52w-bar" title="52주 고점 대비 ${off52 != null ? off52.toFixed(1) + '%' : '-'}">
                                    <div class="pro-scr-52w-fill" style="width:${pos52.toFixed(0)}%;"></div>
                                </div>
                                <div class="pro-scr-card-meta">
                                    <span>${isUsMkt ? '1M' : '3일'} <b>${d3 > 0 ? '+' : ''}${d3.toFixed(1)}%</b></span>
                                    <span>PER <b>${s.PER > 0 ? Number(s.PER).toFixed(1) : '-'}</b></span>
                                    <span>PBR <b>${s.PBR > 0 ? Number(s.PBR).toFixed(2) : '-'}</b></span>
                                </div>
                                <div class="pro-scr-card-acts">
                                    <button type="button" class="pro-btn sm primary" data-scr-card-act="chart">📈 AI 차트</button>
                                    <button type="button" class="pro-btn sm" data-scr-card-act="watch">⭐ 관심</button>
                                </div>
                            </div>
                        `;
                    }).join('');
                    cdWrap.querySelectorAll('.pro-scr-card').forEach(card => {
                        const code = card.getAttribute('data-scr-card-code');
                        const name = card.getAttribute('data-scr-card-name') || code;
                        const stObj = slice.find(x => String(x.code) === String(code)) || { code, name };
                        card.addEventListener('click', (e) => {
                            const actBtn = e.target.closest('[data-scr-card-act]');
                            if (actBtn) {
                                e.stopPropagation();
                                const act = actBtn.getAttribute('data-scr-card-act');
                                if (act === 'watch') {
                                    addToWatchlist(stObj);
                                    showProToast(`🔔 [${name}] 실시간 워치리스트에 추가되었습니다.`);
                                    return;
                                }
                            }
                            const autoInds = proState.activeAutoIndicators.length ? [...proState.activeAutoIndicators] : [];
                            openStockInScanner(code, name, autoInds.length ? { autoIndicators: autoInds } : {});
                        });
                    });
                }
            }
        };

        // [v200 M1] 조건검색 직전 대비 변화함 (신규 진입 · 유지 · 이탈, 100% Local-First)
        const DELTA_LS_KEY = 'dajavata_scr_delta_v1';
        let deltaMode = 'all'; // 'all' | 'new' | 'kept' | 'left'
        const getScrFilterSig = () => {
            const sf = proState.screenerFilters || {};
            const norm = Object.keys(sf).sort().map(k => `${k}=${String(sf[k] || '').trim()}`).join('&');
            return `${proState.screenerMarket}|${proState.screenerOnlyDrawn ? '1' : '0'}|${proState.screenerOnlyWatch ? '1' : '0'}|${proState.screenerOnlyThemeLeader ? '1' : '0'}|${proState.screenerOnlyCrossSignal ? '1' : '0'}|${norm}`;
        };
        const loadDeltaStore = () => {
            try {
                const parsed = JSON.parse(localStorage.getItem(DELTA_LS_KEY) || '{}');
                return (parsed && typeof parsed === 'object') ? parsed : {};
            } catch (e) { return {}; }
        };
        const saveDeltaBaseline = (list) => {
            const store = loadDeltaStore();
            const sig = getScrFilterSig();
            const codes = list.slice(0, 500).map(s => String(s.code || '').trim().toUpperCase()).filter(Boolean);
            store[sig] = { codes, savedAt: new Date().toISOString() };
            // Cap stored signatures at 25 most recent
            const keys = Object.keys(store);
            if (keys.length > 25) {
                keys.sort((a, b) => String((store[a] && store[a].savedAt) || '').localeCompare(String((store[b] && store[b].savedAt) || '')));
                keys.slice(0, keys.length - 25).forEach(k => { delete store[k]; });
            }
            try { localStorage.setItem(DELTA_LS_KEY, JSON.stringify(store)); } catch (e) {}
            return store[sig];
        };
        const stockByCodeMap = new Map(stocks.map(s => [String(s.code || '').trim().toUpperCase(), s]));

        const computeDeltaLists = (list) => {
            const store = loadDeltaStore();
            const sig = getScrFilterSig();
            const prev = store[sig];
            if (!prev || !Array.isArray(prev.codes)) {
                return { hasPrev: false, savedAt: '', newItems: [], keptItems: list, leftItems: [] };
            }
            const prevSet = new Set(prev.codes);
            const curSet = new Set(list.map(s => String(s.code || '').trim().toUpperCase()));
            const newItems = list.filter(s => !prevSet.has(String(s.code || '').trim().toUpperCase()));
            const keptItems = list.filter(s => prevSet.has(String(s.code || '').trim().toUpperCase()));
            const leftItems = prev.codes.filter(c => !curSet.has(c)).map(c => {
                const raw = stockByCodeMap.get(c);
                if (!raw) return null;
                const live = (typeof resolveLivePriceChg === 'function') ? resolveLivePriceChg(raw.code, raw.current_price, raw.day1) : null;
                const merged = live ? { ...raw, current_price: live.price, day1: live.chg } : { ...raw };
                merged._offHigh52 = calcOffHigh52(merged);
                const mcRaw = Number(merged.marcap || 0);
                merged._mcEok = isUsMkt ? mcRaw : (mcRaw >= 1e8 ? mcRaw / 1e8 : mcRaw);
                return merged;
            }).filter(Boolean);
            return { hasPrev: true, savedAt: prev.savedAt || '', newItems, keptItems, leftItems };
        };

        const renderDeltaBarAndList = (baseList) => {
            const dInfo = computeDeltaLists(baseList);
            if (!dInfo.hasPrev && deltaMode !== 'all') deltaMode = 'all';
            const pillsEl = container.querySelector('#pro-scr-delta-pills');
            const metaEl = container.querySelector('#pro-scr-delta-meta');
            if (pillsEl) {
                if (!dInfo.hasPrev) {
                    pillsEl.innerHTML = `<span class="pro-wl-empty-muted" style="font-size:11.5px;">📊 변화함: 우측 <b>[📌 기준점 저장]</b>을 누르면 다음 방문 시 <b>신규 진입·이탈 종목</b>을 자동 비교합니다.</span>`;
                } else {
                    pillsEl.innerHTML = `
                        <button type="button" class="pro-preset-chip ${deltaMode === 'all' ? 'active' : ''}" data-scr-delta="all">전체 (${baseList.length})</button>
                        <button type="button" class="pro-preset-chip ${deltaMode === 'new' ? 'active' : ''}" data-scr-delta="new" style="border-color:rgba(16,185,129,0.45);">🆕 신규 진입 (+${dInfo.newItems.length})</button>
                        <button type="button" class="pro-preset-chip ${deltaMode === 'kept' ? 'active' : ''}" data-scr-delta="kept">✓ 유지 (${dInfo.keptItems.length})</button>
                        <button type="button" class="pro-preset-chip ${deltaMode === 'left' ? 'active' : ''}" data-scr-delta="left" style="border-color:rgba(244,63,94,0.45);">↩ 이탈 (-${dInfo.leftItems.length})</button>
                    `;
                    pillsEl.querySelectorAll('[data-scr-delta]').forEach(btn => {
                        btn.addEventListener('click', () => {
                            deltaMode = btn.getAttribute('data-scr-delta') || 'all';
                            renderDeltaBarAndList(currentFilteredRef);
                        });
                    });
                }
            }
            if (metaEl) {
                metaEl.textContent = dInfo.hasPrev && dInfo.savedAt ? `기준점: ${dInfo.savedAt.slice(0, 16).replace('T', ' ')}` : '';
            }
            const viewList = deltaMode === 'new' ? dInfo.newItems : (deltaMode === 'kept' ? dInfo.keptItems : (deltaMode === 'left' ? dInfo.leftItems : baseList));
            currentViewListRef = viewList;
            const tbodyEl = container.querySelector('#pro-scr-tbody');
            if (tbodyEl) {
                tbodyEl.innerHTML = buildRowsHtml(viewList);
                bindScreenerRows(viewList);
            }
            renderScreenerAltViews(viewList);
            return viewList;
        };

        const saveBaseBtn = container.querySelector('#pro-scr-save-baseline');
        if (saveBaseBtn) {
            saveBaseBtn.addEventListener('click', () => {
                saveDeltaBaseline(currentFilteredRef);
                deltaMode = 'all';
                renderDeltaBarAndList(currentFilteredRef);
                showProToast(`📌 현재 조건식 결과 ${currentFilteredRef.length}종목을 변화함 기준점으로 저장했습니다.`);
            });
        }

        const bMcBtn = container.querySelector('#pro-scr-batch-multichart');
        if (bMcBtn) {
            bMcBtn.addEventListener('click', () => {
                // [v223 Wave 4-3 / v231 P2-12] Preserve exact current screener sort order & show honest toast on empty delta subset
                if (deltaMode !== 'all' && selectedScrCodes.size === 0 && (!Array.isArray(currentViewListRef) || currentViewListRef.length === 0)) {
                    showProToast('현재 선택한 변화함 하위 목록에 표시할 종목이 없습니다.');
                    return;
                }
                const srcList = (Array.isArray(currentViewListRef) && currentViewListRef.length) ? currentViewListRef : currentFilteredRef;
                const picked = selectedScrCodes.size > 0
                    ? srcList.filter(s => selectedScrCodes.has(s.code)).slice(0, 6)
                    : srcList.slice(0, 6);
                const finalPicked = picked.length
                    ? picked
                    : Array.from(selectedScrCodes.entries()).slice(0, 6).map(([cdKey, stVal]) => {
                        if (stVal && typeof stVal === 'object' && stVal.code) return stVal;
                        const cdUp = String(cdKey || '').trim().toUpperCase();
                        const hit = (Array.isArray(stocks) ? stocks : []).find(x => String(x && x.code || '').toUpperCase() === cdUp);
                        return hit || { code: cdUp, name: cdUp };
                    });
                if (!finalPicked.length) return;
                const mcLayout = finalPicked.length === 3 ? 3 : (finalPicked.length <= 4 ? 4 : (finalPicked.length === 5 ? 5 : 6));
                const openPayload = {
                    customTickers: finalPicked.map(s => ({ code: String(s.code).toUpperCase(), name: s.name || s.code })),
                    layout: mcLayout
                };
                const li = document.querySelector('#scanner-menu-list li[data-action="chart-scanner"]');
                if (li) li.click();
                const mcNavSeq = Number(window._dajavataNavSeq || 0);
                const launch = () => {
                    let tries = 0;
                    const waitMc = setInterval(() => {
                        tries++;
                        const scEl = document.getElementById('chart-scanner-container');
                        const scVis = !!(scEl && getComputedStyle(scEl).display !== 'none');
                        if (Number(window._dajavataNavSeq || 0) !== mcNavSeq || (tries > 2 && !scVis)) {
                            clearInterval(waitMc);
                            return;
                        }
                        if (scVis && window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function') {
                            clearInterval(waitMc);
                            window.ChartMultiChart.open(openPayload);
                        } else if (tries >= 35) {
                            clearInterval(waitMc);
                        }
                    }, 220);
                };
                if (typeof window.ensureChartScannerLoaded === 'function') {
                    window.ensureChartScannerLoaded().then(launch).catch(launch);
                } else {
                    launch();
                }
            });
        }

        const patchScreenerResultsInPlace = () => {
            const nextFiltered = filterScreenerStocks(stocks, proState.screenerMarket);
            currentFilteredRef = nextFiltered;
            const cntEl = container.querySelector('#pro-scr-count-wrap');
            if (cntEl) {
                cntEl.innerHTML = `검색 결과: <strong style="color:#38bdf8;">${fmtNum(nextFiltered.length)}종목</strong> ${nextFiltered.length > 150 ? '<span style="color:#64748b; font-weight:500;">(상위 150종목 표시 · CSV는 최대 500종목)</span>' : ''}`;
            }
            renderDeltaBarAndList(nextFiltered);
        };

        renderDeltaBarAndList(filtered);

        // 3-뷰 스위처 (표 <-> 히트맵 <-> 미니차트 카드) — [v203 P1-13] 활성 변화함 서브셋 유지
        container.querySelectorAll('[data-scr-view]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextV = btn.getAttribute('data-scr-view') || 'table';
                if (proState.screenerViewMode === nextV) return;
                proState.screenerViewMode = nextV;
                container.querySelectorAll('[data-scr-view]').forEach(b => {
                    const isAct = b.getAttribute('data-scr-view') === nextV;
                    b.classList.toggle('active', isAct);
                    b.setAttribute('aria-selected', isAct ? 'true' : 'false');
                });
                renderDeltaBarAndList(currentFilteredRef);
            });
        });

        // KR / US 시장 전환 토글 (억원 <-> $M 단위 충돌 방지를 위해 시총 필터 자동 초기화)
        container.querySelectorAll('[data-scr-mkt]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextMkt = btn.getAttribute('data-scr-mkt') === 'US' ? 'US' : 'KR';
                if (nextMkt === proState.screenerMarket) return;
                proState.screenerMarket = nextMkt;
                proState.screenerFilters.minMarcapEok = '';
                proState.screenerFilters.maxMarcapEok = '';
                proState.activePresetName = '';
                renderCustomScreenerView(container);
            });
        });

        // 작도 종목만 / 워치리스트만 빠른 토글
        const tglDrawn = container.querySelector('#pro-scr-toggle-drawn');
        if (tglDrawn) {
            tglDrawn.addEventListener('click', () => {
                proState.screenerOnlyDrawn = !proState.screenerOnlyDrawn;
                renderCustomScreenerView(container);
            });
        }
        const tglWatch = container.querySelector('#pro-scr-toggle-watch');
        if (tglWatch) {
            tglWatch.addEventListener('click', () => {
                proState.screenerOnlyWatch = !proState.screenerOnlyWatch;
                renderCustomScreenerView(container);
            });
        }
        const tglLeader = container.querySelector('#pro-scr-toggle-leader');
        if (tglLeader) {
            tglLeader.addEventListener('click', () => {
                proState.screenerOnlyThemeLeader = !proState.screenerOnlyThemeLeader;
                renderCustomScreenerView(container);
            });
        }
        const tglCross = container.querySelector('#pro-scr-toggle-cross');
        if (tglCross) {
            tglCross.addEventListener('click', () => {
                proState.screenerOnlyCrossSignal = !proState.screenerOnlyCrossSignal;
                renderCustomScreenerView(container);
            });
        }

        // Bind filter inputs with IME-safe partial DOM update (입력창 파괴 없음; activeAutoIndicators 보존!)
        let debTimer = null;
        container.querySelectorAll('[data-sf]').forEach(inp => {
            let composing = false;
            inp.addEventListener('compositionstart', () => { composing = true; });
            inp.addEventListener('compositionend', () => {
                composing = false;
                proState.screenerFilters[inp.getAttribute('data-sf')] = inp.value;
                proState.activePresetName = '';
                clearTimeout(debTimer);
                debTimer = setTimeout(patchScreenerResultsInPlace, 90);
            });
            inp.addEventListener('input', (e) => {
                proState.screenerFilters[inp.getAttribute('data-sf')] = inp.value;
                proState.activePresetName = '';
                if (composing || e.isComposing) return;
                clearTimeout(debTimer);
                debTimer = setTimeout(patchScreenerResultsInPlace, 120);
            });
        });

        // Builtin presets (autoIndicators 유지!)
        container.querySelectorAll('[data-builtin-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                const p = BUILTIN_PRESETS[Number(btn.getAttribute('data-builtin-preset'))];
                if (!p) return;
                Object.keys(proState.screenerFilters).forEach(k => { proState.screenerFilters[k] = ''; });
                const fSet = (proState.screenerMarket === 'US' && p.usFilters) ? p.usFilters : p.filters;
                Object.assign(proState.screenerFilters, fSet);
                proState.activePresetName = p.name;
                proState.activeAutoIndicators = Array.isArray(p.autoIndicators) ? [...p.autoIndicators] : [];
                renderCustomScreenerView(container);
            });
        });

        // User saved presets
        container.querySelectorAll('[data-user-preset]').forEach(chip => {
            chip.addEventListener('click', (e) => {
                const delEl = e.target.closest('[data-del-preset]');
                const idx = Number(chip.getAttribute('data-user-preset'));
                if (delEl) {
                    const list = loadSavedPresets();
                    list.splice(idx, 1);
                    saveUserPresets(list);
                    renderCustomScreenerView(container);
                    return;
                }
                const p = loadSavedPresets()[idx];
                if (!p) return;
                if (p.market === 'KR' || p.market === 'US') {
                    proState.screenerMarket = p.market;
                }
                Object.keys(proState.screenerFilters).forEach(k => { proState.screenerFilters[k] = ''; });
                Object.assign(proState.screenerFilters, p.filters || {});
                proState.activePresetName = p.name;
                proState.activeAutoIndicators = Array.isArray(p.autoIndicators) ? [...p.autoIndicators] : [];
                renderCustomScreenerView(container);
            });
        });

        // Save preset (현재 KR/US 시장 구분 함께 영속 저장)
        container.querySelector('#pro-scr-save-preset').addEventListener('click', () => {
            const name = prompt('저장할 나만의 조건검색식 이름을 입력하세요:', proState.activePresetName || '내 전략 조건식');
            if (!name || !name.trim()) return;
            const list = loadSavedPresets();
            list.push({
                name: name.trim().slice(0, 30),
                market: proState.screenerMarket,
                filters: { ...proState.screenerFilters },
                autoIndicators: [...proState.activeAutoIndicators]
            });
            saveUserPresets(list);
            proState.activePresetName = name.trim().slice(0, 30);
            showProToast(`⭐ 조건식 [${proState.activePresetName}]이 저장되었습니다.`);
            renderCustomScreenerView(container);
        });

        const scrScoreBtn = container.querySelector('#pro-scr-toggle-score');
        if (scrScoreBtn) {
            scrScoreBtn.addEventListener('click', () => {
                proState.screenerShowScore = !proState.screenerShowScore;
                scrScoreBtn.classList.toggle('active', proState.screenerShowScore);
                renderDeltaBarAndList(currentFilteredRef);
            });
        }
        const shareUrlBtn = container.querySelector('#pro-scr-share-url');
        if (shareUrlBtn) {
            shareUrlBtn.addEventListener('click', () => {
                const sp = new URLSearchParams();
                sp.set('view', 'screener');
                if (proState.screenerMarket === 'US') sp.set('scr_mkt', 'US');
                Object.entries(proState.screenerFilters).forEach(([k, v]) => {
                    if (v !== '' && v !== null && v !== undefined) sp.set('scr_' + k, String(v));
                });
                const fullUrl = `${window.location.origin}/?${sp.toString()}`;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(fullUrl).then(() => showProToast('🔗 조건검색식 공유 URL을 클립보드에 복사했습니다.')).catch(() => showProToast('🔗 공유 URL: ' + fullUrl));
                } else {
                    showProToast('🔗 공유 URL: ' + fullUrl);
                }
            });
        }
        const top3XrBtn = container.querySelector('#pro-scr-top3-xray');
        if (top3XrBtn) {
            top3XrBtn.addEventListener('click', () => {
                const top3 = (Array.isArray(currentViewListRef) ? currentViewListRef : []).slice(0, 3);
                if (!top3.length) {
                    showProToast('X-Ray로 보낼 검색 결과가 없습니다.');
                    return;
                }
                const w = Number((100 / top3.length).toFixed(1));
                const holdings = top3.map((s, idx) => ({
                    code: String(s.code || '').toUpperCase(),
                    name: s.name || s.code,
                    weight: idx === top3.length - 1 ? Number((100 - w * (top3.length - 1)).toFixed(1)) : w
                }));
                if (window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                    window.DajavataSuite.openXrayWithHoldings(holdings, `스크리너 TOP${top3.length} (${proState.screenerMarket})`);
                }
            });
        }
        container.querySelector('#pro-scr-csv').addEventListener('click', () => exportScreenerCsv(currentViewListRef));
        container.querySelector('#pro-scr-reset').addEventListener('click', () => {
            Object.keys(proState.screenerFilters).forEach(k => { proState.screenerFilters[k] = ''; });
            proState.activePresetName = '';
            proState.activeAutoIndicators = [];
            proState.screenerOnlyDrawn = false;
            proState.screenerOnlyWatch = false;
            renderCustomScreenerView(container);
        });

        // Sort headers
        container.querySelectorAll('th[data-sort]').forEach(th => {
            th.addEventListener('click', () => {
                const col = th.getAttribute('data-sort');
                if (proState.screenerSort.col === col) {
                    proState.screenerSort.dir = proState.screenerSort.dir === 'desc' ? 'asc' : 'desc';
                } else {
                    proState.screenerSort = { col, dir: 'desc' };
                }
                renderCustomScreenerView(container);
            });
        });

        // [v216 PR1] Removed duplicate bindScreenerRows(filtered) — renderDeltaBarAndList() already binds active rows
    }

    // =========================================================================
    // 3. REAL-TIME WATCHLIST, PRICE ALERT & LIVE UNREALIZED P&L BOARD
    // =========================================================================
    function loadWatchlist() {
        try {
            const raw = localStorage.getItem(WATCHLIST_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
        } catch (e) {
            return [];
        }
    }

    function loadWlSections() {
        try {
            const raw = JSON.parse(localStorage.getItem(WL_SECTIONS_KEY) || '{}');
            return {
                sections: Array.isArray(raw.sections) ? raw.sections.filter(Boolean) : [],
                map: (raw.map && typeof raw.map === 'object') ? raw.map : {},
                collapsed: (raw.collapsed && typeof raw.collapsed === 'object') ? raw.collapsed : {}
            };
        } catch (e) {
            return { sections: [], map: {}, collapsed: {} };
        }
    }
    function saveWlSections(secObj) {
        try { localStorage.setItem(WL_SECTIONS_KEY, JSON.stringify(secObj)); } catch (e) {}
        try { window.dispatchEvent(new CustomEvent('dajavata:watchlist-changed')); } catch (e) {}
    }

    function saveWatchlist(list) {
        try {
            localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
            window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { source: 'dajavata-pro', count: Array.isArray(list) ? list.length : 0 } }));
            return true;
        } catch (e) {
            if (typeof window.showToast === 'function') {
                window.showToast('⚠️ 브라우저 저장소 용량이 부족해 워치리스트 저장에 실패했습니다. 불필요한 데이터를 정리해 주세요.');
            }
            return false;
        }
    }

    const ALERT_LOG_KEY = 'dajavata_pro_alert_log_v1';
    function loadAlertStates() {
        try {
            const raw = localStorage.getItem(ALERT_LOG_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            if (parsed && parsed._date === getProKstTodayIso()) return parsed;
        } catch (e) {}
        return { _date: getProKstTodayIso() };
    }
    function saveAlertStates(st) {
        try {
            st._date = getProKstTodayIso();
            localStorage.setItem(ALERT_LOG_KEY, JSON.stringify(st));
        } catch (e) {}
    }

    function addToWatchlist(stockObj, opts = {}) {
        if (!stockObj) return;
        const code = String(stockObj.code || '').trim().toUpperCase();
        if (!code) return;
        const list = loadWatchlist();
        const existing = list.find(x => x.code === code);
        const curPx = Number(stockObj.current_price || stockObj.price || 0);
        const hasVal = (v) => v !== undefined && v !== null && String(v).trim() !== '';
        // B-04: opts 우선, 누락 시 stockObj의 선택 필드도 안전하게 fallback 지원
        const pickOpt = (k) => (opts && hasVal(opts[k])) ? opts[k] : (hasVal(stockObj[k]) ? stockObj[k] : '');
        const avgV = pickOpt('avgPrice');
        const qtyV = pickOpt('qty');
        const tpV = pickOpt('targetPrice');
        const slV = pickOpt('stopPrice');
        const memoV = pickOpt('memo');
        const dirRaw = pickOpt('direction');
        const dirNorm = String(dirRaw || '').trim().toLowerCase() === 'short' ? 'Short' : (String(dirRaw || '').trim().toLowerCase() === 'long' ? 'Long' : '');

        if (existing) {
            // 기존 감시 종목 재등록 시 빈 입력란은 기존 평단·수량·목표·손절·메모 보존
            if (hasVal(avgV) && Number(avgV) > 0) existing.avgPrice = Number(avgV);
            if (hasVal(qtyV) && Number(qtyV) > 0) existing.qty = Number(qtyV);
            if (hasVal(tpV) && Number(tpV) > 0) existing.targetPrice = Number(tpV);
            if (hasVal(slV) && Number(slV) > 0) existing.stopPrice = Number(slV);
            if (hasVal(memoV)) existing.memo = String(memoV).trim();
            if (dirNorm) existing.direction = dirNorm;
            if (curPx > 0) existing.lastPrice = curPx;
        } else {
            const isCr = String(code || '').trim().toUpperCase().startsWith('KRW-');
            const isUs = !isCr && isUsStockSafe(stockObj);
            const roundPx = (v) => roundAssetPrice(v, isUs, isCr);
            const inferredDir = (!dirNorm && isUs && Number(slV) > 0 && Number(avgV) > 0 && Number(slV) > Number(avgV)) ? 'Short' : 'Long';
            const finalDir = dirNorm || inferredDir;
            const isShort = finalDir === 'Short';
            list.unshift({
                id: 'wl_' + Date.now(),
                code,
                name: stockObj.name || code,
                direction: finalDir,
                avgPrice: Number(avgV || 0),
                qty: Number(qtyV || 0),
                targetPrice: Number(tpV || (curPx > 0 ? roundPx(curPx * (isShort ? 0.9 : 1.1)) : 0)),
                stopPrice: Number(slV || (curPx > 0 ? roundPx(curPx * (isShort ? 1.05 : 0.95)) : 0)),
                memo: String(memoV || ''),
                lastPrice: curPx,
                lastDay1: Number(stockObj.day1 || stockObj.chg || 0),
                addedAt: getProKstTodayIso()
            });
        }
        saveWatchlist(list);
        startWatchlistPolling();
    }

    async function refreshWatchlistLivePrices(notifyAlerts = true) {
        if (proState._wlInFlight) return;
        const snapshot = loadWatchlist();
        if (snapshot.length === 0) return;

        const krCodes = snapshot.filter(x => isKrStockCode(x.code)).map(x => x.code);
        const usCodes = snapshot.filter(x => isUsStockCode(x.code)).map(x => x.code);
        const cryptoCodes = snapshot.filter(x => String(x.code || '').toUpperCase().startsWith('KRW-')).map(x => String(x.code).toUpperCase());
        if (krCodes.length === 0 && usCodes.length === 0 && cryptoCodes.length === 0) return;

        proState._wlInFlight = true;
        const fetchWith28s = (url) => {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const tm = ctrl ? setTimeout(() => ctrl.abort(), 28000) : null;
            return fetch(url, { cache: 'no-cache', signal: ctrl ? ctrl.signal : undefined })
                .finally(() => { if (tm) clearTimeout(tm); });
        };

        try {
            const rmap = {};
            const reqs = [];
            if (krCodes.length > 0) {
                reqs.push(
                    fetchWith28s(`${API_BASE}/api/stocks/realtime?codes=${encodeURIComponent(krCodes.join(','))}`)
                        .then(r => r.ok ? r.json() : null)
                        .then(d => { if (d && d.realtime) Object.assign(rmap, d.realtime); })
                        .catch(() => {})
                );
            }
            if (usCodes.length > 0) {
                reqs.push(
                    fetchWith28s(`${API_BASE}/api/stocks/realtime-us?codes=${encodeURIComponent(usCodes.join(','))}`)
                        .then(r => r.ok ? r.json() : null)
                        .then(d => { if (d && d.realtime) Object.assign(rmap, d.realtime); })
                        .catch(() => {})
                );
            }
            if (cryptoCodes.length > 0) {
                reqs.push(
                    fetchWith28s(`${API_BASE}/api/crypto/desk`)
                        .then(r => r.ok ? r.json() : null)
                        .then(d => {
                            // [v241 V08 / E01] Skip stale disk fallback and never overwrite fresh (<30s) Upbit WS ticks
                            if (!d || (d.section_stale && d.section_stale.kimp)) return;
                            const rows = Array.isArray(d.kimp_rows) ? d.kimp_rows : [];
                            const nowMs = Date.now();
                            rows.forEach(r => {
                                if (!r || !r.symbol || !(Number(r.upbit_krw) > 0)) return;
                                const kc = `KRW-${String(r.symbol).toUpperCase()}`;
                                if (!cryptoCodes.includes(kc)) return;
                                const busQ = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
                                    ? window.DajavataLiveQuotes.getStockQuote(kc)
                                    : null;
                                if (busQ && busQ.source === 'upbit-ws' && (nowMs - Number(busQ.ts || 0)) < 30000) return;
                                rmap[kc] = {
                                    current_price: Number(r.upbit_krw),
                                    price: Number(r.upbit_krw),
                                    day1: Number(r.chg_24h),
                                    name: `${r.name_ko || r.symbol} (${r.symbol})`
                                };
                            });
                        })
                        .catch(() => {})
                );
            }
            await Promise.all(reqs);

            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function' && Object.keys(rmap).length > 0) {
                const mktTag = (krCodes.length > 0 && usCodes.length > 0) ? 'MIXED' : (usCodes.length > 0 ? 'US' : 'KR');
                window.DajavataLiveQuotes.upsertQuotes(rmap, { source: 'watchlist', market: mktTag });
            }

            // await 완료 후 최신 localStorage 상태를 다시 읽어 동시 인라인 수정/추가/삭제 유실 차단
            const latest = loadWatchlist();
            if (latest.length === 0) return;
            const nowIso = new Date().toISOString();
            let changed = false;

            latest.forEach(item => {
                const live = rmap[item.code];
                const livePx = live ? Number(live.current_price || live.price || 0) : 0;
                if (live && livePx > 0) {
                    const isUs = isUsStockCode(item.code);
                    const isShort = item.direction === 'Short';
                    item.lastPrice = livePx;
                    if (live.day1 !== null && live.day1 !== undefined) item.lastDay1 = Number(live.day1);
                    if (live.name && (!isUs || item.name === item.code)) item.name = live.name;
                    item.updatedAt = nowIso;
                    changed = true;

                    // 목표가 도달 / 손절가 이탈 판정 (Long/Short 방향별 비교 + 당일 중복 알림 방지)
                    const persistedAlerts = loadAlertStates();
                    const alertMemKey = `${getProKstTodayIso()}:${item.code}`;
                    let statusNow = 'WAIT';
                    const tpHit = item.targetPrice > 0 && (isShort ? item.lastPrice <= item.targetPrice : item.lastPrice >= item.targetPrice);
                    const slHit = item.stopPrice > 0 && (isShort ? item.lastPrice >= item.stopPrice : item.lastPrice <= item.stopPrice);
                    if (tpHit) statusNow = 'TP';
                    else if (slHit) statusNow = 'SL';

                    const rawPrevAlert = persistedAlerts[item.code];
                    const prevAlertStatus = typeof rawPrevAlert === 'string'
                        ? rawPrevAlert
                        : (rawPrevAlert && rawPrevAlert.date === getProKstTodayIso() ? rawPrevAlert.status : '');
                    if (notifyAlerts && statusNow !== 'WAIT' && proState.alertedStates[alertMemKey] !== statusNow && prevAlertStatus !== statusNow) {
                        proState.alertedStates[alertMemKey] = statusNow;
                        persistedAlerts[item.code] = statusNow;
                        saveAlertStates(persistedAlerts);
                        const isCrItem = String(item.code || '').toUpperCase().startsWith('KRW-');
                        const pxFmt = (v) => {
                            const n = Number(v);
                            if (isUs) return `$${fmtNum(n, n > 0 && n < 1 ? 4 : 2)}`;
                            if (isCrItem && n > 0 && n < 1000) return `${n.toFixed(n < 0.1 ? 5 : (n < 10 ? 4 : 2))}원`;
                            return `${fmtNum(n)}원`;
                        };
                        const tpOp = isShort ? '≤' : '≥';
                        const slOp = isShort ? '≥' : '≤';
                        const msg = statusNow === 'TP'
                            ? `🎯 [목표가 도달] ${item.name}(${item.code}) 현재가 ${pxFmt(item.lastPrice)} ${tpOp} 목표 ${pxFmt(item.targetPrice)}`
                            : `🚨 [손절선 이탈] ${item.name}(${item.code}) 현재가 ${pxFmt(item.lastPrice)} ${slOp} 손절 ${pxFmt(item.stopPrice)}`;
                        showProToast(msg, statusNow === 'SL');
                        if (proState.watchlistSound) playAlertBeep(statusNow === 'TP');
                        if (window.Notification && Notification.permission === 'granted') {
                            try { new Notification('DAJAVATA 실시간 가격 알림', { body: msg }); } catch (e) {}
                        }
                    } else if (statusNow === 'WAIT') {
                        delete proState.alertedStates[alertMemKey];
                        if (persistedAlerts[item.code]) {
                            delete persistedAlerts[item.code];
                            saveAlertStates(persistedAlerts);
                        }
                    }
                }
            });

            if (changed) {
                saveWatchlist(latest);
                const now = new Date();
                proState.watchlistLastUpdated = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
                const box = document.getElementById('pro-workspace-container');
                if (proState.activeView === 'pro-watchlist' && box && box.style.display !== 'none') {
                    // 폼 입력값을 보존하기 위해 KPI와 테이블 본문만 부분 갱신
                    if (!updateWatchlistPartial(box, latest)) {
                        renderWatchlistView(box, false);
                    }
                }
            }
        } catch (e) {} finally {
            proState._wlInFlight = false;
        }
    }

    // [v175 U-04] Sub-second Upbit WebSocket live ticks for KRW-* coins in Pro Watchlist (auto-closed when hidden/left)
    let _wlCryptoWs = null;
    let _wlCryptoCodesKey = '';
    // [v176 D-29] In-memory tick buffer with throttled per-code localStorage merge (prevents N synchronous writes per second & cross-tab clobbering)
    const _wlCryptoPending = new Map();
    let _wlCryptoLastFlushTs = 0;
    function evaluateWatchlistItemTpSl(item, persistedAlerts, todayKey) {
        if (!item || !item.code || !(Number(item.lastPrice) > 0)) return false;
        const isShort = item.direction === 'Short';
        const hasTp = Number(item.targetPrice) > 0;
        const hasSl = Number(item.stopPrice) > 0;
        const hitTp = hasTp && (isShort ? item.lastPrice <= item.targetPrice : item.lastPrice >= item.targetPrice);
        const hitSl = hasSl && (isShort ? item.lastPrice >= item.stopPrice : item.lastPrice <= item.stopPrice);
        const statusNow = hitTp ? 'TP' : (hitSl ? 'SL' : 'WAIT');
        const alertMemKey = `${todayKey}:${item.code}`;
        const rawPrevWs = persistedAlerts[item.code];
        const prevPersistedWs = typeof rawPrevWs === 'string'
            ? rawPrevWs
            : (rawPrevWs && rawPrevWs.date === todayKey ? rawPrevWs.status : '');
        const prevNotified = proState.alertedStates[alertMemKey] || prevPersistedWs;
        if ((statusNow === 'TP' || statusNow === 'SL') && prevNotified !== statusNow) {
            proState.alertedStates[alertMemKey] = statusNow;
            // [v180 D-17] Store unified string status matching REST poll path (daily reset handled by loadAlertStates _date)
            persistedAlerts[item.code] = statusNow;
            saveAlertStates(persistedAlerts);
            const isCrItem = String(item.code || '').toUpperCase().startsWith('KRW-');
            const isUs = !isCrItem && isUsStockSafe({ code: item.code });
            const pxFmt = (v) => {
                if (typeof window.dajavataFormatAssetPrice === 'function') {
                    return window.dajavataFormatAssetPrice(v, { code: item.code, isUs, isCryptoKrw: isCrItem });
                }
                const n = Number(v);
                if (isUs) return `$${fmtNum(n, n > 0 && n < 1 ? 4 : 2)}`;
                if (isCrItem && n > 0 && n < 1000) return `${n.toFixed(n < 0.1 ? 5 : (n < 10 ? 4 : 2))}원`;
                return `${fmtNum(n)}원`;
            };
            const tpOp = isShort ? '≤' : '≥';
            const slOp = isShort ? '≥' : '≤';
            const msg = statusNow === 'TP'
                ? `🎯 [목표가 도달] ${item.name}(${item.code}) 현재가 ${pxFmt(item.lastPrice)} ${tpOp} 목표 ${pxFmt(item.targetPrice)}`
                : `🚨 [손절선 이탈] ${item.name}(${item.code}) 현재가 ${pxFmt(item.lastPrice)} ${slOp} 손절 ${pxFmt(item.stopPrice)}`;
            showProToast(msg, statusNow === 'SL');
            if (proState.watchlistSound) playAlertBeep(statusNow === 'TP');
            if (window.Notification && Notification.permission === 'granted') {
                try { new Notification('DAJAVATA 실시간 가격 알림', { body: msg }); } catch (e) {}
            }
            return true;
        }
        if (statusNow === 'WAIT') {
            delete proState.alertedStates[alertMemKey];
            if (persistedAlerts[item.code]) {
                delete persistedAlerts[item.code];
                saveAlertStates(persistedAlerts);
            }
        }
        return false;
    }

    function flushWlCryptoPending() {
        if (!_wlCryptoPending.size) return;
        const list = loadWatchlist();
        const persistedAlerts = loadAlertStates();
        const todayKey = getProKstTodayIso();
        let touched = false;
        list.forEach(item => {
            const cd = String(item && item.code || '').toUpperCase();
            const buf = _wlCryptoPending.get(cd);
            if (buf) {
                item.lastPrice = buf.px;
                if (Number.isFinite(buf.chg)) item.lastDay1 = Number(buf.chg.toFixed(2));
                touched = true;
                // [v179 U-08] Sub-second Upbit WS TP/SL alert evaluation reusing existing deduplication
                evaluateWatchlistItemTpSl(item, persistedAlerts, todayKey);
            }
        });
        _wlCryptoPending.clear();
        _wlCryptoLastFlushTs = Date.now();
        if (touched) saveWatchlist(list);
    }

    function closeWlCryptoWs() {
        flushWlCryptoPending();
        _wlCryptoCodesKey = '';
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.unsubscribe === 'function') {
            window.DajavataUpbitWsHub.unsubscribe('pro_watchlist');
        }
        if (_wlCryptoWs) {
            try { _wlCryptoWs.onclose = null; _wlCryptoWs.onerror = null; _wlCryptoWs.close(); } catch (e) {}
            _wlCryptoWs = null;
        }
    }
    function syncWlCryptoWs() {
        const box = document.getElementById('pro-workspace-container');
        const visible = !!(box && box.style.display !== 'none' && proState.activeView === 'pro-watchlist' && !document.hidden);
        if (!visible || typeof WebSocket === 'undefined') { closeWlCryptoWs(); return; }
        const codes = Array.from(new Set(
            loadWatchlist().map(x => String(x && x.code || '').trim().toUpperCase()).filter(c => c.startsWith('KRW-'))
        )).slice(0, 30);
        if (!codes.length) { closeWlCryptoWs(); return; }
        const key = codes.join(',');
        // [v181 U-02] Route through shared DajavataUpbitWsHub (1 socket across SPA -> 0 HTTP 429)
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.subscribe === 'function') {
            if (_wlCryptoCodesKey === key) return;
            _wlCryptoCodesKey = key;
            let lastUiTs = 0;
            window.DajavataUpbitWsHub.subscribe('pro_watchlist', codes, (tick) => {
                if (document.hidden) return;
                const b = document.getElementById('pro-workspace-container');
                if (!b || b.style.display === 'none' || proState.activeView !== 'pro-watchlist') { closeWlCryptoWs(); return; }
                const cd = tick.code;
                const px = tick.price;
                const chg = tick.chgPct;
                if (!cd.startsWith('KRW-') || !Number.isFinite(px) || px <= 0) return;
                _wlCryptoPending.set(cd, { px, chg });
                const now = Date.now();
                if (now - _wlCryptoLastFlushTs > 3000) {
                    flushWlCryptoPending();
                }
                if (now - lastUiTs > 1200) {
                    lastUiTs = now;
                    const viewList = loadWatchlist().map(x => {
                        const buf = _wlCryptoPending.get(String(x && x.code || '').toUpperCase());
                        return buf ? { ...x, lastPrice: buf.px, lastDay1: Number.isFinite(buf.chg) ? Number(buf.chg.toFixed(2)) : x.lastDay1 } : x;
                    });
                    if (typeof updateWatchlistPartial === 'function') updateWatchlistPartial(b, viewList);
                }
            });
            return;
        }
        if (_wlCryptoWs && _wlCryptoCodesKey === key) return;
        closeWlCryptoWs();
        _wlCryptoCodesKey = key;
        try {
            const sock = new WebSocket('wss://api.upbit.com/websocket/v1');
            sock.binaryType = 'arraybuffer';
            _wlCryptoWs = sock;
            sock.onopen = () => {
                if (_wlCryptoWs !== sock) { try { sock.close(); } catch (e) {} return; }
                try { sock.send(JSON.stringify([{ ticket: 'dajavata-pro-wl' }, { type: 'ticker', codes, isOnlyRealtime: false }])); } catch (e) {}
            };
            let lastUiTs = 0;
            sock.onmessage = (ev) => {
                if (_wlCryptoWs !== sock || document.hidden) return;
                const b = document.getElementById('pro-workspace-container');
                if (!b || b.style.display === 'none' || proState.activeView !== 'pro-watchlist') { closeWlCryptoWs(); return; }
                try {
                    const txt = ev.data instanceof ArrayBuffer ? new TextDecoder('utf-8').decode(ev.data) : String(ev.data || '');
                    if (!txt) return;
                    const msg = JSON.parse(txt);
                    const cd = String(msg.code || '').toUpperCase();
                    const px = Number(msg.trade_price);
                    const chg = Number(msg.signed_change_rate) * 100;
                    if (!cd.startsWith('KRW-') || !Number.isFinite(px) || px <= 0) return;
                    _wlCryptoPending.set(cd, { px, chg });
                    const now = Date.now();
                    if (now - _wlCryptoLastFlushTs > 3000) {
                        flushWlCryptoPending();
                    }
                    if (now - lastUiTs > 1200) {
                        lastUiTs = now;
                        const viewList = loadWatchlist().map(x => {
                            const buf = _wlCryptoPending.get(String(x && x.code || '').toUpperCase());
                            return buf ? { ...x, lastPrice: buf.px, lastDay1: Number.isFinite(buf.chg) ? Number(buf.chg.toFixed(2)) : x.lastDay1 } : x;
                        });
                        if (typeof updateWatchlistPartial === 'function') updateWatchlistPartial(b, viewList);
                    }
                } catch (e) {}
            };
            sock.onclose = () => { if (_wlCryptoWs === sock) { flushWlCryptoPending(); _wlCryptoWs = null; _wlCryptoCodesKey = ''; } };
            sock.onerror = () => { if (_wlCryptoWs === sock) closeWlCryptoWs(); };
        } catch (e) {}
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) closeWlCryptoWs();
        else syncWlCryptoWs();
    });
    // [v178 B-11] Re-sync Watchlist Upbit WS after Vault restore
    window.addEventListener('dajavata:vault-restored', () => {
        syncWlCryptoWs();
    });

    function startWatchlistPolling() {
        syncWlCryptoWs();
        if (proState.watchlistTimer) return;
        const list = loadWatchlist();
        if (list.length === 0) return;
        proState.watchlistTimer = setInterval(() => {
            if (document.hidden) return; // 비활성 백그라운드 탭에서는 60초 폴링 일시 정지
            if (loadWatchlist().length > 0) {
                refreshWatchlistLivePrices(true);
            } else {
                clearInterval(proState.watchlistTimer);
                proState.watchlistTimer = null;
            }
        }, 60000);
    }

    function buildWatchlistKpiAndRows(list) {
        let totalCostKR = 0, totalPnlKR = 0;
        let totalCostUS = 0, totalPnlUS = 0;
        let tpHits = 0;
        let slHits = 0;

        list.forEach(item => {
            const isUs = isUsStockCode(item.code);
            const isShort = item.direction === 'Short';
            const px = Number(item.lastPrice || 0);
            if (item.avgPrice > 0 && item.qty > 0 && px > 0) {
                const cost = item.avgPrice * item.qty;
                const pnl = isShort ? (item.avgPrice - px) * item.qty : (px - item.avgPrice) * item.qty;
                if (isUs) {
                    totalCostUS += cost;
                    totalPnlUS += pnl;
                } else {
                    totalCostKR += cost;
                    totalPnlKR += pnl;
                }
            }
            if (item.targetPrice > 0 && px > 0 && (isShort ? px <= item.targetPrice : px >= item.targetPrice)) tpHits++;
            if (item.stopPrice > 0 && px > 0 && (isShort ? px >= item.stopPrice : px <= item.stopPrice)) slHits++;
        });

        const totalValueKR = totalCostKR + totalPnlKR;
        const totalPnlPctKR = totalCostKR > 0 ? ((totalPnlKR / totalCostKR) * 100) : 0;
        const totalValueUS = totalCostUS + totalPnlUS;
        const totalPnlPctUS = totalCostUS > 0 ? ((totalPnlUS / totalCostUS) * 100) : 0;
        const hasKR = totalCostKR > 0;
        const hasUS = totalCostUS > 0;
        const liveFx = getLiveUsdKrw();
        const unifiedValKrw = totalValueKR + (totalValueUS * liveFx);
        const unifiedPnlKrw = totalPnlKR + (totalPnlUS * liveFx);
        const unifiedCostKrw = totalCostKR + (totalCostUS * liveFx);
        const unifiedPnlPct = unifiedCostKrw > 0 ? ((unifiedPnlKrw / unifiedCostKrw) * 100) : 0;

        const kpiHtml = `
                <div class="pro-kpi-box">
                    <div class="k-lbl">감시 종목 / 알림 상태</div>
                    <div class="k-val">${list.length}종목</div>
                    <div class="k-sub">🎯 목표 도달 ${tpHits}건 · 🚨 손절 이탈 ${slHits}건</div>
                </div>
                <div class="pro-kpi-box">
                    <div class="k-lbl">보유 종목 총 매입금액</div>
                    <div class="k-val">${hasKR && hasUS ? `${fmtNum(unifiedCostKrw)}원` : (hasKR || !hasUS ? `${fmtNum(totalCostKR)}원` : `$${fmtNum(totalCostUS, 2)}`)}</div>
                    <div class="k-sub">${hasKR && hasUS ? `🇰🇷 ${fmtNum(totalCostKR)}원 + 🇺🇸 $${fmtNum(totalCostUS, 2)} (1$=${fmtNum(liveFx)}원)` : '매수가·수량 입력 종목 기준'}</div>
                </div>
                <div class="pro-kpi-box">
                    <div class="k-lbl">실시간 총 평가금액</div>
                    <div class="k-val">${hasKR && hasUS ? `${fmtNum(unifiedValKrw)}원` : (hasKR || !hasUS ? `${fmtNum(totalValueKR)}원` : `$${fmtNum(totalValueUS, 2)}`)}</div>
                    <div class="k-sub">${hasKR && hasUS ? `통합 원화 환산 · 🇺🇸 $${fmtNum(totalValueUS, 2)}` : '한·미·코인 실시간 시세 연동'}</div>
                </div>
                <div class="pro-kpi-box">
                    <div class="k-lbl">실시간 평가손익 (Unrealized P&L)</div>
                    <div class="k-val ${(hasKR && hasUS ? unifiedPnlKrw : (hasKR || !hasUS ? totalPnlKR : totalPnlUS)) >= 0 ? 'pro-pos' : 'pro-neg'}">
                        ${hasKR && hasUS
                            ? `${unifiedPnlKrw >= 0 ? '+' : '-'}${fmtNum(Math.abs(unifiedPnlKrw))}원`
                            : (hasKR || !hasUS
                                ? `${totalPnlKR >= 0 ? '+' : '-'}${fmtNum(Math.abs(totalPnlKR))}원`
                                : `${totalPnlUS >= 0 ? '+' : '-'}$${fmtNum(Math.abs(totalPnlUS), 2)}`)}
                    </div>
                    <div class="k-sub ${(hasKR && hasUS ? unifiedPnlKrw : (hasKR || !hasUS ? totalPnlKR : totalPnlUS)) >= 0 ? 'pro-pos' : 'pro-neg'}">
                        ${hasKR && hasUS
                            ? `통합 ${unifiedPnlPct >= 0 ? '+' : ''}${unifiedPnlPct.toFixed(2)}% (KR ${totalPnlPctKR >= 0 ? '+' : ''}${totalPnlPctKR.toFixed(1)}% · US ${totalPnlPctUS >= 0 ? '+' : ''}${totalPnlPctUS.toFixed(1)}%)`
                            : (hasKR
                                ? `${totalPnlPctKR >= 0 ? '+' : ''}${totalPnlPctKR.toFixed(2)}%`
                                : (hasUS ? `${totalPnlPctUS >= 0 ? '+' : ''}${totalPnlPctUS.toFixed(2)}%` : '보유 수량 입력 시 자동 계산'))}
                    </div>
                </div>`;

        // [v162 U-09 / v231 P2-13 + UP-8] 5-Axis Quantitative Score (KR+US pool merged) + rich 5-axis hover breakdown
        const computeWlScore = (it) => {
            try {
                const SC = window.DajavataScorecard;
                if (!SC || typeof SC.compute !== 'function') return null;
                const upC = String(it.code || '').toUpperCase();
                const stockRef = (window.allStocks || []).find(s => s && String(s.code || '').toUpperCase() === upC)
                    || (proState.usScreenerPool || []).find(s => s && String(s.code || '').toUpperCase() === upC)
                    || {};
                const res = SC.compute({
                    code: it.code,
                    name: it.name,
                    current_price: Number(it.lastPrice || stockRef.current_price || 0),
                    day1: Number(it.lastDay1 != null ? it.lastDay1 : (stockRef.day1 || 0)),
                    PER: stockRef.PER,
                    PBR: stockRef.PBR,
                    marcap: stockRef.marcap,
                    market: stockRef.market || (isUsStockCode(it.code) ? 'US' : 'KRX')
                }, {});
                const ms = typeof SC.evaluateMastersSummary === 'function' ? SC.evaluateMastersSummary(res) : { passCount: 0, total: 4 };
                const axesTip = Array.isArray(res.axes)
                    ? res.axes.map(a => `${a.label}: ${a.score}/20 (${a.reason})`).join('\n')
                    : '';
                return { total: res.total, grade: res.grade, passCount: ms.passCount, axesTip };
            } catch (e) { return null; }
        };
        const baseDisplayList = proState.watchlistOnlyTriggered
            ? list.filter(it => DajavataThesisChecks.evaluateForCode(it.code, it).triggeredCount > 0)
            : list;
        const scoreByCode = new Map();
        baseDisplayList.forEach(it => scoreByCode.set(String(it.code).toUpperCase(), computeWlScore(it)));
        const displayList = (proState.wlSortByScore === 'desc' || proState.wlSortByScore === 'asc')
            ? baseDisplayList.slice().sort((a, b) => {
                const sa = (scoreByCode.get(String(a.code).toUpperCase()) || {}).total || 0;
                const sb = (scoreByCode.get(String(b.code).toUpperCase()) || {}).total || 0;
                return proState.wlSortByScore === 'desc' ? (sb - sa) : (sa - sb);
            })
            : baseDisplayList;

        const rowsHtml = displayList.length === 0 ? `
            <tr><td colspan="10" style="text-align:center; padding:36px; color:#64748b;">${proState.watchlistOnlyTriggered ? '현재 킬스위치 발동(Triggered) 종목이 없습니다. 상단 [🛡️ 논리 점검] 배지를 다시 클릭해 전체 목록으로 돌아가세요.' : '등록된 실시간 감시 종목이 없습니다. 위 입력창이나 <code>Ctrl+K</code> 통합검색에서 [+감시] 버튼으로 종목을 추가하세요.'}</td></tr>
        ` : displayList.map(it => {
            const isUs = isUsStockCode(it.code);
            const isCr = String(it.code || '').toUpperCase().startsWith('KRW-');
            const isShort = it.direction === 'Short';
            const fmtWlPx = (v) => {
                const n = Number(v);
                if (isUs) return `$${fmtNum(n, n > 0 && n < 1 ? 4 : 2)}`;
                if (isCr && n > 0 && n < 1000) return `${n.toFixed(n < 0.1 ? 5 : (n < 10 ? 4 : 2))}원`;
                return `${fmtNum(n)}원`;
            };
            const px = Number(it.lastPrice || 0);
            const d1 = Number(it.lastDay1 || 0);
            const hasPos = it.avgPrice > 0 && it.qty > 0 && px > 0;
            const pnl = hasPos ? (isShort ? (it.avgPrice - px) * it.qty : (px - it.avgPrice) * it.qty) : 0;
            const pnlPct = hasPos ? (isShort ? ((it.avgPrice - px) / it.avgPrice) * 100 : ((px - it.avgPrice) / it.avgPrice) * 100) : 0;

            let statusHtml = '<span class="pro-alert-pill wait">감시 중</span>';
            if (it.targetPrice > 0 && px > 0 && (isShort ? px <= it.targetPrice : px >= it.targetPrice)) {
                statusHtml = '<span class="pro-alert-pill tp">🎯 목표 도달</span>';
            } else if (it.stopPrice > 0 && px > 0 && (isShort ? px >= it.stopPrice : px <= it.stopPrice)) {
                statusHtml = '<span class="pro-alert-pill sl">🚨 손절 이탈</span>';
            }

            // TP/SL 진행률 미니 바 및 실시간 R:R 계산 (Long/Short 모두 지원)
            let barHtml = '';
            const validSpan = isShort
                ? (px > 0 && it.targetPrice > 0 && it.stopPrice > 0 && it.stopPrice > it.targetPrice)
                : (px > 0 && it.targetPrice > 0 && it.stopPrice > 0 && it.targetPrice > it.stopPrice);
            if (validSpan) {
                const posPct = isShort
                    ? Math.max(0, Math.min(100, ((it.stopPrice - px) / (it.stopPrice - it.targetPrice)) * 100))
                    : Math.max(0, Math.min(100, ((px - it.stopPrice) / (it.targetPrice - it.stopPrice)) * 100));
                const upRem = isShort ? ((px - it.targetPrice) / px) * 100 : ((it.targetPrice - px) / px) * 100;
                const dnRem = isShort ? ((it.stopPrice - px) / px) * 100 : ((px - it.stopPrice) / px) * 100;
                const liveRr = dnRem > 0.05 ? (upRem / dnRem).toFixed(1) : '-';
                barHtml = `
                    <div style="margin-top:4px; min-width:96px;" title="손절 여유 -${dnRem.toFixed(1)}% / 목표 잔여 +${upRem.toFixed(1)}% / 현재가 기준 R:R ${liveRr}:1">
                        <div style="position:relative; height:5px; border-radius:999px; background:linear-gradient(90deg, rgba(239,68,68,0.45), rgba(148,163,184,0.28), rgba(16,185,129,0.55));">
                            <span style="position:absolute; left:${posPct.toFixed(1)}%; top:-2.5px; width:9px; height:9px; border-radius:50%; background:#38bdf8; border:1.5px solid #fff; transform:translateX(-50%);"></span>
                        </div>
                        <div style="font-size:10px; color:#64748b; font-family:monospace; margin-top:2px;">R:R ${liveRr}:1</div>
                    </div>
                `;
            }

            // 이벤트 리스크 마이크로 배지 (캘린더 실적/배당 + 캐시된 의무보유/속보 — KST 자정 기준 & cal.months[ym].earnings 통합)
            const evBadges = [];
            try {
                const upC = String(it.code || '').toUpperCase();
                const _qhRow = window._dajavataQuantHubCache || proState.quantCache;
                const qCal = _qhRow && _qhRow.calendar;
                const kstTodayMs = new Date(`${getProKstTodayIso()}T00:00:00+09:00`).getTime();
                if (qCal) {
                    const earnPool = [];
                    if (Array.isArray(qCal.us_earnings)) earnPool.push(...qCal.us_earnings);
                    if (qCal.months && typeof qCal.months === 'object') {
                        Object.values(qCal.months).forEach(mo => {
                            if (!mo) return;
                            if (Array.isArray(mo.earnings)) earnPool.push(...mo.earnings);
                            else if (mo.earnings && typeof mo.earnings === 'object') {
                                Object.entries(mo.earnings).forEach(([dt, arr]) => {
                                    if (Array.isArray(arr)) arr.forEach(x => earnPool.push({ ...x, date: x.date || dt }));
                                });
                            }
                            if (Array.isArray(mo.us_earnings)) earnPool.push(...mo.us_earnings);
                        });
                    }
                    let bestDd = null;
                    for (const e of earnPool) {
                        if (String(e.symbol || e.ticker || e.code || '').toUpperCase() !== upC || !e.date) continue;
                        const dtStr = String(e.date).slice(0, 10);
                        if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) continue;
                        const dd = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
                        if (dd >= 0 && dd <= 14 && (bestDd === null || dd < bestDd)) bestDd = dd;
                    }
                    if (bestDd !== null) {
                        evBadges.push(`<span class="pro-inline-tag draw">📅 실적 ${bestDd === 0 ? 'D-DAY' : `D-${bestDd}`}</span>`);
                    }
                }
                const mn = window._dajavataMarketNoteCache;
                const allLockupsRow = getCombinedLockupEntries(mn);
                if (allLockupsRow) {
                    const nmLow = String(it.name || '').trim().toLowerCase();
                    let bestLkDiff = null;
                    let bestLkEst = false;
                    for (const x of allLockupsRow) {
                        if (!x) continue;
                        const xCode = String(x.code || '').trim().toUpperCase();
                        const xName = String(x.name || x.stockName || '').trim().toLowerCase();
                        const isMatch = (xCode && xCode === upC) || (nmLow.length >= 2 && /[가-힣]/.test(nmLow) && xName === nmLow);
                        if (!isMatch) continue;
                        const lkDate = String(x.date || '').slice(0, 10);
                        if (!/^\d{4}-\d{2}-\d{2}$/.test(lkDate)) continue;
                        const lkMs = new Date(`${lkDate}T00:00:00+09:00`).getTime();
                        const dDiff = Math.round((lkMs - kstTodayMs) / 86400000);
                        if (dDiff >= 0 && dDiff <= 14 && (bestLkDiff === null || dDiff < bestLkDiff)) {
                            bestLkDiff = dDiff;
                            bestLkEst = !!x.isEstimated;
                        }
                    }
                    if (bestLkDiff !== null) {
                        evBadges.push(`<span class="pro-inline-tag warn">⚠️ 의무보유${bestLkEst ? '(추정)' : ''} ${bestLkDiff === 0 ? 'D-DAY' : `D-${bestLkDiff}`}</span>`);
                    }
                }
                const negCats = findNegativeCatalysts(upC, it.name);
                if (negCats.length > 0) {
                    const topCat = negCats[0];
                    evBadges.push(`<span class="pro-inline-tag neg-cat" title="${esc(`[${topCat.source}] ${topCat.title}`)}">📰 ${esc(topCat.keyword)}</span>`);
                }
            } catch (e) {}

            const scInfo = scoreByCode.get(String(it.code).toUpperCase());
            const scCellHtml = scInfo
                ? `<div title="${esc(scInfo.axesTip || '')}" style="cursor:help;"><div style="font-weight:800; font-size:12px;">${scInfo.total}점 <span style="opacity:0.8;">(${scInfo.grade})</span></div><div class="pro-wl-sc-masters ${scInfo.passCount >= 3 ? 'is-pass' : ''}">대가 ${scInfo.passCount}/4</div></div>`
                : '-';

            const isEditing = proState.editingWatchCode === it.code;
            if (isEditing) {
                return `
                    <tr data-wl-editing="${esc(it.code)}">
                        <td><strong class="pro-strong-title">${esc(it.name)}</strong> <span style="font-size:11px; color:#64748b;">${esc(it.code)}</span></td>
                        <td class="right"><strong>${px > 0 ? fmtWlPx(px) : '-'}</strong></td>
                        <td class="center">${scCellHtml}</td>
                        <td class="right">
                            <input type="number" step="any" class="pro-input" data-wle="avgPrice" value="${it.avgPrice || ''}" placeholder="평단" style="width:78px;padding:3px 5px;font-size:11px;">
                            <input type="number" step="any" class="pro-input" data-wle="qty" value="${it.qty || ''}" placeholder="수량" style="width:58px;padding:3px 5px;font-size:11px;margin-top:2px;">
                        </td>
                        <td class="right" style="font-size:11px; color:#64748b;">편집 중</td>
                        <td class="right"><input type="number" step="any" class="pro-input" data-wle="targetPrice" value="${it.targetPrice || ''}" placeholder="TP" style="width:76px;padding:3px 5px;font-size:11px;"></td>
                        <td class="right"><input type="number" step="any" class="pro-input" data-wle="stopPrice" value="${it.stopPrice || ''}" placeholder="SL" style="width:76px;padding:3px 5px;font-size:11px;"></td>
                        <td class="center">${statusHtml}</td>
                        <td><input type="text" class="pro-input" data-wle="memo" value="${esc(it.memo || '')}" placeholder="메모" style="width:120px;padding:3px 5px;font-size:11px;"></td>
                        <td class="center">
                            <button type="button" class="pro-btn sm primary" data-wl-save-edit="${esc(it.code)}">저장</button>
                            <button type="button" class="pro-btn sm" data-wl-cancel-edit="${esc(it.code)}">취소</button>
                        </td>
                    </tr>
                `;
            }

            const thEval = DajavataThesisChecks.evaluateForCode(it.code, {
                code: it.code,
                name: it.name,
                current_price: px,
                lastPrice: px
            });
            const thBtnCls = thEval.triggeredCount > 0
                ? 'pro-btn sm pro-th-row-btn trig'
                : ((thEval.results.length > 0 || thEval.thesis) ? 'pro-btn sm pro-th-row-btn clear' : 'pro-btn sm pro-th-row-btn');
            const thBtnLabel = thEval.triggeredCount > 0
                ? `🚨 ${thEval.triggeredCount}`
                : (thEval.results.length > 0 ? `🛡️ ${thEval.results.length}` : '🛡️ 논리');
            const thBtnTitle = thEval.triggeredCount > 0
                ? `킬스위치 ${thEval.triggeredCount}건 발동 — 클릭해 논리·규칙 확인`
                : (thEval.results.length > 0 ? `0-LLM 논리 규칙 ${thEval.results.length}건 정상 감시 중` : '투자 논리 및 0-LLM 킬스위치 등록');
            const memoHtml = it.memo ? renderWikiNoteHtml(it.memo) : '-';

            const secCfg = loadWlSections();
            const curSecName = secCfg.map[String(it.code || '').toUpperCase()] || '';
            const secSelectHtml = secCfg.sections.length
                ? `<select class="pro-wl-sec-sel" data-wl-sec-code="${esc(it.code)}" aria-label="워치리스트 섹션 지정" title="종목 섹션 분류">
                        <option value="">미분류</option>
                        ${secCfg.sections.map(sn => `<option value="${esc(sn)}" ${curSecName === sn ? 'selected' : ''}>${esc(sn)}</option>`).join('')}
                   </select>`
                : '';

            const isBasketChecked = proState.compareBasket && proState.compareBasket.has(String(it.code || '').toUpperCase());
            return `
                <tr data-wl-sec="${esc(curSecName)}" data-stock-code="${esc(it.code)}">
                    <td>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <input type="checkbox" class="pro-basket-chk" data-pro-basket-code="${esc(it.code)}" data-pro-basket-name="${esc(it.name)}" ${isBasketChecked ? 'checked' : ''} aria-label="${esc(it.name)} 비교 바스켓 선택" title="2~4종목 선택 시 4종목 비교·ETF 비교·X-Ray 원클릭 전송">
                            <strong class="pro-strong-title" style="cursor:pointer;" data-wl-brief="${esc(it.code)}">${esc(it.name)}</strong>
                            <span style="font-size:11px; color:#64748b; margin-left:4px; font-family:monospace;">${esc(it.code)}</span>
                            ${isShort ? `<span class="pro-inline-tag short">SHORT</span>` : ''}
                            ${secSelectHtml}
                        </div>
                        ${evBadges.length ? `<div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:3px;">${evBadges.join('')}</div>` : ''}
                    </td>
                    <td class="right">
                        <strong>${px > 0 ? fmtWlPx(px) : '-'}</strong>
                        ${(proState.wlShowKrwEquiv && isUs && px > 0 && Number(proState.wlUsdKrwRate) > 500) ? `<div style="font-size:10.5px;color:#38bdf8;">≈${Math.round(px * Number(proState.wlUsdKrwRate)).toLocaleString('ko-KR')}원</div>` : ''}
                        <div style="font-size:11px;" class="${d1 >= 0 ? 'pro-pos' : 'pro-neg'}">${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%</div>
                    </td>
                    <td class="center" style="white-space:nowrap;">${scCellHtml}</td>
                    <td class="right">
                        ${it.avgPrice > 0 ? fmtWlPx(it.avgPrice) : '-'}
                        <div style="font-size:11px; color:#64748b;">${it.qty > 0 ? `${Number.isInteger(Number(it.qty)) ? fmtNum(it.qty) : Number(it.qty).toLocaleString('ko-KR', { maximumFractionDigits: 4 })}${String(it.code || '').toUpperCase().startsWith('KRW-') ? '개' : '주'}` : ''}</div>
                    </td>
                    <td class="right ${hasPos ? (pnl >= 0 ? 'pro-pos' : 'pro-neg') : ''}">
                        ${hasPos ? `${pnl >= 0 ? '+' : '-'}${isUs ? '$' + fmtNum(Math.abs(pnl), 2) : fmtNum(Math.abs(pnl)) + '원'}<div style="font-size:11px;">(${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)</div>` : '-'}
                    </td>
                    <td class="right pro-wl-tp">${it.targetPrice > 0 ? fmtWlPx(it.targetPrice) : '-'}</td>
                    <td class="right pro-wl-sl">${it.stopPrice > 0 ? fmtWlPx(it.stopPrice) : '-'}</td>
                    <td class="center">${statusHtml}${barHtml}</td>
                    <td style="max-width:190px; overflow:hidden; text-overflow:ellipsis;" title="${esc(it.memo || '')}">${memoHtml}</td>
                    <td class="center" style="white-space:nowrap;">
                        <button type="button" class="${thBtnCls}" data-pro-thesis-code="${esc(it.code)}" data-pro-thesis-name="${esc(it.name)}" title="${esc(thBtnTitle)}">${thBtnLabel}</button>
                        <button type="button" class="pro-btn sm" data-wl-chart="${esc(it.code)}">차트</button>
                        <button type="button" class="pro-btn sm" data-wl-edit="${esc(it.code)}" title="평단·수량·TP/SL 인라인 수정">수정</button>
                        <button type="button" class="pro-btn sm" data-wl-avg="${esc(it.code)}" title="물타기 계산기로 평단·수량·현재가 자동 전송">물타기</button>
                        <button type="button" class="pro-btn sm" data-wl-journal="${esc(it.code)}" title="청산 후 매매일지 작성으로 자동 전송">일지</button>
                        <button type="button" class="pro-btn sm danger" data-wl-del="${esc(it.code)}">삭제</button>
                    </td>
                </tr>
            `;
        }).join('');

        return { kpiHtml, rowsHtml };
    }

    function bindWatchlistRowActions(container, list) {
        container.querySelectorAll('[data-wl-sec-code]').forEach(sel => {
            sel.addEventListener('change', () => {
                const cd = String(sel.getAttribute('data-wl-sec-code') || '').toUpperCase();
                const cfg = loadWlSections();
                if (sel.value) cfg.map[cd] = sel.value;
                else delete cfg.map[cd];
                saveWlSections(cfg);
                renderWatchlistView(container, false);
            });
        });

        container.querySelectorAll('[data-pro-basket-code]').forEach(chk => {
            chk.addEventListener('click', (e) => e.stopPropagation());
            chk.addEventListener('change', () => {
                const cd = String(chk.getAttribute('data-pro-basket-code') || '').trim().toUpperCase();
                const nm = chk.getAttribute('data-pro-basket-name') || cd;
                if (!proState.compareBasket) proState.compareBasket = new Map();
                if (chk.checked) {
                    if (proState.compareBasket.size >= 4) {
                        chk.checked = false;
                        showProToast('비교 바스켓은 최대 4종목까지 선택할 수 있습니다.');
                        return;
                    }
                    proState.compareBasket.set(cd, { code: cd, name: nm });
                } else {
                    proState.compareBasket.delete(cd);
                }
                renderProCompareBasketBar();
            });
        });

        container.querySelectorAll('[data-wl-brief]').forEach(el => {
            el.addEventListener('click', () => {
                const cd = el.getAttribute('data-wl-brief');
                const isUs = isUsStockCode(cd);
                const wlItem = list.find(x => x.code === cd);
                const st = (window.allStocks || []).find(s => s.code === cd) || wlItem;
                if (st) {
                    openStockBriefingOrScanner({
                        ...st,
                        code: cd,
                        name: (wlItem && wlItem.name) || st.name || cd,
                        isOverseas: isUs,
                        market: isUs ? 'US MARKET' : (st.market || 'KRX'),
                        current_price: (wlItem && wlItem.lastPrice) || st.current_price || 0,
                        day1: (wlItem && wlItem.lastDay1 != null) ? wlItem.lastDay1 : (st.day1 || 0)
                    });
                }
            });
        });

        container.querySelectorAll('[data-wl-chart]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-wl-chart');
                const it = list.find(x => x.code === cd);
                openStockInScanner(cd, it ? it.name : cd);
            });
        });

        const openMobileWatchlistEditSheet = (cd) => {
            const curItem = loadWatchlist().find(x => x.code === cd);
            if (!curItem) return;
            const prevOv = document.getElementById('pro-wl-mob-sheet-ov');
            if (prevOv) prevOv.remove();
            const pxNow = Number(curItem.lastPrice || 0);
            const isUs = isUsStockCode(cd);
            const roundS = (v) => (typeof window.dajavataRoundAssetPrice === 'function')
                ? window.dajavataRoundAssetPrice(v, cd, isUs ? 'US' : 'KR')
                : (isUs ? Number(v.toFixed(2)) : Math.round(v));
            const ov = document.createElement('div');
            ov.id = 'pro-wl-mob-sheet-ov';
            ov.className = 'pro-wl-mob-sheet-ov';
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-modal', 'true');
            ov.setAttribute('aria-label', `${curItem.name} 워치리스트 편집`);
            ov.innerHTML = `
                <div class="pro-wl-mob-sheet" id="pro-wl-mob-sheet">
                    <div class="pro-wl-mob-sheet-hdr">
                        <div>
                            <strong>${esc(curItem.name)}</strong>
                            <span class="pro-wl-empty-muted" style="font-size:12px;margin-left:6px;">${esc(curItem.code)}</span>
                        </div>
                        <button type="button" class="pro-btn sm" id="pro-wl-mob-close" aria-label="닫기">✕</button>
                    </div>
                    <div class="pro-wl-mob-sheet-grid">
                        <label><span>매수 평단가</span><input type="number" step="any" class="pro-input" data-mwe="avgPrice" value="${curItem.avgPrice || ''}" placeholder="평단"></label>
                        <label><span>보유 수량</span><input type="number" step="any" class="pro-input" data-mwe="qty" value="${curItem.qty || ''}" placeholder="수량"></label>
                        <label><span>목표가 (TP)</span><input type="number" step="any" class="pro-input" data-mwe="targetPrice" value="${curItem.targetPrice || ''}" placeholder="TP"></label>
                        <label><span>손절가 (SL)</span><input type="number" step="any" class="pro-input" data-mwe="stopPrice" value="${curItem.stopPrice || ''}" placeholder="SL"></label>
                    </div>
                    ${pxNow > 0 ? `
                    <div class="pro-wl-mob-quick-chips">
                        <button type="button" class="pro-btn sm" data-mwe-chip="sl5">✂️ -5% SL</button>
                        <button type="button" class="pro-btn sm" data-mwe-chip="sl7">✂️ -7% SL</button>
                        <button type="button" class="pro-btn sm" data-mwe-chip="tp10">🎯 +10% TP</button>
                        <button type="button" class="pro-btn sm" data-mwe-chip="tp20">🎯 +20% TP</button>
                    </div>` : ''}
                    <label class="pro-wl-mob-memo"><span>메모</span><input type="text" class="pro-input" data-mwe="memo" value="${esc(curItem.memo || '')}" placeholder="진입 근거 · 매매 메모"></label>
                    <div class="pro-wl-mob-actions">
                        <button type="button" class="pro-btn" id="pro-wl-mob-cancel">취소</button>
                        <button type="button" class="pro-btn primary" id="pro-wl-mob-save">💾 저장하기</button>
                    </div>
                </div>
            `;
            const prevFocusEl = document.activeElement;
            document.body.appendChild(ov);
            const onMobEsc = (ke) => {
                if (ke.key === 'Escape') {
                    ke.preventDefault();
                    closeSheet();
                }
            };
            const closeSheet = () => {
                document.removeEventListener('keydown', onMobEsc, true);
                ov.remove();
                try { if (prevFocusEl && typeof prevFocusEl.focus === 'function') prevFocusEl.focus(); } catch (e) {}
            };
            document.addEventListener('keydown', onMobEsc, true);
            ov.addEventListener('click', (ev) => { if (ev.target === ov) closeSheet(); });
            const mobCloseBtn = ov.querySelector('#pro-wl-mob-close');
            if (mobCloseBtn) {
                mobCloseBtn.addEventListener('click', closeSheet);
                try { mobCloseBtn.focus(); } catch (e) {}
            }
            ov.querySelector('#pro-wl-mob-cancel').addEventListener('click', closeSheet);
            ov.querySelectorAll('[data-mwe-chip]').forEach(ch => {
                ch.addEventListener('click', () => {
                    const k = ch.getAttribute('data-mwe-chip');
                    const base = Number(ov.querySelector('[data-mwe="avgPrice"]')?.value) || pxNow;
                    if (!(base > 0)) return;
                    const isShort = curItem.direction === 'Short';
                    if (k === 'sl5') ov.querySelector('[data-mwe="stopPrice"]').value = roundS(isShort ? base * 1.05 : base * 0.95);
                    if (k === 'sl7') ov.querySelector('[data-mwe="stopPrice"]').value = roundS(isShort ? base * 1.07 : base * 0.93);
                    if (k === 'tp10') ov.querySelector('[data-mwe="targetPrice"]').value = roundS(isShort ? base * 0.90 : base * 1.10);
                    if (k === 'tp20') ov.querySelector('[data-mwe="targetPrice"]').value = roundS(isShort ? base * 0.80 : base * 1.20);
                });
            });
            ov.querySelector('#pro-wl-mob-save').addEventListener('click', () => {
                const next = loadWatchlist().map(x => {
                    if (x.code !== cd) return x;
                    return {
                        ...x,
                        avgPrice: Number(ov.querySelector('[data-mwe="avgPrice"]')?.value || 0),
                        qty: Number(ov.querySelector('[data-mwe="qty"]')?.value || 0),
                        targetPrice: Number(ov.querySelector('[data-mwe="targetPrice"]')?.value || 0),
                        stopPrice: Number(ov.querySelector('[data-mwe="stopPrice"]')?.value || 0),
                        memo: String(ov.querySelector('[data-mwe="memo"]')?.value || '').trim()
                    };
                });
                proState.editingWatchCode = null;
                saveWatchlist(next);
                try {
                    delete proState.alertedStates[cd];
                    delete proState.alertedStates[`${getProKstTodayIso()}:${cd}`];
                    if (typeof loadAlertStates === 'function' && typeof saveAlertStates === 'function') {
                        const persisted = loadAlertStates();
                        delete persisted[cd];
                        delete persisted[String(cd).toUpperCase()];
                        delete persisted[`${getProKstTodayIso()}:${cd}`];
                        saveAlertStates(persisted);
                    }
                } catch (e) {}
                closeSheet();
                showProToast('✅ 워치리스트 항목이 저장되었습니다.');
                renderWatchlistView(container, false);
            });
        };

        container.querySelectorAll('[data-wl-edit]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-wl-edit');
                if (window.innerWidth <= 768) {
                    openMobileWatchlistEditSheet(cd);
                    return;
                }
                proState.editingWatchCode = cd;
                renderWatchlistView(container, false);
            });
        });
        container.querySelectorAll('[data-wl-cancel-edit]').forEach(btn => {
            btn.addEventListener('click', () => {
                proState.editingWatchCode = null;
                renderWatchlistView(container, false);
            });
        });
        container.querySelectorAll('[data-wl-save-edit]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-wl-save-edit');
                const tr = btn.closest('tr');
                if (!tr) return;
                const next = loadWatchlist().map(x => {
                    if (x.code !== cd) return x;
                    return {
                        ...x,
                        avgPrice: Number(tr.querySelector('[data-wle="avgPrice"]')?.value || 0),
                        qty: Number(tr.querySelector('[data-wle="qty"]')?.value || 0),
                        targetPrice: Number(tr.querySelector('[data-wle="targetPrice"]')?.value || 0),
                        stopPrice: Number(tr.querySelector('[data-wle="stopPrice"]')?.value || 0),
                        memo: String(tr.querySelector('[data-wle="memo"]')?.value || '').trim()
                    };
                });
                proState.editingWatchCode = null;
                saveWatchlist(next);
                try {
                    delete proState.alertedStates[cd];
                    delete proState.alertedStates[`${getProKstTodayIso()}:${cd}`];
                    const persistedAlerts = loadAlertStates();
                    if (persistedAlerts && Object.prototype.hasOwnProperty.call(persistedAlerts, cd)) {
                        delete persistedAlerts[cd];
                        saveAlertStates(persistedAlerts);
                    }
                } catch (e) {}
                showProToast('✅ 워치리스트 항목이 수정되었습니다.');
                renderWatchlistView(container, false);
            });
        });
        container.querySelectorAll('[data-wl-avg]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-wl-avg');
                const it = list.find(x => x.code === cd);
                if (!it) return;
                try {
                    const prev = JSON.parse(localStorage.getItem('dajavata_calc_suite_v1') || '{}');
                    const avgObj = prev.avg || {};
                    avgObj.currency = isUsStockCode(cd) ? 'USD' : 'KRW';
                    avgObj.curPrice = Number(it.avgPrice || it.lastPrice || 0);
                    avgObj.curQty = Number(it.qty || 10);
                    avgObj.stages = [{ price: Number(it.lastPrice || it.avgPrice || 0), qty: Math.max(1, Number(it.qty || 10)) }];
                    localStorage.setItem('dajavata_calc_suite_v1', JSON.stringify({ ...prev, avg: avgObj }));
                } catch (e) {}
                if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                    Promise.resolve(window.TraderRoom.navigate('trader-calc')).then(() => {
                        let tries = 20;
                        const clickAvg = () => {
                            const aBtn = document.querySelector('#dj-calc-tabs [data-ctab="avg"]');
                            if (aBtn) { aBtn.click(); return; }
                            if (tries-- > 0) setTimeout(clickAvg, 80);
                        };
                        clickAvg();
                    });
                }
            });
        });
        container.querySelectorAll('[data-wl-journal]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-wl-journal');
                const it = list.find(x => x.code === cd);
                if (!it || !window.TraderRoom || typeof window.TraderRoom.navigate !== 'function') return;
                const isCr = String(cd || '').toUpperCase().startsWith('KRW-');
                const isUs = !isCr && isUsStockCode(cd);
                const resolvedKrMkt = isCr
                    ? 'UPBIT KRW'
                    : (isUs
                        ? 'US Equity'
                        : (((typeof window.dajavataResolveStockMeta === 'function' ? window.dajavataResolveStockMeta(cd)?.market : '') || ((Array.isArray(window.allStocks) && window.allStocks.find(s => s && String(s.code || '').toUpperCase() === cd)) || {}).market) || 'KOSPI'));
                window.TraderRoom.navigate('trader-journal', {
                    action: 'newFromPlan',
                    plan: {
                        stockCode: cd,
                        stockName: it.name || cd,
                        market: resolvedKrMkt,
                        direction: it.direction || 'Long',
                        entryPrice: Number(it.avgPrice || it.lastPrice || 0),
                        exitPrice: Number(it.lastPrice || it.avgPrice || 0),
                        stopLoss: Number(it.stopPrice || 0),
                        shares: Number(it.qty || 0),
                        setup: it.memo || '워치리스트 청산'
                    }
                });
            });
        });

        container.querySelectorAll('[data-pro-thesis-code]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-pro-thesis-code');
                const nm = btn.getAttribute('data-pro-thesis-name') || cd;
                const it = list.find(x => x.code === cd);
                DajavataThesisChecks.openEditorModal(cd, nm, () => {
                    const latest = loadWatchlist();
                    if (!updateWatchlistPartial(container, latest)) {
                        renderWatchlistView(container, false);
                    }
                }, it ? { code: cd, name: nm, current_price: it.lastPrice, lastPrice: it.lastPrice } : null);
            });
        });

        container.querySelectorAll('[data-wl-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-wl-del');
                const next = loadWatchlist().filter(x => x.code !== cd);
                // [v153 P1-17] Clear daily alertedStates & persistedAlerts on delete so re-added stocks trigger alerts cleanly
                try {
                    const todayKey = getProKstTodayIso();
                    const uCd = String(cd || '').toUpperCase();
                    if (proState.alertedStates) {
                        delete proState.alertedStates[`${todayKey}:${cd}`];
                        delete proState.alertedStates[`${todayKey}:${uCd}`];
                    }
                    const persisted = loadAlertStates();
                    if (persisted && (cd in persisted || uCd in persisted)) {
                        delete persisted[cd];
                        delete persisted[uCd];
                        saveAlertStates(persisted);
                    }
                    // [v217 P2] Prune deleted symbol from watchlist section mapping
                    const secCfg = loadWlSections();
                    if (secCfg && secCfg.map && (cd in secCfg.map || uCd in secCfg.map)) {
                        delete secCfg.map[cd];
                        delete secCfg.map[uCd];
                        saveWlSections(secCfg);
                    }
                } catch (e) {}
                if (proState.compareBasket) {
                    proState.compareBasket.delete(String(cd || '').trim().toUpperCase());
                    renderProCompareBasketBar();
                }
                saveWatchlist(next);
                syncWlCryptoWs();
                renderWatchlistView(container, false);
            });
        });
    }

    function bindWatchlistInsightsActions(container, list) {
        if (!container) return;
        const summaryPill = container.querySelector('#pro-wl-thesis-summary-pill');
        if (summaryPill) {
            summaryPill.addEventListener('click', () => {
                const evalAll = DajavataThesisChecks.evaluateAll(list.map(x => x.code));
                if (evalAll.triggeredCount > 0 || proState.watchlistOnlyTriggered) {
                    proState.watchlistOnlyTriggered = !proState.watchlistOnlyTriggered;
                    if (!updateWatchlistPartial(container, loadWatchlist())) {
                        renderWatchlistView(container, false);
                    }
                } else if (list.length > 0) {
                    const targetCode = evalAll.checkedCodes[0] || list[0].code;
                    const found = list.find(x => String(x.code).toUpperCase() === String(targetCode).toUpperCase()) || list[0];
                    DajavataThesisChecks.openEditorModal(found.code, found.name, () => {
                        if (!updateWatchlistPartial(container, loadWatchlist())) {
                            renderWatchlistView(container, false);
                        }
                    }, found);
                }
            });
        }
        container.querySelectorAll('[data-pro-th-open-trig]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-pro-th-open-trig');
                const found = list.find(x => String(x.code).toUpperCase() === String(cd).toUpperCase());
                DajavataThesisChecks.openEditorModal(cd, found ? found.name : cd, () => {
                    if (!updateWatchlistPartial(container, loadWatchlist())) {
                        renderWatchlistView(container, false);
                    }
                }, found || null);
            });
        });
        const capSel = container.querySelector('#pro-wl-theme-cap-sel');
        if (capSel) {
            capSel.addEventListener('change', () => {
                const v = Number(capSel.value);
                if ([30, 40, 50, 60].includes(v)) {
                    try { localStorage.setItem(THEME_CAP_KEY, String(v)); } catch (e) {}
                    try {
                        window.dispatchEvent(new CustomEvent('dajavata:theme-cap-updated', { detail: { cap: v, source: 'watchlist' } }));
                    } catch (e) {}
                    const insEl = container.querySelector('#pro-wl-insights-slot');
                    if (insEl) {
                        insEl.innerHTML = buildWatchlistInsightsHtml(loadWatchlist());
                        bindWatchlistInsightsActions(container, loadWatchlist());
                    }
                }
            });
        }
        container.querySelectorAll('[data-pro-ov-code]').forEach(chip => {
            chip.addEventListener('click', () => {
                const cd = chip.getAttribute('data-pro-ov-code');
                const nm = chip.getAttribute('data-pro-ov-name') || cd;
                const found = (window.allStocks || []).find(s => String(s.code).toUpperCase() === String(cd).toUpperCase())
                    || list.find(x => String(x.code).toUpperCase() === String(cd).toUpperCase())
                    || { code: cd, name: nm };
                openStockBriefingOrScanner(found);
            });
        });
    }

    function buildWatchlistInsightsHtml(list) {
        if (!Array.isArray(list) || list.length === 0) return '';

        // 1. 보유/감시 종목 섹터 비중 및 편중도 계산 (MainHome 업종 트리 기반)
        const trees = (window.MainHome && typeof window.MainHome.getSectorTrees === 'function')
            ? window.MainHome.getSectorTrees()
            : { kr: [], us: [] };
        const codeToSector = new Map();
        (trees.kr || []).forEach(sec => (sec.stocks || []).forEach(st => codeToSector.set(String(st.code).toUpperCase(), sec.sector)));
        (trees.us || []).forEach(sec => (sec.stocks || []).forEach(st => codeToSector.set(String(st.code).toUpperCase(), sec.sector)));

        const liveFx = getLiveUsdKrw();
        const hasPositions = list.some(it => Number(it.qty || 0) > 0 && Number(it.lastPrice || it.avgPrice || 0) > 0);
        const secWeights = new Map();
        let totalW = 0;
        list.forEach(it => {
            const cd = String(it.code || '').toUpperCase();
            const isUs = isUsStockCode(cd);
            const isCrypto = cd.startsWith('KRW-');
            const sec = codeToSector.get(cd) || (isCrypto ? '크립토 (UPBIT)' : (isUs ? '미국 기타 섹터' : '국내 기타 업종'));
            const w = hasPositions
                ? (Number(it.qty || 0) > 0 ? Number(it.lastPrice || it.avgPrice || 1) * Number(it.qty) * (isUs ? liveFx : 1) : 0)
                : 1;
            if (w > 0) {
                secWeights.set(sec, (secWeights.get(sec) || 0) + w);
                totalW += w;
            }
        });

        const secList = Array.from(secWeights.entries())
            .map(([sector, val]) => ({ sector, pct: totalW > 0 ? (val / totalW) * 100 : 0 }))
            .sort((a, b) => b.pct - a.pct);
        const topSec = secList[0];
        const isConcentrated = list.length >= 2 && topSec && topSec.pct >= 60;
        const barColors = ['#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899', '#64748b'];

        // 2. quant_hub_cache.json 캘린더에서 워치리스트 종목의 다가오는 실적발표/배당락 일정 자동 매칭 (KST 자정 기준)
        const watchSet = new Set(list.map(x => String(x.code || '').toUpperCase()));
        const watchNameMap = new Map(list.map(x => [String(x.code || '').toUpperCase(), x.name || x.code]));
        const todayMs = new Date(`${getProKstTodayIso()}T00:00:00+09:00`).getTime();
        const upcoming = [];
        const seenEv = new Set();

        const scanArr = (arr, kindLabel, badgeColor) => {
            if (!Array.isArray(arr)) return;
            arr.forEach(ev => {
                const sym = String(ev.symbol || ev.ticker || ev.code || ev.s || '').trim().toUpperCase();
                if (!sym || !watchSet.has(sym)) return;
                const dtStr = String(ev.date || ev.d || ev.exDate || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return;
                const dtObjMs = new Date(`${dtStr}T00:00:00+09:00`).getTime();
                const diffDays = Math.round((dtObjMs - todayMs) / 86400000);
                if (diffDays < 0 || diffDays > 60) return;
                const key = `${sym}_${kindLabel}_${dtStr}`;
                if (seenEv.has(key)) return;
                seenEv.add(key);
                upcoming.push({
                    sym,
                    name: watchNameMap.get(sym) || sym,
                    kind: kindLabel,
                    date: dtStr,
                    diffDays,
                    color: badgeColor
                });
            });
        };

        const collectEventsFromMonth = (mObj) => {
            if (!mObj || typeof mObj !== 'object') return;
            if (mObj.earnings && typeof mObj.earnings === 'object' && !Array.isArray(mObj.earnings)) {
                Object.entries(mObj.earnings).forEach(([dt, arr]) => {
                    if (Array.isArray(arr)) scanArr(arr.map(x => ({ ...x, date: x.date || dt })), '실적발표', '#38bdf8');
                });
            } else {
                scanArr(mObj.earnings, '실적발표', '#38bdf8');
            }
            if (mObj.dividends && typeof mObj.dividends === 'object' && !Array.isArray(mObj.dividends)) {
                Object.entries(mObj.dividends).forEach(([dt, arr]) => {
                    if (Array.isArray(arr)) scanArr(arr.map(x => ({ ...x, date: x.date || dt })), '배당락', '#34d399');
                });
            } else {
                scanArr(mObj.dividends, '배당락', '#34d399');
            }
        };

        const _qhCat = window._dajavataQuantHubCache || proState.quantCache;
        const cal = _qhCat && _qhCat.calendar;
        if (cal) {
            // 실제 quant_hub_cache.json 스키마: cal.months[YYYY-MM].{earnings, dividends}, cal.us_earnings 및 하위 호환(cal.us/cal.kr) 모두 조회
            if (cal.months && typeof cal.months === 'object') {
                Object.values(cal.months).forEach(collectEventsFromMonth);
            }
            if (Array.isArray(cal.us_earnings)) scanArr(cal.us_earnings, '실적발표', '#38bdf8');
            if (Array.isArray(cal.us_dividends)) scanArr(cal.us_dividends, '배당락', '#34d399');
            ['us', 'kr'].forEach(mk => {
                const sub = cal[mk];
                if (!sub) return;
                collectEventsFromMonth(sub);
                if (sub.months && typeof sub.months === 'object') {
                    Object.values(sub.months).forEach(collectEventsFromMonth);
                }
            });
        }
        // [v242 S03] Also populate upcoming[] with D-60 lockup entries (SEIBro confirmed + IPO upcomingEstimated) so #pro-wl-catalyst-radar D-14 counter is accurate
        try {
            const lkEntries = (typeof getCombinedLockupEntries === 'function')
                ? getCombinedLockupEntries(window._dajavataMarketNoteCache)
                : [];
            const watchNameLowerSet = new Set(list.map(x => String(x.name || '').trim().toLowerCase()).filter(Boolean));
            const nameToSym = new Map(list.map(x => [String(x.name || '').trim().toLowerCase(), String(x.code || '').toUpperCase()]));
            lkEntries.forEach(lk => {
                if (!lk) return;
                const cdUp = String(lk.code || '').trim().toUpperCase();
                const nmLo = String(lk.name || '').trim().toLowerCase();
                const matchedSym = (cdUp && watchSet.has(cdUp)) ? cdUp : ((nmLo && watchNameLowerSet.has(nmLo)) ? nameToSym.get(nmLo) : '');
                if (!matchedSym) return;
                const dtStr = String(lk.date || lk.releaseDate || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return;
                const dtObjMs = new Date(`${dtStr}T00:00:00+09:00`).getTime();
                const diffDays = Math.round((dtObjMs - todayMs) / 86400000);
                if (diffDays < 0 || diffDays > 60) return;
                const kindLabel = lk.isEstimated ? '의무보유(추정)' : '의무보유 해제';
                const key = `${matchedSym}_lockup_${dtStr}`;
                if (seenEv.has(key)) return;
                seenEv.add(key);
                upcoming.push({
                    sym: matchedSym,
                    name: watchNameMap.get(matchedSym) || lk.name || matchedSym,
                    kind: kindLabel,
                    date: dtStr,
                    diffDays,
                    color: '#f59e0b'
                });
            });
        } catch (e) {}
        upcoming.sort((a, b) => a.diffDays - b.diffDays);

        // 1.5 총 계좌 오픈 리스크 (Portfolio Heat) 계산 (KRW + USD*FX 합산 총자본 및 Long/Short 방향 반영)
        let openRiskKrw = 0, noStopCnt = 0, capKrw = 0, maxHeatPct = 5.0;
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            const prof = (tdb && tdb.profile) || {};
            // [v241 V11] Unified strict nullish capital calculation matching Trader Room & /heat
            const parseCapField = (val, defVal) => {
                if (val === undefined || val === null || val === '') return defVal;
                const n = Number(val);
                return Number.isFinite(n) && n >= 0 ? n : defVal;
            };
            capKrw = parseCapField(prof.accountBalance, 10000000) + parseCapField(prof.usdAccountBalance, 10000) * liveFx;
            maxHeatPct = Number(prof.maxHeatPct) || 5.0;
        } catch (e) {}
        list.forEach(it => {
            const qty = Number(it.qty || 0), avg = Number(it.avgPrice || 0), sl = Number(it.stopPrice || 0);
            if (qty > 0 && avg > 0) {
                const isUs = isUsStockCode(it.code);
                const isShort = it.direction === 'Short';
                if (isShort) {
                    if (sl > avg) openRiskKrw += (sl - avg) * qty * (isUs ? liveFx : 1);
                    else if (!(sl > 0)) noStopCnt++;
                } else {
                    if (sl > 0 && sl < avg) openRiskKrw += (avg - sl) * qty * (isUs ? liveFx : 1);
                    else if (!(sl > 0)) noStopCnt++;
                }
            }
        });
        const heatPct = capKrw > 0 ? (openRiskKrw / capKrw) * 100 : 0;

        // 3. 0-LLM 투자 논리·킬스위치 요약 (Feature #2)
        const thesisSummary = DajavataThesisChecks.evaluateAll(list.map(x => x.code));
        const trigItems = thesisSummary.triggeredCodes.map(cd => {
            const found = list.find(x => String(x.code).toUpperCase() === cd);
            return { code: cd, name: (found && found.name) || cd, cnt: thesisSummary.byCode[cd]?.triggeredCount || 0 };
        });

        // 4. 숨은 테마 중복 노출 X-Ray & US 섹터 집중 한도 경고 (Feature #5 + H-09)
        const capPct = getThemeCapPct();
        const ovData = computeWatchlistThemeOverlap(list);
        const overCapThemes = ovData.items.filter(t => t.pct > capPct);
        const usSectors = Array.isArray(ovData.usSectors) ? ovData.usSectors : [];
        const overCapUsSectors = usSectors.filter(s => s.pct > capPct);
        const totalOverCap = overCapThemes.length + overCapUsSectors.length;
        const themeOverlapHtml = `
            <div class="pro-card pro-theme-overlap-box" id="pro-wl-theme-overlap-box">
                <div class="pro-ov-head">
                    <div class="pro-ov-title-group">
                        <strong class="pro-strong-title" style="font-size:12.5px;">🕸️ 숨은 테마·섹터 중복 노출 X-Ray (${ovData.hasPositions ? '평가금액 비중' : '동일비중'} · 한·미 교차)</strong>
                        ${!ovData.loaded && ovData.krCount > 0
                            ? `<span class="pro-muted" style="font-size:11px;">테마 DB 동기화 중...</span>`
                            : (totalOverCap > 0
                                ? `<span class="pro-sec-warn">⚠️ 집중 한도(${capPct}%) 초과 ${totalOverCap}건</span>`
                                : `<span class="pro-sec-ok">✓ 집중 한도(${capPct}%) 이내</span>`)}
                    </div>
                    <div class="pro-ov-controls">
                        <label for="pro-wl-theme-cap-sel" class="pro-muted" style="font-size:11px;">한도:</label>
                        <select id="pro-wl-theme-cap-sel" class="pro-select pro-ov-cap-sel" title="단일 테마·섹터 최대 허용 집중 한도">
                            ${[30, 40, 50, 60].map(v => `<option value="${v}" ${capPct === v ? 'selected' : ''}>${v}%</option>`).join('')}
                        </select>
                        <button type="button" id="pro-wl-thesis-summary-pill" class="pro-th-summary-pill ${thesisSummary.triggeredCount > 0 ? 'trig' : (thesisSummary.clearCount > 0 ? 'clear' : '')} ${proState.watchlistOnlyTriggered ? 'filtering' : ''}" title="클릭해 킬스위치 발동 종목 필터링 또는 논리 편집 열기">
                            🛡️ 논리 점검: Clear ${thesisSummary.clearCount} · Triggered ${thesisSummary.triggeredCount}${proState.watchlistOnlyTriggered ? ' (필터 중)' : ''}
                        </button>
                    </div>
                </div>
                ${trigItems.length > 0 ? `
                    <div class="pro-th-trig-strip">
                        <span class="pro-th-trig-lbl">🚨 킬스위치 발동:</span>
                        ${trigItems.slice(0, 6).map(t => `<button type="button" class="pro-th-trig-chip" data-pro-th-open-trig="${esc(t.code)}">${esc(t.name)} (${t.cnt}건)</button>`).join('')}
                    </div>
                ` : ''}
                ${ovData.krCount > 0 ? (!ovData.loaded ? `
                    <div class="pro-muted" style="font-size:12px; padding-top:4px;">네이버 265개 테마 구성종목 데이터를 불러오는 중입니다.</div>
                ` : (ovData.items.length === 0 ? `
                    <div class="pro-muted" style="font-size:12px; padding-top:4px;">국내 테마 분류에 매칭된 감시 종목이 아직 없습니다. (국장 종목 2개 이상 등록 시 중복 노출이 자동 탐지됩니다)</div>
                ` : `
                    <div class="pro-ov-subhead">🇰🇷 국내 테마 중복 노출 (${ovData.hasPositions ? 'KR 평가금액 비중' : 'KR 동일비중'})</div>
                    <div class="pro-ov-list">
                        ${ovData.items.map(t => {
                            const over = t.pct > capPct;
                            const pctClamp = Math.min(100, Math.max(0, t.pct));
                            return `
                                <div class="pro-ov-row ${over ? 'over' : ''}">
                                    <div class="pro-ov-row-top">
                                        <span class="pro-ov-tname">
                                            #${esc(t.themeName)}
                                            <small class="pro-muted">(${t.count}종목${t.isOverlap ? ' 중복' : ''})</small>
                                        </span>
                                        <span class="pro-ov-pct-wrap">
                                            <strong class="${over ? 'pro-ov-pct-warn' : 'pro-strong-title'}">${t.pct.toFixed(1)}%</strong>
                                            ${over ? `<span class="pro-sec-warn">⚠️ 한도 초과</span>` : ''}
                                        </span>
                                    </div>
                                    <div class="pro-ov-bar-track">
                                        <div class="pro-ov-bar-fill ${over ? 'over' : ''}" style="width:${pctClamp.toFixed(1)}%;"></div>
                                    </div>
                                    <div class="pro-ov-members">
                                        ${t.members.map(m => `<button type="button" class="pro-ov-member-chip" data-pro-ov-code="${esc(m.code)}" data-pro-ov-name="${esc(m.name)}">${esc(m.name)}</button>`).join('')}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                `)) : ''}
                ${usSectors.length > 0 ? `
                    <div class="pro-ov-subhead">🇺🇸 미국 섹터 집중도 (${ovData.usHasPositions ? 'US 평가금액 비중' : 'US 동일비중'} · ${ovData.usCount}종목)</div>
                    <div class="pro-ov-list">
                        ${usSectors.map(s => {
                            const over = s.pct > capPct;
                            const pctClamp = Math.min(100, Math.max(0, s.pct));
                            return `
                                <div class="pro-ov-row ${over ? 'over' : ''}">
                                    <div class="pro-ov-row-top">
                                        <span class="pro-ov-tname">
                                            ${esc(s.sectorName)}
                                            <small class="pro-muted">(${s.count}종목${s.isOverlap ? ' 중복' : ''})</small>
                                        </span>
                                        <span class="pro-ov-pct-wrap">
                                            <strong class="${over ? 'pro-ov-pct-warn' : 'pro-strong-title'}">${s.pct.toFixed(1)}%</strong>
                                            ${over ? `<span class="pro-sec-warn">⚠️ 한도 초과</span>` : ''}
                                        </span>
                                    </div>
                                    <div class="pro-ov-bar-track">
                                        <div class="pro-ov-bar-fill ${over ? 'over' : ''}" style="width:${pctClamp.toFixed(1)}%;"></div>
                                    </div>
                                    <div class="pro-ov-members">
                                        ${s.members.map(m => `<button type="button" class="pro-ov-member-chip" data-pro-ov-code="${esc(m.code)}" data-pro-ov-name="${esc(m.name)}">${esc(m.name)}</button>`).join('')}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                ` : ''}
            </div>
        `;

        return `
            <div class="pro-card" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(270px, 100%), 1fr)); gap:14px; padding:12px 14px;">
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px; flex-wrap:wrap;">
                        <strong class="pro-strong-title" style="font-size:12.5px;"><i class="ph-fill ph-fire" style="color:#f59e0b;"></i> 총 계좌 오픈 리스크 (Portfolio Heat)</strong>
                        <span class="${heatPct >= maxHeatPct ? 'pro-sec-warn' : 'pro-sec-ok'}">${heatPct >= maxHeatPct ? `⚠️ ${heatPct.toFixed(1)}% / 한도 ${maxHeatPct}% 초과` : (capKrw > 0 ? `✓ ${heatPct.toFixed(1)}% / 한도 ${maxHeatPct}%` : '자본금 미설정')}</span>
                    </div>
                    <div class="pro-muted" style="font-size:12px; line-height:1.5;">
                        보유 전 종목 동시 손절 시 예상 손실: <strong class="pro-strong-title">${fmtNum(Math.round(openRiskKrw))}원</strong>
                        ${noStopCnt > 0 ? `<div class="pro-sec-warn" style="display:inline-block; margin-top:4px;">⚠️ 손절가 미설정 보유 ${noStopCnt}종목</div>` : ''}
                    </div>
                </div>
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px; flex-wrap:wrap;">
                        <strong class="pro-strong-title" style="font-size:12.5px;"><i class="ph-fill ph-chart-pie-slice" style="color:#38bdf8;"></i> 포트폴리오 업종 비중 (${hasPositions ? '평가금액 기준' : '종목수 기준'})</strong>
                        ${isConcentrated ? `<span class="pro-sec-warn">⚠️ ${esc(topSec.sector)} ${topSec.pct.toFixed(0)}% 집중 주의</span>` : `<span class="pro-sec-ok">✓ 업종 분산 양호</span>`}
                    </div>
                    <div style="display:flex; height:10px; border-radius:999px; overflow:hidden; background:rgba(148,163,184,0.15); margin-bottom:8px;">
                        ${secList.slice(0, 6).map((s, i) => `<div title="${esc(s.sector)} ${s.pct.toFixed(1)}%" style="width:${s.pct.toFixed(1)}%; background:${barColors[i % barColors.length]};"></div>`).join('')}
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:6px;">
                        ${secList.slice(0, 5).map((s, i) => `
                            <span class="pro-muted" style="display:inline-flex; align-items:center; gap:5px; font-size:11px; background:rgba(148,163,184,0.1); padding:2px 8px; border-radius:5px;">
                                <span style="width:7px; height:7px; border-radius:50%; background:${barColors[i % barColors.length]};"></span>
                                <span>${esc(s.sector)} <b>${s.pct.toFixed(0)}%</b></span>
                            </span>
                        `).join('')}
                    </div>
                </div>

                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:6px; flex-wrap:wrap;">
                        <strong class="pro-strong-title" style="font-size:12.5px;"><i class="ph-fill ph-calendar-check" style="color:#fbbf24;"></i> 내 관심종목 촉매 통합 레이더 (60일)</strong>
                        ${(() => {
                            // [v241 UP241-06] Compact 1-line holdings catalyst radar counter (D-14 lockups + earnings + matched news)
                            const lk14 = upcoming.filter(ev => ev.kind && ev.kind.includes('의무보유') && ev.diffDays <= 14).length;
                            const ernCnt = upcoming.filter(ev => ev.kind && ev.kind.includes('실적')).length;
                            let nwCnt = 0;
                            try {
                                const nw = window._dajavataNewsWireCache;
                                const nwItems = Array.isArray(nw && nw.items) ? nw.items : [];
                                const wlCodes = new Set(list.map(x => String(x.code || '').toUpperCase()));
                                nwCnt = nwItems.filter(it => Array.isArray(it.tickers) && it.tickers.some(t => t && wlCodes.has(String(t.code || '').toUpperCase()))).length;
                            } catch (e) {}
                            return `<span id="pro-wl-catalyst-radar" class="pro-wl-catalyst-radar">🔓 D-14 보호예수 ${lk14} · 📅 실적 ${ernCnt} · ⚡ 속보 ${nwCnt}</span>`;
                        })()}
                    </div>
                    ${upcoming.length > 0 ? `
                        <div style="display:flex; flex-wrap:wrap; gap:6px;">
                            ${upcoming.slice(0, 6).map(ev => `
                                <span class="pro-upcoming-chip" data-ev-kind="${esc(ev.kind)}" style="--ev-clr:${ev.color};">
                                    ${ev.diffDays === 0 ? 'D-DAY' : `D-${ev.diffDays}`} · ${esc(ev.name)} ${esc(ev.kind)} (${esc(ev.date.slice(5))})
                                </span>
                            `).join('')}
                        </div>
                    ` : `<div style="font-size:12px; color:#64748b; padding-top:4px;">향후 60일 이내 등록된 실적발표·배당락 일정이 없습니다.</div>`}
                </div>
            </div>
            ${themeOverlapHtml}
        `;
    }

    function buildWatchlist14DayEventBannerHtml(list) {
        if (!Array.isArray(list) || list.length === 0) return '';
        const kstTodayMs = new Date(`${getProKstTodayIso()}T00:00:00+09:00`).getTime();
        const watchCodeSet = new Set();
        const watchNameSet = new Set();
        const nameByCode = new Map();
        list.forEach(it => {
            if (!it) return;
            const c = String(it.code || '').trim().toUpperCase();
            const n = String(it.name || it.code || '').trim();
            if (c) {
                watchCodeSet.add(c);
                nameByCode.set(c, n);
            }
            const nLow = n.toLowerCase();
            if (nLow.length >= 2 && /[가-힣]/.test(nLow)) watchNameSet.add(nLow);
        });

        const earnHits = [];
        const lockupHits = [];
        const seenEarn = new Set();
        const seenLock = new Set();

        const _qhBan = window._dajavataQuantHubCache || proState.quantCache;
        const qCal = _qhBan && _qhBan.calendar;
        if (qCal) {
            const earnPool = [];
            const pushEarnArr = (arr, fallbackDt = '') => {
                if (!Array.isArray(arr)) return;
                arr.forEach(e => {
                    if (e && typeof e === 'object') earnPool.push(fallbackDt && !e.date ? { ...e, date: fallbackDt } : e);
                });
            };
            pushEarnArr(qCal.us_earnings);
            if (qCal.months && typeof qCal.months === 'object') {
                Object.values(qCal.months).forEach(mo => {
                    if (!mo || typeof mo !== 'object') return;
                    if (Array.isArray(mo.earnings)) pushEarnArr(mo.earnings);
                    else if (mo.earnings && typeof mo.earnings === 'object') {
                        Object.entries(mo.earnings).forEach(([dt, arr]) => pushEarnArr(arr, dt));
                    }
                    pushEarnArr(mo.us_earnings);
                });
            }
            ['us', 'kr'].forEach(mk => {
                const sub = qCal[mk];
                if (!sub || typeof sub !== 'object') return;
                if (Array.isArray(sub.earnings)) pushEarnArr(sub.earnings);
            });

            earnPool.forEach(e => {
                const sym = String(e.symbol || e.ticker || e.code || e.s || '').trim().toUpperCase();
                if (!sym || !watchCodeSet.has(sym)) return;
                const dtStr = String(e.date || e.d || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return;
                const dDiff = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
                if (dDiff < 0 || dDiff > 14) return;
                const k = `${sym}|${dtStr}`;
                if (seenEarn.has(k)) return;
                seenEarn.add(k);
                earnHits.push({ type: 'earn', code: sym, name: nameByCode.get(sym) || e.name || sym, date: dtStr, dDiff });
            });
        }

        const mn = window._dajavataMarketNoteCache;
        const allLockupsBanner = getCombinedLockupEntries(mn);
        if (allLockupsBanner) {
            allLockupsBanner.forEach(x => {
                if (!x) return;
                const xCode = String(x.code || '').trim().toUpperCase();
                const xName = String(x.name || x.stockName || '').trim();
                const xNameLow = xName.toLowerCase();
                const matched = (xCode && watchCodeSet.has(xCode)) || (xNameLow.length >= 2 && watchNameSet.has(xNameLow));
                if (!matched) return;
                const dtStr = String(x.date || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return;
                const dDiff = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
                if (dDiff < 0 || dDiff > 14) return;
                const k = `${xCode || xNameLow}|${dtStr}`;
                if (seenLock.has(k)) return;
                seenLock.add(k);
                lockupHits.push({ type: 'lockup', code: xCode, name: (xCode && nameByCode.get(xCode)) || xName || xCode, date: dtStr, dDiff, isEstimated: !!x.isEstimated });
            });
        }

        if (earnHits.length === 0 && lockupHits.length === 0) return '';

        const summaryParts = [];
        if (earnHits.length > 0) summaryParts.push(`실적 ${earnHits.length}건`);
        if (lockupHits.length > 0) summaryParts.push(`SEIBro 의무보유 해제 ${lockupHits.length}건`);
        const allChips = [...earnHits, ...lockupHits].sort((a, b) => a.dDiff - b.dDiff).slice(0, 6);

        return `
            <div class="pro-wl-event-risk-banner" id="pro-wl-event-risk-banner" role="status">
                <div class="pro-ev-risk-lead">
                    <span>⚠️ 향후 14일 보유·관심 이벤트:</span>
                    <strong>${esc(summaryParts.join(' · '))}</strong>
                </div>
                <div class="pro-ev-risk-chips">
                    ${allChips.map(ev => `
                        <button type="button" class="pro-ev-risk-chip ${ev.type === 'lockup' ? 'lockup' : 'earn'}" data-pro-ev-jump="${ev.type === 'lockup' ? 'lockup' : 'calendar'}" title="${esc(ev.date)}">
                            ${ev.type === 'lockup' ? '🔓' : '📅'} ${esc(ev.name)} ${ev.type === 'lockup' ? '의무보유' : '실적'} ${ev.dDiff === 0 ? 'D-DAY' : `D-${ev.dDiff}`}
                        </button>
                    `).join('')}
                </div>
            </div>
        `;
    }

    function bindWatchlistEventRiskBanner(container) {
        if (!container) return;
        container.querySelectorAll('#pro-wl-event-risk-banner [data-pro-ev-jump]').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-pro-ev-jump');
                if (target === 'lockup' && window.MarketNote && typeof window.MarketNote.open === 'function') {
                    window.MarketNote.open('lockup');
                } else if (window.QuantHub && typeof window.QuantHub.navigate === 'function') {
                    window.QuantHub.navigate('quant-calendar');
                }
            });
        });
    }

    function updateWatchlistPartial(container, list) {
        if (proState.editingWatchCode) return true; // 인라인 편집 중 60초 폴링 덮어쓰기 방지
        // [v231 P2-13] Defer DOM replacement while user is interacting with a section <select> dropdown
        if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('pro-wl-sec-sel')) {
            return true;
        }
        const kpiEl = container.querySelector('#pro-wl-kpi-grid');
        const tbodyEl = container.querySelector('#pro-wl-tbody');
        if (!kpiEl || !tbodyEl) return false;
        const krwTogBtn = container.querySelector('#pro-wl-krw-toggle');
        if (krwTogBtn && proState.wlShowKrwEquiv && Number(proState.wlUsdKrwRate) > 500) {
            krwTogBtn.textContent = `💱 원화 환산 ON (${Math.round(Number(proState.wlUsdKrwRate)).toLocaleString()}원)`;
        }
        const { kpiHtml, rowsHtml } = buildWatchlistKpiAndRows(list);
        const evBannerSlot = container.querySelector('#pro-wl-event-risk-slot');
        if (evBannerSlot) {
            evBannerSlot.innerHTML = buildWatchlist14DayEventBannerHtml(list);
        }
        kpiEl.innerHTML = kpiHtml;
        tbodyEl.innerHTML = rowsHtml;
        // [v231 P2-13] Keep Advanced Perf/Val tab prices & 1D % live in-place when active
        if (proState.wlViewTab && proState.wlViewTab !== 'overview') {
            const advBody = container.querySelector('#pro-wl-adv-wrap tbody');
            if (advBody) {
                const byCode = new Map((list || []).map(x => [String(x && x.code || '').toUpperCase(), x]));
                const fxLive = Number(proState.wlUsdKrwRate || getLiveUsdKrw());
                advBody.querySelectorAll('tr[data-stock-code]').forEach(tr => {
                    const cd = String(tr.getAttribute('data-stock-code') || '').toUpperCase();
                    const it = byCode.get(cd);
                    if (!it) return;
                    const tds = tr.querySelectorAll('td');
                    const px = Number(it.lastPrice || 0);
                    const d1 = Number(it.lastDay1 || 0);
                    const isUsAdv = isUsStockCode(cd);
                    const isCrAdv = cd.startsWith('KRW-');
                    const pxStr = px > 0
                        ? (isUsAdv ? `$${fmtNum(px, px < 1 ? 4 : 2)}` : (isCrAdv && px < 1000 ? `${px.toFixed(px < 0.1 ? 5 : (px < 10 ? 4 : 2))}원` : `${fmtNum(px)}원`))
                        : '-';
                    if (tds[1]) {
                        const krwSub = (isUsAdv && proState.wlShowKrwEquiv && px > 0 && fxLive > 500)
                            ? `<div class="pro-muted" style="font-size:10.5px;">≈${Math.round(px * fxLive).toLocaleString('ko-KR')}원</div>` : '';
                        tds[1].innerHTML = `<b>${esc(pxStr)}</b>${krwSub}`;
                    }
                    if (proState.wlViewTab === 'perf' && tds[2]) {
                        tds[2].className = `right ${d1 >= 0 ? 'pro-pos' : 'pro-neg'}`;
                        tds[2].innerHTML = `<b>${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%</b>`;
                    }
                });
            }
        }
        // [v206 P1-6] Re-apply active Watchlist section filter after partial live refresh via data-wl-sec
        const activeSecNow = proState.wlActiveSection || 'ALL';
        if (activeSecNow !== 'ALL') {
            const targetSec = activeSecNow === '__UNASSIGNED__' ? '' : activeSecNow;
            tbodyEl.querySelectorAll('tr[data-wl-sec]').forEach(tr => {
                const rowSec = tr.getAttribute('data-wl-sec') || '';
                tr.style.display = (rowSec === targetSec) ? '' : 'none';
            });
        }
        const insEl = container.querySelector('#pro-wl-insights-slot');
        if (insEl) insEl.innerHTML = buildWatchlistInsightsHtml(list);
        const syncEl = container.querySelector('#pro-wl-sync-time');
        if (syncEl && proState.watchlistLastUpdated) {
            syncEl.textContent = `· 최근 동기화 ${proState.watchlistLastUpdated}`;
        }
        bindWatchlistEventRiskBanner(container);
        bindWatchlistInsightsActions(container, list);
        bindWatchlistRowActions(container, list);
        return true;
    }

    function lazyFetchMarketNoteForWatchlist() {
        if (window._dajavataMarketNoteCache || proState._marketNoteFetched) return;
        proState._marketNoteFetched = true;
        const cb = Math.floor(Date.now() / 120000);
        const mnReq = (window.DajavataMarketNoteBus && typeof window.DajavataMarketNoteBus.getOrFetch === 'function')
            ? window.DajavataMarketNoteBus.getOrFetch()
            : fetch(`data/market_note_cache.json?t=${cb}`, { cache: 'no-cache' }).then(res => (res && res.ok ? res.json() : null));
        mnReq
            .then(data => {
                if (!data || typeof data !== 'object') return;
                window._dajavataMarketNoteCache = data;
                const box = document.getElementById('pro-workspace-container');
                if (proState.activeView === 'pro-watchlist' && box && box.style.display !== 'none') {
                    const latest = loadWatchlist();
                    if (!updateWatchlistPartial(box, latest)) {
                        renderWatchlistView(box, false);
                    }
                }
            })
            .catch(() => {});
    }

    // [v234 UP-08 (Choice 3-A)] 워치리스트·스크리너 공용 2~4종목 비교 바스켓 플로팅 바 (추가 API 0건)
    function syncCompareBasketFromMap(sourceMap) {
        if (!proState.compareBasket) proState.compareBasket = new Map();
        proState.compareBasket.clear();
        if (sourceMap && typeof sourceMap.forEach === 'function') {
            let n = 0;
            sourceMap.forEach((st, cd) => {
                if (n >= 4) return;
                const up = String(cd || (st && st.code) || '').trim().toUpperCase();
                if (!up) return;
                proState.compareBasket.set(up, { code: up, name: (st && st.name) || up });
                n++;
            });
        }
        renderProCompareBasketBar();
    }

    function removeProCompareBasketBar() {
        const old = document.getElementById('pro-basket-bar');
        if (old) old.remove();
    }

    function renderProCompareBasketBar() {
        const box = document.getElementById('pro-workspace-container');
        if (!box || box.style.display === 'none') {
            removeProCompareBasketBar();
            return;
        }
        const basket = proState.compareBasket || new Map();
        const items = Array.from(basket.values()).slice(0, 4);
        if (items.length < 2) {
            removeProCompareBasketBar();
            return;
        }
        let bar = document.getElementById('pro-basket-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'pro-basket-bar';
            bar.className = 'pro-basket-bar';
            bar.setAttribute('role', 'region');
            bar.setAttribute('aria-label', '다종목 비교 바스켓');
            document.body.appendChild(bar);
        }
        bar.innerHTML = `
            <span style="font-weight:800;">🧺 ${items.length}종목 선택:</span>
            ${items.map(it => `<span class="pro-basket-chip">${esc(it.name || it.code)}</span>`).join('')}
            <button type="button" class="pro-btn sm primary" id="pro-basket-tv2-cmp">📊 4종목 비교</button>
            <button type="button" class="pro-btn sm" id="pro-basket-etf-cmp">📈 ETF 비교</button>
            <button type="button" class="pro-btn sm" id="pro-basket-xray">🧪 X-Ray</button>
            <button type="button" class="pro-btn sm" id="pro-basket-clear" aria-label="바스켓 선택 해제">✕</button>
        `;
        const codes = items.map(it => it.code);
        const first = items[0];

        bar.querySelector('#pro-basket-tv2-cmp').addEventListener('click', () => {
            removeProCompareBasketBar();
            const navSeqStart = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : Number(window._dajavataNavSeq || 0);
            // [v242 S22] Await ensureChartScannerLoaded BEFORE openStockInScanner so stub doesn't double-bump _dajavataNavSeq & self-abort
            const launchCmp = () => {
                if (Number(window._dajavataNavSeq || 0) !== navSeqStart) return;
                openStockInScanner(first.code, first.name || first.code);
                let tries = 0;
                const iv = setInterval(() => {
                    tries++;
                    if (Number(window._dajavataNavSeq || 0) !== navSeqStart) { clearInterval(iv); return; }
                    const scEl = document.getElementById('chart-scanner-container');
                    const scVis = !!(scEl && getComputedStyle(scEl).display !== 'none');
                    const st = window.ChartScanner && typeof window.ChartScanner.getState === 'function' ? window.ChartScanner.getState() : null;
                    const firstReady = !!(st && String(st.selectedStockCode || '').toUpperCase() === first.code && !st.isLoadingChart && Array.isArray(st.currentCandles) && st.currentCandles.length >= 10);
                    if (scVis && window.DajavataTvWave2 && typeof window.DajavataTvWave2.openMultiCmpModal === 'function' && (firstReady || tries >= 22)) {
                        clearInterval(iv);
                        window.DajavataTvWave2.openMultiCmpModal(codes);
                    } else if (tries >= 35) {
                        clearInterval(iv);
                    }
                }, 200);
            };
            if (typeof window.ensureChartScannerLoaded === 'function') {
                window.ensureChartScannerLoaded().then(launchCmp).catch(launchCmp);
            } else {
                launchCmp();
            }
        });

        bar.querySelector('#pro-basket-etf-cmp').addEventListener('click', () => {
            removeProCompareBasketBar();
            const navSeqStart = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : Number(window._dajavataNavSeq || 0);
            const isFirstUs = isUsStockCode(first.code);
            const navOpt = { market: isFirstUs ? 'US' : 'KR', compareTickers: codes.slice(0, 3) };
            const goEtf = () => {
                if (Number(window._dajavataNavSeq || 0) !== navSeqStart) return;
                if (window.QuantHub && typeof window.QuantHub.navigate === 'function') {
                    window.QuantHub.navigate('quant-etf-finder', navOpt);
                }
            };
            if (typeof window.ensureQuantHubLoaded === 'function') {
                window.ensureQuantHubLoaded().then(goEtf).catch(goEtf);
            } else {
                goEtf();
            }
        });

        bar.querySelector('#pro-basket-xray').addEventListener('click', () => {
            removeProCompareBasketBar();
            const navSeqStart = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : Number(window._dajavataNavSeq || 0);
            const eq = Math.floor(100 / items.length);
            const holdings = items.map((s, i) => ({
                code: s.code,
                name: s.name || s.code,
                weight: i === 0 ? (100 - eq * (items.length - 1)) : eq
            }));
            try {
                const prev = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
                localStorage.setItem('dajavata_xray_state_v1', JSON.stringify({ ...prev, userEdited: true, holdings }));
                window.dispatchEvent(new CustomEvent('dajavata:xray-updated', { detail: { source: 'pro-basket', count: holdings.length } }));
            } catch (e) {}
            const goXray = () => {
                if (Number(window._dajavataNavSeq || 0) !== navSeqStart) return;
                if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                    Promise.resolve(window.TraderRoom.navigate('trader-analytics')).then(() => {
                        let tries = 0;
                        const waitXray = setInterval(() => {
                            tries++;
                            if (Number(window._dajavataNavSeq || 0) !== navSeqStart) { clearInterval(waitXray); return; }
                            const xBtn = document.querySelector('#dj-analytics-tabs [data-atab="xray"]');
                            if (xBtn) { clearInterval(waitXray); xBtn.click(); }
                            else if (tries >= 25) clearInterval(waitXray);
                        }, 80);
                    }).catch(() => {});
                }
            };
            if (typeof window.ensureTraderRoomLoaded === 'function') {
                window.ensureTraderRoomLoaded().then(goXray).catch(goXray);
            } else {
                goXray();
            }
        });

        bar.querySelector('#pro-basket-clear').addEventListener('click', () => {
            if (proState.compareBasket) proState.compareBasket.clear();
            if (typeof proState._clearScreenerSelection === 'function') {
                try { proState._clearScreenerSelection(); } catch (e) {}
            }
            document.querySelectorAll('.pro-basket-chk, .pro-scr-chk').forEach(el => { el.checked = false; });
            removeProCompareBasketBar();
        });
    }

    async function renderWatchlistView(container, doLiveFetch = true) {
        const myRenderSeq = (proState._renderSeq = (proState._renderSeq || 0) + 1);
        document.title = '관심종목 워치리스트 | DAJAVATA(다자바타)';
        await Promise.all([ensureStocksLoaded(), ensureUsPoolLoaded()]);
        if (myRenderSeq !== proState._renderSeq || proState.activeView !== 'pro-watchlist' || !container || container.style.display === 'none') return;
        const _hasCalWl = !!(window._dajavataQuantHubCache && window._dajavataQuantHubCache.calendar && window._dajavataQuantHubCache.calendar.months && Object.keys(window._dajavataQuantHubCache.calendar.months).length > 0);
        if (!window._dajavataMarketNoteCache || !window._dajavataNewsWireCache || !window.globalThemeDetailsStore || Object.keys(window.globalThemeDetailsStore).length <= 20 || !_hasCalWl) {
            ensureIntelCaches({ need: ['marketNote', 'quantHub', 'calendar', 'newsWire', 'themeDetails'] });
        }
        const list = loadWatchlist();
        const { kpiHtml, rowsHtml } = buildWatchlistKpiAndRows(list);
        const eventRiskBannerHtml = buildWatchlist14DayEventBannerHtml(list);
        const notifPerm = (window.Notification && Notification.permission) || 'unsupported';

        container.innerHTML = `
            <div class="pro-header">
                <div>
                    <h2><i class="ph-fill ph-bell-ringing" style="color:#fbbf24;"></i> 실시간 워치리스트 · 목표가/손절가 알림 & 평가손익</h2>
                    <div class="pro-header-sub">
                        100% 로컬 저장(Local-First) · 60초 자동 실시간 시세 감시 <span id="pro-wl-sync-time">${proState.watchlistLastUpdated ? `· 최근 동기화 ${proState.watchlistLastUpdated}` : ''}</span>
                    </div>
                </div>
                <div class="pro-btn-row">
                    <button type="button" class="pro-btn primary" id="pro-wl-refresh"><i class="ph ph-arrows-clockwise"></i> 실시간 시세 즉시 갱신</button>
                    <button type="button" class="pro-btn" id="pro-btn-export-notes-md" title="종목별 메모·투자 논리·킬스위치 규칙을 Obsidian 호환 Markdown(.md) 파일로 일괄 내보내기"><i class="ph ph-file-md"></i> 📥 Obsidian .md</button>
                    <button type="button" class="pro-btn ${proState.watchlistSound ? 'success' : ''}" id="pro-wl-sound">
                        <i class="ph ${proState.watchlistSound ? 'ph-speaker-high' : 'ph-speaker-slash'}"></i> 알림음 ${proState.watchlistSound ? 'ON' : 'OFF'}
                    </button>
                    ${notifPerm !== 'unsupported' ? `
                        <button type="button" class="pro-btn ${notifPerm === 'granted' ? 'success' : ''}" id="pro-wl-notif">
                            <i class="ph ph-bell"></i> 브라우저 알림 ${notifPerm === 'granted' ? '허용됨' : '허용하기'}
                        </button>
                    ` : ''}
                </div>
            </div>

            <div id="pro-wl-event-risk-slot">${eventRiskBannerHtml}</div>

            <div class="pro-kpi-grid" id="pro-wl-kpi-grid">${kpiHtml}</div>

            <div id="pro-wl-insights-slot">${buildWatchlistInsightsHtml(list)}</div>

            <div class="pro-card" id="pro-wl-add-card">
                <div class="pro-strong-title" style="font-size:13px; font-weight:800; margin-bottom:10px;"><i class="ph ph-plus-circle" style="color:#38bdf8;"></i> 감시 종목 및 목표가/손절가 등록</div>
                <div class="pro-watch-add-grid">
                    <div class="pro-filter-field pro-ac-wrap">
                        <label>종목명 · 코드 · 미국티커 *</label>
                        <input type="text" class="pro-input" id="pro-wl-search" placeholder="예: 삼성전자, 005930, NVDA, TSLA" autocomplete="off">
                        <input type="hidden" id="pro-wl-code">
                        <input type="hidden" id="pro-wl-name">
                        <div class="pro-ac-list" id="pro-wl-ac"></div>
                    </div>
                    <div class="pro-filter-field">
                        <label>매수가 (원/$, 선택)</label>
                        <input type="number" step="any" class="pro-input" id="pro-wl-avg" placeholder="예: 72000 또는 150.5">
                    </div>
                    <div class="pro-filter-field">
                        <label>수량 (주, 선택)</label>
                        <input type="number" step="any" class="pro-input" id="pro-wl-qty" placeholder="예: 50">
                    </div>
                    <div class="pro-filter-field">
                        <label>목표가 알림 (TP)</label>
                        <input type="number" step="any" class="pro-input" id="pro-wl-tp" placeholder="도달 시 알림">
                    </div>
                    <div class="pro-filter-field">
                        <label>손절가 경고 (SL)</label>
                        <input type="number" step="any" class="pro-input" id="pro-wl-sl" placeholder="이탈 시 경고">
                    </div>
                    <div class="pro-filter-field">
                        <label>메모 (선택)</label>
                        <input type="text" class="pro-input" id="pro-wl-memo" placeholder="진입 근거/체크포인트">
                    </div>
                    <button type="button" class="pro-btn primary" id="pro-wl-add-btn" style="height:34px;">+ 추가</button>
                </div>
            </div>

            ${(() => {
            const secState = loadWlSections();
            const activeSec = proState.wlActiveSection || 'ALL';
            const activeTab = proState.wlViewTab || 'overview';
            const visibleList = activeSec === 'ALL'
                ? list
                : list.filter(it => (secState.map[String(it.code || '').toUpperCase()] || '') === (activeSec === '__UNASSIGNED__' ? '' : activeSec));
            const advRowsHtml = (() => {
                // [v216 PR2] Index KR + US Screener + US Pool so 미국/코인 종목도 성과·밸류 탭에서 누락 없이 표시
                const allArr = Array.isArray(window.allStocks) ? window.allStocks : [];
                const byCode = new Map(allArr.map(s => [String(s.code || '').toUpperCase(), s]));
                (Array.isArray(proState.usScreenerPool) ? proState.usScreenerPool : []).forEach(s => {
                    const k = String(s && s.code || '').toUpperCase();
                    if (k && !byCode.has(k)) byCode.set(k, s);
                });
                (Array.isArray(proState.usPool) ? proState.usPool : []).forEach(s => {
                    const k = String(s && s.code || '').toUpperCase();
                    if (k && !byCode.has(k)) byCode.set(k, s);
                });
                if (!visibleList.length) return '<tr><td colspan="7" class="center" style="padding:24px;">선택한 섹션에 종목이 없습니다.</td></tr>';
                return visibleList.map(it => {
                    const cd = String(it.code || '').toUpperCase();
                    const st = byCode.get(cd) || {};
                    const isUsAdv = isUsStockCode(cd);
                    const px = Number(it.lastPrice || st.current_price || 0);
                    const d1 = it.lastDay1 != null ? Number(it.lastDay1) : Number(st.day1 || 0);
                    const d3 = (st.day3 != null && Number.isFinite(Number(st.day3))) ? Number(st.day3) : null;
                    const off52Raw = (st.offHigh52 != null && Number.isFinite(Number(st.offHigh52)))
                        ? Number(st.offHigh52)
                        : calcOffHigh52({ ...st, current_price: px || st.current_price });
                    const off52 = (off52Raw != null && Number.isFinite(off52Raw)) ? off52Raw : null;
                    const neg52 = (st.neglect52 != null && Number.isFinite(Number(st.neglect52))) ? Number(st.neglect52) : null;
                    const per = Number(st.PER ?? st.per) > 0 ? `${Number(st.PER ?? st.per).toFixed(1)}x` : '-';
                    const pbr = Number(st.PBR ?? st.pbr) > 0 ? `${Number(st.PBR ?? st.pbr).toFixed(2)}x` : '-';
                    const mc = Number(st.marcap) > 0
                        ? (isUsAdv ? fmtMarcapUsd(st.marcap) : (st.marcap >= 1e12 ? `${(st.marcap / 1e12).toFixed(1)}조` : `${Math.round(st.marcap / 1e8).toLocaleString()}억`))
                        : '-';
                    const secTag = secState.map[cd] ? `<span class="pro-wl-sec-tag">${esc(secState.map[cd])}</span>` : '';
                    const fmtAdvPx = (v) => {
                        if (!(v > 0)) return '-';
                        if (typeof window.dajavataFormatAssetPrice === 'function') return window.dajavataFormatAssetPrice(v, cd, it.market || st.market);
                        return fmtNum(v);
                    };
                    const advKrwSub = (isUsAdv && proState.wlShowKrwEquiv && px > 0 && Number(proState.wlUsdKrwRate) > 500)
                        ? `<div class="pro-muted" style="font-size:10.5px;">≈${Math.round(px * Number(proState.wlUsdKrwRate)).toLocaleString()}원</div>`
                        : '';
                    if (activeTab === 'perf') {
                        return `
                            <tr data-stock-code="${esc(cd)}" data-stock-name="${esc(it.name)}">
                                <td><strong class="pro-strong-title" style="cursor:pointer;" data-wl-chart="${esc(cd)}">${esc(it.name)}</strong> <span class="pro-muted" style="font-size:11px;font-family:monospace;">${esc(cd)}</span> ${secTag}</td>
                                <td class="right"><b>${esc(fmtAdvPx(px))}</b>${advKrwSub}</td>
                                <td class="right ${d1 >= 0 ? 'pro-pos' : 'pro-neg'}"><b>${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%</b></td>
                                <td class="right ${d3 != null ? (d3 >= 0 ? 'pro-pos' : 'pro-neg') : ''}">${d3 != null ? `${d3 >= 0 ? '+' : ''}${d3.toFixed(2)}%` : '-'}</td>
                                <td class="right">${off52 != null ? `${off52.toFixed(1)}%` : '-'}</td>
                                <td class="right">${neg52 != null ? `${Math.round(neg52)}점` : '-'}</td>
                                <td class="center"><button type="button" class="pro-btn sm" data-wl-chart="${esc(cd)}">차트</button></td>
                            </tr>
                        `;
                    }
                    return `
                        <tr data-stock-code="${esc(cd)}" data-stock-name="${esc(it.name)}">
                            <td><strong class="pro-strong-title" style="cursor:pointer;" data-wl-chart="${esc(cd)}">${esc(it.name)}</strong> <span class="pro-muted" style="font-size:11px;font-family:monospace;">${esc(cd)}</span> ${secTag}</td>
                            <td class="right"><b>${esc(fmtAdvPx(px))}</b>${advKrwSub}</td>
                            <td class="right">${esc(mc)}</td>
                            <td class="right">${esc(per)}</td>
                            <td class="right">${esc(pbr)}</td>
                            <td class="right">${esc(fmtAdvPx(Number(it.targetPrice || 0)))}</td>
                            <td class="center"><button type="button" class="pro-btn sm" data-wl-chart="${esc(cd)}">차트</button></td>
                        </tr>
                    `;
                }).join('');
            })();

            const tv2BarHtml = `
                <div class="pro-wl-tv2-bar" id="pro-wl-tv2-bar">
                    <div class="pro-wl-sec-chips" role="toolbar" aria-label="워치리스트 섹션 필터">
                        <span class="pro-muted" style="font-size:11.5px;font-weight:800;">📂 섹션:</span>
                        <button type="button" class="pro-preset-chip ${activeSec === 'ALL' ? 'active' : ''}" data-wl-sec-filter="ALL">전체 (${list.length})</button>
                        ${secState.sections.map((sn, sIdx) => {
                            const cnt = list.filter(x => secState.map[String(x.code || '').toUpperCase()] === sn).length;
                            const moveL = sIdx > 0 ? `<button type="button" class="pro-preset-chip pro-wl-sec-move" data-wl-sec-move="prev" data-wl-sec-name="${esc(sn)}" title="왼쪽으로 이동" aria-label="${esc(sn)} 왼쪽 이동">◀</button>` : '';
                            const moveR = sIdx < secState.sections.length - 1 ? `<button type="button" class="pro-preset-chip pro-wl-sec-move" data-wl-sec-move="next" data-wl-sec-name="${esc(sn)}" title="오른쪽으로 이동" aria-label="${esc(sn)} 오른쪽 이동">▶</button>` : '';
                            return `<span style="display:inline-flex;align-items:center;gap:2px;">${moveL}<button type="button" class="pro-preset-chip ${activeSec === sn ? 'active' : ''}" data-wl-sec-filter="${esc(sn)}">${esc(sn)} (${cnt})</button>${moveR}<button type="button" class="pro-preset-chip" data-wl-sec-del="${esc(sn)}" title="${esc(sn)} 섹션 삭제" aria-label="${esc(sn)} 섹션 삭제" style="padding:3px 6px;min-width:22px;">×</button></span>`;
                        }).join('')}
                        <button type="button" class="pro-preset-chip" id="pro-wl-add-sec-btn">+ 섹션 추가</button>
                        <span id="pro-wl-add-sec-form" style="display:none; align-items:center; gap:4px;">
                            <input type="text" id="pro-wl-new-sec-inp" class="pro-input" placeholder="예: 반도체, 미국AI" style="width:120px; height:26px; font-size:11.5px; padding:2px 7px;" aria-label="새 섹션 이름">
                            <button type="button" class="pro-btn sm primary" id="pro-wl-new-sec-ok">확인</button>
                        </span>
                    </div>
                    <div class="pro-wl-view-tabs" role="toolbar" aria-label="워치리스트 어드밴스드 탭">
                        <button type="button" class="pro-preset-chip" id="pro-wl-sec-multichart" title="현재 섹션(또는 전체) 상위 6종목을 6분할 멀티차트에서 즉시 열기">📺 섹션 멀티차트</button>
                        <button type="button" class="pro-preset-chip" id="pro-wl-sec-xray" title="현재 섹션(또는 전체) 종목을 포트폴리오 X-Ray로 즉시 분석">🧬 섹션 X-Ray</button>
                        <button type="button" aria-pressed="${activeTab === 'overview' ? 'true' : 'false'}" class="pro-preset-chip ${activeTab === 'overview' ? 'active' : ''}" data-wl-viewtab="overview">📋 기본 시세·손익</button>
                        <button type="button" aria-pressed="${activeTab === 'perf' ? 'true' : 'false'}" class="pro-preset-chip ${activeTab === 'perf' ? 'active' : ''}" data-wl-viewtab="perf">📈 성과·52주</button>
                        <button type="button" aria-pressed="${activeTab === 'val' ? 'true' : 'false'}" class="pro-preset-chip ${activeTab === 'val' ? 'active' : ''}" data-wl-viewtab="val">💎 밸류에이션</button>
                        <button type="button" class="pro-preset-chip ${proState.wlShowKrwEquiv ? 'active' : ''}" id="pro-wl-krw-toggle" title="공식 하나은행 USD/KRW 환율 기준으로 미국 종목 현재가를 원화 환산 병기">💱 원화 환산${proState.wlShowKrwEquiv && proState.wlUsdKrwRate ? ` (${Math.round(proState.wlUsdKrwRate).toLocaleString()}원)` : ''}</button>
                    </div>
                </div>
            `;

            const advTableWrapHtml = activeTab !== 'overview' ? `
                <div class="pro-table-wrap" id="pro-wl-adv-wrap">
                    <table class="pro-table">
                        <thead>
                            <tr>
                                <th>종목명 / 코드</th>
                                <th class="right">현재가</th>
                                ${activeTab === 'perf'
                                    ? '<th class="right">1일 등락</th><th class="right">3일/1M</th><th class="right">52주고점대비</th><th class="right">소외지수</th>'
                                    : '<th class="right">시가총액</th><th class="right">PER</th><th class="right">PBR</th><th class="right">목표가(TP)</th>'}
                                <th class="center">차트</th>
                            </tr>
                        </thead>
                        <tbody>${advRowsHtml}</tbody>
                    </table>
                </div>
            ` : '';

            return tv2BarHtml + advTableWrapHtml;
        })()}
            <div class="pro-table-wrap" id="pro-wl-overview-wrap" style="display:${(proState.wlViewTab || 'overview') === 'overview' ? 'block' : 'none'};">
                <table class="pro-table">
                    <thead>
                        <tr>
                            <th>종목명 / 코드</th>
                            <th class="right">현재가 (전일비)</th>
                            <th class="center"><button type="button" id="pro-wl-sort-score" style="background:none; border:none; color:inherit; font:inherit; font-weight:800; cursor:pointer; padding:0;" title="5축 정량 스코어 기준 정렬">5축·대가 ${proState.wlSortByScore === 'desc' ? '↓' : (proState.wlSortByScore === 'asc' ? '↑' : '⇅')}</button></th>
                            <th class="right">매수가 / 수량</th>
                            <th class="right">실시간 평가손익</th>
                            <th class="right">목표가 (TP)</th>
                            <th class="right">손절가 (SL)</th>
                            <th class="center">알림 상태</th>
                            <th>메모</th>
                            <th class="center">관리</th>
                        </tr>
                    </thead>
                    <tbody id="pro-wl-tbody">${rowsHtml}</tbody>
                </table>
            </div>
        `;

        // [v162 U-09] Sort Watchlist by 5-Axis Quantitative Score
        const sortScoreBtn = container.querySelector('#pro-wl-sort-score');
        if (sortScoreBtn) {
            sortScoreBtn.addEventListener('click', () => {
                proState.wlSortByScore = proState.wlSortByScore === 'desc' ? 'asc' : (proState.wlSortByScore === 'asc' ? '' : 'desc');
                renderWatchlistView(container, false);
            });
        }

        // [v194 TV2-05] Watchlist Section Filter, Inline Add/Delete & Advanced Multi-Tab View
        const activeSecFilter = proState.wlActiveSection || 'ALL';
        if (activeSecFilter !== 'ALL') {
            container.querySelectorAll('#pro-wl-tbody tr[data-wl-sec]').forEach(tr => {
                tr.style.display = (tr.getAttribute('data-wl-sec') === activeSecFilter) ? '' : 'none';
            });
        }
        container.querySelectorAll('[data-wl-sec-move]').forEach(mBtn => {
            mBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const dir = mBtn.getAttribute('data-wl-sec-move');
                const nm = mBtn.getAttribute('data-wl-sec-name');
                const cfg = loadWlSections();
                const idx = cfg.sections.indexOf(nm);
                if (idx < 0) return;
                const swapIdx = dir === 'prev' ? idx - 1 : idx + 1;
                if (swapIdx < 0 || swapIdx >= cfg.sections.length) return;
                const tmp = cfg.sections[idx];
                cfg.sections[idx] = cfg.sections[swapIdx];
                cfg.sections[swapIdx] = tmp;
                saveWlSections(cfg);
                renderWatchlistView(container, false);
            });
        });
        const getActiveSectionItems = () => {
            const cfg = loadWlSections();
            const curS = proState.wlActiveSection || 'ALL';
            const freshList = loadWatchlist();
            if (curS === 'ALL') return freshList.slice();
            return freshList.filter(x => {
                const assigned = cfg.map[String(x.code || '').toUpperCase()] || '__UNASSIGNED__';
                return assigned === curS;
            });
        };
        const secMcBtn = container.querySelector('#pro-wl-sec-multichart');
        if (secMcBtn) {
            secMcBtn.addEventListener('click', () => {
                const picked = getActiveSectionItems().slice(0, 6);
                if (!picked.length) { showProToast('현재 섹션에 멀티차트로 열 종목이 없습니다.'); return; }
                const mcLayout = picked.length === 3 ? 3 : (picked.length <= 4 ? 4 : (picked.length === 5 ? 5 : 6));
                const openPayload = { customTickers: picked.map(x => ({ code: String(x.code).toUpperCase(), name: x.name || x.code })), layout: mcLayout };
                const li = document.querySelector('#scanner-menu-list li[data-action="chart-scanner"]');
                if (li) li.click();
                const mcNavSeq = Number(window._dajavataNavSeq || 0);
                const launch = () => {
                    let tries = 0;
                    const waitMc = setInterval(() => {
                        tries++;
                        const scEl = document.getElementById('chart-scanner-container');
                        const scVis = !!(scEl && getComputedStyle(scEl).display !== 'none');
                        if (Number(window._dajavataNavSeq || 0) !== mcNavSeq || (tries > 2 && !scVis)) {
                            clearInterval(waitMc);
                            return;
                        }
                        if (scVis && window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function') {
                            clearInterval(waitMc);
                            window.ChartMultiChart.open(openPayload);
                        } else if (tries >= 35) clearInterval(waitMc);
                    }, 220);
                };
                if (typeof window.ensureChartScannerLoaded === 'function') window.ensureChartScannerLoaded().then(launch).catch(launch);
                else launch();
            });
        }
        const secXrayBtn = container.querySelector('#pro-wl-sec-xray');
        if (secXrayBtn) {
            secXrayBtn.addEventListener('click', () => {
                const picked = getActiveSectionItems().slice(0, 8);
                if (picked.length < 2) { showProToast('X-Ray 포트폴리오 분석에는 최소 2개 이상 종목이 필요합니다.'); return; }
                const eq = Math.floor(100 / picked.length);
                const holdings = picked.map((x, i) => ({ code: String(x.code).toUpperCase(), name: x.name || x.code, weight: i === 0 ? (100 - eq * (picked.length - 1)) : eq }));
                if (window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                    const secLabel = (!proState.wlActiveSection || proState.wlActiveSection === 'ALL') ? '전체' : (proState.wlActiveSection === '__UNASSIGNED__' ? '미분류' : proState.wlActiveSection);
                    window.DajavataSuite.openXrayWithHoldings(holdings, `워치리스트 ${secLabel}`);
                }
            });
        }

        container.querySelectorAll('[data-wl-sec-del]').forEach(xEl => {
            xEl.addEventListener('click', (e) => {
                e.stopPropagation();
                const delName = xEl.getAttribute('data-wl-sec-del');
                const cfg = loadWlSections();
                cfg.sections = cfg.sections.filter(s => s !== delName);
                Object.keys(cfg.map).forEach(k => { if (cfg.map[k] === delName) delete cfg.map[k]; });
                if (proState.wlActiveSection === delName) proState.wlActiveSection = 'ALL';
                saveWlSections(cfg);
                renderWatchlistView(container, false);
            });
        });
        container.querySelectorAll('[data-wl-sec-filter]').forEach(chip => {
            chip.addEventListener('click', (e) => {
                if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-wl-sec-del')) return;
                proState.wlActiveSection = chip.getAttribute('data-wl-sec-filter') || 'ALL';
                renderWatchlistView(container, false);
            });
        });
        const addSecBtn = container.querySelector('#pro-wl-add-sec-btn');
        const addSecForm = container.querySelector('#pro-wl-add-sec-form');
        const newSecInp = container.querySelector('#pro-wl-new-sec-inp');
        const newSecOk = container.querySelector('#pro-wl-new-sec-ok');
        const commitNewSection = () => {
            const nm = String((newSecInp && newSecInp.value) || '').trim().slice(0, 18);
            if (!nm) return;
            const cfg = loadWlSections();
            if (!cfg.sections.includes(nm)) cfg.sections.push(nm);
            saveWlSections(cfg);
            proState.wlActiveSection = nm;
            renderWatchlistView(container, false);
        };
        if (addSecBtn && addSecForm) {
            addSecBtn.addEventListener('click', () => {
                addSecForm.style.display = 'inline-flex';
                if (newSecInp) newSecInp.focus();
            });
        }
        if (newSecOk) newSecOk.addEventListener('click', commitNewSection);
        if (newSecInp) newSecInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitNewSection(); });

        container.querySelectorAll('[data-wl-viewtab]').forEach(btn => {
            btn.addEventListener('click', () => {
                proState.wlViewTab = btn.getAttribute('data-wl-viewtab') || 'overview';
                renderWatchlistView(container, false);
            });
        });
        const krwTog = container.querySelector('#pro-wl-krw-toggle');
        if (krwTog) {
            krwTog.addEventListener('click', () => {
                proState.wlShowKrwEquiv = !proState.wlShowKrwEquiv;
                const extractUsdKrw = (d) => {
                    if (!d || !d.indices) return 0;
                    if (!Array.isArray(d.indices) && typeof d.indices === 'object') {
                        const fxObj = d.indices.USDKRW || d.indices.FX_USDKRW;
                        const rObj = fxObj ? Number(String(fxObj.price ?? fxObj.value ?? fxObj.close ?? '').replace(/,/g, '')) : 0;
                        if (Number.isFinite(rObj) && rObj > 500) return rObj;
                    }
                    const arr = Array.isArray(d.indices) ? d.indices : Object.values(d.indices);
                    const fx = arr.find(x => x && (x.id === 'FX_USDKRW' || x.id === 'USDKRW' || String(x.name || '').includes('원/달러') || String(x.symbol || '') === 'KRW=X'));
                    const rate = fx ? Number(String(fx.price ?? fx.value ?? fx.close ?? '').replace(/,/g, '')) : 0;
                    return (Number.isFinite(rate) && rate > 500) ? rate : 0;
                };
                // [v232 P1-17] Check genuine cached/live FX before falling through to market_indices_cache.json (never lock onto 1380 fallback)
                if (proState.wlShowKrwEquiv) {
                    const cachedRate = extractUsdKrw(window._dajavataMarketIndicesCache);
                    if (cachedRate > 500) {
                        proState.wlUsdKrwRate = cachedRate;
                        renderWatchlistView(container, false);
                    } else if (Number(proState.wlUsdKrwRate) > 500) {
                        renderWatchlistView(container, false);
                    } else {
                        (window._dajavataMarketIndicesPromise
                            ? Promise.resolve(window._dajavataMarketIndicesPromise)
                            : fetch('data/market_indices_cache.json', { cache: 'default' }).then(r => (r.ok ? r.json() : null)))
                            .then(d => {
                                if (d && !window._dajavataMarketIndicesCache) window._dajavataMarketIndicesCache = d;
                                const rate = extractUsdKrw(d);
                                proState.wlUsdKrwRate = rate > 500 ? rate : getLiveUsdKrw();
                                renderWatchlistView(container, false);
                            })
                            .catch(() => {
                                proState.wlUsdKrwRate = getLiveUsdKrw();
                                renderWatchlistView(container, false);
                            });
                    }
                } else {
                    renderWatchlistView(container, false);
                }
            });
        }
        container.querySelectorAll('#pro-wl-adv-wrap [data-wl-chart]').forEach(el => {
            el.addEventListener('click', () => {
                const cd = el.getAttribute('data-wl-chart');
                const hit = list.find(x => String(x.code || '').toUpperCase() === String(cd || '').toUpperCase());
                openStockInScanner(cd, (hit && hit.name) || cd);
            });
        });

        // Autocomplete for adding stock
        const sInp = container.querySelector('#pro-wl-search');
        const cHid = container.querySelector('#pro-wl-code');
        const nHid = container.querySelector('#pro-wl-name');
        const acBox = container.querySelector('#pro-wl-ac');
        const tpInp = container.querySelector('#pro-wl-tp');
        const slInp = container.querySelector('#pro-wl-sl');

        sInp.addEventListener('input', () => {
            const q = sInp.value.trim().toLowerCase();
            const qUp = q.toUpperCase();
            cHid.value = '';
            nHid.value = '';
            if (!q) { acBox.style.display = 'none'; return; }
            if (typeof ensureCryptoPoolLoaded === 'function' && (!proState.cryptoPool || !proState.cryptoPool.length)) {
                try { ensureCryptoPoolLoaded(() => { if (sInp.value.trim()) sInp.dispatchEvent(new Event('input')); }); } catch (e) {}
            }
            const krMatches = (window.allStocks || []).filter(s =>
                String(s.name || '').toLowerCase().includes(q) || String(s.code || '').toLowerCase().includes(q)
            ).slice(0, 6).map(m => {
                const live = resolveLivePriceChg(m.code, m.current_price, m.day1);
                return { code: m.code, name: m.name, px: live.price, isUs: false, isCr: false };
            });
            const crMatches = (proState.cryptoPool || []).filter(c =>
                String(c.code || '').toLowerCase().includes(q) || String(c.name || '').toLowerCase().includes(q) || String(c.sym || c.symbol || '').toLowerCase().includes(q)
            ).slice(0, 5).map(c => {
                const live = resolveLivePriceChg(c.code, c.price, c.chg);
                return { code: c.code, name: c.name || c.code, px: live.price, isUs: false, isCr: true };
            });
            const usMatches = (proState.usPool || []).filter(u =>
                u.code.toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)
            ).slice(0, 5).map(u => {
                const live = resolveLivePriceChg(u.code, u.price, u.chg);
                return { code: u.code, name: u.name, px: live.price, isUs: true, isCr: false };
            });
            const combined = [...crMatches, ...krMatches, ...usMatches];
            if (/^KRW-[A-Z0-9]{1,12}$/.test(qUp) && !combined.some(x => x.code === qUp)) {
                combined.unshift({ code: qUp, name: `${qUp} (업비트 원화)`, px: 0, isUs: false, isCr: true });
            } else if (/^[A-Z]{1,6}([.-][A-Z])?$/.test(qUp) && !combined.some(x => x.code === qUp)) {
                combined.unshift({ code: qUp, name: `${qUp} (미국 티커)`, px: 0, isUs: true, isCr: false });
            }
            if (combined.length === 0) { acBox.style.display = 'none'; return; }
            acBox.innerHTML = combined.slice(0, 10).map(m => `
                <div class="pro-ac-item" data-code="${esc(m.code)}" data-name="${esc(m.name)}" data-px="${m.px}" data-us="${m.isUs ? '1' : '0'}" data-cr="${m.isCr ? '1' : '0'}">
                    <span><strong>${esc(m.name)}</strong> <small style="color:#64748b;">${esc(m.code)}</small></span>
                    <span>${m.px > 0 ? (m.isUs ? '$' + fmtNum(m.px, m.px < 1 ? 4 : 2) : (m.isCr && m.px < 1000 ? roundAssetPrice(m.px, false, true) + '원' : fmtNum(m.px) + '원')) : (m.isCr ? 'UPBIT 실시간' : 'US 실시간')}</span>
                </div>
            `).join('');
            acBox.style.display = 'block';
            acBox.querySelectorAll('.pro-ac-item').forEach(it => {
                it.addEventListener('click', () => {
                    const cd = it.getAttribute('data-code');
                    const nm = it.getAttribute('data-name');
                    const px = Number(it.getAttribute('data-px') || 0);
                    const isUs = it.getAttribute('data-us') === '1';
                    const isCr = it.getAttribute('data-cr') === '1' || String(cd || '').toUpperCase().startsWith('KRW-');
                    sInp.value = `${nm} (${cd})`;
                    cHid.value = cd;
                    nHid.value = nm;
                    if (px > 0) {
                        if (!tpInp.value) tpInp.value = roundAssetPrice(px * 1.1, isUs, isCr);
                        if (!slInp.value) slInp.value = roundAssetPrice(px * 0.95, isUs, isCr);
                    }
                    acBox.style.display = 'none';
                });
            });
        });

        // 워치리스트 자동완성 드롭다운 외부 클릭 시 닫기
        if (window._proWlOutsideClick) document.removeEventListener('click', window._proWlOutsideClick);
        window._proWlOutsideClick = (ev) => {
            if (!acBox || acBox.style.display === 'none') return;
            if (!acBox.contains(ev.target) && ev.target !== sInp) {
                acBox.style.display = 'none';
            }
        };
        document.addEventListener('click', window._proWlOutsideClick);

        container.querySelector('#pro-wl-add-btn').addEventListener('click', () => {
            let code = cHid.value.trim().toUpperCase();
            let name = nHid.value.trim();
            if (!code) {
                const raw = sInp.value.trim();
                const rawUp = raw.toUpperCase();
                const found = (window.allStocks || []).find(s => s.code === raw || s.name === raw);
                const foundCr = (proState.cryptoPool || []).find(c => String(c.code || '').toUpperCase() === rawUp || String(c.sym || c.symbol || '').toUpperCase() === rawUp || String(c.name || '').toUpperCase() === rawUp);
                const foundUs = (proState.usPool || []).find(u => u.code === rawUp || String(u.name || '').toUpperCase() === rawUp);
                if (found) { code = found.code; name = found.name; }
                else if (foundCr) { code = foundCr.code; name = foundCr.name || foundCr.code; }
                else if (foundUs) { code = foundUs.code; name = foundUs.name; }
                else if (isKrStockCode(rawUp) || /^KRW-[A-Z0-9]{1,12}$/.test(rawUp) || /^[A-Z]{1,6}([.-][A-Z])?$/.test(rawUp)) { code = rawUp; name = rawUp; }
            }
            if (!code) {
                showProToast('목록에서 종목을 선택하거나 국내 6자리 코드, 미국 티커(예: NVDA), 업비트 코인(예: KRW-BTC)을 입력하세요.', true);
                return;
            }
            const foundSt = (window.allStocks || []).find(s => s.code === code)
                || (proState.cryptoPool || []).find(c => String(c.code || '').toUpperCase() === code)
                || (proState.usPool || []).find(u => u.code === code)
                || { code, name };
            addToWatchlist(foundSt, {
                avgPrice: container.querySelector('#pro-wl-avg').value,
                qty: container.querySelector('#pro-wl-qty').value,
                targetPrice: tpInp.value,
                stopPrice: slInp.value,
                memo: container.querySelector('#pro-wl-memo').value
            });
            showProToast(`🔔 [${name || code}] 실시간 감시 목록에 추가되었습니다.`);
            renderWatchlistView(container, true);
        });

        container.querySelector('#pro-wl-refresh').addEventListener('click', async () => {
            showProToast('실시간 시세를 동기화하는 중입니다...');
            await refreshWatchlistLivePrices(true);
            renderWatchlistView(container, false);
        });

        const exportMdBtn = container.querySelector('#pro-btn-export-notes-md');
        if (exportMdBtn) {
            exportMdBtn.addEventListener('click', () => exportNotesMarkdown());
        }

        container.querySelector('#pro-wl-sound').addEventListener('click', () => {
            proState.watchlistSound = !proState.watchlistSound;
            renderWatchlistView(container, false);
        });

        const notifBtn = container.querySelector('#pro-wl-notif');
        if (notifBtn && window.Notification) {
            notifBtn.addEventListener('click', async () => {
                try {
                    const perm = await Notification.requestPermission();
                    showProToast(perm === 'granted' ? '브라우저 가격 알림이 활성화되었습니다.' : '브라우저 알림 권한이 거부되었습니다.');
                    renderWatchlistView(container, false);
                } catch (e) {}
            });
        }

        bindWatchlistEventRiskBanner(container);
        bindWatchlistInsightsActions(container, list);
        bindWatchlistRowActions(container, list);

        if (doLiveFetch && list.length > 0) {
            refreshWatchlistLivePrices(true);
        }
        // [v178 B-11] Connect/update Watchlist Upbit WS whenever Watchlist renders
        syncWlCryptoWs();
    }

    // =========================================================================
    // 4. VIEW NAVIGATION & SAFE INTEGRATION WITH EXISTING VIEWS
    // =========================================================================
    function hideProView() {
        removeProCompareBasketBar();
        const box = document.getElementById('pro-workspace-container');
        if (box) box.style.display = 'none';
        proState.activeView = null;
        // [v178 B-11] Close Watchlist Upbit WS immediately on leaving Pro views
        closeWlCryptoWs();
    }

    function closeMobileSidebarIfOpen() {
        if (typeof window.closeMobileSidebarDrawer === 'function') {
            window.closeMobileSidebarDrawer(false);
            if (document.body) document.body.style.overflow = '';
            return;
        }
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebar-overlay');
        if (sb) sb.classList.remove('open');
        if (ov) {
            ov.classList.remove('visible');
            ov.classList.remove('active');
        }
        if (document.body) document.body.style.overflow = '';
    }

    function navigateProView(viewName, pushHistory = true) {
        const box = document.getElementById('pro-workspace-container');
        if (!box) return;
        if (typeof window._dajavataBumpNavSeq === 'function') window._dajavataBumpNavSeq();
        closeMobileSidebarIfOpen();
        if (viewName === 'custom-screener') {
            if (typeof window.dajavataUpdateSeoMeta === 'function') {
                window.dajavataUpdateSeoMeta('나만의 조건검색식 (PRO)', '국내·미국 주식 다중 팩터 조건검색식, 히트맵, 미니차트 스크리너', 'https://dajavata.com/');
            } else {
                document.title = '나만의 조건검색식 (PRO) | DAJAVATA(다자바타)';
            }
        } else if (viewName === 'pro-watchlist') {
            if (typeof window.dajavataUpdateSeoMeta === 'function') {
                window.dajavataUpdateSeoMeta('관심종목 워치리스트', '국내·미국·업비트 코인 실시간 시세, 목표가·손절가 알림 워치리스트', 'https://dajavata.com/');
            } else {
                document.title = '관심종목 워치리스트 | DAJAVATA(다자바타)';
            }
        }
        if (!pushHistory && proState.activeView === viewName && box.style.display !== 'none') {
            return;
        }

        if (pushHistory && typeof window._dajavataUpdateUrlState === 'function') {
            window._dajavataUpdateUrlState({
                view: viewName === 'custom-screener' ? 'screener' : 'watchlist',
                action: null,
                id: null,
                name: null,
                tab: null,
                market: null,
                page: null
            });
        }

        // 기존 8개 컨테이너 안전 숨김 ([v160 P1-21] formula-vault-container 포함)
        ['default-view-container', 'trader-workspace-container', 'chart-scanner-container', 'formula-vault-container', 'quant-hub-container', 'community-hub-container', 'market-note-container', 'news-wire-container'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
        if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
        if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();

        document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
        const activeLi = document.querySelector(`.menu-section li[data-action="${viewName}"]`);
        if (activeLi) activeLi.classList.add('active');

        if (proState.activeView !== viewName) {
            if (proState.compareBasket) proState.compareBasket.clear();
            removeProCompareBasketBar();
        }
        proState.activeView = viewName;
        box.style.display = 'flex';
        box.scrollTop = 0;

        if (viewName === 'custom-screener') {
            closeWlCryptoWs();
            renderCustomScreenerView(box);
        } else if (viewName === 'pro-watchlist') {
            renderWatchlistView(box, true);
        }
    }

    // 헤더에 Ctrl+K 통합 퀵서치 버튼 자동 주입
    function injectCmdkTriggerButton() {
        const metaGroup = document.querySelector('.header-meta-group');
        if (metaGroup && !document.getElementById('pro-cmdk-header-btn')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'pro-cmdk-header-btn';
            btn.className = 'pro-cmdk-trigger';
            btn.title = '한·미 전 종목 / 테마 / 메뉴 0.1초 통합 검색 (Ctrl+K)';
            btn.innerHTML = '<i class="ph-bold ph-magnifying-glass"></i><span>통합검색</span><kbd>Ctrl+K</kbd>';
            btn.addEventListener('click', openCommandPalette);
            metaGroup.insertBefore(btn, metaGroup.firstChild);
        }
    }

    function attachProScannerHooks() {
        // 타 모듈(테마/브리핑/차트스캐너)에서 종목을 열어도 Ctrl+K 최근 조회 8종목에 자동 기록
        // 실제 함수 객체의 _proRecentWrapped 플래그를 검사해 chart_scanner.js 지연 로드 시 새 함수를 안전하게 재래핑
        try {
            if (typeof window.openInDajavataScanner === 'function' && !window.openInDajavataScanner._proRecentWrapped) {
                const origOpenScanner = window.openInDajavataScanner;
                const wrappedScanner = function (code, name, opts) {
                    if (code) recordRecentStock({ code, name: name || code });
                    return origOpenScanner.apply(this, arguments);
                };
                wrappedScanner._proRecentWrapped = true;
                if (origOpenScanner.__isStub) wrappedScanner.__isStub = true;
                window.openInDajavataScanner = wrappedScanner;
            }
            if (typeof window.openStockBriefingModal === 'function' && !window.openStockBriefingModal._proRecentWrapped) {
                const origBrief = window.openStockBriefingModal;
                const wrappedBrief = function (stockObj) {
                    if (stockObj && stockObj.code) recordRecentStock(stockObj);
                    return origBrief.apply(this, arguments);
                };
                wrappedBrief._proRecentWrapped = true;
                window.openStockBriefingModal = wrappedBrief;
            }
            if (window.ChartScanner && typeof window.ChartScanner.selectStock === 'function' && !window.ChartScanner.selectStock._proRecentWrapped) {
                const origSel = window.ChartScanner.selectStock;
                const wrappedSel = function (code, name) {
                    if (code) recordRecentStock({ code, name: name || code });
                    return origSel.apply(this, arguments);
                };
                wrappedSel._proRecentWrapped = true;
                window.ChartScanner.selectStock = wrappedSel;
            }
        } catch (e) {}
    }

    // [v231 P2-13] Sync official USD/KRW FX rate live into Watchlist KRW equivalent toggle
    if (!window._proFxListenerBound) {
        window._proFxListenerBound = true;
        window.addEventListener('dajavata:fx-updated', (ev) => {
            const r = Number(ev && ev.detail && ev.detail.rate);
            if (Number.isFinite(r) && r > 500) {
                proState.wlUsdKrwRate = r;
                const box = document.getElementById('pro-workspace-container');
                if (proState.activeView === 'pro-watchlist' && proState.wlShowKrwEquiv && box && box.style.display !== 'none') {
                    updateWatchlistPartial(box, loadWatchlist());
                }
            }
        });
    }

    // [v149 S2] 종목별 통합 경보 근거 요약 (홈 · Ctrl+K · 리스크 계산기 단일 판정 원천)
    function getUnifiedAlertsForCode(code, stockOpt = null, lockupDays = 14) {
        const up = String(code || '').trim().toUpperCase();
        if (!up) return { code: '', killSwitch: { total: 0, triggeredCount: 0, items: [] }, lockup: { loaded: false, hit: null } };
        const st = stockOpt || (Array.isArray(window.allStocks) ? window.allStocks.find(s => s && String(s.code || '').toUpperCase() === up) : null) || { code: up };
        let ks = { total: 0, triggeredCount: 0, items: [] };
        try {
            if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                const ev = window.DajavataThesisChecks.evaluateForCode(up, st);
                if (ev) ks = ev;
            }
        } catch (e) {}
        let lockup = { loaded: false, hit: null };
        try {
            lockup = findNearestLockupWithinDays(up, st.name || '', lockupDays);
        } catch (e) {}
        return { code: up, killSwitch: ks, lockup };
    }

    window.DajavataPro = {
        openCommandPalette,
        closeCommandPalette,
        navigate: navigateProView,
        hide: hideProView,
        getWatchlist: loadWatchlist,
        findNearestLockupWithinDays,
        getUnifiedAlertsForCode,
        addToWatchlist,
        refreshWatchlist: refreshWatchlistLivePrices,
        recordRecentStock,
        getLiveUsdKrw,
        attachScannerHooks: attachProScannerHooks,
        openThesisModal: (code, name, onSaved, stockHint) => {
            if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.openEditorModal === 'function') {
                return window.DajavataThesisChecks.openEditorModal(code, name, onSaved, stockHint);
            }
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        injectCmdkTriggerButton();
        startWatchlistPolling();
        attachProScannerHooks();

        // chart_scanner.js 지연 로드 완료 시 새 ChartScanner / openInDajavataScanner 함수를 자동 재래핑
        window.addEventListener('dajavata:scanner-loaded', attachProScannerHooks);

        // 차트 스캐너 헤더 등 외부 모듈에서 ⭐ 관심종목 토글 시 워치리스트/스크리너/Ctrl+K 상태 즉시 동기화
        window.addEventListener('dajavata:watchlist-updated', (ev) => {
            if (ev && ev.detail && ev.detail.source === 'dajavata-pro') return;
            startWatchlistPolling();
            const box = document.getElementById('pro-workspace-container');
            if (box && box.style.display !== 'none') {
                if (proState.activeView === 'pro-watchlist') {
                    const latest = loadWatchlist();
                    if (!updateWatchlistPartial(box, latest)) {
                        renderWatchlistView(box, false);
                    }
                } else if (proState.activeView === 'custom-screener') {
                    renderCustomScreenerView(box);
                }
            }
            const cmdkOv = document.getElementById('pro-cmdk-overlay');
            if (cmdkOv && cmdkOv.classList.contains('open')) {
                const cmdkInp = cmdkOv.querySelector('#pro-cmdk-input');
                renderCmdkResults(cmdkInp ? cmdkInp.value : '');
            }
        });

        // 스캐너 내부 종목 전환 커스텀 이벤트 및 Vault v3 복원 이벤트 수신
        window.addEventListener('dajavata:stock-selected', (ev) => {
            const d = ev && ev.detail;
            if (d && d.code) recordRecentStock(d);
        });
        // [v239 F22] Record stocks switched inside Chart Scanner itself into Ctrl+K Recent Stocks (skip Blind Replay)
        window.addEventListener('dajavata:chart-rendered', () => {
            if (document.body && document.body.classList.contains('tv2-replay-blind')) return;
            try {
                const cs = window.ChartScanner;
                const st = cs && typeof cs.getState === 'function' ? cs.getState() : null;
                const code = (st && (st.loadedStockCode || st.selectedStockCode)) || (cs && typeof cs.getSelectedCode === 'function' ? cs.getSelectedCode() : '');
                const name = (st && st.currentStock && st.currentStock.name) || '';
                if (code) recordRecentStock({ code: String(code).trim().toUpperCase(), name });
            } catch (e) {}
        });
        // [v239 F20] Live re-render Screener Heatmap/Cards when Light/Dark or Global-Color-Flip toggles while visible
        const _reRenderProOnTheme = () => {
            const box = document.getElementById('pro-workspace-container');
            if (!box || box.style.display === 'none' || box.offsetParent === null) return;
            if (proState.activeView === 'custom-screener' && (proState.screenerViewMode === 'heatmap' || proState.screenerViewMode === 'cards')) {
                renderCustomScreenerView(box);
            }
        };
        window.addEventListener('dajavata:theme-changed', _reRenderProOnTheme);
        window.addEventListener('dajavata:candle-colors-changed', _reRenderProOnTheme);
        window.addEventListener('dajavata:vault-restored', () => {
            const box = document.getElementById('pro-workspace-container');
            if (box && box.style.display !== 'none') {
                if (proState.activeView === 'pro-watchlist') renderWatchlistView(box, false);
                else if (proState.activeView === 'custom-screener') renderCustomScreenerView(box);
            }
        });

        window.addEventListener('dajavata:thesis-checks-updated', () => {
            const box = document.getElementById('pro-workspace-container');
            if (box && box.style.display !== 'none' && proState.activeView === 'pro-watchlist') {
                const latest = loadWatchlist();
                if (!updateWatchlistPartial(box, latest)) {
                    renderWatchlistView(box, false);
                }
            }
        });

        window.addEventListener('dajavata:theme-cap-updated', (ev) => {
            if (ev && ev.detail && ev.detail.source === 'watchlist') return;
            const box = document.getElementById('pro-workspace-container');
            if (box && box.style.display !== 'none' && proState.activeView === 'pro-watchlist') {
                const insEl = box.querySelector('#pro-wl-insights-slot');
                if (insEl) {
                    const latest = loadWatchlist();
                    insEl.innerHTML = buildWatchlistInsightsHtml(latest);
                    bindWatchlistInsightsActions(box, latest);
                }
            }
        });

        window.addEventListener('dajavata:intel-caches-ready', () => {
            const box = document.getElementById('pro-workspace-container');
            if (box && box.style.display !== 'none' && proState.activeView === 'pro-watchlist') {
                const latest = loadWatchlist();
                if (!updateWatchlistPartial(box, latest)) {
                    renderWatchlistView(box, false);
                }
            }
        });

        // 글로벌 Ctrl+K / Cmd+K 단축키 바인딩
        window.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
                e.preventDefault();
                const ov = document.getElementById('pro-cmdk-overlay');
                if (ov && ov.classList.contains('open')) closeCommandPalette();
                else openCommandPalette();
            }
        });

        // 사이드바 메뉴 연동 (기존 메뉴 클릭 시 Pro 뷰 자동 숨김, Pro 메뉴 클릭 시 전환)
        document.querySelectorAll('.menu-section li').forEach(li => {
            li.addEventListener('click', (e) => {
                const act = li.getAttribute('data-action') || '';
                if (act === 'custom-screener' || act === 'pro-watchlist') {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    navigateProView(act);
                } else {
                    hideProView();
                }
            }, true);
        });

        // [v180 D-35] Auto-close Watchlist Upbit WS immediately when non-sidebar navigation hides #pro-workspace-container
        const proBoxObsTarget = document.getElementById('pro-workspace-container');
        if (proBoxObsTarget && typeof MutationObserver !== 'undefined') {
            new MutationObserver(() => {
                if (proBoxObsTarget.style.display === 'none' && proState.activeView) {
                    hideProView();
                }
            }).observe(proBoxObsTarget, { attributes: true, attributeFilter: ['style'] });
        }

        // URL 딥링크 지원 (?view=screener 또는 ?view=watchlist)
        try {
            const params = new URLSearchParams(window.location.search);
            const v = params.get('view');
            if (v === 'screener') navigateProView('custom-screener', false);
            else if (v === 'watchlist') navigateProView('pro-watchlist', false);
        } catch (e) {}
    });
})();
