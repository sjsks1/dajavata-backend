/* ==========================================================================
   DAJAVATA v170 Real-Time Crypto Arbitrage Desk (crypto_desk_v170.js)
   - CS-11: Live Upbit USDT-Based Kimchi Premium + 3-Exchange Funding Arb
            + KRW Market Caution/Surge Radar + Sub-Second Upbit WebSocket Strip
   - Zero Paid APIs, Zero PII, Clean WS/Timer Teardown on Tab Leave
   ========================================================================== */
(function () {
    'use strict';

    const WS_MARKETS = ['KRW-BTC', 'KRW-ETH', 'KRW-XRP', 'KRW-SOL', 'KRW-DOGE', 'KRW-USDT'];

    const state = {
        active: false,
        subTab: 'kimp', // 'kimp' | 'funding' | 'krw'
        data: null,
        loading: false,
        sourceLabel: '스냅샷 로딩 중',
        kimpQuery: '',
        onlyReverse: false,
        onlyCaution: false,
        fundingQuery: '',
        onlyInKrw: false,
        wsConn: null,
        wsConnected: false,
        wsPrices: {}, // { BTC: { price, chg }, ... }
        pollTimer: null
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

    function fmtKrw(v) {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (n >= 1000) return `${Math.round(n).toLocaleString('ko-KR')}원`;
        if (n >= 100) return `${n.toFixed(1)}원`;
        return `${n.toFixed(2)}원`;
    }

    function fmtUsdt(v) {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (n >= 100) return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if (n >= 1) return `$${n.toFixed(3)}`;
        return `$${n.toFixed(5)}`;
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
        if (state.wsConn) {
            try { state.wsConn.onclose = null; state.wsConn.close(); } catch (e) {}
            state.wsConn = null;
        }
    }

    function connectUpbitWs() {
        if (!state.active || state.wsConn || typeof WebSocket === 'undefined') return;
        try {
            const ws = new WebSocket('wss://api.upbit.com/websocket/v1');
            ws.binaryType = 'arraybuffer';
            state.wsConn = ws;

            ws.onopen = () => {
                if (!state.active) {
                    closeUpbitWs();
                    return;
                }
                state.wsConnected = true;
                try {
                    ws.send(JSON.stringify([
                        { ticket: 'dajavata-crypto-desk' },
                        { type: 'ticker', codes: WS_MARKETS, isOnlyRealtime: false }
                    ]));
                } catch (e) {}
                updateWsStripDom();
            };

            ws.onmessage = (ev) => {
                if (!state.active) return;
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
                    state.wsPrices[sym] = {
                        price: px,
                        chg: Number.isFinite(chg) ? chg : 0,
                        dir: (prev && px !== prev) ? (px > prev ? 'up' : 'down') : ''
                    };
                    if (sym === 'USDT' && state.data) {
                        state.data.usdt_krw = px;
                    }
                    updateWsStripDom();
                } catch (e) {}
            };

            ws.onerror = () => {
                state.wsConnected = false;
                updateWsStripDom();
            };
            ws.onclose = () => {
                state.wsConn = null;
                state.wsConnected = false;
                updateWsStripDom();
            };
        } catch (e) {
            state.wsConnected = false;
        }
    }

    function updateWsStripDom() {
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

        WS_MARKETS.forEach(mk => {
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
                    pxEl.classList.remove('cwp-flash-up', 'cwp-flash-down');
                    void pxEl.offsetWidth;
                    pxEl.classList.add(live.dir === 'up' ? 'cwp-flash-up' : 'cwp-flash-down');
                }
            }
            if (chgEl && chg != null && Number.isFinite(chg)) {
                chgEl.innerHTML = fmtSignedPct(chg, 2);
            }
            if (kpEl && sym !== 'USDT') {
                const gPx = findGlobal(sym);
                if (px > 0 && gPx > 0 && usdtLive > 0) {
                    const liveKimp = (px / (gPx * usdtLive) - 1) * 100;
                    kpEl.innerHTML = `김프 ${fmtSignedPct(liveKimp, 2)}`;
                }
            }
        });
    }

    // ---------- Data Fetching (Static Snapshot Instant -> Live API Refresh) ----------
    async function loadCryptoDeskData(forceLive) {
        if (state.loading && !forceLive) return;
        state.loading = true;
        if (!state.data) {
            try {
                const rSnap = await fetch('data/crypto_desk_cache.json', { cache: 'default' });
                if (rSnap.ok) {
                    const snap = await rSnap.json();
                    if (snap && Array.isArray(snap.kimp_rows)) {
                        state.data = snap;
                        state.sourceLabel = `캐시 스냅샷 (${snap.updated_at || '-'})`;
                        renderCryptoDesk();
                    }
                }
            } catch (e) {}
        }

        try {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 16000);
            const res = await fetch(`${getApiHost()}/api/crypto/desk`, { signal: ctrl.signal });
            clearTimeout(tid);
            if (res.ok) {
                const live = await res.json();
                if (live && Array.isArray(live.kimp_rows)) {
                    state.data = live;
                    state.sourceLabel = `실시간 LIVE (${live.updated_at || '-'})`;
                }
            }
        } catch (e) {
            if (!state.data) state.sourceLabel = '실시간 서버 대기 중 (새로고침 재시도)';
        } finally {
            state.loading = false;
            if (state.active) renderCryptoDesk();
        }
    }

    function startPolling() {
        stopPolling();
        state.pollTimer = setInterval(() => {
            if (!document.hidden && state.active) {
                loadCryptoDeskData(false);
            }
        }, 20000);
    }

    function stopPolling() {
        if (state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
        }
    }

    function deactivateCryptoDesk() {
        state.active = false;
        closeUpbitWs();
        stopPolling();
    }

    // ---------- Rendering ----------
    function renderKimpSubTab(d) {
        const rows = Array.isArray(d.kimp_rows) ? d.kimp_rows : [];
        const q = state.kimpQuery.trim().toLowerCase();
        const filtered = rows.filter(r => {
            if (state.onlyReverse && !(Number(r.kimp_pct) < 0)) return false;
            if (state.onlyCaution && (!Array.isArray(r.cautions) || !r.cautions.length)) return false;
            if (q && !String(r.symbol).toLowerCase().includes(q) && !String(r.name_ko || '').toLowerCase().includes(q)) return false;
            return true;
        });

        return `
            <div class="qhp-crypto-toolbar">
                <input type="text" class="qhp-inp" id="qhp-kimp-search" value="${esc(state.kimpQuery)}" placeholder="코인 검색 (예: BTC, 이더리움, SOL)..." aria-label="김프 코인 검색">
                <label class="qhp-chk"><input type="checkbox" id="qhp-kimp-rev"${state.onlyReverse ? ' checked' : ''}>❄️ 역프만 보기 (&lt;0%)</label>
                <label class="qhp-chk"><input type="checkbox" id="qhp-kimp-caut"${state.onlyCaution ? ' checked' : ''}>🚨 유의·급등 경보만</label>
                <span class="qhp-muted" style="margin-left:auto; font-size:12px;">표시 ${filtered.length} / 전체 ${rows.length}종목 (기준: 업비트 USDT ${fmtKrw(d.usdt_krw)})</span>
            </div>
            <div class="qhp-table-wrap">
                <table class="qhp-table">
                    <thead>
                        <tr>
                            <th>코인</th>
                            <th>업비트 원화</th>
                            <th>빗썸 원화 (괴리)</th>
                            <th>글로벌 USDT</th>
                            <th>실질 김프</th>
                            <th>24h 등락</th>
                            <th>24h 거래대금</th>
                            <th>경보</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filtered.slice(0, 70).map(r => `
                            <tr>
                                <td><strong>${esc(r.symbol)}</strong> <span class="qhp-muted">${esc(r.name_ko || '')}</span></td>
                                <td><strong>${fmtKrw(r.upbit_krw)}</strong></td>
                                <td>${r.bithumb_krw ? `${fmtKrw(r.bithumb_krw)} <span class="qhp-muted">(${r.bithumb_gap_pct >= 0 ? '+' : ''}${r.bithumb_gap_pct}%)</span>` : '<span class="qhp-muted">-</span>'}</td>
                                <td>${fmtUsdt(r.global_usdt)}</td>
                                <td><strong>${fmtSignedPct(r.kimp_pct, 2)}</strong></td>
                                <td>${fmtSignedPct(r.chg_24h, 2)}</td>
                                <td>${Number(r.vol_24h_eok || 0).toLocaleString('ko-KR')}억</td>
                                <td>${(r.cautions || []).map(c => `<span class="qhp-caut-tag">${esc(c)}</span>`).join(' ') || '<span class="qhp-muted">-</span>'}</td>
                            </tr>
                        `).join('') || '<tr><td colspan="8" style="text-align:center; padding:18px;" class="qhp-muted">조건에 맞는 코인이 없습니다.</td></tr>'}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderFundingSubTab(d) {
        const rows = Array.isArray(d.funding_rows) ? d.funding_rows : [];
        const q = state.fundingQuery.trim().toLowerCase();
        const filtered = rows.filter(r => {
            if (state.onlyInKrw && !r.in_krw) return false;
            if (q && !String(r.symbol).toLowerCase().includes(q)) return false;
            return true;
        });

        return `
            <div class="qhp-crypto-toolbar">
                <input type="text" class="qhp-inp" id="qhp-fund-search" value="${esc(state.fundingQuery)}" placeholder="선물 심볼 검색 (예: BTC, SOL, SUI)..." aria-label="펀딩비 심볼 검색">
                <label class="qhp-chk"><input type="checkbox" id="qhp-fund-krw"${state.onlyInKrw ? ' checked' : ''}>🇰🇷 업비트 원화 상장 코인만</label>
                <span class="qhp-muted" style="margin-left:auto; font-size:12px;">전 거래소 8시간 정규화 기준 · 연환산 APR = 8h 스프레드 × 3 × 365</span>
            </div>
            <div class="qhp-table-wrap">
                <table class="qhp-table">
                    <thead>
                        <tr>
                            <th>심볼</th>
                            <th>Bybit (8h)</th>
                            <th>Gate (8h)</th>
                            <th>Bitget (8h)</th>
                            <th>8h 차익 스프레드</th>
                            <th>연환산 APR</th>
                            <th>차익 매매 방향</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filtered.slice(0, 50).map(r => `
                            <tr>
                                <td><strong>${esc(r.symbol)}</strong>${r.in_krw ? ' <span class="qhp-fx-tag">KRW</span>' : ''}</td>
                                <td>${fmtFundingRate(r.bybit_8h)}</td>
                                <td>${fmtFundingRate(r.gate_8h)}</td>
                                <td>${fmtFundingRate(r.bitget_8h)}</td>
                                <td><strong class="qhp-up">+${Number(r.spread_8h_pct || 0).toFixed(4)}%</strong></td>
                                <td><strong>${Number(r.spread_apr_pct || 0).toFixed(1)}%</strong></td>
                                <td><span class="qhp-arb-leg">숏 ${esc(r.short_ex)} / 롱 ${esc(r.long_ex)}</span></td>
                            </tr>
                        `).join('') || '<tr><td colspan="7" style="text-align:center; padding:18px;" class="qhp-muted">조건에 맞는 펀딩비 차익 종목이 없습니다.</td></tr>'}
                    </tbody>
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
                            <div class="qhp-krw-item">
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
                    <h4 class="qhp-krw-title">🔥 24h 원화 급등률 TOP 12</h4>
                    <div class="qhp-krw-list">
                        ${gainers.map(r => `
                            <div class="qhp-krw-item">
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
                            <div class="qhp-krw-item">
                                <div><strong>${esc(r.symbol)}</strong> <span class="qhp-muted">${esc(r.name_ko)}</span></div>
                                <div style="text-align:right;"><strong>${Number(r.vol_24h_eok || 0).toLocaleString('ko-KR')}억</strong> · ${fmtSignedPct(r.chg_24h, 2)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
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
                <div class="qhp-ws-chip" data-ws-sym="${sym}">
                    <div class="qhp-ws-head"><strong>${sym}</strong><span class="qhp-ws-chg"></span></div>
                    <div class="qhp-ws-px">-</div>
                    ${sym === 'USDT' ? '<div class="qhp-ws-kp qhp-muted">기준 테더</div>' : '<div class="qhp-ws-kp qhp-muted">김프 계산 중</div>'}
                </div>
            `;
        }).join('');

        const bodyHtml = state.subTab === 'funding'
            ? renderFundingSubTab(d)
            : (state.subTab === 'krw' ? renderKrwRadarSubTab(d) : renderKimpSubTab(d));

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

                <div class="qhp-ws-strip" id="qhp-crypto-ws-strip">
                    <div class="qhp-ws-status-row">
                        <span class="qhp-pill-badge is-info" id="qhp-ws-status">연결 준비 중...</span>
                        <span class="qhp-pill-badge is-ok">업비트 USDT: ${fmtKrw(d.usdt_krw)}</span>
                        <span class="qhp-pill-badge is-info">BTC 김프: ${d.btc_kimp != null ? (d.btc_kimp >= 0 ? '+' : '') + d.btc_kimp.toFixed(2) + '%' : '-'}</span>
                        <span class="qhp-pill-badge is-info">TOP20 평균 김프: ${d.avg_kimp_top20 != null ? (d.avg_kimp_top20 >= 0 ? '+' : '') + d.avg_kimp_top20.toFixed(2) + '%' : '-'}</span>
                    </div>
                    <div class="qhp-ws-grid">${wsChipsHtml}</div>
                </div>

                <div class="qhp-seg-tabs" role="tablist">
                    <button type="button" class="qhp-seg-btn${state.subTab === 'kimp' ? ' active' : ''}" data-cd-tab="kimp">🇰🇷 김치 프리미엄 (${(d.counts && d.counts.kimp) || 0})</button>
                    <button type="button" class="qhp-seg-btn${state.subTab === 'funding' ? ' active' : ''}" data-cd-tab="funding">⚡ 펀딩비 차익 (${(d.counts && d.counts.funding) || 0})</button>
                    <button type="button" class="qhp-seg-btn${state.subTab === 'krw' ? ' active' : ''}" data-cd-tab="krw">🚨 원화 마켓 경보 (${(d.counts && d.counts.cautions) || 0})</button>
                </div>

                <div id="qhp-crypto-subbody">${bodyHtml}</div>
            </section>
        `;

        updateWsStripDom();

        const refBtn = root.querySelector('#qhp-crypto-refresh-btn');
        if (refBtn) refBtn.addEventListener('click', () => loadCryptoDeskData(true));

        root.querySelectorAll('[data-cd-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.subTab = btn.getAttribute('data-cd-tab') || 'kimp';
                renderCryptoDesk();
            });
        });

        const kimpInp = root.querySelector('#qhp-kimp-search');
        if (kimpInp) {
            kimpInp.addEventListener('input', () => {
                state.kimpQuery = kimpInp.value;
                const sb = document.getElementById('qhp-crypto-subbody');
                if (sb) sb.innerHTML = renderKimpSubTab(d);
                rebindSubInputs(d);
            });
        }
        rebindSubInputs(d);
    }

    function rebindSubInputs(d) {
        const rev = document.getElementById('qhp-kimp-rev');
        if (rev) rev.onchange = () => { state.onlyReverse = !!rev.checked; renderCryptoDesk(); };
        const caut = document.getElementById('qhp-kimp-caut');
        if (caut) caut.onchange = () => { state.onlyCaution = !!caut.checked; renderCryptoDesk(); };
        const fInp = document.getElementById('qhp-fund-search');
        if (fInp) {
            fInp.oninput = () => {
                state.fundingQuery = fInp.value;
                const sb = document.getElementById('qhp-crypto-subbody');
                if (sb) sb.innerHTML = renderFundingSubTab(d);
                rebindSubInputs(d);
            };
        }
        const fKrw = document.getElementById('qhp-fund-krw');
        if (fKrw) fKrw.onchange = () => { state.onlyInKrw = !!fKrw.checked; renderCryptoDesk(); };
    }

    window.addEventListener('dajavata:quant-rendered', (ev) => {
        const tab = ev && ev.detail && ev.detail.tab;
        if (tab === 'quant-crypto-desk') {
            state.active = true;
            renderCryptoDesk();
            loadCryptoDeskData(false);
            connectUpbitWs();
            startPolling();
        } else if (state.active) {
            deactivateCryptoDesk();
        }
    });

    // Cleanly tear down WebSocket when navigating away from Quant Hub
    window.addEventListener('dajavata:quant-hidden', deactivateCryptoDesk);
    window.addEventListener('beforeunload', deactivateCryptoDesk);

    window.CryptoDeskV170 = {
        refresh: () => loadCryptoDeskData(true),
        deactivate: deactivateCryptoDesk,
        getState: () => ({ ...state, wsConn: undefined })
    };
})();
