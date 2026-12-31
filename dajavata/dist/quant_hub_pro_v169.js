/* ==========================================================================
   DAJAVATA v169 Quant Hub Pro Pack (quant_hub_pro_v169.js)
   - CS-07: US Treasury 1M~30Y Par Yield Curve (1W / 1M / 1Y Overlay + Spreads)
   - CS-08: Historical FOMC & US CPI Post-Release Market Reactions (KOSPI/SPX/IXIC/KRW)
   - CS-09: 3-ETF Lump-Sum + Monthly DCA + FX-Adjusted (KRW/USD) Return Comparator
   ========================================================================== */
(function () {
    'use strict';

    const state = {
        ycShow: { latest: true, w1: false, m1: true, m3: false, m6: true, y1: true },
        ycRefKey: 'y1',       // [v195 TV2-10] comparison reference horizon ('w1'|'m1'|'m3'|'m6'|'y1')
        ycViewMode: 'curve',  // [v195 TV2-10] 'curve' | 'diff_bp'
        ycShowTable: true,    // [v195 TV2-10] multi-horizon maturity diff table toggle
        ycHoverIdx: -1,
        mrTab: 'fomc', // 'fomc' | 'cpi'
        etfTickers: ['SPY', 'QQQ', 'SCHD'],
        etfLumpMan: 1000,   // 만원
        etfMonthlyMan: 100, // 만원
        etfYears: 3,
        etfCurrency: 'KRW', // 'KRW' | 'USD'
        etfCommonWindow: false,
        etfCommonMeta: null,
        etfChartMode: 'equity', // [v181 U-06] 'equity' | 'mdd' (Underwater Drawdown)
        etfRfMode: 'auto',      // [v207 P1-10] 'auto' (KRW 3.25% / USD live 3M or 4.0%) | 'zero' (0%)
        etfUrlHydrated: false,
        etfBusy: false,
        etfResult: null,
        etfLastRaw: null,       // [v208 Track B-1] Cached raw candles/fx for instant 0ms Rf Auto <-> 0% recalculation
        etfError: '',
        lastCache: null,
        mrFallbackCache: null,
        mrFetchPromise: null
    };

    const ETF_PRESETS = [
        { label: '미국 대표 3종 (SPY·QQQ·SCHD)', tickers: ['SPY', 'QQQ', 'SCHD'] },
        { label: '한·미 핵심 (TIGER S&P·KODEX200·QQQ)', tickers: ['360750', '069500', 'QQQ'] },
        { label: '한·미·금 분산 (KODEX200·SPY·GLD)', tickers: ['069500', 'SPY', 'GLD'] },
        { label: 'AI 반도체 (NVDA·SOXX·QQQ)', tickers: ['NVDA', 'SOXX', 'QQQ'] }
    ];

    const ETF_COLORS = ['#38bdf8', '#f59e0b', '#10b981'];

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function isUsCode(code) {
        if (typeof window.dajavataIsUsStock === 'function') return window.dajavataIsUsStock(code);
        const c = String(code || '').trim().toUpperCase();
        if (/^\d{6}$/.test(c) || /^Q\d{6}$/.test(c) || /^[0-9][0-9A-Z]{5}$/.test(c)) return false;
        return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c);
    }

    function getApiHost() {
        return (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
            ? 'http://localhost:8001'
            : 'https://dajavata-backend.onrender.com';
    }

    function fmtPctCell(v) {
        if (v == null || !Number.isFinite(Number(v))) return '<span class="qhp-muted">-</span>';
        const n = Number(v);
        const cls = n > 0 ? 'qhp-up' : (n < 0 ? 'qhp-down' : 'qhp-muted');
        return `<span class="${cls}">${n > 0 ? '+' : ''}${n.toFixed(2)}%</span>`;
    }

    function fmtManwon(val) {
        const n = Number(val);
        if (!Number.isFinite(n)) return '-';
        if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(2)}억 원`;
        return `${Math.round(n).toLocaleString('ko-KR')}만 원`;
    }

    // =========================================================================
    // CS-07 + TV2-10 (v195): US Treasury 1M~30Y Par Yield Curve Multi-Date Comparator
    // =========================================================================
    const YC_SERIES_META = [
        { key: 'latest', short: '현재', color: '#38bdf8', dash: '', width: 3 },
        { key: 'w1', short: '1주 전', color: '#10b981', dash: '5,4', width: 2 },
        { key: 'm1', short: '1개월 전', color: '#f59e0b', dash: '4,4', width: 2 },
        { key: 'm3', short: '3개월 전', color: '#ec4899', dash: '6,3', width: 2 },
        { key: 'm6', short: '6개월 전', color: '#22d3ee', dash: '3,3', width: 2 },
        { key: 'y1', short: '1년 전', color: '#a78bfa', dash: '2,3', width: 2 }
    ];

    function getYcAvailableRefKeys(yc) {
        return ['w1', 'm1', 'm3', 'm6', 'y1'].filter(k => yc && yc[k] && Array.isArray(yc[k].values));
    }

    function classifyYieldCurveRegime(yc, refKey) {
        const mats = (yc && Array.isArray(yc.maturities)) ? yc.maturities : [];
        const i2 = mats.indexOf('2Y');
        const i10 = mats.indexOf('10Y');
        const curV = yc && yc.latest && Array.isArray(yc.latest.values) ? yc.latest.values : [];
        const refV = yc && yc[refKey] && Array.isArray(yc[refKey].values) ? yc[refKey].values : [];
        if (i2 < 0 || i10 < 0) return null;
        const c2 = curV[i2], c10 = curV[i10], r2 = refV[i2], r10 = refV[i10];
        if (![c2, c10, r2, r10].every(v => typeof v === 'number' && Number.isFinite(v))) return null;

        const d2 = Math.round((c2 - r2) * 100);
        const d10 = Math.round((c10 - r10) * 100);
        const curSp = Math.round((c10 - c2) * 100);
        const refSp = Math.round((r10 - r2) * 100);
        const dSp = curSp - refSp; // >0 steepening, <0 flattening
        const avgMove = (d2 + d10) / 2;

        let code = 'parallel';
        let label = '⚪ 평행 이동 (Parallel Shift)';
        let tone = 'is-info';
        let desc = '단기·장기 금리가 유사한 폭으로 함께 움직였습니다.';

        if (Math.abs(dSp) <= 5) {
            code = 'parallel';
            label = avgMove > 5 ? '⚪ 상방 평행 이동 (Parallel Up)' : (avgMove < -5 ? '⚪ 하방 평행 이동 (Parallel Down)' : '⚪ 보합·평행 유지');
            tone = 'is-info';
            desc = '전 만기 구간이 큰 기울기 변화 없이 평행하게 이동했습니다.';
        } else if (dSp > 5) {
            if (avgMove <= 0 || (d2 < 0 && Math.abs(d2) > Math.abs(d10))) {
                code = 'bull_steepening';
                label = '🟢 강세 스티프닝 (Bull Steepening)';
                tone = 'is-ok';
                desc = '단기 금리가 더 빠르게 하락 — 연준 금리 인하 기대 또는 경기 둔화 선반영 국면.';
            } else {
                code = 'bear_steepening';
                label = '🟠 약세 스티프닝 (Bear Steepening)';
                tone = 'is-warn';
                desc = '장기 금리가 더 가파르게 상승 — 인플레이션·재정적자·장기 성장 압력 반영 국면.';
            }
        } else {
            if (avgMove <= 0 || (d10 < 0 && Math.abs(d10) >= Math.abs(d2))) {
                code = 'bull_flattening';
                label = '🔵 강세 플래트닝 (Bull Flattening)';
                tone = 'is-info';
                desc = '장기 금리가 더 빠르게 하락 — 장기 경기 둔화 우려·안전자산(장기채) 매수 유입.';
            } else {
                code = 'bear_flattening';
                label = '🔴 약세 플래트닝 (Bear Flattening)';
                tone = 'is-warn';
                desc = '단기 금리가 더 빠르게 상승 — 연준 매파적 긴축 경계·단기 유동성 압박 국면.';
            }
        }
        return { code, label, tone, desc, d2, d10, curSp, refSp, dSp };
    }

    function buildYieldCurveDiffSvg(yc, refKey) {
        const mats = Array.isArray(yc.maturities) ? yc.maturities : [];
        const curVals = (yc.latest && yc.latest.values) || [];
        const refVals = (yc[refKey] && yc[refKey].values) || [];
        if (!mats.length || !curVals.length || !refVals.length) {
            return '<div class="qhp-muted" style="padding:16px;">비교할 과거 수익률 곡선 데이터가 없습니다.</div>';
        }
        const diffs = mats.map((m, i) => {
            const a = curVals[i], b = refVals[i];
            return (typeof a === 'number' && typeof b === 'number') ? Math.round((a - b) * 100) : null;
        });
        const finiteDiffs = diffs.filter(v => v != null);
        if (!finiteDiffs.length) return '';

        const maxAbs = Math.max(20, Math.ceil(Math.max(...finiteDiffs.map(Math.abs)) / 20) * 20);
        const W = 820, H = 240, padL = 52, padR = 24, padT = 22, padB = 34;
        const plotW = W - padL - padR, plotH = H - padT - padB;
        const zeroY = padT + plotH / 2;
        const yAt = (bp) => zeroY - (bp / maxAbs) * (plotH / 2 - 4);
        const stepX = plotW / mats.length;
        const barW = Math.max(14, Math.min(36, stepX * 0.56));

        const isLight = document.body.classList.contains('light-theme');
        const gridColor = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.18)';
        const axisText = isLight ? '#334155' : '#94a3b8';

        let gridSvg = '';
        [-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs].forEach(bp => {
            const y = yAt(bp);
            gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${bp === 0 ? axisText : gridColor}" stroke-width="${bp === 0 ? 1.4 : 1}" ${bp === 0 ? '' : 'stroke-dasharray="3,3"'}/>`;
            gridSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${axisText}" font-size="11" font-weight="600">${bp > 0 ? '+' : ''}${Math.round(bp)}bp</text>`;
        });

        let barsSvg = '';
        mats.forEach((m, idx) => {
            const cx = padL + (idx + 0.5) * stepX;
            const bp = diffs[idx];
            barsSvg += `<text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="${axisText}" font-size="11" font-weight="700">${esc(m)}</text>`;
            if (bp == null) return;
            const yVal = yAt(bp);
            const topY = Math.min(zeroY, yVal);
            const bh = Math.max(2, Math.abs(yVal - zeroY));
            const isGlYc = !!(document.body && document.body.classList.contains('global-colors-theme'));
            const fill = bp >= 0
                ? (isGlYc ? (isLight ? '#059669' : '#10b981') : (isLight ? '#dc2626' : '#f87171'))
                : (isGlYc ? (isLight ? '#dc2626' : '#ef4444') : (isLight ? '#2563eb' : '#60a5fa'));
            barsSvg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" opacity="0.86" data-yc-idx="${idx}" style="cursor:pointer;"/>`;
            const lblY = bp >= 0 ? topY - 5 : topY + bh + 12;
            barsSvg += `<text x="${cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" fill="${fill}" font-size="10.5" font-weight="700">${bp > 0 ? '+' : ''}${bp}</text>`;
        });

        return `
            <svg viewBox="0 0 ${W} ${H}" class="qhp-svg-chart" id="qhp-yc-svg" role="img" aria-label="미국 국채 만기별 금리 변화폭(bp)">
                ${gridSvg}
                ${barsSvg}
            </svg>
        `;
    }

    function buildYieldCurveSvg(yc, refKey) {
        const mats = Array.isArray(yc.maturities) ? yc.maturities : [];
        if (!mats.length) return '';

        const seriesDefs = YC_SERIES_META
            .map(m => ({ ...m, label: `${m.short} (${yc[m.key] && yc[m.key].date || '-'})` }))
            .filter(s => state.ycShow[s.key] && yc[s.key] && Array.isArray(yc[s.key].values));

        const allVals = [];
        seriesDefs.forEach(s => {
            yc[s.key].values.forEach(v => { if (typeof v === 'number' && Number.isFinite(v)) allVals.push(v); });
        });
        if (!allVals.length) return '<div class="qhp-muted" style="padding:16px;">수익률 곡선 데이터가 없습니다.</div>';

        const minV = Math.floor((Math.min(...allVals) - 0.25) * 4) / 4;
        const maxV = Math.ceil((Math.max(...allVals) + 0.25) * 4) / 4;
        const span = Math.max(0.5, maxV - minV);

        const W = 820;
        const H = 240;
        const padL = 46;
        const padR = 24;
        const padT = 18;
        const padB = 34;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        const xAt = (idx) => padL + (mats.length > 1 ? (idx / (mats.length - 1)) * plotW : plotW / 2);
        const yAt = (v) => padT + (1 - (v - minV) / span) * plotH;

        const isLight = document.body.classList.contains('light-theme');
        const gridColor = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.18)';
        const axisText = isLight ? '#334155' : '#94a3b8';

        // Y-axis grid lines (5 steps)
        let gridSvg = '';
        for (let i = 0; i <= 4; i++) {
            const val = minV + (span * i) / 4;
            const y = yAt(val);
            gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${gridColor}" stroke-width="1"/>`;
            gridSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${axisText}" font-size="11" font-weight="600">${val.toFixed(2)}%</text>`;
        }

        // X-axis maturity labels
        let xSvg = '';
        mats.forEach((m, idx) => {
            const x = xAt(idx);
            xSvg += `<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="${axisText}" font-size="11" font-weight="700">${esc(m)}</text>`;
        });

        // [v195 TV2-10] Spread difference ribbon shading between 'latest' and selected reference curve
        let ribbonSvg = '';
        if (state.ycShow.latest && refKey && state.ycShow[refKey] && yc.latest && yc[refKey]) {
            const curV = yc.latest.values || [];
            const refV = yc[refKey].values || [];
            for (let i = 0; i < mats.length - 1; i++) {
                const c0 = curV[i], c1 = curV[i + 1], r0 = refV[i], r1 = refV[i + 1];
                if (![c0, c1, r0, r1].every(v => typeof v === 'number' && Number.isFinite(v))) continue;
                const avgD = ((c0 - r0) + (c1 - r1)) / 2;
                const isGlRib = !!(document.body && document.body.classList.contains('global-colors-theme'));
                const fill = avgD >= 0
                    ? (isGlRib ? (isLight ? 'rgba(5, 150, 105, 0.12)' : 'rgba(16, 185, 129, 0.14)') : (isLight ? 'rgba(239, 68, 68, 0.11)' : 'rgba(248, 113, 113, 0.12)'))
                    : (isGlRib ? (isLight ? 'rgba(220, 38, 38, 0.11)' : 'rgba(239, 68, 68, 0.12)') : (isLight ? 'rgba(37, 99, 235, 0.11)' : 'rgba(56, 189, 248, 0.12)'));
                const poly = `${xAt(i).toFixed(1)},${yAt(c0).toFixed(1)} ${xAt(i + 1).toFixed(1)},${yAt(c1).toFixed(1)} ${xAt(i + 1).toFixed(1)},${yAt(r1).toFixed(1)} ${xAt(i).toFixed(1)},${yAt(r0).toFixed(1)}`;
                ribbonSvg += `<polygon points="${poly}" fill="${fill}"/>`;
            }
        }

        // Curves + points
        let pathsSvg = '';
        seriesDefs.forEach(s => {
            const vals = yc[s.key].values;
            const pts = [];
            vals.forEach((v, idx) => {
                if (typeof v === 'number' && Number.isFinite(v)) {
                    pts.push({ x: xAt(idx), y: yAt(v), v, idx });
                }
            });
            if (pts.length >= 2) {
                const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
                pathsSvg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
            }
            if (s.key === 'latest') {
                pts.forEach(pt => {
                    pathsSvg += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${s.color}" stroke="${isLight ? '#ffffff' : '#0f172a'}" stroke-width="1.5"/>`;
                });
            }
        });

        // Interactive hover hit targets per maturity column
        let hitsSvg = '';
        const colW = plotW / Math.max(1, mats.length - 1);
        mats.forEach((m, idx) => {
            const x = xAt(idx);
            const rx = Math.max(padL, x - colW / 2);
            const rw = Math.min(W - padR - rx, colW);
            hitsSvg += `<rect x="${rx.toFixed(1)}" y="${padT}" width="${rw.toFixed(1)}" height="${plotH}" fill="transparent" data-yc-idx="${idx}" style="cursor:crosshair;"/>`;
        });

        return `
            <svg viewBox="0 0 ${W} ${H}" class="qhp-svg-chart" id="qhp-yc-svg" role="img" aria-label="미국 국채 1M~30Y 수익률 곡선">
                ${gridSvg}
                ${ribbonSvg}
                ${xSvg}
                ${pathsSvg}
                ${hitsSvg}
            </svg>
        `;
    }

    function renderYieldCurveCard(yc) {
        const bodyRoot = document.getElementById('qh-body-root');
        if (!bodyRoot || !yc || !Array.isArray(yc.maturities)) return;

        let card = document.getElementById('qhp-yield-curve-card');
        if (!card) {
            card = document.createElement('section');
            card.id = 'qhp-yield-curve-card';
            card.className = 'qhp-card';
            card.setAttribute('data-qhp-preserve', '1');
            bodyRoot.insertBefore(card, bodyRoot.firstChild);
        }

        const availRefs = getYcAvailableRefKeys(yc);
        if (!availRefs.includes(state.ycRefKey)) {
            state.ycRefKey = availRefs.includes('y1') ? 'y1' : (availRefs[availRefs.length - 1] || 'm1');
        }
        const refKey = state.ycRefKey;
        const refMeta = YC_SERIES_META.find(m => m.key === refKey) || { short: '1년 전' };
        const regime = classifyYieldCurveRegime(yc, refKey);

        const sp10_2 = yc.spread_10y_2y;
        const sp10_3m = yc.spread_10y_3m;
        const isInv = !!yc.inverted;
        const latestVals = (yc.latest && yc.latest.values) || [];
        const refVals = (yc[refKey] && yc[refKey].values) || [];

        const matPills = yc.maturities.map((m, idx) => {
            const cur = latestVals[idx];
            const prevR = refVals[idx];
            const bpDiff = (typeof cur === 'number' && typeof prevR === 'number') ? Math.round((cur - prevR) * 100) : null;
            return `
                <div class="qhp-mat-cell" data-yc-cell="${idx}">
                    <span class="qhp-mat-k">${esc(m)}</span>
                    <strong class="qhp-mat-v">${typeof cur === 'number' ? cur.toFixed(2) + '%' : '-'}</strong>
                    <span class="qhp-mat-d ${bpDiff != null ? (bpDiff >= 0 ? 'qhp-up' : 'qhp-down') : 'qhp-muted'}">${bpDiff != null ? (bpDiff >= 0 ? '+' : '') + bpDiff + 'bp(' + refKey.toUpperCase() + ')' : ''}</span>
                </div>
            `;
        }).join('');

        const availCheckboxes = YC_SERIES_META
            .filter(m => yc[m.key] && Array.isArray(yc[m.key].values))
            .map(m => `
                <label class="qhp-chk">
                    <input type="checkbox" data-yc-toggle="${m.key}"${state.ycShow[m.key] ? ' checked' : ''}>
                    <span class="qhp-swatch" style="background:${m.color};"></span>
                    ${esc(m.short)} (${esc(yc[m.key].date || '-')})
                </label>
            `).join('');

        const refBtns = availRefs.map(k => {
            const m = YC_SERIES_META.find(x => x.key === k);
            return `<button type="button" class="qhp-yc-ref-btn${refKey === k ? ' active' : ''}" data-yc-ref="${k}">${esc(m ? m.short : k)}</button>`;
        }).join('');

        const fmtBpCell = (a, b) => {
            if (typeof a !== 'number' || typeof b !== 'number') return '<td class="qhp-muted">-</td>';
            const d = Math.round((a - b) * 100);
            const cls = d > 0 ? 'qhp-up' : (d < 0 ? 'qhp-down' : 'qhp-muted');
            return `<td class="${cls}">${d > 0 ? '+' : ''}${d}bp</td>`;
        };

        const histTableHtml = state.ycShowTable ? `
            <div class="qhp-yc-table-wrap" id="qhp-yc-hist-table">
                <table class="qhp-yc-table">
                    <thead>
                        <tr>
                            <th>만기</th>
                            <th>현재 (${esc(yc.latest && yc.latest.date || '-')})</th>
                            ${availRefs.map(k => {
                                const m = YC_SERIES_META.find(x => x.key === k);
                                return `<th class="${k === refKey ? 'is-ref-col' : ''}">${esc(m ? m.short : k)} 대비</th>`;
                            }).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${yc.maturities.map((mat, idx) => `
                            <tr data-yc-row="${idx}">
                                <td><strong>${esc(mat)}</strong></td>
                                <td><b>${typeof latestVals[idx] === 'number' ? latestVals[idx].toFixed(2) + '%' : '-'}</b></td>
                                ${availRefs.map(k => fmtBpCell(latestVals[idx], yc[k] && yc[k].values ? yc[k].values[idx] : null)).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        ` : '';

        const chartSvg = state.ycViewMode === 'diff_bp'
            ? buildYieldCurveDiffSvg(yc, refKey)
            : buildYieldCurveSvg(yc, refKey);

        card.innerHTML = `
            <div class="qhp-card-head">
                <div>
                    <h3 class="qhp-card-title">📐 미국 국채 수익률 곡선 (1M ~ 30Y 만기 구조 · 시점별 비교)</h3>
                    <div class="qhp-card-sub">출처: US Treasury 공식 일별 Par Yield Curve · 기준일 <strong>${esc(yc.updated || '-')}</strong></div>
                </div>
                <div class="qhp-badges">
                    <span class="qhp-pill-badge ${isInv ? 'is-warn' : 'is-ok'}">
                        10Y-2Y: ${sp10_2 != null ? (sp10_2 >= 0 ? '+' : '') + sp10_2.toFixed(2) + '%p' : '-'} (${isInv ? '역전 경보' : '정상 우상향'})
                    </span>
                    <span class="qhp-pill-badge is-info">
                        10Y-3M: ${sp10_3m != null ? (sp10_3m >= 0 ? '+' : '') + sp10_3m.toFixed(2) + '%p' : '-'}
                    </span>
                    <button type="button" class="qhp-action-btn" id="qhp-jump-etf-comp" title="ETF 3종 거치+적립+환율 비교기로 이동">📈 ETF 3종 비교기 →</button>
                </div>
            </div>
            ${regime ? `
                <div class="qhp-yc-regime-bar" id="qhp-yc-regime-bar">
                    <div class="qhp-yc-regime-main">
                        <span class="qhp-pill-badge ${regime.tone}">${esc(regime.label)}</span>
                        <span class="qhp-yc-regime-metrics">
                            ${esc(refMeta.short)} 대비:
                            <b>2Y ${regime.d2 >= 0 ? '+' : ''}${regime.d2}bp</b> ·
                            <b>10Y ${regime.d10 >= 0 ? '+' : ''}${regime.d10}bp</b> ·
                            <b>장단기차(10Y-2Y) ${regime.refSp >= 0 ? '+' : ''}${regime.refSp}bp → ${regime.curSp >= 0 ? '+' : ''}${regime.curSp}bp (${regime.dSp >= 0 ? '+' : ''}${regime.dSp}bp)</b>
                        </span>
                        <button type="button" class="qhp-action-btn" id="qhp-yc-regime-etf-btn" style="margin-left:auto;padding:4px 10px;font-size:11.5px;" title="현재 수익률 곡선 국면에 맞춘 대표 3-ETF 비교를 원클릭으로 실행합니다">📊 국면 대응 3-ETF 비교</button>
                    </div>
                    <div class="qhp-yc-regime-desc">${esc(regime.desc)}</div>
                </div>
            ` : ''}
            <div class="qhp-yc-controls-row">
                <div class="qhp-yc-ref-group">
                    <span class="qhp-yc-ctrl-lbl">비교 기준:</span>
                    ${refBtns}
                </div>
                <div class="qhp-yc-mode-group">
                    <button type="button" class="qhp-yc-mode-btn${state.ycViewMode === 'curve' ? ' active' : ''}" data-yc-mode="curve">📈 수익률 곡선</button>
                    <button type="button" class="qhp-yc-mode-btn${state.ycViewMode === 'diff_bp' ? ' active' : ''}" data-yc-mode="diff_bp">📊 만기별 변화폭 (bp)</button>
                    <button type="button" class="qhp-yc-mode-btn${state.ycShowTable ? ' active' : ''}" id="qhp-yc-table-toggle">📋 시점 비교표</button>
                </div>
            </div>
            <div class="qhp-toggle-bar">
                ${availCheckboxes}
                <span class="qhp-hover-readout" id="qhp-yc-hover-readout">차트 위에 마우스를 올리면 만기별 기간 변화를 비교합니다</span>
            </div>
            <div class="qhp-chart-box">${chartSvg}</div>
            <div class="qhp-mat-grid">${matPills}</div>
            ${histTableHtml}
        `;

        card.querySelectorAll('[data-yc-toggle]').forEach(chk => {
            chk.addEventListener('change', () => {
                const k = chk.getAttribute('data-yc-toggle');
                if (k) {
                    state.ycShow[k] = !!chk.checked;
                    renderYieldCurveCard(yc);
                }
            });
        });

        card.querySelectorAll('[data-yc-ref]').forEach(btn => {
            btn.addEventListener('click', () => {
                const k = btn.getAttribute('data-yc-ref');
                if (k && yc[k]) {
                    state.ycRefKey = k;
                    state.ycShow[k] = true;
                    renderYieldCurveCard(yc);
                }
            });
        });

        card.querySelectorAll('[data-yc-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                const m = btn.getAttribute('data-yc-mode');
                if (m === 'curve' || m === 'diff_bp') {
                    state.ycViewMode = m;
                    renderYieldCurveCard(yc);
                }
            });
        });

        const tblBtn = card.querySelector('#qhp-yc-table-toggle');
        if (tblBtn) {
            tblBtn.addEventListener('click', () => {
                state.ycShowTable = !state.ycShowTable;
                renderYieldCurveCard(yc);
            });
        }

        const jumpBtn = card.querySelector('#qhp-jump-etf-comp');
        if (jumpBtn) {
            jumpBtn.addEventListener('click', () => {
                if (window.QuantHub && typeof window.QuantHub.navigate === 'function') {
                    window.QuantHub.navigate('quant-etf-finder');
                    setTimeout(() => {
                        const target = document.getElementById('qhp-etf-compare-card');
                        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 220);
                }
            });
        }
        // [v219 Track C-3] Yield Curve Regime -> 3-ETF 1-Click Presets (CS-07)
        const regEtfBtn = card.querySelector('#qhp-yc-regime-etf-btn');
        if (regEtfBtn && regime) {
            regEtfBtn.addEventListener('click', () => {
                const rCode = String(regime.code || '').toLowerCase();
                const lbl = String(regime.label || '').toLowerCase();
                let presetSyms = ['SPY', 'QQQ', 'IEF'];
                if (isInv || rCode === 'inversion' || lbl.includes('역전') || lbl.includes('inversion')) presetSyms = ['SHY', 'IEF', 'XLP'];
                else if (rCode === 'bull_steepening' || lbl.includes('강세 스티프닝') || lbl.includes('불 스티프닝') || lbl.includes('bull steep')) presetSyms = ['TLT', 'QQQ', 'GLD'];
                else if (rCode === 'bear_steepening' || lbl.includes('약세 스티프닝') || lbl.includes('베어 스티프닝') || lbl.includes('bear steep')) presetSyms = ['SHY', 'XLE', 'XLF'];
                else if (rCode === 'bull_flattening' || rCode === 'bear_flattening' || lbl.includes('플래트닝') || lbl.includes('flat')) presetSyms = ['IEF', 'QQQ', 'XLV'];
                state.etfTickers = presetSyms.slice();
                if (window.QuantHub && typeof window.QuantHub.navigate === 'function') {
                    window.QuantHub.navigate('quant-etf-finder');
                    setTimeout(() => {
                        const target = document.getElementById('qhp-etf-compare-card');
                        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        const runBtn = document.getElementById('qhp-etf-run-btn');
                        if (runBtn) runBtn.click();
                    }, 260);
                }
            });
        }

        const readout = card.querySelector('#qhp-yc-hover-readout');
        const showMatReadout = (idx) => {
            if (!readout || !Number.isFinite(idx) || idx < 0 || idx >= yc.maturities.length) return;
            const mat = yc.maturities[idx];
            const vNow = yc.latest && yc.latest.values ? yc.latest.values[idx] : null;
            const fmtD = (a, b) => (typeof a === 'number' && typeof b === 'number') ? `${(a - b) >= 0 ? '+' : ''}${Math.round((a - b) * 100)}bp` : '-';
            const parts = availRefs.map(k => {
                const m = YC_SERIES_META.find(x => x.key === k);
                const vv = yc[k] && yc[k].values ? yc[k].values[idx] : null;
                return `${m ? m.short : k} ${fmtD(vNow, vv)}`;
            });
            readout.textContent = `[${mat}] 현재 ${typeof vNow === 'number' ? vNow.toFixed(2) + '%' : '-'} · ${parts.join(' · ')}`;
            card.querySelectorAll('.qhp-mat-cell').forEach((c, ci) => c.classList.toggle('is-active', ci === idx));
            card.querySelectorAll('tr[data-yc-row]').forEach((r, ri) => r.classList.toggle('is-active', ri === idx));
        };
        card.querySelectorAll('[data-yc-idx]').forEach(el => {
            const idx = Number(el.getAttribute('data-yc-idx'));
            el.addEventListener('mouseenter', () => showMatReadout(idx));
            el.addEventListener('click', () => showMatReadout(idx));
        });
        card.querySelectorAll('.qhp-mat-cell').forEach((cell, ci) => {
            cell.style.cursor = 'pointer';
            cell.addEventListener('click', () => showMatReadout(ci));
        });
    }

    // =========================================================================
    // CS-08: Historical FOMC & US CPI Market Reactions Table
    // =========================================================================
    function renderMacroReactionsCard(mr) {
        const bodyRoot = document.getElementById('qh-body-root');
        if (!bodyRoot || !mr) return;
        if (state.activeTab && state.activeTab !== 'quant-calendar') return;

        let card = document.getElementById('qhp-macro-reactions-card');
        if (!card) {
            card = document.createElement('section');
            card.id = 'qhp-macro-reactions-card';
            card.className = 'qhp-card';
            card.setAttribute('data-qhp-preserve', '1');
            const beatBar = document.getElementById('qh-cal-beat-summary');
            if (beatBar && beatBar.parentNode) {
                beatBar.parentNode.insertBefore(card, beatBar.nextSibling);
            } else {
                bodyRoot.appendChild(card);
            }
        }

        const activeKey = state.mrTab === 'cpi' ? 'cpi' : 'fomc';
        const bucket = mr[activeKey] || { count: 0, summary: {}, rows: [] };
        const sum = bucket.summary || {};
        const rows = Array.isArray(bucket.rows) ? bucket.rows : [];

        const kpiCard = (title, obj) => {
            const avg = obj && obj.avg != null ? `${obj.avg >= 0 ? '+' : ''}${obj.avg.toFixed(2)}%` : '-';
            const up = obj && obj.upRate != null ? `상승확률 ${obj.upRate.toFixed(0)}%` : '';
            const cls = obj && obj.avg != null ? (obj.avg >= 0 ? 'qhp-up' : 'qhp-down') : 'qhp-muted';
            return `
                <div class="qhp-kpi-mini">
                    <span class="qhp-kpi-k">${esc(title)}</span>
                    <strong class="qhp-kpi-v ${cls}">${avg}</strong>
                    <span class="qhp-kpi-s">${up}</span>
                </div>
            `;
        };

        card.innerHTML = `
            <div class="qhp-card-head">
                <div>
                    <h3 class="qhp-card-title">📊 과거 FOMC · 미국 CPI 발표 직후 실측 시장 반응</h3>
                    <div class="qhp-card-sub">최근 ${bucket.count}회 완료 일정 기준 · 미국(+1D 발표 당일 종가) / 코스피(+1D 익영업일 종가) 인과 집계 · 기준 ${esc(mr.updated || '-')}</div>
                </div>
                <div class="qhp-seg-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected="${activeKey === 'fomc' ? 'true' : 'false'}" class="qhp-seg-btn${activeKey === 'fomc' ? ' active' : ''}" data-mr-tab="fomc">🏛️ FOMC 금리결정</button>
                    <button type="button" role="tab" aria-selected="${activeKey === 'cpi' ? 'true' : 'false'}" class="qhp-seg-btn${activeKey === 'cpi' ? ' active' : ''}" data-mr-tab="cpi">🔥 미국 CPI 물가</button>
                </div>
            </div>
            <div class="qhp-kpi-row">
                ${kpiCard('🇰🇷 코스피 +1D 평균', sum.kospi_1d)}
                ${kpiCard('🇰🇷 코스피 +5D 평균', sum.kospi_5d)}
                ${kpiCard('🇺🇸 S&P500 +1D 평균', sum.spx_1d)}
                ${kpiCard('🇺🇸 나스닥 +1D 평균', sum.ixic_1d)}
                ${kpiCard('💱 원/달러 +1D 평균', sum.fx_1d)}
            </div>
            <div class="qhp-table-wrap">
                <table class="qhp-table">
                    <thead>
                        <tr>
                            <th>발표일</th>
                            <th>코스피 +1D</th>
                            <th>코스피 +5D</th>
                            <th>S&amp;P500 +1D</th>
                            <th>S&amp;P500 +5D</th>
                            <th>나스닥 +1D</th>
                            <th>원/달러 +1D</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(r => `
                            <tr>
                                <td class="qhp-date-cell">${esc(r.date)}</td>
                                <td>${fmtPctCell(r.kospi_1d)}</td>
                                <td>${fmtPctCell(r.kospi_5d)}</td>
                                <td>${fmtPctCell(r.spx_1d)}</td>
                                <td>${fmtPctCell(r.spx_5d)}</td>
                                <td>${fmtPctCell(r.ixic_1d)}</td>
                                <td>${fmtPctCell(r.fx_1d)}</td>
                            </tr>
                        `).join('') || '<tr><td colspan="7" style="text-align:center; padding:14px;" class="qhp-muted">집계된 과거 발표 반응 데이터가 아직 없습니다.</td></tr>'}
                    </tbody>
                </table>
            </div>
        `;

        card.querySelectorAll('[data-mr-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.mrTab = btn.getAttribute('data-mr-tab') || 'fomc';
                renderMacroReactionsCard(mr);
            });
        });
    }

    // =========================================================================
    // CS-09: 3-ETF Lump-Sum + Monthly DCA + FX-Adjusted Comparator
    // =========================================================================
    async function fetchDailyCandles(code, periodType) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean) return [];
        const pt = periodType || 'dayCandle';
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 25000);
        try {
            const res = await fetch(`${getApiHost()}/api/chart/${encodeURIComponent(clean)}?periodType=${encodeURIComponent(pt)}`, { signal: ctrl.signal });
            clearTimeout(tid);
            if (!res.ok) return [];
            const data = await res.json();
            const raw = Array.isArray(data.priceInfos) ? data.priceInfos : [];
            return raw.map(item => {
                const rawD = String(item.localDate || item.date || item.time || '');
                const iso = /^\d{8}$/.test(rawD) ? `${rawD.slice(0, 4)}-${rawD.slice(4, 6)}-${rawD.slice(6, 8)}` : rawD.slice(0, 10);
                const c = Number(item.closePrice ?? item.close);
                return (iso.length === 10 && Number.isFinite(c) && c > 0) ? { date: iso, close: c } : null;
            }).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
        } catch (e) {
            clearTimeout(tid);
            return [];
        }
    }

    function computeXirrWithMeta(cashflows) {
        if (!Array.isArray(cashflows) || cashflows.length < 2) return { value: null, reason: 'short_span' };
        const t0 = cashflows[0].ts;
        const yrs = cashflows.map(cf => (cf.ts - t0) / (365.25 * 86400000));
        if (yrs[yrs.length - 1] < 0.08) return { value: null, reason: 'short_span' };
        const hasNeg = cashflows.some(cf => cf.amt < 0);
        const hasPos = cashflows.some(cf => cf.amt > 0);
        if (!hasNeg || !hasPos) return { value: null, reason: 'no_sign_change' };
        const evalNpv = (rate) => {
            let npv = 0, dnpv = 0;
            for (let i = 0; i < cashflows.length; i++) {
                const denom = Math.pow(1 + rate, yrs[i]);
                if (!Number.isFinite(denom) || denom <= 0) return { npv: NaN, dnpv: NaN };
                npv += cashflows[i].amt / denom;
                dnpv -= (yrs[i] * cashflows[i].amt) / (denom * (1 + rate));
            }
            return { npv, dnpv };
        };
        let r = 0.08;
        for (let iter = 0; iter < 40; iter++) {
            const { npv, dnpv } = evalNpv(r);
            if (!Number.isFinite(npv)) break;
            if (Math.abs(npv) < 1e-6) return { value: r * 100, reason: null };
            if (!Number.isFinite(dnpv) || Math.abs(dnpv) < 1e-10) break;
            const nextR = r - npv / dnpv;
            if (!Number.isFinite(nextR) || nextR <= -0.98 || nextR > 20) break;
            r = nextR;
        }
        // [v180 D-13] Bisection fallback over [-0.95, 10] so deep drawdowns never return unconverged +8.00%
        let lo = -0.95, hi = 10.0;
        let fLo = evalNpv(lo).npv;
        let fHi = evalNpv(hi).npv;
        if (Number.isFinite(fLo) && Number.isFinite(fHi) && fLo * fHi <= 0) {
            for (let iter = 0; iter < 60; iter++) {
                const mid = (lo + hi) * 0.5;
                const fMid = evalNpv(mid).npv;
                if (!Number.isFinite(fMid)) return { value: null, reason: 'not_converged' };
                if (Math.abs(fMid) < 1e-6 || (hi - lo) < 1e-7) return { value: mid * 100, reason: null };
                if (fLo * fMid <= 0) { hi = mid; fHi = fMid; } else { lo = mid; fLo = fMid; }
            }
        }
        return { value: null, reason: 'not_converged' };
    }

    function computeXirrPct(cashflows) {
        return computeXirrWithMeta(cashflows).value;
    }

    function simulateLumpDca(candles, fxMap, isUs, lumpMan, monthlyMan, years, currencyMode, windowOverride) {
        if (!Array.isArray(candles) || candles.length < 10) return null;
        const endDate = (windowOverride && windowOverride.endDate) || candles[candles.length - 1].date;
        const endTs = Date.parse(endDate + 'T00:00:00Z');
        const startCutoff = (windowOverride && windowOverride.startDate)
            || new Date(endTs - years * 365.25 * 86400000).toISOString().slice(0, 10);
        const slice = candles.filter(c => c.date >= startCutoff && c.date <= endDate);
        if (slice.length < 8) return null;

        const hasFxData = !!(fxMap && fxMap.size > 0);
        const applyFx = (currencyMode === 'KRW' && isUs && hasFxData);
        const sortedFx = applyFx ? Array.from(fxMap.entries()).sort((a, b) => a[0].localeCompare(b[0])) : [];
        let fxCursor = 0;
        let lastFx = 0;
        const getFxAtOrBefore = (d) => {
            while (fxCursor < sortedFx.length && sortedFx[fxCursor][0] <= d) {
                lastFx = sortedFx[fxCursor][1];
                fxCursor++;
            }
            return lastFx;
        };

        let shares = 0;
        let invested = 0;
        let lastMonth = '';
        let peakPx = 0;
        let maxDd = 0;
        const curve = [];
        const cashflows = [];
        let firstInvested = false;
        let fxStartDate = null;

        let firstPx = 0;
        let lastPx = 0;
        const navPrices = [];
        for (let i = 0; i < slice.length; i++) {
            const bar = slice[i];
            let px = bar.close;
            if (applyFx) {
                const fxVal = getFxAtOrBefore(bar.date);
                if (!(fxVal > 0)) continue; // [v176 D-03] Never look ahead to future FX dates before first FX observation
                if (!fxStartDate) fxStartDate = bar.date;
                px = bar.close * fxVal;
            }
            if (!(px > 0)) continue;
            navPrices.push(px);
            if (!(firstPx > 0)) firstPx = px;
            lastPx = px;
            const barTs = Date.parse(bar.date + 'T00:00:00Z');
            // [v178 B-19] Track actual first invested bar so causal FX skips never double-invest monthlyMan on Day 1
            const isFirstBar = !firstInvested;
            if (!firstInvested) {
                firstInvested = true;
                if (lumpMan > 0) {
                    shares += lumpMan / px;
                    invested += lumpMan;
                    cashflows.push({ ts: barTs, amt: -lumpMan });
                }
            }
            const ym = bar.date.slice(0, 7);
            if (monthlyMan > 0 && ym !== lastMonth) {
                lastMonth = ym;
                if (!isFirstBar || lumpMan === 0) {
                    shares += monthlyMan / px;
                    invested += monthlyMan;
                    cashflows.push({ ts: barTs, amt: -monthlyMan });
                }
            }
            // Pure unit-NAV drawdown (never masked by monthly cash inflows)
            if (px > peakPx) peakPx = px;
            const dd = peakPx > 0 ? ((px - peakPx) / peakPx) * 100 : 0;
            if (dd < maxDd) maxDd = dd;
            const equity = shares * px;
            curve.push({ date: bar.date, ts: barTs, equity, invested, unitDd: dd });
        }

        if (!curve.length || invested <= 0) return null;
        const finalEq = curve[curve.length - 1].equity;
        const totalRet = ((finalEq - invested) / invested) * 100;
        const rawSpanYrs = (curve[curve.length - 1].ts - curve[0].ts) / (365.25 * 86400000);
        const spanDays = Math.max(1, Math.round(rawSpanYrs * 365.25));
        const isShortSpan = rawSpanYrs < 0.25;
        const actualYears = Math.max(0.25, rawSpanYrs);
        const installmentCount = cashflows.length;
        cashflows.push({ ts: curve[curve.length - 1].ts, amt: finalEq });
        const xirrMeta = computeXirrWithMeta(cashflows);
        const xirr = xirrMeta.value;
        const xirrConverged = xirr != null && Number.isFinite(xirr);
        const unitCagr = (firstPx > 0 && lastPx > 0)
            ? ((Math.pow(Math.max(0.01, lastPx / firstPx), 1 / actualYears) - 1) * 100)
            : null;
        const isDcaMode = monthlyMan > 0;
        const fallbackAnnRet = (Math.pow(Math.max(0.01, finalEq / invested), 1 / actualYears) - 1) * 100;
        // [v223 B02 / v233 A03] Never label an unconverged/short-span DCA fallback as XIRR; preserve lump-sum CAGR & converged DCA XIRR identically
        const cagr = (!isDcaMode && isShortSpan && unitCagr != null)
            ? unitCagr
            : (xirrConverged
                ? xirr
                : (isDcaMode ? null : fallbackAnnRet));

        // [v204 Track B-2 / v207 P1-10] Causal unit-NAV risk-adjusted metrics with explicit Rf (Auto vs 0%), short-history protection, and sample Sortino
        const navRets = [];
        for (let i = 1; i < navPrices.length; i++) {
            if (navPrices[i - 1] > 0 && navPrices[i] > 0) navRets.push((navPrices[i] / navPrices[i - 1]) - 1);
        }
        const enoughSample = navRets.length >= 25 && rawSpanYrs >= 0.08;
        const barsPerYr = (enoughSample && rawSpanYrs > 0)
            ? Math.max(12, Math.min(260, navRets.length / rawSpanYrs))
            : 252;
        const meanNavR = navRets.length ? navRets.reduce((a, b) => a + b, 0) / navRets.length : 0;
        const varNav = navRets.length > 1 ? navRets.reduce((a, b) => a + (b - meanNavR) * (b - meanNavR), 0) / (navRets.length - 1) : 0;
        const annVol = enoughSample ? Math.sqrt(Math.max(0, varNav) * barsPerYr) * 100 : null;
        const downBars = navRets.filter(r => r < 0);
        const downDenom = Math.max(1, navRets.length - 1);
        const downSq = downBars.reduce((a, b) => a + b * b, 0) / downDenom;
        const downAnnVol = enoughSample ? Math.sqrt(Math.max(0, downSq) * barsPerYr) * 100 : null;
        const baseAnnRet = unitCagr != null ? unitCagr : (cagr != null ? cagr : fallbackAnnRet);
        const resolveAutoRf = () => {
            if (currencyMode === 'KRW') return 3.25;
            try {
                const yc = state.lastCache && state.lastCache.money_flow && state.lastCache.money_flow.treasuryYieldCurve;
                const latest = yc && yc.latest;
                const idx3m = (yc && Array.isArray(yc.maturities)) ? yc.maturities.indexOf('3M') : 1;
                const targetIdx = idx3m >= 0 ? idx3m : 1;
                const vals = latest && (Array.isArray(latest.values) ? latest.values : (Array.isArray(latest.rates) ? latest.rates : null));
                const rawRf = (vals && vals.length > targetIdx) ? vals[targetIdx] : null;
                // [v223 B03] Reject null/empty string so Number(null)===0 never masquerades as 0% Treasury yield (explicit numeric 0 remains valid)
                if (rawRf !== null && rawRf !== undefined && rawRf !== '' && Number.isFinite(Number(rawRf))) {
                    return Number(rawRf);
                }
            } catch (e) {}
            return 4.0;
        };
        const rfPct = state.etfRfMode === 'zero' ? 0 : resolveAutoRf();
        const excessAnnRet = baseAnnRet - rfPct;
        const sharpe = (enoughSample && annVol != null && annVol > 0.1) ? (excessAnnRet / annVol) : null;
        const sortino = !enoughSample ? null : (downBars.length === 0 && excessAnnRet > 0 ? Infinity : (downAnnVol != null && downAnnVol > 0.1 ? (excessAnnRet / downAnnVol) : null));
        const calmar = (enoughSample && Math.abs(maxDd) > 0.1) ? (baseAnnRet / Math.abs(maxDd)) : null;

        return {
            startDate: curve[0].date,
            endDate: curve[curve.length - 1].date,
            fxStartDate: fxStartDate || null,
            invested,
            finalEquity: finalEq,
            totalRet,
            cagr,
            xirr,
            unitCagr,
            annVol,
            rfPct,
            sharpe,
            sortino,
            calmar,
            enoughSample,
            spanDays,
            isShortSpan,
            installmentCount,
            fallbackAnnRet,
            metricType: isDcaMode ? (xirrConverged ? 'XIRR' : 'XIRR_UNAVAILABLE') : 'CAGR',
            xirrConverged,
            xirrReason: xirrMeta.reason,
            maxDd,
            curve,
            fxAdjusted: applyFx,
            fxFailed: (currencyMode === 'KRW' && isUs && !hasFxData)
        };
    }

    function buildEtfCompareSvg(results) {
        const valid = results.filter(r => r && r.sim && r.sim.curve && r.sim.curve.length >= 2);
        if (!valid.length) return '';

        const isMddMode = state.etfChartMode === 'mdd';
        const W = 820;
        const H = 220;
        const padL = 64;
        const padR = 20;
        const padT = 16;
        const padB = 30;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        // [v202 P1-6] Precompute pure Unit-NAV underwater drawdown (%) matching summary table MDD identically
        const ddMaps = isMddMode ? valid.map(r => {
            let pk = 0;
            return r.sim.curve.map(pt => {
                if (Number.isFinite(pt.unitDd)) return { ts: pt.ts, date: pt.date, dd: pt.unitDd };
                if (pt.equity > pk) pk = pt.equity;
                const dd = pk > 0 ? ((pt.equity / pk) - 1) * 100 : 0;
                return { ts: pt.ts, date: pt.date, dd };
            });
        }) : null;

        let minV = isMddMode ? -5 : Infinity;
        let maxV = isMddMode ? 0 : -Infinity;
        let minTs = Infinity;
        let maxTs = -Infinity;
        valid.forEach((r, idx) => {
            const c = r.sim.curve;
            for (let i = 0; i < c.length; i++) {
                const pt = c[i];
                if (pt.ts < minTs) minTs = pt.ts;
                if (pt.ts > maxTs) maxTs = pt.ts;
                if (isMddMode) {
                    const dd = ddMaps[idx][i].dd;
                    if (dd < minV) minV = dd;
                } else {
                    if (pt.equity < minV) minV = pt.equity;
                    if (pt.equity > maxV) maxV = pt.equity;
                    if (pt.invested < minV) minV = pt.invested;
                    if (pt.invested > maxV) maxV = pt.invested;
                }
            }
        });
        if (!Number.isFinite(minV) || !Number.isFinite(maxV) || !Number.isFinite(minTs)) return '';
        const span = Math.max(1, maxV - minV);
        const tsSpan = Math.max(86400000, maxTs - minTs);
        const yAt = (v) => padT + (1 - (v - minV) / span) * plotH;
        const xAt = (ts) => padL + ((ts - minTs) / tsSpan) * plotW;

        const isLight = document.body.classList.contains('light-theme');
        const gridColor = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.18)';
        const axisText = isLight ? '#334155' : '#94a3b8';

        let gridSvg = '';
        for (let i = 0; i <= 4; i++) {
            const val = minV + (span * i) / 4;
            const y = yAt(val);
            gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${gridColor}" stroke-width="1"/>`;
            const lbl = isMddMode ? `${val.toFixed(0)}%` : `${Math.round(val).toLocaleString('ko-KR')}만`;
            gridSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${axisText}" font-size="11.5" font-weight="600">${lbl}</text>`;
        }

        let linesSvg = '';
        if (isMddMode) {
            const y0 = yAt(0);
            linesSvg += `<line x1="${padL}" y1="${y0.toFixed(1)}" x2="${W - padR}" y2="${y0.toFixed(1)}" stroke="${axisText}" stroke-width="1.3" stroke-dasharray="4,4"/>`;
            valid.forEach((r, idx) => {
                const c = ddMaps[idx];
                const step = Math.max(1, Math.floor(c.length / 100));
                const pts = [];
                for (let i = 0; i < c.length; i += step) {
                    pts.push(`${i === 0 ? 'M' : 'L'}${xAt(c[i].ts).toFixed(1)},${yAt(c[i].dd).toFixed(1)}`);
                }
                pts.push(`L${xAt(c[c.length - 1].ts).toFixed(1)},${yAt(c[c.length - 1].dd).toFixed(1)}`);
                linesSvg += `<path d="${pts.join(' ')}" fill="none" stroke="${r.color || ETF_COLORS[0]}" stroke-width="2.4" stroke-linecap="round"/>`;
            });
        } else {
            // Principal baseline (dashed gray) from longest valid series
            const baseCurve = valid.reduce((a, b) => (b.sim.curve.length > a.sim.curve.length ? b : a), valid[0]).sim.curve;
            const stepB = Math.max(1, Math.floor(baseCurve.length / 90));
            const basePts = [];
            for (let i = 0; i < baseCurve.length; i += stepB) {
                basePts.push(`${i === 0 ? 'M' : 'L'}${xAt(baseCurve[i].ts).toFixed(1)},${yAt(baseCurve[i].invested).toFixed(1)}`);
            }
            const lastIdx = baseCurve.length - 1;
            basePts.push(`L${xAt(baseCurve[lastIdx].ts).toFixed(1)},${yAt(baseCurve[lastIdx].invested).toFixed(1)}`);
            linesSvg = `<path d="${basePts.join(' ')}" fill="none" stroke="${axisText}" stroke-width="1.5" stroke-dasharray="4,4"/>`;

            valid.forEach((r) => {
                const c = r.sim.curve;
                const step = Math.max(1, Math.floor(c.length / 100));
                const pts = [];
                for (let i = 0; i < c.length; i += step) {
                    pts.push(`${i === 0 ? 'M' : 'L'}${xAt(c[i].ts).toFixed(1)},${yAt(c[i].equity).toFixed(1)}`);
                }
                pts.push(`L${xAt(c[c.length - 1].ts).toFixed(1)},${yAt(c[c.length - 1].equity).toFixed(1)}`);
                linesSvg += `<path d="${pts.join(' ')}" fill="none" stroke="${r.color || ETF_COLORS[0]}" stroke-width="2.6" stroke-linecap="round"/>`;
            });
        }

        const dStart = new Date(minTs).toISOString().slice(0, 10);
        const dEnd = new Date(maxTs).toISOString().slice(0, 10);
        // [v175 U-09] Interactive date-aligned hover/touch columns (24 slices across time axis)
        const sliceN = 24;
        let hitSlices = '';
        const sliceW = plotW / sliceN;
        for (let s = 0; s < sliceN; s++) {
            const sx = padL + s * sliceW;
            const sTs = minTs + ((s + 0.5) / sliceN) * tsSpan;
            hitSlices += `<rect x="${sx.toFixed(1)}" y="${padT}" width="${sliceW.toFixed(1)}" height="${plotH}" fill="transparent" data-etf-slice-ts="${Math.round(sTs)}" data-etf-slice-x="${(sx + sliceW / 2).toFixed(1)}" style="cursor:crosshair;"/>`;
        }
        return `
            <svg viewBox="0 0 ${W} ${H}" class="qhp-svg-chart" id="qhp-etf-svg" role="img" aria-label="ETF 3종 거치 및 적립식 수익률 비교 곡선">
                ${gridSvg}
                ${linesSvg}
                <line id="qhp-etf-xhair" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="3,3" style="display:none;"/>
                ${hitSlices}
                <text x="${padL}" y="${H - 8}" fill="${axisText}" font-size="11.5" font-weight="600">${esc(dStart)}</text>
                <text x="${W - padR}" y="${H - 8}" text-anchor="end" fill="${axisText}" font-size="11.5" font-weight="600">${esc(dEnd)}</text>
            </svg>
        `;
    }

    async function runEtfComparison() {
        if (state.etfBusy) return;
        const tickers = state.etfTickers.map(t => String(t || '').trim().toUpperCase()).filter(Boolean).slice(0, 3);
        if (!tickers.length) {
            state.etfError = '최소 1개 이상의 ETF 또는 종목 티커를 입력해 주세요.';
            renderEtfCompareCard();
            return;
        }
        const lumpV = Math.max(0, Number(state.etfLumpMan) || 0);
        const monthlyV = Math.max(0, Number(state.etfMonthlyMan) || 0);
        if (lumpV <= 0 && monthlyV <= 0) {
            state.etfError = '초기 거치금 또는 월 적립금 중 하나 이상을 0보다 크게 입력해 주세요.';
            renderEtfCompareCard();
            return;
        }
        state.etfBusy = true;
        state.etfError = '';
        renderEtfCompareCard();

        try {
            const needFx = state.etfCurrency === 'KRW' && tickers.some(isUsCode);
            // [v207 P1-10] Post-v196 dayCandle natively serves 5Y daily bars, so 1Y/3Y/5Y stay consistent on daily candles
            const ptForYears = state.etfYears > 5 ? 'weekCandle' : 'dayCandle';
            const [fxCandles, ...seriesList] = await Promise.all([
                needFx ? fetchDailyCandles('KRW=X', ptForYears) : Promise.resolve([]),
                ...tickers.map(t => fetchDailyCandles(t, ptForYears))
            ]);
            const fxMap = new Map();
            fxCandles.forEach(b => fxMap.set(b.date, b.close));
            const fxDatesSorted = Array.from(fxMap.keys()).sort();
            const firstFxDate = fxDatesSorted.length ? fxDatesSorted[0] : '';

            // [v177 N-05] Order-invariant common observation window intersection (no synthetic bars fabricated)
            let commonOverride = null;
            state.etfCommonMeta = null;
            if (state.etfCommonWindow) {
                const validRanges = [];
                tickers.forEach((code, idx) => {
                    const cArr = seriesList[idx];
                    if (!Array.isArray(cArr) || cArr.length < 10) return;
                    const lastD = cArr[cArr.length - 1].date;
                    const cutoffD = new Date(Date.parse(lastD + 'T00:00:00Z') - state.etfYears * 365.25 * 86400000).toISOString().slice(0, 10);
                    let firstD = (cArr.find(b => b.date >= cutoffD) || cArr[0]).date;
                    if (state.etfCurrency === 'KRW' && isUsCode(code) && firstFxDate && firstFxDate > firstD) {
                        firstD = firstFxDate;
                    }
                    validRanges.push({ start: firstD, end: lastD });
                });
                if (validRanges.length >= 2) {
                    const cStart = validRanges.map(x => x.start).sort()[validRanges.length - 1];
                    const cEnd = validRanges.map(x => x.end).sort()[0];
                    if (cStart && cEnd && cStart < cEnd) {
                        commonOverride = { startDate: cStart, endDate: cEnd };
                        state.etfCommonMeta = { startDate: cStart, endDate: cEnd };
                    }
                }
            }

            state.etfLastRaw = { tickers, fxMap, seriesList, lumpV, monthlyV, years: state.etfYears, currency: state.etfCurrency, commonOverride };
            const results = tickers.map((code, idx) => ({
                code,
                color: ETF_COLORS[idx % ETF_COLORS.length],
                sim: simulateLumpDca(
                    seriesList[idx],
                    fxMap,
                    isUsCode(code),
                    lumpV,
                    monthlyV,
                    state.etfYears,
                    state.etfCurrency,
                    commonOverride
                )
            }));

            if (!results.some(r => r.sim)) {
                state.etfError = '실측 시세를 불러오지 못했습니다. 티커를 확인하거나 잠시 후 다시 실행해 주세요.';
                state.etfResult = null;
            } else {
                state.etfResult = results;
            }
        } catch (e) {
            state.etfError = '시뮬레이션 조회 중 네트워크 오류가 발생했습니다.';
            state.etfResult = null;
        } finally {
            state.etfBusy = false;
            if (state.activeTab === 'quant-etf-finder') renderEtfCompareCard();
        }
    }

    function renderEtfCompareCard() {
        const bodyRoot = document.getElementById('qh-body-root');
        if (!bodyRoot) return;
        if (state.activeTab && state.activeTab !== 'quant-etf-finder') return;

        let card = document.getElementById('qhp-etf-compare-card');
        if (!card) {
            card = document.createElement('section');
            card.id = 'qhp-etf-compare-card';
            card.className = 'qhp-card';
            card.setAttribute('data-qhp-preserve', '1');
            bodyRoot.insertBefore(card, bodyRoot.firstChild);
        }

        const resHtml = state.etfBusy
            ? '<div class="qhp-loading">⏳ 실측 일봉·환율 데이터를 불러와 거치+적립 수익률을 계산 중입니다...</div>'
            : state.etfError
                ? `<div class="qhp-err">${esc(state.etfError)}</div>`
                : state.etfResult
                    ? (() => {
                        const finiteTotalRet = (r) => (r && r.sim && Number.isFinite(r.sim.totalRet) ? r.sim.totalRet : -Infinity);
                        const validSorted = state.etfResult.filter(r => r && r.sim).sort((a, b) => finiteTotalRet(b) - finiteTotalRet(a));
                        const top2Btn = validSorted.length >= 2
                            ? `<button type="button" class="qhp-preset-btn" id="qhp-etf-open-compare-btn" data-top1="${esc(validSorted[0].code)}" data-top2="${esc(validSorted[1].code)}" title="1위(${esc(validSorted[0].code)}) 차트에 2위(${esc(validSorted[1].code)}) 비교 오버레이를 얹어 AI 차트 스캐너에서 엽니다">📈 1·2위 차트 비교 열기</button><button type="button" class="qhp-preset-btn" id="qhp-etf-open-xray-btn" title="비교 중인 ETF 종목들을 포트폴리오 X-Ray로 넘겨 상관계수·효율적 프론티어 정밀 진단">🧪 X-Ray 정밀 진단</button>`
                            : '';
                        const rfUsed = validSorted.length && validSorted[0].sim && Number.isFinite(validSorted[0].sim.rfPct) ? validSorted[0].sim.rfPct : (state.etfRfMode === 'zero' ? 0 : (state.etfCurrency === 'KRW' ? 3.25 : 4.0));
                        const hasShortSpan = validSorted.some(r => r && r.sim && r.sim.isShortSpan);
                        const currencyNotice = state.etfCurrency !== 'KRW'
                            ? `<div id="qhp-etf-currency-notice" class="qhp-muted" style="font-size:11.5px;margin-bottom:6px;padding:5px 9px;border-radius:7px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.22);">💱 <strong>원통화 기준 (환율 미적용):</strong> 금액(만 원)은 입력 원금 단위의 가정 평가액이며, 실제 원화 환산 수익률은 상단 <b>🇰🇷 원화(KRW) 환산</b> 버튼으로 비교할 수 있습니다.${hasShortSpan ? ' · <b>⚠️ 91일 미만 단기 표본은 연환산 수익률이 보수적 최소기간(0.25년) 기준으로 통일됩니다.</b>' : ''}</div>`
                            : (hasShortSpan ? `<div id="qhp-etf-currency-notice" class="qhp-muted" style="font-size:11.5px;margin-bottom:6px;padding:5px 9px;border-radius:7px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.28);">⚠️ <strong>단기 표본 안내:</strong> 91일 미만 단기 거치식은 표시 CAGR과 Sharpe 분자를 동일 최소기간(0.25년)으로 통일해 연환산 과장을 방지합니다.</div>` : '');
                        return `
                        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
                            ${state.etfCommonWindow && state.etfCommonMeta ? `<div id="qhp-etf-common-info" class="qhp-common-info-bar" style="margin:0; flex:1;">📅 <strong>공통 관측 구간:</strong> ${esc(state.etfCommonMeta.startDate)} ~ ${esc(state.etfCommonMeta.endDate)} (가상 봉 보간 없음 · 종목 순서 무관 동일 기준)</div>` : '<span></span>'}
                            <div style="display:inline-flex; gap:6px; flex-wrap:wrap; align-items:center;">
                                <button type="button" class="qhp-preset-btn${state.etfChartMode !== 'mdd' ? ' active' : ''}" id="qhp-etf-mode-eq" title="누적 평가금 및 투자원금 수익곡선 보기">📈 수익곡선</button>
                                <button type="button" class="qhp-preset-btn${state.etfChartMode === 'mdd' ? ' active' : ''}" id="qhp-etf-mode-mdd" title="전고점 대비 낙폭(Underwater MDD %) 추이 비교">🌊 낙폭(MDD)</button>
                                <button type="button" class="qhp-preset-btn${state.etfRfMode !== 'zero' ? ' active' : ''}" id="qhp-etf-rf-auto" title="무위험수익률(Rf) 자동 차감 (원화 3.25% / 달러 최신 3M 국채·4.0%, 포트폴리오 X-Ray 동일 기준)">⚖️ Rf 자동(${state.etfRfMode !== 'zero' ? rfUsed.toFixed(2) + '%' : (state.etfCurrency === 'KRW' ? '3.25%' : '4.0%')})</button>
                                <button type="button" class="qhp-preset-btn${state.etfRfMode === 'zero' ? ' active' : ''}" id="qhp-etf-rf-zero" title="무위험수익률(Rf) 0% 기준 단순 샤프 계산">Rf 0%</button>
                                <button type="button" class="qhp-preset-btn" id="qhp-etf-share-url-btn" title="현재 3종 ETF 비교 설정을 URL 링크로 복사">🔗 비교 링크 복사</button>
                                ${top2Btn}
                            </div>
                        </div>
                        ${currencyNotice}
                        <div class="qhp-hover-readout" id="qhp-etf-hover-readout" style="margin-bottom:6px;">${state.etfChartMode === 'mdd' ? '차트 위에 마우스를 올리면 날짜별 3종 ETF 전고점 대비 낙폭(Underwater MDD %)을 비교합니다' : '차트 위에 마우스를 올리거나 탭하면 날짜별 3종 ETF 평가금과 투자원금을 비교합니다'}</div>
                        <div class="qhp-chart-box">${buildEtfCompareSvg(state.etfResult)}</div>
                        <div class="qhp-table-wrap">
                            <table class="qhp-table">
                                <thead>
                                    <tr>
                                        <th>ETF / 종목</th>
                                        <th>기간</th>
                                        <th>총 투자원금</th>
                                        <th>최종 평가액</th>
                                        <th>누적 수익률</th>
                                        <th title="${state.etfMonthlyMan > 0 ? '월 적립식 현금흐름 반영 연환산 수익률(XIRR). 각 셀에 마우스를 올리면 단위가격 CAGR도 확인 가능' : '거치식 연환산 복리 수익률(CAGR)'}">${state.etfMonthlyMan > 0 ? '연환산 XIRR' : '연환산 CAGR'}</th>
                                        <th>최대낙폭 MDD</th>
                                        <th title="단위가격 기준 연환산 샤프(Sharpe, Rf=${rfUsed.toFixed(2)}%) · 칼마(Calmar=CAGR/|MDD|) · 연변동성">위험조정 (Sharpe/Calmar)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${state.etfResult.map(r => {
                                        if (!r.sim) {
                                            return `<tr><td><strong>${esc(r.code)}</strong></td><td colspan="7" class="qhp-muted">데이터 조회 불가</td></tr>`;
                                        }
                                        const xirrReasonLabel = (rsn) => {
                                            if (rsn === 'short_span') return '단기 표본';
                                            if (rsn === 'no_sign_change') return '현금흐름 단방향';
                                            return '미수렴';
                                        };
                                        const isXirrUnavail = r.sim.metricType === 'XIRR_UNAVAILABLE' || (state.etfMonthlyMan > 0 && !r.sim.xirrConverged);
                                        const annTip = isXirrUnavail
                                            ? `XIRR 산출 불가 (${xirrReasonLabel(r.sim.xirrReason)} · 표본 ${r.sim.spanDays}일, ETF XIRR 최소 0.08년/29일 · X-Ray 최소 0.05년/19일) · 누적수익률: ${r.sim.totalRet >= 0 ? '+' : ''}${r.sim.totalRet.toFixed(2)}%${r.sim.unitCagr != null ? ` · 단위가격 CAGR: ${r.sim.unitCagr >= 0 ? '+' : ''}${r.sim.unitCagr.toFixed(2)}%` : ''}`
                                            : (r.sim.unitCagr != null && r.sim.cagr != null
                                                ? `${r.sim.metricType || 'XIRR'}: ${r.sim.cagr >= 0 ? '+' : ''}${r.sim.cagr.toFixed(2)}% · 단위가격 CAGR: ${r.sim.unitCagr >= 0 ? '+' : ''}${r.sim.unitCagr.toFixed(2)}%`
                                                : '');
                                        const annCellHtml = isXirrUnavail
                                            ? `<span class="qhp-muted" style="font-size:11px;font-weight:700;" data-xirr-unavail="1">산출 불가 (${xirrReasonLabel(r.sim.xirrReason)})</span>`
                                            : fmtPctCell(r.sim.cagr);
                                        const sortinoTxt = r.sim.sortino === Infinity ? '∞' : (r.sim.sortino != null ? r.sim.sortino.toFixed(2) : '-');
                                        const riskTip = r.sim.enoughSample === false
                                            ? '표본 25거래일 미만으로 연환산 위험지표 생략'
                                            : `무위험수익률 Rf=${Number(r.sim.rfPct || 0).toFixed(2)}% · 연변동성 ${r.sim.annVol != null ? r.sim.annVol.toFixed(1) + '%' : '-'} · Sortino ${sortinoTxt}`;
                                        const riskTxt = r.sim.enoughSample === false
                                            ? '표본 부족'
                                            : `${r.sim.sharpe != null ? r.sim.sharpe.toFixed(2) : '-'} / ${r.sim.calmar != null ? r.sim.calmar.toFixed(2) : '-'}`;
                                        return `
                                            <tr>
                                                <td><span class="qhp-swatch" style="background:${r.color};"></span><strong>${esc(r.code)}</strong>${r.sim.fxAdjusted ? ' <span class="qhp-fx-tag">환율반영</span>' : (r.sim.fxFailed ? ' <span class="qhp-muted" style="font-size:10.5px;">(환율 미수신)</span>' : '')}</td>
                                                <td class="qhp-date-cell">${esc(r.sim.startDate)}~${esc(r.sim.endDate)}</td>
                                                <td>${fmtManwon(r.sim.invested)}</td>
                                                <td><strong>${fmtManwon(r.sim.finalEquity)}</strong></td>
                                                <td>${fmtPctCell(r.sim.totalRet)}</td>
                                                <td title="${esc(annTip)}">${annCellHtml}</td>
                                                <td><span class="qhp-down">${r.sim.maxDd.toFixed(1)}%</span></td>
                                                <td title="${esc(riskTip)}" style="font-variant-numeric:tabular-nums;"><strong>${riskTxt}</strong> ${r.sim.enoughSample === false ? '' : `<span class="qhp-muted" style="font-size:10.5px;">(σ ${r.sim.annVol != null ? r.sim.annVol.toFixed(0) : '-'}%)</span>`}</td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                        <details id="qhp-etf-audit-details" style="margin-top:8px;font-size:11.5px;border:1px solid rgba(148,163,184,0.22);border-radius:8px;padding:6px 10px;">
                            <summary style="cursor:pointer;font-weight:700;user-select:none;">🔍 계산 근거 · 현금흐름 검산 (첫 투자일 · 납입 횟수 · 환율 시작일 · XIRR 수렴 여부)</summary>
                            <div style="margin-top:6px;overflow-x:auto;">
                                <table class="qhp-table" style="min-width:0 !important;width:100% !important;font-size:11px;">
                                    <thead>
                                        <tr>
                                            <th>종목</th>
                                            <th>첫 투자일</th>
                                            <th>납입 횟수</th>
                                            <th>환율 시작일</th>
                                            <th>표본 일수</th>
                                            <th>누적 수익률</th>
                                            <th>XIRR/CAGR 상태</th>
                                            <th>단위가격 CAGR</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${state.etfResult.filter(r => r && r.sim).map(r => {
                                            const s = r.sim;
                                            const stTxt = state.etfMonthlyMan > 0
                                                ? (s.xirrConverged ? `XIRR 수렴 (${s.xirr >= 0 ? '+' : ''}${s.xirr.toFixed(2)}%)` : `산출 불가 (${s.xirrReason === 'short_span' ? '단기 표본 <29일' : (s.xirrReason === 'no_sign_change' ? '현금흐름 단방향' : '미수렴')})`)
                                                : `거치식 CAGR (${s.cagr != null ? ((s.cagr >= 0 ? '+' : '') + s.cagr.toFixed(2) + '%') : '-'})`;
                                            return `<tr>
                                                <td><strong>${esc(r.code)}</strong></td>
                                                <td>${esc(s.startDate)}</td>
                                                <td>${s.installmentCount || 1}회</td>
                                                <td>${esc(s.fxStartDate || (s.fxAdjusted ? s.startDate : '미적용'))}</td>
                                                <td>${s.spanDays}일</td>
                                                <td>${fmtPctCell(s.totalRet)}</td>
                                                <td>${esc(stTxt)}</td>
                                                <td>${s.unitCagr != null ? fmtPctCell(s.unitCagr) : '-'}</td>
                                            </tr>`;
                                        }).join('')}
                                    </tbody>
                                </table>
                                <div class="qhp-muted" style="margin-top:4px;font-size:10.5px;">※ 기준 안내: ETF 비교 XIRR은 최소 0.08년(약 29일) 이상 현금흐름 수렴 시 산출하며, 포트폴리오 X-Ray XIRR은 최소 0.05년(약 19일) 이상 기준을 사용합니다. 미수렴·단기 표본은 누적 수익률과 단위가격 CAGR을 함께 참고하세요.</div>
                            </div>
                        </details>
                    `;
                    })()
                    : '<div class="qhp-muted" style="padding:10px 2px;">프리셋을 선택하거나 티커 3종·투자 금액을 입력한 뒤 <strong>[비교 실행]</strong>을 누르면 실측 주가와 환율을 반영해 비교합니다.</div>';

        card.innerHTML = `
            <div class="qhp-card-head">
                <div>
                    <h3 class="qhp-card-title">📈 ETF 3종 거치 + 적립식(DCA) · 환율 반영 수익률 비교기</h3>
                    <div class="qhp-card-sub">실측 일봉 + USD/KRW 환율(KRW=X) 기반 · 점선=누적 투자원금</div>
                </div>
                <div class="qhp-presets">
                    ${ETF_PRESETS.map((pr, idx) => `<button type="button" class="qhp-preset-btn" data-etf-preset="${idx}">${esc(pr.label)}</button>`).join('')}
                </div>
            </div>
            <div class="qhp-etf-form">
                <div class="qhp-etf-inputs">
                    ${[0, 1, 2].map(i => `
                        <label class="qhp-field">
                            <span>종목 ${i + 1}</span>
                            <input type="text" class="qhp-inp" data-etf-t="${i}" value="${esc(state.etfTickers[i] || '')}" placeholder="예: SPY / 360750">
                        </label>
                    `).join('')}
                    <label class="qhp-field">
                        <span>초기 거치(만원)</span>
                        <input type="number" class="qhp-inp" id="qhp-etf-lump" min="0" step="100" value="${state.etfLumpMan}">
                    </label>
                    <label class="qhp-field">
                        <span>월 적립(만원)</span>
                        <input type="number" class="qhp-inp" id="qhp-etf-monthly" min="0" step="10" value="${state.etfMonthlyMan}">
                    </label>
                    <label class="qhp-field">
                        <span>기간</span>
                        <select class="qhp-inp" id="qhp-etf-years">
                            <option value="1"${state.etfYears === 1 ? ' selected' : ''}>1년</option>
                            <option value="3"${state.etfYears === 3 ? ' selected' : ''}>3년</option>
                            <option value="5"${state.etfYears === 5 ? ' selected' : ''}>5년</option>
                        </select>
                    </label>
                    <label class="qhp-field">
                        <span>통화 기준</span>
                        <select class="qhp-inp" id="qhp-etf-curr">
                            <option value="KRW"${state.etfCurrency === 'KRW' ? ' selected' : ''}>🇰🇷 원화(환율 반영)</option>
                            <option value="USD"${state.etfCurrency === 'USD' ? ' selected' : ''}>🇺🇸 원통화 그대로</option>
                        </select>
                    </label>
                    <label class="qhp-chk" style="align-self:flex-end; padding-bottom:6px; white-space:nowrap;" title="모든 종목의 데이터가 동시에 존재하는 공통 기간으로 맞춰 비교 (결측 구간 가상 보간 없음)">
                        <input type="checkbox" id="qhp-etf-common-window"${state.etfCommonWindow ? ' checked' : ''}>📅 공통 관측일 맞춤
                    </label>
                    <button type="button" class="qhp-run-btn" id="qhp-etf-run-btn"${state.etfBusy ? ' disabled' : ''}>${state.etfBusy ? '계산 중...' : '▶ 비교 실행'}</button>
                </div>
            </div>
            ${resHtml}
        `;

        card.querySelectorAll('[data-etf-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-etf-preset'));
                if (ETF_PRESETS[idx]) {
                    state.etfTickers = ETF_PRESETS[idx].tickers.slice();
                    runEtfComparison();
                }
            });
        });

        card.querySelectorAll('[data-etf-t]').forEach(inp => {
            inp.addEventListener('input', () => {
                const idx = Number(inp.getAttribute('data-etf-t'));
                state.etfTickers[idx] = inp.value.trim().toUpperCase();
            });
        });

        const lumpEl = card.querySelector('#qhp-etf-lump');
        if (lumpEl) lumpEl.addEventListener('change', () => { state.etfLumpMan = Math.max(0, Number(lumpEl.value) || 0); });
        const monEl = card.querySelector('#qhp-etf-monthly');
        if (monEl) monEl.addEventListener('change', () => { state.etfMonthlyMan = Math.max(0, Number(monEl.value) || 0); });
        const yrEl = card.querySelector('#qhp-etf-years');
        if (yrEl) yrEl.addEventListener('change', () => { state.etfYears = Number(yrEl.value) || 3; });
        const curEl = card.querySelector('#qhp-etf-curr');
        if (curEl) curEl.addEventListener('change', () => { state.etfCurrency = curEl.value || 'KRW'; });
        const cwEl = card.querySelector('#qhp-etf-common-window');
        if (cwEl) cwEl.addEventListener('change', () => {
            state.etfCommonWindow = !!cwEl.checked;
            if (state.etfResult) runEtfComparison();
        });

        const runBtn = card.querySelector('#qhp-etf-run-btn');
        if (runBtn) runBtn.addEventListener('click', runEtfComparison);

        // [v181 U-06] Equity vs Underwater MDD mode toggle + Share URL copy
        const modeEqBtn = card.querySelector('#qhp-etf-mode-eq');
        if (modeEqBtn) modeEqBtn.addEventListener('click', () => {
            if (state.etfChartMode !== 'equity') { state.etfChartMode = 'equity'; renderEtfCompareCard(); }
        });
        const modeMddBtn = card.querySelector('#qhp-etf-mode-mdd');
        if (modeMddBtn) modeMddBtn.addEventListener('click', () => {
            if (state.etfChartMode !== 'mdd') { state.etfChartMode = 'mdd'; renderEtfCompareCard(); }
        });
        const recomputeCachedEtfRf = () => {
            const raw = state.etfLastRaw;
            if (!raw || !Array.isArray(raw.tickers)) {
                if (state.etfResult) runEtfComparison();
                else renderEtfCompareCard();
                return;
            }
            state.etfResult = raw.tickers.map((code, idx) => ({
                code,
                color: ETF_COLORS[idx % ETF_COLORS.length],
                sim: simulateLumpDca(raw.seriesList[idx], raw.fxMap, isUsCode(code), raw.lumpV, raw.monthlyV, raw.years, raw.currency, raw.commonOverride)
            }));
            renderEtfCompareCard();
        };
        const rfAutoBtn = card.querySelector('#qhp-etf-rf-auto');
        if (rfAutoBtn) rfAutoBtn.addEventListener('click', () => {
            if (state.etfRfMode !== 'auto') { state.etfRfMode = 'auto'; recomputeCachedEtfRf(); }
        });
        const rfZeroBtn = card.querySelector('#qhp-etf-rf-zero');
        if (rfZeroBtn) rfZeroBtn.addEventListener('click', () => {
            if (state.etfRfMode !== 'zero') { state.etfRfMode = 'zero'; recomputeCachedEtfRf(); }
        });
        const openXrayBtn = card.querySelector('#qhp-etf-open-xray-btn');
        if (openXrayBtn) {
            openXrayBtn.addEventListener('click', () => {
                const validRes = (state.etfResult || []).filter(r => r && r.sim);
                if (!validRes.length) return;
                const wEach = Math.floor(100 / validRes.length);
                const holdings = validRes.map((r, idx) => ({
                    code: r.code,
                    name: r.label || r.code,
                    weight: idx === 0 ? (100 - wEach * (validRes.length - 1)) : wEach
                }));
                const ctxOpts = {
                    label: `${validRes.map(r => r.code).join('·')} (3-ETF 비교)`,
                    years: state.etfYears,
                    lumpMan: state.etfLumpMan,
                    monthlyMan: state.etfMonthlyMan,
                    fxMode: state.etfCurrency === 'KRW' ? 'unhedged' : 'hedged'
                };
                const openX = () => {
                    if (window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                        window.DajavataSuite.openXrayWithHoldings(holdings, ctxOpts);
                    }
                };
                if (typeof window.ensureSuiteLoaded === 'function') Promise.resolve(window.ensureSuiteLoaded()).then(openX);
                else openX();
            });
        }
        const shareUrlBtn = card.querySelector('#qhp-etf-share-url-btn');
        if (shareUrlBtn) shareUrlBtn.addEventListener('click', () => {
            const p = new URLSearchParams();
            p.set('view', 'quant');
            p.set('tab', 'quant-etf-finder');
            p.set('etfs', state.etfTickers.filter(Boolean).join(','));
            p.set('lump', String(state.etfLumpMan));
            p.set('mon', String(state.etfMonthlyMan));
            p.set('yr', String(state.etfYears));
            p.set('cur', state.etfCurrency);
            if (state.etfCommonWindow) p.set('cw', '1');
            if (state.etfChartMode === 'mdd') p.set('mdd', '1');
            if (state.etfRfMode === 'zero') p.set('rf', '0');
            const shareUrl = `${window.location.origin}/?${p.toString()}`;
            const done = (ok) => {
                shareUrlBtn.textContent = ok ? '✅ 링크 복사됨' : '⚠️ 복사 불가 (주소창 확인)';
                setTimeout(() => { if (shareUrlBtn) shareUrlBtn.textContent = '🔗 비교 링크 복사'; }, 2400);
            };
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(shareUrl).then(() => done(true)).catch(() => done(false));
            } else {
                done(false);
            }
        });

        // [v179 U-06] Enter key inside any ETF input syncs values & immediately runs comparison
        card.querySelectorAll('.qhp-inp').forEach(el => {
            el.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                card.querySelectorAll('[data-etf-t]').forEach(tEl => {
                    const idx = Number(tEl.getAttribute('data-etf-t'));
                    state.etfTickers[idx] = tEl.value.trim().toUpperCase();
                });
                if (lumpEl) state.etfLumpMan = Math.max(0, Number(lumpEl.value) || 0);
                if (monEl) state.etfMonthlyMan = Math.max(0, Number(monEl.value) || 0);
                runEtfComparison();
            });
        });

        // [v179 U-06] One-click bridge to open #1 vs #2 ETFs directly in AI Chart Scanner Compare Overlay
        const openCmpBtn = card.querySelector('#qhp-etf-open-compare-btn');
        if (openCmpBtn) {
            openCmpBtn.addEventListener('click', () => {
                const top1 = String(openCmpBtn.getAttribute('data-top1') || '').trim().toUpperCase();
                const top2 = String(openCmpBtn.getAttribute('data-top2') || '').trim().toUpperCase();
                if (!top1) return;
                const openFlow = () => {
                    if (typeof window.openInDajavataScanner === 'function') {
                        window.openInDajavataScanner(top1, top1);
                    }
                    if (top2) {
                        let tries = 0;
                        const waitApply = () => {
                            tries += 1;
                            if (window.ChartScanner && window.ChartScanner.__loaded && typeof window.ChartScanner.applyCompare === 'function') {
                                setTimeout(() => {
                                    try { window.ChartScanner.applyCompare(top2, top2); } catch (e) {}
                                }, 450);
                                return;
                            }
                            if (tries < 25) setTimeout(waitApply, 200);
                        };
                        waitApply();
                    }
                };
                if (typeof window.ensureChartScannerLoaded === 'function') {
                    Promise.resolve(window.ensureChartScannerLoaded()).then(openFlow);
                } else {
                    openFlow();
                }
            });
        }

        // [v175 U-09] Bind interactive date-aligned hover & touch readout on ETF SVG
        const etfReadout = card.querySelector('#qhp-etf-hover-readout');
        const xhairLine = card.querySelector('#qhp-etf-xhair');
        if (etfReadout && state.etfResult) {
            const validRes = state.etfResult.filter(r => r && r.sim && Array.isArray(r.sim.curve) && r.sim.curve.length);
            const inspectTs = (targetTs, xCoord) => {
                if (!Number.isFinite(targetTs) || !validRes.length) return;
                if (xhairLine && xCoord) {
                    xhairLine.setAttribute('x1', xCoord);
                    xhairLine.setAttribute('x2', xCoord);
                    xhairLine.style.display = '';
                }
                const refDate = new Date(targetTs).toISOString().slice(0, 10);
                const invVals = new Set();
                const seriesData = validRes.map(r => {
                    const c = r.sim.curve;
                    // [v176 D-04] Causal lookup: last observation at or before targetTs; never show future equity before series start
                    let best = null;
                    let pk = 0;
                    let bestDd = 0;
                    for (let i = 0; i < c.length; i++) {
                        if (c[i].ts <= targetTs) {
                            best = c[i];
                            if (Number.isFinite(c[i].unitDd)) {
                                bestDd = c[i].unitDd;
                            } else {
                                if (c[i].equity > pk) pk = c[i].equity;
                                bestDd = pk > 0 ? ((c[i].equity / pk) - 1) * 100 : 0;
                            }
                        } else break;
                    }
                    if (best) invVals.add(Math.round(best.invested));
                    return { code: r.code, best, bestDd, startDate: c[0] ? c[0].date : '' };
                });
                const sharedInv = invVals.size === 1 ? Array.from(invVals)[0] : null;
                const parts = seriesData.map(item => {
                    if (!item.best) return `${item.code} 미관측(${item.startDate} 시작)`;
                    const dateNote = item.best.date !== refDate ? `(${item.best.date})` : '';
                    if (state.etfChartMode === 'mdd') {
                        return `${item.code} ${item.bestDd.toFixed(1)}%${dateNote}`;
                    }
                    const invNote = sharedInv == null ? `/원금 ${fmtManwon(item.best.invested)}` : '';
                    return `${item.code} ${fmtManwon(item.best.equity)}${dateNote}${invNote}`;
                });
                etfReadout.textContent = `[${refDate}] ${parts.join(' · ')}${state.etfChartMode !== 'mdd' && sharedInv != null ? ` (공통 원금 ${fmtManwon(sharedInv)})` : ''}`;
            };
            card.querySelectorAll('[data-etf-slice-ts]').forEach(rect => {
                const ts = Number(rect.getAttribute('data-etf-slice-ts'));
                const xc = rect.getAttribute('data-etf-slice-x');
                rect.addEventListener('mouseenter', () => inspectTs(ts, xc));
                rect.addEventListener('click', () => inspectTs(ts, xc));
            });
        }
    }

    // =========================================================================
    // Event Dispatcher Hook
    // =========================================================================
    function fetchMacroReactionsFallback() {
        if (state.mrFallbackCache) return Promise.resolve(state.mrFallbackCache);
        if (state.mrFetchPromise) return state.mrFetchPromise;
        state.mrFetchPromise = fetch('data/quant_hub_calendar.json', { cache: 'default' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => {
                const mr = d && d.calendar && d.calendar.macroEventReactions;
                if (mr) state.mrFallbackCache = mr;
                else state.mrFetchPromise = null;
                return state.mrFallbackCache;
            })
            .catch(() => {
                state.mrFetchPromise = null;
                return null;
            });
        return state.mrFetchPromise;
    }

    function onQuantRendered(detail) {
        const d = detail || {};
        if (d.cache) state.lastCache = d.cache;
        const tab = d.tab || '';
        state.activeTab = tab;
        const cache = state.lastCache || {};

        if (tab === 'quant-money-flow') {
            const yc = cache.money_flow && cache.money_flow.treasuryYieldCurve;
            if (yc) renderYieldCurveCard(yc);
        } else if (tab === 'quant-calendar') {
            const mr = (cache.calendar && cache.calendar.macroEventReactions) || state.mrFallbackCache;
            if (mr) {
                renderMacroReactionsCard(mr);
            } else {
                fetchMacroReactionsFallback().then(loaded => {
                    if (loaded) {
                        // [v242 S29] Never create a skeleton cache.calendar={macroEventReactions} that tricks quant_hub.js slice checks
                        state.mrFallbackCache = loaded;
                        if (state.lastCache && typeof state.lastCache === 'object' && state.lastCache.calendar && state.lastCache.calendar.months) {
                            if (!state.lastCache.calendar.macroEventReactions) {
                                state.lastCache.calendar.macroEventReactions = loaded;
                            }
                        }
                        if (state.activeTab === 'quant-calendar' && document.getElementById('qh-body-root')) {
                            renderMacroReactionsCard(loaded);
                        }
                    }
                });
            }
        } else if (tab === 'quant-etf-finder') {
            // [v181 U-06] Hydrate ETF comparator state from shared URL parameters on first visit
            if (!state.etfUrlHydrated) {
                state.etfUrlHydrated = true;
                try {
                    const usp = new URLSearchParams(window.location.search);
                    const etfsParam = usp.get('etfs');
                    if (etfsParam) {
                        const list = etfsParam.split(',').map(s => s.trim().toUpperCase()).filter(s => /^[A-Z0-9.=^\-]{1,16}$/.test(s)).slice(0, 3);
                        if (list.length) {
                            state.etfTickers = [list[0] || '', list[1] || '', list[2] || ''];
                            if (usp.has('lump')) {
                                const lv = Number(usp.get('lump'));
                                state.etfLumpMan = Number.isFinite(lv) ? Math.min(1e7, Math.max(0, lv)) : 1000;
                            }
                            if (usp.has('mon')) {
                                const mv = Number(usp.get('mon'));
                                state.etfMonthlyMan = Number.isFinite(mv) ? Math.min(1e7, Math.max(0, mv)) : 0;
                            }
                            if (usp.has('yr')) state.etfYears = [1, 3, 5].includes(Number(usp.get('yr'))) ? Number(usp.get('yr')) : 3;
                            if (usp.has('cur')) state.etfCurrency = usp.get('cur') === 'USD' ? 'USD' : 'KRW';
                            if (usp.get('cw') === '1') state.etfCommonWindow = true;
                            if (usp.get('mdd') === '1') state.etfChartMode = 'mdd';
                            if (usp.get('rf') === '0') state.etfRfMode = 'zero';
                            renderEtfCompareCard();
                            runEtfComparison();
                            return;
                        }
                    }
                } catch (e) {}
            }
            renderEtfCompareCard();
        }
    }

    window.addEventListener('dajavata:quant-rendered', (ev) => {
        onQuantRendered(ev && ev.detail);
    });

    const _onQhpThemeOrColor = () => {
        const ycCard = document.getElementById('qhp-yield-curve-card');
        if (ycCard && state.lastCache && state.lastCache.money_flow && state.lastCache.money_flow.treasuryYieldCurve) {
            renderYieldCurveCard(state.lastCache.money_flow.treasuryYieldCurve);
        }
        const etfCard = document.getElementById('qhp-etf-compare-card');
        if (etfCard) renderEtfCompareCard();
    };
    window.addEventListener('dajavata:theme-changed', _onQhpThemeOrColor);
    window.addEventListener('dajavata:candle-colors-changed', _onQhpThemeOrColor);

    window.QuantHubProV169 = {
        refresh: onQuantRendered,
        runEtfComparison,
        classifyYieldCurveRegime,
        setYcRefKey: (k) => {
            state.ycRefKey = k;
            state.ycShow[k] = true;
            const yc = state.lastCache && state.lastCache.money_flow && state.lastCache.money_flow.treasuryYieldCurve;
            if (yc) renderYieldCurveCard(yc);
        },
        setYcViewMode: (m) => {
            state.ycViewMode = m === 'diff_bp' ? 'diff_bp' : 'curve';
            const yc = state.lastCache && state.lastCache.money_flow && state.lastCache.money_flow.treasuryYieldCurve;
            if (yc) renderYieldCurveCard(yc);
        },
        getState: () => ({ ...state })
    };

    // [v174 P0-06 / v178 B-20] Self-bootstrap if quant_hub.js already rendered before this script loaded
    if (window.QuantHub && !window.QuantHub.__isStub && document.getElementById('qh-body-root')) {
        const activeBtn = document.querySelector('#quant-hub-container .qh-mod-tab.active');
        const curTab = activeBtn ? activeBtn.getAttribute('data-tab') : '';
        if (curTab) {
            onQuantRendered({ tab: curTab, cache: (window.QuantHub.getCache && window.QuantHub.getCache()) || null });
        }
    }
})();
