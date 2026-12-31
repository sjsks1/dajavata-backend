/**
 * DAJAVATA Chart TradingView Top-20 Legend Engines (`window.ChartTvLegends`)
 * 100% Client-Side · Zero Paid APIs · 100% Causal (Non-Repainting / Zero-Lookahead)
 *
 * 5 Modular Engines covering the 11 remaining TradingView All-Time Top 20 indicators:
 *   15. Lorentzian Classification (jdehorty) — k-NN Lorentzian Distance ML Classifier + Causal RQ Kernel
 *   16. WaveTrend + VuManChu Cipher B MFI Cloud + QQE MOD (LazyBear · VuManChu · Mihkel00)
 *   17. Divergence for Many Indicators v4 (LonesomeTheBlue) — 10-Oscillator Consensus Divergence Scanner
 *   18. AlphaTrend + Hull Suite + Chandelier Exit + Pivot SuperTrend + UT Bot (Kivanc · InSilico · everget · Lonesome · QuantNomad)
 *   19. Non-Repainting Nadaraya-Watson Kernel Envelope + Trendlines with Breaks (LuxAlgo)
 */
(function () {
    'use strict';

    // =========================================================================
    // Shared Math & Canvas Primitives (Pure Causal · Zero Lookahead)
    // =========================================================================
    function safeRoundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(x, y, w, h, r);
            return;
        }
        const rad = Math.min(r, w / 2, h / 2);
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        ctx.lineTo(x + rad, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
    }

    function fmtPx(v, isOverseas) {
        if (v == null || !Number.isFinite(v)) return '-';
        if (isOverseas) {
            return Math.abs(v) >= 100 ? `$${v.toFixed(2)}` : `$${v.toFixed(Math.abs(v) >= 1 ? 2 : 4)}`;
        }
        const abs = Math.abs(v);
        if (abs > 0 && abs < 1000) {
            const dec = abs < 0.1 ? 5 : (abs < 10 ? 4 : 2);
            return `${v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}원`;
        }
        return `${Math.round(v).toLocaleString('ko-KR')}원`;
    }

    function computeSma(arr, len) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        let sum = 0, cnt = 0;
        for (let i = 0; i < n; i++) {
            const v = arr[i];
            if (v != null && Number.isFinite(v)) { sum += v; cnt++; }
            if (i >= len) {
                const old = arr[i - len];
                if (old != null && Number.isFinite(old)) { sum -= old; cnt--; }
            }
            if (i >= len - 1 && cnt === len) out[i] = sum / len;
        }
        return out;
    }

    function computeEma(arr, len) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        const k = 2 / (len + 1);
        let prev = null;
        for (let i = 0; i < n; i++) {
            const v = arr[i];
            if (v == null || !Number.isFinite(v)) { out[i] = prev; continue; }
            prev = prev == null ? v : (v * k + prev * (1 - k));
            out[i] = prev;
        }
        return out;
    }

    function computeWma(arr, len) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        const wSum = (len * (len + 1)) / 2;
        for (let i = len - 1; i < n; i++) {
            let acc = 0, valid = true;
            for (let j = 0; j < len; j++) {
                const v = arr[i - j];
                if (v == null || !Number.isFinite(v)) { valid = false; break; }
                acc += v * (len - j);
            }
            if (valid) out[i] = acc / wSum;
        }
        return out;
    }

    function computeRma(arr, len) {
        const n = arr.length;
        const out = new Array(n).fill(null);
        let prev = null, seedSum = 0, seedCnt = 0;
        for (let i = 0; i < n; i++) {
            const v = arr[i];
            if (v == null || !Number.isFinite(v)) continue;
            if (prev == null) {
                seedSum += v; seedCnt++;
                if (seedCnt === len) {
                    prev = seedSum / len;
                    out[i] = prev;
                }
            } else {
                prev = (prev * (len - 1) + v) / len;
                out[i] = prev;
            }
        }
        return out;
    }

    function computeAtr(candles, len) {
        const n = candles.length;
        const tr = new Array(n).fill(0);
        for (let i = 0; i < n; i++) {
            const h = Number(candles[i].high) || 0;
            const l = Number(candles[i].low) || 0;
            if (i === 0) tr[i] = Math.max(0, h - l);
            else {
                const pc = Number(candles[i - 1].close) || 0;
                tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            }
        }
        return computeRma(tr, len);
    }

    function computeRsi(closes, len) {
        const n = closes.length;
        const gains = new Array(n).fill(0);
        const losses = new Array(n).fill(0);
        for (let i = 1; i < n; i++) {
            const d = closes[i] - closes[i - 1];
            gains[i] = d > 0 ? d : 0;
            losses[i] = d < 0 ? -d : 0;
        }
        const ag = computeRma(gains, len);
        const al = computeRma(losses, len);
        const out = new Array(n).fill(null);
        for (let i = 0; i < n; i++) {
            if (ag[i] == null || al[i] == null) continue;
            if (al[i] <= 1e-12) out[i] = ag[i] > 0 ? 100 : 50;
            else out[i] = 100 - 100 / (1 + ag[i] / al[i]);
        }
        return out;
    }

    function computeMfi(candles, len) {
        const n = candles.length;
        const pos = new Array(n).fill(0);
        const neg = new Array(n).fill(0);
        let prevTyp = null;
        for (let i = 0; i < n; i++) {
            const c = candles[i];
            const typ = ((Number(c.high) || 0) + (Number(c.low) || 0) + (Number(c.close) || 0)) / 3;
            const vol = Number(c.volume) > 0 ? Number(c.volume) : 0;
            const mf = typ * vol;
            if (prevTyp != null) {
                if (typ > prevTyp) pos[i] = mf;
                else if (typ < prevTyp) neg[i] = mf;
            }
            prevTyp = typ;
        }
        const out = new Array(n).fill(null);
        let sPos = 0, sNeg = 0;
        for (let i = 0; i < n; i++) {
            sPos += pos[i]; sNeg += neg[i];
            if (i >= len) { sPos -= pos[i - len]; sNeg -= neg[i - len]; }
            if (i >= len) {
                if (sPos + sNeg <= 1e-12) out[i] = 50;
                else if (sNeg <= 1e-12) out[i] = 100;
                else out[i] = 100 - 100 / (1 + sPos / sNeg);
            }
        }
        return out;
    }

    function computeCci(candles, len) {
        const n = candles.length;
        const typ = candles.map(c => ((Number(c.high) || 0) + (Number(c.low) || 0) + (Number(c.close) || 0)) / 3);
        const sma = computeSma(typ, len);
        const out = new Array(n).fill(null);
        for (let i = len - 1; i < n; i++) {
            if (sma[i] == null) continue;
            let md = 0;
            for (let j = i - len + 1; j <= i; j++) md += Math.abs(typ[j] - sma[i]);
            md /= len;
            out[i] = md > 1e-12 ? (typ[i] - sma[i]) / (0.015 * md) : 0;
        }
        return out;
    }

    function computeAdx(candles, len) {
        const n = candles.length;
        const tr = new Array(n).fill(0), dmP = new Array(n).fill(0), dmM = new Array(n).fill(0);
        for (let i = 1; i < n; i++) {
            const h = Number(candles[i].high) || 0, l = Number(candles[i].low) || 0;
            const ph = Number(candles[i - 1].high) || 0, pl = Number(candles[i - 1].low) || 0;
            const pc = Number(candles[i - 1].close) || 0;
            tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            const up = h - ph, dn = pl - l;
            dmP[i] = (up > dn && up > 0) ? up : 0;
            dmM[i] = (dn > up && dn > 0) ? dn : 0;
        }
        const sTr = computeRma(tr, len);
        const sP = computeRma(dmP, len);
        const sM = computeRma(dmM, len);
        const dx = new Array(n).fill(null);
        for (let i = 0; i < n; i++) {
            if (sTr[i] == null || sTr[i] <= 1e-12) continue;
            const pdi = (sP[i] / sTr[i]) * 100;
            const mdi = (sM[i] / sTr[i]) * 100;
            dx[i] = (pdi + mdi) > 1e-12 ? (Math.abs(pdi - mdi) / (pdi + mdi)) * 100 : 0;
        }
        return computeRma(dx, len);
    }

    function computeWaveTrendCore(candles, chLen = 10, avgLen = 21) {
        const n = candles.length;
        const hlc3 = candles.map(c => ((Number(c.high) || 0) + (Number(c.low) || 0) + (Number(c.close) || 0)) / 3);
        const esa = computeEma(hlc3, chLen);
        const absDiff = hlc3.map((v, i) => (esa[i] != null ? Math.abs(v - esa[i]) : 0));
        const d = computeEma(absDiff, chLen);
        const ci = hlc3.map((v, i) => (d[i] != null && d[i] > 1e-12 ? (v - esa[i]) / (0.015 * d[i]) : 0));
        const wt1 = computeEma(ci, avgLen);
        const wt2 = computeSma(wt1, 4);
        return { wt1, wt2 };
    }

    function computeCausalRqKernel(closes, h = 8, r = 8, lookback = 50) {
        const n = closes.length;
        const out = new Array(n).fill(null);
        const weights = [];
        for (let k = 0; k <= lookback; k++) {
            weights.push(Math.pow(1 + (k * k) / (2 * r * h * h), -r));
        }
        for (let i = 0; i < n; i++) {
            let num = 0, den = 0;
            const maxK = Math.min(i, lookback);
            for (let k = 0; k <= maxK; k++) {
                const w = weights[k];
                num += closes[i - k] * w;
                den += w;
            }
            out[i] = den > 0 ? num / den : closes[i];
        }
        return out;
    }

    function drawCurve(ctx, candles, arr, toX, toY, rightX, color, width, dash = [], breakSet = null) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < candles.length; i++) {
            const v = arr[i];
            if (v == null || !Number.isFinite(v) || !(v > 0)) { started = false; continue; }
            const x = toX(candles[i].time);
            const y = toY(v);
            if (x == null || y == null || x < 2 || x > rightX + 4) { started = false; continue; }
            if (breakSet && breakSet.has(i)) started = false;
            if (!started) { ctx.moveTo(x, y); started = true; }
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
    }

    function drawEdgePill(ctx, yPos, rightX, H, text, borderClr, fillBg, textFg, placedBoxes) {
        if (yPos == null || yPos < 14 || yPos > H - 14) return;
        ctx.save();
        ctx.font = '800 10px Pretendard, sans-serif';
        const tw = Math.ceil(ctx.measureText(text).width) + 12;
        const bx = Math.max(8, rightX - tw - 6);
        let by = Math.round(yPos - 9);
        if (placedBoxes) {
            for (let step = 0; step < 4; step++) {
                const hit = placedBoxes.some(b => bx < b.x + b.w + 4 && bx + tw + 4 > b.x && by < b.y + b.h + 2 && by + 18 + 2 > b.y);
                if (!hit) break;
                by = Math.max(6, Math.min(H - 22, by + (step % 2 === 0 ? -20 : 20)));
            }
            placedBoxes.push({ x: bx, y: by, w: tw, h: 18 });
        }
        ctx.fillStyle = fillBg;
        safeRoundRect(ctx, bx, by, tw, 18, 4);
        ctx.fill();
        ctx.strokeStyle = borderClr;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = textFg;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + 6, by + 9.5);
        ctx.restore();
    }

    // =========================================================================
    // ENGINE 15: Machine Learning — Lorentzian Classification (jdehorty, 100% Causal)
    // =========================================================================
    function computeLorentzianML(candles, opts = {}) {
        if (!Array.isArray(candles) || candles.length < 40) return null;
        const n = candles.length;
        const kNeighbors = [5, 8, 12].includes(Number(opts.k)) ? Number(opts.k) : 8;
        const useKernel = opts.useKernel !== false;
        const maxBarsBack = Math.min(380, n);
        const closes = candles.map(c => Number(c.close) || 0);

        // 5 normalized features in [0, 1]
        const rsi14 = computeRsi(closes, 14);
        const wt = computeWaveTrendCore(candles, 10, 11).wt1;
        const cci20 = computeCci(candles, 20);
        const adx20 = computeAdx(candles, 20);
        const rsi9 = computeRsi(closes, 9);
        const kernelLine = computeCausalRqKernel(closes, 8, 8, 48);

        const clamp01 = (x) => Math.max(0, Math.min(1, x));
        const f1 = new Float32Array(n);
        const f2 = new Float32Array(n);
        const f3 = new Float32Array(n);
        const f4 = new Float32Array(n);
        const f5 = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            f1[i] = clamp01(((rsi14[i] != null ? rsi14[i] : 50)) / 100);
            f2[i] = clamp01(((wt[i] != null ? wt[i] : 0) + 100) / 200);
            f3[i] = clamp01(((cci20[i] != null ? cci20[i] : 0) + 200) / 400);
            f4[i] = clamp01(((adx20[i] != null ? adx20[i] : 20)) / 100);
            f5[i] = clamp01(((rsi9[i] != null ? rsi9[i] : 50)) / 100);
        }

        // Strict causal labels: y[j] = sign(close[j + 4] - close[j]), ONLY read when j <= i - 4!
        const yLabel = new Int8Array(n);
        for (let j = 0; j < n - 4; j++) {
            const diff = closes[j + 4] - closes[j];
            const thresh = closes[j] * 0.002;
            yLabel[j] = diff > thresh ? 1 : (diff < -thresh ? -1 : 0);
        }

        const predictions = new Array(n).fill(0);
        const dirs = new Int8Array(n);
        const signals = [];
        let curDir = 0;

        // Pre-allocate small k-neighbor buffers for zero GC overhead ([v150 P1-08] fixed causal startI=28 -> 0% length drift)
        const topDist = new Float64Array(kNeighbors);
        const topLab = new Int8Array(kNeighbors);
        const startI = 28;

        for (let i = startI; i < n; i++) {
            let filled = 0;
            let maxIdx = 0;
            let maxD = -1;
            const jMin = Math.max(20, i - maxBarsBack);
            const jMax = i - 4; // STRICT ZERO-LOOKAHEAD BOUNDARY!
            const a1 = f1[i], a2 = f2[i], a3 = f3[i], a4 = f4[i], a5 = f5[i];

            for (let j = jMin; j <= jMax; j += 4) {
                const dist =
                    Math.log(1 + Math.abs(a1 - f1[j])) +
                    Math.log(1 + Math.abs(a2 - f2[j])) +
                    Math.log(1 + Math.abs(a3 - f3[j])) +
                    Math.log(1 + Math.abs(a4 - f4[j])) +
                    Math.log(1 + Math.abs(a5 - f5[j]));
                if (filled < kNeighbors) {
                    topDist[filled] = dist;
                    topLab[filled] = yLabel[j];
                    if (dist > maxD) { maxD = dist; maxIdx = filled; }
                    filled++;
                } else if (dist < maxD) {
                    topDist[maxIdx] = dist;
                    topLab[maxIdx] = yLabel[j];
                    maxD = topDist[0]; maxIdx = 0;
                    for (let m = 1; m < kNeighbors; m++) {
                        if (topDist[m] > maxD) { maxD = topDist[m]; maxIdx = m; }
                    }
                }
            }

            let sumLab = 0;
            for (let m = 0; m < filled; m++) sumLab += topLab[m];
            predictions[i] = sumLab;

            const kBull = !useKernel || (i >= 1 && kernelLine[i] >= kernelLine[i - 1]);
            const kBear = !useKernel || (i >= 1 && kernelLine[i] <= kernelLine[i - 1]);
            let nextDir = curDir;
            if (sumLab >= 2 && kBull) nextDir = 1;
            else if (sumLab <= -2 && kBear) nextDir = -1;

            if (nextDir !== 0 && nextDir !== curDir) {
                curDir = nextDir;
                signals.push({
                    idx: i,
                    time: candles[i].time,
                    dir: curDir,
                    score: sumLab,
                    price: closes[i],
                    label: curDir > 0 ? `ML 매수 +${sumLab}` : `ML 매도 ${sumLab}`
                });
            }
            dirs[i] = curDir;
        }

        const lastPred = predictions[n - 1] || 0;
        const lastDir = dirs[n - 1] || 0;
        const lastKernel = kernelLine[n - 1] || closes[n - 1];
        const kernelRising = n >= 2 && kernelLine[n - 1] >= kernelLine[n - 2];

        return {
            kNeighbors,
            predictions,
            dirs,
            kernelLine,
            signals: signals.slice(-24),
            allEntrySignals: signals,
            lastPred,
            lastDir,
            lastKernel,
            kernelRising,
            lastSignal: signals.length ? signals[signals.length - 1] : null,
            totalSignals: signals.length
        };
    }

    function isYAxisInverted(candles, toY) {
        if (!Array.isArray(candles)) return false;
        for (let i = candles.length - 1; i >= 0; i--) {
            const c = candles[i];
            if (c && Number(c.high) > Number(c.low)) {
                const yh = toY(c.high);
                const yl = toY(c.low);
                if (yh != null && yl != null) return yl < yh;
            }
        }
        return false;
    }

    function drawLorentzianOnCanvas(ctx, timeScale, series, W, H, rightX, candles, ml, opts = {}) {
        if (!ml || !candles.length) return;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const toX = (t) => { try { const x = timeScale.timeToCoordinate(t); return x != null && Number.isFinite(x) ? x : null; } catch (e) { return null; } };
        const toY = (p) => { try { const y = series.priceToCoordinate(p); return y != null && Number.isFinite(y) ? y : null; } catch (e) { return null; } };
        const invScale = isYAxisInverted(candles, toY);

        // 1) Causal RQ Kernel Line (color-coded by slope)
        if (opts.showKernel !== false && Array.isArray(ml.kernelLine)) {
            ctx.save();
            ctx.lineWidth = 2.0;
            for (let i = 1; i < candles.length; i++) {
                const v0 = ml.kernelLine[i - 1], v1 = ml.kernelLine[i];
                if (v0 == null || v1 == null) continue;
                const x0 = toX(candles[i - 1].time), x1 = toX(candles[i].time);
                const y0 = toY(v0), y1 = toY(v1);
                if (x0 == null || x1 == null || y0 == null || y1 == null || x1 < 2 || x0 > rightX) continue;
                ctx.strokeStyle = v1 >= v0 ? (isLight ? '#059669' : '#34d399') : (isLight ? '#e11d48' : '#fb7185');
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                ctx.stroke();
            }
            ctx.restore();
        }

        // 2) ML Buy/Sell Flip Badges with 2D de-collision
        const placed = [];
        const collides = (x1, y1, w1, h1) => placed.some(b => x1 < b.x + b.w + 4 && x1 + w1 + 4 > b.x && y1 < b.y + b.h + 3 && y1 + h1 + 3 > b.y);
        const vis = (ml.signals || []).slice().reverse();
        vis.forEach(s => {
            const c = candles[s.idx];
            if (!c) return;
            const x = toX(s.time);
            if (x == null || x < 14 || x > rightX - 10) return;
            const isUp = s.dir > 0;
            const yLow = toY(c.low);
            const yHigh = toY(c.high);
            const yBase = isUp ? yLow : yHigh;
            if (yBase == null) return;
            const inv = (yLow != null && yHigh != null && yLow !== yHigh) ? (yLow < yHigh) : invScale;
            const placeBelow = isUp ? !inv : inv;
            const accent = isUp ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');

            // Triangle pointer
            const tipY = placeBelow ? Math.min(H - 12, yBase + 4) : Math.max(12, yBase - 4);
            const baseY = placeBelow ? tipY + 6 : tipY - 6;
            ctx.save();
            ctx.fillStyle = accent;
            ctx.beginPath();
            ctx.moveTo(x, tipY);
            ctx.lineTo(x - 4.2, baseY);
            ctx.lineTo(x + 4.2, baseY);
            ctx.closePath();
            ctx.fill();

            ctx.font = '800 10px Pretendard, sans-serif';
            const lbl = isUp ? `🤖 +${Math.abs(s.score)}` : `🤖 -${Math.abs(s.score)}`;
            const tw = Math.ceil(ctx.measureText(lbl).width) + 10;
            const th = 16;
            const bx = Math.max(6, Math.min(rightX - tw - 6, Math.round(x - tw / 2)));
            const offsets = placeBelow ? [13, 31] : [-29, -47];
            for (let oi = 0; oi < offsets.length; oi++) {
                const cy = Math.max(6, Math.min(H - th - 6, Math.round(yBase + offsets[oi])));
                if (!collides(bx, cy, tw, th)) {
                    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(15,23,42,0.90)';
                    safeRoundRect(ctx, bx, cy, tw, th, 4);
                    ctx.fill();
                    ctx.strokeStyle = accent;
                    ctx.lineWidth = 1.15;
                    ctx.stroke();
                    ctx.fillStyle = accent;
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(lbl, bx + 5, cy + th / 2 + 0.5);
                    placed.push({ x: bx, y: cy, w: tw, h: th });
                    break;
                }
            }
            ctx.restore();
        });
    }

    // =========================================================================
    // ENGINE 16: WaveTrend + VuManChu Cipher B MFI Cloud + QQE MOD (100% Causal)
    // =========================================================================
    function computeWaveCipherQqe(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const closes = candles.map(c => Number(c.close) || 0);

        // 1) LazyBear WaveTrend (10, 21, 4)
        const { wt1, wt2 } = computeWaveTrendCore(candles, 10, 21);
        const wtVwap = wt1.map((v, i) => (v != null && wt2[i] != null ? v - wt2[i] : 0));

        // 2) VuManChu Money Flow Cloud (SMA 60) — guard flat/dirty h===l candles against 6e10 spike
        const rawMf = candles.map(c => {
            const h = Number(c.high) || 0, l = Number(c.low) || 0;
            const o = Number(c.open) || 0, cl = Number(c.close) || 0;
            return h > l ? Math.max(-60, Math.min(60, ((cl - o) / (h - l)) * 60)) : 0;
        });
        const mfSma = computeSma(rawMf, 60);
        const mfCloud = mfSma.map(v => (v != null ? v - 2.5 : 0));

        // 3) Mihkel00 QQE MOD (RSI 6, Smooth 5, BB 50 x 0.35 gray deadband — fixed causal bbLen=50)
        const rsi6 = computeRsi(closes, 6);
        const rsiMa = computeEma(rsi6, 5);
        const qqeZero = rsiMa.map(v => (v != null ? v - 50 : 0));
        const bbLen = 50;
        const bbMid = computeSma(qqeZero, bbLen);
        const bbUp = new Array(n).fill(3);
        const bbLo = new Array(n).fill(-3);
        for (let i = bbLen - 1; i < n; i++) {
            const mu = bbMid[i] || 0;
            let sq = 0;
            for (let j = i - bbLen + 1; j <= i; j++) sq += (qqeZero[j] - mu) ** 2;
            const sd = Math.sqrt(sq / bbLen);
            bbUp[i] = mu + 0.35 * sd;
            bbLo[i] = mu - 0.35 * sd;
        }
        const qqeState = qqeZero.map((v, i) => (v > bbUp[i] ? 1 : (v < bbLo[i] ? -1 : 0)));

        // 4) Cipher B Buy/Sell Dots (Oversold <= -45 golden / Overbought >= +45 dead)
        const signals = [];
        for (let i = 2; i < n; i++) {
            const p1 = wt1[i - 1], p2 = wt2[i - 1], c1 = wt1[i], c2 = wt2[i];
            if (p1 == null || p2 == null || c1 == null || c2 == null) continue;
            if (p1 <= p2 && c1 > c2 && c2 <= -40) {
                signals.push({
                    idx: i, time: candles[i].time, dir: 1, wt: c2, price: closes[i],
                    label: mfCloud[i] >= 0 ? '🟢 WT 바닥+자금유입' : '🟢 WT 과매도 반등'
                });
            } else if (p1 >= p2 && c1 < c2 && c2 >= 40) {
                signals.push({
                    idx: i, time: candles[i].time, dir: -1, wt: c2, price: closes[i],
                    label: '🔴 WT 과매수 전환'
                });
            }
        }

        const lastWt1 = wt1[n - 1] || 0;
        const lastWt2 = wt2[n - 1] || 0;
        const lastMf = mfCloud[n - 1] || 0;
        const lastQqe = qqeZero[n - 1] || 0;
        const lastQqeDir = qqeState[n - 1] || 0;

        return {
            wt1, wt2, wtVwap, mfCloud, qqeZero, bbUp, bbLo, qqeState,
            signals: signals.slice(-24),
            allEntrySignals: signals,
            lastWt1, lastWt2, lastMf, lastQqe, lastQqeDir,
            lastSignal: signals.length ? signals[signals.length - 1] : null
        };
    }

    function tvTimeKey(t) {
        if (t == null) return '';
        if (typeof t === 'object' && t.year != null && t.month != null && t.day != null) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t);
    }

    function renderCipherPanel(hostEl, candles, res, opts = {}) {
        if (!hostEl) return;
        if (!res || !candles.length) {
            hostEl.style.display = 'none';
            hostEl.innerHTML = '';
            return;
        }
        hostEl.style.display = 'block';
        const isLight = document.body && document.body.classList.contains('light-theme');
        const mfTxt = res.lastMf >= 0 ? `자금유입 +${res.lastMf.toFixed(1)}` : `자금유출 ${res.lastMf.toFixed(1)}`;
        const qqeTxt = res.lastQqeDir > 0 ? '🔵 매수 모멘텀' : (res.lastQqeDir < 0 ? '🔴 매도 모멘텀' : '⚪ 중립(관망)');
        const bars = Math.min(candles.length, 150);
        const collapsed = !!opts.collapsed;

        if (!hostEl.querySelector('#cql-tv-osc-grid')) {
            hostEl.innerHTML = `
                <div class="cql-tv-osc-head">
                    <div class="cql-tv-osc-title">
                        <span>🌊 트레이딩뷰 레전드 오실레이터 (VuManChu Cipher B · WaveTrend · QQE MOD)</span>
                        <span class="cql-tv-osc-meta" id="cql-tv-osc-meta"></span>
                    </div>
                    <div class="cql-tv-osc-actions">
                        <button type="button" class="cql-mini-btn" id="cql-tv-osc-fold" title="패널 접기/펼치기">▲ 접기</button>
                        <button type="button" class="cql-mini-btn" id="cql-tv-osc-close">✕ 닫기</button>
                    </div>
                </div>
                <div class="cql-tv-osc-grid" id="cql-tv-osc-grid">
                    <div class="cql-tv-osc-card">
                        <div class="cql-tv-osc-card-hdr">
                            <span>① VuManChu Cipher B (WaveTrend + 자금흐름 구름)</span>
                            <span class="cql-mtf-badges">
                                <span id="cql-tv-wt-badge"></span>
                                <button type="button" class="cql-zoom-btn" data-zoom-kind="tv" data-zoom-key="wt" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button>
                            </span>
                        </div>
                        <canvas id="cql-tv-wt-canvas" class="cql-tv-osc-canvas cql-zoomable-cv" data-zoom-kind="tv" data-zoom-key="wt" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                    <div class="cql-tv-osc-card">
                        <div class="cql-tv-osc-card-hdr">
                            <span>② Mihkel00 QQE MOD (회색 횡보 필터 + 모멘텀)</span>
                            <span class="cql-mtf-badges">
                                <span id="cql-tv-qqe-badge"></span>
                                <button type="button" class="cql-zoom-btn" data-zoom-kind="tv" data-zoom-key="qqe" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button>
                            </span>
                        </div>
                        <canvas id="cql-tv-qqe-canvas" class="cql-tv-osc-canvas cql-zoomable-cv" data-zoom-kind="tv" data-zoom-key="qqe" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                </div>
            `;
            const closeBtn = hostEl.querySelector('#cql-tv-osc-close');
            if (closeBtn && typeof opts.onClose === 'function') {
                closeBtn.addEventListener('click', opts.onClose);
            }
            const foldBtn = hostEl.querySelector('#cql-tv-osc-fold');
            if (foldBtn && typeof opts.onToggleCollapse === 'function') {
                foldBtn.addEventListener('click', opts.onToggleCollapse);
            }
            hostEl.querySelectorAll('[data-zoom-kind="tv"]').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (typeof opts.onZoom === 'function') {
                        opts.onZoom(el.getAttribute('data-zoom-key') || 'wt');
                    }
                });
            });
        }

        const gridEl = hostEl.querySelector('#cql-tv-osc-grid');
        const foldBtn = hostEl.querySelector('#cql-tv-osc-fold');
        if (gridEl) gridEl.style.display = collapsed ? 'none' : '';
        if (foldBtn) foldBtn.textContent = collapsed ? '▼ 펼치기' : '▲ 접기';

        const isIntraSeries = Array.isArray(candles) && candles.length >= 2 && typeof candles[0].time === 'number' && typeof candles[1].time === 'number' && Math.abs(candles[1].time - candles[0].time) < 43200;
        const fmtTvDate = (t, compact = true) => {
            if (typeof t === 'number' && Number.isFinite(t)) {
                // [v150 P2-03 / v161 P2] Deterministic KST formatting; gate HH:MM on isIntraSeries (never drop 00:00 KST)
                const d = new Date((t > 1e12 ? t : t * 1000) + 9 * 3600 * 1000);
                const yr = d.getUTCFullYear();
                const yy = String(yr).slice(-2);
                const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
                const dd = String(d.getUTCDate()).padStart(2, '0');
                const hh = String(d.getUTCHours()).padStart(2, '0');
                const mi = String(d.getUTCMinutes()).padStart(2, '0');
                if (isIntraSeries || hh !== '00' || mi !== '00') return compact ? `${mm}.${dd} ${hh}:${mi}` : `${yr}-${mm}-${dd} ${hh}:${mi}`;
                return compact ? `${yy}.${mm}.${dd}` : `${yr}-${mm}-${dd}`;
            }
            if (t && typeof t === 'object' && t.year && t.month && t.day) {
                const mm = String(t.month).padStart(2, '0'), dd = String(t.day).padStart(2, '0');
                return compact ? `${String(t.year).slice(-2)}.${mm}.${dd}` : `${t.year}-${mm}-${dd}`;
            }
            const s = String(t || '').slice(0, 10);
            if (compact && s.length === 10) return `${s.slice(2, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}`;
            return s;
        };

        const isBlindMode = document.body.classList.contains('tv2-replay-blind');
        const startIdx = candles.length - bars;
        const t0Str = isBlindMode ? `Bar #${startIdx + 1}` : (candles[startIdx] ? fmtTvDate(candles[startIdx].time, false) : '');
        const t1Str = isBlindMode ? `Bar #${candles.length}` : (candles[candles.length - 1] ? fmtTvDate(candles[candles.length - 1].time, false) : '');
        const spanStr = isBlindMode
            ? `🙈 블라인드 구간 · ${bars}봉`
            : ((t0Str && t1Str) ? `${t0Str} ~ ${t1Str} · ${bars}봉` : `최근 ${bars}봉`);

        const metaEl = hostEl.querySelector('#cql-tv-osc-meta');
        if (metaEl) metaEl.textContent = `${spanStr} · WT1 ${res.lastWt1.toFixed(1)} / WT2 ${res.lastWt2.toFixed(1)} · ${mfTxt} · ${qqeTxt}`;
        if (collapsed) return;
        const wtBadge = hostEl.querySelector('#cql-tv-wt-badge');
        if (wtBadge) {
            wtBadge.textContent = `WT ${res.lastWt1.toFixed(1)} · ${mfTxt}`;
            wtBadge.style.color = res.lastMf >= 0 ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#fb7185');
        }
        const qqeBadge = hostEl.querySelector('#cql-tv-qqe-badge');
        if (qqeBadge) {
            qqeBadge.textContent = `${qqeTxt} (${res.lastQqe >= 0 ? '+' : ''}${res.lastQqe.toFixed(1)})`;
            qqeBadge.style.color = res.lastQqeDir > 0 ? (isLight ? '#0284c7' : '#38bdf8') : (res.lastQqeDir < 0 ? (isLight ? '#dc2626' : '#f87171') : '#94a3b8');
        }

        const drawTvAxesAndPill = (ctx, cw, ch, padL, padR, padT, padB, pill) => {
            const pw = cw - padL - padR;
            ctx.save();
            ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.42)' : 'rgba(148,163,184,0.22)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cw - padR, padT); ctx.lineTo(cw - padR, ch - padB);
            ctx.moveTo(padL, ch - padB); ctx.lineTo(cw - padR, ch - padB);
            ctx.stroke();

            const xTicks = Math.max(3, Math.min(6, Math.floor(pw / 86)));
            ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (let k = 0; k < xTicks; k++) {
                const rel = xTicks > 1 ? Math.round((k / (xTicks - 1)) * (bars - 1)) : 0;
                const bar = candles[startIdx + rel];
                if (!bar) continue;
                const x = padL + ((rel + 0.5) / Math.max(1, bars)) * pw;
                ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.10)';
                ctx.lineWidth = 0.8;
                ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, ch - padB); ctx.stroke();
                const cx = Math.max(padL + 24, Math.min(cw - padR - 24, x));
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.fillText(isBlindMode ? `#${startIdx + rel + 1}` : fmtTvDate(bar.time, true), cx, ch - padB + 4);
            }

            if (pill && pill.text && Number.isFinite(pill.y)) {
                const py = Math.max(padT + 8, Math.min(ch - padB - 8, pill.y));
                const rx = cw - padR + 2;
                const rw = Math.max(36, padR - 4);
                ctx.fillStyle = pill.bg || '#38bdf8';
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(rx, py - 7.5, rw, 15, 3.5);
                else ctx.rect(rx, py - 7.5, rw, 15);
                ctx.fill();
                ctx.fillStyle = pill.fg || '#0b1220';
                ctx.font = 'bold 9px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(pill.text, rx + rw * 0.5, py + 0.5);
            }
            ctx.restore();
        };

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const hoverKey = opts.hoverTime != null ? tvTimeKey(opts.hoverTime) : null;

        // Draw Canvas 1: Cipher B (WT1/WT2 + MFI Cloud + Dots)
        const wtCv = hostEl.querySelector('#cql-tv-wt-canvas');
        if (wtCv && wtCv.clientWidth <= 0 && !opts._rafRetried) {
            requestAnimationFrame(() => renderCipherPanel(hostEl, candles, res, { ...opts, _rafRetried: true }));
            return;
        }
        if (wtCv) {
            const cw = Math.max(240, wtCv.clientWidth || 440);
            const ch = 178;
            wtCv.width = Math.round(cw * dpr);
            wtCv.height = Math.round(ch * dpr);
            const ctx = wtCv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const isOledTvL = !isLight && document.body.classList.contains('oled-black-theme');
            ctx.fillStyle = isLight ? '#f8fafc' : (isOledTvL ? '#000000' : '#090f1d');
            ctx.fillRect(0, 0, cw, ch);

            const padL = 8, padR = 54, padT = 10, padB = 22;
            const pw = cw - padL - padR, ph = ch - padT - padB;
            const yMin = -95, yMax = 95;
            const sx = (k) => padL + ((k + 0.5) / Math.max(1, bars)) * pw;
            const sy = (v) => padT + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * ph;

            // Guide lines (+60, 0, -60)
            [60, 0, -60].forEach(lv => {
                const y = sy(lv);
                ctx.strokeStyle = lv === 0 ? (isLight ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.35)') : (lv > 0 ? 'rgba(239,68,68,0.28)' : 'rgba(16,185,129,0.28)');
                ctx.setLineDash(lv === 0 ? [] : [3, 3]);
                ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cw - padR, y); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '600 9.5px ui-monospace, sans-serif';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(String(lv), cw - padR + 4, y);
            });

            // MFI Money Flow Cloud shaded from 0 line
            const y0 = sy(0);
            for (let k = 0; k < bars; k++) {
                const idx = startIdx + k;
                const mf = (res.mfCloud[idx] || 0) * 3.0;
                const x = sx(k);
                const wBar = Math.max(1.5, pw / bars);
                const yM = sy(mf);
                ctx.fillStyle = mf >= 0 ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.22)';
                ctx.fillRect(x - wBar / 2, Math.min(y0, yM), wBar, Math.abs(yM - y0));
            }

            // WT1 & WT2 waves
            const plotWave = (arr, color, lw) => {
                ctx.strokeStyle = color;
                ctx.lineWidth = lw;
                ctx.beginPath();
                let st = false;
                for (let k = 0; k < bars; k++) {
                    const v = arr[startIdx + k];
                    if (v == null) continue;
                    const x = sx(k), y = sy(v);
                    if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
                }
                ctx.stroke();
            };
            plotWave(res.wt1, isLight ? '#0284c7' : '#38bdf8', 1.6);
            plotWave(res.wt2, isLight ? '#1e3a8a' : '#818cf8', 1.25);

            // Cipher B Green/Red cross dots
            (res.signals || []).forEach(s => {
                if (s.idx < startIdx || s.idx >= candles.length) return;
                const x = sx(s.idx - startIdx);
                const y = sy(s.wt);
                ctx.fillStyle = s.dir > 0 ? '#10b981' : '#ef4444';
                ctx.beginPath();
                ctx.arc(x, y, 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1;
                ctx.stroke();
            });

            // Crosshair sync line if provided
            if (hoverKey) {
                const hi = candles.findIndex((c, i) => i >= startIdx && tvTimeKey(c.time) === hoverKey);
                if (hi >= startIdx) {
                    const hx = sx(hi - startIdx);
                    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
                    ctx.setLineDash([3, 3]);
                    ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, ch - padB); ctx.stroke();
                    ctx.setLineDash([]);
                }
            }

            drawTvAxesAndPill(ctx, cw, ch, padL, padR, padT, padB, {
                y: sy(res.lastWt1),
                text: res.lastWt1.toFixed(1),
                bg: '#38bdf8',
                fg: '#0b1220'
            });
        }

        // Draw Canvas 2: QQE MOD
        const qqeCv = hostEl.querySelector('#cql-tv-qqe-canvas');
        if (qqeCv) {
            const cw = Math.max(240, qqeCv.clientWidth || 440);
            const ch = 178;
            qqeCv.width = Math.round(cw * dpr);
            qqeCv.height = Math.round(ch * dpr);
            const ctx = qqeCv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const isOledTvQ = !isLight && document.body.classList.contains('oled-black-theme');
            ctx.fillStyle = isLight ? '#f8fafc' : (isOledTvQ ? '#000000' : '#090f1d');
            ctx.fillRect(0, 0, cw, ch);

            const padL = 8, padR = 54, padT = 10, padB = 22;
            const pw = cw - padL - padR, ph = ch - padT - padB;
            let maxAbs = 18;
            for (let k = 0; k < bars; k++) {
                maxAbs = Math.max(maxAbs, Math.abs(res.qqeZero[startIdx + k] || 0));
            }
            maxAbs = Math.ceil(maxAbs * 1.1);
            const sx = (k) => padL + ((k + 0.5) / Math.max(1, bars)) * pw;
            const sy = (v) => padT + ((maxAbs - v) / (2 * maxAbs)) * ph;
            const y0 = sy(0);

            // Y-axis grid & numeric ticks (+max / 0 / -max)
            [maxAbs, 0, -maxAbs].forEach(lv => {
                const y = sy(lv);
                ctx.strokeStyle = lv === 0
                    ? (isLight ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.35)')
                    : (isLight ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.12)');
                ctx.setLineDash(lv === 0 ? [] : [3, 3]);
                ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cw - padR, y); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(lv === 0 ? '0' : (lv > 0 ? `+${lv}` : String(lv)), cw - padR + 5, y);
            });

            const barW = Math.max(1.6, (pw / bars) * 0.72);
            for (let k = 0; k < bars; k++) {
                const idx = startIdx + k;
                const val = res.qqeZero[idx] || 0;
                const st = res.qqeState[idx] || 0;
                const x = sx(k), y = sy(val);
                ctx.fillStyle = st > 0
                    ? (isLight ? '#0284c7' : '#38bdf8')
                    : (st < 0 ? (isLight ? '#e11d48' : '#fb7185') : (isLight ? 'rgba(148,163,184,0.55)' : 'rgba(148,163,184,0.32)'));
                ctx.fillRect(x - barW / 2, Math.min(y0, y), barW, Math.max(1, Math.abs(y - y0)));
            }

            // Neutral BB threshold bands
            [res.bbUp, res.bbLo].forEach(band => {
                ctx.strokeStyle = isLight ? 'rgba(217,119,6,0.55)' : 'rgba(251,191,36,0.45)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                for (let k = 0; k < bars; k++) {
                    const x = sx(k), y = sy(band[startIdx + k] || 0);
                    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.setLineDash([]);
            });

            if (hoverKey) {
                const hi = candles.findIndex((c, i) => i >= startIdx && tvTimeKey(c.time) === hoverKey);
                if (hi >= startIdx) {
                    const hx = sx(hi - startIdx);
                    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
                    ctx.setLineDash([3, 3]);
                    ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, ch - padB); ctx.stroke();
                    ctx.setLineDash([]);
                }
            }

            drawTvAxesAndPill(ctx, cw, ch, padL, padR, padT, padB, {
                y: sy(res.lastQqe),
                text: `${res.lastQqe >= 0 ? '+' : ''}${res.lastQqe.toFixed(1)}`,
                bg: res.lastQqeDir > 0 ? '#38bdf8' : (res.lastQqeDir < 0 ? '#fb7185' : '#64748b'),
                fg: res.lastQqeDir === 0 ? '#ffffff' : '#0b1220'
            });
        }
    }

    // =========================================================================
    // ENGINE 17: Divergence for Many Indicators v4 (LonesomeTheBlue, 10 Oscillators)
    // =========================================================================
    function computeMultiDivergence(candles, opts = {}) {
        if (!Array.isArray(candles) || candles.length < 35) return null;
        const n = candles.length;
        const prd = [3, 5, 8].includes(Number(opts.prd)) ? Number(opts.prd) : 5;
        const minDiv = [2, 3, 4].includes(Number(opts.minDiv)) ? Number(opts.minDiv) : 2;
        const showHidden = !!opts.showHidden;

        const closes = candles.map(c => Number(c.close) || 0);
        const highs = candles.map(c => Number(c.high) || 0);
        const lows = candles.map(c => Number(c.low) || 0);
        const vols = candles.map(c => Number(c.volume) || 0);

        // Compute 10 independent causal oscillators
        const rsi = computeRsi(closes, 14);
        const ema12 = computeEma(closes, 12);
        const ema26 = computeEma(closes, 26);
        const macd = closes.map((_, i) => (ema12[i] != null && ema26[i] != null ? ema12[i] - ema26[i] : null));
        const macdSig = computeEma(macd, 9);
        const macdHist = macd.map((v, i) => (v != null && macdSig[i] != null ? v - macdSig[i] : null));

        const stochK = new Array(n).fill(null);
        for (let i = 13; i < n; i++) {
            let hi = -Infinity, lo = Infinity;
            for (let j = i - 13; j <= i; j++) { if (highs[j] > hi) hi = highs[j]; if (lows[j] < lo) lo = lows[j]; }
            stochK[i] = (hi - lo) > 1e-9 ? ((closes[i] - lo) / (hi - lo)) * 100 : 50;
        }
        const cci = computeCci(candles, 10);
        const mom = closes.map((v, i) => (i >= 10 ? v - closes[i - 10] : null));
        const obv = new Array(n).fill(0);
        for (let i = 1; i < n; i++) {
            obv[i] = obv[i - 1] + (closes[i] > closes[i - 1] ? vols[i] : (closes[i] < closes[i - 1] ? -vols[i] : 0));
        }
        const pv = closes.map((c, i) => c * (vols[i] > 0 ? vols[i] : 1));
        const vv = vols.map(v => (v > 0 ? v : 1));
        const ev12 = computeEma(vv, 12);
        const ev26 = computeEma(vv, 26);
        const v12 = computeEma(pv, 12).map((v, i) => (v != null && ev12[i] != null) ? (v / Math.max(1e-9, ev12[i])) : null);
        const v26 = computeEma(pv, 26).map((v, i) => (v != null && ev26[i] != null) ? (v / Math.max(1e-9, ev26[i])) : null);
        const vwMacd = v12.map((v, i) => (v != null && v26[i] != null ? v - v26[i] : null));

        const cmf = new Array(n).fill(null);
        for (let i = 20; i < n; i++) {
            let mfvSum = 0, vSum = 0;
            for (let j = i - 20; j <= i; j++) {
                const rng = Math.max(1e-9, highs[j] - lows[j]);
                const mfm = ((closes[j] - lows[j]) - (highs[j] - closes[j])) / rng;
                mfvSum += mfm * vv[j];
                vSum += vv[j];
            }
            cmf[i] = vSum > 0 ? mfvSum / vSum : 0;
        }
        const mfi = computeMfi(candles, 14);

        const oscs = [
            { name: 'RSI', arr: rsi },
            { name: 'MACD', arr: macd },
            { name: 'Hist', arr: macdHist },
            { name: 'Stoch', arr: stochK },
            { name: 'CCI', arr: cci },
            { name: 'Mom', arr: mom },
            { name: 'OBV', arr: obv },
            { name: 'VW-MACD', arr: vwMacd },
            { name: 'CMF', arr: cmf },
            { name: 'MFI', arr: mfi }
        ];

        // Causal pivot confirmation: pivot at p confirmed at i = p + prd
        const pivotLows = [];
        const pivotHighs = [];
        const divergences = [];

        for (let i = prd * 2; i < n; i++) {
            const p = i - prd;
            let isL = true, isH = true;
            for (let k = p - prd; k <= p + prd; k++) {
                if (k === p) continue;
                if (lows[k] <= lows[p]) isL = false;
                if (highs[k] >= highs[p]) isH = false;
                if (!isL && !isH) break;
            }
            if (isL) {
                // Compare against up to 3 recent prior pivot lows within 90 bars
                for (let prevK = pivotLows.length - 1; prevK >= Math.max(0, pivotLows.length - 3); prevK--) {
                    const prev = pivotLows[prevK];
                    if (p - prev.idx < 5 || p - prev.idx > 95) continue;
                    const isRegBull = lows[p] < prev.price * 0.998;
                    const isHidBull = showHidden && lows[p] > prev.price * 1.003;
                    if (!isRegBull && !isHidBull) continue;
                    const matched = [];
                    oscs.forEach(o => {
                        const a = o.arr[prev.idx], b = o.arr[p];
                        if (a == null || b == null) return;
                        if (isRegBull && b > a) matched.push(o.name);
                        else if (isHidBull && b < a) matched.push(o.name);
                    });
                    if (matched.length >= minDiv) {
                        divergences.push({
                            idx: i, // Confirmed at bar i (zero lookahead!)
                            pivotIdx: p,
                            prevIdx: prev.idx,
                            time: candles[i].time,
                            pivotTime: candles[p].time,
                            prevTime: candles[prev.idx].time,
                            price: lows[p],
                            prevPrice: prev.price,
                            dir: 1,
                            isHidden: isHidBull,
                            count: matched.length,
                            names: matched,
                            label: `${isHidBull ? '히든' : ''}상승 ${matched.length}종 (${matched.slice(0, 3).join('·')})`
                        });
                        break;
                    }
                }
                pivotLows.push({ idx: p, price: lows[p] });
            }
            if (isH) {
                for (let prevK = pivotHighs.length - 1; prevK >= Math.max(0, pivotHighs.length - 3); prevK--) {
                    const prev = pivotHighs[prevK];
                    if (p - prev.idx < 5 || p - prev.idx > 95) continue;
                    const isRegBear = highs[p] > prev.price * 1.002;
                    const isHidBear = showHidden && highs[p] < prev.price * 0.997;
                    if (!isRegBear && !isHidBear) continue;
                    const matched = [];
                    oscs.forEach(o => {
                        const a = o.arr[prev.idx], b = o.arr[p];
                        if (a == null || b == null) return;
                        if (isRegBear && b < a) matched.push(o.name);
                        else if (isHidBear && b > a) matched.push(o.name);
                    });
                    if (matched.length >= minDiv) {
                        divergences.push({
                            idx: i,
                            pivotIdx: p,
                            prevIdx: prev.idx,
                            time: candles[i].time,
                            pivotTime: candles[p].time,
                            prevTime: candles[prev.idx].time,
                            price: highs[p],
                            prevPrice: prev.price,
                            dir: -1,
                            isHidden: isHidBear,
                            count: matched.length,
                            names: matched,
                            label: `${isHidBear ? '히든' : ''}하락 ${matched.length}종 (${matched.slice(0, 3).join('·')})`
                        });
                        break;
                    }
                }
                pivotHighs.push({ idx: p, price: highs[p] });
            }
        }

        const latest = divergences.length ? divergences[divergences.length - 1] : null;
        return {
            prd,
            minDiv,
            divergences: divergences.slice(-18),
            allEntrySignals: divergences,
            latest,
            totalCount: divergences.length,
            bullCount: divergences.filter(d => d.dir > 0).length,
            bearCount: divergences.filter(d => d.dir < 0).length
        };
    }

    function drawMultiDivOnCanvas(ctx, timeScale, series, W, H, rightX, candles, mdiv) {
        if (!mdiv || !Array.isArray(mdiv.divergences) || !candles.length) return;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const toX = (t) => { try { const x = timeScale.timeToCoordinate(t); return x != null && Number.isFinite(x) ? x : null; } catch (e) { return null; } };
        const toY = (p) => { try { const y = series.priceToCoordinate(p); return y != null && Number.isFinite(y) ? y : null; } catch (e) { return null; } };
        const invScale = isYAxisInverted(candles, toY);
        const placed = [];
        const collides = (x1, y1, w1, h1) => placed.some(b => x1 < b.x + b.w + 4 && x1 + w1 + 4 > b.x && y1 < b.y + b.h + 3 && y1 + h1 + 3 > b.y);

        mdiv.divergences.slice().reverse().forEach(d => {
            const x1 = toX(d.prevTime), y1 = toY(d.prevPrice);
            const x2 = toX(d.pivotTime), y2 = toY(d.price);
            if (x2 == null || y2 == null || x2 < 10 || x2 > rightX - 6) return;
            const pc = candles[d.pivotIdx];
            const yPLo = pc ? toY(pc.low) : null;
            const yPHi = pc ? toY(pc.high) : null;
            const inv = (yPLo != null && yPHi != null && yPLo !== yPHi) ? (yPLo < yPHi) : invScale;
            const placeBelow = d.dir > 0 ? !inv : inv;
            const accent = d.dir > 0 ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');

            // Connecting divergence line between previous pivot & current pivot
            if (x1 != null && y1 != null) {
                ctx.save();
                ctx.strokeStyle = accent;
                ctx.lineWidth = 1.6;
                ctx.setLineDash(d.isHidden ? [2, 3] : [5, 3]);
                ctx.beginPath();
                ctx.moveTo(Math.max(4, x1), y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
                ctx.restore();
            }

            // Consensus count badge
            ctx.save();
            ctx.font = '800 10px Pretendard, sans-serif';
            const lbl = `${d.dir > 0 ? '▲' : '▼'} ${d.count}종 (${d.names.slice(0, 2).join('·')})`;
            const tw = Math.ceil(ctx.measureText(lbl).width) + 10;
            const th = 16;
            const bx = Math.max(6, Math.min(rightX - tw - 6, Math.round(x2 - tw / 2)));
            const offsets = placeBelow ? [10, 28] : [-26, -44];
            for (let oi = 0; oi < offsets.length; oi++) {
                const cy = Math.max(6, Math.min(H - th - 6, Math.round(y2 + offsets[oi])));
                if (!collides(bx, cy, tw, th)) {
                    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(15,23,42,0.90)';
                    safeRoundRect(ctx, bx, cy, tw, th, 4);
                    ctx.fill();
                    ctx.strokeStyle = accent;
                    ctx.lineWidth = 1.15;
                    ctx.stroke();
                    ctx.fillStyle = accent;
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(lbl, bx + 5, cy + th / 2 + 0.5);
                    placed.push({ x: bx, y: cy, w: tw, h: th });
                    break;
                }
            }
            ctx.restore();
        });
    }

    // =========================================================================
    // ENGINE 18: AlphaTrend + Hull Suite + Chandelier Exit + Pivot SuperTrend + UT Bot
    // =========================================================================
    function computeAlphaTrendPack(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const closes = candles.map(c => Number(c.close) || 0);
        const highs = candles.map(c => Number(c.high) || 0);
        const lows = candles.map(c => Number(c.low) || 0);
        const atr14 = computeAtr(candles, 14);
        const atr22 = computeAtr(candles, 22);
        const atr10 = computeAtr(candles, 10);
        const mfi14 = computeMfi(candles, 14);
        const rsi14 = computeRsi(closes, 14);
        let volBars = 0;
        const cumVolBars = new Int32Array(n);
        const volSum14 = new Float64Array(n);
        let rollingVol14 = 0;
        for (let i = 0; i < n; i++) {
            const v = Number(candles[i].volume) > 0 ? Number(candles[i].volume) : 0;
            if (v > 0) volBars++;
            cumVolBars[i] = volBars;
            rollingVol14 += v;
            if (i >= 14) {
                const oldV = Number(candles[i - 14].volume) > 0 ? Number(candles[i - 14].volume) : 0;
                rollingVol14 -= oldV;
            }
            volSum14[i] = rollingVol14;
        }

        // 1) AlphaTrend (KivancOzbilgic, coeff=1.0, period=14 — prefix-causal volume reliability check)
        const alpha = new Array(n).fill(null);
        const alphaSignals = [];
        let atDir = 0;
        for (let i = 14; i < n; i++) {
            const atr = atr14[i] || (closes[i] * 0.02);
            const upT = lows[i] - atr * 1.0;
            const dnT = highs[i] + atr * 1.0;
            const prev = alpha[i - 1] != null ? alpha[i - 1] : closes[i];
            const hasReliableVolBar = cumVolBars[i] >= (i + 1) * 0.5;
            const useMfi = hasReliableVolBar && volSum14[i] > 0 && mfi14[i] != null;
            const mom = useMfi ? mfi14[i] : (rsi14[i] != null ? rsi14[i] : 50);
            alpha[i] = mom >= 50 ? Math.max(upT, prev) : Math.min(dnT, prev);
            if (i >= 17 && alpha[i - 2] != null && alpha[i - 3] != null) {
                const pA = alpha[i - 1], pB = alpha[i - 3], cA = alpha[i], cB = alpha[i - 2];
                if (pA <= pB && cA > cB && atDir !== 1) {
                    atDir = 1;
                    alphaSignals.push({ idx: i, time: candles[i].time, dir: 1, price: closes[i], label: '🎯 Alpha 매수' });
                } else if (pA >= pB && cA < cB && atDir !== -1) {
                    atDir = -1;
                    alphaSignals.push({ idx: i, time: candles[i].time, dir: -1, price: closes[i], label: '🎯 Alpha 매도' });
                }
            }
        }

        // 2) Hull Suite (InSilico, fixed HMA 55 for strict causal prefix-invariance)
        const hLen = 55;
        const wHalf = computeWma(closes, Math.max(2, Math.round(hLen / 2)));
        const wFull = computeWma(closes, hLen);
        const diffW = closes.map((_, i) => (wHalf[i] != null && wFull[i] != null ? 2 * wHalf[i] - wFull[i] : null));
        const hull = computeWma(diffW, Math.max(2, Math.round(Math.sqrt(hLen))));

        // 3) Chandelier Exit (everget, 22, mult=3.0)
        const chandLong = new Array(n).fill(null);
        const chandShort = new Array(n).fill(null);
        const chandDir = new Int8Array(n);
        let cDir = 1;
        for (let i = 22; i < n; i++) {
            let hh = -Infinity, ll = Infinity;
            for (let j = i - 21; j <= i; j++) { if (highs[j] > hh) hh = highs[j]; if (lows[j] < ll) ll = lows[j]; }
            const a = (atr22[i] || closes[i] * 0.02) * 3.0;
            let ls = hh - a;
            let ss = ll + a;
            if (chandLong[i - 1] != null && closes[i - 1] > chandLong[i - 1]) ls = Math.max(ls, chandLong[i - 1]);
            if (chandShort[i - 1] != null && closes[i - 1] < chandShort[i - 1]) ss = Math.min(ss, chandShort[i - 1]);
            chandLong[i] = ls;
            chandShort[i] = ss;
            if (closes[i] > (chandShort[i - 1] || ss)) cDir = 1;
            else if (closes[i] < (chandLong[i - 1] || ls)) cDir = -1;
            chandDir[i] = cDir;
        }
        const chandLine = Array.from(chandDir, (d, i) => (i >= 22 ? (d >= 0 ? chandLong[i] : chandShort[i]) : null));

        // 4) Pivot Point SuperTrend (LonesomeTheBlue, prd=2, factor=3.0)
        const ppSt = new Array(n).fill(null);
        const ppDir = new Int8Array(n);
        let center = null, tUp = null, tDn = null, pDir = 1;
        for (let i = 4; i < n; i++) {
            const p = i - 2;
            const isH = highs[p] > highs[p - 1] && highs[p] > highs[p - 2] && highs[p] > highs[p + 1] && highs[p] > highs[p + 2];
            const isL = lows[p] < lows[p - 1] && lows[p] < lows[p - 2] && lows[p] < lows[p + 1] && lows[p] < lows[p + 2];
            const lastP = isH ? highs[p] : (isL ? lows[p] : null);
            if (lastP != null) center = center == null ? lastP : (center * 2 + lastP) / 3;
            if (center == null) continue;
            const a = (atr10[i] || closes[i] * 0.02) * 3.0;
            const up = center - a, dn = center + a;
            tUp = (tUp != null && closes[i - 1] > tUp) ? Math.max(up, tUp) : up;
            tDn = (tDn != null && closes[i - 1] < tDn) ? Math.min(dn, tDn) : dn;
            if (closes[i] > tDn) pDir = 1;
            else if (closes[i] < tUp) pDir = -1;
            ppDir[i] = pDir;
            ppSt[i] = pDir >= 0 ? tUp : tDn;
        }

        // 5) UT Bot Alerts (QuantNomad, keyVal=1.5, atr=10)
        const utStop = new Array(n).fill(null);
        const utSignals = [];
        for (let i = 10; i < n; i++) {
            const nLoss = (atr10[i] || closes[i] * 0.02) * 1.5;
            const prev = utStop[i - 1] != null ? utStop[i - 1] : closes[i] - nLoss;
            const c = closes[i], pc = closes[i - 1];
            let nextS;
            if (c > prev && pc > prev) nextS = Math.max(prev, c - nLoss);
            else if (c < prev && pc < prev) nextS = Math.min(prev, c + nLoss);
            else nextS = c > prev ? c - nLoss : c + nLoss;
            utStop[i] = nextS;
            if (i >= 12 && pc <= prev && c > nextS) {
                utSignals.push({ idx: i, time: candles[i].time, dir: 1, price: c, label: 'UT Buy' });
            } else if (i >= 12 && pc >= prev && c < nextS) {
                utSignals.push({ idx: i, time: candles[i].time, dir: -1, price: c, label: 'UT Sell' });
            }
        }

        const lastAlpha = alpha[n - 1];
        const lastAlpha2 = n >= 3 ? alpha[n - 3] : lastAlpha;
        const alphaBull = lastAlpha != null && lastAlpha2 != null && lastAlpha >= lastAlpha2;
        const lastHull = hull[n - 1];
        const hullBull = n >= 3 && hull[n - 1] != null && hull[n - 3] != null && hull[n - 1] >= hull[n - 3];
        const lastChand = chandLine[n - 1];
        const lastChandDir = chandDir[n - 1] || 1;
        const lastPpSt = ppSt[n - 1];
        const lastPpDir = ppDir[n - 1] || 1;
        const lastUtStop = utStop[n - 1];

        return {
            alpha, hull, chandLine, chandDir, ppSt, ppDir, utStop,
            alphaSignals: alphaSignals.slice(-20),
            allEntrySignals: alphaSignals,
            utSignals: utSignals.slice(-16),
            lastAlpha, alphaBull, lastHull, hullBull,
            lastChand, lastChandDir, lastPpSt, lastPpDir, lastUtStop,
            lastClose: closes[n - 1]
        };
    }

    function drawAlphaPackOnCanvas(ctx, timeScale, series, W, H, rightX, candles, ap, opts = {}) {
        if (!ap || !candles.length) return;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const isOverseas = !!opts.isOverseas;
        const toX = (t) => { try { const x = timeScale.timeToCoordinate(t); return x != null && Number.isFinite(x) ? x : null; } catch (e) { return null; } };
        const toY = (p) => { try { const y = series.priceToCoordinate(p); return y != null && Number.isFinite(y) ? y : null; } catch (e) { return null; } };
        const invScale = isYAxisInverted(candles, toY);
        const placedTags = [];

        // 1) Hull Suite Ribbon
        if (opts.showHull !== false && Array.isArray(ap.hull)) {
            ctx.save();
            ctx.lineWidth = 2.2;
            for (let i = 3; i < candles.length; i++) {
                const v0 = ap.hull[i - 1], v1 = ap.hull[i], vLag = ap.hull[i - 2];
                if (v0 == null || v1 == null || vLag == null) continue;
                const x0 = toX(candles[i - 1].time), x1 = toX(candles[i].time);
                const y0 = toY(v0), y1 = toY(v1);
                if (x0 == null || x1 == null || y0 == null || y1 == null || x1 < 2 || x0 > rightX) continue;
                ctx.strokeStyle = v1 >= vLag ? (isLight ? 'rgba(5,150,105,0.82)' : 'rgba(52,211,153,0.80)') : (isLight ? 'rgba(225,29,72,0.82)' : 'rgba(251,113,133,0.80)');
                ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
            }
            ctx.restore();
        }

        // 2) AlphaTrend Line + Cloud
        if (opts.showAlpha !== false && Array.isArray(ap.alpha)) {
            drawCurve(ctx, candles, ap.alpha, toX, toY, rightX, ap.alphaBull ? (isLight ? '#0284c7' : '#38bdf8') : (isLight ? '#dc2626' : '#f87171'), 2.3, []);
            if (ap.lastAlpha > 0) {
                drawEdgePill(ctx, toY(ap.lastAlpha), rightX, H, `Alpha ${fmtPx(ap.lastAlpha, isOverseas)}`, ap.alphaBull ? '#38bdf8' : '#f87171', isLight ? '#0f172a' : 'rgba(15,23,42,0.92)', ap.alphaBull ? '#7dd3fc' : '#fca5a5', placedTags);
            }
            (ap.alphaSignals || []).forEach(s => {
                const c = candles[s.idx];
                if (!c) return;
                const x = toX(s.time);
                const yLow = toY(c.low), yHigh = toY(c.high);
                const yBase = s.dir > 0 ? yLow : yHigh;
                if (x == null || yBase == null || x < 12 || x > rightX - 10) return;
                const inv = (yLow != null && yHigh != null && yLow !== yHigh) ? (yLow < yHigh) : invScale;
                const placeBelow = s.dir > 0 ? !inv : inv;
                const col = s.dir > 0 ? (isLight ? '#0284c7' : '#38bdf8') : (isLight ? '#dc2626' : '#f87171');
                ctx.save();
                ctx.fillStyle = col;
                const ty = placeBelow ? Math.min(H - 12, yBase + 6) : Math.max(12, yBase - 6);
                ctx.beginPath();
                ctx.moveTo(x, ty);
                ctx.lineTo(x - 4.5, ty + (placeBelow ? 7 : -7));
                ctx.lineTo(x + 4.5, ty + (placeBelow ? 7 : -7));
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            });
        }

        // 3) Chandelier Exit Trailing Stop
        if (opts.showChand !== false && Array.isArray(ap.chandLine)) {
            drawCurve(ctx, candles, ap.chandLine, toX, toY, rightX, ap.lastChandDir > 0 ? (isLight ? '#b45309' : '#fbbf24') : '#a855f7', 1.6, [5, 3]);
            if (ap.lastChand > 0) {
                drawEdgePill(ctx, toY(ap.lastChand), rightX, H, `샹들리에 ${fmtPx(ap.lastChand, isOverseas)}`, '#fbbf24', isLight ? '#78350f' : 'rgba(120,53,15,0.90)', '#fef3c7', placedTags);
            }
        }

        // 4) Pivot Point SuperTrend (optional)
        if (opts.showPivotSt && Array.isArray(ap.ppSt)) {
            drawCurve(ctx, candles, ap.ppSt, toX, toY, rightX, ap.lastPpDir > 0 ? '#10b981' : '#ef4444', 1.8, [2, 2]);
        }

        // 5) UT Bot Alerts (optional)
        if (opts.showUtBot && Array.isArray(ap.utSignals)) {
            ap.utSignals.forEach(s => {
                const c = candles[s.idx];
                if (!c) return;
                const x = toX(s.time);
                const yLow = toY(c.low), yHigh = toY(c.high);
                const y = s.dir > 0 ? yLow : yHigh;
                if (x == null || y == null || x < 12 || x > rightX - 10) return;
                const inv = (yLow != null && yHigh != null && yLow !== yHigh) ? (yLow < yHigh) : invScale;
                const placeBelow = s.dir > 0 ? !inv : inv;
                ctx.save();
                ctx.font = '800 9.5px Pretendard, sans-serif';
                const col = s.dir > 0 ? '#10b981' : '#ef4444';
                const tw = Math.ceil(ctx.measureText(s.label).width) + 8;
                const bx = Math.max(6, Math.min(rightX - tw - 6, Math.round(x - tw / 2)));
                const by = placeBelow ? Math.min(H - 20, y + 14) : Math.max(6, y - 30);
                ctx.fillStyle = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.88)';
                safeRoundRect(ctx, bx, by, tw, 15, 3);
                ctx.fill();
                ctx.strokeStyle = col;
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = col;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(s.label, bx + 4, by + 8);
                ctx.restore();
            });
        }
    }

    // =========================================================================
    // ENGINE 19: Non-Repainting Nadaraya-Watson Kernel Envelope + Trendlines with Breaks
    // =========================================================================
    function computeKernelBands(candles, opts = {}) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const rawMult = Number(opts.mult);
        const mult = (Number.isFinite(rawMult) && rawMult >= 1.0 && rawMult <= 5.0) ? rawMult : 2.8;
        const closes = candles.map(c => Number(c.close) || 0);
        const highs = candles.map(c => Number(c.high) || 0);
        const lows = candles.map(c => Number(c.low) || 0);

        // 1) Causal Endpoint Nadaraya-Watson Rational Quadratic Kernel (0% Lookahead, fixed 100-bar MAE window)
        const mid = computeCausalRqKernel(closes, 8, 8, 55);
        const absErr = closes.map((c, i) => Math.abs(c - (mid[i] || c)));
        const mae = computeSma(absErr, 100);
        const upper = new Array(n).fill(null);
        const lower = new Array(n).fill(null);
        const signals = [];

        for (let i = 20; i < n; i++) {
            // [v140 P1-06] Avoid single-bar absErr warmup spike while 100-bar MAE is still warming up (use rolling causal mean >= 20 bars)
            let curMae = mae[i];
            if (curMae == null) {
                let sErr = 0;
                for (let k = 0; k <= i; k++) sErr += absErr[k];
                curMae = sErr / (i + 1);
            }
            const e = curMae * mult;
            upper[i] = mid[i] + e;
            lower[i] = Math.max(1e-12, mid[i] * 1e-6, mid[i] - e);
            if (i >= 22 && upper[i - 1] != null && lower[i - 1] != null) {
                if (lows[i - 1] <= lower[i - 1] && closes[i] > lower[i] && closes[i] > candles[i].open) {
                    signals.push({ idx: i, time: candles[i].time, dir: 1, price: closes[i], label: '▲ 커널 과매도 반전' });
                } else if (highs[i - 1] >= upper[i - 1] && closes[i] < upper[i] && closes[i] < candles[i].open) {
                    signals.push({ idx: i, time: candles[i].time, dir: -1, price: closes[i], label: '▼ 커널 과열 반전' });
                }
            }
        }

        // 2) Trendlines with Breaks (LuxAlgo causal pivot + ATR/len slope)
        const tlLen = 14;
        const atr14 = computeAtr(candles, 14);
        const upperLine = new Array(n).fill(null);
        const lowerLine = new Array(n).fill(null);
        const upperResets = new Set();
        const lowerResets = new Set();
        const breaks = [];
        let upVal = null, upSlope = 0, upBroken = false;
        let dnVal = null, dnSlope = 0, dnBroken = false;

        for (let i = tlLen * 2; i < n; i++) {
            const p = i - tlLen;
            let isH = true, isL = true;
            for (let k = p - tlLen; k <= p + tlLen; k++) {
                if (k === p) continue;
                if (highs[k] >= highs[p]) isH = false;
                if (lows[k] <= lows[p]) isL = false;
                if (!isH && !isL) break;
            }
            const slp = (atr14[i] || closes[i] * 0.02) / tlLen;
            if (isH) {
                upSlope = slp;
                const nextUp = highs[p] - upSlope * tlLen;
                upVal = nextUp > 0 ? nextUp : null;
                upBroken = false;
                upperResets.add(i);
            } else if (upVal != null) {
                const nextUp = upVal - upSlope;
                upVal = nextUp > 0 ? nextUp : null;
            }
            if (isL) {
                dnSlope = slp;
                const nextDn = lows[p] + dnSlope * tlLen;
                dnVal = nextDn > 0 ? nextDn : null;
                dnBroken = false;
                lowerResets.add(i);
            } else if (dnVal != null) {
                const nextDn = dnVal + dnSlope;
                dnVal = nextDn > 0 ? nextDn : null;
            }
            upperLine[i] = upVal;
            lowerLine[i] = dnVal;

            if (!isH && upVal != null && !upBroken && closes[i] > upVal && upperLine[i - 1] != null && closes[i - 1] <= upperLine[i - 1]) {
                upBroken = true;
                breaks.push({ idx: i, time: candles[i].time, dir: 1, price: closes[i], label: 'B 추세돌파' });
            }
            if (!isL && dnVal != null && !dnBroken && closes[i] < dnVal && lowerLine[i - 1] != null && closes[i - 1] >= lowerLine[i - 1]) {
                dnBroken = true;
                breaks.push({ idx: i, time: candles[i].time, dir: -1, price: closes[i], label: 'B 추세이탈' });
            }
        }

        const lastClose = closes[n - 1];
        const lastMid = mid[n - 1];
        const lastUpper = upper[n - 1];
        const lastLower = lower[n - 1];
        const posLabel = lastUpper && lastClose >= lastUpper * 0.99 ? '상단 과열권'
            : (lastLower && lastClose <= lastLower * 1.01 ? '하단 과매도권' : (lastClose >= lastMid ? '중심 상단' : '중심 하단'));

        return {
            mult, mid, upper, lower, upperLine, lowerLine, upperResets, lowerResets,
            signals: signals.slice(-16),
            breaks: breaks.slice(-12),
            allEntrySignals: signals,
            lastClose, lastMid, lastUpper, lastLower, posLabel
        };
    }

    function drawKernelBandsOnCanvas(ctx, timeScale, series, W, H, rightX, candles, nw, opts = {}) {
        if (!nw || !candles.length) return;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const isOverseas = !!opts.isOverseas;
        const toX = (t) => { try { const x = timeScale.timeToCoordinate(t); return x != null && Number.isFinite(x) ? x : null; } catch (e) { return null; } };
        const toY = (p) => { try { const y = series.priceToCoordinate(p); return y != null && Number.isFinite(y) ? y : null; } catch (e) { return null; } };
        const invScale = isYAxisInverted(candles, toY);

        // 1) Shaded Non-Repainting Kernel Envelope
        const upPts = [], loPts = [];
        for (let i = 0; i < candles.length; i++) {
            if (nw.upper[i] == null || nw.lower[i] == null) continue;
            const x = toX(candles[i].time), yu = toY(nw.upper[i]), yl = toY(nw.lower[i]);
            if (x == null || yu == null || yl == null || x < 2 || x > rightX + 4) continue;
            upPts.push({ x, y: yu });
            loPts.push({ x, y: yl });
        }
        if (upPts.length >= 2) {
            ctx.save();
            ctx.fillStyle = isLight ? 'rgba(99, 102, 241, 0.07)' : 'rgba(129, 140, 248, 0.08)';
            ctx.beginPath();
            upPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
            for (let k = loPts.length - 1; k >= 0; k--) ctx.lineTo(loPts[k].x, loPts[k].y);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        drawCurve(ctx, candles, nw.upper, toX, toY, rightX, isLight ? '#e11d48' : '#fb7185', 1.5, []);
        drawCurve(ctx, candles, nw.lower, toX, toY, rightX, isLight ? '#059669' : '#34d399', 1.5, []);
        drawCurve(ctx, candles, nw.mid, toX, toY, rightX, isLight ? 'rgba(79,70,229,0.75)' : 'rgba(165,180,252,0.72)', 1.2, [4, 4]);

        // 2) Optional Trendlines with Breaks
        if (opts.showTrendlines !== false) {
            drawCurve(ctx, candles, nw.upperLine, toX, toY, rightX, 'rgba(244, 63, 94, 0.72)', 1.35, [6, 3], nw.upperResets);
            drawCurve(ctx, candles, nw.lowerLine, toX, toY, rightX, 'rgba(16, 185, 129, 0.72)', 1.35, [6, 3], nw.lowerResets);
            (nw.breaks || []).forEach(b => {
                const c = candles[b.idx];
                if (!c) return;
                const x = toX(b.time);
                const yLow = toY(c.low), yHigh = toY(c.high);
                const y = b.dir > 0 ? yLow : yHigh;
                if (x == null || y == null || x < 12 || x > rightX - 10) return;
                const inv = (yLow != null && yHigh != null && yLow !== yHigh) ? (yLow < yHigh) : invScale;
                const placeBelow = b.dir > 0 ? !inv : inv;
                const col = b.dir > 0 ? '#10b981' : '#ef4444';
                ctx.save();
                ctx.font = '800 9.5px Pretendard, sans-serif';
                const lbl = b.dir > 0 ? 'B↑' : 'B↓';
                const tw = Math.ceil(ctx.measureText(lbl).width) + 8;
                const bx = Math.max(6, Math.min(rightX - tw - 6, Math.round(x - tw / 2)));
                const by = placeBelow ? Math.min(H - 20, y + 10) : Math.max(6, y - 26);
                ctx.fillStyle = col;
                safeRoundRect(ctx, bx, by, tw, 15, 3);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(lbl, bx + 4, by + 8);
                ctx.restore();
            });
        }

        // 3) Envelope Mean-Reversion Triangles + Right-Edge Price Tags
        (nw.signals || []).forEach(s => {
            const c = candles[s.idx];
            if (!c) return;
            const x = toX(s.time);
            const yLow = toY(c.low), yHigh = toY(c.high);
            const y = s.dir > 0 ? yLow : yHigh;
            if (x == null || y == null || x < 12 || x > rightX - 10) return;
            const inv = (yLow != null && yHigh != null && yLow !== yHigh) ? (yLow < yHigh) : invScale;
            const placeBelow = s.dir > 0 ? !inv : inv;
            ctx.save();
            ctx.fillStyle = s.dir > 0 ? '#10b981' : '#ef4444';
            const ty = placeBelow ? Math.min(H - 12, y + 5) : Math.max(12, y - 5);
            ctx.beginPath();
            ctx.moveTo(x, ty);
            ctx.lineTo(x - 4.5, ty + (placeBelow ? 7 : -7));
            ctx.lineTo(x + 4.5, ty + (placeBelow ? 7 : -7));
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        });

        const placed = [];
        if (nw.lastUpper > 0) drawEdgePill(ctx, toY(nw.lastUpper), rightX, H, `NW상단 ${fmtPx(nw.lastUpper, isOverseas)}`, '#fb7185', isLight ? '#be123c' : 'rgba(136,19,55,0.90)', '#ffe4e6', placed);
        if (nw.lastLower > 0) drawEdgePill(ctx, toY(nw.lastLower), rightX, H, `NW하단 ${fmtPx(nw.lastLower, isOverseas)}`, '#34d399', isLight ? '#047857' : 'rgba(6,78,59,0.92)', '#a7f3d0', placed);
    }

    window.ChartTvLegends = {
        computeLorentzianML,
        drawLorentzianOnCanvas,
        computeWaveCipherQqe,
        renderCipherPanel,
        computeMultiDivergence,
        drawMultiDivOnCanvas,
        computeAlphaTrendPack,
        drawAlphaPackOnCanvas,
        computeKernelBands,
        drawKernelBandsOnCanvas
    };
})();
