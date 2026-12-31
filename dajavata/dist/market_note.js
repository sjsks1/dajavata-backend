/* =========================================================================
   DAJAVATA 마켓 인텔리전스 (Market Intelligence · PULSE) — window.MarketNote
   4대 통합 워크플로우 데스크 + 6대 다자바타 오리지널 시각화:
   1. pulse     : 매크로·심리 펄스 (반도체 랭킹 바 · 야간 매트릭스 · 270° 링 공포탐욕 · 듀얼 ADR)
   2. exports   : K-수출 모멘텀 (관세청 10대 품목 에어리어 추세 · 카테고리/정렬 · 대표주 스캐너 연동)
   3. events    : 수급 이벤트 레이더 (SEIBro 의무보유 D-Day·비중 바 + KRX 공모주 청약)
   4. valuation : 시장 밸류·컨센서스 (5년 백분위 슬라이더 · 신용/예탁 비율 · 코스피 서베이 · Y축 반전 뷰)
   ========================================================================= */
(function () {
    'use strict';

    const API_BASE = (window.DAJAVATA_API_BASE || 'https://dajavata-backend.onrender.com').replace(/\/$/, '');
    const OWNER_SECRET_KEY = 'dajavata_owner_secret_v1';
    const LOCAL_VOTE_CACHE_KEY = 'dajavata_long_short_local_v1';

    // K-Export 관련 대표주 → KRX 종목코드 매핑 (클릭 시 AI 차트 스캐너 직행)
    const RELATED_STOCK_CODES = {
        '삼성전자': '005930', 'SK하이닉스': '000660', 'DB하이텍': '000990', '리노공업': '058470',
        '한미반도체': '042700', '원익IPS': '240810', 'HPSP': '403870', '삼성전기': '009150',
        '삼화콘덴서': '001820', '이수페타시스': '007660', '대덕전자': '353200',
        '에이피알': '278470', '실리콘투': '257720', '아모레퍼시픽': '090430',
        '삼양식품': '003230', '농심': '004370', '오뚜기': '007310',
        'HD현대일렉트릭': '267260', '효성중공업': '298040', 'LS일렉트릭': '010120',
        '현대차': '005380', '기아': '000270', '에코프로비엠': '247540',
    };

    const HS_CATEGORY_MAP = {
        '854232': 'semi', '854231': 'semi', '852351': 'semi', '848620': 'semi',
        '853224': 'parts', '853400': 'parts',
        '330499': 'consumer', '190230': 'consumer',
        '850423': 'power_ev', '870380': 'power_ev',
    };

    const state = {
        activeDesk: 'pulse',     // pulse | exports | events | valuation
        pendingAnchor: null,     // optional scroll target for legacy 7-tab deep links
        data: null,
        loading: false,
        // Exports desk controls
        hsCategory: 'all',       // all | semi | parts | consumer | power_ev
        hsSort: 'yoy',           // yoy | size | default
        // Events desk controls
        eventsSub: 'all',        // all | lockup | ipo
        lockupQuery: '',
        lockupRiskOnly: false,
        lockupRiskTier: 'all',   // all | 5 | 10
        lockupSort: 'date',      // date | ratio | qty
        lockupMarket: 'all',     // all | 코스피 | 코스닥 | 기타
        lockupMineOnly: false,   // [v152 U-06] ⭐ 내 종목만 필터
        ipoQuery: '',
        ipoStatus: 'all',        // all | 청약 | 수요예측 | 심사 | 철회
        ipoHideSpac: true,
        ipoWithdrawnOpen: false,
        // Valuation desk controls
        valMarket: 'kospi',      // kospi | kosdaq
        valMetric: 'pbr',        // pbr | per | marcapJo
        voteData: null,
        voteSubmitting: false,
        liveSyncDone: false,
        liveSyncInFlight: false,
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

    function fmtChg(v, digits = 2) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '0.00%';
        return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
    }

    function parseTsKey(str) {
        return String(str || '').replace(/\D/g, '').slice(0, 14) || '0';
    }

    function getKstTodayIso() {
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
            }).format(new Date());
            return parts;
        } catch (e) {
            return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        }
    }

    function getNextKstTradingDateIso() {
        const todayIso = getKstTodayIso();
        let addDays = 1;
        try {
            const hmParts = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false
            }).formatToParts(new Date());
            const hh = Number((hmParts.find(p => p.type === 'hour') || {}).value || 0) % 24;
            const mm = Number((hmParts.find(p => p.type === 'minute') || {}).value || 0);
            if (hh * 60 + mm >= 23 * 60 + 30) addDays = 2;
        } catch (e) {}
        let dMs = new Date(`${todayIso}T12:00:00+09:00`).getTime() + addDays * 86400000;
        while (true) {
            const kstDow = new Date(dMs + 9 * 3600000).getUTCDay();
            if (kstDow !== 0 && kstDow !== 6) break;
            dMs += 86400000;
        }
        return new Date(dMs + 9 * 3600000).toISOString().slice(0, 10);
    }

    function diffDaysFromToday(isoDate) {
        if (!isoDate || isoDate.length < 10) return null;
        const t0 = new Date(`${getKstTodayIso()}T00:00:00+09:00`).getTime();
        const t1 = new Date(`${isoDate.slice(0, 10)}T00:00:00+09:00`).getTime();
        if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
        return Math.round((t1 - t0) / 86400000);
    }
    window._dajavataCalcKstDDay = diffDaysFromToday;

    function mapTabToDesk(tabId) {
        const t = String(tabId || '').toLowerCase();
        if (t === 'pulse' || t === 'overnight') return { desk: 'pulse', anchor: null };
        if (t === 'sentiment') return { desk: 'pulse', anchor: 'mn-sec-sentiment' };
        if (t === 'exports' || t === 'customs') return { desk: 'exports', anchor: null };
        if (t === 'events') return { desk: 'events', sub: 'all', anchor: null };
        if (t === 'lockup') return { desk: 'events', sub: 'lockup', anchor: null };
        if (t === 'ipo') return { desk: 'events', sub: 'ipo', anchor: null };
        if (t === 'valuation') return { desk: 'valuation', anchor: null };
        if (t === 'vote') return { desk: 'valuation', anchor: 'mn-sec-consensus' };
        return { desk: 'pulse', anchor: null };
    }

    async function loadMarketNoteData(force = false) {
        const TTL_MS = 180000; // 3분 TTL 만료 시 자동 신선 데이터 갱신
        if (state.data && !force && state.loadedAt && (Date.now() - state.loadedAt) < TTL_MS) return state.data;
        if (state.loadPromise && !force) return state.loadPromise;
        state.loading = true;
        const cb = force ? Date.now() : Math.floor(Date.now() / 120000);
        const fetchOne = async (u, ms = 5000) => {
            try {
                const ctrl = new AbortController();
                const tm = setTimeout(() => ctrl.abort(), ms);
                const r = await fetch(u, { signal: ctrl.signal, cache: force ? 'no-store' : 'no-cache' });
                clearTimeout(tm);
                if (!r.ok) return null;
                const d = await r.json();
                return (d && d.overnight_board) ? d : null;
            } catch (e) {
                return null;
            }
        };

        const run = (async () => {
            let best = state.data;
            let bestTs = parseTsKey(best && best.updated_at);
            let fetchedAny = false;
            let replacedByStatic = false;
            // [v241 V07 / E01] When live quotes are already overlaid, only a STRICTLY newer static snapshot (k > bestTs) may replace state.data
            const isIncomingBetter = (k) => !best || (state.liveSyncDone ? (k > bestTs) : (k >= bestTs));

            // Same-Origin Fresh-First: 동일 출처 CDN 우선 조회, 실패 또는 수동 강제갱신 시에만 GitHub Raw 폴백
            const localData = await fetchOne(`data/market_note_cache.json?t=${cb}`, 4500);
            if (localData) {
                fetchedAny = true;
                const k = parseTsKey(localData.updated_at);
                if (isIncomingBetter(k)) {
                    best = localData;
                    bestTs = k;
                    replacedByStatic = true;
                }
            }
            if (!localData || force) {
                const rawData = await fetchOne(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/market_note_cache.json?t=${cb}`, 6000);
                if (rawData) {
                    fetchedAny = true;
                    const k = parseTsKey(rawData.updated_at);
                    if (isIncomingBetter(k)) {
                        best = rawData;
                        bestTs = k;
                        replacedByStatic = true;
                    }
                }
            }

            if (best) {
                state.data = best;
                window._dajavataMarketNoteCache = best;
            }
            if (fetchedAny) {
                state.loadedAt = Date.now();
                if (replacedByStatic) state.liveSyncDone = false;
            }
            state.loading = false;
            return state.data;
        })();

        state.loadPromise = run;
        try {
            return await run;
        } finally {
            if (state.loadPromise === run) state.loadPromise = null;
        }
    }

    // 비차단 실시간 시세 오버레이: 정적 캐시 즉시 페인트 후 최신 KRX/US/환율/선물 시세 자동 반영
    async function overlayLiveMarketNoteQuotes(force = false) {
        if (!state.data || !state.data.overnight_board || !Array.isArray(state.data.overnight_board.items)) return;
        if ((state.liveSyncDone && !force) || state.liveSyncInFlight) return;
        state.liveSyncInFlight = true;

        const fetchJsonTimeout = async (url, ms = 26000) => {
            try {
                const ctrl = new AbortController();
                const tm = setTimeout(() => ctrl.abort(), ms);
                const r = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
                clearTimeout(tm);
                if (!r.ok) return null;
                return await r.json();
            } catch (e) {
                return null;
            }
        };

        try {
            const usSyms = 'NQ=F,ES=F,EWY,^KS200,SOXX,NVDA,MU,AMD,AVGO,INTC,TSM';
            const hmPromise = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function')
                ? window.DajavataLiveQuotes.fetchOrReuse(!!force, 60000)
                : fetchJsonTimeout(`${API_BASE}/api/market/heatmap-live`, 28000);
            const [hmRes, usRes] = await Promise.all([
                hmPromise,
                fetchJsonTimeout(`${API_BASE}/api/stocks/realtime-us?codes=${encodeURIComponent(usSyms)}`, 26000),
            ]);

            // [v241 V07 / E01] Reject Render cold-boot warming:true stale seed so it never overwrites fresher market_note_cache.json
            const hmIsWarming = !!(hmRes && hmRes.warming === true);
            const hmIndices = (!hmIsWarming && hmRes && hmRes.indices) || {};
            const hmStocks = (!hmIsWarming && hmRes && hmRes.stocks) || {};
            const usRt = (usRes && usRes.realtime) || {};

            let touched = 0;
            const ob = state.data.overnight_board;
            const patchItem = (it, px, pct) => {
                if (!(Number(px) > 0)) return;
                it.price = Number(px);
                if (pct != null && Number.isFinite(Number(pct))) {
                    it.changePct = Number(Number(pct).toFixed(2));
                }
                if (Array.isArray(it.spark) && it.spark.length > 0) {
                    it.spark[it.spark.length - 1] = Number(px);
                }
                touched += 1;
            };

            ob.items.forEach(it => {
                const sym = String(it.symbol || '').toUpperCase();
                if (sym === 'KRW=X') {
                    const fx = hmIndices.USDKRW;
                    const fxPx = fx && (fx.price || fx.val);
                    const fxPct = fx && (fx.chgPct != null ? fx.chgPct : fx.pct);
                    if (fxPx && Number(fxPx) > 0) patchItem(it, fxPx, fxPct);
                    return;
                }
                const krMatch = sym.match(/^([0-9][0-9A-Z]{5})\.(KS|KQ)$/);
                if (krMatch) {
                    const st = hmStocks[krMatch[1]];
                    if (st && Number(st.price) > 0) patchItem(it, st.price, st.chg);
                    return;
                }
                const u = usRt[sym];
                if (u && Number(u.current_price || u.price) > 0) {
                    patchItem(it, u.current_price || u.price, u.day1 != null ? u.day1 : u.chg);
                }
            });

            if (touched > 0) {
                const semi6 = ob.items.filter(x => x.group === 'semi_us' && String(x.symbol || '').toUpperCase() !== 'SOXX');
                if (semi6.length > 0) {
                    const avg = semi6.reduce((acc, x) => acc + (Number(x.changePct) || 0), 0) / semi6.length;
                    ob.semiAvgPct = Number(avg.toFixed(2));
                    const findPct = (s) => {
                        const found = ob.items.find(x => String(x.symbol || '').toUpperCase() === s);
                        return found ? Number(found.changePct || 0) : 0;
                    };
                    const nqChg = findPct('NQ=F');
                    const nvdaChg = findPct('NVDA');
                    const muChg = findPct('MU');
                    const ewyChg = findPct('EWY');
                    const fmtS = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
                    if (ob.semiAvgPct >= 1.2 && ewyChg >= 0.5) {
                        ob.diagnosis = `미국 반도체 6대 핵심주 평균(${fmtS(ob.semiAvgPct)})과 MSCI 한국 ETF(${fmtS(ewyChg)})가 동반 강세입니다. 국내 반도체 대형주 및 코스피200 우호 수급 환경입니다.`;
                    } else if (ob.semiAvgPct <= -1.2 && ewyChg <= -0.5) {
                        ob.diagnosis = `미국 반도체 6대 핵심주 평균(${fmtS(ob.semiAvgPct)})과 MSCI 한국 ETF(${fmtS(ewyChg)})가 동반 약세입니다. 반도체 대형주 및 지수 하방 압력에 유의가 필요합니다.`;
                    } else {
                        ob.diagnosis = `나스닥100 선물 ${fmtS(nqChg)}, 미국 반도체 6인방 평균 ${fmtS(ob.semiAvgPct)}, 엔비디아 ${fmtS(nvdaChg)}, 마이크론 ${fmtS(muChg)}, MSCI 한국 ETF ${fmtS(ewyChg)} 흐름입니다.`;
                    }
                }
                const kstTime = new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false
                }).format(new Date());
                const baseTs = String(state.data.updated_at || '').replace(/\s*·\s*LIVE.*$/i, '').trim();
                state.data.updated_at = `${baseTs} · LIVE (${kstTime} KST)`;
                // [v242 S30] Only lock liveSyncDone when heatmap-live was non-warming (so KR/FX still refresh after cold boot)
                state.liveSyncDone = !hmIsWarming;
                window._dajavataMarketNoteCache = state.data;

                const root = document.getElementById('market-note-container');
                if (root && root.style.display !== 'none') {
                    // 이벤트 데스크 검색창에 타이핑 중이면 포커스를 깨지 않고 배지만 갱신 (오버레이는 야간선물 데스크 전용)
                    const act = document.activeElement;
                    const typingInEvents = state.activeDesk === 'events' && act && root.contains(act) && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA');
                    if (typingInEvents) {
                        syncProvenanceUi();
                        updatePulseStrip();
                    } else {
                        renderActiveDeskBody();
                    }
                }
            }
        } catch (e) {
        } finally {
            state.liveSyncInFlight = false;
        }
    }

    async function loadVoteData() {
        const secret = getOwnerSecret();
        try {
            const ctrl = new AbortController();
            const tm = setTimeout(() => ctrl.abort(), 25000);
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
        if (!state.voteData) {
            let local = null;
            try { local = JSON.parse(localStorage.getItem(LOCAL_VOTE_CACHE_KEY) || 'null'); } catch (e) {}
            const td = getNextKstTradingDateIso();
            state.voteData = (local && local.targetDate === td) ? local : {
                ok: true, offlineFallback: true, targetDate: td,
                cutoffNote: '매일 23:30 KST 마감 · 익일 KOSPI 종가 기준 자동 정산',
                longCount: 0, shortCount: 0, totalVotes: 0, longPct: 50, shortPct: 50,
                myVote: null, accuracyPct: null, settledCount: 0, history: [],
            };
        }
        return state.voteData;
    }

    async function submitVote(side) {
        if (state.voteSubmitting) return;
        state.voteSubmitting = true;
        if (!state.voteData) {
            state.voteData = {
                ok: true, targetDate: getNextKstTradingDateIso(),
                cutoffNote: '매일 23:30 KST 마감 · 익일 KOSPI 종가 기준 자동 정산',
                longCount: 0, shortCount: 0, totalVotes: 0, longPct: 50, shortPct: 50,
                myVote: null, accuracyPct: null, settledCount: 0, history: [],
            };
        }
        const prevVoteSnap = JSON.parse(JSON.stringify(state.voteData));
        const cur = state.voteData;
        if (cur.myVote !== side) {
            if (cur.myVote === 'long') cur.longCount = Math.max(0, cur.longCount - 1);
            if (cur.myVote === 'short') cur.shortCount = Math.max(0, cur.shortCount - 1);
            cur.myVote = side;
            if (side === 'long') cur.longCount += 1; else cur.shortCount += 1;
            cur.totalVotes = cur.longCount + cur.shortCount;
            cur.longPct = cur.totalVotes ? +(cur.longCount / cur.totalVotes * 100).toFixed(1) : 50;
            cur.shortPct = cur.totalVotes ? +(cur.shortCount / cur.totalVotes * 100).toFixed(1) : 50;
            renderActiveDeskBody();
        }

        const secret = getOwnerSecret();
        let persisted = false;
        try {
            const ctrl = new AbortController();
            const tm = setTimeout(() => ctrl.abort(), 25000);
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
                    persisted = true;
                }
            }
        } catch (e) {}
        if (!persisted) {
            state.voteData = prevVoteSnap;
        }
        state.voteSubmitting = false;
        renderActiveDeskBody();
    }

    async function openScanner(code, name, invert = false) {
        const clean = String(code || '').replace(/\.(KS|KQ)$/i, '').replace(/^\^/, '').trim();
        if (!clean || clean.includes('=')) return;
        const navSeqStart = typeof window._dajavataBumpNavSeq === 'function' ? window._dajavataBumpNavSeq() : Number(window._dajavataNavSeq || 0);
        if (!(window.ChartScanner && window.ChartScanner.__loaded) && typeof window.ensureChartScannerLoaded === 'function') {
            try {
                await window.ensureChartScannerLoaded();
            } catch (e) {}
        }
        if (Number(window._dajavataNavSeq || 0) !== navSeqStart) return;
        if (typeof window.openInDajavataScanner === 'function') {
            await window.openInDajavataScanner(clean, name || clean, { invertScale: !!invert });
            if (window.ChartScanner && typeof window.ChartScanner.setInvertScale === 'function') {
                setTimeout(() => {
                    if (Number(window._dajavataNavSeq || 0) !== navSeqStart) return;
                    const sc = document.getElementById('chart-scanner-container');
                    if (sc && getComputedStyle(sc).display !== 'none') window.ChartScanner.setInvertScale(!!invert);
                }, 180);
            }
        }
    }

    // ---------- Original DAJAVATA SVG Visualizations ----------
    function renderMiniSparkSvg(arr, isUp) {
        if (!Array.isArray(arr) || arr.length < 2) {
            return '<svg width="100%" height="28" viewBox="0 0 120 28"></svg>';
        }
        const min = Math.min(...arr);
        const max = Math.max(...arr);
        const span = max - min;
        const w = 120, h = 28, pad = 2.5;
        const pts = arr.map((v, i) => {
            const x = pad + (i / (arr.length - 1)) * (w - pad * 2);
            const y = span > 1e-9 ? (h - pad - ((v - min) / span) * (h - pad * 2)) : (h / 2);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const isGlSpark = !!(document.body && document.body.classList.contains('global-colors-theme'));
        const stroke = isUp ? (isGlSpark ? '#10b981' : '#f43f5e') : (isGlSpark ? '#ef4444' : '#38bdf8');
        const fill = isUp
            ? (isGlSpark ? 'rgba(16,185,129,0.14)' : 'rgba(244,63,94,0.14)')
            : (isGlSpark ? 'rgba(239,68,68,0.14)' : 'rgba(56,189,248,0.14)');
        const area = `${pad},${h - pad} ${pts.join(' ')} ${w - pad},${h - pad}`;
        return `
            <svg width="100%" height="28" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
                <polygon points="${area}" fill="${fill}"></polygon>
                <polyline points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"></polyline>
            </svg>
        `;
    }

    // 270-degree Circular Ring Donut Score (replaces 180-deg needle speedometer)
    function renderRingDonutSvg(score, label, uid) {
        const s = Math.max(0, Math.min(100, Number(score) || 0));
        const r = 52;
        const circ = 2 * Math.PI * r;
        const arcLen = circ * 0.75; // 270 deg
        const fillLen = arcLen * (s / 100);
        const col = s <= 24 ? '#38bdf8' : (s <= 44 ? '#0ea5e9' : (s <= 55 ? '#94a3b8' : (s <= 75 ? '#f59e0b' : '#f43f5e')));
        return `
            <svg viewBox="0 0 144 144" width="140" height="140" aria-label="${esc(label)} ${s}">
                <defs>
                    <linearGradient id="mn-ring-${uid}" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stop-color="#38bdf8"/>
                        <stop offset="50%" stop-color="#10b981"/>
                        <stop offset="100%" stop-color="${col}"/>
                    </linearGradient>
                </defs>
                <circle cx="72" cy="72" r="${r}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="11"
                    stroke-dasharray="${arcLen.toFixed(1)} ${circ.toFixed(1)}" stroke-linecap="round"
                    transform="rotate(135 72 72)"/>
                <circle cx="72" cy="72" r="${r}" fill="none" stroke="url(#mn-ring-${uid})" stroke-width="11"
                    stroke-dasharray="${fillLen.toFixed(1)} ${circ.toFixed(1)}" stroke-linecap="round"
                    transform="rotate(135 72 72)"/>
                <text x="72" y="70" text-anchor="middle" font-size="28" font-weight="900" fill="${col}">${s}</text>
                <text x="72" y="88" text-anchor="middle" font-size="11.5" font-weight="800" fill="currentColor">${esc(label)}</text>
                <text x="72" y="126" text-anchor="middle" font-size="9.5" fill="#94a3b8">0 공포 · 50 중립 · 100 탐욕</text>
            </svg>
        `;
    }

    // Unified Dual-Overlay KOSPI & KOSDAQ 20-day ADR Chart
    function renderDualAdrChartSvg(kpSeries, kqSeries) {
        const kp = Array.isArray(kpSeries) ? kpSeries : [];
        const kq = Array.isArray(kqSeries) ? kqSeries : [];
        const base = kp.length >= kq.length ? kp : kq;
        if (base.length < 2) {
            return '<div style="padding:24px; text-align:center; color:var(--text-muted); font-size:13px;">ADR 시계열을 수집 중입니다.</div>';
        }
        const W = 760, H = 200, padL = 44, padR = 20, padT = 16, padB = 26;
        const allVals = [...kp.map(x => Number(x.adr) || 100), ...kq.map(x => Number(x.adr) || 100)];
        const minV = Math.min(60, Math.floor(Math.min(...allVals) / 10) * 10);
        const maxV = Math.max(135, Math.ceil(Math.max(...allVals) / 10) * 10);
        const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV || 1)) * (H - padT - padB);
        const xOf = (i, len) => padL + (i / Math.max(1, len - 1)) * (W - padL - padR);

        const y120 = yOf(120), y100 = yOf(100), y75 = yOf(75);
        const kpPts = kp.map((d, i) => `${xOf(i, kp.length).toFixed(1)},${yOf(d.adr).toFixed(1)}`).join(' ');
        const kqPts = kq.map((d, i) => `${xOf(i, kq.length).toFixed(1)},${yOf(d.adr).toFixed(1)}`).join(' ');
        const kpLast = kp[kp.length - 1];
        const kqLast = kq[kq.length - 1];

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:215px; display:block;" aria-label="코스피 코스닥 20일 ADR 비교 차트">
                <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${Math.max(0, y120 - padT)}" fill="rgba(244,63,94,0.10)"/>
                <rect x="${padL}" y="${y75}" width="${W - padL - padR}" height="${Math.max(0, H - padB - y75)}" fill="rgba(56,189,248,0.10)"/>
                <line x1="${padL}" y1="${y120}" x2="${W - padR}" y2="${y120}" stroke="#f43f5e" stroke-dasharray="4 3" stroke-width="1"/>
                <line x1="${padL}" y1="${y100}" x2="${W - padR}" y2="${y100}" stroke="rgba(148,163,184,0.3)" stroke-dasharray="2 3" stroke-width="1"/>
                <line x1="${padL}" y1="${y75}" x2="${W - padR}" y2="${y75}" stroke="#38bdf8" stroke-dasharray="4 3" stroke-width="1"/>
                <text x="${padL - 6}" y="${y120 + 3}" text-anchor="end" font-size="10" fill="#fb7185">120 과열</text>
                <text x="${padL - 6}" y="${y100 + 3}" text-anchor="end" font-size="10" fill="#94a3b8">100</text>
                <text x="${padL - 6}" y="${y75 + 3}" text-anchor="end" font-size="10" fill="#38bdf8">75 침체</text>
                ${kpPts ? `<polyline points="${kpPts}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
                ${kqPts ? `<polyline points="${kqPts}" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 3" stroke-linejoin="round"/>` : ''}
                ${kpLast ? `<circle cx="${xOf(kp.length - 1, kp.length).toFixed(1)}" cy="${yOf(kpLast.adr).toFixed(1)}" r="4.5" fill="#38bdf8" stroke="#0f172a" stroke-width="1.5"/>` : ''}
                ${kqLast ? `<circle cx="${xOf(kq.length - 1, kq.length).toFixed(1)}" cy="${yOf(kqLast.adr).toFixed(1)}" r="4.2" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5"/>` : ''}
                <text x="${padL}" y="${H - 6}" font-size="10" fill="#94a3b8">${esc((base[0].date || '').slice(5))}</text>
                <text x="${(W / 2).toFixed(0)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">${esc((base[Math.floor(base.length / 2)].date || '').slice(5))}</text>
                <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="#94a3b8">${esc((base[base.length - 1].date || '').slice(5))}</text>
            </svg>
        `;
    }

    // DAJAVATA Signature Emerald-Cyan Area Trend Chart for K-Exports (replaces blue+red vertical bars)
    function renderHsAreaChartSvg(series, hsCode) {
        if (!Array.isArray(series) || series.length < 2) return '';
        const W = 380, H = 118, padL = 10, padR = 14, padT = 20, padB = 20;
        const vals = series.map(x => Number(x.expMusd) || 0);
        const minV = Math.min(...vals) * 0.85;
        const maxV = Math.max(1, Math.max(...vals) * 1.08);
        const avgV = vals.reduce((a, b) => a + b, 0) / vals.length;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const xOf = (i) => padL + (i / (series.length - 1)) * plotW;
        const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV || 1)) * plotH;

        const pts = series.map((pt, i) => `${xOf(i).toFixed(1)},${yOf(Number(pt.expMusd) || 0).toFixed(1)}`);
        const area = `${padL},${padT + plotH} ${pts.join(' ')} ${(padL + plotW).toFixed(1)},${padT + plotH}`;
        const yAvg = yOf(avgV);
        const lastIdx = series.length - 1;
        const lx = xOf(lastIdx);
        const ly = yOf(vals[lastIdx]);
        const lastVal = vals[lastIdx];
        const lastText = lastVal >= 1000 ? `$${(lastVal / 1000).toFixed(1)}B` : `$${Math.round(lastVal)}M`;
        const gid = `mn-hs-grad-${String(hsCode || 'x').replace(/\W/g, '')}`;

        const dots = series.map((pt, i) => {
            const x = xOf(i), y = yOf(Number(pt.expMusd) || 0);
            const isLast = i === lastIdx;
            const mo = String(pt.ym || '').slice(5);
            const showTick = i === 0 || isLast || i === Math.floor(series.length / 2);
            return `
                <g>
                    <title>${esc(pt.ym)}: $${fmtNum(pt.expMusd, 1)}M</title>
                    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isLast ? '4.5' : '2.4'}"
                        fill="${isLast ? '#10b981' : '#38bdf8'}" stroke="${isLast ? '#ecfdf5' : 'none'}" stroke-width="${isLast ? '1.8' : '0'}"/>
                    ${showTick ? `<text x="${x.toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : (isLast ? 'end' : 'middle')}" font-size="9.2" fill="${isLast ? '#34d399' : '#94a3b8'}" font-weight="${isLast ? '800' : '500'}">${esc(String(pt.ym || '').slice(2))}</text>` : ''}
                </g>
            `;
        }).join('');

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:124px; display:block;" aria-hidden="true">
                <defs>
                    <linearGradient id="${gid}" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stop-color="#10b981" stop-opacity="0.34"/>
                        <stop offset="65%" stop-color="#38bdf8" stop-opacity="0.10"/>
                        <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.0"/>
                    </linearGradient>
                </defs>
                <line x1="${padL}" y1="${yAvg.toFixed(1)}" x2="${W - padR}" y2="${yAvg.toFixed(1)}" stroke="rgba(148,163,184,0.34)" stroke-dasharray="3 3" stroke-width="1"/>
                <text x="${padL + 2}" y="${Math.max(11, yAvg - 3).toFixed(1)}" font-size="8.8" fill="#94a3b8">12M 평균 $${avgV >= 1000 ? `${(avgV / 1000).toFixed(1)}B` : `${Math.round(avgV)}M`}</text>
                <polygon points="${area}" fill="url(#${gid})"/>
                <polyline points="${pts.join(' ')}" fill="none" stroke="#2dd4bf" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>
                <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="9" fill="rgba(16,185,129,0.22)"/>
                <text x="${Math.min(W - padR, lx).toFixed(1)}" y="${Math.max(12, ly - 8).toFixed(1)}" text-anchor="end" font-size="10" font-weight="900" fill="#34d399">${esc(lastText)}</text>
                ${dots}
            </svg>
        `;
    }

    function renderValBandSvg(series, metric, lowBand, highBand) {
        if (!Array.isArray(series) || series.length < 3) {
            return '<div style="padding:24px; text-align:center; color:var(--text-muted);">밸류에이션 시계열 데이터가 없습니다.</div>';
        }
        const W = 720, H = 215, padL = 52, padR = 52, padT = 16, padB = 26;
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
        const areaV = `${padL},${H - padB} ${ptsV} ${W - padR},${H - padB}`;
        const hasBand = metric !== 'marcapJo' && lowBand > 0 && highBand > lowBand;
        const yHigh = hasBand ? yV(highBand) : padT;
        const yLow = hasBand ? yV(lowBand) : H - padB;
        const unit = metric === 'marcapJo' ? '조' : '배';

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:230px; display:block;">
                <defs>
                    <linearGradient id="mn-val-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.24"/>
                        <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.0"/>
                    </linearGradient>
                </defs>
                ${hasBand ? `
                    <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${Math.max(0, yHigh - padT)}" fill="rgba(244,63,94,0.09)"/>
                    <rect x="${padL}" y="${yLow}" width="${W - padL - padR}" height="${Math.max(0, H - padB - yLow)}" fill="rgba(16,185,129,0.10)"/>
                    <line x1="${padL}" y1="${yHigh}" x2="${W - padR}" y2="${yHigh}" stroke="#f43f5e" stroke-dasharray="4 3" stroke-width="1"/>
                    <line x1="${padL}" y1="${yLow}" x2="${W - padR}" y2="${yLow}" stroke="#10b981" stroke-dasharray="4 3" stroke-width="1"/>
                    <text x="${padL + 6}" y="${Math.max(padT + 11, yHigh - 4)}" font-size="10" fill="#fb7185">상위 20% 고평가권 (${highBand}${unit})</text>
                    <text x="${padL + 6}" y="${Math.min(H - padB - 4, yLow + 12)}" font-size="10" fill="#34d399">하위 20% 저평가권 (${lowBand}${unit})</text>
                ` : ''}
                <polygon points="${areaV}" fill="url(#mn-val-grad)"/>
                <polyline points="${ptsI}" fill="none" stroke="rgba(148,163,184,0.45)" stroke-width="1.5" stroke-dasharray="3 2"/>
                <polyline points="${ptsV}" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linejoin="round"/>
                <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#7dd3fc">${maxV.toFixed(1)}${unit}</text>
                <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="#7dd3fc">${minV.toFixed(1)}${unit}</text>
                <text x="${W - padR + 6}" y="${padT + 8}" font-size="10" fill="#94a3b8">${Math.round(maxI).toLocaleString()}</text>
                <text x="${W - padR + 6}" y="${H - padB}" font-size="10" fill="#94a3b8">${Math.round(minI).toLocaleString()}</text>
                <text x="${padL}" y="${H - 6}" font-size="10" fill="#94a3b8">${esc(series[0].date)}</text>
                <text x="${W / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">${esc(series[Math.floor(series.length / 2)].date)}</text>
                <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="#94a3b8">${esc(series[series.length - 1].date)}</text>
            </svg>
        `;
    }

    function renderDualLineSvg(series, k1, l1, c1, k2, l2, c2, unit = '조 원') {
        if (!Array.isArray(series) || series.length < 2) return '';
        const W = 720, H = 185, padL = 48, padR = 48, padT = 16, padB = 24;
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
            <div style="display:flex; gap:14px; font-size:12px; color:var(--text-muted); flex-wrap:wrap;">
                <span><strong style="color:${c1};">● ${esc(l1)}</strong> (좌축, ${esc(unit)})</span>
                <span><strong style="color:${c2};">● ${esc(l2)}</strong> (우축, ${esc(unit)})</span>
            </div>
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:195px; display:block;">
                <polyline points="${p1}" fill="none" stroke="${c1}" stroke-width="2.3"/>
                <polyline points="${p2}" fill="none" stroke="${c2}" stroke-width="2.3" stroke-dasharray="4 2"/>
                <text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="10" fill="${c1}">${max1.toFixed(1)}</text>
                <text x="${padL - 5}" y="${H - padB}" text-anchor="end" font-size="10" fill="${c1}">${min1.toFixed(1)}</text>
                <text x="${W - padR + 5}" y="${padT + 8}" font-size="10" fill="${c2}">${max2.toFixed(1)}</text>
                <text x="${W - padR + 5}" y="${H - padB}" font-size="10" fill="${c2}">${min2.toFixed(1)}</text>
                <text x="${padL}" y="${H - 5}" font-size="10" fill="#94a3b8">${esc(String(series[0].date || '').slice(5))}</text>
                <text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="10" fill="#94a3b8">${esc(String(series[series.length - 1].date || '').slice(5))}</text>
            </svg>
        `;
    }

    // ---------- Top 4-Metric Macro Pulse Strip ----------
    function updatePulseStrip() {
        const strip = document.getElementById('mn-pulse-strip');
        if (!strip || !state.data) return;
        const ob = state.data.overnight_board || {};
        const sent = state.data.sentiment_adr || {};
        const mv = state.data.market_valuation || {};
        const lock = state.data.lockup_schedule || {};
        const semiAvg = Number(ob.semiAvgPct || 0);
        const krFg = sent.krFearGreed || { score: 50, label: '중립' };
        const d7Cnt = (lock.items || []).filter(it => {
            const d = diffDaysFromToday(it.date);
            return d != null && d >= 0 && d <= 7;
        }).length;

        strip.innerHTML = `
            <div class="mn-pulse-chip" data-mn-desk="pulse">
                <span class="mn-pc-lbl">미국 반도체 6인방 평균</span>
                <div class="mn-pc-val"><span class="${chgClass(semiAvg)}">${fmtChg(semiAvg)}</span><span class="mn-pc-sub">장전 시그널</span></div>
            </div>
            <div class="mn-pulse-chip" data-mn-desk="pulse" data-mn-anchor="mn-sec-sentiment">
                <span class="mn-pc-lbl">한국 공포 · 탐욕 (ADR ${fmtNum(sent.kospiAdrNow, 1)}%)</span>
                <div class="mn-pc-val"><span>${krFg.score}점</span><span class="mn-pc-sub">${esc(krFg.label)}</span></div>
            </div>
            <div class="mn-pulse-chip" data-mn-desk="valuation">
                <span class="mn-pc-lbl">KRX 당일 거래대금</span>
                <div class="mn-pc-val"><span>${fmtNum(mv.krxTodayTradingValueJo, 1)}조 원</span><span class="mn-pc-sub">PBR ${fmtNum((mv.kospi || {}).pbr, 2)}배</span></div>
            </div>
            <div class="mn-pulse-chip" data-mn-desk="events" data-events-sub="lockup">
                <span class="mn-pc-lbl">D-7 의무보유 해제 임박</span>
                <div class="mn-pc-val"><span class="${(d7Cnt + (lock.upcomingEstimated || []).filter(it => { const d = diffDaysFromToday(it.date); return d != null && d >= 0 && d <= 7; }).length) > 0 ? 'mn-chg-up' : ''}">${d7Cnt + (lock.upcomingEstimated || []).filter(it => { const d = diffDaysFromToday(it.date); return d != null && d >= 0 && d <= 7; }).length}건</span><span class="mn-pc-sub">확정 ${fmtNum(lock.count)} · 예정 ${fmtNum((lock.upcomingEstimated || []).length)}건</span></div>
            </div>
        `;
    }

    // ---------- Desk 1: Macro & Sentiment Pulse ----------
    function renderPulseDesk() {
        const ob = (state.data && state.data.overnight_board) || {};
        const s = (state.data && state.data.sentiment_adr) || {};
        const items = ob.items || [];

        // Left: Semiconductor Diverging Horizontal Ranking Bar (US 6 + SOXX + KR Top 2)
        const semiItems = items
            .filter(x => x.group === 'semi_us' || x.group === 'semi_kr')
            .slice()
            .sort((a, b) => (Number(b.changePct) || 0) - (Number(a.changePct) || 0));
        const maxAbs = Math.max(2.0, ...semiItems.map(x => Math.abs(Number(x.changePct) || 0)));

        const rankRows = semiItems.map(it => {
            const pct = Number(it.changePct) || 0;
            const widthPct = Math.min(48, (Math.abs(pct) / maxAbs) * 48);
            const leftPct = pct >= 0 ? 50 : (50 - widthPct);
            const isGlobalFlip = document.body.classList.contains('global-colors-theme');
            const barCol = pct >= 0
                ? (isGlobalFlip ? 'linear-gradient(90deg, #10b981, #059669)' : 'linear-gradient(90deg, #f87171, #ef4444)')
                : (isGlobalFlip ? 'linear-gradient(90deg, #ef4444, #f87171)' : 'linear-gradient(90deg, #0284c7, #38bdf8)');
            const digits = it.unit === '원' ? 0 : 2;
            const priceDisp = it.unit === '$' ? `$${fmtNum(it.price, digits)}` : `${fmtNum(it.price, digits)}원`;
            const mktTag = it.group === 'semi_kr' ? 'KRX' : 'US';
            return `
                <div class="mn-rank-row" data-mn-scan="${esc(it.symbol)}" data-mn-name="${esc(it.name)}" title="클릭하여 AI 차트 스캐너에서 분석">
                    <div class="mn-rank-name">
                        <strong>${esc(it.name)}</strong>
                        <span>${mktTag} · ${esc(it.symbol.replace('.KS', ''))}</span>
                    </div>
                    <div class="mn-div-track">
                        <div class="mn-div-mid"></div>
                        <div class="mn-div-bar" style="left:${leftPct.toFixed(1)}%; width:${Math.max(1.5, widthPct).toFixed(1)}%; background:${barCol};"></div>
                    </div>
                    <span class="mn-rank-price">${esc(priceDisp)}</span>
                    <span class="mn-rank-chg ${chgClass(pct)}">${fmtChg(pct)}</span>
                </div>
            `;
        }).join('');

        // Right: Compact Macro Futures & Korea Proxy Matrix
        const macroItems = items.filter(x => x.group === 'futures' || x.group === 'korea_proxy');
        const matrixCards = macroItems.map(it => {
            const digits = (it.symbol === 'KRW=X' || it.unit !== '원') ? 2 : 0;
            const priceDisp = it.unit === '$' ? `$${fmtNum(it.price, digits)}` : `${fmtNum(it.price, digits)}${it.unit === '원' ? '원' : ''}`;
            const clickable = !it.symbol.includes('=') && !it.symbol.startsWith('^');
            return `
                <div class="mn-matrix-card" ${clickable ? `data-mn-scan="${esc(it.symbol)}" data-mn-name="${esc(it.name)}"` : ''}>
                    <div class="mn-mc-top">
                        <strong>${esc(it.name)}</strong>
                        <span>${esc(it.symbol)}</span>
                    </div>
                    <div class="mn-mc-val-row">
                        <span class="mn-mc-val">${esc(priceDisp)}</span>
                        <span class="${chgClass(it.changePct)}">${fmtChg(it.changePct)}</span>
                    </div>
                    ${renderMiniSparkSvg(it.spark, it.changePct >= 0)}
                </div>
            `;
        }).join('');

        const sessionPills = (ob.timelineMarkers || []).map(m =>
            `<span class="mn-session-pill"><strong>${esc(m.time)}</strong>${esc(m.label)}</span>`
        ).join('');

        // Sentiment 270-deg Ring + Factor Spectrum + Unified Dual ADR
        const kr = s.krFearGreed || { score: 50, label: '중립', factors: [] };
        const us = s.usFearGreed || { score: 50, label: '중립', factors: [] };
        const kpToday = s.kospiToday || {};
        const kqToday = s.kosdaqToday || {};
        const kpAdr = Number(s.kospiAdrNow || 100);
        const kqAdr = Number(s.kosdaqAdrNow || 100);

        const adrBadge = (v) => v >= 120
            ? '<span class="mn-badge-risk mn-badge-high">과열권 (120↑)</span>'
            : (v <= 75 ? '<span class="mn-badge-risk mn-badge-blue">침체·바닥권 (75↓)</span>' : '<span class="mn-badge-risk mn-badge-low">중립 구간</span>');

        const renderFactorMatrix = (factors) => (factors || []).map(f => {
            const col = f.score >= 65 ? 'linear-gradient(90deg,#f59e0b,#f43f5e)' : (f.score <= 35 ? 'linear-gradient(90deg,#0284c7,#38bdf8)' : 'linear-gradient(90deg,#0ea5e9,#10b981)');
            return `
                <div class="mn-factor-row">
                    <div class="mn-factor-meta">
                        <span>${esc(f.name)}</span>
                        <strong>${esc(f.value)} <small style="color:var(--text-muted); font-weight:600;">(${f.score})</small></strong>
                    </div>
                    <div class="mn-spec-track"><div class="mn-spec-fill" style="width:${f.score}%; background:${col};"></div></div>
                </div>
            `;
        }).join('');

        // [v136 U-08a] Deterministic Pre-Market Regime & 1R Sizing Playbook Card
        const mqp = (state.data && state.data.macro_quant_pulse) || {};
        const vixTerm = mqp.vixTerm || {};
        const vixRatio = Number(vixTerm.ratio);
        const semiAvgNum = Number(ob.semiAvgPct || 0);
        const krScoreNum = Number((kr && kr.score) != null ? kr.score : 50);
        let regimePts = 0;
        const regimeReasons = [];
        if (Number.isFinite(vixRatio)) {
            if (vixRatio >= 1.0) { regimePts -= 2; regimeReasons.push(`VIX 백워데이션(${vixRatio.toFixed(2)})`); }
            else if (vixRatio <= 0.88) { regimePts += 1; regimeReasons.push(`VIX 안정 콘탱고(${vixRatio.toFixed(2)})`); }
        }
        if (kpAdr >= 120 || kqAdr >= 120) { regimePts -= 1; regimeReasons.push(`ADR 과열(${kpAdr.toFixed(0)}%)`); }
        else if (kpAdr > 0 && kpAdr <= 75) { regimePts += 1; regimeReasons.push(`ADR 침체·반등권(${kpAdr.toFixed(0)}%)`); }
        if (semiAvgNum >= 1.5) { regimePts += 1; regimeReasons.push(`반도체 강세(${fmtChg(semiAvgNum)})`); }
        else if (semiAvgNum <= -1.5) { regimePts -= 1; regimeReasons.push(`반도체 약세(${fmtChg(semiAvgNum)})`); }
        if (krScoreNum <= 25) { regimePts -= 1; regimeReasons.push(`공포 국면(${krScoreNum}점)`); }
        else if (krScoreNum >= 55 && krScoreNum <= 75) { regimePts += 1; regimeReasons.push(`건전 탐욕(${krScoreNum}점)`); }
        const regimeCfg = regimePts <= -2
            ? { badge: '🔴 방어 레짐 · 0.5R 축소 권장', riskPct: 0.5, border: 'rgba(244,63,94,0.45)', bg: 'rgba(244,63,94,0.10)', guide: '변동성 확대·과열 구간입니다. 신규 돌파 추격을 자제하고 1회 리스크를 절반(0.5R)으로 축소하세요.' }
            : (regimePts >= 1
                ? { badge: '🟢 정상·우호 레짐 · 1.0R 표준 운용', riskPct: 1.0, border: 'rgba(16,185,129,0.45)', bg: 'rgba(16,185,129,0.10)', guide: '변동성 구조와 반도체·심리 지표가 우호적입니다. 계획된 주도주 돌파/눌림 타점에 표준 1.0R 운용이 가능합니다.' }
                : { badge: '🟡 중립·선별 레짐 · 0.75R 권장', riskPct: 0.75, border: 'rgba(245,158,11,0.45)', bg: 'rgba(245,158,11,0.10)', guide: '혼조·방향성 탐색 구간입니다. 확실한 A급 주도주만 선별 진입하고 0.75R 비중으로 방어력을 유지하세요.' });

        const playbookHtml = state.data ? `
            <div class="mn-panel" id="mn-regime-playbook-card" style="margin-bottom:14px; border-color:${regimeCfg.border}; background:${regimeCfg.bg};">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div style="flex:1; min-width:240px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                            <span style="font-size:13.5px; font-weight:900;">🧭 장전 레짐 &amp; 1R 사이징 플레이북</span>
                            <span class="mn-badge-risk" style="border:1px solid ${regimeCfg.border}; font-weight:800;">${regimeCfg.badge}</span>
                        </div>
                        <div class="mn-playbook-guide" style="font-size:12px; line-height:1.5;">
                            ${esc(regimeCfg.guide)}
                            ${regimeReasons.length ? ` <span class="mn-playbook-reasons">(${esc(regimeReasons.join(' · '))})</span>` : ''}
                        </div>
                    </div>
                    <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
                        <button type="button" class="mn-pill-btn" id="mn-copy-premarket-brief" style="padding:8px 12px; font-weight:800; white-space:nowrap;" title="장전 레짐·반도체·공포탐욕·ADR·D-7 의무보유 요약을 클립보드에 1클릭 복사">
                            📋 장전 브리핑 복사
                        </button>
                        <button type="button" class="mn-pill-btn" id="mn-save-brief-to-trader" style="padding:8px 12px; font-weight:800; white-space:nowrap;" title="장전 브리핑을 내 트레이더 룸 오늘의 시황 메모(sessionNotes) 상단에 자동 저장">
                            📝 트레이더 메모 저장
                        </button>
                        <button type="button" class="mn-pill-btn active" data-mn-open-calc-risk="${regimeCfg.riskPct}" style="padding:8px 14px; font-weight:800; white-space:nowrap;">
                            📐 권장 ${regimeCfg.riskPct}R로 리스크 계산기 열기 →
                        </button>
                    </div>
                </div>
            </div>
        ` : '';

        return `
            ${playbookHtml}
            <div class="mn-split-terminal">
                <div class="mn-panel">
                    <h3>
                        <span>💻 글로벌 반도체 vs 국내 투톱 상대강도 랭킹</span>
                        <span style="font-size:11.5px; color:var(--text-muted);">종목 클릭 → AI 차트 스캐너</span>
                    </h3>
                    <div class="mn-rank-list">${rankRows}</div>
                </div>
                <div class="mn-panel">
                    <h3>
                        <span>🌐 야간 선물 · 한국 대리지표 매트릭스</span>
                        <span class="mn-badge-risk mn-badge-blue">반도체 평균 ${fmtChg(ob.semiAvgPct)}</span>
                    </h3>
                    <div class="mn-signal-box">
                        <strong>⚡ AI 디커플링 시그널 진단:</strong> ${esc(ob.diagnosis || '공식 시세를 불러오는 중입니다.')}
                    </div>
                    <div class="mn-compact-matrix">${matrixCards}</div>
                    <div class="mn-session-strip">${sessionPills}</div>
                </div>
            </div>

            <div class="mn-grid-2" id="mn-sec-sentiment">
                <div class="mn-panel">
                    <h3><span>🇰🇷 한국 공포 · 탐욕 스코어</span><span style="font-size:11.5px; color:var(--text-muted);">5대 실측 팩터 합산</span></h3>
                    <div class="mn-ring-layout">
                        <div class="mn-ring-box">${renderRingDonutSvg(kr.score, kr.label, 'kr')}</div>
                        <div class="mn-factor-list">${renderFactorMatrix(kr.factors)}</div>
                    </div>
                </div>
                <div class="mn-panel">
                    <h3><span>🇺🇸 미국 공포 · 탐욕 스코어</span><span style="font-size:11.5px; color:var(--text-muted);">VIX · 모멘텀 · 변동성 · 달러</span></h3>
                    <div class="mn-ring-layout">
                        <div class="mn-ring-box">${renderRingDonutSvg(us.score, us.label, 'us')}</div>
                        <div class="mn-factor-list">${renderFactorMatrix(us.factors)}</div>
                    </div>
                </div>
            </div>

            <div class="mn-panel">
                <h3>
                    <span>📊 코스피 · 코스닥 20일 등락비율(ADR) 통합 비교</span>
                    <span style="font-size:12px; color:var(--text-muted);">
                        <strong class="mn-adr-legend-kp">━ 코스피 ${kpAdr.toFixed(1)}%</strong> ·
                        <strong class="mn-adr-legend-kq">┅ 코스닥 ${kqAdr.toFixed(1)}%</strong>
                    </span>
                </h3>
                ${renderDualAdrChartSvg(s.kospiAdrSeries, s.kosdaqAdrSeries)}
                <div class="mn-adr-summary">
                    <div class="mn-adr-mini">
                        <div class="mn-adr-mini-top">
                            <strong>코스피 (${esc(kpToday.bizdate || '-')}) · 거래대금 ${fmtNum(kpToday.tradingValueJo, 2)}조</strong>
                            ${adrBadge(kpAdr)}
                        </div>
                        <span>상승 <strong class="mn-chg-up">${fmtNum(kpToday.rise)}</strong> · 하락 <strong class="mn-chg-down">${fmtNum(kpToday.fall)}</strong> · 보합 ${fmtNum(kpToday.steady)}</span>
                    </div>
                    <div class="mn-adr-mini">
                        <div class="mn-adr-mini-top">
                            <strong>코스닥 (${esc(kqToday.bizdate || '-')}) · 거래대금 ${fmtNum(kqToday.tradingValueJo, 2)}조</strong>
                            ${adrBadge(kqAdr)}
                        </div>
                        <span>상승 <strong class="mn-chg-up">${fmtNum(kqToday.rise)}</strong> · 하락 <strong class="mn-chg-down">${fmtNum(kqToday.fall)}</strong> · 보합 ${fmtNum(kqToday.steady)}</span>
                    </div>
                </div>
            </div>

            ${renderMacroQuantPulseSection()}

            <div class="mn-disclaimer">※ Yahoo Finance 공식 선물·반도체 시세, 네이버·KRX 공식 등락 종목, Cboe 공식 VIX 곡선, 미 연준 FRED 거시 지표 및 미 CFTC 인가 Kalshi 실자금 예측시장 공개 데이터를 기반으로 자동 산출됩니다.</div>
        `;
    }

    function renderMacroQuantPulseSection() {
        const mq = (state.data && state.data.macro_quant_pulse) || {};
        const vix = mq.vixTerm || {};
        const fred = mq.fredRegime || {};
        const odds = mq.predictionOdds || {};
        const vPts = Array.isArray(vix.points) ? vix.points : [];
        const fItems = Array.isArray(fred.items) ? fred.items : [];
        const oCards = Array.isArray(odds.cards) ? odds.cards : [];
        if (!vPts.length && !fItems.length && !oCards.length) return '';

        const toneCls = (t) => t === 'risk' ? 'mn-badge-high' : (t === 'warn' ? 'mn-badge-warn' : 'mn-badge-low');

        // 1. Cboe VIX Term Structure SVG curve
        let vixSvg = '';
        if (vPts.length >= 2) {
            const W = 420, H = 132, pL = 36, pR = 28, pT = 22, pB = 26;
            const vals = vPts.map(x => Number(x.value) || 0);
            const minV = Math.max(0, Math.min(...vals) - 2.5);
            const maxV = Math.max(minV + 4, Math.max(...vals) + 2.5);
            const xOf = (i) => pL + (i / (vPts.length - 1)) * (W - pL - pR);
            const yOf = (v) => pT + (1 - (v - minV) / (maxV - minV || 1)) * (H - pT - pB);
            const strokeCol = vix.tone === 'risk' ? '#f43f5e' : (vix.tone === 'warn' ? '#f59e0b' : '#10b981');
            const poly = vPts.map((pt, i) => `${xOf(i).toFixed(1)},${yOf(pt.value).toFixed(1)}`).join(' ');
            const nodes = vPts.map((pt, i) => {
                const x = xOf(i), y = yOf(pt.value);
                const chgSign = Number(pt.change) > 0 ? `+${pt.change}` : `${pt.change}`;
                return `
                    <g>
                        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${strokeCol}" stroke="#0f172a" stroke-width="2"/>
                        <text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="800" fill="${strokeCol}">${fmtNum(pt.value, 2)}</text>
                        <text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#94a3b8">${esc(pt.symbol)}</text>
                        <title>${esc(pt.symbol)}: ${pt.value} (${chgSign})</title>
                    </g>
                `;
            }).join('');
            vixSvg = `
                <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:136px; display:block;" aria-label="Cboe VIX 기간구조 곡선">
                    <line x1="${pL}" y1="${H - pB}" x2="${W - pR}" y2="${H - pB}" stroke="rgba(148,163,184,0.2)" stroke-width="1"/>
                    <polyline points="${poly}" fill="none" stroke="${strokeCol}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
                    ${nodes}
                </svg>
            `;
        }

        const fredRowsHtml = fItems.map(it => {
            const valFmt = it.unit === 'pt' ? fmtNum(it.value, 3) : `${fmtNum(it.value, 2)}${esc(it.unit)}`;
            return `
                <div class="mn-mq-fred-row">
                    <div class="mn-mq-fred-info">
                        <strong>${esc(it.label)}</strong>
                        <span class="mn-mq-fred-date">${esc(it.id)} · ${esc(it.date)}</span>
                    </div>
                    <div class="mn-mq-fred-right">
                        <span class="mn-mq-fred-val">${valFmt}</span>
                        <span class="mn-badge-risk ${toneCls(it.tone)}">${esc(it.status)}</span>
                    </div>
                </div>
            `;
        }).join('');

        const oddsHtml = oCards.map(c => {
            const safeUrl = /^https?:\/\//i.test(String(c.url || '')) ? c.url : 'https://kalshi.com/';
            const bars = (c.outcomes || []).map(o => `
                <div class="mn-mq-odd-row">
                    <div class="mn-mq-odd-top">
                        <span>${esc(o.label)}</span>
                        <strong>${fmtNum(o.probPct, 1)}%</strong>
                    </div>
                    <div class="mn-mq-odd-track">
                        <div class="mn-mq-odd-fill" style="width:${Math.max(2, Math.min(100, Number(o.probPct) || 0))}%"></div>
                    </div>
                </div>
            `).join('');
            return `
                <div class="mn-mq-odd-card">
                    <div class="mn-mq-odd-head">
                        <span class="mn-mq-odd-cat">${esc(c.category)}</span>
                        <a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer" class="mn-mq-odd-link">Kalshi ↗</a>
                    </div>
                    <div class="mn-mq-odd-title">${esc(c.title)}</div>
                    <div class="mn-mq-odd-bars">${bars}</div>
                </div>
            `;
        }).join('');

        return `
            <div class="mn-grid-2">
                ${vPts.length ? `
                    <div class="mn-card">
                        <div class="mn-card-head">
                            <div>
                                <div class="mn-card-title">📐 Cboe VIX 기간구조 &amp; VVIX 변동성</div>
                                <div class="mn-card-meta">${esc(vix.source || 'Cboe')} · 기준 ${esc(vix.asOf || '-')}</div>
                            </div>
                            <span class="mn-badge-risk ${toneCls(vix.tone)}">${esc(vix.structure || '-')}</span>
                        </div>
                        ${vixSvg}
                        <div class="mn-mq-vix-pills">
                            <span>VIX/VIX3M 비율: <strong>${vix.ratio != null ? fmtNum(vix.ratio, 3) : '-'}</strong></span>
                            <span>VVIX (변동성의 변동성): <strong>${vix.vvix != null ? fmtNum(vix.vvix, 2) : '-'}</strong></span>
                        </div>
                        <div class="mn-mq-note">${esc(vix.note || '')}</div>
                    </div>
                ` : ''}

                ${fItems.length ? `
                    <div class="mn-card">
                        <div class="mn-card-head">
                            <div>
                                <div class="mn-card-title">🚦 미 연준 FRED 5대 거시 레짐 신호등</div>
                                <div class="mn-card-meta">${esc(fred.source || 'FRED')}</div>
                            </div>
                            <span class="mn-badge-risk ${toneCls(fred.tone)}">${esc(fred.overall || '-')}</span>
                        </div>
                        <div class="mn-mq-fred-list">${fredRowsHtml}</div>
                    </div>
                ` : ''}
            </div>

            ${oCards.length ? `
                <div class="mn-card">
                    <div class="mn-card-head">
                        <div>
                            <div class="mn-card-title">🎯 실자금 거시 예측시장 확률 보드 (Kalshi · 미 CFTC 인가)</div>
                            <div class="mn-card-meta">뉴스 추측이 아닌 실제 자금이 체결된 FOMC 금리·경기침체·CPI·GDP 시장 확률</div>
                        </div>
                        <span class="mn-badge-risk mn-badge-blue">실시간 확률</span>
                    </div>
                    <div class="mn-mq-odds-grid">${oddsHtml}</div>
                </div>
            ` : ''}
        `;
    }

    // ---------- Desk 2: K-Exports Momentum (Korea Customs) ----------
    function renderRelatedChips(relatedStr) {
        if (!relatedStr) return '';
        const names = String(relatedStr).split('·').map(s => s.trim()).filter(Boolean);
        // [v204 Track B-3] 0-API live intraday % join from DajavataLiveQuotes
        const quotes = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function')
            ? window.DajavataLiveQuotes.getAllQuotes()
            : {};
        return names.map(nm => {
            const code = RELATED_STOCK_CODES[nm];
            if (code) {
                const q = quotes[String(code).toUpperCase()] || quotes[code] || null;
                const chg = q && q.chg != null && Number.isFinite(Number(q.chg)) ? Number(q.chg) : null;
                const chgBadge = chg != null
                    ? ` <b class="${chgClass(chg)}" style="font-variant-numeric:tabular-nums;">${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%</b>`
                    : '';
                return `<button type="button" class="mn-stock-chip" data-mn-scan="${esc(code)}" data-mn-name="${esc(nm)}" title="${esc(nm)} AI 차트 스캐너 열기">${esc(nm)}${chgBadge} ↗</button>`;
            }
            return `<span class="mn-stock-chip" style="cursor:default;">${esc(nm)}</span>`;
        }).join('');
    }

    function renderExportsDesk() {
        const ct = (state.data && state.data.customs_trade) || {};
        const hl = ct.headline || {};
        const annual = ct.annual || [];
        const countries = ct.countries || [];
        const freight = ct.freightUsEu || [];
        const allHs = ct.hsItems || [];

        // Filter & sort HS items
        let filteredHs = allHs.filter(h => state.hsCategory === 'all' || HS_CATEGORY_MAP[h.hs] === state.hsCategory);
        if (state.hsSort === 'yoy') {
            const yoyNum = (x) => (x.yoyPct !== null && x.yoyPct !== undefined && x.yoyPct !== '' && Number.isFinite(Number(x.yoyPct))) ? Number(x.yoyPct) : -999;
            filteredHs = filteredHs.slice().sort((a, b) => yoyNum(b) - yoyNum(a));
        } else if (state.hsSort === 'size') {
            filteredHs = filteredHs.slice().sort((a, b) => (Number(b.latestMusd) || 0) - (Number(a.latestMusd) || 0));
        }

        const catBtns = [
            { id: 'all', label: `전체 (${allHs.length})` },
            { id: 'semi', label: '반도체 (4)' },
            { id: 'parts', label: '부품·소재 (2)' },
            { id: 'consumer', label: 'K-소비재 (2)' },
            { id: 'power_ev', label: '전력·EV (2)' },
        ];
        const sortBtns = [
            { id: 'yoy', label: 'YoY 성장률 순' },
            { id: 'size', label: '수출 규모 순' },
            { id: 'default', label: '기본 순서' },
        ];

        const calcHs3mAccelPct = (h) => {
            const sArr = Array.isArray(h && h.series) ? h.series : [];
            if (sArr.length < 6) return 0;
            const vals = sArr.map(pt => Number(pt && (pt.expMusd ?? pt.value ?? pt.val ?? pt.musd ?? 0))).filter(v => v > 0);
            if (vals.length < 6) return 0;
            const rec3 = vals.slice(-3).reduce((a, b) => a + b, 0) / 3;
            const prev3 = vals.slice(-6, -3).reduce((a, b) => a + b, 0) / 3;
            return prev3 > 0 ? ((rec3 - prev3) / prev3) * 100 : 0;
        };
        const hsCardsHtml = filteredHs.map((h, idx) => {
            const eokUsd = (Number(h.latestMusd) || 0) / 100.0;
            const yoyVal = Number(h.yoyPct);
            const yoyCls = yoyVal >= 50 ? 'mn-badge-low' : (yoyVal >= 0 ? 'mn-badge-blue' : 'mn-badge-high');
            // [v162 U-11 / v232 P2-15] 0-API K-Export 3M Acceleration / Deceleration inflection badge
            let accelBadgeHtml = '';
            const deltaPct = calcHs3mAccelPct(h);
            if (deltaPct >= 4) accelBadgeHtml = `<span class="mn-badge-risk mn-badge-low" title="최근 3개월 평균 수출액이 직전 3개월 대비 +${deltaPct.toFixed(1)}% 가속">⚡ 가속</span>`;
            else if (deltaPct <= -4) accelBadgeHtml = `<span class="mn-badge-risk mn-badge-high" title="최근 3개월 평균 수출액이 직전 3개월 대비 ${deltaPct.toFixed(1)}% 둔화">📉 둔화</span>`;
            return `
                <div class="mn-hs-card">
                    <div class="mn-hs-head">
                        <div class="mn-hs-title">
                            ${state.hsSort === 'yoy' ? `<span class="mn-hs-rank">#${idx + 1}</span>` : ''}
                            ${esc(h.name)}
                            <span class="mn-hs-code">HS ${esc(h.hs)}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
                            ${accelBadgeHtml}
                            <span class="mn-badge-risk ${yoyCls}">YoY ${h.yoyPct != null ? fmtChg(h.yoyPct, 1) : '-'}</span>
                        </div>
                    </div>
                    <div class="mn-hs-metrics">
                        <span class="mn-hs-amt">$${fmtNum(h.latestMusd, 1)}M <small>(${fmtNum(eokUsd, 1)}억$)</small></span>
                        <span class="mn-hs-mom">${esc(h.latestYm)} · MoM <strong class="${chgClass(h.momPct)}">${h.momPct != null ? fmtChg(h.momPct, 1) : '-'}</strong></span>
                    </div>
                    ${renderHsAreaChartSvg(h.series, h.hs)}
                    ${(() => {
                        if (!h.related) return '';
                        const relPairs = String(h.related).split('·').map(s => s.trim()).filter(Boolean)
                            .map(nm => ({ name: nm, code: RELATED_STOCK_CODES[nm] || '' }))
                            .filter(x => x.code);
                        const mcBtn = (relPairs.length >= 2 && (accelBadgeHtml.includes('가속') || Number(h.yoyPct) >= 5))
                            ? `<button type="button" class="mn-chart-btn mn-hs-mc-btn" data-mn-hs-mc="${esc(relPairs.slice(0, 6).map(r => `${r.code}|${r.name}`).join(','))}" title="${esc(h.name)} 대표 수혜주 멀티차트 한눈에 열기">📊 대표주 멀티차트</button>`
                            : '';
                        return `<div class="mn-stock-chips">${renderRelatedChips(h.related)}${mcBtn}</div>`;
                    })()}
                </div>
            `;
        }).join('');

        const maxYoyAbs = Math.max(50, ...allHs.map(x => Math.abs(Number(x.yoyPct) || 0)));

        // [v226 U3 / v229 P3-6] Aggregate up to 6 distinct leader stocks from top accelerating / high-YoY K-Export HS items (prioritizing active category & excluding null YoY)
        const _accelBatchPairs = (() => {
            const seen = new Set();
            const out = [];
            const scoreHs = (h) => {
                const yoy = (h && h.yoyPct != null && Number.isFinite(Number(h.yoyPct))) ? Number(h.yoyPct) : -999;
                const mom3 = calcHs3mAccelPct(h);
                return (mom3 >= 4 ? 1000 + mom3 : 0) + yoy;
            };
            const primary = (state.hsCategory && state.hsCategory !== 'all' && Array.isArray(filteredHs) && filteredHs.length)
                ? filteredHs.slice().sort((a, b) => scoreHs(b) - scoreHs(a))
                : [];
            const rest = allHs.slice().sort((a, b) => scoreHs(b) - scoreHs(a));
            primary.concat(rest).forEach(h => {
                if (!h || !h.related || h.yoyPct == null || !Number.isFinite(Number(h.yoyPct)) || Number(h.yoyPct) <= 0) return;
                String(h.related).split('·').map(s => s.trim()).forEach(nm => {
                    const cd = RELATED_STOCK_CODES[nm];
                    if (cd && !seen.has(cd) && out.length < 6) {
                        seen.add(cd);
                        out.push(`${cd}|${nm}`);
                    }
                });
            });
            return out;
        })();
        const hsSection = allHs.length ? `
            <div class="mn-panel">
                <h3>
                    <span>📦 K-수출 10대 주도 품목 12개월 모멘텀 (관세청 공식 API)</span>
                    <span style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px; color:var(--text-muted);">
                        <span>에메랄드 에어리어: 월간 추이 · 점선: 12M 평균</span>
                        ${_accelBatchPairs.length >= 2 ? `<button type="button" class="mn-chart-btn" id="mn-kexp-accel-mc-btn" data-mn-hs-mc="${esc(_accelBatchPairs.join(','))}" title="수출 가속 상위 품목 대표 수혜주 ${_accelBatchPairs.length}종목 멀티차트로 한눈에 보기">⚡ 가속 대표주 ${_accelBatchPairs.length}종 멀티차트</button>` : ''}
                    </span>
                </h3>
                <div class="mn-toolbar mn-toolbar-split">
                    <div class="mn-toolbar-cats">
                        ${catBtns.map(c => `<button type="button" class="mn-pill-btn ${state.hsCategory === c.id ? 'active' : ''}" data-hs-cat="${c.id}">${c.label}</button>`).join('')}
                    </div>
                    <div class="mn-toolbar-sorts">
                        ${sortBtns.map(sb => `<button type="button" class="mn-pill-btn ${state.hsSort === sb.id ? 'active' : ''}" data-hs-sort="${sb.id}">${sb.label}</button>`).join('')}
                    </div>
                </div>
                <div class="mn-hs-grid">${hsCardsHtml}</div>
            </div>
            <div class="mn-panel">
                <h3><span>📊 10대 주도 품목 수출·무역수지 모멘텀 리더보드</span></h3>
                <div class="mn-table-wrap">
                    <table class="mn-table">
                        <thead><tr><th>품목 (HS)</th><th>기준월</th><th>당월 수출(백만$)</th><th>전월비(MoM)</th><th>전년동월비(YoY)</th><th>무역수지(백만$)</th><th>관련 대표주</th></tr></thead>
                        <tbody>
                            ${(() => {
                                const _uExpSet = getUserPortfolioLockupSet();
                                return filteredHs.map(h => {
                                const yoyW = Math.min(100, (Math.abs(Number(h.yoyPct) || 0) / maxYoyAbs) * 100);
                                const isGlYoy = !!(document.body && document.body.classList.contains('global-colors-theme'));
                                const yoyBarCol = Number(h.yoyPct) >= 0
                                    ? (isGlYoy ? '#10b981' : '#f43f5e')
                                    : (isGlYoy ? '#ef4444' : '#38bdf8');
                                const relArr = Array.isArray(h.related) ? h.related : [];
                                const hasMyMatch = relArr.some(r => r && r.code && _uExpSet.has(String(r.code).trim().toUpperCase()));
                                const myBadge = hasMyMatch ? ' <span class="mn-badge-risk mn-badge-mid" style="font-size:10px;padding:1px 5px;">⭐ 내 종목</span>' : '';
                                const xrPayload = relArr.slice(0, 4).filter(r => r && r.code).map(r => `${String(r.code).trim()}:${String(r.name || r.code).replace(/[,:|]/g, '')}`).join(',');
                                const xrBtn = xrPayload ? `<button type="button" class="mn-pill-btn" data-mn-export-xray="${esc(xrPayload)}" data-mn-export-lbl="${esc(h.name)}" style="font-size:10.5px;padding:2px 6px;margin-left:4px;" title="이 수출 품목 대표주로 포트폴리오 X-Ray 즉시 백테스트">🧬 X-Ray</button>` : '';
                                return `
                                    <tr>
                                        <td><strong>${esc(h.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">(${esc(h.hs)})</span>${myBadge}</td>
                                        <td>${esc(h.latestYm)}</td>
                                        <td><strong>$${fmtNum(h.latestMusd, 1)}M</strong></td>
                                        <td class="${chgClass(h.momPct)}">${h.momPct != null ? fmtChg(h.momPct, 1) : '-'}</td>
                                        <td>
                                            <div class="mn-inline-bar-wrap">
                                                <span class="mn-inline-bar"><span class="mn-inline-bar-fill" style="width:${yoyW.toFixed(0)}%; background:${yoyBarCol};"></span></span>
                                                <strong class="${chgClass(h.yoyPct)}">${h.yoyPct != null ? fmtChg(h.yoyPct, 1) : '-'}</strong>
                                            </div>
                                        </td>
                                        <td class="${chgClass(h.latestBalMusd)}">${h.latestBalMusd != null ? `${h.latestBalMusd > 0 ? '+' : ''}$${fmtNum(h.latestBalMusd, 1)}M` : '-'}</td>
                                        <td><div class="mn-stock-chips">${renderRelatedChips(h.related)}${xrBtn}</div></td>
                                    </tr>
                                `;
                                }).join('');
                            })()}
                        </tbody>
                    </table>
                </div>
            </div>
        ` : `<div class="mn-disclaimer">관세청 10대 품목 데이터를 동기화 중입니다.</div>`;

        const maxAnn = Math.max(1, ...annual.map(x => Math.max(x.exportBillionUsd, x.importBillionUsd)));
        const annBars = annual.map(a => `
            <div style="display:grid; grid-template-columns:82px 1fr 90px; align-items:center; gap:10px; font-size:12.5px;">
                <strong>${esc(a.year)}</strong>
                <div style="display:flex; flex-direction:column; gap:4px;">
                    <div style="height:9px; border-radius:4px; background:linear-gradient(90deg,#0284c7,#38bdf8); width:${(a.exportBillionUsd / maxAnn * 100).toFixed(1)}%;"></div>
                    <div style="height:7px; border-radius:4px; background:rgba(148,163,184,0.45); width:${(a.importBillionUsd / maxAnn * 100).toFixed(1)}%;"></div>
                </div>
                <span style="text-align:right; font-variant-numeric:tabular-nums;">${fmtNum(a.exportBillionUsd, 0)}억$</span>
            </div>
        `).join('');

        const maxCty = Math.max(1, ...countries.map(x => x.exportBillionUsd));
        const ctyBars = countries.map(c => `
            <div style="display:grid; grid-template-columns:68px 1fr 120px; align-items:center; gap:10px; font-size:12.5px;">
                <strong>${esc(c.country)}</strong>
                <div style="height:11px; border-radius:6px; background:rgba(148,163,184,0.14); overflow:hidden;">
                    <div style="height:100%; background:linear-gradient(90deg, #0d9488, #2dd4bf); width:${(c.exportBillionUsd / maxCty * 100).toFixed(1)}%;"></div>
                </div>
                <span style="text-align:right; font-variant-numeric:tabular-nums;">수출 ${fmtNum(c.exportBillionUsd, 1)}억$</span>
            </div>
        `).join('');

        const noticesHtml = (ct.provisionalNotices || []).map(n => `<li style="margin-bottom:4px;">${esc(n)}</li>`).join('');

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
                    <h3><span>📈 연도별 대한민국 수출·수입 추이</span><span style="font-size:11.5px; color:var(--text-muted);">시안: 수출 · 슬레이트: 수입</span></h3>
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
                    ${renderDualLineSvg(freight.map(x => ({ date: x.ym, us: x.us, eu: x.eu })), 'us', '미국 해상운임', '#38bdf8', 'eu', 'EU 해상운임', '#10b981', '원')}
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

    // ---------- Desk 3: Supply Events Radar (SEIBro Lockup + KRX IPO) ----------
    function getUserPortfolioLockupSet() {
        const codes = new Set();
        const names = new Set();
        const addItem = (rawCode, rawName) => {
            const c = String(rawCode || '').trim().toUpperCase();
            if (/^[0-9][0-9A-Z]{5}$/.test(c)) codes.add(c);
            const n = String(rawName || '').trim().toLowerCase();
            if (n.length >= 2 && /[가-힣]/.test(n)) names.add(n);
        };
        try {
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            if (Array.isArray(wl)) {
                wl.forEach(w => { if (w && typeof w === 'object') addItem(w.code || w.symbol, w.name || w.stockName); });
            }
        } catch (e) {}
        try {
            const xray = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
            if (xray && xray.userEdited === true && Array.isArray(xray.holdings)) {
                xray.holdings.forEach(h => { if (h && typeof h === 'object') addItem(h.code || h.symbol, h.name || h.stockName); });
            }
        } catch (e) {}
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            if (tdb && Array.isArray(tdb.focusList)) {
                tdb.focusList.forEach(f => {
                    if (!f || typeof f !== 'object') return;
                    addItem(f.code || f.symbol || f.stockCode, f.name || f.stockName);
                    if (typeof f.text === 'string' && f.text) {
                        const m = f.text.match(/(?:\[관심종목\]\s*)?([가-힣A-Za-z0-9&.\-\s]{2,24}?)\s*\(([0-9][0-9A-Z]{5})\)/i);
                        if (m) addItem(m[2], m[1]);
                    }
                });
            }
            if (tdb && Array.isArray(tdb.plans)) {
                tdb.plans.forEach(pl => {
                    if (!pl || typeof pl !== 'object') return;
                    if (pl.id === 'plan-sample-1' || pl.isSample === true) return;
                    if (!pl.status || pl.status === '진행중' || pl.status === '초안') {
                        addItem(pl.code || pl.symbol || pl.stockCode, pl.stockName || pl.name);
                    }
                });
            }
        } catch (e) {}
        return { codes, names };
    }

    function isUserLockupStock(it, userSet) {
        if (!it || !userSet || (userSet.codes.size === 0 && userSet.names.size === 0)) return false;
        const c = String(it.code || '').trim().toUpperCase();
        if (c && userSet.codes.has(c)) return true;
        const n = String(it.name || '').trim().toLowerCase();
        if (n && userSet.names.has(n)) return true;
        return false;
    }

    function exportEventsIcs(filename, rows, triggerBtn) {
        if (!Array.isArray(rows) || !rows.length) {
            if (triggerBtn) {
                const orig = triggerBtn.getAttribute('data-orig-label') || triggerBtn.textContent;
                triggerBtn.setAttribute('data-orig-label', orig);
                triggerBtn.textContent = '⚠️ 내보낼 일정 없음';
                setTimeout(() => { if (triggerBtn) triggerBtn.textContent = orig; }, 1800);
            }
            return;
        }
        const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
        const fmtYmd = (ds) => String(ds || '').replace(/[^0-9]/g, '').slice(0, 8);
        // [v199 I02] Deterministic FNV-1a 32-bit hash for stable content-based UID (independent of sort/filter index)
        const fnv1aHex = (str) => {
            let h = 2166136261 >>> 0;
            const s = String(str || '');
            for (let i = 0; i < s.length; i++) {
                h ^= s.charCodeAt(i);
                h = Math.imul(h, 16777619) >>> 0;
            }
            return h.toString(16).padStart(8, '0');
        };
        // [v199 I02] RFC 5545 75-octet line folding preserving UTF-8 multibyte character boundaries
        const foldIcsLine = (line) => {
            const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
            if (!encoder || encoder.encode(line).length <= 75) return line;
            const out = [];
            let cur = '';
            let curBytes = 0;
            const limitFirst = 75;
            const limitCont = 74;
            let limit = limitFirst;
            for (const ch of line) {
                const b = encoder.encode(ch).length;
                if (curBytes + b > limit && cur.length > 0) {
                    out.push(cur);
                    cur = ' ' + ch;
                    curBytes = 1 + b;
                    limit = limitCont;
                } else {
                    cur += ch;
                    curBytes += b;
                }
            }
            if (cur) out.push(cur);
            return out.join('\r\n');
        };
        const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DAJAVATA//Market Intelligence//KO', 'CALSCALE:GREGORIAN'];
        const seenUid = new Set();
        let exportedCount = 0;
        // [v199 I01] Export ALL filtered rows (no silent 120-row truncation)
        rows.forEach((ev) => {
            const dStart = fmtYmd(ev.startDate);
            if (dStart.length !== 8) return;
            const dEnd = fmtYmd(ev.endDate || ev.startDate);
            const seed = ev.uidSeed || `${ev.kind || 'ev'}|${ev.code || ''}|${ev.title || ''}|${dStart}|${dEnd}`;
            let uidCore = `dajavata-mn-${dStart}-${fnv1aHex(seed)}`;
            if (seenUid.has(uidCore)) {
                let dupN = 2;
                while (seenUid.has(`${uidCore}-${dupN}`)) dupN++;
                uidCore = `${uidCore}-${dupN}`;
            }
            seenUid.add(uidCore);
            lines.push('BEGIN:VEVENT');
            lines.push(foldIcsLine(`UID:${uidCore}@dajavata.com`));
            lines.push(`DTSTAMP:${nowStamp}`);
            lines.push(`DTSTART;VALUE=DATE:${dStart}`);
            if (dEnd.length === 8 && dEnd >= dStart) {
                const dt = new Date(`${dEnd.slice(0, 4)}-${dEnd.slice(4, 6)}-${dEnd.slice(6, 8)}T00:00:00Z`);
                dt.setUTCDate(dt.getUTCDate() + 1);
                lines.push(`DTEND;VALUE=DATE:${dt.toISOString().slice(0, 10).replace(/-/g, '')}`);
            }
            lines.push(foldIcsLine(`SUMMARY:${escIcs(ev.title)}`));
            if (ev.desc) lines.push(foldIcsLine(`DESCRIPTION:${escIcs(ev.desc)}`));
            lines.push('END:VEVENT');
            exportedCount++;
        });
        lines.push('END:VCALENDAR');
        const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        if (triggerBtn && exportedCount > 0) {
            const orig = triggerBtn.getAttribute('data-orig-label') || triggerBtn.textContent;
            triggerBtn.setAttribute('data-orig-label', orig);
            triggerBtn.textContent = `✅ ${exportedCount}건 .ics 저장`;
            setTimeout(() => { if (triggerBtn) triggerBtn.textContent = orig; }, 2200);
        }
    }

    function getFilteredSortedLockups(userSetArg) {
        const lock = (state.data && state.data.lockup_schedule) || {};
        const userSet = userSetArg || getUserPortfolioLockupSet();
        const q = (state.lockupQuery || '').trim().toLowerCase();
        const tier = state.lockupRiskTier || (state.lockupRiskOnly ? '5' : 'all');
        const mktF = state.lockupMarket || 'all';
        const sortBy = state.lockupSort || 'date';
        const ddayF = state.lockupDdayFilter || 'all';
        return (lock.items || []).filter(it => {
            const ratio = Number(it.ratioPct) || 0;
            if (state.lockupMineOnly && !isUserLockupStock(it, userSet)) return false;
            if (tier === '5' && ratio < 5.0) return false;
            if (tier === '10' && ratio < 10.0) return false;
            if (ddayF === 'd7' || ddayF === 'd30') {
                const dd = diffDaysFromToday(it.date);
                const maxD = ddayF === 'd7' ? 7 : 30;
                if (dd == null || dd < 0 || dd > maxD) return false;
            }
            if (mktF === '코스피' && !String(it.market || '').includes('유가') && !String(it.market || '').includes('코스피')) return false;
            if (mktF === '코스닥' && !String(it.market || '').includes('코스닥')) return false;
            if (mktF === '기타' && (String(it.market || '').includes('유가') || String(it.market || '').includes('코스피') || String(it.market || '').includes('코스닥'))) return false;
            if (q && !(String(it.name).toLowerCase().includes(q) || String(it.code).toLowerCase().includes(q) || String(it.reason).toLowerCase().includes(q) || String(it.date).includes(q))) return false;
            return true;
        }).slice().sort((a, b) => {
            if (sortBy === 'ratio') return (Number(b.ratioPct) || 0) - (Number(a.ratioPct) || 0);
            if (sortBy === 'qty') return (Number(b.releaseQty) || 0) - (Number(a.releaseQty) || 0);
            const da = diffDaysFromToday(a.date);
            const db = diffDaysFromToday(b.date);
            const upA = da != null && da >= 0 ? 0 : 1;
            const upB = db != null && db >= 0 ? 0 : 1;
            if (upA !== upB) return upA - upB;
            if (upA === 0) return String(a.date).localeCompare(String(b.date)) || ((Number(b.ratioPct) || 0) - (Number(a.ratioPct) || 0));
            return String(b.date).localeCompare(String(a.date)) || ((Number(b.ratioPct) || 0) - (Number(a.ratioPct) || 0));
        });
    }

    function renderLockupRowsHtml(userSetArg, limitCount = 0) {
        const userSet = userSetArg || getUserPortfolioLockupSet();
        let filtered = getFilteredSortedLockups(userSet);
        if (limitCount > 0) filtered = filtered.slice(0, limitCount);
        if (!filtered.length) {
            return '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-muted);">조건에 맞는 의무보유 해제 일정이 없습니다.</td></tr>';
        }
        return filtered.map(it => {
            const ratio = Number(it.ratioPct || 0);
            const cls = ratio >= 10 ? 'mn-badge-high' : (ratio >= 5 ? 'mn-badge-mid' : 'mn-badge-low');
            const barCol = ratio >= 10 ? '#ef4444' : (ratio >= 5 ? '#f59e0b' : '#10b981');
            const barW = Math.min(100, ratio * 3.2);
            const dday = diffDaysFromToday(it.date);
            let dChip = '';
            if (dday === 0) dChip = '<span class="mn-dday-chip mn-dday-urgent">오늘</span>';
            else if (dday != null && dday > 0 && dday <= 7) dChip = `<span class="mn-dday-chip mn-dday-urgent">D-${dday}</span>`;
            else if (dday != null && dday > 7 && dday <= 21) dChip = `<span class="mn-dday-chip mn-dday-soon">D-${dday}</span>`;
            else if (dday != null && dday > 21) dChip = `<span class="mn-dday-chip mn-dday-normal">D-${dday}</span>`;
            else if (dday != null && dday < 0) dChip = '<span class="mn-dday-chip mn-dday-normal">경과</span>';
            const isMine = isUserLockupStock(it, userSet);

            return `
                <tr class="${isMine ? 'mn-lockup-mine' : ''}">
                    <td><strong>${esc(it.date)}</strong>${dChip}</td>
                    <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">(${esc(it.code)})</span>${isMine ? '<span class="mn-my-stock-badge">⭐ 내 종목</span>' : ''}</td>
                    <td>${esc(it.market)}</td>
                    <td>${esc(it.period)}</td>
                    <td style="font-variant-numeric:tabular-nums;">${fmtNum(it.releaseQty)}주</td>
                    <td>
                        <div class="mn-inline-bar-wrap">
                            <span class="mn-inline-bar"><span class="mn-inline-bar-fill" style="width:${barW.toFixed(0)}%; background:${barCol};"></span></span>
                            <span class="mn-badge-risk ${cls}">${ratio.toFixed(2)}%</span>
                        </div>
                    </td>
                    <td>${esc(it.reason)}</td>
                    <td style="white-space:nowrap;">${(it.code && String(it.market || '').trim() !== '기타비상장') ? `<button type="button" class="mn-chart-btn" data-mn-scan="${esc(it.code)}" data-mn-name="${esc(it.name)}">AI 차트</button> ` : (String(it.market || '').trim() === '기타비상장' ? '<span style="font-size:11px;color:var(--text-muted);margin-right:4px;">비상장</span>' : '')}<button type="button" class="mn-chart-btn" data-mn-pin-check="[보호예수 ${esc(it.date)}] ${esc(it.name)}(${esc(it.code || '')}) ${ratio.toFixed(1)}% 해제" title="트레이더 룸 오늘의 매매 체크리스트에 고정">📌</button></td>
                </tr>
            `;
        }).join('');
    }

    function isIpoWithdrawn(it) {
        return String((it && it.status) || '').includes('철회');
    }

    function fmtIpoDateWithYear(raw) {
        const s = String(raw || '').trim();
        if (!s || s.length < 10) return s || '-';
        return s.slice(0, 10).replace(/-/g, '.');
    }

    function fmtIpoPeriodHtml(it) {
        const s = String((it && it.poStartDate) || '').trim();
        const e = String((it && it.poEndDate) || '').trim();
        if (!s) return '<span style="color:var(--text-muted);">-</span>';
        const sDot = s.slice(0, 10).replace(/-/g, '.');
        let rangeTxt = sDot;
        if (e && e.length >= 10) {
            const eDot = e.slice(0, 10).replace(/-/g, '.');
            rangeTxt = s.slice(0, 4) === e.slice(0, 4) ? `${sDot} ~ ${eDot.slice(5)}` : `${sDot} ~ ${eDot}`;
        }
        const withdrawn = isIpoWithdrawn(it);
        const ds = diffDaysFromToday(s);
        const de = diffDaysFromToday(e || s);
        let chip = '';
        if (withdrawn) {
            chip = '<span class="mn-dday-chip mn-dday-withdrawn">철회</span>';
        } else if (ds != null && de != null && ds <= 0 && de >= 0) {
            chip = '<span class="mn-dday-chip mn-dday-urgent">청약중</span>';
        } else if (ds != null && ds > 0 && ds <= 7) {
            chip = `<span class="mn-dday-chip mn-dday-urgent">D-${ds}</span>`;
        } else if (ds != null && ds > 7 && ds <= 30) {
            chip = `<span class="mn-dday-chip mn-dday-soon">D-${ds}</span>`;
        } else if (ds != null && ds > 30) {
            chip = `<span class="mn-dday-chip mn-dday-normal">D-${ds}</span>`;
        } else if (de != null && de < 0) {
            chip = '<span class="mn-dday-chip mn-dday-normal">종료</span>';
        }
        return `<strong style="font-variant-numeric:tabular-nums;">${esc(rangeTxt)}</strong>${chip}`;
    }

    function sortIpoItems(list) {
        const statusRank = (st) => {
            const s = String(st || '');
            if (s.includes('청약중')) return 0;
            if (s.includes('청약예정') || s.includes('수요예측')) return 1;
            if (s.includes('증권신고서')) return 2;
            if (s.includes('상장예정') || s.includes('청약완료')) return 3;
            if (s.includes('승인')) return 4;
            return 5;
        };
        return (list || []).slice().sort((a, b) => {
            const wa = isIpoWithdrawn(a) ? 1 : 0;
            const wb = isIpoWithdrawn(b) ? 1 : 0;
            if (wa !== wb) return wa - wb;
            if (wa === 1 && wb === 1) {
                const da = String(a.poStartDate || a.listingDate || '');
                const db = String(b.poStartDate || b.listingDate || '');
                if (da && db) return db.localeCompare(da);
                if (da) return -1;
                if (db) return 1;
                return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
            }
            const sa = String(a.poStartDate || '');
            const sb = String(b.poStartDate || '');
            const ea = String(a.poEndDate || sa);
            const eb = String(b.poEndDate || sb);
            const dEndA = ea ? diffDaysFromToday(ea) : null;
            const dEndB = eb ? diffDaysFromToday(eb) : null;
            // Group 0: upcoming/ongoing scheduled IPOs (chronological ascending)
            // Group 1: recently completed scheduled IPOs (reverse chronological)
            // Group 2: no date yet (approved first, then pending review, alphabetical)
            const grpA = sa ? (dEndA != null && dEndA >= 0 ? 0 : 1) : 2;
            const grpB = sb ? (dEndB != null && dEndB >= 0 ? 0 : 1) : 2;
            if (grpA !== grpB) return grpA - grpB;
            if (grpA === 0) return sa.localeCompare(sb) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
            if (grpA === 1) return sb.localeCompare(sa) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
            const ra = statusRank(a.status);
            const rb = statusRank(b.status);
            if (ra !== rb) return ra - rb;
            return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
        });
    }

    function getFilteredIpoGroups() {
        const ipo = (state.data && state.data.ipo_subscription) || {};
        const q = (state.ipoQuery || '').trim().toLowerCase();
        const base = (ipo.items || []).filter(it => {
            if (state.ipoHideSpac && it.isSpac) return false;
            if (q && !(String(it.name).toLowerCase().includes(q) || String(it.sector).toLowerCase().includes(q) || String(it.underwriter).toLowerCase().includes(q) || String(it.poStartDate || '').includes(q))) return false;
            return true;
        });
        const withdrawnAll = sortIpoItems(base.filter(isIpoWithdrawn));
        const activeAll = sortIpoItems(base.filter(it => !isIpoWithdrawn(it)));
        let mainList = activeAll;
        if (state.ipoStatus === '철회') {
            mainList = withdrawnAll;
        } else if (state.ipoStatus !== 'all') {
            mainList = activeAll.filter(it => String(it.status).includes(state.ipoStatus));
        }
        return { mainList, activeAll, withdrawnAll };
    }

    function renderIpoTableRows(list) {
        if (!list || !list.length) {
            return '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-muted);">조건에 맞는 공모주 일정이 없습니다.</td></tr>';
        }
        const maxEok = Math.max(100, ...list.map(x => Number(x.offeringEok) || 0));
        return list.map(it => {
            const stStr = String(it.status || '');
            const withdrawn = isIpoWithdrawn(it);
            const stCls = withdrawn
                ? 'mn-badge-withdrawn'
                : (stStr.includes('청약중') ? 'mn-badge-high'
                    : (stStr.includes('청약') || stStr.includes('증권신고서') ? 'mn-badge-mid'
                        : (stStr.includes('수요예측') || stStr.includes('승인') ? 'mn-badge-low' : 'mn-badge-blue')));
            const priceDisp = it.fixPrice > 0 ? `<strong>${fmtNum(it.fixPrice)}원</strong>` : `<span style="color:var(--text-muted);">${esc(it.hopeRange)}</span>`;
            const compNum = (it.competition != null && it.competition !== '') ? Number(it.competition) : NaN;
            const compDisp = Number.isFinite(compNum) && compNum >= 0 ? `${fmtNum(compNum, 1)}:1` : '-';
            const eokW = Math.min(100, ((Number(it.offeringEok) || 0) / maxEok) * 100);
            return `
                <tr class="${withdrawn ? 'mn-ipo-withdrawn-row' : ''}">
                    <td><span class="mn-badge-risk ${stCls}">${esc(it.status)}</span></td>
                    <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">${esc(it.market)}</span></td>
                    <td>${fmtIpoPeriodHtml(it)}</td>
                    <td style="font-variant-numeric:tabular-nums;">${esc(fmtIpoDateWithYear(it.listingDate))}</td>
                    <td>${priceDisp}</td>
                    <td>
                        ${it.offeringEok > 0 ? `
                            <div class="mn-inline-bar-wrap">
                                <span class="mn-inline-bar"><span class="mn-inline-bar-fill" style="width:${eokW.toFixed(0)}%; background:${withdrawn ? '#64748b' : '#38bdf8'};"></span></span>
                                <strong>${fmtNum(it.offeringEok, 1)}억</strong>
                            </div>
                        ` : '-'}
                    </td>
                    <td>${esc(compDisp)}</td>
                    <td style="white-space:normal; min-width:150px; font-size:12px; color:var(--text-muted);">${esc(it.underwriter)} · ${esc(it.sector)}</td>
                </tr>
            `;
        }).join('');
    }

    function renderIpoRowsHtml() {
        return renderIpoTableRows(getFilteredIpoGroups().mainList);
    }

    function renderEventsDesk() {
        const lock = (state.data && state.data.lockup_schedule) || {};
        const ipo = (state.data && state.data.ipo_subscription) || {};
        const lockItems = lock.items || [];
        const upcomingEst = Array.isArray(lock.upcomingEstimated) ? lock.upcomingEstimated : [];
        const ipoItems = ipo.items || [];

        const d7Confirmed = lockItems.filter(it => { const d = diffDaysFromToday(it.date); return d != null && d >= 0 && d <= 7; }).length;
        const d7Est = upcomingEst.filter(it => { const d = diffDaysFromToday(it.date); return d != null && d >= 0 && d <= 7; }).length;
        const d7Cnt = d7Confirmed + d7Est;
        const r10Cnt = lockItems.filter(it => Number(it.ratioPct) >= 10.0).length;
        const r5Cnt = lockItems.filter(it => Number(it.ratioPct) >= 5.0).length;
        const rMidCnt = r5Cnt - r10Cnt;
        const rLowCnt = Math.max(0, lockItems.length - r5Cnt);
        const activeIpoCnt = ipoItems.filter(it => !it.isSpac && !isIpoWithdrawn(it) && (String(it.status).includes('청약') || String(it.status).includes('수요예측'))).length;
        const scheduledIpoCnt = ipoItems.filter(it => !it.isSpac && !isIpoWithdrawn(it) && it.poStartDate && (diffDaysFromToday(it.poEndDate || it.poStartDate) ?? -1) >= 0).length;

        const ipoGroups = getFilteredIpoGroups();
        const userLockupSet = getUserPortfolioLockupSet();
        const myUpcomingLockups = [...lockItems, ...upcomingEst].filter(it => {
            const d = diffDaysFromToday(it.date);
            return d != null && d >= 0 && d <= 30 && isUserLockupStock(it, userLockupSet);
        }).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));

        const myLockupAlertHtml = myUpcomingLockups.length > 0 ? `
            <div class="mn-lockup-alert-strip" role="alert">
                <div class="mn-lockup-alert-head">
                    <strong>💼 내 보유·관심 종목 의무보유 해제 임박 (${myUpcomingLockups.length}건)</strong>
                    <span class="mn-lockup-alert-sub">향후 30일 이내 해제 예정 · Zero-PII 로컬 매칭</span>
                </div>
                <div class="mn-lockup-alert-chips">
                    ${myUpcomingLockups.slice(0, 8).map(it => {
                        const d = diffDaysFromToday(it.date);
                        const dTxt = d === 0 ? '오늘' : `D-${d}`;
                        const ratioTxt = it.isEstimated ? (it.milestone || '주기 추정') : `${Number(it.ratioPct || 0).toFixed(1)}%`;
                        return it.code
                            ? `<button type="button" class="mn-lockup-alert-chip" data-mn-scan="${esc(it.code)}" data-mn-name="${esc(it.name)}" title="${esc(it.date)} 해제 예정 · AI 차트 스캐너 열기">⭐ ${esc(it.name)} <span class="mn-lockup-alert-meta">${esc(dTxt)} · ${esc(ratioTxt)}</span></button>`
                            : `<span class="mn-lockup-alert-chip">⭐ ${esc(it.name)} <span class="mn-lockup-alert-meta">${esc(dTxt)} · ${esc(ratioTxt)}</span></span>`;
                    }).join('')}
                </div>
            </div>
        ` : '';

        const totalLock = Math.max(1, lockItems.length);
        const p10 = Math.round((r10Cnt / totalLock) * 100);
        const pMid = Math.round((rMidCnt / totalLock) * 100);
        const pLow = Math.max(0, 100 - p10 - pMid);

        // [v152 P1-08] Overview tab computes IPO top-10 & withdrawn count independently of state.ipoQuery
        const overviewBaseIpos = ipoItems.filter(it => !(state.ipoHideSpac && it.isSpac));
        const overviewActiveIpos = sortIpoItems(overviewBaseIpos.filter(it => !isIpoWithdrawn(it)));
        const overviewWithdrawnCnt = overviewBaseIpos.filter(isIpoWithdrawn).length;

        const renderUpcomingEstRowsHtml = (limitN = 0, ignoreFilters = false) => {
            const uSet = getUserPortfolioLockupSet();
            const matchLockupMarket = (it) => {
                if (state.lockupMarket === 'all') return true;
                const m = String(it.market || '').toUpperCase();
                if (state.lockupMarket === '코스피' || state.lockupMarket === 'kospi') return m.includes('코스피') || m.includes('KOSPI') || m.includes('유가');
                if (state.lockupMarket === '코스닥' || state.lockupMarket === 'kosdaq') return m.includes('코스닥') || m.includes('KOSDAQ');
                return !m.includes('코스피') && !m.includes('KOSPI') && !m.includes('유가') && !m.includes('코스닥') && !m.includes('KOSDAQ');
            };
            const ddayF = state.lockupDdayFilter || 'all';
            const list = upcomingEst.filter(it => {
                if (ignoreFilters) return true;
                if (!matchLockupMarket(it)) return false;
                if (state.lockupMineOnly && !isUserLockupStock(it, uSet)) return false;
                if (ddayF === 'd7' || ddayF === 'd30') {
                    const dd = diffDaysFromToday(it.date);
                    const maxD = ddayF === 'd7' ? 7 : 30;
                    if (dd == null || dd < 0 || dd > maxD) return false;
                }
                const q = (state.lockupQuery || '').trim().toLowerCase();
                if (q && !(String(it.name || '').toLowerCase().includes(q) || String(it.code || '').toLowerCase().includes(q) || String(it.date || '').includes(q) || String(it.milestone || '').toLowerCase().includes(q))) return false;
                return true;
            });
            const shown = limitN > 0 ? list.slice(0, limitN) : list;
            return {
                count: shown.length,
                html: shown.map(it => {
                    const dd = diffDaysFromToday(it.date);
                    const dChip = dd === 0 ? '<span class="mn-dday-chip mn-dday-urgent">오늘</span>'
                        : (dd != null && dd > 0 && dd <= 7 ? `<span class="mn-dday-chip mn-dday-urgent">D-${dd}</span>`
                            : (dd != null && dd > 7 && dd <= 21 ? `<span class="mn-dday-chip mn-dday-soon">D-${dd}</span>`
                                : (dd != null && dd > 21 ? `<span class="mn-dday-chip mn-dday-normal">D-${dd}</span>` : '')));
                    const isMine = isUserLockupStock(it, uSet);
                    return `
                        <tr class="${isMine ? 'mn-lockup-mine' : ''}">
                            <td><strong>${esc(it.date)}</strong>${dChip}</td>
                            <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">(${esc(it.code)})</span>${isMine ? '<span class="mn-my-stock-badge">⭐ 내 종목</span>' : ''}</td>
                            <td>${esc(it.market || 'KRX')}</td>
                            <td style="font-variant-numeric:tabular-nums;">${esc(it.listedDate || '-')}</td>
                            <td><span class="mn-badge-risk mn-badge-blue">${esc(it.milestone || '-')}</span></td>
                            <td style="font-size:11.5px; color:var(--text-muted);">${esc(it.note || '표준 보호예수 도래 주기 (추정)')}</td>
                            <td style="white-space:nowrap;">${it.code ? `<button type="button" class="mn-chart-btn" data-mn-scan="${esc(it.code)}" data-mn-name="${esc(it.name)}">AI 차트</button> ` : ''}<button type="button" class="mn-chart-btn" data-mn-pin-check="[보호예수 예상 ${esc(it.date)}] ${esc(it.name)}(${esc(it.code || '')}) ${esc(it.milestone || '')}" title="트레이더 룸 오늘의 매매 체크리스트에 고정">📌</button></td>
                        </tr>
                    `;
                }).join('') || '<tr><td colspan="7" style="text-align:center; padding:18px; color:var(--text-muted);">조건에 맞는 향후 60일 예상 해제 종목이 없습니다.</td></tr>'
            };
        };
        const renderUpcomingEstCard = (limitN = 0) => {
            if (!upcomingEst.length) return '';
            // [v153 P1-12 / U-12] Overview (limitN > 0) ignores lockup-focus search filters; Focus tab exposes live tbody id
            const ignoreFilters = limitN > 0;
            const res = renderUpcomingEstRowsHtml(limitN, ignoreFilters);
            return `
                <div class="mn-panel mn-panel-upcoming-est">
                    <h3>
                        <span>📅 향후 60일 의무보유 해제 예상 레이더 <span class="mn-badge-risk mn-badge-mid">신규상장 주기 추정 · <strong id="${ignoreFilters ? '' : 'mn-lockup-est-cnt'}">${res.count}</strong>건</span></span>
                        <span style="font-size:11.5px; color:var(--text-muted);">최근 신규상장주 1·3·6·12개월 표준 만기 도래일 기준 · 정확한 해제 물량은 DART 공시 확인</span>
                    </h3>
                    <div class="mn-table-wrap">
                        <table class="mn-table">
                            <thead><tr><th>예상 도래일 · D-Day</th><th>종목명 (코드)</th><th>시장</th><th>상장일</th><th>도래 주기</th><th>참고</th><th>차트</th></tr></thead>
                            <tbody id="${ignoreFilters ? '' : 'mn-lockup-est-tbody'}">
                                ${res.html}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        };
        state._renderUpcomingEstRowsHtml = renderUpcomingEstRowsHtml;

        let bodyHtml = '';
        if (state.eventsSub === 'all') {
            // [v216 MN1] 통합 레이더 TOP 10에서 기타비상장 제외(깨진 404 차트 링크 방지)
            const topLockups = lockItems
                .filter(it => it && String(it.market || '').trim() !== '기타비상장')
                .slice()
                .sort((a, b) => (Number(b.ratioPct) || 0) - (Number(a.ratioPct) || 0))
                .slice(0, 10);
            const topIpos = overviewActiveIpos.slice(0, 10);
            bodyHtml = `
                ${myLockupAlertHtml}
                <div class="mn-events-overview-banner">
                    <span>📡 <strong>통합 레이더 요약 뷰</strong> — 의무보유 고위험 TOP 10과 공모주 일정순 TOP 10을 한눈에 비교합니다. 전체 종목 검색·필터는 상단 집중 탭을 눌러주세요.</span>
                </div>
                <div class="mn-grid-2">
                    <div class="mn-panel">
                        <h3>
                            <span>🔒 의무보유 확정 해제 고위험 TOP 10</span>
                            <button type="button" class="mn-pill-btn active" data-events-sub="lockup">전체 ${fmtNum(lock.count)}건 + 예상 ${upcomingEst.length}건 보기 →</button>
                        </h3>
                        <div class="mn-table-wrap">
                            <table class="mn-table">
                                <thead><tr><th>해제일</th><th>종목명</th><th>총발행 비중</th><th>차트</th></tr></thead>
                                <tbody>
                                    ${topLockups.map(it => {
                                        const ratio = Number(it.ratioPct || 0);
                                        const cls = ratio >= 10 ? 'mn-badge-high' : (ratio >= 5 ? 'mn-badge-mid' : 'mn-badge-low');
                                        const dday = diffDaysFromToday(it.date);
                                        const dChip = dday === 0 ? '<span class="mn-dday-chip mn-dday-urgent">오늘</span>'
                                            : (dday != null && dday > 0 ? `<span class="mn-dday-chip ${dday <= 7 ? 'mn-dday-urgent' : 'mn-dday-soon'}">D-${dday}</span>`
                                                : '<span class="mn-dday-chip mn-dday-normal">경과</span>');
                                        return `
                                            <tr>
                                                <td style="white-space:nowrap;"><strong>${esc(it.date)}</strong>${dChip}</td>
                                                <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">${esc(it.market)}</span></td>
                                                <td><span class="mn-badge-risk ${cls}">${ratio.toFixed(2)}%</span></td>
                                                <td>${(it.code && String(it.market || '').trim() !== '기타비상장') ? `<button type="button" class="mn-chart-btn" data-mn-scan="${esc(it.code)}" data-mn-name="${esc(it.name)}">차트</button>` : '<span style="font-size:11px;color:var(--text-muted);">비상장</span>'}</td>
                                            </tr>
                                        `;
                                    }).join('') || '<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-muted);">데이터 없음</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="mn-panel">
                        <h3>
                            <span>🎟️ 공모주 청약 일정순 TOP 10 (철회 제외)</span>
                            <button type="button" class="mn-pill-btn active" data-events-sub="ipo">전체 ${fmtNum(ipo.count)}건 집중 보기 →</button>
                        </h3>
                        <div class="mn-table-wrap">
                            <table class="mn-table">
                                <thead><tr><th>상태</th><th>종목명</th><th>청약 일정 (연도포함)</th><th>공모가</th></tr></thead>
                                <tbody>
                                    ${topIpos.map(it => {
                                        const stStr = String(it.status || '');
                                        const stCls = stStr.includes('청약중') ? 'mn-badge-high'
                                            : (stStr.includes('청약') || stStr.includes('증권신고서') ? 'mn-badge-mid'
                                                : (stStr.includes('수요예측') || stStr.includes('승인') ? 'mn-badge-low' : 'mn-badge-blue'));
                                        const pTxt = it.fixPrice > 0 ? `${fmtNum(it.fixPrice)}원` : esc(it.hopeRange);
                                        return `
                                            <tr>
                                                <td><span class="mn-badge-risk ${stCls}">${esc(it.status)}</span></td>
                                                <td><strong>${esc(it.name)}</strong> <span style="font-size:11px; color:var(--text-muted);">${esc(it.market)}</span></td>
                                                <td style="white-space:nowrap;">${fmtIpoPeriodHtml(it)}</td>
                                                <td style="font-size:12px;">${pTxt}</td>
                                            </tr>
                                        `;
                                    }).join('') || '<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-muted);">진행중인 공모주 일정이 없습니다.</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                        ${overviewWithdrawnCnt > 0 ? `
                            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; color:var(--text-muted); padding-top:4px; border-top:1px dashed var(--border);">
                                <span>🚫 공모철회 · 심사철회 ${overviewWithdrawnCnt}건은 활성 일정과 분리 보관 중</span>
                                <button type="button" class="mn-pill-btn" data-events-sub="ipo" data-jump-ipo-st="철회">철회 내역 보기</button>
                            </div>
                        ` : ''}
                    </div>
                </div>
                ${renderUpcomingEstCard(8)}
            `;
        } else if (state.eventsSub === 'lockup') {
            const curTier = state.lockupRiskTier || (state.lockupRiskOnly ? '5' : 'all');
            const filteredLock = getFilteredSortedLockups(userLockupSet);
            bodyHtml = `
                ${renderUpcomingEstCard(0)}
                <div class="mn-panel mn-panel-focus-lockup">
                    <h3>
                        <span>🔒 한국예탁결제원(SEIBro) 의무보유등록 확정 해제 내역 (전영업일 기준)</span>
                        <span style="font-size:11.5px; color:var(--text-muted);">확정 구간 ${esc(lock.range || '')} · 현재 표시 <strong id="mn-lockup-shown-cnt">${filteredLock.length}</strong> / ${fmtNum(lock.count)}건</span>
                    </h3>
                    ${myLockupAlertHtml}
                    <div class="mn-lockup-risk-summary">
                        <div class="mn-lockup-risk-legend">
                            <span><i style="background:#ef4444;"></i>10%↑ 초고위험 <strong>${r10Cnt}건</strong> (${p10}%)</span>
                            <span><i style="background:#f59e0b;"></i>5~10% 주의 <strong>${rMidCnt}건</strong> (${pMid}%)</span>
                            <span><i style="background:#10b981;"></i>5% 미만 일반 <strong>${rLowCnt}건</strong> (${pLow}%)</span>
                        </div>
                        <div class="mn-lockup-risk-bar">
                            <span style="width:${p10}%; background:#ef4444;"></span>
                            <span style="width:${pMid}%; background:#f59e0b;"></span>
                            <span style="width:${pLow}%; background:#10b981;"></span>
                        </div>
                    </div>
                    <div class="mn-toolbar">
                        <input type="text" id="mn-lockup-search" class="mn-search-input" value="${esc(state.lockupQuery)}" placeholder="종목명 · 종목코드 · 날짜(YYYY-MM-DD) · 사유 검색..." autocomplete="off">
                        <button type="button" class="mn-pill-btn ${state.lockupMineOnly ? 'active' : ''}" id="mn-lockup-mine-toggle" title="내 워치리스트·포트폴리오·시나리오 종목만 필터">⭐ 내 종목만</button>
                        <button type="button" class="mn-pill-btn ${curTier === 'all' ? 'active' : ''}" data-lockup-tier="all">전체 (${fmtNum(lock.count)})</button>
                        <button type="button" class="mn-pill-btn ${curTier === '5' ? 'active' : ''}" data-lockup-tier="5">⚠️ 5%↑ 고위험 (${r5Cnt})</button>
                        <button type="button" class="mn-pill-btn ${curTier === '10' ? 'active' : ''}" data-lockup-tier="10">🚨 10%↑ 초고위험 (${r10Cnt})</button>
                        <button type="button" class="mn-pill-btn ${(state.lockupDdayFilter || 'all') === 'd7' ? 'active' : ''}" data-lockup-dday="d7" title="오늘~7일 이내 해제 임박 물량만 필터">🔥 D-7 임박</button>
                        <button type="button" class="mn-pill-btn ${(state.lockupDdayFilter || 'all') === 'd30' ? 'active' : ''}" data-lockup-dday="d30" title="오늘~30일 이내 해제 예정 물량만 필터">📅 D-30 이내</button>
                        <span style="width:1px; height:18px; background:var(--border); margin:0 2px;"></span>
                        ${[{ id: 'date', lbl: '📅 해제일순' }, { id: 'ratio', lbl: '🔥 비중 높은순' }, { id: 'qty', lbl: '📦 주식수순' }].map(s => `
                            <button type="button" class="mn-pill-btn ${state.lockupSort === s.id ? 'active' : ''}" data-lockup-sort="${s.id}">${s.lbl}</button>
                        `).join('')}
                        <span style="width:1px; height:18px; background:var(--border); margin:0 2px;"></span>
                        ${['all', '코스피', '코스닥', '기타'].map(mk => `
                            <button type="button" class="mn-pill-btn ${state.lockupMarket === mk ? 'active' : ''}" data-lockup-mkt="${mk}">${mk === 'all' ? '전체시장' : mk}</button>
                        `).join('')}
                        <button type="button" class="mn-pill-btn" id="mn-lockup-ics-btn" title="의무보유 해제 일정을 구글·아이폰 캘린더(.ics)로 내보내기">📅 .ics 내보내기</button>
                    </div>
                    <div class="mn-table-wrap">
                        <table class="mn-table">
                            <thead>
                                <tr><th>해제일 · D-Day</th><th>종목명 (코드)</th><th>시장</th><th>예탁기간</th><th>해제 주식수</th><th>총발행 대비 비중</th><th>의무보유 사유</th><th>차트</th></tr>
                            </thead>
                            <tbody id="mn-lockup-tbody">${renderLockupRowsHtml(userLockupSet)}</tbody>
                        </table>
                    </div>
                </div>
            `;
        } else {
            const showWithdrawnCollapse = state.ipoStatus !== '철회' && ipoGroups.withdrawnAll.length > 0;
            bodyHtml = `
                <div class="mn-panel mn-panel-focus-ipo">
                    <h3>
                        <span>🎟️ KRX · 네이버 금융 공모주 청약 집중 레이더</span>
                        <span style="font-size:11.5px; color:var(--text-muted);">연도 표기 · 청약 임박순 자동 정렬 · 철회 종목 별도 분리</span>
                    </h3>
                    <div class="mn-toolbar">
                        <input type="text" id="mn-ipo-search" class="mn-search-input" value="${esc(state.ipoQuery)}" placeholder="종목명 · 업종 · 주관사 · 연도(2027) 검색..." autocomplete="off">
                        ${[
                            { id: 'all', lbl: `진행·예정 (<span id="mn-ipo-active-cnt">${ipoGroups.activeAll.length}</span>)` },
                            { id: '청약', lbl: '청약' },
                            { id: '수요예측', lbl: '수요예측' },
                            { id: '심사', lbl: '심사' },
                            { id: '철회', lbl: `🚫 철회 (<span id="mn-ipo-withdrawn-cnt">${ipoGroups.withdrawnAll.length}</span>)` }
                        ].map(st => `
                            <button type="button" class="mn-pill-btn ${state.ipoStatus === st.id ? 'active' : ''}" data-ipo-st="${st.id}">${st.lbl}</button>
                        `).join('')}
                        <button type="button" class="mn-pill-btn ${state.ipoHideSpac ? 'active' : ''}" id="mn-ipo-spac-toggle">${state.ipoHideSpac ? '✓ 스팩 제외중' : '스팩 포함'}</button>
                        <button type="button" class="mn-pill-btn" id="mn-ipo-ics-btn" title="확정된 공모주 청약 일정을 구글·아이폰 캘린더(.ics)로 내보내기">📅 .ics 내보내기</button>
                    </div>
                    <div class="mn-table-wrap">
                        <table class="mn-table">
                            <thead>
                                <tr><th>진행상태</th><th>종목명</th><th>청약 일정 (연도포함)</th><th>상장 예정일</th><th>확정/희망 공모가</th><th>공모 금액</th><th>경쟁률</th><th>주관사 · 업종</th></tr>
                            </thead>
                            <tbody id="mn-ipo-tbody">${renderIpoTableRows(ipoGroups.mainList)}</tbody>
                        </table>
                    </div>
                    ${showWithdrawnCollapse ? `
                        <div class="mn-ipo-withdrawn-box">
                            <button type="button" class="mn-ipo-withdrawn-toggle" id="mn-ipo-withdrawn-toggle" aria-expanded="${state.ipoWithdrawnOpen ? 'true' : 'false'}">
                                <span>🚫 공모철회 · 예비심사 철회 종목 (<span id="mn-ipo-withdrawn-toggle-cnt">${ipoGroups.withdrawnAll.length}</span>건) — 진행중 공모주와 분리 표시</span>
                                <span>${state.ipoWithdrawnOpen ? '▲ 접기' : '▼ 펼쳐보기'}</span>
                            </button>
                            ${state.ipoWithdrawnOpen ? `
                                <div class="mn-table-wrap" style="margin-top:8px;">
                                    <table class="mn-table">
                                        <thead>
                                            <tr><th>철회상태</th><th>종목명</th><th>기존 청약 일정</th><th>상장 예정일</th><th>희망 공모가</th><th>공모 금액</th><th>경쟁률</th><th>주관사 · 업종</th></tr>
                                        </thead>
                                        <tbody id="mn-ipo-withdrawn-tbody">${renderIpoTableRows(ipoGroups.withdrawnAll)}</tbody>
                                    </table>
                                </div>
                            ` : ''}
                        </div>
                    ` : ''}
                </div>
            `;
        }

        return `
            <div class="mn-kpi-grid">
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">D-7 의무보유 해제 임박</span>
                    <span class="mn-kpi-val ${d7Cnt > 0 ? 'mn-chg-up' : ''}">${d7Cnt}건</span>
                    <span class="mn-kpi-sub">${d7Est > 0 ? `신규상장 주기 추정 ${d7Est}건 · 확정 ${d7Confirmed}건` : '7일 이내 예정(추정 포함)'}</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">10% 이상 초고위험 해제</span>
                    <span class="mn-kpi-val mn-chg-up">${r10Cnt}건</span>
                    <span class="mn-kpi-sub">총발행주식 10%↑ 대량 해제</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">5% 이상 주의 종목</span>
                    <span class="mn-kpi-val">${r5Cnt}건</span>
                    <span class="mn-kpi-sub">전체 ${fmtNum(lock.count)}건 (${esc(lock.range || '')})</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">예정 · 진행 공모주 (IPO)</span>
                    <span class="mn-kpi-val" style="color:#38bdf8;">${scheduledIpoCnt > 0 ? `${scheduledIpoCnt}건` : `${activeIpoCnt}건`}</span>
                    <span class="mn-kpi-sub">일정 확정 ${scheduledIpoCnt}건 · 진행중 ${activeIpoCnt}건 (철회·스팩 제외)</span>
                </div>
            </div>

            <div class="mn-seg-bar">
                <button type="button" class="mn-pill-btn ${state.eventsSub === 'all' ? 'active' : ''}" data-events-sub="all">📡 통합 레이더 (요약 비교)</button>
                <button type="button" class="mn-pill-btn ${state.eventsSub === 'lockup' ? 'active' : ''}" data-events-sub="lockup">🔒 의무보유 해제 집중 (${fmtNum(lock.count)})</button>
                <button type="button" class="mn-pill-btn ${state.eventsSub === 'ipo' ? 'active' : ''}" data-events-sub="ipo">🎟️ 공모주 청약 집중 (${fmtNum(ipo.count)})</button>
            </div>

            ${bodyHtml}
        `;
    }

    // ---------- Desk 4: Market Valuation & Alpha Consensus ----------
    function renderValuationDesk() {
        const mv = (state.data && state.data.market_valuation) || {};
        const cur = mv[state.valMarket] || {};
        const funds = mv.fundFlows60d || [];
        const latestFund = funds[funds.length - 1] || {};
        const lowB = state.valMetric === 'per' ? cur.perLow : (state.valMetric === 'pbr' ? cur.pbrLow : 0);
        const highB = state.valMetric === 'per' ? cur.perHigh : (state.valMetric === 'pbr' ? cur.pbrHigh : 0);

        // Compute 5-year historical percentile for current selected metric
        const ser = cur.series || [];
        const vals = ser.map(x => Number(x[state.valMetric]) || 0).filter(v => v > 0);
        const curMetricVal = state.valMetric === 'per' ? Number(cur.per || 0) : (state.valMetric === 'pbr' ? Number(cur.pbr || 0) : Number(cur.marcapJo || 0));
        let pctPos = 50;
        if (vals.length >= 3 && curMetricVal > 0) {
            const below = vals.filter(v => v <= curMetricVal).length;
            pctPos = Math.round((below / vals.length) * 100);
        }
        const pctZone = pctPos <= 25 ? '역사적 저평가권' : (pctPos >= 75 ? '역사적 고평가권' : '역사적 중립 구간');
        const topPctLabel = pctPos >= 100 ? '상위 1% (5년 최고권)' : `상위 ${Math.max(1, 100 - pctPos)}%`;

        // Leverage ratio: Credit / Customer Deposit %
        const levRatio = (Number(latestFund.depositJo) > 0 && Number(latestFund.creditJo) > 0)
            ? (Number(latestFund.creditJo) / Number(latestFund.depositJo) * 100.0)
            : null;

        // Consensus Vote Data
        const v = state.voteData || {
            targetDate: '-',
            cutoffNote: '매일 23:30 KST 마감 · 익일 KOSPI 종가 기준 자동 정산',
            longCount: 0, shortCount: 0, totalVotes: 0, longPct: 50, shortPct: 50,
            myVote: null, accuracyPct: null, settledCount: 0, history: [],
        };
        const histRows = (v.history || []).map(h => `
            <tr>
                <td><strong>${esc(h.date)}</strong></td>
                <td>${h.majority === 'long' ? '<span style="color:#34d399; font-weight:800;">강세 우위</span>' : (h.majority === 'short' ? '<span style="color:#38bdf8; font-weight:800;">약세 경계</span>' : '동률')} (${h.longCount}:${h.shortCount})</td>
                <td class="${chgClass(h.kospiChangePct)}">${fmtChg(h.kospiChangePct)}</td>
                <td>${h.hit === true ? '<span class="mn-badge-risk mn-badge-low">적중</span>' : (h.hit === false ? '<span class="mn-badge-risk mn-badge-high">빗나감</span>' : '-')}</td>
            </tr>
        `).join('') || '<tr><td colspan="4" style="text-align:center; padding:16px; color:var(--text-muted);">아직 정산된 과거 회차가 없습니다. 오늘 첫 전망을 남겨보세요!</td></tr>';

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
                    <span class="mn-kpi-lbl">신용융자 · 예탁금 대비 비율</span>
                    <span class="mn-kpi-val">${fmtNum(latestFund.creditJo, 2)}조 <small style="font-size:13px; color:#f59e0b;">(${levRatio != null ? `${levRatio.toFixed(1)}%` : '-'})</small></span>
                    <span class="mn-kpi-sub">신용÷예탁금 비율 상승 시 레버리지 과열 주의</span>
                </div>
                <div class="mn-kpi-card">
                    <span class="mn-kpi-lbl">${state.valMarket === 'kospi' ? '코스피' : '코스닥'} 시총가중 PER / PBR</span>
                    <span class="mn-kpi-val">${fmtNum(cur.per, 2)}배 / ${fmtNum(cur.pbr, 2)}배</span>
                    <span class="mn-kpi-sub">상위 ${fmtNum(cur.count)}종목 시총 ${fmtNum(cur.marcapJo, 1)}조 원</span>
                </div>
            </div>

            <div class="mn-panel">
                <h3>
                    <span>📐 5년 장기 시장 밸류에이션 밴드 (${state.valMarket === 'kospi' ? 'KOSPI' : 'KOSDAQ'})</span>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="mn-pill-btn ${state.valMarket === 'kospi' ? 'active' : ''}" data-val-mkt="kospi">코스피</button>
                        <button type="button" class="mn-pill-btn ${state.valMarket === 'kosdaq' ? 'active' : ''}" data-val-mkt="kosdaq">코스닥</button>
                        <button type="button" class="mn-pill-btn ${state.valMetric === 'pbr' ? 'active' : ''}" data-val-met="pbr">PBR</button>
                        <button type="button" class="mn-pill-btn ${state.valMetric === 'per' ? 'active' : ''}" data-val-met="per">PER</button>
                        <button type="button" class="mn-pill-btn ${state.valMetric === 'marcapJo' ? 'active' : ''}" data-val-met="marcapJo">시가총액</button>
                    </div>
                </h3>
                <div class="mn-pct-box">
                    <div class="mn-pct-head">
                        <span><strong>5년 역사적 위치:</strong> ${topPctLabel} (백분위 <strong>${pctPos}%</strong>)</span>
                        <span class="mn-badge-risk ${pctPos <= 25 ? 'mn-badge-low' : (pctPos >= 75 ? 'mn-badge-high' : 'mn-badge-blue')}">${pctZone}</span>
                    </div>
                    <div class="mn-pct-track"><div class="mn-pct-marker" style="left:${Math.max(3, Math.min(97, pctPos))}%;"></div></div>
                    <div class="mn-pct-scale"><span>0% 역사적 저평가</span><span>50% 중립</span><span>100% 역사적 고평가</span></div>
                </div>
                ${renderValBandSvg(cur.series, state.valMetric, lowB, highB)}
                <div style="font-size:11.5px; color:var(--text-muted);">시안 에어리어: 선택 지표(좌축) · 회색 점선: 실제 월말 지수 추이(우축) · ${esc(mv.source || '')}</div>
            </div>

            <div class="mn-panel">
                <h3><span>💰 증시 유동성 추이 (최근 60영업일 고객예탁금 vs 신용융자 잔고)</span></h3>
                ${renderDualLineSvg(funds, 'depositJo', '고객예탁금', '#10b981', 'creditJo', '신용융자 잔고', '#f59e0b', '조 원')}
            </div>

            <div class="mn-grid-2" id="mn-sec-consensus">
                <div class="mn-panel">
                    <h3>
                        <span>🎯 익일 코스피(${esc(v.targetDate)}) 방향성 컨센서스</span>
                        <span class="mn-badge-risk mn-badge-blue">Zero-PII · 1일 1회</span>
                    </h3>
                    <div style="font-size:12.3px; color:var(--text-muted);">${esc(v.cutoffNote)}</div>
                    <div class="mn-consensus-cards">
                        <button type="button" class="mn-cons-btn mn-cons-bull ${v.myVote === 'long' ? 'selected' : ''}" data-mn-vote="long">
                            <strong class="mn-cons-bull-title">📈 강세 우위 (Bullish)</strong>
                            <span style="font-size:12px; color:var(--text-muted);">익일 상승 마감 전망 · <strong>${fmtNum(v.longCount)}표 (${v.longPct}%)</strong></span>
                        </button>
                        <button type="button" class="mn-cons-btn mn-cons-bear ${v.myVote === 'short' ? 'selected' : ''}" data-mn-vote="short">
                            <strong class="mn-cons-bear-title">📉 약세 경계 (Bearish)</strong>
                            <span style="font-size:12px; color:var(--text-muted);">익일 하락·조정 전망 · <strong>${fmtNum(v.shortCount)}표 (${v.shortPct}%)</strong></span>
                        </button>
                    </div>
                    <div class="mn-vote-bar">
                        <div class="mn-vote-bar-bull" style="width:${v.longPct}%;"></div>
                        <div class="mn-vote-bar-bear" style="width:${v.shortPct}%;"></div>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--text-muted); flex-wrap:wrap; gap:6px;">
                        <span>총 참여: <strong>${fmtNum(v.totalVotes)}명</strong> ${v.myVote ? `· 내 전망: <strong>${v.myVote === 'long' ? '강세 우위' : '약세 경계'}</strong>` : ''}</span>
                        <span>누적 적중 트랙레코드: <strong>${v.accuracyPct != null ? `${v.accuracyPct}% (${v.settledCount}회)` : '집계 대기중'}</strong></span>
                    </div>
                </div>

                <div class="mn-panel">
                    <h3><span>⇅ Y축 반전 뷰 (역방향 구조 분석)</span><span class="mn-badge-risk mn-badge-low">10,200+ 전 종목</span></h3>
                    <p style="margin:0; font-size:12.8px; color:var(--text-muted); line-height:1.6;">
                        확증 편향을 차단하기 위해 가격 축(Y축)을 상하로 뒤집어 지지·저항과 추세 이탈 구조를 객관적으로 검증하는 프로 기법입니다. 아래 대표 종목을 바로 반전 모드로 열거나, AI 차트 스캐너 상단의 <strong>[⇅ Y축 반전 뷰]</strong> 체크박스로 언제든 전환할 수 있습니다.
                    </p>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" class="mn-chart-btn" data-mn-invert="005930" data-mn-name="삼성전자">⇅ 삼성전자 반전 뷰</button>
                        <button type="button" class="mn-chart-btn" data-mn-invert="000660" data-mn-name="SK하이닉스">⇅ SK하이닉스 반전 뷰</button>
                        <button type="button" class="mn-chart-btn" data-mn-invert="NVDA" data-mn-name="엔비디아">⇅ 엔비디아 반전 뷰</button>
                        <button type="button" class="mn-chart-btn" data-mn-invert="MU" data-mn-name="마이크론">⇅ 마이크론 반전 뷰</button>
                    </div>
                    <div class="mn-table-wrap" style="margin-top:2px;">
                        <table class="mn-table">
                            <thead><tr><th>거래일</th><th>컨센서스 (강세:약세)</th><th>KOSPI 실제</th><th>정산</th></tr></thead>
                            <tbody>${histRows}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    function resolvePulseProvenance(d) {
        const ob = (d && d.overnight_board) || {};
        const sent = (d && d.sentiment_adr) || {};
        const lk = (d && d.lockup_schedule) || {};
        const val = (d && d.market_valuation) || {};
        const rawUpdated = String((d && d.updated_at) || ob.updatedAt || sent.updatedAt || '').trim();
        const basisDate = String(
            (sent.kospiToday && sent.kospiToday.bizdate) ||
            (sent.kosdaqToday && sent.kosdaqToday.bizdate) ||
            (rawUpdated ? rawUpdated.slice(0, 10) : '')
        ).trim() || '기준일 미수신';
        const missing = [];
        if (ob.semiAvgPct == null || !Number.isFinite(Number(ob.semiAvgPct))) missing.push('반도체');
        if (sent.kospiAdrNow == null || !Number.isFinite(Number(sent.kospiAdrNow))) missing.push('ADR');
        if (!Array.isArray(lk.items)) missing.push('의무보유');
        if (!val || (!val.kospi && !val.history && !val.summary)) missing.push('밸류');
        return { basisDate, collectedAt: rawUpdated || '수집 시각 미수신', missing };
    }

    function syncProvenanceUi() {
        if (!state.data) return;
        const prov = resolvePulseProvenance(state.data);
        const badge = document.getElementById('mn-updated-badge');
        if (badge) {
            badge.textContent = `기준일 ${prov.basisDate} · 수집 ${prov.collectedAt}`;
            badge.title = prov.missing.length
                ? `일부 미수신 항목: ${prov.missing.join(', ')} (실제 0과 구분 표기)`
                : '전 섹션(반도체·심리/ADR·의무보유·밸류) 정상 수신';
        }
        const provBar = document.getElementById('mn-data-provenance-bar');
        if (provBar) {
            const statusText = prov.missing.length
                ? `일부 미수신(${prov.missing.join(', ')}) — 미수신은 0이 아닌 '미수신'으로 분리 표기`
                : '전 핵심 피드 정상 수신 (미수신 항목 없음 · 실제 0값과 분리 표기)';
            provBar.innerHTML = `<span>📅 시장 기준일: <b>${esc(prov.basisDate)}</b></span><span>🕒 최종 수집: <b>${esc(prov.collectedAt)}</b></span><span>${prov.missing.length ? '⚠️' : '✅'} ${esc(statusText)}</span>`;
        }
    }

    function renderActiveDeskBody() {
        const body = document.getElementById('mn-body-root');
        if (!body) return;
        if (!state.data) {
            body.innerHTML = '<div class="mn-panel" style="text-align:center; padding:36px;">실시간 공식 데이터를 동기화하는 중입니다...</div>';
            return;
        }
        syncProvenanceUi();
        updatePulseStrip();

        if (state.activeDesk === 'pulse') body.innerHTML = renderPulseDesk();
        else if (state.activeDesk === 'exports') body.innerHTML = renderExportsDesk();
        else if (state.activeDesk === 'events') body.innerHTML = renderEventsDesk();
        else if (state.activeDesk === 'valuation') body.innerHTML = renderValuationDesk();

        bindBodyInputs();

        if (state.pendingAnchor) {
            const targetId = state.pendingAnchor;
            state.pendingAnchor = null;
            setTimeout(() => {
                const el = document.getElementById(targetId);
                if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 90);
        }
    }

    function bindBodyInputs() {
        const syncLockupLive = () => {
            const tb = document.getElementById('mn-lockup-tbody');
            if (tb) tb.innerHTML = renderLockupRowsHtml();
            const cntEl = document.getElementById('mn-lockup-shown-cnt');
            if (cntEl) cntEl.textContent = String(getFilteredSortedLockups().length);
            // [v153 P1-12 / U-12] Live-filter upcoming 60d estimated lockup table simultaneously
            const estTb = document.getElementById('mn-lockup-est-tbody');
            if (estTb && typeof state._renderUpcomingEstRowsHtml === 'function') {
                const estRes = state._renderUpcomingEstRowsHtml(0, false);
                estTb.innerHTML = estRes.html;
                const estCnt = document.getElementById('mn-lockup-est-cnt');
                if (estCnt) estCnt.textContent = String(estRes.count);
            }
        };
        const syncIpoLive = () => {
            const grp = getFilteredIpoGroups();
            const tb = document.getElementById('mn-ipo-tbody');
            if (tb) tb.innerHTML = renderIpoTableRows(grp.mainList);
            const aCnt = document.getElementById('mn-ipo-active-cnt');
            if (aCnt) aCnt.textContent = String(grp.activeAll.length);
            const wCnt = document.getElementById('mn-ipo-withdrawn-cnt');
            if (wCnt) wCnt.textContent = String(grp.withdrawnAll.length);
            const wtCnt = document.getElementById('mn-ipo-withdrawn-toggle-cnt');
            if (wtCnt) wtCnt.textContent = String(grp.withdrawnAll.length);
            const wTb = document.getElementById('mn-ipo-withdrawn-tbody');
            if (wTb) wTb.innerHTML = renderIpoTableRows(grp.withdrawnAll);
        };
        const lockInput = document.getElementById('mn-lockup-search');
        if (lockInput) {
            let composing = false;
            lockInput.addEventListener('compositionstart', () => { composing = true; });
            lockInput.addEventListener('compositionend', () => {
                composing = false;
                state.lockupQuery = lockInput.value;
                syncLockupLive();
            });
            lockInput.addEventListener('input', () => {
                if (composing) return;
                state.lockupQuery = lockInput.value;
                syncLockupLive();
            });
        }
        const ipoInput = document.getElementById('mn-ipo-search');
        if (ipoInput) {
            let composing = false;
            ipoInput.addEventListener('compositionstart', () => { composing = true; });
            ipoInput.addEventListener('compositionend', () => {
                composing = false;
                state.ipoQuery = ipoInput.value;
                syncIpoLive();
            });
            ipoInput.addEventListener('input', () => {
                if (composing) return;
                state.ipoQuery = ipoInput.value;
                syncIpoLive();
            });
        }
    }

    function syncMarketNoteSeoAndDrawer(deskId) {
        const metaMap = {
            pulse: {
                title: '마켓 인텔리전스 (PULSE)',
                desc: '장전 반도체 상관, 한·미 공포탐욕·20일 ADR, 관세청 10대 수출 모멘텀, SEIBro 의무보유 해제, 공모주 청약, 5년 시장 밸류에이션'
            },
            exports: {
                title: 'K-수출 모멘텀 · 마켓 인텔리전스',
                desc: '관세청 10대 수출 품목 YoY 모멘텀 및 국내 관련주 실시간 스크리닝'
            },
            events: {
                title: '수급 이벤트 레이더 · 마켓 인텔리전스',
                desc: 'SEIBro 의무보유 등록 해제 물량, 공모주 청약 및 주요 수급 이벤트 레이더'
            },
            valuation: {
                title: '시장 밸류 · 컨센서스 · 마켓 인텔리전스',
                desc: 'KOSPI·KOSDAQ 5년 PER/PBR 밸류에이션 밴드, 예탁금·신용 추이 및 시장 컨센서스'
            }
        };
        const m = metaMap[deskId] || metaMap.pulse;
        if (typeof window.dajavataUpdateSeoMeta === 'function') {
            window.dajavataUpdateSeoMeta(m.title, m.desc);
        } else {
            document.title = `${m.title} | DAJAVATA(다자바타)`;
        }
        const sidebarEl = document.getElementById('sidebar') || document.querySelector('.sidebar');
        if (sidebarEl) sidebarEl.classList.remove('mobile-open', 'open');
        const overlayEl = document.getElementById('sidebar-overlay') || document.querySelector('.sidebar-overlay');
        if (overlayEl) overlayEl.classList.remove('active', 'open', 'visible');
        if (document.body) document.body.style.overflow = '';
    }

    function switchDesk(deskId, opts = {}) {
        const valid = ['pulse', 'exports', 'events', 'valuation'];
        if (!valid.includes(deskId)) deskId = 'pulse';
        state.activeDesk = deskId;
        if (opts.eventsSub) state.eventsSub = opts.eventsSub;
        else if (deskId === 'events') state.eventsSub = 'all';
        if (opts.anchor) state.pendingAnchor = opts.anchor;

        syncMarketNoteSeoAndDrawer(deskId);

        const root = document.getElementById('market-note-container');
        if (root) {
            root.querySelectorAll('.mn-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-mn-desk') === deskId));
        }
        try {
            const url = new URL(window.location.href);
            url.search = '';
            url.searchParams.set('view', 'market-note');
            const tabParam = (deskId === 'events' && (state.eventsSub === 'lockup' || state.eventsSub === 'ipo')) ? state.eventsSub : deskId;
            url.searchParams.set('tab', tabParam);
            window.history.replaceState({ view: 'market-note', tab: tabParam }, '', url.toString());
        } catch (e) {}

        if (deskId === 'valuation') {
            loadVoteData().then(() => {
                if (state.activeDesk === 'valuation') renderActiveDeskBody();
            });
        }
        renderActiveDeskBody();
    }

    function ensureShell() {
        const root = document.getElementById('market-note-container');
        if (!root) return null;
        if (!root.dataset.initialized) {
            const desks = [
                { id: 'pulse', label: '⚡ 매크로 · 심리 펄스' },
                { id: 'exports', label: '📦 K-수출 모멘텀' },
                { id: 'events', label: '🗓️ 수급 이벤트 레이더' },
                { id: 'valuation', label: '📐 시장 밸류 · 컨센서스' },
            ];
            root.innerHTML = `
                <div class="mn-header-card">
                    <div class="mn-header-top">
                        <div class="mn-title-wrap">
                            <h2>DAJAVATA 마켓 인텔리전스 <span class="mn-pulse-tag">PULSE</span></h2>
                            <p class="mn-subtitle">장전 반도체 상관·한미 공포탐욕·20일 ADR·관세청 10대 수출 모멘텀·SEIBro 의무보유·공모주·5년 시장 밸류에이션을 다자바타 퀀트 터미널로 통합 분석합니다.</p>
                        </div>
                        <span id="mn-updated-badge" class="mn-updated-badge">데이터 동기화 중...</span>
                    </div>
                    <div class="mn-pulse-strip" id="mn-pulse-strip"></div>
                    <div id="mn-data-provenance-bar" class="mn-provenance-bar"></div>
                    <div class="mn-desk-tabs" id="mn-tabs-bar">
                        ${desks.map(d => `<button type="button" class="mn-tab-btn ${state.activeDesk === d.id ? 'active' : ''}" data-mn-desk="${d.id}">${d.label}</button>`).join('')}
                    </div>
                </div>
                <div class="mn-body" id="mn-body-root"></div>
            `;

            root.addEventListener('click', (ev) => {
                const buildPremarketBriefPayload = (d) => {
                    const obD = d.overnight_board || {};
                    const sentD = d.sentiment_adr || {};
                    const lkD = d.lockup_schedule || {};
                    const pbEl = document.getElementById('mn-regime-playbook-card');
                    const regTxt = pbEl ? (pbEl.querySelector('.mn-badge-risk')?.textContent || '').trim() : '';
                    const semiAvgStr = (obD.semiAvgPct != null && Number.isFinite(Number(obD.semiAvgPct))) ? fmtChg(Number(obD.semiAvgPct)) : '미수신';
                    const krFg = sentD.krFearGreed || {};
                    const usFg = sentD.usFearGreed || {};
                    const kpAdr = (sentD.kospiAdrNow != null && Number.isFinite(Number(sentD.kospiAdrNow))) ? `${Number(sentD.kospiAdrNow).toFixed(1)}%` : '미수신';
                    const kqAdr = (sentD.kosdaqAdrNow != null && Number.isFinite(Number(sentD.kosdaqAdrNow))) ? `${Number(sentD.kosdaqAdrNow).toFixed(1)}%` : '미수신';
                    const confirmedCnt = Array.isArray(lkD.items) ? lkD.items.length : 0;
                    const upcomingCnt = Array.isArray(lkD.upcomingEstimated) ? lkD.upcomingEstimated.length : 0;
                    const provCopy = resolvePulseProvenance(d);
                    const headerLine = `[DAJAVATA 장전 브리핑 · 기준일 ${provCopy.basisDate} · 수집 ${provCopy.collectedAt}]`;
                    const lines = [
                        headerLine,
                        `• 장전 레짐: ${regTxt || '중립'}`,
                        `• 미국 반도체 6인방 평균: ${semiAvgStr}${obD.diagnosis ? ` (${obD.diagnosis})` : ''}`,
                        `• 공포·탐욕: KR ${krFg.score != null ? krFg.score : '-'}점(${krFg.label || '-'}) / US ${usFg.score != null ? usFg.score : '-'}점(${usFg.label || '-'})`,
                        `• 20일 ADR: 코스피 ${kpAdr} / 코스닥 ${kqAdr}`,
                        `• SEIBro 의무보유 해제: 최근 45일 확정 ${confirmedCnt}건 · 향후 60일 예정 ${upcomingCnt}건`
                    ];
                    return { headerLine, payloadTxt: lines.join('\n') };
                };
                const copyBriefBtn = ev.target.closest('#mn-copy-premarket-brief');
                if (copyBriefBtn && state.data) {
                    const { payloadTxt } = buildPremarketBriefPayload(state.data);
                    (async () => {
                        let ok = false;
                        try {
                            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                                await navigator.clipboard.writeText(payloadTxt);
                                ok = true;
                            }
                        } catch (e) { ok = false; }
                        copyBriefBtn.textContent = ok ? '✅ 브리핑 복사됨' : '⚠️ 클립보드 권한 거부';
                        setTimeout(() => { copyBriefBtn.textContent = '📋 장전 브리핑 복사'; }, 2000);
                    })();
                    return;
                }
                // [v166 U-09b / v167 P2-09] Save provenance-tagged premarket brief into Trader Room sessionNotes (preserves starter DB defaults)
                const saveBriefBtn = ev.target.closest('#mn-save-brief-to-trader');
                if (saveBriefBtn && state.data) {
                    try {
                        const { headerLine, payloadTxt } = buildPremarketBriefPayload(state.data);
                        const DB_KEY = 'dajavata_trader_db_v1';
                        const raw = localStorage.getItem(DB_KEY);
                        const db = raw ? JSON.parse(raw) : { sessionNotes: '' };
                        const prev = String(db.sessionNotes || '').trim();
                        let savedNew = false;
                        if (!prev.includes(headerLine)) {
                            db.sessionNotes = prev ? `${payloadTxt}\n\n${prev}` : payloadTxt;
                            localStorage.setItem(DB_KEY, JSON.stringify(db));
                            try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated')); } catch (ev2) {}
                            savedNew = true;
                        }
                        saveBriefBtn.textContent = savedNew ? '✅ 트레이더 메모 저장됨' : '✅ 이미 저장된 브리핑';
                        setTimeout(() => { saveBriefBtn.textContent = '📝 트레이더 메모 저장'; }, 2200);
                    } catch (e) {
                        saveBriefBtn.textContent = '⚠️ 저장 실패';
                        setTimeout(() => { saveBriefBtn.textContent = '📝 트레이더 메모 저장'; }, 2000);
                    }
                    return;
                }
                const riskCalcBtn = ev.target.closest('[data-mn-open-calc-risk]');
                if (riskCalcBtn) {
                    const rMult = parseFloat(riskCalcBtn.getAttribute('data-mn-open-calc-risk')) || 1.0;
                    if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        window.TraderRoom.navigate('trader-calc', { riskMultiplier: rMult, source: 'regime-playbook' });
                    }
                    return;
                }
                const deskEl = ev.target.closest('[data-mn-desk]');
                if (deskEl) {
                    const did = deskEl.getAttribute('data-mn-desk');
                    const evSub = deskEl.getAttribute('data-events-sub');
                    const anc = deskEl.getAttribute('data-mn-anchor');
                    switchDesk(did, { eventsSub: evSub || undefined, anchor: anc || undefined });
                    return;
                }
                const pinCheckEl = ev.target.closest('[data-mn-pin-check]');
                if (pinCheckEl) {
                    const txt = String(pinCheckEl.getAttribute('data-mn-pin-check') || '').trim();
                    if (txt) {
                        try {
                            const DB_KEY = 'dajavata_trader_db_v1';
                            const raw = localStorage.getItem(DB_KEY);
                            const db = raw ? JSON.parse(raw) : { profile: {}, plans: [], journal: [], skipLogs: [], focusList: [] };
                            if (!Array.isArray(db.focusList)) db.focusList = [];
                            if (!db.focusList.some(f => f && String(f.text || '') === txt)) {
                                db.focusList.unshift({ id: `mn-pin-${Date.now()}`, text: txt, done: false, createdAt: Date.now() });
                                localStorage.setItem(DB_KEY, JSON.stringify(db));
                                try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated')); } catch (ev2) {}
                            }
                            pinCheckEl.textContent = '✓';
                            setTimeout(() => { if (pinCheckEl) pinCheckEl.textContent = '📌'; }, 2000);
                        } catch (e) {}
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
                const hsCat = ev.target.closest('[data-hs-cat]');
                if (hsCat) {
                    state.hsCategory = hsCat.getAttribute('data-hs-cat') || 'all';
                    renderActiveDeskBody();
                    return;
                }
                const hsSort = ev.target.closest('[data-hs-sort]');
                if (hsSort) {
                    state.hsSort = hsSort.getAttribute('data-hs-sort') || 'yoy';
                    renderActiveDeskBody();
                    return;
                }
                const expXrBtn = ev.target.closest('[data-mn-export-xray]');
                if (expXrBtn) {
                    const raw = expXrBtn.getAttribute('data-mn-export-xray') || '';
                    const lbl = expXrBtn.getAttribute('data-mn-export-lbl') || '관세청 수출 주도주';
                    const pairs = raw.split(',').map(p => p.split(':')).filter(x => x[0]);
                    if (pairs.length && window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                        const w = Number((100 / pairs.length).toFixed(1));
                        const holdings = pairs.map((pair, idx) => ({
                            code: pair[0].toUpperCase(),
                            name: pair[1] || pair[0],
                            weight: idx === pairs.length - 1 ? Number((100 - w * (pairs.length - 1)).toFixed(1)) : w
                        }));
                        window.DajavataSuite.openXrayWithHoldings(holdings, `수출 호조 · ${lbl}`);
                    }
                    return;
                }
                const evSubBtn = ev.target.closest('[data-events-sub]');
                if (evSubBtn) {
                    state.eventsSub = evSubBtn.getAttribute('data-events-sub') || 'all';
                    const jumpIpoSt = evSubBtn.getAttribute('data-jump-ipo-st');
                    if (jumpIpoSt) state.ipoStatus = jumpIpoSt;
                    // [v152 P2-08] Sync ?tab=lockup|ipo|events URL on sub-tab click
                    try {
                        const url = new URL(window.location.href);
                        url.searchParams.set('view', 'market-note');
                        const tabParam = (state.eventsSub === 'lockup' || state.eventsSub === 'ipo') ? state.eventsSub : 'events';
                        url.searchParams.set('tab', tabParam);
                        window.history.replaceState({ view: 'market-note', tab: tabParam }, '', url.toString());
                    } catch (e) {}
                    renderActiveDeskBody();
                    return;
                }
                if (ev.target.closest('#mn-lockup-mine-toggle')) {
                    state.lockupMineOnly = !state.lockupMineOnly;
                    renderActiveDeskBody();
                    return;
                }
                const lockupIcsBtn = ev.target.closest('#mn-lockup-ics-btn');
                if (lockupIcsBtn) {
                    const lockObj = (state.data && state.data.lockup_schedule) || {};
                    const uSet = getUserPortfolioLockupSet();
                    const qLock = (state.lockupQuery || '').trim().toLowerCase();
                    // [v153 P1-12 / U-12] Respect ⭐ 내 종목만 & search query when exporting .ics + use KST date
                    const matchLockupMktIcs = (it) => {
                        if (state.lockupMarket === 'all') return true;
                        const m = String(it.market || '').toUpperCase();
                        if (state.lockupMarket === '코스피' || state.lockupMarket === 'kospi') return m.includes('코스피') || m.includes('KOSPI') || m.includes('유가');
                        if (state.lockupMarket === '코스닥' || state.lockupMarket === 'kosdaq') return m.includes('코스닥') || m.includes('KOSDAQ');
                        return !m.includes('코스피') && !m.includes('KOSPI') && !m.includes('유가') && !m.includes('코스닥') && !m.includes('KOSDAQ');
                    };
                    const ddayIcs = state.lockupDdayFilter || 'all';
                    const estRows = (lockObj.upcomingEstimated || []).filter(it => {
                        if (!matchLockupMktIcs(it)) return false;
                        if (state.lockupMineOnly && !isUserLockupStock(it, uSet)) return false;
                        if (ddayIcs === 'd7' || ddayIcs === 'd30') {
                            const dd = diffDaysFromToday(it.date);
                            const maxD = ddayIcs === 'd7' ? 7 : 30;
                            if (dd == null || dd < 0 || dd > maxD) return false;
                        }
                        if (qLock && !(String(it.name || '').toLowerCase().includes(qLock) || String(it.code || '').toLowerCase().includes(qLock) || String(it.date || '').includes(qLock) || String(it.milestone || '').toLowerCase().includes(qLock))) return false;
                        return true;
                    }).map(it => ({
                        startDate: it.date,
                        uidSeed: `lockup-est|${it.code || it.name || ''}|${it.date || ''}|${it.milestone || ''}`,
                        title: `[의무보유 예상] ${it.name} (${it.milestone || '보호예수'})`,
                        desc: `상장일 ${it.listedDate || '-'} · ${it.note || '신규상장 표준 보호예수 주기 추정'}`
                    }));
                    const confRows = getFilteredSortedLockups(uSet).map(it => ({
                        startDate: it.date,
                        // [v223 M02] Stable UID seed independent of mutable ratioPct revisions while keeping distinct tranches separate
                        uidSeed: `lockup-conf|${it.code || it.name || ''}|${it.date || ''}|${it.reason || ''}|${it.releaseQty || ''}`,
                        title: `[의무보유 해제] ${it.name} (${Number(it.ratioPct || 0).toFixed(1)}%)`,
                        desc: `해제주식수 ${fmtNum(it.releaseQty)}주 · 사유: ${it.reason || '-'}`
                    }));
                    exportEventsIcs(`dajavata_lockup_${getKstTodayIso()}.ics`, [...estRows, ...confRows], lockupIcsBtn);
                    return;
                }
                const ipoIcsBtn = ev.target.closest('#mn-ipo-ics-btn');
                if (ipoIcsBtn) {
                    // [v178 B-32] Respect active IPO status filter (mainList) + empty-set feedback
                    const grp = getFilteredIpoGroups();
                    const srcRows = (Array.isArray(grp.mainList) && grp.mainList.length)
                        ? grp.mainList
                        : (state.ipoStatus === 'all' ? grp.activeAll : []);
                    const ipoEvs = srcRows.filter(it => it.poStartDate).map(it => ({
                        startDate: it.poStartDate,
                        endDate: it.poEndDate || it.poStartDate,
                        title: `[공모주 청약] ${it.name} (${it.market || 'KRX'})`,
                        desc: `공모가 ${it.fixPrice > 0 ? fmtNum(it.fixPrice) + '원' : (it.hopeRange || '-')} · 주관사 ${it.underwriter || '-'}`
                    }));
                    exportEventsIcs(`dajavata_ipo_${getKstTodayIso()}.ics`, ipoEvs, ipoIcsBtn);
                    return;
                }
                const riskBtn = ev.target.closest('[data-lockup-risk]');
                if (riskBtn) {
                    state.lockupRiskOnly = riskBtn.getAttribute('data-lockup-risk') === '1';
                    state.lockupRiskTier = state.lockupRiskOnly ? '5' : 'all';
                    renderActiveDeskBody();
                    return;
                }
                const tierBtn = ev.target.closest('[data-lockup-tier]');
                if (tierBtn) {
                    state.lockupRiskTier = tierBtn.getAttribute('data-lockup-tier') || 'all';
                    state.lockupRiskOnly = state.lockupRiskTier !== 'all';
                    renderActiveDeskBody();
                    return;
                }
                const ddayBtn = ev.target.closest('[data-lockup-dday]');
                if (ddayBtn) {
                    const nextD = ddayBtn.getAttribute('data-lockup-dday') || 'all';
                    state.lockupDdayFilter = (state.lockupDdayFilter === nextD) ? 'all' : nextD;
                    renderActiveDeskBody();
                    return;
                }
                const sortBtn = ev.target.closest('[data-lockup-sort]');
                if (sortBtn) {
                    state.lockupSort = sortBtn.getAttribute('data-lockup-sort') || 'date';
                    renderActiveDeskBody();
                    return;
                }
                const mktBtn = ev.target.closest('[data-lockup-mkt]');
                if (mktBtn) {
                    state.lockupMarket = mktBtn.getAttribute('data-lockup-mkt') || 'all';
                    renderActiveDeskBody();
                    return;
                }
                const ipoSt = ev.target.closest('[data-ipo-st]');
                if (ipoSt) {
                    state.ipoStatus = ipoSt.getAttribute('data-ipo-st') || 'all';
                    renderActiveDeskBody();
                    return;
                }
                if (ev.target.closest('#mn-ipo-spac-toggle')) {
                    state.ipoHideSpac = !state.ipoHideSpac;
                    renderActiveDeskBody();
                    return;
                }
                if (ev.target.closest('#mn-ipo-withdrawn-toggle')) {
                    state.ipoWithdrawnOpen = !state.ipoWithdrawnOpen;
                    renderActiveDeskBody();
                    return;
                }
                const vmBtn = ev.target.closest('[data-val-mkt]');
                if (vmBtn) {
                    state.valMarket = vmBtn.getAttribute('data-val-mkt') || 'kospi';
                    renderActiveDeskBody();
                    return;
                }
                const vmetBtn = ev.target.closest('[data-val-met]');
                if (vmetBtn) {
                    state.valMetric = vmetBtn.getAttribute('data-val-met') || 'pbr';
                    renderActiveDeskBody();
                    return;
                }
                const voteBtn = ev.target.closest('[data-mn-vote]');
                if (voteBtn) {
                    submitVote(voteBtn.getAttribute('data-mn-vote'));
                    return;
                }
                const hsMcBtn = ev.target.closest('[data-mn-hs-mc]');
                if (hsMcBtn) {
                    const raw = String(hsMcBtn.getAttribute('data-mn-hs-mc') || '');
                    const customTickers = raw.split(',').map(pair => {
                        const [code, name] = pair.split('|');
                        return { code: String(code || '').trim(), name: String(name || code || '').trim() };
                    }).filter(t => t.code);
                    if (customTickers.length) {
                        const loader = (typeof window.ensureChartScannerLoaded === 'function')
                            ? window.ensureChartScannerLoaded()
                            : Promise.resolve();
                        loader.then(() => {
                            if (window.ChartScanner && typeof window.ChartScanner.show === 'function') window.ChartScanner.show();
                            if (window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function') {
                                window.ChartMultiChart.open({ customTickers, layout: customTickers.length >= 5 ? 6 : 4 });
                            }
                        }).catch(() => {});
                    }
                    return;
                }
            });

            root.dataset.initialized = '1';
        }
        return root;
    }

    function hideOtherViews() {
        if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
        if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
        ['default-view-container', 'chart-scanner-container', 'formula-vault-container', 'trader-workspace-container', 'quant-hub-container', 'community-hub-container', 'pro-workspace-container', 'news-wire-container'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
    }

    window.MarketNote = {
        async open(tabId = 'pulse', updateUrl = true) {
            const mapped = mapTabToDesk(tabId);
            state.activeDesk = mapped.desk;
            if (mapped.sub) state.eventsSub = mapped.sub;
            if (mapped.anchor) state.pendingAnchor = mapped.anchor;

            hideOtherViews();
            const root = ensureShell();
            if (!root) return;
            root.style.display = 'flex';
            root.querySelectorAll('.mn-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-mn-desk') === state.activeDesk));

            document.querySelectorAll('.menu-group li').forEach(li => li.classList.remove('active'));
            const mnLi = document.querySelector('#home-menu-list li[data-action="market-note"]');
            if (mnLi) mnLi.classList.add('active');
            syncMarketNoteSeoAndDrawer(state.activeDesk);

            if (updateUrl) {
                try {
                    const url = new URL(window.location.href);
                    url.search = '';
                    url.searchParams.set('view', 'market-note');
                    const tabParam = (state.activeDesk === 'events' && (state.eventsSub === 'lockup' || state.eventsSub === 'ipo'))
                        ? state.eventsSub
                        : state.activeDesk;
                    url.searchParams.set('tab', tabParam);
                    window.history.pushState({ view: 'market-note', tab: tabParam }, '', url.toString());
                } catch (e) {}
            }

            renderActiveDeskBody();
            await loadMarketNoteData();
            if (state.activeDesk === 'valuation') {
                await loadVoteData();
            }
            renderActiveDeskBody();
            overlayLiveMarketNoteQuotes();
            // [v207 P2-8] Cold deep-link to exports desk: fetch live quotes so representative stock % chips populate immediately
            if (state.activeDesk === 'exports' && window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function') {
                Promise.resolve(window.DajavataLiveQuotes.fetchOrReuse()).then(() => {
                    const rootEl = document.getElementById('market-note-container');
                    if (rootEl && rootEl.style.display !== 'none' && state.activeDesk === 'exports') renderActiveDeskBody();
                }).catch(() => {});
            }
        },

        hide() {
            const root = document.getElementById('market-note-container');
            if (root) root.style.display = 'none';
        }
    };

    // 워치리스트/포트폴리오/볼트 복원 시 의무보유 해제 내 종목 경고 스트립·배지 실시간 갱신
    const refreshEventsLockupAlerts = () => {
        const root = document.getElementById('market-note-container');
        if (root && root.style.display !== 'none' && state.activeDesk === 'events') {
            renderActiveDeskBody();
        }
    };
    window.addEventListener('dajavata:watchlist-updated', refreshEventsLockupAlerts);
    window.addEventListener('dajavata:vault-restored', refreshEventsLockupAlerts);
    window.addEventListener('dajavata:live-quotes-updated', () => {
        const root = document.getElementById('market-note-container');
        if (root && root.style.display !== 'none' && state.activeDesk === 'exports') renderActiveDeskBody();
    });
    // [v239 F20] Re-render active Market Note desk when Light/Dark or Global-Color-Flip toggles while visible
    const _reRenderMnTheme = () => {
        const root = document.getElementById('market-note-container');
        if (root && root.style.display !== 'none' && root.offsetParent !== null) {
            renderActiveDeskBody();
        }
    };
    window.addEventListener('dajavata:theme-changed', _reRenderMnTheme);
    window.addEventListener('dajavata:candle-colors-changed', _reRenderMnTheme);

    const _bootMarketNoteDeepLink = () => {
        try {
            const sp = new URLSearchParams(window.location.search);
            const v = (sp.get('view') || '').toLowerCase();
            if (v === 'market-note' || v === 'market-intel') {
                const tab = sp.get('tab') || 'pulse';
                setTimeout(() => {
                    if (window._dajavataUserNavigated) return;
                    const curV = (new URLSearchParams(window.location.search).get('view') || '').toLowerCase();
                    if (curV !== 'market-note' && curV !== 'market-intel') return;
                    const el = document.getElementById('market-note-container');
                    if (el && el.style.display === 'flex' && el.dataset.initialized === '1') return;
                    window.MarketNote.open(tab, false);
                }, 60);
            }
        } catch (e) {}
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootMarketNoteDeepLink);
    } else {
        _bootMarketNoteDeepLink();
    }
})();
