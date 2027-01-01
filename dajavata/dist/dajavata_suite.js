/* =========================================================================
   DAJAVATA Next-Gen Suite (dajavata_suite.js) — window.DajavataSuite
   100% Additive · Zero Regression · Zero Extra Paid API/Token Cost
   1. 1분 원스크린 루틴 데스크 (Routine Desk)
   2. 포트폴리오 X-Ray (한·미 혼합 백테스트 & 상관계수 매트릭스)
   3. 원클릭 브리핑·차트 스냅샷 카드 스튜디오 (1200x630 PNG)
   4. 실전 투자 통합 계산기 스위트 (물타기 · 미국주식 양도세 · 월배당 복리)
   ========================================================================= */
(function () {
    'use strict';

    const getApiBase = () => (window.DAJAVATA_API_BASE || 'https://dajavata-backend.onrender.com').replace(/\/$/, '');
    const WATCHLIST_KEY = 'dajavata_watchlist_v1';
    const TRADER_DB_KEY = 'dajavata_trader_db_v1';
    const ROUTINE_CHECK_KEY = 'dajavata_routine_check_v1';

    const memCache = {
        marketNote: null,
        newsWire: null,
        quantHub: null,
        dailyBriefing: null,
        marketIndices: null,
        candles: {}, // key: code -> { ts, rows: [{time, close}] }
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtNum(v, digits = 0) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '-';
        return n.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    }

    function fmtPct(v, digits = 2) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '-';
        return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}%`;
    }

    function getKstNowParts() {
        const d = new Date();
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Seoul',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', hour12: false
        }).formatToParts(d);
        const map = {};
        parts.forEach(p => { map[p.type] = p.value; });
        const rawH = Number(map.hour || 0) % 24;
        const hh = String(rawH).padStart(2, '0');
        const mm = String(map.minute || '00').padStart(2, '0');
        return {
            ymd: `${map.year}-${map.month}-${map.day}`,
            hm: `${hh}:${mm}`,
            hour: rawH,
            minute: Number(mm),
        };
    }

    async function fetchJsonSafe(url, ms = 6000) {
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
    }

    async function ensureSuiteDatasets() {
        const cb = Math.floor(Date.now() / 120000);
        const jobs = [];
        if (!memCache.marketNote) {
            jobs.push(fetchJsonSafe(`data/market_note_cache.json?t=${cb}`, 5000).then(d => {
                if (d) {
                    memCache.marketNote = d;
                    if (!window._dajavataMarketNoteCache) window._dajavataMarketNoteCache = d;
                }
            }));
        }
        if (!memCache.newsWire) {
            jobs.push(fetchJsonSafe(`data/news_wire_cache.json?t=${cb}`, 5000).then(d => {
                if (d) {
                    memCache.newsWire = d;
                    if (!window._dajavataNewsWireCache) window._dajavataNewsWireCache = d;
                }
            }));
        }
        if (!memCache.quantHub) {
            const loadQh = (typeof window.dajavataLoadQuantHubCache === 'function')
                ? window.dajavataLoadQuantHubCache()
                : Promise.all([
                    fetchJsonSafe(`data/quant_hub_kr.json?t=${cb}`, 5500),
                    fetchJsonSafe(`data/quant_hub_us.json?t=${cb}`, 5500)
                ]).then(([kr, us]) => {
                    if (kr || us) {
                        if (typeof window.dajavataMergeQuantSlices === 'function') {
                            return window.dajavataMergeQuantSlices(kr, us);
                        }
                        const m = Object.assign({}, kr || {}, us || {});
                        ['market_view', 'rising', 'promising', 'ranking', 'peer', 'etf_finder', 'guru'].forEach(sec => {
                            if ((kr && kr[sec]) || (us && us[sec])) m[sec] = Object.assign({}, (kr && kr[sec]) || {}, (us && us[sec]) || {});
                        });
                        m.money_flow = Object.assign({}, (us && us.money_flow) || {}, (kr && kr.money_flow) || {});
                        return m;
                    }
                    return fetchJsonSafe(`data/quant_hub_cache.json?t=${cb}`, 7000);
                });
            jobs.push(loadQh.then(d => {
                if (d) {
                    const merged = (typeof window.dajavataMergeQuantSlices === 'function')
                        ? window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, d)
                        : d;
                    memCache.quantHub = merged;
                    window._dajavataQuantHubCache = merged;
                }
            }));
        }
        // [v243 Z11] Hydrate split quant_hub_calendar.json on-demand for Routine Desk (0KB added to Main Home)
        const _curQhSuite = window._dajavataQuantHubCache || memCache.quantHub;
        if (!(_curQhSuite && _curQhSuite.calendar && _curQhSuite.calendar.months && Object.keys(_curQhSuite.calendar.months).length > 0)) {
            jobs.push(fetchJsonSafe(`data/quant_hub_calendar.json?t=${cb}`, 5500).then(calD => {
                if (calD && calD.calendar) {
                    const baseQh = window._dajavataQuantHubCache || memCache.quantHub || {};
                    const merged = (typeof window.dajavataMergeQuantSlices === 'function')
                        ? window.dajavataMergeQuantSlices(baseQh, calD)
                        : Object.assign({}, baseQh, { calendar: calD.calendar });
                    memCache.quantHub = merged;
                    window._dajavataQuantHubCache = merged;
                }
            }));
        }
        if (!memCache.dailyBriefing) {
            jobs.push(fetchJsonSafe(`data/daily_briefing.json?t=${cb}`, 5000).then(d => { if (d) memCache.dailyBriefing = d; }));
        }
        if (!memCache.marketIndices) {
            jobs.push(fetchJsonSafe(`data/market_indices_cache.json?t=${cb}`, 5000).then(d => { if (d) memCache.marketIndices = d; }));
        }
        if (jobs.length > 0) await Promise.allSettled(jobs);
    }

    function readUserWatchlist() {
        const items = [];
        const seen = new Set();
        try {
            const wl = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
            if (Array.isArray(wl)) {
                wl.forEach(x => {
                    const code = String(x.code || x.symbol || '').trim();
                    const name = String(x.name || code).trim();
                    if (code && !seen.has(code.toUpperCase())) {
                        seen.add(code.toUpperCase());
                        items.push({ code, name, source: '워치리스트' });
                    }
                });
            }
        } catch (e) {}
        try {
            const tdb = JSON.parse(localStorage.getItem(TRADER_DB_KEY) || '{}');
            const fl = (tdb && Array.isArray(tdb.focusList)) ? tdb.focusList : [];
            fl.forEach(x => {
                const raw = typeof x === 'string' ? x : (x.name || x.symbol || x.title || '');
                const code = typeof x === 'object' && x ? String(x.code || x.symbol || '').trim() : '';
                const name = String(raw || code).trim();
                const key = (code || name).toUpperCase();
                if (key && !seen.has(key)) {
                    seen.add(key);
                    items.push({ code: code || name, name, source: '관심종목' });
                }
            });
            const plans = (tdb && Array.isArray(tdb.plans)) ? tdb.plans : [];
            plans.forEach(pl => {
                if (!pl || pl.isSample === true || pl.id === 'plan-sample-1') return;
                if (pl.status && pl.status !== '진행중' && pl.status !== '초안' && pl.status !== '대기' && pl.status !== '관찰중') return;
                const code = String(pl.stockCode || pl.code || '').trim();
                const name = String(pl.stockName || pl.name || code).trim();
                const key = (code || name).toUpperCase();
                if (key && !seen.has(key)) {
                    seen.add(key);
                    items.push({ code: code || name, name, source: '매매시나리오' });
                }
            });
        } catch (e) {}
        return items;
    }

    function isUsStockSafe(stockOrCode) {
        if (typeof window.dajavataIsUsStock === 'function') {
            try { return !!window.dajavataIsUsStock(stockOrCode); } catch (e) {}
        }
        if (!stockOrCode) return false;
        let code = '';
        let market = '';
        let currency = '';
        if (typeof stockOrCode === 'object') {
            code = String(stockOrCode.code || stockOrCode.symbol || stockOrCode.stockCode || '').trim().toUpperCase();
            market = String(stockOrCode.market || stockOrCode.exchange || '').trim().toUpperCase();
            currency = String(stockOrCode.currency || '').trim().toUpperCase();
        } else {
            code = String(stockOrCode).trim().toUpperCase();
        }
        if (code.startsWith('KRW-') || currency === 'KRW' || /\b(KOSPI|KOSDAQ|KONEX|KRX)\b/.test(market)) return false;
        if (/^\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code)) return false;
        if (currency === 'USD' || /\b(NASDAQ|NYSE|AMEX|US|NMS|NYQ|ASE|ARCA|BATS)\b/.test(market)) return true;
        return /^[A-Z][A-Z0-9.\-^=]{0,11}$/.test(code);
    }

    function formatFxTimeHM(updatedAt) {
        if (!updatedAt) return '';
        const s = String(updatedAt).trim();
        const m = s.match(/(\d{2}):(\d{2})/);
        if (m) return `${m[1]}:${m[2]}`;
        try {
            const d = new Date(s);
            if (!isNaN(d.getTime())) {
                return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
            }
        } catch (e) {}
        return '';
    }

    function formatFxDateShort(updatedAt) {
        if (!updatedAt) return '';
        const s = String(updatedAt).trim();
        const m = s.match(/(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/);
        if (m) return m[2] ? `${m[1]} ${m[2]}` : m[1];
        return s.slice(0, 16);
    }

    function getUsdKrwMeta() {
        try {
            const winCache = window._dajavataMarketIndicesCache;
            const winMi = winCache && winCache.indices && winCache.indices.USDKRW;
            if (winMi && Number(winMi.price || winMi.val) > 900) {
                const isLive = !!(winCache._isLive || winCache.isLive || winCache.source === 'live' || winMi.isLive || winMi.source === 'live');
                return {
                    rate: Number(winMi.price || winMi.val),
                    source: isLive ? 'live' : 'cache',
                    updatedAt: winCache.updated_at || winCache.updatedAt || winMi.updated_at || winMi.updatedAt || null,
                };
            }
            const u = memCache.marketIndices && memCache.marketIndices.indices && memCache.marketIndices.indices.USDKRW;
            if (u && Number(u.price || u.val) > 900) {
                return {
                    rate: Number(u.price || u.val),
                    source: 'cache',
                    updatedAt: memCache.marketIndices.updated_at || memCache.marketIndices.updatedAt || null,
                };
            }
            const ob = memCache.marketNote && memCache.marketNote.overnight_board && memCache.marketNote.overnight_board.items;
            if (Array.isArray(ob)) {
                const fx = ob.find(x => x.symbol === 'KRW=X');
                if (fx && Number(fx.price) > 900) {
                    return {
                        rate: Number(fx.price),
                        source: 'cache',
                        updatedAt: memCache.marketNote.updated_at || memCache.marketNote.generated_at || null,
                    };
                }
            }
        } catch (e) {}
        return { rate: 1380, source: 'fallback', updatedAt: null };
    }

    function formatFxSourceLabel(meta, isManual = false, manualRate = null) {
        const m = meta || getUsdKrwMeta();
        if (isManual) {
            const r = Number(manualRate || m.rate || 1380);
            return `사용자 입력 환율 · 1$ = ${fmtNum(r, 1)}원`;
        }
        const rateStr = fmtNum(Number(m.rate || 1380), 1);
        if (m.source === 'live') {
            const hm = formatFxTimeHM(m.updatedAt);
            return `실시간 환율 기준 · 1$ = ${rateStr}원${hm ? ` (${hm})` : ''}`;
        }
        if (m.source === 'cache') {
            const dt = formatFxDateShort(m.updatedAt);
            return `캐시 환율 기준 · 1$ = ${rateStr}원${dt ? ` (${dt})` : ''}`;
        }
        return `기본 가정 환율 · 1$ = ${rateStr}원 (실제 환율 동기화 중)`;
    }

    function getLiveUsdKrw() {
        return getUsdKrwMeta().rate;
    }

    // =========================================================================
    // FEATURE 1: 장전·장중·장마감 1분 원스크린 루틴 데스크 (사용자 자율성·개인화 v3)
    // =========================================================================
    const ROUTINE_PREFS_KEY = 'dajavata_routine_prefs_v1';

    const STYLE_PRESETS = {
        swing: {
            label: '🌊 스윙·추세',
            pre: [
                { id: 'sw_pre_1', text: '간밤 미국 반도체(NVDA·MU·SOXX) & 나스닥 선물 방향성 체크' },
                { id: 'sw_pre_2', text: '원/달러 환율 & MSCI 한국 ETF(EWY) 개장 갭 방향 확인' },
                { id: 'sw_pre_3', text: '당일 의무보유 해제·공모주 상장·핵심 경제지표 확인' },
                { id: 'sw_pre_4', text: '진입 전 1회 최대 손실(-1R) 손절선과 분할 비중 사전 확정' },
            ],
            intra: [
                { id: 'sw_in_1', text: '장중 실제 주도 테마 TOP 4 및 대장주 수급 집중 여부 점검' },
                { id: 'sw_in_2', text: '내 관심종목 DART·SEC 공시 및 긴급 속보 발생 여부 확인' },
                { id: 'sw_in_3', text: '기준선 이탈 시 추격매수(FOMO)·뇌동매매 금지 준수' },
                { id: 'sw_in_4', text: '목표가 도달 포지션 분할 익절 또는 본절 스탑 이동' },
            ],
            close: [
                { id: 'sw_cl_1', text: '당일 코스피·코스닥 외국인·기관 수급 및 주도 테마 복기' },
                { id: 'sw_cl_2', text: '오늘 체결·비진입 매매 원칙 준수 여부 매매일지 기록' },
                { id: 'sw_cl_3', text: '장마감 후 주요 공시(단일판매·유상증자·실적) 확인' },
                { id: 'sw_cl_4', text: '내일 관심종목 3개 이하로 압축 & 진입 시나리오 작성' },
            ],
        },
        day: {
            label: '⚡ 단타·돌파',
            pre: [
                { id: 'dy_pre_1', text: '시간외 상한가·특징주 뉴스 및 장전 갭상승 예상 후보 3종목 압축' },
                { id: 'dy_pre_2', text: '당일 대량 의무보유 해제·유상증자 악재 종목 필터링 제외' },
                { id: 'dy_pre_3', text: '1회 최대 손절(-2% / -1R) 및 일일 최대 손실 한도(-3R) 설정' },
                { id: 'dy_pre_4', text: '오전 09:00~09:30 거래대금 폭발 대장주 중심 집중 대기' },
            ],
            intra: [
                { id: 'dy_in_1', text: '거래대금 상위·체결강도 120%+ 돌파 종목만 선별 진입' },
                { id: 'dy_in_2', text: '전고점·VWAP 이탈 시 미련 없이 즉시 기계적 손절 실행' },
                { id: 'dy_in_3', text: '연속 2회 손절 발생 시 30분 강제 휴식(복구 뇌동 차단)' },
                { id: 'dy_in_4', text: '급등 슈팅 구간(+3~5%) 절반 기계적 분할 익절 확보' },
            ],
            close: [
                { id: 'dy_cl_1', text: '당일 단타 승률·손익비 및 손절 지연 실수 구간 복기' },
                { id: 'dy_cl_2', text: '종가베팅 적합 여부(당일 주도 테마 대장주+거래대금) 판별' },
                { id: 'dy_cl_3', text: '장후 단일판매·수주·공시 재료 체크 및 익일 시초가 후보 정리' },
                { id: 'dy_cl_4', text: '당일 거래 수수료·세금 포함 순손익 정산 완료' },
            ],
        },
        us: {
            label: '🇺🇸 미장·야간',
            pre: [
                { id: 'us_pre_1', text: '나스닥100·S&P500 선물 및 미국채 10년물 금리 추이 확인' },
                { id: 'us_pre_2', text: '오늘 발표되는 미국 거시지표(CPI·고용·FOMC) 시각 체크' },
                { id: 'us_pre_3', text: '장전(BMO)·장후(AMC) 보유/관심 미국주 실적발표 일정 확인' },
                { id: 'us_pre_4', text: '프리마켓 급등락(SOXX·NVDA·빅테크) 및 환율 변동성 점검' },
            ],
            intra: [
                { id: 'us_in_1', text: '개장 첫 30분(ORB) 변동성 과열 구간 추격 진입 자제' },
                { id: 'us_in_2', text: 'SEC 8-K/Form 4 내부자 매매 및 외신 속보 실시간 확인' },
                { id: 'us_in_3', text: '필라델피아 반도체(SOX)·QQQ 상대강도(RS) 우위 종목 집중' },
                { id: 'us_in_4', text: '취침 전 지정가 익절·손절 주문(Stop-Limit) 필수 걸어두기' },
            ],
            close: [
                { id: 'us_cl_1', text: '미국 정규장 마감 주도 섹터 및 반도체 6인방 등락 복기' },
                { id: 'us_cl_2', text: '애프터마켓 실적 발표 종목 가이던스 및 주가 반응 체크' },
                { id: 'us_cl_3', text: '연간 미국주식 실현손익·양도세(250만 공제) 구간 점검' },
                { id: 'us_cl_4', text: '다음 거래일 국내 연동 수혜주(삼성전자·SK하이닉스 등) 매핑' },
            ],
        },
        value: {
            label: '🛡️ 가치·배당',
            pre: [
                { id: 'vl_pre_1', text: '한·미 기준금리·국채금리·환율 등 거시 유동성 환경 점검' },
                { id: 'vl_pre_2', text: '보유 종목 분기 실적 컨센서스 변화 및 배당락 일정 확인' },
                { id: 'vl_pre_3', text: '목표 매수 밸류에이션(PER·PBR 밴드 하단) 도달 종목 체크' },
                { id: 'vl_pre_4', text: '월 적립식(DCA) 분할 매수 예산 및 현금 비중 준수 확인' },
            ],
            intra: [
                { id: 'vl_in_1', text: '단기 호가·노이즈에 흔들리지 않고 펀더멘털 훼손 여부만 확인' },
                { id: 'vl_in_2', text: '시장 급락(공포 구간·ADR 75 이하) 시 우량주 분할 매수 기회 포착' },
                { id: 'vl_in_3', text: '보유 기업 주요 공시(자사주 매입·소각·배당 정책) 모니터링' },
                { id: 'vl_in_4', text: '단일 섹터 비중 과집중 여부(포트폴리오 X-Ray 상관계수) 점검' },
            ],
            close: [
                { id: 'vl_cl_1', text: '장기 포트폴리오 목표 비중 대비 괴리율(리밸런싱 필요 여부) 확인' },
                { id: 'vl_cl_2', text: '관세청 수출 실적·산업 펀더멘털 변화 추세 업데이트 점검' },
                { id: 'vl_cl_3', text: '배당 재투자(DRIP) 및 ISA/연금 절세 계좌 한도 점검' },
                { id: 'vl_cl_4', text: '투자 아이디어 훼손 종목 유무 체크 및 매매 원칙 복기' },
            ],
        },
    };

    function loadRoutinePrefs() {
        const defaults = {
            collapsed: false,
            signalScope: 'both',  // both | kr | us
            eventCat: 'all',      // all | econ | earn | ipo_lock
            eventDays: 7,         // 3 | 7 | 14
            watchFilter: 'ALL',   // 'ALL' or specific code/name
            customWatch: null,    // null -> auto-seed; array of { code, name }
            stylePreset: 'swing', // swing | day | us | value
            customChecklist: null,// { pre:[...], intra:[...], close:[...] }
        };
        try {
            const raw = JSON.parse(localStorage.getItem(ROUTINE_PREFS_KEY) || 'null');
            if (raw && typeof raw === 'object') return { ...defaults, ...raw };
        } catch (e) {}
        return defaults;
    }

    function saveRoutinePrefs(prefs) {
        try {
            localStorage.setItem(ROUTINE_PREFS_KEY, JSON.stringify(prefs));
        } catch (e) {}
    }

    function resolveWatchItem(rawText) {
        const q = String(rawText || '').trim();
        if (!q) return null;
        // 6자리 국내 코드 (숫자 6자리 및 영문 혼합 KRX 코드 예: 005930, 38380K, 0233A0)
        if (/^[0-9][0-9A-Za-z]{5}$/.test(q)) {
            const up = q.toUpperCase();
            const found = Array.isArray(window.allStocks) ? window.allStocks.find(s => String(s.code || '').toUpperCase() === up) : null;
            return { code: up, name: found ? found.name : up };
        }
        if (/^[A-Za-z][A-Za-z0-9.\-]{0,6}$/.test(q)) {
            return { code: q.toUpperCase(), name: q.toUpperCase() };
        }
        // 한글 종목명 매칭 (window.allStocks 검색 + 주요 미국주 한글 별칭)
        const usAlias = {
            '엔비디아': 'NVDA', '테슬라': 'TSLA', '애플': 'AAPL', '마이크로소프트': 'MSFT',
            '아마존': 'AMZN', '구글': 'GOOGL', '알파벳': 'GOOGL', '메타': 'META',
            '마이크론': 'MU', '브로드컴': 'AVGO', '인텔': 'INTC', '팔란티어': 'PLTR',
            '넷플릭스': 'NFLX', '아이온큐': 'IONQ', '리플': 'XRP-USD', '비트코인': 'BTC-USD',
            '나스닥': 'QQQ', 'S&P500': 'SPY', '반도체ETF': 'SOXX',
        };
        if (usAlias[q]) {
            return { code: usAlias[q], name: q };
        }
        if (Array.isArray(window.allStocks) && window.allStocks.length) {
            const ql = q.toLowerCase();
            const exact = window.allStocks.find(s => String(s.name || '').toLowerCase() === ql);
            if (exact) return { code: String(exact.code), name: String(exact.name) };
            const partial = window.allStocks.find(s => String(s.name || '').toLowerCase().includes(ql));
            if (partial) return { code: String(partial.code), name: String(partial.name) };
        }
        // 일반 키워드 (예: HBM, 관세, 원전)
        return { code: q, name: q };
    }

    function lookupLiveChgPct(code, name) {
        const c = String(code || '').trim().toUpperCase();
        const n = String(name || '').trim();
        // 0. DajavataLiveQuotes 실시간 통합 시세 버스 (0ms 최우선)
        try {
            const busQ = c ? window.DajavataLiveQuotes?.getStockQuote?.(c) : null;
            const busChg = (busQ && busQ.chg !== undefined && busQ.chg !== null && busQ.chg !== '')
                ? Number(busQ.chg)
                : NaN;
            if (Number.isFinite(busChg)) return busChg;
        } catch (e) {}
        // 1. market_indices_cache.stocks (KR 상위 600)
        const miSt = memCache.marketIndices && memCache.marketIndices.stocks && memCache.marketIndices.stocks[c];
        if (miSt && miSt.chg != null && Number.isFinite(Number(miSt.chg))) return Number(miSt.chg);
        // 2. window.allStocks (전 종목)
        if (Array.isArray(window.allStocks) && window.allStocks.length) {
            const hit = window.allStocks.find(s => String(s.code || '').toUpperCase() === c || (n && s.name === n));
            if (hit) {
                const raw = hit.day1 != null ? hit.day1 : hit.chg;
                const v = parseFloat(String(raw == null ? '' : raw).replace(/[%+,]/g, ''));
                if (Number.isFinite(v)) return v;
            }
        }
        // 3. market_note overnight_board (US 반도체/선물/환율/삼성/하이닉스)
        const ob = (memCache.marketNote && memCache.marketNote.overnight_board && memCache.marketNote.overnight_board.items) || [];
        const obHit = ob.find(x => {
            const s = String(x.symbol || '').toUpperCase().replace(/\.(KS|KQ)$/, '');
            return s === c || (n && x.name === n);
        });
        if (obHit && obHit.changePct != null && Number.isFinite(Number(obHit.changePct))) return Number(obHit.changePct);
        // 4. quant_hub market_view.us / etf_finder.kr
        const qh = memCache.quantHub || {};
        const usList = (qh.market_view && Array.isArray(qh.market_view.us)) ? qh.market_view.us : [];
        const usHit = usList.find(x => String(x.ticker || x.s || '').toUpperCase() === c);
        if (usHit && usHit.chg != null && Number.isFinite(Number(usHit.chg))) return Number(usHit.chg);
        const krEtf = (qh.etf_finder && Array.isArray(qh.etf_finder.kr)) ? qh.etf_finder.kr : [];
        const etfHit = krEtf.find(x => String(x.ticker || '').toUpperCase() === c);
        if (etfHit && etfHit.chg != null && Number.isFinite(Number(etfHit.chg))) return Number(etfHit.chg);
        return null;
    }

    function getActiveWatchList(prefs) {
        if (Array.isArray(prefs.customWatch)) {
            return { items: prefs.customWatch, isCustom: true };
        }
        const wl = readUserWatchlist();
        if (wl.length > 0) {
            return { items: wl.slice(0, 12).map(x => ({ code: x.code, name: x.name })), isCustom: false };
        }
        return {
            items: [
                { code: '005930', name: '삼성전자' },
                { code: '000660', name: 'SK하이닉스' },
                { code: 'NVDA', name: '엔비디아' },
                { code: 'TSLA', name: '테슬라' },
            ],
            isCustom: false,
        };
    }

    function getActiveChecklist(prefs, mode) {
        if (prefs.customChecklist && Array.isArray(prefs.customChecklist[mode])) {
            return prefs.customChecklist[mode];
        }
        const preset = STYLE_PRESETS[prefs.stylePreset] || STYLE_PRESETS.swing;
        return (preset[mode] || STYLE_PRESETS.swing.pre).map(x => ({ ...x }));
    }

    function detectRoutineMode() {
        const { hour, minute } = getKstNowParts();
        const mins = hour * 60 + minute;
        if (mins >= 360 && mins < 540) return 'pre';     // 06:00 ~ 09:00
        if (mins >= 540 && mins < 930) return 'intra';   // 09:00 ~ 15:30
        return 'close';                                   // 15:30 ~ 06:00
    }

    function loadRoutineChecks(ymd) {
        try {
            const all = JSON.parse(localStorage.getItem(ROUTINE_CHECK_KEY) || '{}');
            return (all && all[ymd]) ? all[ymd] : {};
        } catch (e) { return {}; }
    }

    function saveRoutineCheck(ymd, id, checked) {
        try {
            const all = JSON.parse(localStorage.getItem(ROUTINE_CHECK_KEY) || '{}');
            if (!all[ymd]) all[ymd] = {};
            all[ymd][id] = !!checked;
            const keys = Object.keys(all).sort();
            while (keys.length > 14) delete all[keys.shift()];
            localStorage.setItem(ROUTINE_CHECK_KEY, JSON.stringify(all));
        } catch (e) {}
    }

    async function mountRoutineDesk(workspace) {
        if (!workspace) return;
        let mount = workspace.querySelector('#dj-routine-desk-mount');
        if (!mount) {
            mount = document.createElement('div');
            mount.id = 'dj-routine-desk-mount';
            workspace.insertBefore(mount, workspace.firstChild);
        }

        const nowParts = getKstNowParts();
        let activeMode = mount.dataset.mode || detectRoutineMode();
        let prefs = loadRoutinePrefs();

        mount.innerHTML = `
            <section class="dj-routine-card">
                <div class="dj-routine-head">
                    <div class="dj-routine-title-wrap">
                        <h2 class="dj-routine-title">🧭 1분 원스크린 루틴 데스크 <span class="dj-suite-badge">CUSTOMIZABLE</span></h2>
                        <p class="dj-routine-sub">간밤 시그널 · 내 관심종목 속보/공시 · 임박 일정 · 나만의 체크리스트를 동기화 중...</p>
                    </div>
                </div>
            </section>
        `;

        await ensureSuiteDatasets();

        const renderDesk = () => {
            mount.dataset.mode = activeMode;
            const mn = memCache.marketNote || {};
            const ob = mn.overnight_board || {};
            const obItems = Array.isArray(ob.items) ? ob.items : [];
            const sent = mn.sentiment_adr || {};
            const krFg = sent.krFearGreed || { score: '-', label: '-' };
            const usFg = sent.usFearGreed || { score: '-', label: '-' };
            const miIdx = (memCache.marketIndices && memCache.marketIndices.indices) || {};
            const findOb = (sym) => obItems.find(x => String(x.symbol || '').toUpperCase() === sym) || null;
            const nq = findOb('NQ=F');
            const es = findOb('ES=F');
            const fx = findOb('KRW=X');
            const ewy = findOb('EWY');
            const ks200 = findOb('^KS200');
            const soxx = findOb('SOXX');
            const nvda = findOb('NVDA');
            const mu = findOb('MU');
            const secKr = findOb('005930.KS');
            const hynix = findOb('000660.KS');
            const semiAvg = Number(ob.semiAvgPct || 0);

            // 1) 글로벌 · 시장 심리 6대 KPI (한·미 통합 / 국장 집중 / 미장 집중 자율 선택)
            let signalCards = [];
            if (prefs.signalScope === 'kr') {
                const kp = miIdx.KOSPI || {};
                const kq = miIdx.KOSDAQ || {};
                signalCards = [
                    { lbl: '코스피 (KOSPI)', val: kp.price ? `${fmtNum(kp.price, 2)} (${fmtPct(kp.chgPct)})` : '-', cls: (kp.chgPct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '코스닥 (KOSDAQ)', val: kq.price ? `${fmtNum(kq.price, 2)} (${fmtPct(kq.chgPct)})` : '-', cls: (kq.chgPct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '코스피 200', val: ks200 ? `${fmtNum(ks200.price, 2)} (${fmtPct(ks200.changePct)})` : '-', cls: (ks200?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '삼성전자', val: secKr ? `${fmtNum(secKr.price, 0)}원 (${fmtPct(secKr.changePct)})` : '-', cls: (secKr?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: 'SK하이닉스', val: hynix ? `${fmtNum(hynix.price, 0)}원 (${fmtPct(hynix.changePct)})` : '-', cls: (hynix?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '한국 공포·탐욕 / ADR', val: `${esc(krFg.score)}점 · ADR ${sent.kospiAdrNow ? `${Number(sent.kospiAdrNow).toFixed(1)}%` : '-'}`, cls: '' },
                ];
            } else if (prefs.signalScope === 'us') {
                signalCards = [
                    { lbl: '나스닥100 선물', val: nq ? fmtPct(nq.changePct) : '-', cls: (nq?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: 'S&P500 선물', val: es ? fmtPct(es.changePct) : '-', cls: (es?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '미국 반도체 ETF(SOXX)', val: soxx ? fmtPct(soxx.changePct) : '-', cls: (soxx?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '엔비디아 (NVDA)', val: nvda ? `$${fmtNum(nvda.price, 2)} (${fmtPct(nvda.changePct)})` : '-', cls: (nvda?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '마이크론 (MU)', val: mu ? `$${fmtNum(mu.price, 2)} (${fmtPct(mu.changePct)})` : '-', cls: (mu?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '미국 공포·탐욕 (CNN)', val: `${esc(usFg.score)}점 (${esc(usFg.label)})`, cls: '' },
                ];
            } else {
                signalCards = [
                    { lbl: '미 반도체 6인방', val: fmtPct(semiAvg), cls: semiAvg >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '나스닥100 선물', val: nq ? fmtPct(nq.changePct) : '-', cls: (nq?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '원/달러 환율', val: fx ? `${fmtNum(fx.price, 1)}원` : `${fmtNum(getLiveUsdKrw(), 1)}원`, cls: '' },
                    { lbl: 'MSCI 한국(EWY)', val: ewy ? fmtPct(ewy.changePct) : '-', cls: (ewy?.changePct || 0) >= 0 ? 'dj-pos' : 'dj-neg' },
                    { lbl: '한국 공포·탐욕', val: `${esc(krFg.score)}점 (${esc(krFg.label)})`, cls: '' },
                    { lbl: 'KOSPI 20일 ADR', val: sent.kospiAdrNow ? `${Number(sent.kospiAdrNow).toFixed(1)}%` : '-', cls: '' },
                ];
            }

            // 2) 내 관심종목·키워드 × 속보·공시 자율 필터링
            const watchInfo = getActiveWatchList(prefs);
            const watchTerms = watchInfo.items;
            const activeWatchKey = prefs.watchFilter || 'ALL';
            const filterTerms = activeWatchKey === 'ALL'
                ? watchTerms
                : watchTerms.filter(w => String(w.code).toUpperCase() === String(activeWatchKey).toUpperCase() || w.name === activeWatchKey);
            const effectiveTerms = filterTerms.length > 0 ? filterTerms : watchTerms;

            const nwItems = (memCache.newsWire && Array.isArray(memCache.newsWire.items)) ? memCache.newsWire.items : [];
            const matchedNews = [];
            const hasTokenMatch = (hayStr, term) => {
                if (!term) return false;
                if (/^[A-Z]{1,3}$/.test(term)) {
                    const re = new RegExp(`(?:^|[^A-Z0-9])${term}(?:$|[^A-Z0-9])`);
                    return re.test(hayStr);
                }
                return hayStr.includes(term);
            };
            for (const it of nwItems) {
                const hay = `${it.title || ''} ${it.summary || ''} ${(it.tickers || []).map(t => `${t.code || ''} ${t.name || ''}`).join(' ')}`.toUpperCase();
                const hit = effectiveTerms.find(w => {
                    const c = String(w.code || '').toUpperCase();
                    const n = String(w.name || '').toUpperCase();
                    // 영문 별칭 보강 (엔비디아 <-> NVIDIA/NVDA, 테슬라 <-> TESLA/TSLA)
                    const aliases = [];
                    if (n === '엔비디아' || c === 'NVDA') aliases.push('NVIDIA', 'NVDA', '엔비디아');
                    if (n === '테슬라' || c === 'TSLA') aliases.push('TESLA', 'TSLA', '테슬라');
                    if (n === '애플' || c === 'AAPL') aliases.push('APPLE', 'AAPL', '애플');
                    return (c.length >= 2 && hasTokenMatch(hay, c)) || (n.length >= 2 && hasTokenMatch(hay, n)) || aliases.some(a => hasTokenMatch(hay, a));
                });
                if (hit) {
                    const firstTk = Array.isArray(it.tickers) && it.tickers[0] ? it.tickers[0] : null;
                    const scanCode = (/^\d{6}$/.test(hit.code) || /^[0-9][0-9A-Z]{5}$/.test(String(hit.code || '').toUpperCase()) || /^[A-Z.\-]{1,6}$/.test(hit.code))
                        ? hit.code
                        : (firstTk ? (firstTk.code || '') : '');
                    matchedNews.push({ ...it, matchedName: hit.name, scanCode });
                    if (matchedNews.length >= 6) break;
                }
            }

            // 3) 오늘·임박 증시 일정 & 의무보유·공모주 경보 (카테고리 + 기간 자율 선택)
            const cal = (memCache.quantHub && memCache.quantHub.calendar) || {};
            const todayYmd = nowParts.ymd;
            const maxDays = Number(prefs.eventDays) || 7;
            const upcomingEvents = [];
            const addDaysDiff = (ds) => {
                if (!ds || String(ds).length < 10) return 999;
                const d1 = new Date(`${todayYmd}T00:00:00+09:00`);
                const d2 = new Date(`${String(ds).slice(0, 10)}T00:00:00+09:00`);
                return Math.round((d2 - d1) / 86400000);
            };
            const curYm = todayYmd.slice(0, 7);
            const nextMoDate = new Date(`${todayYmd}T00:00:00+09:00`);
            nextMoDate.setDate(nextMoDate.getDate() + Math.max(maxDays, 7));
            const nextYm = `${nextMoDate.getFullYear()}-${String(nextMoDate.getMonth() + 1).padStart(2, '0')}`;
            const monthObjs = [];
            if (cal.months && cal.months[curYm]) monthObjs.push(cal.months[curYm]);
            if (nextYm !== curYm && cal.months && cal.months[nextYm]) monthObjs.push(cal.months[nextYm]);
            const seenEcon = new Set();
            const econList = [];
            if (Array.isArray(cal.us_economic)) econList.push(...cal.us_economic);
            monthObjs.forEach(mo => {
                if (Array.isArray(mo.us_economic)) econList.push(...mo.us_economic);
                if (Array.isArray(mo.economic)) econList.push(...mo.economic);
            });
            econList.forEach(ev => {
                const rawDt = String(ev.date || ev.t || '').slice(0, 10);
                const diff = addDaysDiff(rawDt);
                const impStr = String(ev.impact || '').toLowerCase();
                const isImportant = impStr === 'high' || impStr === 'medium' || Number(ev.impact || 0) >= 2
                    || /CPI|PPI|FOMC|GDP|PCE|Payroll|Jobless|Retail|Rate|Fed|PMI|ISM|고용|실업|금리/i.test(String(ev.event || ''));
                const dedupKey = `${rawDt}|${ev.event || ''}`;
                if (diff >= 0 && diff <= maxDays && isImportant && !seenEcon.has(dedupKey)) {
                    seenEcon.add(dedupKey);
                    upcomingEvents.push({
                        cat: 'econ',
                        diff,
                        tag: diff === 0 ? '오늘 지표' : `지표 D-${diff}`,
                        tone: impStr === 'high' ? 'red' : 'amber',
                        title: ev.event || ev.name || '경제지표',
                        sub: rawDt
                    });
                }
            });
            const seenEarn = new Set();
            const earnList = [];
            if (Array.isArray(cal.us_earnings)) earnList.push(...cal.us_earnings);
            monthObjs.forEach(mo => {
                if (Array.isArray(mo.us_earnings)) earnList.push(...mo.us_earnings);
                if (Array.isArray(mo.earnings)) earnList.push(...mo.earnings);
            });
            earnList.forEach(er => {
                const rawDt = String(er.date || '').slice(0, 10);
                const diff = addDaysDiff(rawDt);
                const ek = `${rawDt}|${er.symbol || ''}`;
                if (diff >= 0 && diff <= maxDays && er.key && !seenEarn.has(ek)) {
                    seenEarn.add(ek);
                    upcomingEvents.push({
                        cat: 'earn',
                        diff,
                        tag: diff === 0 ? '오늘 실적' : `실적 D-${diff}`,
                        tone: 'purple',
                        title: `${er.symbol || ''} ${er.name || ''}`.trim(),
                        sub: rawDt,
                        code: er.symbol || ''
                    });
                }
            });
            // [v241 V10] Include upcomingEstimated 60-day IPO lockup radar alongside confirmed SEIBro releases
            const lockItems = [
                ...((mn.lockup_schedule && Array.isArray(mn.lockup_schedule.items)) ? mn.lockup_schedule.items : []),
                ...((mn.lockup_schedule && Array.isArray(mn.lockup_schedule.upcomingEstimated))
                    ? mn.lockup_schedule.upcomingEstimated.map(x => Object.assign({}, x, { isEstimated: true }))
                    : [])
            ];
            lockItems.forEach(lk => {
                const diff = addDaysDiff(lk.date);
                if (diff >= 0 && diff <= maxDays) {
                    const rVal = lk.ratioPct != null ? lk.ratioPct : lk.ratio;
                    const ratio = rVal != null ? ` (${Number(rVal).toFixed(1)}%)` : '';
                    const estSuffix = lk.isEstimated ? ' · 추정' : '';
                    upcomingEvents.push({
                        cat: 'ipo_lock',
                        diff,
                        tag: diff === 0 ? `오늘 해제${estSuffix}` : `의무보유 D-${diff}${estSuffix}`,
                        tone: 'red',
                        title: `${lk.name || lk.stockName || '-'}${ratio}`,
                        sub: lk.date,
                        code: lk.code || ''
                    });
                }
            });
            const ipoItems = (mn.ipo_subscription && Array.isArray(mn.ipo_subscription.items)) ? mn.ipo_subscription.items : [];
            ipoItems.forEach(ip => {
                const listDt = String(ip.listingDate || '').slice(0, 10);
                const listDiff = addDaysDiff(listDt);
                const subStart = String(ip.poStartDate || ip.subDate || '').slice(0, 10);
                const subEnd = String(ip.poEndDate || subStart).slice(0, 10);
                const subDiff = addDaysDiff(subStart);
                const priceLabel = ip.fixPrice ? `${fmtNum(ip.fixPrice)}원` : (ip.hopeRange || '');
                if (subDiff >= -2 && subDiff <= maxDays && addDaysDiff(subEnd) >= 0) {
                    upcomingEvents.push({
                        cat: 'ipo_lock',
                        diff: Math.max(0, subDiff),
                        tag: subDiff <= 0 ? '청약 진행중' : `청약 D-${subDiff}`,
                        tone: 'green',
                        title: `${ip.name || '-'} ${priceLabel ? `(${priceLabel})` : ''}`.trim(),
                        sub: subStart
                    });
                } else if (listDiff >= 0 && listDiff <= maxDays) {
                    upcomingEvents.push({
                        cat: 'ipo_lock',
                        diff: listDiff,
                        tag: listDiff === 0 ? '오늘 상장' : `신규상장 D-${listDiff}`,
                        tone: 'blue',
                        title: `${ip.name || '-'} ${priceLabel ? `(공모가 ${priceLabel})` : ''}`.trim(),
                        sub: listDt
                    });
                }
            });
            upcomingEvents.sort((a, b) => (a.diff || 0) - (b.diff || 0));
            const filteredEvents = prefs.eventCat === 'all'
                ? upcomingEvents
                : upcomingEvents.filter(e => e.cat === prefs.eventCat);

            // 4) 주도 테마 TOP 4 + 성향별·사용자 커스텀 체크리스트
            let topThemes = [];
            if (Array.isArray(window.allThemes) && window.allThemes.length >= 4) {
                const parseD1 = (t) => {
                    const raw = (typeof t.day1Pos === 'number') ? t.day1Pos : t.day1;
                    const v = parseFloat(String(raw == null ? '' : raw).replace(/[%+,]/g, ''));
                    return Number.isFinite(v) ? v : -999;
                };
                topThemes = [...window.allThemes]
                    .map(t => ({ name: t.name, day1: parseD1(t) }))
                    .filter(t => t.name && t.day1 > -900)
                    .sort((a, b) => b.day1 - a.day1)
                    .slice(0, 4);
            }
            if (!topThemes.length && memCache.dailyBriefing && Array.isArray(memCache.dailyBriefing.topThemes)) {
                topThemes = memCache.dailyBriefing.topThemes.slice(0, 4);
            }

            const checks = loadRoutineChecks(todayYmd);
            const clItems = getActiveChecklist(prefs, activeMode);
            const doneCnt = clItems.filter(c => checks[c.id]).length;

            const modeMeta = {
                pre: { label: '🌅 장전 준비', desc: '개장 전 시그널·관심종목·일정·매매 원칙을 내 스타일대로 점검' },
                intra: { label: '⚡ 장중 관전', desc: '장중 주도 테마·내 관심종목 속보/공시·실시간 원칙 체크' },
                close: { label: '🌆 장마감 복기', desc: '당일 수급·공시·매매일지 점검 및 내일 관심종목 정리' },
            };

            // U-4: 향후 14일 내 보유·관심종목 실적/의무보유 이벤트 리스크 배너 수집
            const pfCodeSet = new Set();
            const pfNameSet = new Set();
            const pfNameByCode = new Map();
            const registerPfItem = (cRaw, nRaw) => {
                const c = String(cRaw || '').trim().toUpperCase();
                const n = String(nRaw || c).trim();
                if (c) {
                    pfCodeSet.add(c);
                    if (!pfNameByCode.has(c) || (n && n !== c)) pfNameByCode.set(c, n || c);
                }
                const nLow = n.toLowerCase();
                if (nLow.length >= 2 && /[가-힣]/.test(nLow)) pfNameSet.add(nLow);
            };
            readUserWatchlist().forEach(w => registerPfItem(w.code, w.name));
            watchTerms.forEach(w => registerPfItem(w.code, w.name));
            try {
                const xrRaw = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
                // [P1-11] 사용자가 직접 편집·저장한 X-Ray 포트폴리오만 모닝 브리핑/일정 알림에 연동
                if (xrRaw && xrRaw.userEdited === true && Array.isArray(xrRaw.holdings)) {
                    xrRaw.holdings.forEach(h => { if (h) registerPfItem(h.code || h.symbol, h.name); });
                }
            } catch (e) {}

            const pfEarn14 = [];
            const pfLock14 = [];
            const seenPfEarn = new Set();
            const seenPfLock = new Set();
            const allMonthVals = (cal.months && typeof cal.months === 'object') ? Object.values(cal.months) : [];
            const allEarnPool = [];
            if (Array.isArray(cal.us_earnings)) allEarnPool.push(...cal.us_earnings);
            allMonthVals.forEach(mo => {
                if (!mo || typeof mo !== 'object') return;
                if (Array.isArray(mo.us_earnings)) allEarnPool.push(...mo.us_earnings);
                if (Array.isArray(mo.earnings)) allEarnPool.push(...mo.earnings);
                else if (mo.earnings && typeof mo.earnings === 'object') {
                    Object.entries(mo.earnings).forEach(([dt, arr]) => {
                        if (Array.isArray(arr)) arr.forEach(x => allEarnPool.push({ ...x, date: x.date || dt }));
                    });
                }
            });
            allEarnPool.forEach(er => {
                if (!er) return;
                const sym = String(er.symbol || er.ticker || er.code || er.s || '').trim().toUpperCase();
                if (!sym || !pfCodeSet.has(sym)) return;
                const rawDt = String(er.date || er.d || '').slice(0, 10);
                const d14 = addDaysDiff(rawDt);
                if (d14 < 0 || d14 > 14) return;
                const k = `${sym}|${rawDt}`;
                if (seenPfEarn.has(k)) return;
                seenPfEarn.add(k);
                pfEarn14.push({ type: 'earn', code: sym, name: pfNameByCode.get(sym) || er.name || sym, date: rawDt, diff: d14 });
            });
            lockItems.forEach(lk => {
                if (!lk) return;
                const lkCode = String(lk.code || '').trim().toUpperCase();
                const lkName = String(lk.name || lk.stockName || '').trim();
                const lkNameLow = lkName.toLowerCase();
                const isMine = (lkCode && pfCodeSet.has(lkCode)) || (lkNameLow.length >= 2 && pfNameSet.has(lkNameLow));
                if (!isMine) return;
                const rawDt = String(lk.date || '').slice(0, 10);
                const d14 = addDaysDiff(rawDt);
                if (d14 < 0 || d14 > 14) return;
                const k = `${lkCode || lkNameLow}|${rawDt}`;
                if (seenPfLock.has(k)) return;
                seenPfLock.add(k);
                pfLock14.push({ type: 'lockup', code: lkCode, name: (lkCode && pfNameByCode.get(lkCode)) || lkName || lkCode, date: rawDt, diff: d14 });
            });

            const pfSummaryParts = [];
            if (pfEarn14.length > 0) pfSummaryParts.push(`실적 ${pfEarn14.length}건`);
            if (pfLock14.length > 0) pfSummaryParts.push(`SEIBro 의무보유 해제 ${pfLock14.length}건`);
            const pfBannerChips = [...pfEarn14, ...pfLock14].sort((a, b) => a.diff - b.diff).slice(0, 6);
            const routineEventRiskBannerHtml = pfSummaryParts.length > 0 ? `
                <div class="dj-event-risk-banner" id="dj-routine-event-risk-banner" role="status">
                    <div class="dj-ev-risk-lead">
                        <span>⚠️ 향후 14일 보유·관심 이벤트:</span>
                        <strong>${esc(pfSummaryParts.join(' · '))}</strong>
                    </div>
                    <div class="dj-ev-risk-chips">
                        ${pfBannerChips.map(ev => `
                            <button type="button" class="dj-ev-risk-chip ${ev.type === 'lockup' ? 'lockup' : 'earn'}" data-dj-go="${ev.type === 'lockup' ? 'market-note-lockup' : 'quant-calendar'}" title="${esc(ev.date)}">
                                ${ev.type === 'lockup' ? '🔓' : '📅'} ${esc(ev.name)} ${ev.type === 'lockup' ? '의무보유' : '실적'} ${ev.diff === 0 ? 'D-DAY' : `D-${ev.diff}`}
                            </button>
                        `).join('')}
                    </div>
                </div>
            ` : '';

            let routineThesisPillHtml = '';
            try {
                if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateAll === 'function') {
                    const thEv = window.DajavataThesisChecks.evaluateAll();
                    if (thEv && thEv.triggeredCount > 0) {
                        routineThesisPillHtml = `<button type="button" class="dj-thesis-trig-pill" id="dj-routine-thesis-pill" data-dj-go="pro-watchlist" title="0-LLM 킬스위치 발동 종목을 워치리스트에서 바로 점검">🚨 킬스위치 발동 ${thEv.triggeredCount}건 →</button>`;
                    }
                }
            } catch (e) {}

            // U-6: Morning Action Triage Queue (#dj-routine-triage-bar)
            const triageItems = (typeof window.dajavataBuildMorningTriageItems === 'function')
                ? window.dajavataBuildMorningTriageItems()
                : [];
            const triageCollapsed = !!prefs.triageCollapsed;
            const routineTriageHtml = triageItems.length > 0 ? `
                <div class="dj-triage-bar" id="dj-routine-triage-bar">
                    <div class="dj-triage-head">
                        <div class="dj-triage-title">
                            <span>🎯 오늘의 우선 점검 큐 (0-LLM Triage)</span>
                            <span class="dj-triage-cnt">${triageItems.length}건 관찰</span>
                        </div>
                        <button type="button" class="dj-triage-toggle" id="dj-triage-toggle">${triageCollapsed ? '▼ 펼치기' : '▲ 접기'}</button>
                    </div>
                    ${triageCollapsed ? '' : `
                        <div class="dj-triage-list">
                            ${triageItems.slice(0, 6).map(ti => `
                                <div class="dj-triage-row tone-${esc(ti.tone || 'info')}">
                                    <div class="dj-triage-main">
                                        <span class="dj-triage-badge tone-${esc(ti.tone || 'info')}">${esc(ti.badge)}</span>
                                        <strong class="dj-triage-stock">${esc(ti.name)}</strong>
                                        <span class="dj-triage-detail">${esc(ti.detail)}</span>
                                    </div>
                                    <div class="dj-triage-acts">
                                        <button type="button" class="dj-triage-act" data-dj-tri-act="brief" data-dj-tri-code="${esc(ti.code)}" data-dj-tri-name="${esc(ti.name)}">브리핑</button>
                                        <button type="button" class="dj-triage-act" data-dj-tri-act="chart" data-dj-tri-code="${esc(ti.code)}" data-dj-tri-name="${esc(ti.name)}">차트</button>
                                        <button type="button" class="dj-triage-act" data-dj-tri-act="journal" data-dj-tri-code="${esc(ti.code)}" data-dj-tri-name="${esc(ti.name)}">일지</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    `}
                </div>
            ` : '';

            mount.innerHTML = `
                <section class="dj-routine-card">
                    <div class="dj-routine-head" ${prefs.collapsed ? 'style="margin-bottom:0; padding-bottom:0; border-bottom:none;"' : ''}>
                        <div class="dj-routine-title-wrap">
                            <h2 class="dj-routine-title">
                                🧭 1분 원스크린 루틴 데스크
                                <span class="dj-suite-badge">${esc(nowParts.ymd)} ${esc(nowParts.hm)} KST</span>
                                <span class="dj-suite-badge dj-suite-badge-ok">체크 ${doneCnt}/${clItems.length}</span>
                                ${routineThesisPillHtml}
                            </h2>
                            <p class="dj-routine-sub">${esc(modeMeta[activeMode].desc)}</p>
                        </div>
                        <div class="dj-routine-modes">
                            ${['pre', 'intra', 'close'].map(m => `
                                <button type="button" class="dj-mode-pill ${activeMode === m ? 'active' : ''}" data-dj-rmode="${m}">${modeMeta[m].label}</button>
                            `).join('')}
                            <button type="button" class="dj-mode-pill" id="dj-rt-collapse" title="루틴 데스크 접기/펼치기">${prefs.collapsed ? '▼ 펼치기' : '▲ 접기'}</button>
                        </div>
                    </div>

                    ${prefs.collapsed ? '' : `${routineTriageHtml}${routineEventRiskBannerHtml}${(() => {
                        // [v150 U-08 / v167 P1-06] Surface 1 rotating user-authored book trading principle (supports both v.memo & legacy v.note)
                        try {
                            const rawBp = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}');
                            const getBookPrincipleText = (v) => (v && typeof (v.memo || v.note) === 'string') ? String(v.memo || v.note).trim() : '';
                            const entries = Object.entries(rawBp || {}).filter(([, v]) => getBookPrincipleText(v).length >= 3);
                            if (!entries.length) return '';
                            const dayIdx = Math.floor(Date.now() / 86400000) % entries.length;
                            const [postId, rec] = entries[dayIdx];
                            const bookPost = Array.isArray(window.allBookPosts) ? window.allBookPosts.find(p => p && String(p.id) === String(postId)) : null;
                            const bookTitle = (bookPost && ((bookPost.book_meta && bookPost.book_meta.bookTitle) || bookPost.title)) || '내 투자 서재';
                            return `<div id="dj-routine-book-principle" style="margin:0 0 10px; padding:8px 12px; border-radius:9px; border:1px solid rgba(167,139,250,0.35); background:rgba(139,92,246,0.10); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px;">
                                <span>📖 <strong>오늘의 내 서재 원칙</strong> <em style="opacity:0.8;">(${esc(bookTitle)})</em> — ${esc(getBookPrincipleText(rec).slice(0, 110))}</span>
                                <span style="font-size:11px; opacity:0.75;">저장 원칙 ${entries.length}개</span>
                            </div>`;
                        } catch (e) { return ''; }
                    })()}
                    <div class="dj-routine-grid">
                        <!-- 1. 글로벌·시장 심리 (한·미 통합 / 국장 / 미장 자율 전환) -->
                        <div class="dj-rbox">
                            <div class="dj-rbox-head">
                                <strong>⚡ 글로벌 · 시장 심리</strong>
                                <div class="dj-subpill-bar">
                                    ${[
                                        { id: 'both', lbl: '🌐 통합' },
                                        { id: 'kr', lbl: '🇰🇷 국장' },
                                        { id: 'us', lbl: '🇺🇸 미장' },
                                    ].map(s => `<button type="button" class="dj-subpill ${prefs.signalScope === s.id ? 'active' : ''}" data-dj-sig-scope="${s.id}">${s.lbl}</button>`).join('')}
                                    <button type="button" class="dj-link-btn" data-dj-go="market-note">상세 →</button>
                                </div>
                            </div>
                            <div class="dj-mini-kpi-row">
                                ${signalCards.map(sc => `
                                    <div class="dj-mini-kpi">
                                        <span class="lbl">${esc(sc.lbl)}</span>
                                        <span class="val ${sc.cls}">${sc.val}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </div>

                        <!-- 2. 내 관심종목·키워드 × 속보·공시 (즉석 편집·필터링) -->
                        <div class="dj-rbox">
                            <div class="dj-rbox-head">
                                <strong>📡 내 관심종목(${watchTerms.length}) × 속보·공시</strong>
                                <div style="display:flex; gap:5px;">
                                    <button type="button" class="dj-link-btn" id="dj-watch-sync-wl" title="실시간 워치리스트 종목을 그대로 불러오기">🔄 워치리스트</button>
                                    <button type="button" class="dj-link-btn" data-dj-go="news-wire">속보 전체 →</button>
                                </div>
                            </div>
                            <div class="dj-watch-chip-bar">
                                <button type="button" class="dj-watch-chip ${activeWatchKey === 'ALL' ? 'active' : ''}" data-dj-wfilter="ALL">전체</button>
                                ${watchTerms.map((w, idx) => {
                                    const chg = lookupLiveChgPct(w.code, w.name);
                                    const chgBadge = chg != null
                                        ? `<span class="dj-wchip-chg ${chg >= 0 ? 'dj-pos' : 'dj-neg'}">${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%</span>`
                                        : '';
                                    return `
                                        <span class="dj-watch-chip ${activeWatchKey === w.code || activeWatchKey === w.name ? 'active' : ''}">
                                            <button type="button" class="dj-watch-chip-lbl" data-dj-wfilter="${esc(w.code)}">${esc(w.name)}${chgBadge}</button>
                                            <button type="button" class="dj-watch-chip-del" data-dj-wdel="${idx}" title="삭제">×</button>
                                        </span>
                                    `;
                                }).join('')}
                            </div>
                            <div class="dj-inline-add">
                                <input type="text" class="dj-input dj-input-sm" id="dj-watch-add-input" placeholder="종목명·티커·키워드 입력 (예: 현대차, PLTR, HBM)">
                                <button type="button" class="dj-link-btn" id="dj-watch-add-btn">+ 추가</button>
                            </div>
                            <div class="dj-list-rows">
                                ${matchedNews.length > 0 ? matchedNews.map(n => `
                                    <div class="dj-list-row">
                                        <span class="dj-suite-badge" style="flex-shrink:0;">${esc(n.matchedName)}</span>
                                        ${n.url
                                            ? `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" class="dj-list-title dj-news-link" title="${esc(n.title || '')}">${esc(n.title || '')}</a>`
                                            : `<span class="dj-list-title">${esc(n.title || '')}</span>`}
                                        <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                                            ${n.scanCode ? `<button type="button" class="dj-mini-act-btn" data-dj-scan-code="${esc(n.scanCode)}" data-dj-scan-name="${esc(n.matchedName)}">차트</button>` : ''}
                                            <span style="font-size:10.5px; color:#94a3b8;">${esc(String(n.timeStr || n.published || '').slice(-5))}</span>
                                        </div>
                                    </div>
                                `).join('') : `
                                    <div class="dj-list-row" style="color:#94a3b8;">
                                        선택한 관심종목/키워드에 해당하는 최신 속보·공시가 없습니다. 위에서 다른 종목이나 키워드(예: 반도체, AI, HBM)를 추가해보세요.
                                    </div>
                                `}
                            </div>
                        </div>

                        <!-- 3. 오늘·임박 증시 일정 & 의무보유·공모주 경보 (카테고리·기간 선택) -->
                        <div class="dj-rbox">
                            <div class="dj-rbox-head">
                                <strong>🗓️ 임박 일정 · 의무보유 · 공모주 (${filteredEvents.length}건)</strong>
                                <button type="button" class="dj-link-btn" data-dj-go="quant-calendar">캘린더 →</button>
                            </div>
                            <div class="dj-filter-toolbar">
                                <div class="dj-subpill-bar">
                                    ${[
                                        { id: 'all', lbl: '전체' },
                                        { id: 'econ', lbl: '경제지표' },
                                        { id: 'earn', lbl: '주요실적' },
                                        { id: 'ipo_lock', lbl: '공모주·의무보유' },
                                    ].map(c => `<button type="button" class="dj-subpill ${prefs.eventCat === c.id ? 'active' : ''}" data-dj-evcat="${c.id}">${c.lbl}</button>`).join('')}
                                </div>
                                <div class="dj-subpill-bar">
                                    ${[3, 7, 14].map(d => `<button type="button" class="dj-subpill ${maxDays === d ? 'active' : ''}" data-dj-evdays="${d}">${d}일</button>`).join('')}
                                </div>
                            </div>
                            <div class="dj-list-rows">
                                ${filteredEvents.length > 0 ? filteredEvents.slice(0, 6).map(ev => `
                                    <div class="dj-list-row ${ev.code ? 'clickable' : ''}" ${ev.code ? `data-dj-scan-code="${esc(ev.code)}" data-dj-scan-name="${esc(ev.title)}"` : ''}>
                                        <span class="dj-ev-tag ev-${esc(ev.tone || 'blue')}">${esc(ev.tag)}</span>
                                        <span class="dj-list-title">${esc(ev.title)}</span>
                                        <span class="dj-muted" style="font-size:11px; flex-shrink:0;">${esc(String(ev.sub || '').slice(5, 10))}</span>
                                    </div>
                                `).join('') : `
                                    <div class="dj-list-row" style="color:#94a3b8;">
                                        선택한 조건(향후 ${maxDays}일)에 등록된 일정이 없습니다. 기간을 14일로 넓히거나 '전체'를 눌러보세요.
                                    </div>
                                `}
                            </div>
                        </div>

                        <!-- 4. 주도 테마 TOP 4 + 성향별·커스텀 데일리 체크리스트 -->
                        <div class="dj-rbox">
                            <div class="dj-rbox-head">
                                <strong>🔥 주도 테마 TOP 4 & 나만의 체크 (${doneCnt}/${clItems.length})</strong>
                                <div style="display:flex; gap:5px;">
                                    <button type="button" class="dj-link-btn" id="dj-cl-reset" title="현재 투자 성향 기본 체크리스트로 복원">↺ 기본복원</button>
                                    <button type="button" class="dj-link-btn" data-dj-go="main-home">히트맵 →</button>
                                </div>
                            </div>
                            <div class="dj-theme-chip-row">
                                ${topThemes.length > 0 ? topThemes.map(t => `
                                    <button type="button" class="dj-theme-chip" data-dj-theme="${esc(t.name)}">
                                        🔥 ${esc(t.name)} ${fmtPct(t.day1)}
                                    </button>
                                `).join('') : '<span style="font-size:12px; color:#94a3b8;">테마 데이터 로딩 중...</span>'}
                            </div>
                            <div class="dj-subpill-bar" style="margin-top:2px;">
                                ${Object.keys(STYLE_PRESETS).map(k => `
                                    <button type="button" class="dj-subpill ${prefs.stylePreset === k ? 'active' : ''}" data-dj-style="${k}">${STYLE_PRESETS[k].label}</button>
                                `).join('')}
                            </div>
                            <div class="dj-cl-progress-track" aria-hidden="true">
                                <div class="dj-cl-progress-fill" style="width:${clItems.length ? Math.round((doneCnt / clItems.length) * 100) : 0}%;"></div>
                            </div>
                            <div class="dj-list-rows">
                                ${clItems.map((c, idx) => `
                                    <div class="dj-check-item ${checks[c.id] ? 'done' : ''}">
                                        <label style="display:flex; align-items:center; gap:9px; flex:1; cursor:pointer; min-width:0;">
                                            <input type="checkbox" data-dj-chk="${esc(c.id)}" ${checks[c.id] ? 'checked' : ''}>
                                            <span>${esc(c.text)}</span>
                                        </label>
                                        <button type="button" class="dj-chk-del" data-dj-cl-del="${idx}" title="항목 삭제">✕</button>
                                    </div>
                                `).join('')}
                            </div>
                            <div class="dj-inline-add">
                                <input type="text" class="dj-input dj-input-sm" id="dj-cl-add-input" placeholder="나만의 매매 원칙·체크 항목 추가 후 Enter...">
                                <button type="button" class="dj-link-btn" id="dj-cl-add-btn">+ 추가</button>
                            </div>
                        </div>
                    </div>
                    `}
                </section>
            `;

            // --- 이벤트 바인딩 ---
            mount.querySelectorAll('[data-dj-rmode]').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeMode = btn.getAttribute('data-dj-rmode');
                    renderDesk();
                });
            });
            const collapseBtn = mount.querySelector('#dj-rt-collapse');
            if (collapseBtn) {
                collapseBtn.addEventListener('click', () => {
                    prefs.collapsed = !prefs.collapsed;
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            }
            // Box 1: 글로벌 시그널 스코프 전환
            mount.querySelectorAll('[data-dj-sig-scope]').forEach(btn => {
                btn.addEventListener('click', () => {
                    prefs.signalScope = btn.getAttribute('data-dj-sig-scope');
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            });
            // Box 2: 관심종목 필터/추가/삭제/워치리스트 동기화
            mount.querySelectorAll('[data-dj-wfilter]').forEach(btn => {
                btn.addEventListener('click', () => {
                    prefs.watchFilter = btn.getAttribute('data-dj-wfilter') || 'ALL';
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            });
            mount.querySelectorAll('[data-dj-wdel]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.getAttribute('data-dj-wdel'));
                    const cur = [...getActiveWatchList(prefs).items];
                    const removed = cur.splice(idx, 1)[0];
                    prefs.customWatch = cur;
                    if (removed && (prefs.watchFilter === removed.code || prefs.watchFilter === removed.name)) {
                        prefs.watchFilter = 'ALL';
                    }
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            });
            const addWatchAction = () => {
                const inp = mount.querySelector('#dj-watch-add-input');
                if (!inp) return;
                const item = resolveWatchItem(inp.value);
                if (!item) return;
                const cur = [...getActiveWatchList(prefs).items];
                if (!cur.some(x => String(x.code).toUpperCase() === String(item.code).toUpperCase() || x.name === item.name)) {
                    cur.unshift(item);
                }
                prefs.customWatch = cur.slice(0, 15);
                prefs.watchFilter = item.code;
                saveRoutinePrefs(prefs);
                renderDesk();
            };
            const watchAddBtn = mount.querySelector('#dj-watch-add-btn');
            const watchAddInp = mount.querySelector('#dj-watch-add-input');
            if (watchAddBtn) watchAddBtn.addEventListener('click', addWatchAction);
            if (watchAddInp) watchAddInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addWatchAction(); } });
            const syncWlBtn = mount.querySelector('#dj-watch-sync-wl');
            if (syncWlBtn) {
                syncWlBtn.addEventListener('click', () => {
                    const wl = readUserWatchlist();
                    prefs.customWatch = wl.length > 0 ? wl.slice(0, 12).map(x => ({ code: x.code, name: x.name })) : null;
                    prefs.watchFilter = 'ALL';
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            }
            // Box 3: 일정 카테고리/기간 필터
            mount.querySelectorAll('[data-dj-evcat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    prefs.eventCat = btn.getAttribute('data-dj-evcat') || 'all';
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            });
            mount.querySelectorAll('[data-dj-evdays]').forEach(btn => {
                btn.addEventListener('click', () => {
                    prefs.eventDays = Number(btn.getAttribute('data-dj-evdays')) || 7;
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            });
            // Box 4: 성향 프리셋 전환 & 체크리스트 추가/삭제/복원
            mount.querySelectorAll('[data-dj-style]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const st = btn.getAttribute('data-dj-style');
                    if (STYLE_PRESETS[st]) {
                        prefs.stylePreset = st;
                        prefs.customChecklist = null;
                        saveRoutinePrefs(prefs);
                        renderDesk();
                    }
                });
            });
            mount.querySelectorAll('[data-dj-chk]').forEach(inp => {
                inp.addEventListener('change', () => {
                    saveRoutineCheck(todayYmd, inp.getAttribute('data-dj-chk'), inp.checked);
                    renderDesk();
                });
            });
            mount.querySelectorAll('[data-dj-cl-del]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.getAttribute('data-dj-cl-del'));
                    const curModeList = [...getActiveChecklist(prefs, activeMode)];
                    curModeList.splice(idx, 1);
                    if (!prefs.customChecklist) prefs.customChecklist = {};
                    prefs.customChecklist[activeMode] = curModeList;
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            });
            const addClAction = () => {
                const inp = mount.querySelector('#dj-cl-add-input');
                if (!inp) return;
                const text = inp.value.trim();
                if (!text) return;
                const curModeList = [...getActiveChecklist(prefs, activeMode)];
                curModeList.push({ id: `usr_${Date.now().toString(36)}`, text });
                if (!prefs.customChecklist) prefs.customChecklist = {};
                prefs.customChecklist[activeMode] = curModeList;
                saveRoutinePrefs(prefs);
                renderDesk();
            };
            const clAddBtn = mount.querySelector('#dj-cl-add-btn');
            const clAddInp = mount.querySelector('#dj-cl-add-input');
            if (clAddBtn) clAddBtn.addEventListener('click', addClAction);
            if (clAddInp) clAddInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addClAction(); } });
            const clResetBtn = mount.querySelector('#dj-cl-reset');
            if (clResetBtn) {
                clResetBtn.addEventListener('click', () => {
                    if (prefs.customChecklist) delete prefs.customChecklist[activeMode];
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            }
            // 공통 이동 & 스캐너 & 테마 클릭
            mount.querySelectorAll('[data-dj-go]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-dj-go');
                    if (target === 'market-note-lockup' && window.MarketNote) window.MarketNote.open('lockup');
                    else if (target === 'market-note' && window.MarketNote) window.MarketNote.open('pulse');
                    else if (target === 'news-wire' && window.NewsWire) window.NewsWire.open();
                    else if (target === 'quant-calendar' && window.QuantHub) window.QuantHub.navigate('quant-calendar');
                    else if (target === 'pro-watchlist') {
                        const li = document.querySelector('#trader-menu-list li[data-action="pro-watchlist"]');
                        if (li) li.click();
                        else if (window.DajavataPro && typeof window.DajavataPro.navigate === 'function') window.DajavataPro.navigate('pro-watchlist');
                    } else if (target === 'main-home') {
                        const li = document.querySelector('#home-menu-list li[data-action="main-home"]');
                        if (li) li.click();
                    }
                });
            });
            mount.querySelectorAll('[data-dj-scan-code]').forEach(el => {
                el.addEventListener('click', () => {
                    const cd = el.getAttribute('data-dj-scan-code');
                    const nm = el.getAttribute('data-dj-scan-name');
                    if (cd && typeof window.openInDajavataScanner === 'function') {
                        window.openInDajavataScanner(cd, nm || cd);
                    }
                });
            });
            const triageToggleBtn = mount.querySelector('#dj-triage-toggle');
            if (triageToggleBtn) {
                triageToggleBtn.addEventListener('click', () => {
                    prefs.triageCollapsed = !prefs.triageCollapsed;
                    saveRoutinePrefs(prefs);
                    renderDesk();
                });
            }
            mount.querySelectorAll('[data-dj-tri-act]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const act = btn.getAttribute('data-dj-tri-act');
                    const cd = btn.getAttribute('data-dj-tri-code') || '';
                    const nm = btn.getAttribute('data-dj-tri-name') || cd;
                    if (!cd) return;
                    if (act === 'brief') {
                        const found = (Array.isArray(window.allStocks) && window.allStocks.find(s => s && String(s.code).toUpperCase() === cd.toUpperCase()))
                            || { code: cd, name: nm, isOverseas: isUsStockSafe(cd) };
                        if (typeof window.openStockBriefingModal === 'function') window.openStockBriefingModal(found);
                        else if (typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(cd, nm);
                    } else if (act === 'chart') {
                        if (typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(cd, nm);
                    } else if (act === 'journal') {
                        if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                            window.TraderRoom.navigate('trader-journal', {
                                action: 'newFromPlan',
                                plan: {
                                    stockCode: cd,
                                    stockName: nm,
                                    market: isUsStockSafe(cd) ? 'US Equity' : 'KOSPI',
                                    setup: '모닝 트리아지 점검'
                                }
                            });
                        }
                    }
                });
            });

            mount.querySelectorAll('[data-dj-theme]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const name = btn.getAttribute('data-dj-theme');
                    if (name && window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                        window.DajavataApp.openTheme(name);
                    } else if (name && typeof window.openThemeDetailByName === 'function') {
                        window.openThemeDetailByName(name);
                    } else if (name) {
                        const u = new URL(window.location.href);
                        u.searchParams.set('view', 'theme');
                        u.searchParams.set('name', name);
                        window.location.href = u.toString();
                    }
                });
            });
        };

        renderDesk();
        if (window._djActiveThesisSyncHandler) {
            window.removeEventListener('dajavata:thesis-checks-updated', window._djActiveThesisSyncHandler);
            window.removeEventListener('dajavata:vault-restored', window._djActiveThesisSyncHandler);
            window.removeEventListener('dajavata:watchlist-updated', window._djActiveThesisSyncHandler);
            window.removeEventListener('dajavata:intel-caches-ready', window._djActiveThesisSyncHandler);
        }
        const refreshIfAlive = () => {
            if (!document.body.contains(mount)) {
                window.removeEventListener('dajavata:thesis-checks-updated', refreshIfAlive);
                window.removeEventListener('dajavata:vault-restored', refreshIfAlive);
                window.removeEventListener('dajavata:watchlist-updated', refreshIfAlive);
                window.removeEventListener('dajavata:intel-caches-ready', refreshIfAlive);
                return;
            }
            prefs = loadRoutinePrefs();
            renderDesk();
        };
        window._djActiveThesisSyncHandler = refreshIfAlive;
        window.addEventListener('dajavata:thesis-checks-updated', refreshIfAlive);
        window.addEventListener('dajavata:vault-restored', refreshIfAlive);
        window.addEventListener('dajavata:watchlist-updated', refreshIfAlive);
        window.addEventListener('dajavata:intel-caches-ready', refreshIfAlive);
    }

    // =========================================================================
    // FEATURE 2: 포트폴리오 X-Ray (한·미 혼합 백테스트 & 상관계수 매트릭스)
    // =========================================================================
    const XRAY_PRESETS = {
        kr_core: [
            { code: '005930', name: '삼성전자', weight: 30 },
            { code: '000660', name: 'SK하이닉스', weight: 30 },
            { code: '005380', name: '현대차', weight: 20 },
            { code: '035420', name: 'NAVER', weight: 20 },
        ],
        us_tech: [
            { code: 'NVDA', name: '엔비디아', weight: 30 },
            { code: 'AAPL', name: '애플', weight: 25 },
            { code: 'MSFT', name: '마이크로소프트', weight: 25 },
            { code: 'QQQ', name: '나스닥100 ETF', weight: 20 },
        ],
        barbell: [
            { code: '005930', name: '삼성전자', weight: 25 },
            { code: '069500', name: 'KODEX 200', weight: 25 },
            { code: 'NVDA', name: '엔비디아', weight: 25 },
            { code: 'SPY', name: 'S&P 500 ETF', weight: 25 },
        ],
    };

    const XRAY_STATE_KEY = 'dajavata_xray_state_v1';
    let _lastSavedXrayRaw = null;
    function getDefaultXRayState() {
        return {
            holdings: XRAY_PRESETS.barbell.map(x => ({ ...x })),
            days: 252,
            initialMan: 1000,
            monthlyMan: 0,
            rebalance: 'none',
            benchmark: 'SPY',
            fxMode: 'exposed',
            userEdited: false,
        };
    }
    function loadXRayState() {
        const def = getDefaultXRayState();
        try {
            const rawStr = localStorage.getItem(XRAY_STATE_KEY);
            _lastSavedXrayRaw = rawStr;
            const raw = JSON.parse(rawStr || 'null');
            if (raw && Array.isArray(raw.holdings) && raw.holdings.length >= 1) {
                const fxMode = raw.fxMode === 'hedged' ? 'hedged' : 'exposed';
                const userEdited = raw.userEdited === true;
                return { ...def, ...raw, fxMode, userEdited, loading: false, result: null, error: '' };
            }
        } catch (e) {}
        return { ...def, loading: false, result: null, error: '' };
    }
    function syncXRayFromStorage(force = false) {
        try {
            const rawStr = localStorage.getItem(XRAY_STATE_KEY);
            if (!force && rawStr === _lastSavedXrayRaw) return false;
            _lastSavedXrayRaw = rawStr;
            const def = getDefaultXRayState();
            const raw = JSON.parse(rawStr || 'null');
            const next = (raw && Array.isArray(raw.holdings) && raw.holdings.length >= 1) ? { ...def, ...raw } : def;
            xrayState.holdings = next.holdings.map(h => ({ ...h }));
            xrayState.days = Number(next.days) || 252;
            xrayState.initialMan = Number(next.initialMan) || 1000;
            xrayState.monthlyMan = Number(next.monthlyMan) || 0;
            xrayState.rebalance = next.rebalance || 'none';
            xrayState.benchmark = next.benchmark || 'SPY';
            xrayState.fxMode = next.fxMode === 'hedged' ? 'hedged' : 'exposed';
            xrayState.userEdited = !!(raw && raw.userEdited === true);
            xrayState.result = null;
            xrayState.error = '';
            return true;
        } catch (e) {
            return false;
        }
    }
    function saveXRayState(markEdited = false) {
        // [v149 P1-18 / A1] Never overwrite user's real saved holdings while browsing a temporary Compare Preview Session
        if (xrayState && xrayState.compareSession) return;
        if (markEdited) xrayState.userEdited = true;
        // [P1-11] 미편집 기본 예시 프리셋은 localStorage에 자동 기록하지 않아 뉴스·알림 오염 차단
        if (!xrayState.userEdited) return;
        try {
            const serialized = JSON.stringify({
                holdings: xrayState.holdings,
                days: xrayState.days,
                initialMan: xrayState.initialMan,
                monthlyMan: xrayState.monthlyMan,
                rebalance: xrayState.rebalance,
                benchmark: xrayState.benchmark,
                fxMode: xrayState.fxMode === 'hedged' ? 'hedged' : 'exposed',
                userEdited: true,
            });
            localStorage.setItem(XRAY_STATE_KEY, serialized);
            _lastSavedXrayRaw = serialized;
        } catch (e) {}
    }

    const xrayState = loadXRayState();

    async function fetchDailyCloses(code) {
        const key = String(code || '').trim().toUpperCase();
        if (!key) return null;
        const cached = memCache.candles[key];
        if (cached && (Date.now() - cached.ts < 300000) && cached.rows.length > 20) {
            return cached.rows;
        }
        const url = `${getApiBase()}/api/chart/${encodeURIComponent(key)}?periodType=dayCandle`;
        const d = await fetchJsonSafe(url, 26000);
        const arr = (d && Array.isArray(d.priceInfos))
            ? d.priceInfos
            : ((d && Array.isArray(d.candles)) ? d.candles : (Array.isArray(d) ? d : []));
        const rows = [];
        for (const c of arr) {
            let t = c.localDate || c.time || c.date || '';
            if (typeof t === 'number') {
                const dt = new Date(t > 1e12 ? t : t * 1000);
                t = dt.toISOString().slice(0, 10);
            } else if (typeof t === 'string') {
                const s = t.trim();
                if (/^\d{8}/.test(s)) {
                    t = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
                } else {
                    t = s.slice(0, 10);
                }
            }
            const cl = Number(c.closePrice != null ? c.closePrice : c.close);
            if (/^\d{4}-\d{2}-\d{2}$/.test(t) && cl > 0) {
                rows.push({ time: t, close: cl });
            }
        }
        rows.sort((a, b) => a.time.localeCompare(b.time));
        // 날짜 중복 제거
        const dedup = [];
        const seen = new Set();
        for (const r of rows) {
            if (!seen.has(r.time)) { seen.add(r.time); dedup.push(r); }
        }
        if (dedup.length > 15) {
            memCache.candles[key] = { ts: Date.now(), rows: dedup };
            return dedup;
        }
        return null;
    }

    function calcPearson(a, b) {
        if (!Array.isArray(a) || !Array.isArray(b)) return null;
        const n = Math.min(a.length, b.length);
        if (n < 5) return null;
        let sa = 0, sb = 0;
        for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; }
        const ma = sa / n, mb = sb / n;
        let num = 0, da = 0, db = 0;
        for (let i = 0; i < n; i++) {
            const xa = a[i] - ma, xb = b[i] - mb;
            num += xa * xb;
            da += xa * xa;
            db += xb * xb;
        }
        const den = Math.sqrt(da * db);
        if (!Number.isFinite(den) || den <= 1e-12) return null;
        const r = num / den;
        return Number.isFinite(r) ? r : null;
    }

    // [v181 U-07] Pure-JS Money-Weighted XIRR (Newton-Raphson with strict convergence + bisection fallback over [-0.95, 10])
    function computeXrayXirrPct(cashflows) {
        if (!Array.isArray(cashflows) || cashflows.length < 2) return null;
        const t0 = cashflows[0].ts;
        const yrs = cashflows.map(cf => ({ amt: cf.amt, y: (cf.ts - t0) / (365.25 * 86400000) }));
        const maxY = yrs[yrs.length - 1].y;
        if (!(maxY >= 0.05)) return null;
        const npv = (r) => {
            let s = 0;
            for (let i = 0; i < yrs.length; i++) {
                s += yrs[i].amt / Math.pow(1 + r, yrs[i].y);
            }
            return s;
        };
        const dnpv = (r) => {
            let s = 0;
            for (let i = 0; i < yrs.length; i++) {
                if (yrs[i].y === 0) continue;
                s -= yrs[i].y * yrs[i].amt / Math.pow(1 + r, yrs[i].y + 1);
            }
            return s;
        };
        let r = 0.08;
        let converged = false;
        for (let iter = 0; iter < 50; iter++) {
            const f = npv(r);
            if (!Number.isFinite(f)) break;
            if (Math.abs(f) < 1e-4) { converged = true; break; }
            const df = dnpv(r);
            if (!Number.isFinite(df) || Math.abs(df) < 1e-12) break;
            const next = r - f / df;
            if (!Number.isFinite(next) || next <= -0.98 || next > 20) break;
            if (Math.abs(next - r) < 1e-7 && Math.abs(npv(next)) < 1e-3) { r = next; converged = true; break; }
            r = next;
        }
        if (converged && Number.isFinite(r) && r > -0.99 && r < 20) return r * 100;
        let lo = -0.95, hi = 10.0;
        const fLo = npv(lo), fHi = npv(hi);
        if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;
        let a = lo, b = hi, fa = fLo;
        for (let iter = 0; iter < 70; iter++) {
            const mid = (a + b) / 2;
            const fm = npv(mid);
            if (!Number.isFinite(fm)) return null;
            if (Math.abs(fm) < 1e-4 || (b - a) < 1e-7) return mid * 100;
            if (fa * fm <= 0) { b = mid; } else { a = mid; fa = fm; }
        }
        return ((a + b) / 2) * 100;
    }

    function runBacktestMath(seriesMap, holdings, benchRows, opts, fxRows = null) {
        // 공통 날짜 축 생성 (가장 늦은 시작일 ~ 가장 빠른 종료일, 공휴일 차이 forward-fill)
        const validHoldings = holdings.filter(h => seriesMap[h.code] && seriesMap[h.code].length > 15);
        const failedHoldings = holdings.filter(h => !seriesMap[h.code] || seriesMap[h.code].length <= 15);
        if (validHoldings.length < 1) throw new Error('유효한 가격 데이터를 불러온 종목이 없습니다.');

        const totalW = validHoldings.reduce((s, h) => s + Math.max(0, Number(h.weight) || 0), 0);
        if (totalW <= 0) throw new Error('종목 비중 합계가 0%보다 커야 합니다.');
        const normH = validHoldings.map(h => ({ ...h, w: (Math.max(0, Number(h.weight) || 0)) / totalW }));

        const hasUsHoldings = normH.some(h => isUsStockSafe(h.code));
        const benchIsUs = !!(benchRows && benchRows.length > 15 && isUsStockSafe(opts.benchmark));
        let fxAppliedMode = 'kr_only';
        if (hasUsHoldings || benchIsUs) {
            if (opts.fxMode === 'hedged') {
                fxAppliedMode = 'hedged';
            } else if (Array.isArray(fxRows) && fxRows.length > 15) {
                fxAppliedMode = 'exposed';
            } else {
                fxAppliedMode = 'hedged_fallback';
            }
        }

        // 환노출 KRW 모드: 미국 종목/벤치마크 일봉 종가에 해당 거래일(또는 직전 영업일) USD/KRW 일봉 종가를 곱해 실제 원화 환산 가격 시계열 생성
        const applyFxToSeries = (assetRows, fxSeries) => {
            if (!Array.isArray(assetRows) || !Array.isArray(fxSeries) || fxSeries.length === 0) return assetRows;
            let fi = 0;
            let lastFx = fxSeries[0].close;
            return assetRows.map(r => {
                while (fi < fxSeries.length && fxSeries[fi].time <= r.time) {
                    lastFx = fxSeries[fi].close;
                    fi++;
                }
                return { time: r.time, close: r.close * lastFx };
            });
        };

        const effSeriesMap = {};
        normH.forEach(h => {
            const rawSeries = seriesMap[h.code];
            effSeriesMap[h.code] = (fxAppliedMode === 'exposed' && isUsStockSafe(h.code))
                ? applyFxToSeries(rawSeries, fxRows)
                : rawSeries;
        });
        const effBenchRows = (benchRows && benchRows.length > 15)
            ? ((fxAppliedMode === 'exposed' && benchIsUs) ? applyFxToSeries(benchRows, fxRows) : benchRows)
            : null;

        const allSets = normH.map(h => effSeriesMap[h.code]);
        if (effBenchRows && effBenchRows.length > 15) allSets.push(effBenchRows);
        if (fxAppliedMode === 'exposed' && Array.isArray(fxRows) && fxRows.length > 0) allSets.push(fxRows);

        const startDate = allSets.reduce((mx, arr) => arr[0].time > mx ? arr[0].time : mx, '0000-00-00');
        const endDate = allSets.reduce((mn, arr) => arr[arr.length - 1].time < mn ? arr[arr.length - 1].time : mn, '9999-12-31');

        const dateSet = new Set();
        allSets.forEach(arr => arr.forEach(r => {
            if (r.time >= startDate && r.time <= endDate) dateSet.add(r.time);
        }));
        let dates = Array.from(dateSet).sort();
        // [v216 SU1] Calendar-date cutoff prevents crypto-mixed 365d/yr portfolios from truncating 1Y (252) to ~8.3 months
        if (dates.length > opts.days) {
            const hasCryptoAsset = normH.some(h => h.code.startsWith('KRW-') || /-USD$/.test(h.code));
            if (hasCryptoAsset) {
                const endMs = Date.parse(`${dates[dates.length - 1]}T00:00:00Z`);
                const calDays = Math.round((opts.days / 252) * 365.25);
                const cutYmd = new Date(endMs - calDays * 86400 * 1000).toISOString().slice(0, 10);
                const byCal = dates.filter(d => d >= cutYmd);
                dates = byCal.length >= 15 ? byCal : dates.slice(-opts.days);
            } else {
                dates = dates.slice(-opts.days);
            }
        }
        if (dates.length < 15) throw new Error('종목 간 겹치는 거래일 구간이 너무 짧습니다(최소 15거래일 필요).');

        const alignPrices = (arr) => {
            const byDate = {};
            arr.forEach(r => { byDate[r.time] = r.close; });
            let last = arr.find(r => r.time <= dates[0]) ? arr.filter(r => r.time <= dates[0]).slice(-1)[0].close : arr[0].close;
            return dates.map(dt => {
                if (byDate[dt] != null) last = byDate[dt];
                return last;
            });
        };

        const pxByCode = {};
        const retByCode = {};
        const realDatePriceByCode = {};
        normH.forEach(h => {
            const rawMap = {};
            effSeriesMap[h.code].forEach(r => { rawMap[r.time] = r.close; });
            realDatePriceByCode[h.code] = rawMap;
            const px = alignPrices(effSeriesMap[h.code]);
            pxByCode[h.code] = px;
            const rets = [];
            for (let i = 1; i < px.length; i++) rets.push((px[i] / px[i - 1]) - 1);
            retByCode[h.code] = rets;
        });

        const benchPx = (effBenchRows && effBenchRows.length > 15) ? alignPrices(effBenchRows) : null;
        const benchRealDateMap = {};
        if (effBenchRows && effBenchRows.length > 15) {
            effBenchRows.forEach(r => { benchRealDateMap[r.time] = r.close; });
        }

        // 포트폴리오 시뮬레이션 (거치식 + 월 적립식 DCA + 실제 리밸런싱 반영 TWR)
        // [v135 P1-10] 한·미 혼합 휴장일에는 FFill 종가로 가상 매수하지 않고 종목별 첫 실제 거래일에 대기 현금 체결
        const initCap = Math.max(10, Number(opts.initialMan) || 1000) * 10000;
        const dcaCap = Math.max(0, Number(opts.monthlyMan) || 0) * 10000;
        let shares = {};
        const pendingDcaCash = {};
        normH.forEach(h => {
            shares[h.code] = (initCap * h.w) / pxByCode[h.code][0];
            pendingDcaCash[h.code] = 0;
        });
        let benchShares = benchPx ? (initCap / benchPx[0]) : 0;
        let pendingBenchCash = 0;

        let totalInvested = initCap;
        const xrayCashflows = [{ ts: new Date(`${dates[0]}T00:00:00Z`).getTime(), amt: -initCap }];
        const portEq = [];
        const portRetPct = [];
        const benchRetPct = [];
        const portDailyRets = [];
        let lastMonth = dates[0].slice(0, 7);
        let monthStep = 0;
        let pendingRebal = false;

        for (let i = 0; i < dates.length; i++) {
            const dt = dates[i];
            const curMonth = dt.slice(0, 7);
            let cashFlowToday = 0;
            let isNewMonth = false;
            if (i > 0 && curMonth !== lastMonth) {
                lastMonth = curMonth;
                monthStep += 1;
                isNewMonth = true;
                if (dcaCap > 0) {
                    cashFlowToday = dcaCap;
                    totalInvested += dcaCap;
                    xrayCashflows.push({ ts: new Date(`${dt}T00:00:00Z`).getTime(), amt: -dcaCap });
                    normH.forEach(h => { pendingDcaCash[h.code] += dcaCap * h.w; });
                    if (benchPx) pendingBenchCash += dcaCap;
                }
            }
            // 종목별 실제 거래일에만 대기 중인 적립금(DCA)을 실제 종가로 체결 (휴장일 가상 체결 제거)
            normH.forEach(h => {
                if (pendingDcaCash[h.code] > 0) {
                    const realPx = realDatePriceByCode[h.code][dt];
                    if (realPx != null && realPx > 0) {
                        shares[h.code] += pendingDcaCash[h.code] / realPx;
                        pendingDcaCash[h.code] = 0;
                    }
                }
            });
            if (benchPx && pendingBenchCash > 0) {
                const realBenchPx = benchRealDateMap[dt];
                if (realBenchPx != null && realBenchPx > 0) {
                    benchShares += pendingBenchCash / realBenchPx;
                    pendingBenchCash = 0;
                }
            }
            if (isNewMonth) {
                const doRebal = (opts.rebalance === 'quarterly' && monthStep % 3 === 0)
                    || (opts.rebalance === 'semiannual' && monthStep % 6 === 0);
                if (doRebal) pendingRebal = true;
            }
            // [v180 D-16 / v219 Track C-3] Execute rebalance atomically ONLY when every holding has a real open-market price (+ optional realistic transaction fee drag)
            if (pendingRebal && normH.every(h => realDatePriceByCode[h.code][dt] != null && realDatePriceByCode[h.code][dt] > 0)) {
                const curValReb = normH.reduce((s, h) => s + shares[h.code] * realDatePriceByCode[h.code][dt] + pendingDcaCash[h.code], 0);
                let feeDrag = 0;
                if (opts.includeFees && curValReb > 0) {
                    // [v225 P2-15] Directional asymmetric fee/tax model (KR buy 0.015%, KR sell 0.215%, KR ETF 0.015%, KRW crypto 0.05%, US 0.10%)
                    const krEtfRe = /(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|KOSEF|PLUS|ARIRANG|TIMEFOLIO|ETF|ETN)/i;
                    normH.forEach(h => {
                        const realPx = realDatePriceByCode[h.code][dt];
                        const curPosVal = shares[h.code] * realPx + pendingDcaCash[h.code];
                        const targetPosVal = curValReb * h.w;
                        const delta = targetPosVal - curPosVal;
                        const tradedAmt = Math.abs(delta);
                        if (!(tradedAmt > 0)) return;
                        const upCd = String(h.code || '').toUpperCase();
                        let rate = 0.001;
                        if (upCd.startsWith('KRW-')) {
                            rate = 0.0005;
                        } else if (isUsStockSafe(upCd)) {
                            rate = 0.001;
                        } else {
                            const isKrEtf = krEtfRe.test(String(h.name || ''));
                            rate = (delta < 0 && !isKrEtf) ? 0.00215 : 0.00015;
                        }
                        feeDrag += tradedAmt * rate;
                    });
                }
                const netValReb = Math.max(0, curValReb - feeDrag);
                normH.forEach(h => {
                    const realPx = realDatePriceByCode[h.code][dt];
                    shares[h.code] = (netValReb * h.w) / realPx;
                    pendingDcaCash[h.code] = 0;
                });
                pendingRebal = false;
            }
            const curVal = normH.reduce((s, h) => s + shares[h.code] * pxByCode[h.code][i] + pendingDcaCash[h.code], 0);
            if (i > 0) {
                // 실제 보유 주식수·대기현금·리밸런싱 상태를 반영한 시간가중 일수익률(TWR, 당일 신규 적립금 제외)
                const prevVal = portEq[i - 1];
                const dayR = prevVal > 0 ? ((curVal - cashFlowToday) / prevVal) - 1 : 0;
                portDailyRets.push(Number.isFinite(dayR) ? dayR : 0);
            }
            portEq.push(curVal);
            portRetPct.push(((curVal / totalInvested) - 1) * 100);
            if (benchPx) {
                const bVal = benchShares * benchPx[i] + pendingBenchCash;
                benchRetPct.push(((bVal / totalInvested) - 1) * 100);
            }
        }

        // 실제 경과 달력 일수(한·미 합집합 268일 왜곡 차단) 기반 CAGR / MDD / 연환산 변동성 / Sharpe 산출
        let nav = 1.0, peak = 1.0, maxDD = 0;
        const portNavSeries = [1.0];
        const ddSeries = [0];
        for (const r of portDailyRets) {
            nav *= (1 + r);
            portNavSeries.push(nav);
            if (nav > peak) peak = nav;
            const dd = ((nav - peak) / peak) * 100;
            ddSeries.push(dd);
            if (dd < maxDD) maxDD = dd;
        }
        const startMs = new Date(`${dates[0]}T00:00:00Z`).getTime();
        const endMs = new Date(`${dates[dates.length - 1]}T00:00:00Z`).getTime();
        const calendarYears = Math.max(0.1, (endMs - startMs) / (365.25 * 86400000));
        const effPeriodsPerYear = Math.max(50, portDailyRets.length / calendarYears);
        const cagr = (Math.pow(Math.max(1e-6, nav), 1 / calendarYears) - 1) * 100;
        const finalPortVal = portEq[portEq.length - 1] || 0;
        const xirrPct = computeXrayXirrPct([...xrayCashflows, { ts: endMs, amt: finalPortVal }]);
        const meanR = portDailyRets.reduce((a, b) => a + b, 0) / portDailyRets.length;
        const varR = portDailyRets.reduce((a, b) => a + (b - meanR) ** 2, 0) / Math.max(1, portDailyRets.length - 1);
        const stdDaily = Math.sqrt(varR);
        const annVol = stdDaily * Math.sqrt(effPeriodsPerYear) * 100;
        const sharpe = annVol > 0.01 ? ((cagr - 3.25) / annVol) : 0;
        const rfDaily = Math.pow(1 + 0.0325, 1 / effPeriodsPerYear) - 1;
        const arithSharpe = stdDaily > 1e-12
            ? ((meanR - rfDaily) / stdDaily) * Math.sqrt(effPeriodsPerYear)
            : 0;

        // U-4: 기관급 리스크 지표 (Sortino Ratio · Benchmark Beta & Jensen's Alpha · Max Underwater Duration)
        const downSqSum = portDailyRets.reduce((acc, r) => {
            const ex = r - rfDaily;
            return ex < 0 ? acc + (ex * ex) : acc;
        }, 0);
        const downDevDaily = portDailyRets.length > 0 ? Math.sqrt(downSqSum / portDailyRets.length) : 0;
        const downDevAnn = downDevDaily * Math.sqrt(effPeriodsPerYear) * 100;
        const sortino = downDevAnn > 0.01 ? ((cagr - 3.25) / downDevAnn) : null;

        // B-09: Beta & Jensen's Alpha — 포트폴리오(최소 1종목 실제 바 존재)와 벤치마크가 모두 실제 거래된 공통 거래일만 사용
        let beta = null;
        let jensenAlpha = null;
        let betaCommonDays = 0;
        if (benchPx && benchPx.length === dates.length && portDailyRets.length >= 6) {
            const commonActiveIdx = [];
            for (let i = 0; i < dates.length; i++) {
                const dt = dates[i];
                const portTraded = normH.some(h => realDatePriceByCode[h.code][dt] != null);
                const benchTraded = benchRealDateMap[dt] != null;
                if (portTraded && benchTraded) commonActiveIdx.push(i);
            }
            betaCommonDays = commonActiveIdx.length;
            if (commonActiveIdx.length >= 7) {
                const cPortRets = [];
                const cBenchRets = [];
                let benchNav = 1.0;
                for (let k = 1; k < commonActiveIdx.length; k++) {
                    const prevI = commonActiveIdx[k - 1];
                    const curI = commonActiveIdx[k];
                    const pr = portNavSeries[prevI] > 0 ? ((portNavSeries[curI] / portNavSeries[prevI]) - 1) : 0;
                    const bPrev = benchRealDateMap[dates[prevI]];
                    const bCur = benchRealDateMap[dates[curI]];
                    const br = bPrev > 0 ? ((bCur / bPrev) - 1) : 0;
                    const cleanPr = Number.isFinite(pr) ? pr : 0;
                    const cleanBr = Number.isFinite(br) ? br : 0;
                    cPortRets.push(cleanPr);
                    cBenchRets.push(cleanBr);
                    benchNav *= (1 + cleanBr);
                }
                const nB = cBenchRets.length;
                const meanP = cPortRets.reduce((a, b) => a + b, 0) / nB;
                const meanB = cBenchRets.reduce((a, b) => a + b, 0) / nB;
                let covPB = 0;
                let varB = 0;
                for (let i = 0; i < nB; i++) {
                    const dP = cPortRets[i] - meanP;
                    const dB = cBenchRets[i] - meanB;
                    covPB += dP * dB;
                    varB += dB * dB;
                }
                if (varB > 1e-12) {
                    beta = covPB / varB;
                    const cStartMs = new Date(`${dates[commonActiveIdx[0]]}T00:00:00Z`).getTime();
                    const cEndMs = new Date(`${dates[commonActiveIdx[commonActiveIdx.length - 1]]}T00:00:00Z`).getTime();
                    const cYears = Math.max(0.1, (cEndMs - cStartMs) / (365.25 * 86400000));
                    const benchAnn = (Math.pow(Math.max(1e-6, benchNav), 1 / cYears) - 1) * 100;
                    jensenAlpha = (cagr - 3.25) - beta * (benchAnn - 3.25);
                }
            }
        }

        // U-3: 월별 수익률 히트맵 매트릭스 (Year × 1~12월 + 연간 합계, TWR NAV 기반 100% 로컬 계산 + 부분월 메타)
        const monthEndNavMap = new Map();
        const monthMetaMap = new Map();
        const ymOrder = [];
        for (let i = 0; i < dates.length; i++) {
            const dtFull = String(dates[i] || '');
            const ym = dtFull.slice(0, 7);
            if (!/^\d{4}-\d{2}$/.test(ym)) continue;
            if (!monthEndNavMap.has(ym)) {
                ymOrder.push(ym);
                monthMetaMap.set(ym, { firstDate: dtFull, lastDate: dtFull, count: 1 });
            } else {
                const mm = monthMetaMap.get(ym);
                mm.lastDate = dtFull;
                mm.count += 1;
            }
            monthEndNavMap.set(ym, portNavSeries[i]);
        }
        const firstYm = ymOrder[0] || '';
        const lastYm = ymOrder[ymOrder.length - 1] || '';
        const monthlyByYear = {};
        let prevMonthEndNav = portNavSeries[0] || 1.0;
        ymOrder.forEach(ym => {
            const yr = ym.slice(0, 4);
            const mo = parseInt(ym.slice(5, 7), 10);
            const endNav = monthEndNavMap.get(ym);
            const mRetPct = (prevMonthEndNav > 0 && Number.isFinite(endNav))
                ? ((endNav / prevMonthEndNav) - 1) * 100
                : 0;
            prevMonthEndNav = endNav;
            if (!monthlyByYear[yr]) monthlyByYear[yr] = { year: yr, months: {}, meta: {}, compound: 1.0 };
            monthlyByYear[yr].months[mo] = mRetPct;
            const mm = monthMetaMap.get(ym);
            const startDay = mm ? parseInt(mm.firstDate.slice(8, 10), 10) : 1;
            const endDay = mm ? parseInt(mm.lastDate.slice(8, 10), 10) : 28;
            const isPartial = (ym === firstYm && startDay > 3) || (ym === lastYm && endDay < 25);
            monthlyByYear[yr].meta[mo] = {
                firstDate: mm ? mm.firstDate : '',
                lastDate: mm ? mm.lastDate : '',
                days: mm ? mm.count : 0,
                isPartial
            };
            monthlyByYear[yr].compound *= (1 + mRetPct / 100);
        });
        const monthlyReturns = Object.keys(monthlyByYear)
            .sort()
            .map(yr => ({
                year: yr,
                months: monthlyByYear[yr].months,
                meta: monthlyByYear[yr].meta,
                ytd: (monthlyByYear[yr].compound - 1) * 100
            }));

        let curUnderwater = 0;
        let maxUnderwaterDays = 0;
        for (let i = 0; i < ddSeries.length; i++) {
            if (ddSeries[i] < -1e-9) {
                curUnderwater += 1;
                if (curUnderwater > maxUnderwaterDays) maxUnderwaterDays = curUnderwater;
            } else {
                curUnderwater = 0;
            }
        }

        // 상관계수 매트릭스: 두 종목 모두 실제 거래된 공통 거래일만 사용하여 휴장일 보간 왜곡 제거 (공통 거래일 부족/무분산 시 null)
        const corrMatrix = [];
        const highPairs = [];
        let pairSum = 0, pairCnt = 0;
        const totalPairCount = (normH.length * (normH.length - 1)) / 2;
        const pairCommonDaysList = [];
        const allCommonDaysCount = dates.filter(dt => normH.every(h => realDatePriceByCode[h.code][dt] != null)).length;
        for (let i = 0; i < normH.length; i++) {
            const row = [];
            for (let j = 0; j < normH.length; j++) {
                let r = 1.0;
                let commonLen = dates.length;
                if (i !== j) {
                    const mA = realDatePriceByCode[normH[i].code];
                    const mB = realDatePriceByCode[normH[j].code];
                    const commonD = dates.filter(dt => mA[dt] != null && mB[dt] != null);
                    commonLen = commonD.length;
                    if (commonD.length >= 6) {
                        const rA = [], rB = [];
                        for (let k = 1; k < commonD.length; k++) {
                            rA.push((mA[commonD[k]] / mA[commonD[k - 1]]) - 1);
                            rB.push((mB[commonD[k]] / mB[commonD[k - 1]]) - 1);
                        }
                        r = calcPearson(rA, rB);
                    } else {
                        r = null;
                    }
                }
                row.push(r);
                if (j > i && r !== null && Number.isFinite(r)) {
                    pairSum += r;
                    pairCnt += 1;
                    pairCommonDaysList.push(commonLen);
                    if (r >= 0.72) highPairs.push({ a: normH[i].name, b: normH[j].name, r });
                }
            }
            corrMatrix.push(row);
        }
        const avgCorr = (normH.length >= 2 && pairCnt > 0) ? (pairSum / pairCnt) : null;
        const corrCommonDays = pairCommonDaysList.length > 0 ? Math.min(...pairCommonDaysList) : allCommonDaysCount;

        // 종목별 성과 요약 (각 종목 고유 실제 거래일만 사용해 공휴일 보간 0% 수익률에 의한 변동성 과소추정 제거)
        const assetStats = normH.map(h => {
            const px = pxByCode[h.code];
            const rawMap = realDatePriceByCode[h.code];
            const ownDates = dates.filter(dt => rawMap[dt] != null);
            const ownClose = ownDates.map(dt => rawMap[dt]);
            const totRet = ownClose.length >= 2
                ? ((ownClose[ownClose.length - 1] / ownClose[0]) - 1) * 100
                : ((px[px.length - 1] / px[0]) - 1) * 100;
            const mddSrc = ownClose.length >= 2 ? ownClose : px;
            let pk = mddSrc[0], mdd = 0;
            for (const p of mddSrc) {
                if (p > pk) pk = p;
                const d = ((p - pk) / pk) * 100;
                if (d < mdd) mdd = d;
            }
            let vol = 0;
            if (ownClose.length >= 3) {
                const ownRets = [];
                for (let i = 1; i < ownClose.length; i++) ownRets.push((ownClose[i] / ownClose[i - 1]) - 1);
                const ownStartMs = new Date(`${ownDates[0]}T00:00:00Z`).getTime();
                const ownEndMs = new Date(`${ownDates[ownDates.length - 1]}T00:00:00Z`).getTime();
                const ownCalYears = Math.max(0.1, (ownEndMs - ownStartMs) / (365.25 * 86400000));
                const ownEffPeriods = Math.max(50, ownRets.length / ownCalYears);
                const m = ownRets.reduce((a, b) => a + b, 0) / ownRets.length;
                const v = ownRets.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, ownRets.length - 1);
                vol = Math.sqrt(v) * Math.sqrt(ownEffPeriods) * 100;
            } else {
                const rets = retByCode[h.code];
                const m = rets.reduce((a, b) => a + b, 0) / Math.max(1, rets.length);
                const v = rets.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, rets.length - 1);
                vol = Math.sqrt(v) * Math.sqrt(effPeriodsPerYear) * 100;
            }
            const rawOrigArr = Array.isArray(seriesMap[h.code]) ? seriesMap[h.code] : [];
            const lastNativePx = rawOrigArr.length > 0 ? Number(rawOrigArr[rawOrigArr.length - 1].close) : NaN;
            const lastRawPx = ownClose.length > 0 ? ownClose[ownClose.length - 1] : px[px.length - 1];
            return {
                code: h.code,
                name: h.name,
                weightPct: h.w * 100,
                totRet,
                mdd,
                vol,
                contrib: h.w * totRet,
                lastPrice: Number.isFinite(lastRawPx) ? lastRawPx : 0,
                nativeLastPrice: Number.isFinite(lastNativePx) && lastNativePx > 0 ? lastNativePx : (Number.isFinite(lastRawPx) ? lastRawPx : 0),
                isUs: isUsStockSafe(h.code),
            };
        });

        // [v154 Track A] QuantStats-grade Institutional Tearsheet Metrics (100% causal from portDailyRets & ddSeries)
        const cumRetFinal = portRetPct[portRetPct.length - 1] || 0;
        const absMdd = Math.abs(maxDD);
        const calmar = absMdd > 0.01 ? (cagr / absMdd) : null;
        const recoveryFactor = absMdd > 0.01 ? (cumRetFinal / absMdd) : null;
        let omegaGain = 0, omegaLoss = 0, winDays = 0, winSum = 0, lossDays = 0, lossSum = 0;
        for (let i = 0; i < portDailyRets.length; i++) {
            const r = portDailyRets[i];
            const ex = r - rfDaily;
            if (ex > 0) omegaGain += ex;
            else omegaLoss += (-ex);
            if (r > 0) { winDays += 1; winSum += r; }
            else if (r < 0) { lossDays += 1; lossSum += (-r); }
        }
        const omegaRatio = omegaLoss > 1e-12 ? (omegaGain / omegaLoss) : (omegaGain > 0 ? 9.99 : null);
        const dailyWinRatePct = portDailyRets.length > 0 ? (winDays / portDailyRets.length) * 100 : null;
        let halfKellyPct = null;
        if (winDays >= 3 && lossDays >= 3 && portDailyRets.length >= 10) {
            const pWin = winDays / (winDays + lossDays);
            const avgW = winSum / winDays;
            const avgL = lossSum / lossDays;
            if (avgL > 1e-12) {
                const payoffB = avgW / avgL;
                const fullK = pWin - ((1 - pWin) / payoffB);
                halfKellyPct = Math.max(0, Math.min(100, fullK * 50));
            }
        }
        const sortedRets = portDailyRets.slice().sort((a, b) => a - b);
        let var95Pct = null, cvar95Pct = null, tailRatio = null;
        if (sortedRets.length >= 10) {
            const idx5 = Math.max(0, Math.floor(sortedRets.length * 0.05));
            const idx95 = Math.min(sortedRets.length - 1, Math.floor(sortedRets.length * 0.95));
            var95Pct = sortedRets[idx5] * 100;
            const tailSlice = sortedRets.slice(0, Math.max(1, idx5 + 1));
            cvar95Pct = (tailSlice.reduce((a, b) => a + b, 0) / tailSlice.length) * 100;
            const p95 = sortedRets[idx95];
            const p05 = Math.abs(sortedRets[idx5]);
            if (p05 > 1e-9 && p95 > 0) tailRatio = p95 / p05;
        }
        const ulcerIndex = ddSeries.length > 0
            ? Math.sqrt(ddSeries.reduce((acc, d) => acc + (d * d), 0) / ddSeries.length)
            : 0;

        // [v154 Track A] skfolio/PyPortfolioOpt-grade Non-Destructive Weight Optimizers (Risk Parity / Min-Vol / HRP)
        const optWeights = computePortfolioOptimizers(normH, assetStats, corrMatrix);

        return {
            dates,
            normH,
            failedHoldings,
            fxAppliedMode,
            hasUsHoldings,
            totalInvested,
            finalValue: portEq[portEq.length - 1],
            cumRetPct: portRetPct[portRetPct.length - 1],
            benchCumRetPct: benchRetPct.length ? benchRetPct[benchRetPct.length - 1] : null,
            portRetPct,
            benchRetPct,
            ddSeries,
            cagr,
            xirrPct,
            maxDD,
            annVol,
            sharpe,
            arithSharpe,
            sortino,
            downDevAnn,
            beta,
            betaCommonDays,
            jensenAlpha,
            maxUnderwaterDays,
            calmar,
            recoveryFactor,
            omegaRatio,
            dailyWinRatePct,
            halfKellyPct,
            var95Pct,
            cvar95Pct,
            tailRatio,
            ulcerIndex,
            optWeights,
            monthlyReturns,
            corrMatrix,
            avgCorr,
            validPairCount: pairCnt,
            totalPairCount,
            corrCommonDays,
            allCommonDaysCount,
            highPairs: highPairs.sort((a, b) => b.r - a.r),
            assetStats,
        };
    }

    function normalizeIntWeights100(rawArr) {
        const n = rawArr.length;
        if (!n) return [];
        const sum = rawArr.reduce((a, b) => a + Math.max(0, Number(b) || 0), 0);
        if (!(sum > 0)) {
            const eq = Math.floor(100 / n);
            return rawArr.map((_, i) => i === 0 ? (100 - eq * (n - 1)) : eq);
        }
        const exact = rawArr.map(v => (Math.max(0, Number(v) || 0) / sum) * 100);
        const floors = exact.map(v => Math.max(1, Math.floor(v)));
        let rem = 100 - floors.reduce((a, b) => a + b, 0);
        if (rem > 0) {
            const order = exact.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
            for (let k = 0; k < rem; k++) floors[order[k % n].i] += 1;
        } else if (rem < 0) {
            // [v160 P1-19] Always decrement the current largest weight > 1 so integer weights strictly sum to 100%
            let guard = 0;
            while (rem < 0 && guard < 200) {
                guard++;
                let maxIdx = -1;
                let maxVal = 1;
                for (let i = 0; i < n; i++) {
                    if (floors[i] > maxVal) {
                        maxVal = floors[i];
                        maxIdx = i;
                    }
                }
                if (maxIdx < 0) break;
                floors[maxIdx] -= 1;
                rem += 1;
            }
        }
        return floors;
    }

    function computePortfolioOptimizers(normH, assetStats, corrMatrix) {
        const n = Array.isArray(normH) ? normH.length : 0;
        if (n < 2 || !Array.isArray(assetStats) || assetStats.length !== n) return null;
        const vols = assetStats.map(a => Math.max(5, Number(a.vol) || 20) / 100);
        // Ledoit-Wolf shrinkage covariance (15% diagonal shrinkage for numerical stability)
        const cov = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++) {
                const rawR = (corrMatrix && corrMatrix[i] && corrMatrix[i][j] != null && Number.isFinite(corrMatrix[i][j]))
                    ? corrMatrix[i][j]
                    : (i === j ? 1.0 : 0.25);
                const rClamped = Math.max(-0.98, Math.min(0.98, rawR));
                const cVal = (i === j) ? (vols[i] * vols[i]) : (0.85 * rClamped * vols[i] * vols[j]);
                row.push(cVal);
            }
            cov.push(row);
        }
        const portAnnVol = (wArr) => {
            let v = 0;
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) v += wArr[i] * wArr[j] * cov[i][j];
            }
            return Math.sqrt(Math.max(0, v)) * 100;
        };

        // 1. Inverse-Volatility Risk Parity
        const invVols = vols.map(v => 1 / Math.max(0.05, v));
        const rpInts = normalizeIntWeights100(invVols);
        const rpFrac = rpInts.map(w => w / 100);

        // 2. Minimum Volatility (Projected Gradient Descent on w^T Cov w, w_i >= 0.05)
        let wMv = new Array(n).fill(1 / n);
        const minBox = Math.min(0.05, 0.8 / n);
        const projectSimplex = (vec) => {
            const clipped = vec.map(v => Math.max(minBox, v));
            const s = clipped.reduce((a, b) => a + b, 0);
            return clipped.map(v => v / (s || 1));
        };
        for (let iter = 0; iter < 160; iter++) {
            const grad = new Array(n).fill(0);
            for (let i = 0; i < n; i++) {
                let g = 0;
                for (let j = 0; j < n; j++) g += 2 * cov[i][j] * wMv[j];
                grad[i] = g;
            }
            const lr = 0.35 / (1 + iter * 0.03);
            const nextW = wMv.map((v, i) => v - lr * grad[i]);
            wMv = projectSimplex(nextW);
        }
        const mvInts = normalizeIntWeights100(wMv);
        const mvFrac = mvInts.map(w => w / 100);

        // 3. Hierarchical Risk Parity (HRP — single-linkage correlation distance seriation + recursive bisection)
        const dist = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++) {
                const r = (corrMatrix && corrMatrix[i] && corrMatrix[i][j] != null && Number.isFinite(corrMatrix[i][j]))
                    ? Math.max(-1, Math.min(1, corrMatrix[i][j]))
                    : (i === j ? 1 : 0.25);
                row.push(i === j ? 0 : Math.sqrt(Math.max(0, 0.5 * (1 - r))));
            }
            dist.push(row);
        }
        // Greedy nearest-neighbor seriation starting from lowest-vol asset (deterministic)
        let startIdx = 0;
        for (let i = 1; i < n; i++) if (vols[i] < vols[startIdx]) startIdx = i;
        const order = [startIdx];
        const used = new Set([startIdx]);
        while (order.length < n) {
            const last = order[order.length - 1];
            let best = -1, bestD = Infinity;
            for (let j = 0; j < n; j++) {
                if (used.has(j)) continue;
                if (dist[last][j] < bestD) { bestD = dist[last][j]; best = j; }
            }
            if (best < 0) break;
            order.push(best);
            used.add(best);
        }
        const clusterVar = (idxs) => {
            const iv = idxs.map(i => 1 / Math.max(1e-6, cov[i][i]));
            const s = iv.reduce((a, b) => a + b, 0) || 1;
            const wSub = iv.map(x => x / s);
            let v = 0;
            for (let a = 0; a < idxs.length; a++) {
                for (let b = 0; b < idxs.length; b++) v += wSub[a] * wSub[b] * cov[idxs[a]][idxs[b]];
            }
            return Math.max(1e-8, v);
        };
        const hrpW = new Array(n).fill(1.0);
        const bisect = (idxs) => {
            if (idxs.length <= 1) return;
            const mid = Math.floor(idxs.length / 2);
            const left = idxs.slice(0, mid);
            const right = idxs.slice(mid);
            const vL = clusterVar(left);
            const vR = clusterVar(right);
            const alpha = 1 - (vL / (vL + vR));
            left.forEach(i => { hrpW[i] *= alpha; });
            right.forEach(i => { hrpW[i] *= (1 - alpha); });
            bisect(left);
            bisect(right);
        };
        bisect(order);
        const hrpInts = normalizeIntWeights100(hrpW);
        const hrpFrac = hrpInts.map(w => w / 100);

        const curFrac = normH.map(h => h.w);
        return {
            currentEstVol: portAnnVol(curFrac),
            cov,
            methods: [
                { id: 'hrp', label: 'HRP 계층 리스크 패리티', badge: '기관 표준', desc: '상관 클러스터별 재귀 이분할로 집중 위험 최소화', weights: hrpInts, estVol: portAnnVol(hrpFrac) },
                { id: 'minvol', label: '최소 변동성 (Min-Vol)', badge: '방어 최적', desc: 'Ledoit-Wolf 공분산 축소 기반 포트폴리오 분산 최소화', weights: mvInts, estVol: portAnnVol(mvFrac) },
                { id: 'rp', label: '역변동성 리스크 패리티', badge: '균형 배분', desc: '개별 변동성 역수 비례 배분으로 위험 기여 균등화', weights: rpInts, estVol: portAnnVol(rpFrac) }
            ]
        };
    }

    // [v158 A-03 / v160 P0-01] DiscreteAllocation (uses nativeLastPrice so US stocks are never double-FX converted)
    function computeDiscreteAllocation(assetStats, weightsPct, budgetKrw, fxRate) {
        const budget = Math.max(0, Number(budgetKrw) || 0);
        const fx = (Number(fxRate) > 500 && Number(fxRate) < 3000) ? Number(fxRate) : 1380;
        const rows = (assetStats || []).map((a, i) => {
            const wPct = Math.max(0, Number(weightsPct[i]) || 0);
            const rawPx = Number(a.nativeLastPrice != null ? a.nativeLastPrice : a.lastPrice) || 0;
            const unitKrw = a.isUs ? rawPx * fx : rawPx;
            const targetKrw = budget * (wPct / 100);
            const isCryptoKrw = String(a.code || '').toUpperCase().startsWith('KRW-');
            const shares = unitKrw > 0
                ? (isCryptoKrw ? Number((Math.floor((targetKrw / unitKrw) * 10000) / 10000).toFixed(4)) : Math.floor(targetKrw / unitKrw))
                : 0;
            return {
                code: a.code,
                name: a.name,
                isUs: !!a.isUs,
                nativePx: rawPx,
                unitKrw,
                targetPct: wPct,
                shares,
                spentKrw: shares * unitKrw
            };
        });
        let leftover = budget - rows.reduce((s, r) => s + r.spentKrw, 0);
        // Greedy fill remaining cash toward largest weight deficit
        for (let step = 0; step < 30; step++) {
            let bestIdx = -1, bestDeficit = 0;
            for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                if (!(r.unitKrw > 0) || r.unitKrw > leftover) continue;
                const curPct = budget > 0 ? (r.spentKrw / budget) * 100 : 0;
                const def = r.targetPct - curPct;
                if (def > bestDeficit) { bestDeficit = def; bestIdx = i; }
            }
            if (bestIdx < 0) break;
            rows[bestIdx].shares += 1;
            rows[bestIdx].spentKrw += rows[bestIdx].unitKrw;
            leftover -= rows[bestIdx].unitKrw;
        }
        const totalSpent = rows.reduce((s, r) => s + r.spentKrw, 0);
        rows.forEach(r => { r.actualPct = budget > 0 ? (r.spentKrw / budget) * 100 : 0; });
        return { rows, budgetKrw: budget, totalSpentKrw: totalSpent, leftoverKrw: Math.max(0, leftover), fx };
    }

    // [v158 A-03] Black-Litterman Posterior Optimizer (User Bull/Neutral/Bear Views, n <= 8)
    function invertSmallMatrix(mat) {
        const n = mat.length;
        const a = mat.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
        for (let i = 0; i < n; i++) {
            let piv = i;
            for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[piv][i])) piv = r;
            if (Math.abs(a[piv][i]) < 1e-12) return null;
            if (piv !== i) { const tmp = a[i]; a[i] = a[piv]; a[piv] = tmp; }
            const d = a[i][i];
            for (let c = 0; c < 2 * n; c++) a[i][c] /= d;
            for (let r = 0; r < n; r++) {
                if (r === i) continue;
                const f = a[r][i];
                for (let c = 0; c < 2 * n; c++) a[r][c] -= f * a[i][c];
            }
        }
        return a.map(row => row.slice(n));
    }

    function computeBlackLittermanWeights(normH, cov, viewsMap) {
        const n = Array.isArray(normH) ? normH.length : 0;
        if (n < 2 || !Array.isArray(cov) || cov.length !== n) return null;
        const delta = 2.5;
        const tau = 0.05;
        const wEq = normH.map(h => h.w);
        // Equilibrium excess return Pi = delta * Cov * wEq
        const pi = new Array(n).fill(0);
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) pi[i] += delta * cov[i][j] * wEq[j];
        }
        const activeIdxs = [];
        const qShift = [];
        for (let i = 0; i < n; i++) {
            const v = Number((viewsMap && viewsMap[normH[i].code]) || 0);
            if (v !== 0) {
                activeIdxs.push(i);
                qShift.push(v * 0.10); // +10% bull view or -10% bear view
            }
        }
        const muBL = pi.slice();
        const k = activeIdxs.length;
        if (k > 0) {
            // M = P (tau*Cov) P^T + Omega (k x k)
            const M = Array.from({ length: k }, (_, a) =>
                Array.from({ length: k }, (_, b) => {
                    const ia = activeIdxs[a], ib = activeIdxs[b];
                    return tau * cov[ia][ib] + (a === b ? Math.max(1e-5, tau * cov[ia][ia]) : 0);
                })
            );
            const invM = invertSmallMatrix(M);
            if (invM) {
                const z = new Array(k).fill(0);
                for (let a = 0; a < k; a++) {
                    for (let b = 0; b < k; b++) z[a] += invM[a][b] * qShift[b];
                }
                for (let i = 0; i < n; i++) {
                    let adj = 0;
                    for (let a = 0; a < k; a++) adj += tau * cov[i][activeIdxs[a]] * z[a];
                    muBL[i] = pi[i] + adj;
                }
            }
        }
        // Projected gradient ascent on muBL^T w - (delta/2) w^T Cov w, w_i >= minBox
        let w = wEq.slice();
        const minBox = Math.min(0.05, 0.8 / n);
        for (let iter = 0; iter < 180; iter++) {
            const grad = new Array(n).fill(0);
            for (let i = 0; i < n; i++) {
                let cv = 0;
                for (let j = 0; j < n; j++) cv += cov[i][j] * w[j];
                grad[i] = muBL[i] - delta * cv;
            }
            const lr = 0.28 / (1 + iter * 0.025);
            const nextW = w.map((v, i) => Math.max(minBox, v + lr * grad[i]));
            const s = nextW.reduce((a, b) => a + b, 0) || 1;
            w = nextW.map(v => v / s);
        }
        const weights = normalizeIntWeights100(w);
        let vPort = 0;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) vPort += (weights[i] / 100) * (weights[j] / 100) * cov[i][j];
        return { weights, muBL: muBL.map(x => x * 100), estVol: Math.sqrt(Math.max(0, vPort)) * 100, viewCount: k };
    }

    function buildXRayEquitySvg(res, benchLabel) {
        const isLight = document.body && document.body.classList.contains('light-theme');
        const axisClr = isLight ? '#475569' : '#94a3b8';
        const portClr = isLight ? '#047857' : '#34d399';
        const W = 780, H = 220, padL = 54, padR = 18, padT = 18, padB = 26;
        const pArr = res.portRetPct;
        const bArr = res.benchRetPct;
        const all = bArr.length ? [...pArr, ...bArr, 0] : [...pArr, 0];
        const minV = Math.min(...all) - 2;
        const maxV = Math.max(...all) + 2;
        const xOf = (i) => padL + (i / Math.max(1, pArr.length - 1)) * (W - padL - padR);
        const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV || 1)) * (H - padT - padB);

        const pPts = pArr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
        const bPts = bArr.length ? bArr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ') : '';
        const y0 = yOf(0);
        const area = `${padL},${y0.toFixed(1)} ${pPts} ${W - padR},${y0.toFixed(1)}`;

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:230px; display:block;" aria-label="포트폴리오 누적 수익률 곡선">
                <defs>
                    <linearGradient id="dj-xray-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#10b981" stop-opacity="0.28"/>
                        <stop offset="100%" stop-color="#10b981" stop-opacity="0.02"/>
                    </linearGradient>
                </defs>
                <line x1="${padL}" y1="${y0.toFixed(1)}" x2="${W - padR}" y2="${y0.toFixed(1)}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="4 3"/>
                <polygon points="${area}" fill="url(#dj-xray-grad)"/>
                ${bPts ? `<polyline points="${bPts}" fill="none" stroke="${axisClr}" stroke-width="1.8" stroke-dasharray="5 3"/>` : ''}
                <polyline points="${pPts}" fill="none" stroke="${portClr}" stroke-width="2.6" stroke-linejoin="round"/>
                <text x="${padL - 6}" y="${padT + 6}" text-anchor="end" font-size="10" fill="${axisClr}">${fmtPct(maxV - 2, 0)}</text>
                <text x="${padL - 6}" y="${y0 + 3}" text-anchor="end" font-size="10" fill="${axisClr}">0%</text>
                <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="${axisClr}">${fmtPct(minV + 2, 0)}</text>
                <text x="${padL}" y="${H - 6}" font-size="10" fill="${axisClr}">${esc(res.dates[0])}</text>
                <text x="${(W / 2).toFixed(0)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="${axisClr}">${esc(res.dates[Math.floor(res.dates.length / 2)])}</text>
                <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="${axisClr}">${esc(res.dates[res.dates.length - 1])}</text>
                <text x="${padL + 8}" y="${padT + 10}" font-size="11" font-weight="700" fill="${portClr}">● 내 포트폴리오 (${fmtPct(res.cumRetPct)})</text>
                ${bPts ? `<text x="${padL + 205}" y="${padT + 10}" font-size="11" font-weight="700" fill="${axisClr}">--- ${esc(benchLabel)} (${fmtPct(res.benchCumRetPct)})</text>` : ''}
            </svg>
        `;
    }

    function buildXRayDrawdownSvg(res) {
        const isLight = document.body && document.body.classList.contains('light-theme');
        const axisClr = isLight ? '#475569' : '#94a3b8';
        const ddClr = isLight ? '#dc2626' : '#f87171';
        const W = 780, H = 110, padL = 54, padR = 18, padT = 12, padB = 22;
        const dd = res.ddSeries;
        const minD = Math.min(-5, ...dd);
        const xOf = (i) => padL + (i / Math.max(1, dd.length - 1)) * (W - padL - padR);
        const yOf = (v) => padT + (v / (minD || -1)) * (H - padT - padB);
        const pts = dd.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
        const area = `${padL},${padT} ${pts} ${W - padR},${padT}`;
        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:115px; display:block;" aria-label="최대낙폭 언더워터 차트">
                <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="rgba(148,163,184,0.3)"/>
                <polygon points="${area}" fill="rgba(248,113,113,0.22)"/>
                <polyline points="${pts}" fill="none" stroke="${ddClr}" stroke-width="1.8"/>
                <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="10" fill="${axisClr}">0%</text>
                <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="${ddClr}">${minD.toFixed(1)}%</text>
                <text x="${padL + 8}" y="${H - 6}" font-size="10" fill="${ddClr}">최대낙폭 (MDD): ${res.maxDD.toFixed(2)}%</text>
            </svg>
        `;
    }

    function renderPortfolioXRay(targetEl) {
        if (!xrayState.compareSession) {
            syncXRayFromStorage(false);
        }
        const totalWeight = xrayState.holdings.reduce((s, h) => s + (Number(h.weight) || 0), 0);
        const benchNames = { SPY: 'S&P 500 (SPY)', QQQ: 'NASDAQ 100 (QQQ)', '069500': 'KOSPI 200 (KODEX)' };

        const isLightMode = document.body && document.body.classList.contains('light-theme');
        const corrBg = (r, isDiag) => {
            if (isLightMode) {
                if (isDiag) return 'background:#e2e8f0; color:#334155;';
                if (r === null || !Number.isFinite(r)) return 'background:#f1f5f9; color:#64748b;';
                if (r >= 0.72) return 'background:#fee2e2; color:#991b1b;';
                if (r >= 0.45) return 'background:#fef3c7; color:#92400e;';
                if (r >= 0.15) return 'background:#d1fae5; color:#065f46;';
                return 'background:#e0f2fe; color:#075985;';
            }
            if (isDiag) return 'background:rgba(148,163,184,0.16); color:#94a3b8;';
            if (r === null || !Number.isFinite(r)) return 'background:rgba(148,163,184,0.10); color:#64748b;';
            if (r >= 0.72) return 'background:rgba(239,68,68,0.24); color:#fca5a5;';
            if (r >= 0.45) return 'background:rgba(245,158,11,0.18); color:#fcd34d;';
            if (r >= 0.15) return 'background:rgba(16,185,129,0.18); color:#6ee7b7;';
            return 'background:rgba(56,189,248,0.20); color:#7dd3fc;';
        };

        const res = xrayState.result;
        const xrFxMode = xrayState.fxMode === 'hedged' ? 'hedged' : 'exposed';
        const xrFxAppliedText = !res
            ? ''
            : (res.fxAppliedMode === 'exposed'
                ? '환노출 KRW (KRW=X 일봉 반영)'
                : (res.fxAppliedMode === 'hedged_fallback'
                    ? '환헤지 로컬 (KRW=X 일봉 조회 실패 → 원화 환율 변동 제외)'
                    : (res.fxAppliedMode === 'hedged'
                        ? '환헤지 로컬 (원화 환율 변동 제외)'
                        : '국내 KRW 단독 (환율 변환 불필요)')));
        const hasValidCorr = !!(res && res.avgCorr !== null && Number.isFinite(res.avgCorr));
        const validPairsCnt = res ? (res.validPairCount || 0) : 0;
        const corrCommonCnt = res ? (res.corrCommonDays != null ? res.corrCommonDays : res.dates.length) : 0;
        const arithSharpeVal = res && Number.isFinite(res.arithSharpe) ? res.arithSharpe : 0;
        const failedNoticeHtml = (res && Array.isArray(res.failedHoldings) && res.failedHoldings.length > 0)
            ? `<div style="margin:0 0 12px; padding:9px 12px; border-radius:8px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.38); color:${isLightMode ? '#92400e' : '#fcd34d'}; font-size:12px; font-weight:700;">⚠️ 시세 데이터 조회 실패로 제외된 종목: ${res.failedHoldings.map(f => esc(f.name || f.code)).join(', ')} (나머지 ${res.normH.length}종목 비중 100% 정규화 계산)</div>`
            : '';

        const compareBannerHtml = xrayState.compareSession ? (() => {
            const cs = xrayState.compareSession;
            const origList = Array.isArray(cs.savedBackup && cs.savedBackup.holdings) ? cs.savedBackup.holdings : [];
            const origCodes = new Set(origList.map(h => String(h.code || '').toUpperCase()));
            const overlap = xrayState.holdings.filter(h => origCodes.has(String(h.code || '').toUpperCase())).map(h => h.name || h.code);
            // [v150 P1-20] Use isUsStockSafe instead of !/^\d{6}$/ so alphanumeric KRX codes aren't misclassified as US
            const origUsW = origList.filter(h => isUsStockSafe(h.code)).reduce((a, b) => a + (Number(b.weight) || 0), 0);
            const curUsW = xrayState.holdings.filter(h => isUsStockSafe(h.code)).reduce((a, b) => a + (Number(b.weight) || 0), 0);
            // [v150 U-06] What-If A/B Performance Delta pills against cached baseline KPIs
            const bk = xrayState.baselineKpis;
            let deltaHtml = '';
            if (bk && res && Number.isFinite(res.cagr) && Number.isFinite(res.maxDD)) {
                const dCagr = res.cagr - bk.cagr;
                const dMdd = res.maxDD - bk.maxDD; // less negative = improvement
                const dSharpe = (res.arithSharpe || 0) - (bk.sharpe || 0);
                const pill = (lbl, val, suffix, good) => `<span style="padding:1px 7px; border-radius:999px; font-size:11px; font-weight:800; background:${good ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.16)'}; color:${good ? (isLightMode ? '#047857' : '#34d399') : (isLightMode ? '#b91c1c' : '#f87171')};">${lbl} ${val >= 0 ? '+' : ''}${val.toFixed(2)}${suffix}</span>`;
                deltaHtml = `<div id="dj-xr-ab-delta" style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
                    ${pill('CAGR', dCagr, '%p', dCagr >= 0)}
                    ${pill('MDD', dMdd, '%p', dMdd >= 0)}
                    ${pill('Sharpe', dSharpe, '', dSharpe >= 0)}
                </div>`;
            }
            return `
                <div id="dj-xr-compare-banner" style="margin:0 0 12px; padding:10px 14px; border-radius:10px; border:1px solid rgba(56,189,248,0.45); background:${isLightMode ? '#eff6ff' : 'rgba(14,165,233,0.12)'}; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">
                    <div style="font-size:12px; color:${isLightMode ? '#0f172a' : '#e0f2fe'}; line-height:1.5;">
                        <strong>🧪 임시 비교 세션:</strong> <b>${esc(cs.label || '퀀트 허브 비교')}</b> (원본 보유 포트폴리오는 안전하게 보존 중)
                        ${origList.length ? `<div style="font-size:11px; color:${isLightMode ? '#475569' : '#94a3b8'}; margin-top:2px;">기존 보유 대비 중복 ${overlap.length}종목${overlap.length ? `(${esc(overlap.slice(0, 3).join(', '))})` : ''} · 미국 비중 ${Math.round(origUsW)}% → ${Math.round(curUsW)}%</div>` : ''}
                        ${deltaHtml}
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="dj-btn-primary" id="dj-xr-compare-commit" style="padding:5px 11px; font-size:11.5px;">💾 내 포트폴리오로 저장 적용</button>
                        <button type="button" class="dj-btn-secondary" id="dj-xr-compare-revert" style="padding:5px 11px; font-size:11.5px;">↩️ 내 원래 포트폴리오로 복귀</button>
                    </div>
                </div>
            `;
        })() : '';

        targetEl.innerHTML = `
            <div class="dj-panel">
                ${compareBannerHtml}
                ${failedNoticeHtml}
                <div class="dj-panel-title">
                    <span>🧬 포트폴리오 X-Ray (한·미 혼합 백테스트 & 상관계수 매트릭스)</span>
                    <span class="dj-suite-badge">최대 8종목 · 실시간 일봉 기반</span>
                </div>
                <div class="dj-preset-bar">
                    <button type="button" class="dj-preset-btn" data-xray-preset="barbell">🌐 한·미 바벨 4종</button>
                    <button type="button" class="dj-preset-btn" data-xray-preset="kr_core">🇰🇷 국장 대표 4종</button>
                    <button type="button" class="dj-preset-btn" data-xray-preset="us_tech">🇺🇸 미 빅테크 4종</button>
                    <button type="button" class="dj-preset-btn" data-xray-preset="watchlist">⭐ 내 워치리스트 (균등)</button>
                    <button type="button" class="dj-preset-btn" data-xray-preset="watchlist_val">💰 실보유 평가비중 불러오기</button>
                </div>

                <div class="dj-xray-rows" id="dj-xray-rows">
                    ${xrayState.holdings.map((h, idx) => `
                        <div class="dj-xray-row">
                            <input type="text" class="dj-input" data-xr-field="code" data-xr-idx="${idx}" value="${esc(h.code)}" placeholder="종목명 또는 티커 (예: 삼성전자, NVDA)">
                            <input type="text" class="dj-input" data-xr-field="name" data-xr-idx="${idx}" value="${esc(h.name)}" placeholder="종목명 표시">
                            <input type="number" class="dj-input" data-xr-field="weight" data-xr-idx="${idx}" value="${esc(h.weight)}" min="1" max="100" step="1" placeholder="비중(%)">
                            <button type="button" class="dj-btn-danger-icon" data-xr-del="${idx}" title="삭제">✕</button>
                        </div>
                    `).join('')}
                </div>

                <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:14px;">
                    ${xrayState.holdings.length < 8 ? `<button type="button" class="dj-btn-secondary" id="dj-xr-add">+ 종목 추가 (${xrayState.holdings.length}/8)</button>` : ''}
                    <button type="button" class="dj-btn-secondary" id="dj-xr-norm">⚖️ 비중 100% 자동 균등화</button>
                    <span id="dj-xr-weight-sum" class="${Math.abs(totalWeight - 100) < 0.1 ? 'dj-xray-weight-ok' : 'dj-xray-weight-warn'}" style="font-size:12px; font-weight:800;">현재 비중 합계: ${totalWeight.toFixed(0)}%</span>
                </div>

                <div class="dj-controls-grid">
                    <div>
                        <label class="dj-field-lbl">백테스트 기간</label>
                        <select class="dj-select" id="dj-xr-days">
                            <option value="126" ${xrayState.days === 126 ? 'selected' : ''}>최근 6개월</option>
                            <option value="252" ${xrayState.days === 252 ? 'selected' : ''}>최근 1년</option>
                            <option value="504" ${xrayState.days === 504 ? 'selected' : ''}>최근 2년</option>
                            <option value="756" ${xrayState.days === 756 ? 'selected' : ''}>최근 3년</option>
                            <option value="1260" ${xrayState.days === 1260 ? 'selected' : ''}>최근 5년</option>
                        </select>
                    </div>
                    <div>
                        <label class="dj-field-lbl">초기 투자금 (만 원)</label>
                        <input type="number" class="dj-input" id="dj-xr-init" value="${xrayState.initialMan}" min="10" step="100">
                    </div>
                    <div>
                        <label class="dj-field-lbl">월 적립금 DCA (만 원)</label>
                        <input type="number" class="dj-input" id="dj-xr-dca" value="${xrayState.monthlyMan}" min="0" step="50">
                    </div>
                    <div>
                        <label class="dj-field-lbl">리밸런싱 주기</label>
                        <select class="dj-select" id="dj-xr-rebal">
                            <option value="none" ${xrayState.rebalance === 'none' ? 'selected' : ''}>안 함 (Buy &amp; Hold)</option>
                            <option value="quarterly" ${xrayState.rebalance === 'quarterly' ? 'selected' : ''}>분기별 리밸런싱</option>
                            <option value="semiannual" ${xrayState.rebalance === 'semiannual' ? 'selected' : ''}>반기별 리밸런싱</option>
                        </select>
                    </div>
                    <div>
                        <label class="dj-field-lbl">비교 벤치마크</label>
                        <select class="dj-select" id="dj-xr-bench">
                            <option value="SPY" ${xrayState.benchmark === 'SPY' ? 'selected' : ''}>🇺🇸 S&amp;P 500 (SPY)</option>
                            <option value="QQQ" ${xrayState.benchmark === 'QQQ' ? 'selected' : ''}>🇺🇸 NASDAQ 100 (QQQ)</option>
                            <option value="069500" ${xrayState.benchmark === '069500' ? 'selected' : ''}>🇰🇷 KOSPI 200 (069500)</option>
                        </select>
                    </div>
                </div>

                <div style="display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center; margin:10px 0 12px; padding:8px 12px; border-radius:8px; background:${isLightMode ? '#f8fafc' : 'rgba(15,23,42,0.52)'}; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.22)'};">
                    <span style="font-size:12px; font-weight:800; color:${isLightMode ? '#334155' : '#cbd5e1'};">💱 환율 반영 모드:</span>
                    <div style="display:inline-flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="${xrFxMode === 'exposed' ? 'dj-btn-primary' : 'dj-btn-secondary'}" data-xr-fxmode="exposed" style="padding:5px 11px; font-size:11.5px;">환노출 KRW (KRW=X 일봉)</button>
                        <button type="button" class="${xrFxMode === 'hedged' ? 'dj-btn-primary' : 'dj-btn-secondary'}" data-xr-fxmode="hedged" style="padding:5px 11px; font-size:11.5px;">환헤지 로컬 (환율 제외)</button>
                    </div>
                    <span style="font-size:11px; color:${isLightMode ? '#64748b' : '#94a3b8'};">${xrFxMode === 'exposed' ? '미국 종목에 역사적 원/달러 일봉 환율을 실제 반영' : '원화 환율 변동을 배제한 현지 통화 수익률 기준'}</span>
                    <label style="margin-left:auto; display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:700; cursor:pointer; color:${isLightMode ? '#334155' : '#cbd5e1'};" title="리밸런싱 매매 회전금액에 매매 수수료·제세금(국내 0.25% · 미국/코인 0.10% 추정, 미국 양도세 별도 안내)을 반영합니다">
                        <input type="checkbox" id="dj-xray-fee-toggle"${xrayState.includeFees ? ' checked' : ''}>
                        <span>💸 리밸런싱 거래비용 반영</span>
                    </label>
                </div>

                <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center;">
                    <button type="button" class="dj-btn-primary" id="dj-xr-run" ${xrayState.loading ? 'disabled' : ''}>
                        ${xrayState.loading ? '⏳ 실제 일봉 수집 및 상관계수 연산 중...' : '🚀 포트폴리오 X-Ray 분석 실행'}
                    </button>
                    ${res ? `<button type="button" class="dj-snap-trigger-btn" id="dj-xr-snapshot" style="padding:8px 13px; font-size:12.5px;">📸 X-Ray 결과 카드 저장</button>` : ''}
                </div>
                ${xrayState.error ? `<div class="dj-warn-banner">${esc(xrayState.error)}</div>` : ''}
            </div>

            ${res ? `
                <div class="dj-trust-strip" style="display:flex; flex-wrap:wrap; gap:8px 14px; align-items:center; justify-content:space-between; margin:0 0 12px; padding:8px 12px; border-radius:8px; font-size:11.5px; background:${isLightMode ? '#f8fafc' : 'rgba(15,23,42,0.55)'}; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.2)'}; color:${isLightMode ? '#475569' : '#94a3b8'};">
                    <span>🛡️ <strong>산출 기준:</strong> 공통 거래일 기준 (${esc(res.dates[0])} ~ ${esc(res.dates[res.dates.length - 1])} · 분석 ${res.dates.length}거래일 / 유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일)</span>
                    <span>📊 <strong>데이터 출처:</strong> 수정종가(일봉 API) · <strong>${esc(xrFxAppliedText)}</strong></span>
                </div>
                <div class="dj-kpi-grid">
                    <div class="dj-kpi-card" title="투자원금 대비 손익률 = (최종 평가금 / 누적 투입원금 - 1) × 100. 월 적립식(DCA) 현금흐름이 반영된 실제 계좌 손익률입니다.">
                        <span class="k-lbl">누적 수익률 (${res.dates.length}거래일) ⓘ</span>
                        <span class="k-val ${res.cumRetPct >= 0 ? 'dj-pos' : 'dj-neg'}">${fmtPct(res.cumRetPct)}</span>
                        <span class="k-sub">투자원금 대비 손익률 · 최종 ${fmtNum(Math.round(res.finalValue / 10000))}만 (투입 ${fmtNum(Math.round(res.totalInvested / 10000))}만)</span>
                    </div>
                    <div class="dj-kpi-card" title="현금흐름 제외 시간가중 수익률(TWR) 연환산(CAGR)과 초기 거치+월 적립(DCA) 시점을 반영한 개인 실제 내부수익률(금액가중 XIRR)을 함께 표시합니다.">
                        <span class="k-lbl">연환산 CAGR · 금액가중 XIRR ⓘ</span>
                        <span class="k-val ${res.cagr >= 0 ? 'dj-pos' : 'dj-neg'}">${fmtPct(res.cagr)}${res.xirrPct != null && Number.isFinite(res.xirrPct) ? ` <span id="dj-xr-xirr-val" style="font-size:13px;font-weight:700;opacity:0.88;">(XIRR ${fmtPct(res.xirrPct)})</span>` : ''}</span>
                        <span class="k-sub">TWR CAGR${res.xirrPct != null && Number.isFinite(res.xirrPct) ? ` · 현금흐름 반영 XIRR ${fmtPct(res.xirrPct)}` : ''}${res.benchCumRetPct != null ? ` · 벤치 대비 ${fmtPct(res.cumRetPct - res.benchCumRetPct)}` : ''}</span>
                    </div>
                    <div class="dj-kpi-card">
                        <span class="k-lbl">최대낙폭 (MDD)</span>
                        <span class="k-val dj-neg">${res.maxDD.toFixed(2)}%</span>
                        <span class="k-sub">연율화 변동성 ${res.annVol.toFixed(1)}%</span>
                    </div>
                    <div class="dj-kpi-card" title="기하 초과수익률 (CAGR - 무위험 3.25%) / 연환산 변동성 = ${res.sharpe.toFixed(2)} | 표준 일간 산술 초과샤프 ((일간평균 - 무위험일간) / 일간표준편차 × √연환산거래일) = ${arithSharpeVal.toFixed(2)}">
                        <span class="k-lbl">샤프 비율 (무위험 3.25%) ⓘ</span>
                        <span class="k-val ${res.sharpe >= 1 ? 'dj-em' : 'dj-amb'}">${res.sharpe.toFixed(2)}</span>
                        <span class="k-sub">(CAGR-3.25%)/변동성 · 일간 산술샤프 ${arithSharpeVal.toFixed(2)} · ${res.sharpe >= 1.2 ? '우수' : (res.sharpe >= 0.6 ? '보통' : '보완 필요')}</span>
                    </div>
                    <div class="dj-kpi-card" title="두 종목이 모두 실제 거래된 공통 거래일(최소 6거래일 이상, 무분산 제외)만 사용하여 피어슨 상관계수를 산출합니다.">
                        <span class="k-lbl">종목 간 평균 상관계수</span>
                        <span class="k-val ${!hasValidCorr ? 'dj-amb' : (res.avgCorr >= 0.65 ? 'dj-pos' : 'dj-em')}">${hasValidCorr ? res.avgCorr.toFixed(2) : '계산 불가'}</span>
                        <span class="k-sub">${hasValidCorr
                            ? `${res.avgCorr >= 0.65 ? '동조화 높음 · 분산 보강 권장' : '양호한 분산 구조'} · 유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일`
                            : `계산 불가 (단일 종목 / 유효 표본 부족) · 유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일`}</span>
                    </div>
                </div>

                <div class="dj-kpi-grid" id="dj-xray-inst-strip">
                    <div class="dj-kpi-card" title="하방 위험(무위험수익률 3.25% 미달 일간 수익률의 연환산 하방편차)만 반영한 위험조정 성과 = (CAGR - 3.25%) / 연환산 하방편차">
                        <span class="k-lbl">소르티노 비율 (Sortino) ⓘ</span>
                        <span class="k-val ${res.sortino != null && Number.isFinite(res.sortino) ? (res.sortino >= 1.5 ? 'dj-em' : (res.sortino >= 0.8 ? 'dj-amb' : 'dj-neg')) : ''}">${res.sortino != null && Number.isFinite(res.sortino) ? res.sortino.toFixed(2) : '—'}</span>
                        <span class="k-sub">${res.sortino != null && Number.isFinite(res.sortino) ? `하방변동성 ${(res.downDevAnn || 0).toFixed(1)}% · ${res.sortino >= 1.5 ? '하방 방어 우수' : (res.sortino >= 0.8 ? '보통' : '하방 변동성 주의')}` : '하방 변동성 0 또는 표본 부족'}</span>
                    </div>
                    <div class="dj-kpi-card" title="포트폴리오와 벤치마크가 모두 실제 거래된 공통 거래일 기준 민감도 = Cov(포트폴리오, 벤치마크) / Var(벤치마크). 공휴일 보간 왜곡을 제거했습니다.">
                        <span class="k-lbl">벤치마크 베타 (Beta) ⓘ</span>
                        <span class="k-val">${res.beta != null && Number.isFinite(res.beta) ? res.beta.toFixed(2) : '—'}</span>
                        <span class="k-sub">${res.beta != null && Number.isFinite(res.beta) ? `${esc(benchNames[xrayState.benchmark] || xrayState.benchmark)} 대비${res.betaCommonDays ? ` · 공통 ${res.betaCommonDays}일` : ''} · ${res.beta > 1.15 ? '공격적 민감도' : (res.beta < 0.85 ? '저베타 방어형' : '시장 중립 민감도')}` : '벤치마크 공통 거래일 부족'}</span>
                    </div>
                    <div class="dj-kpi-card" title="연환산 젠센 알파 = (포트폴리오 CAGR - 3.25%) - Beta × (벤치마크 연환산 - 3.25%). 시장 위험(Beta)을 조정하고도 창출한 순 초과수익률입니다.">
                        <span class="k-lbl">연환산 젠센 알파 (Alpha) ⓘ</span>
                        <span class="k-val ${res.jensenAlpha != null && Number.isFinite(res.jensenAlpha) ? (res.jensenAlpha >= 0 ? 'dj-em' : 'dj-neg') : ''}">${res.jensenAlpha != null && Number.isFinite(res.jensenAlpha) ? `${res.jensenAlpha >= 0 ? '+' : ''}${res.jensenAlpha.toFixed(2)}%` : '—'}</span>
                        <span class="k-sub">${res.jensenAlpha != null && Number.isFinite(res.jensenAlpha) ? (res.jensenAlpha >= 0 ? '위험조정 초과수익(+) 창출' : '벤치마크 위험조정 하회(-)') : '벤치마크 데이터 없음'}</span>
                    </div>
                    <div class="dj-kpi-card" title="고점(Peak) 갱신 실패 후 다시 전고점을 회복하기까지 걸린 최장 연속 언더워터 거래일 수입니다.">
                        <span class="k-lbl">최대 회복 소요일 (Underwater) ⓘ</span>
                        <span class="k-val ${res.maxUnderwaterDays > 120 ? 'dj-neg' : (res.maxUnderwaterDays > 40 ? 'dj-amb' : 'dj-em')}">${Number.isFinite(res.maxUnderwaterDays) ? `${res.maxUnderwaterDays}거래일` : '—'}</span>
                        <span class="k-sub">${res.maxUnderwaterDays === 0 ? '기간 내 전고점 이탈 없음' : `최장 고점 미회복 구간 (약 ${(res.maxUnderwaterDays / 21).toFixed(1)}개월)`}</span>
                    </div>
                </div>

                <details class="dj-panel" id="dj-xray-tearsheet-ext" open style="margin-top:0;">
                    <summary class="dj-panel-title" style="cursor:pointer; list-style:none; margin-bottom:10px;">
                        <span>📊 기관급 확장 Tearsheet (Calmar · Omega · CVaR 95% · Half-Kelly · Ulcer)</span>
                        <span class="dj-suite-badge">QuantStats 인과 기준</span>
                    </summary>
                    <div class="dj-kpi-grid" style="margin-bottom:0;">
                        <div class="dj-kpi-card" title="Calmar Ratio = CAGR / |MDD|. 최대낙폭 대비 연복리 수익 효율입니다(1.0 이상 우수).">
                            <span class="k-lbl">칼마 비율 (Calmar) ⓘ</span>
                            <span class="k-val ${res.calmar != null && Number.isFinite(res.calmar) ? (res.calmar >= 1.0 ? 'dj-em' : (res.calmar >= 0.5 ? 'dj-amb' : 'dj-neg')) : ''}">${res.calmar != null && Number.isFinite(res.calmar) ? res.calmar.toFixed(2) : '—'}</span>
                            <span class="k-sub">회복계수(Recovery) ${res.recoveryFactor != null && Number.isFinite(res.recoveryFactor) ? res.recoveryFactor.toFixed(2) : '—'}</span>
                        </div>
                        <div class="dj-kpi-card" title="Omega Ratio = 무위험 수익률 초과 이익 합 / 손실 합. 1.0 이상이면 기대 초과수익이 우세합니다.">
                            <span class="k-lbl">오메가 비율 (Omega) ⓘ</span>
                            <span class="k-val ${res.omegaRatio != null && Number.isFinite(res.omegaRatio) ? (res.omegaRatio >= 1.2 ? 'dj-em' : (res.omegaRatio >= 1.0 ? 'dj-amb' : 'dj-neg')) : ''}">${res.omegaRatio != null && Number.isFinite(res.omegaRatio) ? res.omegaRatio.toFixed(2) : '—'}</span>
                            <span class="k-sub">일간 승률 ${res.dailyWinRatePct != null ? `${res.dailyWinRatePct.toFixed(1)}%` : '—'} · Tail ${res.tailRatio != null ? res.tailRatio.toFixed(2) : '—'}</span>
                        </div>
                        <div class="dj-kpi-card" title="일간 95% 역사적 VaR(하위 5% 손실 경계) 및 CVaR(하위 5% 꼬리 구간 평균 일간 손실 Expected Shortfall)">
                            <span class="k-lbl">일간 95% CVaR (꼬리위험) ⓘ</span>
                            <span class="k-val dj-neg">${res.cvar95Pct != null && Number.isFinite(res.cvar95Pct) ? `${res.cvar95Pct.toFixed(2)}%` : '—'}</span>
                            <span class="k-sub">일간 VaR(95%) ${res.var95Pct != null ? `${res.var95Pct.toFixed(2)}%` : '—'} · Ulcer ${(res.ulcerIndex || 0).toFixed(2)}</span>
                        </div>
                        <div class="dj-kpi-card" title="Half-Kelly 권장 노출 비율 = 0.5 × (승률 - (1-승률)/손익비). 과도한 레버리지 방지를 위한 보수적 켈리 기준입니다.">
                            <span class="k-lbl">보수적 Half-Kelly 비중 ⓘ</span>
                            <span class="k-val dj-em">${res.halfKellyPct != null && Number.isFinite(res.halfKellyPct) ? `${res.halfKellyPct.toFixed(1)}%` : '—'}</span>
                            <span class="k-sub">일간 승률·손익비 기반 이론 상한</span>
                        </div>
                    </div>
                </details>

                ${res.optWeights && Array.isArray(res.optWeights.methods) ? `
                    <div class="dj-panel" id="dj-xray-opt-panel">
                        <div class="dj-panel-title">
                            <span>🧠 퀀트 포트폴리오 비중 최적화 추천 (HRP · 최소변동성 · 리스크 패리티)</span>
                            <span class="dj-suite-badge">비파괴 임시 비교 세션 · 원본 100% 보존</span>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                            ${res.optWeights.methods.map(m => `
                                <div style="padding:11px 12px; border-radius:10px; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.22)'}; background:${isLightMode ? '#f8fafc' : 'rgba(15,23,42,0.48)'}; display:flex; flex-direction:column; gap:7px;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                                        <strong style="font-size:12.5px; color:${isLightMode ? '#0f172a' : '#f1f5f9'};">${esc(m.label)}</strong>
                                        <span class="dj-suite-badge" style="font-size:10.5px;">${esc(m.badge)}</span>
                                    </div>
                                    <div style="font-size:11px; color:${isLightMode ? '#475569' : '#94a3b8'};">${esc(m.desc)}</div>
                                    <div style="font-size:11.5px; font-weight:700; color:${isLightMode ? '#0369a1' : '#38bdf8'};">예상 변동성 ${m.estVol.toFixed(1)}% <span style="opacity:0.78; font-weight:500;">(현재 추정 ${res.optWeights.currentEstVol.toFixed(1)}%)</span></div>
                                    <div style="display:flex; flex-wrap:wrap; gap:4px;">
                                        ${res.normH.map((h, i) => `<span style="padding:2px 6px; border-radius:6px; font-size:11px; font-variant-numeric:tabular-nums; background:${isLightMode ? '#e2e8f0' : 'rgba(148,163,184,0.16)'}; color:${isLightMode ? '#1e293b' : '#e2e8f0'};">${esc(h.name)} <b>${m.weights[i]}%</b></span>`).join('')}
                                    </div>
                                    <button type="button" class="dj-btn-secondary" data-xr-apply-opt="${esc(m.id)}" style="margin-top:auto; padding:6px 10px; font-size:11.5px; width:100%;">🧪 임시 비교 세션으로 시뮬레이션</button>
                                </div>
                            `).join('')}
                        </div>

                        ${(() => {
                            const budgetKrw = Math.max(100000, (Number(xrayState.initialMan) || 1000) * 10000);
                            const fxNow = getLiveUsdKrw();
                            const activeAllocMode = xrayState.allocMode || 'current';
                            const chosenMethod = res.optWeights.methods.find(m => m.id === activeAllocMode);
                            const blViews = xrayState.blViews || {};
                            const blRes = computeBlackLittermanWeights(res.normH, res.optWeights.cov, blViews);
                            const targetW = activeAllocMode === 'bl' && blRes
                                ? blRes.weights
                                : (chosenMethod ? chosenMethod.weights : res.normH.map(h => h.w * 100));
                            const alloc = computeDiscreteAllocation(res.assetStats, targetW, budgetKrw, fxNow);
                            const curAlloc = computeDiscreteAllocation(res.assetStats, res.normH.map(h => h.w * 100), budgetKrw, fxNow);
                            const curSharesByCode = new Map();
                            const hasRealQtyByCode = new Set();
                            try {
                                // [v163 XRY-01] Read real WATCHLIST_KEY ('dajavata_watchlist_v1')
                                const wlRaw = localStorage.getItem('dajavata_watchlist_v1');
                                const wlArr = wlRaw ? JSON.parse(wlRaw) : [];
                                if (Array.isArray(wlArr)) {
                                    wlArr.forEach(w => {
                                        if (w && w.code && Number(w.qty) > 0) {
                                            const k = String(w.code).toUpperCase();
                                            const qRaw = Number(w.qty);
                                            // [v178 B-24] Preserve fractional quantities for KRW-* crypto & fractional US holdings
                                            const keepFrac = k.startsWith('KRW-') || !Number.isInteger(qRaw);
                                            curSharesByCode.set(k, keepFrac ? Number(qRaw.toFixed(6)) : Math.round(qRaw));
                                            hasRealQtyByCode.add(k);
                                        }
                                    });
                                }
                            } catch (e) {}
                            curAlloc.rows.forEach(cr => {
                                const k = String(cr.code || '').toUpperCase();
                                if (!curSharesByCode.has(k)) curSharesByCode.set(k, cr.shares);
                            });
                            const rebalRows = alloc.rows.map(r => {
                                const k = String(r.code || '').toUpperCase();
                                const curSh = curSharesByCode.get(k) || 0;
                                const diffSh = r.shares - curSh;
                                return { ...r, curSh, diffSh, isRealQty: hasRealQtyByCode.has(k) };
                            });

                            // [v162 U-06] Efficient Frontier SVG (Current vs HRP vs Min-Vol vs RP vs BL)
                            const buildFrontierSvg = () => {
                                const cov = res.optWeights && res.optWeights.cov;
                                const nA = res.assetStats ? res.assetStats.length : 0;
                                if (!cov || nA < 2) return '';
                                // [v225 P2-15] Use actual elapsed calendar years (accurate for KR+US union & 24/7 Crypto)
                                const _fDates = Array.isArray(res.dates) ? res.dates : [];
                                const _t0 = _fDates.length >= 2 ? Date.parse(_fDates[0]) : NaN;
                                const _t1 = _fDates.length >= 2 ? Date.parse(_fDates[_fDates.length - 1]) : NaN;
                                const _elapsedYrs = (Number.isFinite(_t0) && Number.isFinite(_t1) && _t1 > _t0)
                                    ? Math.max(0.25, (_t1 - _t0) / (365.25 * 86400000))
                                    : Math.max(0.25, (_fDates.length || 252) / 252);
                                const annRets = res.assetStats.map(a => {
                                    const tot = Number(a.totRet || 0) / 100;
                                    const cagrA = (Math.pow(Math.max(0.05, 1 + tot), 1 / _elapsedYrs) - 1) * 100;
                                    return Math.max(-45, Math.min(85, cagrA));
                                });
                                const portStats = (wPct) => {
                                    const w = wPct.map(v => Number(v || 0) / 100);
                                    let ret = 0, v2 = 0;
                                    for (let i = 0; i < nA; i++) {
                                        ret += w[i] * annRets[i];
                                        for (let j = 0; j < nA; j++) v2 += w[i] * w[j] * (cov[i][j] || 0);
                                    }
                                    // [v165 P1-04] cov[i][j] is ALREADY annualized — never multiply by 252 a second time!
                                    return { vol: Math.sqrt(Math.max(0, v2)) * 100, ret };
                                };
                                let sd = 0x9E3779B9 ^ (nA * 97);
                                const rnd = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
                                const cloud = [];
                                for (let s = 0; s < 160; s++) {
                                    const rawW = Array.from({ length: nA }, () => -Math.log(Math.max(1e-6, rnd())));
                                    const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
                                    cloud.push(portStats(rawW.map(x => (x / sumW) * 100)));
                                }
                                const markers = [
                                    { id: 'current', label: '현재', color: '#f59e0b', ...portStats(res.normH.map(h => h.w * 100)) },
                                    ...(res.optWeights.methods || []).map(m => ({
                                        id: m.id,
                                        label: m.id === 'hrp' ? 'HRP' : (m.id === 'minvol' ? 'MinVol' : 'RP'),
                                        color: m.id === 'hrp' ? '#10b981' : (m.id === 'minvol' ? '#38bdf8' : '#a78bfa'),
                                        ...portStats(m.weights)
                                    }))
                                ];
                                if (blRes && Array.isArray(blRes.weights)) {
                                    markers.push({ id: 'bl', label: 'BL', color: '#f43f5e', ...portStats(blRes.weights) });
                                }
                                const allPts = [...cloud, ...markers];
                                const minV = Math.max(0, Math.min(...allPts.map(p => p.vol)) - 2);
                                const maxV = Math.max(minV + 6, Math.max(...allPts.map(p => p.vol)) + 2);
                                const minR = Math.min(...allPts.map(p => p.ret)) - 3;
                                const maxR = Math.max(minR + 8, Math.max(...allPts.map(p => p.ret)) + 3);
                                const W = 540, H = 165, pL = 42, pR = 20, pT = 14, pB = 26;
                                const xOf = v => pL + ((v - minV) / (maxV - minV)) * (W - pL - pR);
                                const yOf = r => pT + (1 - (r - minR) / (maxR - minR)) * (H - pT - pB);
                                const sortedByVol = cloud.slice().sort((a, b) => a.vol - b.vol);
                                const env = [];
                                let bestR = -Infinity;
                                sortedByVol.forEach(p => { if (p.ret > bestR) { bestR = p.ret; env.push(p); } });
                                const envPath = env.length >= 2 ? env.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.vol).toFixed(1)},${yOf(p.ret).toFixed(1)}`).join(' ') : '';
                                return `
                                    <div id="dj-xr-frontier-box" style="margin-top:12px; padding:11px 12px; border-radius:10px; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(139,92,246,0.28)'}; background:${isLightMode ? '#ffffff' : 'rgba(15,23,42,0.48)'};">
                                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                                            <strong style="font-size:12.5px; color:${isLightMode ? '#0f172a' : '#f1f5f9'};">🧭 효율적 투자선 (Efficient Frontier · 위험 vs 수익 포지션)</strong>
                                            <span style="font-size:11px; color:${isLightMode ? '#475569' : '#94a3b8'};">점 클릭 시 주문표 즉시 전환 · 좌상단일수록 저변동·고수익 우위</span>
                                        </div>
                                        <svg viewBox="0 0 ${W} ${H}" style="width:100%; max-height:175px; display:block;" role="img" aria-label="효율적 투자선 SVG 차트">
                                            <line x1="${pL}" y1="${H - pB}" x2="${W - pR}" y2="${H - pB}" stroke="${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.28)'}" stroke-width="1"/>
                                            <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${H - pB}" stroke="${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.28)'}" stroke-width="1"/>
                                            ${cloud.map(p => `<circle cx="${xOf(p.vol).toFixed(1)}" cy="${yOf(p.ret).toFixed(1)}" r="2" fill="${isLightMode ? 'rgba(99,102,241,0.22)' : 'rgba(148,163,184,0.26)'}"/>`).join('')}
                                            ${envPath ? `<path d="${envPath}" fill="none" stroke="${isLightMode ? '#0284c7' : '#38bdf8'}" stroke-width="2" stroke-dasharray="4 3"/>` : ''}
                                            ${(() => {
                                                const placed = [];
                                                const curMode = xrayState.allocMode || 'current';
                                                return markers.map(m => {
                                                    const mx = xOf(m.vol);
                                                    const my = yOf(m.ret);
                                                    const flipLeft = mx > (W - pR - 56);
                                                    let dy = 3;
                                                    placed.forEach(pr => {
                                                        if (Math.hypot(pr.x - mx, pr.y - my) < 16) dy = pr.dy > 0 ? -9 : 12;
                                                    });
                                                    placed.push({ x: mx, y: my, dy });
                                                    const isSelectedMode = curMode === m.id;
                                                    return `
                                                <g data-xr-frontier-mode="${m.id}" role="button" tabindex="0" style="cursor:pointer;" aria-label="${m.label} 리밸런싱 주문표로 전환">
                                                    ${isSelectedMode ? `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="9" fill="none" stroke="${m.color}" stroke-width="1.6" stroke-dasharray="2 2"/>` : ''}
                                                    <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="6" fill="${m.color}" stroke="${isLightMode ? '#ffffff' : '#0f172a'}" stroke-width="1.8">
                                                        <title>${m.label}: 변동성 ${m.vol.toFixed(1)}% / 연수익 ${m.ret.toFixed(1)}% · 클릭 시 주문표 전환</title>
                                                    </circle>
                                                    <text x="${(flipLeft ? mx - 8 : mx + 8).toFixed(1)}" y="${(my + dy).toFixed(1)}" text-anchor="${flipLeft ? 'end' : 'start'}" font-size="10.5" font-weight="800" fill="${isLightMode ? '#0f172a' : '#f8fafc'}">${m.label}</text>
                                                </g>`;
                                                }).join('');
                                            })()}
                                            <text x="${W / 2}" y="${H - 5}" text-anchor="middle" font-size="10" fill="${isLightMode ? '#475569' : '#94a3b8'}">연환산 변동성 (위험 %)</text>
                                            <text x="12" y="${H / 2}" text-anchor="middle" font-size="10" fill="${isLightMode ? '#475569' : '#94a3b8'}" transform="rotate(-90 12 ${H / 2})">기대 연수익 (%)</text>
                                        </svg>
                                    </div>
                                `;
                            };

                            // [v162 U-07 / v163 XRY-02] 0-API Macro Shock Stress Test (strict null-beta check: never coerce null -> 0)
                            const buildStressTestHtml = () => {
                                const hasRealBeta = res.beta != null && Number.isFinite(Number(res.beta));
                                const betaVal = hasRealBeta ? Number(res.beta) : 1.0;
                                const betaTag = hasRealBeta ? `포트폴리오 β ${betaVal.toFixed(2)}` : `β 미산출 (1.00 가정)`;
                                const usWeight = (res.assetStats || []).filter(a => a.isUs).reduce((s, a) => s + (Number(a.weightPct) || 0), 0) / 100;
                                const scenarios = [
                                    { title: '📉 위기 방어 (지수 -10% · 환율 +8%)', mkt: -10, fx: 8 },
                                    { title: '🔥 금리 충격 (지수 -15% · 환율 +5%)', mkt: -15, fx: 5 },
                                    { title: '🚀 위험선호 반등 (지수 +10% · 환율 -6%)', mkt: 10, fx: -6 }
                                ];
                                return `
                                    <div id="dj-xr-stress-box" style="margin-top:12px; padding:11px 12px; border-radius:10px; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(245,158,11,0.28)'}; background:${isLightMode ? '#fffbeb' : 'rgba(245,158,11,0.07)'};">
                                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                                            <strong style="font-size:12.5px; color:${isLightMode ? '#0f172a' : '#f1f5f9'};">⚡ 거시 충격 스트레스 테스트 (0-API · ${betaTag} · 미국 비중 ${(usWeight * 100).toFixed(0)}%)</strong>
                                            <span style="font-size:11px; color:${isLightMode ? '#92400e' : '#fbbf24'}; font-weight:700;">환노출(USD 완충) vs 환헤지(KRW 고정) 즉석 비교</span>
                                        </div>
                                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:8px;">
                                            ${scenarios.map(sc => {
                                                const hedgedPct = betaVal * sc.mkt;
                                                const exposedPct = hedgedPct + usWeight * sc.fx;
                                                const fxDiff = exposedPct - hedgedPct;
                                                return `
                                                    <div style="padding:8px 10px; border-radius:8px; border:1px solid ${isLightMode ? '#fde68a' : 'rgba(148,163,184,0.2)'}; background:${isLightMode ? '#ffffff' : 'rgba(15,23,42,0.6)'}; font-size:11.5px;">
                                                        <div style="font-weight:800; margin-bottom:5px; color:${isLightMode ? '#0f172a' : '#f8fafc'};">${sc.title}</div>
                                                        <div style="display:flex; justify-content:space-between;"><span>환노출 예상:</span><strong style="color:${exposedPct >= 0 ? (isLightMode ? '#047857' : '#34d399') : (isLightMode ? '#be123c' : '#f87171')};">${exposedPct >= 0 ? '+' : ''}${exposedPct.toFixed(1)}%</strong></div>
                                                        <div style="display:flex; justify-content:space-between;"><span>환헤지 예상:</span><strong style="color:${hedgedPct >= 0 ? (isLightMode ? '#047857' : '#34d399') : (isLightMode ? '#be123c' : '#f87171')};">${hedgedPct >= 0 ? '+' : ''}${hedgedPct.toFixed(1)}%</strong></div>
                                                        <div style="margin-top:4px; font-size:10.5px; color:${isLightMode ? '#475569' : '#94a3b8'};">환율 완충 효과: <b>${fxDiff >= 0 ? '+' : ''}${fxDiff.toFixed(1)}%p</b></div>
                                                    </div>
                                                `;
                                            }).join('')}
                                        </div>
                                    </div>
                                `;
                            };

                            return `
                                <div id="dj-xr-bl-box" style="margin-top:12px; padding:11px 12px; border-radius:10px; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(56,189,248,0.28)'}; background:${isLightMode ? '#f0f9ff' : 'rgba(14,165,233,0.08)'};">
                                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                                        <strong style="font-size:12.5px; color:${isLightMode ? '#0f172a' : '#f1f5f9'};">🎯 Black-Litterman 시장 전망(View) 반영 최적화</strong>
                                        <span style="font-size:11px; color:${isLightMode ? '#0369a1' : '#38bdf8'}; font-weight:700;">종목별 강세(+10%)·중립·약세(-10%) 클릭 → 사후 비중 즉시 계산</span>
                                    </div>
                                    <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                                        ${res.normH.map((h, i) => {
                                            const v = Number(blViews[h.code] || 0);
                                            const vLbl = v > 0 ? '강세 +10%' : (v < 0 ? '약세 -10%' : '중립');
                                            const vBg = v > 0 ? 'rgba(239,68,68,0.18)' : (v < 0 ? 'rgba(59,130,246,0.18)' : (isLightMode ? '#e2e8f0' : 'rgba(148,163,184,0.16)'));
                                            const vClr = v > 0 ? (isLightMode ? '#be123c' : '#f87171') : (v < 0 ? (isLightMode ? '#1d4ed8' : '#60a5fa') : (isLightMode ? '#334155' : '#cbd5e1'));
                                            return `<button type="button" data-xr-bl-view="${esc(h.code)}" style="padding:4px 9px; border-radius:8px; border:1px solid rgba(148,163,184,0.3); background:${vBg}; color:${vClr}; font-size:11.5px; font-weight:700; cursor:pointer; font-variant-numeric:tabular-nums;">${esc(h.name)}: ${vLbl} → <b>${blRes ? blRes.weights[i] : Math.round(h.w * 100)}%</b></button>`;
                                        }).join('')}
                                    </div>
                                    ${blRes ? `<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                                        <span style="font-size:11.5px; color:${isLightMode ? '#334155' : '#cbd5e1'};">BL 예상 변동성 <b>${blRes.estVol.toFixed(1)}%</b> · 반영된 전망 ${blRes.viewCount}건</span>
                                        <button type="button" class="dj-btn-primary" id="dj-xr-apply-bl" style="padding:5px 11px; font-size:11.5px;">🧪 BL 전망 비중 임시 비교 시뮬레이션</button>
                                    </div>` : ''}
                                </div>

                                ${buildFrontierSvg()}

                                <div id="dj-xr-discrete-box" style="margin-top:12px; padding:11px 12px; border-radius:10px; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.22)'}; background:${isLightMode ? '#ffffff' : 'rgba(15,23,42,0.46)'};">
                                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                                        <strong style="font-size:12.5px; color:${isLightMode ? '#0f172a' : '#f1f5f9'};">💰 실매수 정수 주수 & 리밸런싱 주문표 (예산 ${fmtNum(Math.round(budgetKrw / 10000))}만 원 · 환율 ${fmtNum(Math.round(alloc.fx))}원)</strong>
                                        <div style="display:flex; gap:4px; flex-wrap:wrap;">
                                            ${[
                                                { id: 'current', lbl: '현재 비중' },
                                                { id: 'hrp', lbl: 'HRP' },
                                                { id: 'minvol', lbl: 'Min-Vol' },
                                                { id: 'rp', lbl: '리스크패리티' },
                                                { id: 'bl', lbl: 'BL 전망' }
                                            ].map(t => `<button type="button" data-xr-alloc-mode="${t.id}" class="${activeAllocMode === t.id ? 'dj-btn-primary' : 'dj-btn-secondary'}" style="padding:3px 8px; font-size:11px;">${t.lbl}</button>`).join('')}
                                            <button type="button" id="dj-xr-copy-rebal" class="dj-btn-secondary" style="padding:3px 9px; font-size:11px;" title="리밸런싱 ±Δ주 주문표를 클립보드에 복사">📋 주문표 복사</button>
                                        </div>
                                    </div>
                                    <div class="dj-table-wrap">
                                        <table class="dj-table" style="min-width:0 !important; width:100% !important;">
                                            <thead>
                                                <tr>
                                                    <th>종목</th>
                                                    <th class="right">최근 종가</th>
                                                    <th class="right">목표 비중</th>
                                                    <th class="right">목표 주수</th>
                                                    <th class="right">리밸런싱 (±Δ주)</th>
                                                    <th class="right">실매수 금액 (원)</th>
                                                    <th class="right">실제 비중</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                ${rebalRows.map(r => {
                                                    const isCrRow = String(r.code || '').toUpperCase().startsWith('KRW-');
                                                    const uUnit = isCrRow ? '개' : '주';
                                                    const fmtSh = (v) => {
                                                        const nv = Number(v || 0);
                                                        if (!Number.isFinite(nv)) return '0';
                                                        return (Number.isInteger(nv) && !isCrRow) ? fmtNum(nv) : Number(nv.toFixed(4)).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
                                                    };
                                                    const fmtPxCell = () => {
                                                        if (typeof window.dajavataFormatAssetPrice === 'function') {
                                                            return window.dajavataFormatAssetPrice(r.nativePx, { code: r.code, isUs: r.isUs, isCryptoKrw: isCrRow });
                                                        }
                                                        return r.isUs ? `$${r.nativePx.toFixed(2)}` : `${fmtNum(Math.round(r.nativePx))}원`;
                                                    };
                                                    return `
                                                    <tr>
                                                        <td style="font-weight:700;">${esc(r.name)} <span style="font-size:11px; opacity:0.7;">${esc(r.code)}</span></td>
                                                        <td class="right">${fmtPxCell()}</td>
                                                        <td class="right">${r.targetPct.toFixed(0)}%</td>
                                                        <td class="right" style="font-weight:800; color:${isLightMode ? '#047857' : '#34d399'};">${fmtSh(r.shares)}${uUnit}</td>
                                                        <td class="right" style="font-weight:800; color:${r.diffSh > 0 ? (isLightMode ? '#047857' : '#34d399') : (r.diffSh < 0 ? (isLightMode ? '#be123c' : '#f87171') : (isLightMode ? '#475569' : '#94a3b8'))};">${r.diffSh > 0 ? `+${fmtSh(r.diffSh)}${uUnit} 매수` : (r.diffSh < 0 ? `${fmtSh(r.diffSh)}${uUnit} 매도` : '유지')}<div style="font-size:10px; font-weight:600; color:${isLightMode ? '#475569' : '#94a3b8'};">${r.isRealQty ? `실보유 ${fmtSh(r.curSh)}${uUnit}` : `모의 ${fmtSh(r.curSh)}${uUnit}`}</div></td>
                                                        <td class="right">${fmtNum(Math.round(r.spentKrw))}원</td>
                                                        <td class="right">${r.actualPct.toFixed(1)}%</td>
                                                    </tr>
                                                    `;
                                                }).join('')}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div style="margin-top:6px; font-size:11.5px; color:${isLightMode ? '#475569' : '#94a3b8'}; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; align-items:center;">
                                        <span>총 실매수 투입: <b>${fmtNum(Math.round(alloc.totalSpentKrw))}원</b></span>
                                        <span>잔여 현금 (예수금): <b>${fmtNum(Math.round(alloc.leftoverKrw))}원</b> (${budgetKrw > 0 ? ((alloc.leftoverKrw / budgetKrw) * 100).toFixed(1) : '0.0'}%)</span>
                                        <button type="button" id="dj-xr-sync-tr-cap" class="dj-btn-secondary" style="padding:2px 8px; font-size:11px;" title="트레이더 룸 계좌 설정의 원화 예수금을 X-Ray 리밸런싱 예산으로 즉시 불러옵니다">🔗 트레이더룸 자본금 동기화</button>
                                        <button type="button" id="dj-xr-sync-wl-pos" class="dj-btn-secondary" style="padding:2px 8px; font-size:11px;" title="워치리스트에 입력한 실보유 수량×실시간 현재가 기준으로 X-Ray 종목 비중과 총 자본금을 1클릭 동기화합니다">📦 워치리스트 실보유 동기화</button>
                                    </div>
                                    ${(() => {
                                        let sellTurnKr = 0, sellTurnKrEtf = 0, sellTurnUs = 0, sellTurnCrypto = 0;
                                        let buyTurnKr = 0, buyTurnUs = 0, buyTurnCrypto = 0;
                                        const isKrEtfItem = (r) => {
                                            const nm = String(r.name || '');
                                            return !r.isUs && !String(r.code || '').toUpperCase().startsWith('KRW-') && /(?:ETF|KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|ARIRANG|PLUS|TIMEFOLIO|KOSEF|WOORI|히어로즈|인버스|레버리지)/i.test(nm);
                                        };
                                        rebalRows.forEach(r => {
                                            const pxKrw = Number(r.unitKrw || (r.isUs ? (Number(r.nativePx || 0) * alloc.fx) : Number(r.nativePx || 0)));
                                            const dSh = Number(r.diffSh || 0);
                                            const amt = Math.abs(dSh) * pxKrw;
                                            if (!(amt > 0)) return;
                                            const isCr = String(r.code || '').toUpperCase().startsWith('KRW-');
                                            if (dSh < 0) {
                                                if (isCr) sellTurnCrypto += amt;
                                                else if (r.isUs) sellTurnUs += amt;
                                                else if (isKrEtfItem(r)) sellTurnKrEtf += amt;
                                                else sellTurnKr += amt;
                                            } else if (dSh > 0) {
                                                if (isCr) buyTurnCrypto += amt;
                                                else if (r.isUs) buyTurnUs += amt;
                                                else buyTurnKr += amt;
                                            }
                                        });
                                        const estFeeKrw = Math.round(
                                            sellTurnKr * 0.00215 + sellTurnKrEtf * 0.00015 + sellTurnUs * 0.001 + sellTurnCrypto * 0.0005 +
                                            buyTurnKr * 0.00015 + buyTurnUs * 0.001 + buyTurnCrypto * 0.0005
                                        );
                                        const totalTurn = sellTurnKr + sellTurnKrEtf + sellTurnUs + sellTurnCrypto + buyTurnKr + buyTurnUs + buyTurnCrypto;
                                        const usNote = sellTurnUs > 0 ? ` · 미국 매도분(${fmtNum(Math.round(sellTurnUs))}원) 실현차익 연 250만원 초과 시 22% 양도세 별도 확인` : '';
                                        return totalTurn > 0
                                            ? `<div id="dj-xr-friction-strip" style="margin-top:8px; padding:7px 10px; border-radius:8px; border:1px dashed ${isLightMode ? '#cbd5e1' : 'rgba(251,191,36,0.35)'}; background:${isLightMode ? '#fffbeb' : 'rgba(251,191,36,0.08)'}; font-size:11.5px; color:${isLightMode ? '#92400e' : '#fde68a'};">💸 <strong>리밸런싱 마찰비용·세무 프리뷰:</strong> 총 매매회전 <b>${fmtNum(Math.round(totalTurn))}원</b> · 추정 수수료/거래세 약 <b>${fmtNum(estFeeKrw)}원</b>${usNote}</div>`
                                            : '';
                                    })()}
                                    <details id="dj-xr-rebal-basis" style="margin-top:8px; padding:8px 10px; border-radius:8px; border:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.22)'}; background:${isLightMode ? '#f8fafc' : 'rgba(15,23,42,0.38)'}; font-size:11.5px;">
                                        <summary style="cursor:pointer; font-weight:700; color:${isLightMode ? '#0f172a' : '#e2e8f0'}; user-select:none;">📑 리밸런싱 산출 근거표 펼치기 (보유기준 · 통화 · 환율 · 잔여 현금 근거)</summary>
                                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin:8px 0 6px; font-size:11px; color:${isLightMode ? '#475569' : '#94a3b8'};">
                                            <span>총 예산 <b>${fmtNum(Math.round(budgetKrw))}원</b> · 적용 환율 <b>1$ = ${fmtNum(Math.round(alloc.fx))}원</b> · 잔여 현금 = 총 예산 − Σ(정수 주수 × 단가 × 환율)</span>
                                            <button type="button" id="dj-xr-copy-basis" class="dj-btn-secondary" style="padding:3px 8px; font-size:11px;">📋 근거표 복사</button>
                                        </div>
                                        <div class="dj-table-wrap">
                                            <table class="dj-table" style="min-width:0 !important; width:100% !important; font-size:11.5px;">
                                                <thead>
                                                    <tr>
                                                        <th>종목</th>
                                                        <th>보유 기준</th>
                                                        <th class="right">통화 · 환율</th>
                                                        <th class="right">목표 배정액</th>
                                                        <th class="right">실투입액</th>
                                                        <th class="right">목표 대비 과부족 (±잔액)</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    ${rebalRows.map(r => {
                                                        const roundTarget = Math.round(budgetKrw * (r.targetPct / 100));
                                                        const roundSpent = Math.round(r.spentKrw);
                                                        const fracRem = roundTarget - roundSpent;
                                                        const remLabel = fracRem < 0
                                                            ? `<span style="color:${isLightMode ? '#b45309' : '#fbbf24'};">${fmtNum(fracRem)}원 <small>(단주보정)</small></span>`
                                                            : `+${fmtNum(fracRem)}원`;
                                                        const isCrRowB = String(r.code || '').toUpperCase().startsWith('KRW-');
                                                        const uUnitB = isCrRowB ? '개' : '주';
                                                        const fmtShB = (v) => {
                                                            const nv = Number(v || 0);
                                                            return (Number.isInteger(nv) && !isCrRowB) ? fmtNum(nv) : Number(nv.toFixed(4)).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
                                                        };
                                                        return `
                                                            <tr>
                                                                <td style="font-weight:700;">${esc(r.name)} <span style="opacity:0.7;">${esc(r.code)}</span></td>
                                                                <td>${r.isRealQty ? `<span style="font-weight:700; color:${isLightMode ? '#047857' : '#34d399'};">실보유 ${fmtShB(r.curSh)}${uUnitB}</span>` : `<span style="color:${isLightMode ? '#475569' : '#94a3b8'};">예산 모의 ${fmtShB(r.curSh)}${uUnitB}</span>`}</td>
                                                                <td class="right" style="font-family:monospace;">${r.isUs ? `USD · ${fmtNum(Math.round(alloc.fx))}원` : 'KRW · 1원'}</td>
                                                                <td class="right" style="font-family:monospace;">${fmtNum(roundTarget)}원</td>
                                                                <td class="right" style="font-family:monospace;">${fmtNum(roundSpent)}원</td>
                                                                <td class="right" style="font-family:monospace;">${remLabel}</td>
                                                            </tr>
                                                        `;
                                                    }).join('')}
                                                    <tr style="border-top:1px solid ${isLightMode ? '#cbd5e1' : 'rgba(148,163,184,0.28)'}; font-weight:800;">
                                                        <td colspan="3">합계 검산 (Σ실투입 + 잔여현금 = 총 예산)</td>
                                                        <td class="right" style="font-family:monospace;">${fmtNum(Math.round(budgetKrw))}원</td>
                                                        <td class="right" style="font-family:monospace;">${fmtNum(Math.round(alloc.totalSpentKrw))}원</td>
                                                        <td class="right" style="font-family:monospace;">잔여 ${fmtNum(Math.round(alloc.leftoverKrw))}원</td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </div>
                                    </details>
                                </div>

                                ${buildStressTestHtml()}
                            `;
                        })()}
                    </div>
                ` : ''}

                <div class="dj-panel">
                    <div class="dj-panel-title">📈 누적 수익률 비교 & 최대낙폭(MDD) 추이</div>
                    ${buildXRayEquitySvg(res, benchNames[xrayState.benchmark] || xrayState.benchmark)}
                    <div style="margin-top:8px;">${buildXRayDrawdownSvg(res)}</div>
                </div>

                ${Array.isArray(res.monthlyReturns) && res.monthlyReturns.length > 0 ? (() => {
                    const mCellCls = (v) => {
                        if (v === null || v === undefined || !Number.isFinite(v)) return 'dj-mret-empty';
                        if (Math.abs(v) < 0.05) return 'dj-mret-flat';
                        if (v >= 8) return 'dj-mret-pos-3';
                        if (v >= 3) return 'dj-mret-pos-2';
                        if (v > 0) return 'dj-mret-pos-1';
                        if (v <= -8) return 'dj-mret-neg-3';
                        if (v <= -3) return 'dj-mret-neg-2';
                        return 'dj-mret-neg-1';
                    };
                    return `
                        <div class="dj-panel">
                            <div class="dj-panel-title">
                                <span>📅 월별 수익률 히트맵 (Monthly Return Tearsheet)</span>
                                <span class="dj-suite-badge">시간가중 TWR · 월간 복리</span>
                            </div>
                            <div class="dj-table-wrap">
                                <table class="dj-table dj-monthly-table" id="dj-xray-monthly-grid">
                                    <thead>
                                        <tr>
                                            <th class="dj-mret-yr-col">연도</th>
                                            ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => `<th style="text-align:center;">${m}월</th>`).join('')}
                                            <th class="dj-mret-ytd-col" style="text-align:center;">연간 합계</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${res.monthlyReturns.map(row => `
                                            <tr>
                                                <td class="dj-mret-yr-col">${esc(row.year)}</td>
                                                ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => {
                                                    const val = Object.prototype.hasOwnProperty.call(row.months, m) ? row.months[m] : null;
                                                    const meta = row.meta && row.meta[m] ? row.meta[m] : null;
                                                    const partialTitle = (meta && meta.isPartial)
                                                        ? ` title="부분 월 데이터 (${esc(meta.firstDate)} ~ ${esc(meta.lastDate)} · ${meta.days}거래일 기준)"`
                                                        : (meta ? ` title="${esc(meta.firstDate)} ~ ${esc(meta.lastDate)} (${meta.days}거래일)"` : '');
                                                    const mark = (val !== null && meta && meta.isPartial) ? '<sup class="dj-mret-partial-mark">*</sup>' : '';
                                                    return `<td class="dj-mret-cell ${mCellCls(val)}"${partialTitle}>${val === null ? '—' : `${fmtPct(val, 1)}${mark}`}</td>`;
                                                }).join('')}
                                                <td class="dj-mret-cell dj-mret-ytd ${mCellCls(row.ytd)}">${fmtPct(row.ytd, 1)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    `;
                })() : ''}

                ${(() => {
                    const store = window.globalThemeDetailsStore;
                    let capPct = 40;
                    try {
                        const savedCap = Number(localStorage.getItem('dajavata_theme_cap_v1'));
                        if ([30, 40, 50, 60].includes(savedCap)) capPct = savedCap;
                    } catch (e) {}

                    const capSelectHtml = `
                        <label class="dj-xray-cap-wrap" title="단일 테마·섹터 최대 허용 집중 한도 (워치리스트와 실시간 동기화)">
                            <span>한도</span>
                            <select id="dj-xray-theme-cap-sel" class="dj-select dj-xray-cap-sel">
                                ${[30, 40, 50, 60].map(v => `<option value="${v}" ${capPct === v ? 'selected' : ''}>${v}%</option>`).join('')}
                            </select>
                        </label>
                    `;

                    const activeHoldings = (Array.isArray(res.assetStats) && res.assetStats.length > 0)
                        ? res.assetStats.map(a => ({
                            code: String(a.code || '').trim().toUpperCase(),
                            name: String(a.name || a.code || '').trim(),
                            weightPct: Number(a.weightPct || 0)
                        }))
                        : (res.normH || []).map(h => ({
                            code: String(h.code || '').trim().toUpperCase(),
                            name: String(h.name || h.code || '').trim(),
                            weightPct: Number(h.w != null ? h.w * 100 : (h.weight || 0))
                        }));

                    // US Sector Concentration (H-09)
                    const usHoldings = activeHoldings.filter(h => isUsStockSafe(h.code));
                    const usSectorLookup = new Map();
                    try {
                        const trees = window.MainHome && typeof window.MainHome.getSectorTrees === 'function'
                            ? window.MainHome.getSectorTrees()
                            : null;
                        if (trees && Array.isArray(trees.us)) {
                            trees.us.forEach(sec => {
                                (sec.stocks || []).forEach(st => {
                                    if (st && st.code && sec.sector) usSectorLookup.set(String(st.code).trim().toUpperCase(), String(sec.sector).trim());
                                });
                            });
                        }
                    } catch (e) {}
                    try {
                        const qh = window._dajavataQuantHubCache || memCache.quantHub;
                        const mvUs = (qh && qh.market_view && Array.isArray(qh.market_view.us)) ? qh.market_view.us : [];
                        mvUs.forEach(it => {
                            if (!it) return;
                            const sym = String(it.ticker || it.s || '').trim().toUpperCase();
                            const sec = String(it.sector || it.industry || '').trim();
                            if (sym && sec && !usSectorLookup.has(sym)) usSectorLookup.set(sym, sec);
                        });
                    } catch (e) {}
                    const usSecBuckets = new Map();
                    usHoldings.forEach(h => {
                        const sec = usSectorLookup.get(h.code) || 'US ETF / 기타 섹터';
                        if (!usSecBuckets.has(sec)) usSecBuckets.set(sec, { sectorName: sec, members: [], exposurePct: 0 });
                        const b = usSecBuckets.get(sec);
                        b.members.push(h);
                        b.exposurePct += h.weightPct;
                    });
                    const usSectorRows = Array.from(usSecBuckets.values())
                        .map(b => ({ ...b, count: b.members.length, isOverlap: b.members.length >= 2 }))
                        .sort((a, b) => b.exposurePct - a.exposurePct || b.count - a.count)
                        .slice(0, 6);

                    const krHoldings = activeHoldings.filter(h => !isUsStockSafe(h.code));
                    if (krHoldings.length > 0 && (!store || typeof store !== 'object' || Object.keys(store).length === 0)) {
                        if (!xrayState._themeStoreRequested) {
                            xrayState._themeStoreRequested = true;
                            const fetcher = (typeof window.dajavataGetThemeDetailsStore === 'function')
                                ? window.dajavataGetThemeDetailsStore()
                                : fetch(`data/theme_details.json?t=${Math.floor(Date.now() / 180000)}`, { cache: 'no-cache' })
                                    .then(r => (r && r.ok ? r.json() : null))
                                    .then(d => {
                                        if (d && typeof d === 'object' && Object.keys(d).length > 20) {
                                            window.globalThemeDetailsStore = d;
                                            return d;
                                        }
                                        return null;
                                    })
                                    .catch(() => null);
                            Promise.resolve(fetcher).then((loaded) => {
                                if (!loaded) {
                                    xrayState._themeStoreRequested = false;
                                    return;
                                }
                                if (document.body.contains(targetEl)) {
                                    renderPortfolioXRay(targetEl);
                                }
                            }).catch(() => {
                                xrayState._themeStoreRequested = false;
                            });
                        }
                        return `
                            <div class="dj-panel dj-xray-overlap-box" id="dj-xray-theme-overlap-box">
                                <div class="dj-panel-title">
                                    <span>🕸️ 숨은 테마·섹터 중복 노출 X-Ray (한·미 교차)</span>
                                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                        ${capSelectHtml}
                                        <span class="dj-suite-badge">테마 DB 동기화 중...</span>
                                    </div>
                                </div>
                                <div class="dj-muted" style="font-size:12px;">네이버 테마 구성종목 DB를 불러오는 중입니다. 완료 시 자동으로 중복 비중이 표시됩니다.</div>
                                ${usSectorRows.length > 0 ? `
                                    <div class="dj-xray-ov-subhead">🇺🇸 미국 보유 종목 섹터 집중도 (${usHoldings.length}종목 · 포트폴리오 대비)</div>
                                    <div class="dj-xray-ov-grid">
                                        ${usSectorRows.map(s => {
                                            const isOver = s.exposurePct > capPct;
                                            const barW = Math.min(100, Math.max(0, s.exposurePct));
                                            return `
                                                <div class="dj-xray-ov-card ${isOver ? 'over' : ''}">
                                                    <div class="dj-xray-ov-top">
                                                        <span class="dj-xray-ov-name">${esc(s.sectorName)} <small class="dj-muted">(${s.count}종목${s.isOverlap ? ' 중복' : ''})</small></span>
                                                        <span class="dj-xray-ov-pct ${isOver ? 'over' : ''}">${s.exposurePct.toFixed(1)}%${isOver ? ' ⚠️ 한도 초과' : ''}</span>
                                                    </div>
                                                    <div class="dj-xray-ov-bar"><div class="dj-xray-ov-fill ${isOver ? 'over' : ''}" style="width:${barW.toFixed(1)}%;"></div></div>
                                                    <div class="dj-xray-ov-chips">
                                                        ${s.members.map(m => `<span class="dj-xray-ov-chip">${esc(m.name)} <b>${m.weightPct.toFixed(1)}%</b></span>`).join('')}
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }

                    const matches = [];
                    if (store && typeof store === 'object') {
                        Object.entries(store).forEach(([themeName, stockArr]) => {
                            if (!Array.isArray(stockArr) || stockArr.length === 0) return;
                            const tCodes = new Set();
                            const tNames = new Set();
                            stockArr.forEach(s => {
                                if (!s) return;
                                if (s.code) tCodes.add(String(s.code).trim().toUpperCase());
                                if (s.name) tNames.add(String(s.name).trim());
                            });
                            const members = krHoldings.filter(h => tCodes.has(h.code) || tNames.has(h.name));
                            if (members.length === 0) return;
                            const exposurePct = members.reduce((acc, m) => acc + m.weightPct, 0);
                            matches.push({
                                themeName,
                                members,
                                count: members.length,
                                exposurePct,
                                isOverlap: members.length >= 2
                            });
                        });
                    }

                    const multiOverlap = matches.filter(m => m.isOverlap).sort((a, b) => b.exposurePct - a.exposurePct || b.count - a.count);
                    const topThemes = (multiOverlap.length > 0 ? multiOverlap : matches.sort((a, b) => b.exposurePct - a.exposurePct)).slice(0, 6);
                    const overCapKrCount = topThemes.filter(t => t.exposurePct > capPct).length;
                    const overCapUsCount = usSectorRows.filter(s => s.exposurePct > capPct).length;
                    const overCapCount = overCapKrCount + overCapUsCount;

                    return `
                        <div class="dj-panel dj-xray-overlap-box" id="dj-xray-theme-overlap-box">
                            <div class="dj-panel-title">
                                <span>🕸️ 숨은 테마·섹터 중복 노출 X-Ray (${multiOverlap.length > 0 ? `국내 중복 ${multiOverlap.length}개` : '포트폴리오 집중도'})</span>
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${capSelectHtml}
                                    <span class="dj-suite-badge ${overCapCount > 0 ? 'dj-xray-ov-warn-badge' : 'dj-suite-badge-ok'}">${overCapCount > 0 ? `⚠️ ${capPct}% 한도 초과 ${overCapCount}건` : `✓ 집중 한도(${capPct}%) 이내`}</span>
                                </div>
                            </div>
                            ${topThemes.length === 0 && usSectorRows.length === 0 ? `
                                <div class="dj-muted" style="font-size:12px;">현재 포트폴리오 구성 종목 중 매칭된 테마·섹터 집중 항목이 없습니다.</div>
                            ` : `
                                ${topThemes.length > 0 ? `
                                    <div class="dj-xray-ov-subhead">🇰🇷 국내 테마 노출 (${krHoldings.length}종목 · 265개 테마 교차)</div>
                                    <div class="dj-xray-ov-grid">
                                        ${topThemes.map(t => {
                                            const isOver = t.exposurePct > capPct;
                                            const barW = Math.min(100, Math.max(0, t.exposurePct));
                                            return `
                                                <div class="dj-xray-ov-card ${isOver ? 'over' : ''}">
                                                    <div class="dj-xray-ov-top">
                                                        <span class="dj-xray-ov-name">#${esc(t.themeName)} <small class="dj-muted">(${t.count}종목${t.isOverlap ? ' 중복' : ''})</small></span>
                                                        <span class="dj-xray-ov-pct ${isOver ? 'over' : ''}">${t.exposurePct.toFixed(1)}%${isOver ? ' ⚠️ 한도 초과' : ''}</span>
                                                    </div>
                                                    <div class="dj-xray-ov-bar"><div class="dj-xray-ov-fill ${isOver ? 'over' : ''}" style="width:${barW.toFixed(1)}%;"></div></div>
                                                    <div class="dj-xray-ov-chips">
                                                        ${t.members.map(m => `<span class="dj-xray-ov-chip">${esc(m.name)} <b>${m.weightPct.toFixed(1)}%</b></span>`).join('')}
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                ` : ''}
                                ${usSectorRows.length > 0 ? `
                                    <div class="dj-xray-ov-subhead">🇺🇸 미국 보유 종목 섹터 집중도 (${usHoldings.length}종목 · 포트폴리오 비중 기준)</div>
                                    <div class="dj-xray-ov-grid">
                                        ${usSectorRows.map(s => {
                                            const isOver = s.exposurePct > capPct;
                                            const barW = Math.min(100, Math.max(0, s.exposurePct));
                                            return `
                                                <div class="dj-xray-ov-card ${isOver ? 'over' : ''}">
                                                    <div class="dj-xray-ov-top">
                                                        <span class="dj-xray-ov-name">${esc(s.sectorName)} <small class="dj-muted">(${s.count}종목${s.isOverlap ? ' 중복' : ''})</small></span>
                                                        <span class="dj-xray-ov-pct ${isOver ? 'over' : ''}">${s.exposurePct.toFixed(1)}%${isOver ? ' ⚠️ 한도 초과' : ''}</span>
                                                    </div>
                                                    <div class="dj-xray-ov-bar"><div class="dj-xray-ov-fill ${isOver ? 'over' : ''}" style="width:${barW.toFixed(1)}%;"></div></div>
                                                    <div class="dj-xray-ov-chips">
                                                        ${s.members.map(m => `<span class="dj-xray-ov-chip">${esc(m.name)} <b>${m.weightPct.toFixed(1)}%</b></span>`).join('')}
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                ` : ''}
                                ${overCapCount > 0 ? `
                                    <div class="dj-warn-banner" style="margin-top:8px;">
                                        ⚠️ <strong>숨은 테마·섹터 집중 주의:</strong> 서로 다른 종목처럼 보여도 동일 테마 또는 미국 섹터에 합산 비중 ${capPct}% 초과 노출된 구간이 관찰됩니다. 동반 조정 시 낙폭이 확대될 수 있어 비중 분산을 점검해보세요.
                                    </div>
                                ` : ''}
                            `}
                        </div>
                    `;
                })()}

                <div class="dj-panel">
                    <div class="dj-panel-title">
                        <span>🧩 종목 간 상관계수 히트맵 (Correlation Matrix)</span>
                        <span class="dj-suite-badge">유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일</span>
                    </div>
                    <div class="dj-table-wrap">
                        <table class="dj-table">
                            <thead>
                                <tr>
                                    <th>종목</th>
                                    ${res.normH.map(h => `<th style="text-align:center;">${esc(h.name)}</th>`).join('')}
                                </tr>
                            </thead>
                            <tbody>
                                ${res.normH.map((rowH, i) => `
                                    <tr>
                                        <td style="font-weight:800;">${esc(rowH.name)} <span style="font-size:11px; color:var(--text-muted);">${esc(rowH.code)}</span></td>
                                        ${res.corrMatrix[i].map((val, j) => `
                                            <td class="dj-corr-cell" style="${corrBg(val, i === j)}">${val === null || !Number.isFinite(val) ? 'N/A' : val.toFixed(2)}</td>
                                        `).join('')}
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    ${!hasValidCorr ? `
                        <div class="dj-warn-banner">
                            ℹ️ <strong>계산 불가 (단일 종목 / 유효 표본 부족):</strong>
                            유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일 — 상관계수 진단을 위해서는 최소 2개 이상의 종목과 6거래일 이상의 공통 거래일(비제로 분산)이 필요합니다.
                        </div>
                    ` : (res.highPairs.length > 0 ? `
                        <div class="dj-warn-banner">
                            ⚠️ <strong>고상관 동조화 경보 (r ≥ 0.72):</strong>
                            ${res.highPairs.slice(0, 3).map(p => `${esc(p.a)}–${esc(p.b)} (r=${p.r.toFixed(2)})`).join(', ')}
                            구간은 하락장에서 동시에 낙폭이 확대될 가능성이 높습니다. 저상관 자산(채권·금·타 섹터) 혼합을 검토해보세요.
                            <span style="opacity:0.85;">(유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일)</span>
                        </div>
                    ` : `
                        <div class="dj-ok-banner">
                            ✅ <strong>분산 상태 양호:</strong> 상관계수 0.72 이상인 과도한 중복 종목 쌍이 발견되지 않았습니다.
                            <span style="opacity:0.85;">(유효 종목쌍 ${validPairsCnt}쌍 · 공통 거래일 ${corrCommonCnt}일)</span>
                        </div>
                    `)}
                </div>

                <div class="dj-panel">
                    <div class="dj-panel-title">📋 종목별 성과 기여도 & 개별 변동성</div>
                    <div class="dj-table-wrap">
                        <table class="dj-table">
                            <thead>
                                <tr>
                                    <th>종목</th>
                                    <th class="right">비중</th>
                                    <th class="right">기간 수익률</th>
                                    <th class="right">개별 MDD</th>
                                    <th class="right">연율화 변동성</th>
                                    <th class="right">수익 기여도</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${res.assetStats.map(a => `
                                    <tr>
                                        <td style="font-weight:700;">${esc(a.name)} <span style="color:var(--text-muted); font-size:11px;">${esc(a.code)}</span></td>
                                        <td class="right">${a.weightPct.toFixed(1)}%</td>
                                        <td class="right ${a.totRet >= 0 ? 'dj-pos' : 'dj-neg'}" style="font-weight:800;">${fmtPct(a.totRet)}</td>
                                        <td class="right dj-neg">${a.mdd.toFixed(2)}%</td>
                                        <td class="right">${a.vol.toFixed(1)}%</td>
                                        <td class="right ${a.contrib >= 0 ? 'dj-em' : 'dj-neg'}" style="font-weight:800;">${fmtPct(a.contrib)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            ` : `
                <div class="dj-panel dj-muted" style="text-align:center; padding:32px 16px;">
                    위에서 프리셋을 선택하거나 보유 종목(한글 종목명·티커 모두 지원)과 비중을 입력한 뒤 <strong>[🚀 포트폴리오 X-Ray 분석 실행]</strong>을 누르면 실제 일봉으로 수익률 곡선과 상관계수 히트맵을 즉시 계산합니다.
                </div>
            `}
        `;

        // 이벤트 바인딩 ([v150 P1-20 / v160 P1-20] Clear stale compareSession, blViews & allocMode on preset switch)
        targetEl.querySelectorAll('[data-xray-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                xrayState.compareSession = null;
                xrayState.blViews = {};
                xrayState.allocMode = 'current';
                const p = btn.getAttribute('data-xray-preset');
                if (p === 'watchlist_val') {
                    try {
                        const rawWl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                        const fx = getLiveUsdKrw();
                        const held = (Array.isArray(rawWl) ? rawWl : [])
                            .map(w => {
                                const px = Number(w.lastPrice || w.avgPrice || 0);
                                const qty = Number(w.qty || 0);
                                const isUs = isUsStockSafe(w);
                                return { code: String(w.code || '').toUpperCase(), name: w.name || w.code, valKrw: px * qty * (isUs ? fx : 1) };
                            })
                            .filter(x => x.code && x.valKrw > 0)
                            .slice(0, 8);
                        if (held.length >= 2) {
                            const sumVal = held.reduce((s, x) => s + x.valKrw, 0);
                            const mapped = held.map(x => ({
                                code: x.code,
                                name: x.name,
                                valKrw: x.valKrw,
                                weight: Math.max(1, Math.round((x.valKrw / sumVal) * 100))
                            }));
                            const wSum = mapped.reduce((s, x) => s + x.weight, 0);
                            if (wSum !== 100) {
                                let maxIdx = 0;
                                for (let i = 1; i < mapped.length; i++) {
                                    if (mapped[i].valKrw > mapped[maxIdx].valKrw) maxIdx = i;
                                }
                                mapped[maxIdx].weight = Math.max(1, mapped[maxIdx].weight + (100 - wSum));
                            }
                            xrayState.holdings = mapped.map(({ code, name, weight }) => ({ code, name, weight }));
                            xrayState.error = '';
                        } else {
                            xrayState.error = '워치리스트에 수량과 단가가 입력된 보유 종목이 2개 이상 있어야 실보유 평가비중으로 불러올 수 있습니다.';
                        }
                    } catch (e) {
                        xrayState.error = '워치리스트 평가비중을 불러오는 중 오류가 발생했습니다.';
                    }
                } else if (p === 'watchlist') {
                    const wl = readUserWatchlist().slice(0, 6);
                    if (wl.length >= 2) {
                        const eq = Math.floor(100 / wl.length);
                        xrayState.holdings = wl.map((w, i) => ({
                            code: w.code,
                            name: w.name,
                            weight: i === 0 ? (100 - eq * (wl.length - 1)) : eq
                        }));
                        xrayState.error = '';
                    } else {
                        xrayState.error = '워치리스트에 2종목 이상 등록되어 있어야 불러올 수 있습니다. 기본 프리셋을 사용해보세요.';
                    }
                } else if (XRAY_PRESETS[p]) {
                    xrayState.holdings = XRAY_PRESETS[p].map(x => ({ ...x }));
                    xrayState.error = '';
                }
                renderPortfolioXRay(targetEl);
            });
        });

        targetEl.querySelectorAll('[data-xr-field]').forEach(inp => {
            inp.addEventListener('input', () => {
                const idx = Number(inp.getAttribute('data-xr-idx'));
                const field = inp.getAttribute('data-xr-field');
                if (xrayState.holdings[idx]) {
                    xrayState.holdings[idx][field] = field === 'weight' ? Number(inp.value) : inp.value.trim();
                    saveXRayState(true);
                    if (field === 'weight') {
                        const sum = xrayState.holdings.reduce((s, h) => s + (Number(h.weight) || 0), 0);
                        const sumEl = targetEl.querySelector('#dj-xr-weight-sum');
                        if (sumEl) {
                            sumEl.textContent = `현재 비중 합계: ${sum.toFixed(0)}%`;
                            sumEl.className = Math.abs(sum - 100) < 0.1 ? 'dj-xray-weight-ok' : 'dj-xray-weight-warn';
                        }
                    }
                }
            });
        });

        targetEl.querySelectorAll('[data-xr-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (xrayState.holdings.length <= 1) return;
                xrayState.holdings.splice(Number(btn.getAttribute('data-xr-del')), 1);
                saveXRayState(true);
                renderPortfolioXRay(targetEl);
            });
        });

        const addBtn = targetEl.querySelector('#dj-xr-add');
        if (addBtn) {
            addBtn.addEventListener('click', () => {
                if (xrayState.holdings.length < 8) {
                    xrayState.holdings.push({ code: '', name: '', weight: 10 });
                    saveXRayState(true);
                    renderPortfolioXRay(targetEl);
                }
            });
        }

        const normBtn = targetEl.querySelector('#dj-xr-norm');
        if (normBtn) {
            normBtn.addEventListener('click', () => {
                const n = xrayState.holdings.length;
                const eq = Math.floor(100 / n);
                xrayState.holdings.forEach((h, i) => { h.weight = i === 0 ? (100 - eq * (n - 1)) : eq; });
                saveXRayState(true);
                renderPortfolioXRay(targetEl);
            });
        }

        const bindSel = (id, key, isNum) => {
            const el = targetEl.querySelector(id);
            if (el) el.addEventListener('change', () => {
                xrayState[key] = isNum ? Number(el.value) : el.value;
                saveXRayState(true);
                if (key === 'initialMan' && xrayState.result) {
                    renderPortfolioXRay(targetEl);
                }
            });
        };
        bindSel('#dj-xr-days', 'days', true);
        bindSel('#dj-xr-init', 'initialMan', true);
        bindSel('#dj-xr-dca', 'monthlyMan', true);
        bindSel('#dj-xr-rebal', 'rebalance', false);
        bindSel('#dj-xr-bench', 'benchmark', false);

        targetEl.querySelectorAll('[data-xr-fxmode]').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-xr-fxmode') === 'hedged' ? 'hedged' : 'exposed';
                if (xrayState.fxMode === mode) return;
                xrayState.fxMode = mode;
                saveXRayState(false);
                const hadResult = !!xrayState.result;
                renderPortfolioXRay(targetEl);
                if (hadResult && !xrayState.loading) {
                    const runBtnNow = targetEl.querySelector('#dj-xr-run');
                    if (runBtnNow) runBtnNow.click();
                }
            });
        });

        const xrFeeChk = targetEl.querySelector('#dj-xray-fee-toggle');
        if (xrFeeChk) {
            xrFeeChk.addEventListener('change', () => {
                xrayState.includeFees = !!xrFeeChk.checked;
                saveXRayState(false);
                if (xrayState.result && !xrayState.loading) {
                    const runBtnNow = targetEl.querySelector('#dj-xr-run');
                    if (runBtnNow) runBtnNow.click();
                }
            });
        }

        const xrCapSel = targetEl.querySelector('#dj-xray-theme-cap-sel');
        if (xrCapSel) {
            xrCapSel.addEventListener('change', () => {
                const v = Number(xrCapSel.value);
                if ([30, 40, 50, 60].includes(v)) {
                    try { localStorage.setItem('dajavata_theme_cap_v1', String(v)); } catch (e) {}
                    try {
                        window.dispatchEvent(new CustomEvent('dajavata:theme-cap-updated', { detail: { cap: v, source: 'xray' } }));
                    } catch (e) {}
                    renderPortfolioXRay(targetEl);
                }
            });
        }
        if (window._djActiveThemeCapSyncHandler) {
            window.removeEventListener('dajavata:theme-cap-updated', window._djActiveThemeCapSyncHandler);
        }
        const onThemeCapSync = (ev) => {
            if (ev && ev.detail && ev.detail.source === 'xray') return;
            if (!document.body.contains(targetEl)) {
                window.removeEventListener('dajavata:theme-cap-updated', onThemeCapSync);
                return;
            }
            if (xrayState.result) {
                renderPortfolioXRay(targetEl);
            }
        };
        window._djActiveThemeCapSyncHandler = onThemeCapSync;
        window.addEventListener('dajavata:theme-cap-updated', onThemeCapSync);

        const xrCommitBtn = targetEl.querySelector('#dj-xr-compare-commit');
        if (xrCommitBtn) {
            xrCommitBtn.addEventListener('click', () => {
                xrayState.compareSession = null;
                saveXRayState(true);
                renderPortfolioXRay(targetEl);
                if (typeof window.showToast === 'function') window.showToast('💾 비교 구성을 내 포트폴리오로 저장했습니다.');
            });
        }
        const xrRevertBtn = targetEl.querySelector('#dj-xr-compare-revert');
        if (xrRevertBtn) {
            xrRevertBtn.addEventListener('click', () => {
                const bak = xrayState.compareSession && xrayState.compareSession.savedBackup;
                xrayState.compareSession = null;
                if (bak && Array.isArray(bak.holdings)) {
                    xrayState.holdings = bak.holdings.map(h => ({ ...h }));
                    xrayState.userEdited = !!bak.userEdited;
                    if (bak.days != null) xrayState.days = bak.days;
                    if (bak.initialMan != null) xrayState.initialMan = bak.initialMan;
                    if (bak.monthlyMan != null) xrayState.monthlyMan = bak.monthlyMan;
                    if (bak.rebalance != null) xrayState.rebalance = bak.rebalance;
                    if (bak.benchmark != null) xrayState.benchmark = bak.benchmark;
                    if (bak.fxMode != null) xrayState.fxMode = bak.fxMode;
                } else {
                    syncXRayFromStorage(true);
                }
                xrayState.blViews = {};
                xrayState.allocMode = 'current';
                xrayState.result = null;
                xrayState.error = '';
                renderPortfolioXRay(targetEl);
                if (typeof window.showToast === 'function') window.showToast('↩️ 기존 보유 포트폴리오 및 설정으로 안전하게 복귀했습니다.');
            });
        }

        const xrSnapBtn = targetEl.querySelector('#dj-xr-snapshot');
        if (xrSnapBtn && xrayState.result) {
            xrSnapBtn.addEventListener('click', () => openSnapshotModal('xray', { result: xrayState.result }));
        }

        // [v154 Track A] Non-destructive Optimizer Apply -> enters compareSession preserving savedBackup & baselineKpis
        targetEl.querySelectorAll('[data-xr-apply-opt]').forEach(btn => {
            btn.addEventListener('click', () => {
                const methodId = btn.getAttribute('data-xr-apply-opt');
                const opt = xrayState.result && xrayState.result.optWeights;
                const picked = opt && Array.isArray(opt.methods) ? opt.methods.find(m => m.id === methodId) : null;
                if (!picked || !xrayState.result || !Array.isArray(xrayState.result.normH)) return;
                if (!xrayState.compareSession) {
                    xrayState.baselineKpis = {
                        cagr: xrayState.result.cagr,
                        maxDD: xrayState.result.maxDD,
                        sharpe: xrayState.result.arithSharpe || xrayState.result.sharpe || 0
                    };
                    xrayState.compareSession = {
                        label: `퀀트 최적화 (${picked.label})`,
                        savedBackup: {
                            holdings: xrayState.holdings.map(h => ({ ...h })),
                            userEdited: !!xrayState.userEdited,
                            days: xrayState.days,
                            initialMan: xrayState.initialMan,
                            monthlyMan: xrayState.monthlyMan,
                            rebalance: xrayState.rebalance,
                            benchmark: xrayState.benchmark,
                            fxMode: xrayState.fxMode
                        }
                    };
                } else {
                    xrayState.compareSession.label = `퀀트 최적화 (${picked.label})`;
                }
                xrayState.holdings = xrayState.result.normH.map((h, i) => ({
                    code: h.code,
                    name: h.name,
                    weight: picked.weights[i]
                }));
                xrayState.error = '';
                renderPortfolioXRay(targetEl);
                const runNow = targetEl.querySelector('#dj-xr-run');
                if (runNow && !xrayState.loading) runNow.click();
            });
        });

        // [v158 A-03] Black-Litterman View Cycle & Apply + DiscreteAllocation Mode Switch
        targetEl.querySelectorAll('[data-xr-bl-view]').forEach(btn => {
            btn.addEventListener('click', () => {
                const code = btn.getAttribute('data-xr-bl-view');
                if (!xrayState.blViews) xrayState.blViews = {};
                const cur = Number(xrayState.blViews[code] || 0);
                // Cycle: 0 (중립) -> +1 (강세 +10%) -> -1 (약세 -10%) -> 0
                xrayState.blViews[code] = cur === 0 ? 1 : (cur === 1 ? -1 : 0);
                xrayState.allocMode = 'bl';
                renderPortfolioXRay(targetEl);
            });
        });

        targetEl.querySelectorAll('[data-xr-alloc-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                xrayState.allocMode = btn.getAttribute('data-xr-alloc-mode') || 'current';
                renderPortfolioXRay(targetEl);
            });
        });

        // [v166 U-07 / v167 P2-07] Interactive Efficient Frontier SVG markers -> switch DiscreteAllocation mode, scroll & restore keyboard focus
        targetEl.querySelectorAll('[data-xr-frontier-mode]').forEach(node => {
            const activateMode = (fromKeyboard) => {
                const nextMode = node.getAttribute('data-xr-frontier-mode') || 'current';
                xrayState.allocMode = nextMode;
                renderPortfolioXRay(targetEl);
                const discBox = targetEl.querySelector('#dj-xr-discrete-box');
                if (discBox && typeof discBox.scrollIntoView === 'function') {
                    try { discBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
                }
                if (fromKeyboard) {
                    const targetBtn = targetEl.querySelector(`#dj-xr-discrete-box [data-xr-alloc-mode="${nextMode}"]`);
                    if (targetBtn && typeof targetBtn.focus === 'function') {
                        try { targetBtn.focus(); } catch (e) {}
                    }
                }
            };
            node.addEventListener('click', () => activateMode(false));
            node.addEventListener('keydown', (ke) => {
                if (ke.key === 'Enter' || ke.key === ' ') {
                    ke.preventDefault();
                    activateMode(true);
                }
            });
        });

        const copyRebalBtn = targetEl.querySelector('#dj-xr-copy-rebal');
        if (copyRebalBtn) {
            copyRebalBtn.addEventListener('click', async () => {
                const rows = Array.from(targetEl.querySelectorAll('#dj-xr-discrete-box > .dj-table-wrap tbody tr')).map(tr => {
                    const tds = tr.querySelectorAll('td');
                    return tds.length >= 6 ? `- ${tds[0].textContent.trim()} | 목표 ${tds[3].textContent.trim()} | 리밸런싱: ${tds[4].textContent.trim()} (${tds[5].textContent.trim()})` : '';
                }).filter(Boolean);
                const txt = `[DAJAVATA X-Ray 리밸런싱 주문표 (${xrayState.allocMode || 'current'})]\n` + rows.join('\n');
                let ok = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        await navigator.clipboard.writeText(txt);
                        ok = true;
                    }
                } catch (e) { ok = false; }
                copyRebalBtn.textContent = ok ? '✅ 복사됨' : '⚠️ 복사 권한 확인';
                setTimeout(() => { copyRebalBtn.textContent = '📋 주문표 복사'; }, 1600);
            });
        }

        const syncCapBtn = targetEl.querySelector('#dj-xr-sync-tr-cap');
        if (syncCapBtn) {
            syncCapBtn.addEventListener('click', () => {
                try {
                    const tdb = JSON.parse(localStorage.getItem(TRADER_DB_KEY) || '{}');
                    const bal = Number(tdb && tdb.profile && tdb.profile.accountBalance);
                    if (Number.isFinite(bal) && bal >= 100000) {
                        xrayState.initialMan = Math.round(bal / 10000);
                        saveXRayState(true);
                        renderPortfolioXRay(targetEl);
                    } else {
                        alert('트레이더 룸 계좌 설정에 유효한 원화 예수금(10만 원 이상)이 없습니다.');
                    }
                } catch (e) {}
            });
        }
        const syncWlPosBtn = targetEl.querySelector('#dj-xr-sync-wl-pos');
        if (syncWlPosBtn) {
            syncWlPosBtn.addEventListener('click', () => {
                try {
                    const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                    const fxNow = getLiveUsdKrw();
                    const held = (Array.isArray(wl) ? wl : []).map(it => {
                        const code = String(it && it.code || '').trim().toUpperCase();
                        const qty = Number(it && (it.qty ?? it.shares ?? 0));
                        const px = Number(it && (it.lastPrice ?? it.price ?? it.avgPrice ?? 0));
                        if (!code || !(qty > 0) || !(px > 0)) return null;
                        const isUs = typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(code) : (!/^\d{6}$/.test(code) && !code.startsWith('KRW-'));
                        const valKrw = qty * px * (isUs ? fxNow : 1);
                        return { code, name: String(it.name || code), valKrw };
                    }).filter(Boolean);
                    if (held.length < 2) {
                        alert('워치리스트에 보유 수량(qty > 0)과 가격이 입력된 종목이 최소 2개 이상 필요합니다.');
                        return;
                    }
                    const topHeld = held.sort((a, b) => b.valKrw - a.valKrw).slice(0, 10);
                    const totalKrw = topHeld.reduce((s, x) => s + x.valKrw, 0);
                    if (!(totalKrw > 0)) return;
                    // [v242 S34] Reuse largest-remainder normalizeWeightsTo100 so weights strictly sum to 100%
                    const newHoldings = normalizeWeightsTo100(topHeld.map(x => ({
                        code: x.code,
                        name: x.name,
                        weight: (x.valKrw / totalKrw) * 100
                    })));
                    xrayState.holdings = newHoldings;
                    xrayState.initialMan = Math.max(10, Math.round(totalKrw / 10000));
                    saveXRayState(true);
                    renderPortfolioXRay(targetEl);
                } catch (e) {}
            });
        }

        const copyBasisBtn = targetEl.querySelector('#dj-xr-copy-basis');
        if (copyBasisBtn) {
            copyBasisBtn.addEventListener('click', async () => {
                const rows = Array.from(targetEl.querySelectorAll('#dj-xr-rebal-basis tbody tr')).map(tr => {
                    const tds = tr.querySelectorAll('td');
                    return tds.length >= 6 ? `- ${tds[0].textContent.trim()} | ${tds[1].textContent.trim()} | ${tds[2].textContent.trim()} | 목표 ${tds[3].textContent.trim()} / 실투입 ${tds[4].textContent.trim()} / 잔액 ${tds[5].textContent.trim()}` : '';
                }).filter(Boolean);
                const txt = `[DAJAVATA X-Ray 리밸런싱 산출 근거표 (${xrayState.allocMode || 'current'})]\n` + rows.join('\n');
                let ok = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        await navigator.clipboard.writeText(txt);
                        ok = true;
                    }
                } catch (e) { ok = false; }
                copyBasisBtn.textContent = ok ? '✅ 복사됨' : '⚠️ 복사 권한 확인';
                setTimeout(() => { copyBasisBtn.textContent = '📋 근거표 복사'; }, 1600);
            });
        }

        const applyBlBtn = targetEl.querySelector('#dj-xr-apply-bl');
        if (applyBlBtn && xrayState.result && xrayState.result.optWeights) {
            applyBlBtn.addEventListener('click', () => {
                const blRes = computeBlackLittermanWeights(xrayState.result.normH, xrayState.result.optWeights.cov, xrayState.blViews || {});
                if (!blRes) return;
                if (!xrayState.compareSession) {
                    xrayState.baselineKpis = {
                        cagr: xrayState.result.cagr,
                        maxDD: xrayState.result.maxDD,
                        sharpe: xrayState.result.arithSharpe || xrayState.result.sharpe || 0
                    };
                    xrayState.compareSession = {
                        label: `Black-Litterman 전망 (${blRes.viewCount}건 반영)`,
                        savedBackup: {
                            holdings: xrayState.holdings.map(h => ({ ...h })),
                            userEdited: !!xrayState.userEdited,
                            days: xrayState.days,
                            initialMan: xrayState.initialMan,
                            monthlyMan: xrayState.monthlyMan,
                            rebalance: xrayState.rebalance,
                            benchmark: xrayState.benchmark,
                            fxMode: xrayState.fxMode
                        }
                    };
                } else {
                    xrayState.compareSession.label = `Black-Litterman 전망 (${blRes.viewCount}건 반영)`;
                }
                xrayState.holdings = xrayState.result.normH.map((h, i) => ({
                    code: h.code,
                    name: h.name,
                    weight: blRes.weights[i]
                }));
                // [v160 P1-20] Reset blViews after applying BL weights to avoid compounding +10%/-10% on re-render
                xrayState.blViews = {};
                xrayState.allocMode = 'current';
                xrayState.error = '';
                renderPortfolioXRay(targetEl);
                const runNow = targetEl.querySelector('#dj-xr-run');
                if (runNow && !xrayState.loading) runNow.click();
            });
        }

        const runBtn = targetEl.querySelector('#dj-xr-run');
        if (runBtn) {
            runBtn.addEventListener('click', async () => {
                // 한글 종목명 매핑 전 전종목 풀(window.allStocks) 미로드 시 선행 로드
                if ((!Array.isArray(window.allStocks) || window.allStocks.length < 50) && typeof window.loadAllStocks === 'function') {
                    try { await window.loadAllStocks(); } catch (e) {}
                }
                // 한글 종목명 입력 시 자동 코드/티커 변환 + 동일 종목 중복 입력 비중 합산 병합
                const mergedMap = new Map();
                let mergedDupCount = 0;
                xrayState.holdings.forEach(h => {
                    const raw = String(h.code || '').trim();
                    if (!raw) return;
                    const resolved = resolveWatchItem(raw);
                    const normCode = (resolved && resolved.code ? resolved.code : raw).toUpperCase();
                    const normName = String(h.name || (resolved && resolved.name) || normCode).trim();
                    const w = Number(h.weight) || 0;
                    if (mergedMap.has(normCode)) {
                        const prev = mergedMap.get(normCode);
                        prev.weight = Number((prev.weight + w).toFixed(2));
                        mergedDupCount += 1;
                    } else {
                        mergedMap.set(normCode, { code: normCode, name: normName, weight: w });
                    }
                });
                const clean = Array.from(mergedMap.values()).filter(h => h.code && h.weight > 0);
                if (mergedDupCount > 0 && clean.length > 0) {
                    xrayState.holdings = clean.map(h => ({ ...h }));
                }
                saveXRayState(false);
                if (clean.length < 1) {
                    xrayState.error = '최소 1개 이상의 유효한 종목코드와 비중을 입력하세요.';
                    renderPortfolioXRay(targetEl);
                    return;
                }
                xrayState.loading = true;
                xrayState.error = '';
                renderPortfolioXRay(targetEl);
                try {
                    const codes = Array.from(new Set([...clean.map(h => h.code), xrayState.benchmark]));
                    const needsFxSeries = (xrayState.fxMode !== 'hedged') && (clean.some(h => isUsStockSafe(h.code)) || isUsStockSafe(xrayState.benchmark));
                    const [fetched, fxRows] = await Promise.all([
                        Promise.all(codes.map(c => fetchDailyCloses(c).then(rows => [c, rows]))),
                        needsFxSeries ? fetchDailyCloses('KRW=X').catch(() => null) : Promise.resolve(null),
                    ]);
                    const map = {};
                    fetched.forEach(([c, rows]) => { if (rows) map[c] = rows; });
                    xrayState.result = runBacktestMath(map, clean, map[xrayState.benchmark] || null, xrayState, fxRows);
                    // [v150 U-06] Cache baseline KPIs whenever non-compare run finishes for instant A/B delta comparison
                    if (!xrayState.compareSession && xrayState.result && Number.isFinite(xrayState.result.cagr)) {
                        xrayState.baselineKpis = {
                            cagr: xrayState.result.cagr,
                            maxDD: xrayState.result.maxDD,
                            sharpe: xrayState.result.arithSharpe || 0
                        };
                    }
                } catch (err) {
                    xrayState.error = `분석 오류: ${err && err.message ? err.message : '시세 조회에 실패했습니다.'}`;
                } finally {
                    xrayState.loading = false;
                    renderPortfolioXRay(targetEl);
                }
            });
        }
    }

    function attachAnalyticsXRayTabs(workspace) {
        if (!workspace || workspace.querySelector('#dj-analytics-tabs')) return;
        const originalNodes = Array.from(workspace.childNodes);
        const origWrap = document.createElement('div');
        origWrap.id = 'dj-analytics-orig-pane';
        originalNodes.forEach(n => origWrap.appendChild(n));

        const xrayWrap = document.createElement('div');
        xrayWrap.id = 'dj-analytics-xray-pane';
        xrayWrap.style.display = 'none';

        const tabBar = document.createElement('div');
        tabBar.id = 'dj-analytics-tabs';
        tabBar.className = 'dj-suite-tabs';
        tabBar.innerHTML = `
            <button type="button" class="dj-suite-tab-btn active" data-atab="journal">📊 매매일지 성과 분석</button>
            <button type="button" class="dj-suite-tab-btn" data-atab="xray">🧬 포트폴리오 X-Ray (백테스트 · 상관계수) <span class="dj-suite-badge">NEW</span></button>
        `;

        workspace.innerHTML = '';
        workspace.appendChild(tabBar);
        workspace.appendChild(origWrap);
        workspace.appendChild(xrayWrap);

        const activate = (tab, pushUrl = true) => {
            tabBar.querySelectorAll('.dj-suite-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-atab') === tab));
            origWrap.style.display = tab === 'journal' ? '' : 'none';
            xrayWrap.style.display = tab === 'xray' ? '' : 'none';
            if (pushUrl) {
                try {
                    const u = new URL(window.location.href);
                    if (tab === 'xray') u.searchParams.set('sub', 'xray');
                    else u.searchParams.delete('sub');
                    window.history.replaceState(window.history.state || {}, '', u.toString());
                } catch (e) {}
            }
            if (tab === 'xray') {
                if (typeof window.dajavataUpdateSeoMeta === 'function') {
                    window.dajavataUpdateSeoMeta('포트폴리오 X-Ray · 백테스트 & 상관계수', '다자바타 포트폴리오 X-Ray 상관관계·MDD·환헤지 시뮬레이션');
                }
                const changed = syncXRayFromStorage(false);
                if (!xrayWrap.dataset.rendered || changed) {
                    xrayWrap.dataset.rendered = '1';
                    renderPortfolioXRay(xrayWrap);
                }
            } else if (pushUrl && typeof window.dajavataUpdateSeoMeta === 'function') {
                window.dajavataUpdateSeoMeta('매매일지 성과 분석 · R-곡선', '다자바타 매매일지 R-배수 성과 및 전략 분석');
            }
        };

        tabBar.querySelectorAll('.dj-suite-tab-btn').forEach(b => {
            b.addEventListener('click', () => activate(b.getAttribute('data-atab'), true));
        });

        try {
            const sp = new URLSearchParams(window.location.search);
            if (sp.get('sub') === 'xray') activate('xray', false);
        } catch (e) {}
    }

    // =========================================================================
    // FEATURE 3: 원클릭 브리핑·차트 스냅샷 카드 스튜디오 (1200 x 630 PNG)
    // =========================================================================
    function drawRoundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    function fitCanvasEllipsis(ctx, text, maxW) {
        const str = String(text || '');
        if (!str || ctx.measureText(str).width <= maxW) return str;
        let out = str;
        while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
            out = out.slice(0, -1);
        }
        return `${out}…`;
    }

    function drawCardBaseFrame(ctx, W, H, badgeText, titleText, subText) {
        const isLight = !!(document.body && document.body.classList.contains('light-theme'));
        const isOled = !isLight && !!(document.body && document.body.classList.contains('oled-black-theme'));
        if (isLight) {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(0, 0, W, H);
        } else if (isOled) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, W, H);
        } else {
            const bg = ctx.createLinearGradient(0, 0, W, H);
            bg.addColorStop(0, '#070d1a');
            bg.addColorStop(1, '#111c33');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);
        }

        // 상단 악센트 바
        const acc = ctx.createLinearGradient(0, 0, W, 0);
        acc.addColorStop(0, '#3b82f6');
        acc.addColorStop(0.5, '#06b6d4');
        acc.addColorStop(1, '#10b981');
        ctx.fillStyle = acc;
        ctx.fillRect(0, 0, W, 6);

        // 테두리 프레임
        drawRoundRect(ctx, 20, 22, W - 40, H - 44, 18);
        ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.45)' : 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // 브랜드 뱃지
        drawRoundRect(ctx, 44, 42, 178, 30, 8);
        ctx.fillStyle = isLight ? 'rgba(2, 132, 199, 0.12)' : 'rgba(56, 189, 248, 0.16)';
        ctx.fill();
        ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
        ctx.font = '800 13px Pretendard, "Malgun Gothic", sans-serif';
        ctx.fillText(badgeText, 56, 62, 156);

        // 제목
        ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
        ctx.font = '900 32px Pretendard, "Malgun Gothic", sans-serif';
        ctx.fillText(fitCanvasEllipsis(ctx, titleText, W - 88), 44, 114, W - 88);

        if (subText) {
            ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
            ctx.font = '600 16px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(fitCanvasEllipsis(ctx, subText, W - 88), 44, 144, W - 88);
        }

        // 하단 워터마크 푸터
        ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.35)' : 'rgba(148, 163, 184, 0.18)';
        ctx.beginPath();
        ctx.moveTo(44, H - 64);
        ctx.lineTo(W - 44, H - 64);
        ctx.stroke();

        const now = getKstNowParts();
        ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
        ctx.font = '900 16px Pretendard, "Malgun Gothic", sans-serif';
        ctx.fillText('DAJAVATA', 44, H - 36);
        ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
        ctx.font = '600 14px Pretendard, "Malgun Gothic", sans-serif';
        ctx.fillText('https://dajavata.com · 실시간 테마 수급 · AI 차트 스캐너 · 글로벌 퀀트', 142, H - 36);
        ctx.textAlign = 'right';
        ctx.fillText(`${now.ymd} ${now.hm} KST`, W - 44, H - 36);
        ctx.textAlign = 'left';
    }

    function renderSnapshotCanvas(mode, payload = {}) {
        const W = 1200, H = 630;
        const DPR = 2; // [v142 Track 3] 2x HiDPI Retina PNG (2400x1260)
        const canvas = document.createElement('canvas');
        canvas.width = W * DPR;
        canvas.height = H * DPR;
        const ctx = canvas.getContext('2d');
        ctx.scale(DPR, DPR);
        if (mode === 'analytics') {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const isOled = !isLight && !!(document.body && document.body.classList.contains('oled-black-theme'));
            const isFlip = !!(document.body && document.body.classList.contains('global-colors-theme'));
            if (isLight) {
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(0, 0, W, H);
            } else if (isOled) {
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, W, H);
            } else {
                const bgGrad = ctx.createLinearGradient(0, 0, W, H);
                bgGrad.addColorStop(0, '#070b14');
                bgGrad.addColorStop(0.55, '#0f172a');
                bgGrad.addColorStop(1, '#1e1b4b');
                ctx.fillStyle = bgGrad;
                ctx.fillRect(0, 0, W, H);
            }
            ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
            ctx.font = '800 18px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('DAJAVATA TRADER ROOM · R-ONLY PERFORMANCE REPORT (금액 비공개)', 44, 54);
            ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            ctx.font = '900 34px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(`월간 매매 성과 리포트 · ${getKstNowParts().ymd}`, 44, 102);

            const netR = Number(payload.netR || 0);
            const posClr = isFlip ? (isLight ? '#047857' : '#10b981') : (isLight ? '#be123c' : '#fb7185');
            const negClr = isFlip ? (isLight ? '#b91c1c' : '#ef4444') : (isLight ? '#0369a1' : '#38bdf8');
            const kpis = [
                { lbl: '누적 Net R', val: `${netR >= 0 ? '+' : ''}${netR.toFixed(2)} R`, clr: netR >= 0 ? posClr : negClr },
                { lbl: '승률 (Win Rate)', val: `${payload.winRate || 0}% (${payload.totalTrades || 0}건)`, clr: isLight ? '#0284c7' : '#38bdf8' },
                { lbl: '원칙 준수율', val: `${payload.complianceRate || 100}%`, clr: isLight ? '#7c3aed' : '#a78bfa' },
                { lbl: '기대값 / PF', val: `${payload.expectancy || '0.00'}R · PF ${payload.profitFactor || '0'}`, clr: isLight ? '#b45309' : '#fbbf24' }
            ];
            kpis.forEach((k, i) => {
                const cx = 44 + i * 282, cy = 132, cw = 266, ch = 122;
                drawRoundRect(ctx, cx, cy, cw, ch, 14);
                ctx.fillStyle = isLight ? '#ffffff' : (isOled ? '#0a0a0a' : 'rgba(30, 41, 59, 0.85)');
                ctx.fill();
                ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.25)';
                ctx.stroke();
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '700 15px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(k.lbl, cx + 18, cy + 36, 232);
                ctx.fillStyle = k.clr;
                const valStr = String(k.val || '');
                ctx.font = valStr.length > 12
                    ? '900 22px Pretendard, "Malgun Gothic", sans-serif'
                    : '900 28px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(valStr, cx + 18, cy + 88, 232);
            });

            // Mini R-Curve
            const rc = Array.isArray(payload.rCurve) && payload.rCurve.length >= 2 ? payload.rCurve : [0, netR];
            const gx = 44, gy = 282, gw = 1112, gh = 240;
            drawRoundRect(ctx, gx, gy, gw, gh, 16);
            ctx.fillStyle = isLight ? '#ffffff' : (isOled ? '#0a0a0a' : 'rgba(15, 23, 42, 0.85)');
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(56, 189, 248, 0.35)';
            ctx.stroke();
            const minR = Math.min(-1, ...rc), maxR = Math.max(1, ...rc);
            const xOf = (idx) => gx + 54 + (idx / Math.max(1, rc.length - 1)) * (gw - 88);
            const yOf = (v) => gy + 36 + (1 - (v - minR) / (maxR - minR || 1)) * (gh - 72);
            const y0 = yOf(0);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
            ctx.setLineDash([6, 4]);
            ctx.beginPath(); ctx.moveTo(gx + 40, y0); ctx.lineTo(gx + gw - 30, y0); ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            rc.forEach((v, i) => { const x = xOf(i), y = yOf(v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
            ctx.strokeStyle = netR >= 0 ? posClr : negClr;
            ctx.lineWidth = 4;
            ctx.stroke();
            ctx.fillStyle = isLight ? '#1e293b' : '#e2e8f0';
            ctx.font = '700 17px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(`🏆 최고 수익 셋업: ${payload.bestSetup || '데이터 축적 중'}   |   🔒 계좌 금액 미노출 R-Only 프라이버시 모드`, 44, 574, W - 88);
            ctx.fillStyle = isLight ? '#475569' : '#64748b';
            ctx.font = '600 14px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('https://dajavata.com · Local-First Zero-PII Quant Trading Desk', 44, 602);
            return { canvas, filename: `dajavata_ronly_report_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }
        return renderSnapshotCanvasCore(canvas, ctx, W, H, mode, payload);
    }

    function renderSnapshotCanvasCore(canvas, ctx, W, H, mode, payload = {}) {

        if (mode === 'scanner') {
            const st = (window.ChartScanner && typeof window.ChartScanner.getState === 'function')
                ? window.ChartScanner.getState()
                : {};
            const active = st.currentStock || st.selectedStock || {};
            const name = payload.name || active.name || (document.querySelector('#cs-stock-header .cs-sh-name, #cs-chart-title')?.textContent || 'DAJAVATA 차트').trim();
            const code = payload.code || active.code || st.selectedStockCode || '';
            const isUs = isUsStockSafe({ code, market: active.market, currency: active.currency });
        const isReplayC = !!(st.replayMode && Array.isArray(st.currentCandles) && st.currentCandles.length > 0);
        const isBlindC = isReplayC && document.body && document.body.classList.contains('tv2-replay-blind');
        const repLastBar = isReplayC ? st.currentCandles[st.currentCandles.length - 1] : null;
        const repPrevBar = (isReplayC && st.currentCandles.length >= 2) ? st.currentCandles[st.currentCandles.length - 2] : null;
        const rawPx = isReplayC && repLastBar ? Number(repLastBar.close || 0) : Number(active.price || 0);
        const rawChg = isReplayC
            ? ((repLastBar && repPrevBar && Number(repPrevBar.close) > 0)
                ? (((Number(repLastBar.close) - Number(repPrevBar.close)) / Number(repPrevBar.close)) * 100)
                : NaN)
            : (active.dailyChangeRate !== undefined ? Number(active.dailyChangeRate) : Number(active.changeRate || 0));
        const cardTitleName = isBlindC ? '🙈 블라인드 차트 훈련' : `${name} ${code ? `(${code})` : ''}`;
            const isKrCrypto = String(code || '').trim().toUpperCase().startsWith('KRW-');
            // [v178 B-23] Preserve sub-1000 KRW crypto decimals & sub-$1 US decimals on 2400x1260 Snapshot PNG card
            const fmtCardPx = (v) => {
                if (isUs) {
                    const dec = v < 1 ? 4 : 2;
                    return `$${v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
                }
                if (isKrCrypto && v < 1000) {
                    const dec = v < 0.1 ? 5 : (v < 10 ? 4 : 2);
                    return `${v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}원`;
                }
                return `${Math.round(v).toLocaleString('ko-KR')}원`;
            };
            const priceTxt = rawPx > 0
                ? fmtCardPx(rawPx)
                : (document.querySelector('#cs-stock-header .cs-sh-price, #cs-chart-price')?.textContent || '').trim();
            const chgTxt = Number.isFinite(rawChg)
                ? `(${rawChg >= 0 ? '+' : ''}${rawChg.toFixed(2)}%)`
                : (document.querySelector('#cs-stock-header .cs-sh-change, #cs-chart-change')?.textContent || '').trim();
            const dsMeta = st.currentDatasetMeta || {};
            const tfRaw = dsMeta.actualTf || st.activeTimeframe || st.timeframe || '1D';
            const tfLabelMap = { '1D': '일봉', '1W': '주봉', '1M': '월봉', '1Y': '년봉', '1h': '1시간봉', '2h': '2시간봉', '4h': '4시간봉', '8h': '8시간봉' };
            const baseTfTxt = tfLabelMap[tfRaw] || (tfRaw.endsWith('m') ? `${tfRaw.slice(0, -1)}분봉` : tfRaw);
            const tfTxt = dsMeta.isFallbackDaily && dsMeta.requestedTf
                ? `${baseTfTxt}(${dsMeta.requestedTf}→일봉 대체)`
                : baseTfTxt;
            const metaFeedBits = [];
            if (isReplayC) {
                const repDt = repLastBar
                    ? (typeof repLastBar.time === 'string' ? repLastBar.time.slice(0, 10) : (typeof repLastBar.time === 'number' ? new Date((repLastBar.time > 1e12 ? repLastBar.time : repLastBar.time * 1000) + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' KST' : ''))
                    : '';
                metaFeedBits.push(isBlindC ? '🙈 블라인드 리플레이 기준' : `⏯ 리플레이 커서 ${repDt || '-'}`);
            } else {
                if (dsMeta.provider) metaFeedBits.push(dsMeta.provider);
                if (dsMeta.lastBarKst) metaFeedBits.push(`마지막 봉 ${dsMeta.lastBarKst}`);
            }
            const feedSuffix = metaFeedBits.length ? `  ·  ${metaFeedBits.join(' · ')}` : '';
            const qlSt = (window.ChartQuantLab && typeof window.ChartQuantLab.getState === 'function') ? window.ChartQuantLab.getState() : {};
            const qlTags = [
                qlSt.showAvwap && 'AVWAP',
                qlSt.showMl && '로렌츠ML', qlSt.showCipher && '사이퍼B', qlSt.showMdiv && '10종다이버',
                qlSt.showAtrend && '알파트렌드', qlSt.showNw && '커널밴드',
                qlSt.showVcp && 'VCP', qlSt.showOneil && 'FTD', qlSt.showStockbee && 'MB·EP',
                qlSt.showAutoFib && '피보나치', qlSt.showVolSr && '볼륨S/R', qlSt.showSmc && 'SMC',
                qlSt.showKlc && '키레벨', qlSt.showMtf && 'MTF', qlSt.showAcp && '오토패턴',
                qlSt.showTop5 && '슈퍼트렌드', qlSt.showClassic && '클래식팩',
            ].filter(Boolean);
            const qlStr = qlTags.length ? `  ·  활성: ${qlTags.slice(0, 4).join('·')}${qlTags.length > 4 ? ` 외 ${qlTags.length - 4}` : ''}` : '';

            drawCardBaseFrame(ctx, W, H, 'AI CHART SCANNER', cardTitleName, `${priceTxt} ${chgTxt}  ·  ${tfTxt}${qlStr}${feedSuffix}`.trim());

            // 차트 영역 배경
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const bx = 44, by = 164, bw = W - 88, bh = 382;
            drawRoundRect(ctx, bx, by, bw, bh, 12);
            ctx.fillStyle = isLight ? '#ffffff' : '#091020';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.2)';
            ctx.stroke();

            // #cs-chart-wrapper 안의 모든 캔버스를 비율 유지(contain)로 중앙 합성하여 모바일 가로 왜곡 방지
            const wrap = document.getElementById('cs-chart-wrapper');
            const canvases = wrap ? Array.from(wrap.querySelectorAll('canvas')).filter(c => c.width > 10 && c.height > 10) : [];
            if (canvases.length > 0) {
                ctx.save();
                drawRoundRect(ctx, bx + 2, by + 2, bw - 4, bh - 4, 10);
                ctx.clip();
                const wrapRect = wrap.getBoundingClientRect();
                const pad = 4;
                const availW = bw - pad * 2;
                const availH = bh - pad * 2;
                const wrapW = Math.max(1, wrapRect.width);
                const wrapH = Math.max(1, wrapRect.height);
                const scale = Math.min(availW / wrapW, availH / wrapH);
                const offX = bx + pad + (availW - wrapW * scale) / 2;
                const offY = by + pad + (availH - wrapH * scale) / 2;
                canvases.forEach(c => {
                    try {
                        const r = c.getBoundingClientRect();
                        const dx = offX + (r.left - wrapRect.left) * scale;
                        const dy = offY + (r.top - wrapRect.top) * scale;
                        const dw = r.width * scale;
                        const dh = r.height * scale;
                        if (dw > 2 && dh > 2) ctx.drawImage(c, dx, dy, dw, dh);
                    } catch (e) {}
                });
                ctx.restore();
            } else {
                ctx.fillStyle = '#64748b';
                ctx.font = '700 20px Pretendard, sans-serif';
                ctx.fillText('차트 캔버스를 불러온 뒤 다시 시도해 주세요.', bx + 36, by + 190);
            }
            return { canvas, filename: `dajavata_chart_${(code || name).replace(/[^\w가-힣-]/g, '')}_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        if (mode === 'briefing') {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const g = (id) => (document.getElementById(id)?.textContent || '-').trim();
            const name = g('sb-stock-name');
            const code = g('sb-stock-code');
            const price = g('sb-price-hero');
            const chg = g('sb-change-hero');
            const verdict = g('sb-verdict-badge');
            const entry = g('sb-val-entry');
            const stop = g('sb-val-stop');
            const target = g('sb-val-target');
            const mom = g('sb-val-tech');

            drawCardBaseFrame(ctx, W, H, 'AI STOCK BRIEFING', `${name} (${code})`, `현재가 ${price} (${chg})  ·  AI 진단: ${verdict}`);

            // 4개 핵심 타점 카드
            const cards = [
                { lbl: '🎯 기술적 관찰 가격 구간', val: entry, col: isLight ? '#0284c7' : '#38bdf8' },
                { lbl: '✂️ 원칙 손절가 (-1R)', val: stop, col: isLight ? '#dc2626' : '#f87171' },
                { lbl: '🏆 1차 목표가 (TP1)', val: target, col: isLight ? '#047857' : '#34d399' },
                { lbl: '⚡ 추세 · 기술적 모멘텀', val: mom, col: isLight ? '#b45309' : '#fbbf24' },
            ];
            cards.forEach((c, idx) => {
                const cw = 262, ch = 128;
                const cx = 44 + idx * (cw + 21);
                const cy = 176;
                drawRoundRect(ctx, cx, cy, cw, ch, 14);
                ctx.fillStyle = isLight ? '#ffffff' : 'rgba(30, 41, 59, 0.72)';
                ctx.fill();
                ctx.strokeStyle = c.col + '66';
                ctx.lineWidth = 1.5;
                ctx.stroke();

                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '700 14px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(c.lbl, cx + 18, cy + 36, cw - 36);

                ctx.fillStyle = c.col;
                const vStr = String(c.val || '-');
                ctx.font = vStr.length > 15
                    ? '900 18px Pretendard, "Malgun Gothic", sans-serif'
                    : '900 24px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(fitCanvasEllipsis(ctx, vStr, cw - 36), cx + 18, cy + 86, cw - 36);
            });

            // 모달 내 미니 캔버스 차트 합성
            const sbCanvas = document.querySelector('#stock-briefing-modal-overlay canvas');
            const cbx = 44, cby = 326, cbw = W - 88, cbh = 220;
            drawRoundRect(ctx, cbx, cby, cbw, cbh, 14);
            ctx.fillStyle = isLight ? '#ffffff' : '#091020';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.2)';
            ctx.stroke();
            if (sbCanvas && sbCanvas.width > 10) {
                try {
                    ctx.save();
                    drawRoundRect(ctx, cbx + 4, cby + 4, cbw - 8, cbh - 8, 10);
                    ctx.clip();
                    const sScale = Math.min((cbw - 8) / Math.max(1, sbCanvas.width), (cbh - 8) / Math.max(1, sbCanvas.height));
                    const dw = sbCanvas.width * sScale;
                    const dh = sbCanvas.height * sScale;
                    const dx = cbx + 4 + ((cbw - 8) - dw) / 2;
                    const dy = cby + 4 + ((cbh - 8) - dh) / 2;
                    ctx.drawImage(sbCanvas, dx, dy, dw, dh);
                    ctx.restore();
                } catch (e) {}
            } else {
                ctx.fillStyle = isLight ? '#334155' : '#cbd5e1';
                ctx.font = '600 18px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText('본 카드는 다자바타 실시간 데이터 기반 참고용 요약 리포트입니다.', cbx + 28, cby + 115);
            }
            return { canvas, filename: `dajavata_briefing_${(code || name).replace(/[^\w가-힣-]/g, '')}_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        if (mode === 'xray' && payload.result) {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const isGlSnap = !!(document.body && document.body.classList.contains('global-colors-theme'));
            const upColSnap = isGlSnap ? (isLight ? '#047857' : '#10b981') : (isLight ? '#dc2626' : '#f87171');
            const dnColSnap = isGlSnap ? (isLight ? '#b91c1c' : '#ef4444') : (isLight ? '#0284c7' : '#38bdf8');
            const r = payload.result;
            const holdStr = r.normH.map(h => `${h.name}(${Math.round(h.w * 100)}%)`).join(' · ');
            drawCardBaseFrame(ctx, W, H, 'PORTFOLIO X-RAY', '포트폴리오 백테스트 · 상관계수 리포트', `${holdStr}  (${r.dates.length}거래일)`);

            const corrSnapTxt = (r.avgCorr !== null && Number.isFinite(r.avgCorr)) ? `r=${r.avgCorr.toFixed(2)}` : '계산 불가';
            const cards = [
                { lbl: '누적 수익률', val: fmtPct(r.cumRetPct), col: r.cumRetPct >= 0 ? upColSnap : dnColSnap },
                { lbl: '연환산 수익률 (CAGR)', val: fmtPct(r.cagr), col: r.cagr >= 0 ? (isLight ? '#047857' : '#34d399') : dnColSnap },
                { lbl: '최대낙폭 (MDD)', val: `${r.maxDD.toFixed(2)}%`, col: dnColSnap },
                { lbl: '샤프 비율 / 평균 상관', val: `${r.sharpe.toFixed(2)} / ${corrSnapTxt}`, col: isLight ? '#b45309' : '#fbbf24' },
            ];
            cards.forEach((c, idx) => {
                const cw = 262, ch = 128;
                const cx = 44 + idx * (cw + 21);
                const cy = 176;
                drawRoundRect(ctx, cx, cy, cw, ch, 14);
                ctx.fillStyle = isLight ? '#ffffff' : 'rgba(30, 41, 59, 0.78)';
                ctx.fill();
                ctx.strokeStyle = c.col + '66';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '700 14px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(c.lbl, cx + 18, cy + 36, cw - 36);
                ctx.fillStyle = c.col;
                ctx.font = '900 24px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(c.val, cx + 18, cy + 86, cw - 36);
            });

            // 종목별 성과 요약 바
            drawRoundRect(ctx, 44, 328, W - 88, 212, 14);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.25)';
            ctx.stroke();
            ctx.fillStyle = isLight ? '#0f172a' : '#e2e8f0';
            ctx.font = '800 16px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(`📋 종목별 비중 · 기간 수익률 · 개별 MDD${r.assetStats.length > 5 ? ` (상위 5 / 총 ${r.assetStats.length}종목 · 외 ${r.assetStats.length - 5}종목)` : ''}`, 68, 364);
            r.assetStats.slice(0, 5).forEach((a, i) => {
                const y = 398 + i * 28;
                ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                ctx.font = '700 15px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(fitCanvasEllipsis(ctx, `${a.name} (${a.code})`, 270), 68, y, 270);
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.fillText(`비중 ${a.weightPct.toFixed(0)}%`, 380, y);
                ctx.fillStyle = a.totRet >= 0 ? upColSnap : dnColSnap;
                ctx.fillText(`수익률 ${fmtPct(a.totRet)}`, 540, y);
                ctx.fillStyle = dnColSnap;
                ctx.fillText(`MDD ${a.mdd.toFixed(1)}%`, 760, y);
                ctx.fillStyle = isLight ? '#047857' : '#34d399';
                ctx.fillText(`기여도 ${fmtPct(a.contrib)}`, 950, y);
            });
            return { canvas, filename: `dajavata_xray_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        if (mode === 'scorecard' && payload.scorecard) {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const sc = payload.scorecard;
            const axes = Array.isArray(sc.axes) ? sc.axes.slice(0, 5) : [];
            const gradeColors = { S: '#10b981', A: '#38bdf8', B: '#818cf8', C: '#f59e0b', D: '#f87171' };
            const gCol = gradeColors[sc.grade] || '#38bdf8';
            drawCardBaseFrame(ctx, W, H, '5-AXIS QUANT SCORECARD', `${sc.name || sc.code} (${sc.code || ''}) 100점 정량 진단`, `종합 ${sc.total}/100점 · ${sc.grade}등급 (0-LLM 순수 수학 정량 스코어)`);

            // [v165 P1-05] Compact radar & 5-axis panel height (326px) so 4-Masters strip sits cleanly at y=508..552 (14px above footer divider y=566)
            const cx = 240, cy = 337, r = 114;
            drawRoundRect(ctx, 44, 174, 392, 326, 16);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(56, 189, 248, 0.35)';
            ctx.stroke();

            const ptAt = (idx, ratio) => {
                const ang = (-Math.PI / 2) + (idx * 2 * Math.PI / 5);
                return [cx + Math.cos(ang) * r * ratio, cy + Math.sin(ang) * r * ratio];
            };
            [0.25, 0.5, 0.75, 1].forEach(lv => {
                ctx.beginPath();
                for (let i = 0; i < 5; i++) {
                    const [x, y] = ptAt(i, lv);
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                }
                ctx.closePath();
                ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.22)';
                ctx.lineWidth = 1;
                ctx.stroke();
            });
            for (let i = 0; i < 5; i++) {
                const [x, y] = ptAt(i, 1);
                ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y);
                ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(148,163,184,0.18)';
                ctx.stroke();
            }
            if (axes.length === 5) {
                ctx.beginPath();
                axes.forEach((ax, i) => {
                    const [x, y] = ptAt(i, Math.max(0.1, (Number(ax.score) || 0) / 20));
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                });
                ctx.closePath();
                ctx.fillStyle = gCol + '40';
                ctx.fill();
                ctx.strokeStyle = gCol;
                ctx.lineWidth = 3;
                ctx.stroke();
                ctx.font = '800 13px Pretendard, "Malgun Gothic", sans-serif';
                ctx.textAlign = 'center';
                axes.forEach((ax, i) => {
                    const [lx, ly] = ptAt(i, 1.22);
                    ctx.fillStyle = isLight ? '#334155' : '#cbd5e1';
                    ctx.fillText(String(ax.short || ax.label || '').slice(0, 6), lx, ly + 4);
                });
            }
            ctx.fillStyle = gCol;
            ctx.font = '900 34px Pretendard, "Malgun Gothic", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`${sc.total}`, cx, cy + 8);
            ctx.font = '800 14px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
            ctx.fillText(`${sc.grade}등급 / 100`, cx, cy + 28);
            ctx.textAlign = 'left';

            // Right 5-Axis Bars
            drawRoundRect(ctx, 458, 174, 698, 326, 16);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.22)';
            ctx.stroke();
            axes.forEach((ax, i) => {
                const y = 204 + i * 58;
                ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                ctx.font = '800 15.5px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(String(ax.label || ''), 482, y);
                ctx.textAlign = 'right';
                ctx.fillStyle = ax.color || gCol;
                ctx.fillText(`${ax.score} / 20`, 1130, y);
                ctx.textAlign = 'left';
                drawRoundRect(ctx, 482, y + 9, 648, 11, 5.5);
                ctx.fillStyle = isLight ? '#e2e8f0' : 'rgba(148,163,184,0.16)';
                ctx.fill();
                const fw = Math.max(8, (Math.max(0, Math.min(20, Number(ax.score) || 0)) / 20) * 648);
                drawRoundRect(ctx, 482, y + 9, fw, 11, 5.5);
                ctx.fillStyle = ax.color || gCol;
                ctx.fill();
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '600 12px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(fitCanvasEllipsis(ctx, String(ax.reason || ''), 648), 482, y + 34, 648);
            });
            // [v162 U-09 / v165 P1-05] Render 4-Masters Quantitative Checklist strip cleanly ABOVE watermark footer (y=508..552)
            try {
                const ms = (window.DajavataScorecard && typeof window.DajavataScorecard.evaluateMastersSummary === 'function')
                    ? window.DajavataScorecard.evaluateMastersSummary(sc)
                    : null;
                if (ms && Array.isArray(ms.items) && ms.items.length === 4) {
                    drawRoundRect(ctx, 44, 508, 1112, 44, 12);
                    ctx.fillStyle = isLight ? '#f8fafc' : 'rgba(15, 23, 42, 0.9)';
                    ctx.fill();
                    ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(56, 189, 248, 0.3)';
                    ctx.stroke();
                    ctx.fillStyle = isLight ? '#0369a1' : '#7dd3fc';
                    ctx.font = '800 14px Pretendard, "Malgun Gothic", sans-serif';
                    ctx.fillText(`🏛️ 4대 대가 체크 (${ms.passCount}/4 통과)`, 62, 535);
                    ms.items.forEach((m, idx) => {
                        const mx = 278 + idx * 218;
                        ctx.fillStyle = m.tone === 'pass' ? (isLight ? '#047857' : '#34d399') : (m.tone === 'mid' ? (isLight ? '#92400e' : '#fbbf24') : (isLight ? '#be123c' : '#f87171'));
                        ctx.font = '700 13.5px Pretendard, "Malgun Gothic", sans-serif';
                        ctx.fillText(`${m.shortName} ${m.badge} (${m.score})`, mx, 535);
                    });
                }
            } catch (e) {}
            return { canvas, filename: `dajavata_scorecard_${String(sc.code || 'stock').replace(/[^\w-]/g, '')}_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        if (mode === 'etf10y' && payload.a && payload.b) {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const a = payload.a, b = payload.b, mkt = payload.mkt || 'KR';
            const principal = mkt === 'KR' ? 10000000 : 10000;
            const unitTxt = mkt === 'KR' ? '1,000만원' : '$10,000';
            const fmtM = (v) => mkt === 'KR' ? `${Math.round(v).toLocaleString()}원` : `$${Math.round(v).toLocaleString()}`;
            const numOrNullSnap = (v) => (v != null && v !== '' && Number.isFinite(Number(v))) ? Number(v) : null;
            const erARaw = numOrNullSnap(a.expenseRatio);
            const erBRaw = numOrNullSnap(b.expenseRatio);
            const erA = erARaw != null ? erARaw : 0.15;
            const erB = erBRaw != null ? erBRaw : 0.15;
            const fvA = principal * Math.pow(1 + 0.08 - erA / 100, 10);
            const fvB = principal * Math.pow(1 + 0.08 - erB / 100, 10);
            const gap = Math.abs(fvA - fvB);
            const erTie = erARaw != null && erBRaw != null && Math.abs(erARaw - erBRaw) < 1e-6;
            const cheaper = erA <= erB ? a : b;

            drawCardBaseFrame(ctx, W, H, 'ETF 10-YEAR SIMULATOR', `${a.ticker} vs ${b.ticker} 10년 복리 비교`, `${unitTxt} 투자 · 연 8% 복리 가정 · 보수율 및 성과 격차 리포트`);

            [a, b].forEach((etf, idx) => {
                const cx = 44 + idx * 566, cy = 176, cw = 546, ch = 196;
                const er = idx === 0 ? erA : erB;
                const fv = idx === 0 ? fvA : fvB;
                const accent = idx === 0 ? '#38bdf8' : '#a855f7';
                drawRoundRect(ctx, cx, cy, cw, ch, 16);
                ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
                ctx.fill();
                ctx.strokeStyle = accent + '88';
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.fillStyle = accent;
                ctx.font = '800 14px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(`ETF #${idx + 1} · ${etf.ticker}`, cx + 22, cy + 34);
                ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                ctx.font = '900 22px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(fitCanvasEllipsis(ctx, String(etf.name || etf.ticker), cw - 44), cx + 22, cy + 68, cw - 44);
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '700 15px Pretendard, "Malgun Gothic", sans-serif';
                const erRawCur = idx === 0 ? erARaw : erBRaw;
                const erLbl = erRawCur != null ? `연 ${erRawCur.toFixed(2)}%` : '미제공 (0.15% 가정)';
                const dyRawCur = numOrNullSnap(etf.dividendYield);
                ctx.fillText(`총보수 ${erLbl}   ·   배당/3M: ${dyRawCur != null ? `${dyRawCur.toFixed(2)}%` : (etf.return3M != null ? fmtPct(etf.return3M) : '-')}`, cx + 22, cy + 106, cw - 44);
                ctx.fillStyle = isLight ? '#047857' : '#34d399';
                ctx.font = '900 26px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(`10년 예상 ${fmtM(fv)}`, cx + 22, cy + 156, cw - 44);
            });

            // Bottom highlight banner
            drawRoundRect(ctx, 44, 394, W - 88, 148, 16);
            ctx.fillStyle = isLight ? '#eff6ff' : 'rgba(14, 165, 233, 0.14)';
            ctx.fill();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = isLight ? '#0369a1' : '#7dd3fc';
            ctx.font = '800 16px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('💸 10년 복리 총보수 절감 핵심 요약', 68, 434);
            ctx.fillStyle = isLight ? '#0f172a' : '#ffffff';
            ctx.font = '900 30px Pretendard, "Malgun Gothic", sans-serif';
            const summaryBannerTxt = (erARaw == null || erBRaw == null)
                ? '보수율 일부 미제공 (누락 종목 0.15% 가정 비교)'
                : (erTie ? `${a.ticker} · ${b.ticker} 총보수 동일 (10년 보수 격차 없음)` : `${cheaper.ticker} 선택 시 10년 누적 ${fmtM(gap)} 보수 절감`);
            ctx.fillText(fitCanvasEllipsis(ctx, summaryBannerTxt, W - 140), 68, 484, W - 140);
            ctx.fillStyle = isLight ? '#475569' : '#cbd5e1';
            ctx.font = '600 14.5px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('※ 동일 수익률(연 8%) 가정 하의 순수 보수 복리 효과 시뮬레이션이며 미래 수익을 보장하지 않습니다.', 68, 520, W - 140);
            return { canvas, filename: `dajavata_etf10y_${a.ticker}_vs_${b.ticker}_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        if (mode === 'rrg') {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const themes = (Array.isArray(payload.themes) && payload.themes.length ? payload.themes : (window.allThemes || [])).slice();
            drawCardBaseFrame(ctx, W, H, 'RRG ROTATION RADAR', '4사분면 자금 순환 레이더 (선도 · 개선 · 약화 · 침체)', '국내 주도 테마 상대강도(RS) × 단기 모멘텀 실시간 분포');

            // Left 4-Quadrant Canvas Chart
            const gx = 44, gy = 174, gw = 640, gh = 370;
            drawRoundRect(ctx, gx, gy, gw, gh, 16);
            ctx.fillStyle = isLight ? '#ffffff' : '#0b101b';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148,163,184,0.28)';
            ctx.stroke();

            const mx = gx + gw / 2, my = gy + gh / 2;
            ctx.fillStyle = 'rgba(16,185,129,0.09)'; ctx.fillRect(mx, gy + 2, gw / 2 - 2, gh / 2 - 2);
            ctx.fillStyle = 'rgba(56,189,248,0.09)'; ctx.fillRect(gx + 2, gy + 2, gw / 2 - 2, gh / 2 - 2);
            ctx.fillStyle = 'rgba(245,158,11,0.09)'; ctx.fillRect(mx, my, gw / 2 - 2, gh / 2 - 2);
            ctx.fillStyle = 'rgba(239,68,68,0.09)'; ctx.fillRect(gx + 2, my, gw / 2 - 2, gh / 2 - 2);
            ctx.strokeStyle = 'rgba(148,163,184,0.4)';
            ctx.setLineDash([5, 4]);
            ctx.beginPath(); ctx.moveTo(mx, gy + 12); ctx.lineTo(mx, gy + gh - 12); ctx.moveTo(gx + 12, my); ctx.lineTo(gx + gw - 12, my); ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = '800 13px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8'; ctx.fillText('개선 (Improving)', gx + 14, gy + 24);
            ctx.fillStyle = isLight ? '#047857' : '#34d399'; ctx.fillText('선도 (Leading)', mx + 14, gy + 24);
            ctx.fillStyle = isLight ? '#dc2626' : '#f87171'; ctx.fillText('침체 (Lagging)', gx + 14, gy + gh - 12);
            ctx.fillStyle = isLight ? '#b45309' : '#fbbf24'; ctx.fillText('약화 (Weakening)', mx + 14, gy + gh - 12);

            const parseThemeNum = (v) => {
                if (typeof v === 'boolean' || v == null) return NaN;
                const n = parseFloat(String(v).replace(/[%+,]/g, ''));
                return Number.isFinite(n) ? n : NaN;
            };
            const pts = themes.map(t => {
                const d1Str = parseThemeNum(t.day1);
                const d3Str = parseThemeNum(t.day3);
                const d1 = Number.isFinite(d1Str) ? d1Str : (parseThemeNum(t.day1Pos) || 0);
                const d3 = Number.isFinite(d3Str) ? d3Str : (parseThemeNum(t.day3Pos) || 0);
                const mom = d1 * 0.6 + d3 * 0.4;
                return { name: String(t.name || ''), d1, d3, mom };
            }).filter(x => x.name).sort((a, b) => Math.abs(b.mom) - Math.abs(a.mom));

            const topPts = pts.slice(0, 28);
            const maxX = Math.max(4, ...topPts.map(p => Math.abs(p.d3)));
            const maxY = Math.max(3, ...topPts.map(p => Math.abs(p.mom)));
            // [v153 P2-03] Clip RRG plot region & flip right-edge labels so Korean theme names never bleed into right panel
            ctx.save();
            ctx.beginPath();
            ctx.rect(gx + 2, gy + 2, gw - 4, gh - 4);
            ctx.clip();
            topPts.forEach((p, idx) => {
                const px = mx + (p.d3 / maxX) * (gw * 0.42);
                const py = my - (p.mom / maxY) * (gh * 0.40);
                const col = (p.d3 >= 0 && p.mom >= 0) ? '#10b981' : (p.d3 < 0 && p.mom >= 0) ? '#38bdf8' : (p.d3 >= 0 ? '#f59e0b' : '#ef4444');
                ctx.beginPath(); ctx.arc(px, py, idx < 8 ? 6.5 : 4.5, 0, Math.PI * 2);
                ctx.fillStyle = col; ctx.fill();
                if (idx < 8) {
                    const flipLeft = px > (mx + gw * 0.22);
                    ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                    ctx.font = '700 11px Pretendard, "Malgun Gothic", sans-serif';
                    ctx.textAlign = flipLeft ? 'right' : 'left';
                    ctx.fillText(p.name.slice(0, 10), flipLeft ? px - 9 : px + 8, py + 4);
                }
            });
            ctx.textAlign = 'left';
            ctx.restore();

            // Right Top Leading & Improving List
            drawRoundRect(ctx, 706, 174, 450, 370, 16);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148,163,184,0.22)';
            ctx.stroke();

            const leading = pts.filter(p => p.d3 >= 0 && p.mom >= 0).sort((a, b) => b.mom - a.mom).slice(0, 4);
            const improving = pts.filter(p => p.d3 < 0 && p.mom >= 0).sort((a, b) => b.mom - a.mom).slice(0, 3);
            ctx.fillStyle = isLight ? '#047857' : '#10b981'; ctx.font = '800 16px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('🚀 선도 국면 (Leading TOP 4)', 728, 210);
            const isGlRrg = !!(document.body && document.body.classList.contains('global-colors-theme'));
            const rrgUpClr = isGlRrg ? (isLight ? '#047857' : '#34d399') : (isLight ? '#dc2626' : '#f87171');
            const rrgDnClr = isGlRrg ? (isLight ? '#b91c1c' : '#f87171') : (isLight ? '#0284c7' : '#38bdf8');
            leading.forEach((p, i) => {
                const y = 242 + i * 32;
                ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc'; ctx.font = '700 15px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(fitCanvasEllipsis(ctx, `${i + 1}. ${p.name}`, 280), 728, y, 280);
                ctx.textAlign = 'right'; ctx.fillStyle = p.d1 >= 0 ? rrgUpClr : rrgDnClr;
                ctx.fillText(`${fmtPct(p.d1)} (3일 ${fmtPct(p.d3)})`, 1134, y);
                ctx.textAlign = 'left';
            });
            ctx.fillStyle = isLight ? '#0369a1' : '#38bdf8'; ctx.font = '800 16px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('🌱 개선 국면 (Improving TOP 3)', 728, 394);
            improving.forEach((p, i) => {
                const y = 426 + i * 32;
                ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc'; ctx.font = '700 15px Pretendard, "Malgun Gothic", sans-serif';
                ctx.fillText(fitCanvasEllipsis(ctx, `${i + 1}. ${p.name}`, 280), 728, y, 280);
                ctx.textAlign = 'right'; ctx.fillStyle = p.d1 >= 0 ? rrgUpClr : rrgDnClr;
                ctx.fillText(`${fmtPct(p.d1)}`, 1134, y);
                ctx.textAlign = 'left';
            });
            return { canvas, filename: `dajavata_rrg_radar_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        if (mode === 'book') {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const bTitle = String(payload.bookTitle || payload.title || 'DAJAVATA 투자 서재 · 북리뷰');
            const bAuthor = String(payload.bookAuthor || '');
            const catLbl = String(payload.catLabel || '투자 서재');
            const ratingTxt = String(payload.ratingText || '★★★★★');
            const quote = String(payload.oneLiner || payload.summary || payload.title || '시장을 이기는 통찰은 기록에서 시작됩니다.');
            const target = String(payload.targetReader || '실전 투자자 · 거시/차트 학습자');
            const toolLbl = String(payload.toolLabel || 'DAJAVATA 실전 도구 연계');

            drawCardBaseFrame(ctx, W, H, `BOOK REVIEW · ${catLbl}`, `『${bTitle}』${bAuthor ? ` — ${bAuthor}` : ''}`, `${ratingTxt}  ·  ${payload.title || 'DAJAVATA 투자 서재 큐레이션 서평'}`);

            // Quote Editorial Box
            drawRoundRect(ctx, 44, 178, W - 88, 232, 18);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(30, 41, 59, 0.78)';
            ctx.fill();
            ctx.strokeStyle = '#f59e0b88';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#f59e0b';
            ctx.font = '900 16px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('💡 핵심 한 줄 통찰', 74, 218);

            ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            ctx.font = '800 26px Pretendard, "Malgun Gothic", sans-serif';
            const qWords = quote.split(/\s+/).filter(Boolean);
            let ql = '', qy = 268, qLines = 0;
            for (let i = 0; i < qWords.length; i++) {
                const t = ql ? `${ql} ${qWords[i]}` : qWords[i];
                if (ctx.measureText(t).width > W - 160) {
                    if (qLines >= 3) {
                        ctx.fillText(fitCanvasEllipsis(ctx, `${ql} ${qWords.slice(i).join(' ')}`, W - 160), 74, qy, W - 160);
                        ql = '';
                        break;
                    }
                    ctx.fillText(ql || qWords[i], 74, qy, W - 160);
                    ql = ql ? qWords[i] : '';
                    qy += 40; qLines++;
                } else { ql = t; }
            }
            if (ql && qLines < 4) ctx.fillText(ql, 74, qy, W - 160);

            // Bottom Meta Chips
            drawRoundRect(ctx, 44, 434, 540, 106, 14);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148,163,184,0.22)';
            ctx.stroke();
            ctx.fillStyle = '#38bdf8'; ctx.font = '800 14px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('🎯 추천 독자', 68, 468);
            ctx.fillStyle = isLight ? '#1e293b' : '#e2e8f0'; ctx.font = '700 18px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(fitCanvasEllipsis(ctx, target, 490), 68, 506, 490);

            drawRoundRect(ctx, 608, 434, 548, 106, 14);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
            ctx.stroke();
            ctx.fillStyle = '#34d399'; ctx.font = '800 14px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText('⚡ 함께 쓰면 좋은 다자바타 실전 도구', 632, 468);
            ctx.fillStyle = isLight ? '#1e293b' : '#e2e8f0'; ctx.font = '700 18px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(fitCanvasEllipsis(ctx, toolLbl, 498), 632, 506, 498);

            return { canvas, filename: `dajavata_book_${bTitle.replace(/[^\w가-힣-]/g, '').slice(0, 24) || 'review'}_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
        }

        // mode === 'daily' (메인 홈 AI 데일리 시황 카드)
        const isLight = !!(document.body && document.body.classList.contains('light-theme'));
        const headline = (payload.headline || document.querySelector('.mh-daily-ai-head strong')?.textContent || 'DAJAVATA 오늘의 증시 시황').trim();
        const summary = (payload.summary || '').trim();
        const themes = Array.isArray(payload.themes) ? payload.themes.slice(0, 4) : [];

        drawCardBaseFrame(ctx, W, H, 'DAILY MARKET BRIEF', '오늘의 증시 · 주도 테마 핵심 리포트', headline);

        // 요약 박스
        drawRoundRect(ctx, 44, 174, W - 88, 128, 14);
        ctx.fillStyle = isLight ? '#ffffff' : 'rgba(30, 41, 59, 0.72)';
        ctx.fill();
        ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(56, 189, 248, 0.3)';
        ctx.stroke();

        ctx.fillStyle = isLight ? '#1e293b' : '#e2e8f0';
        ctx.font = '600 20px Pretendard, "Malgun Gothic", sans-serif';
        const maxLineW = W - 140;
        const words = (summary || headline).split(/\s+/).filter(Boolean);
        let line = '', ly = 216;
        const maxLines = 3;
        let lineIdx = 0;
        for (let wi = 0; wi < words.length; wi++) {
            const w = words[wi];
            const test = line ? `${line} ${w}` : w;
            if (ctx.measureText(test).width > maxLineW) {
                if (lineIdx >= maxLines - 1) {
                    const remaining = line ? `${line} ${words.slice(wi).join(' ')}` : words.slice(wi).join(' ');
                    ctx.fillText(fitCanvasEllipsis(ctx, remaining, maxLineW), 68, ly, maxLineW);
                    line = '';
                    break;
                }
                ctx.fillText(fitCanvasEllipsis(ctx, line || w, maxLineW), 68, ly, maxLineW);
                line = line ? w : '';
                ly += 34;
                lineIdx += 1;
            } else {
                line = test;
            }
        }
        if (line && lineIdx < maxLines) {
            ctx.fillText(fitCanvasEllipsis(ctx, line, maxLineW), 68, ly, maxLineW);
        }

        // 주도 테마 4개 카드
        ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
        ctx.font = '800 16px Pretendard, "Malgun Gothic", sans-serif';
        ctx.fillText('🔥 당일 실시간 주도 테마 TOP 4', 44, 344);

        themes.forEach((t, idx) => {
            const cw = 262, ch = 158;
            const cx = 44 + idx * (cw + 21);
            const cy = 364;
            drawRoundRect(ctx, cx, cy, cw, ch, 14);
            ctx.fillStyle = isLight ? '#ffffff' : 'rgba(30, 41, 59, 0.85)';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(59, 130, 246, 0.42)';
            ctx.stroke();

            ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
            ctx.font = '800 14px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(`RANK #${idx + 1}`, cx + 20, cy + 36);

            ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            ctx.font = '900 22px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(fitCanvasEllipsis(ctx, String(t.name || ''), cw - 40), cx + 20, cy + 82, cw - 40);

            const d1 = Number(t.day1 || 0);
            const isGlDaily = !!(document.body && document.body.classList.contains('global-colors-theme'));
            ctx.fillStyle = d1 >= 0
                ? (isGlDaily ? (isLight ? '#047857' : '#34d399') : (isLight ? '#dc2626' : '#f87171'))
                : (isGlDaily ? (isLight ? '#b91c1c' : '#f87171') : (isLight ? '#0284c7' : '#38bdf8'));
            ctx.font = '900 28px Pretendard, "Malgun Gothic", sans-serif';
            ctx.fillText(fmtPct(d1), cx + 20, cy + 128, cw - 40);
        });

        return { canvas, filename: `dajavata_daily_${getKstNowParts().ymd.replace(/-/g, '')}.png` };
    }

    let _activeSnapCloseFn = null;
    function openSnapshotModal(mode, payload = {}) {
        if (typeof _activeSnapCloseFn === 'function') {
            try { _activeSnapCloseFn(); } catch (e) {}
            _activeSnapCloseFn = null;
        }
        const existing = document.getElementById('dj-snap-modal-overlay');
        if (existing) existing.remove();

        const { canvas, filename } = renderSnapshotCanvas(mode, payload);
        let dataUrl = '';
        try {
            dataUrl = canvas.toDataURL('image/png');
        } catch (secErr) {
            if (typeof window.showToast === 'function') window.showToast('⚠️ 이미지 렌더링 보안 제약으로 스냅샷 생성에 실패했습니다.');
            return;
        }

        const overlay = document.createElement('div');
        overlay.id = 'dj-snap-modal-overlay';
        overlay.className = 'dj-snap-overlay';
        overlay.innerHTML = `
            <div class="dj-snap-modal" role="dialog" aria-modal="true" aria-label="다자바타 스냅샷 카드 스튜디오">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div>
                        <strong style="font-size:16px;">📸 DAJAVATA 브리핑 카드 스튜디오 (2400×1260 2× HiDPI PNG)</strong>
                        <div class="dj-snap-sub" style="font-size:12px; margin-top:2px;">카톡방·블로그·X·텔레그램에 바로 붙여넣거나 저장해 공유하세요.</div>
                    </div>
                    <button type="button" class="dj-btn-secondary" id="dj-snap-close">닫기 (ESC)</button>
                </div>
                <div class="dj-snap-preview-wrap">
                    <img src="${dataUrl}" alt="DAJAVATA 브리핑 스냅샷 카드">
                </div>
                <div class="dj-snap-actions">
                    <span class="dj-snap-toast" id="dj-snap-toast"></span>
                    <button type="button" class="dj-btn-secondary" id="dj-snap-copy-url">🔗 페이지 링크 복사</button>
                    <button type="button" class="dj-btn-secondary" id="dj-snap-copy-img">📋 클립보드 이미지 복사</button>
                    <button type="button" class="dj-btn-primary" id="dj-snap-download">⬇️ PNG 다운로드</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const toast = overlay.querySelector('#dj-snap-toast');
        const showToast = (msg) => { if (toast) toast.textContent = msg; };

        const close = () => {
            document.removeEventListener('keydown', onEsc, true);
            overlay.remove();
            if (_activeSnapCloseFn === close) _activeSnapCloseFn = null;
        };
        _activeSnapCloseFn = close;
        const onEsc = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                close();
            }
        };
        document.addEventListener('keydown', onEsc, true);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        overlay.querySelector('#dj-snap-close').addEventListener('click', close);

        overlay.querySelector('#dj-snap-download').addEventListener('click', () => {
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            showToast(`✅ ${filename} 저장 완료`);
        });

        overlay.querySelector('#dj-snap-copy-url').addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(window.location.href);
                showToast('✅ 현재 페이지 URL 복사 완료');
            } catch (e) {
                showToast('링크 복사를 지원하지 않는 브라우저입니다.');
            }
        });

        overlay.querySelector('#dj-snap-copy-img').addEventListener('click', async () => {
            try {
                if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
                    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                    showToast('✅ 이미지 복사 완료! 카톡/블로그에 Ctrl+V 하세요.');
                } else {
                    showToast('브라우저에서 이미지 복사를 미지원합니다. [PNG 다운로드]를 이용해 주세요.');
                }
            } catch (e) {
                showToast('이미지 복사 권한이 차단되었습니다. [PNG 다운로드]를 이용해 주세요.');
            }
        });
    }

    // =========================================================================
    // FEATURE 4: 실전 투자 통합 계산기 스위트 (물타기 · 미국주식 양도세 · 월배당 복리)
    // =========================================================================
    const CALC_SUITE_KEY = 'dajavata_calc_suite_v1';
    let _lastSavedCalcRaw = null;
    function getDefaultAvgState() {
        return {
            currency: 'KRW',
            curPrice: 80000,
            curQty: 100,
            stages: [
                { price: 65000, qty: 100 },
                { price: 58000, qty: 100 },
            ],
            targetAvg: 70000,
            nextBuyPrice: 62000,
        };
    }
    function getDefaultTaxState() {
        return {
            fxRate: 1380,
            fxCustom: false,
            fxSource: 'fallback',
            fxUpdatedAt: null,
            rows: [
                { name: 'NVDA (수익 실현)', gainUsd: 4500 },
                { name: 'TSLA (수익 실현)', gainUsd: 1800 },
                { name: 'INTC (손실 통산)', gainUsd: -1200 },
            ],
        };
    }
    function getDefaultDivState() {
        return {
            initMan: 3000,
            monthlyMan: 100,
            divYield: 4.5,
            priceGrowth: 5.0,
            years: 15,
            drip: true,
            taxFree: false, // false = 일반 15.4%, true = ISA/연금 0%
        };
    }
    function loadSavedCalcSuite() {
        try {
            const rawStr = localStorage.getItem(CALC_SUITE_KEY);
            _lastSavedCalcRaw = rawStr;
            return JSON.parse(rawStr || 'null') || {};
        } catch (e) {
            return {};
        }
    }
    function saveCalcSuite() {
        try {
            const serialized = JSON.stringify({
                avg: avgCalcState,
                tax: taxCalcState,
                div: divCalcState,
            });
            localStorage.setItem(CALC_SUITE_KEY, serialized);
            _lastSavedCalcRaw = serialized;
        } catch (e) {}
    }

    const _savedCalc = loadSavedCalcSuite();
    const avgCalcState = {
        ...getDefaultAvgState(),
        ...(_savedCalc.avg || {}),
    };
    if (!avgCalcState.currency) {
        avgCalcState.currency = (Number(avgCalcState.curPrice) > 0 && Number(avgCalcState.curPrice) < 1000 && String(avgCalcState.curPrice).includes('.')) ? 'USD' : 'KRW';
    }

    const taxCalcState = {
        ...getDefaultTaxState(),
        ...(_savedCalc.tax || {}),
    };

    const divCalcState = {
        ...getDefaultDivState(),
        ...(_savedCalc.div || {}),
    };

    function syncCalcFromStorage(force = false) {
        try {
            const rawStr = localStorage.getItem(CALC_SUITE_KEY);
            if (!force && rawStr === _lastSavedCalcRaw) return false;
            _lastSavedCalcRaw = rawStr;
            const parsed = JSON.parse(rawStr || 'null') || {};
            const nextAvg = { ...getDefaultAvgState(), ...(parsed.avg || {}) };
            if (!nextAvg.currency) {
                nextAvg.currency = (Number(nextAvg.curPrice) > 0 && Number(nextAvg.curPrice) < 1000 && String(nextAvg.curPrice).includes('.')) ? 'USD' : 'KRW';
            }
            Object.keys(avgCalcState).forEach(k => delete avgCalcState[k]);
            Object.assign(avgCalcState, nextAvg);
            const nextTax = { ...getDefaultTaxState(), ...(parsed.tax || {}) };
            Object.keys(taxCalcState).forEach(k => delete taxCalcState[k]);
            Object.assign(taxCalcState, nextTax);
            const nextDiv = { ...getDefaultDivState(), ...(parsed.div || {}) };
            Object.keys(divCalcState).forEach(k => delete divCalcState[k]);
            Object.assign(divCalcState, nextDiv);
            return true;
        } catch (e) {
            return false;
        }
    }

    function reloadFromStorage() {
        xrayState.compareSession = null;
        xrayState.blViews = {};
        xrayState.allocMode = 'current';
        syncXRayFromStorage(true);
        syncCalcFromStorage(true);
    }

    function renderAvgCalculator(el) {
        syncCalcFromStorage(false);
        saveCalcSuite();
        const safeCurPx = Math.max(0, Number(avgCalcState.curPrice) || 0);
        const safeCurQty = Math.max(0, Number(avgCalcState.curQty) || 0);
        const curTot = safeCurPx * safeCurQty;
        let addQty = 0, addTot = 0;
        avgCalcState.stages.forEach(s => {
            const p = Math.max(0, Number(s.price) || 0);
            const q = Math.max(0, Number(s.qty) || 0);
            addQty += q;
            addTot += p * q;
        });
        const finalQty = safeCurQty + addQty;
        const finalTot = curTot + addTot;
        const newAvg = finalQty > 0 ? finalTot / finalQty : 0;
        const lastBuyPx = avgCalcState.stages.filter(s => s.price > 0 && s.qty > 0).slice(-1)[0]?.price || safeCurPx;
        const needRecov = lastBuyPx > 0 ? ((newAvg / lastBuyPx) - 1) * 100 : 0;
        const oldRecov = lastBuyPx > 0 ? ((safeCurPx / lastBuyPx) - 1) * 100 : 0;

        // [v213 Track B-3] 양방향 역산기: 물타기(평단 하향) 및 불타기/피라미딩(평단 상향) 모두 지원
        const tgt = Number(avgCalcState.targetAvg) || 0;
        const nbp = Number(avgCalcState.nextBuyPrice) || 0;
        let reqSharesText = '목표 평단가는 현재 평단가와 추가매수가 사이여야 합니다.';
        const isUsdLike = avgCalcState.currency === 'USD';
        const fmtAvgPx = (v) => isUsdLike ? `$${fmtNum(v, 2)}` : `${fmtNum(Math.round(v))}원`;
        const isAvgDown = nbp > 0 && tgt > nbp && tgt < avgCalcState.curPrice && avgCalcState.curQty > 0;
        const isAvgUp = nbp > 0 && nbp > avgCalcState.curPrice && tgt > avgCalcState.curPrice && tgt < nbp && avgCalcState.curQty > 0;
        if (isAvgDown || isAvgUp) {
            const rawQty = isAvgDown
                ? (avgCalcState.curQty * (avgCalcState.curPrice - tgt)) / (tgt - nbp)
                : (avgCalcState.curQty * (tgt - avgCalcState.curPrice)) / (nbp - tgt);
            // [v216 SU1 / v231 P2-14] Pyramiding (isAvgUp) uses floor (<= target); Avg-down uses ceil (<= target) incl. USD 0.01 precision
            const reqQty = isUsdLike
                ? (isAvgUp ? Math.floor(rawQty * 100) / 100 : Math.ceil(rawQty * 100) / 100)
                : (isAvgUp ? Math.floor(rawQty) : Math.ceil(rawQty));
            const reqAmt = reqQty * nbp;
            const modeTag = isAvgDown ? '📉 물타기(평단 하향)' : '📈 불타기·피라미딩(평단 상향)';
            reqSharesText = reqQty > 0
                ? `${modeTag} 필요 수량: ${fmtNum(reqQty, isUsdLike ? 2 : 0)}주 (필요 자금 약 ${fmtAvgPx(reqAmt)})`
                : `⚠️ ${modeTag} 목표 평단가 간격이 너무 좁아 최소 주문 수량(1${isUsdLike ? '센트/0.01주' : '주'}) 미만입니다.`;
        }

        el.innerHTML = `
            <div class="dj-calc-grid">
                <div class="dj-panel">
                    <div class="dj-panel-title">
                        <span>📉 현재 보유 & 분할 추가매수 입력</span>
                        <div class="dj-subpill-bar" id="dj-avg-cur-toggle">
                            <button type="button" class="dj-subpill ${!isUsdLike ? 'active' : ''}" data-avg-cur="KRW">🇰🇷 원화 (KRW)</button>
                            <button type="button" class="dj-subpill ${isUsdLike ? 'active' : ''}" data-avg-cur="USD">🇺🇸 달러 (USD)</button>
                        </div>
                    </div>
                    <div class="dj-controls-grid dj-grid-2col">
                        <div>
                            <label class="dj-field-lbl">현재 보유 평단가 (${isUsdLike ? '$' : '원'})</label>
                            <input type="number" class="dj-input" id="dj-avg-cur-px" value="${avgCalcState.curPrice}" step="any">
                        </div>
                        <div>
                            <label class="dj-field-lbl">현재 보유 수량 (주)</label>
                            <input type="number" class="dj-input" id="dj-avg-cur-qty" value="${avgCalcState.curQty}" step="any">
                        </div>
                    </div>
                    <label class="dj-field-lbl" style="margin-top:6px;">분할 추가매수 계획 (최대 3차)</label>
                    ${avgCalcState.stages.map((s, i) => `
                        <div class="dj-calc-stage-row">
                            <span class="dj-suite-badge">${i + 1}차 물타기</span>
                            <input type="number" class="dj-input" data-avg-st="price" data-idx="${i}" value="${s.price}" step="any" placeholder="매수가(${isUsdLike ? '$' : '원'})">
                            <input type="number" class="dj-input" data-avg-st="qty" data-idx="${i}" value="${s.qty}" step="any" placeholder="수량(주)">
                            <button type="button" class="dj-btn-danger-icon" data-avg-del="${i}">✕</button>
                        </div>
                    `).join('')}
                    ${avgCalcState.stages.length < 3 ? `<button type="button" class="dj-btn-secondary" id="dj-avg-add-st">+ 추가 매수 차수 늘리기</button>` : ''}

                    <div style="margin-top:16px; padding-top:14px; border-top:1px solid rgba(148,163,184,0.16);">
                        <div class="dj-panel-title" style="font-size:13.5px;">🎯 목표 평단가 역산기</div>
                        <div class="dj-controls-grid dj-grid-2col">
                            <div>
                                <label class="dj-field-lbl">목표 평단가 (${isUsdLike ? '$' : '원'})</label>
                                <input type="number" class="dj-input" id="dj-avg-tgt" value="${avgCalcState.targetAvg}" step="any">
                            </div>
                            <div>
                                <label class="dj-field-lbl">예정 추가 매수가 (${isUsdLike ? '$' : '원'})</label>
                                <input type="number" class="dj-input" id="dj-avg-nbp" value="${avgCalcState.nextBuyPrice}" step="any">
                            </div>
                        </div>
                        <div class="dj-ok-banner" style="margin-top:4px;">${esc(reqSharesText)}</div>
                    </div>
                </div>

                <div class="dj-panel">
                    <div class="dj-panel-title">📊 물타기 후 최종 평단가 & 본전 회복 분석</div>
                    <div class="dj-kpi-grid dj-grid-2col">
                        <div class="dj-kpi-card">
                            <span class="k-lbl">최종 평균 매입가</span>
                            <span class="k-val dj-em">${fmtAvgPx(newAvg)}</span>
                            <span class="k-sub">기존 대비 ${fmtPct(avgCalcState.curPrice > 0 ? ((newAvg / avgCalcState.curPrice) - 1) * 100 : 0)}</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">총 보유 수량 / 매입금액</span>
                            <span class="k-val">${fmtNum(finalQty, isUsdLike ? 2 : 0)}주</span>
                            <span class="k-sub">총 ${fmtAvgPx(finalTot)} (추가 ${fmtAvgPx(addTot)})</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">${needRecov > 0 ? '최종 매수가 기준 본전 필요 상승률' : '현재가 대비 평단 여유 버퍼'}</span>
                            <span class="k-val ${needRecov > 20 ? 'dj-danger' : (needRecov <= 0 ? 'dj-em' : 'dj-amb')}">${needRecov > 0 ? fmtPct(needRecov) : `+${Math.abs(needRecov).toFixed(1)}%`}</span>
                            <span class="k-sub">${needRecov > 0 ? `기존 ${fmtPct(oldRecov)} → 부담 ${(oldRecov - needRecov).toFixed(1)}%p 경감` : '최종 매수가가 평단가 이상 (수익/여유 구간)'}</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">추가 자금 투입 비중</span>
                            <span class="k-val">${finalTot > 0 ? ((addTot / finalTot) * 100).toFixed(1) : 0}%</span>
                            <span class="k-sub">총 계좌 내 단일종목 과집중 주의</span>
                        </div>
                    </div>
                    <div class="dj-warn-banner">
                        ${needRecov > 0
                            ? `💡 <strong>리스크 점검:</strong> 물타기 후 본전 회복 필요 상승률이 <strong>${needRecov.toFixed(1)}%</strong>입니다. 펀더멘털 훼손 종목은 평단가 인하보다 손절 후 주도주 교체가 유리합니다.`
                            : `✅ <strong>여유 버퍼 점검:</strong> 최종 매수가 기준 평단 여유 버퍼가 <strong>+${Math.abs(needRecov).toFixed(1)}%</strong>입니다. 불타기 시 추격 비중 과집중만 유의하세요.`}
                    </div>
                </div>
            </div>
        `;

        el.querySelectorAll('[data-avg-cur]').forEach(btn => {
            btn.addEventListener('click', () => {
                avgCalcState.currency = btn.getAttribute('data-avg-cur') === 'USD' ? 'USD' : 'KRW';
                renderAvgCalculator(el);
            });
        });
        const bindNum = (id, key) => {
            const inp = el.querySelector(id);
            if (inp) inp.addEventListener('change', () => { avgCalcState[key] = Number(inp.value) || 0; renderAvgCalculator(el); });
        };
        bindNum('#dj-avg-cur-px', 'curPrice');
        bindNum('#dj-avg-cur-qty', 'curQty');
        bindNum('#dj-avg-tgt', 'targetAvg');
        bindNum('#dj-avg-nbp', 'nextBuyPrice');
        el.querySelectorAll('[data-avg-st]').forEach(inp => {
            inp.addEventListener('change', () => {
                avgCalcState.stages[Number(inp.getAttribute('data-idx'))][inp.getAttribute('data-avg-st')] = Number(inp.value) || 0;
                renderAvgCalculator(el);
            });
        });
        el.querySelectorAll('[data-avg-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                avgCalcState.stages.splice(Number(btn.getAttribute('data-avg-del')), 1);
                renderAvgCalculator(el);
            });
        });
        const addSt = el.querySelector('#dj-avg-add-st');
        if (addSt) addSt.addEventListener('click', () => { avgCalcState.stages.push({ price: isUsdLike ? 100 : 50000, qty: 10 }); renderAvgCalculator(el); });
    }

    function getWatchlistUsLossHarvestCandidates(fx) {
        try {
            const raw = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
            if (!Array.isArray(raw)) return [];
            const out = [];
            raw.forEach(w => {
                const code = String(w.code || '').trim().toUpperCase();
                const isUs = isUsStockSafe(w);
                const avg = Number(w.avgPrice || 0);
                const last = Number(w.lastPrice || 0);
                const qty = Number(w.qty || 0);
                const isShort = w.direction === 'Short';
                const unrealizedUsd = isShort ? ((avg - last) * qty) : ((last - avg) * qty);
                if (isUs && qty > 0 && avg > 0 && last > 0 && unrealizedUsd < 0) {
                    const lossUsd = unrealizedUsd; // negative
                    const lossKrw = Math.round(Math.abs(lossUsd) * fx);
                    out.push({
                        code,
                        name: w.name || code,
                        avgPrice: avg,
                        lastPrice: last,
                        qty,
                        lossUsd: Number(lossUsd.toFixed(2)),
                        lossKrw,
                    });
                }
            });
            return out.sort((a, b) => b.lossKrw - a.lossKrw);
        } catch (e) {
            return [];
        }
    }

    function renderUsTaxCalculator(el) {
        syncCalcFromStorage(false);
        const fxMetaNow = getUsdKrwMeta();
        if (!taxCalcState.fxCustom) {
            if (fxMetaNow.source !== 'fallback' && fxMetaNow.rate > 900 && fxMetaNow.rate < 2500) {
                taxCalcState.fxRate = fxMetaNow.rate;
                taxCalcState.fxSource = fxMetaNow.source;
                taxCalcState.fxUpdatedAt = fxMetaNow.updatedAt || null;
            } else if (!taxCalcState.fxSource || taxCalcState.fxSource === 'fallback') {
                taxCalcState.fxSource = 'fallback';
                taxCalcState.fxUpdatedAt = null;
            }
        } else {
            taxCalcState.fxSource = 'manual';
        }
        saveCalcSuite();
        const fx = Number(taxCalcState.fxRate) || fxMetaNow.rate || 1380;
        const effectiveFxMeta = taxCalcState.fxCustom
            ? { rate: fx, source: 'manual', updatedAt: null }
            : (fxMetaNow.source !== 'fallback'
                ? fxMetaNow
                : { rate: fx, source: taxCalcState.fxSource || 'fallback', updatedAt: taxCalcState.fxUpdatedAt || null });
        const fxHonestLabel = formatFxSourceLabel(effectiveFxMeta, !!taxCalcState.fxCustom, fx);
        let totalGainUsd = 0, totalLossUsd = 0;
        taxCalcState.rows.forEach(r => {
            const v = Number(r.gainUsd) || 0;
            if (v >= 0) totalGainUsd += v; else totalLossUsd += v;
        });
        const netUsd = totalGainUsd + totalLossUsd;
        const netKrw = Math.round(netUsd * fx);
        const deduction = 2500000;
        const taxBase = Math.max(0, netKrw - deduction);
        const natTax = Math.round(taxBase * 0.20);
        const locTax = Math.round(taxBase * 0.02);
        const totalTax = natTax + locTax;
        const effRate = netKrw > 0 ? (totalTax / netKrw) * 100 : 0;

        // U2 #7: 워치리스트 평가손실 미국주식 스캔 → 연말 손익통산(절세) 도우미 (이미 상단 rows에 반영된 종목 중복 제외)
        const existingTaxCodes = new Set();
        taxCalcState.rows.forEach(r => {
            if (!r) return;
            if (r.code) existingTaxCodes.add(String(r.code).trim().toUpperCase());
            const m = String(r.name || '').trim().toUpperCase().match(/^([A-Z][A-Z0-9.\-]{0,9})(?:\s|\(|$)/);
            if (m && m[1]) existingTaxCodes.add(m[1]);
        });
        const allTlhList = getWatchlistUsLossHarvestCandidates(fx);
        const tlhList = allTlhList.filter(h => !existingTaxCodes.has(String(h.code || '').toUpperCase()));
        const alreadyAppliedTlhCount = allTlhList.length - tlhList.length;
        const totalUnrealizedLossKrw = tlhList.reduce((s, x) => s + x.lossKrw, 0);
        const offsetableKrw = Math.min(taxBase, totalUnrealizedLossKrw);
        const potentialTaxSaveKrw = Math.round(offsetableKrw * 0.22);

        el.innerHTML = `
            <div class="dj-calc-grid">
                <div class="dj-panel">
                    <div class="dj-panel-title">
                        <span>🇺🇸 연간 미국주식 실현손익 입력 (손익통산)</span>
                        <span class="dj-suite-badge">250만원 기본공제 · 22%</span>
                    </div>
                    <div style="margin-bottom:12px;">
                        <label class="dj-field-lbl">적용 원/달러 환율 · <span id="dj-tax-fx-badge" data-fx-source="${esc(effectiveFxMeta.source)}">${esc(fxHonestLabel)}</span></label>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <input type="number" class="dj-input" id="dj-tax-fx" value="${fx.toFixed(1)}" step="1" style="flex:1;">
                            <button type="button" class="dj-btn-secondary" id="dj-tax-fx-reset" style="white-space:nowrap; padding:7px 10px; font-size:11.5px;" title="수동 환율 입력을 해제하고 실시간/캐시 환율로 자동 동기화">🔄 자동 환율 복원</button>
                        </div>
                    </div>
                    ${taxCalcState.rows.map((r, i) => `
                        <div class="dj-calc-stage-row dj-tax-stage-row">
                            <input type="text" class="dj-input" data-tax-f="name" data-idx="${i}" value="${esc(r.name)}" placeholder="종목명">
                            <input type="number" class="dj-input" data-tax-f="gainUsd" data-idx="${i}" value="${r.gainUsd}" step="100" placeholder="실현손익($, 손실은 음수)">
                            <button type="button" class="dj-btn-danger-icon" data-tax-del="${i}">✕</button>
                        </div>
                    `).join('')}
                    <div style="display:flex; flex-wrap:wrap; gap:8px;">
                        <button type="button" class="dj-btn-secondary" id="dj-tax-add">+ 종목 실현손익 추가</button>
                        <button type="button" class="dj-btn-secondary" id="dj-tax-from-journal">📥 올해 매매일지 미국주 자동 집계</button>
                    </div>
                </div>

                <div class="dj-panel">
                    <div class="dj-panel-title">🧾 예상 양도소득세 산출 (익년 5월 신고)</div>
                    <div class="dj-kpi-grid dj-grid-2col">
                        <div class="dj-kpi-card">
                            <span class="k-lbl">연간 순실현손익 (손익통산 후)</span>
                            <span class="k-val ${netKrw >= 0 ? 'dj-pos' : 'dj-neg'}">${fmtNum(netKrw)}원</span>
                            <span class="k-sub">$${fmtNum(netUsd, 0)} (이익 +$${fmtNum(totalGainUsd, 0)} / 손실 $${fmtNum(totalLossUsd, 0)})</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">최종 납부 예상 세액 (22%)</span>
                            <span class="k-val dj-amb">${fmtNum(totalTax)}원</span>
                            <span class="k-sub">양도세 ${fmtNum(natTax)}원 + 지방세 ${fmtNum(locTax)}원</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">과세표준 (250만 원 공제 후)</span>
                            <span class="k-val">${fmtNum(taxBase)}원</span>
                            <span class="k-sub">실효세율 ${effRate.toFixed(2)}%</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">세후 순수익</span>
                            <span class="k-val dj-em">${fmtNum(netKrw - totalTax)}원</span>
                            <span class="k-sub">매년 1/1~12/31 결제일 기준</span>
                        </div>
                    </div>
                    ${taxBase > 0 ? `
                        <div class="dj-warn-banner">
                            💡 <strong>연말 절세 팁:</strong> 현재 과세표준이 <strong>${fmtNum(taxBase)}원</strong>입니다. 계좌 내 평가손실 중인 미국주식을 연말(결제일 T+1 기준) 전 매도해 손실을 확정하면, 손실금액의 <strong>22%</strong>만큼 세금을 즉시 절감할 수 있습니다.
                        </div>
                    ` : `
                        <div class="dj-ok-banner">
                            ✅ 연간 순실현이익이 기본공제 250만 원 이하이므로 납부할 양도소득세가 <strong>0원</strong>입니다.
                        </div>
                    `}
                </div>
            </div>

            <!-- U2 #7: 연말 손익통산(절세) 도우미 카드 -->
            <div class="dj-panel" id="dj-tax-harvest-card" style="margin-top:14px;">
                <div class="dj-panel-title">
                    <span>💡 연말 손익통산(절세) 도우미 · 워치리스트 평가손실 미국주 스캔</span>
                    <span class="dj-suite-badge ${potentialTaxSaveKrw > 0 ? 'dj-suite-badge-ok' : ''}">
                        ${potentialTaxSaveKrw > 0 ? `최대 ${fmtNum(potentialTaxSaveKrw)}원 절세 가능` : '실시간 워치리스트 연동'}
                    </span>
                </div>
                ${tlhList.length > 0 ? `
                    <div class="dj-kpi-grid" style="grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); margin-bottom:12px;">
                        <div class="dj-kpi-card">
                            <span class="k-lbl">손실 확정 가능 미국주</span>
                            <span class="k-val">${tlhList.length}종목</span>
                            <span class="k-sub">현재가 &lt; 평단가 보유 기준</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">총 평가손실 규모 (환산)</span>
                            <span class="k-val dj-neg">-${fmtNum(totalUnrealizedLossKrw)}원</span>
                            <span class="k-sub">-$${fmtNum(tlhList.reduce((s, x) => s + Math.abs(x.lossUsd), 0), 2)}</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">250만 초과 과세표준 상계액</span>
                            <span class="k-val">${fmtNum(offsetableKrw)}원</span>
                            <span class="k-sub">현재 과세표준 ${fmtNum(taxBase)}원 대비</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">연말 매도 시 예상 절세액 (22%)</span>
                            <span class="k-val dj-em">${fmtNum(potentialTaxSaveKrw)}원</span>
                            <span class="k-sub">${taxBase > 0 ? '손익통산 즉시 절감 효과' : '현재 과세표준 0원'}</span>
                        </div>
                    </div>
                    <div class="dj-table-wrap" style="margin-bottom:10px;">
                        <table class="dj-table">
                            <thead>
                                <tr>
                                    <th>종목</th>
                                    <th class="right">보유수량</th>
                                    <th class="right">평단가 → 현재가</th>
                                    <th class="right">평가손실 ($)</th>
                                    <th class="right">환산 손실 (원)</th>
                                    <th class="right">개별 절세효과(22%)</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${tlhList.map(h => `
                                    <tr>
                                        <td><strong>${esc(h.code)}</strong> <span class="dj-muted">${esc(h.name !== h.code ? h.name : '')}</span></td>
                                        <td class="right">${fmtNum(h.qty, 2)}주</td>
                                        <td class="right">$${fmtNum(h.avgPrice, 2)} → $${fmtNum(h.lastPrice, 2)}</td>
                                        <td class="right dj-neg" style="font-weight:800;">-$${fmtNum(Math.abs(h.lossUsd), 2)}</td>
                                        <td class="right dj-neg">-${fmtNum(h.lossKrw)}원</td>
                                        <td class="right dj-em" style="font-weight:800;">${fmtNum(Math.round(h.lossKrw * 0.22))}원</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
                        <button type="button" class="dj-btn-primary" id="dj-tax-apply-harvest">📥 손실 종목 상단 시뮬레이션에 반영</button>
                        ${alreadyAppliedTlhCount > 0 ? `<span class="dj-suite-badge dj-suite-badge-ok">이미 상단 반영 ${alreadyAppliedTlhCount}종목 중복 제외됨</span>` : ''}
                        <span class="dj-muted" style="font-size:11.5px;">* 미국주식은 T+1 결제 기준이므로 연말 마지막 거래일 최소 1영업일 전 체결 필요</span>
                    </div>
                ` : `
                    <div class="dj-list-row dj-muted" style="padding:12px;">
                        ${alreadyAppliedTlhCount > 0
                            ? `✅ 워치리스트의 평가손실 미국주식 ${alreadyAppliedTlhCount}종목이 이미 상단 양도세 시뮬레이션에 모두 반영되어 있습니다. (중복 합산 차단됨)`
                            : `워치리스트에 현재 평가손실 중인 미국주식(수량 &gt; 0, 현재가 &lt; 평단가)이 없습니다. 워치리스트에 보유 미국주식을 등록하면 연말 손익통산 절세 가능 금액을 자동 계산해 드립니다.`}
                    </div>
                `}
            </div>
        `;

        const fxInp = el.querySelector('#dj-tax-fx');
        if (fxInp) fxInp.addEventListener('change', () => {
            taxCalcState.fxRate = Number(fxInp.value) || getLiveUsdKrw();
            taxCalcState.fxCustom = true;
            taxCalcState.fxSource = 'manual';
            taxCalcState.fxUpdatedAt = null;
            renderUsTaxCalculator(el);
        });
        const fxResetBtn = el.querySelector('#dj-tax-fx-reset');
        if (fxResetBtn) fxResetBtn.addEventListener('click', async () => {
            taxCalcState.fxCustom = false;
            let meta = getUsdKrwMeta();
            if (meta.source === 'fallback') {
                await ensureSuiteDatasets();
                meta = getUsdKrwMeta();
            }
            if (meta.rate > 900 && meta.rate < 2500) {
                taxCalcState.fxRate = meta.rate;
                taxCalcState.fxSource = meta.source;
                taxCalcState.fxUpdatedAt = meta.updatedAt || null;
            }
            if (el && el.isConnected) renderUsTaxCalculator(el);
        });
        if (!taxCalcState.fxCustom && effectiveFxMeta.source === 'fallback' && !memCache.marketIndices) {
            ensureSuiteDatasets().then(() => {
                if (taxCalcState.fxCustom || !el || !el.isConnected) return;
                const hydrated = getUsdKrwMeta();
                if (hydrated.source !== 'fallback' && hydrated.rate > 900 && hydrated.rate < 2500) {
                    taxCalcState.fxRate = hydrated.rate;
                    taxCalcState.fxSource = hydrated.source;
                    taxCalcState.fxUpdatedAt = hydrated.updatedAt || null;
                    renderUsTaxCalculator(el);
                }
            });
        }
        el.querySelectorAll('[data-tax-f]').forEach(inp => {
            inp.addEventListener('change', () => {
                const idx = Number(inp.getAttribute('data-idx'));
                const f = inp.getAttribute('data-tax-f');
                taxCalcState.rows[idx][f] = f === 'gainUsd' ? (Number(inp.value) || 0) : inp.value;
                renderUsTaxCalculator(el);
            });
        });
        el.querySelectorAll('[data-tax-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (taxCalcState.rows.length <= 1) return;
                taxCalcState.rows.splice(Number(btn.getAttribute('data-tax-del')), 1);
                renderUsTaxCalculator(el);
            });
        });
        const addBtn = el.querySelector('#dj-tax-add');
        if (addBtn) addBtn.addEventListener('click', () => { taxCalcState.rows.push({ name: '신규 종목', gainUsd: 1000 }); renderUsTaxCalculator(el); });
        const harvestBtn = el.querySelector('#dj-tax-apply-harvest');
        if (harvestBtn && tlhList.length > 0) {
            harvestBtn.addEventListener('click', () => {
                tlhList.forEach(h => {
                    const codeUp = String(h.code || '').toUpperCase();
                    const tagName = `${codeUp} (손익통산 후보)`;
                    const existing = taxCalcState.rows.find(r =>
                        (r.code && String(r.code).toUpperCase() === codeUp) || r.name === tagName
                    );
                    if (existing) {
                        existing.code = codeUp;
                        existing.gainUsd = h.lossUsd;
                    } else {
                        taxCalcState.rows.push({ code: codeUp, name: tagName, gainUsd: h.lossUsd });
                    }
                });
                renderUsTaxCalculator(el);
            });
        }
        const impBtn = el.querySelector('#dj-tax-from-journal');
        if (impBtn) {
            impBtn.addEventListener('click', () => {
                try {
                    const tdb = JSON.parse(localStorage.getItem(TRADER_DB_KEY) || '{}');
                    const curYear = getKstNowParts().ymd.slice(0, 4);
                    const list = (Array.isArray(tdb.journal) ? tdb.journal : []).filter(j => {
                        if (!j || j.isSample || j.isReplay || j.id === 'journal-sample-1' || String(j.id || '').startsWith('blind_') || String(j.id || '').startsWith('journal-replay-')) return false;
                        if (j.status === 'snapshot' || Number(j.shares || 0) <= 0) return false;
                        // 해외선물(CME Futures) 및 가상자산(Crypto)은 미국주식 양도세 집계에서 명시 제외
                        const mkt = String(j.market || '').trim();
                        if (mkt === 'CME Futures' || mkt === 'Crypto' || /CME|FUT|CRYPTO|COIN/i.test(mkt)) return false;
                        const dt = String(j.exitDate || j.entryDate || '');
                        const isUs = isUsStockSafe({ code: j.stockCode, market: mkt, currency: j.currency });
                        return isUs && (!dt || dt.startsWith(curYear));
                    });
                    if (!list.length) {
                        alert(`${curYear}년 매매일지에 기록된 미국주식 거래가 없습니다.`);
                        return;
                    }
                    const grouped = new Map();
                    list.forEach(j => {
                        const codeUp = String(j.stockCode || '').trim().toUpperCase();
                        const nm = j.stockName || codeUp || 'US종목';
                        const key = codeUp || nm;
                        const prev = grouped.get(key) || { code: codeUp, name: nm, gainUsd: 0 };
                        prev.gainUsd += (Number(j.pnlAmount) || 0);
                        grouped.set(key, prev);
                    });
                    taxCalcState.rows = Array.from(grouped.values()).map(item => ({
                        code: item.code || undefined,
                        name: item.name,
                        gainUsd: Number(item.gainUsd.toFixed(2))
                    }));
                    if (!taxCalcState.fxCustom) {
                        const fm = getUsdKrwMeta();
                        if (fm.rate > 900 && fm.rate < 2500) {
                            taxCalcState.fxRate = fm.rate;
                            taxCalcState.fxSource = fm.source;
                            taxCalcState.fxUpdatedAt = fm.updatedAt || null;
                        }
                    }
                    renderUsTaxCalculator(el);
                } catch (e) {}
            });
        }
    }

    function renderDividendCompoundCalculator(el) {
        syncCalcFromStorage(false);
        saveCalcSuite();
        const isLight = document.body && document.body.classList.contains('light-theme');
        const svgAxisClr = isLight ? '#475569' : '#94a3b8';
        const svgAssetClr = isLight ? '#047857' : '#34d399';
        const svgPrinClr = isLight ? '#1d4ed8' : '#60a5fa';
        const init = Math.max(0, Number(divCalcState.initMan) || 0) * 10000;
        const monthly = Math.max(0, Number(divCalcState.monthlyMan) || 0) * 10000;
        const yld = Math.max(0, Math.min(100, Number(divCalcState.divYield) || 0)) / 100;
        const grwPctClamped = Math.max(-50, Math.min(50, Number(divCalcState.priceGrowth) || 0));
        const grw = grwPctClamped / 100;
        const yrs = Math.max(1, Math.min(35, Math.round(Number(divCalcState.years) || 10)));
        const taxRate = divCalcState.taxFree ? 0 : 0.154;

        let asset = init;
        let principal = init;
        let cumCashDiv = 0;
        const yearly = [];
        for (let y = 1; y <= yrs; y++) {
            for (let m = 0; m < 12; m++) {
                asset += monthly;
                principal += monthly;
                asset = Math.max(0, asset * (1 + grw / 12));
                const monthDivNet = asset * (yld / 12) * (1 - taxRate);
                if (divCalcState.drip) {
                    asset += monthDivNet;
                } else {
                    cumCashDiv += monthDivNet;
                }
            }
            const netMonthlyDiv = (asset * yld * (1 - taxRate)) / 12;
            const totalWealth = asset + cumCashDiv;
            yearly.push({
                year: y,
                principal,
                asset,
                cumCashDiv,
                totalWealth,
                profit: totalWealth - principal,
                netMonthlyDiv,
            });
        }

        const last = yearly[yearly.length - 1];
        // SVG 스택드 성장 차트 (비재투자 시 누적 현금배당 포함 총 자산 기준)
        const W = 680, H = 190, padL = 56, padR = 16, padT = 16, padB = 24;
        const plotYearly = yearly.length === 1
            ? [{ year: 0, totalWealth: init, asset: init, principal: init }, ...yearly]
            : yearly;
        const maxA = Math.max(1, ...plotYearly.map(d => Math.max(Number(d.totalWealth) || 0, Number(d.principal) || 0)));
        const xOf = (i) => padL + (i / Math.max(1, plotYearly.length - 1)) * (W - padL - padR);
        const yOf = (v) => padT + (1 - v / maxA) * (H - padT - padB);
        const aPts = plotYearly.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.totalWealth).toFixed(1)}`).join(' ');
        const pPts = plotYearly.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.principal).toFixed(1)}`).join(' ');
        const aArea = `${padL},${H - padB} ${aPts} ${W - padR},${H - padB}`;
        const pArea = `${padL},${H - padB} ${pPts} ${W - padR},${H - padB}`;

        el.innerHTML = `
            <div class="dj-calc-grid">
                <div class="dj-panel">
                    <div class="dj-panel-title">💰 월배당 · 복리 자산 시뮬레이션 설정</div>
                    <div class="dj-controls-grid dj-grid-2col">
                        <div>
                            <label class="dj-field-lbl">초기 투자금 (만 원)</label>
                            <input type="number" class="dj-input" id="dj-div-init" value="${divCalcState.initMan}" step="500">
                        </div>
                        <div>
                            <label class="dj-field-lbl">매월 적립금 (만 원)</label>
                            <input type="number" class="dj-input" id="dj-div-mo" value="${divCalcState.monthlyMan}" step="10">
                        </div>
                        <div>
                            <label class="dj-field-lbl">연 배당수익률 (%)</label>
                            <input type="number" class="dj-input" id="dj-div-yld" value="${divCalcState.divYield}" step="0.5">
                        </div>
                        <div>
                            <label class="dj-field-lbl">연 주가 상승률 (%)</label>
                            <input type="number" class="dj-input" id="dj-div-grw" value="${divCalcState.priceGrowth}" step="0.5">
                        </div>
                        <div>
                            <label class="dj-field-lbl">투자 기간 (년, 1~35)</label>
                            <input type="number" class="dj-input" id="dj-div-yrs" value="${divCalcState.years}" min="1" max="35">
                        </div>
                        <div>
                            <label class="dj-field-lbl">과세 유형</label>
                            <select class="dj-select" id="dj-div-tax">
                                <option value="0" ${!divCalcState.taxFree ? 'selected' : ''}>일반계좌 (배당소득세 15.4%)</option>
                                <option value="1" ${divCalcState.taxFree ? 'selected' : ''}>ISA · 연금저축 (비과세 0%)</option>
                            </select>
                        </div>
                    </div>
                    <label class="dj-check-item" style="margin-top:6px;">
                        <input type="checkbox" id="dj-div-drip" ${divCalcState.drip ? 'checked' : ''}>
                        <span>배당금 전액 자동 재투자 (DRIP 복리 효과 활성화)</span>
                    </label>
                </div>

                <div class="dj-panel">
                    <div class="dj-panel-title">📈 ${yrs}년 후 예상 자산 & 세후 월배당</div>
                    <div class="dj-kpi-grid dj-grid-2col">
                        <div class="dj-kpi-card">
                            <span class="k-lbl">${divCalcState.drip ? `${yrs}년 후 최종 평가자산` : `${yrs}년 후 총 자산 (평가 + 현금배당)`}</span>
                            <span class="k-val dj-em">${(last.totalWealth / 1e8).toFixed(2)}억 원</span>
                            <span class="k-sub">${divCalcState.drip
                                ? `원금 ${(last.principal / 1e8).toFixed(2)}억 + 수익 ${(last.profit / 1e8).toFixed(2)}억`
                                : `평가 ${(last.asset / 1e8).toFixed(2)}억 + 누적 현금배당 ${(last.cumCashDiv / 1e8).toFixed(2)}억 · 총수익 ${(last.profit >= 0 ? '+' : '')}${(last.profit / 1e8).toFixed(2)}억`}</span>
                        </div>
                        <div class="dj-kpi-card">
                            <span class="k-lbl">${yrs}년 차 세후 월 수령 배당금</span>
                            <span class="k-val dj-amb">월 ${fmtNum(Math.round(last.netMonthlyDiv / 10000))}만 원</span>
                            <span class="k-sub">${divCalcState.drip
                                ? `연간 세후 ${fmtNum(Math.round((last.netMonthlyDiv * 12) / 10000))}만 원`
                                : `연간 세후 ${fmtNum(Math.round((last.netMonthlyDiv * 12) / 10000))}만 · 누적 현금배당 ${fmtNum(Math.round(last.cumCashDiv / 10000))}만 원`}</span>
                        </div>
                    </div>
                    <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:195px; display:block;" aria-label="복리 자산 성장 차트">
                        <polygon points="${aArea}" fill="rgba(16,185,129,0.22)"/>
                        <polygon points="${pArea}" fill="rgba(59,130,246,0.22)"/>
                        <polyline points="${aPts}" fill="none" stroke="${svgAssetClr}" stroke-width="2.5"/>
                        <polyline points="${pPts}" fill="none" stroke="${svgPrinClr}" stroke-width="2" stroke-dasharray="4 3"/>
                        <text x="${padL - 6}" y="${padT + 6}" text-anchor="end" font-size="10" fill="${svgAxisClr}">${(maxA / 1e8).toFixed(1)}억</text>
                        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="${svgAxisClr}">0</text>
                        <text x="${padL}" y="${H - 6}" font-size="10" fill="${svgAxisClr}">${yrs === 1 ? '시작(0년)' : '1년차'}</text>
                        <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10" fill="${svgAxisClr}">${yrs}년차</text>
                        <text x="${padL + 8}" y="${padT + 10}" font-size="11" font-weight="700" fill="${svgAssetClr}">${divCalcState.drip ? '● 최종 평가자산' : '● 총 자산 (평가+현금배당)'}</text>
                        <text x="${divCalcState.drip ? padL + 115 : padL + 165}" y="${padT + 10}" font-size="11" font-weight="700" fill="${svgPrinClr}">--- 누적 납입원금</text>
                    </svg>
                </div>
            </div>
        `;

        const bind = (id, key, fn) => {
            const x = el.querySelector(id);
            if (x) x.addEventListener('change', () => { divCalcState[key] = fn(x); renderDividendCompoundCalculator(el); });
        };
        bind('#dj-div-init', 'initMan', x => Number(x.value) || 0);
        bind('#dj-div-mo', 'monthlyMan', x => Number(x.value) || 0);
        bind('#dj-div-yld', 'divYield', x => Number(x.value) || 0);
        bind('#dj-div-grw', 'priceGrowth', x => Number(x.value) || 0);
        bind('#dj-div-yrs', 'years', x => Number(x.value) || 10);
        bind('#dj-div-tax', 'taxFree', x => x.value === '1');
        bind('#dj-div-drip', 'drip', x => !!x.checked);
    }

    function attachCalculatorSuiteTabs(workspace) {
        if (!workspace || workspace.querySelector('#dj-calc-tabs')) return;
        syncCalcFromStorage(false);
        const originalNodes = Array.from(workspace.childNodes);
        const origWrap = document.createElement('div');
        origWrap.id = 'dj-calc-orig-pane';
        originalNodes.forEach(n => origWrap.appendChild(n));

        const subWrap = document.createElement('div');
        subWrap.id = 'dj-calc-sub-pane';
        subWrap.style.display = 'none';

        const tabBar = document.createElement('div');
        tabBar.id = 'dj-calc-tabs';
        tabBar.className = 'dj-suite-tabs';
        tabBar.innerHTML = `
            <button type="button" class="dj-suite-tab-btn active" data-ctab="risk">🛡️ 리스크 · 포지션 사이징</button>
            <button type="button" class="dj-suite-tab-btn" data-ctab="avg">📉 물타기 · 평단가 계산기</button>
            <button type="button" class="dj-suite-tab-btn" data-ctab="tax">🇺🇸 미국주식 양도세 (250만 공제)</button>
            <button type="button" class="dj-suite-tab-btn" data-ctab="div">💰 월배당 · 복리 시뮬레이터</button>
        `;

        workspace.innerHTML = '';
        workspace.appendChild(tabBar);
        workspace.appendChild(origWrap);
        workspace.appendChild(subWrap);

        let _calcTabSeq = 0;
        const activate = async (tab, pushUrl = true) => {
            const myTabSeq = ++_calcTabSeq;
            tabBar.querySelectorAll('.dj-suite-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-ctab') === tab));
            if (pushUrl) {
                try {
                    const u = new URL(window.location.href);
                    if (tab && tab !== 'risk') u.searchParams.set('sub', tab);
                    else u.searchParams.delete('sub');
                    window.history.replaceState(window.history.state || {}, '', u.toString());
                } catch (e) {}
            }
            if (tab === 'risk') {
                origWrap.style.display = '';
                subWrap.style.display = 'none';
                if (pushUrl && typeof window.dajavataUpdateSeoMeta === 'function') {
                    window.dajavataUpdateSeoMeta('리스크 · 포지션 사이징 계산기', '다자바타 1R 리스크·손익분기·1호가 민감도 계산기');
                }
                return;
            }
            syncCalcFromStorage(false);
            origWrap.style.display = 'none';
            subWrap.style.display = '';
            if (tab === 'avg') {
                if (typeof window.dajavataUpdateSeoMeta === 'function') {
                    window.dajavataUpdateSeoMeta('물타기 · 평단가 계산기', '다자바타 분할매수 물타기 및 목표 수익률 평단가 계산기');
                }
                renderAvgCalculator(subWrap);
            } else if (tab === 'tax') {
                if (typeof window.dajavataUpdateSeoMeta === 'function') {
                    window.dajavataUpdateSeoMeta('미국주식 양도세 계산기 (250만 공제)', '다자바타 미국주식 양도소득세 250만원 기본공제 시뮬레이터');
                }
                await ensureSuiteDatasets();
                if (myTabSeq !== _calcTabSeq || !subWrap.isConnected) return;
                const fxMeta = getUsdKrwMeta();
                if (!taxCalcState.fxCustom && fxMeta.source !== 'fallback' && fxMeta.rate > 900 && fxMeta.rate < 2500) {
                    taxCalcState.fxRate = fxMeta.rate;
                    taxCalcState.fxSource = fxMeta.source;
                    taxCalcState.fxUpdatedAt = fxMeta.updatedAt || null;
                }
                renderUsTaxCalculator(subWrap);
            } else if (tab === 'div') {
                if (typeof window.dajavataUpdateSeoMeta === 'function') {
                    window.dajavataUpdateSeoMeta('월배당 · 복리 시뮬레이터', '다자바타 배당 재투자(DRIP) 장기 복리 시뮬레이터');
                }
                renderDividendCompoundCalculator(subWrap);
            }
        };

        tabBar.querySelectorAll('.dj-suite-tab-btn').forEach(b => {
            b.addEventListener('click', () => activate(b.getAttribute('data-ctab'), true));
        });

        try {
            const sp = new URLSearchParams(window.location.search);
            const sub = sp.get('sub');
            if (sub === 'avg' || sub === 'tax' || sub === 'div') activate(sub, false);
        } catch (e) {}
    }

    // Vault v3 복원 시 X-Ray 및 계산기 스위트 메모리 상태 자동 재동기화
    window.addEventListener('dajavata:vault-restored', () => {
        reloadFromStorage();
    });

    // 외부 공개 API
    // [v140 P1-09] Subscribe to live USD/KRW FX broadcast for US Tax Calculator
    window.addEventListener('dajavata:fx-updated', (ev) => {
        try {
            const det = ev && ev.detail;
            const px = det ? Number(det.rate || 0) : 0;
            if (px > 900 && px < 2500 && !taxCalcState.fxCustom) {
                taxCalcState.fxRate = px;
                taxCalcState.fxSource = det.source || 'live';
                taxCalcState.fxUpdatedAt = det.updatedAt || null;
            }
        } catch (e) {}
    });

    // [v149 P1-18·19·20 / A1] 퀀트 허브 → 포트폴리오 X-Ray 비파괴 임시 비교 세션 + 최대 나머지 100% 배분 + 즉시 실행
    function normalizeWeightsTo100(items) {
        const n = items.length;
        if (!n) return [];
        const rawW = items.map(h => Math.max(0, Number(h.weight) || 0));
        const sumRaw = rawW.reduce((a, b) => a + b, 0);
        const effW = sumRaw > 0 ? rawW : items.map(() => 1);
        const effSum = effW.reduce((a, b) => a + b, 0);
        if (n >= 100) {
            return items.map((h, i) => ({ ...h, weight: i < 100 ? 1 : 0 })).filter(h => h.weight > 0);
        }
        const remPool = 100 - n;
        const exact = effW.map(w => (w / effSum) * remPool);
        const floors = exact.map(v => Math.floor(v));
        const leftover = remPool - floors.reduce((a, b) => a + b, 0);
        const order = exact.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac);
        for (let k = 0; k < leftover && k < order.length; k++) {
            floors[order[k].i] += 1;
        }
        return items.map((h, i) => ({ ...h, weight: 1 + floors[i] }));
    }

    function openXrayWithHoldings(rawHoldings, labelOrOpts = '') {
        try {
            const optsObj = (labelOrOpts && typeof labelOrOpts === 'object') ? labelOrOpts : null;
            const label = optsObj ? String(optsObj.label || '3-ETF 비교 포트폴리오') : String(labelOrOpts || '');
            const cleaned = (Array.isArray(rawHoldings) ? rawHoldings : [])
                .map(h => {
                    const code = String(h.code || h.ticker || h.symbol || '').trim().toUpperCase();
                    return {
                        code,
                        name: String(h.name || code).trim(),
                        weight: Number(h.weight || 0),
                        isUs: h.isUs != null ? Boolean(h.isUs) : isUsStockSafe(code)
                    };
                })
                .filter(h => h.code);
            if (!cleaned.length) return false;
            const normalized = normalizeWeightsTo100(cleaned);
            if (!xrayState.compareSession) {
                syncXRayFromStorage(false);
                xrayState.compareSession = {
                    label: label || '비교 포트폴리오',
                    savedBackup: {
                        holdings: xrayState.holdings.map(h => ({ ...h })),
                        userEdited: !!xrayState.userEdited,
                        days: xrayState.days,
                        initialMan: xrayState.initialMan,
                        monthlyMan: xrayState.monthlyMan,
                        rebalance: xrayState.rebalance,
                        benchmark: xrayState.benchmark,
                        fxMode: xrayState.fxMode
                    }
                };
            } else {
                xrayState.compareSession.label = label || '비교 포트폴리오';
            }
            if (optsObj) {
                if (Number(optsObj.years) > 0) xrayState.days = Math.round(Number(optsObj.years) * 252);
                if (Number.isFinite(Number(optsObj.lumpMan)) && Number(optsObj.lumpMan) >= 10) xrayState.initialMan = Number(optsObj.lumpMan);
                if (Number.isFinite(Number(optsObj.monthlyMan)) && Number(optsObj.monthlyMan) >= 0) xrayState.monthlyMan = Number(optsObj.monthlyMan);
                if (optsObj.fxMode === 'unhedged') xrayState.fxMode = 'exposed';
                else if (optsObj.fxMode === 'hedged') xrayState.fxMode = 'hedged';
            }
            xrayState.holdings = normalized;
            xrayState.blViews = {};
            xrayState.allocMode = 'current';
            xrayState.result = null;
            xrayState.error = '';

            const triggerMountAndRun = (tries = 0) => {
                const xBtn = document.querySelector('#dj-analytics-tabs [data-atab="xray"]');
                const xrayWrap = document.getElementById('dj-analytics-xray-pane');
                if (!xBtn || !xrayWrap) {
                    if (tries < 20) setTimeout(() => triggerMountAndRun(tries + 1), 60);
                    return;
                }
                xBtn.click();
                xrayWrap.dataset.rendered = '1';
                renderPortfolioXRay(xrayWrap);
                const runBtn = xrayWrap.querySelector('#dj-xr-run');
                if (runBtn && !xrayState.loading) {
                    runBtn.click();
                }
                if (label && typeof window.showToast === 'function') {
                    window.showToast(`🧪 [${label}] 임시 비교 세션으로 불러왔습니다 (기존 보유 안전 보존).`);
                }
            };

            if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                Promise.resolve(window.TraderRoom.navigate('trader-analytics')).then(() => {
                    setTimeout(() => triggerMountAndRun(0), 50);
                });
            } else {
                setTimeout(() => triggerMountAndRun(0), 50);
            }
            return true;
        } catch (e) {
            console.warn('openXrayWithHoldings error:', e);
            return false;
        }
    }

    // [v166 U-01 / v167 P1-04] Re-render visible X-Ray or invalidate hidden X-Ray when Dark/Light theme toggles
    if (!window._djSuiteThemeListenerBound) {
        window._djSuiteThemeListenerBound = true;
        window.addEventListener('dajavata:theme-changed', () => {
            try {
                const xrayWrap = document.getElementById('dj-analytics-xray-pane');
                if (xrayWrap && xrayWrap.dataset.rendered === '1') {
                    if (xrayWrap.offsetParent !== null) {
                        renderPortfolioXRay(xrayWrap);
                    } else {
                        xrayWrap.dataset.rendered = '';
                    }
                }
                const divPane = document.getElementById('dj-calc-sub-pane');
                const isDivActive = !!document.querySelector('#dj-calc-tabs [data-ctab="div"].active');
                if (isDivActive && divPane && divPane.offsetParent !== null && typeof renderDividendCompoundCalculator === 'function') {
                    renderDividendCompoundCalculator(divPane);
                }
            } catch (e) {}
        });
        // [v241 V21] Refresh X-Ray and drop stale Compare Session when Screener/Watchlist sends a new basket
        window.addEventListener('dajavata:xray-updated', () => {
            try {
                xrayState.compareSession = null;
                syncXRayFromStorage(true);
                const xrayWrap = document.getElementById('dj-analytics-xray-pane');
                if (xrayWrap && xrayWrap.offsetParent !== null) {
                    renderPortfolioXRay(xrayWrap);
                } else if (xrayWrap) {
                    xrayWrap.dataset.rendered = '';
                }
            } catch (e) {}
        });
    }

    window.DajavataSuite = {
        mountRoutineDesk,
        attachAnalyticsXRayTabs,
        attachCalculatorSuiteTabs,
        openSnapshotModal,
        openXrayWithHoldings,
        reloadFromStorage,
        getLiveUsdKrw,
        getUsdKrwMeta,
    };
})();
