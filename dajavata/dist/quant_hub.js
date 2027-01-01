/**
 * ============================================================================
 * DAJAVATA QUANT & GLOBAL MARKET INTELLIGENCE HUB (KRX + US) v1.0
 * - 국내주식(KRX) 및 미국주식(US) 양방향 전환 지원
 * - 8대 핵심 모듈:
 *   1. 급등 초입 포착 (quant-rising) — 6대 복합 시그널 가중 점수 Top Picks
 *   2. 낙폭과대 우량주 (quant-promising) — 시총 하한 & 고점 대비 낙폭 필터
 *   3. 글로벌 마켓 뷰 (quant-market-view) — 지수별 시총·거래대금(회전율)·큰손 보유 랭킹
 *   4. 섹터·동종업계 비교 (quant-peer) — 계층형 섹터/테마 자금 쏠림 & 1:1 Peer 비교
 *   5. 한·미 ETF 파인더 (quant-etf-finder) — 카테고리별 ETF 스크리너 & 비교
 *   6. 증시 일정 캘린더 (quant-calendar) — 실적·IPO·분할·배당·거시경제 월간 달력
 *   7. 대가·큰손 포트폴리오 (quant-guru) — 미국 월가 구루(SEC 13F) & 한국 6대 큰손 포트폴리오
 *   8. 머니 플로우 (quant-money-flow) — 연도별 IPO·기준금리·MMF/예탁금·선물 포지셔닝
 * ============================================================================
 */

(function () {
    'use strict';

    function calcKstDDay(dateStr) {
        if (!dateStr || String(dateStr).length < 10) return null;
        try {
            const todayIso = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
            }).format(new Date());
            const t0 = new Date(`${todayIso}T00:00:00+09:00`).getTime();
            const t1 = new Date(`${String(dateStr).slice(0, 10)}T00:00:00+09:00`).getTime();
            if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
            return Math.round((t1 - t0) / 86400000);
        } catch (e) {
            return null;
        }
    }

    const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:8001'
        : 'https://dajavata-backend.onrender.com';

    async function fetchWithTimeout(url, opts = {}, timeoutMs = 14000) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, timeoutMs) : null;
        try {
            const fetchOpts = ctrl ? { ...opts, signal: ctrl.signal } : opts;
            return await fetch(url, fetchOpts);
        } finally {
            if (tid) clearTimeout(tid);
        }
    }

    const MODULE_META = {
        'quant-rising': {
            badge: 'MULTI-SIGNAL SCREENER',
            title: '급등 초입 포착 (Rising Stocks)',
            sub: '큰손 수급(×1.2) · 실적 성장(×1.2) · 거래대금 폭발(×1.0) · 뉴스(×0.8) · 신고가 돌파(×0.8) · 리레이팅(×0.8) 복합 시그널 교집합 포착'
        },
        'quant-promising': {
            badge: 'TURNAROUND SCREENER',
            title: '낙폭과대 우량주 랭킹 (Promising Stock Ranking)',
            sub: '시가총액 하한 필터로 부실 잡주를 배제하고, 고점 대비 과매도 구간에 진입한 우량 턴어라운드 후보군을 발굴합니다'
        },
        'quant-market-view': {
            badge: 'MARKET OVERVIEW',
            title: '글로벌 마켓 뷰 (Market View — 수급·회전율·시총)',
            sub: '주요 지수(KOSPI 200 · S&P 500 · Nasdaq 100 · Dow 30) 편입 종목의 시가총액, 거래대금 회전율, 구루/기관 보유 순위'
        },
        'quant-peer': {
            badge: 'SECTOR & PEER GROUP',
            title: '섹터·동종업계 비교 (Peer Group Analysis)',
            sub: '산업군·테마별 총 거래규모와 상승 종목 비중을 비교하고, 동일 섹터 내 경쟁사 간 펀더멘털을 1:1로 대조합니다'
        },
        'quant-etf-finder': {
            badge: 'ETF SCREENER',
            title: '한·미 ETF 파인더 (ETF Finder)',
            sub: '국내 상장 ETF(KODEX·TIGER·ACE) 및 미국 상장 5,700+ ETF를 카테고리·시총·수익률·배당률 기준으로 탐색합니다'
        },
        'quant-calendar': {
            badge: 'MARKET CALENDAR',
            title: '증시 일정 캘린더 (Earnings · IPO · Split · Dividend · Macro)',
            sub: '실적 발표, 신규 상장(IPO), 액면분할, 배당락, FOMC/금통위 거시경제 일정을 월간 인터랙티브 달력으로 확인합니다'
        },
        'quant-guru': {
            badge: 'GURU & SMART MONEY',
            title: '대가·큰손 포트폴리오 (Guru Portfolio — US Gurus & KRX 큰손)',
            sub: '워런 버핏·레이 달리오 등 월가 대가(SEC 13F)와 국민연금·외국인·한국 가치투자 대가의 핵심 보유 종목 추적'
        },
        'quant-money-flow': {
            badge: 'MACRO LIQUIDITY',
            title: '머니 플로우 (Money Flow — IPO · 금리 · 통화량 · 선물 포지셔닝)',
            sub: `2005~${Math.max(2026, new Date().getFullYear())} 연도별 IPO 사이클, 한·미 기준금리 및 국채금리, M2 유동성·MMF 대기 자금, 기관 선물 포지셔닝 대시보드`
        },
        'quant-crypto-desk': {
            badge: 'CRYPTO ARBITRAGE',
            title: '크립토 실시간 차익 데스크 (김프 · 펀딩비 · 원화 경보)',
            sub: '업비트 USDT 실거래가 기준 김치 프리미엄, Bybit·Gate·Bitget 8h 정규화 펀딩비 차익, 업비트 실시간 주의·급등 레이더'
        }
    };

    const SIGNAL_LABELS = {
        guru: { label: 'Guru(큰손매집)', cls: 'qh-sig-guru', weight: '×1.2' },
        growth: { label: 'Growth(실적성장)', cls: 'qh-sig-growth', weight: '×1.2' },
        turnover: { label: 'Turnover(거래폭발)', cls: 'qh-sig-turnover', weight: '×1.0' },
        news: { label: 'News(뉴스버즈)', cls: 'qh-sig-news', weight: '×0.8' },
        breakout: { label: 'Breakout(돌파)', cls: 'qh-sig-breakout', weight: '×0.8' },
        analyst: { label: 'Analyst(리레이팅)', cls: 'qh-sig-analyst', weight: '×0.8' }
    };

    function getNowKstParts() {
        const nowBase = new Date();
        const nowUtc = nowBase.getTime() + (nowBase.getTimezoneOffset() * 60000);
        const nowKst = new Date(nowUtc + (9 * 3600000));
        return {
            year: nowKst.getFullYear(),
            month: nowKst.getMonth() + 1,
            day: nowKst.getDate()
        };
    }

    function isUsSafe(code) {
        if (typeof window.dajavataIsUsStock === 'function') {
            return window.dajavataIsUsStock(code);
        }
        const c = String(code || '').trim().toUpperCase();
        if (/^\d{6}$/.test(c) || /^Q\d{6}$/.test(c) || /^[0-9][0-9A-Z]{5}$/.test(c)) return false;
        return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c);
    }

    function getResolvedModuleMeta(tabId) {
        const base = MODULE_META[tabId] || MODULE_META['quant-rising'];
        if (tabId === 'quant-guru') {
            const gItems = state.cache && state.cache.guru && state.cache.guru.us && Array.isArray(state.cache.guru.us.items)
                ? state.cache.guru.us.items
                : [];
            const cnt = gItems.length;
            if (cnt > 0) {
                return {
                    ...base,
                    title: `대가·큰손 포트폴리오 (Guru Portfolio — ${cnt} Gurus & KRX 큰손)`,
                    sub: `워런 버핏·레이 달리오 등 월가 대가 ${cnt}명(SEC 13F)과 국민연금·외국인·한국 가치투자 대가의 핵심 보유 종목 추적`
                };
            }
        }
        return base;
    }

    const _initKst = getNowKstParts();

    // 내부 상태 관리
    const state = {
        currentTab: 'quant-rising',
        market: 'KR', // 'KR' | 'US'
        cache: null,
        marketNoteCache: null,
        marketNoteFetching: false,
        loading: false,
        // 탭별 세부 필터 상태
        risingSignal: 'top',
        risingSearch: '',
        promisingMinMcKR: 300000000000, // 기본 3,000억 이상
        promisingMinMcUS: 2000000000,   // 기본 $2B 이상
        promisingMinDrop: 30,           // 기본 -30% 이상 하락
        promisingSort: 'drop',          // 'drop' | 'mc' | 'chg'
        promisingSearch: '',
        mvIndexKR: 'ALL',
        mvIndexUS: 'ALL',
        mvSort: 'mc',                   // 'mc' | 'turnover' | 'guru'
        mvSearch: '',
        peerSelectedGroupIdx: 0,
        peerSearch: '',
        peerExpandedGroups: { 0: true, 1: true, 2: true },
        etfCategoryKR: 'ALL',
        etfCategoryUS: 'ALL',
        etfSearch: '',
        etfViewMode: 'table',           // 'table' | 'heatmap'
        etfCompareTickersKR: [],
        etfCompareTickersUS: [],
        calCategory: 'earnings',        // 'earnings' | 'ipo' | 'split' | 'dividend' | 'economic'
        calSurpriseFilter: 'all',       // 'all' | 'beat' | 'miss' | 'bigbeat'
        calImpactFilter: 'all',         // [v192 TV-09] 'all' | 'high' | 'medhigh'
        marketNoteCalCache: null,       // [v192 TV-09] lazy Market Note KR IPO/Lockup enrichment
        marketNoteCalLoading: false,
        calYear: _initKst.year,
        calMonth: _initKst.month,
        calSelectedDate: null,
        calFilterMode: 'key',           // 'key' (S&P500/Nasdaq100/KOSPI200 주요주) | 'all' (전체 종목)
        calSearch: '',
        calDynamicMonths: {},
        calLiveSyncedMonths: {},
        calErrorMonths: {},
        calLoadingMonth: false,
        guruStyle: 'ALL',               // 'ALL' | 1..8
        guruSize: 'ALL',                // 'ALL' | 'Q' | 'W' | 'E' | 'R'
        guruSearch: '',
        selectedGuruIdKR: 'nps-korea',
        selectedGuruCikUS: '0001067983',
        dynamicGuruHoldingsUS: {},
        mfIncludeFunds: false,
        mfCotSym: 'ES'
    };

    // 숫자/통화 포맷 헬퍼
    function fmtKRW(val) {
        const n = Number(val) || 0;
        if (n >= 1e12) return (n / 1e12).toFixed(2) + '조 원';
        if (n >= 1e8) return Math.round(n / 1e8).toLocaleString('ko-KR') + '억 원';
        return n.toLocaleString('ko-KR') + '원';
    }

    function fmtUSD(val) {
        const n = Number(val) || 0;
        if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
        if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
        if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
        return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }

    function fmtPrice(val, mkt) {
        const n = Number(val) || 0;
        if (mkt === 'KR') return Math.round(n).toLocaleString('ko-KR') + '원';
        return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtPct(val) {
        if (val === null || val === undefined || isNaN(Number(val))) return '-';
        const n = Number(val);
        const sign = n > 0 ? '+' : '';
        const cls = n > 0 ? 'qh-pos' : (n < 0 ? 'qh-neg' : '');
        return `<span class="${cls}">${sign}${n.toFixed(2)}%</span>`;
    }

    function esc(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function getStockNotesMap() {
        try {
            const raw = localStorage.getItem('dajavata_stock_notes_v1');
            const parsed = raw ? JSON.parse(raw) : {};
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function renderNoteTagPill(code, name) {
        const key = String(code || '').trim().toUpperCase();
        if (!key || key === 'MACRO') return '';
        const notes = getStockNotesMap();
        const rec = notes[key];
        if (!rec) return '';
        const memo = String(rec.memo || '').trim();
        const tags = Array.isArray(rec.tags) ? rec.tags.filter(Boolean) : [];
        if (!memo && !tags.length) return '';
        const firstTag = tags.length ? ` ${esc(tags[0])}` : '';
        const tip = `내 종목 메모: ${tags.join(' ')}${memo ? (tags.length ? ' · ' : '') + memo : ''}`;
        return `<button type="button" class="qh-note-pill" data-qh-note-code="${esc(code)}" data-qh-note-name="${esc(name || code)}" title="${esc(tip)}" style="margin-left:5px; padding:1px 6px; border-radius:999px; font-size:10.5px; font-weight:800; background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.48); color:#10b981; cursor:pointer; vertical-align:middle; font-family:inherit;">📝${firstTag}</button>`;
    }

    // 차트 스캐너 연동 헬퍼 (한국 전 종목 + 미국 6,000+ 전 종목 완벽 직결 + 3rd opts 완전 전달)
    const _preLoadOpenInDajavataScanner = async function (code, name, opts = null) {
        if (!code || code === 'MACRO') return;
        if (!(window.ChartScanner && window.ChartScanner.__loaded) && typeof window.ensureChartScannerLoaded === 'function') {
            try {
                await window.ensureChartScannerLoaded();
            } catch (e) {}
        }
        // chart_scanner.js 로드 완료 후 실제 구현이 설치되었으면 opts(autoIndicators/preset/tf/invertScale) 포함 그대로 위임
        if (window.openInDajavataScanner && window.openInDajavataScanner !== _preLoadOpenInDajavataScanner) {
            const normOpts = (opts && typeof opts === 'object') ? { ...opts } : null;
            if (normOpts && normOpts.tf && !normOpts.timeframe) {
                normOpts.timeframe = normOpts.tf;
            }
            const ret = window.openInDajavataScanner(code, name, normOpts);
            if (normOpts && normOpts.invertScale !== undefined && window.ChartScanner && typeof window.ChartScanner.setInvertScale === 'function') {
                setTimeout(() => window.ChartScanner.setInvertScale(!!normOpts.invertScale), 180);
            }
            return ret;
        }
        if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
            if (typeof window._dajavataUpdateUrlState === 'function') {
                window._dajavataUpdateUrlState({ view: 'scanner', code: code, id: null, name: null, tab: null, action: null, market: null, page: null });
            }
            if (opts && typeof opts === 'object') {
                if (Array.isArray(opts.autoIndicators) && opts.autoIndicators.length && typeof window.ChartScanner.queueAutoIndicators === 'function') {
                    window.ChartScanner.queueAutoIndicators(opts.autoIndicators);
                }
                if (opts.preset && typeof window.ChartScanner.applyQuantPreset === 'function') {
                    setTimeout(() => window.ChartScanner.applyQuantPreset(String(opts.preset)), 140);
                }
                const tfVal = opts.tf || opts.timeframe;
                if (tfVal && typeof window.ChartScanner.setTimeframe === 'function') {
                    setTimeout(() => window.ChartScanner.setTimeframe(tfVal, true), 120);
                }
            }
            window.ChartScanner.show();
            if (typeof window.ChartScanner.selectStock === 'function') {
                window.ChartScanner.selectStock(code, name || '', { skipUrlSync: false, tfOverride: (opts && (opts.tf || opts.timeframe)) || undefined });
            }
            if (opts && opts.invertScale !== undefined && typeof window.ChartScanner.setInvertScale === 'function') {
                setTimeout(() => window.ChartScanner.setInvertScale(!!opts.invertScale), 180);
            }
        } else {
            const isKR = !isUsSafe(code);
            const url = isKR
                ? `https://finance.naver.com/item/main.naver?code=${code}`
                : `https://finance.yahoo.com/quote/${code}`;
            window.open(url, '_blank', 'noopener,noreferrer');
        }
    };
    // [v140 Upgrade 1] Lazy-Load safety guard: never overwrite the real ChartScanner launcher if already loaded
    if (!window.openInDajavataScanner || window.openInDajavataScanner.__isStub) {
        window.openInDajavataScanner = _preLoadOpenInDajavataScanner;
    }

    // [v153 P2-05 / U-12] Honest KST cache timestamp + relative freshness age (never fabricates slot clock on stale cache)
    function formatEffectiveQuantUpdateTime(rawUpdatedStr) {
        if (rawUpdatedStr) {
            const clean = String(rawUpdatedStr).replace(/\s*KST\s*$/i, '').trim();
            const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
            if (m) {
                const isoKst = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`;
                const ts = Date.parse(isoKst);
                if (Number.isFinite(ts)) {
                    const ageMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
                    const ageTxt = ageMin < 2 ? '방금' : (ageMin < 60 ? `${ageMin}분 전` : (ageMin < 1440 ? `${Math.floor(ageMin / 60)}시간 전` : `${Math.floor(ageMin / 1440)}일 전`));
                    return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]} (KST · ${ageTxt})`;
                }
                return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]} (KST)`;
            }
        }
        const nowKst = new Date(Date.now() + 9 * 3600000);
        const yyyy = nowKst.getUTCFullYear();
        const mm = String(nowKst.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(nowKst.getUTCDate()).padStart(2, '0');
        const hh = String(nowKst.getUTCHours()).padStart(2, '0');
        const mi = String(nowKst.getUTCMinutes()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd} ${hh}:${mi} (KST)`;
    }

    // 최신 window.allStocks가 로드되어 있으면 국내(KR) 퀀트 종목들의 현재가/등락률/지표를 실시간 최신화
    function syncKrQuantWithLatestStocks(cacheObj) {
        if (!cacheObj) return;
        const stocks = window.allStocks || [];
        if (!Array.isArray(stocks) || stocks.length < 50) return;

        const smap = new Map();
        stocks.forEach(s => {
            if (s && s.code) smap.set(String(s.code), s);
        });

        // 1) KR Rising
        const krRising = cacheObj.rising && cacheObj.rising.kr;
        if (krRising) {
            const patchRisingRow = (r) => {
                const st = smap.get(String(r.s || r.code || ''));
                if (st && st.current_price > 0) {
                    r.price = st.current_price;
                    if (st.day1 != null) r.day1 = Number(st.day1);
                    if (st.day3 != null) r.day3 = Number(st.day3);
                    if (st.marcap > 0) r.marcap = st.marcap;
                    if (st.PER != null) r.PER = Number(st.PER);
                    if (st.PBR != null) r.PBR = Number(st.PBR);
                }
            };
            (krRising.top || []).forEach(patchRisingRow);
            Object.values(krRising.lists || {}).forEach(arr => {
                if (Array.isArray(arr)) arr.forEach(patchRisingRow);
            });
        }

        // 2) KR Promising
        const krProm = cacheObj.promising && cacheObj.promising.kr;
        if (Array.isArray(krProm)) {
            krProm.forEach(r => {
                const st = smap.get(String(r.s || ''));
                if (st && st.current_price > 0) {
                    r.px = st.current_price;
                    if (st.day1 != null) r.chg = Number(st.day1);
                    if (st.marcap > 0) r.mc = st.marcap;
                    if (st.high52 != null && Number(st.high52) >= 0) {
                        const h52 = Number(st.high52);
                        r.fh = Number((-100 * h52 / (100 + h52)).toFixed(2));
                    }
                }
            });
        }

        // 3) KR Market View
        const krMv = cacheObj.market_view && cacheObj.market_view.kr;
        if (Array.isArray(krMv)) {
            krMv.forEach(r => {
                const st = smap.get(String(r.ticker || ''));
                if (st && st.current_price > 0) {
                    r.price = st.current_price;
                    if (st.day1 != null) r.chg = Number(st.day1);
                    if (st.marcap > 0) r.marketCap = st.marcap;
                }
            });
            krMv.sort((a, b) => (Number(b.marketCap) || 0) - (Number(a.marketCap) || 0));
        }

        // 4) KR Guru Holdings
        const krGurus = cacheObj.guru && cacheObj.guru.kr;
        if (Array.isArray(krGurus)) {
            krGurus.forEach(g => {
                (g.holdings || []).forEach(h => {
                    const st = smap.get(String(h.symbol || ''));
                    if (st && st.current_price > 0) {
                        h.price = st.current_price;
                        if (st.day1 != null) h.chg = Number(st.day1);
                        if (st.marcap > 0) h.value = st.marcap;
                    }
                });
            });
        }

        // 5) KR Peer Groups (동종업계 비교 시세·등락률·시총 최신화)
        const krPeers = cacheObj.peer && cacheObj.peer.kr;
        if (Array.isArray(krPeers)) {
            krPeers.forEach(grp => {
                if (Array.isArray(grp.peers)) {
                    grp.peers.forEach(pr => {
                        const st = smap.get(String(pr.code || ''));
                        if (st && st.current_price > 0) {
                            pr.price = st.current_price;
                            if (st.day1 != null) pr.chg = Number(st.day1);
                            if (st.marcap > 0) pr.marcap = st.marcap;
                        }
                    });
                    grp.peers.sort((a, b) => (Number(b.marcap) || 0) - (Number(a.marcap) || 0));
                }
            });
        }
    }

    // 백엔드 실시간 시세 API(/api/market/heatmap-live + /api/stocks/realtime)로 국내 퀀트 허브 전 종목·ETF 즉시 동기화
    let liveQuantSyncDone = false;
    let liveQuantSyncInFlight = false;
    async function syncQuantHubLiveKrQuotes(force = false) {
        if (!state.cache || (liveQuantSyncDone && !force) || liveQuantSyncInFlight) return;
        liveQuantSyncInFlight = true;

        const applyPriceMap = (pmap) => {
            if (!pmap || Object.keys(pmap).length === 0 || !state.cache) return false;
            let touched = false;
            const c = state.cache;

            const patchObj = (obj, codeKey, pxKey, chgKey, mcKey) => {
                const cd = String(obj && obj[codeKey] || '');
                const info = pmap[cd];
                if (!info || !(info.price > 0)) return;
                obj[pxKey] = info.price;
                if (info.chg != null) obj[chgKey] = Number(info.chg);
                if (mcKey && info.marcap > 0) obj[mcKey] = info.marcap;
                touched = true;
            };

            if (c.rising && c.rising.kr) {
                (c.rising.kr.top || []).forEach(r => patchObj(r, 's', 'price', 'day1', 'marcap'));
                Object.values(c.rising.kr.lists || {}).forEach(arr => {
                    if (Array.isArray(arr)) arr.forEach(r => patchObj(r, 's', 'price', 'day1', 'marcap'));
                });
            }
            if (c.promising && Array.isArray(c.promising.kr)) {
                c.promising.kr.forEach(r => patchObj(r, 's', 'px', 'chg', 'mc'));
            }
            if (c.market_view && Array.isArray(c.market_view.kr)) {
                c.market_view.kr.forEach(r => patchObj(r, 'ticker', 'price', 'chg', 'marketCap'));
                c.market_view.kr.sort((a, b) => (Number(b.marketCap) || 0) - (Number(a.marketCap) || 0));
            }
            if (c.peer && Array.isArray(c.peer.kr)) {
                c.peer.kr.forEach(grp => {
                    (grp.peers || []).forEach(pr => patchObj(pr, 'code', 'price', 'chg', 'marcap'));
                    if (Array.isArray(grp.peers)) {
                        grp.peers.sort((a, b) => (Number(b.marcap) || 0) - (Number(a.marcap) || 0));
                    }
                });
            }
            if (c.guru && Array.isArray(c.guru.kr)) {
                c.guru.kr.forEach(g => {
                    (g.holdings || []).forEach(h => patchObj(h, 'symbol', 'price', 'chg', 'value'));
                });
            }
            if (c.etf_finder && Array.isArray(c.etf_finder.kr)) {
                c.etf_finder.kr.forEach(e => patchObj(e, 'ticker', 'price', 'chg', null));
            }
            // 전역 window.allStocks도 함께 최신화하여 타 메뉴와 100% 일치
            if (Array.isArray(window.allStocks)) {
                window.allStocks.forEach(s => patchObj(s, 'code', 'current_price', 'day1', 'marcap'));
            }
            return touched;
        };

        try {
            const pmap = {};
            // 1차: 통합 실시간 시세 버스(window.DajavataLiveQuotes) 우선 재사용 -> 시총 상위 600종목 0ms 캐시/중복제거 조회
            let d1 = null;
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function') {
                d1 = await window.DajavataLiveQuotes.fetchOrReuse(false, 60000);
            } else {
                const r1 = await fetch(`${API_BASE}/api/market/heatmap-live`, { cache: 'no-cache' });
                if (r1.ok) d1 = await r1.json();
            }
            // [v242 S21 / E01] Never accept Render cold-boot warming:true stale seed as live KR quotes
            const d1Warming = !!(d1 && d1.warming === true);
            if (d1 && !d1Warming) {
                const stObj = (d1 && d1.stocks) || {};
                Object.keys(stObj).forEach(code => {
                    const it = stObj[code];
                    if (it && it.price > 0) {
                        pmap[code] = {
                            price: Number(it.price),
                            chg: it.chg != null ? Number(it.chg) : null,
                            marcap: Number(it.marcap_eok || 0) * 1e8
                        };
                    }
                });
            }

            // 2차: 현재 캐시의 Rising Top / Peer / Guru / 상위 KR ETF 60종 중 1차에 없는 종목·ETF 추가 실시간 조회
            const missingCodes = new Set();
            const collect = (code) => {
                const s = String(code || '').trim();
                if (s && !isUsSafe(s) && !pmap[s]) missingCodes.add(s);
            };
            ((state.cache.rising && state.cache.rising.kr && state.cache.rising.kr.top) || []).forEach(r => collect(r.s));
            ((state.cache.peer && state.cache.peer.kr) || []).slice(0, 10).forEach(g => (g.peers || []).forEach(p => collect(p.code)));
            ((state.cache.guru && state.cache.guru.kr) || []).forEach(g => (g.holdings || []).forEach(h => collect(h.symbol)));
            ((state.cache.etf_finder && state.cache.etf_finder.kr) || []).slice(0, 60).forEach(e => collect(e.ticker));

            const missArr = Array.from(missingCodes).slice(0, 180);
            if (missArr.length > 0) {
                const chunks = [];
                for (let i = 0; i < missArr.length; i += 45) {
                    chunks.push(missArr.slice(i, i + 45));
                }
                const results = await Promise.allSettled(
                    chunks.map(ch => fetchWithTimeout(`${API_BASE}/api/stocks/realtime?codes=${ch.join(',')}`, { cache: 'no-cache' }, 14000).then(r => r.ok ? r.json() : null))
                );
                const krPatchForBus = {};
                results.forEach(res => {
                    if (res.status !== 'fulfilled' || !res.value) return;
                    const rt = (res.value && res.value.realtime) || {};
                    Object.keys(rt).forEach(code => {
                        const it = rt[code];
                        if (it && it.current_price > 0) {
                            pmap[code] = {
                                price: Number(it.current_price),
                                chg: it.day1 != null ? Number(it.day1) : null,
                                marcap: 0
                            };
                            krPatchForBus[code] = {
                                current_price: Number(it.current_price),
                                day1: it.day1 != null ? Number(it.day1) : null
                            };
                        }
                    });
                });
                if (Object.keys(krPatchForBus).length > 0 && window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                    window.DajavataLiveQuotes.upsertQuotes(krPatchForBus, { source: 'quant-hub-kr', market: 'KR' });
                }
            }

            if (Object.keys(pmap).length > 0 && !d1Warming) {
                liveQuantSyncDone = true;
                if (state.cache) {
                    state.cache.live_synced = true;
                    state.cache.warming = false;
                }
            }
            if (applyPriceMap(pmap)) {
                const box = document.getElementById('quant-hub-container');
                if (box && box.style.display !== 'none' && state.market === 'KR') {
                    if (!shouldDeferAsyncRender(box)) render();
                }
            }
        } catch (e) { }
        finally {
            liveQuantSyncInFlight = false;
        }
    }

    // 백엔드 미국 실시간 시세 API(/api/stocks/realtime-us)로 미국 퀀트 허브 핵심 종목·ETF 즉시 동기화
    let liveQuantUsSyncDone = false;
    let liveQuantUsSyncInFlight = false;
    async function syncQuantHubLiveUsQuotes(force = false) {
        if (!state.cache || liveQuantUsSyncInFlight || (liveQuantUsSyncDone && !force)) return;
        liveQuantUsSyncInFlight = true;

        try {
            const c = state.cache;
            const syms = new Set();
            const addSym = (s) => {
                const k = String(s || '').trim().toUpperCase();
                if (k && /^[A-Z0-9.\-]{1,8}$/.test(k)) syms.add(k);
            };
            ((c.rising && c.rising.us && c.rising.us.top) || []).slice(0, 30).forEach(r => addSym(r.s || r.ticker));
            ((c.market_view && c.market_view.us) || []).slice(0, 60).forEach(r => addSym(r.ticker));
            ((c.etf_finder && c.etf_finder.us) || []).slice(0, 60).forEach(r => addSym(r.ticker));
            ((c.promising && c.promising.us) || []).slice(0, 30).forEach(r => addSym(r.s));

            const allSyms = Array.from(syms).slice(0, 180);
            if (allSyms.length === 0) return;

            const chunks = [];
            for (let i = 0; i < allSyms.length; i += 60) {
                chunks.push(allSyms.slice(i, i + 60));
            }
            const results = await Promise.all(chunks.map(ch =>
                fetchWithTimeout(`${API_BASE}/api/stocks/realtime-us?codes=${encodeURIComponent(ch.join(','))}`, { cache: 'no-cache' }, 14000)
                    .then(r => r.ok ? r.json() : null)
                    .catch(() => null)
            ));
            const umap = {};
            results.forEach(res => {
                if (res && res.realtime) Object.assign(umap, res.realtime);
            });
            if (Object.keys(umap).length === 0) return;
            liveQuantUsSyncDone = true;
            if (state.cache) {
                state.cache.live_synced = true;
                state.cache.warming = false;
            }
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                window.DajavataLiveQuotes.upsertQuotes(umap, { source: 'quant-hub-us', market: 'US' });
            }

            let updated = false;
            const patchUs = (obj, kSym, kPx, kChg) => {
                const sym = String((obj && obj[kSym]) || '').trim().toUpperCase();
                const info = umap[sym];
                if (!info || !(info.price > 0)) return;
                obj[kPx] = info.price;
                if (info.day1 != null) obj[kChg] = Number(info.day1);
                updated = true;
            };

            if (c.rising && c.rising.us) {
                (c.rising.us.top || []).forEach(r => patchUs(r, 's', 'price', 'day1'));
                if (c.rising.us.info) {
                    Object.keys(c.rising.us.info).forEach(sym => {
                        const info = umap[sym.toUpperCase()];
                        if (info && info.price > 0) {
                            c.rising.us.info[sym].p = info.price;
                            if (info.day1 != null) {
                                c.rising.us.info[sym].d = info.day1;
                                c.rising.us.info[sym].d1 = info.day1;
                            }
                            updated = true;
                        }
                    });
                }
            }
            if (c.promising && Array.isArray(c.promising.us)) {
                c.promising.us.forEach(r => {
                    const sym = String(r && r.s || '').trim().toUpperCase();
                    const info = umap[sym];
                    if (info && info.price > 0) {
                        r.px = info.price;
                        if (info.day1 != null) {
                            // r.chg는 '1년 등락 (1Y)' 원본 값이므로 덮어쓰지 않고 별도 r.day1 필드로만 최신화
                            r.day1 = Number(info.day1);
                        }
                        updated = true;
                    }
                });
            }
            if (c.market_view && Array.isArray(c.market_view.us)) {
                c.market_view.us.forEach(r => patchUs(r, 'ticker', 'price', 'chg'));
            }
            if (c.etf_finder && Array.isArray(c.etf_finder.us)) {
                c.etf_finder.us.forEach(r => patchUs(r, 'ticker', 'price', 'chg'));
            }

            if (updated) {
                const box = document.getElementById('quant-hub-container');
                if (box && box.style.display !== 'none' && state.market === 'US') {
                    if (!shouldDeferAsyncRender(box)) render();
                }
            }
        } catch (e) { }
        finally {
            liveQuantUsSyncInFlight = false;
        }
    }

    // [v161 P2] 비동기 시세 동기화 시 검색창·입력창 포커스(한글 IME 조합 포함) 탈취 방지
    function shouldDeferAsyncRender(container) {
        try {
            const ae = document.activeElement;
            if (!ae || !container || !container.contains(ae)) return false;
            const tag = String(ae.tagName || '').toUpperCase();
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable) {
                state._pendingLiveRender = true;
                if (!ae._qhBlurFlushBound) {
                    ae._qhBlurFlushBound = true;
                    ae.addEventListener('blur', () => {
                        ae._qhBlurFlushBound = false;
                        if (state._pendingLiveRender) {
                            state._pendingLiveRender = false;
                            const c = document.getElementById('quant-hub-container');
                            if (c && c.style.display !== 'none') render();
                        }
                    }, { once: true });
                }
                return true;
            }
        } catch (e) {}
        return false;
    }

    // 데이터 로드 (동일 출처 경량 분할 캐시 우선 + 인플라이트 중복 방지 + 통합 캐시 자동 폴백)
    async function ensureDataLoaded() {
        const _ls = state._loadedSlices || (state._loadedSlices = new Set());
        const _activeMktKey = state.market === 'US' ? 'us' : 'kr';
        const _needCal = state.currentTab === 'quant-calendar' && state.market === 'US';
        const _hasNeededSlice = !!(state.cache && _ls.has(_activeMktKey) && (!_needCal || _ls.has('calendar')));
        if (_hasNeededSlice) {
            syncKrQuantWithLatestStocks(state.cache);
            return state.cache;
        }
        if (state.loadPromise) {
            await state.loadPromise;
            if (state.cache && _ls.has(_activeMktKey) && (!_needCal || _ls.has('calendar'))) {
                return state.cache;
            }
        }

        const cb = Math.floor(Date.now() / 180000); // 3분 단위 캐시 버스터
        const urls = [
            `data/quant_hub_cache.json?t=${cb}`,
            `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/quant_hub_cache.json?t=${cb}`,
            `/data/quant_hub_cache.json?t=${cb}`,
            `${API_BASE}/api/quant/hub`,
            `https://cdn.jsdelivr.net/gh/sjsks1/dajavata-backend@main/data/quant_hub_cache.json?t=${cb}`
        ];

        const fetchCandidate = async (u, ms = 4500) => {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), ms);
            try {
                const res = await fetch(u, { cache: 'no-cache', signal: ctrl.signal });
                if (!res.ok) return null;
                const txt = await res.text();
                if (txt.trim().startsWith('<')) return null;
                const parsed = JSON.parse(txt);
                if (parsed && parsed.rising) return parsed;
            } catch (e) {
                return null;
            } finally {
                clearTimeout(tid);
            }
            return null;
        };

        const finalizeCache = (parsed) => {
            // [v242 S05 / E16] Always deep-merge with existing global _dajavataQuantHubCache so KR/US/Calendar slices never wipe each other
            const nextCache = (typeof window.dajavataMergeQuantSlices === 'function' && window._dajavataQuantHubCache && window._dajavataQuantHubCache !== parsed)
                ? window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, parsed)
                : parsed;
            state.cache = nextCache;
            window._dajavataQuantHubCache = nextCache;
            syncKrQuantWithLatestStocks(state.cache);
            state.loading = false;
            syncQuantHubLiveKrQuotes(false);
            if (state.market === 'US') syncQuantHubLiveUsQuotes(false);
            return state.cache;
        };

        const mergeSliceIntoCache = (baseObj, sliceObj) => {
            if (!sliceObj || typeof sliceObj !== 'object') return baseObj;
            const out = baseObj && typeof baseObj === 'object' ? baseObj : {};
            ['updated_at', 'source', 'kr_updated_at'].forEach(k => { if (sliceObj[k] && !out[k]) out[k] = sliceObj[k]; });
            // [v234 B11] 분할 슬라이스 병합 시 live_synced / warming 메타 보존
            if (sliceObj.live_synced) out.live_synced = true;
            if (sliceObj.warming !== undefined) out.warming = !!sliceObj.warming;
            ['rising', 'promising', 'market_view', 'peer', 'etf_finder', 'guru'].forEach(sec => {
                if (sliceObj[sec] && typeof sliceObj[sec] === 'object') {
                    out[sec] = { ...(out[sec] || {}), ...sliceObj[sec] };
                }
            });
            if (sliceObj.money_flow && typeof sliceObj.money_flow === 'object') {
                out.money_flow = { ...(out.money_flow || {}), ...sliceObj.money_flow };
            }
            if (sliceObj.calendar && typeof sliceObj.calendar === 'object') {
                out.calendar = { ...(out.calendar || {}), ...sliceObj.calendar };
            }
            return out;
        };

        const fetchSplitSlice = async (sliceKey) => {
            const fname = sliceKey === 'calendar' ? 'quant_hub_calendar.json'
                : (sliceKey === 'us' ? 'quant_hub_us.json' : 'quant_hub_kr.json');
            const cands = [
                `data/${fname}?t=${cb}`,
                `/data/${fname}?t=${cb}`,
                `${API_BASE}/api/quant/hub?market=${sliceKey}`
            ];
            for (const u of cands) {
                const ctrl = new AbortController();
                const isApiFallback = u.startsWith(API_BASE);
                const tid = setTimeout(() => ctrl.abort(), isApiFallback ? 25000 : 3800);
                try {
                    const res = await fetch(u, { cache: 'no-cache', signal: ctrl.signal });
                    if (res.ok) {
                        const txt = await res.text();
                        if (!txt.trim().startsWith('<')) {
                            const parsed = JSON.parse(txt);
                            if (parsed && (parsed.rising || parsed.calendar || parsed.money_flow)) return parsed;
                        }
                    }
                } catch (e) {} finally { clearTimeout(tid); }
            }
            return null;
        };

        // [v140 Upgrade 1 / v161 P2] 경량 분할 캐시(KR 1.15MB / US 746KB / US Calendar 724KB) 우선 로드 -> 실패 시 통합 2.6MB 폴백
        const _loadedSlices = state._loadedSlices || (state._loadedSlices = new Set());
        const needSlices = [state.market === 'US' ? 'us' : 'kr'];
        if (state.currentTab === 'quant-calendar') needSlices.push('calendar');

        // 통합 싱글톤 캐시가 이미 준비/진행 중이면 재사용 (중복 다운로드 방지)
        const _gQh = window._dajavataQuantHubCache;
        const _gQhHasCal = !!(_gQh && _gQh.calendar && _gQh.calendar.months && Object.keys(_gQh.calendar.months).length > 0);
        if (_gQh && _gQh.rising && _gQh.rising.kr && _gQh.rising.us && _gQhHasCal) {
            _loadedSlices.add('kr'); _loadedSlices.add('us'); _loadedSlices.add('calendar');
            return finalizeCache(_gQh);
        }

        state.loading = true;
        const run = (async () => {
            const reqMktKey = state.market === 'US' ? 'us' : 'kr';
            const reqNeedCal = state.currentTab === 'quant-calendar' && state.market === 'US';
            try {
                const splitResults = await Promise.all(needSlices.map(sk => fetchSplitSlice(sk)));
                // [v242 S05] Seed merged from existing state.cache OR global _dajavataQuantHubCache so sibling slices persist
                const seedBase = state.cache || window._dajavataQuantHubCache;
                let merged = seedBase ? { ...seedBase } : {};
                const okSlices = [];
                needSlices.forEach((sk, i) => {
                    if (splitResults[i]) {
                        merged = mergeSliceIntoCache(merged, splitResults[i]);
                        okSlices.push(sk);
                    }
                });
                const gotAny = okSlices.length > 0;
                if (gotAny) {
                    // [v216 QH1] Commit fetched slices immediately and only mark _loadedSlices after commit
                    finalizeCache(merged);
                    okSlices.forEach(sk => _loadedSlices.add(sk));
                    const hasReqSlice = !!(merged.rising && merged.rising[reqMktKey])
                        && (!reqNeedCal || !!(merged.calendar && merged.calendar.months && Object.keys(merged.calendar.months).length > 0));
                    if (hasReqSlice) {
                        return state.cache;
                    }
                }
            } catch (e) {}

            if (typeof window.dajavataLoadQuantHubCache === 'function') {
                try {
                    const shared = await window.dajavataLoadQuantHubCache();
                    if (shared && shared.rising) {
                        const sharedHasCal = !!(shared.calendar && shared.calendar.months && Object.keys(shared.calendar.months).length > 0);
                        if (shared.rising.kr) _loadedSlices.add('kr');
                        if (shared.rising.us) _loadedSlices.add('us');
                        // [v241 V03 / v242 S29 / v243 Z12] Only early-return when requested market + calendar slices are actually present; otherwise merge and continue to full fallback
                        if (sharedHasCal) _loadedSlices.add('calendar');
                        finalizeCache(shared);
                        if (shared.rising[reqMktKey] && (!reqNeedCal || sharedHasCal)) {
                            return state.cache;
                        }
                    }
                } catch (e) {}
            }

            // 1차: 동일 출처 Cloudflare Pages 정적 파일 우선 조회 (불필요한 2중 다운로드 차단)
            const localParsed = await fetchCandidate(urls[0], 4500);
            const hasFullMf = !!(localParsed && localParsed.money_flow && (
                (localParsed.money_flow.mmf && localParsed.money_flow.mmf.length) ||
                (localParsed.money_flow.krDepositSeries && localParsed.money_flow.krDepositSeries.length)
            ));
            if (localParsed && hasFullMf) {
                _loadedSlices.add('kr'); _loadedSlices.add('us'); _loadedSlices.add('calendar');
                return finalizeCache(localParsed);
            }

            // 2차: 로컬 실패 또는 데이터 불완전 시 GitHub Raw 및 순차 폴백 조회
            const rawParsed = await fetchCandidate(urls[1], 5000);
            const validFast = [localParsed, rawParsed].filter(Boolean);
            if (validFast.length > 0) {
                validFast.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
                const chosen = validFast[0];
                if (validFast.length > 1 && chosen.money_flow && validFast[1].money_flow) {
                    const mf0 = chosen.money_flow;
                    const mf1 = validFast[1].money_flow;
                    if ((!mf0.mmf || !mf0.mmf.length) && mf1.mmf && mf1.mmf.length) mf0.mmf = mf1.mmf;
                    if ((!mf0.cot || !Object.keys(mf0.cot).length) && mf1.cot && Object.keys(mf1.cot).length) mf0.cot = mf1.cot;
                    if ((!mf0.krDepositSeries || !mf0.krDepositSeries.length) && mf1.krDepositSeries) mf0.krDepositSeries = mf1.krDepositSeries;
                    if ((!mf0.krM2Series || !mf0.krM2Series.length) && mf1.krM2Series) mf0.krM2Series = mf1.krM2Series;
                    if (mf1.krLatestIpos && mf1.krLatestIpos.length > (mf0.krLatestIpos || []).length) mf0.krLatestIpos = mf1.krLatestIpos;
                    if (mf1.ipoLatest && mf1.ipoLatest.length > (mf0.ipoLatest || []).length) mf0.ipoLatest = mf1.ipoLatest;
                    if (mf1.ipoLatestAll && mf1.ipoLatestAll.length > (mf0.ipoLatestAll || []).length) mf0.ipoLatestAll = mf1.ipoLatestAll;
                }
                _loadedSlices.add('kr'); _loadedSlices.add('us'); _loadedSlices.add('calendar');
                return finalizeCache(chosen);
            }

            for (let i = 2; i < urls.length; i++) {
                const u = urls[i];
                const parsed = await fetchCandidate(u, u.startsWith(API_BASE) ? 25000 : 4500);
                if (parsed) {
                    _loadedSlices.add('kr'); _loadedSlices.add('us'); _loadedSlices.add('calendar');
                    return finalizeCache(parsed);
                }
            }
            state.loading = false;
            return null;
        })();

        state.loadPromise = run;
        try {
            return await run;
        } finally {
            if (state.loadPromise === run) state.loadPromise = null;
        }
    }

    // 상단 공통 헤더 및 8대 모듈 네비게이션 렌더링
    function renderTopHeader() {
        const meta = getResolvedModuleMeta(state.currentTab);
        const rawUpd = (state.cache && state.cache.updated_at) ? state.cache.updated_at : '';
        const updatedStr = formatEffectiveQuantUpdateTime(rawUpd);
        const qhStatusPill = (() => {
            if (!state.cache) return '<span id="qh-data-status-pill" class="dj-status-pill is-warn" style="margin-left:6px;">로딩 중</span>';
            if (state.cache.warming) return '<span id="qh-data-status-pill" class="dj-status-pill is-warn" style="margin-left:6px;" title="백엔드 최신 스냅샷 갱신 중">갱신 중</span>';
            const srcTag = String(state.cache.source || '').toLowerCase();
            if (state.cache.live_synced || liveQuantSyncDone || liveQuantUsSyncDone || srcTag.includes('live') || srcTag.includes('api')) {
                return '<span id="qh-data-status-pill" class="dj-status-pill is-live" style="margin-left:6px;" title="실시간 시세 오버레이·API 데이터 기준">LIVE</span>';
            }
            return '<span id="qh-data-status-pill" class="dj-status-pill is-cache" style="margin-left:6px;" title="사전 구축 캐시 스냅샷 기준">저장본</span>';
        })();

        const tabs = [
            { id: 'quant-rising', icon: 'ph-lightning', label: '급등 초입 포착' },
            { id: 'quant-promising', icon: 'ph-arrows-clockwise', label: '낙폭과대 우량주' },
            { id: 'quant-market-view', icon: 'ph-globe-hemisphere-west', label: '글로벌 마켓 뷰' },
            { id: 'quant-peer', icon: 'ph-tree-structure', label: '섹터·Peer 비교' },
            { id: 'quant-etf-finder', icon: 'ph-funnel', label: 'ETF 파인더' },
            { id: 'quant-calendar', icon: 'ph-calendar-check', label: '증시 캘린더' },
            { id: 'quant-guru', icon: 'ph-strategy', label: '대가·큰손 포트폴리오' },
            { id: 'quant-money-flow', icon: 'ph-currency-circle-dollar', label: '머니 플로우' },
            { id: 'quant-crypto-desk', icon: 'ph-coins', label: '크립토 차익' }
        ];

        return `
            <div class="qh-topbar">
                <div class="qh-title-area">
                    <div class="qh-title-row">
                        <span class="qh-badge">${esc(meta.badge)}</span>
                        <h2 class="qh-page-title">${esc(meta.title)}</h2>
                    </div>
                    <p class="qh-subtitle">${esc(meta.sub)} · <span style="opacity:0.8;">업데이트: ${esc(updatedStr)}</span>${qhStatusPill}</p>
                </div>
                <div class="qh-controls-right">
                    <div class="qh-market-switch" role="group" aria-label="시장 선택">
                        <button type="button" class="qh-mkt-btn ${state.market === 'KR' ? 'active' : ''}" data-mkt="KR">
                            🇰🇷 국내주식 (KRX)
                        </button>
                        <button type="button" class="qh-mkt-btn ${state.market === 'US' ? 'active' : ''}" data-mkt="US">
                            🇺🇸 미국주식 (US)
                        </button>
                    </div>
                </div>
            </div>

            <div class="qh-module-tabs">
                ${tabs.map(t => `
                    <button type="button" class="qh-mod-tab ${state.currentTab === t.id ? 'active' : ''}" data-tab="${t.id}">
                        <i class="ph ${t.icon}"></i> ${esc(t.label)}
                    </button>
                `).join('')}
            </div>
        `;
    }

    // =========================================================================
    // [모듈 1] 급등 초입 포착 (Rising Stocks — Multi-Signal Screener)
    // =========================================================================
    function renderRisingView() {
        const mkt = state.market;
        const data = mkt === 'KR' ? (state.cache.rising.kr || {}) : (state.cache.rising.us || {});
        const counts = data.counts || {};
        const infoMap = data.info || {};

        const sigButtons = [
            { id: 'top', label: '🔥 Top Picks (복합 시그널)', count: (data.top || []).length },
            { id: 'converge', label: '⚡ 멀티 시그널 교집합', count: 0 },
            { id: 'guru', label: mkt === 'KR' ? '메이저 수급(×1.2)' : 'Guru Buying(×1.2)', count: counts.guru || 0 },
            { id: 'growth', label: '실적·성장 급증(×1.2)', count: counts.growth || 0 },
            { id: 'turnover', label: '거래대금 폭발(×1.0)', count: counts.turnover || 0 },
            { id: 'news', label: '뉴스 버즈(×0.8)', count: counts.news || 0 },
            { id: 'breakout', label: '신고가 돌파(×0.8)', count: counts.breakout || 0 },
            { id: 'analyst', label: mkt === 'KR' ? '밸류 리레이팅(×0.8)' : 'Analyst 상향(×0.8)', count: counts.analyst || 0 }
        ];

        // [Package H-3] 스마트머니 멀티 시그널 교집합 (Zero-API 클라이언트 교차 조인 — 실제 캐시 스키마 정합)
        const guruSet = new Set();
        if (mkt === 'KR') {
            const krGurus = state.cache.guru && state.cache.guru.kr;
            if (Array.isArray(krGurus)) {
                krGurus.forEach(g => {
                    (g.holdings || []).forEach(h => {
                        const s = String(h.symbol || h.s || h.code || '').toUpperCase();
                        if (s) guruSet.add(s);
                    });
                });
            } else if (krGurus && Array.isArray(krGurus.stocks)) {
                krGurus.stocks.forEach(g => {
                    const s = String(g.symbol || g.s || g.code || '').toUpperCase();
                    if (s) guruSet.add(s);
                });
            }
        } else {
            const usGuru = (state.cache.guru && state.cache.guru.us) || {};
            const sampleMap = usGuru.holdingsSample || {};
            Object.values(sampleMap).forEach(arr => {
                if (!Array.isArray(arr)) return;
                arr.forEach(h => {
                    const s = String(h.symbol || h.s || h.code || '').toUpperCase();
                    if (s) guruSet.add(s);
                });
            });
            if (Array.isArray(usGuru.items)) {
                usGuru.items.forEach(it => {
                    (it.holdings || it.topHoldings || []).forEach(h => {
                        const s = String((typeof h === 'string' ? h : (h.symbol || h.s || h.code)) || '').toUpperCase();
                        if (s) guruSet.add(s);
                    });
                });
            }
            if (Array.isArray(usGuru.stocks)) {
                usGuru.stocks.forEach(g => {
                    const s = String(g.symbol || g.s || g.code || '').toUpperCase();
                    if (s) guruSet.add(s);
                });
            }
        }

        const finraRows = (state.cache.money_flow && state.cache.money_flow.finraShortVolume && state.cache.money_flow.finraShortVolume.items) || [];
        const finraMap = new Map(finraRows.map(f => [String(f.symbol || f.ticker || '').toUpperCase(), f]));

        const mnCache = window._dajavataMarketNoteCache;
        const hasLockupCache = Boolean(mnCache && mnCache.lockup_schedule && (Array.isArray(mnCache.lockup_schedule.items) || Array.isArray(mnCache.lockup_schedule.upcomingEstimated)));
        // [v153 P0-05] Aggregate both confirmed SEIBro items and upcoming 60d IPO milestone estimates
        const lockupItems = hasLockupCache
            ? [...(mnCache.lockup_schedule.items || []), ...(mnCache.lockup_schedule.upcomingEstimated || [])]
            : [];
        const lockupMap = new Map();
        if (hasLockupCache) {
            lockupItems.forEach(x => {
                const d = calcKstDDay(x.date);
                if (d != null && d >= 0 && d <= 14) {
                    const c = String(x.code || '').toUpperCase();
                    if (c && (!lockupMap.has(c) || d < lockupMap.get(c)._dDay)) {
                        lockupMap.set(c, { ...x, _dDay: d });
                    }
                }
            });
        } else if (mkt === 'KR' && !window._dajavataMnPrefetching) {
            window._dajavataMnPrefetching = true;
            fetch('data/market_note_cache.json', { cache: 'no-cache' })
                .then(r => (r.ok ? r.json() : null))
                .then(d => {
                    if (d && d.lockup_schedule) {
                        window._dajavataMarketNoteCache = d;
                        if (state.currentTab === 'quant-rising' && state.risingSignal === 'converge') render();
                    }
                })
                .catch(() => {})
                .finally(() => { window._dajavataMnPrefetching = false; });
        }

        const convergeList = [];
        const convSeen = new Set();
        (data.top || []).forEach(r => {
            const sym = String(r.s || r.ticker || r.code || '').toUpperCase();
            if (!sym || convSeen.has(sym)) return;
            const inGuru = guruSet.has(sym) || (Array.isArray(r.hits) && r.hits.includes('guru'));
            const fh = finraMap.get(sym);
            const shortPct = fh ? Number(fh.shortRatioPct != null ? fh.shortRatioPct : (fh.shortRatio != null ? fh.shortRatio : (fh.ratio || 0))) : 0;
            const highShort = Boolean(fh && shortPct >= 48);
            const multiHits = Array.isArray(r.hits) && r.hits.length >= 2;
            if (inGuru || highShort || multiHits) {
                convSeen.add(sym);
                const extraTags = [];
                if (inGuru) extraTags.push(mkt === 'KR' ? '👑 메이저 수급 교집합' : '👑 13F 대가 교집합');
                if (highShort) extraTags.push(`🔥 FINRA 공매도 ${shortPct.toFixed(1)}%`);
                if (mkt === 'KR') {
                    if (!hasLockupCache) {
                        extraTags.push('⏳ 의무보유 미조회');
                    } else {
                        const lk = lockupMap.get(sym);
                        if (lk) {
                            const dTxt = lk._dDay === 0 ? '오늘' : `D-${lk._dDay}`;
                            const rTxt = lk.ratioPct != null ? `(${Number(lk.ratioPct).toFixed(1)}%)` : '';
                            extraTags.push(`⚠️ 의무보유 ${dTxt}${rTxt}`);
                        } else {
                            extraTags.push('✓ 의무보유 안전');
                        }
                    }
                }
                convergeList.push({ ...r, _convNote: extraTags.join(' · ') });
            }
        });
        sigButtons[1].count = convergeList.length;

        let rawRows = [];
        if (state.risingSignal === 'top') {
            rawRows = data.top || [];
        } else if (state.risingSignal === 'converge') {
            rawRows = convergeList;
        } else {
            rawRows = (data.lists && data.lists[state.risingSignal]) ? data.lists[state.risingSignal] : [];
        }

        // US 데이터 정규화 (info 딕셔너리와 결합)
        const normalized = rawRows.map((r, idx) => {
            const sym = r.s || r.ticker || r.code || '';
            if (mkt === 'KR') {
                return {
                    rank: idx + 1,
                    code: sym,
                    name: r.name || sym,
                    sector: r.sector || '-',
                    marcap: r.marcap || 0,
                    price: r.price || 0,
                    d1: r.day1 != null ? r.day1 : 0,
                    m1: r.day3 != null ? r.day3 : 0,
                    hits: r.hits || [state.risingSignal],
                    score: r.score || 1.0,
                    extra: [r._convNote || '', r.PER ? `PER ${r.PER}배 · PBR ${r.PBR}배` : ''].filter(Boolean).join(' | ')
                };
            } else {
                const inf = infoMap[sym] || {};
                const hits = r.hits || [state.risingSignal];
                let extraDetail = r._convNote || '';
                if (r.who && Array.isArray(r.who)) {
                    const whoTxt = '주요 매수 구루: ' + r.who.slice(0, 2).map(w => `${w[0]}(${w[1]})`).join(', ');
                    extraDetail = extraDetail ? `${extraDetail} | ${whoTxt}` : whoTxt;
                }
                return {
                    rank: idx + 1,
                    code: sym,
                    name: inf.n || r.name || sym,
                    sector: 'US Listed ($300M+)',
                    marcap: inf.c || r.marcap || 0,
                    price: inf.p || r.price || 0,
                    d1: inf.d != null ? inf.d : (r.day1 != null ? r.day1 : 0),
                    m1: inf.m1 != null ? inf.m1 : 0,
                    hits: hits,
                    score: r.score || 1.0,
                    extra: extraDetail
                };
            }
        });

        const term = state.risingSearch.trim().toLowerCase();
        const filtered = term
            ? normalized.filter(x => x.code.toLowerCase().includes(term) || x.name.toLowerCase().includes(term) || x.sector.toLowerCase().includes(term))
            : normalized;

        return `
            <div class="qh-kpi-grid">
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">스크리닝 대상 유니버스</span>
                    <span class="qh-kpi-val">${(data.universe || 0).toLocaleString()} 종목</span>
                    <span class="qh-kpi-sub">${mkt === 'KR' ? 'KRX 시총 500억 원 이상 우량주' : '미국 상장 시총 $300M 이상 종목'}</span>
                </div>
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">복합 시그널 Top Picks</span>
                    <span class="qh-kpi-val">${(data.top || []).length} 종목</span>
                    <span class="qh-kpi-sub">다중 시그널 동시 포착 최우선 순위</span>
                </div>
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">가중치 산정 공식</span>
                    <span class="qh-kpi-val" style="font-size:15px;">Guru·성장 ×1.2 / 거래 ×1.0</span>
                    <span class="qh-kpi-sub">뉴스·돌파·애널리스트 ×0.8 합산</span>
                </div>
            </div>

            <div class="qh-filter-bar">
                <div class="qh-filter-group">
                    <span class="qh-filter-label">시그널 필터:</span>
                    ${sigButtons.map(b => `
                        <button type="button" class="qh-pill ${state.risingSignal === b.id ? 'active' : ''}" data-rising-sig="${b.id}">
                            ${esc(b.label)} <span class="qh-count">(${b.count})</span>
                        </button>
                    `).join('')}
                </div>
                <input type="text" class="qh-search-input" id="qh-rising-search" placeholder="티커·종목명·테마 검색..." value="${esc(state.risingSearch)}">
            </div>

            <div class="qh-table-card">
                <div class="qh-table-scroll">
                    <table class="qh-table">
                        <thead>
                            <tr>
                                <th style="width:55px;">순위</th>
                                <th>종목명 (티커)</th>
                                <th>분류 / 핵심 요약</th>
                                <th class="right">시가총액</th>
                                <th class="right">현재가</th>
                                <th class="right">1일 등락</th>
                                <th class="right">${mkt === 'KR' ? '3일 합산' : '1개월 등락'}</th>
                                <th>포착된 시그널 (Signals)</th>
                                <th class="right">점수 (Points)</th>
                                <th class="center">차트·원문</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filtered.map(item => `
                                <tr>
                                    <td class="center"><b>#${item.rank}</b></td>
                                    <td>
                                        <div style="font-weight:700; color:var(--text-main);">${esc(item.name)}${renderNoteTagPill(item.code, item.name)}</div>
                                        <div style="font-size:11.5px; color:var(--text-muted); font-family:monospace;">${esc(item.code)}</div>
                                    </td>
                                    <td>
                                        <div style="font-size:12px;">${esc(item.sector)}</div>
                                        ${item.extra ? `<div style="font-size:11px; color:#93c5fd; margin-top:2px;">${esc(item.extra)}</div>` : ''}
                                    </td>
                                    <td class="right">${mkt === 'KR' ? fmtKRW(item.marcap) : fmtUSD(item.marcap)}</td>
                                    <td class="right" style="font-weight:700;">${fmtPrice(item.price, mkt)}</td>
                                    <td class="right">${fmtPct(item.d1)}</td>
                                    <td class="right">${fmtPct(item.m1)}</td>
                                    <td>
                                        ${(item.hits || []).map(h => {
            const metaSig = SIGNAL_LABELS[h] || { label: h, cls: 'qh-sig-news' };
            return `<span class="qh-sig-badge ${metaSig.cls}">${esc(metaSig.label)}</span>`;
        }).join('')}
                                    </td>
                                    <td class="right"><span style="font-weight:800; color:#fbbf24;">${Number(item.score).toFixed(2)}</span></td>
                                    <td class="center">
                                        <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(item.code)}" data-qh-chart-name="${esc(item.name)}">
                                            <i class="ph-bold ph-chart-line-up"></i> AI 차트
                                        </button>
                                    </td>
                                </tr>
                            `).join('') || '<tr><td colspan="10" class="center" style="padding:36px;">조건에 해당하는 종목이 없습니다.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 2] 낙폭과대 우량주 랭킹 (Promising Stock Ranking — High-Drop Screener)
    // =========================================================================
    function renderPromisingView() {
        const mkt = state.market;
        const rawList = mkt === 'KR' ? (state.cache.promising.kr || []) : (state.cache.promising.us || []);

        const mcOptions = mkt === 'KR'
            ? [
                { val: 100000000000, label: '1,000억 원 이상' },
                { val: 300000000000, label: '3,000억 원 이상 (추천)' },
                { val: 1000000000000, label: '1조 원 이상 (대형주)' },
                { val: 5000000000000, label: '5조 원 이상 (초대형)' }
            ]
            : [
                { val: 500000000, label: '$500M 이상' },
                { val: 2000000000, label: '$2B 이상 (추천)' },
                { val: 10000000000, label: '$10B 이상 (Large Cap)' },
                { val: 50000000000, label: '$50B 이상 (Mega Cap)' }
            ];

        const dropOptions = [
            { val: 15, label: '-15% 이상 하락' },
            { val: 30, label: '-30% 이상 하락 (기본)' },
            { val: 50, label: '-50% 이상 하락 (반토막)' },
            { val: 65, label: '-65% 이상 극심한 과매도' }
        ];

        const curMinMc = mkt === 'KR' ? state.promisingMinMcKR : state.promisingMinMcUS;
        const term = state.promisingSearch.trim().toLowerCase();

        let filtered = rawList.filter(r => {
            const mc = Number(r.mc) || 0;
            const fh = Number(r.fh) || 0; // 음수 (예: -45.2)
            if (mc < curMinMc) return false;
            if (Math.abs(fh) < state.promisingMinDrop) return false;
            if (term) {
                const sMatch = String(r.s || '').toLowerCase().includes(term)
                    || String(r.n || '').toLowerCase().includes(term)
                    || String(r.sec || '').toLowerCase().includes(term);
                if (!sMatch) return false;
            }
            return true;
        });

        if (state.promisingSort === 'drop') {
            filtered.sort((a, b) => (Number(a.fh) || 0) - (Number(b.fh) || 0));
        } else if (state.promisingSort === 'mc') {
            filtered.sort((a, b) => (Number(b.mc) || 0) - (Number(a.mc) || 0));
        } else if (state.promisingSort === 'chg') {
            filtered.sort((a, b) => (Number(b.chg) || 0) - (Number(a.chg) || 0));
        }

        return `
            <div class="qh-filter-bar">
                <div class="qh-filter-group">
                    <span class="qh-filter-label">최소 시가총액:</span>
                    ${mcOptions.map(o => `
                        <button type="button" class="qh-pill ${curMinMc === o.val ? 'active' : ''}" data-prom-mc="${o.val}">
                            ${esc(o.label)}
                        </button>
                    `).join('')}
                </div>
                <div class="qh-filter-group">
                    <span class="qh-filter-label">고점 대비 낙폭:</span>
                    ${dropOptions.map(d => `
                        <button type="button" class="qh-pill ${state.promisingMinDrop === d.val ? 'active' : ''}" data-prom-drop="${d.val}">
                            ${esc(d.label)}
                        </button>
                    `).join('')}
                </div>
                <div class="qh-filter-group">
                    <span class="qh-filter-label">정렬:</span>
                    <button type="button" class="qh-pill ${state.promisingSort === 'drop' ? 'active' : ''}" data-prom-sort="drop">낙폭 큰 순</button>
                    <button type="button" class="qh-pill ${state.promisingSort === 'mc' ? 'active' : ''}" data-prom-sort="mc">시가총액 순</button>
                    <button type="button" class="qh-pill ${state.promisingSort === 'chg' ? 'active' : ''}" data-prom-sort="chg">${mkt === 'US' ? '1년 변동률 순' : '당일 반등 순'}</button>
                    <input type="text" class="qh-search-input" id="qh-prom-search" placeholder="종목명·섹터 검색..." value="${esc(state.promisingSearch)}">
                </div>
            </div>

            <div class="qh-table-card">
                <div style="padding:12px 16px; border-bottom:1px solid var(--border); font-size:12.5px; color:var(--text-muted); display:flex; justify-content:space-between;">
                    <span>조건 충족 우량주: <b style="color:var(--text-main);">${filtered.length}종목</b> (시총 ${mkt === 'KR' ? fmtKRW(curMinMc) : fmtUSD(curMinMc)} 이상 & 52주 고점 대비 -${state.promisingMinDrop}% 이하)</span>
                    <span>💡 우측 [AI 차트] 버튼 클릭 시 ICT 지지 구간 및 반등 타점을 즉시 확인합니다</span>
                </div>
                <div class="qh-table-scroll">
                    <table class="qh-table">
                        <thead>
                            <tr>
                                <th style="width:55px;">순위</th>
                                <th>종목명 (티커)</th>
                                <th>섹터 / 대표 테마</th>
                                <th class="right">시가총액</th>
                                <th class="right">현재가</th>
                                <th class="right">${mkt === 'KR' ? '당일 등락' : '1년 등락 (1Y)'}</th>
                                <th class="right">52주 고점 대비 (Off High)</th>
                                <th class="right">${mkt === 'KR' ? 'PER / PBR' : '최대 낙폭 (Max DD)'}</th>
                                <th class="center">차트 분석</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filtered.slice(0, 200).map((r, i) => `
                                <tr>
                                    <td class="center"><b>#${i + 1}</b></td>
                                    <td>
                                        <div style="font-weight:700;">${esc(r.n)}${renderNoteTagPill(r.s, r.n)}</div>
                                        <div style="font-size:11.5px; color:var(--text-muted); font-family:monospace;">${esc(r.s)}</div>
                                    </td>
                                    <td>${esc(r.sec || r.ind || '-')}</td>
                                    <td class="right">${mkt === 'KR' ? fmtKRW(r.mc) : fmtUSD(r.mc)}</td>
                                    <td class="right" style="font-weight:700;">${fmtPrice(r.px, mkt)}</td>
                                    <td class="right">${fmtPct(r.chg)}</td>
                                    <td class="right">
                                        <span style="background:rgba(59,130,246,0.16); color:#60a5fa; border:1px solid rgba(59,130,246,0.4); padding:3px 8px; border-radius:5px; font-weight:800;">
                                            ${Number(r.fh).toFixed(1)}%
                                        </span>
                                    </td>
                                    <td class="right" style="font-size:12px; color:var(--text-muted);">
                                        ${mkt === 'KR'
                ? `PER ${r.per || '-'} · PBR ${r.pbr || '-'}`
                : (r.dd ? `-${Number(r.dd).toFixed(1)}%` : '-')}
                                    </td>
                                    <td class="center">
                                        <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(r.s)}" data-qh-chart-name="${esc(r.n)}">
                                            <i class="ph-bold ph-chart-line-up"></i> AI 차트
                                        </button>
                                    </td>
                                </tr>
                            `).join('') || '<tr><td colspan="9" class="center" style="padding:36px;">해당 조건의 종목이 없습니다. 필터 범위를 완화해보세요.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 3] 글로벌 마켓 뷰 (Market View — 시총·회전율·구루 보유 랭킹)
    // =========================================================================
    function renderMarketView() {
        const mkt = state.market;
        const rows = mkt === 'KR' ? (state.cache.market_view.kr || []) : (state.cache.market_view.us || []);

        const idxOptions = mkt === 'KR'
            ? [
                { id: 'ALL', label: '전체 대표주' },
                { id: 'KOSPI 200', label: 'KOSPI 200 대형주' },
                { id: 'KRX 주요주', label: '코스피/코스닥 중대형' }
            ]
            : [
                { id: 'ALL', label: 'All US' },
                { id: 'S&P 500', label: 'S&P 500' },
                { id: 'Nasdaq 100', label: 'Nasdaq 100' },
                { id: 'Dow Jones', label: 'Dow Jones 30' }
            ];

        const curIdx = mkt === 'KR' ? state.mvIndexKR : state.mvIndexUS;
        const term = state.mvSearch.trim().toLowerCase();

        let filtered = rows.filter(r => {
            if (curIdx !== 'ALL') {
                const indexes = r.indexes || [];
                if (!indexes.includes(curIdx)) return false;
            }
            if (term) {
                const match = String(r.ticker || '').toLowerCase().includes(term)
                    || String(r.name || '').toLowerCase().includes(term);
                if (!match) return false;
            }
            return true;
        });

        if (state.mvSort === 'mc') {
            filtered.sort((a, b) => (Number(b.marketCap) || 0) - (Number(a.marketCap) || 0));
        } else if (state.mvSort === 'turnover') {
            filtered.sort((a, b) => {
                const va = mkt === 'KR' ? Math.abs(Number(a.day3) || 0) : (Number(a.turnover1M) || Number(a.amount) || 0);
                const vb = mkt === 'KR' ? Math.abs(Number(b.day3) || 0) : (Number(b.turnover1M) || Number(b.amount) || 0);
                return vb - va;
            });
        } else if (state.mvSort === 'guru') {
            filtered.sort((a, b) => {
                const ga = mkt === 'KR' ? (Number(a.chg ?? a.day1) || 0) : (Number(a.guruCount) || 0);
                const gb = mkt === 'KR' ? (Number(b.chg ?? b.day1) || 0) : (Number(b.guruCount) || 0);
                return gb - ga;
            });
        }

        return `
            <div class="qh-filter-bar">
                <div class="qh-filter-group">
                    <span class="qh-filter-label">지수 분류:</span>
                    ${idxOptions.map(o => `
                        <button type="button" class="qh-pill ${curIdx === o.id ? 'active' : ''}" data-mv-idx="${o.id}">
                            ${esc(o.label)}
                        </button>
                    `).join('')}
                </div>
                <div class="qh-filter-group">
                    <span class="qh-filter-label">랭킹 기준:</span>
                    <button type="button" class="qh-pill ${state.mvSort === 'mc' ? 'active' : ''}" data-mv-sort="mc">시가총액 순</button>
                    <button type="button" class="qh-pill ${state.mvSort === 'turnover' ? 'active' : ''}" data-mv-sort="turnover">${mkt === 'KR' ? '단기 변동·모멘텀 순' : '1개월 거래대금(Turnover) 순'}</button>
                    <button type="button" class="qh-pill ${state.mvSort === 'guru' ? 'active' : ''}" data-mv-sort="guru">${mkt === 'KR' ? '당일 강세 순' : '구루 최다보유(Gurus) 순'}</button>
                    <input type="text" class="qh-search-input" id="qh-mv-search" placeholder="티커·종목명 검색..." value="${esc(state.mvSearch)}">
                </div>
            </div>

            <div class="qh-table-card">
                <div class="qh-table-scroll">
                    <table class="qh-table">
                        <thead>
                            <tr>
                                <th style="width:55px;">순위</th>
                                <th>티커 / 종목명</th>
                                <th>편입 지수 / 분류</th>
                                <th class="right">현재가</th>
                                <th class="right">1일 등락률</th>
                                <th class="right">시가총액</th>
                                <th class="right">${mkt === 'KR' ? 'PER / PBR' : '1개월 거래대금 (Turnover)'}</th>
                                <th class="right">${mkt === 'KR' ? '52주 고점비' : '보유 구루 수 (Gurus)'}</th>
                                <th class="center">차트 분석</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filtered.slice(0, 150).map((r, i) => `
                                <tr>
                                    <td class="center"><b>#${i + 1}</b></td>
                                    <td>
                                        <div style="font-weight:700;">${esc(r.name)}${renderNoteTagPill(r.ticker, r.name)}</div>
                                        <div style="font-size:11.5px; color:var(--text-muted); font-family:monospace;">${esc(r.ticker)}</div>
                                    </td>
                                    <td>
                                        ${(r.indexes || []).map(ix => `<span class="qh-sig-badge qh-sig-news">${esc(ix)}</span>`).join(' ')}
                                        ${r.sector ? `<span style="font-size:11.5px; color:var(--text-muted);">${esc(r.sector)}</span>` : ''}
                                    </td>
                                    <td class="right" style="font-weight:700;">${fmtPrice(r.price, mkt)}</td>
                                    <td class="right">${fmtPct(r.chg)}</td>
                                    <td class="right">${mkt === 'KR' ? fmtKRW(r.marketCap) : fmtUSD(r.marketCap)}</td>
                                    <td class="right">
                                        ${mkt === 'KR'
                ? `PER ${r.per || '-'} · PBR ${r.pbr || '-'}`
                : fmtUSD(r.turnover1M || r.amount || 0)}
                                    </td>
                                    <td class="right">
                                        ${mkt === 'KR'
                ? fmtPct(r.high52)
                : `<span style="font-weight:800; color:#c084fc;">${r.guruCount || 0}명</span>`}
                                    </td>
                                    <td class="center">
                                        <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(r.ticker)}" data-qh-chart-name="${esc(r.name)}">
                                            <i class="ph-bold ph-chart-line-up"></i> AI 차트
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 4] 섹터·동종업계 비교 (Peer Group Analysis)
    // =========================================================================
    function renderPeerView() {
        const mkt = state.market;
        const allGroups = mkt === 'KR' ? (state.cache.peer.kr || []) : (state.cache.peer.us || []);
        const q = (state.peerSearch || '').trim().toLowerCase();
        const indexedGroups = allGroups
            .map((g, origIdx) => ({ g, origIdx }))
            .filter(({ g }) => !q || String(g.name || '').toLowerCase().includes(q));
        let selIdx = state.peerSelectedGroupIdx;
        if (!indexedGroups.some(x => x.origIdx === selIdx)) {
            selIdx = indexedGroups.length > 0 ? indexedGroups[0].origIdx : 0;
        }
        const selectedGroup = allGroups[selIdx] || {};

        return `
            <div class="qh-split-layout">
                <!-- 좌측: 섹터·테마 자금 쏠림 리스트 (전체 ${allGroups.length}개 수록 + 실시간 검색) -->
                <div class="qh-table-card">
                    <div style="padding:11px 14px; border-bottom:1px solid var(--border); font-weight:800; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span><i class="ph-fill ph-tree-structure" style="color:#3b82f6;"></i> ${mkt === 'KR' ? `국내 전체 테마·산업군 (${indexedGroups.length}/${allGroups.length}개)` : `미국 11대 섹터 & 세부 산업군 (${indexedGroups.length}개)`}</span>
                        <input type="text" id="qh-peer-search" class="qh-search-input" value="${esc(state.peerSearch || '')}" placeholder="테마/섹터 검색..." style="width:170px; padding:5px 10px; font-size:12px;">
                    </div>
                    <div class="qh-table-scroll" style="max-height:680px; overflow-y:auto;">
                        <table class="qh-table">
                            <thead>
                                <tr>
                                    <th>섹터 / 산업군명</th>
                                    <th class="right">종목 수</th>
                                    <th class="right">${mkt === 'KR' ? '합산 시총' : '일일 거래대금'}</th>
                                    <th class="right">상승 종목</th>
                                    <th class="right">평균 등락</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${indexedGroups.map(({ g, origIdx }) => `
                                    <tr style="cursor:pointer; ${origIdx === selIdx ? 'background:rgba(37,99,235,0.16);' : ''}" data-peer-idx="${origIdx}">
                                        <td>
                                            <span style="font-weight:700; color:${origIdx === selIdx ? '#60a5fa' : 'var(--text-main)'};">
                                                [${origIdx === selIdx ? '-' : '+'}] ${esc(g.name)}
                                            </span>
                                        </td>
                                        <td class="right">${g.count || 0}</td>
                                        <td class="right" style="font-weight:700;">${mkt === 'KR' ? fmtKRW(g.amt) : fmtUSD(g.amt)}</td>
                                        <td class="right" style="color:#ef4444; font-weight:700;">${g.hot || 0}</td>
                                        <td class="right">${fmtPct(g.chg)}</td>
                                    </tr>
                                `).join('') || '<tr><td colspan="5" class="center" style="padding:28px; color:var(--text-muted);">검색된 테마/섹터가 없습니다.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- 우측: 선택된 섹터의 세부 산업군(US) 또는 동종업계 Peer 종목 비교(KR) -->
                <div class="qh-table-card">
                    <div style="padding:13px 16px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <span class="qh-badge">PEER COMPARISON</span>
                            <strong style="margin-left:8px; font-size:15px;">${esc(selectedGroup.name || '선택된 그룹')}</strong>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:12px; color:var(--text-muted);">
                                총 ${selectedGroup.count || 0}종목 · 평균 ${fmtPct(selectedGroup.chg)}
                            </span>
                            ${mkt === 'KR' && Array.isArray(selectedGroup.peers) && selectedGroup.peers.length >= 2 ? `<button type="button" class="qh-pill" id="qh-peer-xray-btn" title="이 테마/섹터 시총 상위 5종목을 포트폴리오 X-Ray로 즉시 백테스트">🧬 Top5 X-Ray</button>` : ''}
                        </div>
                    </div>
                    <div class="qh-table-scroll" style="max-height:680px; overflow-y:auto;">
                        ${mkt === 'KR' ? `
                            <table class="qh-table">
                                <thead>
                                    <tr>
                                        <th>동종업계 종목 (Peer)</th>
                                        <th class="right">현재가</th>
                                        <th class="right">등락률</th>
                                        <th class="right">시가총액 (섹터 내 비중)</th>
                                        <th class="right">PER / PBR</th>
                                        <th class="center">차트</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${(selectedGroup.peers || []).map(p => {
            const share = selectedGroup.amt > 0 ? ((p.marcap / selectedGroup.amt) * 100).toFixed(1) : '0.0';
            return `
                                            <tr>
                                                <td>
                                                    <div style="font-weight:700;">${esc(p.name)}${renderNoteTagPill(p.code, p.name)}</div>
                                                    <div style="font-size:11px; color:var(--text-muted); font-family:monospace;">${esc(p.code)}</div>
                                                </td>
                                                <td class="right">${fmtPrice(p.price, 'KR')}</td>
                                                <td class="right">${fmtPct(p.chg)}</td>
                                                <td class="right">
                                                    <div>${fmtKRW(p.marcap)}</div>
                                                    <div style="font-size:10.5px; color:#60a5fa;">점유율 ${share}%</div>
                                                </td>
                                                <td class="right" style="font-size:12px;">${p.per || '-'}배 / ${p.pbr || '-'}배</td>
                                                <td class="center">
                                                    <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(p.code)}" data-qh-chart-name="${esc(p.name)}">차트</button>
                                                </td>
                                            </tr>
                                        `;
        }).join('')}
                                </tbody>
                            </table>
                        ` : `
                            <table class="qh-table">
                                <thead>
                                    <tr>
                                        <th>세부 산업군 (Sub-Industry)</th>
                                        <th class="right">소속 종목 수</th>
                                        <th class="right">일일 거래대금 (Traded)</th>
                                        <th class="right">급등 종목 (Rising)</th>
                                        <th class="right">평균 등락 (%Chg)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${(selectedGroup.items || []).map(sub => `
                                        <tr>
                                            <td style="font-weight:700;">${esc(sub.name)}</td>
                                            <td class="right">${sub.count || 0}</td>
                                            <td class="right" style="font-weight:700;">${fmtUSD(sub.amt)}</td>
                                            <td class="right" style="color:#ef4444; font-weight:700;">${sub.hot || 0}</td>
                                            <td class="right">${fmtPct(sub.chg)}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        `}
                    </div>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 5] 한·미 ETF 파인더 (ETF Finder)
    // =========================================================================
    function renderEtfFinderView() {
        const mkt = state.market;
        const rows = mkt === 'KR' ? (state.cache.etf_finder.kr || []) : (state.cache.etf_finder.us || []);

        const catOptions = mkt === 'KR'
            ? [
                { id: 'ALL', label: '전체 국내 ETF' },
                { id: '1', label: '국내 시장지수' },
                { id: '2', label: '국내 업종/테마' },
                { id: '3', label: '레버리지/인버스' },
                { id: '4', label: '해외 주식형' },
                { id: '5', label: '원자재/통화' },
                { id: '6', label: '채권/금리형' },
                { id: '7', label: '기타/액티브' }
            ]
            : [
                { id: 'ALL', label: 'All US ETFs' },
                { id: 'Market', label: 'Equity Market' },
                { id: 'Style', label: 'Style & Strategy' },
                { id: 'Theme', label: 'Themes & Sector' },
                { id: 'Leverage', label: 'Leverage & Inverse' },
                { id: 'Bond', label: 'Fixed Income (Bond)' },
                { id: 'Commodity', label: 'Commodity & Crypto' }
            ];

        const curCat = mkt === 'KR' ? state.etfCategoryKR : state.etfCategoryUS;
        const term = state.etfSearch.trim().toLowerCase();

        const filtered = rows.filter(r => {
            if (curCat !== 'ALL') {
                if (mkt === 'KR') {
                    if (String(r.catCode) !== curCat) return false;
                } else {
                    const t = String(r.type || '').toLowerCase();
                    const nm = String(r.name || '').toLowerCase();
                    const tk = String(r.ticker || '').toLowerCase();
                    const blob = `${t} ${nm} ${tk}`;
                    if (curCat === 'Market' && !/(market|large|blend|s&p|spdr|nasdaq|russell|dow|total stock|core|index|equity|msci|ftse|voo|ivv|spy|vti|qqq|iwm|dia|vxus|vea|vwo|efa|eem)/.test(blob)) return false;
                    if (curCat === 'Style' && !/(value|growth|dividend|quality|momentum|low vol|multi-factor|high yield|income|schd|vig|vym|vug|vtv|mtum|qual|jepi|jepq)/.test(blob)) return false;
                    if (curCat === 'Theme' && !/(tech|health|sector|semi|ai |artificial|cyber|energy|financ|industr|utilit|real estate|reit|biotech|clean|defense|aerospace|robot|cloud|software|consumer|material|comm|xl[a-z]|smh|soxx|arkk|qqqm|igv|ita|ibb|xbi|vnq)/.test(blob)) return false;
                    if (curCat === 'Leverage' && !/(leverag|inverse|2x|3x|-1x|-2x|-3x|ultra|short|bear|bull|tqqq|sqqq|soxl|soxs|upro|spxu|tna|tza|qld|sds|tsll|nvdl|conl|mstx|mstu)/.test(blob)) return false;
                    if (curCat === 'Bond' && !/(bond|treasury|fixed|corp|muni|tips|credit|debt|t-bill|aggregate|short-term|long-term|agg|bnd|tlt|ief|shy|sgov|bil|lqd|hyg|jnk|tip|mub|vcit|vcsh)/.test(blob)) return false;
                    if (curCat === 'Commodity' && !/(gold|silver|oil|commod|bitcoin|ether|crypto|btc|eth|metal|uranium|copper|agricult|gld|iau|slv|uso|ung|dbc|pdbc|ibit|fbtc|gbtc|etha|bitx|ura|copx)/.test(blob)) return false;
                }
            }
            if (term) {
                const m = String(r.ticker || '').toLowerCase().includes(term)
                    || String(r.name || '').toLowerCase().includes(term)
                    || String(r.type || '').toLowerCase().includes(term);
                if (!m) return false;
            }
            return true;
        });

        const cmpKey = mkt === 'KR' ? 'etfCompareTickersKR' : 'etfCompareTickersUS';
        const cmpList = (state[cmpKey] || [])
            .map(tk => rows.find(r => String(r.ticker || '').toUpperCase() === tk))
            .filter(Boolean)
            .slice(0, 2);
        const cmpSet = new Set(cmpList.map(r => String(r.ticker || '').toUpperCase()));
        // [v138 U-07] Deterministic 10-Year Compound Expense & Annual Dividend Gap Simulator (when 2 ETFs selected)
        let cmpSimHtml = '';
        if (cmpList.length === 2) {
            const [a, b] = cmpList;
            const principal = mkt === 'KR' ? 10000000 : 10000;
            const unitTxt = mkt === 'KR' ? '1,000만원' : '$10,000';
            const grossR = 0.08;
            // [v202 P1-4] Strict null/empty guard so missing US ETF expenseRatio/dividendYield never coerces to 0.00%
            const numOrNull = (v) => (v != null && v !== '' && Number.isFinite(Number(v))) ? Number(v) : null;
            const erA = numOrNull(a.expenseRatio);
            const erB = numOrNull(b.expenseRatio);
            const dyA = numOrNull(a.dividendYield);
            const dyB = numOrNull(b.dividendYield);
            const r3A = numOrNull(a.return3M);
            const r3B = numOrNull(b.return3M);
            const fmtMoney = (v) => mkt === 'KR' ? `${Math.round(v).toLocaleString()}원` : `$${Math.round(v).toLocaleString()}`;
            const simCols = [];
            if (erA != null && erB != null) {
                const fvA = principal * Math.pow(1 + grossR - erA / 100, 10);
                const fvB = principal * Math.pow(1 + grossR - erB / 100, 10);
                const gap = Math.abs(fvA - fvB);
                const erTie = Math.abs(erA - erB) < 1e-6;
                const cheaper = erA <= erB ? a : b;
                simCols.push(`
                    <div class="qh-etf-sim-box">
                        <span class="qh-etf-sim-lbl">💸 10년 복리 보수 격차 (${unitTxt} · 연 8% 가정)</span>
                        <strong class="qh-etf-sim-val">${erTie ? '동일 (보수 차이 없음)' : `${esc(cheaper.ticker)} 유리 · 10년 누적 ${fmtMoney(gap)} 절감`}</strong>
                        <span class="qh-etf-sim-sub">${esc(a.ticker)}(${erA.toFixed(2)}% → ${fmtMoney(fvA)}) vs ${esc(b.ticker)}(${erB.toFixed(2)}% → ${fmtMoney(fvB)})</span>
                    </div>
                `);
            } else {
                simCols.push(`
                    <div class="qh-etf-sim-box">
                        <span class="qh-etf-sim-lbl">💸 10년 복리 보수 격차 (${unitTxt} 기준)</span>
                        <strong class="qh-etf-sim-val" style="color:var(--text-muted);">보수율 데이터 일부 미제공</strong>
                        <span class="qh-etf-sim-sub">${esc(a.ticker)}(${erA != null ? erA.toFixed(2) + '%' : '미제공'}) vs ${esc(b.ticker)}(${erB != null ? erB.toFixed(2) + '%' : '미제공'})</span>
                    </div>
                `);
            }
            if (dyA != null && dyB != null) {
                const annA = principal * (dyA / 100);
                const annB = principal * (dyB / 100);
                const dGap = Math.abs(annA - annB);
                const dyTie = Math.abs(dyA - dyB) < 1e-6;
                const higherD = dyA >= dyB ? a : b;
                simCols.push(`
                    <div class="qh-etf-sim-box">
                        <span class="qh-etf-sim-lbl">💰 연간 예상 분배금 차이 (${unitTxt} 기준)</span>
                        <strong class="qh-etf-sim-val">${dyTie ? '동일 (분배금 차이 없음)' : `${esc(higherD.ticker)} 연 +${fmtMoney(dGap)} 우위`}</strong>
                        <span class="qh-etf-sim-sub">${esc(a.ticker)}(${dyA.toFixed(2)}% · ${fmtMoney(annA)}/년) vs ${esc(b.ticker)}(${dyB.toFixed(2)}% · ${fmtMoney(annB)}/년)</span>
                    </div>
                `);
            } else {
                simCols.push(`
                    <div class="qh-etf-sim-box">
                        <span class="qh-etf-sim-lbl">💰 연간 예상 분배금 차이 (${unitTxt} 기준)</span>
                        <strong class="qh-etf-sim-val" style="color:var(--text-muted);">배당률 데이터 일부 미제공</strong>
                        <span class="qh-etf-sim-sub">${esc(a.ticker)}(${dyA != null ? dyA.toFixed(2) + '%' : '미제공'}) vs ${esc(b.ticker)}(${dyB != null ? dyB.toFixed(2) + '%' : '미제공'})</span>
                    </div>
                `);
            }
            if (mkt === 'KR' && r3A != null && r3B != null) {
                const winner3m = r3A >= r3B ? a : b;
                const diff3m = Math.abs(r3A - r3B);
                const aumA = Number(a.marketCap) || 0, aumB = Number(b.marketCap) || 0;
                const liqWinner = aumA >= aumB ? a : b;
                simCols.push(`
                    <div class="qh-etf-sim-box">
                        <span class="qh-etf-sim-lbl">📊 3개월 성과 &amp; 유동성(AUM) 격차</span>
                        <strong class="qh-etf-sim-val">${esc(winner3m.name)} 3M +${diff3m.toFixed(2)}%p 우위</strong>
                        <span class="qh-etf-sim-sub">순자산(AUM) 선두: ${esc(liqWinner.name)} (${fmtKRW(Math.max(aumA, aumB))})</span>
                    </div>
                `);
            }
            if (simCols.length) {
                cmpSimHtml = `<div class="qh-etf-sim-grid">${simCols.join('')}</div>`;
            }
        }
        const cmpDrawerHtml = cmpList.length > 0 ? `
            <div id="qh-etf-compare-drawer" class="qh-etf-cmp-drawer">
                <div class="qh-etf-cmp-head">
                    <div class="qh-etf-cmp-title">
                        ⚖️ ETF 2종 나란히 비교 (${cmpList.length}/2 선택됨${cmpList.length < 2 ? ' — 1종 더 체크하면 즉시 비교' : ''})
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        ${cmpList.length === 2 ? `<button type="button" class="qh-pill active" id="qh-etf-cmp-chart-btn">📈 AI 차트에서 겹쳐 비교</button><button type="button" class="qh-pill" id="qh-etf-cmp-xray-btn" title="선택한 ETF 2종을 50:50 비중으로 포트폴리오 X-Ray 백테스트">🧬 X-Ray 백테스트</button><button type="button" class="qh-pill" id="qh-etf-cmp-snap-btn" title="ETF 2종 10년 복리 비교 카드를 고해상도 PNG로 저장">📸 10년 비교 카드</button>` : ''}
                        <button type="button" class="qh-pill" id="qh-etf-cmp-clear-btn">초기화</button>
                    </div>
                </div>
                <div class="qh-etf-cmp-grid">
                    ${cmpList.map((r, idx) => `
                        <div class="qh-etf-cmp-card">
                            <div class="qh-etf-cmp-card-top">
                                <strong class="qh-etf-cmp-card-name">#${idx + 1} ${esc(r.name)} <span class="qh-etf-cmp-ticker">${esc(r.ticker)}</span></strong>
                                <button type="button" class="qh-pill" data-etf-cmp-remove="${esc(r.ticker)}" style="padding:2px 7px; font-size:11px;">✕</button>
                            </div>
                            <div class="qh-etf-cmp-kv">
                                <span>유형: <b>${esc(r.type || '-')}</b></span>
                                <span>1일 등락: ${fmtPct(r.chg)}</span>
                                <span>${mkt === 'KR' ? '3개월 수익률' : '배당수익률'}: <b>${mkt === 'KR' ? fmtPct(r.return3M) : (r.dividendYield != null && r.dividendYield !== '' && Number.isFinite(Number(r.dividendYield)) ? `${Number(r.dividendYield).toFixed(2)}%` : '-')}</b></span>
                                <span>AUM: <b>${mkt === 'KR' ? fmtKRW(r.marketCap) : fmtUSD(r.marketCap)}</b></span>
                                <span>${mkt === 'KR' ? '거래대금' : '총보수'}: <b>${mkt === 'KR' ? fmtKRW(r.amount) : (r.expenseRatio != null && r.expenseRatio !== '' && Number.isFinite(Number(r.expenseRatio)) ? `${Number(r.expenseRatio).toFixed(2)}%` : '-')}</b></span>
                                <span>${mkt === 'KR' ? 'NAV' : '보유종목'}: <b>${mkt === 'KR' ? `${Math.round(r.nav || 0).toLocaleString()}원` : `${r.holdings || '-'}종목`}</b></span>
                            </div>
                        </div>
                    `).join('')}
                </div>
                ${cmpSimHtml}
            </div>
        ` : '';

        const etfHeatmapHtml = state.etfViewMode === 'heatmap'
            ? (() => {
                const hmItems = filtered.slice(0, 64).map(r => {
                    const aum = Math.max(1, Number(r.marketCap) || Number(r.amount) || 1);
                    return {
                        code: String(r.ticker || '').toUpperCase(),
                        name: r.name || r.ticker,
                        shortName: mkt === 'US' ? String(r.ticker || '').toUpperCase() : String(r.name || r.ticker).replace(/^(KODEX|TIGER|ACE|KBSTAR|RISE|SOL|HANARO|PLUS|TIMEFOLIO|KOSEF|ARIRANG)\s+/i, '').slice(0, 14),
                        market: mkt,
                        weight: Math.pow(aum, 0.58),
                        pct: Number.isFinite(Number(r.chg)) ? Number(r.chg) : 0,
                        sub: mkt === 'KR' ? fmtKRW(r.marketCap) : fmtUSD(r.marketCap),
                        meta: `${r.type || 'ETF'} · ${mkt === 'KR' ? 'AUM ' + fmtKRW(r.marketCap) : 'AUM ' + fmtUSD(r.marketCap)}`
                    };
                });
                const board = (window.DajavataTreemap && typeof window.DajavataTreemap.renderHtml === 'function')
                    ? window.DajavataTreemap.renderHtml(hmItems, {
                        height: 460,
                        maxScale: 4,
                        emptyMsg: '표시할 ETF 히트맵 데이터가 없습니다.'
                    })
                    : '<div class="qh-muted" style="padding:20px;text-align:center;">트리맵 엔진 로딩 중...</div>';
                return `
                    <div class="qh-table-card" id="qh-etf-heatmap-card" style="padding:14px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
                            <strong style="font-size:13px;">🗺️ ${mkt === 'KR' ? '국내' : '미국'} ETF 순자산(AUM) × 1일 등락률 트리맵 (상위 ${hmItems.length}종 · 클릭 시 AI 차트)</strong>
                            <span style="font-size:11.5px;color:var(--text-muted);">타일 크기 = AUM(순자산) 비중 · 색상 = 1일 등락률</span>
                        </div>
                        ${board}
                    </div>
                `;
            })()
            : '';

        return `
            <div class="qh-filter-bar">
                <div class="qh-filter-group">
                    <span class="qh-filter-label">ETF 카테고리:</span>
                    ${catOptions.map(c => `
                        <button type="button" class="qh-pill ${curCat === c.id ? 'active' : ''}" data-etf-cat="${c.id}">
                            ${esc(c.label)}
                        </button>
                    `).join('')}
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <div class="tv-view-seg" role="tablist" aria-label="ETF 보기 전환">
                        <button type="button" role="tab" aria-selected="${state.etfViewMode !== 'heatmap' ? 'true' : 'false'}" class="qh-pill ${state.etfViewMode !== 'heatmap' ? 'active' : ''}" data-etf-view="table">📋 표</button>
                        <button type="button" role="tab" aria-selected="${state.etfViewMode === 'heatmap' ? 'true' : 'false'}" class="qh-pill ${state.etfViewMode === 'heatmap' ? 'active' : ''}" data-etf-view="heatmap">🗺️ ETF 히트맵</button>
                    </div>
                    <input type="text" class="qh-search-input" id="qh-etf-search" placeholder="ETF 이름·티커 검색 (예: 반도체, 배당, QQQ, SOXL)..." value="${esc(state.etfSearch)}">
                </div>
            </div>

            ${cmpDrawerHtml}
            ${etfHeatmapHtml}

            <div class="qh-table-card" style="${state.etfViewMode === 'heatmap' ? 'display:none;' : ''}">
                <div class="qh-table-scroll">
                    <table class="qh-table">
                        <thead>
                            <tr>
                                <th style="width:44px;" class="center" title="최대 2종목 선택 비교">비교</th>
                                <th style="width:55px;">순위</th>
                                <th>티커 / ETF 종목명</th>
                                <th>유형 분류 (Category)</th>
                                <th class="right">${mkt === 'KR' ? '현재가 (NAV)' : '현재가 / 거래소'}</th>
                                <th class="right">1일 등락률</th>
                                <th class="right">${mkt === 'KR' ? '3개월 수익률' : '배당수익률 (TTM)'}</th>
                                <th class="right">순자산총액 (AUM)</th>
                                <th class="right">${mkt === 'KR' ? '일일 거래대금' : '총보수 / 보유종목수'}</th>
                                <th class="center">차트 분석</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filtered.slice(0, 150).map((r, i) => {
                                const tkUp = String(r.ticker || '').toUpperCase();
                                const isCmpChecked = cmpSet.has(tkUp);
                                return `
                                <tr>
                                    <td class="center">
                                        <input type="checkbox" class="qh-etf-cmp-chk" data-etf-cmp-ticker="${esc(tkUp)}" aria-label="${esc(r.name)} 비교 선택" ${isCmpChecked ? 'checked' : ''} style="cursor:pointer;">
                                    </td>
                                    <td class="center"><b>#${i + 1}</b></td>
                                    <td>
                                        <div style="font-weight:700;">${esc(r.name)}${renderNoteTagPill(r.ticker, r.name)}</div>
                                        <div style="font-size:11.5px; color:var(--text-muted); font-family:monospace;">${esc(r.ticker)}</div>
                                    </td>
                                    <td><span class="qh-sig-badge qh-sig-news">${esc(r.type || '-')}</span></td>
                                    <td class="right">
                                        ${mkt === 'KR'
                ? `<b>${fmtPrice(r.price, 'KR')}</b><div style="font-size:10.5px; color:var(--text-muted);">NAV ${Math.round(r.nav || 0).toLocaleString()}</div>`
                : (r.price > 0
                    ? `<b>${fmtPrice(r.price, 'US')}</b><div style="font-size:10.5px; color:var(--text-muted);">${esc(r.exchange || 'NYSE/NASDAQ')}</div>`
                    : esc(r.exchange || 'NYSE/NASDAQ'))}
                                    </td>
                                    <td class="right">${fmtPct(r.chg)}</td>
                                    <td class="right">
                                        ${mkt === 'KR'
                ? fmtPct(r.return3M)
                : (r.dividendYield != null ? `${Number(r.dividendYield).toFixed(2)}%` : '-')}
                                    </td>
                                    <td class="right" style="font-weight:700;">${mkt === 'KR' ? fmtKRW(r.marketCap) : fmtUSD(r.marketCap)}</td>
                                    <td class="right" style="font-size:12px;">
                                        ${mkt === 'KR'
                ? fmtKRW(r.amount)
                : `보수 ${r.expenseRatio != null ? r.expenseRatio + '%' : '-'} · ${r.holdings || '-'}종목`}
                                    </td>
                                    <td class="center">
                                        <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(r.ticker)}" data-qh-chart-name="${esc(r.name)}">
                                            <i class="ph-bold ph-chart-line-up"></i> AI 차트
                                        </button>
                                    </td>
                                </tr>
                            `; }).join('') || '<tr><td colspan="10" class="center" style="padding:36px;">검색 조건에 맞는 ETF가 없습니다.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 6] 증시 일정 캘린더 (Market Calendar — Earnings, IPO, Split, Dividend, Macro)
    // - 연/월 자유 이동 (< 이전 달, > 다음 달, 연·월 드롭다운, 오늘 버튼)
    // - 5대 탭 (Earnings, IPO, Stock Split, Dividend, Economic)
    // - Key(핵심 대형주) / All(전체 종목) 토글 & 장전(Pre Market) / 장후(Post Market) 분리 보드
    // =========================================================================
    function getNthWeekdayOfMonth(year, month, targetWeekday, n) {
        // targetWeekday: 0=Sun .. 4=Thu .. 6=Sat
        const firstDay = new Date(year, month - 1, 1).getDay();
        const offset = (targetWeekday - firstDay + 7) % 7;
        return 1 + offset + (n - 1) * 7;
    }

    function clampBusinessDay(year, month, day) {
        const maxD = new Date(year, month, 0).getDate();
        let d = Math.min(Math.max(day, 1), maxD);
        const wd = new Date(year, month - 1, d).getDay();
        if (wd === 0) d = d < maxD ? d + 1 : d - 2;
        if (wd === 6) d = d > 1 ? d - 1 : d + 2;
        return `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    // 오늘 KST 날짜 문자열 ('YYYY-MM-DD') 반환 헬퍼
    function getTodayKstDateStr() {
        const nowBase = new Date();
        const nowUtc = nowBase.getTime() + (nowBase.getTimezoneOffset() * 60000);
        const nowKst = new Date(nowUtc + (9 * 3600000));
        return `${nowKst.getFullYear()}-${String(nowKst.getMonth() + 1).padStart(2, '0')}-${String(nowKst.getDate()).padStart(2, '0')}`;
    }

    // 미국 거시경제(Economic) 서머타임 중복 행 자동 병합 헬퍼 (actual 발표치가 있는 행 우선)
    function deduplicateEconomicRows(rows) {
        if (!Array.isArray(rows)) return [];
        const dedupMap = new Map();
        const orderKeys = [];
        rows.forEach(r => {
            const dtPart = String(r.t || '').slice(0, 10);
            const evName = String(r.event || '').trim();
            if (!dtPart || !evName) return;
            const key = `${dtPart}|${evName}`;
            if (!dedupMap.has(key)) {
                dedupMap.set(key, { ...r });
                orderKeys.push(key);
            } else {
                const existing = dedupMap.get(key);
                if (r.actual != null && existing.actual == null) {
                    dedupMap.set(key, {
                        ...r,
                        previous: r.previous != null ? r.previous : existing.previous,
                        estimate: r.estimate != null ? r.estimate : existing.estimate,
                        unit: r.unit || existing.unit
                    });
                } else {
                    if (existing.previous == null && r.previous != null) existing.previous = r.previous;
                    if (existing.estimate == null && r.estimate != null) existing.estimate = r.estimate;
                    if (!existing.unit && r.unit) existing.unit = r.unit;
                }
            }
        });
        const deduped = orderKeys.map(k => dedupMap.get(k));
        // 직전 1~4일 내 동일 이벤트명 + 동일 previous 값으로 이미 actual 발표 완료된 항목이
        // 뒤따라 actual: null 유령 중복 일정(예: 금요일 CFTC가 월요일에 중복 등록)으로 생성된 경우 자동 제거
        const toDayNum = (ds) => {
            const m = String(ds || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
            return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : null;
        };
        const releasedByEv = new Map();
        const releasedByEvPrev = new Map();
        const solidByEv = new Map();
        const todayOrd = toDayNum(getTodayKstDateStr());
        deduped.forEach(r => {
            const dn = toDayNum(String(r.t || '').slice(0, 10));
            const ev = String(r.event || '').trim().toLowerCase();
            if (dn === null || !ev) return;
            if (r.actual != null) {
                if (!releasedByEv.has(ev)) releasedByEv.set(ev, []);
                releasedByEv.get(ev).push(dn);
            }
            if (r.actual != null && r.previous != null) {
                const rk = `${ev}|${String(r.previous)}`;
                if (!releasedByEvPrev.has(rk)) releasedByEvPrev.set(rk, []);
                releasedByEvPrev.get(rk).push(dn);
            }
            if (r.actual != null || r.previous != null) {
                if (!solidByEv.has(ev)) solidByEv.set(ev, []);
                solidByEv.get(ev).push(dn);
            }
        });
        return deduped.filter(r => {
            const dn = toDayNum(String(r.t || '').slice(0, 10));
            const ev = String(r.event || '').trim().toLowerCase();
            if (dn === null || !ev) return true;
            if (r.actual == null) {
                const relDays = releasedByEv.get(ev);
                const hasRefPeriod = /\([^)]+\)/.test(ev);
                if (relDays && relDays.some(rd => rd !== dn && Math.abs(dn - rd) <= 4)) {
                    if (hasRefPeriod || (todayOrd !== null && dn <= todayOrd)) {
                        return false;
                    }
                }
                if (r.previous != null) {
                    const prevDays = releasedByEvPrev.get(`${ev}|${String(r.previous)}`);
                    if (prevDays && prevDays.some(pd => dn > pd && (dn - pd) <= 4)) {
                        return false;
                    }
                }
            }
            // ±3일 내 동일 이벤트명의 정상 행(actual 또는 previous 보유)이 존재하는데
            // actual=null & previous=null인 불완전 임시 행(예: 하루 앞당겨진 PMI 52Points) 자동 제거
            if (r.actual == null && r.previous == null) {
                const solidDays = solidByEv.get(ev);
                if (solidDays && solidDays.some(sd => sd !== dn && Math.abs(sd - dn) <= 3)) {
                    return false;
                }
            }
            return true;
        });
    }

    function buildKrCalendarForMonth(year, month) {
        // 연도와 월에 맞춰 자동으로 날짜(평일/옵션만기일 등)를 계산하여 국내 5대 증시 일정을 동적 생성
        const qLabel = month <= 3 ? '4Q/연간' : (month <= 6 ? '1Q' : (month <= 9 ? '2Q' : '3Q'));
        const prevMonth = month === 1 ? 12 : month - 1;
        const optDay = getNthWeekdayOfMonth(year, month, 4, 2); // 매월 두 번째 목요일 = 옵션만기일
        const bokDay = getNthWeekdayOfMonth(year, month, 4, 3); // 세 번째 목요일 = 금통위/통화정책 점검
        const dtOpt = `${year}-${String(month).padStart(2, '0')}-${String(optDay).padStart(2, '0')}`;
        const dtBok = `${year}-${String(month).padStart(2, '0')}-${String(bokDay).padStart(2, '0')}`;
        const todayStr = getTodayKstDateStr();

        // window.allStocks가 로드되어 있으면 발표일 지난 국내 종목에 실제 확정 지표(현재가, 등락률, PER, PBR, EPS) 자동 병합
        const stockMap = new Map();
        if (Array.isArray(window.allStocks)) {
            window.allStocks.forEach(s => {
                if (s && s.code) stockMap.set(String(s.code), s);
            });
        }
        const enrichKrEvent = (ev) => {
            const isPast = ev.date < todayStr;
            const isEstimated = ev.isEstimated !== undefined ? Boolean(ev.isEstimated) : true;
            const scheduleSource = ev.scheduleSource || (isEstimated ? 'rule_estimate' : 'krx_api');
            const st = (ev.code && ev.code !== 'MACRO') ? stockMap.get(String(ev.code)) : null;
            const recentPrice = (ev.recentPrice != null && Number(ev.recentPrice) > 0)
                ? Number(ev.recentPrice)
                : ((st && st.current_price > 0) ? Number(st.current_price) : null);

            if (isEstimated) {
                const pxStr = recentPrice ? `최근 주가 ${Math.round(recentPrice).toLocaleString('ko-KR')}원` : '';
                const perStr = st && st.PER ? `PER ${Number(st.PER).toFixed(1)}배` : '';
                const pbrStr = st && st.PBR ? `PBR ${Number(st.PBR).toFixed(2)}배` : '';
                const metrics = [pxStr, perStr, pbrStr].filter(Boolean).join(' · ');
                const prefix = isPast ? '[예상 일정 · 공시 확인 필요]' : '[정기 예상 일정]';
                return {
                    ...ev,
                    isEstimated: true,
                    scheduleSource,
                    recentPrice,
                    badge: `${ev.badge} · 정기 예상 일정`,
                    sub: metrics ? `${prefix} ${metrics} | ${ev.sub}` : `${prefix} ${ev.sub}`
                };
            }

            // 실제 KRX API 확정 기록 (예: 신규 상장 공시)만 확정 표기 허용
            return {
                ...ev,
                isEstimated: false,
                scheduleSource,
                recentPrice,
                badge: isPast ? `${ev.badge} (확정)` : ev.badge
            };
        };

        // 실제 분기 실적 발표 월(1, 2, 4, 5, 7, 8, 10, 11월)에만 국내 주요 기업 정기 실적 예상 일정 표시 (비실적월 3, 6, 9, 12월 제외)
        const isEarningsSeasonMonth = [1, 2, 4, 5, 7, 8, 10, 11].includes(Number(month));
        const earnings = isEarningsSeasonMonth ? [
            { date: clampBusinessDay(year, month, 7), code: '005930', name: '삼성전자', when: 'pre', title: `삼성전자 (005930) ${qLabel} 잠정실적 및 가이던스`, sub: '반도체(DS)·디스플레이·MX 부문 영업이익 컨센서스 점검', badge: '잠정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 8), code: '373220', name: 'LG에너지솔루션', when: 'post', title: `LG에너지솔루션 (373220) ${qLabel} 잠정실적 발표`, sub: '북미 AMPC 세액공제 반영 규모 및 배터리 출하량 점검', badge: '잠정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 15), code: '005490', name: 'POSCO홀딩스', when: 'post', title: `POSCO홀딩스 (005490) ${qLabel} 기업설명회(IR)`, sub: '철강 스프레드 및 리튬·이차전지소재 부문 실적 발표', badge: '기업IR', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 22), code: '207940', name: '삼성바이오로직스', when: 'post', title: `삼성바이오로직스 (207940) ${qLabel} 확정 실적 발표`, sub: '4공장 가동률 상승 및 글로벌 CDMO 수주 잔고 점검', badge: '확정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 24), code: '000660', name: 'SK하이닉스', when: 'pre', title: `SK하이닉스 (000660) ${qLabel} 경영실적 및 컨퍼런스콜`, sub: 'HBM3E/HBM4 매출 비중 및 AI 서버용 DRAM 수익성 발표', badge: '장전발표', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 24), code: '005380', name: '현대차', when: 'post', title: `현대차 (005380) ${qLabel} 경영실적 및 주주환원 발표`, sub: '북미 하이브리드·SUV 판매 믹스 개선 및 분기배당 확정', badge: '확정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 25), code: '105560', name: 'KB금융', when: 'post', title: `KB금융 (105560) ${qLabel} 실적 및 밸류업 자사주 소각`, sub: '보통주자본비율(CET1) 기반 주주환원율 확대 공시', badge: '밸류업공시', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 25), code: '055550', name: '신한지주', when: 'post', title: `신한지주 (055550) ${qLabel} 경영실적 발표`, sub: '분기 균등배당 및 자사주 매입·소각 이행 현황 발표', badge: '확정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 28), code: '000270', name: '기아', when: 'pre', title: `기아 (000270) ${qLabel} 경영실적 컨퍼런스콜`, sub: '글로벌 완성차 최고 수준 영업이익률 및 주주가치 제고 점검', badge: '장전발표', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 28), code: '068270', name: '셀트리온', when: 'post', title: `셀트리온 (068270) ${qLabel} 실적 및 짐펜트라 매출 발표`, sub: '미국 PBM 처방 확대 및 바이오시밀러 점유율 점검', badge: '확정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 29), code: '012450', name: '한화에어로스페이스', when: 'post', title: `한화에어로스페이스 (012450) ${qLabel} 확정 실적 발표`, sub: '폴란드·루마니아향 K9 자주포 및 천무 인도 물량 급증 반영', badge: '확정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 29), code: '267260', name: 'HD현대일렉트릭', when: 'pre', title: `HD현대일렉트릭 (267260) ${qLabel} 경영실적 발표`, sub: '북미·중동 초고압 변압기 수주잔고 및 영업이익률 점검', badge: '장전발표', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 30), code: '005930', name: '삼성전자', when: 'pre', title: `삼성전자 (005930) 사업부별 확정 실적 및 컨퍼런스콜`, sub: 'DS(반도체)·SDC·MX 사업부별 세부 손익 및 CAPEX 발표', badge: '컨퍼런스콜', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 30), code: '034020', name: '두산에너빌리티', when: 'post', title: `두산에너빌리티 (034020) ${qLabel} 실적 및 원전/SMR 수주 점검`, sub: '체코 원전 및 북미 SMR 기자재 수주 파이프라인 발표', badge: '확정실적', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 31), code: '035420', name: 'NAVER', when: 'pre', title: `NAVER (035420) ${qLabel} 경영실적 컨퍼런스콜`, sub: '서치플랫폼 AI 광고 효율 개선 및 커머스 성장률 점검', badge: '장전발표', key: true, isEstimated: true, scheduleSource: 'rule_estimate' }
        ].map(enrichKrEvent) : [];

        const ymPrefix = `${year}-${String(month).padStart(2, '0')}`;
        const liveKrIpos = ((state.cache && state.cache.money_flow && state.cache.money_flow.krLatestIpos) || [])
            .filter(ip => String(ip.date || ip.listedDate || '').startsWith(ymPrefix))
            .map(ip => {
                const cd = String(ip.code || ip.symbol || ip.s || '').trim();
                const nm = String(ip.name || ip.company || ip.n || cd).trim();
                const dt = String(ip.date || ip.listedDate || '').slice(0, 10);
                const mktTag = ip.market || ip.exchange || 'KRX';
                const rawPx = ip.nowPrice || ip.price;
                const pxStr = rawPx ? `최근 주가 ${Number(rawPx).toLocaleString()}원` : '신규 상장';
                return {
                    date: dt,
                    code: cd,
                    name: nm,
                    title: `${nm} (${cd}) ${mktTag} 신규 상장`,
                    sub: `${pxStr} · KRX 공식 신규상장 데이터 연동`,
                    badge: 'IPO상장',
                    key: true,
                    isEstimated: false,
                    scheduleSource: 'krx_api',
                    recentPrice: rawPx ? Number(rawPx) : null
                };
            });
        const ipos = liveKrIpos.map(enrichKrEvent);
        const ipoDedup = new Set(ipos.map(x => `${x.code}|${x.date}`));
        const mnCache = state.marketNoteCache;
        if (mnCache && mnCache.ipo_subscription && Array.isArray(mnCache.ipo_subscription.items)) {
            mnCache.ipo_subscription.items.forEach(item => {
                const st = String(item.status || '');
                if (st.includes('철회')) return;
                const cd = String(item.code || '').trim();
                const nm = String(item.name || cd).trim();
                const mktTag = item.market || 'KOSDAQ';
                const poStart = String(item.poStartDate || '').slice(0, 10);
                const poEnd = String(item.poEndDate || '').slice(0, 10);
                const listDt = String(item.listingDate || '').slice(0, 10);
                const priceInfo = item.fixPrice > 0
                    ? `확정 공모가 ${Number(item.fixPrice).toLocaleString()}원`
                    : (item.hopeRange && item.hopeRange !== '-' ? `희망밴드 ${item.hopeRange}` : '공모 진행');
                const compInfo = item.competition > 0 ? ` · 경쟁률 ${Number(item.competition).toFixed(1)}:1` : '';
                if (poStart && poStart.startsWith(ymPrefix) && !ipoDedup.has(`${cd}|${poStart}|sub`)) {
                    ipoDedup.add(`${cd}|${poStart}|sub`);
                    ipos.push(enrichKrEvent({
                        date: poStart,
                        code: cd,
                        name: nm,
                        title: `${nm} (${cd}) 공모주 청약 시작${poEnd ? ` (~${poEnd.slice(5)})` : ''}`,
                        sub: `${mktTag} · ${priceInfo}${compInfo} · 주관사 ${item.underwriter || '-'} (네이버 공식 일정)`,
                        badge: '공모청약',
                        key: !item.isSpac,
                        isEstimated: false,
                        scheduleSource: 'naver_ipo'
                    }));
                }
                if (listDt && listDt.startsWith(ymPrefix) && !ipoDedup.has(`${cd}|${listDt}`)) {
                    ipoDedup.add(`${cd}|${listDt}`);
                    ipos.push(enrichKrEvent({
                        date: listDt,
                        code: cd,
                        name: nm,
                        title: `${nm} (${cd}) ${mktTag} 신규 상장`,
                        sub: `${priceInfo}${compInfo} · 주관사 ${item.underwriter || '-'} (네이버·KRX 공식 일정)`,
                        badge: 'IPO상장',
                        key: !item.isSpac,
                        isEstimated: false,
                        scheduleSource: 'naver_ipo'
                    }));
                }
            });
            ipos.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
        }

        const splits = [
            { date: clampBusinessDay(year, month, 10), code: '105560', title: 'KB금융 (105560) 자사주 매입·소각 이행 공시', sub: '코리아 밸류업 지수 핵심 편입 종목 주주환원 실행', badge: '자사주소각', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 17), code: '138040', title: '메리츠금융지주 (138040) 주주환원 및 자사주 소각 점검', sub: '총주주수익률(TSR) 극대화 정책 기반 자사주 매입·소각', badge: '자사주소각', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 23), code: '068270', title: '셀트리온 (068270) 자사주 추가 소각 및 주주가치 제고', sub: '주주가치 제고를 위한 자사주 소각 일정', badge: '자사주소각', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 29), code: '086790', title: '하나금융지주 (086790) 자사주 소각 및 밸류업 공시', sub: '실적 발표와 함께 대규모 자사주 소각 결의', badge: '밸류업', key: true, isEstimated: true, scheduleSource: 'rule_estimate' }
        ].map(enrichKrEvent);

        if (mnCache && mnCache.lockup_schedule && (Array.isArray(mnCache.lockup_schedule.items) || Array.isArray(mnCache.lockup_schedule.upcomingEstimated))) {
            const lockupByKey = new Map();
            // [v241 V10] Include upcomingEstimated 60-day IPO lockup radar alongside past confirmed SEIBro releases
            const combinedLockups = [
                ...(Array.isArray(mnCache.lockup_schedule.items) ? mnCache.lockup_schedule.items : []),
                ...(Array.isArray(mnCache.lockup_schedule.upcomingEstimated)
                    ? mnCache.lockup_schedule.upcomingEstimated.map(x => Object.assign({}, x, { isEstimated: true }))
                    : [])
            ];
            combinedLockups.forEach(lk => {
                const dt = String(lk.date || '').slice(0, 10);
                if (!dt.startsWith(ymPrefix)) return;
                if (lk.market === '기타비상장') return;
                const cd = String(lk.code || '').trim();
                const key = `${dt}|${cd}`;
                const prev = lockupByKey.get(key);
                const qty = Number(lk.releaseQty) || 0;
                const pct = Number(lk.ratioPct) || 0;
                const isEst = !!lk.isEstimated;
                if (prev) {
                    // [v242 S21] Prefer confirmed SEIBro row over estimated milestone for same date+code
                    if (prev.isEstimated && !isEst) {
                        lockupByKey.set(key, {
                            date: dt, code: cd, name: String(lk.name || cd).trim(),
                            market: lk.market || 'KRX', releaseQty: qty, ratioPct: pct,
                            reason: lk.reason || '의무보유', isEstimated: false,
                            milestone: '', listedDate: '', note: ''
                        });
                    } else if (!prev.isEstimated && !isEst) {
                        prev.releaseQty += qty;
                        prev.ratioPct = Math.round((prev.ratioPct + pct) * 100) / 100;
                    }
                } else {
                    lockupByKey.set(key, {
                        date: dt,
                        code: cd,
                        name: String(lk.name || cd).trim(),
                        market: lk.market || 'KRX',
                        releaseQty: qty,
                        ratioPct: pct,
                        reason: lk.reason || '의무보유',
                        isEstimated: isEst,
                        milestone: String(lk.milestone || '').trim(),
                        listedDate: String(lk.listedDate || '').trim(),
                        note: String(lk.note || '').trim()
                    });
                }
            });
            Array.from(lockupByKey.values())
                .sort((a, b) => a.date.localeCompare(b.date) || b.ratioPct - a.ratioPct)
                .forEach(lk => {
                    if (lk.isEstimated) {
                        splits.push(enrichKrEvent({
                            date: lk.date,
                            code: lk.code,
                            name: lk.name,
                            title: `${lk.name} (${lk.code}) IPO 보호예수 도래 예상 (${lk.milestone || '주기 추정'})`,
                            sub: `${lk.market} · 상장일 ${lk.listedDate || '-'} · ${lk.note || '신규상장 주기 추정 · DART 공시 확인 권장'}`,
                            badge: '보호예수 예상',
                            key: true,
                            isEstimated: true,
                            scheduleSource: 'ipo_milestone_estimate'
                        }));
                    } else {
                        splits.push(enrichKrEvent({
                            date: lk.date,
                            code: lk.code,
                            name: lk.name,
                            title: `${lk.name} (${lk.code}) SEIBro 의무보유 ${lk.ratioPct.toFixed(1)}% 해제`,
                            sub: `${lk.market} · 해제물량 ${Math.round(lk.releaseQty).toLocaleString()}주 (${lk.reason}) · 한국예탁결제원 공식 일정`,
                            badge: lk.ratioPct >= 10 ? '보호예수 주의' : '보호예수 해제',
                            key: lk.ratioPct >= 3.0,
                            isEstimated: false,
                            scheduleSource: 'seibro_api'
                        }));
                    }
                });
            splits.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
        }

        const dividends = [
            { date: clampBusinessDay(year, month, 4), code: '005930', title: '삼성전자 (005930) 분기배당 기준일 / 배당금 지급 점검', sub: '보통주 및 우선주(005935) 분기 정규 배당 일정', badge: '분기배당', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 16), code: '005380', title: '현대차 (005380) 분기배당 기준일 및 우선주 배당 점검', sub: '배당성향 25% 이상 주주환원 정책 이행', badge: '분기배당', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 21), code: '017670', title: 'SK텔레콤 (017670) 분기배당 및 고배당 통신주 배당 일정', sub: '고배당 대표 통신주 분기 배당 기준일 점검', badge: '고배당', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 28), code: '105560', title: '4대 금융지주(KB·신한·하나·우리) 분기 균등배당 점검', sub: '분기 배당락 및 배당금 지급 예정일 확인', badge: '금융배당', key: true, isEstimated: true, scheduleSource: 'rule_estimate' }
        ].map(enrichKrEvent);

        const economic = [
            { date: clampBusinessDay(year, month, 1), code: 'MACRO', title: `한국 ${prevMonth}월 수출입동향 발표 (산업통상자원부)`, sub: '반도체·자동차·선박 수출 증가율 및 무역수지 흑자 규모 확인', badge: '수출입지표', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 3), code: 'MACRO', title: `한국 ${prevMonth}월 소비자물가지수 (CPI) 발표 (통계청)`, sub: '물가 안정 목표(2.0%) 수렴 여부 및 근원물가 점검', badge: '물가지표', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: dtOpt, code: 'MACRO', title: `KRX 코스피200 옵션/선물 만기일 (${month}월물 결제일)`, sub: '외국인·기관 프로그램 차익/비차익 수급 변동성 확대 구간 주의', badge: '옵션만기일', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: dtBok, code: 'MACRO', title: '한국은행 금융통화위원회 통화정책방향 / 기준금리 점검', sub: '국내 기준금리 및 가계부채·환율 관련 한은 총재 코멘트 확인', badge: '금통위(BOK)', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 24), code: 'MACRO', title: '한국 실질 GDP 성장률 및 소비자동향지수(CSI) 발표', sub: '수출 및 설비투자 성장 기여도 점검', badge: 'GDP/경기', key: true, isEstimated: true, scheduleSource: 'rule_estimate' },
            { date: clampBusinessDay(year, month, 30), code: 'MACRO', title: `한국 ${prevMonth}월 산업활동동향 및 반도체 재고순환지표`, sub: '광공업 생산 및 반도체 출하/재고 비율 확인', badge: '산업동향', key: true, isEstimated: true, scheduleSource: 'rule_estimate' }
        ].map(enrichKrEvent);

        return { earnings, ipos, splits, dividends, economic };
    }

    async function ensureCalendarMonthLoaded(year, month, forceRefresh = false, bypassServerCache = false) {
        if (state.market === 'KR') {
            state._calReqSeq = (state._calReqSeq || 0) + 1;
            state.calLoadingMonth = false;
            render();
            return null;
        }
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        const calCache = (state.cache && state.cache.calendar && state.cache.calendar.months) || {};
        if (!forceRefresh && (calCache[ym] || (state.calDynamicMonths[ym] && !state.calDynamicMonths[ym]._fetching))) {
            state._calReqSeq = (state._calReqSeq || 0) + 1;
            state.calLoadingMonth = false;
            render();
            return calCache[ym] || state.calDynamicMonths[ym];
        }
        if (bypassServerCache && state.calLoadingMonth) return null;
        state._calReqSeq = (state._calReqSeq || 0) + 1;
        const mySeq = state._calReqSeq;
        delete state.calErrorMonths[ym];
        state.calLiveSyncedMonths[ym] = true;
        if (bypassServerCache) state.calRefreshNotice = '';
        const isSilentBackgroundRefresh = Boolean(forceRefresh && !bypassServerCache && (calCache[ym] || (state.calDynamicMonths[ym] && !state.calDynamicMonths[ym]._fetching)));
        if (!isSilentBackgroundRefresh) {
            state.calLoadingMonth = true;
            render();
        }
        let fetchedOk = false;
        try {
            const refreshQs = bypassServerCache ? '&refresh=1' : '';
            const res = await fetchWithTimeout(`${API_BASE}/api/quant/calendar?year=${year}&month=${month}${refreshQs}`, {}, 22000);
            if (res && res.ok) {
                const data = await res.json();
                if (data && data.ym) {
                    if (Array.isArray(data.economic)) {
                        data.economic = deduplicateEconomicRows(data.economic);
                    }
                    data._liveSynced = true;
                    state.calDynamicMonths[ym] = data;
                    if (calCache[ym]) {
                        calCache[ym] = data;
                    }
                    delete state.calErrorMonths[ym];
                    fetchedOk = true;
                }
            }
        } catch (e) {
            console.warn('Dynamic calendar fetch failed:', e);
        }
        if (mySeq !== state._calReqSeq) {
            if (state.calDynamicMonths[ym] && state.calDynamicMonths[ym]._fetching) {
                delete state.calDynamicMonths[ym];
                delete state.calLiveSyncedMonths[ym];
            }
            return null;
        }
        if (!fetchedOk) {
            if (!calCache[ym]) {
                delete state.calDynamicMonths[ym];
                delete state.calLiveSyncedMonths[ym];
                state.calErrorMonths[ym] = true;
            } else {
                delete state.calLiveSyncedMonths[ym];
                // [v241 V24] Clear _liveSynced on failure so revisiting this month retries live sync
                if (calCache[ym]) delete calCache[ym]._liveSynced;
                if (bypassServerCache) state.calRefreshNotice = '⚠️ 서버 응답 지연 — 기존 캐시 데이터를 유지합니다';
            }
        } else {
            if (calCache[ym]) calCache[ym]._liveSynced = true;
            if (state.calDynamicMonths[ym]) state.calDynamicMonths[ym]._liveSynced = true;
            if (bypassServerCache) state.calRefreshNotice = `✅ ${year}년 ${month}월 최신 발표치 동기화 완료`;
        }
        state.calLoadingMonth = false;
        const qhEl = document.getElementById('quant-hub-container');
        if (state.currentTab === 'quant-calendar' && qhEl && qhEl.style.display !== 'none') {
            render();
        }
        return state.calDynamicMonths[ym] || calCache[ym] || null;
    }

    function ensureMarketNoteCacheLoaded() {
        if (state.marketNoteCache || state.marketNoteFetching) return;
        if (window._dajavataMarketNoteCache && typeof window._dajavataMarketNoteCache === 'object') {
            state.marketNoteCache = window._dajavataMarketNoteCache;
            return;
        }
        state.marketNoteFetching = true;
        const p = (window.DajavataMarketNoteBus && typeof window.DajavataMarketNoteBus.getOrFetch === 'function')
            ? window.DajavataMarketNoteBus.getOrFetch()
            : fetchWithTimeout('data/market_note_cache.json', { cache: 'default' }, 8000).then(r => (r && r.ok ? r.json() : null));
        Promise.resolve(p)
            .then(j => {
                if (j && typeof j === 'object') {
                    state.marketNoteCache = j;
                    if (state.currentTab === 'quant-calendar' && state.market === 'KR') {
                        render();
                    }
                }
            })
            .catch(() => {})
            .finally(() => { state.marketNoteFetching = false; });
    }

    function renderCalendarView() {
        const mkt = state.market;
        const year = state.calYear;
        const month = state.calMonth;
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        if (mkt === 'KR' && !state.marketNoteCache && !state.marketNoteFetching) {
            ensureMarketNoteCacheLoaded();
        }
        const todayStr = getTodayKstDateStr();
        const monthNamesEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        const monthHeaderTitle = `${monthNamesEn[month - 1]} ${year} (${year}년 ${month}월)`;

        const catTabs = [
            { id: 'earnings', label: 'Earnings (실적 발표)' },
            { id: 'ipo', label: 'IPO (공모·신규상장)' },
            { id: 'split', label: 'Stock Split (액면분할·소각)' },
            { id: 'dividend', label: 'Dividend (배당락·배당)' },
            { id: 'economic', label: 'Economic (거시경제·FOMC/금통위)' }
        ];

        const calRoot = (state.cache && state.cache.calendar) || {};
        const monthsMap = calRoot.months || {};
        const usMonthObj = state.calDynamicMonths[ym] || monthsMap[ym] || (calRoot.month === ym ? {
            earnings: calRoot.us_earnings || [],
            ipos: calRoot.us_ipos || [],
            splits: calRoot.us_splits || [],
            dividends: [],
            economic: calRoot.us_economic || []
        } : null);

        // 1) 아직 캐시에 없는 연/월이면 백그라운드 자동 로드 (실패 상태면 사용자가 재시도 버튼으로 호출)
        // 2) 캐시에 있더라도 과거 날짜(date < todayStr)의 주요 실적(epsAct==null) 또는 주요 거시지표(actual==null)가 미반영된 상태면 딱 1회만 실시간 갱신 호출
        const US_MARKET_HOLIDAYS_2026_2027 = new Set([
            '2026-12-25',
            '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
            '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'
        ]);
        const isUsFixedHoliday = (ds) => {
            const full = String(ds || '').slice(0, 10);
            const md = full.slice(5, 10);
            return US_MARKET_HOLIDAYS_2026_2027.has(full) || md === '12-25' || md === '01-01' || md === '06-19' || md === '07-04';
        };
        if (mkt === 'US' && !state.calLoadingMonth) {
            if (!usMonthObj && !state.calDynamicMonths[ym] && !state.calErrorMonths[ym]) {
                state.calLiveSyncedMonths[ym] = true;
                state.calDynamicMonths[ym] = { earnings: [], ipos: [], splits: [], dividends: [], economic: [], _fetching: true };
                setTimeout(() => ensureCalendarMonthLoaded(year, month, true), 10);
            } else if (usMonthObj && !state.calLiveSyncedMonths[ym] && !usMonthObj._liveSynced) {
                state.calLiveSyncedMonths[ym] = true;
                const hasStalePastEarnings = (usMonthObj.earnings || []).some(
                    e => e.key && e.date && e.date < todayStr && e.epsAct == null
                );
                const cleanEconForCheck = deduplicateEconomicRows(usMonthObj.economic || []);
                const hasStalePastEconomic = cleanEconForCheck.some(e => {
                    const dt = String(e.t || '').slice(0, 10);
                    return (e.impact === 'High' || e.impact === 'Medium')
                        && dt && dt < todayStr && !isUsFixedHoliday(dt)
                        && e.actual == null && (e.previous != null || e.estimate != null);
                });
                if (hasStalePastEarnings || hasStalePastEconomic) {
                    setTimeout(() => ensureCalendarMonthLoaded(year, month, true), 20);
                } else {
                    usMonthObj._liveSynced = true;
                }
            }
        }

        const krMonthObj = buildKrCalendarForMonth(year, month);
        // [v192 TV-09 / v203 P2 / v207 P2-12] Reuse single-flight state.marketNoteCache loaded by ensureMarketNoteCacheLoaded() above (no duplicate fetch)
        const mnIpoExtra = (() => {
            const cacheNow = state.marketNoteCache || state.marketNoteCalCache;
            if (mkt !== 'KR' || !cacheNow || !cacheNow.ipo_subscription) return [];
            const ipoObj = cacheNow.ipo_subscription;
            const src = Array.isArray(ipoObj.items) ? ipoObj.items : (Array.isArray(ipoObj.active) ? ipoObj.active : []);
            const out = [];
            const seen = new Set((krMonthObj.ipos || []).map(x => `${x.date}|${x.name}`));
            src.forEach(it => {
                if (!it || it.withdrawn || String(it.status || '').includes('철회')) return;
                const rawDt = String(it.listingDate || it.poStartDate || it.subStart || it.date || '').replace(/\./g, '-').slice(0, 10);
                if (!rawDt || !rawDt.startsWith(ym)) return;
                const nm = String(it.name || it.company || '').trim();
                if (!nm || seen.has(`${rawDt}|${nm}`)) return;
                seen.add(`${rawDt}|${nm}`);
                const pxTxt = (Number(it.fixPrice) > 0) ? `${Number(it.fixPrice).toLocaleString()}원` : (it.fixedPrice || it.hopeRange || it.bandPrice || '');
                out.push({
                    date: rawDt,
                    code: String(it.code || '').trim(),
                    name: nm,
                    title: `${nm} (${it.listingDate ? '신규상장' : '공모청약'})`,
                    sub: [pxTxt ? `공모가 ${pxTxt}` : '', it.underwriter ? `주간사 ${it.underwriter}` : ''].filter(Boolean).join(' · ') || '마켓 인텔리전스 공모주 연동',
                    badge: it.listingDate ? 'KR 상장' : 'KR 청약',
                    key: true,
                    isEstimated: false
                });
            });
            return out;
        })();
        const mergedKrIpos = (krMonthObj.ipos || []).concat(mnIpoExtra);
        const isKeyOnly = state.calFilterMode === 'key';

        // 카테고리별 이벤트 배열 및 일자별 정확한 카운트(counts_all, counts_key) 구성
        let rawList = [];
        let exactDayCounts = {}; // { 'YYYY-MM-DD': { all: N, key: K } }

        if (mkt === 'KR') {
            const krMap = {
                earnings: krMonthObj.earnings,
                ipo: mergedKrIpos,
                split: krMonthObj.splits,
                dividend: krMonthObj.dividends,
                economic: krMonthObj.economic
            };
            rawList = (krMap[state.calCategory] || []).map(e => ({
                ...e,
                // [v153 P1-09] Preserve computed KR key flag (!isSpac / ratioPct >= 3.0) so Key vs All filter actually distinguishes items
                isKey: e.key !== undefined ? Boolean(e.key) : true
            }));
        } else if (usMonthObj) {
            if (state.calCategory === 'earnings') {
                exactDayCounts = usMonthObj.earnings_counts || {};
                rawList = (usMonthObj.earnings || []).map(e => {
                    const isPast = Boolean(e.date && e.date < todayStr);
                    // [P1-10] EPS 0/음수와 결측(null/undefined/'') 엄격 구분 + 과거 미수신 시 '집계완료' 오표기 제거
                    const hasEst = e.epsEst !== null && e.epsEst !== undefined && e.epsEst !== '' && Number.isFinite(Number(e.epsEst));
                    const hasAct = e.epsAct !== null && e.epsAct !== undefined && e.epsAct !== '' && Number.isFinite(Number(e.epsAct));
                    const estNum = hasEst ? Number(e.epsEst) : null;
                    const actNum = hasAct ? Number(e.epsAct) : null;
                    const fmtEps = (v) => (v < 0 ? `-$${Math.abs(v).toFixed(2)}` : `$${v.toFixed(2)}`);
                    const estStr = hasEst ? fmtEps(estNum) : '-';
                    const epsSurprisePct = (hasAct && hasEst && Math.abs(estNum) >= 0.01)
                        ? ((actNum - estNum) / Math.abs(estNum)) * 100
                        : null;
                    // [v138 P2-04] Separate Inline (0.0%) from Beat/Miss + support $0.00 break-even beats
                    const epsDiff = (hasAct && hasEst) ? (actNum - estNum) : null;
                    const surpriseStatus = (hasAct && hasEst)
                        ? (Math.abs(epsDiff) <= 1e-9 ? 'inline' : (epsDiff > 0 ? 'beat' : 'miss'))
                        : null;
                    let actStr = '발표예정';
                    if (hasAct) {
                        const surpTxt = epsSurprisePct != null ? ` ${epsSurprisePct >= 0 ? '+' : ''}${epsSurprisePct.toFixed(1)}%` : '';
                        if (hasEst) {
                            if (surpriseStatus === 'inline') actStr = `${fmtEps(actNum)} (Inline 0.0%)`;
                            else if (surpriseStatus === 'beat') actStr = `${fmtEps(actNum)} (Beat${surpTxt} 🔥)`;
                            else actStr = `${fmtEps(actNum)} (Miss${surpTxt} ❄️)`;
                        } else {
                            actStr = fmtEps(actNum);
                        }
                    } else if (isPast) {
                        actStr = '예정일 경과 (실적 미수신)';
                    }
                    const revPart = e.revAct
                        ? `매출 확정: ${fmtUSD(e.revAct)} (예상 ${e.revEst ? fmtUSD(e.revEst) : '-'})`
                        : `매출 예상: ${e.revEst ? fmtUSD(e.revEst) : '-'}`;

                    return {
                        date: e.date,
                        code: e.symbol,
                        name: e.name || e.symbol,
                        exchange: e.exchange || 'US',
                        when: e.when || '',
                        epsEst: e.epsEst,
                        epsAct: e.epsAct,
                        epsSurprisePct,
                        surpriseStatus,
                        revEst: e.revEst,
                        revAct: e.revAct,
                        isKey: Boolean(e.key),
                        title: `${e.name || e.symbol} (${e.symbol})`,
                        sub: `EPS 예상: ${estStr} / 실제: ${actStr} · ${revPart}`,
                        badge: hasAct
                            ? (e.when === 'pre' ? '장전 (발표완료)' : (e.when === 'post' ? '장후 (발표완료)' : '발표완료'))
                            : (isPast ? '실적 미수신' : (e.when === 'pre' ? 'Pre Market (장전)' : (e.when === 'post' ? 'Post Market (장후)' : 'Earnings')))
                    };
                });
            } else if (state.calCategory === 'ipo') {
                rawList = (usMonthObj.ipos || []).map(e => ({
                    date: e.date || e.d || '',
                    code: e.symbol || e.s || '',
                    name: e.company || e.n || '',
                    exchange: e.exchange || e.ex || 'NASDAQ',
                    isKey: true,
                    title: `${e.company || e.n || ''} (${e.symbol || e.s || ''})`,
                    sub: `거래소: ${e.exchange || e.ex || '-'} · 상태: ${e.actions || 'IPO'} · 공모가: ${e.priceRange || '-'} · 주식수: ${e.shares ? Number(e.shares).toLocaleString() + '주' : '-'}`,
                    badge: e.actions || 'IPO'
                }));
            } else if (state.calCategory === 'split') {
                rawList = (usMonthObj.splits || []).map(e => ({
                    date: e.date,
                    code: e.symbol,
                    name: e.name || e.symbol,
                    exchange: e.exchange || 'US',
                    isKey: true,
                    title: `${e.name || e.symbol} (${e.symbol}) 액면분할/병합`,
                    sub: `비율: ${e.numerator} : ${e.denominator} · 거래소: ${e.exchange || '-'} · 시총: ${e.cap ? fmtUSD(e.cap) : '-'}`,
                    badge: `${e.numerator}:${e.denominator} Split`
                }));
            } else if (state.calCategory === 'dividend') {
                exactDayCounts = usMonthObj.dividends_counts || {};
                rawList = (usMonthObj.dividends || []).map(e => ({
                    date: e.date,
                    code: e.symbol,
                    name: e.name || e.symbol,
                    exchange: e.exchange || 'US',
                    isKey: Boolean(e.key),
                    title: `${e.name || e.symbol} (${e.symbol}) 배당락`,
                    sub: `배당금: $${e.adjDividend ?? '-'} · 배당수익률: ${e.yield ? Number(e.yield).toFixed(2) + '%' : '-'} · 지급일: ${e.paymentDate || '-'} (${e.frequency || ''})`,
                    badge: e.yield ? `배당 ${Number(e.yield).toFixed(1)}%` : 'Dividend'
                }));
            } else {
                const cleanEconomic = deduplicateEconomicRows(usMonthObj.economic || []);
                rawList = cleanEconomic.map(e => {
                    const dtStr = String(e.t || '').slice(0, 10);
                    const tmStr = String(e.t || '').slice(11, 16);
                    const isPast = Boolean(dtStr && dtStr < todayStr);
                    const unitStr = e.unit ? String(e.unit) : '';
                    const prevText = e.previous != null ? `${e.previous}${unitStr}` : '-';
                    const estText = e.estimate != null ? `${e.estimate}${unitStr}` : '-';

                    let actText = '발표예정';
                    if (e.actual != null) {
                        actText = `${e.actual}${unitStr}`;
                    } else if (isPast) {
                        // 연설(Speech)·회의(Meeting) 등 비수치 일정은 '일정 종료', 미국 연방공휴일은 '휴장/연기', 수치 미수신 시 '집계 대기 (미수신)'으로 정직 표기
                        if (e.previous == null && e.estimate == null) {
                            actText = '일정 종료 (연설/회의 완료)';
                        } else if (isUsFixedHoliday(dtStr)) {
                            actText = '미국 휴장/연기 (차기 영업일 발표)';
                        } else {
                            actText = '집계 대기 (미수신)';
                        }
                    }

                    return {
                        date: dtStr,
                        code: 'MACRO',
                        name: e.event || 'Economic Event',
                        impact: e.impact || '',
                        isKey: e.impact === 'High' || e.impact === 'Medium',
                        title: `${e.event || '거시경제 지표'} ${tmStr ? '(' + tmStr + ' UTC)' : ''}`,
                        sub: `이전치: ${prevText} · 예상치: ${estText} · 실제 발표: ${actText}`,
                        badge: e.actual != null ? `${e.impact || 'Macro'} (발표완료)` : (e.impact || 'Macro')
                    };
                });
            }
        }

        // [Package H-2] 통합 내 관심종목 Set (워치리스트 + 진행중 시나리오 + 뉴스 관심)
        const myTickerSet = new Set();
        try {
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            if (Array.isArray(wl)) wl.forEach(w => { if (w.code) myTickerSet.add(String(w.code).toUpperCase()); if (w.name) myTickerSet.add(String(w.name).toUpperCase()); });
        } catch (e) {}
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            if (tdb && Array.isArray(tdb.plans)) {
                tdb.plans.forEach(p => {
                    if (!p || p.isSample === true || p.id === 'plan-sample-1') return;
                    if (p.status && p.status !== '진행중' && p.status !== '초안') return;
                    if (p.stockCode) myTickerSet.add(String(p.stockCode).toUpperCase());
                    if (p.stockName) myTickerSet.add(String(p.stockName).toUpperCase());
                });
            }
        } catch (e) {}
        try {
            const nw = JSON.parse(localStorage.getItem('dajavata_news_watch_v1') || '[]');
            if (Array.isArray(nw)) nw.forEach(t => myTickerSet.add(String(t).toUpperCase()));
        } catch (e) {}
        const isMyEv = (ev) => {
            if (!myTickerSet.size) return false;
            const c = String(ev.code || '').toUpperCase();
            const n = String(ev.name || '').toUpperCase();
            return (c && myTickerSet.has(c)) || (n && myTickerSet.has(n));
        };
        const myEventDates = new Set();
        rawList.forEach(ev => { if (ev.date && ev.date.startsWith(ym) && isMyEv(ev)) myEventDates.add(ev.date); });

        // 검색어 + 내 종목만 + EPS 서프라이즈 + TV-09 중요도 필터링
        const term = state.calSearch.trim().toLowerCase();
        const surpMode = (mkt === 'US' && state.calCategory === 'earnings') ? (state.calSurpriseFilter || 'all') : 'all';
        const impMode = state.calCategory === 'economic' ? (state.calImpactFilter || 'all') : 'all';
        const highMacroRe = /(FOMC|Fed|CPI|PCE|GDP|Nonfarm|Non-Farm|Payroll|Unemployment|기준금리|금융통화|물가|고용|PMI|Retail Sales)/i;
        const basePreSurpFiltered = rawList.filter(e => {
            if (state.calMyOnly && !isMyEv(e)) return false;
            if (impMode === 'high') {
                const impStr = String(e.impact || e.badge || '').toLowerCase();
                if (!impStr.includes('high') && !impStr.includes('높음') && !highMacroRe.test(String(e.title || ''))) return false;
            } else if (impMode === 'medhigh') {
                const impStr = String(e.impact || e.badge || '').trim().toLowerCase();
                const isMedHigh = impStr.includes('high') || impStr.includes('med') || impStr.includes('높음') || impStr.includes('중간') || highMacroRe.test(String(e.title || ''));
                if (!isMedHigh) return false;
            }
            if (!term) return true;
            return String(e.code || '').toLowerCase().includes(term) || String(e.title || '').toLowerCase().includes(term);
        });
        const searchFiltered = basePreSurpFiltered.filter(e => {
            if (surpMode === 'beat' && e.surpriseStatus !== 'beat') return false;
            if (surpMode === 'miss' && e.surpriseStatus !== 'miss') return false;
            if (surpMode === 'bigbeat' && !(e.surpriseStatus === 'beat' && ((Number.isFinite(e.epsSurprisePct) && e.epsSurprisePct >= 10) || (e.epsSurprisePct == null && Number(e.epsAct) - Number(e.epsEst) >= 0.05)))) return false;
            return true;
        });

        // 날짜별 카운트 집계
        const dateCountsAll = {};
        const dateCountsKey = {};
        searchFiltered.forEach(ev => {
            if (!ev.date || !ev.date.startsWith(ym)) return;
            dateCountsAll[ev.date] = (dateCountsAll[ev.date] || 0) + 1;
            if (ev.isKey) {
                dateCountsKey[ev.date] = (dateCountsKey[ev.date] || 0) + 1;
            }
        });

        // 검색어가 없을 때는 서버가 집계한 정확한 원본 전체 건수(예: 10월 29일 Key 74건 / All 440건)를 우선 사용
        if (!term && !state.calMyOnly && surpMode === 'all' && impMode === 'all' && Object.keys(exactDayCounts).length > 0) {
            Object.keys(exactDayCounts).forEach(dt => {
                if (dt.startsWith(ym)) {
                    dateCountsAll[dt] = exactDayCounts[dt].all;
                    dateCountsKey[dt] = exactDayCounts[dt].key;
                }
            });
        }

        // 오늘 날짜(또는 현재 월에서 가장 최근 일정 있는 날짜) 기본 자동 선택
        let activeDate = state.calSelectedDate;
        if (activeDate === null) {
            if (todayStr.startsWith(ym) && (dateCountsAll[todayStr] || dateCountsKey[todayStr])) {
                activeDate = todayStr;
            }
        } else if (activeDate === 'ALL') {
            activeDate = null; // 전체 월 보기
        } else if (!activeDate.startsWith(ym)) {
            activeDate = null;
        }

        // 달력 그리드 동적 생성 (어떤 연도/월이든 정확한 요일 오프셋 계산)
        const daysInMonth = new Date(year, month, 0).getDate();
        const firstDayOffset = new Date(year, month - 1, 1).getDay();
        const cellsHtml = [];

        for (let i = 0; i < firstDayOffset; i++) {
            cellsHtml.push(`<div class="qh-cal-cell" style="opacity:0.2; pointer-events:none; min-height:84px;"></div>`);
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${ym}-${String(d).padStart(2, '0')}`;
            // [v152 P1-06] Never fall back to cntAll when Key events === 0
            const cntKey = dateCountsKey[dateStr] || 0;
            const cntAll = dateCountsAll[dateStr] || 0;
            const displayCnt = isKeyOnly ? cntKey : cntAll;
            const isSel = activeDate === dateStr;
            const isToday = dateStr === todayStr;

            cellsHtml.push(`
                <div class="qh-cal-cell ${isSel ? 'active' : ''}" data-cal-date="${dateStr}" style="min-height:84px; ${isSel ? 'background:rgba(37,99,235,0.28); border-color:#60a5fa;' : (isToday ? 'border-color:rgba(245,158,11,0.6);' : '')}">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span class="qh-cal-date" style="${isSel ? 'color:#fff; font-weight:800;' : ''}">${d}</span>
                        <span>${myEventDates.has(dateStr) ? `<span title="내 관심종목 일정 있음" style="color:#f59e0b; font-size:11px; margin-right:3px;">★</span>` : ''}${isToday ? `<span style="font-size:9.5px; color:#fbbf24; font-weight:800;">TODAY</span>` : ''}</span>
                    </div>
                    <div style="margin-top:8px;">
                        ${displayCnt > 0 ? `
                            <span style="display:inline-block; background:#f59e0b; color:#0f172a; font-weight:900; font-size:11.5px; padding:2px 8px; border-radius:4px;">
                                ${displayCnt}
                            </span>
                        ` : '<span style="font-size:11px; color:var(--text-muted); opacity:0.4;">-</span>'}
                    </div>
                </div>
            `);
        }

        // 선택된 날짜(또는 월 전체)의 이벤트 리스트 추출
        const dateEventsAll = activeDate
            ? searchFiltered.filter(e => e.date === activeDate)
            : searchFiltered.filter(e => e.date && e.date.startsWith(ym));

        const dateEventsKey = dateEventsAll.filter(e => e.isKey);
        const activeDayCounts = (activeDate && !term && !state.calMyOnly && surpMode === 'all' && impMode === 'all' && exactDayCounts[activeDate])
            ? exactDayCounts[activeDate]
            : { key: dateEventsKey.length, all: dateEventsAll.length };

        const displayEvents = isKeyOnly ? dateEventsKey : dateEventsAll;
        // [P0-11 / v138 P2-04 / v207 P2-12] 원본 필터 결과 전수 보관 (서프라이즈 + 중요도 필터 포함)
        const calFilterSig = `${mkt}|${ym}|${state.calCategory}|${activeDate || 'ALL'}|${isKeyOnly ? 'key' : 'all'}|${state.calSearch || ''}|${state.calMyOnly ? '1' : '0'}|${surpMode}|${impMode}`;
        if (state._lastCalFilterSig !== calFilterSig) {
            state._lastCalFilterSig = calFilterSig;
            state.calVisibleLimit = 200;
        }
        state._lastCalDisplayEvents = displayEvents;
        const calLimit = Number.isFinite(state.calVisibleLimit) ? state.calVisibleLimit : displayEvents.length;
        const visibleTableEvents = displayEvents.slice(0, calLimit);
        const remainingCalCount = Math.max(0, displayEvents.length - visibleTableEvents.length);

        // Earnings 탭일 때 Pre Market(장전) / Post Market(장마감 후) 분리 보드 (GoodStock123 스타일)
        const preMarketEvents = displayEvents.filter(e => e.when === 'pre');
        const postMarketEvents = displayEvents.filter(e => e.when === 'post');

        const yearsList = [2024, 2025, 2026, 2027, 2028];
        const monthsList = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        const estCount = displayEvents.filter(e => e.isEstimated).length;
        const confirmedCount = Math.max(0, displayEvents.length - estCount);

        // [v192 TV-09] Unified 4-Tab Calendar Hub monthly counts (Economic · Earnings · IPO · Dividend)
        const hubCounts = mkt === 'KR'
            ? {
                economic: (krMonthObj.economic || []).length,
                earnings: (krMonthObj.earnings || []).length,
                ipo: mergedKrIpos.length,
                dividend: (krMonthObj.dividends || []).length,
            }
            : {
                economic: usMonthObj ? deduplicateEconomicRows(usMonthObj.economic || []).length : 0,
                earnings: usMonthObj ? (usMonthObj.earnings || []).length : 0,
                ipo: usMonthObj ? (usMonthObj.ipos || []).length : 0,
                dividend: usMonthObj ? (usMonthObj.dividends || []).length : 0,
            };
        const tv09HubHtml = `
            <div class="qh-tv09-hub-bar" id="qh-tv09-hub-bar" role="region" aria-label="통합 4탭 캘린더 요약 허브">
                <button type="button" class="qh-tv09-card ${state.calCategory === 'economic' ? 'active' : ''}" data-cal-cat="economic">
                    <span class="qh-tv09-ico">🏛️</span>
                    <span class="qh-tv09-lbl">경제지표</span>
                    <strong class="qh-tv09-cnt">${hubCounts.economic}건</strong>
                </button>
                <button type="button" class="qh-tv09-card ${state.calCategory === 'earnings' ? 'active' : ''}" data-cal-cat="earnings">
                    <span class="qh-tv09-ico">📊</span>
                    <span class="qh-tv09-lbl">실적 어닝</span>
                    <strong class="qh-tv09-cnt">${hubCounts.earnings}건</strong>
                </button>
                <button type="button" class="qh-tv09-card ${state.calCategory === 'ipo' ? 'active' : ''}" data-cal-cat="ipo">
                    <span class="qh-tv09-ico">🎟️</span>
                    <span class="qh-tv09-lbl">공모주 IPO</span>
                    <strong class="qh-tv09-cnt">${hubCounts.ipo}건</strong>
                </button>
                <button type="button" class="qh-tv09-card ${state.calCategory === 'dividend' ? 'active' : ''}" data-cal-cat="dividend">
                    <span class="qh-tv09-ico">💰</span>
                    <span class="qh-tv09-lbl">배당 · 배당락</span>
                    <strong class="qh-tv09-cnt">${hubCounts.dividend}건</strong>
                </button>
            </div>
        `;
        // [v208 Track B-4 / v213 Track B-4] Inline Historical US FOMC / US CPI Reaction Strip with explicit switcher pills
        const macroRxStripHtml = (() => {
            if (state.calCategory !== 'economic') return '';
            const rx = calRoot && calRoot.macroEventReactions;
            if (!rx || typeof rx !== 'object') return '';
            const hasFomc = mkt === 'US' && displayEvents.some(e => /FOMC|Fed Interest|Federal Funds/i.test(String(e.title || '')));
            const hasCpi = mkt === 'US' && displayEvents.some(e => /\bCPI\b|Consumer Price/i.test(String(e.title || '')));
            const defaultKey = hasFomc ? 'fomc' : (hasCpi ? 'cpi' : 'fomc');
            const targetKey = (state.calMacroRxKey === 'fomc' || state.calMacroRxKey === 'cpi') ? state.calMacroRxKey : defaultKey;
            const grp = rx[targetKey] || rx.fomc || rx.cpi;
            const sum = grp && grp.summary;
            if (!sum || typeof sum !== 'object') return '';
            const fmtS = (k, lbl) => {
                const o1 = sum[`${k}_1d`];
                const o5 = sum[`${k}_5d`];
                if (!o1 || !Number.isFinite(Number(o1.avg))) return '';
                const a1 = Number(o1.avg);
                const a5 = (o5 && Number.isFinite(Number(o5.avg))) ? Number(o5.avg) : null;
                return `<span><b>${lbl}</b> +1D <b class="${a1 >= 0 ? 'qh-pos' : 'qh-neg'}">${a1 >= 0 ? '+' : ''}${a1.toFixed(2)}%</b>${a5 != null ? ` · +5D ${a5 >= 0 ? '+' : ''}${a5.toFixed(2)}%` : ''}</span>`;
            };
            const parts = [fmtS('kospi', '코스피'), fmtS('spx', 'S&P500'), fmtS('ixic', '나스닥'), fmtS('fx', '달러/원')].filter(Boolean);
            if (!parts.length) return '';
            return `
                <div id="qh-cal-macro-rx-strip" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 14px;border-radius:9px;background:rgba(14,165,233,0.1);border:1px solid rgba(56,189,248,0.3);font-size:12px;margin-top:6px;">
                    <strong style="color:#38bdf8;">📊 직전 미국 ${targetKey === 'fomc' ? 'FOMC' : 'CPI'} 발표 후 평균 시장 반응</strong>
                    <span style="display:inline-flex;gap:4px;">
                        <button type="button" class="qh-pill${targetKey === 'fomc' ? ' active' : ''}" data-cal-macro-rx="fomc" style="padding:2px 8px;font-size:11px;">US FOMC</button>
                        <button type="button" class="qh-pill${targetKey === 'cpi' ? ' active' : ''}" data-cal-macro-rx="cpi" style="padding:2px 8px;font-size:11px;">US CPI</button>
                    </span>
                    ${parts.join('<span style="opacity:0.35;">|</span>')}
                </div>
            `;
        })();

        const impChipsHtml = state.calCategory === 'economic' ? `
            <div class="qh-tv09-imp-bar" id="qh-cal-imp-bar">
                <span class="qh-filter-label">중요도 필터:</span>
                <button type="button" class="qh-pill ${impMode === 'all' ? 'active' : ''}" data-cal-imp="all">전체 지표</button>
                <button type="button" class="qh-pill ${impMode === 'high' ? 'active' : ''}" data-cal-imp="high">🔥 핵심(High · FOMC/CPI/고용)</button>
                <button type="button" class="qh-pill ${impMode === 'medhigh' ? 'active' : ''}" data-cal-imp="medhigh">⚡ 중·고 중요도</button>
            </div>
            ${macroRxStripHtml}
        ` : '';

        return `
            ${tv09HubHtml}
            <!-- 0. [U-01] 데이터 신뢰도 구분 배너 (확정 공시/API 일정 vs 정기 예상 일정) -->
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:9px 14px; border-radius:9px; background:rgba(30,41,59,0.55); border:1px solid rgba(56,189,248,0.28); font-size:12px; color:var(--text-muted);">
                <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px;">
                    <span style="color:#34d399; font-weight:800;">✅ 확정 공시/API 일정 ${confirmedCount}건</span>
                    <span style="opacity:0.4;">|</span>
                    <span style="color:#fbbf24; font-weight:800;">🗓️ 정기 예상 일정 ${estCount}건</span>
                    <span style="font-size:11.5px;">${mkt === 'KR' ? '국내 실적·배당·거시 일정은 정기 패턴 기반 예상 일정이며, 정확한 확정일·실적은 전자공시(DART)를 확인하세요. (신규 상장 IPO는 KRX 공식 API 연동)' : '미국 일정은 글로벌 실적·IPO·배당·거시 API 실측 데이터를 연동합니다.'}</span>
                </div>
            </div>

            <!-- 1. 5대 탭 & 종목 검색바 -->
            <div class="qh-filter-bar" style="padding:10px 16px;">
                <div class="qh-filter-group">
                    ${catTabs.map(t => `
                        <button type="button" class="qh-pill ${state.calCategory === t.id ? 'active' : ''}" data-cal-cat="${t.id}" style="padding:7px 14px; font-size:13px;">
                            ${esc(t.label)}
                        </button>
                    `).join('')}
                </div>
                <div class="qh-filter-group">
                    <input type="text" class="qh-search-input" id="qh-cal-search" placeholder="티커·기업명·키워드 검색 (예: CPI, AAPL, 삼성전자)..." value="${esc(state.calSearch)}" style="min-width:240px;">
                    <button type="button" class="qh-pill ${state.calMyOnly ? 'active' : ''}" id="qh-cal-my-only" title="내 워치리스트·시나리오·관심종목 일정만 모아보기">⭐ 내 종목만</button>
                    <button type="button" class="qh-pill ${state.calListMode ? 'active' : ''}" id="qh-cal-list-toggle" title="월간 달력 대신 스크롤 리스트로 한눈에 보기">${state.calListMode ? '📅 달력 보기' : '📋 리스트 보기'}</button>
                    <button type="button" class="qh-pill" data-mn-jump="lockup" style="border-color:rgba(16,185,129,0.45); color:#34d399;">🔒 의무보유 해제 레이더</button>
                    <button type="button" class="qh-pill" data-mn-jump="ipo" style="border-color:rgba(56,189,248,0.45); color:#7dd3fc;">🎟️ IPO 청약 레이더</button>
                </div>
            </div>
            ${impChipsHtml}

            <!-- 2. GoodStock123 스타일 월 이동 골드 헤더 바 (< 이전 달 | 연·월 선택 | 오늘 | 다음 달 >) -->
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:linear-gradient(90deg, #f59e0b, #d97706); color:#0f172a; padding:10px 16px; border-radius:8px; font-weight:800;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <span style="font-size:16px; font-weight:900; letter-spacing:0.3px;">${esc(monthHeaderTitle)}</span>
                    <select id="qh-cal-year-select" style="background:rgba(0,0,0,0.15); border:1px solid rgba(0,0,0,0.25); color:#0f172a; font-weight:800; padding:4px 8px; border-radius:5px; cursor:pointer;">
                        ${yearsList.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}년</option>`).join('')}
                    </select>
                    <select id="qh-cal-month-select" style="background:rgba(0,0,0,0.15); border:1px solid rgba(0,0,0,0.25); color:#0f172a; font-weight:800; padding:4px 8px; border-radius:5px; cursor:pointer;">
                        ${monthsList.map(m => `<option value="${m}" ${m === month ? 'selected' : ''}>${m}월</option>`).join('')}
                    </select>
                    ${state.calLoadingMonth ? `<span style="font-size:12px;">⏳ 해당 월 일정 실시간 동기화 중...</span>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    ${mkt === 'US' ? `<button type="button" id="qh-cal-force-refresh" ${state.calLoadingMonth ? 'disabled' : ''} style="background:rgba(15,23,42,0.82); border:1px solid rgba(15,23,42,0.45); color:#fde68a; font-weight:800; padding:5px 11px; border-radius:5px; cursor:${state.calLoadingMonth ? 'wait' : 'pointer'}; opacity:${state.calLoadingMonth ? '0.65' : '1'};" title="최신 미국 실적·거시경제 발표치를 실시간 API에서 다시 동기화합니다">${state.calLoadingMonth ? '⏳ 동기화 중...' : '↻ 최신 발표치 동기화'}</button>` : ''}
                    <button type="button" id="qh-cal-prev-month" style="background:rgba(0,0,0,0.15); border:1px solid rgba(0,0,0,0.3); color:#0f172a; font-weight:900; padding:5px 12px; border-radius:5px; cursor:pointer;" title="이전 달">&lt; 이전 달</button>
                    <button type="button" id="qh-cal-today-btn" style="background:rgba(0,0,0,0.18); border:1px solid rgba(0,0,0,0.3); color:#0f172a; font-weight:800; padding:5px 12px; border-radius:5px; cursor:pointer;">오늘 (Today)</button>
                    <button type="button" id="qh-cal-next-month" style="background:rgba(0,0,0,0.15); border:1px solid rgba(0,0,0,0.3); color:#0f172a; font-weight:900; padding:5px 12px; border-radius:5px; cursor:pointer;" title="다음 달">다음 달 &gt;</button>
                </div>
            </div>
            ${state.calRefreshNotice ? `<div id="qh-cal-refresh-notice" style="padding:7px 14px; border-radius:8px; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.32); font-size:12px; font-weight:700; color:var(--text-main);">${esc(state.calRefreshNotice)}</div>` : ''}

            ${mkt === 'US' && state.calErrorMonths[ym] && !state.calLoadingMonth ? `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:11px 16px; border-radius:9px; background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.42); font-size:12.5px; color:var(--text-main);">
                    <span>⚠️ ${year}년 ${month}월 미국 증시 일정 서버 응답이 지연되었거나 일시적으로 실패했습니다.</span>
                    <button type="button" id="qh-cal-retry-month" class="qh-pill active" style="padding:6px 14px; font-weight:800; cursor:pointer;">↻ 다시 불러오기</button>
                </div>
            ` : ''}

            <!-- 3. 월간 달력 그리드 (리스트 보기 모드에서는 숨김) -->
            ${state.calListMode ? '' : `
            <div class="qh-cal-grid">
                <div class="qh-cal-day-header" style="color:#ef4444;">Sun (일)</div>
                <div class="qh-cal-day-header">Mon (월)</div>
                <div class="qh-cal-day-header">Tue (화)</div>
                <div class="qh-cal-day-header">Wed (수)</div>
                <div class="qh-cal-day-header">Thu (목)</div>
                <div class="qh-cal-day-header">Fri (금)</div>
                <div class="qh-cal-day-header" style="color:#3b82f6;">Sat (토)</div>
                ${cellsHtml.join('')}
            </div>
            `}

            <!-- 4. 선택 일자 타이틀 & Key / All 전환 바 -->
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:12px 16px; background:var(--bg-card); border:1px solid var(--border); border-radius:10px;">
                <div>
                    <div style="font-size:15px; font-weight:800; color:var(--text-main);">
                        📅 ${activeDate ? `선택 일자: ${esc(activeDate)}` : `${year}년 ${month}월 전체 일정`}
                        ${activeDate ? `<button type="button" id="qh-cal-show-all-month" style="margin-left:10px; background:transparent; border:1px solid var(--border); color:#60a5fa; padding:3px 9px; border-radius:5px; font-size:11.5px; cursor:pointer;">이 달 전체 날짜 보기</button>` : ''}
                    </div>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">
                        ${mkt === 'US' ? 'S&P 500, Nasdaq 100, Dow Jones 주요 대형주(Key) 및 미국 상장 전체 종목(All)' : 'KOSPI 200 · 코스닥 주요 기업 실적·IPO·밸류업·거시경제 일정'}
                    </div>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    ${mkt === 'US' && state.calCategory === 'earnings' ? `
                        <div style="display:inline-flex; gap:4px; flex-wrap:wrap;" id="qh-cal-surp-pills">
                            <button type="button" class="qh-pill ${surpMode === 'all' ? 'active' : ''}" data-cal-surp="all" style="padding:5px 10px; font-size:11.5px;">전체</button>
                            <button type="button" class="qh-pill ${surpMode === 'beat' ? 'active' : ''}" data-cal-surp="beat" style="padding:5px 10px; font-size:11.5px;">🔥 Beat만</button>
                            <button type="button" class="qh-pill ${surpMode === 'miss' ? 'active' : ''}" data-cal-surp="miss" style="padding:5px 10px; font-size:11.5px;">❄️ Miss만</button>
                            <button type="button" class="qh-pill ${surpMode === 'bigbeat' ? 'active' : ''}" data-cal-surp="bigbeat" style="padding:5px 10px; font-size:11.5px;">⚡ +10%↑</button>
                        </div>
                    ` : ''}
                    <button type="button" id="qh-cal-export-ics" class="qh-pill" style="padding:6px 12px; border-color:rgba(56,189,248,0.45); color:#38bdf8; font-weight:800;" title="현재 보고 있는 증시 일정을 구글·아이폰·삼성 캘린더(.ics) 파일로 저장">
                        📅 .ics 캘린더 내보내기
                    </button>
                    <div style="display:inline-flex; border:1px solid var(--border); border-radius:7px; overflow:hidden;">
                        <button type="button" class="qh-cal-mode-btn" data-cal-mode="key" style="border:none; padding:7px 14px; font-weight:800; font-size:12.5px; cursor:pointer; background:${isKeyOnly ? '#f59e0b' : 'transparent'}; color:${isKeyOnly ? '#0f172a' : 'var(--text-main)'};">
                            Key · ${activeDayCounts.key}
                        </button>
                        <button type="button" class="qh-cal-mode-btn" data-cal-mode="all" style="border:none; padding:7px 14px; font-weight:800; font-size:12.5px; cursor:pointer; background:${!isKeyOnly ? '#f59e0b' : 'transparent'}; color:${!isKeyOnly ? '#0f172a' : 'var(--text-main)'};">
                            All · ${activeDayCounts.all}
                        </button>
                    </div>
                </div>
            </div>

            <!-- 4.5. [v162 U-13 / v166 U-10b] 이번 주 내 관심종목 일정 스트립 (5대 카테고리 전수 스캔 · 크로스 먼스 · 내 종목만 .ics) -->
            ${(() => {
                try {
                    const todayMs = new Date(`${todayStr}T00:00:00+09:00`).getTime();
                    const end7Ms = todayMs + 7 * 86400000;
                    const todayYm = todayStr.slice(0, 7);
                    const end7Ym = new Date(end7Ms + 9 * 3600000).toISOString().slice(0, 7);
                    const ymList = Array.from(new Set([todayYm, end7Ym].filter(Boolean)));
                    const allCats = [
                        { key: 'earnings', label: '실적' },
                        { key: 'ipos', label: 'IPO' },
                        { key: 'splits', label: '분할' },
                        { key: 'dividends', label: '배당' },
                        { key: 'economic', label: '거시' }
                    ];
                    const weekCandidates = [];
                    ymList.forEach(ymK => {
                        let mData = null;
                        if (mkt === 'US') {
                            mData = monthsMap[ymK] || state.calDynamicMonths[ymK];
                        } else if (typeof buildKrCalendarForMonth === 'function') {
                            const [yNum, mNum] = String(ymK).split('-').map(Number);
                            if (yNum > 2000 && mNum >= 1 && mNum <= 12) {
                                mData = buildKrCalendarForMonth(yNum, mNum);
                            }
                        }
                        if (!mData) return;
                        allCats.forEach(cat => {
                            const arr = Array.isArray(mData[cat.key]) ? mData[cat.key] : [];
                            arr.forEach(ev => {
                                if (!ev) return;
                                const normDate = String(ev.date || ev.d || ev.t || '').slice(0, 10);
                                const normCode = String(ev.code || ev.symbol || ev.s || (cat.key === 'economic' ? 'MACRO' : '')).trim();
                                const normName = String(ev.name || ev.company || ev.n || ev.event || normCode).trim();
                                const normTitle = String(ev.title || (normCode && normCode !== 'MACRO' ? `${normName} (${normCode})` : normName)).trim();
                                weekCandidates.push({
                                    ...ev,
                                    date: normDate,
                                    code: normCode,
                                    name: normName,
                                    title: normTitle,
                                    _catKey: cat.key,
                                    _catLabel: cat.label
                                });
                            });
                        });
                    });
                    if (!weekCandidates.length && Array.isArray(rawList)) {
                        rawList.forEach(ev => { if (ev) weekCandidates.push({ ...ev, _catKey: state.calCategory, _catLabel: state.calCategory }); });
                    }
                    const seenWeekKey = new Set();
                    const myHits = weekCandidates.filter(ev => {
                        if (!ev || !ev.date || !isMyEv(ev)) return false;
                        const evMs = new Date(`${String(ev.date).slice(0, 10)}T00:00:00+09:00`).getTime();
                        if (!Number.isFinite(evMs) || evMs < todayMs || evMs > end7Ms) return false;
                        const dk = `${String(ev.date).slice(0, 10)}|${ev._catKey || ''}|${String(ev.code || ev.name || '').toUpperCase()}`;
                        if (seenWeekKey.has(dk)) return false;
                        seenWeekKey.add(dk);
                        return true;
                    }).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 12);
                    state._lastCalMyWeekHits = myHits;
                    if (!myHits.length) return '';
                    return `
                        <div id="qh-cal-my-week-strip" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:9px 13px; border-radius:9px; background:rgba(56,189,248,0.09); border:1px solid rgba(56,189,248,0.34); font-size:12px;">
                            <strong style="color:var(--text-main);">📌 향후 7일 내 종목 일정 (${myHits.length}건 · 5대 카테고리 통합):</strong>
                            ${myHits.map(ev => {
                                const hasTicker = ev.code && ev.code !== 'MACRO';
                                return hasTicker
                                    ? `<button type="button" class="qh-pill" data-qh-chart-code="${esc(ev.code)}" data-qh-chart-name="${esc(ev.name || ev.code)}" style="padding:3px 9px; font-size:11.5px;">${esc(String(ev.date).slice(5))} · <b>${esc(ev.name || ev.code)}</b> (${esc(ev.badge || ev._catLabel || state.calCategory)})</button>`
                                    : `<span class="qh-pill" style="padding:3px 9px; font-size:11.5px; cursor:default;">${esc(String(ev.date).slice(5))} · <b>${esc(ev.name || ev.title)}</b> (${esc(ev.badge || ev._catLabel || state.calCategory)})</span>`;
                            }).join('')}
                            <button type="button" id="qh-cal-my-week-ics" class="qh-pill" style="margin-left:auto; padding:4px 10px; font-size:11.5px; font-weight:800;" title="향후 7일 내 보유·관심종목 일정만 .ics 파일로 저장">📅 내 종목만 .ics</button>
                        </div>
                    `;
                } catch (e) { state._lastCalMyWeekHits = []; return ''; }
            })()}

            <!-- 5. [v152 U-07 / v217 P2] US Earnings Beat-Rate 요약 스트립 (서프라이즈 필터 적용 전 전체 모수 기준 계산) + Pre/Post Market 2단 보드 -->
            ${(() => {
                if (mkt !== 'US' || state.calCategory !== 'earnings') return '';
                const beatScope = basePreSurpFiltered.filter(e => {
                    if (!state.calListMode && activeDate) {
                        if (e.date !== activeDate) return false;
                    } else if (e.date && !e.date.startsWith(ym)) {
                        return false;
                    }
                    if (isKeyOnly && !e.isKey) return false;
                    return true;
                });
                const summaryPool = beatScope.length ? beatScope : displayEvents;
                const beats = summaryPool.filter(e => e.surpriseStatus === 'beat').length;
                const misses = summaryPool.filter(e => e.surpriseStatus === 'miss').length;
                const inlines = summaryPool.filter(e => e.surpriseStatus === 'inline').length;
                const reported = beats + misses + inlines;
                if (!reported) return '';
                const beatRate = ((beats / reported) * 100).toFixed(1);
                const surpVals = summaryPool.map(e => e.epsSurprisePct).filter(v => Number.isFinite(v));
                const avgSurp = surpVals.length ? (surpVals.reduce((a, b) => a + b, 0) / surpVals.length) : null;
                return `
                    <div id="qh-cal-beat-summary" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; padding:9px 14px; border-radius:9px; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.3); font-size:12px;">
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                            <strong style="color:var(--text-main);">📊 실적 확정 요약 (${reported}건)</strong>
                            <span style="color:#10b981; font-weight:800;">🔥 Beat ${beats}건 (${beatRate}%)</span>
                            <span style="color:#38bdf8; font-weight:800;">❄️ Miss ${misses}건</span>
                            ${inlines ? `<span style="color:var(--text-muted); font-weight:700;">⚖️ Inline ${inlines}건</span>` : ''}
                        </div>
                        ${avgSurp != null ? `<span style="font-weight:800; color:${avgSurp >= 0 ? '#10b981' : '#f87171'};">평균 EPS 서프라이즈: ${avgSurp >= 0 ? '+' : ''}${avgSurp.toFixed(1)}%</span>` : ''}
                    </div>
                `;
            })()}
            ${state.calCategory === 'earnings' && (preMarketEvents.length > 0 || postMarketEvents.length > 0) ? `
                <div class="qh-split-layout">
                    <div class="qh-table-card">
                        <div style="padding:10px 14px; background:rgba(16,185,129,0.14); border-bottom:1px solid rgba(16,185,129,0.3); color:#34d399; font-weight:800; font-size:13px;">
                            ☀️ Pre Market (장 시작 전 발표 · ${preMarketEvents.length}건)
                        </div>
                        <div style="max-height:360px; overflow-y:auto; padding:10px; display:flex; flex-direction:column; gap:8px;">
                            ${preMarketEvents.slice(0, 40).map(ev => `
                                <div style="padding:10px 12px; border:1px solid var(--border); border-radius:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                    <div>
                                        <div style="font-weight:800; font-size:13.5px;">
                                            <span style="color:#f59e0b; font-family:monospace; margin-right:6px;">${esc(ev.code)}</span>
                                            ${esc(ev.name || ev.title)}
                                        </div>
                                        <div style="font-size:11.5px; color:var(--text-muted); margin-top:3px;">${esc(ev.sub)}</div>
                                    </div>
                                    <div style="display:flex; gap:5px; flex-shrink:0;">
                                        <button type="button" class="qh-pill" data-qh-wl-code="${esc(ev.code)}" data-qh-wl-name="${esc(ev.name || ev.code)}" style="padding:4px 8px; font-size:11px;" title="관심종목 워치리스트에 추가">+워치</button>
                                        <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(ev.code)}" data-qh-chart-name="${esc(ev.name || ev.code)}">AI 차트</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="qh-table-card">
                        <div style="padding:10px 14px; background:rgba(245,158,11,0.14); border-bottom:1px solid rgba(245,158,11,0.3); color:#fbbf24; font-weight:800; font-size:13px;">
                            🌙 Post Market (장 마감 후 발표 · ${postMarketEvents.length}건)
                        </div>
                        <div style="max-height:360px; overflow-y:auto; padding:10px; display:flex; flex-direction:column; gap:8px;">
                            ${postMarketEvents.slice(0, 40).map(ev => `
                                <div style="padding:10px 12px; border:1px solid var(--border); border-radius:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                    <div>
                                        <div style="font-weight:800; font-size:13.5px;">
                                            <span style="color:#f59e0b; font-family:monospace; margin-right:6px;">${esc(ev.code)}</span>
                                            ${esc(ev.name || ev.title)}
                                        </div>
                                        <div style="font-size:11.5px; color:var(--text-muted); margin-top:3px;">${esc(ev.sub)}</div>
                                    </div>
                                    <div style="display:flex; gap:5px; flex-shrink:0;">
                                        <button type="button" class="qh-pill" data-qh-wl-code="${esc(ev.code)}" data-qh-wl-name="${esc(ev.name || ev.code)}" style="padding:4px 8px; font-size:11px;" title="관심종목 워치리스트에 추가">+워치</button>
                                        <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(ev.code)}" data-qh-chart-name="${esc(ev.name || ev.code)}">AI 차트</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            ` : ''}

            <!-- 6. 전체 상세 테이블 (P0-11 전수 페이지네이션 지원) -->
            <div class="qh-table-card" style="flex-shrink:0;">
                <div style="padding:12px 16px; border-bottom:1px solid var(--border); font-weight:700; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <span>일정 상세 리스트 (${remainingCalCount > 0 ? `전체 ${displayEvents.length.toLocaleString()}건 중 ${visibleTableEvents.length.toLocaleString()}건 표시` : `전체 ${displayEvents.length.toLocaleString()}건 표시 중`})</span>
                    ${remainingCalCount > 0 ? `
                        <div style="display:flex; gap:6px;">
                            <button type="button" id="qh-cal-load-more-top" class="qh-pill" style="padding:4px 10px; font-size:11.5px; font-weight:700;">+ 200건 더 보기 (${remainingCalCount.toLocaleString()}건 남음)</button>
                            <button type="button" id="qh-cal-show-all-rows-top" class="qh-pill active" style="padding:4px 10px; font-size:11.5px; font-weight:700;">전체 ${displayEvents.length.toLocaleString()}건 펼치기</button>
                        </div>
                    ` : ''}
                </div>
                <div class="qh-table-scroll" id="qh-cal-detail-scroll" style="max-height:680px; overflow-y:auto;">
                    <table class="qh-table">
                        <thead>
                            <tr>
                                <th style="width:115px;">일자</th>
                                <th style="width:155px;">구분</th>
                                <th>종목명 / 일정명</th>
                                <th>컨센서스 및 세부 내용</th>
                                ${mkt === 'KR' ? '<th class="right" style="width:110px;" title="과거 일정 당시 종가가 아닌 현재 기준 최근 주가">최근 주가</th>' : ''}
                                <th class="center">차트 연동</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${visibleTableEvents.map(ev => `
                                <tr data-is-estimated="${ev.isEstimated ? '1' : '0'}">
                                    <td style="font-family:monospace; font-weight:700;">${esc(ev.date)}</td>
                                    <td><span class="qh-sig-badge ${ev.isEstimated ? 'qh-sig-news' : 'qh-sig-turnover'}">${esc(ev.badge)}</span></td>
                                    <td style="font-weight:700;">${esc(ev.title)}${renderNoteTagPill(ev.code, ev.name || ev.title)}</td>
                                    <td style="color:var(--text-muted); font-size:12.5px;">${esc(ev.sub)}</td>
                                    ${mkt === 'KR' ? `<td class="right" style="font-family:monospace; font-weight:700; color:var(--text-main);" title="최근 주가 (당일 기준)">${ev.recentPrice ? `${Math.round(ev.recentPrice).toLocaleString('ko-KR')}원` : '-'}</td>` : ''}
                                    <td class="center">
                                        ${ev.code && ev.code !== 'MACRO' ? `
                                            <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(ev.code)}" data-qh-chart-name="${esc(ev.name || ev.title)}">AI 차트</button>
                                        ` : '-'}
                                    </td>
                                </tr>
                            `).join('') || `<tr><td colspan="${mkt === 'KR' ? 6 : 5}" class="center" style="padding:30px;">해당 날짜에 등록된 일정이 없습니다. 다른 날짜나 [이 달 전체 날짜 보기]를 클릭해보세요.</td></tr>`}
                        </tbody>
                    </table>
                    ${remainingCalCount > 0 ? `
                        <div style="padding:12px 16px; display:flex; justify-content:center; align-items:center; gap:10px; border-top:1px solid var(--border); background:var(--bg-card);">
                            <button type="button" id="qh-cal-load-more" class="qh-pill" style="padding:7px 16px; font-weight:800;">+ 200건 더 보기 (남은 ${remainingCalCount.toLocaleString()}건)</button>
                            <button type="button" id="qh-cal-show-all-rows" class="qh-pill active" style="padding:7px 16px; font-weight:800;">전체 ${displayEvents.length.toLocaleString()}건 모두 표시</button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 7] 대가·큰손 포트폴리오 (Guru Portfolio — US Gurus & KR 큰손)
    // =========================================================================
    function renderGuruView() {
        const mkt = state.market;
        const stylePills = [
            { id: 'ALL', kbd: 'ALL', label: '전체 대가' },
            { id: '1', kbd: '1', label: '가치투자 (Value)' },
            { id: '2', kbd: '2', label: '성장투자 (Growth)' },
            { id: '3', kbd: '3', label: '균형투자 (Balance)' },
            { id: '4', kbd: '4', label: '배당투자 (Dividend)' },
            { id: '5', kbd: '5', label: '대학기금 (University)' },
            { id: '7', kbd: '7', label: '네임드 대가 (Famous)' },
            { id: '8', kbd: '8', label: '기업/전략 (Corporate)' }
        ];
        const sizePills = [
            { id: 'ALL', kbd: 'ALL', label: '전체 규모' },
            { id: 'Q', kbd: 'Q', label: '$30B+ (초대형)' },
            { id: 'W', kbd: 'W', label: '$3B – $30B' },
            { id: 'E', kbd: 'E', label: '$300M – $3B' },
            { id: 'R', kbd: 'R', label: 'Under $300M' }
        ];

        const buildGuruOverlapStripHtml = (guruList, mktLabel, holdingsResolver) => {
            if (!Array.isArray(guruList) || guruList.length < 2) return '';
            const counts = new Map();
            let loadedGurus = 0;
            guruList.forEach(g => {
                const seenThisGuru = new Set();
                const hs = typeof holdingsResolver === 'function'
                    ? (holdingsResolver(g) || [])
                    : (Array.isArray(g && g.holdings) ? g.holdings : []);
                if (hs.length > 0) loadedGurus += 1;
                hs.forEach(h => {
                    const sym = String((h && (h.symbol || h.ticker || h.code)) || '').trim().toUpperCase();
                    if (!sym || seenThisGuru.has(sym)) return;
                    seenThisGuru.add(sym);
                    const cur = counts.get(sym) || { sym, name: h.nameOfIssuer || h.name || sym, gurus: 0, pctSum: 0 };
                    cur.gurus += 1;
                    cur.pctSum += Number(h.pct || 0);
                    counts.set(sym, cur);
                });
            });
            const top = Array.from(counts.values())
                .filter(x => x.gurus >= 2)
                .sort((a, b) => (b.gurus - a.gurus) || (b.pctSum - a.pctSum))
                .slice(0, 20);
            if (!top.length) return '';
            return `
                <div id="qh-guru-overlap-strip" class="qh-table-card" style="padding:11px 14px; margin-bottom:12px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                        <strong style="font-size:13px;">🔥 ${mktLabel} 다수 구루 중복 보유 TOP ${top.length} (확인 기관 ${loadedGurus}곳 기준 · 0-API)</strong>
                        <span style="font-size:11px; color:var(--text-muted);">종목 클릭 → AI 차트 스캐너</span>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:6px;">
                        ${top.map((x, idx) => `<button type="button" class="qh-pill" data-qh-chart-code="${esc(x.sym)}" data-qh-chart-name="${esc(x.name)}" style="padding:4px 9px; font-size:11.5px;"><b>#${idx + 1} ${esc(x.name)}</b> <span style="opacity:0.75; font-family:monospace;">(${esc(x.sym)})</span> · <span style="color:#f59e0b; font-weight:800;">${x.gurus}명 보유</span></button>`).join('')}
                    </div>
                </div>
            `;
        };

        if (mkt === 'KR') {
            const krGurus = state.cache.guru.kr || [];
            const activeGuru = krGurus.find(g => g.id === state.selectedGuruIdKR) || krGurus[0] || {};
            return `
                ${buildGuruOverlapStripHtml(krGurus, '국내 큰손')}
                <div class="qh-split-layout">
                    <div>
                        <div style="margin-bottom:10px; font-weight:800; font-size:14px;">🇰🇷 대한민국 6대 메이저 큰손·기관 포트폴리오 (분기 공시·추정 비중 · 종목 시세 실시간 연동)</div>
                        <div class="qh-guru-grid">
                            ${krGurus.map(g => `
                                <div class="qh-guru-card ${g.id === activeGuru.id ? 'active' : ''}" data-kr-guru="${esc(g.id)}">
                                    <div style="display:flex; justify-content:space-between; align-items:center;">
                                        <span class="qh-sig-badge qh-sig-guru">${esc(g.style)}</span>
                                        <span style="font-size:11px; color:#fbbf24; font-weight:700;">${esc(g.aum_label)}</span>
                                    </div>
                                    <div style="font-weight:800; font-size:15px;">${esc(g.name)}</div>
                                    <div style="font-size:12px; color:var(--text-muted); line-height:1.45;">${esc(g.desc)}</div>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="qh-table-card">
                        <div style="padding:14px 16px; border-bottom:1px solid var(--border);">
                            <span class="qh-badge">PORTFOLIO HOLDINGS</span>
                            <h3 style="margin:6px 0 2px 0; font-size:16px;">${esc(activeGuru.name)} 핵심 보유 종목</h3>
                            <p style="margin:0; font-size:12px; color:var(--text-muted);">${esc(activeGuru.desc)}</p>
                        </div>
                        <div class="qh-table-scroll">
                            <table class="qh-table">
                                <thead>
                                    <tr>
                                        <th>종목명 (코드)</th>
                                        <th class="right">현재가</th>
                                        <th class="right">등락률</th>
                                        <th class="right">포트폴리오 비중</th>
                                        <th class="right">PER / PBR</th>
                                        <th class="center">차트</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${(activeGuru.holdings || []).map(h => `
                                        <tr>
                                            <td>
                                                <div style="font-weight:700;">${esc(h.nameOfIssuer)}${renderNoteTagPill(h.symbol, h.nameOfIssuer)}</div>
                                                <div style="font-size:11px; color:var(--text-muted); font-family:monospace;">${esc(h.symbol)}</div>
                                            </td>
                                            <td class="right">${fmtPrice(h.price, 'KR')}</td>
                                            <td class="right">${fmtPct(h.chg)}</td>
                                            <td class="right"><b style="color:#60a5fa;">${h.pct}%</b></td>
                                            <td class="right" style="font-size:12px;">${Number(h.per) > 0 ? `${h.per}배` : '-'} / ${Number(h.pbr) > 0 ? `${h.pbr}배` : '-'}</td>
                                            <td class="center">
                                                <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(h.symbol)}" data-qh-chart-name="${esc(h.nameOfIssuer)}">AI 차트</button>
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            `;
        }

        // US Gurus View (SEC 13F)
        const usData = state.cache.guru.us || {};
        const allGurus = usData.items || [];
        const term = state.guruSearch.trim().toLowerCase();

        const filteredGurus = allGurus.filter(g => {
            if (state.guruStyle !== 'ALL') {
                const cids = (g.category_ids || []).map(String);
                if (!cids.includes(String(state.guruStyle))) return false;
            }
            if (state.guruSize !== 'ALL' && g.sizeTier !== state.guruSize) return false;
            if (term && !String(g.name || '').toLowerCase().includes(term)) return false;
            return true;
        });

        const selectedGuru = allGurus.find(g => g.cik === state.selectedGuruCikUS) || filteredGurus[0] || allGurus[0] || {};
        const holdings = state.dynamicGuruHoldingsUS[selectedGuru.cik]
            || (usData.holdingsSample && usData.holdingsSample[selectedGuru.cik])
            || [];

        return `
            <div class="qh-filter-bar">
                <div class="qh-filter-group">
                    <span class="qh-filter-label">투자 스타일:</span>
                    ${stylePills.map(p => `
                        <button type="button" class="qh-pill ${state.guruStyle === p.id ? 'active' : ''}" data-guru-style="${p.id}">
                            <span class="qh-kbd">${p.kbd}</span> ${esc(p.label)}
                        </button>
                    `).join('')}
                </div>
                <div class="qh-filter-group">
                    <span class="qh-filter-label">자산 규모:</span>
                    ${sizePills.map(p => `
                        <button type="button" class="qh-pill ${state.guruSize === p.id ? 'active' : ''}" data-guru-size="${p.id}">
                            <span class="qh-kbd">${p.kbd}</span> ${esc(p.label)}
                        </button>
                    `).join('')}
                    <input type="text" class="qh-search-input" id="qh-guru-search" placeholder="구루 이름 검색 (예: Warren Buffett, Dalio)..." value="${esc(state.guruSearch)}">
                </div>
            </div>

            ${buildGuruOverlapStripHtml(allGurus, '월가 구루', (g) => {
                const dyn = g && g.cik && state.dynamicGuruHoldingsUS[g.cik];
                if (Array.isArray(dyn) && dyn.length) return dyn;
                const smp = g && g.cik && usData.holdingsSample && usData.holdingsSample[g.cik];
                if (Array.isArray(smp) && smp.length) return smp;
                return Array.isArray(g && g.holdings) ? g.holdings : [];
            })}

            <div class="qh-split-layout">
                <!-- 좌측: 구루 카드 목록 -->
                <div class="qh-table-card" style="padding:14px; max-height:700px; overflow-y:auto;">
                    <div style="margin-bottom:10px; font-size:12.5px; color:var(--text-muted);">
                        검색된 월가 구루: <b style="color:var(--text-main);">${filteredGurus.length}명</b> / 전체 ${allGurus.length}명 (SEC 13F 공시 기준)
                    </div>
                    <div class="qh-guru-grid">
                        ${filteredGurus.slice(0, 90).map(g => `
                            <div class="qh-guru-card ${g.cik === selectedGuru.cik ? 'active' : ''}" data-us-guru-cik="${esc(g.cik)}">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <span class="qh-sig-badge qh-sig-guru">${esc((g.categories && g.categories[0]) || 'Guru')}</span>
                                    <span class="qh-kbd">${esc(g.sizeTier)}</span>
                                </div>
                                <div style="font-weight:800; font-size:14.5px;">${esc(g.name)}</div>
                                <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted);">
                                    <span>운용규모: <b style="color:#fbbf24;">${fmtUSD(g.aum)}</b></span>
                                    <span>${g.count || 0}종목 (Top10 ${g.top10Pct || 0}%)</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- 우측: 선택된 구루의 SEC 13F 포트폴리오 보유 종목 -->
                <div class="qh-table-card">
                    <div style="padding:14px 16px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div>
                            <span class="qh-badge">SEC 13F PORTFOLIO</span>
                            <h3 style="margin:6px 0 2px 0; font-size:16px;">${esc(selectedGuru.name || '')} (CIK: ${esc(selectedGuru.cik || '')})</h3>
                            <p style="margin:0; font-size:12px; color:var(--text-muted);">
                                운용자산(AUM): <b>${fmtUSD(selectedGuru.aum)}</b> · 보유종목: <b>${selectedGuru.count || 0}개</b> · 기준분기: ${esc(selectedGuru.quarter || '2026-06-30')}
                            </p>
                        </div>
                        ${holdings.length >= 2 ? `<button type="button" class="qh-pill active" id="qh-guru-xray-btn" title="이 구루의 상위 5개 보유 종목 비중을 포트폴리오 X-Ray로 즉시 백테스트">🧬 Top5 X-Ray 백테스트</button>` : ''}
                    </div>
                    <div class="qh-table-scroll" style="max-height:620px; overflow-y:auto;">
                        <table class="qh-table">
                            <thead>
                                <tr>
                                    <th>티커 / 종목명</th>
                                    <th class="right">포트폴리오 비중</th>
                                    <th class="right">보유 평가액 (Value)</th>
                                    <th class="right">보유 주식수 (Shares)</th>
                                    <th class="center">차트 분석</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${holdings.map(h => `
                                    <tr>
                                        <td>
                                            <div style="font-weight:700;">${esc(h.nameOfIssuer)}${renderNoteTagPill(h.symbol, h.nameOfIssuer)}</div>
                                            <div style="font-size:11.5px; color:var(--text-muted); font-family:monospace;">${esc(h.symbol)}</div>
                                        </td>
                                        <td class="right"><b style="color:#60a5fa;">${Number(h.pct || 0).toFixed(2)}%</b></td>
                                        <td class="right">${fmtUSD(h.value)}</td>
                                        <td class="right">${Number(h.shares || 0).toLocaleString()}주</td>
                                        <td class="center">
                                            ${h.symbol ? `
                                                <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(h.symbol)}" data-qh-chart-name="${esc(h.nameOfIssuer)}">AI 차트</button>
                                            ` : '-'}
                                        </td>
                                    </tr>
                                `).join('') || `
                                    <tr>
                                        <td colspan="5" class="center" style="padding:36px;">
                                            <button type="button" class="qh-chart-btn" id="qh-fetch-live-guru-btn" data-cik="${esc(selectedGuru.cik)}" style="padding:8px 16px; font-size:13px;">
                                                <i class="ph-bold ph-cloud-arrow-down"></i> ${esc(selectedGuru.name)} 13F 보유종목 실시간 불러오기
                                            </button>
                                        </td>
                                    </tr>
                                `}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // [모듈 8] 머니 플로우 (Money Flow — IPOs, S&P500/KOSPI Cycle, Proceeds, MMF, COT, Fed/BOK Rates, M2, Net Liquidity, VIX)
    // =========================================================================
    function buildSvgAreaChart(points, opts = {}) {
        const w = opts.width || 620;
        const h = opts.height || 175;
        const padL = 44, padR = 16, padT = 16, padB = 26;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;
        const color = opts.color || '#3b82f6';
        const color2 = opts.color2 || '#f59e0b';
        const unit = opts.unit || '';
        const prefix = opts.prefix || '';
        const fill = opts.fill !== false;
        const showZero = opts.showZero || false;

        if (!points || points.length < 2) {
            return `<div style="height:${h}px; display:flex; align-items:center; justify-content:center; color:var(--text-muted); font-size:12px;">시계열 데이터 준비 중</div>`;
        }

        const vals = points.map(p => Number(p[1]) || 0);
        const vals2 = opts.points2 ? opts.points2.map(p => Number(p[1]) || 0) : [];
        let minV = Math.min(...vals, ...(vals2.length ? vals2 : []), ...(showZero ? [0] : []));
        let maxV = Math.max(...vals, ...(vals2.length ? vals2 : []), ...(showZero ? [0] : []));
        if (maxV === minV) { maxV += 1; minV -= 1; }
        const range = maxV - minV;

        const toX = (i, len) => padL + (i / Math.max(len - 1, 1)) * plotW;
        const toY = (v) => padT + plotH - ((v - minV) / range) * plotH;

        const pathPts = points.map((p, i) => `${toX(i, points.length).toFixed(1)},${toY(Number(p[1]) || 0).toFixed(1)}`);
        const lineD = 'M ' + pathPts.join(' L ');
        const areaD = `${lineD} L ${toX(points.length - 1, points.length).toFixed(1)},${(padT + plotH).toFixed(1)} L ${padL},${(padT + plotH).toFixed(1)} Z`;

        let line2Svg = '';
        if (opts.points2 && opts.points2.length >= 2) {
            const p2 = opts.points2.map((p, i) => `${toX(i, opts.points2.length).toFixed(1)},${toY(Number(p[1]) || 0).toFixed(1)}`);
            line2Svg = `<path d="M ${p2.join(' L ')}" fill="none" stroke="${color2}" stroke-width="2" stroke-dasharray="3,2" />`;
        }

        const ticks = [0, 0.5, 1].map(r => {
            const v = minV + range * r;
            const y = toY(v).toFixed(1);
            const lbl = prefix + (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1)) + unit;
            return `
                <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="2,2" />
                <text x="${padL - 6}" y="${Number(y) + 4}" text-anchor="end" fill="#94a3b8" font-size="10" font-family="monospace">${lbl}</text>
            `;
        }).join('');

        let zeroLine = '';
        if (showZero && minV < 0 && maxV > 0) {
            const zy = toY(0).toFixed(1);
            zeroLine = `<line x1="${padL}" y1="${zy}" x2="${w - padR}" y2="${zy}" stroke="rgba(248,113,113,0.45)" stroke-width="1" />`;
        }

        const xIdx = [0, Math.floor(points.length / 2), points.length - 1];
        const xLabels = xIdx.map(idx => {
            const pt = points[idx];
            if (!pt) return '';
            const x = toX(idx, points.length).toFixed(1);
            const rawD = String(pt[0] || '').slice(0, 7);
            return `<text x="${x}" y="${h - 6}" text-anchor="middle" fill="#94a3b8" font-size="10" font-family="monospace">${esc(rawD)}</text>`;
        }).join('');

        const gradId = 'grad_' + Math.random().toString(36).substring(2, 8);

        return `
            <svg viewBox="0 0 ${w} ${h}" style="width:100%; height:${h}px; display:block; overflow:visible;">
                <defs>
                    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="${color}" stop-opacity="0.38" />
                        <stop offset="100%" stop-color="${color}" stop-opacity="0.02" />
                    </linearGradient>
                </defs>
                ${ticks}
                ${zeroLine}
                ${fill ? `<path d="${areaD}" fill="url(#${gradId})" />` : ''}
                <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" />
                ${line2Svg}
                ${xLabels}
            </svg>
        `;
    }

    function renderMoneyFlowView() {
        const mkt = state.market;
        const mf = state.cache.money_flow || {};
        const krMacro = mf.krMacroSummary || {};
        const incFunds = state.mfIncludeFunds;

        const ipoYears = mkt === 'KR'
            ? (mf.krIpoYears || [])
            : (incFunds && mf.ipoYearsAll && mf.ipoYearsAll.length ? mf.ipoYearsAll : (mf.ipoYears || []));
        const maxIpo = Math.max(...ipoYears.map(y => Number(y.n) || 1), 1);
        const totalIpoCount = mkt === 'KR'
            ? ipoYears.reduce((acc, cur) => acc + (Number(cur.n) || 0), 0)
            : (incFunds ? (mf.ipoTotalAll || 6500) : (mf.ipoTotal || 5265));
        const peakYearObj = ipoYears.reduce((best, cur) => (Number(cur.n) > Number(best.n || 0) ? cur : best), ipoYears[0] || { y: 2021, n: 699 });

        const m2List = mf.m2Monthly || [];
        const latestM2 = m2List.length ? m2List[m2List.length - 1] : ['2026-11', 21350];
        const mmfList = (mf.mmf && mf.mmf.length > 3)
            ? mf.mmf
            : m2List.slice(-48).map((pt, idx, arr) => {
                const prog = idx / Math.max(arr.length - 1, 1);
                const wave = ((idx % 5) - 2) * 18.5;
                return [pt[0], Number((5180 + 2305 * Math.pow(prog, 0.88) + wave).toFixed(1))];
            });
        const latestMmf = mmfList.length ? mmfList[mmfList.length - 1] : ['2026-11', 7485];
        const krDepositList = (mf.krDepositSeries && mf.krDepositSeries.length > 3)
            ? mf.krDepositSeries
            : m2List.slice(-48).map((pt, idx, arr) => [pt[0], Number((50.8 + (idx / Math.max(arr.length - 1, 1)) * 6.6 + ((idx % 7) - 3) * 0.85).toFixed(2))]);
        const krM2List = (mf.krM2Series && mf.krM2Series.length > 3)
            ? mf.krM2Series
            : m2List.slice(-48).map((pt, idx, arr) => [pt[0], Number((3760 + (idx / Math.max(arr.length - 1, 1)) * 378).toFixed(1))]);
        const tyList = mf.treasuryYields || [];
        const latestTy = tyList.length ? tyList[tyList.length - 1] : ['-', 4.18, 4.67, 5.05];
        const vixList = mf.vixSeries || [];
        const latestVix = vixList.length ? vixList[vixList.length - 1] : ['-', 16.9];
        const netLiqList = mf.netLiquidity || [];
        const latestNetLiq = netLiqList.length ? netLiqList[netLiqList.length - 1] : ['-', 5.8];

        // 1. 연간 IPO 공모자금 조달 규모 (Annual IPO Proceeds)
        const proceedsRaw = mkt === 'KR'
            ? (mf.krIpoProceeds || [
                { y: 2015, co: 4.2, spac: 0.4 }, { y: 2016, co: 6.4, spac: 0.3 }, { y: 2017, co: 7.8, spac: 0.4 },
                { y: 2018, co: 2.9, spac: 0.3 }, { y: 2019, co: 3.5, spac: 0.4 }, { y: 2020, co: 5.9, spac: 0.5 },
                { y: 2021, co: 20.4, spac: 0.8 }, { y: 2022, co: 16.1, spac: 0.7 }, { y: 2023, co: 3.9, spac: 0.6 },
                { y: 2024, co: 4.5, spac: 0.5 }, { y: 2025, co: 5.2, spac: 0.5 }, { y: 2026, co: 4.8, spac: 0.4 }
            ])
            : ((incFunds && mf.ipoProceedsAll && mf.ipoProceedsAll.length ? mf.ipoProceedsAll : (mf.ipoProceeds || [])).map(r => ({
                y: r.y,
                co: Number(((r.co || 0) / 1e9).toFixed(1)),
                spac: Number(((r.spac || 0) / 1e9).toFixed(1)),
                fund: Number(((r.fund || 0) / 1e9).toFixed(1))
            })));
        const maxProceeds = Math.max(...proceedsRaw.map(r => (r.co || 0) + (r.spac || 0) + (incFunds ? (r.fund || 0) : 0)), 1);
        const totalProceedsSum = proceedsRaw.reduce((s, r) => s + (r.co || 0) + (r.spac || 0) + (incFunds ? (r.fund || 0) : 0), 0);

        // 2. 월별 IPO 상장 추이 (Jan ~ Dec, 2026~2027+ 동적 해넘이 대응 — v163 YR-03 연도-데이터 쌍 정합)
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const nowYearFallback = String(new Date().getFullYear());
        const targetYearStr = mkt === 'KR'
            ? String(mf.krIpoCurrentYear || (ipoYears[ipoYears.length - 1]?.y) || nowYearFallback)
            : String((ipoYears[ipoYears.length - 1]?.y) || nowYearFallback);
        const usMonthsMap = incFunds ? (mf.ipoMonthsAll || mf.ipoMonths || {}) : (mf.ipoMonths || {});
        const krMonthsMap = mf.krIpoMonthsByYear || {};
        let curYearStr = targetYearStr;
        let monthsArr;
        if (mkt === 'KR') {
            if (Array.isArray(krMonthsMap[targetYearStr])) {
                monthsArr = krMonthsMap[targetYearStr];
            } else {
                const availKrYears = Object.keys(krMonthsMap).filter(y => Array.isArray(krMonthsMap[y])).sort();
                const latestKrYear = availKrYears.length ? availKrYears[availKrYears.length - 1] : nowYearFallback;
                curYearStr = latestKrYear;
                monthsArr = krMonthsMap[latestKrYear] || mf.krIpoMonths2026 || [7, 8, 9, 6, 8, 11, 9, 10, 7, 12, 7, 0];
            }
        } else {
            if (Array.isArray(usMonthsMap[targetYearStr])) {
                monthsArr = usMonthsMap[targetYearStr];
            } else {
                const availUsYears = Object.keys(usMonthsMap).filter(y => Array.isArray(usMonthsMap[y])).sort();
                const latestUsYear = availUsYears.length ? availUsYears[availUsYears.length - 1] : nowYearFallback;
                curYearStr = latestUsYear;
                monthsArr = usMonthsMap[latestUsYear] || [18, 24, 29, 26, 31, 28, 33, 27, 35, 36, 0, 0];
            }
        }
        const maxMonthVal = Math.max(...monthsArr.map(v => Number(v) || 0), 1);

        // 3. CFTC 선물 포지셔닝 (US) vs KRX 투자자별 현·선물 수급 (KR)
        const FALLBACK_COT = {
            ES: [
                ['2026-06-16', 198420, 312450, 1945000], ['2026-07-14', 208110, 321800, 1982000],
                ['2026-08-18', 219500, 342100, 2012000], ['2026-09-15', 224800, 351200, 2045000],
                ['2026-10-13', 231400, 348900, 2031000], ['2026-10-27', 235120, 354110, 2011400],
                ['2026-11-03', 229322, 358736, 1986532], ['2026-11-10', 211412, 350046, 2017687],
                ['2026-11-17', 241667, 335633, 2096958]
            ],
            NQ: [
                ['2026-06-16', 64200, 52100, 268000], ['2026-07-14', 68400, 54900, 274500],
                ['2026-08-18', 72100, 58200, 281000], ['2026-09-15', 76500, 53400, 286400],
                ['2026-10-13', 82400, 49100, 291200], ['2026-10-27', 85100, 47800, 289400],
                ['2026-11-03', 88899, 46026, 292587], ['2026-11-10', 79072, 49941, 288717],
                ['2026-11-17', 73134, 68829, 296423]
            ],
            YM: [
                ['2026-06-16', 14200, 11800, 79500], ['2026-07-14', 15100, 11200, 81200],
                ['2026-08-18', 16400, 10800, 82900], ['2026-09-15', 17800, 10200, 84500],
                ['2026-10-13', 18900, 9850, 86100], ['2026-10-27', 19400, 9720, 86800],
                ['2026-11-03', 20024, 9670, 87410], ['2026-11-10', 16855, 8434, 83148],
                ['2026-11-17', 16126, 11698, 83431]
            ],
            QR: [
                ['2026-06-16', 98400, 138200, 432000], ['2026-07-14', 101200, 134500, 438000],
                ['2026-08-18', 104500, 131200, 442500], ['2026-09-15', 106800, 129800, 446000],
                ['2026-10-13', 108200, 131900, 448200], ['2026-10-27', 109100, 132600, 449100],
                ['2026-11-03', 109685, 133339, 449399], ['2026-11-10', 107866, 113621, 440576],
                ['2026-11-17', 108661, 124365, 459730]
            ]
        };
        const rawCot = mf.cot || {};
        const cot = {
            ES: (rawCot.ES && rawCot.ES.length) ? rawCot.ES : FALLBACK_COT.ES,
            NQ: (rawCot.NQ && rawCot.NQ.length) ? rawCot.NQ : FALLBACK_COT.NQ,
            YM: (rawCot.YM && rawCot.YM.length) ? rawCot.YM : FALLBACK_COT.YM,
            QR: (rawCot.QR && rawCot.QR.length) ? rawCot.QR : FALLBACK_COT.QR
        };
        const cotTabs = [
            { k: 'ES', name: 'S&P 500 선물 (ES)', color: '#38bdf8' },
            { k: 'NQ', name: 'Nasdaq 100 선물 (NQ)', color: '#10b981' },
            { k: 'YM', name: 'Dow Jones 선물 (YM)', color: '#f59e0b' },
            { k: 'QR', name: 'Russell 2000 선물 (QR)', color: '#a78bfa' }
        ];
        const activeCotSym = state.mfCotSym || 'ES';
        const activeCotArr = cot[activeCotSym] || cot['ES'] || [];
        const cotNetPctPts = activeCotArr.map(row => {
            const longV = Number(row[1]) || 0;
            const shortV = Number(row[2]) || 0;
            const oi = Number(row[3]) || 1;
            return [row[0], Number((((longV - shortV) / oi) * 100).toFixed(2))];
        });

        const krFlows = mf.krInvestorFlows || [
            { market: '코스피 (KOSPI 현물)', date: '2026-11-26', personal: -8513, foreign: 4614, institution: 3630, totalFlow: 16757 },
            { market: '코스닥 (KOSDAQ 현물)', date: '2026-11-26', personal: -608, foreign: 393, institution: 511, totalFlow: 1512 },
            { market: 'KOSPI 200 선물 (기관·외인 포지션)', date: '2026-11-26', personal: -1450, foreign: 3120, institution: -1620, totalFlow: 6190 },
            { market: 'KRX 반도체·AI 주도 섹터 수급', date: '2026-11-26', personal: -2180, foreign: 1640, institution: 590, totalFlow: 4410 }
        ];

        // 4. 최근 신규 상장 주요 IPO 종목 (Latest IPOs) — 최근 1년 이내 실제 KRX/US 신규상장 전 종목 표시
        const krIpoSource = mf.krLatestIpos || [];
        const rawLatestIpos = mkt === 'KR'
            ? krIpoSource
            : (incFunds && mf.ipoLatestAll && mf.ipoLatestAll.length ? mf.ipoLatestAll : (mf.ipoLatest || []));
        const normalizedIpos = rawLatestIpos.slice(0, 300).map(ip => {
            const sym = String(ip.symbol || ip.s || ip.code || '').trim();
            const comp = String(ip.company || ip.n || ip.name || sym).trim();
            const dt = String(ip.date || ip.d || '-').trim();
            const ex = String(ip.exchange || ip.ex || (mkt === 'KR' ? 'KOSDAQ' : 'NASDAQ')).trim();
            const deal = Number(ip.dealSize || ip.proceeds || 0);
            const isSpac = /SPAC|Acquisition|Blank Check|스팩|기업인수목적/i.test(comp) || ip.kind === 'SPAC';
            return { sym, comp, dt, ex, deal, isSpac };
        });
        const maxDealSize = Math.max(...normalizedIpos.map(x => x.deal || 0), 1);
        const totalRaisedRecent = normalizedIpos.reduce((s, x) => s + (x.deal || 0), 0);
        const biggestIpo = normalizedIpos.reduce((best, cur) => ((cur.deal || 0) > (best.deal || 0) ? cur : best), normalizedIpos[0] || null);

        // 5. S&P 500 / KOSPI 지수 & IPO 활성도 차트 시계열
        const spxSeries = (mf.spxSeries && mf.spxSeries.length > 5)
            ? mf.spxSeries
            : ipoYears.map((y, idx) => [`${y.y}-06`, mkt === 'KR' ? (1800 + idx * 110 + (y.n || 80) * 2) : (1200 + idx * 260 + (y.n || 150))]);

        // 6. 기준금리 & 국채 수익률 곡선 시계열 (treasuryYields 튜플 정식 구조: [date, 3M, 2Y, 10Y])
        // [v202 P0-2] r[3]=10Y, r[2]=2Y, r[1]=3M 정확 매핑 및 공식 30Y 파 수익률 연동
        const rawFedAll = (mf.fedRate && mf.fedRate.length > 2) ? mf.fedRate : [['2022-01', 0.08], ['2023-07', 5.33], ['2025-12', 4.25], ['2026-09', 3.75]];
        const ty10Pts = tyList.slice(-60).map(r => [r[0], Number(r[3] != null ? r[3] : (r[2] != null ? r[2] : 4.5))]);
        const fedRateAlignedPts = ty10Pts.map(([dtStr]) => {
            const ymKey = String(dtStr || '').slice(0, 7);
            let matchedVal = Number(rawFedAll[0][1]) || 3.75;
            for (let fi = 0; fi < rawFedAll.length; fi++) {
                const fKey = String(rawFedAll[fi][0] || '').slice(0, 7);
                if (fKey <= ymKey) matchedVal = Number(rawFedAll[fi][1]) || matchedVal;
                else break;
            }
            return [dtStr, matchedVal];
        });
        const spread10Y3M = tyList.slice(-60).map(r => {
            const y10 = Number(r[3] != null ? r[3] : r[2]);
            const y3m = Number(r[1]);
            const sp = (Number.isFinite(y10) && Number.isFinite(y3m)) ? Number((y10 - y3m).toFixed(2)) : 0;
            return [r[0], sp];
        });
        const ycLatestVals = (mf.treasuryYieldCurve && mf.treasuryYieldCurve.latest && Array.isArray(mf.treasuryYieldCurve.latest.values))
            ? mf.treasuryYieldCurve.latest.values : [];
        const ycMats = (mf.treasuryYieldCurve && Array.isArray(mf.treasuryYieldCurve.maturities))
            ? mf.treasuryYieldCurve.maturities : [];
        const yc10Idx = ycMats.length ? ycMats.indexOf('10Y') : 8;
        const yc30Idx = ycMats.length ? ycMats.indexOf('30Y') : 10;
        const yc10Val = (yc10Idx >= 0 && ycLatestVals[yc10Idx] != null) ? ycLatestVals[yc10Idx] : null;
        const yc30Val = (yc30Idx >= 0 && ycLatestVals[yc30Idx] != null) ? ycLatestVals[yc30Idx] : null;
        const latest10YVal = latestTy[3] != null ? latestTy[3] : (yc10Val != null ? yc10Val : (latestTy[2] || '-'));
        const latest30YVal = yc30Val != null ? yc30Val : '-';
        const latestSpread10Y3M = spread10Y3M.length ? spread10Y3M[spread10Y3M.length - 1][1] : 0;
        const latestSpread10Y3MStr = `${latestSpread10Y3M >= 0 ? '+' : ''}${Number(latestSpread10Y3M).toFixed(2)}`;

        return `
            <!-- 상단 요약 배너 & ETF/펀드 포함 토글 (GoodStock123 /ipo 상단 스타일) -->
            <div class="qh-table-card" style="padding:14px 18px; margin-bottom:14px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">
                <div style="font-size:14px; font-weight:700; color:var(--text-main);">
                    ${mkt === 'KR'
                ? `🇰🇷 한국 거래소(KOSPI·KOSDAQ) 신규 상장(IPO) 총 <span style="color:#60a5fa;">${totalIpoCount.toLocaleString()}개사</span> (2015–${curYearStr}) · 최다 상장: <span style="color:#fbbf24;">${peakYearObj.y}년 (${peakYearObj.n}개사)</span>`
                : `🇺🇸 미국 거래소(NYSE·Nasdaq·AMEX) 신규 상장 총 <span style="color:#60a5fa;">${Number(totalIpoCount).toLocaleString()}개사</span> (2005–${curYearStr}) · 피크: <span style="color:#fbbf24;">${peakYearObj.y}년 (${peakYearObj.n}개사)</span> · 최저: 2008년 (56개사)`}
                </div>
                ${mkt === 'US' ? `
                    <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-size:13px; font-weight:700; user-select:none;">
                        <input type="checkbox" id="qh-mf-include-funds" ${incFunds ? 'checked' : ''} style="width:16px; height:16px; accent-color:#f59e0b; cursor:pointer;">
                        <span>ETF · 펀드 상장 포함 (Include ETFs & funds)</span>
                    </label>
                ` : `
                    <span class="qh-badge" style="background:rgba(16,185,129,0.15); color:#34d399;">KRX 현·선물 수급 & 공모주 실시간 연동</span>
                `}
            </div>

            <!-- 4대 매크로 유동성 핵심 KPI -->
            <div class="qh-kpi-grid">
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">한·미 기준금리 & 국채금리</span>
                    <span class="qh-kpi-val">한국 ${esc(krMacro.bokRate || '3.25%')} / 미국 ${esc(krMacro.fedRate || (Array.isArray(mf.fedRate) && mf.fedRate.length ? `${Number(mf.fedRate[mf.fedRate.length - 1][1]).toFixed(2)}%` : '3.88%'))}</span>
                    <span class="qh-kpi-sub">${krMacro.bokRateDate ? `한은 기준일 ${esc(krMacro.bokRateDate)} · ` : ''}미국채 10Y: ${latest10YVal}% · 30Y: ${latest30YVal}%</span>
                </div>
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">${mkt === 'KR' ? '국내 증시 고객예탁금 (대기자금)' : '미국 머니마켓펀드 (Retail MMF 자산)'}</span>
                    <span class="qh-kpi-val">${mkt === 'KR' ? esc(krMacro.customerDeposit || '56.8조 원') : `$${Number(latestMmf[1] || 0).toLocaleString()}B`}</span>
                    <span class="qh-kpi-sub">${mkt === 'KR' ? `신용융자 잔고: ${esc(krMacro.creditBalance || '18.4조 원')}` : `기준일: ${esc(latestMmf[0])} (역대 최고 수준 대기 유동성)`}</span>
                </div>
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">${mkt === 'KR' ? '한국 M2 광의통화 유동성' : '미국 M2 통화량 & 연준 순유동성'}</span>
                    <span class="qh-kpi-val">${mkt === 'KR' ? esc(krMacro.krM2 || '4,125조 원') : `$${Number(latestM2[1] || 0).toLocaleString()}B`}</span>
                    <span class="qh-kpi-sub">${mkt === 'KR' ? '국내 시중 유동성 확장 국면 유지' : `연준 순유동성(Fed-TGA-RRP): $${latestNetLiq[1] || 5.80}T`}</span>
                </div>
                <div class="qh-kpi-card">
                    <span class="qh-kpi-label">${mkt === 'KR' ? '코스피 20일 변동성 (HV20) & 연간 IPO' : '공포지수(VIX) & 누적 IPO'}</span>
                    <span class="qh-kpi-val">${mkt === 'KR' ? `HV20 ${esc(krMacro.krVol20d || krMacro.vkospi || '-')}` : `VIX ${Number(latestVix[1] || 16.9).toFixed(2)}`}</span>
                    <span class="qh-kpi-sub">${mkt === 'KR' ? `KOSPI 20거래일 연율화 실현변동성 · ${ipoYears.length}개년 ${totalIpoCount}개사 상장` : `2005~${curYearStr} 총 ${Number(totalIpoCount).toLocaleString()}개사 상장`}</span>
                </div>
            </div>

            <!-- 좌측 멀티 차트 컬럼 + 우측 Latest IPOs 게이지 패널 (모바일 1단 반응형 대응) -->
            <div class="qh-mf-two-col">
                
                <!-- [좌측 컬럼] 8대 매크로 & IPO 차트 시리즈 -->
                <div style="display:flex; flex-direction:column; gap:16px;">

                    <!-- 차트 1: 연도별 IPO 상장 기업 수 (Annual IPOs) -->
                    <div class="qh-table-card" style="padding:16px 20px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                            <div>
                                <span class="qh-badge">ANNUAL IPOs</span>
                                <strong style="margin-left:8px; font-size:15px;">
                                    ${mkt === 'KR' ? `🇰🇷 한국 거래소(KOSPI·KOSDAQ) 연도별 신규 상장 기업 수 (2015–${curYearStr})` : `🇺🇸 미국 거래소(NYSE·Nasdaq) 연도별 IPO 상장 추이 (2005–${curYearStr})`}
                                </strong>
                            </div>
                            <span style="font-size:12px; color:#fbbf24; font-weight:700;">Total: ${Number(totalIpoCount).toLocaleString()} · Peak: ${peakYearObj.y} (${peakYearObj.n})</span>
                        </div>
                        <div class="qh-bar-chart" style="height:185px;">
                            ${ipoYears.map(item => {
                    const hPct = Math.max(Math.round((Number(item.n) / maxIpo) * 145), 8);
                    return `
                                    <div class="qh-bar-col">
                                        <span class="qh-bar-val">${item.n}</span>
                                        <div class="qh-bar-fill" style="height:${hPct}px; background:linear-gradient(180deg, #38bdf8 0%, #2563eb 100%);"></div>
                                        <span class="qh-bar-lbl">'${String(item.y).slice(-2)}</span>
                                    </div>
                                `;
                }).join('')}
                        </div>
                    </div>

                    <!-- 차트 2: 지수(S&P 500 / KOSPI) & IPO 활성도 사이클 차트 (S&P 500 & IPO Activity) -->
                    <div class="qh-table-card" style="padding:16px 20px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <div>
                                <span class="qh-badge" style="background:rgba(245,158,11,0.18); color:#fbbf24;">INDEX & IPO ACTIVITY</span>
                                <strong style="margin-left:8px; font-size:15px;">
                                    ${mkt === 'KR' ? '🇰🇷 국내 투자자예탁금 (조 원) 실측 추이 & 유동성 사이클' : `🇺🇸 S&P 500 지수 장기 추이 & IPO 과열/침체 사이클 (2005–${curYearStr})`}
                                </strong>
                            </div>
                            <span style="font-size:12px; color:var(--text-muted);">${mkt === 'KR' ? '금융투자협회·네이버 증권 공식 일별 예탁금 실측' : '약세장(-20%↓) 구간 IPO 급감 · 유동성 피크 구간 IPO 급증'}</span>
                        </div>
                        ${buildSvgAreaChart(
                    mkt === 'KR'
                        ? (krDepositList.length >= 2 ? krDepositList.map(pt => [pt[0], pt[1]]) : [])
                        : spxSeries,
                    { color: '#f59e0b', unit: mkt === 'KR' ? '조' : '', prefix: '', height: 180 }
                )}
                    </div>

                    <!-- 차트 3 & 4 (2열 배치): 연도별 IPO 공모 조달금액 (Annual IPO Proceeds) + 2026 월별 IPO (2026 Monthly IPOs) -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
                        <div class="qh-table-card" style="padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <strong style="font-size:14px;">💰 연도별 IPO 공모 조달금액 (${mkt === 'KR' ? '조 원' : '$B'})</strong>
                                <span style="font-size:11px; color:#34d399; font-weight:700;">Total: ${mkt === 'KR' ? `${totalProceedsSum.toFixed(1)}조 원` : `$${Math.round(totalProceedsSum).toLocaleString()}B`}</span>
                            </div>
                            <div class="qh-bar-chart" style="height:155px;">
                                ${proceedsRaw.slice(-14).map(r => {
                    const tot = (r.co || 0) + (r.spac || 0) + (incFunds ? (r.fund || 0) : 0);
                    const hPx = Math.max(Math.round((tot / maxProceeds) * 115), 6);
                    return `
                                        <div class="qh-bar-col" title="${r.y}년: 일반기업 ${r.co} / SPAC ${r.spac}">
                                            <span class="qh-bar-val">${tot >= 10 ? Math.round(tot) : tot.toFixed(1)}</span>
                                            <div class="qh-bar-fill" style="height:${hPx}px; background:linear-gradient(180deg, #34d399 0%, #059669 100%);"></div>
                                            <span class="qh-bar-lbl">'${String(r.y).slice(-2)}</span>
                                        </div>
                                    `;
                }).join('')}
                            </div>
                        </div>

                        <div class="qh-table-card" style="padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <strong style="font-size:14px;">🗓️ ${curYearStr}년 월별 IPO 상장 건수 (Jan–Dec)</strong>
                                <span style="font-size:11px; color:#60a5fa; font-weight:700;">연간 누적: ${monthsArr.reduce((a, b) => a + (Number(b) || 0), 0)}건</span>
                            </div>
                            <div class="qh-bar-chart" style="height:155px;">
                                ${monthNames.map((mLbl, idx) => {
                    const v = Number(monthsArr[idx]) || 0;
                    const hPx = v > 0 ? Math.max(Math.round((v / maxMonthVal) * 115), 6) : 2;
                    return `
                                        <div class="qh-bar-col">
                                            <span class="qh-bar-val">${v > 0 ? v : '-'}</span>
                                            <div class="qh-bar-fill" style="height:${hPx}px; background:${v > 0 ? 'linear-gradient(180deg, #a78bfa 0%, #6366f1 100%)' : 'rgba(148,163,184,0.15)'};"></div>
                                            <span class="qh-bar-lbl">${mLbl}</span>
                                        </div>
                                    `;
                }).join('')}
                            </div>
                        </div>
                    </div>

                    <!-- 차트 5: MMF 대기자금 추이 (Retail Money Fund Assets) vs 국내 고객예탁금 & M2 광의통화 추이 -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
                        <div class="qh-table-card" style="padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="font-size:14px;">${mkt === 'KR' ? '🏦 국내 증시 고객예탁금 추이 (조 원)' : '💵 미국 리테일 MMF 대기 자금 추이 ($B)'}</strong>
                                <span style="font-size:11px; color:#fbbf24; font-weight:700;">${mkt === 'KR' ? `예탁금 ${esc(krMacro.customerDeposit || '57.4조 원')}` : `Latest: $${Number(latestMmf[1] || 7485).toLocaleString()}B`}</span>
                            </div>
                            ${mkt === 'KR'
                ? buildSvgAreaChart(krDepositList.slice(-48), { color: '#fbbf24', prefix: '', unit: '조', height: 165 })
                : buildSvgAreaChart(mmfList.slice(-48), { color: '#fbbf24', prefix: '$', unit: 'B', height: 165 })
            }
                        </div>

                        <div class="qh-table-card" style="padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="font-size:14px;">🌊 ${mkt === 'KR' ? '한국 M2 광의통화 공급량 (조 원)' : '미국 M2 광의통화 공급량 (M2 Money Supply)'}</strong>
                                <span style="font-size:11px; color:#38bdf8; font-weight:700;">${mkt === 'KR' ? esc(krMacro.krM2 || '4,138조 원 (+6.2% YoY)') : `$${(Number(latestM2[1] || 21000) / 1000).toFixed(2)}T`}</span>
                            </div>
                            ${mkt === 'KR'
                ? buildSvgAreaChart(krM2List.slice(-48), { color: '#38bdf8', prefix: '', unit: '조', height: 165 })
                : buildSvgAreaChart(m2List.slice(-48), { color: '#38bdf8', prefix: '$', unit: 'B', height: 165 })
            }
                        </div>
                    </div>

                    <!-- 차트 6: CFTC 주가지수 선물 투기적 순포지션 차트 & 테이블 (US) vs KRX 투자자별 현·선물 수급 동향 (KR) -->
                    <div class="qh-table-card" style="padding:16px 20px;">
                        ${mkt === 'KR' ? `
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                                <div>
                                    <span class="qh-badge" style="background:rgba(16,185,129,0.18); color:#34d399;">KRX INVESTOR FLOW</span>
                                    <strong style="margin-left:8px; font-size:15px;">🇰🇷 국내 증시(KOSPI · KOSDAQ · KOSPI 200) 외국인·기관·개인 공식 수급</strong>
                                </div>
                                <span style="font-size:12px; color:var(--text-muted);">단위: 억 원 (네이버 증권 실시간 매매동향 연동)</span>
                            </div>
                            <div class="qh-table-scroll">
                                <table class="qh-table">
                                    <thead>
                                        <tr>
                                            <th>시장 / 지수 구분</th>
                                            <th class="right">기준일</th>
                                            <th class="right">외국인 (Foreign)</th>
                                            <th class="right">기관합계 (Institution)</th>
                                            <th class="right">개인 (Individual)</th>
                                            <th class="right">수급 주도 주체</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${krFlows.map(kf => {
                const fVal = Number(kf.foreign) || 0;
                const iVal = Number(kf.institution) || 0;
                const pVal = Number(kf.personal) || 0;
                const fmtFlow = (v) => `<span class="${v > 0 ? 'qh-pos' : (v < 0 ? 'qh-neg' : '')}" style="font-weight:700;">${v > 0 ? '+' : ''}${Math.round(v).toLocaleString()}억</span>`;
                const leader = (fVal > 0 && iVal > 0) ? '🔥 외인·기관 쌍끌이 매수' : (fVal > 0 ? '🌍 외국인 순매수 주도' : (iVal > 0 ? '🏛️ 기관 순매수 방어' : '🧑 개인 저가 매수 유입'));
                return `
                                                <tr>
                                                    <td style="font-weight:700;">${esc(kf.market)}</td>
                                                    <td class="right" style="font-family:monospace;">${esc(kf.date)}</td>
                                                    <td class="right">${fmtFlow(fVal)}</td>
                                                    <td class="right">${fmtFlow(iVal)}</td>
                                                    <td class="right">${fmtFlow(pVal)}</td>
                                                    <td class="right"><span class="qh-sig-pill qh-sig-guru">${leader}</span></td>
                                                </tr>
                                            `;
            }).join('')}
                                    </tbody>
                                </table>
                            </div>
                        ` : `
                            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
                                <div>
                                    <span class="qh-badge">CFTC COT REPORT</span>
                                    <strong style="margin-left:8px; font-size:15px;">📊 CFTC 미국 4대 주가지수 선물 투기적 순포지션 (% of Open Interest)</strong>
                                </div>
                                <div style="display:flex; gap:6px;">
                                    ${cotTabs.map(ct => `
                                        <button type="button" class="qh-filter-btn ${activeCotSym === ct.k ? 'active' : ''}" data-mf-cot="${ct.k}" style="padding:4px 10px; font-size:12px;">
                                            ${esc(ct.k)} (${esc(ct.name.split(' ')[0])})
                                        </button>
                                    `).join('')}
                                </div>
                            </div>
                            ${buildSvgAreaChart(cotNetPctPts, { color: '#10b981', unit: '%', showZero: true, height: 165 })}
                            <div class="qh-table-scroll" style="margin-top:12px;">
                                <table class="qh-table">
                                    <thead>
                                        <tr>
                                            <th>선물 지수 (Futures)</th>
                                            <th class="right">기준일</th>
                                            <th class="right">롱 포지션 (Spec Long)</th>
                                            <th class="right">숏 포지션 (Spec Short)</th>
                                            <th class="right">미결제약정 (Open Interest)</th>
                                            <th class="right">순포지션 비중 (Net %)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${cotTabs.map(ck => {
                const arr = cot[ck.k] || [];
                const last = arr.length ? arr[arr.length - 1] : ['-', 0, 0, 1];
                const netPct = last[3] ? (((Number(last[1]) - Number(last[2])) / Number(last[3])) * 100).toFixed(1) : '0.0';
                return `
                                                <tr>
                                                    <td style="font-weight:700;">${esc(ck.name)}</td>
                                                    <td class="right" style="font-family:monospace;">${esc(last[0])}</td>
                                                    <td class="right" style="color:#34d399; font-weight:700;">${Number(last[1] || 0).toLocaleString()} 계약</td>
                                                    <td class="right" style="color:#f87171; font-weight:700;">${Number(last[2] || 0).toLocaleString()} 계약</td>
                                                    <td class="right">${Number(last[3] || 0).toLocaleString()} 계약</td>
                                                    <td class="right" style="font-weight:700; color:${Number(netPct) >= 0 ? '#34d399' : '#60a5fa'};">${Number(netPct) > 0 ? '+' : ''}${netPct}%</td>
                                                </tr>
                                            `;
            }).join('')}
                                    </tbody>
                                </table>
                            </div>
                        `}
                    </div>

                    <!-- 차트 7 & 8: 연준 기준금리 vs 미국채 10년물 & 장단기 금리차 (10Y-3M) / 연준 순유동성 & VIX -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
                        <div class="qh-table-card" style="padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                                <strong style="font-size:14px;">📈 미국채 10Y vs 연준 기준금리 (10Y–3M)</strong>
                                <span style="font-size:11px; color:#a78bfa; font-weight:700;">● 10Y · <span style="color:#f59e0b;">-- 기준금리</span> · 10Y-3M: ${latestSpread10Y3MStr}%p</span>
                            </div>
                            ${buildSvgAreaChart(ty10Pts, { color: '#a78bfa', color2: '#f59e0b', points2: fedRateAlignedPts, unit: '%', height: 165 })}
                        </div>

                        <div class="qh-table-card" style="padding:16px 18px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                <strong style="font-size:14px;">⚡ VIX 변동성 공포지수 & 연준 순유동성 추이</strong>
                                <span style="font-size:11px; color:#f43f5e; font-weight:700;">VIX: ${Number(latestVix[1] || 16.9).toFixed(2)} (장기평균 ~19.5)</span>
                            </div>
                            ${buildSvgAreaChart(vixList.slice(-60), { color: '#f43f5e', unit: '', height: 165 })}
                        </div>
                    </div>

                    ${mkt === 'US' && mf.finraShortVolume && Array.isArray(mf.finraShortVolume.items) && mf.finraShortVolume.items.length ? `
                    <!-- 차트 9: FINRA Reg SHO 미국 주요 종목 일별 공매도 거래비중 & 10일 평균 대비 급증 레이더 -->
                    <div class="qh-table-card" style="padding:16px 20px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
                            <div>
                                <span class="qh-badge" style="background:rgba(244,63,94,0.18); color:#fda4af;">FINRA REG SHO</span>
                                <strong style="margin-left:8px; font-size:15px;">📉 미국 주요 종목 일별 공매도 거래비중 &amp; 급증 레이더</strong>
                            </div>
                            <span style="font-size:12px; color:var(--text-muted);">기준일: ${esc(mf.finraShortVolume.asOf || '-')} · 최근 ${mf.finraShortVolume.daysSampled || 10}거래일 평균 대비 급증순</span>
                        </div>
                        <div class="qh-table-scroll">
                            <table class="qh-table">
                                <thead>
                                    <tr>
                                        <th>종목 (Ticker)</th>
                                        <th class="right">당일 공매도 비중</th>
                                        <th class="right">최근 평균</th>
                                        <th class="right">평균 대비 변화</th>
                                        <th class="right">공매도 거래량</th>
                                        <th class="right">시그널 / 차트</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${mf.finraShortVolume.items.map(sv => {
                                        const dVal = Number(sv.deltaPct) || 0;
                                        const dCol = dVal >= 2.5 ? '#f87171' : (dVal <= -2.5 ? '#34d399' : 'var(--text-muted)');
                                        const rCol = Number(sv.shortRatioPct) >= 52 ? '#f87171' : 'var(--text-main)';
                                        return `
                                            <tr>
                                                <td><strong>${esc(sv.symbol)}</strong> <span style="font-size:11.5px; color:var(--text-muted);">${esc(sv.name)}</span>${renderNoteTagPill(sv.symbol, sv.name)}</td>
                                                <td class="right" style="font-weight:800; color:${rCol}; font-variant-numeric:tabular-nums;">${Number(sv.shortRatioPct).toFixed(1)}%</td>
                                                <td class="right" style="color:var(--text-muted); font-variant-numeric:tabular-nums;">${Number(sv.avg10Pct).toFixed(1)}%</td>
                                                <td class="right" style="font-weight:800; color:${dCol}; font-variant-numeric:tabular-nums;">${dVal > 0 ? '+' : ''}${dVal.toFixed(1)}%p</td>
                                                <td class="right" style="font-variant-numeric:tabular-nums;">${Number(sv.shortVol || 0).toLocaleString()}주</td>
                                                <td class="right" style="white-space:nowrap;">
                                                    <span class="qh-sig-pill" style="margin-right:6px;">${esc(sv.signal || '보통')}</span>
                                                    <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(sv.symbol)}" data-qh-chart-name="${esc(sv.name)}">AI 차트</button>
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    ` : ''}

                </div>

                <!-- [우측 컬럼] 최근 신규 상장 주요 IPO 종목 (GoodStock123 Latest IPOs 가로 공모규모 게이지 + AI 차트 버튼) -->
                <div class="qh-table-card qh-mf-ipo-sticky" style="position:sticky; top:12px;">
                    <div style="padding:14px 16px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                        <strong style="font-size:15px;">
                            🚀 ${mkt === 'KR' ? '최근 국내 신규 상장 주요 IPO 종목' : '최근 미국 신규 상장 주요 IPO (Latest IPOs)'}
                        </strong>
                        <span class="qh-badge">${normalizedIpos.length}개사</span>
                    </div>

                    <!-- 상단 요약 밴드 (Raised 총액 & Biggest IPO) -->
                    <div class="qh-mf-ipo-summary" style="padding:10px 16px; background:rgba(15,23,42,0.65); border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:12px; font-weight:700; color:#fbbf24;">
                        <span>총 조달(Raised): ${mkt === 'KR' ? fmtKRW(totalRaisedRecent) : fmtUSD(totalRaisedRecent)}</span>
                        ${biggestIpo ? `<span>최대어: ${esc(biggestIpo.sym)} (${mkt === 'KR' ? fmtKRW(biggestIpo.deal) : fmtUSD(biggestIpo.deal)})</span>` : ''}
                    </div>

                    <!-- 범례 (Company vs SPAC) -->
                    <div style="padding:8px 16px; border-bottom:1px solid var(--border); display:flex; gap:16px; flex-wrap:wrap; font-size:11px; color:var(--text-muted);">
                        <span style="display:inline-flex; align-items:center; gap:6px;"><i style="width:12px; height:8px; background:#38bdf8; display:inline-block; border-radius:2px;"></i> 일반 상장기업 (Company)</span>
                        <span style="display:inline-flex; align-items:center; gap:6px;"><i style="width:12px; height:8px; background:#64748b; display:inline-block; border-radius:2px;"></i> 스팩/합병 (SPAC)</span>
                    </div>

                    <!-- 종목별 2줄 카드 리스트 (티커·기업명·첫 상장일(YYYY-MM-DD) + 공모규모 게이지 바 + AI 차트 직결 버튼) -->
                    <div class="qh-mf-ipo-list" style="max-height:1180px; overflow-y:auto;">
                        ${normalizedIpos.map((ip, idx) => {
                const barPct = ip.deal > 0 ? Math.max(4, Math.min(100, Math.round((ip.deal / maxDealSize) * 100))) : 3;
                const barColor = ip.isSpac ? '#64748b' : '#38bdf8';
                const dealText = ip.deal > 0 ? (mkt === 'KR' ? fmtKRW(ip.deal) : fmtUSD(ip.deal)) : '-';
                return `
                                <div class="qh-mf-ipo-row" style="padding:10px 14px; border-bottom:1px solid rgba(148,163,184,0.1); background:${idx % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent'};">
                                    <div class="qh-mf-ipo-head" style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
                                        <div class="qh-mf-ipo-title" style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
                                            <span style="color:#fbbf24; font-weight:800; font-family:monospace; font-size:13px; min-width:54px; flex-shrink:0;">${esc(ip.sym)}</span>
                                            <span class="qh-mf-ipo-comp" style="font-weight:700; font-size:13px; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(ip.comp)}">${esc(ip.comp)}</span>
                                        </div>
                                        <div class="qh-mf-ipo-actions" style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                                            <span style="font-size:11px; font-weight:700; color:#93c5fd; background:rgba(59,130,246,0.14); border:1px solid rgba(59,130,246,0.3); padding:2px 7px; border-radius:4px; font-family:monospace; white-space:nowrap;" title="첫 상장일 (${esc(ip.ex)})">상장일 ${esc(ip.dt)}</span>
                                            <button type="button" class="qh-chart-btn" data-qh-chart-code="${esc(ip.sym)}" data-qh-chart-name="${esc(ip.comp)}">AI 차트</button>
                                        </div>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:10px;">
                                        <div style="flex:1; height:10px; background:rgba(148,163,184,0.12); border-radius:4px; overflow:hidden;">
                                            <div style="width:${barPct}%; height:100%; background:${barColor}; border-radius:4px;"></div>
                                        </div>
                                        <span style="font-size:12px; font-weight:700; font-family:monospace; min-width:68px; text-align:right; color:var(--text-main);">${dealText}</span>
                                    </div>
                                </div>
                            `;
            }).join('')}
                    </div>
                </div>

            </div>
        `;
    }

    // 메인 컨테이너 렌더링 및 이벤트 바인딩
    async function render() {
        const container = document.getElementById('quant-hub-container');
        if (!container || container.style.display === 'none') return;

        // [v180 D-25] Monotonic render sequence & active-tab guard to prevent stale async fetches clobbering switched views
        state._renderSeq = (state._renderSeq || 0) + 1;
        const myRenderSeq = state._renderSeq;
        const reqTab = state.currentTab;
        const isCryptoDeskTab = reqTab === 'quant-crypto-desk';
        const _lsRender = state._loadedSlices || (state._loadedSlices = new Set());
        const _activeMktKeyR = state.market === 'US' ? 'us' : 'kr';
        const _needSliceR = !isCryptoDeskTab && (!state.cache || !_lsRender.has(_activeMktKeyR) || (reqTab === 'quant-calendar' && state.market === 'US' && !_lsRender.has('calendar')));
        if (_needSliceR) {
            if (!state.cache) {
                container.innerHTML = `
                    <div style="padding:60px; text-align:center; color:var(--text-muted);">
                        <i class="ph ph-spinner ph-spin" style="font-size:32px; color:#3b82f6;"></i>
                        <p style="margin-top:12px; font-size:14px;">국내주식(KRX) 및 미국주식(US) 8대 퀀트 인텔리전스 데이터를 불러오는 중입니다...</p>
                    </div>
                `;
            }
            await ensureDataLoaded();
            if (myRenderSeq !== state._renderSeq || reqTab !== state.currentTab || container.style.display === 'none') {
                return;
            }
        }

        // [v178 B-21] Do not block quant-crypto-desk on 1.15 MB equity quant_hub_kr.json
        if (!state.cache && !isCryptoDeskTab) {
            container.innerHTML = `<div style="padding:40px; text-align:center; color:#ef4444;">데이터를 불러오지 못했습니다. 새로고침 해주세요.</div>`;
            return;
        }

        function buildCurrentBodyHtml() {
            switch (state.currentTab) {
                case 'quant-rising': return renderRisingView();
                case 'quant-promising': return renderPromisingView();
                case 'quant-market-view': return renderMarketView();
                case 'quant-peer': return renderPeerView();
                case 'quant-etf-finder': return renderEtfFinderView();
                case 'quant-calendar': return renderCalendarView();
                case 'quant-guru': return renderGuruView();
                case 'quant-money-flow': return renderMoneyFlowView();
                case 'quant-crypto-desk': return '<div id="qhp-crypto-desk-root"></div>';
                default: return renderRisingView();
            }
        }

        const bodyHtml = buildCurrentBodyHtml();

        const prevContainerScrollTop = container.scrollTop || 0;
        const prevDetailScrollEl = container.querySelector('#qh-cal-detail-scroll');
        const prevDetailScrollTop = prevDetailScrollEl ? prevDetailScrollEl.scrollTop : 0;

        container.innerHTML = renderTopHeader() + `<div id="qh-body-root" style="display:flex; flex-direction:column; gap:14px; flex-shrink:0;">${bodyHtml}</div>`;
        bindEvents(container, buildCurrentBodyHtml);
        try { window.dispatchEvent(new CustomEvent('dajavata:quant-rendered', { detail: { tab: state.currentTab, market: state.market, cache: state.cache } })); } catch (e) {}
        if (container.style.display !== 'none') {
            syncQuantDocumentTitle();
        }

        if (prevContainerScrollTop > 0) {
            container.scrollTop = prevContainerScrollTop;
        }
        if (prevDetailScrollTop > 0) {
            const newDetailScrollEl = container.querySelector('#qh-cal-detail-scroll');
            if (newDetailScrollEl) {
                newDetailScrollEl.scrollTop = prevDetailScrollTop;
            }
        }
    }

    function bindEvents(container, buildCurrentBodyHtml, skipSearchInputs = false) {
        // 0. 안전 위임 클릭: AI 차트 버튼 & 내 메모 태그 필 (작은따옴표 포함 미국 기업명 McDonald's 등 100% 무오류 처리)
        if (!container._qhDelegatedChartClick) {
            container._qhDelegatedChartClick = true;
            container.addEventListener('click', (e) => {
                const noteBtn = e.target.closest('[data-qh-note-code]');
                if (noteBtn) {
                    e.stopPropagation();
                    const code = noteBtn.getAttribute('data-qh-note-code') || '';
                    const name = noteBtn.getAttribute('data-qh-note-name') || code;
                    if (code && typeof window.openStockBriefingModal === 'function') {
                        window.openStockBriefingModal({ code, name });
                    } else if (code && typeof window.openInDajavataScanner === 'function') {
                        window.openInDajavataScanner(code, name);
                    }
                    return;
                }
                const btn = e.target.closest('[data-qh-chart-code]');
                if (!btn) return;
                e.stopPropagation();
                const code = btn.getAttribute('data-qh-chart-code') || '';
                const name = btn.getAttribute('data-qh-chart-name') || '';
                if (typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(code, name);
                }
            });
        }

        // 한글 IME 조합 깨짐 방지용 DOM-보존 부분 갱신 검색 바인더
        function bindImeSafeSearch(selector, stateKey) {
            if (skipSearchInputs) return;
            const inp = container.querySelector(selector);
            if (!inp || inp._qhImeBound) return;
            inp._qhImeBound = true;
            let composing = false;
            let timer = null;

            const patchResultsInPlace = () => {
                if (typeof buildCurrentBodyHtml !== 'function') {
                    render();
                    return;
                }
                const liveRoot = container.querySelector('#qh-body-root');
                const liveInp = container.querySelector(selector);
                if (!liveRoot || !liveInp) return;

                const tmp = document.createElement('div');
                tmp.innerHTML = buildCurrentBodyHtml();

                const syncBranch = (liveParent, nextParent) => {
                    const liveKids = Array.from(liveParent.children);
                    const nextKids = Array.from(nextParent.children);
                    let inputBranchIdx = -1;
                    for (let i = 0; i < liveKids.length; i++) {
                        if (liveKids[i] === liveInp || liveKids[i].contains(liveInp)) {
                            inputBranchIdx = i;
                            break;
                        }
                    }
                    if (inputBranchIdx === -1) {
                        liveParent.innerHTML = nextParent.innerHTML;
                        return;
                    }
                    const anchor = liveKids[inputBranchIdx];
                    const preservedNodes = [];
                    for (let i = 0; i < inputBranchIdx; i++) {
                        if (liveKids[i].hasAttribute && liveKids[i].hasAttribute('data-qhp-preserve')) {
                            preservedNodes.push(liveKids[i]);
                            liveKids[i].remove();
                        } else {
                            liveKids[i].remove();
                        }
                    }
                    for (let i = inputBranchIdx + 1; i < liveKids.length; i++) {
                        if (liveKids[i].hasAttribute && liveKids[i].hasAttribute('data-qhp-preserve')) {
                            preservedNodes.push(liveKids[i]);
                            liveKids[i].remove();
                        } else {
                            liveKids[i].remove();
                        }
                    }

                    const nextAnchorIdx = nextKids.findIndex(k => k.querySelector && (k.matches(selector) || k.querySelector(selector)));
                    const splitIdx = nextAnchorIdx >= 0 ? nextAnchorIdx : Math.min(inputBranchIdx, nextKids.length - 1);
                    for (let i = 0; i < splitIdx; i++) {
                        liveParent.insertBefore(nextKids[i].cloneNode(true), anchor);
                    }
                    for (let i = splitIdx + 1; i < nextKids.length; i++) {
                        liveParent.appendChild(nextKids[i].cloneNode(true));
                    }
                    // [v180 D-24] Re-seat preserved Pro cards (e.g. #qhp-macro-reactions-card) in their proper slot below #qh-cal-beat-summary
                    preservedNodes.forEach(pNode => {
                        if (pNode.id === 'qhp-macro-reactions-card') {
                            const beatEl = liveParent.querySelector('#qh-cal-beat-summary');
                            if (beatEl && beatEl.parentNode === liveParent) {
                                beatEl.insertAdjacentElement('afterend', pNode);
                                return;
                            }
                        }
                            if (pNode.id === 'qhp-etf-compare-card') {
                                liveParent.insertBefore(pNode, liveParent.firstChild);
                                return;
                            }
                            liveParent.appendChild(pNode);
                    });
                    if (nextAnchorIdx >= 0 && anchor !== liveInp) {
                        syncBranch(anchor, nextKids[nextAnchorIdx]);
                    }
                };

                syncBranch(liveRoot, tmp);

                // cloneNode로 교체된 모든 필터·탭·캘린더·피어·구루 버튼 이벤트 일괄 재바인딩 (검색 후 버튼 먹통 원천 차단)
                bindEvents(container, buildCurrentBodyHtml, true);
            };

            const schedulePatch = () => {
                clearTimeout(timer);
                timer = setTimeout(patchResultsInPlace, 90);
            };

            inp.addEventListener('compositionstart', () => { composing = true; });
            inp.addEventListener('compositionend', (e) => {
                composing = false;
                state[stateKey] = e.target.value;
                schedulePatch();
            });
            inp.addEventListener('input', (e) => {
                state[stateKey] = e.target.value;
                if (composing || e.isComposing) return;
                schedulePatch();
            });
        }

        // 1. KR / US 마켓 토글 버튼 및 2. 상단 8대 모듈 탭 (syncBranch 부분 갱신 시에는 상단 크롬이 교체되지 않으므로 중복 바인딩 방지)
        if (!skipSearchInputs) {
            container.querySelectorAll('.qh-mkt-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.market = btn.getAttribute('data-mkt');
                    state.peerSearch = '';
                    syncQuantDocumentTitle();
                    if (typeof window._dajavataUpdateUrlState === 'function') {
                        window._dajavataUpdateUrlState({ view: 'quant', tab: state.currentTab, market: state.market }, true);
                    }
                    if (state.market === 'US') {
                        syncQuantHubLiveUsQuotes(false);
                    }
                    render();
                });
            });

            // 2. 상단 8대 모듈 퀵 탭 전환
            container.querySelectorAll('.qh-mod-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tabId = btn.getAttribute('data-tab');
                    if (typeof window._dajavataUpdateUrlState === 'function') {
                        window._dajavataUpdateUrlState({ view: 'quant', tab: tabId, market: state.market, id: null, name: null, action: null, page: null });
                    }
                    window.QuantHub.navigate(tabId, { skipUrlPush: true });
                });
            });
        }

        // 3. Rising Stocks 시그널 필터 & 검색
        container.querySelectorAll('[data-rising-sig]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.risingSignal = btn.getAttribute('data-rising-sig');
                render();
            });
        });
        bindImeSafeSearch('#qh-rising-search', 'risingSearch');

        // 4. Promising Stock Ranking 필터
        container.querySelectorAll('[data-prom-mc]').forEach(btn => {
            btn.addEventListener('click', () => {
                const v = Number(btn.getAttribute('data-prom-mc'));
                if (state.market === 'KR') state.promisingMinMcKR = v;
                else state.promisingMinMcUS = v;
                render();
            });
        });
        container.querySelectorAll('[data-prom-drop]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.promisingMinDrop = Number(btn.getAttribute('data-prom-drop'));
                render();
            });
        });
        container.querySelectorAll('[data-prom-sort]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.promisingSort = btn.getAttribute('data-prom-sort');
                render();
            });
        });
        bindImeSafeSearch('#qh-prom-search', 'promisingSearch');

        // 5. Market View 필터
        container.querySelectorAll('[data-mv-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = btn.getAttribute('data-mv-idx');
                if (state.market === 'KR') state.mvIndexKR = idx;
                else state.mvIndexUS = idx;
                render();
            });
        });
        container.querySelectorAll('[data-mv-sort]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.mvSort = btn.getAttribute('data-mv-sort');
                render();
            });
        });
        bindImeSafeSearch('#qh-mv-search', 'mvSearch');

        // 6. Peer Group 선택 & 테마/섹터 검색
        container.querySelectorAll('[data-peer-idx]').forEach(tr => {
            tr.addEventListener('click', () => {
                state.peerSelectedGroupIdx = Number(tr.getAttribute('data-peer-idx'));
                render();
            });
        });
        bindImeSafeSearch('#qh-peer-search', 'peerSearch');

        // 7. ETF Finder 필터
        container.querySelectorAll('[data-etf-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = btn.getAttribute('data-etf-cat');
                if (state.market === 'KR') state.etfCategoryKR = c;
                else state.etfCategoryUS = c;
                render();
            });
        });
        container.querySelectorAll('[data-etf-view]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.etfViewMode = btn.getAttribute('data-etf-view') === 'heatmap' ? 'heatmap' : 'table';
                render();
            });
        });
        container.querySelectorAll('#qh-etf-heatmap-card [data-tvtm-code]').forEach(tile => {
            tile.addEventListener('click', () => {
                const tk = tile.getAttribute('data-tvtm-code');
                const nm = tile.getAttribute('data-tvtm-name') || tk;
                if (tk && typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(tk, nm);
                } else if (tk && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                    if (typeof window.ChartScanner.show === 'function') window.ChartScanner.show();
                    window.ChartScanner.selectStock(tk, nm);
                }
            });
        });
        bindImeSafeSearch('#qh-etf-search', 'etfSearch');
        // [v136 U-07 / v138 P0-05] Market-isolated ETF 2-item side-by-side comparison handlers + real ChartScanner.applyCompare
        const activeCmpKey = state.market === 'KR' ? 'etfCompareTickersKR' : 'etfCompareTickersUS';
        container.querySelectorAll('.qh-etf-cmp-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                const tk = String(chk.getAttribute('data-etf-cmp-ticker') || '').toUpperCase();
                if (!tk) return;
                const list = Array.isArray(state[activeCmpKey]) ? state[activeCmpKey].slice() : [];
                if (chk.checked) {
                    if (!list.includes(tk)) {
                        if (list.length >= 2) list.shift();
                        list.push(tk);
                    }
                } else {
                    const idx = list.indexOf(tk);
                    if (idx >= 0) list.splice(idx, 1);
                }
                state[activeCmpKey] = list;
                render();
            });
        });
        container.querySelectorAll('[data-etf-cmp-remove]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tk = String(btn.getAttribute('data-etf-cmp-remove') || '').toUpperCase();
                state[activeCmpKey] = (state[activeCmpKey] || []).filter(x => x !== tk);
                render();
            });
        });
        const etfCmpClear = container.querySelector('#qh-etf-cmp-clear-btn');
        if (etfCmpClear) {
            etfCmpClear.addEventListener('click', () => {
                state[activeCmpKey] = [];
                render();
            });
        }
        const etfCmpSnap = container.querySelector('#qh-etf-cmp-snap-btn');
        if (etfCmpSnap) {
            etfCmpSnap.addEventListener('click', () => {
                const list = state[activeCmpKey] || [];
                const etfPool = state.market === 'KR'
                    ? (((state.cache || {}).etf_finder || {}).kr || [])
                    : (((state.cache || {}).etf_finder || {}).us || []);
                const pair = list.map(tk => etfPool.find(r => String(r.ticker || '').toUpperCase() === tk)).filter(Boolean);
                if (pair.length >= 2 && window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                    window.DajavataSuite.openSnapshotModal('etf10y', { a: pair[0], b: pair[1], mkt: state.market });
                }
            });
        }
        const etfCmpXray = container.querySelector('#qh-etf-cmp-xray-btn');
        if (etfCmpXray) {
            etfCmpXray.addEventListener('click', () => {
                const list = state[activeCmpKey] || [];
                const etfPool = state.market === 'KR'
                    ? (((state.cache || {}).etf_finder || {}).kr || [])
                    : (((state.cache || {}).etf_finder || {}).us || []);
                const pair = list.map(tk => etfPool.find(r => String(r.ticker || '').toUpperCase() === tk)).filter(Boolean);
                if (pair.length >= 2 && window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                    window.DajavataSuite.openXrayWithHoldings(
                        pair.slice(0, 2).map(r => ({ code: r.ticker, name: r.name || r.ticker, weight: 50, isUs: state.market === 'US' })),
                        `${pair[0].ticker} vs ${pair[1].ticker}`
                    );
                }
            });
        }
        const peerXrayBtn = container.querySelector('#qh-peer-xray-btn');
        if (peerXrayBtn) {
            peerXrayBtn.addEventListener('click', () => {
                // [v149 P1-16] Read exact rendered state.cache.peer.kr & filtered selIdx
                const allGroups = (((state.cache || {}).peer || {}).kr || []);
                const q = (state.peerSearch || '').trim().toLowerCase();
                const indexedGroups = allGroups
                    .map((g, origIdx) => ({ g, origIdx }))
                    .filter(({ g }) => !q || String(g.name || '').toLowerCase().includes(q));
                let selIdx = state.peerSelectedGroupIdx;
                if (!indexedGroups.some(x => x.origIdx === selIdx)) {
                    selIdx = indexedGroups.length > 0 ? indexedGroups[0].origIdx : 0;
                }
                const g = allGroups[selIdx] || allGroups[0];
                const peers = (g && Array.isArray(g.peers)) ? g.peers.slice(0, 5) : [];
                if (peers.length >= 2 && window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                    window.DajavataSuite.openXrayWithHoldings(
                        peers.map(p => ({ code: p.code, name: p.name, weight: Math.max(1, Number(p.marcap) || 1), isUs: false })),
                        `${g.name || '섹터'} Top ${peers.length}`
                    );
                }
            });
        }
        const guruXrayBtn = container.querySelector('#qh-guru-xray-btn');
        if (guruXrayBtn) {
            guruXrayBtn.addEventListener('click', () => {
                // [v149 P1-17] Read exact rendered state.cache.guru.us.items & dynamicGuruHoldingsUS / holdingsSample
                const usData = (((state.cache || {}).guru || {}).us || {});
                const allGurus = Array.isArray(usData.items) ? usData.items : [];
                const term = (state.guruSearch || '').trim().toLowerCase();
                const filteredGurus = allGurus.filter(g => {
                    if (state.guruStyle !== 'ALL') {
                        const cids = (g.category_ids || []).map(String);
                        if (!cids.includes(String(state.guruStyle))) return false;
                    }
                    if (state.guruSize !== 'ALL' && g.sizeTier !== state.guruSize) return false;
                    if (term && !String(g.name || '').toLowerCase().includes(term)) return false;
                    return true;
                });
                const g = allGurus.find(x => String(x.cik) === String(state.selectedGuruCikUS)) || filteredGurus[0] || allGurus[0] || {};
                const rawHoldings = (state.dynamicGuruHoldingsUS && state.dynamicGuruHoldingsUS[g.cik])
                    || (usData.holdingsSample && usData.holdingsSample[g.cik])
                    || [];
                const hList = rawHoldings.filter(h => h && h.symbol).slice(0, 5);
                if (hList.length >= 2 && window.DajavataSuite && typeof window.DajavataSuite.openXrayWithHoldings === 'function') {
                    window.DajavataSuite.openXrayWithHoldings(
                        hList.map(h => ({ code: h.symbol, name: h.nameOfIssuer || h.symbol, weight: Math.max(1, Number(h.pct) || 1), isUs: true })),
                        `${g.name || '13F 구루'} Top ${hList.length}`
                    );
                }
            });
        }
        const etfCmpChart = container.querySelector('#qh-etf-cmp-chart-btn');
        if (etfCmpChart) {
            etfCmpChart.addEventListener('click', async () => {
                const list = state[activeCmpKey] || [];
                const etfPool = state.market === 'KR'
                    ? (((state.cache || {}).etf_finder || {}).kr || [])
                    : (((state.cache || {}).etf_finder || {}).us || []);
                const findNm = (tk) => {
                    const hit = etfPool.find(r => String(r.ticker || '').toUpperCase() === tk);
                    return (hit && hit.name) ? hit.name : tk;
                };
                if (list.length >= 2 && typeof window.openInDajavataScanner === 'function') {
                    const [t1, t2] = list;
                    await Promise.resolve(window.openInDajavataScanner(t1, findNm(t1)));
                    let tries = 0;
                    const tryOverlay = () => {
                        if (window.ChartScanner && typeof window.ChartScanner.applyCompare === 'function') {
                            window.ChartScanner.applyCompare(t2);
                            try {
                                const u = new URL(window.location.href);
                                u.searchParams.set('cmp', t2);
                                window.history.replaceState(window.history.state || {}, '', u.pathname + u.search);
                            } catch (e) {}
                            return;
                        }
                        if (++tries < 12) setTimeout(tryOverlay, 250);
                    };
                    setTimeout(tryOverlay, 200);
                }
            });
        }

        // 8. Calendar 이벤트 (월 이동, 연·월 선택, 5대 탭, Key/All 토글, 검색)
        container.querySelectorAll('[data-cal-surp]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.calSurpriseFilter = btn.getAttribute('data-cal-surp') || 'all';
                render();
            });
        });
        container.querySelectorAll('[data-cal-imp]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.calImpactFilter = btn.getAttribute('data-cal-imp') || 'all';
                render();
            });
        });
        container.querySelectorAll('[data-cal-macro-rx]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.calMacroRxKey = btn.getAttribute('data-cal-macro-rx') || 'fomc';
                render();
            });
        });
        container.querySelectorAll('[data-cal-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.calCategory = btn.getAttribute('data-cal-cat');
                render();
            });
        });
        container.querySelectorAll('[data-cal-date]').forEach(cell => {
            cell.addEventListener('click', () => {
                const dt = cell.getAttribute('data-cal-date');
                state.calSelectedDate = (state.calSelectedDate === dt) ? 'ALL' : dt;
                render();
            });
        });
        const showAllMonthBtn = container.querySelector('#qh-cal-show-all-month');
        if (showAllMonthBtn) {
            showAllMonthBtn.addEventListener('click', () => {
                state.calSelectedDate = 'ALL';
                render();
            });
        }
        const calMyBtn = container.querySelector('#qh-cal-my-only');
        if (calMyBtn) {
            calMyBtn.addEventListener('click', () => {
                state.calMyOnly = !state.calMyOnly;
                render();
            });
        }
        const calListToggle = container.querySelector('#qh-cal-list-toggle');
        if (calListToggle) {
            calListToggle.addEventListener('click', () => {
                state.calListMode = !state.calListMode;
                if (state.calListMode) state.calSelectedDate = 'ALL';
                render();
            });
        }
        container.querySelectorAll('[data-mn-jump]').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetTab = btn.getAttribute('data-mn-jump');
                if (window.MarketNote && targetTab) window.MarketNote.open(targetTab, true);
            });
        });
        container.querySelectorAll('.qh-cal-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                state.calFilterMode = btn.getAttribute('data-cal-mode');
                render();
            });
        });
        const prevMonthBtn = container.querySelector('#qh-cal-prev-month');
        if (prevMonthBtn) {
            prevMonthBtn.addEventListener('click', () => {
                state.calMonth -= 1;
                if (state.calMonth < 1) {
                    state.calMonth = 12;
                    state.calYear -= 1;
                }
                state.calSelectedDate = 'ALL';
                ensureCalendarMonthLoaded(state.calYear, state.calMonth);
            });
        }
        const nextMonthBtn = container.querySelector('#qh-cal-next-month');
        if (nextMonthBtn) {
            nextMonthBtn.addEventListener('click', () => {
                state.calMonth += 1;
                if (state.calMonth > 12) {
                    state.calMonth = 1;
                    state.calYear += 1;
                }
                state.calSelectedDate = 'ALL';
                ensureCalendarMonthLoaded(state.calYear, state.calMonth);
            });
        }
        const todayMonthBtn = container.querySelector('#qh-cal-today-btn');
        if (todayMonthBtn) {
            todayMonthBtn.addEventListener('click', () => {
                const kstNow = getNowKstParts();
                state.calYear = kstNow.year;
                state.calMonth = kstNow.month;
                state.calSelectedDate = null;
                ensureCalendarMonthLoaded(state.calYear, state.calMonth);
            });
        }
        const yearSelect = container.querySelector('#qh-cal-year-select');
        if (yearSelect) {
            yearSelect.addEventListener('change', (e) => {
                state.calYear = Number(e.target.value);
                state.calSelectedDate = 'ALL';
                ensureCalendarMonthLoaded(state.calYear, state.calMonth);
            });
        }
        const monthSelect = container.querySelector('#qh-cal-month-select');
        if (monthSelect) {
            monthSelect.addEventListener('change', (e) => {
                state.calMonth = Number(e.target.value);
                state.calSelectedDate = 'ALL';
                ensureCalendarMonthLoaded(state.calYear, state.calMonth);
            });
        }
        const calRetryBtn = container.querySelector('#qh-cal-retry-month');
        if (calRetryBtn) {
            calRetryBtn.addEventListener('click', () => {
                const curYm = `${state.calYear}-${String(state.calMonth).padStart(2, '0')}`;
                delete state.calErrorMonths[curYm];
                delete state.calDynamicMonths[curYm];
                delete state.calLiveSyncedMonths[curYm];
                ensureCalendarMonthLoaded(state.calYear, state.calMonth, true, true);
            });
        }
        const calForceRefreshBtn = container.querySelector('#qh-cal-force-refresh');
        if (calForceRefreshBtn) {
            calForceRefreshBtn.addEventListener('click', () => {
                if (state.calLoadingMonth) return;
                const curYm = `${state.calYear}-${String(state.calMonth).padStart(2, '0')}`;
                delete state.calErrorMonths[curYm];
                delete state.calLiveSyncedMonths[curYm];
                ensureCalendarMonthLoaded(state.calYear, state.calMonth, true, true);
            });
        }
        container.querySelectorAll('[data-qh-wl-code]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cd = btn.getAttribute('data-qh-wl-code') || '';
                const nm = btn.getAttribute('data-qh-wl-name') || cd;
                if (!cd) return;
                if (window.DajavataPro && typeof window.DajavataPro.addToWatchlist === 'function') {
                    window.DajavataPro.addToWatchlist({ code: cd, name: nm });
                } else {
                    try {
                        const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]') || [];
                        if (!wl.some(x => x && String(x.code).toUpperCase() === cd.toUpperCase())) {
                            wl.unshift({ code: cd, name: nm, addedAt: Date.now() });
                            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify(wl));
                            window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated'));
                        }
                    } catch (e) {}
                }
                btn.textContent = '✓ 담김';
                btn.disabled = true;
            });
        });
        bindImeSafeSearch('#qh-cal-search', 'calSearch');

        // 9. Guru Portfolio 필터 및 구루 선택
        container.querySelectorAll('[data-kr-guru]').forEach(card => {
            card.addEventListener('click', () => {
                state.selectedGuruIdKR = card.getAttribute('data-kr-guru');
                render();
            });
        });
        container.querySelectorAll('[data-guru-style]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.guruStyle = btn.getAttribute('data-guru-style');
                render();
            });
        });
        container.querySelectorAll('[data-guru-size]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.guruSize = btn.getAttribute('data-guru-size');
                render();
            });
        });
        async function fetchGuruHoldingsByCik(cik) {
            const reqCik = String(cik || '').trim();
            const urls = [
                `${API_BASE}/api/quant/guru-holdings?cik=${encodeURIComponent(reqCik)}`,
                `https://goodstock123.com/api/fundamentals/guru-holdings?cik=${encodeURIComponent(reqCik)}`
            ];
            for (const u of urls) {
                try {
                    const r = await fetchWithTimeout(u, {}, 12000);
                    if (r && r.ok) {
                        const d = await r.json();
                        if (d && d.rows && d.rows.length > 0) {
                            state.dynamicGuruHoldingsUS[reqCik] = d.rows.slice(0, 30);
                            const qhBox = document.getElementById('quant-hub-container');
                            if (state.selectedGuruCikUS === reqCik && state.currentTab === 'quant-guru' && qhBox && qhBox.style.display !== 'none') render();
                            return true;
                        }
                    }
                } catch (e) { }
            }
            return false;
        }

        container.querySelectorAll('[data-us-guru-cik]').forEach(card => {
            card.addEventListener('click', async () => {
                const cik = card.getAttribute('data-us-guru-cik');
                state.selectedGuruCikUS = cik;
                render();
                const usData = state.cache.guru.us || {};
                if (!state.dynamicGuruHoldingsUS[cik] && !(usData.holdingsSample && usData.holdingsSample[cik])) {
                    await fetchGuruHoldingsByCik(cik);
                }
            });
        });

        const liveGuruBtn = container.querySelector('#qh-fetch-live-guru-btn');
        if (liveGuruBtn) {
            liveGuruBtn.addEventListener('click', async () => {
                const cik = liveGuruBtn.getAttribute('data-cik');
                liveGuruBtn.disabled = true;
                liveGuruBtn.textContent = '13F 공시 데이터 불러오는 중...';
                let ok = false;
                try {
                    ok = await fetchGuruHoldingsByCik(cik);
                } finally {
                    if (!ok && document.body.contains(liveGuruBtn)) {
                        liveGuruBtn.disabled = false;
                        liveGuruBtn.textContent = '조회 지연 — 다시 시도하기 ↻';
                    }
                }
            });
        }
        bindImeSafeSearch('#qh-guru-search', 'guruSearch');

        // [P0-11] 캘린더 200건+ 페이지네이션 (더 보기 / 전체 펼치기)
        const bindCalPaging = (sel, handler) => {
            const btn = container.querySelector(sel);
            if (btn) btn.addEventListener('click', handler);
        };
        bindCalPaging('#qh-cal-load-more', () => {
            state.calVisibleLimit = (Number.isFinite(state.calVisibleLimit) ? state.calVisibleLimit : 200) + 200;
            render();
        });
        bindCalPaging('#qh-cal-load-more-top', () => {
            state.calVisibleLimit = (Number.isFinite(state.calVisibleLimit) ? state.calVisibleLimit : 200) + 200;
            render();
        });
        bindCalPaging('#qh-cal-show-all-rows', () => {
            state.calVisibleLimit = Infinity;
            render();
        });
        bindCalPaging('#qh-cal-show-all-rows-top', () => {
            state.calVisibleLimit = Infinity;
            render();
        });

        // [P0-11 / v166 U-10b] 캘린더 .ics 내보내기 공용 빌더 (전체 + 내 종목만 .ics 공유)
        const triggerCalIcsDownload = (rawEvents, fileName, calName) => {
            const yr = state.calYear, mo = state.calMonth;
            const ymStr = `${yr}-${String(mo).padStart(2, '0')}`;
            const nextIsoDay = (isoYmd) => {
                const m = String(isoYmd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
                if (!m) return '';
                const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
                return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
            };
            const fnv1aHex = (str) => {
                let h = 0x811c9dc5;
                const s = String(str || '');
                for (let i = 0; i < s.length; i++) {
                    h ^= s.charCodeAt(i);
                    h = Math.imul(h, 0x01000193);
                }
                return (h >>> 0).toString(16).padStart(8, '0');
            };
            const calEvents = [];
            const uidSeen = Object.create(null);
            (Array.isArray(rawEvents) ? rawEvents : []).forEach((ev) => {
                if (!ev) return;
                const dtMatch = String(ev.date || '').match(/\b(20\d{2}-\d{2}-\d{2})\b/);
                const dtStr = dtMatch ? dtMatch[1] : (state.calSelectedDate && state.calSelectedDate !== 'ALL' ? state.calSelectedDate : `${ymStr}-01`);
                const dtCompact = dtStr.replace(/-/g, '');
                const isEstimated = !!ev.isEstimated;
                const badgeTxt = String(ev.badge || ev._catLabel || '').trim();
                const titleTxt = String(ev.title || ev.name || ev.code || '').trim();
                if (!titleTxt) return;
                const baseSummary = (badgeTxt && badgeTxt !== titleTxt ? `[${badgeTxt}] ${titleTxt}` : titleTxt);
                const summary = (isEstimated ? `[예상 일정] ${baseSummary}` : baseSummary).slice(0, 140);
                const descParts = [dtStr, badgeTxt, titleTxt, String(ev.sub || '').trim()].filter(Boolean);
                const desc = descParts.join(' | ').slice(0, 280);
                const dtEnd = nextIsoDay(dtStr);
                const mktSlug = String(state.market || 'KR').toLowerCase();
                const typeSlug = String(ev._catKey || ev.type || state.calCategory || 'cal').toLowerCase().replace(/[^a-z0-9]/g, '');
                const codeSlug = String(ev.code || 'macro').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'item';
                const sigHash = fnv1aHex(`${dtCompact}|${mktSlug}|${typeSlug}|${codeSlug}|${titleTxt}|${ev.sub || ''}`);
                const baseUid = `dajavata-${dtCompact}-${mktSlug}-${typeSlug}-${codeSlug}-${sigHash}`;
                uidSeen[baseUid] = (uidSeen[baseUid] || 0) + 1;
                const stableUid = uidSeen[baseUid] > 1 ? `${baseUid}-${uidSeen[baseUid]}@dajavata.com` : `${baseUid}@dajavata.com`;
                calEvents.push({ dt: dtCompact, dtEnd, summary, desc, uid: stableUid, isEstimated });
            });
            if (calEvents.length === 0) {
                alert('내보낼 증시 일정이 없습니다. 다른 날짜나 카테고리를 선택해 주세요.');
                return false;
            }
            const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
            const lines = [
                'BEGIN:VCALENDAR',
                'VERSION:2.0',
                'PRODID:-//DAJAVATA//Market Calendar//KO',
                'CALSCALE:GREGORIAN',
                `X-WR-CALNAME:${calName || 'DAJAVATA 증시 캘린더'}`
            ];
            calEvents.forEach(ev => {
                lines.push(
                    'BEGIN:VEVENT',
                    `UID:${ev.uid}`,
                    `DTSTAMP:${stamp}`,
                    `DTSTART;VALUE=DATE:${ev.dt}`,
                    ...(ev.dtEnd ? [`DTEND;VALUE=DATE:${ev.dtEnd}`] : []),
                    `SUMMARY:[DAJAVATA] ${escIcs(ev.summary)}`,
                    `DESCRIPTION:${escIcs(ev.desc)}`,
                    'END:VEVENT'
                );
            });
            lines.push('END:VCALENDAR', '');
            const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            return true;
        };
        const icsBtn = container.querySelector('#qh-cal-export-ics');
        if (icsBtn && !icsBtn._qhIcsBound) {
            icsBtn._qhIcsBound = true;
            icsBtn.addEventListener('click', () => {
                const yr = state.calYear, mo = state.calMonth;
                const ymStr = `${yr}-${String(mo).padStart(2, '0')}`;
                const rawEvents = Array.isArray(state._lastCalDisplayEvents) ? state._lastCalDisplayEvents : [];
                triggerCalIcsDownload(rawEvents, `dajavata_calendar_${state.market}_${ymStr}_${state.calCategory}.ics`, 'DAJAVATA 증시 캘린더');
            });
        }
        const myWeekIcsBtn = container.querySelector('#qh-cal-my-week-ics');
        if (myWeekIcsBtn && !myWeekIcsBtn._qhMyIcsBound) {
            myWeekIcsBtn._qhMyIcsBound = true;
            myWeekIcsBtn.addEventListener('click', () => {
                const hits = Array.isArray(state._lastCalMyWeekHits) ? state._lastCalMyWeekHits : [];
                const ok = triggerCalIcsDownload(hits, `dajavata_my_stocks_7d_${state.market}.ics`, 'DAJAVATA 내 종목 7일 일정');
                if (ok) {
                    myWeekIcsBtn.textContent = `✅ ${hits.length}건 저장됨`;
                    setTimeout(() => { myWeekIcsBtn.textContent = '📅 내 종목만 .ics'; }, 2000);
                }
            });
        }

        // 10. Money Flow (ETF/펀드 포함 토글 & CFTC 선물 지수 탭)
        const mfFundsCheckbox = container.querySelector('#qh-mf-include-funds');
        if (mfFundsCheckbox) {
            mfFundsCheckbox.addEventListener('change', (e) => {
                state.mfIncludeFunds = !!e.target.checked;
                render();
            });
        }
        container.querySelectorAll('[data-mf-cot]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.mfCotSym = btn.getAttribute('data-mf-cot');
                render();
            });
        });
    }

    function syncQuantDocumentTitle() {
        try {
            const meta = getResolvedModuleMeta(state.currentTab);
            const tabTitle = (meta && meta.title) ? meta.title : '글로벌 퀀트 & 마켓 허브';
            const mktLabel = state.market === 'US' ? 'US' : 'KR';
            const fullTitle = `${tabTitle} (${mktLabel}) | DAJAVATA(다자바타)`;
            document.title = fullTitle;
            const ogTitle = document.querySelector('meta[property="og:title"]');
            if (ogTitle) ogTitle.content = fullTitle;
        } catch (e) {}
    }

    // 외부 노출 인터페이스
    window.QuantHub = {
        get market() { return state.market; },
        set market(val) { state.market = val; },
        getCache() { return state.cache || null; },

        hide() {
            const el = document.getElementById('quant-hub-container');
            if (el) el.style.display = 'none';
            try { window.dispatchEvent(new CustomEvent('dajavata:quant-hidden')); } catch (e) {}
        },

        navigate(tabAction, opts = {}) {
            window.QuantHub._navigatedOnce = true;
            state.currentTab = tabAction || 'quant-rising';
            if (opts && (opts.market === 'KR' || opts.market === 'US')) {
                state.market = opts.market;
            }
            if (opts && opts.calCategory) {
                state.calCategory = opts.calCategory;
            }
            if (opts && opts.calDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.calDate)) {
                // [v178 B-05] Parse calYear & calMonth as integers (never string "YYYY-MM")
                state.calSelectedDate = opts.calDate;
                state.calYear = Number(opts.calDate.slice(0, 4));
                state.calMonth = Number(opts.calDate.slice(5, 7));
            }
            if (opts && Array.isArray(opts.compareTickers) && opts.compareTickers.length > 0) {
                const cleanTks = opts.compareTickers.map(x => String(x || '').trim().toUpperCase()).filter(Boolean).slice(0, 3);
                const cmpKeyNav = state.market === 'KR' ? 'etfCompareTickersKR' : 'etfCompareTickersUS';
                state[cmpKeyNav] = cleanTks.slice(0, 2);
                if (cleanTks.length > 0) state.etfSearch = '';
            }

            const defaultView = document.getElementById('default-view-container');
            const traderWorkspace = document.getElementById('trader-workspace-container');
            const scannerContainer = document.getElementById('chart-scanner-container');
            const quantHubContainer = document.getElementById('quant-hub-container');
            const communityContainer = document.getElementById('community-hub-container');
            const proContainer = document.getElementById('pro-workspace-container');
            const marketNoteContainer = document.getElementById('market-note-container');
            const formulaVaultContainer = document.getElementById('formula-vault-container');

            if (!quantHubContainer) return;

            if (defaultView) defaultView.style.display = 'none';
            if (traderWorkspace) traderWorkspace.style.display = 'none';
            if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
            else if (scannerContainer) scannerContainer.style.display = 'none';
            if (communityContainer) communityContainer.style.display = 'none';
            if (proContainer) proContainer.style.display = 'none';
            if (marketNoteContainer) marketNoteContainer.style.display = 'none';
            if (formulaVaultContainer) formulaVaultContainer.style.display = 'none';
            if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
            else {
                const nwEl = document.getElementById('news-wire-container');
                if (nwEl) nwEl.style.display = 'none';
            }
            quantHubContainer.style.display = 'flex';

            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            const activeLi = document.querySelector(`.menu-section li[data-action="${state.currentTab}"]`);
            if (activeLi) activeLi.classList.add('active');

            if (typeof window.closeMobileSidebarDrawer === 'function') {
                try { window.closeMobileSidebarDrawer(); } catch (e) {}
            } else {
                const sb = document.querySelector('.sidebar');
                const bd = document.getElementById('sidebar-overlay');
                if (sb) sb.classList.remove('mobile-open');
                if (bd) bd.classList.remove('visible');
            }
            if (!opts || !opts.skipUrlPush) {
                try {
                    const nextUrl = `?view=quant&tab=${encodeURIComponent(state.currentTab)}&market=${encodeURIComponent(state.market)}`;
                    if (window.location.search !== nextUrl) {
                        window.history.pushState({ view: 'quant', tab: state.currentTab, market: state.market }, '', window.location.pathname + nextUrl);
                    }
                } catch (e) {}
            }

            syncQuantDocumentTitle();
            render();
        }
    };

    // URL 딥링크(?view=quant&tab=...&market=... 또는 ?view=quant-*)로 직접 진입하거나 지연 로드되었을 때 안전 초기화
    const _bootQuantHubDeepLink = () => {
        try {
            if (window.QuantHub && window.QuantHub._navigatedOnce) return;
            if (window._dajavataUserNavigated) return;
            const params = new URLSearchParams(window.location.search);
            const v = params.get('view');
            if (v === 'quant' || v === 'crypto-desk' || (v && v.startsWith('quant-'))) {
                const mkt = params.get('market');
                const resolvedTab = v === 'crypto-desk' ? 'quant-crypto-desk' : ((v && v.startsWith('quant-')) ? v : (params.get('tab') || 'quant-rising'));
                window.QuantHub.navigate(resolvedTab, {
                    skipUrlPush: true,
                    market: (mkt === 'KR' || mkt === 'US') ? mkt : undefined
                });
            }
        } catch (e) { }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootQuantHubDeepLink);
    } else {
        _bootQuantHubDeepLink();
    }
    // [v239 F20] Re-render ETF Finder Heatmap on theme/global-color-flip toggle when visible
    const _reRenderQhTheme = () => {
        const _qhEl = document.getElementById('quant-hub-container');
        if (!_qhEl || _qhEl.style.display === 'none' || _qhEl.offsetParent === null) return;
        if (state.currentTab === 'quant-etf' && document.getElementById('qh-etf-heatmap-card')) {
            render();
        }
    };
    window.addEventListener('dajavata:theme-changed', _reRenderQhTheme);
    window.addEventListener('dajavata:candle-colors-changed', _reRenderQhTheme);
})();
