/* ============================================================================
 * DAJAVATA 4/6-Split Multi-Chart Watchboard (v141.2 — Standalone Module)
 * - 100% isolated from chart_scanner.js (preserves single chart & 2-Pane Split MTF untouched)
 * - Topbar Bulk Stock Input (applies 1 stock to ALL tiles while preserving per-tile TFs)
 * - Per-Tile Independent Timeframe (5m/15m/30m/1h/4h/1D/1W/1M) + 1-Click MTF Preset
 * - 19 Real Indicators (Global Topbar Popover + Per-Tile [⚙] Override + Main Sync)
 *   - 7 MAs (SMA 5/20/60/120, EMA 20/50/200), BB, SuperTrend, AVWAP, NW Kernel, AlphaTrend,
 *     Donchian 20, Kalman, Gaussian 4-Pole, TD9, ICT/SMC Signals, Volume, Wilder RSI(14) Sub-Pane
 * - Per-Tile [🎯 분석] Button -> Dedicated Bottom Tile Signal & 0%-Lookahead Backtest Panel
 *   (preserves existing bottom single-chart daily report untouched)
 * - Smooth Pointer-Events Vertical Height Resizer (200~680px/tile) + Quick Size Presets
 * ============================================================================ */
(function () {
    'use strict';

    const STORAGE_KEY = 'dajavata_multichart_v1';
    const CACHE_TTL_MS = 180000;
    const DEFAULT_TILE_HEIGHT = 280;
    const MIN_TILE_HEIGHT = 200;
    const MAX_TILE_HEIGHT = 680;
    const RSI_PANE_HEIGHT = 88;

    const API_BASE = window.DAJAVATA_API_BASE || (
        (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
            ? 'http://127.0.0.1:8001'
            : 'https://dajavata-backend.onrender.com'
    );

    const TF_OPTIONS = [
        { k: 'minute5', l: '5분' },
        { k: 'minute15', l: '15분' },
        { k: 'minute30', l: '30분' },
        { k: 'minute60', l: '1시간' },
        { k: '4h', l: '4시간' },
        { k: 'dayCandle', l: '일봉' },
        { k: 'weekCandle', l: '주봉' },
        { k: 'monthCandle', l: '월봉' }
    ];
    const TF_SET = new Set(TF_OPTIONS.map(t => t.k));
    const TF_LABEL_MAP = Object.fromEntries(TF_OPTIONS.map(t => [t.k, t.l]));
    const BULK_TF_OPTIONS = [
        { k: 'minute15', l: '15분' },
        { k: 'minute60', l: '1시간' },
        { k: '4h', l: '4시간' },
        { k: 'dayCandle', l: '일봉' },
        { k: 'weekCandle', l: '주봉' },
        { k: 'monthCandle', l: '월봉' }
    ];
    const HEIGHT_PRESETS = [
        { h: 225, l: '소' },
        { h: 300, l: '중' },
        { h: 420, l: '대' },
        { h: 560, l: '특대' }
    ];
    const MTF_PRESET_4 = ['minute60', '4h', 'dayCandle', 'weekCandle'];
    const MTF_PRESET_6 = ['minute15', 'minute60', '4h', 'dayCandle', 'weekCandle', 'monthCandle'];

    const INDICATOR_GROUPS = [
        {
            title: '📈 이동평균선 (7종)',
            items: [
                { k: 'sma5', l: 'SMA 5' },
                { k: 'sma20', l: 'SMA 20' },
                { k: 'sma60', l: 'SMA 60' },
                { k: 'sma120', l: 'SMA 120' },
                { k: 'ema20', l: 'EMA 20' },
                { k: 'ema50', l: 'EMA 50' },
                { k: 'ema200', l: 'EMA 200' }
            ]
        },
        {
            title: '⚡ 밴드 · 추세 엔진 (6종)',
            items: [
                { k: 'bb', l: '볼린저밴드(20)' },
                { k: 'supertrend', l: '슈퍼트렌드' },
                { k: 'avwap', l: '앵커드 VWAP' },
                { k: 'nwKernel', l: 'NW 커널 밴드' },
                { k: 'alphaTrend', l: 'AlphaTrend' },
                { k: 'donchian', l: '돈치안 20' }
            ]
        },
        {
            title: '🛰️ 퀀트 V2 · 타점 시그널 (4종)',
            items: [
                { k: 'kalman', l: '칼만 필터' },
                { k: 'gaussian', l: '가우시안 4극' },
                { k: 'td9', l: 'TD 시퀀셜 9' },
                { k: 'ictSignals', l: 'ICT·SMC 타점' }
            ]
        },
        {
            title: '📊 서브 지표 · 하단 창 (2종)',
            items: [
                { k: 'volume', l: '거래량 바' },
                { k: 'rsi', l: 'Wilder RSI(14) 창' }
            ]
        }
    ];
    const ALL_IND_KEYS = INDICATOR_GROUPS.flatMap(g => g.items.map(i => i.k));
    const DEFAULT_INDICATORS = {
        sma5: false, sma20: true, sma60: true, sma120: false,
        ema20: false, ema50: false, ema200: false,
        bb: false, supertrend: false, avwap: false, nwKernel: false, alphaTrend: false, donchian: false,
        kalman: false, gaussian: false, td9: false, ictSignals: false,
        volume: true, rsi: false
    };

    const PRESET_KR_TOP6 = [
        { code: '005930', name: '삼성전자' },
        { code: '000660', name: 'SK하이닉스' },
        { code: '373220', name: 'LG에너지솔루션' },
        { code: '207940', name: '삼성바이오로직스' },
        { code: '005380', name: '현대차' },
        { code: '105560', name: 'KB금융' }
    ];
    const PRESET_US_TOP6 = [
        { code: 'NVDA', name: 'NVIDIA' },
        { code: 'AAPL', name: 'Apple' },
        { code: 'MSFT', name: 'Microsoft' },
        { code: 'AMZN', name: 'Amazon' },
        { code: 'GOOGL', name: 'Alphabet' },
        { code: 'META', name: 'Meta Platforms' }
    ];

    const candleCache = new Map();
    const state = {
        open: false,
        layout: 4, // 4 | 6
        timeframe: 'dayCandle',
        tileHeight: DEFAULT_TILE_HEIGHT,
        source: 'watchlist', // mtf | watchlist | themes | kr6 | us6 | custom
        indicators: { ...DEFAULT_INDICATORS },
        tickers: [], // [{ code, name, tf, indOverride }]
        instances: [], // indexed by slotIdx: { chart, cSeries, extraSeries, rsiChart, rsiRo, ro, abort, box, rsiWrap, rsiBox, tileTf, candles, tileSeq }
        analyzedSlot: null, // slotIdx currently shown in bottom analysis panel
        analysisFilter: 'all', // all | buy | sell
        analysisShowAll: false,
        renderSeq: 0,
        resizeRaf: 0
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function normalizeTf(tf, fallback) {
        const raw = String(tf || '').trim();
        if (TF_SET.has(raw)) return raw;
        const low = raw.toLowerCase();
        if (low === '1h' || low === '60m') return 'minute60';
        if (low === '240m') return '4h';
        if (low === '30m') return 'minute30';
        if (low === '15m') return 'minute15';
        if (low === '5m') return 'minute5';
        return fallback && TF_SET.has(fallback) ? fallback : 'dayCandle';
    }

    function isIntradayTf(tf) {
        const t = String(tf || '').toLowerCase();
        return t.startsWith('minute') || /^\d+[mh]$/.test(t);
    }

    function clampHeight(h) {
        const n = Number(h);
        if (!Number.isFinite(n)) return DEFAULT_TILE_HEIGHT;
        return Math.max(MIN_TILE_HEIGHT, Math.min(MAX_TILE_HEIGHT, Math.round(n)));
    }

    function sanitizeIndicators(obj, base) {
        const out = { ...(base || DEFAULT_INDICATORS) };
        if (!obj || typeof obj !== 'object') return out;
        ALL_IND_KEYS.forEach(k => {
            if (typeof obj[k] === 'boolean') out[k] = obj[k];
        });
        return out;
    }

    function getTileIndicators(slotIdx) {
        const t = state.tickers[slotIdx];
        if (t && t.indOverride && typeof t.indOverride === 'object') {
            return sanitizeIndicators(t.indOverride, state.indicators);
        }
        return { ...state.indicators };
    }

    function countActiveIndicators(indObj) {
        const o = indObj || state.indicators;
        let c = 0;
        ALL_IND_KEYS.forEach(k => { if (o[k]) c++; });
        return c;
    }

    function isUsTicker(code) {
        if (typeof window.dajavataIsUsStock === 'function') return window.dajavataIsUsStock(code);
        const c = String(code || '').trim().toUpperCase();
        if (/^\d{6}$/.test(c) || /^Q\d{6}$/.test(c) || /^[0-9][0-9A-Z]{5}$/.test(c)) return false;
        return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c);
    }

    function loadPrefs() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (parsed && (parsed.layout === 4 || parsed.layout === 6)) state.layout = parsed.layout;
            if (parsed && parsed.timeframe) state.timeframe = normalizeTf(parsed.timeframe, 'dayCandle');
            if (parsed && parsed.tileHeight != null) state.tileHeight = clampHeight(parsed.tileHeight);
            if (parsed && parsed.indicators && typeof parsed.indicators === 'object') {
                state.indicators = sanitizeIndicators(parsed.indicators, DEFAULT_INDICATORS);
            }
            if (parsed && Array.isArray(parsed.tickers) && parsed.tickers.length >= 4) {
                state.tickers = parsed.tickers.slice(0, 6)
                    .filter(x => x && x.code)
                    .map(x => ({
                        code: String(x.code).trim().toUpperCase(),
                        name: String(x.name || x.code),
                        tf: normalizeTf(x.tf, state.timeframe),
                        indOverride: (x.indOverride && typeof x.indOverride === 'object') ? x.indOverride : null
                    }));
                state.source = parsed.source || 'custom';
            }
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                layout: state.layout,
                timeframe: state.timeframe,
                tileHeight: state.tileHeight,
                source: state.source,
                indicators: state.indicators,
                tickers: state.tickers.slice(0, 6).map(x => ({
                    code: x.code,
                    name: x.name,
                    tf: normalizeTf(x.tf, state.timeframe),
                    indOverride: x.indOverride || null
                }))
            }));
        } catch (e) {}
    }

    function getActiveScannerStock() {
        try {
            if (window.ChartScanner && typeof window.ChartScanner.getState === 'function') {
                const st = window.ChartScanner.getState();
                if (st && st.currentStock && st.currentStock.code) {
                    return {
                        code: String(st.currentStock.code).trim().toUpperCase(),
                        name: String(st.currentStock.name || st.currentStock.code)
                    };
                }
                if (st && st.selectedStockCode) {
                    const code = String(st.selectedStockCode).trim().toUpperCase();
                    const hit = (Array.isArray(window.allStocks) ? window.allStocks : []).find(s => String(s.code || '').toUpperCase() === code);
                    return { code, name: hit ? hit.name : code };
                }
            }
        } catch (e) {}
        if (state.tickers[0] && state.tickers[0].code) {
            return { code: state.tickers[0].code, name: state.tickers[0].name };
        }
        return { code: '005930', name: '삼성전자' };
    }

    function buildMtfTickers(stock, layoutCount) {
        const base = stock && stock.code ? stock : getActiveScannerStock();
        const tfs = layoutCount === 6 ? MTF_PRESET_6 : MTF_PRESET_4;
        return MTF_PRESET_6.map((fallbackTf, idx) => ({
            code: String(base.code).trim().toUpperCase(),
            name: String(base.name || base.code),
            tf: tfs[idx] || fallbackTf,
            indOverride: (state.tickers[idx] && state.tickers[idx].indOverride) || null
        }));
    }

    function applyBulkStockToAllTiles(code, name) {
        const cleanCode = String(code || '').trim().toUpperCase();
        const cleanName = String(name || cleanCode);
        if (!cleanCode) return;
        if (state.tickers.length < 6) {
            state.tickers = resolveTickersForSource(state.source);
        }
        state.tickers = state.tickers.slice(0, 6).map((t, idx) => ({
            code: cleanCode,
            name: cleanName,
            tf: normalizeTf(t && t.tf, MTF_PRESET_6[idx] || state.timeframe),
            indOverride: (t && t.indOverride) || null
        }));
        state.source = 'custom';
        savePrefs();
        renderGrid();
    }

    function getWatchlistTickers() {
        const list = [];
        const seen = new Set();
        const push = (code, name) => {
            const c = String(code || '').trim().toUpperCase();
            if (!c || seen.has(c)) return;
            seen.add(c);
            list.push({ code: c, name: String(name || c), tf: state.timeframe, indOverride: null });
        };
        try {
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            if (Array.isArray(wl)) wl.forEach(w => push(w.code, w.name));
        } catch (e) {}
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            if (tdb && Array.isArray(tdb.plans)) {
                tdb.plans.forEach(p => {
                    if (!p || p.isSample || p.id === 'plan-sample-1') return;
                    push(p.stockCode, p.stockName);
                });
            }
        } catch (e) {}
        PRESET_KR_TOP6.forEach(x => { if (list.length < 6) push(x.code, x.name); });
        return list.slice(0, 6);
    }

    function getThemeLeaderTickers() {
        const list = [];
        const seen = new Set();
        const details = window.globalThemeDetailsStore || {};
        const themes = Array.isArray(window.allThemes) ? window.allThemes.slice() : [];
        themes.sort((a, b) => (parseFloat(b.day1) || 0) - (parseFloat(a.day1) || 0));
        for (const th of themes) {
            const rows = details[th.name];
            if (Array.isArray(rows) && rows.length > 0) {
                const top = rows[0];
                const c = String(top.code || '').trim().toUpperCase();
                if (c && !seen.has(c)) {
                    seen.add(c);
                    list.push({ code: c, name: top.name || c, tf: state.timeframe, indOverride: null });
                    if (list.length >= 6) break;
                }
            }
        }
        PRESET_KR_TOP6.forEach(x => {
            if (list.length < 6 && !seen.has(x.code)) {
                seen.add(x.code);
                list.push({ code: x.code, name: x.name, tf: state.timeframe, indOverride: null });
            }
        });
        return list.slice(0, 6);
    }

    function resolveTickersForSource(src) {
        if (src === 'mtf') return buildMtfTickers(getActiveScannerStock(), state.layout);
        if (src === 'watchlist') return getWatchlistTickers();
        if (src === 'themes') return getThemeLeaderTickers();
        if (src === 'us6') return PRESET_US_TOP6.map(x => ({ ...x, tf: state.timeframe, indOverride: null }));
        if (src === 'kr6') return PRESET_KR_TOP6.map(x => ({ ...x, tf: state.timeframe, indOverride: null }));
        if (state.tickers.length >= 4) {
            const out = state.tickers.slice(0, 6).map(x => ({
                code: x.code,
                name: x.name,
                tf: normalizeTf(x.tf, state.timeframe),
                indOverride: x.indOverride || null
            }));
            while (out.length < 6) {
                const fb = PRESET_KR_TOP6[out.length % PRESET_KR_TOP6.length];
                out.push({ code: fb.code, name: fb.name, tf: state.timeframe, indOverride: null });
            }
            return out;
        }
        return getWatchlistTickers();
    }

    function disposeRsiSubChart(inst) {
        if (!inst) return;
        try { if (inst.rsiRo) inst.rsiRo.disconnect(); } catch (e) {}
        try { if (inst.rsiChart) inst.rsiChart.remove(); } catch (e) {}
        inst.rsiRo = null;
        inst.rsiChart = null;
        if (inst.rsiWrap) inst.rsiWrap.style.display = 'none';
        if (inst.rsiBox) inst.rsiBox.innerHTML = '';
    }

    function clearExtraSeries(inst) {
        if (!inst || !inst.chart) return;
        (inst.extraSeries || []).forEach(s => {
            try { inst.chart.removeSeries(s); } catch (e) {}
        });
        inst.extraSeries = [];
        try { if (inst.cSeries) inst.cSeries.setMarkers([]); } catch (e) {}
        disposeRsiSubChart(inst);
    }

    function disposeSlotInstance(slotIdx) {
        const inst = state.instances[slotIdx];
        if (!inst) return;
        try { if (inst.abort) inst.abort.abort(); } catch (e) {}
        try { if (inst.ro) inst.ro.disconnect(); } catch (e) {}
        disposeRsiSubChart(inst);
        try { if (inst.chart) inst.chart.remove(); } catch (e) {}
        state.instances[slotIdx] = null;
    }

    function disposeInstances() {
        for (let i = 0; i < state.instances.length; i++) {
            disposeSlotInstance(i);
        }
        state.instances = [];
    }

    function parseChartApiCandles(raw, tf) {
        const arr = (raw && (raw.priceInfos || raw.candles || raw.data)) || (Array.isArray(raw) ? raw : []);
        const isIntra = isIntradayTf(tf);
        const out = [];
        const seen = new Set();
        for (let i = 0; i < arr.length; i++) {
            const it = arr[i];
            if (!it) continue;
            const c = Number(it.closePrice ?? it.close ?? it.c ?? 0);
            if (!(c > 0)) continue;
            const o = Number(it.openPrice ?? it.open ?? it.o ?? c) || c;
            const h = Math.max(Number(it.highPrice ?? it.high ?? it.h ?? c) || c, o, c);
            const l = Math.min(Number(it.lowPrice ?? it.low ?? it.l ?? c) || c, o, c);
            const v = Number(it.accumulatedTradingVolume ?? it.volume ?? it.v ?? 0) || 0;
            let tVal = it.time;
            if (tVal == null) {
                const rawDt = String(it.localDateTime || it.localDate || it.date || '').replace(/\D/g, '');
                if (isIntra && rawDt.length >= 12) {
                    const y = Number(rawDt.slice(0, 4)), mo = Number(rawDt.slice(4, 6)) - 1, d = Number(rawDt.slice(6, 8));
                    const hh = Number(rawDt.slice(8, 10)), mm = Number(rawDt.slice(10, 12));
                    tVal = Math.floor(Date.UTC(y, mo, d, hh, mm) / 1000);
                } else if (rawDt.length >= 8) {
                    tVal = `${rawDt.slice(0, 4)}-${rawDt.slice(4, 6)}-${rawDt.slice(6, 8)}`;
                }
            }
            if (tVal == null) continue;
            const tk = String(tVal);
            if (seen.has(tk)) continue;
            seen.add(tk);
            out.push({ time: tVal, open: o, high: h, low: l, close: c, volume: v });
        }
        out.sort((a, b) => (typeof a.time === 'number' && typeof b.time === 'number') ? a.time - b.time : String(a.time).localeCompare(String(b.time)));
        return out.slice(-200);
    }

    async function fetchTileCandles(code, tf, signal) {
        const cleanTf = normalizeTf(tf, 'dayCandle');
        const key = `${String(code).toUpperCase()}_${cleanTf}`;
        const hit = candleCache.get(key);
        if (hit && (Date.now() - hit.ts) < CACHE_TTL_MS && hit.candles.length >= 5) {
            return hit.candles;
        }
        const url = `${API_BASE}/api/chart/${encodeURIComponent(code)}?periodType=${encodeURIComponent(cleanTf)}`;
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 16000);
        if (signal) signal.addEventListener('abort', () => ctrl.abort(), { once: true });
        try {
            const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const candles = parseChartApiCandles(json, cleanTf);
            if (candles.length < 3) throw new Error('Empty candles');
            candleCache.set(key, { ts: Date.now(), candles });
            return candles;
        } finally {
            clearTimeout(tm);
        }
    }

    // =========================================================================
    // Pure Causal Indicator Math Library (0% Lookahead, Fast <5ms/tile)
    // =========================================================================
    function calcSmaSeries(candles, period) {
        const out = [];
        let sum = 0;
        for (let i = 0; i < candles.length; i++) {
            sum += candles[i].close;
            if (i >= period) sum -= candles[i - period].close;
            if (i >= period - 1) out.push({ time: candles[i].time, value: sum / period });
        }
        return out;
    }

    function calcEmaSeries(candles, period) {
        if (!candles.length || candles.length < period) return [];
        const k = 2 / (period + 1);
        let sum = 0;
        for (let i = 0; i < period; i++) sum += candles[i].close;
        let ema = sum / period;
        const out = [{ time: candles[period - 1].time, value: ema }];
        for (let i = period; i < candles.length; i++) {
            ema = candles[i].close * k + ema * (1 - k);
            out.push({ time: candles[i].time, value: ema });
        }
        return out;
    }

    function calcAtrArray(candles, period) {
        const n = candles.length;
        const atr = new Array(n).fill(null);
        if (n < 2) return atr;
        const tr = new Array(n).fill(0);
        tr[0] = candles[0].high - candles[0].low;
        for (let i = 1; i < n; i++) {
            const pc = candles[i - 1].close;
            tr[i] = Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - pc), Math.abs(candles[i].low - pc));
        }
        if (n < period) return atr;
        let sum = 0;
        for (let i = 0; i < period; i++) sum += tr[i];
        atr[period - 1] = sum / period;
        for (let i = period; i < n; i++) {
            atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
        }
        return atr;
    }

    function calcWilderRsiArray(candles, period) {
        const n = candles.length;
        const rsi = new Array(n).fill(null);
        if (n <= period) return rsi;
        let avgGain = 0, avgLoss = 0;
        for (let i = 1; i <= period; i++) {
            const d = candles[i].close - candles[i - 1].close;
            if (d > 0) avgGain += d; else avgLoss -= d;
        }
        avgGain /= period;
        avgLoss /= period;
        rsi[period] = avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss));
        for (let i = period + 1; i < n; i++) {
            const d = candles[i].close - candles[i - 1].close;
            const g = d > 0 ? d : 0;
            const l = d < 0 ? -d : 0;
            avgGain = (avgGain * (period - 1) + g) / period;
            avgLoss = (avgLoss * (period - 1) + l) / period;
            rsi[i] = avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss));
        }
        return rsi;
    }

    function calcBollinger(candles, period, mult) {
        const upper = [], mid = [], lower = [];
        for (let i = period - 1; i < candles.length; i++) {
            let sum = 0;
            for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
            const m = sum / period;
            let sq = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const diff = candles[j].close - m;
                sq += diff * diff;
            }
            const sd = Math.sqrt(sq / period);
            upper.push({ time: candles[i].time, value: m + mult * sd });
            mid.push({ time: candles[i].time, value: m });
            lower.push({ time: candles[i].time, value: m - mult * sd });
        }
        return { upper, mid, lower };
    }

    function calcSuperTrend(candles, period, mult) {
        const n = candles.length;
        const atr = calcAtrArray(candles, period);
        const upPts = [], dnPts = [], signals = [];
        let dir = 1, upperBand = 0, lowerBand = 0;
        for (let i = period; i < n; i++) {
            const a = atr[i];
            if (a == null) continue;
            const hl2 = (candles[i].high + candles[i].low) / 2;
            const basicUp = hl2 + mult * a;
            const basicDn = hl2 - mult * a;
            if (i === period) {
                upperBand = basicUp;
                lowerBand = basicDn;
                dir = candles[i].close >= hl2 ? 1 : -1;
            } else {
                const prevClose = candles[i - 1].close;
                upperBand = (basicUp < upperBand || prevClose > upperBand) ? basicUp : upperBand;
                lowerBand = (basicDn > lowerBand || prevClose < lowerBand) ? basicDn : lowerBand;
                const prevDir = dir;
                if (dir === -1 && candles[i].close > upperBand) dir = 1;
                else if (dir === 1 && candles[i].close < lowerBand) dir = -1;
                if (prevDir !== dir) {
                    signals.push({ idx: i, time: candles[i].time, type: dir === 1 ? 'Buy' : 'Sell', source: '슈퍼트렌드', reason: dir === 1 ? '상승 추세 전환 돌파' : '하락 추세 이탈 전환', price: candles[i].close });
                }
            }
            if (dir === 1) {
                upPts.push({ time: candles[i].time, value: lowerBand });
                dnPts.push({ time: candles[i].time });
            } else {
                dnPts.push({ time: candles[i].time, value: upperBand });
                upPts.push({ time: candles[i].time });
            }
        }
        return { upPts, dnPts, signals };
    }

    function calcAnchoredVwap(candles) {
        const n = candles.length;
        if (n < 10) return { lowPts: [], highPts: [] };
        let lowIdx = 0, highIdx = 0;
        for (let i = 1; i < n; i++) {
            if (candles[i].low < candles[lowIdx].low) lowIdx = i;
            if (candles[i].high > candles[highIdx].high) highIdx = i;
        }
        const buildFrom = (startIdx) => {
            const pts = [];
            let cumPV = 0, cumV = 0;
            for (let i = startIdx; i < n; i++) {
                const tp = (candles[i].high + candles[i].low + candles[i].close) / 3;
                const v = Math.max(1, candles[i].volume || 1);
                cumPV += tp * v;
                cumV += v;
                pts.push({ time: candles[i].time, value: cumPV / cumV });
            }
            return pts;
        };
        return { lowPts: buildFrom(lowIdx), highPts: buildFrom(highIdx) };
    }

    function calcCausalNwKernel(candles, h, r, mult) {
        const n = candles.length;
        const mid = [], upper = [], lower = [], signals = [];
        const win = Math.min(48, n);
        const estArr = new Array(n).fill(null);
        for (let i = 8; i < n; i++) {
            let num = 0, den = 0;
            const start = Math.max(0, i - win);
            for (let j = start; j <= i; j++) {
                const dist = i - j;
                const w = Math.pow(1 + (dist * dist) / (2 * r * h * h), -r);
                num += candles[j].close * w;
                den += w;
            }
            const est = den > 0 ? num / den : candles[i].close;
            estArr[i] = est;
            let maeSum = 0, cnt = 0;
            for (let j = start; j <= i; j++) {
                if (estArr[j] != null) { maeSum += Math.abs(candles[j].close - estArr[j]); cnt++; }
            }
            const env = (cnt > 0 ? maeSum / cnt : 0) * mult;
            const u = est + env, l = est - env;
            mid.push({ time: candles[i].time, value: est });
            upper.push({ time: candles[i].time, value: u });
            lower.push({ time: candles[i].time, value: l });
            if (i > 12 && estArr[i - 1] != null) {
                if (candles[i - 1].low < l && candles[i].close > l && candles[i].close > candles[i].open) {
                    signals.push({ idx: i, time: candles[i].time, type: 'Buy', source: 'NW 커널', reason: '커널 하단 밴드 과매도 반등', price: candles[i].close });
                } else if (candles[i - 1].high > u && candles[i].close < u && candles[i].close < candles[i].open) {
                    signals.push({ idx: i, time: candles[i].time, type: 'Sell', source: 'NW 커널', reason: '커널 상단 밴드 과열 저항', price: candles[i].close });
                }
            }
        }
        return { mid, upper, lower, signals };
    }

    function calcAlphaTrend(candles, mult, period) {
        const n = candles.length;
        const atr = calcAtrArray(candles, period);
        const rsi = calcWilderRsiArray(candles, period);
        const upPts = [], dnPts = [], signals = [];
        const at = new Array(n).fill(null);
        let dir = 1;
        for (let i = period; i < n; i++) {
            const a = atr[i], r = rsi[i];
            if (a == null || r == null) continue;
            const upT = candles[i].low - a * mult;
            const dnT = candles[i].high + a * mult;
            const prev = at[i - 1] != null ? at[i - 1] : candles[i].close;
            const cur = r >= 50 ? Math.max(upT, prev) : Math.min(dnT, prev);
            at[i] = cur;
            const prevDir = dir;
            if (i >= period + 2 && at[i - 2] != null) {
                dir = cur >= at[i - 2] ? 1 : -1;
                if (prevDir !== dir) {
                    signals.push({ idx: i, time: candles[i].time, type: dir === 1 ? 'Buy' : 'Sell', source: 'AlphaTrend', reason: dir === 1 ? 'AlphaTrend 매수 전환' : 'AlphaTrend 매도 전환', price: candles[i].close });
                }
            }
            if (dir === 1) { upPts.push({ time: candles[i].time, value: cur }); dnPts.push({ time: candles[i].time }); }
            else { dnPts.push({ time: candles[i].time, value: cur }); upPts.push({ time: candles[i].time }); }
        }
        return { upPts, dnPts, signals };
    }

    function calcDonchian(candles, period) {
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.computeSplitDonchianBands === 'function') {
            try {
                const res = window.ChartQuantLabV2.computeSplitDonchianBands(candles);
                if (res && res.upper && res.upper.length) return res;
            } catch (e) {}
        }
        const upper = [], lower = [];
        for (let i = period - 1; i < candles.length; i++) {
            let hi = -Infinity, lo = Infinity;
            for (let j = i - period + 1; j <= i; j++) {
                if (candles[j].high > hi) hi = candles[j].high;
                if (candles[j].low < lo) lo = candles[j].low;
            }
            upper.push({ time: candles[i].time, value: hi });
            lower.push({ time: candles[i].time, value: lo });
        }
        return { upper, lower };
    }

    function calcKalmanLine(candles) {
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.computeSplitKalmanLine === 'function') {
            try {
                const res = window.ChartQuantLabV2.computeSplitKalmanLine(candles);
                if (res && res.length) return res;
            } catch (e) {}
        }
        const out = [];
        let x = candles[0] ? candles[0].close : 0, p = 1;
        const q = 0.04, r = 0.5;
        for (let i = 0; i < candles.length; i++) {
            p += q;
            const k = p / (p + r);
            x += k * (candles[i].close - x);
            p *= (1 - k);
            out.push({ time: candles[i].time, value: x });
        }
        return out;
    }

    function calcGaussianBands(candles) {
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.computeSplitGaussianBands === 'function') {
            try {
                const res = window.ChartQuantLabV2.computeSplitGaussianBands(candles);
                if (res && res.mid && res.mid.length) return res;
            } catch (e) {}
        }
        return calcBollinger(candles, 20, 1.8);
    }

    function calcTd9Markers(candles) {
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.computeSplitTDMarkers === 'function') {
            try {
                const res = window.ChartQuantLabV2.computeSplitTDMarkers(candles);
                if (Array.isArray(res)) return res;
            } catch (e) {}
        }
        const markers = [];
        let buyCnt = 0, sellCnt = 0;
        for (let i = 4; i < candles.length; i++) {
            if (candles[i].close < candles[i - 4].close) { buyCnt++; sellCnt = 0; }
            else if (candles[i].close > candles[i - 4].close) { sellCnt++; buyCnt = 0; }
            else { buyCnt = 0; sellCnt = 0; }
            if (buyCnt === 9) {
                markers.push({ time: candles[i].time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'TD9' });
                buyCnt = 0;
            } else if (sellCnt === 9) {
                markers.push({ time: candles[i].time, position: 'aboveBar', color: '#ef4444', shape: 'circle', text: 'TD9' });
                sellCnt = 0;
            }
        }
        return markers;
    }

    function calcCausalIctSignals(candles) {
        const n = candles.length;
        const signals = [];
        const lookback = 12;
        for (let i = lookback + 2; i < n; i++) {
            let prevLo = Infinity, prevHi = -Infinity;
            for (let j = i - lookback; j < i; j++) {
                if (candles[j].low < prevLo) prevLo = candles[j].low;
                if (candles[j].high > prevHi) prevHi = candles[j].high;
            }
            const c = candles[i];
            // Causal SSL Sweep + Bullish Reclaim or Bullish FVG breakout
            const bullFvg = candles[i - 2].high < c.low && c.close > c.open;
            const bearFvg = candles[i - 2].low > c.high && c.close < c.open;
            const sslSweep = c.low < prevLo && c.close > prevLo && c.close > c.open;
            const bslSweep = c.high > prevHi && c.close < prevHi && c.close < c.open;
            if (sslSweep) {
                signals.push({ idx: i, time: c.time, type: 'Buy', source: 'ICT·SMC', reason: 'SSL 유동성 스윕 반전 매수', price: c.close });
            } else if (bslSweep) {
                signals.push({ idx: i, time: c.time, type: 'Sell', source: 'ICT·SMC', reason: 'BSL 고점 유동성 스윕 저항', price: c.close });
            } else if (bullFvg && (!signals.length || i - signals[signals.length - 1].idx >= 4)) {
                signals.push({ idx: i, time: c.time, type: 'Buy', source: 'ICT·SMC', reason: 'Bullish FVG 상승 갭 돌파', price: c.close });
            } else if (bearFvg && (!signals.length || i - signals[signals.length - 1].idx >= 4)) {
                signals.push({ idx: i, time: c.time, type: 'Sell', source: 'ICT·SMC', reason: 'Bearish FVG 하락 갭 이탈', price: c.close });
            }
        }
        return signals;
    }

    // =========================================================================
    // Apply Active Indicators onto a Mounted Tile Chart (Zero Network Fetch!)
    // =========================================================================
    function applyTileIndicators(slotIdx) {
        const inst = state.instances[slotIdx];
        if (!inst || !inst.chart || !inst.cSeries || !inst.candles || inst.candles.length < 3) return;
        const candles = inst.candles;
        const ind = getTileIndicators(slotIdx);
        const ch = inst.chart;
        const cs = inst.cSeries;
        const LWC = window.LightweightCharts;
        clearExtraSeries(inst);

        const addLine = (data, color, lineWidth, lineStyle) => {
            if (!data || data.length < 2) return null;
            const s = ch.addLineSeries({
                color,
                lineWidth: lineWidth || 1.3,
                lineStyle: lineStyle != null ? lineStyle : 0,
                priceLineVisible: false,
                lastValueVisible: false
            });
            s.setData(data);
            inst.extraSeries.push(s);
            return s;
        };

        const markers = [];

        if (ind.sma5) addLine(calcSmaSeries(candles, 5), '#38bdf8', 1.15);
        if (ind.sma20) addLine(calcSmaSeries(candles, 20), '#f59e0b', 1.45);
        if (ind.sma60) addLine(calcSmaSeries(candles, 60), '#a855f7', 1.45);
        if (ind.sma120) addLine(calcSmaSeries(candles, 120), '#60a5fa', 1.25);
        if (ind.ema20) addLine(calcEmaSeries(candles, 20), '#22d3ee', 1.25, LWC.LineStyle.Dashed);
        if (ind.ema50) addLine(calcEmaSeries(candles, 50), '#c084fc', 1.25, LWC.LineStyle.Dashed);
        if (ind.ema200) addLine(calcEmaSeries(candles, 200), '#f43f5e', 1.35, LWC.LineStyle.Dashed);

        if (ind.bb) {
            const bb = calcBollinger(candles, 20, 2);
            addLine(bb.upper, 'rgba(96, 165, 250, 0.8)', 1.15);
            addLine(bb.mid, 'rgba(148, 163, 184, 0.65)', 1.0, LWC.LineStyle.Dashed);
            addLine(bb.lower, 'rgba(96, 165, 250, 0.8)', 1.15);
        }
        if (ind.supertrend) {
            const st = calcSuperTrend(candles, 10, 3.0);
            addLine(st.upPts, '#10b981', 1.7);
            addLine(st.dnPts, '#ef4444', 1.7);
            st.signals.slice(-16).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#10b981' : '#ef4444',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: s.type === 'Buy' ? 'ST↑' : 'ST↓'
            }));
        }
        if (ind.avwap) {
            const av = calcAnchoredVwap(candles);
            addLine(av.lowPts, '#f97316', 1.5);
            addLine(av.highPts, '#fb7185', 1.25, LWC.LineStyle.Dashed);
        }
        if (ind.nwKernel) {
            const nw = calcCausalNwKernel(candles, 8, 8, 2.5);
            addLine(nw.upper, 'rgba(192, 132, 252, 0.85)', 1.15, LWC.LineStyle.Dashed);
            addLine(nw.mid, '#c084fc', 1.45);
            addLine(nw.lower, 'rgba(192, 132, 252, 0.85)', 1.15, LWC.LineStyle.Dashed);
        }
        if (ind.alphaTrend) {
            const at = calcAlphaTrend(candles, 1.0, 14);
            addLine(at.upPts, '#2dd4bf', 1.7);
            addLine(at.dnPts, '#f43f5e', 1.7);
            at.signals.slice(-14).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#2dd4bf' : '#f43f5e',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: s.type === 'Buy' ? 'AT↑' : 'AT↓'
            }));
        }
        if (ind.donchian) {
            const dc = calcDonchian(candles, 20);
            addLine(dc.upper, '#38bdf8', 1.25);
            addLine(dc.lower, 'rgba(56, 189, 248, 0.55)', 1.1, LWC.LineStyle.Dashed);
        }
        if (ind.kalman) {
            addLine(calcKalmanLine(candles), '#10b981', 1.7);
        }
        if (ind.gaussian) {
            const gb = calcGaussianBands(candles);
            addLine(gb.mid, '#22d3ee', 1.5);
            addLine(gb.upper, 'rgba(16, 185, 129, 0.7)', 1.05, LWC.LineStyle.Dashed);
            addLine(gb.lower, 'rgba(239, 68, 68, 0.7)', 1.05, LWC.LineStyle.Dashed);
        }
        if (ind.td9) {
            calcTd9Markers(candles).slice(-20).forEach(m => markers.push(m));
        }
        if (ind.ictSignals) {
            calcCausalIctSignals(candles).slice(-18).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#34d399' : '#f87171',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: s.type === 'Buy' ? 'ICT' : 'ICT'
            }));
        }
        if (ind.volume) {
            try {
                const vSer = ch.addHistogramSeries({
                    priceFormat: { type: 'volume' },
                    priceScaleId: 'mc_vol',
                    lastValueVisible: false,
                    priceLineVisible: false
                });
                ch.priceScale('mc_vol').applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
                vSer.setData(candles.map(c => ({
                    time: c.time,
                    value: Number(c.volume) || 0,
                    color: c.close >= c.open ? 'rgba(239, 68, 68, 0.32)' : 'rgba(59, 130, 246, 0.32)'
                })));
                inst.extraSeries.push(vSer);
            } catch (e) {}
        }

        if (markers.length) {
            markers.sort((a, b) => (typeof a.time === 'number' && typeof b.time === 'number') ? a.time - b.time : String(a.time).localeCompare(String(b.time)));
            try { cs.setMarkers(markers.slice(-40)); } catch (e) {}
        }

        // Wilder RSI(14) Mini Sub-Pane
        if (ind.rsi && inst.rsiWrap && inst.rsiBox) {
            const rsiArr = calcWilderRsiArray(candles, 14);
            const rsiPts = [];
            let validCnt = 0;
            for (let i = 0; i < candles.length; i++) {
                if (rsiArr[i] != null) {
                    rsiPts.push({ time: candles[i].time, value: Number(rsiArr[i].toFixed(2)) });
                    validCnt++;
                } else {
                    rsiPts.push({ time: candles[i].time });
                }
            }
            if (validCnt >= 2) {
                inst.rsiWrap.style.display = 'flex';
                const rCh = LWC.createChart(inst.rsiBox, {
                    width: Math.max(200, inst.rsiBox.clientWidth || inst.box.clientWidth || 320),
                    height: RSI_PANE_HEIGHT,
                    ...getThemeChartOpts(inst.tileTf),
                    rightPriceScale: {
                        borderColor: getThemeChartOpts(inst.tileTf).rightPriceScale.borderColor,
                        scaleMargins: { top: 0.14, bottom: 0.14 }
                    },
                    timeScale: { visible: false }
                });
                const rSer = rCh.addLineSeries({
                    color: '#a78bfa',
                    lineWidth: 1.6,
                    priceLineVisible: false,
                    lastValueVisible: true,
                    autoscaleInfoProvider: () => ({ priceRange: { minValue: 5, maxValue: 95 } })
                });
                rSer.setData(rsiPts);
                rSer.createPriceLine({ price: 70, color: 'rgba(239, 68, 68, 0.5)', lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                rSer.createPriceLine({ price: 50, color: 'rgba(148, 163, 184, 0.35)', lineWidth: 1, lineStyle: LWC.LineStyle.Dotted, axisLabelVisible: false, title: '' });
                rSer.createPriceLine({ price: 30, color: 'rgba(16, 185, 129, 0.5)', lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                try {
                    const lr = ch.timeScale().getVisibleLogicalRange();
                    if (lr) rCh.timeScale().setVisibleLogicalRange(lr); else rCh.timeScale().fitContent();
                } catch (e) {}
                if (!inst._rsiRangeBound) {
                    inst._rsiRangeBound = true;
                    ch.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
                        if (inst.rsiChart && lr) {
                            try { inst.rsiChart.timeScale().setVisibleLogicalRange(lr); } catch (e) {}
                        }
                    });
                }
                if (typeof ResizeObserver !== 'undefined') {
                    const rro = new ResizeObserver(() => {
                        if (inst.rsiChart && inst.rsiBox.clientWidth > 80) {
                            try { inst.rsiChart.applyOptions({ width: inst.rsiBox.clientWidth, height: RSI_PANE_HEIGHT }); } catch (e) {}
                        }
                    });
                    rro.observe(inst.rsiBox);
                    inst.rsiRo = rro;
                }
                inst.rsiChart = rCh;
            }
        }

        // Update tile gear indicator badge
        const tileEl = document.querySelector(`.cs-mc-tile[data-mc-slot="${slotIdx}"]`);
        if (tileEl) {
            const gearBtn = tileEl.querySelector('[data-mc-tile-ind]');
            if (gearBtn) {
                const isCustom = !!(state.tickers[slotIdx] && state.tickers[slotIdx].indOverride);
                gearBtn.classList.toggle('is-custom', isCustom);
                gearBtn.textContent = `⚙ ${countActiveIndicators(ind)}`;
            }
        }
    }

    function applyIndicatorsToAllTiles() {
        for (let i = 0; i < state.layout; i++) {
            applyTileIndicators(i);
        }
        updateGlobalIndBadge();
        if (state.analyzedSlot != null) {
            renderTileAnalysisPanel(state.analyzedSlot);
        }
    }

    function updateGlobalIndBadge() {
        const btn = document.getElementById('cs-mc-btn-ind');
        if (btn) {
            btn.textContent = `📊 지표 (${countActiveIndicators(state.indicators)})`;
        }
    }

    // =========================================================================
    // Tile-Specific Causal Signal Extractor & 0%-Lookahead Backtest Engine
    // =========================================================================
    function formatBarTime(t, tf) {
        if (typeof t === 'number') {
            const d = new Date(t * 1000);
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(d.getUTCDate()).padStart(2, '0');
            const hh = String(d.getUTCHours()).padStart(2, '0');
            const mi = String(d.getUTCMinutes()).padStart(2, '0');
            return `${mm}-${dd} ${hh}:${mi}`;
        }
        return String(t || '-');
    }

    function computeTileSignalsAndBacktest(candles, ind, tf) {
        const n = candles.length;
        const allSignals = [];
        const activeNames = [];

        if (ind.ictSignals) {
            activeNames.push('ICT·SMC');
            calcCausalIctSignals(candles).forEach(s => allSignals.push(s));
        }
        if (ind.supertrend) {
            activeNames.push('슈퍼트렌드');
            calcSuperTrend(candles, 10, 3.0).signals.forEach(s => allSignals.push(s));
        }
        if (ind.alphaTrend) {
            activeNames.push('AlphaTrend');
            calcAlphaTrend(candles, 1.0, 14).signals.forEach(s => allSignals.push(s));
        }
        if (ind.nwKernel) {
            activeNames.push('NW 커널');
            calcCausalNwKernel(candles, 8, 8, 2.5).signals.forEach(s => allSignals.push(s));
        }
        if (ind.bb) {
            activeNames.push('볼린저밴드');
            const bb = calcBollinger(candles, 20, 2);
            const offset = 19;
            for (let k = 1; k < bb.lower.length; k++) {
                const i = offset + k;
                if (candles[i - 1].close < bb.lower[k - 1].value && candles[i].close >= bb.lower[k].value) {
                    allSignals.push({ idx: i, time: candles[i].time, type: 'Buy', source: '볼린저밴드', reason: '하단밴드 이탈 후 재진입 매수', price: candles[i].close });
                } else if (candles[i - 1].close > bb.upper[k - 1].value && candles[i].close <= bb.upper[k].value) {
                    allSignals.push({ idx: i, time: candles[i].time, type: 'Sell', source: '볼린저밴드', reason: '상단밴드 과열 이탈 매도', price: candles[i].close });
                }
            }
        }
        if (ind.donchian) {
            activeNames.push('돈치안 20');
            const dc = calcDonchian(candles, 20);
            const dcMapU = new Map(dc.upper.map(p => [String(p.time), p.value]));
            const dcMapL = new Map(dc.lower.map(p => [String(p.time), p.value]));
            for (let i = 21; i < n; i++) {
                const prevU = dcMapU.get(String(candles[i - 1].time));
                const prevL = dcMapL.get(String(candles[i - 1].time));
                if (prevU != null && candles[i].close > prevU && candles[i - 1].close <= prevU) {
                    allSignals.push({ idx: i, time: candles[i].time, type: 'Buy', source: '돈치안 20', reason: '20봉 신고가 채널 상향 돌파', price: candles[i].close });
                } else if (prevL != null && candles[i].close < prevL && candles[i - 1].close >= prevL) {
                    allSignals.push({ idx: i, time: candles[i].time, type: 'Sell', source: '돈치안 20', reason: '20봉 신저가 채널 하향 이탈', price: candles[i].close });
                }
            }
        }
        if (ind.kalman) {
            activeNames.push('칼만 필터');
            const kl = calcKalmanLine(candles);
            const klMap = new Map(kl.map(p => [String(p.time), p.value]));
            for (let i = 5; i < n; i++) {
                const k0 = klMap.get(String(candles[i].time)), k1 = klMap.get(String(candles[i - 1].time));
                if (k0 != null && k1 != null) {
                    if (candles[i - 1].close <= k1 && candles[i].close > k0) {
                        allSignals.push({ idx: i, time: candles[i].time, type: 'Buy', source: '칼만 필터', reason: '칼만 추세선 상향 돌파', price: candles[i].close });
                    } else if (candles[i - 1].close >= k1 && candles[i].close < k0) {
                        allSignals.push({ idx: i, time: candles[i].time, type: 'Sell', source: '칼만 필터', reason: '칼만 추세선 하향 이탈', price: candles[i].close });
                    }
                }
            }
        }
        if (ind.td9) {
            activeNames.push('TD9');
            const idxMap = new Map(candles.map((c, idx) => [String(c.time), idx]));
            calcTd9Markers(candles).forEach(m => {
                const idx = idxMap.get(String(m.time));
                if (idx != null) {
                    const isBuy = m.position === 'belowBar';
                    allSignals.push({ idx, time: m.time, type: isBuy ? 'Buy' : 'Sell', source: 'TD9', reason: isBuy ? 'TD9 하락 피로 바닥 완성' : 'TD9 상승 피로 고점 경계', price: candles[idx].close });
                }
            });
        }
        if (ind.sma20 && ind.sma60) {
            activeNames.push('SMA 20/60');
            const s20 = new Map(calcSmaSeries(candles, 20).map(p => [String(p.time), p.value]));
            const s60 = new Map(calcSmaSeries(candles, 60).map(p => [String(p.time), p.value]));
            for (let i = 61; i < n; i++) {
                const a0 = s20.get(String(candles[i].time)), b0 = s60.get(String(candles[i].time));
                const a1 = s20.get(String(candles[i - 1].time)), b1 = s60.get(String(candles[i - 1].time));
                if (a0 != null && b0 != null && a1 != null && b1 != null) {
                    if (a1 <= b1 && a0 > b0) allSignals.push({ idx: i, time: candles[i].time, type: 'Buy', source: 'SMA 20/60', reason: '20/60 이평 골든크로스', price: candles[i].close });
                    else if (a1 >= b1 && a0 < b0) allSignals.push({ idx: i, time: candles[i].time, type: 'Sell', source: 'SMA 20/60', reason: '20/60 이평 데드크로스', price: candles[i].close });
                }
            }
        }
        if (ind.rsi || allSignals.length === 0) {
            if (ind.rsi) activeNames.push('Wilder RSI(14)');
            const rsiArr = calcWilderRsiArray(candles, 14);
            for (let i = 16; i < n; i++) {
                if (rsiArr[i] != null && rsiArr[i - 1] != null) {
                    if (rsiArr[i - 1] <= 30 && rsiArr[i] > 30) {
                        allSignals.push({ idx: i, time: candles[i].time, type: 'Buy', source: 'Wilder RSI', reason: 'RSI(14) 30 과매도 탈출 반등', price: candles[i].close });
                    } else if (rsiArr[i - 1] >= 70 && rsiArr[i] < 70) {
                        allSignals.push({ idx: i, time: candles[i].time, type: 'Sell', source: 'Wilder RSI', reason: 'RSI(14) 70 과매수 하향 이탈', price: candles[i].close });
                    }
                }
            }
        }
        if (allSignals.length === 0) {
            // Fallback baseline ICT+MA20 cross so user always gets meaningful analysis even if only SMA20 is on
            calcCausalIctSignals(candles).forEach(s => allSignals.push(s));
        }

        // Enrich with forward +5 / +10 / +20 bar outcomes (directional: Buy = +chg, Sell = -chg)
        const enriched = allSignals.map(s => {
            const p0 = s.price;
            const dir = s.type === 'Buy' ? 1 : -1;
            const calcFwd = (bars) => {
                const ti = s.idx + bars;
                if (ti >= n || !(p0 > 0)) return null;
                return ((candles[ti].close - p0) / p0) * 100 * dir;
            };
            return {
                ...s,
                timeLabel: formatBarTime(s.time, tf),
                fwd5: calcFwd(5),
                fwd10: calcFwd(10),
                fwd20: calcFwd(20)
            };
        }).sort((a, b) => b.idx - a.idx);

        // Compute forward summary
        const f5 = enriched.filter(s => s.fwd5 != null);
        const f10 = enriched.filter(s => s.fwd10 != null);
        const f20 = enriched.filter(s => s.fwd20 != null);
        const avg = (arr, key) => arr.length ? arr.reduce((acc, x) => acc + x[key], 0) / arr.length : null;
        const win5 = f5.length ? (f5.filter(x => x.fwd5 > 0).length / f5.length) * 100 : null;

        // 0%-Lookahead Long-Only Backtest: enter on next-bar open after Buy signal, exit on Sell signal or 10 bars (fee 0.25% RT)
        const chrono = enriched.slice().reverse();
        const feePct = 0.25;
        let equity = 100, peak = 100, maxDd = 0;
        let inPos = false, entryPx = 0, entryIdx = -1;
        let wins = 0, losses = 0, grossWin = 0, grossLoss = 0;
        const trades = [];
        const sigByIdx = new Map();
        chrono.forEach(s => {
            if (!sigByIdx.has(s.idx)) sigByIdx.set(s.idx, s);
            else if (s.type === 'Buy') sigByIdx.set(s.idx, s);
        });
        for (let i = 0; i < n - 1; i++) {
            const sig = sigByIdx.get(i);
            if (!inPos && sig && sig.type === 'Buy') {
                entryPx = candles[i + 1].open || candles[i + 1].close;
                entryIdx = i + 1;
                inPos = entryPx > 0;
            } else if (inPos && ((sig && sig.type === 'Sell') || (i - entryIdx >= 10) || i === n - 2)) {
                const exitPx = candles[i + 1].open || candles[i + 1].close;
                const retPct = ((exitPx - entryPx) / entryPx) * 100 - feePct;
                equity *= (1 + retPct / 100);
                if (equity > peak) peak = equity;
                const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
                if (dd > maxDd) maxDd = dd;
                if (retPct > 0) { wins++; grossWin += retPct; } else { losses++; grossLoss += Math.abs(retPct); }
                trades.push({ entryIdx, exitIdx: i + 1, retPct });
                inPos = false;
            }
        }
        const totalTrades = wins + losses;
        const btWinRate = totalTrades ? (wins / totalTrades) * 100 : null;
        const btCumRet = equity - 100;
        const btPf = grossLoss > 0 ? (grossWin / grossLoss) : (grossWin > 0 ? 9.99 : null);

        return {
            signals: enriched,
            activeNames,
            buyCount: enriched.filter(s => s.type === 'Buy').length,
            sellCount: enriched.filter(s => s.type === 'Sell').length,
            win5,
            avg5: avg(f5, 'fwd5'),
            avg10: avg(f10, 'fwd10'),
            avg20: avg(f20, 'fwd20'),
            backtest: {
                totalTrades,
                winRate: btWinRate,
                cumRet: btCumRet,
                pf: btPf,
                mdd: maxDd
            }
        };
    }

    function renderTileAnalysisPanel(slotIdx) {
        const panel = document.getElementById('cs-mc-analysis-panel');
        if (!panel) return;
        document.querySelectorAll('.cs-mc-tile').forEach(el => {
            el.classList.toggle('is-analyzed', Number(el.getAttribute('data-mc-slot')) === slotIdx);
        });
        if (slotIdx == null) {
            panel.style.display = 'none';
            panel.innerHTML = '';
            return;
        }
        const item = state.tickers[slotIdx];
        const inst = state.instances[slotIdx];
        if (!item) return;
        panel.style.display = 'block';
        const tf = normalizeTf(item.tf, state.timeframe);
        const tfLbl = TF_LABEL_MAP[tf] || tf;

        if (!inst || !inst.candles || inst.candles.length < 5) {
            panel.innerHTML = `
                <div class="cs-mc-an-head">
                    <div class="cs-mc-an-title">🎯 타일 #${slotIdx + 1} 분석 · <strong>${esc(item.name)}</strong> (${esc(item.code)} · ${esc(tfLbl)})</div>
                    <button type="button" class="cs-mc-mini-btn" id="cs-mc-an-close">✕ 패널 닫기</button>
                </div>
                <div style="padding:18px; text-align:center; color:#94a3b8; font-size:12.5px;">해당 타일의 실시간 캔들 데이터를 불러오는 중입니다. 완료 시 자동으로 갱신됩니다.</div>
            `;
            const cb = panel.querySelector('#cs-mc-an-close');
            if (cb) cb.addEventListener('click', () => { state.analyzedSlot = null; renderTileAnalysisPanel(null); });
            return;
        }

        const isUs = isUsTicker(item.code);
        const ind = getTileIndicators(slotIdx);
        const res = computeTileSignalsAndBacktest(inst.candles, ind, tf);
        const filtered = res.signals.filter(s => {
            if (state.analysisFilter === 'buy') return s.type === 'Buy';
            if (state.analysisFilter === 'sell') return s.type === 'Sell';
            return true;
        });
        const rows = state.analysisShowAll ? filtered : filtered.slice(0, 12);
        const fmtPct = (v) => v == null ? '<span style="color:#64748b;">-</span>' : `<span style="color:${v >= 0 ? '#34d399' : '#f87171'}; font-weight:700;">${v >= 0 ? '+' : ''}${v.toFixed(2)}%</span>`;

        panel.innerHTML = `
            <div class="cs-mc-an-head">
                <div class="cs-mc-an-title">
                    <span>🎯 선택 타일 타점 신호 · 백테스트</span>
                    <span class="cs-mc-an-badge">${item.name.includes(item.code) ? esc(item.name) : `${esc(item.name)} (${esc(item.code)})`}</span>
                    <span class="cs-mc-tf-pill">${esc(tfLbl)} · ${inst.candles.length}봉</span>
                    <span class="cs-mc-an-sub">활성 엔진: ${esc(res.activeNames.length ? res.activeNames.join(' · ') : '기본(ICT/RSI)')}</span>
                </div>
                <div class="cs-mc-an-actions">
                    <button type="button" class="cs-mc-mini-btn" id="cs-mc-an-jump">🔍 단일 차트로 확대</button>
                    <button type="button" class="cs-mc-mini-btn" id="cs-mc-an-close">✕ 닫기</button>
                </div>
            </div>
            <div class="cs-mc-an-kpis">
                <div class="cs-mc-an-kpi">
                    <div class="cs-mc-an-kpi-lbl">포착 타점 (${esc(tfLbl)})</div>
                    <div class="cs-mc-an-kpi-val">${res.signals.length}건 <span style="font-size:11px; color:#94a3b8;">(매수 ${res.buyCount} · 매도 ${res.sellCount})</span></div>
                </div>
                <div class="cs-mc-an-kpi">
                    <div class="cs-mc-an-kpi-lbl">+5봉 방향 적중률 / 평균</div>
                    <div class="cs-mc-an-kpi-val">${res.win5 != null ? `${res.win5.toFixed(1)}%` : '-'} · ${fmtPct(res.avg5)}</div>
                </div>
                <div class="cs-mc-an-kpi">
                    <div class="cs-mc-an-kpi-lbl">+10봉 / +20봉 평균</div>
                    <div class="cs-mc-an-kpi-val">${fmtPct(res.avg10)} / ${fmtPct(res.avg20)}</div>
                </div>
                <div class="cs-mc-an-kpi">
                    <div class="cs-mc-an-kpi-lbl">0% 미래참조 백테스트 (익봉 시가 · 비용 0.25%)</div>
                    <div class="cs-mc-an-kpi-val">${res.backtest.totalTrades}회 · 승률 ${res.backtest.winRate != null ? `${res.backtest.winRate.toFixed(1)}%` : '-'} · 누적 ${fmtPct(res.backtest.cumRet)}</div>
                </div>
                <div class="cs-mc-an-kpi">
                    <div class="cs-mc-an-kpi-lbl">손익비(PF) / 최대낙폭(MDD)</div>
                    <div class="cs-mc-an-kpi-val">PF ${res.backtest.pf != null ? res.backtest.pf.toFixed(2) : '-'} · <span style="color:#f87171;">-${res.backtest.mdd.toFixed(2)}%</span></div>
                </div>
            </div>
            <div class="cs-mc-an-filters">
                <div class="cs-mc-seg">
                    <button type="button" class="cs-mc-btn${state.analysisFilter === 'all' ? ' active' : ''}" data-an-flt="all">전체 (${res.signals.length})</button>
                    <button type="button" class="cs-mc-btn${state.analysisFilter === 'buy' ? ' active' : ''}" data-an-flt="buy">매수·롱 (${res.buyCount})</button>
                    <button type="button" class="cs-mc-btn${state.analysisFilter === 'sell' ? ' active' : ''}" data-an-flt="sell">매도·숏 (${res.sellCount})</button>
                </div>
                <span class="cs-mc-an-note">※ 하단 기본 'AI 시그널 분석 리포트'는 단일 차트(일봉) 기준으로 독립 유지됩니다.</span>
            </div>
            <div class="cs-mc-an-table-wrap">
                <table class="cs-mc-an-table">
                    <thead>
                        <tr><th>발생 봉 (${esc(tfLbl)})</th><th>지표 엔진</th><th>신호</th><th>진입가</th><th>근거</th><th>+5봉</th><th>+10봉</th><th>+20봉</th></tr>
                    </thead>
                    <tbody>
                        ${rows.length ? rows.map(r => `
                            <tr>
                                <td style="font-family:monospace;">${esc(r.timeLabel)}</td>
                                <td><span class="cs-mc-an-src">${esc(r.source)}</span></td>
                                <td><span class="cs-mc-an-sig ${r.type === 'Buy' ? 'buy' : 'sell'}">${r.type === 'Buy' ? '▲ 매수' : '▼ 매도'}</span></td>
                                <td style="font-family:monospace;">${esc(formatPx(r.price, isUs))}</td>
                                <td>${esc(r.reason)}</td>
                                <td>${fmtPct(r.fwd5)}</td>
                                <td>${fmtPct(r.fwd10)}</td>
                                <td>${fmtPct(r.fwd20)}</td>
                            </tr>
                        `).join('') : '<tr><td colspan="8" style="text-align:center; padding:16px; color:#94a3b8;">활성화된 지표 기준 최근 포착된 타점이 없습니다. 상단 [📊 지표]에서 슈퍼트렌드·ICT·볼린저 등을 켜보세요.</td></tr>'}
                    </tbody>
                </table>
                ${filtered.length > 12 ? `<div style="text-align:center; padding-top:8px;"><button type="button" class="cs-mc-mini-btn" id="cs-mc-an-toggle-all">${state.analysisShowAll ? '접기 (최근 12건)' : `전체 ${filtered.length}건 모두 보기 ▾`}</button></div>` : ''}
            </div>
        `;

        panel.querySelectorAll('[data-an-flt]').forEach(b => b.addEventListener('click', () => {
            state.analysisFilter = b.getAttribute('data-an-flt') || 'all';
            state.analysisShowAll = false;
            renderTileAnalysisPanel(slotIdx);
        }));
        const toggleAllBtn = panel.querySelector('#cs-mc-an-toggle-all');
        if (toggleAllBtn) toggleAllBtn.addEventListener('click', () => {
            state.analysisShowAll = !state.analysisShowAll;
            renderTileAnalysisPanel(slotIdx);
        });
        const jumpBtn = panel.querySelector('#cs-mc-an-jump');
        if (jumpBtn) jumpBtn.addEventListener('click', () => {
            close();
            if (window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                window.ChartScanner.selectStock(item.code, item.name);
            }
        });
        const closeBtn = panel.querySelector('#cs-mc-an-close');
        if (closeBtn) closeBtn.addEventListener('click', () => {
            state.analyzedSlot = null;
            renderTileAnalysisPanel(null);
        });
    }

    // =========================================================================
    // Formatting, Theme, Popovers & Resizer
    // =========================================================================
    function formatPx(px, isUs) {
        if (!(px > 0)) return '-';
        if (isUs) return `$${px.toFixed(2)}`;
        return `${new Intl.NumberFormat('ko-KR').format(Math.round(px))}원`;
    }

    function getThemeChartOpts(tileTf) {
        const isLight = document.body && document.body.classList.contains('light-theme');
        return {
            layout: {
                background: { type: 'solid', color: isLight ? '#ffffff' : '#0b101b' },
                textColor: isLight ? '#334155' : '#94a3b8',
                fontSize: 10
            },
            grid: {
                vertLines: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(148,163,184,0.08)' },
                horzLines: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(148,163,184,0.08)' }
            },
            rightPriceScale: { borderColor: isLight ? '#cbd5e1' : 'rgba(148,163,184,0.18)' },
            timeScale: { borderColor: isLight ? '#cbd5e1' : 'rgba(148,163,184,0.18)', timeVisible: isIntradayTf(tileTf) },
            crosshair: { mode: 0 },
            handleScroll: { mouseWheel: true, pressedMouseMove: true },
            handleScale: { mouseWheel: true, pinch: true }
        };
    }

    function getUniformActiveTf() {
        const active = state.tickers.slice(0, state.layout);
        if (!active.length) return state.timeframe;
        const first = normalizeTf(active[0].tf, state.timeframe);
        for (let i = 1; i < active.length; i++) {
            if (normalizeTf(active[i].tf, state.timeframe) !== first) return null;
        }
        return first;
    }

    function updateTopbarTfHighlights() {
        const ov = document.getElementById('cs-multichart-overlay');
        if (!ov) return;
        const uniform = getUniformActiveTf();
        ov.querySelectorAll('[data-mc-tf]').forEach(b => {
            b.classList.toggle('active', uniform !== null && b.getAttribute('data-mc-tf') === uniform);
        });
        const mixedBadge = ov.querySelector('#cs-mc-mixed-tf-badge');
        if (mixedBadge) {
            mixedBadge.style.display = uniform === null ? 'inline-flex' : 'none';
        }
    }

    function updateHeightPresetHighlights() {
        const ov = document.getElementById('cs-multichart-overlay');
        if (!ov) return;
        ov.querySelectorAll('[data-mc-height]').forEach(b => {
            const targetH = Number(b.getAttribute('data-mc-height'));
            b.classList.toggle('active', Math.abs(state.tileHeight - targetH) <= 12);
        });
        const lbl = ov.querySelector('#cs-mc-resizer-label');
        if (lbl) {
            lbl.textContent = `↕ 드래그하여 모든 멀티차트 높이 조절 (현재 ${state.tileHeight}px · 더블클릭 기본 ${DEFAULT_TILE_HEIGHT}px 복귀)`;
        }
    }

    function applyTileHeight(nextH, persist) {
        const h = clampHeight(nextH);
        state.tileHeight = h;
        const ov = document.getElementById('cs-multichart-overlay');
        if (ov) {
            ov.style.setProperty('--cs-mc-tile-h', `${h}px`);
            ov.querySelectorAll('.cs-mc-chart-box').forEach(box => {
                box.style.height = `${h}px`;
            });
        }
        if (state.resizeRaf) cancelAnimationFrame(state.resizeRaf);
        state.resizeRaf = requestAnimationFrame(() => {
            state.resizeRaf = 0;
            state.instances.forEach(inst => {
                if (inst && inst.chart && inst.box && inst.box.clientWidth > 60) {
                    try { inst.chart.applyOptions({ width: inst.box.clientWidth, height: state.tileHeight }); } catch (e) {}
                }
            });
        });
        updateHeightPresetHighlights();
        if (persist) savePrefs();
    }

    function getVisibleRowCount() {
        const grid = document.getElementById('cs-mc-grid');
        if (!grid) return 2;
        try {
            const tpl = window.getComputedStyle(grid).gridTemplateColumns || '';
            const cols = tpl.trim() ? tpl.trim().split(/\s+/).length : (state.layout === 6 ? 3 : 2);
            return Math.max(1, Math.ceil(state.layout / Math.max(1, cols)));
        } catch (e) {
            return 2;
        }
    }

    function bindMultiChartResizer(ov) {
        const handle = ov.querySelector('#cs-mc-resizer');
        if (!handle) return;
        let dragging = false;
        let activePointerId = null;
        let startY = 0;
        let startH = state.tileHeight;
        let rowCount = 2;

        const finishDrag = () => {
            if (!dragging) return;
            dragging = false;
            handle.classList.remove('dragging');
            document.body.style.userSelect = '';
            window.removeEventListener('blur', finishDrag);
            if (activePointerId != null) {
                try { handle.releasePointerCapture(activePointerId); } catch (e) {}
                activePointerId = null;
            }
            savePrefs();
        };

        handle.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            dragging = true;
            activePointerId = e.pointerId;
            startY = e.clientY;
            startH = state.tileHeight;
            rowCount = getVisibleRowCount();
            handle.classList.add('dragging');
            document.body.style.userSelect = 'none';
            window.addEventListener('blur', finishDrag);
            try { handle.setPointerCapture(e.pointerId); } catch (err) {}
            e.preventDefault();
        });

        handle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const dy = e.clientY - startY;
            const deltaPerTile = dy / Math.max(1, rowCount);
            applyTileHeight(startH + deltaPerTile, false);
        });

        handle.addEventListener('pointerup', finishDrag);
        handle.addEventListener('pointercancel', finishDrag);
        handle.addEventListener('lostpointercapture', finishDrag);
        handle.addEventListener('dblclick', () => applyTileHeight(DEFAULT_TILE_HEIGHT, true));
    }

    function getSearchPool() {
        const out = [];
        const seen = new Set();
        const add = (code, name) => {
            const c = String(code || '').trim().toUpperCase();
            if (!c || seen.has(c)) return;
            seen.add(c);
            out.push({ code: c, name: String(name || c) });
        };
        if (Array.isArray(window.allStocks)) window.allStocks.forEach(s => add(s.code, s.name));
        if (window.ChartScanner && typeof window.ChartScanner.getState === 'function') {
            const st = window.ChartScanner.getState();
            (st.overseasUniverse || []).forEach(s => add(s.code || s.ticker, s.name));
        }
        PRESET_US_TOP6.forEach(x => add(x.code, x.name));
        PRESET_KR_TOP6.forEach(x => add(x.code, x.name));
        return out;
    }

    function syncIndicatorsFromMainScanner() {
        const next = { ...state.indicators };
        try {
            if (window.ChartScanner && typeof window.ChartScanner.getState === 'function') {
                const cs = window.ChartScanner.getState();
                next.ictSignals = !!cs.showICTSignals;
                next.rsi = !!cs.showWilderRSI;
            }
            if (window.ChartQuantLab && typeof window.ChartQuantLab.getState === 'function') {
                const ql = window.ChartQuantLab.getState();
                next.avwap = !!ql.showAvwap;
                next.nwKernel = !!ql.showNw;
                next.alphaTrend = !!ql.showAtrend;
                if (typeof ql.showTop5 === 'boolean') next.supertrend = !!ql.showTop5;
                if (typeof ql.showClassic === 'boolean') next.bb = !!ql.showClassic;
            }
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function') {
                const v2 = new Set(window.ChartQuantLabV2.getActiveKeys() || []);
                next.kalman = v2.has('kalman');
                next.gaussian = v2.has('gaussian');
                next.donchian = v2.has('turtle');
                next.td9 = v2.has('tdseq');
            }
        } catch (e) {}
        return next;
    }

    function openIndicatorPopover(anchorEl, slotIdx) {
        const prev = document.querySelector('.cs-mc-ind-pop');
        if (prev) {
            const sameTarget = prev.getAttribute('data-ind-slot') === String(slotIdx == null ? 'global' : slotIdx);
            prev.remove();
            if (sameTarget) return;
        }
        const isGlobal = slotIdx == null;
        const currentInd = isGlobal ? { ...state.indicators } : getTileIndicators(slotIdx);
        const host = isGlobal ? document.getElementById('cs-multichart-overlay') : anchorEl.closest('.cs-mc-tile');
        if (!host) return;

        const pop = document.createElement('div');
        pop.className = `cs-mc-ind-pop${isGlobal ? ' is-global' : ' is-tile'}`;
        pop.setAttribute('data-ind-slot', isGlobal ? 'global' : String(slotIdx));
        const tileTitle = !isGlobal && state.tickers[slotIdx]
            ? `타일 #${slotIdx + 1} (${esc(state.tickers[slotIdx].name)}) 개별 지표`
            : `전체 ${state.layout}분할 차트 공통 지표`;

        pop.innerHTML = `
            <div class="cs-mc-ind-pop-head">
                <span>${isGlobal ? '📊' : '⚙'} ${tileTitle}</span>
                <button type="button" class="cs-mc-mini-btn" data-mc-ind-close>✕</button>
            </div>
            <div class="cs-mc-ind-pop-body">
                ${INDICATOR_GROUPS.map(g => `
                    <div class="cs-mc-ind-sec">
                        <div class="cs-mc-ind-sec-title">${g.title}</div>
                        <div class="cs-mc-ind-grid">
                            ${g.items.map(it => `
                                <label class="cs-mc-ind-chk">
                                    <input type="checkbox" data-mc-ind-key="${it.k}"${currentInd[it.k] ? ' checked' : ''}>
                                    <span>${it.l}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>
                `).join('')}
            </div>
            <div class="cs-mc-ind-pop-foot">
                <button type="button" class="cs-mc-mini-btn" data-mc-ind-sync>🔗 단일차트 활성지표 따라가기</button>
                ${isGlobal
                    ? `<button type="button" class="cs-mc-mini-btn" data-mc-ind-reset>기본값</button>`
                    : `<button type="button" class="cs-mc-mini-btn" data-mc-ind-clear-ov>↺ 전체 공통 복귀</button>`
                }
            </div>
        `;
        host.appendChild(pop);

        pop.addEventListener('click', (e) => e.stopPropagation());
        const closePop = () => {
            pop.remove();
            document.removeEventListener('click', onDocClick, true);
        };
        const onDocClick = (e) => {
            if (!pop.contains(e.target) && !anchorEl.contains(e.target)) closePop();
        };
        setTimeout(() => document.addEventListener('click', onDocClick, true), 10);

        const closeBtn = pop.querySelector('[data-mc-ind-close]');
        if (closeBtn) closeBtn.addEventListener('click', closePop);

        pop.querySelectorAll('input[data-mc-ind-key]').forEach(inp => {
            inp.addEventListener('change', () => {
                const k = inp.getAttribute('data-mc-ind-key');
                if (isGlobal) {
                    state.indicators[k] = !!inp.checked;
                    savePrefs();
                    applyIndicatorsToAllTiles();
                } else if (state.tickers[slotIdx]) {
                    const base = getTileIndicators(slotIdx);
                    base[k] = !!inp.checked;
                    state.tickers[slotIdx].indOverride = base;
                    savePrefs();
                    applyTileIndicators(slotIdx);
                    if (state.analyzedSlot === slotIdx) renderTileAnalysisPanel(slotIdx);
                }
            });
        });

        const syncBtn = pop.querySelector('[data-mc-ind-sync]');
        if (syncBtn) {
            syncBtn.addEventListener('click', () => {
                const synced = syncIndicatorsFromMainScanner();
                if (isGlobal) {
                    state.indicators = synced;
                    savePrefs();
                    applyIndicatorsToAllTiles();
                } else if (state.tickers[slotIdx]) {
                    state.tickers[slotIdx].indOverride = synced;
                    savePrefs();
                    applyTileIndicators(slotIdx);
                    if (state.analyzedSlot === slotIdx) renderTileAnalysisPanel(slotIdx);
                }
                pop.querySelectorAll('input[data-mc-ind-key]').forEach(inp => {
                    inp.checked = !!synced[inp.getAttribute('data-mc-ind-key')];
                });
            });
        }

        const resetBtn = pop.querySelector('[data-mc-ind-reset]');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                state.indicators = { ...DEFAULT_INDICATORS };
                state.tickers.forEach(t => { if (t) t.indOverride = null; });
                savePrefs();
                applyIndicatorsToAllTiles();
                pop.querySelectorAll('input[data-mc-ind-key]').forEach(inp => {
                    inp.checked = !!DEFAULT_INDICATORS[inp.getAttribute('data-mc-ind-key')];
                });
            });
        }

        const clearOvBtn = pop.querySelector('[data-mc-ind-clear-ov]');
        if (clearOvBtn && !isGlobal && state.tickers[slotIdx]) {
            clearOvBtn.addEventListener('click', () => {
                state.tickers[slotIdx].indOverride = null;
                savePrefs();
                applyTileIndicators(slotIdx);
                if (state.analyzedSlot === slotIdx) renderTileAnalysisPanel(slotIdx);
                pop.querySelectorAll('input[data-mc-ind-key]').forEach(inp => {
                    inp.checked = !!state.indicators[inp.getAttribute('data-mc-ind-key')];
                });
            });
        }
    }

    function bindBulkStockSearch(ov) {
        const wrap = ov.querySelector('#cs-mc-bulk-stock-wrap');
        const inp = ov.querySelector('#cs-mc-bulk-stock-inp');
        const listEl = ov.querySelector('#cs-mc-bulk-stock-list');
        if (!wrap || !inp || !listEl) return;
        const pool = getSearchPool();

        const renderMatches = (q) => {
            const t = String(q || '').trim().toLowerCase();
            let hits = t
                ? pool.filter(x => x.code.toLowerCase().includes(t) || x.name.toLowerCase().includes(t)).slice(0, 14)
                : [...PRESET_KR_TOP6.slice(0, 4), ...PRESET_US_TOP6.slice(0, 4)];
            if (t && /^[a-z][a-z0-9.\-]{0,6}$/i.test(t) && !hits.some(x => x.code.toLowerCase() === t)) {
                hits.unshift({ code: t.toUpperCase(), name: `${t.toUpperCase()} (미국 직접 조회)` });
            }
            listEl.innerHTML = `
                <div class="cs-mc-bulk-hint">선택 시 현재 ${state.layout}분할 전체에 종목 일괄 적용 (개별 주기 유지)</div>
                ${hits.map(x => `
                    <div class="cs-mc-swap-row">
                        <button type="button" class="cs-mc-swap-item" data-bulk-code="${esc(x.code)}" data-bulk-name="${esc(x.name)}">
                            <span>${esc(x.name)}</span>
                            <span style="color:#64748b; font-family:monospace;">${esc(x.code)}</span>
                        </button>
                        <button type="button" class="cs-mc-swap-mtf-btn" data-bulk-mtf-code="${esc(x.code)}" data-bulk-mtf-name="${esc(x.name)}" title="이 종목으로 1시간/4시간/일봉/주봉 MTF 자동 세팅">MTF</button>
                    </div>
                `).join('') || '<div style="padding:8px; font-size:11.5px; color:#94a3b8;">일치하는 종목이 없습니다</div>'}
            `;
        };

        const openList = () => {
            renderMatches(inp.value);
            listEl.style.display = 'flex';
        };
        const closeList = () => {
            listEl.style.display = 'none';
        };

        inp.addEventListener('focus', openList);
        inp.addEventListener('input', openList);
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { closeList(); inp.blur(); }
            if (e.key === 'Enter') {
                const firstBtn = listEl.querySelector('[data-bulk-code]');
                if (firstBtn) {
                    e.preventDefault();
                    firstBtn.click();
                }
            }
        });

        listEl.addEventListener('click', (e) => {
            const mtfBtn = e.target.closest('[data-bulk-mtf-code]');
            if (mtfBtn) {
                const c = mtfBtn.getAttribute('data-bulk-mtf-code');
                const n = mtfBtn.getAttribute('data-bulk-mtf-name');
                state.source = 'mtf';
                state.tickers = buildMtfTickers({ code: c, name: n }, state.layout);
                savePrefs();
                closeList();
                renderGrid();
                return;
            }
            const btn = e.target.closest('[data-bulk-code]');
            if (!btn) return;
            const c = btn.getAttribute('data-bulk-code');
            const n = btn.getAttribute('data-bulk-name');
            closeList();
            applyBulkStockToAllTiles(c, n);
        });

        const onOutside = (e) => {
            if (!wrap.isConnected) {
                document.removeEventListener('click', onOutside, true);
                return;
            }
            if (!wrap.contains(e.target)) closeList();
        };
        document.addEventListener('click', onOutside, true);
    }

    function openSwapPopover(tileEl, slotIdx) {
        const prev = document.querySelector('.cs-mc-swap-pop');
        if (prev) prev.remove();
        const pop = document.createElement('div');
        pop.className = 'cs-mc-swap-pop';
        pop.innerHTML = `
            <input type="text" class="cs-mc-swap-inp" placeholder="종목명 또는 티커 (예: 삼성전자, NVDA)..." autocomplete="off">
            <div class="cs-mc-swap-hint">클릭: 이 타일만 교체 · [전체]: 모든 타일에 일괄 적용 · [MTF]: 다중주기</div>
            <div class="cs-mc-swap-list"></div>
        `;
        tileEl.appendChild(pop);
        const inp = pop.querySelector('.cs-mc-swap-inp');
        const listEl = pop.querySelector('.cs-mc-swap-list');
        const pool = getSearchPool();

        const renderMatches = (q) => {
            const t = String(q || '').trim().toLowerCase();
            let hits = t
                ? pool.filter(x => x.code.toLowerCase().includes(t) || x.name.toLowerCase().includes(t)).slice(0, 14)
                : [...PRESET_KR_TOP6.slice(0, 4), ...PRESET_US_TOP6.slice(0, 4)];
            if (t && /^[a-z][a-z0-9.\-]{0,6}$/i.test(t) && !hits.some(x => x.code.toLowerCase() === t)) {
                hits.unshift({ code: t.toUpperCase(), name: `${t.toUpperCase()} (미국 직접 조회)` });
            }
            listEl.innerHTML = hits.map(x => `
                <div class="cs-mc-swap-row">
                    <button type="button" class="cs-mc-swap-item" data-code="${esc(x.code)}" data-name="${esc(x.name)}">
                        <span>${esc(x.name)}</span>
                        <span style="color:#64748b; font-family:monospace;">${esc(x.code)}</span>
                    </button>
                    <button type="button" class="cs-mc-swap-all-btn" data-all-code="${esc(x.code)}" data-all-name="${esc(x.name)}" title="현재 개별 주기를 유지하면서 모든 타일에 이 종목 일괄 적용">전체</button>
                    <button type="button" class="cs-mc-swap-mtf-btn" data-mtf-code="${esc(x.code)}" data-mtf-name="${esc(x.name)}" title="이 종목 1개를 1시간/4시간/일봉/주봉 MTF로 전체 구성">MTF</button>
                </div>
            `).join('') || '<div style="padding:8px; font-size:11.5px; color:#94a3b8;">일치하는 종목이 없습니다</div>';
        };
        renderMatches('');
        inp.focus();
        inp.addEventListener('input', () => renderMatches(inp.value));
        listEl.addEventListener('click', (e) => {
            const allBtn = e.target.closest('.cs-mc-swap-all-btn');
            if (allBtn) {
                pop.remove();
                applyBulkStockToAllTiles(allBtn.getAttribute('data-all-code'), allBtn.getAttribute('data-all-name'));
                return;
            }
            const mtfBtn = e.target.closest('.cs-mc-swap-mtf-btn');
            if (mtfBtn) {
                const picked = { code: mtfBtn.getAttribute('data-mtf-code'), name: mtfBtn.getAttribute('data-mtf-name') };
                state.source = 'mtf';
                state.tickers = buildMtfTickers(picked, state.layout);
                savePrefs();
                pop.remove();
                renderGrid();
                return;
            }
            const btn = e.target.closest('.cs-mc-swap-item');
            if (!btn) return;
            const prevTile = state.tickers[slotIdx] || {};
            state.tickers[slotIdx] = {
                code: btn.getAttribute('data-code'),
                name: btn.getAttribute('data-name'),
                tf: normalizeTf(prevTile.tf, state.timeframe),
                indOverride: prevTile.indOverride || null
            };
            state.source = 'custom';
            savePrefs();
            pop.remove();
            refreshSingleTile(tileEl, slotIdx);
        });
        const onDocClick = (e) => {
            if (!pop.contains(e.target) && !e.target.closest('[data-mc-swap]')) {
                pop.remove();
                document.removeEventListener('click', onDocClick, true);
            }
        };
        setTimeout(() => document.addEventListener('click', onDocClick, true), 10);
    }

    function updateTileHeaderDom(tileEl, item) {
        const tf = normalizeTf(item.tf, state.timeframe);
        const nameEl = tileEl.querySelector('.cs-mc-tile-name');
        const codeEl = tileEl.querySelector('.cs-mc-tile-code');
        const tfPill = tileEl.querySelector('.cs-mc-tf-pill');
        const tfSel = tileEl.querySelector('.cs-mc-tf-sel');
        const priceEl = tileEl.querySelector('.cs-mc-tile-price');
        const chgEl = tileEl.querySelector('.cs-mc-tile-chg');
        const metaEl = tileEl.querySelector('.cs-mc-tile-meta');
        if (nameEl) { nameEl.textContent = item.name; nameEl.title = item.name; }
        if (codeEl) codeEl.textContent = item.code;
        if (tfPill) tfPill.textContent = TF_LABEL_MAP[tf] || tf;
        if (tfSel && tfSel.value !== tf) tfSel.value = tf;
        if (priceEl) priceEl.textContent = '-';
        if (chgEl) { chgEl.textContent = '-'; chgEl.className = 'cs-mc-tile-chg flat'; }
        if (metaEl) metaEl.innerHTML = `<span>MA20 · RSI(14) 계산 중...</span><span class="cs-mc-pill neutral">로딩</span>`;
    }

    function refreshSingleTile(tileEl, slotIdx) {
        const item = state.tickers[slotIdx];
        if (!tileEl || !item) return;
        disposeSlotInstance(slotIdx);
        updateTileHeaderDom(tileEl, item);
        const box = tileEl.querySelector('.cs-mc-chart-box');
        if (box) {
            box.innerHTML = `<div class="cs-mc-status"><span>${esc(TF_LABEL_MAP[item.tf] || item.tf)} 실시간 캔들 불러오는 중...</span></div>`;
            box.style.height = `${state.tileHeight}px`;
        }
        updateTopbarTfHighlights();
        mountTileChart(tileEl, item, slotIdx, state.renderSeq);
    }

    async function mountTileChart(tileEl, item, slotIdx, mySeq) {
        const box = tileEl.querySelector('.cs-mc-chart-box');
        const rsiWrap = tileEl.querySelector('.cs-mc-rsi-wrap');
        const rsiBox = tileEl.querySelector('.cs-mc-rsi-box');
        const statusEl = tileEl.querySelector('.cs-mc-status');
        const priceEl = tileEl.querySelector('.cs-mc-tile-price');
        const chgEl = tileEl.querySelector('.cs-mc-tile-chg');
        const metaEl = tileEl.querySelector('.cs-mc-tile-meta');
        if (!box || !window.LightweightCharts) return;

        const tileTf = normalizeTf(item.tf, state.timeframe);
        disposeSlotInstance(slotIdx);

        const abort = new AbortController();
        const tileSeq = Date.now() + Math.random();
        const rec = {
            chart: null, cSeries: null, extraSeries: [],
            rsiChart: null, rsiRo: null, ro: null, abort,
            box, rsiWrap, rsiBox, tileTf, candles: null, tileSeq
        };
        state.instances[slotIdx] = rec;

        try {
            const candles = await fetchTileCandles(item.code, tileTf, abort.signal);
            if (mySeq !== state.renderSeq || !state.open || !box.isConnected || state.instances[slotIdx] !== rec) return;
            rec.candles = candles;
            if (statusEl) statusEl.style.display = 'none';

            const isUs = isUsTicker(item.code);
            const last = candles[candles.length - 1];
            const prev = candles.length >= 2 ? candles[candles.length - 2] : last;
            const chgPct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
            const rsiArr = calcWilderRsiArray(candles, 14);
            const rsi = rsiArr[rsiArr.length - 1];
            const ma20 = calcSmaSeries(candles, 20);
            const ma60 = calcSmaSeries(candles, 60);
            const lastMa20 = ma20.length ? ma20[ma20.length - 1].value : null;
            const lastMa60 = ma60.length ? ma60[ma60.length - 1].value : null;

            if (priceEl) priceEl.textContent = formatPx(last.close, isUs);
            if (chgEl) {
                chgEl.textContent = `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`;
                chgEl.className = `cs-mc-tile-chg ${chgPct > 0.01 ? 'pos' : (chgPct < -0.01 ? 'neg' : 'flat')}`;
            }

            let trendTxt = '횡보·중립', trendCls = 'neutral';
            if (lastMa20 && lastMa60 && last.close > lastMa20 && lastMa20 > lastMa60) {
                trendTxt = '정배열 상승'; trendCls = 'bull';
            } else if (lastMa20 && lastMa60 && last.close < lastMa20 && lastMa20 < lastMa60) {
                trendTxt = '역배열 주의'; trendCls = 'bear';
            } else if (rsi != null && rsi <= 32) {
                trendTxt = 'RSI 과매도'; trendCls = 'bull';
            } else if (rsi != null && rsi >= 72) {
                trendTxt = 'RSI 과열'; trendCls = 'bear';
            }
            if (metaEl) {
                metaEl.innerHTML = `
                    <span>MA20 <strong style="color:#f59e0b;">${lastMa20 ? formatPx(lastMa20, isUs) : '-'}</strong> · RSI(14) <strong style="color:#38bdf8;">${rsi != null ? rsi.toFixed(1) : '-'}</strong></span>
                    <span class="cs-mc-pill ${trendCls}">${trendTxt}</span>
                `;
            }

            const chart = window.LightweightCharts.createChart(box, {
                width: Math.max(220, box.clientWidth || 360),
                height: state.tileHeight,
                ...getThemeChartOpts(tileTf)
            });
            rec.chart = chart;

            const cSeries = chart.addCandlestickSeries({
                upColor: '#ef4444', downColor: '#3b82f6',
                borderUpColor: '#ef4444', borderDownColor: '#3b82f6',
                wickUpColor: '#ef4444', wickDownColor: '#3b82f6'
            });
            cSeries.setData(candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
            rec.cSeries = cSeries;

            applyTileIndicators(slotIdx);
            chart.timeScale().fitContent();

            if (typeof ResizeObserver !== 'undefined') {
                const ro = new ResizeObserver(() => {
                    if (rec.chart && box.clientWidth > 80) {
                        try { rec.chart.applyOptions({ width: box.clientWidth, height: state.tileHeight }); } catch (e) {}
                    }
                });
                ro.observe(box);
                rec.ro = ro;
            }

            if (state.analyzedSlot === slotIdx) {
                renderTileAnalysisPanel(slotIdx);
            }
        } catch (err) {
            if (mySeq !== state.renderSeq || state.instances[slotIdx] !== rec || !statusEl) return;
            statusEl.innerHTML = `
                <span>실시간 차트 로드 지연 (${esc(item.code)} · ${esc(TF_LABEL_MAP[tileTf] || tileTf)})</span>
                <button type="button" class="cs-mc-mini-btn" data-mc-retry="${slotIdx}">↻ 다시 시도</button>
            `;
            const rBtn = statusEl.querySelector('[data-mc-retry]');
            if (rBtn) rBtn.addEventListener('click', () => {
                statusEl.innerHTML = '<span>차트 재조회 중...</span>';
                mountTileChart(tileEl, item, slotIdx, mySeq);
            });
        }
    }

    function ensureOverlayEl() {
        let ov = document.getElementById('cs-multichart-overlay');
        if (ov) return ov;
        const chartWrap = document.getElementById('cs-chart-wrapper');
        if (!chartWrap || !chartWrap.parentNode) return null;
        ov = document.createElement('section');
        ov.id = 'cs-multichart-overlay';
        ov.setAttribute('aria-label', '관심종목 4·6분할 멀티차트 워치보드');
        chartWrap.parentNode.insertBefore(ov, chartWrap);
        return ov;
    }

    function renderGrid() {
        const ov = ensureOverlayEl();
        if (!ov) return;
        disposeInstances();
        const mySeq = ++state.renderSeq;
        if (state.tickers.length < 6) {
            state.tickers = resolveTickersForSource(state.source);
        }
        state.tickers = state.tickers.slice(0, 6).map(it => ({
            code: String(it.code).trim().toUpperCase(),
            name: String(it.name || it.code),
            tf: normalizeTf(it.tf, state.timeframe),
            indOverride: it.indOverride || null
        }));
        const activeTickers = state.tickers.slice(0, state.layout);
        const uniformTf = getUniformActiveTf();
        const globalIndCnt = countActiveIndicators(state.indicators);

        const srcLabels = [
            { k: 'mtf', l: '📐 현재종목 MTF' },
            { k: 'watchlist', l: '⭐ 관심종목' },
            { k: 'themes', l: '🔥 주도테마' },
            { k: 'kr6', l: '🇰🇷 국장 TOP6' },
            { k: 'us6', l: '🇺🇸 빅테크 TOP6' }
        ];

        ov.style.setProperty('--cs-mc-tile-h', `${state.tileHeight}px`);
        ov.innerHTML = `
            <div class="cs-mc-topbar">
                <div class="cs-mc-title-group">
                    <span class="cs-mc-title">📺 멀티차트 워치보드</span>
                    <span class="cs-mc-badge">${state.layout}분할 LIVE</span>
                    <div class="cs-mc-seg" role="group" aria-label="분할 레이아웃">
                        <button type="button" class="cs-mc-btn${state.layout === 4 ? ' active' : ''}" data-mc-layout="4">2×2 (4분할)</button>
                        <button type="button" class="cs-mc-btn${state.layout === 6 ? ' active' : ''}" data-mc-layout="6">3×2 (6분할)</button>
                    </div>
                    <div class="cs-mc-bulk-wrap" id="cs-mc-bulk-stock-wrap">
                        <input type="text" id="cs-mc-bulk-stock-inp" class="cs-mc-bulk-inp" placeholder="🔍 전체 차트 종목 일괄 입력 (예: 삼성전자, NVDA)..." autocomplete="off" aria-label="전체 멀티차트에 한 종목 일괄 적용">
                        <div class="cs-mc-bulk-list" id="cs-mc-bulk-stock-list" style="display:none;"></div>
                    </div>
                    <button type="button" class="cs-mc-ind-btn" id="cs-mc-btn-ind" title="4·6분할 차트 전체에 보조지표 일괄 적용 (19종)">📊 지표 (${globalIndCnt})</button>
                    <div class="cs-mc-seg" role="group" aria-label="차트 높이 프리셋">
                        <span class="cs-mc-seg-label">높이</span>
                        ${HEIGHT_PRESETS.map(p => `<button type="button" class="cs-mc-btn${Math.abs(state.tileHeight - p.h) <= 12 ? ' active' : ''}" data-mc-height="${p.h}" title="타일 차트 높이 ${p.h}px">${p.l}</button>`).join('')}
                    </div>
                </div>
                <div class="cs-mc-controls">
                    <div class="cs-mc-seg" role="group" aria-label="종목 소스">
                        ${srcLabels.map(s => `<button type="button" class="cs-mc-btn${state.source === s.k ? ' active' : ''}" data-mc-src="${s.k}" title="${s.k === 'mtf' ? '현재 선택 종목 1개를 1시간/4시간/일봉/주봉 다중 시간대로 동시 표시' : ''}">${s.l}</button>`).join('')}
                    </div>
                    <div class="cs-mc-seg" role="group" aria-label="전체 일괄 주기">
                        <span class="cs-mc-seg-label">일괄</span>
                        ${BULK_TF_OPTIONS.map(t => `<button type="button" class="cs-mc-btn${uniformTf === t.k ? ' active' : ''}" data-mc-tf="${t.k}">${t.l}</button>`).join('')}
                        <span class="cs-mc-mixed-badge" id="cs-mc-mixed-tf-badge" style="display:${uniformTf === null ? 'inline-flex' : 'none'};">개별 주기</span>
                    </div>
                    <button type="button" class="cs-mc-close-btn" id="cs-mc-btn-close">✕ 단일 차트 복귀</button>
                </div>
            </div>
            <div class="cs-mc-grid layout-${state.layout}" id="cs-mc-grid">
                ${activeTickers.map((it, idx) => {
                    const tf = normalizeTf(it.tf, state.timeframe);
                    const tileInd = getTileIndicators(idx);
                    const isCustomInd = !!it.indOverride;
                    return `
                    <article class="cs-mc-tile${state.analyzedSlot === idx ? ' is-analyzed' : ''}" data-mc-slot="${idx}">
                        <div class="cs-mc-tile-head">
                            <div class="cs-mc-tile-id">
                                <span class="cs-mc-tile-name" title="${esc(it.name)}">${esc(it.name)}</span>
                                <span class="cs-mc-tile-code">${esc(it.code)}</span>
                                <span class="cs-mc-tf-pill">${esc(TF_LABEL_MAP[tf] || tf)}</span>
                                <span class="cs-mc-tile-price">-</span>
                                <span class="cs-mc-tile-chg flat">-</span>
                            </div>
                            <div class="cs-mc-tile-actions">
                                <select class="cs-mc-tf-sel" data-mc-tile-tf="${idx}" aria-label="${esc(it.name)} 타일 개별 주기 선택" title="이 타일만 독립 주기 변경">
                                    ${TF_OPTIONS.map(opt => `<option value="${opt.k}"${opt.k === tf ? ' selected' : ''}>${opt.l}</option>`).join('')}
                                </select>
                                <button type="button" class="cs-mc-mini-btn${isCustomInd ? ' is-custom' : ''}" data-mc-tile-ind="${idx}" title="이 타일만의 보조지표 개별 설정">⚙ ${countActiveIndicators(tileInd)}</button>
                                <button type="button" class="cs-mc-mini-btn cs-mc-an-btn" data-mc-analyze="${idx}" title="이 타일의 주기·지표 기준 타점 신호 및 0% 미래참조 백테스트 보기">🎯 분석</button>
                                <button type="button" class="cs-mc-mini-btn" data-mc-swap="${idx}" title="이 타일의 종목 변경">⇄ 교체</button>
                                <button type="button" class="cs-mc-mini-btn" data-mc-expand="${idx}" title="단일 AI 차트 스캐너에서 33대 지표로 확대 분석">🔍 확대 ↗</button>
                            </div>
                        </div>
                        <div class="cs-mc-tile-meta"><span>MA20 · RSI(14) 계산 중...</span><span class="cs-mc-pill neutral">로딩</span></div>
                        <div class="cs-mc-chart-box" style="height:${state.tileHeight}px;">
                            <div class="cs-mc-status"><span>${esc(TF_LABEL_MAP[tf] || tf)} 실시간 캔들 불러오는 중...</span></div>
                        </div>
                        <div class="cs-mc-rsi-wrap" style="display:none;">
                            <div class="cs-mc-rsi-hdr">Wilder RSI(14)</div>
                            <div class="cs-mc-rsi-box" style="height:${RSI_PANE_HEIGHT}px;"></div>
                        </div>
                    </article>
                `;
                }).join('')}
            </div>
            <div class="cs-mc-resizer" id="cs-mc-resizer" role="separator" aria-orientation="horizontal" aria-label="멀티차트 세로 높이 조절 핸들" title="위·아래로 드래그하여 모든 멀티차트 높이를 조절합니다 (더블클릭 기본 높이 복귀)">
                <span class="cs-mc-resizer-grip"></span>
                <span class="cs-mc-resizer-label" id="cs-mc-resizer-label">↕ 드래그하여 모든 멀티차트 높이 조절 (현재 ${state.tileHeight}px · 더블클릭 기본 ${DEFAULT_TILE_HEIGHT}px 복귀)</span>
            </div>
            <div class="cs-mc-analysis-panel" id="cs-mc-analysis-panel" style="display:none;"></div>
        `;

        ov.querySelectorAll('[data-mc-layout]').forEach(b => b.addEventListener('click', () => {
            const nextLayout = Number(b.getAttribute('data-mc-layout')) === 6 ? 6 : 4;
            state.layout = nextLayout;
            if (state.analyzedSlot != null && state.analyzedSlot >= nextLayout) state.analyzedSlot = null;
            if (state.source === 'mtf') {
                const anchor = state.tickers[0] || getActiveScannerStock();
                state.tickers = buildMtfTickers(anchor, nextLayout);
            }
            savePrefs();
            renderGrid();
        }));
        ov.querySelectorAll('[data-mc-height]').forEach(b => b.addEventListener('click', () => {
            applyTileHeight(Number(b.getAttribute('data-mc-height')), true);
        }));
        ov.querySelectorAll('[data-mc-src]').forEach(b => b.addEventListener('click', () => {
            state.source = b.getAttribute('data-mc-src') || 'watchlist';
            state.tickers = resolveTickersForSource(state.source);
            savePrefs();
            renderGrid();
        }));
        ov.querySelectorAll('[data-mc-tf]').forEach(b => b.addEventListener('click', () => {
            const nextTf = normalizeTf(b.getAttribute('data-mc-tf'), 'dayCandle');
            state.timeframe = nextTf;
            state.tickers = state.tickers.map(t => ({ ...t, tf: nextTf }));
            savePrefs();
            renderGrid();
        }));
        const indBtn = ov.querySelector('#cs-mc-btn-ind');
        if (indBtn) indBtn.addEventListener('click', (e) => { e.stopPropagation(); openIndicatorPopover(indBtn, null); });
        const closeBtn = ov.querySelector('#cs-mc-btn-close');
        if (closeBtn) closeBtn.addEventListener('click', close);

        bindBulkStockSearch(ov);

        const tiles = Array.from(ov.querySelectorAll('.cs-mc-tile'));
        tiles.forEach((tileEl, idx) => {
            const tfSel = tileEl.querySelector('[data-mc-tile-tf]');
            if (tfSel) {
                tfSel.addEventListener('change', () => {
                    const nextTf = normalizeTf(tfSel.value, state.timeframe);
                    if (state.tickers[idx]) {
                        state.tickers[idx] = { ...state.tickers[idx], tf: nextTf };
                    }
                    savePrefs();
                    refreshSingleTile(tileEl, idx);
                });
            }
            const tileIndBtn = tileEl.querySelector('[data-mc-tile-ind]');
            if (tileIndBtn) {
                tileIndBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openIndicatorPopover(tileIndBtn, idx);
                });
            }
            const anBtn = tileEl.querySelector('[data-mc-analyze]');
            if (anBtn) {
                anBtn.addEventListener('click', () => {
                    state.analyzedSlot = (state.analyzedSlot === idx) ? null : idx;
                    state.analysisFilter = 'all';
                    state.analysisShowAll = false;
                    renderTileAnalysisPanel(state.analyzedSlot);
                    if (state.analyzedSlot != null) {
                        const pEl = document.getElementById('cs-mc-analysis-panel');
                        if (pEl) pEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }
                });
            }
            const swBtn = tileEl.querySelector('[data-mc-swap]');
            if (swBtn) swBtn.addEventListener('click', () => openSwapPopover(tileEl, idx));
            const exBtn = tileEl.querySelector('[data-mc-expand]');
            if (exBtn) exBtn.addEventListener('click', () => {
                const it = state.tickers[idx];
                close();
                if (it && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                    window.ChartScanner.selectStock(it.code, it.name);
                }
            });
        });

        bindMultiChartResizer(ov);
        if (state.analyzedSlot != null) renderTileAnalysisPanel(state.analyzedSlot);

        // Bounded 4-way concurrent fetch queue
        let cursor = 0;
        const worker = async () => {
            while (cursor < activeTickers.length && mySeq === state.renderSeq && state.open) {
                const idx = cursor++;
                await mountTileChart(tiles[idx], activeTickers[idx], idx, mySeq);
            }
        };
        const concurrency = Math.min(4, activeTickers.length);
        for (let w = 0; w < concurrency; w++) worker();
    }

    function open(opts = {}) {
        loadPrefs();
        if (opts && (opts.layout === 4 || opts.layout === 6)) state.layout = opts.layout;
        const ov = ensureOverlayEl();
        if (!ov) return;
        state.open = true;
        ov.classList.add('is-open');
        const mainWrap = document.getElementById('cs-chart-wrapper');
        if (mainWrap) mainWrap.style.display = 'none';
        const mainResizer = document.getElementById('cs-resizer-v');
        if (mainResizer) mainResizer.style.display = 'none';
        const btn = document.getElementById('cs-btn-multichart');
        if (btn) btn.classList.add('active');
        renderGrid();
    }

    function close() {
        if (!state.open) return;
        state.open = false;
        state.analyzedSlot = null;
        state.renderSeq++;
        disposeInstances();
        document.querySelectorAll('.cs-mc-ind-pop, .cs-mc-swap-pop').forEach(el => el.remove());
        const ov = document.getElementById('cs-multichart-overlay');
        if (ov) {
            ov.classList.remove('is-open');
            ov.innerHTML = '';
        }
        const mainWrap = document.getElementById('cs-chart-wrapper');
        if (mainWrap) mainWrap.style.display = '';
        const mainResizer = document.getElementById('cs-resizer-v');
        if (mainResizer) mainResizer.style.display = '';
        const btn = document.getElementById('cs-btn-multichart');
        if (btn) btn.classList.remove('active');
        if (window.ChartScanner && typeof window.ChartScanner.resizeChart === 'function') {
            setTimeout(() => { try { window.ChartScanner.resizeChart(); } catch (e) {} }, 40);
        }
    }

    function toggle() {
        if (state.open) close(); else open();
    }

    function refreshTheme() {
        if (!state.open) return;
        state.instances.forEach(inst => {
            if (inst && inst.chart) {
                try { inst.chart.applyOptions(getThemeChartOpts(inst.tileTf)); } catch (e) {}
            }
            if (inst && inst.rsiChart) {
                try { inst.rsiChart.applyOptions(getThemeChartOpts(inst.tileTf)); } catch (e) {}
            }
        });
    }

    if (typeof MutationObserver !== 'undefined' && document.body) {
        new MutationObserver(() => { if (state.open) refreshTheme(); })
            .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    window.ChartMultiChart = {
        VERSION: '1.2.0',
        open,
        close,
        hide: close,
        toggle,
        isOpen: () => state.open,
        applyBulkStock: applyBulkStockToAllTiles,
        setTileHeight: (h) => applyTileHeight(h, true),
        getState: () => ({
            open: state.open,
            layout: state.layout,
            source: state.source,
            tileHeight: state.tileHeight,
            indicators: { ...state.indicators },
            analyzedSlot: state.analyzedSlot,
            tickers: state.tickers.slice(0, state.layout)
        }),
        refreshTheme
    };
})();
