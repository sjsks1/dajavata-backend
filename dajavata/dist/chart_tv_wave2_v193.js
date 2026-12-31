/**
 * DAJAVATA TradingView Wave 2 — Stage 1 Power Module (v193)
 * 1) TV2-01: Supercharts Canvas Right-Click Context Menu (Alert / H-Line / AVP / FRVP / Replay / Scale / Copy OHLC / Reset View)
 * 2) TV2-02: Fixed Range (FRVP) & Anchored (AVP) Volume Profile (POC / VAH / VAL / Up-Down Histogram, strictly causal)
 * 3) TV2-04: Go to Date (Alt+G) Viewport Teleport + Bar Replay Random Jump & Blind Training Mode
 *
 * 100% Zero-API extra load, Zero-PII, Zero Bar-Replay lookahead, Dark/Light/OLED/GlobalColorFlip compliant.
 */
(function () {
    'use strict';

    if (window.DajavataTvWave2 && window.DajavataTvWave2.__loaded) return;

    const VP_STORAGE_KEY = 'dajavata_tv2_vp_v1';
    const PRO_DRAW_STORAGE_KEY = 'dajavata_tv2_prodraw_v1';

    const state = {
        vpPickingMode: null, // null | 'frvp'
        vpPickStart: null,   // { time, idx }
        proDrawMode: null,   // null | 'bar_pattern' | 'reg_channel' | 'pitchfork'
        proDrawPoints: [],   // [{ time, idx, price }]
        proDrawMenuOpen: false,
        vpBoundChart: null,
        vpTimer: 0,
        gotoOpen: false,
        blindReplay: false,
        blindPrep: false,
        _vpDraft: null,
        _proDrawDraft: null,
        _rollbackDrag: null,
        flashTime: null,
        flashUntil: 0,
        cpatEnabled: false,
        multiCmpOpen: false,
        multiCmpCodes: [],
        multiCmpCache: {},
        strategyOpen: false,
        strategyId: 'ema_cross',
        strategyFeePct: 0.15,
        strategySlipPct: 0.05,
        strategySlPct: 0,
        strategyTpPct: 0,
        // [v208 Track A-1..A-4] Pro chart overlays & Blind Reveal state
        strategyOverlayOn: false,
        strategyOverlayTrades: [],
        strategyOverlayLabel: '',
        strategyOverlayCode: '',
        blindStartIdx: null,
        mtfRibbonMode: null, // null | 'htf1' | 'htf2'
        vpExtendNpoc: false,
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getScannerState() {
        try {
            return window.ChartScanner && window.ChartScanner._p0TestHooks && window.ChartScanner._p0TestHooks.getState();
        } catch (e) { return null; }
    }

    function isScannerVisible() {
        const el = document.getElementById('chart-scanner-container');
        return !!(el && getComputedStyle(el).display !== 'none');
    }

    function getActiveCausalCandles() {
        const st = getScannerState();
        if (!st) return [];
        const raw = Array.isArray(st.currentCandles) ? st.currentCandles : [];
        if (st.replayMode && Number.isFinite(Number(st.replayIdx))) {
            return raw.slice(0, Math.max(1, Number(st.replayIdx) + 1));
        }
        return raw;
    }

    function getActiveStockMeta(st) {
        if (!st) return null;
        const code = String((st.currentStock && st.currentStock.code) || st.selectedStockCode || '').trim().toUpperCase();
        if (!code) return null;
        const titleEl = document.querySelector('.cs-stock-title, #cs-active-stock-name');
        const name = (st.currentStock && st.currentStock.name) || (titleEl ? titleEl.textContent.trim() : '') || code;
        return { code, name };
    }

    function candleTimeToYmd(t) {
        if (typeof t === 'string') return t.slice(0, 10);
        if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = t > 1e12 ? t : t * 1000;
            return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
        }
        if (t && typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return '';
    }

    function roundPx(rawPx, code) {
        const p = Number(rawPx);
        if (!Number.isFinite(p) || p <= 0) return 0;
        if (typeof window.dajavataRoundAssetPrice === 'function') {
            return window.dajavataRoundAssetPrice(p, code);
        }
        const up = String(code || '').toUpperCase();
        const isUs = typeof window.dajavataIsUsStock === 'function'
            ? window.dajavataIsUsStock(up)
            : /^[A-Z][A-Z0-9.-]{0,6}$/.test(up);
        if (isUs) return p < 1 ? Number(p.toFixed(4)) : Number(p.toFixed(2));
        if (up.startsWith('KRW-') && p < 1000) return p < 10 ? Number(p.toFixed(3)) : Number(p.toFixed(1));
        if (p >= 500000) return Math.round(p / 1000) * 1000;
        if (p >= 200000) return Math.round(p / 500) * 500;
        if (p >= 50000) return Math.round(p / 100) * 100;
        if (p >= 20000) return Math.round(p / 50) * 50;
        if (p >= 5000) return Math.round(p / 10) * 10;
        return Math.round(p);
    }

    function fmtPx(p, code) {
        const n = Number(p);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (typeof window.dajavataFormatAssetPrice === 'function') {
            return window.dajavataFormatAssetPrice(n, { code });
        }
        const up = String(code || '').toUpperCase();
        const isUs = typeof window.dajavataIsUsStock === 'function'
            ? window.dajavataIsUsStock(up)
            : /^[A-Z][A-Z0-9.-]{0,6}$/.test(up);
        if (isUs) return `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;
        if (up.startsWith('KRW-') && n < 1000) return `${n < 10 ? n.toFixed(3) : n.toFixed(1)}원`;
        return `${Math.round(n).toLocaleString()}원`;
    }

    function showToast(msg) {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        let t = document.getElementById('tv2-toast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'tv2-toast';
            t.className = 'tvp-power-toast';
            host.appendChild(t);
        }
        t.textContent = msg;
        t.classList.add('is-visible');
        clearTimeout(t._tm);
        t._tm = setTimeout(() => t.classList.remove('is-visible'), 2200);
    }

    // =========================================================================
    // TV2-02: Fixed Range (FRVP) & Anchored (AVP) Volume Profile Engine
    // =========================================================================
    function loadAllVpStore() {
        if (state._vpDraft && typeof state._vpDraft === 'object') return state._vpDraft;
        try {
            const obj = JSON.parse(localStorage.getItem(VP_STORAGE_KEY) || '{}');
            return obj && typeof obj === 'object' ? obj : {};
        } catch (e) { return {}; }
    }

    function saveAllVpStore(obj, deferPersist) {
        if (deferPersist) {
            state._vpDraft = obj;
            return;
        }
        state._vpDraft = null;
        try {
            const keys = Object.keys(obj || {});
            if (keys.length > 30) {
                keys.slice(0, keys.length - 30).forEach(k => delete obj[k]);
            }
            localStorage.setItem(VP_STORAGE_KEY, JSON.stringify(obj));
        } catch (e) {}
    }

    function getProfilesForCode(code) {
        if (!code) return [];
        const store = loadAllVpStore();
        return Array.isArray(store[code]) ? store[code] : [];
    }

    function addVolumeProfile(code, profile) {
        if (!code || !profile) return;
        const store = loadAllVpStore();
        const list = Array.isArray(store[code]) ? store[code] : [];
        list.push({ id: 'vp-' + Date.now() + '-' + Math.floor(Math.random() * 999), ...profile });
        store[code] = list.slice(-6);
        saveAllVpStore(store);
        renderVolumeProfiles();
    }

    function removeVolumeProfile(code, id) {
        if (!code) return;
        const store = loadAllVpStore();
        const list = Array.isArray(store[code]) ? store[code] : [];
        store[code] = list.filter(x => x.id !== id);
        if (!store[code].length) delete store[code];
        saveAllVpStore(store);
        renderVolumeProfiles();
    }

    function clearVolumeProfilesForCode(code) {
        if (!code) return;
        const store = loadAllVpStore();
        delete store[code];
        saveAllVpStore(store);
        renderVolumeProfiles();
    }

    function computeVolumeProfileRange(candles, startIdx, endIdx, numBins) {
        if (!Array.isArray(candles) || !candles.length) return null;
        const s = Math.max(0, Math.min(candles.length - 1, Math.min(startIdx, endIdx)));
        const e = Math.max(0, Math.min(candles.length - 1, Math.max(startIdx, endIdx)));
        if (e < s) return null;
        const binsCount = Math.max(10, Math.min(48, Number(numBins) || 28));

        let minP = Infinity;
        let maxP = -Infinity;
        for (let i = s; i <= e; i++) {
            const h = Number(candles[i].high);
            const l = Number(candles[i].low);
            if (Number.isFinite(l) && l > 0 && l < minP) minP = l;
            if (Number.isFinite(h) && h > maxP) maxP = h;
        }
        if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) return null;

        const step = (maxP - minP) / binsCount;
        const bins = Array.from({ length: binsCount }, (_, bi) => ({
            low: minP + bi * step,
            high: minP + (bi + 1) * step,
            mid: minP + (bi + 0.5) * step,
            upVol: 0,
            downVol: 0,
            totalVol: 0,
        }));

        let totalVolume = 0;
        let pvSum = 0;
        for (let i = s; i <= e; i++) {
            const c = candles[i];
            const h = Number(c.high), l = Number(c.low), op = Number(c.open), cl = Number(c.close);
            const vol = Math.max(1, Number(c.volume) || 1);
            if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(cl)) continue;
            const isUp = cl >= (Number.isFinite(op) ? op : cl);
            const b0 = Math.max(0, Math.min(binsCount - 1, Math.floor((l - minP) / step)));
            const b1 = Math.max(0, Math.min(binsCount - 1, Math.floor((h - minP) / step)));
            const spanBins = Math.max(1, b1 - b0 + 1);
            const share = vol / spanBins;
            for (let b = b0; b <= b1; b++) {
                if (isUp) bins[b].upVol += share;
                else bins[b].downVol += share;
                bins[b].totalVol += share;
            }
            totalVolume += vol;
            pvSum += ((h + l + cl) / 3) * vol;
        }

        let pocIdx = 0;
        let maxBinVol = 0;
        for (let b = 0; b < binsCount; b++) {
            if (bins[b].totalVol > maxBinVol) {
                maxBinVol = bins[b].totalVol;
                pocIdx = b;
            }
        }

        // Standard 70% Value Area expanding from POC outward
        const targetVA = totalVolume * 0.7;
        let vaVol = bins[pocIdx].totalVol;
        let vaLowIdx = pocIdx;
        let vaHighIdx = pocIdx;
        while (vaVol < targetVA && (vaLowIdx > 0 || vaHighIdx < binsCount - 1)) {
            const upNext = vaHighIdx + 1 < binsCount ? bins[vaHighIdx + 1].totalVol : -1;
            const dnNext = vaLowIdx - 1 >= 0 ? bins[vaLowIdx - 1].totalVol : -1;
            if (upNext >= dnNext && upNext >= 0) {
                vaHighIdx += 1;
                vaVol += upNext;
            } else if (dnNext >= 0) {
                vaLowIdx -= 1;
                vaVol += dnNext;
            } else {
                break;
            }
        }

        return {
            startIdx: s,
            endIdx: e,
            barCount: e - s + 1,
            minP,
            maxP,
            bins,
            maxBinVol,
            totalVolume,
            pocPrice: bins[pocIdx].mid,
            pocIdx,
            vahPrice: bins[vaHighIdx].high,
            valPrice: bins[vaLowIdx].low,
            vaLowIdx,
            vaHighIdx,
            vwap: totalVolume > 0 ? pvSum / totalVolume : bins[pocIdx].mid,
        };
    }

    function buildTimeIndexLookup(candles) {
        const exactMap = new Map();
        const ymdArr = new Array(candles.length);
        for (let i = 0; i < candles.length; i++) {
            exactMap.set(String(candles[i].time), i);
            ymdArr[i] = candleTimeToYmd(candles[i].time) || '';
        }
        return (timeVal) => {
            if (timeVal == null) return -1;
            const exact = exactMap.get(String(timeVal));
            if (exact !== undefined) return exact;
            const targetYmd = candleTimeToYmd(timeVal);
            if (!targetYmd) return -1;
            let lo = 0, hi = ymdArr.length - 1, best = -1;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (ymdArr[mid] >= targetYmd) {
                    best = mid;
                    hi = mid - 1;
                } else {
                    lo = mid + 1;
                }
            }
            return best;
        };
    }

    function findBarIndexByTime(candles, timeVal) {
        if (!Array.isArray(candles) || !candles.length || timeVal == null) return -1;
        const targetStr = String(timeVal);
        const targetYmd = candleTimeToYmd(timeVal);
        for (let i = 0; i < candles.length; i++) {
            if (String(candles[i].time) === targetStr) return i;
        }
        if (targetYmd) {
            let bestIdx = -1;
            for (let i = 0; i < candles.length; i++) {
                const ymd = candleTimeToYmd(candles[i].time);
                if (ymd >= targetYmd) { bestIdx = i; break; }
            }
            if (bestIdx >= 0) return bestIdx;
        }
        return -1;
    }

    function renderVolumeProfiles() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return 0;
        let cvs = document.getElementById('tv2-vp-canvas');
        if (!cvs) {
            cvs = document.createElement('canvas');
            cvs.id = 'tv2-vp-canvas';
            cvs.className = 'tv2-vp-canvas';
            host.appendChild(cvs);
        }
        let chipWrap = document.getElementById('tv2-vp-chips');
        if (!chipWrap) {
            chipWrap = document.createElement('div');
            chipWrap.id = 'tv2-vp-chips';
            chipWrap.className = 'tv2-vp-chips';
            host.appendChild(chipWrap);
        }

        const w = host.clientWidth || 0;
        const h = host.clientHeight || 0;
        const ctx = cvs.getContext('2d');
        if (w <= 0 || h <= 0 || !ctx) return 0;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (cvs.width !== Math.round(w * dpr) || cvs.height !== Math.round(h * dpr)) {
            cvs.width = Math.round(w * dpr);
            cvs.height = Math.round(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        chipWrap.innerHTML = '';

        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!st || !st.chartInstance || !st.candlestickSeries || !meta || !candles.length) return 0;
        // [v240 D07] Ratio mode (A/B) uses dimensionless ratio Y-axis; skip raw-price Wave2 overlays to avoid top-edge clamp
        if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode()) {
            return 0;
        }

        const ts = st.chartInstance.timeScale();
        const ser = st.candlestickSeries;
        const plotRight = Math.max(80, w - 74);
        const plotBottom = Math.max(40, h - 28);
        const isGlobal = document.body && document.body.classList.contains('global-colors-theme');
        const isLight = document.body && document.body.classList.contains('light-theme');

        // Draw brief Go-to-Date locator beam if active
        if (state.flashTime != null && Date.now() < state.flashUntil) {
            let fx = null;
            try { fx = ts.timeToCoordinate(state.flashTime); } catch (e) { fx = null; }
            if (fx != null && Number.isFinite(fx) && fx >= 4 && fx <= plotRight) {
                ctx.save();
                ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
                ctx.fillRect(Math.round(fx) - 9, 0, 18, plotBottom);
                ctx.strokeStyle = '#38bdf8';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(Math.round(fx) + 0.5, 0);
                ctx.lineTo(Math.round(fx) + 0.5, plotBottom);
                ctx.stroke();
                ctx.restore();
            }
        }

        // Draw pending FRVP start anchor line while picking
        if (state.vpPickingMode === 'frvp' && state.vpPickStart) {
            let sx = null;
            try { sx = ts.timeToCoordinate(state.vpPickStart.time); } catch (e) { sx = null; }
            if (sx != null && Number.isFinite(sx) && sx >= 4 && sx <= plotRight) {
                ctx.save();
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(Math.round(sx) + 0.5, 0);
                ctx.lineTo(Math.round(sx) + 0.5, plotBottom);
                ctx.stroke();
                ctx.restore();
            }
        }

        const profiles = getProfilesForCode(meta.code);
        state._dragHandles = [];

        let rendered = 0;
        const upRgb = isGlobal ? '16, 185, 129' : '239, 68, 68';
        const dnRgb = isGlobal ? '239, 68, 68' : '59, 130, 246';

        profiles.forEach(pr => {
            if (pr && pr.hidden) return;
            const sIdx = findBarIndexByTime(candles, pr.startTime);
            if (sIdx < 0) return;
            // Strictly causal: AVP anchors to latest CAUSAL candle; FRVP clamps to causal window
            let eIdx = pr.mode === 'avp'
                ? candles.length - 1
                : findBarIndexByTime(candles, pr.endTime);
            if (eIdx < 0) eIdx = candles.length - 1;
            const loIdx = Math.min(sIdx, eIdx);
            const hiIdx = Math.max(sIdx, eIdx);
            const vp = computeVolumeProfileRange(candles, loIdx, hiIdx, 28);
            if (!vp) return;

            let x1 = null, x2 = null;
            try { x1 = ts.timeToCoordinate(candles[loIdx].time); } catch (e) {}
            try { x2 = ts.timeToCoordinate(candles[hiIdx].time); } catch (e) {}
            if (x1 == null && x2 == null) return;
            const leftX = Math.max(4, Math.min(plotRight - 20, x1 != null ? x1 : 4));
            const rightX = Math.max(leftX + 36, Math.min(plotRight, x2 != null ? x2 : plotRight));
            if (rightX <= 8 || leftX >= plotRight - 4) return;

            const yTop = ser.priceToCoordinate(vp.maxP);
            const yBot = ser.priceToCoordinate(vp.minP);
            if (yTop == null || yBot == null) return;
            const boxTop = Math.max(4, Math.min(plotBottom - 16, Math.min(yTop, yBot)));
            const boxBot = Math.max(boxTop + 14, Math.min(plotBottom, Math.max(yTop, yBot)));

            ctx.save();
            ctx.beginPath();
            ctx.rect(4, 0, plotRight - 4, plotBottom);
            ctx.clip();

            // Subtle range backdrop & vertical bounds
            ctx.fillStyle = isLight ? 'rgba(14, 165, 233, 0.055)' : 'rgba(56, 189, 248, 0.055)';
            ctx.fillRect(leftX, boxTop, rightX - leftX, boxBot - boxTop);
            ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.35)' : 'rgba(56, 189, 248, 0.35)';
            ctx.lineWidth = 1;
            // [v219 Track B-3 / v224 P0-2] Record FRVP left/right edge drag handles aligned to actual start/end order
            if (pr.mode !== 'avp') {
                const midY = (boxTop + boxBot) * 0.5;
                const swapped = sIdx > eIdx;
                state._dragHandles.push(
                    { kind: 'frvp', id: pr.id, code: meta.code, handle: swapped ? 'end' : 'start', x: leftX, y: midY },
                    { kind: 'frvp', id: pr.id, code: meta.code, handle: swapped ? 'start' : 'end', x: rightX, y: midY }
                );
                ctx.fillStyle = '#38bdf8';
                ctx.beginPath(); ctx.arc(leftX, midY, 4.5, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.arc(rightX, midY, 4.5, 0, Math.PI * 2); ctx.fill();
            }
            ctx.strokeRect(Math.round(leftX) + 0.5, Math.round(boxTop) + 0.5, Math.round(rightX - leftX), Math.round(boxBot - boxTop));

            const maxBarW = Math.min(180, Math.max(36, (rightX - leftX) * 0.42));
            vp.bins.forEach((bin, bi) => {
                if (bin.totalVol <= 0 || vp.maxBinVol <= 0) return;
                const y1 = ser.priceToCoordinate(bin.high);
                const y2 = ser.priceToCoordinate(bin.low);
                if (y1 == null || y2 == null) return;
                const ry = Math.min(y1, y2);
                const rh = Math.max(1.5, Math.abs(y2 - y1) - 0.6);
                const totalW = (bin.totalVol / vp.maxBinVol) * maxBarW;
                const upW = totalW * (bin.upVol / bin.totalVol);
                const dnW = Math.max(0, totalW - upW);
                const inVA = bi >= vp.vaLowIdx && bi <= vp.vaHighIdx;
                const alpha = inVA ? (isLight ? 0.65 : 0.62) : (isLight ? 0.25 : 0.24);
                ctx.fillStyle = `rgba(${upRgb}, ${alpha})`;
                ctx.fillRect(leftX + 1, ry, upW, rh);
                ctx.fillStyle = `rgba(${dnRgb}, ${alpha})`;
                ctx.fillRect(leftX + 1 + upW, ry, dnW, rh);
            });

            // POC line (bright amber/gold) + [v208 Track A-4] Optional causal Naked POC (nPOC) right-ray extension
            const yPoc = ser.priceToCoordinate(vp.pocPrice);
            if (yPoc != null && Number.isFinite(yPoc)) {
                ctx.strokeStyle = isLight ? '#d97706' : '#fbbf24';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(leftX, Math.round(yPoc) + 0.5);
                ctx.lineTo(rightX, Math.round(yPoc) + 0.5);
                ctx.stroke();

                if (state.vpExtendNpoc && hiIdx < candles.length - 1) {
                    let hitIdx = -1;
                    for (let mi = hiIdx + 1; mi < candles.length; mi++) {
                        const cM = candles[mi];
                        if (Number(cM.low) <= vp.pocPrice && Number(cM.high) >= vp.pocPrice) {
                            hitIdx = mi;
                            break;
                        }
                    }
                    const rayEndX = hitIdx >= 0
                        ? Math.min(plotRight, Number(ts.logicalToCoordinate(hitIdx)) || plotRight)
                        : plotRight;
                    if (rayEndX > rightX + 4) {
                        ctx.strokeStyle = hitIdx < 0 ? (isLight ? '#d97706' : '#fbbf24') : (isLight ? 'rgba(217,119,6,0.45)' : 'rgba(251,191,36,0.45)');
                        ctx.lineWidth = hitIdx < 0 ? 1.5 : 1.1;
                        ctx.setLineDash([5, 4]);
                        ctx.beginPath();
                        ctx.moveTo(rightX, Math.round(yPoc) + 0.5);
                        ctx.lineTo(rayEndX, Math.round(yPoc) + 0.5);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        if (hitIdx < 0) {
                            ctx.font = 'bold 10px Pretendard, sans-serif';
                            ctx.fillStyle = isLight ? '#b45309' : '#fde68a';
                            ctx.fillText('nPOC', Math.max(rightX + 4, rayEndX - 34), Math.round(yPoc) - 4);
                        }
                    }
                }
            }

            // VAH / VAL dashed lines
            [vp.vahPrice, vp.valPrice].forEach(pLine => {
                const yp = ser.priceToCoordinate(pLine);
                if (yp == null || !Number.isFinite(yp)) return;
                ctx.strokeStyle = isLight ? 'rgba(51, 65, 85, 0.45)' : 'rgba(148, 163, 184, 0.48)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(leftX, Math.round(yp) + 0.5);
                ctx.lineTo(rightX, Math.round(yp) + 0.5);
                ctx.stroke();
                ctx.setLineDash([]);
            });

            ctx.restore();

            // Interactive close/info chip at top-left of range box
            const chip = document.createElement('div');
            chip.className = 'tv2-vp-chip';
            chip.style.left = `${Math.round(Math.min(plotRight - 150, leftX + 4))}px`;
            chip.style.top = `${Math.round(Math.max(6, boxTop + 4))}px`;
            chip.innerHTML = `<span>${pr.mode === 'avp' ? '⚓ AVP' : '📊 FRVP'} (${vp.barCount}봉) · POC <b>${esc(fmtPx(vp.pocPrice, meta.code))}</b></span><button type="button" class="tv2-pro-mini${state.vpExtendNpoc ? ' active' : ''}" data-vp-npoc="1" title="미테스트 POC(nPOC) 우측 자석 연장선 토글">🧲 nPOC</button><button type="button" class="tv2-vp-x" aria-label="매물대 삭제">✕</button>`;
            const npocBtn = chip.querySelector('[data-vp-npoc]');
            if (npocBtn) {
                npocBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    state.vpExtendNpoc = !state.vpExtendNpoc;
                    renderVolumeProfiles();
                    showToast(state.vpExtendNpoc ? '🧲 미테스트 nPOC 연장선 ON (인과적)' : '🧲 nPOC 연장선 OFF');
                });
            }
            chip.querySelector('.tv2-vp-x').addEventListener('click', (ev) => {
                ev.stopPropagation();
                removeVolumeProfile(meta.code, pr.id);
                showToast('구간 매물대 삭제 완료');
            });
            chipWrap.appendChild(chip);
            rendered += 1;
        });

        rendered += renderProDrawingsOverlay(ctx, st, meta, candles, ts, ser, plotRight, plotBottom, isLight, isGlobal, chipWrap);

        // [v208 Track A-2] Causal Higher-TF EMA20/50 Step Ribbon Overlay (0-API)
        if (state.mtfRibbonMode && candles.length >= 30) {
            const isDailyTf = !st.activeTimeframe || st.activeTimeframe === '1D' || st.activeTimeframe === 'dayCandle';
            const modeKey = state.mtfRibbonMode;
            const stepN = modeKey === 'htf2' ? 20 : 5;
            const htfBars = isDailyTf
                ? resampleCausalCalendar(candles, modeKey === 'htf2' ? 'month' : 'week')
                : resampleCausalBars(candles, stepN);
            const useBars = htfBars.length >= 12 ? htfBars : resampleCausalBars(candles, stepN);
            if (useBars.length >= 6) {
                const emaCalc = (vals, p) => {
                    const k = 2 / (Math.min(p, vals.length) + 1);
                    const arr = new Float64Array(vals.length);
                    arr[0] = vals[0];
                    for (let i = 1; i < vals.length; i++) arr[i] = vals[i] * k + arr[i - 1] * (1 - k);
                    return arr;
                };
                const hCloses = useBars.map(b => Number(b.close));
                const hE20 = emaCalc(hCloses, 20);
                const hE50 = emaCalc(hCloses, 50);
                const lookupBarIdx = buildTimeIndexLookup(candles);
                const hEndIndices = useBars.map(b => lookupBarIdx(b.time));
                ctx.save();
                ctx.beginPath();
                ctx.rect(4, 0, plotRight - 4, plotBottom);
                ctx.clip();
                const drawHtfLine = (seriesArr, strokeCol, dash) => {
                    ctx.strokeStyle = strokeCol;
                    ctx.lineWidth = 1.8;
                    ctx.setLineDash(dash);
                    ctx.beginPath();
                    let started = false;
                    let hiPtr = 0;
                    for (let ci = 0; ci < candles.length; ci++) {
                        while (hiPtr + 1 < hEndIndices.length && hEndIndices[hiPtr + 1] >= 0 && hEndIndices[hiPtr + 1] <= ci) {
                            hiPtr += 1;
                        }
                        if (hEndIndices[hiPtr] < 0 || ci < hEndIndices[hiPtr]) continue;
                        const x = ts.logicalToCoordinate(ci);
                        const y = ser.priceToCoordinate(seriesArr[hiPtr]);
                        if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
                        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
                    }
                    ctx.stroke();
                    ctx.setLineDash([]);
                };
                drawHtfLine(hE20, isLight ? '#0284c7' : '#38bdf8', []);
                drawHtfLine(hE50, isLight ? '#7c3aed' : '#a78bfa', [5, 3]);
                ctx.restore();
                rendered += 1;
            }
        }

        // [v208 Track A-1 / v211 P1-6] Strategy Tester Pro On-Chart Causal Trade Overlay (Entry ▲ / Exit ▼ + Open Replay Guard)
        const activeCodeNow = (getActiveStockMeta(st) || {}).code || '';
        if (state.strategyOverlayOn && state.strategyOverlayCode && activeCodeNow && state.strategyOverlayCode !== activeCodeNow) {
            state.strategyOverlayTrades = [];
            state.strategyOverlayOn = false;
        }
        if (state.strategyOverlayOn && Array.isArray(state.strategyOverlayTrades) && state.strategyOverlayTrades.length) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(4, 0, plotRight - 4, plotBottom);
            ctx.clip();
            const winCol = isGlobal ? '#10b981' : '#ef4444';
            const lossCol = isGlobal ? '#ef4444' : '#3b82f6';
            let drawnTr = 0;
            state.strategyOverlayTrades.forEach(tr => {
                if (!tr || !Number.isInteger(tr.entryIdx) || !Number.isInteger(tr.exitIdx)) return;
                if (tr.entryIdx >= candles.length) return;
                const isOpenCausal = tr.exitIdx >= candles.length;
                const exIdx = isOpenCausal ? (candles.length - 1) : tr.exitIdx;
                const effExitPx = isOpenCausal ? Number(candles[exIdx].close || tr.entryPx) : tr.exitPx;
                const effPnl = isOpenCausal
                    ? (tr.entryPx > 0 ? ((effExitPx - tr.entryPx) / tr.entryPx) * 100 : 0)
                    : Number(tr.pnlPct);
                const x1 = ts.logicalToCoordinate(tr.entryIdx);
                const y1 = ser.priceToCoordinate(tr.entryPx);
                const x2 = ts.logicalToCoordinate(exIdx);
                const y2 = ser.priceToCoordinate(effExitPx);
                if (x1 == null || y1 == null || x2 == null || y2 == null) return;
                const isWin = effPnl >= 0;
                const col = isOpenCausal ? '#f59e0b' : (isWin ? winCol : lossCol);
                ctx.strokeStyle = col;
                ctx.lineWidth = 1.6;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
                ctx.setLineDash([]);
                // Entry ▲ marker
                ctx.fillStyle = '#10b981';
                ctx.beginPath();
                ctx.moveTo(x1, y1 - 7); ctx.lineTo(x1 - 5, y1 + 3); ctx.lineTo(x1 + 5, y1 + 3); ctx.closePath(); ctx.fill();
                // Exit ▼ marker (omit exit triangle when still open during causal replay)
                if (!isOpenCausal) {
                    ctx.fillStyle = col;
                    ctx.beginPath();
                    ctx.moveTo(x2, y2 + 7); ctx.lineTo(x2 - 5, y2 - 3); ctx.lineTo(x2 + 5, y2 - 3); ctx.closePath(); ctx.fill();
                }
                drawnTr += 1;
            });
            ctx.restore();
            if (drawnTr > 0) {
                const stChip = document.createElement('div');
                stChip.className = 'tv2-pro-chip';
                stChip.id = 'tv2-st-overlay-chip';
                stChip.style.left = '12px';
                stChip.style.top = '10px';
                stChip.innerHTML = `<span>📍 전략 오버레이 (<b>${esc(state.strategyOverlayLabel || state.strategyId)}</b> · ${drawnTr}건)</span><button type="button" class="tv2-vp-x" aria-label="전략 오버레이 숨김">✕</button>`;
                stChip.querySelector('.tv2-vp-x').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    state.strategyOverlayOn = false;
                    renderVolumeProfiles();
                });
                chipWrap.appendChild(stChip);
                rendered += 1;
            }
        }

        return rendered;
    }

    function scheduleVpRender() {
        if (state.vpTimer) clearTimeout(state.vpTimer);
        state.vpTimer = setTimeout(renderVolumeProfiles, 45);
    }

    // =========================================================================
    // TV2-09: Pro Drawing Tools (Bars Pattern Ghost · OLS Regression Channel · Andrews Pitchfork)
    // =========================================================================
    function loadAllProDrawStore() {
        if (state._proDrawDraft && typeof state._proDrawDraft === 'object') return state._proDrawDraft;
        try {
            const obj = JSON.parse(localStorage.getItem(PRO_DRAW_STORAGE_KEY) || '{}');
            return obj && typeof obj === 'object' ? obj : {};
        } catch (e) { return {}; }
    }

    function saveAllProDrawStore(obj, deferPersist) {
        if (deferPersist) {
            state._proDrawDraft = obj;
            return;
        }
        state._proDrawDraft = null;
        try {
            const keys = Object.keys(obj || {});
            if (keys.length > 30) {
                keys.slice(0, keys.length - 30).forEach(k => delete obj[k]);
            }
            localStorage.setItem(PRO_DRAW_STORAGE_KEY, JSON.stringify(obj));
        } catch (e) {}
    }

    function getProDrawingsForCode(code) {
        if (!code) return [];
        const store = loadAllProDrawStore();
        return Array.isArray(store[code]) ? store[code] : [];
    }

    function addProDrawing(code, item) {
        if (!code || !item || !item.kind) return null;
        const store = loadAllProDrawStore();
        const list = Array.isArray(store[code]) ? store[code] : [];
        const entry = { id: 'pd-' + Date.now() + '-' + Math.floor(Math.random() * 999), ...item };
        list.push(entry);
        store[code] = list.slice(-10);
        saveAllProDrawStore(store);
        renderVolumeProfiles();
        return entry;
    }

    function updateProDrawing(code, id, patch, deferPersist) {
        if (!code || !id) return;
        const store = loadAllProDrawStore();
        const list = Array.isArray(store[code]) ? store[code] : [];
        store[code] = list.map(x => (x.id === id ? { ...x, ...patch } : x));
        saveAllProDrawStore(store, deferPersist);
        renderVolumeProfiles();
    }

    function removeProDrawing(code, id) {
        if (!code) return;
        const store = loadAllProDrawStore();
        const list = Array.isArray(store[code]) ? store[code] : [];
        store[code] = list.filter(x => x.id !== id);
        if (!store[code].length) delete store[code];
        saveAllProDrawStore(store);
        renderVolumeProfiles();
    }

    function clearProDrawingsForCode(code) {
        if (!code) return;
        const store = loadAllProDrawStore();
        delete store[code];
        saveAllProDrawStore(store);
        renderVolumeProfiles();
    }

    function computeBarsPatternGhost(candles, startIdx, endIdx, targetIdx, opts) {
        if (!Array.isArray(candles) || candles.length < 4) return null;
        const lo = Math.max(0, Math.min(candles.length - 1, Math.min(startIdx, endIdx)));
        const hi = Math.max(0, Math.min(candles.length - 1, Math.max(startIdx, endIdx)));
        if (hi - lo < 1) return null;
        const baseBar = candles[lo];
        const basePx = Number(baseBar.open) > 0 ? Number(baseBar.open) : Number(baseBar.close);
        if (!Number.isFinite(basePx) || basePx <= 0) return null;

        const tgtIdx = Number.isFinite(Number(targetIdx))
            ? Math.max(0, Math.min(candles.length - 1, Math.round(Number(targetIdx))))
            : candles.length - 1;
        const shiftBars = Number.isFinite(Number(opts && opts.shiftBars)) ? Math.round(Number(opts.shiftBars)) : 0;
        const inverted = !!(opts && opts.inverted);
        const anchorLogical = tgtIdx + shiftBars;
        const anchorBar = candles[Math.max(0, Math.min(candles.length - 1, tgtIdx))];
        const anchorPx = Number(anchorBar && anchorBar.close) || basePx;

        const mapPx = (raw) => {
            const r = Number(raw) / basePx;
            if (!Number.isFinite(r) || r <= 0) return anchorPx;
            const adj = inverted ? (2 - r) : r;
            return Math.max(anchorPx * 0.05, anchorPx * adj);
        };

        const ghostBars = [];
        let srcMin = Infinity, srcMax = -Infinity;
        for (let i = lo; i <= hi; i++) {
            const c = candles[i];
            const o = Number(c.open), h = Number(c.high), l = Number(c.low), cl = Number(c.close);
            if (!Number.isFinite(cl)) continue;
            if (Number.isFinite(l) && l < srcMin) srcMin = l;
            if (Number.isFinite(h) && h > srcMax) srcMax = h;
            const go = mapPx(Number.isFinite(o) ? o : cl);
            const gc = mapPx(cl);
            const ghRaw = mapPx(Number.isFinite(h) ? h : cl);
            const glRaw = mapPx(Number.isFinite(l) ? l : cl);
            ghostBars.push({
                logical: anchorLogical + (i - lo),
                open: go,
                high: Math.max(go, gc, ghRaw, glRaw),
                low: Math.min(go, gc, ghRaw, glRaw),
                close: gc,
                isUp: gc >= go,
            });
        }
        if (!ghostBars.length) return null;
        const firstG = ghostBars[0].open;
        const lastG = ghostBars[ghostBars.length - 1].close;
        const totalPct = firstG > 0 ? ((lastG - firstG) / firstG) * 100 : 0;
        return {
            startIdx: lo,
            endIdx: hi,
            barCount: hi - lo + 1,
            anchorLogical,
            anchorPx,
            inverted,
            srcMin,
            srcMax,
            totalPct,
            ghostBars,
        };
    }

    function computeRegressionChannel(candles, startIdx, endIdx) {
        if (!Array.isArray(candles) || candles.length < 3) return null;
        const lo = Math.max(0, Math.min(candles.length - 1, Math.min(startIdx, endIdx)));
        const hi = Math.max(0, Math.min(candles.length - 1, Math.max(startIdx, endIdx)));
        const n = hi - lo + 1;
        if (n < 3) return null;

        let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
        const ys = [];
        for (let k = 0; k < n; k++) {
            const y = Number(candles[lo + k].close);
            if (!Number.isFinite(y)) return null;
            ys.push(y);
            sumX += k;
            sumY += y;
            sumXX += k * k;
            sumXY += k * y;
        }
        const meanX = sumX / n;
        const meanY = sumY / n;
        const denom = sumXX - n * meanX * meanX;
        const slope = Math.abs(denom) > 1e-12 ? (sumXY - n * meanX * meanY) / denom : 0;
        const intercept = meanY - slope * meanX;

        let ssRes = 0, ssTot = 0;
        for (let k = 0; k < n; k++) {
            const pred = intercept + slope * k;
            const err = ys[k] - pred;
            ssRes += err * err;
            const dt = ys[k] - meanY;
            ssTot += dt * dt;
        }
        const sigma = Math.sqrt(ssRes / n);
        const r2 = ssTot > 1e-12 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
        const slopePct = meanY > 0 ? (slope / meanY) * 100 : 0;
        return {
            startIdx: lo,
            endIdx: hi,
            barCount: n,
            intercept,
            slope,
            sigma,
            r2,
            slopePct,
            startMid: intercept,
            endMid: intercept + slope * (n - 1),
        };
    }

    function computePitchforkGeometry(p1, p2, p3, mode) {
        if (!p1 || !p2 || !p3) return null;
        const i1 = Number(p1.idx), y1 = Number(p1.price);
        const i2 = Number(p2.idx), y2 = Number(p2.price);
        const i3 = Number(p3.idx), y3 = Number(p3.price);
        if (![i1, y1, i2, y2, i3, y3].every(Number.isFinite)) return null;

        const midIdx = (i2 + i3) / 2;
        const midPrice = (y2 + y3) / 2;
        let origIdx = i1;
        let origPrice = y1;
        const m = mode || 'andrews';
        if (m === 'schiff') {
            origIdx = i1;
            origPrice = (y1 + y2) / 2;
        } else if (m === 'mod_schiff') {
            origIdx = (i1 + i2) / 2;
            origPrice = (y1 + y2) / 2;
        }

        const dx = midIdx - origIdx;
        if (Math.abs(dx) < 1e-6) return null;
        const slope = (midPrice - origPrice) / dx;
        const dir = dx >= 0 ? 1 : -1;
        // [v203 P2] Extend past min(i1,i2,i3) when user picks P1 chronologically after P2/P3 (dir === -1)
        const farIdx = dir > 0 ? (Math.max(i1, i2, i3) + 60) : (Math.min(i1, i2, i3) - 60);

        const evalRay = (startI, startP, targetI) => startP + slope * (targetI - startI);
        const half2Idx = (midIdx + i2) / 2;
        const half2Price = (midPrice + y2) / 2;
        const half3Idx = (midIdx + i3) / 2;
        const half3Price = (midPrice + y3) / 2;

        return {
            mode: m,
            origin: { idx: origIdx, price: origPrice },
            mid: { idx: midIdx, price: midPrice },
            p1: { idx: i1, price: y1 },
            p2: { idx: i2, price: y2 },
            p3: { idx: i3, price: y3 },
            slope,
            farIdx,
            medianEnd: { idx: farIdx, price: evalRay(origIdx, origPrice, farIdx) },
            upperEnd: { idx: farIdx, price: evalRay(i2, y2, farIdx) },
            lowerEnd: { idx: farIdx, price: evalRay(i3, y3, farIdx) },
            halfUpperStart: { idx: half2Idx, price: half2Price },
            halfUpperEnd: { idx: farIdx, price: evalRay(half2Idx, half2Price, farIdx) },
            halfLowerStart: { idx: half3Idx, price: half3Price },
            halfLowerEnd: { idx: farIdx, price: evalRay(half3Idx, half3Price, farIdx) },
        };
    }

    function autoDetectSwingPitchfork(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const winLen = Math.min(candles.length, 90);
        const base = candles.length - winLen;
        const seg = Math.floor(winLen / 3);
        const pickExtreme = (s, e, wantHigh) => {
            let best = s;
            for (let i = s + 1; i <= e; i++) {
                const v = wantHigh ? Number(candles[i].high) : Number(candles[i].low);
                const bv = wantHigh ? Number(candles[best].high) : Number(candles[best].low);
                if (wantHigh ? v > bv : v < bv) best = i;
            }
            return { idx: best, time: candles[best].time, price: wantHigh ? Number(candles[best].high) : Number(candles[best].low) };
        };
        const seg1Low = pickExtreme(base, base + seg - 1, false);
        const seg1High = pickExtreme(base, base + seg - 1, true);
        const lastClose = Number(candles[candles.length - 1].close);
        const startClose = Number(candles[base].close);
        const isUpBias = lastClose >= startClose;
        const p1 = isUpBias ? seg1Low : seg1High;
        const p2 = pickExtreme(Math.min(candles.length - 2, p1.idx + 3), Math.min(candles.length - 2, base + seg * 2), isUpBias);
        const p3 = pickExtreme(Math.min(candles.length - 1, p2.idx + 3), candles.length - 1, !isUpBias);
        if (p2.idx <= p1.idx || p3.idx <= p2.idx) return null;
        return { p1, p2, p3 };
    }

    function renderProDrawingsOverlay(ctx, st, meta, candles, ts, ser, plotRight, plotBottom, isLight, isGlobal, chipWrap) {
        let count = 0;

        // Pending pick preview markers for TV2-09
        if (state.proDrawMode && state.proDrawPoints.length) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(4, 0, plotRight - 4, plotBottom);
            ctx.clip();
            state.proDrawPoints.forEach((pt, pi) => {
                const x = ts.logicalToCoordinate(pt.idx);
                const y = ser.priceToCoordinate(pt.price);
                if (x == null || y == null) return;
                ctx.fillStyle = '#a855f7';
                ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(x, y, 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.font = 'bold 11px Pretendard, sans-serif';
                ctx.fillStyle = isLight ? '#6b21a8' : '#e9d5ff';
                ctx.fillText(`P${pi + 1}`, x + 7, y - 6);
            });
            ctx.restore();
        }

        const list = getProDrawingsForCode(meta.code);
        if (!list.length) return 0;

        const upColor = isGlobal ? 'rgba(16, 185, 129, 0.72)' : 'rgba(239, 68, 68, 0.72)';
        const dnColor = isGlobal ? 'rgba(239, 68, 68, 0.72)' : 'rgba(59, 130, 246, 0.72)';
        const upFill = isGlobal ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)';
        const dnFill = isGlobal ? 'rgba(239, 68, 68, 0.28)' : 'rgba(59, 130, 246, 0.28)';

        // Estimate candle body width from adjacent logical coordinates
        let barStepPx = 7;
        try {
            const cA = ts.logicalToCoordinate(Math.max(0, candles.length - 2));
            const cB = ts.logicalToCoordinate(candles.length - 1);
            if (cA != null && cB != null && Math.abs(cB - cA) > 1) {
                barStepPx = Math.max(2.5, Math.min(24, Math.abs(cB - cA)));
            }
        } catch (e) {}

        list.forEach((dr, drIdx) => {
            if (dr && dr.hidden) return;
            if (dr.kind === 'bar_pattern') {
                const sIdx = findBarIndexByTime(candles, dr.startTime);
                const eIdx = findBarIndexByTime(candles, dr.endTime);
                if (sIdx < 0 || eIdx < 0) return;
                const tgtIdx = dr.targetTime ? findBarIndexByTime(candles, dr.targetTime) : candles.length - 1;
                const res = computeBarsPatternGhost(candles, sIdx, eIdx, tgtIdx >= 0 ? tgtIdx : candles.length - 1, {
                    shiftBars: dr.shiftBars || 0,
                    inverted: !!dr.inverted,
                });
                if (!res) return;

                ctx.save();
                ctx.beginPath();
                ctx.rect(4, 0, plotRight - 4, plotBottom);
                ctx.clip();

                // 1) Dashed source bounding box
                const sx1 = ts.logicalToCoordinate(res.startIdx);
                const sx2 = ts.logicalToCoordinate(res.endIdx);
                const syTop = ser.priceToCoordinate(res.srcMax);
                const syBot = ser.priceToCoordinate(res.srcMin);
                if (sx1 != null && sx2 != null && syTop != null && syBot != null) {
                    const bx = Math.min(sx1, sx2) - barStepPx * 0.4;
                    const bw = Math.abs(sx2 - sx1) + barStepPx * 0.8;
                    const by = Math.min(syTop, syBot) - 4;
                    const bh = Math.abs(syBot - syTop) + 8;
                    ctx.fillStyle = isLight ? 'rgba(168, 85, 247, 0.06)' : 'rgba(192, 132, 252, 0.07)';
                    ctx.fillRect(bx, by, bw, bh);
                    ctx.strokeStyle = isLight ? 'rgba(126, 34, 206, 0.55)' : 'rgba(192, 132, 252, 0.55)';
                    ctx.lineWidth = 1.2;
                    ctx.setLineDash([4, 3]);
                    ctx.strokeRect(bx, by, bw, bh);
                    ctx.setLineDash([]);
                }

                // 2) Ghost candles
                const bodyW = Math.max(2, Math.min(14, barStepPx * 0.66));
                let firstX = null, firstY = null;
                res.ghostBars.forEach(gb => {
                    const gx = ts.logicalToCoordinate(gb.logical);
                    if (gx == null || gx < 4 || gx > plotRight) return;
                    const yo = ser.priceToCoordinate(gb.open);
                    const yc = ser.priceToCoordinate(gb.close);
                    const yh = ser.priceToCoordinate(gb.high);
                    const yl = ser.priceToCoordinate(gb.low);
                    if (yo == null || yc == null || yh == null || yl == null) return;
                    if (firstX == null) {
                        firstX = gx; firstY = Math.min(yh, yo, yc);
                        const hyMid = Math.max(12, Math.min(plotBottom - 12, (yo + yc) * 0.5));
                        state._dragHandles.push({ kind: 'bar_pattern', id: dr.id, code: meta.code, handle: 'target', x: gx, y: hyMid });
                        ctx.save();
                        ctx.fillStyle = isLight ? '#ffffff' : '#0f172a';
                        ctx.strokeStyle = isLight ? '#7e22ce' : '#c084fc';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.arc(gx, hyMid, 4.5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                        ctx.restore();
                    }
                    ctx.strokeStyle = gb.isUp ? upColor : dnColor;
                    ctx.fillStyle = gb.isUp ? upFill : dnFill;
                    ctx.lineWidth = 1.1;
                    // Wick
                    ctx.beginPath();
                    ctx.moveTo(Math.round(gx) + 0.5, yh);
                    ctx.lineTo(Math.round(gx) + 0.5, yl);
                    ctx.stroke();
                    // Body
                    const topY = Math.min(yo, yc);
                    const botY = Math.max(yo, yc);
                    const bh = Math.max(1.8, botY - topY);
                    ctx.fillRect(gx - bodyW / 2, topY, bodyW, bh);
                    ctx.strokeRect(gx - bodyW / 2, topY, bodyW, bh);
                });

                ctx.restore();

                const chipX = firstX != null ? Math.max(8, Math.min(plotRight - 275, firstX - 10)) : (14 + drIdx * 16);
                const chipY = firstY != null ? Math.max(6, Math.min(plotBottom - 36, firstY - 26)) : (36 + drIdx * 28);
                const chip = document.createElement('div');
                chip.className = 'tv2-pro-chip';
                chip.dataset.tv2ProKind = 'bar_pattern';
                chip.style.left = `${Math.round(chipX)}px`;
                chip.style.top = `${Math.round(chipY)}px`;
                const pctStr = `${res.totalPct >= 0 ? '+' : ''}${res.totalPct.toFixed(1)}%`;
                chip.innerHTML = `
                    <span>👻 바패턴 (${res.barCount}봉 · <b>${pctStr}</b>${res.inverted ? ' 반전' : ''})</span>
                    <button type="button" class="tv2-pro-mini" data-pd-act="left" title="왼쪽 5봉 이동">◀</button>
                    <button type="button" class="tv2-pro-mini" data-pd-act="right" title="오른쪽 5봉 이동">▶</button>
                    <button type="button" class="tv2-pro-mini" data-pd-act="flip" title="상하 반전">⇅</button>
                    <button type="button" class="tv2-vp-x" data-pd-act="del" aria-label="바패턴 삭제">✕</button>
                `;
                chip.querySelector('[data-pd-act="left"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    updateProDrawing(meta.code, dr.id, { shiftBars: (dr.shiftBars || 0) - 5 });
                });
                chip.querySelector('[data-pd-act="right"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    updateProDrawing(meta.code, dr.id, { shiftBars: (dr.shiftBars || 0) + 5 });
                });
                chip.querySelector('[data-pd-act="flip"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    updateProDrawing(meta.code, dr.id, { inverted: !dr.inverted });
                });
                chip.querySelector('[data-pd-act="del"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    removeProDrawing(meta.code, dr.id);
                    showToast('바 패턴 고스트 삭제 완료');
                });
                chipWrap.appendChild(chip);
                count += 1;
            } else if (dr.kind === 'reg_channel') {
                const sIdx = findBarIndexByTime(candles, dr.startTime);
                const eIdx = findBarIndexByTime(candles, dr.endTime);
                if (sIdx < 0 || eIdx < 0) return;
                const reg = computeRegressionChannel(candles, sIdx, eIdx);
                if (!reg) return;
                const ext = dr.extendRight !== false ? 20 : 0;
                const endLog = reg.endIdx + ext;
                const endK = (reg.barCount - 1) + ext;
                const x1 = ts.logicalToCoordinate(reg.startIdx);
                const x2 = ts.logicalToCoordinate(endLog);
                if (x1 == null || x2 == null) return;

                // [v203 P2] Log-scale safe price clamping so steep downtrend rails never drop <= 0 and vanish
                const isLogMode = !!(st.logScale || (window.ChartWorkspacePro && window.ChartWorkspacePro.getState && Number(window.ChartWorkspacePro.getState().priceScaleMode) === 1));
                const minLogPx = Math.max(1e-6, Math.min(Number(candles[reg.startIdx]?.low || 1), Number(candles[reg.endIdx]?.low || 1)) * 0.05);
                const safeCoordY = (val) => ser.priceToCoordinate(isLogMode && val <= 0 ? minLogPx : val);
                const ptY = (k, mult) => safeCoordY(reg.intercept + reg.slope * k + mult * reg.sigma);
                const yM1 = ptY(0, 0), yM2 = ptY(endK, 0);
                const yU1 = ptY(0, 1), yU2 = ptY(endK, 1);
                const yD1 = ptY(0, -1), yD2 = ptY(endK, -1);
                const yU21 = ptY(0, 2), yU22 = ptY(endK, 2);
                const yD21 = ptY(0, -2), yD22 = ptY(endK, -2);
                if ([yM1, yM2, yU21, yU22, yD21, yD22].some(v => v == null)) return;
                // [v226 U6] Record draggable start/end handles for OLS Regression Channel
                const xEndReg = ts.logicalToCoordinate(reg.endIdx);
                const yEndReg = ptY(reg.barCount - 1, 0);
                if (xEndReg != null && yEndReg != null) {
                    const regSwapped = sIdx > eIdx;
                    state._dragHandles.push(
                        { kind: 'reg_channel', id: dr.id, code: meta.code, handle: regSwapped ? 'end' : 'start', x: x1, y: yM1 },
                        { kind: 'reg_channel', id: dr.id, code: meta.code, handle: regSwapped ? 'start' : 'end', x: xEndReg, y: yEndReg }
                    );
                }

                ctx.save();
                ctx.beginPath();
                ctx.rect(4, 0, plotRight - 4, plotBottom);
                ctx.clip();

                // ±2σ outer shaded channel
                ctx.fillStyle = isLight ? 'rgba(14, 165, 233, 0.08)' : 'rgba(56, 189, 248, 0.08)';
                ctx.beginPath();
                ctx.moveTo(x1, yU21);
                ctx.lineTo(x2, yU22);
                ctx.lineTo(x2, yD22);
                ctx.lineTo(x1, yD21);
                ctx.closePath();
                ctx.fill();

                // ±1σ inner shaded band
                if (yU1 != null && yU2 != null && yD1 != null && yD2 != null) {
                    ctx.fillStyle = isLight ? 'rgba(14, 165, 233, 0.07)' : 'rgba(56, 189, 248, 0.07)';
                    ctx.beginPath();
                    ctx.moveTo(x1, yU1);
                    ctx.lineTo(x2, yU2);
                    ctx.lineTo(x2, yD2);
                    ctx.lineTo(x1, yD1);
                    ctx.closePath();
                    ctx.fill();
                }

                // ±2σ outer solid rails
                ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(x1, yU21); ctx.lineTo(x2, yU22);
                ctx.moveTo(x1, yD21); ctx.lineTo(x2, yD22);
                ctx.stroke();

                // ±1σ dashed lines
                if (yU1 != null && yU2 != null && yD1 != null && yD2 != null) {
                    ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.55)' : 'rgba(125, 211, 252, 0.55)';
                    ctx.lineWidth = 1.1;
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.moveTo(x1, yU1); ctx.lineTo(x2, yU2);
                    ctx.moveTo(x1, yD1); ctx.lineTo(x2, yD2);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                // Center OLS regression midline
                ctx.strokeStyle = isLight ? '#d97706' : '#fbbf24';
                ctx.lineWidth = 1.9;
                ctx.beginPath();
                ctx.moveTo(x1, yM1);
                ctx.lineTo(x2, yM2);
                ctx.stroke();

                // [v230 UP-4] Visible draggable anchor handles on OLS regression channel endpoints
                if (xEndReg != null && yEndReg != null) {
                    [[x1, yM1], [xEndReg, yEndReg]].forEach(([hx, hy]) => {
                        ctx.fillStyle = isLight ? '#ffffff' : '#0f172a';
                        ctx.strokeStyle = isLight ? '#d97706' : '#fbbf24';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                    });
                }

                ctx.restore();

                const chip = document.createElement('div');
                chip.className = 'tv2-pro-chip';
                chip.dataset.tv2ProKind = 'reg_channel';
                chip.style.left = `${Math.round(Math.max(8, Math.min(plotRight - 285, x1 + 4)))}px`;
                chip.style.top = `${Math.round(Math.max(6, Math.min(plotBottom - 36, Math.min(yU21, yM1) - 24)))}px`;
                chip.innerHTML = `
                    <span>📐 회귀채널 (${reg.barCount}봉) · R² <b>${reg.r2.toFixed(2)}</b> · ${reg.slopePct >= 0 ? '+' : ''}${reg.slopePct.toFixed(2)}%/봉</span>
                    <button type="button" class="tv2-pro-mini${ext ? ' is-on' : ''}" data-pd-act="ext" title="우측 +20봉 연장 토글">연장</button>
                    <button type="button" class="tv2-vp-x" data-pd-act="del" aria-label="회귀채널 삭제">✕</button>
                `;
                chip.querySelector('[data-pd-act="ext"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    updateProDrawing(meta.code, dr.id, { extendRight: !(dr.extendRight !== false) });
                });
                chip.querySelector('[data-pd-act="del"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    removeProDrawing(meta.code, dr.id);
                    showToast('선형회귀 채널 삭제 완료');
                });
                chipWrap.appendChild(chip);
                count += 1;
            } else if (dr.kind === 'pitchfork' && dr.p1 && dr.p2 && dr.p3) {
                const i1 = findBarIndexByTime(candles, dr.p1.time);
                const i2 = findBarIndexByTime(candles, dr.p2.time);
                const i3 = findBarIndexByTime(candles, dr.p3.time);
                if (i1 < 0 || i2 < 0 || i3 < 0) return;
                const geom = computePitchforkGeometry(
                    { idx: i1, price: dr.p1.price },
                    { idx: i2, price: dr.p2.price },
                    { idx: i3, price: dr.p3.price },
                    dr.mode || 'andrews'
                );
                if (!geom) return;

                const isLogPf = !!(st.logScale || (window.ChartWorkspacePro && window.ChartWorkspacePro.getState && Number(window.ChartWorkspacePro.getState().priceScaleMode) === 1));
                const minPfPx = Math.max(1e-6, Math.min(dr.p1.price, dr.p2.price, dr.p3.price) * 0.05);
                const toXY = (pt) => {
                    const x = ts.logicalToCoordinate(pt.idx);
                    const pVal = (isLogPf && pt.price <= 0) ? minPfPx : pt.price;
                    const y = ser.priceToCoordinate(pVal);
                    return (x != null && y != null) ? { x, y } : null;
                };
                const oXY = toXY(geom.origin);
                const p1XY = toXY(geom.p1);
                const p2XY = toXY(geom.p2);
                const p3XY = toXY(geom.p3);
                const medEnd = toXY(geom.medianEnd);
                const upEnd = toXY(geom.upperEnd);
                const loEnd = toXY(geom.lowerEnd);
                const hUpS = toXY(geom.halfUpperStart);
                const hUpE = toXY(geom.halfUpperEnd);
                const hLoS = toXY(geom.halfLowerStart);
                const hLoE = toXY(geom.halfLowerEnd);
                if (!oXY || !p1XY || !p2XY || !p3XY || !medEnd || !upEnd || !loEnd) return;

                ctx.save();
                ctx.beginPath();
                ctx.rect(4, 0, plotRight - 4, plotBottom);
                ctx.clip();

                // Translucent upper & lower fork channels
                ctx.fillStyle = isLight ? 'rgba(16, 185, 129, 0.08)' : 'rgba(52, 211, 153, 0.075)';
                ctx.beginPath();
                ctx.moveTo(p2XY.x, p2XY.y);
                ctx.lineTo(upEnd.x, upEnd.y);
                ctx.lineTo(medEnd.x, medEnd.y);
                ctx.lineTo((p2XY.x + p3XY.x) / 2, (p2XY.y + p3XY.y) / 2);
                ctx.closePath();
                ctx.fill();

                ctx.fillStyle = isLight ? 'rgba(245, 158, 11, 0.08)' : 'rgba(251, 191, 36, 0.075)';
                ctx.beginPath();
                ctx.moveTo(p3XY.x, p3XY.y);
                ctx.lineTo(loEnd.x, loEnd.y);
                ctx.lineTo(medEnd.x, medEnd.y);
                ctx.lineTo((p2XY.x + p3XY.x) / 2, (p2XY.y + p3XY.y) / 2);
                ctx.closePath();
                ctx.fill();

                // Connector P2-P3
                ctx.strokeStyle = isLight ? 'rgba(100, 116, 139, 0.55)' : 'rgba(148, 163, 184, 0.55)';
                ctx.lineWidth = 1.1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(p2XY.x, p2XY.y);
                ctx.lineTo(p3XY.x, p3XY.y);
                ctx.stroke();

                // Internal ±50% dotted warning lines
                if (hUpS && hUpE && hLoS && hLoE) {
                    ctx.strokeStyle = isLight ? 'rgba(15, 118, 110, 0.45)' : 'rgba(94, 234, 212, 0.42)';
                    ctx.beginPath();
                    ctx.moveTo(hUpS.x, hUpS.y); ctx.lineTo(hUpE.x, hUpE.y);
                    ctx.moveTo(hLoS.x, hLoS.y); ctx.lineTo(hLoE.x, hLoE.y);
                    ctx.stroke();
                }
                ctx.setLineDash([]);

                // Upper & Lower Prongs
                ctx.strokeStyle = isLight ? '#059669' : '#34d399';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(p2XY.x, p2XY.y); ctx.lineTo(upEnd.x, upEnd.y);
                ctx.moveTo(p3XY.x, p3XY.y); ctx.lineTo(loEnd.x, loEnd.y);
                ctx.stroke();

                // Median Line
                ctx.strokeStyle = isLight ? '#d97706' : '#fbbf24';
                ctx.lineWidth = 2;
                ctx.beginPath();
                // [v219 Track B-3] Record Pitchfork P1/P2/P3 draggable vertex handles
                state._dragHandles.push(
                    { kind: 'pitchfork', id: dr.id, code: meta.code, handle: 'p1', x: p1XY.x, y: p1XY.y },
                    { kind: 'pitchfork', id: dr.id, code: meta.code, handle: 'p2', x: p2XY.x, y: p2XY.y },
                    { kind: 'pitchfork', id: dr.id, code: meta.code, handle: 'p3', x: p3XY.x, y: p3XY.y }
                );
                ctx.moveTo(oXY.x, oXY.y);
                ctx.lineTo(medEnd.x, medEnd.y);
                ctx.stroke();

                // Pivot dots P1, P2, P3
                [[p1XY, 'P1'], [p2XY, 'P2'], [p3XY, 'P3']].forEach(([pt, lbl]) => {
                    ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                    ctx.strokeStyle = '#fbbf24';
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    ctx.font = 'bold 10px Pretendard, sans-serif';
                    ctx.fillStyle = isLight ? '#b45309' : '#fde68a';
                    ctx.fillText(lbl, pt.x + 6, pt.y - 5);
                });

                ctx.restore();

                const modeLabels = { andrews: '정통', schiff: '쉬프', mod_schiff: '수정쉬프' };
                const modeOrder = ['andrews', 'schiff', 'mod_schiff'];
                const curMode = dr.mode || 'andrews';
                const chip = document.createElement('div');
                chip.className = 'tv2-pro-chip';
                chip.dataset.tv2ProKind = 'pitchfork';
                chip.style.left = `${Math.round(Math.max(8, Math.min(plotRight - 275, p1XY.x + 4)))}px`;
                chip.style.top = `${Math.round(Math.max(6, Math.min(plotBottom - 36, p1XY.y - 24)))}px`;
                chip.innerHTML = `
                    <span>🔱 피치포크 (<b>${modeLabels[curMode] || '정통'}</b>)</span>
                    <button type="button" class="tv2-pro-mini" data-pd-act="mode" title="정통 / 쉬프 / 수정쉬프 전환">모드</button>
                    <button type="button" class="tv2-vp-x" data-pd-act="del" aria-label="피치포크 삭제">✕</button>
                `;
                chip.querySelector('[data-pd-act="mode"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    const nextMode = modeOrder[(modeOrder.indexOf(curMode) + 1) % modeOrder.length];
                    updateProDrawing(meta.code, dr.id, { mode: nextMode });
                    showToast(`🔱 피치포크 모드: ${modeLabels[nextMode]}`);
                });
                chip.querySelector('[data-pd-act="del"]').addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    removeProDrawing(meta.code, dr.id);
                    showToast('앤드류스 피치포크 삭제 완료');
                });
                chipWrap.appendChild(chip);
                count += 1;
            }
        });

        return count;
    }

    function setProDrawMode(mode) {
        if (mode) setFrvpPickMode(false);
        state.proDrawMode = mode || null;
        state.proDrawPoints = [];
        closeProDrawMenu();
        const btn = document.getElementById('tv2-btn-prodraw');
        if (btn) btn.classList.toggle('active', !!state.proDrawMode);
        const host = document.getElementById('cs-chart-canvas-box');
        if (host) host.classList.toggle('tv2-picking-vp', !!(state.vpPickingMode || state.proDrawMode));
        if (mode === 'bar_pattern') {
            showToast('👻 바 패턴 고스트: 복제할 원본 시작봉 → 종료봉을 클릭하세요 (Esc 취소)');
        } else if (mode === 'reg_channel') {
            showToast('📐 선형회귀 채널: 시작봉 → 종료봉 2점을 클릭하세요 (Esc 취소)');
        } else if (mode === 'pitchfork') {
            showToast('🔱 앤드류스 피치포크: P1(기점) → P2(스윙 고/저) → P3(되돌림) 3점을 클릭하세요 (Esc 취소)');
        }
        renderVolumeProfiles();
    }

    function addQuickProDrawing(kind) {
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!meta || candles.length < 15) return null;
        closeProDrawMenu();
        if (kind === 'bar_pattern') {
            const hi = candles.length - 1;
            const lo = Math.max(0, hi - Math.min(20, Math.floor(candles.length / 3)));
            const entry = addProDrawing(meta.code, {
                kind: 'bar_pattern',
                startTime: candles[lo].time,
                endTime: candles[hi].time,
                targetTime: candles[hi].time,
                shiftBars: 1,
                inverted: false,
            });
            showToast(`👻 최근 ${hi - lo + 1}봉 바 패턴 고스트 복제 완료`);
            return entry;
        }
        if (kind === 'reg_channel') {
            const hi = candles.length - 1;
            const lo = Math.max(0, hi - Math.min(59, candles.length - 5));
            const entry = addProDrawing(meta.code, {
                kind: 'reg_channel',
                startTime: candles[lo].time,
                endTime: candles[hi].time,
                extendRight: true,
            });
            showToast(`📐 최근 ${hi - lo + 1}봉 OLS 선형회귀 채널 작도 완료`);
            return entry;
        }
        if (kind === 'pitchfork') {
            const sw = autoDetectSwingPitchfork(candles);
            if (!sw) return null;
            const entry = addProDrawing(meta.code, {
                kind: 'pitchfork',
                p1: sw.p1,
                p2: sw.p2,
                p3: sw.p3,
                mode: 'andrews',
            });
            showToast('🔱 자동 스윙 앤드류스 피치포크 작도 완료');
            return entry;
        }
        return null;
    }

    function handleProDrawCanvasClick(e) {
        if (!state.proDrawMode) return false;
        if (e.button !== 0) return false;
        if (e.target && e.target.closest && e.target.closest('button, .tv2-vp-chip, .tv2-pro-chip, #tv2-ctx-menu, #tv2-prodraw-pop, #tvp-fav-draw-bar')) return false;
        const host = document.getElementById('cs-chart-canvas-box');
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!host || !st || !st.chartInstance || !st.candlestickSeries || !meta || !candles.length) return false;

        const rect = host.getBoundingClientRect();
        const rx = e.clientX - rect.left;
        const ry = e.clientY - rect.top;
        const logical = st.chartInstance.timeScale().coordinateToLogical(rx);
        if (logical == null || !Number.isFinite(logical)) return false;
        const idx = Math.max(0, Math.min(candles.length - 1, Math.round(logical)));
        const bar = candles[idx];
        if (!bar) return false;
        let px = Number(bar.close);
        try {
            const cp = st.candlestickSeries.coordinateToPrice(ry);
            if (Number.isFinite(cp) && cp > 0) px = roundPx(cp, meta.code) || cp;
        } catch (err) {}

        e.stopPropagation();
        state.proDrawPoints.push({ idx, time: bar.time, price: px });

        const fmtBlindSafeDate = (t, barIdx) => {
            if (document.body && document.body.classList.contains('tv2-replay-blind')) {
                return Number.isFinite(barIdx) ? `Bar #${barIdx + 1}` : 'BLIND';
            }
            return candleTimeToYmd(t);
        };
        if (state.proDrawMode === 'bar_pattern') {
            if (state.proDrawPoints.length === 1) {
                showToast(`👻 시작봉 선택 (${fmtBlindSafeDate(bar.time, idx)}) — 종료봉을 클릭하세요`);
                renderVolumeProfiles();
            } else {
                const [pA, pB] = state.proDrawPoints;
                const lo = Math.min(pA.idx, pB.idx);
                const hi = Math.max(pA.idx, pB.idx);
                setProDrawMode(null);
                if (hi - lo < 1) {
                    showToast('최소 2봉 이상 구간을 선택해 주세요');
                    return true;
                }
                addProDrawing(meta.code, {
                    kind: 'bar_pattern',
                    startTime: candles[lo].time,
                    endTime: candles[hi].time,
                    targetTime: candles[candles.length - 1].time,
                    shiftBars: 1,
                    inverted: false,
                });
                showToast(`👻 바 패턴 고스트 (${hi - lo + 1}봉) 복제 완료`);
            }
            return true;
        }

        if (state.proDrawMode === 'reg_channel') {
            if (state.proDrawPoints.length === 1) {
                showToast(`📐 시작봉 선택 (${fmtBlindSafeDate(bar.time, idx)}) — 종료봉을 클릭하세요`);
                renderVolumeProfiles();
            } else {
                const [pA, pB] = state.proDrawPoints;
                const lo = Math.min(pA.idx, pB.idx);
                const hi = Math.max(pA.idx, pB.idx);
                setProDrawMode(null);
                if (hi - lo < 2) {
                    showToast('선형회귀 채널은 최소 3봉 이상 구간을 선택해 주세요');
                    return true;
                }
                addProDrawing(meta.code, {
                    kind: 'reg_channel',
                    startTime: candles[lo].time,
                    endTime: candles[hi].time,
                    extendRight: true,
                });
                showToast(`📐 선형회귀 채널 (${hi - lo + 1}봉) 작도 완료`);
            }
            return true;
        }

        if (state.proDrawMode === 'pitchfork') {
            if (state.proDrawPoints.length < 3) {
                showToast(`🔱 P${state.proDrawPoints.length} 선택 (${fmtBlindSafeDate(bar.time, idx)}) — P${state.proDrawPoints.length + 1} 지점을 클릭하세요`);
                renderVolumeProfiles();
            } else {
                const [p1, p2, p3] = state.proDrawPoints;
                setProDrawMode(null);
                addProDrawing(meta.code, {
                    kind: 'pitchfork',
                    p1,
                    p2,
                    p3,
                    mode: 'andrews',
                });
                showToast('🔱 앤드류스 피치포크 작도 완료');
            }
            return true;
        }
        return false;
    }

    function closeProDrawMenu() {
        state.proDrawMenuOpen = false;
        const pop = document.getElementById('tv2-prodraw-pop');
        if (pop) pop.remove();
    }

    function toggleProDrawMenu(anchorBtn) {
        if (state.proDrawMenuOpen) {
            closeProDrawMenu();
            return;
        }
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const existingCnt = meta ? getProDrawingsForCode(meta.code).length : 0;
        state.proDrawMenuOpen = true;
        let pop = document.getElementById('tv2-prodraw-pop');
        if (pop) pop.remove();
        pop = document.createElement('div');
        pop.id = 'tv2-prodraw-pop';
        pop.className = 'tv2-prodraw-pop';
        pop.setAttribute('role', 'menu');
        pop.innerHTML = `
            <div class="tv2-pd-head">📐 프로 작도 도구 <span class="tv2-pd-sub">TV2-09</span></div>
            <button type="button" class="tv2-pd-item" data-pd-pick="bar_pattern">👻 바 패턴 고스트 복제 <span>2점 클릭</span></button>
            <button type="button" class="tv2-pd-item is-quick" data-pd-quick="bar_pattern">⚡ 최근 20봉 고스트 즉시 복제 <span>원클릭</span></button>
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-pd-item" data-pd-pick="reg_channel">📐 OLS 선형회귀 채널 (±1σ/±2σ) <span>2점 클릭</span></button>
            <button type="button" class="tv2-pd-item is-quick" data-pd-quick="reg_channel">⚡ 최근 60봉 회귀채널 즉시 작도 <span>원클릭</span></button>
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-pd-item" data-pd-pick="pitchfork">🔱 앤드류스 피치포크 (정통·쉬프) <span>3점 클릭</span></button>
            <button type="button" class="tv2-pd-item is-quick" data-pd-quick="pitchfork">⚡ 자동 스윙 피치포크 즉시 작도 <span>원클릭</span></button>
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-pd-item is-quick" data-pd-util="mtf">🧭 인과적 MTF 합류 매트릭스 ${state.mtfMatrixOpen ? '(ON)' : '(OFF)'} <span>0-API</span></button>
            <button type="button" class="tv2-pd-item is-quick" data-pd-util="snapshot">📸 고해상도 멀티레이어 PNG 스냅샷 <span>2× PNG</span></button>
            ${existingCnt > 0 ? `<div class="tv2-ctx-sep"></div><button type="button" class="tv2-pd-item is-danger" data-pd-clear="1">🗑️ 프로 작도 모두 삭제 (${existingCnt}개)</button>` : ''}
        `;
        document.body.appendChild(pop);
        const r = anchorBtn.getBoundingClientRect();
        const pw = pop.offsetWidth || 268;
        const left = Math.max(8, Math.min(window.innerWidth - pw - 12, r.left));
        const top = Math.min(window.innerHeight - (pop.offsetHeight || 280) - 10, r.bottom + 6);
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;

        pop.querySelectorAll('[data-pd-pick]').forEach(b => {
            b.addEventListener('click', (ev) => {
                ev.stopPropagation();
                setProDrawMode(b.getAttribute('data-pd-pick'));
            });
        });
        pop.querySelectorAll('[data-pd-quick]').forEach(b => {
            b.addEventListener('click', (ev) => {
                ev.stopPropagation();
                addQuickProDrawing(b.getAttribute('data-pd-quick'));
            });
        });
        pop.querySelectorAll('[data-pd-util]').forEach(b => {
            b.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const u = b.getAttribute('data-pd-util');
                closeProDrawMenu();
                if (u === 'mtf') toggleMtfConfluenceMatrix();
                else if (u === 'snapshot') captureMultiLayerChartPng();
            });
        });
        const clr = pop.querySelector('[data-pd-clear]');
        if (clr) {
            clr.addEventListener('click', (ev) => {
                ev.stopPropagation();
                closeProDrawMenu();
                if (meta) clearProDrawingsForCode(meta.code);
                showToast('프로 작도를 모두 삭제했습니다');
            });
        }
    }

    function setFrvpPickMode(active) {
        if (active) {
            state.proDrawMode = null;
            state.proDrawPoints = [];
            const pb = document.getElementById('tv2-btn-prodraw');
            if (pb) pb.classList.remove('active');
        }
        state.vpPickingMode = active ? 'frvp' : null;
        state.vpPickStart = null;
        const btn = document.getElementById('tv2-btn-frvp');
        if (btn) btn.classList.toggle('active', !!state.vpPickingMode);
        const host = document.getElementById('cs-chart-canvas-box');
        if (host) host.classList.toggle('tv2-picking-vp', !!(state.vpPickingMode || state.proDrawMode));
        if (active) {
            showToast('📊 고정 구간 매물대: 시작 캔들 클릭 → 종료 캔들 클릭 (Esc 취소)');
        }
        renderVolumeProfiles();
    }

    function handleFrvpCanvasClick(e) {
        if (handleProDrawCanvasClick(e)) return;
        if (state.vpPickingMode !== 'frvp') return;
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('button, .tv2-vp-chip, #tv2-ctx-menu, #tvp-fav-draw-bar')) return;
        const host = document.getElementById('cs-chart-canvas-box');
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!host || !st || !st.chartInstance || !meta || !candles.length) return;

        const rect = host.getBoundingClientRect();
        const rx = e.clientX - rect.left;
        const logical = st.chartInstance.timeScale().coordinateToLogical(rx);
        if (logical == null || !Number.isFinite(logical)) return;
        const idx = Math.max(0, Math.min(candles.length - 1, Math.round(logical)));
        const bar = candles[idx];
        if (!bar) return;

        e.stopPropagation();
        if (!state.vpPickStart) {
            state.vpPickStart = { time: bar.time, idx };
            const _vpLbl = (document.body && document.body.classList.contains('tv2-replay-blind')) ? `Bar #${idx + 1}` : candleTimeToYmd(bar.time);
            showToast(`📊 시작봉 선택 (${_vpLbl}) — 종료 캔들을 클릭하세요`);
            renderVolumeProfiles();
        } else {
            const startTime = state.vpPickStart.time;
            const endTime = bar.time;
            setFrvpPickMode(false);
            addVolumeProfile(meta.code, { mode: 'frvp', startTime, endTime });
            showToast('📊 고정 구간 매물대(FRVP) 작도 완료');
        }
    }

    // =========================================================================
    // TV2-01: Supercharts Canvas Right-Click Context Menu
    // =========================================================================
    function hideContextMenu() {
        const m = document.getElementById('tv2-ctx-menu');
        if (m) m.style.display = 'none';
    }

    function openContextMenu(e) {
        const host = document.getElementById('cs-chart-canvas-box');
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!host || !st || !st.chartInstance || !st.candlestickSeries || !meta || !candles.length) return;

        const rect = host.getBoundingClientRect();
        const rx = e.clientX - rect.left;
        const ry = e.clientY - rect.top;

        let rawPx = null;
        try { rawPx = st.candlestickSeries.coordinateToPrice(ry); } catch (err) {}
        const px = roundPx(rawPx, meta.code);
        const curClose = Number(candles[candles.length - 1].close || 0);

        let barIdx = candles.length - 1;
        try {
            const lg = st.chartInstance.timeScale().coordinateToLogical(rx);
            if (lg != null && Number.isFinite(lg)) {
                barIdx = Math.max(0, Math.min(candles.length - 1, Math.round(lg)));
            }
        } catch (err) {}
        const bar = candles[barIdx] || candles[candles.length - 1];
        const barYmd = candleTimeToYmd(bar.time);

        let menu = document.getElementById('tv2-ctx-menu');
        if (!menu) {
            menu = document.createElement('div');
            menu.id = 'tv2-ctx-menu';
            menu.className = 'tv2-ctx-menu';
            menu.setAttribute('role', 'menu');
            document.body.appendChild(menu);
        }

        const cwpSt = (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.getState === 'function')
            ? window.ChartWorkspacePro.getState()
            : { priceScaleMode: st.logScale ? 1 : 0 };
        const curScale = Number(cwpSt.priceScaleMode || 0);
        const hasVps = getProfilesForCode(meta.code).length > 0;
        const pxStr = px > 0 ? fmtPx(px, meta.code) : '-';
        const isBlindNow = document.body.classList.contains('tv2-replay-blind');
        const isRatioNow = !!(window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode());
        const dispName = isBlindNow ? '🙈 블라인드 종목' : meta.name;
        const dispDate = isBlindNow ? 'BLIND' : barYmd;
        const canAlertHere = px > 0 && !isRatioNow && !st.replayMode;
        const canHlineHere = px > 0 && !isRatioNow;
        const canCalcHere = px > 0 && curClose > 0 && !isRatioNow && !isBlindNow;

        menu.innerHTML = `
            <div class="tv2-ctx-hdr">
                <strong>${esc(dispName)}</strong>
                <span>${esc(dispDate)} · ${esc(pxStr)}</span>
            </div>
            ${canAlertHere ? `<button type="button" class="tv2-ctx-item" data-tv2-act="alert">🔔 이 가격에 알림 추가 <b>${esc(pxStr)}</b></button>` : ''}
            ${canHlineHere ? `<button type="button" class="tv2-ctx-item" data-tv2-act="hline">➖ 이 가격에 수평선 작도</button>` : ''}
            ${canCalcHere ? `<button type="button" class="tv2-ctx-item" data-tv2-act="calc1r">📐 이 가격으로 1R 계산기 열기</button>` : ''}
            <div class="tv2-ctx-sep"></div>
            ${isRatioNow ? '' : `<button type="button" class="tv2-ctx-item" data-tv2-act="avp">⚓ 이 봉(${esc(dispDate)})부터 앵커드 매물대 (AVP)</button>
            <button type="button" class="tv2-ctx-item" data-tv2-act="frvp">📊 고정 구간 매물대 (FRVP 2점 지정)</button>`}
            ${hasVps ? '<button type="button" class="tv2-ctx-item is-danger" data-tv2-act="clear-vp">🗑️ 구간·앵커드 매물대 모두 삭제</button>' : ''}
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-ctx-item" data-tv2-act="replay">⏪ 이 시점(${esc(dispDate)})부터 바 리플레이</button>
            ${isBlindNow ? '' : '<button type="button" class="tv2-ctx-item" data-tv2-act="goto">📅 지정 날짜 이동 (Alt+G)</button>'}
            <div class="tv2-ctx-sep"></div>
            <div class="tv2-ctx-scale-row">
                <span class="tv2-ctx-scale-lbl">축:</span>
                <button type="button" class="tv2-ctx-chip${curScale === 0 ? ' active' : ''}" data-tv2-scale="0">일반</button>
                <button type="button" class="tv2-ctx-chip${curScale === 1 ? ' active' : ''}" data-tv2-scale="1">로그</button>
                <button type="button" class="tv2-ctx-chip${curScale === 2 ? ' active' : ''}" data-tv2-scale="2">%</button>
                <button type="button" class="tv2-ctx-chip${curScale === 3 ? ' active' : ''}" data-tv2-scale="3">100</button>
                <button type="button" class="tv2-ctx-chip${st.invertPriceScale ? ' active' : ''}" data-tv2-act="invert">↕반전</button>
            </div>
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-ctx-item" data-tv2-act="reset-view">🔄 차트 자동 맞춤 (Reset View)</button>
            <button type="button" class="tv2-ctx-item" data-tv2-act="copy-ohlc">📋 커서 봉 OHLC 복사</button>
        `;

        menu.querySelectorAll('[data-tv2-scale]').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const m = Number(btn.getAttribute('data-tv2-scale'));
                if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.setPriceScaleMode === 'function') {
                    window.ChartWorkspacePro.setPriceScaleMode(m);
                }
                hideContextMenu();
                showToast(`가격축 전환: ${['일반', '로그', '% 변화율', '100 기준선'][m] || '일반'}`);
            });
        });

        menu.querySelectorAll('[data-tv2-act]').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const act = btn.getAttribute('data-tv2-act');
                hideContextMenu();
                if (act === 'alert' && px > 0) {
                    const api = window.ChartScanner && window.ChartScanner._alertsApi;
                    if (api && typeof api.add === 'function') {
                        const dir = curClose > 0 && px < curClose ? 'below' : 'above';
                        api.add({ code: meta.code, name: meta.name, price: px, dir, note: '우클릭 등록' });
                    }
                } else if (act === 'hline' && px > 0) {
                    if (isRatioNow) {
                        showToast('⚠️ 비율(Ratio) 비교 모드에서는 원시 수평선을 추가할 수 없습니다.');
                    } else if (window.ChartScanner && typeof window.ChartScanner.addHorizontalLevel === 'function') {
                        // [v242 S16] Pass string label + color positional args (never object as label -> "[object Object]")
                        window.ChartScanner.addHorizontalLevel(px, '', '#38bdf8');
                    } else if (Array.isArray(st.userDrawings)) {
                        st.userDrawings.push({ type: 'horizontal', y: ry, price: px, color: '#38bdf8' });
                        if (window.ChartScanner && window.ChartScanner._workspaceApi && typeof window.ChartScanner._workspaceApi.persistAndRedrawDrawings === 'function') {
                            window.ChartScanner._workspaceApi.persistAndRedrawDrawings();
                        }
                        showToast(`➖ 수평선 작도: ${pxStr}`);
                    }
                } else if (act === 'calc1r' && px > 0 && curClose > 0 && !isBlindNow && !isRatioNow) {
                    // [v240 UP-01] Context-to-Plan 1-click bridge to 1R Risk Calculator
                    const isCr = String(meta.code || '').toUpperCase().startsWith('KRW-');
                    const isUs = !isCr && (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(meta.code) : false);
                    const entryP = px < curClose ? roundPx(curClose, meta.code) : roundPx(px, meta.code);
                    const stopP = px < curClose ? roundPx(px, meta.code) : roundPx(entryP * 0.95, meta.code);
                    const riskAmt = Math.max(entryP * 0.002, Math.abs(entryP - stopP));
                    const targetP = roundPx(entryP + riskAmt * 2, meta.code);
                    if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        window.TraderRoom.navigate('trader-calc', {
                            isExternalHandoff: true,
                            assetType: isCr ? 'crypto_krw' : (isUs ? 'us' : 'krx'),
                            code: meta.code,
                            symbol: meta.code,
                            stockName: meta.name,
                            entryPrice: entryP,
                            stopPrice: stopP,
                            targetPrice: targetP
                        });
                        showToast(`📐 ${meta.name} → 1R 계산기 전송 (${px < curClose ? '손절가 기준' : '돌파 진입가 기준'})`);
                    }
                } else if (act === 'avp') {
                    addVolumeProfile(meta.code, { mode: 'avp', startTime: bar.time, endTime: null });
                    const _avpLbl = (document.body && document.body.classList.contains('tv2-replay-blind')) ? 'BLIND' : barYmd;
                    showToast(`⚓ 앵커드 매물대(AVP) 작도 (${_avpLbl} → 현재)`);
                } else if (act === 'frvp') {
                    setFrvpPickMode(true);
                } else if (act === 'clear-vp') {
                    clearVolumeProfilesForCode(meta.code);
                    showToast('구간·앵커드 매물대를 모두 삭제했습니다');
                } else if (act === 'replay') {
                    if (window.ChartScanner && typeof window.ChartScanner.startBarReplayAtTime === 'function') {
                        window.ChartScanner.startBarReplayAtTime(bar.time);
                    }
                } else if (act === 'goto') {
                    openGoToDateModal();
                } else if (act === 'invert') {
                    const iChk = document.getElementById('cs-chk-invert-scale');
                    if (iChk) { iChk.checked = !iChk.checked; iChk.dispatchEvent(new Event('change')); }
                } else if (act === 'reset-view') {
                    try {
                        st.chartInstance.timeScale().fitContent();
                        st.chartInstance.priceScale('right').applyOptions({ autoScale: true });
                        showToast('🔄 차트 뷰를 자동 맞춤으로 초기화했습니다');
                    } catch (err) {}
                } else if (act === 'copy-ohlc') {
                    const txt = isBlindNow
                        ? `블라인드 봉 | 시 ${fmtPx(bar.open, meta.code)} · 고 ${fmtPx(bar.high, meta.code)} · 저 ${fmtPx(bar.low, meta.code)} · 종 ${fmtPx(bar.close, meta.code)}`
                        : `${meta.name} (${meta.code}) ${barYmd} | 시 ${fmtPx(bar.open, meta.code)} · 고 ${fmtPx(bar.high, meta.code)} · 저 ${fmtPx(bar.low, meta.code)} · 종 ${fmtPx(bar.close, meta.code)}`;
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(txt).catch(() => {});
                    }
                    showToast('📋 커서 봉 OHLC 복사 완료');
                }
            });
        });

        menu.style.display = 'block';
        const mw = menu.offsetWidth || 256;
        const mh = menu.offsetHeight || 320;
        const maxR = window.innerWidth - (document.body.classList.contains('tvd-rail-visible') ? 50 : 10);
        const left = Math.max(8, Math.min(maxR - mw, e.clientX));
        const top = Math.max(58, Math.min(window.innerHeight - mh - 10, e.clientY));
        menu.style.left = `${Math.round(left)}px`;
        menu.style.top = `${Math.round(top)}px`;
    }

    // =========================================================================
    // TV2-04: Go to Date (Alt+G) & Bar Replay Random / Blind Training
    // =========================================================================
    function jumpChartToDate(ymdStr) {
        const st = getScannerState();
        const candles = getActiveCausalCandles();
        if (!st || !st.chartInstance || !candles.length || !ymdStr) return false;
        const clean = String(ymdStr).trim().slice(0, 10);
        let targetIdx = -1;
        for (let i = 0; i < candles.length; i++) {
            const ymd = candleTimeToYmd(candles[i].time);
            if (ymd >= clean) { targetIdx = i; break; }
        }
        if (targetIdx < 0) targetIdx = candles.length - 1;
        const halfWin = 32;
        const from = Math.max(0, targetIdx - halfWin);
        const to = Math.min(candles.length + 4, targetIdx + halfWin);
        try {
            st.chartInstance.timeScale().setVisibleLogicalRange({ from, to });
        } catch (e) { return false; }
        state.flashTime = candles[targetIdx].time;
        state.flashUntil = Date.now() + 2600;
        renderVolumeProfiles();
        setTimeout(() => { renderVolumeProfiles(); }, 2700);
        showToast(`📅 ${candleTimeToYmd(candles[targetIdx].time)} 시점으로 이동했습니다`);
        return true;
    }

    function closeGoToDateModal() {
        state.gotoOpen = false;
        const ov = document.getElementById('tv2-goto-modal');
        if (ov) ov.remove();
    }

    function openGoToDateModal() {
        const candles = getActiveCausalCandles();
        if (!candles.length) return;
        state.gotoOpen = true;
        const isBlindNow = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const minYmd = candleTimeToYmd(candles[0].time);
        const maxYmd = candleTimeToYmd(candles[candles.length - 1].time);

        let ov = document.getElementById('tv2-goto-modal');
        if (ov) ov.remove();
        ov = document.createElement('div');
        ov.id = 'tv2-goto-modal';
        ov.className = 'tvp-modal-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.setAttribute('aria-label', isBlindNow ? '블라인드 상대 봉 이동' : '지정 날짜로 차트 이동');

        // Find highest/lowest candle indices in causal window
        let hiIdx = 0, loIdx = 0;
        for (let i = 1; i < candles.length; i++) {
            if (Number(candles[i].high) > Number(candles[hiIdx].high)) hiIdx = i;
            if (Number(candles[i].low) < Number(candles[loIdx].low)) loIdx = i;
        }

        // [v223 R02] In Blind Mode, show relative Bar # navigation instead of leaking absolute dates
        if (isBlindNow) {
            const totalBars = candles.length;
            const jumpToBarNum = (barNum) => {
                const st = getScannerState();
                const idx = Math.max(0, Math.min(totalBars - 1, Math.round(Number(barNum) || totalBars) - 1));
                if (!st || !st.chartInstance) return;
                try {
                    const span = Math.min(90, Math.max(25, Math.floor(totalBars * 0.35)));
                    const from = Math.max(0, idx - Math.floor(span * 0.65));
                    const to = Math.min(totalBars + 4, from + span);
                    st.chartInstance.timeScale().setVisibleLogicalRange({ from, to });
                    showToast(`🙈 Bar #${idx + 1} 위치로 이동했습니다`);
                } catch (e) {}
            };
            ov.innerHTML = `
                <div class="tvp-modal-card tv2-goto-card">
                    <div class="tvp-modal-hdr">
                        <div class="tvp-modal-title">🙈 블라인드 상대 봉 이동 <span class="tvp-modal-sub">절대 날짜 숨김</span></div>
                        <button type="button" class="tvp-modal-close" id="tv2-goto-close" aria-label="닫기">✕</button>
                    </div>
                    <div class="tvp-modal-body">
                        <div class="tv2-goto-range">현재 훈련 구간: <b>Bar #1</b> ~ <b>Bar #${totalBars}</b> (정답 보호 중)</div>
                        <div class="tv2-goto-form">
                            <input type="number" id="tv2-goto-bar-inp" class="tvd-inp" min="1" max="${totalBars}" value="${Math.max(1, totalBars - 20)}" aria-label="이동할 상대 봉 번호">
                            <button type="button" class="tvd-btn-pri" id="tv2-goto-go">이동</button>
                        </div>
                        <div class="tv2-goto-presets">
                            <button type="button" class="cwp-mini-pill-btn" data-tv2-bar="${Math.max(1, totalBars - 20)}">-20봉 전</button>
                            <button type="button" class="cwp-mini-pill-btn" data-tv2-bar="${Math.max(1, totalBars - 50)}">-50봉 전</button>
                            <button type="button" class="cwp-mini-pill-btn" data-tv2-bar="${hiIdx + 1}">🔺 구간 최고점 (Bar #${hiIdx + 1})</button>
                            <button type="button" class="cwp-mini-pill-btn" data-tv2-bar="${loIdx + 1}">🔻 구간 최저점 (Bar #${loIdx + 1})</button>
                            <button type="button" class="cwp-mini-pill-btn" id="tv2-goto-reveal-btn">👁️ 정답 공개 후 날짜 이동</button>
                        </div>
                    </div>
                </div>
            `;
            ov.addEventListener('click', (e) => { if (e.target === ov) closeGoToDateModal(); });
            document.body.appendChild(ov);
            ov.querySelector('#tv2-goto-close').addEventListener('click', closeGoToDateModal);
            const inpB = ov.querySelector('#tv2-goto-bar-inp');
            const goB = () => { if (inpB) { jumpToBarNum(inpB.value); closeGoToDateModal(); } };
            ov.querySelector('#tv2-goto-go').addEventListener('click', goB);
            if (inpB) {
                inpB.addEventListener('keydown', (e) => { if (e.key === 'Enter') goB(); });
                setTimeout(() => { try { inpB.focus(); } catch (e) {} }, 30);
            }
            ov.querySelectorAll('[data-tv2-bar]').forEach(btn => {
                btn.addEventListener('click', () => {
                    jumpToBarNum(btn.getAttribute('data-tv2-bar'));
                    closeGoToDateModal();
                });
            });
            const revBtn = ov.querySelector('#tv2-goto-reveal-btn');
            if (revBtn) {
                revBtn.addEventListener('click', () => {
                    state.blindReplay = false;
                    applyBlindReplayClass();
                    closeGoToDateModal();
                    openGoToDateModal();
                });
            }
            return;
        }

        const shiftMonths = (monthsAgo) => {
            const dt = new Date(maxYmd + 'T00:00:00Z');
            if (Number.isNaN(dt.getTime())) return minYmd;
            dt.setUTCMonth(dt.getUTCMonth() - monthsAgo);
            const iso = dt.toISOString().slice(0, 10);
            return iso < minYmd ? minYmd : iso;
        };

        const hiYmd = candleTimeToYmd(candles[hiIdx].time);
        const loYmd = candleTimeToYmd(candles[loIdx].time);

        ov.innerHTML = `
            <div class="tvp-modal-card tv2-goto-card">
                <div class="tvp-modal-hdr">
                    <div class="tvp-modal-title">📅 지정 날짜로 차트 이동 <span class="tvp-modal-sub">단축키 Alt+G</span></div>
                    <button type="button" class="tvp-modal-close" id="tv2-goto-close" aria-label="닫기">✕</button>
                </div>
                <div class="tvp-modal-body">
                    <div class="tv2-goto-range">로드된 캔들 범위: <b>${esc(minYmd)}</b> ~ <b>${esc(maxYmd)}</b> (${candles.length}봉)</div>
                    <div class="tv2-goto-form">
                        <input type="date" id="tv2-goto-inp" class="tvd-inp" value="${esc(shiftMonths(3))}" min="${esc(minYmd)}" max="${esc(maxYmd)}" aria-label="이동할 날짜 선택">
                        <button type="button" class="tvd-btn-pri" id="tv2-goto-go">이동</button>
                    </div>
                    <div class="tv2-goto-presets">
                        <button type="button" class="cwp-mini-pill-btn" data-tv2-dt="${esc(shiftMonths(3))}">3개월 전</button>
                        <button type="button" class="cwp-mini-pill-btn" data-tv2-dt="${esc(shiftMonths(6))}">6개월 전</button>
                        <button type="button" class="cwp-mini-pill-btn" data-tv2-dt="${esc(shiftMonths(12))}">1년 전</button>
                        <button type="button" class="cwp-mini-pill-btn" data-tv2-dt="${esc(hiYmd)}">🔺 구간 최고점 (${esc(hiYmd)})</button>
                        <button type="button" class="cwp-mini-pill-btn" data-tv2-dt="${esc(loYmd)}">🔻 구간 최저점 (${esc(loYmd)})</button>
                    </div>
                </div>
            </div>
        `;
        ov.addEventListener('click', (e) => { if (e.target === ov) closeGoToDateModal(); });
        document.body.appendChild(ov);
        ov.querySelector('#tv2-goto-close').addEventListener('click', closeGoToDateModal);
        const inp = ov.querySelector('#tv2-goto-inp');
        const go = () => {
            if (inp && inp.value) {
                jumpChartToDate(inp.value);
                closeGoToDateModal();
            }
        };
        ov.querySelector('#tv2-goto-go').addEventListener('click', go);
        if (inp) {
            inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
            setTimeout(() => { try { inp.focus(); } catch (e) {} }, 30);
        }
        ov.querySelectorAll('[data-tv2-dt]').forEach(btn => {
            btn.addEventListener('click', () => {
                jumpChartToDate(btn.getAttribute('data-tv2-dt'));
                closeGoToDateModal();
            });
        });
    }

    let _blindOrigTitle = null;
    let _blindOrigNodes = [];
    let _multiCmpReqSeq = 0;

    function restoreBlindDomMasks() {
        if (_blindOrigTitle !== null) {
            document.title = _blindOrigTitle;
            _blindOrigTitle = null;
        }
        if (_blindOrigNodes.length) {
            _blindOrigNodes.forEach(({ el, origText, origHtml, origAria, origTitle, attrsOnly }) => {
                if (!el || !el.isConnected) return;
                if (!attrsOnly) {
                    if (origHtml !== undefined && origHtml !== null) el.innerHTML = origHtml;
                    else if (origText !== null) el.textContent = origText;
                }
                if (origAria === null) el.removeAttribute('aria-label');
                else if (origAria !== undefined) el.setAttribute('aria-label', origAria);
                if (origTitle === null) el.removeAttribute('title');
                else if (origTitle !== undefined) el.setAttribute('title', origTitle);
                el.removeAttribute('data-tv2-blind-masked');
            });
            _blindOrigNodes = [];
        }
    }

    function applyBlindReplayClass() {
        const st = getScannerState();
        const active = !!((st && st.replayMode && state.blindReplay) || state.blindPrep);
        document.body.classList.toggle('tv2-replay-blind', active);
        if (!state.blindPrep && (!st || !st.replayMode)) state.blindReplay = false;
        if (active) {
            // Prune detached nodes from previous header/panel re-renders
            _blindOrigNodes = _blindOrigNodes.filter(item => item.el && item.el.isConnected);
            if (_blindOrigTitle === null) _blindOrigTitle = document.title;
            document.title = '🙈 블라인드 차트 훈련 — DAJAVATA';
            const maskTargets = [
                { sel: '#cs-stock-header .cs-sh-name', label: '자산 A (블라인드)' },
                { sel: '#cs-stock-header .cs-sh-code', label: 'BLIND' },
                { sel: '#cs-feed-meta-badge', label: '🙈 블라인드 훈련 중' },
                // [v203 P2 / v223 R02] Mask active tab label, container title & close button ARIA so zero ticker clues leak
                { sel: '.cwp-tab-chip.active', label: '🙈 자산 A (블라인드 훈련 중)', attrsOnly: true },
                { sel: '.cwp-tab-chip.active > span:not(.cwp-tab-pin-ico):not(.cwp-flag-dot-inline)', label: '🙈 자산 A' },
                { sel: '.cwp-tab-chip.active .cwp-tab-close', label: '현재 탭 닫기', attrsOnly: true },
                // [v223 R02] Mask lower MTF meta, SEC/Devil's Advocate copy & briefing metadata
                { sel: '.cql-mtf-meta', label: '자산 A · 블라인드 훈련 구간 (절대 날짜 숨김)', useHtmlSave: true },
                { sel: '.cs-da-flag-copy', label: '🙈 블라인드 훈련 중 종목·공시 단서가 가려져 있습니다. 정답 공개 후 확인 가능합니다.', useHtmlSave: true },
                { sel: '#cs-briefing-card .cs-briefing-meta', label: '🙈 블라인드 훈련 중', useHtmlSave: true }
            ];
            maskTargets.forEach(({ sel, label, attrsOnly, useHtmlSave }) => {
                document.querySelectorAll(sel).forEach(el => {
                    if (!el || el.getAttribute('data-tv2-blind-masked') === '1') return;
                    _blindOrigNodes.push({
                        el,
                        origText: attrsOnly ? null : el.textContent,
                        origHtml: (!attrsOnly && useHtmlSave) ? el.innerHTML : null,
                        origAria: el.getAttribute('aria-label'),
                        origTitle: el.getAttribute('title'),
                        attrsOnly: !!attrsOnly
                    });
                    el.setAttribute('data-tv2-blind-masked', '1');
                    if (!attrsOnly) el.textContent = label;
                    el.setAttribute('aria-label', label);
                    if (el.hasAttribute('title') || attrsOnly) el.setAttribute('title', label);
                });
            });
        } else {
            restoreBlindDomMasks();
        }
        // [v207 P2-1] Hide LightweightCharts X-axis dates & crosshair time label during Blind Mode (live + 2x PNG safe)
        try {
            if (st && st.chartInstance && typeof st.chartInstance.applyOptions === 'function') {
                st.chartInstance.applyOptions({
                    timeScale: { visible: !active },
                    crosshair: { vertLine: { labelVisible: !active } }
                });
            }
            if (st && st.splitMtfChart && typeof st.splitMtfChart.applyOptions === 'function') {
                st.splitMtfChart.applyOptions({
                    timeScale: { visible: !active },
                    crosshair: { vertLine: { labelVisible: !active } }
                });
            }
            if (st && st.splitMtfRsiChart && typeof st.splitMtfRsiChart.applyOptions === 'function') {
                st.splitMtfRsiChart.applyOptions({
                    timeScale: { visible: !active },
                    crosshair: { vertLine: { labelVisible: !active } }
                });
            }
        } catch (e) {}
        try { window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { active } })); } catch (e) {}
    }

    function enhanceBarReplayControls() {
        applyBlindReplayClass();
        const deck = document.getElementById('cs-replay-deck') || document.getElementById('cs-replay-bar');
        const st = getScannerState();
        if (!deck || !st || !st.replayMode || !Array.isArray(st.replayFullCandles) || st.replayFullCandles.length < 30) return;

        if (!deck.querySelector('#tv2-rp-random-btn')) {
            const pickBtn = deck.querySelector('#cs-rp-pick-start');
            const randBtn = document.createElement('button');
            randBtn.type = 'button';
            randBtn.id = 'tv2-rp-random-btn';
            randBtn.className = 'cs-dsb-btn';
            randBtn.title = '과거 임의 시점으로 점프해 실전 차트 매매 훈련';
            randBtn.textContent = '🎲 랜덤 시점';
            randBtn.addEventListener('click', () => {
                const stNow = getScannerState();
                const full = stNow && stNow.replayFullCandles;
                if (!Array.isArray(full) || full.length < 30) return;
                const lo = Math.max(20, Math.floor(full.length * 0.22));
                const hi = Math.max(lo + 5, Math.floor(full.length * 0.78));
                const randIdx = lo + Math.floor(Math.random() * (hi - lo));
                if (window.ChartScanner && typeof window.ChartScanner.startBarReplay === 'function') {
                    window.ChartScanner.startBarReplay(randIdx);
                    showToast(`🎲 랜덤 리플레이 시작 (#${randIdx + 1}/${full.length}봉)`);
                }
            });

            const blindBtn = document.createElement('button');
            blindBtn.type = 'button';
            blindBtn.id = 'tv2-rp-blind-btn';
            blindBtn.className = `cs-dsb-btn${state.blindReplay ? ' primary' : ''}`;
            blindBtn.title = '종목명과 날짜를 가리고 순수 캔들 구조만으로 훈련';
            blindBtn.textContent = state.blindReplay ? '👁️ 블라인드 해제' : '🙈 블라인드';
            const revealBtn = document.createElement('button');
            revealBtn.type = 'button';
            revealBtn.id = 'tv2-rp-reveal-btn';
            revealBtn.className = 'cs-dsb-btn';
            revealBtn.style.display = state.blindReplay ? '' : 'none';
            revealBtn.title = '블라인드 훈련 정체 공개 및 Buy&Hold 대비 알파 채점 (로컬 전적 저장)';
            revealBtn.textContent = '🎭 정체 공개';
            revealBtn.addEventListener('click', () => {
                openBlindRevealModal();
            });

            blindBtn.addEventListener('click', () => {
                state.blindReplay = !state.blindReplay;
                if (state.blindReplay) {
                    const _stNow = getScannerState();
                    if (_stNow && _stNow.replayMode && Number.isFinite(Number(_stNow.replayIdx))) {
                        state.blindStartIdx = Math.max(0, Number(_stNow.replayIdx));
                    }
                }
                applyBlindReplayClass();
                blindBtn.classList.toggle('primary', state.blindReplay);
                blindBtn.textContent = state.blindReplay ? '👁️ 블라인드 해제' : '🙈 블라인드';
                revealBtn.style.display = state.blindReplay ? '' : 'none';
                showToast(state.blindReplay ? '🙈 블라인드 훈련 ON (종목명·날짜 숨김)' : '👁️ 블라인드 훈련 OFF');
            });

            if (pickBtn && pickBtn.parentNode === deck) {
                pickBtn.insertAdjacentElement('afterend', revealBtn);
                pickBtn.insertAdjacentElement('afterend', blindBtn);
                pickBtn.insertAdjacentElement('afterend', randBtn);
            } else {
                deck.appendChild(randBtn);
                deck.appendChild(blindBtn);
                deck.appendChild(revealBtn);
            }
        } else {
            const rv = deck.querySelector('#tv2-rp-reveal-btn');
            if (rv) rv.style.display = state.blindReplay ? '' : 'none';
        }
    }

    // [v208 Track A-3] Blind Mode Reveal Card & Persistent Local Drill Scoreboard (Zero-PII)
    function openBlindRevealModal() {
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!st || !meta || !candles.length) return;
        state.blindReplay = false;
        applyBlindReplayClass();
        const bb = document.getElementById('tv2-rp-blind-btn');
        if (bb) { bb.classList.remove('primary'); bb.textContent = '🙈 블라인드'; }
        const rv = document.getElementById('tv2-rp-reveal-btn');
        if (rv) rv.style.display = 'none';

        const pp = (st.replayPaper && typeof st.replayPaper === 'object') ? st.replayPaper : { history: [] };
        const hist = Array.isArray(pp.history) ? pp.history.slice().reverse() : [];
        let eq = 100;
        hist.forEach(h => {
            const r = Number(h && (h.pct != null ? h.pct : h.pnlPct)) || 0;
            eq *= (1 + r / 100);
        });
        const lastC = Number(candles[candles.length - 1].close || 1);
        if (pp.pos && Number(pp.pos.entry) > 0 && lastC > 0) {
            const openRet = pp.pos.side === 'short'
                ? ((Number(pp.pos.entry) - lastC) / Number(pp.pos.entry)) * 100
                : ((lastC - Number(pp.pos.entry)) / Number(pp.pos.entry)) * 100;
            eq *= (1 + openRet / 100);
        }
        const myRet = eq - 100;
        const startIdx = (Number.isInteger(state.blindStartIdx) && state.blindStartIdx >= 0 && state.blindStartIdx < candles.length)
            ? state.blindStartIdx
            : Math.max(0, candles.length - 1);
        const firstC = Number(candles[startIdx].close || candles[0].close || 1);
        const bhRet = firstC > 0 ? ((lastC - firstC) / firstC) * 100 : 0;
        const alpha = myRet - bhRet;
        const dStart = candleTimeToYmd(candles[startIdx].time);
        const dEnd = candleTimeToYmd(candles[candles.length - 1].time);
        const drillBars = Math.max(1, candles.length - startIdx);
        state.blindStartIdx = null;

        const STATS_KEY = 'dajavata_blind_stats_v1';
        let stats = { drills: 0, alphaWins: 0, totalRetSum: 0 };
        try {
            const prev = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
            if (prev && Number.isFinite(prev.drills)) stats = prev;
        } catch (e) {}
        stats.drills += 1;
        if (alpha > 0) stats.alphaWins += 1;
        stats.totalRetSum = Number(((stats.totalRetSum || 0) + myRet).toFixed(2));
        try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}

        const old = document.getElementById('tv2-blind-reveal-modal');
        if (old) old.remove();
        const modal = document.createElement('div');
        modal.id = 'tv2-blind-reveal-modal';
        modal.className = 'tvp-modal-overlay';
        modal.innerHTML = `
            <div class="tvp-modal-card" style="max-width:460px;">
                <div class="tvp-modal-hdr">
                    <h3>🎭 블라인드 훈련 정체 공개</h3>
                    <button type="button" class="tvp-modal-close" id="tv2-br-close" aria-label="닫기">✕</button>
                </div>
                <div style="padding:14px 16px; display:flex; flex-direction:column; gap:10px; font-size:13px;">
                    <div style="padding:12px; border-radius:10px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.32);">
                        <div style="font-size:11.5px; opacity:0.8;">실제 종목 및 훈련 구간</div>
                        <div style="font-size:18px; font-weight:900; margin-top:2px;">${esc(meta.name)} <span style="opacity:0.7; font-size:13px;">(${esc(meta.code)})</span></div>
                        <div style="font-size:12px; margin-top:4px; opacity:0.85;">📅 ${esc(dStart)} ~ ${esc(dEnd)} (훈련 ${drillBars}봉)</div>
                    </div>
                    <div class="tv2-st-kpis" style="grid-template-columns:repeat(3,1fr);">
                        <div class="tv2-st-kpi"><span>내 모의 수익률</span><strong class="${myRet >= 0 ? 'tv2-pos' : 'tv2-neg'}">${myRet >= 0 ? '+' : ''}${myRet.toFixed(2)}%</strong></div>
                        <div class="tv2-st-kpi"><span>단순보유(B&amp;H)</span><strong>${bhRet >= 0 ? '+' : ''}${bhRet.toFixed(2)}%</strong></div>
                        <div class="tv2-st-kpi"><span>알파 (초과성과)</span><strong class="${alpha >= 0 ? 'tv2-pos' : 'tv2-neg'}">${alpha >= 0 ? '+' : ''}${alpha.toFixed(2)}%p</strong></div>
                    </div>
                    <div style="font-size:12px; opacity:0.85; padding:8px 10px; border-radius:8px; background:rgba(148,163,184,0.12);">
                        🏆 누적 블라인드 훈련 <b>${stats.drills}회</b> · B&amp;H 초과 승률 <b>${Math.round((stats.alphaWins / stats.drills) * 100)}%</b> (체결 ${hist.length}건)
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:2px;">
                        <button type="button" class="tvd-btn-pri" id="tv2-br-next-drill" style="flex:1;">🎲 다음 블라인드 드릴</button>
                        <button type="button" class="cwp-mini-pill-btn" id="tv2-br-save-journal" style="flex:1; padding:8px 10px;">📓 복기 저널 저장</button>
                    </div>
                </div>
            </div>
        `;
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
        modal.querySelector('#tv2-br-close').addEventListener('click', () => modal.remove());
        const nextBtn = modal.querySelector('#tv2-br-next-drill');
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                modal.remove();
                const dBtn = document.getElementById('tv2-btn-blind-drill');
                if (dBtn) dBtn.click();
            });
        }
        const jBtn = modal.querySelector('#tv2-br-save-journal');
        if (jBtn) {
            jBtn.addEventListener('click', () => {
                try {
                    const raw = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                    const db = (raw && typeof raw === 'object') ? raw : {};
                    if (!Array.isArray(db.journal)) db.journal = [];
                    const todayKst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                    const upCode = String(meta.code || '').toUpperCase();
                    const isCrypto = upCode.startsWith('KRW-');
                    const isUs = !isCrypto && (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(upCode) : /^[A-Z][A-Z0-9.-]{0,6}$/.test(upCode));
                    db.journal.unshift({
                        id: `journal-replay-${Date.now()}`,
                        isReplay: true,
                        status: 'snapshot',
                        entryDate: dStart || todayKst,
                        exitDate: dEnd || todayKst,
                        date: todayKst,
                        stockName: meta.name,
                        stockCode: meta.code,
                        market: isCrypto ? 'CRYPTO' : (isUs ? 'US' : 'KR'),
                        direction: 'Long',
                        setup: '블라인드 드릴 복기',
                        entryPrice: roundPx(firstC, meta.code),
                        exitPrice: roundPx(lastC, meta.code),
                        shares: 0,
                        pnlAmount: 0,
                        realizedR: null,
                        pnlPct: Number(myRet.toFixed(2)),
                        bhPct: Number(bhRet.toFixed(2)),
                        alphaPct: Number(alpha.toFixed(2)),
                        ruleCompliance: alpha >= 0 ? 100 : 75,
                        mistakes: [],
                        tags: ['블라인드드릴', alpha >= 0 ? '알파승' : '알파패'],
                        notes: `[블라인드 훈련 복기] 구간 ${dStart}~${dEnd} (${drillBars}봉) · 모의 ${myRet >= 0 ? '+' : ''}${myRet.toFixed(2)}% vs B&H ${bhRet >= 0 ? '+' : ''}${bhRet.toFixed(2)}% (알파 ${alpha >= 0 ? '+' : ''}${alpha.toFixed(2)}%p · 체결 ${hist.length}건)`,
                        reviewed: true
                    });
                    localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(db));
                    window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated', { detail: { source: 'blind-drill' } }));
                    jBtn.textContent = '✅ 저널 저장 완료';
                    jBtn.disabled = true;
                    showToast('📓 블라인드 훈련 결과가 트레이더 룸 복기 저널(실매매 손익 격리)에 저장되었습니다.');
                } catch (e) {
                    showToast('⚠️ 저널 저장 중 오류가 발생했습니다.');
                }
            });
        }
        document.body.appendChild(modal);
    }

    // =========================================================================
    // [v194] TV2-06: 14 Candlestick Patterns Auto-Recognition + Causal 5-Bar Stats
    // =========================================================================
    const CPAT_META = {
        BE: { name: '상승 장악형 (Bullish Engulfing)', dir: 'bull', desc: '전일 음봉 몸통을 당일 장대 양봉이 완전히 감싸는 강한 바닥 반전 신호' },
        SE: { name: '하락 장악형 (Bearish Engulfing)', dir: 'bear', desc: '전일 양봉 몸통을 당일 장대 음봉이 완전히 덮는 고점 반전 신호' },
        HM: { name: '망치형 (Hammer)', dir: 'bull', desc: '하락 추세 말미에 긴 아래꼬리(몸통 2배+)가 출현해 저가 매수 유입 시사' },
        HG: { name: '교수형 (Hanging Man)', dir: 'bear', desc: '상승 추세 고점에서 긴 아래꼬리 출현 — 추세 피로 및 차익 매물 주의' },
        SS: { name: '유성형 (Shooting Star)', dir: 'bear', desc: '상승 추세 고점에서 긴 위꼬리 출현 — 고점 저항 매도 압력 신호' },
        IH: { name: '역망치형 (Inverted Hammer)', dir: 'bull', desc: '하락 구간 말미에 긴 위꼬리 출현 — 매수세 탐색 및 반등 가능성' },
        MS: { name: '샛별형 (Morning Star)', dir: 'bull', desc: '장대 음봉 → 소형 별봉 → 장대 양봉의 정통 3봉 강세 반전 패턴' },
        ES: { name: '석별형 (Evening Star)', dir: 'bear', desc: '장대 양봉 → 소형 별봉 → 장대 음봉의 정통 3봉 약세 반전 패턴' },
        BH: { name: '상승 잉태형 (Bullish Harami)', dir: 'bull', desc: '장대 음봉 몸통 안에 작은 양봉이 품어지며 하락 모멘텀 둔화 시사' },
        SH: { name: '하락 잉태형 (Bearish Harami)', dir: 'bear', desc: '장대 양봉 몸통 안에 작은 음봉이 품어지며 상승 탄력 약화 시사' },
        '3W': { name: '적삼병 (Three White Soldiers)', dir: 'bull', desc: '3연속 견조한 양봉이 전일 종가 위에서 마감하는 강한 상승 추세 지속' },
        '3B': { name: '흑삼병 (Three Black Crows)', dir: 'bear', desc: '3연속 견조한 음봉이 전일 종가 아래로 밀리는 강한 하락 압력' },
        DD: { name: '잠자리 도지 (Dragonfly Doji)', dir: 'bull', desc: '시가≈종가≈고가에 긴 아래꼬리 — 장중 급락 후 강한 반발 매수' },
        GD: { name: '비석 도지 (Gravestone Doji)', dir: 'bear', desc: '시가≈종가≈저가에 긴 위꼬리 — 장중 급등 후 매도세 완전 압도' },
    };

    function detectCandlestickPatterns14(candles) {
        if (!Array.isArray(candles) || candles.length < 10) return { hits: [], stats: {} };
        const hits = [];
        const n = candles.length;
        for (let i = 5; i < n; i++) {
            const c = candles[i], p1 = candles[i - 1], p2 = candles[i - 2];
            const o = Number(c.open), h = Number(c.high), l = Number(c.low), cl = Number(c.close);
            const rng = h - l;
            if (!(rng > 0) || !Number.isFinite(o) || !Number.isFinite(cl)) continue;
            const body = Math.abs(cl - o);
            const upWick = h - Math.max(o, cl);
            const dnWick = Math.min(o, cl) - l;
            const isBull = cl > o;
            const isBear = cl < o;
            const prevRef = Number(candles[i - 5].close) || cl;
            const inDown = cl < prevRef * 0.99;
            const inUp = cl > prevRef * 1.01;

            const p1o = Number(p1.open), p1c = Number(p1.close), p1b = Math.abs(p1c - p1o), p1r = Math.max(1e-9, Number(p1.high) - Number(p1.low));
            const p2o = Number(p2.open), p2c = Number(p2.close), p2b = Math.abs(p2c - p2o), p2r = Math.max(1e-9, Number(p2.high) - Number(p2.low));

            let code = null;
            // 3-bar patterns first
            if (p2c < p2o && p2b / p2r > 0.5 && p1b / p1r < 0.3 && isBull && body / rng > 0.45 && cl > (p2o + p2c) / 2) {
                code = 'MS';
            } else if (p2c > p2o && p2b / p2r > 0.5 && p1b / p1r < 0.3 && isBear && body / rng > 0.45 && cl < (p2o + p2c) / 2) {
                code = 'ES';
            } else if (p2c > p2o && p1c > p1o && isBull && p2b / p2r > 0.5 && p1b / p1r > 0.5 && body / rng > 0.5 && p1c > p2c && cl > p1c) {
                code = '3W';
            } else if (p2c < p2o && p1c < p1o && isBear && p2b / p2r > 0.5 && p1b / p1r > 0.5 && body / rng > 0.5 && p1c < p2c && cl < p1c) {
                code = '3B';
            } else if (p1c < p1o && isBull && o <= p1c && cl >= p1o && body > p1b * 1.05 && body / rng > 0.45) {
                code = 'BE';
            } else if (p1c > p1o && isBear && o >= p1c && cl <= p1o && body > p1b * 1.05 && body / rng > 0.45) {
                code = 'SE';
            } else if (p1c < p1o && p1b / p1r > 0.55 && isBull && body < p1b * 0.45 && o >= p1c && cl <= p1o) {
                code = 'BH';
            } else if (p1c > p1o && p1b / p1r > 0.55 && isBear && body < p1b * 0.45 && o <= p1c && cl >= p1o) {
                code = 'SH';
            } else if (body / rng <= 0.12 && dnWick / rng >= 0.62 && upWick / rng <= 0.15) {
                code = 'DD';
            } else if (body / rng <= 0.12 && upWick / rng >= 0.62 && dnWick / rng <= 0.15) {
                code = 'GD';
            } else if (body / rng <= 0.34 && dnWick >= body * 2.1 && upWick <= rng * 0.18) {
                code = inDown ? 'HM' : (inUp ? 'HG' : null);
            } else if (body / rng <= 0.34 && upWick >= body * 2.1 && dnWick <= rng * 0.18) {
                code = inUp ? 'SS' : (inDown ? 'IH' : null);
            }

            if (code) {
                hits.push({ idx: i, time: c.time, code, high: h, low: l, close: cl });
            }
        }

        // Strictly causal historical 5-bar forward return stats (ONLY bars where i + 5 < n!)
        const stats = {};
        hits.forEach(ht => {
            if (!stats[ht.code]) stats[ht.code] = { count: 0, evalCount: 0, wins: 0, sumRet: 0 };
            stats[ht.code].count += 1;
            if (ht.idx + 5 < n && ht.close > 0) {
                const fwd = ((Number(candles[ht.idx + 5].close) - ht.close) / ht.close) * 100;
                const dir = CPAT_META[ht.code].dir;
                const isWin = dir === 'bull' ? fwd > 0 : fwd < 0;
                stats[ht.code].evalCount += 1;
                if (isWin) stats[ht.code].wins += 1;
                stats[ht.code].sumRet += fwd;
            }
        });
        return { hits, stats };
    }

    function hideCpatTip() {
        const el = document.getElementById('tv2-cpat-tip');
        if (el) el.style.display = 'none';
    }

    function renderCandlestickPatterns() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return 0;
        let layer = document.getElementById('tv2-cpat-layer');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'tv2-cpat-layer';
            layer.className = 'tv2-cpat-layer';
            host.appendChild(layer);
        }
        layer.innerHTML = '';
        hideCpatTip();
        if (!state.cpatEnabled) return 0;

        const st = getScannerState();
        const candles = getActiveCausalCandles();
        if (!st || !st.chartInstance || !st.candlestickSeries || candles.length < 12) return 0;
        if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode()) {
            return 0;
        }

        const { hits, stats } = detectCandlestickPatterns14(candles);
        const ts = st.chartInstance.timeScale();
        const ser = st.candlestickSeries;
        const w = host.clientWidth || 0;
        const h = host.clientHeight || 0;
        const plotRight = Math.max(80, w - 76);
        const plotBottom = Math.max(40, h - 32);

        const visible = [];
        for (let i = 0; i < hits.length; i++) {
            const ht = hits[i];
            let x = null;
            try { x = ts.timeToCoordinate(ht.time); } catch (e) {}
            if (x == null || !Number.isFinite(x) || x < 16 || x > plotRight) continue;
            const meta = CPAT_META[ht.code];
            const yHiC = ser.priceToCoordinate(ht.high);
            const yLoC = ser.priceToCoordinate(ht.low);
            const invC = (yHiC != null && yLoC != null && yLoC !== yHiC) ? (yLoC < yHiC) : false;
            const yRef = meta.dir === 'bull' ? yLoC : yHiC;
            if (yRef == null || !Number.isFinite(yRef)) continue;
            const placeBelow = invC ? (meta.dir !== 'bull') : (meta.dir === 'bull');
            const y = placeBelow ? Math.min(plotBottom - 16, yRef + 14) : Math.max(18, yRef - 16);
            if (visible.length && Math.abs(x - visible[visible.length - 1].x) < 22) continue;
            visible.push({ ...ht, x, y, meta });
        }

        visible.slice(-40).forEach(item => {
            const badge = document.createElement('button');
            badge.type = 'button';
            badge.className = `tv2-cpat-badge is-${item.meta.dir}`;
            badge.style.left = `${Math.round(item.x)}px`;
            badge.style.top = `${Math.round(item.y)}px`;
            badge.textContent = item.code;
            const _cpatBlind = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
            badge.setAttribute('aria-label', `${item.meta.name} ${_cpatBlind ? 'BLIND' : candleTimeToYmd(item.time)}`);
            const openTip = () => {
                let tip = document.getElementById('tv2-cpat-tip');
                if (!tip) {
                    tip = document.createElement('div');
                    tip.id = 'tv2-cpat-tip';
                    tip.className = 'tv2-cpat-tip';
                    host.appendChild(tip);
                }
                const s = stats[item.code] || { count: 1, evalCount: 0, wins: 0, sumRet: 0 };
                const wr = s.evalCount > 0 ? Math.round((s.wins / s.evalCount) * 100) : null;
                const avgR = s.evalCount > 0 ? (s.sumRet / s.evalCount) : null;
                const isBlindNow = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                const dateDisplay = isBlindNow ? 'BLIND' : candleTimeToYmd(item.time);
                tip.innerHTML = `
                    <div class="tv2-cpat-tip-hdr">
                        <span class="tv2-cpat-pill is-${item.meta.dir}">${item.meta.dir === 'bull' ? '강세' : '약세'}</span>
                        <strong>${esc(item.meta.name)}</strong>
                        <span>${esc(dateDisplay)}</span>
                    </div>
                    <div class="tv2-cpat-tip-desc">${esc(item.meta.desc)}</div>
                    <div class="tv2-cpat-tip-stat">
                        이 종목 총 <b>${s.count}회</b> 출현 · 5봉 방향 적중률 <b>${wr != null ? wr + '%' : '표본 부족'}</b> · 5봉 평균 수익률 <b>${avgR != null ? (avgR >= 0 ? '+' : '') + avgR.toFixed(2) + '%' : '-'}</b>
                    </div>
                `;
                tip.style.display = 'block';
                const left = Math.max(10, Math.min(plotRight - 270, item.x - 130));
                const top = item.y > 120 ? item.y - 98 : item.y + 20;
                tip.style.left = `${Math.round(left)}px`;
                tip.style.top = `${Math.round(Math.max(8, top))}px`;
            };
            badge.addEventListener('mouseenter', openTip);
            badge.addEventListener('click', (e) => { e.stopPropagation(); openTip(); });
            badge.addEventListener('mouseleave', hideCpatTip);
            layer.appendChild(badge);
        });
        return visible.length;
    }

    // =========================================================================
    // [v194] TV2-07: Multi-Symbol 4-Asset Compare + Correlation (r) & Beta (β)
    // =========================================================================
    function getApiBase() {
        return (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
            ? 'https://dajavata-backend.onrender.com'
            : 'https://dajavata-backend.onrender.com';
    }

    async function fetchDailyCandlesForCompare(code) {
        const up = String(code || '').trim().toUpperCase();
        if (!up) return [];
        const st = getScannerState();
        const curMeta = getActiveStockMeta(st);
        if (curMeta && curMeta.code === up) {
            const c = getActiveCausalCandles();
            const isIntradayActive = !!(c.length && typeof c[c.length - 1].time === 'number' && Number.isFinite(c[c.length - 1].time));
            if (c.length && !isIntradayActive) return c;
        }
        if (state.multiCmpCache[up] && state.multiCmpCache[up].length) {
            return state.multiCmpCache[up];
        }
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 28000) : null;
        try {
            const url = `${getApiBase()}/api/chart/${encodeURIComponent(up)}?periodType=dayCandle`;
            const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
            if (!res.ok) return [];
            const data = await res.json();
            const raw = Array.isArray(data) ? data : (data.candles || data.priceInfos || data.data || []);
            const norm = raw.map(r => {
                const dt = r.time || r.localDate || r.date || '';
                const ymd = /^\d{8}$/.test(String(dt))
                    ? `${String(dt).slice(0, 4)}-${String(dt).slice(4, 6)}-${String(dt).slice(6, 8)}`
                    : candleTimeToYmd(dt);
                const cl = Number(r.close ?? r.closePrice ?? 0);
                return (ymd && cl > 0) ? { time: ymd, close: cl } : null;
            }).filter(Boolean);
            norm.sort((a, b) => a.time.localeCompare(b.time));
            state.multiCmpCache[up] = norm;
            return norm;
        } catch (e) {
            return [];
        } finally {
            if (tid) clearTimeout(tid);
        }
    }

    function computeMultiCompareStats(seriesList, maxYmd, opts) {
        // seriesList: [{ code, name, candles: [{time, close}] }] (index 0 = base)
        if (!Array.isArray(seriesList) || !seriesList.length) return null;
        // [v197 R03 / v223 R03] If base series uses intraday numeric epoch timestamps OR caller explicitly flags forceIntradayBase
        // (when intraday replay re-fetches daily candles for comparison), ALL daily (YYYY-MM-DD / BusinessDay) series MUST exclude
        // effMaxYmd (same-day unconfirmed daily close) so zero intraday lookahead can enter 4-stock compare!
        const baseCandles = (seriesList[0] && Array.isArray(seriesList[0].candles)) ? seriesList[0].candles : [];
        const baseLastCandle = baseCandles.length ? baseCandles[baseCandles.length - 1] : null;
        const baseIsIntraday = !!(opts && opts.forceIntradayBase)
            || !!(baseLastCandle && typeof baseLastCandle.time === 'number' && Number.isFinite(baseLastCandle.time));
        const effMaxYmd = maxYmd || (baseLastCandle ? candleTimeToYmd(baseLastCandle.time) : '');

        const maps = seriesList.map((s, idx) => {
            const m = new Map();
            (s.candles || []).forEach(c => {
                const ymd = candleTimeToYmd(c.time);
                const cl = Number(c.close);
                if (!ymd || !(cl > 0)) return;
                const isDailyLike = (typeof c.time === 'string' && /^\d{4}-\d{2}-\d{2}/.test(c.time))
                    || !!(c.time && typeof c.time === 'object' && Number.isFinite(Number(c.time.year)));
                if (effMaxYmd) {
                    if (baseIsIntraday && isDailyLike && (idx > 0 || (opts && opts.forceIntradayBase))) {
                        if (!(ymd < effMaxYmd)) return;
                    } else if (ymd > effMaxYmd) {
                        return;
                    }
                }
                m.set(ymd, cl);
            });
            return m;
        });
        const baseDates = Array.from(maps[0].keys()).sort();
        const commonDates = baseDates.filter(dt => maps.every(m => m.has(dt))).slice(-180);
        if (commonDates.length < 10) return null;

        const baseSeries = commonDates.map(dt => maps[0].get(dt));
        const baseRets = [];
        for (let i = 1; i < baseSeries.length; i++) baseRets.push((baseSeries[i] - baseSeries[i - 1]) / baseSeries[i - 1]);
        const mean = (arr) => arr.reduce((s, v) => s + v, 0) / Math.max(1, arr.length);
        const baseMean = mean(baseRets);
        const baseVar = baseRets.reduce((s, v) => s + (v - baseMean) * (v - baseMean), 0);

        const outSeries = seriesList.map((s, idx) => {
            const vals = commonDates.map(dt => maps[idx].get(dt));
            const v0 = vals[0];
            const pcts = vals.map(v => ((v - v0) / v0) * 100);
            const totalPct = pcts[pcts.length - 1];
            if (idx === 0) {
                return { code: s.code, name: s.name || s.code, pcts, totalPct, corr: 1, beta: 1, alpha: 0 };
            }
            const rets = [];
            for (let i = 1; i < vals.length; i++) rets.push((vals[i] - vals[i - 1]) / vals[i - 1]);
            const mR = mean(rets);
            let cov = 0, vR = 0;
            for (let i = 0; i < rets.length; i++) {
                cov += (rets[i] - mR) * (baseRets[i] - baseMean);
                vR += (rets[i] - mR) * (rets[i] - mR);
            }
            const corr = (baseVar > 0 && vR > 0) ? (cov / Math.sqrt(baseVar * vR)) : 0;
            const beta = baseVar > 0 ? (cov / baseVar) : 0;
            const alpha = totalPct - outSeriesBasePct(baseSeries);
            return { code: s.code, name: s.name || s.code, pcts, totalPct, corr, beta, alpha };
        });
        return { dates: commonDates, series: outSeries };
    }

    function outSeriesBasePct(vals) {
        return vals.length >= 2 && vals[0] > 0 ? ((vals[vals.length - 1] - vals[0]) / vals[0]) * 100 : 0;
    }

    function closeMultiCmpModal() {
        state.multiCmpOpen = false;
        const ov = document.getElementById('tv2-multicmp-modal');
        if (ov) ov.remove();
    }

    async function renderMultiCmpBody() {
        const body = document.getElementById('tv2-multicmp-body');
        if (!body) return;
        const st = getScannerState();
        const curMeta = getActiveStockMeta(st);
        const curCandles = getActiveCausalCandles();
        if (!curMeta || !curCandles.length) {
            body.innerHTML = '<div class="tvp-empty">비교할 기준 종목 차트가 로드되지 않았습니다.</div>';
            return;
        }
        const maxYmd = candleTimeToYmd(curCandles[curCandles.length - 1].time);
        const codes = [curMeta.code].concat(state.multiCmpCodes.filter(c => c !== curMeta.code)).slice(0, 4);
        const colors = ['#38bdf8', '#f59e0b', '#a855f7', '#10b981'];

        if (document.body && document.body.classList.contains('tv2-replay-blind')) {
            body.innerHTML = '<div class="tvp-empty" style="padding:28px 16px;">🙈 <b>블라인드 훈련 모드 활성 중</b><br><span style="font-size:12px;opacity:.85;">종목명·티커·날짜 스포일러 방지를 위해 4종목 수익률 비교가 보호됩니다. 정답 공개 후 이용하세요.</span></div>';
            return;
        }
        body.innerHTML = `
            <div class="tv2-mc-toolbar">
                <div class="tv2-mc-chips">
                    ${codes.map((c, idx) => `
                        <span class="tv2-mc-chip" style="border-color:${colors[idx]};">
                            <i style="background:${colors[idx]};"></i>
                            <b>${esc(c)}</b>${idx === 0 ? ' (기준)' : ` <button type="button" data-mc-rm="${esc(c)}" aria-label="제거">✕</button>`}
                        </span>
                    `).join('')}
                </div>
                ${codes.length < 4 ? `
                    <div class="tv2-mc-add-row">
                        <input type="text" id="tv2-mc-inp" class="tvd-inp" placeholder="티커/코드 추가 (예: 005930, NVDA, KRW-BTC)" style="width:230px;" aria-label="비교 종목 코드">
                        <button type="button" class="tvd-btn-pri" id="tv2-mc-add-btn">+ 추가</button>
                    </div>
                ` : '<span class="tvd-muted-sm">최대 4종 비교 중</span>'}
            </div>
            <div class="tv2-mc-presets">
                <button type="button" class="cwp-mini-pill-btn" data-mc-preset="005930,NVDA,SOXX">반도체 4대장</button>
                <button type="button" class="cwp-mini-pill-btn" data-mc-preset="AAPL,MSFT,NVDA">미국 빅테크</button>
                <button type="button" class="cwp-mini-pill-btn" data-mc-preset="KRW-BTC,KRW-ETH,KRW-SOL">크립토 메이저</button>
                <button type="button" class="cwp-mini-pill-btn" data-mc-preset="SPY,QQQ,GLD">글로벌 매크로</button>
            </div>
            <div id="tv2-mc-result"><div class="tvp-empty">비교 종목 실측 데이터를 동기화 중입니다...</div></div>
        `;

        body.querySelectorAll('[data-mc-rm]').forEach(btn => {
            btn.addEventListener('click', () => {
                const rm = btn.getAttribute('data-mc-rm');
                state.multiCmpCodes = state.multiCmpCodes.filter(x => x !== rm);
                renderMultiCmpBody();
            });
        });
        const addBtn = body.querySelector('#tv2-mc-add-btn');
        const addInp = body.querySelector('#tv2-mc-inp');
        const doAdd = () => {
            const v = String((addInp && addInp.value) || '').trim().toUpperCase();
            if (!v || codes.includes(v)) return;
            state.multiCmpCodes = state.multiCmpCodes.concat([v]).slice(0, 3);
            renderMultiCmpBody();
        };
        if (addBtn) addBtn.addEventListener('click', doAdd);
        if (addInp) addInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
        body.querySelectorAll('[data-mc-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.multiCmpCodes = String(btn.getAttribute('data-mc-preset') || '').split(',').filter(c => c && c !== curMeta.code).slice(0, 3);
                renderMultiCmpBody();
            });
        });

        const reqSeq = ++_multiCmpReqSeq;
        const lastCurBar = curCandles[curCandles.length - 1];
        const isIntradayBase = !!(lastCurBar && typeof lastCurBar.time === 'number' && Number.isFinite(lastCurBar.time));
        const reqCursorKey = `${curMeta.code}|${curCandles.length}|${String(lastCurBar ? lastCurBar.time : '')}`;
        const fetched = await Promise.all(codes.map(async c => ({ code: c, name: c === curMeta.code ? curMeta.name : c, candles: await fetchDailyCandlesForCompare(c) })));
        if (reqSeq !== _multiCmpReqSeq || !state.multiCmpOpen) return;
        // [v223 R03] Ensure replay cursor / active stock did not move while awaiting async compare data
        const liveNowCandles = getActiveCausalCandles();
        const liveNowMeta = getActiveStockMeta(getScannerState());
        const liveLastBar = liveNowCandles.length ? liveNowCandles[liveNowCandles.length - 1] : null;
        const liveCursorKey = `${liveNowMeta ? liveNowMeta.code : ''}|${liveNowCandles.length}|${String(liveLastBar ? liveLastBar.time : '')}`;
        if (liveCursorKey !== reqCursorKey) {
            // [v235 S03] If base stock just finished loading while modal is still open, re-render once instead of stalling on spinner
            if (state.multiCmpOpen && liveNowCandles.length >= 10) {
                setTimeout(() => { if (state.multiCmpOpen) renderMultiCmpBody(); }, 60);
            }
            return;
        }
        const valid = fetched.filter(x => x.candles && x.candles.length >= 10);
        const resEl = document.getElementById('tv2-mc-result');
        if (!resEl) return;
        const cmp = computeMultiCompareStats(valid, maxYmd, { forceIntradayBase: isIntradayBase });
        if (!cmp) {
            resEl.innerHTML = '<div class="tvp-empty">공통 거래일(10일 이상)이 충분한 비교 종목을 추가해 주세요.</div>';
            return;
        }

        const W = 780, H = 250, padL = 52, padR = 24, padT = 18, padB = 28;
        const allP = [0];
        cmp.series.forEach(s => s.pcts.forEach(v => { if (Number.isFinite(v)) allP.push(v); }));
        let minP = Math.min(...allP), maxP = Math.max(...allP);
        if (maxP - minP < 6) { maxP += 3; minP -= 3; }
        const span = maxP - minP;
        const xFor = (i) => padL + ((W - padL - padR) * i) / Math.max(1, cmp.dates.length - 1);
        const yFor = (v) => padT + ((maxP - v) / span) * (H - padT - padB);

        const yGrid = [maxP, (maxP + minP) / 2, 0, minP].map(v => {
            const yy = yFor(v).toFixed(1);
            return `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="${Math.abs(v) < 1e-6 ? 'rgba(148,163,184,0.6)' : 'rgba(148,163,184,0.16)'}" stroke-dasharray="${Math.abs(v) < 1e-6 ? '4 3' : ''}"/>
                    <text x="${padL - 6}" y="${(Number(yy) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#94a3b8">${v > 0 ? '+' : ''}${v.toFixed(0)}%</text>`;
        }).join('');
        const linesSvg = cmp.series.map((s, idx) => {
            const pts = s.pcts.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
            return `<polyline fill="none" stroke="${colors[idx % colors.length]}" stroke-width="${idx === 0 ? 2.8 : 2}" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />`;
        }).join('');

        resEl.innerHTML = `
            <div class="tvp-sea-chart-box">
                <svg class="tv2-mc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="최대 4종 멀티 비교 수익률 차트">
                    ${yGrid}
                    ${linesSvg}
                    <text x="${padL}" y="${H - 8}" font-size="10.5" fill="#94a3b8">${esc(cmp.dates[0])}</text>
                    <text x="${W - padR}" y="${H - 8}" text-anchor="end" font-size="10.5" fill="#94a3b8">${esc(cmp.dates[cmp.dates.length - 1])} (공통 ${cmp.dates.length}거래일)</text>
                </svg>
            </div>
            <div class="tvp-sea-table-wrap" style="margin-top:10px;">
                <table class="tvp-sea-table">
                    <thead>
                        <tr><th>종목</th><th>기간 수익률 (%)</th><th>기준 대비 알파</th><th>상관계수 (r)</th><th>베타 (β)</th></tr>
                    </thead>
                    <tbody>
                        ${cmp.series.map((s, idx) => `
                            <tr>
                                <th style="text-align:left;padding-left:10px;"><span class="tv2-mc-dot" style="background:${colors[idx]};"></span> ${esc(s.name)} (${esc(s.code)})</th>
                                <td class="${s.totalPct >= 0 ? 'tv2-pos' : 'tv2-neg'}"><b>${s.totalPct >= 0 ? '+' : ''}${s.totalPct.toFixed(2)}%</b></td>
                                <td class="${s.alpha >= 0 ? 'tv2-pos' : 'tv2-neg'}">${idx === 0 ? '기준' : `${s.alpha >= 0 ? '+' : ''}${s.alpha.toFixed(2)}%p`}</td>
                                <td><b>${s.corr.toFixed(2)}</b></td>
                                <td>${s.beta.toFixed(2)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function openMultiCmpModal(seedCodes) {
        // [v237 R15] Block 4-stock compare modal during Blind Replay so hidden symbol/dates never leak
        if (document.body && document.body.classList.contains('tv2-replay-blind')) {
            if (typeof window.showToast === 'function') window.showToast('🙈 블라인드 리플레이 중에는 4종 비교를 열 수 없습니다.');
            return;
        }
        state.multiCmpOpen = true;
        if (Array.isArray(seedCodes) && seedCodes.length >= 2) {
            const st = getScannerState();
            const meta = getActiveStockMeta(st);
            const cur = meta ? String(meta.code || '').trim().toUpperCase() : '';
            const norm = Array.from(new Set(seedCodes.map(c => String(c || '').trim().toUpperCase()).filter(Boolean)));
            const peers = cur ? norm.filter(c => c !== cur) : norm.slice(1);
            if (peers.length > 0) state.multiCmpCodes = peers.slice(0, 3);
        }
        if (!state.multiCmpCodes.length) {
            const st = getScannerState();
            const meta = getActiveStockMeta(st);
            const cur = meta ? meta.code : '';
            state.multiCmpCodes = cur.startsWith('KRW-')
                ? ['KRW-BTC', 'KRW-ETH'].filter(c => c !== cur)
                : (cur === '005930' ? ['000660', 'NVDA'] : ['005930', 'NVDA']).filter(c => c !== cur);
        }
        let ov = document.getElementById('tv2-multicmp-modal');
        if (!ov) {
            ov = document.createElement('div');
            ov.id = 'tv2-multicmp-modal';
            ov.className = 'tvp-modal-overlay';
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-modal', 'true');
            ov.setAttribute('aria-label', '멀티 종목 4종 수익률·상관·베타 비교');
            ov.innerHTML = `
                <div class="tvp-modal-card tvp-modal-wide">
                    <div class="tvp-modal-hdr">
                        <div class="tvp-modal-title">⚖️ 멀티 종목 수익률 비교 (최대 4종) <span class="tvp-modal-sub">공통 거래일 정규화 · 실측 상관계수(r) · 베타(β)</span></div>
                        <button type="button" class="tvp-modal-close" id="tv2-multicmp-close" aria-label="닫기">✕</button>
                    </div>
                    <div class="tvp-modal-body" id="tv2-multicmp-body"></div>
                </div>
            `;
            ov.addEventListener('click', (e) => { if (e.target === ov) closeMultiCmpModal(); });
            document.body.appendChild(ov);
            ov.querySelector('#tv2-multicmp-close').addEventListener('click', closeMultiCmpModal);
        }
        renderMultiCmpBody();
    }

    // =========================================================================
    // [v194] TV2-08: Strategy Tester Pro (Equity Curve · Profit Factor · Sharpe · MDD · Trade Log)
    // =========================================================================
    const STRATEGY_CATALOG = [
        { id: 'ema_cross', label: 'EMA 골든·데드크로스 (20 / 60)' },
        { id: 'rsi_rebound', label: 'Wilder RSI(14) 과매도 반등 (30 / 70)' },
        { id: 'bb_meanrev', label: '볼린저밴드(20, 2σ) 하단 반등 → 상단 청산' },
        { id: 'macd_cross', label: 'MACD(12, 26, 9) 시그널 교차' },
        { id: 'donchian', label: 'Donchian(20 / 10) 터틀 추세 돌파' },
        { id: 'supertrend', label: '슈퍼트렌드(ATR 10, 3x) 추세 추종' },
    ];

    function calcEmaArr(vals, period) {
        const out = new Array(vals.length).fill(null);
        if (vals.length < period) return out;
        let sum = 0;
        for (let i = 0; i < period; i++) sum += vals[i];
        let prev = sum / period;
        out[period - 1] = prev;
        const k = 2 / (period + 1);
        for (let i = period; i < vals.length; i++) {
            prev = vals[i] * k + prev * (1 - k);
            out[i] = prev;
        }
        return out;
    }

    function buildStrategyCfg(overrides) {
        const st = getScannerState();
        const meta = getActiveStockMeta(st) || {};
        return Object.assign({
            strategyId: state.strategyId,
            feePct: state.strategyFeePct,
            slipPct: state.strategySlipPct,
            slPct: state.strategySlPct,
            tpPct: state.strategyTpPct,
            timeframe: (st && st.activeTimeframe) || '',
            isCrypto: String(meta.code || '').toUpperCase().startsWith('KRW-')
        }, overrides || {});
    }

    function syncCausalStrategyOverlay() {
        if (!state.strategyOverlayOn) return;
        const st = getScannerState();
        const curCode = (getActiveStockMeta(st) || {}).code || '';
        if (state.strategyOverlayCode && curCode && state.strategyOverlayCode !== curCode) {
            state.strategyOverlayOn = false;
            state.strategyOverlayTrades = [];
            state.strategyOverlayCode = '';
            return;
        }
        const c = getActiveCausalCandles();
        if (!c || c.length < 25) {
            state.strategyOverlayTrades = [];
            return;
        }
        const r = computeStrategyBacktest(c, buildStrategyCfg());
        const cat = STRATEGY_CATALOG.find(s => s.id === state.strategyId);
        state.strategyOverlayLabel = cat ? cat.label : state.strategyId;
        state.strategyOverlayTrades = (r && Array.isArray(r.trades)) ? r.trades.slice() : [];
        state.strategyOverlayCode = curCode;
    }

    function computeStrategyBacktest(candles, cfg) {
        if (!Array.isArray(candles) || candles.length < 40) return null;
        const stratId = (cfg && cfg.strategyId) || 'ema_cross';
        const feePct = Math.max(0, Number(cfg && cfg.feePct) || 0);
        const slipPct = Math.max(0, Number(cfg && cfg.slipPct) || 0);
        const slPct = Math.max(0, Number(cfg && cfg.slPct) || 0);
        const tpPct = Math.max(0, Number(cfg && cfg.tpPct) || 0);
        const costRound = (feePct + slipPct) / 100;

        const n = candles.length;
        const closes = candles.map(c => Number(c.close));
        const highs = candles.map(c => Number(c.high));
        const lows = candles.map(c => Number(c.low));
        const opens = candles.map(c => Number(c.open));

        // Precompute strictly causal signal arrays (buySig[i], sellSig[i]) evaluated at close of bar i, executed at open of bar i+1
        const buySig = new Uint8Array(n);
        const sellSig = new Uint8Array(n);

        if (stratId === 'ema_cross') {
            const e20 = calcEmaArr(closes, 20);
            const e60 = calcEmaArr(closes, 60);
            for (let i = 60; i < n; i++) {
                if (e20[i - 1] != null && e60[i - 1] != null) {
                    if (e20[i - 1] <= e60[i - 1] && e20[i] > e60[i]) buySig[i] = 1;
                    if (e20[i - 1] >= e60[i - 1] && e20[i] < e60[i]) sellSig[i] = 1;
                }
            }
        } else if (stratId === 'rsi_rebound') {
            let avgG = 0, avgL = 0;
            const rsi = new Array(n).fill(null);
            for (let i = 1; i < n; i++) {
                const d = closes[i] - closes[i - 1];
                const g = d > 0 ? d : 0, l = d < 0 ? -d : 0;
                if (i <= 14) { avgG += g / 14; avgL += l / 14; if (i === 14) rsi[i] = (avgG === 0 && avgL === 0) ? 50 : (avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL)); }
                else { avgG = (avgG * 13 + g) / 14; avgL = (avgL * 13 + l) / 14; rsi[i] = (avgG === 0 && avgL === 0) ? 50 : (avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL)); }
                if (i > 15 && rsi[i - 1] != null && rsi[i] != null) {
                    if (rsi[i - 1] < 30 && rsi[i] >= 30) buySig[i] = 1;
                    if (rsi[i - 1] > 70 && rsi[i] <= 70) sellSig[i] = 1;
                }
            }
        } else if (stratId === 'bb_meanrev') {
            for (let i = 20; i < n; i++) {
                let s = 0;
                for (let j = i - 19; j <= i; j++) s += closes[j];
                const ma = s / 20;
                let v = 0;
                for (let j = i - 19; j <= i; j++) v += (closes[j] - ma) * (closes[j] - ma);
                const sd = Math.sqrt(v / 20);
                if (sd > 1e-12) {
                    if (closes[i] <= ma - 2 * sd) buySig[i] = 1;
                    else if (closes[i] >= ma + 1.8 * sd) sellSig[i] = 1;
                }
            }
        } else if (stratId === 'macd_cross') {
            const e12 = calcEmaArr(closes, 12);
            const e26 = calcEmaArr(closes, 26);
            const macd = closes.map((_, i) => (e12[i] != null && e26[i] != null) ? e12[i] - e26[i] : 0);
            const sig = calcEmaArr(macd.slice(25), 9);
            for (let i = 35; i < n; i++) {
                const m0 = macd[i - 1], m1 = macd[i];
                const s0 = sig[i - 26], s1 = sig[i - 25];
                if (s0 != null && s1 != null) {
                    if (m0 <= s0 && m1 > s1) buySig[i] = 1;
                    if (m0 >= s0 && m1 < s1) sellSig[i] = 1;
                }
            }
        } else if (stratId === 'donchian') {
            for (let i = 20; i < n; i++) {
                let hi20 = -Infinity, lo10 = Infinity;
                for (let j = i - 20; j < i; j++) if (highs[j] > hi20) hi20 = highs[j];
                for (let j = i - 10; j < i; j++) if (lows[j] < lo10) lo10 = lows[j];
                if (closes[i] > hi20) buySig[i] = 1;
                if (closes[i] < lo10) sellSig[i] = 1;
            }
        } else if (stratId === 'supertrend') {
            let atr = 0;
            let upper = 0, lower = 0, dir = 1;
            for (let i = 1; i < n; i++) {
                const tr = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
                atr = i <= 10 ? atr + tr / 10 : (atr * 9 + tr) / 10;
                if (i < 10) continue;
                const hl2 = (highs[i] + lows[i]) / 2;
                const bUp = hl2 + 3 * atr, bDn = hl2 - 3 * atr;
                upper = (i === 10 || bUp < upper || closes[i - 1] > upper) ? bUp : upper;
                lower = (i === 10 || bDn > lower || closes[i - 1] < lower) ? bDn : lower;
                const prevDir = dir;
                if (dir === -1 && closes[i] > upper) dir = 1;
                else if (dir === 1 && closes[i] < lower) dir = -1;
                if (prevDir === -1 && dir === 1) buySig[i] = 1;
                if (prevDir === 1 && dir === -1) sellSig[i] = 1;
            }
        }

        // [v197 B01/B02/B03/B04] Strict chronological causal ledger:
        //   At bar i open: (1) Open-gap SL/TP on existing pos -> (2) Scheduled sellSig[i-1] exit at open -> (3) New entry at open (buySig[i-1])
        //   During bar i (including entry bar i === pos.entryIdx!): (4) Intra-bar SL first (conservative), then TP
        //   At last bar i === n-1: (5) Mark-to-market close with closing cost BEFORE recording final eqCurve/ddCurve/maxDd/barRets
        let eq = 100;
        let peak = 100;
        let maxDd = 0;
        let pos = null;
        const trades = [];
        const eqCurve = [];
        const bhCurve = [];
        const ddCurve = [];
        const evalStart = Number.isInteger(cfg && cfg.evalStartIdx) ? Math.max(0, Math.min(n - 1, cfg.evalStartIdx)) : 0;
        const evalEnd = Number.isInteger(cfg && cfg.evalEndIdx) ? Math.max(evalStart, Math.min(n - 1, cfg.evalEndIdx)) : (n - 1);
        const startC = closes[evalStart] || 1;
        const barRets = [];
        let prevEq = 100;

        for (let i = evalStart; i <= evalEnd; i++) {
            // (1) & (2) Open-of-bar handling for existing position (Gap SL/TP first, then scheduled sellSig[i-1] at open)
            if (pos && i > pos.entryIdx) {
                const openPx = opens[i] > 0 ? opens[i] : closes[i];
                const slPx = slPct > 0 ? pos.entryPx * (1 - slPct / 100) : 0;
                const tpPx = tpPct > 0 ? pos.entryPx * (1 + tpPct / 100) : 0;
                let openExitPx = null, openReason = '';
                if (slPx > 0 && openPx <= slPx) { openExitPx = openPx; openReason = 'SL 갭손절'; }
                else if (tpPx > 0 && openPx >= tpPx) { openExitPx = openPx; openReason = 'TP 갭익절'; }
                else if (sellSig[i - 1]) { openExitPx = openPx; openReason = '전략 청산'; }
                if (openExitPx != null && openExitPx > 0) {
                    const gross = (openExitPx - pos.entryPx) / pos.entryPx;
                    const net = gross - costRound;
                    eq *= (1 + net);
                    trades.push({
                        entryIdx: pos.entryIdx,
                        entryDate: candleTimeToYmd(candles[pos.entryIdx].time),
                        entryPx: pos.entryPx,
                        exitIdx: i,
                        exitDate: candleTimeToYmd(candles[i].time),
                        exitPx: openExitPx,
                        bars: i - pos.entryIdx,
                        pnlPct: net * 100,
                        reason: openReason
                    });
                    pos = null;
                }
            }
            // (3) New entry at bar i open if flat and previous bar confirmed buySig
            if (!pos && i > 0 && buySig[i - 1]) {
                const ep = opens[i] > 0 ? opens[i] : closes[i];
                if (ep > 0) pos = { entryIdx: i, entryPx: ep };
            }
            // (4) Intra-bar SL/TP barrier check (applies on BOTH entry bar i === pos.entryIdx and holding bars; conservative SL-first)
            if (pos) {
                const slPx = slPct > 0 ? pos.entryPx * (1 - slPct / 100) : 0;
                const tpPx = tpPct > 0 ? pos.entryPx * (1 + tpPct / 100) : 0;
                let barExitPx = null, barReason = '';
                if (slPx > 0 && lows[i] <= slPx) { barExitPx = slPx; barReason = 'SL 손절'; }
                else if (tpPx > 0 && highs[i] >= tpPx) { barExitPx = tpPx; barReason = 'TP 익절'; }
                if (barExitPx != null && barExitPx > 0) {
                    const gross = (barExitPx - pos.entryPx) / pos.entryPx;
                    const net = gross - costRound;
                    eq *= (1 + net);
                    trades.push({
                        entryIdx: pos.entryIdx,
                        entryDate: candleTimeToYmd(candles[pos.entryIdx].time),
                        entryPx: pos.entryPx,
                        exitIdx: i,
                        exitDate: candleTimeToYmd(candles[i].time),
                        exitPx: barExitPx,
                        bars: i - pos.entryIdx,
                        pnlPct: net * 100,
                        reason: barReason
                    });
                    pos = null;
                }
            }
            // (5) Close any remaining open position at final bar close BEFORE updating final equity/MDD/returns ledger
            if (i === evalEnd && pos) {
                const exitPx = closes[evalEnd];
                const net = ((exitPx - pos.entryPx) / pos.entryPx) - costRound;
                eq *= (1 + net);
                trades.push({
                    entryIdx: pos.entryIdx,
                    entryDate: candleTimeToYmd(candles[pos.entryIdx].time),
                    entryPx: pos.entryPx,
                    exitIdx: evalEnd,
                    exitDate: candleTimeToYmd(candles[evalEnd].time),
                    exitPx,
                    bars: evalEnd - pos.entryIdx,
                    pnlPct: net * 100,
                    reason: '보유 중(평가)'
                });
                pos = null;
            }
            const mtmEq = pos ? eq * (1 + ((closes[i] - pos.entryPx) / pos.entryPx)) : eq;
            if (mtmEq > peak) peak = mtmEq;
            const dd = peak > 0 ? ((mtmEq - peak) / peak) * 100 : 0;
            if (dd < maxDd) maxDd = dd;
            eqCurve.push(mtmEq);
            ddCurve.push(dd);
            bhCurve.push((closes[i] / startC) * 100);
            barRets.push(prevEq > 0 ? (mtmEq - prevEq) / prevEq : 0);
            prevEq = mtmEq;
        }

        // Infer annualization bars/year from cfg.timeframe or median bar spacing (B04)
        const inferBarsPerYear = () => {
            const tfCfg = String((cfg && cfg.timeframe) || '').trim();
            const isCr = !!(cfg && cfg.isCrypto);
            if (tfCfg === '1M') return 12;
            if (tfCfg === '1W') return 52;
            if (tfCfg === '1Y') return 1;
            if (tfCfg === '1D') return isCr ? 365 : 252;
            const mIntra = tfCfg.match(/^(\d+)([mh])$/);
            if (mIntra) {
                const mins = Number(mIntra[1]) * (mIntra[2] === 'h' ? 60 : 1);
                if (mins > 0) return isCr ? Math.max(1, Math.round((365 * 1440) / mins)) : Math.max(1, Math.round((252 * 390) / mins));
            }
            const gaps = [];
            for (let i = 1; i < Math.min(n, 40); i++) {
                const t0 = candles[i - 1].time, t1 = candles[i].time;
                const s0 = typeof t0 === 'number' ? t0 : Date.parse(candleTimeToYmd(t0) + 'T00:00:00Z') / 1000;
                const s1 = typeof t1 === 'number' ? t1 : Date.parse(candleTimeToYmd(t1) + 'T00:00:00Z') / 1000;
                if (Number.isFinite(s0) && Number.isFinite(s1) && s1 > s0) gaps.push(s1 - s0);
            }
            if (gaps.length) {
                gaps.sort((a, b) => a - b);
                const medSec = gaps[Math.floor(gaps.length / 2)];
                if (medSec >= 20 * 86400) return 12;
                if (medSec >= 5 * 86400) return 52;
                if (medSec < 86400) {
                    const mins = Math.max(1, medSec / 60);
                    return isCr ? Math.round((365 * 1440) / mins) : Math.round((252 * 390) / mins);
                }
            }
            return isCr ? 365 : 252;
        };
        const barsPerYear = inferBarsPerYear();

        const wins = trades.filter(t => t.pnlPct > 0);
        const losses = trades.filter(t => t.pnlPct <= 0);
        const grossProfit = wins.reduce((s, t) => s + t.pnlPct, 0);
        const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0));
        const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss) : (grossProfit > 0 ? 99.9 : 0);
        const meanR = barRets.reduce((s, v) => s + v, 0) / Math.max(1, barRets.length);
        const stdR = Math.sqrt(barRets.reduce((s, v) => s + (v - meanR) * (v - meanR), 0) / Math.max(1, barRets.length));
        const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(barsPerYear) : 0;

        let maxWinStreak = 0, maxLossStreak = 0, curW = 0, curL = 0;
        trades.forEach(t => {
            if (t.pnlPct > 0) { curW += 1; curL = 0; if (curW > maxWinStreak) maxWinStreak = curW; }
            else { curL += 1; curW = 0; if (curL > maxLossStreak) maxLossStreak = curL; }
        });

        return {
            totalReturnPct: eq - 100,
            bhReturnPct: bhCurve[bhCurve.length - 1] - 100,
            winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
            profitFactor,
            sharpe,
            sharpeAnnualFactor: barsPerYear,
            maxDd,
            tradeCount: trades.length,
            maxWinStreak,
            maxLossStreak,
            eqCurve,
            bhCurve,
            ddCurve,
            trades,
        };
    }

    function closeStrategyModal() {
        state.strategyOpen = false;
        const ov = document.getElementById('tv2-strategy-modal');
        if (ov) ov.remove();
    }

    function renderStrategyModalBody() {
        const body = document.getElementById('tv2-strategy-body');
        if (!body) return;
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const candles = getActiveCausalCandles();
        if (!meta || candles.length < 40) {
            body.innerHTML = '<div class="tvp-empty">전략 백테스트를 위해 최소 40봉 이상의 캔들이 필요합니다.</div>';
            return;
        }
        const res = computeStrategyBacktest(candles, {
            strategyId: state.strategyId,
            feePct: state.strategyFeePct,
            slipPct: state.strategySlipPct,
            slPct: state.strategySlPct,
            tpPct: state.strategyTpPct,
            timeframe: (st && st.activeTimeframe) || '',
            isCrypto: String(meta.code || '').toUpperCase().startsWith('KRW-'),
        });
        if (!res) return;

        const W = 780, H = 200, padL = 48, padR = 16, padT = 14, padB = 24;
        const allEq = res.eqCurve.concat(res.bhCurve);
        const minE = Math.min(...allEq, 95), maxE = Math.max(...allEq, 105);
        const span = Math.max(5, maxE - minE);
        const xFor = (i) => padL + ((W - padL - padR) * i) / Math.max(1, res.eqCurve.length - 1);
        const yFor = (v) => padT + ((maxE - v) / span) * (H - padT - padB);
        const eqPts = res.eqCurve.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
        // [v204 Track A-2 / v207 P2-3] 3-Fold OOS Walk-Forward with causal full-series warmup (no cold-start truncation) + timeframe/isCrypto parity
        const wfFolds = [];
        if (candles.length >= 120) {
            const stCur = getScannerState();
            const tfCur = (stCur && stCur.activeTimeframe) || '1D';
            const isCrCur = !!(meta && String(meta.code || '').toUpperCase().startsWith('KRW-'));
            const foldSize = Math.floor(candles.length / 3);
            for (let fi = 0; fi < 3; fi++) {
                const fStart = fi * foldSize;
                const fEnd = (fi === 2 ? candles.length : (fi + 1) * foldSize) - 1;
                if (fEnd - fStart + 1 >= 35) {
                    const fRes = computeStrategyBacktest(candles, {
                        strategyId: state.strategyId,
                        feePct: state.strategyFeePct,
                        slipPct: state.strategySlipPct,
                        slPct: state.strategySlPct,
                        tpPct: state.strategyTpPct,
                        timeframe: tfCur,
                        isCrypto: isCrCur,
                        evalStartIdx: fStart,
                        evalEndIdx: fEnd,
                    });
                    wfFolds.push({ idx: fi + 1, ret: fRes.totalReturnPct, trades: fRes.tradeCount, winRate: fRes.winRate });
                }
            }
        }
        const mcStats = (() => {
            const pnls = res.trades.map(t => Number(t.pnlPct)).filter(Number.isFinite);
            if (pnls.length < 3) return null;
            const TRIALS = 1000;
            const finals = new Float64Array(TRIALS);
            const mdds = new Float64Array(TRIALS);
            let seed = 133791;
            const rand = () => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed / 4294967296;
            };
            // [v206 P1-1] Bootstrap resampling WITH replacement so multiplicative return percentiles (P5/P50/P95) reflect real trade-return variance
            const nTr = pnls.length;
            for (let tr = 0; tr < TRIALS; tr++) {
                let e = 100, pk = 100, md = 0;
                for (let k = 0; k < nTr; k++) {
                    const rSample = Math.max(-99, pnls[Math.floor(rand() * nTr)]);
                    e *= (1 + rSample / 100);
                    if (e > pk) pk = e;
                    const dd = pk > 0 ? ((e / pk) - 1) * 100 : 0;
                    if (dd < md) md = dd;
                }
                finals[tr] = e - 100;
                mdds[tr] = md;
            }
            finals.sort();
            mdds.sort();
            return {
                p5: finals[Math.floor(TRIALS * 0.05)],
                p50: finals[Math.floor(TRIALS * 0.50)],
                p95: finals[Math.floor(TRIALS * 0.95)],
                worstMdd95: mdds[Math.floor(TRIALS * 0.05)],
            };
        })();
        const wfPosCnt = wfFolds.filter(f => f.ret > 0).length;
        const proValStripHtml = (wfFolds.length || mcStats) ? `
            <div id="tv2-st-robust-strip" class="tv2-st-robust-strip">
                ${wfFolds.length ? `<div><strong class="tv2-st-rob-title">🧪 3-Fold 워크포워드 안정성 (${wfPosCnt}/${wfFolds.length} 구간 플러스)</strong><div class="tv2-st-rob-folds">${wfFolds.map(f => `<span class="tv2-st-rob-chip">F${f.idx}: <b class="${f.ret >= 0 ? 'tv2-pos' : 'tv2-neg'}">${f.ret >= 0 ? '+' : ''}${f.ret.toFixed(1)}%</b> (${f.trades}건)</span>`).join('')}</div></div>` : ''}
                ${mcStats ? `<div><strong class="tv2-st-rob-mc-title">🎲 몬테카를로 1,000회 부트스트랩 (수익률·낙폭 분포)</strong><div class="tv2-st-rob-mc-body">P5 <b class="${mcStats.p5 >= 0 ? 'tv2-pos' : 'tv2-neg'}">${mcStats.p5 >= 0 ? '+' : ''}${mcStats.p5.toFixed(1)}%</b> · 중앙 <b>${mcStats.p50 >= 0 ? '+' : ''}${mcStats.p50.toFixed(1)}%</b> · P95 <b>${mcStats.p95 >= 0 ? '+' : ''}${mcStats.p95.toFixed(1)}%</b> · 95% 최악 MDD <b class="tv2-neg">${mcStats.worstMdd95.toFixed(1)}%</b></div></div>` : ''}
            </div>
        ` : '';

        const bhPts = res.bhCurve.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
        const alpha = res.totalReturnPct - res.bhReturnPct;

        body.innerHTML = `
            <div class="tv2-st-controls">
                <label class="tv2-st-field">
                    <span>전략 선택</span>
                    <select id="tv2-st-sel" class="tvd-sel">
                        ${STRATEGY_CATALOG.map(s => `<option value="${s.id}" ${s.id === state.strategyId ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
                    </select>
                </label>
                <label class="tv2-st-field"><span>수수료(%)</span><input type="number" id="tv2-st-fee" class="tvd-inp" step="0.05" min="0" max="3" value="${esc(state.strategyFeePct)}"></label>
                <label class="tv2-st-field"><span>슬리피지(%)</span><input type="number" id="tv2-st-slip" class="tvd-inp" step="0.05" min="0" max="3" value="${esc(state.strategySlipPct)}"></label>
                <label class="tv2-st-field"><span>손절 SL(%)</span><input type="number" id="tv2-st-sl" class="tvd-inp" step="1" min="0" max="50" value="${esc(state.strategySlPct)}"></label>
                <label class="tv2-st-field"><span>익절 TP(%)</span><input type="number" id="tv2-st-tp" class="tvd-inp" step="1" min="0" max="200" value="${esc(state.strategyTpPct)}"></label>
                <button type="button" class="tvd-btn-pri" id="tv2-st-run" style="align-self:end;">▶ 시뮬레이션</button>
                <button type="button" class="tvd-btn-sec${state.strategyOverlayOn ? ' active' : ''}" id="tv2-st-overlay-btn" style="align-self:end;" title="전략 진입(▲)·청산(▼)과 손익 연결선을 메인 차트 위에 직접 투영">${state.strategyOverlayOn ? '📍 차트 표시 ON' : '📍 차트에 매매 표시'}</button>
                <button type="button" class="tvd-btn-sec${state.strategyGridOpen ? ' active' : ''}" id="tv2-st-grid-btn" style="align-self:end;" title="인과적 70/30 OOS 분할 기준 3×3 SL/TP 안정성 매트릭스">⚡ 3×3 OOS 매트릭스</button>
                <button type="button" class="tvd-btn-sec${state.strategyBoardOpen ? ' active' : ''}" id="tv2-st-board-btn" style="align-self:end;" title="6대 인과 전략을 OOS(후반 30%) 기준으로 일괄 비교하고 클릭 즉시 차트에 투영">🏆 6대 전략 비교</button>
                <button type="button" class="tvd-btn-sec" id="tv2-st-calc-btn" style="align-self:end;" title="현재 전략의 SL/TP 비율을 현재가 기준으로 1R 리스크 계산기에 즉시 전송합니다">📐 1R 계산기</button>
            </div>
            ${(() => {
                if (!state.strategyBoardOpen || candles.length < 40) return '';
                // [v223 B01] Never label full-sample results as OOS when candles.length < 60
                const hasOosSample = candles.length >= 60;
                const oosStartB = Math.floor(candles.length * 0.7);
                const ranked = STRATEGY_CATALOG.map(cat => {
                    const rFull = computeStrategyBacktest(candles, buildStrategyCfg({ strategyId: cat.id }));
                    const rOos = hasOosSample ? computeStrategyBacktest(candles, buildStrategyCfg({ strategyId: cat.id, evalStartIdx: oosStartB })) : null;
                    return {
                        id: cat.id,
                        label: cat.label,
                        hasOos: hasOosSample && !!rOos,
                        oosRet: (hasOosSample && rOos) ? Number(rOos.totalReturnPct || 0) : null,
                        fullRet: rFull ? Number(rFull.totalReturnPct || 0) : 0,
                        pf: rFull ? Number(rFull.profitFactor || 0) : 0,
                        sharpe: rFull ? Number(rFull.sharpe || 0) : 0,
                        mdd: rFull ? Number(rFull.maxDd || 0) : 0,
                        trades: rFull ? Number(rFull.tradeCount || 0) : 0
                    };
                }).sort((a, b) => hasOosSample
                    ? ((b.oosRet - a.oosRet) || (b.sharpe - a.sharpe))
                    : ((b.fullRet - a.fullRet) || (b.sharpe - a.sharpe)));
                const boardHdr = hasOosSample
                    ? '🏆 6대 인과 전략 원클릭 리더보드 (OOS 후반 30% 수익률 순 · 행 클릭 시 차트 즉시 투영)'
                    : `🏆 6대 인과 전략 원클릭 리더보드 (전체 수익률 순 · OOS 분할은 60봉 이상부터 활성화, 현재 ${candles.length}봉)`;
                return `
                    <div id="tv2-st-leaderboard" class="tv2-st-oos-grid tv2-st-board">
                        <div class="tv2-st-oos-title">${boardHdr}</div>
                        <div style="overflow-x:auto;">
                            <table class="tv2-st-oos-tbl tv2-st-board-tbl">
                                <thead>
                                    <tr>
                                        <th style="text-align:left;">순위 · 전략</th>
                                        <th>OOS 수익</th>
                                        <th>전체 수익</th>
                                        <th>PF</th>
                                        <th>Sharpe</th>
                                        <th>MDD</th>
                                        <th>체결</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${ranked.map((row, idx) => `
                                        <tr class="tv2-st-board-row${row.id === state.strategyId ? ' is-active' : ''}" data-st-board-id="${esc(row.id)}" title="클릭하여 ${esc(row.label)} 적용 및 차트 매매 투영">
                                            <td style="text-align:left;font-weight:700;">${idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : `${idx + 1}.`))} ${esc(row.label)}</td>
                                            ${row.hasOos
                                                ? `<td class="${row.oosRet >= 0 ? 'tv2-pos' : 'tv2-neg'}"><b>${row.oosRet >= 0 ? '+' : ''}${row.oosRet.toFixed(1)}%</b></td>`
                                                : `<td class="tvd-muted-sm" title="인과적 70/30 OOS 검증은 최소 60봉이 필요합니다 (현재 ${candles.length}봉)">표본 부족</td>`}
                                            <td class="${row.fullRet >= 0 ? 'tv2-pos' : 'tv2-neg'}">${row.fullRet >= 0 ? '+' : ''}${row.fullRet.toFixed(1)}%</td>
                                            <td>${row.pf >= 99 ? '∞' : row.pf.toFixed(2)}</td>
                                            <td>${row.sharpe.toFixed(2)}</td>
                                            <td class="tv2-neg">${row.mdd.toFixed(1)}%</td>
                                            <td>${row.trades}건</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                `;
            })()}
            ${(() => {
                if (!state.strategyGridOpen || candles.length < 60) return '';
                const slGrid = [0, 4, 8];
                const tpGrid = [0, 10, 20];
                const oosStart = Math.floor(candles.length * 0.7);
                const rowsHtml = slGrid.map(slV => {
                    const tds = tpGrid.map(tpV => {
                        const rOos = computeStrategyBacktest(candles, buildStrategyCfg({ slPct: slV, tpPct: tpV, evalStartIdx: oosStart }));
                        const ret = rOos ? Number(rOos.totalReturnPct || 0) : 0;
                        const pf = rOos ? Number(rOos.profitFactor || 0) : 0;
                        const isCur = Number(state.strategySlPct) === slV && Number(state.strategyTpPct) === tpV;
                        const bg = ret > 2 ? 'rgba(16,185,129,0.22)' : (ret < -2 ? 'rgba(239,68,68,0.18)' : 'rgba(148,163,184,0.12)');
                        return `<td style="padding:5px 7px;text-align:center;cursor:pointer;border-radius:6px;background:${bg};border:${isCur ? '2px solid #38bdf8' : '1px solid rgba(148,163,184,0.22)'};" data-st-grid-sl="${slV}" data-st-grid-tp="${tpV}" title="클릭하여 SL ${slV}% / TP ${tpV}% 즉시 적용"><b>${ret >= 0 ? '+' : ''}${ret.toFixed(1)}%</b><div style="font-size:10px;opacity:0.8;">PF ${pf >= 99 ? '∞' : pf.toFixed(2)}</div></td>`;
                    }).join('');
                    return `<tr><th style="padding:4px 8px;font-size:11px;white-space:nowrap;">SL ${slV === 0 ? 'OFF' : slV + '%'}</th>${tds}</tr>`;
                }).join('');
                return `
                    <div id="tv2-st-oos-grid" class="tv2-st-oos-grid">
                        <div class="tv2-st-oos-title">⚡ 3×3 SL/TP Out-of-Sample(후반 30%) 파라미터 안정성 매트릭스 — 셀 클릭 시 즉시 적용</div>
                        <table class="tv2-st-oos-tbl">
                            <thead><tr><th></th>${tpGrid.map(tpV => `<th>TP ${tpV === 0 ? 'OFF' : tpV + '%'}</th>`).join('')}</tr></thead>
                            <tbody>${rowsHtml}</tbody>
                        </table>
                    </div>
                `;
            })()}

            <div class="tv2-st-kpis">
                <div class="tv2-st-kpi"><span>전략 순수익률</span><strong class="${res.totalReturnPct >= 0 ? 'tv2-pos' : 'tv2-neg'}">${res.totalReturnPct >= 0 ? '+' : ''}${res.totalReturnPct.toFixed(2)}%</strong></div>
                <div class="tv2-st-kpi"><span>Buy&amp;Hold (알파)</span><strong>${res.bhReturnPct >= 0 ? '+' : ''}${res.bhReturnPct.toFixed(1)}% (${alpha >= 0 ? '+' : ''}${alpha.toFixed(1)}%p)</strong></div>
                <div class="tv2-st-kpi"><span>승률 (총 ${res.tradeCount}건)</span><strong>${res.winRate.toFixed(1)}%</strong></div>
                <div class="tv2-st-kpi"><span>손익비 (Profit Factor)</span><strong>${res.profitFactor >= 99 ? '∞' : res.profitFactor.toFixed(2)}</strong></div>
                <div class="tv2-st-kpi" title="연환산 기준: √${res.sharpeAnnualFactor || 252} (무위험수익률 0% 가정)"><span>샤프지수 (√${res.sharpeAnnualFactor || 252})</span><strong>${res.sharpe.toFixed(2)}</strong></div>
                <div class="tv2-st-kpi"><span>최대낙폭 (MDD)</span><strong class="tv2-neg">${res.maxDd.toFixed(2)}%</strong></div>
            </div>

            <div class="tvp-sea-chart-box">
                ${proValStripHtml}
                <svg class="tv2-st-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="전략 에쿼티 커브">
                    <line x1="${padL}" y1="${yFor(100).toFixed(1)}" x2="${W - padR}" y2="${yFor(100).toFixed(1)}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="4 3"/>
                    <polyline fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="5 3" points="${bhPts}" />
                    <polyline fill="none" stroke="#38bdf8" stroke-width="2.6" points="${eqPts}" />
                    <text x="${padL - 5}" y="${(yFor(maxE) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">${maxE.toFixed(0)}</text>
                    <text x="${padL - 5}" y="${(yFor(100) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">100</text>
                    <text x="${padL - 5}" y="${(yFor(minE) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">${minE.toFixed(0)}</text>
                </svg>
                <div class="tvp-sea-legend">
                    <span class="tvp-sea-leg-item"><i style="background:#38bdf8;"></i>전략 누적 자산 (시작=100)</span>
                    <span class="tvp-sea-leg-item"><i style="background:#94a3b8;"></i>단순 보유 (Buy &amp; Hold)</span>
                    <span class="tvp-sea-leg-item">최대 연승 ${res.maxWinStreak}회 · 최대 연패 ${res.maxLossStreak}회</span>
                </div>
            </div>

            <div class="tvp-sea-table-wrap" id="tv2-st-ledger-wrap" style="max-height:220px;overflow-y:auto;">
                <table class="tvp-sea-table">
                    <thead>
                        <tr><th>#</th><th>구간</th><th>진입일 (클릭→이동)</th><th>진입가</th><th>청산일</th><th>청산가</th><th>보유봉</th><th>순수익률</th><th>낙폭(DD)</th><th>청산 사유</th></tr>
                    </thead>
                    <tbody>
                        ${(() => {
                            const oosCut = candles.length >= 60 ? Math.floor(candles.length * 0.7) : Infinity;
                            let runEq = 100, runPk = 100;
                            const enriched = res.trades.map(tr => {
                                runEq *= (1 + (Number(tr.pnlPct) || 0) / 100);
                                if (runEq > runPk) runPk = runEq;
                                const ddAfter = runPk > 0 ? ((runEq - runPk) / runPk) * 100 : 0;
                                const isOosTr = Number.isInteger(tr.entryIdx) && tr.entryIdx >= oosCut;
                                return { ...tr, ddAfter, isOosTr };
                            });
                            const _stBlind = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                            return enriched.slice().reverse().map((tr, idx) => `
                            <tr class="tv2-st-trow" data-st-jump="${_stBlind ? '' : esc(tr.entryDate)}" data-st-jump-idx="${Number.isInteger(tr.entryIdx) ? tr.entryIdx : ''}" style="cursor:pointer;">
                                <td>${enriched.length - idx}</td>
                                <td><span style="font-size:10px;padding:1px 5px;border-radius:4px;font-weight:700;background:${tr.isOosTr ? 'rgba(56,189,248,0.18)' : 'rgba(148,163,184,0.16)'};color:${tr.isOosTr ? '#38bdf8' : '#94a3b8'};">${candles.length < 60 ? '전체' : (tr.isOosTr ? 'OOS' : 'IS')}</span></td>
                                <td><b>${(document.body && document.body.classList.contains('tv2-replay-blind')) ? `Bar #${(tr.entryIdx != null ? tr.entryIdx + 1 : idx + 1)}` : esc(tr.entryDate)}</b></td>
                                <td>${esc(fmtPx(tr.entryPx, meta.code))}</td>
                                <td>${(document.body && document.body.classList.contains('tv2-replay-blind')) ? `Bar #${(tr.exitIdx != null ? tr.exitIdx + 1 : idx + 1 + (tr.bars || 1))}` : esc(tr.exitDate)}</td>
                                <td>${esc(fmtPx(tr.exitPx, meta.code))}</td>
                                <td>${tr.bars}봉</td>
                                <td class="${tr.pnlPct >= 0 ? 'tv2-pos' : 'tv2-neg'}"><b>${tr.pnlPct >= 0 ? '+' : ''}${tr.pnlPct.toFixed(2)}%</b></td>
                                <td class="${tr.ddAfter < -0.05 ? 'tv2-neg' : 'tvd-muted-sm'}">${tr.ddAfter.toFixed(1)}%</td>
                                <td>${esc(tr.reason)}</td>
                            </tr>
                        `).join('') || '<tr><td colspan="10" style="padding:18px;">해당 조건으로 발생한 매매 체결이 없습니다.</td></tr>';
                        })()}
                    </tbody>
                </table>
            </div>
            <div class="tvp-disclaimer">※ 신호 발생 다음 봉 시가 체결 · SL/TP 갭 우선 판정(미래참조 0%) 시뮬레이션이며 투자 권유가 아닙니다.</div>
        `;

        const rerun = () => {
            const sEl = body.querySelector('#tv2-st-sel');
            const fEl = body.querySelector('#tv2-st-fee');
            const slpEl = body.querySelector('#tv2-st-slip');
            const slEl = body.querySelector('#tv2-st-sl');
            const tpEl = body.querySelector('#tv2-st-tp');
            if (sEl) state.strategyId = sEl.value;
            if (fEl) state.strategyFeePct = Math.max(0, Number(fEl.value) || 0);
            if (slpEl) state.strategySlipPct = Math.max(0, Number(slpEl.value) || 0);
            if (slEl) state.strategySlPct = Math.max(0, Number(slEl.value) || 0);
            if (tpEl) state.strategyTpPct = Math.max(0, Number(tpEl.value) || 0);
            renderStrategyModalBody();
            if (state.strategyOverlayOn) {
                syncCausalStrategyOverlay();
                renderVolumeProfiles();
            }
        };
        const runBtn = body.querySelector('#tv2-st-run');
        if (runBtn) runBtn.addEventListener('click', rerun);
        const ovBtn = body.querySelector('#tv2-st-overlay-btn');
        const stCalcBtn = body.querySelector('#tv2-st-calc-btn');
        if (stCalcBtn) {
            stCalcBtn.addEventListener('click', () => {
                if (document.body && document.body.classList.contains('tv2-replay-blind')) {
                    showToast('🙈 블라인드 리플레이 중에는 1R 계산기 전송이 비활성화됩니다.');
                    return;
                }
                if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode()) {
                    showToast('⚠️ 비율(Ratio) 비교 모드에서는 1R 계산기 전송이 제한됩니다.');
                    return;
                }
                const stNow = getScannerState();
                const mNow = getActiveStockMeta(stNow);
                const cNow = getActiveCausalCandles();
                if (!mNow || !cNow.length) return;
                const lastC = Number(cNow[cNow.length - 1].close || 0);
                if (!(lastC > 0)) return;
                const slPct = Math.max(0.5, Number(state.strategySlPct) || 5);
                const tpPct = Math.max(1, Number(state.strategyTpPct) || 12);
                const isCr = String(mNow.code || '').toUpperCase().startsWith('KRW-');
                const isUs = !isCr && (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(mNow.code) : false);
                if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                    closeStrategyModal();
                    window.TraderRoom.navigate('trader-calc', {
                        isExternalHandoff: true,
                        assetType: isCr ? 'crypto_krw' : (isUs ? 'us' : 'krx'),
                        code: mNow.code,
                        symbol: mNow.code,
                        stockName: mNow.name,
                        entryPrice: roundPx(lastC, mNow.code),
                        stopPrice: roundPx(lastC * (1 - slPct / 100), mNow.code),
                        targetPrice: roundPx(lastC * (1 + tpPct / 100), mNow.code)
                    });
                    showToast(`📐 ${mNow.name} SL -${slPct}% / TP +${tpPct}% → 1R 계산기 전송`);
                }
            });
        }
        if (ovBtn) {
            ovBtn.addEventListener('click', () => {
                state.strategyOverlayOn = !state.strategyOverlayOn;
                const cat = STRATEGY_CATALOG.find(s => s.id === state.strategyId);
                state.strategyOverlayLabel = cat ? cat.label : state.strategyId;
                state.strategyOverlayCode = (getActiveStockMeta(getScannerState()) || {}).code || '';
                state.strategyOverlayTrades = state.strategyOverlayOn ? res.trades.slice() : [];
                ovBtn.classList.toggle('active', state.strategyOverlayOn);
                ovBtn.textContent = state.strategyOverlayOn ? '📍 차트 표시 ON' : '📍 차트에 매매 표시';
                renderVolumeProfiles();
                showToast(state.strategyOverlayOn ? `📍 전략 매매 ${res.trades.length}건 차트 투영 ON` : '📍 전략 차트 오버레이 OFF');
            });
        }
        const gridBtn = body.querySelector('#tv2-st-grid-btn');
        if (gridBtn) {
            gridBtn.addEventListener('click', () => {
                state.strategyGridOpen = !state.strategyGridOpen;
                renderStrategyModalBody();
            });
        }
        const boardBtn = body.querySelector('#tv2-st-board-btn');
        if (boardBtn) {
            boardBtn.addEventListener('click', () => {
                state.strategyBoardOpen = !state.strategyBoardOpen;
                renderStrategyModalBody();
            });
        }
        body.querySelectorAll('[data-st-board-id]').forEach(tr => {
            tr.addEventListener('click', () => {
                const sid = tr.getAttribute('data-st-board-id');
                if (!sid) return;
                state.strategyId = sid;
                state.strategyOverlayOn = true;
                renderStrategyModalBody();
                syncCausalStrategyOverlay();
                renderVolumeProfiles();
                const cat = STRATEGY_CATALOG.find(s => s.id === sid);
                showToast(`🏆 ${cat ? cat.label : sid} 적용 및 차트 매매 투영 ON`);
            });
        });
        body.querySelectorAll('[data-st-grid-sl][data-st-grid-tp]').forEach(td => {
            td.addEventListener('click', () => {
                state.strategySlPct = Number(td.getAttribute('data-st-grid-sl')) || 0;
                state.strategyTpPct = Number(td.getAttribute('data-st-grid-tp')) || 0;
                renderStrategyModalBody();
                if (state.strategyOverlayOn) syncCausalStrategyOverlay();
                renderVolumeProfiles();
                showToast(`⚡ SL ${state.strategySlPct}% / TP ${state.strategyTpPct}% 적용 완료`);
            });
        });
        const selEl = body.querySelector('#tv2-st-sel');
        if (selEl) selEl.addEventListener('change', rerun);
        body.querySelectorAll('[data-st-jump]').forEach(tr => {
            tr.addEventListener('click', () => {
                const dt = tr.getAttribute('data-st-jump');
                const rawIdx = tr.getAttribute('data-st-jump-idx');
                closeStrategyModal();
                // [v203 P3] Jump directly to exact logical bar index on intraday charts when available
                if (rawIdx !== null && rawIdx !== '' && Number.isInteger(Number(rawIdx))) {
                    const stNow = getScannerState();
                    const candlesNow = getActiveCausalCandles();
                    const bIdx = Number(rawIdx);
                    if (stNow && stNow.chartInstance && bIdx >= 0 && bIdx < candlesNow.length) {
                        try {
                            const span = 45;
                            stNow.chartInstance.timeScale().setVisibleLogicalRange({
                                from: Math.max(0, bIdx - span),
                                to: Math.min(candlesNow.length + 5, bIdx + span)
                            });
                            return;
                        } catch (err) {}
                    }
                }
                jumpChartToDate(dt);
            });
        });
    }

    function openStrategyModal() {
        state.strategyOpen = true;
        let ov = document.getElementById('tv2-strategy-modal');
        if (!ov) {
            ov = document.createElement('div');
            ov.id = 'tv2-strategy-modal';
            ov.className = 'tvp-modal-overlay';
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-modal', 'true');
            ov.setAttribute('aria-label', '통합 전략 테스터 Pro');
            ov.innerHTML = `
                <div class="tvp-modal-card tvp-modal-wide">
                    <div class="tvp-modal-hdr">
                        <div class="tvp-modal-title">🧪 통합 전략 테스터 Pro <span class="tvp-modal-sub">0-API 인과 백테스트 · 에쿼티 커브 · Profit Factor · Sharpe · MDD</span></div>
                        <button type="button" class="tvp-modal-close" id="tv2-strategy-close" aria-label="닫기">✕</button>
                    </div>
                    <div class="tvp-modal-body" id="tv2-strategy-body"></div>
                </div>
            `;
            ov.addEventListener('click', (e) => { if (e.target === ov) closeStrategyModal(); });
            document.body.appendChild(ov);
            ov.querySelector('#tv2-strategy-close').addEventListener('click', closeStrategyModal);
        }
        renderStrategyModalBody();
    }

    // =========================================================================
    // Mounting & Event Wiring
    // =========================================================================
    function bindCanvasListeners() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (host && host.dataset.tv2Bound !== '1') {
            host.dataset.tv2Bound = '1';
            host.addEventListener('contextmenu', (e) => {
                if (!isScannerVisible()) return;
                if (e.target && e.target.closest && e.target.closest('button, input, select, .tvp-fav-draw-bar, .tvp-event-tooltip, #tv2-ctx-menu')) return;
                e.preventDefault();
                openContextMenu(e);
            });
            host.addEventListener('click', handleFrvpCanvasClick, true);
            // [v219 Track B-3 / v230 P1-07 + UP-4] Capture-phase pointer drag on FRVP/RegChannel/BarPattern/Pitchfork (touch-friendly, Esc rollback, deferred save, live HUD)
            let activeDrag = null;
            let dragSnapshot = null;
            let dragDirty = false;
            const hideDragHud = () => {
                const hud = document.getElementById('tv2-drag-hud');
                if (hud) hud.remove();
            };
            const updateDragHud = (rx, ry, text) => {
                if (!text) { hideDragHud(); return; }
                let hud = document.getElementById('tv2-drag-hud');
                if (!hud) {
                    hud = document.createElement('div');
                    hud.id = 'tv2-drag-hud';
                    hud.className = 'tv2-drag-hud';
                    host.appendChild(hud);
                }
                hud.textContent = text;
                const hw = host.clientWidth || 640;
                const hh = host.clientHeight || 420;
                const hudW = Math.min(hw - 16, hud.offsetWidth || 220);
                hud.style.left = `${Math.max(8, Math.min(hw - hudW - 8, Math.round(rx + 14)))}px`;
                hud.style.top = `${Math.max(8, Math.min(hh - 36, Math.round(ry - 34)))}px`;
            };
            const rollbackActiveDrag = () => {
                if (!activeDrag) return;
                const kind = activeDrag.kind;
                const relPid = activeDrag.pointerId;
                if (dragSnapshot) {
                    if (kind === 'frvp') {
                        state._vpDraft = null;
                        saveAllVpStore(dragSnapshot, false);
                    } else {
                        state._proDrawDraft = null;
                        saveAllProDrawStore(dragSnapshot, false);
                    }
                } else {
                    state._vpDraft = null;
                    state._proDrawDraft = null;
                }
                activeDrag = null;
                dragSnapshot = null;
                dragDirty = false;
                state._rollbackDrag = null;
                host.style.cursor = '';
                host.style.touchAction = '';
                if (relPid != null) { try { host.releasePointerCapture(relPid); } catch (e) {} }
                hideDragHud();
                renderVolumeProfiles();
                showToast('작도 드래그 취소 (원복 완료)');
            };
            const findHitHandle = (rx, ry, isTouch) => {
                const hs = Array.isArray(state._dragHandles) ? state._dragHandles : [];
                let best = null, bestD = isTouch ? 22 : 12;
                for (let i = 0; i < hs.length; i++) {
                    const d = Math.hypot(rx - hs[i].x, ry - hs[i].y);
                    if (d <= bestD) { bestD = d; best = hs[i]; }
                }
                return best;
            };
            host.addEventListener('pointerdown', (ev) => {
                if ((ev.pointerType === 'mouse' && ev.button !== 0) || state.vpPickingMode || state.proDrawMode) return;
                if (ev.target && ev.target.closest && ev.target.closest('button, input, select, .tv2-vp-chip, .tv2-pro-chip, #tv2-ctx-menu')) return;
                const rect = host.getBoundingClientRect();
                const hit = findHitHandle(ev.clientX - rect.left, ev.clientY - rect.top, ev.pointerType === 'touch');
                if (!hit) return;
                activeDrag = { ...hit, pointerId: ev.pointerId };
                dragDirty = false;
                host.style.touchAction = 'none';
                try {
                    const baseStore = hit.kind === 'frvp' ? loadAllVpStore() : loadAllProDrawStore();
                    dragSnapshot = JSON.parse(JSON.stringify(baseStore));
                    if (hit.kind === 'frvp') state._vpDraft = JSON.parse(JSON.stringify(baseStore));
                    else state._proDrawDraft = JSON.parse(JSON.stringify(baseStore));
                } catch (e) { dragSnapshot = null; }
                state._rollbackDrag = rollbackActiveDrag;
                ev.preventDefault();
                ev.stopPropagation();
                try { host.setPointerCapture(ev.pointerId); } catch (e) {}
            }, true);
            host.addEventListener('pointermove', (ev) => {
                const rect = host.getBoundingClientRect();
                const rx = ev.clientX - rect.left;
                const ry = ev.clientY - rect.top;
                if (!activeDrag) {
                    const hoverHit = findHitHandle(rx, ry, ev.pointerType === 'touch');
                    if (hoverHit) host.style.cursor = hoverHit.kind === 'frvp' ? 'ew-resize' : 'grab';
                    else if (host.style.cursor === 'ew-resize' || host.style.cursor === 'grab') host.style.cursor = '';
                    return;
                }
                ev.preventDefault();
                ev.stopPropagation();
                const stNow = getScannerState();
                const candlesNow = getActiveCausalCandles();
                if (!stNow || !stNow.chartInstance || !stNow.candlestickSeries || !candlesNow.length) return;
                const lg = stNow.chartInstance.timeScale().coordinateToLogical(rx);
                if (lg == null || !Number.isFinite(lg)) return;
                const rawIdx = Math.round(lg);
                const idx = Math.max(0, Math.min(candlesNow.length - 1, rawIdx));
                const bar = candlesNow[idx];
                if (!bar) return;
                if (activeDrag.kind === 'frvp') {
                    const store = loadAllVpStore();
                    const list = Array.isArray(store[activeDrag.code]) ? store[activeDrag.code] : [];
                    const tgt = list.find(p => p && p.id === activeDrag.id);
                    if (tgt) {
                        if (activeDrag.handle === 'start') tgt.startTime = bar.time;
                        else tgt.endTime = bar.time;
                        const si = findBarIndexByTime(candlesNow, tgt.startTime);
                        const ei = findBarIndexByTime(candlesNow, tgt.endTime);
                        if (si >= 0 && ei >= 0 && si > ei) {
                            const tmpT = tgt.startTime;
                            tgt.startTime = tgt.endTime;
                            tgt.endTime = tmpT;
                            activeDrag.handle = (activeDrag.handle === 'start') ? 'end' : 'start';
                        }
                        store[activeDrag.code] = list;
                        saveAllVpStore(store, true);
                        dragDirty = true;
                        const vpLive = computeVolumeProfileRange(candlesNow, Math.min(si, ei), Math.max(si, ei));
                        if (vpLive) {
                            updateDragHud(rx, ry, `📊 ${vpLive.barCount}봉 · POC ${fmtPx(vpLive.pocPrice, activeDrag.code)} · VAH ${fmtPx(vpLive.vahPrice, activeDrag.code)} / VAL ${fmtPx(vpLive.valPrice, activeDrag.code)}`);
                        }
                        scheduleVpRender();
                    }
                } else if (activeDrag.kind === 'pitchfork') {
                    let px = null;
                    try { px = stNow.candlestickSeries.coordinateToPrice(ry); } catch (e) {}
                    if (!(px > 0)) return;
                    if (ev.ctrlKey || ev.metaKey) {
                        const cands = [Number(bar.open), Number(bar.high), Number(bar.low), Number(bar.close)].filter(v => v > 0);
                        if (cands.length) {
                            px = cands.reduce((best, cur) => Math.abs(cur - px) < Math.abs(best - px) ? cur : best, cands[0]);
                        }
                    }
                    const rPx = roundPx(px, activeDrag.code);
                    const patch = {};
                    patch[activeDrag.handle] = { time: bar.time, price: rPx };
                    dragDirty = true;
                    updateDragHud(rx, ry, `🔱 ${String(activeDrag.handle || '').toUpperCase()} · ${fmtPx(rPx, activeDrag.code)}${(ev.ctrlKey || ev.metaKey) ? ' (OHLC 자석)' : ''}`);
                    updateProDrawing(activeDrag.code, activeDrag.id, patch, true);
                } else if (activeDrag.kind === 'reg_channel') {
                    const store = loadAllProDrawStore();
                    const list = Array.isArray(store[activeDrag.code]) ? store[activeDrag.code] : [];
                    const tgt = list.find(x => x && x.id === activeDrag.id);
                    if (!tgt) return;
                    let nextStart = activeDrag.handle === 'start' ? bar.time : tgt.startTime;
                    let nextEnd = activeDrag.handle === 'end' ? bar.time : tgt.endTime;
                    let si = findBarIndexByTime(candlesNow, nextStart);
                    let ei = findBarIndexByTime(candlesNow, nextEnd);
                    if (si < 0 || ei < 0 || Math.abs(si - ei) < 2) return;
                    if (si > ei) {
                        const tmp = nextStart;
                        nextStart = nextEnd;
                        nextEnd = tmp;
                        const tmpI = si; si = ei; ei = tmpI;
                        activeDrag.handle = (activeDrag.handle === 'start') ? 'end' : 'start';
                    }
                    dragDirty = true;
                    const regLive = computeRegressionChannel(candlesNow, si, ei);
                    if (regLive) {
                        updateDragHud(rx, ry, `📐 ${regLive.barCount}봉 · R² ${regLive.r2.toFixed(2)} · 기울기 ${regLive.slopePct >= 0 ? '+' : ''}${regLive.slopePct.toFixed(2)}%/봉`);
                    }
                    updateProDrawing(activeDrag.code, activeDrag.id, { startTime: nextStart, endTime: nextEnd }, true);
                } else if (activeDrag.kind === 'bar_pattern') {
                    const lastIdx = candlesNow.length - 1;
                    const futureShift = rawIdx > lastIdx ? Math.min(120, rawIdx - lastIdx) : 0;
                    const anchorBar = candlesNow[futureShift > 0 ? lastIdx : idx];
                    dragDirty = true;
                    updateDragHud(rx, ry, futureShift > 0 ? `👻 미래 +${futureShift}봉 투영 (Esc 취소)` : `👻 기준봉 #${idx + 1} 이동 (Esc 취소)`);
                    updateProDrawing(activeDrag.code, activeDrag.id, { targetTime: anchorBar.time, shiftBars: futureShift, ghostIdxOffset: futureShift }, true);
                }
            }, true);
            const endDrag = (ev) => {
                if (!activeDrag) return;
                if (ev && ev.type === 'pointercancel') {
                    rollbackActiveDrag();
                    return;
                }
                const kind = activeDrag.kind;
                if (dragDirty) {
                    if (kind === 'frvp' && state._vpDraft) saveAllVpStore(state._vpDraft, false);
                    else if (kind !== 'frvp' && state._proDrawDraft) saveAllProDrawStore(state._proDrawDraft, false);
                } else {
                    state._vpDraft = null;
                    state._proDrawDraft = null;
                }
                activeDrag = null;
                dragSnapshot = null;
                dragDirty = false;
                state._rollbackDrag = null;
                host.style.cursor = '';
                host.style.touchAction = '';
                hideDragHud();
                try { host.releasePointerCapture(ev.pointerId); } catch (e) {}
            };
            host.addEventListener('pointerup', endDrag, true);
            host.addEventListener('pointercancel', endDrag, true);
        }

        const st = getScannerState();
        if (st && st.chartInstance && state.vpBoundChart !== st.chartInstance) {
            state.vpBoundChart = st.chartInstance;
            try {
                st.chartInstance.timeScale().subscribeVisibleLogicalRangeChange(() => {
                    scheduleVpRender();
                    if (state.cpatEnabled) renderCandlestickPatterns();
                });
            } catch (e) {}
        }

        const deck = document.getElementById('cs-replay-deck');
        if (deck && deck.dataset.tv2Observed !== '1') {
            deck.dataset.tv2Observed = '1';
            const mo = new MutationObserver(() => {
                enhanceBarReplayControls();
                scheduleVpRender();
            });
            mo.observe(deck, { childList: true, attributes: true, attributeFilter: ['style'] });
        }
    }

    function mountControls() {
        const inlineCtrl = document.getElementById('cwp-inline-ctrl');
        if (inlineCtrl && !document.getElementById('tv2-btn-frvp')) {
            const frvpBtn = document.createElement('button');
            frvpBtn.type = 'button';
            frvpBtn.id = 'tv2-btn-frvp';
            frvpBtn.className = 'cwp-mini-pill-btn';
            frvpBtn.title = '고정 구간 매물대 프로파일 (FRVP: 시작봉·종료봉 2점 클릭)';
            frvpBtn.textContent = '📊 구간매물대';
            frvpBtn.addEventListener('click', () => setFrvpPickMode(!state.vpPickingMode));

            const gotoBtn = document.createElement('button');
            gotoBtn.type = 'button';
            gotoBtn.id = 'tv2-btn-goto';
            gotoBtn.className = 'cwp-mini-pill-btn';
            gotoBtn.title = '지정 날짜로 차트 즉시 이동 (Alt+G)';
            gotoBtn.textContent = '📅 날짜이동';
            gotoBtn.addEventListener('click', openGoToDateModal);

            const cpatBtn = document.createElement('button');
            cpatBtn.type = 'button';
            cpatBtn.id = 'tv2-btn-cpat';
            cpatBtn.className = `cwp-mini-pill-btn${state.cpatEnabled ? ' active' : ''}`;
            cpatBtn.title = '14종 정통 캔들 패턴 자동 인식 배지 & 5봉 승률 통계 (기본 OFF)';
            cpatBtn.textContent = '🕯️ 캔들패턴';
            cpatBtn.addEventListener('click', () => {
                state.cpatEnabled = !state.cpatEnabled;
                cpatBtn.classList.toggle('active', state.cpatEnabled);
                const cnt = renderCandlestickPatterns();
                showToast(state.cpatEnabled ? `🕯️ 14종 캔들 패턴 ON (현재 화면 ${cnt}건 탐지)` : '🕯️ 캔들 패턴 OFF');
            });

            const mcmpBtn = document.createElement('button');
            mcmpBtn.type = 'button';
            mcmpBtn.id = 'tv2-btn-multicmp';
            mcmpBtn.className = 'cwp-mini-pill-btn';
            mcmpBtn.title = '최대 4종목 동시 수익률 비교 + 상관계수(r)·베타(β) 매트릭스';
            mcmpBtn.textContent = '⚖️ 4종비교';
            mcmpBtn.addEventListener('click', openMultiCmpModal);

            const stratBtn = document.createElement('button');
            stratBtn.type = 'button';
            stratBtn.id = 'tv2-btn-strategy';
            stratBtn.className = 'cwp-mini-pill-btn';
            stratBtn.title = '통합 전략 테스터 Pro (에쿼티 커브 · Profit Factor · Sharpe · MDD · 체결 로그)';
            stratBtn.textContent = '🧪 전략테스터';
            stratBtn.addEventListener('click', openStrategyModal);

            const proDrawBtn = document.createElement('button');
            proDrawBtn.type = 'button';
            proDrawBtn.id = 'tv2-btn-prodraw';
            proDrawBtn.className = 'cwp-mini-pill-btn';
            proDrawBtn.title = '프로 작도 도구: 바 패턴 고스트 복제 · OLS 선형회귀 채널 · 앤드류스 피치포크 (꼭짓점/경계 드래그 지원)';
            proDrawBtn.textContent = '📐 프로작도 ▾';
            proDrawBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (state.proDrawMode) {
                    setProDrawMode(null);
                    showToast('프로 작도 모드 취소');
                } else {
                    toggleProDrawMenu(proDrawBtn);
                }
            });

            // [v219 Track B-3] Complete Blind Drill Preset (random liquid stock + random historical bar + auto Blind Mode ON)
            const blindDrillBtn = document.createElement('button');
            blindDrillBtn.type = 'button';
            blindDrillBtn.id = 'tv2-btn-blind-drill';
            blindDrillBtn.className = 'cwp-mini-pill-btn';
            blindDrillBtn.title = '완전 블라인드 드릴: 랜덤 유동 종목 + 랜덤 과거 시점 + 종목명/날짜 비공개 리플레이 즉시 시작';
            blindDrillBtn.textContent = '🎲 블라인드드릴';
            blindDrillBtn.addEventListener('click', async () => {
                const liquidPool = [
                    { code: '005930', name: '삼성전자' }, { code: '000660', name: 'SK하이닉스' },
                    { code: '035420', name: 'NAVER' }, { code: '005380', name: '현대차' },
                    { code: '051910', name: 'LG화학' }, { code: '068270', name: '셀트리온' },
                    { code: 'NVDA', name: 'NVIDIA' }, { code: 'AAPL', name: 'Apple' },
                    { code: 'MSFT', name: 'Microsoft' }, { code: 'AMZN', name: 'Amazon' },
                    { code: 'META', name: 'Meta' }, { code: 'TSLA', name: 'Tesla' },
                    { code: 'AMD', name: 'AMD' }, { code: 'AVGO', name: 'Broadcom' }
                ];
                const curCode = String((getActiveStockMeta(getScannerState()) || {}).code || '').toUpperCase();
                const candidates = liquidPool.filter(x => x.code !== curCode);
                const pick = candidates[Math.floor(Math.random() * candidates.length)] || liquidPool[0];
                showToast('🎲 완전 블라인드 드릴 준비 중... (종목·시점 무작위 배정)');
                // [v224 P1-07d / v230 P1-06] Engage pre-fetch blindPrep + full-wrapper veil BEFORE selectStock so 0ms clues leak
                state.blindPrep = true;
                state.blindReplay = true;
                applyBlindReplayClass();
                const chartHost = document.getElementById('cs-chart-wrapper') || document.getElementById('cs-chart-canvas-box');
                let veil = document.getElementById('tv2-blind-prep-veil');
                if (chartHost && !veil) {
                    veil = document.createElement('div');
                    veil.id = 'tv2-blind-prep-veil';
                    veil.style.cssText = 'position:absolute;inset:0;z-index:95;display:flex;align-items:center;justify-content:center;background:rgba(9,13,24,0.97);color:#e2e8f0;font-weight:800;font-size:14px;letter-spacing:-0.01em;';
                    veil.textContent = '🙈 블라인드 종목·과거 시점 무작위 세팅 중...';
                    chartHost.appendChild(veil);
                }
                const removeVeil = () => {
                    state.blindPrep = false;
                    const vEl = document.getElementById('tv2-blind-prep-veil');
                    if (vEl) vEl.remove();
                    applyBlindReplayClass();
                };
                try {
                    if (window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                        await window.ChartScanner.selectStock(pick.code, pick.name, { skipUrlSync: true });
                    }
                    if (!state.blindPrep || !isScannerVisible()) { removeVeil(); return; }
                    let tries = 0;
                    const waitCandles = () => {
                        if (!state.blindPrep || !isScannerVisible()) { removeVeil(); return; }
                        const stNow = getScannerState();
                        const rawC = (stNow && (stNow.replayFullCandles || stNow.currentCandles || stNow.candles)) || [];
                        if (rawC.length >= 60 && window.ChartScanner && typeof window.ChartScanner.startBarReplay === 'function') {
                            const lo = Math.max(25, Math.floor(rawC.length * 0.35));
                            const hi = Math.max(lo + 5, Math.floor(rawC.length * 0.70));
                            const randIdx = lo + Math.floor(Math.random() * (hi - lo));
                            state.blindReplay = true;
                            state.blindStartIdx = randIdx;
                            window.ChartScanner.startBarReplay(randIdx);
                            applyBlindReplayClass();
                            removeVeil();
                            showToast(`🙈 완전 블라인드 드릴 시작! (총 ${rawC.length}봉 중 #${randIdx + 1}봉부터 실전 훈련)`);
                            return;
                        }
                        if (++tries < 30) {
                            setTimeout(waitCandles, 180);
                        } else {
                            removeVeil();
                        }
                    };
                    waitCandles();
                } catch (e) {
                    removeVeil();
                }
            });

            inlineCtrl.appendChild(frvpBtn);
            inlineCtrl.appendChild(gotoBtn);
            inlineCtrl.appendChild(cpatBtn);
            inlineCtrl.appendChild(mcmpBtn);
            inlineCtrl.appendChild(stratBtn);
            inlineCtrl.appendChild(proDrawBtn);
            inlineCtrl.appendChild(blindDrillBtn);
        }
        bindCanvasListeners();
        enhanceBarReplayControls();
    }

    function init() {
        mountControls();
        document.addEventListener('mousedown', (e) => {
            const menu = document.getElementById('tv2-ctx-menu');
            if (menu && menu.style.display !== 'none' && (!e.target || !e.target.closest || !e.target.closest('#tv2-ctx-menu'))) {
                hideContextMenu();
            }
            const pdPop = document.getElementById('tv2-prodraw-pop');
            if (pdPop && (!e.target || !e.target.closest || (!e.target.closest('#tv2-prodraw-pop') && !e.target.closest('#tv2-btn-prodraw')))) {
                closeProDrawMenu();
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (typeof state._rollbackDrag === 'function') {
                    e.preventDefault();
                    e.stopPropagation();
                    state._rollbackDrag();
                    return;
                }
                const brModal = document.getElementById('tv2-blind-reveal-modal');
                if (brModal) brModal.remove();
                hideContextMenu();
                hideCpatTip();
                closeProDrawMenu();
                if (state.gotoOpen) closeGoToDateModal();
                if (state.multiCmpOpen) closeMultiCmpModal();
                if (state.strategyOpen) closeStrategyModal();
                if (state.vpPickingMode) setFrvpPickMode(false);
                if (state.proDrawMode) setProDrawMode(null);
                return;
            }
            if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'g' || e.key === 'G')) {
                if (!isScannerVisible()) return;
                const mcOv = document.getElementById('cs-multichart-overlay');
                if (mcOv && mcOv.classList.contains('is-open')) return;
                const act = document.activeElement;
                const tag = act && act.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (act && act.isContentEditable)) return;
                e.preventDefault();
                openGoToDateModal();
            }
        });

        window.addEventListener('dajavata:stock-changing', () => {
            setFrvpPickMode(false);
            setProDrawMode(null);
            state.strategyOverlayOn = false;
            state.strategyOverlayTrades = [];
            state.strategyOverlayCode = '';
        });
        window.addEventListener('dajavata:chart-rendered', () => {
            mountControls();
            syncCausalStrategyOverlay();
            scheduleVpRender();
            if (state.cpatEnabled) renderCandlestickPatterns();
            if (state.strategyOpen) renderStrategyModalBody();
            renderMtfConfluenceMatrix();
        });
        window.addEventListener('dajavata:replay-step', () => {
            enhanceBarReplayControls();
            const _stRp = getScannerState();
            if (state.blindReplay && state.blindStartIdx == null && _stRp && _stRp.replayMode && Number.isFinite(Number(_stRp.replayIdx))) {
                state.blindStartIdx = Math.max(0, Number(_stRp.replayIdx));
            } else if (!_stRp || !_stRp.replayMode) {
                state.blindStartIdx = null;
            }
            syncCausalStrategyOverlay();
            setTimeout(() => { applyBlindReplayClass(); }, 0);
            scheduleVpRender();
            if (state.cpatEnabled) renderCandlestickPatterns();
            if (state.strategyOpen) renderStrategyModalBody();
            if (state.multiCmpOpen) renderMultiCmpBody();
            renderMtfConfluenceMatrix();
        });
        window.addEventListener('dajavata:theme-changed', () => { scheduleVpRender(); renderMtfConfluenceMatrix(); });
        window.addEventListener('dajavata:candle-colors-changed', () => { scheduleVpRender(); renderMtfConfluenceMatrix(); });
        window.addEventListener('dajavata:price-scale-changed', () => {
            scheduleVpRender();
            if (state.cpatEnabled) renderCandlestickPatterns();
        });
        window.addEventListener('dajavata:compare-updated', () => {
            scheduleVpRender();
            if (state.cpatEnabled) renderCandlestickPatterns();
        });
        window.addEventListener('dajavata:scanner-chart-rendered', () => renderMtfConfluenceMatrix());
        window.addEventListener('resize', () => {
            hideContextMenu();
            scheduleVpRender();
        });
        window.addEventListener('dajavata:scanner-hidden', () => {
            hideContextMenu();
            hideCpatTip();
            closeProDrawMenu();
            closeGoToDateModal();
            closeMultiCmpModal();
            closeStrategyModal();
            setFrvpPickMode(false);
            setProDrawMode(null);
            state.blindPrep = false;
            state.blindReplay = false;
            const prepVeil = document.getElementById('tv2-blind-prep-veil');
            if (prepVeil) prepVeil.remove();
            applyBlindReplayClass();
            const mtfBar = document.getElementById('tv2-mtf-matrix-bar');
            if (mtfBar) mtfBar.remove();
        });

        let tries = 0;
        const poll = setInterval(() => {
            mountControls();
            enhanceBarReplayControls();
            tries += 1;
            if (document.getElementById('tv2-btn-frvp') && tries >= 8) clearInterval(poll);
            if (tries >= 25) clearInterval(poll);
        }, 300);
    }

    // [v204 Track A-1 / v207 P3-3] Causal Multi-Timeframe (MTF) Confluence Matrix (Calendar ISO-Week/Month on Daily + Tail-Aligned Nx on Intraday)
    function resampleCausalCalendar(candles, mode) {
        if (!Array.isArray(candles) || candles.length < 20) return [];
        const out = [];
        let curKey = null;
        let agg = null;
        for (let i = 0; i < candles.length; i++) {
            const c = candles[i];
            const ymd = candleTimeToYmd(c.time);
            if (!ymd || ymd.length < 10) return [];
            let key = '';
            if (mode === 'month') {
                key = ymd.slice(0, 7);
            } else {
                const dt = new Date(Date.parse(`${ymd}T00:00:00Z`));
                if (!Number.isFinite(dt.getTime())) return [];
                const dayNum = dt.getUTCDay() || 7;
                dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
                const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
                const wk = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
                key = `${dt.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
            }
            if (key !== curKey) {
                if (agg) out.push(agg);
                curKey = key;
                agg = { time: c.time, open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close), volume: Number(c.volume || 0) };
            } else if (agg) {
                agg.time = c.time;
                if (Number(c.high) > agg.high) agg.high = Number(c.high);
                if (Number(c.low) < agg.low) agg.low = Number(c.low);
                agg.close = Number(c.close);
                agg.volume += Number(c.volume || 0);
            }
        }
        if (agg) out.push(agg);
        return out;
    }

    function resampleCausalBars(candles, step) {
        if (!Array.isArray(candles) || candles.length < step * 4) return [];
        const out = [];
        // [v211 P1-7] Forward-anchored causal buckets (offset=0) so historical buckets NEVER repaint as new bars arrive
        for (let i = 0; i < candles.length; i += step) {
            const end = Math.min(candles.length - 1, i + step - 1);
            const first = candles[i];
            const last = candles[end];
            let hi = -Infinity, lo = Infinity, vol = 0;
            for (let j = i; j <= end; j++) {
                const c = candles[j];
                if (Number(c.high) > hi) hi = Number(c.high);
                if (Number(c.low) < lo) lo = Number(c.low);
                vol += Number(c.volume || 0);
            }
            out.push({ time: last.time, open: Number(first.open), high: hi, low: lo, close: Number(last.close), volume: vol });
        }
        return out;
    }

    function computeTfSignalRow(bars, label) {
        if (!Array.isArray(bars) || bars.length < 22) {
            return { label, ready: false, score: 50, trend: '대기', rsi: null, macdDir: '중립', er: null };
        }
        const closes = bars.map(b => Number(b.close));
        const n = closes.length;
        const ema = (p) => {
            const k = 2 / (p + 1);
            let v = closes[0];
            for (let i = 1; i < n; i++) v = closes[i] * k + v * (1 - k);
            return v;
        };
        const e12 = ema(12), e20 = ema(20), e26 = ema(26), e50 = ema(Math.min(50, n - 1));
        const macd = e12 - e26;
        // Wilder RSI(14)
        let avgG = 0, avgL = 0;
        const rsiP = Math.min(14, n - 2);
        for (let i = 1; i <= rsiP; i++) {
            const d = closes[i] - closes[i - 1];
            if (d > 0) avgG += d; else avgL -= d;
        }
        avgG /= rsiP; avgL /= rsiP;
        for (let i = rsiP + 1; i < n; i++) {
            const d = closes[i] - closes[i - 1];
            avgG = (avgG * (rsiP - 1) + (d > 0 ? d : 0)) / rsiP;
            avgL = (avgL * (rsiP - 1) + (d < 0 ? -d : 0)) / rsiP;
        }
        const rsi = (avgG === 0 && avgL === 0) ? 50 : (avgL === 0 ? 100 : 100 - (100 / (1 + avgG / avgL)));
        // Kaufman Efficiency Ratio (10)
        const erLen = Math.min(10, n - 1);
        const netChg = Math.abs(closes[n - 1] - closes[n - 1 - erLen]);
        let sumAbs = 0;
        for (let i = n - erLen; i < n; i++) sumAbs += Math.abs(closes[i] - closes[i - 1]);
        const er = sumAbs > 0 ? netChg / sumAbs : 0;

        let pts = 50;
        const cur = closes[n - 1];
        if (cur > e20 && e20 > e50) pts += 22;
        else if (cur < e20 && e20 < e50) pts -= 22;
        else if (cur > e20) pts += 10;
        else pts -= 10;
        if (macd > 0) pts += 14; else pts -= 14;
        if (rsi >= 55 && rsi <= 72) pts += 10;
        else if (rsi <= 45 && rsi >= 28) pts -= 10;
        else if (rsi > 75) pts -= 4;
        else if (rsi < 25) pts += 4;
        const score = Math.max(0, Math.min(100, Math.round(pts)));
        const trend = score >= 65 ? '강세' : (score <= 35 ? '약세' : '중립');
        return { label, ready: true, score, trend, rsi, macdDir: macd >= 0 ? '양(+)' : '음(-)', er };
    }

    function renderMtfConfluenceMatrix() {
        const existing = document.getElementById('tv2-mtf-matrix-bar');
        if (!state.mtfMatrixOpen) {
            if (existing) existing.remove();
            return;
        }
        // [v207 P2-2] Mount inside #cs-chart-wrapper (above #cs-chart-canvas-box) so MultiChart hides it automatically
        const wrap = document.getElementById('cs-chart-wrapper');
        const canvasBox = document.getElementById('cs-chart-canvas-box');
        const parentEl = wrap || (canvasBox && canvasBox.parentElement);
        if (!parentEl) return;
        const candles = getActiveCausalCandles();
        if (!candles.length) {
            if (existing) existing.remove();
            return;
        }
        let bar = existing;
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'tv2-mtf-matrix-bar';
            bar.className = 'tv2-mtf-matrix-bar';
            if (canvasBox && canvasBox.parentElement === parentEl) parentEl.insertBefore(bar, canvasBox);
            else parentEl.insertBefore(bar, parentEl.firstChild);
        }
        const stCur = getScannerState();
        const isDailyTf = !stCur || !stCur.activeTimeframe || stCur.activeTimeframe === '1D' || stCur.activeTimeframe === 'dayCandle';
        const r1 = computeTfSignalRow(candles, '현재 주기');
        const r2Bars = isDailyTf ? resampleCausalCalendar(candles, 'week') : resampleCausalBars(candles, 5);
        const r3Bars = isDailyTf ? resampleCausalCalendar(candles, 'month') : resampleCausalBars(candles, 20);
        const r2 = computeTfSignalRow(r2Bars.length >= 22 ? r2Bars : resampleCausalBars(candles, 5), isDailyTf ? '주봉(1W)' : '상위 5x');
        const r3 = computeTfSignalRow(r3Bars.length >= 22 ? r3Bars : resampleCausalBars(candles, 20), isDailyTf ? '월봉(1M)' : '상위 20x');
        const readyRows = [r1, r2, r3].filter(r => r.ready);
        const avgScore = readyRows.length ? Math.round(readyRows.reduce((s, r) => s + r.score, 0) / readyRows.length) : 50;
        const alignCls = avgScore >= 65 ? 'is-bull' : (avgScore <= 35 ? 'is-bear' : 'is-mid');
        bar.innerHTML = `
            <strong class="tv2-mtf-title">🧭 인과적 MTF 합류</strong>
            <span class="tv2-mtf-score ${alignCls}">정렬 ${avgScore}점</span>
            ${[
                { r: r1, key: null },
                { r: r2, key: 'htf1' },
                { r: r3, key: 'htf2' }
            ].map(({ r, key }) => {
                const cls = r.score >= 65 ? 'is-bull' : (r.score <= 35 ? 'is-bear' : 'is-mid');
                const isAct = key && state.mtfRibbonMode === key;
                const clickAttr = key ? ` data-mtf-ribbon="${key}" style="cursor:pointer;${isAct ? 'outline:1.5px solid #38bdf8;' : ''}" title="클릭 시 메인 차트에 ${r.label} 인과적 EMA20/50 밴드 오버레이 토글"` : '';
                return `<span class="tv2-mtf-pill"${clickAttr}><b>${r.label}${isAct ? ' 📈' : ''}</b>: <span class="tv2-mtf-trend ${cls}">${r.trend}</span>${r.ready ? ` · RSI ${r.rsi.toFixed(0)} · MACD ${r.macdDir} · ER ${(r.er * 100).toFixed(0)}%` : ' (표본 부족)'}</span>`;
            }).join('')}
            <button type="button" id="tv2-mtf-close" class="tv2-mtf-close" aria-label="MTF 매트릭스 닫기">✕</button>
        `;
        bar.querySelectorAll('[data-mtf-ribbon]').forEach(el => {
            el.addEventListener('click', () => {
                const k = el.getAttribute('data-mtf-ribbon');
                state.mtfRibbonMode = state.mtfRibbonMode === k ? null : k;
                renderMtfConfluenceMatrix();
                renderVolumeProfiles();
                showToast(state.mtfRibbonMode ? '📈 상위 주기 인과적 EMA20/50 밴드 오버레이 ON' : '📈 상위 주기 EMA 밴드 오버레이 OFF');
            });
        });
        const closeBtn = bar.querySelector('#tv2-mtf-close');
        if (closeBtn) closeBtn.addEventListener('click', () => { state.mtfMatrixOpen = false; state.mtfRibbonMode = null; renderMtfConfluenceMatrix(); renderVolumeProfiles(); });
    }

    function toggleMtfConfluenceMatrix() {
        state.mtfMatrixOpen = !state.mtfMatrixOpen;
        renderMtfConfluenceMatrix();
        showToast(state.mtfMatrixOpen ? '🧭 인과적 MTF 합류 매트릭스 활성화 (0-API · 리플레이 안전)' : '🧭 MTF 합류 매트릭스 숨김');
    }

    // [v204 Track A-3 / v207 P2-4] High-DPI Multi-Layer Chart Snapshot Studio (2x PNG, hidden guard, mobile maxWidth, toBlob)
    function captureMultiLayerChartPng() {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) { showToast('차트 캔버스를 찾을 수 없습니다.'); return false; }
        const rect = host.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) {
            showToast('단일 차트 화면에서만 스냅샷을 저장할 수 있습니다. (멀티차트 종료 후 시도)');
            return false;
        }
        const w = Math.max(320, Math.round(rect.width));
        const h = Math.max(240, Math.round(rect.height));
        const scale = 2;
        const footerH = 34;
        const out = document.createElement('canvas');
        out.width = w * scale;
        out.height = (h + footerH) * scale;
        const ctx = out.getContext('2d');
        if (!ctx) return false;
        const isLight = document.body.classList.contains('light-theme');
        ctx.fillStyle = isLight ? '#ffffff' : (document.body.classList.contains('oled-black-theme') ? '#000000' : '#0f172a');
        ctx.fillRect(0, 0, out.width, out.height);

        const canvases = Array.from(host.querySelectorAll('canvas'));
        canvases.forEach((cv) => {
            try {
                if (!cv.width || !cv.height) return;
                const cs = getComputedStyle(cv);
                if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
                const cr = cv.getBoundingClientRect();
                const dx = Math.round((cr.left - rect.left) * scale);
                const dy = Math.round((cr.top - rect.top) * scale);
                const dw = Math.round(cr.width * scale);
                const dh = Math.round(cr.height * scale);
                if (dw > 0 && dh > 0) ctx.drawImage(cv, dx, dy, dw, dh);
            } catch (err) {}
        });

        // Bottom metadata & watermark bar (Blind Mode safe + mobile maxWidth fit)
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        const isBlind = document.body.classList.contains('tv2-replay-blind');
        const label = isBlind
            ? 'DAJAVATA · 🙈 블라인드 리플레이 훈련 스냅샷 (Zero-Lookahead)'
            : `DAJAVATA · ${meta ? `${meta.name} (${meta.code})` : 'AI Chart Scanner'} · ${new Date().toISOString().slice(0, 10)} · dajavata.com`;
        ctx.fillStyle = isLight ? '#f1f5f9' : '#111827';
        ctx.fillRect(0, h * scale, out.width, footerH * scale);
        ctx.fillStyle = isLight ? '#0f172a' : '#e2e8f0';
        ctx.font = `700 ${13 * scale}px Pretendard, sans-serif`;
        ctx.fillText(label, 14 * scale, (h + 22) * scale, out.width - 28 * scale);

        const fname = isBlind ? 'dajavata_blind_snapshot.png' : `dajavata_${(meta && meta.code) || 'chart'}_2x.png`;
        const triggerDownload = (href, revokeLater) => {
            const a = document.createElement('a');
            a.href = href;
            a.download = fname;
            document.body.appendChild(a);
            a.click();
            a.remove();
            if (revokeLater) setTimeout(() => { try { URL.revokeObjectURL(href); } catch (e) {} }, 4000);
            showToast(`📸 고해상도 멀티레이어 PNG 저장 완료 (${fname})`);
        };
        try {
            if (typeof out.toBlob === 'function') {
                out.toBlob((blob) => {
                    if (blob) triggerDownload(URL.createObjectURL(blob), true);
                    else triggerDownload(out.toDataURL('image/png'), false);
                }, 'image/png');
            } else {
                triggerDownload(out.toDataURL('image/png'), false);
            }
            return true;
        } catch (err) {
            showToast('PNG 내보내기 중 오류가 발생했습니다.');
            return false;
        }
    }

    // [v232 UP-3] Unified Object Tree & Undo Bridge for Wave2 Pro Drawings (FRVP/AVP/OLS/BarPattern/Pitchfork)
    const _proUndoStack = [];
    function pushProUndoSnapshot(kind, code) {
        try {
            const store = kind === 'vp' ? loadAllVpStore() : loadAllProDrawStore();
            _proUndoStack.push({ kind, code, snap: JSON.parse(JSON.stringify(store)) });
            if (_proUndoStack.length > 20) _proUndoStack.shift();
        } catch (e) {}
    }
    function getProDrawingsSummary() {
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        if (!meta || !meta.code) return [];
        const out = [];
        const vps = getProfilesForCode(meta.code);
        vps.forEach((p, idx) => {
            out.push({
                kind: 'vp',
                id: String(p.id || idx),
                label: p.mode === 'avp' ? '⚓ 앵커드 매물대 (AVP)' : '📊 구간 매물대 (FRVP)',
                hidden: !!p.hidden
            });
        });
        const drs = getProDrawingsForCode(meta.code);
        const nameMap = {
            bar_pattern: '👻 바 패턴 고스트',
            reg_channel: '📐 OLS 선형회귀 채널',
            pitchfork: '🔱 앤드류스 피치포크'
        };
        drs.forEach((d, idx) => {
            out.push({
                kind: 'pro',
                id: String(d.id || idx),
                label: nameMap[d.kind] || `📐 ${d.kind || 'Pro 작도'}`,
                hidden: !!d.hidden
            });
        });
        return out;
    }
    function toggleProDrawingHidden(kind, id) {
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        if (!meta || !meta.code) return false;
        pushProUndoSnapshot(kind, meta.code);
        if (kind === 'vp') {
            const store = loadAllVpStore();
            const list = Array.isArray(store[meta.code]) ? store[meta.code] : [];
            const item = list.find(x => String(x.id) === String(id));
            if (!item) return false;
            item.hidden = !item.hidden;
            saveAllVpStore(store);
        } else {
            const store = loadAllProDrawStore();
            const list = Array.isArray(store[meta.code]) ? store[meta.code] : [];
            const item = list.find(x => String(x.id) === String(id));
            if (!item) return false;
            item.hidden = !item.hidden;
            saveAllProDrawStore(store);
        }
        renderVolumeProfiles();
        return true;
    }
    function deleteProDrawingById(kind, id) {
        const st = getScannerState();
        const meta = getActiveStockMeta(st);
        if (!meta || !meta.code) return false;
        pushProUndoSnapshot(kind, meta.code);
        if (kind === 'vp') removeVolumeProfile(meta.code, id);
        else removeProDrawing(meta.code, id);
        return true;
    }
    function undoLastProDrawing() {
        const last = _proUndoStack.pop();
        if (!last) return false;
        if (last.kind === 'vp') saveAllVpStore(last.snap, false);
        else saveAllProDrawStore(last.snap, false);
        renderVolumeProfiles();
        showToast('↩ 직전 Pro 작도 변경을 되돌렸습니다.');
        return true;
    }

    window.DajavataTvWave2 = {
        __loaded: true,
        getProDrawingsSummary,
        toggleProDrawingHidden,
        deleteProDrawingById,
        undoLastProDrawing,
        canUndoProDrawing: () => _proUndoStack.length > 0,
        computeVolumeProfileRange,
        addVolumeProfile,
        clearVolumeProfilesForCode,
        renderVolumeProfiles,
        jumpChartToDate,
        openGoToDateModal,
        closeGoToDateModal,
        setFrvpPickMode,
        enhanceBarReplayControls,
        detectCandlestickPatterns14,
        renderCandlestickPatterns,
        computeMultiCompareStats,
        openMultiCmpModal,
        openMultiCompare: openMultiCmpModal,
        closeMultiCmpModal,
        computeStrategyBacktest,
        openStrategyModal,
        closeStrategyModal,
        computeBarsPatternGhost,
        computeRegressionChannel,
        computePitchforkGeometry,
        addProDrawing,
        removeProDrawing,
        clearProDrawingsForCode,
        setProDrawMode,
        addQuickProDrawing,
        getProDrawingsForCode,
        toggleMtfConfluenceMatrix,
        captureMultiLayerChartPng,
        getState: () => ({ ...state }),
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
