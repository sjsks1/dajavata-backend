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

    const state = {
        vpPickingMode: null, // null | 'frvp'
        vpPickStart: null,   // { time, idx }
        vpBoundChart: null,
        vpTimer: 0,
        gotoOpen: false,
        blindReplay: false,
        flashTime: null,
        flashUntil: 0,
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
            return window.dajavataFormatAssetPrice(n, code);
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
        try {
            const obj = JSON.parse(localStorage.getItem(VP_STORAGE_KEY) || '{}');
            return obj && typeof obj === 'object' ? obj : {};
        } catch (e) { return {}; }
    }

    function saveAllVpStore(obj) {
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
        if (!profiles.length) return 0;

        let rendered = 0;
        const upRgb = isGlobal ? '16, 185, 129' : '239, 68, 68';
        const dnRgb = isGlobal ? '239, 68, 68' : '59, 130, 246';

        profiles.forEach(pr => {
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

            // POC line (bright amber/gold)
            const yPoc = ser.priceToCoordinate(vp.pocPrice);
            if (yPoc != null && Number.isFinite(yPoc)) {
                ctx.strokeStyle = isLight ? '#d97706' : '#fbbf24';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(leftX, Math.round(yPoc) + 0.5);
                ctx.lineTo(rightX, Math.round(yPoc) + 0.5);
                ctx.stroke();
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
            chip.innerHTML = `<span>${pr.mode === 'avp' ? '⚓ AVP' : '📊 FRVP'} (${vp.barCount}봉) · POC <b>${esc(fmtPx(vp.pocPrice, meta.code))}</b></span><button type="button" class="tv2-vp-x" aria-label="매물대 삭제">✕</button>`;
            chip.querySelector('.tv2-vp-x').addEventListener('click', (ev) => {
                ev.stopPropagation();
                removeVolumeProfile(meta.code, pr.id);
                showToast('구간 매물대 삭제 완료');
            });
            chipWrap.appendChild(chip);
            rendered += 1;
        });

        return rendered;
    }

    function scheduleVpRender() {
        if (state.vpTimer) clearTimeout(state.vpTimer);
        state.vpTimer = setTimeout(renderVolumeProfiles, 45);
    }

    function setFrvpPickMode(active) {
        state.vpPickingMode = active ? 'frvp' : null;
        state.vpPickStart = null;
        const btn = document.getElementById('tv2-btn-frvp');
        if (btn) btn.classList.toggle('active', !!state.vpPickingMode);
        const host = document.getElementById('cs-chart-canvas-box');
        if (host) host.classList.toggle('tv2-picking-vp', !!state.vpPickingMode);
        if (active) {
            showToast('📊 고정 구간 매물대: 시작 캔들 클릭 → 종료 캔들 클릭 (Esc 취소)');
        }
        renderVolumeProfiles();
    }

    function handleFrvpCanvasClick(e) {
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
            showToast(`📊 시작봉 선택 (${candleTimeToYmd(bar.time)}) — 종료 캔들을 클릭하세요`);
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

        menu.innerHTML = `
            <div class="tv2-ctx-hdr">
                <strong>${esc(meta.name)}</strong>
                <span>${esc(barYmd)} · ${esc(pxStr)}</span>
            </div>
            ${px > 0 ? `<button type="button" class="tv2-ctx-item" data-tv2-act="alert">🔔 이 가격에 알림 추가 <b>${esc(pxStr)}</b></button>` : ''}
            ${px > 0 ? `<button type="button" class="tv2-ctx-item" data-tv2-act="hline">➖ 이 가격에 수평선 작도</button>` : ''}
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-ctx-item" data-tv2-act="avp">⚓ 이 봉(${esc(barYmd)})부터 앵커드 매물대 (AVP)</button>
            <button type="button" class="tv2-ctx-item" data-tv2-act="frvp">📊 고정 구간 매물대 (FRVP 2점 지정)</button>
            ${hasVps ? '<button type="button" class="tv2-ctx-item is-danger" data-tv2-act="clear-vp">🗑️ 구간·앵커드 매물대 모두 삭제</button>' : ''}
            <div class="tv2-ctx-sep"></div>
            <button type="button" class="tv2-ctx-item" data-tv2-act="replay">⏪ 이 시점(${esc(barYmd)})부터 바 리플레이</button>
            <button type="button" class="tv2-ctx-item" data-tv2-act="goto">📅 지정 날짜 이동 (Alt+G)</button>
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
                    if (Array.isArray(st.userDrawings)) {
                        st.userDrawings.push({ type: 'horizontal', y: ry, price: px, color: '#38bdf8' });
                        if (window.ChartScanner && window.ChartScanner._workspaceApi && typeof window.ChartScanner._workspaceApi.persistAndRedrawDrawings === 'function') {
                            window.ChartScanner._workspaceApi.persistAndRedrawDrawings();
                        }
                        showToast(`➖ 수평선 작도: ${pxStr}`);
                    }
                } else if (act === 'avp') {
                    addVolumeProfile(meta.code, { mode: 'avp', startTime: bar.time, endTime: null });
                    showToast(`⚓ 앵커드 매물대(AVP) 작도 (${barYmd} → 현재)`);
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
                    const txt = `${meta.name} (${meta.code}) ${barYmd} | 시 ${fmtPx(bar.open, meta.code)} · 고 ${fmtPx(bar.high, meta.code)} · 저 ${fmtPx(bar.low, meta.code)} · 종 ${fmtPx(bar.close, meta.code)}`;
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
        const minYmd = candleTimeToYmd(candles[0].time);
        const maxYmd = candleTimeToYmd(candles[candles.length - 1].time);

        let ov = document.getElementById('tv2-goto-modal');
        if (ov) ov.remove();
        ov = document.createElement('div');
        ov.id = 'tv2-goto-modal';
        ov.className = 'tvp-modal-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.setAttribute('aria-label', '지정 날짜로 차트 이동');

        const shiftMonths = (monthsAgo) => {
            const dt = new Date(maxYmd + 'T00:00:00Z');
            if (Number.isNaN(dt.getTime())) return minYmd;
            dt.setUTCMonth(dt.getUTCMonth() - monthsAgo);
            const iso = dt.toISOString().slice(0, 10);
            return iso < minYmd ? minYmd : iso;
        };

        // Find highest/lowest candle dates in causal window
        let hiIdx = 0, loIdx = 0;
        for (let i = 1; i < candles.length; i++) {
            if (Number(candles[i].high) > Number(candles[hiIdx].high)) hiIdx = i;
            if (Number(candles[i].low) < Number(candles[loIdx].low)) loIdx = i;
        }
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

    function applyBlindReplayClass() {
        const st = getScannerState();
        const active = !!(st && st.replayMode && state.blindReplay);
        document.body.classList.toggle('tv2-replay-blind', active);
        if (!st || !st.replayMode) state.blindReplay = false;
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
            blindBtn.addEventListener('click', () => {
                state.blindReplay = !state.blindReplay;
                applyBlindReplayClass();
                blindBtn.classList.toggle('primary', state.blindReplay);
                blindBtn.textContent = state.blindReplay ? '👁️ 블라인드 해제' : '🙈 블라인드';
                showToast(state.blindReplay ? '🙈 블라인드 훈련 ON (종목명·날짜 숨김)' : '👁️ 블라인드 훈련 OFF');
            });

            if (pickBtn && pickBtn.parentNode === deck) {
                pickBtn.insertAdjacentElement('afterend', blindBtn);
                pickBtn.insertAdjacentElement('afterend', randBtn);
            } else {
                deck.appendChild(randBtn);
                deck.appendChild(blindBtn);
            }
        }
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
        }

        const st = getScannerState();
        if (st && st.chartInstance && state.vpBoundChart !== st.chartInstance) {
            state.vpBoundChart = st.chartInstance;
            try {
                st.chartInstance.timeScale().subscribeVisibleLogicalRangeChange(() => {
                    scheduleVpRender();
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

            inlineCtrl.appendChild(frvpBtn);
            inlineCtrl.appendChild(gotoBtn);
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
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                hideContextMenu();
                if (state.gotoOpen) closeGoToDateModal();
                if (state.vpPickingMode) setFrvpPickMode(false);
                return;
            }
            if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'g' || e.key === 'G')) {
                if (!isScannerVisible()) return;
                const tag = document.activeElement && document.activeElement.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
                e.preventDefault();
                openGoToDateModal();
            }
        });

        window.addEventListener('dajavata:chart-rendered', () => {
            mountControls();
            scheduleVpRender();
        });
        window.addEventListener('dajavata:replay-step', () => {
            enhanceBarReplayControls();
            scheduleVpRender();
        });
        window.addEventListener('dajavata:theme-changed', scheduleVpRender);
        window.addEventListener('dajavata:candle-colors-changed', scheduleVpRender);
        window.addEventListener('resize', () => {
            hideContextMenu();
            scheduleVpRender();
        });
        window.addEventListener('dajavata:scanner-hidden', () => {
            hideContextMenu();
            closeGoToDateModal();
            setFrvpPickMode(false);
            state.blindReplay = false;
            applyBlindReplayClass();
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

    window.DajavataTvWave2 = {
        __loaded: true,
        computeVolumeProfileRange,
        addVolumeProfile,
        clearVolumeProfilesForCode,
        renderVolumeProfiles,
        jumpChartToDate,
        openGoToDateModal,
        closeGoToDateModal,
        setFrvpPickMode,
        enhanceBarReplayControls,
        getState: () => ({ ...state }),
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
