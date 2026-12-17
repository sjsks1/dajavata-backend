/* =========================================================================
   DAJAVATA Chart Quant Lab (window.ChartQuantLab)
   100% Client-Side Pure-JS Technical & Quantitative Engines on Existing OHLCV
   (Zero API Keys · Zero AI Tokens · Zero Server Load · All ON/OFF Toggles)
   1. Minervini VCP (Volatility Contraction Pattern) & Stage 2 Trend Template
   2. William O'Neil Distribution Day (D) & Follow-Through Day (★ FTD)
   3. Stockbee Momentum Burst (MB) & Episodic Pivot (EP) + Historical 5D/20D Stats
   4. 4-Axis Observed Momentum & Trend Quality Scorecard (Neutral Observation)
   5. Time Machine Monte Carlo Bootstrap Simulator (3,000 paths from empirical returns)
   ========================================================================= */
(function () {
    'use strict';

    const PREF_KEY = 'dajavata_chart_quant_lab_v1';

    const state = {
        showVcp: false,
        showOneil: false,
        showStockbee: false,
        showScorecard: false,
        candles: [],
        stock: null,
        isOverseas: false,
        timeframe: '1D',
        vcp: null,
        oneil: null,
        stockbee: null,
        scorecard: null,
        redrawCallback: null,
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getTfMeta(tf) {
        const raw = String(tf || '1D').trim();
        if (raw === '1D' || raw === 'day' || raw === 'dayCandle' || raw === '1d') {
            return { code: '1D', isDaily: true, label: '일봉', unit: '일', barWord: '거래일' };
        }
        if (raw === '1W' || raw === 'week' || raw === 'weekCandle') {
            return { code: '1W', isDaily: false, label: '주봉', unit: '봉', barWord: '봉' };
        }
        if (raw === '1M' || raw === 'month' || raw === 'monthCandle') {
            return { code: '1M', isDaily: false, label: '월봉', unit: '봉', barWord: '봉' };
        }
        if (raw === '1Y' || raw === 'year') {
            return { code: '1Y', isDaily: false, label: '년봉', unit: '봉', barWord: '봉' };
        }
        if (/^\d+m$/i.test(raw)) {
            return { code: raw, isDaily: false, label: raw.replace(/m$/i, '분봉'), unit: '봉', barWord: '봉' };
        }
        if (/^\d+h$/i.test(raw)) {
            return { code: raw, isDaily: false, label: raw.replace(/h$/i, '시간봉'), unit: '봉', barWord: '봉' };
        }
        return { code: raw, isDaily: false, label: raw, unit: '봉', barWord: '봉' };
    }

    function fmtPx(v, isOverseas) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '-';
        if (isOverseas) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return Math.round(n).toLocaleString('ko-KR') + '원';
    }

    function formatCandleTime(t) {
        if (t == null) return '-';
        if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = t > 1e12 ? t : t * 1000;
            const kst = new Date(ms + 9 * 3600 * 1000);
            const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(kst.getUTCDate()).padStart(2, '0');
            const hh = String(kst.getUTCHours()).padStart(2, '0');
            const mi = String(kst.getUTCMinutes()).padStart(2, '0');
            return `${mm}-${dd} ${hh}:${mi} KST`;
        }
        if (typeof t === 'object' && t.year && t.month && t.day) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t);
    }

    let activeEscHandler = null;
    function closeAllModals() {
        const tm = document.getElementById('cql-tm-modal-overlay');
        if (tm) tm.remove();
        const gd = document.getElementById('cql-guide-modal-overlay');
        if (gd) gd.remove();
        if (activeEscHandler) {
            document.removeEventListener('keydown', activeEscHandler);
            activeEscHandler = null;
        }
    }

    function loadPrefs() {
        try {
            const raw = localStorage.getItem(PREF_KEY);
            if (!raw) return;
            const p = JSON.parse(raw);
            if (typeof p.showVcp === 'boolean') state.showVcp = p.showVcp;
            if (typeof p.showOneil === 'boolean') state.showOneil = p.showOneil;
            if (typeof p.showStockbee === 'boolean') state.showStockbee = p.showStockbee;
            if (typeof p.showScorecard === 'boolean') state.showScorecard = p.showScorecard;
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(PREF_KEY, JSON.stringify({
                showVcp: state.showVcp,
                showOneil: state.showOneil,
                showStockbee: state.showStockbee,
                showScorecard: state.showScorecard,
            }));
        } catch (e) {}
    }

    function smaAt(candles, idx, period) {
        if (idx < period - 1) return null;
        let sum = 0;
        for (let i = idx - period + 1; i <= idx; i++) sum += Number(candles[i].close) || 0;
        return sum / period;
    }

    function avgVolAt(candles, idx, period) {
        const start = Math.max(0, idx - period + 1);
        const cnt = idx - start + 1;
        if (cnt <= 0) return 0;
        let sum = 0;
        for (let i = start; i <= idx; i++) sum += Number(candles[i].volume) || 0;
        return sum / cnt;
    }

    function computeAtr(candles, period = 14) {
        if (!candles || candles.length < period + 2) return 0;
        let sum = 0;
        const start = candles.length - period;
        for (let i = start; i < candles.length; i++) {
            const c = candles[i];
            const prevC = candles[i - 1].close;
            const tr = Math.max(c.high - c.low, Math.abs(c.high - prevC), Math.abs(c.low - prevC));
            sum += tr;
        }
        return sum / period;
    }

    // =========================================================================
    // 1. Minervini VCP & Stage 2 Trend Template Engine
    // =========================================================================
    function computeVcp(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const lastIdx = n - 1;
        const last = candles[lastIdx];
        const close = Number(last.close) || 0;
        if (close <= 0) return null;

        const ma20 = smaAt(candles, lastIdx, 20);
        const ma50 = smaAt(candles, lastIdx, 50);
        const ma150 = smaAt(candles, lastIdx, 150);
        const ma200 = smaAt(candles, lastIdx, 200);
        const ma200Prev20 = n >= 220 ? smaAt(candles, lastIdx - 20, 200) : null;

        const look52 = candles.slice(Math.max(0, n - 252));
        let high52 = -Infinity, low52 = Infinity;
        for (const c of look52) {
            if (c.high > high52) high52 = c.high;
            if (c.low < low52) low52 = c.low;
        }

        const criteria = [
            { label: '종가 > 50일선', pass: ma50 ? close > ma50 : null },
            { label: '종가 > 150일선', pass: ma150 ? close > ma150 : null },
            { label: '종가 > 200일선', pass: ma200 ? close > ma200 : null },
            { label: '150일선 > 200일선', pass: (ma150 && ma200) ? ma150 > ma200 : null },
            { label: '200일선 우상향(20봉)', pass: (ma200 && ma200Prev20) ? ma200 > ma200Prev20 : null },
            { label: '50일선 > 150일선', pass: (ma50 && ma150) ? ma50 > ma150 : null },
            { label: '52주 저점 대비 +30%↑', pass: low52 > 0 ? close >= low52 * 1.30 : false },
            { label: '52주 고점 대비 -25% 이내', pass: high52 > 0 ? close >= high52 * 0.75 : false },
        ];
        const validCrit = criteria.filter((c) => c.pass !== null);
        const passCnt = validCrit.filter((c) => c.pass).length;
        const stage2Ratio = validCrit.length ? passCnt / validCrit.length : 0;

        // Detect tightening swing contractions over last ~100 bars
        const winLen = Math.min(110, n);
        const winStart = n - winLen;
        const contractions = [];
        // Partition the recent window into 3 sequential contraction bands (T1 -> T2 -> T3) anchored from the peak
        let peakIdx = winStart;
        for (let i = winStart; i < n - 6; i++) {
            if (candles[i].high >= candles[peakIdx].high) peakIdx = i;
        }
        const span = lastIdx - peakIdx;
        if (span >= 15) {
            const segCount = span >= 45 ? 3 : 2;
            const segLen = Math.floor(span / segCount);
            for (let s = 0; s < segCount; s++) {
                const sStart = peakIdx + s * segLen;
                const sEnd = (s === segCount - 1) ? lastIdx : Math.min(lastIdx, sStart + segLen);
                if (sEnd - sStart < 3) continue;
                let hi = -Infinity, lo = Infinity, hiIdx = sStart, loIdx = sStart;
                for (let k = sStart; k <= sEnd; k++) {
                    if (candles[k].high > hi) { hi = candles[k].high; hiIdx = k; }
                    if (candles[k].low < lo) { lo = candles[k].low; loIdx = k; }
                }
                if (hi > 0 && lo > 0 && hi >= lo) {
                    const depthPct = ((hi - lo) / hi) * 100.0;
                    contractions.push({
                        label: `T${s + 1}`,
                        startTime: candles[sStart].time,
                        endTime: candles[sEnd].time,
                        high: hi,
                        low: lo,
                        depthPct: Number(depthPct.toFixed(1)),
                    });
                }
            }
        }

        let isTightening = false;
        if (contractions.length >= 2) {
            const firstD = contractions[0].depthPct;
            const lastD = contractions[contractions.length - 1].depthPct;
            isTightening = (lastD < firstD * 0.85) && lastD <= 14.0;
        }

        // Volume Dry-Up check (last 5 bars avg vs 50-bar avg)
        const v5 = avgVolAt(candles, lastIdx, 5);
        const v50 = avgVolAt(candles, lastIdx, Math.min(50, n));
        const volDryRatio = v50 > 0 ? Number((v5 / v50).toFixed(2)) : 1.0;
        const isVolDry = volDryRatio <= 0.78;

        // Pivot breakout price = highest high of the tightest/latest contraction
        const latestBox = contractions.length ? contractions[contractions.length - 1] : null;
        const pivotPrice = latestBox ? latestBox.high : high52;
        const distPivotPct = pivotPrice > 0 ? Number(((close - pivotPrice) / pivotPrice * 100.0).toFixed(1)) : 0;

        let grade = '관망/형성 전';
        if (stage2Ratio >= 0.75 && isTightening && isVolDry) grade = 'A급 VCP 수축';
        else if (stage2Ratio >= 0.75 && isTightening) grade = 'Stage 2 수축 진행';
        else if (stage2Ratio >= 0.75) grade = 'Stage 2 상승추세';
        else if (isTightening) grade = '바닥 변동성 수축';

        return {
            passCnt,
            totalCrit: validCrit.length,
            grade,
            isTightening,
            isVolDry,
            volDryRatio,
            pivotPrice,
            distPivotPct,
            contractions,
            ma20,
            ma50,
            high52,
            low52,
        };
    }

    // =========================================================================
    // 2. William O'Neil Distribution Days (D) & Follow-Through Days (★ FTD)
    // =========================================================================
    function computeOneil(candles, isDaily = true) {
        if (!Array.isArray(candles) || candles.length < 25) return null;
        const n = candles.length;
        const distDays = [];
        const ftdDays = [];

        // Distribution days over last 60 bars (count active within last 25 sessions)
        const scanStart = Math.max(1, n - 80);
        for (let i = scanStart; i < n; i++) {
            const c = candles[i];
            const prev = candles[i - 1];
            if (!prev || prev.close <= 0) continue;
            const pct = ((c.close - prev.close) / prev.close) * 100.0;
            if (pct <= -0.20 && c.volume > prev.volume && prev.volume > 0) {
                distDays.push({
                    idx: i,
                    time: c.time,
                    high: c.high,
                    low: c.low,
                    pct: Number(pct.toFixed(2)),
                    recent25: i >= n - 25,
                });
            }
        }

        // Follow-Through Day (FTD) detection across last 180 bars
        const ftdStart = Math.max(15, n - 180);
        let rallyDay = 0;
        let rallyLow = Infinity;
        for (let i = ftdStart; i < n; i++) {
            const c = candles[i];
            const prev = candles[i - 1];
            if (!prev || prev.close <= 0) continue;
            const pct = ((c.close - prev.close) / prev.close) * 100.0;

            // Check if in a >= 3% pullback from recent 15-bar high
            let hi15 = -Infinity;
            for (let k = Math.max(0, i - 15); k < i; k++) {
                if (candles[k].high > hi15) hi15 = candles[k].high;
            }
            const ddFromHi = hi15 > 0 ? ((c.low - hi15) / hi15) * 100.0 : 0;

            if (rallyDay === 0) {
                const rng = Math.max(1e-9, c.high - c.low);
                const upperHalf = (c.close - c.low) / rng >= 0.5;
                if (ddFromHi <= -3.0 && (pct > 0 || upperHalf)) {
                    rallyDay = 1;
                    rallyLow = Math.min(c.low, prev.low);
                }
            } else {
                if (c.low < rallyLow) {
                    // Undercut reset
                    rallyDay = 0;
                    rallyLow = Infinity;
                } else {
                    rallyDay += 1;
                    if (rallyDay >= 4 && rallyDay <= 10 && pct >= 1.5 && c.volume > prev.volume && prev.volume > 0) {
                        ftdDays.push({
                            idx: i,
                            time: c.time,
                            low: c.low,
                            high: c.high,
                            pct: Number(pct.toFixed(2)),
                            dayNum: rallyDay,
                        });
                        rallyDay = 0;
                        rallyLow = Infinity;
                    } else if (rallyDay > 10) {
                        rallyDay = 0;
                        rallyLow = Infinity;
                    }
                }
            }
        }

        const activeDist25 = distDays.filter((d) => d.recent25).length;
        const unit = isDaily ? '일' : '봉';
        let status = '안정 (매물 분산 적음)';
        let tone = 'ok';
        if (activeDist25 >= 5) { status = `고점 분배 주의 (5${unit}↑)`; tone = 'risk'; }
        else if (activeDist25 >= 3) { status = `분배 경계 (3~4${unit})`; tone = 'warn'; }

        return {
            activeDist25,
            status,
            tone,
            distDays: distDays.slice(-18),
            ftdDays: ftdDays.slice(-8),
            latestFtd: ftdDays.length ? ftdDays[ftdDays.length - 1] : null,
        };
    }

    // =========================================================================
    // 3. Stockbee Momentum Burst (MB) & Episodic Pivot (EP) + Historical Stats
    // =========================================================================
    function computeStockbee(candles) {
        if (!Array.isArray(candles) || candles.length < 25) return null;
        const n = candles.length;
        const events = [];

        for (let i = 20; i < n; i++) {
            const c = candles[i];
            const prev = candles[i - 1];
            if (!prev || prev.close <= 0) continue;
            const pct = ((c.close - prev.close) / prev.close) * 100.0;
            const gapPct = ((c.open - prev.close) / prev.close) * 100.0;
            const avgV = avgVolAt(candles, i - 1, 20);
            const volRatio = avgV > 0 ? c.volume / avgV : 1.0;
            const rng = Math.max(1e-9, c.high - c.low);
            const closePos = (c.close - c.low) / rng;

            // Prior 10-day tight range check for EP
            let hi10 = -Infinity, lo10 = Infinity;
            for (let k = i - 10; k < i; k++) {
                if (candles[k].high > hi10) hi10 = candles[k].high;
                if (candles[k].low < lo10) lo10 = candles[k].low;
            }
            const priorRangePct = lo10 > 0 ? ((hi10 - lo10) / lo10) * 100.0 : 99;

            let type = null;
            if ((gapPct >= 3.0 || (pct >= 6.0 && priorRangePct <= 14.0)) && volRatio >= 1.9 && pct >= 3.0) {
                type = 'EP';
            } else if (pct >= 4.0 && volRatio >= 1.35 && closePos >= 0.65) {
                type = 'MB';
            }

            if (type) {
                const fwd5 = (i + 5 < n && c.close > 0) ? ((candles[i + 5].close - c.close) / c.close) * 100.0 : null;
                const fwd20 = (i + 20 < n && c.close > 0) ? ((candles[i + 20].close - c.close) / c.close) * 100.0 : null;
                events.push({
                    idx: i,
                    time: c.time,
                    type,
                    high: c.high,
                    low: c.low,
                    pct: Number(pct.toFixed(1)),
                    volRatio: Number(volRatio.toFixed(1)),
                    fwd5,
                    fwd20,
                });
            }
        }

        const f5 = events.map((e) => e.fwd5).filter((v) => v !== null);
        const f20 = events.map((e) => e.fwd20).filter((v) => v !== null);
        const avg5 = f5.length ? Number((f5.reduce((a, b) => a + b, 0) / f5.length).toFixed(2)) : null;
        const win5 = f5.length ? Math.round((f5.filter((v) => v > 0).length / f5.length) * 100) : null;
        const avg20 = f20.length ? Number((f20.reduce((a, b) => a + b, 0) / f20.length).toFixed(2)) : null;
        const win20 = f20.length ? Math.round((f20.filter((v) => v > 0).length / f20.length) * 100) : null;

        return {
            totalCount: events.length,
            mbCount: events.filter((e) => e.type === 'MB').length,
            epCount: events.filter((e) => e.type === 'EP').length,
            avg5,
            win5,
            avg20,
            win20,
            events: events.slice(-28),
        };
    }

    // =========================================================================
    // 4. 4-Axis Observed Momentum & Trend Quality Scorecard (AlphaGBM Neutral)
    // =========================================================================
    function computeScorecard(candles, vcp, oneil) {
        if (!Array.isArray(candles) || candles.length < 25) return null;
        const n = candles.length;
        const lastIdx = n - 1;
        const last = candles[lastIdx];
        const close = Number(last.close) || 0;
        if (close <= 0) return null;

        const ma20 = smaAt(candles, lastIdx, 20) || close;
        const ma50 = smaAt(candles, lastIdx, Math.min(50, n)) || close;
        const ma20Prev = n >= 30 ? (smaAt(candles, lastIdx - 10, 20) || ma20) : ma20;

        // Axis 1: Trend Structure (0~25)
        let trend = 5;
        if (close > ma20) trend += 7;
        if (close > ma50) trend += 6;
        if (ma20 > ma50) trend += 4;
        if (ma20 > ma20Prev) trend += 3;
        trend = Math.min(25, Math.max(0, Math.round(trend)));

        // Axis 2: Confirmation / Breakout proximity (0~25)
        const hi20 = Math.max(...candles.slice(Math.max(0, n - 20)).map((c) => c.high));
        const nearHi20 = hi20 > 0 ? close / hi20 : 0.9;
        let confirm = Math.round(Math.max(0, Math.min(18, (nearHi20 - 0.82) / 0.18 * 18)));
        if (vcp && vcp.isTightening) confirm += 4;
        if (oneil && oneil.activeDist25 <= 2) confirm += 3;
        confirm = Math.min(25, Math.max(0, confirm));

        // Axis 3: Risk & Extension Control (0~25)
        const atr = computeAtr(candles, 14);
        const atrPct = close > 0 ? (atr / close) * 100.0 : 3.0;
        const extFrom50 = ma50 > 0 ? Math.abs((close - ma50) / ma50 * 100.0) : 0;
        let risk = 25;
        if (atrPct > 6.0) risk -= 8;
        else if (atrPct > 4.0) risk -= 4;
        if (extFrom50 > 22) risk -= 9;
        else if (extFrom50 > 12) risk -= 4;
        if (oneil && oneil.activeDist25 >= 5) risk -= 5;
        risk = Math.min(25, Math.max(2, Math.round(risk)));

        // Axis 4: Volume Participation (0~25)
        const v10 = avgVolAt(candles, lastIdx, 10);
        const v50 = avgVolAt(candles, lastIdx, Math.min(50, n));
        let upVol = 0, downVol = 0;
        for (let i = Math.max(1, n - 15); i < n; i++) {
            if (candles[i].close >= candles[i - 1].close) upVol += Number(candles[i].volume) || 0;
            else downVol += Number(candles[i].volume) || 0;
        }
        const upVolShare = (upVol + downVol) > 0 ? upVol / (upVol + downVol) : 0.5;
        let part = Math.round(upVolShare * 18);
        if (v50 > 0 && v10 >= v50 * 0.9) part += 7;
        else if (v50 > 0 && v10 >= v50 * 0.65) part += 4;
        part = Math.min(25, Math.max(0, part));

        const total = trend + confirm + risk + part;
        return {
            total,
            atr,
            atrPct: Number(atrPct.toFixed(2)),
            extFrom50: Number(((close - ma50) / ma50 * 100.0).toFixed(1)),
            axes: [
                { key: '추세 구조', val: trend, max: 25, color: '#38bdf8' },
                { key: '돌파 확인', val: confirm, max: 25, color: '#10b981' },
                { key: '변동성 안정', val: risk, max: 25, color: '#a78bfa' },
                { key: '수급 참여도', val: part, max: 25, color: '#fbbf24' },
            ],
        };
    }

    // =========================================================================
    // Canvas Overlay Drawing (Hooks cleanly into chart_scanner.js redrawDrawings)
    // =========================================================================
    function drawPill(ctx, text, x, y, bg, border, fg) {
        ctx.save();
        ctx.font = 'bold 10px Pretendard Variable, sans-serif';
        const w = ctx.measureText(text).width + 10;
        const h = 16;
        const rx = x - w / 2;
        const ry = y - h / 2;
        ctx.fillStyle = bg;
        ctx.fillRect(rx, ry, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1;
        ctx.strokeRect(rx, ry, w, h);
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y);
        ctx.restore();
    }

    function drawOnCanvas(ctx, chart, series) {
        if (!ctx || !chart || !series) return;
        const timeScale = chart.timeScale();
        const W = ctx.canvas.width || 900;
        const H = ctx.canvas.height || 500;
        const rightX = W - 64;

        // 1. Minervini VCP Contraction Boxes + Pivot Line
        if (state.showVcp && state.vcp) {
            const v = state.vcp;
            const palette = [
                { fill: 'rgba(56, 189, 248, 0.08)', stroke: '#38bdf8' },
                { fill: 'rgba(16, 185, 129, 0.11)', stroke: '#10b981' },
                { fill: 'rgba(250, 204, 21, 0.14)', stroke: '#facc15' },
            ];
            (v.contractions || []).forEach((box, idx) => {
                const x1 = timeScale.timeToCoordinate(box.startTime);
                const x2 = timeScale.timeToCoordinate(box.endTime);
                const y1 = series.priceToCoordinate(box.high);
                const y2 = series.priceToCoordinate(box.low);
                if (x1 == null || x2 == null || y1 == null || y2 == null) return;
                if ([x1, x2, y1, y2].some((vNum) => isNaN(vNum))) return;
                const col = palette[idx % palette.length];
                const left = Math.max(40, Math.min(x1, x2));
                const width = Math.max(8, Math.abs(x2 - x1));
                const top = Math.min(y1, y2);
                const height = Math.max(4, Math.abs(y2 - y1));
                if (top > H + 10 || top + height < -10) return;

                ctx.save();
                ctx.fillStyle = col.fill;
                ctx.fillRect(left, top, width, height);
                ctx.strokeStyle = col.stroke;
                ctx.lineWidth = 1.25;
                ctx.setLineDash([4, 3]);
                ctx.strokeRect(left, top, width, height);
                ctx.setLineDash([]);
                ctx.restore();

                drawPill(ctx, `${box.label} -${box.depthPct}%`, left + width / 2, Math.max(14, top - 10), 'rgba(15,23,42,0.9)', col.stroke, col.stroke);
            });

            // Pivot Breakout Dashed Line
            if (v.pivotPrice) {
                const yPiv = series.priceToCoordinate(v.pivotPrice);
                if (yPiv !== null && !isNaN(yPiv) && yPiv > 4 && yPiv < H - 4) {
                    ctx.save();
                    ctx.strokeStyle = '#10b981';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([6, 4]);
                    ctx.beginPath();
                    ctx.moveTo(46, yPiv);
                    ctx.lineTo(rightX, yPiv);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.restore();
                    drawPill(ctx, `VCP Pivot ${fmtPx(v.pivotPrice, state.isOverseas)}`, rightX - 64, yPiv - 11, 'rgba(6,78,59,0.95)', '#10b981', '#a7f3d0');
                }
            }
        }

        // 2. William O'Neil Distribution Days (D) & Follow-Through Days (★ FTD)
        if (state.showOneil && state.oneil) {
            (state.oneil.distDays || []).forEach((d) => {
                const x = timeScale.timeToCoordinate(d.time);
                const y = series.priceToCoordinate(d.high);
                if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
                const bg = d.recent25 ? 'rgba(185, 28, 28, 0.92)' : 'rgba(100, 116, 139, 0.72)';
                const br = d.recent25 ? '#f87171' : '#94a3b8';
                drawPill(ctx, 'D', x, Math.max(12, y - 14), bg, br, '#ffffff');
            });
            (state.oneil.ftdDays || []).forEach((f) => {
                const x = timeScale.timeToCoordinate(f.time);
                const y = series.priceToCoordinate(f.low);
                if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
                drawPill(ctx, `★ FTD`, x, Math.min(H - 12, y + 16), 'rgba(6, 78, 59, 0.94)', '#fbbf24', '#fde047');
            });
        }

        // 3. Stockbee Momentum Burst (MB) & Episodic Pivot (EP)
        if (state.showStockbee && state.stockbee) {
            const ftdTimes = new Set(
                (state.showOneil && state.oneil && Array.isArray(state.oneil.ftdDays))
                    ? state.oneil.ftdDays.map((f) => String(f.time))
                    : []
            );
            (state.stockbee.events || []).forEach((ev) => {
                const x = timeScale.timeToCoordinate(ev.time);
                const y = series.priceToCoordinate(ev.low);
                if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
                const isEp = ev.type === 'EP';
                const yOffset = ftdTimes.has(String(ev.time)) ? 34 : 16;
                drawPill(
                    ctx,
                    isEp ? `⚡EP` : `🚀MB`,
                    x,
                    Math.min(H - 12, y + yOffset),
                    isEp ? 'rgba(124, 58, 237, 0.92)' : 'rgba(2, 132, 199, 0.92)',
                    isEp ? '#c4b5fd' : '#7dd3fc',
                    '#ffffff'
                );
            });
        }
    }

    // =========================================================================
    // Compact Quant Lab Summary Strip (Visible only when any of the 4 toggles is ON)
    // =========================================================================
    function renderSummaryBar() {
        const bar = document.getElementById('cs-quant-lab-bar');
        if (!bar) return;

        const anyOn = state.showVcp || state.showOneil || state.showStockbee || state.showScorecard;
        if (!anyOn || !state.candles.length) {
            bar.style.display = 'none';
            bar.innerHTML = '';
            return;
        }
        bar.style.display = 'flex';

        const tfMeta = getTfMeta(state.timeframe);
        const unit = tfMeta.unit;
        const parts = [];
        if (!tfMeta.isDaily) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn">
                    <strong>ℹ️ ${esc(tfMeta.label)} 기준</strong>
                    <span>일봉 기준 권장 · 현재 ${esc(tfMeta.label)} 단위 계산</span>
                </div>
            `);
        }
        if (state.showVcp && state.vcp) {
            const v = state.vcp;
            const cStr = v.contractions.length ? v.contractions.map((c) => `${c.label} -${c.depthPct}%`).join(' → ') : '수축 탐색 중';
            parts.push(`
                <div class="cql-chip cql-vcp">
                    <strong>📐 VCP</strong>
                    <span>${esc(v.grade)} (Stage2 ${v.passCnt}/${v.totalCrit})</span>
                    <span class="cql-sub">${esc(cStr)} · 거래량비 ${v.volDryRatio}x${v.isVolDry ? '(고갈)' : ''} · 피벗 ${esc(fmtPx(v.pivotPrice, state.isOverseas))} (${v.distPivotPct > 0 ? '+' : ''}${v.distPivotPct}%)</span>
                </div>
            `);
        }
        if (state.showOneil && state.oneil) {
            const o = state.oneil;
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-${esc(o.tone)}">
                    <strong>🛡️ 오닐 분배·FTD</strong>
                    <span>${tfMeta.isDaily ? '25일 분배일' : '25봉 분배봉'} ${o.activeDist25}회 (${esc(o.status)})</span>
                    <span class="cql-sub">${o.latestFtd ? `최근 FTD: ${esc(formatCandleTime(o.latestFtd.time))} (+${o.latestFtd.pct}%)` : '최근 180봉 FTD 미탐지'}</span>
                </div>
            `);
        }
        if (state.showStockbee && state.stockbee) {
            const s = state.stockbee;
            const stat5 = s.avg5 !== null ? `5${unit}평균 ${s.avg5 > 0 ? '+' : ''}${s.avg5}% (상승 ${s.win5}%)` : '표본 부족';
            const stat20 = s.avg20 !== null ? `20${unit}평균 ${s.avg20 > 0 ? '+' : ''}${s.avg20}% (상승 ${s.win20}%)` : '';
            parts.push(`
                <div class="cql-chip cql-stockbee">
                    <strong>🚀 Stockbee MB·EP</strong>
                    <span>총 ${s.totalCount}회 (MB ${s.mbCount} · EP ${s.epCount})</span>
                    <span class="cql-sub">과거 성과: ${esc(stat5)}${stat20 ? ` · ${esc(stat20)}` : ''}</span>
                </div>
            `);
        }
        if (state.showScorecard && state.scorecard) {
            const sc = state.scorecard;
            const barsHtml = sc.axes.map((ax) => `
                <span class="cql-axis-mini" title="${esc(ax.key)} ${ax.val}/${ax.max}">
                    <span>${esc(ax.key)} <b>${ax.val}</b></span>
                    <span class="cql-axis-track"><span style="width:${Math.round(ax.val / ax.max * 100)}%; background:${ax.color};"></span></span>
                </span>
            `).join('');
            parts.push(`
                <div class="cql-chip cql-score">
                    <strong>📊 4축 관측 스코어 ${sc.total}/100</strong>
                    <span class="cql-axes-wrap">${barsHtml}</span>
                    <span class="cql-sub">ATR ${sc.atrPct}% · ${tfMeta.isDaily ? '50일선' : '50봉선'} 이격 ${sc.extFrom50 > 0 ? '+' : ''}${sc.extFrom50}%</span>
                </div>
            `);
        }
        const metricCount = (state.showVcp && state.vcp ? 1 : 0)
            + (state.showOneil && state.oneil ? 1 : 0)
            + (state.showStockbee && state.stockbee ? 1 : 0)
            + (state.showScorecard && state.scorecard ? 1 : 0);
        if (metricCount === 0) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn">
                    <strong>ℹ️ 캔들 표본 부족</strong>
                    <span>퀀트 랩 계산에는 최소 25봉 이상이 필요합니다 (현재 ${state.candles.length}봉)</span>
                </div>
            `);
        }
        bar.innerHTML = parts.join('');
    }

    // =========================================================================
    // 5. Time Machine Monte Carlo Bootstrap Simulator Modal
    // =========================================================================
    function runBootstrapSimulation(candles, entry, stop, target, horizonDays, paths) {
        const recent = candles.slice(Math.max(0, candles.length - 250));
        const dailyRets = [];
        for (let i = 1; i < recent.length; i++) {
            const prevC = Number(recent[i - 1].close);
            const cur = recent[i];
            if (prevC > 0 && cur.close > 0) {
                dailyRets.push({
                    cRet: (cur.close - prevC) / prevC,
                    hRet: (cur.high - prevC) / prevC,
                    lRet: (cur.low - prevC) / prevC,
                });
            }
        }
        if (dailyRets.length < 15 || entry <= 0 || stop <= 0 || target <= 0 || stop >= entry || target <= entry) {
            return null;
        }

        const riskUnit = entry - stop;
        const rewardUnit = target - entry;
        const rrRatio = rewardUnit / riskUnit;
        let hitTarget = 0, hitStop = 0, neither = 0;
        let sumR = 0;
        const terminalRets = [];
        const retLen = dailyRets.length;

        for (let p = 0; p < paths; p++) {
            let px = entry;
            let outcome = 0; // 1 target, -1 stop, 0 neither
            for (let d = 0; d < horizonDays; d++) {
                const sample = dailyRets[Math.floor(Math.random() * retLen)];
                const barLow = px * (1 + sample.lRet);
                const barHigh = px * (1 + sample.hRet);
                // Conservative ordering: if stop touched in same bar, count stop first
                if (barLow <= stop) {
                    outcome = -1;
                    px = stop;
                    break;
                }
                if (barHigh >= target) {
                    outcome = 1;
                    px = target;
                    break;
                }
                px = Math.max(0.0001, px * (1 + sample.cRet));
            }
            if (outcome === 1) { hitTarget++; sumR += rrRatio; }
            else if (outcome === -1) { hitStop++; sumR -= 1.0; }
            else { neither++; sumR += (px - entry) / riskUnit; }
            terminalRets.push(((px - entry) / entry) * 100.0);
        }

        terminalRets.sort((a, b) => a - b);
        const p25 = terminalRets[Math.floor(paths * 0.25)];
        const p50 = terminalRets[Math.floor(paths * 0.50)];
        const p75 = terminalRets[Math.floor(paths * 0.75)];

        return {
            sampleDays: dailyRets.length,
            paths,
            horizonDays,
            rrRatio: Number(rrRatio.toFixed(2)),
            targetPct: Number((hitTarget / paths * 100).toFixed(1)),
            stopPct: Number((hitStop / paths * 100).toFixed(1)),
            neitherPct: Number((neither / paths * 100).toFixed(1)),
            expectancyR: Number((sumR / paths).toFixed(2)),
            p25: Number(p25.toFixed(1)),
            p50: Number(p50.toFixed(1)),
            p75: Number(p75.toFixed(1)),
        };
    }

    function openGuideModal() {
        closeAllModals();
        const overlay = document.createElement('div');
        overlay.id = 'cql-guide-modal-overlay';
        overlay.className = 'cql-modal-overlay';
        overlay.innerHTML = `
            <div class="cql-modal cql-guide-modal" role="dialog" aria-modal="true" aria-label="차트 퀀트 랩 지표 해석 가이드">
                <div class="cql-modal-head">
                    <div>
                        <h3>❓ AI 차트 퀀트 랩 5대 지표 가이드</h3>
                        <p>모든 연산은 추가 API·AI 토큰 없이 현재 차트의 실제 캔들(OHLCV)만으로 브라우저에서 즉시 계산됩니다.</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cql-guide-close" aria-label="닫기">×</button>
                </div>
                <div class="cql-guide-list">
                    <div class="cql-guide-item">
                        <strong>📐 마크 미너비니 VCP &amp; Stage 2 추세</strong>
                        <p>이동평균선 정배열·52주 고저 위치 등 8대 추세 조건과 최근 변동성 수축 구간(T1→T2→T3), 거래량 고갈 여부, 직전 수축 고점 피벗선을 표시합니다. (일봉 기준 권장)</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🛡️ 윌리엄 오닐 분배일(D) &amp; 바닥 확인일(★ FTD)</strong>
                        <p>전일 대비 -0.2% 이상 하락하며 거래량이 증가한 날을 분배일(D)로 카운트(최근 25봉 5회 이상 시 경계)하고, 조정 후 4~10봉 내 거래량 동반 +1.5%↑ 반등일을 ★ FTD로 포착합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🚀 Stockbee 모멘텀 버스트(MB) &amp; 에피소딕 피벗(EP)</strong>
                        <p>거래량 급증 +4%↑ 장대양봉(MB)과 대량거래 갭/박스권 돌파(EP)를 마커로 표시하고, 해당 종목 과거 전체 캔들에서 신호 이후 5봉·20봉 평균 수익률 및 상승 비율을 집계합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>📊 4축 정량 관측 스코어 (100점)</strong>
                        <p>추세 구조·돌파 확인·변동성 안정·수급 참여도(각 25점)와 ATR%·50선 이격도를 중립적으로 수치화합니다. 매수/매도 신호가 아닌 현재 차트 상태의 정량 요약입니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>⏱️ 타임머신 몬테카를로 시뮬레이터</strong>
                        <p>해당 종목의 실제 최근 변동성 분포에서 3,000회 무작위 경로를 추출해 지정한 손절가 vs 목표가의 선도달 비율과 기대 R값을 통계적으로 검증하며, 트레이더 룸 리스크 계산기로 1클릭 연동됩니다.</p>
                    </div>
                </div>
                <div class="cql-tm-footer">
                    <span class="cql-disclaimer">※ 모든 지표는 과거 가격·거래량 기반 객관적 관찰 도구이며, 투자 판단의 책임은 이용자 본인에게 있습니다.</span>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        overlay.querySelector('#cql-guide-close').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        activeEscHandler = (e) => { if (e.key === 'Escape') closeAllModals(); };
        document.addEventListener('keydown', activeEscHandler);
    }

    function openTimeMachineModal() {
        if (!state.candles || state.candles.length < 25) {
            alert('시뮬레이션에 필요한 캔들 데이터가 아직 불러와지지 않았습니다.');
            return;
        }
        closeAllModals();

        const lastClose = Number(state.candles[state.candles.length - 1].close) || 0;
        const atr = computeAtr(state.candles, 14) || (lastClose * 0.025);
        const roundPx = (v) => state.isOverseas ? Number(v.toFixed(2)) : Math.round(v);

        const defEntry = roundPx(lastClose);
        const defStop = roundPx(Math.max(lastClose * 0.5, lastClose - atr * 1.5));
        const defTarget = roundPx(lastClose + atr * 3.0);
        const stockName = (state.stock && (state.stock.name || state.stock.code)) || '현재 종목';
        const stockCode = (state.stock && state.stock.code) || '';
        const tfMeta = getTfMeta(state.timeframe);
        const tfVolText = tfMeta.isDaily ? '일별' : tfMeta.label;
        const tfBarUnit = tfMeta.barWord;
        const tfSubDesc = tfMeta.isDaily
            ? `${esc(stockName)} (${esc(stockCode)}) 실제 최근 일별 변동성 기반 3,000회 부트스트랩 검증`
            : `${esc(stockName)} (${esc(stockCode)}) 현재 ${esc(tfMeta.label)} 변동성 기반 3,000회 부트스트랩 검증 (일봉 기준 권장)`;

        const overlay = document.createElement('div');
        overlay.id = 'cql-tm-modal-overlay';
        overlay.className = 'cql-modal-overlay';
        overlay.innerHTML = `
            <div class="cql-modal" role="dialog" aria-modal="true" aria-label="타임머신 몬테카를로 시뮬레이터">
                <div class="cql-modal-head">
                    <div>
                        <h3>⏱️ 타임머신 몬테카를로 시뮬레이터</h3>
                        <p>${tfSubDesc}</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cql-tm-close" aria-label="닫기">×</button>
                </div>
                <div class="cql-tm-form">
                    <label><span>진입 기준가</span><input type="number" step="any" id="cql-in-entry" value="${defEntry}"></label>
                    <label><span>손절 기준가</span><input type="number" step="any" id="cql-in-stop" value="${defStop}"></label>
                    <label><span>목표 기준가</span><input type="number" step="any" id="cql-in-target" value="${defTarget}"></label>
                    <label><span>검증 기간</span>
                        <select id="cql-in-days">
                            <option value="20">${tfMeta.isDaily ? '20거래일 (약 1개월)' : `20봉 (${esc(tfMeta.label)})`}</option>
                            <option value="40" selected>${tfMeta.isDaily ? '40거래일 (약 2개월)' : `40봉 (${esc(tfMeta.label)})`}</option>
                            <option value="60">${tfMeta.isDaily ? '60거래일 (약 3개월)' : `60봉 (${esc(tfMeta.label)})`}</option>
                        </select>
                    </label>
                </div>
                <div id="cql-tm-rr-preview" class="cql-tm-rr-preview"></div>
                <div class="cql-tm-presets">
                    <button type="button" class="cql-mini-btn" id="cql-preset-atr">ATR 1.5x / 3.0x 기본값</button>
                    ${state.vcp && state.vcp.pivotPrice ? `<button type="button" class="cql-mini-btn" id="cql-preset-vcp">VCP 피벗 기준 (${esc(fmtPx(state.vcp.pivotPrice, state.isOverseas))})</button>` : ''}
                    <button type="button" class="cql-mini-btn primary" id="cql-run-sim">▶ 3,000회 시뮬레이션 실행</button>
                </div>
                <div id="cql-tm-result" class="cql-tm-result"></div>
                <div class="cql-tm-footer">
                    <button type="button" class="cql-mini-btn" id="cql-send-calc">🧮 트레이더 룸 리스크 계산기로 넘기기 →</button>
                    <span class="cql-disclaimer">※ 과거 ${esc(tfVolText)} 변동성 분포 기반 통계 시뮬레이션이며, 미래 수익을 보장하거나 매수·매도를 권유하지 않습니다.</span>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const renderSim = () => {
            const entry = Number(document.getElementById('cql-in-entry').value);
            const stop = Number(document.getElementById('cql-in-stop').value);
            const target = Number(document.getElementById('cql-in-target').value);
            const days = Number(document.getElementById('cql-in-days').value) || 40;
            const resEl = document.getElementById('cql-tm-result');
            if (!resEl) return;

            if (!(stop > 0 && entry > stop && target > entry)) {
                resEl.innerHTML = `<div class="cql-tm-err">손절가 &lt; 진입가 &lt; 목표가 순서로 양수 가격을 입력해 주세요.</div>`;
                return;
            }
            const res = runBootstrapSimulation(state.candles, entry, stop, target, days, 3000);
            if (!res) {
                resEl.innerHTML = `<div class="cql-tm-err">캔들 표본이 부족해 시뮬레이션을 실행할 수 없습니다.</div>`;
                return;
            }
            const riskPct = (((entry - stop) / entry) * 100).toFixed(1);
            const rewPct = (((target - entry) / entry) * 100).toFixed(1);
            resEl.innerHTML = `
                <div class="cql-tm-kpis">
                    <div class="cql-tm-kpi ok"><span>목표가 선도달</span><strong>${res.targetPct}%</strong><small>+${rewPct}% 도달</small></div>
                    <div class="cql-tm-kpi risk"><span>손절가 선도달</span><strong>${res.stopPct}%</strong><small>-${riskPct}% 터치</small></div>
                    <div class="cql-tm-kpi muted"><span>기간 내 미도달</span><strong>${res.neitherPct}%</strong><small>${res.horizonDays}${esc(tfBarUnit)} 종료</small></div>
                    <div class="cql-tm-kpi cyan"><span>기대 R값 / 손익비</span><strong>${res.expectancyR > 0 ? '+' : ''}${res.expectancyR}R</strong><small>손익비 ${res.rrRatio} : 1</small></div>
                </div>
                <div class="cql-tm-bar" aria-label="시뮬레이션 도달 비율">
                    <div style="width:${res.targetPct}%; background:#10b981;" title="목표가 선도달 ${res.targetPct}%"></div>
                    <div style="width:${res.neitherPct}%; background:#64748b;" title="미도달 ${res.neitherPct}%"></div>
                    <div style="width:${res.stopPct}%; background:#ef4444;" title="손절가 선도달 ${res.stopPct}%"></div>
                </div>
                <div class="cql-tm-meta">
                    표본: 최근 <b>${res.sampleDays}${esc(tfBarUnit)}</b> 실제 ${esc(tfVolText)} 변동성 × <b>${res.paths.toLocaleString()}회</b> 반복 ·
                    종료 시점 수익률 사분위: 하위 25% <b>${res.p25 > 0 ? '+' : ''}${res.p25}%</b> | 중앙값 <b>${res.p50 > 0 ? '+' : ''}${res.p50}%</b> | 상위 25% <b>${res.p75 > 0 ? '+' : ''}${res.p75}%</b>
                </div>
            `;
        };

        const updateRrPreview = () => {
            const pv = document.getElementById('cql-tm-rr-preview');
            if (!pv) return;
            const entry = Number(document.getElementById('cql-in-entry').value);
            const stop = Number(document.getElementById('cql-in-stop').value);
            const target = Number(document.getElementById('cql-in-target').value);
            if (stop > 0 && entry > stop && target > entry) {
                const riskPct = (((entry - stop) / entry) * 100).toFixed(1);
                const rewPct = (((target - entry) / entry) * 100).toFixed(1);
                const rr = ((target - entry) / (entry - stop)).toFixed(2);
                pv.innerHTML = `실시간 기준폭: <b class="cql-rr-risk">손절 -${riskPct}%</b> · <b class="cql-rr-ok">목표 +${rewPct}%</b> · <b class="cql-rr-cyan">손익비 ${rr} : 1</b>`;
            } else {
                pv.innerHTML = `<span class="cql-rr-risk">손절가 &lt; 진입가 &lt; 목표가 순서로 입력해 주세요.</span>`;
            }
        };

        ['#cql-in-entry', '#cql-in-stop', '#cql-in-target'].forEach((id) => {
            const el = overlay.querySelector(id);
            if (el) el.addEventListener('input', updateRrPreview);
        });
        updateRrPreview();

        overlay.querySelector('#cql-tm-close').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        activeEscHandler = (e) => { if (e.key === 'Escape') closeAllModals(); };
        document.addEventListener('keydown', activeEscHandler);
        overlay.querySelector('#cql-run-sim').addEventListener('click', () => { updateRrPreview(); renderSim(); });
        overlay.querySelector('#cql-preset-atr').addEventListener('click', () => {
            document.getElementById('cql-in-entry').value = defEntry;
            document.getElementById('cql-in-stop').value = defStop;
            document.getElementById('cql-in-target').value = defTarget;
            updateRrPreview();
            renderSim();
        });
        const vcpBtn = overlay.querySelector('#cql-preset-vcp');
        if (vcpBtn && state.vcp && state.vcp.pivotPrice) {
            vcpBtn.addEventListener('click', () => {
                const piv = roundPx(state.vcp.pivotPrice);
                document.getElementById('cql-in-entry').value = piv;
                document.getElementById('cql-in-stop').value = roundPx(piv * 0.93);
                document.getElementById('cql-in-target').value = roundPx(piv * 1.18);
                updateRrPreview();
                renderSim();
            });
        }
        overlay.querySelector('#cql-send-calc').addEventListener('click', () => {
            const entry = Number(document.getElementById('cql-in-entry').value);
            const stop = Number(document.getElementById('cql-in-stop').value);
            const target = Number(document.getElementById('cql-in-target').value);
            closeAllModals();
            if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                window.TraderRoom.navigate('trader-calc', {
                    code: stockCode,
                    name: stockName,
                    entry,
                    stop,
                    target,
                });
            }
        });

        renderSim();
    }

    // =========================================================================
    // Public Interface for chart_scanner.js
    // =========================================================================
    loadPrefs();

    window.ChartQuantLab = {
        getState() {
            return {
                showVcp: state.showVcp,
                showOneil: state.showOneil,
                showStockbee: state.showStockbee,
                showScorecard: state.showScorecard,
            };
        },
        bindToolbar(container, redrawFn) {
            state.redrawCallback = redrawFn;
            const bindChk = (id, labelId, key) => {
                const chk = container.querySelector(id);
                const lbl = container.querySelector(labelId);
                if (!chk) return;
                chk.checked = !!state[key];
                if (lbl) lbl.classList.toggle('active', !!state[key]);
                chk.addEventListener('change', () => {
                    state[key] = chk.checked;
                    if (lbl) lbl.classList.toggle('active', state[key]);
                    savePrefs();
                    renderSummaryBar();
                    if (typeof state.redrawCallback === 'function') {
                        requestAnimationFrame(() => state.redrawCallback());
                    }
                });
            };
            bindChk('#cs-chk-ql-vcp', '#cs-lbl-ql-vcp', 'showVcp');
            bindChk('#cs-chk-ql-oneil', '#cs-lbl-ql-oneil', 'showOneil');
            bindChk('#cs-chk-ql-stockbee', '#cs-lbl-ql-stockbee', 'showStockbee');
            bindChk('#cs-chk-ql-score', '#cs-lbl-ql-score', 'showScorecard');

            const tmBtn = container.querySelector('#cs-btn-ql-timemachine');
            if (tmBtn) {
                tmBtn.addEventListener('click', openTimeMachineModal);
            }
            const guideBtn = container.querySelector('#cs-btn-ql-guide');
            if (guideBtn) {
                guideBtn.addEventListener('click', openGuideModal);
            }
            renderSummaryBar();
        },
        onCandlesLoaded(candles, stock, isOverseas, timeframe) {
            const prevCode = state.stock && state.stock.code;
            const nextCode = stock && stock.code;
            if (prevCode && nextCode && prevCode !== nextCode) {
                closeAllModals();
            }
            state.candles = Array.isArray(candles) ? candles : [];
            state.stock = stock || null;
            state.isOverseas = !!isOverseas;
            state.timeframe = timeframe || '1D';
            const tfMeta = getTfMeta(state.timeframe);
            state.vcp = computeVcp(state.candles);
            state.oneil = computeOneil(state.candles, tfMeta.isDaily);
            state.stockbee = computeStockbee(state.candles);
            state.scorecard = computeScorecard(state.candles, state.vcp, state.oneil);
            renderSummaryBar();
        },
        drawOnCanvas(ctx, chart, series) {
            drawOnCanvas(ctx, chart, series);
        },
        openTimeMachine: openTimeMachineModal,
        openGuide: openGuideModal,
        closeModals: closeAllModals,
    };
})();
