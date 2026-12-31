/* ==========================================================================
   DAJAVATA AI Chart Scanner — Quant Lab V3 (TradingView TOP 1~3 & 9 Advanced Pack)
   --------------------------------------------------------------------------
   100% Standalone Companion Module (zero edits to chart_quant_lab.js or v2).
   4 High-Order AI · Geometric · Multi-Layer · Probabilistic Engines (0% Repainting):
     #1 st_ai      : AI 군집 적응 슈퍼트렌드 (K-Means Clustering SuperTrend AI + AMA + 0~10 강도)
     #2 tl_breaks  : 자동 피벗 사선 돌파 채널 (Multi-Slope Pivot Trendlines with Breaks)
     #3 ssl_hybrid : 올인원 추세·눌림·청산 매트릭스 (SSL Hybrid: Baseline + SSL1 + SSL2 + Exit)
     #4 brk_prob   : 통계 기반 고·저점 돌파 확률 예측기 (Empirical Conditional Breakout Probability)
   ========================================================================== */
(function () {
    'use strict';

    const STORAGE_KEY = 'dajavata_chart_quant_lab_v3';

    const PACK = {
        id: 'tv_v3',
        btnId: 'cs-btn-ql3-pack',
        icon: '🧠',
        label: 'AI·구조·확률 V3',
        title: '트레이딩뷰 최상위 4대 고급 엔진: AI 군집 적응 슈퍼트렌드 · 자동 피벗 사선 돌파 · 올인원 추세·눌림·청산 · 돌파 확률 예측기',
        items: [
            {
                id: 'st_ai',
                name: 'AI 군집 적응 슈퍼트렌드',
                desc: '9개 ATR 배수 성과를 K-Means(K=3) 군집화로 매 봉 자동 최적화 · AMA 후행선 · 0~10 신호 강도',
                causal: true
            },
            {
                id: 'tl_breaks',
                name: '자동 피벗 사선 돌파 채널',
                desc: '확정 피벗 고·저점 기반 사선(대각선) 추세선 자동 작도 · 평행 채널 · 확정 종가 돌파(B) 신호',
                causal: true
            },
            {
                id: 'ssl_hybrid',
                name: '올인원 추세·눌림·청산 매트릭스',
                desc: 'HMA 베이스라인 중립 채널 + SSL1 대추세 + SSL2 눌림 재진입 다이아몬드 + ATR 청산 화살표',
                causal: true
            },
            {
                id: 'brk_prob',
                name: '통계 기반 고·저점 돌파 확률 예측기',
                desc: '과거 조건부 수익률 분포를 실시간 집계해 다음 봉 상단 돌파·하단 이탈 확률(%) 5단계 선반 표출',
                causal: true
            }
        ]
    };

    const ALL_ITEMS = PACK.items.slice();
    const ITEM_BY_ID = Object.create(null);
    ALL_ITEMS.forEach(it => { ITEM_BY_ID[it.id] = it; });

    const DEFAULT_ENABLED = {
        st_ai: false,
        tl_breaks: false,
        ssl_hybrid: false,
        brk_prob: false
    };

    const state = {
        enabled: { ...DEFAULT_ENABLED },
        candles: [],
        stock: null,
        isOverseas: false,
        tf: 'dayCandle',
        meta: null,
        results: Object.create(null),
        redrawCb: null,
        popoverOpen: false
    };

    function loadPrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
            if (raw && typeof raw === 'object') {
                Object.keys(DEFAULT_ENABLED).forEach(k => {
                    state.enabled[k] = !!raw[k];
                });
            }
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state.enabled));
        } catch (e) {}
    }

    loadPrefs();

    // =========================================================================
    // COMMON MATH HELPERS (100% Causal, NaN / 0-div safe)
    // =========================================================================
    function isLight() {
        return typeof document !== 'undefined' && document.body && document.body.classList.contains('light-theme');
    }

    function num(v, fb = 0) {
        const n = Number(v);
        return Number.isFinite(n) ? n : fb;
    }

    function fmtPx(v) {
        if (!Number.isFinite(v)) return '-';
        if (state.isOverseas) {
            const a = Math.abs(v);
            return a > 0 && a < 1
                ? `$${v.toFixed(4)}`
                : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
        const a = Math.abs(v);
        const isCrypto = String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-');
        if ((isCrypto || a < 100) && a > 0 && a < 1000) {
            if (a < 0.1) return `${v.toFixed(5)}원`;
            if (a < 10) return `${v.toFixed(4)}원`;
            return `${v.toFixed(2)}원`;
        }
        return `${Math.round(v).toLocaleString()}원`;
    }

    function isIntradayTf(tf) {
        return /^(?:\d+[mh]|minute)/.test(String(tf || ''));
    }

    function dateKey(t, withTime) {
        if (t == null) return '';
        if (typeof t === 'string') return withTime ? t.slice(0, 16) : t.slice(0, 10);
        if (typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        const n = Number(t);
        if (!Number.isFinite(n)) return '';
        const ms = n > 1e12 ? n : n * 1000;
        // [v152 P2-03] Unified deterministic KST (UTC+9) matching ChartScanner, V1, V2, TV Legends & MultiChart
        const d = new Date(ms + 9 * 3600 * 1000);
        const ymd = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
        if (!withTime) return ymd;
        return `${ymd} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    }

    function computeTR(candles) {
        const n = candles.length;
        const tr = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            const h = num(candles[i].high), l = num(candles[i].low);
            if (i === 0) tr[i] = Math.max(0, h - l);
            else {
                const pc = num(candles[i - 1].close);
                tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            }
        }
        return tr;
    }

    function computeRMA(arr, len) {
        const n = arr.length;
        const out = new Float64Array(n).fill(NaN);
        const p = Math.max(1, Math.round(len));
        if (n === 0) return out;
        let sum = 0;
        const seedEnd = Math.min(p, n);
        for (let i = 0; i < seedEnd; i++) {
            sum += num(arr[i], 0);
            out[i] = sum / (i + 1);
        }
        for (let i = seedEnd; i < n; i++) {
            out[i] = (out[i - 1] * (p - 1) + num(arr[i], 0)) / p;
        }
        return out;
    }

    function computeEMA(arr, len) {
        const n = arr.length;
        const out = new Float64Array(n).fill(NaN);
        if (!n) return out;
        const a = 2 / (Math.max(1, len) + 1);
        out[0] = num(arr[0], 0);
        for (let i = 1; i < n; i++) {
            const v = num(arr[i], out[i - 1]);
            out[i] = a * v + (1 - a) * out[i - 1];
        }
        return out;
    }

    function computeWMA(arr, len) {
        const n = arr.length;
        const p = Math.max(1, Math.round(len));
        const out = new Float64Array(n).fill(NaN);
        // [v216 Q6] O(N) sliding WMA (SSL Hybrid 343ms -> <5ms on 10Y 2500 bars)
        let sum = 0, wSum = 0, sinceRecalc = 0;
        const fullDenom = (p * (p + 1)) / 2;
        for (let i = 0; i < n; i++) {
            const x = num(arr[i], 0);
            if (i < p) {
                const wLen = i + 1;
                sum += x;
                wSum += x * wLen;
                const den = (wLen * (wLen + 1)) / 2;
                out[i] = den > 0 ? wSum / den : x;
            } else if (sinceRecalc >= 128) {
                sum = 0; wSum = 0;
                for (let k = 0; k < p; k++) {
                    const v = num(arr[i - k], 0);
                    sum += v;
                    wSum += v * (p - k);
                }
                sinceRecalc = 0;
                out[i] = wSum / fullDenom;
            } else {
                const old = num(arr[i - p], 0);
                wSum = wSum + p * x - sum;
                sum = sum + x - old;
                sinceRecalc++;
                out[i] = wSum / fullDenom;
            }
        }
        return out;
    }

    function computeHMA(arr, len) {
        const p = Math.max(2, Math.round(len));
        const half = Math.max(1, Math.floor(p / 2));
        const sq = Math.max(1, Math.round(Math.sqrt(p)));
        const w1 = computeWMA(arr, half);
        const w2 = computeWMA(arr, p);
        const diff = new Float64Array(arr.length);
        for (let i = 0; i < arr.length; i++) diff[i] = 2 * w1[i] - w2[i];
        return computeWMA(diff, sq);
    }

    function computeATR(candles, len) {
        return computeRMA(computeTR(candles), len);
    }

    // =========================================================================
    // ENGINE #1: AI 군집 적응 슈퍼트렌드 (SuperTrend AI — K-Means Clustering)
    // =========================================================================
    function computeSuperTrendAI(candles) {
        const n = candles.length;
        if (n < 20) return null;
        const atrLen = 10;
        const atr = computeATR(candles, atrLen);
        const factors = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];
        const M = factors.length;
        const perfAlpha = 2 / (10 + 1);

        // Per-factor state
        const upper = new Float64Array(M);
        const lower = new Float64Array(M);
        const outSt = new Float64Array(M);
        const trend = new Int8Array(M).fill(1);
        const perf = new Float64Array(M);

        // Output series
        const tsLine = new Float64Array(n).fill(NaN);
        const amaLine = new Float64Array(n).fill(NaN);
        const dirArr = new Int8Array(n);
        const factorArr = new Float64Array(n);
        const scoreArr = new Float64Array(n);
        const signals = [];

        // Denom EMA of |dC| for normalized 0..1 performance index
        const absDiff = new Float64Array(n);
        for (let i = 1; i < n; i++) absDiff[i] = Math.abs(num(candles[i].close) - num(candles[i - 1].close));
        const denomArr = computeEMA(absDiff, 10);

        let curUpper = NaN, curLower = NaN, curTrend = 1, curTs = NaN, curAma = NaN;

        for (let i = 0; i < n; i++) {
            const h = num(candles[i].high), l = num(candles[i].low), c = num(candles[i].close);
            const hl2 = (h + l) * 0.5;
            const a = Math.max(1e-6, atr[i]);
            const prevC = i > 0 ? num(candles[i - 1].close) : c;
            const dC = c - prevC;

            // 1) Update all M parallel SuperTrends & exponential performance
            for (let m = 0; m < M; m++) {
                const f = factors[m];
                const upB = hl2 + a * f;
                const dnB = hl2 - a * f;
                if (i === 0) {
                    upper[m] = upB;
                    lower[m] = dnB;
                    trend[m] = 1;
                    outSt[m] = dnB;
                    perf[m] = 0;
                } else {
                    const prevOut = outSt[m];
                    const diffSign = prevC > prevOut ? 1 : (prevC < prevOut ? -1 : 0);
                    perf[m] = perf[m] + perfAlpha * (dC * diffSign - perf[m]);

                    upper[m] = (upB < upper[m] || prevC > upper[m]) ? upB : upper[m];
                    lower[m] = (dnB > lower[m] || prevC < lower[m]) ? dnB : lower[m];
                    if (c > upper[m]) trend[m] = 1;
                    else if (c < lower[m]) trend[m] = -1;
                    outSt[m] = trend[m] === 1 ? lower[m] : upper[m];
                }
            }

            // 2) 1D K-Means Clustering (K = 3: Worst, Average, Best) on perf[]
            const sortedPerf = Array.from(perf).sort((x, y) => x - y);
            let c0 = sortedPerf[1], c1 = sortedPerf[4], c2 = sortedPerf[7];
            const assign = new Int8Array(M);
            for (let it = 0; it < 7; it++) {
                let s0 = 0, n0 = 0, s1 = 0, n1 = 0, s2 = 0, n2 = 0;
                for (let m = 0; m < M; m++) {
                    const v = perf[m];
                    const d0 = Math.abs(v - c0), d1 = Math.abs(v - c1), d2 = Math.abs(v - c2);
                    if (d2 <= d1 && d2 <= d0) { assign[m] = 2; s2 += v; n2++; }
                    else if (d1 <= d0) { assign[m] = 1; s1 += v; n1++; }
                    else { assign[m] = 0; s0 += v; n0++; }
                }
                const nc0 = n0 ? s0 / n0 : c0;
                const nc1 = n1 ? s1 / n1 : c1;
                const nc2 = n2 ? s2 / n2 : c2;
                if (Math.abs(nc0 - c0) < 1e-6 && Math.abs(nc1 - c1) < 1e-6 && Math.abs(nc2 - c2) < 1e-6) break;
                c0 = nc0; c1 = nc1; c2 = nc2;
            }

            // Select Best cluster mean factor
            let fSum = 0, fCnt = 0, pSum = 0;
            for (let m = 0; m < M; m++) {
                if (assign[m] === 2) { fSum += factors[m]; pSum += perf[m]; fCnt++; }
            }
            const bestFactor = fCnt > 0 ? (fSum / fCnt) : 3.0;
            const bestPerf = fCnt > 0 ? (pSum / fCnt) : c2;
            factorArr[i] = bestFactor;

            // 3) Final Adaptive SuperTrend using Best-Cluster Factor
            const upFinal = hl2 + a * bestFactor;
            const dnFinal = hl2 - a * bestFactor;
            const prevTrend = curTrend;
            if (i === 0) {
                curUpper = upFinal;
                curLower = dnFinal;
                curTrend = 1;
            } else {
                curUpper = (upFinal < curUpper || prevC > curUpper) ? upFinal : curUpper;
                curLower = (dnFinal > curLower || prevC < curLower) ? dnFinal : curLower;
                if (c > curUpper) curTrend = 1;
                else if (c < curLower) curTrend = -1;
            }
            curTs = curTrend === 1 ? curLower : curUpper;
            const perfIdx = Math.max(0.05, Math.min(1.0, Math.max(0, bestPerf) / (denomArr[i] + 1e-6)));
            const score10 = Math.max(1, Math.min(10, Math.round(perfIdx * 10)));
            curAma = i === 0 || !Number.isFinite(curAma) ? curTs : (curAma + perfIdx * (curTs - curAma));

            tsLine[i] = curTs;
            amaLine[i] = curAma;
            dirArr[i] = curTrend;
            scoreArr[i] = score10;

            if (i > 12 && curTrend !== prevTrend) {
                signals.push({
                    idx: i,
                    time: candles[i].time,
                    price: c,
                    dir: curTrend,
                    score: score10,
                    factor: bestFactor,
                    engineId: 'v3_st_ai',
                    label: curTrend === 1 ? `AI매수(${score10})` : `AI매도(${score10})`
                });
            }
        }

        const last = n - 1;
        const lastDir = dirArr[last];
        const lastFactor = factorArr[last];
        const lastScore = scoreArr[last];
        return {
            tsLine,
            amaLine,
            dirArr,
            factorArr,
            scoreArr,
            signals,
            bias: lastDir,
            summary: `${lastDir > 0 ? '상승' : '하락'} · AI최적배수 ${lastFactor.toFixed(1)}× · 강도 ${lastScore}/10 · 손절기준 ${fmtPx(tsLine[last])}`,
            detailText: `9개 ATR 배수 중 K-Means 최우수 군집(${lastFactor.toFixed(1)}×) 자동 채택`
        };
    }

    // =========================================================================
    // ENGINE #2: 자동 피벗 사선 돌파 채널 (Trendlines with Breaks — 0% Repaint)
    // =========================================================================
    function computeTrendlinesWithBreaks(candles) {
        const n = candles.length;
        if (n < 35) return null;
        const L = 12; // left & right pivot bars (strictly confirmed at pivot + L -> 0% repaint!)
        const atr = computeATR(candles, 14);
        const slopeMult = 0.9;

        const upperArr = new Float64Array(n).fill(NaN);
        const lowerArr = new Float64Array(n).fill(NaN);
        const upperParArr = new Float64Array(n).fill(NaN);
        const lowerParArr = new Float64Array(n).fill(NaN);
        const upperBroken = new Uint8Array(n);
        const lowerBroken = new Uint8Array(n);

        const pivotHighs = [];
        const pivotLows = [];
        const signals = [];

        let upVal = NaN, upSlope = 0, upBrk = false, upStartIdx = -1;
        let dnVal = NaN, dnSlope = 0, dnBrk = false, dnStartIdx = -1;

        for (let i = 0; i < n; i++) {
            const c = num(candles[i].close);
            // Advance active rays from previous bar
            if (Number.isFinite(upVal)) upVal -= upSlope;
            if (Number.isFinite(dnVal)) dnVal += dnSlope;

            // Check if bar (i - L) is a strictly confirmed Pivot High / Pivot Low at current bar i
            if (i >= 2 * L) {
                const pIdx = i - L;
                const ph = num(candles[pIdx].high);
                const pl = num(candles[pIdx].low);
                let isPh = true, isPl = true;
                for (let k = pIdx - L; k <= pIdx + L; k++) {
                    if (k === pIdx) continue;
                    if (num(candles[k].high) >= ph) isPh = false;
                    if (num(candles[k].low) <= pl) isPl = false;
                    if (!isPh && !isPl) break;
                }
                const baseSlope = (atr[pIdx] / 14) * slopeMult;
                if (isPh) {
                    pivotHighs.push({ idx: pIdx, confirmIdx: i, time: candles[pIdx].time, price: ph });
                    upSlope = baseSlope;
                    // Project forward from pivot bar to current confirmed bar i (strictly causal!)
                    upVal = ph - upSlope * L;
                    upBrk = false;
                    upStartIdx = pIdx;
                    // Backfill visual segment from pIdx..i (visual geometry of confirmed pivot, breakout only evaluated at >= i!)
                    for (let j = pIdx; j < i; j++) {
                        upperArr[j] = ph - upSlope * (j - pIdx);
                        upperParArr[j] = upperArr[j] - atr[pIdx] * 1.8;
                        upperBroken[j] = 0;
                    }
                }
                if (isPl) {
                    pivotLows.push({ idx: pIdx, confirmIdx: i, time: candles[pIdx].time, price: pl });
                    dnSlope = baseSlope;
                    dnVal = pl + dnSlope * L;
                    dnBrk = false;
                    dnStartIdx = pIdx;
                    for (let j = pIdx; j < i; j++) {
                        lowerArr[j] = pl + dnSlope * (j - pIdx);
                        lowerParArr[j] = lowerArr[j] + atr[pIdx] * 1.8;
                        lowerBroken[j] = 0;
                    }
                }
            }

            if (Number.isFinite(upVal)) {
                upperArr[i] = upVal;
                upperParArr[i] = upVal - atr[i] * 1.8;
                if (!upBrk && i > upStartIdx + L && c > upVal && num(candles[i - 1].close) <= (Number.isFinite(upperArr[i - 1]) ? upperArr[i - 1] : upVal)) {
                    upBrk = true;
                    signals.push({
                        idx: i,
                        time: candles[i].time,
                        price: c,
                        dir: 1,
                        engineId: 'v3_tl_breaks',
                        label: 'B↑ 사선돌파'
                    });
                }
                upperBroken[i] = upBrk ? 1 : 0;
            }
            if (Number.isFinite(dnVal)) {
                lowerArr[i] = dnVal;
                lowerParArr[i] = dnVal + atr[i] * 1.8;
                if (!dnBrk && i > dnStartIdx + L && c < dnVal && num(candles[i - 1].close) >= (Number.isFinite(lowerArr[i - 1]) ? lowerArr[i - 1] : dnVal)) {
                    dnBrk = true;
                    signals.push({
                        idx: i,
                        time: candles[i].time,
                        price: c,
                        dir: -1,
                        engineId: 'v3_tl_breaks',
                        label: 'B↓ 사선이탈'
                    });
                }
                lowerBroken[i] = dnBrk ? 1 : 0;
            }
        }

        const last = n - 1;
        const lastSig = signals.length ? signals[signals.length - 1] : null;
        const bias = lastSig ? lastSig.dir : 0;
        const resTxt = Number.isFinite(upperArr[last]) ? fmtPx(upperArr[last]) : '-';
        const supTxt = Number.isFinite(lowerArr[last]) ? fmtPx(lowerArr[last]) : '-';
        return {
            upperArr,
            lowerArr,
            upperParArr,
            lowerParArr,
            upperBroken,
            lowerBroken,
            pivotHighs,
            pivotLows,
            signals,
            bias,
            summary: `사선저항 ${resTxt} · 사선지지 ${supTxt} · 확정돌파 ${signals.length}회`,
            detailText: lastSig
                ? `최근 확정 돌파: ${lastSig.label} (${(document.body && document.body.classList.contains('tv2-replay-blind')) ? `Bar #${(lastSig.idx != null ? lastSig.idx + 1 : 0)}` : dateKey(lastSig.time)})`
                : '확정 피벗 사선 추적 중'
        };
    }

    // =========================================================================
    // ENGINE #3: 올인원 추세·눌림·청산 매트릭스 (SSL Hybrid — Mihkel00)
    // =========================================================================
    function computeSSLHybrid(candles) {
        const n = candles.length;
        if (n < 30) return null;
        const closes = new Float64Array(n);
        const highs = new Float64Array(n);
        const lows = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            closes[i] = num(candles[i].close);
            highs[i] = num(candles[i].high);
            lows[i] = num(candles[i].low);
        }

        // [v149 P1-02] Fixed causal baseLen=60 (computeWMA warms up progressively per bar -> 0% dependence on total n)
        const baseLen = 60;
        const bbmc = computeHMA(closes, baseLen);
        const atr14 = computeATR(candles, 14);
        const upperK = new Float64Array(n);
        const lowerK = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            const pad = atr14[i] * 0.2;
            upperK[i] = bbmc[i] + pad;
            lowerK[i] = bbmc[i] - pad;
        }

        // SSL1 (main trend) & SSL2 (fast pullback continuation) & EXIT channel
        const ssl1H = computeHMA(highs, baseLen);
        const ssl1L = computeHMA(lows, baseLen);
        const ssl2H = computeEMA(highs, 5);
        const ssl2L = computeEMA(lows, 5);
        const exitH = computeHMA(highs, 15);
        const exitL = computeHMA(lows, 15);

        const ssl1Down = new Float64Array(n);
        const baseState = new Int8Array(n); // +1 bull, -1 bear, 0 neutral inside channel
        const contMarkers = []; // SSL2 pullback continuation diamonds
        const exitMarkers = []; // ATR Exit arrows
        const signals = [];

        let hlv1 = 1, hlv2 = 1, hlvExit = 1;
        let prevBaseBias = 0;

        for (let i = 0; i < n; i++) {
            const c = closes[i], o = num(candles[i].open);
            if (c > ssl1H[i]) hlv1 = 1;
            else if (c < ssl1L[i]) hlv1 = -1;
            ssl1Down[i] = hlv1 < 0 ? ssl1H[i] : ssl1L[i];

            if (c > ssl2H[i]) hlv2 = 1;
            else if (c < ssl2L[i]) hlv2 = -1;
            const ssl2Line = hlv2 < 0 ? ssl2H[i] : ssl2L[i];

            const prevExit = hlvExit;
            if (c > exitH[i]) hlvExit = 1;
            else if (c < exitL[i]) hlvExit = -1;

            const bs = c > upperK[i] ? 1 : (c < lowerK[i] ? -1 : 0);
            baseState[i] = bs;

            if (i > baseLen) {
                // Major Baseline Trend Flip
                if (bs !== 0 && prevBaseBias !== 0 && bs !== prevBaseBias) {
                    signals.push({
                        idx: i,
                        time: candles[i].time,
                        price: c,
                        dir: bs,
                        engineId: 'v3_ssl_hybrid',
                        label: bs === 1 ? 'SSL 매수' : 'SSL 매도'
                    });
                }
                // SSL2 Pullback Continuation Diamond (price within 2.2 ATR of baseline, trend-aligned re-ignition)
                const distAtr = atr14[i] > 0 ? Math.abs(c - bbmc[i]) / atr14[i] : 99;
                if (bs === 1 && hlv1 === 1 && distAtr <= 2.2 && lows[i] <= ssl2Line && c > ssl2Line && c > o) {
                    const lastCont = contMarkers.length ? contMarkers[contMarkers.length - 1] : null;
                    if (!lastCont || i - lastCont.idx >= 5) {
                        contMarkers.push({ idx: i, time: candles[i].time, price: lows[i], dir: 1 });
                        signals.push({
                            idx: i,
                            time: candles[i].time,
                            price: c,
                            dir: 1,
                            engineId: 'v3_ssl_hybrid',
                            label: 'SSL 눌림재진입'
                        });
                    }
                } else if (bs === -1 && hlv1 === -1 && distAtr <= 2.2 && highs[i] >= ssl2Line && c < ssl2Line && c < o) {
                    const lastCont = contMarkers.length ? contMarkers[contMarkers.length - 1] : null;
                    if (!lastCont || i - lastCont.idx >= 5) {
                        contMarkers.push({ idx: i, time: candles[i].time, price: highs[i], dir: -1 });
                        signals.push({
                            idx: i,
                            time: candles[i].time,
                            price: c,
                            dir: -1,
                            engineId: 'v3_ssl_hybrid',
                            label: 'SSL 숏눌림'
                        });
                    }
                }
                // Exit Arrows
                if (hlvExit !== prevExit) {
                    exitMarkers.push({
                        idx: i,
                        time: candles[i].time,
                        price: hlvExit === -1 ? highs[i] : lows[i],
                        dir: hlvExit // -1 = exit long, +1 = exit short
                    });
                }
            }
            if (bs !== 0) prevBaseBias = bs;
        }

        const last = n - 1;
        const stLbl = baseState[last] === 1 ? '강세 추세' : (baseState[last] === -1 ? '약세 추세' : '중립 노이즈대');
        return {
            bbmc,
            upperK,
            lowerK,
            ssl1Down,
            baseState,
            contMarkers,
            exitMarkers,
            signals,
            bias: baseState[last],
            summary: `${stLbl} · 기준선 ${fmtPx(bbmc[last])} · 눌림재진입 ${contMarkers.length}회`,
            detailText: `베이스라인 채널(${fmtPx(lowerK[last])}~${fmtPx(upperK[last])}) · 청산신호 ${exitMarkers.length}회`
        };
    }

    // =========================================================================
    // ENGINE #4: 통계 기반 고·저점 돌파 확률 예측기 (Breakout Probability)
    // =========================================================================
    function computeBreakoutProbability(candles) {
        const n = candles.length;
        if (n < 30) return null;
        const atr = computeATR(candles, 14);
        const steps = [0.0, 0.5, 1.0, 1.5, 2.0]; // ATR step multiples above prev high / below prev low
        const K = steps.length;

        // Empirical conditional counters: [0]=after Bear bar, [1]=after Bull bar
        const totalCnt = [0, 0];
        const upHits = [new Int32Array(K), new Int32Array(K)];
        const dnHits = [new Int32Array(K), new Int32Array(K)];
        const signals = [];

        for (let i = 1; i < n; i++) {
            const pO = num(candles[i - 1].open), pC = num(candles[i - 1].close);
            const pH = num(candles[i - 1].high), pL = num(candles[i - 1].low);
            const h = num(candles[i].high), l = num(candles[i].low), c = num(candles[i].close);
            const a = Math.max(1e-6, atr[i - 1]);
            const cond = pC >= pO ? 1 : 0;

            // Evaluate causal edge signal using ONLY statistics accumulated BEFORE bar i
            if (i >= 45 && totalCnt[cond] >= 15) {
                const pUp0 = (upHits[cond][0] / totalCnt[cond]) * 100;
                const pDn0 = (dnHits[cond][0] / totalCnt[cond]) * 100;
                if (pUp0 >= 62 && pUp0 - pDn0 >= 14 && c > pH) {
                    const lastS = signals.length ? signals[signals.length - 1] : null;
                    if (!lastS || i - lastS.idx >= 8) {
                        signals.push({
                            idx: i,
                            time: candles[i].time,
                            price: c,
                            dir: 1,
                            engineId: 'v3_brk_prob',
                            label: `확률돌파 ${Math.round(pUp0)}%`
                        });
                    }
                } else if (pDn0 >= 62 && pDn0 - pUp0 >= 14 && c < pL) {
                    const lastS = signals.length ? signals[signals.length - 1] : null;
                    if (!lastS || i - lastS.idx >= 8) {
                        signals.push({
                            idx: i,
                            time: candles[i].time,
                            price: c,
                            dir: -1,
                            engineId: 'v3_brk_prob',
                            label: `확률이탈 ${Math.round(pDn0)}%`
                        });
                    }
                }
            }

            // Update empirical counters with closed bar i
            totalCnt[cond]++;
            for (let k = 0; k < K; k++) {
                const off = steps[k] * a;
                if (h > pH + off) upHits[cond][k]++;
                if (l < pL - off) dnHits[cond][k]++;
            }
        }

        const last = n - 1;
        const lastBar = candles[last];
        const lastCond = num(lastBar.close) >= num(lastBar.open) ? 1 : 0;
        const actualSample = totalCnt[lastCond];
        const denom = Math.max(1, actualSample);
        const lastAtr = Math.max(1e-6, atr[last]);
        const refHigh = num(lastBar.high);
        const refLow = num(lastBar.low);

        const upLevels = steps.map((st, k) => ({
            step: st,
            price: refHigh + st * lastAtr,
            prob: actualSample > 0 ? Math.round((upHits[lastCond][k] / denom) * 1000) / 10 : 0
        }));
        const dnLevels = steps.map((st, k) => ({
            step: st,
            price: Math.max(1e-6, refLow - st * lastAtr),
            prob: actualSample > 0 ? Math.round((dnHits[lastCond][k] / denom) * 1000) / 10 : 0
        }));

        const up0 = upLevels[0].prob;
        const dn0 = dnLevels[0].prob;
        const bias = actualSample > 0 ? ((up0 - dn0) >= 6 ? 1 : ((dn0 - up0) >= 6 ? -1 : 0)) : 0;

        return {
            sampleSize: actualSample,
            condLabel: lastCond === 1 ? '양봉 후' : '음봉 후',
            upLevels,
            dnLevels,
            up0,
            dn0,
            signals,
            bias,
            summary: actualSample > 0
                ? `${lastCond === 1 ? '양봉후' : '음봉후'} 고점돌파 ${up0.toFixed(1)}% vs 저점이탈 ${dn0.toFixed(1)}% (표본 ${actualSample}봉)`
                : `${lastCond === 1 ? '양봉후' : '음봉후'} 자료 부족 (표본 0봉)`,
            detailText: actualSample > 0
                ? `상단 +1ATR 도달확률 ${upLevels[2].prob.toFixed(1)}% · 하단 -1ATR 이탈확률 ${dnLevels[2].prob.toFixed(1)}%`
                : '동일 조건(양봉/음봉) 누적 관측 표본이 없어 확률 산출 대기 중'
        };
    }

    // =========================================================================
    // RECOMPUTE PIPELINE
    // =========================================================================
    function recomputeAll() {
        state.results = Object.create(null);
        const c = state.candles;
        if (!c || c.length < 20) return;
        const safeV3 = (key, fn) => {
            try { state.results[key] = fn(); } catch (err) { state.results[key] = null; }
        };
        if (state.enabled.st_ai) safeV3('st_ai', () => computeSuperTrendAI(c));
        if (state.enabled.tl_breaks) safeV3('tl_breaks', () => computeTrendlinesWithBreaks(c));
        if (state.enabled.ssl_hybrid) safeV3('ssl_hybrid', () => computeSSLHybrid(c));
        if (state.enabled.brk_prob) safeV3('brk_prob', () => computeBreakoutProbability(c));
    }

    function triggerRedraw() {
        if (typeof state.redrawCb === 'function') {
            try { state.redrawCb(); } catch (e) {}
        }
        try {
            window.dispatchEvent(new CustomEvent('dajavata:ql3-changed'));
        } catch (e) {}
    }

    // =========================================================================
    // CANVAS OVERLAY RENDERER (Main Chart)
    // =========================================================================
    function drawPill(ctx, x, y, text, bg, fg, borderCol) {
        ctx.save();
        ctx.font = '700 10px Pretendard, system-ui, sans-serif';
        const tw = ctx.measureText(text).width;
        const pw = tw + 10, ph = 16;
        const rx = x - pw / 2, ry = y - ph / 2;
        ctx.fillStyle = bg;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(rx, ry, pw, ph, 4);
        else ctx.rect(rx, ry, pw, ph);
        ctx.fill();
        if (borderCol) {
            ctx.strokeStyle = borderCol;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y + 0.5);
        ctx.restore();
    }

    function drawOnCanvas(ctx, chart, series) {
        if (!ctx || !chart || !series || !state.candles.length) return;
        const anyOn = state.enabled.st_ai || state.enabled.tl_breaks || state.enabled.ssl_hybrid || state.enabled.brk_prob;
        if (!anyOn) return;

        const ts = chart.timeScale();
        const lr = ts.getVisibleLogicalRange();
        const n = state.candles.length;
        const fromIdx = lr ? Math.max(0, Math.floor(lr.from) - 2) : 0;
        const toIdx = lr ? Math.min(n - 1, Math.ceil(lr.to) + 2) : n - 1;
        const plotW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : Math.max(80, (ctx.canvas.clientWidth || ctx.canvas.width) - 72);
        const canvasH = ctx.canvas.clientHeight || ctx.canvas.height || 520;
        const light = isLight();

        const xOf = (i) => {
            if (i < 0 || i >= n) return null;
            try {
                const x = ts.timeToCoordinate(state.candles[i].time);
                return (x != null && Number.isFinite(x)) ? x : null;
            } catch (e) { return null; }
        };
        const yOf = (p) => {
            if (!Number.isFinite(p)) return null;
            try {
                const y = series.priceToCoordinate(p);
                return (y != null && Number.isFinite(y)) ? y : null;
            } catch (e) { return null; }
        };

        const invY = (() => {
            const c0 = state.candles[Math.min(n - 1, Math.max(0, toIdx))];
            if (!c0) return false;
            const yh = yOf(num(c0.high)), yl = yOf(num(c0.low));
            return yh != null && yl != null && yl < yh;
        })();
        const yOff = (baseY, isBelow, px) => {
            const sign = (isBelow ? 1 : -1) * (invY ? -1 : 1);
            return Math.max(14, Math.min(canvasH - 14, baseY + sign * px));
        };
        // [v152 P2-05] Clip all V3 canvas overlays strictly to plot area so ribbons/lines never bleed over axes
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotW, Math.max(40, canvasH - 26));
        ctx.clip();

        // 1) SuperTrend AI (K-Means Clustering)
        if (state.enabled.st_ai && state.results.st_ai) {
            const r = state.results.st_ai;
            ctx.save();
            // Ribbon fill between Close and Adaptive SuperTrend
            for (let i = fromIdx; i < toIdx; i++) {
                const x1 = xOf(i), x2 = xOf(i + 1);
                const yc1 = yOf(num(state.candles[i].close)), yc2 = yOf(num(state.candles[i + 1].close));
                const yt1 = yOf(r.tsLine[i]), yt2 = yOf(r.tsLine[i + 1]);
                if (x1 == null || x2 == null || yc1 == null || yc2 == null || yt1 == null || yt2 == null) continue;
                if (x2 < 0 || x1 > plotW) continue;
                if (r.dirArr[i] !== r.dirArr[i + 1]) continue;
                ctx.fillStyle = r.dirArr[i] === 1 ? 'rgba(16, 185, 129, 0.11)' : 'rgba(244, 63, 94, 0.11)';
                ctx.beginPath();
                ctx.moveTo(x1, yc1); ctx.lineTo(x2, yc2);
                ctx.lineTo(x2, yt2); ctx.lineTo(x1, yt1);
                ctx.closePath();
                ctx.fill();
            }
            // Adaptive SuperTrend line (segmented by trend direction)
            for (let i = fromIdx; i < toIdx; i++) {
                if (r.dirArr[i] !== r.dirArr[i + 1]) continue;
                const x1 = xOf(i), x2 = xOf(i + 1);
                const y1 = yOf(r.tsLine[i]), y2 = yOf(r.tsLine[i + 1]);
                if (x1 == null || x2 == null || y1 == null || y2 == null || x2 < 0 || x1 > plotW) continue;
                ctx.strokeStyle = r.dirArr[i] === 1 ? '#10b981' : '#f43f5e';
                ctx.lineWidth = 2.4;
                ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            }
            // Performance-weighted AMA companion dashed curve
            ctx.strokeStyle = light ? 'rgba(99, 102, 241, 0.72)' : 'rgba(167, 139, 250, 0.78)';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            let amaStarted = false;
            for (let i = fromIdx; i <= toIdx; i++) {
                const x = xOf(i), y = yOf(r.amaLine[i]);
                if (x == null || y == null || x < 0 || x > plotW) { amaStarted = false; continue; }
                if (!amaStarted) { ctx.moveTo(x, y); amaStarted = true; } else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.setLineDash([]);

            // Flip Signal Pills with 0~10 AI Score
            r.signals.forEach(s => {
                if (s.idx < fromIdx || s.idx > toIdx) return;
                const x = xOf(s.idx);
                const y = yOf(s.dir === 1 ? num(state.candles[s.idx].low) : num(state.candles[s.idx].high));
                if (x == null || y == null || x < 18 || x > plotW - 18) return;
                const py = yOff(y, s.dir === 1, 18);
                drawPill(
                    ctx, x, py,
                    s.dir === 1 ? `▲ AI매수 ${s.score}` : `▼ AI매도 ${s.score}`,
                    s.dir === 1 ? 'rgba(16, 185, 129, 0.92)' : 'rgba(244, 63, 94, 0.92)',
                    '#ffffff',
                    s.dir === 1 ? '#34d399' : '#fda4af'
                );
            });
            // Right-edge status badge
            const lx = xOf(n - 1), ly = yOf(r.tsLine[n - 1]);
            if (lx != null && ly != null && lx <= plotW - 10) {
                const bx = Math.min(plotW - 58, lx + 48);
                drawPill(
                    ctx, bx, Math.max(16, Math.min(canvasH - 16, ly)),
                    `AI ${r.factorArr[n - 1].toFixed(1)}× · ${r.scoreArr[n - 1]}/10`,
                    r.dirArr[n - 1] === 1 ? 'rgba(6, 78, 59, 0.92)' : 'rgba(136, 19, 55, 0.92)',
                    '#ffffff',
                    r.dirArr[n - 1] === 1 ? '#10b981' : '#f43f5e'
                );
            }
            ctx.restore();
        }

        // 2) Trendlines with Breaks (Multi-Slope Pivot Diagonal Channels)
        if (state.enabled.tl_breaks && state.results.tl_breaks) {
            const r = state.results.tl_breaks;
            ctx.save();
            const drawRay = (arr, brkArr, mainCol, parArr, isUpRay) => {
                for (let i = Math.max(1, fromIdx); i <= toIdx; i++) {
                    const v0 = arr[i - 1], v1 = arr[i];
                    if (!Number.isFinite(v0) || !Number.isFinite(v1)) continue;
                    // Break stroke on pivot jump
                    if (Math.abs(v1 - v0) > Math.max(1e-6, num(state.candles[i].close) * 0.08)) continue;
                    const x0 = xOf(i - 1), x1 = xOf(i);
                    const y0 = yOf(v0), y1 = yOf(v1);
                    if (x0 == null || x1 == null || y0 == null || y1 == null || x1 < 0 || x0 > plotW) continue;
                    const broken = brkArr[i] === 1;
                    ctx.strokeStyle = mainCol;
                    ctx.globalAlpha = broken ? 0.35 : 0.92;
                    ctx.lineWidth = broken ? 1.2 : 2.0;
                    ctx.setLineDash(broken ? [3, 4] : []);
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

                    // Subtle parallel corridor line
                    if (!broken && Number.isFinite(parArr[i - 1]) && Number.isFinite(parArr[i])) {
                        const py0 = yOf(parArr[i - 1]), py1 = yOf(parArr[i]);
                        if (py0 != null && py1 != null) {
                            ctx.globalAlpha = 0.28;
                            ctx.lineWidth = 1.0;
                            ctx.setLineDash([4, 4]);
                            ctx.beginPath(); ctx.moveTo(x0, py0); ctx.lineTo(x1, py1); ctx.stroke();
                        }
                    }
                }
                ctx.setLineDash([]);
                ctx.globalAlpha = 1;
            };
            drawRay(r.upperArr, r.upperBroken, '#f43f5e', r.upperParArr, true);
            drawRay(r.lowerArr, r.lowerBroken, '#10b981', r.lowerParArr, false);

            // Pivot anchor dots
            r.pivotHighs.forEach(p => {
                if (p.idx < fromIdx || p.idx > toIdx) return;
                const x = xOf(p.idx), y = yOf(p.price);
                if (x == null || y == null || x < 4 || x > plotW - 4) return;
                ctx.fillStyle = '#f43f5e';
                ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
            });
            r.pivotLows.forEach(p => {
                if (p.idx < fromIdx || p.idx > toIdx) return;
                const x = xOf(p.idx), y = yOf(p.price);
                if (x == null || y == null || x < 4 || x > plotW - 4) return;
                ctx.fillStyle = '#10b981';
                ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
            });

            // Breakout 'B' pills
            r.signals.forEach(s => {
                if (s.idx < fromIdx || s.idx > toIdx) return;
                const x = xOf(s.idx);
                const y = yOf(s.dir === 1 ? num(state.candles[s.idx].low) : num(state.candles[s.idx].high));
                if (x == null || y == null || x < 16 || x > plotW - 16) return;
                const py = yOff(y, s.dir === 1, 20);
                drawPill(
                    ctx, x, py,
                    s.label,
                    s.dir === 1 ? 'rgba(14, 165, 233, 0.94)' : 'rgba(225, 29, 72, 0.94)',
                    '#ffffff',
                    s.dir === 1 ? '#7dd3fc' : '#fda4af'
                );
            });
            ctx.restore();
        }

        // 3) SSL Hybrid (Baseline Neutral Channel + SSL1 + SSL2 Continuation + ATR Exit)
        if (state.enabled.ssl_hybrid && state.results.ssl_hybrid) {
            const r = state.results.ssl_hybrid;
            ctx.save();
            // Baseline Channel shaded ribbon (Teal bull / Rose bear / Slate neutral)
            for (let i = fromIdx; i < toIdx; i++) {
                const x1 = xOf(i), x2 = xOf(i + 1);
                const yu1 = yOf(r.upperK[i]), yu2 = yOf(r.upperK[i + 1]);
                const yl1 = yOf(r.lowerK[i]), yl2 = yOf(r.lowerK[i + 1]);
                if (x1 == null || x2 == null || yu1 == null || yu2 == null || yl1 == null || yl2 == null) continue;
                if (x2 < 0 || x1 > plotW) continue;
                const st = r.baseState[i];
                ctx.fillStyle = st === 1
                    ? 'rgba(20, 184, 166, 0.22)'
                    : (st === -1 ? 'rgba(244, 63, 94, 0.22)' : 'rgba(148, 163, 184, 0.18)');
                ctx.beginPath();
                ctx.moveTo(x1, yu1); ctx.lineTo(x2, yu2);
                ctx.lineTo(x2, yl2); ctx.lineTo(x1, yl1);
                ctx.closePath();
                ctx.fill();
            }
            // Bold Baseline Curve
            for (let i = fromIdx; i < toIdx; i++) {
                const x1 = xOf(i), x2 = xOf(i + 1);
                const y1 = yOf(r.bbmc[i]), y2 = yOf(r.bbmc[i + 1]);
                if (x1 == null || x2 == null || y1 == null || y2 == null || x2 < 0 || x1 > plotW) continue;
                const st = r.baseState[i];
                ctx.strokeStyle = st === 1 ? '#14b8a6' : (st === -1 ? '#f43f5e' : '#94a3b8');
                ctx.lineWidth = 2.6;
                ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            }
            // SSL2 Continuation Diamonds
            r.contMarkers.forEach(m => {
                if (m.idx < fromIdx || m.idx > toIdx) return;
                const x = xOf(m.idx), y = yOf(m.price);
                if (x == null || y == null || x < 8 || x > plotW - 8) return;
                const dy = yOff(y, m.dir === 1, 10);
                ctx.fillStyle = m.dir === 1 ? '#2dd4bf' : '#fb7185';
                ctx.strokeStyle = light ? '#0f172a' : '#ffffff';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, dy - 4.5); ctx.lineTo(x + 4.5, dy);
                ctx.lineTo(x, dy + 4.5); ctx.lineTo(x - 4.5, dy);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            });
            // Exit '✕' subtle markers (recent 24 visible)
            const visExits = r.exitMarkers.filter(m => m.idx >= fromIdx && m.idx <= toIdx).slice(-24);
            visExits.forEach(m => {
                const x = xOf(m.idx), y = yOf(m.price);
                if (x == null || y == null || x < 8 || x > plotW - 8) return;
                const ey = yOff(y, m.dir !== -1, 12);
                ctx.font = '700 10px Pretendard, system-ui, sans-serif';
                ctx.fillStyle = m.dir === -1 ? '#f59e0b' : '#38bdf8';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('✕', x, ey);
            });
            ctx.restore();
        }

        // 4) Breakout Probability (5 Upper + 5 Lower Probability Shelves + Top-Right HUD)
        if (state.enabled.brk_prob && state.results.brk_prob) {
            const r = state.results.brk_prob;
            const lastX = xOf(n - 1);
            if (lastX != null && lastX > 20) {
                ctx.save();
                const startX = Math.max(20, lastX - 36);
                const endX = Math.min(plotW - 4, lastX + 94);
                const usedPillYs = [];
                const drawShelf = (lvl, isUp) => {
                    const y = yOf(lvl.price);
                    if (y == null || y < 14 || y > canvasH - 36) return;
                    const alpha = Math.max(0.28, Math.min(0.95, lvl.prob / 80));
                    ctx.strokeStyle = isUp ? `rgba(16, 185, 129, ${alpha})` : `rgba(244, 63, 94, ${alpha})`;
                    ctx.lineWidth = lvl.step === 0 ? 1.8 : 1.1;
                    ctx.setLineDash(lvl.step === 0 ? [] : [3, 3]);
                    ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(endX, y); ctx.stroke();
                    ctx.setLineDash([]);
                    if (usedPillYs.some(uy => Math.abs(uy - y) < 17)) return;
                    usedPillYs.push(y);
                    const tag = `${isUp ? '▲' : '▼'} ${lvl.prob.toFixed(0)}%`;
                    drawPill(
                        ctx, Math.min(plotW - 26, endX - 18), y,
                        tag,
                        isUp ? 'rgba(6, 78, 59, 0.88)' : 'rgba(136, 19, 55, 0.88)',
                        '#ffffff',
                        isUp ? '#10b981' : '#f43f5e'
                    );
                };
                // Draw 0, +0.5, +1.0, +1.5 ATR levels (4 clean non-crowded tiers)
                [0, 1, 2, 3].forEach(k => {
                    drawShelf(r.upLevels[k], true);
                    drawShelf(r.dnLevels[k], false);
                });

                // Compact top-right probability summary HUD
                const hudW = 204, hudH = 44;
                const hx = Math.max(8, plotW - hudW - 10), hy = 10;
                ctx.fillStyle = light ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.88)';
                ctx.strokeStyle = light ? 'rgba(148,163,184,0.5)' : 'rgba(56,189,248,0.4)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(hx, hy, hudW, hudH, 8);
                else ctx.rect(hx, hy, hudW, hudH);
                ctx.fill();
                ctx.stroke();

                ctx.font = '700 10px Pretendard, system-ui, sans-serif';
                ctx.fillStyle = light ? '#334155' : '#94a3b8';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'top';
                ctx.fillText(`📊 돌파 확률 (${r.condLabel} · ${r.sampleSize}봉 표본)`, hx + 9, hy + 6);
                ctx.font = '800 11px Pretendard, system-ui, sans-serif';
                if (r.sampleSize > 0) {
                    ctx.fillStyle = '#10b981';
                    ctx.fillText(`▲ 고점돌파 ${r.up0.toFixed(1)}%`, hx + 9, hy + 23);
                    ctx.fillStyle = '#f43f5e';
                    ctx.textAlign = 'right';
                    ctx.fillText(`▼ 저점이탈 ${r.dn0.toFixed(1)}%`, hx + hudW - 9, hy + 23);
                } else {
                    ctx.fillStyle = '#94a3b8';
                    ctx.fillText('자료 부족 (표본 0봉 — 관측 대기)', hx + 9, hy + 23);
                }
                ctx.restore();
            }
        }
        ctx.restore();
    }

    // =========================================================================
    // TOOLBAR POPOVER UI (100% Isolated, Zero Impact on V1/V2 Popovers)
    // =========================================================================
    function updatePackButton() {
        const btn = document.getElementById(PACK.btnId);
        if (!btn) return;
        const cnt = ALL_ITEMS.filter(it => state.enabled[it.id]).length;
        btn.classList.toggle('active', cnt > 0);
        const cntEl = btn.querySelector('.ql3-cnt');
        if (cntEl) cntEl.textContent = cnt > 0 ? `(${cnt})` : '▾';
    }

    function closePopover() {
        const pop = document.getElementById('cs-ql3-popover');
        if (pop) pop.remove();
        state.popoverOpen = false;
    }

    function toggleItem(id, on) {
        if (!ITEM_BY_ID[id]) return;
        state.enabled[id] = !!on;
        savePrefs();
        updatePackButton();
        recomputeAll();
        triggerRedraw();
    }

    function openPopover(anchorBtn) {
        if (state.popoverOpen && document.getElementById('cs-ql3-popover')) {
            closePopover();
            return;
        }
        closePopover();
        // Close V2 popover if open
        const v2Pop = document.getElementById('cs-ql2-popover');
        if (v2Pop) v2Pop.remove();

        const pop = document.createElement('div');
        pop.id = 'cs-ql3-popover';
        pop.className = 'cs-ql2-popover';
        pop.setAttribute('role', 'dialog');

        pop.innerHTML = `
            <div class="cs-ql2-pop-hdr">
                <span>${PACK.icon} ${PACK.label}</span>
                <div class="cs-ql2-pop-actions">
                    <button type="button" data-ql3-all="on">전체 ON</button>
                    <button type="button" data-ql3-all="off">전체 OFF</button>
                    <button type="button" data-ql3-close="1">✕</button>
                </div>
            </div>
            <div class="cs-ql2-pop-list">
                ${ALL_ITEMS.map((it, idx) => `
                    <label class="cs-ql2-pop-item">
                        <input type="checkbox" data-ql3-id="${it.id}" ${state.enabled[it.id] ? 'checked' : ''}>
                        <div class="cs-ql2-pop-txt">
                            <div class="cs-ql2-pop-name">
                                #${idx + 1} ${it.name}
                                <span class="ql2-tag-causal">비리페인팅</span>
                            </div>
                            <div class="cs-ql2-pop-desc">${it.desc}</div>
                        </div>
                    </label>
                `).join('')}
            </div>
        `;
        document.body.appendChild(pop);

        const rect = anchorBtn.getBoundingClientRect();
        const popW = Math.min(350, window.innerWidth - 20);
        const left = Math.max(10, Math.min(rect.left, window.innerWidth - popW - 12));
        const top = Math.min(rect.bottom + 6, window.innerHeight - 280);
        pop.style.left = `${left}px`;
        pop.style.top = `${Math.max(12, top)}px`;
        state.popoverOpen = true;

        pop.querySelectorAll('input[data-ql3-id]').forEach(chk => {
            chk.addEventListener('change', () => {
                const id = chk.getAttribute('data-ql3-id');
                toggleItem(id, chk.checked);
            });
        });

        const onAll = pop.querySelector('[data-ql3-all="on"]');
        const offAll = pop.querySelector('[data-ql3-all="off"]');
        const clsBtn = pop.querySelector('[data-ql3-close="1"]');
        if (onAll) {
            onAll.addEventListener('click', (e) => {
                e.stopPropagation();
                ALL_ITEMS.forEach(it => { state.enabled[it.id] = true; });
                savePrefs();
                updatePackButton();
                recomputeAll();
                triggerRedraw();
                pop.querySelectorAll('input[data-ql3-id]').forEach(chk => { chk.checked = true; });
            });
        }
        if (offAll) {
            offAll.addEventListener('click', (e) => {
                e.stopPropagation();
                ALL_ITEMS.forEach(it => { state.enabled[it.id] = false; });
                savePrefs();
                updatePackButton();
                recomputeAll();
                triggerRedraw();
                pop.querySelectorAll('input[data-ql3-id]').forEach(chk => { chk.checked = false; });
            });
        }
        if (clsBtn) clsBtn.addEventListener('click', closePopover);
    }

    let _docBound = false;
    function bindToolbar(container, redrawCb) {
        state.redrawCb = redrawCb;
        const btn = (container && container.querySelector(`#${PACK.btnId}`)) || document.getElementById(PACK.btnId);
        if (btn && !btn.dataset.ql3Bound) {
            btn.dataset.ql3Bound = '1';
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                openPopover(btn);
            });
        }
        if (!_docBound) {
            _docBound = true;
            document.addEventListener('click', (ev) => {
                const pop = document.getElementById('cs-ql3-popover');
                if (!pop) return;
                if (pop.contains(ev.target)) return;
                if (ev.target && ev.target.closest && ev.target.closest(`#${PACK.btnId}`)) return;
                closePopover();
            });
            document.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape') closePopover();
            });
        }
        updatePackButton();
    }

    // =========================================================================
    // ECOSYSTEM ADAPTERS (Backtest, Timeline, AI Prompt, PNG, Presets, Replay)
    // =========================================================================
    const _btV3WeakCache = typeof WeakMap === 'function' ? new WeakMap() : null;

    function getBacktestEntrySets(mode = 'active', dir = 'long') {
        const c = state.candles;
        if (!c || c.length < 35) return [];
        const targetDir = dir === 'short' ? -1 : 1;
        const sets = [];
        let cachedMap = _btV3WeakCache ? _btV3WeakCache.get(c) : null;
        if (_btV3WeakCache && !cachedMap) {
            cachedMap = {};
            _btV3WeakCache.set(c, cachedMap);
        }
        ALL_ITEMS.forEach(it => {
            const isActive = !!state.enabled[it.id];
            if (mode === 'active' && !isActive) return;
            let res = state.results[it.id] || (cachedMap && cachedMap[it.id]);
            if (!res) {
                if (it.id === 'st_ai') res = computeSuperTrendAI(c);
                else if (it.id === 'tl_breaks') res = computeTrendlinesWithBreaks(c);
                else if (it.id === 'ssl_hybrid') res = computeSSLHybrid(c);
                else if (it.id === 'brk_prob') res = computeBreakoutProbability(c);
                if (cachedMap && res) cachedMap[it.id] = res;
            }
            if (!res || !Array.isArray(res.signals)) return;
            const entries = Array.from(new Set(res.signals.filter(s => s.dir === targetDir && Number.isInteger(s.idx) && s.idx >= 0 && s.idx < c.length - 1).map(s => s.idx))).sort((a, b) => a - b);
            sets.push({
                id: `v3_${it.id}`,
                name: `[V3] ${it.name}`,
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
            const biasStr = res.bias > 0 ? 'bull' : (res.bias < 0 ? 'bear' : 'neut');
            const statusText = res.bias > 0 ? '강세 우위' : (res.bias < 0 ? '약세 경계' : '중립 관찰');
            engines.push({
                id: `v3_${it.id}`,
                icon: PACK.icon,
                name: it.name,
                summary: res.summary || '-',
                bias: res.bias || 0,
                signalCount: Array.isArray(res.signals) ? res.signals.length : 0
            });
            levels.push({
                icon: PACK.icon,
                name: it.name,
                bias: biasStr,
                statusText,
                keyLevelsText: res.summary || '-',
                detailText: res.detailText || it.desc || ''
            });
            if (Array.isArray(res.signals)) {
                const intra = isIntradayTf(state.tf);
                const isBlindV3 = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                res.signals.forEach(s => {
                    const tStr = isBlindV3 ? `Bar #${s.idx != null ? s.idx + 1 : 0}` : (dateKey(s.time, intra) || String(s.time || ''));
                    allSignals.push({
                        idx: s.idx,
                        time: s.time,
                        timeText: tStr,
                        price: s.price,
                        priceText: fmtPx(s.price),
                        dir: s.dir,
                        engineId: s.engineId || `v3_${it.id}`,
                        engineIcon: PACK.icon,
                        badgeText: s.label || it.name,
                        logic: `${it.name} · ${it.desc}`
                    });
                });
            }
        });
        return {
            activeCount: engines.length,
            engines,
            levels,
            allSignals,
            signals: allSignals.slice(-30)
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
        updatePackButton();
        recomputeAll();
        triggerRedraw();
    }

    function onCandlesLoaded(candles, stock, isOverseas, tf, meta, opts) {
        const isReplayTick = !!(opts && opts.isReplayTick);
        state.candles = Array.isArray(candles) ? candles : [];
        state.stock = stock || null;
        state.isOverseas = !!isOverseas;
        state.tf = tf || 'dayCandle';
        state.meta = meta || null;
        recomputeAll();
        if (!isReplayTick) updatePackButton();
    }

    function refreshTheme() {
        triggerRedraw();
    }

    window.addEventListener('dajavata:vault-restored', () => {
        loadPrefs();
        updatePackButton();
        recomputeAll();
        triggerRedraw();
    });
    // [v241 V12 / E06] Recompute cached tl_breaks detailText date mask immediately when Blind Replay toggles
    if (!window.__cqlV3BlindBound) {
        window.__cqlV3BlindBound = true;
        window.addEventListener('dajavata:blind-changed', () => {
            recomputeAll();
            triggerRedraw();
        });
    }

    // [v148 U-02] Split MTF & Multi-Chart helpers so V3 AI SuperTrend & SSL Hybrid work on 2/4/6-split views too
    function computeSplitSuperTrendAI(candles) {
        const res = computeSuperTrendAI(candles);
        if (!res) return null;
        return candles.map((c, i) => ({
            time: c.time,
            value: res.tsLine[i],
            dir: res.dirArr[i]
        })).filter(x => Number.isFinite(x.value));
    }

    function computeSplitSSLHybrid(candles) {
        const res = computeSSLHybrid(candles);
        if (!res) return null;
        return {
            mid: candles.map((c, i) => ({ time: c.time, value: res.bbmc[i] })).filter(x => Number.isFinite(x.value)),
            upper: candles.map((c, i) => ({ time: c.time, value: res.upperK[i] })).filter(x => Number.isFinite(x.value)),
            lower: candles.map((c, i) => ({ time: c.time, value: res.lowerK[i] })).filter(x => Number.isFinite(x.value))
        };
    }

    window.ChartQuantLabV3 = {
        VERSION: '1.2.0',
        PACK,
        ALL_ITEMS,
        bindToolbar,
        onCandlesLoaded,
        drawOnCanvas,
        refreshTheme,
        getBacktestEntrySets,
        getBottomAnalysisData,
        getCompactQuantSummary,
        getActiveKeys,
        applyCustomKeys,
        computeSplitSuperTrendAI,
        computeSplitSSLHybrid,
        _debugState: state
    };
})();
