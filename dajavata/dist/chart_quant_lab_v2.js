/* ==========================================================================
   DAJAVATA AI Chart Scanner — Quant Lab V2 (TradingView TOP 15 Non-Duplicate Pack)
   --------------------------------------------------------------------------
   Standalone companion module (zero edits to chart_quant_lab.js).
   5 Modular Packs (15 Indicators, 0% overlap with existing 18 Quant Lab engines):
     Pack A (orderflow): #1 CVD & Absorption, #4 Pocket Pivot & RVOL, #7 Wyckoff VSA
     Pack B (regime):    #2 CHOP & Hurst Regime, #3 Weinstein Stage + Mansfield RS
     Pack C (exhaust):   #5 TD Sequential (9/13/TDST), #11 Auto Elliott Wave, #15 TPO
     Pack D (adaptive):  #6 Adaptive Kalman + Levels, #8 Gaussian 4-Pole, #12 KAMA/ER, #13 Ehlers SS + Laguerre
     Pack E (statbreak): #9 Rolling Z-Score (VW), #10 Donchian Turtle 20/55 + ATR Pyramid, #14 Poly Reg VP
   ========================================================================== */
(function () {
    'use strict';

    const STORAGE_KEY = 'dajavata_chart_quant_lab_v2';
    const OSC_UI_KEY = 'dajavata_chart_quant_lab_v2_ui';
    const API_BASE = (typeof window.API_BASE === 'string' && window.API_BASE)
        ? window.API_BASE
        : ((typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
            ? 'http://localhost:8001'
            : 'https://dajavata-backend.onrender.com');

    const PACKS = [
        {
            id: 'orderflow',
            btnId: 'cs-btn-ql2-orderflow',
            icon: '💧',
            label: '오더플로우·CVD',
            title: 'Pack A: #1 CVD·흡수 다이버전스 · #4 포켓 피벗·RVOL · #7 와이코프 VSA',
            items: [
                { id: 'cvd', name: '#1 CVD & 흡수 다이버전스', desc: 'OHLCV 추정 누적 델타 + 흡수(Absorption) + 다이버전스', causal: true, osc: true },
                { id: 'pocket', name: '#4 포켓 피벗 & RVOL', desc: '직전 10일 최대 음봉 거래량 돌파 양봉 + 상대거래량 배수', causal: true, osc: false },
                { id: 'wyckoff', name: '#7 와이코프 매집·분산 & VSA', desc: 'SC/AR/Spring/SOS/UTAD + 노력대비결과 (피벗 2봉 지연)', causal: false, osc: false }
            ]
        },
        {
            id: 'regime',
            btnId: 'cs-btn-ql2-regime',
            icon: '🧭',
            label: '국면·상대강도',
            title: 'Pack B: #2 CHOP·허스트 국면 필터 · #3 와인스타인 4국면·맨스필드 RS',
            items: [
                { id: 'regime', name: '#2 CHOP & Hurst 국면 필터', desc: '추세장(<38.2) vs 횡보장(>61.8) + 허스트 지수(H)', causal: true, osc: true },
                { id: 'weinstein', name: '#3 와인스타인 4국면 + 맨스필드 RS', desc: '30주선 4국면(Stage 1~4) + 지수(KOSPI/SPY) 대비 상대강도', causal: true, osc: true }
            ]
        },
        {
            id: 'exhaust',
            btnId: 'cs-btn-ql2-exhaust',
            icon: '⏱️',
            label: '소진·파동·TPO',
            title: 'Pack C: #5 TD 시퀀셜(9/13/TDST) · #11 자동 엘리엇 파동 · #15 Market Profile(TPO)',
            items: [
                { id: 'tdseq', name: '#5 TD 시퀀셜 (9·13·TDST)', desc: 'Setup 1~9 + Countdown 13 + TDST 지지·저항 수평선', causal: true, osc: false },
                { id: 'elliott', name: '#11 자동 엘리엇 파동', desc: '3대 규칙 검증 (1)~(5)/(A)~(C) 자동 표기 (진행파 점선)', causal: false, osc: false },
                { id: 'tpo', name: '#15 Market Profile (TPO)', desc: '시간 기반 가치영역(tPOC·VA 70%) + Single Print 공백', causal: false, osc: false }
            ]
        },
        {
            id: 'adaptive',
            btnId: 'cs-btn-ql2-adaptive',
            icon: '🛰️',
            label: '칼만·가우시안·DSP',
            title: 'Pack D: #6 적응형 칼만 필터 · #8 가우시안 4극 채널 · #12 KAMA·ER · #13 Ehlers SS·Laguerre',
            items: [
                { id: 'kalman', name: '#6 적응형 칼만 필터 & 레벨', desc: '베이지안 상태공간 무지연 추세선 + 전환 지지·저항 레벨', causal: true, osc: false },
                { id: 'gaussian', name: '#8 가우시안 4극 채널 (DW)', desc: 'Ehlers 4-Pole 가우시안 필터 + TR 구름 채널', causal: true, osc: false },
                { id: 'kama', name: '#12 KAMA 적응형 이평선 & ER', desc: '효율비율(ER) 기반 횡보 평탄화·추세 추종 이평선 + ER 오실레이터', causal: true, osc: true },
                { id: 'ehlers', name: '#13 Ehlers SuperSmoother & Laguerre', desc: '2-Pole DSP 저지연 평활 + Laguerre RSI(0~1) 오실레이터', causal: true, osc: true }
            ]
        },
        {
            id: 'statbreak',
            btnId: 'cs-btn-ql2-statbreak',
            icon: '📐',
            label: '통계회귀·터틀',
            title: 'Pack E: #9 Rolling Z-Score(VW) · #10 돈치안·터틀 피라미딩 · #14 2차 다항회귀 VP',
            items: [
                { id: 'zscore', name: '#9 Rolling Z-Score (VW 평균회귀)', desc: '거래량가중 평균 ±2σ/±2.5σ 통계 밴드 + Z-Score 오실레이터', causal: true, osc: true },
                { id: 'turtle', name: '#10 돈치안·터틀 20/55 & ATR 피라미딩', desc: '20/10 · 55/20 돌파 채널 + +0.5N 피라미딩 / -2N 손절선', causal: true, osc: false },
                { id: 'polyvp', name: '#14 2차 다항회귀 볼륨 프로파일', desc: '최근 120봉 2차 곡선 회귀 밴드 + 로컬 VP (시각 가이드)', causal: false, osc: false }
            ]
        }
    ];

    const ALL_ITEMS = [];
    const ITEM_BY_ID = Object.create(null);
    const PACK_BY_ID = Object.create(null);
    PACKS.forEach(pk => {
        PACK_BY_ID[pk.id] = pk;
        pk.items.forEach(it => {
            it.packId = pk.id;
            ALL_ITEMS.push(it);
            ITEM_BY_ID[it.id] = it;
        });
    });

    const DEFAULT_ENABLED = {
        cvd: false, pocket: false, wyckoff: false,
        regime: false, weinstein: false,
        tdseq: false, elliott: false, tpo: false,
        kalman: false, gaussian: false, kama: false, ehlers: false,
        zscore: false, turtle: false, polyvp: false
    };

    const state = {
        enabled: { ...DEFAULT_ENABLED },
        candles: [],
        stock: null,
        isOverseas: false,
        tf: 'dayCandle',
        meta: null,
        results: Object.create(null),
        benchCache: Object.create(null), // 'KR' | 'US' -> Map(dateStr -> close)
        benchInFlight: Object.create(null),
        redrawCb: null,
        openPopoverPack: null,
        oscHidden: false,
        oscHeight: 165,
        syncMainRange: true,
        expandedOscId: null,
        visibleRange: null,
        oscMetaMap: Object.create(null),
        oscRedrawRaf: 0,
        crosshairTime: null
    };

    function loadOscUiPrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(OSC_UI_KEY) || 'null');
            if (raw && typeof raw === 'object') {
                const h = Number(raw.oscHeight);
                if (Number.isFinite(h) && h >= 95 && h <= 340) state.oscHeight = Math.round(h);
                if (typeof raw.syncMainRange === 'boolean') state.syncMainRange = raw.syncMainRange;
                if (typeof raw.expandedOscId === 'string' || raw.expandedOscId === null) {
                    state.expandedOscId = raw.expandedOscId;
                }
            }
        } catch (e) {}
    }

    function saveOscUiPrefs() {
        try {
            localStorage.setItem(OSC_UI_KEY, JSON.stringify({
                oscHeight: state.oscHeight,
                syncMainRange: state.syncMainRange,
                expandedOscId: state.expandedOscId
            }));
        } catch (e) {}
    }

    function loadPrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
            if (raw && typeof raw === 'object') {
                Object.keys(DEFAULT_ENABLED).forEach(k => {
                    state.enabled[k] = !!raw[k];
                });
            }
        } catch (e) {}
        loadOscUiPrefs();
    }

    function savePrefs() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state.enabled));
        } catch (e) {}
    }

    loadPrefs();

    // =========================================================================
    // COMMON MATH HELPERS (Strict NaN / 0-div safe)
    // =========================================================================
    function num(v, fallback = 0) {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
    }

    function computeTR(candles) {
        const n = candles.length;
        const tr = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            const h = num(candles[i].high);
            const l = num(candles[i].low);
            if (i === 0) {
                tr[i] = Math.max(0, h - l);
            } else {
                const pc = num(candles[i - 1].close);
                tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            }
        }
        return tr;
    }

    function computeATR(candles, period = 14) {
        const n = candles.length;
        const tr = computeTR(candles);
        const atr = new Float64Array(n);
        let sum = 0;
        for (let i = 0; i < n; i++) {
            if (i < period) {
                sum += tr[i];
                atr[i] = sum / (i + 1);
            } else {
                atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
            }
        }
        return atr;
    }

    function computeSMA(arr, period) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        let sum = 0;
        for (let i = 0; i < n; i++) {
            sum += arr[i];
            if (i >= period) sum -= arr[i - period];
            if (i >= period - 1) out[i] = sum / period;
        }
        return out;
    }

    function dateKey(t, ovOverride) {
        if (typeof t === 'string') return t.slice(0, 10);
        if (t && typeof t === 'object' && t.year && t.month && t.day) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        if (typeof t === 'number' && Number.isFinite(t)) {
            // [v136 P2-05 / v225 P1-10] Explicit market timezone override avoids async KR/US race
            const isOv = typeof ovOverride === 'boolean' ? ovOverride : !!state.isOverseas;
            const ms = t > 1e12 ? t : t * 1000;
            try {
                const tz = isOv ? 'America/New_York' : 'Asia/Seoul';
                const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
                if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) return parts;
            } catch (e) {}
            const d = new Date(ms + (isOv ? -5 : 9) * 3600000);
            return d.toISOString().slice(0, 10);
        }
        return '';
    }

    function formatCandleTime(t, compact = false) {
        const isIntraday = typeof state.tf === 'string' && /^(?:\d+[mh]|minute)/.test(state.tf);
        if (typeof t === 'number' && Number.isFinite(t)) {
            // [v150 P2-03] Deterministic KST formatting matching chart_scanner.js
            const ms = (t > 1e12 ? t : t * 1000) + 9 * 3600 * 1000;
            const d = new Date(ms);
            const yr = d.getUTCFullYear();
            const yy = String(yr).slice(-2);
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(d.getUTCDate()).padStart(2, '0');
            if (isIntraday) {
                const hh = String(d.getUTCHours()).padStart(2, '0');
                const mi = String(d.getUTCMinutes()).padStart(2, '0');
                return compact ? `${mm}.${dd} ${hh}:${mi}` : `${yr}-${mm}-${dd} ${hh}:${mi}`;
            }
            return compact ? `${yy}.${mm}.${dd}` : `${yr}-${mm}-${dd}`;
        }
        const dk = dateKey(t);
        if (!dk) return '';
        if (compact && dk.length >= 10) return `${dk.slice(2, 4)}.${dk.slice(5, 7)}.${dk.slice(8, 10)}`;
        return dk;
    }

    function fmtCompactNum(v) {
        if (!Number.isFinite(v)) return '-';
        const sign = v > 0 ? '+' : (v < 0 ? '-' : '');
        const av = Math.abs(v);
        if (av >= 1e9) return `${sign}${(av / 1e9).toFixed(2)}B`;
        if (av >= 1e6) return `${sign}${(av / 1e6).toFixed(2)}M`;
        if (av >= 1e3) return `${sign}${(av / 1e3).toFixed(1)}K`;
        return `${sign}${av.toFixed(0)}`;
    }

    function isLightTheme() {
        return document.documentElement.getAttribute('data-theme') === 'light'
            || document.body.classList.contains('light-theme');
    }

    function fmtPx(p) {
        if (!Number.isFinite(p)) return '-';
        if (state.isOverseas) return '$' + (Math.abs(p) > 0 && Math.abs(p) < 1 ? p.toFixed(4) : p.toFixed(2));
        const a = Math.abs(p);
        const isCrypto = String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-');
        if ((isCrypto || a < 100) && a > 0 && a < 1000) {
            if (a < 0.1) return p.toFixed(5) + '원';
            if (a < 10) return p.toFixed(4) + '원';
            return p.toFixed(2) + '원';
        }
        return Math.round(p).toLocaleString('ko-KR') + '원';
    }

    // =========================================================================
    // BENCHMARK LOADER FOR #3 MANSFIELD RS (Session cached, 1 fetch per market)
    // =========================================================================
    function extractChartRows(data) {
        if (!data) return [];
        if (Array.isArray(data)) return data;
        if (Array.isArray(data.candles)) return data.candles;
        if (Array.isArray(data.priceInfos)) return data.priceInfos;
        if (Array.isArray(data.items)) return data.items;
        return [];
    }

    function normalizeBenchmarkRow(c, isOverseas) {
        if (!c || typeof c !== 'object') return null;
        let rawT = c.time !== undefined ? c.time : (c.localDate || c.date || '');
        if (typeof rawT === 'string' && /^\d{8}$/.test(rawT)) {
            rawT = `${rawT.slice(0, 4)}-${rawT.slice(4, 6)}-${rawT.slice(6, 8)}`;
        }
        const dk = dateKey(rawT, isOverseas);
        const cl = num(c.close !== undefined ? c.close : (c.closePrice !== undefined ? c.closePrice : c.c), NaN);
        if (!dk || !Number.isFinite(cl) || cl <= 0) return null;
        return { dk, cl };
    }

    function lookupPriorBenchmark(benchEntry, dk) {
        if (!benchEntry || !dk) return null;
        const map = benchEntry instanceof Map ? benchEntry : benchEntry.map;
        if (!map) return null;
        const exact = map.get(dk);
        if (exact && exact > 0) return { val: exact, key: dk };
        const keys = benchEntry instanceof Map ? null : benchEntry.keys;
        if (!Array.isArray(keys) || !keys.length) return null;
        let lo = 0, hi = keys.length - 1, ans = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (keys[mid] <= dk) { ans = mid; lo = mid + 1; }
            else { hi = mid - 1; }
        }
        return ans >= 0 ? { val: map.get(keys[ans]), key: keys[ans] } : null;
    }

    function ensureBenchmarkLoaded(isOverseas, isCrypto = false, want10y = false, periodType = 'dayCandle') {
        const pt = (periodType === 'weekCandle' || periodType === 'monthCandle') ? periodType : 'dayCandle';
        const ptTag = pt === 'dayCandle' ? (want10y ? '_10Y' : '') : `_${pt}`;
        const key = `${isCrypto ? 'CRYPTO' : (isOverseas ? 'US' : 'KR')}${ptTag}`;
        if (state.benchCache[key] || state.benchInFlight[key]) return;
        const sym = isCrypto ? 'KRW-BTC' : (isOverseas ? 'SPY' : '069500');
        const rangeQ = (!isCrypto && pt === 'dayCandle' && want10y) ? '&range=10y' : '';
        state.benchInFlight[key] = true;
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => ctrl.abort(), 28000) : null;
        fetch(`${API_BASE}/api/chart/${encodeURIComponent(sym)}?periodType=${pt}&timeframe=${pt}${rangeQ}`, ctrl ? { signal: ctrl.signal } : {})
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                const list = extractChartRows(data);
                const minReq = pt === 'monthCandle' ? 18 : 35;
                if (list.length >= minReq) {
                    const map = new Map();
                    list.forEach(c => {
                        const nr = normalizeBenchmarkRow(c, isOverseas);
                        if (nr) map.set(nr.dk, nr.cl);
                    });
                    if (map.size >= minReq) {
                        const keys = Array.from(map.keys()).sort();
                        state.benchCache[key] = { map, keys, size: map.size };
                        if (state.enabled.weinstein && state.candles.length) {
                            recomputeAll();
                            triggerRedraw();
                        }
                    }
                }
            })
            .catch(() => {})
            .finally(() => {
                if (tid) clearTimeout(tid);
                state.benchInFlight[key] = false;
            });
    }

    // =========================================================================
    // PACK A: #1 CVD & ABSORPTION, #4 POCKET PIVOT & RVOL, #7 WYCKOFF & VSA
    // =========================================================================
    function computeCVD(candles) {
        const n = candles.length;
        if (n < 25) return null;
        const delta = new Float64Array(n);
        const cvd = new Float64Array(n);
        const vols = new Float64Array(n);
        const absorptions = [];
        const signals = [];

        let runCvd = 0;
        for (let i = 0; i < n; i++) {
            const o = num(candles[i].open);
            const h = num(candles[i].high);
            const l = num(candles[i].low);
            const c = num(candles[i].close);
            const v = Math.max(0, num(candles[i].volume));
            vols[i] = v;
            const rng = h - l;
            const pressure = rng > 1e-9 ? ((2 * c - h - l) / rng) : (c >= o ? 0.5 : -0.5);
            delta[i] = v * pressure;
            runCvd += delta[i];
            cvd[i] = runCvd;
        }

        const volSma = computeSMA(vols, 20);
        // Absorption bars: Volume >= 1.8x SMA20 & narrow body ratio (<0.32)
        for (let i = 20; i < n; i++) {
            const o = num(candles[i].open);
            const h = num(candles[i].high);
            const l = num(candles[i].low);
            const c = num(candles[i].close);
            const rng = h - l;
            const bodyRatio = rng > 1e-9 ? Math.abs(c - o) / rng : 1;
            const vAvg = volSma[i] || 1;
            if (vols[i] >= vAvg * 1.8 && bodyRatio < 0.32 && rng > 0) {
                const closePos = (c - l) / rng;
                const dir = closePos >= 0.55 ? 1 : (closePos <= 0.45 ? -1 : 0);
                if (dir !== 0) {
                    absorptions.push({ idx: i, time: candles[i].time, price: dir > 0 ? l : h, dir, rvol: vols[i] / vAvg });
                }
            }
        }

        // Causal CVD Divergence (compare 14-bar swing low/high vs CVD, confirmed on current bar)
        const lb = 14;
        let lastBull = -99, lastBear = -99;
        for (let i = lb + 10; i < n; i++) {
            // Find prior lowest close in [i-lb-10 .. i-4]
            let prevLowIdx = i - lb;
            let prevHighIdx = i - lb;
            for (let j = i - lb - 8; j <= i - 4; j++) {
                if (j < 0) continue;
                if (num(candles[j].low) < num(candles[prevLowIdx].low)) prevLowIdx = j;
                if (num(candles[j].high) > num(candles[prevHighIdx].high)) prevHighIdx = j;
            }
            const cNow = num(candles[i].close);
            const cPrev = num(candles[i - 1].close);
            const lNow = num(candles[i].low);
            const hNow = num(candles[i].high);
            // Bullish CVD Divergence: price makes lower/equal low while CVD makes higher low + green reversal bar
            if (i - lastBull >= 8 && lNow <= num(candles[prevLowIdx].low) * 1.004 && cvd[i] > cvd[prevLowIdx] && cNow > cPrev && delta[i] > 0) {
                lastBull = i;
                signals.push({ idx: i, time: candles[i].time, price: cNow, dir: 1, label: 'CVD 강세 흡수', engineId: 'v2_cvd', engineName: '💧 CVD·흡수' });
            }
            // Bearish CVD Divergence: price makes higher/equal high while CVD makes lower high + red bar
            if (i - lastBear >= 8 && hNow >= num(candles[prevHighIdx].high) * 0.996 && cvd[i] < cvd[prevHighIdx] && cNow < cPrev && delta[i] < 0) {
                lastBear = i;
                signals.push({ idx: i, time: candles[i].time, price: cNow, dir: -1, label: 'CVD 약세 이탈', engineId: 'v2_cvd', engineName: '💧 CVD·흡수' });
            }
        }

        const cvdEma = computeSMA(cvd, 20);
        const lastIdx = n - 1;
        const slopeBull = cvdEma[lastIdx] !== null && cvd[lastIdx] > cvdEma[lastIdx];
        return {
            delta, cvd, cvdEma, absorptions, signals,
            summary: slopeBull ? 'CVD 매수 우위' : 'CVD 매도 우위',
            bias: slopeBull ? 1 : -1,
            latestAbs: absorptions.length ? absorptions[absorptions.length - 1] : null
        };
    }

    function computePocketPivot(candles) {
        const n = candles.length;
        if (n < 52) return null;
        const closes = candles.map(c => num(c.close));
        const vols = candles.map(c => Math.max(0, num(c.volume)));
        const sma10 = computeSMA(closes, 10);
        const sma50 = computeSMA(closes, 50);
        const volSma20 = computeSMA(vols, 20);
        const rvol = new Float64Array(n);
        const pivots = [];
        const signals = [];

        for (let i = 0; i < n; i++) {
            const va = volSma20[i] || 0;
            rvol[i] = va > 0 ? vols[i] / va : 1;
        }

        for (let i = 50; i < n; i++) {
            const c = closes[i];
            const pc = closes[i - 1];
            const v = vols[i];
            if (c <= pc || v <= 0) continue;

            // Highest down-day volume in previous 10 sessions
            let maxDownVol = 0;
            let downCount = 0;
            for (let j = i - 10; j < i; j++) {
                if (closes[j] < closes[j - 1]) {
                    downCount++;
                    if (vols[j] > maxDownVol) maxDownVol = vols[j];
                }
            }
            if (downCount === 0 || maxDownVol <= 0 || v <= maxDownVol) continue;

            // Not overly extended from 10-SMA or 50-SMA (classic Morales/Kacher filter)
            const s10 = sma10[i];
            const s50 = sma50[i];
            const nearMa = (s10 && c <= s10 * 1.07 && c >= s10 * 0.96) || (s50 && c <= s50 * 1.09 && c >= s50 * 0.97);
            const h = num(candles[i].high);
            const l = num(candles[i].low);
            const closeStrong = (h - l) > 0 ? ((c - l) / (h - l) >= 0.50) : true;
            if (nearMa && closeStrong) {
                const isStrong = rvol[i] >= 1.5;
                pivots.push({ idx: i, time: candles[i].time, price: c, rvol: rvol[i], isStrong });
                signals.push({
                    idx: i, time: candles[i].time, price: c, dir: 1,
                    label: `★포켓피벗 (RVOL ${rvol[i].toFixed(1)}×)`,
                    engineId: 'v2_pocket', engineName: '💧 포켓피벗·RVOL'
                });
            }
        }
        const curRvol = rvol[n - 1];
        const recentPivot = pivots.length && (n - 1 - pivots[pivots.length - 1].idx) <= 5;
        return {
            rvol, pivots, signals, curRvol,
            summary: `RVOL ${curRvol.toFixed(2)}×${recentPivot ? ' · 최근 포켓피벗' : ''}`,
            bias: recentPivot ? 1 : (curRvol >= 2.0 && closes[n - 1] > closes[n - 2] ? 1 : 0)
        };
    }

    function computeWyckoffVSA(candles) {
        const n = candles.length;
        if (n < 60) return null;
        const vols = candles.map(c => Math.max(0, num(c.volume)));
        const volSma = computeSMA(vols, 20);
        const atr = computeATR(candles, 14);
        const vsaBars = []; // { idx, kind: 'climax'|'churn'|'nosupply', color }
        const events = [];  // { idx, time, price, tag, dir }

        for (let i = 20; i < n; i++) {
            const h = num(candles[i].high);
            const l = num(candles[i].low);
            const c = num(candles[i].close);
            const o = num(candles[i].open);
            const spr = h - l;
            const va = volSma[i] || 1;
            const vr = vols[i] / va;
            const a = atr[i] || 1;
            if (vr >= 2.2 && spr >= a * 1.4) {
                vsaBars.push({ idx: i, kind: 'climax', dir: c >= o ? 1 : -1 });
            } else if (vr >= 1.7 && spr <= a * 0.75) {
                vsaBars.push({ idx: i, kind: 'churn', dir: c >= o ? 1 : -1 });
            } else if (vr <= 0.55 && spr <= a * 0.7) {
                vsaBars.push({ idx: i, kind: 'nosupply', dir: c >= o ? 1 : -1 });
            }
        }

        // Detect trading range over recent 80 bars & Wyckoff SC / Spring / SOS / UTAD (2-bar confirmed)
        const start = Math.max(20, n - 90);
        let rangeLo = Infinity, rangeHi = -Infinity, loIdx = start, hiIdx = start;
        for (let i = start; i < n - 10; i++) {
            const l = num(candles[i].low);
            const h = num(candles[i].high);
            if (l < rangeLo) { rangeLo = l; loIdx = i; }
            if (h > rangeHi) { rangeHi = h; hiIdx = i; }
        }
        // Approximate inner support/resistance (15th / 85th percentile of closes in [start..n-5])
        const sliceCloses = candles.slice(start, n - 4).map(c => num(c.close)).sort((a, b) => a - b);
        const sup = sliceCloses[Math.floor(sliceCloses.length * 0.15)] || rangeLo;
        const res = sliceCloses[Math.floor(sliceCloses.length * 0.85)] || rangeHi;

        if (loIdx >= start && vols[loIdx] >= (volSma[loIdx] || 1) * 1.6) {
            events.push({ idx: loIdx, time: candles[loIdx].time, price: rangeLo, tag: 'SC(투매)', dir: 1 });
        }
        for (let i = start + 10; i < n - 2; i++) {
            const l = num(candles[i].low);
            const h = num(candles[i].high);
            const c = num(candles[i].close);
            const c2 = num(candles[i + 2].close);
            // Spring: dips below sup then closes back above sup & holds 2 bars
            if (l < sup * 0.995 && c > sup && c2 > sup && vols[i] >= (volSma[i] || 1) * 1.1) {
                if (!events.some(e => e.tag === 'Spring' && Math.abs(e.idx - i) < 10)) {
                    events.push({ idx: i, time: candles[i].time, price: l, tag: 'Spring', dir: 1 });
                }
            }
            // UTAD: spikes above res then closes back inside & falls 2 bars later
            if (h > res * 1.005 && c < res && c2 < res && vols[i] >= (volSma[i] || 1) * 1.1) {
                if (!events.some(e => e.tag === 'UTAD' && Math.abs(e.idx - i) < 10)) {
                    events.push({ idx: i, time: candles[i].time, price: h, tag: 'UTAD', dir: -1 });
                }
            }
            // SOS: strong breakout above res on volume
            if (c > res * 1.01 && num(candles[i - 1].close) <= res * 1.005 && vols[i] >= (volSma[i] || 1) * 1.4) {
                if (!events.some(e => e.tag === 'SOS' && Math.abs(e.idx - i) < 12)) {
                    events.push({ idx: i, time: candles[i].time, price: h, tag: 'SOS', dir: 1 });
                }
            }
        }
        const lastEv = events.length ? events[events.length - 1] : null;
        return {
            sup, res, startIdx: start, vsaBars, events,
            summary: lastEv ? `와이코프 ${lastEv.tag} (피벗지연)` : '와이코프 박스 관찰',
            bias: lastEv ? lastEv.dir : 0
        };
    }

    // =========================================================================
    // PACK B: #2 CHOP + HURST REGIME, #3 WEINSTEIN STAGE + MANSFIELD RS
    // =========================================================================
    function computeRegime(candles) {
        const n = candles.length;
        if (n < 45) return null;
        const tr = computeTR(candles);
        const period = 14;
        const chop = new Array(n).fill(null);
        const hurst = new Array(n).fill(null);
        const logP = Math.log10(period);

        for (let i = period - 1; i < n; i++) {
            let sumTr = 0, hh = -Infinity, ll = Infinity;
            for (let j = i - period + 1; j <= i; j++) {
                sumTr += tr[j];
                const h = num(candles[j].high);
                const l = num(candles[j].low);
                if (h > hh) hh = h;
                if (l < ll) ll = l;
            }
            const rng = hh - ll;
            if (rng > 1e-9 && sumTr > 0) {
                chop[i] = Math.max(0, Math.min(100, (100 * Math.log10(sumTr / rng)) / logP));
            } else {
                chop[i] = 50;
            }
        }

        // Rolling R/S Hurst Exponent approximation over 32-bar window of log-returns
        const hWin = 32;
        const rets = new Float64Array(n);
        for (let i = 1; i < n; i++) {
            const c0 = num(candles[i - 1].close);
            const c1 = num(candles[i].close);
            rets[i] = (c0 > 0 && c1 > 0) ? Math.log(c1 / c0) : 0;
        }
        // [v211 P1-9] Use true log(hWin) denominator (Anis-Lloyd E[R/S] at n=32 -> H≈0.50 for random walk)
        const logHWin = Math.log(hWin);
        for (let i = hWin; i < n; i++) {
            let mean = 0;
            for (let j = i - hWin + 1; j <= i; j++) mean += rets[j];
            mean /= hWin;
            let cum = 0, maxC = -Infinity, minC = Infinity, varSum = 0;
            for (let j = i - hWin + 1; j <= i; j++) {
                const d = rets[j] - mean;
                cum += d;
                if (cum > maxC) maxC = cum;
                if (cum < minC) minC = cum;
                varSum += d * d;
            }
            const sd = Math.sqrt(varSum / hWin);
            const rs = sd > 1e-9 ? (maxC - minC) / sd : 0;
            const hVal = (sd > 1e-9 && rs > 1) ? Math.log(rs) / logHWin : 0.5;
            hurst[i] = Math.max(0.15, Math.min(0.95, hVal));
        }

        // Causal regime-breakout signal: CHOP exits >61.8 squeeze down below 45 with directional momentum
        const signals = [];
        let wasChop = false;
        let lastSig = -99;
        for (let i = 20; i < n; i++) {
            if (chop[i] === null) continue;
            if (chop[i] >= 60) wasChop = true;
            if (wasChop && chop[i] < 45 && i - lastSig >= 10) {
                const dir = num(candles[i].close) > num(candles[i - 5].close) ? 1 : -1;
                wasChop = false;
                lastSig = i;
                signals.push({
                    idx: i, time: candles[i].time, price: num(candles[i].close), dir,
                    label: dir > 0 ? '국면 전환: 추세 상승' : '국면 전환: 추세 하락',
                    engineId: 'v2_regime', engineName: '🧭 CHOP·허스트'
                });
            }
        }

        const cLast = chop[n - 1] ?? 50;
        const hLast = hurst[n - 1] ?? 0.5;
        let regimeLabel = '중립 혼조';
        let hint = '추세·역추세 병행';
        if (cLast < 38.2 || hLast > 0.56) {
            regimeLabel = '강한 추세장';
            hint = '돌파·슈퍼트렌드 유리';
        } else if (cLast > 61.8 || hLast < 0.44) {
            regimeLabel = '횡보·응축장';
            hint = '평균회귀(Z-Score)·돌파 대기';
        }
        return {
            chop, hurst, signals, cLast, hLast, regimeLabel, hint,
            summary: `${regimeLabel} (CHOP ${cLast.toFixed(1)} · H ${hLast.toFixed(2)})`,
            bias: 0
        };
    }

    function computeWeinsteinMansfield(candles, isOverseas) {
        const n = candles.length;
        if (n < 20) return null;
        const curCode = String((state.stock && state.stock.code) || '').trim().toUpperCase();
        const isCryptoAlt = curCode.startsWith('KRW-') && curCode !== 'KRW-BTC';
        const isBtcSelf = curCode === 'KRW-BTC';
        // [v135 P1-04 / v136 P1-07 / v225 P1-10] Canonical TF scaling + matching benchmark TF (1W/1M/10Y)
        const tfStr = String(state.tf || '1D');
        const isIntradayTf = /^(?:\d+[mh]|minute\d*)$/.test(tfStr);
        const isWeeklyTf = /^(?:1W|week|weekCandle)$/i.test(tfStr);
        const isYearlyTf = /^(?:1Y|year|yearCandle)$/i.test(tfStr);
        const isMonthlyTf = /^(?:1M|month|monthCandle)$/.test(tfStr);
        const benchPt = (isMonthlyTf || isYearlyTf) ? 'monthCandle' : (isWeeklyTf ? 'weekCandle' : 'dayCandle');
        const want10y = !isCryptoAlt && !isBtcSelf && benchPt === 'dayCandle' && n > 1300;
        if (!isBtcSelf && !isIntradayTf) ensureBenchmarkLoaded(isOverseas, isCryptoAlt, want10y, benchPt);

        const longP = isYearlyTf ? 5 : (isMonthlyTf ? 12 : (isWeeklyTf ? 30 : 150));
        const shortP = isYearlyTf ? 2 : (isMonthlyTf ? 4 : (isWeeklyTf ? 10 : 50));
        const rsWin = isYearlyTf ? 6 : (isMonthlyTf ? 24 : (isWeeklyTf ? 52 : 200));
        const slopeLookback = isYearlyTf ? 1 : (isMonthlyTf ? 2 : (isWeeklyTf ? 4 : 10));
        const maLabel = isYearlyTf ? '5년선' : (isMonthlyTf ? '12개월선' : (isWeeklyTf ? '30주선' : '150일선'));

        const closes = candles.map(c => num(c.close));
        const ma150 = computeSMA(closes, longP);
        const ma50 = computeSMA(closes, shortP);

        const ptTag = benchPt === 'dayCandle' ? (want10y ? '_10Y' : '') : `_${benchPt}`;
        const benchKey = `${isCryptoAlt ? 'CRYPTO' : (isOverseas ? 'US' : 'KR')}${ptTag}`;
        const benchFallbackKey = isCryptoAlt ? 'CRYPTO' : (isOverseas ? 'US' : 'KR');
        const benchEntry = (!isIntradayTf && !isBtcSelf) ? (state.benchCache[benchKey] || state.benchCache[benchFallbackKey] || null) : null;
        const benchLabel = isCryptoAlt ? 'vs BTC' : (isOverseas ? 'vs SPY' : 'vs KOSPI');
        const mrs = new Array(n).fill(null);
        let hasBench = false;
        const minBenchSize = isMonthlyTf ? 18 : 35;
        if (benchEntry && benchEntry.size >= minBenchSize) {
            const rawRatio = new Array(n).fill(null);
            for (let i = 0; i < n; i++) {
                const dk = dateKey(candles[i].time, isOverseas);
                const hit = lookupPriorBenchmark(benchEntry, dk);
                const bv = hit ? hit.val : null;
                if (bv && bv > 0 && closes[i] > 0) rawRatio[i] = closes[i] / bv;
            }
            const win = rsWin;
            const minRsCnt = isMonthlyTf ? 6 : (isWeeklyTf ? 15 : 30);
            let sum = 0, cnt = 0;
            const q = [];
            for (let i = 0; i < n; i++) {
                const rv = rawRatio[i];
                q.push(rv);
                if (rv !== null) { sum += rv; cnt++; }
                if (q.length > win) {
                    const old = q.shift();
                    if (old !== null) { sum -= old; cnt--; }
                }
                if (rv !== null && cnt >= minRsCnt) {
                    const base = sum / cnt;
                    if (base > 0) {
                        mrs[i] = ((rv / base) - 1) * 100;
                        hasBench = true;
                    }
                }
            }
        }

        const stages = new Int8Array(n); // 0=Warmup, 1=Base, 2=Advance, 3=Top, 4=Decline
        const signals = [];
        for (let i = slopeLookback; i < n; i++) {
            const m150 = ma150[i];
            const m150Prev = ma150[Math.max(0, i - slopeLookback)];
            const m50 = ma50[i];
            if (m150 === null || m150Prev === null) continue;
            const slopePct = ((m150 - m150Prev) / m150Prev) * 100;
            const c = closes[i];
            const rsPos = mrs[i] === null ? true : mrs[i] >= 0;

            let stg = 1;
            if (c > m150 && slopePct > 0.35 && (m50 === null || c >= m50 * 0.97)) {
                stg = 2;
            } else if (c < m150 && slopePct < -0.35) {
                stg = 4;
            } else if (c < m150 * 1.03 && slopePct <= 0.35 && slopePct >= -0.35 && m50 !== null && m50 > m150) {
                stg = 3;
            } else {
                stg = 1;
            }
            stages[i] = stg;

            // Causal Stage 2 entry or Stage 4 exit
            if (i > slopeLookback + 2 && stg === 2 && stages[i - 1] !== 2 && stages[i - 1] !== 0 && rsPos) {
                signals.push({
                    idx: i, time: candles[i].time, price: c, dir: 1,
                    label: `Stage 2 진입${mrs[i] !== null ? ` (RS ${mrs[i] >= 0 ? '+' : ''}${mrs[i].toFixed(1)})` : ''}`,
                    engineId: 'v2_weinstein', engineName: '🧭 와인스타인·RS'
                });
            } else if (i > slopeLookback + 2 && stg === 4 && stages[i - 1] !== 4 && stages[i - 1] !== 0) {
                signals.push({
                    idx: i, time: candles[i].time, price: c, dir: -1,
                    label: 'Stage 4 하락 진입',
                    engineId: 'v2_weinstein', engineName: '🧭 와인스타인·RS'
                });
            }
        }

        // [v136 P1-07] Do NOT coerce warmup 0 to false Stage 1 on short histories / IPOs
        const curStage = stages[n - 1] || 0;
        const curMrs = mrs[n - 1];
        let stageStreak = curStage > 0 ? 1 : 0;
        if (curStage > 0) {
            for (let i = n - 2; i >= 0; i--) {
                if (stages[i] === curStage) stageStreak++;
                else break;
            }
        }
        const curClose = closes[n - 1];
        const curMa150 = ma150[n - 1];
        const curMa50 = ma50[n - 1];
        const ma150DiffPct = (curMa150 && curMa150 > 0) ? ((curClose - curMa150) / curMa150) * 100 : null;
        const ma50DiffPct = (curMa50 && curMa50 > 0) ? ((curClose - curMa50) / curMa50) * 100 : null;
        const stageMeta = {
            0: { short: '준비중', name: `${maLabel} 준비중`, guide: `와인스타인 4국면 판정에는 최소 ${longP}봉(일/주봉 권장) 이상이 필요합니다`, color: '#94a3b8' },
            1: { short: 'S1 바닥', name: 'Stage 1 바닥(매집)', guide: '장기선 횡보·에너지 응축 · 거래량 동반 S2 돌파 관찰', color: '#94a3b8' },
            2: { short: 'S2 상승', name: 'Stage 2 상승(주도)', guide: `${maLabel} 우상향·강세 추세 · 눌림목/돌파 추종 유리`, color: '#34d399' },
            3: { short: 'S3 고점', name: 'Stage 3 고점(분산)', guide: '상승 탄력 둔화·변동성 확대 · 지지 이탈 분할 경계', color: '#fbbf24' },
            4: { short: 'S4 하락', name: 'Stage 4 하락(약세)', guide: `${maLabel} 하향·약세 추세 · 바닥(S1) 전환 전 추격 주의`, color: '#f87171' }
        };
        const stgInfo = stageMeta[curStage] || stageMeta[0];
        const maTxt = ma150DiffPct !== null
            ? ` · ${maLabel} ${ma150DiffPct >= 0 ? '+' : ''}${ma150DiffPct.toFixed(1)}%`
            : ` · ${maLabel} 준비중(${n}/${longP}봉)`;
        // [v226 U9 / v230 P2-11] 60-bar Rolling Beta (β) & Annualized Jensen Alpha (α) vs active benchmark (holiday-dup safe)
        let beta60 = null, alphaAnnPct = null;
        if (benchEntry && benchEntry.size >= minBenchSize && !isIntradayTf && !isBtcSelf && n >= 25) {
            const benchMap = benchEntry instanceof Map ? benchEntry : benchEntry.map;
            const winBA = Math.min(60, n - 1);
            const rS = [], rB = [];
            // [v232 P1-10 / v236 C01] Exact date-matched pairs with bounded calendar gap using benchEntry.map
            const maxGapDays = isYearlyTf ? 400 : (isMonthlyTf ? 45 : (isWeeklyTf ? 14 : 5));
            const dayMs = (dk) => Date.parse(`${dk}T00:00:00Z`);
            let prevExactC = null, prevExactB = null, prevExactMs = NaN;
            for (let i = Math.max(0, n - winBA - 1); i < n; i++) {
                const c1 = closes[i];
                const d1 = dateKey(candles[i].time, isOverseas);
                const exactB = (d1 && benchMap) ? benchMap.get(d1) : null;
                if (c1 > 0 && exactB != null && exactB > 0) {
                    const curMs = dayMs(d1);
                    if (prevExactC > 0 && prevExactB > 0 && Number.isFinite(prevExactMs) && Number.isFinite(curMs)) {
                        const gapD = (curMs - prevExactMs) / 86400000;
                        if (gapD > 0 && gapD <= maxGapDays) {
                            rS.push((c1 / prevExactC) - 1);
                            rB.push((exactB / prevExactB) - 1);
                        }
                    }
                    prevExactC = c1;
                    prevExactB = exactB;
                    prevExactMs = curMs;
                }
            }
            if (rS.length >= 20) {
                const mS = rS.reduce((a, x) => a + x, 0) / rS.length;
                const mB = rB.reduce((a, x) => a + x, 0) / rB.length;
                let cov = 0, varB = 0;
                for (let k = 0; k < rS.length; k++) {
                    cov += (rS[k] - mS) * (rB[k] - mB);
                    varB += (rB[k] - mB) * (rB[k] - mB);
                }
                if (varB > 1e-10) {
                    beta60 = Math.max(-3, Math.min(5, cov / varB));
                    const isYearlyTf = /^(?:1Y|year|yearCandle)$/i.test(tfStr);
                    const annFactor = isYearlyTf ? 1 : (isMonthlyTf ? 12 : (isWeeklyTf ? 52 : (isCryptoAlt ? 365 : 252)));
                    const rfAnn = isOverseas ? 0.042 : 0.03;
                    const rfBar = rfAnn / annFactor;
                    alphaAnnPct = Math.max(-99, Math.min(200, ((mS - rfBar) - beta60 * (mB - rfBar)) * annFactor * 100));
                }
            }
        }
        const baTxt = (beta60 !== null && alphaAnnPct !== null)
            ? ` · β${beta60.toFixed(2)} α${alphaAnnPct >= 0 ? '+' : ''}${alphaAnnPct.toFixed(1)}%`
            : '';
        const rsTxt = isIntradayTf
            ? ' · RS(일/주봉 전용)'
            : (isBtcSelf
                ? ' · BTC 기준자산'
                : (curMrs !== null ? ` · RS(${benchLabel}) ${curMrs >= 0 ? '+' : ''}${curMrs.toFixed(1)}%${baTxt}` : (hasBench ? '' : ' · RS 대기')));
        const streakLabel = curStage > 0 ? `${stageStreak}봉째` : `${n}/${longP}봉`;
        const detailText = `${stgInfo.name} (${streakLabel}${maTxt}${rsTxt}) — ${stgInfo.guide}`;
        return {
            ma150, ma50, mrs, stages, signals, hasBench, rsAvailable: hasBench, curStage, curMrs, beta60, alphaAnnPct,
            stageStreak, ma150DiffPct, ma50DiffPct, stageMeta, detailText,
            benchLabel: isCryptoAlt ? 'BTC(KRW-BTC)' : (isBtcSelf ? 'BTC 기준' : (isOverseas ? 'SPY' : 'KOSPI(200)')),
            summary: `${stgInfo.name} (${curStage > 0 ? `${stageStreak}봉` : `${n}/${longP}봉`}${maTxt}${rsTxt})`,
            bias: curStage === 2 ? 1 : (curStage === 4 ? -1 : 0)
        };
    }

    // =========================================================================
    // PACK C: #5 TD SEQUENTIAL (9/13/TDST), #11 AUTO ELLIOTT WAVE, #15 TPO
    // =========================================================================
    function computeTDSequential(candles) {
        const n = candles.length;
        if (n < 15) return null;
        const buySetup = new Int8Array(n);
        const sellSetup = new Int8Array(n);
        const buyCD = new Int8Array(n);
        const sellCD = new Int8Array(n);
        const tdstLines = []; // { startIdx, endIdx, price, dir }
        const signals = [];

        let bCnt = 0, sCnt = 0;
        let bCdActive = false, bCdVal = 0;
        let sCdActive = false, sCdVal = 0;

        for (let i = 4; i < n; i++) {
            const c = num(candles[i].close);
            const c4 = num(candles[i - 4].close);
            if (c < c4) {
                bCnt = (bCnt % 9) + 1;
                sCnt = 0;
            } else if (c > c4) {
                sCnt = (sCnt % 9) + 1;
                bCnt = 0;
            } else {
                bCnt = 0;
                sCnt = 0;
            }
            buySetup[i] = bCnt;
            sellSetup[i] = sCnt;

            if (bCnt === 9) {
                bCdActive = true; bCdVal = 0; sCdActive = false;
                const s1Idx = i - 8;
                tdstLines.push({ startIdx: s1Idx, endIdx: Math.min(n - 1, i + 25), price: num(candles[s1Idx].high), dir: -1, label: 'TDST 저항' });
                signals.push({ idx: i, time: candles[i].time, price: c, dir: 1, label: 'TD 매수소진 9', engineId: 'v2_tdseq', engineName: '⏱️ TD 시퀀셜' });
            }
            if (sCnt === 9) {
                sCdActive = true; sCdVal = 0; bCdActive = false;
                const s1Idx = i - 8;
                tdstLines.push({ startIdx: s1Idx, endIdx: Math.min(n - 1, i + 25), price: num(candles[s1Idx].low), dir: 1, label: 'TDST 지지' });
                signals.push({ idx: i, time: candles[i].time, price: c, dir: -1, label: 'TD 매도소진 9', engineId: 'v2_tdseq', engineName: '⏱️ TD 시퀀셜' });
            }

            if (bCdActive && i >= 2 && c <= num(candles[i - 2].low)) {
                bCdVal++;
                buyCD[i] = bCdVal;
                if (bCdVal === 13) {
                    bCdActive = false;
                    signals.push({ idx: i, time: candles[i].time, price: c, dir: 1, label: 'TD 카운트다운 13(바닥)', engineId: 'v2_tdseq', engineName: '⏱️ TD 시퀀셜' });
                }
            }
            if (sCdActive && i >= 2 && c >= num(candles[i - 2].high)) {
                sCdVal++;
                sellCD[i] = sCdVal;
                if (sCdVal === 13) {
                    sCdActive = false;
                    signals.push({ idx: i, time: candles[i].time, price: c, dir: -1, label: 'TD 카운트다운 13(고점)', engineId: 'v2_tdseq', engineName: '⏱️ TD 시퀀셜' });
                }
            }
        }
        const activeTdst = tdstLines.slice(-4);
        const lastB = buySetup[n - 1], lastS = sellSetup[n - 1];
        const curTxt = lastB > 0 ? `매수 셋업 ${lastB}/9` : (lastS > 0 ? `매도 셋업 ${lastS}/9` : '대기');
        return {
            buySetup, sellSetup, buyCD, sellCD, tdstLines: activeTdst, signals,
            summary: `TD ${curTxt}`,
            bias: lastB >= 8 ? 1 : (lastS >= 8 ? -1 : 0)
        };
    }

    function computeAutoElliott(candles) {
        const n = candles.length;
        if (n < 50) return null;
        const atr = computeATR(candles, 14);
        const start = Math.max(0, n - 200);

        function buildZigZag(atrMult, pctMin) {
            const pivots = [];
            let dir = 0;
            let extIdx = start;
            let extPx = num(candles[start].close);
            for (let i = start + 1; i < n; i++) {
                const h = num(candles[i].high);
                const l = num(candles[i].low);
                const thr = Math.max(atr[i] * atrMult, extPx * pctMin);
                if (dir === 0) {
                    if (h - extPx >= thr) {
                        pivots.push({ idx: extIdx, time: candles[extIdx].time, price: num(candles[extIdx].low), type: 'L' });
                        dir = 1; extIdx = i; extPx = h;
                    } else if (extPx - l >= thr) {
                        pivots.push({ idx: extIdx, time: candles[extIdx].time, price: num(candles[extIdx].high), type: 'H' });
                        dir = -1; extIdx = i; extPx = l;
                    }
                } else if (dir === 1) {
                    if (h > extPx) { extIdx = i; extPx = h; }
                    else if (extPx - l >= thr) {
                        pivots.push({ idx: extIdx, time: candles[extIdx].time, price: extPx, type: 'H' });
                        dir = -1; extIdx = i; extPx = l;
                    }
                } else {
                    if (l < extPx) { extIdx = i; extPx = l; }
                    else if (h - extPx >= thr) {
                        pivots.push({ idx: extIdx, time: candles[extIdx].time, price: extPx, type: 'L' });
                        dir = 1; extIdx = i; extPx = h;
                    }
                }
            }
            pivots.push({ idx: extIdx, time: candles[extIdx].time, price: extPx, type: dir >= 0 ? 'H' : 'L', forming: true });
            return pivots;
        }

        // Adaptively relax threshold on low-volatility stocks so meaningful wave swings always resolve
        let pivots = buildZigZag(2.2, 0.028);
        if (pivots.length < 4) pivots = buildZigZag(1.4, 0.015);
        if (pivots.length < 4) pivots = buildZigZag(0.8, 0.006);
        if (pivots.length < 4) return null;

        // Validate 5-wave Impulse (3 Elliott cardinal rules) on most recent 6 pivots, else label ABC
        let waveSet = null;
        for (let end = pivots.length - 1; end >= 5; end--) {
            const p = pivots.slice(end - 5, end + 1);
            // Bullish 1-2-3-4-5: L-H-L-H-L-H
            if (p[0].type === 'L' && p[1].type === 'H' && p[2].type === 'L' && p[3].type === 'H' && p[4].type === 'L' && p[5].type === 'H') {
                const w1 = p[1].price - p[0].price;
                const w3 = p[3].price - p[2].price;
                const w5 = p[5].price - p[4].price;
                const rule1 = p[2].price > p[0].price;       // Wave 2 never below Wave 1 origin
                const rule2 = !(w3 < w1 && w3 < w5);         // Wave 3 never shortest
                const rule3 = p[4].price > p[1].price * 0.98;// Wave 4 no major overlap with Wave 1
                if (w1 > 0 && w3 > 0 && w5 > 0 && rule1 && rule2 && rule3) {
                    waveSet = {
                        kind: 'impulse_bull',
                        points: p.map((pt, k) => ({ ...pt, label: k === 0 ? '0' : `(${k})` })),
                        fibTarget: p[4].price + w1 * 1.0,
                        summary: '엘리엇 상승 5파 구조 (진행 점선)',
                        bias: 1
                    };
                    break;
                }
            }
            // Bearish 1-2-3-4-5: H-L-H-L-H-L
            if (p[0].type === 'H' && p[1].type === 'L' && p[2].type === 'H' && p[3].type === 'L' && p[4].type === 'H' && p[5].type === 'L') {
                const w1 = p[0].price - p[1].price;
                const w3 = p[2].price - p[3].price;
                const w5 = p[4].price - p[5].price;
                const rule1 = p[2].price < p[0].price;
                const rule2 = !(w3 < w1 && w3 < w5);
                const rule3 = p[4].price < p[1].price * 1.02;
                if (w1 > 0 && w3 > 0 && w5 > 0 && rule1 && rule2 && rule3) {
                    waveSet = {
                        kind: 'impulse_bear',
                        points: p.map((pt, k) => ({ ...pt, label: k === 0 ? '0' : `(${k})` })),
                        fibTarget: p[4].price - w1 * 1.0,
                        summary: '엘리엇 하락 5파 구조 (진행 점선)',
                        bias: -1
                    };
                    break;
                }
            }
        }
        // Fallback: label latest 4 pivots as A-B-C corrective or 1-2-3 impulse start
        if (!waveSet && pivots.length >= 4) {
            const p = pivots.slice(-4);
            const isUp = p[3].price > p[0].price;
            waveSet = {
                kind: isUp ? 'abc_up' : 'abc_down',
                points: p.map((pt, k) => ({ ...pt, label: ['0', '(A)', '(B)', '(C)'][k] })),
                fibTarget: isUp ? (p[2].price + Math.abs(p[1].price - p[0].price)) : (p[2].price - Math.abs(p[1].price - p[0].price)),
                summary: isUp ? '엘리엇 반등파 (A-B-C)' : '엘리엇 조정파 (A-B-C)',
                bias: isUp ? 1 : -1
            };
        }
        return waveSet;
    }

    function computeTPO(candles) {
        const n = candles.length;
        if (n < 30) return null;
        // Compute Time Price Opportunity over recent 60 bars (equal weight per bar touching a price bin)
        const win = Math.min(60, n);
        const slice = candles.slice(n - win);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < slice.length; i++) {
            const l = num(slice[i].low), h = num(slice[i].high);
            if (l < lo) lo = l;
            if (h > hi) hi = h;
        }
        if (!(hi > lo)) return null;
        const bins = 24;
        const step = (hi - lo) / bins;
        const counts = new Int32Array(bins);
        let totalTouches = 0;

        for (let i = 0; i < slice.length; i++) {
            const l = num(slice[i].low), h = num(slice[i].high);
            const b0 = Math.max(0, Math.min(bins - 1, Math.floor((l - lo) / step)));
            const b1 = Math.max(0, Math.min(bins - 1, Math.floor((h - lo) / step)));
            for (let b = b0; b <= b1; b++) {
                counts[b]++;
                totalTouches++;
            }
        }
        let pocBin = 0;
        for (let b = 1; b < bins; b++) {
            if (counts[b] > counts[pocBin]) pocBin = b;
        }
        // Expand 70% Value Area from tPOC
        const target = totalTouches * 0.70;
        let acc = counts[pocBin];
        let loBin = pocBin, hiBin = pocBin;
        while (acc < target && (loBin > 0 || hiBin < bins - 1)) {
            const upVal = hiBin < bins - 1 ? counts[hiBin + 1] : -1;
            const dnVal = loBin > 0 ? counts[loBin - 1] : -1;
            if (upVal >= dnVal && hiBin < bins - 1) { hiBin++; acc += counts[hiBin]; }
            else if (loBin > 0) { loBin--; acc += counts[loBin]; }
            else break;
        }
        const tPoc = lo + (pocBin + 0.5) * step;
        const vah = lo + (hiBin + 1) * step;
        const val = lo + loBin * step;
        const singlePrints = [];
        for (let b = 1; b < bins - 1; b++) {
            if (counts[b] === 1) singlePrints.push(lo + (b + 0.5) * step);
        }
        // [v226 U10 / v230 P1-11 + UP-7] Calendar-Anchored Immutable Multi-Session Untested Naked POC (nPOC)
        const nakedPocs = [];
        const tfStrTpo = String(state.tf || '1D');
        // [v243 Z04] Case-sensitive minute/hour check so Monthly '1M' is never misclassified as intraday
        const isIntraTpo = /^(?:\d+[mhH]|minute\d*)$/.test(tfStrTpo);
        const isMultiHourTpo = /^(?:[2-9]\d*h|1[2-9]\d*m|240m|480m|minute(?:120|240|480))$/i.test(tfStrTpo);
        const isOneHourTpo = /^(?:1h|60m|minute60)$/i.test(tfStrTpo);
        const isWeeklyTpo = /^(?:1W|week|weekCandle)$/i.test(tfStrTpo);
        const isMonthlyTpo = /^(?:1M|month|monthCandle)$/.test(tfStrTpo);
        const isYearlyTpo = /^(?:1Y|year|yearCandle)$/i.test(tfStrTpo);
        const isoWeekKeyOf = (dk) => {
            const dt = new Date(`${dk.slice(0, 10)}T00:00:00Z`);
            if (!Number.isFinite(dt.getTime())) return dk.slice(0, 7);
            const dayNum = (dt.getUTCDay() + 6) % 7;
            dt.setUTCDate(dt.getUTCDate() - dayNum + 3);
            const jan4 = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
            const wk = 1 + Math.round(((dt - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
            return `${dt.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
        };
        const bucketKeyOf = (t) => {
            const dk = dateKey(t, !!state.isOverseas);
            if (!dk || dk.length < 7) return '';
            if (isMultiHourTpo) return isoWeekKeyOf(dk);
            if (isIntraTpo) return dk.slice(0, 10);
            if (isYearlyTpo) return `${Math.floor(parseInt(dk.slice(0, 4), 10) / 5) * 5}s`;
            if (isMonthlyTpo) return dk.slice(0, 4);
            if (isWeeklyTpo) {
                const mo = parseInt(dk.slice(5, 7), 10) || 1;
                return `${dk.slice(0, 4)}-Q${Math.ceil(mo / 3)}`;
            }
            return dk.slice(0, 7);
        };
        if (n >= 24) {
            const sessions = [];
            let curKey = null;
            let curStart = 0;
            for (let i = 0; i < n; i++) {
                const bk = bucketKeyOf(candles[i].time) || `blk_${Math.floor(i / 20)}`;
                if (bk !== curKey) {
                    if (curKey !== null) sessions.push({ key: curKey, s0: curStart, sEnd: i - 1 });
                    curKey = bk;
                    curStart = i;
                }
            }
            if (curKey !== null) sessions.push({ key: curKey, s0: curStart, sEnd: n - 1 });
            const completed = sessions.slice(0, Math.max(0, sessions.length - 1)).slice(-14);
            const minSessBars = isYearlyTpo ? 3 : (isMonthlyTpo ? 4 : (isWeeklyTpo || isMultiHourTpo ? 6 : (isOneHourTpo ? 5 : 8)));
            for (let si = 0; si < completed.length; si++) {
                const { key: sKey, s0, sEnd } = completed[si];
                if (sEnd - s0 + 1 < minSessBars || sEnd >= n - 1) continue;
                let sLo = Infinity, sHi = -Infinity;
                for (let k = s0; k <= sEnd; k++) {
                    const l = num(candles[k].low), h = num(candles[k].high);
                    if (l < sLo) sLo = l;
                    if (h > sHi) sHi = h;
                }
                if (!(sHi > sLo)) continue;
                const sBins = 16;
                const sStep = (sHi - sLo) / sBins;
                const sCnt = new Int32Array(sBins);
                for (let k = s0; k <= sEnd; k++) {
                    const b0 = Math.max(0, Math.min(sBins - 1, Math.floor((num(candles[k].low) - sLo) / sStep)));
                    const b1 = Math.max(0, Math.min(sBins - 1, Math.floor((num(candles[k].high) - sLo) / sStep)));
                    for (let b = b0; b <= b1; b++) sCnt[b]++;
                }
                let bestB = 0;
                for (let b = 1; b < sBins; b++) if (sCnt[b] > sCnt[bestB]) bestB = b;
                const sPoc = sLo + (bestB + 0.5) * sStep;
                // Strictly causal mitigation check: touched by any bar strictly after session closes?
                let mitigated = false;
                for (let k = sEnd + 1; k < n; k++) {
                    if (num(candles[k].low) <= sPoc && num(candles[k].high) >= sPoc) {
                        mitigated = true;
                        break;
                    }
                }
                if (!mitigated) {
                    nakedPocs.push({ price: sPoc, startIdx: sEnd, time: candles[sEnd].time, sessionKey: sKey });
                }
            }
        }
        const activeNakedPocs = nakedPocs.slice(-4);
        const curC = num(candles[n - 1].close);
        const pos = curC > vah ? 'VA 상단 돌파' : (curC < val ? 'VA 하단 이탈' : '가치영역(VA) 내부');
        return {
            lo, hi, step, bins, counts, maxCount: counts[pocBin] || 1,
            tPoc, vah, val, singlePrints, nakedPocs: activeNakedPocs,
            summary: `tPOC ${fmtPx(tPoc)} · ${pos}${activeNakedPocs.length ? ` · nPOC ${activeNakedPocs.length}개` : ''}`,
            bias: curC > vah ? 1 : (curC < val ? -1 : 0)
        };
    }

    // =========================================================================
    // PACK D: #6 KALMAN, #8 GAUSSIAN 4-POLE, #12 KAMA/ER, #13 EHLERS SS + LAGUERRE
    // =========================================================================
    function computeKalman(candles) {
        const n = candles.length;
        if (n < 20) return null;
        const Q = 0.015;
        const R = 0.25;
        const est = new Float64Array(n);
        const dir = new Int8Array(n);
        const levels = []; // dynamic support/resistance on trend flips
        const signals = [];

        let x = num(candles[0].close);
        let P = 1.0;
        est[0] = x;

        for (let i = 1; i < n; i++) {
            const z = num(candles[i].close);
            const xPred = x;
            const pPred = P + Q;
            const K = pPred / (pPred + R);
            x = xPred + K * (z - xPred);
            P = (1 - K) * pPred;
            est[i] = x;
            dir[i] = x >= est[i - 1] ? 1 : -1;

            if (i >= 15 && dir[i] !== dir[i - 1] && dir[i - 1] !== 0) {
                levels.push({ startIdx: i, price: x, dir: dir[i] });
                signals.push({
                    idx: i, time: candles[i].time, price: z, dir: dir[i],
                    label: dir[i] > 0 ? '칼만 상승 전환' : '칼만 하락 전환',
                    engineId: 'v2_kalman', engineName: '🛰️ 칼만 필터'
                });
            }
        }
        const curDir = dir[n - 1];
        return {
            est, dir, levels: levels.slice(-4), signals,
            summary: curDir > 0 ? `칼만 상승 (${fmtPx(est[n - 1])})` : `칼만 하락 (${fmtPx(est[n - 1])})`,
            bias: curDir
        };
    }

    function computeGaussianChannel(candles, period = 34, mult = 1.414) {
        const n = candles.length;
        if (n < 40) return null;
        const tr = computeTR(candles);
        const hlc3 = candles.map(c => (num(c.high) + num(c.low) + num(c.close)) / 3);

        // Ehlers 4-Pole Gaussian filter coefficients
        const beta = (1 - Math.cos((2 * Math.PI) / period)) / (Math.pow(2, 1 / 4) - 1);
        const alpha = -beta + Math.sqrt(beta * beta + 2 * beta);
        const a4 = Math.pow(alpha, 4);
        const om = 1 - alpha;

        function filter4Pole(src) {
            const f = new Float64Array(n);
            for (let i = 0; i < n; i++) {
                const s = src[i];
                const f1 = i >= 1 ? f[i - 1] : s;
                const f2 = i >= 2 ? f[i - 2] : s;
                const f3 = i >= 3 ? f[i - 3] : s;
                const f4 = i >= 4 ? f[i - 4] : s;
                f[i] = a4 * s + 4 * om * f1 - 6 * om * om * f2 + 4 * Math.pow(om, 3) * f3 - Math.pow(om, 4) * f4;
            }
            return f;
        }

        const mid = filter4Pole(hlc3);
        const trF = filter4Pole(tr);
        const upper = new Float64Array(n);
        const lower = new Float64Array(n);
        const dir = new Int8Array(n);
        const signals = [];

        for (let i = 0; i < n; i++) {
            upper[i] = mid[i] + trF[i] * mult;
            lower[i] = mid[i] - trF[i] * mult;
            dir[i] = i > 0 ? (mid[i] >= mid[i - 1] ? 1 : -1) : 1;
            if (i >= 30) {
                const c = num(candles[i].close);
                const pc = num(candles[i - 1].close);
                if (c > upper[i] && pc <= upper[i - 1] && dir[i] > 0) {
                    signals.push({ idx: i, time: candles[i].time, price: c, dir: 1, label: '가우시안 상단 돌파', engineId: 'v2_gaussian', engineName: '🛰️ 가우시안 4극' });
                } else if (c < lower[i] && pc >= lower[i - 1] && dir[i] < 0) {
                    signals.push({ idx: i, time: candles[i].time, price: c, dir: -1, label: '가우시안 하단 이탈', engineId: 'v2_gaussian', engineName: '🛰️ 가우시안 4극' });
                }
            }
        }
        const lastDir = dir[n - 1];
        return {
            mid, upper, lower, dir, signals,
            summary: lastDir > 0 ? '가우시안 구름 상승' : '가우시안 구름 하락',
            bias: lastDir
        };
    }

    function computeKAMA(candles, erPeriod = 10, fastP = 2, slowP = 30) {
        const n = candles.length;
        if (n < erPeriod + 5) return null;
        const closes = candles.map(c => num(c.close));
        const kama = new Float64Array(n);
        const er = new Float64Array(n);
        const fastSC = 2 / (fastP + 1);
        const slowSC = 2 / (slowP + 1);
        const signals = [];

        kama[0] = closes[0];
        for (let i = 1; i < n; i++) {
            if (i < erPeriod) {
                kama[i] = closes[i];
                er[i] = 0.5;
                continue;
            }
            const change = Math.abs(closes[i] - closes[i - erPeriod]);
            let volatility = 0;
            for (let j = i - erPeriod + 1; j <= i; j++) volatility += Math.abs(closes[j] - closes[j - 1]);
            const curEr = volatility > 1e-9 ? change / volatility : 0;
            er[i] = curEr;
            const sc = Math.pow(curEr * (fastSC - slowSC) + slowSC, 2);
            kama[i] = kama[i - 1] + sc * (closes[i] - kama[i - 1]);

            if (i >= erPeriod + 5 && curEr >= 0.30) {
                if (closes[i] > kama[i] && closes[i - 1] <= kama[i - 1]) {
                    signals.push({ idx: i, time: candles[i].time, price: closes[i], dir: 1, label: `KAMA 돌파 (ER ${curEr.toFixed(2)})`, engineId: 'v2_kama', engineName: '🛰️ KAMA·ER' });
                } else if (closes[i] < kama[i] && closes[i - 1] >= kama[i - 1]) {
                    signals.push({ idx: i, time: candles[i].time, price: closes[i], dir: -1, label: `KAMA 이탈 (ER ${curEr.toFixed(2)})`, engineId: 'v2_kama', engineName: '🛰️ KAMA·ER' });
                }
            }
        }
        const curEr = er[n - 1];
        const above = closes[n - 1] >= kama[n - 1];
        return {
            kama, er, signals, curEr,
            summary: `KAMA ${above ? '상회' : '하회'} (ER ${curEr.toFixed(2)})`,
            bias: curEr >= 0.30 ? (above ? 1 : -1) : 0
        };
    }

    function computeEhlersLaguerre(candles, period = 18, gamma = 0.65) {
        const n = candles.length;
        if (n < 25) return null;
        const closes = candles.map(c => num(c.close));
        const ss = new Float64Array(n);
        const lagRsi = new Float64Array(n);
        const signals = [];

        // 2-Pole Butterworth SuperSmoother
        const a1 = Math.exp(-Math.SQRT2 * Math.PI / period);
        const b1 = 2 * a1 * Math.cos(Math.SQRT2 * Math.PI / period);
        const c2 = b1;
        const c3 = -a1 * a1;
        const c1 = 1 - c2 - c3;

        let L0 = closes[0], L1 = closes[0], L2 = closes[0], L3 = closes[0];
        for (let i = 0; i < n; i++) {
            const c = closes[i];
            if (i < 2) {
                ss[i] = c;
            } else {
                ss[i] = c1 * (c + closes[i - 1]) * 0.5 + c2 * ss[i - 1] + c3 * ss[i - 2];
            }
            // Laguerre 4-stage filter & Laguerre RSI
            const prevL0 = L0, prevL1 = L1, prevL2 = L2;
            L0 = (1 - gamma) * c + gamma * prevL0;
            L1 = -gamma * L0 + prevL0 + gamma * prevL1;
            L2 = -gamma * L1 + prevL1 + gamma * prevL2;
            L3 = -gamma * L2 + prevL2 + gamma * L3;
            let cu = 0, cd = 0;
            if (L0 >= L1) cu += L0 - L1; else cd += L1 - L0;
            if (L1 >= L2) cu += L1 - L2; else cd += L2 - L1;
            if (L2 >= L3) cu += L2 - L3; else cd += L3 - L2;
            lagRsi[i] = (cu + cd) > 1e-9 ? cu / (cu + cd) : 0.5;

            if (i >= 20) {
                if (lagRsi[i] > 0.20 && lagRsi[i - 1] <= 0.20 && c >= ss[i] * 0.985) {
                    signals.push({ idx: i, time: candles[i].time, price: c, dir: 1, label: 'Laguerre 과매도 반등', engineId: 'v2_ehlers', engineName: '🛰️ Ehlers·Laguerre' });
                } else if (lagRsi[i] < 0.80 && lagRsi[i - 1] >= 0.80 && c <= ss[i] * 1.015) {
                    signals.push({ idx: i, time: candles[i].time, price: c, dir: -1, label: 'Laguerre 과매수 꺾임', engineId: 'v2_ehlers', engineName: '🛰️ Ehlers·Laguerre' });
                }
            }
        }
        const curLag = lagRsi[n - 1];
        return {
            ss, lagRsi, signals, curLag,
            summary: `Laguerre ${(curLag * 100).toFixed(0)} (${curLag <= 0.2 ? '과매도' : (curLag >= 0.8 ? '과매수' : '중립')})`,
            bias: curLag <= 0.2 ? 1 : (curLag >= 0.8 ? -1 : 0)
        };
    }

    // =========================================================================
    // PACK E: #9 ROLLING Z-SCORE (VW), #10 DONCHIAN TURTLE, #14 POLY REG VP
    // =========================================================================
    function computeZScore(candles, period = 20) {
        const n = candles.length;
        if (n < period + 5) return null;
        const meanArr = new Array(n).fill(null);
        const up2 = new Array(n).fill(null);
        const dn2 = new Array(n).fill(null);
        const zArr = new Array(n).fill(null);
        const signals = [];

        for (let i = period - 1; i < n; i++) {
            // [v216 Q5] Preserve fractional crypto volumes (<1.0 BTC) instead of clamping Math.max(1, vol); fallback to equal weight only if entire window sumW === 0
            let rawSumW = 0;
            for (let j = i - period + 1; j <= i; j++) rawSumW += Math.max(0, num(candles[j].volume, 0));
            const useRawVol = rawSumW > 0;
            let sumW = 0, sumWC = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const w = useRawVol ? Math.max(0, num(candles[j].volume, 0)) : 1;
                sumW += w;
                sumWC += w * num(candles[j].close);
            }
            const mu = sumW > 0 ? (sumWC / sumW) : num(candles[i].close);
            let varSum = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const w = useRawVol ? Math.max(0, num(candles[j].volume, 0)) : 1;
                const d = num(candles[j].close) - mu;
                varSum += w * d * d;
            }
            const sd = sumW > 0 ? Math.sqrt(varSum / sumW) : 0;
            meanArr[i] = mu;
            up2[i] = mu + 2.0 * sd;
            dn2[i] = mu - 2.0 * sd;
            const z = sd > 1e-9 ? (num(candles[i].close) - mu) / sd : 0;
            zArr[i] = z;

            if (i > period && zArr[i - 1] !== null) {
                if (zArr[i - 1] <= -2.0 && z > -2.0) {
                    signals.push({ idx: i, time: candles[i].time, price: num(candles[i].close), dir: 1, label: `Z-Score 과매도 복귀 (${z.toFixed(1)}σ)`, engineId: 'v2_zscore', engineName: '📐 Z-Score 회귀' });
                } else if (zArr[i - 1] >= 2.0 && z < 2.0) {
                    signals.push({ idx: i, time: candles[i].time, price: num(candles[i].close), dir: -1, label: `Z-Score 과매수 복귀 (${z.toFixed(1)}σ)`, engineId: 'v2_zscore', engineName: '📐 Z-Score 회귀' });
                }
            }
        }
        const curZ = zArr[n - 1] ?? 0;
        return {
            meanArr, up2, dn2, zArr, signals, curZ,
            summary: `VW-Z ${curZ >= 0 ? '+' : ''}${curZ.toFixed(2)}σ`,
            bias: curZ <= -1.8 ? 1 : (curZ >= 1.8 ? -1 : 0)
        };
    }

    function computeDonchianTurtle(candles) {
        const n = candles.length;
        if (n < 21) return null;
        const atr20 = computeATR(candles, 20);
        const hi20 = new Array(n).fill(null);
        const lo20 = new Array(n).fill(null);
        const lo10 = new Array(n).fill(null);
        const hi55 = new Array(n).fill(null);
        const signals = [];

        let lastBreak = null;
        for (let i = 20; i < n; i++) {
            // Causal prior-bar channel (exclude current bar i so breakout is genuine!)
            let h20 = -Infinity, l20 = Infinity, l10 = Infinity, h55 = -Infinity;
            for (let j = i - 20; j < i; j++) {
                const h = num(candles[j].high), l = num(candles[j].low);
                if (h > h20) h20 = h;
                if (l < l20) l20 = l;
            }
            for (let j = i - 10; j < i; j++) {
                const l = num(candles[j].low);
                if (l < l10) l10 = l;
            }
            if (i >= 55) {
                for (let j = i - 55; j < i; j++) {
                    const h = num(candles[j].high);
                    if (h > h55) h55 = h;
                }
                hi55[i] = h55;
            }
            hi20[i] = h20; lo20[i] = l20; lo10[i] = l10;

            const c = num(candles[i].close);
            const pc = num(candles[i - 1].close);
            const N = atr20[i];
            if (c > h20 && pc <= (hi20[i - 1] || h20)) {
                lastBreak = { idx: i, entry: c, N, add1: c + 0.5 * N, add2: c + 1.0 * N, sl: c - 2.0 * N };
                signals.push({ idx: i, time: candles[i].time, price: c, dir: 1, label: '터틀 20일 돌파', engineId: 'v2_turtle', engineName: '📐 돈치안·터틀' });
            } else if (c < lo10[i] && pc >= (lo10[i - 1] || lo10[i])) {
                signals.push({ idx: i, time: candles[i].time, price: c, dir: -1, label: '터틀 10일 청산', engineId: 'v2_turtle', engineName: '📐 돈치안·터틀' });
            }
        }
        const curC = num(candles[n - 1].close);
        const curN = atr20[n - 1];
        const nearHi = hi20[n - 1] && curC >= hi20[n - 1] * 0.98;
        return {
            hi20, lo20, lo10, hi55, atr20, lastBreak, signals,
            summary: `돈치안 20 (${nearHi ? '돌파권' : '채널내'}) · N=${fmtPx(curN)}`,
            bias: nearHi ? 1 : 0
        };
    }

    function computePolyRegVP(candles, win = 120) {
        const n = candles.length;
        if (n < 40) return null;
        const m = Math.min(win, n);
        const start = n - m;
        // Fit quadratic polynomial y = a*x^2 + b*x + c over x in [0..m-1] via 3x3 normal equations
        let s0 = m, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
        let sy = 0, sxy = 0, sx2y = 0;
        for (let k = 0; k < m; k++) {
            const x = k;
            const y = num(candles[start + k].close);
            const x2 = x * x;
            s1 += x; s2 += x2; s3 += x2 * x; s4 += x2 * x2;
            sy += y; sxy += x * y; sx2y += x2 * y;
        }
        // Solve 3x3 Gaussian elimination: [s4 s3 s2; s3 s2 s1; s2 s1 s0] * [a, b, c]^T = [sx2y, sxy, sy]^T
        const A = [
            [s4, s3, s2, sx2y],
            [s3, s2, s1, sxy],
            [s2, s1, s0, sy]
        ];
        for (let col = 0; col < 3; col++) {
            let piv = col;
            for (let r = col + 1; r < 3; r++) {
                if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
            }
            if (Math.abs(A[piv][col]) < 1e-12) return null;
            [A[col], A[piv]] = [A[piv], A[col]];
            const div = A[col][col];
            for (let j = col; j < 4; j++) A[col][j] /= div;
            for (let r = 0; r < 3; r++) {
                if (r === col) continue;
                const f = A[r][col];
                for (let j = col; j < 4; j++) A[r][j] -= f * A[col][j];
            }
        }
        const a = A[0][3], b = A[1][3], c = A[2][3];
        const curve = new Float64Array(m);
        let resVar = 0;
        for (let k = 0; k < m; k++) {
            const yHat = a * k * k + b * k + c;
            curve[k] = yHat;
            const d = num(candles[start + k].close) - yHat;
            resVar += d * d;
        }
        const sd = Math.sqrt(resVar / m);
        const curZ = sd > 1e-9 ? (num(candles[n - 1].close) - curve[m - 1]) / sd : 0;
        return {
            startIdx: start, m, curve, sd, curZ,
            summary: `2차 회귀 ${curZ >= 0 ? '+' : ''}${curZ.toFixed(1)}σ (시각가이드)`,
            bias: 0
        };
    }

    // =========================================================================
    // RECOMPUTE DISPATCHER
    // =========================================================================
    function recomputeAll() {
        const c = state.candles;
        state.results = Object.create(null);
        if (!c || c.length < 15) {
            renderOscDrawer();
            return;
        }
        const e = state.enabled;
        const safeCalc = (key, fn) => {
            try { state.results[key] = fn(); } catch (err) { state.results[key] = null; }
        };
        if (e.cvd) safeCalc('cvd', () => computeCVD(c));
        if (e.pocket) safeCalc('pocket', () => computePocketPivot(c));
        if (e.wyckoff) safeCalc('wyckoff', () => computeWyckoffVSA(c));
        if (e.regime) safeCalc('regime', () => computeRegime(c));
        if (e.weinstein) safeCalc('weinstein', () => computeWeinsteinMansfield(c, state.isOverseas));
        if (e.tdseq) safeCalc('tdseq', () => computeTDSequential(c));
        if (e.elliott) safeCalc('elliott', () => computeAutoElliott(c));
        if (e.tpo) safeCalc('tpo', () => computeTPO(c));
        if (e.kalman) safeCalc('kalman', () => computeKalman(c));
        if (e.gaussian) safeCalc('gaussian', () => computeGaussianChannel(c));
        if (e.kama) safeCalc('kama', () => computeKAMA(c));
        if (e.ehlers) safeCalc('ehlers', () => computeEhlersLaguerre(c));
        if (e.zscore) safeCalc('zscore', () => computeZScore(c));
        if (e.turtle) safeCalc('turtle', () => computeDonchianTurtle(c));
        if (e.polyvp) safeCalc('polyvp', () => computePolyRegVP(c));

        renderOscDrawer();
    }

    function triggerRedraw() {
        if (typeof state.redrawCb === 'function') {
            try { state.redrawCb(); } catch (e) {}
        }
        window.dispatchEvent(new CustomEvent('dajavata:ql2-changed'));
    }

    // =========================================================================
    // CANVAS OVERLAY RENDERER (Called right after ChartQuantLab.drawOnCanvas)
    // =========================================================================
    function drawLineSeries(ctx, ts, ser, candles, values, color, width = 1.8, dash = []) {
        let fromIdx = 0, toIdx = candles.length - 1;
        try {
            const lr = ts && typeof ts.getVisibleLogicalRange === 'function' ? ts.getVisibleLogicalRange() : null;
            if (lr && Number.isFinite(lr.from) && Number.isFinite(lr.to)) {
                fromIdx = Math.max(0, Math.floor(lr.from) - 2);
                toIdx = Math.min(candles.length - 1, Math.ceil(lr.to) + 2);
            }
        } catch (e) {}
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.beginPath();
        let started = false;
        for (let i = fromIdx; i <= toIdx; i++) {
            const v = values[i];
            if (v === null || !Number.isFinite(v)) { started = false; continue; }
            const x = ts.timeToCoordinate(candles[i].time);
            const y = ser.priceToCoordinate(v);
            if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) { started = false; continue; }
            if (!started) { ctx.moveTo(x, y); started = true; }
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
    }

    function drawOnCanvas(ctx, chartInstance, candleSeries) {
        if (!ctx || !chartInstance || !candleSeries || !state.candles.length) return;
        const ts = chartInstance.timeScale();
        const candles = state.candles;
        const W = ctx.canvas.clientWidth || ctx.canvas.width;
        const H = ctx.canvas.clientHeight || ctx.canvas.height;
        const light = isLightTheme();
        const R = state.results;

        // Sync visible bar range with bottom V2 oscillators (debounced via rAF, 0 extra DOM rebuild)
        if (state.syncMainRange && ts && typeof ts.getVisibleLogicalRange === 'function') {
            try {
                const lr = ts.getVisibleLogicalRange();
                if (lr && Number.isFinite(lr.from) && Number.isFinite(lr.to)) {
                    const sIdx = Math.max(0, Math.min(candles.length - 2, Math.floor(lr.from)));
                    const eIdx = Math.max(sIdx + 1, Math.min(candles.length - 1, Math.ceil(lr.to)));
                    if (!state.visibleRange || state.visibleRange.startIdx !== sIdx || state.visibleRange.endIdx !== eIdx) {
                        state.visibleRange = { startIdx: sIdx, endIdx: eIdx };
                        scheduleOscRedraw();
                    }
                }
            } catch (e) {}
        }

        ctx.save();
        // [v136 P1-08 / v232 P1-9] Use actual timeScale width so wide KRW-BTC price axis never clips TPO/nPOC labels
        const plotW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : Math.max(80, W - 74);
        const plotH = Math.max(40, H - 26);
        ctx.beginPath();
        ctx.rect(0, 0, plotW, plotH);
        ctx.clip();

        // 1) #3 Weinstein Stage 1~4 top labeled ribbon (17px) & 150-day(30W) / 50-day(10W) MA
        if (R.weinstein) {
            const w = R.weinstein;
            const stgFill = light
                ? { 1: 'rgba(100,116,139,0.22)', 2: 'rgba(16,185,129,0.24)', 3: 'rgba(245,158,11,0.26)', 4: 'rgba(239,68,68,0.22)' }
                : { 1: 'rgba(148,163,184,0.26)', 2: 'rgba(16,185,129,0.32)', 3: 'rgba(245,158,11,0.32)', 4: 'rgba(239,68,68,0.30)' };
            const stgAccent = { 1: '#94a3b8', 2: '#10b981', 3: '#f59e0b', 4: '#ef4444' };
            const stgLabelFull = { 1: 'S1 바닥', 2: 'S2 상승', 3: 'S3 고점', 4: 'S4 하락' };
            const stgLabelShort = { 1: 'S1', 2: 'S2', 3: 'S3', 4: 'S4' };
            const rightClip = Math.max(80, W - 74);
            const ribH = 17;

            // Group consecutive identical stages into clean visual segments
            const segs = [];
            let curSeg = null;
            for (let i = 15; i < candles.length; i++) {
                const stg = w.stages[i];
                if (!stg) { curSeg = null; continue; }
                if (!curSeg || curSeg.stg !== stg) {
                    curSeg = { stg, startIdx: i, endIdx: i };
                    segs.push(curSeg);
                } else {
                    curSeg.endIdx = i;
                }
            }

            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, rightClip, ribH + 2);
            ctx.clip();
            ctx.font = 'bold 10px Pretendard, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            segs.forEach(seg => {
                const xStart = ts.timeToCoordinate(candles[Math.max(0, seg.startIdx - 1)].time);
                const xEnd = ts.timeToCoordinate(candles[seg.endIdx].time);
                if (xStart == null && xEnd == null) return;
                const rawL = xStart != null ? xStart : 0;
                const rawR = xEnd != null ? xEnd : rightClip;
                const rx0 = Math.max(0, Math.min(rawL, rawR));
                const rx1 = Math.min(rightClip, Math.max(rawL, rawR));
                const rw = rx1 - rx0;
                if (rw < 1) return;

                ctx.fillStyle = stgFill[seg.stg];
                ctx.fillRect(rx0, 0, rw, ribH);
                // Bottom accent underline & stage transition divider
                ctx.fillStyle = stgAccent[seg.stg];
                ctx.fillRect(rx0, ribH - 2, rw, 2);
                if (rx0 > 1) {
                    ctx.fillStyle = light ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.25)';
                    ctx.fillRect(rx0, 0, 1, ribH);
                }

                // Centered segment label (no overlap guaranteed)
                if (rw >= 52) {
                    ctx.fillStyle = light ? '#0f172a' : '#f8fafc';
                    ctx.fillText(stgLabelFull[seg.stg], rx0 + rw * 0.5, ribH * 0.5 - 0.5);
                } else if (rw >= 24) {
                    ctx.fillStyle = light ? '#0f172a' : '#f8fafc';
                    ctx.fillText(stgLabelShort[seg.stg], rx0 + rw * 0.5, ribH * 0.5 - 0.5);
                }
            });
            ctx.restore();

            drawLineSeries(ctx, ts, candleSeries, candles, w.ma150, '#fbbf24', 2.0, []);
            drawLineSeries(ctx, ts, candleSeries, candles, w.ma50, 'rgba(56,189,248,0.75)', 1.3, [4, 3]);
        }

        // 2) #8 Gaussian 4-Pole Channel (Cloud)
        if (R.gaussian) {
            const g = R.gaussian;
            // Subtle fill per segment colored by trend direction
            for (let i = 1; i < candles.length; i++) {
                const x0 = ts.timeToCoordinate(candles[i - 1].time);
                const x1 = ts.timeToCoordinate(candles[i].time);
                if (x0 == null || x1 == null) continue;
                const yu0 = candleSeries.priceToCoordinate(g.upper[i - 1]);
                const yu1 = candleSeries.priceToCoordinate(g.upper[i]);
                const yl0 = candleSeries.priceToCoordinate(g.lower[i - 1]);
                const yl1 = candleSeries.priceToCoordinate(g.lower[i]);
                if (yu0 == null || yu1 == null || yl0 == null || yl1 == null) continue;
                ctx.fillStyle = g.dir[i] > 0 ? 'rgba(16,185,129,0.11)' : 'rgba(239,68,68,0.11)';
                ctx.beginPath();
                ctx.moveTo(x0, yu0); ctx.lineTo(x1, yu1); ctx.lineTo(x1, yl1); ctx.lineTo(x0, yl0);
                ctx.closePath(); ctx.fill();
            }
            drawLineSeries(ctx, ts, candleSeries, candles, g.upper, 'rgba(16,185,129,0.65)', 1.2, []);
            drawLineSeries(ctx, ts, candleSeries, candles, g.lower, 'rgba(239,68,68,0.65)', 1.2, []);
            drawLineSeries(ctx, ts, candleSeries, candles, g.mid, '#22d3ee', 1.8, []);
        }

        // 3) #14 Polynomial Linear Regression Volume Profile (2nd-order curve + ±1.5σ/±2.2σ)
        if (R.polyvp) {
            const p = R.polyvp;
            const upper1 = new Array(candles.length).fill(null);
            const lower1 = new Array(candles.length).fill(null);
            const midArr = new Array(candles.length).fill(null);
            for (let k = 0; k < p.m; k++) {
                midArr[p.startIdx + k] = p.curve[k];
                upper1[p.startIdx + k] = p.curve[k] + p.sd * 1.8;
                lower1[p.startIdx + k] = p.curve[k] - p.sd * 1.8;
            }
            drawLineSeries(ctx, ts, candleSeries, candles, midArr, '#c084fc', 1.8, [6, 3]);
            drawLineSeries(ctx, ts, candleSeries, candles, upper1, 'rgba(192,132,252,0.55)', 1.2, [3, 3]);
            drawLineSeries(ctx, ts, candleSeries, candles, lower1, 'rgba(192,132,252,0.55)', 1.2, [3, 3]);
        }

        // 4) #9 Rolling Z-Score ±2σ Bands
        if (R.zscore) {
            drawLineSeries(ctx, ts, candleSeries, candles, R.zscore.meanArr, 'rgba(148,163,184,0.75)', 1.2, [4, 4]);
            drawLineSeries(ctx, ts, candleSeries, candles, R.zscore.up2, 'rgba(244,63,94,0.75)', 1.3, [5, 3]);
            drawLineSeries(ctx, ts, candleSeries, candles, R.zscore.dn2, 'rgba(16,185,129,0.75)', 1.3, [5, 3]);
        }

        // 5) #10 Donchian Channel + Turtle 20/55 & ATR Pyramid levels
        if (R.turtle) {
            const t = R.turtle;
            drawLineSeries(ctx, ts, candleSeries, candles, t.hi20, '#38bdf8', 1.5, []);
            drawLineSeries(ctx, ts, candleSeries, candles, t.lo20, 'rgba(56,189,248,0.45)', 1.2, [4, 4]);
            drawLineSeries(ctx, ts, candleSeries, candles, t.lo10, '#f97316', 1.2, [3, 3]);
            drawLineSeries(ctx, ts, candleSeries, candles, t.hi55, 'rgba(250,204,21,0.7)', 1.3, [6, 4]);
            if (t.lastBreak && (candles.length - 1 - t.lastBreak.idx) <= 45) {
                const lb = t.lastBreak;
                const xStart = ts.timeToCoordinate(candles[lb.idx].time);
                const drawGuide = (px, lbl, col) => {
                    const y = candleSeries.priceToCoordinate(px);
                    if (y == null || xStart == null) return;
                    ctx.save();
                    ctx.strokeStyle = col;
                    ctx.lineWidth = 1.1;
                    ctx.setLineDash([4, 3]);
                    const plotRightW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : (W - 72);
                    ctx.beginPath(); ctx.moveTo(xStart, y); ctx.lineTo(plotRightW, y); ctx.stroke();
                    ctx.fillStyle = col;
                    ctx.font = 'bold 10px Pretendard, sans-serif';
                    ctx.fillText(lbl, Math.max(xStart + 4, plotRightW - 115), y - 3);
                    ctx.restore();
                };
                drawGuide(lb.add1, '+0.5N 피라미딩', '#34d399');
                drawGuide(lb.sl, '-2N 터틀손절', '#f87171');
            }
        }

        // 6) #6 Adaptive Kalman Filter & Levels
        if (R.kalman) {
            const k = R.kalman;
            for (let i = 1; i < candles.length; i++) {
                const x0 = ts.timeToCoordinate(candles[i - 1].time);
                const x1 = ts.timeToCoordinate(candles[i].time);
                const y0 = candleSeries.priceToCoordinate(k.est[i - 1]);
                const y1 = candleSeries.priceToCoordinate(k.est[i]);
                if (x0 == null || x1 == null || y0 == null || y1 == null) continue;
                ctx.strokeStyle = k.dir[i] > 0 ? '#10b981' : '#f43f5e';
                ctx.lineWidth = 2.2;
                ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
            }
            k.levels.forEach(lv => {
                const x0 = ts.timeToCoordinate(candles[lv.startIdx].time);
                const y = candleSeries.priceToCoordinate(lv.price);
                if (x0 == null || y == null) return;
                ctx.save();
                ctx.strokeStyle = lv.dir > 0 ? 'rgba(16,185,129,0.55)' : 'rgba(244,63,94,0.55)';
                ctx.setLineDash([3, 3]);
                ctx.lineWidth = 1.1;
                const plotRightW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : (W - 72);
                ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(plotRightW, y); ctx.stroke();
                ctx.restore();
            });
        }

        // 7) #12 KAMA Adaptive Line & #13 Ehlers SuperSmoother
        if (R.kama) drawLineSeries(ctx, ts, candleSeries, candles, R.kama.kama, '#f59e0b', 2.0, []);
        if (R.ehlers) drawLineSeries(ctx, ts, candleSeries, candles, R.ehlers.ss, '#e879f9', 1.8, []);

        // 8) #15 Market Profile / TPO right-edge time histogram + tPOC / VAH / VAL
        if (R.tpo) {
            const tpo = R.tpo;
            const maxBarW = 58;
            const rightX = Math.max(80, plotW - 4);
            for (let b = 0; b < tpo.bins; b++) {
                const p0 = tpo.lo + b * tpo.step;
                const p1 = p0 + tpo.step;
                const y0 = candleSeries.priceToCoordinate(p1);
                const y1 = candleSeries.priceToCoordinate(p0);
                if (y0 == null || y1 == null) continue;
                const bw = (tpo.counts[b] / tpo.maxCount) * maxBarW;
                const inVA = (p0 + p1) * 0.5 >= tpo.val && (p0 + p1) * 0.5 <= tpo.vah;
                ctx.fillStyle = tpo.counts[b] === 1
                    ? 'rgba(249,115,22,0.45)'
                    : (inVA ? 'rgba(56,189,248,0.28)' : 'rgba(148,163,184,0.16)');
                ctx.fillRect(rightX - bw, Math.min(y0, y1), bw, Math.max(2, Math.abs(y1 - y0) - 1));
            }
            const usedLabelYs = [];
            const allocTpoLabelY = (rawY) => {
                let ly = Math.max(14, Math.min(plotH - 8, rawY - 3));
                for (let tries = 0; tries < 6; tries++) {
                    if (!usedLabelYs.some(uy => Math.abs(uy - ly) < 12)) break;
                    ly -= 12;
                }
                if (ly < 14 || usedLabelYs.some(uy => Math.abs(uy - ly) < 12)) {
                    ly = Math.max(14, Math.min(plotH - 8, rawY + 11));
                    for (let tries = 0; tries < 6; tries++) {
                        if (!usedLabelYs.some(uy => Math.abs(uy - ly) < 12)) break;
                        ly += 12;
                    }
                }
                ly = Math.max(14, Math.min(plotH - 8, ly));
                usedLabelYs.push(ly);
                return ly;
            };
            const labelRightX = Math.max(90, rightX - maxBarW - 6);
            const drawTpoLine = (px, lbl, col) => {
                const y = candleSeries.priceToCoordinate(px);
                if (y == null) return;
                ctx.save();
                ctx.strokeStyle = col;
                ctx.lineWidth = 1.3;
                ctx.setLineDash([4, 3]);
                ctx.beginPath(); ctx.moveTo(plotW * 0.45, y); ctx.lineTo(rightX, y); ctx.stroke();
                ctx.fillStyle = col;
                ctx.font = 'bold 10px Pretendard, sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(lbl, labelRightX, allocTpoLabelY(y));
                ctx.restore();
            };
            drawTpoLine(tpo.tPoc, 'tPOC', '#fbbf24');
            drawTpoLine(tpo.vah, 'TPO VAH', '#38bdf8');
            drawTpoLine(tpo.val, 'TPO VAL', '#38bdf8');
            if (Array.isArray(tpo.nakedPocs) && tpo.nakedPocs.length) {
                tpo.nakedPocs.forEach(np => {
                    const ny = candleSeries.priceToCoordinate(np.price);
                    if (ny == null || ny < 8 || ny > plotH - 8) return;
                    const nx = ts.timeToCoordinate(np.time);
                    const startX = nx != null ? Math.max(4, Math.min(rightX - 30, nx)) : Math.max(4, plotW * 0.2);
                    ctx.save();
                    ctx.strokeStyle = light ? 'rgba(217,119,6,0.85)' : 'rgba(250,204,21,0.82)';
                    ctx.lineWidth = 1.4;
                    ctx.setLineDash([6, 4]);
                    ctx.beginPath(); ctx.moveTo(startX, ny); ctx.lineTo(rightX, ny); ctx.stroke();
                    ctx.fillStyle = light ? '#b45309' : '#fde047';
                    ctx.font = 'bold 10px Pretendard, sans-serif';
                    ctx.textAlign = 'right';
                    ctx.fillText(`nPOC ${fmtPx(np.price)}`, labelRightX, allocTpoLabelY(ny));
                    ctx.restore();
                });
            }
        }

        // 9) #7 Wyckoff Trading Range & SC/Spring/SOS/UTAD labels
        if (R.wyckoff) {
            const w = R.wyckoff;
            const x0 = ts.timeToCoordinate(candles[w.startIdx].time) ?? 20;
            const ySup = candleSeries.priceToCoordinate(w.sup);
            const yRes = candleSeries.priceToCoordinate(w.res);
            if (ySup != null && yRes != null) {
                ctx.save();
                ctx.strokeStyle = 'rgba(167,139,250,0.55)';
                ctx.setLineDash([5, 4]);
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                const plotRightW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : (W - 72);
                ctx.moveTo(x0, ySup); ctx.lineTo(plotRightW, ySup);
                ctx.moveTo(x0, yRes); ctx.lineTo(plotRightW, yRes);
                ctx.stroke();
                ctx.restore();
            }
            // [v239 F25] Detect inverted Y price scale so Wyckoff/Elliott/TD9/CVD/PP offsets stay outside wicks
            let _v2InvY = false;
            for (let _ki = candles.length - 1; _ki >= 0; _ki--) {
                const _kh = num(candles[_ki].high), _kl = num(candles[_ki].low);
                if (_kh > _kl) {
                    const _yh = candleSeries.priceToCoordinate(_kh), _yl = candleSeries.priceToCoordinate(_kl);
                    if (_yh != null && _yl != null && _yh !== _yl) { _v2InvY = _yl < _yh; break; }
                }
            }
            const _v2YSign = _v2InvY ? -1 : 1;
            ctx.font = 'bold 10.5px Pretendard, sans-serif';
            w.events.forEach(ev => {
                const x = ts.timeToCoordinate(ev.time);
                const y = candleSeries.priceToCoordinate(ev.price);
                if (x == null || y == null) return;
                const col = ev.dir > 0 ? '#34d399' : '#fb7185';
                ctx.fillStyle = col;
                ctx.fillText(ev.tag, x - 14, ev.dir > 0 ? y + 16 * _v2YSign : y - 8 * _v2YSign);
            });
        }

        // 10) #11 Auto Elliott Wave (Confirmed = Solid, Forming = Dashed!)
        let _v2InvY2 = false;
        for (let _ki2 = candles.length - 1; _ki2 >= 0; _ki2--) {
            const _kh2 = num(candles[_ki2].high), _kl2 = num(candles[_ki2].low);
            if (_kh2 > _kl2) {
                const _yh2 = candleSeries.priceToCoordinate(_kh2), _yl2 = candleSeries.priceToCoordinate(_kl2);
                if (_yh2 != null && _yl2 != null && _yh2 !== _yl2) { _v2InvY2 = _yl2 < _yh2; break; }
            }
        }
        const _v2S = _v2InvY2 ? -1 : 1;
        if (R.elliott && R.elliott.points && R.elliott.points.length >= 2) {
            const pts = R.elliott.points;
            for (let i = 1; i < pts.length; i++) {
                const x0 = ts.timeToCoordinate(pts[i - 1].time);
                const y0 = candleSeries.priceToCoordinate(pts[i - 1].price);
                const x1 = ts.timeToCoordinate(pts[i].time);
                const y1 = candleSeries.priceToCoordinate(pts[i].price);
                if (x0 == null || y0 == null || x1 == null || y1 == null) continue;
                ctx.save();
                ctx.strokeStyle = R.elliott.bias > 0 ? '#38bdf8' : '#fb7185';
                ctx.lineWidth = 2.0;
                ctx.setLineDash(pts[i].forming ? [6, 4] : []);
                ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                ctx.restore();
            }
            ctx.font = 'bold 11px Pretendard, sans-serif';
            pts.forEach(pt => {
                const x = ts.timeToCoordinate(pt.time);
                const y = candleSeries.priceToCoordinate(pt.price);
                if (x == null || y == null) return;
                const ty = pt.type === 'H' ? y - 10 * _v2S : y + 15 * _v2S;
                // [v136 P1-08] High-contrast light/dark theme colors for Elliott Wave labels
                ctx.fillStyle = pt.forming ? (light ? '#b45309' : '#fbbf24') : (light ? '#0369a1' : '#e0f2fe');
                ctx.fillText(pt.label + (pt.forming ? '?' : ''), x - 8, ty);
            });
        }

        // 11) #5 TD Sequential (Setup 9 / Countdown 13 / TDST lines)
        if (R.tdseq) {
            const td = R.tdseq;
            td.tdstLines.forEach(ln => {
                const x0 = ts.timeToCoordinate(candles[ln.startIdx].time);
                const x1 = ts.timeToCoordinate(candles[ln.endIdx].time);
                const y = candleSeries.priceToCoordinate(ln.price);
                if (x0 == null || x1 == null || y == null) return;
                ctx.save();
                ctx.strokeStyle = ln.dir > 0 ? 'rgba(52,211,153,0.65)' : 'rgba(251,113,133,0.65)';
                ctx.setLineDash([4, 3]);
                ctx.lineWidth = 1.2;
                ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
                ctx.restore();
            });
            let tdFrom = Math.max(4, candles.length - 180), tdTo = candles.length - 1;
            try {
                const lrTd = ts && typeof ts.getVisibleLogicalRange === 'function' ? ts.getVisibleLogicalRange() : null;
                if (lrTd && Number.isFinite(lrTd.from) && Number.isFinite(lrTd.to)) {
                    tdFrom = Math.max(4, Math.floor(lrTd.from) - 2);
                    tdTo = Math.min(candles.length - 1, Math.ceil(lrTd.to) + 2);
                }
            } catch (e) {}
            for (let i = tdFrom; i <= tdTo; i++) {
                const bs = td.buySetup[i], ss = td.sellSetup[i];
                const bc = td.buyCD[i], sc = td.sellCD[i];
                if (bs < 7 && ss < 7 && bc !== 13 && sc !== 13) continue;
                const x = ts.timeToCoordinate(candles[i].time);
                if (x == null) continue;
                if (bs >= 7) {
                    const y = candleSeries.priceToCoordinate(num(candles[i].low));
                    if (y != null) {
                        ctx.font = bs === 9 ? 'bold 12px Pretendard, sans-serif' : '10px Pretendard, sans-serif';
                        ctx.fillStyle = bs === 9 ? '#10b981' : 'rgba(16,185,129,0.75)';
                        ctx.fillText(bs === 9 ? 'TD9' : String(bs), x - (bs === 9 ? 10 : 3), y + 15 * _v2S);
                    }
                }
                if (ss >= 7) {
                    const y = candleSeries.priceToCoordinate(num(candles[i].high));
                    if (y != null) {
                        ctx.font = ss === 9 ? 'bold 12px Pretendard, sans-serif' : '10px Pretendard, sans-serif';
                        ctx.fillStyle = ss === 9 ? '#ef4444' : 'rgba(239,68,68,0.75)';
                        ctx.fillText(ss === 9 ? 'TD9' : String(ss), x - (ss === 9 ? 10 : 3), y - 7 * _v2S);
                    }
                }
                if (bc === 13 || sc === 13) {
                    const y = candleSeries.priceToCoordinate(bc === 13 ? num(candles[i].low) : num(candles[i].high));
                    if (y != null) {
                        ctx.font = 'bold 12px Pretendard, sans-serif';
                        ctx.fillStyle = light ? '#b45309' : '#facc15';
                        ctx.fillText('★13', x - 11, bc === 13 ? y + 27 * _v2S : y - 19 * _v2S);
                    }
                }
            }
        }

        // 12) #1 CVD Absorption Dots & #4 Pocket Pivot Stars (viewport-culled so 5Y/10Y pan-left never clips)
        let mkFrom = 0, mkTo = candles.length - 1;
        try {
            const lrMk = ts && typeof ts.getVisibleLogicalRange === 'function' ? ts.getVisibleLogicalRange() : null;
            if (lrMk && Number.isFinite(lrMk.from) && Number.isFinite(lrMk.to)) {
                mkFrom = Math.max(0, Math.floor(lrMk.from) - 2);
                mkTo = Math.min(candles.length - 1, Math.ceil(lrMk.to) + 2);
            }
        } catch (e) {}
        if (R.cvd) {
            R.cvd.absorptions.forEach(ab => {
                if (ab.idx != null && (ab.idx < mkFrom || ab.idx > mkTo)) return;
                const x = ts.timeToCoordinate(ab.time);
                const y = candleSeries.priceToCoordinate(ab.price);
                if (x == null || y == null) return;
                ctx.fillStyle = ab.dir > 0 ? '#a855f7' : '#f97316';
                ctx.beginPath(); ctx.arc(x, ab.dir > 0 ? y + 7 * _v2S : y - 7 * _v2S, 3.5, 0, Math.PI * 2); ctx.fill();
            });
        }
        if (R.pocket) {
            ctx.font = 'bold 11px Pretendard, sans-serif';
            R.pocket.pivots.forEach(pv => {
                if (pv.idx < mkFrom || pv.idx > mkTo) return;
                const x = ts.timeToCoordinate(pv.time);
                const y = candleSeries.priceToCoordinate(num(candles[pv.idx].low));
                if (x == null || y == null) return;
                ctx.fillStyle = '#38bdf8';
                ctx.fillText('★PP', x - 11, y + 15 * _v2S);
            });
        }

        // 13) Compact Top-Left HUD Badge Strip for Active V2 Indicators (non-overlapping)
        const hudPills = [];
        if (R.regime) hudPills.push({ t: `🧭 ${R.regime.summary}`, c: '#38bdf8' });
        if (R.weinstein) hudPills.push({ t: `📊 ${R.weinstein.summary}`, c: R.weinstein.curStage === 2 ? '#34d399' : (R.weinstein.curStage === 4 ? '#f87171' : '#fbbf24') });
        if (R.cvd) hudPills.push({ t: `💧 ${R.cvd.summary}`, c: R.cvd.bias > 0 ? '#34d399' : '#fb7185' });
        if (R.pocket) hudPills.push({ t: `⚡ ${R.pocket.summary}`, c: '#7dd3fc' });
        if (R.tdseq) hudPills.push({ t: `⏱️ ${R.tdseq.summary}`, c: '#fde047' });
        if (R.kalman) hudPills.push({ t: `🛰️ ${R.kalman.summary}`, c: R.kalman.bias > 0 ? '#34d399' : '#fb7185' });
        if (R.zscore) hudPills.push({ t: `📐 ${R.zscore.summary}`, c: '#c084fc' });
        if (R.tpo) hudPills.push({ t: `🏛️ ${R.tpo.summary}`, c: '#fbbf24' });

        let nextHudY = R.weinstein ? 23 : 16;
        if (hudPills.length) {
            let hx = 14, hy = nextHudY;
            ctx.font = 'bold 11px Pretendard, sans-serif';
            hudPills.slice(0, 6).forEach(pill => {
                const tw = ctx.measureText(pill.t).width + 14;
                if (hx + tw > W - 110) { hx = 14; hy += 22; }
                ctx.fillStyle = light ? 'rgba(255,255,255,0.86)' : 'rgba(15,23,42,0.82)';
                ctx.strokeStyle = pill.c;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(hx, hy, tw, 19, 5) : ctx.rect(hx, hy, tw, 19);
                ctx.fill(); ctx.stroke();
                ctx.fillStyle = light ? '#0f172a' : pill.c;
                ctx.fillText(pill.t, hx + 7, hy + 13);
                hx += tw + 6;
            });
            nextHudY = hy + 23;
        }

        // 13.5) Weinstein Stage 1~4 Detailed Guide & 4-Color Legend Strip
        if (R.weinstein) {
            const w = R.weinstein;
            const curMeta = (w.stageMeta && w.stageMeta[w.curStage]) || { name: 'Stage', guide: '', color: '#fbbf24' };
            const maxStripW = Math.max(220, W - 96);
            const legendItems = [
                { stg: 1, lbl: 'S1 바닥(매집)', col: '#94a3b8' },
                { stg: 2, lbl: 'S2 상승(주도)', col: '#10b981' },
                { stg: 3, lbl: 'S3 고점(분산)', col: '#f59e0b' },
                { stg: 4, lbl: 'S4 하락(약세)', col: '#ef4444' }
            ];
            const guideTxt = w.detailText || `${curMeta.name} — ${curMeta.guide}`;
            ctx.save();
            ctx.font = '600 10.5px Pretendard, sans-serif';
            const guideW = ctx.measureText(guideTxt).width + 20;
            const legBlockW = 330;
            const twoLines = (guideW + legBlockW + 16) > maxStripW;
            const boxW = Math.min(maxStripW, twoLines ? Math.max(guideW, Math.min(maxStripW, legBlockW + 16)) : (guideW + legBlockW + 14));
            const boxH = twoLines ? 39 : 21;
            const bx = 14, by = nextHudY;

            ctx.fillStyle = light ? 'rgba(248,250,252,0.92)' : 'rgba(15,23,42,0.86)';
            ctx.strokeStyle = light ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.32)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(bx, by, boxW, boxH, 6) : ctx.rect(bx, by, boxW, boxH);
            ctx.fill(); ctx.stroke();

            // Left accent bar in current stage color
            ctx.fillStyle = curMeta.color;
            ctx.fillRect(bx + 1, by + 2, 3, boxH - 4);

            // Current stage explanation (clipped neatly inside box)
            ctx.save();
            ctx.beginPath();
            ctx.rect(bx + 6, by, boxW - 12, twoLines ? 20 : boxH);
            ctx.clip();
            ctx.fillStyle = light ? '#0f172a' : '#e2e8f0';
            ctx.font = '600 10.5px Pretendard, sans-serif';
            ctx.fillText(guideTxt, bx + 10, by + 14);
            ctx.restore();

            // 4-Stage Color Legend
            let lx = twoLines ? (bx + 10) : (bx + guideW + 4);
            const ly = twoLines ? (by + 31) : (by + 14);
            ctx.font = 'bold 10px Pretendard, sans-serif';
            legendItems.forEach(item => {
                const isCur = item.stg === w.curStage;
                const tw = ctx.measureText(item.lbl).width;
                if (lx + tw + 16 > bx + boxW - 4) return;
                if (isCur) {
                    ctx.fillStyle = light ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.12)';
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(lx - 3, ly - 10, tw + 17, 14, 3) : ctx.rect(lx - 3, ly - 10, tw + 17, 14);
                    ctx.fill();
                }
                ctx.fillStyle = item.col;
                ctx.fillRect(lx, ly - 7, 7, 7);
                ctx.fillStyle = isCur ? (light ? '#0f172a' : '#ffffff') : (light ? '#475569' : '#94a3b8');
                ctx.fillText(item.lbl, lx + 10, ly);
                lx += tw + 18;
            });
            ctx.restore();
        }

        ctx.restore();
    }

    // =========================================================================
    // MINI OSCILLATOR DRAWER (CVD / CHOP-Hurst / Mansfield RS / Laguerre / Z-Score)
    // v118: Y-axis ticks & current pill + X-axis date ticks + Main-chart range sync
    //       + Interactive hover crosshair & tooltip + Size presets/drag + Expand
    // =========================================================================
    function getOscSliceBounds(totalLen) {
        if (totalLen <= 0) return { startIdx: 0, endIdx: 0 };
        if (state.syncMainRange && state.visibleRange) {
            const s = Math.max(0, Math.min(totalLen - 2, state.visibleRange.startIdx));
            const e = Math.max(s + 1, Math.min(totalLen - 1, state.visibleRange.endIdx));
            return { startIdx: s, endIdx: e };
        }
        const e = totalLen - 1;
        const s = Math.max(0, totalLen - 160);
        return { startIdx: s, endIdx: e };
    }

    function fmtOscVal(id, v) {
        if (v === null || !Number.isFinite(v)) return '-';
        if (id === 'cvd') return fmtCompactNum(v);
        if (id === 'regime') return v.toFixed(1);
        if (id === 'weinstein') return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
        if (id === 'ehlers') return v.toFixed(2);
        if (id === 'kama') return v.toFixed(2);
        if (id === 'zscore') return `${v >= 0 ? '+' : ''}${v.toFixed(2)}σ`;
        return v.toFixed(2);
    }

    function fmtOscTick(id, v) {
        if (!Number.isFinite(v)) return '';
        if (id === 'cvd') return fmtCompactNum(v);
        if (id === 'regime') return Number.isInteger(v) ? String(v) : v.toFixed(1);
        if (id === 'weinstein') return `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`;
        if (id === 'ehlers') return v.toFixed(1);
        if (id === 'kama') return v.toFixed(1);
        if (id === 'zscore') return `${v > 0 ? '+' : ''}${v.toFixed(1)}σ`;
        return v.toFixed(1);
    }

    function buildActiveOscList() {
        const R = state.results;
        const activeOsc = [];
        if (state.enabled.cvd && R.cvd) {
            const arr = Array.from(R.cvd.cvd);
            const cur = arr[arr.length - 1];
            const prev20 = arr[Math.max(0, arr.length - 21)];
            const d20 = (Number.isFinite(cur) && Number.isFinite(prev20)) ? (cur - prev20) : null;
            const subTxt = `${R.cvd.summary} · 현재 ${fmtCompactNum(cur)}${d20 !== null ? ` (20봉 ${fmtCompactNum(d20)})` : ''}`;
            activeOsc.push({
                id: 'cvd',
                title: '💧 CVD (OHLCV 추정 누적 델타)',
                data: arr,
                ref: [0],
                col: '#38bdf8',
                sub: subTxt,
                areaFill: true
            });
        }
        if (state.enabled.regime && R.regime) {
            activeOsc.push({
                id: 'regime',
                title: '🧭 CHOP(14) 국면 (61.8 횡보 / 38.2 추세)',
                data: R.regime.chop,
                ref: [38.2, 61.8],
                yTicks: [0, 38.2, 50, 61.8, 100],
                min: 0,
                max: 100,
                col: '#f59e0b',
                sub: R.regime.summary,
                zones: [
                    { from: 61.8, to: 100, color: 'rgba(245,158,11,0.10)', label: '횡보' },
                    { from: 0, to: 38.2, color: 'rgba(16,185,129,0.10)', label: '추세' }
                ]
            });
        }
        if (state.enabled.weinstein && R.weinstein && R.weinstein.hasBench) {
            activeOsc.push({
                id: 'weinstein',
                title: `📊 Mansfield RS vs ${R.weinstein.benchLabel} (0% 돌파 주도)`,
                data: R.weinstein.mrs,
                ref: [0],
                col: '#10b981',
                sub: R.weinstein.summary,
                zeroFill: true
            });
        }
        if (state.enabled.ehlers && R.ehlers) {
            activeOsc.push({
                id: 'ehlers',
                title: '🛰️ Laguerre RSI (0.2 과매도 / 0.8 과매수)',
                data: Array.from(R.ehlers.lagRsi),
                ref: [0.2, 0.8],
                yTicks: [0, 0.2, 0.5, 0.8, 1.0],
                min: 0,
                max: 1,
                col: '#e879f9',
                sub: R.ehlers.summary,
                zones: [
                    { from: 0.8, to: 1.0, color: 'rgba(244,63,94,0.10)' },
                    { from: 0, to: 0.2, color: 'rgba(16,185,129,0.10)' }
                ]
            });
        }
        if (state.enabled.zscore && R.zscore) {
            activeOsc.push({
                id: 'zscore',
                title: '📐 VW Z-Score (±2σ 통계 극단)',
                data: R.zscore.zArr,
                ref: [-2, 0, 2],
                col: '#a78bfa',
                sub: R.zscore.summary,
                zones: [
                    { from: 2, to: 99, color: 'rgba(244,63,94,0.11)' },
                    { from: -99, to: -2, color: 'rgba(16,185,129,0.11)' }
                ]
            });
        }
        if (state.enabled.kama && R.kama) {
            const erArr = Array.from(R.kama.er);
            const curEr = R.kama.curEr;
            const erState = curEr >= 0.60 ? '강추세 효율' : (curEr >= 0.30 ? '추세 유효' : '횡보·노이즈');
            activeOsc.push({
                id: 'kama',
                title: '⚡ KAMA 효율비율 ER(10) (0.30 추세 / 0.60 강추세)',
                data: erArr,
                ref: [0.3, 0.6],
                yTicks: [0, 0.3, 0.6, 1.0],
                min: 0,
                max: 1,
                col: '#f59e0b',
                sub: `${R.kama.summary} · ${erState}`,
                zones: [
                    { from: 0.6, to: 1.0, color: 'rgba(16,185,129,0.11)' },
                    { from: 0, to: 0.3, color: 'rgba(245,158,11,0.09)' }
                ]
            });
        }
        return activeOsc;
    }

    function getOscCanvasTargetHeight(cv) {
        const baseH = Math.max(95, Math.round(state.oscHeight || 165));
        const card = cv && typeof cv.closest === 'function' ? cv.closest('.cql-v2-osc-card') : null;
        return (card && card.classList.contains('is-expanded')) ? Math.max(300, baseH + 135) : baseH;
    }

    function drawOscCanvas(cv, o, hoverRelIdx = -1) {
        if (!cv || !o || !state.candles.length) return;
        const candles = state.candles;
        const { startIdx, endIdx } = getOscSliceBounds(candles.length);
        const slice = o.data.slice(startIdx, endIdx + 1);
        const cSlice = candles.slice(startIdx, endIdx + 1);
        const valid = slice.filter(v => v !== null && Number.isFinite(v));

        const cssW = Math.max(240, Math.round(cv.clientWidth || 520));
        const cssH = getOscCanvasTargetHeight(cv);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) {
            cv.width = Math.round(cssW * dpr);
            cv.height = Math.round(cssH * dpr);
        }

        const ctx = cv.getContext('2d');
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);

        const light = isLightTheme();
        const padL = 8, padR = 64, padT = 10, padB = 22;
        const plotW = Math.max(80, cssW - padL - padR);
        const plotH = Math.max(40, cssH - padT - padB);

        if (valid.length < 2) {
            ctx.fillStyle = light ? '#64748b' : '#94a3b8';
            ctx.font = '11px Pretendard, sans-serif';
            ctx.fillText('표시 구간 내 계산 데이터가 부족합니다.', padL + 8, padT + plotH * 0.5);
            ctx.restore();
            return;
        }

        let mn = o.min !== undefined ? o.min : Math.min(...valid);
        let mx = o.max !== undefined ? o.max : Math.max(...valid);
        if (o.id === 'zscore') {
            mn = Math.min(mn, -2.5);
            mx = Math.max(mx, 2.5);
        }
        if (mx - mn < 1e-9) { mx += 1; mn -= 1; }
        if (o.min === undefined && o.max === undefined) {
            const padV = (mx - mn) * 0.08;
            mn -= padV; mx += padV;
        }
        const toX = rel => padL + (slice.length > 1 ? (rel / (slice.length - 1)) * plotW : plotW * 0.5);
        const toY = v => padT + (1 - (v - mn) / (mx - mn)) * plotH;

        // 1) Zone shading (CHOP / Z-Score / Laguerre)
        if (Array.isArray(o.zones)) {
            o.zones.forEach(z => {
                const zHi = Math.min(mx, z.to);
                const zLo = Math.max(mn, z.from);
                if (zHi <= zLo) return;
                const yTop = toY(zHi);
                const yBot = toY(zLo);
                ctx.fillStyle = z.color;
                ctx.fillRect(padL, yTop, plotW, Math.max(1, yBot - yTop));
            });
        }

        // 2) Horizontal grid & Y-axis ticks (right axis)
        let yTicks = [];
        if (Array.isArray(o.yTicks)) {
            yTicks = o.yTicks.slice();
        } else if (o.id === 'zscore') {
            yTicks = [mx, 2, 0, -2, mn];
        } else {
            const mid = (mn + mx) * 0.5;
            yTicks = [mx, mid, mn];
            if (mn < 0 && mx > 0 && Math.abs(mid) > (mx - mn) * 0.14) yTicks.push(0);
        }
        const refSet = new Set(Array.isArray(o.ref) ? o.ref : []);
        ctx.font = '10px Pretendard, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        const drawnYs = [];
        yTicks.sort((a, b) => b - a).forEach(tv => {
            if (tv < mn - 1e-6 || tv > mx + 1e-6) return;
            const y = toY(tv);
            const isRef = refSet.has(tv);
            // Horizontal line
            ctx.save();
            ctx.strokeStyle = isRef
                ? (light ? 'rgba(71,85,105,0.48)' : 'rgba(148,163,184,0.45)')
                : (light ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.13)');
            ctx.setLineDash(isRef ? [4, 3] : [2, 3]);
            ctx.lineWidth = isRef ? 1.1 : 0.8;
            ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
            ctx.restore();

            // Skip overlapping Y labels
            if (drawnYs.some(py => Math.abs(py - y) < 12)) return;
            drawnYs.push(y);
            ctx.fillStyle = isRef
                ? (light ? '#334155' : '#cbd5e1')
                : (light ? '#64748b' : '#7f93ad');
            ctx.fillText(fmtOscTick(o.id, tv), padL + plotW + 5, y);
        });

        // Right Y-axis border & bottom X-axis border
        ctx.strokeStyle = light ? 'rgba(148,163,184,0.4)' : 'rgba(148,163,184,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL + plotW, padT); ctx.lineTo(padL + plotW, padT + plotH);
        ctx.moveTo(padL, padT + plotH); ctx.lineTo(padL + plotW, padT + plotH);
        ctx.stroke();

        // 3) Vertical grid & X-axis date ticks
        const xTickCount = Math.max(3, Math.min(7, Math.floor(plotW / 86)));
        ctx.font = '10px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let k = 0; k < xTickCount; k++) {
            const rel = xTickCount > 1 ? Math.round((k / (xTickCount - 1)) * (slice.length - 1)) : 0;
            const x = toX(rel);
            const cBar = cSlice[rel];
            if (!cBar) continue;
            // Subtle vertical grid line
            ctx.save();
            ctx.strokeStyle = light ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.10)';
            ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
            ctx.restore();

            const isBlindAxis = typeof document !== 'undefined' && document.body && document.body.classList.contains('tv2-replay-blind');
            const lbl = isBlindAxis ? `#${startIdx + rel + 1}` : formatCandleTime(cBar.time, true);
            const clampedX = Math.max(padL + 26, Math.min(padL + plotW - 26, x));
            ctx.fillStyle = light ? '#475569' : '#94a3b8';
            ctx.fillText(lbl, clampedX, padT + plotH + 5);
        }

        // 4) Optional area fill (CVD subtle gradient or Mansfield RS zero-split fill)
        if (o.zeroFill && mn < 0 && mx > 0) {
            const y0 = toY(0);
            for (let i = 1; i < slice.length; i++) {
                const v0 = slice[i - 1], v1 = slice[i];
                if (v0 === null || v1 === null || !Number.isFinite(v0) || !Number.isFinite(v1)) continue;
                const x0 = toX(i - 1), x1 = toX(i);
                const py0 = toY(v0), py1 = toY(v1);
                ctx.fillStyle = (v0 + v1) >= 0 ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.18)';
                ctx.beginPath();
                ctx.moveTo(x0, y0); ctx.lineTo(x0, py0); ctx.lineTo(x1, py1); ctx.lineTo(x1, y0);
                ctx.closePath(); ctx.fill();
            }
        } else if (o.areaFill) {
            const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
            grad.addColorStop(0, 'rgba(56,189,248,0.22)');
            grad.addColorStop(1, 'rgba(56,189,248,0.01)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            let firstX = null, lastX = null;
            for (let i = 0; i < slice.length; i++) {
                const v = slice[i];
                if (v === null || !Number.isFinite(v)) continue;
                const x = toX(i), y = toY(v);
                if (firstX === null) { firstX = x; ctx.moveTo(x, padT + plotH); ctx.lineTo(x, y); }
                else ctx.lineTo(x, y);
                lastX = x;
            }
            if (firstX !== null && lastX !== null) {
                ctx.lineTo(lastX, padT + plotH);
                ctx.closePath();
                ctx.fill();
            }
        }

        // 5) Main oscillator curve
        ctx.strokeStyle = o.col;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        let started = false;
        let lastVal = null, lastIdx = -1;
        for (let i = 0; i < slice.length; i++) {
            const v = slice[i];
            if (v === null || !Number.isFinite(v)) { started = false; continue; }
            const x = toX(i), y = toY(v);
            if (!started) { ctx.moveTo(x, y); started = true; }
            else ctx.lineTo(x, y);
            lastVal = v; lastIdx = i;
        }
        ctx.stroke();

        // 6) Right-axis Current Value Pill (TradingView style)
        if (lastVal !== null && lastIdx >= 0) {
            const cy = Math.max(padT + 7, Math.min(padT + plotH - 7, toY(lastVal)));
            const pillTxt = fmtOscVal(o.id, lastVal);
            ctx.fillStyle = o.col;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(padL + plotW + 2, cy - 8, padR - 4, 16, 4) : ctx.rect(padL + plotW + 2, cy - 8, padR - 4, 16);
            ctx.fill();
            ctx.fillStyle = '#0b1220';
            ctx.font = 'bold 9.5px Pretendard, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pillTxt, padL + plotW + padR * 0.5, cy + 0.5);
        }

        // 7) Interactive hover or main-chart synced crosshair
        if (hoverRelIdx >= 0 && hoverRelIdx < slice.length) {
            const hv = slice[hoverRelIdx];
            const hx = toX(hoverRelIdx);
            const isMainSync = state._v2SyncDrawing === true;
            ctx.save();
            ctx.strokeStyle = isMainSync
                ? (light ? 'rgba(2,132,199,0.78)' : 'rgba(56,189,248,0.85)')
                : (light ? 'rgba(15,23,42,0.45)' : 'rgba(226,232,240,0.55)');
            ctx.setLineDash(isMainSync ? [4, 2] : [3, 3]);
            ctx.lineWidth = isMainSync ? 1.25 : 1;
            ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, padT + plotH); ctx.stroke();
            if (hv !== null && Number.isFinite(hv)) {
                const hy = toY(hv);
                ctx.beginPath(); ctx.moveTo(padL, hy); ctx.lineTo(padL + plotW, hy); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = isMainSync ? '#38bdf8' : o.col;
                ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = light ? '#ffffff' : '#0f172a';
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
            ctx.restore();
        }

        // Store bounds on canvas dataset for pointer hit-testing & crosshair sync
        state.oscMetaMap[o.id] = { o, startIdx, endIdx, slice, cSlice, padL, plotW, cssW };
        ctx.restore();
    }

    function normalizeTimeMatchKey(t) {
        if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? Math.floor(t / 1000) : Math.floor(t);
        if (t && typeof t === 'object' && t.year && t.month && t.day) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t || '').slice(0, 10);
    }

    function findRelIdxInSlice(cSlice, timeVal) {
        if (!Array.isArray(cSlice) || !cSlice.length || timeVal == null) return -1;
        const target = normalizeTimeMatchKey(timeVal);
        for (let i = cSlice.length - 1; i >= 0; i--) {
            if (normalizeTimeMatchKey(cSlice[i].time) === target) return i;
        }
        // Fallback: closest prior bar by date or epoch
        if (typeof target === 'number') {
            for (let i = cSlice.length - 1; i >= 0; i--) {
                const k = normalizeTimeMatchKey(cSlice[i].time);
                if (typeof k === 'number' && k <= target) return i;
            }
        } else if (typeof target === 'string' && target.length >= 10) {
            for (let i = cSlice.length - 1; i >= 0; i--) {
                const k = dateKey(cSlice[i].time);
                if (k && k <= target) return i;
            }
        }
        return -1;
    }

    let _xhairSyncRaf = 0;
    function isBlindReplayActive() {
        return typeof document !== 'undefined' && document.body && document.body.classList.contains('tv2-replay-blind');
    }

    function positionAndShowOscTip(tip, cv, meta, oId, relIdx, overrideMx = null) {
        if (!tip || !meta) return;
        if (relIdx < 0 || relIdx >= meta.slice.length) {
            tip.style.display = 'none';
            return;
        }
        const bar = meta.cSlice[relIdx];
        const val = meta.slice[relIdx];
        const tStr = isBlindReplayActive()
            ? `Bar #${meta.startIdx + relIdx + 1}`
            : (bar ? formatCandleTime(bar.time, false) : '');
        const pxStr = bar ? fmtPx(num(bar.close)) : '';
        tip.textContent = `${tStr} · ${fmtOscVal(oId, val)}${pxStr ? ` · 종가 ${pxStr}` : ''}`;
        tip.style.display = 'block';
        const hx = overrideMx != null
            ? overrideMx
            : (meta.padL + (meta.slice.length > 1 ? (relIdx / (meta.slice.length - 1)) * meta.plotW : meta.plotW * 0.5));
        const tipW = tip.offsetWidth || 180;
        const boxW = meta.cssW || (cv && cv.clientWidth) || 360;
        const maxLeft = Math.max(6, boxW - tipW - 68);
        const wantLeft = (hx > boxW * 0.55)
            ? Math.max(6, hx - tipW - 10)
            : Math.min(maxLeft, hx + 10);
        tip.style.left = `${wantLeft.toFixed(1)}px`;
    }

    function applySyncedCrosshairToOscs(directHoverId = null, directRelIdx = -1, directMx = null) {
        const wrap = document.getElementById('cql-v2-osc-wrap');
        if (!wrap || wrap.style.display === 'none') return;
        const tVal = state.crosshairTime;
        const activeOsc = buildActiveOscList();
        activeOsc.forEach(o => {
            try {
                const cv = wrap.querySelector(`canvas[data-osc-id="${o.id}"]`);
                const tip = wrap.querySelector(`[data-osc-tip="${o.id}"]`);
                if (!cv) return;
                let meta = state.oscMetaMap[o.id];
                if (!meta || !meta.cSlice || !meta.cSlice.length) {
                    drawOscCanvas(cv, o, -1);
                    meta = state.oscMetaMap[o.id];
                }
                if (!meta) return;
                if (directHoverId === o.id && directRelIdx >= 0) {
                    state._v2SyncDrawing = false;
                    drawOscCanvas(cv, o, directRelIdx);
                    positionAndShowOscTip(tip, cv, state.oscMetaMap[o.id] || meta, o.id, directRelIdx, directMx);
                    return;
                }
                if (tVal == null) {
                    state._v2SyncDrawing = false;
                    drawOscCanvas(cv, o, -1);
                    if (tip) tip.style.display = 'none';
                    return;
                }
                state._v2SyncDrawing = true;
                const relIdx = findRelIdxInSlice(meta.cSlice, tVal);
                drawOscCanvas(cv, o, relIdx);
                positionAndShowOscTip(tip, cv, state.oscMetaMap[o.id] || meta, o.id, relIdx);
            } catch (e) {}
        });
        state._v2SyncDrawing = false;
    }

    function syncCrosshairTime(timeVal) {
        state.crosshairTime = (timeVal != null) ? timeVal : null;
        if (_xhairSyncRaf) return;
        _xhairSyncRaf = requestAnimationFrame(() => {
            _xhairSyncRaf = 0;
            applySyncedCrosshairToOscs();
        });
    }

    function redrawOscCanvasesOnly() {
        const wrap = document.getElementById('cql-v2-osc-wrap');
        if (!wrap || wrap.style.display === 'none') return;
        const activeOsc = buildActiveOscList();
        const { startIdx, endIdx } = getOscSliceBounds(state.candles.length);
        const startTxt = state.candles[startIdx] ? formatCandleTime(state.candles[startIdx].time, false) : '';
        const endTxt = state.candles[endIdx] ? formatCandleTime(state.candles[endIdx].time, false) : '';
        const barCnt = Math.max(0, endIdx - startIdx + 1);
        const rangeLabel = isBlindReplayActive()
            ? `🙈 블라인드 구간 · ${barCnt}봉`
            : (startTxt && endTxt ? `${startTxt} ~ ${endTxt} · ${barCnt}봉` : `${barCnt}봉`);

        const hdrRange = wrap.querySelector('#cql-v2-osc-global-range');
        if (hdrRange) hdrRange.textContent = rangeLabel;

        activeOsc.forEach(o => {
            const cv = wrap.querySelector(`canvas[data-osc-id="${o.id}"]`);
            if (!cv) return;
            cv.style.height = `${getOscCanvasTargetHeight(cv)}px`;
            const pill = wrap.querySelector(`[data-osc-range="${o.id}"]`);
            if (pill) pill.textContent = rangeLabel;
            const tip = wrap.querySelector(`[data-osc-tip="${o.id}"]`);
            if (tip && state.crosshairTime == null) tip.style.display = 'none';
            drawOscCanvas(cv, o, -1);
        });
        if (state.crosshairTime != null) {
            applySyncedCrosshairToOscs();
        }
    }

    function scheduleOscRedraw() {
        if (state.oscRedrawRaf) return;
        state.oscRedrawRaf = requestAnimationFrame(() => {
            state.oscRedrawRaf = 0;
            redrawOscCanvasesOnly();
        });
    }

    let _oscResizeBound = false;
    function renderOscDrawer() {
        const host = document.getElementById('cs-chart-canvas-host')
            || document.getElementById('cs-chart-wrapper')
            || document.querySelector('.cs-chart-main-wrap');
        if (!host) return;

        const activeOsc = buildActiveOscList();
        let wrap = document.getElementById('cql-v2-osc-wrap');
        if (!activeOsc.length) {
            if (wrap) wrap.style.display = 'none';
            return;
        }
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'cql-v2-osc-wrap';
            wrap.className = 'cql-v2-osc-wrap';
            host.insertAdjacentElement('afterend', wrap);
        }
        wrap.style.display = 'block';
        if (state.oscHidden) {
            wrap.classList.add('is-collapsed');
            wrap.innerHTML = `
                <div class="cql-v2-osc-collapsed-bar">
                    <span>📡 Quant Lab V2 하단 오실레이터 (${activeOsc.length}종 활성 · 접힘)</span>
                    <button type="button" class="cql-v2-osc-tool-btn active" id="cql-v2-osc-reopen">▼ 다시 열기</button>
                </div>
            `;
            const reopenBtn = wrap.querySelector('#cql-v2-osc-reopen');
            if (reopenBtn) reopenBtn.addEventListener('click', () => {
                state.oscHidden = false;
                renderOscDrawer();
            });
            return;
        }
        wrap.classList.remove('is-collapsed');

        const { startIdx, endIdx } = getOscSliceBounds(state.candles.length);
        const startTxt = state.candles[startIdx] ? formatCandleTime(state.candles[startIdx].time, false) : '';
        const endTxt = state.candles[endIdx] ? formatCandleTime(state.candles[endIdx].time, false) : '';
        const barCnt = Math.max(0, endIdx - startIdx + 1);
        const rangeLabel = isBlindReplayActive()
            ? `🙈 블라인드 구간 · ${barCnt}봉`
            : (startTxt && endTxt ? `${startTxt} ~ ${endTxt} · ${barCnt}봉` : `${barCnt}봉`);
        const hCur = state.oscHeight;

        wrap.innerHTML = `
            <div class="cql-v2-osc-hdr">
                <div class="cql-v2-osc-hdr-left">
                    <span>📡 Quant Lab V2 하단 오실레이터 (${activeOsc.length}종 활성)</span>
                    <span class="cql-v2-osc-range-badge" id="cql-v2-osc-global-range">${rangeLabel}</span>
                </div>
                <div class="cql-v2-osc-tools">
                    <button type="button" class="cql-v2-osc-tool-btn ${state.syncMainRange ? 'active' : ''}" id="cql-v2-osc-sync" title="메인 차트 줌/스크롤 구간과 자동 동기화">🔗 차트기간 동기화</button>
                    <div class="cql-v2-osc-size-group" role="group" aria-label="오실레이터 높이 조절">
                        <button type="button" class="cql-v2-osc-size-btn ${hCur <= 125 ? 'active' : ''}" data-osc-size="110">소</button>
                        <button type="button" class="cql-v2-osc-size-btn ${hCur > 125 && hCur <= 195 ? 'active' : ''}" data-osc-size="165">중</button>
                        <button type="button" class="cql-v2-osc-size-btn ${hCur > 195 ? 'active' : ''}" data-osc-size="230">대</button>
                    </div>
                    <button type="button" class="cql-v2-osc-close" id="cql-v2-osc-hide" title="하단 V2 오실레이터 숨기기">×</button>
                </div>
            </div>
            <div class="cql-v2-osc-grid ${activeOsc.length === 1 ? 'is-single' : ''}">
                ${activeOsc.map(o => {
                    const isExp = state.expandedOscId === o.id;
                    const cardH = isExp ? Math.max(300, hCur + 135) : hCur;
                    return `
                    <div class="cql-v2-osc-card ${isExp ? 'is-expanded' : ''}" data-osc-card="${o.id}">
                        <div class="cql-v2-osc-card-hdr">
                            <div class="cql-v2-osc-card-title">
                                <strong>${o.title}</strong>
                                <span class="cql-v2-osc-card-range" data-osc-range="${o.id}">${rangeLabel}</span>
                            </div>
                            <div class="cql-v2-osc-card-right">
                                <span class="cql-v2-osc-stat">${o.sub}</span>
                                <button type="button" class="cql-v2-osc-expand" data-osc-expand="${o.id}" title="${isExp ? '기본 크기로 축소' : '전체 너비·높이로 크게 보기'}">${isExp ? '⤡' : '⤢'}</button>
                            </div>
                        </div>
                        <div class="cql-v2-osc-cv-wrap">
                            <canvas class="cql-v2-osc-cv" data-osc-id="${o.id}" style="height:${cardH}px"></canvas>
                            <div class="cql-v2-osc-tip" data-osc-tip="${o.id}"></div>
                        </div>
                    </div>
                `;
                }).join('')}
            </div>
            <div class="cql-v2-osc-resizer" id="cql-v2-osc-resizer" title="위아래로 드래그하여 하단 오실레이터 높이 자유 조절">
                <span></span>
            </div>
        `;

        // Bind header controls
        const closeBtn = wrap.querySelector('#cql-v2-osc-hide');
        if (closeBtn) closeBtn.addEventListener('click', () => { state.oscHidden = true; renderOscDrawer(); });

        const syncBtn = wrap.querySelector('#cql-v2-osc-sync');
        if (syncBtn) {
            syncBtn.addEventListener('click', () => {
                state.syncMainRange = !state.syncMainRange;
                saveOscUiPrefs();
                syncBtn.classList.toggle('active', state.syncMainRange);
                redrawOscCanvasesOnly();
            });
        }

        wrap.querySelectorAll('[data-osc-size]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextH = Number(btn.getAttribute('data-osc-size'));
                if (!Number.isFinite(nextH)) return;
                state.oscHeight = nextH;
                saveOscUiPrefs();
                wrap.querySelectorAll('[data-osc-size]').forEach(b => b.classList.toggle('active', b === btn));
                redrawOscCanvasesOnly();
            });
        });

        wrap.querySelectorAll('[data-osc-expand]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-osc-expand');
                state.expandedOscId = (state.expandedOscId === id) ? null : id;
                saveOscUiPrefs();
                renderOscDrawer();
            });
        });

        // Bind bottom drag resizer (95px ~ 340px)
        const resizer = wrap.querySelector('#cql-v2-osc-resizer');
        if (resizer) {
            resizer.addEventListener('pointerdown', (ev) => {
                ev.preventDefault();
                const startY = ev.clientY;
                const startH = state.oscHeight;
                resizer.classList.add('dragging');
                const onMove = (me) => {
                    const nextH = Math.max(95, Math.min(340, Math.round(startH + (me.clientY - startY))));
                    if (nextH === state.oscHeight) return;
                    state.oscHeight = nextH;
                    wrap.querySelectorAll('[data-osc-size]').forEach(b => {
                        const sz = Number(b.getAttribute('data-osc-size'));
                        b.classList.toggle('active', (sz === 110 && nextH <= 125) || (sz === 165 && nextH > 125 && nextH <= 195) || (sz === 230 && nextH > 195));
                    });
                    scheduleOscRedraw();
                };
                const onUp = () => {
                    resizer.classList.remove('dragging');
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                    saveOscUiPrefs();
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
            });
        }

        // Draw each oscillator canvas & bind interactive hover crosshair + sibling/main sync
        activeOsc.forEach(o => {
            const cv = wrap.querySelector(`canvas[data-osc-id="${o.id}"]`);
            if (!cv) return;
            drawOscCanvas(cv, o, -1);

            cv.addEventListener('mousemove', (ev) => {
                const meta = state.oscMetaMap[o.id];
                if (!meta || !meta.slice.length) return;
                if (_xhairSyncRaf) {
                    cancelAnimationFrame(_xhairSyncRaf);
                    _xhairSyncRaf = 0;
                }
                const rect = cv.getBoundingClientRect();
                const mx = ev.clientX - rect.left;
                const frac = Math.max(0, Math.min(1, (mx - meta.padL) / Math.max(1, meta.plotW)));
                const relIdx = Math.round(frac * (meta.slice.length - 1));
                const bar = meta.cSlice[relIdx];
                state.crosshairTime = bar ? bar.time : null;
                applySyncedCrosshairToOscs(o.id, relIdx, mx);
                try {
                    window.dispatchEvent(new CustomEvent('dajavata:osc-hover-time', {
                        detail: { time: bar ? bar.time : null, source: 'v2' }
                    }));
                } catch (e) {}
            });
            cv.addEventListener('mouseleave', () => {
                if (_xhairSyncRaf) {
                    cancelAnimationFrame(_xhairSyncRaf);
                    _xhairSyncRaf = 0;
                }
                state.crosshairTime = null;
                applySyncedCrosshairToOscs();
                try {
                    window.dispatchEvent(new CustomEvent('dajavata:osc-hover-time', {
                        detail: { time: null, source: 'v2' }
                    }));
                } catch (e) {}
            });
        });
        if (state.crosshairTime != null) {
            applySyncedCrosshairToOscs();
        }

        if (!_oscResizeBound) {
            _oscResizeBound = true;
            window.addEventListener('resize', () => scheduleOscRedraw());
        }
    }

    // =========================================================================
    // TOOLBAR & SUB-INDICATOR POPOVER UI (5 Clean Pack Buttons)
    // =========================================================================
    function countPackActive(packId) {
        const pk = PACK_BY_ID[packId];
        if (!pk) return 0;
        return pk.items.filter(it => state.enabled[it.id]).length;
    }

    function updatePackButtons() {
        PACKS.forEach(pk => {
            const btn = document.getElementById(pk.btnId);
            if (!btn) return;
            const cnt = countPackActive(pk.id);
            btn.classList.toggle('active', cnt > 0);
            const badge = btn.querySelector('.ql2-cnt');
            if (badge) {
                badge.textContent = cnt > 0 ? `(${cnt})` : '▾';
            }
        });
    }

    function closePopover() {
        const pop = document.getElementById('cs-ql2-popover');
        if (pop) pop.remove();
        state.openPopoverPack = null;
        updatePackButtons();
    }

    function openPopoverForPack(packId, anchorBtn) {
        if (state.openPopoverPack === packId && document.getElementById('cs-ql2-popover')) {
            closePopover();
            return;
        }
        closePopover();
        const v3Pop = document.getElementById('cs-ql3-popover');
        if (v3Pop) v3Pop.remove();
        const pk = PACK_BY_ID[packId];
        if (!pk || !anchorBtn) return;
        state.openPopoverPack = packId;
        updatePackButtons();

        const pop = document.createElement('div');
        pop.id = 'cs-ql2-popover';
        pop.className = 'cs-ql2-popover';
        pop.setAttribute('role', 'dialog');
        pop.innerHTML = `
            <div class="cs-ql2-pop-hdr">
                <span>${pk.icon} ${pk.label}</span>
                <div class="cs-ql2-pop-actions">
                    <button type="button" data-ql2-all="on">전체 ON</button>
                    <button type="button" data-ql2-all="off">전체 OFF</button>
                    <button type="button" data-ql2-close="1">✕</button>
                </div>
            </div>
            <div class="cs-ql2-pop-list">
                ${pk.items.map(it => `
                    <label class="cs-ql2-pop-item">
                        <input type="checkbox" data-ql2-id="${it.id}" ${state.enabled[it.id] ? 'checked' : ''}>
                        <div class="cs-ql2-pop-txt">
                            <div class="cs-ql2-pop-name">
                                ${it.name}
                                ${it.causal ? '<span class="ql2-tag-causal">비리페인팅</span>' : '<span class="ql2-tag-vis">시각·피벗</span>'}
                            </div>
                            <div class="cs-ql2-pop-desc">${it.desc}</div>
                        </div>
                    </label>
                `).join('')}
            </div>
        `;
        document.body.appendChild(pop);

        const r = anchorBtn.getBoundingClientRect();
        const popW = Math.min(340, window.innerWidth - 20);
        const left = Math.max(10, Math.min(r.left, window.innerWidth - popW - 12));
        const top = Math.min(r.bottom + 6, window.innerHeight - 260);
        pop.style.left = `${left}px`;
        pop.style.top = `${Math.max(12, top)}px`;

        pop.querySelectorAll('input[data-ql2-id]').forEach(chk => {
            chk.addEventListener('change', () => {
                const id = chk.getAttribute('data-ql2-id');
                state.enabled[id] = chk.checked;
                state.oscHidden = false;
                savePrefs();
                updatePackButtons();
                recomputeAll();
                triggerRedraw();
            });
        });
        const onAll = pop.querySelector('[data-ql2-all="on"]');
        const offAll = pop.querySelector('[data-ql2-all="off"]');
        const clsBtn = pop.querySelector('[data-ql2-close="1"]');
        if (onAll) onAll.addEventListener('click', () => {
            pk.items.forEach(it => { state.enabled[it.id] = true; });
            state.oscHidden = false;
            savePrefs(); updatePackButtons(); recomputeAll(); triggerRedraw();
            pop.querySelectorAll('input[data-ql2-id]').forEach(c => { c.checked = true; });
        });
        if (offAll) offAll.addEventListener('click', () => {
            pk.items.forEach(it => { state.enabled[it.id] = false; });
            savePrefs(); updatePackButtons(); recomputeAll(); triggerRedraw();
            pop.querySelectorAll('input[data-ql2-id]').forEach(c => { c.checked = false; });
        });
        if (clsBtn) clsBtn.addEventListener('click', closePopover);
    }

    let _docClickBound = false;
    function bindToolbar(container, redrawCb) {
        state.redrawCb = redrawCb;
        PACKS.forEach(pk => {
            const btn = (container && container.querySelector(`#${pk.btnId}`)) || document.getElementById(pk.btnId);
            if (!btn || btn.dataset.ql2Bound) return;
            btn.dataset.ql2Bound = '1';
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                openPopoverForPack(pk.id, btn);
            });
        });
        if (!_docClickBound) {
            _docClickBound = true;
            document.addEventListener('click', (ev) => {
                const pop = document.getElementById('cs-ql2-popover');
                if (!pop) return;
                if (pop.contains(ev.target)) return;
                if (ev.target && ev.target.closest && ev.target.closest('.cs-ql2-pack-btn')) return;
                closePopover();
            });
            document.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape') closePopover();
            });
        }
        updatePackButtons();
    }

    // =========================================================================
    // INTEGRATION ADAPTERS: BACKTEST (11 CAUSAL ENGINES), TIMELINE, SUMMARY, SPLIT MTF
    // =========================================================================
    const _btEvalWeakCache = typeof WeakMap === 'function' ? new WeakMap() : null;

    function getBacktestEntrySets(mode = 'active', dir = 'long') {
        const c = state.candles;
        if (!c || c.length < 40) return [];
        const targetDir = dir === 'short' ? -1 : 1;
        const causalIds = ['cvd', 'pocket', 'regime', 'weinstein', 'tdseq', 'kalman', 'gaussian', 'kama', 'ehlers', 'zscore', 'turtle'];
        const sets = [];
        let cachedMap = _btEvalWeakCache ? _btEvalWeakCache.get(c) : null;
        if (_btEvalWeakCache && !cachedMap) {
            cachedMap = {};
            _btEvalWeakCache.set(c, cachedMap);
        }

        causalIds.forEach(id => {
            const isActive = !!state.enabled[id];
            if (mode === 'active' && !isActive) return;
            // Compute on demand when mode === 'all' (memoized per candles array so Long+Short runs once instead of 2x)
            let res = state.results[id] || (cachedMap && cachedMap[id]);
            if (!res) {
                if (id === 'cvd') res = computeCVD(c);
                else if (id === 'pocket') res = computePocketPivot(c);
                else if (id === 'regime') res = computeRegime(c);
                else if (id === 'weinstein') res = computeWeinsteinMansfield(c, state.isOverseas);
                else if (id === 'tdseq') res = computeTDSequential(c);
                else if (id === 'kalman') res = computeKalman(c);
                else if (id === 'gaussian') res = computeGaussianChannel(c);
                else if (id === 'kama') res = computeKAMA(c);
                else if (id === 'ehlers') res = computeEhlersLaguerre(c);
                else if (id === 'zscore') res = computeZScore(c);
                else if (id === 'turtle') res = computeDonchianTurtle(c);
                if (cachedMap && res && !(id === 'weinstein' && !res.hasBench)) cachedMap[id] = res;
            }
            if (!res || !Array.isArray(res.signals)) return;
            const entries = Array.from(new Set(res.signals.filter(s => s.dir === targetDir && Number.isInteger(s.idx) && s.idx >= 0 && s.idx < c.length - 1).map(s => s.idx))).sort((a, b) => a - b);
            const it = ITEM_BY_ID[id];
            sets.push({
                id: `v2_${id}`,
                name: `[V2] ${it ? it.name : id}`,
                active: isActive,
                entries
            });
        });
        return sets;
    }

    function getBottomAnalysisData() {
        const engines = [];
        const levels = [];
        const allSignals = [];
        ALL_ITEMS.forEach(it => {
            if (!state.enabled[it.id]) return;
            const res = state.results[it.id];
            if (!res) return;
            const pk = PACK_BY_ID[it.packId] || { icon: '📡' };
            const biasStr = res.bias > 0 ? 'bull' : (res.bias < 0 ? 'bear' : 'neut');
            const statusText = res.bias > 0 ? '강세 우위' : (res.bias < 0 ? '약세 경계' : '중립 관찰');
            engines.push({
                id: `v2_${it.id}`,
                icon: pk.icon,
                name: it.name,
                summary: res.summary || '-',
                bias: res.bias || 0,
                signalCount: Array.isArray(res.signals) ? res.signals.length : 0
            });
            levels.push({
                icon: pk.icon,
                name: it.name,
                bias: biasStr,
                statusText,
                keyLevelsText: res.summary || '-',
                detailText: res.detailText || it.desc || ''
            });
            if (Array.isArray(res.signals)) {
                const isIntra = /^(?:\d+[mh]|minute)/.test(String(state.tf || ''));
                res.signals.forEach(s => {
                    const tStr = isIntra ? (formatCandleTime(s.time, true) || dateKey(s.time)) : (dateKey(s.time) || String(s.time || ''));
                    allSignals.push({
                        idx: s.idx,
                        time: s.time,
                        timeText: tStr,
                        price: s.price,
                        priceText: fmtPx(s.price),
                        dir: s.dir,
                        engineId: s.engineId || `v2_${it.id}`,
                        engineIcon: pk.icon,
                        badgeText: s.label || it.name,
                        logic: `${it.name} · ${it.desc}`
                    });
                });
            }
        });
        const tpoRes = state.results.tpo;
        const nakedPocs = (tpoRes && Array.isArray(tpoRes.nakedPocs)) ? tpoRes.nakedPocs.slice() : [];
        return {
            activeCount: engines.length,
            engines,
            levels,
            allSignals,
            signals: allSignals.slice(-30),
            nakedPocs
        };
    }

    function getCompactQuantSummary() {
        const out = [];
        ALL_ITEMS.forEach(it => {
            if (!state.enabled[it.id] || !state.results[it.id]) return;
            out.push(`${it.name}: ${state.results[it.id].summary}`);
        });
        return out;
    }

    function getActiveKeys() {
        return ALL_ITEMS.filter(it => state.enabled[it.id]).map(it => it.id);
    }

    function applyCustomKeys(keys, opts) {
        const persist = !opts || opts.persist !== false;
        const set = new Set(Array.isArray(keys) ? keys : []);
        Object.keys(DEFAULT_ENABLED).forEach(k => { state.enabled[k] = set.has(k); });
        if (persist) savePrefs();
        updatePackButtons();
        recomputeAll();
        triggerRedraw();
    }

    // Split MTF (v115) helper functions so right-pane weekly/monthly chart can plot Kalman, Gaussian, Donchian, TD9!
    function computeSplitKalmanLine(higherCandles) {
        const res = computeKalman(higherCandles);
        if (!res) return null;
        return higherCandles.map((c, i) => ({ time: c.time, value: res.est[i] })).filter(x => Number.isFinite(x.value));
    }

    function computeSplitGaussianBands(higherCandles) {
        const res = computeGaussianChannel(higherCandles);
        if (!res) return null;
        return {
            mid: higherCandles.map((c, i) => ({ time: c.time, value: res.mid[i] })).filter(x => Number.isFinite(x.value)),
            upper: higherCandles.map((c, i) => ({ time: c.time, value: res.upper[i] })).filter(x => Number.isFinite(x.value)),
            lower: higherCandles.map((c, i) => ({ time: c.time, value: res.lower[i] })).filter(x => Number.isFinite(x.value))
        };
    }

    function computeSplitDonchianBands(higherCandles) {
        const res = computeDonchianTurtle(higherCandles);
        if (!res) return null;
        return {
            upper: higherCandles.map((c, i) => ({ time: c.time, value: res.hi20[i] })).filter(x => x.value !== null && Number.isFinite(x.value)),
            lower: higherCandles.map((c, i) => ({ time: c.time, value: res.lo20[i] })).filter(x => x.value !== null && Number.isFinite(x.value))
        };
    }

    function computeSplitTDMarkers(higherCandles) {
        const res = computeTDSequential(higherCandles);
        if (!res) return [];
        const markers = [];
        for (let i = 4; i < higherCandles.length; i++) {
            if (res.buySetup[i] === 9) {
                markers.push({ time: higherCandles[i].time, position: 'belowBar', color: '#10b981', shape: 'arrowUp', text: 'TD9' });
            } else if (res.sellSetup[i] === 9) {
                markers.push({ time: higherCandles[i].time, position: 'aboveBar', color: '#ef4444', shape: 'arrowDown', text: 'TD9' });
            }
        }
        return markers;
    }

    if (!window.__cqlV2BlindBound) {
        window.__cqlV2BlindBound = true;
        window.addEventListener('dajavata:blind-changed', () => {
            if (state.candles && state.candles.length && !state.oscHidden) {
                requestAnimationFrame(() => {
                    if (typeof renderOscDrawer === 'function') renderOscDrawer();
                    else if (typeof redrawOscCanvasesOnly === 'function') redrawOscCanvasesOnly();
                });
            }
        });
    }

    function onCandlesLoaded(candles, stock, isOverseas, tf, meta, opts) {
        const isReplayTick = !!(opts && opts.isReplayTick);
        state.candles = Array.isArray(candles) ? candles : [];
        state.stock = stock || null;
        state.isOverseas = !!isOverseas;
        state.tf = tf || 'dayCandle';
        state.meta = meta || null;
        if (!isReplayTick) {
            state.oscHidden = false;
            state.visibleRange = null;
        } else if (state.visibleRange && state.visibleRange.endIdx >= state.candles.length) {
            state.visibleRange = null;
        }
        const prevOscIds = isReplayTick
            ? Array.from(document.querySelectorAll('#cql-v2-osc-wrap canvas[data-osc-id]')).map(el => el.getAttribute('data-osc-id')).join(',')
            : '';
        recomputeAll();
        if (isReplayTick && prevOscIds && !state.oscHidden) {
            const curOscIds = buildActiveOscList().map(o => o.id).join(',');
            if (curOscIds === prevOscIds) redrawOscCanvasesOnly();
        }
        if (!isReplayTick) {
            updatePackButtons();
        }
    }

    window.addEventListener('dajavata:vault-restored', () => {
        loadPrefs();
        updatePackButtons();
        recomputeAll();
        triggerRedraw();
    });

    function refreshTheme() {
        redrawOscCanvasesOnly();
    }

    function computeCalendarNakedPocs(candles, tf, isOverseas) {
        if (!Array.isArray(candles) || candles.length < 24) return [];
        const prevTf = state.tf, prevOv = state.isOverseas;
        try {
            if (tf) state.tf = tf;
            if (isOverseas != null) state.isOverseas = !!isOverseas;
            const res = computeTPO(candles);
            return (res && Array.isArray(res.nakedPocs)) ? res.nakedPocs : [];
        } catch (e) {
            return [];
        } finally {
            state.tf = prevTf;
            state.isOverseas = prevOv;
        }
    }

    window.ChartQuantLabV2 = {
        VERSION: '2.3.1',
        computeCalendarNakedPocs,
        PACKS,
        ALL_ITEMS,
        bindToolbar,
        onCandlesLoaded,
        drawOnCanvas,
        syncCrosshairTime,
        refreshTheme,
        getBacktestEntrySets,
        getBottomAnalysisData,
        getCompactQuantSummary,
        getActiveKeys,
        applyCustomKeys,
        computeSplitKalmanLine,
        computeSplitGaussianBands,
        computeSplitDonchianBands,
        computeSplitTDMarkers,
        _debugState: state
    };
})();
