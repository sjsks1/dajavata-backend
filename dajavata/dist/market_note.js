/* =========================================================================
   DAJAVATA 전업 트레이더 증시노트 (Market Note Pro) — window.MarketNote
   7대 실전 모듈:
   1. 야간선물·반도체 상관 보드  2. 공포·탐욕 & 20일 ADR  3. 보호예수 해제(SEIBro)
   4. 공모주 청약(유통·공모규모) 5. 시장 밸류에이션 & 자금추이
   6. 관세청 수출입 무역통계     7. 익일 코스피 롱/숏 투표 & 거꾸로 차트
   ========================================================================= */
(function () {
    'use strict';

    const API_BASE = (window.DAJAVATA_API_BASE || 'https://dajavata-backend.onrender.com').replace(/\/$/, '');
    const OWNER_SECRET_KEY = 'dajavata_owner_secret_v1';
    const LOCAL_VOTE_CACHE_KEY = 'dajavata_long_short_local_v1';

    const state = {
        activeTab: 'overnight', // overnight | sentiment | lockup | ipo | valuation | customs | vote
        data: null,
        loading: false,
        lockupQuery: '',
        lockupRiskOnly: false,
        ipoQuery: '',
        ipoStatus: 'all',
        ipoHideSpac: true,
        valMarket: 'kospi', // kospi | kosdaq
        valMetric: 'pbr',   // pbr | per | marcapJo
        voteData: null,
        voteSubmitting: false,
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getOwnerSecret() {
        try {
            let s = localStorage.getItem(OWNER_SECRET_KEY);
            if (!s || s.length < 16) {
                const arr = new Uint8Array(24);
                (window.crypto || window.msCrypto).getRandomValues(arr);
                s = Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
                localStorage.setItem(OWNER_SECRET_KEY, s);
            }
            return s;
        } catch (e) {
            return '';
        }
    }

    function fmtNum(v, digits = 0) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '-';
        return n.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    }

    function chgClass(v) {
        const n = Number(v) || 0;
        return n > 0 ? 'mn-chg-up' : (n < 0 ? 'mn-chg-down' : 'mn-chg-flat');
    }

    function fmtChg(v) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '0.00%';
        return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
    }

    function parseTsKey(str) {
        return String(str || '').replace(/\D/g, '').slice(0, 14) || '0';
    }

    async function loadMarketNoteData(force = false) {
        if (state.data && !force) return state.data;
        state.loading = true;
        const t = Date.now();
        const urls = [
            `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/market_note_cache.json?t=${t}`,
            `data/market_note_cache.json?t=${t}`,
        ];
        let best = state.data;
        let bestTs = parseTsKey(best && best.updated_at);

        await Promise.all(urls.map(async (u) => {
            try {
                const ctrl = new AbortController();
                const tm = setTimeout(() => ctrl.abort(), 6000);
                const r = await fetch(u, { signal: ctrl.signal, cache: 'no-store' });
                clearTimeout(tm);
                if (!r.ok) return;
                const d = await r.json();
                if (d && d.overnight_board) {
                    const k = parseTsKey(d.updated_at);
                    if (!best || k >= bestTs) {
                        best = d;
                        bestTs = k;
                    }
                }
            } catch (e) {}
        }));

        if (best) {
            state.data = best;
        }
        state.loading = false;
        return state.data;
    }

    async function loadVoteData() {
        const secret = getOwnerSecret();
        try {
            const ctrl = new AbortController();
            const tm = setTimeout(() => ctrl.abort(), 7000);
            const r = await fetch(`${API_BASE}/api/market/long-short`, {
                headers: secret ? { 'X-Owner-Secret': secret } : {},
                signal: ctrl.signal,
            });
            clearTimeout(tm);
            if (r.ok) {
                const d = await r.json();
                if (d && d.ok) {
                    state.voteData = d;
                    return d;
                }
            }
        } catch (e) {}
        // Graceful local fallback while Render wakes up
        if (!state.voteData) {
            let local = null;
            try { local = JSON.parse(localStorage.getItem(LOCAL_VOTE_CACHE_KEY) || 'null'); } catch (e) {}
            const now = new Date();
            const next = new Date(now.getTime() + 86400000);
            while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
            const td = next.toISOString().slice(0, 10);
            state.voteData = (local && local.targetDate === td) ? local : {
                ok: true,
                offlineFallback: true,
                targetDate: td,
                cutoffNote: '매일 23:30 KST 마감 (익일 KOSPI 종가 기준 자동 정산)',
                longCount: 0,
                shortCount: 0,
                totalVotes: 0,
                longPct: 50,
                shortPct: 50,
                myVote: null,
                accuracyPct: null,
                settledCount: 0,
                history: [],
            };
        }
        return state.voteData;
    }

    async function submitVote(side) {
        if (state.voteSubmitting) return;
        state.voteSubmitting = true;
        // Optimistic instant UI update (0ms feedback even during Render cold boot)
        if (!state.voteData) {
            const now = new Date();
            const next = new Date(now.getTime() + 86400000);
            while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
            state.voteData = {
                ok: true,
                targetDate: next.toISOString().slice(0, 10),
                cutoffNote: '매일 23:30 KST 마감 (익일 KOSPI 종가 기준 자동 정산)',
                longCount: 0, shortCount: 0, totalVotes: 0, longPct: 50, shortPct: 50,
                myVote: null, accuracyPct: null, settledCount: 0, history: [],
            };
        }
        const cur = state.voteData;
        if (cur.myVote !== side) {
            if (cur.myVote === 'long') cur.longCount = Math.max(0, cur.longCount - 1);
            if (cur.myVote === 'short') cur.shortCount = Math.max(0, cur.shortCount - 1);
            cur.myVote = side;
            if (side === 'long') cur.longCount += 1; else cur.shortCount += 1;
            cur.totalVotes = cur.longCount + cur.shortCount;
            cur.longPct = cur.totalVotes ? +(cur.longCount / cur.totalVotes * 100).toFixed(1) : 50;
            cur.shortPct = cur.totalVotes ? +(cur.shortCount / cur.totalVotes * 100).toFixed(1) : 50;
            try { localStorage.setItem(LOCAL_VOTE_CACHE_KEY, JSON.stringify(cur)); } catch (e) {}
            renderActiveTabBody();
        }

        const secret = getOwnerSecret();
        try {
            const ctrl = new AbortController();
            const tm = setTimeout(() => ctrl.abort(), 9000);
            const r = await fetch(`${API_BASE}/api/market/long-short/vote`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(secret ? { 'X-Owner-Secret': secret } : {}),
                },
                body: JSON.stringify({ side, ownerSecret: secret }),
                signal: ctrl.signal,
            });
            clearTimeout(tm);
            if (r.ok) {
                const d = await r.json();
                if (d && d.ok) {
                    state.voteData = d;
                    try { localStorage.setItem(LOCAL_VOTE_CACHE_KEY, JSON.stringify(d)); } catch (e) {}
                    state.voteSubmitting = false;
                    renderActiveTabBody();
                    return;
                }
            }
        } catch (e) {}
        state.voteSubmitting = false;
    }

    function openScanner(code, name, invert = false) {
        const clean = String(code || '').replace(/\.(KS|KQ)$/i, '').replace(/^\^/, '').trim();
        if (!clean || clean.includes('=')) return;
        if (typeof window.openInDajavataScanner === 'function') {
            window.openInDajavataScanner(clean, name || clean);
            if (window.ChartScanner && typeof window.ChartScanner.setInvertScale === 'function') {
                setTimeout(() => window.ChartScanner.setInvertScale(!!invert), 180);
            }
        }
    }

    // ---------- SVG Helpers ----------
    function renderSparkSvg(arr, isUp) {
        if (!Array.isArray(arr) || arr.length < 2) {
            return '<svg width="100%" height="34" viewBox="0 0 140 34"></svg>';
        }
        const min = Math.min(...arr);
        const max = Math.max(...arr);
        const span = max - min || 1;
        const w = 140, h = 34, pad = 3;
        const pts = arr.map((v, i) => {
            const x = pad + (i / (arr.length - 1)) * (w - pad * 2);
            const y = h - pad - ((v - min) / span) * (h - pad * 2);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const stroke = isUp ? '#f87171' : '#60a5fa';
        const fill = isUp ? 'rgba(248,113,113,0.14)' : 'rgba(96,165,250,0.14)';
        const area = `${pad},${h - pad} ${pts.join(' ')} ${w - pad},${h - pad}`;
        return `
            <svg width="100%" height="34" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
                <polygon points="${area}" fill="${fill}"></polygon>
                <polyline points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>
            </svg>
        `;
    }

    function renderGaugeSvg(score, label) {
        const s = Math.max(0, Math.min(100, Number(score) || 0));
        const angle = -180 + (s / 100) * 180; // -180 (left) to 0 (right)
        const rad = (angle * Math.PI) / 180;
        const cx = 120, cy = 110, r = 84;
        const nx = cx + Math.cos(rad) * 68;
        const ny = cy + Math.sin(rad) * 68;
        const col = s <= 24 ? '#3b82f6' : (s <= 44 ? '#38bdf8' : (s <= 55 ? '#94a3b8' : (s <= 75 ? '#f59e0b' : '#ef4444')));
        return `
            <svg viewBox="0 0 240 132" width="230" height="126" aria-label="${esc(label)} ${s}">
                <defs>
                    <linearGradient id="mn-fg-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stop-color="#3b82f6"/>
                        <stop offset="30%" stop-color="#38bdf8"/>
                        <stop offset="50%" stop-color="#94a3b8"/>
                        <stop offset="72%" stop-color="#f59e0b"/>
                        <stop offset="100%" stop-color="#ef4444"/>
                    </linearGradient>
                </defs>
                <path d="M 36 110 A 84 84 0 0 1 204 110" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="16" stroke-linecap="round"/>
                <path d="M 36 110 A 84 84 0 0 1 204 110" fill="none" stroke="url(#mn-fg-grad)" stroke-width="14" stroke-linecap="round" opacity="0.88"/>
                <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${col}" stroke-width="4" stroke-linecap="round"/>
                <circle cx="${cx}" cy="${cy}" r="6" fill="${col}"/>
                <text x="${cx}" y="86" text-anchor="middle" font-size="26" font-weight="900" fill="${col}">${s}</text>
                <text x="${cx}" y="128" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor">${esc(label)}</text>
                <text x="26" y="126" font-size="10" fill="#60a5fa">0 공포</text>
                <text x="214" y="126" text-anchor="end" font-size="10" fill="#f87171">100 탐욕</text>
            </svg>
        `;
    }

    function renderAdrChartSvg(series, title) {
        if (!Array.isArray(series) || series.length < 2) {
            return '<div style="padding:24px; text-align:center; color:var(--text-muted); font-size:13px;">ADR 시계열을 수집 중입니다.</div>';
        }
        const W = 520, H = 190, padL = 42, padR = 16, padT = 16, padB = 26;
        const vals = series.map(x => Number(x.adr) || 100);
        const minV = Math.min(60, Math.floor(Math.min(...vals) / 10) * 10);
        const maxV = Math.max(140, Math.ceil(Math.max(...vals) / 10) * 10);
        const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV || 1)) * (H - padT - padB);
        const xOf = (i) => padL + (i / Math.max(1, series.length - 1)) * (W - padL - padR);

        const y120 = yOf(120);
        const y100 = yOf(100);
        const y75 = yOf(75);
        const pts = series.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.adr).toFixed(1)}`).join(' ');
        const last = series[series.length - 1];
        const lineCol = last.adr >= 120 ? '#ef4444' : (last.adr <= 75 ? '#3b82f6' : '#10b981');

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:210px; display:block;" aria-label="${esc(title)}">
                <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${Math.max(0, y120 - padT)}" fill="rgba(239,68,68,0.11)"/>
                <rect x="${padL}" y="${y75}" width="${W - padL - padR}" height="${Math.max(0, H - padB - y75)}" fill="rgba(59,130,246,0.12)"/>
                <line x1="${padL}" y1="${y120}" x2="${W - padR}" y2="${y120}" stroke="#ef4444" stroke-dasharray="4 3" stroke-width="1"/>
                <line x1="${padL}" y1="${y100}" x2="${W - padR}" y2="${y100}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="2 3" stroke-width="1"/>
                <line x1="${padL}" y1="${y75}" x2="${W - padR}" y2="${y75}" stroke="#3b82f6" stroke-dasharray="4 3" stroke-width="1"/>
                <text x="${padL - 5}" y="${y120 + 3}" text-anchor="end" font-size="10" fill="#f87171">120</text>
                <text x="${padL - 5}" y="${y100 + 3}" text-anchor="end" font-size="10" fill="#94a3b8">100</text>
                <text x="${padL - 5}" y="${y75 + 3}" text-anchor="end" font-size="10" fill="#60a5fa">75</text>
                <polyline points="${pts}" fill="none" stroke="${lineCol}" stroke-width="2.4" stroke-linejoin="round"/>
                <circle cx="${xOf(series.length - 1)}" cy="${yOf(last.adr)}" r="4.2" fill="${lineCol}"/>
                <text x="${padL}" y="${H - 6}" font-size="10" fill="#94a3b8">${esc(series[0].date.slice(5))}</text>
                <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="#94a3b8">${esc(last.date.slice(5))}</text>
            </svg>
        `;
    }

    function renderValBandSvg(series, metric, lowBand, highBand) {
        if (!Array.isArray(series) || series.length < 3) {
            return '<div style="padding:24px; text-align:center; color:var(--text-muted);">밸류에이션 시계열 데이터가 없습니다.</div>';
        }
        const W = 680, H = 220, padL = 52, padR = 52, padT = 16, padB = 28;
        const vals = series.map(x => Number(x[metric]) || 0);
        const idxs = series.map(x => Number(x.index) || 0);
        const minV = Math.min(...vals) * 0.92;
        const maxV = Math.max(...vals) * 1.08;
        const minI = Math.min(...idxs) * 0.95;
        const maxI = Math.max(...idxs) * 1.05;
        const xOf = (i) => padL + (i / (series.length - 1)) * (W - padL - padR);
        const yV = (v) => padT + (1 - (v - minV) / (maxV - minV || 1)) * (H - padT - padB);
        const yI = (v) => padT + (1 - (v - minI) / (maxI - minI || 1)) * (H - padT - padB);

        const ptsV = series.map((d, i) => `${xOf(i).toFixed(1)},${yV(d[metric]).toFixed(1)}`).join(' ');
        const ptsI = series.map((d, i) => `${xOf(i).toFixed(1)},${yI(d.index).toFixed(1)}`).join(' ');
        const hasBand = metric !== 'marcapJo' && lowBand > 0 && highBand > lowBand;
        const yHigh = hasBand ? yV(highBand) : padT;
        const yLow = hasBand ? yV(lowBand) : H - padB;
        const unit = metric === 'marcapJo' ? '조' : '배';

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:240px; display:block;">
                ${hasBand ? `
                    <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${Math.max(0, yHigh - padT)}" fill="rgba(239,68,68,0.10)"/>
                    <rect x="${padL}" y="${yLow}" width="${W - padL - padR}" height="${Math.max(0, H - padB - yLow)}" fill="rgba(16,185,129,0.11)"/>
                    <line x1="${padL}" y1="${yHigh}" x2="${W - padR}" y2="${yHigh}" stroke="#ef4444" stroke-dasharray="4 3" stroke-width="1"/>
                    <line x1="${padL}" y1="${yLow}" x2="${W - padR}" y2="${yLow}" stroke="#10b981" stroke-dasharray="4 3" stroke-width="1"/>
                    <text x="${padL + 6}" y="${Math.max(padT + 11, yHigh - 4)}" font-size="10" fill="#f87171">역사적 상위 20% 고평가권 (${highBand}${unit})</text>
                    <text x="${padL + 6}" y="${Math.min(H - padB - 4, yLow + 12)}" font-size="10" fill="#34d399">역사적 하위 20% 저평가권 (${lowBand}${unit})</text>
                ` : ''}
                <polyline points="${ptsI}" fill="none" stroke="rgba(148,163,184,0.45)" stroke-width="1.6" stroke-dasharray="3 2"/>
                <polyline points="${ptsV}" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linejoin="round"/>
                <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#93c5fd">${maxV.toFixed(1)}${unit}</text>
                <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="#93c5fd">${minV.toFixed(1)}${unit}</text>
                <text x="${W - padR + 6}" y="${padT + 8}" font-size="10" fill="#94a3b8">${Math.round(maxI).toLocaleString()}</text>
                <text x="${W - padR + 6}" y="${H - padB}" font-size="10" fill="#94a3b8">${Math.round(minI).toLocaleString()}</text>
                <text x="${padL}" y="${H - 6}" font-size="10" fill="#94a3b8">${esc(series[0].date)}</text>
                <text x="${W / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">${esc(series[Math.floor(series.length / 2)].date)}</text>
                <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="#94a3b8">${esc(series[series.length - 1].date)}</text>
            </svg>
        `;
    }

    function renderDualLineSvg(series, k1, l1, c1, k2, l2, c2) {
        if (!Array.isArray(series) || series.length < 2) return '';
        const W = 680, H = 190, padL = 48, padR = 48, padT = 16, padB = 26;
        const a1 = series.map(x => Number(x[k1]) || 0);
        const a2 = series.map(x => Number(x[k2]) || 0);
        const min1 = Math.min(...a1) * 0.96, max1 = Math.max(...a1) * 1.04;
        const min2 = Math.min(...a2) * 0.96, max2 = Math.max(...a2) * 1.04;
        const xOf = (i) => padL + (i / (series.length - 1)) * (W - padL - padR);
        const y1 = (v) => padT + (1 - (v - min1) / (max1 - min1 || 1)) * (H - padT - padB);
        const y2 = (v) => padT + (1 - (v - min2) / (max2 - min2 || 1)) * (H - padT - padB);
        const p1 = series.map((d, i) => `${xOf(i).toFixed(1)},${y1(d[k1]).toFixed(1)}`).join(' ');
        const p2 = series.map((d, i) => `${xOf(i).toFixed(1)},${y2(d[k2]).toFixed(1)}`).join(' ');
        return `
            <div style="display:flex; gap:14px; font-size:12px; color:var(--text-muted);">
                <span><strong style="color:${c1};">● ${esc(l1)}</strong> (좌축, 조 원)</span>
                <span><strong style="color:${c2};">● ${esc(l2)}</strong> (우축, 조 원)</span>
            </div>
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:200px; display:block;">
                <polyline points="${p1}" fill="none" stroke="${c1}" stroke-width="2.3"/>
                <polyline points="${p2}" fill="none" stroke="${c2}" stroke-width="2.3"/>
                <text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="10" fill="${c1}">${max1.toFixed(1)}</text>
                <text x="${padL - 5}" y="${H - padB}" text-anchor="end" font-size="10" fill="${c1}">${min1.toFixed(1)}</text>
                <text x="${W - padR + 5}" y="${padT + 8}" font-size="10" fill="${c2}">${max2.toFixed(1)}</text>
                <text x="${W - padR + 5}" y="${H - padB}" font-size="10" fill="${c2}">${min2.toFixed(1)}</text>
                <text x="${padL}" y="${H - 6}" font-size="10" fill="#94a3b8">${esc(series[0].date.slice(5))}</text>
                <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="#94a3b8">${esc(series[series.length - 1].date.slice(5))}</text>
            </svg>
        `;
    }

    function renderHsBarChartSvg(series) {
        if (!Array.isArray(series) || !series.length) return '';
        const W = 360, H = 114, padL = 8, padR = 8, padT = 18, padB = 20;
        const n = series.length;
        const maxV = Math.max(1, ...series.map(x => Number(x.expMusd) || 0));
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const slotW = plotW / n;
        const barW = Math.max(8, Math.min(20, slotW * 0.62));

        const bars = series.map((pt, i) => {
            const val = Number(pt.expMusd) || 0;
            const bh = Math.max(3, (val / maxV) * plotH);
            const x = padL + i * slotW + (slotW - barW) / 2;
            const y = padT + (plotH - bh);
            const isLast = i === n - 1;
            const fill = isLast ? '#ef4444' : '#3b82f6';
            const opacity = isLast ? '1' : '0.82';
            const mo = String(pt.ym || '').slice(5);
            const lbl = (i === 0 || isLast || i % 2 === 1) ? `${mo}월` : '';
            const valText = val >= 1000 ? `${(val / 1000).toFixed(1)}B` : `${Math.round(val)}M`;
            return `
                <g>
                    <title>${esc(pt.ym)}: $${fmtNum(val, 1)}M</title>
                    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" opacity="${opacity}"/>
                    ${isLast ? `<text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(11, y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#f87171">${esc(valText)}</text>` : ''}
                    ${lbl ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="9" fill="${isLast ? '#f87171' : '#94a3b8'}" font-weight="${isLast ? '700' : '400'}">${esc(lbl)}</text>` : ''}
                </g>
            `;
        }).join('');

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:122px; display:block;" aria-hidden="true">
                <line x1="${padL}" y1="${padT + plotH / 2}" x2="${W - padR}" y2="${padT + plotH / 2}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="3 3" stroke-width="1"/>
                <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="rgba(148,163,184,0.28)" stroke-width="1"/>
                ${bars}
            </svg>
        `;
    }

    // ---------- 7 Tab Renderers ----------
    function renderOvernightTab() {
        const ob = (state.data && state.data.overnight_board) || {};
        const items = ob.items || [];
        const groups = [
            { key: 'futures', title: '🌐 미국 주요 지수 선물 (장전 방향성 기준)' },
            { key: 'korea_proxy', title: '🇰🇷 한국 야간 대리지표 · 코스피200 · 원/달러' },
            { key: 'semi_us', title: '💻 미국 반도체 · 메모리 핵심 6인방 + SOXX' },
            { key: 'semi_kr', title: '🏭 국내 반도체 투톱 (삼성전자 · SK하이닉스)' },
        ];

        const tlHtml = (ob.timelineMarkers || []).map(m => `
            <div class="mn-tl-step">
                <span class="mn-tl-time">${esc(m.time)}</span>
                <span class="mn-tl-label">${esc(m.label)}</span>
            </div>
        `).join('');

        const secHtml = groups.map(g => {
            const list = items.filter(x => x.group === g.key);
            if (!list.length) return '';
            const cards = list.map(it => {
                const digits = it.unit === '원' ? 0 : 2;
                const priceDisp = it.unit === '$' ? `$${fmtNum(it.price, digits)}` : `${fmtNum(it.price, digits)}${it.unit === '원' ? '원' : ''}`;
                const clickable = !it.symbol.includes('=') && !it.symbol.startsWith('^');
                return `
                    <div class="mn-ticker-card" ${clickable ? `data-mn-scan="${esc(it.symbol)}" data-mn-name="${esc(it.name)}"` : ''}>
                        <div class="mn-tc-head">
                            <span class="mn-tc-name">${esc(it.name)}</span>
                            <span class="mn-tc-sym">${esc(it.symbol.replace('.KS', ''))}</span>
                        </div>
                        <div class="mn-tc-price-row">
                            <span class="mn-tc-price">${esc(priceDisp)}</span>
                            <span class="${chgClass(it.changePct)}">${fmtChg(it.changePct)}</span>
                        </div>
                        ${renderSparkSvg(it.spark, it.changePct >= 0)}
                    </div>
                `;
            }).join('');
            return `<div class="mn-section-title"><span>${g.title}</span></div><div class="mn-card-grid">${cards}</div>`;
        }).join('');

        return `
            <div class="mn-banner">
                <strong>🌙 장전 상관 브리핑:</strong> ${esc(ob.diagnosis || '데이터를 불러오는 중입니다.')}
            </div>
            <div class="mn-timeline-bar">${tlHtml}</div>
            ${secHtml}
            <div class="mn-disclaimer">※ 미국 선물·반도체·MSCI 한국 ETF(EWY) 공식 시세(Yahoo Finance)를 기반으로 제공되며, 주말 비공식 DEX 추정가는 제외하고 평일 정규·야간장 공식 체결가만 표기합니다. 종목 카드를 클릭하면 AI 차트 스캐너로 바로 이동합니다.</div>
        `;
    }

    function renderSentimentTab() {
        const s = (state.data && state.data.sentiment_adr) || {};
        const kr = s.krFearGreed || { score: 50, label: '중립', factors: [] };
        const us = s.usFearGreed || { score: 50, label: '중립', factors: [] };
        const kpToday = s.kospiToday || {};
        const kqToday = s.kosdaqToday || {};
        const kpAdr = Number(s.kospiAdrNow || 100);
        const kqAdr = Number(s.kosdaqAdrNow || 100);

        const adrBadge = (v) => v >= 120
            ? '<span class="mn-badge-risk mn-badge-high">🔥 과열권 (120↑)</span>'
            : (v <= 75 ? '<span class="mn-badge-risk mn-badge-blue">❄️ 침체·바닥권 (75↓)</span>' : '<span class="mn-badge-risk mn-badge-low">⚖️ 중립 구간</span>');

        const renderFactors = (factors) => (factors || []).map(f => {
            const col = f.score >= 65 ? '#ef4444' : (f.score <= 35 ? '#3b82f6' : '#10b981');
            return `
                <div class="mn-factor-row">
                    <span>${esc(f.name)}</span>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <strong style="font-variant-numeric:tabular-nums;">${esc(f.value)}</strong>
                        <div class="mn-factor-bar"><div class="mn-factor-fill" style="width:${f.score}%; background:${col};"></div></div>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="mn-grid-2">
                <div class="mn-panel">
                    <h3><span>🇰🇷 한국 공포 · 탐욕 지수</span><span style="font-size:11.5px; color:var(--text-muted);">5대 실측 팩터 합산</span></h3>
                    <div class="mn-gauge-wrap">${renderGaugeSvg(kr.score, kr.label)}</div>
                    <div class="mn-factor-list">${renderFactors(kr.factors)}</div>
                </div>
                <div class="mn-panel">
                    <h3><span>🇺🇸 미국 공포 · 탐욕 지수</span><span style="font-size:11.5px; color:var(--text-muted);">VIX · 모멘텀 · 변동성 · 달러</span></h3>
                    <div class="mn-gauge-wrap">${renderGaugeSvg(us.score, us.label)}</div>
                    <div class="mn-factor-list">${renderFactors(us.factors)}</div>
                </div>
            </div>
            <div class="mn-grid-2">
                <div class="mn-panel">
                    <h3>
                        <span>📊 코스피 20일 ADR: <strong>${kpAdr.toFixed(1)}%</strong></span>
                        ${adrBadge(kpAdr)}
                    </h3>
                    ${renderAdrChartSvg(s.kospiAdrSeries, '코스피 20일 ADR')}
                    <div style="font-size:12.5px; color:var(--text-muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                        <span>최근 거래일(${esc(kpToday.bizdate || '-')}) 상승 <strong class="mn-chg-up">${fmtNum(kpToday.rise)}</strong> · 하락 <strong class="mn-chg-down">${fmtNum(kpToday.fall)}</strong> · 보합 ${fmtNum(kpToday.steady)}</span>
                        <span>거래대금 <strong>${fmtNum(kpToday.tradingValueJo, 2)}조 원</strong></span>
                    </div>
                </div>
                <div class="mn-panel">
                    <h3>
                        <span>📊 코스닥 20일 ADR: <strong>${kqAdr.toFixed(1)}%</strong></span>
                        ${adrBadge(kqAdr)}
                    </h3>
                    ${renderAdrChartSvg(s.kosdaqAdrSeries, '코스닥 20일 ADR')}
                    <div style="font-size:12.5px; color:var(--text-muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                        <span>최근 거래일(${esc(kqToday.bizdate || '-')}) 상승 <strong class="mn-chg-up">${fmtNum(kqToday.rise)}</strong> · 하락 <strong class="mn-chg-down">${fmtNum(kqToday.fall)}</strong> · 보합 ${fmtNum(kqToday.steady)}</span>
                        <span>거래대금 <strong>${fmtNum(kqToday.tradingValueJo, 2)}조 원</strong></span>
                    </div>
                </div>
            </div>
            <div class="mn-disclaimer">※ ADR(등락비율) = 최근 20거래일 상승 종목 비율 합계 ÷ 하락 종목 비율 합계 × 100. 지수가 대형주 영향으로 오르더라도 ADR이 75% 이하이면 종목 쏠림 착시 구간으로 해석할 수 있으며, 120% 이상은 단기 과열 점검 구간입니다.</div>
        `;
    }

    function renderLockupRowsHtml() {
        const lock = (state.data && state.data.lockup_schedule) || {};
        const q = (state.lockupQuery || '').trim().toLowerCase();
        const filtered = (lock.items || []).filter(it => {
            if (state.lockupRiskOnly && Number(it.ratioPct) < 5.0) return false;
            if (q && !(String(it.name).toLowerCase().includes(q) || String(it.code).toLowerCase().includes(q) || String(it.reason).toLowerCase().includes(q) || String(it.date).includes(q))) return false;
            return true;
        });
        if (!filtered.length) {
            return '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-muted);">조건에 맞는 의무보유 해제 일정이 없습니다.</td></tr>';
        }
        return filtered.map(it => {
            const ratio = Number(it.ratioPct || 0);
            const cls = ratio >= 10 ? 'mn-badge-high' : (ratio >= 5 ? 'mn-badge-mid' : 'mn-badge-low');
            return `
                <tr>
                    <td><strong>${esc(it.date)}</strong></td>
                    <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">(${esc(it.code)})</span></td>
                    <td>${esc(it.market)}</td>
                    <td>${esc(it.period)}</td>
                    <td>${fmtNum(it.releaseQty)}주</td>
                    <td><span class="mn-badge-risk ${cls}">${ratio.toFixed(2)}%</span></td>
                    <td>${esc(it.reason)}</td>
                    <td>${it.code ? `<button type="button" class="mn-chart-btn" data-mn-scan="${esc(it.code)}" data-mn-name="${esc(it.name)}">AI 차트</button>` : '-'}</td>
                </tr>
            `;
        }).join('');
    }

    function renderLockupTab() {
        const lock = (state.data && state.data.lockup_schedule) || {};
        const highCnt = (lock.items || []).filter(x => Number(x.ratioPct) >= 5.0).length;
        return `
            <div class="mn-banner">
                <strong>🔒 한국예탁결제원(SEIBro) 공식 의무보유등록 해제 일정 (${esc(lock.range || '')})</strong> — 총 <strong>${fmtNum(lock.count)}건</strong> 중 발행주식 대비 <strong>5% 이상 대량 해제 주의 종목 ${highCnt}건</strong>. 종가베팅·스윙 보유 전 익일 물량 출회 리스크를 점검하세요.
            </div>
            <div class="mn-toolbar">
                <input type="text" id="mn-lockup-search" class="mn-search-input" value="${esc(state.lockupQuery)}" placeholder="종목명 · 종목코드 · 날짜(YYYY-MM-DD) · 사유 검색..." autocomplete="off">
                <button type="button" class="mn-pill-btn ${!state.lockupRiskOnly ? 'active' : ''}" data-lockup-risk="0">전체 (${fmtNum(lock.count)})</button>
                <button type="button" class="mn-pill-btn ${state.lockupRiskOnly ? 'active' : ''}" data-lockup-risk="1">⚠️ 5% 이상 고위험 (${highCnt})</button>
            </div>
            <div class="mn-table-wrap">
                <table class="mn-table">
                    <thead>
                        <tr>
                            <th>해제일</th>
                            <th>종목명 (코드)</th>
                            <th>시장</th>
                            <th>예탁기간</th>
                            <th>해제 주식수</th>
                            <th>총발행 대비 비중</th>
                            <th>의무보유 사유</th>
                            <th>차트</th>
                        </tr>
                    </thead>
                    <tbody id="mn-lockup-tbody">${renderLockupRowsHtml()}</tbody>
                </table>
            </div>
        `;
    }

    function renderIpoRowsHtml() {
        const ipo = (state.data && state.data.ipo_subscription) || {};
        const q = (state.ipoQuery || '').trim().toLowerCase();
        const filtered = (ipo.items || []).filter(it => {
            if (state.ipoHideSpac && it.isSpac) return false;
            if (state.ipoStatus !== 'all' && !String(it.status).includes(state.ipoStatus)) return false;
            if (q && !(String(it.name).toLowerCase().includes(q) || String(it.sector).toLowerCase().includes(q) || String(it.underwriter).toLowerCase().includes(q))) return false;
            return true;
        });
        if (!filtered.length) {
            return '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-muted);">조건에 맞는 공모주 일정이 없습니다.</td></tr>';
        }
        return filtered.map(it => {
            const stCls = it.status.includes('청약') ? 'mn-badge-high' : (it.status.includes('수요예측완료') ? 'mn-badge-mid' : 'mn-badge-blue');
            const subPeriod = it.poStartDate ? `${it.poStartDate.slice(5)} ~ ${(it.poEndDate || '').slice(5)}` : '-';
            const priceDisp = it.fixPrice > 0 ? `<strong>${fmtNum(it.fixPrice)}원</strong>` : `<span style="color:var(--text-muted);">${esc(it.hopeRange)}</span>`;
            const compDisp = it.competition >= 0 ? `${fmtNum(it.competition, 1)}:1` : '-';
            return `
                <tr>
                    <td><span class="mn-badge-risk ${stCls}">${esc(it.status)}</span></td>
                    <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">${esc(it.market)}</span></td>
                    <td><strong>${esc(subPeriod)}</strong></td>
                    <td>${esc(it.listingDate || '-')}</td>
                    <td>${priceDisp}</td>
                    <td>${it.offeringEok > 0 ? `<strong>${fmtNum(it.offeringEok, 1)}억</strong>` : '-'}</td>
                    <td>${esc(compDisp)}</td>
                    <td style="white-space:normal; min-width:150px; font-size:12px; color:var(--text-muted);">${esc(it.underwriter)} · ${esc(it.sector)}</td>
                </tr>
            `;
        }).join('');
    }

    function renderIpoTab() {
        const ipo = (state.data && state.data.ipo_subscription) || {};
        return `
            <div class="mn-banner">
                <strong>🎟️ 네이버 금융 · KRX 공모주 청약 공식 일정</strong> — 청약 기간, 확정·희망 공모가, 공모 규모(억 원), 경쟁률, 주관사를 한눈에 비교합니다. 공모 금액이 작고 업종 모멘텀이 뚜렷한 종목일수록 상장 초기 수급 탄력이 큰 경향이 있습니다.
            </div>
            <div class="mn-toolbar">
                <input type="text" id="mn-ipo-search" class="mn-search-input" value="${esc(state.ipoQuery)}" placeholder="종목명 · 업종 · 주관사 검색..." autocomplete="off">
                ${['all', '청약', '수요예측', '심사'].map(st => `
                    <button type="button" class="mn-pill-btn ${state.ipoStatus === st ? 'active' : ''}" data-ipo-st="${st}">${st === 'all' ? '전체' : st}</button>
                `).join('')}
                <button type="button" class="mn-pill-btn ${state.ipoHideSpac ? 'active' : ''}" id="mn-ipo-spac-toggle">${state.ipoHideSpac ? '✓ 스팩 제외중' : '스팩 포함'}</button>
            </div>
            <div class="mn-table-wrap">
                <table class="mn-table">
                    <thead>
                        <tr>
                            <th>진행상태</th>
                            <th>종목명</th>
                            <th>청약 일정</th>
                            <th>상장 예정일</th>
                            <th>확정/희망 공모가</th>
                            <th>공모 금액</th>
                            <th>경쟁률</th>
                            <th>주관사 · 업종</th>
                        </tr>
                    </thead>
                    <tbody id="mn-ipo-tbody">${renderIpoRowsHtml()}</tbody>
                </table>
            </div>
        `;
    }

    function renderValuationTab() {
        const mv = (state.data && state.data.market_valuation) || {};
        const cur = mv[state.valMarket] || {};
        const funds = mv.fundFlows60d || [];
        const latestFund = funds[funds.length - 1] || {};
        const lowB = state.valMetric === 'per' ? cur.perLow : (state.valMetric === 'pbr' ? cur.pbrLow : 0);
        const highB = state.valMetric === 'per' ? cur.perHigh : (state.valMetric === 'pbr' ? cur.pbrHigh : 0);

        return `
            <div class="mn-kpi-grid">
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">KRX 합산 당일 거래대금</span>
                    <span class="mn-kpi-val">${fmtNum(mv.krxTodayTradingValueJo, 2)}조 원</span>
                    <span class="mn-kpi-sub">코스피 ${fmtNum((mv.kospi || {}).todayTradingValueJo, 2)}조 · 코스닥 ${fmtNum((mv.kosdaq || {}).todayTradingValueJo, 2)}조</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">고객예탁금 (${esc(latestFund.date || '-')})</span>
                    <span class="mn-kpi-val">${fmtNum(latestFund.depositJo, 2)}조 원</span>
                    <span class="mn-kpi-sub">주식형 수익증권 ${fmtNum(latestFund.stockFundJo, 1)}조</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">신용거래 융자잔고</span>
                    <span class="mn-kpi-val">${fmtNum(latestFund.creditJo, 2)}조 원</span>
                    <span class="mn-kpi-sub">급감 시 반대매매 소진·매물 경량화 체크</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">${state.valMarket === 'kospi' ? '코스피' : '코스닥'} 시총가중 PER / PBR</span>
                    <span class="mn-kpi-val">${fmtNum(cur.per, 2)}배 / ${fmtNum(cur.pbr, 2)}배</span>
                    <span class="mn-kpi-sub">상위 ${fmtNum(cur.count)}종목 시총 ${fmtNum(cur.marcapJo, 1)}조 원</span>
                </div>
            </div>
            <div class="mn-panel">
                <h3>
                    <span>⚖️ 5년 장기 시장 밸류에이션 밴드 (${state.valMarket === 'kospi' ? 'KOSPI' : 'KOSDAQ'})</span>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="mn-pill-btn ${state.valMarket === 'kospi' ? 'active' : ''}" data-val-mkt="kospi">코스피</button>
                        <button type="button" class="mn-pill-btn ${state.valMarket === 'kosdaq' ? 'active' : ''}" data-val-mkt="kosdaq">코스닥</button>
                        <button type="button" class="mn-pill-btn ${state.valMetric === 'pbr' ? 'active' : ''}" data-val-met="pbr">PBR</button>
                        <button type="button" class="mn-pill-btn ${state.valMetric === 'per' ? 'active' : ''}" data-val-met="per">PER</button>
                        <button type="button" class="mn-pill-btn ${state.valMetric === 'marcapJo' ? 'active' : ''}" data-val-met="marcapJo">시가총액</button>
                    </div>
                </h3>
                ${renderValBandSvg(cur.series, state.valMetric, lowB, highB)}
                <div style="font-size:11.5px; color:var(--text-muted);">파란 실선: 선택 지표(좌축) · 회색 점선: 실제 월말 지수 추이(우축) · ${esc(mv.source || '')}</div>
            </div>
            <div class="mn-panel">
                <h3><span>💰 증시 자금추이 (최근 60영업일 고객예탁금 vs 신용융자 잔고)</span></h3>
                ${renderDualLineSvg(funds, 'depositJo', '고객예탁금', '#10b981', 'creditJo', '신용융자 잔고', '#f59e0b')}
            </div>
        `;
    }

    function renderCustomsTab() {
        const ct = (state.data && state.data.customs_trade) || {};
        const hl = ct.headline || {};
        const annual = ct.annual || [];
        const countries = ct.countries || [];
        const freight = ct.freightUsEu || [];
        const hsItems = ct.hsItems || [];

        const maxAnn = Math.max(1, ...annual.map(x => Math.max(x.exportBillionUsd, x.importBillionUsd)));
        const annBars = annual.map(a => `
            <div style="display:grid; grid-template-columns:82px 1fr 90px; align-items:center; gap:10px; font-size:12.5px;">
                <strong>${esc(a.year)}</strong>
                <div style="display:flex; flex-direction:column; gap:4px;">
                    <div style="height:10px; border-radius:4px; background:#3b82f6; width:${(a.exportBillionUsd / maxAnn * 100).toFixed(1)}%;"></div>
                    <div style="height:8px; border-radius:4px; background:#f87171; opacity:0.8; width:${(a.importBillionUsd / maxAnn * 100).toFixed(1)}%;"></div>
                </div>
                <span style="text-align:right; font-variant-numeric:tabular-nums;">${fmtNum(a.exportBillionUsd, 0)}억$</span>
            </div>
        `).join('');

        const maxCty = Math.max(1, ...countries.map(x => x.exportBillionUsd));
        const ctyBars = countries.map(c => `
            <div style="display:grid; grid-template-columns:68px 1fr 120px; align-items:center; gap:10px; font-size:12.5px;">
                <strong>${esc(c.country)}</strong>
                <div style="height:12px; border-radius:6px; background:rgba(148,163,184,0.14); overflow:hidden;">
                    <div style="height:100%; background:linear-gradient(90deg, #2563eb, #38bdf8); width:${(c.exportBillionUsd / maxCty * 100).toFixed(1)}%;"></div>
                </div>
                <span style="text-align:right; font-variant-numeric:tabular-nums;">수출 ${fmtNum(c.exportBillionUsd, 1)}억$</span>
            </div>
        `).join('');

        const noticesHtml = (ct.provisionalNotices || []).map(n => `<li style="margin-bottom:4px;">${esc(n)}</li>`).join('');

        const hsCardsHtml = hsItems.map(h => {
            const eokUsd = (Number(h.latestMusd) || 0) / 100.0;
            const yoyBadgeCls = Number(h.yoyPct) >= 20 ? 'mn-badge-high' : (Number(h.yoyPct) >= 0 ? 'mn-badge-low' : 'mn-badge-blue');
            return `
                <div class="mn-hs-card">
                    <div class="mn-hs-head">
                        <div>
                            <div class="mn-hs-title">${esc(h.name)} <span class="mn-hs-code">HS ${esc(h.hs)}</span></div>
                            ${h.related ? `<div class="mn-hs-rel">관련주: ${esc(h.related)}</div>` : ''}
                        </div>
                        <span class="mn-badge-risk ${yoyBadgeCls}">YoY ${h.yoyPct != null ? fmtChg(h.yoyPct) : '-'}</span>
                    </div>
                    <div class="mn-hs-metrics">
                        <span class="mn-hs-amt">$${fmtNum(h.latestMusd, 1)}M <small>(${fmtNum(eokUsd, 1)}억$)</small></span>
                        <span class="mn-hs-mom">기준 ${esc(h.latestYm)} · MoM <strong class="${chgClass(h.momPct)}">${h.momPct != null ? fmtChg(h.momPct) : '-'}</strong></span>
                    </div>
                    ${renderHsBarChartSvg(h.series)}
                </div>
            `;
        }).join('');

        const hsSection = hsItems.length ? `
            <div class="mn-panel">
                <h3>
                    <span>📦 관세청 10대 주도 품목 12개월 수출 추이 (공공데이터 공식 연동)</span>
                    <span style="font-size:11.5px; color:var(--text-muted);"><strong style="color:#3b82f6;">■ 과거월</strong> · <strong style="color:#ef4444;">■ 최신월 (${esc((hsItems[0] || {}).latestYm || '-')})</strong></span>
                </h3>
                <div class="mn-hs-grid">${hsCardsHtml}</div>
            </div>
            <div class="mn-panel">
                <h3><span>📊 10대 주도 품목 월간 수출·무역수지 요약표</span></h3>
                <div class="mn-table-wrap">
                    <table class="mn-table">
                        <thead><tr><th>품목 (HS)</th><th>관련 대표주</th><th>기준월</th><th>당월 수출(백만$)</th><th>전월비(MoM)</th><th>전년동월비(YoY)</th><th>무역수지(백만$)</th></tr></thead>
                        <tbody>
                            ${hsItems.map(h => `
                                <tr>
                                    <td><strong>${esc(h.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">(${esc(h.hs)})</span></td>
                                    <td style="font-size:12px; color:var(--text-muted);">${esc(h.related || '-')}</td>
                                    <td>${esc(h.latestYm)}</td>
                                    <td><strong>$${fmtNum(h.latestMusd, 1)}M</strong></td>
                                    <td class="${chgClass(h.momPct)}">${h.momPct != null ? fmtChg(h.momPct) : '-'}</td>
                                    <td class="${chgClass(h.yoyPct)}">${h.yoyPct != null ? fmtChg(h.yoyPct) : '-'}</td>
                                    <td class="${chgClass(h.latestBalMusd)}">${h.latestBalMusd != null ? `${h.latestBalMusd > 0 ? '+' : ''}$${fmtNum(h.latestBalMusd, 1)}M` : '-'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        ` : `
            <div class="mn-disclaimer">
                💡 <strong>HS 10대 품목(DRAM·HBM·SSD·반도체장비·MLCC·화장품·라면·변압기) 월간 세부 차트 자동 확장 준비 완료:</strong> 공공데이터포털(<code>data.go.kr</code>)에서 무료 <code>관세청_품목별 수출입실적</code> 인증키를 발급해 <code>DATA_GO_KR_API_KEY</code> 환경변수/GitHub Secret에 등록하시면 위 10대 품목 월간 YoY·MoM 표가 자동으로 활성화됩니다.
            </div>
        `;

        return `
            <div class="mn-kpi-grid">
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">관세청 확정 수출 (${esc(hl.period || '-')})</span>
                    <span class="mn-kpi-val">${fmtNum(hl.exportBillionUsd, 0)}억 달러</span>
                    <span class="mn-kpi-sub ${chgClass(hl.exportYoYPct)}">전년 동기 대비 ${fmtChg(hl.exportYoYPct)}</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">관세청 확정 수입</span>
                    <span class="mn-kpi-val">${fmtNum(hl.importBillionUsd, 0)}억 달러</span>
                    <span class="mn-kpi-sub ${chgClass(hl.importYoYPct)}">전년 동기 대비 ${fmtChg(hl.importYoYPct)}</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">월간 무역수지</span>
                    <span class="mn-kpi-val ${chgClass(hl.tradeBalanceBillionUsd)}">${hl.tradeBalanceBillionUsd > 0 ? '+' : ''}${fmtNum(hl.tradeBalanceBillionUsd, 1)}억 달러</span>
                    <span class="mn-kpi-sub">${esc(ct.crudeOilNote || '관세청 공식 집계')}</span>
                </div>
            </div>
            ${hsSection}
            <div class="mn-grid-2">
                <div class="mn-panel">
                    <h3><span>📈 연도별 대한민국 수출·수입 추이</span><span style="font-size:11.5px; color:var(--text-muted);">파랑: 수출 · 빨강: 수입</span></h3>
                    <div style="display:flex; flex-direction:column; gap:10px;">${annBars}</div>
                </div>
                <div class="mn-panel">
                    <h3><span>🌏 주요 5대 교역국 수출 실적 (${esc((countries[0] || {}).period || '-')})</span></h3>
                    <div style="display:flex; flex-direction:column; gap:11px;">${ctyBars}</div>
                </div>
            </div>
            ${freight.length ? `
                <div class="mn-panel">
                    <h3><span>🚢 관세청 수출입 해상운임 추이 (미국 · 유럽연합, 최근 12개월)</span></h3>
                    ${renderDualLineSvg(freight.map(x => ({ date: x.ym, us: x.us, eu: x.eu })), 'us', '미국 해상운임(원)', '#38bdf8', 'eu', 'EU 해상운임(원)', '#10b981')}
                </div>
            ` : ''}
            ${noticesHtml ? `
                <div class="mn-panel">
                    <h3><span>📰 관세청 최신 잠정치 발표 현황 (10일·20일·월간)</span><a href="https://tradedata.go.kr/cts/index.do" target="_blank" rel="noopener noreferrer" style="font-size:12px;">관세청 원문 ↗</a></h3>
                    <ul style="margin:0; padding-left:18px; font-size:13px; color:var(--text-muted);">${noticesHtml}</ul>
                </div>
            ` : ''}
        `;
    }

    function renderVoteTab() {
        const v = state.voteData || {
            targetDate: '-',
            cutoffNote: '매일 23:30 KST 마감 (익일 KOSPI 종가 기준 자동 정산)',
            longCount: 0, shortCount: 0, totalVotes: 0, longPct: 50, shortPct: 50,
            myVote: null, accuracyPct: null, settledCount: 0, history: [],
        };
        const histRows = (v.history || []).map(h => `
            <tr>
                <td><strong>${esc(h.date)}</strong></td>
                <td>${h.majority === 'long' ? '<span class="mn-chg-up">상승(Long)</span>' : (h.majority === 'short' ? '<span class="mn-chg-down">하락(Short)</span>' : '동률')} (${h.longCount}:${h.shortCount})</td>
                <td class="${chgClass(h.kospiChangePct)}">${fmtChg(h.kospiChangePct)}</td>
                <td>${h.hit === true ? '<span class="mn-badge-risk mn-badge-low">적중</span>' : (h.hit === false ? '<span class="mn-badge-risk mn-badge-high">빗나감</span>' : '-')}</td>
            </tr>
        `).join('') || '<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-muted);">아직 정산된 과거 회차가 없습니다. 오늘 첫 투표를 남겨보세요!</td></tr>';

        return `
            <div class="mn-grid-2">
                <div class="mn-panel">
                    <h3>
                        <span>🎯 익일 코스피(${esc(v.targetDate)}) 롱/숏 심리 투표</span>
                        <span class="mn-badge-risk mn-badge-blue">Zero-PII · 1일 1표</span>
                    </h3>
                    <div style="font-size:12.5px; color:var(--text-muted);">${esc(v.cutoffNote)}</div>
                    <div class="mn-vote-actions">
                        <button type="button" class="mn-vote-btn mn-vote-long ${v.myVote === 'long' ? 'selected' : ''}" data-mn-vote="long">
                            <span>📈 상승 (LONG)</span>
                            <span style="font-size:12px; opacity:0.9;">${fmtNum(v.longCount)}표 (${v.longPct}%)</span>
                        </button>
                        <button type="button" class="mn-vote-btn mn-vote-short ${v.myVote === 'short' ? 'selected' : ''}" data-mn-vote="short">
                            <span>📉 하락 (SHORT)</span>
                            <span style="font-size:12px; opacity:0.9;">${fmtNum(v.shortCount)}표 (${v.shortPct}%)</span>
                        </button>
                    </div>
                    <div class="mn-vote-bar">
                        <div class="mn-vote-bar-long" style="width:${v.longPct}%;"></div>
                        <div class="mn-vote-bar-short" style="width:${v.shortPct}%;"></div>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size:12.5px; color:var(--text-muted);">
                        <span>총 참여: <strong>${fmtNum(v.totalVotes)}명</strong> ${v.myVote ? `· 내 선택: <strong>${v.myVote === 'long' ? '상승(LONG)' : '하락(SHORT)'}</strong>` : ''}</span>
                        <span>다수의견 누적 적중률: <strong>${v.accuracyPct != null ? `${v.accuracyPct}% (${v.settledCount}회)` : '집계 대기중'}</strong></span>
                    </div>
                </div>
                <div class="mn-panel">
                    <h3><span>🔄 거꾸로 차트(Y축 반전) 바로가기</span><span class="mn-badge-risk mn-badge-low">전 종목 10,200+ 지원</span></h3>
                    <p style="margin:0; font-size:13px; color:var(--text-muted); line-height:1.6;">
                        트레이더들이 상승·하락 확증 편향을 없애기 위해 차트를 상하로 뒤집어 돌파·눌림목 자리를 객관적으로 검증하는 기법입니다. 아래 버튼으로 바로 거꾸로 차트 모드를 열거나, AI 차트 스캐너 상단의 <strong>[🔄 거꾸로 차트]</strong> 체크박스를 언제든 켜고 끌 수 있습니다.
                    </p>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" class="mn-chart-btn" data-mn-invert="005930" data-mn-name="삼성전자">🔄 삼성전자 거꾸로 차트</button>
                        <button type="button" class="mn-chart-btn" data-mn-invert="000660" data-mn-name="SK하이닉스">🔄 SK하이닉스 거꾸로 차트</button>
                        <button type="button" class="mn-chart-btn" data-mn-invert="NVDA" data-mn-name="엔비디아">🔄 엔비디아 거꾸로 차트</button>
                        <button type="button" class="mn-chart-btn" data-mn-invert="MU" data-mn-name="마이크론">🔄 마이크론 거꾸로 차트</button>
                    </div>
                    <div class="mn-table-wrap" style="margin-top:4px;">
                        <table class="mn-table">
                            <thead><tr><th>거래일</th><th>다수의견 (롱:숏)</th><th>KOSPI 실제</th><th>결과</th></tr></thead>
                            <tbody>${histRows}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    function renderActiveTabBody() {
        const body = document.getElementById('mn-body-root');
        if (!body) return;
        if (!state.data) {
            body.innerHTML = '<div class="mn-panel" style="text-align:center; padding:36px;">데이터를 불러오는 중입니다...</div>';
            return;
        }
        const badge = document.getElementById('mn-updated-badge');
        if (badge && state.data.updated_at) {
            badge.textContent = `기준: ${state.data.updated_at}`;
        }
        if (state.activeTab === 'overnight') body.innerHTML = renderOvernightTab();
        else if (state.activeTab === 'sentiment') body.innerHTML = renderSentimentTab();
        else if (state.activeTab === 'lockup') body.innerHTML = renderLockupTab();
        else if (state.activeTab === 'ipo') body.innerHTML = renderIpoTab();
        else if (state.activeTab === 'valuation') body.innerHTML = renderValuationTab();
        else if (state.activeTab === 'customs') body.innerHTML = renderCustomsTab();
        else if (state.activeTab === 'vote') body.innerHTML = renderVoteTab();

        bindBodyInputs();
    }

    function bindBodyInputs() {
        const lockInput = document.getElementById('mn-lockup-search');
        if (lockInput) {
            let composing = false;
            lockInput.addEventListener('compositionstart', () => { composing = true; });
            lockInput.addEventListener('compositionend', () => {
                composing = false;
                state.lockupQuery = lockInput.value;
                const tb = document.getElementById('mn-lockup-tbody');
                if (tb) tb.innerHTML = renderLockupRowsHtml();
            });
            lockInput.addEventListener('input', () => {
                if (composing) return;
                state.lockupQuery = lockInput.value;
                const tb = document.getElementById('mn-lockup-tbody');
                if (tb) tb.innerHTML = renderLockupRowsHtml();
            });
        }
        const ipoInput = document.getElementById('mn-ipo-search');
        if (ipoInput) {
            let composing = false;
            ipoInput.addEventListener('compositionstart', () => { composing = true; });
            ipoInput.addEventListener('compositionend', () => {
                composing = false;
                state.ipoQuery = ipoInput.value;
                const tb = document.getElementById('mn-ipo-tbody');
                if (tb) tb.innerHTML = renderIpoRowsHtml();
            });
            ipoInput.addEventListener('input', () => {
                if (composing) return;
                state.ipoQuery = ipoInput.value;
                const tb = document.getElementById('mn-ipo-tbody');
                if (tb) tb.innerHTML = renderIpoRowsHtml();
            });
        }
    }

    function ensureShell() {
        const root = document.getElementById('market-note-container');
        if (!root) return null;
        if (!root.dataset.initialized) {
            const tabs = [
                { id: 'overnight', label: '🌙 야간선물 · 반도체' },
                { id: 'sentiment', label: '🌡️ 공포탐욕 · ADR' },
                { id: 'lockup', label: '🔒 보호예수 해제' },
                { id: 'ipo', label: '🎟️ 공모주 청약' },
                { id: 'valuation', label: '⚖️ 시장 밸류 · 자금' },
                { id: 'customs', label: '🚢 관세청 수출입' },
                { id: 'vote', label: '🎯 롱/숏 투표 · 거꾸로차트' },
            ];
            root.innerHTML = `
                <div class="mn-header-card">
                    <div class="mn-header-top">
                        <div class="mn-title-wrap">
                            <h2>📓 전업 트레이더 증시노트 <span class="mn-badge-risk mn-badge-blue">LIVE 공식 데이터</span></h2>
                            <p class="mn-subtitle">장전 야간선물·반도체 상관 보드, 코스피·코스닥 20일 ADR·공포탐욕, SEIBro 보호예수 해제, 공모주 청약, 시장 밸류에이션, 관세청 수출입, 익일 롱/숏 투표를 한 화면에 통합 제공합니다.</p>
                        </div>
                        <span id="mn-updated-badge" class="mn-updated-badge">데이터 동기화 중...</span>
                    </div>
                    <div class="mn-tabs" id="mn-tabs-bar">
                        ${tabs.map(t => `<button type="button" class="mn-tab-btn ${state.activeTab === t.id ? 'active' : ''}" data-mn-tab="${t.id}">${t.label}</button>`).join('')}
                    </div>
                </div>
                <div class="mn-body" id="mn-body-root"></div>
            `;

            // Single delegated click listener on container (zero inline onclick, zero apostrophe bugs)
            root.addEventListener('click', (ev) => {
                const tabBtn = ev.target.closest('[data-mn-tab]');
                if (tabBtn) {
                    const tid = tabBtn.getAttribute('data-mn-tab');
                    if (tid) {
                        state.activeTab = tid;
                        root.querySelectorAll('.mn-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-mn-tab') === tid));
                        try {
                            const url = new URL(window.location.href);
                            url.searchParams.set('view', 'market-note');
                            url.searchParams.set('tab', tid);
                            window.history.replaceState({}, '', url.toString());
                        } catch (e) {}
                        if (tid === 'vote') {
                            loadVoteData().then(() => renderActiveTabBody());
                        }
                        renderActiveTabBody();
                    }
                    return;
                }
                const scanEl = ev.target.closest('[data-mn-scan]');
                if (scanEl) {
                    openScanner(scanEl.getAttribute('data-mn-scan'), scanEl.getAttribute('data-mn-name'), false);
                    return;
                }
                const invEl = ev.target.closest('[data-mn-invert]');
                if (invEl) {
                    openScanner(invEl.getAttribute('data-mn-invert'), invEl.getAttribute('data-mn-name'), true);
                    return;
                }
                const riskBtn = ev.target.closest('[data-lockup-risk]');
                if (riskBtn) {
                    state.lockupRiskOnly = riskBtn.getAttribute('data-lockup-risk') === '1';
                    renderActiveTabBody();
                    return;
                }
                const ipoSt = ev.target.closest('[data-ipo-st]');
                if (ipoSt) {
                    state.ipoStatus = ipoSt.getAttribute('data-ipo-st') || 'all';
                    renderActiveTabBody();
                    return;
                }
                if (ev.target.closest('#mn-ipo-spac-toggle')) {
                    state.ipoHideSpac = !state.ipoHideSpac;
                    renderActiveTabBody();
                    return;
                }
                const vmBtn = ev.target.closest('[data-val-mkt]');
                if (vmBtn) {
                    state.valMarket = vmBtn.getAttribute('data-val-mkt') || 'kospi';
                    renderActiveTabBody();
                    return;
                }
                const vmetBtn = ev.target.closest('[data-val-met]');
                if (vmetBtn) {
                    state.valMetric = vmetBtn.getAttribute('data-val-met') || 'pbr';
                    renderActiveTabBody();
                    return;
                }
                const voteBtn = ev.target.closest('[data-mn-vote]');
                if (voteBtn) {
                    submitVote(voteBtn.getAttribute('data-mn-vote'));
                    return;
                }
            });

            root.dataset.initialized = '1';
        }
        return root;
    }

    function hideOtherViews() {
        ['default-view-container', 'chart-scanner-container', 'trader-workspace-container', 'quant-hub-container', 'community-hub-container'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }

    window.MarketNote = {
        async open(tabId = 'overnight', updateUrl = true) {
            const validTabs = ['overnight', 'sentiment', 'lockup', 'ipo', 'valuation', 'customs', 'vote'];
            if (validTabs.includes(tabId)) state.activeTab = tabId;
            hideOtherViews();
            const root = ensureShell();
            if (!root) return;
            root.style.display = 'flex';
            root.querySelectorAll('.mn-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-mn-tab') === state.activeTab));

            document.querySelectorAll('.menu-group li').forEach(li => li.classList.remove('active'));
            const mnLi = document.querySelector('#home-menu-list li[data-action="market-note"]');
            if (mnLi) mnLi.classList.add('active');

            if (updateUrl) {
                try {
                    const url = new URL(window.location.href);
                    url.searchParams.set('view', 'market-note');
                    url.searchParams.set('tab', state.activeTab);
                    ['id', 'action', 'name', 'code', 'market'].forEach(k => url.searchParams.delete(k));
                    window.history.pushState({}, '', url.toString());
                } catch (e) {}
            }

            renderActiveTabBody();
            await loadMarketNoteData();
            if (state.activeTab === 'vote') {
                await loadVoteData();
            }
            renderActiveTabBody();
        },

        hide() {
            const root = document.getElementById('market-note-container');
            if (root) root.style.display = 'none';
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        try {
            const sp = new URLSearchParams(window.location.search);
            if (sp.get('view') === 'market-note') {
                const tab = sp.get('tab') || 'overnight';
                setTimeout(() => window.MarketNote.open(tab, false), 60);
            }
        } catch (e) {}
    });
})();
