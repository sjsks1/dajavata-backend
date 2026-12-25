/* ============================================================================
 * DAJAVATA 4/6-Split Multi-Chart Watchboard (v141 Track 2 — Standalone Module)
 * - 100% isolated from chart_scanner.js (preserves 2-Pane Split MTF untouched)
 * - 2x2 (4-split) & 3x2 (6-split) LightweightCharts real-candle grid
 * - 20/60 MA + Wilder RSI(14) + Trend Pill + Per-Tile Swap + 1-Click Scanner Jump
 * - Bounded 4-way concurrent fetch + 3-min memory cache + zero synthetic fallback
 * ============================================================================ */
(function () {
    'use strict';

    const STORAGE_KEY = 'dajavata_multichart_v1';
    const CACHE_TTL_MS = 180000;
    const API_BASE = window.DAJAVATA_API_BASE || (
        (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
            ? 'http://127.0.0.1:8001'
            : 'https://dajavata-backend.onrender.com'
    );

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
        timeframe: 'dayCandle', // dayCandle | weekCandle | minute60 | minute15
        source: 'watchlist', // watchlist | themes | kr6 | us6 | custom
        tickers: [],
        instances: [], // { chart, ro, abort }
        renderSeq: 0
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
            if (parsed && ['dayCandle', 'weekCandle', 'minute60', 'minute15'].includes(parsed.timeframe)) state.timeframe = parsed.timeframe;
            if (parsed && Array.isArray(parsed.tickers) && parsed.tickers.length >= 4) {
                state.tickers = parsed.tickers.slice(0, 6).filter(x => x && x.code);
                state.source = parsed.source || 'custom';
            }
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                layout: state.layout,
                timeframe: state.timeframe,
                source: state.source,
                tickers: state.tickers.slice(0, 6)
            }));
        } catch (e) {}
    }

    function getWatchlistTickers() {
        const list = [];
        const seen = new Set();
        const push = (code, name) => {
            const c = String(code || '').trim().toUpperCase();
            if (!c || seen.has(c)) return;
            seen.add(c);
            list.push({ code: c, name: String(name || c) });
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
                    list.push({ code: c, name: top.name || c });
                    if (list.length >= 6) break;
                }
            }
        }
        PRESET_KR_TOP6.forEach(x => { if (list.length < 6 && !seen.has(x.code)) { seen.add(x.code); list.push(x); } });
        return list.slice(0, 6);
    }

    function resolveTickersForSource(src) {
        if (src === 'watchlist') return getWatchlistTickers();
        if (src === 'themes') return getThemeLeaderTickers();
        if (src === 'us6') return PRESET_US_TOP6.map(x => ({ ...x }));
        if (src === 'kr6') return PRESET_KR_TOP6.map(x => ({ ...x }));
        if (state.tickers.length >= 4) return state.tickers.slice(0, 6);
        return getWatchlistTickers();
    }

    function disposeInstances() {
        state.instances.forEach(inst => {
            if (!inst) return;
            try { if (inst.abort) inst.abort.abort(); } catch (e) {}
            try { if (inst.ro) inst.ro.disconnect(); } catch (e) {}
            try { if (inst.chart) inst.chart.remove(); } catch (e) {}
        });
        state.instances = [];
    }

    function parseChartApiCandles(raw, tf) {
        const arr = (raw && (raw.priceInfos || raw.candles || raw.data)) || (Array.isArray(raw) ? raw : []);
        const isIntra = tf.startsWith('minute');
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
        return out.slice(-140);
    }

    async function fetchTileCandles(code, tf, signal) {
        const key = `${String(code).toUpperCase()}_${tf}`;
        const hit = candleCache.get(key);
        if (hit && (Date.now() - hit.ts) < CACHE_TTL_MS && hit.candles.length >= 5) {
            return hit.candles;
        }
        const url = `${API_BASE}/api/chart/${encodeURIComponent(code)}?periodType=${encodeURIComponent(tf)}`;
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 14000);
        if (signal) signal.addEventListener('abort', () => ctrl.abort(), { once: true });
        try {
            const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const candles = parseChartApiCandles(json, tf);
            if (candles.length < 3) throw new Error('Empty candles');
            candleCache.set(key, { ts: Date.now(), candles });
            return candles;
        } finally {
            clearTimeout(tm);
        }
    }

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

    function calcWilderRsi14(candles) {
        if (!candles || candles.length < 16) return null;
        let avgGain = 0, avgLoss = 0;
        for (let i = 1; i <= 14; i++) {
            const diff = candles[i].close - candles[i - 1].close;
            if (diff > 0) avgGain += diff; else avgLoss -= diff;
        }
        avgGain /= 14; avgLoss /= 14;
        for (let i = 15; i < candles.length; i++) {
            const diff = candles[i].close - candles[i - 1].close;
            const g = diff > 0 ? diff : 0;
            const l = diff < 0 ? -diff : 0;
            avgGain = (avgGain * 13 + g) / 14;
            avgLoss = (avgLoss * 13 + l) / 14;
        }
        if (avgLoss === 0) return 100;
        const rs = avgGain / avgLoss;
        return 100 - (100 / (1 + rs));
    }

    function formatPx(px, isUs) {
        if (!(px > 0)) return '-';
        if (isUs) return `$${px >= 100 ? px.toFixed(2) : px.toFixed(2)}`;
        return `${new Intl.NumberFormat('ko-KR').format(Math.round(px))}원`;
    }

    function getThemeChartOpts() {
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
            timeScale: { borderColor: isLight ? '#cbd5e1' : 'rgba(148,163,184,0.18)', timeVisible: state.timeframe.startsWith('minute') },
            crosshair: { mode: 0 },
            handleScroll: { mouseWheel: true, pressedMouseMove: true },
            handleScale: { mouseWheel: true, pinch: true }
        };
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

    function openSwapPopover(tileEl, slotIdx) {
        const prev = document.querySelector('.cs-mc-swap-pop');
        if (prev) prev.remove();
        const pop = document.createElement('div');
        pop.className = 'cs-mc-swap-pop';
        pop.innerHTML = `
            <input type="text" class="cs-mc-swap-inp" placeholder="종목명 또는 티커 (예: 삼성전자, NVDA)..." autocomplete="off">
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
                <button type="button" class="cs-mc-swap-item" data-code="${esc(x.code)}" data-name="${esc(x.name)}">
                    <span>${esc(x.name)}</span>
                    <span style="color:#64748b; font-family:monospace;">${esc(x.code)}</span>
                </button>
            `).join('') || '<div style="padding:8px; font-size:11.5px; color:#94a3b8;">일치하는 종목이 없습니다</div>';
        };
        renderMatches('');
        inp.focus();
        inp.addEventListener('input', () => renderMatches(inp.value));
        listEl.addEventListener('click', (e) => {
            const btn = e.target.closest('.cs-mc-swap-item');
            if (!btn) return;
            state.tickers[slotIdx] = { code: btn.getAttribute('data-code'), name: btn.getAttribute('data-name') };
            state.source = 'custom';
            savePrefs();
            pop.remove();
            renderGrid();
        });
        const onDocClick = (e) => {
            if (!pop.contains(e.target) && !e.target.closest('[data-mc-swap]')) {
                pop.remove();
                document.removeEventListener('click', onDocClick, true);
            }
        };
        setTimeout(() => document.addEventListener('click', onDocClick, true), 10);
    }

    async function mountTileChart(tileEl, item, slotIdx, mySeq) {
        const box = tileEl.querySelector('.cs-mc-chart-box');
        const statusEl = tileEl.querySelector('.cs-mc-status');
        const priceEl = tileEl.querySelector('.cs-mc-tile-price');
        const chgEl = tileEl.querySelector('.cs-mc-tile-chg');
        const metaEl = tileEl.querySelector('.cs-mc-tile-meta');
        if (!box || !window.LightweightCharts) return;

        const abort = new AbortController();
        const rec = { chart: null, ro: null, abort };
        state.instances.push(rec);

        try {
            const candles = await fetchTileCandles(item.code, state.timeframe, abort.signal);
            if (mySeq !== state.renderSeq || !state.open || !box.isConnected) return;
            if (statusEl) statusEl.style.display = 'none';

            const isUs = isUsTicker(item.code);
            const last = candles[candles.length - 1];
            const prev = candles.length >= 2 ? candles[candles.length - 2] : last;
            const chgPct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
            const rsi = calcWilderRsi14(candles);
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
                width: Math.max(240, box.clientWidth || 360),
                height: 225,
                ...getThemeChartOpts()
            });
            rec.chart = chart;

            const cSeries = chart.addCandlestickSeries({
                upColor: '#ef4444', downColor: '#3b82f6',
                borderUpColor: '#ef4444', borderDownColor: '#3b82f6',
                wickUpColor: '#ef4444', wickDownColor: '#3b82f6'
            });
            cSeries.setData(candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
            if (ma20.length >= 2) {
                const s20 = chart.addLineSeries({ color: '#f59e0b', lineWidth: 1.4, priceLineVisible: false, lastValueVisible: false });
                s20.setData(ma20);
            }
            if (ma60.length >= 2) {
                const s60 = chart.addLineSeries({ color: '#a855f7', lineWidth: 1.4, priceLineVisible: false, lastValueVisible: false });
                s60.setData(ma60);
            }
            chart.timeScale().fitContent();

            if (typeof ResizeObserver !== 'undefined') {
                const ro = new ResizeObserver(() => {
                    if (rec.chart && box.clientWidth > 80) {
                        try { rec.chart.applyOptions({ width: box.clientWidth, height: 225 }); } catch (e) {}
                    }
                });
                ro.observe(box);
                rec.ro = ro;
            }
        } catch (err) {
            if (mySeq !== state.renderSeq || !statusEl) return;
            statusEl.innerHTML = `
                <span>실시간 차트 로드 지연 (${esc(item.code)})</span>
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
        const activeTickers = state.tickers.slice(0, state.layout);

        const tfLabels = [
            { k: 'dayCandle', l: '일봉' },
            { k: 'weekCandle', l: '주봉' },
            { k: 'minute60', l: '60분' },
            { k: 'minute15', l: '15분' }
        ];
        const srcLabels = [
            { k: 'watchlist', l: '⭐ 내 관심종목' },
            { k: 'themes', l: '🔥 주도테마' },
            { k: 'kr6', l: '🇰🇷 국장 TOP6' },
            { k: 'us6', l: '🇺🇸 빅테크 TOP6' }
        ];

        ov.innerHTML = `
            <div class="cs-mc-topbar">
                <div class="cs-mc-title-group">
                    <span class="cs-mc-title">📺 멀티차트 워치보드</span>
                    <span class="cs-mc-badge">${state.layout}분할 LIVE</span>
                    <div class="cs-mc-seg" role="group" aria-label="분할 레이아웃">
                        <button type="button" class="cs-mc-btn${state.layout === 4 ? ' active' : ''}" data-mc-layout="4">2×2 (4분할)</button>
                        <button type="button" class="cs-mc-btn${state.layout === 6 ? ' active' : ''}" data-mc-layout="6">3×2 (6분할)</button>
                    </div>
                </div>
                <div class="cs-mc-controls">
                    <div class="cs-mc-seg" role="group" aria-label="종목 소스">
                        ${srcLabels.map(s => `<button type="button" class="cs-mc-btn${state.source === s.k ? ' active' : ''}" data-mc-src="${s.k}">${s.l}</button>`).join('')}
                    </div>
                    <div class="cs-mc-seg" role="group" aria-label="일괄 타임프레임">
                        ${tfLabels.map(t => `<button type="button" class="cs-mc-btn${state.timeframe === t.k ? ' active' : ''}" data-mc-tf="${t.k}">${t.l}</button>`).join('')}
                    </div>
                    <button type="button" class="cs-mc-close-btn" id="cs-mc-btn-close">✕ 단일 차트 복귀</button>
                </div>
            </div>
            <div class="cs-mc-grid layout-${state.layout}" id="cs-mc-grid">
                ${activeTickers.map((it, idx) => `
                    <article class="cs-mc-tile" data-mc-slot="${idx}">
                        <div class="cs-mc-tile-head">
                            <div class="cs-mc-tile-id">
                                <span class="cs-mc-tile-name" title="${esc(it.name)}">${esc(it.name)}</span>
                                <span class="cs-mc-tile-code">${esc(it.code)}</span>
                                <span class="cs-mc-tile-price">-</span>
                                <span class="cs-mc-tile-chg flat">-</span>
                            </div>
                            <div class="cs-mc-tile-actions">
                                <button type="button" class="cs-mc-mini-btn" data-mc-swap="${idx}" title="이 타일의 종목 변경">⇄ 교체</button>
                                <button type="button" class="cs-mc-mini-btn" data-mc-expand="${idx}" title="단일 AI 차트 스캐너에서 33대 지표로 확대 분석">🔍 확대 ↗</button>
                            </div>
                        </div>
                        <div class="cs-mc-tile-meta"><span>MA20 · RSI(14) 계산 중...</span><span class="cs-mc-pill neutral">로딩</span></div>
                        <div class="cs-mc-chart-box">
                            <div class="cs-mc-status"><span>실시간 캔들 불러오는 중...</span></div>
                        </div>
                    </article>
                `).join('')}
            </div>
        `;

        ov.querySelectorAll('[data-mc-layout]').forEach(b => b.addEventListener('click', () => {
            state.layout = Number(b.getAttribute('data-mc-layout')) === 6 ? 6 : 4;
            savePrefs();
            renderGrid();
        }));
        ov.querySelectorAll('[data-mc-src]').forEach(b => b.addEventListener('click', () => {
            state.source = b.getAttribute('data-mc-src') || 'watchlist';
            state.tickers = resolveTickersForSource(state.source);
            savePrefs();
            renderGrid();
        }));
        ov.querySelectorAll('[data-mc-tf]').forEach(b => b.addEventListener('click', () => {
            state.timeframe = b.getAttribute('data-mc-tf') || 'dayCandle';
            savePrefs();
            renderGrid();
        }));
        const closeBtn = ov.querySelector('#cs-mc-btn-close');
        if (closeBtn) closeBtn.addEventListener('click', close);

        const tiles = Array.from(ov.querySelectorAll('.cs-mc-tile'));
        tiles.forEach((tileEl, idx) => {
            const swBtn = tileEl.querySelector('[data-mc-swap]');
            if (swBtn) swBtn.addEventListener('click', () => openSwapPopover(tileEl, idx));
            const exBtn = tileEl.querySelector('[data-mc-expand]');
            if (exBtn) exBtn.addEventListener('click', () => {
                const it = activeTickers[idx];
                close();
                if (it && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                    window.ChartScanner.selectStock(it.code, it.name);
                }
            });
        });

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
        const btn = document.getElementById('cs-btn-multichart');
        if (btn) btn.classList.add('active');
        renderGrid();
    }

    function close() {
        if (!state.open) return;
        state.open = false;
        state.renderSeq++;
        disposeInstances();
        const ov = document.getElementById('cs-multichart-overlay');
        if (ov) {
            ov.classList.remove('is-open');
            ov.innerHTML = '';
        }
        const mainWrap = document.getElementById('cs-chart-wrapper');
        if (mainWrap) mainWrap.style.display = '';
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
        const opts = getThemeChartOpts();
        state.instances.forEach(inst => {
            if (inst && inst.chart) {
                try { inst.chart.applyOptions(opts); } catch (e) {}
            }
        });
    }

    if (typeof MutationObserver !== 'undefined' && document.body) {
        new MutationObserver(() => { if (state.open) refreshTheme(); })
            .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    window.ChartMultiChart = {
        VERSION: '1.0.0',
        open,
        close,
        hide: close,
        toggle,
        isOpen: () => state.open,
        refreshTheme
    };
})();
