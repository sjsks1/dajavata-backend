/* ============================================================================
 * DAJAVATA 0-LLM Deterministic 5-Axis 100-Point Stock Scorecard (v141 Track 2)
 * Axes (20pt each = 100pt):
 *   1) 추세·모멘텀 (Trend)       2) 수급·스마트머니 (Flow)
 *   3) 밸류·컨센서스 (Value)     4) 테마·섹터 주도력 (Leadership)
 *   5) 리스크·촉매 위생 (Risk)
 * ============================================================================ */
(function () {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    function isUsStock(stock) {
        if (typeof window.dajavataIsUsStock === 'function') return window.dajavataIsUsStock(stock);
        const c = String((stock && stock.code) || stock || '').trim().toUpperCase();
        if (c.startsWith('KRW-') || /^\d{6}$/.test(c) || /^Q\d{6}$/.test(c) || /^[0-9][0-9A-Z]{5}$/.test(c)) return false;
        return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c);
    }

    function calcWilderRsi14(candles) {
        if (!Array.isArray(candles) || candles.length < 16) return null;
        let g = 0, l = 0;
        for (let i = 1; i <= 14; i++) {
            const d = Number(candles[i].close) - Number(candles[i - 1].close);
            if (d > 0) g += d; else l -= d;
        }
        g /= 14; l /= 14;
        for (let i = 15; i < candles.length; i++) {
            const d = Number(candles[i].close) - Number(candles[i - 1].close);
            g = (g * 13 + (d > 0 ? d : 0)) / 14;
            l = (l * 13 + (d < 0 ? -d : 0)) / 14;
        }
        if (g === 0 && l === 0) return 50;
        return l === 0 ? 100 : (100 - 100 / (1 + g / l));
    }

    function compute(stock, ctx = {}) {
        const st = stock || {};
        const c = (ctx && typeof ctx === 'object') ? ctx : {};
        const code = String(st.code || '').trim().toUpperCase();
        const isUs = isUsStock(st);
        const candles = Array.isArray(c.candles) ? c.candles.filter(x => x && Number(x.close) > 0) : [];
        const briefing = c.briefingData || {};
        const daCtx = c.daCtx || {};

        // 1. 추세·모멘텀 (0..20)
        let trendScore = 10;
        const trendNotes = [];
        if (candles.length >= 20) {
            const n = candles.length;
            const last = candles[n - 1];
            const closes = candles.map(c => Number(c.close));
            const vols = candles.map(c => Number(c.volume || 0));
            const recent5 = closes.slice(-5);
            const isFlat = recent5.length >= 3 && Math.max(...recent5) === Math.min(...recent5);
            if (isFlat) {
                trendScore = 10;
                trendNotes.push('거래정지/보합 구간 중립 처리');
            } else {
                const sma = (len) => {
                    const sub = closes.slice(-Math.min(len, closes.length));
                    return sub.reduce((a, b) => a + b, 0) / sub.length;
                };
                const ma5 = sma(5), ma20 = sma(20);
                let s = 8;
                if (last.close > ma20) { s += 3; trendNotes.push('20일선 상회'); } else { s -= 2; trendNotes.push('20일선 하회'); }
                if (n >= 60) {
                    const ma60 = sma(60);
                    if (ma5 > ma20 && ma20 > ma60) { s += 4; trendNotes.push('5·20·60 정배열'); }
                    else if (ma5 < ma20 && ma20 < ma60) { s -= 3; trendNotes.push('역배열'); }
                } else {
                    if (ma5 > ma20) { s += 2; trendNotes.push('5·20 단기 정배열'); }
                    else if (ma5 < ma20) { s -= 2; trendNotes.push('5·20 단기 역배열'); }
                }
                const rsi = calcWilderRsi14(candles);
                if (rsi != null) {
                    if (rsi >= 48 && rsi <= 68) { s += 3; trendNotes.push(`RSI ${rsi.toFixed(0)} 건전`); }
                    else if (rsi > 75) { s -= 1; trendNotes.push(`RSI ${rsi.toFixed(0)} 과열`); }
                    else if (rsi < 32) { s += 1; trendNotes.push(`RSI ${rsi.toFixed(0)} 반등권`); }
                }
                const avgVol20 = vols.slice(-20).reduce((a, b) => a + b, 0) / 20;
                if (avgVol20 > 0 && vols[n - 1] >= avgVol20 * 1.4 && last.close >= Number(last.open || last.close)) {
                    s += 2;
                    trendNotes.push('양봉 거래량 확장');
                }
                trendScore = clamp(Math.round(s), 0, 20);
            }
        } else {
            const rawD1 = Number(st.day1);
            const d1 = Number.isFinite(rawD1) ? rawD1 : 0;
            trendScore = clamp(Math.round(10 + d1 * 0.8), 4, 16);
            trendNotes.push('일봉 로딩 전 등락률 기준 추정');
        }

        // 2. 수급·스마트머니 (0..20)
        let flowScore = 10;
        const flowNotes = [];
        // [v153 P1-17] Strict null/empty guard so Number(null)===0 never mislabels single-entity net sell as joint selling
        const frnNet = (daCtx.frnNet != null && daCtx.frnNet !== '') ? Number(daCtx.frnNet) : NaN;
        const orgNet = (daCtx.orgNet != null && daCtx.orgNet !== '') ? Number(daCtx.orgNet) : NaN;
        const hasFrn = Number.isFinite(frnNet);
        const hasOrg = Number.isFinite(orgNet);
        if (!isUs && (hasFrn || hasOrg) && ((hasFrn && frnNet !== 0) || (hasOrg && orgNet !== 0))) {
            let s = 10;
            if (hasFrn && hasOrg && frnNet > 0 && orgNet > 0) { s = 18; flowNotes.push('외인·기관 6일 쌍끌이 순매수'); }
            else if (hasFrn && hasOrg && frnNet < 0 && orgNet < 0) { s = 5; flowNotes.push('외인·기관 동반 순매도'); }
            else if ((hasFrn && frnNet > 0) || (hasOrg && orgNet > 0)) { s = 14; flowNotes.push((hasFrn && frnNet > 0) ? '외국인 순매수 우위' : '기관 순매수 우위'); }
            else { s = 8; flowNotes.push((hasFrn && frnNet < 0) ? '외국인 순매도 우위' : '기관 순매도 우위'); }
            flowScore = clamp(s, 0, 20);
        } else if (candles.length >= 20) {
            let upVol = 0, dnVol = 0;
            candles.slice(-20).forEach(c => {
                const v = Number(c.volume || 0);
                if (Number(c.close) >= Number(c.open || c.close)) upVol += v; else dnVol += v;
            });
            const ratio = (upVol + dnVol) > 0 ? upVol / (upVol + dnVol) : 0.5;
            flowScore = clamp(Math.round(4 + ratio * 16), 2, 19);
            flowNotes.push(`20봉 양봉 거래량 비중 ${(ratio * 100).toFixed(0)}%`);
        } else {
            flowNotes.push('수급 데이터 확인 중 (중립)');
        }

        // 3. 밸류·컨센서스 (0..20) — [v150 P1-14] normalize uppercase/lowercase PER/PBR keys
        let valScore = 10;
        const valNotes = [];
        const per = Number(st.PER ?? st.per ?? st.pe);
        const pbr = Number(st.PBR ?? st.pbr ?? st.pb);
        let hasValData = false;
        let vs = 10;
        if (Number.isFinite(per) && per > 0) {
            hasValData = true;
            if (per <= 12) { vs += 4; valNotes.push(`PER ${per.toFixed(1)}배 저평가권`); }
            else if (per <= 25) { vs += 2; valNotes.push(`PER ${per.toFixed(1)}배 적정`); }
            else if (per > 60) { vs -= 3; valNotes.push(`PER ${per.toFixed(1)}배 고밸류`); }
        }
        if (Number.isFinite(pbr) && pbr > 0) {
            hasValData = true;
            if (pbr <= 1.2) { vs += 3; valNotes.push(`PBR ${pbr.toFixed(2)}배`); }
            else if (pbr > 6) { vs -= 2; valNotes.push(`PBR ${pbr.toFixed(2)}배 부담`); }
        }
        const rawTarget = briefing && briefing.consensus && briefing.consensus.priceTargetMean;
        const targetNum = rawTarget ? Number(String(rawTarget).replace(/[^0-9.]/g, '')) : 0;
        const rawCurPx = Number(st.current_price);
        const curPx = (Number.isFinite(rawCurPx) && rawCurPx > 0) ? rawCurPx : (candles.length ? Number(candles[candles.length - 1].close || 0) : 0);
        if (targetNum > 0 && curPx > 0) {
            hasValData = true;
            const upside = ((targetNum - curPx) / curPx) * 100;
            if (upside >= 20) { vs += 4; valNotes.push(`컨센서스 +${upside.toFixed(0)}% 여력`); }
            else if (upside >= 5) { vs += 2; valNotes.push(`컨센서스 +${upside.toFixed(0)}%`); }
            else if (upside < -5) { vs -= 2; valNotes.push(`목표가 대비 ${upside.toFixed(0)}%`); }
        }
        if (!hasValData) {
            valScore = 10;
            valNotes.push('재무/컨센서스 미제공 (정직 중립 10점)');
        } else {
            valScore = clamp(Math.round(vs), 2, 20);
        }

        // 4. 테마·섹터 주도력 (0..20) — [v225 P2-07] O(1) memoized theme leadership index (exact top-8 avg parity)
        let leadScore = 10;
        const leadNotes = [];
        const details = window.globalThemeDetailsStore || {};
        const _dKeys = Object.keys(details);
        const _leadNow = Date.now();
        if (!compute._leadIdx || compute._leadRef !== details || compute._leadLen !== _dKeys.length || (_leadNow - (compute._leadTs || 0) > 30000)) {
            const idxMap = new Map();
            _dKeys.forEach(tName => {
                const arr = details[tName];
                if (!Array.isArray(arr) || !arr.length) return;
                const sortedArr = arr.slice().sort((a, b) => (Number(b && b.day1) || 0) - (Number(a && a.day1) || 0));
                const avg = sortedArr.slice(0, 8).reduce((s, x) => s + (Number(x.day1) || 0), 0) / Math.max(1, Math.min(8, sortedArr.length));
                for (let k = 0; k < sortedArr.length; k++) {
                    const cKey = sortedArr[k] ? String(sortedArr[k].code || '').toUpperCase() : '';
                    if (!cKey) continue;
                    const rank = k + 1;
                    const prev = idxMap.get(cKey);
                    if (!prev || rank < prev.bestRank || (rank === prev.bestRank && avg > prev.bestAvg)) {
                        idxMap.set(cKey, { bestRank: rank, bestThemeName: tName, bestAvg: avg });
                    }
                }
            });
            compute._leadIdx = idxMap;
            compute._leadRef = details;
            compute._leadLen = _dKeys.length;
            compute._leadTs = _leadNow;
        }
        const _leadHit = compute._leadIdx.get(code);
        let bestRank = _leadHit ? _leadHit.bestRank : 999;
        let bestThemeName = _leadHit ? _leadHit.bestThemeName : '';
        let bestAvg = _leadHit ? _leadHit.bestAvg : -99;
        if (bestRank < 999) {
            let ls = 10;
            if (bestRank === 1) { ls += 6; leadNotes.push(`${bestThemeName} 1위 대장주`); }
            else if (bestRank <= 3) { ls += 4; leadNotes.push(`${bestThemeName} ${bestRank}위 주도군`); }
            else { ls += 1; leadNotes.push(`${bestThemeName} ${bestRank}위`); }
            if (bestAvg >= 1.5) { ls += 3; leadNotes.push(`테마 강세(+${bestAvg.toFixed(1)}%)`); }
            else if (bestAvg <= -1.5) { ls -= 3; leadNotes.push(`테마 약세(${bestAvg.toFixed(1)}%)`); }
            leadScore = clamp(Math.round(ls), 2, 20);
        } else {
            const rawD1 = Number(st.day1);
            const d1 = Number.isFinite(rawD1) ? rawD1 : 0;
            leadScore = clamp(Math.round(10 + d1 * 0.6), 5, 15);
            leadNotes.push(code.startsWith('KRW-') ? '업비트 원화 크립토 (24h 모멘텀 기준)' : (isUs ? '미국 개별/빅테크 섹터 기준' : '독립 개별주 (테마 미편입)'));
        }

        // 5. 리스크·촉매 위생 (0..20) — [v160 P1-22 / v216 SC1] Guard close-only candles lacking high/low
        let riskScore = candles.length >= 15 ? 18 : 10;
        const riskNotes = [];
        if (candles.length >= 15) {
            let trSum = 0;
            for (let i = candles.length - 14; i < candles.length; i++) {
                const c = candles[i];
                const cl = Number(c.close);
                const hi = Number.isFinite(Number(c.high)) ? Number(c.high) : cl;
                const lo = Number.isFinite(Number(c.low)) ? Number(c.low) : cl;
                const pc = Number.isFinite(Number(candles[i - 1].close)) ? Number(candles[i - 1].close) : cl;
                trSum += Math.max(hi - lo, Math.abs(hi - pc), Math.abs(lo - pc));
            }
            const lastCl = Number(candles[candles.length - 1].close);
            const atrPct = (Number.isFinite(trSum) && Number.isFinite(lastCl) && lastCl > 0) ? ((trSum / 14) / lastCl * 100) : NaN;
            if (!Number.isFinite(atrPct)) { riskScore = 10; riskNotes.push('변동성 산출 불가 (중립 10점)'); }
            else if (atrPct >= 6.5) { riskScore -= 5; riskNotes.push(`고변동성 주의(ATR ${atrPct.toFixed(1)}%)`); }
            else if (atrPct >= 4.2) { riskScore -= 2; riskNotes.push(`변동성 보통(ATR ${atrPct.toFixed(1)}%)`); }
            else { riskNotes.push(`안정 변동성(ATR ${atrPct.toFixed(1)}%)`); }
        } else {
            riskNotes.push('일봉 변동성 미로딩 (중립 10점)');
        }
        try {
            if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                const th = window.DajavataThesisChecks.evaluateForCode(code, st);
                if (th && (th.triggeredCount > 0 || th.triggered)) { riskScore -= 6; riskNotes.push('킬스위치 경고 발동'); }
            }
        } catch (e) {}
        if (st.neglect52 !== null && st.neglect52 !== undefined && st.neglect52 !== '') {
            const neg52 = Number(st.neglect52);
            if (Number.isFinite(neg52) && neg52 <= 3) {
                riskScore -= 2;
                riskNotes.push('52주 신고가 근접(추격 주의)');
            }
        }
        if (riskNotes.length === 0) riskNotes.push('특이 리스크 신호 없음');
        riskScore = clamp(Math.round(riskScore), 2, 20);

        const total = clamp(trendScore + flowScore + valScore + leadScore + riskScore, 0, 100);
        const grade = total >= 85 ? 'S' : (total >= 72 ? 'A' : (total >= 58 ? 'B' : (total >= 45 ? 'C' : 'D')));

        return {
            code,
            name: String(st.name || code),
            total,
            grade,
            axes: [
                { key: 'trend', short: '추세', label: '① 추세·모멘텀', score: trendScore, color: '#38bdf8', reason: trendNotes.join(' · ') },
                { key: 'flow', short: '수급', label: '② 수급·스마트머니', score: flowScore, color: '#10b981', reason: flowNotes.join(' · ') },
                { key: 'value', short: '밸류', label: '③ 밸류·컨센서스', score: valScore, color: '#f59e0b', reason: valNotes.join(' · ') },
                { key: 'lead', short: '주도력', label: '④ 테마·섹터 주도력', score: leadScore, color: '#a855f7', reason: leadNotes.join(' · ') },
                { key: 'risk', short: '위생', label: '⑤ 리스크·변동성 위생', score: riskScore, color: '#f43f5e', reason: riskNotes.join(' · ') }
            ]
        };
    }

    function buildSvgRadar(res) {
        const cx = 80, cy = 80, maxR = 56;
        const shortNames = ['추세', '수급', '밸류', '주도력', '위생'];
        const angles = [0, 1, 2, 3, 4].map(i => (-Math.PI / 2) + (i * 2 * Math.PI / 5));
        const pt = (ang, r) => `${(cx + Math.cos(ang) * r).toFixed(1)},${(cy + Math.sin(ang) * r).toFixed(1)}`;

        const rings = [0.33, 0.66, 1.0].map(f =>
            `<polygon points="${angles.map(a => pt(a, maxR * f)).join(' ')}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>`
        ).join('');
        const spokes = angles.map(a =>
            `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * maxR).toFixed(1)}" y2="${(cy + Math.sin(a) * maxR).toFixed(1)}" stroke="rgba(148,163,184,0.18)" stroke-width="1"/>`
        ).join('');
        const vals = (res.axes || []).map(ax => clamp((ax.score || 0) / 20, 0.08, 1));
        const polyPts = angles.map((a, i) => pt(a, maxR * (vals[i] || 0.1))).join(' ');
        const dots = angles.map((a, i) => {
            const x = cx + Math.cos(a) * maxR * (vals[i] || 0.1);
            const y = cy + Math.sin(a) * maxR * (vals[i] || 0.1);
            return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${res.axes[i].color || '#38bdf8'}"/>`;
        }).join('');
        const isLightTheme = !!(document.body && document.body.classList.contains('light-theme'));
        const lblFill = isLightTheme ? '#334155' : '#94a3b8';
        const valFill = isLightTheme ? '#0284c7' : '#38bdf8';
        const labels = angles.map((a, i) => {
            const lx = cx + Math.cos(a) * (maxR + 16);
            const ly = cy + Math.sin(a) * (maxR + 14) + 3;
            return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${lblFill}">${shortNames[i]}</text>`;
        }).join('');

        return `
            <svg width="160" height="160" viewBox="0 0 160 160" role="img" aria-label="종목 5축 정량 레이더 차트 (${res.total}점)">
                ${rings}
                ${spokes}
                <polygon points="${polyPts}" fill="rgba(56,189,248,0.24)" stroke="${valFill}" stroke-width="2"/>
                ${dots}
                ${labels}
                <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="16" font-weight="900" fill="${valFill}">${res.total}</text>
            </svg>
        `;
    }

    // [v158 A-04 / v160 P1-22 / v162 U-09] 4-Masters Quantitative Checklist (shared summary for UI, Watchlist & PNG)
    function evaluateMastersSummary(res) {
        const axMap = {};
        (res && res.axes || []).forEach(a => { axMap[a.key] = a; });
        const getAx = (k) => (axMap[k] && Number.isFinite(Number(axMap[k].score))) ? Number(axMap[k].score) : 10;
        const tr = getAx('trend');
        const fl = getAx('flow');
        const vl = getAx('value');
        const ld = getAx('lead');
        const rk = getAx('risk');

        const gradeOf = (s) => s >= 14 ? { tone: 'pass', badge: '✅ 통과' } : (s >= 10 ? { tone: 'mid', badge: '🟡 보통' } : { tone: 'warn', badge: '⚠️ 주의' });
        const items = [
            {
                name: '워런 버핏 (가치·안전마진)',
                shortName: '버핏',
                score: Math.round((vl * 0.65) + (rk * 0.35)),
                note: (axMap.value && axMap.value.reason) || '밸류에이션·안전마진 기준'
            },
            {
                name: '피터 린치 (성장·적정가치)',
                shortName: '린치',
                score: Math.round((vl * 0.45) + (ld * 0.35) + (tr * 0.20)),
                note: (axMap.lead && axMap.lead.reason) || '업종 주도력·성장 밸류 기준'
            },
            {
                name: '윌리엄 오닐 (모멘텀·수급)',
                shortName: '오닐',
                score: Math.round((tr * 0.50) + (fl * 0.30) + (ld * 0.20)),
                note: (axMap.trend && axMap.trend.reason) || '추세 정배열·거래량·수급 기준'
            },
            {
                name: '하워드 막스 (하방 리스크)',
                shortName: '막스',
                score: Math.round((rk * 0.70) + (fl * 0.30)),
                note: (axMap.risk && axMap.risk.reason) || '변동성·킬스위치 방어 기준'
            }
        ].map(m => ({ ...m, ...gradeOf(m.score) }));
        const passCount = items.filter(m => m.tone === 'pass').length;
        return { passCount, total: 4, items };
    }

    function buildMastersChecklistHtml(res, isPopover = false) {
        const { passCount: passCnt, items: masters } = evaluateMastersSummary(res);
        const gridIdAttr = isPopover ? 'id="dj-sc-pop-masters-grid"' : 'id="dj-sc-masters-grid"';
        return `
            <div ${gridIdAttr} class="dj-sc-masters-wrap">
                <div class="dj-sc-masters-head">
                    <span>🏛️ 4대 투자 대가 관점 정량 체크리스트</span>
                    <span class="dj-sc-masters-cnt">${passCnt} / 4 통과</span>
                </div>
                <div class="dj-sc-masters-cards">
                    ${masters.map(m => `
                        <div class="dj-sc-master-card is-${m.tone}">
                            <div class="dj-sc-m-top">
                                <strong>${esc(m.name)}</strong>
                                <span class="dj-sc-m-badge is-${m.tone}">${m.badge}</span>
                            </div>
                            <div class="dj-sc-m-note">${esc(m.note)}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    function buildCardHtml(res, opts = {}) {
        const isPop = !!(opts && opts.isPopover);
        const totalIdAttr = isPop ? '' : ' id="sb-scorecard-total"';
        return `
            <div class="dj-sc-card" data-sc-code="${esc(res.code)}" data-sc-total="${res.total}" data-sc-grade="${res.grade}">
                <div class="dj-sc-head">
                    <span class="dj-sc-title">🏆 DAJAVATA 5축 100점 스코어카드 <span style="font-size:11px; color:var(--text-muted); font-weight:600;">(0-LLM 정량 산출)</span></span>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="dj-sc-snap-btn" data-sc-snap-btn="1" title="5축 100점 스코어카드를 2x 고해상도 PNG 이미지로 저장·복사">📸 카드 저장</button>
                        <span class="dj-sc-grade grade-${res.grade}"${totalIdAttr}>${res.total} / 100 · ${res.grade}등급</span>
                    </div>
                </div>
                <div class="dj-sc-body">
                    <div class="dj-sc-radar-wrap">${buildSvgRadar(res)}</div>
                    <div class="dj-sc-bars">
                        ${res.axes.map(ax => `
                            <div class="dj-sc-row">
                                <div class="dj-sc-row-top">
                                    <span class="dj-sc-ax-lbl">${esc(ax.label)}</span>
                                    <span class="dj-sc-ax-val">${ax.score} / 20</span>
                                </div>
                                <div class="dj-sc-track">
                                    <div class="dj-sc-fill" style="width:${(ax.score / 20) * 100}%; background:${ax.color};"></div>
                                </div>
                                <div class="dj-sc-reason">${esc(ax.reason)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                ${buildMastersChecklistHtml(res, isPop)}
                <div class="dj-sc-foot">
                    <span>※ 과거 시세·수급·기술 지표 기반의 정량 참고 지수이며, 특정 종목의 매수·매도 권유가 아닙니다.</span>
                </div>
            </div>
        `;
    }

    function bindSnapButton(hostEl, res) {
        if (!hostEl) return;
        const btn = hostEl.querySelector('[data-sc-snap-btn]');
        if (!btn) return;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                window.DajavataSuite.openSnapshotModal('scorecard', { scorecard: res });
            }
        });
    }

    function renderInto(containerEl, stock, ctx = {}) {
        if (!containerEl) return null;
        const res = compute(stock, ctx);
        containerEl.innerHTML = buildCardHtml(res);
        containerEl.style.display = 'block';
        window._dajavataLastScorecard = res;
        bindSnapButton(containerEl, res);
        return res;
    }

    let _activeScorecardCloseFn = null;

    function openPopover(stock, ctx = {}) {
        // [v149 P2-06] Properly invoke previous close() to prevent leaked keydown listeners + add Tab focus trap & focus restore
        if (typeof _activeScorecardCloseFn === 'function') {
            try { _activeScorecardCloseFn(); } catch (e) {}
            _activeScorecardCloseFn = null;
        }
        const prev = document.getElementById('dj-sc-popover-backdrop');
        if (prev) prev.remove();
        const prevFocused = (document.activeElement && typeof document.activeElement.focus === 'function')
            ? document.activeElement : null;
        const safeCtx = (ctx && typeof ctx === 'object') ? ctx : {};
        const res = compute(stock, safeCtx);
        const bd = document.createElement('div');
        bd.id = 'dj-sc-popover-backdrop';
        bd.className = 'dj-sc-popover-backdrop';
        bd.setAttribute('role', 'dialog');
        bd.setAttribute('aria-modal', 'true');
        bd.setAttribute('aria-labelledby', 'dj-sc-pop-title');
        bd.innerHTML = `
            <div class="dj-sc-popover-box" tabindex="-1">
                <div class="dj-sc-popover-hdr">
                    <strong class="dj-sc-popover-title" id="dj-sc-pop-title">${esc(res.name)} (${esc(res.code)}) 5축 정량 진단</strong>
                    <button type="button" id="dj-sc-pop-close" class="dj-sc-popover-close">닫기 ✕</button>
                </div>
                ${buildCardHtml(res, { isPopover: true })}
            </div>
        `;
        document.body.appendChild(bd);
        // [v157 B-06 / v160 P1-22] Floating UI anchor on desktop only (mobile <=768px centers inside viewport cleanly)
        let cleanupFloat = null;
        if (safeCtx.anchorEl && window.innerWidth > 768 && window.DajavataFloating && typeof window.DajavataFloating.positionPopover === 'function') {
            const boxEl = bd.querySelector('.dj-sc-popover-box');
            if (boxEl) {
                boxEl.style.position = 'fixed';
                cleanupFloat = window.DajavataFloating.positionPopover(safeCtx.anchorEl, boxEl, { placement: 'bottom-end', padding: 12, offset: 8 });
            }
        }
        bindSnapButton(bd, res);
        let closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            if (typeof cleanupFloat === 'function') { try { cleanupFloat(); } catch (e) {} }
            document.removeEventListener('keydown', onKeyDown, true);
            bd.remove();
            if (_activeScorecardCloseFn === close) _activeScorecardCloseFn = null;
            if (prevFocused && document.body.contains(prevFocused)) {
                try { prevFocused.focus(); } catch (e) {}
            }
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                // [v153 P1-18 / U-04] Defer ESC to top-most Snapshot Studio modal when open above Scorecard
                if (document.getElementById('dj-snap-modal-overlay')) return;
                e.preventDefault();
                e.stopPropagation();
                close();
                return;
            }
            if (e.key === 'Tab') {
                const focusables = Array.from(bd.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
                    .filter(el => !el.disabled && el.offsetParent !== null);
                if (!focusables.length) { e.preventDefault(); return; }
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (e.shiftKey && (document.activeElement === first || !bd.contains(document.activeElement))) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && (document.activeElement === last || !bd.contains(document.activeElement))) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };
        _activeScorecardCloseFn = close;
        document.addEventListener('keydown', onKeyDown, true);
        bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('#dj-sc-pop-close')) close(); });
        const closeBtn = bd.querySelector('#dj-sc-pop-close');
        if (closeBtn) { try { closeBtn.focus(); } catch (e) {} }
        return res;
    }

    function invalidateLeadCache() {
        compute._leadIdx = null;
        compute._leadTs = 0;
    }

    function evaluateForCode(code, stockOpt = null) {
        try {
            const up = String(code || '').trim().toUpperCase();
            if (!up) return null;
            let st = stockOpt;
            if (!st && Array.isArray(window.allStocks)) {
                st = window.allStocks.find(s => s && String(s.code || '').toUpperCase() === up) || null;
            }
            if (!st && window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function') {
                const qMap = window.DajavataLiveQuotes.getAllQuotes();
                const q = qMap && (qMap[up] || qMap[code]);
                if (q) st = { code: up, name: q.name || up, current_price: Number(q.price || q.current_price || 0), day1: Number(q.chg ?? q.day1 ?? 0) };
            }
            if (!st && (up.startsWith('KRW-') || (typeof window.dajavataIsUsStock === 'function' && window.dajavataIsUsStock(up)))) {
                st = { code: up, name: up };
            }
            if (!st) return null;
            return compute(st, {});
        } catch (e) {
            return null;
        }
    }

    // [v167 P2-08 / v231 P1-14] Sync open Scorecard radar SVG colors & invalidate leadership cache on live quote ticks
    if (!window._djScorecardThemeBound) {
        window._djScorecardThemeBound = true;
        window.addEventListener('dajavata:live-quotes-updated', invalidateLeadCache);
        window.addEventListener('dajavata:theme-changed', () => {
            try {
                const isLt = !!(document.body && document.body.classList.contains('light-theme'));
                const lblFill = isLt ? '#334155' : '#94a3b8';
                const valFill = isLt ? '#0284c7' : '#38bdf8';
                document.querySelectorAll('.dj-sc-radar-wrap svg').forEach(svg => {
                    svg.querySelectorAll('text').forEach(t => {
                        const fs = Number(t.getAttribute('font-size') || 10);
                        t.setAttribute('fill', fs >= 14 ? valFill : lblFill);
                    });
                    const poly = svg.querySelector('polygon[fill*="rgba(56,189,248"]');
                    if (poly) poly.setAttribute('stroke', valFill);
                });
            } catch (e) {}
        });
    }

    window.DajavataScorecard = {
        VERSION: '1.2.0',
        compute,
        invalidateLeadCache,
        evaluateForCode,
        evaluateMastersSummary,
        buildSvgRadar,
        buildCardHtml,
        renderInto,
        openPopover
    };
})();
