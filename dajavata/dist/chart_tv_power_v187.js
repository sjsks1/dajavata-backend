/**
 * DAJAVATA TradingView Stage 1 Power Module (v187)
 * 1) TV-02: 26-Indicator Causal Technicals Speedometer Gauge (Oscillators 11 + Moving Averages 15)
 * 2) TV-03: Zero-Lookahead Inline Chart Event Markers (Lockup 🔒, Macro FOMC/CPI/NFP 🏛️, US Earnings E, Splits S)
 * 3) TV-07: Power Chart Shortcuts (Shift+Drag Quick Measure, Ctrl-Hold Temp Magnet, Draggable Favorite Drawing Bar)
 *
 * Strictly causal (respects Bar Replay), Zero-API extra backend load, Zero-PII, Dark/Light/OLED/GlobalColorFlip ready.
 */
(function () {
    'use strict';

    if (window.DajavataTvPower && window.DajavataTvPower.__loaded) return;

    const FAV_DRAW_LS_KEY = 'dajavata_fav_draw_tools_v1';
    const FAV_DRAW_OPEN_KEY = 'dajavata_fav_draw_open_v1';
    const FAV_DRAW_POS_KEY = 'dajavata_fav_draw_pos_v1';
    const EVENTS_TOGGLE_KEY = 'dajavata_tv_events_v1';

    const DEFAULT_FAV_TOOLS = ['trendline', 'horizontal', 'fibonacci', 'box', 'long_pos', 'ruler', 'text'];

    const DRAW_TOOL_CATALOG = [
        { id: 'trendline', label: '추세선', icon: 'ph-line-segment' },
        { id: 'horizontal', label: '수평선', icon: 'ph-minus' },
        { id: 'fibonacci', label: '피보나치', icon: 'ph-sliders-horizontal' },
        { id: 'box', label: '매물대 박스', icon: 'ph-selection-plus' },
        { id: 'long_pos', label: '롱 포지션', icon: 'ph-trend-up' },
        { id: 'short_pos', label: '숏 포지션', icon: 'ph-trend-down' },
        { id: 'ruler', label: '자 측정', icon: 'ph-ruler' },
        { id: 'text', label: '텍스트 메모', icon: 'ph-text-t' },
        { id: 'brush', label: '브러시', icon: 'ph-paint-brush' },
        { id: 'avwap_anchor', label: '앵커드 VWAP', icon: 'ph-anchor' },
        { id: 'fib_extension', label: '피보나치 확장', icon: 'ph-arrows-out-line-vertical' },
        { id: 'elliott_15', label: '엘리어트 1-5', icon: 'ph-wave-sine' },
    ];

    const state = {
        eventsEnabled: (() => {
            try {
                const v = localStorage.getItem(EVENTS_TOGGLE_KEY);
                return v === null ? true : v === '1';
            } catch (e) { return true; }
        })(),
        eventsCache: null,
        eventsLoading: null,
        pinnedEventAnchor: null,
        favBarOpen: (() => {
            try { return localStorage.getItem(FAV_DRAW_OPEN_KEY) === '1'; } catch (e) { return false; }
        })(),
        favTools: (() => {
            try {
                const raw = localStorage.getItem(FAV_DRAW_LS_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed) && parsed.length) return parsed.slice(0, 10);
                }
            } catch (e) {}
            return DEFAULT_FAV_TOOLS.slice();
        })(),
        gaugeOpen: false,
        gaugeDetailOpen: false,
        ctrlTempMagnetActive: false,
        shiftTempRulerActive: false,
        shiftPrevTool: 'cursor',
        boundChartRef: null,
        rangeSubBound: false,
        evRenderTimer: null,
        toastTimer: null,
    };

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getScannerState() {
        try {
            if (window.ChartScanner && window.ChartScanner._p0TestHooks && typeof window.ChartScanner._p0TestHooks.getState === 'function') {
                return window.ChartScanner._p0TestHooks.getState();
            }
        } catch (e) {}
        return null;
    }

    function getActiveCausalCandles() {
        const st = getScannerState();
        if (!st) return [];
        if (st.replayMode && Array.isArray(st.replayFullCandles) && st.replayFullCandles.length) {
            const endIdx = Math.max(1, Math.min(st.replayFullCandles.length, (Number(st.replayIdx) || 0) + 1));
            return st.replayFullCandles.slice(0, endIdx);
        }
        return Array.isArray(st.currentCandles) ? st.currentCandles : [];
    }

    function isGlobalColorFlip() {
        return document.body.classList.contains('global-colors-theme');
    }

    function showPowerToast(msg) {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        let el = document.getElementById('tvp-power-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'tvp-power-toast';
            el.className = 'tvp-power-toast';
            host.appendChild(el);
        }
        el.textContent = msg;
        el.classList.add('is-visible');
        if (state.toastTimer) clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => {
            el.classList.remove('is-visible');
        }, 1400);
    }

    // =========================================================================
    // TV-02: 26-Indicator Causal Technicals Engine (Oscillators 11 + MAs 15)
    // =========================================================================
    function calcSmaAt(arr, period, idx) {
        if (idx < period - 1) return null;
        let sum = 0;
        for (let i = idx - period + 1; i <= idx; i++) sum += arr[i];
        return sum / period;
    }

    function calcEmaSeries(arr, period) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        if (n < period) return out;
        let sum = 0;
        for (let i = 0; i < period; i++) sum += arr[i];
        let ema = sum / period;
        out[period - 1] = ema;
        const k = 2 / (period + 1);
        for (let i = period; i < n; i++) {
            ema = arr[i] * k + ema * (1 - k);
            out[i] = ema;
        }
        return out;
    }

    function calcWmaSeries(arr, period) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        if (n < period) return out;
        const denom = (period * (period + 1)) / 2;
        for (let i = period - 1; i < n; i++) {
            let num = 0;
            for (let j = 0; j < period; j++) num += arr[i - period + 1 + j] * (j + 1);
            out[i] = num / denom;
        }
        return out;
    }

    function calcRsiSeries(closes, period) {
        const n = closes.length;
        const out = new Array(n).fill(null);
        if (n <= period) return out;
        let gainSum = 0;
        let lossSum = 0;
        for (let i = 1; i <= period; i++) {
            const diff = closes[i] - closes[i - 1];
            if (diff > 0) gainSum += diff;
            else lossSum -= diff;
        }
        let avgG = gainSum / period;
        let avgL = lossSum / period;
        out[period] = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);
        for (let i = period + 1; i < n; i++) {
            const diff = closes[i] - closes[i - 1];
            const g = diff > 0 ? diff : 0;
            const l = diff < 0 ? -diff : 0;
            avgG = (avgG * (period - 1) + g) / period;
            avgL = (avgL * (period - 1) + l) / period;
            out[i] = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);
        }
        return out;
    }

    function fmtNum(v, priceLike) {
        if (v == null || !Number.isFinite(v)) return '-';
        if (priceLike && typeof window.dajavataFormatAssetPrice === 'function') {
            const st = getScannerState();
            return window.dajavataFormatAssetPrice(v, st ? st.selectedStockCode : '');
        }
        const abs = Math.abs(v);
        if (abs >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
        if (abs >= 10) return v.toFixed(2);
        return v.toFixed(3);
    }

    function classifyScore(score) {
        if (score >= 0.5) return { key: 'strong_buy', label: '강력 매수' };
        if (score >= 0.1) return { key: 'buy', label: '매수' };
        if (score <= -0.5) return { key: 'strong_sell', label: '강력 매도' };
        if (score <= -0.1) return { key: 'sell', label: '매도' };
        return { key: 'neutral', label: '중립' };
    }

    function summarizeVotes(rows) {
        let buy = 0;
        let neutral = 0;
        let sell = 0;
        rows.forEach(r => {
            if (r.sig === 'buy') buy += 1;
            else if (r.sig === 'sell') sell += 1;
            else neutral += 1;
        });
        const total = buy + neutral + sell;
        const score = total > 0 ? (buy - sell) / total : 0;
        const cls = classifyScore(score);
        return { buy, neutral, sell, total, score, ratingKey: cls.key, ratingLabel: cls.label };
    }

    function computeTechnicals26(candles) {
        if (!Array.isArray(candles) || candles.length < 20) {
            return { ready: false, count: candles ? candles.length : 0 };
        }
        const n = candles.length;
        const last = n - 1;
        const prev = n - 2;
        const highs = candles.map(c => Number(c.high));
        const lows = candles.map(c => Number(c.low));
        const closes = candles.map(c => Number(c.close));
        const vols = candles.map(c => Number(c.volume) || 0);
        const closeNow = closes[last];

        const oscillators = [];
        const movingAverages = [];

        // 1. RSI (14)
        const rsiArr = calcRsiSeries(closes, 14);
        const rsi0 = rsiArr[last];
        const rsi1 = rsiArr[prev];
        let rsiSig = 'neutral';
        if (rsi0 != null && rsi1 != null) {
            if (rsi0 < 30 && rsi0 > rsi1) rsiSig = 'buy';
            else if (rsi0 > 70 && rsi0 < rsi1) rsiSig = 'sell';
        }
        oscillators.push({ name: 'RSI (14)', value: fmtNum(rsi0), sig: rsiSig });

        // 2. Stochastic %K (14, 3, 3)
        const rawK = new Array(n).fill(null);
        for (let i = 13; i < n; i++) {
            let hh = -Infinity;
            let ll = Infinity;
            for (let j = i - 13; j <= i; j++) {
                if (highs[j] > hh) hh = highs[j];
                if (lows[j] < ll) ll = lows[j];
            }
            rawK[i] = hh === ll ? 50 : ((closes[i] - ll) / (hh - ll)) * 100;
        }
        const smoothK = new Array(n).fill(null);
        for (let i = 15; i < n; i++) {
            if (rawK[i] != null && rawK[i - 1] != null && rawK[i - 2] != null) {
                smoothK[i] = (rawK[i] + rawK[i - 1] + rawK[i - 2]) / 3;
            }
        }
        const smoothD = new Array(n).fill(null);
        for (let i = 17; i < n; i++) {
            if (smoothK[i] != null && smoothK[i - 1] != null && smoothK[i - 2] != null) {
                smoothD[i] = (smoothK[i] + smoothK[i - 1] + smoothK[i - 2]) / 3;
            }
        }
        const sk0 = smoothK[last];
        const sd0 = smoothD[last];
        let stochSig = 'neutral';
        if (sk0 != null && sd0 != null) {
            if (sk0 < 20 && sd0 < 20 && sk0 > sd0) stochSig = 'buy';
            else if (sk0 > 80 && sd0 > 80 && sk0 < sd0) stochSig = 'sell';
        }
        oscillators.push({ name: 'Stochastic %K (14, 3, 3)', value: fmtNum(sk0), sig: stochSig });

        // 3. CCI (20)
        const tp = closes.map((c, i) => (highs[i] + lows[i] + c) / 3);
        const calcCciAt = (idx) => {
            if (idx < 19) return null;
            const mean = calcSmaAt(tp, 20, idx);
            let dev = 0;
            for (let j = idx - 19; j <= idx; j++) dev += Math.abs(tp[j] - mean);
            const md = dev / 20;
            return md === 0 ? 0 : (tp[idx] - mean) / (0.015 * md);
        };
        const cci0 = calcCciAt(last);
        const cci1 = calcCciAt(prev);
        let cciSig = 'neutral';
        if (cci0 != null && cci1 != null) {
            if (cci0 < -100 && cci0 > cci1) cciSig = 'buy';
            else if (cci0 > 100 && cci0 < cci1) cciSig = 'sell';
        }
        oscillators.push({ name: 'CCI (20)', value: fmtNum(cci0), sig: cciSig });

        // 4. ADX (14)
        let adxVal = null;
        let adxSig = 'neutral';
        if (n >= 29) {
            const tr = new Array(n).fill(0);
            const dmP = new Array(n).fill(0);
            const dmM = new Array(n).fill(0);
            for (let i = 1; i < n; i++) {
                tr[i] = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
                const up = highs[i] - highs[i - 1];
                const dn = lows[i - 1] - lows[i];
                dmP[i] = up > dn && up > 0 ? up : 0;
                dmM[i] = dn > up && dn > 0 ? dn : 0;
            }
            let sTr = 0, sP = 0, sM = 0;
            for (let i = 1; i <= 14; i++) { sTr += tr[i]; sP += dmP[i]; sM += dmM[i]; }
            const dxArr = [];
            let prevDiP = 0, prevDiM = 0, curDiP = 0, curDiM = 0;
            for (let i = 14; i < n; i++) {
                if (i > 14) {
                    sTr = sTr - sTr / 14 + tr[i];
                    sP = sP - sP / 14 + dmP[i];
                    sM = sM - sM / 14 + dmM[i];
                }
                prevDiP = curDiP;
                prevDiM = curDiM;
                curDiP = sTr > 0 ? (sP / sTr) * 100 : 0;
                curDiM = sTr > 0 ? (sM / sTr) * 100 : 0;
                const denom = curDiP + curDiM;
                dxArr.push(denom > 0 ? (Math.abs(curDiP - curDiM) / denom) * 100 : 0);
            }
            if (dxArr.length >= 14) {
                let adx = 0;
                for (let i = 0; i < 14; i++) adx += dxArr[i];
                adx /= 14;
                for (let i = 14; i < dxArr.length; i++) adx = (adx * 13 + dxArr[i]) / 14;
                adxVal = adx;
                if (adx > 20 && curDiP > curDiM && curDiP > prevDiP) adxSig = 'buy';
                else if (adx > 20 && curDiM > curDiP && curDiM > prevDiM) adxSig = 'sell';
            }
        }
        oscillators.push({ name: 'ADX (14)', value: fmtNum(adxVal), sig: adxSig });

        // 5. Awesome Oscillator (5/34)
        const mid = closes.map((_, i) => (highs[i] + lows[i]) / 2);
        const aoAt = (idx) => {
            if (idx < 33) return null;
            return calcSmaAt(mid, 5, idx) - calcSmaAt(mid, 34, idx);
        };
        const ao0 = aoAt(last);
        const ao1 = aoAt(prev);
        const ao2 = aoAt(n - 3);
        let aoSig = 'neutral';
        if (ao0 != null && ao1 != null) {
            const saucerBuy = ao2 != null && ao0 > 0 && ao1 > 0 && ao0 > ao1 && ao1 < ao2;
            const saucerSell = ao2 != null && ao0 < 0 && ao1 < 0 && ao0 < ao1 && ao1 > ao2;
            if ((ao0 > 0 && ao1 <= 0) || saucerBuy) aoSig = 'buy';
            else if ((ao0 < 0 && ao1 >= 0) || saucerSell) aoSig = 'sell';
        }
        oscillators.push({ name: 'Awesome Oscillator', value: fmtNum(ao0), sig: aoSig });

        // 6. Momentum (10)
        const mom0 = last >= 10 ? closes[last] - closes[last - 10] : null;
        const mom1 = prev >= 10 ? closes[prev] - closes[prev - 10] : null;
        let momSig = 'neutral';
        if (mom0 != null && mom1 != null) {
            if (mom0 > mom1) momSig = 'buy';
            else if (mom0 < mom1) momSig = 'sell';
        }
        oscillators.push({ name: 'Momentum (10)', value: fmtNum(mom0), sig: momSig });

        // 7. MACD Level (12, 26)
        const ema12 = calcEmaSeries(closes, 12);
        const ema26 = calcEmaSeries(closes, 26);
        const macdLine = [];
        for (let i = 0; i < n; i++) {
            if (ema12[i] != null && ema26[i] != null) macdLine.push(ema12[i] - ema26[i]);
        }
        let macdVal = null;
        let macdSig = 'neutral';
        if (macdLine.length >= 9) {
            const sigArr = calcEmaSeries(macdLine, 9);
            const mNow = macdLine[macdLine.length - 1];
            const sNow = sigArr[sigArr.length - 1];
            macdVal = mNow;
            if (mNow != null && sNow != null) {
                if (mNow > sNow) macdSig = 'buy';
                else if (mNow < sNow) macdSig = 'sell';
            }
        }
        oscillators.push({ name: 'MACD Level (12, 26)', value: fmtNum(macdVal), sig: macdSig });

        // 8. Stochastic RSI Fast (3, 3, 14, 14)
        const validRsi = rsiArr.filter(v => v != null);
        let sRsiVal = null;
        let sRsiSig = 'neutral';
        if (validRsi.length >= 20) {
            const vrLen = validRsi.length;
            const rawSr = new Array(vrLen).fill(null);
            for (let i = 13; i < vrLen; i++) {
                let hi = -Infinity, lo = Infinity;
                for (let j = i - 13; j <= i; j++) {
                    if (validRsi[j] > hi) hi = validRsi[j];
                    if (validRsi[j] < lo) lo = validRsi[j];
                }
                rawSr[i] = hi === lo ? 50 : ((validRsi[i] - lo) / (hi - lo)) * 100;
            }
            const kSr = [];
            for (let i = 15; i < vrLen; i++) kSr.push((rawSr[i] + rawSr[i - 1] + rawSr[i - 2]) / 3);
            if (kSr.length >= 3) {
                const kNow = kSr[kSr.length - 1];
                const dNow = (kSr[kSr.length - 1] + kSr[kSr.length - 2] + kSr[kSr.length - 3]) / 3;
                sRsiVal = kNow;
                if (kNow < 20 && dNow < 20 && kNow > dNow) sRsiSig = 'buy';
                else if (kNow > 80 && dNow > 80 && kNow < dNow) sRsiSig = 'sell';
            }
        }
        oscillators.push({ name: 'Stoch RSI Fast (3,3,14,14)', value: fmtNum(sRsiVal), sig: sRsiSig });

        // 9. Williams %R (14)
        const calcWrAt = (idx) => {
            if (idx < 13) return null;
            let hh = -Infinity, ll = Infinity;
            for (let j = idx - 13; j <= idx; j++) {
                if (highs[j] > hh) hh = highs[j];
                if (lows[j] < ll) ll = lows[j];
            }
            return hh === ll ? -50 : ((hh - closes[idx]) / (hh - ll)) * -100;
        };
        const wr0 = calcWrAt(last);
        const wr1 = calcWrAt(prev);
        let wrSig = 'neutral';
        if (wr0 != null && wr1 != null) {
            if (wr0 < -80 && wr0 > wr1) wrSig = 'buy';
            else if (wr0 > -20 && wr0 < wr1) wrSig = 'sell';
        }
        oscillators.push({ name: 'Williams %R (14)', value: fmtNum(wr0), sig: wrSig });

        // 10. Bull Bear Power (13)
        const ema13 = calcEmaSeries(closes, 13);
        let bbpVal = null;
        let bbpSig = 'neutral';
        if (ema13[last] != null && ema13[prev] != null) {
            const bull0 = highs[last] - ema13[last];
            const bear0 = lows[last] - ema13[last];
            const bull1 = highs[prev] - ema13[prev];
            const bear1 = lows[prev] - ema13[prev];
            bbpVal = bull0 + bear0;
            if (ema13[last] > ema13[prev] && bear0 < 0 && bear0 > bear1) bbpSig = 'buy';
            else if (ema13[last] < ema13[prev] && bull0 > 0 && bull0 < bull1) bbpSig = 'sell';
        }
        oscillators.push({ name: 'Bull Bear Power (13)', value: fmtNum(bbpVal), sig: bbpSig });

        // 11. Ultimate Oscillator (7, 14, 28)
        let uoVal = null;
        let uoSig = 'neutral';
        if (n >= 29) {
            const bp = new Array(n).fill(0);
            const trU = new Array(n).fill(0);
            for (let i = 1; i < n; i++) {
                const minLow = Math.min(lows[i], closes[i - 1]);
                const maxHigh = Math.max(highs[i], closes[i - 1]);
                bp[i] = closes[i] - minLow;
                trU[i] = maxHigh - minLow;
            }
            const avgRatio = (len) => {
                let sBp = 0, sTr = 0;
                for (let i = last - len + 1; i <= last; i++) { sBp += bp[i]; sTr += trU[i]; }
                return sTr > 0 ? sBp / sTr : 0;
            };
            uoVal = 100 * (4 * avgRatio(7) + 2 * avgRatio(14) + avgRatio(28)) / 7;
            if (uoVal > 70) uoSig = 'buy';
            else if (uoVal < 30) uoSig = 'sell';
        }
        oscillators.push({ name: 'Ultimate Oscillator (7,14,28)', value: fmtNum(uoVal), sig: uoSig });

        // Moving Averages (15): EMA & SMA 10, 20, 30, 50, 100, 200
        [10, 20, 30, 50, 100, 200].forEach(p => {
            const emaArr = calcEmaSeries(closes, p);
            const ev = emaArr[last];
            const eSig = ev == null ? 'neutral' : (ev < closeNow ? 'buy' : (ev > closeNow ? 'sell' : 'neutral'));
            movingAverages.push({ name: `EMA (${p})`, value: fmtNum(ev, true), sig: eSig });

            const sv = calcSmaAt(closes, p, last);
            const sSig = sv == null ? 'neutral' : (sv < closeNow ? 'buy' : (sv > closeNow ? 'sell' : 'neutral'));
            movingAverages.push({ name: `SMA (${p})`, value: fmtNum(sv, true), sig: sSig });
        });

        // 13. Ichimoku Base Line (26)
        let ichiVal = null;
        if (n >= 26) {
            let hh = -Infinity, ll = Infinity;
            for (let i = last - 25; i <= last; i++) {
                if (highs[i] > hh) hh = highs[i];
                if (lows[i] < ll) ll = lows[i];
            }
            ichiVal = (hh + ll) / 2;
        }
        movingAverages.push({
            name: 'Ichimoku Base (26)',
            value: fmtNum(ichiVal, true),
            sig: ichiVal == null ? 'neutral' : (ichiVal < closeNow ? 'buy' : (ichiVal > closeNow ? 'sell' : 'neutral')),
        });

        // 14. VWMA (20)
        let vwmaVal = null;
        if (n >= 20) {
            let pv = 0, vs = 0;
            for (let i = last - 19; i <= last; i++) { pv += closes[i] * vols[i]; vs += vols[i]; }
            if (vs > 0) vwmaVal = pv / vs;
        }
        movingAverages.push({
            name: 'VWMA (20)',
            value: fmtNum(vwmaVal, true),
            sig: vwmaVal == null ? 'neutral' : (vwmaVal < closeNow ? 'buy' : (vwmaVal > closeNow ? 'sell' : 'neutral')),
        });

        // 15. Hull MA (9)
        let hmaVal = null;
        if (n >= 14) {
            const wHalf = calcWmaSeries(closes, 4);
            const wFull = calcWmaSeries(closes, 9);
            const diffArr = [];
            for (let i = 0; i < n; i++) {
                if (wHalf[i] != null && wFull[i] != null) diffArr.push(2 * wHalf[i] - wFull[i]);
            }
            const hArr = calcWmaSeries(diffArr, 3);
            hmaVal = hArr[hArr.length - 1];
        }
        movingAverages.push({
            name: 'Hull MA (9)',
            value: fmtNum(hmaVal, true),
            sig: hmaVal == null ? 'neutral' : (hmaVal < closeNow ? 'buy' : (hmaVal > closeNow ? 'sell' : 'neutral')),
        });

        const oscSummary = summarizeVotes(oscillators);
        const maSummary = summarizeVotes(movingAverages);
        const allSummary = summarizeVotes(oscillators.concat(movingAverages));

        return {
            ready: true,
            barCount: n,
            closeNow,
            oscillators,
            movingAverages,
            oscSummary,
            maSummary,
            allSummary,
        };
    }

    function buildSpeedometerSvg(title, summary, isHero) {
        const w = isHero ? 220 : 176;
        const h = isHero ? 124 : 104;
        const cx = w / 2;
        const cy = h - 18;
        const r = isHero ? 82 : 64;
        const angleDeg = Math.max(-78, Math.min(78, summary.score * 78));
        const globalFlip = isGlobalColorFlip();
        const sellStrong = globalFlip ? '#dc2626' : '#1d4ed8';
        const sellSoft = globalFlip ? '#f87171' : '#60a5fa';
        const neutCol = '#64748b';
        const buySoft = globalFlip ? '#34d399' : '#fb7185';
        const buyStrong = globalFlip ? '#059669' : '#e11d48';

        const arcPath = (degStart, degEnd) => {
            const rad = (d) => ((d - 90) * Math.PI) / 180;
            const x1 = cx + r * Math.cos(rad(degStart));
            const y1 = cy + r * Math.sin(rad(degStart));
            const x2 = cx + r * Math.cos(rad(degEnd));
            const y2 = cy + r * Math.sin(rad(degEnd));
            return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
        };

        const ratingCls = `is-${summary.ratingKey}`;
        return `
            <div class="tvp-gauge-card${isHero ? ' is-hero' : ''}">
                <div class="tvp-gauge-title">${escapeHtml(title)}</div>
                <svg class="tvp-gauge-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escapeHtml(title)} ${escapeHtml(summary.ratingLabel)}">
                    <path d="${arcPath(-86, -52)}" fill="none" stroke="${sellStrong}" stroke-width="${isHero ? 10 : 8}" stroke-linecap="butt" opacity="0.92"/>
                    <path d="${arcPath(-50, -18)}" fill="none" stroke="${sellSoft}" stroke-width="${isHero ? 10 : 8}" stroke-linecap="butt" opacity="0.88"/>
                    <path d="${arcPath(-16, 16)}" fill="none" stroke="${neutCol}" stroke-width="${isHero ? 10 : 8}" stroke-linecap="butt" opacity="0.65"/>
                    <path d="${arcPath(18, 50)}" fill="none" stroke="${buySoft}" stroke-width="${isHero ? 10 : 8}" stroke-linecap="butt" opacity="0.88"/>
                    <path d="${arcPath(52, 86)}" fill="none" stroke="${buyStrong}" stroke-width="${isHero ? 10 : 8}" stroke-linecap="butt" opacity="0.92"/>
                    <g transform="rotate(${angleDeg.toFixed(1)} ${cx} ${cy})" class="tvp-needle-group">
                        <line x1="${cx}" y1="${cy}" x2="${cx}" y2="${(cy - r + 14).toFixed(1)}" stroke="currentColor" stroke-width="${isHero ? 3 : 2.5}" stroke-linecap="round"/>
                        <circle cx="${cx}" cy="${cy}" r="${isHero ? 6 : 5}" fill="currentColor"/>
                    </g>
                </svg>
                <div class="tvp-gauge-rating ${ratingCls}">${escapeHtml(summary.ratingLabel)}</div>
                <div class="tvp-gauge-counts">
                    <span class="tvp-cnt-sell">매도 <b>${summary.sell}</b></span>
                    <span class="tvp-cnt-neut">중립 <b>${summary.neutral}</b></span>
                    <span class="tvp-cnt-buy">매수 <b>${summary.buy}</b></span>
                </div>
            </div>
        `;
    }

    function renderGaugeWidgetHtml(candles, meta) {
        const res = computeTechnicals26(candles);
        if (!res.ready) {
            return '<div class="tvp-empty">캔들 데이터가 20봉 이상 로드되면 26개 지표 테크니컬 합의를 계산합니다.</div>';
        }
        const sigLabel = (s) => (s === 'buy' ? '매수' : (s === 'sell' ? '매도' : '중립'));
        const renderTable = (heading, rows) => `
            <div class="tvp-tbl-col">
                <div class="tvp-tbl-hdr">${escapeHtml(heading)} (${rows.length})</div>
                <table class="tvp-ind-table">
                    <thead><tr><th>지표</th><th>값</th><th>신호</th></tr></thead>
                    <tbody>
                        ${rows.map(r => `<tr><td>${escapeHtml(r.name)}</td><td class="tvp-num">${escapeHtml(r.value)}</td><td><span class="tvp-sig is-${r.sig}">${sigLabel(r.sig)}</span></td></tr>`).join('')}
                    </tbody>
                </table>
            </div>
        `;
        const replayBadge = meta && meta.replayMode
            ? '<span class="tvp-replay-tag">⏪ 바 리플레이 시점 기준 (미래 캔들 0% 차단)</span>'
            : '';
        return `
            <div class="tvp-gauge-wrap">
                <div class="tvp-gauge-submeta">
                    <span>${escapeHtml((meta && meta.label) || '현재 차트')} · <b>${escapeHtml((meta && meta.tf) || '1D')}</b> (${res.barCount}봉 인과 산출)</span>
                    ${replayBadge}
                </div>
                <div class="tvp-gauge-grid">
                    ${buildSpeedometerSvg('오실레이터 (11)', res.oscSummary, false)}
                    ${buildSpeedometerSvg('종합 합의 (26)', res.allSummary, true)}
                    ${buildSpeedometerSvg('이동평균선 (15)', res.maSummary, false)}
                </div>
                <div class="tvp-detail-toggle-row">
                    <button type="button" class="tvp-detail-btn" id="tvp-toggle-detail-btn">
                        ${state.gaugeDetailOpen ? '▲ 26개 세부 지표 표 접기' : '▼ 26개 세부 지표 표 보기 (오실레이터 11 + 이평선 15)'}
                    </button>
                </div>
                <div class="tvp-detail-tables" id="tvp-detail-tables" style="display:${state.gaugeDetailOpen ? 'grid' : 'none'};">
                    ${renderTable('오실레이터', res.oscillators)}
                    ${renderTable('이동평균선', res.movingAverages)}
                </div>
                <div class="tvp-disclaimer">※ 표준 기술적 지표 26종의 현재 봉 수리적 집계이며 투자 권유가 아닙니다.</div>
            </div>
        `;
    }

    function openOrRefreshGaugeModal(forceOpen) {
        if (forceOpen) state.gaugeOpen = true;
        if (!state.gaugeOpen) return;

        let ov = document.getElementById('tvp-gauge-modal');
        if (!ov) {
            ov = document.createElement('div');
            ov.id = 'tvp-gauge-modal';
            ov.className = 'tvp-modal-overlay';
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-modal', 'true');
            ov.setAttribute('aria-label', '26지표 테크니컬 속도계 게이지');
            ov.innerHTML = `
                <div class="tvp-modal-card">
                    <div class="tvp-modal-hdr">
                        <div class="tvp-modal-title">🧭 테크니컬 속도계 게이지 <span class="tvp-modal-sub">26개 표준 지표 실시간 인과 표결</span></div>
                        <button type="button" class="tvp-modal-close" id="tvp-gauge-close" aria-label="닫기">✕</button>
                    </div>
                    <div class="tvp-modal-body" id="tvp-gauge-body"></div>
                </div>
            `;
            ov.addEventListener('click', (e) => {
                if (e.target === ov) closeGaugeModal();
            });
            document.body.appendChild(ov);
            const closeBtn = ov.querySelector('#tvp-gauge-close');
            if (closeBtn) closeBtn.addEventListener('click', closeGaugeModal);
        }

        const st = getScannerState();
        const candles = getActiveCausalCandles();
        const code = (st && st.selectedStockCode) || '';
        const titleEl = document.querySelector('.cs-stock-title, #cs-active-stock-name');
        const stockName = titleEl ? titleEl.textContent.trim() : code;
        const body = document.getElementById('tvp-gauge-body');
        if (body) {
            body.innerHTML = renderGaugeWidgetHtml(candles, {
                label: stockName || code,
                tf: (st && st.activeTimeframe) || '1D',
                replayMode: !!(st && st.replayMode),
            });
            const detBtn = document.getElementById('tvp-toggle-detail-btn');
            const detBox = document.getElementById('tvp-detail-tables');
            if (detBtn && detBox) {
                detBtn.addEventListener('click', () => {
                    state.gaugeDetailOpen = !state.gaugeDetailOpen;
                    detBox.style.display = state.gaugeDetailOpen ? 'grid' : 'none';
                    detBtn.textContent = state.gaugeDetailOpen
                        ? '▲ 26개 세부 지표 표 접기'
                        : '▼ 26개 세부 지표 표 보기 (오실레이터 11 + 이평선 15)';
                });
            }
        }
        syncToolbarButtons();
    }

    function closeGaugeModal() {
        state.gaugeOpen = false;
        const ov = document.getElementById('tvp-gauge-modal');
        if (ov) ov.remove();
        syncToolbarButtons();
    }

    // =========================================================================
    // TV-03: Zero-Lookahead Inline Chart Event Markers (Lockup / FOMC / Earnings / Split)
    // =========================================================================
    async function loadEventsCache() {
        if (state.eventsCache) return state.eventsCache;
        if (state.eventsLoading) return state.eventsLoading;
        state.eventsLoading = (async () => {
            const byCode = {};
            const macro = [];
            const pushCodeEvent = (code, ev) => {
                const k = String(code || '').trim().toUpperCase();
                if (!k) return;
                if (!byCode[k]) byCode[k] = [];
                byCode[k].push(ev);
            };
            try {
                const [mnRes, calRes] = await Promise.all([
                    fetch('data/market_note_cache.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
                    fetch('data/quant_hub_calendar.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
                ]);
                if (mnRes && mnRes.lockup_schedule) {
                    const ls = mnRes.lockup_schedule;
                    (ls.items || []).forEach(it => {
                        if (!it || !it.date || !it.code) return;
                        const pct = it.ratioPct != null ? `${Number(it.ratioPct).toFixed(1)}%` : '';
                        const qty = it.releaseQty ? `${Number(it.releaseQty).toLocaleString()}주` : '';
                        pushCodeEvent(it.code, {
                            date: String(it.date).slice(0, 10),
                            kind: 'lockup',
                            badge: '🔒',
                            title: `의무보유 해제 (${it.period || '확정'})`,
                            detail: [pct ? `비중 ${pct}` : '', qty, it.reason || ''].filter(Boolean).join(' · '),
                        });
                    });
                    (ls.upcomingEstimated || []).forEach(it => {
                        if (!it || !it.date || !it.code) return;
                        pushCodeEvent(it.code, {
                            date: String(it.date).slice(0, 10),
                            kind: 'lockup',
                            badge: '🔒',
                            title: `보호예수 추정 (${it.milestone || ''})`,
                            detail: it.note || '신규상장 표준 도래 주기(추정)',
                        });
                    });
                }
                if (calRes && calRes.calendar) {
                    const c = calRes.calendar;
                    (c.us_earnings || []).forEach(it => {
                        if (!it || !it.date || !it.symbol) return;
                        const est = it.epsEst != null ? `예상 EPS ${Number(it.epsEst).toFixed(2)}` : '';
                        const act = it.epsAct != null ? `실제 ${Number(it.epsAct).toFixed(2)}` : '발표 예정';
                        pushCodeEvent(it.symbol, {
                            date: String(it.date).slice(0, 10),
                            kind: 'earnings',
                            badge: 'E',
                            title: `실적 발표 (${it.when === 'pre' ? '장전' : (it.when === 'post' ? '장후' : '예정')})`,
                            detail: [est, act].filter(Boolean).join(' · '),
                        });
                    });
                    (c.us_splits || []).forEach(it => {
                        if (!it || !it.date || !it.symbol) return;
                        pushCodeEvent(it.symbol, {
                            date: String(it.date).slice(0, 10),
                            kind: 'split',
                            badge: 'S',
                            title: `주식 분할 (${it.numerator}:${it.denominator})`,
                            detail: `${it.name || it.symbol} 액면분할/병합`,
                        });
                    });
                    const highMacroRe = /(FOMC|Fed Interest Rate|Federal Funds|CPI\b|Core CPI|PCE Price|Nonfarm Payroll|Non-Farm|GDP\b|Unemployment Rate)/i;
                    const noisySubMacroRe = /(\bn\.s\.a\b|\bs\.a\b|Cleveland\s+CPI|Index\b|Median\s+CPI|Trimmed\s+Mean|Atlanta\s+Fed|GDPNow)/i;
                    const seenMacroDate = new Set();
                    (c.us_economic || []).forEach(it => {
                        if (!it || !it.t || !it.event) return;
                        const evName = String(it.event);
                        if (!highMacroRe.test(evName) || noisySubMacroRe.test(evName)) return;
                        const d = String(it.t).slice(0, 10);
                        const dedupeKey = `${d}|${evName.slice(0, 18)}`;
                        if (seenMacroDate.has(dedupeKey)) return;
                        seenMacroDate.add(dedupeKey);
                        const actStr = it.actual != null ? `실제 ${it.actual}` : '발표 예정';
                        const estStr = it.estimate != null ? `예상 ${it.estimate}` : '';
                        macro.push({
                            date: d,
                            kind: 'macro',
                            badge: '🏛️',
                            title: evName,
                            detail: [estStr, actStr].filter(Boolean).join(' · '),
                        });
                    });
                }
            } catch (e) {}
            state.eventsCache = { byCode, macro };
            return state.eventsCache;
        })();
        return state.eventsLoading;
    }

    function candleTimeToYmd(t) {
        if (typeof t === 'string') return t.slice(0, 10);
        if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = t > 1e12 ? t : t * 1000;
            const d = new Date(ms + 9 * 3600 * 1000);
            return d.toISOString().slice(0, 10);
        }
        if (t && typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return '';
    }

    function hideEventTooltip(force) {
        if (!force && state.pinnedEventAnchor) return;
        state.pinnedEventAnchor = null;
        const tip = document.getElementById('tvp-event-tooltip');
        if (tip) {
            tip.style.display = 'none';
            tip.classList.remove('is-pinned');
        }
        document.querySelectorAll('#tvp-event-strip .tvp-ev-dot.is-active').forEach(el => el.classList.remove('is-active'));
    }

    function showEventTooltip(anchorEl, cluster, pin) {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        if (pin) {
            if (state.pinnedEventAnchor === anchorEl) {
                hideEventTooltip(true);
                return;
            }
            state.pinnedEventAnchor = anchorEl;
            document.querySelectorAll('#tvp-event-strip .tvp-ev-dot.is-active').forEach(el => el.classList.remove('is-active'));
            anchorEl.classList.add('is-active');
        } else if (state.pinnedEventAnchor && state.pinnedEventAnchor !== anchorEl) {
            return;
        }
        let tip = document.getElementById('tvp-event-tooltip');
        if (!tip) {
            tip = document.createElement('div');
            tip.id = 'tvp-event-tooltip';
            tip.className = 'tvp-event-tooltip';
            host.appendChild(tip);
        }
        const isPinned = Boolean(state.pinnedEventAnchor);
        tip.classList.toggle('is-pinned', isPinned);
        const uniqDates = Array.from(new Set(cluster.events.map(e => e.date).filter(Boolean))).sort();
        const dtLabel = uniqDates.length > 1
            ? `${uniqDates[0]} ~ ${uniqDates[uniqDates.length - 1].slice(5)}`
            : (uniqDates[0] || '');
        const hdrBar = `
            <div class="tvp-ev-tip-top">
                <span class="tvp-ev-tip-top-title">📅 ${escapeHtml(dtLabel)} 주요 이벤트 (${cluster.events.length}건)</span>
                ${isPinned
                    ? '<button type="button" class="tvp-ev-tip-close" id="tvp-ev-tip-close" aria-label="닫기">✕</button>'
                    : '<span class="tvp-ev-tip-hint">클릭해 고정</span>'}
            </div>
        `;
        const rowsHtml = cluster.events.map(ev => `
            <div class="tvp-ev-tip-row">
                <div class="tvp-ev-tip-hdr"><span class="tvp-ev-tip-ico">${escapeHtml(ev.badge)}</span><b>${escapeHtml(ev.title)}</b> <span class="tvp-ev-tip-dt">${escapeHtml(ev.date)}</span></div>
                ${ev.detail ? `<div class="tvp-ev-tip-desc">${escapeHtml(ev.detail)}</div>` : ''}
            </div>
        `).join('');
        tip.innerHTML = `${hdrBar}<div class="tvp-ev-tip-list">${rowsHtml}</div>`;
        const closeBtn = tip.querySelector('#tvp-ev-tip-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                hideEventTooltip(true);
            });
        }
        tip.style.display = 'block';
        const hostRect = host.getBoundingClientRect();
        const aRect = anchorEl.getBoundingClientRect();
        const maxLeft = Math.max(10, hostRect.width - tip.offsetWidth - 62);
        const desiredLeft = aRect.left - hostRect.left - tip.offsetWidth / 2 + aRect.width / 2;
        const left = Math.max(10, Math.min(maxLeft, desiredLeft));
        tip.style.left = `${Math.round(left)}px`;
    }

    async function renderEventMarkers() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        let strip = document.getElementById('tvp-event-strip');
        if (!state.eventsEnabled) {
            if (strip) strip.innerHTML = '';
            hideEventTooltip();
            return;
        }
        const st = getScannerState();
        if (!st || !st.chartInstance) return;
        const candles = getActiveCausalCandles();
        if (!candles.length) {
            if (strip) strip.innerHTML = '';
            return;
        }

        const cache = await loadEventsCache();
        if (!state.eventsEnabled) return;

        // Build YMD -> candle.time map for visible/causal candles ONLY (zero lookahead!)
        const ymdToTime = new Map();
        let minYmd = '9999-99-99';
        let maxYmd = '0000-00-00';
        for (let i = 0; i < candles.length; i++) {
            const ymd = candleTimeToYmd(candles[i].time);
            if (!ymd) continue;
            ymdToTime.set(ymd, candles[i].time);
            if (ymd < minYmd) minYmd = ymd;
            if (ymd > maxYmd) maxYmd = ymd;
        }

        const code = String(st.selectedStockCode || '').trim().toUpperCase();
        const stockEvents = (cache.byCode[code] || []).concat(cache.macro || []);
        const ts = st.chartInstance.timeScale();
        const hostW = host.clientWidth || 0;
        const positioned = [];

        for (let i = 0; i < stockEvents.length; i++) {
            const ev = stockEvents[i];
            // Strictly enforce causal window [minYmd, maxYmd] — 0% Bar Replay lookahead!
            if (ev.date < minYmd || ev.date > maxYmd) continue;
            const barTime = ymdToTime.get(ev.date);
            if (barTime == null) continue;
            let x = null;
            try { x = ts.timeToCoordinate(barTime); } catch (e) { x = null; }
            if (x == null || !Number.isFinite(x) || x < 14 || x > hostW - 58) continue;
            positioned.push({ x, ev });
        }

        positioned.sort((a, b) => a.x - b.x);
        const clusters = [];
        positioned.forEach(p => {
            const lastC = clusters[clusters.length - 1];
            if (lastC && Math.abs(p.x - lastC.x) < 40) {
                lastC.events.push(p.ev);
            } else {
                clusters.push({ x: p.x, events: [p.ev] });
            }
        });

        if (!strip) {
            strip = document.createElement('div');
            strip.id = 'tvp-event-strip';
            strip.className = 'tvp-event-strip';
            host.appendChild(strip);
        }
        strip.innerHTML = '';
        hideEventTooltip(true);

        clusters.forEach(cl => {
            const primary = cl.events.find(e => e.kind !== 'macro') || cl.events[0];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `tvp-ev-dot is-${primary.kind}`;
            btn.style.left = `${Math.round(cl.x)}px`;
            btn.setAttribute('aria-label', `${primary.title} ${primary.date}`);
            btn.textContent = cl.events.length > 1 ? `${primary.badge}${cl.events.length}` : primary.badge;
            btn.addEventListener('mouseenter', () => showEventTooltip(btn, cl, false));
            btn.addEventListener('focus', () => showEventTooltip(btn, cl, false));
            btn.addEventListener('mouseleave', () => hideEventTooltip(false));
            btn.addEventListener('blur', () => hideEventTooltip(false));
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                showEventTooltip(btn, cl, true);
            });
            strip.appendChild(btn);
        });
    }

    function scheduleEventRender() {
        if (state.evRenderTimer) clearTimeout(state.evRenderTimer);
        state.evRenderTimer = setTimeout(() => {
            renderEventMarkers();
        }, 60);
    }

    function bindChartTimeScale() {
        const st = getScannerState();
        if (!st || !st.chartInstance) return;
        if (state.boundChartRef === st.chartInstance) return;
        state.boundChartRef = st.chartInstance;
        try {
            st.chartInstance.timeScale().subscribeVisibleLogicalRangeChange(() => {
                if (state.eventsEnabled) scheduleEventRender();
                scheduleAlertHandlesRender();
            });
        } catch (e) {}
    }

    // =========================================================================
    // TV-07: Power Shortcuts (Shift+Drag Measure, Ctrl Temp Magnet, Favorite Drawing Bar)
    // =========================================================================
    function saveFavTools() {
        try { localStorage.setItem(FAV_DRAW_LS_KEY, JSON.stringify(state.favTools)); } catch (e) {}
    }

    function syncFavBarActiveTool() {
        const bar = document.getElementById('tvp-fav-draw-bar');
        if (!bar) return;
        const activeOrigin = document.querySelector('.cs-drawing-toolbar .cs-draw-btn.active[data-tool]');
        const activeId = activeOrigin ? activeOrigin.getAttribute('data-tool') : 'cursor';
        bar.querySelectorAll('.tvp-fav-tool-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-fav-tool') === activeId);
        });
    }

    function renderFavDrawingBar() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        let bar = document.getElementById('tvp-fav-draw-bar');
        if (!state.favBarOpen) {
            if (bar) bar.style.display = 'none';
            return;
        }
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'tvp-fav-draw-bar';
            bar.className = 'tvp-fav-draw-bar';
            bar.setAttribute('role', 'toolbar');
            bar.setAttribute('aria-label', '즐겨찾기 작도 도구');
            host.appendChild(bar);
            // Restore saved drag position
            try {
                const pos = JSON.parse(localStorage.getItem(FAV_DRAW_POS_KEY) || 'null');
                if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
                    bar.style.left = `${Math.max(8, pos.left)}px`;
                    bar.style.top = `${Math.max(8, pos.top)}px`;
                    bar.style.transform = 'none';
                }
            } catch (e) {}
        }
        bar.style.display = 'flex';
        const itemsHtml = state.favTools.map(tid => {
            const meta = DRAW_TOOL_CATALOG.find(d => d.id === tid);
            if (!meta) return '';
            return `<button type="button" class="tvp-fav-tool-btn" data-fav-tool="${meta.id}" title="${escapeHtml(meta.label)}"><i class="ph ${meta.icon}" aria-hidden="true"></i></button>`;
        }).join('');

        bar.innerHTML = `
            <span class="tvp-fav-grip" id="tvp-fav-grip" title="드래그하여 위치 이동">⋮⋮</span>
            ${itemsHtml}
            <button type="button" class="tvp-fav-cfg-btn" id="tvp-fav-cfg-btn" title="즐겨찾기 작도 도구 편집">★</button>
            <button type="button" class="tvp-fav-close-btn" id="tvp-fav-close-btn" title="즐겨찾기 바 닫기" aria-label="닫기">✕</button>
            <div class="tvp-fav-picker" id="tvp-fav-picker" style="display:none;">
                <div class="tvp-fav-picker-title">즐겨찾기 작도 도구 선택</div>
                ${DRAW_TOOL_CATALOG.map(d => {
                    const on = state.favTools.includes(d.id);
                    return `<label class="tvp-fav-pick-row"><input type="checkbox" data-pick-tool="${d.id}"${on ? ' checked' : ''}> <i class="ph ${d.icon}"></i> <span>${escapeHtml(d.label)}</span></label>`;
                }).join('')}
            </div>
        `;

        bar.querySelectorAll('.tvp-fav-tool-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tid = btn.getAttribute('data-fav-tool');
                const orig = document.querySelector(`.cs-drawing-toolbar .cs-draw-btn[data-tool="${tid}"]`);
                if (orig) orig.click();
                setTimeout(syncFavBarActiveTool, 30);
            });
        });

        const cfgBtn = bar.querySelector('#tvp-fav-cfg-btn');
        const picker = bar.querySelector('#tvp-fav-picker');
        if (cfgBtn && picker) {
            cfgBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                picker.style.display = picker.style.display === 'none' ? 'flex' : 'none';
            });
            picker.querySelectorAll('input[data-pick-tool]').forEach(chk => {
                chk.addEventListener('change', () => {
                    const tid = chk.getAttribute('data-pick-tool');
                    if (chk.checked && !state.favTools.includes(tid)) state.favTools.push(tid);
                    else if (!chk.checked && state.favTools.length > 1) state.favTools = state.favTools.filter(x => x !== tid);
                    saveFavTools();
                    renderFavDrawingBar();
                });
            });
        }

        const closeBtn = bar.querySelector('#tvp-fav-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                state.favBarOpen = false;
                try { localStorage.setItem(FAV_DRAW_OPEN_KEY, '0'); } catch (e) {}
                renderFavDrawingBar();
                syncToolbarButtons();
            });
        }

        // Pointer drag on grip
        const grip = bar.querySelector('#tvp-fav-grip');
        if (grip) {
            grip.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                const hostRect = host.getBoundingClientRect();
                const barRect = bar.getBoundingClientRect();
                const offX = e.clientX - barRect.left;
                const offY = e.clientY - barRect.top;
                const onMove = (ev) => {
                    const nl = Math.max(8, Math.min(hostRect.width - bar.offsetWidth - 8, ev.clientX - hostRect.left - offX));
                    const nt = Math.max(8, Math.min(hostRect.height - bar.offsetHeight - 8, ev.clientY - hostRect.top - offY));
                    bar.style.left = `${Math.round(nl)}px`;
                    bar.style.top = `${Math.round(nt)}px`;
                    bar.style.transform = 'none';
                };
                const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    try {
                        localStorage.setItem(FAV_DRAW_POS_KEY, JSON.stringify({
                            left: parseInt(bar.style.left, 10) || 16,
                            top: parseInt(bar.style.top, 10) || 12,
                        }));
                    } catch (err) {}
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
            });
        }
        syncFavBarActiveTool();
    }

    function bindPowerShortcuts() {
        if (window._tvpPowerShortcutsBound) return;
        window._tvpPowerShortcutsBound = true;

        function isScannerVisible() {
            const sc = document.getElementById('chart-scanner-container');
            return !!(sc && sc.style.display !== 'none' && sc.offsetParent !== null);
        }

        function isTypingTarget(el) {
            if (!el) return false;
            const tag = (el.tagName || '').toUpperCase();
            return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
        }

        // Ctrl-hold temporary Magnet snap while drawing
        document.addEventListener('mousedown', (e) => {
            if (!state.pinnedEventAnchor) return;
            if (e.target && e.target.closest && e.target.closest('#tvp-event-tooltip, #tvp-event-strip')) return;
            hideEventTooltip(true);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (state.gaugeOpen) {
                    closeGaugeModal();
                    return;
                }
                if (state.pinnedEventAnchor) {
                    hideEventTooltip(true);
                    return;
                }
            }
            if (e.key !== 'Control' || e.repeat || e.altKey || e.metaKey || e.shiftKey) return;
            if (!isScannerVisible() || isTypingTarget(document.activeElement)) return;
            const st = getScannerState();
            if (!st || st.activeTool === 'cursor') return;
            if (state.ctrlTempMagnetActive) return;
            const magBtn = document.getElementById('btn-draw-magnet');
            if (!magBtn) return;
            state.ctrlTempMagnetActive = true;
            magBtn.click();
            showPowerToast(st.isMagnet ? '🧲 임시 자석 스냅 ON (Ctrl)' : '🧲 임시 자석 스냅 OFF (Ctrl)');
        });

        const releaseTempMagnet = () => {
            if (!state.ctrlTempMagnetActive) return;
            state.ctrlTempMagnetActive = false;
            const magBtn = document.getElementById('btn-draw-magnet');
            if (magBtn) magBtn.click();
        };
        document.addEventListener('keyup', (e) => {
            if (e.key === 'Control') releaseTempMagnet();
        });
        window.addEventListener('blur', releaseTempMagnet);

        // Shift + Click/Drag quick ruler measurement on chart canvas
        document.addEventListener('mousedown', (e) => {
            if (!e.shiftKey || e.button !== 0 || e.ctrlKey || e.altKey || e.metaKey) return;
            if (!isScannerVisible() || isTypingTarget(e.target)) return;
            const canvasBox = document.getElementById('cs-chart-canvas-box');
            if (!canvasBox || !canvasBox.contains(e.target)) return;
            if (e.target.closest('#tvp-fav-draw-bar, #tvp-event-strip, #cs-draw-sel-bar')) return;
            const st = getScannerState();
            if (!st || st.replayPickStartMode || st.activeTool === 'ruler') return;
            const rulerBtn = document.querySelector('.cs-drawing-toolbar .cs-draw-btn[data-tool="ruler"]');
            if (!rulerBtn) return;
            state.shiftPrevTool = st.activeTool || 'cursor';
            state.shiftTempRulerActive = true;
            rulerBtn.click();
            showPowerToast('📏 Shift 즉시 측정 활성화 — 두 지점을 클릭하세요');
        }, true);

        document.addEventListener('mouseup', () => {
            if (!state.shiftTempRulerActive) return;
            setTimeout(() => {
                const st = getScannerState();
                if (st && !st.isDrawingNow && state.shiftTempRulerActive) {
                    const prevBtn = document.querySelector(`.cs-drawing-toolbar .cs-draw-btn[data-tool="${state.shiftPrevTool}"]`);
                    state.shiftTempRulerActive = false;
                    if (prevBtn && st.activeTool === 'ruler') prevBtn.click();
                }
            }, 90);
        });
    }

    // =========================================================================
    // Toolbar Mounting & Synchronization
    // =========================================================================
    function syncToolbarButtons() {
        const gBtn = document.getElementById('tvp-btn-gauge');
        if (gBtn) gBtn.classList.toggle('active', state.gaugeOpen);
        const eBtn = document.getElementById('tvp-btn-events');
        if (eBtn) eBtn.classList.toggle('active', state.eventsEnabled);
        const fBtn = document.getElementById('tvp-btn-fav-draw');
        if (fBtn) fBtn.classList.toggle('active', state.favBarOpen);
    }

    function mountControls() {
        // 1. Mount Gauge + Event Markers buttons neatly inside #cwp-inline-ctrl (does NOT widen QHD top header!)
        const inlineCtrl = document.getElementById('cwp-inline-ctrl');
        if (inlineCtrl && !document.getElementById('tvp-btn-gauge')) {
            const gBtn = document.createElement('button');
            gBtn.type = 'button';
            gBtn.id = 'tvp-btn-gauge';
            gBtn.className = 'cwp-mini-pill-btn';
            gBtn.title = '트레이딩뷰식 26지표 테크니컬 속도계 게이지 (오실레이터 11 + 이동평균 15)';
            gBtn.textContent = '🧭 기술적 합의';
            gBtn.addEventListener('click', () => {
                if (state.gaugeOpen) closeGaugeModal();
                else openOrRefreshGaugeModal(true);
            });

            const eBtn = document.createElement('button');
            eBtn.type = 'button';
            eBtn.id = 'tvp-btn-events';
            eBtn.className = `cwp-mini-pill-btn${state.eventsEnabled ? ' active' : ''}`;
            eBtn.title = '차트 하단 이벤트 마커 표시/숨김 (의무보유 해제 🔒 · FOMC/CPI 🏛️ · 미국 실적 E · 분할 S)';
            eBtn.textContent = '📅 이벤트';
            eBtn.addEventListener('click', () => {
                state.eventsEnabled = !state.eventsEnabled;
                try { localStorage.setItem(EVENTS_TOGGLE_KEY, state.eventsEnabled ? '1' : '0'); } catch (err) {}
                syncToolbarButtons();
                renderEventMarkers();
            });

            inlineCtrl.appendChild(gBtn);
            inlineCtrl.appendChild(eBtn);
        }

        // 2. Mount Favorite Drawing Bar toggle (★) inside .cs-drawing-toolbar
        const drawTb = document.querySelector('.cs-drawing-toolbar');
        if (drawTb && !document.getElementById('tvp-btn-fav-draw')) {
            const fBtn = document.createElement('button');
            fBtn.type = 'button';
            fBtn.id = 'tvp-btn-fav-draw';
            fBtn.className = `cs-draw-btn${state.favBarOpen ? ' active' : ''}`;
            fBtn.setAttribute('data-tip', '즐겨찾기 작도 플로팅 바');
            fBtn.setAttribute('aria-label', '즐겨찾기 작도 플로팅 바');
            fBtn.innerHTML = '<i class="ph-fill ph-star" style="color:#f59e0b;"></i>';
            fBtn.addEventListener('click', () => {
                state.favBarOpen = !state.favBarOpen;
                try { localStorage.setItem(FAV_DRAW_OPEN_KEY, state.favBarOpen ? '1' : '0'); } catch (err) {}
                renderFavDrawingBar();
                syncToolbarButtons();
            });
            drawTb.appendChild(fBtn);
            drawTb.addEventListener('click', () => setTimeout(syncFavBarActiveTool, 30));
        }

        // 3. [v190 TV-06] Mount Y-axis '+' one-click alert button & active alert drag handles
        bindYAxisAlertControls();
        renderAlertDragHandles();

        bindChartTimeScale();
        renderFavDrawingBar();
        syncToolbarButtons();
    }

    // =========================================================================
    // [v190] TV-06: Chart Y-Axis '+' One-Click Price Alert & Interactive Drag
    // =========================================================================
    function roundAlertPrice(rawPx, code) {
        const p = Number(rawPx);
        if (!Number.isFinite(p) || p <= 0) return 0;
        if (typeof window.dajavataRoundAssetPrice === 'function') {
            return window.dajavataRoundAssetPrice(p, code);
        }
        const upCode = String(code || '').toUpperCase();
        const isUs = typeof window.dajavataIsUsStock === 'function'
            ? window.dajavataIsUsStock(upCode)
            : /^[A-Z][A-Z0-9.-]{0,6}$/.test(upCode);
        if (isUs) return p < 1 ? Number(p.toFixed(4)) : Number(p.toFixed(2));
        if (upCode.startsWith('KRW-') && p < 1000) {
            return p < 10 ? Number(p.toFixed(3)) : Number(p.toFixed(1));
        }
        if (p >= 500000) return Math.round(p / 1000) * 1000;
        if (p >= 200000) return Math.round(p / 500) * 500;
        if (p >= 50000) return Math.round(p / 100) * 100;
        if (p >= 20000) return Math.round(p / 50) * 50;
        if (p >= 5000) return Math.round(p / 10) * 10;
        return Math.round(p);
    }

    function fmtAlertPx(p, code) {
        if (typeof window.dajavataFormatAssetPrice === 'function') {
            return window.dajavataFormatAssetPrice(p, code);
        }
        const upCode = String(code || '').toUpperCase();
        const isUs = typeof window.dajavataIsUsStock === 'function'
            ? window.dajavataIsUsStock(upCode)
            : /^[A-Z][A-Z0-9.-]{0,6}$/.test(upCode);
        if (isUs) return `$${p < 1 ? p.toFixed(4) : p.toFixed(2)}`;
        if (upCode.startsWith('KRW-') && p < 1000) return `${p < 10 ? p.toFixed(3) : p.toFixed(1)}원`;
        return `${Math.round(p).toLocaleString()}원`;
    }

    function getActiveStockMeta(st) {
        if (!st) return null;
        const code = String((st.currentStock && st.currentStock.code) || st.selectedStockCode || '').trim().toUpperCase();
        if (!code) return null;
        const titleEl = document.querySelector('.cs-stock-title, #cs-active-stock-name');
        const name = (st.currentStock && st.currentStock.name) || (titleEl ? titleEl.textContent.trim() : '') || code;
        return { code, name };
    }

    function canUseYAxisAlerts() {
        const st = getScannerState();
        if (!st || !st.chartInstance || !st.candlestickSeries || !getActiveStockMeta(st)) return false;
        if (st.replayMode) return false;
        if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode()) return false;
        return true;
    }

    function getAlertsApi() {
        return (window.ChartScanner && window.ChartScanner._alertsApi) || null;
    }

    function getCurrentLastClose(st) {
        const c = (st && Array.isArray(st.currentCandles) && st.currentCandles.length)
            ? Number(st.currentCandles[st.currentCandles.length - 1].close || 0)
            : 0;
        return c > 0 ? c : Number((st && st.currentStock && st.currentStock.price) || 0);
    }

    function bindYAxisAlertControls() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host || host.dataset.tvpYaxisBound === '1') return;
        host.dataset.tvpYaxisBound = '1';

        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.id = 'tvp-yaxis-plus-btn';
        plusBtn.className = 'tvp-yaxis-plus-btn';
        plusBtn.style.display = 'none';
        plusBtn.title = '클릭 시 이 가격에 로컬 알림 즉시 등록';
        plusBtn.setAttribute('aria-label', '현재 Y축 가격에 알림 즉시 등록');
        host.appendChild(plusBtn);

        let hoverPrice = 0;

        plusBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!canUseYAxisAlerts() || !(hoverPrice > 0)) return;
            const st = getScannerState();
            const api = getAlertsApi();
            const meta = getActiveStockMeta(st);
            if (!st || !api || !meta) return;
            const code = meta.code;
            const name = meta.name;
            const curPx = getCurrentLastClose(st);
            const dir = curPx > 0 && hoverPrice < curPx ? 'below' : 'above';
            api.add({ code, name, price: hoverPrice, dir, note: 'Y축 원클릭' });
            plusBtn.style.display = 'none';
            renderAlertDragHandles();
        });

        host.addEventListener('mousemove', (e) => {
            if (state._draggingAlertId || !canUseYAxisAlerts()) {
                plusBtn.style.display = 'none';
                return;
            }
            if (e.target && e.target.closest && e.target.closest('.tvp-al-handle')) {
                plusBtn.style.display = 'none';
                return;
            }
            const rect = host.getBoundingClientRect();
            const rx = e.clientX - rect.left;
            const ry = e.clientY - rect.top;
            const nearHandle = Array.from(host.querySelectorAll('#tvp-alert-handles .tvp-al-handle')).some(h => {
                const topPx = parseFloat(h.style.top || '0');
                return Number.isFinite(topPx) && Math.abs(topPx - ry) < 18;
            });
            if (nearHandle) {
                plusBtn.style.display = 'none';
                return;
            }
            const inPriceGutter = rx >= rect.width - 110 && rx <= rect.width && ry >= 14 && ry <= rect.height - 32;
            const onBtn = e.target && e.target.closest && e.target.closest('#tvp-yaxis-plus-btn');
            if (!inPriceGutter && !onBtn) {
                plusBtn.style.display = 'none';
                return;
            }
            if (onBtn) return;
            const st = getScannerState();
            const meta = getActiveStockMeta(st);
            if (!meta) return;
            let rawPx = null;
            try { rawPx = st.candlestickSeries.coordinateToPrice(ry); } catch (err) { rawPx = null; }
            const code = meta.code;
            const rounded = roundAlertPrice(rawPx, code);
            if (!(rounded > 0)) {
                plusBtn.style.display = 'none';
                return;
            }
            hoverPrice = rounded;
            plusBtn.textContent = `+ ${fmtAlertPx(rounded, code)}`;
            plusBtn.style.top = `${Math.round(ry)}px`;
            plusBtn.style.display = 'inline-flex';
        });

        host.addEventListener('mouseleave', () => {
            plusBtn.style.display = 'none';
        });
    }

    function renderAlertDragHandles() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        let wrap = document.getElementById('tvp-alert-handles');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'tvp-alert-handles';
            wrap.className = 'tvp-alert-handles';
            host.appendChild(wrap);
        }
        if (!canUseYAxisAlerts()) {
            wrap.innerHTML = '';
            return;
        }
        const st = getScannerState();
        const api = getAlertsApi();
        const meta = getActiveStockMeta(st);
        if (!st || !api || !meta) {
            wrap.innerHTML = '';
            return;
        }
        const code = meta.code;
        const activeAlerts = api.load().filter(a => a && !a.triggered && String(a.code || '').toUpperCase() === code && Number(a.price) > 0);
        wrap.innerHTML = '';
        if (!activeAlerts.length) return;

        const hostH = host.clientHeight || 400;
        const curPx = getCurrentLastClose(st);

        activeAlerts.slice(0, 8).forEach(al => {
            let ay = null;
            try { ay = st.candlestickSeries.priceToCoordinate(Number(al.price)); } catch (e) { ay = null; }
            if (ay == null || !Number.isFinite(ay) || ay < 12 || ay > hostH - 36) return;

            const chip = document.createElement('div');
            chip.className = 'tvp-al-handle';
            chip.style.top = `${Math.round(ay)}px`;
            chip.setAttribute('data-al-id', al.id);
            chip.title = '상하 드래그로 알림 가격 조절 · ✕ 삭제';

            const dragSpan = document.createElement('span');
            dragSpan.className = 'tvp-al-drag-lbl';
            dragSpan.textContent = `↕ ${fmtAlertPx(al.price, code)}`;

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'tvp-al-del-btn';
            delBtn.setAttribute('aria-label', '알림 삭제');
            delBtn.textContent = '✕';
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                api.removeById(al.id);
                showPowerToast(`🔕 알림 삭제: ${fmtAlertPx(al.price, code)}`);
            });

            chip.appendChild(dragSpan);
            chip.appendChild(delBtn);

            chip.addEventListener('mousedown', (e) => {
                if (e.target === delBtn) return;
                e.preventDefault();
                e.stopPropagation();
                state._draggingAlertId = al.id;
                chip.classList.add('is-dragging');
                let guide = document.getElementById('tvp-alert-drag-guide');
                if (!guide) {
                    guide = document.createElement('div');
                    guide.id = 'tvp-alert-drag-guide';
                    guide.className = 'tvp-alert-drag-guide';
                    host.appendChild(guide);
                }
                guide.style.display = 'block';
                guide.style.top = `${Math.round(ay)}px`;

                let nextPx = Number(al.price);
                const onMove = (ev) => {
                    const rect = host.getBoundingClientRect();
                    const y = Math.max(14, Math.min(rect.height - 36, ev.clientY - rect.top));
                    let p = null;
                    try { p = st.candlestickSeries.coordinateToPrice(y); } catch (err) { p = null; }
                    const r = roundAlertPrice(p, code);
                    if (r > 0) {
                        nextPx = r;
                        const pctTxt = curPx > 0 ? ` (${r >= curPx ? '+' : ''}${(((r - curPx) / curPx) * 100).toFixed(1)}%)` : '';
                        dragSpan.textContent = `↕ ${fmtAlertPx(r, code)}${pctTxt}`;
                    }
                    chip.style.top = `${Math.round(y)}px`;
                    guide.style.top = `${Math.round(y)}px`;
                };
                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    state._draggingAlertId = null;
                    chip.classList.remove('is-dragging');
                    if (guide) guide.style.display = 'none';
                    if (nextPx > 0 && nextPx !== Number(al.price)) {
                        const newDir = curPx > 0 && nextPx < curPx ? 'below' : 'above';
                        api.updatePrice(al.id, nextPx, newDir);
                        showPowerToast(`🔔 알림 가격 이동: ${fmtAlertPx(nextPx, code)} (${newDir === 'above' ? '이상' : '이하'})`);
                    }
                    renderAlertDragHandles();
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });

            wrap.appendChild(chip);
        });
    }

    function scheduleAlertHandlesRender() {
        if (state._alRenderTimer) clearTimeout(state._alRenderTimer);
        state._alRenderTimer = setTimeout(renderAlertDragHandles, 45);
    }

    function init() {
        bindPowerShortcuts();
        mountControls();
        if (state.eventsEnabled) scheduleEventRender();

        window.addEventListener('dajavata:chart-rendered', () => {
            mountControls();
            bindChartTimeScale();
            if (state.eventsEnabled) scheduleEventRender();
            scheduleAlertHandlesRender();
            if (state.gaugeOpen) openOrRefreshGaugeModal(false);
        });
        window.addEventListener('dajavata:alerts-changed', () => {
            scheduleAlertHandlesRender();
        });
        window.addEventListener('dajavata:replay-step', () => {
            if (state.eventsEnabled) scheduleEventRender();
            scheduleAlertHandlesRender();
            if (state.gaugeOpen) openOrRefreshGaugeModal(false);
        });
        window.addEventListener('dajavata:candle-colors-changed', () => {
            if (state.gaugeOpen) openOrRefreshGaugeModal(false);
        });
        window.addEventListener('dajavata:theme-changed', () => {
            if (state.gaugeOpen) openOrRefreshGaugeModal(false);
        });
        window.addEventListener('dajavata:scanner-hidden', () => {
            closeGaugeModal();
            hideEventTooltip();
        });
        window.addEventListener('resize', () => {
            if (state.eventsEnabled) scheduleEventRender();
            scheduleAlertHandlesRender();
        });

        // Retry mount briefly in case ChartWorkspacePro mounts #cwp-inline-ctrl right after us
        let tries = 0;
        const poll = setInterval(() => {
            mountControls();
            tries += 1;
            if ((document.getElementById('tvp-btn-gauge') && document.getElementById('tvp-btn-fav-draw')) || tries >= 25) {
                clearInterval(poll);
            }
        }, 250);
    }

    window.DajavataTvPower = {
        __loaded: true,
        computeTechnicals26,
        renderGaugeWidgetHtml,
        openGauge: () => openOrRefreshGaugeModal(true),
        closeGauge: closeGaugeModal,
        refreshEvents: renderEventMarkers,
        refreshAlertHandles: renderAlertDragHandles,
        toggleFavBar: () => {
            state.favBarOpen = !state.favBarOpen;
            try { localStorage.setItem(FAV_DRAW_OPEN_KEY, state.favBarOpen ? '1' : '0'); } catch (e) {}
            renderFavDrawingBar();
            syncToolbarButtons();
        },
        getState: () => ({
            eventsEnabled: state.eventsEnabled,
            favBarOpen: state.favBarOpen,
            favTools: state.favTools.slice(),
            gaugeOpen: state.gaugeOpen,
        }),
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
