/* ==========================================================================
   DAJAVATA v174 Real-Time Crypto Arbitrage Desk (crypto_desk_v170.js)
   - CS-11: Live Upbit USDT-Based Kimchi Premium + 3-Exchange Funding Arb
            + KRW Market Caution/Surge Radar + Sub-Second Upbit WebSocket Strip
   - [v174] Non-destructive tbody filtering (IME-safe), sub-1 KRW / micro-USDT
            precision, 1-click Scanner handoff, sortable columns, WS auto-reconnect
            + visibility pause, zero hidden-view leaks, cold-load bootstrap
   ========================================================================== */
(function () {
    'use strict';

    const WS_MARKETS = ['KRW-BTC', 'KRW-ETH', 'KRW-XRP', 'KRW-SOL', 'KRW-DOGE', 'KRW-USDT'];
    const KIMP_ALERTS_KEY = 'dajavata_kimp_alerts_v1';
    const FUND_FEE_LS_KEY = 'dajavata_crypto_fund_fee_v1';
    const EQUITY_PERP_DENY_RE = /(STOCK|XSTOCK|ETF)$/;
    const EQUITY_PERP_DENY_SET = new Set(['SOXS', 'SOXL', 'SQQQ', 'TQQQ', 'NVDA', 'TSLA', 'AAPL', 'MSFT', 'AMZN', 'META', 'GOOGL', 'GOOG', 'COIN', 'MSTR', 'PLTR', 'AMD', 'SPY', 'QQQ', 'UVXY', 'NVDL', 'TSLL']);

    function loadSavedFundFee() {
        try {
            const raw = localStorage.getItem(FUND_FEE_LS_KEY);
            if (raw != null && raw !== '') {
                const v = Number(raw);
                if (Number.isFinite(v) && v >= 0 && v <= 5) return v;
            }
        } catch (e) {}
        return 0.20;
    }

    function loadKimpAlerts() {
        try {
            const arr = JSON.parse(localStorage.getItem(KIMP_ALERTS_KEY) || '[]');
            return Array.isArray(arr) ? arr.filter(x => x && x.sym && Number.isFinite(Number(x.targetPct))).slice(0, 8) : [];
        } catch (e) { return []; }
    }
    function saveKimpAlerts(list) {
        try {
            const clipped = (list || []).slice(0, 8);
            const payload = JSON.stringify(clipped);
            localStorage.setItem(KIMP_ALERTS_KEY, payload);
            const ok = localStorage.getItem(KIMP_ALERTS_KEY) === payload;
            if (ok) {
                // [v241 V22] Keep Right Utility Dock Alerts tab & Home Portfolio Pulse synced immediately
                window.dispatchEvent(new CustomEvent('dajavata:alerts-changed', {
                    detail: { source: 'crypto-desk', count: clipped.length }
                }));
            }
            return ok;
        } catch (e) {
            return false;
        }
    }
    const _lastKimpEvalObsTs = {};
    function showKimpAlertToast(msg) {
        let el = document.getElementById('qhp-kimp-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'qhp-kimp-toast';
            el.style.cssText = 'position:fixed;bottom:74px;right:18px;z-index:14000;max-width:340px;padding:10px 14px;border-radius:10px;background:#0f172a;color:#f8fafc;border:1px solid #f59e0b;box-shadow:0 12px 28px rgba(0,0,0,0.4);font-size:12.5px;font-weight:700;';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.display = 'block';
        clearTimeout(el._tid);
        el._tid = setTimeout(() => { el.style.display = 'none'; }, 5500);
    }
    // [v176 D-19] Monotonic observation timestamp guard prevents older snapshot rows from re-arming triggered live WS alerts
    function evaluateKimpAlerts(sym, kimpPct, obsTs) {
        if (!sym || !Number.isFinite(kimpPct)) return;
        const symKey = String(sym).toUpperCase();
        const tsNum = Number.isFinite(Number(obsTs)) && Number(obsTs) > 0 ? Number(obsTs) : Date.now();
        if (_lastKimpEvalObsTs[symKey] && tsNum < _lastKimpEvalObsTs[symKey]) return;
        _lastKimpEvalObsTs[symKey] = tsNum;
        const alerts = loadKimpAlerts();
        if (!alerts.length) return;
        let mutated = false;
        alerts.forEach(a => {
            if (String(a.sym).toUpperCase() !== symKey) return;
            const t = Number(a.targetPct);
            const hit = a.op === '<=' ? (kimpPct <= t) : (kimpPct >= t);
            if (hit && !a.triggered) {
                a.triggered = true;
                mutated = true;
                const opTxt = a.op === '<=' ? '≤' : '≥';
                showKimpAlertToast(`🔔 김프 목표 도달: ${symKey} 실질 김프 ${kimpPct >= 0 ? '+' : ''}${kimpPct.toFixed(2)}% ${opTxt} ${t >= 0 ? '+' : ''}${t.toFixed(2)}%`);
            } else if (!hit && a.triggered) {
                a.triggered = false;
                mutated = true;
            }
        });
        if (mutated) {
            saveKimpAlerts(alerts);
            renderKimpAlertsPills();
        }
    }
    function renderKimpAlertsPills() {
        const box = document.getElementById('qhp-kimp-alert-pills');
        if (!box) return;
        const alerts = loadKimpAlerts();
        if (!alerts.length) {
            box.innerHTML = '<span class="qhp-muted" style="font-size:11.5px;">등록된 목표 김프 알림 없음 (예: BTC ≥ +3.0% 또는 ≤ -1.0%)</span>';
            return;
        }
        box.innerHTML = alerts.map((a, idx) => {
            const t = Number(a.targetPct);
            const opTxt = a.op === '<=' ? '≤' : '≥';
            return `<span class="qhp-kimp-alert-pill${a.triggered ? ' is-hit' : ''}">${a.triggered ? '✅' : '🔔'} ${esc(a.sym)} ${opTxt} ${t >= 0 ? '+' : ''}${t.toFixed(1)}% <button type="button" data-ka-del="${idx}" aria-label="알림 삭제" style="background:none;border:none;color:inherit;cursor:pointer;padding:0 2px;font-weight:900;">×</button></span>`;
        }).join('');
        box.querySelectorAll('[data-ka-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                const i = Number(btn.getAttribute('data-ka-del'));
                const next = loadKimpAlerts().filter((_, idx) => idx !== i);
                saveKimpAlerts(next);
                renderKimpAlertsPills();
            });
        });
    }

    const state = {
        active: false,
        subTab: 'kimp', // 'kimp' | 'funding' | 'krw' | 'heatmap'
        heatmapMetric: 'chg', // 'chg' | 'kimp'
        data: null,
        loading: false,
        sourceLabel: '스냅샷 로딩 중',
        kimpQuery: '',
        onlyReverse: false,
        onlyCaution: false,
        kimpSortKey: 'vol_24h_eok',
        kimpSortDir: 'desc',
        netKimpMode: false,
        netFeePct: 0.15, // Upbit 0.05% + Global 0.04% + transfer/slippage 0.06%
        fundingQuery: '',
        onlyInKrw: false,
        onlyRevFundCombo: false, // [v208 Track B-2] Reverse Kimchi (<0%) + Positive Funding Spread combo filter
        fundFeeRtPct: loadSavedFundFee(),
        fundCapMan: (() => {
            try {
                const v = Number(localStorage.getItem('dajavata_crypto_fund_cap_v1'));
                return (Number.isFinite(v) && v >= 10 && v <= 1000000) ? v : 1000;
            } catch (e) { return 1000; }
        })(),
        fundSortKey: 'spread_8h_pct',
        fundSortDir: 'desc',
        _reqSeq: 0,
        wsConn: null,
        wsConnected: false,
        wsReconnectTimer: null,
        wsBackoffMs: 3000,
        wsPrices: {}, // { BTC: { price, chg, dir }, ... }
        pollTimer: null,
        countdownTimer: null
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getApiHost() {
        return (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
            ? 'http://localhost:8001'
            : 'https://dajavata-backend.onrender.com';
    }

    function isDeskVisible() {
        const qh = document.getElementById('quant-hub-container');
        const root = document.getElementById('qhp-crypto-desk-root');
        if (!qh || !root) return false;
        return qh.style.display !== 'none' && root.offsetParent !== null;
    }

    function fmtKrw(v) {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (n >= 1000) return `${Math.round(n).toLocaleString('ko-KR')}원`;
        if (n >= 100) return `${n.toFixed(1)}원`;
        if (n >= 1) return `${n.toFixed(2)}원`;
        if (n >= 0.01) return `${n.toFixed(4)}원`;
        return `${n.toFixed(5)}원`;
    }

    function fmtUsdt(v) {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (n >= 100) return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if (n >= 1) return `$${n.toFixed(3)}`;
        if (n >= 0.01) return `$${n.toFixed(4)}`;
        if (n >= 0.0001) return `$${n.toFixed(6)}`;
        return `$${n.toFixed(7)}`;
    }

    function fmtSignedPct(v, dec = 2) {
        if (v == null || !Number.isFinite(Number(v))) return '<span class="qhp-muted">-</span>';
        const n = Number(v);
        const cls = n > 0 ? 'qhp-up' : (n < 0 ? 'qhp-down' : 'qhp-muted');
        return `<span class="${cls}">${n > 0 ? '+' : ''}${n.toFixed(dec)}%</span>`;
    }

    function fmtFundingRate(v) {
        if (v == null || !Number.isFinite(Number(v))) return '<span class="qhp-muted">-</span>';
        const n = Number(v);
        const cls = n > 0.03 ? 'qhp-up' : (n < -0.02 ? 'qhp-down' : 'qhp-muted');
        return `<span class="${cls}">${n > 0 ? '+' : ''}${n.toFixed(4)}%</span>`;
    }

    // ---------- Upbit Public WebSocket Sub-Second Live Strip ----------
    function closeUpbitWs() {
        state.wsConnected = false;
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.unsubscribe === 'function') {
            window.DajavataUpbitWsHub.unsubscribe('crypto_desk');
        }
        if (state.wsReconnectTimer) {
            clearTimeout(state.wsReconnectTimer);
            state.wsReconnectTimer = null;
        }
        if (state.wsConn) {
            try { state.wsConn.onclose = null; state.wsConn.onerror = null; state.wsConn.close(); } catch (e) {}
            state.wsConn = null;
        }
    }

    function scheduleWsReconnect() {
        if (!state.active || document.hidden || !isDeskVisible() || state.wsReconnectTimer) return;
        const delay = state.wsBackoffMs;
        state.wsBackoffMs = Math.min(20000, Math.round(state.wsBackoffMs * 1.7));
        state.wsReconnectTimer = setTimeout(() => {
            state.wsReconnectTimer = null;
            if (state.active && !document.hidden && isDeskVisible()) {
                connectUpbitWs();
            }
        }, delay);
    }

    function handleDeskWsTick(code, px, chg, tickTs) {
        if (!state.active || !isDeskVisible()) {
            deactivateCryptoDesk();
            return;
        }
        if (!code.startsWith('KRW-') || !Number.isFinite(px) || px <= 0) return;
        const sym = code.split('-', 2)[1];
        const prev = state.wsPrices[sym] && state.wsPrices[sym].price;
        state.wsPrices[sym] = {
            price: px,
            chg: Number.isFinite(chg) ? chg : 0,
            dir: (prev && px !== prev) ? (px > prev ? 'up' : 'down') : '',
            ts: tickTs || Date.now()
        };
        if (sym === 'USDT' && state.data) {
            state.data.usdt_krw = px;
        }
        updateWsStripDom(sym);
    }

    function connectUpbitWs() {
        if (!state.active || document.hidden || !isDeskVisible() || typeof WebSocket === 'undefined') return;
        // [v181 U-02] Route through shared DajavataUpbitWsHub (1 socket across SPA -> 0 HTTP 429)
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.subscribe === 'function') {
            window.DajavataUpbitWsHub.subscribe('crypto_desk', WS_MARKETS, (tick) => {
                handleDeskWsTick(tick.code, tick.price, tick.chgPct, tick.tsMs);
            }, {
                onStatus: (isConn) => {
                    state.wsConnected = !!isConn;
                    updateWsStripDom();
                }
            });
            return;
        }
        if (state.wsConn) return;
        // [v180 D-19] Respect shared Upbit WS handshake cooldown across SPA views to prevent Upbit 429 bursts
        const lastHandshake = Number(window._dajavataUpbitWsLastConnectTs || 0);
        const waitMs = 1100 - (Date.now() - lastHandshake);
        if (waitMs > 0) {
            if (!state.wsReconnectTimer) {
                state.wsReconnectTimer = setTimeout(() => {
                    state.wsReconnectTimer = null;
                    connectUpbitWs();
                }, waitMs);
            }
            return;
        }
        window._dajavataUpbitWsLastConnectTs = Date.now();
        try {
            const ws = new WebSocket('wss://api.upbit.com/websocket/v1');
            ws.binaryType = 'arraybuffer';
            state.wsConn = ws;

            ws.onopen = () => {
                if (!state.active || !isDeskVisible()) {
                    closeUpbitWs();
                    return;
                }
                state.wsConnected = true;
                state.wsBackoffMs = 3000;
                try {
                    ws.send(JSON.stringify([
                        { ticket: 'dajavata-crypto-desk' },
                        { type: 'ticker', codes: WS_MARKETS, isOnlyRealtime: false }
                    ]));
                } catch (e) {}
                updateWsStripDom();
            };

            ws.onmessage = (ev) => {
                if (!state.active || !isDeskVisible()) {
                    deactivateCryptoDesk();
                    return;
                }
                try {
                    let txt = '';
                    if (ev.data instanceof ArrayBuffer) {
                        txt = new TextDecoder('utf-8').decode(ev.data);
                    } else if (typeof ev.data === 'string') {
                        txt = ev.data;
                    }
                    if (!txt) return;
                    const msg = JSON.parse(txt);
                    const code = String(msg.code || '');
                    if (!code.startsWith('KRW-')) return;
                    const sym = code.split('-', 2)[1];
                    const px = Number(msg.trade_price);
                    const chg = Number(msg.signed_change_rate) * 100;
                    if (!Number.isFinite(px) || px <= 0) return;

                    const prev = state.wsPrices[sym] && state.wsPrices[sym].price;
                    const tickTs = Number(msg.trade_timestamp || msg.timestamp) > 0
                        ? Number(msg.trade_timestamp || msg.timestamp)
                        : Date.now();
                    // [v178 B-06] Persist WS tick timestamp so #qhp-crypto-provenance displays live WS KST clock & lag
                    state.wsPrices[sym] = {
                        price: px,
                        chg: Number.isFinite(chg) ? chg : 0,
                        dir: (prev && px !== prev) ? (px > prev ? 'up' : 'down') : '',
                        ts: tickTs
                    };
                    if (sym === 'USDT' && state.data) {
                        state.data.usdt_krw = px;
                    }
                    updateWsStripDom(sym);
                } catch (e) {}
            };

            ws.onerror = () => {
                state.wsConnected = false;
                updateWsStripDom();
            };
            ws.onclose = () => {
                if (state.wsConn === ws) {
                    state.wsConn = null;
                    state.wsConnected = false;
                    updateWsStripDom();
                    scheduleWsReconnect();
                }
            };
        } catch (e) {
            state.wsConnected = false;
            scheduleWsReconnect();
        }
    }

    // [v179 U-05] Throttled event bridge to keep Main Home BTC Kimchi chip live at 0 extra API cost
    let _lastHomeKimpEmitTs = 0;
    function emitHomeBtcKimpUpdate(btcKimpVal, usdtKrwVal) {
        if (!Number.isFinite(btcKimpVal)) return;
        const now = Date.now();
        if (now - _lastHomeKimpEmitTs < 5000) return;
        _lastHomeKimpEmitTs = now;
        try {
            window.dispatchEvent(new CustomEvent('dajavata:crypto-kimp-updated', {
                detail: { btcKimp: Number(btcKimpVal.toFixed(2)), usdtKrw: usdtKrwVal || 0, ts: now }
            }));
        } catch (e) {}
    }

    function updateWsStripDom(onlySym) {
        const strip = document.getElementById('qhp-crypto-ws-strip');
        if (!strip) return;
        const statusEl = strip.querySelector('#qhp-ws-status');
        if (statusEl) {
            statusEl.textContent = state.wsConnected ? '🟢 업비트 실시간 WS 연결' : '🟡 실시간 REST 폴링';
            statusEl.className = `qhp-pill-badge ${state.wsConnected ? 'is-ok' : 'is-info'}`;
        }

        const usdtLive = (state.wsPrices.USDT && state.wsPrices.USDT.price) || (state.data && state.data.usdt_krw) || 0;
        const rows = (state.data && Array.isArray(state.data.kimp_rows)) ? state.data.kimp_rows : [];
        const findGlobal = (s) => {
            const hit = rows.find(r => r.symbol === s);
            return hit ? Number(hit.global_usdt) : 0;
        };

        const targets = (onlySym && onlySym !== 'USDT') ? [`KRW-${onlySym}`] : WS_MARKETS;
        targets.forEach(mk => {
            const sym = mk.split('-', 2)[1];
            const card = strip.querySelector(`[data-ws-sym="${sym}"]`);
            if (!card) return;
            const live = state.wsPrices[sym];
            const fallbackRow = rows.find(r => r.symbol === sym);
            const px = live ? live.price : (sym === 'USDT' ? usdtLive : (fallbackRow ? fallbackRow.upbit_krw : 0));
            const chg = live ? live.chg : (fallbackRow ? fallbackRow.chg_24h : null);

            const pxEl = card.querySelector('.qhp-ws-px');
            const chgEl = card.querySelector('.qhp-ws-chg');
            const kpEl = card.querySelector('.qhp-ws-kp');
            if (pxEl && px > 0) {
                pxEl.textContent = fmtKrw(px);
                if (live && live.dir) {
                    const dirCls = live.dir === 'up' ? 'cwp-flash-up' : 'cwp-flash-down';
                    live.dir = ''; // clear immediately so future ticks on other coins never re-flash/reflow this card
                    pxEl.classList.remove('cwp-flash-up', 'cwp-flash-down');
                    void pxEl.offsetWidth;
                    pxEl.classList.add(dirCls);
                }
            }
            if (chgEl && chg != null && Number.isFinite(chg)) {
                chgEl.innerHTML = fmtSignedPct(chg, 2);
            }
            if (kpEl && sym !== 'USDT') {
                const gPx = findGlobal(sym);
                if (px > 0 && gPx > 0 && usdtLive > 0) {
                    const grossKimp = (px / (gPx * usdtLive) - 1) * 100;
                    const dispKimp = state.netKimpMode ? (grossKimp - state.netFeePct) : grossKimp;
                    kpEl.innerHTML = `${state.netKimpMode ? '순김프' : '김프'} ${fmtSignedPct(dispKimp, 2)}`;
                    evaluateKimpAlerts(sym, state.netKimpMode ? dispKimp : grossKimp, (live && live.ts) || Date.now());
                    if (sym === 'BTC') emitHomeBtcKimpUpdate(grossKimp, usdtLive);
                    if (sym === 'BTC') {
                        const btcPill = document.getElementById('qhp-pill-btc-kimp');
                        if (btcPill) btcPill.textContent = `BTC ${state.netKimpMode ? '순김프' : '김프'}: ${dispKimp >= 0 ? '+' : ''}${dispKimp.toFixed(2)}%`;
                    }
                }
            }
            if (sym === 'USDT' && usdtLive > 0) {
                const usdtPill = document.getElementById('qhp-pill-usdt');
                if (usdtPill) usdtPill.textContent = `업비트 USDT: ${fmtKrw(usdtLive)}`;
                // [v213 Track B-2] Non-destructively recompute displayed kimp across all visible rows when live USDT ticks
                const rowsData = (state.data && Array.isArray(state.data.kimp_rows)) ? state.data.kimp_rows : [];
                if (rowsData.length) {
                    const rowMap = new Map(rowsData.map(r => [String(r.symbol || '').toUpperCase(), r]));
                    document.querySelectorAll('#qhp-kimp-tbody tr[data-qh-chart-code]').forEach(tr => {
                        const rSym = String(tr.getAttribute('data-qh-chart-code') || '').replace(/^KRW-/i, '').toUpperCase();
                        const rec = rowMap.get(rSym);
                        if (!rec) return;
                        const liveUp = (state.wsPrices[rSym] && state.wsPrices[rSym].price > 0) ? state.wsPrices[rSym].price : Number(rec.upbit_krw || 0);
                        const gPxAll = Number(rec.global_usdt || 0);
                        if (liveUp > 0 && gPxAll > 0) {
                            const gkAll = (liveUp / (gPxAll * usdtLive) - 1) * 100;
                            const dkAll = state.netKimpMode ? (gkAll - state.netFeePct) : gkAll;
                            const tdKAll = tr.querySelector('[data-qhp-td="kimp"]');
                            if (tdKAll) tdKAll.innerHTML = fmtSignedPct(dkAll, 2);
                        }
                    });
                }
            }
            // [v179 U-04] In-place live WS sync on the matching row inside #qhp-kimp-tbody (0 DOM rebuild)
            if (sym !== 'USDT' && px > 0) {
                const tr = document.querySelector(`#qhp-kimp-tbody tr[data-qh-chart-code="KRW-${sym}"]`);
                if (tr) {
                    const tdUp = tr.querySelector('[data-qhp-td="upbit"]');
                    if (tdUp) tdUp.textContent = fmtKrw(px);
                    const tdKp = tr.querySelector('[data-qhp-td="kimp"]');
                    const gPx2 = findGlobal(sym);
                    if (tdKp && gPx2 > 0 && usdtLive > 0) {
                        const grossKimp2 = (px / (gPx2 * usdtLive) - 1) * 100;
                        const dispKimp2 = state.netKimpMode ? (grossKimp2 - state.netFeePct) : grossKimp2;
                        tdKp.innerHTML = fmtSignedPct(dispKimp2, 2);
                    }
                    const tdChg = tr.querySelector('[data-qhp-td="chg"]');
                    if (tdChg && chg != null && Number.isFinite(chg)) {
                        tdChg.innerHTML = fmtSignedPct(chg, 2);
                    }
                }
            }
        });
        // [v231 P2-8] Recompute live TOP20 average kimp pill respecting live WS prices & netKimpMode
        const updateTop20KimpPill = () => {
            const top20Pill = document.getElementById('qhp-pill-top20-kimp');
            const rowsAll = (state.data && Array.isArray(state.data.kimp_rows)) ? state.data.kimp_rows : [];
            if (!top20Pill || !rowsAll.length) return;
            const top20 = rowsAll.slice().sort((a, b) => (Number(b.vol_24h_eok) || 0) - (Number(a.vol_24h_eok) || 0)).slice(0, 20);
            let sumK = 0, cntK = 0;
            top20.forEach(r => {
                const sUp = String(r.symbol || '').toUpperCase();
                const liveUp = (state.wsPrices[sUp] && state.wsPrices[sUp].price > 0) ? state.wsPrices[sUp].price : Number(r.upbit_krw || 0);
                const gPx = Number(r.global_usdt || 0);
                let gk = Number(r.kimp_pct);
                if (liveUp > 0 && gPx > 0 && usdtLive > 0) gk = (liveUp / (gPx * usdtLive) - 1) * 100;
                if (Number.isFinite(gk)) {
                    sumK += (state.netKimpMode ? (gk - state.netFeePct) : gk);
                    cntK++;
                }
            });
            if (cntK > 0) {
                const avgK = sumK / cntK;
                top20Pill.textContent = `TOP20 평균 ${state.netKimpMode ? '순김프' : '김프'}: ${avgK >= 0 ? '+' : ''}${avgK.toFixed(2)}%`;
            }
        };
        updateTop20KimpPill();
        // [v178 B-06] Keep provenance WS clock & snapshot delta live on every tick
        const provClockEl = document.getElementById('qhp-prov-ws-clock');
        if (provClockEl) {
            const wsBtc = state.wsPrices && state.wsPrices.BTC;
            const wsUsdt = state.wsPrices && state.wsPrices.USDT;
            const wsRefMs = (wsBtc && wsBtc.ts) || (wsUsdt && wsUsdt.ts) || 0;
            if (wsRefMs > 0) {
                const kstClock = `${new Date(wsRefMs + 9 * 3600000).toISOString().slice(11, 19)} KST`;
                const d = state.data || {};
                const secUpd = (d && d.section_updated && typeof d.section_updated === 'object') ? d.section_updated : {};
                const kimpUpdTxt = String(secUpd.kimp || d.updated_at || '').replace(' KST', '').replace(' ', 'T');
                const snapEpoch = kimpUpdTxt ? Date.parse(`${kimpUpdTxt}+09:00`) : NaN;
                const gapSec = Number.isFinite(snapEpoch) ? Math.max(0, Math.round((wsRefMs - snapEpoch) / 1000)) : null;
                const gapLabel = gapSec == null ? '-' : (gapSec >= 60 ? `${Math.floor(gapSec / 60)}분 ${gapSec % 60}초` : `${gapSec}초`);
                provClockEl.textContent = `WS ${kstClock} · Δ ${gapLabel}`;
            }
        }
    }

    // ---------- Data Fetching (Static Snapshot Instant -> Live API Refresh) ----------
    async function loadCryptoDeskData(forceLive) {
        if (state.loading && !forceLive) return;
        const reqSeq = ++state._reqSeq;
        state.loading = true;
        if (!state.data) {
            try {
                const rSnap = await fetch('data/crypto_desk_cache.json', { cache: 'default' });
                if (rSnap.ok && reqSeq === state._reqSeq) {
                    const snap = await rSnap.json();
                    if (snap && Array.isArray(snap.kimp_rows) && snap.kimp_rows.length > 0 && reqSeq === state._reqSeq) {
                        state.data = snap;
                        state.sourceLabel = `캐시 스냅샷 (${snap.updated_at || '-'})`;
                        if (state.active) renderCryptoDesk();
                    }
                }
            } catch (e) {}
        }

        try {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 16000);
            const res = await fetch(`${getApiHost()}/api/crypto/desk`, { signal: ctrl.signal });
            clearTimeout(tid);
            if (res.ok && reqSeq === state._reqSeq) {
                const live = await res.json();
                if (live && Array.isArray(live.kimp_rows) && (live.kimp_rows.length > 0 || !state.data) && reqSeq === state._reqSeq) {
                    // [v241 V08 / E01] Guard against stale Render disk fallback clobbering fresher live/static data or active Upbit WS USDT
                    const _parseKstTs = (s) => {
                        const d = String(s || '').replace(/\D/g, '').slice(0, 14);
                        return d || '0';
                    };
                    const stFlags = live.section_stale || {};
                    const secUpd = live.section_updated || {};
                    const curTsK = _parseKstTs(state.data && state.data.updated_at);
                    const liveTsK = _parseKstTs(live.updated_at);
                    const bothStale = !!(stFlags.kimp && stFlags.funding);
                    const allowReplace = !state.data || (!bothStale && (liveTsK >= curTsK || curTsK === '0'));
                    if (allowReplace) {
                        const wsUsdtPx = state.wsPrices && state.wsPrices.USDT && Number(state.wsPrices.USDT.price);
                        if (Number.isFinite(wsUsdtPx) && wsUsdtPx >= 900 && wsUsdtPx <= 2500) {
                            live.usdt_krw = wsUsdtPx;
                        }
                        state.data = live;
                    }
                    if (stFlags.kimp && stFlags.funding) {
                        state.sourceLabel = `직전 유효 캐시 (${secUpd.kimp || live.updated_at || '-'} · 일시 지연 재시도 중)`;
                    } else if (stFlags.kimp || stFlags.funding) {
                        const staleNote = stFlags.kimp
                            ? `김프 직전유효(${secUpd.kimp || '-'})`
                            : `펀딩비 직전유효(${secUpd.funding || '-'})`;
                        state.sourceLabel = `부분 LIVE (${live.updated_at || '-'} · ${staleNote})`;
                    } else {
                        state.sourceLabel = `실시간 LIVE (${live.updated_at || '-'})`;
                    }
                }
            }
        } catch (e) {
            if (!state.data && reqSeq === state._reqSeq) state.sourceLabel = '실시간 서버 대기 중 (새로고침 재시도)';
        } finally {
            if (reqSeq === state._reqSeq) state.loading = false;
            if (reqSeq === state._reqSeq && state.active && isDeskVisible()) {
                // [v207 P1-11 / v211 P1-3] Preserve user focus & unsaved text across ALL inputs/selects inside Crypto Desk
                const ae = document.activeElement;
                const root = document.getElementById('qhp-crypto-desk-root');
                const isEditingInside = !!(ae && root && root.contains(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'SELECT'));
                if (isEditingInside) {
                    patchSubTabBodyOnly();
                    updateWsStripDom();
                } else {
                    renderCryptoDesk();
                }
            }
        }
    }

    function startPolling() {
        stopPolling();
        state.pollTimer = setInterval(() => {
            if (!state.active || document.hidden) return;
            if (!isDeskVisible()) {
                deactivateCryptoDesk();
                return;
            }
            loadCryptoDeskData(false);
        }, 20000);
    }

    function stopPolling() {
        if (state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
        }
    }

    function stopFundingCountdown() {
        if (state.countdownTimer) {
            clearInterval(state.countdownTimer);
            state.countdownTimer = null;
        }
    }

    function formatNextFundingCountdown() {
        const now = new Date();
        const utcSec = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
        const slotSec = 8 * 3600;
        const rem = slotSec - (utcSec % slotSec);
        const hh = String(Math.floor(rem / 3600)).padStart(2, '0');
        const mm = String(Math.floor((rem % 3600) / 60)).padStart(2, '0');
        const ss = String(rem % 60).padStart(2, '0');
        const nextUtcH = (Math.floor(now.getUTCHours() / 8) * 8 + 8) % 24;
        const nextKstH = (nextUtcH + 9) % 24;
        return `⏱️ 다음 8h 펀딩 정산(${String(nextKstH).padStart(2, '0')}:00 KST)까지 ${hh}:${mm}:${ss}`;
    }

    function startFundingCountdown() {
        stopFundingCountdown();
        const tick = () => {
            const el = document.getElementById('qhp-funding-countdown');
            if (el) el.textContent = formatNextFundingCountdown();
        };
        tick();
        state.countdownTimer = setInterval(() => {
            if (!state.active || document.hidden || !isDeskVisible()) {
                stopFundingCountdown();
                return;
            }
            tick();
        }, 1000);
    }

    function deactivateCryptoDesk() {
        state.active = false;
        closeUpbitWs();
        stopPolling();
        stopFundingCountdown();
    }

    // ---------- Filtering, Sorting & Non-Destructive Rendering ----------
    // [v242 S20] Separate gross kimp (without netFeePct subtraction) so reverse-kimp carry math never inverts sign when netKimpMode is ON
    function getGrossKimpVal(r) {
        const sym = String((r && r.symbol) || '').toUpperCase();
        const live = state.wsPrices && state.wsPrices[sym];
        const usdtLive = (state.wsPrices && state.wsPrices.USDT && state.wsPrices.USDT.price > 0)
            ? state.wsPrices.USDT.price
            : Number((state.data && state.data.usdt_krw) || 0);
        const upPx = (live && live.price > 0) ? live.price : Number((r && r.upbit_krw) || 0);
        const gUsdt = Number((r && r.global_usdt) || 0);
        let baseKimp = Number(r && r.kimp_pct);
        if (upPx > 0 && gUsdt > 0 && usdtLive > 0) {
            baseKimp = (upPx / (gUsdt * usdtLive) - 1) * 100;
        }
        return Number.isFinite(baseKimp) ? baseKimp : NaN;
    }

    function getEffectiveKimpVal(r) {
        const baseKimp = getGrossKimpVal(r);
        if (!Number.isFinite(baseKimp)) return NaN;
        return state.netKimpMode ? (baseKimp - state.netFeePct) : baseKimp;
    }

    function getFilteredKimpRows(d) {
        const rows = Array.isArray(d && d.kimp_rows) ? d.kimp_rows : [];
        const q = state.kimpQuery.trim().toLowerCase();
        const filtered = rows.filter(r => {
            const effKp = getEffectiveKimpVal(r);
            if (state.onlyReverse && !(effKp < 0)) return false;
            if (state.onlyCaution && (!Array.isArray(r.cautions) || !r.cautions.length)) return false;
            if (q && !String(r.symbol).toLowerCase().includes(q) && !String(r.name_ko || '').toLowerCase().includes(q)) return false;
            return true;
        });
        const k = state.kimpSortKey || 'vol_24h_eok';
        const mul = state.kimpSortDir === 'asc' ? 1 : -1;
        const getRowMetric = (row, key) => {
            if (!row) return -Infinity;
            const sym = String(row.symbol || '').toUpperCase();
            const live = state.wsPrices && state.wsPrices[sym];
            if (key === 'kimp_pct') {
                const kp = getEffectiveKimpVal(row);
                return Number.isFinite(kp) ? kp : -Infinity;
            }
            if (key === 'upbit_krw' && live && live.price > 0) return live.price;
            if (key === 'chg_24h' && live && Number.isFinite(live.chg)) return live.chg;
            return (row[key] != null && Number.isFinite(Number(row[key]))) ? Number(row[key]) : -Infinity;
        };
        return [...filtered].sort((a, b) => {
            const va = getRowMetric(a, k);
            const vb = getRowMetric(b, k);
            if (va === vb) return 0;
            return (va - vb) * mul;
        });
    }

    function buildKimpTbodyHtml(d) {
        const filtered = getFilteredKimpRows(d);
        return filtered.map(r => {
            const hasGap = r.bithumb_gap_pct != null && Number.isFinite(Number(r.bithumb_gap_pct));
            const gapVal = hasGap ? Number(r.bithumb_gap_pct) : 0;
            const sym = String(r.symbol || '').toUpperCase();
            const effKp = getEffectiveKimpVal(r);
            // [v240 D11] Keep Upbit price & 24h change synced to live WS ticks during table filter/sort re-renders
            const live = state.wsPrices && state.wsPrices[sym];
            const liveUp = (live && live.price > 0) ? live.price : r.upbit_krw;
            const liveChg = (live && Number.isFinite(live.chg)) ? live.chg : r.chg_24h;
            const krwCode = `KRW-${sym}`;
            const coinNm = `${r.name_ko || sym} (${sym})`;
            const calcBtn = `<button type="button" class="qhp-caut-tag qhp-coin-act-calc" data-qhp-calc-coin="${esc(krwCode)}" data-qhp-calc-name="${esc(coinNm)}" data-qhp-calc-px="${Number(liveUp) || 0}" title="이 코인을 업비트 원화 1R 리스크 계산기로 즉시 전송">📐 1R</button>`;
            const wlBtn = `<button type="button" class="qhp-caut-tag qhp-coin-act-wl" data-qhp-wl-coin="${esc(krwCode)}" data-qhp-wl-name="${esc(coinNm)}" data-qhp-wl-px="${Number(liveUp) || 0}" title="관심종목(워치리스트)에 즉시 추가/해제">⭐</button>`;
            return `
                <tr class="qhp-clickable-row" data-qh-chart-code="${esc(krwCode)}" title="${esc(coinNm)} 실시간 코인 차트 열기" style="cursor:pointer;">
                    <td><strong>${esc(sym)}</strong> <span class="qhp-muted">${esc(r.name_ko || '')}</span></td>
                    <td><strong data-qhp-td="upbit">${fmtKrw(liveUp)}</strong></td>
                    <td>${r.bithumb_krw ? `${fmtKrw(r.bithumb_krw)}${hasGap ? ` <span class="qhp-muted">(${gapVal >= 0 ? '+' : ''}${gapVal.toFixed(2)}%)</span>` : ''}` : '<span class="qhp-muted">-</span>'}</td>
                    <td>${fmtUsdt(r.global_usdt)}</td>
                    <td><strong data-qhp-td="kimp">${fmtSignedPct(Number.isFinite(effKp) ? effKp : r.kimp_pct, 2)}</strong></td>
                    <td data-qhp-td="chg">${fmtSignedPct(liveChg, 2)}</td>
                    <td>${Number(r.vol_24h_eok || 0).toLocaleString('ko-KR')}억</td>
                    <td>${(r.cautions || []).map(c => `<span class="qhp-caut-tag">${esc(c)}</span>`).join(' ')}${calcBtn}${wlBtn}</td>
                </tr>
            `;
        }).join('') || '<tr><td colspan="8" style="text-align:center; padding:18px;" class="qhp-muted">조건에 맞는 코인이 없습니다.</td></tr>';
    }

    function getFilteredFundingRows(d) {
        const rows = Array.isArray(d && d.funding_rows) ? d.funding_rows : [];
        const q = state.fundingQuery.trim().toLowerCase();
        const revSet = new Set();
        if (state.onlyRevFundCombo) {
            (Array.isArray(d && d.kimp_rows) ? d.kimp_rows : []).forEach(kr => {
                // [v243 Z15] Always use gross kimp (consistent with Top-3 Reverse Kimchi Carry Strip) so Net Kimp fee never misclassifies positive kimp as reverse
                const kp = getGrossKimpVal(kr);
                if (kr && kr.symbol && Number.isFinite(kp) && kp < 0) revSet.add(String(kr.symbol).toUpperCase());
            });
        }
        const rtFee = (state.fundFeeRtPct != null && Number.isFinite(Number(state.fundFeeRtPct))) ? Math.max(0, Number(state.fundFeeRtPct)) : 0.20;
        const filtered = rows.filter(r => {
            const symUp = String((r && r.symbol) || '').toUpperCase();
            if (!symUp || EQUITY_PERP_DENY_SET.has(symUp) || EQUITY_PERP_DENY_RE.test(symUp)) return false;
            if (state.onlyInKrw && !r.in_krw) return false;
            if (state.onlyRevFundCombo && !(r.in_krw && revSet.has(symUp) && Number(r.spread_8h_pct || 0) > 0)) return false;
            if (state.onlyFastBreakeven24h) {
                const sp8 = Number(r.spread_8h_pct || 0);
                if (sp8 <= 0) return false;
                const beInt = rtFee === 0 ? 0 : Math.ceil(rtFee / sp8);
                if (beInt > 3) return false;
            }
            if (q && !symUp.toLowerCase().includes(q)) return false;
            return true;
        });
        const k = state.fundSortKey || 'spread_8h_pct';
        const mul = state.fundSortDir === 'asc' ? 1 : -1;
        const getVal = (row) => {
            if (k === 'be_intervals') {
                const sp8 = Number(row && row.spread_8h_pct || 0);
                if (sp8 <= 0) return Infinity;
                return rtFee === 0 ? 0 : Math.ceil(rtFee / sp8);
            }
            if (k === 'net_7d_carry') {
                const sp8 = Number(row && row.spread_8h_pct || 0);
                return (21 * sp8) - rtFee;
            }
            return (row && row[k] != null && Number.isFinite(Number(row[k]))) ? Number(row[k]) : -Infinity;
        };
        return [...filtered].sort((a, b) => {
            const va = getVal(a);
            const vb = getVal(b);
            if (k === 'be_intervals') {
                const aInf = !Number.isFinite(va);
                const bInf = !Number.isFinite(vb);
                if (aInf && bInf) return 0;
                if (aInf) return 1;
                if (bInf) return -1;
            }
            if (va === vb) return 0;
            return (va - vb) * mul;
        });
    }

    function buildFundingTbodyHtml(d) {
        const filtered = getFilteredFundingRows(d);
        return filtered.filter(r => {
            const sym = String((r && r.symbol) || '').toUpperCase();
            return sym && !EQUITY_PERP_DENY_SET.has(sym) && !EQUITY_PERP_DENY_RE.test(sym);
        }).map(r => {
            const sym = String(r.symbol || '').toUpperCase();
            const chartAttr = r.in_krw ? ` data-qh-chart-code="KRW-${esc(sym)}" style="cursor:pointer;" title="${esc(sym)} 실시간 원화 차트 열기"` : '';
            // [v202 P1-5 / v204 Track B-1 / v207 P1-11] Expose all 4 venues + Net-of-Fee Breakeven (incl. 0% fee = 0회 즉시)
            const sp8 = Number(r.spread_8h_pct || 0);
            const rtFee = (state.fundFeeRtPct != null && Number.isFinite(Number(state.fundFeeRtPct))) ? Math.max(0, Number(state.fundFeeRtPct)) : 0.20;
            let beHtml = '<span class="qhp-muted">-</span>';
            if (sp8 > 0 && rtFee === 0) {
                beHtml = `<span class="qhp-up" title="왕복 수수료 0.00% 기준 즉시 손익분기">0회 (즉시)</span>`;
            } else if (sp8 > 0 && rtFee > 0) {
                const intervals = Math.ceil(rtFee / sp8);
                const days = (intervals * 8) / 24;
                const beCls = days <= 1.0 ? 'qhp-up' : (days <= 3.0 ? '' : 'qhp-muted');
                const dayTxt = days < 1 ? `${intervals * 8}h` : `${days.toFixed(1)}일`;
                beHtml = `<span class="${beCls}" title="왕복 수수료 ${rtFee.toFixed(2)}% ÷ 8h 스프레드 ${sp8.toFixed(4)}% = ${intervals}회 정산">${intervals}회 (${dayTxt})</span>`;
            }
            const net7d = (21 * sp8) - rtFee;
            const net30d = (90 * sp8) - rtFee;
            const capMan = (state.fundCapMan != null && Number(state.fundCapMan) > 0) ? Number(state.fundCapMan) : 1000;
            const krw7d = Math.round(capMan * 10000 * (net7d / 100));
            const krw30d = Math.round(capMan * 10000 * (net30d / 100));
            const net7dTxt = `${net7d >= 0 ? '+' : ''}${net7d.toFixed(2)}%`;
            const krw7dStr = `${krw7d >= 0 ? '+' : '-'}${Math.abs(krw7d).toLocaleString()}원`;
            const krw30dStr = `${krw30d >= 0 ? '+' : '-'}${Math.abs(krw30d).toLocaleString()}원`;
            const beSub = `<span class="${net7d > 0 ? 'qhp-up' : 'qhp-muted'}" style="font-size:10.5px;display:block;" title="투입 ${capMan.toLocaleString()}만 원 기준 · 7일 ${krw7dStr} / 30일 ${krw30dStr}">7일 ${net7dTxt} (${krw7dStr})</span>`;
            const spCls = sp8 > 0 ? 'qhp-up' : (sp8 < 0 ? 'qhp-down' : 'qhp-muted');
            const spSign = sp8 > 0 ? '+' : '';
            return `
                <tr${chartAttr}>
                    <td><strong>${esc(sym)}</strong>${r.in_krw ? ' <span class="qhp-fx-tag">KRW</span>' : ''}</td>
                    <td>${fmtFundingRate(r.bybit_8h)}</td>
                    <td>${fmtFundingRate(r.hl_8h)}</td>
                    <td>${fmtFundingRate(r.gate_8h)}</td>
                    <td>${fmtFundingRate(r.bitget_8h)}</td>
                    <td><strong class="${spCls}">${spSign}${sp8.toFixed(4)}%</strong></td>
                    <td><strong>${Number(r.spread_apr_pct || 0).toFixed(1)}%</strong></td>
                    <td>${beHtml}${beSub}</td>
                    <td><span class="qhp-arb-leg">숏 ${esc(r.short_ex)} / 롱 ${esc(r.long_ex)}</span></td>
                </tr>
            `;
        }).join('') || '<tr><td colspan="9" style="text-align:center; padding:18px;" class="qhp-muted">조건에 맞는 펀딩비 차익 종목이 없습니다.</td></tr>';
    }

    function sortArrow(curKey, curDir, colKey) {
        if (curKey !== colKey) return ' <span style="opacity:0.38;">⇅</span>';
        return curDir === 'asc' ? ' ▲' : ' ▼';
    }

    function renderCryptoHeatmapSubTab(d) {
        const rows = Array.isArray(d && d.kimp_rows) ? d.kimp_rows : [];
        const metric = state.heatmapMetric === 'kimp' ? 'kimp' : 'chg';
        const sorted = rows.slice()
            .filter(r => r && r.symbol)
            .sort((a, b) => (Number(b.vol_24h_eok) || 0) - (Number(a.vol_24h_eok) || 0))
            .slice(0, 48);
        const items = sorted.map(r => {
            const sym = String(r.symbol).toUpperCase();
            const wsHit = state.wsPrices && state.wsPrices[sym];
            const chgVal = (wsHit && Number.isFinite(Number(wsHit.chg))) ? Number(wsHit.chg) : Number(r.chg_24h);
            const effKp = (typeof getEffectiveKimpVal === 'function')
                ? getEffectiveKimpVal(r)
                : ((r.kimp_pct != null && r.kimp_pct !== '' && Number.isFinite(Number(r.kimp_pct)))
                    ? (state.netKimpMode ? Number(r.kimp_pct) - state.netFeePct : Number(r.kimp_pct))
                    : null);
            const kimpVal = (effKp != null && Number.isFinite(effKp)) ? effKp : null;
            const vol = Number(r.vol_24h_eok) || 0;
            return {
                code: `KRW-${sym}`,
                name: r.name_ko || sym,
                shortName: sym,
                market: 'UPBIT',
                weight: Math.max(0.8, vol > 0 ? Math.pow(vol, 0.72) : 1),
                pct: metric === 'kimp' ? (kimpVal != null ? kimpVal : 0) : chgVal,
                sub: vol >= 10 ? `${Math.round(vol).toLocaleString()}억` : (vol > 0 ? `${vol.toFixed(1)}억` : ''),
                meta: `거래대금 ${vol.toFixed(1)}억 · 김프 ${kimpVal != null ? (kimpVal >= 0 ? '+' : '') + kimpVal.toFixed(2) + '%' : '-'}`
            };
        });
        const boardHtml = (window.DajavataTreemap && typeof window.DajavataTreemap.renderHtml === 'function')
            ? window.DajavataTreemap.renderHtml(items, {
                height: 460,
                maxScale: metric === 'kimp' ? 4 : 8,
                emptyMsg: '표시할 크립토 히트맵 데이터가 없습니다.'
            })
            : '<div class="qhp-muted" style="padding:18px;text-align:center;">트리맵 엔진을 불러오는 중입니다...</div>';
        return `
            <div class="qhp-crypto-toolbar">
                <span style="font-size:12.5px;font-weight:800;">🗺️ 업비트 24h 거래대금 비중 트리맵 (상위 ${items.length}코인 · 타일 클릭 → 실시간 차트)</span>
                <div style="display:inline-flex;gap:6px;margin-left:auto;flex-wrap:wrap;">
                    <button type="button" class="qhp-action-btn${metric === 'chg' ? ' is-active' : ''}" data-cd-hm-metric="chg">📈 전일대비 등락률(%)</button>
                    <button type="button" class="qhp-action-btn${metric === 'kimp' ? ' is-active' : ''}" data-cd-hm-metric="kimp">🇰🇷 김치프리미엄(%)</button>
                </div>
            </div>
            <div id="qhp-crypto-heatmap-board">${boardHtml}</div>
        `;
    }

    function renderKimpSubTab(d) {
        const rows = Array.isArray(d.kimp_rows) ? d.kimp_rows : [];
        const filtered = getFilteredKimpRows(d);
        return `
            <div class="qhp-crypto-toolbar">
                <input type="text" class="qhp-inp" id="qhp-kimp-search" value="${esc(state.kimpQuery)}" placeholder="코인 검색 (예: BTC, 이더리움, SOL)..." aria-label="김프 코인 검색">
                <label class="qhp-chk" title="업비트 0.05% + 해외 0.04% + 전송·슬리피지 0.06% = 총 -0.15% 왕복 비용을 차감한 실전 순김프를 계산합니다"><input type="checkbox" id="qhp-net-kimp-toggle"${state.netKimpMode ? ' checked' : ''}>💸 실전 순김프 (-${state.netFeePct.toFixed(2)}%)</label>
                <label class="qhp-chk"><input type="checkbox" id="qhp-kimp-rev"${state.onlyReverse ? ' checked' : ''}>❄️ 역프만 보기 (&lt;0%)</label>
                <label class="qhp-chk"><input type="checkbox" id="qhp-kimp-caut"${state.onlyCaution ? ' checked' : ''}>🚨 유의·급등 경보만</label>
                <span class="qhp-muted" id="qhp-kimp-count-lbl" style="margin-left:auto; font-size:12px;">표시 ${filtered.length} / 전체 ${rows.length}종목 (행 클릭 → 실시간 차트 · 기준 USDT ${fmtKrw(d.usdt_krw)})</span>
            </div>
            <div class="qhp-table-wrap">
                <table class="qhp-table">
                    <thead>
                        <tr>
                            <th>코인</th>
                            <th data-kimp-sort="upbit_krw" style="cursor:pointer;">업비트 원화${sortArrow(state.kimpSortKey, state.kimpSortDir, 'upbit_krw')}</th>
                            <th data-kimp-sort="bithumb_gap_pct" style="cursor:pointer;">빗썸 원화 (괴리)${sortArrow(state.kimpSortKey, state.kimpSortDir, 'bithumb_gap_pct')}</th>
                            <th>글로벌 USDT</th>
                            <th data-kimp-sort="kimp_pct" style="cursor:pointer;">${state.netKimpMode ? '실전 순김프' : '실질 김프'}${sortArrow(state.kimpSortKey, state.kimpSortDir, 'kimp_pct')}</th>
                            <th data-kimp-sort="chg_24h" style="cursor:pointer;" title="업비트 전일 종가(UTC 00:00 / KST 09:00) 대비 등락률">전일대비 등락${sortArrow(state.kimpSortKey, state.kimpSortDir, 'chg_24h')}</th>
                            <th data-kimp-sort="vol_24h_eok" style="cursor:pointer;">24h 거래대금${sortArrow(state.kimpSortKey, state.kimpSortDir, 'vol_24h_eok')}</th>
                            <th>경보</th>
                        </tr>
                    </thead>
                    <tbody id="qhp-kimp-tbody">${buildKimpTbodyHtml(d)}</tbody>
                </table>
            </div>
        `;
    }

    function renderFundingSubTab(d) {
        const rows = Array.isArray(d.funding_rows) ? d.funding_rows : [];
        const filtered = getFilteredFundingRows(d);
        return `
            <div class="qhp-crypto-toolbar">
                <input type="text" class="qhp-inp" id="qhp-fund-search" value="${esc(state.fundingQuery)}" placeholder="선물 심볼 검색 (예: BTC, SOL, SUI)..." aria-label="펀딩비 심볼 검색">
                <label class="qhp-chk"><input type="checkbox" id="qhp-fund-krw"${state.onlyInKrw ? ' checked' : ''}>🇰🇷 업비트 원화 상장 코인만</label>
                <label class="qhp-chk" title="업비트 역프(<0%)와 선물 펀딩비 양(+) 스프레드가 동시에 포착된 코인만 필터링"><input type="checkbox" id="qhp-fund-rev-combo"${state.onlyRevFundCombo ? ' checked' : ''}>⚡ 역프+펀딩 동시</label>
                <label class="qhp-chk" title="왕복 수수료를 24시간(8시간 정산 3회) 이내에 회수할 수 있는 고효율 차익 종목만 필터링"><input type="checkbox" id="qhp-fund-be24h"${state.onlyFastBreakeven24h ? ' checked' : ''}>⚡ 24h내 손익분기 (≤3회)</label>
                <label class="qhp-chk" title="양쪽 거래소 진입+청산 왕복 수수료 합계(%) — 손익분기 정산 횟수·7일 순캐리 계산 기준">왕복 수수료 <input type="number" id="qhp-fund-fee-inp" class="qhp-inp" step="0.02" min="0" max="5" value="${((state.fundFeeRtPct != null && Number.isFinite(Number(state.fundFeeRtPct))) ? Number(state.fundFeeRtPct) : 0.2).toFixed(2)}" style="width:66px;padding:3px 6px;font-size:12px;">%</label>
                <label class="qhp-chk" title="양 레그(숏+롱 각 레그별 명목 원금 기준, 1배 헤지) 투입 자본금(만 원) — 행별 7일·30일 예상 원화 순수익 계산">투입금(레그당) <input type="number" id="qhp-fund-cap-inp" class="qhp-inp" step="100" min="10" max="1000000" value="${(state.fundCapMan != null && Number(state.fundCapMan) > 0) ? Number(state.fundCapMan) : 1000}" style="width:74px;padding:3px 6px;font-size:12px;">만원</label>
                <span style="display:inline-flex;gap:4px;align-items:center;" aria-label="투입금 프리셋">
                    ${[
                        { v: 100, lbl: '100만' },
                        { v: 1000, lbl: '1,000만' },
                        { v: 5000, lbl: '5,000만' }
                    ].map(cp => `<button type="button" class="qhp-action-btn${Number(state.fundCapMan || 1000) === cp.v ? ' is-active' : ''}" data-fund-cap-preset="${cp.v}" style="padding:3px 7px;font-size:11px;">${cp.lbl}</button>`).join('')}
                </span>
                <span style="display:inline-flex;gap:4px;align-items:center;" aria-label="왕복 수수료 프리셋">
                    ${[
                        { v: 0.04, lbl: 'Maker 0.04%' },
                        { v: 0.10, lbl: 'VIP 0.10%' },
                        { v: 0.20, lbl: 'Taker 0.20%' }
                    ].map(pr => `<button type="button" class="qhp-action-btn${Math.abs((state.fundFeeRtPct ?? 0.2) - pr.v) < 1e-4 ? ' is-active' : ''}" data-fund-fee-preset="${pr.v}" style="padding:3px 7px;font-size:11px;">${pr.lbl}</button>`).join('')}
                </span>
                <span class="qhp-muted" id="qhp-fund-count-lbl" style="margin-left:auto; font-size:12px;">표시 ${filtered.length} / 전체 ${rows.length}종목 · 전 거래소 8시간 정규화(Bitget 1h/4h 보정)</span>
            </div>
            <div class="qhp-table-wrap">
                <table class="qhp-table">
                    <thead>
                        <tr>
                            <th>심볼</th>
                            <th data-fund-sort="bybit_8h" style="cursor:pointer;">Bybit <span class="qhp-settle-tag">8h</span>${sortArrow(state.fundSortKey, state.fundSortDir, 'bybit_8h')}</th>
                            <th data-fund-sort="hl_8h" style="cursor:pointer;" title="Hyperliquid는 1시간 정산(×8 정규화)">Hyperliquid <span class="qhp-settle-tag is-fast">1h×8</span>${sortArrow(state.fundSortKey, state.fundSortDir, 'hl_8h')}</th>
                            <th data-fund-sort="gate_8h" style="cursor:pointer;">Gate <span class="qhp-settle-tag">8h</span>${sortArrow(state.fundSortKey, state.fundSortDir, 'gate_8h')}</th>
                            <th data-fund-sort="bitget_8h" style="cursor:pointer;" title="Bitget은 종목별 1h/4h/8h 정산 주기를 8h로 정규화">Bitget <span class="qhp-settle-tag">1·4·8h</span>${sortArrow(state.fundSortKey, state.fundSortDir, 'bitget_8h')}</th>
                            <th data-fund-sort="spread_8h_pct" style="cursor:pointer;">8h 차익 스프레드${sortArrow(state.fundSortKey, state.fundSortDir, 'spread_8h_pct')}</th>
                            <th data-fund-sort="spread_apr_pct" style="cursor:pointer;">연환산 APR${sortArrow(state.fundSortKey, state.fundSortDir, 'spread_apr_pct')}</th>
                            <th style="white-space:nowrap;" title="왕복 수수료 회수에 필요한 8시간 정산 횟수 및 7일(21회) 순캐리">
                                <span data-fund-sort="be_intervals" style="cursor:pointer;">손익분기${sortArrow(state.fundSortKey, state.fundSortDir, 'be_intervals')}</span>
                                <span style="opacity:0.45;"> · </span>
                                <span data-fund-sort="net_7d_carry" style="cursor:pointer;">7일순캐리${sortArrow(state.fundSortKey, state.fundSortDir, 'net_7d_carry')}</span>
                            </th>
                            <th>차익 매매 방향</th>
                        </tr>
                    </thead>
                    <tbody id="qhp-fund-tbody">${buildFundingTbodyHtml(d)}</tbody>
                </table>
            </div>
        `;
    }

    function renderKrwRadarSubTab(d) {
        const alerts = d.krw_alerts || {};
        const cautions = Array.isArray(alerts.cautions) ? alerts.cautions : [];
        const gainers = Array.isArray(alerts.top_gainers) ? alerts.top_gainers : [];
        const vols = Array.isArray(alerts.top_volume) ? alerts.top_volume : [];

        return `
            <div class="qhp-krw-grid">
                <div class="qhp-krw-box">
                    <h4 class="qhp-krw-title">🚨 업비트 실시간 주의 · 급등 경보 (${cautions.length}건)</h4>
                    <div class="qhp-krw-list">
                        ${cautions.slice(0, 20).map(r => `
                            <div class="qhp-krw-item" data-qh-chart-code="KRW-${esc(r.symbol)}" style="cursor:pointer;" title="${esc(r.name_ko || r.symbol)} 실시간 코인 차트 열기">
                                <div>
                                    <strong>${esc(r.symbol)}</strong> <span class="qhp-muted">${esc(r.name_ko)}</span>
                                    <div style="margin-top:3px;">${(r.cautions || []).map(c => `<span class="qhp-caut-tag">${esc(c)}</span>`).join(' ')}</div>
                                </div>
                                <div style="text-align:right;">
                                    <div><strong>${fmtKrw(r.upbit_krw)}</strong></div>
                                    <div>${fmtSignedPct(r.chg_24h, 2)} · <span class="qhp-muted">${Number(r.vol_24h_eok || 0).toLocaleString('ko-KR')}억</span></div>
                                </div>
                            </div>
                        `).join('') || '<div class="qhp-muted">현재 활성 경보가 없습니다.</div>'}
                    </div>
                </div>
                <div class="qhp-krw-box">
                    <h4 class="qhp-krw-title" title="업비트 전일 종가(UTC 00:00 / KST 09:00) 대비 등락률 기준">🔥 원화 급등률 TOP 12 (전일대비)</h4>
                    <div class="qhp-krw-list">
                        ${gainers.map(r => `
                            <div class="qhp-krw-item" data-qh-chart-code="KRW-${esc(r.symbol)}" style="cursor:pointer;" title="${esc(r.name_ko || r.symbol)} 실시간 코인 차트 열기">
                                <div><strong>${esc(r.symbol)}</strong> <span class="qhp-muted">${esc(r.name_ko)}</span></div>
                                <div style="text-align:right;"><strong>${fmtKrw(r.upbit_krw)}</strong> ${fmtSignedPct(r.chg_24h, 2)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                <div class="qhp-krw-box">
                    <h4 class="qhp-krw-title">💰 24h 원화 거래대금 TOP 12</h4>
                    <div class="qhp-krw-list">
                        ${vols.map(r => `
                            <div class="qhp-krw-item" data-qh-chart-code="KRW-${esc(r.symbol)}" style="cursor:pointer;" title="${esc(r.name_ko || r.symbol)} 실시간 코인 차트 열기">
                                <div><strong>${esc(r.symbol)}</strong> <span class="qhp-muted">${esc(r.name_ko)}</span></div>
                                <div style="text-align:right;"><strong>${Number(r.vol_24h_eok || 0).toLocaleString('ko-KR')}억</strong> · ${fmtSignedPct(r.chg_24h, 2)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    // [v218 Track C-4 / v241 UP241-07 / v242 S20] Reusable Top-3 Reverse Kimchi + 7-Day Net Funding Carry Strip builder (uses gross kimp, allows 0% fee, updates on cap/fee changes)
    function buildRevFundComboHtml(d) {
        const kRows = Array.isArray(d && d.kimp_rows) ? d.kimp_rows : [];
        const fRows = Array.isArray(d && d.funding_rows) ? d.funding_rows : [];
        if (!kRows.length || !fRows.length) return '';
        const kMap = new Map();
        kRows.forEach(kr => {
            if (!kr || !kr.symbol) return;
            const grossKp = getGrossKimpVal(kr);
            if (Number.isFinite(grossKp)) kMap.set(String(kr.symbol).toUpperCase(), { kp: grossKp, name_ko: kr.name_ko || kr.symbol, vol: Number(kr.vol_24h_eok || 0) });
        });
        const capMan = (state.fundCapMan != null && Number.isFinite(Number(state.fundCapMan)) && Number(state.fundCapMan) >= 10) ? Number(state.fundCapMan) : 1000;
        const netFeeVal = (state.netFeePct != null && Number.isFinite(Number(state.netFeePct))) ? Math.max(0, Number(state.netFeePct)) : 0.15;
        const fundFeeVal = (state.fundFeeRtPct != null && Number.isFinite(Number(state.fundFeeRtPct))) ? Math.max(0, Number(state.fundFeeRtPct)) : 0.20;
        const rtFeePct = netFeeVal + fundFeeVal;
        const combos = [];
        fRows.forEach(fr => {
            const sym = String((fr && fr.symbol) || '').toUpperCase();
            if (!sym || !fr.in_krw || EQUITY_PERP_DENY_SET.has(sym) || EQUITY_PERP_DENY_RE.test(sym)) return;
            const km = kMap.get(sym);
            const sp8 = Number(fr.spread_8h_pct || 0);
            if (km && km.kp < 0 && sp8 > 0) {
                const net7dPct = Math.abs(km.kp) + (sp8 * 21) - rtFeePct;
                const net7dMan = (capMan * net7dPct) / 100;
                const livePx = Number((state.wsPrices && state.wsPrices[sym] && state.wsPrices[sym].price) || (kRows.find(x => String(x.symbol || '').toUpperCase() === sym)?.upbit_krw) || 0);
                combos.push({ sym, name_ko: km.name_ko, kp: km.kp, sp8, apr: Number(fr.spread_apr_pct || 0), net7dPct, net7dMan, livePx, score: net7dPct });
            }
        });
        combos.sort((a, b) => b.score - a.score);
        const top3 = combos.slice(0, 3);
        if (!top3.length) return '';
        const capManLbl = Math.round(capMan).toLocaleString('ko-KR');
        return `
            <div id="qhp-rev-fund-combo-strip" class="qhp-rev-fund-combo-strip">
                <span class="qhp-combo-lbl">⚡ 역프+7일 펀딩 합산 캐리 TOP ${top3.length} (${capManLbl}만 기준)</span>
                ${top3.map(c => `
                    <span style="display:inline-flex;align-items:center;gap:4px;">
                        <button type="button" class="qhp-combo-chip" data-qh-chart-code="KRW-${esc(c.sym)}" title="${esc(c.name_ko)} 실시간 차트 열기 (총역프 ${c.kp.toFixed(2)}% + 7일 펀딩 21회 - 왕복수수료 ${rtFeePct.toFixed(2)}%)">
                            <b>${esc(c.sym)}</b>
                            <span class="qhp-down">김프 ${c.kp.toFixed(2)}%</span>
                            <span class="${c.net7dPct >= 0 ? 'qhp-up' : 'qhp-down'}">7일순 ${c.net7dPct >= 0 ? '+' : ''}${c.net7dPct.toFixed(2)}% (${c.net7dMan >= 0 ? '+' : ''}${c.net7dMan.toFixed(1)}만)</span>
                            <span class="qhp-muted">APR ${c.apr.toFixed(0)}%</span>
                        </button>
                        ${c.livePx > 0 ? `<button type="button" class="qhp-combo-chip" style="padding:3px 7px;" data-qhp-calc-coin="KRW-${esc(c.sym)}" data-qhp-calc-name="${esc(c.name_ko)}" data-qhp-calc-px="${c.livePx}" title="1R 포지션 계산기로 전송">📐 1R</button>` : ''}
                    </span>
                `).join('')}
            </div>
        `;
    }

    function patchSubTabBodyOnly() {
        const d = state.data;
        if (!d) return;
        const oldStrip = document.getElementById('qhp-rev-fund-combo-strip');
        if (oldStrip) {
            const nextStripHtml = buildRevFundComboHtml(d);
            if (nextStripHtml) {
                const wrap = document.createElement('div');
                wrap.innerHTML = nextStripHtml.trim();
                const nextEl = wrap.firstElementChild;
                if (nextEl) oldStrip.replaceWith(nextEl);
            } else {
                // [v243 Z15] Remove stale reverse-kimp strip when live ticks eliminate all reverse-kimp opportunities
                oldStrip.remove();
            }
        }
        if (state.subTab === 'kimp') {
            const tb = document.getElementById('qhp-kimp-tbody');
            if (tb) tb.innerHTML = buildKimpTbodyHtml(d);
            const cnt = document.getElementById('qhp-kimp-count-lbl');
            if (cnt) {
                const fLen = getFilteredKimpRows(d).length;
                const totLen = Array.isArray(d.kimp_rows) ? d.kimp_rows.length : 0;
                cnt.textContent = `표시 ${fLen} / 전체 ${totLen}종목 (행 클릭 → 실시간 차트 · 기준 USDT ${fmtKrw(d.usdt_krw)})`;
            }
            // [v180 D-23] Re-apply live WS prices immediately after table filter/search rebuild
            updateWsStripDom();
        } else if (state.subTab === 'funding') {
            const tb = document.getElementById('qhp-fund-tbody');
            if (tb) tb.innerHTML = buildFundingTbodyHtml(d);
            const cnt = document.getElementById('qhp-fund-count-lbl');
            if (cnt) {
                const fLen = getFilteredFundingRows(d).length;
                const totLen = Array.isArray(d.funding_rows) ? d.funding_rows.length : 0;
                cnt.textContent = `표시 ${fLen} / 전체 ${totLen}종목 · 전 거래소 8시간 정규화(Bitget 1h/4h 보정)`;
            }
        }
    }

    function renderCryptoDesk() {
        const root = document.getElementById('qhp-crypto-desk-root');
        if (!root) return;
        const d = state.data;

        if (!d) {
            root.innerHTML = '<div class="qhp-card"><div class="qhp-loading">⏳ 업비트 · 빗썸 · OKX · Bybit · Gate · Bitget 실시간 크립토 데이터를 불러오는 중입니다...</div></div>';
            return;
        }

        const wsChipsHtml = WS_MARKETS.map(mk => {
            const sym = mk.split('-', 2)[1];
            return `
                <div class="qhp-ws-chip" data-ws-sym="${sym}" data-qh-chart-code="KRW-${sym}" style="cursor:pointer;" title="${sym} 실시간 코인 차트 열기">
                    <div class="qhp-ws-head"><strong>${sym}</strong><span class="qhp-ws-chg"></span></div>
                    <div class="qhp-ws-px">-</div>
                    ${sym === 'USDT' ? '<div class="qhp-ws-kp qhp-muted">기준 테더</div>' : '<div class="qhp-ws-kp qhp-muted">김프 계산 중</div>'}
                </div>
            `;
        }).join('');

        // [v218 Track C-4 / v242 S20] Top-3 Reverse Kimchi + Positive Funding Combo Strip
        const revFundComboHtml = buildRevFundComboHtml(d);

        const bodyHtml = state.subTab === 'funding'
            ? renderFundingSubTab(d)
            : (state.subTab === 'krw'
                ? renderKrwRadarSubTab(d)
                : (state.subTab === 'heatmap' ? renderCryptoHeatmapSubTab(d) : renderKimpSubTab(d)));

        const secUpd = (d && d.section_updated) || {};
        const secStale = (d && d.section_stale) || {};
        const kimpUpdTxt = secUpd.kimp || d.updated_at || '-';
        const fundUpdTxt = secUpd.funding || d.updated_at || '-';
        const isLiveSrc = String(state.sourceLabel || '').includes('LIVE');
        const kimpStatusTxt = secStale.kimp ? '직전유효 지연' : (isLiveSrc ? 'LIVE' : '캐시 스냅샷');
        const fundStatusTxt = secStale.funding ? '직전유효 지연' : (isLiveSrc ? 'LIVE' : '캐시 스냅샷');
        const wsBtc = state.wsPrices && state.wsPrices.BTC;
        const wsUsdt = state.wsPrices && state.wsPrices.USDT;
        const fmtKstClock = (ms) => {
            if (!Number.isFinite(Number(ms)) || Number(ms) <= 0) return '-';
            const dt = new Date(Number(ms) + 9 * 3600000);
            return `${dt.toISOString().slice(11, 19)} KST`;
        };
        const snapEpoch = (() => {
            const raw = String(kimpUpdTxt || '').replace(' KST', '').replace(' ', 'T');
            const p = raw ? Date.parse(`${raw}+09:00`) : NaN;
            return Number.isFinite(p) ? p : 0;
        })();
        const wsRefMs = (wsBtc && wsBtc.ts) || (wsUsdt && wsUsdt.ts) || 0;
        const gapSec = (wsRefMs > 0 && snapEpoch > 0) ? Math.max(0, Math.round((wsRefMs - snapEpoch) / 1000)) : null;
        const gapLabel = gapSec == null ? '-' : (gapSec >= 60 ? `${Math.floor(gapSec / 60)}분 ${gapSec % 60}초` : `${gapSec}초`);
        const prevProvOpen = !!(root.querySelector('#qhp-crypto-provenance') && root.querySelector('#qhp-crypto-provenance').open);

        root.innerHTML = `
            <section class="qhp-card" id="qhp-crypto-desk-card">
                <div class="qhp-card-head">
                    <div>
                        <h3 class="qhp-card-title">🪙 실시간 크립토 차익 데스크 (업비트 USDT 기준 김프 · 펀딩비 · 원화 경보)</h3>
                        <div class="qhp-card-sub">데이터 상태: <strong>${esc(state.sourceLabel)}</strong> · 100% 무료 공개 거래소 피드</div>
                    </div>
                    <div class="qhp-badges" id="qhp-crypto-ws-strip-head">
                        <button type="button" class="qhp-action-btn" id="qhp-crypto-refresh-btn">↻ 즉시 갱신</button>
                    </div>
                </div>

                <details class="qhp-prov-details" id="qhp-crypto-provenance"${prevProvOpen ? ' open' : ''}>
                    <summary class="qhp-prov-summary">🕒 시세 기준 시각 · 출처 상세 (김프 · 펀딩비 · WS/환율 시각차 · 추가 호출 0건)</summary>
                    <div class="qhp-prov-grid">
                        <div class="qhp-prov-item"><span class="qhp-prov-k">김치 프리미엄 (Upbit/Bithumb/OKX)</span><strong class="qhp-prov-v">${esc(kimpStatusTxt)} · ${esc(kimpUpdTxt)}</strong></div>
                        <div class="qhp-prov-item"><span class="qhp-prov-k">선물 펀딩비 (Hyperliquid/Bybit · Gate · Bitget 8h)</span><strong class="qhp-prov-v">${esc(fundStatusTxt)} · ${esc(fundUpdTxt)}</strong></div>
                        <div class="qhp-prov-item"><span class="qhp-prov-k">실시간 WS 체결 · 스냅샷/환율 시각차</span><strong class="qhp-prov-v" id="qhp-prov-ws-clock">${wsRefMs > 0 ? `WS ${fmtKstClock(wsRefMs)}` : 'WS 대기'} · Δ ${esc(gapLabel)}</strong></div>
                    </div>
                </details>

                <div class="qhp-ws-strip" id="qhp-crypto-ws-strip">
                    <div class="qhp-ws-status-row">
                        <span class="qhp-pill-badge is-info" id="qhp-ws-status">연결 준비 중...</span>
                        <span class="qhp-pill-badge is-ok" id="qhp-pill-usdt">업비트 USDT: ${fmtKrw(d.usdt_krw)}</span>
                        <span class="qhp-pill-badge is-info" id="qhp-pill-btc-kimp">BTC 김프: ${d.btc_kimp != null ? (d.btc_kimp >= 0 ? '+' : '') + d.btc_kimp.toFixed(2) + '%' : '-'}</span>
                        <span class="qhp-pill-badge is-info" id="qhp-pill-top20-kimp">TOP20 평균 김프: ${d.avg_kimp_top20 != null ? (d.avg_kimp_top20 >= 0 ? '+' : '') + d.avg_kimp_top20.toFixed(2) + '%' : '-'}</span>
                        <span class="qhp-pill-badge is-info" id="qhp-funding-countdown" title="글로벌 선물 거래소 8시간 펀딩비 정산 시각(UTC 00/08/16h · KST 09/17/01h)">${esc(formatNextFundingCountdown())}</span>
                    </div>
                    <div class="qhp-ws-grid">${wsChipsHtml}</div>
                </div>

                ${revFundComboHtml}

                <div class="qhp-kimp-alert-bar" id="qhp-kimp-alert-bar">
                    <strong style="white-space:nowrap;">🔔 로컬 김프 알림:</strong>
                    <select id="qhp-ka-sym" class="qhp-inp" style="width:auto;min-width:74px;padding:3px 6px;" aria-label="알림 코인">
                        <option value="BTC">BTC</option><option value="ETH">ETH</option><option value="XRP">XRP</option><option value="SOL">SOL</option><option value="DOGE">DOGE</option>
                    </select>
                    <select id="qhp-ka-op" class="qhp-inp" style="width:auto;padding:3px 6px;" aria-label="알림 조건">
                        <option value=">=">≥ 이상</option><option value="<=">≤ 이하</option>
                    </select>
                    <input type="number" id="qhp-ka-val" class="qhp-inp" step="0.1" value="3.0" style="width:74px;padding:3px 6px;" aria-label="목표 김프 퍼센트">
                    <span>%</span>
                    <button type="button" class="qhp-action-btn" id="qhp-ka-add-btn">+ 알림 추가</button>
                    <div id="qhp-kimp-alert-pills" style="display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center;"></div>
                </div>

                <div class="qhp-seg-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected="${state.subTab === 'kimp' ? 'true' : 'false'}" class="qhp-seg-btn${state.subTab === 'kimp' ? ' active' : ''}" data-cd-tab="kimp">🇰🇷 김치 프리미엄 (${(d.counts && d.counts.kimp) || 0})</button>
                    <button type="button" role="tab" aria-selected="${state.subTab === 'funding' ? 'true' : 'false'}" class="qhp-seg-btn${state.subTab === 'funding' ? ' active' : ''}" data-cd-tab="funding">⚡ 펀딩비 차익 (${(d.counts && d.counts.funding) || 0})</button>
                    <button type="button" role="tab" aria-selected="${state.subTab === 'krw' ? 'true' : 'false'}" class="qhp-seg-btn${state.subTab === 'krw' ? ' active' : ''}" data-cd-tab="krw">🚨 원화 마켓 경보 (${(d.counts && d.counts.cautions) || 0})</button>
                    <button type="button" role="tab" aria-selected="${state.subTab === 'heatmap' ? 'true' : 'false'}" class="qhp-seg-btn${state.subTab === 'heatmap' ? ' active' : ''}" data-cd-tab="heatmap">🗺️ 크립토 히트맵</button>
                </div>

                <div id="qhp-crypto-subbody">${bodyHtml}</div>
            </section>
        `;

        updateWsStripDom();
        renderKimpAlertsPills();
        if (d && Array.isArray(d.kimp_rows)) {
            const snapTs = (() => {
                const raw = String(d.updated_at || '').replace(' KST', '').replace(' ', 'T');
                const parsed = raw ? Date.parse(`${raw}+09:00`) : NaN;
                return Number.isFinite(parsed) ? parsed : 1;
            })();
            d.kimp_rows.forEach(r => {
                if (!r || !r.symbol || r.kimp_pct == null) return;
                const sym = String(r.symbol).toUpperCase();
                // [v176 D-19] Never overwrite newer live WS observation with older snapshot row
                if (state.wsPrices && state.wsPrices[sym] && state.wsPrices[sym].price > 0) return;
                evaluateKimpAlerts(sym, getEffectiveKimpVal(r), snapTs);
            });
        }

        const kaAddBtn = root.querySelector('#qhp-ka-add-btn');
        if (kaAddBtn) {
            kaAddBtn.addEventListener('click', () => {
                const sym = String((root.querySelector('#qhp-ka-sym') || {}).value || 'BTC').toUpperCase();
                const op = (root.querySelector('#qhp-ka-op') || {}).value === '<=' ? '<=' : '>=';
                const valInp = root.querySelector('#qhp-ka-val');
                const rawStr = String((valInp && valInp.value) || '').trim();
                // [v176 D-25] Reject empty input before Number() coercion (explicit 0 and negative values remain valid)
                if (!rawStr) {
                    showKimpAlertToast('⚠️ 목표 김프(%) 숫자를 입력해 주세요. (예: 3.0 또는 0 또는 -1.5)');
                    if (valInp) valInp.focus();
                    return;
                }
                const val = Number(rawStr);
                if (!Number.isFinite(val)) {
                    showKimpAlertToast('⚠️ 올바른 숫자를 입력해 주세요.');
                    if (valInp) valInp.focus();
                    return;
                }
                const list = loadKimpAlerts();
                // [v176 D-26] Enforce 8-alert cap transparently instead of silently dropping the 9th item
                if (list.length >= 8) {
                    showKimpAlertToast('⚠️ 김프 알림은 최대 8개까지 등록할 수 있습니다. 기존 알림을 하나 삭제 후 추가해 주세요.');
                    return;
                }
                list.push({ id: `${sym}_${op}_${val}_${Date.now()}`, sym, op, targetPct: Number(val.toFixed(2)), triggered: false });
                if (!saveKimpAlerts(list)) {
                    showKimpAlertToast('⚠️ 브라우저 저장소 용량 부족으로 알림을 저장하지 못했습니다.');
                    return;
                }
                renderKimpAlertsPills();
                // [v179 U-04] Immediately evaluate the newly added alert against live WS or cached Kimchi Premium
                try {
                    const liveSym = state.wsPrices && state.wsPrices[sym];
                    const usdtNow = (state.wsPrices && state.wsPrices.USDT && state.wsPrices.USDT.price > 0)
                        ? state.wsPrices.USDT.price
                        : Number((state.data && state.data.usdt_krw) || 0);
                    const rowHit = (state.data && Array.isArray(state.data.kimp_rows))
                        ? state.data.kimp_rows.find(r => r && String(r.symbol || '').toUpperCase() === sym)
                        : null;
                    const curKimp = rowHit ? getEffectiveKimpVal(rowHit) : null;
                    if (curKimp != null && Number.isFinite(curKimp)) {
                        const obsTs = (liveSym && liveSym.ts) ? liveSym.ts : 0;
                        evaluateKimpAlerts(sym, curKimp, obsTs);
                    }
                } catch (e) {}
            });
        }

        const refBtn = root.querySelector('#qhp-crypto-refresh-btn');
        if (refBtn) refBtn.addEventListener('click', () => loadCryptoDeskData(true));

        root.querySelectorAll('[data-cd-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.subTab = btn.getAttribute('data-cd-tab') || 'kimp';
                renderCryptoDesk();
            });
        });

        bindSubTabControls(root);
    }

    function bindSubTabControls(root) {
        const kimpInp = root.querySelector('#qhp-kimp-search');
        if (kimpInp) {
            kimpInp.addEventListener('input', () => {
                state.kimpQuery = kimpInp.value;
                patchSubTabBodyOnly();
            });
        }
        const netToggle = root.querySelector('#qhp-net-kimp-toggle');
        if (netToggle) netToggle.addEventListener('change', () => { state.netKimpMode = !!netToggle.checked; renderCryptoDesk(); });
        const rev = root.querySelector('#qhp-kimp-rev');
        if (rev) rev.addEventListener('change', () => { state.onlyReverse = !!rev.checked; patchSubTabBodyOnly(); });
        const caut = root.querySelector('#qhp-kimp-caut');
        if (caut) caut.addEventListener('change', () => { state.onlyCaution = !!caut.checked; patchSubTabBodyOnly(); });

        const fInp = root.querySelector('#qhp-fund-search');
        if (fInp) {
            fInp.addEventListener('input', () => {
                state.fundingQuery = fInp.value;
                patchSubTabBodyOnly();
            });
        }
        const fKrw = root.querySelector('#qhp-fund-krw');
        if (fKrw) fKrw.addEventListener('change', () => { state.onlyInKrw = !!fKrw.checked; patchSubTabBodyOnly(); });
        const fCombo = root.querySelector('#qhp-fund-rev-combo');
        if (fCombo) fCombo.addEventListener('change', () => { state.onlyRevFundCombo = !!fCombo.checked; patchSubTabBodyOnly(); });
        const fBe24 = root.querySelector('#qhp-fund-be24h');
        if (fBe24) fBe24.addEventListener('change', () => { state.onlyFastBreakeven24h = !!fBe24.checked; patchSubTabBodyOnly(); });
        root.querySelectorAll('[data-fund-fee-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                const v = Number(btn.getAttribute('data-fund-fee-preset'));
                if (Number.isFinite(v)) {
                    state.fundFeeRtPct = v;
                    try { localStorage.setItem(FUND_FEE_LS_KEY, String(v)); } catch (e) {}
                    renderCryptoDesk();
                }
            });
        });
        const fFee = root.querySelector('#qhp-fund-fee-inp');
        if (fFee) {
            const onFeeUpdate = () => {
                const raw = String(fFee.value || '').trim();
                if (raw === '') return;
                const v = Number(raw);
                if (Number.isFinite(v) && v >= 0 && v <= 5) {
                    state.fundFeeRtPct = v;
                    try { localStorage.setItem(FUND_FEE_LS_KEY, String(v)); } catch (e) {}
                    root.querySelectorAll('[data-fund-fee-preset]').forEach(b => {
                        const pv = Number(b.getAttribute('data-fund-fee-preset'));
                        b.classList.toggle('is-active', Number.isFinite(pv) && Math.abs(pv - v) < 1e-6);
                    });
                    patchSubTabBodyOnly();
                }
            };
            fFee.addEventListener('change', onFeeUpdate);
            fFee.addEventListener('input', onFeeUpdate);
        }
        const fCap = root.querySelector('#qhp-fund-cap-inp');
        if (fCap) {
            const syncCapPresets = (val) => {
                root.querySelectorAll('[data-fund-cap-preset]').forEach(b => {
                    b.classList.toggle('is-active', Number(b.getAttribute('data-fund-cap-preset')) === val);
                });
            };
            const applyCapVal = (rawVal, clampInput) => {
                const trimmed = String(rawVal == null ? '' : rawVal).trim();
                if (!trimmed) {
                    if (!clampInput) return;
                    const fallbackCap = (Number.isFinite(Number(state.fundCapMan)) && Number(state.fundCapMan) >= 10) ? Math.round(Number(state.fundCapMan)) : 1000;
                    fCap.value = String(fallbackCap);
                    return;
                }
                let v = Number(trimmed);
                if (!Number.isFinite(v)) {
                    if (!clampInput) return;
                    v = (Number.isFinite(Number(state.fundCapMan)) && Number(state.fundCapMan) >= 10) ? Math.round(Number(state.fundCapMan)) : 1000;
                }
                if (clampInput) {
                    v = Math.max(10, Math.min(1000000, Math.round(v)));
                    fCap.value = String(v);
                }
                if (v >= 10 && v <= 1000000) {
                    state.fundCapMan = v;
                    try { localStorage.setItem('dajavata_crypto_fund_cap_v1', String(v)); } catch (e) {}
                    syncCapPresets(v);
                    patchSubTabBodyOnly();
                }
            };
            fCap.addEventListener('change', () => applyCapVal(fCap.value, true));
            fCap.addEventListener('blur', () => applyCapVal(fCap.value, true));
            fCap.addEventListener('input', () => applyCapVal(fCap.value, false));
            root.querySelectorAll('[data-fund-cap-preset]').forEach(btn => {
                btn.addEventListener('click', () => applyCapVal(btn.getAttribute('data-fund-cap-preset'), true));
            });
        }

        root.querySelectorAll('[data-kimp-sort]').forEach(th => {
            th.addEventListener('click', () => {
                const k = th.getAttribute('data-kimp-sort');
                if (state.kimpSortKey === k) state.kimpSortDir = state.kimpSortDir === 'desc' ? 'asc' : 'desc';
                else { state.kimpSortKey = k; state.kimpSortDir = 'desc'; }
                renderCryptoDesk();
            });
        });
        root.querySelectorAll('[data-cd-hm-metric]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.heatmapMetric = btn.getAttribute('data-cd-hm-metric') === 'kimp' ? 'kimp' : 'chg';
                renderCryptoDesk();
            });
        });
        root.querySelectorAll('#qhp-crypto-heatmap-board [data-tvtm-code]').forEach(tile => {
            tile.addEventListener('click', () => {
                const code = tile.getAttribute('data-tvtm-code');
                const name = tile.getAttribute('data-tvtm-name') || code;
                if (code && typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(code, name);
                } else if (code && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                    if (typeof window.ChartScanner.show === 'function') window.ChartScanner.show();
                    window.ChartScanner.selectStock(code, name);
                }
            });
        });
        // [v240 UP-06] 1-click Crypto Desk -> 1R Calculator & Watchlist buttons (delegated on root)
        if (!root.dataset.qhpCoinActBound) {
            root.dataset.qhpCoinActBound = '1';
            root.addEventListener('click', (ev) => {
                const calcEl = ev.target && ev.target.closest ? ev.target.closest('[data-qhp-calc-coin]') : null;
                if (calcEl) {
                    ev.stopPropagation();
                    const code = calcEl.getAttribute('data-qhp-calc-coin') || '';
                    const name = calcEl.getAttribute('data-qhp-calc-name') || code;
                    const px = Number(calcEl.getAttribute('data-qhp-calc-px') || 0);
                    const rnd = (v) => (typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, { code, isCryptoKrw: true }) : v);
                    if (code && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        window.TraderRoom.navigate('trader-calc', {
                            isExternalHandoff: true,
                            assetType: 'crypto_krw',
                            code,
                            symbol: code,
                            stockName: name,
                            entryPrice: px > 0 ? rnd(px) : undefined,
                            stopPrice: px > 0 ? rnd(px * 0.96) : undefined,
                            targetPrice: px > 0 ? rnd(px * 1.08) : undefined
                        });
                    }
                    return;
                }
                const wlEl = ev.target && ev.target.closest ? ev.target.closest('[data-qhp-wl-coin]') : null;
                if (wlEl) {
                    ev.stopPropagation();
                    const code = wlEl.getAttribute('data-qhp-wl-coin') || '';
                    const name = wlEl.getAttribute('data-qhp-wl-name') || code;
                    const px = Number(wlEl.getAttribute('data-qhp-wl-px') || 0);
                    if (code && window.DajavataPro && typeof window.DajavataPro.toggleWatchlist === 'function') {
                        window.DajavataPro.toggleWatchlist({ code, name, current_price: px, market: 'UPBIT' });
                    }
                }
            });
        }
        root.querySelectorAll('[data-fund-sort]').forEach(th => {
            th.addEventListener('click', () => {
                const k = th.getAttribute('data-fund-sort');
                if (state.fundSortKey === k) state.fundSortDir = state.fundSortDir === 'desc' ? 'asc' : 'desc';
                else { state.fundSortKey = k; state.fundSortDir = (k === 'be_intervals') ? 'asc' : 'desc'; }
                renderCryptoDesk();
            });
        });
    }

    function activateCryptoDesk() {
        state.active = true;
        renderCryptoDesk();
        loadCryptoDeskData(false);
        connectUpbitWs();
        startPolling();
        startFundingCountdown();
    }

    window.addEventListener('dajavata:quant-rendered', (ev) => {
        const tab = ev && ev.detail && ev.detail.tab;
        if (tab === 'quant-crypto-desk') {
            activateCryptoDesk();
        } else if (state.active) {
            deactivateCryptoDesk();
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            closeUpbitWs();
            stopFundingCountdown();
        } else if (state.active && isDeskVisible()) {
            connectUpbitWs();
            startFundingCountdown();
        }
    });

    // Cleanly tear down WebSocket when navigating away from Quant Hub
    window.addEventListener('dajavata:quant-hidden', deactivateCryptoDesk);
    window.addEventListener('beforeunload', deactivateCryptoDesk);
    // [v239 F20] Re-render Crypto Heatmap on theme/global-color-flip toggle when visible
    const _reRenderCryptoTheme = () => {
        if (state.active && isDeskVisible()) renderCryptoDesk();
    };
    window.addEventListener('dajavata:theme-changed', _reRenderCryptoTheme);
    window.addEventListener('dajavata:candle-colors-changed', _reRenderCryptoTheme);

    window.CryptoDeskV170 = {
        refresh: () => loadCryptoDeskData(true),
        deactivate: deactivateCryptoDesk,
        getState: () => ({ ...state, wsConn: undefined })
    };

    // [v174 P0-06] Self-bootstrap if quant_hub.js already rendered #qhp-crypto-desk-root before this script finished loading
    if (document.getElementById('qhp-crypto-desk-root')) {
        activateCryptoDesk();
    }
})();
