/* ============================================================================
 * DAJAVATA 4/6-Split Multi-Chart Watchboard (v141.4 — Standalone Module)
 * - 100% isolated from chart_scanner.js (preserves single chart & 2-Pane Split MTF untouched)
 * - 36 Real Indicators (100% of 2-Split's 25 indicators + 11 high-value single-chart indicators):
 *   1. MAs & Adaptive (9): SMA 5/20/60/120, EMA 20/50/200, HMA 20, KAMA
 *   2. Structure/Zones/Fib/VP (7): ICT/SMC Zones, ICT Signals, VRVP+POC, AutoFib, VCP Base, VSR, My Position Lines
 *   3. Bands/Trend/Channel (8): BB(20), SuperTrend, Ichimoku Cloud, AVWAP, NW Kernel, AlphaTrend, Chandelier, LinReg ±2σ
 *   4. Quant V2 & Signals (6): Kalman, Gaussian 4-Pole, Donchian 20, Z-Score ±2σ, TD9, Divergence Markers
 *   5. Sub-Panes & Volume (5): Volume, Wilder RSI(14), MACD(12,26,9), Stochastic(14,3,3), Squeeze Momentum
 *   6. Custom Formula Studio (1): Opt-in Price Overlay & BarColor Sync (auto hollow candles)
 * - Global Topbar [📊 지표] + Quick Search + Per-Tile [⚙] Override + Main Scanner 1-Click Sync
 * - Topbar Bulk Stock Input + Per-Tile Independent TF + Per-Tile [🎯 분석] Signal/Backtest Panel
 * - Smooth Pointer-Events Vertical Height Resizer (200~680px/tile) + Quick Size Presets
 * ============================================================================ */
(function () {
    'use strict';

    const STORAGE_KEY = 'dajavata_multichart_v1';
    const CACHE_TTL_MS = 180000;
    const DEFAULT_TILE_HEIGHT = 280;
    const MIN_TILE_HEIGHT = 200;
    const MAX_TILE_HEIGHT = 680;
    const SUB_PANE_HEIGHT = 104;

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
    function mcToast(msg) {
        // [v243 Z21] Guaranteed user toast feedback without relying on unexported window.showToast
        if (!msg) return;
        let el = document.getElementById('dajavata-toast') || document.getElementById('cs-toast-banner');
        if (!el) {
            el = document.createElement('div');
            el.id = 'dajavata-toast';
            el.style.cssText = 'position:fixed;bottom:30px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.94);color:#f8fafc;border:1px solid rgba(56,189,248,0.45);padding:10px 18px;border-radius:10px;font-size:13px;font-weight:700;z-index:99999;box-shadow:0 10px 28px rgba(0,0,0,0.45);transition:opacity 0.25s;pointer-events:none;';
            document.body.appendChild(el);
        }
        el.textContent = String(msg);
        el.style.opacity = '1';
        el.style.display = 'block';
        clearTimeout(el._mcTimer);
        el._mcTimer = setTimeout(() => { el.style.opacity = '0'; }, 2600);
    }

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
            title: '📈 이동평균선 · 적응형 추세 (9종)',
            items: [
                { k: 'sma5', l: 'SMA 5' },
                { k: 'sma20', l: 'SMA 20' },
                { k: 'sma60', l: 'SMA 60' },
                { k: 'sma120', l: 'SMA 120' },
                { k: 'ema20', l: 'EMA 20' },
                { k: 'ema50', l: 'EMA 50' },
                { k: 'ema200', l: 'EMA 200' },
                { k: 'hma', l: '헐 이평선(HMA 20)' },
                { k: 'kama', l: 'KAMA 적응형 이평' }
            ]
        },
        {
            title: '🏛️ 구름대 · 매물대 · 피보나치 · 구조 (7종)',
            items: [
                { k: 'ictZones', l: 'ICT·SMC 구름대' },
                { k: 'ictSignals', l: 'ICT 타점 마커' },
                { k: 'vrvp', l: 'VRVP 매물대·POC' },
                { k: 'autofib', l: '자동 피보나치' },
                { k: 'vcp', l: 'VCP 수축 베이스' },
                { k: 'vsr', l: '볼륨 지지·저항(VSR)' },
                { k: 'refLines', l: '평단·포지션선' }
            ]
        },
        {
            title: '⚡ 밴드 · 추세 · 채널 엔진 (8종)',
            items: [
                { k: 'bb', l: '볼린저밴드(20)' },
                { k: 'supertrend', l: '슈퍼트렌드' },
                { k: 'ichimoku', l: '일목균형표 구름' },
                { k: 'avwap', l: '앵커드 VWAP' },
                { k: 'nwKernel', l: 'NW 커널 밴드' },
                { k: 'alphaTrend', l: 'AlphaTrend' },
                { k: 'chandelier', l: '샹들리에 청산선' },
                { k: 'linreg', l: '선형 회귀 채널(±2σ)' }
            ]
        },
        {
            title: '🛰️ 퀀트 V2 · V3 AI · 시그널 (8종)',
            items: [
                { k: 'kalman', l: '칼만 필터' },
                { k: 'gaussian', l: '가우시안 4극' },
                { k: 'donchian', l: '돈치안 20' },
                { k: 'zscore', l: 'Rolling Z-Score ±2σ' },
                { k: 'td9', l: 'TD 시퀀셜 9' },
                { k: 'mdiv', l: '다이버전스 마커' },
                { k: 'v3StAi', l: '🧠 AI 군집 슈퍼트렌드 (V3)' },
                { k: 'v3Ssl', l: '🧠 SSL 하이브리드 채널 (V3)' }
            ]
        },
        {
            title: '📊 서브 지표 · 하단 미니 창 (5종)',
            items: [
                { k: 'volume', l: '거래량 히스토그램' },
                { k: 'rsi', l: 'Wilder RSI(14) 창' },
                { k: 'macd', l: 'MACD(12,26,9) 창' },
                { k: 'stoch', l: '스토캐스틱(14,3,3) 창' },
                { k: 'squeeze', l: '스퀴즈 모멘텀 창' }
            ]
        },
        {
            title: '🧩 커스텀 수식 스튜디오 (1종)',
            items: [
                { k: 'customFormulas', l: '커스텀 오버레이·캔들색칠 동기화' }
            ]
        }
    ];
    const ALL_IND_KEYS = INDICATOR_GROUPS.flatMap(g => g.items.map(i => i.k));
    const DEFAULT_INDICATORS = Object.fromEntries(ALL_IND_KEYS.map(k => [k, k === 'sma20' || k === 'sma60' || k === 'volume']));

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
    const PRESET_CRYPTO_TOP6 = [
        { code: 'KRW-BTC', name: '비트코인 (BTC)' },
        { code: 'KRW-ETH', name: '이더리움 (ETH)' },
        { code: 'KRW-XRP', name: '엑스알피 (XRP)' },
        { code: 'KRW-SOL', name: '솔라나 (SOL)' },
        { code: 'KRW-DOGE', name: '도지코인 (DOGE)' },
        { code: 'KRW-SUI', name: '수이 (SUI)' }
    ];

    const candleCache = new Map();
    const state = {
        open: false,
        layout: 4, // 3 (1+2) | 4 (2x2) | 5 (2+3) | 6 (3x2)
        syncCrosshair: true,
        syncRange: true,
        syncTf: false,
        syncSymbol: false,
        syncDrawings: false,
        chartType: 'candle', // candle | hollow | heikin | line | area | baseline
        timeframe: 'dayCandle',
        tileHeight: DEFAULT_TILE_HEIGHT,
        source: 'watchlist', // mtf | watchlist | themes | kr6 | us6 | custom
        indicators: { ...DEFAULT_INDICATORS },
        tickers: [], // [{ code, name, tf, indOverride }]
        instances: [], // indexed by slotIdx
        analyzedSlot: null,
        analysisFilter: 'all',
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
        if (raw === '1M') return 'monthCandle';
        const low = raw.toLowerCase();
        if (low === '1d') return 'dayCandle';
        if (low === '1w') return 'weekCandle';
        if (low === '1h' || low === '60m') return 'minute60';
        if (low === '240m') return '4h';
        if (low === '30m') return 'minute30';
        if (low === '15m') return 'minute15';
        if (low === '5m') return 'minute5';
        return fallback && TF_SET.has(fallback) ? fallback : 'dayCandle';
    }

    function isIntradayTf(tf) {
        const s = String(tf || '').trim();
        if (!s || s === '1M') return false;
        return /^minute\d+$/i.test(s) || /^\d+[mh]$/.test(s);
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
            if (parsed && [3, 4, 5, 6].includes(parsed.layout)) state.layout = parsed.layout;
            if (parsed && typeof parsed.syncCrosshair === 'boolean') state.syncCrosshair = parsed.syncCrosshair;
            if (parsed && typeof parsed.syncRange === 'boolean') state.syncRange = parsed.syncRange;
            if (parsed && typeof parsed.syncTf === 'boolean') state.syncTf = parsed.syncTf;
            if (parsed && typeof parsed.syncSymbol === 'boolean') state.syncSymbol = parsed.syncSymbol;
            if (parsed && typeof parsed.syncDrawings === 'boolean') state.syncDrawings = parsed.syncDrawings;
            if (parsed && ['candle', 'hollow', 'heikin', 'line', 'area', 'baseline'].includes(parsed.chartType)) state.chartType = parsed.chartType;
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
                        indOverride: (x.indOverride && typeof x.indOverride === 'object') ? x.indOverride : null,
                        compare: (x.compare && x.compare.code) ? { code: String(x.compare.code).trim().toUpperCase(), name: String(x.compare.name || x.compare.code) } : null
                    }));
                state.source = parsed.source || 'custom';
            }
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                layout: state.layout,
                syncCrosshair: !!state.syncCrosshair,
                syncRange: !!state.syncRange,
                syncTf: !!state.syncTf,
                syncSymbol: !!state.syncSymbol,
                syncDrawings: !!state.syncDrawings,
                chartType: state.chartType || 'candle',
                timeframe: state.timeframe,
                tileHeight: state.tileHeight,
                source: state.source,
                indicators: state.indicators,
                tickers: state.tickers.slice(0, 6).map(x => ({
                    code: x.code,
                    name: x.name,
                    tf: normalizeTf(x.tf, state.timeframe),
                    indOverride: x.indOverride || null,
                    compare: (x.compare && x.compare.code) ? { code: x.compare.code, name: x.compare.name || x.compare.code } : null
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
        const tfs = (layoutCount === 6 || layoutCount === 5) ? MTF_PRESET_6 : MTF_PRESET_4;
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
        if (src === 'crypto6') {
            const st = (window.ChartScanner && typeof window.ChartScanner.getState === 'function') ? window.ChartScanner.getState() : null;
            const liveTop = (st && Array.isArray(st.cryptoUniverse) && st.cryptoUniverse.length >= 4)
                ? st.cryptoUniverse.slice(0, 6).map(x => ({ code: x.code, name: x.name || x.code }))
                : PRESET_CRYPTO_TOP6;
            const crTf = isIntradayTf(state.timeframe) ? state.timeframe : 'minute15';
            return liveTop.map(x => ({ ...x, tf: crTf, indOverride: null }));
        }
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

    function disposeSubPanes(inst) {
        if (!inst) return;
        (inst.subCharts || []).forEach(sc => {
            try { if (sc.ro) sc.ro.disconnect(); } catch (e) {}
            try { if (sc.chart) sc.chart.remove(); } catch (e) {}
        });
        inst.subCharts = [];
        if (inst.subStack) {
            inst.subStack.innerHTML = '';
            inst.subStack.style.display = 'none';
        }
    }

    function clearExtraSeries(inst) {
        if (!inst || !inst.chart) return;
        (inst.extraSeries || []).forEach(s => {
            try { inst.chart.removeSeries(s); } catch (e) {}
        });
        inst.extraSeries = [];
        inst.volSeries = null; // [v180 D-19] Never retain removed volSeries handle across WS ticks
        (inst.priceLines || []).forEach(pl => {
            try {
                if (pl && pl.series && pl.line) pl.series.removePriceLine(pl.line);
                else if (inst.cSeries && pl) inst.cSeries.removePriceLine(pl);
            } catch (e) {}
        });
        inst.priceLines = [];
        try { if (inst.cSeries) inst.cSeries.setMarkers([]); } catch (e) {}
        try { if (inst.altSeries) inst.altSeries.setMarkers([]); } catch (e) {}
        if (inst.ovCanvas) {
            const ctx = inst.ovCanvas.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, inst.ovCanvas.width, inst.ovCanvas.height);
        }
        inst.overlayData = null;
        disposeSubPanes(inst);
    }

    function disposeSlotInstance(slotIdx) {
        const inst = state.instances[slotIdx];
        if (!inst) return;
        try { if (inst.abort) inst.abort.abort(); } catch (e) {}
        try { if (inst.ro) inst.ro.disconnect(); } catch (e) {}
        if (inst.ovRaf) { try { cancelAnimationFrame(inst.ovRaf); } catch (e) {} }
        disposeSubPanes(inst);
        try { if (inst.chart) inst.chart.remove(); } catch (e) {}
        state.instances[slotIdx] = null;
    }

    function disposeInstances() {
        for (let i = 0; i < state.instances.length; i++) {
            disposeSlotInstance(i);
        }
        state.instances = [];
    }

    function parseChartApiCandles(raw, tf, isUsStock) {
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
                    // [v150 P1-05 / v242 S10] Respect authoritative backend localDateTimeTz === 'KST' before falling back to isUsStock
                    const isKstPayload = !!(raw && String(raw.localDateTimeTz || '').toUpperCase() === 'KST');
                    const utcOffsetSec = isKstPayload ? (9 * 3600) : (isUsStock ? 0 : (9 * 3600));
                    tVal = Math.floor(Date.UTC(y, mo, d, hh, mm) / 1000) - utcOffsetSec;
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
        return out.slice(-300);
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
        const tm = setTimeout(() => ctrl.abort(), 28000);
        if (signal) signal.addEventListener('abort', () => ctrl.abort(), { once: true });
        try {
            const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const isUsCode = (typeof window.dajavataIsUsStock === 'function')
                ? window.dajavataIsUsStock(code)
                : /^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(String(code || '').trim());
            const candles = parseChartApiCandles(json, cleanTf, isUsCode);
            if (candles.length < 3) throw new Error('Empty candles');
            if (candleCache.size >= 120) candleCache.delete(candleCache.keys().next().value);
            candleCache.set(key, { ts: Date.now(), candles });
            return candles;
        } finally {
            clearTimeout(tm);
        }
    }

    // =========================================================================
    // Pure Causal 36-Indicator Math Library (0% Lookahead, Fast <5ms/tile)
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

    function calcEmaValues(values, period) {
        const n = values.length;
        const out = new Array(n).fill(null);
        if (n < period) return out;
        const k = 2 / (period + 1);
        let sum = 0;
        for (let i = 0; i < period; i++) sum += values[i];
        let ema = sum / period;
        out[period - 1] = ema;
        for (let i = period; i < n; i++) {
            ema = values[i] * k + ema * (1 - k);
            out[i] = ema;
        }
        return out;
    }

    function calcEmaSeries(candles, period) {
        const arr = calcEmaValues(candles.map(c => c.close), period);
        const out = [];
        for (let i = 0; i < arr.length; i++) {
            if (arr[i] != null) out.push({ time: candles[i].time, value: arr[i] });
        }
        return out;
    }

    function calcWmaValues(values, period) {
        const n = values.length;
        const out = new Array(n).fill(null);
        const denom = (period * (period + 1)) / 2;
        for (let i = period - 1; i < n; i++) {
            let sum = 0, valid = true;
            for (let j = 0; j < period; j++) {
                const v = values[i - period + 1 + j];
                if (v == null || !Number.isFinite(v)) { valid = false; break; }
                sum += v * (j + 1);
            }
            if (valid) out[i] = sum / denom;
        }
        return out;
    }

    function calcHmaSeries(candles, period) {
        const closes = candles.map(c => c.close);
        const half = Math.max(2, Math.floor(period / 2));
        const sq = Math.max(2, Math.round(Math.sqrt(period)));
        const wHalf = calcWmaValues(closes, half);
        const wFull = calcWmaValues(closes, period);
        const diff = closes.map((_, i) => (wHalf[i] != null && wFull[i] != null) ? (2 * wHalf[i] - wFull[i]) : null);
        const hma = calcWmaValues(diff, sq);
        const out = [];
        for (let i = 0; i < hma.length; i++) {
            if (hma[i] != null) out.push({ time: candles[i].time, value: hma[i] });
        }
        return out;
    }

    function calcKamaSeries(candles, erPeriod = 10, fastP = 2, slowP = 30) {
        const n = candles.length;
        if (n < erPeriod + 2) return [];
        const fastSC = 2 / (fastP + 1);
        const slowSC = 2 / (slowP + 1);
        const out = [];
        let kama = candles[0].close;
        for (let i = 1; i < n; i++) {
            if (i < erPeriod) {
                kama = candles[i].close;
                continue;
            }
            const change = Math.abs(candles[i].close - candles[i - erPeriod].close);
            let vol = 0;
            for (let j = i - erPeriod + 1; j <= i; j++) vol += Math.abs(candles[j].close - candles[j - 1].close);
            const er = vol > 1e-9 ? change / vol : 0;
            const sc = Math.pow(er * (fastSC - slowSC) + slowSC, 2);
            kama = kama + sc * (candles[i].close - kama);
            out.push({ time: candles[i].time, value: kama, er });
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
        rsi[period] = (avgGain === 0 && avgLoss === 0) ? 50 : (avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss)));
        for (let i = period + 1; i < n; i++) {
            const d = candles[i].close - candles[i - 1].close;
            const g = d > 0 ? d : 0;
            const l = d < 0 ? -d : 0;
            avgGain = (avgGain * (period - 1) + g) / period;
            avgLoss = (avgLoss * (period - 1) + l) / period;
            rsi[i] = (avgGain === 0 && avgLoss === 0) ? 50 : (avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss)));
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

    function calcIchimoku(candles) {
        const n = candles.length;
        const tenkan = [], kijun = [], spanA = [], spanB = [];
        const midHL = (idx, len) => {
            if (idx < len - 1) return null;
            let hi = -Infinity, lo = Infinity;
            for (let j = idx - len + 1; j <= idx; j++) {
                if (candles[j].high > hi) hi = candles[j].high;
                if (candles[j].low < lo) lo = candles[j].low;
            }
            return (hi + lo) / 2;
        };
        const tArr = new Array(n).fill(null);
        const kArr = new Array(n).fill(null);
        for (let i = 0; i < n; i++) {
            tArr[i] = midHL(i, 9);
            kArr[i] = midHL(i, 26);
            if (tArr[i] != null) tenkan.push({ time: candles[i].time, value: tArr[i] });
            if (kArr[i] != null) kijun.push({ time: candles[i].time, value: kArr[i] });
            if (i >= 26) {
                const src = i - 26;
                if (tArr[src] != null && kArr[src] != null) {
                    spanA.push({ idx: i, time: candles[i].time, value: (tArr[src] + kArr[src]) / 2 });
                }
                const sb = midHL(src, 52);
                if (sb != null) spanB.push({ idx: i, time: candles[i].time, value: sb });
            }
        }
        return { tenkan, kijun, spanA, spanB };
    }

    function calcChandelier(candles, period = 22, mult = 3.0) {
        const n = candles.length;
        const atr = calcAtrArray(candles, period);
        const longPts = [], shortPts = [], signals = [];
        let dir = 1, longStop = 0, shortStop = 0;
        for (let i = period; i < n; i++) {
            const a = atr[i];
            if (a == null) continue;
            let hi = -Infinity, lo = Infinity;
            for (let j = i - period + 1; j <= i; j++) {
                if (candles[j].high > hi) hi = candles[j].high;
                if (candles[j].low < lo) lo = candles[j].low;
            }
            const rawL = hi - a * mult;
            const rawS = lo + a * mult;
            if (i === period) {
                longStop = rawL; shortStop = rawS;
                dir = candles[i].close >= (hi + lo) / 2 ? 1 : -1;
            } else {
                longStop = candles[i - 1].close > longStop ? Math.max(rawL, longStop) : rawL;
                shortStop = candles[i - 1].close < shortStop ? Math.min(rawS, shortStop) : rawS;
                const prevDir = dir;
                if (dir === 1 && candles[i].close < longStop) dir = -1;
                else if (dir === -1 && candles[i].close > shortStop) dir = 1;
                if (prevDir !== dir) {
                    signals.push({ idx: i, time: candles[i].time, type: dir === 1 ? 'Buy' : 'Sell', source: '샹들리에', reason: dir === 1 ? '샹들리에 상승 추세 전환' : '샹들리에 트레일링 청산 이탈', price: candles[i].close });
                }
            }
            if (dir === 1) { longPts.push({ time: candles[i].time, value: longStop }); shortPts.push({ time: candles[i].time }); }
            else { shortPts.push({ time: candles[i].time, value: shortStop }); longPts.push({ time: candles[i].time }); }
        }
        return { longPts, shortPts, signals };
    }

    function calcLinRegChannel(candles, len = 100, mult = 2.0) {
        const n = candles.length;
        const m = Math.min(len, n);
        if (m < 15) return { mid: [], upper: [], lower: [] };
        const start = n - m;
        let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
        for (let k = 0; k < m; k++) {
            const y = candles[start + k].close;
            sumX += k; sumY += y; sumXY += k * y; sumXX += k * k;
        }
        const denom = m * sumXX - sumX * sumX;
        const slope = denom !== 0 ? (m * sumXY - sumX * sumY) / denom : 0;
        const intercept = (sumY - slope * sumX) / m;
        let sq = 0;
        for (let k = 0; k < m; k++) {
            const diff = candles[start + k].close - (intercept + slope * k);
            sq += diff * diff;
        }
        const sd = Math.sqrt(sq / m);
        const mid = [], upper = [], lower = [];
        for (let k = 0; k < m; k++) {
            const v = intercept + slope * k;
            const t = candles[start + k].time;
            mid.push({ time: t, value: v });
            upper.push({ time: t, value: v + sd * mult });
            lower.push({ time: t, value: v - sd * mult });
        }
        return { mid, upper, lower };
    }

    function calcRollingZScoreBands(candles, period = 20) {
        const n = candles.length;
        const mid = [], up2 = [], dn2 = [], signals = [];
        let prevZVal = null;
        for (let i = period - 1; i < n; i++) {
            let pv = 0, vSum = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const v = Math.max(1, candles[j].volume || 1);
                pv += candles[j].close * v;
                vSum += v;
            }
            const mean = pv / vSum;
            let sq = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const d = candles[j].close - mean;
                sq += d * d;
            }
            const sd = Math.sqrt(sq / period);
            const t = candles[i].time;
            mid.push({ time: t, value: mean });
            up2.push({ time: t, value: mean + 2 * sd });
            dn2.push({ time: t, value: mean - 2 * sd });
            if (sd > 1e-9) {
                const z = (candles[i].close - mean) / sd;
                if (prevZVal !== null) {
                    if (prevZVal <= -2 && z > -2) signals.push({ idx: i, time: t, type: 'Buy', source: 'Z-Score', reason: '거래량가중 -2σ 과매도 평균회귀', price: candles[i].close });
                    else if (prevZVal >= 2 && z < 2) signals.push({ idx: i, time: t, type: 'Sell', source: 'Z-Score', reason: '거래량가중 +2σ 과열 회귀 이탈', price: candles[i].close });
                }
                prevZVal = z;
            } else {
                prevZVal = null;
            }
        }
        return { mid, up2, dn2, signals };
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

    function calcCausalIctZones(candles) {
        const n = candles.length;
        const zones = [];
        for (let i = 2; i < n; i++) {
            const c0 = candles[i - 2], c1 = candles[i - 1], c2 = candles[i];
            if (c0.high < c2.low) {
                zones.push({ kind: 'bullFvg', startIdx: i - 1, top: c2.low, bottom: c0.high, mitigated: false });
            } else if (c0.low > c2.high) {
                zones.push({ kind: 'bearFvg', startIdx: i - 1, top: c0.low, bottom: c2.high, mitigated: false });
            }
            if (c1.close < c1.open && c2.close > c1.high && (c2.close - c2.open) > (c1.open - c1.close) * 1.3) {
                zones.push({ kind: 'bullOb', startIdx: i - 1, top: c1.open, bottom: c1.low, mitigated: false });
            } else if (c1.close > c1.open && c2.close < c1.low && (c2.open - c2.close) > (c1.close - c1.open) * 1.3) {
                zones.push({ kind: 'bearOb', startIdx: i - 1, top: c1.high, bottom: c1.open, mitigated: false });
            }
        }
        // Mark mitigated zones strictly causally
        zones.forEach(z => {
            for (let j = z.startIdx + 2; j < n; j++) {
                if ((z.kind === 'bullFvg' || z.kind === 'bullOb') && candles[j].low <= z.bottom) { z.mitigated = true; break; }
                if ((z.kind === 'bearFvg' || z.kind === 'bearOb') && candles[j].high >= z.top) { z.mitigated = true; break; }
            }
        });
        return zones.filter(z => !z.mitigated).slice(-10);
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

    function calcVrvpProfile(candles, bins = 24) {
        if (!candles || candles.length < 10) return null;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < candles.length; i++) {
            if (candles[i].low < lo) lo = candles[i].low;
            if (candles[i].high > hi) hi = candles[i].high;
        }
        if (!(hi > lo)) return null;
        const step = (hi - lo) / bins;
        const vols = new Array(bins).fill(0);
        for (let i = 0; i < candles.length; i++) {
            const tp = (candles[i].high + candles[i].low + candles[i].close) / 3;
            const b = Math.max(0, Math.min(bins - 1, Math.floor((tp - lo) / step)));
            vols[b] += Math.max(1, candles[i].volume || 1);
        }
        let maxV = 0, pocBin = 0;
        for (let b = 0; b < bins; b++) {
            if (vols[b] > maxV) { maxV = vols[b]; pocBin = b; }
        }
        return { lo, hi, step, bins, vols, maxV, pocPrice: lo + (pocBin + 0.5) * step };
    }

    function calcAutoFibLevels(candles) {
        if (!candles || candles.length < 15) return null;
        const slice = candles.slice(-100);
        let hi = -Infinity, lo = Infinity, hiIdx = 0, loIdx = 0;
        for (let i = 0; i < slice.length; i++) {
            if (slice[i].high > hi) { hi = slice[i].high; hiIdx = i; }
            if (slice[i].low < lo) { lo = slice[i].low; loIdx = i; }
        }
        if (!(hi > lo)) return null;
        const upTrend = hiIdx > loIdx;
        const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        return {
            upTrend,
            levels: ratios.map(r => ({
                ratio: r,
                label: `Fib ${(r * 100).toFixed(1)}%`,
                price: upTrend ? (hi - (hi - lo) * r) : (lo + (hi - lo) * r)
            }))
        };
    }

    function calcVcpBase(candles) {
        const n = candles.length;
        if (n < 28) return null;
        const win = Math.min(45, n);
        const startIdx = n - win;
        let hi1 = -Infinity, lo1 = Infinity, hi2 = -Infinity, lo2 = Infinity;
        const half = Math.floor(win / 2);
        for (let i = startIdx; i < startIdx + half; i++) {
            if (candles[i].high > hi1) hi1 = candles[i].high;
            if (candles[i].low < lo1) lo1 = candles[i].low;
        }
        for (let i = startIdx + half; i < n; i++) {
            if (candles[i].high > hi2) hi2 = candles[i].high;
            if (candles[i].low < lo2) lo2 = candles[i].low;
        }
        const depth1 = hi1 > 0 ? ((hi1 - lo1) / hi1) * 100 : 0;
        const depth2 = hi2 > 0 ? ((hi2 - lo2) / hi2) * 100 : 0;
        return {
            startIdx,
            endIdx: n - 1,
            pivotHigh: Math.max(hi1, hi2),
            baseLow: Math.min(lo1, lo2),
            contracted: depth2 < depth1 * 0.85,
            depthPct: depth2
        };
    }

    function calcVolumeSrLevels(candles) {
        const n = candles.length;
        if (n < 25) return [];
        const avgV = candles.reduce((s, c) => s + (c.volume || 0), 0) / n;
        const levels = [];
        for (let i = 4; i < n - 4; i++) {
            if ((candles[i].volume || 0) < avgV * 1.45) continue;
            let isHi = true, isLo = true;
            for (let j = i - 4; j <= i + 4; j++) {
                if (j === i) continue;
                if (candles[j].high > candles[i].high) isHi = false;
                if (candles[j].low < candles[i].low) isLo = false;
            }
            if (isHi) levels.push({ type: 'res', price: candles[i].high, startIdx: i });
            if (isLo) levels.push({ type: 'sup', price: candles[i].low, startIdx: i });
        }
        return levels.slice(-6);
    }

    function getUserPositionLevels(code) {
        const c = String(code || '').trim().toUpperCase();
        if (!c) return null;
        try {
            const db = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            const plans = Array.isArray(db.plans) ? db.plans : [];
            const hit = plans.find(p => p && !p.isSample && p.id !== 'plan-sample-1' && String(p.stockCode || '').trim().toUpperCase() === c);
            if (!hit) return null;
            return {
                entry: Number(hit.entryPrice) || 0,
                stop: Number(hit.stopLoss) || 0,
                target: Number(hit.targetPrice) || 0
            };
        } catch (e) { return null; }
    }

    function calcMacd(candles) {
        const closes = candles.map(c => c.close);
        const e12 = calcEmaValues(closes, 12);
        const e26 = calcEmaValues(closes, 26);
        const macdRaw = closes.map((_, i) => (e12[i] != null && e26[i] != null) ? (e12[i] - e26[i]) : null);
        const validMacd = [];
        const validIdx = [];
        for (let i = 0; i < macdRaw.length; i++) {
            if (macdRaw[i] != null) { validMacd.push(macdRaw[i]); validIdx.push(i); }
        }
        const sigRaw = calcEmaValues(validMacd, 9);
        const sigFull = new Array(candles.length).fill(null);
        for (let k = 0; k < validIdx.length; k++) sigFull[validIdx[k]] = sigRaw[k];
        const macdPts = [], sigPts = [], histPts = [], signals = [];
        for (let i = 0; i < candles.length; i++) {
            const m = macdRaw[i], s = sigFull[i];
            macdPts.push(m != null ? { time: candles[i].time, value: m } : { time: candles[i].time });
            sigPts.push(s != null ? { time: candles[i].time, value: s } : { time: candles[i].time });
            if (m != null && s != null) {
                const h = m - s;
                histPts.push({ time: candles[i].time, value: h, color: h >= 0 ? 'rgba(16,185,129,0.65)' : 'rgba(239,68,68,0.65)' });
                if (i > 0 && macdRaw[i - 1] != null && sigFull[i - 1] != null) {
                    if (macdRaw[i - 1] <= sigFull[i - 1] && m > s) signals.push({ idx: i, time: candles[i].time, type: 'Buy', source: 'MACD', reason: 'MACD 시그널 골든크로스', price: candles[i].close });
                    else if (macdRaw[i - 1] >= sigFull[i - 1] && m < s) signals.push({ idx: i, time: candles[i].time, type: 'Sell', source: 'MACD', reason: 'MACD 시그널 데드크로스', price: candles[i].close });
                }
            } else {
                histPts.push({ time: candles[i].time });
            }
        }
        return { macdPts, sigPts, histPts, macdRaw, signals };
    }

    function calcStochastic(candles, kLen = 14, smoothK = 3, dLen = 3) {
        const n = candles.length;
        const rawK = new Array(n).fill(null);
        for (let i = kLen - 1; i < n; i++) {
            let hi = -Infinity, lo = Infinity;
            for (let j = i - kLen + 1; j <= i; j++) {
                if (candles[j].high > hi) hi = candles[j].high;
                if (candles[j].low < lo) lo = candles[j].low;
            }
            rawK[i] = hi > lo ? ((candles[i].close - lo) / (hi - lo)) * 100 : 50;
        }
        const smaArr = (arr, len) => arr.map((_, i) => {
            if (i < len - 1) return null;
            let s = 0;
            for (let j = i - len + 1; j <= i; j++) {
                if (arr[j] == null) return null;
                s += arr[j];
            }
            return s / len;
        });
        const kArr = smaArr(rawK, smoothK);
        const dArr = smaArr(kArr, dLen);
        const kPts = [], dPts = [], signals = [];
        for (let i = 0; i < n; i++) {
            kPts.push(kArr[i] != null ? { time: candles[i].time, value: kArr[i] } : { time: candles[i].time });
            dPts.push(dArr[i] != null ? { time: candles[i].time, value: dArr[i] } : { time: candles[i].time });
            if (i > 0 && kArr[i] != null && dArr[i] != null && kArr[i - 1] != null && dArr[i - 1] != null) {
                if (kArr[i - 1] <= dArr[i - 1] && kArr[i] > dArr[i] && kArr[i] < 30) {
                    signals.push({ idx: i, time: candles[i].time, type: 'Buy', source: '스토캐스틱', reason: '침체권(30↓) 골든크로스', price: candles[i].close });
                } else if (kArr[i - 1] >= dArr[i - 1] && kArr[i] < dArr[i] && kArr[i] > 70) {
                    signals.push({ idx: i, time: candles[i].time, type: 'Sell', source: '스토캐스틱', reason: '과열권(70↑) 데드크로스', price: candles[i].close });
                }
            }
        }
        return { kPts, dPts, signals };
    }

    function calcSqueezeMomentum(candles, len = 20) {
        const n = candles.length;
        const pts = [], signals = [];
        let prevVal = null;
        for (let i = 0; i < n; i++) {
            if (i < len - 1) { pts.push({ time: candles[i].time }); continue; }
            let hi = -Infinity, lo = Infinity, sumC = 0;
            for (let j = i - len + 1; j <= i; j++) {
                if (candles[j].high > hi) hi = candles[j].high;
                if (candles[j].low < lo) lo = candles[j].low;
                sumC += candles[j].close;
            }
            const mid = ((hi + lo) / 2 + sumC / len) / 2;
            const val = candles[i].close - mid;
            const rising = prevVal == null || val >= prevVal;
            const col = val >= 0
                ? (rising ? '#22d3ee' : '#0284c7')
                : (rising ? '#f97316' : '#ef4444');
            pts.push({ time: candles[i].time, value: val, color: col });
            if (prevVal != null) {
                if (prevVal <= 0 && val > 0) signals.push({ idx: i, time: candles[i].time, type: 'Buy', source: '스퀴즈 모멘텀', reason: '스퀴즈 양(+) 모멘텀 전환', price: candles[i].close });
                else if (prevVal >= 0 && val < 0) signals.push({ idx: i, time: candles[i].time, type: 'Sell', source: '스퀴즈 모멘텀', reason: '스퀴즈 음(-) 모멘텀 전환', price: candles[i].close });
            }
            prevVal = val;
        }
        return { pts, signals };
    }

    function calcDivergenceSignals(candles) {
        const n = candles.length;
        if (n < 30) return [];
        const rsi = calcWilderRsiArray(candles, 14);
        const macd = calcMacd(candles).macdRaw;
        const signals = [];
        const pivotLo = [], pivotHi = [];
        for (let i = 5; i < n - 2; i++) {
            if (rsi[i] == null) continue;
            let isLo = true, isHi = true;
            for (let j = i - 3; j <= i + 2; j++) {
                if (j === i) continue;
                if (candles[j].low < candles[i].low) isLo = false;
                if (candles[j].high > candles[i].high) isHi = false;
            }
            if (isLo) {
                if (pivotLo.length) {
                    const prev = pivotLo[pivotLo.length - 1];
                    if (i - prev >= 5 && i - prev <= 40 && candles[i].low < candles[prev].low && rsi[i] > rsi[prev] + 2) {
                        const macdAgree = macd[i] != null && macd[prev] != null && macd[i] > macd[prev];
                        signals.push({ idx: i + 2, time: candles[i + 2].time, type: 'Buy', source: '다이버전스', reason: macdAgree ? 'RSI+MACD 동시 상승 다이버전스' : 'RSI 상승 다이버전스', price: candles[i + 2].close });
                    }
                }
                pivotLo.push(i);
            }
            if (isHi) {
                if (pivotHi.length) {
                    const prev = pivotHi[pivotHi.length - 1];
                    if (i - prev >= 5 && i - prev <= 40 && candles[i].high > candles[prev].high && rsi[i] < rsi[prev] - 2) {
                        const macdAgree = macd[i] != null && macd[prev] != null && macd[i] < macd[prev];
                        signals.push({ idx: i + 2, time: candles[i + 2].time, type: 'Sell', source: '다이버전스', reason: macdAgree ? 'RSI+MACD 동시 하락 다이버전스' : 'RSI 하락 다이버전스', price: candles[i + 2].close });
                    }
                }
                pivotHi.push(i);
            }
        }
        return signals;
    }

    // =========================================================================
    // Canvas Overlay Renderer (ICT Zones, VRVP, AutoFib, VCP, Ichimoku Cloud, Custom Formulas)
    // =========================================================================
    function scheduleTileOverlayDraw(slotIdx) {
        const inst = state.instances[slotIdx];
        if (!inst || !inst.ovCanvas || !inst.chart || !inst.cSeries) return;
        if (inst.ovRaf) return;
        inst.ovRaf = requestAnimationFrame(() => {
            inst.ovRaf = 0;
            drawTileOverlayCanvas(slotIdx);
        });
    }

    function getEffectiveTileHeight(box) {
        const tileEl = box && typeof box.closest === 'function' ? box.closest('.cs-mc-tile') : null;
        if (tileEl && tileEl.classList.contains('is-maximized')) {
            return Math.max(520, (box && box.clientHeight) || 520);
        }
        return state.tileHeight;
    }

    function drawTileOverlayCanvas(slotIdx) {
        const inst = state.instances[slotIdx];
        if (!inst || !inst.ovCanvas || !inst.chart || !inst.cSeries || !inst.candles) return;
        const cv = inst.ovCanvas;
        const box = inst.box;
        const cssW = Math.max(100, box.clientWidth || 320);
        const cssH = Math.max(100, getEffectiveTileHeight(box));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) {
            cv.width = Math.round(cssW * dpr);
            cv.height = Math.round(cssH * dpr);
        }
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);

        const ov = inst.overlayData;
        if (!ov) { ctx.restore(); return; }
        const ts = inst.chart.timeScale();
        const cs = inst.cSeries;
        const candles = inst.candles;
        const rightEdge = Math.max(80, cssW - 62);
        const isUs = isUsTicker(inst.code);
        const isLight = document.body && document.body.classList.contains('light-theme');

        // 1) Ichimoku Cloud Fill
        if (ov.ichimoku && ov.ichimoku.spanA.length && ov.ichimoku.spanB.length) {
            const bMap = new Map(ov.ichimoku.spanB.map(p => [p.idx, p.value]));
            const ptsA = ov.ichimoku.spanA;
            for (let k = 1; k < ptsA.length; k++) {
                const a0 = ptsA[k - 1], a1 = ptsA[k];
                const b0 = bMap.get(a0.idx), b1 = bMap.get(a1.idx);
                if (b0 == null || b1 == null) continue;
                const x0 = ts.timeToCoordinate(a0.time), x1 = ts.timeToCoordinate(a1.time);
                const ya0 = cs.priceToCoordinate(a0.value), ya1 = cs.priceToCoordinate(a1.value);
                const yb0 = cs.priceToCoordinate(b0), yb1 = cs.priceToCoordinate(b1);
                if (x0 == null || x1 == null || ya0 == null || ya1 == null || yb0 == null || yb1 == null) continue;
                ctx.fillStyle = a1.value >= b1 ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)';
                ctx.beginPath();
                ctx.moveTo(x0, ya0); ctx.lineTo(x1, ya1); ctx.lineTo(x1, yb1); ctx.lineTo(x0, yb0);
                ctx.closePath();
                ctx.fill();
            }
        }

        // 2) ICT/SMC Zones
        if (ov.ictZones && ov.ictZones.length) {
            ov.ictZones.forEach(z => {
                const x0 = ts.timeToCoordinate(candles[z.startIdx].time);
                const yT = cs.priceToCoordinate(z.top);
                const yB = cs.priceToCoordinate(z.bottom);
                if (yT == null || yB == null) return;
                const left = x0 != null ? Math.max(0, x0) : 0;
                const w = Math.max(12, rightEdge - left);
                const y = Math.min(yT, yB);
                const h = Math.max(3, Math.abs(yB - yT));
                const isBull = z.kind === 'bullFvg' || z.kind === 'bullOb';
                ctx.fillStyle = isBull ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)';
                ctx.strokeStyle = isBull ? 'rgba(52, 211, 153, 0.55)' : 'rgba(248, 113, 113, 0.55)';
                ctx.lineWidth = 0.8;
                ctx.fillRect(left, y, w, h);
                ctx.strokeRect(left, y, w, h);
            });
        }

        // 3) VCP Base Box
        if (ov.vcp) {
            const v = ov.vcp;
            const x0 = ts.timeToCoordinate(candles[v.startIdx].time);
            const x1 = ts.timeToCoordinate(candles[v.endIdx].time);
            const yT = cs.priceToCoordinate(v.pivotHigh);
            const yB = cs.priceToCoordinate(v.baseLow);
            if (x0 != null && x1 != null && yT != null && yB != null) {
                const left = Math.max(0, Math.min(x0, x1));
                const width = Math.max(14, Math.min(rightEdge, Math.max(x0, x1)) - left);
                ctx.fillStyle = 'rgba(14, 165, 233, 0.08)';
                ctx.strokeStyle = v.contracted ? '#22d3ee' : 'rgba(56, 189, 248, 0.5)';
                ctx.setLineDash([4, 3]);
                ctx.lineWidth = 1.1;
                ctx.fillRect(left, Math.min(yT, yB), width, Math.abs(yB - yT));
                ctx.strokeRect(left, Math.min(yT, yB), width, Math.abs(yB - yT));
                ctx.setLineDash([]);
                ctx.font = 'bold 9.5px Pretendard, sans-serif';
                ctx.fillStyle = isLight ? '#0369a1' : '#67e8f9';
                ctx.fillText(`VCP ${v.contracted ? '수축' : '베이스'} (-${v.depthPct.toFixed(1)}%)`, left + 4, Math.max(12, Math.min(yT, yB) - 3));
            }
        }

        // 4) VRVP Right-Side Profile Bars + POC Line
        if (ov.vrvp && ov.vrvp.maxV > 0) {
            const vp = ov.vrvp;
            const maxBarW = Math.min(64, Math.round(rightEdge * 0.22));
            for (let b = 0; b < vp.bins; b++) {
                const p0 = vp.lo + b * vp.step;
                const p1 = p0 + vp.step;
                const y0 = cs.priceToCoordinate(p1);
                const y1 = cs.priceToCoordinate(p0);
                if (y0 == null || y1 == null) continue;
                const bw = Math.max(2, (vp.vols[b] / vp.maxV) * maxBarW);
                const isPoc = Math.abs((p0 + p1) / 2 - vp.pocPrice) < vp.step * 0.6;
                ctx.fillStyle = isPoc ? 'rgba(245, 158, 11, 0.55)' : 'rgba(56, 189, 248, 0.26)';
                ctx.fillRect(rightEdge - bw, Math.min(y0, y1), bw, Math.max(2, Math.abs(y1 - y0) - 1));
            }
            const yPoc = cs.priceToCoordinate(vp.pocPrice);
            if (yPoc != null) {
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
                ctx.setLineDash([4, 3]);
                ctx.lineWidth = 1.1;
                ctx.beginPath(); ctx.moveTo(0, yPoc); ctx.lineTo(rightEdge, yPoc); ctx.stroke();
                ctx.setLineDash([]);
            }
        }

        // 5) AutoFib Levels
        if (ov.autofib && ov.autofib.levels) {
            ctx.font = 'bold 9.5px Pretendard, sans-serif';
            ov.autofib.levels.forEach(lv => {
                const y = cs.priceToCoordinate(lv.price);
                if (y == null || y < 8 || y > cssH - 18) return;
                const isKey = lv.ratio === 0.382 || lv.ratio === 0.5 || lv.ratio === 0.618;
                ctx.strokeStyle = isKey ? 'rgba(250, 204, 21, 0.58)' : 'rgba(148, 163, 184, 0.34)';
                ctx.setLineDash(isKey ? [4, 3] : [2, 3]);
                ctx.lineWidth = isKey ? 1.1 : 0.8;
                ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rightEdge, y); ctx.stroke();
                ctx.fillStyle = isKey ? (isLight ? '#b45309' : '#fde047') : (isLight ? '#475569' : '#94a3b8');
                ctx.fillText(`${lv.label} · ${formatPx(lv.price, isUs, inst.code)}`, 6, y - 3);
            });
            ctx.setLineDash([]);
        }

        // 6) Custom Formula Studio Sync (Price Overlays & BarColor)
        if (ov.customFormulas && window.ChartFormulaVault && window.ChartFormulaEngine && candles.length >= 5) {
            const cfV = window.ChartFormulaVault;
            const cfE = window.ChartFormulaEngine;
            const ufs = cfV.getUserFunctions();
            const actives = cfV.getActiveFormulas().filter(f => !cfV.isHidden(f.id));
            const lr = ts.getVisibleLogicalRange();
            const fromI = lr ? Math.max(0, Math.floor(lr.from) - 2) : 0;
            const toI = lr ? Math.min(candles.length - 1, Math.ceil(lr.to) + 2) : candles.length - 1;
            let barSpan = 6;
            if (toI > fromI) {
                const xA = ts.timeToCoordinate(candles[fromI].time);
                const xB = ts.timeToCoordinate(candles[Math.min(toI, fromI + 1)].time);
                if (xA != null && xB != null) barSpan = Math.max(2, Math.abs(xB - xA));
            }
            const bodyW = Math.max(2, Math.min(22, Math.round(barSpan * 0.65)));
            const dsKey = `mc_${inst.code}_${inst.tileTf}`;
            actives.forEach(f => {
                try {
                    if (f.kind === 'barcolor') {
                        // [v180 D-10] Skip painting candle rects over hidden candles in line/area/baseline chart modes
                        if (state.chartType === 'line' || state.chartType === 'area' || state.chartType === 'baseline') return;
                        const res = cfE.evaluateFormula(f, candles, ufs, dsKey, { isOverseas: isUs });
                        if (!res || !res.ok || !Array.isArray(res.rules)) return;
                        for (let i = fromI; i <= toI; i++) {
                            let col = null;
                            for (let r = 0; r < res.rules.length; r++) {
                                const vals = res.rules[r].values;
                                if (vals && vals[i] !== 0 && Number.isFinite(vals[i])) { col = res.rules[r].color; break; }
                            }
                            if (!col) continue;
                            const x = ts.timeToCoordinate(candles[i].time);
                            const yO = cs.priceToCoordinate(candles[i].open);
                            const yC = cs.priceToCoordinate(candles[i].close);
                            if (x == null || yO == null || yC == null || x < 0 || x > rightEdge) continue;
                            ctx.globalAlpha = res.alpha || 0.88;
                            ctx.fillStyle = col;
                            ctx.fillRect(x - bodyW / 2, Math.min(yO, yC), bodyW, Math.max(1.5, Math.abs(yC - yO)));
                        }
                        ctx.globalAlpha = 1;
                    } else if (f.kind === 'indicator' && f.scale === 'price') {
                        const res = cfE.evaluateFormula(f, candles, ufs, dsKey, { isOverseas: isUs });
                        if (!res || !res.ok || !Array.isArray(res.plots)) return;
                        res.plots.forEach(pl => {
                            ctx.strokeStyle = pl.color || '#38bdf8';
                            ctx.lineWidth = pl.width || 1.4;
                            ctx.setLineDash(pl.style === 'dashed' ? [4, 3] : []);
                            ctx.beginPath();
                            let started = false;
                            for (let i = fromI; i <= toI; i++) {
                                const v = pl.values[i];
                                if (!Number.isFinite(v)) { started = false; continue; }
                                const x = ts.timeToCoordinate(candles[i].time);
                                const y = cs.priceToCoordinate(v);
                                if (x == null || y == null || x < 0 || x > rightEdge) { started = false; continue; }
                                if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
                            }
                            ctx.stroke();
                            ctx.setLineDash([]);
                        });
                    } else if (f.kind === 'shading') {
                        // [v153 U-06] Sync custom shading background bands onto MultiChart tiles
                        const res = cfE.evaluateFormula(f, candles, ufs, dsKey, { isOverseas: isUs });
                        if (!res || !res.ok) return;
                        const bull = res.bull || [];
                        const bear = res.bear || [];
                        const alpha = Number.isFinite(Number(f.alpha)) ? Number(f.alpha) : 0.14;
                        for (let i = fromI; i <= toI; i++) {
                            const isB = bull[i] !== 0 && Number.isFinite(bull[i]);
                            const isR = bear[i] !== 0 && Number.isFinite(bear[i]);
                            if (!isB && !isR) continue;
                            const x = ts.timeToCoordinate(candles[i].time);
                            if (x == null || x < 0 || x > rightEdge) continue;
                            ctx.globalAlpha = alpha;
                            ctx.fillStyle = isB ? (f.bullColor || '#38bdf8') : (f.bearColor || '#f472b6');
                            ctx.fillRect(x - barSpan / 2, 0, Math.max(2, barSpan), cssH);
                        }
                        ctx.globalAlpha = 1;
                    } else if (f.kind === 'signal') {
                        // [v153 U-06] Sync custom signal triangles onto MultiChart tiles
                        const res = cfE.evaluateFormula(f, candles, ufs, dsKey, { isOverseas: isUs });
                        if (!res || !res.ok || !Array.isArray(res.indices)) return;
                        const isSell = (res.side || f.side) === 'sell';
                        ctx.fillStyle = f.color || (isSell ? '#ef4444' : '#10b981');
                        res.indices.forEach(i => {
                            if (i < fromI || i > toI) return;
                            const x = ts.timeToCoordinate(candles[i].time);
                            const y = cs.priceToCoordinate(isSell ? candles[i].high : candles[i].low);
                            if (x == null || y == null || x < 0 || x > rightEdge) return;
                            const oy = isSell ? y - 8 : y + 8;
                            ctx.beginPath();
                            if (isSell) { ctx.moveTo(x, oy + 5); ctx.lineTo(x - 4.5, oy - 3); ctx.lineTo(x + 4.5, oy - 3); }
                            else { ctx.moveTo(x, oy - 5); ctx.lineTo(x - 4.5, oy + 3); ctx.lineTo(x + 4.5, oy + 3); }
                            ctx.closePath();
                            ctx.fill();
                        });
                    }
                } catch (e) {}
            });
        }

        ctx.restore();
    }

    // =========================================================================
    // Sub-Pane Builder (RSI / MACD / Stochastic / Squeeze Momentum)
    // - Bidirectional Crosshair Sync (Upper <-> All Sub-Panes) + Live Header Readout
    // - Visible Date/Time Axis on Every Sub-Pane + 1:1 Right Price Scale Width Alignment
    // =========================================================================
    function syncTileCrosshair(inst, time, sourceChart) {
        if (!inst || inst._syncingXhair) return;
        inst._syncingXhair = true;
        try {
            const normKey = (t) => {
                if (t == null) return null;
                if (typeof t === 'object' && t.year && t.month && t.day) {
                    return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
                }
                return String(t);
            };
            const tKey = normKey(time);
            const timeTxt = time != null ? formatBarTime(time) : '';

            if (sourceChart !== inst.chart && inst.chart && inst.cSeries) {
                if (tKey == null) {
                    if (typeof inst.chart.clearCrosshairPosition === 'function') inst.chart.clearCrosshairPosition();
                } else {
                    const cHit = inst.candleByTime ? inst.candleByTime.get(tKey) : null;
                    if (cHit && typeof inst.chart.setCrosshairPosition === 'function') {
                        inst.chart.setCrosshairPosition(cHit.close, time, inst.altSeries || inst.cSeries);
                    }
                }
            }
            // [v241 UP241-03 / v242 S07] O(1) Historical Relative-Return Delta badge (cursor bar -> current close) on every tile header
            try {
                const tileEl = inst.tileEl || (inst.slotIdx != null ? document.querySelector(`.cs-mc-tile[data-mc-slot="${inst.slotIdx}"]`) : null);
                const headMeta = tileEl && tileEl.querySelector('.cs-mc-tile-head');
                if (headMeta) {
                    let deltaEl = headMeta.querySelector('.cs-mc-xhair-delta');
                    const cHitSelf = (tKey != null && inst.candleByTime) ? inst.candleByTime.get(tKey) : null;
                    const lastBarSelf = Array.isArray(inst.candles) && inst.candles.length ? inst.candles[inst.candles.length - 1] : null;
                    if (cHitSelf && lastBarSelf && Number(cHitSelf.close) > 0 && Number(lastBarSelf.close) > 0) {
                        const dPct = ((Number(lastBarSelf.close) - Number(cHitSelf.close)) / Number(cHitSelf.close)) * 100;
                        const isLightMc = !!(document.body && document.body.classList.contains('light-theme'));
                        const isFlipMc = !!(document.body && document.body.classList.contains('global-colors-theme'));
                        const pol = isLightMc
                            ? (isFlipMc ? { up: '#047857', down: '#be123c' } : { up: '#be123c', down: '#1d4ed8' })
                            : ((window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                                ? window.DajavataWorkspaceUX.getCandleColors()
                                : { up: '#ef4444', down: '#3b82f6' });
                        if (!deltaEl) {
                            deltaEl = document.createElement('span');
                            deltaEl.className = 'cs-mc-xhair-delta';
                            headMeta.appendChild(deltaEl);
                        }
                        deltaEl.style.color = dPct >= 0 ? pol.up : pol.down;
                        deltaEl.textContent = `커서→현재 ${dPct >= 0 ? '+' : ''}${dPct.toFixed(1)}%`;
                        deltaEl.style.display = 'inline-flex';
                    } else if (deltaEl) {
                        deltaEl.style.display = 'none';
                    }
                }
            } catch (e) {}

            (inst.subCharts || []).forEach(sc => {
                const rec = tKey != null && sc.valueMap ? sc.valueMap.get(tKey) : null;
                if (sc.hdrEl) {
                    if (tKey != null && rec && typeof sc.fmtHover === 'function') {
                        sc.hdrEl.innerHTML = `${esc(sc.label)} <span class="cs-mc-sub-val">· ${esc(timeTxt)} · ${esc(sc.fmtHover(rec))}</span>`;
                    } else {
                        sc.hdrEl.innerHTML = sc.defaultHdrHtml;
                    }
                }
                if (sc.chart === sourceChart) return;
                if (tKey == null || !rec || rec.val == null || !Number.isFinite(rec.val)) {
                    if (typeof sc.chart.clearCrosshairPosition === 'function') sc.chart.clearCrosshairPosition();
                } else if (sc.mainSeries && typeof sc.chart.setCrosshairPosition === 'function') {
                    sc.chart.setCrosshairPosition(rec.val, time, sc.mainSeries);
                }
            });
        } catch (e) {
        } finally {
            inst._syncingXhair = false;
        }
    }

    function mountSubPaneChart(inst, label, color, buildFn) {
        if (!inst.subStack || !window.LightweightCharts) return;
        const pane = document.createElement('div');
        pane.className = 'cs-mc-sub-pane';
        const defaultHdrHtml = esc(label);
        pane.innerHTML = `<div class="cs-mc-sub-hdr" style="color:${color};">${defaultHdrHtml}</div><div class="cs-mc-sub-box" style="height:${SUB_PANE_HEIGHT}px;"></div>`;
        inst.subStack.appendChild(pane);
        inst.subStack.style.display = 'flex';
        const hdrEl = pane.querySelector('.cs-mc-sub-hdr');
        const subBox = pane.querySelector('.cs-mc-sub-box');
        const tOpts = getThemeChartOpts(inst.tileTf);

        let upperPsW = 68;
        try {
            const uw = inst.chart.priceScale('right').width();
            if (Number.isFinite(uw) && uw >= 52) upperPsW = Math.max(68, Math.round(uw));
            inst.chart.priceScale('right').applyOptions({ minimumWidth: upperPsW });
        } catch (e) {}

        const subChart = window.LightweightCharts.createChart(subBox, {
            width: Math.max(200, subBox.clientWidth || inst.box.clientWidth || 320),
            height: SUB_PANE_HEIGHT,
            ...tOpts,
            rightPriceScale: {
                borderColor: tOpts.rightPriceScale.borderColor,
                minimumWidth: upperPsW,
                scaleMargins: { top: 0.14, bottom: 0.14 }
            },
            timeScale: {
                visible: true,
                borderColor: tOpts.timeScale.borderColor,
                timeVisible: isIntradayTf(inst.tileTf),
                secondsVisible: false
            }
        });
        const meta = buildFn(subChart) || {};
        const scRec = {
            chart: subChart,
            ro: null,
            label,
            hdrEl,
            defaultHdrHtml,
            mainSeries: meta.mainSeries || null,
            valueMap: meta.valueMap || new Map(),
            fmtHover: meta.fmtHover || null
        };
        if (meta.latestText && hdrEl) {
            scRec.defaultHdrHtml = `${esc(label)} <span class="cs-mc-sub-val">· ${esc(meta.latestText)}</span>`;
            hdrEl.innerHTML = scRec.defaultHdrHtml;
        }

        try {
            const lr = inst.chart.timeScale().getVisibleLogicalRange();
            if (lr) subChart.timeScale().setVisibleLogicalRange(lr);
            else subChart.timeScale().fitContent();
        } catch (e) {}

        subChart.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
            if (inst._syncingRange || !lr || !inst.chart) return;
            inst._syncingRange = true;
            try {
                inst.chart.timeScale().setVisibleLogicalRange(lr);
                (inst.subCharts || []).forEach(other => {
                    if (other.chart !== subChart) {
                        try { other.chart.timeScale().setVisibleLogicalRange(lr); } catch (e) {}
                    }
                });
            } catch (e) {
            } finally {
                inst._syncingRange = false;
            }
        });

        subChart.subscribeCrosshairMove((param) => {
            const t = (param && param.time != null) ? param.time : null;
            syncTileCrosshair(inst, t, subChart);
        });

        if (typeof ResizeObserver !== 'undefined') {
            scRec.ro = new ResizeObserver(() => {
                if (subChart && subBox.clientWidth > 80) {
                    try { subChart.applyOptions({ width: subBox.clientWidth, height: SUB_PANE_HEIGHT }); } catch (e) {}
                }
            });
            scRec.ro.observe(subBox);
        }
        inst.subCharts.push(scRec);
    }

    // =========================================================================
    // Apply Active Indicators (36 Kinds) onto a Mounted Tile Chart (Zero Network!)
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

        // Smart hollow candle mode when custom barcolor or Multi-Chart hollow mode is active (respecting global candle colors)
        let hasCustomBarColor = false;
        if (ind.customFormulas && window.ChartFormulaVault) {
            try {
                const actives = window.ChartFormulaVault.getActiveFormulas().filter(f => !window.ChartFormulaVault.isHidden(f.id));
                hasCustomBarColor = actives.some(f => f.kind === 'barcolor');
            } catch (e) {}
        }
        const uxColors = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
            ? window.DajavataWorkspaceUX.getCandleColors()
            : { up: '#ef4444', down: '#3b82f6', upBorder: '#ef4444', downBorder: '#3b82f6', mode: 'kr' };
        const isHollowTile = hasCustomBarColor || (state.chartType === 'hollow');
        try {
            cs.applyOptions({
                upColor: isHollowTile ? 'rgba(0,0,0,0)' : uxColors.up,
                downColor: isHollowTile ? 'rgba(0,0,0,0)' : uxColors.down,
                borderVisible: true,
                borderUpColor: uxColors.upBorder || uxColors.up,
                borderDownColor: uxColors.downBorder || uxColors.down,
                wickUpColor: uxColors.up,
                wickDownColor: uxColors.down
            });
        } catch (e) {}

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
        const ovData = {};
        let hasOverlay = false;

        // Group 1: MAs & Adaptive
        if (ind.sma5) addLine(calcSmaSeries(candles, 5), '#38bdf8', 1.15);
        if (ind.sma20) addLine(calcSmaSeries(candles, 20), '#f59e0b', 1.45);
        if (ind.sma60) addLine(calcSmaSeries(candles, 60), '#a855f7', 1.45);
        if (ind.sma120) addLine(calcSmaSeries(candles, 120), '#60a5fa', 1.25);
        if (ind.ema20) addLine(calcEmaSeries(candles, 20), '#22d3ee', 1.25, LWC.LineStyle.Dashed);
        if (ind.ema50) addLine(calcEmaSeries(candles, 50), '#c084fc', 1.25, LWC.LineStyle.Dashed);
        if (ind.ema200) addLine(calcEmaSeries(candles, 200), '#f43f5e', 1.35, LWC.LineStyle.Dashed);
        if (ind.hma) addLine(calcHmaSeries(candles, 20), '#fb923c', 1.55);
        if (ind.kama) addLine(calcKamaSeries(candles, 10, 2, 30).map(p => ({ time: p.time, value: p.value })), '#facc15', 1.6);

        // Group 2: Structure / Zones / VRVP / AutoFib / VCP / VSR / Position Lines
        if (ind.ictZones) { ovData.ictZones = calcCausalIctZones(candles); hasOverlay = true; }
        if (ind.ictSignals) {
            calcCausalIctSignals(candles).slice(-18).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#34d399' : '#f87171',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: 'ICT'
            }));
        }
        if (ind.vrvp) { ovData.vrvp = calcVrvpProfile(candles, 24); hasOverlay = true; }
        if (ind.autofib) { ovData.autofib = calcAutoFibLevels(candles); hasOverlay = true; }
        if (ind.vcp) { ovData.vcp = calcVcpBase(candles); hasOverlay = true; }
        const lineHost = inst.altSeries || cs;
        const addTrackedPriceLine = (opts) => {
            if (!lineHost || typeof lineHost.createPriceLine !== 'function') return;
            try {
                const pl = lineHost.createPriceLine(opts);
                if (pl) inst.priceLines.push({ series: lineHost, line: pl });
            } catch (e) {}
        };
        if (ind.vsr) {
            calcVolumeSrLevels(candles).forEach(lv => {
                addTrackedPriceLine({
                    price: lv.price,
                    color: lv.type === 'res' ? 'rgba(248, 113, 113, 0.7)' : 'rgba(52, 211, 153, 0.7)',
                    lineWidth: 1,
                    lineStyle: LWC.LineStyle.Dashed,
                    axisLabelVisible: false,
                    title: lv.type === 'res' ? 'VSR 저항' : 'VSR 지지'
                });
            });
        }
        if (ind.refLines) {
            const pos = getUserPositionLevels(inst.code);
            if (pos) {
                const addRef = (px, col, title) => {
                    if (!(px > 0)) return;
                    addTrackedPriceLine({ price: px, color: col, lineWidth: 1.5, lineStyle: LWC.LineStyle.Solid, axisLabelVisible: true, title });
                };
                addRef(pos.entry, '#38bdf8', '내 진입가');
                addRef(pos.stop, '#ef4444', '손절가');
                addRef(pos.target, '#10b981', '목표가');
            }
        }
        // [v152 U-03 / v180 D-11] Unified horizontal drawing sync for BOTH state.syncDrawings and ind.refLines (no wipe on toggle, no duplicate)
        if (ind.refLines || state.syncDrawings) {
            try {
                const codeDrawings = getSavedDrawingsForCode(inst.code);
                const hList = codeDrawings
                    .filter(d => d && !d.hidden && (d.type === 'horizontal' || d.type === 'ray' || d.type === 'hline') && Number(d.p1?.price ?? d.price) > 0)
                    .slice(0, 8);
                hList.forEach((d, idx) => {
                    const px = Number(d.p1?.price ?? d.price);
                    if (!(px > 0)) return;
                    addTrackedPriceLine({
                        price: px,
                        color: d.color || '#f59e0b',
                        lineWidth: 1,
                        lineStyle: LWC.LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: (d.label && String(d.label).trim()) ? String(d.label).trim().slice(0, 12) : `작도선 ${idx + 1}`
                    });
                });
            } catch (e) {}
        }

        // Group 3: Bands / Trend / Channel (V3 rendered cleanly in Group 4 below; stray P0-1 block removed)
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
            st.signals.slice(-14).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#10b981' : '#ef4444',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: s.type === 'Buy' ? 'ST↑' : 'ST↓'
            }));
        }
        if (ind.ichimoku) {
            const ichi = calcIchimoku(candles);
            addLine(ichi.tenkan, '#38bdf8', 1.15);
            addLine(ichi.kijun, '#f43f5e', 1.25);
            ovData.ichimoku = ichi;
            hasOverlay = true;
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
            at.signals.slice(-12).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#2dd4bf' : '#f43f5e',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: s.type === 'Buy' ? 'AT↑' : 'AT↓'
            }));
        }
        if (ind.chandelier) {
            const chd = calcChandelier(candles, 22, 3.0);
            addLine(chd.longPts, '#34d399', 1.4, LWC.LineStyle.Dotted);
            addLine(chd.shortPts, '#fb7185', 1.4, LWC.LineStyle.Dotted);
        }
        if (ind.linreg) {
            const lr = calcLinRegChannel(candles, 100, 2.0);
            addLine(lr.mid, 'rgba(148, 163, 184, 0.75)', 1.15, LWC.LineStyle.Dashed);
            addLine(lr.upper, 'rgba(56, 189, 248, 0.75)', 1.15);
            addLine(lr.lower, 'rgba(56, 189, 248, 0.75)', 1.15);
        }

        // Group 4: Quant V2 & Signals
        if (ind.kalman) addLine(calcKalmanLine(candles), '#10b981', 1.7);
        if (ind.gaussian) {
            const gb = calcGaussianBands(candles);
            addLine(gb.mid, '#22d3ee', 1.5);
            addLine(gb.upper, 'rgba(16, 185, 129, 0.7)', 1.05, LWC.LineStyle.Dashed);
            addLine(gb.lower, 'rgba(239, 68, 68, 0.7)', 1.05, LWC.LineStyle.Dashed);
        }
        if (ind.donchian) {
            const dc = calcDonchian(candles, 20);
            addLine(dc.upper, '#38bdf8', 1.25);
            addLine(dc.lower, 'rgba(56, 189, 248, 0.55)', 1.1, LWC.LineStyle.Dashed);
        }
        if (ind.zscore) {
            const zs = calcRollingZScoreBands(candles, 20);
            addLine(zs.mid, 'rgba(167, 139, 250, 0.6)', 1.0, LWC.LineStyle.Dotted);
            addLine(zs.up2, 'rgba(244, 63, 94, 0.75)', 1.15, LWC.LineStyle.Dashed);
            addLine(zs.dn2, 'rgba(16, 185, 129, 0.75)', 1.15, LWC.LineStyle.Dashed);
        }
        if (ind.td9) calcTd9Markers(candles).slice(-18).forEach(m => markers.push(m));
        if (ind.mdiv) {
            calcDivergenceSignals(candles).slice(-12).forEach(s => markers.push({
                time: s.time,
                position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                color: s.type === 'Buy' ? '#38bdf8' : '#f43f5e',
                shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                text: s.type === 'Buy' ? 'Div↑' : 'Div↓'
            }));
        }
        // [v148 U-02 / v150 P1-03] Quant Lab V3 engines with whitespace { time } breaks (prevents diagonal flip chords)
        if (ind.v3StAi && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.computeSplitSuperTrendAI === 'function') {
            const pts = window.ChartQuantLabV3.computeSplitSuperTrendAI(candles);
            if (pts && pts.length) {
                const bull = pts.map(p => (p.dir === 1 ? { time: p.time, value: p.value } : { time: p.time }));
                const bear = pts.map(p => (p.dir !== 1 ? { time: p.time, value: p.value } : { time: p.time }));
                if (bull.some(p => p.value != null)) addLine(bull, '#10b981', 1.8);
                if (bear.some(p => p.value != null)) addLine(bear, '#f43f5e', 1.8);
            }
        }
        if (ind.v3Ssl && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.computeSplitSSLHybrid === 'function') {
            const ssl = window.ChartQuantLabV3.computeSplitSSLHybrid(candles);
            if (ssl) {
                addLine(ssl.mid, '#14b8a6', 1.9);
                addLine(ssl.upper, 'rgba(20, 184, 166, 0.55)', 1.0, LWC.LineStyle.Dashed);
                addLine(ssl.lower, 'rgba(244, 63, 94, 0.55)', 1.0, LWC.LineStyle.Dashed);
            }
        }

        // Group 6: Custom Formula Studio Sync
        if (ind.customFormulas) { ovData.customFormulas = true; hasOverlay = true; }

        // Group 5: Volume + Sub-Panes
        if (ind.volume) {
            try {
                const vSer = ch.addHistogramSeries({
                    priceFormat: { type: 'volume' },
                    priceScaleId: 'mc_vol',
                    lastValueVisible: false,
                    priceLineVisible: false
                });
                ch.priceScale('mc_vol').applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
                const volUp = uxColors.mode === 'global' ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.32)';
                const volDn = uxColors.mode === 'global' ? 'rgba(239, 68, 68, 0.34)' : 'rgba(59, 130, 246, 0.32)';
                vSer.setData(candles.map(c => ({
                    time: c.time,
                    value: Number(c.volume) || 0,
                    color: c.close >= c.open ? volUp : volDn
                })));
                inst.volSeries = vSer;
                inst.extraSeries.push(vSer);
            } catch (e) {}
        }

        if (markers.length) {
            markers.sort((a, b) => (typeof a.time === 'number' && typeof b.time === 'number') ? a.time - b.time : String(a.time).localeCompare(String(b.time)));
            const markerTarget = inst.altSeries || cs;
            try { markerTarget.setMarkers(markers.slice(-45)); } catch (e) {}
        }

        const mcTimeKey = (t) => (t && typeof t === 'object' && t.year ? normalizeMcDayKey(t) : String(t));
        inst.candleByTime = new Map(candles.map(c => [mcTimeKey(c.time), c]));

        if (ind.rsi) {
            const rsiArr = calcWilderRsiArray(candles, 14);
            const pts = candles.map((c, i) => rsiArr[i] != null ? { time: c.time, value: Number(rsiArr[i].toFixed(2)) } : { time: c.time });
            const valMap = new Map();
            let lastR = null;
            for (let i = 0; i < candles.length; i++) {
                if (rsiArr[i] != null) {
                    const v = Number(rsiArr[i].toFixed(2));
                    valMap.set(String(candles[i].time), { val: v });
                    lastR = v;
                }
            }
            if (valMap.size >= 2) {
                mountSubPaneChart(inst, 'Wilder RSI(14)', '#a78bfa', (subCh) => {
                    const s = subCh.addLineSeries({ color: '#a78bfa', lineWidth: 1.55, priceLineVisible: false, lastValueVisible: true, autoscaleInfoProvider: () => ({ priceRange: { minValue: 5, maxValue: 95 } }) });
                    s.setData(pts);
                    s.createPriceLine({ price: 70, color: 'rgba(239,68,68,0.5)', lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                    s.createPriceLine({ price: 50, color: 'rgba(148,163,184,0.35)', lineWidth: 1, lineStyle: LWC.LineStyle.Dotted, axisLabelVisible: false, title: '' });
                    s.createPriceLine({ price: 30, color: 'rgba(16,185,129,0.5)', lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                    return {
                        mainSeries: s,
                        valueMap: valMap,
                        latestText: lastR != null ? `${lastR.toFixed(1)}` : '',
                        fmtHover: (r) => `${r.val.toFixed(1)}`
                    };
                });
            }
        }
        if (ind.macd) {
            const m = calcMacd(candles);
            const valMap = new Map();
            let lastTxt = '';
            for (let i = 0; i < candles.length; i++) {
                const mv = m.macdPts[i] && m.macdPts[i].value;
                const sv = m.sigPts[i] && m.sigPts[i].value;
                if (mv != null && Number.isFinite(mv)) {
                    valMap.set(String(candles[i].time), { val: mv, sig: sv });
                    lastTxt = `${mv.toFixed(2)}${sv != null ? ` / Sig ${sv.toFixed(2)}` : ''}`;
                }
            }
            if (valMap.size >= 2) {
                mountSubPaneChart(inst, 'MACD (12, 26, 9)', '#38bdf8', (subCh) => {
                    const hs = subCh.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
                    hs.setData(m.histPts);
                    const ms = subCh.addLineSeries({ color: '#38bdf8', lineWidth: 1.35, priceLineVisible: false, lastValueVisible: true });
                    ms.setData(m.macdPts);
                    const ss = subCh.addLineSeries({ color: '#f59e0b', lineWidth: 1.15, priceLineVisible: false, lastValueVisible: false });
                    ss.setData(m.sigPts);
                    return {
                        mainSeries: ms,
                        valueMap: valMap,
                        latestText: lastTxt,
                        fmtHover: (r) => `${r.val.toFixed(2)}${r.sig != null ? ` · Sig ${r.sig.toFixed(2)}` : ''}`
                    };
                });
            }
        }
        if (ind.stoch) {
            const st = calcStochastic(candles, 14, 3, 3);
            const valMap = new Map();
            let lastTxt = '';
            for (let i = 0; i < candles.length; i++) {
                const kv = st.kPts[i] && st.kPts[i].value;
                const dv = st.dPts[i] && st.dPts[i].value;
                if (kv != null && Number.isFinite(kv)) {
                    valMap.set(String(candles[i].time), { val: kv, d: dv });
                    lastTxt = `%K ${kv.toFixed(1)}${dv != null ? ` / %D ${dv.toFixed(1)}` : ''}`;
                }
            }
            if (valMap.size >= 2) {
                mountSubPaneChart(inst, '스토캐스틱 (14, 3, 3)', '#22d3ee', (subCh) => {
                    const ks = subCh.addLineSeries({ color: '#22d3ee', lineWidth: 1.4, priceLineVisible: false, lastValueVisible: true, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) });
                    ks.setData(st.kPts);
                    const ds = subCh.addLineSeries({ color: '#f97316', lineWidth: 1.15, priceLineVisible: false, lastValueVisible: false });
                    ds.setData(st.dPts);
                    ks.createPriceLine({ price: 80, color: 'rgba(239,68,68,0.5)', lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                    ks.createPriceLine({ price: 20, color: 'rgba(16,185,129,0.5)', lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                    return {
                        mainSeries: ks,
                        valueMap: valMap,
                        latestText: lastTxt,
                        fmtHover: (r) => `%K ${r.val.toFixed(1)}${r.d != null ? ` · %D ${r.d.toFixed(1)}` : ''}`
                    };
                });
            }
        }
        if (ind.squeeze) {
            const sq = calcSqueezeMomentum(candles, 20);
            const valMap = new Map();
            let lastTxt = '';
            for (let i = 0; i < candles.length; i++) {
                const v = sq.pts[i] && sq.pts[i].value;
                if (v != null && Number.isFinite(v)) {
                    valMap.set(String(candles[i].time), { val: v });
                    lastTxt = `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
                }
            }
            if (valMap.size >= 2) {
                mountSubPaneChart(inst, '스퀴즈 모멘텀 (BB vs KC)', '#34d399', (subCh) => {
                    const hs = subCh.addHistogramSeries({ priceLineVisible: false, lastValueVisible: true });
                    hs.setData(sq.pts);
                    hs.createPriceLine({ price: 0, color: 'rgba(148,163,184,0.45)', lineWidth: 1, lineStyle: LWC.LineStyle.Dotted, axisLabelVisible: false, title: '' });
                    return {
                        mainSeries: hs,
                        valueMap: valMap,
                        latestText: lastTxt,
                        fmtHover: (r) => `${r.val >= 0 ? '+' : ''}${r.val.toFixed(2)}`
                    };
                });
            }
        }

        inst.overlayData = hasOverlay ? ovData : null;
        if (hasOverlay) scheduleTileOverlayDraw(slotIdx);

        if (!inst._rangeSyncBound) {
            inst._rangeSyncBound = true;
            ch.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
                if (inst.overlayData) scheduleTileOverlayDraw(slotIdx);
                if (!inst._syncingRange && lr && inst.subCharts && inst.subCharts.length) {
                    inst._syncingRange = true;
                    try {
                        inst.subCharts.forEach(sc => {
                            try { sc.chart.timeScale().setVisibleLogicalRange(lr); } catch (e) {}
                        });
                    } finally {
                        inst._syncingRange = false;
                    }
                }
                // [v162 U-02 / v163 MTF-03] Cross-tile visible time-range sync (strict overlap guard: never jump to full range when disjoint)
                if (state.syncRange && !state._broadcastingSync && lr && Array.isArray(inst.candles) && inst.candles.length) {
                    state._broadcastingSync = true;
                    try {
                        const i0 = Math.max(0, Math.min(inst.candles.length - 1, Math.floor(lr.from)));
                        const i1 = Math.max(0, Math.min(inst.candles.length - 1, Math.ceil(lr.to)));
        const toNum = (t) => {
            if (typeof t === 'number' && Number.isFinite(t)) return t;
            if (t && typeof t === 'object' && t.year) return Date.UTC(t.year, (t.month || 1) - 1, t.day || 1) / 1000;
            return Date.parse(`${String(t).slice(0, 10)}T00:00:00Z`) / 1000;
        };
                        const t0 = toNum(inst.candles[i0].time);
                        const t1 = toNum(inst.candles[i1].time);
                        if (Number.isFinite(t0) && Number.isFinite(t1) && t1 >= t0) {
                            Object.keys(state.instances).forEach(k => {
                                const sibIdx = Number(k);
                                if (sibIdx === slotIdx) return;
                                const sib = state.instances[sibIdx];
                                if (!sib || !sib.chart || !Array.isArray(sib.candles) || sib.candles.length < 2) return;
                                const sibMin = toNum(sib.candles[0].time);
                                const sibMax = toNum(sib.candles[sib.candles.length - 1].time);
                                if (!Number.isFinite(sibMin) || !Number.isFinite(sibMax) || sibMax < t0 || sibMin > t1) return;
                                let sFrom = -1, sTo = -1;
                                for (let j = 0; j < sib.candles.length; j++) {
                                    if (toNum(sib.candles[j].time) >= t0) { sFrom = j; break; }
                                }
                                for (let j = sib.candles.length - 1; j >= 0; j--) {
                                    if (toNum(sib.candles[j].time) <= t1) { sTo = j; break; }
                                }
                                if (sFrom >= 0 && sTo > sFrom + 2) {
                                    try { sib.chart.timeScale().setVisibleLogicalRange({ from: sFrom, to: sTo }); } catch (e) {}
                                }
                            });
                        }
                    } finally {
                        state._broadcastingSync = false;
                    }
                }
            });
            ch.subscribeCrosshairMove((param) => {
                const t = (param && param.time != null) ? param.time : null;
                syncTileCrosshair(inst, t, ch);
                // [v162 U-02 / v163 MTF-01] Cross-tile crosshair sync using actual rec.cSeries + causal <= target bar match
                if (state.syncCrosshair && !state._broadcastingXhair) {
                    state._broadcastingXhair = true;
                    try {
                        Object.keys(state.instances).forEach(k => {
                            const sibIdx = Number(k);
                            if (sibIdx === slotIdx) return;
                            const sib = state.instances[sibIdx];
                            const targetSeries = sib && (sib.altSeries || sib.cSeries || sib.candleSeries);
                            if (!sib || !sib.chart || !targetSeries) return;
                            try {
                                if (t != null && Array.isArray(sib.candles) && sib.candles.length) {
                                    const toNum = (x, isEndOfDay = false) => {
                                        if (typeof x === 'number') return x;
                                        if (x && typeof x === 'object' && x.year) {
                                            const ds = `${x.year}-${String(x.month).padStart(2, '0')}-${String(x.day).padStart(2, '0')}`;
                                            return Date.parse(`${ds}T${isEndOfDay ? '23:59:59' : '00:00:00'}Z`) / 1000;
                                        }
                                        return Date.parse(`${String(x).slice(0, 10)}T${isEndOfDay ? '23:59:59' : '00:00:00'}Z`) / 1000;
                                    };
                                    const sibIsIntra = typeof sib.candles[0].time === 'number';
                                    const targetNum = toNum(t, sibIsIntra && typeof t !== 'number');
                                    const sibMin = toNum(sib.candles[0].time, false);
                                    const sibMax = toNum(sib.candles[sib.candles.length - 1].time, sibIsIntra ? false : true);
                                    if (!Number.isFinite(targetNum) || targetNum < sibMin || targetNum > sibMax) {
                                        if (typeof sib.chart.clearCrosshairPosition === 'function') sib.chart.clearCrosshairPosition();
                                        syncTileCrosshair(sib, null, sib.chart);
                                        return;
                                    }
                                    let best = null;
                                    for (let j = sib.candles.length - 1; j >= 0; j--) {
                                        if (toNum(sib.candles[j].time) <= targetNum) { best = sib.candles[j]; break; }
                                    }
                                    if (best && typeof sib.chart.setCrosshairPosition === 'function') {
                                        sib.chart.setCrosshairPosition(best.close, best.time, targetSeries);
                                        syncTileCrosshair(sib, best.time, sib.chart);
                                    } else {
                                        if (typeof sib.chart.clearCrosshairPosition === 'function') sib.chart.clearCrosshairPosition();
                                        syncTileCrosshair(sib, null, sib.chart);
                                    }
                                } else {
                                    if (typeof sib.chart.clearCrosshairPosition === 'function') sib.chart.clearCrosshairPosition();
                                    syncTileCrosshair(sib, null, sib.chart);
                                }
                            } catch (e) {}
                        });
                    } finally {
                        state._broadcastingXhair = false;
                    }
                }
            });
        }

        const tileEl = document.querySelector(`.cs-mc-tile[data-mc-slot="${slotIdx}"]`);
        if (tileEl) {
            const gearBtn = tileEl.querySelector('[data-mc-tile-ind]');
            if (gearBtn) {
                const isCustom = !!(state.tickers[slotIdx] && state.tickers[slotIdx].indOverride);
                gearBtn.classList.toggle('is-custom', isCustom);
                gearBtn.textContent = `⚙ ${countActiveIndicators(ind)}`;
            }
            // [v152 U-03] Live Recent-Signal Badge (last 3 bars) on tile header
            const metaEl = tileEl.querySelector('.cs-mc-tile-meta');
            if (metaEl) {
                let badgeEl = metaEl.querySelector('.cs-mc-sig-badge');
                try {
                    const slotTf = normalizeTf(state.tickers[slotIdx] && state.tickers[slotIdx].tf, state.timeframe);
                    const indMask = ALL_IND_KEYS.filter(k => !!ind[k]).join(',');
                    const lastC = candles[candles.length - 1];
                    const sigKey = `${inst.code}|${slotTf}|${candles.length}|${lastC ? lastC.close : 0}|${indMask}`;
                    const sigRes = (inst._sigCacheKey === sigKey && inst._sigCacheRes)
                        ? inst._sigCacheRes
                        : (inst._sigCacheKey = sigKey, inst._sigCacheRes = computeTileSignalsAndBacktest(candles, ind, slotTf));
                    const minIdx = Math.max(0, candles.length - 4);
                    const recent = (sigRes && Array.isArray(sigRes.signals))
                        ? sigRes.signals.filter(s => s.idx >= minIdx).sort((a, b) => b.idx - a.idx)
                        : [];
                    inst._recentSig = recent[0] || null;
                    if (recent.length > 0) {
                        const latest = recent[0];
                        const ago = Math.max(0, (candles.length - 1) - latest.idx);
                        const agoTxt = ago === 0 ? '현재봉' : `${ago}봉전`;
                        if (!badgeEl) {
                            badgeEl = document.createElement('button');
                            badgeEl.type = 'button';
                            badgeEl.className = 'cs-mc-sig-badge';
                            badgeEl.addEventListener('click', (ev) => {
                                ev.stopPropagation();
                                state.analyzedSlot = slotIdx;
                renderTileAnalysisPanel(slotIdx);
                            });
                            metaEl.appendChild(badgeEl);
                        }
                        badgeEl.className = `cs-mc-sig-badge ${latest.type === 'Buy' ? 'is-buy' : 'is-sell'}`;
                        badgeEl.textContent = `${latest.type === 'Buy' ? '🟢 매수' : '🔴 매도'} · ${agoTxt}`;
                        badgeEl.title = `${latest.source || '신호'}: ${latest.reason || ''} (클릭 시 타점 분석 열기)`;
                    } else if (badgeEl) {
                        badgeEl.remove();
                    }
                } catch (e) {
                    if (badgeEl) badgeEl.remove();
                }
            }
        }
        refreshMcSignalRadar();
    }

    // [v241 UP241-03] Live Multi-Tile Recent-Signal Radar Strip (0ms O(N) reuse of inst._recentSig)
    function refreshMcSignalRadar() {
        const bar = document.getElementById('cs-mc-sig-radar');
        if (!bar) return;
        const hits = [];
        for (let i = 0; i < state.layout; i++) {
            const inst = state.instances[i];
            if (!inst || !inst._recentSig || !Array.isArray(inst.candles) || !inst.candles.length) continue;
            const sig = inst._recentSig;
            const ago = Math.max(0, (inst.candles.length - 1) - Number(sig.idx || 0));
            if (ago > 3) continue;
            const tk = state.tickers[i] || {};
            hits.push({
                slotIdx: i,
                name: tk.name || inst.code || `#${i + 1}`,
                tf: normalizeTf(tk.tf, state.timeframe),
                type: sig.type === 'Buy' ? 'Buy' : 'Sell',
                ago,
                reason: sig.reason || sig.source || ''
            });
        }
        if (!hits.length) {
            bar.style.display = 'none';
            bar.innerHTML = '';
            return;
        }
        hits.sort((a, b) => a.ago - b.ago || a.slotIdx - b.slotIdx);
        bar.style.display = 'flex';
        bar.innerHTML = `<span class="cs-mc-radar-title">🎯 최근 3봉 시그널 레이더 (${hits.length})</span>` + hits.map(h => {
            const isBuy = h.type === 'Buy';
            const agoTxt = h.ago === 0 ? '현재봉' : `${h.ago}봉전`;
            return `<button type="button" class="cs-mc-mini-btn cs-mc-radar-chip ${isBuy ? 'is-buy' : 'is-sell'}" data-mc-radar-slot="${h.slotIdx}" title="${esc(h.reason)} (클릭 시 타점 분석 열기)">${isBuy ? '🟢' : '🔴'} ${esc(h.name)} · ${esc(TF_LABEL_MAP[h.tf] || h.tf)} · ${agoTxt}</button>`;
        }).join('');
        bar.querySelectorAll('[data-mc-radar-slot]').forEach(btn => {
            btn.addEventListener('click', () => {
                const sIdx = Number(btn.getAttribute('data-mc-radar-slot'));
                if (!Number.isFinite(sIdx)) return;
                state.analyzedSlot = sIdx;
                renderTileAnalysisPanel(sIdx);
                const tile = document.querySelector(`.cs-mc-tile[data-mc-slot="${sIdx}"]`);
                if (tile) tile.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        });
    }

    function applyIndicatorsToAllTiles() {
        for (let i = 0; i < state.layout; i++) {
            applyTileIndicators(i);
        }
        refreshMcSignalRadar();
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
    function formatBarTime(t) {
        if (typeof t === 'number') {
            // [v150 P1-05] Deterministic KST formatting matching main Chart Scanner
            const d = new Date((t > 1e12 ? t : t * 1000) + 9 * 3600 * 1000);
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

        if (ind.ictSignals || ind.ictZones) {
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
        if (ind.chandelier) {
            activeNames.push('샹들리에');
            calcChandelier(candles, 22, 3.0).signals.forEach(s => allSignals.push(s));
        }
        if (ind.nwKernel) {
            activeNames.push('NW 커널');
            calcCausalNwKernel(candles, 8, 8, 2.5).signals.forEach(s => allSignals.push(s));
        }
        if (ind.zscore) {
            activeNames.push('Z-Score');
            calcRollingZScoreBands(candles, 20).signals.forEach(s => allSignals.push(s));
        }
        if (ind.mdiv) {
            activeNames.push('다이버전스');
            calcDivergenceSignals(candles).forEach(s => allSignals.push(s));
        }
        if (ind.macd) {
            activeNames.push('MACD');
            calcMacd(candles).signals.forEach(s => allSignals.push(s));
        }
        if (ind.stoch) {
            activeNames.push('스토캐스틱');
            calcStochastic(candles, 14, 3, 3).signals.forEach(s => allSignals.push(s));
        }
        if (ind.squeeze) {
            activeNames.push('스퀴즈');
            calcSqueezeMomentum(candles, 20).signals.forEach(s => allSignals.push(s));
        }
        if (ind.v3StAi && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.computeSplitSuperTrendAI === 'function') {
            activeNames.push('AI 슈퍼트렌드');
            const pts = window.ChartQuantLabV3.computeSplitSuperTrendAI(candles) || [];
            const timeToIdx = new Map(candles.map((c, idx) => [String(c.time), idx]));
            for (let k = 1; k < pts.length; k++) {
                if (pts[k].dir !== pts[k - 1].dir) {
                    const ci = timeToIdx.get(String(pts[k].time));
                    if (ci != null) {
                        allSignals.push({
                            idx: ci, time: pts[k].time,
                            type: pts[k].dir === 1 ? 'Buy' : 'Sell',
                            source: 'AI 슈퍼트렌드',
                            reason: pts[k].dir === 1 ? 'K-Means AI 슈퍼트렌드 상승 전환' : 'K-Means AI 슈퍼트렌드 하락 전환',
                            price: candles[ci].close
                        });
                    }
                }
            }
        }
        if (ind.v3Ssl && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.computeSplitSSLHybrid === 'function') {
            activeNames.push('SSL 하이브리드');
            const ssl = window.ChartQuantLabV3.computeSplitSSLHybrid(candles);
            const mid = (ssl && ssl.mid) || [];
            const timeToIdx = new Map(candles.map((c, idx) => [String(c.time), idx]));
            for (let k = 1; k < mid.length; k++) {
                const ci = timeToIdx.get(String(mid[k].time));
                const pi = timeToIdx.get(String(mid[k - 1].time));
                if (ci != null && pi != null && mid[k].value > 0 && mid[k - 1].value > 0) {
                    if (candles[pi].close <= mid[k - 1].value && candles[ci].close > mid[k].value) {
                        allSignals.push({ idx: ci, time: candles[ci].time, type: 'Buy', source: 'SSL 하이브리드', reason: 'SSL 베이스라인 상향 돌파', price: candles[ci].close });
                    } else if (candles[pi].close >= mid[k - 1].value && candles[ci].close < mid[k].value) {
                        allSignals.push({ idx: ci, time: candles[ci].time, type: 'Sell', source: 'SSL 하이브리드', reason: 'SSL 베이스라인 하향 이탈', price: candles[ci].close });
                    }
                }
            }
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
        if (ind.kama) {
            activeNames.push('KAMA');
            const km = calcKamaSeries(candles, 10, 2, 30);
            const kmMap = new Map(km.map(p => [String(p.time), p]));
            for (let i = 12; i < n; i++) {
                const k0 = kmMap.get(String(candles[i].time)), k1 = kmMap.get(String(candles[i - 1].time));
                if (k0 && k1 && k0.er >= 0.3) {
                    if (candles[i - 1].close <= k1.value && candles[i].close > k0.value) {
                        allSignals.push({ idx: i, time: candles[i].time, type: 'Buy', source: 'KAMA', reason: `KAMA 돌파 (ER ${k0.er.toFixed(2)})`, price: candles[i].close });
                    } else if (candles[i - 1].close >= k1.value && candles[i].close < k0.value) {
                        allSignals.push({ idx: i, time: candles[i].time, type: 'Sell', source: 'KAMA', reason: `KAMA 이탈 (ER ${k0.er.toFixed(2)})`, price: candles[i].close });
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
            calcCausalIctSignals(candles).forEach(s => allSignals.push(s));
        }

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

        const f5 = enriched.filter(s => s.fwd5 != null);
        const f10 = enriched.filter(s => s.fwd10 != null);
        const f20 = enriched.filter(s => s.fwd20 != null);
        const avg = (arr, key) => arr.length ? arr.reduce((acc, x) => acc + x[key], 0) / arr.length : null;
        const win5 = f5.length ? (f5.filter(x => x.fwd5 > 0).length / f5.length) * 100 : null;

        const chrono = enriched.slice().reverse();
        const feePct = 0.25;
        let equity = 100, peak = 100, maxDd = 0;
        let inPos = false, entryPx = 0, entryIdx = -1;
        let wins = 0, losses = 0, grossWin = 0, grossLoss = 0;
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
            backtest: { totalTrades, winRate: btWinRate, cumRet: btCumRet, pf: btPf, mdd: maxDd }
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
                        <tr><th>발생 봉 (${esc(tfLbl)})</th><th>지표 엔진</th><th>신호</th><th>진입가</th><th>근거</th><th>+5봉</th><th>+10봉</th><th>+20봉</th><th style="text-align:center;">리플레이</th></tr>
                    </thead>
                    <tbody>
                        ${rows.length ? rows.map(r => `
                            <tr>
                                <td style="font-family:monospace;">${esc(r.timeLabel)}</td>
                                <td><span class="cs-mc-an-src">${esc(r.source)}</span></td>
                                <td><span class="cs-mc-an-sig ${r.type === 'Buy' ? 'buy' : 'sell'}">${r.type === 'Buy' ? '▲ 매수' : '▼ 매도'}</span></td>
                                <td style="font-family:monospace;">${esc(formatPx(r.price, isUs, inst.code))}</td>
                                <td>${esc(r.reason)}</td>
                                <td>${fmtPct(r.fwd5)}</td>
                                <td>${fmtPct(r.fwd10)}</td>
                                <td>${fmtPct(r.fwd20)}</td>
                                <td style="text-align:center;"><button type="button" class="cs-mc-mini-btn" data-mc-an-replay="${esc(String(r.time != null ? r.time : ''))}" title="이 시그널 직전봉으로 0% 미래참조 바 리플레이 시작">▶</button></td>
                            </tr>
                        `).join('') : '<tr><td colspan="9" style="text-align:center; padding:16px; color:#94a3b8;">활성화된 지표 기준 최근 포착된 타점이 없습니다. 상단 [📊 지표]에서 슈퍼트렌드·ICT·볼린저 등을 켜보세요.</td></tr>'}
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
            expandTileToMainScanner(slotIdx);
        });
        // [v179 U-02] One-click jump from Multi-Chart tile signal row into 0%-lookahead Bar Replay
        panel.querySelectorAll('[data-mc-an-replay]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const rt = btn.getAttribute('data-mc-an-replay');
                expandTileToMainScanner(slotIdx);
                if (!rt) return;
                let tries = 0;
                const tryStart = () => {
                    tries += 1;
                    if (window.ChartScanner && typeof window.ChartScanner.startBarReplayAtTime === 'function') {
                        const st = window.ChartScanner.getState && window.ChartScanner.getState();
                        if (st && st.currentStock && String(st.currentStock.code || '').toUpperCase() === String(inst.code || '').toUpperCase() && Array.isArray(st.currentCandles) && st.currentCandles.length >= 15) {
                            window.ChartScanner.startBarReplayAtTime(rt);
                            return;
                        }
                    }
                    if (tries < 20) setTimeout(tryStart, 250);
                };
                setTimeout(tryStart, 350);
            });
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
    function getSavedDrawingsForCode(code) {
        try {
            const rawCode = String(code || '').trim();
            const uCode = rawCode.toUpperCase();
            if (!uCode) return [];
            if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.getForStock === 'function') {
                const v = window.DajavataDrawingsVault.getForStock(rawCode) || window.DajavataDrawingsVault.getForStock(uCode);
                if (Array.isArray(v) && v.length) return v;
            }
            const rawDr = JSON.parse(localStorage.getItem('dajavata_user_drawings_v1') || '{}') || {};
            const itemsMap = (rawDr && rawDr.items && typeof rawDr.items === 'object') ? rawDr.items : {};
            const list = itemsMap[uCode] || itemsMap[rawCode] || rawDr[uCode] || rawDr[rawCode] || [];
            return Array.isArray(list) ? list : [];
        } catch (e) {
            return [];
        }
    }

    function formatPx(px, isUs, code) {
        if (!(px > 0)) return '-';
        if (typeof window.dajavataFormatAssetPrice === 'function') {
            return window.dajavataFormatAssetPrice(px, { code, isUs: !!isUs, isCryptoKrw: String(code || '').toUpperCase().startsWith('KRW-') });
        }
        if (isUs) return px < 1 ? `$${px.toFixed(4)}` : `$${px.toFixed(2)}`;
        const isKrCrypto = String(code || '').toUpperCase().startsWith('KRW-') || (px < 100);
        if (isKrCrypto && px < 1000) {
            if (px < 0.1) return `${px.toFixed(5)}원`;
            if (px < 10) return `${px.toFixed(4)}원`;
            return `${px.toFixed(2)}원`;
        }
        return `${new Intl.NumberFormat('ko-KR').format(Math.round(px))}원`;
    }

    // [v161 P1-07] KST (+9h) intraday axis & crosshair formatter matching tile header readout
    function fmtKstEpoch(time, shortTick) {
        if (typeof time === 'number' && Number.isFinite(time)) {
            const kst = new Date(time * 1000 + 9 * 3600 * 1000);
            const mo = String(kst.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(kst.getUTCDate()).padStart(2, '0');
            const hh = String(kst.getUTCHours()).padStart(2, '0');
            const mi = String(kst.getUTCMinutes()).padStart(2, '0');
            return shortTick ? `${mo}/${dd} ${hh}:${mi}` : `${kst.getUTCFullYear()}-${mo}-${dd} ${hh}:${mi}`;
        }
        if (time && typeof time === 'object' && time.year) {
            return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
        }
        return String(time || '');
    }

    function getThemeChartOpts(tileTf) {
        const isLight = document.body && document.body.classList.contains('light-theme');
        const isOled = !isLight && document.body && document.body.classList.contains('oled-black-theme');
        const intra = isIntradayTf(tileTf);
        return {
            layout: {
                background: { type: 'solid', color: isLight ? '#ffffff' : (isOled ? '#000000' : '#0b101b') },
                textColor: isLight ? '#334155' : '#94a3b8',
                fontSize: 10
            },
            grid: {
                vertLines: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(148,163,184,0.08)' },
                horzLines: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(148,163,184,0.08)' }
            },
            localization: intra ? { timeFormatter: (t) => fmtKstEpoch(t, false) } : undefined,
            rightPriceScale: { borderColor: isLight ? '#cbd5e1' : 'rgba(148,163,184,0.18)' },
            timeScale: {
                borderColor: isLight ? '#cbd5e1' : 'rgba(148,163,184,0.18)',
                timeVisible: intra,
                secondsVisible: false,
                ...(intra ? { tickMarkFormatter: (t) => fmtKstEpoch(t, true) } : {})
            },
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
                const tile = box.closest('.cs-mc-tile');
                if (tile && tile.classList.contains('is-maximized')) return;
                box.style.height = `${h}px`;
            });
        }
        if (state.resizeRaf) cancelAnimationFrame(state.resizeRaf);
        state.resizeRaf = requestAnimationFrame(() => {
            state.resizeRaf = 0;
            state.instances.forEach((inst, idx) => {
                if (inst && inst.chart && inst.box && inst.box.clientWidth > 60) {
                    const tile = inst.box.closest('.cs-mc-tile');
                    const isMax = !!(tile && tile.classList.contains('is-maximized'));
                    const effH = isMax ? Math.max(520, Math.min(820, window.innerHeight - 205)) : state.tileHeight;
                    try { inst.chart.applyOptions({ width: inst.box.clientWidth, height: effH }); } catch (e) {}
                    if (inst.overlayData) scheduleTileOverlayDraw(idx);
                }
            });
        });
        updateHeightPresetHighlights();
        if (persist) savePrefs();
    }

    // [v224 P1-06] Unified mouse & keyboard maximize helper syncing DOM box height and chart height (0 X-axis clipping)
    function applyMcMaximizeSlot(grid, slotIdx) {
        if (!grid) return;
        const tiles = Array.from(grid.querySelectorAll('.cs-mc-tile'));
        if (!tiles.length) return;
        const maxH = Math.max(520, Math.min(820, window.innerHeight - 205));
        if (slotIdx == null || slotIdx < 0) {
            grid.classList.remove('has-maximized');
            tiles.forEach(t => {
                t.classList.remove('is-maximized');
                const bx = t.querySelector('.cs-mc-chart-box');
                if (bx) bx.style.height = `${state.tileHeight}px`;
            });
            grid.querySelectorAll('[data-mc-max]').forEach(b => { b.textContent = '⛶'; b.classList.remove('is-active'); });
        } else {
            const wrapped = ((slotIdx % tiles.length) + tiles.length) % tiles.length;
            grid.classList.add('has-maximized');
            tiles.forEach((t, idx) => {
                const on = idx === wrapped;
                t.classList.toggle('is-maximized', on);
                const bx = t.querySelector('.cs-mc-chart-box');
                if (bx) bx.style.height = `${on ? maxH : state.tileHeight}px`;
                const mb = t.querySelector('[data-mc-max]');
                if (mb) {
                    mb.textContent = on ? '◱' : '⛶';
                    mb.classList.toggle('is-active', on);
                }
            });
        }
        setTimeout(() => {
            Object.keys(state.instances).forEach(k => {
                const inst = state.instances[k];
                if (inst && inst.chart && inst.box && inst.box.clientWidth > 80) {
                    const tileEl = inst.box.closest('.cs-mc-tile');
                    const isMax = !!(tileEl && tileEl.classList.contains('is-maximized'));
                    const h = isMax ? maxH : state.tileHeight;
                    try { inst.chart.applyOptions({ width: inst.box.clientWidth, height: h }); } catch (err) {}
                    if (inst.overlayData) scheduleTileOverlayDraw(Number(k));
                }
            });
            window.dispatchEvent(new Event('resize'));
        }, 45);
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
            (st.cryptoUniverse || []).forEach(s => add(s.code, s.name));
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
                next.ictZones = !!cs.showICTZones;
                next.ictSignals = !!cs.showICTSignals;
                next.rsi = !!cs.showWilderRSI;
                next.vrvp = !!cs.showVrvp;
                next.refLines = !!cs.showMyPositionOverlay;
            }
            if (window.ChartQuantLab && typeof window.ChartQuantLab.getState === 'function') {
                const ql = window.ChartQuantLab.getState();
                next.vcp = !!ql.showVcp;
                next.avwap = !!ql.showAvwap;
                next.nwKernel = !!ql.showNw;
                next.alphaTrend = !!ql.showAtrend;
                next.chandelier = !!ql.showAtrend && !!ql.atShowChand;
                next.hma = !!ql.showAtrend && !!ql.atShowHull;
                next.mdiv = !!ql.showMdiv;
                if (typeof ql.showAutoFib === 'boolean') next.autofib = !!ql.showAutoFib;
                if (typeof ql.showVolSr === 'boolean') next.vsr = !!ql.showVolSr;
                if (typeof ql.showTop5 === 'boolean') { next.supertrend = !!ql.showTop5; next.squeeze = !!ql.showTop5; }
                if (typeof ql.showClassic === 'boolean') { next.bb = !!ql.showClassic; next.ichimoku = !!ql.showClassic; next.stoch = !!ql.showClassic; }
            }
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function') {
                const v2 = new Set(window.ChartQuantLabV2.getActiveKeys() || []);
                next.kalman = v2.has('kalman');
                next.gaussian = v2.has('gaussian');
                next.kama = v2.has('kama');
                next.donchian = v2.has('turtle');
                next.zscore = v2.has('zscore');
                next.td9 = v2.has('tdseq');
            }
            if (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getActiveKeys === 'function') {
                const v3 = new Set(window.ChartQuantLabV3.getActiveKeys() || []);
                next.v3StAi = v3.has('st_ai');
                next.v3Ssl = v3.has('ssl_hybrid');
            }
            if (window.ChartFormulaVault && typeof window.ChartFormulaVault.getActiveFormulas === 'function') {
                const actives = window.ChartFormulaVault.getActiveFormulas().filter(f => !window.ChartFormulaVault.isHidden(f.id));
                if (actives.length > 0) next.customFormulas = true;
            }
        } catch (e) {}
        return next;
    }

    let _activePopCleanup = null;
    function cleanupActivePopovers() {
        if (typeof _activePopCleanup === 'function') {
            try { _activePopCleanup(); } catch (e) {}
            _activePopCleanup = null;
        }
        document.querySelectorAll('.cs-mc-ind-pop, .cs-mc-swap-pop, .cs-mc-cmp-pop').forEach(el => el.remove());
    }

    function openIndicatorPopover(anchorEl, slotIdx) {
        const prev = document.querySelector('.cs-mc-ind-pop');
        const sameTarget = prev && prev.getAttribute('data-ind-slot') === String(slotIdx == null ? 'global' : slotIdx);
        cleanupActivePopovers();
        if (sameTarget) return;
        const isGlobal = slotIdx == null;
        const currentInd = isGlobal ? { ...state.indicators } : getTileIndicators(slotIdx);
        const host = isGlobal ? document.getElementById('cs-multichart-overlay') : anchorEl.closest('.cs-mc-tile');
        if (!host) return;

        const pop = document.createElement('div');
        pop.className = `cs-mc-ind-pop${isGlobal ? ' is-global' : ' is-tile'}`;
        pop.setAttribute('data-ind-slot', isGlobal ? 'global' : String(slotIdx));
        const tileTitle = !isGlobal && state.tickers[slotIdx]
            ? `타일 #${slotIdx + 1} (${esc(state.tickers[slotIdx].name)}) 개별 지표 (${ALL_IND_KEYS.length}종)`
            : `전체 ${state.layout}분할 차트 공통 지표 (${ALL_IND_KEYS.length}종)`;

        pop.innerHTML = `
            <div class="cs-mc-ind-pop-head">
                <span>${isGlobal ? '📊' : '⚙'} ${tileTitle}</span>
                <button type="button" class="cs-mc-mini-btn" data-mc-ind-close>✕</button>
            </div>
            <div class="cs-mc-ind-search-wrap">
                <input type="text" class="cs-mc-ind-search" placeholder="🔍 지표 빠르게 찾기 (예: 피보나치, 일목, MACD, 커스텀)..." autocomplete="off">
            </div>
            <div class="cs-mc-ind-pop-body">
                ${INDICATOR_GROUPS.map(g => `
                    <div class="cs-mc-ind-sec">
                        <div class="cs-mc-ind-sec-title">${g.title}</div>
                        <div class="cs-mc-ind-grid">
                            ${g.items.map(it => `
                                <label class="cs-mc-ind-chk" data-ind-label="${esc(it.l.toLowerCase())}">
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
        let docTimer = null;
        const closePop = () => {
            if (docTimer) { clearTimeout(docTimer); docTimer = null; }
            pop.remove();
            document.removeEventListener('click', onDocClick, true);
            if (_activePopCleanup === closePop) _activePopCleanup = null;
        };
        const onDocClick = (e) => {
            if (!pop.contains(e.target) && !anchorEl.contains(e.target)) closePop();
        };
        _activePopCleanup = closePop;
        docTimer = setTimeout(() => { docTimer = null; document.addEventListener('click', onDocClick, true); }, 10);

        const closeBtn = pop.querySelector('[data-mc-ind-close]');
        if (closeBtn) closeBtn.addEventListener('click', closePop);

        const searchInp = pop.querySelector('.cs-mc-ind-search');
        if (searchInp) {
            searchInp.addEventListener('input', () => {
                const q = String(searchInp.value || '').trim().toLowerCase();
                pop.querySelectorAll('.cs-mc-ind-sec').forEach(sec => {
                    let vis = 0;
                    sec.querySelectorAll('.cs-mc-ind-chk').forEach(lbl => {
                        const txt = lbl.getAttribute('data-ind-label') || '';
                        const match = !q || txt.includes(q);
                        lbl.style.display = match ? 'flex' : 'none';
                        if (match) vis++;
                    });
                    sec.style.display = vis > 0 ? 'block' : 'none';
                });
            });
        }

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
            if (t && /^krw-[a-z0-9]{1,12}$/i.test(t) && !hits.some(x => x.code.toLowerCase() === t)) {
                hits.unshift({ code: t.toUpperCase(), name: `${t.toUpperCase()} (업비트 코인 직접 조회)` });
            } else if (t && /^[a-z][a-z0-9.\-]{0,6}$/i.test(t) && !hits.some(x => x.code.toLowerCase() === t)) {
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

        const openList = () => { renderMatches(inp.value); listEl.style.display = 'flex'; };
        const closeList = () => { listEl.style.display = 'none'; };

        inp.addEventListener('focus', openList);
        inp.addEventListener('input', openList);
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { closeList(); inp.blur(); }
            if (e.key === 'Enter') {
                const firstBtn = listEl.querySelector('[data-bulk-code]');
                if (firstBtn) { e.preventDefault(); firstBtn.click(); }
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
            closeList();
            applyBulkStockToAllTiles(btn.getAttribute('data-bulk-code'), btn.getAttribute('data-bulk-name'));
        });

        const onOutside = (e) => {
            if (!wrap.isConnected) { document.removeEventListener('click', onOutside, true); return; }
            if (!wrap.contains(e.target)) closeList();
        };
        document.addEventListener('click', onOutside, true);
    }

    function openSwapPopover(tileEl, slotIdx) {
        cleanupActivePopovers();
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
            if (t && /^krw-[a-z0-9]{1,12}$/i.test(t) && !hits.some(x => x.code.toLowerCase() === t)) {
                hits.unshift({ code: t.toUpperCase(), name: `${t.toUpperCase()} (업비트 코인 직접 조회)` });
            } else if (t && /^[a-z][a-z0-9.\-]{0,6}$/i.test(t) && !hits.some(x => x.code.toLowerCase() === t)) {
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
                closeSwapPop();
                applyBulkStockToAllTiles(allBtn.getAttribute('data-all-code'), allBtn.getAttribute('data-all-name'));
                return;
            }
            const mtfBtn = e.target.closest('.cs-mc-swap-mtf-btn');
            if (mtfBtn) {
                const picked = { code: mtfBtn.getAttribute('data-mtf-code'), name: mtfBtn.getAttribute('data-mtf-name') };
                state.source = 'mtf';
                state.tickers = buildMtfTickers(picked, state.layout);
                savePrefs();
                closeSwapPop();
                renderGrid();
                return;
            }
            const btn = e.target.closest('.cs-mc-swap-item');
            if (!btn) return;
            if (state.syncSymbol) {
                closeSwapPop();
                applyBulkStockToAllTiles(btn.getAttribute('data-code'), btn.getAttribute('data-name'));
                return;
            }
            const prevTile = state.tickers[slotIdx] || {};
            state.tickers[slotIdx] = {
                code: btn.getAttribute('data-code'),
                name: btn.getAttribute('data-name'),
                tf: normalizeTf(prevTile.tf, state.timeframe),
                indOverride: prevTile.indOverride || null
            };
            state.source = 'custom';
            savePrefs();
            closeSwapPop();
            refreshSingleTile(tileEl, slotIdx);
        });
        let swapDocTimer = null;
        function closeSwapPop() {
            if (swapDocTimer) { clearTimeout(swapDocTimer); swapDocTimer = null; }
            if (pop.parentNode) pop.remove();
            document.removeEventListener('click', onDocClick, true);
            if (_activePopCleanup === closeSwapPop) _activePopCleanup = null;
        }
        const onDocClick = (e) => {
            if (!pop.contains(e.target) && !e.target.closest('[data-mc-swap]')) {
                closeSwapPop();
            }
        };
        _activePopCleanup = closeSwapPop;
        swapDocTimer = setTimeout(() => { swapDocTimer = null; document.addEventListener('click', onDocClick, true); }, 10);
    }

    // [v161] Per-Tile & Bulk Compare Overlay Popover + Causal Normalized Overlay Engine for 4/6-Split MultiChart
    const MC_COMPARE_PRESETS = [
        { code: 'KOSPI', name: 'KOSPI' },
        { code: 'KOSDAQ', name: 'KOSDAQ' },
        { code: 'NASDAQ', name: 'NASDAQ' },
        { code: 'SP500', name: 'S&P500' },
        { code: 'SOX', name: 'SOX' },
        { code: '005930', name: '삼성전자' },
        { code: '000660', name: 'SK하이닉스' },
        { code: 'NVDA', name: 'NVDA' },
    ];

    function clearTileCompareSeries(slotIdx) {
        const inst = state.instances[slotIdx];
        if (inst) {
            // [v163 CMP-01] Immediately invalidate any in-flight compare request for this tile
            inst._cmpReqToken = 0;
            if (inst.compareSeries && inst.chart) {
                try { inst.chart.removeSeries(inst.compareSeries); } catch (e) {}
                inst.compareSeries = null;
            }
        }
        const tileEl = document.querySelector(`.cs-mc-tile[data-mc-slot="${slotIdx}"]`);
        if (tileEl) {
            const cmpBadge = tileEl.querySelector('.cs-mc-cmp-badge');
            if (cmpBadge) cmpBadge.remove();
            const cmpBtn = tileEl.querySelector('[data-mc-cmp]');
            if (cmpBtn) {
                cmpBtn.classList.remove('is-active');
                cmpBtn.textContent = '⚔️ 비교';
                cmpBtn.title = '이 분할 차트에 비교 오버레이 적용';
            }
        }
    }

    async function applyTileCompareOverlay(slotIdx) {
        const inst = state.instances[slotIdx];
        const item = state.tickers[slotIdx];
        clearTileCompareSeries(slotIdx);
        const cmp = item && item.compare;
        if (cmp && cmp.code && item && item.code && String(cmp.code).toUpperCase() === String(item.code).toUpperCase()) {
            item.compare = null;
            return;
        }
        if (!cmp || !cmp.code) return;

        const tileEl = document.querySelector(`.cs-mc-tile[data-mc-slot="${slotIdx}"]`);
        const cmpBtn = tileEl && tileEl.querySelector('[data-mc-cmp]');
        if (cmpBtn) {
            cmpBtn.classList.add('is-active');
            cmpBtn.textContent = `⚔️ ${String(cmp.name || cmp.code).slice(0, 6)}`;
            cmpBtn.title = `비교 중: ${cmp.name} (${cmp.code}) · 클릭하여 변경/해제`;
        }
        if (!inst || !inst.chart || !Array.isArray(inst.candles) || inst.candles.length < 5) return;

        const reqToken = Date.now() + Math.random();
        inst._cmpReqToken = reqToken;
        try {
            const cmpCandles = await fetchTileCandles(cmp.code, inst.tileTf, inst.abort ? inst.abort.signal : undefined);
            const curItem = state.tickers[slotIdx];
            if (!state.open || state.instances[slotIdx] !== inst || inst._cmpReqToken !== reqToken || !curItem || !curItem.compare || curItem.compare.code !== cmp.code) return;
            if (!Array.isArray(cmpCandles) || cmpCandles.length < 5) return;

            // [v234 B02 + UP-01] 멀티차트 타일 비교 오버레이도 공용 DajavataCausalClock(시장별·주기별 확정 시각) 기반 인과 매칭 통일
            const cc = window.DajavataCausalClock;
            const toNumKey = (t) => {
                if (cc && typeof cc.toEpochSec === 'function') return cc.toEpochSec(t);
                if (typeof t === 'number') return t > 1e11 ? Math.floor(t / 1000) : t;
                if (t && typeof t === 'object' && t.year) return Math.floor(Date.UTC(t.year, t.month - 1, t.day) / 1000);
                return Date.parse(`${String(t).slice(0, 10)}T00:00:00Z`) / 1000;
            };
            const detectMkt = (codeStr) => {
                if (cc && typeof cc.detectMarketKind === 'function') return cc.detectMarketKind(codeStr);
                const sym = String(codeStr || '').trim().toUpperCase();
                if (sym.startsWith('KRW-')) return 'CRYPTO';
                if (/^[0-9][0-9A-Z]{5}$/.test(sym)) return 'KR';
                return 'US';
            };
            // [v243 Z01] Map normalized tileTf (dayCandle/weekCandle/monthCandle/yearCandle) to canonical DajavataCausalClock TF
            const _rawTfMc = String(inst.tileTf || 'dayCandle').trim();
            const tfNorm = ({ dayCandle: '1D', weekCandle: '1W', monthCandle: '1M', yearCandle: '1Y' }[_rawTfMc]) || _rawTfMc;
            const isDailyLike = (tfNorm === '1D' || tfNorm === '1W' || tfNorm === '1M' || tfNorm === '1Y');
            const baseMkt = detectMkt(curItem.code);
            const cmpMkt = detectMkt(cmp.code);
            const useCrossSettle = isDailyLike && baseMkt !== cmpMkt && cc && typeof cc.getMarketBarSettleTs === 'function';
            const crossTolSec = useCrossSettle ? cc.getCrossDailyTolSec(tfNorm) : Infinity;

            const base = inst.candles;
            const cSorted = cmpCandles.map(c => ({
                tk: useCrossSettle ? cc.getMarketBarSettleTs(c.time, cmpMkt, tfNorm) : toNumKey(c.time),
                close: Number(c.close)
            })).filter(x => Number.isFinite(x.tk) && x.tk > 0 && x.close > 0).sort((a, b) => a.tk - b.tk);
            if (cSorted.length < 5) return;

            let ci = 0;
            const matched = [];
            for (let i = 0; i < base.length; i++) {
                const bt = useCrossSettle ? cc.getMarketBarSettleTs(base[i].time, baseMkt, tfNorm) : toNumKey(base[i].time);
                if (!Number.isFinite(bt) || bt <= 0) continue;
                while (ci + 1 < cSorted.length && cSorted[ci + 1].tk <= bt) ci++;
                if (cSorted[ci].tk <= bt && (bt - cSorted[ci].tk) <= crossTolSec) {
                    matched.push({ time: base[i].time, baseClose: base[i].close, cmpClose: cSorted[ci].close });
                }
            }
            if (matched.length < 4) return;
            const b0 = matched[0].baseClose;
            const c0 = matched[0].cmpClose;
            if (!(b0 > 0) || !(c0 > 0)) return;

            const normPts = matched.map(m => ({ time: m.time, value: (m.cmpClose / c0) * b0 }));
            const LWC = window.LightweightCharts;
            const ser = inst.chart.addLineSeries({
                color: '#f59e0b',
                lineWidth: 1.8,
                lineStyle: LWC ? LWC.LineStyle.Dashed : 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: `vs ${String(cmp.name || cmp.code).slice(0, 8)}`
            });
            ser.setData(normPts);
            inst.compareSeries = ser;

            const lastM = matched[matched.length - 1];
            const bRet = ((lastM.baseClose / b0) - 1) * 100;
            const cRet = ((lastM.cmpClose / c0) - 1) * 100;
            const alpha = bRet - cRet;
            const metaEl = tileEl && tileEl.querySelector('.cs-mc-tile-meta');
            if (metaEl) {
                let bEl = metaEl.querySelector('.cs-mc-cmp-badge');
                if (!bEl) {
                    bEl = document.createElement('span');
                    bEl.className = 'cs-mc-cmp-badge';
                    metaEl.appendChild(bEl);
                }
                bEl.textContent = `⚔️ vs ${String(cmp.name || cmp.code).slice(0, 8)} (${alpha >= 0 ? '+' : ''}${alpha.toFixed(1)}%p)`;
                bEl.title = `기간수익률: ${item.name} ${bRet >= 0 ? '+' : ''}${bRet.toFixed(1)}% vs ${cmp.name} ${cRet >= 0 ? '+' : ''}${cRet.toFixed(1)}% (RS Alpha ${alpha >= 0 ? '+' : ''}${alpha.toFixed(1)}%p)`;
            }
        } catch (e) {}
    }

    function openComparePopover(tileEl, slotIdx) {
        const prev = document.querySelector('.cs-mc-cmp-pop');
        const same = prev && prev.getAttribute('data-cmp-slot') === String(slotIdx);
        cleanupActivePopovers();
        if (same) return;

        const curCmp = state.tickers[slotIdx] && state.tickers[slotIdx].compare;
        const pop = document.createElement('div');
        pop.className = 'cs-mc-cmp-pop';
        pop.setAttribute('data-cmp-slot', String(slotIdx));
        pop.innerHTML = `
            <div class="cs-mc-ind-pop-head">
                <span>⚔️ 타일 #${slotIdx + 1} 비교 오버레이</span>
                <button type="button" class="cs-mc-mini-btn" data-mc-cmp-close>✕</button>
            </div>
            <div class="cs-mc-cmp-presets">
                ${MC_COMPARE_PRESETS.map(p => `<button type="button" class="cs-mc-mini-btn${curCmp && curCmp.code === p.code ? ' active' : ''}" data-cmp-pick="${esc(p.code)}" data-cmp-name="${esc(p.name)}">${esc(p.name)}</button>`).join('')}
            </div>
            <input type="text" class="cs-mc-swap-inp" placeholder="비교 종목 검색 (예: 삼성전자, NVDA, KOSPI)..." autocomplete="off">
            <div class="cs-mc-swap-list"></div>
            <div class="cs-mc-cmp-foot">
                ${curCmp ? `<button type="button" class="cs-mc-mini-btn" data-cmp-clear="one">✕ 이 타일 비교 해제</button>` : ''}
                <button type="button" class="cs-mc-mini-btn" data-cmp-clear="all">전체 비교 해제</button>
            </div>
        `;
        tileEl.appendChild(pop);

        const inp = pop.querySelector('.cs-mc-swap-inp');
        const listEl = pop.querySelector('.cs-mc-swap-list');
        const renderSearch = (q) => {
            const term = String(q || '').trim().toLowerCase();
            const pool = getSearchPool();
            let hits = term
                ? pool.filter(x => x.name.toLowerCase().includes(term) || x.code.toLowerCase().includes(term)).slice(0, 12)
                : [...MC_COMPARE_PRESETS.slice(0, 4), ...PRESET_KR_TOP6.slice(0, 2), ...PRESET_US_TOP6.slice(0, 2)];
            if (term && !hits.length && /^[a-z0-9.\-^]{1,12}$/i.test(term)) {
                hits = [{ code: term.toUpperCase(), name: term.toUpperCase() }];
            }
            listEl.innerHTML = hits.map(x => `
                <div class="cs-mc-swap-row">
                    <button type="button" class="cs-mc-swap-item" data-cmp-pick="${esc(x.code)}" data-cmp-name="${esc(x.name)}">
                        <span>${esc(x.name)}</span>
                        <span style="color:#64748b; font-family:monospace;">${esc(x.code)}</span>
                    </button>
                    <button type="button" class="cs-mc-swap-all-btn" data-cmp-all="${esc(x.code)}" data-cmp-name="${esc(x.name)}" title="현재 ${state.layout}분할 모든 타일에 일괄 비교 적용">전체</button>
                </div>
            `).join('') || '<div style="padding:8px; font-size:11px; color:#94a3b8;">일치하는 종목이 없습니다</div>';
        };
        renderSearch('');
        if (inp) {
            inp.addEventListener('input', () => renderSearch(inp.value));
            inp.focus();
        }

        let cmpDocTimer = null;
        const closeCmpPop = () => {
            if (cmpDocTimer) { clearTimeout(cmpDocTimer); cmpDocTimer = null; }
            if (pop.parentNode) pop.remove();
            document.removeEventListener('click', onDocClick, true);
            if (_activePopCleanup === closeCmpPop) _activePopCleanup = null;
        };
        const onDocClick = (e) => {
            if (!pop.contains(e.target) && !e.target.closest('[data-mc-cmp]')) closeCmpPop();
        };
        _activePopCleanup = closeCmpPop;
        cmpDocTimer = setTimeout(() => { cmpDocTimer = null; document.addEventListener('click', onDocClick, true); }, 10);

        pop.addEventListener('click', (e) => {
            if (e.target.closest('[data-mc-cmp-close]')) { closeCmpPop(); return; }
            const clr = e.target.closest('[data-cmp-clear]');
            if (clr) {
                const mode = clr.getAttribute('data-cmp-clear');
                if (mode === 'all') {
                    for (let i = 0; i < state.tickers.length; i++) {
                        if (state.tickers[i]) state.tickers[i].compare = null;
                        clearTileCompareSeries(i);
                    }
                } else {
                    if (state.tickers[slotIdx]) state.tickers[slotIdx].compare = null;
                    clearTileCompareSeries(slotIdx);
                }
                savePrefs();
                closeCmpPop();
                return;
            }
            const allBtn = e.target.closest('[data-cmp-all]');
            if (allBtn) {
                const cmpObj = { code: allBtn.getAttribute('data-cmp-all'), name: allBtn.getAttribute('data-cmp-name') };
                for (let i = 0; i < state.layout; i++) {
                    if (state.tickers[i]) {
                        state.tickers[i].compare = { ...cmpObj };
                        applyTileCompareOverlay(i);
                    }
                }
                savePrefs();
                closeCmpPop();
                return;
            }
            const pickBtn = e.target.closest('[data-cmp-pick]');
            if (pickBtn) {
                const cmpObj = { code: pickBtn.getAttribute('data-cmp-pick'), name: pickBtn.getAttribute('data-cmp-name') };
                if (state.tickers[slotIdx]) state.tickers[slotIdx].compare = cmpObj;
                savePrefs();
                closeCmpPop();
                applyTileCompareOverlay(slotIdx);
            }
        });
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
        const subStack = tileEl.querySelector('.cs-mc-sub-stack');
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
            code: item.code,
            slotIdx, tileEl,
            chart: null, cSeries: null, extraSeries: [], priceLines: [],
            subCharts: [], subStack, ovCanvas: null, overlayData: null, ovRaf: 0,
            ro: null, abort, box, tileTf, candles: null, tileSeq
        };
        state.instances[slotIdx] = rec;

        try {
            const candles = await fetchTileCandles(item.code, tileTf, abort.signal);
            if (mySeq !== state.renderSeq || !state.open || !box.isConnected || state.instances[slotIdx] !== rec) return;
            rec.candles = candles;
            if (statusEl) statusEl.style.display = 'none';

            const isUs = isUsTicker(item.code);
            const isCr = String(item.code || '').toUpperCase().startsWith('KRW-');
            const last = candles[candles.length - 1];
            const prev = candles.length >= 2 ? candles[candles.length - 2] : last;
            let chgPct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
            // [v176 D-22] Align initial KRW-* tile change % with daily (signed_change_rate) basis used by Upbit WS
            if (isCr) {
                try {
                    const csSt = window.ChartScanner && typeof window.ChartScanner.getState === 'function' ? window.ChartScanner.getState() : null;
                    const crHit = csSt && Array.isArray(csSt.cryptoUniverse)
                        ? csSt.cryptoUniverse.find(x => x && String(x.code || '').toUpperCase() === String(item.code || '').toUpperCase())
                        : null;
                    if (crHit && Number.isFinite(Number(crHit.dailyChangeRate))) {
                        chgPct = Number(crHit.dailyChangeRate);
                    }
                } catch (e) {}
            }
            const rsiArr = calcWilderRsiArray(candles, 14);
            const rsi = rsiArr[rsiArr.length - 1];
            const ma20 = calcSmaSeries(candles, 20);
            const ma60 = calcSmaSeries(candles, 60);
            const lastMa20 = ma20.length ? ma20[ma20.length - 1].value : null;
            const lastMa60 = ma60.length ? ma60[ma60.length - 1].value : null;

            if (priceEl) priceEl.textContent = formatPx(last.close, isUs, item.code);
            if (chgEl) {
                chgEl.textContent = `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`;
                chgEl.className = `cs-mc-tile-chg ${chgPct > 0.01 ? 'pos' : (chgPct < -0.01 ? 'neg' : 'flat')}`;
                chgEl.title = isCr ? '전일대비 등락 (UTC 00:00 / KST 09:00 기준)' : '직전 봉 대비 등락';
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
                    <span>MA20 <strong style="color:#f59e0b;">${lastMa20 ? formatPx(lastMa20, isUs, item.code) : '-'}</strong> · RSI(14) <strong style="color:#38bdf8;">${rsi != null ? rsi.toFixed(1) : '-'}</strong></span>
                    <span class="cs-mc-pill ${trendCls}">${trendTxt}</span>
                `;
            }

            const chart = window.LightweightCharts.createChart(box, {
                width: Math.max(220, box.clientWidth || 360),
                height: state.tileHeight,
                ...getThemeChartOpts(tileTf)
            });
            rec.chart = chart;

            const uxColors = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                ? window.DajavataWorkspaceUX.getCandleColors()
                : { up: '#ef4444', down: '#3b82f6', upBorder: '#ef4444', downBorder: '#3b82f6' };
            const mcType = state.chartType || 'candle';
            const isHollowMc = mcType === 'hollow';
            const isLineLikeMc = (mcType === 'line' || mcType === 'area' || mcType === 'baseline');
            const mcPf = isUs
                ? (last.close < 1 ? { type: 'price', precision: 4, minMove: 0.0001 } : { type: 'price', precision: 2, minMove: 0.01 })
                : ((String(item.code || '').toUpperCase().startsWith('KRW-') && last.close > 0 && last.close < 1000)
                    ? (last.close < 0.1 ? { type: 'price', precision: 5, minMove: 0.00001 } : (last.close < 10 ? { type: 'price', precision: 4, minMove: 0.0001 } : { type: 'price', precision: 2, minMove: 0.01 }))
                    : { type: 'price', precision: 0, minMove: 1 });
            const cSeries = chart.addCandlestickSeries({
                visible: !isLineLikeMc,
                upColor: isHollowMc ? 'rgba(0,0,0,0)' : uxColors.up,
                downColor: isHollowMc ? 'rgba(0,0,0,0)' : uxColors.down,
                borderVisible: true,
                borderUpColor: uxColors.upBorder || uxColors.up, borderDownColor: uxColors.downBorder || uxColors.down,
                wickUpColor: uxColors.up, wickDownColor: uxColors.down,
                priceFormat: mcPf
            });
            let plotBars = candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close }));
            if (mcType === 'heikin' && plotBars.length) {
                const ha = [];
                let pO = null, pC = null;
                for (let hi = 0; hi < plotBars.length; hi++) {
                    const b = plotBars[hi];
                    const hC = (b.open + b.high + b.low + b.close) / 4;
                    const hO = (pO == null) ? (b.open + b.close) / 2 : (pO + pC) / 2;
                    ha.push({ time: b.time, open: hO, high: Math.max(b.high, hO, hC), low: Math.min(b.low, hO, hC), close: hC });
                    pO = hO; pC = hC;
                }
                // [v176 D-13] Store previous completed HA bar so live WS ticks smoothly update Heikin-Ashi candle
                rec._lastHaBar = ha.length >= 2 ? ha[ha.length - 2] : null;
                plotBars = ha;
            }
            cSeries.setData(plotBars);
            rec.cSeries = cSeries;
            if (isLineLikeMc && plotBars.length) {
                const lData = plotBars.map(b => ({ time: b.time, value: b.close }));
                const mcTopFill = uxColors.mode === 'global' ? 'rgba(16,185,129,0.22)' : 'rgba(239,68,68,0.22)';
                const mcBotFill = uxColors.mode === 'global' ? 'rgba(239,68,68,0.22)' : 'rgba(59,130,246,0.22)';
                let altS = null;
                if (mcType === 'line') {
                    altS = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceFormat: mcPf });
                } else if (mcType === 'area') {
                    altS = chart.addAreaSeries({ lineColor: '#38bdf8', topColor: 'rgba(56,189,248,0.3)', bottomColor: 'rgba(56,189,248,0.02)', lineWidth: 2, priceFormat: mcPf });
                } else {
                    const basePx = lData[Math.max(0, lData.length - 60)].value;
                    altS = chart.addBaselineSeries({
                        baseValue: { type: 'price', price: basePx },
                        topLineColor: uxColors.up,
                        topFillColor1: mcTopFill,
                        topFillColor2: 'rgba(0,0,0,0)',
                        bottomLineColor: uxColors.down,
                        bottomFillColor1: 'rgba(0,0,0,0)',
                        bottomFillColor2: mcBotFill,
                        lineWidth: 2,
                        priceFormat: mcPf
                    });
                }
                if (altS) { altS.setData(lData); rec.altSeries = altS; }
            }
            if (item && item.compare && item.compare.code) {
                applyTileCompareOverlay(slotIdx);
            }

            const ovCv = document.createElement('canvas');
            ovCv.className = 'cs-mc-ov-canvas';
            box.appendChild(ovCv);
            rec.ovCanvas = ovCv;

            applyTileIndicators(slotIdx);
            chart.timeScale().fitContent();
            if (rec.overlayData) setTimeout(() => scheduleTileOverlayDraw(slotIdx), 40);

            if (typeof ResizeObserver !== 'undefined') {
                const ro = new ResizeObserver(() => {
                    if (rec.chart && box.clientWidth > 80) {
                        const effH = getEffectiveTileHeight(box);
                        try { rec.chart.applyOptions({ width: box.clientWidth, height: effH }); } catch (e) {}
                        if (rec.overlayData) scheduleTileOverlayDraw(slotIdx);
                    }
                });
                ro.observe(box);
                rec.ro = ro;
            }

            if (state.analyzedSlot === slotIdx) {
                renderTileAnalysisPanel(slotIdx);
            }
            // [v176 D-14] Re-sync shared Upbit WS after single-tile swap or mount (no-op when code set unchanged)
            if (mySeq === state.renderSeq && state.open) {
                syncMultiChartUpbitWs();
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
            indOverride: it.indOverride || null,
            compare: (it.compare && it.compare.code) ? { code: String(it.compare.code).toUpperCase(), name: String(it.compare.name || it.compare.code) } : null
        }));
        const activeTickers = state.tickers.slice(0, state.layout);
        const uniformTf = getUniformActiveTf();
        const globalIndCnt = countActiveIndicators(state.indicators);

        const srcLabels = [
            { k: 'mtf', l: '📐 현재종목 MTF' },
            { k: 'watchlist', l: '⭐ 관심종목' },
            { k: 'themes', l: '🔥 주도테마' },
            { k: 'kr6', l: '🇰🇷 국장 TOP6' },
            { k: 'us6', l: '🇺🇸 빅테크 TOP6' },
            { k: 'crypto6', l: '🪙 코인 TOP6' }
        ];

        ov.style.setProperty('--cs-mc-tile-h', `${state.tileHeight}px`);
        ov.innerHTML = `
            <div class="cs-mc-topbar">
                <div class="cs-mc-title-group">
                    <span class="cs-mc-title">📺 멀티차트 워치보드</span>
                    <span class="cs-mc-badge">${state.layout}분할 LIVE</span>
                    <span class="cs-mc-badge" id="cs-mc-mtf-consensus" style="display:${state.source === 'mtf' ? 'inline-flex' : 'none'}; background:rgba(16,185,129,0.14); border-color:rgba(16,185,129,0.35); color:#6ee7b7;" title="현재종목 다중 타임프레임(MTF) MA20·RSI 추세 합의 (추가 API 호출 0건)">MTF 합의 집계 중...</span>
                    <div class="cs-mc-seg" role="group" aria-label="분할 레이아웃">
                        <button type="button" class="cs-mc-btn${state.layout === 3 ? ' active' : ''}" data-mc-layout="3" title="상단 대형 1 + 하단 2 (3분할)">1+2</button>
                        <button type="button" class="cs-mc-btn${state.layout === 4 ? ' active' : ''}" data-mc-layout="4">2×2</button>
                        <button type="button" class="cs-mc-btn${state.layout === 5 ? ' active' : ''}" data-mc-layout="5" title="상단 2 + 하단 3 (5분할)">2+3</button>
                        <button type="button" class="cs-mc-btn${state.layout === 6 ? ' active' : ''}" data-mc-layout="6">3×2</button>
                    </div>
                    <div class="cs-mc-bulk-wrap" id="cs-mc-bulk-stock-wrap">
                        <input type="text" id="cs-mc-bulk-stock-inp" class="cs-mc-bulk-inp" placeholder="🔍 전체 차트 종목 일괄 입력 (예: 삼성전자, NVDA)..." autocomplete="off" aria-label="전체 멀티차트에 한 종목 일괄 적용">
                        <div class="cs-mc-bulk-list" id="cs-mc-bulk-stock-list" style="display:none;"></div>
                    </div>
                    <button type="button" class="cs-mc-ind-btn" id="cs-mc-btn-ind" title="분할 차트 전체에 보조지표 일괄 적용 (${ALL_IND_KEYS.length}종)">📊 지표 (${globalIndCnt})</button>
                    <select id="cs-mc-chart-type-sel" class="cwp-type-select" aria-label="멀티차트 캔들 유형 선택" title="모든 분할 차트의 캔들·차트 유형을 일괄 전환합니다">
                        <option value="candle"${(state.chartType || 'candle') === 'candle' ? ' selected' : ''}>📊 표준 캔들</option>
                        <option value="hollow"${state.chartType === 'hollow' ? ' selected' : ''}>🕯️ 속빈 캔들</option>
                        <option value="heikin"${state.chartType === 'heikin' ? ' selected' : ''}>📈 하이킨아시</option>
                        <option value="line"${state.chartType === 'line' ? ' selected' : ''}>〰️ 라인 차트</option>
                        <option value="area"${state.chartType === 'area' ? ' selected' : ''}>🏔️ 영역 차트</option>
                        <option value="baseline"${state.chartType === 'baseline' ? ' selected' : ''}>⚖️ 베이스라인</option>
                    </select>
                    ${(() => { const syncOn = !!(state.syncCrosshair || state.syncRange); return `<button type="button" class="cs-mc-ind-btn${syncOn ? ' active' : ''}" id="cs-mc-btn-sync" aria-pressed="${syncOn ? 'true' : 'false'}" title="모든 분할 차트의 시간축 줌·스크롤 및 십자선 시점을 실시간 동기화합니다">🔗 동기화</button>`; })()}
                    <select id="cs-mc-bench-broadcast" class="cwp-type-select" aria-label="전 타일 벤치마크 일괄 비교" title="현재 모든 분할 차트에 벤치마크 지수 비교선을 한 번에 적용하거나 해제합니다">
                        <option value="">⚔️ 전 타일 비교</option>
                        <option value="^KS11|KOSPI">⚔️ 전 타일 KOSPI</option>
                        <option value="^IXIC|NASDAQ">⚔️ 전 타일 NASDAQ</option>
                        <option value="KRW-BTC|BTC">⚔️ 전 타일 BTC</option>
                        <option value="__CLEAR__">✕ 전 타일 비교 해제</option>
                    </select>
                    <div class="cs-mc-sync-bar" id="cs-mc-sync-bar" role="group" aria-label="멀티차트 5종 세부 동기화">
                        <label class="cs-mc-sync-chk" title="타일 간 마우스 십자선 시점 동기화"><input type="checkbox" data-mc-sync="syncCrosshair"${state.syncCrosshair ? ' checked' : ''}>십자선</label>
                        <label class="cs-mc-sync-chk" title="타일 간 시간축 줌·스크롤 범위 동기화"><input type="checkbox" data-mc-sync="syncRange"${state.syncRange ? ' checked' : ''}>시간범위</label>
                        <label class="cs-mc-sync-chk" title="한 타일의 시간봉 변경 시 전체 타일 동시 변경"><input type="checkbox" data-mc-sync="syncTf"${state.syncTf ? ' checked' : ''}>시간봉</label>
                        <label class="cs-mc-sync-chk" title="한 타일의 종목 교체 시 전체 타일 동일 종목(MTF) 적용"><input type="checkbox" data-mc-sync="syncSymbol"${state.syncSymbol ? ' checked' : ''}>종목</label>
                        <label class="cs-mc-sync-chk" title="동일 종목 타일 간 수평 작도선 동기화 표시"><input type="checkbox" data-mc-sync="syncDrawings"${state.syncDrawings ? ' checked' : ''}>그림</label>
                    </div>
                    <button type="button" class="cs-mc-ind-btn" id="cs-mc-btn-sig-sort" title="최근 3봉 내 매수/매도 신호가 발생한 종목을 좌상단으로 자동 우선 정렬합니다">🔥 신호 우선정렬</button>
                    <button type="button" class="cs-mc-ind-btn${state.chgSortOn ? ' active' : ''}" id="cs-mc-btn-chg-sort" title="차트 재생성·추가 요청 없이 최신 등락률 순으로 타일을 즉시 정렬하고 1위 종목에 🥇 배지를 표시합니다">🏆 등락순 정렬</button>
                    <button type="button" class="cs-mc-ind-btn" id="cs-mc-btn-board-png" title="현재 4·6분할 워치보드 전체를 1장의 고해상도 PNG 브리핑 이미지로 저장합니다">📸 보드 PNG</button>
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
            <div class="cs-mc-sig-radar" id="cs-mc-sig-radar" style="display:none;"></div>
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
                                <button type="button" class="cs-mc-mini-btn${isCustomInd ? ' is-custom' : ''}" data-mc-tile-ind="${idx}" title="이 타일만의 보조지표 개별 설정 (${ALL_IND_KEYS.length}종)">⚙ ${countActiveIndicators(tileInd)}</button>
                                <button type="button" class="cs-mc-mini-btn cs-mc-cmp-btn${it.compare ? ' is-active' : ''}" data-mc-cmp="${idx}" title="${it.compare ? `비교 중: ${esc(it.compare.name)} · 클릭하여 변경/해제` : '이 분할 차트에 비교 오버레이 적용'}">⚔️ ${it.compare ? esc(String(it.compare.name || it.compare.code).slice(0, 6)) : '비교'}</button>
                                <button type="button" class="cs-mc-mini-btn cs-mc-an-btn" data-mc-analyze="${idx}" title="이 타일의 주기·지표 기준 타점 신호 및 0% 미래참조 백테스트 보기">🎯 분석</button>
                                <button type="button" class="cs-mc-mini-btn" data-mc-swap="${idx}" title="이 타일의 종목 변경">⇄ 교체</button>
                                <button type="button" class="cs-mc-mini-btn" data-mc-max="${idx}" title="이 타일만 전체 화면 폭으로 집중 최대화/복원 (ESC 복원)">⛶</button>
                                <button type="button" class="cs-mc-mini-btn" data-mc-expand="${idx}" title="단일 AI 차트 스캐너에서 33대 지표로 확대 분석">🔍 확대 ↗</button>
                            </div>
                        </div>
                        <div class="cs-mc-tile-meta"><span>MA20 · RSI(14) 계산 중...</span><span class="cs-mc-pill neutral">로딩</span></div>
                        <div class="cs-mc-chart-box" style="height:${state.tileHeight}px;">
                            <div class="cs-mc-status"><span>${esc(TF_LABEL_MAP[tf] || tf)} 실시간 캔들 불러오는 중...</span></div>
                        </div>
                        <div class="cs-mc-sub-stack" style="display:none;"></div>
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
            const rawL = Number(b.getAttribute('data-mc-layout'));
            const nextLayout = [3, 4, 5, 6].includes(rawL) ? rawL : 4;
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
        const mcTypeSel = ov.querySelector('#cs-mc-chart-type-sel');
        if (mcTypeSel) {
            mcTypeSel.addEventListener('change', () => {
                state.chartType = mcTypeSel.value || 'candle';
                savePrefs();
                renderGrid();
            });
        }
        const benchBc = ov.querySelector('#cs-mc-bench-broadcast');
        if (benchBc) {
            benchBc.addEventListener('change', () => {
                const val = String(benchBc.value || '');
                if (!val) return;
                if (val === '__CLEAR__') {
                    for (let i = 0; i < state.layout; i++) {
                        if (state.tickers[i]) {
                            state.tickers[i].compare = null;
                            applyTileCompareOverlay(i);
                        }
                    }
                    mcToast('✕ 전 타일 벤치마크 비교를 해제했습니다.');
                } else {
                    const [cCode, cName] = val.split('|');
                    for (let i = 0; i < state.layout; i++) {
                        if (state.tickers[i] && String(state.tickers[i].code || '').toUpperCase() !== cCode.toUpperCase()) {
                            state.tickers[i].compare = { code: cCode, name: cName || cCode };
                            applyTileCompareOverlay(i);
                        }
                    }
                    mcToast(`⚔️ 전 타일에 ${cName || cCode} 비교선을 적용했습니다.`);
                }
                savePrefs();
                benchBc.value = '';
            });
        }
        // [v232 UP-4] Drag-and-drop tile headers to reorder slots cleanly
        let dragSrcSlot = -1;
        ov.querySelectorAll('.cs-mc-tile-head').forEach(head => {
            const tile = head.closest('.cs-mc-tile');
            const slotIdx = tile ? Number(tile.getAttribute('data-mc-slot')) : -1;
            if (!Number.isFinite(slotIdx) || slotIdx < 0) return;
            head.setAttribute('draggable', 'true');
            head.style.cursor = 'grab';
            head.addEventListener('dragstart', (ev) => {
                if (ev.target && ev.target.closest && ev.target.closest('button, select, input')) {
                    ev.preventDefault();
                    return;
                }
                dragSrcSlot = slotIdx;
                if (ev.dataTransfer) {
                    ev.dataTransfer.effectAllowed = 'move';
                    ev.dataTransfer.setData('text/plain', String(slotIdx));
                }
                tile.style.opacity = '0.62';
            });
            head.addEventListener('dragend', () => {
                dragSrcSlot = -1;
                ov.querySelectorAll('.cs-mc-tile').forEach(t => { t.style.opacity = ''; t.style.outline = ''; });
            });
            head.addEventListener('dragover', (ev) => {
                if (dragSrcSlot < 0 || dragSrcSlot === slotIdx) return;
                ev.preventDefault();
                tile.style.outline = '2px dashed #38bdf8';
            });
            head.addEventListener('dragleave', () => {
                tile.style.outline = '';
            });
            head.addEventListener('drop', (ev) => {
                ev.preventDefault();
                tile.style.outline = '';
                const fromIdx = dragSrcSlot;
                dragSrcSlot = -1;
                if (fromIdx < 0 || fromIdx === slotIdx || !state.tickers[fromIdx] || !state.tickers[slotIdx]) return;
                const tmp = state.tickers[fromIdx];
                state.tickers[fromIdx] = state.tickers[slotIdx];
                state.tickers[slotIdx] = tmp;
                savePrefs();
                renderGrid();
                mcToast(`⇄ 타일 #${fromIdx + 1} ↔ #${slotIdx + 1} 순서를 교체했습니다.`);
            });
        });
        // [v162 U-02] Cross-tile time & crosshair sync toggle
        const syncBtn = ov.querySelector('#cs-mc-btn-sync');
        if (syncBtn) {
            syncBtn.addEventListener('click', () => {
                const nextAll = !(state.syncCrosshair && state.syncRange);
                state.syncCrosshair = nextAll;
                state.syncRange = nextAll;
                syncBtn.classList.toggle('active', nextAll);
                syncBtn.setAttribute('aria-pressed', nextAll ? 'true' : 'false');
                ov.querySelectorAll('[data-mc-sync="syncCrosshair"], [data-mc-sync="syncRange"]').forEach(chk => { chk.checked = nextAll; });
                savePrefs();
                if (!nextAll) {
                    Object.values(state.instances).forEach(inst => {
                        try { if (inst && inst.chart && typeof inst.chart.clearCrosshairPosition === 'function') inst.chart.clearCrosshairPosition(); } catch (e) {}
                    });
                }
            });
        }
        ov.querySelectorAll('[data-mc-sync]').forEach(chk => {
            chk.addEventListener('change', () => {
                const key = chk.getAttribute('data-mc-sync');
                if (key && Object.prototype.hasOwnProperty.call(state, key)) {
                    state[key] = !!chk.checked;
                    savePrefs();
                    if (syncBtn) {
                        const on = !!(state.syncCrosshair || state.syncRange);
                        syncBtn.classList.toggle('active', on);
                        syncBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
                    }
                    if (key === 'syncDrawings') {
                        renderGrid();
                    }
                    if (key === 'syncCrosshair' && !state.syncCrosshair) {
                        Object.values(state.instances).forEach(inst => {
                            try { if (inst && inst.chart && typeof inst.chart.clearCrosshairPosition === 'function') inst.chart.clearCrosshairPosition(); } catch (e) {}
                        });
                    }
                }
            });
        });
        // [v240 UP-04] Zero-refetch CSS order Strength Leader Sort + 🥇 Leader Crown badge
        const chgSortBtn = ov.querySelector('#cs-mc-btn-chg-sort');
        if (chgSortBtn) {
            chgSortBtn.addEventListener('click', () => {
                state.chgSortOn = !state.chgSortOn;
                chgSortBtn.classList.toggle('active', !!state.chgSortOn);
                const tiles = Array.from(ov.querySelectorAll('.cs-mc-tile[data-mc-slot]'));
                tiles.forEach(el => {
                    const oldCrown = el.querySelector('.cs-mc-leader-crown');
                    if (oldCrown) oldCrown.remove();
                });
                if (!state.chgSortOn) {
                    tiles.forEach(el => { el.style.order = ''; });
                    mcToast('멀티차트 기본 순서로 복원했습니다.');
                    return;
                }
                const ranked = tiles.map(el => {
                    const slotIdx = Number(el.getAttribute('data-mc-slot'));
                    const inst = state.instances[slotIdx];
                    let pct = -Infinity;
                    if (inst && Array.isArray(inst.candles) && inst.candles.length >= 2) {
                        const c1 = Number(inst.candles[inst.candles.length - 1].close || 0);
                        const c0 = Number(inst.candles[inst.candles.length - 2].close || 0);
                        if (c0 > 0 && c1 > 0) pct = ((c1 - c0) / c0) * 100;
                    }
                    return { el, slotIdx, pct };
                }).sort((a, b) => b.pct - a.pct);
                ranked.forEach((item, rankIdx) => {
                    item.el.style.order = String(rankIdx);
                    if (rankIdx === 0 && Number.isFinite(item.pct)) {
                        const idWrap = item.el.querySelector('.cs-mc-tile-id');
                        if (idWrap) {
                            const badge = document.createElement('span');
                            badge.className = 'cs-mc-leader-crown';
                            badge.style.cssText = 'font-size:10.5px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(245,158,11,0.22);color:#f59e0b;margin-left:3px;';
                            badge.textContent = '🥇 주도';
                            idWrap.appendChild(badge);
                        }
                    }
                });
                mcToast('🏆 최신 등락률 순으로 멀티차트 타일을 즉시 정렬했습니다.');
            });
        }
        // [v150 U-04] Signal-Priority Sort (bubble tiles with recent 3-bar signals to top-left)
        const sigSortBtn = ov.querySelector('#cs-mc-btn-sig-sort');
        if (sigSortBtn) {
            sigSortBtn.addEventListener('click', () => {
                const activeCount = state.layout;
                const scored = state.tickers.slice(0, activeCount).map((t, idx) => {
                    const inst = state.instances[idx];
                    let score = 0;
                    if (inst && Array.isArray(inst.candles) && inst.candles.length >= 20) {
                        const res = computeTileSignalsAndBacktest(inst.candles, getTileIndicators(idx), normalizeTf(t.tf, state.timeframe));
                        const minRecentIdx = Math.max(0, inst.candles.length - 4);
                        const recentSigs = (res && Array.isArray(res.signals)) ? res.signals.filter(s => s.idx >= minRecentIdx) : [];
                        score = recentSigs.length * 10 + (recentSigs.some(s => s.type === 'Buy') ? 5 : 0);
                    }
                    return { t, idx, score };
                });
                const trackedOrigIdx = state.analyzedSlot;
                scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
                if (trackedOrigIdx != null) {
                    const nextIdx = scored.findIndex(x => x.idx === trackedOrigIdx);
                    state.analyzedSlot = nextIdx >= 0 ? nextIdx : null;
                }
                state.tickers = scored.map(x => x.t).concat(state.tickers.slice(activeCount));
                savePrefs();
                renderGrid();
            });
        }
        // [v150 U-04] Watchboard Full 4/6-Split Composite PNG Snapshot
        const boardPngBtn = ov.querySelector('#cs-mc-btn-board-png');
        if (boardPngBtn) {
            boardPngBtn.addEventListener('click', () => {
                try {
                    const cols = (state.layout === 6 || state.layout === 5) ? 3 : 2;
                    const rows = 2;
                    const cellW = 720, cellH = 420, pad = 20, hdrH = 62;
                    const W = cols * cellW + (cols + 1) * pad;
                    const H = hdrH + rows * cellH + (rows + 1) * pad;
                    const outCv = document.createElement('canvas');
                    outCv.width = W;
                    outCv.height = H;
                    const ctx = outCv.getContext('2d');
                    const isLight = !!(document.body && document.body.classList.contains('light-theme'));
                    ctx.fillStyle = isLight ? '#f8fafc' : '#090e1a';
                    ctx.fillRect(0, 0, W, H);
                    ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                    ctx.font = 'bold 22px Pretendard, system-ui, sans-serif';
                    ctx.fillText(`DAJAVATA ${state.layout}분할 멀티차트 워치보드 스냅샷`, pad, 38);
                    ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                    ctx.font = '13px ui-monospace, monospace';
                    ctx.textAlign = 'right';
                    ctx.fillText(new Date().toLocaleString('ko-KR'), W - pad, 38);
                    ctx.textAlign = 'left';

                    const tileEls = Array.from(ov.querySelectorAll('.cs-mc-tile')).slice(0, state.layout);
                    const uxCol = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                        ? window.DajavataWorkspaceUX.getCandleColors()
                        : { up: '#ef4444', down: '#3b82f6' };
                    tileEls.forEach((tileEl, idx) => {
                        let x, y, tw = cellW, th = cellH;
                        if (state.layout === 3) {
                            if (idx === 0) { x = pad; y = hdrH + pad; tw = cellW; th = cellH * 2 + pad; }
                            else { x = pad + cellW + pad; y = hdrH + pad + (idx - 1) * (cellH + pad); }
                        } else if (state.layout === 5) {
                            if (idx < 2) {
                                const topW = Math.floor((W - pad * 3) / 2);
                                x = pad + idx * (topW + pad); y = hdrH + pad; tw = topW; th = cellH;
                            } else {
                                x = pad + (idx - 2) * (cellW + pad); y = hdrH + pad + cellH + pad;
                            }
                        } else {
                            const r = Math.floor(idx / cols), c = idx % cols;
                            x = pad + c * (cellW + pad); y = hdrH + pad + r * (cellH + pad);
                        }
                        const isOledMc = !isLight && document.body.classList.contains('oled-black-theme');
                        ctx.fillStyle = isLight ? '#ffffff' : (isOledMc ? '#000000' : '#0f172a');
                        ctx.fillRect(x, y, tw, th);
                        ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148,163,184,0.28)';
                        ctx.lineWidth = 1.5;
                        ctx.strokeRect(x, y, tw, th);
                        const nm = (tileEl.querySelector('.cs-mc-tile-name') || {}).textContent || '';
                        const cd = (tileEl.querySelector('.cs-mc-tile-code') || {}).textContent || '';
                        const tf = (tileEl.querySelector('.cs-mc-tf-pill') || {}).textContent || '';
                        const px = (tileEl.querySelector('.cs-mc-tile-price') || {}).textContent || '';
                        const chg = (tileEl.querySelector('.cs-mc-tile-chg') || {}).textContent || '';
                        ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                        ctx.font = 'bold 16px Pretendard, sans-serif';
                        ctx.fillText(`${nm} (${cd}) · ${tf}`, x + 14, y + 26);
                        ctx.textAlign = 'right';
                        ctx.fillStyle = chg.startsWith('+') ? uxCol.up : (chg.startsWith('-') ? uxCol.down : (isLight ? '#475569' : '#cbd5e1'));
                        ctx.fillText(`${px} ${chg}`, x + tw - 14, y + 26);
                        ctx.textAlign = 'left';
                        const chartBox = tileEl.querySelector('.cs-mc-chart-box');
                        const subStack = tileEl.querySelector('.cs-mc-sub-stack');
                        const subVis = subStack && subStack.style.display !== 'none' && subStack.querySelectorAll('canvas').length > 0;
                        const totalAvailH = th - 48;
                        const mainDestH = subVis ? Math.round(totalAvailH * 0.72) : totalAvailH;
                        if (chartBox) {
                            const boxRect = chartBox.getBoundingClientRect();
                            const destW = tw - 16;
                            const sx = destW / Math.max(1, boxRect.width);
                            const sy = mainDestH / Math.max(1, boxRect.height);
                            chartBox.querySelectorAll('canvas').forEach(srcCv => {
                                if (srcCv.width > 0 && srcCv.height > 0) {
                                    const cr = srcCv.getBoundingClientRect();
                                    if (cr.width <= 0 || cr.height <= 0) return;
                                    const dx = x + 8 + (cr.left - boxRect.left) * sx;
                                    const dy = y + 40 + (cr.top - boxRect.top) * sy;
                                    const dw = cr.width * sx;
                                    const dh = cr.height * sy;
                                    try { ctx.drawImage(srcCv, dx, dy, dw, dh); } catch (e) {}
                                }
                            });
                        }
                        if (subVis && subStack) {
                            const subRect = subStack.getBoundingClientRect();
                            // [v178 B-30] Use actual tile width tw (handles 2+3 layout wide top-row tiles)
                            const destW = tw - 16;
                            const subDestH = totalAvailH - mainDestH - 4;
                            const sx = destW / Math.max(1, subRect.width);
                            const sy = subDestH / Math.max(1, subRect.height);
                            subStack.querySelectorAll('canvas').forEach(srcCv => {
                                if (srcCv.width > 0 && srcCv.height > 0) {
                                    const cr = srcCv.getBoundingClientRect();
                                    if (cr.width <= 0 || cr.height <= 0) return;
                                    const dx = x + 8 + (cr.left - subRect.left) * sx;
                                    const dy = y + 40 + mainDestH + 4 + (cr.top - subRect.top) * sy;
                                    const dw = cr.width * sx;
                                    const dh = cr.height * sy;
                                    try { ctx.drawImage(srcCv, dx, dy, dw, dh); } catch (e) {}
                                }
                            });
                        }
                    });
                    const link = document.createElement('a');
                    link.download = `dajavata_multichart_${state.layout}split_${new Date().toISOString().slice(0, 10)}.png`;
                    link.href = outCv.toDataURL('image/png');
                    link.click();
                } catch (err) {
                    console.warn('MultiChart PNG export failed:', err);
                }
            });
        }
        const closeBtn = ov.querySelector('#cs-mc-btn-close');
        if (closeBtn) closeBtn.addEventListener('click', close);

        bindBulkStockSearch(ov);

        const tiles = Array.from(ov.querySelectorAll('.cs-mc-tile'));
        tiles.forEach((tileEl, idx) => {
            const tfSel = tileEl.querySelector('[data-mc-tile-tf]');
            if (tfSel) {
                tfSel.addEventListener('change', () => {
                    const nextTf = normalizeTf(tfSel.value, state.timeframe);
                    if (state.syncTf) {
                        state.timeframe = nextTf;
                        state.tickers = state.tickers.map(t => ({ ...t, tf: nextTf }));
                        savePrefs();
                        renderGrid();
                    } else {
                        if (state.tickers[idx]) state.tickers[idx] = { ...state.tickers[idx], tf: nextTf };
                        savePrefs();
                        refreshSingleTile(tileEl, idx);
                    }
                });
            }
            const tileIndBtn = tileEl.querySelector('[data-mc-tile-ind]');
            if (tileIndBtn) {
                tileIndBtn.addEventListener('click', (e) => { e.stopPropagation(); openIndicatorPopover(tileIndBtn, idx); });
            }
            const cmpBtn = tileEl.querySelector('[data-mc-cmp]');
            if (cmpBtn) {
                cmpBtn.addEventListener('click', (e) => { e.stopPropagation(); openComparePopover(tileEl, idx); });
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
            const maxBtn = tileEl.querySelector('[data-mc-max]');
            if (maxBtn) {
                maxBtn.addEventListener('click', () => {
                    const grid = ov.querySelector('.cs-mc-grid');
                    if (!grid) return;
                    const wasMax = tileEl.classList.contains('is-maximized');
                    applyMcMaximizeSlot(grid, wasMax ? null : idx);
                });
            }
            const exBtn = tileEl.querySelector('[data-mc-expand]');
            if (exBtn) exBtn.addEventListener('click', () => expandTileToMainScanner(idx));
        });

        bindMultiChartResizer(ov);
        if (state.analyzedSlot != null) renderTileAnalysisPanel(state.analyzedSlot);

        let cursor = 0;
        const worker = async () => {
            while (cursor < activeTickers.length && mySeq === state.renderSeq && state.open) {
                const idx = cursor++;
                await mountTileChart(tiles[idx], activeTickers[idx], idx, mySeq);
            }
        };
        const concurrency = Math.min(4, activeTickers.length);
        const workers = [];
        for (let w = 0; w < concurrency; w++) workers.push(worker());
        Promise.all(workers).then(() => {
            if (mySeq === state.renderSeq && state.open) {
                syncMultiChartUpbitWs();
                updateMtfConsensusStrip();
            }
        });
    }

    // [v179 U-03] Compute inline MTF consensus badge purely from mounted tile candles/MA20/RSI (0 extra API calls)
    function updateMtfConsensusStrip() {
        const el = document.getElementById('cs-mc-mtf-consensus');
        if (!el) return;
        if (state.source !== 'mtf' || !state.open) {
            el.style.display = 'none';
            return;
        }
        const parts = [];
        let bull = 0, bear = 0, total = 0;
        const activeCount = Math.min(state.layout, state.instances.length);
        for (let i = 0; i < activeCount; i++) {
            const inst = state.instances[i];
            if (!inst || !Array.isArray(inst.candles) || inst.candles.length < 5) continue;
            const tfKey = inst.tileTf || (state.tickers[i] && state.tickers[i].tf) || state.timeframe;
            const tfLbl = TF_LABEL_MAP[tfKey] || tfKey;
            const closes = inst.candles.map(c => Number(c.close));
            const last = closes[closes.length - 1];
            const n = Math.min(20, closes.length);
            let sum = 0;
            for (let k = closes.length - n; k < closes.length; k++) sum += closes[k];
            const ma20 = sum / n;
            const dir = last > ma20 * 1.002 ? 'bull' : (last < ma20 * 0.998 ? 'bear' : 'neut');
            total += 1;
            if (dir === 'bull') bull += 1;
            else if (dir === 'bear') bear += 1;
            parts.push(`${tfLbl} ${dir === 'bull' ? '▲' : (dir === 'bear' ? '▼' : '▬')}`);
        }
        if (!total) { el.style.display = 'none'; return; }
        const verdict = bull > bear ? `${bull}/${total} 강세` : (bear > bull ? `${bear}/${total} 약세` : `혼조`);
        el.textContent = `MTF 합의: ${parts.join(' · ')} (${verdict})`;
        el.style.display = 'inline-flex';
    }

    // [v175 U-05 / v176 D-12·D-13·D-14·D-22 / v178 B-02] Single shared Upbit WebSocket updating all visible KRW-* Multi-Chart tiles
    const MC_KST_RESAMPLED_TFS = new Set(['2m', '45m', '90m', '2h', '8h', 'minute2', 'minute45', 'minute90']);
    function getMcTfSec(tf) {
        const s = String(tf || '').trim();
        const mMin = /^minute(\d+)$/i.exec(s);
        if (mMin) return parseInt(mMin[1], 10) * 60;
        if (/^(\d+)m$/i.test(s)) return parseInt(s, 10) * 60;
        if (/^(\d+)h$/i.test(s)) return parseInt(s, 10) * 3600;
        return 0;
    }
    function normalizeMcDayKey(t) {
        if (typeof t === 'string') return t.slice(0, 10);
        if (t && typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return '';
    }
    function formatMcDayLike(isoYmd, sampleTime) {
        if (sampleTime && typeof sampleTime === 'object' && sampleTime.year) {
            const p = String(isoYmd).split('-').map(Number);
            if (p.length === 3 && p[0]) return { year: p[0], month: p[1], day: p[2] };
        }
        return String(isoYmd).slice(0, 10);
    }
    function computeMcBarTime(tradeTsMs, tf) {
        const ms = Number.isFinite(tradeTsMs) && tradeTsMs > 0 ? tradeTsMs : Date.now();
        const secSpan = getMcTfSec(tf);
        if (secSpan > 0) {
            const tfKey = String(tf || '').trim();
            if (MC_KST_RESAMPLED_TFS.has(tfKey)) {
                const kstMs = ms + 9 * 3600000;
                const kstDayIndex = Math.floor(kstMs / 86400000);
                const kstMidnightUtcSec = kstDayIndex * 86400 - 9 * 3600;
                const kstSecOfDay = Math.floor(kstMs / 1000) - kstDayIndex * 86400;
                return kstMidnightUtcSec + Math.floor(kstSecOfDay / secSpan) * secSpan;
            }
            const sec = Math.floor(ms / 1000);
            return Math.floor(sec / secSpan) * secSpan;
        }
        return new Date(ms).toISOString().slice(0, 10);
    }

    let mcUpbitWs = null;
    let mcUpbitCodesKey = '';
    let mcUpbitBackoffMs = 0;
    let mcUpbitRetryTimer = null;
    function closeMultiChartUpbitWs() {
        mcUpbitCodesKey = '';
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.unsubscribe === 'function') {
            window.DajavataUpbitWsHub.unsubscribe('multichart');
        }
        if (mcUpbitRetryTimer) { clearTimeout(mcUpbitRetryTimer); mcUpbitRetryTimer = null; }
        if (mcUpbitWs) {
            try { mcUpbitWs.onclose = null; mcUpbitWs.onerror = null; mcUpbitWs.close(); } catch (e) {}
            mcUpbitWs = null;
        }
    }
    function scheduleMcUpbitRetry() {
        if (!state.open || document.hidden || mcUpbitRetryTimer) return;
        mcUpbitBackoffMs = mcUpbitBackoffMs ? Math.min(20000, Math.round(mcUpbitBackoffMs * 1.8)) : 2500;
        mcUpbitRetryTimer = setTimeout(() => {
            mcUpbitRetryTimer = null;
            syncMultiChartUpbitWs();
        }, mcUpbitBackoffMs);
    }
    function syncMultiChartUpbitWs() {
        if (!state.open || document.hidden || typeof WebSocket === 'undefined') {
            closeMultiChartUpbitWs();
            mcUpbitBackoffMs = 0;
            return;
        }
        const active = state.tickers.slice(0, state.layout);
        const codes = Array.from(new Set(
            active.map(t => String((t && t.code) || '').trim().toUpperCase()).filter(c => c.startsWith('KRW-'))
        ));
        if (!codes.length) {
            closeMultiChartUpbitWs();
            return;
        }
        const key = codes.join(',');
        // [v181 U-02] Route through shared DajavataUpbitWsHub (1 socket across SPA -> 0 HTTP 429)
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.subscribe === 'function') {
            if (mcUpbitCodesKey === key) return;
            mcUpbitCodesKey = key;
            window.DajavataUpbitWsHub.subscribe('multichart', codes, (tick) => {
                if (!state.open) return;
                const cd = tick.code;
                const px = tick.price;
                const chg = tick.chgPct;
                const tsMs = tick.tsMs;
                const tradeVol = tick.tradeVol;
                const seqId = tick.seqId;
                if (!cd.startsWith('KRW-') || !Number.isFinite(px) || px <= 0) return;
                const ov = document.getElementById('cs-multichart-overlay');
                if (!ov) return;
                state.instances.forEach((inst, idx) => {
                    if (!inst || !inst.candles || !inst.candles.length) return;
                    const tObj = state.tickers[idx];
                    if (!tObj || String(tObj.code || '').toUpperCase() !== cd) return;
                    const slotTf = normalizeTf(tObj.tf, state.timeframe);
                    let last = inst.candles[inst.candles.length - 1];
                    if (!last) return;
                    const bTime = computeMcBarTime(tsMs, slotTf, last.time);
                    let rolled = false;
                    if (bTime != null) {
                        const advanceMcHaPrev = (prevBar) => {
                            if (state.chartType === 'heikin' && prevBar) {
                                const pHa = inst._lastHaBar;
                                const hC = (Number(prevBar.open) + Number(prevBar.high) + Number(prevBar.low) + Number(prevBar.close)) / 4;
                                const hO = pHa ? (pHa.open + pHa.close) / 2 : (Number(prevBar.open) + Number(prevBar.close)) / 2;
                                inst._lastHaBar = { time: prevBar.time, open: hO, high: Math.max(Number(prevBar.high), hO, hC), low: Math.min(Number(prevBar.low), hO, hC), close: hC };
                            }
                        };
                        if (typeof bTime === 'number' && typeof last.time === 'number') {
                            if (bTime < last.time) return;
                            if (bTime > last.time) {
                                advanceMcHaPrev(last);
                                last = { time: bTime, open: px, high: px, low: px, close: px, volume: tradeVol };
                                inst.candles.push(last);
                                if (inst.candleByTime) inst.candleByTime.set(last.time && typeof last.time === 'object' && last.time.year ? normalizeMcDayKey(last.time) : String(last.time), last);
                                rolled = true;
                            }
                        } else if (typeof bTime !== 'number' && typeof last.time !== 'number') {
                            const curK = normalizeMcDayKey(last.time);
                            const newK = normalizeMcDayKey(bTime);
                            if (newK && curK && newK < curK) return;
                            // [v202 P1-9] Only roll over daily bars on dayCandle (never append fake daily bars onto 1W/1M/1Y tiles)
                            if (slotTf === 'dayCandle' && newK && curK && newK > curK) {
                                advanceMcHaPrev(last);
                                const nextDayTime = formatMcDayLike(bTime, last.time);
                                last = { time: nextDayTime, open: px, high: px, low: px, close: px, volume: tradeVol };
                                inst.candles.push(last);
                                if (inst.candleByTime) inst.candleByTime.set(last.time && typeof last.time === 'object' && last.time.year ? normalizeMcDayKey(last.time) : String(last.time), last);
                                rolled = true;
                            }
                        }
                    }
                    if (!rolled && tradeVol > 0 && (!seqId || inst._lastWsSeqId !== seqId)) {
                        last.volume = (Number(last.volume) || 0) + tradeVol;
                    }
                    if (seqId) inst._lastWsSeqId = seqId;
                    last.close = px;
                    if (px > last.high) last.high = px;
                    if (px < last.low) last.low = px;
                    if (inst.altSeries) {
                        try { inst.altSeries.update({ time: last.time, value: px }); } catch (e) {}
                    } else if (inst.cSeries && state.chartType === 'heikin') {
                        const pHa = inst._lastHaBar;
                        const hC = (last.open + last.high + last.low + last.close) / 4;
                        const hO = pHa ? (pHa.open + pHa.close) / 2 : (last.open + last.close) / 2;
                        const haLast = { time: last.time, open: hO, high: Math.max(last.high, hO, hC), low: Math.min(last.low, hO, hC), close: hC };
                        try { inst.cSeries.update(haLast); } catch (e) {}
                    } else if (inst.cSeries) {
                        try { inst.cSeries.update(last); } catch (e) {}
                    }
                    if (inst.volSeries && Number.isFinite(Number(last.volume))) {
                        try {
                            const ux = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                                ? window.DajavataWorkspaceUX.getCandleColors() : { mode: 'kr' };
                            const vCol = last.close >= last.open
                                ? (ux.mode === 'global' ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.32)')
                                : (ux.mode === 'global' ? 'rgba(239, 68, 68, 0.34)' : 'rgba(59, 130, 246, 0.32)');
                            inst.volSeries.update({ time: last.time, value: Number(last.volume) || 0, color: vCol });
                        } catch (e) {}
                    }
                    const tileEl = ov.querySelector(`.cs-mc-tile[data-mc-slot="${idx}"]`);
                    if (tileEl) {
                        const pxEl = tileEl.querySelector('.cs-mc-tile-price');
                        const chgEl = tileEl.querySelector('.cs-mc-tile-chg');
                        if (pxEl) pxEl.textContent = formatPx(px, false, cd);
                        if (chgEl && Number.isFinite(chg)) {
                            chgEl.textContent = `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`;
                            chgEl.className = `cs-mc-tile-chg ${chg > 0.01 ? 'pos' : (chg < -0.01 ? 'neg' : 'flat')}`;
                        }
                    }
                });
            });
            return;
        }
        if (mcUpbitWs && mcUpbitCodesKey === key) return;
        // [v180 D-19] In-place resubscribe on open socket (0 extra handshakes -> 0 Upbit 429)
        if (mcUpbitWs && mcUpbitWs.readyState === WebSocket.OPEN) {
            mcUpbitCodesKey = key;
            try {
                mcUpbitWs.send(JSON.stringify([
                    { ticket: 'dajavata-mc-live' },
                    { type: 'ticker', codes, isOnlyRealtime: false }
                ]));
                return;
            } catch (e) {}
        }
        closeMultiChartUpbitWs();
        mcUpbitCodesKey = key;
        window._dajavataUpbitWsLastConnectTs = Date.now();
        try {
            const sock = new WebSocket('wss://api.upbit.com/websocket/v1');
            sock.binaryType = 'arraybuffer';
            mcUpbitWs = sock;
            sock.onopen = () => {
                if (mcUpbitWs !== sock || !state.open) { try { sock.close(); } catch (e) {} return; }
                mcUpbitBackoffMs = 0;
                try {
                    sock.send(JSON.stringify([
                        { ticket: 'dajavata-mc-live' },
                        { type: 'ticker', codes, isOnlyRealtime: false }
                    ]));
                } catch (e) {}
            };
            sock.onmessage = (ev) => {
                if (mcUpbitWs !== sock || !state.open) return;
                try {
                    const txt = ev.data instanceof ArrayBuffer ? new TextDecoder('utf-8').decode(ev.data) : String(ev.data || '');
                    if (!txt) return;
                    const msg = JSON.parse(txt);
                    const cd = String(msg.code || '').toUpperCase();
                    const px = Number(msg.trade_price);
                    const chg = Number(msg.signed_change_rate) * 100;
                    const tsMs = Number(msg.trade_timestamp || msg.timestamp || Date.now());
                    // [v180 D-19] Do not double-count SNAPSHOT volume into existing REST candle
                    const tradeVol = String(msg.stream_type || '').toUpperCase() === 'SNAPSHOT' ? 0 : (Number(msg.trade_volume) || 0);
                    if (!cd.startsWith('KRW-') || !Number.isFinite(px) || px <= 0) return;
                    const ov = document.getElementById('cs-multichart-overlay');
                    if (!ov) return;
                    state.instances.forEach((inst, idx) => {
                        if (!inst || !inst.candles || !inst.candles.length) return;
                        const tObj = state.tickers[idx];
                        if (!tObj || String(tObj.code || '').toUpperCase() !== cd) return;
                        let last = inst.candles[inst.candles.length - 1];
                        if (!last || last.time == null) return;
                        const tf = inst.tileTf || state.timeframe || 'dayCandle';
                        const secSpan = getMcTfSec(tf);
                        const seqId = msg.sequential_id || null;
                        let rolled = false;
                        // [v176 D-12 / v178 B-02 / v180 D-19] Roll over at bucket boundary & guard stale buckets
                        if (secSpan > 0 && typeof last.time === 'number') {
                            const bucketSec = computeMcBarTime(tsMs, tf);
                            if (typeof bucketSec === 'number' && bucketSec < last.time) return;
                            if (typeof bucketSec === 'number' && bucketSec > last.time) {
                                if (state.chartType === 'heikin') {
                                    const pHa = inst._lastHaBar;
                                    const hC = (last.open + last.high + last.low + last.close) / 4;
                                    const hO = pHa ? (pHa.open + pHa.close) / 2 : (last.open + last.close) / 2;
                                    inst._lastHaBar = { time: last.time, open: hO, high: Math.max(last.high, hO, hC), low: Math.min(last.low, hO, hC), close: hC };
                                }
                                last = { time: bucketSec, open: px, high: px, low: px, close: px, volume: tradeVol };
                                inst.candles.push(last);
                                if (inst.candleByTime) inst.candleByTime.set(last.time && typeof last.time === 'object' && last.time.year ? normalizeMcDayKey(last.time) : String(last.time), last);
                                rolled = true;
                            }
                        } else if (tf === 'dayCandle' || tf === '1D') {
                            const lastDay = normalizeMcDayKey(last.time);
                            const utcDay = computeMcBarTime(tsMs, '1D');
                            if (lastDay && utcDay > lastDay) {
                                if (state.chartType === 'heikin') {
                                    const pHa = inst._lastHaBar;
                                    const hC = (last.open + last.high + last.low + last.close) / 4;
                                    const hO = pHa ? (pHa.open + pHa.close) / 2 : (last.open + last.close) / 2;
                                    inst._lastHaBar = { time: last.time, open: hO, high: Math.max(last.high, hO, hC), low: Math.min(last.low, hO, hC), close: hC };
                                }
                                last = { time: formatMcDayLike(utcDay, last.time), open: px, high: px, low: px, close: px, volume: tradeVol };
                                inst.candles.push(last);
                                if (inst.candleByTime) inst.candleByTime.set(last.time && typeof last.time === 'object' && last.time.year ? normalizeMcDayKey(last.time) : String(last.time), last);
                                rolled = true;
                            }
                        }
                        if (!rolled && tradeVol > 0 && (!seqId || inst._lastWsSeqId !== seqId)) {
                            last.volume = (Number(last.volume) || 0) + tradeVol;
                        }
                        if (seqId) inst._lastWsSeqId = seqId;
                        last.close = px;
                        if (px > last.high) last.high = px;
                        if (px < last.low) last.low = px;
                        if (inst.altSeries) {
                            try { inst.altSeries.update({ time: last.time, value: px }); } catch (e) {}
                        } else if (inst.cSeries && state.chartType === 'heikin') {
                            // [v176 D-13] Live Heikin-Ashi candle update from previous completed HA bar + current raw OHLC
                            const pHa = inst._lastHaBar;
                            const hC = (last.open + last.high + last.low + last.close) / 4;
                            const hO = pHa ? (pHa.open + pHa.close) / 2 : (last.open + last.close) / 2;
                            const haLast = { time: last.time, open: hO, high: Math.max(last.high, hO, hC), low: Math.min(last.low, hO, hC), close: hC };
                            try { inst.cSeries.update(haLast); } catch (e) {}
                        } else if (inst.cSeries) {
                            try { inst.cSeries.update(last); } catch (e) {}
                        }
                        // [v179 U-03] Live volume histogram update alongside crypto WS ticks
                        if (inst.volSeries && Number.isFinite(Number(last.volume))) {
                            try {
                                const ux = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                                    ? window.DajavataWorkspaceUX.getCandleColors() : { mode: 'kr' };
                                const vCol = last.close >= last.open
                                    ? (ux.mode === 'global' ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.32)')
                                    : (ux.mode === 'global' ? 'rgba(239, 68, 68, 0.34)' : 'rgba(59, 130, 246, 0.32)');
                                inst.volSeries.update({ time: last.time, value: Number(last.volume) || 0, color: vCol });
                            } catch (e) {}
                        }
                        const tileEl = ov.querySelector(`.cs-mc-tile[data-mc-slot="${idx}"]`);
                        if (tileEl) {
                            const pxEl = tileEl.querySelector('.cs-mc-tile-price');
                            const chgEl = tileEl.querySelector('.cs-mc-tile-chg');
                            if (pxEl) pxEl.textContent = formatPx(px, false, cd);
                            if (chgEl && Number.isFinite(chg)) {
                                chgEl.textContent = `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`;
                                // [v176 D-22] Preserve pos/neg/flat styling classes consistent with initial mount & global color flip
                                chgEl.className = `cs-mc-tile-chg ${chg > 0.01 ? 'pos' : (chg < -0.01 ? 'neg' : 'flat')}`;
                            }
                        }
                    });
                } catch (e) {}
            };
            sock.onclose = () => { if (mcUpbitWs === sock) { mcUpbitWs = null; mcUpbitCodesKey = ''; scheduleMcUpbitRetry(); } };
            sock.onerror = () => { if (mcUpbitWs === sock) closeMultiChartUpbitWs(); };
        } catch (e) {}
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) closeMultiChartUpbitWs();
        else if (state.open) syncMultiChartUpbitWs();
    });

    // [v179 U-09] Live cross-view drawing sync when user edits horizontal lines in main scanner or Object Tree
    window.addEventListener('dajavata:drawings-changed', (ev) => {
        if (!state.open || !state.syncDrawings) return;
        const changedCode = String((ev && ev.detail && ev.detail.code) || '').trim().toUpperCase();
        if (!changedCode) return;
        state.instances.forEach((inst, slotIdx) => {
            if (!inst || String(inst.code || '').trim().toUpperCase() !== changedCode) return;
            try { applyTileIndicators(slotIdx); } catch (e) {}
        });
    });

    function expandTileToMainScanner(slotIdx) {
        const it = state.tickers[slotIdx];
        const tileTf = normalizeTf(it && it.tf, state.timeframe);
        const tileInd = getTileIndicators(slotIdx);
        close();
        if (it && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
            // [v162 U-02 / v163 MTF-02 / v165 P1-06] Unified expand preserving exact TF + V1 + V3 (applyCustomKeys)
            const MC_TO_SCANNER_TF = {
                minute1: '1m', minute3: '3m', minute5: '5m', minute10: '10m',
                minute15: '15m', minute30: '30m', minute45: '45m', minute60: '1h',
                '2h': '2h', '4h': '4h', '8h': '8h',
                dayCandle: '1D', weekCandle: '1W', monthCandle: '1M', yearCandle: '1Y'
            };
            const scannerTf = MC_TO_SCANNER_TF[tileTf] || tileTf;
            // [v237 R08] Valid canonical QL_SLUG_TO_KEY slugs + separate VRVP scanner toggle
            const qlMap = { bb: 'classic', supertrend: 'top5', squeeze: 'top5', ichimoku: 'classic', avwap: 'avwap', nwKernel: 'nw', alphaTrend: 'atrend', vcp: 'vcp', vsr: 'vsr', autofib: 'fib', mdiv: 'mdiv' };
            const qlKeys = Object.keys(qlMap).filter(k => !!tileInd[k]).map(k => qlMap[k]);
            if (qlKeys.length && typeof window.ChartScanner.applyQuantKeys === 'function') {
                try { window.ChartScanner.applyQuantKeys(Array.from(new Set(qlKeys)).join(',')); } catch (e) {}
            }
            if (tileInd.vrvp) {
                try {
                    const vrvpChk = document.getElementById('cs-chk-vrvp');
                    if (vrvpChk && !vrvpChk.checked) vrvpChk.click();
                } catch (e) {}
            }
            const v3Keys = [];
            if (tileInd.v3StAi) v3Keys.push('st_ai');
            if (tileInd.v3Ssl) v3Keys.push('ssl_hybrid');
            if (v3Keys.length && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.applyCustomKeys === 'function') {
                try {
                    const prevV3 = typeof window.ChartQuantLabV3.getActiveKeys === 'function' ? window.ChartQuantLabV3.getActiveKeys() : [];
                    window.ChartQuantLabV3.applyCustomKeys(Array.from(new Set([...(Array.isArray(prevV3) ? prevV3 : []), ...v3Keys])));
                } catch (e) {}
            }
            const targetCodeU = String(it.code || '').trim().toUpperCase();
            const cmpCopy = (it.compare && it.compare.code) ? { code: it.compare.code, name: it.compare.name || it.compare.code } : null;
            const selPromise = window.ChartScanner.selectStock(it.code, it.name, { tfOverride: scannerTf });
            // [v166 U-04 / v167 P1-03] Promise-chained compare handoff after selectStock completes (zero 420ms race)
            if (cmpCopy && typeof window.ChartScanner.applyCompare === 'function') {
                Promise.resolve(selPromise).then(() => {
                    try {
                        const activeCode = (window.ChartScanner && typeof window.ChartScanner.getSelectedCode === 'function')
                            ? String(window.ChartScanner.getSelectedCode() || '').trim().toUpperCase()
                            : targetCodeU;
                        if (!activeCode || activeCode === targetCodeU) {
                            window.ChartScanner.applyCompare(cmpCopy.code, cmpCopy.name);
                        }
                    } catch (e) {}
                });
            }
        }
    }

    function open(opts = {}) {
        if (document.body.classList.contains('tv2-replay-blind')) {
            mcToast('🙈 블라인드 리플레이 훈련 중에는 멀티차트를 열 수 없습니다. 정체 공개 후 이용해 주세요.');
            return;
        }
        loadPrefs();
        const layoutAlias = { '1+2': 3, '2x2': 4, '2+3': 5, '3x2': 6 };
        const reqLayout = opts ? (layoutAlias[opts.layout] || Number(opts.layout)) : NaN;
        if ([3, 4, 5, 6].includes(reqLayout)) state.layout = reqLayout;
        // [v153 U-05 / v162 U-01 / v232 P0-2] Direct source or customTickers/customStocks open support
        const incomingCustom = opts && (Array.isArray(opts.customTickers) && opts.customTickers.length > 0
            ? opts.customTickers
            : (Array.isArray(opts.customStocks) && opts.customStocks.length > 0 ? opts.customStocks : null));
        if (incomingCustom) {
            state.source = 'custom';
            const norm = incomingCustom.map(t => ({
                code: String((t && typeof t === 'object' ? t.code : t) || '').trim(),
                name: String((t && typeof t === 'object' ? (t.name || t.code) : t) || '').trim(),
                tf: normalizeTf(t && typeof t === 'object' ? t.tf : null, state.timeframe)
            })).filter(t => t.code);
            const fallback = resolveTickersForSource('kr6');
            while (norm.length < 6) {
                const add = fallback.find(f => !norm.some(n => n.code === f.code));
                if (!add) break;
                norm.push(add);
            }
            state.tickers = norm.slice(0, 6);
        } else if (opts && typeof opts.source === 'string' && ['mtf', 'watchlist', 'themes', 'kr6', 'us6', 'crypto6', 'custom'].includes(opts.source)) {
            state.source = opts.source;
            state.tickers = resolveTickersForSource(state.source);
        }
        const ov = ensureOverlayEl();
        if (!ov) return;
        state.open = true;
        ov.classList.add('is-open');
        try { window.dispatchEvent(new CustomEvent('dajavata:multichart-opened')); } catch (e) {}
        const mainWrap = document.getElementById('cs-chart-wrapper');
        if (mainWrap) mainWrap.style.display = 'none';
        const mainResizer = document.getElementById('cs-resizer-v');
        if (mainResizer) mainResizer.style.display = 'none';
        const btn = document.getElementById('cs-btn-multichart');
        if (btn) btn.classList.add('active');
        // [v166 U-04 / v167 P2-01] Number keys 1..6 toggle tile analysis panel (with bounds, contentEditable & filter reset)
        if (!window._csMcDigitKeyHandler) {
            window._csMcDigitKeyHandler = (ev) => {
                if (!state.open || ev.ctrlKey || ev.metaKey || ev.altKey) return;
                const activeEl = document.activeElement;
                const tag = (activeEl && activeEl.tagName) || '';
                if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (activeEl && activeEl.isContentEditable)) return;
                const d = Number(ev.key);
                const maxSlot = Math.min(state.layout, Array.isArray(state.tickers) ? state.tickers.length : 0);
                if (d >= 1 && d <= maxSlot) {
                    const slot = d - 1;
                    state.analyzedSlot = state.analyzedSlot === slot ? null : slot;
                    state.analysisFilter = 'all';
                    state.analysisShowAll = false;
                    renderTileAnalysisPanel(state.analyzedSlot);
                }
            };
            document.addEventListener('keydown', window._csMcDigitKeyHandler);
        }
        renderGrid();
    }

    function close() {
        if (!state.open) return;
        closeMultiChartUpbitWs();
        state.open = false;
        state.analyzedSlot = null;
        state.renderSeq++;
        disposeInstances();
        cleanupActivePopovers();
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
        try { window.dispatchEvent(new CustomEvent('dajavata:multichart-closed')); } catch (e) {}
    }

    function toggle() {
        if (state.open) close(); else open();
    }

    function refreshTheme() {
        if (!state.open) return;
        state.instances.forEach((inst, idx) => {
            if (inst && inst.chart) {
                try { inst.chart.applyOptions(getThemeChartOpts(inst.tileTf)); } catch (e) {}
                if (inst.overlayData) scheduleTileOverlayDraw(idx);
            }
            if (inst && inst.subCharts) {
                inst.subCharts.forEach(sc => {
                    try { sc.chart.applyOptions(getThemeChartOpts(inst.tileTf)); } catch (e) {}
                });
            }
        });
    }

    if (typeof MutationObserver !== 'undefined' && document.body) {
        new MutationObserver(() => { if (state.open) refreshTheme(); })
            .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    // [v161 P2] Live-refresh MultiChart tiles when custom formulas change
    const onFormulaChange = () => {
        if (!state.open) return;
        for (let i = 0; i < state.layout; i++) {
            const ind = getTileIndicators(i);
            if (ind && ind.customFormulas && state.instances[i] && state.instances[i].candles) {
                applyTileIndicators(i);
            }
        }
    };
    window.addEventListener('dajavata:formula-recomputed', onFormulaChange);
    window.addEventListener('dajavata:formula-vault-changed', onFormulaChange);
    window.addEventListener('dajavata:candle-colors-changed', () => {
        if (state.open) renderGrid();
    });

    window.addEventListener('dajavata:chart-type-changed', (ev) => {
        const nextT = ev && ev.detail && ev.detail.chartType;
        if (nextT && ['candle', 'hollow', 'heikin', 'line', 'area', 'baseline'].includes(nextT)) {
            state.chartType = nextT;
            savePrefs();
            if (state.open) renderGrid();
        }
    });

    window.addEventListener('dajavata:scanner-hidden', () => {
        if (state.open) close();
    });
    // [v216 CH1 / v218 Track B-3] Multi-Chart maximize keyboard controls: ESC restore, F toggle focus, Left/Right cycle maximized tiles
    document.addEventListener('keydown', (e) => {
        if (!state.open || e.ctrlKey || e.metaKey || e.altKey) return;
        const ae = document.activeElement;
        if (ae && (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable)) return;
        const ov = document.getElementById('cs-multichart-overlay');
        if (!ov || ov.style.display === 'none') return;
        const grid = ov.querySelector('.cs-mc-grid');
        if (!grid) return;

        const setMaximizedSlot = (slotIdx) => applyMcMaximizeSlot(grid, slotIdx);

        if (e.key === 'Escape') {
            if (!grid.classList.contains('has-maximized')) return;
            e.preventDefault();
            e.stopPropagation();
            setMaximizedSlot(null);
            return;
        }
        if (e.key === 'f' || e.key === 'F') {
            e.preventDefault();
            if (grid.classList.contains('has-maximized')) {
                setMaximizedSlot(null);
            } else {
                const targetSlot = Number.isInteger(state.analyzedSlot) ? state.analyzedSlot : 0;
                setMaximizedSlot(targetSlot);
            }
            return;
        }
        if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && grid.classList.contains('has-maximized')) {
            const tiles = Array.from(grid.querySelectorAll('.cs-mc-tile'));
            const curIdx = tiles.findIndex(t => t.classList.contains('is-maximized'));
            if (curIdx >= 0 && tiles.length > 1) {
                e.preventDefault();
                setMaximizedSlot(curIdx + (e.key === 'ArrowRight' ? 1 : -1));
            }
        }
    });

    window.ChartMultiChart = {
        VERSION: '1.4.0',
        INDICATOR_COUNT: ALL_IND_KEYS.length,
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
            indicatorCount: ALL_IND_KEYS.length,
            indicators: { ...state.indicators },
            analyzedSlot: state.analyzedSlot,
            tickers: state.tickers.slice(0, state.layout)
        }),
        refreshTheme
    };
})();
