/**
 * ============================================================================
 * DAJAVATA SIGNAL LAB (AI 차트 스캐너) ENGINE v5
 * - 코스피/코스닥/해외 전 종목(4,200개+) 실시간 검색 & 연동
 * - 네이버 증권 & FDR 실시간 캔들 차트 API 연동 (국내/해외)
 * - [신규] 스마트 머니 콘셉트 (ICT) 8대 구름대 (FVG, OB, IFVG, BPR) 엔진
 * - [신규] ICT 유동성 스윕 (BSL/SSL) & 기관 타점 신호 (Mitigation Buy/Sell)
 * - [신규] HTS 4대 급소 신호 (상승/하락 FVG, SSL/BSL Sweep V자 반등)
 * - [신규] HTS 표준 Wilder RSI(14) & RSI 이평선(MA 9) 골든크로스 스캐너
 * - [신규] 시장 분류 탭: 전체 / 코스피 / 코스닥 / 🇺🇸 해외 대표주 (NVDA, TSLA 등)
 * - [신규] 활성화된 ICT 구름대 및 타점 신호 실시간 분석 테이블 (from app3.py)
 * - 기본 차트 높이 780px + 마우스 드래그 상하/좌우 자유 조절
 * - 차트 좌측 12종 전문 드로잉 툴바 (추세선, 수평선, 박스, 측정자 등)
 * - 다자바타 트레이더 룸(리스크 계산기) 원클릭 연동 지원
 * ============================================================================
 */

(function () {
    'use strict';

    // -------------------------------------------------------------
    // 1. 타임프레임(주기) 정의 (총 15종)
    // -------------------------------------------------------------
    const TIMEFRAME_GROUPS = {
        minutes: [
            { id: '1m', label: '1분봉', short: '1분', minutes: 1 },
            { id: '3m', label: '3분봉', short: '3분', minutes: 3 },
            { id: '5m', label: '5분봉', short: '5분', minutes: 5 },
            { id: '10m', label: '10분봉', short: '10분', minutes: 10 },
            { id: '15m', label: '15분봉', short: '15분', minutes: 15 },
            { id: '30m', label: '30분봉', short: '30분', minutes: 30 },
            { id: '45m', label: '45분봉', short: '45분', minutes: 45 }
        ],
        hours: [
            { id: '1h', label: '1시간봉', short: '1시', hours: 1 },
            { id: '2h', label: '2시간봉', short: '2시', hours: 2 },
            { id: '4h', label: '4시간봉', short: '4시', hours: 4 },
            { id: '8h', label: '8시간봉', short: '8시', hours: 8 }
        ],
        periods: [
            { id: '1D', label: '일봉', short: '일봉' },
            { id: '1W', label: '주봉', short: '주봉' },
            { id: '1M', label: '월봉', short: '월봉' },
            { id: '1Y', label: '년봉', short: '년봉' }
        ]
    };

    // -------------------------------------------------------------
    // 2. 해외 대표 인기 종목 유니버스 (실시간 정규 시세 연동)
    // -------------------------------------------------------------
    const OVERSEAS_NAVER_MAP = {
        'NVDA': 'NVDA.O',
        'AAPL': 'AAPL.O',
        'TSLA': 'TSLA.O',
        'MSFT': 'MSFT.O',
        'AMZN': 'AMZN.O',
        'GOOGL': 'GOOGL.O',
        'META': 'META.O',
        'PLTR': 'PLTR.O',
        'QQQ': 'QQQ.O',
        'TQQQ': 'TQQQ.O',
        'SOXL': 'SOXL.K',
        'SPY': 'SPY',
        'TSM': 'TSM',
        'AVGO': 'AVGO.O',
        'AMD': 'AMD.O',
        'MU': 'MU.O',
        'ASML': 'ASML.O'
    };

    // [P0-10] 메타데이터와 관측 시세 완전 분리 (구버전 고정가·고정 시그널·고정 손절/목표가 제거)
    function makeFeaturedMeta(code, name, market, tradeAmount, theme) {
        return {
            code,
            name,
            market,
            price: null,
            change: null,
            changeRate: null,
            dailyChangeRate: null,
            volume: '-',
            tradeAmount,
            theme,
            strategy: null,
            strategyName: '분석 대기',
            signalStatus: 'pending',
            signalText: '실시간 시세 조회 대기',
            quoteStatus: 'pending',
            verificationLevel: 'pending',
            stopPrice: 0,
            targetPrice: 0,
            briefing: null
        };
    }

    const OVERSEAS_STOCKS = [
        makeFeaturedMeta('NVDA', '엔비디아 (NVIDIA)', 'NASDAQ', '시총 $3.48T', 'AI 가속기 / GPU'),
        makeFeaturedMeta('AAPL', '애플 (Apple)', 'NASDAQ', '시총 $3.55T', '애플 인텔리전스 / 빅테크'),
        makeFeaturedMeta('TSLA', '테슬라 (Tesla)', 'NASDAQ', '시총 $704.5B', '자율주행 FSD / 로보택시'),
        makeFeaturedMeta('MSFT', '마이크로소프트 (MSFT)', 'NASDAQ', '시총 $3.11T', '클라우드 / 코파일럿'),
        makeFeaturedMeta('AMZN', '아마존 (Amazon)', 'NASDAQ', '시총 $1.96T', '이커머스 / AWS'),
        makeFeaturedMeta('GOOGL', '알파벳 A (Google)', 'NASDAQ', '시총 $2.05T', '검색 / 제미나이 AI'),
        makeFeaturedMeta('META', '메타 플랫폼스 (Meta)', 'NASDAQ', '시총 $1.48T', '라마3 / 소셜미디어'),
        makeFeaturedMeta('PLTR', '팔란티어 (Palantir)', 'NYSE', '시총 $99.2B', 'AIP / 국방 데이터 AI'),
        makeFeaturedMeta('QQQ', '나스닥 100 ETF (QQQ)', 'NASDAQ', '순자산 $290B', '미국 테크 대표 지수'),
        makeFeaturedMeta('SOXL', '반도체 3배 롱 ETF (SOXL)', 'NYSE', '순자산 $11.5B', '필라델피아 반도체 3X'),
        makeFeaturedMeta('TQQQ', '나스닥 3배 롱 ETF (TQQQ)', 'NASDAQ', '순자산 $24.8B', '나스닥 100 3X 레버리지'),
        makeFeaturedMeta('SPY', 'S&P 500 ETF (SPY)', 'NYSE', '순자산 $580B', '미국 대형주 대표 지수'),
        makeFeaturedMeta('AVGO', '브로드컴 (Broadcom)', 'NASDAQ', '시총 $848.2B', '커스텀 ASIC / AI 네트워킹'),
        makeFeaturedMeta('TSM', 'TSMC ADR (TSM)', 'NYSE', '시총 $1.03T', '글로벌 1위 파운드리'),
        makeFeaturedMeta('AMD', 'AMD', 'NASDAQ', '시총 $253.4B', 'MI300X AI 칩 / CPU'),
        makeFeaturedMeta('MU', '마이크론 테크놀로지', 'NASDAQ', '시총 $122.1B', 'HBM3E / D램'),
        makeFeaturedMeta('ASML', 'ASML 홀딩 (ASML)', 'NASDAQ', '시총 $284.5B', 'EUV 노광장비 독점')
    ];
    window.OVERSEAS_STOCKS = OVERSEAS_STOCKS;

    // 기본 시그널 대표 종목 (국내 — 메타데이터 전용, 시세는 실시간 버스/스냅샷/캔들 수화 후 확정)
    const INITIAL_FEATURED_STOCKS = [
        makeFeaturedMeta('000660', 'SK하이닉스', 'KOSPI', '반도체 대형주', 'HBM3E / AI 반도체'),
        makeFeaturedMeta('196170', '알테오젠', 'KOSDAQ', '코스닥 대표주', '바이오 플랫폼 (SC제형)'),
        makeFeaturedMeta('000250', '삼천당제약', 'KOSDAQ', '코스닥 바이오', '경구용 GLP-1 / 시밀러'),
        makeFeaturedMeta('005380', '현대차', 'KOSPI', '자동차 대형주', '자동차 / 밸류업'),
        makeFeaturedMeta('000100', '유한양행', 'KOSPI', '제약 대형주', '폐암 신약 렉라자'),
        makeFeaturedMeta('005930', '삼성전자', 'KOSPI', '코스피 대장주', '반도체 대형주'),
        makeFeaturedMeta('042700', '한미반도체', 'KOSPI', '반도체 장비주', 'TC본더 / 반도체 장비')
    ];

    // -------------------------------------------------------------
    // 2-1. ICT 8대 구름대 정의 및 개별 설정 (from app3.py)
    // -------------------------------------------------------------
    const CLOUD_ZONE_DEFINITIONS = [
        { type: 'Bullish FVG', label: '상승 FVG', short: 'Bull FVG', color: '#10b981', default: true },
        { type: 'Bearish FVG', label: '하락 FVG', short: 'Bear FVG', color: '#ef4444', default: false },
        { type: 'Bullish OB', label: '상승 OB', short: 'Bull OB', color: '#f59e0b', default: true },
        { type: 'Bearish OB', label: '하락 OB', short: 'Bear OB', color: '#3b82f6', default: false },
        { type: 'Bullish IFVG', label: '상승 IFVG', short: 'Bull IFVG', color: '#8b5cf6', default: false },
        { type: 'Bearish IFVG', label: '하락 IFVG', short: 'Bear IFVG', color: '#ec4899', default: false },
        { type: 'Bullish BPR', label: '상승 BPR', short: 'Bull BPR', color: '#14b8a6', default: false },
        { type: 'Bearish BPR', label: '하락 BPR', short: 'Bear BPR', color: '#e11d48', default: false }
    ];

    function getInitialCloudZonePreferences() {
        try {
            const saved = localStorage.getItem('dajavata_cloud_types_v1');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (typeof parsed === 'object' && parsed !== null) return parsed;
            }
        } catch (e) { }
        // 기본값: "한꺼번에 모두 튀어나오지 않도록" 핵심 상승 구름대(Bullish FVG, Bullish OB)만 기본 활성화
        const defaults = {};
        CLOUD_ZONE_DEFINITIONS.forEach(def => {
            defaults[def.type] = def.default;
        });
        return defaults;
    }

    // -------------------------------------------------------------
    // 3. UI 상태 관리
    // -------------------------------------------------------------
    let state = {
        stocksList: [...INITIAL_FEATURED_STOCKS],
        universeStocks: [], // 코스피/코스닥 전 종목 (4,292개)
        overseasUniverse: [...OVERSEAS_STOCKS], // 미국 전 종목 유니버스 (수천 개 주식·ETF 통합)
        watchlistStockCache: {}, // 관심종목 탭 전용 커스텀/비풀 티커 지속 캐시
        marketFilter: 'all', // 'all', 'kospi', 'kosdaq', 'overseas', 'watchlist'
        stockSort: 'default', // 'default' | 'chg_desc' | 'chg_asc' | 'marcap'
        selectedStrategy: 'all',
        selectedStockCode: '000660',
        searchQuery: '',
        activeTimeframe: '1D',
        dayRangeBars: 135, // 일봉 기본 표시 구간 (63=3개월, 135=6개월, 252=1년, 0=3년 전체)
        chartInstance: null,
        candlestickSeries: null,
        supportLineSeries: null,
        stoplossLineSeries: null,
        activeTool: 'cursor',
        isMagnet: false,
        userDrawings: [],
        isDrawingNow: false,
        drawStartPoint: null,
        multiPoints: [],
        hoverPoint: null,

        // --- 지표 토글 상태 (app3.py 연동) ---
        showICTZones: true,    // 🌐 ICT 8대 구름대 마스터 On/Off
        strictMode: false,     // ⚡ app3.py 고확률(스윕 검증) 구름대만 표시
        showICTSignals: true,  // 🎯 ICT 유동성 스윕 & 타점 신호
        showHTSSignals: true,  // 🧪 HTS 4대 급소 신호
        showWilderRSI: true,   // 📊 Wilder RSI(14)
        showSupportLine: true, // 🛡️ AI 자동 지지선
        invertPriceScale: false, // 🔄 차트 Y축 상하 반전 (거꾸로 보기, 기본 OFF)
        logScale: (() => {
            try { return localStorage.getItem('dajavata_log_scale_v1') === '1'; } catch (e) { return false; }
        })(),
        showVrvp: (() => {
            try { return localStorage.getItem('dajavata_show_vrvp_v1') === '1'; } catch (e) { return false; }
        })(),
        showMyPositionOverlay: (() => {
            try {
                const v = localStorage.getItem('dajavata_show_my_pos_v1');
                return v === null ? true : v === '1';
            } catch (e) { return true; }
        })(),
        splitMtfEnabled: false,
        splitMtfChart: null,
        splitMtfSeries: null,
        splitMtfCandles: [],
        splitMtfPriceLines: [],
        _splitMtfHorizSig: '',
        _lastCrosshairPrice: null,
        _pendingAutoIndicators: null,
        _pendingPreset: '',
        currentSupportLineData: [],
        replayMode: false,
        replayPickStartMode: false,
        replayFullCandles: null,
        replayIdx: 0,
        replayTimer: null,
        replaySpeedMs: 700,
        replaySlPct: 3,
        replayTpPct: 6,
        replayPaper: { pos: null, realizedPct: 0, trades: 0, wins: 0, eq: 100, peakEq: 100, maxDd: 0, history: [] },
        drawingHistoryByCode: {},
        isLoadingChart: false,
        loadedStockCode: '',
        lastCandleIsForming: false,
        _lastUrlCode: '',
        _lastUrlTf: '',
        btIncludeCost: false,
        btShowOos: false,
        btExpandedKey: '',
        lastCompareAlpha: null,
        lastCompareLabel: '',
        devilsAdvocateCollapsed: false,
        _urlTfOverride: false,

        // 🏦 외국인·기관 매집 가격대 & 추정 평단가 On/Off 상태
        showInvestorAccum: (() => {
            try { return localStorage.getItem('dajavata_show_investor_accum_v1') === '1'; } catch (e) { return false; }
        })(),
        investorAccumEntities: (() => {
            try {
                const raw = localStorage.getItem('dajavata_accum_entities_v1');
                if (raw) {
                    const p = JSON.parse(raw);
                    if (p && typeof p === 'object') return { foreign: p.foreign !== false, inst: p.inst !== false, major: !!p.major };
                }
            } catch (e) {}
            return { foreign: true, inst: true, major: false };
        })(),
        investorAccumPeriod: (() => {
            try {
                const v = localStorage.getItem('dajavata_accum_period_v1');
                if (v && ['auto', '60', '120', '240'].includes(v)) return v;
            } catch (e) {}
            return 'auto';
        })(),
        investorAccumLoading: false,
        investorAccumError: '',
        currentInvestorFlows: null,
        currentInvestorAccum: null,

        // ☁️ 8대 구름대 개별 선택 상태 (Bullish FVG, Bullish OB 등 8종)
        cloudZoneTypes: getInitialCloudZonePreferences(),
        showAllCloudZones: (() => {
            try { return localStorage.getItem('dajavata_cloud_show_all_v1') === '1'; } catch (e) { return false; }
        })(),

        // 계산된 최신 데이터
        currentStock: null,
        currentCandles: [],
        currentICTZones: [],
        currentICTSignals: [],
        currentHTSSignals: [],
        currentRSIInfo: null
    };

    function getTimeframeLabel(tf) {
        for (const grp of Object.values(TIMEFRAME_GROUPS)) {
            const found = grp.find(item => item.id === tf);
            if (found) return found.label;
        }
        return tf;
    }

    function formatPrice(val, isOverseas = false) {
        if (val === null || val === undefined || isNaN(val)) return '-';
        if (isOverseas) {
            return '$' + Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        return Math.round(val).toLocaleString() + '원';
    }

    // -------------------------------------------------------------
    // 4. 스마트 머니 (ICT) & Wilder RSI 알고리즘 엔진 (from app3.py)
    // -------------------------------------------------------------

    // (1) HTS 표준 Wilder's Smoothing RSI(14) & MA(9)
    function computeHTSRSI(candles, period = 14) {
        if (!candles || candles.length < period + 1) return { rsiList: [], maList: [], latestRSI: null, latestMA9: null, isGoldenCross: false, isDeadCross: false, isFlat: false };
        const rsiList = new Array(candles.length).fill(null);
        const calcRsiPoint = (u, d) => {
            if (u === 0 && d === 0) return null;
            if (d === 0) return 100;
            return 100 - (100 / (1 + (u / d)));
        };
        let avgU = 0;
        let avgD = 0;

        for (let i = 1; i <= period; i++) {
            const diff = candles[i].close - candles[i - 1].close;
            if (diff > 0) avgU += diff;
            else avgD += Math.abs(diff);
        }
        avgU /= period;
        avgD /= period;

        rsiList[period] = calcRsiPoint(avgU, avgD);

        for (let i = period + 1; i < candles.length; i++) {
            const diff = candles[i].close - candles[i - 1].close;
            const u = diff > 0 ? diff : 0;
            const d = diff < 0 ? Math.abs(diff) : 0;
            avgU = (avgU * (period - 1) + u) / period;
            avgD = (avgD * (period - 1) + d) / period;
            rsiList[i] = calcRsiPoint(avgU, avgD);
        }

        // RSI MA(9)
        const maList = new Array(candles.length).fill(null);
        for (let i = 0; i < candles.length; i++) {
            if (i < period + 8) continue;
            let sum = 0;
            let valid = true;
            for (let j = 0; j < 9; j++) {
                const v = rsiList[i - j];
                if (v === null || !Number.isFinite(v)) { valid = false; break; }
                sum += v;
            }
            if (valid) maList[i] = sum / 9;
        }

        const lastIdx = candles.length - 1;
        const prevIdx = candles.length - 2;
        const curRSI = rsiList[lastIdx];
        const curMA9 = maList[lastIdx];
        const prevRSI = rsiList[prevIdx];
        const prevMA9 = maList[prevIdx];

        if (curRSI === null || !Number.isFinite(curRSI)) {
            return {
                rsiList,
                maList,
                latestRSI: null,
                latestMA9: null,
                isGoldenCross: false,
                isDeadCross: false,
                isFlat: true
            };
        }

        const hasCrossInputs = Number.isFinite(curMA9) && Number.isFinite(prevRSI) && Number.isFinite(prevMA9);
        const isGoldenCross = hasCrossInputs && (curRSI > curMA9) && (prevRSI <= prevMA9) && (curRSI < 60);
        const isDeadCross = hasCrossInputs && (curRSI < curMA9) && (prevRSI >= prevMA9) && (curRSI > 60);

        return {
            rsiList,
            maList,
            latestRSI: parseFloat(curRSI.toFixed(1)),
            latestMA9: Number.isFinite(curMA9) ? parseFloat(curMA9.toFixed(1)) : null,
            isGoldenCross,
            isDeadCross,
            isFlat: false
        };
    }

    // (2) ICT 8대 지표 구름대 산출 (FVG, OB, IFVG, BPR)
    function calculateICTConcepts(candles, strictMode = false, leftBars = 5, rightBars = 2) {
        if (!candles || candles.length < 5) return [];
        const zones = [];
        let bslSwept = false;
        let sslSwept = false;
        let activeBslVal = null;
        let activeSslVal = null;

        for (let i = 2; i < candles.length; i++) {
            if (strictMode) {
                const idx = i - rightBars;
                if (idx >= leftBars && idx < candles.length) {
                    let isMax = true;
                    let isMin = true;
                    for (let k = idx - leftBars; k <= idx + rightBars; k++) {
                        if (candles[k].high > candles[idx].high) isMax = false;
                        if (candles[k].low < candles[idx].low) isMin = false;
                    }
                    if (isMax) activeBslVal = candles[idx].high;
                    if (isMin) activeSslVal = candles[idx].low;
                }
                if (activeBslVal && candles[i].high > activeBslVal) {
                    bslSwept = true;
                    activeBslVal = null;
                }
                if (activeSslVal && candles[i].low < activeSslVal) {
                    sslSwept = true;
                    activeSslVal = null;
                }
            }

            const h1 = candles[i - 2].high;
            const l1 = candles[i - 2].low;
            const h3 = candles[i].high;
            const l3 = candles[i].low;

            // Bullish FVG
            if (h1 < l3) {
                if (!strictMode || sslSwept) {
                    zones.push({
                        type: 'Bullish FVG',
                        top: l3,
                        bottom: h1,
                        time: candles[i - 1].time,
                        originIdx: i,
                        active: true
                    });
                    // Bullish OB
                    for (let j = i - 2; j >= Math.max(0, i - 10); j--) {
                        if (candles[j].close < candles[j].open) {
                            zones.push({
                                type: 'Bullish OB',
                                top: candles[j].high,
                                bottom: candles[j].low,
                                time: candles[j].time,
                                originIdx: i,
                                active: true
                            });
                            break;
                        }
                    }
                    if (strictMode) sslSwept = false;
                }
            }
            // Bearish FVG
            else if (l1 > h3) {
                if (!strictMode || bslSwept) {
                    zones.push({
                        type: 'Bearish FVG',
                        top: l1,
                        bottom: h3,
                        time: candles[i - 1].time,
                        originIdx: i,
                        active: true
                    });
                    // Bearish OB
                    for (let j = i - 2; j >= Math.max(0, i - 10); j--) {
                        if (candles[j].close > candles[j].open) {
                            zones.push({
                                type: 'Bearish OB',
                                top: candles[j].high,
                                bottom: candles[j].low,
                                time: candles[j].time,
                                originIdx: i,
                                active: true
                            });
                            break;
                        }
                    }
                    if (strictMode) bslSwept = false;
                }
            }
        }

        // 정통 SMC 무효화(Mitigation) & IFVG (Inversion FVG) 판별 (O(1) 인덱스 직접 참조로 고속 연산)
        const newIfvgs = [];
        for (let zi = 0; zi < zones.length; zi++) {
            const z = zones[zi];
            const startIdx = typeof z.originIdx === 'number' ? z.originIdx : -1;
            if (startIdx < 0) continue;

            if (z.type === 'Bullish FVG') {
                for (let k = startIdx + 1; k < candles.length; k++) {
                    if (candles[k].close < z.bottom) {
                        z.active = false;
                        newIfvgs.push({
                            type: 'Bearish IFVG',
                            top: z.top,
                            bottom: z.bottom,
                            time: candles[k].time,
                            originIdx: k,
                            active: true
                        });
                        break;
                    }
                }
            } else if (z.type === 'Bearish FVG') {
                for (let k = startIdx + 1; k < candles.length; k++) {
                    if (candles[k].close > z.top) {
                        z.active = false;
                        newIfvgs.push({
                            type: 'Bullish IFVG',
                            top: z.top,
                            bottom: z.bottom,
                            time: candles[k].time,
                            originIdx: k,
                            active: true
                        });
                        break;
                    }
                }
            } else if (z.type === 'Bullish OB') {
                // 정통 SMC: Bullish OB 형성(변위 완성) 이후 종가가 하단을 완전 이탈하면 무효화(Mitigated)
                for (let k = startIdx + 1; k < candles.length; k++) {
                    if (candles[k].close < z.bottom) {
                        z.active = false;
                        break;
                    }
                }
            } else if (z.type === 'Bearish OB') {
                // 정통 SMC: Bearish OB 형성(변위 완성) 이후 종가가 상단을 완전 돌파하면 무효화(Mitigated)
                for (let k = startIdx + 1; k < candles.length; k++) {
                    if (candles[k].close > z.top) {
                        z.active = false;
                        break;
                    }
                }
            }
        }
        if (newIfvgs.length > 0) {
            // IFVG 미티게이션(반전 구름대 재이탈 시 active=false) 처리
            for (const iv of newIfvgs) {
                for (let k = (iv.originIdx || 0) + 1; k < candles.length; k++) {
                    if (iv.type === 'Bullish IFVG' && candles[k].close < iv.bottom) {
                        iv.active = false;
                        break;
                    }
                    if (iv.type === 'Bearish IFVG' && candles[k].close > iv.top) {
                        iv.active = false;
                        break;
                    }
                }
            }
            zones.push(...newIfvgs);
        }

        // BPR (Balanced Price Range): 근접 구간(120봉 이내)의 상승·하락 FVG 교집합만 산출하여 3년치 속도 및 실전 정밀도 확보
        const bullFVGs = zones.filter(z => z.type === 'Bullish FVG');
        const bearFVGs = zones.filter(z => z.type === 'Bearish FVG');
        bullFVGs.forEach(bf => {
            bearFVGs.forEach(brf => {
                if (Math.abs((bf.originIdx || 0) - (brf.originIdx || 0)) > 120) return;
                const overlapTop = Math.min(bf.top, brf.top);
                const overlapBottom = Math.max(bf.bottom, brf.bottom);
                if (overlapTop > overlapBottom) {
                    const bfIdx = bf.originIdx || 0;
                    const brfIdx = brf.originIdx || 0;
                    const bprType = bfIdx < brfIdx ? 'Bearish BPR' : 'Bullish BPR';
                    const origIdx = Math.max(bfIdx, brfIdx);
                    let bprActive = true;
                    for (let k = origIdx + 1; k < candles.length; k++) {
                        if (bprType === 'Bullish BPR' && candles[k].close < overlapBottom) {
                            bprActive = false;
                            break;
                        }
                        if (bprType === 'Bearish BPR' && candles[k].close > overlapTop) {
                            bprActive = false;
                            break;
                        }
                    }
                    zones.push({
                        type: bprType,
                        top: overlapTop,
                        bottom: overlapBottom,
                        time: bfIdx < brfIdx ? brf.time : bf.time,
                        originIdx: origIdx,
                        active: bprActive
                    });
                }
            });
        });

        return zones;
    }

    // 종류별 공정 쿼터 + 실제 발생 시각·현재가 근접도 우선 선별 (중복 ON 시 기존 구름대 밀려남 원천 방지)
    function selectDisplayICTZones(zones, mode = 'chart') {
        if (!zones || zones.length === 0) return [];
        const enabledTypes = CLOUD_ZONE_DEFINITIONS
            .map(d => d.type)
            .filter(t => state.cloudZoneTypes[t] !== false);
        if (enabledTypes.length === 0) return [];

        const candles = state.currentCandles || [];
        const lastCandle = candles.length > 0 ? candles[candles.length - 1] : null;
        const curPrice = lastCandle ? lastCandle.close : (state.currentStock ? state.currentStock.price : 0);
        const toTs = (t) => (typeof t === 'number' ? t : new Date(t).getTime());

        // ON된 종류 수에 따라 각 종류별 공정 슬롯 배정 (단, [♾️ 전체 표시] ON 시 차트는 무제한 전부 표시)
        const nTypes = enabledTypes.length;
        const unlimitedMode = !!state.showAllCloudZones;
        let perTypeLimit;
        if (unlimitedMode) {
            perTypeLimit = mode === 'table' ? Math.max(5, Math.ceil(40 / nTypes)) : 9999;
        } else if (mode === 'table') {
            perTypeLimit = nTypes <= 2 ? 6 : (nTypes <= 4 ? 3 : 2);
        } else {
            perTypeLimit = nTypes === 1 ? 10 : (nTypes === 2 ? 6 : (nTypes <= 4 ? 4 : (nTypes <= 6 ? 3 : 2)));
        }

        const byType = new Map();
        enabledTypes.forEach(t => byType.set(t, []));
        for (let i = 0; i < zones.length; i++) {
            const z = zones[i];
            if (!z || !z.active) continue;
            const bucket = byType.get(z.type);
            if (bucket) bucket.push(z);
        }

        const picked = [];
        enabledTypes.forEach(type => {
            const list = byType.get(type) || [];
            if (list.length === 0) return;

            // 현재가 ±35% 이내 유효 구간 우선, 같은 티어 내에서는 실제 발생 시각 최신순 정렬
            list.sort((a, b) => {
                if (curPrice > 0) {
                    const midA = (a.top + a.bottom) * 0.5;
                    const midB = (b.top + b.bottom) * 0.5;
                    const nearA = Math.abs(midA - curPrice) / curPrice <= 0.35 ? 1 : 0;
                    const nearB = Math.abs(midB - curPrice) / curPrice <= 0.35 ? 1 : 0;
                    if (nearA !== nearB) return nearB - nearA;
                }
                return toTs(b.time) - toTs(a.time);
            });

            if (unlimitedMode && mode === 'chart') {
                // 전체 표시 모드: 누락 없이 유효 구름대 100% 유지
                picked.push(...list);
            } else {
                // 동일 종류 내 거의 겹치는 가격대(0.8% 이내) 중복 제거 후 쿼터만큼 채택
                const chosen = [];
                for (let i = 0; i < list.length && chosen.length < perTypeLimit; i++) {
                    const cand = list[i];
                    const midC = (cand.top + cand.bottom) * 0.5;
                    const isDup = chosen.some(ex => {
                        const midE = (ex.top + ex.bottom) * 0.5;
                        return midE > 0 && Math.abs(midC - midE) / midE < 0.008;
                    });
                    if (!isDup) chosen.push(cand);
                }
                picked.push(...chosen);
            }
        });

        // 차트 렌더링은 시간 오름차순(최신 구간이 위 레이어), 하단 표는 최신순(내림차순, 전체모드 최대 40행)
        picked.sort((a, b) => mode === 'table' ? (toTs(b.time) - toTs(a.time)) : (toTs(a.time) - toTs(b.time)));
        return (mode === 'table' && unlimitedMode) ? picked.slice(0, 40) : picked;
    }

    // (3) ICT 유동성 스윕 & 타점 신호 (Mitigation Buy/Sell · P0-01 생성봉 분리 + 추가 01 다중 활성 FVG 큐)
    function isBullishZone(z) {
        return !!(z && typeof z.type === 'string' && z.type.startsWith('Bullish'));
    }

    function isBearishZone(z) {
        return !!(z && typeof z.type === 'string' && z.type.startsWith('Bearish'));
    }

    function calculateICTSignals(candles, leftBars = 5, rightBars = 2) {
        if (!candles || candles.length < 10) return [];
        const signals = [];
        let bslSwept = false;
        let sslSwept = false;
        let activeBslVal = null;
        let activeSslVal = null;
        const activeBearFvgs = [];
        const activeBullFvgs = [];
        const MAX_ACTIVE_FVG_QUEUE = 12;

        for (let i = Math.max(leftBars, 2); i < candles.length; i++) {
            const idx = i - rightBars;
            if (idx >= leftBars && idx < candles.length) {
                let isMax = true;
                let isMin = true;
                for (let k = idx - leftBars; k <= idx + rightBars; k++) {
                    if (candles[k].high > candles[idx].high) isMax = false;
                    if (candles[k].low < candles[idx].low) isMin = false;
                }
                if (isMax) activeBslVal = candles[idx].high;
                if (isMin) activeSslVal = candles[idx].low;
            }

            const currHigh = Number(candles[i].high);
            const currLow = Number(candles[i].low);
            const currClose = Number(candles[i].close);

            // 1) 기존 대기 중인 다중 FVG 큐의 재접촉·무효화 판정 (생성 봉 i > fvg.createdIdx 엄격 분리)
            for (let q = activeBearFvgs.length - 1; q >= 0; q--) {
                const fvg = activeBearFvgs[q];
                if (i <= fvg.createdIdx) continue;
                // 종가 기준 상단 돌파(갭 통과 포함) 시 구름대 무효화 (거짓 매도 시그널 방지)
                if (currClose > fvg.top) {
                    fvg.invalidated = true;
                    activeBearFvgs.splice(q, 1);
                    continue;
                }
                // 생성 이후 최초 1회 재접촉(Mitigation)
                if (!fvg.triggered && currHigh >= fvg.bottom && currClose <= fvg.top) {
                    fvg.triggered = true;
                    signals.push({
                        time: candles[i].time,
                        barIdx: i,
                        createdIdx: fvg.createdIdx,
                        createdTime: fvg.createdTime,
                        type: 'Sell',
                        price: fvg.bottom,
                        zoneTop: fvg.top,
                        zoneBottom: fvg.bottom,
                        reason: 'BSL Sweep ➡️ Bearish FVG Mitigation (기관 숏/매도 타점)'
                    });
                    activeBearFvgs.splice(q, 1);
                }
            }

            for (let q = activeBullFvgs.length - 1; q >= 0; q--) {
                const fvg = activeBullFvgs[q];
                if (i <= fvg.createdIdx) continue;
                // 종가 기준 하단 이탈(갭 하락 통과 포함) 시 구름대 무효화 (거짓 매수 시그널 방지)
                if (currClose < fvg.bottom) {
                    fvg.invalidated = true;
                    activeBullFvgs.splice(q, 1);
                    continue;
                }
                // 생성 이후 최초 1회 재접촉(Mitigation)
                if (!fvg.triggered && currLow <= fvg.top && currClose >= fvg.bottom) {
                    fvg.triggered = true;
                    signals.push({
                        time: candles[i].time,
                        barIdx: i,
                        createdIdx: fvg.createdIdx,
                        createdTime: fvg.createdTime,
                        type: 'Buy',
                        price: fvg.top,
                        zoneTop: fvg.top,
                        zoneBottom: fvg.bottom,
                        reason: 'SSL Sweep ➡️ Bullish FVG Mitigation (기관 롱/매수 타점)'
                    });
                    activeBullFvgs.splice(q, 1);
                }
            }

            // 2) 신규 유동성 스윕 감지 (기존 대기 중인 FVG 큐를 파괴/덮어쓰기하지 않고 독립 유지)
            if (activeBslVal !== null && currHigh > activeBslVal) {
                bslSwept = true;
                activeBslVal = null;
            }
            if (activeSslVal !== null && currLow < activeSslVal) {
                sslSwept = true;
                activeSslVal = null;
            }

            // 3) 스윕 후 신규 FVG 생성 등록 (createdIdx = i 기록 -> i+1 이후 봉에서만 재접촉 가능)
            if (bslSwept && i >= 2) {
                const l1 = Number(candles[i - 2].low);
                const h3 = Number(candles[i].high);
                if (l1 > h3) {
                    const dup = activeBearFvgs.some(z => z.top === l1 && z.bottom === h3);
                    if (!dup) {
                        activeBearFvgs.push({
                            top: l1,
                            bottom: h3,
                            time: candles[i - 1].time,
                            createdIdx: i,
                            createdTime: candles[i].time,
                            triggered: false,
                            invalidated: false
                        });
                        if (activeBearFvgs.length > MAX_ACTIVE_FVG_QUEUE) activeBearFvgs.shift();
                    }
                    bslSwept = false;
                }
            }
            if (sslSwept && i >= 2) {
                const h1 = Number(candles[i - 2].high);
                const l3 = Number(candles[i].low);
                if (h1 < l3) {
                    const dup = activeBullFvgs.some(z => z.top === l3 && z.bottom === h1);
                    if (!dup) {
                        activeBullFvgs.push({
                            top: l3,
                            bottom: h1,
                            time: candles[i - 1].time,
                            createdIdx: i,
                            createdTime: candles[i].time,
                            triggered: false,
                            invalidated: false
                        });
                        if (activeBullFvgs.length > MAX_ACTIVE_FVG_QUEUE) activeBullFvgs.shift();
                    }
                    sslSwept = false;
                }
            }
        }
        return signals;
    }

    // (4) HTS 4대 급소 실험용 신호 (from generate_ict_chart.py)
    function calculateHTSSignals(candles) {
        if (!candles || candles.length < 25) return [];
        const htsSignals = [];

        const support20 = [];
        const resist20 = [];
        for (let i = 0; i < candles.length; i++) {
            if (i < 20) {
                support20.push(null);
                resist20.push(null);
                continue;
            }
            let minL = Infinity;
            let maxH = -Infinity;
            for (let j = i - 20; j < i; j++) {
                if (candles[j].low < minL) minL = candles[j].low;
                if (candles[j].high > maxH) maxH = candles[j].high;
            }
            support20.push(minL);
            resist20.push(maxH);
        }

        let sslBreakdownIdx = -100;
        let sslBrokenLevel = null;
        let bslBreakoutIdx = -100;
        let bslBrokenLevel = null;

        for (let i = 2; i < candles.length; i++) {
            const c = candles[i].close;
            const o = candles[i].open;
            const h = candles[i].high;
            const l = candles[i].low;

            const c1 = candles[i - 1].close;
            const o1 = candles[i - 1].open;
            const h2 = candles[i - 2].high;
            const l2 = candles[i - 2].low;

            // 1. HTS 상승 FVG
            if (l > h2 && c1 > o1) {
                htsSignals.push({
                    time: candles[i].time,
                    type: 'HTS 상승 FVG',
                    price: l,
                    symbol: 'circle',
                    color: '#ef4444'
                });
            }
            // 2. HTS 하락 FVG
            if (h < l2 && c1 < o1) {
                htsSignals.push({
                    time: candles[i].time,
                    type: 'HTS 하락 FVG',
                    price: h,
                    symbol: 'circle',
                    color: '#3b82f6'
                });
            }

            // 3. HTS SSL Sweep (20봉 저점 이탈 후 원래 이탈선 V자 재돌파)
            const sup = support20[i];
            if (sup !== null) {
                const prevC = candles[i - 1].close;
                const prevSup = support20[i - 1];
                if (prevSup !== null && prevC >= prevSup && c < sup) {
                    sslBreakdownIdx = i;
                    sslBrokenLevel = sup;
                }
                const barsAfter = i - sslBreakdownIdx;
                if (barsAfter >= 1 && barsAfter <= 3 && sslBrokenLevel !== null) {
                    if (prevC <= sslBrokenLevel && c > sslBrokenLevel) {
                        htsSignals.push({
                            time: candles[i].time,
                            type: 'HTS SSL Sweep (V자 급반등)',
                            price: l,
                            symbol: 'arrowUp',
                            color: '#f59e0b'
                        });
                        sslBreakdownIdx = -100;
                        sslBrokenLevel = null;
                    }
                }
            }

            // 4. HTS BSL Sweep (20봉 고점 돌파 후 원래 돌파선 휩소 이탈)
            const res = resist20[i];
            if (res !== null) {
                const prevC = candles[i - 1].close;
                const prevRes = resist20[i - 1];
                if (prevRes !== null && prevC <= prevRes && c > res) {
                    bslBreakoutIdx = i;
                    bslBrokenLevel = res;
                }
                const barsAfter = i - bslBreakoutIdx;
                if (barsAfter >= 1 && barsAfter <= 3 && bslBrokenLevel !== null) {
                    if (prevC >= bslBrokenLevel && c < bslBrokenLevel) {
                        htsSignals.push({
                            time: candles[i].time,
                            type: 'HTS BSL Sweep (고점 휩소)',
                            price: h,
                            symbol: 'arrowDown',
                            color: '#38bdf8'
                        });
                        bslBreakoutIdx = -100;
                        bslBrokenLevel = null;
                    }
                }
            }
        }
        return htsSignals;
    }

    // -------------------------------------------------------------
    // 5. 백엔드 전 종목 (코스피/코스닥 4,292개 + 미국 전 종목 유니버스) 로드 & 동기화
    // -------------------------------------------------------------
    function formatUsCapLabel(mc) {
        if (!mc || isNaN(mc) || mc <= 0) return '실시간 연동';
        if (mc >= 1e12) return `시총 $${(mc / 1e12).toFixed(2)}T`;
        if (mc >= 1e9) return `시총 $${(mc / 1e9).toFixed(1)}B`;
        if (mc >= 1e6) return `시총 $${(mc / 1e6).toFixed(0)}M`;
        return '실시간 연동';
    }

    // 비-0시작 코스피 주요 상장사 안전 폴백 맵 (구형 캐시에 market 필드가 없을 때만 사용)
    const KOSPI_NON_ZERO_FALLBACK = new Set([
        '105560', '108670', '111770', '128940', '138040', '139480', '161390', '161890',
        '175330', '180640', '192080', '204320', '207940', '214320', '241560', '251270',
        '259960', '267250', '267260', '271560', '272210', '282330', '285130', '298040',
        '302440', '316140', '323410', '326030', '329180', '336260', '352820', '361610',
        '373220', '377300', '383220', '402340', '450080', '454910'
    ]);

    function resolveKrMarket(raw) {
        const m = String((raw && raw.market) || '').trim().toUpperCase();
        if (m === 'KOSPI' || m === 'KOSDAQ' || m === 'KONEX') return m;
        const code = String((raw && raw.code) || '').trim();
        if (KOSPI_NON_ZERO_FALLBACK.has(code)) return 'KOSPI';
        return 'KRX';
    }

    function formatKrMarcapLabel(marcapWon) {
        const m = Number(marcapWon);
        if (!Number.isFinite(m) || m <= 0) return '실시간';
        if (m >= 1e12) return `시총 ${(m / 1e12).toFixed(1)}조`;
        if (m >= 1e8) return `시총 ${Math.round(m / 1e8).toLocaleString()}억`;
        return '실시간';
    }

    function getStockSizeMeta(stock) {
        if (!stock) return { label: '시세', value: '실시간' };
        if (stock.sizeLabel && stock.sizeValue) {
            return { label: stock.sizeLabel, value: stock.sizeValue };
        }
        const raw = String(stock.tradeAmount || '').trim();
        if (!raw || raw === '-' || raw === '실시간' || raw === '실시간 연동') {
            return { label: '시세', value: raw || '실시간' };
        }
        if (raw.startsWith('시총 ')) return { label: '시가총액', value: raw.slice(3).trim() };
        if (raw.startsWith('순자산 ')) return { label: 'AUM', value: raw.slice(4).trim() };
        if (raw.startsWith('AUM ')) return { label: 'AUM', value: raw.slice(4).trim() };
        if (raw.includes('ETF')) return { label: '구분', value: raw };
        return { label: '거래대금', value: raw };
    }

    // 결정론적(정렬 순서 독립) 객관적 수치 기반 전략 분류기 (#02)
    function classifyDeterministicStrategy(raw, isOverseas = false) {
        const chg = Number(raw.day1 !== undefined && raw.day1 !== null ? raw.day1
            : (raw.changeRate !== undefined && raw.changeRate !== null ? raw.changeRate
                : (raw.d1 !== undefined && raw.d1 !== null ? raw.d1 : (raw.changePct ?? 0))));
        const d1 = Number.isFinite(chg) ? chg : 0;
        const d3Raw = raw.day3 !== undefined && raw.day3 !== null ? Number(raw.day3)
            : (raw.d5 !== undefined && raw.d5 !== null ? Number(raw.d5) : null);
        const d3 = Number.isFinite(d3Raw) ? d3Raw : null;
        const h52Raw = raw.high52 !== undefined && raw.high52 !== null ? Number(raw.high52) : null;
        const h52 = Number.isFinite(h52Raw) ? h52Raw : null;
        const negRaw = raw.neglect52 !== undefined && raw.neglect52 !== null ? Number(raw.neglect52) : null;
        const neg52 = Number.isFinite(negRaw) ? negRaw : null;
        const updatedAt = String(raw.update || '').trim() || '최신 스냅샷';

        let strategy = 'support-bounce';
        let strategyName = '추세 지지선 반등';
        let signalText = `일간 ${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}% · 지지 구간 관찰`;
        let signalBasis = `일간 등락 ${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%`;

        if (h52 !== null && h52 <= 8 && d1 >= 1.5) {
            strategy = 'breakout-retest';
            strategyName = '전고점 돌파 후 안착';
            signalText = `52주 고점 근접(+${h52.toFixed(1)}% 이내) · 일간 +${d1.toFixed(2)}%`;
            signalBasis = `52주 고점 거리 ${h52.toFixed(1)}% · 일간 +${d1.toFixed(2)}%`;
        } else if (Math.abs(d1) <= 0.6 && (d3 === null || Math.abs(d3) <= 1.5)) {
            strategy = 'bb-squeeze';
            strategyName = '볼린저 밴드 스퀴즈';
            signalText = `단기 변동폭 수축 (일간 ${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%)`;
            signalBasis = `일간 ${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%${d3 !== null ? ` · 3일 ${d3 >= 0 ? '+' : ''}${d3.toFixed(2)}%` : ''}`;
        } else if (d1 >= 2.5 && (d3 === null || d3 >= 3.5)) {
            // [P1-02] 가격 모멘텀만으로 '실측 외인·기관 쌍끌이' 단정 금지 — 후보와 실측 명확 분리
            strategy = 'dual-buying';
            strategyName = isOverseas ? '강세 모멘텀 후보' : '수급 강세 후보';
            signalText = `강세 모멘텀 +${d1.toFixed(2)}%${d3 !== null ? ` (3일 +${d3.toFixed(1)}%)` : ''}`;
            signalBasis = isOverseas
                ? `일간 +${d1.toFixed(2)}%${d3 !== null ? ` · 3일 +${d3.toFixed(1)}%` : ''} (미국주 가격·거래량 모멘텀 기준)`
                : `일간 +${d1.toFixed(2)}%${d3 !== null ? ` · 3일 +${d3.toFixed(1)}%` : ''} (후보 · 실측 외인·기관 순매수는 차트 매집대 조회 시 확인)`;
        } else if (neg52 !== null && neg52 <= 30 && d1 > 0) {
            strategy = 'rsi-gold';
            strategyName = 'Wilder RSI 골든크로스';
            signalText = `52주 저점대(${neg52.toFixed(0)}%) 반등 +${d1.toFixed(2)}%`;
            signalBasis = `52주 위치 ${neg52.toFixed(1)}% · 반등 +${d1.toFixed(2)}%`;
        } else if (neg52 !== null && neg52 >= 70 && d1 >= -1.0) {
            strategy = 'ma-converge';
            strategyName = '이평선 수렴 & 정배열';
            signalText = `52주 상위 추세(${neg52.toFixed(0)}%) 유지`;
            signalBasis = `52주 위치 ${neg52.toFixed(1)}% · 일간 ${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%`;
        } else if (d1 >= 0.8) {
            strategy = 'ict-smc';
            strategyName = 'ICT 스마트 머니';
            signalText = `양봉 모멘텀 +${d1.toFixed(2)}% · 캔들 구름대 검증`;
            signalBasis = `일간 +${d1.toFixed(2)}% · ${isOverseas ? 'US' : 'KRX'} 시세 기준`;
        }

        return { strategy, strategyName, signalText, signalBasis, signalUpdatedAt: updatedAt, verificationLevel: 'candidate' };
    }

    function classifyCandleBasedStrategy(stock, candles, zones, rsiInfo, ictSignals, htsSignals, isOverseas) {
        if (!Array.isArray(candles) || candles.length < 5) return null;
        const last = candles[candles.length - 1];
        const prev = candles[candles.length - 2];
        const chg = (prev && prev.close > 0) ? (((last.close - prev.close) / prev.close) * 100) : 0;
        const activeZones = (zones || []).filter(z => z && z.active);
        const bullZones = activeZones.filter(isBullishZone);
        const bearZones = activeZones.filter(isBearishZone);
        const recentIctBuy = (ictSignals || []).slice(-3).find(s => s.type === 'Buy');
        const recentSsl = (htsSignals || []).slice(-3).find(s => s.type && s.type.includes('SSL'));
        const rsiVal = rsiInfo && Number.isFinite(rsiInfo.latestRSI) ? rsiInfo.latestRSI : null;

        let strategy = 'support-bounce';
        let strategyName = '추세 지지선 반등';
        let signalText = `실측 종가 ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}% · 지지 구간 관측`;
        let signalStatus = chg >= 0 ? 'good' : 'warn';

        if (rsiInfo && rsiInfo.isGoldenCross) {
            strategy = 'rsi-gold';
            strategyName = 'Wilder RSI 골든크로스';
            signalText = `RSI(14) ${rsiVal} 상향 교차 확인`;
            signalStatus = 'good';
        } else if (recentSsl || recentIctBuy || bullZones.some(z => last.close >= z.bottom * 0.99 && last.close <= z.top * 1.015)) {
            strategy = 'ict-smc';
            strategyName = 'ICT 스마트 머니';
            signalText = recentSsl ? 'SSL Sweep V자 반등 실측' : `활성 지지 구름대 ${bullZones.length}개 · 저항 ${bearZones.length}개`;
            signalStatus = 'good';
        } else if (candles.length >= 20) {
            const recent20 = candles.slice(-20);
            const hi20 = Math.max(...recent20.map(c => c.high));
            const lo20 = Math.min(...recent20.map(c => c.low));
            const widthPct = lo20 > 0 ? ((hi20 - lo20) / lo20) * 100 : 10;
            const sma20 = recent20.reduce((a, b) => a + b.close, 0) / recent20.length;
            if (last.close >= hi20 * 0.985 && chg > 0) {
                strategy = 'breakout-retest';
                strategyName = '전고점 돌파 후 안착';
                signalText = `20봉 고점권(${formatPrice(hi20, isOverseas)}) 안착`;
                signalStatus = 'good';
            } else if (widthPct <= 6.5) {
                strategy = 'bb-squeeze';
                strategyName = '볼린저 밴드 스퀴즈';
                signalText = `20봉 변동폭 ${widthPct.toFixed(1)}% 수축 실측`;
                signalStatus = 'warn';
            } else if (last.close > sma20 && chg >= 0) {
                strategy = 'ma-converge';
                strategyName = '이평선 수렴 & 정배열';
                signalText = `20봉 평균 상회 (${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%)`;
                signalStatus = 'good';
            }
        }
        const rsiDesc = rsiVal !== null ? `Wilder RSI(14) ${rsiVal}` : 'Wilder RSI 산출 불가(보합)';
        const aiReason = `실측 캔들 ${candles.length}봉 검증 완료 · ${signalText} · ${rsiDesc}`;
        return { strategy, strategyId: strategy, strategyName, signalText, signalStatus, aiReason, verificationLevel: 'verified' };
    }

    function formatUsDisplayName(name, code) {
        const cleanName = String(name || code || '').trim();
        const cleanCode = String(code || '').trim().toUpperCase();
        if (!cleanCode) return cleanName;
        if (cleanName.toUpperCase() === cleanCode || cleanName.toUpperCase().endsWith(`(${cleanCode})`)) {
            return cleanName;
        }
        return `${cleanName} (${cleanCode})`;
    }

    function createUsStockEntry(raw, idx = 0) {
        const code = String(raw.code || raw.symbol || raw.s || raw.ticker || '').trim().toUpperCase();
        const name = raw.name || raw.n || raw.company || code;
        const market = raw.market || raw.ex || raw.exchange || 'NASDAQ';
        const normMarket = (market === 'NMS' || market === 'NGM') ? 'NASDAQ' : (market === 'NYQ' ? 'NYSE' : market);
        const rawPx = raw.price !== undefined ? raw.price : (raw.p !== undefined ? raw.p : raw.close);
        const parsedPx = (rawPx !== null && rawPx !== undefined && rawPx !== '') ? parseFloat(rawPx) : NaN;
        const hasRealPrice = Number.isFinite(parsedPx) && parsedPx > 0;
        const rawChg = raw.changeRate !== undefined ? raw.changeRate
            : (raw.d1 !== undefined ? raw.d1 : raw.changePct);
        const parsedChg = (rawChg !== null && rawChg !== undefined && rawChg !== '') ? parseFloat(rawChg) : NaN;
        const hasRealChg = Number.isFinite(parsedChg);
        const mc = parseFloat(raw.marketCap || raw.mc || 0) || 0;
        const tradeAmount = raw.tradeAmount || formatUsCapLabel(mc);
        const theme = raw.theme || raw.sector || raw.category || '미국 나스닥/뉴욕 상장주';
        const displayName = formatUsDisplayName(name, code);

        if (!hasRealPrice) {
            return {
                code,
                name: displayName,
                market: normMarket,
                price: null,
                change: null,
                changeRate: null,
                dailyChangeRate: null,
                quoteStatus: 'pending',
                volume: raw.volume || '실시간',
                tradeAmount,
                theme,
                marketCap: mc,
                strategyId: null,
                strategy: null,
                strategyName: '분석 대기',
                signalStatus: 'pending',
                signalText: '분석 대기',
                aiReason: '실시간 시세 조회 대기 · 클릭 시 차트 로드',
                signalBasis: '실시간 캔들 조회 대기',
                signalUpdatedAt: '조회 대기',
                verificationLevel: 'pending',
                stopLoss: null,
                stopPrice: null,
                targetPrice: null,
                briefing: raw.briefing || {
                    reason: '실시간 시세 조회 대기 · 클릭 시 차트 로드',
                    tradePlan: '종목 클릭 시 실시간 OHLCV 캔들을 불러와 지지·저항 및 시나리오 무효화 기준가를 자동 산출합니다.',
                    supplyFlow: `${theme} 섹터 실시간 캔들 조회 대기 중입니다.`
                }
            };
        }

        const price = parsedPx;
        const chgRate = hasRealChg ? parsedChg : 0;
        const change = parseFloat((price * (chgRate / 100)).toFixed(2));
        const det = classifyDeterministicStrategy({
            changeRate: chgRate,
            d5: raw.d5,
            high52: raw.high52,
            neglect52: raw.neglect52,
            update: raw.update || ''
        }, true);
        const chosen = raw.strategy
            ? { id: raw.strategy, name: raw.strategyName || det.strategyName }
            : { id: det.strategy, name: det.strategyName };
        const stopPrice = parseFloat((price * 0.965).toFixed(2));
        const targetPrice = parseFloat((price * 1.09).toFixed(2));
        const sigText = raw.signalText || det.signalText;

        return {
            code,
            name: displayName,
            market: normMarket,
            price,
            change,
            changeRate: chgRate,
            dailyChangeRate: chgRate,
            quoteStatus: raw.quoteStatus || 'snapshot',
            volume: raw.volume || '실시간',
            tradeAmount,
            theme,
            marketCap: mc,
            strategyId: chosen.id,
            strategy: chosen.id,
            strategyName: chosen.name,
            signalStatus: chgRate >= 0 ? 'good' : 'warn',
            signalText: sigText,
            aiReason: raw.aiReason || sigText,
            signalBasis: det.signalBasis,
            signalUpdatedAt: det.signalUpdatedAt,
            verificationLevel: raw.verificationLevel || 'candidate',
            stopLoss: stopPrice,
            stopPrice,
            targetPrice,
            briefing: raw.briefing || {
                reason: `${displayName}의 실제 OHLCV 캔들 데이터를 기반으로 ICT 8대 구름대(FVG·OB·BPR) 및 지지·저항 구조를 분석합니다.`,
                tradePlan: `현재가($${price.toFixed(2)}) 기준 시나리오 무효화 기준가 $${stopPrice.toFixed(2)}(-3.5%), 1차 목표가 $${targetPrice.toFixed(2)}(+9.0%) 참고 구간입니다.`,
                supplyFlow: `${theme} 섹터 내 거래량 기반 매물대(VPVR) 및 기술적 추세 지지를 실시간 추적합니다.`
            }
        };
    }

    function refreshMarketTabCounts() {
        const krCount = (state.universeStocks && state.universeStocks.length > 0) ? state.universeStocks.length : 0;
        const usCount = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse.length : OVERSEAS_STOCKS.length;
        const usTabBtn = document.querySelector('.cs-market-tab-btn[data-market="overseas"]');
        if (usTabBtn) {
            usTabBtn.innerHTML = `🇺🇸 미국 (${usCount.toLocaleString()})`;
            usTabBtn.title = `미국 검색 DB ${usCount.toLocaleString()}종목 (전체 티커 직접 조회 지원)`;
        }
        const allTabBtn = document.querySelector('.cs-market-tab-btn[data-market="all"]');
        if (allTabBtn) {
            if (krCount > 0) {
                const totalDb = krCount + usCount;
                allTabBtn.innerHTML = `전체 (${totalDb.toLocaleString()})`;
                allTabBtn.title = `검색 DB 합계: 국내 ${krCount.toLocaleString()}종목 + 미국 ${usCount.toLocaleString()}종목 (미국 전체 티커 직접 조회 지원)`;
            } else {
                const activeCnt = state.stocksList.length + usCount;
                allTabBtn.innerHTML = `전체 (${activeCnt.toLocaleString()}+)`;
                allTabBtn.title = `국내 전종목 로딩 중 · 현재 ${activeCnt.toLocaleString()}종목 연동`;
            }
        }
        updateScannerWatchlistTabCount();
    }

    async function loadOverseasUniverseStocks() {
        try {
            let qHub = window._dajavataQuantHubCache || null;
            if (!qHub && window._dajavataQuantHubPromise) {
                try { qHub = await window._dajavataQuantHubPromise; } catch (e) {}
            }
            if (!qHub) {
                const cb = Math.floor(Date.now() / 180000);
                if (typeof window.dajavataLoadQuantHubCache === 'function') {
                    qHub = await window.dajavataLoadQuantHubCache();
                }
                if (!qHub) {
                    const fetchQ = async (u) => {
                        const ctrl = new AbortController();
                        const tid = setTimeout(() => ctrl.abort(), 4000);
                        try {
                            const r = await fetch(u, { cache: 'no-cache', signal: ctrl.signal });
                            if (!r.ok) return null;
                            const parsed = await r.json();
                            return (parsed && (parsed.market_view || parsed.rising)) ? parsed : null;
                        } catch (e) {
                            return null;
                        } finally {
                            clearTimeout(tid);
                        }
                    };
                    const fallbackUrls = [
                        `data/quant_hub_cache.json?t=${cb}`,
                        `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/quant_hub_cache.json?t=${cb}`,
                        `/data/quant_hub_cache.json?t=${cb}`,
                        'https://dajavata-backend.onrender.com/api/quant/hub',
                        `https://cdn.jsdelivr.net/gh/sjsks1/dajavata-backend@main/data/quant_hub_cache.json?t=${cb}`
                    ];
                    for (const u of fallbackUrls) {
                        const parsed = await fetchQ(u);
                        if (parsed) {
                            qHub = parsed;
                            window._dajavataQuantHubCache = parsed;
                            break;
                        }
                    }
                }
            }
            if (!qHub) return;

            const usMap = new Map();
            // 1. 기본 17대 해외 대표주 우선 등록
            OVERSEAS_STOCKS.forEach(s => {
                usMap.set(s.code, { ...s });
            });

            // 2. Market View US (배열 형태 711개 전 종목 및 구버전 객체 형태 모두 지원)
            const mvUs = (qHub.market_view && qHub.market_view.us) || [];
            const mvUsList = Array.isArray(mvUs)
                ? mvUs
                : ['sp500', 'nasdaq', 'dow'].flatMap(k => ((mvUs[k] && mvUs[k].rows) || []));
            mvUsList.forEach(r => {
                const sym = String(r.ticker || r.symbol || r.s || '').trim().toUpperCase();
                if (!sym) return;
                const pxVal = parseFloat(r.price);
                const chgVal = (r.chg !== undefined && r.chg !== null) ? parseFloat(r.chg)
                    : ((r.changePct !== undefined && r.changePct !== null) ? parseFloat(r.changePct) : null);
                const existing = usMap.get(sym);
                if (existing) {
                    if (!isNaN(pxVal) && pxVal > 0) existing.price = pxVal;
                    if (chgVal !== null && !isNaN(chgVal)) {
                        existing.changeRate = chgVal;
                        existing.change = parseFloat((existing.price * (existing.changeRate / 100)).toFixed(2));
                    }
                    if (r.marketCap) {
                        existing.marketCap = parseFloat(r.marketCap);
                        existing.tradeAmount = formatUsCapLabel(existing.marketCap);
                    }
                } else {
                    usMap.set(sym, {
                        code: sym,
                        name: r.name || sym,
                        market: (Array.isArray(r.indexes) && r.indexes.some(x => String(x).includes('NASDAQ'))) ? 'NASDAQ' : 'NYSE/NASDAQ',
                        price: (!isNaN(pxVal) && pxVal > 0) ? pxVal : null,
                        changeRate: (chgVal !== null && !isNaN(chgVal)) ? chgVal : null,
                        marketCap: r.marketCap || 0,
                        theme: r.sector || '미국 핵심 우량주'
                    });
                }
            });

            // 3. Rising Stocks US (급등 초입 포착 복합 시그널 및 6대 카테고리 종목)
            const risingUs = (qHub.rising && qHub.rising.us) || {};
            const risingInfo = risingUs.info || {};
            Object.keys(risingInfo).forEach(symKey => {
                const sym = symKey.trim().toUpperCase();
                const inf = risingInfo[symKey] || {};
                if (!sym) return;
                const rPx = parseFloat(inf.p);
                const rChg = (inf.d1 !== undefined && inf.d1 !== null) ? parseFloat(inf.d1) : NaN;
                const existing = usMap.get(sym);
                if (existing) {
                    if (Number.isFinite(rPx) && rPx > 0) existing.price = rPx;
                    if (Number.isFinite(rChg)) {
                        existing.changeRate = rChg;
                        if (existing.price > 0) existing.change = parseFloat((existing.price * (existing.changeRate / 100)).toFixed(2));
                    }
                    if (inf.mc) {
                        existing.marketCap = parseFloat(inf.mc);
                        existing.tradeAmount = formatUsCapLabel(existing.marketCap);
                    }
                } else {
                    usMap.set(sym, {
                        code: sym,
                        name: inf.n || sym,
                        market: inf.ex || 'NASDAQ',
                        price: (Number.isFinite(rPx) && rPx > 0) ? rPx : null,
                        changeRate: Number.isFinite(rChg) ? rChg : null,
                        marketCap: inf.mc || 0,
                        theme: '미국 급등 초입 포착 (Rising)',
                        signalText: (Number.isFinite(rPx) && rPx > 0) ? '복합 수급·모멘텀 시그널 포착' : undefined
                    });
                }
            });

            // 4. Promising Stock Ranking US (낙폭과대 우량주)
            const promRows = (qHub.promising && qHub.promising.us && qHub.promising.us.rows) || [];
            promRows.forEach(r => {
                const sym = String(r.symbol || r.s || '').trim().toUpperCase();
                if (!sym || usMap.has(sym)) return;
                const pPx = parseFloat(r.price);
                const pChg = (r.changePct !== undefined && r.changePct !== null) ? parseFloat(r.changePct) : NaN;
                usMap.set(sym, {
                    code: sym,
                    name: r.name || sym,
                    market: r.exchange || 'NYSE',
                    price: (Number.isFinite(pPx) && pPx > 0) ? pPx : null,
                    changeRate: Number.isFinite(pChg) ? pChg : null,
                    marketCap: r.marketCap || 0,
                    theme: r.sector ? `${r.sector} (낙폭과대 우량주)` : '미국 낙폭과대 우량주',
                    strategy: (Number.isFinite(pPx) && pPx > 0) ? 'support-bounce' : null,
                    strategyName: (Number.isFinite(pPx) && pPx > 0) ? '추세 지지선 반등' : '분석 대기',
                    signalText: (Number.isFinite(pPx) && pPx > 0) ? (r.drawdownPct ? `고점대비 ${Number(r.drawdownPct).toFixed(1)}% · 지지 반등` : '저평가 기술적 반등') : undefined
                });
            });

            // 5. ETF Finder US (배열 500개 및 구버전 객체 형태 모두 지원)
            const etfUsRaw = qHub.etf_finder && qHub.etf_finder.us;
            const etfRows = Array.isArray(etfUsRaw) ? etfUsRaw : ((etfUsRaw && etfUsRaw.rows) || []);
            etfRows.forEach(r => {
                const sym = String(r.ticker || r.symbol || r.s || '').trim().toUpperCase();
                if (!sym || usMap.has(sym)) return;
                const pxVal = parseFloat(r.price);
                const chgVal = (r.chg !== undefined && r.chg !== null) ? parseFloat(r.chg) : NaN;
                const mcVal = parseFloat(r.marketCap || r.aum || 0);
                usMap.set(sym, {
                    code: sym,
                    name: r.name || sym,
                    market: 'US ETF',
                    price: (Number.isFinite(pxVal) && pxVal > 0) ? pxVal : null,
                    changeRate: Number.isFinite(chgVal) ? chgVal : null,
                    marketCap: mcVal,
                    tradeAmount: mcVal ? `AUM ${formatUsCapLabel(mcVal).replace('시총 ', '')}` : '미국 상장 ETF',
                    theme: `ETF · ${r.type || r.category || r.issuer || '글로벌 자산배분'}`
                });
            });

            // 6. Calendar US 주요 실적발표(Key) 종목 통합 (미조회 종목은 가짜 $100 없이 분석 대기 상태로 등록)
            const calMonths = (qHub.calendar && qHub.calendar.months) || {};
            Object.values(calMonths).forEach(mObj => {
                const earns = (mObj && mObj.earnings) || [];
                earns.forEach(e => {
                    const sym = String(e.symbol || '').trim().toUpperCase();
                    if (!sym || usMap.has(sym)) return;
                    const ePx = parseFloat(e.price);
                    const eChg = (e.changePct !== undefined && e.changePct !== null) ? parseFloat(e.changePct) : NaN;
                    usMap.set(sym, {
                        code: sym,
                        name: e.name || sym,
                        market: e.exchange || 'NYSE',
                        price: (Number.isFinite(ePx) && ePx > 0) ? ePx : null,
                        changeRate: Number.isFinite(eChg) ? eChg : null,
                        marketCap: e.marketCap || 0,
                        theme: '미국 주요 실적 발표주 (Earnings)'
                    });
                });
            });

            // 7. 정규화 및 병합 (기존 verified 상태 및 동적 추가/딥링크 티커 보존 + 시가총액 순 정렬)
            const prevExistingMap = new Map();
            (state.overseasUniverse || []).forEach(item => {
                if (item && item.code) prevExistingMap.set(String(item.code).trim().toUpperCase(), item);
            });
            const mergeVerifiedIfPresent = (fresh) => {
                const key = String(fresh.code || '').trim().toUpperCase();
                const prev = prevExistingMap.get(key);
                if (prev && prev.verificationLevel === 'verified') {
                    return {
                        ...fresh,
                        ...prev,
                        marketCap: prev.marketCap || fresh.marketCap,
                        tradeAmount: (prev.tradeAmount && prev.tradeAmount !== '-') ? prev.tradeAmount : fresh.tradeAmount,
                        theme: prev.theme || fresh.theme
                    };
                }
                return fresh;
            };

            const featuredSet = new Set(OVERSEAS_STOCKS.map(s => s.code));
            const featuredList = OVERSEAS_STOCKS.map((s, i) => {
                const updated = usMap.get(s.code) || s;
                return mergeVerifiedIfPresent(createUsStockEntry({ ...s, ...updated }, i));
            });

            const restRaw = [];
            usMap.forEach((val, key) => {
                if (!featuredSet.has(key)) {
                    restRaw.push(val);
                }
            });
            restRaw.sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0));

            const restFormatted = restRaw.map((item, idx) => mergeVerifiedIfPresent(createUsStockEntry(item, idx + featuredList.length)));

            // 기존에 동적으로 검색/딥링크 추가되었으나 캐시 풀에 없는 티커 보존
            const mergedCodes = new Set([...featuredList, ...restFormatted].map(s => String(s.code || '').trim().toUpperCase()));
            const preservedDynamic = [];
            prevExistingMap.forEach((val, key) => {
                if (!mergedCodes.has(key)) {
                    preservedDynamic.push(val);
                    mergedCodes.add(key);
                }
            });

            state.overseasUniverse = [...preservedDynamic, ...featuredList, ...restFormatted];
            window.OVERSEAS_STOCKS = state.overseasUniverse;

            // 좌측 탭 텍스트에 실시간 검색 DB 종목 수 반영
            refreshMarketTabCounts();

            updateStockList();
            if (state.currentStock) {
                renderDevilsAdvocateCard(state.currentStock);
            }
        } catch (err) {
            console.warn('[Signal Lab] 미국 전 종목 유니버스 로드 중 오류:', err);
        }
    }

    async function loadUniverseStocks() {
        // 미국 전 종목 유니버스도 병렬로 즉시 로드
        loadOverseasUniverseStocks();
        try {
            let rawList = window.allStocks || [];

            if (!rawList || rawList.length === 0) {
                const endpoints = [];
                if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                    endpoints.push('http://localhost:8001/api/stocks/fundamentals');
                }
                endpoints.push('https://dajavata-backend.onrender.com/api/stocks/fundamentals');

                for (const ep of endpoints) {
                    try {
                        const res = await fetch(ep);
                        if (res.ok) {
                            const data = await res.json();
                            if (data && data.stocks && data.stocks.length > 0) {
                                rawList = data.stocks;
                                window.allStocks = rawList;
                                break;
                            }
                        }
                    } catch (e) {
                        console.warn('[Signal Lab] Fundamentals fetch failed on:', ep);
                    }
                }
            }

            if (rawList && rawList.length > 0) {
                state.universeStocks = rawList;
                integrateUniverseStocks(rawList);
            }
        } catch (err) {
            console.warn('[Signal Lab] 전 종목 로드 시도 중:', err);
        }
    }

    // 전 종목을 다자바타 시그널 스캐너에 연동 & 분류
    function integrateUniverseStocks(rawStocks) {
        const rawMap = new Map(rawStocks.map(s => [s.code, s]));

        // 1. 대표 종목(INITIAL_FEATURED_STOCKS)의 가격/등락률/시총/전략을 최신 실시간 데이터로 즉시 동기화 (고정 해설 배제)
        INITIAL_FEATURED_STOCKS.forEach(stock => {
            const live = rawMap.get(stock.code);
            if (live && live.current_price) {
                stock.market = resolveKrMarket(live) !== 'KRX' ? resolveKrMarket(live) : stock.market;
                if (!stock._liveQuoteTs) {
                    stock.price = live.current_price;
                    const chg = live.day1 !== null && live.day1 !== undefined ? parseFloat(live.day1) : stock.changeRate;
                    stock.changeRate = chg;
                    stock.dailyChangeRate = chg;
                    stock._hasLiveDay1 = true;
                    stock.change = Math.round(stock.price * (chg / 100));
                }
                if (live.marcap && !stock._liveQuoteTs) {
                    stock.tradeAmount = formatKrMarcapLabel(live.marcap);
                }
                const det = classifyDeterministicStrategy(live, false);
                if (stock.verificationLevel !== 'verified') {
                    stock.strategy = det.strategy;
                    stock.strategyId = det.strategy;
                    stock.strategyName = det.strategyName;
                    stock.signalText = det.signalText;
                    stock.signalBasis = det.signalBasis;
                    stock.signalUpdatedAt = det.signalUpdatedAt;
                    stock.verificationLevel = 'candidate';
                }
                stock.quoteStatus = stock.quoteStatus === 'verified' ? 'verified' : 'snapshot';
                stock.stopPrice = Math.round(stock.price * 0.965);
                stock.targetPrice = Math.round(stock.price * 1.09);
                stock.briefing = {
                    reason: null,
                    tradePlan: `현재가(${stock.price.toLocaleString()}원) 기준 손절 ${stock.stopPrice.toLocaleString()}원(-3.5%), 1차 목표 ${stock.targetPrice.toLocaleString()}원(+9.0%) 참고 구간입니다.`,
                    supplyFlow: null
                };
            }
        });

        // 2. 전체 4,200 종목 정렬 및 150대 우량주 리스트 생성 (결정론적 규칙 분류 + 실제 KRX 시장 필드 사용)
        const sorted = [...rawStocks].sort((a, b) => (b.marcap || 0) - (a.marcap || 0));

        const enrichedList = sorted.slice(0, 150).map((st) => {
            const hasDay1 = st.day1 != null && Number.isFinite(Number(st.day1));
            const chgRate = hasDay1 ? Number(st.day1) : null;
            const rawPx = Number(st.current_price);
            const hasPx = Number.isFinite(rawPx) && rawPx > 0;
            const price = hasPx ? rawPx : null;
            const det = classifyDeterministicStrategy(st, false);

            const stopP = hasPx ? Math.round(price * 0.965) : 0;
            const targetP = hasPx ? Math.round(price * 1.09) : 0;

            return {
                code: st.code,
                name: st.name,
                market: resolveKrMarket(st),
                price: price,
                change: (hasPx && chgRate !== null) ? Math.round(price * (chgRate / 100)) : 0,
                changeRate: chgRate,
                dailyChangeRate: chgRate,
                _hasLiveDay1: hasDay1,
                volume: '실시간',
                tradeAmount: formatKrMarcapLabel(st.marcap),
                marcap: Number(st.marcap) > 0 ? Number(st.marcap) : 0,
                strategy: det.strategy,
                strategyId: det.strategy,
                strategyName: det.strategyName,
                verificationLevel: hasPx ? 'candidate' : 'pending',
                quoteStatus: hasPx ? 'snapshot' : 'pending',
                theme: st.neglect52 ? `52주 위치 ${Number(st.neglect52).toFixed(1)}%` : '코스피/코스닥 대표주',
                signalStatus: (chgRate !== null && chgRate < 0) ? 'warn' : 'good',
                signalText: det.signalText,
                signalBasis: det.signalBasis,
                signalUpdatedAt: det.signalUpdatedAt,
                stopPrice: stopP,
                targetPrice: targetP,
                briefing: {
                    reason: null,
                    tradePlan: hasPx
                        ? `현재가(${price.toLocaleString()}원) 기준 손절가 ${stopP.toLocaleString()}원(-3.5%), 1차 목표가 ${targetP.toLocaleString()}원(+9.0%)의 손익비 참고 타점입니다.`
                        : '실시간 캔들 로딩 후 지지/손절가를 자동 계산합니다.',
                    supplyFlow: null
                }
            };
        });

        // 3. 결합: INITIAL_FEATURED_STOCKS 우선 유지하면서 중복 제거 및 리스트 구성
        const codeSet = new Set(INITIAL_FEATURED_STOCKS.map(s => s.code));
        const combined = [...INITIAL_FEATURED_STOCKS];
        const cachedHmStocks = (window._dajavataHeatmapLiveCache && window._dajavataHeatmapLiveCache.data && window._dajavataHeatmapLiveCache.data.stocks) || null;
        enrichedList.forEach(item => {
            if (!codeSet.has(item.code)) {
                if (cachedHmStocks && cachedHmStocks[item.code] && Number(cachedHmStocks[item.code].price) > 0) {
                    const q = cachedHmStocks[item.code];
                    item.price = Number(q.price);
                    if (q.chg !== null && q.chg !== undefined && Number.isFinite(Number(q.chg))) {
                        item.changeRate = Number(q.chg);
                        item.dailyChangeRate = Number(q.chg);
                        item._liveNaverDay1 = Number(q.chg);
                        item.change = Math.round(item.price * (item.changeRate / 100));
                    }
                    if (Number(q.marcap_eok) > 0) {
                        item.tradeAmount = Number(q.marcap_eok) >= 10000
                            ? `시총 ${(Number(q.marcap_eok) / 10000).toFixed(1)}조`
                            : `시총 ${Math.round(Number(q.marcap_eok)).toLocaleString()}억`;
                    }
                    item._liveQuoteTs = window._dajavataHeatmapLiveCache.ts || Date.now();
                }
                combined.push(item);
                codeSet.add(item.code);
            }
        });

        state.stocksList = combined;

        // 4. 현재 선택된 종목이 있다면 최신 가격 반영 (단, 이미 1D 실측 캔들로 검증된 _liveQuoteDate가 있으면 스냅샷으로 덮어쓰지 않음)
        if (state.currentStock) {
            const currentLive = rawMap.get(state.currentStock.code);
            if (currentLive && currentLive.current_price && !state.currentStock._liveQuoteDate) {
                state.currentStock.price = currentLive.current_price;
                if (currentLive.day1 !== null && currentLive.day1 !== undefined) {
                    const chg = parseFloat(currentLive.day1);
                    state.currentStock.changeRate = chg;
                    state.currentStock.dailyChangeRate = chg;
                    state.currentStock._hasLiveDay1 = true;
                    state.currentStock.change = Math.round(state.currentStock.price * (chg / 100));
                }
            } else if (!state.currentStock._liveQuoteDate && state.currentCandles && state.currentCandles.length > 0) {
                const lastC = state.currentCandles[state.currentCandles.length - 1];
                if (lastC && lastC.close) {
                    state.currentStock.price = lastC.close;
                }
                if (state.activeTimeframe === '1D' && !state.currentStock._hasLiveDay1 && state.currentCandles.length >= 2) {
                    const prevC = state.currentCandles[state.currentCandles.length - 2];
                    if (prevC && prevC.close) {
                        const diff = lastC.close - prevC.close;
                        const dChg = parseFloat(((diff / prevC.close) * 100).toFixed(2));
                        state.currentStock.change = diff;
                        state.currentStock.changeRate = dChg;
                        state.currentStock.dailyChangeRate = dChg;
                    }
                }
            }
            if (currentLive && currentLive.marcap) {
                state.currentStock.tradeAmount = formatKrMarcapLabel(currentLive.marcap);
            }
            if (state.currentStock.price > 0 && !state.currentStock._liveQuoteDate) {
                state.currentStock.stopPrice = Math.round(state.currentStock.price * 0.965);
                state.currentStock.targetPrice = Math.round(state.currentStock.price * 1.09);
            }
            renderStockHeader(state.currentStock, { candles: state.currentCandles, isOverseas: isUsStockSafe(state.currentStock) });
            renderBriefingAndTables(state.currentStock);
        }

        refreshMarketTabCounts();
        updateStockList();
    }

    // -------------------------------------------------------------
    // 6. 캔들 차트 데이터셋 로드 (국내 네이버 API & 실시간 SMC 엔진 폴백)
    // -------------------------------------------------------------
    const liveChartMemCache = new Map();
    const liveChartInFlight = new Map();
    const LIVE_CHART_CACHE_TTL_MS = 180000;
    const LIVE_CHART_CACHE_MAX = 40;

    function setLiveChartMemCache(key, entry) {
        if (!key || !entry) return;
        if (liveChartMemCache.has(key)) liveChartMemCache.delete(key);
        liveChartMemCache.set(key, entry);
        while (liveChartMemCache.size > LIVE_CHART_CACHE_MAX) {
            const oldestKey = liveChartMemCache.keys().next().value;
            if (!oldestKey) break;
            liveChartMemCache.delete(oldestKey);
        }
    }

    // [H-5] 국내 1D 캔들 로드 시 네이버 실시간 등락률 일관성 유지 (클릭 시 등락률 점프 방지)
    function syncDailyChangeRateConsistent(stock, liveDayChangePct, lastCandleTime, isOverseas) {
        if (!stock) return;
        if (!isOverseas) {
            stock._krxCandleDay1 = liveDayChangePct;
            const hasNaverLive = stock._liveNaverDay1 !== undefined && stock._liveNaverDay1 !== null && Number.isFinite(Number(stock._liveNaverDay1));
            const isRecentLive = !!(stock._liveQuoteTs && (Date.now() - stock._liveQuoteTs < 120000));
            const lastDayStr = timeToDayStr(lastCandleTime, false);
            const todayStr = getTodayMarketDateStr(false);
            if (isRecentLive && hasNaverLive && Math.abs(Number(stock._liveNaverDay1) - Number(liveDayChangePct)) < 15) {
                const naverDay1 = Number(stock._liveNaverDay1);
                stock.dailyChangeRate = naverDay1;
                stock.changeRate = naverDay1;
                stock._hasLiveDay1 = true;
                stock._liveQuoteDate = lastCandleTime;
                return;
            }
        } else {
            stock._krxCandleDay1 = undefined;
        }
        stock.changeRate = liveDayChangePct;
        stock.dailyChangeRate = liveDayChangePct;
        stock._hasLiveDay1 = true;
        stock._liveQuoteDate = lastCandleTime;
    }

    // [P2-01] 동일 종목·주기 중복 네트워크 요청 병합(In-Flight Coalescing)
    const _inflightChartFetchMap = new Map();
    async function fetchLiveChartDataset(stock, tf) {
        const coalKey = `${String((stock && stock.code) || '').trim().toUpperCase()}|${String(tf || '1D').trim()}`;
        if (coalKey && _inflightChartFetchMap.has(coalKey)) {
            return _inflightChartFetchMap.get(coalKey);
        }
        const _p = _fetchLiveChartDatasetCore(stock, tf);
        _inflightChartFetchMap.set(coalKey, _p);
        try {
            return await _p;
        } finally {
            if (_inflightChartFetchMap.get(coalKey) === _p) _inflightChartFetchMap.delete(coalKey);
        }
    }
    async function _fetchLiveChartDatasetCore(stock, tf) {
        const cacheKey = `${String(stock.code || '').trim().toUpperCase()}:${tf}`;
        const cachedEntry = liveChartMemCache.get(cacheKey);
        if (cachedEntry && (Date.now() - cachedEntry.ts) < LIVE_CHART_CACHE_TTL_MS && cachedEntry.dataset && cachedEntry.dataset.candles && cachedEntry.dataset.candles.length >= 5) {
            // LRU 최근 사용 갱신
            liveChartMemCache.delete(cacheKey);
            liveChartMemCache.set(cacheKey, cachedEntry);
            // 캐시 히트 시에도 현재 요청 주기(tf)에 맞는 손절가/목표가 및 일간 변동률 재동기화
            const ds = cachedEntry.dataset;
            const lastC = ds.candles[ds.candles.length - 1];
            const prevC = ds.candles.length >= 2 ? ds.candles[ds.candles.length - 2] : null;
            if (lastC && lastC.close > 0) {
                const isOv = !!ds.isOverseas;
                let stopRatio = 0.96, targetRatio = 1.08;
                if (tf === '1Y') { stopRatio = 0.82; targetRatio = 1.35; }
                else if (tf === '1M') { stopRatio = 0.88; targetRatio = 1.22; }
                else if (tf === '1W') { stopRatio = 0.93; targetRatio = 1.14; }
                else if (tf.endsWith('h')) { stopRatio = 0.98; targetRatio = 1.04; }
                else if (tf.endsWith('m')) { stopRatio = 0.99; targetRatio = 1.02; }
                stock.price = lastC.close;
                stock.quoteStatus = 'verified';
                if (tf === '1D' && prevC && prevC.close > 0) {
                    const liveDayChangePct = parseFloat((((lastC.close - prevC.close) / prevC.close) * 100).toFixed(2));
                    stock.prevClose = prevC.close;
                    stock.change = isOv ? parseFloat((lastC.close - prevC.close).toFixed(2)) : Math.round(lastC.close - prevC.close);
                    syncDailyChangeRateConsistent(stock, liveDayChangePct, lastC.time, isOv);
                } else if ((tf.endsWith('m') || tf.endsWith('h')) && stock.prevClose > 0) {
                    const liveIntradayPct = parseFloat((((lastC.close - stock.prevClose) / stock.prevClose) * 100).toFixed(2));
                    stock.changeRate = liveIntradayPct;
                    stock.dailyChangeRate = liveIntradayPct;
                }
                stock.stopPrice = isOv ? parseFloat((lastC.close * stopRatio).toFixed(2)) : Math.round(lastC.close * stopRatio);
                stock.stopLoss = stock.stopPrice;
                stock.targetPrice = isOv ? parseFloat((lastC.close * targetRatio).toFixed(2)) : Math.round(lastC.close * targetRatio);
            }
            return ds;
        }
        if (liveChartInFlight.has(cacheKey)) {
            return liveChartInFlight.get(cacheKey);
        }
        const reqPromise = _fetchLiveChartDatasetNetwork(stock, tf, cacheKey).finally(() => {
            liveChartInFlight.delete(cacheKey);
        });
        liveChartInFlight.set(cacheKey, reqPromise);
        return reqPromise;
    }

    async function _fetchLiveChartDatasetNetwork(stock, tf, cacheKey) {
        const isOverseas = isOverseasStock(stock.code, stock.market);

        let periodType = 'dayCandle';
        if (tf.endsWith('m') || tf.endsWith('h')) periodType = tf;
        else if (tf === '1D') periodType = 'dayCandle';
        else if (tf === '1W') periodType = 'weekCandle';
        else if (tf === '1M') periodType = 'monthCandle';
        else if (tf === '1Y') periodType = 'yearCandle';

        const saveAndReturn = (ds) => {
            if (ds && !ds.isUnavailable && Array.isArray(ds.candles) && ds.candles.length >= 5) {
                const isFallbackMismatch = !!(ds.meta && ds.meta.isFallbackDaily && ds.meta.requestedTf && ds.meta.actualTf && ds.meta.requestedTf !== ds.meta.actualTf);
                if (!isFallbackMismatch) {
                    setLiveChartMemCache(cacheKey, { ts: Date.now(), dataset: ds });
                }
            }
            return ds;
        };

        // 1차 엔드포인트: 백엔드 멀티 소스 실시간 차트 API (Render 워밍업/해외→한국 왕복 지연 대응 18초 타임아웃 + 실패 시 1회 자동 재시도)
        const endpoints = [];
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            endpoints.push(`http://localhost:8001/api/chart/${stock.code}?periodType=${periodType}`);
        }
        endpoints.push(`https://dajavata-backend.onrender.com/api/chart/${stock.code}?periodType=${periodType}`);

        for (let attempt = 0; attempt < 2; attempt++) {
            for (const ep of endpoints) {
                try {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), attempt === 0 ? 18000 : 22000);
                    const res = await fetch(ep, { signal: ctrl.signal });
                    clearTimeout(tid);
                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.priceInfos && data.priceInfos.length > 0) {
                            if (isOverseas && data.shortName && (stock.name === stock.code || stock.name === `${stock.code} (${stock.code})`)) {
                                stock.name = `${data.shortName} (${stock.code})`;
                            }
                            if (isOverseas && data.exchangeName && !stock.market) {
                                stock.market = data.exchangeName === 'NMS' ? 'NASDAQ' : (data.exchangeName === 'NYQ' ? 'NYSE' : data.exchangeName);
                            }
                            return saveAndReturn(parseLivePriceInfos(data.priceInfos, tf, stock, isOverseas, {
                                requestedTf: tf,
                                provider: isOverseas ? 'Yahoo/Naver US API' : 'Naver/KRX 실시간 API'
                            }));
                        }
                    }
                } catch (err) {
                    // fall through
                }
            }
            // 미국 종목은 1차 실패 시 즉시 GoodStock123 직결 폴백으로 이동
            if (isOverseas) break;
            if (attempt === 0) {
                await new Promise(r => setTimeout(r, 900));
            }
        }

        // 2차 엔드포인트 (미국 전 종목 브라우저 직접 실시간 폴백: 백엔드 Cold Start 시에도 1초 내 최신 캔들 로드)
        if (isOverseas) {
            const baseSym = String(stock.code || '').trim().toUpperCase().split('.')[0];
            try {
                const gsRange = (tf === '1W' || tf === '1M' || tf === '1Y') ? '5Y' : '3Y';
                const ctrl = new AbortController();
                const tid = setTimeout(() => ctrl.abort(), 8000);
                const gsRes = await fetch(`https://goodstock123.com/api/fundamentals/price-history?symbol=${baseSym}&range=${gsRange}`, { signal: ctrl.signal });
                clearTimeout(tid);
                if (gsRes.ok) {
                    const gdata = await gsRes.json();
                    const pts = gdata.points || gdata.rows || gdata.prices || [];
                    if (pts.length >= 5) {
                        const dates = [];
                        const ohlc = [];
                        let hasRealOhlcCount = 0;
                        for (let i = 0; i < pts.length; i++) {
                            const pt = pts[i];
                            const dRaw = String(pt.date || pt.d || '');
                            const cVal = parseFloat(pt.close !== undefined ? pt.close : (pt.c !== undefined ? pt.c : pt.price));
                            if (dRaw && !isNaN(cVal) && cVal > 0) {
                                const hasH = (pt.high !== undefined && pt.high !== null) || (pt.h !== undefined && pt.h !== null);
                                const hasL = (pt.low !== undefined && pt.low !== null) || (pt.l !== undefined && pt.l !== null);
                                const hasO = (pt.open !== undefined && pt.open !== null) || (pt.o !== undefined && pt.o !== null);
                                if (hasH && hasL) hasRealOhlcCount++;
                                const oVal = hasO ? parseFloat(pt.open !== undefined ? pt.open : pt.o) : cVal;
                                const hVal = hasH ? parseFloat(pt.high !== undefined ? pt.high : pt.h) : Math.max(oVal, cVal);
                                const lVal = hasL ? parseFloat(pt.low !== undefined ? pt.low : pt.l) : Math.min(oVal, cVal);
                                const formattedDate = dRaw.includes('-') ? dRaw.substring(0, 10) : `${dRaw.substring(0, 4)}-${dRaw.substring(4, 6)}-${dRaw.substring(6, 8)}`;
                                dates.push(formattedDate);
                                ohlc.push([
                                    parseFloat(oVal.toFixed(2)),
                                    parseFloat(cVal.toFixed(2)),
                                    parseFloat(lVal.toFixed(2)),
                                    parseFloat(hVal.toFixed(2))
                                ]);
                            }
                        }
                        if (dates.length >= 5) {
                            const isCloseOnly = hasRealOhlcCount < Math.max(3, Math.floor(dates.length * 0.5));
                            return saveAndReturn(parseSmcChartDataset({ dates, ohlc }, tf, stock, true, {
                                requestedTf: tf,
                                provider: isCloseOnly ? 'GoodStock123 (종가 기준)' : 'GoodStock123 일봉 API',
                                isCloseOnly
                            }));
                        }
                    }
                }
            } catch (e) { }
        }

        // 3차 엔드포인트 (국내 종목 SMC 폴백)
        if (!isOverseas) {
            const smcEndpoints = [];
            if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                smcEndpoints.push(`http://localhost:8001/api/chart/smc?symbol=${stock.code}`);
            }
            smcEndpoints.push(`https://dajavata-backend.onrender.com/api/chart/smc?symbol=${stock.code}`);

            for (const ep of smcEndpoints) {
                try {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), 14000);
                    const res = await fetch(ep, { signal: ctrl.signal });
                    clearTimeout(tid);
                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.dates && data.dates.length > 0 && data.ohlc && data.ohlc.length > 0) {
                            return saveAndReturn(parseSmcChartDataset(data, tf, stock, isOverseas, {
                                requestedTf: tf,
                                provider: 'KRX SMC 일봉 API'
                            }));
                        }
                    }
                } catch (err) {
                    // fall through
                }
            }
        }

        // 최후 오프라인 폴백: 모든 실시간 API 실패 시에만 정적 data/us_candles.json 사용 (과거 캔들이 실시간 시세를 덮어쓰지 않도록 후순위 배치)
        if (isOverseas) {
            try {
                if (!window._dajavataUsCandles) {
                    const res = await fetch('data/us_candles.json');
                    if (res.ok) {
                        window._dajavataUsCandles = await res.json();
                    }
                }
                const stockData = window._dajavataUsCandles && window._dajavataUsCandles[stock.code];
                if (stockData) {
                    let candleList = null;
                    let actualStaticTf = tf;
                    if (stockData[tf] && stockData[tf].length > 0) {
                        candleList = stockData[tf];
                        actualStaticTf = tf;
                    } else if (Array.isArray(stockData) && stockData.length > 0) {
                        candleList = stockData;
                        actualStaticTf = '1D';
                    } else if (stockData['1D'] && stockData['1D'].length > 0) {
                        candleList = stockData['1D'];
                        actualStaticTf = '1D';
                    }
                    if (candleList && candleList.length > 0) {
                        const candles = candleList.map(c => ({
                            time: c.time,
                            open: c.open,
                            high: c.high,
                            low: c.low,
                            close: c.close,
                            volume: (c.volume !== undefined && c.volume !== null) ? Number(c.volume) : null
                        }));
                        const isStaticFallback = actualStaticTf !== tf;
                        return saveAndReturn(finalizeProcessedCandles(candles, actualStaticTf, stock, true, false, {
                            requestedTf: tf,
                            actualTf: actualStaticTf,
                            provider: '정적 오프라인 캐시(us_candles.json)',
                            isFallbackDaily: isStaticFallback
                        }));
                    }
                }
            } catch (err) {
                console.warn('[ChartScanner] offline us_candles fallback failed:', err);
            }
        }

        // 절대 가짜 사인파 캔들을 실제 차트처럼 속여 그리지 않고, 정직한 재시도 상태 반환
        return {
            candles: [],
            supportLine: [],
            touchPoints: [],
            isIntraday: tf.endsWith('m') || tf.endsWith('h'),
            isOverseas,
            tfChangeRate: null,
            isUnavailable: true
        };
    }

    const _CS_KR_BENCHMARKS = new Set(['KOSPI', 'KOSDAQ', '^KS11', '^KQ11']);
    const _CS_US_BENCHMARKS = new Set(['NASDAQ', 'SP500', 'SOX', 'DOW', 'NBI', 'RUT', 'WTI', 'GOLD', 'USDKRW', 'BTC', '^IXIC', '^GSPC', '^SOX', '^DJI', '^NBI', '^RUT', 'CL=F', 'GC=F', 'KRW=X', 'BTC-USD']);
    const _CS_VALID_TICKER_RE = /^[A-Za-z0-9._^=-]{1,16}$/;
    function escCsHtml(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function isUsStockSafe(stockOrCode) {
        if (typeof window.dajavataIsUsStock === 'function') {
            try { return !!window.dajavataIsUsStock(stockOrCode); } catch (e) {}
        }
        if (!stockOrCode) return false;
        let code = '', market = '', currency = '';
        if (typeof stockOrCode === 'object') {
            code = String(stockOrCode.code || stockOrCode.symbol || stockOrCode.ticker || '').trim().toUpperCase();
            market = String(stockOrCode.market || stockOrCode.exchange || '').trim().toUpperCase();
            currency = String(stockOrCode.currency || '').trim().toUpperCase();
        } else {
            code = String(stockOrCode).trim().toUpperCase();
        }
        if (['KOSPI', 'KOSDAQ', 'KONEX', 'KRX'].includes(market) || currency === 'KRW') return false;
        if (_CS_KR_BENCHMARKS.has(code)) return false;
        if (/^\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code)) return false;
        if (market === 'NASDAQ' || market === 'NYSE' || market === 'AMEX' || market === 'US MARKET' || market === 'US ETF' || market === 'NYSE/NASDAQ') return true;
        if (_CS_US_BENCHMARKS.has(code) || code.startsWith('^')) return true;
        if (/^\d+$/.test(code)) return false;
        if (/^[A-Z0-9]{1,6}=[FX]$/.test(code) || /^[A-Z]{2,6}-USD$/.test(code)) return true;
        return code.length > 0;
    }

    function isOverseasStock(code, market) {
        if (code && typeof code === 'object') return isUsStockSafe(code);
        return isUsStockSafe({ code, market });
    }

    function anyAlphabet(str) {
        return isUsStockSafe(str);
    }

    function formatTimeDisplay(t) {
        if (!t) return '-';
        if (typeof t === 'number' && Number.isFinite(t)) {
            try {
                const d = new Date(t * 1000);
                const parts = new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Asia/Seoul',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false
                }).formatToParts(d);
                const g = (k) => parts.find(p => p.type === k)?.value || '00';
                return `${g('month')}/${g('day')} ${g('hour')}:${g('minute')}`;
            } catch (e) {
                const d = new Date(t * 1000);
                return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            }
        }
        return String(t);
    }

    function formatLastBarKst(timeVal) {
        if (timeVal === undefined || timeVal === null) return '';
        if (typeof timeVal === 'number' && Number.isFinite(timeVal)) {
            try {
                const dt = new Date(timeVal * 1000);
                const parts = new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Asia/Seoul',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false
                }).formatToParts(dt);
                const g = (t) => parts.find(p => p.type === t)?.value || '';
                return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')} KST`;
            } catch (e) {
                return '';
            }
        }
        return `${String(timeVal).slice(0, 10)}`;
    }

    function finalizeProcessedCandles(candles, tf, stock, isOverseas, isIntraday, metaExtra = {}) {
        const lastTime = candles && candles.length ? candles[candles.length - 1].time : null;
        const actualTf = metaExtra.actualTf || tf;
        const requestedTf = metaExtra.requestedTf || tf;
        const dsMeta = {
            requestedTf,
            actualTf,
            provider: metaExtra.provider || (isOverseas ? 'US 시세 API' : 'KRX 시세 API'),
            lastBarKst: formatLastBarKst(lastTime),
            isFallbackDaily: !!metaExtra.isFallbackDaily || (requestedTf !== actualTf && actualTf === '1D'),
            isCloseOnly: !!metaExtra.isCloseOnly,
            barCount: Array.isArray(candles) ? candles.length : 0
        };
        // 스윙 로우 지지선 & 손절가 계산
        const supportLine = [];
        const touchPoints = [];
        if (candles.length >= 2) {
            let minCandle = candles[0];
            let minIdx = 0;
            candles.forEach((c, idx) => {
                if (c.low < minCandle.low) {
                    minCandle = c;
                    minIdx = idx;
                }
            });

            const midIdx = Math.floor((minIdx + candles.length) / 2);
            const lastCandle = candles[candles.length - 1];
            const isPeriodTf = tf === '1W' || tf === '1M' || tf === '1Y';
            let tfChangeRate = null;
            if (stock.dailyChangeRate === undefined && stock.changeRate !== null && stock.changeRate !== undefined) {
                stock.dailyChangeRate = Number(stock.changeRate);
            }
            if (!stock.tfChangeRates) stock.tfChangeRates = {};
            if (!stock.tfClosePrices) stock.tfClosePrices = {};
            if (lastCandle && lastCandle.close > 0) {
                stock.tfClosePrices[tf] = lastCandle.close;
                const hasFreshLiveBusQuote = !isOverseas
                    && stock._liveQuoteTs
                    && (Date.now() - stock._liveQuoteTs < 120000)
                    && Number.isFinite(Number(stock.price))
                    && Number(stock.price) > 0;
                const hadNoPrice = stock.price === null || stock.price === undefined || !Number.isFinite(Number(stock.price)) || Number(stock.price) <= 0;
                // [P0-06] 비일봉(주/월/연봉) 종가로 실시간 시세(stock.price) 및 일간 등락률 덮어쓰기 차단
                if (hadNoPrice || (!isPeriodTf && !hasFreshLiveBusQuote)) {
                    stock.price = lastCandle.close;
                }
                stock.quoteStatus = 'verified';
                if (candles.length >= 2) {
                    const prevCandle = candles[candles.length - 2];
                    if (prevCandle && prevCandle.close > 0) {
                        const diff = lastCandle.close - prevCandle.close;
                        tfChangeRate = parseFloat(((diff / prevCandle.close) * 100).toFixed(2));
                        stock.tfChangeRates[tf] = tfChangeRate;
                        if (tf === '1D') {
                            const liveDayChangePct = tfChangeRate;
                            stock.prevClose = prevCandle.close;
                            if (!hasFreshLiveBusQuote) {
                                stock.change = isOverseas ? parseFloat(diff.toFixed(2)) : Math.round(diff);
                            }
                            syncDailyChangeRateConsistent(stock, liveDayChangePct, lastCandle.time, isOverseas);
                        } else if (isIntraday && stock.prevClose > 0 && !hasFreshLiveBusQuote) {
                            const intradayDayPct = parseFloat((((lastCandle.close - stock.prevClose) / stock.prevClose) * 100).toFixed(2));
                            stock.change = isOverseas ? parseFloat((lastCandle.close - stock.prevClose).toFixed(2)) : Math.round(lastCandle.close - stock.prevClose);
                            stock.changeRate = intradayDayPct;
                            stock.dailyChangeRate = intradayDayPct;
                        }
                    }
                }
            }

            const p1 = minCandle.low;
            const p2 = isOverseas ? p1 + (lastCandle.close - p1) * 0.45 : Math.round(p1 + (lastCandle.close - p1) * 0.45);
            const p3 = isOverseas ? p1 + (lastCandle.close - p1) * 0.85 : Math.round(p1 + (lastCandle.close - p1) * 0.85);

            // 기간 최저점이 마지막/직전 봉일 때 중복 타임스탬프로 인한 LightweightCharts setData() 크래시 방지
            const seenSupTimes = new Set();
            const pushSupPt = (tm, pr) => {
                const tk = String(tm);
                if (tm === undefined || tm === null || seenSupTimes.has(tk)) return;
                seenSupTimes.add(tk);
                supportLine.push({ time: tm, price: pr });
            };
            pushSupPt(minCandle.time, p1);
            if (candles[midIdx] && String(candles[midIdx].time) !== String(minCandle.time) && String(candles[midIdx].time) !== String(lastCandle.time)) {
                pushSupPt(candles[midIdx].time, p2);
                touchPoints.push({ time: candles[midIdx].time, text: `${getTimeframeLabel(tf)} 지지선` });
            }
            pushSupPt(lastCandle.time, p3);
            if (supportLine.length < 2 && candles.length >= 2) {
                const firstC = candles[0];
                if (String(firstC.time) !== String(lastCandle.time)) {
                    supportLine.unshift({ time: firstC.time, price: p1 });
                }
            }

            let stopRatio = 0.96;
            let targetRatio = 1.08;
            if (tf === '1Y') { stopRatio = 0.82; targetRatio = 1.35; }
            else if (tf === '1M') { stopRatio = 0.88; targetRatio = 1.22; }
            else if (tf === '1W') { stopRatio = 0.93; targetRatio = 1.14; }
            else if (tf === '1D') { stopRatio = 0.96; targetRatio = 1.08; }
            else if (tf.endsWith('h')) { stopRatio = 0.98; targetRatio = 1.04; }
            else if (tf.endsWith('m')) { stopRatio = 0.99; targetRatio = 1.02; }

            stock.stopPrice = isOverseas ? parseFloat((lastCandle.close * stopRatio).toFixed(2)) : Math.round(lastCandle.close * stopRatio);
            stock.stopLoss = stock.stopPrice;
            stock.targetPrice = isOverseas ? parseFloat((lastCandle.close * targetRatio).toFixed(2)) : Math.round(lastCandle.close * targetRatio);

            const syncTupleToPoolEntry = (entry) => {
                if (!entry) return;
                if (!entry.tfChangeRates) entry.tfChangeRates = {};
                if (!entry.tfClosePrices) entry.tfClosePrices = {};
                if (tfChangeRate !== null) entry.tfChangeRates[tf] = tfChangeRate;
                if (lastCandle && lastCandle.close > 0) entry.tfClosePrices[tf] = lastCandle.close;
                const entryHasFreshLive = !isOverseas
                    && entry._liveQuoteTs
                    && (Date.now() - entry._liveQuoteTs < 120000)
                    && Number.isFinite(Number(entry.price))
                    && Number(entry.price) > 0;
                const entryHadNoPrice = entry.price === null || entry.price === undefined || !Number.isFinite(Number(entry.price)) || Number(entry.price) <= 0;
                if (entryHadNoPrice || (!isPeriodTf && !entryHasFreshLive)) {
                    entry.price = stock.price;
                }
                entry.quoteStatus = 'verified';
                if (tf === '1D' && tfChangeRate !== null && !entryHasFreshLive) {
                    entry.prevClose = stock.prevClose;
                    entry.change = stock.change;
                    entry.changeRate = stock.changeRate;
                    entry.dailyChangeRate = stock.dailyChangeRate;
                    entry._hasLiveDay1 = true;
                    entry._liveQuoteDate = stock._liveQuoteDate;
                } else if (isIntraday && stock.prevClose > 0 && !entryHasFreshLive) {
                    entry.prevClose = stock.prevClose;
                    entry.change = stock.change;
                    entry.changeRate = stock.changeRate;
                    entry.dailyChangeRate = stock.dailyChangeRate;
                }
                entry.stopPrice = stock.stopPrice;
                entry.stopLoss = stock.stopPrice;
                entry.targetPrice = stock.targetPrice;
            };
            syncTupleToPoolEntry(state.stocksList.find(s => s.code === stock.code));
            syncTupleToPoolEntry(state.overseasUniverse.find(s => s.code === stock.code));
            return {
                candles,
                supportLine,
                touchPoints,
                isIntraday,
                lastCandleClose: lastCandle && lastCandle.close > 0 ? lastCandle.close : null,
                isOverseas,
                tfChangeRate,
                meta: dsMeta
            };
        }

        return {
            candles,
            supportLine,
            touchPoints,
            isIntraday,
            isOverseas,
            tfChangeRate: null,
            meta: dsMeta
        };
    }

    function parseLivePriceInfos(priceInfos, tf, stock, isOverseas, metaExtra = {}) {
        const isIntraday = tf.endsWith('m') || tf.endsWith('h');
        const candles = [];
        let hasRealIntraday = false;

        priceInfos.forEach(p => {
            let timeVal;
            if (p.localDate) {
                const s = String(p.localDate);
                timeVal = `${s.substring(0, 4)}-${s.substring(4, 6)}-${s.substring(6, 8)}`;
            } else if (p.localDateTime) {
                hasRealIntraday = true;
                const s = String(p.localDateTime);
                const yr = parseInt(s.substring(0, 4));
                const mo = parseInt(s.substring(4, 6)) - 1;
                const dy = parseInt(s.substring(6, 8));
                const hr = parseInt(s.substring(8, 10));
                const mi = parseInt(s.substring(10, 12));
                // KR intraday localDateTime is KST(UTC+9); US intraday localDateTime from Yahoo is UTC.
                // Store true UTC Unix epoch seconds deterministically regardless of browser timezone.
                const utcMs = Date.UTC(yr, mo, dy, hr, mi);
                timeVal = Math.floor(utcMs / 1000) - (isOverseas ? 0 : 9 * 3600);
            }

            const openP = p.openPrice || p.currentPrice;
            const closeP = p.closePrice || p.currentPrice;
            const highP = p.highPrice || Math.max(openP, closeP);
            const lowP = p.lowPrice || Math.min(openP, closeP);
            const rawVol = p.volume !== undefined ? p.volume : (p.accumulatedTradingVolume !== undefined ? p.accumulatedTradingVolume : p.tradingVolume);
            const volNum = (rawVol !== undefined && rawVol !== null && rawVol !== '') ? Number(rawVol) : null;

            if (timeVal && openP && closeP) {
                candles.push({
                    time: timeVal,
                    open: openP,
                    high: highP,
                    low: lowP,
                    close: closeP,
                    volume: (Number.isFinite(volNum) && volNum > 0) ? volNum : null
                });
            }
        });

        // 오름차순 정렬 및 중복 타임스탬프 제거 (LightweightCharts 중복 시간 예외 원천 방지)
        if (candles.length > 1) {
            const cmpTime = (a, b) => (typeof a.time === 'number' && typeof b.time === 'number')
                ? a.time - b.time
                : String(a.time).localeCompare(String(b.time));
            candles.sort(cmpTime);
            const dedup = [];
            for (let i = 0; i < candles.length; i++) {
                if (dedup.length > 0 && String(dedup[dedup.length - 1].time) === String(candles[i].time)) {
                    dedup[dedup.length - 1] = candles[i];
                } else {
                    dedup.push(candles[i]);
                }
            }
            candles.length = 0;
            dedup.forEach(c => candles.push(c));
        }

        if (isOverseas && isIntraday && candles.length > 0 && !hasRealIntraday) {
            // 실측 분/시봉이 없는 경우 가짜 사인파 봉을 합성하지 않고 실측 일봉 그대로 반환
            return finalizeProcessedCandles(candles, '1D', stock, true, false, {
                ...metaExtra,
                requestedTf: tf,
                actualTf: '1D',
                isFallbackDaily: true
            });
        }

        return finalizeProcessedCandles(candles, tf, stock, isOverseas, isIntraday, {
            ...metaExtra,
            requestedTf: tf,
            actualTf: tf,
            isFallbackDaily: false
        });
    }

    // -------------------------------------------------------------
    // 6-1. Render 실시간 SMC 데이터 파싱 및 주/월/년봉 정밀 집계 함수
    // -------------------------------------------------------------
    function parseSmcChartDataset(data, tf, stock, isOverseas, metaExtra = {}) {
        const dates = data.dates || [];
        const ohlc = data.ohlc || [];
        const isIntraday = tf.endsWith('m') || tf.endsWith('h');

        const dailyCandles = [];
        for (let i = 0; i < dates.length; i++) {
            const d = dates[i];
            const item = ohlc[i];
            if (d && item && item.length >= 4) {
                dailyCandles.push({
                    time: d,
                    open: item[0],
                    close: item[1],
                    low: item[2],
                    high: item[3]
                });
            }
        }

        if (dailyCandles.length === 0) {
            // 유효 OHLC가 0봉이면 가짜 사인파로 진입하지 않고 기존 정직한 재시도 화면 반환 (#05)
            return {
                candles: [],
                supportLine: [],
                touchPoints: [],
                isIntraday,
                isOverseas,
                tfChangeRate: null,
                isUnavailable: true,
                meta: {
                    requestedTf: tf,
                    actualTf: tf,
                    provider: metaExtra.provider || 'SMC API',
                    isUnavailable: true
                }
            };
        }

        let finalCandles = [];

        if (tf === '1D') {
            finalCandles = dailyCandles;
        } else if (tf === '1W') {
            // 주봉 집계: 달력 주차 기준 (ISO Week)
            const weekMap = new Map();
            dailyCandles.forEach(c => {
                const parts = c.time.split('-');
                const dt = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                const day = dt.getDay() || 7;
                dt.setDate(dt.getDate() - day + 1);
                const yyyy = dt.getFullYear();
                const mm = String(dt.getMonth() + 1).padStart(2, '0');
                const dd = String(dt.getDate()).padStart(2, '0');
                const weekKey = `${yyyy}-${mm}-${dd}`;

                if (!weekMap.has(weekKey)) {
                    weekMap.set(weekKey, {
                        time: c.time,
                        open: c.open,
                        high: c.high,
                        low: c.low,
                        close: c.close
                    });
                } else {
                    const w = weekMap.get(weekKey);
                    w.time = c.time;
                    w.high = Math.max(w.high, c.high);
                    w.low = Math.min(w.low, c.low);
                    w.close = c.close;
                }
            });
            finalCandles = Array.from(weekMap.values());
        } else if (tf === '1M') {
            // 월봉 집계: YYYY-MM 기준 (2026년 6월 역대 최고가 298.7만원 정밀 반영)
            const monthMap = new Map();
            dailyCandles.forEach(c => {
                const mKey = c.time.substring(0, 7);
                if (!monthMap.has(mKey)) {
                    monthMap.set(mKey, {
                        time: `${mKey}-01`,
                        open: c.open,
                        high: c.high,
                        low: c.low,
                        close: c.close
                    });
                } else {
                    const m = monthMap.get(mKey);
                    m.high = Math.max(m.high, c.high);
                    m.low = Math.min(m.low, c.low);
                    m.close = c.close;
                }
            });
            finalCandles = Array.from(monthMap.values());
        } else if (tf === '1Y') {
            // 년봉 집계: YYYY 기준
            const yearMap = new Map();
            dailyCandles.forEach(c => {
                const yKey = c.time.substring(0, 4);
                if (!yearMap.has(yKey)) {
                    yearMap.set(yKey, {
                        time: `${yKey}-01-01`,
                        open: c.open,
                        high: c.high,
                        low: c.low,
                        close: c.close
                    });
                } else {
                    const y = yearMap.get(yKey);
                    y.high = Math.max(y.high, c.high);
                    y.low = Math.min(y.low, c.low);
                    y.close = c.close;
                }
            });
            finalCandles = Array.from(yearMap.values());
        } else if (isIntraday) {
            // SMC API는 일봉 기반이므로 가짜 사인파 분/시봉을 합성하지 않고 실측 일봉 그대로 사용
            finalCandles = dailyCandles;
            return finalizeProcessedCandles(finalCandles, '1D', stock, isOverseas, false, {
                ...metaExtra,
                requestedTf: tf,
                actualTf: '1D',
                isFallbackDaily: true
            });
        }

        return finalizeProcessedCandles(finalCandles, tf, stock, isOverseas, isIntraday, {
            ...metaExtra,
            requestedTf: tf,
            actualTf: tf,
            isFallbackDaily: false
        });
    }

    // -------------------------------------------------------------
    // 7. 메인 UI 렌더링
    // -------------------------------------------------------------
    function renderScanner(container) {
        container.innerHTML = `
            <div class="chart-scanner-container">
                <!-- 상단 헤더 & 타임프레임 종합 툴바 -->
                <header class="cs-header-section">
                    <div class="cs-header-top">
                        <div class="cs-title-wrap">
                            <h1>
                                <i class="ph-fill ph-trend-up" style="color: #3b82f6;"></i>
                                다자바타 시그널 랩
                            </h1>
                            <span class="cs-title-badge">AI 실시간 차트 스캐너 & ICT 엔진</span>
                            <p class="cs-subtitle">국내 전종목 · 미국 1,740+ 검색 DB (전체 티커 직접 조회 지원) · 스마트 머니 8대 구름대 작도</p>
                        </div>

                        <!-- 15대 타임프레임 툴바 -->
                        <div class="cs-controls-right">
                            <div class="cs-timeframe-toolbar">
                                <!-- 분봉 드롭다운 -->
                                <div class="cs-tf-dropdown-wrap">
                                    <button type="button" class="cs-tf-dropdown-btn" id="btn-tf-min" title="분봉 선택" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-tf-min">
                                        <i class="ph ph-clock"></i>
                                        <span id="label-tf-min">분봉 ▾</span>
                                    </button>
                                    <div class="cs-tf-menu" id="menu-tf-min" role="menu" aria-label="분봉 주기 선택">
                                        <div class="cs-tf-menu-header">분봉 주기 (실시간)</div>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="1m">1분봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="3m">3분봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="5m">5분봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="10m">10분봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="15m">15분봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="30m">30분봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="45m">45분봉</button>
                                    </div>
                                </div>

                                <!-- 시봉 드롭다운 -->
                                <div class="cs-tf-dropdown-wrap">
                                    <button type="button" class="cs-tf-dropdown-btn" id="btn-tf-hour" title="시봉 선택" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-tf-hour">
                                        <i class="ph ph-hourglass-simple"></i>
                                        <span id="label-tf-hour">시봉 ▾</span>
                                    </button>
                                    <div class="cs-tf-menu" id="menu-tf-hour" role="menu" aria-label="시봉 주기 선택">
                                        <div class="cs-tf-menu-header">시봉 주기</div>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="1h">1시간봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="2h">2시간봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="4h">4시간봉</button>
                                        <button type="button" role="menuitem" class="cs-tf-menu-item" data-tf="8h">8시간봉</button>
                                    </div>
                                </div>

                                <!-- 장기 주기 탭 -->
                                <div class="cs-tf-pill-group">
                                    <button class="cs-tf-btn active" data-tf="1D">일봉</button>
                                    <button class="cs-tf-btn" data-tf="1W">주봉</button>
                                    <button class="cs-tf-btn" data-tf="1M">월봉</button>
                                    <button class="cs-tf-btn" data-tf="1Y">년봉</button>
                                </div>

                                <!-- 일봉 전용 원클릭 기간 뷰 버튼 (3년치 데이터 내 0.001초 즉시 줌 · 재요청 0회) -->
                                <div class="cs-range-pill-group" id="cs-day-range-group" title="일봉 표시 기간 즉시 전환 (3년치 데이터 내 즉시 줌)">
                                    <button type="button" class="cs-range-btn" data-bars="63">3개월</button>
                                    <button type="button" class="cs-range-btn active" data-bars="135">6개월</button>
                                    <button type="button" class="cs-range-btn" data-bars="252">1년</button>
                                    <button type="button" class="cs-range-btn" data-bars="0">3년</button>
                                </div>

                                <!-- 상대강도(RS) 벤치마크/대장주 비교 오버레이 -->
                                <div class="cs-compare-actions-wrap">
                                    <div class="cs-compare-select-wrap" id="cs-compare-select-wrap">
                                        <select id="cs-compare-select" class="cs-compare-select" title="벤치마크 또는 대장주 상대수익률 비교 오버레이">
                                            <option value="">📊 비교 오버레이 (OFF)</option>
                                            <option value="KOSPI">🇰🇷 KOSPI 지수 비교</option>
                                            <option value="KOSDAQ">🇰🇷 KOSDAQ 지수 비교</option>
                                            <option value="NASDAQ">🇺🇸 NASDAQ 지수 비교</option>
                                            <option value="SP500">🇺🇸 S&amp;P 500 비교</option>
                                            <option value="SOX">🇺🇸 필라델피아 반도체(SOX)</option>
                                            <option value="005930">🔥 삼성전자 (005930)</option>
                                            <option value="000660">🔥 SK하이닉스 (000660)</option>
                                            <option value="NVDA">🇺🇸 엔비디아 (NVDA)</option>
                                        </select>
                                        <div id="cs-compare-custom-pop" class="cs-compare-custom-pop" style="display:none;" role="dialog" aria-label="비교 종목 검색">
                                            <div class="cs-cmp-pop-head">
                                                <i class="ph ph-magnifying-glass"></i>
                                                <input type="text" id="cs-compare-pop-input" class="cs-cmp-pop-input" placeholder="종목명 · 코드 · 미국 티커 · 지수 검색..." autocomplete="off">
                                                <button type="button" id="cs-compare-pop-close" class="cs-cmp-pop-close" aria-label="닫기">✕</button>
                                            </div>
                                            <div id="cs-compare-pop-recent" class="cs-cmp-pop-recent"></div>
                                            <div id="cs-compare-pop-results" class="cs-cmp-pop-results" role="listbox"></div>
                                        </div>
                                    </div>
                                    <select id="cs-compare-basis-sel" class="cs-compare-select" style="max-width:118px; font-size:11px;" title="[P3-07] 비교 오버레이 정렬·정규화 기준 선택">
                                        <option value="abs">비교: 절대시간</option>
                                        <option value="prev_close">비교: 직전종가</option>
                                        <option value="daily_norm">비교: 일간정규화</option>
                                    </select>
                                    <span id="cs-compare-alpha-badge" class="cs-compare-alpha-badge" style="display:none; font-size:11px; font-weight:800; padding:3px 7px; border-radius:5px; font-family:monospace;"></span>
                                    <button type="button" class="cs-ind-btn cs-split-mtf-btn" id="cs-btn-split-mtf" title="데스크톱 전용: 추가 API 없이 상위 타임프레임(일봉→주봉 / 분봉→일봉) 2분할 동기화 차트">◫ 2분할 MTF</button>
                                    <button type="button" class="dj-snap-trigger-btn" id="cs-btn-snapshot" title="현재 차트(지표·작도·매집대 포함)를 1200x630 브리핑 카드 PNG로 저장/복사">📸 차트 카드</button>
                                    <button type="button" class="cs-share-link-btn" id="cs-btn-share-link" title="현재 종목·타임프레임·프리셋 상태로 바로 열리는 차트 딥링크 URL 복사">🔗 링크</button>
                                    <button type="button" class="cs-share-link-btn cs-ai-prompt-btn" id="cs-btn-copy-ai-prompt" title="현재 차트·수동 작도·19대 퀀트 엔진 수치·반박 질문을 AI 분석용 마크다운 프롬프트로 복사 (클릭: 심층 반박 · Shift+클릭: ⚡ 3줄 핵심 요약)">🤖 AI 프롬프트</button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 전략 필터 칩 바 (현재 시장 선별 목록 실시간 집계 연동) -->
                    <div class="cs-strategy-bar" id="cs-strategy-bar">
                        <button class="cs-strategy-chip active" data-strategy="all" title="현재 선택된 시장 탭 선별 목록 전체">
                            전체 시그널 <span class="cs-strategy-count" id="count-all">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="ict-smc">
                            🌐 ICT 스마트 머니 <span class="cs-strategy-count" id="count-ict-smc">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="rsi-gold">
                            🔥 Wilder RSI 골든크로스 <span class="cs-strategy-count" id="count-rsi-gold">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="support-bounce">
                            🚀 추세 지지선 반등 <span class="cs-strategy-count" id="count-support-bounce">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="breakout-retest">
                            🛡️ 전고점 돌파 후 안착 <span class="cs-strategy-count" id="count-breakout-retest">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="ma-converge">
                            ⚡ 이평선 수렴 & 정배열 <span class="cs-strategy-count" id="count-ma-converge">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="bb-squeeze">
                            🎯 볼린저 밴드 스퀴즈 <span class="cs-strategy-count" id="count-bb-squeeze">0</span>
                        </button>
                        <button class="cs-strategy-chip" data-strategy="dual-buying">
                            💎 수급 강세·쌍끌이 <span class="cs-strategy-count" id="count-dual-buying">0</span>
                        </button>
                    </div>
                </header>

                <!-- 메인 본문 (좌측 종목 피드 + 수평 스플리터 + 우측 차트 & 브리핑) -->
                <div class="cs-main-body" id="cs-main-body">
                    <!-- 좌측: 종목 피드 패널 -->
                    <aside class="cs-stock-panel" id="cs-stock-panel">
                        <!-- 시장 분류 탭: 전체 / 코스피 / 코스닥 / 미국 / 관심종목 -->
                        <div class="cs-market-tabs" id="cs-market-tabs">
                            <button class="cs-market-tab-btn active" data-market="all" title="검색 DB 전체 종목 수">전체 (${((state.universeStocks.length || state.stocksList.length) + (state.overseasUniverse ? state.overseasUniverse.length : OVERSEAS_STOCKS.length)).toLocaleString()}+)</button>
                            <button class="cs-market-tab-btn" data-market="kospi">코스피</button>
                            <button class="cs-market-tab-btn" data-market="kosdaq">코스닥</button>
                            <button class="cs-market-tab-btn" data-market="overseas" title="미국 검색 DB (전체 티커 직접 조회 지원)">🇺🇸 미국 (${state.overseasUniverse ? state.overseasUniverse.length.toLocaleString() : '1,740'})</button>
                            <button class="cs-market-tab-btn cs-wl-tab-btn" data-market="watchlist" title="내 관심종목 워치리스트 (j/k 빠른 순회)">⭐ 관심 (<span id="cs-wl-tab-cnt">${readScannerWatchlistCodes().length}</span>)</button>
                        </div>

                        <div class="cs-stock-search-wrap">
                            <div class="cs-search-input-box">
                                <i class="ph ph-magnifying-glass"></i>
                                <input type="text" id="cs-search-input" placeholder="국내 전종목 · 미국 1,740+ 검색 DB (전체 티커 직접 조회 지원)">
                            </div>
                            <div class="cs-stock-filter-meta">
                                <span id="cs-filtered-meta-wrap" title="현재 필터에 해당하는 선별 종목 수와 화면 렌더링 행수">포착 종목 <strong id="cs-filtered-count">0</strong>개</span>
                                <div class="cs-live-sync-group" id="cs-live-sync-group">
                                    <span class="cs-live-sync-status" id="cs-live-sync-status" title="좌측 종목 리스트 실시간 시세 동기화 상태 (장중 30초 자동 갱신)">
                                        <span class="cs-live-dot" id="cs-live-dot"></span>
                                        <span id="cs-live-sync-time">시세 동기화 중...</span>
                                    </span>
                                    <button type="button" class="cs-live-refresh-btn" id="cs-btn-refresh-list-quotes" title="좌측 종목 리스트 실시간 가격 즉시 새로고침" aria-label="종목 리스트 실시간 가격 새로고침">
                                        <i class="ph-bold ph-arrows-clockwise"></i>
                                    </button>
                                </div>
                            </div>
                            <div class="cs-sort-bar" id="cs-sort-bar" role="group" aria-label="종목 리스트 정렬">
                                <button type="button" class="cs-sort-pill ${state.stockSort === 'default' ? 'active' : ''}" data-sort="default">기본</button>
                                <button type="button" class="cs-sort-pill ${state.stockSort === 'chg_desc' ? 'active' : ''}" data-sort="chg_desc">🔥 급등</button>
                                <button type="button" class="cs-sort-pill ${state.stockSort === 'chg_asc' ? 'active' : ''}" data-sort="chg_asc">❄️ 급락</button>
                                <button type="button" class="cs-sort-pill ${state.stockSort === 'marcap' ? 'active' : ''}" data-sort="marcap">💰 시총</button>
                            </div>
                        </div>

                        <div class="cs-stock-list" id="cs-stock-list">
                            <!-- 종목 리스트 렌더링 -->
                        </div>
                    </aside>

                    <!-- 좌우 스플리터 (종목/차트 폭 조절) -->
                    <div class="cs-resizer-h" id="cs-resizer-h">
                        <div class="cs-splitter-tooltip" style="left: 12px; top: 40px;">
                            끌어서 종목 칸과 차트 칸의 폭을 바꿉니다. 두 번 누르면 기본 폭(340px)으로 복귀
                        </div>
                    </div>

                    <!-- 우측: 스마트 캔들 차트 & AI 시그널 브리핑 -->
                    <main class="cs-chart-panel" id="cs-chart-panel">
                        <div class="cs-stock-header" id="cs-stock-header">
                            <!-- 종목 헤더 동적 렌더링 -->
                        </div>

                        <!-- 1:1 펀더멘털 & 상대강도 대결 비교 바 (비교 오버레이 활성화 시 자동 노출) -->
                        <div id="cs-compare-duel-bar" class="cs-compare-duel-bar" style="display:none;"></div>

                        <!-- 차트 범례 및 지표 토글 바 (app3.py 연동) -->
                        <div class="cs-chart-legend-bar" id="cs-chart-legend-bar">
                            <div class="cs-ind-collapse-row">
                                <span class="cs-ind-collapse-summary" id="cs-ind-collapse-summary">🎛️ 33대 지표·도구 바</span>
                                <button type="button" class="cs-ind-collapse-btn" id="cs-btn-toggle-ind-bar" title="지표 툴바를 접어 차트 세로 공간을 +130px 넓게 봅니다">▲ 지표바 접기</button>
                            </div>
                            <div class="cs-legend-top-row">
                                <div class="cs-indicator-toolbar" id="cs-indicator-toolbar">
                                    <button class="cs-ind-btn ${state.showICTZones ? 'active' : ''}" data-ind="ict-zones" title="스마트 머니 8대 구름대 전체 토글">
                                        <i class="ph-fill ph-cloud"></i> 🌐 ICT 구름대
                                    </button>
                                    <button class="cs-ind-btn ${state.strictMode ? 'active' : ''}" data-ind="high-prob" id="cs-btn-high-prob" title="유동성 스윕(BSL/SSL Sweep) 검증 완료된 고확률 구름대만 필터링 (from app3.py)">
                                        <i class="ph-fill ph-lightning" style="color: #fbbf24;"></i> ⚡ 고확률 구름대만
                                    </button>
                                    <button class="cs-ind-btn ${state.showICTSignals ? 'active' : ''}" data-ind="ict-signals" title="유동성 스윕 후 기관 타점 (Buy/Sell)">
                                        <i class="ph-fill ph-crosshair"></i> 🎯 ICT 타점
                                    </button>
                                    <button class="cs-ind-btn ${state.showHTSSignals ? 'active' : ''}" data-ind="hts-signals" title="HTS 4대 급소 (상승/하락 FVG, SSL/BSL 스윕)">
                                        <i class="ph-fill ph-test-tube"></i> 🧪 HTS 급소
                                    </button>
                                    <button class="cs-ind-btn ${state.showWilderRSI ? 'active' : ''}" data-ind="wilder-rsi" title="Wilder RSI(14) 및 골든크로스">
                                        <i class="ph-fill ph-chart-line-up"></i> 📊 Wilder RSI
                                    </button>
                                    <button class="cs-ind-btn ${state.showSupportLine ? 'active' : ''}" data-ind="support-line" title="AI 실시간 자동 스윙 지지선">
                                        <i class="ph-fill ph-shield-check"></i> 🛡️ AI 지지선
                                    </button>
                                    <label class="cs-ind-btn cs-accum-check-btn ${state.showInvestorAccum ? 'active' : ''}" id="cs-accum-master-label" title="KRX 일별 순매수 기반 외국인·기관 매집 가격대 및 추정 평단가 On/Off (미국주식은 대량거래 VPVR 자동 전환)">
                                        <input type="checkbox" id="cs-chk-investor-accum" ${state.showInvestorAccum ? 'checked' : ''}>
                                        <span>🏦 외인·기관 매집대</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn ${state.invertPriceScale ? 'active' : ''}" id="cs-invert-master-label" title="차트 가격 축(Y축)을 상하 반전하여 확증 편향 없이 지지·저항과 추세 이탈 구조를 검증합니다 (국내·미국 전 종목 지원)">
                                        <input type="checkbox" id="cs-chk-invert-scale" ${state.invertPriceScale ? 'checked' : ''}>
                                        <span>⇅ Y축 반전 뷰</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn ${state.logScale ? 'active' : ''}" id="cs-log-master-label" title="로그 스케일 ON/OFF (단축키 L) — 장기 멀티배거 추세선·채널 각도를 왜곡 없이 분석">
                                        <input type="checkbox" id="cs-chk-log-scale" ${state.logScale ? 'checked' : ''}>
                                        <span>📐 로그(L)</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn ${state.showVrvp ? 'active' : ''}" id="cs-lbl-vrvp" title="가시 구간 거래량 매물대(VRVP): 현재 화면에 보이는 캔들의 30구간 매수/매도 거래량 히스토그램 + POC 골드라인 + 70% Value Area(VAH/VAL) 표시 (국내·미국 전 주기 지원)">
                                        <input type="checkbox" id="cs-chk-vrvp" ${state.showVrvp ? 'checked' : ''}>
                                        <span>📊 매물대 VRVP</span>
                                    </label>
                                    <span class="cs-my-pos-wrap">
                                        <label class="cs-ind-btn cs-accum-check-btn ${state.showMyPositionOverlay ? 'active' : ''}" id="cs-lbl-my-pos" title="관심종목 워치리스트(평단·목표·손절) 및 트레이더 룸 활성 매매계획의 진입/TP/SL 라인과 실시간 수익률·손익비(R:R)를 차트에 표시">
                                            <input type="checkbox" id="cs-chk-my-pos" ${state.showMyPositionOverlay ? 'checked' : ''}>
                                            <span>📌 내 포지션</span>
                                        </label>
                                        <button type="button" class="cs-ql-chip cs-btn-edit-my-pos" id="cs-btn-edit-my-pos" title="현재 종목의 평단가·수량·목표가·손절가를 차트에서 바로 편집">✎</button>
                                        <div id="cs-my-pos-pop" class="cs-my-pos-pop" style="display:none;" role="dialog" aria-label="내 포지션 빠른 편집"></div>
                                    </span>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-vcp" title="마크 미너비니 VCP(변동성 수축 패턴) & Stage 2 상승추세 피벗 오버레이 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-vcp">
                                        <span>📐 VCP 패턴</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-oneil" title="윌리엄 오닐 기관 분배일(D) 및 바닥 확인일(★ FTD) 마커 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-oneil">
                                        <span>🛡️ 오닐 FTD·분배일</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-stockbee" title="Stockbee 모멘텀 버스트(4% 돌파) & 에피소딕 피벗(EP) + 과거 5/20일 성과 통계 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-stockbee">
                                        <span>🚀 Stockbee MB·EP</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-score" title="4축 정량 관측 스코어카드 (추세·확인·변동성·참여도) ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-score">
                                        <span>📊 4축 스코어</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-fib" title="ATR(14) 자동 파동 탐색 + 3대 피보나치 풀백/반전 존 + 캔들 마감 반응 시그널 & 손절·목표가 자동 계산 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-fib">
                                        <span>🌀 자동 피보나치</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-vsr" title="거래량 몰린 피벗 고점·저점만 선별해 최신 저항 1개·지지 1개·B/S/D·다이아몬드 리테스트·돌파 잔상(S/R Flip) 자동 표시 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-vsr">
                                        <span>🧱 볼륨 지지·저항</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-smc" title="Smart Money Concepts: BOS·CHoCH 시장 구조 + Strong/Weak·EQH/EQL 유동성 + 프리미엄·디스카운트 50% 존 + 전주·전월·전일 고저점 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-smc">
                                        <span>🏛️ SMC 구조·유동성</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-klc" title="키레벨 합류존(Key Level Confluence): 다중 근거 ATR 합류 점수화 + 3종 피벗·적응형 라운드넘버 + Hold/Breakout 시그널 + 3분할 익절·Snap TP2·4대 프로필 성과표 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-klc">
                                        <span>🎯 키레벨 합류존</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-mtf" title="마켓 매트릭스(MTF 6분할): 상위 시간대 캔들·SMA·VWAP·RSI·4색 MACD·RTI·ASI·Range Osc + 회귀채널·EMA89 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-mtf">
                                        <span>🧩 MTF 매트릭스</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-acp" title="오토 패턴(13종): 채널 3종·쐐기 4종·삼각형 6종 자동 식별 + 경계선 연장선 + 돌파·리테스트 판정 + EMA200 필터 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-acp">
                                        <span>🔺 오토 패턴</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-top5" title="TOP 5 통합 팩: 슈퍼트렌드(ATR+ADX) + 스퀴즈 모멘텀(BB vs KC) + 윌리엄스 Vix Fix(투매 공포·4단계 바닥검증) ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-top5">
                                        <span>⚡ 슈퍼트렌드·스퀴즈</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-classic" title="클래식 핵심 팩(무제한 무료): 일목균형표 구름대 + 5-EMA 리본(9·21·50·100·200) + 볼린저밴드 + 스토캐스틱 + ADX·±DI ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-classic">
                                        <span>📚 클래식 팩</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-avwap" title="브라이언 섀넌 앵커드 VWAP: Higher-Low 자동 리앵커링 지지 AVWAP + 고점 저항 AVWAP + 20일선 대조 + 5단계 매수·손절·홀딩·청산 타점 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-avwap">
                                        <span>⚓ 앵커드 VWAP</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-ml" title="트레이딩뷰 #1: 로렌츠 거리 머신러닝 분류(jdehorty k-NN) + 인과적 RQ 커널 추세 필터 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-ml">
                                        <span>🤖 로렌츠 ML</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-cipher" title="트레이딩뷰 #2·#4·#6: WaveTrend + VuManChu Cipher B 자금흐름 구름 + QQE MOD 하단 오실레이터 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-cipher">
                                        <span>🌊 웨이브·사이퍼B</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-mdiv" title="트레이딩뷰 #5: 10대 오실레이터(RSI·MACD·Stoch·CCI·OBV·CMF·MFI 등) 자동 합의 다이버전스 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-mdiv">
                                        <span>🔀 10종 다이버전스</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-atrend" title="트레이딩뷰 #7·#11·#12·#13·#17: AlphaTrend + Hull Suite + Chandelier Exit + Pivot ST + UT Bot 통합 추세팩 ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-atrend">
                                        <span>🎯 알파·헐·샹들리에</span>
                                    </label>
                                    <label class="cs-ind-btn cs-accum-check-btn" id="cs-lbl-ql-nw" title="트레이딩뷰 #8·#19: 리페인팅 없는 인과적 Nadaraya-Watson 커널 회귀 밴드 + 자동 추세선 돌파(B) ON/OFF">
                                        <input type="checkbox" id="cs-chk-ql-nw">
                                        <span>📈 커널 회귀 밴드</span>
                                    </label>
                                    <button type="button" class="cs-ind-btn cs-ql2-pack-btn" id="cs-btn-ql2-orderflow" title="TV 신규 Pack A: #1 CVD·흡수 다이버전스 · #4 포켓 피벗·RVOL · #7 와이코프 VSA">
                                        <span>💧 오더플로우·CVD <b class="ql2-cnt">▾</b></span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cs-ql2-pack-btn" id="cs-btn-ql2-regime" title="TV 신규 Pack B: #2 CHOP·허스트 국면 필터 · #3 와인스타인 4국면·맨스필드 RS">
                                        <span>🧭 국면·상대강도 <b class="ql2-cnt">▾</b></span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cs-ql2-pack-btn" id="cs-btn-ql2-exhaust" title="TV 신규 Pack C: #5 TD 시퀀셜(9/13/TDST) · #11 자동 엘리엇 파동 · #15 Market Profile(TPO)">
                                        <span>⏱️ 소진·파동·TPO <b class="ql2-cnt">▾</b></span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cs-ql2-pack-btn" id="cs-btn-ql2-adaptive" title="TV 신규 Pack D: #6 적응형 칼만 필터 · #8 가우시안 4극 채널 · #12 KAMA·ER · #13 Ehlers SS·Laguerre">
                                        <span>🛰️ 칼만·가우시안·DSP <b class="ql2-cnt">▾</b></span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cs-ql2-pack-btn" id="cs-btn-ql2-statbreak" title="TV 신규 Pack E: #9 Rolling Z-Score(VW) · #10 돈치안·터틀 피라미딩 · #14 2차 다항회귀 VP">
                                        <span>📐 통계회귀·터틀 <b class="ql2-cnt">▾</b></span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cql-tm-launch-btn" id="cs-btn-ql-timemachine" title="현재 종목의 실제 과거 일별 변동성으로 목표가 vs 손절가 선도달 확률을 3,000회 부트스트랩 시뮬레이션">
                                        <span>⏱️ 타임머신</span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cql-bt-launch-btn" id="cs-btn-ql-backtest" title="현재 종목 3년 캔들 기준 18대 퀀트 엔진 승률·Profit Factor·MFE/MAE 즉시 백테스트 & 차트 점프">
                                        <span>📈 신호 백테스트</span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cql-cons-launch-btn" id="cs-btn-ql-consensus" title="19대 퀀트 엔진 4대 축 컨센서스 레이더 & 통합 지지·저항 매그넷 래더">
                                        <span>🧠 컨센서스</span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cs-replay-launch-btn" id="cs-btn-bar-replay" title="미래 봉을 가리고 1봉씩 진행하며 19대 퀀트 엔진을 미래참조 0%로 실전 연습 (무료 바 리플레이)">
                                        <span>▶ 바 리플레이</span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cql-guide-btn" id="cs-btn-ql-guide" title="차트 퀀트 랩 19대 지표 해석 가이드" aria-label="차트 퀀트 랩 지표 가이드">
                                        <span>?</span>
                                    </button>
                                    <select id="cs-sel-ql-preset" class="cs-ind-btn cql-quick-preset-sel" title="1클릭 실전 지표 조합 프리셋 (기본 7종 + 내 프리셋 8종)" aria-label="실전 지표 조합 프리셋">
                                        <option value="">⚡ 퀵 프리셋 ▾</option>
                                        <option value="swing">🌊 스윙 추세 (VCP·SMC·오토패턴)</option>
                                        <option value="confluence">🎯 타점 합류 (피보·볼륨S/R·키레벨)</option>
                                        <option value="mtf">🧩 멀티 타임프레임 (MTF·꼬리존)</option>
                                        <option value="top5">⚡ 추세·공포 포착 (ST·스퀴즈·VixFix)</option>
                                        <option value="classic">📚 클래식 풀세트 (일목·5EMA·BB·Stoch·ADX)</option>
                                        <option value="avwap">⚓ 섀넌 AVWAP (앵커드VWAP·20일선·5단계타점)</option>
                                        <option value="tvtop">🏆 트레이딩뷰 Top20 (로렌츠ML·사이퍼B·알파트렌드)</option>
                                        <option value="v2_swing">🛰️ V2 스윙 국면 (와인스타인·칼만·CHOP·돈치안)</option>
                                        <option value="v2_orderflow">💧 V2 오더플로우 반전 (CVD·포켓피벗·TD9·Z-Score)</option>
                                        <option value="reset">🧹 전체 OFF</option>
                                    </select>
                                    <button type="button" class="cs-ind-btn" id="cs-btn-save-ql-preset" title="현재 켜진 지표·구름대·로그 스케일 조합을 내 프리셋으로 저장 (최대 8개)">
                                        <span>⭐ 저장</span>
                                    </button>
                                    <button type="button" class="cs-ind-btn" id="cs-btn-local-alerts" title="내 로컬 가격 알림 목록 확인 및 관리">
                                        <span>🔔 알림 <b id="cs-alert-cnt-badge">0</b></span>
                                    </button>
                                    <button type="button" class="cs-ind-btn cfs-search-launch-btn" id="cs-btn-indicator-search" title="기존 33대 지표 + 내 커스텀 수식 + 공식 수식 도서관 통합 검색 & 수식관리자 (단축키 /)">
                                        <span>🔍 지표·수식 검색 <kbd class="cfs-search-kbd">/</kbd></span>
                                    </button>
                                </div>

                                <div style="font-size: 11px; color: var(--cs-text-muted); display: flex; align-items: center; gap: 8px;">
                                    <span id="cs-rsi-status-badge"></span>
                                    <span><i class="ph ph-arrows-out-line-vertical"></i> 하단 경계선 드래그로 차트 높이 자유 조절</span>
                                </div>
                            </div>

                            <!-- 🏦 외국인·기관 매집 가격대 세부 컨트롤 바 (ON일 때만 깔끔하게 표시) -->
                            <div class="cs-accum-control-bar" id="cs-accum-control-bar" style="${state.showInvestorAccum ? '' : 'display: none;'}">
                                <div class="cs-accum-left">
                                    <span class="cs-accum-bar-title"><i class="ph-fill ph-bank" style="color:#22d3ee;"></i> 수급 매집대:</span>
                                    <label class="cs-accum-entity-chk ${state.investorAccumEntities.foreign ? 'active' : ''}" style="--ent-color:#22d3ee;">
                                        <input type="checkbox" data-accum-entity="foreign" ${state.investorAccumEntities.foreign ? 'checked' : ''}>
                                        <span class="cs-accum-dot"></span><span>외국인</span>
                                    </label>
                                    <label class="cs-accum-entity-chk ${state.investorAccumEntities.inst ? 'active' : ''}" style="--ent-color:#c084fc;">
                                        <input type="checkbox" data-accum-entity="inst" ${state.investorAccumEntities.inst ? 'checked' : ''}>
                                        <span class="cs-accum-dot"></span><span>기관</span>
                                    </label>
                                    <label class="cs-accum-entity-chk ${state.investorAccumEntities.major ? 'active' : ''}" style="--ent-color:#fbbf24;">
                                        <input type="checkbox" data-accum-entity="major" ${state.investorAccumEntities.major ? 'checked' : ''}>
                                        <span class="cs-accum-dot"></span><span>외인+기관 합산</span>
                                    </label>
                                    <span class="cs-accum-sep"></span>
                                    <div class="cs-accum-period-group" id="cs-accum-period-group">
                                        <button type="button" class="cs-accum-period-btn ${state.investorAccumPeriod === 'auto' ? 'active' : ''}" data-accum-period="auto" title="누적 순매수 최저점(매집 시작일)부터 자동 계산">자동(매집저점)</button>
                                        <button type="button" class="cs-accum-period-btn ${state.investorAccumPeriod === '60' ? 'active' : ''}" data-accum-period="60">60일</button>
                                        <button type="button" class="cs-accum-period-btn ${state.investorAccumPeriod === '120' ? 'active' : ''}" data-accum-period="120">120일</button>
                                        <button type="button" class="cs-accum-period-btn ${state.investorAccumPeriod === '240' ? 'active' : ''}" data-accum-period="240">1년(240일)</button>
                                    </div>
                                </div>
                                <div class="cs-accum-summary-pills" id="cs-accum-summary-pills">
                                    <span style="color:#94a3b8; font-size:11px;">KRX 일별 순매수 기반 추정치</span>
                                </div>
                            </div>

                            <!-- 📐 퀀트 랩 실시간 요약 스트립 (VCP · 오닐 · Stockbee · 4축 스코어 중 1개 이상 ON일 때만 표시) -->
                            <div class="cql-summary-bar" id="cs-quant-lab-bar" style="display: none;"></div>

                            <!-- ▶ 제로-미래참조 바 리플레이 연습 컨트롤 바 (옵트인 ON일 때만 표시) -->
                            <div class="cs-replay-deck" id="cs-replay-deck" style="display: none;"></div>

                            <!-- 8대 구름대 개별 선택 On/Off 바 (app3.py 확장) -->
                            <div class="cs-cloud-selector-bar" id="cs-cloud-selector-bar" style="${state.showICTZones ? '' : 'opacity: 0.45; pointer-events: none;'}">
                                <div class="cs-cs-label">
                                    <i class="ph-fill ph-stack" style="color: #38bdf8;"></i> <span>8대 구름대 선택:</span>
                                </div>
                                <div class="cs-cs-chips" id="cs-cs-chips">
                                    ${CLOUD_ZONE_DEFINITIONS.map(def => {
            const isActive = state.cloudZoneTypes[def.type] !== false;
            return `
                                            <button type="button" 
                                                    class="cs-cloud-chip ${isActive ? 'active' : ''}" 
                                                    data-cloud-type="${def.type}"
                                                    style="--chip-color: ${def.color};"
                                                    title="${def.label} (${def.type}) On/Off">
                                                <span class="cs-chip-dot"></span>
                                                <span class="cs-chip-name">${def.label}</span>
                                            </button>
                                        `;
        }).join('')}
                                </div>
                                <div class="cs-cs-actions">
                                    <button type="button" class="cs-cs-act-btn cs-cs-all-mode-btn ${state.showAllCloudZones ? 'active' : ''}" id="cs-btn-show-all-zones" title="ON 시 개수 제한 없이 선택된 구름대의 유효 구간을 누락 없이 전부 표시">♾️ 전체 표시</button>
                                    <button type="button" class="cs-cs-act-btn" id="cs-btn-all-clouds" title="8개 구름대 모두 켜기">전체 ON</button>
                                    <button type="button" class="cs-cs-act-btn" id="cs-btn-none-clouds" title="8개 구름대 모두 끄기">전체 OFF</button>
                                </div>
                            </div>
                        </div>

                        <!-- 🧩 활성 커스텀 수식 1줄 슬림 칩 바 (활성 수식 0개일 때 display:none · 기존 레이아웃 영향 0px) -->
                        <div class="cfs-active-bar" id="cs-custom-formula-active-bar"></div>

                        <!-- 세로 780px 시원한 차트 + 좌측 전문 드로잉 툴바 -->
                        <div class="cs-chart-wrapper" id="cs-chart-wrapper">
                            <!-- 차트 좌측 드로잉 툴바 -->
                            <div class="cs-drawing-toolbar" id="cs-drawing-toolbar" role="toolbar" aria-label="차트 작도 도구">
                                <button type="button" class="cs-draw-btn active" data-tool="cursor" data-tip="십자선 커서" aria-label="십자선 커서" aria-pressed="true">
                                    <i class="ph ph-plus"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="trendline" data-tip="추세선 그리기" aria-label="추세선 그리기" aria-pressed="false">
                                    <i class="ph ph-trend-up"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="horizontal" data-tip="수평 지지/저항선" aria-label="수평 지지/저항선" aria-pressed="false">
                                    <i class="ph ph-rows"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="avwap_anchor" data-tip="수동 앵커드 VWAP (원하는 저점·고점 캔들 1클릭)" aria-label="수동 앵커드 VWAP (원하는 저점·고점 캔들 1클릭)" aria-pressed="false">
                                    <i class="ph ph-anchor"></i>
                                </button>

                                <div class="cs-draw-divider"></div>

                                <!-- 1. 피보나치 & 간 그룹 (Alt+F) -->
                                <div class="cs-draw-group-wrap" id="cs-group-fibonacci">
                                    <button type="button" class="cs-draw-btn has-flyout" data-tool="fibonacci" data-group="fibonacci" data-tip="피보나치 되돌림 (Alt+F)" aria-label="피보나치 되돌림 (Alt+F)" aria-pressed="false" aria-haspopup="true" aria-expanded="false">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                            <line x1="3" y1="5" x2="21" y2="5" />
                                            <line x1="3" y1="10" x2="21" y2="10" />
                                            <line x1="3" y1="15" x2="21" y2="15" />
                                            <line x1="3" y1="20" x2="21" y2="20" />
                                            <line x1="5" y1="20" x2="19" y2="5" stroke-dasharray="2 2" />
                                            <circle cx="5" cy="20" r="2" fill="currentColor" />
                                            <circle cx="19" cy="5" r="2" fill="currentColor" />
                                        </svg>
                                        <span class="cs-draw-caret"></span>
                                    </button>
                                    <div class="cs-draw-flyout" id="cs-flyout-fibonacci">
                                        <div class="cs-flyout-header">피보나치</div>
                                        <div class="cs-flyout-item active" data-tool="fibonacci" data-tip="피보나치 되돌림 (Alt+F)">
                                            <span class="cs-flyout-item-icon">
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                                    <line x1="3" y1="5" x2="21" y2="5" /><line x1="3" y1="10" x2="21" y2="10" /><line x1="3" y1="15" x2="21" y2="15" /><line x1="3" y1="20" x2="21" y2="20" />
                                                    <line x1="5" y1="20" x2="19" y2="5" stroke-dasharray="2 2" /><circle cx="5" cy="20" r="2" fill="currentColor" /><circle cx="19" cy="5" r="2" fill="currentColor" />
                                                </svg>
                                            </span>
                                            <span class="cs-flyout-item-label">피보나치 되돌림</span>
                                            <span class="cs-flyout-item-shortcut">Alt+F</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_extension" data-tip="추세 기반 피보나치 확장">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-chart-line-up"></i></span>
                                            <span class="cs-flyout-item-label">추세 기반 피보나치 확장</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_channel" data-tip="피보나치 채널">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-arrows-out-line-vertical"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 채널</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_timezone" data-tip="피보나치 시간대">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-clock"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 시간대</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_fan" data-tip="피보나치 속도 저항 부채꼴">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-compass"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 속도 저항 부채꼴</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_time_trend" data-tip="추세 기반 피보나치 시간">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-hourglass-high"></i></span>
                                            <span class="cs-flyout-item-label">추세 기반 피보나치 시간</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_circles" data-tip="피보나치 원">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-circle-dashed"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 원</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_spiral" data-tip="피보나치 나선">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-spiral"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 나선</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_arcs" data-tip="피보나치 속도 저항 호">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-rainbow"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 속도 저항 호</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="fib_wedge" data-tip="피보나치 쐐기">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-triangle"></i></span>
                                            <span class="cs-flyout-item-label">피보나치 쐐기</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="pitchfan" data-tip="피치팬">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-fan"></i></span>
                                            <span class="cs-flyout-item-label">피치팬</span>
                                        </div>

                                        <div class="cs-flyout-divider"></div>
                                        <div class="cs-flyout-header">간</div>

                                        <div class="cs-flyout-item" data-tool="gann_box" data-tip="간 박스">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-grid-four"></i></span>
                                            <span class="cs-flyout-item-label">간 박스</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="gann_square_fixed" data-tip="간 정사각형(고정)">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-square"></i></span>
                                            <span class="cs-flyout-item-label">간 정사각형(고정)</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="gann_square" data-tip="간 정사각형">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-bounding-box"></i></span>
                                            <span class="cs-flyout-item-label">간 정사각형</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="gann_fan" data-tip="간 팬">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-aperture"></i></span>
                                            <span class="cs-flyout-item-label">간 팬</span>
                                        </div>
                                    </div>
                                </div>

                                <!-- 2. 패턴 & 엘리엇 파동 그룹 -->
                                <div class="cs-draw-group-wrap" id="cs-group-pattern">
                                    <button type="button" class="cs-draw-btn has-flyout" data-tool="xabcd" data-group="pattern" data-tip="XABCD 패턴" aria-label="XABCD 패턴" aria-pressed="false" aria-haspopup="true" aria-expanded="false">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                            <polyline points="3,19 8,6 12,16 16,7 21,19" />
                                            <line x1="3" y1="19" x2="12" y2="16" stroke-dasharray="2 2" />
                                            <line x1="8" y1="6" x2="16" y2="7" stroke-dasharray="2 2" />
                                            <circle cx="3" cy="19" r="1.5" fill="currentColor" />
                                            <circle cx="8" cy="6" r="1.5" fill="currentColor" />
                                            <circle cx="12" cy="16" r="1.5" fill="currentColor" />
                                            <circle cx="16" cy="7" r="1.5" fill="currentColor" />
                                            <circle cx="21" cy="19" r="1.5" fill="currentColor" />
                                        </svg>
                                        <span class="cs-draw-caret"></span>
                                    </button>
                                    <div class="cs-draw-flyout" id="cs-flyout-pattern">
                                        <div class="cs-flyout-header">차트 패턴</div>
                                        <div class="cs-flyout-item active" data-tool="xabcd" data-tip="XABCD 패턴">
                                            <span class="cs-flyout-item-icon">
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                                    <polyline points="3,19 8,6 12,16 16,7 21,19" />
                                                    <line x1="3" y1="19" x2="12" y2="16" stroke-dasharray="2 2" /><line x1="8" y1="6" x2="16" y2="7" stroke-dasharray="2 2" />
                                                    <circle cx="3" cy="19" r="1.5" fill="currentColor" /><circle cx="8" cy="6" r="1.5" fill="currentColor" /><circle cx="12" cy="16" r="1.5" fill="currentColor" /><circle cx="16" cy="7" r="1.5" fill="currentColor" /><circle cx="21" cy="19" r="1.5" fill="currentColor" />
                                                </svg>
                                            </span>
                                            <span class="cs-flyout-item-label">XABCD 패턴</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="cypher" data-tip="사이퍼 패턴">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-polygon"></i></span>
                                            <span class="cs-flyout-item-label">사이퍼 패턴</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="head_shoulders" data-tip="헤드앤숄더">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-user"></i></span>
                                            <span class="cs-flyout-item-label">헤드앤숄더</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="abcd" data-tip="ABCD 패턴">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-intersect"></i></span>
                                            <span class="cs-flyout-item-label">ABCD 패턴</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="triangle_pattern" data-tip="삼각형 패턴">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-triangle"></i></span>
                                            <span class="cs-flyout-item-label">삼각형 패턴</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="three_drives" data-tip="쓰리 드라이브 패턴">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-wave-sine"></i></span>
                                            <span class="cs-flyout-item-label">쓰리 드라이브 패턴</span>
                                        </div>

                                        <div class="cs-flyout-divider"></div>
                                        <div class="cs-flyout-header">엘리엇 파동</div>

                                        <div class="cs-flyout-item" data-tool="elliott_15" data-tip="엘리엇 충격파(1-5)">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-chart-line-up"></i></span>
                                            <span class="cs-flyout-item-label">엘리엇 충격파(1-5)</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="elliott_abc" data-tip="엘리엇 조정파(A-C)">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-chart-line-down"></i></span>
                                            <span class="cs-flyout-item-label">엘리엇 조정파(A-C)</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="elliott_triangle" data-tip="엘리엇 삼각 파동(A-E)">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-trend-down"></i></span>
                                            <span class="cs-flyout-item-label">엘리엇 삼각 파동(A-E)</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="elliott_double" data-tip="엘리엇 이중 조합 파동(W-Y)">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-git-commit"></i></span>
                                            <span class="cs-flyout-item-label">엘리엇 이중 조합 파동(W-Y)</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="elliott_triple" data-tip="엘리엇 삼중 조합 파동(W-Z)">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-git-merge"></i></span>
                                            <span class="cs-flyout-item-label">엘리엇 삼중 조합 파동(W-Z)</span>
                                        </div>

                                        <div class="cs-flyout-divider"></div>
                                        <div class="cs-flyout-header">주기</div>

                                        <div class="cs-flyout-item" data-tool="cycle_lines" data-tip="주기선">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-lines"></i></span>
                                            <span class="cs-flyout-item-label">주기선</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="time_cycles" data-tip="시간 주기">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-clock-countdown"></i></span>
                                            <span class="cs-flyout-item-label">시간 주기</span>
                                        </div>
                                        <div class="cs-flyout-item" data-tool="sine_line" data-tip="사인지선">
                                            <span class="cs-flyout-item-icon"><i class="ph ph-wave-sine"></i></span>
                                            <span class="cs-flyout-item-label">사인지선</span>
                                        </div>
                                    </div>
                                </div>

                                <div class="cs-draw-divider"></div>

                                <button type="button" class="cs-draw-btn" data-tool="select_draw" data-tip="작도 선택 · 드래그 이동 · 단건 삭제" aria-label="작도 선택 · 드래그 이동 · 단건 삭제" aria-pressed="false">
                                    <i class="ph ph-cursor-click"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="long_pos" data-tip="롱 손익비 박스 (진입·손절·목표 → 계산기 전송)" aria-label="롱 손익비 박스 (진입·손절·목표 → 계산기 전송)" aria-pressed="false" style="color:#10b981;">
                                    <i class="ph ph-arrow-square-up-right"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="short_pos" data-tip="숏 손익비 박스 (진입·손절·목표 → 계산기 전송)" aria-label="숏 손익비 박스 (진입·손절·목표 → 계산기 전송)" aria-pressed="false" style="color:#f87171;">
                                    <i class="ph ph-arrow-square-down-right"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="box" data-tip="매물대 박스 구간" aria-label="매물대 박스 구간" aria-pressed="false">
                                    <i class="ph ph-selection-plus"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="brush" data-tip="자유 브러시" aria-label="자유 브러시" aria-pressed="false">
                                    <i class="ph ph-paint-brush"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="text" data-tip="텍스트 메모" aria-label="텍스트 메모" aria-pressed="false">
                                    <i class="ph ph-text-t"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="ruler" data-tip="측정 도구 (봉수·변동률)" aria-label="측정 도구 (봉수·변동률)" aria-pressed="false">
                                    <i class="ph ph-ruler"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="zoom" data-tip="돋보기 줌" aria-label="돋보기 줌" aria-pressed="false">
                                    <i class="ph ph-magnifying-glass-plus"></i>
                                </button>

                                <div class="cs-draw-divider"></div>

                                <button type="button" class="cs-draw-btn" data-tool="magnet" id="btn-draw-magnet" data-tip="자석 스냅 모드 (고/저가 자동 흡착)" aria-label="자석 스냅 모드 (고/저가 자동 흡착)" aria-pressed="false">
                                    <i class="ph ph-magnet"></i>
                                </button>
                                <button type="button" class="cs-draw-btn" data-tool="clear" id="btn-draw-clear" data-tip="내 작도 전체 지우기" aria-label="내 작도 전체 지우기" style="color: #ef4444;">
                                    <i class="ph ph-trash"></i>
                                </button>
                            </div>

                            <!-- 차트 메인 영역 + 인터랙티브 작도 오버레이 캔버스 -->
                            <div class="cs-chart-canvas-box" id="cs-chart-canvas-box">
                                <div id="cs-tv-chart"></div>
                                <canvas class="cs-drawing-overlay" id="cs-drawing-overlay"></canvas>
                                <div id="cs-draw-sel-bar" class="cs-draw-sel-bar" style="display:none;"></div>
                            </div>

                            <!-- 좌·우 2분할 비율 드래그 조절 리사이저 (데스크톱 2분할 ON 시 표시) -->
                            <div class="cs-split-mtf-resizer" id="cs-split-mtf-resizer" title="드래그하여 좌·우 분할 비율 조절 (더블클릭 시 62:38 기본 복원)"></div>

                            <!-- 우측 2분할 MTF 상위봉 동기화 차트 패널 (v115 Phase 1~3 독립 지표 풀 탑재) -->
                            <div class="cs-split-mtf-pane" id="cs-split-mtf-pane" style="display:none;">
                                <div class="cs-split-mtf-head">
                                    <span class="cs-split-mtf-head-left">
                                        <select class="cs-split-mtf-tf-sel" id="cs-split-mtf-tf-sel" aria-label="2분할 상위봉 주기 선택" title="상위봉 주기 선택 (자동 또는 수동 지정)">
                                            <option value="auto">자동 상위봉</option>
                                            <option value="1D">일봉 (1D)</option>
                                            <option value="1W">주봉 (1W)</option>
                                            <option value="1M">월봉 (1M)</option>
                                            <option value="1Y">년봉 (1Y)</option>
                                        </select>
                                        <span class="cs-split-mtf-title" id="cs-split-mtf-title">◫ 주봉(1W)</span>
                                    </span>
                                    <span class="cs-split-mtf-head-right">
                                        <button type="button" class="cs-split-mtf-mini-btn" id="cs-split-mtf-ind-btn" aria-expanded="false" title="2분할 차트 전용 지표 선택 (ICT·BB·슈퍼트렌드·VRVP·피보나치·퀀트랩 4종·RSI)">📊 지표</button>
                                        <button type="button" class="cs-split-mtf-mini-btn" id="cs-split-mtf-log-btn" title="2분할 차트 로그 스케일 전환">L</button>
                                        <button type="button" class="cs-split-mtf-close" id="cs-split-mtf-close" aria-label="2분할 MTF 닫기">✕</button>
                                    </span>
                                </div>
                                <div class="cs-split-mtf-ind-pop" id="cs-split-mtf-ind-pop" style="display:none;" role="dialog" aria-label="2분할 MTF 지표 설정"></div>
                                <div class="cs-split-mtf-chart-wrap" id="cs-split-mtf-chart-wrap">
                                    <div class="cs-split-mtf-legend" id="cs-split-mtf-legend"></div>
                                    <div class="cs-split-mtf-chart" id="cs-split-mtf-chart"></div>
                                    <canvas class="cs-split-mtf-overlay" id="cs-split-mtf-overlay"></canvas>
                                </div>
                                <div class="cs-split-mtf-rsi-wrap" id="cs-split-mtf-rsi-wrap">
                                    <div class="cs-split-mtf-rsi-resizer" id="cs-split-mtf-rsi-resizer" title="위아래로 드래그하여 RSI 패널 높이 조절 (100~260px)"><span></span></div>
                                    <div class="cs-split-mtf-rsi-bar">
                                        <span class="cs-split-mtf-rsi-hdr" id="cs-split-mtf-rsi-hdr">Wilder RSI(14)</span>
                                        <div class="cs-split-mtf-rsi-size-grp" role="group" aria-label="2분할 RSI 높이 조절">
                                            <button type="button" class="cs-split-mtf-rsi-sz-btn" data-split-rsi-h="110">소</button>
                                            <button type="button" class="cs-split-mtf-rsi-sz-btn" data-split-rsi-h="150">중</button>
                                            <button type="button" class="cs-split-mtf-rsi-sz-btn" data-split-rsi-h="210">대</button>
                                        </div>
                                    </div>
                                    <div class="cs-split-mtf-rsi-chart" id="cs-split-mtf-rsi-chart"></div>
                                </div>
                            </div>
                        </div>

                        <!-- 상하 스플리터: 차트 높이 마우스 드래그 조절 바 -->
                        <div class="cs-resizer-v" id="cs-resizer-v">
                            <div class="cs-splitter-tooltip" style="bottom: 14px; left: 50%; transform: translateX(-50%);">
                                끌어서 차트 높이를 바꿉니다 (480~1400px). 두 번 누르면 기본 높이(600px)로 복귀
                            </div>
                        </div>

                        <!-- 🧩 MTF 마켓 매트릭스 6분할 패널 (기본 숨김 · ON 시에만 표시 · 메인 차트 1px도 가리지 않음) -->
                        <div class="cql-mtf-panel" id="cs-mtf-matrix-panel" style="display: none;"></div>

                        <!-- ⚡ TOP 5 오실레이터 드로어: 스퀴즈 모멘텀 & 윌리엄스 Vix Fix (기본 숨김 · 메인 차트 무간섭) -->
                        <div class="cql-mtf-panel cql-top5-panel" id="cs-top5-osc-panel" style="display: none;"></div>

                        <!-- 📚 클래식 오실레이터 드로어: 스토캐스틱 & ADX·±DI (기본 숨김 · 메인 차트 무간섭) -->
                        <div class="cql-mtf-panel cql-top5-panel" id="cs-classic-osc-panel" style="display: none;"></div>

                        <!-- 🌊 트레이딩뷰 Top20 오실레이터 드로어: VuManChu Cipher B · WaveTrend · QQE MOD (기본 숨김 · 메인 차트 무간섭) -->
                        <div class="cql-mtf-panel cql-tv-osc-panel" id="cs-tv-legend-osc-panel" style="display: none;"></div>

                        <!-- [차트 하단 안내] 자동 수집 & 재배포 금지 바 -->
                        <div class="cs-anti-scrape-bar">
                            <div class="cs-as-left">
                                <span class="cs-as-badge"><i class="ph-bold ph-shield-check"></i> 자동 수집 & 재배포 금지</span>
                                <span class="cs-as-text">본 다자바타 시그널 랩의 차트 알고리즘 및 분석 데이터는 독자 개발 자산이며, 스크래퍼/봇을 이용한 무단 자동 수집 및 상업적 재배포를 엄격히 금지합니다.</span>
                            </div>
                            <div class="cs-as-right">
                                <span class="cs-as-sub">DAJAVATA QUANT LAB · PROTECTED</span>
                            </div>
                        </div>

                        <!-- 하단 AI 시그널 브리핑 카드 & ICT 상세 분석 표 -->
                        <div class="cs-ai-briefing-wrap" id="cs-ai-briefing-wrap">
                            <!-- 브리핑 카드 & ICT 분석 표 동적 렌더링 -->
                        </div>
                    </main>
                </div>
                <!-- [P3-05] 모바일 한 손 조작 하단 주기 바 & 집중/전체화면 -->
                <div class="cs-mobile-tf-dock" id="cs-mobile-tf-dock" role="toolbar" aria-label="모바일 빠른 주기 전환">
                    <button type="button" data-mob-tf="15m">15분</button>
                    <button type="button" data-mob-tf="1h">1시간</button>
                    <button type="button" data-mob-tf="1D" class="active">일봉</button>
                    <button type="button" data-mob-tf="1W">주봉</button>
                    <button type="button" data-mob-tf="1M">월봉</button>
                    <button type="button" id="cs-mob-dock-focus" title="모바일 차트 집중 보기 토글">🎯 집중</button>
                </div>
            </div>
        `;

        bindEvents(container);
        initSplitters(container);
        initDrawingEngine(container);

        updateStockList();
        selectStock(state.selectedStockCode);
        loadUniverseStocks();
        if ((!window._dajavataMarketNoteCache || !window._dajavataNewsWireCache) && typeof window.dajavataEnsureIntelCaches === 'function') {
            window.dajavataEnsureIntelCaches()
                .then(() => { if (state.currentStock) renderDevilsAdvocateCard(state.currentStock); })
                .catch(() => {});
        }
    }

    // -------------------------------------------------------------
    // 8. 스플리터 (리사이저) 엔진: 좌우 폭 & 상하 높이 드래그 조절
    // -------------------------------------------------------------
    function initSplitters(container) {
        const resizerH = container.querySelector('#cs-resizer-h');
        const resizerV = container.querySelector('#cs-resizer-v');
        const stockPanel = container.querySelector('#cs-stock-panel');
        const chartWrapper = container.querySelector('#cs-chart-wrapper');
        const chartCanvasBox = container.querySelector('#cs-chart-canvas-box');

        const CHART_HEIGHT_KEY = 'dajavata_chart_height_v1';
        const DEFAULT_CHART_H = 600;
        const MIN_CHART_H = 480;
        const MAX_CHART_H = 1400;

        let isResizingH = false;
        let isResizingV = false;
        let dragStartY = 0;
        let dragStartH = DEFAULT_CHART_H;
        let syncRafId = 0;

        function syncChartDimensions() {
            if (state.chartInstance && chartCanvasBox && chartWrapper) {
                const w = chartCanvasBox.clientWidth;
                const h = chartWrapper.clientHeight;
                if (w >= 40 && h >= 40) {
                    state.chartInstance.applyOptions({ width: w, height: h });
                }
            }
            resizeSplitMtfChart();
            resizeDrawingOverlay();
        }

        function scheduleSyncDimensions() {
            if (syncRafId) return;
            syncRafId = requestAnimationFrame(() => {
                syncRafId = 0;
                syncChartDimensions();
            });
        }

        // 저장된 사용자 지정 차트 높이 복원 (데스크톱 전용, 모바일 반응형 레이아웃 보존)
        if (chartWrapper && window.innerWidth > 900) {
            try {
                const savedH = Number(localStorage.getItem(CHART_HEIGHT_KEY));
                if (Number.isFinite(savedH) && savedH >= MIN_CHART_H && savedH <= MAX_CHART_H) {
                    chartWrapper.style.height = `${Math.round(savedH)}px`;
                }
            } catch (e) {}
        }

        if (resizerH && stockPanel) {
            resizerH.addEventListener('mousedown', (e) => {
                e.preventDefault();
                isResizingH = true;
                resizerH.classList.add('resizing');
                document.body.style.cursor = 'col-resize';
                document.body.style.userSelect = 'none';
            });

            resizerH.addEventListener('dblclick', () => {
                stockPanel.style.width = '340px';
                syncChartDimensions();
            });
        }

        if (resizerV && chartWrapper) {
            resizerV.addEventListener('mousedown', (e) => {
                e.preventDefault();
                isResizingV = true;
                dragStartY = e.clientY;
                dragStartH = chartWrapper.clientHeight || DEFAULT_CHART_H;
                resizerV.classList.add('resizing');
                document.body.style.cursor = 'row-resize';
                document.body.style.userSelect = 'none';
            });

            resizerV.addEventListener('dblclick', () => {
                chartWrapper.style.height = `${DEFAULT_CHART_H}px`;
                try { localStorage.removeItem(CHART_HEIGHT_KEY); } catch (e) {}
                syncChartDimensions();
            });
        }

        if (window._csSplitterMouseMove) {
            window.removeEventListener('mousemove', window._csSplitterMouseMove);
        }
        if (window._csSplitterMouseUp) {
            window.removeEventListener('mouseup', window._csSplitterMouseUp);
        }

        window._csSplitterMouseMove = (e) => {
            if (isResizingH && stockPanel) {
                const containerRect = container.getBoundingClientRect();
                let newWidth = e.clientX - containerRect.left;
                if (newWidth < 220) newWidth = 220;
                if (newWidth > 600) newWidth = 600;
                stockPanel.style.width = `${Math.round(newWidth)}px`;
                scheduleSyncDimensions();
            }

            if (isResizingV && chartWrapper) {
                let newHeight = dragStartH + (e.clientY - dragStartY);
                if (newHeight < MIN_CHART_H) newHeight = MIN_CHART_H;
                if (newHeight > MAX_CHART_H) newHeight = MAX_CHART_H;
                chartWrapper.style.height = `${Math.round(newHeight)}px`;
                scheduleSyncDimensions();
            }
        };

        window._csSplitterMouseUp = () => {
            if (isResizingH || isResizingV) {
                const wasV = isResizingV;
                isResizingH = false;
                isResizingV = false;
                if (resizerH) resizerH.classList.remove('resizing');
                if (resizerV) resizerV.classList.remove('resizing');
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                if (wasV && chartWrapper) {
                    const finalH = Math.round(chartWrapper.clientHeight);
                    if (finalH >= MIN_CHART_H && finalH <= MAX_CHART_H) {
                        try { localStorage.setItem(CHART_HEIGHT_KEY, String(finalH)); } catch (e) {}
                    }
                }
                syncChartDimensions();
            }
        };

        window.addEventListener('mousemove', window._csSplitterMouseMove);
        window.addEventListener('mouseup', window._csSplitterMouseUp);
    }

    // -------------------------------------------------------------
    // 9. 인터랙티브 드로잉 & ICT 구름대 오버레이 렌더링
    // -------------------------------------------------------------
    const MULTI_POINT_CONFIG = {
        'xabcd': { count: 5, name: 'XABCD 패턴', labels: ['X', 'A', 'B', 'C', 'D'] },
        'cypher': { count: 5, name: '사이퍼 패턴', labels: ['X', 'A', 'B', 'C', 'D'] },
        'head_shoulders': { count: 5, name: '헤드앤숄더', labels: ['좌견', '넥1', '두부', '넥2', '우견'] },
        'three_drives': { count: 6, name: '쓰리 드라이브', labels: ['D1', 'R1', 'D2', 'R2', 'D3', '완성'] },
        'elliott_15': { count: 5, name: '엘리엇 충격파', labels: ['(1)', '(2)', '(3)', '(4)', '(5)'] },
        'abcd': { count: 4, name: 'ABCD 패턴', labels: ['A', 'B', 'C', 'D'] },
        'triangle_pattern': { count: 4, name: '삼각형 패턴', labels: ['A', 'B', 'C', 'D'] },
        'elliott_triangle': { count: 5, name: '엘리엇 삼각 파동', labels: ['(A)', '(B)', '(C)', '(D)', '(E)'] },
        'elliott_abc': { count: 3, name: '엘리엇 조정파', labels: ['(A)', '(B)', '(C)'] },
        'fib_extension': { count: 3, name: '추세 기반 피보나치 확장', labels: ['시작', '고점', '되돌림'] },
        'fib_channel': { count: 3, name: '피보나치 채널', labels: ['기저1', '기저2', '채널폭'] },
        'cycle_lines': { count: 2, name: '주기선', labels: ['시작', '1주기'] },
        'time_cycles': { count: 2, name: '시간 주기', labels: ['시작', '1주기'] },
        'sine_line': { count: 2, name: '사인지선', labels: ['시작', '파장'] },
        'gann_box': { count: 2, name: '간 박스', labels: ['모서리1', '모서리2'] },
        'gann_square': { count: 2, name: '간 정사각형', labels: ['모서리1', '모서리2'] },
        'gann_square_fixed': { count: 2, name: '간 정사각형(고정)', labels: ['모서리1', '모서리2'] },
        'gann_fan': { count: 2, name: '간 팬', labels: ['원점', '1x1각도'] },
        'fib_timezone': { count: 2, name: '피보나치 시간대', labels: ['기준1', '기준2'] },
        'fib_fan': { count: 2, name: '피보나치 부채꼴', labels: ['원점', '목표'] },
        'fib_time_trend': { count: 3, name: '추세 기반 피보나치 시간', labels: ['시작', '추세끝', '되돌림'] },
        'fib_circles': { count: 2, name: '피보나치 원', labels: ['중심', '반경'] },
        'fib_spiral': { count: 2, name: '피보나치 나선', labels: ['중심', '방향'] },
        'fib_arcs': { count: 2, name: '피보나치 호', labels: ['기준1', '기준2'] },
        'fib_wedge': { count: 2, name: '피보나치 쐐기', labels: ['시작', '끝'] },
        'pitchfan': { count: 3, name: '피치팬', labels: ['원점', '핸들1', '핸들2'] },
        'elliott_double': { count: 3, name: '엘리엇 이중 조합 파동', labels: ['(W)', '(X)', '(Y)'] },
        'elliott_triple': { count: 5, name: '엘리엇 삼중 조합 파동', labels: ['(W)', '(X)', '(Y)', '(X2)', '(Z)'] }
    };

    const USER_DRAWINGS_STORAGE_KEY = 'dajavata_user_drawings_v1';

    function readUserDrawingsStore() {
        if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.exportAllSync === 'function') {
            return window.DajavataDrawingsVault.exportAllSync();
        }
        try {
            const raw = localStorage.getItem(USER_DRAWINGS_STORAGE_KEY);
            if (!raw) return { order: [], items: {} };
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return { order: [], items: {} };
            return {
                order: Array.isArray(parsed.order) ? parsed.order : [],
                items: (parsed.items && typeof parsed.items === 'object') ? parsed.items : {}
            };
        } catch (e) {
            return { order: [], items: {} };
        }
    }

    function loadUserDrawingsForStock(code) {
        const key = String(code || '').trim().toUpperCase();
        if (!key) return [];
        if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.getForStock === 'function') {
            return window.DajavataDrawingsVault.getForStock(key);
        }
        const store = readUserDrawingsStore();
        const arr = store.items[key];
        return Array.isArray(arr) ? arr.slice() : [];
    }

    function saveUserDrawingsForStock(code, list) {
        const key = String(code || '').trim().toUpperCase();
        if (!key) return;
        const cleanList = Array.isArray(list) ? list.slice() : [];
        if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.saveForStock === 'function') {
            window.DajavataDrawingsVault.saveForStock(key, cleanList, {
                onError: (errMsg) => {
                    showScannerToast(`작도 저장 실패(${errMsg || '저장 공간 부족'}): 트레이더 룸 데이터 보관함에서 JSON 백업을 권장합니다.`);
                }
            }).then((res) => {
                if (res && res.conflict) {
                    showScannerToast('다른 탭에서 동일 종목 작도가 동시 수정되어 최신 변경분을 기준으로 저장되었습니다.');
                }
                syncDrawingCountBadge();
            }).catch(() => {});
            return;
        }
        // Standalone fallback (IndexedDB Vault 미로드 시에도 30/40 자동 절단 금지)
        try {
            const store = readUserDrawingsStore();
            if (cleanList.length === 0) {
                delete store.items[key];
                store.order = store.order.filter(k => k !== key);
            } else {
                store.items[key] = cleanList;
                store.order = [key, ...store.order.filter(k => k !== key)];
            }
            localStorage.setItem(USER_DRAWINGS_STORAGE_KEY, JSON.stringify(store));
        } catch (e) {
            showScannerToast('브라우저 저장 공간이 부족합니다. 트레이더 룸 데이터 보관함에서 JSON 백업을 권장합니다.');
        }
    }

    function syncDrawingCountBadge() {
        const clearBtn = document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool="clear"]');
        if (!clearBtn) return;
        const cnt = Array.isArray(state.userDrawings) ? state.userDrawings.length : 0;
        const vaultSt = (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.getStatus === 'function')
            ? window.DajavataDrawingsVault.getStatus()
            : null;
        const modeLabel = (vaultSt && vaultSt.idbVerified)
            ? `IndexedDB 대용량 저장 · 전체 ${vaultSt.stockCount}종목 보관`
            : '로컬 저장소 보관';
        let badge = clearBtn.querySelector('.cs-draw-count-badge');
        if (cnt > 0) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'cs-draw-count-badge';
                clearBtn.appendChild(badge);
            }
            badge.textContent = `${cnt}`;
            clearBtn.title = `현재 종목 수동 작도 ${cnt}개 전체 지우기 (${modeLabel})`;
        } else {
            if (badge) badge.remove();
            clearBtn.title = `모든 작도 지우기 (${modeLabel})`;
        }
    }

    function persistCurrentDrawings() {
        saveUserDrawingsForStock(state.selectedStockCode, state.userDrawings);
        syncDrawingCountBadge();
    }

    function snapPointWithMagnet(rawX, rawY) {
        if (!state.isMagnet || !state.chartInstance || !state.candlestickSeries || !state.currentCandles || state.currentCandles.length === 0) {
            return { x: rawX, y: rawY, snapped: false };
        }
        try {
            const ts = state.chartInstance.timeScale();
            const ser = state.candlestickSeries;
            const logical = ts.coordinateToLogical(rawX);
            if (logical == null || !Number.isFinite(logical)) return { x: rawX, y: rawY, snapped: false };
            const idx = Math.max(0, Math.min(state.currentCandles.length - 1, Math.round(logical)));
            const c = state.currentCandles[idx];
            if (!c) return { x: rawX, y: rawY, snapped: false };
            const cx = ts.timeToCoordinate(c.time);
            const candidates = [
                { k: 'H', p: Number(c.high) },
                { k: 'L', p: Number(c.low) },
                { k: 'C', p: Number(c.close) },
                { k: 'O', p: Number(c.open) }
            ].filter(v => Number.isFinite(v.p) && v.p > 0);
            let bestY = rawY, bestP = null, bestK = '', bestDist = Infinity;
            for (const cand of candidates) {
                const py = ser.priceToCoordinate(cand.p);
                if (py == null || isNaN(py)) continue;
                const d = Math.abs(py - rawY);
                if (d < bestDist) {
                    bestDist = d;
                    bestY = py;
                    bestP = cand.p;
                    bestK = cand.k;
                }
            }
            if (bestP != null && bestDist <= 90) {
                return {
                    x: (cx != null && !isNaN(cx)) ? cx : rawX,
                    y: bestY,
                    price: bestP,
                    time: c.time,
                    logical: idx,
                    snapped: true,
                    ohlcKey: bestK
                };
            }
        } catch (e) {}
        return { x: rawX, y: rawY, snapped: false };
    }

    function captureChartAnchor(rawX, rawY, skipMagnet = false) {
        const snap = skipMagnet ? { x: rawX, y: rawY, snapped: false } : snapPointWithMagnet(rawX, rawY);
        const x = snap.x;
        const y = snap.y;
        let price = snap.price != null ? snap.price : null;
        let time = snap.time != null ? snap.time : null;
        let logical = snap.logical != null ? snap.logical : null;
        if (state.chartInstance && state.candlestickSeries) {
            try {
                if (price == null && typeof state.candlestickSeries.coordinateToPrice === 'function') {
                    const p = state.candlestickSeries.coordinateToPrice(y);
                    if (p != null && Number.isFinite(p)) price = Number(p);
                }
                const ts = state.chartInstance.timeScale();
                if (time == null && typeof ts.coordinateToTime === 'function') {
                    const t = ts.coordinateToTime(x);
                    if (t != null) time = t;
                }
                if (logical == null && typeof ts.coordinateToLogical === 'function') {
                    const l = ts.coordinateToLogical(x);
                    if (l != null && Number.isFinite(l)) logical = Number(l);
                }
            } catch (e) {}
        }
        return { x, y, price, time, logical, snapped: !!snap.snapped, ohlcKey: snap.ohlcKey || '' };
    }

    function anchorTimeToEpochSec(t) {
        if (t == null) return null;
        if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? Math.floor(t / 1000) : t;
        if (typeof t === 'object' && t.year && t.month && t.day) {
            const ms = Date.UTC(Number(t.year), Number(t.month) - 1, Number(t.day));
            return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
        }
        if (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t)) {
            const ms = Date.parse(t.slice(0, 10) + 'T00:00:00Z');
            return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
        }
        return null;
    }

    function projectAnchorToPixel(anchor, fallbackX, fallbackY, allowLogicalFallback = true) {
        if (!anchor) return { x: fallbackX, y: fallbackY, price: null, logical: null, hidden: false };
        let px = anchor.x !== undefined ? anchor.x : fallbackX;
        let py = anchor.y !== undefined ? anchor.y : fallbackY;
        let mappedX = null;
        if (state.chartInstance && state.candlestickSeries) {
            try {
                const ts = state.chartInstance.timeScale();
                if (anchor.time != null && typeof ts.timeToCoordinate === 'function') {
                    const tx = ts.timeToCoordinate(anchor.time);
                    if (tx != null && !isNaN(tx)) mappedX = tx;
                }
                if (mappedX == null && allowLogicalFallback && anchor.logical != null && typeof ts.logicalToCoordinate === 'function') {
                    const lx = ts.logicalToCoordinate(anchor.logical);
                    if (lx != null && !isNaN(lx)) mappedX = lx;
                }
                if (mappedX == null && !allowLogicalFallback && anchor.time != null && state.currentCandles && state.currentCandles.length >= 2) {
                    // 타 타임프레임(예: 일봉->15분봉) 전환 시 실제 차트 시간 범위 안에 있을 때만 가장 가까운 봉으로 안전 매핑
                    const targetSec = anchorTimeToEpochSec(anchor.time);
                    const firstSec = anchorTimeToEpochSec(state.currentCandles[0].time);
                    const lastSec = anchorTimeToEpochSec(state.currentCandles[state.currentCandles.length - 1].time);
                    if (targetSec != null && firstSec != null && lastSec != null && targetSec >= firstSec - 86400 && targetSec <= lastSec + 86400) {
                        let bestIdx = 0, bestDiff = Infinity;
                        for (let i = 0; i < state.currentCandles.length; i++) {
                            const cs = anchorTimeToEpochSec(state.currentCandles[i].time);
                            if (cs == null) continue;
                            const d = Math.abs(cs - targetSec);
                            if (d < bestDiff) { bestDiff = d; bestIdx = i; }
                        }
                        const bx = ts.timeToCoordinate(state.currentCandles[bestIdx].time);
                        if (bx != null && !isNaN(bx)) mappedX = bx;
                    } else {
                        return { x: px, y: py, price: anchor.price != null ? anchor.price : null, logical: null, hidden: true };
                    }
                }
                if (mappedX != null) px = mappedX;
                if (anchor.price != null && typeof state.candlestickSeries.priceToCoordinate === 'function') {
                    const mp = state.candlestickSeries.priceToCoordinate(anchor.price);
                    if (mp != null && !isNaN(mp)) py = mp;
                }
            } catch (e) {}
        }
        return { x: px, y: py, price: anchor.price != null ? anchor.price : null, logical: anchor.logical != null ? anchor.logical : null, hidden: false };
    }

    function projectShapeToPixels(rawShape) {
        if (!rawShape) return rawShape;
        const s = Object.assign({}, rawShape);
        // 수평선은 가격 기반이므로 전 타임프레임 공용, 시간 기반 작도는 동일 타임프레임일 때만 logical 폴백 허용
        const sameTf = !rawShape.tf || rawShape.tf === state.activeTimeframe;
        if (rawShape.p1 || rawShape.p2) {
            const pp1 = projectAnchorToPixel(rawShape.p1, rawShape.startX, rawShape.startY, sameTf);
            const pp2 = projectAnchorToPixel(rawShape.p2, rawShape.endX, rawShape.endY, sameTf);
            if (pp1.hidden || pp2.hidden) {
                s._hiddenOnTf = true;
                return s;
            }
            s.startX = pp1.x;
            s.startY = pp1.y;
            s.endX = pp2.x;
            s.endY = pp2.y;
            s._p1Price = pp1.price;
            s._p2Price = pp2.price;
            s._p1Logical = pp1.logical;
            s._p2Logical = pp2.logical;
        }
        if (Array.isArray(rawShape.points)) {
            let someHidden = false;
            s.points = rawShape.points.map(pt => {
                const pr = projectAnchorToPixel(pt, pt.x, pt.y, sameTf);
                if (pr.hidden) someHidden = true;
                return { x: pr.x, y: pr.y, price: pr.price, time: pt.time, logical: pr.logical };
            });
            if (someHidden && !sameTf) {
                s._hiddenOnTf = true;
                return s;
            }
        }
        if (rawShape.type === 'horizontal' && rawShape.price != null) {
            const hp = projectAnchorToPixel({ price: rawShape.price, y: rawShape.y }, 0, rawShape.y, true);
            s.y = hp.y;
            s._price = rawShape.price;
        }
        if (rawShape.type === 'text' && rawShape.anchor) {
            const tp = projectAnchorToPixel(rawShape.anchor, rawShape.x, rawShape.y, sameTf);
            if (tp.hidden) {
                s._hiddenOnTf = true;
                return s;
            }
            s.x = tp.x;
            s.y = tp.y;
        }
        if (rawShape.type === 'avwap_anchor' && rawShape.anchor) {
            const ap = projectAnchorToPixel(rawShape.anchor, rawShape.x, rawShape.y, sameTf);
            s.x = ap.x;
            s.y = ap.y;
            s._anchor = rawShape.anchor;
        }
        return s;
    }

    function drawMagnetIndicator(ctx, snap) {
        if (!snap || !snap.snapped) return;
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(snap.x, snap.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(snap.x, snap.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function initDrawingEngine(container) {
        const toolbar = container.querySelector('#cs-drawing-toolbar');
        const overlay = container.querySelector('#cs-drawing-overlay');
        if (!toolbar || !overlay) return;

        resizeDrawingOverlay();

        // [v106 U-1 / v108 H-05] 내 포지션 🎯 TP / 🛑 SL 라인 캔버스 직접 드래그 편집 (cursor 모드 전용 · API 0회)
        const chartWrapForPos = container.querySelector('#cs-chart-wrapper');
        if (chartWrapForPos && !chartWrapForPos._csPosDragBound) {
            chartWrapForPos._csPosDragBound = true;
            const commitDraggedPosLine = (rawCode, kind, nextPrice) => {
                const cleanCode = String(rawCode || '').trim().toUpperCase();
                const st = state.currentStock;
                if (!cleanCode || !(nextPrice > 0)) return;
                const isOv = st ? isUsStockSafe(st) : isUsStockSafe(cleanCode);
                const rounded = isOv ? Number(Number(nextPrice).toFixed(2)) : Math.round(Number(nextPrice));
                if (!(rounded > 0)) return;
                try {
                    const savedPos = getSavedPositionLevels(cleanCode);
                    const kindLabel = kind === 'tp' ? '🎯 목표가 TP' : '🛑 손절가 SL';
                    // If position comes strictly from a Trader Room plan (not watchlist), update plan in-place
                    if (savedPos && savedPos.source === 'plan') {
                        const rawDb = localStorage.getItem('dajavata_trader_db_v1');
                        const db = rawDb ? JSON.parse(rawDb) : null;
                        const plans = Array.isArray(db && db.plans) ? db.plans : [];
                        const inactiveStatuses = new Set(['완료', '취소', 'completed', 'cancelled', 'closed']);
                        let planIdx = -1;
                        if (savedPos.planId) {
                            planIdx = plans.findIndex(p => p && String(p.id) === String(savedPos.planId));
                        }
                        if (planIdx < 0) {
                            for (let pi = plans.length - 1; pi >= 0; pi--) {
                                const p = plans[pi];
                                if (!p) continue;
                                const pCode = String(p.stockCode || p.code || '').trim().toUpperCase();
                                if (pCode === cleanCode && !inactiveStatuses.has(String(p.status || '').trim().toLowerCase())) {
                                    planIdx = pi;
                                    break;
                                }
                            }
                        }
                        if (planIdx >= 0) {
                            const p = { ...plans[planIdx] };
                            if (kind === 'tp') p.targetPrice = rounded;
                            else p.stopLoss = rounded;
                            if (p.riskCalc && typeof p.riskCalc === 'object') {
                                p.riskCalc = { ...p.riskCalc };
                                if (kind === 'tp') p.riskCalc.targetPrice = rounded;
                                else p.riskCalc.stopLoss = rounded;
                            }
                            plans[planIdx] = p;
                            db.plans = plans;
                            localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(db));
                            window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated', { detail: { code: cleanCode, source: 'scanner-canvas-drag', planId: p.id || null } }));
                            showScannerToast(`${kindLabel} ${formatPrice(rounded, isOv)} 매매계획 저장 완료`);
                            return;
                        }
                    }

                    const list = readScannerWatchlistItems();
                    const idx = list.findIndex(x => x && String(x.code || '').trim().toUpperCase() === cleanCode);
                    const lastC = (state.currentCandles && state.currentCandles.length)
                        ? state.currentCandles[state.currentCandles.length - 1]
                        : null;
                    const curPx = (lastC && Number(lastC.close) > 0)
                        ? Number(lastC.close)
                        : (st && Number(st.price) > 0 ? Number(st.price) : 0);
                    const chgNum = st && st.dailyChangeRate !== undefined && st.dailyChangeRate !== null
                        ? Number(st.dailyChangeRate)
                        : Number((st && st.changeRate) || 0);
                    if (idx >= 0) {
                        list[idx] = {
                            ...list[idx],
                            name: (st && st.name) || list[idx].name || cleanCode,
                            market: (st && st.market) || list[idx].market || '',
                            targetPrice: kind === 'tp' ? rounded : (Number(list[idx].targetPrice) || (savedPos ? savedPos.tp : 0)),
                            stopPrice: kind === 'sl' ? rounded : (Number(list[idx].stopPrice) || (savedPos ? savedPos.sl : 0)),
                            lastPrice: curPx > 0 ? curPx : (list[idx].lastPrice || 0),
                            lastDay1: Number.isFinite(chgNum) ? chgNum : (list[idx].lastDay1 || 0)
                        };
                    } else {
                        list.unshift({
                            id: 'wl_' + Date.now(),
                            code: cleanCode,
                            name: (st && st.name) || cleanCode,
                            market: (st && st.market) || '',
                            direction: (savedPos && savedPos.direction) || 'Long',
                            avgPrice: (savedPos && savedPos.entry) || 0,
                            qty: (savedPos && savedPos.qty) || 0,
                            targetPrice: kind === 'tp' ? rounded : ((savedPos && savedPos.tp) || 0),
                            stopPrice: kind === 'sl' ? rounded : ((savedPos && savedPos.sl) || 0),
                            memo: '',
                            lastPrice: curPx > 0 ? curPx : 0,
                            lastDay1: Number.isFinite(chgNum) ? chgNum : 0,
                            addedAt: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
                        });
                    }
                    localStorage.setItem(SCANNER_WATCHLIST_KEY, JSON.stringify(list));
                    window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { code: cleanCode, source: 'scanner-canvas-drag' } }));
                    showScannerToast(`${kindLabel} ${formatPrice(rounded, isOv)} 저장 완료`);
                } catch (err) {
                    showScannerToast('포지션 가격선 저장 중 오류가 발생했습니다.');
                }
            };

            const hitTestPosLine = (clientX, clientY, tol) => {
                if (state.activeTool !== 'cursor' || !state.showMyPositionOverlay || !state._myPosLineCoords) return null;
                if (!state.candlestickSeries || !state.currentStock) return null;
                const coords = state._myPosLineCoords;
                const curCode = String(state.currentStock.code || '').trim().toUpperCase();
                if (!coords.code || coords.code !== curCode) return null;
                const rect = overlay.getBoundingClientRect();
                const x = clientX - rect.left;
                const y = clientY - rect.top;
                if (x < 44 || x > rect.width - 52 || y < 6 || y > rect.height - 6) return null;
                const dTp = (coords.tpY != null && Number.isFinite(coords.tpY)) ? Math.abs(y - coords.tpY) : Infinity;
                const dSl = (coords.slY != null && Number.isFinite(coords.slY)) ? Math.abs(y - coords.slY) : Infinity;
                if (dTp <= tol && dTp <= dSl) return { kind: 'tp', origPrice: coords.tp, coords };
                if (dSl <= tol) return { kind: 'sl', origPrice: coords.sl, coords };
                return null;
            };

            const setPosHoverCursor = (isResize) => {
                const val = isResize ? 'ns-resize' : '';
                if (chartWrapForPos.style.cursor !== val) chartWrapForPos.style.cursor = val;
                const tvEl = chartWrapForPos.querySelector('#cs-tv-chart');
                if (tvEl && tvEl.style.cursor !== val) tvEl.style.cursor = val;
            };

            chartWrapForPos.addEventListener('pointermove', (ev) => {
                if (state._draggingPosLine) return;
                const hit = hitTestPosLine(ev.clientX, ev.clientY, 7);
                setPosHoverCursor(!!hit);
            });
            chartWrapForPos.addEventListener('pointerleave', () => {
                if (!state._draggingPosLine) setPosHoverCursor(false);
            });
            chartWrapForPos.addEventListener('pointerdown', (ev) => {
                if (ev.pointerType === 'mouse' && ev.button !== 0) return;
                if (ev.target && typeof ev.target.closest === 'function'
                    && ev.target.closest('.cs-draw-sel-bar, button, input, select, a, .cs-my-pos-pop, .cs-compare-custom-pop')) {
                    return;
                }
                const tol = ev.pointerType === 'touch' ? 11 : 7;
                const hit = hitTestPosLine(ev.clientX, ev.clientY, tol);
                if (!hit) return;
                ev.preventDefault();
                ev.stopPropagation();
                const activePid = ev.pointerId;
                const curCode = hit.coords.code;
                const isOv = !!hit.coords.isOv;
                const entryPx = Number(hit.coords.entry) || 0;
                const isShortPos = hit.coords.direction === 'Short';
                state._draggingPosLine = {
                    code: curCode,
                    kind: hit.kind,
                    price: hit.origPrice,
                    origPrice: hit.origPrice,
                    moved: false
                };
                setPosHoverCursor(true);
                document.body.style.userSelect = 'none';
                try { chartWrapForPos.setPointerCapture(activePid); } catch (err) {}

                const clampDraggedPrice = (rawP) => {
                    let clamped = rawP;
                    let boundDir = 0; // 1 = lower bound (ceil), -1 = upper bound (floor)
                    if (entryPx > 0) {
                        if (!isShortPos) {
                            if (hit.kind === 'tp') {
                                const minTp = entryPx * 1.002;
                                if (clamped < minTp) { clamped = minTp; boundDir = 1; }
                            } else {
                                const maxSl = entryPx * 0.998;
                                if (clamped > maxSl) { clamped = maxSl; boundDir = -1; }
                            }
                        } else {
                            if (hit.kind === 'tp') {
                                const maxTp = entryPx * 0.998;
                                if (clamped > maxTp) { clamped = maxTp; boundDir = -1; }
                            } else {
                                const minSl = entryPx * 1.002;
                                if (clamped < minSl) { clamped = minSl; boundDir = 1; }
                            }
                        }
                    }
                    if (isOv) {
                        return boundDir > 0
                            ? Number((Math.ceil(clamped * 100) / 100).toFixed(2))
                            : (boundDir < 0 ? Number((Math.floor(clamped * 100) / 100).toFixed(2)) : Number(clamped.toFixed(2)));
                    }
                    return boundDir > 0 ? Math.ceil(clamped) : (boundDir < 0 ? Math.floor(clamped) : Math.round(clamped));
                };

                const onMove = (mv) => {
                    if (mv.pointerId !== activePid || !state._draggingPosLine) return;
                    const rect = overlay.getBoundingClientRect();
                    const ny = Math.max(10, Math.min(rect.height - 10, mv.clientY - rect.top));
                    const rawP = state.candlestickSeries ? state.candlestickSeries.coordinateToPrice(ny) : null;
                    if (rawP == null || !Number.isFinite(rawP) || rawP <= 0) return;
                    const nextP = clampDraggedPrice(rawP);
                    if (!(nextP > 0)) return;
                    if (Math.abs(nextP - state._draggingPosLine.price) > 1e-6) {
                        state._draggingPosLine.moved = true;
                        state._draggingPosLine.price = nextP;
                        redrawDrawings();
                    }
                };
                const cleanupDrag = () => {
                    try { chartWrapForPos.releasePointerCapture(activePid); } catch (err) {}
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                    document.body.style.userSelect = '';
                    setPosHoverCursor(false);
                    state._cancelDraggingPosLine = null;
                };
                const onUp = (upEv) => {
                    if (upEv && upEv.pointerId !== activePid) return;
                    cleanupDrag();
                    const dragSnap = state._draggingPosLine;
                    state._draggingPosLine = null;
                    if (dragSnap && dragSnap.moved && upEv && upEv.type !== 'pointercancel') {
                        commitDraggedPosLine(dragSnap.code, dragSnap.kind, dragSnap.price);
                    }
                    redrawDrawings();
                };
                state._cancelDraggingPosLine = () => {
                    cleanupDrag();
                    state._draggingPosLine = null;
                    redrawDrawings();
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
                redrawDrawings();
            }, true);
        }

        function clearDrawSelection() {
            state.selectedDrawingIdx = -1;
            dragSelectedInfo = null;
            updateDrawSelectionBar();
        }

        function selectTool(toolName, btnElement) {
            state.activeTool = toolName;
            state.multiPoints = [];
            state.isDrawingNow = false;
            state.drawStartPoint = null;
            if (toolName !== 'select_draw') {
                clearDrawSelection();
            }

            toolbar.querySelectorAll('.cs-draw-btn').forEach(b => {
                if (b.getAttribute('data-tool') !== 'magnet') {
                    b.classList.remove('active');
                    if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', 'false');
                }
            });

            if (btnElement) {
                btnElement.classList.add('active');
                if (btnElement.hasAttribute('aria-pressed')) btnElement.setAttribute('aria-pressed', 'true');
            } else {
                const targetBtn = toolbar.querySelector(`.cs-draw-btn[data-tool="${toolName}"]`);
                if (targetBtn) {
                    targetBtn.classList.add('active');
                    if (targetBtn.hasAttribute('aria-pressed')) targetBtn.setAttribute('aria-pressed', 'true');
                } else {
                    const item = toolbar.querySelector(`.cs-flyout-item[data-tool="${toolName}"]`);
                    if (item) {
                        const wrap = item.closest('.cs-draw-group-wrap');
                        if (wrap) {
                            const groupBtn = wrap.querySelector('.cs-draw-btn');
                            if (groupBtn) {
                                groupBtn.classList.add('active');
                                if (groupBtn.hasAttribute('aria-pressed')) groupBtn.setAttribute('aria-pressed', 'true');
                            }
                        }
                    }
                }
            }

            if (toolName === 'cursor') {
                overlay.classList.remove('drawing-active');
            } else {
                overlay.classList.add('drawing-active');
            }

            // Close all flyouts
            toolbar.querySelectorAll('.cs-draw-flyout').forEach(fl => fl.classList.remove('show'));
            toolbar.querySelectorAll('.cs-draw-btn').forEach(b => {
                b.classList.remove('flyout-open');
                if (b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false');
            });
            redrawDrawings();
        }

        // 일반 툴바 버튼 클릭 바인딩
        toolbar.querySelectorAll('.cs-draw-btn:not(.has-flyout)').forEach(btn => {
            btn.addEventListener('click', () => {
                const tool = btn.getAttribute('data-tool');

                if (tool === 'magnet') {
                    state.isMagnet = !state.isMagnet;
                    btn.classList.toggle('active', state.isMagnet);
                    btn.setAttribute('aria-pressed', state.isMagnet ? 'true' : 'false');
                    return;
                }

                if (tool === 'clear') {
                    if (confirm('내가 그린 모든 작도(피보나치, 패턴, 선, 박스 등)를 삭제하시겠습니까?')) {
                        pushDrawingHistory();
                        state.userDrawings = [];
                        state.multiPoints = [];
                        clearDrawSelection();
                        persistCurrentDrawings();
                        redrawDrawings();
                    }
                    return;
                }

                selectTool(tool, btn);
            });
        });

        // 서브메뉴(Flyout) 그룹 버튼 & 캐럿 바인딩
        toolbar.querySelectorAll('.cs-draw-group-wrap').forEach(wrap => {
            const btn = wrap.querySelector('.cs-draw-btn.has-flyout');
            const caret = wrap.querySelector('.cs-draw-caret');
            const flyout = wrap.querySelector('.cs-draw-flyout');
            if (!btn || !flyout) return;

            function toggleFlyout(e) {
                if (e) e.stopPropagation();
                const isShown = flyout.classList.contains('show');
                toolbar.querySelectorAll('.cs-draw-flyout').forEach(f => f.classList.remove('show'));
                toolbar.querySelectorAll('.cs-draw-btn').forEach(b => {
                    b.classList.remove('flyout-open');
                    if (b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false');
                });

                if (!isShown) {
                    flyout.classList.add('show');
                    btn.classList.add('flyout-open');
                    btn.setAttribute('aria-expanded', 'true');
                }
            }

            if (caret) {
                caret.style.pointerEvents = 'auto';
                caret.addEventListener('click', toggleFlyout);
            }

            btn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                toggleFlyout(e);
            });

            btn.addEventListener('click', (e) => {
                const rect = btn.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const clickY = e.clientY - rect.top;
                // 우하단 캐럿 부근 클릭 시
                if (clickX > rect.width - 12 && clickY > rect.height - 12) {
                    toggleFlyout(e);
                    return;
                }

                if (btn.classList.contains('active')) {
                    toggleFlyout(e);
                } else {
                    selectTool(btn.getAttribute('data-tool'), btn);
                }
            });

            flyout.querySelectorAll('.cs-flyout-item').forEach(item => {
                item.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const chosenTool = item.getAttribute('data-tool');
                    const chosenTip = item.getAttribute('data-tip') || item.querySelector('.cs-flyout-item-label').textContent;
                    const chosenIcon = item.querySelector('.cs-flyout-item-icon').innerHTML;

                    btn.setAttribute('data-tool', chosenTool);
                    btn.setAttribute('data-tip', chosenTip);
                    btn.setAttribute('aria-label', chosenTip);
                    btn.innerHTML = chosenIcon + '<span class="cs-draw-caret"></span>';

                    const newCaret = btn.querySelector('.cs-draw-caret');
                    if (newCaret) {
                        newCaret.style.pointerEvents = 'auto';
                        newCaret.addEventListener('click', toggleFlyout);
                    }

                    flyout.querySelectorAll('.cs-flyout-item').forEach(it => it.classList.remove('active'));
                    item.classList.add('active');

                    selectTool(chosenTool, btn);
                });
            });
        });

        // 외부 클릭 시 모든 서브메뉴 닫기 (재마운트 중복 리스너 방지)
        if (window._csDocClickHandler) {
            document.removeEventListener('click', window._csDocClickHandler);
        }
        window._csDocClickHandler = (e) => {
            if (!e.target.closest('.cs-draw-group-wrap')) {
                toolbar.querySelectorAll('.cs-draw-flyout').forEach(fl => fl.classList.remove('show'));
                toolbar.querySelectorAll('.cs-draw-btn').forEach(b => {
                    b.classList.remove('flyout-open');
                    if (b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false');
                });
            }
            if (!e.target.closest('.cs-tf-dropdown-wrap')) {
                const mMin = document.getElementById('menu-tf-min');
                const bMin = document.getElementById('btn-tf-min');
                const mHour = document.getElementById('menu-tf-hour');
                const bHour = document.getElementById('btn-tf-hour');
                if (mMin) mMin.classList.remove('open');
                if (bMin) bMin.setAttribute('aria-expanded', 'false');
                if (mHour) mHour.classList.remove('open');
                if (bHour) bHour.setAttribute('aria-expanded', 'false');
            }
            const myPosPop = document.getElementById('cs-my-pos-pop');
            if (myPosPop && myPosPop.style.display !== 'none' && !e.target.closest('.cs-my-pos-wrap')) {
                myPosPop.style.display = 'none';
                const editBtn = document.getElementById('cs-btn-edit-my-pos');
                if (editBtn) editBtn.classList.remove('active');
            }
        };
        document.addEventListener('click', window._csDocClickHandler);

        // 단축키 바인딩 (Alt+F: 피보나치 되돌림, Ctrl+Z: 직전 작도 취소, /: 종목 검색 포커스, S: 관심종목, [/]: TF 전환, ESC: 작도 취소)
        if (window._csKeydownHandler) {
            window.removeEventListener('keydown', window._csKeydownHandler);
        }
        window._csKeydownHandler = (e) => {
            const scannerEl = document.getElementById('chart-scanner-container');
            if (!scannerEl || scannerEl.style.display === 'none') return;
            if ((document.body && document.body.dataset && document.body.dataset.csModalOpen === '1')
                || document.querySelector('.cql-modal-overlay, .dajavata-modal-overlay.active')) {
                return;
            }
            const activeEl = document.activeElement;
            const isTyping = !!(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT' || activeEl.isContentEditable));
            if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF')) {
                e.preventDefault();
                selectTool('fibonacci');
                return;
            }
            if (!isTyping && e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 't' || e.key === 'T' || e.code === 'KeyT')) {
                e.preventDefault();
                selectTool('trendline');
                return;
            }
            if (!isTyping && e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'h' || e.key === 'H' || e.code === 'KeyH')) {
                e.preventDefault();
                selectTool('horizontal');
                return;
            }
            if (!isTyping && e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'a' || e.key === 'A' || e.code === 'KeyA')) {
                e.preventDefault();
                triggerQuickCrosshairAlert();
                return;
            }
            if (!isTyping && (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ')) {
                e.preventDefault();
                if (e.shiftKey) redoDrawing();
                else undoDrawing();
                return;
            }
            if (!isTyping && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'y' || e.key === 'Y' || e.code === 'KeyY')) {
                e.preventDefault();
                redoDrawing();
                return;
            }
            if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'l' || e.key === 'L')) {
                e.preventDefault();
                const lChk = document.getElementById('cs-chk-log-scale');
                if (lChk) { lChk.checked = !lChk.checked; lChk.dispatchEvent(new Event('change')); }
                return;
            }
            if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
                const wlBtn = document.getElementById('btn-scanner-watchlist-toggle');
                if (wlBtn) {
                    e.preventDefault();
                    wlBtn.click();
                }
                return;
            }
            const isBracketLeft = e.key === '[' || e.code === 'BracketLeft';
            const isBracketRight = e.key === ']' || e.code === 'BracketRight';
            if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && (isBracketLeft || isBracketRight)) {
                const coreTfs = ['5m', '15m', '1h', '1D', '1W', '1M'];
                const curTf = state.activeTimeframe;
                const curIdx = coreTfs.indexOf(curTf);
                let nextIdx;
                if (curIdx >= 0) {
                    nextIdx = isBracketLeft
                        ? Math.max(0, curIdx - 1)
                        : Math.min(coreTfs.length - 1, curIdx + 1);
                } else if (curTf === '1m' || curTf === '3m') {
                    nextIdx = 0;
                } else if (curTf === '10m') {
                    nextIdx = isBracketLeft ? 0 : 1;
                } else if (curTf === '30m') {
                    nextIdx = isBracketLeft ? 1 : 2;
                } else if (curTf === '2h' || curTf === '4h') {
                    nextIdx = isBracketLeft ? 2 : 3;
                } else if (curTf === '1Y' || curTf === '3M' || curTf === '6M') {
                    nextIdx = coreTfs.length - 1;
                } else {
                    const baseIdx = coreTfs.indexOf('1D');
                    nextIdx = isBracketLeft
                        ? Math.max(0, baseIdx - 1)
                        : Math.min(coreTfs.length - 1, baseIdx + 1);
                }
                if (nextIdx !== curIdx) {
                    e.preventDefault();
                    setTimeframe(coreTfs[nextIdx]);
                }
                return;
            }
            if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'j' || e.key === 'J' || e.key === 'k' || e.key === 'K')) {
                const items = Array.from(document.querySelectorAll('#cs-stock-list .cs-stock-item'));
                if (items.length > 0) {
                    e.preventDefault();
                    const curIdx = items.findIndex(el => el.classList.contains('active'));
                    const delta = (e.key === 'j' || e.key === 'J') ? 1 : -1;
                    const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + items.length) % items.length;
                    items[nextIdx].click();
                    items[nextIdx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
                return;
            }
            if (!isTyping && e.altKey && !e.ctrlKey && !e.metaKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
                const tfMap = { '1': '5m', '2': '15m', '3': '1h', '4': '1D', '5': '1W' };
                const tfTarget = tfMap[e.key];
                if (tfTarget) {
                    e.preventDefault();
                    setTimeframe(tfTarget);
                }
                return;
            }
            if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
                e.preventDefault();
                openScannerShortcutsModal();
                return;
            }
            if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
                const searchEl = document.getElementById('cs-search-input');
                if (searchEl) {
                    e.preventDefault();
                    searchEl.focus();
                    searchEl.select();
                }
                return;
            }
            if (e.key === 'Escape') {
                if (state._draggingPosLine && typeof state._cancelDraggingPosLine === 'function') {
                    e.preventDefault();
                    state._cancelDraggingPosLine();
                    return;
                }
                const myPosPop = document.getElementById('cs-my-pos-pop');
                if (myPosPop && myPosPop.style.display !== 'none') {
                    myPosPop.style.display = 'none';
                    const editBtn = document.getElementById('cs-btn-edit-my-pos');
                    if (editBtn) editBtn.classList.remove('active');
                    return;
                }
                const scHelp = document.getElementById('cs-shortcut-modal');
                if (scHelp) {
                    if (typeof scHelp._csModalClose === 'function') scHelp._csModalClose();
                    else scHelp.remove();
                    return;
                }
                const alModal = document.getElementById('cs-alerts-modal');
                if (alModal) {
                    if (typeof alModal._csModalClose === 'function') alModal._csModalClose();
                    else alModal.remove();
                    return;
                }
                const rpRep = document.getElementById('cs-replay-report-modal');
                if (rpRep) {
                    if (typeof rpRep._csModalClose === 'function') rpRep._csModalClose();
                    else rpRep.remove();
                    return;
                }
                if (state.replayMode && state.replayPickStartMode) {
                    state.replayPickStartMode = false;
                    applyReplayStep(state.replayIdx);
                    return;
                }
                if (state.multiPoints && state.multiPoints.length > 0) {
                    state.multiPoints = [];
                    redrawDrawings();
                } else if (state.selectedDrawingIdx != null && state.selectedDrawingIdx >= 0) {
                    clearDrawSelection();
                    redrawDrawings();
                } else if (state.activeTool !== 'cursor') {
                    selectTool('cursor');
                }
                return;
            }
            if (e.key === 'Delete' || e.key === 'Backspace') {
                if (isTyping) return;
                // 선택된 작도가 있을 때만 삭제 (빈 상태에서 Backspace 오삭제 방지)
                if (state.selectedDrawingIdx != null && state.selectedDrawingIdx >= 0 && state.selectedDrawingIdx < state.userDrawings.length) {
                    e.preventDefault();
                    pushDrawingHistory();
                    state.userDrawings.splice(state.selectedDrawingIdx, 1);
                    state.selectedDrawingIdx = -1;
                    persistCurrentDrawings();
                    updateDrawSelectionBar();
                    redrawDrawings();
                }
            }
        };
        window.addEventListener('keydown', window._csKeydownHandler);

        function getDrawingHistory(code) {
            const key = String(code || state.selectedStockCode || '').trim().toUpperCase() || '_DEFAULT';
            if (!state.drawingHistoryByCode) state.drawingHistoryByCode = {};
            if (!state.drawingHistoryByCode[key]) {
                state.drawingHistoryByCode[key] = { undo: [], redo: [] };
            }
            return state.drawingHistoryByCode[key];
        }
        function pushDrawingHistory() {
            try {
                const curCode = String(state.selectedStockCode || '').trim().toUpperCase();
                const hist = getDrawingHistory(curCode);
                hist.undo.push({ code: curCode, drawings: JSON.parse(JSON.stringify(state.userDrawings || [])) });
                if (hist.undo.length > 20) hist.undo.shift();
                hist.redo = [];
            } catch (e) {}
        }
        function undoDrawing() {
            const curCode = String(state.selectedStockCode || '').trim().toUpperCase();
            const hist = getDrawingHistory(curCode);
            if (!hist.undo.length) {
                if (state.userDrawings && state.userDrawings.length > 0) {
                    hist.redo.push({ code: curCode, drawings: JSON.parse(JSON.stringify(state.userDrawings)) });
                    if (hist.redo.length > 20) hist.redo.shift();
                    state.userDrawings.pop();
                    clearDrawSelection();
                    persistCurrentDrawings();
                    redrawDrawings();
                }
                return;
            }
            const entry = hist.undo.pop();
            if (!entry || entry.code !== curCode) return;
            hist.redo.push({ code: curCode, drawings: JSON.parse(JSON.stringify(state.userDrawings || [])) });
            if (hist.redo.length > 20) hist.redo.shift();
            state.userDrawings = Array.isArray(entry.drawings) ? entry.drawings : [];
            if (state.selectedDrawingIdx >= state.userDrawings.length) clearDrawSelection();
            persistCurrentDrawings();
            updateDrawSelectionBar();
            redrawDrawings();
        }
        function redoDrawing() {
            const curCode = String(state.selectedStockCode || '').trim().toUpperCase();
            const hist = getDrawingHistory(curCode);
            if (!hist.redo.length) return;
            const entry = hist.redo.pop();
            if (!entry || entry.code !== curCode) return;
            hist.undo.push({ code: curCode, drawings: JSON.parse(JSON.stringify(state.userDrawings || [])) });
            if (hist.undo.length > 20) hist.undo.shift();
            state.userDrawings = Array.isArray(entry.drawings) ? entry.drawings : [];
            if (state.selectedDrawingIdx >= state.userDrawings.length) clearDrawSelection();
            persistCurrentDrawings();
            updateDrawSelectionBar();
            redrawDrawings();
        }

        let activeBrushPoints = [];
        let dragSelectedInfo = null;

        function distToSegment(px, py, x1, y1, x2, y2) {
            const dx = x2 - x1, dy = y2 - y1;
            const len2 = dx * dx + dy * dy;
            if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
            const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
            return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
        }

        function hitTestUserDrawing(x, y) {
            for (let i = state.userDrawings.length - 1; i >= 0; i--) {
                const s = projectShapeToPixels(state.userDrawings[i]);
                if (!s || s._hiddenOnTf) continue;
                if (s.type === 'horizontal') {
                    if (Math.abs(y - s.y) <= 10) return { idx: i, mode: 'move' };
                } else if (s.type === 'avwap_anchor') {
                    const avPts = computeManualAvwapPoints(state.userDrawings[i]);
                    if (avPts && avPts.points.length >= 2) {
                        if (Math.hypot(x - avPts.points[0].x, y - avPts.points[0].y) <= 13) return { idx: i, mode: 'move' };
                        for (let k = 0; k < avPts.points.length - 1; k++) {
                            if (distToSegment(x, y, avPts.points[k].x, avPts.points[k].y, avPts.points[k + 1].x, avPts.points[k + 1].y) <= 10) {
                                return { idx: i, mode: 'move' };
                            }
                        }
                    }
                } else if (s.type === 'text') {
                    if (Math.abs(x - s.x) <= 75 && Math.abs(y - s.y) <= 18) return { idx: i, mode: 'move' };
                } else if (Array.isArray(s.points) && s.points.length >= 2) {
                    for (let k = 0; k < s.points.length - 1; k++) {
                        if (distToSegment(x, y, s.points[k].x, s.points[k].y, s.points[k + 1].x, s.points[k + 1].y) <= 10) {
                            return { idx: i, mode: 'move' };
                        }
                    }
                } else if (s.type === 'long_pos' || s.type === 'short_pos') {
                    const g = getPosBoxGeometry(s);
                    const midX = g.xMin + g.w / 2;
                    if (Math.hypot(x - midX, y - g.yStop) <= 11) return { idx: i, mode: 'p_stop' };
                    if (Math.hypot(x - midX, y - g.yTgt) <= 11 || Math.hypot(x - (g.xMin + g.w), y - g.yTgt) <= 11) return { idx: i, mode: 'p2' };
                    if (Math.hypot(x - g.xMin, y - g.yEntry) <= 11 || Math.hypot(x - midX, y - g.yEntry) <= 11) return { idx: i, mode: 'p1' };
                    const yMin = Math.min(g.yEntry, g.yTgt, g.yStop) - 8;
                    const yMax = Math.max(g.yEntry, g.yTgt, g.yStop) + 8;
                    if (x >= g.xMin - 6 && x <= g.xMin + g.w + 6 && y >= yMin && y <= yMax) return { idx: i, mode: 'move' };
                } else if (s.startX != null && s.endX != null) {
                    if (Math.hypot(x - s.startX, y - s.startY) <= 10) return { idx: i, mode: 'p1' };
                    if (Math.hypot(x - s.endX, y - s.endY) <= 10) return { idx: i, mode: 'p2' };
                    if (s.type === 'box' || s.type === 'ruler') {
                        const xMin = Math.min(s.startX, s.endX) - 6;
                        const xMax = Math.max(s.startX, s.endX) + 6;
                        const yMin = Math.min(s.startY, s.endY) - 6;
                        const yMax = Math.max(s.startY, s.endY) + 6;
                        if (x >= xMin && x <= xMax && y >= yMin && y <= yMax) return { idx: i, mode: 'move' };
                    } else if (distToSegment(x, y, s.startX, s.startY, s.endX, s.endY) <= 10) {
                        return { idx: i, mode: 'move' };
                    }
                }
            }
            return null;
        }

        function updateDrawSelectionBar() {
            const bar = document.getElementById('cs-draw-sel-bar');
            if (!bar) return;
            const idx = state.selectedDrawingIdx;
            if (idx == null || idx < 0 || idx >= state.userDrawings.length) {
                bar.style.display = 'none';
                bar.innerHTML = '';
                return;
            }
            const raw = state.userDrawings[idx];
            const isRR = raw.type === 'long_pos' || raw.type === 'short_pos';
            const isAvwap = raw.type === 'avwap_anchor';
            const canAlert = raw.type === 'horizontal' || isRR || isAvwap;
            const isText = raw.type === 'text';
            const swatches = ['#38bdf8', '#10b981', '#ef4444', '#f59e0b', '#a855f7', '#f8fafc'];
            const typeLabel = raw.type === 'long_pos' ? '롱 포지션 (3핸들)'
                : (raw.type === 'short_pos' ? '숏 포지션 (3핸들)' : (raw.type === 'horizontal' ? '수평선' : (isAvwap ? '수동 앵커드 VWAP (드래그 이동)' : (raw.type === 'box' ? '매물대 박스' : (isText ? '텍스트 메모' : '선택 작도')))));
            bar.style.display = 'flex';
            bar.innerHTML = `
                <span class="cs-dsb-tag">✏️ ${escCsHtml(typeLabel)}</span>
                <span class="cs-dsb-swatches">${swatches.map(c => `<button type="button" class="cs-dsb-swatch${raw.color === c ? ' active' : ''}" data-dsb-color="${c}" style="background:${c};" title="색상 ${c}"></button>`).join('')}</span>
                ${!isText ? `<button type="button" class="cs-dsb-btn${raw.dashed ? ' active' : ''}" id="cs-dsb-dash" title="실선/점선 전환">${raw.dashed ? '┄ 점선' : '━ 실선'}</button>` : ''}
                ${isText ? `<button type="button" class="cs-dsb-btn" id="cs-dsb-edit-txt">✎ 문구 수정</button>` : ''}
                ${canAlert ? `<button type="button" class="cs-dsb-btn" id="cs-dsb-alert" title="이 가격선 도달 시 로컬 알림 발생">🔔 가격 알림</button>` : ''}
                ${isRR ? `<button type="button" class="cs-dsb-btn primary" id="cs-dsb-send-calc">🧮 계산기 전송</button>` : ''}
                ${isRR ? `<button type="button" class="cs-dsb-btn" id="cs-dsb-save-journal" title="이 진입·손절·목표 시나리오와 차트 썸네일을 매매일지에 1클릭 저장">📓 일지 저장</button>` : ''}
                <button type="button" class="cs-dsb-btn" id="cs-dsb-undo" title="실행 취소 (Ctrl+Z)">↶</button>
                <button type="button" class="cs-dsb-btn" id="cs-dsb-redo" title="다시 실행 (Ctrl+Shift+Z)">↷</button>
                <button type="button" class="cs-dsb-btn danger" id="cs-dsb-del">🗑 삭제</button>
                <button type="button" class="cs-dsb-btn" id="cs-dsb-close" aria-label="선택 해제">✕</button>
            `;
            bar.querySelectorAll('[data-dsb-color]').forEach(sw => {
                sw.addEventListener('click', () => {
                    pushDrawingHistory();
                    raw.color = sw.getAttribute('data-dsb-color');
                    persistCurrentDrawings();
                    updateDrawSelectionBar();
                    redrawDrawings();
                });
            });
            const dashBtn = bar.querySelector('#cs-dsb-dash');
            if (dashBtn) {
                dashBtn.addEventListener('click', () => {
                    pushDrawingHistory();
                    raw.dashed = !raw.dashed;
                    persistCurrentDrawings();
                    updateDrawSelectionBar();
                    redrawDrawings();
                });
            }
            const editTxtBtn = bar.querySelector('#cs-dsb-edit-txt');
            if (editTxtBtn) {
                editTxtBtn.addEventListener('click', () => {
                    const next = prompt('차트 메모 문구를 수정하세요:', raw.text || '');
                    if (next != null && next.trim()) {
                        pushDrawingHistory();
                        raw.text = next.trim();
                        persistCurrentDrawings();
                        redrawDrawings();
                    }
                });
            }
            const alertBtn = bar.querySelector('#cs-dsb-alert');
            if (alertBtn && canAlert) {
                alertBtn.addEventListener('click', () => {
                    const st = state.currentStock;
                    if (!st) return;
                    const s = projectShapeToPixels(raw);
                    let targetPx = 0;
                    if (raw.type === 'horizontal') {
                        targetPx = Number(s._price || raw.price || (state.candlestickSeries ? state.candlestickSeries.coordinateToPrice(s.y) : 0));
                    } else if (raw.type === 'avwap_anchor') {
                        const avRes = computeManualAvwapPoints(raw);
                        targetPx = Number((avRes && avRes.lastPrice) || 0);
                    } else {
                        const g = getPosBoxGeometry(s);
                        targetPx = Number(g.entryP || st.price || 0);
                    }
                    if (!(targetPx > 0)) return;
                    const curPx = (state.currentCandles && state.currentCandles.length)
                        ? Number(state.currentCandles[state.currentCandles.length - 1].close || st.price || 0)
                        : Number(st.price || 0);
                    const dir = targetPx >= curPx ? 'above' : 'below';
                    addLocalPriceAlert({
                        code: st.code,
                        name: st.name,
                        price: isOverseasStock(st.code, st.market) ? Number(targetPx.toFixed(2)) : Math.round(targetPx),
                        dir,
                        note: raw.type === 'horizontal' ? '수평선 도달' : (raw.type === 'avwap_anchor' ? '수동 AVWAP 도달' : `${raw.type === 'short_pos' ? '숏' : '롱'} 진입가 도달`)
                    });
                });
            }
            const undoBtn = bar.querySelector('#cs-dsb-undo');
            if (undoBtn) undoBtn.addEventListener('click', undoDrawing);
            const redoBtn = bar.querySelector('#cs-dsb-redo');
            if (redoBtn) redoBtn.addEventListener('click', redoDrawing);
            const delBtn = bar.querySelector('#cs-dsb-del');
            if (delBtn) {
                delBtn.addEventListener('click', () => {
                    pushDrawingHistory();
                    state.userDrawings.splice(idx, 1);
                    state.selectedDrawingIdx = -1;
                    persistCurrentDrawings();
                    updateDrawSelectionBar();
                    redrawDrawings();
                });
            }
            const clsBtn = bar.querySelector('#cs-dsb-close');
            if (clsBtn) {
                clsBtn.addEventListener('click', () => {
                    state.selectedDrawingIdx = -1;
                    updateDrawSelectionBar();
                    redrawDrawings();
                });
            }
            const calcBtn = bar.querySelector('#cs-dsb-send-calc');
            if (calcBtn && isRR) {
                calcBtn.addEventListener('click', () => {
                    const st = state.currentStock;
                    if (!st || !window.TraderRoom || typeof window.TraderRoom.navigate !== 'function') return;
                    const s = projectShapeToPixels(raw);
                    const isOv = isOverseasStock(st.code, st.market);
                    const g = getPosBoxGeometry(s);
                    if (!(g.entryP > 0) || !(g.targetP > 0) || !(g.stopP > 0)) return;
                    const rPx = (v) => isOv ? Number(v.toFixed(2)) : Math.round(v);
                    const targetAsset = isOv ? 'us' : (g.isShort ? 'custom' : 'krx');
                    window.TraderRoom.navigate('trader-calc', {
                        code: st.code,
                        name: st.name,
                        market: st.market || (isOv ? 'NASDAQ' : 'KOSPI'),
                        assetType: targetAsset,
                        direction: g.isShort ? 'Short' : 'Long',
                        entry: rPx(g.entryP),
                        stop: rPx(g.stopP),
                        target: rPx(g.targetP),
                        timeframe: state.activeTimeframe,
                        source: g.isShort ? (isOv ? '숏 손익비 박스' : '숏 손익비 박스(KRW 시뮬)') : '롱 손익비 박스'
                    });
                });
            }
            const jrnBtn = bar.querySelector('#cs-dsb-save-journal');
            if (jrnBtn && isRR) {
                jrnBtn.addEventListener('click', () => {
                    const st = state.currentStock;
                    if (!st) return;
                    const s = projectShapeToPixels(raw);
                    const isOv = isOverseasStock(st.code, st.market);
                    const g = getPosBoxGeometry(s);
                    const rPx = (v) => isOv ? Number(Number(v).toFixed(2)) : Math.round(Number(v));
                    saveCurrentTradeToJournal({
                        entryPrice: g.entryP > 0 ? rPx(g.entryP) : undefined,
                        stopLoss: g.stopP > 0 ? rPx(g.stopP) : undefined,
                        targetPrice: g.targetP > 0 ? rPx(g.targetP) : undefined,
                        direction: g.isShort ? 'Short' : 'Long',
                        source: g.isShort ? '숏 손익비 박스' : '롱 손익비 박스'
                    });
                });
            }
        }

        // 캔버스 마우스 다운 이벤트 (작도 선택·드래그 이동 + 차트 가격·시간 좌표 고정 + OHLC 자석 스냅)
        overlay.addEventListener('mousedown', (e) => {
            if (state.activeTool === 'cursor') return;

            const rect = overlay.getBoundingClientRect();
            const rawX = e.clientX - rect.left;
            const rawY = e.clientY - rect.top;

            if (state.activeTool === 'select_draw') {
                const hit = hitTestUserDrawing(rawX, rawY);
                if (hit) {
                    state.selectedDrawingIdx = hit.idx;
                    const sh0 = state.userDrawings[hit.idx];
                    const proj0 = sh0 ? projectShapeToPixels(sh0) : null;
                    dragSelectedInfo = {
                        idx: hit.idx,
                        mode: hit.mode,
                        downX: rawX,
                        downY: rawY,
                        hasPushedHistory: false,
                        origY: proj0 ? proj0.y : rawY,
                        origX: proj0 ? proj0.x : rawX,
                        origStartX: proj0 ? proj0.startX : rawX,
                        origStartY: proj0 ? proj0.startY : rawY,
                        origEndX: proj0 ? proj0.endX : rawX,
                        origEndY: proj0 ? proj0.endY : rawY,
                        origStopPrice: sh0 && sh0.stopPrice > 0 ? Number(sh0.stopPrice) : null,
                        origPoints: (proj0 && Array.isArray(proj0.points)) ? proj0.points.map(pt => ({ x: pt.x, y: pt.y })) : null,
                    };
                } else {
                    state.selectedDrawingIdx = -1;
                    dragSelectedInfo = null;
                }
                updateDrawSelectionBar();
                redrawDrawings();
                return;
            }

            const anchor = captureChartAnchor(rawX, rawY);
            const x = anchor.x;
            const y = anchor.y;

            const multiCfg = MULTI_POINT_CONFIG[state.activeTool];
            if (multiCfg) {
                state.multiPoints.push(anchor);
                if (state.multiPoints.length === multiCfg.count) {
                    pushDrawingHistory();
                    state.userDrawings.push({
                        type: state.activeTool,
                        tf: state.activeTimeframe,
                        points: [...state.multiPoints],
                        color: '#38bdf8'
                    });
                    state.multiPoints = [];
                    persistCurrentDrawings();
                    redrawDrawings();
                } else {
                    redrawDrawings();
                    const ctx = overlay.getContext('2d');
                    drawSingleShape(ctx, {
                        type: state.activeTool,
                        tf: state.activeTimeframe,
                        points: [...state.multiPoints, anchor],
                        color: '#38bdf8'
                    }, true);
                }
                return;
            }

            state.isDrawingNow = true;
            state.drawStartPoint = anchor;

            if (state.activeTool === 'brush') {
                activeBrushPoints = [anchor];
                return;
            }

            if (state.activeTool === 'horizontal') {
                pushDrawingHistory();
                state.userDrawings.push({
                    type: 'horizontal',
                    y: y,
                    price: anchor.price,
                    color: '#38bdf8'
                });
                state.isDrawingNow = false;
                persistCurrentDrawings();
                redrawDrawings();
            } else if (state.activeTool === 'avwap_anchor') {
                pushDrawingHistory();
                state.userDrawings.push({
                    type: 'avwap_anchor',
                    tf: state.activeTimeframe,
                    x: x,
                    y: y,
                    anchor: anchor,
                    color: '#10b981',
                    dashed: false
                });
                state.selectedDrawingIdx = state.userDrawings.length - 1;
                state.isDrawingNow = false;
                persistCurrentDrawings();
                updateDrawSelectionBar();
                redrawDrawings();
                showScannerToast('⚓ 수동 앵커드 VWAP 추가 완료 (선택 도구로 좌우 드래그해 기준일 변경 가능)');
            } else if (state.activeTool === 'text') {
                const text = prompt('차트에 남길 메모를 입력하세요:', '주요 매물대 체크');
                if (text) {
                    pushDrawingHistory();
                    state.userDrawings.push({
                        type: 'text',
                        tf: state.activeTimeframe,
                        x: x,
                        y: y,
                        anchor: anchor,
                        text: text,
                        color: '#f8fafc'
                    });
                    persistCurrentDrawings();
                }
                state.isDrawingNow = false;
                redrawDrawings();
            }
        });

        // 캔버스 마우스 이동 (선택 작도 드래그 이동 & 실시간 작도 프리뷰 & OHLC 자석 하이라이트)
        overlay.addEventListener('mousemove', (e) => {
            const rect = overlay.getBoundingClientRect();
            const rawX = e.clientX - rect.left;
            const rawY = e.clientY - rect.top;

            if (state.activeTool === 'select_draw' && dragSelectedInfo) {
                const totalDx = rawX - dragSelectedInfo.downX;
                const totalDy = rawY - dragSelectedInfo.downY;
                if (!dragSelectedInfo.hasPushedHistory) {
                    if (Math.hypot(totalDx, totalDy) <= 2) return;
                    pushDrawingHistory();
                    dragSelectedInfo.hasPushedHistory = true;
                }
                const sh = state.userDrawings[dragSelectedInfo.idx];
                if (sh) {
                    if (sh.type === 'horizontal') {
                        const ny = dragSelectedInfo.origY + totalDy;
                        const na = captureChartAnchor(rawX, ny, true);
                        sh.y = ny;
                        if (na.price != null) sh.price = na.price;
                    } else if (sh.type === 'avwap_anchor') {
                        const na = captureChartAnchor(rawX, rawY, false);
                        sh.x = na.x; sh.y = na.y;
                        sh.anchor = na;
                    } else if (sh.type === 'text') {
                        const nx = dragSelectedInfo.origX + totalDx;
                        const ny = dragSelectedInfo.origY + totalDy;
                        sh.x = nx; sh.y = ny;
                        sh.anchor = captureChartAnchor(nx, ny, true);
                    } else if (Array.isArray(sh.points) && Array.isArray(dragSelectedInfo.origPoints)) {
                        sh.points = dragSelectedInfo.origPoints.map(pt => captureChartAnchor(pt.x + totalDx, pt.y + totalDy, true));
                    } else if (dragSelectedInfo.origStartX != null && dragSelectedInfo.origEndX != null) {
                        if (dragSelectedInfo.mode === 'p_stop' && (sh.type === 'long_pos' || sh.type === 'short_pos')) {
                            const stopA = captureChartAnchor(rawX, rawY, false);
                            const eP = Number((sh.p1 && sh.p1.price) || (state.candlestickSeries ? state.candlestickSeries.coordinateToPrice(sh.startY) : 0));
                            if (stopA.price != null && stopA.price > 0 && eP > 0) {
                                const validSide = sh.type === 'short_pos' ? stopA.price > eP : stopA.price < eP;
                                if (validSide) sh.stopPrice = Number(stopA.price);
                            }
                        } else if (dragSelectedInfo.mode === 'p1') {
                            const na1 = captureChartAnchor(rawX, rawY, false);
                            sh.startX = na1.x; sh.startY = na1.y; sh.p1 = na1;
                        } else if (dragSelectedInfo.mode === 'p2') {
                            const na2 = captureChartAnchor(rawX, rawY, false);
                            sh.endX = na2.x; sh.endY = na2.y; sh.p2 = na2;
                        } else {
                            const na1 = captureChartAnchor(dragSelectedInfo.origStartX + totalDx, dragSelectedInfo.origStartY + totalDy, true);
                            const na2 = captureChartAnchor(dragSelectedInfo.origEndX + totalDx, dragSelectedInfo.origEndY + totalDy, true);
                            if ((sh.type === 'long_pos' || sh.type === 'short_pos') && dragSelectedInfo.origStopPrice > 0 && na1.price > 0) {
                                const origEP = state.candlestickSeries ? state.candlestickSeries.coordinateToPrice(dragSelectedInfo.origStartY) : null;
                                if (origEP > 0) sh.stopPrice = Math.max(0.01, dragSelectedInfo.origStopPrice + (na1.price - origEP));
                            }
                            sh.startX = na1.x; sh.startY = na1.y; sh.p1 = na1;
                            sh.endX = na2.x; sh.endY = na2.y; sh.p2 = na2;
                        }
                    }
                    redrawDrawings();
                }
                return;
            }

            const curAnchor = captureChartAnchor(rawX, rawY);
            const currentX = curAnchor.x;
            const currentY = curAnchor.y;

            const multiCfg = MULTI_POINT_CONFIG[state.activeTool];
            if (multiCfg && state.multiPoints.length > 0) {
                redrawDrawings();
                const ctx = overlay.getContext('2d');
                drawSingleShape(ctx, {
                    type: state.activeTool,
                    tf: state.activeTimeframe,
                    points: [...state.multiPoints, curAnchor],
                    color: '#38bdf8'
                }, true);
                drawMagnetIndicator(ctx, curAnchor);

                const stepIdx = state.multiPoints.length;
                const stepLabel = multiCfg.labels[stepIdx] || `${stepIdx + 1}`;
                const guideText = `[${multiCfg.name}] Point ${stepLabel} 클릭 (${stepIdx + 1}/${multiCfg.count}) · ESC 취소`;

                ctx.save();
                ctx.font = 'bold 11px sans-serif';
                const gw = ctx.measureText(guideText).width + 16;
                const gx = Math.min(getCanvasLogicalW(ctx) - gw - 10, Math.max(10, currentX + 14));
                const gy = Math.max(24, Math.min(getCanvasLogicalH(ctx) - 30, currentY + 16));
                ctx.fillStyle = 'rgba(13, 22, 40, 0.92)';
                ctx.fillRect(gx, gy - 12, gw, 24);
                ctx.strokeStyle = '#38bdf8';
                ctx.lineWidth = 1;
                ctx.strokeRect(gx, gy - 12, gw, 24);
                ctx.fillStyle = '#38bdf8';
                ctx.fillText(guideText, gx + 8, gy + 4);
                ctx.restore();
                return;
            }

            if (!state.isDrawingNow || !state.drawStartPoint) {
                if (state.isMagnet && state.activeTool !== 'cursor') {
                    redrawDrawings();
                    drawMagnetIndicator(overlay.getContext('2d'), curAnchor);
                }
                return;
            }

            if (state.activeTool === 'brush') {
                const lastPt = activeBrushPoints[activeBrushPoints.length - 1];
                if (!lastPt || (Math.hypot(currentX - lastPt.x, currentY - lastPt.y) >= 5 && activeBrushPoints.length < 180)) {
                    activeBrushPoints.push(curAnchor);
                }
                redrawDrawings();
                drawSingleShape(overlay.getContext('2d'), {
                    type: 'brush',
                    tf: state.activeTimeframe,
                    points: activeBrushPoints,
                    color: '#38bdf8'
                }, true);
                return;
            }

            redrawDrawings();
            const ctx = overlay.getContext('2d');
            drawSingleShape(ctx, {
                type: state.activeTool,
                tf: state.activeTimeframe,
                startX: state.drawStartPoint.x,
                startY: state.drawStartPoint.y,
                endX: currentX,
                endY: currentY,
                p1: state.drawStartPoint,
                p2: curAnchor,
                color: '#38bdf8'
            }, true);
            drawMagnetIndicator(ctx, curAnchor);
        });

        // 캔버스 마우스 업 (자유 브러시 / 2점 드래그 작도 완료 / 선택 작도 드래그 확정)
        overlay.addEventListener('mouseup', (e) => {
            if (state.activeTool === 'select_draw') {
                if (dragSelectedInfo) {
                    const didDrag = !!dragSelectedInfo.hasPushedHistory;
                    dragSelectedInfo = null;
                    if (didDrag) persistCurrentDrawings();
                    updateDrawSelectionBar();
                    redrawDrawings();
                }
                return;
            }
            const multiCfg = MULTI_POINT_CONFIG[state.activeTool];
            if (multiCfg) return;

            if (!state.isDrawingNow || !state.drawStartPoint) return;

            const rect = overlay.getBoundingClientRect();
            const rawX = e.clientX - rect.left;
            const rawY = e.clientY - rect.top;
            const endAnchor = captureChartAnchor(rawX, rawY);
            const endX = endAnchor.x;
            const endY = endAnchor.y;

            if (state.activeTool === 'brush') {
                const lastPt = activeBrushPoints[activeBrushPoints.length - 1];
                if (!lastPt || Math.hypot(endX - lastPt.x, endY - lastPt.y) >= 2) {
                    activeBrushPoints.push(endAnchor);
                }
                if (activeBrushPoints.length >= 2) {
                    pushDrawingHistory();
                    state.userDrawings.push({
                        type: 'brush',
                        tf: state.activeTimeframe,
                        points: [...activeBrushPoints],
                        color: '#38bdf8'
                    });
                    persistCurrentDrawings();
                }
                activeBrushPoints = [];
                state.isDrawingNow = false;
                state.drawStartPoint = null;
                redrawDrawings();
                return;
            }

            const dist = Math.hypot(endX - state.drawStartPoint.x, endY - state.drawStartPoint.y);
            if (state.activeTool === 'zoom') {
                // 돋보기 줌 도구는 유령 작도를 저장하지 않고 선택 구간으로 타임스케일 확대만 수행
                if (dist > 15 && state.chartInstance && state.drawStartPoint.logical != null && endAnchor.logical != null) {
                    const fromL = Math.min(state.drawStartPoint.logical, endAnchor.logical);
                    const toL = Math.max(state.drawStartPoint.logical, endAnchor.logical);
                    if (toL - fromL >= 3) {
                        try { state.chartInstance.timeScale().setVisibleLogicalRange({ from: fromL, to: toL }); } catch (err) {}
                    }
                }
            } else if (dist > 3) {
                pushDrawingHistory();
                const newShape = {
                    type: state.activeTool,
                    tf: state.activeTimeframe,
                    startX: state.drawStartPoint.x,
                    startY: state.drawStartPoint.y,
                    endX: endX,
                    endY: endY,
                    p1: state.drawStartPoint,
                    p2: endAnchor,
                    color: state.activeTool === 'box' ? 'rgba(56, 189, 248, 0.25)' : '#38bdf8'
                };
                if ((state.activeTool === 'long_pos' || state.activeTool === 'short_pos') && state.drawStartPoint.price > 0 && endAnchor.price > 0) {
                    const isS = state.activeTool === 'short_pos';
                    const eP = Number(state.drawStartPoint.price);
                    const tP = Number(endAnchor.price);
                    const dP = Math.abs(tP - eP);
                    if (isS && tP > eP) {
                        newShape.endY = state.drawStartPoint.y - (endY - state.drawStartPoint.y);
                        newShape.p2 = { ...endAnchor, y: newShape.endY, price: Math.max(0.01, eP - dP) };
                    } else if (!isS && tP < eP) {
                        newShape.endY = state.drawStartPoint.y - (endY - state.drawStartPoint.y);
                        newShape.p2 = { ...endAnchor, y: newShape.endY, price: eP + dP };
                    }
                    newShape.stopPrice = isS ? (eP + dP * 0.5) : Math.max(0.01, eP - dP * 0.5);
                }
                state.userDrawings.push(newShape);
                persistCurrentDrawings();
                if (state.activeTool === 'long_pos' || state.activeTool === 'short_pos') {
                    state.selectedDrawingIdx = state.userDrawings.length - 1;
                    updateDrawSelectionBar();
                }
            }

            state.isDrawingNow = false;
            state.drawStartPoint = null;
            redrawDrawings();
        });

        // 캔버스 밖에서 마우스를 놓았을 때 드래그 고착 방지 (작도 생성 + select_draw 이동 공통)
        if (window._csDrawWindowMouseUp) {
            window.removeEventListener('mouseup', window._csDrawWindowMouseUp);
        }
        window._csDrawWindowMouseUp = (e) => {
            if (dragSelectedInfo) {
                dragSelectedInfo = null;
                persistCurrentDrawings();
                redrawDrawings();
            }
            if (!state.isDrawingNow) return;
            if (e.target === overlay) return;
            state.isDrawingNow = false;
            state.drawStartPoint = null;
            activeBrushPoints = [];
            redrawDrawings();
        };
        window.addEventListener('mouseup', window._csDrawWindowMouseUp);
    }

    function getCanvasLogicalW(ctx) {
        const cv = ctx && ctx.canvas;
        return cv ? (cv.clientWidth || cv.width || 0) : 0;
    }
    function getCanvasLogicalH(ctx) {
        const cv = ctx && ctx.canvas;
        return cv ? (cv.clientHeight || cv.height || 0) : 0;
    }

    function resizeDrawingOverlay() {
        const overlay = document.getElementById('cs-drawing-overlay');
        const box = document.getElementById('cs-chart-canvas-box');
        if (!overlay || !box) return;
        const w = box.clientWidth;
        const h = box.clientHeight;
        if (w < 40 || h < 40) return;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        overlay.style.width = `${w}px`;
        overlay.style.height = `${h}px`;
        overlay.width = Math.round(w * dpr);
        overlay.height = Math.round(h * dpr);
        redrawDrawings();
    }

    function redrawDrawings() {
        const overlay = document.getElementById('cs-drawing-overlay');
        if (!overlay) return;
        const ctx = overlay.getContext('2d');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, getCanvasLogicalW(ctx), getCanvasLogicalH(ctx));

        // -1. 커스텀 수식 강세/약세 패턴 배경 수직 음영 (최하단 레이어 · 다중 투명도 자동 보정)
        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.drawBackground === 'function' && state.chartInstance && state.candlestickSeries) {
            window.ChartFormulaStudio.drawBackground(ctx, state.chartInstance, state.candlestickSeries);
        }

        // 0. 외국인·기관 매집 가격대 & 추정 평단가 오버레이 (ON 상태일 때만 캔들/구름대 뒤 레이어에 렌더링)
        if (state.showInvestorAccum && state.chartInstance && state.candlestickSeries && state.currentInvestorAccum) {
            renderInvestorAccumOnCanvas(ctx, state.chartInstance, state.candlestickSeries, state.currentInvestorAccum);
        }

        // 0.5. 가시 구간 거래량 매물대 (VRVP) + POC 골드라인 + 70% Value Area (옵트인 ON 시)
        if (state.showVrvp && state.chartInstance && state.candlestickSeries && state.currentCandles && state.currentCandles.length >= 10) {
            renderVrvpOnCanvas(ctx, state.chartInstance, state.candlestickSeries, state.currentCandles);
        }

        // 1. 스마트 머니 ICT 8대 구름대 렌더링 (from app3.py)
        if (state.showICTZones && state.chartInstance && state.candlestickSeries && state.currentICTZones.length > 0) {
            renderICTZonesOnCanvas(ctx, state.chartInstance, state.candlestickSeries, state.currentICTZones);
        }

        // 1.5. 차트 퀀트 랩 오버레이 (VCP 수축·피벗 / 오닐 분배일·FTD / Stockbee MB·EP — ON인 항목만 렌더링)
        if (window.ChartQuantLab && state.chartInstance && state.candlestickSeries) {
            window.ChartQuantLab.drawOnCanvas(ctx, state.chartInstance, state.candlestickSeries);
        }
        // 1.6. 차트 퀀트 랩 V2 오버레이 (TV TOP 15 5대 통합 팩 — ON인 항목만 렌더링)
        if (window.ChartQuantLabV2 && state.chartInstance && state.candlestickSeries) {
            window.ChartQuantLabV2.drawOnCanvas(ctx, state.chartInstance, state.candlestickSeries);
        }
        // 1.7. 커스텀 수식 스튜디오 오버레이 & 자동 스태킹 신호 마커 (ON인 커스텀 수식만 렌더링)
        if (window.ChartFormulaStudio && state.chartInstance && state.candlestickSeries) {
            window.ChartFormulaStudio.drawOnCanvas(ctx, state.chartInstance, state.candlestickSeries);
        }

        // 2. 사용자 인터랙티브 드로잉 렌더링
        state.userDrawings.forEach((shape, idx) => {
            drawSingleShape(ctx, shape, false, idx === state.selectedDrawingIdx);
        });
        if (state.splitMtfEnabled && state.splitMtfSeries) {
            syncSplitMtfHorizontalLines();
        }

        // 2.5. 활성 로컬 가격 알림 수평선 + 우측 알약 라벨 (Alt+A 퀵 알림 및 수동 알림 시각화)
        const placedRightPillYs = [];
        let sharedPriceScaleW = 74;
        if (state.currentStock && state.chartInstance && state.candlestickSeries) {
            const curCode = String(state.currentStock.code || '').toUpperCase();
            const isLight = document.body && document.body.classList.contains('light-theme');
            const isOv = isOverseasStock(state.currentStock.code, state.currentStock.market);
            try {
                const ps = state.chartInstance.priceScale('right');
                if (ps && typeof ps.width === 'function') {
                    const pw = Number(ps.width());
                    if (Number.isFinite(pw) && pw > 40) sharedPriceScaleW = Math.ceil(pw) + 4;
                }
            } catch (e) {}
            const lineRight = Math.max(100, overlay.width - sharedPriceScaleW);

            const activeAlerts = loadLocalPriceAlerts().filter(a => a && !a.triggered && String(a.code || '').toUpperCase() === curCode && Number(a.price) > 0);
            if (activeAlerts.length > 0) {
                const lineClr = isLight ? 'rgba(217, 119, 6, 0.85)' : 'rgba(251, 191, 36, 0.78)';
                const pillBg = isLight ? 'rgba(255, 251, 235, 0.96)' : 'rgba(120, 53, 15, 0.90)';
                const pillFg = isLight ? '#92400e' : '#fde68a';

                activeAlerts.slice(0, 10).forEach(al => {
                    const ay = state.candlestickSeries.priceToCoordinate(Number(al.price));
                    if (ay == null || !Number.isFinite(ay) || ay < 8 || ay > overlay.height - 8) return;
                    ctx.save();
                    ctx.strokeStyle = lineClr;
                    ctx.lineWidth = 1.25;
                    ctx.setLineDash([6, 4]);
                    ctx.beginPath();
                    ctx.moveTo(44, ay);
                    ctx.lineTo(lineRight, ay);
                    ctx.stroke();
                    ctx.setLineDash([]);

                    let py = Math.max(11, Math.min(overlay.height - 11, ay));
                    let guard = 0;
                    while (placedRightPillYs.some(oy => Math.abs(oy - py) < 20) && guard < 4) {
                        py = Math.max(11, Math.min(overlay.height - 11, py - 20));
                        guard++;
                    }
                    placedRightPillYs.push(py);

                    const lbl = `🔔 알림 ${formatPrice(al.price, isOv)}`;
                    ctx.font = '800 10.5px Pretendard, sans-serif';
                    const tw = Math.ceil(ctx.measureText(lbl).width) + 12;
                    const th = 18;
                    const bx = Math.max(48, lineRight - tw - 6);
                    const by = Math.round(py - th / 2);
                    ctx.fillStyle = pillBg;
                    ctx.fillRect(bx, by, tw, th);
                    ctx.strokeStyle = lineClr;
                    ctx.lineWidth = 1.1;
                    ctx.strokeRect(bx, by, tw, th);
                    ctx.fillStyle = pillFg;
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(lbl, bx + 6, by + th / 2 + 0.5);
                    ctx.restore();
                });
            }

            // 2.6. [U-3 / v106 U-1] 내 포지션 실행 오버레이 (관심종목 평단·TP·SL + 트레이더 룸 활성 계획 · TP/SL 캔버스 직접 드래그 지원)
            state._myPosLineCoords = null;
            if (state.showMyPositionOverlay) {
                const pos = getSavedPositionLevels(curCode);
                if (pos) {
                    const dragInfo = (state._draggingPosLine && state._draggingPosLine.code === curCode) ? state._draggingPosLine : null;
                    const effTp = (dragInfo && dragInfo.kind === 'tp' && dragInfo.price > 0) ? dragInfo.price : pos.tp;
                    const effSl = (dragInfo && dragInfo.kind === 'sl' && dragInfo.price > 0) ? dragInfo.price : pos.sl;
                    const lastC = (state.currentCandles && state.currentCandles.length)
                        ? state.currentCandles[state.currentCandles.length - 1]
                        : null;
                    const curPx = (lastC && Number(lastC.close) > 0)
                        ? Number(lastC.close)
                        : (Number(state.currentStock.price) > 0 ? Number(state.currentStock.price) : 0);
                    const isShort = pos.direction === 'Short';
                    const rrRatio = (pos.entry > 0 && effTp > 0 && effSl > 0 && Math.abs(pos.entry - effSl) > 1e-6)
                        ? (Math.abs(effTp - pos.entry) / Math.abs(pos.entry - effSl))
                        : null;
                    let recordedTpY = null;
                    let recordedSlY = null;

                    const posLines = [];
                    if (pos.entry > 0) {
                        const pnlPct = curPx > 0
                            ? (isShort ? ((pos.entry - curPx) / pos.entry) * 100 : ((curPx - pos.entry) / pos.entry) * 100)
                            : null;
                        let pnlStr = '';
                        if (pnlPct !== null && Number.isFinite(pnlPct)) {
                            if (pos.qty > 0 && curPx > 0) {
                                const rawAmt = (isShort ? (pos.entry - curPx) : (curPx - pos.entry)) * pos.qty;
                                const absAmt = Math.abs(rawAmt);
                                const signAmt = rawAmt >= 0 ? '+' : '-';
                                let amtStr = '';
                                if (isOv) {
                                    if (absAmt >= 1e6) amtStr = `${signAmt}$${(absAmt / 1e6).toFixed(2)}M`;
                                    else if (absAmt >= 100) amtStr = `${signAmt}$${Math.round(absAmt).toLocaleString()}`;
                                    else amtStr = `${signAmt}$${absAmt.toFixed(1)}`;
                                } else {
                                    if (absAmt >= 1e8) amtStr = `${signAmt}${(absAmt / 1e8).toFixed(2)}억`;
                                    else if (absAmt >= 10000) amtStr = `${signAmt}${(absAmt / 10000).toFixed(1)}만`;
                                    else amtStr = `${signAmt}${Math.round(absAmt).toLocaleString()}원`;
                                }
                                pnlStr = ` (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}% · ${amtStr})`;
                            } else {
                                pnlStr = ` (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;
                            }
                        }
                        posLines.push({
                            kind: 'entry',
                            price: pos.entry,
                            dash: [],
                            lineWidth: 1.5,
                            lineClr: isLight ? '#0284c7' : '#38bdf8',
                            pillBg: isLight ? 'rgba(224, 242, 254, 0.96)' : 'rgba(12, 74, 110, 0.92)',
                            pillFg: isLight ? '#0369a1' : '#bae6fd',
                            label: `📌 ${pos.entryLabel || '평단/진입'} ${formatPrice(pos.entry, isOv)}${pnlStr}`
                        });
                    }
                    if (effTp > 0) {
                        const upPct = curPx > 0
                            ? (isShort ? ((curPx - effTp) / curPx) * 100 : ((effTp - curPx) / curPx) * 100)
                            : null;
                        const upStr = upPct !== null && Number.isFinite(upPct)
                            ? ` (${upPct >= 0 ? '+' : ''}${upPct.toFixed(1)}%)`
                            : '';
                        const rrStr = rrRatio !== null && Number.isFinite(rrRatio) && rrRatio > 0
                            ? ` · R:R 1:${rrRatio.toFixed(1)}`
                            : '';
                        posLines.push({
                            kind: 'tp',
                            price: effTp,
                            dash: dragInfo && dragInfo.kind === 'tp' ? [] : [6, 4],
                            lineWidth: dragInfo && dragInfo.kind === 'tp' ? 2.2 : 1.35,
                            lineClr: isLight ? '#059669' : '#10b981',
                            pillBg: isLight ? 'rgba(209, 250, 229, 0.96)' : 'rgba(6, 78, 59, 0.92)',
                            pillFg: isLight ? '#047857' : '#a7f3d0',
                            label: `🎯 목표 TP ${formatPrice(effTp, isOv)}${upStr}${rrStr}`
                        });
                    }
                    if (effSl > 0) {
                        const bufPct = curPx > 0
                            ? (isShort ? ((curPx - effSl) / curPx) * 100 : ((effSl - curPx) / curPx) * 100)
                            : null;
                        const bufStr = bufPct !== null && Number.isFinite(bufPct)
                            ? ` (${bufPct >= 0 ? '+' : ''}${bufPct.toFixed(1)}%)`
                            : '';
                        posLines.push({
                            kind: 'sl',
                            price: effSl,
                            dash: dragInfo && dragInfo.kind === 'sl' ? [] : [6, 4],
                            lineWidth: dragInfo && dragInfo.kind === 'sl' ? 2.2 : 1.35,
                            lineClr: isLight ? '#e11d48' : '#f43f5e',
                            pillBg: isLight ? 'rgba(255, 228, 230, 0.96)' : 'rgba(136, 19, 55, 0.92)',
                            pillFg: isLight ? '#be123c' : '#fecdd3',
                            label: `🛑 손절 SL ${formatPrice(effSl, isOv)}${bufStr}`
                        });
                    }

                    posLines.forEach(item => {
                        const pyRaw = state.candlestickSeries.priceToCoordinate(Number(item.price));
                        if (pyRaw == null || !Number.isFinite(pyRaw) || pyRaw < 8 || pyRaw > overlay.height - 8) return;
                        if (item.kind === 'tp') recordedTpY = pyRaw;
                        if (item.kind === 'sl') recordedSlY = pyRaw;
                        ctx.save();
                        ctx.strokeStyle = item.lineClr;
                        ctx.lineWidth = item.lineWidth;
                        ctx.setLineDash(item.dash);
                        ctx.beginPath();
                        ctx.moveTo(44, pyRaw);
                        ctx.lineTo(lineRight, pyRaw);
                        ctx.stroke();
                        ctx.setLineDash([]);

                        let py = Math.max(11, Math.min(overlay.height - 11, pyRaw));
                        let step = 0;
                        while (placedRightPillYs.some(oy => Math.abs(oy - py) < 20) && step < 8) {
                            step++;
                            const dir = step % 2 === 1 ? -1 : 1;
                            const offset = Math.ceil(step / 2) * 20;
                            const cand = Math.max(11, Math.min(overlay.height - 11, pyRaw + dir * offset));
                            if (!placedRightPillYs.some(oy => Math.abs(oy - cand) < 20)) {
                                py = cand;
                                break;
                            }
                            py = cand;
                        }
                        placedRightPillYs.push(py);

                        ctx.font = '800 10.5px Pretendard, sans-serif';
                        const tw = Math.ceil(ctx.measureText(item.label).width) + 12;
                        const th = 19;
                        const bx = Math.max(48, lineRight - tw - 6);
                        const by = Math.round(py - th / 2);
                        ctx.fillStyle = item.pillBg;
                        ctx.fillRect(bx, by, tw, th);
                        ctx.strokeStyle = item.lineClr;
                        ctx.lineWidth = 1.15;
                        ctx.strokeRect(bx, by, tw, th);
                        ctx.fillStyle = item.pillFg;
                        ctx.textAlign = 'left';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(item.label, bx + 6, by + th / 2 + 0.5);
                        ctx.restore();
                    });

                    state._myPosLineCoords = {
                        code: curCode,
                        tpY: recordedTpY,
                        slY: recordedSlY,
                        tp: effTp,
                        sl: effSl,
                        entry: pos.entry,
                        qty: pos.qty,
                        direction: pos.direction,
                        isOv
                    };

                    // [v106 U-1 / v108 U-4] 드래그 중 캔버스 플로팅 실시간 프리뷰 배지 (가격 · R:R · 예상 손익 · 계좌리스크 %)
                    if (dragInfo) {
                        const dragY = dragInfo.kind === 'tp' ? recordedTpY : recordedSlY;
                        if (dragY != null && Number.isFinite(dragY)) {
                            const refPx = pos.entry > 0 ? pos.entry : curPx;
                            const deltaPct = refPx > 0
                                ? (isShort ? ((refPx - dragInfo.price) / refPx) * 100 : ((dragInfo.price - refPx) / refPx) * 100)
                                : null;
                            let pnlDeltaTxt = '';
                            if (deltaPct !== null && Number.isFinite(deltaPct)) {
                                pnlDeltaTxt = ` · 예상 ${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%`;
                                if (pos.qty > 0 && refPx > 0) {
                                    const rawAmt = (isShort ? (refPx - dragInfo.price) : (dragInfo.price - refPx)) * pos.qty;
                                    const absAmt = Math.abs(rawAmt);
                                    const sgn = rawAmt >= 0 ? '+' : '-';
                                    const amtTxt = isOv
                                        ? (absAmt >= 100 ? `${sgn}$${Math.round(absAmt).toLocaleString()}` : `${sgn}$${absAmt.toFixed(1)}`)
                                        : (absAmt >= 1e8 ? `${sgn}${(absAmt / 1e8).toFixed(2)}억` : (absAmt >= 10000 ? `${sgn}${(absAmt / 10000).toFixed(1)}만` : `${sgn}${Math.round(absAmt).toLocaleString()}원`));
                                    pnlDeltaTxt += ` (${amtTxt})`;
                                }
                            }
                            const rrBadgeTxt = (rrRatio !== null && Number.isFinite(rrRatio) && rrRatio > 0)
                                ? ` · R:R 1:${rrRatio.toFixed(2)}`
                                : '';
                            const acctRiskPct = computeAccountRiskPct(pos.entry, effSl, pos.qty, isOv);
                            const acctRiskTxt = (acctRiskPct !== null && Number.isFinite(acctRiskPct) && acctRiskPct > 0)
                                ? ` · 계좌리스크 ${acctRiskPct.toFixed(1)}%`
                                : '';
                            const floatTxt = `${dragInfo.kind === 'tp' ? '🎯 TP' : '🛑 SL'} ${formatPrice(dragInfo.price, isOv)}${rrBadgeTxt}${pnlDeltaTxt}${acctRiskTxt}`;
                            ctx.save();
                            ctx.font = '800 11.5px Pretendard, sans-serif';
                            const fw = Math.ceil(ctx.measureText(floatTxt).width) + 18;
                            const fh = 24;
                            const fx = Math.max(54, Math.min(lineRight - fw - 12, Math.round(lineRight * 0.28)));
                            const fy = Math.max(10, Math.min(overlay.height - fh - 10, Math.round(dragY - fh - 8)));
                            ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.94)' : 'rgba(2, 6, 23, 0.94)';
                            ctx.fillRect(fx, fy, fw, fh);
                            ctx.strokeStyle = dragInfo.kind === 'tp' ? '#10b981' : '#f43f5e';
                            ctx.lineWidth = 1.6;
                            ctx.strokeRect(fx, fy, fw, fh);
                            ctx.fillStyle = '#f8fafc';
                            ctx.textAlign = 'left';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(floatTxt, fx + 9, fy + fh / 2 + 0.5);
                            ctx.restore();
                        }
                    }
                }
            }
        }

        // 3. [v114 C-2] 타임라인·타점 표 행 클릭 시 발광 스포트라이트 + 펄스 링 + 가격/날짜 캡슐 하이라이트
        if (state.jumpHighlight && state.chartInstance && state.candlestickSeries) {
            const jh = state.jumpHighlight;
            const jx = state.chartInstance.timeScale().timeToCoordinate(jh.time);
            const jy = state.candlestickSeries.priceToCoordinate(jh.price);
            if (jx != null && jy != null && Number.isFinite(jx) && Number.isFinite(jy)) {
                const elapsed = Math.max(0, performance.now() - (jh.startedAt || 0));
                const dur = 2600;
                const progress = Math.min(1, elapsed / dur);
                const fade = progress > 0.72 ? Math.max(0, (1 - progress) / 0.28) : 1;
                const pulse = (elapsed % 850) / 850;
                ctx.save();
                // Soft vertical spotlight beam
                const grad = ctx.createLinearGradient(jx - 22, 0, jx + 22, 0);
                grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
                grad.addColorStop(0.5, `rgba(251, 191, 36, ${(0.20 * fade).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
                ctx.fillStyle = grad;
                ctx.fillRect(jx - 22, 0, 44, overlay.height);
                // Vertical dashed beam
                ctx.strokeStyle = `rgba(251, 191, 36, ${(0.72 * fade).toFixed(3)})`;
                ctx.lineWidth = 1.5;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(jx, 0);
                ctx.lineTo(jx, overlay.height);
                ctx.stroke();
                ctx.setLineDash([]);
                // Expanding radar pulse ring
                const pulseR = 11 + pulse * 24;
                ctx.strokeStyle = `rgba(251, 191, 36, ${((1 - pulse) * 0.85 * fade).toFixed(3)})`;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.arc(jx, jy, pulseR, 0, Math.PI * 2);
                ctx.stroke();
                // Core golden ring
                ctx.strokeStyle = `rgba(251, 191, 36, ${(0.95 * fade).toFixed(3)})`;
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(jx, jy, 11, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = `rgba(251, 191, 36, ${(0.24 * fade).toFixed(3)})`;
                ctx.fill();
                // Floating callout pill
                const lbl = jh.label || '';
                if (lbl) {
                    ctx.font = '700 11px Pretendard, system-ui, sans-serif';
                    const tw = ctx.measureText(lbl).width;
                    const pw = tw + 16;
                    const ph = 22;
                    const px = Math.max(8, Math.min(overlay.width - pw - 8, jx - pw / 2));
                    const py = Math.max(8, jy - 38);
                    ctx.fillStyle = `rgba(15, 23, 42, ${(0.92 * fade).toFixed(3)})`;
                    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.88 * fade).toFixed(3)})`;
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, 6);
                    else ctx.rect(px, py, pw, ph);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = `rgba(254, 240, 138, ${fade.toFixed(3)})`;
                    ctx.textBaseline = 'middle';
                    ctx.fillText(lbl, px + 8, py + ph / 2);
                }
                ctx.restore();
            }
        }
    }

    function jumpChartToTime(targetTimeRaw, targetPrice) {
        if (!state.chartInstance || !Array.isArray(state.currentCandles) || state.currentCandles.length === 0) return;
        const idx = findCandleIndexByTime(state.currentCandles, targetTimeRaw);
        if (idx < 0) return;
        const halfSpan = Math.min(30, Math.max(12, Math.floor(state.currentCandles.length / 8)));
        const fromIdx = Math.max(0, idx - halfSpan);
        const toIdx = Math.min(state.currentCandles.length - 1, idx + halfSpan);
        try {
            state.chartInstance.timeScale().setVisibleLogicalRange({ from: fromIdx, to: toIdx });
        } catch (e) {}
        const cObj = state.currentCandles[idx];
        const jPx = Number(targetPrice) > 0 ? Number(targetPrice) : cObj.close;
        const isOvJ = state.currentStock ? anyAlphabet(state.currentStock.code) : false;
        const jLbl = `🎯 ${formatTimeDisplay(cObj.time)} · ${formatPrice(jPx, isOvJ)}`;
        state.jumpHighlight = { time: cObj.time, price: jPx, label: jLbl, startedAt: performance.now() };
        if (state._jumpHighlightTimer) clearTimeout(state._jumpHighlightTimer);
        if (state._jumpHighlightRaf) cancelAnimationFrame(state._jumpHighlightRaf);
        const tickPulse = () => {
            if (!state.jumpHighlight) return;
            redrawDrawings();
            if (performance.now() - state.jumpHighlight.startedAt < 2600) {
                state._jumpHighlightRaf = requestAnimationFrame(tickPulse);
            }
        };
        state._jumpHighlightTimer = setTimeout(() => {
            state.jumpHighlight = null;
            if (state._jumpHighlightRaf) { cancelAnimationFrame(state._jumpHighlightRaf); state._jumpHighlightRaf = null; }
            redrawDrawings();
        }, 2600);
        const wrap = document.getElementById('cs-chart-wrapper');
        if (wrap) wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
        state._jumpHighlightRaf = requestAnimationFrame(tickPulse);
    }

    // -------------------------------------------------------------
    // 🏦 외국인·기관 매집 가격대(Investor Volume Profile) & 추정 평단가 엔진
    // -------------------------------------------------------------
    const investorFlowMemCache = new Map(); // code -> { ts, data }
    const dailyOhlcCacheByCode = new Map(); // code -> Map(YYYY-MM-DD -> {open,high,low,close})

    async function fetchInvestorFlowData(code) {
        const cleanCode = String(code || '').trim().toUpperCase();
        // 국내 6자리 종목코드(영문 혼합 우선주/ETF 포함 예: 005930, 38380K, 0233A0) 통일 판정
        const isKr = !isOverseasStock(cleanCode);
        if (!isKr) {
            return { code: cleanCode, market: 'US', supported: false, flows: [] };
        }
        const now = Date.now();
        const cached = investorFlowMemCache.get(cleanCode);
        if (cached && (now - cached.ts < 600000)) {
            return cached.data;
        }
        const endpoints = [];
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            endpoints.push(`http://localhost:8001/api/stocks/investor-flow/${cleanCode}?days=240`);
        }
        endpoints.push(`https://dajavata-backend.onrender.com/api/stocks/investor-flow/${cleanCode}?days=240`);

        for (const url of endpoints) {
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), attempt === 0 ? 28000 : 15000);
                    const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
                    clearTimeout(tid);
                    if (res && res.ok) {
                        const data = await res.json();
                        if (data && Array.isArray(data.flows)) {
                            investorFlowMemCache.set(cleanCode, { ts: now, data });
                            return data;
                        }
                    }
                    break;
                } catch (e) {}
            }
        }
        return null;
    }

    function computeEntityAccumProfile(rows, entityKey, currentPrice) {
        if (!rows || rows.length === 0) return null;
        const getNet = (r) => {
            if (entityKey === 'foreign') return Number(r.foreign || 0);
            if (entityKey === 'inst') return Number(r.inst || 0);
            return Number(r.foreign || 0) + Number(r.inst || 0);
        };

        // 기간 슬라이스 ('auto'는 누적 순매수 최저점 = 매집 시작일 자동 탐지)
        let sliceStart = 0;
        if (state.investorAccumPeriod === 'auto') {
            let cum = 0;
            let minCum = Infinity;
            let minIdx = 0;
            for (let i = 0; i < rows.length; i++) {
                cum += getNet(rows[i]);
                if (cum <= minCum) {
                    minCum = cum;
                    minIdx = i;
                }
            }
            // 최저점이 너무 최근(마지막 15거래일 이내)이면 최근 60거래일로 안전 폴백
            if (rows.length - minIdx < 15) {
                sliceStart = Math.max(0, rows.length - 60);
            } else {
                sliceStart = minIdx;
            }
        } else {
            const nDays = parseInt(state.investorAccumPeriod, 10) || 120;
            sliceStart = Math.max(0, rows.length - nDays);
        }

        const sub = rows.slice(sliceStart);
        if (sub.length === 0) return null;

        // 1. Running Inventory (잔고 추적형 평균 매입단가) + 순매수일 전용 보조 평단가
        let invQty = 0;
        let invCost = 0;
        let buyOnlyQty = 0;
        let buyOnlyCost = 0;
        let netTotal = 0;
        let minP = Infinity;
        let maxP = -Infinity;

        for (let i = 0; i < sub.length; i++) {
            const r = sub[i];
            const net = getNet(r);
            netTotal += net;
            const high = r.high || r.close;
            const low = r.low || r.close;
            const close = r.close;
            const typical = (high + low + close * 2) / 4;
            if (low > 0 && low < minP) minP = low;
            if (high > 0 && high > maxP) maxP = high;

            if (net > 0) {
                invCost += net * typical;
                invQty += net;
                buyOnlyCost += net * typical;
                buyOnlyQty += net;
            } else if (net < 0 && invQty > 0) {
                const curAvg = invCost / invQty;
                invQty = Math.max(0, invQty + net);
                invCost = invQty * curAvg;
            }
        }

        if (!isFinite(minP) || !isFinite(maxP) || maxP <= 0) return null;
        if (maxP === minP) {
            minP *= 0.98;
            maxP *= 1.02;
        }

        const isNetSell = invQty <= 0;
        const avgPrice = invQty > 0
            ? invCost / invQty
            : (buyOnlyQty > 0 ? buyOnlyCost / buyOnlyQty : 0);

        // 2. 30구간 투자자별 가격대 매집 프로파일 (Investor Volume Profile)
        const numBins = 30;
        const binSize = (maxP - minP) / numBins;
        const bins = new Array(numBins).fill(0);

        for (let i = 0; i < sub.length; i++) {
            const r = sub[i];
            const net = getNet(r);
            if (net === 0) continue;
            const hi = r.high || r.close;
            const lo = r.low || r.close;
            const bodyLo = Math.min(r.open || r.close, r.close);
            const bodyHi = Math.max(r.open || r.close, r.close);

            const bStart = Math.max(0, Math.min(numBins - 1, Math.floor((lo - minP) / binSize)));
            const bEnd = Math.max(0, Math.min(numBins - 1, Math.floor((hi - minP) / binSize)));

            let weightSum = 0;
            const weights = [];
            for (let b = bStart; b <= bEnd; b++) {
                const bMid = minP + (b + 0.5) * binSize;
                const inBody = (bMid >= bodyLo && bMid <= bodyHi);
                const w = inBody ? 2.2 : 1.0;
                weights.push([b, w]);
                weightSum += w;
            }
            if (weightSum <= 0) continue;
            for (let k = 0; k < weights.length; k++) {
                const [bIdx, w] = weights[k];
                const share = (Math.abs(net) * w) / weightSum;
                if (net > 0) {
                    bins[bIdx] += share;
                } else {
                    bins[bIdx] = Math.max(0, bins[bIdx] - share * 0.5);
                }
            }
        }

        let maxBinVal = 0;
        let pocIdx = 0;
        let totalBinVol = 0;
        for (let b = 0; b < numBins; b++) {
            totalBinVol += bins[b];
            if (bins[b] > maxBinVal) {
                maxBinVal = bins[b];
                pocIdx = b;
            }
        }

        // Value Area 70% (POC 중심 상·하 확장)
        let vaLowIdx = pocIdx;
        let vaHighIdx = pocIdx;
        let accVol = bins[pocIdx];
        const targetVol = totalBinVol * 0.7;
        while (accVol < targetVol && (vaLowIdx > 0 || vaHighIdx < numBins - 1)) {
            const upVal = vaHighIdx < numBins - 1 ? bins[vaHighIdx + 1] : -1;
            const dnVal = vaLowIdx > 0 ? bins[vaLowIdx - 1] : -1;
            if (upVal >= dnVal && upVal >= 0) {
                vaHighIdx++;
                accVol += bins[vaHighIdx];
            } else if (dnVal >= 0) {
                vaLowIdx--;
                accVol += bins[vaLowIdx];
            } else {
                break;
            }
        }

        const pocPrice = minP + (pocIdx + 0.5) * binSize;
        const vaLow = minP + vaLowIdx * binSize;
        const vaHigh = minP + (vaHighIdx + 1) * binSize;
        const refClose = currentPrice || sub[sub.length - 1].close;
        const gapPct = avgPrice > 0 && refClose > 0 ? ((refClose - avgPrice) / avgPrice) * 100 : null;
        const netAmountEok = Math.round((netTotal * (avgPrice || refClose)) / 1e8);

        const netBuyDays = sub.filter(r => {
            const q = entityKey === 'foreign' ? (Number(r.foreign) || 0) : (entityKey === 'inst' ? (Number(r.inst) || 0) : ((Number(r.foreign) || 0) + (Number(r.inst) || 0)));
            return q > 0;
        }).length;

        return {
            entity: entityKey,
            startDate: sub[0].date,
            endDate: sub[sub.length - 1].date,
            daysCount: sub.length,
            netBuyDays,
            avgPrice,
            isNetSell,
            netTotal,
            netAmountEok,
            gapPct,
            pocPrice,
            vaLow,
            vaHigh,
            minP,
            maxP,
            binSize,
            bins,
            maxBinVal
        };
    }

    function calculateUsVolumeProfile(candles, currentPrice) {
        if (!candles || candles.length < 15) return null;
        const nDays = state.investorAccumPeriod === 'auto' ? 120 : (parseInt(state.investorAccumPeriod, 10) || 120);
        const sub = candles.slice(-Math.min(candles.length, nDays));
        let validVolCount = 0;
        let avgVol = 0;
        sub.forEach(c => {
            const v = Number(c.volume);
            if (Number.isFinite(v) && v > 0) {
                validVolCount++;
                avgVol += v;
            }
        });
        const hasRealVolume = validVolCount >= Math.max(5, Math.floor(sub.length * 0.5));
        avgVol = validVolCount > 0 ? avgVol / validVolCount : 0;

        let minP = Infinity, maxP = -Infinity;
        let vwapNum = 0, vwapDen = 0;
        sub.forEach(c => {
            if (c.low < minP) minP = c.low;
            if (c.high > maxP) maxP = c.high;
            const rawV = Number(c.volume);
            const vol = hasRealVolume ? (Number.isFinite(rawV) && rawV > 0 ? rawV : 0) : 1;
            const typ = (c.high + c.low + c.close * 2) / 4;
            vwapNum += typ * vol;
            vwapDen += vol;
        });
        if (!isFinite(minP) || !isFinite(maxP) || maxP <= minP) return null;

        const numBins = 30;
        const binSize = (maxP - minP) / numBins;
        const bins = new Array(numBins).fill(0);
        sub.forEach(c => {
            const rawV = Number(c.volume);
            const vol = hasRealVolume ? (Number.isFinite(rawV) && rawV > 0 ? rawV : 0) : 1;
            if (vol <= 0) return;
            const isHeavy = hasRealVolume && avgVol > 0 && vol >= avgVol * 1.35;
            const mult = hasRealVolume ? (isHeavy ? 1.8 : 0.7) : 1.0;
            const bStart = Math.max(0, Math.min(numBins - 1, Math.floor((c.low - minP) / binSize)));
            const bEnd = Math.max(0, Math.min(numBins - 1, Math.floor((c.high - minP) / binSize)));
            const span = Math.max(1, bEnd - bStart + 1);
            for (let b = bStart; b <= bEnd; b++) {
                bins[b] += (vol * mult) / span;
            }
        });

        let maxBinVal = 0, pocIdx = 0, totalBinVol = 0;
        for (let b = 0; b < numBins; b++) {
            totalBinVol += bins[b];
            if (bins[b] > maxBinVal) { maxBinVal = bins[b]; pocIdx = b; }
        }
        let vaLowIdx = pocIdx, vaHighIdx = pocIdx, accVol = bins[pocIdx];
        while (accVol < totalBinVol * 0.7 && (vaLowIdx > 0 || vaHighIdx < numBins - 1)) {
            const u = vaHighIdx < numBins - 1 ? bins[vaHighIdx + 1] : -1;
            const d = vaLowIdx > 0 ? bins[vaLowIdx - 1] : -1;
            if (u >= d && u >= 0) { vaHighIdx++; accVol += bins[vaHighIdx]; }
            else if (d >= 0) { vaLowIdx--; accVol += bins[vaLowIdx]; }
            else break;
        }

        const avgPrice = vwapDen > 0 ? vwapNum / vwapDen : (currentPrice || sub[sub.length - 1].close);
        const refClose = currentPrice || sub[sub.length - 1].close;
        return {
            mode: 'US_VPVR',
            hasRealVolume,
            startDate: String(sub[0].time),
            endDate: String(sub[sub.length - 1].time),
            vpvr: {
                entity: 'vpvr',
                hasRealVolume,
                avgPrice,
                gapPct: avgPrice > 0 ? ((refClose - avgPrice) / avgPrice) * 100 : null,
                pocPrice: minP + (pocIdx + 0.5) * binSize,
                vaLow: minP + vaLowIdx * binSize,
                vaHigh: minP + (vaHighIdx + 1) * binSize,
                minP, maxP, binSize, bins, maxBinVal,
                daysCount: sub.length
            }
        };
    }

    function buildInvestorAccumResult(stock, candles, flowPayload) {
        const isOverseas = isOverseasStock(stock && stock.code, stock && stock.market);
        const curPrice = (stock && stock.price) || (candles && candles.length ? candles[candles.length - 1].close : 0);
        if (isOverseas || !flowPayload || !flowPayload.supported) {
            return calculateUsVolumeProfile(candles, curPrice);
        }
        const flows = flowPayload.flows || [];
        if (flows.length === 0) return null;

        // 화면 주기가 일봉(1D)일 때만 일봉 OHLC 맵을 갱신하여, 분봉/주봉 전환 시에도 평단가 일관성 유지
        const codeKey = String(stock.code || '').trim().toUpperCase();
        if (state.activeTimeframe === '1D' && Array.isArray(candles) && candles.length > 0) {
            const dMap = new Map();
            candles.forEach(c => {
                if (typeof c.time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.time)) {
                    dMap.set(c.time, c);
                }
            });
            if (dMap.size > 0) dailyOhlcCacheByCode.set(codeKey, dMap);
        }
        const ohlcByDate = dailyOhlcCacheByCode.get(codeKey) || new Map();

        const merged = flows.map(f => {
            const c = ohlcByDate.get(f.date);
            return {
                ...f,
                open: c ? c.open : f.close,
                high: c ? c.high : f.close,
                low: c ? c.low : f.close,
                close: c ? c.close : f.close
            };
        }).filter(r => r.close > 0);

        return {
            mode: 'KR_FLOW',
            code: stock.code,
            lastDate: merged.length ? merged[merged.length - 1].date : '',
            foreign: computeEntityAccumProfile(merged, 'foreign', curPrice),
            inst: computeEntityAccumProfile(merged, 'inst', curPrice),
            major: computeEntityAccumProfile(merged, 'major', curPrice)
        };
    }

    function updateAccumSummaryBar() {
        const pillsBox = document.getElementById('cs-accum-summary-pills');
        const entityChecks = document.querySelectorAll('.cs-accum-entity-chk');
        if (!pillsBox) return;

        if (state.investorAccumLoading) {
            pillsBox.innerHTML = '<span style="color:#38bdf8; font-size:11px;"><i class="ph ph-spinner"></i> KRX 투자자별 매집 가격대 계산 중...</span>';
            return;
        }
        if (state.investorAccumError) {
            pillsBox.innerHTML = `<span style="color:#f87171; font-size:11px;">${state.investorAccumError}</span>`;
            return;
        }
        const res = state.currentInvestorAccum;
        if (!res) {
            pillsBox.innerHTML = '<span style="color:#94a3b8; font-size:11px;">KRX 일별 순매수 기반 추정치</span>';
            return;
        }

        const isOverseas = res.mode === 'US_VPVR';
        entityChecks.forEach(el => {
            el.style.opacity = isOverseas ? '0.4' : '1';
            el.style.pointerEvents = isOverseas ? 'none' : 'auto';
        });

        if (isOverseas && res.vpvr) {
            const v = res.vpvr;
            const gSign = v.gapPct >= 0 ? '+' : '';
            const gCol = v.gapPct >= 0 ? '#f87171' : '#60a5fa';
            const modeLbl = v.hasRealVolume ? '🇺🇸 대량거래 VPVR · Anchor VWAP' : '🇺🇸 가격 체류 분포(TPO) · 중심가';
            pillsBox.innerHTML = `
                <span class="cs-accum-pill" style="border-color:rgba(56,189,248,0.4); color:#7dd3fc;">
                    ${modeLbl} <b>${formatPrice(v.avgPrice, true)}</b>
                    <span style="color:${gCol};">(${gSign}${(v.gapPct || 0).toFixed(1)}%)</span>
                </span>
                <span class="cs-accum-pill" style="border-color:rgba(251,191,36,0.35); color:#fde68a;">
                    핵심 매물대 ${formatPrice(v.vaLow, true)} ~ ${formatPrice(v.vaHigh, true)}
                </span>
            `;
            return;
        }

        const items = [];
        const specs = [
            { key: 'foreign', label: '외인 평단', color: '#22d3ee', bg: 'rgba(6,182,212,0.12)', bd: 'rgba(6,182,212,0.4)' },
            { key: 'inst', label: '기관 평단', color: '#c084fc', bg: 'rgba(168,85,247,0.12)', bd: 'rgba(168,85,247,0.4)' },
            { key: 'major', label: '메이저 합산', color: '#fbbf24', bg: 'rgba(245,158,11,0.12)', bd: 'rgba(245,158,11,0.4)' }
        ];
        specs.forEach(sp => {
            if (!state.investorAccumEntities[sp.key]) return;
            const p = res[sp.key];
            if (!p || !p.avgPrice) return;
            const g = p.gapPct != null ? `${p.gapPct >= 0 ? '+' : ''}${p.gapPct.toFixed(1)}%` : '-';
            const gCol = (p.gapPct || 0) >= 0 ? '#f87171' : '#60a5fa';
            const tagNote = p.isNetSell ? ' (순매도 우세)' : '';
            items.push(`
                <span class="cs-accum-pill" style="background:${sp.bg}; border-color:${sp.bd}; color:${sp.color};" title="기준: ${p.startDate}~${p.endDate} (${p.daysCount}거래일) · POC ${formatPrice(p.pocPrice, false)} · 핵심 매집대 ${formatPrice(p.vaLow, false)}~${formatPrice(p.vaHigh, false)}">
                    ${sp.label} <b>${formatPrice(p.avgPrice, false)}</b>
                    <span style="color:${gCol}; font-weight:700;">(${g})</span>${tagNote}
                </span>
            `);
        });
        if (items.length === 0) {
            pillsBox.innerHTML = '<span style="color:#94a3b8; font-size:11px;">주체(외국인/기관/합산)를 1개 이상 체크하세요</span>';
        } else {
            pillsBox.innerHTML = items.join('');
        }
    }

    let investorAccumSeq = 0;
    async function loadAndRenderInvestorAccum(stock) {
        if (!stock) return;
        const targetCode = stock.code;
        const myAccumSeq = ++investorAccumSeq;
        state.investorAccumLoading = true;
        state.investorAccumError = '';
        updateAccumSummaryBar();

        const flowData = await fetchInvestorFlowData(targetCode);
        if (myAccumSeq !== investorAccumSeq || !state.showInvestorAccum || !state.currentStock || state.currentStock.code !== targetCode) {
            return;
        }

        state.investorAccumLoading = false;
        if (!flowData && !anyAlphabet(targetCode)) {
            state.currentInvestorFlows = null;
            state.currentInvestorAccum = null;
            state.investorAccumError = '수급 서버 응답 지연 — 잠시 후 다시 켜주세요';
            updateAccumSummaryBar();
            return;
        }
        state.currentInvestorFlows = flowData;
        state.currentInvestorAccum = buildInvestorAccumResult(stock, state.currentCandles, flowData);
        updateAccumSummaryBar();
        redrawDrawings();
        if (state.splitMtfEnabled) { state._splitMtfHorizSig = ''; syncSplitMtfHorizontalLines(); }
        renderBriefingAndTables(stock);
    }

    function getRightPriceScaleWidth(chart, fallback = 64) {
        try {
            const ps = chart && typeof chart.priceScale === 'function' ? chart.priceScale('right') : null;
            if (ps && typeof ps.width === 'function') {
                const pw = Number(ps.width());
                if (Number.isFinite(pw) && pw > 40) return Math.ceil(pw) + 4;
            }
        } catch (e) {}
        return fallback;
    }

    function computeAccountRiskPct(entry, sl, qty, isOv) {
        if (!(entry > 0) || !(sl > 0) || !(qty > 0)) return null;
        const diff = Math.abs(entry - sl);
        if (!(diff > 0)) return null;
        try {
            const rawDb = localStorage.getItem('dajavata_trader_db_v1');
            if (!rawDb) return null;
            const db = JSON.parse(rawDb);
            const prof = (db && db.profile) || {};
            const balKrw = Number(prof.accountBalance) || 0;
            const balUsd = Number(prof.accountBalanceUsd || prof.usdBalance) || 0;
            const fx = Number(prof.exchangeRate || prof.usdKrwRate) || 1380;
            const totalKrw = balKrw + (balUsd > 0 ? balUsd * fx : 0);
            if (!(totalKrw > 0)) return null;
            const riskKrw = diff * qty * (isOv ? fx : 1);
            const pct = (riskKrw / totalKrw) * 100;
            return (Number.isFinite(pct) && pct > 0) ? pct : null;
        } catch (e) {
            return null;
        }
    }

    function renderInvestorAccumOnCanvas(ctx, chart, series, accumData) {
        if (!accumData || !chart || !series) return;
        const W = getCanvasLogicalW(ctx);
        const H = getCanvasLogicalH(ctx);
        const rightAxisX = Math.max(100, W - getRightPriceScaleWidth(chart, 64));
        const maxBarW = Math.min(125, Math.max(60, W * 0.14));
        const isOverseas = accumData.mode === 'US_VPVR';

        const activeProfiles = [];
        if (isOverseas && accumData.vpvr) {
            activeProfiles.push({
                prof: accumData.vpvr,
                label: 'Anchor VWAP',
                pocLabel: 'VPVR POC',
                color: '#38bdf8',
                barFill: 'rgba(56, 189, 248, 0.28)',
                pocFill: 'rgba(251, 191, 36, 0.52)',
                vaFill: 'rgba(56, 189, 248, 0.06)',
                dash: [5, 4]
            });
        } else {
            if (state.investorAccumEntities.foreign && accumData.foreign) {
                activeProfiles.push({
                    prof: accumData.foreign,
                    label: '외인 평단',
                    pocLabel: '외인 최다매집',
                    color: '#22d3ee',
                    barFill: 'rgba(6, 182, 212, 0.26)',
                    pocFill: 'rgba(34, 211, 238, 0.55)',
                    vaFill: 'rgba(6, 182, 212, 0.06)',
                    dash: [6, 4]
                });
            }
            if (state.investorAccumEntities.inst && accumData.inst) {
                activeProfiles.push({
                    prof: accumData.inst,
                    label: '기관 평단',
                    pocLabel: '기관 최다매집',
                    color: '#c084fc',
                    barFill: 'rgba(168, 85, 247, 0.24)',
                    pocFill: 'rgba(192, 132, 252, 0.55)',
                    vaFill: 'rgba(168, 85, 247, 0.055)',
                    dash: [4, 4]
                });
            }
            if (state.investorAccumEntities.major && accumData.major) {
                activeProfiles.push({
                    prof: accumData.major,
                    label: '메이저 평단',
                    pocLabel: '메이저 최다매집',
                    color: '#fbbf24',
                    barFill: 'rgba(245, 158, 11, 0.26)',
                    pocFill: 'rgba(251, 191, 36, 0.6)',
                    vaFill: 'rgba(245, 158, 11, 0.07)',
                    dash: []
                });
            }
        }
        if (activeProfiles.length === 0) return;

        // 1. 핵심 매집 밴드 (Value Area 70%) & 우측 가격대 가로 히스토그램
        activeProfiles.forEach((item, idx) => {
            const p = item.prof;
            if (!p || !p.bins || p.maxBinVal <= 0) return;

            // (a) Value Area 70% 반투명 띠 (첫 번째 또는 합산 주체만 캔들 배경에 은은히 표시)
            if (idx === 0 || p.entity === 'major') {
                const yVaTop = series.priceToCoordinate(p.vaHigh);
                const yVaBot = series.priceToCoordinate(p.vaLow);
                if (yVaTop !== null && yVaBot !== null && !isNaN(yVaTop) && !isNaN(yVaBot)) {
                    const topY = Math.min(yVaTop, yVaBot);
                    const bandH = Math.max(4, Math.abs(yVaBot - yVaTop));
                    ctx.save();
                    ctx.fillStyle = item.vaFill;
                    ctx.fillRect(46, topY, Math.max(10, rightAxisX - 46), bandH);
                    ctx.strokeStyle = item.color;
                    ctx.globalAlpha = 0.28;
                    ctx.lineWidth = 1;
                    ctx.setLineDash([2, 4]);
                    ctx.beginPath();
                    ctx.moveTo(46, topY);
                    ctx.lineTo(rightAxisX, topY);
                    ctx.moveTo(46, topY + bandH);
                    ctx.lineTo(rightAxisX, topY + bandH);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // (b) 우측 가격축 가로 매집 히스토그램 (여러 주체가 동시에 켜져 있으면 막대 세로 분할)
            const splitCount = activeProfiles.length;
            for (let b = 0; b < p.bins.length; b++) {
                const val = p.bins[b];
                if (val <= 0) continue;
                const bLow = p.minP + b * p.binSize;
                const bHigh = bLow + p.binSize;
                const y1 = series.priceToCoordinate(bHigh);
                const y2 = series.priceToCoordinate(bLow);
                if (y1 === null || y2 === null || isNaN(y1) || isNaN(y2)) continue;
                const topY = Math.min(y1, y2);
                const rawH = Math.max(2, Math.abs(y2 - y1));
                if (topY > H + 10 || topY + rawH < -10) continue;

                const subH = Math.max(1.5, (rawH - 1) / splitCount);
                const drawY = topY + idx * subH;
                const barW = Math.max(2, (val / p.maxBinVal) * maxBarW);
                const isPoc = Math.abs((bLow + bHigh) / 2 - p.pocPrice) < p.binSize * 0.6;

                ctx.save();
                ctx.fillStyle = isPoc ? item.pocFill : item.barFill;
                ctx.fillRect(rightAxisX - barW, drawY, barW, subH);
                ctx.restore();
            }
        });

        // 2. 추정 평단선 수평선 + 겹침 회피(Collision Avoidance) 가격 알약 라벨
        const labelQueue = [];
        activeProfiles.forEach(item => {
            const p = item.prof;
            if (!p || !p.avgPrice || p.avgPrice <= 0) return;
            const y = series.priceToCoordinate(p.avgPrice);
            if (y === null || isNaN(y) || y < 8 || y > H - 8) return;

            ctx.save();
            ctx.strokeStyle = item.color;
            ctx.lineWidth = p.entity === 'major' ? 2 : 1.6;
            ctx.setLineDash(item.dash);
            ctx.beginPath();
            ctx.moveTo(46, y);
            ctx.lineTo(rightAxisX, y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            const gapTxt = p.gapPct != null ? ` (${p.gapPct >= 0 ? '+' : ''}${p.gapPct.toFixed(1)}%)` : '';
            const suffix = p.isNetSell ? '·매도' : '';
            labelQueue.push({
                rawY: y,
                drawY: y,
                color: item.color,
                text: `${item.label} ${formatPrice(p.avgPrice, isOverseas)}${gapTxt}${suffix}`
            });
        });

        // 라벨 Y좌표 겹침 방지 (최소 21px 간격 보장)
        labelQueue.sort((a, b) => a.rawY - b.rawY);
        for (let i = 1; i < labelQueue.length; i++) {
            if (labelQueue[i].drawY - labelQueue[i - 1].drawY < 21) {
                labelQueue[i].drawY = Math.min(H - 14, labelQueue[i - 1].drawY + 21);
            }
        }

        const isLightAccum = document.body.classList.contains('light-theme');
        labelQueue.forEach(lb => {
            ctx.save();
            ctx.font = 'bold 11px Pretendard Variable, sans-serif';
            const tw = ctx.measureText(lb.text).width;
            const padX = 8;
            const boxW = tw + padX * 2;
            const boxH = 19;
            const bx = rightAxisX - boxW - 6;
            const by = Math.max(4, Math.min(H - boxH - 4, lb.drawY - boxH / 2));

            ctx.fillStyle = isLightAccum ? 'rgba(255, 255, 255, 0.96)' : 'rgba(11, 15, 25, 0.92)';
            ctx.fillRect(bx, by, boxW, boxH);
            ctx.strokeStyle = lb.color;
            ctx.lineWidth = isLightAccum ? 1.5 : 1.2;
            ctx.strokeRect(bx, by, boxW, boxH);

            ctx.fillStyle = isLightAccum ? '#0f172a' : lb.color;
            ctx.textBaseline = 'middle';
            ctx.fillText(lb.text, bx + padX, by + boxH / 2);
            ctx.restore();
        });

        // 3. 좌측 상단 기준기간·면책 소형 범례
        const refProf = activeProfiles[0].prof;
        if (refProf && refProf.startDate) {
            const note = isOverseas
                ? `🇺🇸 대량거래 VPVR · Anchor VWAP (${refProf.daysCount}봉 기준)`
                : `🏦 KRX 일별 순매수 추정 매집대 (${refProf.startDate}~${refProf.endDate} · 실제 계좌 평단가와 차이 존재)`;
            ctx.save();
            ctx.font = '600 10.5px Pretendard Variable, sans-serif';
            const nw = ctx.measureText(note).width + 14;
            ctx.fillStyle = isLightAccum ? 'rgba(248, 250, 252, 0.94)' : 'rgba(11, 15, 25, 0.78)';
            ctx.fillRect(52, 8, nw, 20);
            if (isLightAccum) {
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
                ctx.lineWidth = 1;
                ctx.strokeRect(52, 8, nw, 20);
            }
            ctx.fillStyle = isLightAccum ? '#334155' : '#94a3b8';
            ctx.textBaseline = 'middle';
            ctx.fillText(note, 59, 18);
            ctx.restore();
        }
    }

    // 캔버스 위에 ICT 구름대 박스 및 레이블 드로잉
    function renderICTZonesOnCanvas(ctx, chart, series, zones) {
        if (!zones || zones.length === 0 || !chart || !series) return;
        const timeScale = chart.timeScale();
        const rightCoord = Math.max(100, getCanvasLogicalW(ctx) - getRightPriceScaleWidth(chart, 60));

        const colors = {
            'Bullish FVG': { fill: 'rgba(16, 185, 129, 0.20)', stroke: '#10b981', label: 'Bullish FVG' },
            'Bearish FVG': { fill: 'rgba(239, 68, 68, 0.20)', stroke: '#ef4444', label: 'Bearish FVG' },
            'Bullish OB': { fill: 'rgba(245, 158, 11, 0.22)', stroke: '#f59e0b', label: 'Bullish OB' },
            'Bearish OB': { fill: 'rgba(59, 130, 246, 0.22)', stroke: '#3b82f6', label: 'Bearish OB' },
            'Bullish IFVG': { fill: 'rgba(139, 92, 246, 0.22)', stroke: '#8b5cf6', label: 'Bullish IFVG' },
            'Bearish IFVG': { fill: 'rgba(236, 72, 153, 0.22)', stroke: '#ec4899', label: 'Bearish IFVG' },
            'Bullish BPR': { fill: 'rgba(20, 184, 166, 0.28)', stroke: '#14b8a6', label: 'Bullish BPR' },
            'Bearish BPR': { fill: 'rgba(225, 29, 72, 0.28)', stroke: '#e11d48', label: 'Bearish BPR' }
        };

        const activeZones = selectDisplayICTZones(zones, 'chart');
        const isOverseas = anyAlphabet(state.selectedStockCode);
        const canvasH = getCanvasLogicalH(ctx) || 800;

        activeZones.forEach(z => {
            const yTop = series.priceToCoordinate(z.top);
            const yBottom = series.priceToCoordinate(z.bottom);
            const xStart = timeScale.timeToCoordinate(z.time);

            if (yTop === null || yBottom === null || isNaN(yTop) || isNaN(yBottom)) return;

            const x0 = xStart !== null && !isNaN(xStart) ? Math.max(44, xStart) : 44;
            const width = Math.max(10, rightCoord - x0);
            const height = Math.abs(yBottom - yTop);
            const topY = Math.min(yTop, yBottom);

            // Viewport Culling: 현재 화면 위/아래를 완전히 벗어난 박스는 스킵하여 3년치 전체 표시 시에도 60fps 유지
            if (topY > canvasH + 10 || topY + Math.max(height, 3) < -10) return;

            const col = colors[z.type] || { fill: 'rgba(56, 189, 248, 0.15)', stroke: '#38bdf8', label: z.type };

            ctx.save();
            ctx.fillStyle = col.fill;
            ctx.fillRect(x0, topY, width, Math.max(height, 3));

            ctx.strokeStyle = col.stroke;
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.strokeRect(x0, topY, width, Math.max(height, 3));
            ctx.setLineDash([]);

            ctx.fillStyle = col.stroke;
            ctx.font = 'bold 10px sans-serif';
            const priceText = `${col.label} (${formatPrice(z.top, isOverseas)} ~ ${formatPrice(z.bottom, isOverseas)})`;
            ctx.fillText(priceText, x0 + 6, topY + 11);
            ctx.restore();
        });
    }

    function drawRatioBadge(ctx, text, x, y, color) {
        const isLight = document.body.classList.contains('light-theme');
        ctx.save();
        ctx.font = 'bold 10px monospace';
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(x - w / 2, y - 8, w, 16);
        ctx.strokeStyle = color || (isLight ? '#0284c7' : '#38bdf8');
        ctx.lineWidth = 1;
        ctx.strokeRect(x - w / 2, y - 8, w, 16);
        ctx.fillStyle = isLight ? '#0f172a' : (color || '#38bdf8');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y);
        ctx.restore();
    }

    function drawPatternTitlePill(ctx, title, x, y) {
        ctx.save();
        ctx.font = 'bold 11px sans-serif';
        const w = ctx.measureText(title).width + 16;
        ctx.fillStyle = 'rgba(13, 22, 40, 0.94)';
        ctx.fillRect(x - w / 2, y - 11, w, 22);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x - w / 2, y - 11, w, 22);
        ctx.fillStyle = '#fbbf24';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, x, y);
        ctx.restore();
    }

    function drawVertexHandles(ctx, pts, color = '#38bdf8') {
        if (!pts) return;
        pts.forEach(pt => {
            ctx.save();
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
        });
    }

    function drawVertexBadges(ctx, pts, labels, color = '#38bdf8') {
        if (!pts) return;
        pts.forEach((pt, idx) => {
            ctx.save();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const tagY = pt.y < 30 ? pt.y + 16 : pt.y - 14;
            const text = (labels && labels[idx]) ? labels[idx] : `${idx + 1}`;
            const tw = Math.max(18, ctx.measureText(text).width + 8);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
            ctx.fillRect(pt.x - tw / 2, tagY - 9, tw, 18);
            ctx.strokeStyle = color;
            ctx.strokeRect(pt.x - tw / 2, tagY - 9, tw, 18);
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(text, pt.x, tagY);
            ctx.restore();
        });
    }

    // -------------------------------------------------------------
    // 작도 형상 렌더링 엔진 (TradingView / Tadpole Scanner 완벽 구현)
    // -------------------------------------------------------------
    function drawSingleShape(ctx, rawShape, isPreview = false, isSelected = false) {
        const shape = projectShapeToPixels(rawShape);
        if (!shape || shape._hiddenOnTf) return;
        const isLightTheme = document.body.classList.contains('light-theme');
        ctx.save();
        ctx.strokeStyle = shape.color || (isLightTheme ? '#0284c7' : '#38bdf8');
        ctx.fillStyle = shape.color || (isLightTheme ? '#0284c7' : '#38bdf8');
        ctx.lineWidth = 2;

        const isOverseas = anyAlphabet(state.selectedStockCode);

        // 1. 추세선 (Trendline)
        if (shape.type === 'trendline') {
            const x1 = shape.startX !== undefined ? shape.startX : (shape.points ? shape.points[0].x : 0);
            const y1 = shape.startY !== undefined ? shape.startY : (shape.points ? shape.points[0].y : 0);
            const x2 = shape.endX !== undefined ? shape.endX : (shape.points ? shape.points[1].x : 0);
            const y2 = shape.endY !== undefined ? shape.endY : (shape.points ? shape.points[1].y : 0);

            ctx.setLineDash(shape.dashed ? [6, 4] : []);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.beginPath();
            ctx.arc(x1, y1, 4, 0, Math.PI * 2);
            ctx.arc(x2, y2, 4, 0, Math.PI * 2);
            ctx.fill();
        }
        // 2. 수평선 (Horizontal Line — 실제 가격 + 현재가 대비 괴리율 표시)
        else if (shape.type === 'horizontal') {
            const lineRight = Math.max(80, getCanvasLogicalW(ctx) - 66);
            const hClr = shape.color || (isLightTheme ? '#0284c7' : '#38bdf8');
            ctx.strokeStyle = hClr;
            ctx.setLineDash(shape.dashed === false ? [] : (shape.dashed ? [6, 4] : [5, 4]));
            ctx.beginPath();
            ctx.moveTo(0, shape.y);
            ctx.lineTo(lineRight, shape.y);
            ctx.stroke();
            ctx.setLineDash([]);

            let hPrice = shape._price != null ? shape._price : shape.price;
            if (hPrice == null && state.candlestickSeries && typeof state.candlestickSeries.coordinateToPrice === 'function') {
                const cp = state.candlestickSeries.coordinateToPrice(shape.y);
                if (cp != null && Number.isFinite(cp)) hPrice = Number(cp);
            }
            let hLabel = '내 수평 지지/저항선';
            if (hPrice != null && Number.isFinite(hPrice) && hPrice > 0) {
                const curPx = (state.currentCandles && state.currentCandles.length)
                    ? Number(state.currentCandles[state.currentCandles.length - 1].close || 0)
                    : 0;
                const gapTxt = curPx > 0 ? ` (${(((hPrice - curPx) / curPx) * 100) >= 0 ? '+' : ''}${(((hPrice - curPx) / curPx) * 100).toFixed(1)}%)` : '';
                hLabel = `수평선 ${formatPrice(hPrice, isOverseas)}${gapTxt}`;
            }
            ctx.font = 'bold 11px Pretendard, sans-serif';
            const tw = ctx.measureText(hLabel).width + 14;
            const bx = Math.max(8, lineRight - tw - 6);
            const by = Math.max(4, Math.min(getCanvasLogicalH(ctx) - 24, shape.y - 22));
            ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 23, 42, 0.92)';
            ctx.fillRect(bx, by, tw, 19);
            ctx.strokeStyle = hClr;
            ctx.lineWidth = 1.1;
            ctx.strokeRect(bx, by, tw, 19);
            ctx.fillStyle = isLightTheme ? '#0369a1' : '#7dd3fc';
            ctx.textBaseline = 'middle';
            ctx.fillText(hLabel, bx + 7, by + 9.5);
        }
        // 2-B. 수동 앵커드 VWAP (사용자 지정 캔들 기준 실시간 거래량 가중 평균선)
        else if (shape.type === 'avwap_anchor') {
            const avRes = computeManualAvwapPoints(shape);
            if (avRes && avRes.points.length >= 2) {
                const lineClr = shape.color || (isLightTheme ? '#0f172a' : '#10b981');
                const hexM = /^#([0-9a-f]{6})$/i.exec(String(lineClr || '').trim());
                const isLightSwatch = hexM ? ((0.299 * ((parseInt(hexM[1], 16) >> 16) & 255) + 0.587 * ((parseInt(hexM[1], 16) >> 8) & 255) + 0.114 * (parseInt(hexM[1], 16) & 255)) > 180) : false;
                ctx.save();
                ctx.strokeStyle = lineClr;
                ctx.lineWidth = isSelected ? 2.8 : 2.2;
                ctx.setLineDash(shape.dashed ? [6, 4] : []);
                ctx.beginPath();
                avRes.points.forEach((pt, idx) => {
                    if (idx === 0) ctx.moveTo(pt.x, pt.y);
                    else ctx.lineTo(pt.x, pt.y);
                });
                ctx.stroke();
                ctx.setLineDash([]);

                // 앵커 기준점 마커
                const p0 = avRes.points[0];
                ctx.fillStyle = lineClr;
                ctx.beginPath();
                ctx.arc(p0.x, p0.y, 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = isLightSwatch ? '#0f172a' : (isLightTheme ? '#ffffff' : '#020617');
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // 우측 현재가 대비 괴리 라벨
                const pLast = avRes.points[avRes.points.length - 1];
                const curPx = (state.currentCandles && state.currentCandles.length)
                    ? Number(state.currentCandles[state.currentCandles.length - 1].close || 0) : 0;
                const gap = curPx > 0 && avRes.lastPrice > 0 ? ((curPx - avRes.lastPrice) / avRes.lastPrice) * 100 : 0;
                const lbl = `⚓ AVWAP ${formatPrice(avRes.lastPrice, isOverseas)} (${gap >= 0 ? '+' : ''}${gap.toFixed(1)}%)`;
                ctx.font = '800 10.5px Pretendard, sans-serif';
                const tw = ctx.measureText(lbl).width + 12;
                const lineRight = Math.max(80, getCanvasLogicalW(ctx) - 66);
                const bx = Math.max(8, Math.min(lineRight - tw - 4, pLast.x - tw + 4));
                const by = Math.max(6, Math.min(getCanvasLogicalH(ctx) - 24, pLast.y - 20));
                ctx.fillStyle = lineClr;
                ctx.fillRect(bx, by, tw, 18);
                if (isLightSwatch) {
                    ctx.strokeStyle = '#475569';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(bx, by, tw, 18);
                }
                ctx.fillStyle = isLightSwatch ? '#0f172a' : '#ffffff';
                ctx.textBaseline = 'middle';
                ctx.fillText(lbl, bx + 6, by + 9);
                ctx.restore();
            }
        }
        // 3. 매물대 박스 (Box)
        else if (shape.type === 'box') {
            const w = shape.endX - shape.startX;
            const h = shape.endY - shape.startY;
            const rawClr = shape.color || '#38bdf8';
            let boxFill = 'rgba(56, 189, 248, 0.16)';
            let boxStroke = '#38bdf8';
            const hexB = /^#([0-9a-f]{6})$/i.exec(String(rawClr).trim());
            if (hexB) {
                const v = parseInt(hexB[1], 16);
                boxFill = `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, 0.16)`;
                boxStroke = rawClr;
            } else if (String(rawClr).startsWith('rgba(')) {
                boxFill = rawClr;
                boxStroke = rawClr.replace(/rgba\(([^,]+,[^,]+,[^,]+),[^)]+\)/, 'rgb($1)');
            }
            ctx.fillStyle = boxFill;
            ctx.fillRect(shape.startX, shape.startY, w, h);
            ctx.strokeStyle = boxStroke;
            ctx.setLineDash(shape.dashed ? [6, 4] : []);
            ctx.strokeRect(shape.startX, shape.startY, w, h);
            ctx.setLineDash([]);
        }
        // 3-B. 롱/숏 손익비 박스 (3-Handle Entry/Target/Stop 독립 조절 + 실시간 계좌 권장수량)
        else if (shape.type === 'long_pos' || shape.type === 'short_pos') {
            const g = getPosBoxGeometry(shape);
            const { isShort, xMin, w, yEntry, yTgt, yStop, entryP, targetP, stopP, rrRatio } = g;
            const tpTop = Math.min(yEntry, yTgt), tpH = Math.max(4, Math.abs(yTgt - yEntry));
            const slTop = Math.min(yEntry, yStop), slH = Math.max(4, Math.abs(yStop - yEntry));

            ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
            ctx.fillRect(xMin, tpTop, w, tpH);
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1.2;
            ctx.setLineDash(shape.dashed ? [5, 4] : []);
            ctx.strokeRect(xMin, tpTop, w, tpH);

            ctx.fillStyle = 'rgba(239, 68, 68, 0.20)';
            ctx.fillRect(xMin, slTop, w, slH);
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(xMin, slTop, w, slH);
            ctx.setLineDash([]);

            ctx.strokeStyle = isLightTheme ? '#0f172a' : '#f8fafc';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(xMin, yEntry);
            ctx.lineTo(xMin + w, yEntry);
            ctx.stroke();

            let rrText = `${isShort ? 'SHORT' : 'LONG'} 1:${rrRatio.toFixed(1)}`;
            if (entryP > 0 && targetP > 0 && stopP > 0) {
                const tpPct = Math.abs((targetP - entryP) / entryP) * 100;
                const slPct = Math.abs((stopP - entryP) / entryP) * 100;
                const sizing = computeLivePosSizing(entryP, stopP);
                rrText = `${isShort ? 'SHORT' : 'LONG'} 1:${rrRatio.toFixed(1)} (+${tpPct.toFixed(1)}% / -${slPct.toFixed(1)}%)${sizing}`;
            }
            drawRatioBadge(ctx, rrText, xMin + w / 2, yEntry - 12, isShort ? '#f87171' : '#10b981');
        }
        // 3-C. 돋보기 확대 선택 영역 프리뷰 (Zoom Box)
        else if (shape.type === 'zoom') {
            const xMin = Math.min(shape.startX, shape.endX);
            const yMin = Math.min(shape.startY, shape.endY);
            const w = Math.abs(shape.endX - shape.startX);
            const h = Math.abs(shape.endY - shape.startY);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
            ctx.fillRect(xMin, yMin, w, h);
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(xMin, yMin, w, h);
            ctx.setLineDash([]);
        }
        // 4. 측정 도구 (Ruler — 트레이딩뷰급 실제 등락률·가격차·봉 개수 계산)
        else if (shape.type === 'ruler') {
            const xMin = Math.min(shape.startX, shape.endX);
            const yMin = Math.min(shape.startY, shape.endY);
            const w = Math.abs(shape.endX - shape.startX);
            const h = Math.abs(shape.endY - shape.startY);

            let p1Val = shape._p1Price;
            let p2Val = shape._p2Price;
            if ((p1Val == null || p2Val == null) && state.candlestickSeries && typeof state.candlestickSeries.coordinateToPrice === 'function') {
                if (p1Val == null) p1Val = state.candlestickSeries.coordinateToPrice(shape.startY);
                if (p2Val == null) p2Val = state.candlestickSeries.coordinateToPrice(shape.endY);
            }
            let l1 = shape._p1Logical;
            let l2 = shape._p2Logical;
            if ((l1 == null || l2 == null) && state.chartInstance) {
                try {
                    const ts = state.chartInstance.timeScale();
                    if (l1 == null) l1 = ts.coordinateToLogical(shape.startX);
                    if (l2 == null) l2 = ts.coordinateToLogical(shape.endX);
                } catch (e) {}
            }

            const hasPrices = p1Val != null && p2Val != null && Number.isFinite(p1Val) && Number.isFinite(p2Val) && p1Val > 0;
            const diffVal = hasPrices ? (p2Val - p1Val) : 0;
            const pctVal = hasPrices ? ((diffVal / p1Val) * 100) : 0;
            const isUp = diffVal >= 0;
            const barsCnt = (l1 != null && l2 != null && Number.isFinite(l1) && Number.isFinite(l2)) ? Math.abs(Math.round(l2 - l1)) : null;

            const accent = hasPrices ? (isUp ? '#10b981' : '#ef4444') : '#38bdf8';
            const fillRgba = hasPrices ? (isUp ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)') : 'rgba(56, 189, 248, 0.12)';

            ctx.fillStyle = fillRgba;
            ctx.fillRect(xMin, yMin, w, h);
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(xMin, yMin, w, h);
            ctx.setLineDash([]);

            const line1 = hasPrices
                ? `${pctVal >= 0 ? '+' : ''}${pctVal.toFixed(2)}% (${diffVal >= 0 ? '+' : '-'}${formatPrice(Math.abs(diffVal), isOverseas)})`
                : `폭: ${Math.round(w)}px / 높이: ${Math.round(h)}px`;
            const line2 = barsCnt !== null ? `${barsCnt}봉 구간` : '';

            ctx.font = 'bold 11.5px Pretendard, monospace';
            const cardW = Math.max(ctx.measureText(line1).width, line2 ? ctx.measureText(line2).width : 0) + 20;
            const cardH = line2 ? 38 : 24;
            const cx = Math.max(8, Math.min(getCanvasLogicalW(ctx) - cardW - 68, (shape.startX + shape.endX) / 2 - cardW / 2));
            const cy = Math.max(6, Math.min(getCanvasLogicalH(ctx) - cardH - 6, isUp ? (yMin - cardH - 6) : (yMin + h + 6)));

            ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.94)';
            ctx.fillRect(cx, cy, cardW, cardH);
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.3;
            ctx.strokeRect(cx, cy, cardW, cardH);

            ctx.fillStyle = hasPrices ? (isUp ? (isLightTheme ? '#047857' : '#34d399') : (isLightTheme ? '#dc2626' : '#f87171')) : (isLightTheme ? '#0369a1' : '#38bdf8');
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(line1, cx + cardW / 2, line2 ? (cy + 13) : (cy + cardH / 2));
            if (line2) {
                ctx.font = '600 10.5px Pretendard, sans-serif';
                ctx.fillStyle = isLightTheme ? '#475569' : '#cbd5e1';
                ctx.fillText(line2, cx + cardW / 2, cy + 28);
            }
        }
        // 5. 자유 브러시 (Brush — 부드러운 자유 필기 곡선 + 차트 좌표 고정)
        else if (shape.type === 'brush') {
            if (Array.isArray(shape.points) && shape.points.length >= 2) {
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(shape.points[0].x, shape.points[0].y);
                for (let i = 1; i < shape.points.length - 1; i++) {
                    const mx = (shape.points[i].x + shape.points[i + 1].x) / 2;
                    const my = (shape.points[i].y + shape.points[i + 1].y) / 2;
                    ctx.quadraticCurveTo(shape.points[i].x, shape.points[i].y, mx, my);
                }
                const last = shape.points[shape.points.length - 1];
                ctx.lineTo(last.x, last.y);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.arc(shape.startX, shape.startY, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(shape.startX, shape.startY);
                ctx.lineTo(shape.endX, shape.endY);
                ctx.stroke();
            }
        }
        // 6. 피보나치 되돌림 (Fibonacci Retracement - Alt+F)
        else if (shape.type === 'fibonacci') {
            const x1 = shape.startX !== undefined ? shape.startX : (shape.points ? shape.points[0].x : 0);
            const y1 = shape.startY !== undefined ? shape.startY : (shape.points ? shape.points[0].y : 0);
            const x2 = shape.endX !== undefined ? shape.endX : (shape.points ? shape.points[1].x : 0);
            const y2 = shape.endY !== undefined ? shape.endY : (shape.points ? shape.points[1].y : 0);

            const levels = [
                { ratio: 0, color: '#94a3b8', bg: null, label: '0' },
                { ratio: 0.236, color: '#10b981', bg: 'rgba(16, 185, 129, 0.08)', label: '0.236' },
                { ratio: 0.382, color: '#14b8a6', bg: 'rgba(20, 184, 166, 0.10)', label: '0.382' },
                { ratio: 0.5, color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.12)', label: '0.5' },
                { ratio: 0.618, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)', label: '0.618 ★ 골든포켓' },
                { ratio: 0.786, color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.10)', label: '0.786' },
                { ratio: 1.0, color: '#ef4444', bg: 'rgba(239, 68, 68, 0.08)', label: '1.0' },
                { ratio: 1.618, color: '#ec4899', bg: null, label: '1.618' }
            ];

            const minX = Math.min(x1, x2);
            const maxX = Math.max(x1, x2);
            const lineLeft = Math.max(0, minX - 20);
            const lineRight = Math.max(getCanvasLogicalW(ctx) - 60, maxX + 180);

            // 레벨 사이 영역 투명 색상 밴드 채우기
            for (let i = 0; i < levels.length - 1; i++) {
                const l1 = levels[i];
                const l2 = levels[i + 1];
                if (l2.bg) {
                    const yTop = y1 + (y2 - y1) * l1.ratio;
                    const yBot = y1 + (y2 - y1) * l2.ratio;
                    ctx.fillStyle = l2.bg;
                    ctx.fillRect(lineLeft, Math.min(yTop, yBot), lineRight - lineLeft, Math.abs(yBot - yTop));
                }
            }

            // 각 레벨 가로선 & 실시간 주가 라벨
            levels.forEach(lvl => {
                const y = y1 + (y2 - y1) * lvl.ratio;
                ctx.strokeStyle = lvl.color;
                ctx.lineWidth = (lvl.ratio === 0.618 || lvl.ratio === 0.5 || lvl.ratio === 0 || lvl.ratio === 1) ? 1.5 : 1;
                ctx.setLineDash(lvl.ratio === 0.618 ? [] : [4, 3]);
                ctx.beginPath();
                ctx.moveTo(lineLeft, y);
                ctx.lineTo(lineRight, y);
                ctx.stroke();
                ctx.setLineDash([]);

                let priceText = '';
                if (state.candlestickSeries && state.candlestickSeries.coordinateToPrice) {
                    const p = state.candlestickSeries.coordinateToPrice(y);
                    if (p !== null && !isNaN(p)) {
                        priceText = ` (${formatPrice(p, isOverseas)})`;
                    }
                }

                ctx.fillStyle = lvl.color;
                ctx.font = lvl.ratio === 0.618 ? 'bold 11px sans-serif' : '10px sans-serif';
                ctx.fillText(`${lvl.label}${priceText}`, lineLeft + 8, y - 4);
            });

            // 기준 대각 점선 & 양 끝점 핸들
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);

            [{ x: x1, y: y1 }, { x: x2, y: y2 }].forEach(pt => {
                ctx.fillStyle = '#38bdf8';
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.stroke();
            });
        }
        // 7. XABCD 패턴 & 사이퍼 패턴 (Harmonic Pattern 5-Points)
        else if (shape.type === 'xabcd' || shape.type === 'cypher') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) {
                ctx.restore();
                return;
            }

            const labels = ['X', 'A', 'B', 'C', 'D'];

            // 완성된 연결선 그리기
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            // 삼각형 1: X-A-B 채우기 (3개 점 이상)
            if (pts.length >= 3) {
                ctx.fillStyle = 'rgba(56, 189, 248, 0.20)';
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                ctx.lineTo(pts[1].x, pts[1].y);
                ctx.lineTo(pts[2].x, pts[2].y);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = '#38bdf8';
                ctx.stroke();

                // 대각 점선 X to B
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                ctx.lineTo(pts[2].x, pts[2].y);
                ctx.stroke();
                ctx.setLineDash([]);

                const hXA = Math.abs(pts[1].y - pts[0].y);
                const hAB = Math.abs(pts[2].y - pts[1].y);
                if (hXA > 2) {
                    const rB = (hAB / hXA).toFixed(3);
                    const midXB = { x: (pts[0].x + pts[2].x) / 2, y: (pts[0].y + pts[2].y) / 2 };
                    drawRatioBadge(ctx, rB, midXB.x, midXB.y, '#38bdf8');
                }
            }

            // 점 4 이상: 대각 점선 A to C
            if (pts.length >= 4) {
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
                ctx.beginPath();
                ctx.moveTo(pts[1].x, pts[1].y);
                ctx.lineTo(pts[3].x, pts[3].y);
                ctx.stroke();
                ctx.setLineDash([]);

                const hAB = Math.abs(pts[2].y - pts[1].y);
                const hBC = Math.abs(pts[3].y - pts[2].y);
                if (hAB > 2) {
                    const rC = (hBC / hAB).toFixed(3);
                    const midAC = { x: (pts[1].x + pts[3].x) / 2, y: (pts[1].y + pts[3].y) / 2 };
                    drawRatioBadge(ctx, rC, midAC.x, midAC.y, '#f59e0b');
                }
            }

            // 삼각형 2: B-C-D 채우기 (5개 점 완료 시)
            if (pts.length >= 5) {
                ctx.fillStyle = 'rgba(245, 158, 11, 0.20)';
                ctx.beginPath();
                ctx.moveTo(pts[2].x, pts[2].y);
                ctx.lineTo(pts[3].x, pts[3].y);
                ctx.lineTo(pts[4].x, pts[4].y);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = '#f59e0b';
                ctx.stroke();

                // 대각 점선 B to D 및 X to D
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
                ctx.beginPath();
                ctx.moveTo(pts[2].x, pts[2].y);
                ctx.lineTo(pts[4].x, pts[4].y);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                ctx.lineTo(pts[4].x, pts[4].y);
                ctx.stroke();
                ctx.setLineDash([]);

                const hBC = Math.abs(pts[3].y - pts[2].y);
                const hCD = Math.abs(pts[4].y - pts[3].y);
                const hXA = Math.abs(pts[1].y - pts[0].y);
                const hXD = Math.abs(pts[4].y - pts[0].y);

                const rD = hBC > 2 ? (hCD / hBC).toFixed(3) : '1.0';
                const rXD = hXA > 2 ? (hXD / hXA).toFixed(3) : '1.0';

                const midBD = { x: (pts[2].x + pts[4].x) / 2, y: (pts[2].y + pts[4].y) / 2 };
                drawRatioBadge(ctx, rD, midBD.x, midBD.y, '#f59e0b');

                const midXD = { x: (pts[0].x + pts[4].x) / 2, y: (pts[0].y + pts[4].y) / 2 };
                drawRatioBadge(ctx, rXD, midXD.x, midXD.y, '#10b981');

                // 하모닉 패턴 명칭 판별
                let patternName = shape.type === 'cypher' ? 'Cypher 패턴' : 'Harmonic XABCD';
                const numB = parseFloat((Math.abs(pts[2].y - pts[1].y) / Math.max(1, hXA)).toFixed(2));
                const numXD = parseFloat(rXD);

                if (shape.type === 'xabcd') {
                    if (Math.abs(numB - 0.618) < 0.08 && Math.abs(numXD - 0.786) < 0.10) {
                        patternName = '가틀리 패턴 (Gartley)';
                    } else if (Math.abs(numB - 0.50) < 0.12 && Math.abs(numXD - 0.886) < 0.10) {
                        patternName = '박쥐 패턴 (Bat)';
                    } else if (Math.abs(numB - 0.786) < 0.08 && (numXD > 1.15 && numXD < 1.45)) {
                        patternName = '나비 패턴 (Butterfly)';
                    } else if ((numB >= 0.38 && numB <= 0.65) && (numXD > 1.50 && numXD < 1.85)) {
                        patternName = '게 패턴 (Crab)';
                    }
                }

                const pillX = pts[4].x;
                const pillY = pts[4].y > pts[3].y ? pts[4].y + 24 : pts[4].y - 24;
                drawPatternTitlePill(ctx, patternName, pillX, pillY);
            }

            // 꼭짓점 핸들 & X, A, B, C, D 레이블
            pts.forEach((pt, idx) => {
                ctx.save();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = idx % 2 === 0 ? '#38bdf8' : '#f59e0b';
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.font = 'bold 11px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const tagY = pt.y < 30 ? pt.y + 16 : pt.y - 14;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
                ctx.fillRect(pt.x - 9, tagY - 9, 18, 18);
                ctx.strokeStyle = idx % 2 === 0 ? '#38bdf8' : '#f59e0b';
                ctx.strokeRect(pt.x - 9, tagY - 9, 18, 18);
                ctx.fillStyle = '#f8fafc';
                ctx.fillText(labels[idx] || `${idx + 1}`, pt.x, tagY);
                ctx.restore();
            });
        }
        // 8. ABCD 패턴 (ABCD Pattern 4-Points)
        else if (shape.type === 'abcd') {
            const pts = shape.points || [{ x: shape.startX, y: shape.startY }, { x: shape.endX, y: shape.endY }];
            const labels = ['A', 'B', 'C', 'D'];

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            if (pts.length >= 4) {
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                ctx.lineTo(pts[2].x, pts[2].y);
                ctx.moveTo(pts[1].x, pts[1].y);
                ctx.lineTo(pts[3].x, pts[3].y);
                ctx.stroke();
                ctx.setLineDash([]);

                const hAB = Math.abs(pts[1].y - pts[0].y);
                const hBC = Math.abs(pts[2].y - pts[1].y);
                const hCD = Math.abs(pts[3].y - pts[2].y);
                const rBC = hAB > 2 ? (hBC / hAB).toFixed(3) : '0.618';
                const rCD = hBC > 2 ? (hCD / hBC).toFixed(3) : '1.618';

                drawRatioBadge(ctx, rBC, (pts[0].x + pts[2].x) / 2, (pts[0].y + pts[2].y) / 2, '#38bdf8');
                drawRatioBadge(ctx, rCD, (pts[1].x + pts[3].x) / 2, (pts[1].y + pts[3].y) / 2, '#f59e0b');
                drawPatternTitlePill(ctx, 'AB = CD 패턴', pts[3].x, pts[3].y + 24);
            }

            pts.forEach((pt, idx) => {
                ctx.save();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#38bdf8';
                ctx.stroke();

                ctx.font = 'bold 11px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
                ctx.fillRect(pt.x - 9, pt.y - 22, 18, 18);
                ctx.strokeStyle = '#38bdf8';
                ctx.strokeRect(pt.x - 9, pt.y - 22, 18, 18);
                ctx.fillStyle = '#f8fafc';
                ctx.fillText(labels[idx] || `${idx + 1}`, pt.x, pt.y - 13);
                ctx.restore();
            });
        }
        // 9. 헤드앤숄더 (Head & Shoulders)
        else if (shape.type === 'head_shoulders') {
            const pts = shape.points || [{ x: shape.startX, y: shape.startY }, { x: shape.endX, y: shape.endY }];
            const names = ['LS (좌견)', 'Neckline', 'Head (두부)', 'Neckline', 'RS (우견)'];

            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            // 넥라인 연결선
            if (pts.length >= 4) {
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 1.8;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(pts[1].x - 30, pts[1].y);
                ctx.lineTo(pts[3].x + 60, pts[3].y);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = 'bold 11px sans-serif';
                ctx.fillStyle = '#ef4444';
                ctx.fillText('넥라인 (Breakout)', pts[3].x + 10, pts[3].y - 6);
            }

            pts.forEach((pt, idx) => {
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#f59e0b';
                ctx.stroke();

                ctx.font = 'bold 11px sans-serif';
                ctx.fillStyle = '#fbbf24';
                ctx.fillText(names[idx] || `${idx + 1}`, pt.x - 14, pt.y - 10);
            });
        }
        // 10. 엘리엇 충격파 (1-5) & 조정파 (A-C)
        else if (shape.type === 'elliott_15' || shape.type === 'elliott_abc' || shape.type === 'elliott_triangle') {
            const pts = shape.points || [{ x: shape.startX, y: shape.startY }, { x: shape.endX, y: shape.endY }];
            const waveLabels = shape.type === 'elliott_15' ? ['(1)', '(2)', '(3)', '(4)', '(5)'] :
                shape.type === 'elliott_triangle' ? ['(A)', '(B)', '(C)', '(D)', '(E)'] : ['(A)', '(B)', '(C)'];

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            pts.forEach((pt, idx) => {
                ctx.save();
                ctx.fillStyle = '#38bdf8';
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.stroke();

                ctx.font = 'bold 12px sans-serif';
                ctx.fillStyle = '#ffffff';
                ctx.fillText(waveLabels[idx] || `(${idx + 1})`, pt.x + 6, pt.y - 8);
                ctx.restore();
            });
        }
        // 11. 간 박스 (Gann Box)
        else if (shape.type === 'gann_box' || shape.type === 'gann_square' || shape.type === 'gann_square_fixed') {
            const x1 = shape.startX !== undefined ? shape.startX : (shape.points ? shape.points[0].x : 0);
            const y1 = shape.startY !== undefined ? shape.startY : (shape.points ? shape.points[0].y : 0);
            const x2 = shape.endX !== undefined ? shape.endX : (shape.points ? shape.points[1].x : 0);
            const y2 = shape.endY !== undefined ? shape.endY : (shape.points ? shape.points[1].y : 0);

            const minX = Math.min(x1, x2);
            const maxX = Math.max(x1, x2);
            const minY = Math.min(y1, y2);
            const maxY = Math.max(y1, y2);
            const w = maxX - minX;
            const h = maxY - minY;

            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(minX, minY, w, h);

            // 대각 X선
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(minX, minY);
            ctx.lineTo(maxX, maxY);
            ctx.moveTo(minX, maxY);
            ctx.lineTo(maxX, minY);
            ctx.stroke();

            // 간 비율 선 (0.25, 0.382, 0.5, 0.618, 0.75)
            const gannLevels = [0.25, 0.382, 0.5, 0.618, 0.75];
            gannLevels.forEach(lvl => {
                const y = minY + h * lvl;
                const x = minX + w * lvl;
                ctx.beginPath();
                ctx.moveTo(minX, y);
                ctx.lineTo(maxX, y);
                ctx.moveTo(x, minY);
                ctx.lineTo(x, maxY);
                ctx.stroke();
            });
            ctx.setLineDash([]);
            ctx.font = '10px monospace';
            ctx.fillStyle = '#10b981';
            ctx.fillText('Gann Box 1x1', minX + 6, minY + 14);
        }
        // 12. 추세 기반 피보나치 확장 (Fibonacci Extension)
        else if (shape.type === 'fib_extension') {
            const pts = shape.points || [{ x: shape.startX, y: shape.startY }, { x: shape.endX, y: shape.endY }];
            ctx.strokeStyle = '#38bdf8';
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            if (pts.length >= 3) {
                const diff = pts[0].y - pts[1].y;
                const base = pts[2].y;
                const extLevels = [0.618, 1.0, 1.272, 1.618, 2.618];
                const colors = ['#f59e0b', '#38bdf8', '#10b981', '#ec4899', '#8b5cf6'];

                extLevels.forEach((lvl, idx) => {
                    const y = base - diff * lvl;
                    ctx.strokeStyle = colors[idx] || '#38bdf8';
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.moveTo(pts[2].x, y);
                    ctx.lineTo(getCanvasLogicalW(ctx) - 60, y);
                    ctx.stroke();
                    ctx.setLineDash([]);

                    ctx.fillStyle = colors[idx] || '#38bdf8';
                    ctx.font = '10px sans-serif';
                    ctx.fillText(`Fib Ext ${lvl}`, pts[2].x + 8, y - 4);
                });
            }
        }
        // 13. 피보나치 시간대 (Fibonacci Timezone)
        else if (shape.type === 'fib_timezone') {
            const x1 = shape.startX !== undefined ? shape.startX : (shape.points ? shape.points[0].x : 0);
            const x2 = shape.endX !== undefined ? shape.endX : (shape.points ? shape.points[1].x : 0);
            const dx = Math.max(10, Math.abs(x2 - x1));
            const seq = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

            seq.forEach(n => {
                const lineX = Math.min(x1, x2) + dx * n;
                if (lineX < getCanvasLogicalW(ctx)) {
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
                    ctx.setLineDash([3, 3]);
                    ctx.beginPath();
                    ctx.moveTo(lineX, 0);
                    ctx.lineTo(lineX, getCanvasLogicalH(ctx));
                    ctx.stroke();
                    ctx.setLineDash([]);

                    ctx.fillStyle = '#38bdf8';
                    ctx.font = '10px monospace';
                    ctx.fillText(`T${n}`, lineX + 4, 20);
                }
            });
        }
        // 14. 텍스트 메모 (Text)
        else if (shape.type === 'text') {
            const txt = String(shape.text || '');
            ctx.font = 'bold 12.5px Pretendard, sans-serif';
            const tw = ctx.measureText(txt).width + 16;
            const th = 24;
            const bx = shape.x - 4;
            const by = shape.y - 16;
            ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.90)';
            ctx.fillRect(bx, by, tw, th);
            ctx.strokeStyle = isLightTheme ? '#0284c7' : '#38bdf8';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(bx, by, tw, th);
            ctx.fillStyle = isLightTheme ? '#0f172a' : '#f8fafc';
            ctx.textBaseline = 'middle';
            ctx.fillText(txt, bx + 8, by + th / 2);
        }
        // 15. 피보나치 속도 저항 부채꼴 (Fibonacci Speed Resistance Fan)
        else if (shape.type === 'fib_fan') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;

            // 기준선 (0 to 1)
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            ctx.setLineDash([]);

            // 부채꼴 레벨
            const fanLevels = [
                { ratio: 0.236, color: '#10b981', label: '0.236' },
                { ratio: 0.382, color: '#14b8a6', label: '0.382' },
                { ratio: 0.5, color: '#0ea5e9', label: '0.5' },
                { ratio: 0.618, color: '#f59e0b', label: '0.618 (골든)' },
                { ratio: 0.786, color: '#8b5cf6', label: '0.786' },
                { ratio: 1.0, color: '#ef4444', label: '1.0' }
            ];

            const rayLen = Math.max(getCanvasLogicalW(ctx), getCanvasLogicalH(ctx)) * 2;
            fanLevels.forEach(lvl => {
                const targetY = p1.y + dy * lvl.ratio;
                const rdx = dx;
                const rdy = targetY - p1.y;
                const dist = Math.hypot(rdx, rdy);
                if (dist > 0.001) {
                    const extendX = p1.x + (rdx / dist) * rayLen;
                    const extendY = p1.y + (rdy / dist) * rayLen;

                    ctx.strokeStyle = lvl.color;
                    ctx.lineWidth = (lvl.ratio === 0.618 || lvl.ratio === 0.5) ? 1.8 : 1.2;
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(extendX, extendY);
                    ctx.stroke();

                    const labelX = p1.x + rdx * 1.05;
                    const labelY = p1.y + rdy * 1.05;
                    drawRatioBadge(ctx, `Fan ${lvl.label}`, labelX, labelY, lvl.color);
                }
            });

            drawVertexHandles(ctx, [p1, p2], '#f59e0b');
        }
        // 16. 추세기반 피보나치 시간 (Trend-Based Fibonacci Time)
        else if (shape.type === 'fib_time_trend') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const p3 = pts.length >= 3 ? pts[2] : pts[1];
            const baseInterval = Math.max(10, Math.abs(p2.x - p1.x));

            // 기준 추세선 P1 -> P2
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();

            // P2 -> P3 연결선
            if (pts.length >= 3) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(p2.x, p2.y);
                ctx.lineTo(p3.x, p3.y);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            const fibRatios = [
                { r: 0, color: '#94a3b8', label: '0' },
                { r: 0.382, color: '#14b8a6', label: '0.382' },
                { r: 0.618, color: '#f59e0b', label: '0.618' },
                { r: 1.0, color: '#0ea5e9', label: '1.0' },
                { r: 1.618, color: '#8b5cf6', label: '1.618' },
                { r: 2.618, color: '#ec4899', label: '2.618' },
                { r: 4.236, color: '#ef4444', label: '4.236' }
            ];

            const anchorX = p3.x;
            fibRatios.forEach(lvl => {
                const lx = anchorX + baseInterval * lvl.r;
                if (lx >= 0 && lx <= getCanvasLogicalW(ctx)) {
                    ctx.strokeStyle = lvl.color;
                    ctx.setLineDash([4, 3]);
                    ctx.lineWidth = (lvl.r === 0.618 || lvl.r === 1.0 || lvl.r === 1.618) ? 1.5 : 1;
                    ctx.beginPath();
                    ctx.moveTo(lx, 0);
                    ctx.lineTo(lx, getCanvasLogicalH(ctx));
                    ctx.stroke();
                    ctx.setLineDash([]);

                    drawRatioBadge(ctx, `Fib T: ${lvl.label}`, lx, 22, lvl.color);
                }
            });

            drawVertexBadges(ctx, pts, ['1', '2', '3'], '#38bdf8');
        }
        // 17. 피보나치 원 (Fibonacci Circles)
        else if (shape.type === 'fib_circles') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const baseR = Math.hypot(p2.x - p1.x, p2.y - p1.y);

            // 중심축 점선
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            ctx.setLineDash([]);

            const circleLevels = [
                { r: 0.236, color: '#10b981', label: '0.236' },
                { r: 0.382, color: '#14b8a6', label: '0.382' },
                { r: 0.5, color: '#0ea5e9', label: '0.5' },
                { r: 0.618, color: '#f59e0b', label: '0.618' },
                { r: 0.786, color: '#8b5cf6', label: '0.786' },
                { r: 1.0, color: '#38bdf8', label: '1.0' },
                { r: 1.618, color: '#ec4899', label: '1.618' },
                { r: 2.618, color: '#ef4444', label: '2.618' }
            ];

            const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

            circleLevels.forEach(lvl => {
                const radius = baseR * lvl.r;
                ctx.strokeStyle = lvl.color;
                ctx.lineWidth = (lvl.r === 0.618 || lvl.r === 1.0) ? 1.8 : 1;
                ctx.beginPath();
                ctx.arc(p1.x, p1.y, radius, 0, Math.PI * 2);
                ctx.stroke();

                const lx = p1.x + Math.cos(angle) * radius;
                const ly = p1.y + Math.sin(angle) * radius;
                drawRatioBadge(ctx, `R ${lvl.label}`, lx, ly, lvl.color);
            });

            drawVertexHandles(ctx, [p1, p2], '#38bdf8');
        }
        // 18. 피보나치 나선 (Fibonacci Golden Spiral)
        else if (shape.type === 'fib_spiral') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const baseDist = Math.max(5, Math.hypot(p2.x - p1.x, p2.y - p1.y));
            const startAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

            // 황금비 b = ln(phi) / (pi / 2) ≈ 0.30635
            const b = 0.3063489;
            const a = baseDist / Math.exp(b * Math.PI * 2);

            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            const totalSteps = 240;
            const maxTheta = Math.PI * 4;
            for (let i = 0; i <= totalSteps; i++) {
                const theta = (i / totalSteps) * maxTheta;
                const r = a * Math.exp(b * theta);
                const currentAngle = startAngle + theta;
                const x = p1.x + r * Math.cos(currentAngle);
                const y = p1.y + r * Math.sin(currentAngle);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            ctx.setLineDash([]);

            drawRatioBadge(ctx, 'Golden Spiral (φ 1.618)', p1.x, p1.y - 14, '#f59e0b');
            drawVertexHandles(ctx, [p1, p2], '#f59e0b');
        }
        // 19. 피보나치 속도 저항 호 (Fibonacci Speed Resistance Arcs)
        else if (shape.type === 'fib_arcs') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const baseDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const baseAngle = Math.atan2(p1.y - p2.y, p1.x - p2.x);

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            ctx.setLineDash([]);

            const arcLevels = [
                { r: 0.236, color: '#10b981', label: '0.236' },
                { r: 0.382, color: '#14b8a6', label: '0.382' },
                { r: 0.5, color: '#0ea5e9', label: '0.5' },
                { r: 0.618, color: '#f59e0b', label: '0.618' },
                { r: 0.786, color: '#8b5cf6', label: '0.786' },
                { r: 1.0, color: '#ef4444', label: '1.0' }
            ];

            arcLevels.forEach(lvl => {
                const radius = baseDist * lvl.r;
                ctx.strokeStyle = lvl.color;
                ctx.lineWidth = (lvl.r === 0.618 || lvl.r === 0.5) ? 2.0 : 1.2;
                ctx.beginPath();
                ctx.arc(p2.x, p2.y, radius, baseAngle - Math.PI * 0.45, baseAngle + Math.PI * 0.45);
                ctx.stroke();

                const lx = p2.x + Math.cos(baseAngle) * radius;
                const ly = p2.y + Math.sin(baseAngle) * radius;
                drawRatioBadge(ctx, `Arc ${lvl.label}`, lx, ly, lvl.color);
            });

            drawVertexHandles(ctx, [p1, p2], '#0ea5e9');
        }
        // 20. 피보나치 쐐기 (Fibonacci Wedge)
        else if (shape.type === 'fib_wedge') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

            const wedgeLevels = [
                { r: 0.236, color: '#10b981', label: '0.236' },
                { r: 0.382, color: '#14b8a6', label: '0.382' },
                { r: 0.5, color: '#0ea5e9', label: '0.5' },
                { r: 0.618, color: '#f59e0b', label: '0.618' },
                { r: 0.786, color: '#8b5cf6', label: '0.786' },
                { r: 1.0, color: '#ef4444', label: '1.0' }
            ];

            const spread = Math.PI * 0.25;
            wedgeLevels.forEach(lvl => {
                const curRadius = dist * lvl.r;
                ctx.strokeStyle = lvl.color;
                ctx.lineWidth = lvl.r === 0.618 ? 2 : 1.2;

                ctx.beginPath();
                ctx.arc(p1.x, p1.y, curRadius, angle - spread, angle + spread);
                ctx.stroke();

                const wx1 = p1.x + Math.cos(angle - spread) * curRadius;
                const wy1 = p1.y + Math.sin(angle - spread) * curRadius;
                const wx2 = p1.x + Math.cos(angle + spread) * curRadius;
                const wy2 = p1.y + Math.sin(angle + spread) * curRadius;

                ctx.setLineDash([2, 2]);
                ctx.beginPath();
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(wx1, wy1);
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(wx2, wy2);
                ctx.stroke();
                ctx.setLineDash([]);

                drawRatioBadge(ctx, `Wedge ${lvl.label}`, p1.x + Math.cos(angle) * curRadius, p1.y + Math.sin(angle) * curRadius, lvl.color);
            });

            drawVertexHandles(ctx, [p1, p2], '#8b5cf6');
        }
        // 21. 피치팬 (Pitchfan - Andrews Pitchfan)
        else if (shape.type === 'pitchfan') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const p3 = pts.length >= 3 ? pts[2] : { x: p2.x, y: p2.y + 60 };

            const mx = (p2.x + p3.x) / 2;
            const my = (p2.y + p3.y) / 2;

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(mx, my);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p2.x, p2.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.stroke();
            ctx.setLineDash([]);

            const fanRatios = [
                { r: 0.0, color: '#ef4444', label: 'P2' },
                { r: 0.236, color: '#10b981', label: '0.236' },
                { r: 0.382, color: '#14b8a6', label: '0.382' },
                { r: 0.5, color: '#38bdf8', label: 'Median' },
                { r: 0.618, color: '#f59e0b', label: '0.618' },
                { r: 0.786, color: '#8b5cf6', label: '0.786' },
                { r: 1.0, color: '#ef4444', label: 'P3' }
            ];

            const rayLen = Math.max(getCanvasLogicalW(ctx), getCanvasLogicalH(ctx)) * 2;
            fanRatios.forEach(lvl => {
                const ix = p2.x + (p3.x - p2.x) * lvl.r;
                const iy = p2.y + (p3.y - p2.y) * lvl.r;
                const dx = ix - p1.x;
                const dy = iy - p1.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 0.001) {
                    const ex = p1.x + (dx / dist) * rayLen;
                    const ey = p1.y + (dy / dist) * rayLen;
                    ctx.strokeStyle = lvl.color;
                    ctx.lineWidth = (lvl.r === 0.5 || lvl.r === 0.618) ? 1.8 : 1.2;
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(ex, ey);
                    ctx.stroke();

                    drawRatioBadge(ctx, lvl.label, ix, iy, lvl.color);
                }
            });

            drawVertexBadges(ctx, pts, ['P', 'A', 'B'], '#38bdf8');
        }
        // 22. 간 팬 (Gann Fan)
        else if (shape.type === 'gann_fan') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const baseSlope = Math.abs(dx) > 0.001 ? dy / dx : 1;

            const gannLevels = [
                { mult: 8.0, label: '1x8', color: '#ec4899' },
                { mult: 4.0, label: '1x4', color: '#ef4444' },
                { mult: 3.0, label: '1x3', color: '#f97316' },
                { mult: 2.0, label: '1x2', color: '#f59e0b' },
                { mult: 1.0, label: '1x1 (45°)', color: '#38bdf8' },
                { mult: 1 / 2, label: '2x1', color: '#10b981' },
                { mult: 1 / 3, label: '3x1', color: '#14b8a6' },
                { mult: 1 / 4, label: '4x1', color: '#06b6d4' },
                { mult: 1 / 8, label: '8x1', color: '#8b5cf6' }
            ];

            const rayDistance = Math.max(getCanvasLogicalW(ctx), getCanvasLogicalH(ctx)) * 1.5;

            gannLevels.forEach(lvl => {
                const targetDy = dx * baseSlope * lvl.mult;
                const dist = Math.hypot(dx, targetDy);
                if (dist > 0.001) {
                    const ex = p1.x + (dx / dist) * rayDistance;
                    const ey = p1.y + (targetDy / dist) * rayDistance;

                    ctx.strokeStyle = lvl.color;
                    ctx.lineWidth = lvl.mult === 1.0 ? 2.0 : 1.2;
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(ex, ey);
                    ctx.stroke();

                    const badgeX = p1.x + dx;
                    const badgeY = p1.y + targetDy;
                    drawRatioBadge(ctx, lvl.label, badgeX, badgeY, lvl.color);
                }
            });

            drawVertexHandles(ctx, [p1, p2], '#38bdf8');
        }
        // 23. 삼각형 패턴 (Triangle Pattern 4-Points: A-B-C-D)
        else if (shape.type === 'triangle_pattern') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }

            const labels = ['A', 'B', 'C', 'D'];

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            if (pts.length >= 3) {
                ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i < pts.length; i++) {
                    ctx.lineTo(pts[i].x, pts[i].y);
                }
                ctx.closePath();
                ctx.fill();
            }

            if (pts.length >= 4) {
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                ctx.lineTo(pts[2].x, pts[2].y);
                ctx.stroke();

                ctx.strokeStyle = '#10b981';
                ctx.beginPath();
                ctx.moveTo(pts[1].x, pts[1].y);
                ctx.lineTo(pts[3].x, pts[3].y);
                ctx.stroke();
                ctx.setLineDash([]);

                const midX = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
                const midY = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
                drawPatternTitlePill(ctx, '수렴 삼각 패턴 (Triangle)', midX, midY);
            }

            drawVertexBadges(ctx, pts, labels, '#38bdf8');
        }
        // 24. 쓰리 드라이브 패턴 (Three Drives Pattern 6-Points: 1-A-2-B-3-완성)
        else if (shape.type === 'three_drives') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }

            const labels = ['D1', 'A', 'D2', 'B', 'D3', 'Rev'];

            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            if (pts.length >= 3) {
                const leg1 = Math.abs(pts[1].y - pts[0].y);
                const leg2 = Math.abs(pts[2].y - pts[1].y);
                if (leg1 > 0) {
                    const r1 = (leg2 / leg1).toFixed(3);
                    drawRatioBadge(ctx, `Drive 2: ${r1}`, (pts[1].x + pts[2].x) / 2, pts[2].y - 12, '#f59e0b');
                }
            }
            if (pts.length >= 5) {
                const leg2 = Math.abs(pts[3].y - pts[2].y);
                const leg3 = Math.abs(pts[4].y - pts[3].y);
                if (leg2 > 0) {
                    const r2 = (leg3 / leg2).toFixed(3);
                    drawRatioBadge(ctx, `Drive 3: ${r2}`, (pts[3].x + pts[4].x) / 2, pts[4].y - 12, '#f59e0b');
                }
                drawPatternTitlePill(ctx, '쓰리 드라이브 (Three Drives Harmonic)', pts[2].x, Math.min(pts[0].y, pts[2].y, pts[4].y) - 24);
            }

            drawVertexBadges(ctx, pts, labels, '#f59e0b');
        }
        // 25. 엘리엇 이중 조합 파동 (Elliott Double Combo W-X-Y 3-Points)
        else if (shape.type === 'elliott_double') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }

            const labels = ['(W)', '(X)', '(Y)'];

            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            ctx.lineTo(pts[1].x, pts[1].y);
            if (pts.length >= 3) {
                ctx.lineTo(pts[2].x, pts[2].y);
            }
            ctx.stroke();

            if (pts.length >= 3) {
                const hW = Math.abs(pts[1].y - pts[0].y);
                const hY = Math.abs(pts[2].y - pts[1].y);
                if (hW > 0) {
                    const ratio = (hY / hW).toFixed(3);
                    drawRatioBadge(ctx, `Y/W = ${ratio}`, (pts[1].x + pts[2].x) / 2, (pts[1].y + pts[2].y) / 2 - 12, '#f59e0b');
                }
                drawPatternTitlePill(ctx, '엘리엇 이중 조합 (W-X-Y Double Combo)', pts[1].x, Math.min(pts[0].y, pts[1].y, pts[2].y) - 22);
            }

            drawVertexBadges(ctx, pts, labels, '#f59e0b');
        }
        // 26. 엘리엇 삼중 조합 파동 (Elliott Triple Combo W-X-Y-XX-Z 5-Points)
        else if (shape.type === 'elliott_triple') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }

            const labels = ['(W)', '(X)', '(Y)', '(XX)', '(Z)'];

            ctx.strokeStyle = '#ec4899';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();

            if (pts.length >= 5) {
                const minY = Math.min(...pts.map(p => p.y));
                drawPatternTitlePill(ctx, '엘리엇 삼중 조합 (W-X-Y-XX-Z Triple Combo)', pts[2].x, minY - 22);
            }

            drawVertexBadges(ctx, pts, labels, '#ec4899');
        }
        // 27. 주기선 (Cycle Lines)
        else if (shape.type === 'cycle_lines') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const dx = Math.max(12, Math.abs(p2.x - p1.x));

            const startX = p1.x;
            const leftCount = Math.ceil(startX / dx);
            const rightCount = Math.ceil((getCanvasLogicalW(ctx) - startX) / dx);

            ctx.lineWidth = 1.2;
            for (let k = -leftCount; k <= rightCount; k++) {
                const lx = startX + k * dx;
                if (lx >= 0 && lx <= getCanvasLogicalW(ctx)) {
                    ctx.strokeStyle = k === 0 ? '#38bdf8' : (k === 1 ? '#f59e0b' : 'rgba(56, 189, 248, 0.45)');
                    ctx.setLineDash(k === 0 || k === 1 ? [] : [4, 4]);
                    ctx.beginPath();
                    ctx.moveTo(lx, 0);
                    ctx.lineTo(lx, getCanvasLogicalH(ctx));
                    ctx.stroke();
                    ctx.setLineDash([]);

                    ctx.fillStyle = k === 0 ? '#38bdf8' : '#94a3b8';
                    ctx.font = '10px monospace';
                    ctx.fillText(`C${k >= 0 ? '+' + k : k}`, lx + 4, 18);
                }
            }

            drawVertexHandles(ctx, [p1, p2], '#38bdf8');
        }
        // 28. 시간주기 (Time Cycles - Semicircular Harmonic Cycle Arcs)
        else if (shape.type === 'time_cycles') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const diameter = Math.max(14, Math.abs(p2.x - p1.x));
            const radius = diameter / 2;
            const baseY = p1.y;

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(0, baseY);
            ctx.lineTo(getCanvasLogicalW(ctx), baseY);
            ctx.stroke();
            ctx.setLineDash([]);

            const leftCount = Math.ceil(p1.x / diameter);
            const rightCount = Math.ceil((getCanvasLogicalW(ctx) - p1.x) / diameter);

            for (let k = -leftCount; k <= rightCount; k++) {
                const arcCenterX = p1.x + k * diameter + radius;
                ctx.strokeStyle = (k === 0) ? '#f59e0b' : '#38bdf8';
                ctx.lineWidth = (k === 0) ? 2.0 : 1.4;
                ctx.beginPath();
                ctx.arc(arcCenterX, baseY, radius, 0, Math.PI, false);
                ctx.stroke();

                ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
                ctx.fill();

                drawRatioBadge(ctx, `Cycle ${k >= 0 ? '+' + k : k}`, arcCenterX, baseY + radius + 12, k === 0 ? '#f59e0b' : '#38bdf8');
            }

            drawVertexHandles(ctx, [p1, p2], '#f59e0b');
        }
        // 29. 사인지선 (Sine Wave Line)
        else if (shape.type === 'sine_line') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];

            const wavelength = Math.max(16, Math.abs(p2.x - p1.x) * 2);
            const amplitude = Math.max(8, Math.abs(p2.y - p1.y));
            const midY = p1.y;

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(0, midY);
            ctx.lineTo(getCanvasLogicalW(ctx), midY);
            ctx.moveTo(0, midY - amplitude);
            ctx.lineTo(getCanvasLogicalW(ctx), midY - amplitude);
            ctx.moveTo(0, midY + amplitude);
            ctx.lineTo(getCanvasLogicalW(ctx), midY + amplitude);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            const stepPx = 3;
            for (let x = 0; x <= getCanvasLogicalW(ctx); x += stepPx) {
                const phase = ((x - p1.x) / wavelength) * Math.PI * 2;
                const y = midY - amplitude * Math.sin(phase);
                if (x === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            drawPatternTitlePill(ctx, `사인파 (λ: ${Math.round(wavelength)}px, A: ±${Math.round(amplitude)}px)`, p1.x + wavelength / 4, midY - amplitude - 16);
            drawVertexHandles(ctx, [p1, p2], '#38bdf8');
        }
        // 30. 피보나치 채널 (Fibonacci Channel 3-Points)
        else if (shape.type === 'fib_channel') {
            const pts = shape.points || [
                { x: shape.startX, y: shape.startY },
                { x: shape.endX, y: shape.endY }
            ];
            if (pts.length < 2) { ctx.restore(); return; }
            const p1 = pts[0];
            const p2 = pts[1];
            const p3 = pts.length >= 3 ? pts[2] : { x: p1.x, y: p1.y + 50 };

            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const baseLen = Math.hypot(dx, dy);

            let offX = 0, offY = 0;
            if (baseLen > 0.001) {
                const nx = -dy / baseLen;
                const ny = dx / baseLen;
                const proj = (p3.x - p1.x) * nx + (p3.y - p1.y) * ny;
                offX = nx * proj;
                offY = ny * proj;
            } else {
                offY = p3.y - p1.y;
            }

            const channelLevels = [
                { r: 0.0, color: '#38bdf8', label: '0.0 (Base)' },
                { r: 0.236, color: '#10b981', label: '0.236' },
                { r: 0.382, color: '#14b8a6', label: '0.382' },
                { r: 0.5, color: '#0ea5e9', label: '0.5' },
                { r: 0.618, color: '#f59e0b', label: '0.618 (골든)' },
                { r: 0.786, color: '#8b5cf6', label: '0.786' },
                { r: 1.0, color: '#ef4444', label: '1.0 (Top)' },
                { r: 1.618, color: '#ec4899', label: '1.618' }
            ];

            channelLevels.forEach(lvl => {
                const oX = offX * lvl.r;
                const oY = offY * lvl.r;
                const startPtX = p1.x + oX;
                const startPtY = p1.y + oY;
                const endPtX = p2.x + oX;
                const endPtY = p2.y + oY;

                ctx.strokeStyle = lvl.color;
                ctx.lineWidth = (lvl.r === 0.0 || lvl.r === 0.618 || lvl.r === 1.0) ? 1.8 : 1.1;
                ctx.setLineDash(lvl.r === 0.0 || lvl.r === 1.0 ? [] : [4, 3]);
                ctx.beginPath();
                ctx.moveTo(startPtX, startPtY);
                ctx.lineTo(endPtX, endPtY);
                ctx.stroke();
                ctx.setLineDash([]);

                drawRatioBadge(ctx, `Fib Ch ${lvl.label}`, endPtX + 6, endPtY, lvl.color);
            });

            drawVertexBadges(ctx, pts, ['1', '2', '폭'], '#38bdf8');
        }

        // 선택된 작도 강조 핸들 (시안 링 + 롱/숏 3-핸들 진입/목표/손절 전용 색상)
        if (isSelected && !isPreview) {
            const handles = [];
            if (shape.type === 'long_pos' || shape.type === 'short_pos') {
                const g = getPosBoxGeometry(shape);
                const midX = g.xMin + g.w / 2;
                handles.push({ x: g.xMin, y: g.yEntry, clr: '#38bdf8' });
                handles.push({ x: midX, y: g.yTgt, clr: '#10b981' });
                handles.push({ x: midX, y: g.yStop, clr: '#ef4444' });
            } else if (Array.isArray(shape.points) && shape.points.length > 0) {
                shape.points.forEach(pt => {
                    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) handles.push(pt);
                });
            } else if (shape.type === 'avwap_anchor') {
                const avRes = computeManualAvwapPoints(shape);
                if (avRes && avRes.points.length >= 1) {
                    handles.push({ x: avRes.points[0].x, y: avRes.points[0].y, clr: '#10b981' });
                }
            } else if (shape.type === 'horizontal' && Number.isFinite(shape.y)) {
                handles.push({ x: Math.max(40, getCanvasLogicalW(ctx) * 0.25), y: shape.y });
                handles.push({ x: Math.max(80, getCanvasLogicalW(ctx) * 0.65), y: shape.y });
            } else {
                if (Number.isFinite(shape.startX) && Number.isFinite(shape.startY)) handles.push({ x: shape.startX, y: shape.startY });
                if (Number.isFinite(shape.endX) && Number.isFinite(shape.endY)) handles.push({ x: shape.endX, y: shape.endY });
            }
            handles.forEach(pt => {
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
                ctx.fillStyle = '#0f172a';
                ctx.fill();
                ctx.lineWidth = 2.5;
                ctx.strokeStyle = pt.clr || '#38bdf8';
                ctx.stroke();
            });
        }

        ctx.restore();
    }

    function computeManualAvwapPoints(rawShape) {
        if (!rawShape || !state.chartInstance || !state.candlestickSeries || !Array.isArray(state.currentCandles) || state.currentCandles.length < 2) {
            return null;
        }
        const candles = state.currentCandles;
        const anc = rawShape.anchor || rawShape._anchor;
        let startIdx = -1;
        if (anc && anc.time != null) {
            const targetSec = anchorTimeToEpochSec(anc.time);
            const targetStr = String(anc.time).slice(0, 10);
            for (let i = 0; i < candles.length; i++) {
                if (String(candles[i].time) === String(anc.time) || String(candles[i].time).slice(0, 10) === targetStr) {
                    startIdx = i; break;
                }
            }
            if (startIdx < 0 && targetSec != null) {
                let bestD = Infinity;
                for (let i = 0; i < candles.length; i++) {
                    const cs = anchorTimeToEpochSec(candles[i].time);
                    if (cs != null) {
                        const d = Math.abs(cs - targetSec);
                        if (d < bestD) { bestD = d; startIdx = i; }
                    }
                }
            }
        }
        if (startIdx < 0 && anc && anc.logical != null && Number.isFinite(Number(anc.logical))) {
            startIdx = Math.max(0, Math.min(candles.length - 2, Math.round(Number(anc.logical))));
        }
        if (startIdx < 0) startIdx = Math.max(0, candles.length - 30);

        const ts = state.chartInstance.timeScale();
        const pts = [];
        let pv = 0, vv = 0, lastPrice = 0;
        for (let i = startIdx; i < candles.length; i++) {
            const c = candles[i];
            const typ = ((Number(c.high) || 0) + (Number(c.low) || 0) + (Number(c.close) || 0)) / 3;
            const vol = Number(c.volume) > 0 ? Number(c.volume) : 1;
            pv += typ * vol;
            vv += vol;
            const val = vv > 0 ? pv / vv : typ;
            lastPrice = val;
            try {
                const px = ts.timeToCoordinate(c.time);
                const py = state.candlestickSeries.priceToCoordinate(val);
                if (px != null && py != null && Number.isFinite(px) && Number.isFinite(py)) {
                    pts.push({ x: px, y: py, price: val, time: c.time });
                }
            } catch (e) {}
        }
        return { startIdx, points: pts, lastPrice };
    }

    function getPosBoxGeometry(shape) {
        const isShort = shape.type === 'short_pos';
        const xMin = Math.min(shape.startX, shape.endX);
        const w = Math.max(40, Math.abs(shape.endX - shape.startX));
        const yEntry = shape.startY;
        let yTgt = shape.endY;
        const ePxRaw = shape._p1Price != null ? shape._p1Price : (state.candlestickSeries ? state.candlestickSeries.coordinateToPrice(yEntry) : null);
        const tPxRaw = shape._p2Price != null ? shape._p2Price : (state.candlestickSeries ? state.candlestickSeries.coordinateToPrice(yTgt) : null);
        if (ePxRaw > 0 && tPxRaw > 0) {
            const wrongDir = isShort ? (tPxRaw > ePxRaw) : (tPxRaw < ePxRaw);
            if (wrongDir) {
                yTgt = yEntry - (shape.endY - yEntry);
            }
        }
        const dy = yTgt - yEntry;
        let yStop = yEntry - dy * 0.5;
        let stopP = null;
        const rawStopP = Number(shape.stopPrice);
        if (rawStopP > 0 && ePxRaw > 0 && (isShort ? rawStopP > ePxRaw : rawStopP < ePxRaw)) {
            stopP = rawStopP;
            if (state.candlestickSeries && typeof state.candlestickSeries.priceToCoordinate === 'function') {
                const sy = state.candlestickSeries.priceToCoordinate(stopP);
                if (sy != null && Number.isFinite(sy)) yStop = sy;
            }
        } else if (ePxRaw > 0 && tPxRaw > 0) {
            const distP = Math.abs(tPxRaw - ePxRaw);
            stopP = isShort ? (ePxRaw + distP * 0.5) : Math.max(0.01, ePxRaw - distP * 0.5);
        }
        const targetP = (ePxRaw > 0 && tPxRaw > 0)
            ? (isShort ? Math.min(tPxRaw, ePxRaw - Math.abs(tPxRaw - ePxRaw)) : Math.max(tPxRaw, ePxRaw + Math.abs(tPxRaw - ePxRaw)))
            : tPxRaw;
        const riskP = (ePxRaw > 0 && stopP > 0) ? Math.abs(ePxRaw - stopP) : 0;
        const rewardP = (ePxRaw > 0 && targetP > 0) ? Math.abs(targetP - ePxRaw) : 0;
        const rrRatio = riskP > 0 ? (rewardP / riskP) : 2.0;
        return { isShort, xMin, w, yEntry, yTgt, yStop, entryP: ePxRaw, targetP, stopP, rrRatio };
    }

    function computeLivePosSizing(entryP, stopP) {
        if (!(entryP > 0) || !(stopP > 0) || Math.abs(entryP - stopP) < 1e-6) return '';
        try {
            const rawDb = localStorage.getItem('dajavata_trader_db_v1');
            if (!rawDb) return '';
            const tdb = JSON.parse(rawDb);
            const capKrw = Number(tdb && tdb.profile && tdb.profile.accountBalance) || 0;
            const riskPct = Number(tdb && tdb.profile && tdb.profile.defaultRiskPercent) || 1;
            if (!(capKrw > 0)) return '';
            const st = state.currentStock;
            const isOv = st ? isOverseasStock(st.code, st.market) : false;
            const fx = 1380;
            const riskBudget = isOv ? (capKrw * (riskPct / 100)) / fx : (capKrw * (riskPct / 100));
            const qty = Math.floor(riskBudget / Math.abs(entryP - stopP));
            if (!(qty > 0)) return '';
            if (isOv) return ` · 권장 ${qty}주 ($${Math.round(qty * entryP).toLocaleString()})`;
            return ` · 권장 ${qty.toLocaleString()}주 (${Math.round((qty * entryP) / 10000).toLocaleString()}만)`;
        } catch (e) { return ''; }
    }

    // -------------------------------------------------------------
    // 10. 상단 이벤트 바인딩 (시장 탭 / 전략 칩 / 지표 토글 / 타임프레임)
    // -------------------------------------------------------------
    function bindEvents(container) {
        // 시장 탭 (전체 / 코스피 / 코스닥 / 해외 대표)
        const marketBtns = container.querySelectorAll('.cs-market-tab-btn');
        marketBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                marketBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.marketFilter = btn.getAttribute('data-market');
                updateStockList();
                syncScannerListLiveQuotes({ onlyVisible: state.marketFilter === 'overseas' });
            });
        });

        // 좌측 종목 리스트 실시간 시세 수동 새로고침 버튼 (5초 쿨다운 · 진행 중 요청이 있으면 1회 큐잉)
        const refreshQuotesBtn = container.querySelector('#cs-btn-refresh-list-quotes');
        if (refreshQuotesBtn) {
            refreshQuotesBtn.addEventListener('click', () => {
                const nowMs = Date.now();
                if (state.liveListManualCooldownUntil && nowMs < state.liveListManualCooldownUntil) {
                    const remain = Math.ceil((state.liveListManualCooldownUntil - nowMs) / 1000);
                    showScannerToast(`잠시 후 다시 시도해 주세요 (${remain}초 후 새로고침 가능)`);
                    return;
                }
                state.liveListManualCooldownUntil = nowMs + 5000;
                syncScannerListLiveQuotes({ force: true, manual: true });
            });
        }

        // 좌측 종목 리스트 정렬 필 바 (기본 / 급등 / 급락 / 시총)
        const sortBtns = container.querySelectorAll('.cs-sort-pill');
        sortBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                sortBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.stockSort = btn.getAttribute('data-sort') || 'default';
                updateStockList({ skipAutoSelect: true });
                syncScannerListLiveQuotes({ onlyVisible: true });
            });
        });

        // [v104] 좌측 종목 리스트 스크롤 시 뷰포트 진입 카드(46~250위 중소형주·미국주) 자동 실시간 시세 보강
        const stockListScrollEl = container.querySelector('#cs-stock-list');
        if (stockListScrollEl && !stockListScrollEl._csLiveScrollBound) {
            stockListScrollEl._csLiveScrollBound = true;
            stockListScrollEl.addEventListener('scroll', () => {
                if (state.liveListScrollTimer) clearTimeout(state.liveListScrollTimer);
                state.liveListScrollTimer = setTimeout(() => {
                    if (!isScannerVisible()) return;
                    syncScannerListLiveQuotes({ onlyVisible: true });
                }, 320);
            }, { passive: true });
        }

        // [v104] 양방향 시세 버스 구독: 메인 홈 히트맵·타 탭에서 갱신된 실시간 시세 즉시 스캐너 풀/DOM 반영
        if (window._csLiveQuotesBusHandler) {
            window.removeEventListener('dajavata:live-quotes-updated', window._csLiveQuotesBusHandler);
        }
        window._csLiveQuotesBusHandler = (ev) => {
            try {
                const detail = (ev && ev.detail) || {};
                if (detail.source === 'scanner-list') return;
                const qMap = (detail.quotes && typeof detail.quotes === 'object')
                    ? detail.quotes
                    : (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function' ? window.DajavataLiveQuotes.getAllQuotes() : null);
                if (!qMap || typeof qMap !== 'object') return;
                const changed = new Map();
                for (const [cd, q] of Object.entries(qMap)) {
                    if (!q) continue;
                    const px = Number(q.price ?? q.current_price);
                    if (!Number.isFinite(px) || px <= 0) continue;
                    const chg = (q.chg !== undefined && q.chg !== null) ? q.chg : q.day1;
                    const mc = q.marcap_eok ?? q.marcapEok ?? null;
                    const up = String(cd).trim().toUpperCase();
                    const r = applyLiveQuoteToPools(up, px, chg, mc);
                    if (r.updated) changed.set(up, r);
                }
                if (changed.size > 0) {
                    state.liveListLastSyncTs = Date.now();
                    if (isScannerVisible()) {
                        patchVisibleStockCardsInDom(changed);
                        const anyOpen = isMarketCurrentlyOpen(false) || isMarketCurrentlyOpen(true);
                        const tStr = formatKstHmsNow();
                        setLiveSyncStatusUi(anyOpen ? 'is-live' : 'is-closed', anyOpen ? `실시간 ${tStr}` : `종가 ${tStr.slice(0, 5)} 기준`);
                    }
                }
            } catch (e) {}
        };
        window.addEventListener('dajavata:live-quotes-updated', window._csLiveQuotesBusHandler);

        // 전략 필터 칩
        const chips = container.querySelectorAll('.cs-strategy-chip');
        chips.forEach(chip => {
            chip.addEventListener('click', () => {
                chips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                state.selectedStrategy = chip.getAttribute('data-strategy');
                updateStockList();
            });
        });

        // 지표 On/Off 토글 버튼 (from app3.py)
        const indBtns = container.querySelectorAll('button.cs-ind-btn');
        indBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const ind = btn.getAttribute('data-ind');
                if (!ind) return; // data-ind 없는 팝오버/실행 버튼(Quant Lab V2 5대 팩 등)의 active 상태 보호

                // ⚡ app3.py 고확률(스윕 검증) 구름대만 필터링
                if (ind === 'high-prob') {
                    state.strictMode = !state.strictMode;
                    btn.classList.toggle('active', state.strictMode);
                    if (state.currentCandles && state.currentCandles.length > 0) {
                        state.currentICTZones = calculateICTConcepts(state.currentCandles, state.strictMode);
                        redrawDrawings();
                        if (state.currentStock) renderBriefingAndTables(state.currentStock);
                    }
                    return;
                }

                btn.classList.toggle('active');
                const isActive = btn.classList.contains('active');

                if (ind === 'ict-zones') {
                    state.showICTZones = isActive;
                    const selectorBar = container.querySelector('#cs-cloud-selector-bar');
                    if (selectorBar) {
                        selectorBar.style.opacity = isActive ? '1' : '0.45';
                        selectorBar.style.pointerEvents = isActive ? 'auto' : 'none';
                    }
                }
                else if (ind === 'ict-signals') state.showICTSignals = isActive;
                else if (ind === 'hts-signals') state.showHTSSignals = isActive;
                else if (ind === 'wilder-rsi') state.showWilderRSI = isActive;
                else if (ind === 'support-line') state.showSupportLine = isActive;

                redrawDrawings();
                refreshMarkersAndSeries();
                if (ind === 'ict-zones' && state.currentStock) {
                    renderBriefingAndTables(state.currentStock);
                }
            });
        });

        // 🔄 차트 Y축 상하 반전 (거꾸로 보기) 토글
        const chkInvert = container.querySelector('#cs-chk-invert-scale');
        const invertLabel = container.querySelector('#cs-invert-master-label');
        if (chkInvert) {
            chkInvert.addEventListener('change', () => {
                state.invertPriceScale = chkInvert.checked;
                if (invertLabel) invertLabel.classList.toggle('active', state.invertPriceScale);
                if (state.chartInstance) {
                    try {
                        state.chartInstance.priceScale('right').applyOptions({ invertScale: state.invertPriceScale });
                    } catch (e) {}
                }
                requestAnimationFrame(() => redrawDrawings());
            });
        }

        // 📐 로그 스케일 토글 (L 단축키 연동 · localStorage 영구 저장 + 종목별 워크스페이스 저장)
        const chkLog = container.querySelector('#cs-chk-log-scale');
        const logLabel = container.querySelector('#cs-log-master-label');
        if (chkLog) {
            chkLog.addEventListener('change', () => {
                state.logScale = chkLog.checked;
                if (logLabel) logLabel.classList.toggle('active', state.logScale);
                try { localStorage.setItem('dajavata_log_scale_v1', state.logScale ? '1' : '0'); } catch (e) {}
                if (state.selectedStockCode) saveStockWorkspace(state.selectedStockCode, { logScale: state.logScale });
                if (state.chartInstance && typeof LightweightCharts !== 'undefined') {
                    try {
                        state.chartInstance.priceScale('right').applyOptions({
                            mode: state.logScale ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal
                        });
                    } catch (e) {}
                }
                requestAnimationFrame(() => redrawDrawings());
            });
        }

        // 📊 가시 구간 거래량 매물대 (VRVP) 토글 (localStorage 저장, 기본 OFF)
        const chkVrvp = container.querySelector('#cs-chk-vrvp');
        const vrvpLbl = container.querySelector('#cs-lbl-vrvp');
        if (chkVrvp) {
            chkVrvp.addEventListener('change', () => {
                state.showVrvp = chkVrvp.checked;
                if (vrvpLbl) vrvpLbl.classList.toggle('active', state.showVrvp);
                try { localStorage.setItem('dajavata_show_vrvp_v1', state.showVrvp ? '1' : '0'); } catch (e) {}
                requestAnimationFrame(() => redrawDrawings());
            });
        }

        // 📌 내 포지션 실행 오버레이 토글 (localStorage 저장, 기본 ON)
        const chkMyPos = container.querySelector('#cs-chk-my-pos');
        const myPosLbl = container.querySelector('#cs-lbl-my-pos');
        if (chkMyPos) {
            chkMyPos.addEventListener('change', () => {
                state.showMyPositionOverlay = chkMyPos.checked;
                if (myPosLbl) myPosLbl.classList.toggle('active', state.showMyPositionOverlay);
                try { localStorage.setItem('dajavata_show_my_pos_v1', state.showMyPositionOverlay ? '1' : '0'); } catch (e) {}
                requestAnimationFrame(() => redrawDrawings());
            });
        }

        // [U-1] 차트 내 1클릭 내 포지션 빠른 편집 팝오버 (평단가·수량·TP·SL)
        const editMyPosBtn = container.querySelector('#cs-btn-edit-my-pos');
        const myPosPop = container.querySelector('#cs-my-pos-pop');
        const myPosWrap = container.querySelector('.cs-my-pos-wrap');
        const closeMyPosPop = closeMyPosPopover;
        const openMyPosPop = () => {
            if (!myPosPop) return;
            const st = state.currentStock;
            if (!st || !st.code) {
                showScannerToast('먼저 종목을 선택해 주세요.');
                return;
            }
            const cleanCode = String(st.code).trim().toUpperCase();
            const isOv = isUsStockSafe(st);
            const wlItems = readScannerWatchlistItems();
            const wl = wlItems.find(x => x && String(x.code || '').trim().toUpperCase() === cleanCode);
            const savedPos = getSavedPositionLevels(cleanCode);
            const initAvg = (wl && Number(wl.avgPrice) > 0) ? Number(wl.avgPrice) : (savedPos && savedPos.entry > 0 ? savedPos.entry : '');
            const initQty = (wl && Number(wl.qty) > 0) ? Number(wl.qty) : (savedPos && savedPos.qty > 0 ? savedPos.qty : '');
            const initTp = (wl && Number(wl.targetPrice) > 0) ? Number(wl.targetPrice) : (savedPos && savedPos.tp > 0 ? savedPos.tp : '');
            const initSl = (wl && Number(wl.stopPrice) > 0) ? Number(wl.stopPrice) : (savedPos && savedPos.sl > 0 ? savedPos.sl : '');
            const curPx = (state.currentCandles && state.currentCandles.length && Number(state.currentCandles[state.currentCandles.length - 1].close) > 0)
                ? Number(state.currentCandles[state.currentCandles.length - 1].close)
                : (Number(st.price) > 0 ? Number(st.price) : 0);
            const stepAttr = isOv ? '0.01' : '1';
            const wrapRect = myPosWrap ? myPosWrap.getBoundingClientRect() : null;
            myPosPop.classList.toggle('align-right', !!(window.innerWidth > 640 && wrapRect && wrapRect.left + 300 > window.innerWidth));
            myPosPop.innerHTML = `
                <div class="cs-mp-head">
                    <span class="cs-mp-title">📌 ${escCsHtml(st.name || cleanCode)} (${escCsHtml(cleanCode)})</span>
                    <button type="button" class="cs-cmp-pop-close" id="cs-mp-close" aria-label="닫기">✕</button>
                </div>
                <div class="cs-mp-sub">${curPx > 0 ? `현재가 ${escCsHtml(formatPrice(curPx, isOv))} · ` : ''}관심종목 워치리스트에 즉시 저장</div>
                <div class="cs-mp-grid">
                    <div class="cs-mp-field">
                        <label for="cs-mp-avg">평단가</label>
                        <input type="number" id="cs-mp-avg" min="0" step="${stepAttr}" placeholder="${isOv ? '145.50' : '72000'}" value="${initAvg !== '' ? initAvg : ''}">
                    </div>
                    <div class="cs-mp-field">
                        <label for="cs-mp-qty">수량 (주)</label>
                        <input type="number" id="cs-mp-qty" min="0" step="1" placeholder="10" value="${initQty !== '' ? initQty : ''}">
                    </div>
                    <div class="cs-mp-field">
                        <label for="cs-mp-tp">목표가 TP</label>
                        <input type="number" id="cs-mp-tp" min="0" step="${stepAttr}" placeholder="${isOv ? '170.00' : '85000'}" value="${initTp !== '' ? initTp : ''}">
                    </div>
                    <div class="cs-mp-field">
                        <label for="cs-mp-sl">손절가 SL</label>
                        <input type="number" id="cs-mp-sl" min="0" step="${stepAttr}" placeholder="${isOv ? '135.00' : '68000'}" value="${initSl !== '' ? initSl : ''}">
                    </div>
                </div>
                <div class="cs-mp-actions">
                    <button type="button" class="cs-mp-btn is-reset" id="cs-mp-reset">초기화</button>
                    <button type="button" class="cs-mp-btn is-save" id="cs-mp-save">저장</button>
                </div>
            `;
            myPosPop.style.display = 'block';
            if (editMyPosBtn) editMyPosBtn.classList.add('active');

            const closeBtn = myPosPop.querySelector('#cs-mp-close');
            if (closeBtn) closeBtn.addEventListener('click', closeMyPosPop);
            const saveBtn = myPosPop.querySelector('#cs-mp-save');
            const resetBtn = myPosPop.querySelector('#cs-mp-reset');
            const parseNum = (id) => {
                const el = myPosPop.querySelector(id);
                const v = el ? parseFloat(el.value) : 0;
                return (Number.isFinite(v) && v > 0) ? v : 0;
            };
            const commitPos = (avgV, qtyV, tpV, slV, isReset) => {
                try {
                    const list = readScannerWatchlistItems();
                    const idx = list.findIndex(x => x && String(x.code || '').trim().toUpperCase() === cleanCode);
                    const chgNum = (st.dailyChangeRate !== undefined && st.dailyChangeRate !== null)
                        ? Number(st.dailyChangeRate)
                        : Number(st.changeRate || 0);
                    if (idx >= 0) {
                        list[idx] = {
                            ...list[idx],
                            name: st.name || list[idx].name || cleanCode,
                            market: st.market || list[idx].market || '',
                            avgPrice: avgV,
                            qty: qtyV,
                            targetPrice: tpV,
                            stopPrice: slV,
                            lastPrice: curPx > 0 ? curPx : (list[idx].lastPrice || 0),
                            lastDay1: Number.isFinite(chgNum) ? chgNum : (list[idx].lastDay1 || 0)
                        };
                    } else if (!isReset) {
                        list.unshift({
                            id: 'wl_' + Date.now(),
                            code: cleanCode,
                            name: st.name || cleanCode,
                            market: st.market || '',
                            direction: 'Long',
                            avgPrice: avgV,
                            qty: qtyV,
                            targetPrice: tpV,
                            stopPrice: slV,
                            memo: '',
                            lastPrice: curPx > 0 ? curPx : 0,
                            lastDay1: Number.isFinite(chgNum) ? chgNum : 0,
                            addedAt: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
                        });
                    }
                    localStorage.setItem(SCANNER_WATCHLIST_KEY, JSON.stringify(list));
                    if (!isReset && (avgV > 0 || tpV > 0 || slV > 0) && !state.showMyPositionOverlay) {
                        state.showMyPositionOverlay = true;
                        if (chkMyPos) chkMyPos.checked = true;
                        if (myPosLbl) myPosLbl.classList.add('active');
                        try { localStorage.setItem('dajavata_show_my_pos_v1', '1'); } catch (e) {}
                    }
                    window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { code: cleanCode, source: 'scanner-quick-pos' } }));
                    let hasActiveTraderPlan = false;
                    if (isReset) {
                        try {
                            const rawDb = localStorage.getItem('dajavata_trader_db_v1');
                            if (rawDb) {
                                const db = JSON.parse(rawDb);
                                const plans = Array.isArray(db && db.plans) ? db.plans : [];
                                const inactiveStatuses = new Set(['완료', '취소', 'completed', 'cancelled', 'closed']);
                                hasActiveTraderPlan = plans.some(p => {
                                    if (!p) return false;
                                    const pCode = String(p.stockCode || p.code || '').trim().toUpperCase();
                                    if (pCode !== cleanCode) return false;
                                    return !inactiveStatuses.has(String(p.status || '').trim().toLowerCase());
                                });
                            }
                        } catch (err) {}
                    }
                    showScannerToast(isReset
                        ? (hasActiveTraderPlan
                            ? `📌 ${st.name || cleanCode} 워치리스트 포지션 초기화 완료 (트레이더 룸 진행 중 계획이 있어 계획선이 표시될 수 있습니다)`
                            : `📌 ${st.name || cleanCode} 포지션 수치가 초기화되었습니다.`)
                        : `📌 ${st.name || cleanCode} 내 포지션이 저장되었습니다.`);
                } catch (e) {
                    showScannerToast('포지션 저장 중 오류가 발생했습니다.');
                }
                closeMyPosPop();
                requestAnimationFrame(() => redrawDrawings());
            };
            if (saveBtn) {
                saveBtn.addEventListener('click', () => {
                    commitPos(parseNum('#cs-mp-avg'), parseNum('#cs-mp-qty'), parseNum('#cs-mp-tp'), parseNum('#cs-mp-sl'), false);
                });
            }
            if (resetBtn) {
                resetBtn.addEventListener('click', () => {
                    commitPos(0, 0, 0, 0, true);
                });
            }
            myPosPop.querySelectorAll('input').forEach(inp => {
                inp.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter') {
                        ev.preventDefault();
                        if (saveBtn) saveBtn.click();
                    } else if (ev.key === 'Escape') {
                        ev.preventDefault();
                        closeMyPosPop();
                    }
                });
            });
            const avgEl = myPosPop.querySelector('#cs-mp-avg');
            if (avgEl) setTimeout(() => avgEl.focus(), 10);
        };
        if (editMyPosBtn) {
            editMyPosBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (myPosPop && myPosPop.style.display !== 'none') closeMyPosPop();
                else openMyPosPop();
            });
        }

        // ◫ 데스크톱 전용 제로-API 2분할 MTF 동기화 차트 토글
        const splitMtfBtn = container.querySelector('#cs-btn-split-mtf');
        if (splitMtfBtn) {
            splitMtfBtn.addEventListener('click', () => toggleSplitMtfView());
        }
        const splitMtfClose = container.querySelector('#cs-split-mtf-close');
        if (splitMtfClose) {
            splitMtfClose.addEventListener('click', () => toggleSplitMtfView(false));
        }
        bindSplitMtfControls(container);

        // ▶ 제로-미래참조 바 리플레이 버튼
        const replayBtn = container.querySelector('#cs-btn-bar-replay');
        if (replayBtn) {
            replayBtn.addEventListener('click', () => {
                if (state.replayMode) stopBarReplay();
                else startBarReplay();
            });
        }

        // ⭐ 내 지표 프리셋 저장 & 커스텀 프리셋 드롭다운 동기화
        refreshUserPresetOptions();
        const savePresetBtn = container.querySelector('#cs-btn-save-ql-preset');
        if (savePresetBtn) {
            savePresetBtn.addEventListener('click', () => saveCurrentUserPreset());
        }
        const presetSel = container.querySelector('#cs-sel-ql-preset');
        if (presetSel) {
            presetSel.addEventListener('change', (ev) => {
                const v = presetSel.value;
                if (v && v.startsWith('user:')) {
                    ev.stopImmediatePropagation();
                    state.lastAppliedPreset = '';
                    applyUserPreset(v.slice(5));
                    presetSel.value = '';
                } else if (v) {
                    state.lastAppliedPreset = (v === 'reset') ? '' : v;
                }
            }, true);
        }

        // 🎛️ 지표 툴바 접기/펼치기 컴팩트 모드 토글 (IMP-3: 노트북 +130px 차트 확장)
        const indBarWrap = container.querySelector('#cs-chart-legend-bar');
        const indBarToggleBtn = container.querySelector('#cs-btn-toggle-ind-bar');
        const applyIndBarCollapsed = (collapsed, save = false) => {
            if (!indBarWrap || !indBarToggleBtn) return;
            indBarWrap.classList.toggle('is-ind-bar-collapsed', !!collapsed);
            indBarToggleBtn.textContent = collapsed ? '▼ 지표바 펼치기' : '▲ 지표바 접기';
            if (save) {
                try { localStorage.setItem('dajavata_ind_bar_collapsed_v1', collapsed ? '1' : '0'); } catch (e) {}
            }
            requestAnimationFrame(() => {
                if (typeof resizeDrawingOverlay === 'function') resizeDrawingOverlay();
                if (state.splitMtfEnabled) resizeSplitMtfChart();
            });
        };
        if (indBarToggleBtn && indBarWrap) {
            let initCollapsed = false;
            try { initCollapsed = localStorage.getItem('dajavata_ind_bar_collapsed_v1') === '1'; } catch (e) {}
            applyIndBarCollapsed(initCollapsed, false);
            indBarToggleBtn.addEventListener('click', () => {
                applyIndBarCollapsed(!indBarWrap.classList.contains('is-ind-bar-collapsed'), true);
            });
        }

        // 🔔 로컬 가격 알림 관리 버튼
        refreshAlertBadgeCount();
        const alertsBtn = container.querySelector('#cs-btn-local-alerts');
        if (alertsBtn) {
            alertsBtn.addEventListener('click', () => openLocalAlertsModal());
        }

        // 📐 차트 퀀트 랩 (VCP · 오닐 · Stockbee · 4축 스코어 · 타임머신) 이벤트 바인딩
        if (window.ChartQuantLab && typeof window.ChartQuantLab.bindToolbar === 'function') {
            window.ChartQuantLab.bindToolbar(container, redrawDrawings);
        }
        // 🛰️ 차트 퀀트 랩 V2 (TV TOP 15 5대 팩) 이벤트 바인딩
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.bindToolbar === 'function') {
            window.ChartQuantLabV2.bindToolbar(container, redrawDrawings);
        }
        // 🧩 커스텀 수식 스튜디오 & 통합 지표 검색 바인딩
        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.bindToolbar === 'function') {
            window.ChartFormulaStudio.bindToolbar(container, redrawDrawings);
        }
        if (!window._csCfsChangeListenerBound) {
            window._csCfsChangeListenerBound = true;
            const refreshCfsPanels = () => {
                try { if (state.currentStock) renderSignalTimelineCard(state.currentStock); } catch (e) {}
                try {
                    const panel = document.getElementById('cs-backtest-panel');
                    if (panel && state.currentStock && state.currentCandles && state.currentCandles.length) {
                        panel.innerHTML = renderSignalBacktestHtml(state.currentStock);
                        bindSignalBacktestEvents(state.currentStock);
                    }
                } catch (e) {}
                try {
                    if (state.splitMtfEnabled) scheduleSplitMtfOverlayRedraw();
                } catch (e) {}
            };
            window.addEventListener('dajavata:formula-recomputed', refreshCfsPanels);
        }
        if (!window._csQl2ChangeListenerBound) {
            window._csQl2ChangeListenerBound = true;
            window.addEventListener('dajavata:ql2-changed', () => {
                try { renderQuantLabBottomTables(); } catch (e) {}
                try { if (state.currentStock) renderSignalTimelineCard(state.currentStock); } catch (e) {}
                try {
                    const panel = document.getElementById('cs-backtest-panel');
                    if (panel && state.currentStock && state.currentCandles && state.currentCandles.length) {
                        panel.innerHTML = renderSignalBacktestHtml(state.currentStock);
                        bindSignalBacktestEvents(state.currentStock);
                    }
                } catch (e) {}
            });
        }

        // 🏦 외국인·기관 매집 가격대 마스터 ON/OFF 체크박스
        const chkAccum = container.querySelector('#cs-chk-investor-accum');
        const accumLabel = container.querySelector('#cs-accum-master-label');
        const accumBar = container.querySelector('#cs-accum-control-bar');
        if (chkAccum) {
            chkAccum.addEventListener('change', () => {
                state.showInvestorAccum = chkAccum.checked;
                if (accumLabel) accumLabel.classList.toggle('active', state.showInvestorAccum);
                if (accumBar) accumBar.style.display = state.showInvestorAccum ? '' : 'none';
                try {
                    localStorage.setItem('dajavata_show_investor_accum_v1', state.showInvestorAccum ? '1' : '0');
                } catch (e) {}

                if (state.showInvestorAccum && state.currentStock) {
                    if (state.currentInvestorFlows && state.currentInvestorFlows.code === state.currentStock.code) {
                        state.currentInvestorAccum = buildInvestorAccumResult(state.currentStock, state.currentCandles, state.currentInvestorFlows);
                        updateAccumSummaryBar();
                        redrawDrawings();
                        renderBriefingAndTables(state.currentStock);
                    } else {
                        loadAndRenderInvestorAccum(state.currentStock);
                    }
                } else {
                    redrawDrawings();
                    if (state.currentStock) renderBriefingAndTables(state.currentStock);
                }
            });
        }

        // 🏦 수급 매집대 주체별 체크박스 (외국인 / 기관 / 합산)
        container.querySelectorAll('input[data-accum-entity]').forEach(el => {
            el.addEventListener('change', () => {
                const key = el.getAttribute('data-accum-entity');
                state.investorAccumEntities[key] = el.checked;
                const parentLbl = el.closest('.cs-accum-entity-chk');
                if (parentLbl) parentLbl.classList.toggle('active', el.checked);
                try {
                    localStorage.setItem('dajavata_accum_entities_v1', JSON.stringify(state.investorAccumEntities));
                } catch (e) {}
                updateAccumSummaryBar();
                redrawDrawings();
                if (state.currentStock) renderBriefingAndTables(state.currentStock);
            });
        });

        // 🏦 수급 매집대 기준 기간 버튼 (자동 / 60일 / 120일 / 240일)
        container.querySelectorAll('.cs-accum-period-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const period = btn.getAttribute('data-accum-period');
                state.investorAccumPeriod = period;
                container.querySelectorAll('.cs-accum-period-btn').forEach(b => b.classList.toggle('active', b === btn));
                try {
                    localStorage.setItem('dajavata_accum_period_v1', period);
                } catch (e) {}
                if (state.currentStock) {
                    state.currentInvestorAccum = buildInvestorAccumResult(state.currentStock, state.currentCandles, state.currentInvestorFlows);
                    updateAccumSummaryBar();
                    redrawDrawings();
                    renderBriefingAndTables(state.currentStock);
                }
            });
        });

        // 8대 구름대 개별 선택 칩 클릭 이벤트
        const cloudChips = container.querySelectorAll('.cs-cloud-chip');
        cloudChips.forEach(chip => {
            chip.addEventListener('click', () => {
                const type = chip.getAttribute('data-cloud-type');
                const current = state.cloudZoneTypes[type] !== false;
                state.cloudZoneTypes[type] = !current;
                chip.classList.toggle('active', state.cloudZoneTypes[type]);
                try {
                    localStorage.setItem('dajavata_cloud_types_v1', JSON.stringify(state.cloudZoneTypes));
                } catch (e) { }
                redrawDrawings();
                if (state.currentStock) renderBriefingAndTables(state.currentStock);
            });
        });

        // 8대 구름대 [♾️ 전체 표시] (개수 제한 해제 ON/OFF) 버튼
        const btnShowAllZones = container.querySelector('#cs-btn-show-all-zones');
        if (btnShowAllZones) {
            btnShowAllZones.addEventListener('click', () => {
                state.showAllCloudZones = !state.showAllCloudZones;
                btnShowAllZones.classList.toggle('active', state.showAllCloudZones);
                try {
                    localStorage.setItem('dajavata_cloud_show_all_v1', state.showAllCloudZones ? '1' : '0');
                } catch (e) { }
                redrawDrawings();
                if (state.currentStock) renderBriefingAndTables(state.currentStock);
            });
        }

        // 8대 구름대 [전체 ON] 버튼
        const btnAllClouds = container.querySelector('#cs-btn-all-clouds');
        if (btnAllClouds) {
            btnAllClouds.addEventListener('click', () => {
                CLOUD_ZONE_DEFINITIONS.forEach(def => {
                    state.cloudZoneTypes[def.type] = true;
                });
                container.querySelectorAll('.cs-cloud-chip').forEach(ch => ch.classList.add('active'));
                try {
                    localStorage.setItem('dajavata_cloud_types_v1', JSON.stringify(state.cloudZoneTypes));
                } catch (e) { }
                redrawDrawings();
                if (state.currentStock) renderBriefingAndTables(state.currentStock);
            });
        }

        // 8대 구름대 [전체 OFF] 버튼
        const btnNoneClouds = container.querySelector('#cs-btn-none-clouds');
        if (btnNoneClouds) {
            btnNoneClouds.addEventListener('click', () => {
                CLOUD_ZONE_DEFINITIONS.forEach(def => {
                    state.cloudZoneTypes[def.type] = false;
                });
                container.querySelectorAll('.cs-cloud-chip').forEach(ch => ch.classList.remove('active'));
                try {
                    localStorage.setItem('dajavata_cloud_types_v1', JSON.stringify(state.cloudZoneTypes));
                } catch (e) { }
                redrawDrawings();
                if (state.currentStock) renderBriefingAndTables(state.currentStock);
            });
        }

        // 타임프레임
        const periodBtns = container.querySelectorAll('.cs-tf-pill-group .cs-tf-btn');
        periodBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                clearTimeframeActiveStates();
                btn.classList.add('active');
                setTimeframe(btn.getAttribute('data-tf'));
            });
        });

        // 일봉 전용 3개월·6개월·1년·3년 원클릭 기간 줌 버튼 (API 재호출 없이 즉시 줌)
        const rangeBtns = container.querySelectorAll('#cs-day-range-group .cs-range-btn');
        rangeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const bars = parseInt(btn.getAttribute('data-bars') || '135', 10);
                state.dayRangeBars = isNaN(bars) ? 135 : bars;
                rangeBtns.forEach(b => b.classList.toggle('active', b === btn));
                if (state.chartInstance && state.currentCandles && state.currentCandles.length > 0) {
                    applyDailyVisibleRange(state.chartInstance, state.currentCandles.length, true);
                    setTimeout(() => {
                        refreshMarkersAndSeries();
                        redrawDrawings();
                    }, 40);
                }
            });
        });
        syncDayRangeVisibility();

        const btnMin = container.querySelector('#btn-tf-min');
        const menuMin = container.querySelector('#menu-tf-min');
        const btnHour = container.querySelector('#btn-tf-hour');
        const menuHour = container.querySelector('#menu-tf-hour');

        const closeTfMenu = (menuEl, btnEl, returnFocus = false) => {
            if (!menuEl) return;
            menuEl.classList.remove('open');
            if (btnEl) {
                btnEl.setAttribute('aria-expanded', 'false');
                if (returnFocus) btnEl.focus();
            }
        };

        const bindTfDropdown = (btnEl, menuEl, otherBtn, otherMenu, labelSel) => {
            if (!btnEl || !menuEl) return;
            const items = Array.from(menuEl.querySelectorAll('.cs-tf-menu-item'));
            const openMenu = (focusFirst = false) => {
                closeTfMenu(otherMenu, otherBtn, false);
                menuEl.classList.add('open');
                btnEl.setAttribute('aria-expanded', 'true');
                if (focusFirst && items[0]) items[0].focus();
            };

            btnEl.addEventListener('click', (e) => {
                e.stopPropagation();
                if (menuEl.classList.contains('open')) closeTfMenu(menuEl, btnEl, false);
                else openMenu(false);
            });

            btnEl.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    openMenu(true);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    e.stopPropagation();
                    openMenu(false);
                    if (items.length) items[items.length - 1].focus();
                } else if (e.key === 'Escape' && menuEl.classList.contains('open')) {
                    e.preventDefault();
                    closeTfMenu(menuEl, btnEl, true);
                }
            });

            items.forEach((item, idx) => {
                const selectItem = (e, fromKeyboard = false) => {
                    e.stopPropagation();
                    const tf = item.getAttribute('data-tf');
                    closeTfMenu(menuEl, btnEl, fromKeyboard);
                    clearTimeframeActiveStates();
                    btnEl.classList.add('active');
                    const lblEl = container.querySelector(labelSel);
                    if (lblEl) lblEl.textContent = item.textContent + ' ▾';
                    setTimeframe(tf);
                };
                item.addEventListener('click', (e) => selectItem(e, false));
                item.addEventListener('keydown', (e) => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        items[(idx + 1) % items.length].focus();
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        items[(idx - 1 + items.length) % items.length].focus();
                    } else if (e.key === 'Home') {
                        e.preventDefault();
                        items[0].focus();
                    } else if (e.key === 'End') {
                        e.preventDefault();
                        items[items.length - 1].focus();
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        closeTfMenu(menuEl, btnEl, true);
                    } else if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectItem(e, true);
                    } else if (e.key === 'Tab') {
                        closeTfMenu(menuEl, btnEl, false);
                    }
                });
            });
        };

        bindTfDropdown(btnMin, menuMin, btnHour, menuHour, '#label-tf-min');
        bindTfDropdown(btnHour, menuHour, btnMin, menuMin, '#label-tf-hour');

        // 전 종목 실시간 검색 (+ Enter 키로 최상단 포착 종목 즉시 이동 + 400ms 디바운스 실시간 시세 보강)
        const searchInput = container.querySelector('#cs-search-input');
        if (searchInput) {
            let isComposingSearch = false;
            searchInput.addEventListener('compositionstart', () => { isComposingSearch = true; });
            searchInput.addEventListener('compositionend', (e) => {
                isComposingSearch = false;
                state.searchQuery = e.target.value.trim().toLowerCase();
                updateStockList();
            });
            searchInput.addEventListener('input', (e) => {
                state.searchQuery = e.target.value.trim().toLowerCase();
                updateStockList();
                if (state.liveListSearchTimer) clearTimeout(state.liveListSearchTimer);
                if (state.searchQuery.length >= 1) {
                    state.liveListSearchTimer = setTimeout(() => {
                        syncScannerListLiveQuotes({ onlyVisible: true });
                    }, 420);
                } else {
                    const listContainer = document.getElementById('cs-stock-list');
                    if (listContainer) listContainer.scrollTop = 0;
                    syncScannerListLiveQuotes({ onlyVisible: true });
                }
            });
            searchInput.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' || isComposingSearch || e.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                const firstItem = container.querySelector('#cs-stock-list .cs-stock-item');
                if (firstItem) {
                    const code = firstItem.getAttribute('data-code');
                    if (code) {
                        selectStock(code);
                        searchInput.blur();
                        return;
                    }
                }
                const raw = searchInput.value.trim().toUpperCase();
                if (/^[A-Z0-9.\-]{1,10}$/.test(raw)) {
                    window.ChartScanner.selectStock(raw);
                    searchInput.blur();
                }
            });
        }

        // 스냅샷 카드 스튜디오 버튼 바인딩 (차트 로딩 완료 가드 적용)
        const snapBtn = container.querySelector('#cs-btn-snapshot');
        if (snapBtn) {
            snapBtn.addEventListener('click', () => {
                if (state.isLoadingChart || (state.loadedStockCode && state.loadedStockCode !== state.selectedStockCode)) {
                    showScannerToast('차트 로딩 완료 후 이용해 주세요.');
                    return;
                }
                if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                    window.DajavataSuite.openSnapshotModal('scanner');
                }
            });
        }

        // [P3-07] 한·미 비교 기준 선택기 바인딩
        const cmpBasisSel = container.querySelector('#cs-compare-basis-sel');
        if (cmpBasisSel) {
            cmpBasisSel.value = state.compareBasis || 'abs';
            cmpBasisSel.addEventListener('change', () => {
                state.compareBasis = cmpBasisSel.value || 'abs';
                if (state.compareSymbol) applyCompareOverlay(state.compareSymbol);
            });
        }
        // [P3-05] 모바일 한 손 하단 주기 바 & 집중 토글 바인딩
        const mobDock = container.querySelector('#cs-mobile-tf-dock');
        if (mobDock) {
            mobDock.querySelectorAll('[data-mob-tf]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tf = btn.getAttribute('data-mob-tf');
                    if (tf) setTimeframe(tf);
                    mobDock.querySelectorAll('[data-mob-tf]').forEach(b => b.classList.toggle('active', b === btn));
                });
            });
            const mobFocusBtn = mobDock.querySelector('#cs-mob-dock-focus');
            if (mobFocusBtn) {
                mobFocusBtn.addEventListener('click', () => {
                    const on = document.body.classList.toggle('cs-mobile-focus-mode');
                    mobFocusBtn.textContent = on ? '↩ 전체' : '🎯 집중';
                    const hdrFocus = document.getElementById('cs-btn-mobile-focus');
                    if (hdrFocus) hdrFocus.textContent = on ? '↩ 전체 보기' : '🎯 차트 집중';
                    if (typeof window._csChartResizeHandler === 'function') setTimeout(window._csChartResizeHandler, 80);
                });
            }
        }

        // 차트 상태 딥링크(종목+타임프레임+프리셋) 1클릭 URL 복사 버튼 바인딩
        const shareBtn = container.querySelector('#cs-btn-share-link');
        if (shareBtn) {
            shareBtn.addEventListener('click', () => {
                const code = (state.currentStock && state.currentStock.code) || state.selectedStockCode || '000660';
                const tf = state.activeTimeframe || '1D';
                const url = new URL(window.location.origin + '/');
                url.searchParams.set('view', 'scanner');
                url.searchParams.set('code', code);
                // [P1-13] 1D 포함 타임프레임 항상 명시하여 공유 링크 주기 모호성 제거
                url.searchParams.set('tf', tf || '1D');
                if (state.lastAppliedPreset) {
                    url.searchParams.set('preset', state.lastAppliedPreset);
                } else if (window.ChartQuantLab && typeof window.ChartQuantLab.getActiveKeys === 'function') {
                    const activeQl = window.ChartQuantLab.getActiveKeys();
                    if (Array.isArray(activeQl) && activeQl.length > 0) {
                        url.searchParams.set('ql', activeQl.join(','));
                    }
                }
                if (state.compareSymbol && String(state.compareSymbol).toUpperCase() !== String(code).toUpperCase()) {
                    url.searchParams.set('cmp', state.compareSymbol);
                }
                const shareUrl = url.toString();
                const markCopied = () => {
                    shareBtn.classList.add('copied');
                    shareBtn.textContent = '✅ 복사됨';
                    setTimeout(() => {
                        shareBtn.classList.remove('copied');
                        shareBtn.textContent = '🔗 링크';
                    }, 1800);
                };
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                    navigator.clipboard.writeText(shareUrl).then(markCopied).catch(() => {
                        window.prompt('차트 공유 링크를 복사하세요:', shareUrl);
                    });
                } else {
                    window.prompt('차트 공유 링크를 복사하세요:', shareUrl);
                }
            });
        }

        // [v107 / v108 M-01 + U-4] 1-Click AI 분석용 마크다운 프롬프트 복사 버튼 바인딩 (클릭: 심층 반박 / Shift+클릭: 3줄 요약)
        const aiPromptBtn = container.querySelector('#cs-btn-copy-ai-prompt');
        if (aiPromptBtn) {
            aiPromptBtn.addEventListener('click', (ev) => {
                if (state.isLoadingChart || (state.loadedStockCode && state.loadedStockCode !== state.selectedStockCode)) {
                    showScannerToast('차트 로딩 완료 후 다시 클릭해 주세요.');
                    return;
                }
                const mode = (ev && ev.shiftKey) ? 'brief' : 'deep';
                const promptText = buildAiAnalysisPrompt(mode);
                const markPromptCopied = () => {
                    aiPromptBtn.classList.add('copied');
                    aiPromptBtn.textContent = mode === 'brief' ? '⚡ 3줄 복사됨' : '✅ 복사됨';
                    showScannerToast(mode === 'brief'
                        ? '⚡ 3줄 핵심 요약 AI 프롬프트가 클립보드에 복사되었습니다.'
                        : '🤖 AI 분석용 차트·작도·지표 프롬프트가 클립보드에 복사되었습니다.');
                    setTimeout(() => {
                        aiPromptBtn.classList.remove('copied');
                        aiPromptBtn.textContent = '🤖 AI 프롬프트';
                    }, 1800);
                };
                const fallbackCopy = () => {
                    try {
                        const ta = document.createElement('textarea');
                        ta.value = promptText;
                        ta.setAttribute('readonly', '');
                        ta.style.position = 'fixed';
                        ta.style.top = '-9999px';
                        ta.style.left = '-9999px';
                        document.body.appendChild(ta);
                        ta.select();
                        const ok = document.execCommand('copy');
                        document.body.removeChild(ta);
                        if (ok) {
                            markPromptCopied();
                            return;
                        }
                    } catch (err) {}
                    window.prompt('아래 AI 분석 프롬프트를 복사하세요:', promptText);
                };
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                    navigator.clipboard.writeText(promptText).then(markPromptCopied).catch(fallbackCopy);
                } else {
                    fallbackCopy();
                }
            });
        }

        // 상대강도(RS) 종목별 스마트 비교 오버레이 바인딩 + [U-6] 인라인 자동완성 비교 팝오버
        const compareSelect = container.querySelector('#cs-compare-select');
        const compareWrap = container.querySelector('#cs-compare-select-wrap');
        const comparePop = container.querySelector('#cs-compare-custom-pop');
        const comparePopInput = container.querySelector('#cs-compare-pop-input');
        const comparePopClose = container.querySelector('#cs-compare-pop-close');
        const comparePopRecent = container.querySelector('#cs-compare-pop-recent');
        const comparePopResults = container.querySelector('#cs-compare-pop-results');

        const RECENT_COMPARES_KEY = 'dajavata_recent_compares_v1';
        const COMPARE_BENCHMARK_LIST = [
            { code: 'KOSPI', label: 'KOSPI 지수', badge: '지수' },
            { code: 'KOSDAQ', label: 'KOSDAQ 지수', badge: '지수' },
            { code: 'NASDAQ', label: 'NASDAQ 지수', badge: '지수' },
            { code: 'SP500', label: 'S&P 500 지수', badge: '지수' },
            { code: 'SOX', label: '필라델피아 반도체 (SOX)', badge: '지수' },
            { code: 'USDKRW', label: '원/달러 환율 (USDKRW)', badge: '환율' },
            { code: 'GOLD', label: '국제 금 선물 (GOLD)', badge: '원자재' }
        ];
        const readRecentCompares = () => {
            try {
                const raw = localStorage.getItem(RECENT_COMPARES_KEY);
                const arr = raw ? JSON.parse(raw) : [];
                return Array.isArray(arr) ? arr.filter(x => x && x.code).slice(0, 5) : [];
            } catch (e) { return []; }
        };
        const saveRecentCompare = (code, label) => {
            const clean = String(code || '').trim().toUpperCase();
            if (!clean) return;
            try {
                const prev = readRecentCompares().filter(x => String(x.code || '').toUpperCase() !== clean);
                prev.unshift({ code: clean, label: label || clean });
                localStorage.setItem(RECENT_COMPARES_KEY, JSON.stringify(prev.slice(0, 5)));
            } catch (e) {}
        };
        let cmpPopItems = [];
        let cmpPopActiveIdx = 0;

        const closeComparePopover = (restoreSelect = true) => {
            if (comparePop) comparePop.style.display = 'none';
            if (restoreSelect && compareSelect) {
                compareSelect.value = state.compareSymbol || '';
            }
        };

        const selectCustomCompareItem = (code, label) => {
            const clean = String(code || '').trim().toUpperCase();
            if (!clean) return;
            const curCode = String(state.selectedStockCode || '').trim().toUpperCase();
            if (clean === curCode) {
                showScannerToast('현재 보고 있는 종목과 동일한 대상은 비교할 수 없습니다.');
                closeComparePopover(true);
                return;
            }
            const finalLabel = label || clean;
            saveRecentCompare(clean, finalLabel);
            state.customCompareEntry = { code: clean, label: finalLabel };
            if (!Array.isArray(state.customCompareItems)) state.customCompareItems = [];
            state.customCompareItems = [{ code: clean, label: finalLabel }, ...state.customCompareItems.filter(c => c && c.code !== clean)].slice(0, 5);
            state.compareSymbol = clean;
            state.compareLabelMap = state.compareLabelMap || {};
            state.compareLabelMap[clean] = finalLabel;
            if (state.currentStock) {
                updateSmartCompareDropdown(state.currentStock);
            }
            if (compareSelect) compareSelect.value = clean;
            closeComparePopover(false);
            applyCompareOverlay(clean, finalLabel);
        };

        const renderComparePopRecent = () => {
            if (!comparePopRecent) return;
            const recents = readRecentCompares();
            if (!recents.length) {
                comparePopRecent.innerHTML = '';
                comparePopRecent.style.display = 'none';
                return;
            }
            comparePopRecent.style.display = 'flex';
            comparePopRecent.innerHTML = `<span class="cs-cmp-recent-lbl">최근:</span>` + recents.map(r =>
                `<button type="button" class="cs-cmp-recent-chip" data-code="${escCsHtml(r.code)}" data-label="${escCsHtml(r.label || r.code)}">${escCsHtml(r.code)}</button>`
            ).join('');
            comparePopRecent.querySelectorAll('.cs-cmp-recent-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    selectCustomCompareItem(btn.getAttribute('data-code'), btn.getAttribute('data-label'));
                });
            });
        };

        const buildComparePopoverCandidates = (rawQ) => {
            const q = String(rawQ || '').trim();
            const qLow = q.toLowerCase();
            const qUp = q.toUpperCase();
            const curCode = String(state.selectedStockCode || '').trim().toUpperCase();
            const out = [];
            const seen = new Set([curCode]);
            const pushUnique = (item) => {
                const c = String(item.code || '').trim().toUpperCase();
                if (!c || seen.has(c)) return;
                seen.add(c);
                out.push({ code: c, label: item.label || c, sub: item.sub || '', badge: item.badge || '' });
            };

            // 1. 벤치마크 지수 / 매크로
            COMPARE_BENCHMARK_LIST.forEach(b => {
                if (!q || b.code.includes(qUp) || b.label.toLowerCase().includes(qLow)) {
                    pushUnique({ code: b.code, label: b.label, sub: b.code, badge: b.badge });
                }
            });

            // 2. 국내 전 종목 풀 (4,200+)
            const krPool = (state.universeStocks && state.universeStocks.length > 0)
                ? state.universeStocks
                : ((Array.isArray(window.allStocks) && window.allStocks.length > 0) ? window.allStocks : state.stocksList);
            if (Array.isArray(krPool) && krPool.length > 0) {
                if (!q) {
                    krPool.slice(0, 6).forEach(s => {
                        if (s && s.code && s.name) {
                            pushUnique({ code: s.code, label: `${s.name} (${s.code})`, sub: resolveKrMarket(s), badge: 'KRX' });
                        }
                    });
                } else {
                    const krHits = [];
                    for (let i = 0; i < krPool.length; i++) {
                        const s = krPool[i];
                        if (!s || !s.code || !s.name) continue;
                        const cUp = String(s.code).toUpperCase();
                        const nLow = String(s.name).toLowerCase();
                        if (cUp === qUp || nLow === qLow) krHits.push({ s, rank: 0 });
                        else if (cUp.startsWith(qUp) || nLow.startsWith(qLow)) krHits.push({ s, rank: 1 });
                        else if (cUp.includes(qUp) || nLow.includes(qLow)) krHits.push({ s, rank: 2 });
                        if (krHits.length >= 40) break;
                    }
                    krHits.sort((a, b) => a.rank - b.rank || (Number(b.s.marcap || 0) - Number(a.s.marcap || 0)));
                    krHits.slice(0, 10).forEach(({ s }) => {
                        pushUnique({ code: s.code, label: `${s.name} (${s.code})`, sub: resolveKrMarket(s), badge: 'KRX' });
                    });
                }
            }

            // 3. 미국 전 종목 풀 (1,740+)
            const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
            if (Array.isArray(usPool) && usPool.length > 0) {
                if (!q) {
                    usPool.slice(0, 5).forEach(u => {
                        if (u && u.code) {
                            pushUnique({ code: u.code, label: `${u.name || u.code} (${u.code})`, sub: u.market || 'US', badge: 'US' });
                        }
                    });
                } else {
                    const usHits = [];
                    for (let i = 0; i < usPool.length; i++) {
                        const u = usPool[i];
                        if (!u || !u.code) continue;
                        const cUp = String(u.code).toUpperCase();
                        const nLow = String(u.name || '').toLowerCase();
                        if (cUp === qUp) usHits.push({ u, rank: 0 });
                        else if (cUp.startsWith(qUp) || nLow.startsWith(qLow)) usHits.push({ u, rank: 1 });
                        else if (cUp.includes(qUp) || nLow.includes(qLow)) usHits.push({ u, rank: 2 });
                        if (usHits.length >= 40) break;
                    }
                    usHits.sort((a, b) => a.rank - b.rank);
                    usHits.slice(0, 10).forEach(({ u }) => {
                        pushUnique({ code: u.code, label: `${u.name || u.code} (${u.code})`, sub: u.market || 'US', badge: 'US' });
                    });
                }
            }

            // 4. 자유 미국 티커 직접 입력 옵션
            if (q && /^[A-Z]{1,6}([.-][A-Z])?$/.test(qUp) && !seen.has(qUp)) {
                pushUnique({ code: qUp, label: `${qUp} (미국 티커 직접 비교)`, sub: 'Yahoo/US 실시간', badge: 'US 직접' });
            }
            return out.slice(0, 18);
        };

        const renderComparePopResults = (rawQ) => {
            if (!comparePopResults) return;
            cmpPopItems = buildComparePopoverCandidates(rawQ);
            cmpPopActiveIdx = 0;
            if (!cmpPopItems.length) {
                comparePopResults.innerHTML = `<div class="cs-cmp-pop-empty">일치하는 종목·지수가 없습니다.</div>`;
                return;
            }
            comparePopResults.innerHTML = cmpPopItems.map((it, idx) => `
                <button type="button" class="cs-cmp-pop-item ${idx === 0 ? 'is-active' : ''}" data-idx="${idx}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}">
                    <span class="cs-cmp-pop-item-main">
                        <span class="cs-cmp-pop-item-name">${escCsHtml(it.label)}</span>
                        <span class="cs-cmp-pop-item-sub">${escCsHtml(it.sub)}</span>
                    </span>
                    <span class="cs-cmp-pop-badge">${escCsHtml(it.badge)}</span>
                </button>
            `).join('');
            comparePopResults.querySelectorAll('.cs-cmp-pop-item').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.getAttribute('data-idx'));
                    const chosen = cmpPopItems[idx];
                    if (chosen) selectCustomCompareItem(chosen.code, chosen.label);
                });
            });
        };

        const syncComparePopHighlight = () => {
            if (!comparePopResults) return;
            const els = comparePopResults.querySelectorAll('.cs-cmp-pop-item');
            els.forEach((el, i) => {
                const on = i === cmpPopActiveIdx;
                el.classList.toggle('is-active', on);
                el.setAttribute('aria-selected', on ? 'true' : 'false');
                if (on && typeof el.scrollIntoView === 'function') {
                    el.scrollIntoView({ block: 'nearest' });
                }
            });
        };

        const openComparePopover = () => {
            if (!comparePop || !comparePopInput) return;
            const wrapRect = compareWrap ? compareWrap.getBoundingClientRect() : null;
            comparePop.classList.toggle('align-right', !!(wrapRect && wrapRect.left + 320 > window.innerWidth));
            comparePop.style.display = 'flex';
            comparePopInput.value = '';
            renderComparePopRecent();
            renderComparePopResults('');
            setTimeout(() => comparePopInput.focus(), 10);
        };

        if (comparePopInput) {
            comparePopInput.addEventListener('input', () => {
                renderComparePopResults(comparePopInput.value);
            });
            comparePopInput.addEventListener('keydown', (ev) => {
                if (ev.key === 'ArrowDown') {
                    ev.preventDefault();
                    if (cmpPopItems.length > 0) {
                        cmpPopActiveIdx = (cmpPopActiveIdx + 1) % cmpPopItems.length;
                        syncComparePopHighlight();
                    }
                } else if (ev.key === 'ArrowUp') {
                    ev.preventDefault();
                    if (cmpPopItems.length > 0) {
                        cmpPopActiveIdx = (cmpPopActiveIdx - 1 + cmpPopItems.length) % cmpPopItems.length;
                        syncComparePopHighlight();
                    }
                } else if (ev.key === 'Enter') {
                    ev.preventDefault();
                    if (cmpPopItems[cmpPopActiveIdx]) {
                        const chosen = cmpPopItems[cmpPopActiveIdx];
                        selectCustomCompareItem(chosen.code, chosen.label);
                    } else if (comparePopInput.value.trim()) {
                        const resolved = resolveCustomCompareInput(comparePopInput.value.trim());
                        if (resolved) selectCustomCompareItem(resolved.code, resolved.label);
                    }
                } else if (ev.key === 'Escape') {
                    ev.preventDefault();
                    closeComparePopover(true);
                }
            });
        }
        if (comparePopClose) {
            comparePopClose.addEventListener('click', () => closeComparePopover(true));
        }
        if (window._csComparePopOutsideHandler) {
            document.removeEventListener('mousedown', window._csComparePopOutsideHandler);
        }
        window._csComparePopOutsideHandler = (ev) => {
            if (!comparePop || comparePop.style.display === 'none') return;
            if (compareWrap && !compareWrap.contains(ev.target)) {
                closeComparePopover(true);
            }
        };
        document.addEventListener('mousedown', window._csComparePopOutsideHandler);

        if (compareSelect) {
            compareSelect.addEventListener('change', (e) => {
                const val = e.target.value || '';
                if (val === '__CUSTOM__') {
                    openComparePopover();
                    return;
                }
                closeComparePopover(false);
                state.compareSymbol = val;
                const opt = compareSelect.options[compareSelect.selectedIndex];
                const optLabel = opt ? (opt.getAttribute('data-short-label') || opt.textContent.trim()) : val;
                if (val) saveRecentCompare(val, optLabel);
                applyCompareOverlay(state.compareSymbol, optLabel);
            });
        }
    }

    // -------------------------------------------------------------
    // 10-B. 종목별 연관 피어 · 섹터 ETF · 벤치마크 지수 스마트 비교 오버레이 엔진
    // -------------------------------------------------------------
    const BENCHMARK_SET = new Set(['KOSPI', 'KOSDAQ', 'NASDAQ', 'SP500', 'DOW', 'RUT', 'SOX', 'NBI', 'WTI', 'GOLD', 'USDKRW']);
    const GENERIC_THEME_RE = /밸류업|지주사|배당|저PBR|코스피|코스닥|우량주|대형주|중소형|우선주|자사주|고배당|스팩|리츠|신규상장/i;

    const COMPARE_SECTOR_RULES = [
        {
            id: 'ent',
            re: /엔터|음원|음반|미디어|드라마|영상|영화|웹툰|콘텐츠|연예|K-POP|방송|광고|Communication Services/i,
            kr: [
                { code: '228810', label: 'TIGER 미디어컨텐츠 (ETF)' },
                { code: 'NFLX', label: '🇺🇸 넷플릭스 (NFLX)' },
                { code: 'SPOT', label: '🇺🇸 스포티파이 (SPOT)' },
                { code: 'XLC', label: '🇺🇸 미 커뮤니케이션 ETF (XLC)' }
            ],
            us: [
                { code: 'XLC', label: '🇺🇸 미 커뮤니케이션 ETF (XLC)' },
                { code: 'NFLX', label: '🇺🇸 넷플릭스 (NFLX)' },
                { code: 'SPOT', label: '🇺🇸 스포티파이 (SPOT)' },
                { code: 'DIS', label: '🇺🇸 디즈니 (DIS)' }
            ]
        },
        {
            id: 'bio',
            re: /바이오|제약|헬스|신약|항암|비만|치매|의료|임상|진단|백신|유전자|미용기기|Healthcare/i,
            kr: [
                { code: '244580', label: 'KODEX 바이오 (ETF)' },
                { code: 'NBI', label: '🇺🇸 나스닥 바이오 지수 (NBI)' },
                { code: 'XBI', label: '🇺🇸 미 바이오 ETF (XBI)' },
                { code: 'LLY', label: '🇺🇸 일라이릴리 (LLY)' }
            ],
            us: [
                { code: 'XLV', label: '🇺🇸 미 헬스케어 ETF (XLV)' },
                { code: 'NBI', label: '🇺🇸 나스닥 바이오 지수 (NBI)' },
                { code: 'XBI', label: '🇺🇸 미 바이오 ETF (XBI)' },
                { code: 'LLY', label: '🇺🇸 일라이릴리 (LLY)' }
            ]
        },
        {
            id: 'semi',
            re: /반도체|HBM|웨이퍼|파운드리|CXL|온디바이스|유리기판|소부장|메모리|칩|Semiconductor/i,
            kr: [
                { code: '091160', label: 'KODEX 반도체 (ETF)' },
                { code: 'SOX', label: '🇺🇸 필라델피아 반도체 (SOX)' },
                { code: 'NVDA', label: '🇺🇸 엔비디아 (NVDA)' },
                { code: 'TSM', label: '🇺🇸 TSMC (TSM)' }
            ],
            us: [
                { code: 'SOX', label: '🇺🇸 필라델피아 반도체 (SOX)' },
                { code: 'SMH', label: '🇺🇸 미 반도체 ETF (SMH)' },
                { code: 'NVDA', label: '🇺🇸 엔비디아 (NVDA)' },
                { code: 'TSM', label: '🇺🇸 TSMC (TSM)' }
            ]
        },
        {
            id: 'battery',
            re: /2차전지|이차전지|배터리|리튬|양극재|음극재|전해질|분리막|전고체|ESS/i,
            kr: [
                { code: '305720', label: 'KODEX 2차전지산업 (ETF)' },
                { code: 'LIT', label: '🇺🇸 리튬·배터리 ETF (LIT)' },
                { code: 'TSLA', label: '🇺🇸 테슬라 (TSLA)' }
            ],
            us: [
                { code: 'LIT', label: '🇺🇸 리튬·배터리 ETF (LIT)' },
                { code: 'TSLA', label: '🇺🇸 테슬라 (TSLA)' }
            ]
        },
        {
            id: 'auto',
            re: /자동차|전기차|자율주행|모빌리티|타이어|전장|운송장비/i,
            kr: [
                { code: '091180', label: 'KODEX 자동차 (ETF)' },
                { code: 'TSLA', label: '🇺🇸 테슬라 (TSLA)' },
                { code: 'TM', label: '🇺🇸 도요타 (TM)' }
            ],
            us: [
                { code: 'XLY', label: '🇺🇸 미 경기소비재 ETF (XLY)' },
                { code: 'TSLA', label: '🇺🇸 테슬라 (TSLA)' },
                { code: 'TM', label: '🇺🇸 도요타 (TM)' }
            ]
        },
        {
            id: 'defense',
            re: /방산|방위|우주|항공우주|위성|드론|전투기|무기|미사일|Defense|Aerospace/i,
            kr: [
                { code: '449450', label: 'PLUS K방산 (ETF)' },
                { code: 'ITA', label: '🇺🇸 미 방산·우주 ETF (ITA)' },
                { code: 'LMT', label: '🇺🇸 록히드마틴 (LMT)' }
            ],
            us: [
                { code: 'ITA', label: '🇺🇸 미 방산·우주 ETF (ITA)' },
                { code: 'LMT', label: '🇺🇸 록히드마틴 (LMT)' },
                { code: 'RTX', label: '🇺🇸 RTX (RTX)' }
            ]
        },
        {
            id: 'ship',
            re: /조선|해운|선박|LNG선|컨테이너|벌크/i,
            kr: [
                { code: '466920', label: 'SOL 조선TOP3플러스 (ETF)' },
                { code: 'XLI', label: '🇺🇸 미 산업재 ETF (XLI)' },
                { code: 'USDKRW', label: '💵 원/달러 환율 (USD/KRW)' }
            ],
            us: [
                { code: 'XLI', label: '🇺🇸 미 산업재 ETF (XLI)' },
                { code: 'WTI', label: '🛢️ WTI 원유 선물' }
            ]
        },
        {
            id: 'power',
            re: /전력|변압기|전선|원자력|원전|태양광|풍력|신재생|유틸리티|Utilities/i,
            kr: [
                { code: '487240', label: 'KODEX AI전력핵심설비 (ETF)' },
                { code: 'XLU', label: '🇺🇸 미 유틸리티 ETF (XLU)' },
                { code: 'GEV', label: '🇺🇸 GE버노바 (GEV)' }
            ],
            us: [
                { code: 'XLU', label: '🇺🇸 미 유틸리티 ETF (XLU)' },
                { code: 'GEV', label: '🇺🇸 GE버노바 (GEV)' },
                { code: 'CEG', label: '🇺🇸 컨스텔레이션 에너지 (CEG)' }
            ]
        },
        {
            id: 'game',
            re: /게임|메타버스|e스포츠|VR|AR/i,
            kr: [
                { code: '300950', label: 'TIGER K게임 (ETF)' },
                { code: 'ESPO', label: '🇺🇸 글로벌 게임 ETF (ESPO)' },
                { code: 'TTWO', label: '🇺🇸 테이크투 (TTWO)' }
            ],
            us: [
                { code: 'ESPO', label: '🇺🇸 글로벌 게임 ETF (ESPO)' },
                { code: 'TTWO', label: '🇺🇸 테이크투 (TTWO)' }
            ]
        },
        {
            id: 'finance',
            re: /금융|은행|증권|보험|카드|캐피탈|Financials/i,
            kr: [
                { code: '091170', label: 'KODEX 은행 (ETF)' },
                { code: 'XLF', label: '🇺🇸 미 금융 ETF (XLF)' },
                { code: 'JPM', label: '🇺🇸 JP모건 (JPM)' }
            ],
            us: [
                { code: 'XLF', label: '🇺🇸 미 금융 ETF (XLF)' },
                { code: 'JPM', label: '🇺🇸 JP모건 (JPM)' },
                { code: 'GS', label: '🇺🇸 골드만삭스 (GS)' }
            ]
        },
        {
            id: 'beauty',
            re: /화장품|뷰티|코스메틱|미용|스킨케어/i,
            kr: [
                { code: '228790', label: 'TIGER 화장품 (ETF)' },
                { code: 'EL', label: '🇺🇸 에스티로더 (EL)' },
                { code: 'XLP', label: '🇺🇸 미 필수소비재 ETF (XLP)' }
            ],
            us: [
                { code: 'XLP', label: '🇺🇸 미 필수소비재 ETF (XLP)' },
                { code: 'EL', label: '🇺🇸 에스티로더 (EL)' }
            ]
        },
        {
            id: 'food',
            re: /음식료|식품|라면|제과|주류|음료|수산|농업|사료|Consumer Staples/i,
            kr: [
                { code: 'XLP', label: '🇺🇸 미 필수소비재 ETF (XLP)' },
                { code: 'KO', label: '🇺🇸 코카콜라 (KO)' },
                { code: 'PEP', label: '🇺🇸 펩시코 (PEP)' }
            ],
            us: [
                { code: 'XLP', label: '🇺🇸 미 필수소비재 ETF (XLP)' },
                { code: 'WMT', label: '🇺🇸 월마트 (WMT)' },
                { code: 'COST', label: '🇺🇸 코스트코 (COST)' }
            ]
        },
        {
            id: 'travel',
            re: /여행|항공|호텔|카지노|면세|레저|관광/i,
            kr: [
                { code: '228800', label: 'TIGER 여행레저 (ETF)' },
                { code: 'JETS', label: '🇺🇸 글로벌 항공 ETF (JETS)' },
                { code: 'USDKRW', label: '💵 원/달러 환율 (USD/KRW)' }
            ],
            us: [
                { code: 'JETS', label: '🇺🇸 글로벌 항공 ETF (JETS)' },
                { code: 'BKNG', label: '🇺🇸 부킹홀딩스 (BKNG)' }
            ]
        },
        {
            id: 'energy',
            re: /정유|석유|가스|에너지|화학|석유화학|Energy/i,
            kr: [
                { code: 'XLE', label: '🇺🇸 미 에너지 ETF (XLE)' },
                { code: 'WTI', label: '🛢️ WTI 원유 선물' },
                { code: 'XOM', label: '🇺🇸 엑슨모빌 (XOM)' }
            ],
            us: [
                { code: 'XLE', label: '🇺🇸 미 에너지 ETF (XLE)' },
                { code: 'WTI', label: '🛢️ WTI 원유 선물' },
                { code: 'XOM', label: '🇺🇸 엑슨모빌 (XOM)' }
            ]
        },
        {
            id: 'materials',
            re: /철강|비철|구리|금속|광물|알루미늄|시멘트|제지|Materials/i,
            kr: [
                { code: 'XLB', label: '🇺🇸 미 소재 ETF (XLB)' },
                { code: 'GOLD', label: '🪙 국제 금 선물 (GOLD)' },
                { code: 'FCX', label: '🇺🇸 프리포트맥모란 (FCX)' }
            ],
            us: [
                { code: 'XLB', label: '🇺🇸 미 소재 ETF (XLB)' },
                { code: 'GOLD', label: '🪙 국제 금 선물 (GOLD)' }
            ]
        },
        {
            id: 'robot_ind',
            re: /로봇|기계|건설|중공업|플랜트|인프라|물류|Industrials/i,
            kr: [
                { code: 'BOTZ', label: '🇺🇸 글로벌 AI·로봇 ETF (BOTZ)' },
                { code: 'XLI', label: '🇺🇸 미 산업재 ETF (XLI)' },
                { code: 'CAT', label: '🇺🇸 캐터필러 (CAT)' }
            ],
            us: [
                { code: 'XLI', label: '🇺🇸 미 산업재 ETF (XLI)' },
                { code: 'BOTZ', label: '🇺🇸 글로벌 AI·로봇 ETF (BOTZ)' },
                { code: 'CAT', label: '🇺🇸 캐터필러 (CAT)' }
            ]
        },
        {
            id: 'retail',
            re: /유통|백화점|마트|리테일|커머스|패션|의류|Consumer Discretionary/i,
            kr: [
                { code: 'XLY', label: '🇺🇸 미 경기소비재 ETF (XLY)' },
                { code: 'AMZN', label: '🇺🇸 아마존 (AMZN)' },
                { code: 'WMT', label: '🇺🇸 월마트 (WMT)' }
            ],
            us: [
                { code: 'XLY', label: '🇺🇸 미 경기소비재 ETF (XLY)' },
                { code: 'AMZN', label: '🇺🇸 아마존 (AMZN)' }
            ]
        },
        {
            id: 'crypto',
            re: /가상화폐|비트코인|블록체인|STO|핀테크|암호화폐/i,
            kr: [
                { code: 'BTC', label: '🪙 비트코인 (BTC-USD)' },
                { code: 'COIN', label: '🇺🇸 코인베이스 (COIN)' },
                { code: 'MSTR', label: '🇺🇸 스트래티지 (MSTR)' }
            ],
            us: [
                { code: 'BTC', label: '🪙 비트코인 (BTC-USD)' },
                { code: 'COIN', label: '🇺🇸 코인베이스 (COIN)' }
            ]
        },
        {
            id: 'it_ai',
            re: /인터넷|플랫폼|소프트웨어|클라우드|보안|AI|인공지능|챗봇|IT|통신|5G|Technology/i,
            kr: [
                { code: 'XLK', label: '🇺🇸 미 테크 ETF (XLK)' },
                { code: 'IGV', label: '🇺🇸 미 소프트웨어 ETF (IGV)' },
                { code: 'MSFT', label: '🇺🇸 마이크로소프트 (MSFT)' },
                { code: 'META', label: '🇺🇸 메타 (META)' }
            ],
            us: [
                { code: 'XLK', label: '🇺🇸 미 테크 ETF (XLK)' },
                { code: 'IGV', label: '🇺🇸 미 소프트웨어 ETF (IGV)' },
                { code: 'QQQ', label: '🇺🇸 나스닥100 ETF (QQQ)' }
            ]
        }
    ];

    let _compareThemeDetailsPromise = null;
    async function ensureCompareThemeStore() {
        if (window.globalThemeDetailsStore && Object.keys(window.globalThemeDetailsStore).length > 10) {
            return window.globalThemeDetailsStore;
        }
        if (!_compareThemeDetailsPromise) {
            _compareThemeDetailsPromise = (async () => {
                const cb = Math.floor(Date.now() / 300000);
                const urls = [
                    `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/theme_details.json?t=${cb}`,
                    `data/theme_details.json?t=${cb}`,
                    `/data/theme_details.json?t=${cb}`
                ];
                for (const u of urls) {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), 4000);
                    try {
                        const r = await fetch(u, { cache: 'no-cache', signal: ctrl.signal });
                        if (r.ok) {
                            const d = await r.json();
                            if (d && Object.keys(d).length > 10) {
                                window.globalThemeDetailsStore = d;
                                return d;
                            }
                        }
                    } catch (e) {
                    } finally {
                        clearTimeout(tid);
                    }
                }
                return null;
            })();
        }
        return _compareThemeDetailsPromise;
    }

    function resolveCustomCompareInput(rawInput) {
        const q = String(rawInput || '').trim();
        if (!q) return null;
        const qUp = q.toUpperCase();
        if (BENCHMARK_SET.has(qUp) || qUp.startsWith('^')) {
            return { code: qUp, label: qUp };
        }
        if (/^\d{6}$/.test(qUp)) {
            const pool = (Array.isArray(window.allStocks) && window.allStocks.length) ? window.allStocks : (state.universeStocks || []);
            const found = pool.find(s => s && String(s.code).toUpperCase() === qUp);
            return { code: qUp, label: found ? `${found.name} (${qUp})` : qUp };
        }
        // 국내 종목명 검색 (정확 일치 우선, 부분 일치 폴백)
        const krPools = [
            ...(Array.isArray(window.allStocks) ? window.allStocks : []),
            ...(Array.isArray(state.universeStocks) ? state.universeStocks : []),
            ...(Array.isArray(state.stocksList) ? state.stocksList : [])
        ];
        const exactKr = krPools.find(s => s && s.name && String(s.name).trim().toLowerCase() === q.toLowerCase());
        if (exactKr) return { code: String(exactKr.code).toUpperCase(), label: `${exactKr.name} (${exactKr.code})` };
        const partKr = krPools.find(s => s && s.name && String(s.name).toLowerCase().includes(q.toLowerCase()));
        if (partKr) return { code: String(partKr.code).toUpperCase(), label: `${partKr.name} (${partKr.code})` };

        // 미국 티커 또는 영문 기업명 검색
        const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
        const foundUs = usPool.find(u => u && (String(u.code).toUpperCase() === qUp || String(u.name || '').toLowerCase().includes(q.toLowerCase())));
        if (foundUs) return { code: String(foundUs.code).toUpperCase(), label: `${foundUs.name} (${foundUs.code})` };
        if (/^[A-Z]{1,6}([.-][A-Z])?$/.test(qUp)) {
            return { code: qUp, label: qUp };
        }
        return null;
    }

    function buildSmartCompareGroups(stock) {
        const cleanCode = String(stock.code || '').trim().toUpperCase();
        const isUs = isOverseasStock(cleanCode, stock.market);
        const trees = (window.MainHome && typeof window.MainHome.getSectorTrees === 'function')
            ? window.MainHome.getSectorTrees()
            : { kr: [], us: [] };

        const peers = [];
        const usedCodes = new Set([cleanCode]);
        let primaryGroupLabel = '';
        let matchTextParts = [String(stock.name || ''), String(stock.theme || '')];

        if (!isUs) {
            // 1-A. KR_SECTOR_TREE (18개 핵심 업종)에서 본업 탐지 + theme_details.json에서 본업 키워드와 일치하는 세부 테마(예: 게임·엔터 중 '엔터테인먼트') 최우선 매칭
            let primarySecMatch = null;
            if (Array.isArray(trees.kr)) {
                primarySecMatch = trees.kr.find(sec => (sec.stocks || []).some(st => String(st.code).toUpperCase() === cleanCode));
            }
            const td = window.globalThemeDetailsStore;
            const matchedThemes = [];
            if (td && typeof td === 'object') {
                const secTokens = primarySecMatch
                    ? primarySecMatch.sector.split(/[·\s,/]+/).filter(w => w.length >= 2)
                    : [];
                Object.entries(td).forEach(([tName, arr]) => {
                    if (!Array.isArray(arr) || arr.length < 2) return;
                    if (arr.some(s => s && String(s.code).toUpperCase() === cleanCode)) {
                        const isGeneric = GENERIC_THEME_RE.test(tName);
                        const alignedWithSector = secTokens.length > 0 && secTokens.some(tok => tName.includes(tok));
                        const specificity = (isGeneric ? 1000 : 0) + (alignedWithSector ? -200 : 0) + Math.abs(arr.length - 14);
                        matchedThemes.push({ tName, arr, alignedWithSector, specificity });
                    }
                });
                matchedThemes.sort((a, b) => a.specificity - b.specificity);
            }

            // 본업과 일치하는 세부 테마가 있으면(예: 하이브 -> '엔터테인먼트') 그 세부 테마 대장주를 1순위로!
            if (matchedThemes.length > 0 && matchedThemes[0].alignedWithSector) {
                primaryGroupLabel = matchedThemes[0].tName;
                matchTextParts.unshift(matchedThemes[0].tName);
                const sortedSub = [...matchedThemes[0].arr]
                    .filter(s => s && s.code && !usedCodes.has(String(s.code).toUpperCase()))
                    .sort((a, b) => (Number(b.marcap || 0) - Number(a.marcap || 0)) || (Number(b.day1 || 0) - Number(a.day1 || 0)));
                for (const p of sortedSub.slice(0, 3)) {
                    const pc = String(p.code).toUpperCase();
                    if (usedCodes.has(pc)) continue;
                    usedCodes.add(pc);
                    peers.push({ code: pc, shortLabel: p.name, label: `🔥 ${p.name} (${pc})` });
                }
            }

            // KR_SECTOR_TREE 본업 대장주로 채움 (예: 현대차 -> 기아/현대모비스, 알테오젠 -> 삼성바이오/셀트리온)
            if (primarySecMatch) {
                if (!primaryGroupLabel) primaryGroupLabel = primarySecMatch.sector;
                matchTextParts.push(primarySecMatch.sector);
                const sortedSec = [...(primarySecMatch.stocks || [])]
                    .filter(st => st && st.code && !usedCodes.has(String(st.code).toUpperCase()))
                    .sort((a, b) => Number(b.weight || 0) - Number(a.weight || 0));
                for (const st of sortedSec) {
                    if (peers.length >= 4) break;
                    const pc = String(st.code).toUpperCase();
                    usedCodes.add(pc);
                    peers.push({ code: pc, shortLabel: st.name, label: `🔥 ${st.name} (${pc})` });
                }
            }

            // 아직 4개 미만이면(218종목 외 중소형주 포함) theme_details.json 일반 테마 피어로 보강
            if (peers.length < 4 && matchedThemes.length > 0) {
                if (!primaryGroupLabel) primaryGroupLabel = matchedThemes[0].tName;
                matchedThemes.slice(0, 2).forEach(mt => matchTextParts.push(mt.tName));
                for (const mt of matchedThemes.slice(0, 2)) {
                    const sortedPeers = [...mt.arr]
                        .filter(s => s && s.code && !usedCodes.has(String(s.code).toUpperCase()))
                        .sort((a, b) => (Number(b.marcap || 0) - Number(a.marcap || 0)) || (Number(b.day1 || 0) - Number(a.day1 || 0)));
                    for (const p of sortedPeers) {
                        if (peers.length >= 4) break;
                        const pc = String(p.code).toUpperCase();
                        if (usedCodes.has(pc)) continue;
                        usedCodes.add(pc);
                        peers.push({ code: pc, shortLabel: p.name, label: `🔥 ${p.name} (${pc})` });
                    }
                    if (peers.length >= 4) break;
                }
            }
        } else {
            // 미국 주식: US_SECTOR_TREE (10대 섹터 198종목)에서 같은 섹터 동종 피어 추출
            if (Array.isArray(trees.us)) {
                const secMatch = trees.us.find(sec => (sec.stocks || []).some(st => String(st.code).toUpperCase() === cleanCode));
                if (secMatch) {
                    primaryGroupLabel = secMatch.sector;
                    matchTextParts.push(secMatch.sector);
                    const sortedSec = [...(secMatch.stocks || [])]
                        .filter(st => st && st.code && !usedCodes.has(String(st.code).toUpperCase()))
                        .sort((a, b) => Number(b.weight || 0) - Number(a.weight || 0));
                    for (const st of sortedSec.slice(0, 4)) {
                        const pc = String(st.code).toUpperCase();
                        usedCodes.add(pc);
                        const nm = st.fullName || st.name || pc;
                        peers.push({ code: pc, shortLabel: nm, label: `🔥 ${nm} (${pc})` });
                    }
                }
            }
        }

        // 2. 관련 섹터 ETF · 글로벌 대표 피어 매칭 (본업 primaryGroupLabel 최우선 매칭 -> 전체 키워드 폴백)
        const sectorItems = [];
        const matchedRule = (primaryGroupLabel && COMPARE_SECTOR_RULES.find(r => r.re.test(primaryGroupLabel)))
            || COMPARE_SECTOR_RULES.find(r => r.re.test(matchTextParts.join(' ')));
        if (matchedRule) {
            const list = isUs ? matchedRule.us : matchedRule.kr;
            for (const it of list) {
                if (usedCodes.has(it.code)) continue;
                usedCodes.add(it.code);
                sectorItems.push({ code: it.code, shortLabel: it.label.replace(/^[^\w가-힣]+\s*/, ''), label: `📡 ${it.label}` });
                if (sectorItems.length >= 4) break;
            }
        }

        // 3. 기본 시장 벤치마크 지수 (현재 종목의 소속 시장 최우선)
        const resolvedKrMkt = !isUs ? resolveKrMarket(stock) : '';
        const isKosdaq = !isUs && resolvedKrMkt === 'KOSDAQ';
        const benchmarks = isUs
            ? [
                { code: 'NASDAQ', shortLabel: 'NASDAQ 지수', label: '🇺🇸 NASDAQ 지수' },
                { code: 'SP500', shortLabel: 'S&P 500', label: '🇺🇸 S&P 500 지수' },
                { code: 'DOW', shortLabel: '다우존스(DOW)', label: '🇺🇸 다우존스 산업 (DOW)' },
                { code: 'RUT', shortLabel: '러셀 2000', label: '🇺🇸 러셀 2000 (RUT)' }
            ]
            : (isKosdaq
                ? [
                    { code: 'KOSDAQ', shortLabel: 'KOSDAQ 지수', label: '🇰🇷 KOSDAQ 지수 (소속시장)' },
                    { code: 'KOSPI', shortLabel: 'KOSPI 지수', label: '🇰🇷 KOSPI 지수' },
                    { code: 'NASDAQ', shortLabel: 'NASDAQ 지수', label: '🇺🇸 NASDAQ 지수' },
                    { code: 'SP500', shortLabel: 'S&P 500', label: '🇺🇸 S&P 500 지수' }
                ]
                : [
                    { code: 'KOSPI', shortLabel: 'KOSPI 지수', label: '🇰🇷 KOSPI 지수 (소속시장)' },
                    { code: 'KOSDAQ', shortLabel: 'KOSDAQ 지수', label: '🇰🇷 KOSDAQ 지수' },
                    { code: 'SP500', shortLabel: 'S&P 500', label: '🇺🇸 S&P 500 지수' },
                    { code: 'NASDAQ', shortLabel: 'NASDAQ 지수', label: '🇺🇸 NASDAQ 지수' }
                ]);

        return {
            primaryGroupLabel: primaryGroupLabel || (isUs ? '동종 섹터 대장주' : '연관 테마 대장주'),
            peers,
            sectorItems,
            benchmarks: benchmarks.filter(b => !usedCodes.has(b.code))
        };
    }

    function updateSmartCompareDropdown(stock) {
        const sel = document.getElementById('cs-compare-select');
        if (!sel || !stock) return;

        const cleanCode = String(stock.code || '').trim().toUpperCase();
        const groups = buildSmartCompareGroups(stock);
        state.compareLabelMap = state.compareLabelMap || {};

        const escAttr = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const makeOpt = (it) => {
            state.compareLabelMap[it.code] = it.shortLabel || it.label;
            return `<option value="${escAttr(it.code)}" data-short-label="${escAttr(it.shortLabel || it.label)}">${escAttr(it.label)}</option>`;
        };

        let html = `<option value="">📊 비교 오버레이 (OFF)</option>`;

        if (groups.peers.length > 0) {
            html += `<optgroup label="🔥 ${escAttr(groups.primaryGroupLabel)} · 동종 대장주">${groups.peers.map(makeOpt).join('')}</optgroup>`;
        }
        if (groups.sectorItems.length > 0) {
            html += `<optgroup label="📡 관련 섹터 ETF · 글로벌 피어">${groups.sectorItems.map(makeOpt).join('')}</optgroup>`;
        }
        html += `<optgroup label="📊 기본 시장 벤치마크 지수">${groups.benchmarks.map(makeOpt).join('')}</optgroup>`;

        // 사용자가 직접 입력하거나 딥링크(?cmp=)로 지정한 커스텀 비교 종목 유지 노출
        const customList = [];
        const seenCustom = new Set();
        if (state.customCompareEntry && state.customCompareEntry.code && state.customCompareEntry.code !== cleanCode) {
            seenCustom.add(state.customCompareEntry.code);
            customList.push(state.customCompareEntry);
        }
        if (Array.isArray(state.customCompareItems)) {
            state.customCompareItems.forEach(ci => {
                if (ci && ci.code && ci.code !== cleanCode && !seenCustom.has(ci.code)) {
                    seenCustom.add(ci.code);
                    customList.push(ci);
                }
            });
        }
        if (customList.length > 0) {
            html += `<optgroup label="⭐ 직접 지정 비교 대상">${customList.map(cc => {
                state.compareLabelMap[cc.code] = cc.label || cc.code;
                return `<option value="${escAttr(cc.code)}" data-short-label="${escAttr(cc.label || cc.code)}">⭐ ${escAttr(cc.label || cc.code)}</option>`;
            }).join('')}</optgroup>`;
        }
        html += `<optgroup label="🔍 커스텀 비교"><option value="__CUSTOM__">🔍 직접 종목명/티커 입력 비교...</option></optgroup>`;

        sel.innerHTML = html;

        // 종목 전환 시 지능형 비교 유지/정리:
        // 1) 자기 자신과 비교 중이면 자동 해제
        // 2) 벤치마크 지수나 새 종목 목록에 존재하는 심볼이면 유지, 완전히 무관한 타 업종 개별주면 깔끔히 해제
        const curSym = String(state.compareSymbol || '').trim().toUpperCase();
        if (!curSym || curSym === cleanCode) {
            state.compareSymbol = '';
            sel.value = '';
        } else {
            const hasOpt = Array.from(sel.options).some(o => o.value === curSym);
            if (hasOpt) {
                sel.value = curSym;
            } else if (BENCHMARK_SET.has(curSym)) {
                sel.value = curSym;
            } else {
                state.compareSymbol = '';
                sel.value = '';
            }
        }
    }

    function calcPearsonCorrelation(matched) {
        if (!matched || matched.length < 6) return null;
        const rx = [];
        const ry = [];
        for (let i = 1; i < matched.length; i++) {
            const p0 = matched[i - 1].stockClose;
            const p1 = matched[i].stockClose;
            const c0 = matched[i - 1].compClose;
            const c1 = matched[i].compClose;
            if (p0 > 0 && c0 > 0) {
                rx.push((p1 - p0) / p0);
                ry.push((c1 - c0) / c0);
            }
        }
        const n = rx.length;
        if (n < 5) return null;
        const meanX = rx.reduce((a, b) => a + b, 0) / n;
        const meanY = ry.reduce((a, b) => a + b, 0) / n;
        let num = 0, dx2 = 0, dy2 = 0;
        for (let i = 0; i < n; i++) {
            const dx = rx[i] - meanX;
            const dy = ry[i] - meanY;
            num += dx * dy;
            dx2 += dx * dx;
            dy2 += dy * dy;
        }
        const denom = Math.sqrt(dx2 * dy2);
        if (denom <= 1e-12) return null;
        return Math.max(-1, Math.min(1, num / denom));
    }

    function lookupFundamentalSnapshot(code) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean || BENCHMARK_SET.has(clean)) return null;
        const isUs = isOverseasStock(clean);
        if (!isUs) {
            const krPools = [
                ...(Array.isArray(window.allStocks) ? window.allStocks : []),
                ...(Array.isArray(state.universeStocks) ? state.universeStocks : [])
            ];
            const f = krPools.find(s => s && String(s.code).toUpperCase() === clean);
            if (f) {
                return {
                    code: clean,
                    name: f.name || clean,
                    isUs: false,
                    price: Number(f.current_price || 0),
                    day1: f.day1 != null ? Number(f.day1) : null,
                    marcapText: f.marcap ? `${(Number(f.marcap) / 1e12).toFixed(1)}조` : '-',
                    per: Number(f.PER || 0) > 0 ? Number(f.PER).toFixed(1) : '-',
                    pbr: Number(f.PBR || 0) > 0 ? Number(f.PBR).toFixed(2) : '-',
                    high52: f.high52 != null ? `${Number(f.high52).toFixed(1)}%` : '-'
                };
            }
        } else {
            const trees = (window.MainHome && typeof window.MainHome.getSectorTrees === 'function') ? window.MainHome.getSectorTrees() : { us: [] };
            let usMeta = null;
            (trees.us || []).forEach(sec => (sec.stocks || []).forEach(st => {
                if (String(st.code).toUpperCase() === clean) usMeta = st;
            }));
            const usFound = (state.overseasUniverse || []).find(u => u && String(u.code).toUpperCase() === clean);
            if (usMeta || usFound) {
                const capB = (usMeta && usMeta.marcapB) || 0;
                return {
                    code: clean,
                    name: (usMeta && (usMeta.fullName || usMeta.name)) || (usFound && usFound.name) || clean,
                    isUs: true,
                    price: Number((usMeta && usMeta.price) || (usFound && usFound.price) || 0),
                    day1: (usMeta && usMeta.chg != null) ? Number(usMeta.chg) : ((usFound && usFound.changeRate != null) ? Number(usFound.changeRate) : null),
                    marcapText: capB >= 1000 ? `$${(capB / 1000).toFixed(2)}T` : (capB > 0 ? `$${Math.round(capB)}B` : '-'),
                    per: '-',
                    pbr: '-',
                    high52: '-'
                };
            }
        }
        return null;
    }

    function renderCompareDuelBar(compareSym, niceLabel, stockRet, compRet, alpha, corr, compareMeta = null) {
        const bar = document.getElementById('cs-compare-duel-bar');
        if (!bar) return;
        const curStock = state.currentStock;
        if (!compareSym || !curStock) {
            bar.style.display = 'none';
            return;
        }
        const aMeta = lookupFundamentalSnapshot(curStock.code) || {
            code: curStock.code,
            name: curStock.name,
            isUs: isOverseasStock(curStock.code, curStock.market),
            price: Number(curStock.price || 0),
            day1: curStock.dailyChangeRate != null ? Number(curStock.dailyChangeRate) : Number(curStock.changeRate || 0),
            marcapText: curStock.tradeAmount || '-',
            per: '-',
            pbr: '-',
            high52: '-'
        };
        const bMeta = lookupFundamentalSnapshot(compareSym);
        const escH = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const fmtPx = (m) => m.price > 0 ? (m.isUs ? `$${m.price.toFixed(2)}` : `${Math.round(m.price).toLocaleString()}원`) : '-';
        const fmtRet = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
        const aWinRet = stockRet >= compRet;
        const corrStr = corr !== null ? `r = ${corr.toFixed(2)}` : '-';
        const corrDesc = corr === null ? '' : (corr >= 0.7 ? '강한 동조화' : (corr >= 0.35 ? '부분 동조화' : '독자 행보(디커플링)'));

        const sampleInfoHtml = compareMeta
            ? `<span>표본: <b class="cs-duel-a">${compareMeta.matchedCount}/${compareMeta.baseCount}봉</b>${compareMeta.periodSpan ? ` <span class="cs-duel-desc">(${escH(compareMeta.periodSpan)}${compareMeta.maxLagLabel ? ` · 최대시차 ${escH(compareMeta.maxLagLabel)}` : ''})</span>` : ''}</span>`
            : '';

        bar.style.display = 'block';
        bar.innerHTML = `
            <div class="cs-duel-row">
                <div class="cs-duel-names">
                    <span class="cs-duel-pill">⚔️ 1:1 비교</span>
                    <strong class="cs-duel-a">${escH(aMeta.name)}</strong>
                    <span class="cs-duel-vs">vs</span>
                    <strong class="cs-duel-b">${escH(bMeta ? bMeta.name : niceLabel)}</strong>
                </div>
                <div class="cs-duel-metrics">
                    <span>기간수익률: <b class="${aWinRet ? 'cs-duel-up' : 'cs-duel-muted'}">${fmtRet(stockRet)}</b> vs <b class="${!aWinRet ? 'cs-duel-b' : 'cs-duel-muted'}">${fmtRet(compRet)}</b></span>
                    <span>RS Alpha: <b class="${alpha >= 0 ? 'cs-duel-up' : 'cs-duel-dn'}">${alpha >= 0 ? '+' : ''}${alpha.toFixed(1)}%p</b></span>
                    <span>동조화: <b class="cs-duel-cyan">${corrStr}</b>${corrDesc ? ` <span class="cs-duel-desc">(${corrDesc})</span>` : ''}</span>
                    ${sampleInfoHtml}
                    ${bMeta ? `
                        <span>시총: <b class="cs-duel-a">${escH(aMeta.marcapText)}</b> vs <b class="cs-duel-b">${escH(bMeta.marcapText)}</b></span>
                        ${(aMeta.per !== '-' || bMeta.per !== '-') ? `<span>PER: <b class="cs-duel-a">${escH(aMeta.per)}</b> vs <b class="cs-duel-b">${escH(bMeta.per)}</b></span>` : ''}
                        ${(aMeta.pbr !== '-' || bMeta.pbr !== '-') ? `<span>PBR: <b class="cs-duel-a">${escH(aMeta.pbr)}</b> vs <b class="cs-duel-b">${escH(bMeta.pbr)}</b></span>` : ''}
                    ` : `<span>현재가: <b class="cs-duel-a">${fmtPx(aMeta)}</b></span>`}
                </div>
            </div>
        `;
    }

    let compareReqSeq = 0;
    async function applyCompareOverlay(compareSym, displayLabel = '') {
        const myCompareSeq = ++compareReqSeq;
        const badge = document.getElementById('cs-compare-alpha-badge');
        const duelBar = document.getElementById('cs-compare-duel-bar');
        if (state.compareSeries && state.chartInstance) {
            try { state.chartInstance.removeSeries(state.compareSeries); } catch (e) { }
            state.compareSeries = null;
        }
        state.lastCompareAlpha = null;
        state.lastCompareLabel = '';
        if (!compareSym || !state.chartInstance || !state.currentCandles || state.currentCandles.length < 5) {
            if (badge) badge.style.display = 'none';
            if (duelBar) duelBar.style.display = 'none';
            renderDevilsAdvocateCard(state.currentStock);
            return;
        }
        // 자기 자신과 비교 방지 (종목 전환 레이스 컨디션 차단)
        const curCodeNorm = String((state.currentStock && state.currentStock.code) || state.selectedStockCode || '').trim().toUpperCase();
        if (String(compareSym).trim().toUpperCase() === curCodeNorm) {
            state.compareSymbol = '';
            const cmpSelEl = document.getElementById('cs-compare-select');
            if (cmpSelEl) cmpSelEl.value = '';
            if (badge) badge.style.display = 'none';
            if (duelBar) duelBar.style.display = 'none';
            renderDevilsAdvocateCard(state.currentStock);
            return;
        }

        const niceLabel = displayLabel || (state.compareLabelMap && state.compareLabelMap[compareSym]) || compareSym;
        const apiHost = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
            ? 'http://localhost:8001'
            : 'https://dajavata-backend.onrender.com';
        const tf = state.activeTimeframe || '1D';
        const ptMap = { '1D': 'dayCandle', '1W': 'weekCandle', '1M': 'monthCandle', '1Y': 'yearCandle', '1h': '60m' };
        const periodType = ptMap[tf] || ((tf.endsWith('m') || tf.endsWith('h')) ? tf : 'dayCandle');
        const isCompareOverseas = isOverseasStock(compareSym);

        try {
            if (badge) {
                badge.style.display = 'inline-block';
                badge.className = 'cs-compare-alpha-badge is-loading';
                badge.style.background = '';
                badge.style.color = '';
                badge.textContent = `⏳ ${niceLabel} 비교 로딩 중...`;
            }
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 16000);
            const res = await fetch(`${apiHost}/api/chart/${encodeURIComponent(compareSym)}?periodType=${periodType}`, { signal: ctrl.signal });
            clearTimeout(tid);
            if (myCompareSeq !== compareReqSeq) return;
            if (!res.ok) {
                if (badge) badge.textContent = `${niceLabel} 비교 조회 실패`;
                return;
            }
            const data = await res.json();
            if (myCompareSeq !== compareReqSeq) return;
            const raw = data.priceInfos || [];
            if (raw.length < 5) {
                if (badge) {
                    badge.style.display = 'inline-block';
                    badge.className = 'cs-compare-alpha-badge is-warn';
                    badge.style.background = '';
                    badge.style.color = '';
                    badge.title = `${niceLabel} 비교 원본 봉 수(${raw.length}봉)가 최소 기준(5봉) 미만입니다. 다른 종목을 선택하거나 다시 시도하세요.`;
                    badge.textContent = `${niceLabel} 비교 봉 부족 (${raw.length}/5봉)`;
                }
                if (duelBar) duelBar.style.display = 'none';
                return;
            }

            const isIntraTf = tf.endsWith('m') || tf.endsWith('h');
            const tfMinutes = isIntraTf ? (tf.endsWith('h') ? (parseInt(tf, 10) || 1) * 60 : (parseInt(tf, 10) || 15)) : 1440;
            const compByDate = new Map();
            const compByExactTs = new Map();
            const compPointsTs = [];
            raw.forEach(it => {
                const rawDt = String(it.localDate || it.localDateTime || '');
                const closeVal = Number(it.closePrice || it.close || 0);
                if (rawDt.length >= 8 && closeVal > 0) {
                    const y = Number(rawDt.slice(0, 4));
                    const mo = Number(rawDt.slice(4, 6)) - 1;
                    const d = Number(rawDt.slice(6, 8));
                    if (isIntraTf && rawDt.length >= 12) {
                        const hh = Number(rawDt.slice(8, 10));
                        const mm = Number(rawDt.slice(10, 12));
                        const tsSec = Math.floor(Date.UTC(y, mo, d, hh, mm) / 1000) - (isCompareOverseas ? 0 : 9 * 3600);
                        compPointsTs.push({ ts: tsSec, close: closeVal });
                        compByExactTs.set(tsSec, closeVal);
                        compByDate.set(`${rawDt.slice(0, 4)}-${rawDt.slice(4, 6)}-${rawDt.slice(6, 8)} ${rawDt.slice(8, 10)}:${rawDt.slice(10, 12)}`, closeVal);
                    } else {
                        const key = `${rawDt.slice(0, 4)}-${rawDt.slice(4, 6)}-${rawDt.slice(6, 8)}`;
                        const tsSec = Math.floor(Date.UTC(y, mo, d) / 1000);
                        compByDate.set(key, closeVal);
                        compByExactTs.set(tsSec, closeVal);
                        compPointsTs.push({ ts: tsSec, close: closeVal });
                    }
                }
            });
            compPointsTs.sort((a, b) => a.ts - b.ts);

            // 미래 봉 참조 원천 차단(pt.ts <= targetTs) + 동일 비교 봉 중복 사용 차단 (#07)
            const baseCandles = state.currentCandles;
            const matched = [];
            const usedCompTs = new Set();
            let maxLagSec = 0;
            const maxTolSec = isIntraTf ? (tfMinutes * 60) : (tf === '1W' ? 86400 * 6 : ((tf === '1M' || tf === '1Y') ? 86400 * 3 : 0));
            let compIdx = 0;
            for (const c of baseCandles) {
                let cv = null;
                let matchedTs = null;
                let lagSec = 0;
                const targetTs = typeof c.time === 'number'
                    ? Number(c.time)
                    : Math.floor(new Date(String(c.time).slice(0, 10) + 'T00:00:00Z').getTime() / 1000);

                // 1순위: 정확히 같은 봉/날짜 교집합
                if (!isIntraTf && typeof c.time === 'string') {
                    const exactDay = compByDate.get(c.time.slice(0, 10));
                    if (exactDay > 0 && !usedCompTs.has(targetTs)) {
                        cv = exactDay;
                        matchedTs = targetTs;
                        lagSec = 0;
                    }
                } else if (compByExactTs.has(targetTs) && !usedCompTs.has(targetTs)) {
                    cv = compByExactTs.get(targetTs);
                    matchedTs = targetTs;
                    lagSec = 0;
                }

                // 2순위: 허용 시차 내 직전 과거 봉만 허용 (미래 봉 pt.ts > targetTs 절대 배제)
                if (cv == null && maxTolSec > 0 && compPointsTs.length > 0) {
                    while (compIdx + 1 < compPointsTs.length && compPointsTs[compIdx + 1].ts <= targetTs) {
                        compIdx++;
                    }
                    const cand = compPointsTs[compIdx];
                    if (cand && cand.ts <= targetTs) {
                        const lag = targetTs - cand.ts;
                        if (lag >= 0 && lag <= maxTolSec && cand.close > 0 && !usedCompTs.has(cand.ts)) {
                            cv = cand.close;
                            matchedTs = cand.ts;
                            lagSec = lag;
                        }
                    }
                }

                if (cv && cv > 0 && matchedTs !== null) {
                    usedCompTs.add(matchedTs);
                    if (lagSec > maxLagSec) maxLagSec = lagSec;
                    matched.push({ time: c.time, stockClose: c.close, compClose: cv });
                }
            }
            if (matched.length < 3) {
                if (badge) {
                    badge.style.display = 'inline-block';
                    badge.style.background = 'rgba(148,163,184,0.18)';
                    badge.style.color = '#cbd5e1';
                    badge.textContent = `${niceLabel} 공통 봉 부족 (${matched.length}/${baseCandles.length}봉)`;
                }
                if (duelBar) duelBar.style.display = 'none';
                return;
            }

            // [P3-07] 비교 기준 확장: abs(절대시간 첫 봉 기준), prev_close(직전 종가 정렬), daily_norm(일간 누적수익률 정렬)
            const cmpBasis = state.compareBasis || 'abs';
            const anchorIdx = (cmpBasis === 'prev_close' && matched.length >= 2) ? (matched.length - 2) : 0;
            const firstStock = matched[anchorIdx].stockClose;
            const firstComp = matched[anchorIdx].compClose;
            const scaledPoints = matched.map(m => ({
                time: m.time,
                value: Number((firstStock * (m.compClose / firstComp)).toFixed(2))
            }));

            // [P1-08] 지연 응답 시 최신 시퀀스 및 차트 인스턴스 재검증
            if (myCompareSeq !== compareReqSeq || !state.chartInstance || !state.currentCandles || state.currentCandles.length < 5) return;

            state.compareSeries = state.chartInstance.addLineSeries({
                color: '#fbbf24',
                lineWidth: 2,
                lineStyle: 2,
                title: `비교: ${niceLabel}`,
                priceLineVisible: false,
                lastValueVisible: true
            });
            state.compareSeriesData = scaledPoints.slice();
            state.compareSeries.setData(scaledPoints);

            const lastM = matched[matched.length - 1];
            const stockRet = ((lastM.stockClose / firstStock) - 1) * 100;
            const compRet = ((lastM.compClose / firstComp) - 1) * 100;
            const alpha = stockRet - compRet;
            const corr = calcPearsonCorrelation(matched);
            const corrText = corr !== null ? ` · 상관 ${corr.toFixed(2)}` : '';
            const corrTip = corr !== null ? ` · 수익률 동조화 상관계수 r=${corr.toFixed(2)}` : '';
            const fmtSpanPt = (t) => typeof t === 'number' ? formatLastBarKst(t).replace(' KST', '') : String(t).slice(0, 10);
            const periodSpan = `${fmtSpanPt(matched[0].time)}~${fmtSpanPt(lastM.time)}`;
            const maxLagLabel = maxLagSec === 0 ? '0분(정확 일치)' : (maxLagSec >= 86400 ? `${Math.round(maxLagSec / 86400)}일` : `${Math.round(maxLagSec / 60)}분`);
            const basisTag = cmpBasis === 'prev_close' ? ' [직전종가]' : (cmpBasis === 'daily_norm' ? ' [일간정규화]' : '');
            if (badge) {
                badge.style.display = 'inline-block';
                badge.className = `cs-compare-alpha-badge ${alpha >= 0 ? 'is-up' : 'is-down'}`;
                badge.style.background = '';
                badge.style.color = '';
                badge.title = `기간 수익률${basisTag}: 현재종목 ${stockRet >= 0 ? '+' : ''}${stockRet.toFixed(1)}% vs ${niceLabel} ${compRet >= 0 ? '+' : ''}${compRet.toFixed(1)}%${corrTip} · 공통 표본 ${matched.length}/${baseCandles.length}봉 · 최대시차 ${maxLagLabel}`;
                badge.textContent = `RS Alpha ${alpha >= 0 ? '+' : ''}${alpha.toFixed(1)}%p${corrText}${basisTag}`;
            }
            state.lastCompareAlpha = Number.isFinite(alpha) ? alpha : null;
            state.lastCompareLabel = niceLabel;
            renderCompareDuelBar(compareSym, niceLabel, stockRet, compRet, alpha, corr, {
                matchedCount: matched.length,
                baseCount: baseCandles.length,
                periodSpan,
                maxLagLabel
            });
            renderDevilsAdvocateCard(state.currentStock);
        } catch (e) {
            // [P1-08] 구요청 취소/오류가 신규 비교 오버레이 배지를 덮어쓰지 않도록 시퀀스 가드
            if (myCompareSeq !== compareReqSeq) return;
            state.lastCompareAlpha = null;
            state.lastCompareLabel = '';
            if (badge) badge.style.display = 'none';
            if (duelBar) duelBar.style.display = 'none';
            renderDevilsAdvocateCard(state.currentStock);
        }
    }

    function clearTimeframeActiveStates() {
        document.querySelectorAll('.cs-tf-pill-group .cs-tf-btn').forEach(b => b.classList.remove('active'));
        const btnMin = document.getElementById('btn-tf-min');
        const btnHour = document.getElementById('btn-tf-hour');
        if (btnMin) btnMin.classList.remove('active');
        if (btnHour) btnHour.classList.remove('active');
    }

    function syncDayRangeVisibility() {
        const grp = document.getElementById('cs-day-range-group');
        if (!grp) return;
        const isDaily = state.activeTimeframe === '1D';
        grp.style.display = isDaily ? 'inline-flex' : 'none';
        if (isDaily) {
            grp.querySelectorAll('.cs-range-btn').forEach(b => {
                const bars = parseInt(b.getAttribute('data-bars') || '135', 10);
                b.classList.toggle('active', bars === state.dayRangeBars);
            });
        }
    }

    function applyDailyVisibleRange(chart, candlesLen, isExplicitRange = false) {
        if (!chart || !candlesLen) return;
        const isMob = typeof window !== 'undefined' && window.innerWidth <= 768;
        if (!isExplicitRange && isMob && candlesLen > 55) {
            chart.timeScale().setVisibleLogicalRange({
                from: Math.max(0, candlesLen - 55),
                to: candlesLen + 4
            });
            return;
        }
        if (state.activeTimeframe === '1D' && state.dayRangeBars > 0 && candlesLen > state.dayRangeBars) {
            chart.timeScale().setVisibleLogicalRange({
                from: Math.max(0, candlesLen - state.dayRangeBars),
                to: candlesLen + 5
            });
        } else {
            chart.timeScale().fitContent();
        }
    }

    const VALID_TIMEFRAMES = ['1m', '3m', '5m', '10m', '15m', '30m', '45m', '1h', '2h', '4h', '8h', '1D', '1W', '1M', '1Y'];
    function normalizeTfParam(raw) {
        if (!raw) return null;
        const s = String(raw).trim();
        // 대소문자 정확 일치 최우선 ('1M' 월봉 vs '1m' 1분봉 충돌 원천 방지)
        if (VALID_TIMEFRAMES.includes(s)) return s;
        // '1m'/'1M' 외 모호하지 않은 파라미터(1d->1D, 1w->1W, 1y->1Y, 1H->1h 등)만 대소문자 폴백
        const lower = s.toLowerCase();
        if (lower === '1m') return s === '1M' ? '1M' : '1m';
        const fallback = VALID_TIMEFRAMES.find(v => v.toLowerCase() === lower);
        return fallback || null;
    }

    function syncTimeframeUi(tf) {
        const container = document.getElementById('chart-scanner-container');
        if (!container) return;
        clearTimeframeActiveStates();
        const btnMin = container.querySelector('#btn-tf-min');
        const btnHour = container.querySelector('#btn-tf-hour');
        const lblMin = container.querySelector('#label-tf-min');
        const lblHour = container.querySelector('#label-tf-hour');
        if (lblMin) lblMin.textContent = '분봉 ▾';
        if (lblHour) lblHour.textContent = '시봉 ▾';
        const pillBtn = container.querySelector(`.cs-tf-pill-group .cs-tf-btn[data-tf="${tf}"]`);
        if (pillBtn) {
            pillBtn.classList.add('active');
        } else if (tf.endsWith('m') && btnMin) {
            btnMin.classList.add('active');
            const mItem = container.querySelector(`#menu-tf-min .cs-tf-menu-item[data-tf="${tf}"]`);
            if (lblMin) lblMin.textContent = (mItem ? mItem.textContent : `${tf.slice(0, -1)}분봉`) + ' ▾';
        } else if (tf.endsWith('h') && btnHour) {
            btnHour.classList.add('active');
            const hItem = container.querySelector(`#menu-tf-hour .cs-tf-menu-item[data-tf="${tf}"]`);
            if (lblHour) lblHour.textContent = (hItem ? hItem.textContent : `${tf.slice(0, -1)}시간봉`) + ' ▾';
        }
        syncDayRangeVisibility();
    }

    const STOCK_WORKSPACE_KEY = 'dajavata_chart_workspace_v1';
    const STOCK_WORKSPACE_MAX = 60;

    function readStockWorkspaceStore() {
        try {
            const raw = localStorage.getItem(STOCK_WORKSPACE_KEY);
            if (!raw) return { order: [], items: {} };
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return { order: [], items: {} };
            return {
                order: Array.isArray(parsed.order) ? parsed.order : [],
                items: (parsed.items && typeof parsed.items === 'object') ? parsed.items : {}
            };
        } catch (e) {
            return { order: [], items: {} };
        }
    }

    function getStockWorkspace(code) {
        const key = String(code || '').trim().toUpperCase();
        if (!key) return null;
        const store = readStockWorkspaceStore();
        return store.items[key] || null;
    }

    function saveStockWorkspace(code, patch) {
        const key = String(code || '').trim().toUpperCase();
        if (!key || !patch || typeof patch !== 'object') return;
        try {
            const store = readStockWorkspaceStore();
            const prev = store.items[key] || {};
            store.items[key] = { ...prev, ...patch, updatedAt: Date.now() };
            store.order = [key, ...store.order.filter(k => k !== key)];
            while (store.order.length > STOCK_WORKSPACE_MAX) {
                const dropped = store.order.pop();
                delete store.items[dropped];
            }
            localStorage.setItem(STOCK_WORKSPACE_KEY, JSON.stringify(store));
        } catch (e) {}
    }

    function getMarketClockParts(isOverseas) {
        const tz = isOverseas ? 'America/New_York' : 'Asia/Seoul';
        try {
            const parts = new Intl.DateTimeFormat('en-US', {
                timeZone: tz,
                weekday: 'short',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(new Date());
            const getP = (k) => (parts.find(p => p.type === k) || {}).value || '';
            const weekday = getP('weekday');
            const yr = getP('year');
            const mo = getP('month');
            const dy = getP('day');
            let hr = parseInt(getP('hour'), 10);
            if (!Number.isFinite(hr) || hr === 24) hr = 0;
            const mi = parseInt(getP('minute'), 10) || 0;
            return {
                weekday,
                dateStr: `${yr}-${mo}-${dy}`,
                mins: hr * 60 + mi
            };
        } catch (e) {
            const d = new Date(Date.now() + (isOverseas ? -4 : 9) * 3600 * 1000);
            const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
            return {
                weekday: wd,
                dateStr: d.toISOString().slice(0, 10),
                mins: d.getUTCHours() * 60 + d.getUTCMinutes()
            };
        }
    }

    function isMarketCurrentlyOpen(isOverseas) {
        const p = getMarketClockParts(isOverseas);
        if (!p || p.weekday === 'Sat' || p.weekday === 'Sun') return false;
        if (isOverseas) {
            // US Regular Session: Mon-Fri 09:30 ~ 16:00 America/New_York (auto-DST)
            return p.mins >= (9 * 60 + 30) && p.mins < (16 * 60);
        }
        // KR Regular Session: Mon-Fri 09:00 ~ 15:30 Asia/Seoul
        return p.mins >= (9 * 60) && p.mins < (15 * 60 + 30);
    }

    function getTodayMarketDateStr(isOverseas) {
        return getMarketClockParts(isOverseas).dateStr;
    }

    function getIsoWeekMondayKey(dateStr) {
        const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return '';
        const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        const diffToMon = (dt.getUTCDay() + 6) % 7;
        const mon = new Date(dt.getTime() - diffToMon * 86400000);
        return mon.toISOString().slice(0, 10);
    }

    function getLastWeekdayOfMonth(year, month1To12) {
        const lastDt = new Date(Date.UTC(year, month1To12, 0));
        while (lastDt.getUTCDay() === 0 || lastDt.getUTCDay() === 6) {
            lastDt.setUTCDate(lastDt.getUTCDate() - 1);
        }
        return lastDt.getUTCDate();
    }

    // [P0-07] 개장 여부와 기간봉(주·월·연봉) 종료를 엄격 분리 + 휴장일/조기폐장/DST 경계 정직 표기
    function evaluateLastCandleFinality(candles, tf, isIntraday, isOverseas = false, nowDate = null) {
        if (!Array.isArray(candles) || candles.length === 0) {
            return { status: 'confirmed', isForming: false, reason: '캔들 없음' };
        }
        const last = candles[candles.length - 1];
        if (!last) return { status: 'confirmed', isForming: false, reason: '' };

        const tz = isOverseas ? 'America/New_York' : 'Asia/Seoul';
        const refDate = nowDate instanceof Date ? nowDate : new Date();
        let clk;
        try {
            const parts = new Intl.DateTimeFormat('en-US', {
                timeZone: tz,
                weekday: 'short',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(refDate);
            const getP = (k) => (parts.find(p => p.type === k) || {}).value || '';
            let hr = parseInt(getP('hour'), 10);
            if (!Number.isFinite(hr) || hr === 24) hr = 0;
            clk = {
                weekday: getP('weekday'),
                year: parseInt(getP('year'), 10),
                month: parseInt(getP('month'), 10),
                day: parseInt(getP('day'), 10),
                dateStr: `${getP('year')}-${getP('month')}-${getP('day')}`,
                mins: hr * 60 + (parseInt(getP('minute'), 10) || 0)
            };
        } catch (e) {
            const base = getMarketClockParts(isOverseas);
            const [y, m, d] = String(base.dateStr || '2026-01-01').split('-').map(Number);
            clk = { weekday: base.weekday, year: y, month: m, day: d, dateStr: base.dateStr, mins: base.mins };
        }

        const isWeekend = clk.weekday === 'Sat' || clk.weekday === 'Sun';
        const openMin = isOverseas ? (9 * 60 + 30) : (9 * 60);
        const closeMin = isOverseas ? (16 * 60) : (15 * 60 + 30);
        const isSessionOpen = !isWeekend && clk.mins >= openMin && clk.mins < closeMin;
        const isAfterCloseToday = !isWeekend && clk.mins >= closeMin;

        if (isIntraday) {
            if (last.isForming === true) {
                return { status: 'forming', isForming: true, reason: '진행 중 장중 캔들' };
            }
            if (!isSessionOpen) {
                return { status: 'confirmed', isForming: false, reason: '정규장 마감 후 확정 분/시간봉' };
            }
            const tfSecMap = {
                '1m': 60, '3m': 180, '5m': 300, '10m': 600, '15m': 900, '30m': 1800, '45m': 2700,
                '1h': 3600, '2h': 7200, '4h': 14400, '8h': 28800
            };
            const expectedSec = tfSecMap[tf] || 0;
            const lastSec = typeof last.time === 'number'
                ? (last.time > 1e12 ? Math.floor(last.time / 1000) : last.time)
                : null;
            const nowSec = Math.floor(refDate.getTime() / 1000);
            if (lastSec !== null && expectedSec > 0 && lastSec <= nowSec && nowSec < lastSec + expectedSec) {
                return { status: 'forming', isForming: true, reason: `${tf} 봉 진행 중` };
            }
            return { status: 'confirmed', isForming: false, reason: '마감된 장중 봉' };
        }

        const todayStr = clk.dateStr;
        const lastDayStr = timeToDayStr(last.time, isOverseas);
        if (!todayStr || !lastDayStr) {
            return { status: 'pending_verify', isForming: false, reason: '봉 기준일 확인 대기' };
        }

        if (tf === '1D' || !['1W', '1M', '1Y'].includes(tf)) {
            if (lastDayStr === todayStr) {
                if (isSessionOpen || (!isWeekend && clk.mins < openMin)) {
                    return { status: 'forming', isForming: true, reason: '당일 정규장 마감 전 진행 중 일봉' };
                }
                return { status: 'confirmed', isForming: false, reason: '당일 정규장 마감 확정 일봉' };
            }
            return { status: 'confirmed', isForming: false, reason: '이전 거래일 확정 일봉' };
        }

        if (tf === '1W') {
            const sameWeek = getIsoWeekMondayKey(lastDayStr) === getIsoWeekMondayKey(todayStr);
            if (!sameWeek) {
                return { status: 'confirmed', isForming: false, reason: '이전 주간 마감 확정 주봉' };
            }
            if (isWeekend) {
                return { status: 'confirmed', isForming: false, reason: '주간 거래 종료 확정 주봉' };
            }
            if (clk.weekday === 'Fri') {
                if (isAfterCloseToday) {
                    return { status: 'confirmed', isForming: false, reason: '해당 주 최종 정규 세션 마감' };
                }
                if (isSessionOpen && lastDayStr < todayStr) {
                    return { status: 'pending_verify', isForming: true, reason: '금요일 휴장·조기폐장 가능성 — 주봉 확정 확인 대기' };
                }
                return { status: 'forming', isForming: true, reason: '주간 최종 거래일 장 마감 전 진행 중 주봉' };
            }
            return { status: 'forming', isForming: true, reason: `이번 주 거래 진행 중(${clk.weekday}) — 주봉 미확정 (휴장 여부에 따라 최종 거래일 기준 확정)` };
        }

        if (tf === '1M') {
            if (lastDayStr.slice(0, 7) !== todayStr.slice(0, 7)) {
                return { status: 'confirmed', isForming: false, reason: '이전 월 마감 확정 월봉' };
            }
            const lastWd = getLastWeekdayOfMonth(clk.year, clk.month);
            if (clk.day < lastWd) {
                return { status: 'forming', isForming: true, reason: `${clk.month}월 거래 진행 중 — 월봉 미확정` };
            }
            if (clk.day === lastWd) {
                if (isAfterCloseToday) {
                    return { status: 'confirmed', isForming: false, reason: '월말 최종 정규 세션 마감' };
                }
                if (isSessionOpen && lastDayStr < todayStr) {
                    return { status: 'pending_verify', isForming: true, reason: '월말 휴장일 가능성 — 월봉 확정 확인 대기' };
                }
                return { status: 'forming', isForming: true, reason: '월말 최종 거래일 마감 전 진행 중 월봉' };
            }
            return { status: 'confirmed', isForming: false, reason: '월말 거래 종료 확정 월봉' };
        }

        if (tf === '1Y') {
            if (lastDayStr.slice(0, 4) !== todayStr.slice(0, 4)) {
                return { status: 'confirmed', isForming: false, reason: '이전 연도 마감 확정 연봉' };
            }
            const lastDecWd = getLastWeekdayOfMonth(clk.year, 12);
            if (clk.month < 12 || clk.day < lastDecWd) {
                return { status: 'forming', isForming: true, reason: `${clk.year}년 거래 진행 중 — 연봉 미확정` };
            }
            if (clk.month === 12 && clk.day === lastDecWd) {
                if (isAfterCloseToday) {
                    return { status: 'confirmed', isForming: false, reason: '연말 최종 정규 세션 마감' };
                }
                if (isSessionOpen && lastDayStr < todayStr) {
                    return { status: 'pending_verify', isForming: true, reason: '연말 휴장일(KRX 12/31 등) 가능성 — 연봉 확정 확인 대기' };
                }
                return { status: 'forming', isForming: true, reason: '연말 최종 거래일 마감 전 진행 중 연봉' };
            }
            return { status: 'confirmed', isForming: false, reason: '연말 거래 종료 확정 연봉' };
        }

        return { status: 'confirmed', isForming: false, reason: '' };
    }

    function detectFormingLastCandle(candles, tf, isIntraday, isOverseas = false) {
        return evaluateLastCandleFinality(candles, tf, isIntraday, isOverseas).isForming;
    }

    function isScannerVisible() {
        const el = document.getElementById('chart-scanner-container');
        return !!(el && el.style.display !== 'none');
    }

    function setTimeframe(tf, shouldReload = true) {
        const norm = normalizeTfParam(tf) || '1D';
        const prevTf = state.activeTimeframe;
        // [P1-08] 주기 전환 시 진행 중인 비교 오버레이 요청 즉시 무효화
        if (norm !== prevTf) compareReqSeq++;
        state.activeTimeframe = norm;
        state._urlTfOverride = false;
        syncTimeframeUi(norm);
        if (state.selectedStockCode) {
            saveStockWorkspace(state.selectedStockCode, { tf: norm });
        }
        if (norm !== prevTf && isScannerVisible() && typeof window._dajavataUpdateUrlState === 'function') {
            window._dajavataUpdateUrlState({ view: 'scanner', code: state.selectedStockCode, tf: norm }, true);
            state._lastUrlTf = norm;
        }
        if (shouldReload) selectStock(state.selectedStockCode, '', { fromTfChange: true });
    }

    // -------------------------------------------------------------
    // 11. 종목 리스트 업데이트 & 렌더링 (+ [U-2] 관심종목 워치리스트 & 정렬 / [U-3] 내 포지션 조회)
    // -------------------------------------------------------------
    const SCANNER_WATCHLIST_KEY = 'dajavata_watchlist_v1';

    function readScannerWatchlistItems() {
        try {
            const raw = localStorage.getItem(SCANNER_WATCHLIST_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.filter(x => x && x.code) : [];
        } catch (e) {
            return [];
        }
    }

    function readScannerWatchlistCodes() {
        return readScannerWatchlistItems()
            .map(x => String(x.code || '').trim().toUpperCase())
            .filter(Boolean);
    }

    function isCodeInScannerWatchlist(code) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean) return false;
        return readScannerWatchlistCodes().includes(clean);
    }

    function updateScannerWatchlistTabCount() {
        const el = document.getElementById('cs-wl-tab-cnt');
        if (el) el.textContent = String(readScannerWatchlistCodes().length);
    }

    function parseStockMarcapScore(stock) {
        if (!stock) return 0;
        const directMc = Number(stock.marcap);
        if (Number.isFinite(directMc) && directMc > 0) return directMc / 1e8; // 억원 기준
        if (isUsStockSafe(stock) && Number(stock.marketCap) > 0 && Number.isFinite(Number(stock.marketCap))) {
            return (Number(stock.marketCap) * 1380) / 1e8;
        }
        const raw = String(stock.tradeAmount || '').trim();
        if (!raw) return 0;
        const krJo = raw.match(/([\d,.]+)\s*조/);
        if (krJo) return parseFloat(krJo[1].replace(/,/g, '')) * 10000;
        const krEok = raw.match(/([\d,.]+)\s*억/);
        if (krEok) return parseFloat(krEok[1].replace(/,/g, ''));
        const usT = raw.match(/\$\s*([\d,.]+)\s*T/i);
        if (usT) return parseFloat(usT[1].replace(/,/g, '')) * 10000 * 1380;
        const usB = raw.match(/\$\s*([\d,.]+)\s*B/i);
        if (usB) return parseFloat(usB[1].replace(/,/g, '')) * 13800;
        const usM = raw.match(/\$\s*([\d,.]+)\s*M/i);
        if (usM) return parseFloat(usM[1].replace(/,/g, '')) * 13.8;
        return 0;
    }

    function closeMyPosPopover() {
        const pop = document.getElementById('cs-my-pos-pop');
        if (pop) pop.style.display = 'none';
        const btn = document.getElementById('cs-btn-edit-my-pos');
        if (btn) btn.classList.remove('active');
    }

    const SCANNER_QCACHE_KEY = 'dajavata_scanner_qcache_v1';
    function readScannerQuantCache() {
        try {
            const raw = sessionStorage.getItem(SCANNER_QCACHE_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        } catch (e) {
            return {};
        }
    }
    function writeScannerQuantCacheEntry(rawCode, summary) {
        const code = String(rawCode || '').trim().toUpperCase();
        if (!code || !summary) return;
        try {
            const map = readScannerQuantCache();
            map[code] = {
                score: (summary.score !== null && summary.score !== undefined && Number.isFinite(Number(summary.score))) ? Math.round(Number(summary.score)) : null,
                mtfDir: summary.mtfDir || null,
                mtfSource: summary.mtfSource || 'EMA',
                bullCount: (summary.bullCount !== null && summary.bullCount !== undefined && Number.isFinite(Number(summary.bullCount))) ? Math.max(0, Math.round(Number(summary.bullCount))) : 0,
                bearCount: (summary.bearCount !== null && summary.bearCount !== undefined && Number.isFinite(Number(summary.bearCount))) ? Math.max(0, Math.round(Number(summary.bearCount))) : 0,
                tf: String(summary.tf || state.activeTimeframe || '1D').trim() || '1D',
                ts: Date.now()
            };
            const keys = Object.keys(map);
            if (keys.length > 80) {
                keys.sort((a, b) => (Number(map[a] && map[a].ts) || 0) - (Number(map[b] && map[b].ts) || 0));
                for (let i = 0; i < keys.length - 80; i++) delete map[keys[i]];
            }
            sessionStorage.setItem(SCANNER_QCACHE_KEY, JSON.stringify(map));
        } catch (e) {}
    }
    function buildQuantMicroBadgeHtml(qc) {
        if (!qc || typeof qc !== 'object') return '';
        if (qc.score !== null && qc.score !== undefined && Number.isFinite(Number(qc.score))) {
            const sc = Math.round(Number(qc.score));
            const cls = sc >= 70 ? 'is-bull' : (sc <= 40 ? 'is-bear' : '');
            return `<span class="cs-qcache-pill ${cls}" title="세션 캐시 4축 퀀트 스코어">🧠 ${sc}점</span>`;
        }
        if (qc.bullCount > 0) {
            return `<span class="cs-qcache-pill is-bull" title="세션 캐시 강세 퀀트 지표 수">🧠 강세${qc.bullCount}</span>`;
        }
        if (qc.bearCount >= 3 && !(qc.bullCount > 0)) {
            return `<span class="cs-qcache-pill is-bear" title="세션 캐시 약세 퀀트 지표 수">🧠 약세${qc.bearCount}</span>`;
        }
        if (qc.mtfDir === 'up' || qc.mtfDir === 'down') {
            const isUp = qc.mtfDir === 'up';
            const tfRaw = String(qc.tf || '1D').trim();
            const tfPref = tfRaw === '1D' ? '일' : (tfRaw === '1W' ? '주' : (tfRaw === '1M' ? '월' : (tfRaw === '1Y' ? '년' : tfRaw)));
            // [P1-09] 좌측 마이크로 배지의 지표 출처(EMA/MACD) 명시
            const srcTag = String(qc.mtfSource || 'EMA');
            return `<span class="cs-qcache-pill ${isUp ? 'is-bull' : 'is-bear'}" title="세션 캐시 ${escCsHtml(tfPref)} ${escCsHtml(srcTag)} 추세">${escCsHtml(tfPref)}${escCsHtml(srcTag)}${isUp ? '▲' : '▼'}</span>`;
        }
        return '';
    }
    function captureCurrentStockQuantSummary() {
        const st = state.currentStock;
        if (!st || !st.code) return;
        const cleanCode = String(st.code).trim().toUpperCase();
        // [P1-08] currentStock과 실제 로드 완료된 캔들 종목이 다르면 세션 캐시(qcache) 오염 차단
        if (state.loadedStockCode && String(state.loadedStockCode).trim().toUpperCase() !== cleanCode) return;
        if (state.isLoadingChart) return;
        const qlSum = (window.ChartQuantLab && typeof window.ChartQuantLab.getCompactQuantSummary === 'function')
            ? window.ChartQuantLab.getCompactQuantSummary()
            : null;
        let score = (qlSum && qlSum.code === cleanCode) ? qlSum.score : null;
        let mtfDir = (qlSum && qlSum.code === cleanCode) ? qlSum.mtfDir : null;
        let mtfSource = (qlSum && qlSum.code === cleanCode && qlSum.mtfDir) ? 'MACD' : 'EMA';
        const bullCount = (qlSum && qlSum.code === cleanCode) ? (qlSum.bullCount || 0) : 0;
        const bearCount = (qlSum && qlSum.code === cleanCode) ? (qlSum.bearCount || 0) : 0;
        if (!mtfDir && Array.isArray(state.currentCandles) && state.currentCandles.length >= 5) {
            mtfSource = 'EMA';
            const bars = state.currentCandles;
            const period = Math.min(20, bars.length);
            const k = 2 / (period + 1);
            let ema = Number(bars[0].close) || 0;
            let prevEma = ema;
            for (let i = 1; i < bars.length; i++) {
                prevEma = ema;
                const cl = Number(bars[i].close) || 0;
                if (cl > 0) ema = cl * k + ema * (1 - k);
            }
            const lastClose = Number(bars[bars.length - 1].close) || 0;
            if (lastClose > 0 && ema > 0) {
                const slopePct = prevEma > 0 ? ((ema - prevEma) / prevEma) * 100 : 0;
                const distPct = ((lastClose - ema) / ema) * 100;
                if (distPct > 0.25 && slopePct > 0.015) mtfDir = 'up';
                else if (distPct < -0.25 && slopePct < -0.015) mtfDir = 'down';
                else mtfDir = 'flat';
            }
        }
        if (score === null && !mtfDir && !bullCount && !bearCount) return;
        const entry = { score, mtfDir, mtfSource, bullCount, bearCount, tf: state.activeTimeframe || '1D' };
        writeScannerQuantCacheEntry(cleanCode, entry);
        // 활성 종목 카드의 마이크로 배지 즉시 갱신 (리스트 전체 리렌더 없음)
        const card = document.querySelector(`.cs-stock-item[data-code="${cleanCode}"] .cs-stock-item-bottom-meta`);
        if (card) {
            const oldPill = card.querySelector('.cs-qcache-pill');
            const nextHtml = buildQuantMicroBadgeHtml(entry);
            if (nextHtml) {
                if (oldPill) oldPill.outerHTML = nextHtml;
                else card.insertAdjacentHTML('afterbegin', nextHtml);
            } else if (oldPill) {
                oldPill.remove();
            }
        }
    }

    function getSavedPositionLevels(code) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean) return null;
        let entry = 0, tp = 0, sl = 0, qty = 0;
        let entryLabel = '평단/진입';
        let direction = 'Long';
        let source = 'watchlist';
        let planId = null;

        // 1) 관심종목 워치리스트 (dajavata_watchlist_v1)
        const wlItems = readScannerWatchlistItems();
        const wl = wlItems.find(x => x && String(x.code || '').trim().toUpperCase() === clean);
        if (wl) {
            if (String(wl.direction || '').trim().toLowerCase() === 'short') direction = 'Short';
            const wlAvg = Number(wl.avgPrice);
            const wlQty = Number(wl.qty);
            const wlTp = Number(wl.targetPrice);
            const wlSl = Number(wl.stopPrice);
            if (Number.isFinite(wlAvg) && wlAvg > 0) {
                entry = wlAvg;
                entryLabel = '평단';
            }
            if (Number.isFinite(wlQty) && wlQty > 0) qty = wlQty;
            if (Number.isFinite(wlTp) && wlTp > 0) tp = wlTp;
            if (Number.isFinite(wlSl) && wlSl > 0) sl = wlSl;
        }
        const wlHasLevels = !!(wl && (entry > 0 || tp > 0 || sl > 0));

        // 2) 트레이더 룸 활성 매매계획 (dajavata_trader_db_v1.plans) — 방향 불일치 시 병합 금지
        try {
            const rawDb = localStorage.getItem('dajavata_trader_db_v1');
            if (rawDb) {
                const db = JSON.parse(rawDb);
                const plans = Array.isArray(db && db.plans) ? db.plans : [];
                const inactiveStatuses = new Set(['완료', '취소', 'completed', 'cancelled', 'closed']);
                const matchedPlans = plans.filter(p => {
                    if (!p) return false;
                    const pCode = String(p.stockCode || p.code || '').trim().toUpperCase();
                    if (pCode !== clean) return false;
                    const st = String(p.status || '').trim().toLowerCase();
                    return !inactiveStatuses.has(st);
                });
                const normDir = (p) => String((p && p.direction) || '').trim().toLowerCase() === 'short' ? 'Short' : 'Long';
                const eligiblePlans = wlHasLevels
                    ? matchedPlans.filter(p => normDir(p) === direction)
                    : matchedPlans;
                if (eligiblePlans.length > 0) {
                    const p = eligiblePlans[eligiblePlans.length - 1];
                    const pDir = normDir(p);
                    const rc = p.riskCalc || {};
                    const pEntry = Number(rc.entryPrice !== undefined && rc.entryPrice !== '' ? rc.entryPrice : p.entryPrice);
                    const pTp = Number(rc.targetPrice !== undefined && rc.targetPrice !== '' ? rc.targetPrice : p.targetPrice);
                    const pSl = Number(rc.stopLoss !== undefined && rc.stopLoss !== '' ? rc.stopLoss : (p.stopLoss !== undefined && p.stopLoss !== '' ? p.stopLoss : p.stopPrice));
                    const pQty = Number(rc.qty !== undefined && rc.qty !== '' ? rc.qty : (p.qty !== undefined && p.qty !== '' ? p.qty : (rc.quantity || p.quantity)));
                    if (!(entry > 0) && Number.isFinite(pEntry) && pEntry > 0) {
                        entry = pEntry;
                        entryLabel = '진입';
                    }
                    if (!(tp > 0) && Number.isFinite(pTp) && pTp > 0) tp = pTp;
                    if (!(sl > 0) && Number.isFinite(pSl) && pSl > 0) sl = pSl;
                    if (!(qty > 0) && Number.isFinite(pQty) && pQty > 0) qty = pQty;
                    if (!wlHasLevels) {
                        direction = pDir;
                        source = 'plan';
                        planId = p.id || null;
                    }
                }
            }
        } catch (e) {}

        if (!(entry > 0) && !(tp > 0) && !(sl > 0)) return null;
        return { entry, entryLabel, tp, sl, qty, direction, source, planId };
    }

    function getCurrentMarketSourceList() {
        const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
        if (state.marketFilter === 'watchlist') {
            const wlItems = readScannerWatchlistItems();
            const out = [];
            const seen = new Set();
            if (!state.watchlistStockCache) state.watchlistStockCache = {};
            wlItems.forEach(item => {
                const clean = String(item.code || '').trim().toUpperCase();
                if (!clean || seen.has(clean)) return;
                seen.add(clean);
                let found = findStockObjectByCode(clean);
                const liveQ = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
                    ? window.DajavataLiveQuotes.getStockQuote(clean)
                    : null;
                if (found) {
                    if (liveQ && Number(liveQ.price) > 0 && (!found._liveQuoteTs || Date.now() - found._liveQuoteTs > 25000)) {
                        applyLiveQuoteToPools(clean, liveQ.price, liveQ.chg, liveQ.marcap_eok);
                        found = findStockObjectByCode(clean) || found;
                    }
                    out.push(found);
                } else {
                    const isOv = isUsStockSafe({ code: clean, market: item.market });
                    const px = (liveQ && Number(liveQ.price) > 0)
                        ? Number(liveQ.price)
                        : (Number(item.lastPrice) > 0 ? Number(item.lastPrice) : null);
                    const chg = (liveQ && liveQ.chg !== undefined && liveQ.chg !== null && Number.isFinite(Number(liveQ.chg)))
                        ? Number(liveQ.chg)
                        : ((item.lastDay1 !== undefined && item.lastDay1 !== null && Number.isFinite(Number(item.lastDay1))) ? Number(item.lastDay1) : null);
                    let createdEntry = null;
                    if (isOv) {
                        createdEntry = createUsStockEntry({
                            code: clean,
                            name: item.name || clean,
                            market: item.market || 'US MARKET',
                            price: px,
                            changeRate: chg,
                            theme: item.memo ? `⭐ ${item.memo}` : '⭐ 내 관심종목'
                        }, 0);
                    } else {
                        const det = classifyDeterministicStrategy({ current_price: px || 0, day1: chg || 0 }, false);
                        const mcEok = (liveQ && Number(liveQ.marcap_eok) > 0) ? Number(liveQ.marcap_eok) : null;
                        createdEntry = {
                            code: clean,
                            name: item.name || clean,
                            market: resolveKrMarket({ code: clean, market: item.market }),
                            price: px,
                            change: (px && chg !== null) ? Math.round(px * (chg / 100)) : 0,
                            changeRate: chg,
                            dailyChangeRate: chg,
                            _liveNaverDay1: chg !== null ? chg : undefined,
                            quoteStatus: px ? 'snapshot' : 'pending',
                            verificationLevel: px ? 'candidate' : 'pending',
                            volume: '실시간',
                            tradeAmount: mcEok !== null
                                ? (mcEok >= 10000 ? `시총 ${(mcEok / 10000).toFixed(1)}조` : `시총 ${Math.round(mcEok).toLocaleString()}억`)
                                : '-',
                            strategy: det.strategy,
                            strategyName: det.strategyName,
                            theme: item.memo ? `⭐ ${item.memo}` : '⭐ 내 관심종목',
                            signalStatus: (chg !== null && chg < 0) ? 'warn' : 'good',
                            signalText: det.signalText,
                            signalBasis: det.signalBasis,
                            stopPrice: px ? Math.round(px * 0.96) : 0,
                            targetPrice: px ? Math.round(px * 1.08) : 0,
                            briefing: null
                        };
                    }
                    state.watchlistStockCache[clean] = createdEntry;
                    out.push(createdEntry);
                }
            });
            return out;
        }
        if (state.marketFilter === 'overseas') return [...usPool];
        if (state.marketFilter === 'kospi') return state.stocksList.filter(s => s.market === 'KOSPI');
        if (state.marketFilter === 'kosdaq') return state.stocksList.filter(s => s.market === 'KOSDAQ');
        return [...state.stocksList, ...usPool.slice(0, 120)];
    }

    function updateStrategyCounts(sourceList) {
        const src = Array.isArray(sourceList) ? sourceList : getCurrentMarketSourceList();
        const stratKeys = ['ict-smc', 'rsi-gold', 'support-bounce', 'breakout-retest', 'ma-converge', 'bb-squeeze', 'dual-buying'];
        const countMap = {};
        stratKeys.forEach(k => { countMap[k] = 0; });
        src.forEach(st => {
            if (!st || st.quoteStatus === 'pending' || st.price === null || st.price === undefined || !Number.isFinite(Number(st.price))) return;
            if (st.strategy && countMap[st.strategy] !== undefined) {
                countMap[st.strategy]++;
            }
        });
        const allCountEl = document.getElementById('count-all');
        if (allCountEl) allCountEl.textContent = String(src.length);
        stratKeys.forEach(k => {
            const el = document.getElementById(`count-${k}`);
            if (el) el.textContent = String(countMap[k]);
        });
    }

    // -------------------------------------------------------------
    // 11-B. 좌측 종목 리스트 3단계 실시간 시세 동기화 엔진 (v101)
    //   1) /api/market/heatmap-live (국내 상위 600종목 1-Shot + 메인홈 캐시 공유)
    //   2) 가시권 비-상위600 국내(/api/stocks/realtime) + 미국(/api/stocks/realtime-us) 배치 보강
    //   3) 스크롤 유지 인플레이스 DOM 패치 + 장중 30초 스마트 자동 갱신 + 수동 [🔄] 버튼
    // -------------------------------------------------------------
    function getScannerLiveApiBase() {
        return 'https://dajavata-backend.onrender.com';
    }

    function formatKstHmsNow() {
        try {
            return new Intl.DateTimeFormat('ko-KR', {
                timeZone: 'Asia/Seoul',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
            }).format(new Date());
        } catch (e) {
            const d = new Date(Date.now() + 9 * 3600 * 1000);
            const p2 = (n) => String(n).padStart(2, '0');
            return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
        }
    }

    function setLiveSyncStatusUi(mode, labelText) {
        const statusEl = document.getElementById('cs-live-sync-status');
        const timeEl = document.getElementById('cs-live-sync-time');
        const btnEl = document.getElementById('cs-btn-refresh-list-quotes');
        if (statusEl) {
            statusEl.classList.remove('is-live', 'is-closed', 'is-syncing', 'is-fallback');
            if (mode) statusEl.classList.add(mode);
        }
        if (timeEl && labelText) {
            timeEl.textContent = labelText;
        }
        if (btnEl) {
            btnEl.classList.toggle('is-spinning', mode === 'is-syncing');
            btnEl.disabled = (mode === 'is-syncing');
        }
    }

    function applyLiveQuoteToPools(rawCode, priceVal, chgVal, marcapEokVal, quoteTs) {
        const code = String(rawCode || '').trim().toUpperCase();
        const px = Number(priceVal);
        if (!code || !Number.isFinite(px) || px <= 0) return { updated: false, changed: false, promotedPending: false };
        const hasChg = chgVal !== null && chgVal !== undefined && Number.isFinite(Number(chgVal));
        const chg = hasChg ? Number(chgVal) : null;
        const mcEok = (marcapEokVal !== null && marcapEokVal !== undefined && Number.isFinite(Number(marcapEokVal)) && Number(marcapEokVal) > 0)
            ? Number(marcapEokVal)
            : null;
        const nowMs = (quoteTs !== undefined && quoteTs !== null && Number.isFinite(Number(quoteTs)) && Number(quoteTs) > 0)
            ? Number(quoteTs)
            : Date.now();
        let updated = false;
        let changed = false;
        let promotedPending = false;

        const patchEntry = (entry) => {
            if (!entry) return;
            const prevPx = Number(entry.price);
            const prevChg = entry.dailyChangeRate !== undefined && entry.dailyChangeRate !== null ? Number(entry.dailyChangeRate) : Number(entry.changeRate);
            const wasPending = entry.quoteStatus === 'pending' || entry.price === null || entry.price === undefined;
            if (!Number.isFinite(prevPx) || Math.abs(prevPx - px) > 1e-6 || (hasChg && (!Number.isFinite(prevChg) || Math.abs(prevChg - chg) > 1e-4))) {
                changed = true;
            }
            entry.price = px;
            if (hasChg) {
                entry.changeRate = chg;
                entry.dailyChangeRate = chg;
                entry._hasLiveDay1 = true;
                const isOv = isUsStockSafe(entry);
                if (!isOv) entry._liveNaverDay1 = chg;
                entry.change = isOv ? Number((px * (chg / 100)).toFixed(2)) : Math.round(px * (chg / 100));
            }
            if (mcEok !== null) {
                entry.tradeAmount = mcEok >= 10000
                    ? `시총 ${(mcEok / 10000).toFixed(1)}조`
                    : `시총 ${Math.round(mcEok).toLocaleString()}억`;
            }
            entry._liveQuoteTs = nowMs;
            if (wasPending) {
                entry.quoteStatus = 'snapshot';
                entry.verificationLevel = entry.verificationLevel === 'verified' ? 'verified' : 'candidate';
                if (!entry.strategy) {
                    const isOv = isUsStockSafe(entry);
                    const det = classifyDeterministicStrategy({ current_price: px, day1: hasChg ? chg : 0 }, isOv);
                    entry.strategy = det.strategy;
                    entry.strategyId = det.strategy;
                    entry.strategyName = det.strategyName;
                    entry.signalText = det.signalText;
                    entry.signalBasis = det.signalBasis;
                    entry.signalStatus = (hasChg && chg < 0) ? 'warn' : 'good';
                }
                promotedPending = true;
            } else if (hasChg && entry.verificationLevel !== 'verified' && (!Number.isFinite(prevChg) || Math.abs(prevChg - chg) > 1e-4)) {
                // [P1-01] 실시간 시세 갱신 시 후보(미실측) 종목의 파생 signalText/signalBasis도 최신 등락률과 동시 갱신
                const isOv = isUsStockSafe(entry);
                const det = classifyDeterministicStrategy({
                    current_price: px,
                    day1: chg,
                    day3: entry.day3,
                    high52: entry.high52,
                    neglect52: entry.neglect52,
                    update: formatKstHmsNow()
                }, isOv);
                entry.signalText = det.signalText;
                entry.signalBasis = det.signalBasis;
                entry.signalUpdatedAt = det.signalUpdatedAt;
                entry.signalStatus = chg < 0 ? 'warn' : 'good';
            }
            updated = true;
        };

        const seenObj = new Set();
        const tryPool = (arr) => {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
                const it = arr[i];
                if (it && String(it.code || '').toUpperCase() === code && !seenObj.has(it)) {
                    seenObj.add(it);
                    patchEntry(it);
                }
            }
        };
        tryPool(state.stocksList);
        tryPool(state.overseasUniverse);
        tryPool(Object.values(state.watchlistStockCache || {}));
        tryPool(INITIAL_FEATURED_STOCKS);
        tryPool(OVERSEAS_STOCKS);

        // [H-1] 검색 풀(state.universeStocks / window.allStocks)도 실시간 동기화 및 변경/타임스탬프 추적
        const syncRawPool = (arr) => {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
                const u = arr[i];
                if (u && String(u.code || '').toUpperCase() === code) {
                    const prevPx = Number(u.current_price);
                    const prevChg = Number(u.day1);
                    u.current_price = px;
                    if (hasChg) {
                        u.day1 = chg;
                        if (!isUsStockSafe(u)) u._liveNaverDay1 = chg;
                    }
                    if (mcEok !== null) u.marcap = mcEok * 1e8;
                    u._liveLocked = true;
                    u._liveQuoteTs = nowMs;
                    updated = true;
                    if (!Number.isFinite(prevPx) || Math.abs(prevPx - px) > 1e-6 || (hasChg && (!Number.isFinite(prevChg) || Math.abs(prevChg - chg) > 1e-4))) {
                        changed = true;
                    }
                    break;
                }
            }
        };
        syncRawPool(state.universeStocks);
        if (window.allStocks && window.allStocks !== state.universeStocks) {
            syncRawPool(window.allStocks);
        }

        return { updated, changed, promotedPending };
    }

    function findStockObjectByCode(code) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean) return null;
        const direct = (state.stocksList && state.stocksList.find(s => s && String(s.code).toUpperCase() === clean))
            || (state.overseasUniverse && state.overseasUniverse.find(s => s && String(s.code).toUpperCase() === clean))
            || (state.watchlistStockCache && state.watchlistStockCache[clean])
            || OVERSEAS_STOCKS.find(s => s && String(s.code).toUpperCase() === clean);
        if (direct) return direct;

        // [H-1] 소형주/검색 종목도 universeStocks / window.allStocks에서 정규화 객체로 반환 (DOM 패치 + 30초 재조회 루프 방지)
        const krRawPool = (state.universeStocks && state.universeStocks.length > 0)
            ? state.universeStocks
            : (Array.isArray(window.allStocks) ? window.allStocks : null);
        if (krRawPool) {
            const u = krRawPool.find(s => s && String(s.code || '').toUpperCase() === clean);
            if (u) {
                const px = Number(u.current_price);
                const hasPx = Number.isFinite(px) && px > 0;
                const d1 = (u.day1 !== null && u.day1 !== undefined && Number.isFinite(Number(u.day1))) ? Number(u.day1) : null;
                const mcVal = Number(u.marcap);
                const tradeAmount = formatKrMarcapLabel(mcVal);
                const det = classifyDeterministicStrategy(u, false);
                return {
                    code: String(u.code).toUpperCase(),
                    name: u.name || clean,
                    market: resolveKrMarket(u),
                    price: hasPx ? px : null,
                    change: (hasPx && d1 !== null) ? Math.round(px * (d1 / 100)) : 0,
                    changeRate: d1,
                    dailyChangeRate: d1,
                    tradeAmount,
                    marcap: Number.isFinite(mcVal) && mcVal > 0 ? mcVal : 0,
                    strategy: det.strategy,
                    strategyName: det.strategyName,
                    theme: '코스피/코스닥 종목',
                    signalStatus: (d1 !== null && d1 < 0) ? 'warn' : 'good',
                    signalText: det.signalText,
                    signalBasis: det.signalBasis,
                    quoteStatus: hasPx ? 'snapshot' : 'pending',
                    verificationLevel: hasPx ? 'candidate' : 'pending',
                    _liveQuoteTs: u._liveQuoteTs || 0,
                    _liveNaverDay1: u._liveNaverDay1 !== undefined ? u._liveNaverDay1 : (d1 !== null && u._liveLocked ? d1 : undefined)
                };
            }
        }
        return null;
    }

    function patchVisibleStockCardsInDom(changedCodesMap) {
        const listContainer = document.getElementById('cs-stock-list');
        if (!listContainer || !changedCodesMap || changedCodesMap.size === 0) return 0;
        let patchedDom = 0;
        const cards = listContainer.querySelectorAll('.cs-stock-item[data-code]');
        cards.forEach(card => {
            const code = String(card.getAttribute('data-code') || '').trim().toUpperCase();
            const info = changedCodesMap.get(code);
            if (!info) return;
            const st = findStockObjectByCode(code);
            if (!st || st.price === null || st.price === undefined || !Number.isFinite(Number(st.price))) return;
            const isOv = isUsStockSafe(st);
            const rawChg = st.dailyChangeRate !== undefined && st.dailyChangeRate !== null ? Number(st.dailyChangeRate)
                : (st.changeRate !== undefined && st.changeRate !== null ? Number(st.changeRate) : null);
            const hasChg = rawChg !== null && Number.isFinite(rawChg);
            const isUp = hasChg ? rawChg >= 0 : true;
            const colorClass = hasChg ? (isUp ? 'text-up' : 'text-down') : '';
            const sign = (hasChg && isUp) ? '+' : '';

            const pxEl = card.querySelector('.cs-stock-item-price');
            const chgEl = card.querySelector('.cs-stock-item-chg');
            if (pxEl) {
                pxEl.textContent = formatPrice(st.price, isOv);
                pxEl.className = `cs-stock-item-price ${colorClass}`;
            }
            if (chgEl) {
                chgEl.textContent = hasChg ? `${sign}${rawChg.toFixed(2)}%` : '-';
                chgEl.className = `cs-stock-item-chg ${colorClass}`;
            }
            const sizeMeta = getStockSizeMeta(st);
            const metaEl = card.querySelector('.cs-stock-item-meta, .cs-trade-amt');
            if (metaEl && (st.tradeAmount || (sizeMeta && sizeMeta.value && sizeMeta.value !== '-'))) {
                metaEl.textContent = st.tradeAmount || sizeMeta.value;
            }
            if (info.promotedPending) {
                const pillEl = card.querySelector('.cs-verify-pill');
                if (pillEl && pillEl.classList.contains('is-pending')) {
                    pillEl.className = 'cs-verify-pill is-candidate';
                    pillEl.textContent = '후보';
                }
                const sigEl = card.querySelector('.cs-signal-badge');
                if (sigEl && sigEl.classList.contains('pending') && st.signalText) {
                    sigEl.className = `cs-signal-badge ${st.signalStatus || 'good'}`;
                    sigEl.innerHTML = `<i class="ph-fill ph-check-circle"></i> ${escCsHtml(st.signalText)}`;
                }
            }
            if (info.changed) {
                card.classList.remove('cs-quote-flash');
                void card.offsetWidth;
                card.classList.add('cs-quote-flash');
                setTimeout(() => card.classList.remove('cs-quote-flash'), 650);
            }
            patchedDom++;
        });
        return patchedDom;
    }

    async function syncScannerListLiveQuotes(opts = {}) {
        const force = !!opts.force;
        const onlyVisible = !!opts.onlyVisible;
        const manual = !!opts.manual;
        if (!isScannerVisible() && !manual) return 0;
        if (state.liveListSyncInFlight) {
            const prev = state._queuedLiveSyncOpts;
            state._queuedLiveSyncOpts = prev ? {
                force: !!(prev.force || opts.force),
                manual: !!(prev.manual || opts.manual),
                onlyVisible: !!(prev.onlyVisible && opts.onlyVisible)
            } : { ...opts };
            return 0;
        }

        state.liveListSyncInFlight = true;
        if (manual || !state.liveListLastSyncTs) {
            setLiveSyncStatusUi('is-syncing', '시세 동기화 중...');
        }

        const apiBase = getScannerLiveApiBase();
        const changedCodes = new Map();
        const stage1Covered = new Set();
        let anySuccess = false;
        let anyPromotedPending = false;

        try {
            // [1단계] 국내 상위 600종목 1-Shot 동기화 (/api/market/heatmap-live · [U-1] DajavataLiveQuotes 공유 코얼레싱)
            const needKrHeatmap = !onlyVisible && (force || (Date.now() - (state.liveKrHeatmapTs || 0) > 25000));
            if (needKrHeatmap) {
                let hmData = null;
                if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function') {
                    try {
                        hmData = await window.DajavataLiveQuotes.fetchOrReuse(force, 40000);
                    } catch (e) {
                        hmData = null;
                    }
                } else {
                    const sharedHm = window._dajavataHeatmapLiveCache;
                    if (!force && sharedHm && sharedHm.data && sharedHm.data.stocks && (Date.now() - sharedHm.ts < 40000)) {
                        hmData = sharedHm.data;
                    } else {
                        const ctrl = new AbortController();
                        const tid = setTimeout(() => ctrl.abort(), 14000);
                        try {
                            const qs = force ? `?refresh=true&t=${Date.now()}` : `?t=${Math.floor(Date.now() / 30000)}`;
                            const res = await fetch(`${apiBase}/api/market/heatmap-live${qs}`, { signal: ctrl.signal, cache: 'no-store' });
                            clearTimeout(tid);
                            if (res.ok) {
                                const j = await res.json();
                                if (j && j.stocks && Object.keys(j.stocks).length > 0) {
                                    hmData = j;
                                    window._dajavataHeatmapLiveCache = { ts: Date.now(), data: j };
                                }
                            }
                        } catch (e) {
                            clearTimeout(tid);
                        }
                    }
                }
                if (hmData && hmData.stocks) {
                    anySuccess = true;
                    state.liveKrHeatmapTs = Date.now();
                    for (const [cd, q] of Object.entries(hmData.stocks)) {
                        if (!q || !(Number(q.price) > 0)) continue;
                        const upCode = String(cd).toUpperCase();
                        stage1Covered.add(upCode);
                        const r = applyLiveQuoteToPools(upCode, q.price, q.chg, q.marcap_eok);
                        if (r.updated) {
                            changedCodes.set(upCode, r);
                            if (r.promotedPending) anyPromotedPending = true;
                        }
                    }
                }
            }

            // [2단계] 현재 좌측 스크롤 뷰포트 가시권(+상단 15개 버퍼, 최대 45개) 중 미커버 국내 종목 + 미국 종목 일괄 배치 조회
            const listContainer = document.getElementById('cs-stock-list');
            const allCards = listContainer ? Array.from(listContainer.querySelectorAll('.cs-stock-item[data-code]')) : [];
            const visibleCards = [];
            const seenCardEl = new Set();
            if (listContainer && allCards.length > 0) {
                const sTop = listContainer.scrollTop || 0;
                const cHeight = listContainer.clientHeight || 640;
                const vMin = Math.max(0, sTop - 300);
                const vMax = sTop + cHeight + 650;
                for (let i = 0; i < allCards.length && visibleCards.length < 45; i++) {
                    const card = allCards[i];
                    const top = card.offsetTop || 0;
                    const bot = top + (card.offsetHeight || 72);
                    if (bot >= vMin && top <= vMax) {
                        visibleCards.push(card);
                        seenCardEl.add(card);
                    }
                }
                for (let i = 0; i < Math.min(allCards.length, 45) && visibleCards.length < 45; i++) {
                    if (!seenCardEl.has(allCards[i])) {
                        visibleCards.push(allCards[i]);
                        seenCardEl.add(allCards[i]);
                    }
                }
            }
            const krRemain = [];
            const usBatch = [];
            const nowMs = Date.now();
            const busGetQuote = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
                ? window.DajavataLiveQuotes.getStockQuote
                : null;

            visibleCards.forEach(card => {
                const cd = String(card.getAttribute('data-code') || '').trim().toUpperCase();
                if (!cd) return;
                const st = findStockObjectByCode(cd);
                const isOv = isUsStockSafe(st || cd);
                // 먼저 공용 시세 버스(메인 히트맵 KR 35종목 / US 히트맵 포함)에서 최신 시세 선반영
                if (!force && busGetQuote) {
                    const bq = busGetQuote(cd);
                    if (bq && bq.price > 0 && (!st || !st._liveQuoteTs || bq.ts > st._liveQuoteTs)) {
                        const br = applyLiveQuoteToPools(cd, bq.price, bq.chg, bq.marcap_eok, bq.ts);
                        if (br.updated) {
                            anySuccess = true;
                            changedCodes.set(cd, br);
                            if (br.promotedPending) anyPromotedPending = true;
                        }
                    }
                }
                const fresh = !force && st && st._liveQuoteTs && (nowMs - st._liveQuoteTs < 25000);
                if (isOv) {
                    if ((!fresh || (st && st.quoteStatus === 'pending')) && usBatch.length < 45 && !usBatch.includes(cd)) {
                        usBatch.push(cd);
                    }
                } else {
                    if (!stage1Covered.has(cd) && !fresh && krRemain.length < 40 && !krRemain.includes(cd)) {
                        krRemain.push(cd);
                    }
                }
            });

            const batchTasks = [];
            if (krRemain.length > 0) {
                batchTasks.push((async () => {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), 8000);
                    try {
                        const res = await fetch(`${apiBase}/api/stocks/realtime?codes=${encodeURIComponent(krRemain.join(','))}&t=${Date.now()}`, { signal: ctrl.signal, cache: 'no-store' });
                        clearTimeout(tid);
                        if (res.ok) {
                            const j = await res.json();
                            const rmap = (j && j.realtime) || {};
                            const keys = Object.keys(rmap);
                            if (keys.length > 0) {
                                anySuccess = true;
                                if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                                    window.DajavataLiveQuotes.upsertQuotes(rmap, { source: 'scanner-list', market: 'KR' });
                                }
                            }
                            for (const [cd, q] of Object.entries(rmap)) {
                                if (!q || !(Number(q.current_price) > 0)) continue;
                                const upCode = String(cd).toUpperCase();
                                const r = applyLiveQuoteToPools(upCode, q.current_price, q.day1, null);
                                if (r.updated) {
                                    changedCodes.set(upCode, r);
                                    if (r.promotedPending) anyPromotedPending = true;
                                }
                            }
                        }
                    } catch (e) {
                        clearTimeout(tid);
                    }
                })());
            }
            if (usBatch.length > 0) {
                batchTasks.push((async () => {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), 11000);
                    try {
                        const res = await fetch(`${apiBase}/api/stocks/realtime-us?codes=${encodeURIComponent(usBatch.join(','))}&t=${Date.now()}`, { signal: ctrl.signal, cache: 'no-store' });
                        clearTimeout(tid);
                        if (res.ok) {
                            const j = await res.json();
                            const rmap = (j && j.realtime) || {};
                            const keys = Object.keys(rmap);
                            if (keys.length > 0) {
                                anySuccess = true;
                                if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                                    window.DajavataLiveQuotes.upsertQuotes(rmap, { source: 'scanner-list', market: 'US' });
                                }
                            }
                            for (const [cd, q] of Object.entries(rmap)) {
                                const px = q && (q.current_price || q.price);
                                if (!px || !(Number(px) > 0)) continue;
                                const chg = q.day1 !== undefined ? q.day1 : q.chg;
                                const upCode = String(cd).toUpperCase();
                                const r = applyLiveQuoteToPools(upCode, px, chg, null);
                                if (r.updated) {
                                    changedCodes.set(upCode, r);
                                    if (r.promotedPending) anyPromotedPending = true;
                                }
                            }
                        }
                    } catch (e) {
                        clearTimeout(tid);
                    }
                })());
            }
            if (batchTasks.length > 0) {
                await Promise.allSettled(batchTasks);
            }

            // [3단계] 스크롤 유지 인플레이스 DOM 갱신 + 상태 배지 업데이트
            const patchedDom = patchVisibleStockCardsInDom(changedCodes);
            if (anyPromotedPending && !state.searchQuery) {
                updateStrategyCounts();
            }
            if (manual && state.stockSort && state.stockSort !== 'default' && changedCodes.size > 0) {
                const listEl = document.getElementById('cs-stock-list');
                const prevScrollTop = listEl ? listEl.scrollTop : 0;
                updateStockList({ skipAutoSelect: true });
                if (listEl) listEl.scrollTop = prevScrollTop;
            }

            const krOpen = isMarketCurrentlyOpen(false);
            const usOpen = isMarketCurrentlyOpen(true);
            const anyOpen = (state.marketFilter === 'overseas') ? usOpen : (krOpen || usOpen);
            state.liveListLastAttemptTs = Date.now();
            const fmtTsKst = (ms) => {
                try {
                    return new Intl.DateTimeFormat('ko-KR', {
                        timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                    }).format(new Date(ms));
                } catch (e) { return formatKstHmsNow(); }
            };
            if (anySuccess) {
                state.liveListLastSyncTs = Date.now();
                state.liveListLastSuccessTs = state.liveListLastSyncTs;
                const tStr = fmtTsKst(state.liveListLastSuccessTs);
                if (anyOpen) {
                    setLiveSyncStatusUi('is-live', `실시간 ${tStr}`);
                } else {
                    setLiveSyncStatusUi('is-closed', `종가 ${tStr.slice(0, 5)} 기준`);
                }
                if (manual) {
                    showScannerToast(`최신 시세 동기화 완료 (${changedCodes.size}종목 반영 · 화면 ${patchedDom}건 갱신)`);
                }
            } else if (!state.liveListLastSuccessTs && !state.liveListLastSyncTs) {
                setLiveSyncStatusUi('is-fallback', '스냅샷 기준');
                if (manual) showScannerToast('실시간 시세 서버 응답이 지연되어 스냅샷을 유지합니다.');
            } else {
                // [P1-07] 갱신 실패 시 현재 시각으로 덮어쓰지 않고 직전 성공 시각(lastSuccessTs) 정직 보존
                const lastOkMs = state.liveListLastSuccessTs || state.liveListLastSyncTs;
                const okStr = fmtTsKst(lastOkMs);
                setLiveSyncStatusUi('is-fallback', anyOpen ? `직전 성공 ${okStr} (갱신 지연)` : `종가 ${okStr.slice(0, 5)} (지연)`);
                if (manual) showScannerToast(`실시간 시세 갱신 실패 · 직전 성공 시세(${okStr})를 유지합니다.`);
            }
            return changedCodes.size;
        } finally {
            state.liveListSyncInFlight = false;
            const btnEl = document.getElementById('cs-btn-refresh-list-quotes');
            if (btnEl) {
                btnEl.classList.remove('is-spinning');
                btnEl.disabled = false;
            }
            const queuedOpts = state._queuedLiveSyncOpts;
            state._queuedLiveSyncOpts = null;
            if (queuedOpts) {
                setTimeout(() => syncScannerListLiveQuotes(queuedOpts), 0);
            }
        }
    }

    function startScannerLivePoll() {
        if (state.liveListPollTimer) return;
        state.liveListPollTimer = setInterval(() => {
            if (!isScannerVisible() || document.hidden) return;
            const krOpen = isMarketCurrentlyOpen(false);
            const usOpen = isMarketCurrentlyOpen(true);
            if (!krOpen && !usOpen) return;
            syncScannerListLiveQuotes({ force: false });
        }, 30000);
    }

    function stopScannerLivePoll() {
        if (state.liveListPollTimer) {
            clearInterval(state.liveListPollTimer);
            state.liveListPollTimer = null;
        }
    }

    function updateStockList(opts = {}) {
        const listContainer = document.getElementById('cs-stock-list');
        const countSpan = document.getElementById('cs-filtered-count');
        if (!listContainer) return;
        // [P2-02] 리스트 갱신 시 기존 스크롤 위치 보존
        const _savedListScrollTop = (!state.searchQuery) ? (listContainer.scrollTop || 0) : 0;

        // 시장 필터별 소스 데이터 선택
        const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
        let source = getCurrentMarketSourceList();

        // 검색어가 있을 경우 국내 4,292개 + 미국 전 종목 유니버스 + 자유 티커 검색 적극 탐색
        if (state.searchQuery) {
            const query = state.searchQuery;
            const upperQ = query.toUpperCase();

            // 1. 국내 4,200개 풀 검색
            let universeMatches = [];
            if (state.universeStocks && state.universeStocks.length > 0) {
                universeMatches = state.universeStocks
                    .filter(s => String(s.name || '').toLowerCase().includes(query) || String(s.code || '').toLowerCase().includes(query))
                    .slice(0, 35)
                    .map(s => {
                        const rawPx = Number(s.current_price);
                        const hasPx = Number.isFinite(rawPx) && rawPx > 0;
                        const price = hasPx ? rawPx : null;
                        const hasDay1 = s.day1 != null && Number.isFinite(Number(s.day1));
                        const chg = hasDay1 ? Number(s.day1) : null;
                        const det = classifyDeterministicStrategy(s, false);
                        return {
                            code: s.code,
                            name: s.name,
                            market: resolveKrMarket(s),
                            price: price,
                            change: (hasPx && chg !== null) ? Math.round(price * (chg / 100)) : 0,
                            changeRate: chg,
                            dailyChangeRate: chg,
                            _hasLiveDay1: hasDay1,
                            quoteStatus: hasPx ? 'snapshot' : 'pending',
                            verificationLevel: hasPx ? 'candidate' : 'pending',
                            volume: '실시간',
                            tradeAmount: formatKrMarcapLabel(s.marcap),
                            marcap: Number(s.marcap) > 0 ? Number(s.marcap) : 0,
                            strategy: det.strategy,
                            strategyName: det.strategyName,
                            theme: '코스피/코스닥 검색 종목',
                            signalStatus: (chg !== null && chg < 0) ? 'warn' : 'good',
                            signalText: det.signalText,
                            signalBasis: det.signalBasis,
                            signalUpdatedAt: det.signalUpdatedAt,
                            stopPrice: hasPx ? Math.round(price * 0.96) : 0,
                            targetPrice: hasPx ? Math.round(price * 1.08) : 0,
                            briefing: {
                                reason: null,
                                tradePlan: hasPx
                                    ? `현재가 ${price.toLocaleString()}원 기준 손절가 약 ${Math.round(price * 0.96).toLocaleString()}원입니다.`
                                    : '실시간 캔들 로딩 후 지지/손절가를 자동 계산합니다.',
                                supplyFlow: null
                            }
                        };
                    });
            }

            // 2. 미국 전 종목 풀 검색 (티커 정확 일치 최우선 정렬)
            const overseasMatches = usPool
                .filter(s => s.name.toLowerCase().includes(query) || s.code.toLowerCase().includes(query) || (s.theme || '').toLowerCase().includes(query))
                .sort((a, b) => {
                    const aExact = a.code.toUpperCase() === upperQ ? 1 : 0;
                    const bExact = b.code.toUpperCase() === upperQ ? 1 : 0;
                    if (aExact !== bExact) return bExact - aExact;
                    const aStarts = a.code.toUpperCase().startsWith(upperQ) ? 1 : 0;
                    const bStarts = b.code.toUpperCase().startsWith(upperQ) ? 1 : 0;
                    return bStarts - aStarts;
                })
                .slice(0, 60);

            // 3. 미국 전 종목 자유 티커 동적 생성 (풀에 없는 미국 티커를 입력해도 즉시 차트 진입 가능 · 미조회 시가 $100 금지)
            if (/^[A-Z]{1,5}([.-][A-Z])?$/.test(upperQ) && !usPool.some(s => s.code.toUpperCase() === upperQ)) {
                const dynamicUs = createUsStockEntry({
                    code: upperQ,
                    name: upperQ,
                    market: 'US MARKET',
                    price: null,
                    changeRate: null,
                    theme: '미국 나스닥/뉴욕 실시간 티커 조회'
                }, 0);
                overseasMatches.unshift(dynamicUs);
            }

            const matchedCodes = new Set([...universeMatches, ...overseasMatches].map(m => m.code));
            const existingMatches = source.filter(s =>
                (s.name.toLowerCase().includes(query) || s.code.toLowerCase().includes(query)) && !matchedCodes.has(s.code)
            );

            source = [...overseasMatches, ...universeMatches, ...existingMatches];
        }

        // 전략 필터 칩 실시간 집계 동기화 (미조회/가격 미확인 pending 종목은 기술적 전략 집계에서 제외)
        if (!state.searchQuery) {
            updateStrategyCounts(source);
        }

        // 전략 필터링
        let filtered = source.filter(stock => {
            if (!state.searchQuery && state.selectedStrategy !== 'all') {
                if (stock.quoteStatus === 'pending' || stock.price === null || stock.price === undefined || !Number.isFinite(Number(stock.price))) {
                    return false;
                }
                if (stock.strategy !== state.selectedStrategy) {
                    return false;
                }
            }
            if (state.searchQuery) {
                const matchName = stock.name.toLowerCase().includes(state.searchQuery);
                const matchCode = stock.code.toLowerCase().includes(state.searchQuery);
                const matchTheme = (stock.theme || '').toLowerCase().includes(state.searchQuery);
                return matchName || matchCode || matchTheme;
            }
            return true;
        });

        // [P0-08 / U-2] 검색 시 3계층 정확 일치 우선순위(① 코드/티커 정확 일치 -> ② 종목명 정확 일치 -> ③ 전방/부분 일치) 보장 후 그룹 내부에서만 정렬 적용
        const isPend = (st) => !st || st.quoteStatus === 'pending' || st.price === null || st.price === undefined || !Number.isFinite(Number(st.price));
        const getChgNum = (st) => {
            const v = (st && st.dailyChangeRate !== undefined && st.dailyChangeRate !== null)
                ? Number(st.dailyChangeRate)
                : ((st && st.changeRate !== undefined && st.changeRate !== null) ? Number(st.changeRate) : null);
            return (v !== null && Number.isFinite(v)) ? v : null;
        };
        const qLower = state.searchQuery ? state.searchQuery.trim().toLowerCase() : '';
        const qUpper = qLower ? qLower.toUpperCase() : '';
        const getSearchTier = (st) => {
            if (!qLower || !st) return 3;
            const cUp = String(st.code || '').trim().toUpperCase();
            const nLo = String(st.name || '').trim().toLowerCase();
            if (cUp === qUpper) return 0; // 1계층: 코드/티커 정확 일치
            if (nLo === qLower) return 1; // 2계층: 종목명 정확 일치
            if (cUp.startsWith(qUpper) || nLo.startsWith(qLower)) return 2; // 3계층(전방 일치)
            return 3; // 3계층(부분 일치)
        };

        if (qLower || (state.stockSort && state.stockSort !== 'default')) {
            filtered = [...filtered].sort((a, b) => {
                if (qLower) {
                    const tA = getSearchTier(a), tB = getSearchTier(b);
                    if (tA !== tB) return tA - tB;
                }
                const pA = isPend(a), pB = isPend(b);
                if (pA !== pB) return pA ? 1 : -1;
                if (state.stockSort === 'chg_desc' || state.stockSort === 'chg_asc') {
                    const cA = getChgNum(a), cB = getChgNum(b);
                    if (cA === null && cB === null) return 0;
                    if (cA === null) return 1;
                    if (cB === null) return -1;
                    return state.stockSort === 'chg_desc' ? (cB - cA) : (cA - cB);
                }
                if (state.stockSort === 'marcap') {
                    const mA = parseStockMarcapScore(a), mB = parseStockMarcapScore(b);
                    if (mA === mB) return 0;
                    if (mA <= 0) return 1;
                    if (mB <= 0) return -1;
                    return mB - mA;
                }
                return 0;
            });
        }

        // 렌더링 성능을 위해 화면에는 상위 250개 렌더링 (검색 시 상위 120개)
        const displayList = state.searchQuery ? filtered.slice(0, 120) : filtered.slice(0, 250);

        if (countSpan) countSpan.textContent = filtered.length.toLocaleString();
        const metaWrap = document.getElementById('cs-filtered-meta-wrap');
        if (metaWrap) {
            const krDb = (state.universeStocks && state.universeStocks.length) || 0;
            const usDb = (state.overseasUniverse && state.overseasUniverse.length) || OVERSEAS_STOCKS.length;
            metaWrap.title = `검색 DB: 국내 ${krDb > 0 ? krDb.toLocaleString() : '로딩중'} + 미국 ${usDb.toLocaleString()} (전체 티커 직접 조회 지원) / 현재 포착: ${filtered.length.toLocaleString()}종목 / 화면 표시: ${displayList.length}행`;
            metaWrap.innerHTML = filtered.length > displayList.length
                ? `포착 <strong id="cs-filtered-count">${filtered.length.toLocaleString()}</strong>개 <span style="opacity:0.75; font-size:10.5px;">(상위 ${displayList.length} 표시)</span>`
                : `포착 종목 <strong id="cs-filtered-count">${filtered.length.toLocaleString()}</strong>개`;
        }

        if (displayList.length === 0) {
            const emptyMsg = state.marketFilter === 'watchlist' && !state.searchQuery
                ? '관심종목이 비어 있습니다.<br><span style="font-size:11.5px; opacity:0.8;">차트 상단의 <strong>☆ 관심종목</strong> 버튼으로 종목을 추가해보세요.</span>'
                : '조건에 맞는 포착 종목이 없습니다.';
            listContainer.innerHTML = `
                <div style="padding: 40px 16px; text-align: center; color: var(--cs-text-muted); font-size: 13px; line-height: 1.55;">
                    ${emptyMsg}
                </div>
            `;
            return;
        }

        const hasSelected = filtered.some(s => s.code === state.selectedStockCode);
        // 검색 입력 중이거나 URL 딥링크·외부 호출로 특정 종목이 이미 지정된 상태에서는 첫 번째 종목으로 강제 덮어쓰지 않음
        if (!hasSelected && !opts.skipAutoSelect && !state.searchQuery && !state.selectedStockCode && displayList.length > 0) {
            state.selectedStockCode = displayList[0].code;
            selectStock(state.selectedStockCode);
        }

        const qCacheMap = readScannerQuantCache();
        listContainer.innerHTML = displayList.map(stock => {
            const isPending = stock.quoteStatus === 'pending' || stock.price === null || stock.price === undefined || !Number.isFinite(Number(stock.price));
            const rawChg = stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null ? Number(stock.dailyChangeRate)
                : (stock.changeRate !== undefined && stock.changeRate !== null ? Number(stock.changeRate) : null);
            const hasChg = !isPending && rawChg !== null && Number.isFinite(rawChg);
            const isUp = hasChg ? rawChg >= 0 : true;
            const colorClass = hasChg ? (isUp ? 'text-up' : 'text-down') : '';
            const sign = (hasChg && isUp) ? '+' : '';
            const isActive = stock.code === state.selectedStockCode ? 'active' : '';
            const isOverseas = isUsStockSafe(stock);
            const ariaLabel = formatUsDisplayName(stock.name, stock.code);
            const qBadgeHtml = buildQuantMicroBadgeHtml(qCacheMap[String(stock.code || '').trim().toUpperCase()]);
            const verifyPillHtml = isPending
                ? '<span class="cs-verify-pill is-pending">분석 대기</span>'
                : (stock.verificationLevel === 'verified'
                    ? '<span class="cs-verify-pill is-verified">✓ 실측 검증</span>'
                    : '<span class="cs-verify-pill is-candidate">후보</span>');

            return `
                <div class="cs-stock-item ${isActive}" data-code="${escCsHtml(stock.code)}" role="button" tabindex="0" aria-label="${escCsHtml(ariaLabel)}">
                    <div class="cs-stock-item-top">
                        <div class="cs-stock-item-name">
                            <span>${escCsHtml(stock.name)}</span>
                            <span class="cs-stock-market">${escCsHtml(stock.market)}</span>
                        </div>
                        <div class="cs-stock-item-price ${isPending ? 'cs-price-pending' : colorClass}">
                            ${isPending ? '조회 대기' : formatPrice(stock.price, isOverseas)}
                        </div>
                    </div>
                    <div class="cs-stock-item-top">
                        <div class="cs-stock-item-mid">
                            <span class="cs-theme-badge">${escCsHtml(stock.theme)}</span>
                        </div>
                        <div class="cs-stock-item-chg ${isPending ? 'cs-chg-pending' : colorClass}">
                            ${hasChg ? `${sign}${rawChg.toFixed(2)}%` : '-'}
                        </div>
                    </div>
                    <div class="cs-stock-item-bottom">
                        <span class="cs-signal-badge ${escCsHtml(isPending ? 'pending' : stock.signalStatus)}">
                            <i class="ph-fill ${isPending ? 'ph-hourglass' : 'ph-check-circle'}"></i> ${escCsHtml(isPending ? '분석 대기' : stock.signalText)}
                        </span>
                        <span class="cs-stock-item-bottom-meta" style="display:inline-flex; align-items:center; gap:5px;">
                            ${qBadgeHtml}
                            ${verifyPillHtml}
                            <span class="cs-trade-amt">${escCsHtml(stock.tradeAmount || '실시간')}</span>
                        </span>
                    </div>
                </div>
            `;
        }).join('');

        listContainer.querySelectorAll('.cs-stock-item').forEach(item => {
            item.addEventListener('click', () => {
                const code = item.getAttribute('data-code');
                selectStock(code);
            });
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const code = item.getAttribute('data-code');
                    selectStock(code);
                }
            });
        });
        if (_savedListScrollTop > 0) {
            listContainer.scrollTop = _savedListScrollTop;
        }
    }

    // -------------------------------------------------------------
    // 12. 단일 종목 선택 & 차트/지표/브리핑 갱신
    // -------------------------------------------------------------
    let selectStockSeq = 0;
    async function selectStock(code, optionalName = '', opts = {}) {
        if (!code) return;
        if (typeof state._cancelDraggingPosLine === 'function') state._cancelDraggingPosLine();
        state._draggingPosLine = null;
        state.lastCompareAlpha = null;
        state.lastCompareLabel = '';
        closeMyPosPopover();
        if (state.replayMode) stopBarReplay();
        const mySeq = ++selectStockSeq;
        // [P1-08] 종목 전환 시 진행 중인 비교 오버레이 비동기 응답 즉시 무효화
        compareReqSeq++;
        const cleanCode = String(code).trim().toUpperCase();
        const prevSelectedCode = state.selectedStockCode || '';
        const isNewStock = cleanCode !== prevSelectedCode;
        state.isLoadingChart = true;
        state.selectedDrawingIdx = -1;
        state.jumpHighlight = null;
        if (state._jumpHighlightTimer) {
            clearTimeout(state._jumpHighlightTimer);
            state._jumpHighlightTimer = null;
        }
        if (state._jumpHighlightRaf) {
            cancelAnimationFrame(state._jumpHighlightRaf);
            state._jumpHighlightRaf = null;
        }
        // [v114 B-3] 종목 또는 주기 변경 시 타임라인·보조지표 표 펼침 상태를 기본 10건으로 안전 초기화
        if (isNewStock || (opts && opts.fromTfChange)) {
            state.tlExpanded = false;
            state.qlBottomExpanded = false;
        }
        if (state.currentInvestorFlows && state.currentInvestorFlows.code !== cleanCode) {
            state.currentInvestorFlows = null;
        }
        const selBarEl = document.getElementById('cs-draw-sel-bar');
        if (selBarEl) selBarEl.style.display = 'none';
        const prevLoadedCode = state._drawingsLoadedFor || '';
        if (prevLoadedCode && prevLoadedCode !== cleanCode) {
            saveUserDrawingsForStock(prevLoadedCode, state.userDrawings);
            state.userDrawings = loadUserDrawingsForStock(cleanCode);
            state.multiPoints = [];
            state._drawingsLoadedFor = cleanCode;
            syncDrawingCountBadge();
        } else if (!prevLoadedCode) {
            if (!state.userDrawings || state.userDrawings.length === 0) {
                state.userDrawings = loadUserDrawingsForStock(cleanCode);
            }
            state._drawingsLoadedFor = cleanCode;
            syncDrawingCountBadge();
        }

        // [C-5 / C-6] popstate 또는 URL 부팅의 tfOverride 우선 적용 (이전 종목 워크스페이스 오염 방지)
        const tfOverrideNorm = (opts && opts.tfOverride) ? normalizeTfParam(opts.tfOverride) : null;
        if (tfOverrideNorm) {
            state.activeTimeframe = tfOverrideNorm;
            syncTimeframeUi(tfOverrideNorm);
        }

        // [U-04] 종목별 마지막 워크스페이스(TF · 로그 스케일) 자동 복원 (URL tf= 또는 tfOverride 명시 시 TF 복원 제외)
        if (!opts.fromTfChange && !state._urlTfOverride) {
            const savedWs = getStockWorkspace(cleanCode);
            if (savedWs) {
                if (!tfOverrideNorm && savedWs.tf && normalizeTfParam(savedWs.tf) && isNewStock) {
                    const restoredTf = normalizeTfParam(savedWs.tf);
                    if (restoredTf && restoredTf !== state.activeTimeframe) {
                        state.activeTimeframe = restoredTf;
                        syncTimeframeUi(restoredTf);
                    }
                }
                if (typeof savedWs.logScale === 'boolean' && savedWs.logScale !== state.logScale) {
                    state.logScale = savedWs.logScale;
                    const chkLog = document.getElementById('cs-chk-log-scale');
                    const logLbl = document.getElementById('cs-log-master-label');
                    if (chkLog) chkLog.checked = state.logScale;
                    if (logLbl) logLbl.classList.toggle('active', state.logScale);
                }
            }
        }
        if (state._urlTfOverride) {
            state._urlTfOverride = false;
        }

        state.selectedStockCode = cleanCode;
        // [M-03 & C-5] 종목 변경 시 브라우저 URL 동기화 (skipUrlSync === true 시 _dajavataUpdateUrlState 호출 금지)
        if (opts && opts.skipUrlSync === true) {
            state._lastUrlCode = cleanCode;
            state._lastUrlTf = state.activeTimeframe;
        } else if (isScannerVisible() && typeof window._dajavataUpdateUrlState === 'function') {
            if (state._lastUrlCode && state._lastUrlCode !== cleanCode) {
                window._dajavataUpdateUrlState({ view: 'scanner', code: cleanCode, tf: state.activeTimeframe }, false);
            }
            state._lastUrlCode = cleanCode;
            state._lastUrlTf = state.activeTimeframe;
        } else if (!state._lastUrlCode) {
            state._lastUrlCode = cleanCode;
            state._lastUrlTf = state.activeTimeframe;
        }

        const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
        let stock = state.stocksList.find(s => s.code === cleanCode)
            || usPool.find(s => s.code === cleanCode)
            || (state.watchlistStockCache && state.watchlistStockCache[cleanCode])
            || OVERSEAS_STOCKS.find(s => s.code === cleanCode);

        // 전 종목 풀(universeStocks 또는 window.allStocks)에서 실시간 가격 및 시총 최신 동기화
        const krPool = (state.universeStocks && state.universeStocks.length > 0)
            ? state.universeStocks
            : (Array.isArray(window.allStocks) ? window.allStocks : null);
        if (krPool) {
            const u = krPool.find(s => s && String(s.code).toUpperCase() === cleanCode);
            if (u && Number(u.current_price) > 0) {
                const livePrice = Number(u.current_price);
                const hasLiveDay1 = u.day1 != null && Number.isFinite(Number(u.day1));
                const liveChg = hasLiveDay1 ? Number(u.day1) : (stock && stock.changeRate != null ? stock.changeRate : null);
                if (stock) {
                    stock.price = livePrice;
                    if (liveChg !== null) {
                        stock.changeRate = liveChg;
                        stock.dailyChangeRate = liveChg;
                        stock._hasLiveDay1 = true;
                        stock.change = Math.round(livePrice * (liveChg / 100));
                    }
                    if (u._liveQuoteTs) stock._liveQuoteTs = u._liveQuoteTs;
                    if (u._liveNaverDay1 !== undefined) stock._liveNaverDay1 = u._liveNaverDay1;
                    else if (u._liveLocked && liveChg !== null && Number.isFinite(liveChg)) stock._liveNaverDay1 = liveChg;
                    if (u.marcap) {
                        stock.tradeAmount = formatKrMarcapLabel(u.marcap);
                        stock.marcap = Number(u.marcap);
                    }
                    stock.stopPrice = Math.round(livePrice * 0.965);
                    stock.targetPrice = Math.round(livePrice * 1.09);
                } else {
                    stock = {
                        code: u.code,
                        name: u.name,
                        market: resolveKrMarket(u),
                        price: livePrice,
                        change: liveChg !== null ? Math.round(livePrice * (liveChg / 100)) : 0,
                        changeRate: liveChg,
                        dailyChangeRate: liveChg,
                        _hasLiveDay1: hasLiveDay1,
                        _liveQuoteTs: u._liveQuoteTs || 0,
                        _liveNaverDay1: u._liveNaverDay1 !== undefined ? u._liveNaverDay1 : (u._liveLocked && liveChg !== null && Number.isFinite(liveChg) ? liveChg : undefined),
                        volume: '실시간',
                        tradeAmount: formatKrMarcapLabel(u.marcap),
                        marcap: Number(u.marcap) > 0 ? Number(u.marcap) : 0,
                        strategy: 'support-bounce',
                        strategyName: '추세 지지선 반등',
                        theme: '코스피/코스닥 종목',
                        signalStatus: (liveChg !== null && liveChg < 0) ? 'warn' : 'good',
                        signalText: '실시간 연동',
                        stopPrice: Math.round(livePrice * 0.96),
                        targetPrice: Math.round(livePrice * 1.08),
                        briefing: {
                            reason: `네이버 실시간 증권 API를 통해 ${u.name}(${u.code})의 실시간 캔들 차트와 지지선을 분석합니다.`,
                            tradePlan: `현재가 ${livePrice.toLocaleString()}원 기준 손절가 약 ${Math.round(livePrice * 0.96).toLocaleString()}원입니다.`,
                            supplyFlow: `최근 시장 수급 현황을 바탕으로 연동된 종목입니다.`
                        }
                    };
                }
            }
        }

        // 미국/해외 임의 티커가 기존 리스트에 없을 경우 즉시 동적 생성하여 모든 미국 종목 100% 차트 오픈 보장 (미조회 시 $100 기본값 금지)
        if (!stock && isUsStockSafe(cleanCode)) {
            stock = createUsStockEntry({
                code: cleanCode,
                name: optionalName || cleanCode,
                market: 'US MARKET',
                price: null,
                changeRate: null,
                theme: '미국 나스닥/뉴욕 상장 종목'
            }, 0);
            state.overseasUniverse.unshift(stock);
        }

        // 국내 종목이 universeStocks 로드 완료 전에 딥링크/브리핑에서 호출된 경우에도 즉시 동적 엔트리로 차트 로드 보장
        if (!stock && !isUsStockSafe(cleanCode)) {
            stock = {
                code: cleanCode,
                name: optionalName || cleanCode,
                market: resolveKrMarket({ code: cleanCode }),
                price: 0,
                change: 0,
                changeRate: 0,
                dailyChangeRate: 0,
                volume: '실시간',
                tradeAmount: '-',
                strategy: 'support-bounce',
                strategyName: '추세 지지선 반등',
                theme: '코스피/코스닥 종목',
                signalStatus: 'good',
                signalText: '실시간 연동',
                stopPrice: 0,
                targetPrice: 0,
                briefing: {
                    reason: `${optionalName || cleanCode}(${cleanCode}) 실시간 캔들 차트와 지지선을 분석합니다.`,
                    tradePlan: `실시간 캔들 로딩 후 지지/손절가를 자동 계산합니다.`,
                    supplyFlow: `시장 수급 데이터 연동 중입니다.`
                }
            };
        }

        if (!stock) {
            state.isLoadingChart = false;
            return;
        }
        state.currentStock = stock;

        document.querySelectorAll('.cs-stock-item').forEach(item => {
            if (item.getAttribute('data-code') === cleanCode) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        // 로딩 인디케이터(0.35초 이상 소요 시에만 자연스럽게 표시)
        const chartWrapEl = document.getElementById('cs-chart-wrapper');
        let loadBanner = document.getElementById('cs-chart-loading-pill');
        let loadTimer = setTimeout(() => {
            if (mySeq !== selectStockSeq || !chartWrapEl) return;
            if (!loadBanner) {
                loadBanner = document.createElement('div');
                loadBanner.id = 'cs-chart-loading-pill';
                loadBanner.style.cssText = 'position:absolute; top:14px; left:50%; transform:translateX(-50%); z-index:30; background:rgba(15,23,42,0.92); border:1px solid rgba(56,189,248,0.45); color:#e2e8f0; padding:7px 14px; border-radius:999px; font-size:12px; font-weight:700; box-shadow:0 8px 24px rgba(0,0,0,0.45); pointer-events:none;';
                chartWrapEl.appendChild(loadBanner);
            }
            loadBanner.textContent = `⏳ ${stock.name} 실시간 캔들 데이터 불러오는 중...`;
            loadBanner.style.display = 'block';
        }, 350);

        // 캔들 데이터셋 로드 (빠른 연속 클릭 시 이전 종목 응답 무시)
        const dataset = await fetchLiveChartDataset(stock, state.activeTimeframe);
        clearTimeout(loadTimer);
        // [P1-08] 최신 요청만 로딩 배너 해제 (구요청이 신규 종목 로딩 스피너를 끄는 현상 차단)
        if (mySeq !== selectStockSeq) return;
        const existingPill = document.getElementById('cs-chart-loading-pill');
        if (existingPill) existingPill.style.display = 'none';

        // 모든 실시간 API 응답 지연 시 가짜 사인파 차트 대신 정직한 재시도 안내 표시
        if (dataset.isUnavailable || !dataset.candles || dataset.candles.length === 0) {
            state.isLoadingChart = false;
            renderStockHeader(stock, dataset);
            const tvBox = document.getElementById('cs-tv-chart');
            if (tvBox) {
                if (state.chartInstance) {
                    try { state.chartInstance.remove(); } catch (e) {}
                    state.chartInstance = null;
                }
                tvBox.innerHTML = `
                    <div class="cs-api-error-box">
                        <i class="ph-fill ph-cloud-warning" style="font-size:38px; color:#d97706;"></i>
                        <div class="cs-api-error-title">실시간 차트 서버 응답이 일시 지연되고 있습니다</div>
                        <div class="cs-api-error-desc">
                            왜곡된 가상 캔들을 표시하지 않도록 보호 중입니다. 무료 백엔드 웨이크업이 완료되면 실제 시세 캔들이 바로 로드됩니다.
                        </div>
                        <button type="button" id="cs-btn-retry-chart" style="margin-top:4px; padding:8px 18px; border-radius:8px; background:#2563eb; color:#fff; border:none; font-size:13px; font-weight:700; cursor:pointer;">
                            🔄 실시간 차트 다시 불러오기
                        </button>
                    </div>
                `;
                const rBtn = tvBox.querySelector('#cs-btn-retry-chart');
                if (rBtn) rBtn.addEventListener('click', () => selectStock(stock.code, stock.name));
            }
            return;
        }

        state.currentCandles = dataset.candles;
        state.loadedStockCode = stock.code;
        state.isLoadingChart = false;
        state.currentDatasetMeta = dataset.meta || {
            requestedTf: state.activeTimeframe,
            actualTf: state.activeTimeframe,
            provider: dataset.isOverseas ? 'US 시세 API' : 'KRX 시세 API',
            lastBarKst: dataset.candles && dataset.candles.length ? formatLastBarKst(dataset.candles[dataset.candles.length - 1].time) : '',
            isFallbackDaily: false,
            isCloseOnly: false
        };
        const actualTfLoaded = state.currentDatasetMeta.actualTf || state.activeTimeframe;
        const finalityInfo = evaluateLastCandleFinality(
            dataset.candles,
            actualTfLoaded,
            !!dataset.isIntraday && !state.currentDatasetMeta.isFallbackDaily,
            !!dataset.isOverseas
        );
        state.lastCandleFinality = finalityInfo;
        state.lastCandleIsForming = finalityInfo.isForming;

        // ICT 및 RSI 알고리즘 연산 (고확률 모드 state.strictMode 반영)
        state.currentICTZones = calculateICTConcepts(dataset.candles, state.strictMode);
        state.currentICTSignals = calculateICTSignals(dataset.candles);
        state.currentHTSSignals = calculateHTSSignals(dataset.candles);
        state.currentRSIInfo = computeHTSRSI(dataset.candles, 14);
        if (window.ChartQuantLab && typeof window.ChartQuantLab.onCandlesLoaded === 'function') {
            window.ChartQuantLab.onCandlesLoaded(
                dataset.candles,
                stock,
                dataset.isOverseas,
                actualTfLoaded,
                state.currentDatasetMeta
            );
            if (Array.isArray(state._pendingAutoIndicators) && state._pendingAutoIndicators.length) {
                const pendingInds = state._pendingAutoIndicators.slice();
                state._pendingAutoIndicators = null;
                if (typeof window.ChartQuantLab.applyCustomKeys === 'function') {
                    window.ChartQuantLab.applyCustomKeys(pendingInds);
                }
            } else if (state._pendingPreset) {
                const pendingP = state._pendingPreset;
                state._pendingPreset = '';
                window.ChartScanner.applyQuantPreset(pendingP);
            }
        }
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.onCandlesLoaded === 'function') {
            window.ChartQuantLabV2.onCandlesLoaded(
                dataset.candles,
                stock,
                dataset.isOverseas,
                actualTfLoaded,
                state.currentDatasetMeta
            );
        }
        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.onCandlesLoaded === 'function') {
            window.ChartFormulaStudio.onCandlesLoaded(
                dataset.candles,
                stock,
                dataset.isOverseas,
                actualTfLoaded
            );
        }

        // [C-01, H-04, U-02] 실제 캔들 분석 완료 후 후보/대기 상태를 '✓ 실측 검증'으로 업그레이드 & 고정 대표 문구 제거
        if (dataset.candles && dataset.candles.length >= 5) {
            const activeZones = state.currentICTZones.filter(z => z.active);
            const bullZones = activeZones.filter(z => z.type.includes('Bullish'));
            const bearZones = activeZones.filter(z => z.type.includes('Bearish'));
            const rsiValStr = (state.currentRSIInfo && state.currentRSIInfo.latestRSI !== null)
                ? String(state.currentRSIInfo.latestRSI)
                : '산출 불가 (보합)';
            const pStr = formatPrice(stock.price, dataset.isOverseas);
            const stopStr = formatPrice(stock.stopPrice, dataset.isOverseas);
            const targetStr = formatPrice(stock.targetPrice, dataset.isOverseas);

            const nearestSupportZone = bullZones.length > 0 ? bullZones[bullZones.length - 1] : null;
            const nearestResistZone = bearZones.length > 0 ? bearZones[bearZones.length - 1] : null;

            const verifiedCls = classifyCandleBasedStrategy(
                stock,
                dataset.candles,
                state.currentICTZones,
                state.currentRSIInfo,
                state.currentICTSignals,
                state.currentHTSSignals,
                dataset.isOverseas
            );
            const wasPending = stock.verificationLevel === 'pending' || stock.quoteStatus === 'pending';
            stock.verificationLevel = 'verified';
            stock.quoteStatus = 'verified';
            if (verifiedCls) {
                stock.strategy = verifiedCls.strategy;
                stock.strategyId = verifiedCls.strategyId;
                stock.strategyName = verifiedCls.strategyName;
                stock.signalText = verifiedCls.signalText;
                stock.signalStatus = verifiedCls.signalStatus;
                stock.aiReason = verifiedCls.aiReason;
            }
            const syncVerifiedToEntry = (entry) => {
                if (!entry) return;
                entry.verificationLevel = 'verified';
                entry.quoteStatus = 'verified';
                entry.price = stock.price;
                entry.changeRate = stock.changeRate;
                entry.dailyChangeRate = stock.dailyChangeRate;
                entry.prevClose = stock.prevClose;
                if (stock._liveQuoteTs) entry._liveQuoteTs = stock._liveQuoteTs;
                if (stock._liveNaverDay1 !== undefined) entry._liveNaverDay1 = stock._liveNaverDay1;
                if (stock._krxCandleDay1 !== undefined) entry._krxCandleDay1 = stock._krxCandleDay1;
                if (verifiedCls) {
                    entry.strategy = verifiedCls.strategy;
                    entry.strategyId = verifiedCls.strategyId;
                    entry.strategyName = verifiedCls.strategyName;
                    entry.signalText = verifiedCls.signalText;
                    entry.signalStatus = verifiedCls.signalStatus;
                    entry.aiReason = verifiedCls.aiReason;
                }
            };
            syncVerifiedToEntry(state.stocksList.find(s => s.code === stock.code));
            syncVerifiedToEntry(state.overseasUniverse.find(s => s.code === stock.code));
            syncVerifiedToEntry(state.watchlistStockCache && state.watchlistStockCache[String(stock.code || '').toUpperCase()]);
            if (wasPending && !state.searchQuery) {
                updateStrategyCounts();
            }

            const zDesc = nearestSupportZone
                ? `하단 ${nearestSupportZone.type}(${formatPrice(nearestSupportZone.bottom, dataset.isOverseas)} ~ ${formatPrice(nearestSupportZone.top, dataset.isOverseas)}) 지지 구간`
                : `스윙 저점 지지선(${stopStr})`;
            const rDesc = nearestResistZone
                ? `상단 ${nearestResistZone.type}(${formatPrice(nearestResistZone.bottom, dataset.isOverseas)} ~ ${formatPrice(nearestResistZone.top, dataset.isOverseas)}) 매물대 돌파 여부`
                : `1차 목표가(${targetStr}) 돌파 여부`;
            stock.briefing = {
                reason: `${stock.name} 실측 캔들(${dataset.candles.length}봉) 분석 결과, ${zDesc}을 바탕으로 Wilder RSI(14) ${rsiValStr} 구간에서 흐름이 관측됩니다.`,
                tradePlan: `현재가(${pStr}) 기준 시나리오 무효화 기준가 ${stopStr}, 1차 관찰 목표가 ${targetStr}이며, ${rDesc}가 핵심 분기점입니다.`,
                supplyFlow: `활성화된 ICT 구름대 총 ${activeZones.length}개(상승 지지 ${bullZones.length}개 / 하락 저항 ${bearZones.length}개) 및 최근 타점 시그널 ${state.currentICTSignals.length + state.currentHTSSignals.length}건이 실측 포착되었습니다.`
            };
        }

        renderStockHeader(stock, dataset);
        renderBriefingAndTables(stock);
        renderChart(stock, dataset);
        resizeDrawingOverlay();
        if (state.splitMtfEnabled) {
            renderSplitMtfChart();
        }

        // 🏦 외국인·기관 매집대 ON 상태이면 선택된 종목의 수급 매집 가격대 즉시 계산/로드
        if (state.showInvestorAccum) {
            if (state.currentInvestorFlows && state.currentInvestorFlows.code === stock.code) {
                state.currentInvestorAccum = buildInvestorAccumResult(stock, state.currentCandles, state.currentInvestorFlows);
                updateAccumSummaryBar();
                redrawDrawings();
                renderBriefingAndTables(stock);
            } else {
                state.currentInvestorAccum = null;
                loadAndRenderInvestorAccum(stock);
            }
        } else {
            state.currentInvestorAccum = null;
        }

        // 종목별 동종 피어 · 관련 섹터 ETF · 벤치마크 지수 스마트 비교 드롭다운 갱신
        updateSmartCompareDropdown(stock);
        if (!dataset.isOverseas && (!window.globalThemeDetailsStore || Object.keys(window.globalThemeDetailsStore).length <= 10)) {
            ensureCompareThemeStore().then(() => {
                if (state.currentStock && state.currentStock.code === stock.code) {
                    updateSmartCompareDropdown(stock);
                }
            });
        }
        if (state.compareSymbol && String(state.compareSymbol).trim().toUpperCase() !== String(stock.code || '').trim().toUpperCase()) {
            applyCompareOverlay(state.compareSymbol);
        } else {
            state.compareSymbol = '';
            applyCompareOverlay('');
        }

        const listItemEl = document.querySelector(`.cs-stock-item[data-code='${stock.code}']`);
        if (listItemEl) {
            const listItemName = listItemEl.querySelector('.cs-stock-item-name span:first-child');
            if (listItemName && stock.name) listItemName.textContent = stock.name;
            const rawListChg = (stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null)
                ? Number(stock.dailyChangeRate)
                : ((stock.changeRate !== undefined && stock.changeRate !== null) ? Number(stock.changeRate) : null);
            const hasListChg = rawListChg !== null && Number.isFinite(rawListChg);
            const listItemPrice = listItemEl.querySelector('.cs-stock-item-price');
            if (listItemPrice && stock.price != null) {
                listItemPrice.textContent = formatPrice(stock.price, dataset.isOverseas);
                listItemPrice.className = `cs-stock-item-price ${hasListChg ? (rawListChg >= 0 ? 'text-up' : 'text-down') : ''}`;
            }
            const listItemChg = listItemEl.querySelector('.cs-stock-item-chg');
            if (listItemChg) {
                if (hasListChg) {
                    listItemChg.textContent = `${rawListChg >= 0 ? '+' : ''}${rawListChg.toFixed(2)}%`;
                    listItemChg.className = `cs-stock-item-chg ${rawListChg >= 0 ? 'text-up' : 'text-down'}`;
                } else {
                    listItemChg.textContent = '-';
                    listItemChg.className = 'cs-stock-item-chg cs-chg-pending';
                }
            }
            const listSigBadge = listItemEl.querySelector('.cs-signal-badge');
            if (listSigBadge && stock.signalText) {
                listSigBadge.className = `cs-signal-badge ${stock.signalStatus || 'good'}`;
                listSigBadge.innerHTML = `<i class="ph-fill ph-check-circle"></i> ${escCsHtml(stock.signalText)}`;
            }
            const listVerifyPill = listItemEl.querySelector('.cs-verify-pill');
            if (listVerifyPill && stock.verificationLevel === 'verified') {
                listVerifyPill.className = 'cs-verify-pill is-verified';
                listVerifyPill.textContent = '✓ 실측 검증';
            }
        }
    }

    function compute3TfTrendStripHtml(stock, dataset) {
        if (!stock || !stock.code) return '';
        const cleanCode = String(stock.code).trim().toUpperCase();
        const isOv = isUsStockSafe(stock);
        const curCandles = (dataset && Array.isArray(dataset.candles) && dataset.candles.length)
            ? dataset.candles
            : (state.currentCandles || []);
        let dailyBars = null;
        if (state.activeTimeframe === '1D' && curCandles.length >= 10) {
            dailyBars = curCandles;
        } else {
            const cached1D = liveChartMemCache.get(`${cleanCode}:1D`);
            if (cached1D && cached1D.dataset && Array.isArray(cached1D.dataset.candles) && cached1D.dataset.candles.length >= 10) {
                dailyBars = cached1D.dataset.candles;
            }
        }

        const evalEma20Dir = (bars) => {
            if (!Array.isArray(bars) || bars.length < 5) return null;
            const period = Math.min(20, bars.length);
            const k = 2 / (period + 1);
            let ema = Number(bars[0].close) || 0;
            let prevEma = ema;
            for (let i = 1; i < bars.length; i++) {
                prevEma = ema;
                const cl = Number(bars[i].close) || 0;
                if (cl > 0) ema = cl * k + ema * (1 - k);
            }
            const lastClose = Number(bars[bars.length - 1].close) || 0;
            if (!(lastClose > 0) || !(ema > 0)) return null;
            const slopePct = prevEma > 0 ? ((ema - prevEma) / prevEma) * 100 : 0;
            const distPct = ((lastClose - ema) / ema) * 100;
            let dir = 'flat';
            if (distPct > 0.25 && slopePct > 0.015) dir = 'up';
            else if (distPct < -0.25 && slopePct < -0.015) dir = 'down';
            return { dir, distPct, slopePct, bars: bars.length, period };
        };

        let dRes = null, wRes = null, mRes = null;
        if (dailyBars) {
            dRes = evalEma20Dir(dailyBars);
            wRes = evalEma20Dir(aggregateToHigherTfCandles(dailyBars, '1W', isOv));
            mRes = evalEma20Dir(aggregateToHigherTfCandles(dailyBars, '1M', isOv));
        } else if (state.activeTimeframe === '1W' && curCandles.length >= 5) {
            wRes = evalEma20Dir(curCandles);
            mRes = evalEma20Dir(aggregateToHigherTfCandles(curCandles, '1M', isOv));
        } else if (state.activeTimeframe === '1M' && curCandles.length >= 5) {
            mRes = evalEma20Dir(curCandles);
        } else if ((state.activeTimeframe.endsWith('m') || state.activeTimeframe.endsWith('h')) && curCandles.length >= 15) {
            const aggD = aggregateToHigherTfCandles(curCandles, '1D', isOv);
            if (aggD.length >= 5) {
                dRes = evalEma20Dir(aggD);
                wRes = evalEma20Dir(aggregateToHigherTfCandles(aggD, '1W', isOv));
            }
        }
        if (!dRes && !wRes && !mRes) return '';

        const fmtCell = (lbl, res) => {
            if (!res) return `<span class="cs-mtf-tf is-flat">${lbl}▬</span>`;
            const icon = res.dir === 'up' ? '▲' : (res.dir === 'down' ? '▼' : '▬');
            const cls = res.dir === 'up' ? 'is-up' : (res.dir === 'down' ? 'is-down' : 'is-flat');
            return `<span class="cs-mtf-tf ${cls}">${lbl}${icon}</span>`;
        };
        const fmtTip = (lbl, res) => {
            if (!res) return `${lbl}: 데이터 부족`;
            const stTxt = res.dir === 'up' ? '상승(▲)' : (res.dir === 'down' ? '하락(▼)' : '횡보/중립(▬)');
            const emaLbl = res.bars < 20 ? `EMA${res.period} · 표본 ${res.bars}봉` : 'EMA20';
            return `${lbl}: ${stTxt} (종가 vs ${emaLbl} ${res.distPct >= 0 ? '+' : ''}${res.distPct.toFixed(1)}%, 기울기 ${res.slopePct >= 0 ? '+' : ''}${res.slopePct.toFixed(2)}%)`;
        };
        const tip = `3-TF 추세 정렬 (EMA20 기울기 + 종가 위치 · API 0회) | ${fmtTip('일봉', dRes)} / ${fmtTip('주봉', wRes)} / ${fmtTip('월봉', mRes)}`;
        return `<span class="cs-mtf-trend-strip" id="cs-mtf-trend-strip" title="${escCsHtml(tip)}">${fmtCell('일', dRes)}<span class="cs-mtf-sep">·</span>${fmtCell('주', wRes)}<span class="cs-mtf-sep">·</span>${fmtCell('월', mRes)}</span>`;
    }

    function renderStockHeader(stock, dataset) {
        const headerEl = document.getElementById('cs-stock-header');
        if (!headerEl) return;

        // [H-03 / P0-06] 시세(전일 종가 대비)와 기간봉(주·월·연봉 직전 봉 대비) 표시 명확 분리
        const isIntradayTf = state.activeTimeframe.endsWith('m') || state.activeTimeframe.endsWith('h');
        const isPeriodTf = state.activeTimeframe === '1W' || state.activeTimeframe === '1M' || state.activeTimeframe === '1Y';
        const periodBarClose = (dataset && Number.isFinite(Number(dataset.lastCandleClose)) && Number(dataset.lastCandleClose) > 0)
            ? Number(dataset.lastCandleClose)
            : (stock.tfClosePrices && Number.isFinite(Number(stock.tfClosePrices[state.activeTimeframe])) ? Number(stock.tfClosePrices[state.activeTimeframe]) : null);
        const displayPrice = (isPeriodTf && periodBarClose !== null)
            ? periodBarClose
            : ((stock.price !== null && stock.price !== undefined && Number.isFinite(Number(stock.price))) ? Number(stock.price) : null);
        const hasPrice = displayPrice !== null && Number.isFinite(displayPrice);
        let headerChg = null;
        let chgBasisLabel = '전일 대비';
        if (isPeriodTf) {
            if (dataset && dataset.tfChangeRate !== null && dataset.tfChangeRate !== undefined) {
                headerChg = Number(dataset.tfChangeRate);
            } else if (stock.tfChangeRates && stock.tfChangeRates[state.activeTimeframe] !== undefined) {
                headerChg = Number(stock.tfChangeRates[state.activeTimeframe]);
            }
            chgBasisLabel = `${getTimeframeLabel(state.activeTimeframe)} 대비`;
        } else if (state.activeTimeframe === '1D' && stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null) {
            headerChg = Number(stock.dailyChangeRate);
        } else if (isIntradayTf && stock.prevClose > 0 && stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null) {
            headerChg = Number(stock.dailyChangeRate);
        } else if (dataset && dataset.tfChangeRate !== null && dataset.tfChangeRate !== undefined) {
            headerChg = Number(dataset.tfChangeRate);
            chgBasisLabel = `${getTimeframeLabel(state.activeTimeframe)} 대비`;
        } else if (stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null) {
            headerChg = Number(stock.dailyChangeRate);
        } else if (stock.changeRate !== undefined && stock.changeRate !== null) {
            headerChg = Number(stock.changeRate);
        }
        const hasChg = headerChg !== null && Number.isFinite(headerChg);
        const isUp = hasChg ? headerChg >= 0 : true;
        const colorClass = hasChg ? (isUp ? 'text-up' : 'text-down') : '';
        const sign = (hasChg && isUp) ? '+' : '';
        const tfLabel = getTimeframeLabel(state.activeTimeframe);
        const isOverseas = isUsStockSafe(stock);

        // [H-07] RSI 상태 배지 (평탄/보합 시 산출 불가 표시, 100 오표시 및 신호 오발생 방지)
        const rsiInfo = state.currentRSIInfo;
        let rsiHtml = '';
        if (rsiInfo) {
            if (rsiInfo.latestRSI !== null && !isNaN(rsiInfo.latestRSI)) {
                const rsiVal = rsiInfo.latestRSI;
                const rsiClass = rsiVal >= 60 ? 'cs-rsi-bull' : (rsiVal <= 35 ? 'cs-rsi-bear' : 'cs-rsi-neutral');
                const rsiStatusText = rsiInfo.isGoldenCross ? '🔥 RSI 골든크로스 발생' : (rsiVal >= 70 ? '과열권' : (rsiVal <= 30 ? '극단 과매도' : '중립 수렴'));
                rsiHtml = `
                    <span class="cs-rsi-pill ${rsiClass}" title="Wilder RSI(14): ${rsiVal} / MA(9): ${rsiInfo.latestMA9 != null ? rsiInfo.latestMA9 : '-'}">
                        <i class="ph-fill ph-activity"></i> RSI(14) <strong>${rsiVal}</strong> [${rsiStatusText}]
                    </span>
                `;
            } else if (state.currentCandles && state.currentCandles.length >= 15) {
                rsiHtml = `
                    <span class="cs-rsi-pill cs-rsi-neutral" title="가격 변동이 없는 보합 구간으로 Wilder RSI(14)를 산출할 수 없습니다">
                        <i class="ph-fill ph-activity"></i> RSI(14) <strong>산출 불가 (보합)</strong>
                    </span>
                `;
            }
        }

        const mtfTrendStripHtml = compute3TfTrendStripHtml(stock, dataset);
        const sizeMeta = getStockSizeMeta(stock);
        const dsMeta = state.currentDatasetMeta || {};
        const actualTfLabel = getTimeframeLabel(dsMeta.actualTf || state.activeTimeframe);
        const tfBadgeSuffix = dsMeta.isFallbackDaily
            ? `요청 ${tfLabel} → 실제 일봉 대체`
            : actualTfLabel;
        const isOfflineCache = String(dsMeta.provider || '').includes('오프라인 캐시');
        const sourceQualityLabel = isOfflineCache
            ? '캐시'
            : (state.lastCandleIsForming ? '진행봉' : '실측');
        const trustParts = [];
        if (dsMeta.lastBarKst) trustParts.push(`마지막 봉 ${dsMeta.lastBarKst}`);
        if (dsMeta.provider) trustParts.push(dsMeta.provider);
        trustParts.push(sourceQualityLabel);
        if (dsMeta.isCloseOnly) trustParts.push('종가 기준(고·저가 결측)');
        const feedMetaHtml = trustParts.length
            ? `<span class="cs-sh-meta-item cs-feed-meta-pill" id="cs-feed-meta-badge" title="기준일 · 데이터 공급자 · 실측/진행봉/캐시 상태">${escCsHtml(tfBadgeSuffix)} · ${escCsHtml(trustParts.join(' · '))}</span>`
            : '';
        const finalitySt = state.lastCandleFinality || {
            status: state.lastCandleIsForming ? 'forming' : 'confirmed',
            isForming: !!state.lastCandleIsForming,
            reason: state.lastCandleIsForming ? '마감 전 진행 중 캔들' : '마감 확정 캔들'
        };
        const candleStatusHtml = (state.currentCandles && state.currentCandles.length > 0)
            ? (finalitySt.status === 'pending_verify'
                ? `<span class="cs-candle-status-pill is-forming" title="${escCsHtml(finalitySt.reason || '휴장일·조기폐장 가능성으로 확정 여부 확인 대기')}">마감 확인 대기</span>`
                : (finalitySt.isForming
                    ? `<span class="cs-candle-status-pill is-forming" title="${escCsHtml(finalitySt.reason || '마지막 캔들이 마감 전 진행 중 상태입니다')}">진행 중 봉 포함</span>`
                    : `<span class="cs-candle-status-pill is-confirmed" title="${escCsHtml(finalitySt.reason || '마감 확정된 캔들 기준으로 지표가 계산되었습니다')}">확정봉 기준</span>`))
            : '';
        const isPendingHeader = stock.verificationLevel === 'pending' || stock.quoteStatus === 'pending' || !hasPrice;
        const verifyBadgeHtml = stock.verificationLevel === 'verified'
            ? `<span class="cs-verify-pill is-verified" title="실제 로드된 OHLCV 캔들로 ICT·RSI·지지선 실측 검증 완료">✓ 실측 검증</span>`
            : (isPendingHeader
                ? `<span class="cs-verify-pill is-pending" title="실시간 시세 및 캔들 분석 대기 중">분석 대기</span>`
                : `<span class="cs-verify-pill is-candidate" title="스냅샷 기반 후보 상태">후보</span>`);

        const isWatched = isCodeInScannerWatchlist(stock.code);
        let chgTitleAttr = '';
        if (!isOverseas && state.activeTimeframe === '1D' && hasChg && stock._krxCandleDay1 !== undefined && stock._krxCandleDay1 !== null && Number.isFinite(Number(stock._krxCandleDay1))) {
            const krxChg = Number(stock._krxCandleDay1);
            if (Math.abs(krxChg - headerChg) > 0.15) {
                const krxSign = krxChg >= 0 ? '+' : '';
                chgTitleAttr = ` title="${escCsHtml(`네이버 실시간 등락률 (KRX 정규장 전일 종가 대비 ${krxSign}${krxChg.toFixed(2)}%)`)}"`;
            }
        }

        const liveVsBarNote = (isPeriodTf && stock.price != null && Number.isFinite(Number(stock.price)) && Math.abs(Number(stock.price) - displayPrice) > 1e-6)
            ? ` (현재 시세 ${formatPrice(stock.price, isOverseas)})`
            : '';
        if (!chgTitleAttr) {
            chgTitleAttr = ` title="${escCsHtml(`${chgBasisLabel}${liveVsBarNote}`)}"`;
        }

        headerEl.innerHTML = `
            <div class="cs-sh-left">
                <span class="cs-sh-name">${escCsHtml(stock.name)}</span>
                <span class="cs-sh-code">${escCsHtml(stock.code)} · ${escCsHtml(stock.market)} [${escCsHtml(tfBadgeSuffix)}]</span>
                ${verifyBadgeHtml}
                <span class="cs-sh-price ${colorClass}" title="${escCsHtml(isPeriodTf ? `${tfLabel} 기준 봉 종가${liveVsBarNote}` : '실시간/최근 종가 시세')}">${hasPrice ? formatPrice(displayPrice, isOverseas) : '조회 대기'}</span>
                <span class="cs-sh-change ${colorClass}"${chgTitleAttr}>${hasChg ? `(${sign}${headerChg.toFixed(2)}%${isPeriodTf ? ` · ${escCsHtml(tfLabel)}` : ''})` : (hasPrice ? '(-)' : '')}</span>
                
                <div class="cs-sh-meta">
                    <span class="cs-sh-meta-item">${escCsHtml(sizeMeta.label)} <strong>${escCsHtml(sizeMeta.value)}</strong></span>
                    <span class="cs-sh-meta-item">테마 <strong>${escCsHtml(stock.theme)}</strong></span>
                    ${rsiHtml}
                    ${mtfTrendStripHtml}
                    ${candleStatusHtml}
                    ${feedMetaHtml}
                </div>
            </div>

            <div class="cs-sh-actions" style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
                <button type="button" class="cs-mobile-focus-btn" id="cs-btn-mobile-focus" title="모바일 차트 집중 보기 토글">${document.body.classList.contains('cs-mobile-focus-mode') ? '↩ 전체 보기' : '🎯 차트 집중'}</button>
                <button type="button" class="cs-btn-calc-link" id="cs-btn-trust-panel" title="시세 vs 봉 종가 · 출처 · 시각 · 주기 · 확정 상태를 투명하게 확인" style="padding:5px 9px; font-size:11.5px;">🛡️ 신뢰도</button>
                <button type="button" class="cs-btn-calc-link" id="cs-btn-export-png" title="현재 차트·핵심 수치·타임라인 승률 배지를 1장의 요약 카드 PNG로 저장 (로컬 생성)" style="padding:5px 9px; font-size:11.5px;">📸 요약 카드</button>
                <button type="button" class="cs-btn-calc-link" id="cs-btn-shortcuts" title="차트 스캐너 단축키 및 퀵 팁 가이드 열기 (단축키: ?)" style="padding:5px 9px; font-size:11.5px;">⌨️ 단축키</button>
                <button class="cs-btn-calc-link cs-btn-wl-toggle ${isWatched ? 'is-watched' : ''}" id="btn-scanner-watchlist-toggle" title="관심종목 워치리스트 추가/제거">
                    <span>${isWatched ? '★ 관심 등록됨' : '☆ 관심종목'}</span>
                </button>
                <button class="cs-btn-calc-link" id="btn-share-alpha-vault" style="background:linear-gradient(135deg, rgba(37,99,235,0.22), rgba(2,132,199,0.22)); border-color:rgba(56,189,248,0.45); color:#38bdf8;" title="현재 종목의 차트 작도와 진입/목표/손절 시나리오를 알파 라운지 볼트에 공유합니다 (+1 AP & +1 패스)">
                    <i class="ph-fill ph-share-network"></i>
                    <span>알파 볼트에 작도 공유 🚀</span>
                </button>
                <button class="cs-btn-calc-link" id="btn-calc-transfer">
                    <i class="ph-fill ph-calculator"></i>
                    <span>리스크 계산기로 전송 ↗</span>
                </button>
            </div>
            <div id="cs-trust-panel-wrap" class="cs-trust-panel-wrap" style="display:${state.showTrustPanel ? 'block' : 'none'}; width:100%;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong>🛡️ 차트 데이터 신뢰도 &amp; 기준 명세</strong>
                    <span style="font-size:11px; opacity:0.8;">${escCsHtml(stock.name)} (${escCsHtml(stock.code)})</span>
                </div>
                <div class="cs-trust-grid">
                    <div class="cs-trust-cell"><span class="k">실시간/전일 대비 시세</span><span class="v">${stock.price != null ? formatPrice(stock.price, isOverseas) : '조회 대기'} (${stock.dailyChangeRate != null ? `${stock.dailyChangeRate >= 0 ? '+' : ''}${Number(stock.dailyChangeRate).toFixed(2)}%` : '-'})</span></div>
                    <div class="cs-trust-cell"><span class="k">선택 봉(${escCsHtml(tfLabel)}) 종가</span><span class="v">${periodBarClose != null ? formatPrice(periodBarClose, isOverseas) : (hasPrice ? formatPrice(displayPrice, isOverseas) : '-')}</span></div>
                    <div class="cs-trust-cell"><span class="k">데이터 출처 · 기준 시각</span><span class="v">${escCsHtml(dsMeta.provider || (isOverseas ? 'US API' : 'KRX API'))} · ${escCsHtml(dsMeta.lastBarKst || '-')}</span></div>
                    <div class="cs-trust-cell"><span class="k">주기 · 확정 상태</span><span class="v">${escCsHtml(dsMeta.requestedTf || state.activeTimeframe)} → ${escCsHtml(dsMeta.actualTf || state.activeTimeframe)} (${finalitySt.status === 'confirmed' ? '확정봉' : (finalitySt.status === 'pending_verify' ? '마감 확인 대기' : '진행 중')})</span></div>
                </div>
            </div>
        `;
        const trustBtn = headerEl.querySelector('#cs-btn-trust-panel');
        const trustWrap = headerEl.querySelector('#cs-trust-panel-wrap');
        if (trustBtn && trustWrap) {
            trustBtn.addEventListener('click', () => {
                state.showTrustPanel = !state.showTrustPanel;
                trustWrap.style.display = state.showTrustPanel ? 'block' : 'none';
            });
        }
        const pngBtn = headerEl.querySelector('#cs-btn-export-png');
        if (pngBtn) {
            pngBtn.addEventListener('click', () => exportScannerSummaryPng(stock));
        }
        const scBtn = headerEl.querySelector('#cs-btn-shortcuts');
        if (scBtn) {
            scBtn.addEventListener('click', () => openScannerShortcutsModal());
        }
        // [v114 A-4] 차트 스캐너 활성 시 종목명·코드 기반 document.title 정합 동기화
        if (isScannerVisible() && stock && stock.code && typeof window.dajavataUpdateSeoMeta === 'function') {
            window.dajavataUpdateSeoMeta(
                `${stock.name || stock.code} (${stock.code}) AI 차트 스캐너`,
                `${stock.name || stock.code} 실시간 캔들, ICT·SMC 구름대, 18개 퀀트 지표 및 사후 성과 타임라인`
            );
        }
        const mobFocusHdrBtn = headerEl.querySelector('#cs-btn-mobile-focus');
        if (mobFocusHdrBtn) {
            mobFocusHdrBtn.addEventListener('click', () => {
                const on = document.body.classList.toggle('cs-mobile-focus-mode');
                mobFocusHdrBtn.textContent = on ? '↩ 전체 보기' : '🎯 차트 집중';
                const dockBtn = document.getElementById('cs-mob-dock-focus');
                if (dockBtn) dockBtn.textContent = on ? '↩ 전체' : '🎯 집중';
                if (typeof window._csChartResizeHandler === 'function') setTimeout(window._csChartResizeHandler, 80);
            });
        }

        const computeDynamicVaultStance = (st) => {
            let bullScore = 0, bearScore = 0;
            const rsiVal = state.currentRSIInfo && state.currentRSIInfo.latestRSI;
            if (typeof rsiVal === 'number' && Number.isFinite(rsiVal)) {
                if (rsiVal >= 55) bullScore++;
                else if (rsiVal <= 45) bearScore++;
            }
            const activeZ = (state.currentICTZones || []).filter(z => z && z.active);
            const bullZ = activeZ.filter(z => String(z.type || '').includes('Bullish')).length;
            const bearZ = activeZ.filter(z => String(z.type || '').includes('Bearish')).length;
            if (bullZ > bearZ) bullScore++;
            else if (bearZ > bullZ) bearScore++;
            const cList = state.currentCandles || [];
            if (cList.length >= 20) {
                const lastCl = Number(cList[cList.length - 1].close) || 0;
                let s20 = 0;
                for (let k = cList.length - 20; k < cList.length; k++) s20 += Number(cList[k].close) || 0;
                const ma20 = s20 / 20;
                if (lastCl > ma20 * 1.002) bullScore++;
                else if (lastCl < ma20 * 0.998) bearScore++;
            } else if (st && st.changeRate !== null && st.changeRate !== undefined && Number.isFinite(Number(st.changeRate))) {
                if (Number(st.changeRate) > 0.3) bullScore++;
                else if (Number(st.changeRate) < -0.3) bearScore++;
            }
            if (bullScore > bearScore) return 'BULL / LONG';
            if (bearScore > bullScore) return 'BEAR / SHORT';
            return 'NEUTRAL';
        };

        const btnWlToggle = headerEl.querySelector('#btn-scanner-watchlist-toggle');
        if (btnWlToggle) {
            btnWlToggle.addEventListener('click', () => {
                const cleanCode = String(stock.code || '').trim().toUpperCase();
                if (!cleanCode) return;
                const currentlyWatched = isCodeInScannerWatchlist(cleanCode);
                let dispatchedByPro = false;
                if (currentlyWatched) {
                    try {
                        const next = readScannerWatchlistItems().filter(x => String(x.code || '').trim().toUpperCase() !== cleanCode);
                        localStorage.setItem(SCANNER_WATCHLIST_KEY, JSON.stringify(next));
                    } catch (e) {}
                    btnWlToggle.classList.remove('is-watched');
                    btnWlToggle.innerHTML = '<span>☆ 관심종목</span>';
                    showScannerToast(`☆ ${stock.name} 관심종목에서 제거되었습니다.`);
                } else {
                    const pxNum = Number(stock.price);
                    const chgNum = (stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null)
                        ? Number(stock.dailyChangeRate)
                        : Number(stock.changeRate || 0);
                    if (window.DajavataPro && typeof window.DajavataPro.addToWatchlist === 'function') {
                        window.DajavataPro.addToWatchlist({
                            code: cleanCode,
                            name: stock.name || cleanCode,
                            market: stock.market || '',
                            current_price: Number.isFinite(pxNum) && pxNum > 0 ? pxNum : 0,
                            price: Number.isFinite(pxNum) && pxNum > 0 ? pxNum : 0,
                            day1: Number.isFinite(chgNum) ? chgNum : 0,
                            targetPrice: 0,
                            stopPrice: 0
                        }, { targetPrice: 0, stopPrice: 0 });
                        dispatchedByPro = true;
                    } else {
                        try {
                            const list = readScannerWatchlistItems();
                            const validPx = Number.isFinite(pxNum) && pxNum > 0 ? pxNum : 0;
                            list.unshift({
                                id: 'wl_' + Date.now(),
                                code: cleanCode,
                                name: stock.name || cleanCode,
                                market: stock.market || '',
                                direction: 'Long',
                                avgPrice: 0,
                                qty: 0,
                                targetPrice: 0,
                                stopPrice: 0,
                                memo: '',
                                lastPrice: validPx,
                                lastDay1: Number.isFinite(chgNum) ? chgNum : 0,
                                addedAt: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
                            });
                            localStorage.setItem(SCANNER_WATCHLIST_KEY, JSON.stringify(list));
                        } catch (e) {}
                    }
                    btnWlToggle.classList.add('is-watched');
                    btnWlToggle.innerHTML = '<span>★ 관심 등록됨</span>';
                    showScannerToast(`★ ${stock.name} 관심종목에 추가되었습니다.`);
                }
                updateScannerWatchlistTabCount();
                if (!dispatchedByPro) {
                    try {
                        window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { code: cleanCode } }));
                    } catch (e) {}
                }
            });
        }

        const btnShareVault = headerEl.querySelector('#btn-share-alpha-vault');
        if (btnShareVault) {
            btnShareVault.addEventListener('click', () => {
                if (stock.price === null || stock.price === undefined || !Number.isFinite(Number(stock.price)) || Number(stock.price) <= 0) {
                    showScannerToast('실시간 시세 및 차트 로드 완료 후 공유할 수 있습니다.');
                    return;
                }
                if (window.CommunityHub && typeof window.CommunityHub.openShareVaultModal === 'function') {
                    const basePx = Number(stock.price);
                    const defTarget = isOverseas ? Number((basePx * 1.09).toFixed(2)) : Math.round(basePx * 1.09);
                    const defStop = isOverseas ? Number((basePx * 0.96).toFixed(2)) : Math.round(basePx * 0.96);
                    window.CommunityHub.openShareVaultModal({
                        ticker: stock.code,
                        stockName: stock.name,
                        kind: 'chart',
                        stance: computeDynamicVaultStance(stock),
                        entryPrice: basePx,
                        targetPrice: stock.targetPrice || defTarget,
                        stopPrice: stock.stopPrice || defStop,
                        timeframe: `${tfLabel} (${state.activeTimeframe})`,
                        title: `${stock.name}(${stock.code}) ${tfLabel} ICT 구름대 & 지지선 스윙 작도 시나리오`,
                        summary: (stock.briefing && stock.briefing.reason) ? `${stock.briefing.reason} ${stock.briefing.tradePlan || ''}` : `${stock.name} ${tfLabel} 주요 지지·저항 매물대 및 손익비 타점 작도 공유`,
                        tags: `${stock.theme || '수급주'}, ICT구름대, ${tfLabel}`
                    });
                }
            });
        }

        const btnCalc = headerEl.querySelector('#btn-calc-transfer');
        if (btnCalc) {
            btnCalc.addEventListener('click', () => {
                transferToRiskCalculator(stock);
            });
        }
    }

    function transferToRiskCalculator(stock) {
        if (state.isLoadingChart || (state.loadedStockCode && state.loadedStockCode !== state.selectedStockCode)) {
            showScannerToast('차트 로딩 완료 후 이용해 주세요.');
            return;
        }
        if (!window.TraderRoom) {
            alert('트레이더 룸 엔진을 불러올 수 없습니다.');
            return;
        }

        const isOverseas = isUsStockSafe(stock);
        const liveCandleClose = (state.currentCandles && state.currentCandles.length)
            ? Number(state.currentCandles[state.currentCandles.length - 1].close)
            : 0;
        const price = (stock.quoteStatus !== 'pending' && Number.isFinite(Number(stock.price)) && Number(stock.price) > 0)
            ? Number(stock.price)
            : (Number.isFinite(liveCandleClose) && liveCandleClose > 0 ? liveCandleClose : 0);
        if (!(price > 0)) {
            showScannerToast('실시간 시세 확인 후 리스크 계산기로 전송할 수 있습니다.');
            return;
        }
        let stopP = parseFloat(stock.stopPrice) || 0;
        let targetP = parseFloat(stock.targetPrice) || 0;

        // 타점이 누락된 경우 안전한 1:2 손익비 타점 기본 주입
        if (price > 0) {
            if (!stopP || stopP <= 0) {
                stopP = isOverseas ? parseFloat((price * 0.96).toFixed(2)) : Math.round(price * 0.96);
            }
            if (!targetP || targetP <= 0) {
                targetP = isOverseas ? parseFloat((price * 1.08).toFixed(2)) : Math.round(price * 1.08);
            }
        }

        if (typeof window._dajavataUpdateUrlState === 'function') {
            window._dajavataUpdateUrlState({ view: 'trader', tab: 'trader-calc', code: stock.code, id: null, name: null, action: null });
        }
        const dsMetaForCalc = state.currentDatasetMeta || {};
        window.TraderRoom.navigate('trader-calc', {
            assetType: isOverseas ? 'us' : 'krx',
            stockName: stock.name,
            symbol: stock.code,
            code: stock.code,
            market: stock.market || (isOverseas ? 'NASDAQ' : 'KOSPI'),
            currency: isOverseas ? 'USD' : 'KRW',
            timeframe: dsMetaForCalc.actualTf || state.activeTimeframe || '1D',
            source: 'AI 차트 스캐너',
            entryPrice: price,
            stopPrice: stopP,
            targetPrice: targetP
        });
    }

    // -------------------------------------------------------------
    // 13. AI 시그널 브리핑 카드 & ICT 분석 표 (from app3.py)
    // -------------------------------------------------------------
    function renderBriefingAndTables(stock) {
        const briefingEl = document.getElementById('cs-ai-briefing-wrap');
        if (!briefingEl) return;

        const tfLabel = getTimeframeLabel(state.activeTimeframe);
        const isOverseas = isOverseasStock(stock.code, stock.market);

        // 1. 최근 타점 신호 표 (ICT Mitigation & HTS Signals)
        const allSignals = [];
        state.currentICTSignals.forEach(s => {
            allSignals.push({
                time: s.time,
                type: s.type === 'Buy' ? '🟢 ICT Mitigation Buy' : '🔴 ICT Mitigation Sell',
                price: s.price,
                reason: s.reason,
                badgeClass: s.type === 'Buy' ? 'bull-fvg' : 'bear-fvg'
            });
        });

        state.currentHTSSignals.forEach(s => {
            allSignals.push({
                time: s.time,
                type: `⚡ ${s.type}`,
                price: s.price,
                reason: s.type.includes('Sweep') ? '20봉 스윙 레벨 스윕 후 급반등' : 'HTS 캔들 갭 시그널',
                badgeClass: s.type.includes('상승') || s.type.includes('SSL') ? 'bull-ob' : 'bear-ob'
            });
        });

        // [P1-05] ICT + HTS 합본 시 동일 epoch 기준 내림차순 정렬 후 최신 6건 추출 (동시 봉 복수 신호 보존)
        const toSigEpoch = (t) => {
            if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? t : t * 1000;
            const ms = Date.parse(String(t || ''));
            return Number.isFinite(ms) ? ms : 0;
        };
        const allSortedSignals = allSignals
            .map((sig, idx) => ({ sig, epoch: toSigEpoch(sig.time), idx }))
            .sort((a, b) => (b.epoch - a.epoch) || (b.idx - a.idx))
            .map((x) => x.sig);
        state._allTimelineSignals = allSortedSignals;
        state._timelineStock = stock;
        const sortedSignals = allSortedSignals.slice(0, 6);

        const signalsTableHtml = sortedSignals.length > 0 ? `
            <table class="cs-data-table">
                <thead>
                    <tr>
                        <th>발생 일시/봉</th>
                        <th>신호 구분</th>
                        <th>진입 타점 가격</th>
                        <th>포착 알고리즘 논리</th>
                    </tr>
                </thead>
                <tbody>
                    ${sortedSignals.map(sig => `
                        <tr class="cs-jumpable-row" data-jump-time="${escCsHtml(String(sig.time))}" data-jump-price="${Number(sig.price) || 0}" title="클릭 시 해당 캔들로 차트 즉시 점프">
                            <td style="color: var(--cs-text-muted); font-size: 11px;">${formatTimeDisplay(sig.time)} ↗</td>
                            <td><span class="cs-zone-tag ${sig.badgeClass}">${sig.type}</span></td>
                            <td style="font-weight: 700; color: #ffffff;">${formatPrice(sig.price, isOverseas)}</td>
                            <td style="font-size: 11px; color: var(--cs-text-secondary);">${sig.reason}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        ` : `<div style="padding: 24px; text-align: center; color: var(--cs-text-muted); font-size: 12px;">현재 차트 주기에서 최근 발생한 타점 신호가 없습니다.</div>`;

        // 2. 활성화된 ICT 구름대(Zone) 가격 정보 표 (차트와 동일한 종류별 공정 쿼터 동기화)
        // [P1-06] 전체 활성 / 필터 통과 / 차트·표 표시 3단계 수량 정직 분리
        const allActiveZones = (state.currentICTZones || []).filter(z => z && z.active);
        const filteredActiveZones = state.showICTZones
            ? allActiveZones.filter(z => state.cloudZoneTypes[z.type] !== false)
            : [];
        const activeZones = state.showICTZones
            ? selectDisplayICTZones(state.currentICTZones, 'table')
            : [];
        const zonesTableHtml = activeZones.length > 0 ? `
            <table class="cs-data-table">
                <thead>
                    <tr>
                        <th>구간 종류 (Type)</th>
                        <th>상단 가격 (Top)</th>
                        <th>하단 가격 (Bottom)</th>
                        <th>현재가 대비 위치</th>
                    </tr>
                </thead>
                <tbody>
                    ${activeZones.map(z => {
            let tagClass = 'bull-fvg';
            if (z.type.includes('Bearish FVG')) tagClass = 'bear-fvg';
            else if (z.type.includes('Bullish OB')) tagClass = 'bull-ob';
            else if (z.type.includes('Bearish OB')) tagClass = 'bear-ob';
            else if (z.type.includes('IFVG')) tagClass = 'ifvg';
            else if (z.type.includes('BPR')) tagClass = 'bpr';

            const posText = stock.price > z.top ? '🛡️ 하단 지지 구름대' : (stock.price < z.bottom ? '⚔️ 상단 저항 구름대' : '⚡ 현재가 구간 내 위치');

            return `
                            <tr class="cs-jumpable-row" data-jump-time="${escCsHtml(String(z.time))}" data-jump-price="${((Number(z.top) || 0) + (Number(z.bottom) || 0)) / 2}" title="클릭 시 해당 구름대 발생 봉으로 차트 즉시 점프">
                                <td><span class="cs-zone-tag ${tagClass}">${z.type}</span></td>
                                <td style="font-weight: 700; color: #ffffff;">${formatPrice(z.top, isOverseas)}</td>
                                <td style="font-weight: 700; color: #ffffff;">${formatPrice(z.bottom, isOverseas)}</td>
                                <td style="font-size: 11px; color: var(--cs-text-secondary);">${posText} ↗</td>
                            </tr>
                        `;
        }).join('')}
                </tbody>
            </table>
        ` : `<div style="padding: 24px; text-align: center; color: var(--cs-text-muted); font-size: 12px;">${!state.showICTZones ? 'ICT 구름대가 꺼져 있습니다.' : '선택된 필터에 맞는 활성화 구름대가 없습니다.'}</div>`;

        let dynamicTradePlan = (stock.briefing && stock.briefing.tradePlan)
            ? stock.briefing.tradePlan
            : `[${tfLabel} 기준] 현재가 ${formatPrice(stock.price, isOverseas)} 기준 시나리오 무효화 기준가 ${formatPrice(stock.stopPrice, isOverseas)}, 1차 관찰 목표 ${formatPrice(stock.targetPrice, isOverseas)}의 참고 플랜입니다.`;

        if (state.activeTimeframe === '1Y') {
            dynamicTradePlan = `[년봉 기준] 현재가 ${formatPrice(stock.price, isOverseas)} 진입 시 장기 지지선 손절 ${formatPrice(stock.stopPrice, isOverseas)}, 1차 목표 ${formatPrice(stock.targetPrice, isOverseas)}의 장기 대세 사이클 플랜입니다.`;
        } else if (state.activeTimeframe === '1M') {
            dynamicTradePlan = `[월봉 기준] 현재가 ${formatPrice(stock.price, isOverseas)} 진입 시 월간 매물대 손절 ${formatPrice(stock.stopPrice, isOverseas)}, 목표 ${formatPrice(stock.targetPrice, isOverseas)}의 중장기 스윙 플랜입니다.`;
        } else if (state.activeTimeframe === '1W') {
            dynamicTradePlan = `[주봉 기준] 현재가 ${formatPrice(stock.price, isOverseas)} 진입 시 주간 추세 지지 손절 ${formatPrice(stock.stopPrice, isOverseas)}, 목표 ${formatPrice(stock.targetPrice, isOverseas)}의 주간 스윙 플랜입니다.`;
        } else if (state.activeTimeframe.endsWith('m') || state.activeTimeframe.endsWith('h')) {
            dynamicTradePlan = `[${tfLabel} 기준] 현재가 ${formatPrice(stock.price, isOverseas)} 진입 시 장중 지지 이탈 ${formatPrice(stock.stopPrice, isOverseas)}, 단기 목표 ${formatPrice(stock.targetPrice, isOverseas)}의 단기 매매 플랜입니다.`;
        }

        const dsMetaBr = state.currentDatasetMeta || {};
        const actualTfBrLabel = getTimeframeLabel(dsMetaBr.actualTf || state.activeTimeframe);
        const priceBasisText = dsMetaBr.lastBarKst
            ? `가격 기준: ${dsMetaBr.lastBarKst} (${dsMetaBr.provider || '실시간 시세'} · ${actualTfBrLabel})`
            : `기준: ${actualTfBrLabel} 차트 시세`;
        const bullZonesCnt = activeZones.filter(isBullishZone).length;
        const bearZonesCnt = activeZones.filter(isBearishZone).length;
        const totalBullActiveCnt = allActiveZones.filter(isBullishZone).length;
        const totalBearActiveCnt = allActiveZones.filter(isBearishZone).length;
        const rsiNow = state.currentRSIInfo && state.currentRSIInfo.latestRSI !== null ? `Wilder RSI(14) ${state.currentRSIInfo.latestRSI}` : null;
        const dynamicReasonHtml = (() => {
            const parts = [];
            if (stock.signalBasis) parts.push(`분류 근거: <strong>${escCsHtml(stock.signalBasis)}</strong> (스냅샷 ${escCsHtml(stock.signalUpdatedAt || '최신')})`);
            const zoneSummaryTxt = (allActiveZones.length !== activeZones.length)
                ? `전체 활성 ${allActiveZones.length}개(지지 ${totalBullActiveCnt}·저항 ${totalBearActiveCnt}) 중 필터 통과 ${filteredActiveZones.length}개 · 표 표시 ${activeZones.length}개(지지 ${bullZonesCnt}·저항 ${bearZonesCnt})`
                : `활성 지지/구름대 ${bullZonesCnt}개 · 저항 ${bearZonesCnt}개`;
            parts.push(`현재 ${escCsHtml(actualTfBrLabel)} 종가 ${formatPrice(stock.price, isOverseas)} 기준 ${zoneSummaryTxt}${rsiNow ? ` · ${escCsHtml(rsiNow)}` : ''}가 관측됩니다.`);
            if (dsMetaBr.isFallbackDaily) {
                parts.push(`<span style="color:#f59e0b;">※ 요청 주기(${escCsHtml(tfLabel)}) 공급자 지연으로 실제 일봉 데이터로 대체 표시 중입니다.</span>`);
            }
            return parts.join('<br>');
        })();

        const dynamicSupplyHtml = (() => {
            const acc = state.currentInvestorAccum || null;
            if (acc && acc.mode === 'US_VPVR' && acc.vpvr) {
                const v = acc.vpvr;
                const g = v.gapPct != null ? `${v.gapPct >= 0 ? '+' : ''}${v.gapPct.toFixed(1)}%` : '-';
                return `<div class="cs-accum-brief-box"><b>🇺🇸 대량거래 매물대(VPVR · 실측):</b> Anchor VWAP ${formatPrice(v.avgPrice, true)} (${g}) · 핵심 매물대 ${formatPrice(v.vaLow, true)} ~ ${formatPrice(v.vaHigh, true)}<div style="font-size:10.5px; color:#64748b; margin-top:4px;">기준: 로드된 캔들 거래량 분포 (${dsMetaBr.lastBarKst || '최신 봉'})</div></div>`;
            }
            if (acc && ((acc.foreign && acc.foreign.avgPrice) || (acc.inst && acc.inst.avgPrice))) {
                const rows = [];
                if (acc.foreign && acc.foreign.avgPrice) {
                    const f = acc.foreign;
                    const fg = f.gapPct != null ? `${f.gapPct >= 0 ? '+' : ''}${f.gapPct.toFixed(1)}%` : '-';
                    const fDays = f.netBuyDays ? ` · 순매수 ${f.netBuyDays}일` : '';
                    rows.push(`<div><span style="color:#22d3ee; font-weight:700;">● 외국인 추정 평단:</span> ${formatPrice(f.avgPrice, false)} (${fg})${fDays} · 핵심 매집대 ${formatPrice(f.vaLow, false)}~${formatPrice(f.vaHigh, false)}</div>`);
                }
                if (acc.inst && acc.inst.avgPrice) {
                    const ins = acc.inst;
                    const ig = ins.gapPct != null ? `${ins.gapPct >= 0 ? '+' : ''}${ins.gapPct.toFixed(1)}%` : '-';
                    const iDays = ins.netBuyDays ? ` · 순매수 ${ins.netBuyDays}일` : '';
                    rows.push(`<div><span style="color:#c084fc; font-weight:700;">● 기관 추정 평단:</span> ${formatPrice(ins.avgPrice, false)} (${ig})${iDays} · 핵심 매집대 ${formatPrice(ins.vaLow, false)}~${formatPrice(ins.vaHigh, false)}</div>`);
                }
                const supDate = acc.lastDate || acc.updatedAt || dsMetaBr.lastBarKst || '최근 거래일';
                return `<div class="cs-accum-brief-box">${rows.join('')}<div style="font-size:10.5px; color:#64748b; margin-top:4px;">수급 기준일: ${supDate} · KRX 일별 순매수·OHLC 기반 실측 추정치(계좌 평단과 상이할 수 있음)</div></div>`;
            }
            return isOverseas
                ? `미국 종목은 일별 주체별(외인/기관) 공시가 제공되지 않습니다. 아래 버튼으로 거래량 가중 매물대(VPVR)를 바로 계산할 수 있습니다. <div style="margin-top:7px;"><button type="button" id="cs-btn-brief-enable-accum" class="cs-mini-action-btn" style="padding:4px 10px; border-radius:6px; border:1px solid rgba(56,189,248,0.45); background:rgba(56,189,248,0.14); color:#38bdf8; font-size:11.5px; font-weight:700; cursor:pointer;">🏦 지금 VPVR 매물대 켜기</button></div><div style="font-size:11px; color:var(--cs-text-muted); margin-top:4px;">${priceBasisText}</div>`
                : `실측 외국인·기관 수급 데이터가 아직 조회되지 않았습니다. 아래 버튼으로 KRX 최근 거래일 실측 수급과 추정 평단가를 바로 연동할 수 있습니다. <div style="margin-top:7px;"><button type="button" id="cs-btn-brief-enable-accum" class="cs-mini-action-btn" style="padding:4px 10px; border-radius:6px; border:1px solid rgba(16,185,129,0.45); background:rgba(16,185,129,0.14); color:#10b981; font-size:11.5px; font-weight:700; cursor:pointer;">🏦 지금 실측 수급·매집대 켜기</button></div><div style="font-size:11px; color:var(--cs-text-muted); margin-top:4px;">${priceBasisText}</div>`;
        })();

        briefingEl.innerHTML = `
            <div class="cs-briefing-header">
                <div class="cs-briefing-title">
                    <i class="ph-fill ph-sparkle" style="color: var(--cs-accent-gold);"></i>
                    AI 시그널 분석 리포트 & 스마트 머니 매매 가이드 [${actualTfBrLabel}]
                </div>
                <div style="font-size: 12px; color: var(--cs-text-muted);">
                    ${priceBasisText}
                </div>
            </div>

            <!-- 상단 3개 핵심 브리핑 카드 -->
            <div class="cs-briefing-grid">
                <!-- 1. 핵심 포착 근거 -->
                <div class="cs-briefing-card">
                    <div class="cs-card-label">
                        <i class="ph-fill ph-crosshair" style="color: #38bdf8;"></i>
                        포착 알고리즘 근거
                    </div>
                    <div class="cs-card-value-big" style="color: #38bdf8;">
                        ${escCsHtml(stock.strategyName || 'ICT 스마트 머니')}
                    </div>
                    <div class="cs-card-desc">
                        ${dynamicReasonHtml}
                    </div>
                </div>

                <!-- 2. 기술적 참고 시나리오 & 시나리오 무효화 기준가 -->
                <div class="cs-briefing-card" style="border-color: rgba(245, 158, 11, 0.3);">
                    <div class="cs-card-label">
                        <i class="ph-fill ph-scales" style="color: var(--cs-accent-gold);"></i>
                        기술적 관찰 가격 구간 및 무효화 기준
                    </div>
                    <div class="cs-card-value-big" style="color: var(--cs-accent-gold);">
                        시나리오 무효화 기준가 ${formatPrice(stock.stopPrice, isOverseas)}
                    </div>
                    <div class="cs-card-desc">
                        ${escCsHtml(dynamicTradePlan)}
                    </div>
                </div>

                <!-- 3. 메이저 수급 및 테마 -->
                <div class="cs-briefing-card">
                    <div class="cs-card-label">
                        <i class="ph-fill ph-users-three" style="color: #10b981;"></i>
                        메이저 수급 및 테마 모멘텀
                    </div>
                    <div class="cs-card-value-big" style="color: #10b981;">
                        ${escCsHtml((stock.theme || '대표 테마주').split('/')[0])}
                    </div>
                    <div class="cs-card-desc">
                        ${dynamicSupplyHtml}
                    </div>
                </div>
            </div>

            <!-- 하단 2대 정밀 분석 테이블 (from app3.py) -->
            <div class="cs-ict-tables-wrap">
                <!-- 최근 발생한 타점 신호 -->
                <div class="cs-table-card">
                    <div class="cs-table-header">
                        <span><i class="ph-fill ph-crosshair" style="color: #00e676;"></i> 최근 발생한 타점 신호 (ICT Mitigation & HTS)</span>
                        <span style="font-size: 11px; color: var(--cs-text-muted);">최근 ${sortedSignals.length}건</span>
                    </div>
                    ${signalsTableHtml}
                </div>

                <!-- 활성화된 ICT 구간 가격 정보 -->
                <div class="cs-table-card">
                    <div class="cs-table-header">
                        <span><i class="ph-fill ph-stack" style="color: #38bdf8;"></i> 활성화된 ICT 구간(Zone) 가격 정보표</span>
                        <span style="font-size: 11px; color: var(--cs-text-muted);">
                            ${state.strictMode ? '<span style="color:#fbbf24; font-weight:700; margin-right:6px;"><i class="ph-fill ph-lightning"></i> 고확률 스윕</span>' : ''}
                            전체 활성 ${allActiveZones.length} · 필터 ${filteredActiveZones.length} · 표시 ${activeZones.length}개
                        </span>
                    </div>
                    ${zonesTableHtml}
                </div>
            </div>

            <!-- [P3-02 · v113] 통합 신호 근거 · 사후 성과 타임라인 (분류 필터 · 승률/평균수익 배지 · 기본 10건 + 전체 펼치기/접기 · CSV · 리플레이/계산기 연동) -->
            <div id="cs-signal-timeline-slot"></div>

            <!-- [v107] 반박 리스크 레이더 (Devil's Advocate · 0-LLM 결정론적 점검) -->
            <div id="cs-devils-advocate-slot"></div>

            <!-- 활성 퀀트 랩 보조지표 실시간 타점 & 핵심 수치 분석표 (활성 시에만 자동 표시 · 기존 ICT 표 무영향) -->
            <div id="cs-ql-bottom-tables-slot"></div>

            <!-- 시그널 과거 조건별 모의 성과 백테스터 (로컬 캔들 시뮬레이션 · 서버 부하 0) -->
            <div id="cs-backtest-panel" class="cs-table-card" style="margin-top:14px;">
                ${renderSignalBacktestHtml(stock)}
            </div>
        `;

        renderSignalTimelineCard(stock);
        renderDevilsAdvocateCard(stock);
        renderQuantLabBottomTables();

        const btnBriefAccum = briefingEl.querySelector('#cs-btn-brief-enable-accum');
        if (btnBriefAccum) {
            btnBriefAccum.addEventListener('click', () => {
                const chk = document.getElementById('cs-chk-investor-accum');
                if (chk && !chk.checked) {
                    chk.checked = true;
                    chk.dispatchEvent(new Event('change', { bubbles: true }));
                } else if (state.currentStock) {
                    loadAndRenderInvestorAccum(state.currentStock);
                }
            });
        }

        // ICT 타점·구름대 표 행 클릭 -> 해당 캔들로 차트 즉시 점프·하이라이트 (Upgrade ③)
        briefingEl.querySelectorAll('tr.cs-jumpable-row[data-jump-time]').forEach(tr => {
            tr.addEventListener('click', () => {
                const jt = tr.getAttribute('data-jump-time');
                const jp = Number(tr.getAttribute('data-jump-price') || 0);
                if (jt) jumpChartToTime(jt, jp);
            });
        });

        bindSignalBacktestEvents(stock);
        captureCurrentStockQuantSummary();
    }

    // =========================================================================
    // [v107 Feature #3] 😈 반박 리스크 레이더 (Devil's Advocate · 0-LLM)
    // =========================================================================
    function evaluateDevilsAdvocateFlags(stockArg) {
        const stock = stockArg || state.currentStock;
        const flags = [];
        if (!stock) return flags;
        const cleanCode = String(stock.code || state.selectedStockCode || '').trim().toUpperCase();
        const stockNameLow = String(stock.name || '').trim().toLowerCase();
        const isOv = isOverseasStock(cleanCode, stock.market);
        const candles = Array.isArray(state.currentCandles) ? state.currentCandles : [];

        // (a) Bearish Quant Lab engines count
        try {
            const bData = (window.ChartQuantLab && typeof window.ChartQuantLab.getBottomAnalysisData === 'function')
                ? window.ChartQuantLab.getBottomAnalysisData()
                : null;
            const lvls = (bData && Array.isArray(bData.levels)) ? bData.levels : [];
            if (lvls.length > 0) {
                const bearLvls = lvls.filter(l => l && l.bias === 'bear');
                const bullLvls = lvls.filter(l => l && l.bias === 'bull');
                if (bearLvls.length >= 3 || (bearLvls.length > 0 && bearLvls.length > bullLvls.length)) {
                    const names = bearLvls.slice(0, 4).map(l => l.name || l.engineId).join(', ');
                    flags.push({
                        level: bearLvls.length >= 3 ? 'high' : 'warn',
                        title: `퀀트 엔진 약세 신호 우위 (약세 ${bearLvls.length} vs 강세 ${bullLvls.length})`,
                        detail: `${names}${bearLvls.length > 4 ? ` 외 ${bearLvls.length - 4}종` : ''}에서 약세 편향이 관측됩니다. 상승 시나리오 전 추세 재확인이 필요합니다.`
                    });
                }
            }
        } catch (e) {}

        // (b) O'Neil Distribution Days (>= 4 in recent 25 bars) — daily 1D ONLY to avoid intraday 5m false alarms
        try {
            if (state.activeTimeframe === '1D') {
                let activeDist25 = 0;
                if (window.ChartQuantLab && typeof window.ChartQuantLab.getOneilMetrics === 'function') {
                    const om = window.ChartQuantLab.getOneilMetrics();
                    if (om && Number.isFinite(om.activeDist25)) activeDist25 = om.activeDist25;
                } else if (candles.length >= 26) {
                    const startI = Math.max(1, candles.length - 25);
                    for (let i = startI; i < candles.length; i++) {
                        const prev = candles[i - 1];
                        const cur = candles[i];
                        if (prev && cur && prev.close > 0) {
                            const chgPct = ((cur.close - prev.close) / prev.close) * 100;
                            if (chgPct <= -0.2 && Number(cur.volume || 0) > Number(prev.volume || 0) && Number(cur.volume || 0) > 0) {
                                activeDist25++;
                            }
                        }
                    }
                }
                if (activeDist25 >= 4) {
                    flags.push({
                        level: activeDist25 >= 5 ? 'high' : 'warn',
                        title: `오닐 기관 분배일 누적 (최근 25일 내 ${activeDist25}회)`,
                        detail: `거래량 증가를 동반한 하락일이 최근 25일 내 ${activeDist25}회 관측되어 고점 매물 출회 압력을 경계할 구간입니다.`
                    });
                }
            }
        } catch (e) {}

        // (c) Overextension (Close vs SMA20 >= +18%, skipped on 1M/3M/6M/1Y) & Flat/Zero-Volume check
        try {
            if (candles.length >= 20) {
                const slice20 = candles.slice(-20);
                let sumClose = 0;
                let sumVol = 0;
                for (let i = 0; i < slice20.length; i++) {
                    sumClose += Number(slice20[i].close || 0);
                    sumVol += Number(slice20[i].volume || 0);
                }
                const sma20 = sumClose / 20;
                const avgVol20 = sumVol / 20;
                const lastClose = Number(slice20[slice20.length - 1].close || 0);
                if (!['1M', '3M', '6M', '1Y'].includes(state.activeTimeframe) && sma20 > 0 && lastClose > 0) {
                    const devPct = ((lastClose - sma20) / sma20) * 100;
                    if (devPct >= 18) {
                        flags.push({
                            level: devPct >= 28 ? 'high' : 'warn',
                            title: `20봉 이평선 대비 단기 과열 이격 (+${devPct.toFixed(1)}%)`,
                            detail: `현재 종가(${formatPrice(lastClose, isOv)})가 20봉 평균(${formatPrice(sma20, isOv)})을 +${devPct.toFixed(1)}% 상회해 단기 되돌림 변동성에 유의할 구간입니다.`
                        });
                    }
                }
                if (avgVol20 === 0) {
                    flags.push({
                        level: 'warn',
                        title: '최근 20봉 평균 거래량 0 (유동성·거래량 피드 공백)',
                        detail: '최근 20봉 거래량이 0으로 집계되어 거래량 기반 지표 신뢰도 저하 또는 유동성 부족 가능성을 점검해야 합니다.'
                    });
                }
            }
        } catch (e) {}

        // (d) Upcoming 14-day SEIBro lockup or 14-day earnings
        try {
            const nowKstStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
            const kstTodayMs = new Date(`${nowKstStr}T00:00:00+09:00`).getTime();

            const mn = window._dajavataMarketNoteCache;
            if (mn && mn.lockup_schedule && Array.isArray(mn.lockup_schedule.items)) {
                const seenLk = new Set();
                mn.lockup_schedule.items.forEach(x => {
                    if (!x) return;
                    const xCode = String(x.code || '').trim().toUpperCase();
                    const xNameLow = String(x.name || x.stockName || '').trim().toLowerCase();
                    const matched = (xCode && xCode === cleanCode)
                        || (stockNameLow.length >= 2 && /[가-힣]/.test(stockNameLow) && xNameLow === stockNameLow);
                    if (!matched) return;
                    const dtStr = String(x.date || '').slice(0, 10);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return;
                    const dDiff = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
                    if (dDiff < 0 || dDiff > 14) return;
                    const dedupK = `${xCode || xNameLow}|${dtStr}`;
                    if (seenLk.has(dedupK)) return;
                    seenLk.add(dedupK);
                    const ratioVal = x.ratio != null ? Number(x.ratio) : (x.lockup_ratio != null ? Number(x.lockup_ratio) : null);
                    const ratioTxt = (ratioVal != null && Number.isFinite(ratioVal) && ratioVal > 0) ? ` · 발행주식 대비 ${ratioVal.toFixed(1)}%` : '';
                    flags.push({
                        level: dDiff <= 3 ? 'high' : 'warn',
                        title: `SEIBro 의무보유 해제 예정 (${dDiff === 0 ? 'D-Day' : `D-${dDiff}`} · ${dtStr})`,
                        detail: `14일 이내 보호예수 물량 해제 일정(${dtStr}${ratioTxt})이 예정되어 있어 단기 오버행 수급 변화를 점검할 필요가 있습니다.`
                    });
                });
            }

            const qHub = window._dajavataQuantHubCache;
            const qCal = qHub && qHub.calendar;
            if (qCal && cleanCode) {
                const earnPool = [];
                const pushEarn = (arr, fallbackDt = '') => {
                    if (!Array.isArray(arr)) return;
                    arr.forEach(e => {
                        if (e && typeof e === 'object') earnPool.push(fallbackDt && !e.date ? { ...e, date: fallbackDt } : e);
                    });
                };
                pushEarn(qCal.us_earnings);
                if (qCal.months && typeof qCal.months === 'object') {
                    Object.values(qCal.months).forEach(mo => {
                        if (!mo || typeof mo !== 'object') return;
                        if (Array.isArray(mo.earnings)) pushEarn(mo.earnings);
                        else if (mo.earnings && typeof mo.earnings === 'object') {
                            Object.entries(mo.earnings).forEach(([dt, arr]) => pushEarn(arr, dt));
                        }
                        pushEarn(mo.us_earnings);
                    });
                }
                ['us', 'kr'].forEach(mk => {
                    const sub = qCal[mk];
                    if (sub && typeof sub === 'object' && Array.isArray(sub.earnings)) pushEarn(sub.earnings);
                });
                const seenEarn = new Set();
                earnPool.forEach(e => {
                    const sym = String(e.symbol || e.ticker || e.code || e.s || '').trim().toUpperCase();
                    if (!sym || sym !== cleanCode) return;
                    const dtStr = String(e.date || e.d || '').slice(0, 10);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return;
                    const dDiff = Math.round((new Date(`${dtStr}T00:00:00+09:00`).getTime() - kstTodayMs) / 86400000);
                    if (dDiff < 0 || dDiff > 14) return;
                    if (seenEarn.has(dtStr)) return;
                    seenEarn.add(dtStr);
                    flags.push({
                        level: dDiff <= 3 ? 'high' : 'warn',
                        title: `실적 발표 일정 임박 (${dDiff === 0 ? 'D-Day' : `D-${dDiff}`} · ${dtStr})`,
                        detail: `14일 이내 실적 발표(${dtStr})가 예정되어 있어 발표 전후 갭 변동성 확대 가능성에 유의해야 합니다.`
                    });
                });
            }
        } catch (e) {}

        // (e) Active compare overlay negative RS Alpha
        try {
            if (state.compareSymbol && Number.isFinite(state.lastCompareAlpha) && state.lastCompareAlpha < 0) {
                const cmpLbl = state.lastCompareLabel || state.compareSymbol;
                flags.push({
                    level: state.lastCompareAlpha <= -5 ? 'high' : 'warn',
                    title: `비교 기준(${cmpLbl}) 대비 상대강도 열위 (RS Alpha ${state.lastCompareAlpha.toFixed(1)}%p)`,
                    detail: `활성 비교 오버레이 기준 ${cmpLbl} 대비 구간 수익률이 하회하고 있어 상대 주도력 약화 여부를 점검해야 합니다.`
                });
            }
        } catch (e) {}

        // (f) Triggered 0-LLM Thesis Checks (if DajavataThesisChecks module is present)
        try {
            if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                const tcRaw = window.DajavataThesisChecks.evaluateForCode(cleanCode, { stock, candles });
                const list = Array.isArray(tcRaw)
                    ? tcRaw.filter(it => it && (it.triggered === true || it.status === 'triggered' || it.hit === true))
                    : (tcRaw && Array.isArray(tcRaw.triggered)
                        ? tcRaw.triggered
                        : (tcRaw && Array.isArray(tcRaw.items)
                            ? tcRaw.items.filter(it => it && (it.triggered === true || it.status === 'triggered'))
                            : []));
                list.forEach(it => {
                    flags.push({
                        level: 'high',
                        title: `시나리오 반박(Kill-Switch) 조건 도달: ${String(it.title || it.label || it.name || '점검 항목')}`,
                        detail: String(it.detail || it.reason || it.message || '사전 등록한 무효화 조건이 현재 시세·지표 기준으로 충족되었습니다.')
                    });
                });
            }
        } catch (e) {}

        // (g) [v108 U-2] 0-LLM Negative-Catalyst Keyword Bridge (공시/속보 경고)
        try {
            let negHits = [];
            if (typeof window.dajavataFindNegativeCatalysts === 'function') {
                const extHits = window.dajavataFindNegativeCatalysts(cleanCode, stock.name || '');
                if (Array.isArray(extHits) && extHits.length > 0) negHits = extHits;
            }
            if (negHits.length === 0 && window._dajavataNewsWireCache) {
                const NEG_KW_RE = /유상증자|전환사채|신주인수권|감자|횡령|거래정지|불성실공시|Form\s*4|Offering|Dilution/i;
                const nwRaw = window._dajavataNewsWireCache;
                const nwList = Array.isArray(nwRaw)
                    ? nwRaw
                    : (Array.isArray(nwRaw.items) ? nwRaw.items : (Array.isArray(nwRaw.articles) ? nwRaw.articles : (Array.isArray(nwRaw.news) ? nwRaw.news : [])));
                const baseKrName = stockNameLow.replace(/\s*\([^)]*\)\s*$/, '').trim();
                const seenTitles = new Set();
                for (let i = 0; i < nwList.length; i++) {
                    const it = nwList[i];
                    if (!it || typeof it !== 'object') continue;
                    const title = String(it.title || it.headline || '').trim();
                    const summary = String(it.summary || it.description || '').trim();
                    const blob = `${title} ${summary}`;
                    const kwMatch = blob.match(NEG_KW_RE);
                    if (!kwMatch) continue;
                    const itCode = String(it.code || it.ticker || it.symbol || '').trim().toUpperCase();
                    const itCodes = Array.isArray(it.codes) ? it.codes.map(c => String(c || '').trim().toUpperCase()) : [];
                    const blobLow = blob.toLowerCase();
                    const codeHit = (cleanCode && (itCode === cleanCode || itCodes.includes(cleanCode)))
                        || (cleanCode.length >= 2 && new RegExp(`(^|[^A-Z0-9])${cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Z0-9]|$)`).test(blob.toUpperCase()));
                    const nameHit = baseKrName.length >= 2 && /[가-힣]/.test(baseKrName) && blobLow.includes(baseKrName);
                    if (!codeHit && !nameHit) continue;
                    const tKey = title.toLowerCase();
                    if (tKey && seenTitles.has(tKey)) continue;
                    if (tKey) seenTitles.add(tKey);
                    negHits.push({ keyword: kwMatch[0], title: title || summary.slice(0, 60), source: it.source || '' });
                    if (negHits.length >= 5) break;
                }
            }
            if (negHits.length > 0) {
                const kws = Array.from(new Set(negHits.map(h => String(h.keyword || h.tag || '리스크')).filter(Boolean))).slice(0, 3).join('·');
                const topTitles = negHits.slice(0, 2).map(h => String(h.title || h.headline || '').trim()).filter(Boolean).join(' / ');
                flags.push({
                    level: 'high',
                    title: `🚨 공시/속보 경고 (${negHits.length}건 · ${kws})`,
                    detail: topTitles
                        ? `${topTitles} — 희석·지배구조·공시 변동성 요인이 감지되어 원문 공시 확인이 필요합니다.`
                        : '최근 속보·공시에서 지분 희석 또는 거래 리스크 관련 키워드가 감지되어 원문 확인이 필요합니다.'
                });
            }
        } catch (e) {}

        return flags;
    }

    let _daIntelHydrateRequested = false;
    function renderDevilsAdvocateCard(stockArg) {
        const slot = document.getElementById('cs-devils-advocate-slot');
        if (!slot) return;
        const stock = stockArg || state.currentStock;
        if (!stock) {
            slot.innerHTML = '';
            return;
        }
        if (!_daIntelHydrateRequested && (!window._dajavataMarketNoteCache || !window._dajavataNewsWireCache) && typeof window.dajavataEnsureIntelCaches === 'function') {
            _daIntelHydrateRequested = true;
            window.dajavataEnsureIntelCaches()
                .then(() => { if (state.currentStock) renderDevilsAdvocateCard(state.currentStock); })
                .catch(() => { _daIntelHydrateRequested = false; });
        }
        const flags = evaluateDevilsAdvocateFlags(stock);
        const highCnt = flags.filter(f => f.level === 'high').length;
        const warnCnt = flags.filter(f => f.level === 'warn').length;
        const collapsed = !!state.devilsAdvocateCollapsed;
        const statusCls = highCnt > 0 ? 'is-high' : (warnCnt > 0 ? 'is-warn' : 'is-clear');
        const statusText = flags.length === 0
            ? '✅ 리스크 0건'
            : (highCnt > 0 ? `🚨 주의 ${flags.length}건 (핵심 ${highCnt})` : `⚠️ 점검 ${flags.length}건`);

        const bodyHtml = flags.length === 0
            ? `<div class="cs-da-clear-banner">✅ 현재 감지된 주요 기술적·일정 반박 리스크 없음 (정기 점검 유지)</div>`
            : `<ul class="cs-da-flag-list">${flags.map(f => {
                const lvlCls = f.level === 'high' ? 'is-high' : (f.level === 'warn' ? 'is-warn' : 'is-info');
                const lvlLbl = f.level === 'high' ? '핵심' : (f.level === 'warn' ? '주의' : '참고');
                return `
                    <li class="cs-da-flag-item ${lvlCls}">
                        <span class="cs-da-lvl-pill ${lvlCls}">${lvlLbl}</span>
                        <div class="cs-da-flag-copy">
                            <strong>${escCsHtml(f.title)}</strong>
                            <span>${escCsHtml(f.detail)}</span>
                        </div>
                    </li>
                `;
            }).join('')}</ul>`;

        slot.innerHTML = `
            <section id="cs-devils-advocate-card" class="cs-table-card cs-da-card ${statusCls}${collapsed ? ' is-collapsed' : ''}" aria-label="반박 리스크 레이더">
                <div class="cs-table-header cs-da-head">
                    <div class="cs-da-title-wrap">
                        <span>😈 반박 리스크 레이더 <small class="cs-da-sub">(Devil's Advocate · 0-LLM 자동 점검)</small></span>
                        <span class="cs-da-status-badge ${statusCls}">${escCsHtml(statusText)}</span>
                    </div>
                    <button type="button" class="cs-ql-fchip cs-da-toggle-btn" id="cs-da-toggle-btn" aria-expanded="${collapsed ? 'false' : 'true'}">${collapsed ? '펼치기 ▾' : '접기 ▲'}</button>
                </div>
                <div class="cs-da-body" style="${collapsed ? 'display:none;' : ''}">
                    ${bodyHtml}
                    <div class="cs-da-footnote">* 현재 차트·퀀트 엔진·공시/실적 일정 기반 기계적 반박 점검 참고 정보이며, 투자 권유가 아닙니다.</div>
                </div>
            </section>
        `;

        const toggleBtn = slot.querySelector('#cs-da-toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                state.devilsAdvocateCollapsed = !state.devilsAdvocateCollapsed;
                renderDevilsAdvocateCard(stock);
            });
        }
    }

    // =========================================================================
    // [v107 Feature #1 / v108 M-01 + U-4] 🤖 1-Click AI 분석용 마크다운 프롬프트 생성기 (0-API Read-Only)
    // =========================================================================
    function buildAiAnalysisPrompt(mode = 'deep') {
        const stock = state.currentStock || {};
        const cleanCode = String(stock.code || state.selectedStockCode || 'UNKNOWN').trim().toUpperCase();
        const stockName = String(stock.name || cleanCode);
        const isOv = isOverseasStock(cleanCode, stock.market);
        const mktTag = isOv ? 'US' : 'KR';
        const tf = state.activeTimeframe || '1D';
        const candles = Array.isArray(state.currentCandles) ? state.currentCandles : [];
        const lastBar = candles.length ? candles[candles.length - 1] : null;
        const curPrice = Number(stock.price) > 0 ? Number(stock.price) : (lastBar ? Number(lastBar.close || 0) : 0);
        const rawChg = (stock.dailyChangeRate !== undefined && stock.dailyChangeRate !== null && stock.dailyChangeRate !== '')
            ? Number(stock.dailyChangeRate)
            : ((stock.changeRate !== undefined && stock.changeRate !== null && stock.changeRate !== '') ? Number(stock.changeRate) : NaN);
        const chgStr = Number.isFinite(rawChg) ? `${rawChg >= 0 ? '+' : ''}${rawChg.toFixed(2)}%` : 'N/A';

        const mtfEl = document.getElementById('cs-mtf-trend-strip');
        const mtfText = mtfEl ? String(mtfEl.textContent || '').replace(/\s+/g, ' ').trim() : '';

        const fmtDt = (t) => {
            if (t == null || t === '') return '-';
            try { return formatTimeDisplay(t); } catch (e) { return String(t); }
        };
        const fmtP = (p) => {
            const n = Number(p);
            if (!Number.isFinite(n) || n <= 0) return '-';
            return formatPrice(n, isOv);
        };

        // Nearest active ICT FVG/OB support & resistance zones
        const activeIct = (Array.isArray(state.currentICTZones) ? state.currentICTZones : []).filter(z => z && z.active && Number(z.top) > 0 && Number(z.bottom) > 0);
        const nearestSupZone = curPrice > 0
            ? activeIct
                .filter(z => (z.bottom + z.top) / 2 <= curPrice * 1.01)
                .sort((a, b) => Math.abs(curPrice - (a.bottom + a.top) / 2) - Math.abs(curPrice - (b.bottom + b.top) / 2))[0] || null
            : null;
        const nearestResZone = curPrice > 0
            ? activeIct
                .filter(z => (z.bottom + z.top) / 2 > curPrice * 1.01)
                .sort((a, b) => Math.abs(curPrice - (a.bottom + a.top) / 2) - Math.abs(curPrice - (b.bottom + b.top) / 2))[0] || null
            : null;

        // Foreign / Inst estimated avg price summary (when computed)
        const accumSummaryParts = [];
        const acc = state.currentInvestorAccum;
        if (acc) {
            if (acc.mode === 'US_VPVR' && acc.vpvr && acc.vpvr.avgPrice > 0) {
                const g = acc.vpvr.gapPct != null ? ` (${acc.vpvr.gapPct >= 0 ? '+' : ''}${acc.vpvr.gapPct.toFixed(1)}%)` : '';
                accumSummaryParts.push(`Anchor VWAP ${fmtP(acc.vpvr.avgPrice)}${g}`);
            } else {
                if (acc.foreign && acc.foreign.avgPrice > 0) {
                    const fg = acc.foreign.gapPct != null ? ` (${acc.foreign.gapPct >= 0 ? '+' : ''}${acc.foreign.gapPct.toFixed(1)}%)` : '';
                    accumSummaryParts.push(`외국인 추정 평단 ${fmtP(acc.foreign.avgPrice)}${fg}`);
                }
                if (acc.inst && acc.inst.avgPrice > 0) {
                    const ig = acc.inst.gapPct != null ? ` (${acc.inst.gapPct >= 0 ? '+' : ''}${acc.inst.gapPct.toFixed(1)}%)` : '';
                    accumSummaryParts.push(`기관 추정 평단 ${fmtP(acc.inst.avgPrice)}${ig}`);
                }
            }
        }

        const savedPos = getSavedPositionLevels(cleanCode);
        const daFlags = evaluateDevilsAdvocateFlags(stock);

        if (mode === 'brief') {
            const briefLines = [];
            briefLines.push(`⚡ [DAJAVATA 3줄 핵심 요약 브리핑] ${stockName} (${cleanCode} · ${mktTag}/${tf})`);
            briefLines.push(`1) 현재 시세: ${fmtP(curPrice)} (${chgStr})${mtfText ? ` | 3-TF ${mtfText}` : ''}${state.compareSymbol && Number.isFinite(state.lastCompareAlpha) ? ` | RS Alpha ${state.lastCompareAlpha >= 0 ? '+' : ''}${state.lastCompareAlpha.toFixed(1)}%p` : ''}`);
            const keyZonesTxt = [
                nearestSupZone ? `근접 지지(${nearestSupZone.type}) ${fmtP(nearestSupZone.bottom)}~${fmtP(nearestSupZone.top)}` : '',
                nearestResZone ? `근접 저항(${nearestResZone.type}) ${fmtP(nearestResZone.bottom)}~${fmtP(nearestResZone.top)}` : '',
                accumSummaryParts.length ? accumSummaryParts.join(' · ') : ''
            ].filter(Boolean).join(' | ');
            briefLines.push(`2) 핵심 가격대·수급: ${keyZonesTxt || '활성 구름대/수급 평단 미산출'}${savedPos && savedPos.entry > 0 ? ` | 내 포지션 진입 ${fmtP(savedPos.entry)} / TP ${fmtP(savedPos.tp)} / SL ${fmtP(savedPos.sl)}` : ''}`);
            const flagTxt = daFlags.length > 0 ? daFlags.slice(0, 3).map(f => f.title).join(', ') : '감지된 반박 리스크 없음';
            briefLines.push(`3) 반박 리스크(${daFlags.length}건): ${flagTxt}`);
            briefLines.push('');
            briefLines.push('위 3줄 요약만을 바탕으로 ① 핵심 추세 진단, ② 최우선 무효화 기준(Kill-Switch), ③ 관망/대응 시나리오를 정확히 3줄로 간결하게 정리해 줘.');
            return briefLines.join('\n');
        }

        const lines = [];
        lines.push(`# [DAJAVATA 차트 정량 브리핑] ${stockName} (${cleanCode})`);
        lines.push('');
        lines.push('## 1. 종목 및 차트 요약');
        lines.push(`- 종목명 / 코드: ${stockName} (${cleanCode})`);
        lines.push(`- 시장 / 타임프레임: ${mktTag}${stock.market ? ` (${stock.market})` : ''} / ${tf}`);
        lines.push(`- 현재가 / 등락률: ${fmtP(curPrice)} (${chgStr})`);
        if (mtfText) lines.push(`- 3-TF 추세 정렬: ${mtfText}`);
        if (state.compareSymbol && Number.isFinite(state.lastCompareAlpha)) {
            lines.push(`- 비교 오버레이(${state.lastCompareLabel || state.compareSymbol}): RS Alpha ${state.lastCompareAlpha >= 0 ? '+' : ''}${state.lastCompareAlpha.toFixed(1)}%p`);
        }
        if (nearestSupZone || nearestResZone) {
            const zParts = [];
            if (nearestSupZone) zParts.push(`근접 지지 [${nearestSupZone.type}] ${fmtP(nearestSupZone.bottom)} ~ ${fmtP(nearestSupZone.top)}`);
            if (nearestResZone) zParts.push(`근접 저항 [${nearestResZone.type}] ${fmtP(nearestResZone.bottom)} ~ ${fmtP(nearestResZone.top)}`);
            lines.push(`- 활성 ICT FVG/OB 근접 구간: ${zParts.join(' | ')}`);
        }
        if (accumSummaryParts.length > 0) {
            lines.push(`- 수급 매집 추정 평단: ${accumSummaryParts.join(' | ')}`);
        }

        if (candles.length > 0) {
            lines.push('');
            lines.push('### 최근 5봉 OHLCV');
            const recent5 = candles.slice(-5);
            recent5.forEach(c => {
                const volStr = Number.isFinite(Number(c.volume)) ? Math.round(Number(c.volume)).toLocaleString() : '-';
                lines.push(`- ${fmtDt(c.time)} | 시 ${fmtP(c.open)} · 고 ${fmtP(c.high)} · 저 ${fmtP(c.low)} · 종 ${fmtP(c.close)} · 거래량 ${volStr}`);
            });
        }

        // (b) User manual drawings
        lines.push('');
        lines.push('## 2. 사용자 수동 작도 (Manual Drawings)');
        const drawings = Array.isArray(state.userDrawings) ? state.userDrawings : [];
        const DRAW_NAMES = {
            trendline: '추세선',
            ray: '반직선',
            extended: '연장 추세선',
            horizontal: '수평선',
            vertical: '수직선',
            channel: '평행 채널',
            fibonacci: '피보나치 되돌림',
            fib: '피보나치 되돌림',
            fib_extension: '피보나치 확장',
            fib_ext: '피보나치 확장',
            fib_fan: '피보나치 팬',
            box: '매물대 박스',
            ruler: '가격/기간 측정',
            long_pos: '롱 포지션 박스',
            short_pos: '숏 포지션 박스',
            avwap_anchor: '수동 앵커드 VWAP',
            text: '텍스트 메모',
            brush: '자유 브러시'
        };
        if (drawings.length === 0) {
            lines.push('- 등록된 수동 작도 없음');
        } else {
            drawings.forEach((d, idx) => {
                if (!d) return;
                const tName = DRAW_NAMES[d.type]
                    || (MULTI_POINT_CONFIG && MULTI_POINT_CONFIG[d.type] && MULTI_POINT_CONFIG[d.type].name)
                    || String(d.type || '작도');
                const tfSuffix = d.tf ? ` [${d.tf}]` : '';
                if (d.type === 'horizontal') {
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix}: 가격 ${fmtP(d.price)}`);
                } else if (d.type === 'text') {
                    const a = d.anchor || {};
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix}: "${String(d.text || '').trim()}" (위치 ${fmtDt(a.time)} · ${fmtP(a.price)})`);
                } else if (d.type === 'avwap_anchor') {
                    const a = d.anchor || {};
                    const avInfo = computeManualAvwapPoints(d);
                    const liveAvTxt = (avInfo && avInfo.lastPrice > 0) ? ` · 현재 AVWAP ${fmtP(avInfo.lastPrice)}` : '';
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix}: 기준 시점 ${fmtDt(a.time)} · 기준가 ${fmtP(a.price)}${liveAvTxt}`);
                } else if (d.type === 'long_pos' || d.type === 'short_pos') {
                    const ePx = Number(d.p1 && d.p1.price);
                    const tpPx = Number(d.p2 && d.p2.price);
                    const slPx = Number(d.stopPrice);
                    let rrTxt = '';
                    if (ePx > 0 && tpPx > 0 && slPx > 0 && Math.abs(ePx - slPx) > 0) {
                        const rr = Math.abs(tpPx - ePx) / Math.abs(ePx - slPx);
                        rrTxt = ` · 손익비 1:${rr.toFixed(2)}`;
                    }
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix}: 진입 ${fmtP(ePx)} / 목표(TP) ${fmtP(tpPx)} / 손절(SL) ${fmtP(slPx)}${rrTxt}`);
                } else if (d.p1 && d.p2) {
                    const p1Px = Number(d.p1.price);
                    const p2Px = Number(d.p2.price);
                    const diffPct = (p1Px > 0 && p2Px > 0) ? ` (${((p2Px - p1Px) / p1Px * 100) >= 0 ? '+' : ''}${(((p2Px - p1Px) / p1Px) * 100).toFixed(1)}%)` : '';
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix}: ${fmtDt(d.p1.time)} (${fmtP(p1Px)}) → ${fmtDt(d.p2.time)} (${fmtP(p2Px)})${diffPct}`);
                } else if (Array.isArray(d.points) && d.points.length > 0) {
                    const ptsSummary = d.points.slice(0, 4).map(pt => `${fmtDt(pt && pt.time)}(${fmtP(pt && pt.price)})`).join(' → ');
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix} (${d.points.length}점): ${ptsSummary}${d.points.length > 4 ? ' …' : ''}`);
                } else {
                    lines.push(`- #${idx + 1} ${tName}${tfSuffix}`);
                }
            });
        }

        // (c) Saved My Position
        lines.push('');
        lines.push('## 3. 저장된 내 포지션 / 매매계획');
        if (!savedPos) {
            lines.push('- 저장된 포지션·매매계획 없음');
        } else {
            const posParts = [];
            posParts.push(`방향: ${savedPos.direction || 'Long'}`);
            if (savedPos.entry > 0) posParts.push(`${savedPos.entryLabel || '진입'}: ${fmtP(savedPos.entry)}`);
            if (savedPos.qty > 0) posParts.push(`수량: ${savedPos.qty.toLocaleString()}`);
            if (savedPos.tp > 0) posParts.push(`목표가(TP): ${fmtP(savedPos.tp)}`);
            if (savedPos.sl > 0) posParts.push(`손절가(SL): ${fmtP(savedPos.sl)}`);
            if (savedPos.entry > 0 && savedPos.tp > 0 && savedPos.sl > 0 && Math.abs(savedPos.entry - savedPos.sl) > 0) {
                const rr = Math.abs(savedPos.tp - savedPos.entry) / Math.abs(savedPos.entry - savedPos.sl);
                posParts.push(`손익비(R:R): 1:${rr.toFixed(2)}`);
            }
            lines.push(`- ${posParts.join(' | ')}`);
        }

        // (d) Active 33 Quant Lab engines (V1 18 + V2 15)
        lines.push('');
        lines.push('## 4. 활성 33대 퀀트 랩 엔진 요약 (V1 + V2)');
        const compactQ = (window.ChartQuantLab && typeof window.ChartQuantLab.getCompactQuantSummary === 'function')
            ? window.ChartQuantLab.getCompactQuantSummary()
            : null;
        const bData = (window.ChartQuantLab && typeof window.ChartQuantLab.getBottomAnalysisData === 'function')
            ? window.ChartQuantLab.getBottomAnalysisData()
            : null;
        const bDataV2 = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBottomAnalysisData === 'function')
            ? window.ChartQuantLabV2.getBottomAnalysisData()
            : null;
        const compactV2 = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getCompactQuantSummary === 'function')
            ? window.ChartQuantLabV2.getCompactQuantSummary()
            : [];
        if (compactQ) {
            const qMeta = [];
            if (compactQ.score != null) qMeta.push(`4축 스코어 ${compactQ.score}/100`);
            if (compactQ.mtfDir) qMeta.push(`상위 MTF 방향 ${compactQ.mtfDir}`);
            qMeta.push(`강세 편향 엔진 ${compactQ.bullCount || 0}종`);
            if (compactV2.length) qMeta.push(`V2 신규 활성 ${compactV2.length}종`);
            lines.push(`- 종합 요약: ${qMeta.join(' · ')}`);
        }
        const lvls = [
            ...((bData && Array.isArray(bData.levels)) ? bData.levels : []),
            ...((bDataV2 && Array.isArray(bDataV2.levels)) ? bDataV2.levels : [])
        ];
        if (lvls.length === 0) {
            lines.push('- 활성화된 퀀트 랩 엔진 없음');
        } else {
            lvls.forEach(lv => {
                const biasLbl = lv.bias === 'bull' ? '강세' : (lv.bias === 'bear' ? '약세' : '중립');
                lines.push(`- ${lv.name || lv.engineId} [${biasLbl}]: ${lv.statusText || '-'} | 핵심 레벨: ${lv.keyLevelsText || '-'}`);
            });
        }
        const cfsSum = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getCompactSummary === 'function')
            ? window.ChartFormulaStudio.getCompactSummary()
            : null;
        if (cfsSum && cfsSum.activeCount > 0) {
            lines.push('');
            lines.push(`## 4-B. 활성 커스텀 수식 스튜디오 요약 (${cfsSum.activeCount}종)`);
            cfsSum.lines.forEach(l => lines.push(`- ${l}`));
        }
        const recentSigs = (bData && Array.isArray(bData.signals)) ? bData.signals.slice(0, 8) : [];
        if (recentSigs.length > 0) {
            lines.push('');
            lines.push('### 최근 퀀트 시그널 (최대 8건)');
            recentSigs.forEach(s => {
                const tStr = s.timeText || fmtDt(s.time);
                const pStr = s.priceText || fmtP(s.price);
                lines.push(`- [${tStr}] ${s.engineName || s.engineId} · ${s.badgeText || s.label || '-'} @ ${pStr}`);
            });
        }

        // Auto-detected Devil's Advocate risk summary (if any)
        if (daFlags.length > 0) {
            lines.push('');
            lines.push('## 5. 자동 감지된 반박 리스크(Red Flags)');
            daFlags.forEach(f => {
                lines.push(`- [${f.level === 'high' ? '핵심' : '주의'}] ${f.title}: ${f.detail}`);
            });
        }

        // (e) Devil's Advocate structured question
        lines.push('');
        lines.push("## 6. AI 분석 요청 (Devil's Advocate 반박 리스크 점검)");
        lines.push('위 데이터를 근거로 ① 현재 시나리오의 핵심 근거, ② 이 시나리오가 틀릴 수 있는 반박 리스크 3가지(Kill-Switch 무효화 기준가 포함), ③ 주요 지지·저항 대응 시나리오를 객관적으로 분석해 줘.');

        return lines.join('\n');
    }

    function runSignalBacktestOnCandles(candles, entryIndices, tpPct, slPct, maxHold, dir = 'long', opts = {}) {
        if (!candles || candles.length < 15 || !entryIndices || entryIndices.length === 0) {
            return { trades: 0, winRate: 0, cumRet: 0, avgRR: 0, avgRet: 0, expectancyPct: 0, profitFactor: 0, mdd: 0, eqSeries: [], tradeLog: [] };
        }
        const isShort = (dir === 'short');
        const costPct = (opts && Number(opts.costPct) > 0) ? Number(opts.costPct) : 0;
        const sortedIdx = Array.from(new Set(entryIndices)).sort((a, b) => a - b);
        let equity = 100;
        let peak = 100;
        let maxDd = 0;
        let wins = 0;
        let totalGain = 0;
        let totalLoss = 0;
        let sumRet = 0;
        let lossCnt = 0;
        let trades = 0;
        let nextAllowedIdx = 0;
        const eqSeries = [{ time: candles[0] ? candles[0].time : '', eq: 100 }];
        const tradeLog = [];

        // [추가 04 / v135 P2-02] 체결 가정 선택: 기본 'signal_close'(신호 봉 종가) vs 'next_open'(다음 봉 시가 체결 검증)
        const fillMode = (opts && opts.fillMode === 'next_open') ? 'next_open' : 'signal_close';
        let blownUp = false;
        for (const idx of sortedIdx) {
            if (idx < nextAllowedIdx || idx < 0 || idx >= candles.length - 1) continue;
            const entryBarIdx = fillMode === 'next_open' ? (idx + 1) : idx;
            const firstCheckIdx = fillMode === 'next_open' ? entryBarIdx : (idx + 1);
            if (entryBarIdx >= candles.length || firstCheckIdx >= candles.length) continue;
            const entryPx = fillMode === 'next_open'
                ? Number(candles[entryBarIdx].open || candles[entryBarIdx].close || 0)
                : Number(candles[idx].close || 0);
            if (entryPx <= 0) continue;
            const tpPx = isShort ? entryPx * (1 - tpPct / 100) : entryPx * (1 + tpPct / 100);
            const slPx = isShort ? entryPx * (1 + slPct / 100) : entryPx * (1 - slPct / 100);
            let exitIdx = Math.min(candles.length - 1, fillMode === 'next_open' ? (entryBarIdx + Math.max(1, maxHold) - 1) : (entryBarIdx + maxHold));
            let exitPx = Number(candles[exitIdx].close || entryPx);
            let reason = '만기';

            for (let j = firstCheckIdx; j <= exitIdx; j++) {
                const c = candles[j];
                const cOpen = Number(c.open || c.close || entryPx);
                const skipOpenGap = (fillMode === 'next_open' && j === entryBarIdx);
                if (isShort) {
                    // 숏: 갭상승 손절 우선 -> 갭하락 익절 -> 장중 고가 손절 우선 -> 장중 저가 익절
                    if (!skipOpenGap && cOpen >= slPx) {
                        exitPx = cOpen;
                        exitIdx = j;
                        reason = 'SL';
                        break;
                    }
                    if (!skipOpenGap && cOpen <= tpPx) {
                        exitPx = cOpen;
                        exitIdx = j;
                        reason = 'TP';
                        break;
                    }
                    if (c.high >= slPx) {
                        exitPx = slPx;
                        exitIdx = j;
                        reason = 'SL';
                        break;
                    }
                    if (c.low <= tpPx) {
                        exitPx = tpPx;
                        exitIdx = j;
                        reason = 'TP';
                        break;
                    }
                } else {
                    // 갭하락 시가 체결 (손절가 아래로 시가 출발 시 실제 시가로 손실 정직 반영)
                    if (!skipOpenGap && cOpen <= slPx) {
                        exitPx = cOpen;
                        exitIdx = j;
                        reason = 'SL';
                        break;
                    }
                    // 갭상승 시가 체결
                    if (!skipOpenGap && cOpen >= tpPx) {
                        exitPx = cOpen;
                        exitIdx = j;
                        reason = 'TP';
                        break;
                    }
                    // 장중 터치: 동일 봉에서 SL·TP 동시 도달 시 보수적으로 손절(SL) 우선 처리
                    if (c.low <= slPx) {
                        exitPx = slPx;
                        exitIdx = j;
                        reason = 'SL';
                        break;
                    }
                    if (c.high >= tpPx) {
                        exitPx = tpPx;
                        exitIdx = j;
                        reason = 'TP';
                        break;
                    }
                }
            }
            const rawRet = isShort
                ? ((entryPx - exitPx) / entryPx) * 100
                : ((exitPx - entryPx) / entryPx) * 100;
            const ret = costPct > 0 ? (rawRet - costPct) : rawRet;
            trades += 1;
            sumRet += ret;
            nextAllowedIdx = exitIdx + 1;
            if (ret > 0) {
                wins += 1;
                totalGain += ret;
            } else {
                lossCnt += 1;
                totalLoss += Math.abs(ret);
            }
            if (ret <= -100) blownUp = true;
            const clampedRet = Math.max(-99, ret);
            equity = equity * (1 + clampedRet / 100);
            if (equity > peak) peak = equity;
            const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
            if (dd > maxDd) maxDd = dd;
            eqSeries.push({ time: candles[exitIdx].time, eq: Number(equity.toFixed(2)) });
            tradeLog.push({
                entryTime: candles[entryBarIdx].time,
                exitTime: candles[exitIdx].time,
                entryPx,
                exitPx,
                ret: Number(ret.toFixed(2)),
                reason,
                fillMode
            });
        }

        const winRate = trades > 0 ? (wins / trades) * 100 : 0;
        const avgWin = wins > 0 ? totalGain / wins : 0;
        const avgLoss = lossCnt > 0 ? totalLoss / lossCnt : 0;
        const avgRR = avgLoss > 0 ? (avgWin / avgLoss) : null;
        const avgRet = trades > 0 ? (sumRet / trades) : 0;
        const profitFactor = totalLoss > 0 ? (totalGain / totalLoss) : (totalGain > 0 ? Infinity : 0);
        return {
            trades,
            winRate,
            cumRet: equity - 100,
            avgRR,
            avgRet,
            expectancyPct: avgRet,
            profitFactor,
            mdd: maxDd,
            blownUp,
            eqSeries,
            tradeLog: (opts && opts.fullTradeLog) ? tradeLog : tradeLog.slice(-40)
        };
    }

    function renderBtInlineDetailHtml(card, isOverseas) {
        if (!card || !card.res) return '';
        const r = card.res;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const eqPts = Array.isArray(r.eqSeries) ? r.eqSeries : [];
        const logs = Array.isArray(r.tradeLog) ? r.tradeLog.slice().reverse() : [];
        const expVal = Number.isFinite(Number(r.expectancyPct)) ? Number(r.expectancyPct) : (Number(r.avgRet) || 0);
        let svgHtml = '';
        const oosInfo = (state.btShowOos && card.oosData) ? card.oosData : null;
        const useTwoTone = !!(oosInfo && oosInfo.isRes && oosInfo.oosRes && (oosInfo.isRes.trades + oosInfo.oosRes.trades > 0));
        if (useTwoTone) {
            const isSeq = Array.isArray(oosInfo.isRes.eqSeries) && oosInfo.isRes.eqSeries.length ? oosInfo.isRes.eqSeries : [{ eq: 100 }];
            const isEndEq = Number(isSeq[isSeq.length - 1].eq) || 100;
            const oosRawSeq = Array.isArray(oosInfo.oosRes.eqSeries) && oosInfo.oosRes.eqSeries.length > 1 ? oosInfo.oosRes.eqSeries.slice(1) : [];
            const oosChained = oosRawSeq.map(p => ({ time: p.time, eq: isEndEq * ((Number(p.eq) || 100) / 100) }));
            const combinedSeq = [...isSeq, ...oosChained];
            const splitPtIdx = isSeq.length - 1;
            const vals = combinedSeq.map(p => Number(p.eq) || 100);
            const minV = Math.min(96, ...vals);
            const maxV = Math.max(104, ...vals);
            const span = Math.max(1e-6, maxV - minV);
            const W = 420, H = 84, pL = 8, pR = 8, pT = 12, pB = 10;
            const toX = (i) => pL + (i / Math.max(1, combinedSeq.length - 1)) * (W - pL - pR);
            const toY = (v) => pT + (1 - (v - minV) / span) * (H - pT - pB);
            const y100 = toY(100).toFixed(1);
            const splitX = toX(splitPtIdx).toFixed(1);
            const isPtsStr = combinedSeq.slice(0, splitPtIdx + 1).map((p, i) => `${toX(i).toFixed(1)},${toY(Number(p.eq) || 100).toFixed(1)}`).join(' ');
            const oosPtsStr = oosChained.length > 0
                ? combinedSeq.slice(splitPtIdx).map((p, k) => `${toX(splitPtIdx + k).toFixed(1)},${toY(Number(p.eq) || 100).toFixed(1)}`).join(' ')
                : '';
            const baseClr = isLight ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.38)';
            const isClr = '#3b82f6';
            const oosClr = (oosInfo.status === 'warn' || oosInfo.status === 'is-warn') ? (isLight ? '#b45309' : '#f59e0b') : '#10b981';
            const finalChainedRet = (combinedSeq[combinedSeq.length - 1].eq || 100) - 100;
            const finalClr = finalChainedRet >= 0 ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');
            const labelX = Math.max(pL + 22, Math.min(W - pR - 22, Number(splitX)));
            svgHtml = `
                <div class="cs-bt-spark-wrap">
                    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="cs-bt-spark-svg" role="img" aria-label="IS 및 OOS 2톤 누적 자산곡선 스파크라인">
                        <line x1="${pL}" y1="${y100}" x2="${W - pR}" y2="${y100}" stroke="${baseClr}" stroke-width="1" stroke-dasharray="4 3" />
                        <line x1="${splitX}" y1="4" x2="${splitX}" y2="${H - 4}" stroke="${baseClr}" stroke-width="1.1" stroke-dasharray="3 3" />
                        <text x="${labelX.toFixed(1)}" y="10" text-anchor="middle" font-size="8.5" font-weight="700" fill="${isLight ? '#475569' : '#94a3b8'}">IS | OOS</text>
                        ${isSeq.length >= 2 ? `<polyline fill="none" stroke="${isClr}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${isPtsStr}" />` : ''}
                        ${oosPtsStr ? `<polyline fill="none" stroke="${oosClr}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${oosPtsStr}" />` : ''}
                    </svg>
                    <div class="cs-bt-spark-meta">
                        <span><b style="color:${isClr};">IS(70%)</b> ${oosInfo.isRes.trades}회 · <b style="color:${oosClr};">OOS(30%)</b> ${oosInfo.oosRes.trades}회</span>
                        <strong style="color:${finalClr};">기대값 ${expVal >= 0 ? '+' : ''}${expVal.toFixed(2)}% · 최종 ${finalChainedRet >= 0 ? '+' : ''}${finalChainedRet.toFixed(1)}%</strong>
                    </div>
                </div>
            `;
        } else if (eqPts.length >= 2) {
            const vals = eqPts.map(p => Number(p.eq) || 100);
            const minV = Math.min(96, ...vals);
            const maxV = Math.max(104, ...vals);
            const span = Math.max(1e-6, maxV - minV);
            const W = 420, H = 84, pL = 8, pR = 8, pT = 10, pB = 10;
            const toX = (i) => pL + (i / Math.max(1, eqPts.length - 1)) * (W - pL - pR);
            const toY = (v) => pT + (1 - (v - minV) / span) * (H - pT - pB);
            const ptsStr = eqPts.map((p, i) => `${toX(i).toFixed(1)},${toY(Number(p.eq) || 100).toFixed(1)}`).join(' ');
            const y100 = toY(100).toFixed(1);
            const lineClr = r.cumRet >= 0 ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');
            const baseClr = isLight ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.38)';
            svgHtml = `
                <div class="cs-bt-spark-wrap">
                    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="cs-bt-spark-svg" role="img" aria-label="누적 자산곡선 스파크라인">
                        <line x1="${pL}" y1="${y100}" x2="${W - pR}" y2="${y100}" stroke="${baseClr}" stroke-width="1" stroke-dasharray="4 3" />
                        <polyline fill="none" stroke="${lineClr}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${ptsStr}" />
                    </svg>
                    <div class="cs-bt-spark-meta">
                        <span>시작 100% · 기대값 ${expVal >= 0 ? '+' : ''}${expVal.toFixed(2)}%</span>
                        <strong style="color:${lineClr};">최종 ${r.cumRet >= 0 ? '+' : ''}${r.cumRet.toFixed(1)}% (MDD -${r.mdd.toFixed(1)}%)</strong>
                    </div>
                </div>
            `;
        }
        const rowsHtml = logs.length > 0 ? `
            <div class="cs-bt-tradelog-scroll">
                <table class="cs-data-table cs-bt-tradelog-table">
                    <thead>
                        <tr>
                            <th>진입일</th>
                            <th>청산일</th>
                            <th>결과</th>
                            <th>사유</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${logs.map(tr => {
                            const rCls = tr.reason === 'TP' ? 'is-tp' : (tr.reason === 'SL' ? 'is-sl' : 'is-exp');
                            const retClr = tr.ret > 0 ? (isLight ? '#059669' : '#34d399') : (tr.ret < 0 ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#475569' : '#94a3b8'));
                            return `
                                <tr class="cs-jumpable-row" data-bt-log-time="${escCsHtml(String(tr.entryTime))}" data-bt-log-price="${Number(tr.entryPx) || 0}" title="클릭하여 진입 캔들로 차트 즉시 점프">
                                    <td style="font-family:monospace; white-space:nowrap;">${escCsHtml(formatTimeDisplay(tr.entryTime))} ↗</td>
                                    <td style="font-family:monospace; white-space:nowrap;">${escCsHtml(formatTimeDisplay(tr.exitTime))}</td>
                                    <td style="font-family:monospace; font-weight:800; color:${retClr}; white-space:nowrap;">${tr.ret >= 0 ? '+' : ''}${tr.ret.toFixed(2)}%</td>
                                    <td><span class="cs-bt-reason-pill ${rCls}">${escCsHtml(tr.reason)}</span></td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        ` : `<div style="padding:14px; text-align:center; font-size:11.5px; color:${isLight ? '#475569' : '#94a3b8'};">표시할 체결 거래 내역이 없습니다.</div>`;

        return `
            <div class="cs-bt-detail-drawer">
                <div class="cs-bt-detail-head">
                    <strong>${escCsHtml(card.name)} — 자산곡선 &amp; 최근 거래 로그 (최대 40건 · 총 ${r.trades}건 · 행 클릭 시 차트 점프)${r.blownUp ? ' · ⚠ 숏 갭 계좌소진(-100%↓) 포함' : ''}</strong>
                    <div style="display:flex; align-items:center; gap:6px;">
                        ${r.trades > 0 ? `<button type="button" class="cs-ql-fchip" id="cs-bt-export-csv" data-bt-csv-key="${escCsHtml(card.key)}" title="전체 ${r.trades}건 거래 내역을 CSV 파일로 내보내기">📥 전체 거래 CSV (${r.trades}건)</button>` : ''}
                        <button type="button" class="cs-ql-fchip" id="cs-bt-detail-close">✕ 닫기</button>
                    </div>
                </div>
                ${svgHtml}
                ${rowsHtml}
            </div>
        `;
    }

    function renderSignalBacktestHtml(stock) {
        const rawCandlesAll = state.currentCandles || [];
        // [P3-03] 진행봉 제외 검증 옵션
        const candles = (state.btExcludeForming && state.lastCandleIsForming && rawCandlesAll.length > 10)
            ? rawCandlesAll.slice(0, -1)
            : rawCandlesAll;
        const preset = state.backtestPreset || 'swing';
        const btDir = state.backtestDir === 'short' ? 'short' : 'long';
        const isShortDir = btDir === 'short';
        const rules = {
            short: { label: '단기 (TP +5% / SL -3% · 7봉)', tp: 5, sl: 3, hold: 7 },
            swing: { label: '스윙 (TP +8% / SL -4% · 15봉)', tp: 8, sl: 4, hold: 15 },
            trend: { label: '추세 (TP +15% / SL -6% · 30봉)', tp: 15, sl: 6, hold: 30 }
        };
        const cfg = rules[preset] || rules.swing;

        const timeToIdx = new Map();
        candles.forEach((c, i) => timeToIdx.set(String(c.time), i));

        const ictEntries = (state.currentICTSignals || [])
            .filter(s => isShortDir ? (s.type === 'Sell') : (s.type === 'Buy'))
            .map(s => timeToIdx.get(String(s.time)))
            .filter(i => i !== undefined);

        const htsEntries = (state.currentHTSSignals || [])
            .filter(s => s.type && (isShortDir
                ? (s.type.includes('하락') || s.type.includes('BSL'))
                : (s.type.includes('상승') || s.type.includes('SSL'))))
            .map(s => timeToIdx.get(String(s.time)))
            .filter(i => i !== undefined);

        const rsiEntries = [];
        const rsiDeadThreshold = state.btRsiRelaxed40 ? 40 : 60;
        if (state.currentRSIInfo && state.currentRSIInfo.rsiList && state.currentRSIInfo.maList) {
            const { rsiList, maList } = state.currentRSIInfo;
            for (let i = 15; i < candles.length - 1; i++) {
                const rCur = rsiList[i], rPrev = rsiList[i - 1], mCur = maList[i], mPrev = maList[i - 1];
                if (rCur !== null && rPrev !== null && mCur !== null && mPrev !== null
                    && Number.isFinite(rCur) && Number.isFinite(rPrev) && Number.isFinite(mCur) && Number.isFinite(mPrev)) {
                    if (isShortDir) {
                        if (rCur < mCur && rPrev >= mPrev && rCur > rsiDeadThreshold) {
                            rsiEntries.push(i);
                        }
                    } else if (rCur > mCur && rPrev <= mPrev && rCur < 60) {
                        rsiEntries.push(i);
                    }
                }
            }
        }
        const combinedEntries = [...ictEntries, ...htsEntries, ...rsiEntries];
        const isOv = stock ? isOverseasStock(stock.code, stock.market) : false;
        const costPct = state.btIncludeCost ? (isOv ? 0.15 : 0.25) : 0;
        const btFillMode = state.btNextOpenFill ? 'next_open' : 'signal_close';
        const btOpts = { fillMode: btFillMode };
        if (costPct > 0) btOpts.costPct = costPct;

        const strategies = [
            { key: 'core:ict', name: isShortDir ? '🎯 ICT 매도 시그널' : '🎯 ICT 매수 시그널', entries: ictEntries, res: runSignalBacktestOnCandles(candles, ictEntries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts) },
            { key: 'core:hts', name: isShortDir ? '⚡ HTS 4대 급소 (매도)' : '⚡ HTS 4대 급소 (매수)', entries: htsEntries, res: runSignalBacktestOnCandles(candles, htsEntries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts) },
            { key: 'core:rsi', name: isShortDir ? `📊 Wilder RSI 데드크로스 (>${rsiDeadThreshold})` : '📊 Wilder RSI 골든크로스 (<60)', entries: rsiEntries, res: runSignalBacktestOnCandles(candles, rsiEntries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts) },
            { key: 'core:combined', name: isShortDir ? '🔥 3대 시그널 종합 매도' : '🔥 3대 시그널 종합 매매', entries: combinedEntries, res: runSignalBacktestOnCandles(candles, combinedEntries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts), highlight: true }
        ];

        const splitIdx = Math.floor(candles.length * 0.7);
        const qlBtMode = state.backtestQlMode || 'active';
        const qlEntrySetsV1 = (window.ChartQuantLab && typeof window.ChartQuantLab.getBacktestEntrySets === 'function')
            ? window.ChartQuantLab.getBacktestEntrySets(qlBtMode, btDir, { oosSplitIdx: state.btShowOos ? splitIdx : null })
            : [];
        const qlEntrySetsV2 = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBacktestEntrySets === 'function')
            ? window.ChartQuantLabV2.getBacktestEntrySets(qlBtMode, btDir)
            : [];
        const cfEntrySets = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getBacktestEntrySets === 'function')
            ? window.ChartFormulaStudio.getBacktestEntrySets(qlBtMode, btDir)
            : [];
        const qlEntrySets = [...qlEntrySetsV1, ...qlEntrySetsV2, ...cfEntrySets];
        const qlStrategies = qlEntrySets.map(set => ({
            key: `ql:${set.id || set.name}`,
            name: set.name,
            active: set.active,
            hasLookahead: !!set.hasLookahead,
            entries: set.entries || [],
            res: runSignalBacktestOnCandles(candles, set.entries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts)
        }));
        if (qlBtMode === 'active' && qlEntrySets.length >= 2) {
            const mergedHasLookahead = qlEntrySets.some(s => !!s.hasLookahead);
            const mergedQl = qlEntrySets.reduce((acc, s) => acc.concat(s.entries || []), []);
            qlStrategies.push({
                key: 'ql:merged',
                name: `⚡ 활성 퀀트 지표 종합 (${qlEntrySets.length}종${mergedHasLookahead ? ' · ⚠ 미래이동 포함' : ''})`,
                highlight: true,
                hasLookahead: mergedHasLookahead,
                entries: mergedQl,
                res: runSignalBacktestOnCandles(candles, mergedQl, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts)
            });
            if (mergedHasLookahead) {
                const causalOnlySets = qlEntrySets.filter(s => !s.hasLookahead);
                if (causalOnlySets.length > 0) {
                    const causalEntries = causalOnlySets.reduce((acc, s) => acc.concat(s.entries || []), []);
                    qlStrategies.push({
                        key: 'ql:merged_causal',
                        name: `🛡️ 인과 지표만 종합 (${causalOnlySets.length}종 · 미래이동 제외)`,
                        highlight: false,
                        hasLookahead: false,
                        entries: causalEntries,
                        res: runSignalBacktestOnCandles(candles, causalEntries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts)
                    });
                }
            }
        }
        state._lastBtRunMeta = { candles, cfg, btDir, btOpts, isOv };

        const allCards = [...strategies, ...qlStrategies];
        const isCandles = state.btShowOos ? candles.slice(0, splitIdx) : null;
        const oosCandles = state.btShowOos ? candles.slice(splitIdx) : null;
        if (state.btShowOos) {
            allCards.forEach(st => {
                if (!st || !st.res || !(st.res.trades > 0)) return;
                const rawEntries = Array.isArray(st.entries) ? st.entries : [];
                const isEntries = rawEntries.filter(ix => ix < splitIdx);
                const oosEntriesShifted = rawEntries.filter(ix => ix >= splitIdx).map(ix => ix - splitIdx);
                const isRes = runSignalBacktestOnCandles(isCandles, isEntries, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts);
                const oosRes = runSignalBacktestOnCandles(oosCandles, oosEntriesShifted, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts);
                let tagCls = 'is-low';
                let tagTxt = '표본부족';
                if (oosRes.trades >= 2 && isRes.trades >= 1) {
                    if (oosRes.winRate >= isRes.winRate - 10) {
                        tagCls = 'is-ok';
                        tagTxt = '✅ 유지';
                    } else {
                        tagCls = 'is-warn';
                        tagTxt = '⚠️ 괴리';
                    }
                }
                st.oosData = { isRes, oosRes, status: tagCls, tag: tagTxt, splitIdx };
            });
        }
        state._lastBtCards = allCards;
        const expandedCard = state.btExpandedKey
            ? (allCards.find(c => c.key === state.btExpandedKey) || null)
            : null;
        if (!expandedCard && state.btExpandedKey) {
            state.btExpandedKey = '';
        }

        const isLight = document.body && document.body.classList.contains('light-theme');
        const btnStyle = (k) => isLight
            ? `padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid ${preset === k ? '#0284c7' : '#cbd5e1'}; background:${preset === k ? '#e0f2fe' : '#f1f5f9'}; color:${preset === k ? '#0369a1' : '#334155'};`
            : `padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid ${preset === k ? '#38bdf8' : 'rgba(148,163,184,0.22)'}; background:${preset === k ? 'rgba(56,189,248,0.18)' : 'rgba(15,23,42,0.5)'}; color:${preset === k ? '#38bdf8' : '#94a3b8'};`;
        const dirBtnStyle = (d) => {
            const on = btDir === d;
            const clr = d === 'short' ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#059669' : '#34d399');
            const bg = on
                ? (d === 'short' ? (isLight ? '#fef2f2' : 'rgba(248,113,113,0.18)') : (isLight ? '#ecfdf5' : 'rgba(52,211,153,0.18)'))
                : (isLight ? '#f8fafc' : 'rgba(15,23,42,0.45)');
            const bd = on ? clr : (isLight ? '#cbd5e1' : 'rgba(148,163,184,0.22)');
            return `padding:3px 9px; border-radius:6px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid ${bd}; background:${bg}; color:${on ? clr : (isLight ? '#475569' : '#94a3b8')};`;
        };
        const modeBtnStyle = (m) => isLight
            ? `padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid ${qlBtMode === m ? '#7c3aed' : '#cbd5e1'}; background:${qlBtMode === m ? '#f3e8ff' : '#f8fafc'}; color:${qlBtMode === m ? '#6d28d9' : '#475569'};`
            : `padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; border:1px solid ${qlBtMode === m ? '#a78bfa' : 'rgba(148,163,184,0.22)'}; background:${qlBtMode === m ? 'rgba(167,139,250,0.18)' : 'rgba(15,23,42,0.45)'}; color:${qlBtMode === m ? '#c4b5fd' : '#94a3b8'};`;

        const renderStatCard = (st) => {
            const r = st.res;
            const isSel = !!(state.btExpandedKey && state.btExpandedKey === st.key);
            const retColor = r.cumRet > 0 ? (isLight ? '#059669' : '#34d399') : (r.cumRet < 0 ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#475569' : '#94a3b8'));
            const expVal = Number.isFinite(Number(r.expectancyPct)) ? Number(r.expectancyPct) : (Number(r.avgRet) || 0);
            const expColor = expVal > 0 ? (isLight ? '#059669' : '#34d399') : (expVal < 0 ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#475569' : '#94a3b8'));
            const wrColor = r.winRate >= 55 ? (isLight ? '#059669' : '#34d399') : (r.winRate >= 45 ? (isLight ? '#b45309' : '#fbbf24') : (isLight ? '#475569' : '#94a3b8'));
            const cardBg = isLight
                ? (st.highlight ? '#eff6ff' : '#f8fafc')
                : (st.highlight ? 'rgba(56,189,248,0.08)' : 'rgba(15,23,42,0.65)');
            const cardBorder = isSel
                ? (isLight ? '#0284c7' : '#38bdf8')
                : (isLight
                    ? (st.highlight ? '#38bdf8' : '#e2e8f0')
                    : (st.highlight ? 'rgba(56,189,248,0.35)' : 'rgba(148,163,184,0.14)'));
            const titleClr = isLight ? '#0f172a' : '#e2e8f0';
            const mutedClr = isLight ? '#475569' : '#64748b';
            const valClr = isLight ? '#1e293b' : '#cbd5e1';
            let oosHtml = '';
            if (state.btShowOos && st.oosData) {
                const { isRes, oosRes, status: tagCls, tag: tagTxt } = st.oosData;
                oosHtml = `
                    <div class="cs-bt-oos-strip">
                        <span>IS 승률 ${isRes.trades ? isRes.winRate.toFixed(0) + '%' : '-'} (${isRes.trades}회) → OOS 승률 ${oosRes.trades ? oosRes.winRate.toFixed(0) + '%' : '-'} (${oosRes.trades}회)</span>
                        <span class="cs-bt-oos-tag ${tagCls}">${tagTxt}</span>
                    </div>
                `;
            }
            return `
                <div class="cs-bt-stat-card is-clickable${isSel ? ' is-selected' : ''}" data-bt-card-key="${escCsHtml(st.key)}" role="button" tabindex="0" aria-expanded="${isSel ? 'true' : 'false'}" title="클릭하여 자산곡선 및 거래 로그 펼치기/접기" style="background:${cardBg}; border:1px solid ${cardBorder}; border-radius:9px; padding:11px 13px;">
                    <div style="font-size:12px; font-weight:800; color:${titleClr}; margin-bottom:6px; display:flex; justify-content:space-between; gap:6px;">
                        <span>${escCsHtml(st.name)}</span>
                        <span style="font-family:monospace; color:${mutedClr}; flex-shrink:0;">${r.trades}회 ${isSel ? '▲' : '▾'}</span>
                    </div>
                    ${r.trades > 0 ? `
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:11.5px;">
                            <div><span style="color:${mutedClr};">승률</span> <strong style="color:${wrColor}; font-family:monospace;">${r.winRate.toFixed(1)}%</strong></div>
                            <div><span style="color:${mutedClr};">누적</span> <strong style="color:${retColor}; font-family:monospace;">${r.cumRet >= 0 ? '+' : ''}${r.cumRet.toFixed(1)}%</strong></div>
                            <div><span style="color:${mutedClr};">손익비</span> <strong style="color:${valClr}; font-family:monospace;">${r.avgRR !== null ? `1:${r.avgRR.toFixed(2)}` : (r.winRate === 100 ? '무손실(∞)' : '산출 불가')}</strong></div>
                            <div><span style="color:${mutedClr};">MDD</span> <strong style="color:${isLight ? '#dc2626' : '#f87171'}; font-family:monospace;">-${r.mdd.toFixed(1)}%</strong></div>
                            <div class="cs-bt-exp-cell"><span style="color:${mutedClr};">기대값</span> <strong style="color:${expColor}; font-family:monospace;">${expVal >= 0 ? '+' : ''}${expVal.toFixed(2)}%</strong></div>
                            <div><span style="color:${mutedClr};">PF</span> <strong style="color:${valClr}; font-family:monospace;">${!Number.isFinite(r.profitFactor) ? '∞' : r.profitFactor.toFixed(2)}</strong></div>
                        </div>
                        ${oosHtml}
                    ` : `<div style="font-size:11.5px; color:${mutedClr}; padding:6px 0;">해당 기간 발생 시그널 없음</div>`}
                </div>
            `;
        };

        return `
            <div class="cs-table-header" style="flex-wrap:wrap; gap:8px;">
                <span><i class="ph-fill ph-chart-bar" style="color:${isLight ? '#7c3aed' : '#a78bfa'};"></i> 시그널 과거 조건별 모의 성과 백테스터 (${candles.length}봉 시뮬레이션 · 카드 클릭 시 상세)</span>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <button type="button" data-bt-dir="long" style="${dirBtnStyle('long')}">롱(매수)</button>
                    <button type="button" data-bt-dir="short" style="${dirBtnStyle('short')}">숏(매도)</button>
                    <span style="opacity:0.35; margin:0 2px;">|</span>
                    <button type="button" data-bt-preset="short" style="${btnStyle('short')}">단기 +5%/-3%</button>
                    <button type="button" data-bt-preset="swing" style="${btnStyle('swing')}">스윙 +8%/-4%</button>
                    <button type="button" data-bt-preset="trend" style="${btnStyle('trend')}">추세 +15%/-6%</button>
                    <span style="opacity:0.35; margin:0 2px;">|</span>
                    <button type="button" data-bt-qlmode="active" style="${modeBtnStyle('active')}" title="현재 차트에서 켠(ON) 보조지표의 과거 조건별 모의 성과 카드만 연동 표시">활성 지표 연동</button>
                    <button type="button" data-bt-qlmode="all" style="${modeBtnStyle('all')}" title="체크 여부와 무관하게 18대 시그널형 보조지표 전체 과거 조건별 모의 성과를 비교">전체 18대 비교</button>
                    <span style="opacity:0.35; margin:0 2px;">|</span>
                    <label class="cs-bt-opt-chk" title="거래당 왕복 수수료·슬리피지(${isOv ? '0.15%' : '0.25%'}) 차감 반영"><input type="checkbox" id="cs-chk-bt-cost" ${state.btIncludeCost ? 'checked' : ''}><span>💸 비용(${isOv ? '0.15%' : '0.25%'})</span></label>
                    <label class="cs-bt-opt-chk" title="신호 봉 종가 체결(기본) 대신 다음 봉 시가 체결로 보수적 비교 검증"><input type="checkbox" id="cs-chk-bt-nextopen" ${state.btNextOpenFill ? 'checked' : ''}><span>⏭️ 다음봉 시가 체결</span></label>
                    <label class="cs-bt-opt-chk" title="마감 전 진행 중 마지막 봉을 백테스트에서 제외하여 보수적 검증"><input type="checkbox" id="cs-chk-bt-excl-forming" ${state.btExcludeForming ? 'checked' : ''}><span>🚫 진행봉 제외</span></label>
                    <label class="cs-bt-opt-chk" title="3구간 순차 워크포워드 + 비용 민감도(0% / 1× / 2×) 검증표 표시"><input type="checkbox" id="cs-chk-bt-wf" ${state.btShowWalkForward ? 'checked' : ''}><span>🪜 워크포워드·비용민감도</span></label>
                    <label class="cs-bt-opt-chk" title="전체 봉을 전반 70%(IS)와 후반 30%(OOS)로 분리해 승률 유지력을 검증 (SMC/KLC Auto 학습 구간 격리)"><input type="checkbox" id="cs-chk-bt-oos" ${state.btShowOos ? 'checked' : ''}><span>🧪 70/30 OOS</span></label>
                    ${isShortDir ? `<label class="cs-bt-opt-chk" title="기본 RSI 데드크로스(>60) 대신 완화 기준(RSI>40)으로 비교 시뮬레이션"><input type="checkbox" id="cs-chk-bt-rsi40" ${state.btRsiRelaxed40 ? 'checked' : ''}><span>RSI&gt;40 비교</span></label>` : ''}
                </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px; padding:12px;">
                ${strategies.map((st) => renderStatCard(st)).join('')}
            </div>
            ${qlStrategies.length > 0 ? `
                <div class="cs-bt-ql-divider">
                    <span>📐 ${qlBtMode === 'all' ? '전체 18대 퀀트 랩 보조지표 과거 조건별 모의 성과 비교' : `현재 활성 퀀트 랩 보조지표 과거 조건별 모의 성과 (${qlEntrySets.length}종 연동)`}</span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px; padding:0 12px 12px;" id="cs-bt-ql-cards-grid">
                    ${qlStrategies.map((st) => renderStatCard(st)).join('')}
                </div>
            ` : (qlBtMode === 'active' ? `
                <div class="cs-bt-ql-hint">💡 상단 퀀트 랩 지표(로렌츠 ML · 사이퍼B · 알파트렌드 · 커널 밴드 · AVWAP 등)를 체크하거나 우측 <b>[전체 18대 비교]</b>를 누르면 해당 지표들의 과거 조건별 모의 성과 카드가 이곳에 즉시 표시됩니다.</div>
            ` : '')}
            <div id="cs-bt-inline-detail">${expandedCard ? renderBtInlineDetailHtml(expandedCard, isOv) : ''}</div>
            ${state.btShowWalkForward && candles.length >= 60 ? (() => {
                const baseCost = isOv ? 0.15 : 0.25;
                const foldBounds = [
                    [Math.floor(candles.length * 0.4), Math.floor(candles.length * 0.6)],
                    [Math.floor(candles.length * 0.6), Math.floor(candles.length * 0.8)],
                    [Math.floor(candles.length * 0.8), candles.length]
                ];
                const wfRows = foldBounds.map(([s, e], fi) => {
                    const subC = candles.slice(s, e);
                    if (subC.length < 15) {
                        return `<tr><td>Fold ${fi + 1} (${subC.length}봉)</td><td colspan="3" style="color:${isLight ? '#64748b' : '#94a3b8'};">표본 부족 (최소 15봉 필요 · 전체 75봉↑ 권장)</td></tr>`;
                    }
                    const subEnt = combinedEntries.filter(ix => ix >= s && ix < e).map(ix => ix - s);
                    const rF = runSignalBacktestOnCandles(subC, subEnt, cfg.tp, cfg.sl, cfg.hold, btDir, btOpts);
                    return `<tr><td>Fold ${fi + 1} (${subC.length}봉)</td><td>${rF.trades}회</td><td>${rF.trades ? rF.winRate.toFixed(1) + '%' : '-'}</td><td>${rF.trades ? (rF.avgRet >= 0 ? '+' : '') + rF.avgRet.toFixed(2) + '%' : '-'}</td></tr>`;
                }).join('');
                const sens = [0, baseCost, Number((baseCost * 2).toFixed(2))].map(cp => {
                    const rS = runSignalBacktestOnCandles(candles, combinedEntries, cfg.tp, cfg.sl, cfg.hold, btDir, { fillMode: btFillMode, costPct: cp });
                    return `<span>비용 <b>${cp}%</b>: 기대값 <b>${rS.trades ? (rS.avgRet >= 0 ? '+' : '') + rS.avgRet.toFixed(2) + '%' : '-'}</b> (${rS.trades}회)</span>`;
                }).join(' · ');
                return `
                    <div id="cs-bt-wf-panel" style="margin:0 12px 10px; padding:10px 12px; border-radius:8px; border:1px solid rgba(148,163,184,0.22); font-size:11.5px;">
                        <div style="font-weight:800; margin-bottom:6px;">🪜 순차 3-Fold 워크포워드 (3대 종합 기준) &amp; 비용 민감도</div>
                        <table class="cs-data-table" style="margin-bottom:6px;"><thead><tr><th>구간</th><th>거래수</th><th>승률</th><th>기대값</th></tr></thead><tbody>${wfRows}</tbody></table>
                        <div style="font-size:11px; color:${isLight ? '#475569' : '#94a3b8'};">💸 비용 민감도: ${sens}</div>
                    </div>
                `;
            })() : ''}
            <div style="padding:0 12px 10px; font-size:11px; color:${isLight ? '#475569' : '#64748b'};">
                * ${cfg.label} 기준 · <b>체결 가정: ${state.btNextOpenFill ? '다음 봉 시가 체결' : '신호 봉 종가 체결'}</b> (갭 시가 체결·동시 도달 시 손절 우선 적용${state.btIncludeCost ? ` · 왕복 비용 ${isOv ? '0.15%' : '0.25%'} 차감 반영` : ''})이며, ${state.btIncludeCost ? '실제 체결 오차 및 ' : '수수료·슬리피지 및 '}미래 수익을 보장하지 않습니다.
            </div>
        `;
    }

    // =========================================================================
    // [v113] Shared Signal Forward-Outcome, CSV Export & ATR Calc Handoff Helpers
    // =========================================================================
    function buildCandleTimeIndexMap(bars, maxEvalIdx) {
        const map = new Map();
        for (let ci = 0; ci <= maxEvalIdx; ci++) {
            const t = bars[ci] && bars[ci].time;
            if (t !== undefined && t !== null) map.set(String(t), ci);
        }
        return map;
    }

    function computeCausalForwardStats(fullBars, maxEvalIdx, barIdx, basePx, isSellSig) {
        const out = { r5: null, r10: null, r20: null, mfe20: null };
        if (!(barIdx >= 0) || barIdx > maxEvalIdx || !(basePx > 0)) return out;
        const evalH = (h) => {
            if (barIdx + h > maxEvalIdx) return null;
            const fp = Number(fullBars[barIdx + h] && fullBars[barIdx + h].close || 0);
            if (!(fp > 0)) return null;
            return isSellSig ? ((basePx - fp) / basePx) * 100 : ((fp - basePx) / basePx) * 100;
        };
        out.r5 = evalH(5);
        out.r10 = evalH(10);
        out.r20 = evalH(20);
        // Causal MFE over available bars in [barIdx+1 .. min(maxEvalIdx, barIdx+20)]
        const mfeEnd = Math.min(maxEvalIdx, barIdx + 20);
        if (mfeEnd > barIdx) {
            let best = null;
            for (let k = barIdx + 1; k <= mfeEnd; k++) {
                const c = fullBars[k];
                if (!c) continue;
                const favPx = isSellSig ? Number(c.low || c.close || 0) : Number(c.high || c.close || 0);
                if (!(favPx > 0)) continue;
                const favRet = isSellSig ? ((basePx - favPx) / basePx) * 100 : ((favPx - basePx) / basePx) * 100;
                if (best === null || favRet > best) best = favRet;
            }
            out.mfe20 = best;
        }
        return out;
    }

    function summarizeForwardMetrics(items) {
        const agg = {
            n5: 0, w5: 0, s5: 0,
            n10: 0, w10: 0, s10: 0,
            n20: 0, w20: 0, s20: 0,
            nMfe: 0, sMfe: 0
        };
        for (let i = 0; i < items.length; i++) {
            const m = items[i] && items[i]._fwd;
            if (!m) continue;
            if (m.r5 !== null && Number.isFinite(m.r5)) { agg.n5++; agg.s5 += m.r5; if (m.r5 > 0) agg.w5++; }
            if (m.r10 !== null && Number.isFinite(m.r10)) { agg.n10++; agg.s10 += m.r10; if (m.r10 > 0) agg.w10++; }
            if (m.r20 !== null && Number.isFinite(m.r20)) { agg.n20++; agg.s20 += m.r20; if (m.r20 > 0) agg.w20++; }
            if (m.mfe20 !== null && Number.isFinite(m.mfe20)) { agg.nMfe++; agg.sMfe += m.mfe20; }
        }
        return {
            n5: agg.n5, win5: agg.n5 > 0 ? (agg.w5 / agg.n5) * 100 : null, avg5: agg.n5 > 0 ? (agg.s5 / agg.n5) : null,
            n10: agg.n10, win10: agg.n10 > 0 ? (agg.w10 / agg.n10) * 100 : null, avg10: agg.n10 > 0 ? (agg.s10 / agg.n10) : null,
            n20: agg.n20, win20: agg.n20 > 0 ? (agg.w20 / agg.n20) * 100 : null, avg20: agg.n20 > 0 ? (agg.s20 / agg.n20) : null,
            nMfe: agg.nMfe, avgMfe: agg.nMfe > 0 ? (agg.sMfe / agg.nMfe) : null
        };
    }

    function renderSummaryBadgesHtml(sum) {
        const fmtPct = (v) => v === null ? '-' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
        const clsPct = (v) => v === null ? 'is-neut' : (v >= 0 ? 'is-pos' : 'is-neg');
        const winCls = sum.win5 === null ? 'is-neut' : (sum.win5 >= 50 ? 'is-win' : 'is-neg');
        return `
            <span class="cs-sig-stat-pill ${winCls}" title="사후 +5봉 확정 신호 기준 승률 (진행중·미도달 제외)">🏆 평균 승률(+5봉) ${sum.win5 !== null ? `${sum.win5.toFixed(1)}% (n=${sum.n5})` : '집계대기'}</span>
            <span class="cs-sig-stat-pill ${clsPct(sum.avg5)}" title="+5봉 확정 ${sum.n5}건 단순 평균 수익률">+5봉 평균 ${fmtPct(sum.avg5)}${sum.n5 > 0 ? ` (${sum.n5})` : ''}</span>
            <span class="cs-sig-stat-pill ${clsPct(sum.avg10)}" title="+10봉 확정 ${sum.n10}건 단순 평균 수익률">+10봉 평균 ${fmtPct(sum.avg10)}${sum.n10 > 0 ? ` (${sum.n10})` : ''}</span>
            <span class="cs-sig-stat-pill ${clsPct(sum.avg20)}" title="+20봉 확정 ${sum.n20}건 단순 평균 수익률">+20봉 평균 ${fmtPct(sum.avg20)}${sum.n20 > 0 ? ` (${sum.n20})` : ''}</span>
            ${sum.avgMfe !== null ? `<span class="cs-sig-stat-pill is-pos" title="신호 발생 후 20봉 내 평균 최대 유리 변동폭(MFE)">⚡ 평균 MFE ${fmtPct(sum.avgMfe)}</span>` : ''}
        `;
    }

    function fmtFwdCellHtml(val) {
        if (val === null || !Number.isFinite(val)) return '<span class="cs-fwd-mini is-pend">-</span>';
        const cls = val >= 0 ? 'is-pos' : 'is-neg';
        return `<span class="cs-fwd-mini ${cls}">${val >= 0 ? '+' : ''}${val.toFixed(1)}%</span>`;
    }

    function downloadTableCsvFile(filename, headers, rows) {
        const escCsv = (v) => {
            const s = String(v == null ? '' : v).replace(/"/g, '""');
            return /[",\r\n]/.test(s) ? `"${s}"` : s;
        };
        const lines = [headers.map(escCsv).join(',')].concat(rows.map(r => r.map(escCsv).join(',')));
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 100);
    }

    function openRiskCalcFromSignalBtn(btn) {
        const st = state.currentStock;
        if (!st || !st.code) return;
        if (!window.TraderRoom || typeof window.TraderRoom.navigate !== 'function') {
            showScannerToast('트레이더 룸 리스크 계산기를 불러올 수 없습니다.');
            return;
        }
        const candles = state.currentCandles || [];
        const sigTime = btn.getAttribute('data-cs-calc-sig');
        const attrIdx = Number(btn.getAttribute('data-cs-calc-idx'));
        let barIdx = (Number.isInteger(attrIdx) && attrIdx >= 0 && attrIdx < candles.length)
            ? attrIdx
            : findCandleIndexByTime(candles, sigTime);
        if (barIdx < 0 && candles.length > 0) barIdx = candles.length - 1;

        const sigPxAttr = Number(btn.getAttribute('data-cs-calc-price'));
        const entry = (Number.isFinite(sigPxAttr) && sigPxAttr > 0)
            ? sigPxAttr
            : (barIdx >= 0 && candles[barIdx] && Number(candles[barIdx].close) > 0
                ? Number(candles[barIdx].close)
                : Number(st.price) || 0);
        if (!(entry > 0)) {
            showScannerToast('유효한 시그널 가격이 없어 계산기를 열 수 없습니다.');
            return;
        }

        let atr14 = 0;
        if (candles.length >= 2 && barIdx >= 1) {
            const startI = Math.max(1, barIdx - 13);
            let sumTr = 0, cnt = 0;
            for (let k = startI; k <= barIdx; k++) {
                const hi = Number(candles[k].high) || Number(candles[k].close) || 0;
                const lo = Number(candles[k].low) || Number(candles[k].close) || 0;
                const prevC = Number(candles[k - 1].close) || Number(candles[k].open) || hi;
                const tr = Math.max(hi - lo, Math.abs(hi - prevC), Math.abs(lo - prevC));
                if (Number.isFinite(tr) && tr > 0) { sumTr += tr; cnt++; }
            }
            if (cnt > 0) atr14 = sumTr / cnt;
        }
        if (!(atr14 > 0)) atr14 = entry * 0.025;

        const isOv = isUsStockSafe(st);
        const dir = btn.getAttribute('data-cs-calc-dir') === 'Short' ? 'Short' : 'Long';
        const isShort = dir === 'Short';
        const rawStop = isShort ? (entry + 1.5 * atr14) : Math.max(entry * 0.05, entry - 1.5 * atr14);
        const rawTarget = isShort ? Math.max(entry * 0.05, entry - 3.0 * atr14) : (entry + 3.0 * atr14);
        const roundP = (v) => isOv ? Number(v.toFixed(2)) : Math.round(v);
        const dsMetaForCalc = state.currentDatasetMeta || {};

        if (state.replayMode) stopBarReplay();
        if (typeof window._dajavataUpdateUrlState === 'function') {
            window._dajavataUpdateUrlState({ view: 'trader', tab: 'trader-calc', code: st.code, id: null, name: null, action: null });
        }
        window.TraderRoom.navigate('trader-calc', {
            assetType: isOv ? 'us' : (isShort ? 'custom' : 'krx'),
            stockName: st.name,
            symbol: st.code,
            code: st.code,
            market: st.market || (isOv ? 'NASDAQ' : 'KOSPI'),
            currency: isOv ? 'USD' : 'KRW',
            timeframe: dsMetaForCalc.actualTf || state.activeTimeframe || '1D',
            source: 'AI 차트 스캐너 (시그널 ATR)',
            direction: dir,
            entryPrice: roundP(entry),
            stopPrice: roundP(rawStop),
            targetPrice: roundP(rawTarget)
        });
    }

    function renderSignalTimelineCard(stockArg) {
        const slot = document.getElementById('cs-signal-timeline-slot');
        if (!slot) return;
        const stock = stockArg || state._timelineStock || state.currentStock;
        const fullBars = state.currentCandles || [];
        const rawAll = Array.isArray(state._allTimelineSignals) ? state._allTimelineSignals : [];
        if (!stock || fullBars.length < 10) {
            slot.innerHTML = '';
            return;
        }
        const isOverseas = isOverseasStock(stock.code, stock.market);
        const maxEvalIdx = (state.replayMode && Number.isFinite(Number(state.replayIdx)))
            ? Math.min(fullBars.length - 1, Math.max(0, Number(state.replayIdx)))
            : (fullBars.length - 1);
        const tIdxMap = buildCandleTimeIndexMap(fullBars, maxEvalIdx);

        // Enrich every signal with category + causal forward metrics (ICT/HTS + active Quant Lab V2 + active Custom Formulas)
        const v2RawSigs = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBottomAnalysisData === 'function')
            ? ((window.ChartQuantLabV2.getBottomAnalysisData().allSignals) || []).map(s => ({
                time: s.time,
                price: s.price,
                type: `[V2] ${s.badgeText || '시그널'}`,
                reason: s.logic || '',
                badgeClass: Number(s.dir) < 0 ? 'bearish' : 'bullish',
                _v2Dir: s.dir
            }))
            : [];
        const cfRawSigs = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getTimelineSignals === 'function')
            ? window.ChartFormulaStudio.getTimelineSignals()
            : [];
        const combinedRaw = rawAll.concat(v2RawSigs, cfRawSigs);
        if (!combinedRaw.length) {
            slot.innerHTML = '';
            return;
        }
        const enriched = [];
        const catCounts = { all: 0, settled: 0, buy: 0, sell: 0, ict_buy: 0, ict_sell: 0, hts_buy: 0, hts_sell: 0, v2_buy: 0, v2_sell: 0, cf_buy: 0, cf_sell: 0 };
        for (let i = 0; i < combinedRaw.length; i++) {
            const sig = combinedRaw[i];
            const si = tIdxMap.get(String(sig.time));
            if (si === undefined || si > maxEvalIdx) continue;
            const basePx = Number(sig.price || fullBars[si].close || 0);
            const tStr = String(sig.type || '');
            const isCf = sig._cfDir === 1 || sig._cfDir === -1 || tStr.startsWith('[커스텀]');
            const isV2 = !isCf && (sig._v2Dir === 1 || sig._v2Dir === -1 || tStr.startsWith('[V2]'));
            const isSell = isCf ? (sig._cfDir < 0) : (isV2 ? (sig._v2Dir < 0) : (tStr.includes('Sell') || tStr.includes('하락') || tStr.includes('BSL')));
            const isIct = !isCf && !isV2 && tStr.includes('ICT');
            const catId = isCf ? (isSell ? 'cf_sell' : 'cf_buy') : (isV2 ? (isSell ? 'v2_sell' : 'v2_buy') : (isIct ? (isSell ? 'ict_sell' : 'ict_buy') : (isSell ? 'hts_sell' : 'hts_buy')));
            const fwd = computeCausalForwardStats(fullBars, maxEvalIdx, si, basePx, isSell);
            const item = { ...sig, _barIdx: si, _basePx: basePx, _isSell: isSell, _catId: catId, _fwd: fwd };
            enriched.push(item);
            catCounts.all++;
            if (fwd.r5 !== null) catCounts.settled++;
            if (isSell) catCounts.sell++; else catCounts.buy++;
            catCounts[catId]++;
        }
        enriched.sort((a, b) => b._barIdx - a._barIdx);
        if (!enriched.length) {
            slot.innerHTML = '';
            return;
        }

        const activeFilter = state.tlFilter || 'all';
        const validFilter = Object.prototype.hasOwnProperty.call(catCounts, activeFilter) ? activeFilter : 'all';
        state.tlFilter = validFilter;
        const activeSort = state.tlSort || 'time';
        const expanded = !!state.tlExpanded;
        const DEFAULT_LIMIT = 10;

        let filtered = enriched.filter(it => {
            if (validFilter === 'all') return true;
            if (validFilter === 'settled') return it._fwd.r5 !== null;
            if (validFilter === 'buy') return !it._isSell;
            if (validFilter === 'sell') return it._isSell;
            return it._catId === validFilter;
        });

        if (activeSort === 'r5') {
            filtered = [...filtered].sort((a, b) => (b._fwd.r5 ?? -9999) - (a._fwd.r5 ?? -9999));
        } else if (activeSort === 'r20') {
            filtered = [...filtered].sort((a, b) => (b._fwd.r20 ?? -9999) - (a._fwd.r20 ?? -9999));
        } else if (activeSort === 'mfe') {
            filtered = [...filtered].sort((a, b) => (b._fwd.mfe20 ?? -9999) - (a._fwd.mfe20 ?? -9999));
        }

        const summary = summarizeForwardMetrics(filtered);
        const visibleRows = expanded ? filtered : filtered.slice(0, DEFAULT_LIMIT);
        const hasMore = filtered.length > DEFAULT_LIMIT;
        const remainCnt = Math.max(0, filtered.length - DEFAULT_LIMIT);

        const chipsDef = [
            { id: 'all', label: '전체', cnt: catCounts.all },
            { id: 'settled', label: '✅ 성과확정(+5봉↑)', cnt: catCounts.settled, extraCls: 'cs-ql-fchip-conf' },
            { id: 'buy', label: '🟢 매수·롱', cnt: catCounts.buy },
            { id: 'sell', label: '🔴 매도·숏', cnt: catCounts.sell },
            { id: 'ict_buy', label: '🟢 ICT 매수', cnt: catCounts.ict_buy },
            { id: 'ict_sell', label: '🔴 ICT 매도', cnt: catCounts.ict_sell },
            { id: 'hts_buy', label: '⚡ HTS 상승', cnt: catCounts.hts_buy },
            { id: 'hts_sell', label: '⚡ HTS 하락', cnt: catCounts.hts_sell },
            { id: 'v2_buy', label: '🛰️ V2 매수', cnt: catCounts.v2_buy },
            { id: 'v2_sell', label: '🛰️ V2 매도', cnt: catCounts.v2_sell },
            { id: 'cf_buy', label: '🧩 커스텀 매수', cnt: catCounts.cf_buy },
            { id: 'cf_sell', label: '🧩 커스텀 매도', cnt: catCounts.cf_sell }
        ].filter(c => c.id === 'all' || c.id === 'settled' || c.cnt > 0);

        const rowsHtml = visibleRows.length > 0 ? visibleRows.map(it => {
            const calcDir = it._isSell ? 'Short' : 'Long';
            return `
                <tr class="cs-jumpable-row" data-jump-time="${escCsHtml(String(it.time))}" data-jump-price="${it._basePx}" title="클릭하여 차트에서 해당 신호 캔들로 즉시 이동">
                    <td style="font-size:11px; color:var(--cs-text-muted); font-family:monospace; white-space:nowrap;">${formatTimeDisplay(it.time)} <span style="opacity:.55;font-size:10px;">↗</span></td>
                    <td><span class="cs-zone-tag ${escCsHtml(it.badgeClass || (it._isSell ? 'bearish' : 'bullish'))}">${escCsHtml(it.type || '')}</span></td>
                    <td style="font-weight:700; white-space:nowrap;">${formatPrice(it._basePx, isOverseas)}</td>
                    <td style="font-size:11px; color:var(--cs-text-secondary);">${escCsHtml(it.reason || '')}</td>
                    <td>${fmtFwdCellHtml(it._fwd.r5)}</td>
                    <td>${fmtFwdCellHtml(it._fwd.r10)}</td>
                    <td>${fmtFwdCellHtml(it._fwd.r20)}</td>
                    <td>${fmtFwdCellHtml(it._fwd.mfe20)}</td>
                    <td style="text-align:center; white-space:nowrap;"><button type="button" class="cs-ql-replay-btn" data-replay-time="${escCsHtml(String(it.time))}" title="이 신호 직전 봉부터 바 리플레이 시작">▶ 리플레이</button><button type="button" class="cs-ql-calc-btn" data-cs-calc-sig="${escCsHtml(String(it.time))}" data-cs-calc-price="${it._basePx}" data-cs-calc-dir="${calcDir}" data-cs-calc-idx="${it._barIdx}" title="신호 가격 + ATR(14) 기반 손절·목표로 리스크 계산기 열기">🧮 계산기</button></td>
                </tr>
            `;
        }).join('') : `<tr><td colspan="9" style="padding:20px; text-align:center; color:var(--cs-text-muted); font-size:12px;">선택한 분류에 해당하는 신호가 없습니다.</td></tr>`;

        slot.innerHTML = `
            <div class="cs-table-card" id="cs-signal-timeline-card" style="margin-top:12px;">
                <div class="cs-table-header cs-sig-header-top">
                    <span>🧭 통합 신호 근거 · 사후 성과 타임라인 (+5 / +10 / +20봉)</span>
                    <span class="cs-sig-tools-right">
                        <span style="font-size:11px; color:var(--cs-text-muted);">표시 ${visibleRows.length} / 전체 ${filtered.length}건 · ${state.replayMode ? '리플레이 커서 기준 (미래 봉 차단)' : '실측 캔들 기준'}</span>
                        <button type="button" class="cs-sig-mini-btn ${activeSort === 'time' ? 'active' : ''}" data-tl-sort="time">최신순</button>
                        <button type="button" class="cs-sig-mini-btn ${activeSort === 'r5' ? 'active' : ''}" data-tl-sort="r5">+5봉↑</button>
                        <button type="button" class="cs-sig-mini-btn ${activeSort === 'r20' ? 'active' : ''}" data-tl-sort="r20">+20봉↑</button>
                        <button type="button" class="cs-sig-mini-btn ${activeSort === 'mfe' ? 'active' : ''}" data-tl-sort="mfe">MFE↑</button>
                        <button type="button" class="cs-sig-mini-btn" id="cs-tl-csv-btn" title="현재 필터링된 전체 신호 타임라인을 CSV로 저장">📥 CSV</button>
                    </span>
                </div>
                <div class="cs-sig-summary-strip" id="cs-tl-summary-strip">
                    ${renderSummaryBadgesHtml(summary)}
                </div>
                <div class="cs-ql-filter-chips" id="cs-tl-filter-chips">
                    ${chipsDef.map(c => `<button type="button" class="cs-ql-fchip ${c.extraCls || ''} ${validFilter === c.id ? 'active' : ''}" data-tl-filter="${c.id}">${c.label} <span class="cs-ql-fchip-cnt">(${c.cnt})</span></button>`).join('')}
                </div>
                <div class="cs-table-scroll-wrap ${expanded ? 'is-expanded' : ''}">
                    <table class="cs-data-table">
                        <thead><tr><th>발생 봉</th><th>신호</th><th>발생가</th><th>근거 단계</th><th>+5봉</th><th>+10봉</th><th>+20봉</th><th title="신호 발생 후 20봉 내 최대 유리 변동폭(Maximum Favorable Excursion)">20봉 MFE</th><th style="text-align:center;">리플레이 · 계산</th></tr></thead>
                        <tbody>${rowsHtml}</tbody>
                    </table>
                </div>
                ${hasMore ? `
                    <div class="cs-table-expand-footer">
                        <button type="button" class="cs-table-expand-btn" id="cs-tl-expand-btn" aria-expanded="${expanded ? 'true' : 'false'}">
                            ${expanded ? `🔼 기본 ${DEFAULT_LIMIT}건으로 접기` : `📂 전체 ${filtered.length}건 펼치기 (+${remainCnt}건 더 보기)`}
                        </button>
                    </div>
                ` : ''}
            </div>
        `;

        slot.querySelectorAll('[data-tl-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.tlFilter = btn.getAttribute('data-tl-filter') || 'all';
                renderSignalTimelineCard(stock);
            });
        });
        slot.querySelectorAll('[data-tl-sort]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.tlSort = btn.getAttribute('data-tl-sort') || 'time';
                renderSignalTimelineCard(stock);
            });
        });
        const expBtn = slot.querySelector('#cs-tl-expand-btn');
        if (expBtn) {
            expBtn.addEventListener('click', () => {
                state.tlExpanded = !state.tlExpanded;
                renderSignalTimelineCard(stock);
            });
        }
        const csvBtn = slot.querySelector('#cs-tl-csv-btn');
        if (csvBtn) {
            csvBtn.addEventListener('click', () => {
                const headers = ['발생봉', '신호', '방향', '발생가', '근거단계', '+5봉(%)', '+10봉(%)', '+20봉(%)', '20봉MFE(%)'];
                const rows = filtered.map(it => [
                    formatTimeDisplay(it.time),
                    String(it.type || '').replace(/[^\w가-힣\s·/-]/g, '').trim(),
                    it._isSell ? 'Short' : 'Long',
                    it._basePx,
                    it.reason || '',
                    it._fwd.r5 !== null ? it._fwd.r5.toFixed(2) : '',
                    it._fwd.r10 !== null ? it._fwd.r10.toFixed(2) : '',
                    it._fwd.r20 !== null ? it._fwd.r20.toFixed(2) : '',
                    it._fwd.mfe20 !== null ? it._fwd.mfe20.toFixed(2) : ''
                ]);
                downloadTableCsvFile(`dajavata_timeline_${stock.code}_${state.activeTimeframe || '1D'}.csv`, headers, rows);
                showScannerToast(`통합 신호 타임라인 ${filtered.length}건 CSV 저장 완료`);
            });
        }
        slot.querySelectorAll('tr.cs-jumpable-row[data-jump-time]').forEach(tr => {
            tr.addEventListener('click', () => {
                const jt = tr.getAttribute('data-jump-time');
                const jp = Number(tr.getAttribute('data-jump-price') || 0);
                if (jt) jumpChartToTime(jt, jp);
            });
        });
        slot.querySelectorAll('[data-replay-time]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const rt = btn.getAttribute('data-replay-time');
                if (rt && window.ChartScanner && typeof window.ChartScanner.startBarReplayAtTime === 'function') {
                    window.ChartScanner.startBarReplayAtTime(rt);
                }
            });
        });
        slot.querySelectorAll('[data-cs-calc-sig]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                openRiskCalcFromSignalBtn(btn);
            });
        });
    }

    function renderQuantLabBottomTables() {
        const slot = document.getElementById('cs-ql-bottom-tables-slot');
        if (!slot) return;
        const dataV1 = (window.ChartQuantLab && typeof window.ChartQuantLab.getBottomAnalysisData === 'function')
            ? window.ChartQuantLab.getBottomAnalysisData()
            : null;
        const dataV2 = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBottomAnalysisData === 'function')
            ? window.ChartQuantLabV2.getBottomAnalysisData()
            : null;
        const engines = [
            ...(dataV1 && Array.isArray(dataV1.engines) ? dataV1.engines : []),
            ...(dataV2 && Array.isArray(dataV2.engines) ? dataV2.engines : [])
        ];
        const levels = [
            ...(dataV1 && Array.isArray(dataV1.levels) ? dataV1.levels : []),
            ...(dataV2 && Array.isArray(dataV2.levels) ? dataV2.levels : [])
        ];
        const allSignals = [
            ...(dataV1 && Array.isArray(dataV1.allSignals) ? dataV1.allSignals : (dataV1 && Array.isArray(dataV1.signals) ? dataV1.signals : [])),
            ...(dataV2 && Array.isArray(dataV2.allSignals) ? dataV2.allSignals : [])
        ];
        const data = {
            ...(dataV1 || {}),
            activeCount: engines.length,
            engines,
            levels,
            allSignals,
            signals: allSignals.slice(-40)
        };
        if (data.activeCount === 0) {
            slot.innerHTML = '';
            return;
        }

        const fullBars = state.currentCandles || [];
        const maxEvalIdx = (state.replayMode && Number.isFinite(Number(state.replayIdx)))
            ? Math.min(fullBars.length - 1, Math.max(0, Number(state.replayIdx)))
            : (fullBars.length - 1);
        const tIdxMap = buildCandleTimeIndexMap(fullBars, maxEvalIdx);

        // Compute multi-engine confluence (±2 bars, same direction, >=2 distinct active engines)
        // [v105] data.allSignals 전체 풀 사용 -> 18개 동시 활성 시에도 개별 엔진 타점이 32건 절단으로 증발하지 않음
        const rawPool = Array.isArray(data.allSignals) && data.allSignals.length ? data.allSignals : (data.signals || []);
        const enrichedSignals = rawPool.map(s => {
            const si = (Number.isInteger(Number(s.idx)) && Number(s.idx) >= 0 && Number(s.idx) < fullBars.length)
                ? Number(s.idx)
                : (tIdxMap.has(String(s.time)) ? tIdxMap.get(String(s.time)) : -1);
            const basePx = Number(s.price) || (si >= 0 && fullBars[si] ? Number(fullBars[si].close || 0) : 0);
            const isSell = Number(s.dir) < 0;
            const fwd = (si >= 0 && si <= maxEvalIdx)
                ? computeCausalForwardStats(fullBars, maxEvalIdx, si, basePx, isSell)
                : { r5: null, r10: null, r20: null, mfe20: null };
            return { ...s, confluenceCount: 1, _barIdx: si, _fwd: fwd };
        });
        const countByEng = Object.create(null);
        for (let i = 0; i < enrichedSignals.length; i++) {
            const eid = enrichedSignals[i].engineId;
            countByEng[eid] = (countByEng[eid] || 0) + 1;
        }
        if (data.engines.length >= 2) {
            for (let i = 0; i < enrichedSignals.length; i++) {
                const a = enrichedSignals[i];
                if (!(a.idx >= 0) || !a.dir) continue;
                const engSet = new Set([a.engineId]);
                for (let j = 0; j < enrichedSignals.length; j++) {
                    const b = enrichedSignals[j];
                    if (b.idx >= 0 && b.dir === a.dir && Math.abs(a.idx - b.idx) <= 2) {
                        engSet.add(b.engineId);
                    }
                }
                a.confluenceCount = engSet.size;
            }
        }
        const confluenceSignals = enrichedSignals.filter(s => s.confluenceCount >= 2);

        const activeFilter = state.qlBottomSigFilter || 'all';
        const validFilter = (activeFilter === 'all'
            || (activeFilter === 'confluence' && data.engines.length >= 2)
            || data.engines.some(e => e.id === activeFilter))
            ? activeFilter
            : 'all';
        state.qlBottomSigFilter = validFilter;

        const dirFilter = state.qlBottomDirFilter || 'all'; // all | buy | sell | settled
        const qlSort = state.qlBottomSort || 'time'; // time | r5 | r20
        const qlExpanded = !!state.qlBottomExpanded;
        const QL_DEFAULT_LIMIT = 10;

        let basePool = validFilter === 'all'
            ? enrichedSignals
            : (validFilter === 'confluence'
                ? confluenceSignals
                : enrichedSignals.filter(s => s.engineId === validFilter));

        const dirCounts = {
            buy: basePool.filter(s => Number(s.dir) > 0).length,
            sell: basePool.filter(s => Number(s.dir) < 0).length,
            settled: basePool.filter(s => s._fwd && s._fwd.r5 !== null).length
        };

        let filteredSigs = basePool.filter(s => {
            if (dirFilter === 'buy') return Number(s.dir) > 0;
            if (dirFilter === 'sell') return Number(s.dir) < 0;
            if (dirFilter === 'settled') return !!(s._fwd && s._fwd.r5 !== null);
            return true;
        });

        if (qlSort === 'r5') {
            filteredSigs = [...filteredSigs].sort((a, b) => (b._fwd.r5 ?? -9999) - (a._fwd.r5 ?? -9999));
        } else if (qlSort === 'r20') {
            filteredSigs = [...filteredSigs].sort((a, b) => (b._fwd.r20 ?? -9999) - (a._fwd.r20 ?? -9999));
        }

        const qlSummary = summarizeForwardMetrics(filteredSigs);
        const visibleQlSigs = qlExpanded ? filteredSigs : filteredSigs.slice(0, QL_DEFAULT_LIMIT);
        const qlHasMore = filteredSigs.length > QL_DEFAULT_LIMIT;
        const qlRemain = Math.max(0, filteredSigs.length - QL_DEFAULT_LIMIT);

        const sigRowsHtml = visibleQlSigs.length > 0 ? `
            <div class="cs-table-scroll-wrap ${qlExpanded ? 'is-expanded' : ''}">
                <table class="cs-data-table">
                    <thead>
                        <tr>
                            <th>발생 일시/봉</th>
                            <th>지표 · 신호 구분</th>
                            <th>발생 가격</th>
                            <th>포착 알고리즘 근거</th>
                            <th>+5봉</th>
                            <th>+10봉</th>
                            <th>+20봉</th>
                            <th style="text-align:center;">리플레이 · 계산</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${visibleQlSigs.map(s => {
                            const badgeCls = s.dir > 0 ? 'cs-ql-sig-buy' : (s.dir < 0 ? 'cs-ql-sig-sell' : 'cs-ql-sig-neut');
                            const confBadge = s.confluenceCount >= 2
                                ? ` <span class="cs-ql-conf-badge" title="±2봉 내 ${s.confluenceCount}개 활성 엔진이 같은 방향으로 합의">★ ${s.confluenceCount}중합의</span>`
                                : '';
                            const calcDir = s.dir < 0 ? 'Short' : 'Long';
                            const calcIdx = Number.isFinite(Number(s.idx)) ? Number(s.idx) : -1;
                            return `
                                <tr class="cs-jumpable-row" data-jump-time="${escCsHtml(String(s.time))}" data-jump-price="${s.price}" title="클릭하여 차트에서 해당 타점 캔들로 이동">
                                    <td style="color: var(--cs-text-muted); font-family: monospace; white-space: nowrap;">${escCsHtml(s.timeText)} <span style="opacity:.55;font-size:10px;">↗</span></td>
                                    <td><span class="cs-ql-sig-badge ${badgeCls}">${escCsHtml(s.engineIcon)} ${escCsHtml(s.badgeText)}</span>${confBadge}</td>
                                    <td style="font-weight: 700; white-space: nowrap;">${escCsHtml(s.priceText)}</td>
                                    <td style="font-size: 11.5px; color: var(--cs-text-muted);">${escCsHtml(s.logic)}</td>
                                    <td>${fmtFwdCellHtml(s._fwd.r5)}</td>
                                    <td>${fmtFwdCellHtml(s._fwd.r10)}</td>
                                    <td>${fmtFwdCellHtml(s._fwd.r20)}</td>
                                    <td style="text-align:center; white-space:nowrap;"><button type="button" class="cs-ql-replay-btn" data-replay-time="${escCsHtml(String(s.time))}" title="이 시그널 직전 봉부터 바 리플레이 시작">▶ 리플레이</button><button type="button" class="cs-ql-calc-btn" data-cs-calc-sig="${escCsHtml(String(s.time))}" data-cs-calc-price="${Number(s.price) || 0}" data-cs-calc-dir="${calcDir}" data-cs-calc-idx="${calcIdx}" title="시그널 가격 + ATR(14) 기반 손절(1.5×ATR)·목표(3.0×ATR)로 리스크 계산기 바로 열기">🧮 계산기</button></td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
            ${qlHasMore ? `
                <div class="cs-table-expand-footer">
                    <button type="button" class="cs-table-expand-btn" id="cs-ql-sig-expand-btn" aria-expanded="${qlExpanded ? 'true' : 'false'}">
                        ${qlExpanded ? `🔼 기본 ${QL_DEFAULT_LIMIT}건으로 접기` : `📂 전체 ${filteredSigs.length}건 펼치기 (+${qlRemain}건 더 보기)`}
                    </button>
                </div>
            ` : ''}
        ` : `<div style="padding: 22px; text-align: center; color: var(--cs-text-muted); font-size: 12px;">${validFilter === 'confluence' ? '±2봉 내 2개 이상 활성 엔진이 같은 방향으로 합의한 타점이 아직 없습니다.' : '선택한 조건에 해당하는 활성 지표 타점 신호가 없습니다 (우측 핵심 수치·구간 표를 참고하세요).'}</div>`;

        const lvlRowsHtml = data.levels.length > 0 ? `
            <div class="cs-table-scroll-wrap">
                <table class="cs-data-table">
                    <thead>
                        <tr>
                            <th>활성 보조지표</th>
                            <th>현재 상태</th>
                            <th>핵심 가격대 / 수치</th>
                            <th>해석 요약</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.levels.map(lv => {
                            const bCls = lv.bias === 'bull' ? 'is-bull' : (lv.bias === 'bear' ? 'is-bear' : 'is-neut');
                            return `
                                <tr>
                                    <td style="font-weight: 700; white-space: nowrap;">${escCsHtml(lv.icon)} ${escCsHtml(lv.name)}</td>
                                    <td><span class="cs-ql-bias-pill ${bCls}">${escCsHtml(lv.statusText)}</span></td>
                                    <td style="font-family: monospace; font-weight: 700; font-size: 11.5px;">${escCsHtml(lv.keyLevelsText)}</td>
                                    <td style="font-size: 11.5px; color: var(--cs-text-muted);">${escCsHtml(lv.detailText)}</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        ` : '';

        slot.innerHTML = `
            <div class="cs-ict-tables-wrap" style="margin-top: 14px;" id="cs-ql-bottom-tables">
                <div class="cs-table-card">
                    <div class="cs-table-header cs-sig-header-top">
                        <span><i class="ph-fill ph-sparkle" style="color: #38bdf8;"></i> 활성 보조지표 최근 타점·시그널 (실시간 연동)</span>
                        <span class="cs-sig-tools-right">
                            <span style="font-size: 11px; color: var(--cs-text-muted);">표시 ${visibleQlSigs.length} / 전체 ${filteredSigs.length}건</span>
                            <button type="button" class="cs-sig-mini-btn ${qlSort === 'time' ? 'active' : ''}" data-ql-sig-sort="time">최신순</button>
                            <button type="button" class="cs-sig-mini-btn ${qlSort === 'r5' ? 'active' : ''}" data-ql-sig-sort="r5">+5봉↑</button>
                            <button type="button" class="cs-sig-mini-btn ${qlSort === 'r20' ? 'active' : ''}" data-ql-sig-sort="r20">+20봉↑</button>
                            <button type="button" class="cs-sig-mini-btn" id="cs-ql-csv-btn" title="현재 필터링된 활성 보조지표 시그널 전체를 CSV로 저장">📥 CSV</button>
                        </span>
                    </div>
                    <div class="cs-sig-summary-strip" id="cs-ql-summary-strip">
                        ${renderSummaryBadgesHtml(qlSummary)}
                    </div>
                    <div class="cs-ql-filter-chips">
                        ${data.engines.length > 1 ? `
                            <button type="button" class="cs-ql-fchip ${validFilter === 'all' ? 'active' : ''}" data-ql-sig-filter="all">전체 (${enrichedSignals.length})</button>
                            <button type="button" class="cs-ql-fchip cs-ql-fchip-conf ${validFilter === 'confluence' ? 'active' : ''}" data-ql-sig-filter="confluence" title="±2봉 이내에 2개 이상 활성 엔진이 같은 방향으로 합의한 시그널만 필터">🎯 2+엔진 합의 (${confluenceSignals.length})</button>
                            ${data.engines.map(e => {
                                const c = countByEng[e.id] || 0;
                                return `<button type="button" class="cs-ql-fchip ${validFilter === e.id ? 'active' : ''}" data-ql-sig-filter="${escCsHtml(e.id)}">${escCsHtml(e.icon)} ${escCsHtml(e.name)} <span class="cs-ql-fchip-cnt">(${c})</span></button>`;
                            }).join('')}
                            <span class="cs-sig-chip-sep" aria-hidden="true"></span>
                        ` : ''}
                        <button type="button" class="cs-ql-fchip ${dirFilter === 'all' ? 'active' : ''}" data-ql-dir-filter="all">전체방향 (${basePool.length})</button>
                        <button type="button" class="cs-ql-fchip ${dirFilter === 'buy' ? 'active' : ''}" data-ql-dir-filter="buy">🟢 매수 (${dirCounts.buy})</button>
                        <button type="button" class="cs-ql-fchip ${dirFilter === 'sell' ? 'active' : ''}" data-ql-dir-filter="sell">🔴 매도 (${dirCounts.sell})</button>
                        <button type="button" class="cs-ql-fchip ${dirFilter === 'settled' ? 'active' : ''}" data-ql-dir-filter="settled">✅ 성과확정 (${dirCounts.settled})</button>
                    </div>
                    ${sigRowsHtml}
                </div>
                <div class="cs-table-card">
                    <div class="cs-table-header">
                        <span><i class="ph-fill ph-sliders" style="color: #a78bfa;"></i> 활성 보조지표 핵심 수치·구간(레벨) 요약표</span>
                        <span style="font-size: 11px; color: var(--cs-text-muted);">활성 ${data.activeCount}개 지표</span>
                    </div>
                    ${lvlRowsHtml}
                </div>
            </div>
        `;

        slot.querySelectorAll('[data-ql-sig-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.qlBottomSigFilter = btn.getAttribute('data-ql-sig-filter') || 'all';
                renderQuantLabBottomTables();
            });
        });
        slot.querySelectorAll('[data-ql-dir-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.qlBottomDirFilter = btn.getAttribute('data-ql-dir-filter') || 'all';
                renderQuantLabBottomTables();
            });
        });
        slot.querySelectorAll('[data-ql-sig-sort]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.qlBottomSort = btn.getAttribute('data-ql-sig-sort') || 'time';
                renderQuantLabBottomTables();
            });
        });
        const qlExpBtn = slot.querySelector('#cs-ql-sig-expand-btn');
        if (qlExpBtn) {
            qlExpBtn.addEventListener('click', () => {
                state.qlBottomExpanded = !state.qlBottomExpanded;
                renderQuantLabBottomTables();
            });
        }
        const qlCsvBtn = slot.querySelector('#cs-ql-csv-btn');
        if (qlCsvBtn) {
            qlCsvBtn.addEventListener('click', () => {
                const st = state.currentStock || {};
                const headers = ['발생봉', '엔진', '신호', '방향', '합의수', '발생가격', '근거', '+5봉(%)', '+10봉(%)', '+20봉(%)'];
                const rows = filteredSigs.map(s => [
                    s.timeText,
                    s.engineId,
                    s.badgeText,
                    s.dir < 0 ? 'Short' : (s.dir > 0 ? 'Long' : 'Neutral'),
                    s.confluenceCount || 1,
                    s.priceText,
                    s.logic || '',
                    s._fwd.r5 !== null ? s._fwd.r5.toFixed(2) : '',
                    s._fwd.r10 !== null ? s._fwd.r10.toFixed(2) : '',
                    s._fwd.r20 !== null ? s._fwd.r20.toFixed(2) : ''
                ]);
                downloadTableCsvFile(`dajavata_quant_signals_${st.code || 'stock'}_${state.activeTimeframe || '1D'}.csv`, headers, rows);
                showScannerToast(`활성 보조지표 시그널 ${filteredSigs.length}건 CSV 저장 완료`);
            });
        }
        slot.querySelectorAll('tr.cs-jumpable-row[data-jump-time]').forEach(tr => {
            tr.addEventListener('click', () => {
                const jt = tr.getAttribute('data-jump-time');
                const jp = Number(tr.getAttribute('data-jump-price') || 0);
                if (jt) jumpChartToTime(jt, jp);
            });
        });
        slot.querySelectorAll('[data-replay-time]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const rt = btn.getAttribute('data-replay-time');
                if (rt && window.ChartScanner && typeof window.ChartScanner.startBarReplayAtTime === 'function') {
                    window.ChartScanner.startBarReplayAtTime(rt);
                }
            });
        });
        slot.querySelectorAll('[data-cs-calc-sig]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                openRiskCalcFromSignalBtn(btn);
            });
        });
    }

    function bindSignalBacktestEvents(stock) {
        const panel = document.getElementById('cs-backtest-panel');
        if (!panel) return;
        const rerender = () => {
            panel.innerHTML = renderSignalBacktestHtml(stock);
            bindSignalBacktestEvents(stock);
        };
        panel.querySelectorAll('[data-bt-dir]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.backtestDir = btn.getAttribute('data-bt-dir') === 'short' ? 'short' : 'long';
                state.btExpandedKey = '';
                rerender();
            });
        });
        panel.querySelectorAll('[data-bt-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.backtestPreset = btn.getAttribute('data-bt-preset') || 'swing';
                rerender();
            });
        });
        panel.querySelectorAll('[data-bt-qlmode]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.backtestQlMode = btn.getAttribute('data-bt-qlmode') || 'active';
                state.btExpandedKey = '';
                rerender();
            });
        });
        const costChk = panel.querySelector('#cs-chk-bt-cost');
        if (costChk) {
            costChk.addEventListener('change', () => {
                state.btIncludeCost = !!costChk.checked;
                rerender();
            });
        }
        const nextOpenChk = panel.querySelector('#cs-chk-bt-nextopen');
        if (nextOpenChk) {
            nextOpenChk.addEventListener('change', () => {
                state.btNextOpenFill = !!nextOpenChk.checked;
                rerender();
            });
        }
        const exclFormingChk = panel.querySelector('#cs-chk-bt-excl-forming');
        if (exclFormingChk) {
            exclFormingChk.addEventListener('change', () => {
                state.btExcludeForming = !!exclFormingChk.checked;
                rerender();
            });
        }
        const wfChk = panel.querySelector('#cs-chk-bt-wf');
        if (wfChk) {
            wfChk.addEventListener('change', () => {
                state.btShowWalkForward = !!wfChk.checked;
                rerender();
            });
        }
        const oosChk = panel.querySelector('#cs-chk-bt-oos');
        if (oosChk) {
            oosChk.addEventListener('change', () => {
                state.btShowOos = !!oosChk.checked;
                rerender();
            });
        }
        const rsi40Chk = panel.querySelector('#cs-chk-bt-rsi40');
        if (rsi40Chk) {
            rsi40Chk.addEventListener('change', () => {
                state.btRsiRelaxed40 = !!rsi40Chk.checked;
                rerender();
            });
        }
        panel.querySelectorAll('.cs-bt-stat-card[data-bt-card-key]').forEach(card => {
            const toggleCard = () => {
                const key = card.getAttribute('data-bt-card-key') || '';
                if (!key) return;
                state.btExpandedKey = (state.btExpandedKey === key) ? '' : key;
                rerender();
            };
            card.addEventListener('click', toggleCard);
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleCard();
                }
            });
        });
        const exportCsvBtn = panel.querySelector('#cs-bt-export-csv');
        if (exportCsvBtn) {
            exportCsvBtn.addEventListener('click', () => {
                const key = exportCsvBtn.getAttribute('data-bt-csv-key');
                const meta = state._lastBtRunMeta;
                const card = Array.isArray(state._lastBtCards) ? state._lastBtCards.find(c => c.key === key) : null;
                if (!meta || !card) return;
                const fullRes = runSignalBacktestOnCandles(
                    meta.candles, card.entries || [], meta.cfg.tp, meta.cfg.sl, meta.cfg.hold, meta.btDir,
                    { ...meta.btOpts, fullTradeLog: true }
                );
                const rows = Array.isArray(fullRes.tradeLog) ? fullRes.tradeLog : [];
                if (!rows.length) return;
                const escCsv = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
                const header = ['종목', '전략', '방향', '체결방식', '비용(%)', '미래이동포함', '진입일', '청산일', '진입가', '청산가', '수익률(%)', '종료사유'];
                const stkLbl = stock ? `${stock.name || ''}(${stock.code || ''})` : '';
                const lines = [header.map(escCsv).join(',')].concat(rows.map(tr => [
                    stkLbl, card.name, meta.btDir, tr.fillMode || 'signal_close', meta.btOpts.costPct || 0,
                    card.hasLookahead ? 'Y' : 'N', formatTimeDisplay(tr.entryTime), formatTimeDisplay(tr.exitTime),
                    tr.entryPx, tr.exitPx, tr.ret, tr.reason
                ].map(escCsv).join(',')));
                const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `dajavata_backtest_${(stock && stock.code) || 'chart'}_${rows.length}trades.csv`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            });
        }
        const closeDetailBtn = panel.querySelector('#cs-bt-detail-close');
        if (closeDetailBtn) {
            closeDetailBtn.addEventListener('click', () => {
                state.btExpandedKey = '';
                rerender();
            });
        }
        panel.querySelectorAll('[data-bt-log-time]').forEach(tr => {
            tr.addEventListener('click', () => {
                const jt = tr.getAttribute('data-bt-log-time');
                const jp = Number(tr.getAttribute('data-bt-log-price') || 0);
                if (jt) jumpChartToTime(jt, jp);
            });
        });
    }

    if (!window._csQlBottomSyncBound) {
        window._csQlBottomSyncBound = true;
        let _qlSyncRaf = 0;
        window.addEventListener('dajavata:ql-updated', () => {
            if (_qlSyncRaf) cancelAnimationFrame(_qlSyncRaf);
            _qlSyncRaf = requestAnimationFrame(() => {
                _qlSyncRaf = 0;
                if (!state.currentStock || !state.currentCandles || !state.currentCandles.length) return;
                renderDevilsAdvocateCard(state.currentStock);
                renderQuantLabBottomTables();
                captureCurrentStockQuantSummary();
                if (state.replayMode) return;
                const panel = document.getElementById('cs-backtest-panel');
                if (panel) {
                    panel.innerHTML = renderSignalBacktestHtml(state.currentStock);
                    bindSignalBacktestEvents(state.currentStock);
                }
            });
        });
    }

    function getLightweightChartThemeOpts() {
        const isLight = document.body.classList.contains('light-theme');
        return isLight ? {
            layout: { background: { color: '#ffffff' }, textColor: '#334155', fontFamily: 'Pretendard Variable, sans-serif' },
            grid: { vertLines: { color: 'rgba(15, 23, 42, 0.06)' }, horzLines: { color: 'rgba(15, 23, 42, 0.06)' } },
            rightPriceScale: { borderColor: 'rgba(15, 23, 42, 0.14)', invertScale: !!state.invertPriceScale },
            timeScale: { borderColor: 'rgba(15, 23, 42, 0.14)' }
        } : {
            layout: { background: { color: '#0b0f19' }, textColor: '#94a3b8', fontFamily: 'Pretendard Variable, sans-serif' },
            grid: { vertLines: { color: 'rgba(255, 255, 255, 0.04)' }, horzLines: { color: 'rgba(255, 255, 255, 0.04)' } },
            rightPriceScale: { borderColor: 'rgba(255, 255, 255, 0.1)', invertScale: !!state.invertPriceScale },
            timeScale: { borderColor: 'rgba(255, 255, 255, 0.1)' }
        };
    }

    // 라이트/다크 테마 전환 시 실행 중인 LightweightCharts 캔버스 배경·축 즉시 동기화
    if (!window._csThemeObserver) {
        window._csThemeObserver = new MutationObserver(() => {
            if (state.chartInstance) {
                try {
                    const tOpts = getLightweightChartThemeOpts();
                    state.chartInstance.applyOptions({
                        layout: tOpts.layout,
                        grid: tOpts.grid,
                        rightPriceScale: tOpts.rightPriceScale,
                        timeScale: tOpts.timeScale
                    });
                    if (state.splitMtfChart) {
                        state.splitMtfChart.applyOptions({
                            layout: tOpts.layout,
                            grid: tOpts.grid,
                            rightPriceScale: { borderColor: tOpts.rightPriceScale.borderColor },
                            timeScale: tOpts.timeScale
                        });
                    }
                    if (state.splitMtfRsiChart) {
                        state.splitMtfRsiChart.applyOptions({
                            layout: tOpts.layout,
                            grid: tOpts.grid,
                            rightPriceScale: { borderColor: tOpts.rightPriceScale.borderColor },
                            timeScale: tOpts.timeScale
                        });
                    }
                    if (state.splitMtfEnabled && typeof scheduleSplitMtfOverlayRedraw === 'function') {
                        scheduleSplitMtfOverlayRedraw();
                    }
                    try { redrawDrawings(); } catch (e) {}
                    if (window.ChartQuantLab && typeof window.ChartQuantLab.refreshTheme === 'function') {
                        try { window.ChartQuantLab.refreshTheme(); } catch (e) {}
                    }
                    if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.refreshTheme === 'function') {
                        try { window.ChartQuantLabV2.refreshTheme(); } catch (e) {}
                    }
                    if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.refreshTheme === 'function') {
                        try { window.ChartFormulaStudio.refreshTheme(); } catch (e) {}
                    }
                    if (state.currentStock) {
                        const btPanel = document.getElementById('cs-backtest-panel');
                        if (btPanel) {
                            btPanel.innerHTML = renderSignalBacktestHtml(state.currentStock);
                            bindSignalBacktestEvents(state.currentStock);
                        }
                    }
                    redrawDrawings();
                } catch (e) {}
            }
        });
        window._csThemeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    // -------------------------------------------------------------
    // 14. Lightweight Charts 렌더링 & 마커 합성
    // -------------------------------------------------------------
    function renderChart(stock, dataset) {
        const container = document.getElementById('cs-tv-chart');
        if (!container) return;

        if (state._markerSyncTimer) {
            clearTimeout(state._markerSyncTimer);
            state._markerSyncTimer = null;
        }
        if (state.chartInstance) {
            try { state.chartInstance.remove(); } catch (e) { }
            state.chartInstance = null;
        }
        state.compareSeries = null;
        container.innerHTML = '';

        try {
            const chartWrapper = document.getElementById('cs-chart-wrapper');
            const chartHeight = chartWrapper ? chartWrapper.clientHeight : 600;
            const themeOpts = getLightweightChartThemeOpts();

            const chart = LightweightCharts.createChart(container, {
                width: Math.max(200, container.clientWidth || 300),
                height: Math.max(240, chartHeight || 600),
                layout: themeOpts.layout,
                grid: themeOpts.grid,
                handleScale: {
                    mouseWheel: true,
                    pinch: true,
                    axisPressedMouseMove: { time: true, price: true },
                    axisDoubleClickReset: { time: true, price: true }
                },
                handleScroll: {
                    mouseWheel: true,
                    pressedMouseMove: true,
                    horzTouchDrag: true,
                    vertTouchDrag: false
                },
                crosshair: {
                    mode: LightweightCharts.CrosshairMode.Normal
                },
                rightPriceScale: {
                    borderColor: themeOpts.rightPriceScale.borderColor,
                    invertScale: !!state.invertPriceScale,
                    mode: state.logScale ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal,
                    scaleMargins: {
                        top: 0.08,
                        bottom: 0.12
                    }
                },
                localization: {
                    timeFormatter: (time) => {
                        if (typeof time === 'number' && Number.isFinite(time)) {
                            const kst = new Date(time * 1000 + 9 * 3600 * 1000);
                            const y = kst.getUTCFullYear();
                            const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
                            const d = String(kst.getUTCDate()).padStart(2, '0');
                            const hh = String(kst.getUTCHours()).padStart(2, '0');
                            const mm = String(kst.getUTCMinutes()).padStart(2, '0');
                            return `${y}-${m}-${d} ${hh}:${mm}`;
                        }
                        if (time && typeof time === 'object' && time.year && time.month && time.day) {
                            return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
                        }
                        return String(time || '');
                    }
                },
                timeScale: {
                    borderColor: themeOpts.timeScale.borderColor,
                    timeVisible: dataset.isIntraday,
                    secondsVisible: false,
                    tickMarkFormatter: (time, tickMarkType) => {
                        if (typeof time === 'number' && Number.isFinite(time)) {
                            const kst = new Date(time * 1000 + 9 * 3600 * 1000);
                            const y = kst.getUTCFullYear();
                            const mo = kst.getUTCMonth() + 1;
                            const dy = kst.getUTCDate();
                            const hh = String(kst.getUTCHours()).padStart(2, '0');
                            const mm = String(kst.getUTCMinutes()).padStart(2, '0');
                            if (tickMarkType === 0) return `${y}년`;
                            if (tickMarkType === 1) return `${mo}월`;
                            if (tickMarkType === 2) return `${dy}일`;
                            return `${hh}:${mm}`;
                        }
                        return null;
                    }
                }
            });

            state.chartInstance = chart;

            const candlestickSeries = chart.addCandlestickSeries({
                upColor: '#ef4444',
                downColor: '#3b82f6',
                borderVisible: false,
                wickUpColor: '#ef4444',
                wickDownColor: '#3b82f6'
            });

            candlestickSeries.setData(dataset.candles);
            state.candlestickSeries = candlestickSeries;

            // AI 지지선 시리즈
            if (dataset.supportLine && dataset.supportLine.length >= 2) {
                const supportSeries = chart.addLineSeries({
                    color: '#38bdf8',
                    lineWidth: 2,
                    lineStyle: LightweightCharts.LineStyle.Solid,
                    title: 'AI 지지선'
                });
                const uniqSup = [];
                const seenSt = new Set();
                dataset.supportLine.forEach(pt => {
                    const tk = String(pt.time);
                    if (!seenSt.has(tk)) {
                        seenSt.add(tk);
                        uniqSup.push({ time: pt.time, value: pt.price });
                    }
                });
                if (uniqSup.length >= 2) supportSeries.setData(uniqSup);
                state.supportLineSeries = supportSeries;
                state.currentSupportLineData = uniqSup;
            } else {
                state.supportLineSeries = null;
                state.currentSupportLineData = [];
            }

            // 시나리오 무효화 기준가 시리즈
            const stoplossSeries = chart.addLineSeries({
                color: '#ef4444',
                lineWidth: 1.5,
                lineStyle: LightweightCharts.LineStyle.Dashed,
                title: '시나리오 무효화 기준가'
            });
            const firstCandleTime = dataset.candles[0].time;
            const lastCandleTime = dataset.candles[dataset.candles.length - 1].time;
            if (String(firstCandleTime) !== String(lastCandleTime)) {
                stoplossSeries.setData([
                    { time: firstCandleTime, value: stock.stopPrice },
                    { time: lastCandleTime, value: stock.stopPrice }
                ]);
            }
            state.stoplossLineSeries = stoplossSeries;

            applyDailyVisibleRange(chart, dataset.candles.length);

            refreshMarkersAndSeries();

            // 하위 오실레이터 패널(MTF · Top5 · 클래식 · TV레전드) 실시간 십자선 동기화 + Alt+A 호버 가격 추적 + 2분할 MTF 동기화
            chart.subscribeCrosshairMove((param) => {
                if (param && param.point && state.candlestickSeries) {
                    try {
                        const px = state.candlestickSeries.coordinateToPrice(param.point.y);
                        state._lastCrosshairPrice = (px != null && Number.isFinite(px) && px > 0) ? Number(px) : null;
                    } catch (e) { state._lastCrosshairPrice = null; }
                } else {
                    state._lastCrosshairPrice = null;
                }
                if (window.ChartQuantLab && typeof window.ChartQuantLab.syncCrosshairTime === 'function') {
                    window.ChartQuantLab.syncCrosshairTime(param && param.time != null ? param.time : null);
                }
                if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.syncCrosshairTime === 'function') {
                    window.ChartQuantLabV2.syncCrosshairTime(param && param.time != null ? param.time : null);
                }
                if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.syncCrosshairTime === 'function') {
                    window.ChartFormulaStudio.syncCrosshairTime(param && param.time != null ? param.time : null);
                }
                if (state.splitMtfEnabled && state.splitMtfChart && state.splitMtfSeries && !state._syncingSplitXhair) {
                    syncCrosshairToSplitMtf(param && param.time != null ? param.time : null);
                }
            });

            // 바 리플레이 [✂️ 시작봉 선택] 모드: 차트 캔들 클릭 시 해당 봉을 시작점으로 설정
            chart.subscribeClick((param) => {
                if (!state.replayMode || !state.replayPickStartMode || !state.replayFullCandles) return;
                if (!param || param.time == null) return;
                const clickedIdx = findCandleIndexByTime(state.replayFullCandles, param.time);
                if (clickedIdx >= 0) {
                    state.replayPickStartMode = false;
                    const minIdx = Math.min(12, Math.max(0, state.replayFullCandles.length - 2));
                    const startIdx = Math.max(minIdx, Math.min(state.replayFullCandles.length - 2, clickedIdx));
                    state.replayPaper = { pos: null, realizedPct: 0, trades: 0, wins: 0, eq: 100, peakEq: 100, maxDd: 0, history: [] };
                    applyReplayStep(startIdx);
                    showScannerToast(`✂️ 바 리플레이 시작봉을 ${startIdx + 1}번째 캔들로 설정했습니다`);
                }
            });

            // 현재 로드된 최신 종가로 로컬 가격 알림 도달 자동 점검
            if (stock && dataset.candles && dataset.candles.length) {
                const lastC = dataset.candles[dataset.candles.length - 1];
                if (lastC && lastC.close > 0) checkLocalPriceAlerts(stock.code, lastC.close, stock.name);
            }

            // [v108 H-05] 우측 가격축(90px 영역) 수직 줌/더블클릭 리셋 시 TP/SL 라인 및 오버레이 좌표 즉시 재동기화
            if (!container._csPriceScaleSyncBound) {
                container._csPriceScaleSyncBound = true;
                let psWheelRaf = 0;
                const isInPriceScaleZone = (ev) => {
                    const r = container.getBoundingClientRect();
                    return r.width > 0 && (r.right - ev.clientX) <= 90;
                };
                const scheduleOverlaySync = () => {
                    if (psWheelRaf) return;
                    psWheelRaf = requestAnimationFrame(() => {
                        psWheelRaf = 0;
                        redrawDrawings();
                    });
                };
                container.addEventListener('pointerup', (ev) => {
                    if (isInPriceScaleZone(ev)) scheduleOverlaySync();
                }, { passive: true });
                container.addEventListener('dblclick', (ev) => {
                    if (isInPriceScaleZone(ev)) scheduleOverlaySync();
                }, { passive: true });
                container.addEventListener('wheel', (ev) => {
                    if (isInPriceScaleZone(ev)) scheduleOverlaySync();
                }, { passive: true });
            }

            // 줌 및 팬 이동 시 ICT 구름대 실시간 동기화 + 3년치 줌/팬 이동 시 마커 자동 갱신
            let lastMarkerRangeKey = '';
            chart.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
                redrawDrawings();
                if (lr && state.currentCandles && state.currentCandles.length > 200) {
                    const visBars = Math.round(lr.to - lr.from);
                    const tier = visBars > 340 ? 'wide' : 'detail';
                    const bucketFrom = Math.floor(Math.max(0, lr.from) / 40);
                    const rangeKey = `${tier}:${bucketFrom}`;
                    if (rangeKey !== lastMarkerRangeKey) {
                        lastMarkerRangeKey = rangeKey;
                        if (state._markerSyncTimer) clearTimeout(state._markerSyncTimer);
                        state._markerSyncTimer = setTimeout(() => refreshMarkersAndSeries(), 110);
                    }
                }
            });

            if (window._csChartResizeHandler) {
                window.removeEventListener('resize', window._csChartResizeHandler);
            }
            window._csChartResizeHandler = () => {
                const cEl = document.getElementById('cs-tv-chart');
                const wEl = document.getElementById('cs-chart-wrapper');
                const isFs = !!(wEl && wEl.classList.contains('cs-mobile-fullscreen'));
                if (wEl && !isFs) {
                    if (window.innerWidth <= 768) {
                        wEl.style.height = '';
                    } else if (!wEl.style.height) {
                        try {
                            const savedH = Number(localStorage.getItem('dajavata_chart_height_v1'));
                            if (Number.isFinite(savedH) && savedH >= 480 && savedH <= 1400) {
                                wEl.style.height = `${Math.round(savedH)}px`;
                            }
                        } catch (e) {}
                    }
                }
                if (cEl && state.chartInstance && cEl.clientWidth >= 40) {
                    const boxEl = document.getElementById('cs-chart-canvas-box');
                    const hTarget = isFs && boxEl && boxEl.clientHeight >= 160
                        ? boxEl.clientHeight
                        : (wEl && wEl.clientHeight >= 40 ? Math.max(240, wEl.clientHeight) : 600);
                    state.chartInstance.applyOptions({
                        width: Math.max(200, cEl.clientWidth),
                        height: hTarget
                    });
                }
                if (state.splitMtfEnabled && window.innerWidth <= 768) {
                    toggleSplitMtfView(false);
                } else {
                    resizeSplitMtfChart();
                }
                resizeDrawingOverlay();
            };
            window.addEventListener('resize', window._csChartResizeHandler);

            // 모바일 2손가락 핀치줌 격리 (브라우저 전체 페이지 확대 차단 -> 차트 내부 캔들 확대/축소 전용)
            const canvasBox = document.getElementById('cs-chart-canvas-box');
            if (canvasBox && !canvasBox.dataset.pinchGuardBound) {
                canvasBox.dataset.pinchGuardBound = '1';
                let pinchStartDist = 0;
                let pinchStartRange = null;
                let pinchAnchorFrac = 0.5;

                canvasBox.addEventListener('touchstart', (e) => {
                    if (e.touches && e.touches.length === 2 && state.chartInstance) {
                        e.preventDefault();
                        const t0 = e.touches[0], t1 = e.touches[1];
                        pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
                        try {
                            pinchStartRange = state.chartInstance.timeScale().getVisibleLogicalRange();
                        } catch (err) { pinchStartRange = null; }
                        const rect = canvasBox.getBoundingClientRect();
                        const midX = (t0.clientX + t1.clientX) / 2;
                        pinchAnchorFrac = rect.width > 0 ? Math.max(0.05, Math.min(0.95, (midX - rect.left) / rect.width)) : 0.5;
                    }
                }, { passive: false, capture: true });

                canvasBox.addEventListener('touchmove', (e) => {
                    if (e.touches && e.touches.length === 2 && state.chartInstance) {
                        e.preventDefault();
                        if (pinchStartDist > 8 && pinchStartRange) {
                            const t0 = e.touches[0], t1 = e.touches[1];
                            const curDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
                            const ratio = Math.max(0.25, Math.min(4.0, curDist / pinchStartDist));
                            const origSpan = Math.max(5, pinchStartRange.to - pinchStartRange.from);
                            const maxSpan = Math.max(80, (state.currentCandles ? state.currentCandles.length : 300) + 18);
                            const newSpan = Math.max(10, Math.min(maxSpan, origSpan / ratio));
                            const anchorLogical = pinchStartRange.from + origSpan * pinchAnchorFrac;
                            const nextFrom = anchorLogical - newSpan * pinchAnchorFrac;
                            const nextTo = nextFrom + newSpan;
                            try {
                                state.chartInstance.timeScale().setVisibleLogicalRange({ from: nextFrom, to: nextTo });
                                redrawDrawings();
                            } catch (err) {}
                        }
                    }
                }, { passive: false, capture: true });

                const resetPinch = () => { pinchStartDist = 0; pinchStartRange = null; };
                canvasBox.addEventListener('touchend', resetPinch, { passive: true, capture: true });
                canvasBox.addEventListener('touchcancel', resetPinch, { passive: true, capture: true });
            }

        } catch (err) {
            console.error('[Chart Error]', err);
        }
    }

    // 마커 및 시리즈 상태 실시간 반영
    function refreshMarkersAndSeries() {
        if (!state.candlestickSeries || !state.currentCandles || state.currentCandles.length === 0) return;

        const markers = [];
        const candles = state.currentCandles;
        const toTs = (t) => (typeof t === 'number' ? t : new Date(t).getTime());

        // 실제 현재 화면에 보이는 캔들 구간 측정 (마우스 휠 줌인/드래그 이동에도 항상 정확히 연동)
        const vr = state.chartInstance ? state.chartInstance.timeScale().getVisibleLogicalRange() : null;
        const fallbackBars = (state.activeTimeframe === '1D' && state.dayRangeBars > 0) ? state.dayRangeBars : candles.length;
        const visBars = vr ? Math.max(1, vr.to - vr.from) : fallbackBars;
        const isWideZoomOut = visBars > 340 && candles.length > 340;

        // 줌인 상태(3개월/6개월/1년 또는 3년에서 마우스 휠 확대): 현재 보이는 구간(좌우 +60봉 여유) 전체 마커를 누락 없이 표시
        // 3년 전체 줌아웃 상태(visBars > 340): 마커를 0개로 숨기지 않고, 겹침만 방지하도록 간격(14봉)을 두고 핵심 타점 유지
        const idxFrom = isWideZoomOut
            ? 0
            : (vr ? Math.max(0, Math.floor(vr.from) - 60) : Math.max(0, candles.length - 260));
        const idxTo = isWideZoomOut
            ? candles.length - 1
            : (vr ? Math.min(candles.length - 1, Math.ceil(vr.to) + 60) : candles.length - 1);
        const minTs = candles[idxFrom] ? toTs(candles[idxFrom].time) : 0;
        const maxTs = candles[idxTo] ? toTs(candles[idxTo].time) : Infinity;

        // 빠른 인덱스 조회용 맵 (넓은 줌아웃 간격 제어용)
        const timeToIdx = isWideZoomOut ? new Map(candles.map((c, idx) => [c.time, idx])) : null;
        const minGapBars = isWideZoomOut ? 14 : 0;

        // 1. AI 지지선 반등 마커
        if (state.showSupportLine) {
            const anchorIdx = candles.length > 200 ? Math.max(0, candles.length - 65) : Math.floor(candles.length / 2);
            if (candles[anchorIdx]) {
                markers.push({
                    time: candles[anchorIdx].time,
                    position: 'belowBar',
                    color: '#10b981',
                    shape: 'arrowUp',
                    text: '지지 반등'
                });
            }
        }

        // 2. ICT 타점 신호 마커 (ON 상태면 3년 모드에서도 항상 표시)
        if (state.showICTSignals && state.currentICTSignals) {
            let lastIdx = -999;
            state.currentICTSignals.forEach(s => {
                const ts = toTs(s.time);
                if (ts < minTs || ts > maxTs) return;
                if (isWideZoomOut) {
                    const curIdx = timeToIdx.has(s.time) ? timeToIdx.get(s.time) : 0;
                    if (curIdx - lastIdx < minGapBars) return;
                    lastIdx = curIdx;
                }
                markers.push({
                    time: s.time,
                    position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                    color: s.type === 'Buy' ? '#00e676' : '#ff1744',
                    shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                    text: `ICT ${s.type}`
                });
            });
        }

        // 3. HTS 4대 급소 신호 마커 (ON 상태면 3년 모드에서도 항상 표시)
        if (state.showHTSSignals && state.currentHTSSignals) {
            let lastIdx = -999;
            state.currentHTSSignals.forEach(h => {
                const ts = toTs(h.time);
                if (ts < minTs || ts > maxTs) return;
                if (isWideZoomOut) {
                    const curIdx = timeToIdx.has(h.time) ? timeToIdx.get(h.time) : 0;
                    if (curIdx - lastIdx < minGapBars) return;
                    lastIdx = curIdx;
                }
                markers.push({
                    time: h.time,
                    position: h.type.includes('상승') || h.type.includes('SSL') ? 'belowBar' : 'aboveBar',
                    color: h.color,
                    shape: h.symbol,
                    text: h.type.replace('HTS ', '')
                });
            });
        }

        // 4. Wilder RSI 골든크로스 / 데드크로스 마커 (ON 상태면 3년 모드에서도 항상 표시)
        if (state.showWilderRSI && state.currentRSIInfo) {
            const { rsiList, maList } = state.currentRSIInfo;
            const rsiStart = Math.max(15, idxFrom);
            let lastIdx = -999;
            for (let i = rsiStart; i <= idxTo; i++) {
                const curRSI = rsiList[i];
                const prevRSI = rsiList[i - 1];
                const curMA = maList[i];
                const prevMA = maList[i - 1];
                if (curRSI && prevRSI && curMA && prevMA) {
                    if (curRSI > curMA && prevRSI <= prevMA && curRSI < 60) {
                        if (isWideZoomOut && i - lastIdx < minGapBars) continue;
                        lastIdx = i;
                        markers.push({
                            time: candles[i].time,
                            position: 'belowBar',
                            color: '#f59e0b',
                            shape: 'circle',
                            text: 'RSI 골든'
                        });
                    } else if (curRSI < curMA && prevRSI >= prevMA && curRSI > 60) {
                        if (isWideZoomOut && i - lastIdx < minGapBars) continue;
                        lastIdx = i;
                        markers.push({
                            time: candles[i].time,
                            position: 'aboveBar',
                            color: '#818cf8',
                            shape: 'circle',
                            text: 'RSI 데드'
                        });
                    }
                }
            }
        }

        // 시간순 정렬 (LightweightCharts 제약조건)
        markers.sort((a, b) => {
            const ta = typeof a.time === 'number' ? a.time : new Date(a.time).getTime();
            const tb = typeof b.time === 'number' ? b.time : new Date(b.time).getTime();
            return ta - tb;
        });

        state.candlestickSeries.setMarkers(markers);

        // 지지선 표시 여부
        if (state.supportLineSeries) {
            state.supportLineSeries.applyOptions({
                visible: state.showSupportLine
            });
        }
    }

    // -------------------------------------------------------------
    // 15. 외부 노출 라우터
    // -------------------------------------------------------------
    // =========================================================================
    // [v114 C-1] 스캐너 단축키 & 퀵 팁 치트시트 모달 (? 키 또는 ⌨️ 단축키 버튼)
    // =========================================================================
    function closeScannerShortcutsModal() {
        const ov = document.getElementById('cs-shortcuts-modal-overlay');
        if (ov) ov.remove();
        if (state._shortcutsPrevFocus && typeof state._shortcutsPrevFocus.focus === 'function') {
            try { state._shortcutsPrevFocus.focus(); } catch (e) {}
            state._shortcutsPrevFocus = null;
        }
    }

    function openScannerShortcutsModal() {
        if (document.getElementById('cs-shortcuts-modal-overlay')) {
            closeScannerShortcutsModal();
            return;
        }
        state._shortcutsPrevFocus = document.activeElement;
        const ov = document.createElement('div');
        ov.id = 'cs-shortcuts-modal-overlay';
        ov.className = 'cs-shortcuts-modal-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.setAttribute('aria-labelledby', 'cs-shortcuts-title');
        const rows = [
            ['Ctrl + K / ⌘K', '전역 통합 검색 · 커맨드 팔레트 (종목 이동, /heat, /note 등)'],
            ['?', '현재 단축키 & 퀵 팁 치트시트 열기 / 닫기'],
            ['Esc', '열린 모달 · 브리핑 · 작도 선택 즉시 닫기'],
            ['행 클릭 (↗)', '통합 타임라인 · 보조지표 타점 행 클릭 시 차트 해당 봉으로 점프 & 발광 포커스'],
            ['하단 핸들 드래그 / 더블클릭', '차트 캔버스 높이 자유 조절 / 기본 높이 원클릭 복원'],
            ['▶ 리플레이', '해당 신호 발생 직전 봉부터 바 리플레이(미래 봉 완전 차단) 즉시 시작'],
            ['🧮 계산기', '시그널 가격 + ATR(14) 기반 손절(1.5×)·목표(3×)로 리스크 계산기 자동 연동'],
            ['📸 요약 카드', '현재 차트 · 핵심 수치 · 타임라인 승률 배지를 1장의 PNG 이미지로 저장'],
            ['🛡️ 신뢰도', '실시간 시세 vs 선택 봉 종가 · 출처 · 시각 · 확정 상태 투명 확인'],
            ['📥 CSV', '필터링된 통합 신호 타임라인 또는 활성 보조지표 시그널 전체를 CSV로 저장']
        ];
        ov.innerHTML = `
            <div class="cs-shortcuts-modal">
                <div class="cs-shortcuts-hdr">
                    <h3 id="cs-shortcuts-title">⌨️ DAJAVATA 차트 스캐너 단축키 &amp; 퀵 팁</h3>
                    <button type="button" class="cs-shortcuts-close" id="cs-shortcuts-close-btn" aria-label="단축키 가이드 닫기">✕</button>
                </div>
                <div class="cs-shortcuts-grid">
                    ${rows.map(([k, d]) => `<div class="cs-shortcut-row"><span class="cs-shortcut-desc">${d}</span><span class="cs-kbd">${k}</span></div>`).join('')}
                </div>
            </div>
        `;
        ov.addEventListener('click', (e) => {
            if (e.target === ov) closeScannerShortcutsModal();
        });
        document.body.appendChild(ov);
        const closeBtn = ov.querySelector('#cs-shortcuts-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', closeScannerShortcutsModal);
            closeBtn.focus();
        }
    }

    if (!window._csV114ShortcutsKeyBound) {
        window._csV114ShortcutsKeyBound = true;
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && document.getElementById('cs-shortcuts-modal-overlay')) {
                e.preventDefault();
                closeScannerShortcutsModal();
            }
        });
    }

    // =========================================================================
    // [v114 C-3] 차트 스캐너 1클릭 분석 요약 카드(PNG) 생성 (다크/라이트 정합 · 로컬 Canvas)
    // =========================================================================
    function exportScannerSummaryPng(stockArg, opts = {}) {
        const stock = stockArg || state.currentStock;
        if (!stock) {
            showScannerToast('저장할 종목이 선택되지 않았습니다.');
            return null;
        }
        const isLight = document.body.classList.contains('light-theme');
        const isOv = anyAlphabet(stock.code);
        const tfLabel = getTimeframeLabel(state.activeTimeframe || '1D');
        const W = 1280, H = 820;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        // Palette matching active Dark/Light theme
        const pal = isLight ? {
            bg: '#f8fafc', card: '#ffffff', border: '#cbd5e1',
            text: '#0f172a', muted: '#475569', accent: '#0284c7',
            up: '#dc2626', down: '#2563eb', pos: '#047857', neg: '#b91c1c',
            chartBg: '#ffffff'
        } : {
            bg: '#0b1120', card: '#111827', border: 'rgba(148,163,184,0.24)',
            text: '#f8fafc', muted: '#94a3b8', accent: '#38bdf8',
            up: '#f87171', down: '#60a5fa', pos: '#34d399', neg: '#f87171',
            chartBg: '#0f172a'
        };

        const rr = (x, y, w, h, r) => {
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
            else ctx.rect(x, y, w, h);
        };

        // Background
        ctx.fillStyle = pal.bg;
        ctx.fillRect(0, 0, W, H);

        // Top Header Card
        rr(28, 24, W - 56, 86, 14);
        ctx.fillStyle = pal.card;
        ctx.fill();
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Brand pill + Stock Title
        ctx.fillStyle = pal.accent;
        ctx.font = '800 13px Pretendard, system-ui, sans-serif';
        ctx.fillText('DAJAVATA · AI CHART SCANNER SNAPSHOT', 48, 52);

        ctx.fillStyle = pal.text;
        ctx.font = '800 26px Pretendard, system-ui, sans-serif';
        const titleStr = `${stock.name || stock.code} (${stock.code})  ·  ${tfLabel}`;
        ctx.fillText(titleStr, 48, 88);

        // Price & Change (Right aligned)
        const pxStr = stock.price != null ? formatPrice(stock.price, isOv) : '-';
        const chgVal = Number(stock.dailyChangeRate != null ? stock.dailyChangeRate : stock.changeRate);
        const hasChg = Number.isFinite(chgVal);
        const chgStr = hasChg ? `${chgVal >= 0 ? '+' : ''}${chgVal.toFixed(2)}%` : '';
        ctx.textAlign = 'right';
        ctx.fillStyle = pal.text;
        ctx.font = '800 26px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(pxStr, W - 48, 66);
        ctx.fillStyle = hasChg ? (chgVal >= 0 ? pal.up : pal.down) : pal.muted;
        ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
        const dsMeta = state.currentDatasetMeta || {};
        ctx.fillText(`${chgStr}  ·  ${dsMeta.lastBarKst || new Date().toLocaleDateString('ko-KR')}`, W - 48, 92);
        ctx.textAlign = 'left';

        // Main Chart Box
        const cX = 28, cY = 126, cW = W - 56, cH = 470;
        rr(cX, cY, cW, cH, 14);
        ctx.fillStyle = pal.chartBg;
        ctx.fill();
        ctx.strokeStyle = pal.border;
        ctx.stroke();

        // Composite live Lightweight Charts canvases + drawing overlay canvas
        ctx.save();
        rr(cX + 2, cY + 2, cW - 4, cH - 4, 12);
        ctx.clip();
        let drewAny = false;
        const chartHost = document.getElementById(state.splitMtfEnabled ? 'cs-chart-wrapper' : 'cs-chart-canvas-box') || document.getElementById('cs-chart-container');
        if (chartHost) {
            const hostRect = chartHost.getBoundingClientRect();
            const scaleX = hostRect.width > 0 ? (cW - 12) / hostRect.width : 1;
            const scaleY = hostRect.height > 0 ? (cH - 12) / hostRect.height : 1;
            const canvases = Array.from(chartHost.querySelectorAll('canvas'));
            const drawOv = document.getElementById('cs-drawing-overlay');
            if (drawOv && !canvases.includes(drawOv)) canvases.push(drawOv);
            for (const cv of canvases) {
                try {
                    if (!cv || cv.width === 0 || cv.height === 0) continue;
                    const r = cv.getBoundingClientRect();
                    if (r.width <= 0 || r.height <= 0) continue;
                    const dx = cX + 6 + (r.left - hostRect.left) * scaleX;
                    const dy = cY + 6 + (r.top - hostRect.top) * scaleY;
                    ctx.drawImage(cv, dx, dy, r.width * scaleX, r.height * scaleY);
                    drewAny = true;
                } catch (e) {}
            }
        }
        if (!drewAny) {
            ctx.fillStyle = pal.muted;
            ctx.font = '600 16px Pretendard, system-ui, sans-serif';
            ctx.fillText('차트 캔버스 로딩 중 — 캔들이 표시된 상태에서 다시 저장해 주세요.', cX + 36, cY + cH / 2);
        }
        ctx.restore();

        // Bottom 4 KPI Cards
        const kpiY = 614, kpiH = 140, gap = 14;
        const cardW = (W - 56 - gap * 3) / 4;
        const allZones = (state.currentICTZones || []).filter(z => z && z.active);
        const bullZ = allZones.filter(z => String(z.type || '').includes('Bull') || String(z.type || '').includes('상승') || String(z.type || '').includes('지지')).length;
        const bearZ = Math.max(0, allZones.length - bullZ);
        const rsiVal = (state.currentRSIInfo && state.currentRSIInfo.latestRSI != null) ? state.currentRSIInfo.latestRSI : '-';
        const tlRawBase = Array.isArray(state._allTimelineSignals) ? state._allTimelineSignals : [];
        const v2RawPng = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBottomAnalysisData === 'function')
            ? ((window.ChartQuantLabV2.getBottomAnalysisData().allSignals) || []).map(s => ({ time: s.time, price: s.price, _v2Dir: s.dir }))
            : [];
        const cfRawPng = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getTimelineSignals === 'function')
            ? window.ChartFormulaStudio.getTimelineSignals()
            : [];
        const tlRaw = tlRawBase.concat(v2RawPng, cfRawPng);
        const fullBars = state.currentCandles || [];
        const maxIdx = Math.max(0, fullBars.length - 1);
        const tMap = buildCandleTimeIndexMap(fullBars, maxIdx);
        const tlEval = tlRaw.map(s => {
            const si = tMap.get(String(s.time));
            if (si === undefined) return null;
            const isSell = (s._cfDir === -1) || (s._v2Dir === -1) || String(s.type || '').includes('Sell') || String(s.type || '').includes('하락') || String(s.type || '').includes('BSL');
            return { _fwd: computeCausalForwardStats(fullBars, maxIdx, si, Number(s.price || fullBars[si].close || 0), isSell) };
        }).filter(Boolean);
        const tlSum = summarizeForwardMetrics(tlEval);

        const v2OnlyPng = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getCompactQuantSummary === 'function')
            ? window.ChartQuantLabV2.getCompactQuantSummary()
            : [];
        const cfsCompactPng = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getCompactSummary === 'function')
            ? window.ChartFormulaStudio.getCompactSummary()
            : null;
        const hasV2Png = v2OnlyPng.length > 0;
        const hasCfsPng = !!(cfsCompactPng && cfsCompactPng.activeCount > 0);
        const kpi4Title = hasV2Png && hasCfsPng
            ? `Quant Lab V2 (${v2OnlyPng.length}) · 커스텀 (${cfsCompactPng.activeCount})`
            : (hasV2Png
                ? `Quant Lab V2 활성 (${v2OnlyPng.length}종)`
                : (hasCfsPng ? `커스텀 수식 활성 (${cfsCompactPng.activeCount}종)` : '데이터 출처 · 테마'));
        const kpi4Val = hasV2Png
            ? String(v2OnlyPng[0]).slice(0, 22)
            : (hasCfsPng ? String(cfsCompactPng.names[0] || cfsCompactPng.summaryLine).slice(0, 22) : String(stock.theme || '대표 종목').split('/')[0].slice(0, 14));
        const kpi4Sub = hasV2Png && hasCfsPng
            ? String(cfsCompactPng.summaryLine).slice(0, 34)
            : (v2OnlyPng.length > 1
                ? String(v2OnlyPng[1]).slice(0, 34)
                : (hasCfsPng && cfsCompactPng.lines && cfsCompactPng.lines.length
                    ? String(cfsCompactPng.lines[0]).slice(0, 34)
                    : `${dsMeta.provider || (isOv ? 'US API' : 'KRX API')} · MFE ${tlSum.avgMfe !== null ? `+${tlSum.avgMfe.toFixed(1)}%` : '-'}`));
        const kpis = [
            {
                k: '시나리오 기준가 (손절 / 1차 목표)',
                v: stock.stopPrice ? `${formatPrice(stock.stopPrice, isOv)}` : '-',
                sub: `목표가 ${stock.targetPrice ? formatPrice(stock.targetPrice, isOv) : '-'} · RSI(14) ${rsiVal}`
            },
            {
                k: 'ICT·SMC 활성 구름대',
                v: `지지 ${bullZ} · 저항 ${bearZ}`,
                sub: `전체 활성 ${allZones.length}개 · ${tfLabel} 기준`
            },
            {
                k: '통합 신호 사후 성과 (+5봉 승률)',
                v: tlSum.win5 !== null ? `${tlSum.win5.toFixed(1)}% (n=${tlSum.n5})` : '집계 대기',
                sub: `+5봉 ${tlSum.avg5 !== null ? `${tlSum.avg5 >= 0 ? '+' : ''}${tlSum.avg5.toFixed(1)}%` : '-'} · +20봉 ${tlSum.avg20 !== null ? `${tlSum.avg20 >= 0 ? '+' : ''}${tlSum.avg20.toFixed(1)}%` : '-'}`
            },
            {
                k: kpi4Title,
                v: kpi4Val,
                sub: kpi4Sub
            }
        ];

        kpis.forEach((item, idx) => {
            const x = 28 + idx * (cardW + gap);
            rr(x, kpiY, cardW, kpiH, 12);
            ctx.fillStyle = pal.card;
            ctx.fill();
            ctx.strokeStyle = pal.border;
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.fillStyle = pal.muted;
            ctx.font = '700 12px Pretendard, system-ui, sans-serif';
            ctx.fillText(item.k, x + 16, kpiY + 32);

            ctx.fillStyle = pal.text;
            ctx.font = '800 21px Pretendard, ui-monospace, sans-serif';
            ctx.fillText(item.v, x + 16, kpiY + 76);

            ctx.fillStyle = pal.accent;
            ctx.font = '700 12px Pretendard, ui-monospace, sans-serif';
            ctx.fillText(item.sub, x + 16, kpiY + 112);
        });

        // Watermark Footer
        ctx.fillStyle = pal.muted;
        ctx.font = '700 12px Pretendard, system-ui, sans-serif';
        ctx.fillText('dajavata.com  ·  DAJAVATA AI 차트 스캐너 (정보 제공 및 학습 목적 · 투자 권유 아님)', 32, H - 24);
        ctx.textAlign = 'right';
        ctx.fillStyle = pal.accent;
        ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText('https://dajavata.com', W - 32, H - 24);
        ctx.textAlign = 'left';

        const dataUrl = canvas.toDataURL('image/png');
        if (!opts.dryRun) {
            const a = document.createElement('a');
            const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            a.href = dataUrl;
            a.download = `dajavata_chart_${stock.code}_${state.activeTimeframe || '1D'}_${ymd}.png`;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => a.remove(), 100);
            showScannerToast(`📸 ${stock.name || stock.code} 분석 요약 카드 PNG 저장 완료!`);
        }
        return { width: W, height: H, dataUrlLen: dataUrl.length, isLight };
    }

    window.ChartScanner = {
        exportSummaryPng: (opts) => exportScannerSummaryPng(state.currentStock, opts),
        openShortcutsModal: openScannerShortcutsModal,
        __loaded: true,
        _p0TestHooks: {
            calculateICTSignals,
            calculateICTConcepts,
            isBullishZone,
            isBearishZone,
            computeHTSRSI,
            evaluateLastCandleFinality,
            getState: () => state
        },
        show() {
            const defaultView = document.getElementById('default-view-container');
            const traderWorkspace = document.getElementById('trader-workspace-container');
            const scannerContainer = document.getElementById('chart-scanner-container');
            const quantHubContainer = document.getElementById('quant-hub-container');
            const communityContainer = document.getElementById('community-hub-container');
            const proContainer = document.getElementById('pro-workspace-container');
            const marketNoteContainer = document.getElementById('market-note-container');

            if (!scannerContainer) return;

            if (defaultView) defaultView.style.display = 'none';
            if (traderWorkspace) traderWorkspace.style.display = 'none';
            if (quantHubContainer) quantHubContainer.style.display = 'none';
            if (communityContainer) communityContainer.style.display = 'none';
            if (proContainer) proContainer.style.display = 'none';
            if (marketNoteContainer) marketNoteContainer.style.display = 'none';
            if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
            else {
                const nwEl = document.getElementById('news-wire-container');
                if (nwEl) nwEl.style.display = 'none';
            }

            scannerContainer.style.display = 'flex';

            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            const scannerMenuItem = document.querySelector('.menu-section li[data-action="chart-scanner"]');
            if (scannerMenuItem) scannerMenuItem.classList.add('active');

            // [v104] 진입 즉시 공용 시세 버스(메인 히트맵에서 이미 받은 상위 600 + 누락 35종목 + 미국주) 선반영 -> 0ms 일치
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function') {
                const preQuotes = window.DajavataLiveQuotes.getAllQuotes();
                if (preQuotes && typeof preQuotes === 'object') {
                    const preChanged = new Map();
                    for (const [cd, q] of Object.entries(preQuotes)) {
                        if (!q || !(Number(q.price) > 0)) continue;
                        const r = applyLiveQuoteToPools(cd, q.price, q.chg, q.marcap_eok);
                        if (r.updated) preChanged.set(cd, r);
                    }
                    if (preChanged.size > 0 && state.isMounted) {
                        patchVisibleStockCardsInDom(preChanged);
                    }
                }
            }

            if (!state.isMounted || !scannerContainer.querySelector('#cs-tv-chart')) {
                state.isMounted = true;
                renderScanner(scannerContainer);
                startScannerLivePoll();
                setTimeout(() => syncScannerListLiveQuotes({ force: false }), 250);
            } else {
                // 이미 마운트되어 있으면 리스너·차트 재생성 없이 크기 및 드로잉 오버레이만 재동기화
                startScannerLivePoll();
                if (!state.liveListLastSyncTs || Date.now() - state.liveListLastSyncTs > 25000) {
                    setTimeout(() => syncScannerListLiveQuotes({ force: false }), 150);
                }
                requestAnimationFrame(() => {
                    const chartCanvasBox = scannerContainer.querySelector('#cs-tv-chart');
                    const chartWrapper = scannerContainer.querySelector('#cs-chart-wrapper');
                    if (state.chartInstance && chartCanvasBox && chartWrapper) {
                        state.chartInstance.applyOptions({
                            width: Math.max(200, chartCanvasBox.clientWidth),
                            height: Math.max(240, chartWrapper.clientHeight)
                        });
                    }
                    if (typeof resizeDrawingOverlay === 'function') resizeDrawingOverlay();
                    if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.recomputeAllActive === 'function') {
                        window.ChartFormulaStudio.recomputeAllActive();
                    }
                    if (typeof redrawDrawings === 'function') redrawDrawings();
                });
            }
        },

        hide() {
            if (typeof state._cancelDraggingPosLine === 'function') state._cancelDraggingPosLine();
            state._draggingPosLine = null;
            stopScannerLivePoll();
            if (state.replayTimer) {
                clearInterval(state.replayTimer);
                state.replayTimer = null;
            }
            if (state.splitMtfEnabled || state.splitMtfChart) {
                toggleSplitMtfView(false);
            }
            if (window.ChartQuantLab && typeof window.ChartQuantLab.closeModals === 'function') {
                window.ChartQuantLab.closeModals();
            }
            if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.closeAllModals === 'function') {
                window.ChartFormulaStudio.closeAllModals();
            }
            closeScannerShortcutsModal();
            ['cs-shortcut-modal', 'cs-alerts-modal', 'cs-ql2-popover', 'cs-my-pos-popover', 'cs-replay-report-modal'].forEach(mid => {
                const el = document.getElementById(mid);
                if (el) {
                    if (typeof el._csModalClose === 'function') el._csModalClose();
                    else el.remove();
                }
            });
            const scannerContainer = document.getElementById('chart-scanner-container');
            if (scannerContainer) {
                scannerContainer.style.display = 'none';
            }
        },

        getState() {
            return state;
        },

        selectStock(code, optionalName = '', opts = {}) {
            if (!code) return;
            const cleanCode = String(code).trim().toUpperCase();
            if (isOverseasStock(cleanCode)) {
                state.marketFilter = 'overseas';
                const marketBtns = document.querySelectorAll('.cs-market-tab-btn');
                marketBtns.forEach(b => {
                    b.classList.toggle('active', b.getAttribute('data-market') === 'overseas');
                });
                state.searchQuery = '';
                const searchInput = document.getElementById('cs-search-input');
                if (searchInput) searchInput.value = '';
                // 만약 리스트에 아직 없다면 미리 상단에 추가해 둔 뒤 리스트 갱신 (selectedStockCode 사전 변이 금지!)
                const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
                if (!usPool.some(s => s.code === cleanCode)) {
                    const newEntry = createUsStockEntry({
                        code: cleanCode,
                        name: optionalName || cleanCode,
                        market: 'US MARKET',
                        price: null,
                        changeRate: null,
                        theme: '미국 나스닥/뉴욕 상장 종목'
                    }, 0);
                    state.overseasUniverse.unshift(newEntry);
                }
                updateStockList({ skipAutoSelect: true });
            }
            return selectStock(cleanCode, optionalName, opts);
        },

        setInvertScale(enabled) {
            state.invertPriceScale = !!enabled;
            const chk = document.getElementById('cs-chk-invert-scale');
            const lbl = document.getElementById('cs-invert-master-label');
            if (chk) chk.checked = state.invertPriceScale;
            if (lbl) lbl.classList.toggle('active', state.invertPriceScale);
            if (state.chartInstance) {
                try {
                    state.chartInstance.priceScale('right').applyOptions({ invertScale: state.invertPriceScale });
                } catch (e) {}
            }
            requestAnimationFrame(() => redrawDrawings());
        },

        setTimeframe(tf, shouldReload = true) {
            return setTimeframe(tf, shouldReload);
        },

        zoomBy(factor) {
            if (!state.chartInstance) return false;
            try {
                const ts = state.chartInstance.timeScale();
                const rng = ts.getVisibleLogicalRange();
                if (!rng) return false;
                const span = Math.max(6, rng.to - rng.from);
                const maxSpan = Math.max(80, (state.currentCandles ? state.currentCandles.length : 300) + 18);
                const nextSpan = Math.max(10, Math.min(maxSpan, span * factor));
                const anchor = rng.from + span * 0.78;
                const nextFrom = anchor - nextSpan * 0.78;
                ts.setVisibleLogicalRange({ from: nextFrom, to: nextFrom + nextSpan });
                requestAnimationFrame(() => redrawDrawings());
                return true;
            } catch (e) { return false; }
        },

        resetMobileFit() {
            if (!state.chartInstance || !state.currentCandles || !state.currentCandles.length) return false;
            applyDailyVisibleRange(state.chartInstance, state.currentCandles.length, false);
            requestAnimationFrame(() => redrawDrawings());
            return true;
        },

        toggleCleanView() {
            const keys = [
                { stateKey: 'showICTZones', ind: 'ict-zones' },
                { stateKey: 'showICTSignals', ind: 'ict-signals' },
                { stateKey: 'showHTSSignals', ind: 'hts-signals' },
                { stateKey: 'showWilderRSI', ind: 'wilder-rsi' },
                { stateKey: 'showSupportLine', ind: 'support-line' }
            ];
            const qlApi = window.ChartQuantLab;
            const ql2Api = window.ChartQuantLabV2;
            const cfvApi = window.ChartFormulaVault;
            const cfsApi = window.ChartFormulaStudio;
            if (!state._cleanViewSaved) {
                const snap = {};
                let anyActive = false;
                keys.forEach(({ stateKey }) => {
                    snap[stateKey] = !!state[stateKey];
                    if (state[stateKey]) anyActive = true;
                });
                snap.showInvestorAccum = !!state.showInvestorAccum;
                if (snap.showInvestorAccum) anyActive = true;
                snap.showVrvp = !!state.showVrvp;
                if (snap.showVrvp) anyActive = true;
                snap.showMyPositionOverlay = !!state.showMyPositionOverlay;
                if (snap.showMyPositionOverlay) anyActive = true;

                let qlSnap = null;
                if (qlApi && typeof qlApi.exportPresetSnapshot === 'function') {
                    qlSnap = qlApi.exportPresetSnapshot();
                    const qlActive = typeof qlApi.getActiveKeys === 'function' ? qlApi.getActiveKeys() : [];
                    if (qlActive.length > 0) anyActive = true;
                }
                let ql2Keys = [];
                if (ql2Api && typeof ql2Api.getActiveKeys === 'function') {
                    ql2Keys = ql2Api.getActiveKeys().slice();
                    if (ql2Keys.length > 0) anyActive = true;
                }
                let cfVisibleIds = [];
                if (cfvApi && typeof cfvApi.getActiveFormulas === 'function') {
                    cfVisibleIds = cfvApi.getActiveFormulas().filter(f => !cfvApi.isHidden(f.id)).map(f => f.id);
                    if (cfVisibleIds.length > 0) anyActive = true;
                }
                if (!anyActive) return false;
                snap.qlSnap = qlSnap;
                snap.ql2Keys = ql2Keys;
                snap.cfVisibleIds = cfVisibleIds;
                state._cleanViewSaved = snap;

                keys.forEach(({ stateKey, ind }) => {
                    state[stateKey] = false;
                    const btn = document.querySelector(`.cs-ind-btn[data-ind="${ind}"]`);
                    if (btn) btn.classList.remove('active');
                });
                if (state.showInvestorAccum) {
                    state.showInvestorAccum = false;
                    const chkAcc = document.getElementById('cs-chk-investor-accum');
                    const lblAcc = document.getElementById('cs-accum-master-label');
                    const barAcc = document.getElementById('cs-accum-control-bar');
                    if (chkAcc) chkAcc.checked = false;
                    if (lblAcc) lblAcc.classList.remove('active');
                    if (barAcc) barAcc.style.display = 'none';
                }
                if (state.showVrvp) {
                    state.showVrvp = false;
                    const chkV = document.getElementById('cs-chk-vrvp');
                    const lblV = document.getElementById('cs-lbl-vrvp');
                    if (chkV) chkV.checked = false;
                    if (lblV) lblV.classList.remove('active');
                }
                if (state.showMyPositionOverlay) {
                    state.showMyPositionOverlay = false;
                    const chkMp = document.getElementById('cs-chk-my-pos');
                    const lblMp = document.getElementById('cs-lbl-my-pos');
                    if (chkMp) chkMp.checked = false;
                    if (lblMp) lblMp.classList.remove('active');
                }
                if (qlApi && typeof qlApi.applyPresetSnapshot === 'function' && qlSnap) {
                    const allOff = { ...qlSnap };
                    ['showVcp', 'showOneil', 'showStockbee', 'showScorecard', 'showAutoFib', 'showVolSr', 'showSmc', 'showKlc', 'showMtf', 'showAcp', 'showTop5', 'showClassic', 'showAvwap', 'showMl', 'showCipher', 'showMdiv', 'showAtrend', 'showNw'].forEach(k => {
                        allOff[k] = false;
                    });
                    qlApi.applyPresetSnapshot(allOff, { persist: false });
                }
                if (ql2Api && typeof ql2Api.applyCustomKeys === 'function' && ql2Keys.length > 0) {
                    ql2Api.applyCustomKeys([], { persist: false });
                }
                if (cfvApi && typeof cfvApi.setHidden === 'function' && cfVisibleIds.length > 0) {
                    cfVisibleIds.forEach(id => cfvApi.setHidden(id, true, { persist: false }));
                    if (cfsApi && typeof cfsApi.recomputeAllActive === 'function') cfsApi.recomputeAllActive();
                }
                refreshMarkersAndSeries();
                redrawDrawings();
                return true;
            } else {
                const snap = state._cleanViewSaved;
                state._cleanViewSaved = null;
                keys.forEach(({ stateKey, ind }) => {
                    state[stateKey] = !!snap[stateKey];
                    const btn = document.querySelector(`.cs-ind-btn[data-ind="${ind}"]`);
                    if (btn) btn.classList.toggle('active', !!state[stateKey]);
                });
                if (typeof snap.showInvestorAccum === 'boolean') {
                    state.showInvestorAccum = snap.showInvestorAccum;
                    const chkAcc = document.getElementById('cs-chk-investor-accum');
                    const lblAcc = document.getElementById('cs-accum-master-label');
                    const barAcc = document.getElementById('cs-accum-control-bar');
                    if (chkAcc) chkAcc.checked = state.showInvestorAccum;
                    if (lblAcc) lblAcc.classList.toggle('active', state.showInvestorAccum);
                    if (barAcc) barAcc.style.display = state.showInvestorAccum ? '' : 'none';
                }
                if (typeof snap.showVrvp === 'boolean') {
                    state.showVrvp = snap.showVrvp;
                    const chkV = document.getElementById('cs-chk-vrvp');
                    const lblV = document.getElementById('cs-lbl-vrvp');
                    if (chkV) chkV.checked = state.showVrvp;
                    if (lblV) lblV.classList.toggle('active', state.showVrvp);
                }
                if (typeof snap.showMyPositionOverlay === 'boolean') {
                    state.showMyPositionOverlay = snap.showMyPositionOverlay;
                    const chkMp = document.getElementById('cs-chk-my-pos');
                    const lblMp = document.getElementById('cs-lbl-my-pos');
                    if (chkMp) chkMp.checked = state.showMyPositionOverlay;
                    if (lblMp) lblMp.classList.toggle('active', state.showMyPositionOverlay);
                }
                if (qlApi && typeof qlApi.applyPresetSnapshot === 'function' && snap.qlSnap) {
                    qlApi.applyPresetSnapshot(snap.qlSnap, { persist: false });
                }
                if (ql2Api && typeof ql2Api.applyCustomKeys === 'function' && Array.isArray(snap.ql2Keys) && snap.ql2Keys.length > 0) {
                    ql2Api.applyCustomKeys(snap.ql2Keys, { persist: false });
                }
                if (cfvApi && typeof cfvApi.setHidden === 'function' && Array.isArray(snap.cfVisibleIds) && snap.cfVisibleIds.length > 0) {
                    snap.cfVisibleIds.forEach(id => cfvApi.setHidden(id, false, { persist: false }));
                    if (cfsApi && typeof cfsApi.recomputeAllActive === 'function') cfsApi.recomputeAllActive();
                }
                refreshMarkersAndSeries();
                redrawDrawings();
                return false;
            }
        },

        resizeChart() {
            if (typeof window._csChartResizeHandler === 'function') {
                window._csChartResizeHandler();
            }
        },

        applyQuantPreset(preset, opts = {}) {
            const p = String(preset || '').trim().toLowerCase();
            if (!['swing', 'confluence', 'mtf', 'top5', 'classic', 'avwap', 'tvtop', 'v2_swing', 'v2_orderflow', 'reset'].includes(p)) return false;
            const sel = document.getElementById('cs-sel-ql-preset');
            if (sel) sel.value = p;
            // [P1-13] 공유 링크(?preset=) 미리보기 시 개인 localStorage 덮어쓰기 차단
            if (opts && opts.preview && window.ChartQuantLab && typeof window.ChartQuantLab.applyPreset === 'function') {
                window.ChartQuantLab.applyPreset(p, { preview: true });
                state.lastAppliedPreset = p === 'reset' ? '' : p;
                return true;
            }
            if (!sel) return false;
            sel.dispatchEvent(new Event('change'));
            state.lastAppliedPreset = p === 'reset' ? '' : p;
            return true;
        },

        applyQuantKeys(rawList) {
            if (!window.ChartQuantLab || typeof window.ChartQuantLab.applyCustomKeys !== 'function') return false;
            const ok = window.ChartQuantLab.applyCustomKeys(rawList);
            if (ok) state.lastAppliedPreset = '';
            return ok;
        },

        applyCompare(sym) {
            const clean = String(sym || '').trim().toUpperCase();
            if (!clean || clean === String(state.selectedStockCode || '').trim().toUpperCase()) {
                state.compareSymbol = '';
                const sel = document.getElementById('cs-compare-select');
                if (sel) sel.value = '';
                applyCompareOverlay('');
                return false;
            }
            const resolved = resolveCustomCompareInput(clean) || { code: clean, label: clean };
            state.compareSymbol = resolved.code;
            if (!state.customCompareItems) state.customCompareItems = [];
            if (!state.customCompareItems.some(c => c.code === resolved.code)) {
                state.customCompareItems.unshift(resolved);
                state.customCompareItems = state.customCompareItems.slice(0, 5);
            }
            if (state.currentStock) updateSmartCompareDropdown(state.currentStock);
            const sel = document.getElementById('cs-compare-select');
            if (sel) sel.value = resolved.code;
            applyCompareOverlay(resolved.code, resolved.label);
            return true;
        },

        setMarketFilter(filter) {
            state.marketFilter = filter || 'all';
            const marketBtns = document.querySelectorAll('.cs-market-tab-btn');
            marketBtns.forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-market') === state.marketFilter);
            });
            updateStockList();
        },

        jumpToCandleTime(timeVal, priceVal) {
            jumpChartToTime(timeVal, priceVal);
        },

        startBarReplay(customStartIdx) { startBarReplay(customStartIdx); },
        startBarReplayAtTime(timeVal) { return startBarReplayAtTime(timeVal); },
        stopBarReplay() { stopBarReplay(); },
        saveCurrentTradeToJournal(opts) { return saveCurrentTradeToJournal(opts); },
        toggleSplitMtf(force) { return toggleSplitMtfView(force); },
        buildAiAnalysisPrompt(mode) { return buildAiAnalysisPrompt(mode); },
        evaluateDevilsAdvocateFlags(stockArg) { return evaluateDevilsAdvocateFlags(stockArg); },
        queueAutoIndicators(list) {
            state._pendingAutoIndicators = Array.isArray(list) ? list.slice() : null;
        }
    };

    // =========================================================================
    // [Package C-2 / C-4 / C-5] Bar Replay · User Presets · Local Price Alerts · Shortcuts
    // =========================================================================
    const USER_PRESETS_KEY = 'dajavata_ql_user_presets_v1';
    const PRICE_ALERTS_KEY = 'dajavata_price_alerts_v1';

    function loadUserPresets() {
        try {
            const arr = JSON.parse(localStorage.getItem(USER_PRESETS_KEY) || '[]');
            return Array.isArray(arr) ? arr.slice(0, 8) : [];
        } catch (e) { return []; }
    }
    function refreshUserPresetOptions() {
        const sel = document.getElementById('cs-sel-ql-preset');
        if (!sel) return;
        const oldGrp = sel.querySelector('optgroup[data-user-presets]');
        if (oldGrp) oldGrp.remove();
        const presets = loadUserPresets();
        if (!presets.length) return;
        const grp = document.createElement('optgroup');
        grp.label = '⭐ 내 저장 프리셋';
        grp.setAttribute('data-user-presets', '1');
        presets.forEach(p => {
            const opt = document.createElement('option');
            opt.value = `user:${p.id}`;
            opt.textContent = `⭐ ${p.name}`;
            grp.appendChild(opt);
        });
        sel.appendChild(grp);
    }
    function saveCurrentUserPreset() {
        const list = loadUserPresets();
        if (list.length >= 8) {
            const delName = prompt(`내 프리셋은 최대 8개까지 저장됩니다. 삭제할 프리셋 이름을 입력하거나 취소하세요:\n${list.map((p, i) => `${i + 1}. ${p.name}`).join('\n')}`);
            if (!delName) return;
            const filtered = list.filter(p => p.name !== delName.trim());
            try { localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(filtered)); } catch (e) {}
            refreshUserPresetOptions();
            return;
        }
        const name = prompt('현재 차트 지표·구름대·로그 설정을 저장할 프리셋 이름을 입력하세요 (예: 내 단타 셋업):');
        if (!name || !name.trim()) return;
        const qlSnap = (window.ChartQuantLab && typeof window.ChartQuantLab.exportPresetSnapshot === 'function')
            ? window.ChartQuantLab.exportPresetSnapshot() : {};
        const ql2Keys = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function')
            ? window.ChartQuantLabV2.getActiveKeys() : [];
        const cfActiveIds = (window.ChartFormulaVault && typeof window.ChartFormulaVault.getActiveFormulas === 'function')
            ? window.ChartFormulaVault.getActiveFormulas().map(f => f.id) : [];
        const hollowCandles = !!(window.ChartFormulaVault && typeof window.ChartFormulaVault.getUiPrefs === 'function' && window.ChartFormulaVault.getUiPrefs().hollowCandles);
        const entry = {
            id: 'up-' + Date.now(),
            name: name.trim().slice(0, 24),
            ql: qlSnap,
            ql2: ql2Keys,
            cfActiveIds,
            hollowCandles,
            logScale: !!state.logScale,
            invertPriceScale: !!state.invertPriceScale,
            showICTZones: !!state.showICTZones,
            cloudZoneTypes: { ...(state.cloudZoneTypes || {}) }
        };
        list.unshift(entry);
        try { localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(list.slice(0, 8))); } catch (e) {}
        refreshUserPresetOptions();
        showScannerToast(`⭐ 내 프리셋 "${entry.name}" 저장 완료!`);
    }
    function applyUserPreset(id) {
        const p = loadUserPresets().find(x => x.id === id);
        if (!p) return;
        if (window.ChartQuantLab && typeof window.ChartQuantLab.applyPresetSnapshot === 'function' && p.ql) {
            window.ChartQuantLab.applyPresetSnapshot(p.ql);
        }
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.applyCustomKeys === 'function' && Array.isArray(p.ql2)) {
            window.ChartQuantLabV2.applyCustomKeys(p.ql2);
        }
        if (typeof p.showICTZones === 'boolean') {
            state.showICTZones = p.showICTZones;
            const ictBtn = document.querySelector('button.cs-ind-btn[data-ind="ict-zones"]');
            if (ictBtn) ictBtn.classList.toggle('active', state.showICTZones);
        }
        if (Array.isArray(p.cfActiveIds) && window.ChartFormulaVault) {
            const cfV = window.ChartFormulaVault;
            if (typeof cfV.clearAllActive === 'function') cfV.clearAllActive();
            p.cfActiveIds.forEach(fid => {
                if (!cfV.getById(fid) && typeof cfV.installFromLibrary === 'function') cfV.installFromLibrary(fid, false);
                if (typeof cfV.setActive === 'function') cfV.setActive(fid, true);
            });
            if (typeof p.hollowCandles === 'boolean' && typeof cfV.updateUiPrefs === 'function') {
                cfV.updateUiPrefs({ hollowCandles: p.hollowCandles });
            }
            if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.recomputeAllActive === 'function') {
                window.ChartFormulaStudio.recomputeAllActive();
            }
        }
        if (typeof p.logScale === 'boolean') {
            const lChk = document.getElementById('cs-chk-log-scale');
            if (lChk && lChk.checked !== p.logScale) { lChk.checked = p.logScale; lChk.dispatchEvent(new Event('change')); }
        }
        if (typeof p.invertPriceScale === 'boolean') {
            const iChk = document.getElementById('cs-chk-invert-scale');
            if (iChk && iChk.checked !== p.invertPriceScale) { iChk.checked = p.invertPriceScale; iChk.dispatchEvent(new Event('change')); }
        }
        if (p.cloudZoneTypes && typeof p.cloudZoneTypes === 'object') {
            state.cloudZoneTypes = { ...state.cloudZoneTypes, ...p.cloudZoneTypes };
            try { localStorage.setItem('dajavata_cloud_types_v1', JSON.stringify(state.cloudZoneTypes)); } catch (e) {}
        }
        redrawDrawings();
        showScannerToast(`⭐ "${p.name}" 프리셋 적용 완료`);
    }

    function loadLocalPriceAlerts() {
        try {
            const arr = JSON.parse(localStorage.getItem(PRICE_ALERTS_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }
    function saveLocalPriceAlerts(list) {
        try { localStorage.setItem(PRICE_ALERTS_KEY, JSON.stringify(list.slice(0, 40))); } catch (e) {}
        refreshAlertBadgeCount();
        redrawDrawings();
    }
    function refreshAlertBadgeCount() {
        const el = document.getElementById('cs-alert-cnt-badge');
        if (!el) return;
        const active = loadLocalPriceAlerts().filter(a => !a.triggered);
        el.textContent = String(active.length);
    }
    function addLocalPriceAlert({ code, name, price, dir, note }) {
        const list = loadLocalPriceAlerts();
        list.unshift({
            id: 'al-' + Date.now(),
            code: String(code || '').toUpperCase(),
            name: String(name || code || ''),
            price: Number(price),
            dir: dir === 'below' ? 'below' : 'above',
            note: note || '가격 도달',
            triggered: false,
            createdAt: new Date().toISOString().slice(0, 16).replace('T', ' ')
        });
        saveLocalPriceAlerts(list);
        showScannerToast(`🔔 알림 등록: ${name} ${formatPrice(price, isOverseasStock(code))} ${dir === 'above' ? '이상 돌파' : '이하 이탈'}`);
    }
    function playAlertBeep() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 880;
            gain.gain.value = 0.08;
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(); osc.stop(ctx.currentTime + 0.16);
        } catch (e) {}
    }
    function checkLocalPriceAlerts(code, curPrice, stockName) {
        if (!code || !(curPrice > 0)) return;
        const upCode = String(code).toUpperCase();
        const list = loadLocalPriceAlerts();
        let changed = false;
        list.forEach(a => {
            if (a.triggered || a.code !== upCode) return;
            const hit = a.dir === 'above' ? (curPrice >= a.price) : (curPrice <= a.price);
            if (hit) {
                a.triggered = true;
                changed = true;
                playAlertBeep();
                showScannerToast(`🔔 [가격 알림 도달] ${stockName || a.name}: ${formatPrice(curPrice, isOverseasStock(upCode))} (${a.note})`);
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                    try { new Notification(`DAJAVATA 가격 알림: ${stockName || a.name}`, { body: `${formatPrice(curPrice, isOverseasStock(upCode))} (${a.note})` }); } catch (e) {}
                }
            }
        });
        if (changed) saveLocalPriceAlerts(list);
    }
    function attachCsModalA11yGuard(overlayEl, onClose) {
        if (window.ChartQuantLab && typeof window.ChartQuantLab.createModalA11yGuard === 'function') {
            return window.ChartQuantLab.createModalA11yGuard(overlayEl, onClose);
        }
        const prevFocus = document.activeElement;
        if (document.body) document.body.dataset.csModalOpen = '1';
        const getFocusables = () => Array.from(overlayEl.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(el => el.offsetParent !== null);
        requestAnimationFrame(() => {
            if (!overlayEl.isConnected) return;
            const list = getFocusables();
            if (list.length > 0) { try { list[0].focus(); } catch (e) {} }
        });
        const onKd = (e) => {
            if (!overlayEl.isConnected) { cleanup(); return; }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (typeof onClose === 'function') onClose();
                return;
            }
            if (e.key === 'Tab') {
                const list = getFocusables();
                if (list.length > 0) {
                    const first = list[0], last = list[list.length - 1];
                    if (e.shiftKey) {
                        if (document.activeElement === first || !overlayEl.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
                    } else if (document.activeElement === last || !overlayEl.contains(document.activeElement)) {
                        e.preventDefault(); first.focus();
                    }
                }
                e.stopPropagation();
            }
        };
        window.addEventListener('keydown', onKd, true);
        let done = false;
        const cleanup = () => {
            if (done) return;
            done = true;
            window.removeEventListener('keydown', onKd, true);
            if (document.body && !document.querySelector('.cql-modal-overlay, .dajavata-modal-overlay.active')) {
                delete document.body.dataset.csModalOpen;
            }
            if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') {
                try { prevFocus.focus(); } catch (e) {}
            }
        };
        return cleanup;
    }

    function openLocalAlertsModal() {
        const old = document.getElementById('cs-alerts-modal');
        if (old) {
            if (typeof old._csModalClose === 'function') old._csModalClose();
            else old.remove();
        }
        const list = loadLocalPriceAlerts();
        const st = state.currentStock;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const inputBg = isLight ? '#f8fafc' : 'rgba(15,23,42,0.7)';
        const inputFg = isLight ? '#0f172a' : '#ffffff';
        const inputBr = isLight ? '#cbd5e1' : 'rgba(148,163,184,0.3)';
        const rowBr = isLight ? '#e2e8f0' : 'rgba(148,163,184,0.2)';
        const rowBg = isLight ? '#f8fafc' : 'transparent';
        const mutedFg = isLight ? '#475569' : '#94a3b8';
        const ov = document.createElement('div');
        ov.id = 'cs-alerts-modal';
        ov.className = 'cql-modal-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = `
            <div class="cql-modal" style="width:min(94vw, 540px); max-width:100%; padding:18px 20px; box-sizing:border-box;">
                <div class="cql-modal-head">
                    <h3 style="margin:0; font-size:15px;">🔔 무서버 로컬 가격 알림 (${list.length}건)</h3>
                    <button type="button" class="cql-close-btn" id="cs-al-close" aria-label="닫기">✕</button>
                </div>
                ${st ? `
                    <div style="display:flex; gap:6px; margin:10px 0 12px; flex-wrap:wrap;">
                        <input type="number" step="any" id="cs-al-px" value="${st.price || ''}" placeholder="목표 가격" style="flex:1; min-width:110px; padding:6px 9px; border-radius:7px; border:1px solid ${inputBr}; background:${inputBg}; color:${inputFg};">
                        <select id="cs-al-dir" style="padding:6px 8px; border-radius:7px; border:1px solid ${inputBr}; background:${inputBg}; color:${inputFg};">
                            <option value="above">▲ 이상 돌파</option>
                            <option value="below">▼ 이하 이탈</option>
                        </select>
                        <button type="button" class="cs-ind-btn active" id="cs-al-add">+ ${escCsHtml(st.name)} 추가</button>
                    </div>
                ` : ''}
                <div style="max-height:260px; overflow-y:auto; display:flex; flex-direction:column; gap:6px;">
                    ${list.length ? list.map(a => `
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:8px; background:${rowBg}; border:1px solid ${rowBr};">
                            <div>
                                <strong>${escCsHtml(a.name)}</strong> <span style="font-size:11px; color:${mutedFg};">${escCsHtml(a.code)}</span>
                                <div style="font-size:12px;">${a.dir === 'above' ? '▲ 돌파' : '▼ 이탈'} <b>${formatPrice(a.price, isOverseasStock(a.code))}</b> · ${escCsHtml(a.note)} ${a.triggered ? '<span style="color:#10b981;font-weight:800;">✓ 도달완료</span>' : ''}</div>
                            </div>
                            <button type="button" class="cs-dsb-btn danger" data-al-del="${escCsHtml(a.id)}">삭제</button>
                        </div>
                    `).join('') : `<div style="padding:18px; text-align:center; color:${mutedFg}; font-size:12.5px;">등록된 알림이 없습니다. 차트 위에서 <b>Alt+A</b>를 누르거나 수평선·롱/숏 박스에서 [🔔 가격 알림]으로 등록할 수 있습니다.</div>`}
                </div>
            </div>
        `;
        let cleanupGuard = null;
        const closeAlModal = () => {
            ov.remove();
            if (typeof cleanupGuard === 'function') {
                const fn = cleanupGuard;
                cleanupGuard = null;
                fn();
            }
        };
        ov._csModalClose = closeAlModal;
        ov.querySelector('#cs-al-close').addEventListener('click', closeAlModal);
        ov.addEventListener('click', (e) => { if (e.target === ov) closeAlModal(); });
        const addBtn = ov.querySelector('#cs-al-add');
        if (addBtn && st) {
            addBtn.addEventListener('click', () => {
                const px = Number(ov.querySelector('#cs-al-px').value);
                const dir = ov.querySelector('#cs-al-dir').value;
                if (!(px > 0)) return;
                addLocalPriceAlert({ code: st.code, name: st.name, price: px, dir, note: '수동 가격 알림' });
                openLocalAlertsModal();
            });
        }
        ov.querySelectorAll('[data-al-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-al-del');
                saveLocalPriceAlerts(loadLocalPriceAlerts().filter(x => x.id !== id));
                openLocalAlertsModal();
            });
        });
        document.body.appendChild(ov);
        cleanupGuard = attachCsModalA11yGuard(ov, closeAlModal);
    }

    function showScannerToast(msg) {
        let t = document.getElementById('cs-toast-banner');
        if (!t) {
            t = document.createElement('div');
            t.id = 'cs-toast-banner';
            t.className = 'cs-toast-banner';
            document.body.appendChild(t);
        }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(t._tm);
        t._tm = setTimeout(() => t.classList.remove('show'), 2800);
    }

    function toggleShortcutHelpModal() {
        const old = document.getElementById('cs-shortcut-modal');
        if (old) {
            if (typeof old._csModalClose === 'function') old._csModalClose();
            else old.remove();
            return;
        }
        const ov = document.createElement('div');
        ov.id = 'cs-shortcut-modal';
        ov.className = 'cql-modal-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = `
            <div class="cql-modal" style="max-width:460px; width:92vw; padding:18px 20px; box-sizing:border-box;">
                <div class="cql-modal-head">
                    <h3 style="margin:0; font-size:15px;">⌨️ 다자바타 차트 스캐너 단축키</h3>
                    <button type="button" class="cql-close-btn" id="cs-sc-close" aria-label="닫기">✕</button>
                </div>
                <div style="display:grid; grid-template-columns:110px 1fr; gap:8px 12px; font-size:12.5px; margin-top:10px;">
                    <b>J / K</b><span>좌측 종목 목록 다음 / 이전 종목 고속 스캔</span>
                    <b>S</b><span>현재 종목 관심종목(⭐) 즉시 등록 / 해제</span>
                    <b>[ / ]</b><span>핵심 타임프레임(5m·15m·1h·1D·1W·1M) 축소 / 확대</span>
                    <b>L</b><span>로그 스케일 (Log Scale) ON / OFF</span>
                    <b>Alt + 1~5</b><span>5분 / 15분 / 1시간 / 일봉 / 주봉 즉시 전환</span>
                    <b>/</b><span>전 종목 검색창 바로 포커스</span>
                    <b>Alt + T / H / F</b><span>추세선 / 수평선 / 피보나치 작도</span>
                    <b>Alt + A</b><span>커서 위치 가격에 1클릭 로컬 가격 알림 등록</span>
                    <b>Ctrl + Z / Shift+Z</b><span>작도 20단계 실행취소 / 다시실행</span>
                    <b>Delete / Esc</b><span>선택 작도 삭제 / 도구·선택 해제</span>
                    <b>?</b><span>이 단축키 안내 창 열기 / 닫기</span>
                </div>
            </div>
        `;
        let cleanupGuard = null;
        const closeScModal = () => {
            ov.remove();
            if (typeof cleanupGuard === 'function') {
                const fn = cleanupGuard;
                cleanupGuard = null;
                fn();
            }
        };
        ov._csModalClose = closeScModal;
        ov.querySelector('#cs-sc-close').addEventListener('click', closeScModal);
        ov.addEventListener('click', (e) => { if (e.target === ov) closeScModal(); });
        document.body.appendChild(ov);
        cleanupGuard = attachCsModalA11yGuard(ov, closeScModal);
    }

    // ▶ 제로-미래참조 바 리플레이 프로 드릴 엔진 (ICT·HTS·RSI·지지선·19대 퀀트 엔진 미래참조 0%)
    function findCandleIndexByTime(candles, targetTime) {
        if (!Array.isArray(candles) || !candles.length || targetTime == null) return -1;
        const toKey = (t) => (t && typeof t === 'object' && t.year && t.month && t.day)
            ? `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`
            : String(t);
        const tk = toKey(targetTime).trim();
        // 1) Exact match (handles ISO string, BusinessDay, exact epoch)
        for (let i = 0; i < candles.length; i++) {
            if (toKey(candles[i].time) === tk) return i;
        }
        // 2) Numeric epoch string vs number match
        if (/^\d{9,13}$/.test(tk)) {
            const targetSec = tk.length >= 13 ? Math.floor(Number(tk) / 1000) : Number(tk);
            for (let i = 0; i < candles.length; i++) {
                const ct = candles[i].time;
                if (typeof ct === 'number') {
                    const cSec = ct > 1e12 ? Math.floor(ct / 1000) : ct;
                    if (cSec === targetSec) return i;
                }
            }
        }
        // 3) YYYY-MM-DD fallback match (supports BusinessDay/date strings against intraday epoch timestamps or weekly bars)
        const dayMatch = tk.match(/^(\d{4}-\d{2}-\d{2})/);
        if (dayMatch) {
            const targetDay = dayMatch[1];
            let lastLeIdx = -1;
            for (let i = 0; i < candles.length; i++) {
                const cDay = timeToDayStr(candles[i].time);
                if (cDay === targetDay) return i;
                if (cDay && cDay <= targetDay) lastLeIdx = i;
            }
            if (lastLeIdx >= 0) return lastLeIdx;
        }
        return -1;
    }

    function refreshBacktestPanelOnce() {
        if (!state.currentStock) return;
        const panel = document.getElementById('cs-backtest-panel');
        if (panel) {
            panel.innerHTML = renderSignalBacktestHtml(state.currentStock);
            bindSignalBacktestEvents(state.currentStock);
        }
    }

    function syncSplitMtfForReplaySlice(slice) {
        if (!state.splitMtfEnabled || !state.splitMtfSeries || !Array.isArray(slice) || slice.length < 1) return;
        const resolved = resolveSplitMtfCandles(slice, true);
        const higherCandles = Array.isArray(resolved.candles) ? resolved.candles : [];
        state.splitMtfCandles = higherCandles;
        try {
            state.splitMtfSeries.setData(higherCandles);
            if (higherCandles.length >= 2) {
                applySplitMtfIndicatorsOnCandles(higherCandles, true);
            } else {
                const ov = document.getElementById('cs-split-mtf-overlay');
                if (ov) {
                    const ctx = ov.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, ov.width, ov.height);
                }
            }
            const titleEl = document.getElementById('cs-split-mtf-title');
            if (titleEl) titleEl.textContent = `${resolved.titleBase} (${higherCandles.length}봉 · 리플레이)`;
        } catch (e) {}
    }

    function startBarReplayAtTime(timeVal) {
        const baseCandles = (state.replayMode && Array.isArray(state.replayFullCandles))
            ? state.replayFullCandles
            : (state.currentCandles || []);
        if (baseCandles.length < 15) {
            showScannerToast('바 리플레이는 최소 15봉 이상의 데이터가 로드된 뒤 실행할 수 있습니다.');
            return false;
        }
        const idx = findCandleIndexByTime(baseCandles, timeVal);
        if (idx < 0) {
            showScannerToast('현재 차트 구간에서 해당 시그널 봉을 찾지 못했습니다.');
            return false;
        }
        const targetStart = idx - 1;
        if (state.replayMode) {
            if (state.replayTimer) { clearInterval(state.replayTimer); state.replayTimer = null; }
            state.replayPaper = { pos: null, realizedPct: 0, trades: 0, wins: 0, eq: 100, peakEq: 100, maxDd: 0, history: [] };
            const minStart = Math.min(15, Math.max(0, baseCandles.length - 2));
            const clampedStart = Math.max(minStart, Math.min(baseCandles.length - 2, targetStart));
            state.replayIdx = clampedStart;
            applyReplayStep(clampedStart);
        } else {
            startBarReplay(targetStart);
        }
        const wrap = document.getElementById('cs-chart-wrapper');
        if (wrap) wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showScannerToast(`▶ 시그널 직전 봉(${state.replayIdx + 1}/${baseCandles.length}봉)부터 바 리플레이를 시작했습니다`);
        return true;
    }

    function recordReplayTrade(side, entry, exitPx, reason, timeStr) {
        const pp = state.replayPaper;
        if (!pp || !(entry > 0) || !(exitPx > 0)) return 0;
        const pct = ((exitPx - entry) / entry) * 100 * (side === 'short' ? -1 : 1);
        pp.realizedPct = Number((pp.realizedPct + pct).toFixed(2));
        pp.trades += 1;
        if (pct > 0) pp.wins = (pp.wins || 0) + 1;
        pp.eq = Number(((pp.eq || 100) * (1 + Math.max(-50, Math.min(100, pct)) / 100)).toFixed(2));
        pp.peakEq = Math.max(pp.peakEq || 100, pp.eq);
        const dd = pp.peakEq > 0 ? ((pp.peakEq - pp.eq) / pp.peakEq) * 100 : 0;
        pp.maxDd = Number(Math.max(pp.maxDd || 0, dd).toFixed(2));
        pp.history = pp.history || [];
        pp.history.unshift({ side, entry, exitPx, pct: Number(pct.toFixed(2)), reason, timeStr });
        pp.pos = null;
        return pct;
    }

    function openReplaySessionReport(pp, stock) {
        if (!pp || !(pp.trades > 0)) return;
        const old = document.getElementById('cs-replay-report-modal');
        if (old) {
            if (typeof old._csModalClose === 'function') old._csModalClose();
            else old.remove();
        }
        const isOv = stock ? isOverseasStock(stock.code, stock.market) : false;
        const winRate = pp.trades > 0 ? ((pp.wins / pp.trades) * 100) : 0;
        const ov = document.createElement('div');
        ov.id = 'cs-replay-report-modal';
        ov.className = 'cql-modal-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = `
            <div class="cql-modal cs-rp-report-modal" style="width:min(94vw, 560px); max-width:100%; padding:18px 20px; box-sizing:border-box;">
                <div class="cql-modal-head">
                    <div>
                        <h3 style="margin:0; font-size:15.5px;">🏁 바 리플레이 세션 리포트 — ${escCsHtml(stock ? stock.name : '')}</h3>
                        <p style="margin:3px 0 0; font-size:11.5px;">미래참조 0% 실전 드릴 모의 매매 성적표</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cs-rprep-close">✕</button>
                </div>
                <div class="cql-tm-kpis" style="margin:12px 0;">
                    <div class="cql-tm-kpi cyan"><span>총 거래 수</span><strong>${pp.trades}회</strong><small>승 ${pp.wins} · 패 ${pp.trades - pp.wins}</small></div>
                    <div class="cql-tm-kpi ${winRate >= 50 ? 'ok' : 'risk'}"><span>승률</span><strong>${winRate.toFixed(1)}%</strong><small>청산 기준</small></div>
                    <div class="cql-tm-kpi ${pp.realizedPct >= 0 ? 'ok' : 'risk'}"><span>누적 수익률</span><strong>${pp.realizedPct >= 0 ? '+' : ''}${pp.realizedPct.toFixed(2)}%</strong><small>단리 합산</small></div>
                    <div class="cql-tm-kpi risk"><span>최대 낙폭(MDD)</span><strong>-${(pp.maxDd || 0).toFixed(2)}%</strong><small>자산곡선 기준</small></div>
                </div>
                ${(pp.history && pp.history.length) ? `
                    <div style="max-height:200px; overflow-y:auto; display:flex; flex-direction:column; gap:5px;">
                        ${pp.history.slice(0, 20).map(h => `
                            <div class="cs-rprep-row">
                                <span><b>${h.side === 'short' ? '📉 숏' : '📈 롱'}</b> · ${escCsHtml(h.reason)}</span>
                                <span style="font-family:monospace;">${formatPrice(h.entry, isOv)} → ${formatPrice(h.exitPx, isOv)}</span>
                                <strong style="color:${h.pct >= 0 ? '#10b981' : '#ef4444'}; font-family:monospace;">${h.pct >= 0 ? '+' : ''}${h.pct.toFixed(2)}%</strong>
                            </div>
                        `).join('')}
                    </div>
                ` : ''}
                <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px;">
                    <button type="button" class="cs-dsb-btn primary" id="cs-rprep-ok">확인 · 닫기</button>
                </div>
            </div>
        `;
        let cleanupGuard = null;
        const closeReportModal = () => {
            ov.remove();
            if (typeof cleanupGuard === 'function') {
                const fn = cleanupGuard;
                cleanupGuard = null;
                fn();
            }
        };
        ov._csModalClose = closeReportModal;
        ov.querySelector('#cs-rprep-close').addEventListener('click', closeReportModal);
        ov.querySelector('#cs-rprep-ok').addEventListener('click', closeReportModal);
        ov.addEventListener('click', (e) => { if (e.target === ov) closeReportModal(); });
        document.body.appendChild(ov);
        cleanupGuard = attachCsModalA11yGuard(ov, closeReportModal);
    }

    function startBarReplay(customStartIdx) {
        const full = state.currentCandles || [];
        if (full.length < 15) {
            showScannerToast('바 리플레이는 최소 15봉 이상의 데이터가 로드된 뒤 실행할 수 있습니다.');
            return;
        }
        state.replayMode = true;
        state.replayPickStartMode = false;
        state.replayFullCandles = full.slice();
        const maxStart = Math.max(0, full.length - 2);
        const minCustom = Math.min(15, maxStart);
        const minDefault = Math.min(12, maxStart);
        if (customStartIdx != null && Number.isFinite(Number(customStartIdx))) {
            state.replayIdx = Math.max(minCustom, Math.min(maxStart, Math.floor(Number(customStartIdx))));
        } else {
            state.replayIdx = Math.max(minDefault, Math.floor(full.length * 0.65));
        }
        state.replayPaper = { pos: null, realizedPct: 0, trades: 0, wins: 0, eq: 100, peakEq: 100, maxDd: 0, history: [] };
        const btn = document.getElementById('cs-btn-bar-replay');
        if (btn) btn.classList.add('active');
        applyReplayStep(state.replayIdx);
        renderReplayDeck();
    }
    function stopBarReplay(showReport = false) {
        if (state.replayTimer) { clearInterval(state.replayTimer); state.replayTimer = null; }
        const full = state.replayFullCandles;
        const paperSnap = state.replayPaper ? { ...state.replayPaper, history: [...(state.replayPaper.history || [])] } : null;
        const stSnap = state.currentStock;
        if (showReport && paperSnap && paperSnap.pos && Array.isArray(full) && full[state.replayIdx]) {
            const curC = full[state.replayIdx];
            recordReplayTrade(paperSnap.pos.side, paperSnap.pos.entry, curC.close, '종료 시가 청산', String(curC.time || ''));
            Object.assign(paperSnap, state.replayPaper);
        }
        state.replayMode = false;
        state.replayPickStartMode = false;
        state.replayFullCandles = null;
        const btn = document.getElementById('cs-btn-bar-replay');
        if (btn) btn.classList.remove('active');
        const deck = document.getElementById('cs-replay-deck');
        if (deck) { deck.style.display = 'none'; deck.innerHTML = ''; }
        if (Array.isArray(full) && full.length && state.candlestickSeries) {
            state.currentCandles = full;
            state.candlestickSeries.setData(full);
            state.currentICTZones = calculateICTConcepts(full, state.strictMode);
            state.currentICTSignals = calculateICTSignals(full);
            state.currentHTSSignals = calculateHTSSignals(full);
            state.currentRSIInfo = computeHTSRSI(full, 14);
            if (state.supportLineSeries && Array.isArray(state.currentSupportLineData) && state.currentSupportLineData.length >= 2) {
                try { state.supportLineSeries.setData(state.currentSupportLineData); } catch (e) {}
            }
            if (state.compareSeries && Array.isArray(state.compareSeriesData) && state.compareSeriesData.length >= 2) {
                try { state.compareSeries.setData(state.compareSeriesData); } catch (e) {}
            }
            if (state.stoplossLineSeries && state.currentStock && state.currentStock.stopPrice > 0) {
                const t0 = full[0].time, t1 = full[full.length - 1].time;
                if (String(t0) !== String(t1)) {
                    try {
                        state.stoplossLineSeries.setData([
                            { time: t0, value: state.currentStock.stopPrice },
                            { time: t1, value: state.currentStock.stopPrice }
                        ]);
                    } catch (e) {}
                }
            }
            if (window.ChartQuantLab && typeof window.ChartQuantLab.onCandlesLoaded === 'function' && state.currentStock) {
                window.ChartQuantLab.onCandlesLoaded(full, state.currentStock, isOverseasStock(state.currentStock.code, state.currentStock.market), state.activeTimeframe, state.currentDatasetMeta);
            }
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.onCandlesLoaded === 'function' && state.currentStock) {
                window.ChartQuantLabV2.onCandlesLoaded(full, state.currentStock, isOverseasStock(state.currentStock.code, state.currentStock.market), state.activeTimeframe, state.currentDatasetMeta);
            }
            if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.onCandlesLoaded === 'function' && state.currentStock) {
                window.ChartFormulaStudio.onCandlesLoaded(full, state.currentStock, isOverseasStock(state.currentStock.code, state.currentStock.market), state.activeTimeframe);
            }
            if (state.splitMtfEnabled) {
                renderSplitMtfChart();
            }
            refreshMarkersAndSeries();
            redrawDrawings();
            refreshBacktestPanelOnce();
        }
        if (showReport && paperSnap && paperSnap.trades > 0) {
            openReplaySessionReport(paperSnap, stSnap);
        }
    }
    function applyReplayStep(idx) {
        if (!state.replayMode || !state.replayFullCandles) return;
        const full = state.replayFullCandles;
        const minIdx = Math.min(12, Math.max(0, full.length - 2));
        const prevIdx = state.replayIdx;
        const clamped = Math.max(minIdx, Math.min(full.length - 1, idx));
        state.replayIdx = clamped;
        const slice = full.slice(0, clamped + 1);
        const lastC = slice[slice.length - 1];
        const toTs = (t) => (typeof t === 'number' ? t : new Date(t).getTime());
        const lastTs = lastC ? toTs(lastC.time) : Infinity;

        // Backward slider scrub: drop open paper position entered after the new cursor bar (prevents negative-time trade)
        if (clamped < prevIdx && state.replayPaper && state.replayPaper.pos) {
            const posRef = state.replayPaper.pos;
            const entTs = posRef.entryTime ? toTs(posRef.entryTime) : -Infinity;
            if ((Number.isFinite(posRef.entryIdx) && clamped < posRef.entryIdx) || entTs > lastTs) {
                state.replayPaper.pos = null;
            }
        }
        // Forward step bracket SL/TP check across ALL intermediate bars (prevIdx + 1 .. clamped) with open-gap slippage
        if (clamped > prevIdx && state.replayPaper && state.replayPaper.pos) {
            for (let b = prevIdx + 1; b <= clamped; b++) {
                const pos = state.replayPaper.pos;
                if (!pos) break;
                const bar = full[b];
                if (!bar) continue;
                const isShort = pos.side === 'short';
                const barOpen = Number(bar.open) > 0 ? Number(bar.open) : Number(bar.close || pos.entry);
                const gapSl = pos.slPrice > 0 && (isShort ? barOpen >= pos.slPrice : barOpen <= pos.slPrice);
                const gapTp = pos.tpPrice > 0 && (isShort ? barOpen <= pos.tpPrice : barOpen >= pos.tpPrice);
                const hitSl = pos.slPrice > 0 && (isShort ? bar.high >= pos.slPrice : bar.low <= pos.slPrice);
                const hitTp = pos.tpPrice > 0 && (isShort ? bar.low <= pos.tpPrice : bar.high >= pos.tpPrice);
                if (gapSl) {
                    const p = recordReplayTrade(pos.side, pos.entry, barOpen, '자동 손절(SL 갭)', String(bar.time || ''));
                    showScannerToast(`🛑 모의 ${isShort ? '숏' : '롱'} 갭 손절 시가 체결 (${p.toFixed(2)}%)`);
                    break;
                } else if (gapTp) {
                    const p = recordReplayTrade(pos.side, pos.entry, barOpen, '자동 익절(TP 갭)', String(bar.time || ''));
                    showScannerToast(`🎯 모의 ${isShort ? '숏' : '롱'} 갭 익절 시가 체결 (+${p.toFixed(2)}%)`);
                    break;
                } else if (hitSl) {
                    const p = recordReplayTrade(pos.side, pos.entry, pos.slPrice, '자동 손절(SL)', String(bar.time || ''));
                    showScannerToast(`🛑 모의 ${isShort ? '숏' : '롱'} 자동 손절 체결 (${p.toFixed(2)}%)`);
                    break;
                } else if (hitTp) {
                    const p = recordReplayTrade(pos.side, pos.entry, pos.tpPrice, '자동 익절(TP)', String(bar.time || ''));
                    showScannerToast(`🎯 모의 ${isShort ? '숏' : '롱'} 자동 익절 체결 (+${p.toFixed(2)}%)`);
                    break;
                }
            }
        }

        state.currentCandles = slice;
        if (state.candlestickSeries) {
            state.candlestickSeries.setData(slice);
        }
        if (state.splitMtfEnabled && state.splitMtfSeries) {
            syncSplitMtfForReplaySlice(slice);
        }
        // Zero-lookahead recomputation of ICT/HTS/RSI & slicing of support/stoploss series
        state.currentICTZones = calculateICTConcepts(slice, state.strictMode);
        state.currentICTSignals = calculateICTSignals(slice);
        state.currentHTSSignals = calculateHTSSignals(slice);
        state.currentRSIInfo = computeHTSRSI(slice, 14);
        if (state.supportLineSeries) {
            const slicedSup = (state.currentSupportLineData || []).filter(pt => toTs(pt.time) <= lastTs);
            try { state.supportLineSeries.setData(slicedSup.length >= 2 ? slicedSup : []); } catch (e) {}
        }
        if (state.compareSeries && Array.isArray(state.compareSeriesData)) {
            const slicedCmp = state.compareSeriesData.filter(pt => toTs(pt.time) <= lastTs);
            try { state.compareSeries.setData(slicedCmp.length >= 2 ? slicedCmp : []); } catch (e) {}
        }
        if (state.stoplossLineSeries && state.currentStock && state.currentStock.stopPrice > 0 && slice.length >= 2) {
            const t0 = slice[0].time, t1 = lastC.time;
            try {
                state.stoplossLineSeries.setData(String(t0) !== String(t1)
                    ? [{ time: t0, value: state.currentStock.stopPrice }, { time: t1, value: state.currentStock.stopPrice }]
                    : []);
            } catch (e) {}
        }
        if (window.ChartQuantLab && typeof window.ChartQuantLab.onCandlesLoaded === 'function' && state.currentStock) {
            window.ChartQuantLab.onCandlesLoaded(slice, state.currentStock, isOverseasStock(state.currentStock.code, state.currentStock.market), state.activeTimeframe, state.currentDatasetMeta);
        }
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.onCandlesLoaded === 'function' && state.currentStock) {
            window.ChartQuantLabV2.onCandlesLoaded(slice, state.currentStock, isOverseasStock(state.currentStock.code, state.currentStock.market), state.activeTimeframe, state.currentDatasetMeta);
        }
        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.onCandlesLoaded === 'function' && state.currentStock) {
            window.ChartFormulaStudio.onCandlesLoaded(slice, state.currentStock, isOverseasStock(state.currentStock.code, state.currentStock.market), state.activeTimeframe);
        }
        refreshMarkersAndSeries();
        redrawDrawings();
        renderReplayDeck();
        if (clamped >= full.length - 1) {
            if (state.replayTimer) {
                clearInterval(state.replayTimer);
                state.replayTimer = null;
                renderReplayDeck();
                refreshBacktestPanelOnce();
            }
            if (state.replayPaper && state.replayPaper.trades > 0 && clamped > prevIdx) {
                openReplaySessionReport(state.replayPaper, state.currentStock);
            }
        }
    }
    function renderReplayDeck() {
        const deck = document.getElementById('cs-replay-deck');
        if (!deck || !state.replayMode || !state.replayFullCandles) return;
        const full = state.replayFullCandles;
        const minIdx = Math.min(12, Math.max(0, full.length - 2));
        const curC = full[state.replayIdx] || full[full.length - 1];
        const isOv = state.currentStock ? isOverseasStock(state.currentStock.code, state.currentStock.market) : false;
        const tStr = typeof curC.time === 'number'
            ? new Date(curC.time * 1000 + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')
            : String(curC.time || '');
        const pp = state.replayPaper;
        const openPct = pp.pos ? (((curC.close - pp.pos.entry) / pp.pos.entry) * 100 * (pp.pos.side === 'short' ? -1 : 1)) : 0;
        const winRate = pp.trades > 0 ? Math.round((pp.wins / pp.trades) * 100) : 0;
        deck.style.display = 'flex';
        deck.innerHTML = `
            <span class="cs-rp-badge">▶ 바 리플레이 (미래참조 0%)</span>
            <span class="cs-rp-date">${escCsHtml(tStr)} · ${state.replayIdx + 1}/${full.length}봉 · 종가 <b>${formatPrice(curC.close, isOv)}</b></span>
            <button type="button" class="cs-dsb-btn ${state.replayPickStartMode ? 'primary' : ''}" id="cs-rp-pick-start" title="차트의 원하는 캔들을 클릭해 리플레이 시작봉으로 지정">${state.replayPickStartMode ? '✂️ 캔들 클릭 대기중…' : '✂️ 시작봉 선택'}</button>
            <input type="range" id="cs-rp-slider" min="${minIdx}" max="${full.length - 1}" value="${state.replayIdx}" style="width:110px;">
            <button type="button" class="cs-dsb-btn" id="cs-rp-prev" title="이전 1봉">◀</button>
            <button type="button" class="cs-dsb-btn primary" id="cs-rp-play">${state.replayTimer ? '⏸ 정지' : '▶ 재생'}</button>
            <button type="button" class="cs-dsb-btn" id="cs-rp-next" title="다음 1봉">▶ +1봉</button>
            <select id="cs-rp-speed" class="cs-dsb-btn" style="padding:3px 6px;">
                <option value="1100" ${state.replaySpeedMs === 1100 ? 'selected' : ''}>1x</option>
                <option value="700" ${state.replaySpeedMs === 700 ? 'selected' : ''}>2x</option>
                <option value="320" ${state.replaySpeedMs === 320 ? 'selected' : ''}>5x</option>
            </select>
            <label class="cs-rp-bracket-lbl" title="자동 손절 % (0 또는 빈칸=해제)">SL-<input type="number" id="cs-rp-sl" min="0" max="50" step="0.5" value="${state.replaySlPct || ''}" class="cs-rp-num">%</label>
            <label class="cs-rp-bracket-lbl" title="자동 익절 % (0 또는 빈칸=해제)">TP+<input type="number" id="cs-rp-tp" min="0" max="200" step="0.5" value="${state.replayTpPct || ''}" class="cs-rp-num">%</label>
            ${!pp.pos
                ? `<button type="button" class="cs-dsb-btn" id="cs-rp-buy" style="border-color:#10b981;color:#10b981;">📈 모의 매수</button>
                   <button type="button" class="cs-dsb-btn" id="cs-rp-short" style="border-color:#ef4444;color:#ef4444;">📉 모의 숏</button>`
                : `<button type="button" class="cs-dsb-btn" id="cs-rp-close-pos" style="border-color:#f59e0b;color:#f59e0b;">${pp.pos.side === 'short' ? '숏' : '롱'} 청산 (${openPct >= 0 ? '+' : ''}${openPct.toFixed(2)}%)</button>`
            }
            <span class="cs-rp-pnl">누적: <b style="color:${pp.realizedPct >= 0 ? '#10b981' : '#ef4444'};">${pp.realizedPct >= 0 ? '+' : ''}${pp.realizedPct.toFixed(2)}%</b> (${pp.trades}회${pp.trades ? `·승률${winRate}%` : ''})</span>
            <button type="button" class="cs-dsb-btn danger" id="cs-rp-exit">✕ 종료</button>
        `;
        deck.querySelector('#cs-rp-pick-start').addEventListener('click', () => {
            if (state.replayTimer) { clearInterval(state.replayTimer); state.replayTimer = null; }
            state.replayPickStartMode = !state.replayPickStartMode;
            if (state.replayPickStartMode && state.candlestickSeries) {
                const cursorBtn = document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool="cursor"]');
                if (cursorBtn) cursorBtn.click();
                state.candlestickSeries.setData(full);
                showScannerToast('✂️ 차트에서 리플레이를 시작할 캔들을 클릭하세요 (ESC 취소)');
            } else {
                applyReplayStep(state.replayIdx);
            }
            renderReplayDeck();
        });
        deck.querySelector('#cs-rp-slider').addEventListener('input', (e) => applyReplayStep(Number(e.target.value)));
        deck.querySelector('#cs-rp-prev').addEventListener('click', () => applyReplayStep(state.replayIdx - 1));
        deck.querySelector('#cs-rp-next').addEventListener('click', () => applyReplayStep(state.replayIdx + 1));
        deck.querySelector('#cs-rp-play').addEventListener('click', () => {
            if (state.replayTimer) {
                clearInterval(state.replayTimer); state.replayTimer = null;
                renderReplayDeck();
                refreshBacktestPanelOnce();
            } else {
                state.replayPickStartMode = false;
                state.replayTimer = setInterval(() => applyReplayStep(state.replayIdx + 1), state.replaySpeedMs);
                renderReplayDeck();
            }
        });
        deck.querySelector('#cs-rp-speed').addEventListener('change', (e) => {
            state.replaySpeedMs = Number(e.target.value) || 700;
            if (state.replayTimer) {
                clearInterval(state.replayTimer);
                state.replayTimer = setInterval(() => applyReplayStep(state.replayIdx + 1), state.replaySpeedMs);
            }
        });
        const slIn = deck.querySelector('#cs-rp-sl');
        if (slIn) slIn.addEventListener('change', () => { state.replaySlPct = Math.max(0, Number(slIn.value) || 0); });
        const tpIn = deck.querySelector('#cs-rp-tp');
        if (tpIn) tpIn.addEventListener('change', () => { state.replayTpPct = Math.max(0, Number(tpIn.value) || 0); });
        const openPos = (side) => {
            const slP = state.replaySlPct > 0 ? (side === 'short' ? curC.close * (1 + state.replaySlPct / 100) : curC.close * (1 - state.replaySlPct / 100)) : 0;
            const tpP = state.replayTpPct > 0 ? (side === 'short' ? curC.close * (1 - state.replayTpPct / 100) : curC.close * (1 + state.replayTpPct / 100)) : 0;
            pp.pos = { side, entry: curC.close, slPrice: slP, tpPrice: tpP, entryTime: curC.time, entryIdx: state.replayIdx };
            renderReplayDeck();
        };
        const buyBtn = deck.querySelector('#cs-rp-buy');
        if (buyBtn) buyBtn.addEventListener('click', () => openPos('long'));
        const shortBtn = deck.querySelector('#cs-rp-short');
        if (shortBtn) shortBtn.addEventListener('click', () => openPos('short'));
        const closePosBtn = deck.querySelector('#cs-rp-close-pos');
        if (closePosBtn) closePosBtn.addEventListener('click', () => {
            recordReplayTrade(pp.pos.side, pp.pos.entry, curC.close, '수동 청산', tStr);
            renderReplayDeck();
        });
        deck.querySelector('#cs-rp-exit').addEventListener('click', () => stopBarReplay(true));
    }

    // =========================================================================
    // [U1 #1] Visible-Range Volume Profile (📊 매물대 VRVP + POC + 70% Value Area)
    // =========================================================================
    function renderVrvpOnCanvas(ctx, chart, series, candles) {
        if (!ctx || !chart || !series || !Array.isArray(candles) || candles.length < 10) return;
        const W = getCanvasLogicalW(ctx) || 0;
        const H = getCanvasLogicalH(ctx) || 0;
        if (W < 180 || H < 120) return;
        let vr = null;
        try { vr = chart.timeScale().getVisibleLogicalRange(); } catch (e) {}
        const fromIdx = vr ? Math.max(0, Math.floor(vr.from)) : Math.max(0, candles.length - 135);
        const toIdx = vr ? Math.min(candles.length - 1, Math.ceil(vr.to)) : candles.length - 1;
        if (toIdx - fromIdx < 5) return;

        let minLo = Infinity, maxHi = -Infinity;
        for (let i = fromIdx; i <= toIdx; i++) {
            const c = candles[i];
            if (!c) continue;
            if (c.low > 0 && c.low < minLo) minLo = c.low;
            if (c.high > 0 && c.high > maxHi) maxHi = c.high;
        }
        if (!(maxHi > minLo) || !Number.isFinite(minLo)) return;

        const NUM_BINS = 30;
        const step = (maxHi - minLo) / NUM_BINS;
        const bins = Array.from({ length: NUM_BINS }, (_, idx) => ({
            lo: minLo + idx * step,
            hi: minLo + (idx + 1) * step,
            mid: minLo + (idx + 0.5) * step,
            upVol: 0,
            dnVol: 0,
            total: 0
        }));

        let totalVol = 0;
        for (let i = fromIdx; i <= toIdx; i++) {
            const c = candles[i];
            const v = Number(c.volume) > 0 ? Number(c.volume) : 1;
            const isUp = Number(c.close) >= Number(c.open);
            const bStart = Math.max(0, Math.min(NUM_BINS - 1, Math.floor((c.low - minLo) / step)));
            const bEnd = Math.max(0, Math.min(NUM_BINS - 1, Math.floor((c.high - minLo) / step)));
            const span = Math.max(1, bEnd - bStart + 1);
            const share = v / span;
            for (let b = bStart; b <= bEnd; b++) {
                if (isUp) bins[b].upVol += share;
                else bins[b].dnVol += share;
                bins[b].total += share;
            }
            totalVol += v;
        }
        if (!(totalVol > 0)) return;

        let pocIdx = 0, maxBinVol = 0;
        bins.forEach((b, idx) => {
            if (b.total > maxBinVol) { maxBinVol = b.total; pocIdx = idx; }
        });
        if (!(maxBinVol > 0)) return;

        // Expand greedily from POC for 70% Value Area
        let vaLoIdx = pocIdx, vaHiIdx = pocIdx, vaSum = bins[pocIdx].total;
        const vaTarget = totalVol * 0.70;
        while (vaSum < vaTarget && (vaLoIdx > 0 || vaHiIdx < NUM_BINS - 1)) {
            const upNext = vaHiIdx < NUM_BINS - 1 ? bins[vaHiIdx + 1].total : -1;
            const dnNext = vaLoIdx > 0 ? bins[vaLoIdx - 1].total : -1;
            if (upNext >= dnNext && vaHiIdx < NUM_BINS - 1) {
                vaHiIdx++; vaSum += bins[vaHiIdx].total;
            } else if (vaLoIdx > 0) {
                vaLoIdx--; vaSum += bins[vaLoIdx].total;
            } else break;
        }

        let priceScaleW = 74;
        try {
            const ps = chart.priceScale('right');
            if (ps && typeof ps.width === 'function') {
                const pw = Number(ps.width());
                if (Number.isFinite(pw) && pw > 40) priceScaleW = Math.ceil(pw) + 4;
            }
        } catch (e) {}
        const rightEdge = Math.max(120, W - priceScaleW);
        const maxBarW = Math.min(130, Math.max(54, Math.round(rightEdge * 0.18)));
        const isLight = document.body && document.body.classList.contains('light-theme');
        const isOv = state.currentStock ? isOverseasStock(state.currentStock.code, state.currentStock.market) : false;

        // 1) Shaded 70% Value Area Band (VAH ~ VAL)
        const yVah = series.priceToCoordinate(bins[vaHiIdx].hi);
        const yVal = series.priceToCoordinate(bins[vaLoIdx].lo);
        if (yVah != null && yVal != null && Number.isFinite(yVah) && Number.isFinite(yVal)) {
            const topY = Math.min(yVah, yVal);
            const bandH = Math.max(2, Math.abs(yVal - yVah));
            ctx.save();
            ctx.fillStyle = isLight ? 'rgba(245, 158, 11, 0.06)' : 'rgba(251, 191, 36, 0.06)';
            ctx.fillRect(44, topY, Math.max(20, rightEdge - 44), bandH);
            ctx.strokeStyle = isLight ? 'rgba(217, 119, 6, 0.35)' : 'rgba(251, 191, 36, 0.28)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(44, yVah); ctx.lineTo(rightEdge, yVah);
            ctx.moveTo(44, yVal); ctx.lineTo(rightEdge, yVal);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = '700 9.5px monospace';
            ctx.fillStyle = isLight ? '#b45309' : '#fcd34d';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText('VAH', rightEdge - 4, yVah - 2);
            ctx.textBaseline = 'top';
            ctx.fillText('VAL', rightEdge - 4, yVal + 2);
            ctx.restore();
        }

        // 2) 30-Bucket Up/Down Horizontal Volume Histogram along Right Margin
        ctx.save();
        for (let i = 0; i < NUM_BINS; i++) {
            const b = bins[i];
            if (!(b.total > 0)) continue;
            const yTop = series.priceToCoordinate(b.hi);
            const yBot = series.priceToCoordinate(b.lo);
            if (yTop == null || yBot == null || !Number.isFinite(yTop) || !Number.isFinite(yBot)) continue;
            const rectTop = Math.min(yTop, yBot) + 0.5;
            const rectH = Math.max(1.5, Math.abs(yBot - yTop) - 1);
            const totalW = Math.max(2, (b.total / maxBinVol) * maxBarW);
            const upW = totalW * (b.upVol / b.total);
            const dnW = totalW - upW;
            const inVa = i >= vaLoIdx && i <= vaHiIdx;
            const alpha = i === pocIdx ? 0.72 : (inVa ? 0.42 : 0.22);

            // Down volume (left half of bar)
            if (dnW > 0.5) {
                ctx.fillStyle = isLight ? `rgba(59, 130, 246, ${alpha})` : `rgba(96, 165, 250, ${alpha})`;
                ctx.fillRect(rightEdge - totalW, rectTop, dnW, rectH);
            }
            // Up volume (right half touching price axis)
            if (upW > 0.5) {
                ctx.fillStyle = isLight ? `rgba(239, 68, 68, ${alpha})` : `rgba(248, 113, 113, ${alpha})`;
                ctx.fillRect(rightEdge - upW, rectTop, upW, rectH);
            }
        }
        ctx.restore();

        // 3) POC Gold Horizontal Line + Right-Edge Price Pill
        const pocPrice = bins[pocIdx].mid;
        const yPoc = series.priceToCoordinate(pocPrice);
        if (yPoc != null && Number.isFinite(yPoc) && yPoc > 8 && yPoc < H - 8) {
            ctx.save();
            ctx.strokeStyle = isLight ? '#d97706' : '#facc15';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([6, 3]);
            ctx.beginPath();
            ctx.moveTo(44, yPoc);
            ctx.lineTo(rightEdge, yPoc);
            ctx.stroke();
            ctx.setLineDash([]);

            const pocLbl = `POC ${formatPrice(pocPrice, isOv)}`;
            ctx.font = '800 10.5px Pretendard, sans-serif';
            const tw = ctx.measureText(pocLbl).width + 12;
            const bx = Math.max(48, rightEdge - tw - 4);
            const by = Math.max(6, Math.min(H - 22, yPoc - 9));
            ctx.fillStyle = isLight ? '#b45309' : '#eab308';
            ctx.fillRect(bx, by, tw, 18);
            ctx.fillStyle = isLight ? '#ffffff' : '#0f172a';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(pocLbl, bx + 6, by + 9);
            ctx.restore();
        }
    }

    // =========================================================================
    // [U1 #3] Zero-API 2-Pane Synchronized MTF Split View (Desktop Opt-In)
    // =========================================================================
    const _csNyDateFmt = (() => {
        try {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/New_York',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            });
        } catch (e) { return null; }
    })();

    function aggregateToHigherTfCandles(candles, targetTf, isOverseas = (state.currentStock ? isUsStockSafe(state.currentStock) : false)) {
        if (!Array.isArray(candles) || candles.length < 5) return [];
        const groups = new Map();
        const getKey = (t) => {
            let dt = null;
            if (typeof t === 'number' && Number.isFinite(t)) {
                const ms = t > 1e12 ? t : t * 1000;
                if (isOverseas && _csNyDateFmt) {
                    try {
                        const nyStr = _csNyDateFmt.format(new Date(ms));
                        const [y, m, d] = nyStr.split('-').map(Number);
                        if (y && m && d) dt = new Date(Date.UTC(y, m - 1, d));
                    } catch (e) {}
                }
                if (!dt) dt = new Date(ms + 9 * 3600 * 1000);
            } else if (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t)) {
                const [y, m, d] = t.slice(0, 10).split('-').map(Number);
                dt = new Date(Date.UTC(y, m - 1, d));
            } else if (t && typeof t === 'object' && t.year) {
                dt = new Date(Date.UTC(t.year, t.month - 1, t.day));
            }
            if (!dt || isNaN(dt.getTime())) return String(t);
            if (targetTf === '1D') {
                return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
            }
            if (targetTf === '1M') {
                return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-01`;
            }
            if (targetTf === '1Y') {
                return `${dt.getUTCFullYear()}-01-01`;
            }
            // Default 1W (Monday of the week)
            const day = dt.getUTCDay();
            const diffToMon = (day === 0 ? -6 : 1 - day);
            const mon = new Date(dt.getTime() + diffToMon * 86400000);
            return `${mon.getUTCFullYear()}-${String(mon.getUTCMonth() + 1).padStart(2, '0')}-${String(mon.getUTCDate()).padStart(2, '0')}`;
        };
        candles.forEach(c => {
            const k = getKey(c.time);
            const ex = groups.get(k);
            if (!ex) {
                groups.set(k, { time: k, open: c.open, high: c.high, low: c.low, close: c.close, volume: Number(c.volume) || 0 });
            } else {
                if (c.high > ex.high) ex.high = c.high;
                if (c.low < ex.low) ex.low = c.low;
                ex.close = c.close;
                ex.volume += (Number(c.volume) || 0);
            }
        });
        return Array.from(groups.values());
    }

    function computeSimpleSmaData(candles, period) {
        const out = [];
        let sum = 0;
        for (let i = 0; i < candles.length; i++) {
            sum += Number(candles[i].close) || 0;
            if (i >= period) sum -= Number(candles[i - period].close) || 0;
            if (i >= period - 1) {
                out.push({ time: candles[i].time, value: sum / period });
            }
        }
        return out;
    }

    // =========================================================================
    // [v115] 2분할 MTF 차트 독립 지표 풀 엔진 (Phase 1 핵심 8종 + Phase 2 조작/RSI/리플레이 + Phase 3 퀀트랩 4종)
    // 메인 차트 & ChartQuantLab 싱글톤과 100% 격리 — Zero-API · Zero-Collision
    // =========================================================================
    const SPLIT_MTF_PREFS_KEY = 'dajavata_split_mtf_prefs_v1';
    const DEFAULT_SPLIT_MTF_PREFS = Object.freeze({
        tfMode: 'auto',      // auto | 1D | 1W | 1M | 1Y
        logScale: false,
        mainPct: 62,         // 48 ~ 74 (%)
        // Phase 1 Core 8
        sma5: false,
        sma20: true,
        sma60: true,
        sma120: false,
        ema20: false,
        ema50: false,
        ema200: false,
        ictZones: false,
        ictSignals: false,
        bb: false,
        supertrend: false,
        vrvp: false,
        autofib: false,
        refLines: true,
        // Phase 2 Sub-pane
        volume: false,
        rsi: false,
        rsiHeight: 150,      // 100 ~ 260 (px)
        // Phase 3 Quant Lab Advanced 4
        avwap: false,
        nwKernel: false,
        alphaTrend: false,
        vcp: false,
        // Phase 4 Quant Lab V2 (TV TOP 15)
        kalman: false,
        gaussian: false,
        donchian: false,
        td9: false,
        // [v132] Opt-in Custom Formula Mirroring (default OFF)
        customFormulas: false
    });

    function loadSplitMtfPrefs() {
        try {
            const raw = localStorage.getItem(SPLIT_MTF_PREFS_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && typeof parsed === 'object') {
                return { ...DEFAULT_SPLIT_MTF_PREFS, ...parsed };
            }
        } catch (e) {}
        return { ...DEFAULT_SPLIT_MTF_PREFS };
    }

    function saveSplitMtfPrefs(prefs) {
        try {
            localStorage.setItem(SPLIT_MTF_PREFS_KEY, JSON.stringify(prefs));
        } catch (e) {}
    }

    function getSplitMtfPrefs() {
        if (!state.splitMtfPrefs) state.splitMtfPrefs = loadSplitMtfPrefs();
        return state.splitMtfPrefs;
    }

    function countActiveSplitIndicators(p) {
        const keys = ['sma5', 'sma20', 'sma60', 'sma120', 'ema20', 'ema50', 'ema200', 'ictZones', 'ictSignals', 'bb', 'supertrend', 'vrvp', 'autofib', 'refLines', 'volume', 'rsi', 'avwap', 'nwKernel', 'alphaTrend', 'vcp', 'kalman', 'gaussian', 'donchian', 'td9'];
        return keys.reduce((acc, k) => acc + (p[k] ? 1 : 0), 0);
    }

    function applySplitWidthPct(mainPctRaw) {
        const clamped = Math.max(48, Math.min(74, Math.round(Number(mainPctRaw) || 62)));
        const prefs = getSplitMtfPrefs();
        prefs.mainPct = clamped;
        const wrap = document.getElementById('cs-chart-wrapper');
        if (wrap) wrap.style.setProperty('--split-mtf-main-pct', `${clamped}%`);
        return clamped;
    }

    // --- Pure Split MTF Math Engines (zero global side effects, zero lookahead) ---
    function computeSplitEmaData(candles, period) {
        const out = [];
        if (!Array.isArray(candles) || candles.length < period) return out;
        const k = 2 / (period + 1);
        let ema = 0;
        for (let i = 0; i < period; i++) ema += Number(candles[i].close) || 0;
        ema /= period;
        out.push({ time: candles[period - 1].time, value: Number(ema.toFixed(4)) });
        for (let i = period; i < candles.length; i++) {
            const c = Number(candles[i].close) || ema;
            ema = c * k + ema * (1 - k);
            out.push({ time: candles[i].time, value: Number(ema.toFixed(4)) });
        }
        return out;
    }

    function computeSplitBollinger(candles, period = 20, mult = 2) {
        const upper = [], mid = [], lower = [];
        if (!Array.isArray(candles) || candles.length < period) return { upper, mid, lower };
        for (let i = period - 1; i < candles.length; i++) {
            let sum = 0;
            for (let j = i - period + 1; j <= i; j++) sum += Number(candles[j].close) || 0;
            const m = sum / period;
            let sq = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const d = (Number(candles[j].close) || 0) - m;
                sq += d * d;
            }
            const sd = Math.sqrt(sq / period);
            const t = candles[i].time;
            upper.push({ time: t, value: Number((m + mult * sd).toFixed(4)) });
            mid.push({ time: t, value: Number(m.toFixed(4)) });
            lower.push({ time: t, value: Number((m - mult * sd).toFixed(4)) });
        }
        return { upper, mid, lower };
    }

    function computeSplitSuperTrend(candles, period = 10, mult = 3.0) {
        const upPts = [], dnPts = [];
        if (!Array.isArray(candles) || candles.length < period + 2) return { upPts, dnPts };
        const tr = [0];
        for (let i = 1; i < candles.length; i++) {
            const hi = Number(candles[i].high) || Number(candles[i].close) || 0;
            const lo = Number(candles[i].low) || Number(candles[i].close) || 0;
            const pc = Number(candles[i - 1].close) || hi;
            tr.push(Math.max(hi - lo, Math.abs(hi - pc), Math.abs(lo - pc)));
        }
        let atr = 0;
        for (let i = 1; i <= period; i++) atr += tr[i];
        atr /= period;

        let prevUpper = 0, prevLower = 0, dir = 1;
        for (let i = period; i < candles.length; i++) {
            if (i > period) atr = (atr * (period - 1) + tr[i]) / period;
            const hi = Number(candles[i].high) || Number(candles[i].close) || 0;
            const lo = Number(candles[i].low) || Number(candles[i].close) || 0;
            const cl = Number(candles[i].close) || 0;
            const prevCl = Number(candles[i - 1].close) || cl;
            const hl2 = (hi + lo) / 2;
            let basicUpper = hl2 + mult * atr;
            let basicLower = hl2 - mult * atr;
            let finalUpper = (i === period || basicUpper < prevUpper || prevCl > prevUpper) ? basicUpper : prevUpper;
            let finalLower = (i === period || basicLower > prevLower || prevCl < prevLower) ? basicLower : prevLower;
            if (i === period) {
                dir = cl >= hl2 ? 1 : -1;
            } else if (dir === -1 && cl > prevUpper) {
                dir = 1;
            } else if (dir === 1 && cl < prevLower) {
                dir = -1;
            }
            const t = candles[i].time;
            if (dir === 1) {
                upPts.push({ time: t, value: Number(finalLower.toFixed(4)) });
                dnPts.push({ time: t });
            } else {
                dnPts.push({ time: t, value: Number(finalUpper.toFixed(4)) });
                upPts.push({ time: t });
            }
            prevUpper = finalUpper;
            prevLower = finalLower;
        }
        return { upPts, dnPts };
    }

    function computeSplitAnchoredVwap(candles) {
        const lowPts = [], highPts = [];
        if (!Array.isArray(candles) || candles.length < 10) return { lowPts, highPts };
        const lookStart = Math.max(0, candles.length - 120);
        let minIdx = lookStart, maxIdx = lookStart;
        let minVal = Infinity, maxVal = -Infinity;
        for (let i = lookStart; i < candles.length; i++) {
            const lo = Number(candles[i].low) || Number(candles[i].close) || Infinity;
            const hi = Number(candles[i].high) || Number(candles[i].close) || -Infinity;
            if (lo < minVal) { minVal = lo; minIdx = i; }
            if (hi > maxVal) { maxVal = hi; maxIdx = i; }
        }
        const buildFrom = (startIdx) => {
            const arr = [];
            let cumPv = 0, cumV = 0;
            for (let i = startIdx; i < candles.length; i++) {
                const c = candles[i];
                const tp = ((Number(c.high) || Number(c.close) || 0) + (Number(c.low) || Number(c.close) || 0) + (Number(c.close) || 0)) / 3;
                const vol = Math.max(1, Number(c.volume) || 1);
                cumPv += tp * vol;
                cumV += vol;
                arr.push({ time: c.time, value: Number((cumPv / cumV).toFixed(4)) });
            }
            return arr;
        };
        return { lowPts: buildFrom(minIdx), highPts: buildFrom(maxIdx) };
    }

    // Causal Nadaraya-Watson Rational Quadratic Kernel Envelope (strictly backward j <= i, zero lookahead)
    function computeSplitNwKernel(candles, h = 8, r = 8, mult = 2.5) {
        const mid = [], upper = [], lower = [];
        const n = Array.isArray(candles) ? candles.length : 0;
        if (n < 12) return { mid, upper, lower };
        const win = Math.min(48, n);
        const est = new Array(n);
        for (let i = 0; i < n; i++) {
            let num = 0, den = 0;
            const start = Math.max(0, i - win);
            for (let j = start; j <= i; j++) {
                const dist = i - j;
                const w = Math.pow(1 + (dist * dist) / (2 * r * h * h), -r);
                num += w * (Number(candles[j].close) || 0);
                den += w;
            }
            est[i] = den > 0 ? (num / den) : (Number(candles[i].close) || 0);
        }
        for (let i = 10; i < n; i++) {
            let maeSum = 0, cnt = 0;
            const st = Math.max(0, i - 29);
            for (let k = st; k <= i; k++) {
                maeSum += Math.abs((Number(candles[k].close) || 0) - est[k]);
                cnt++;
            }
            const band = (cnt > 0 ? (maeSum / cnt) : 0) * mult;
            const t = candles[i].time;
            mid.push({ time: t, value: Number(est[i].toFixed(4)) });
            upper.push({ time: t, value: Number((est[i] + band).toFixed(4)) });
            lower.push({ time: t, value: Number((est[i] - band).toFixed(4)) });
        }
        return { mid, upper, lower };
    }

    function computeSplitAlphaTrend(candles, coeff = 1.0, period = 14) {
        const upPts = [], dnPts = [];
        const n = Array.isArray(candles) ? candles.length : 0;
        if (n < period + 2) return { upPts, dnPts };
        const rsiRes = computeHTSRSI(candles, period);
        const rsiArr = (rsiRes && Array.isArray(rsiRes.rsiList)) ? rsiRes.rsiList : [];
        const tr = [0];
        for (let i = 1; i < n; i++) {
            const hi = Number(candles[i].high) || Number(candles[i].close) || 0;
            const lo = Number(candles[i].low) || Number(candles[i].close) || 0;
            const pc = Number(candles[i - 1].close) || hi;
            tr.push(Math.max(hi - lo, Math.abs(hi - pc), Math.abs(lo - pc)));
        }
        let atr = 0;
        for (let i = 1; i <= period; i++) atr += tr[i];
        atr /= period;
        let prevAt = Number(candles[period].close) || 0;
        for (let i = period; i < n; i++) {
            if (i > period) atr = (atr * (period - 1) + tr[i]) / period;
            const hi = Number(candles[i].high) || Number(candles[i].close) || 0;
            const lo = Number(candles[i].low) || Number(candles[i].close) || 0;
            const upT = lo - atr * coeff;
            const dnT = hi + atr * coeff;
            const rsiVal = (rsiArr[i] != null && Number.isFinite(Number(rsiArr[i]))) ? Number(rsiArr[i]) : 50;
            const curAt = rsiVal >= 50 ? Math.max(prevAt, upT) : Math.min(prevAt, dnT);
            const isUp = curAt >= prevAt;
            const t = candles[i].time;
            if (isUp) {
                upPts.push({ time: t, value: Number(curAt.toFixed(4)) });
                dnPts.push({ time: t });
            } else {
                dnPts.push({ time: t, value: Number(curAt.toFixed(4)) });
                upPts.push({ time: t });
            }
            prevAt = curAt;
        }
        return { upPts, dnPts };
    }

    function detectSplitVcpBase(candles) {
        const n = Array.isArray(candles) ? candles.length : 0;
        if (n < 18) return null;
        const win = Math.min(40, n);
        const startIdx = n - win;
        const sub = candles.slice(startIdx);
        let pivotHigh = -Infinity, baseLow = Infinity;
        sub.forEach(c => {
            const h = Number(c.high) || Number(c.close) || 0;
            const l = Number(c.low) || Number(c.close) || Infinity;
            if (h > pivotHigh) pivotHigh = h;
            if (l < baseLow) baseLow = l;
        });
        if (!(pivotHigh > baseLow && baseLow > 0)) return null;
        const half = Math.floor(sub.length / 2);
        const range1 = (Math.max(...sub.slice(0, half).map(c => Number(c.high) || 0)) - Math.min(...sub.slice(0, half).map(c => Number(c.low) || Infinity))) / pivotHigh * 100;
        const range2 = (Math.max(...sub.slice(half).map(c => Number(c.high) || 0)) - Math.min(...sub.slice(half).map(c => Number(c.low) || Infinity))) / pivotHigh * 100;
        const contracted = range2 < range1 * 0.92;
        return {
            startTime: sub[0].time,
            endTime: sub[sub.length - 1].time,
            pivotHigh,
            baseLow,
            depthPct: ((pivotHigh - baseLow) / pivotHigh) * 100,
            range1,
            range2,
            contracted
        };
    }

    function resolveSplitMtfCandles(sourceCandles, isReplay = false) {
        const prefs = getSplitMtfPrefs();
        const tf = state.activeTimeframe || '1D';
        const isIntraday = tf.endsWith('m') || tf.endsWith('h');
        const code = (state.currentStock && state.currentStock.code) ? String(state.currentStock.code).toUpperCase() : '';
        const mode = prefs.tfMode || 'auto';
        let targetTf = mode;
        if (mode === 'auto') {
            targetTf = isIntraday ? '1D' : (tf === '1W' ? '1M' : (tf === '1M' ? '1Y' : '1W'));
        }
        const labelMap = { '1D': '◫ 일봉(1D)', '1W': '◫ 주봉(1W)', '1M': '◫ 월봉(1M)', '1Y': '◫ 년봉(1Y)' };
        const titleBase = labelMap[targetTf] || `◫ ${targetTf}`;

        const lastC = sourceCandles && sourceCandles.length ? sourceCandles[sourceCandles.length - 1] : null;
        const lastDay = lastC ? timeToDayStr(lastC.time) : '';

        let higherCandles = [];
        if (targetTf === '1D') {
            if (!isIntraday && tf === '1D') {
                higherCandles = sourceCandles.slice();
            } else {
                const cached1D = liveChartMemCache.get(`${code}:1D`);
                if (cached1D && cached1D.dataset && Array.isArray(cached1D.dataset.candles) && cached1D.dataset.candles.length >= 5) {
                    if (isReplay && lastDay) {
                        const pastDays = cached1D.dataset.candles.filter(c => timeToDayStr(c.time) < lastDay);
                        const curDayBars = sourceCandles.filter(c => timeToDayStr(c.time) === lastDay);
                        if (curDayBars.length) {
                            higherCandles = [...pastDays, {
                                time: lastDay,
                                open: curDayBars[0].open,
                                high: Math.max(...curDayBars.map(b => Number(b.high) || 0)),
                                low: Math.min(...curDayBars.map(b => Number(b.low) || Infinity)),
                                close: curDayBars[curDayBars.length - 1].close,
                                volume: curDayBars.reduce((acc, b) => acc + (Number(b.volume) || 0), 0)
                            }];
                        } else higherCandles = pastDays;
                    } else {
                        higherCandles = cached1D.dataset.candles.slice();
                    }
                } else {
                    higherCandles = aggregateToHigherTfCandles(sourceCandles, '1D');
                }
            }
        } else {
            // For 1W / 1M / 1Y, prefer cached 1D candles when main chart is intraday so weekly/monthly has full history
            let baseForAgg = sourceCandles;
            if (isIntraday) {
                const cached1D = liveChartMemCache.get(`${code}:1D`);
                if (cached1D && cached1D.dataset && Array.isArray(cached1D.dataset.candles) && cached1D.dataset.candles.length >= 10) {
                    if (isReplay && lastDay) {
                        const pastDays = cached1D.dataset.candles.filter(c => timeToDayStr(c.time) < lastDay);
                        const curDayBars = sourceCandles.filter(c => timeToDayStr(c.time) === lastDay);
                        baseForAgg = curDayBars.length
                            ? [...pastDays, {
                                time: lastDay,
                                open: curDayBars[0].open,
                                high: Math.max(...curDayBars.map(b => Number(b.high) || 0)),
                                low: Math.min(...curDayBars.map(b => Number(b.low) || Infinity)),
                                close: curDayBars[curDayBars.length - 1].close,
                                volume: curDayBars.reduce((acc, b) => acc + (Number(b.volume) || 0), 0)
                            }]
                            : pastDays;
                    } else {
                        baseForAgg = cached1D.dataset.candles;
                    }
                }
            }
            higherCandles = aggregateToHigherTfCandles(baseForAgg, targetTf);
        }
        return { candles: higherCandles, targetTf, titleBase };
    }

    function scheduleSplitMtfOverlayRedraw() {
        if (!state.splitMtfEnabled || !state.splitMtfChart) return;
        if (state._splitOverlayRaf) cancelAnimationFrame(state._splitOverlayRaf);
        state._splitOverlayRaf = requestAnimationFrame(() => {
            state._splitOverlayRaf = null;
            drawSplitMtfOverlay();
        });
    }

    function drawSplitMtfOverlay() {
        const ov = document.getElementById('cs-split-mtf-overlay');
        const wrap = document.getElementById('cs-split-mtf-chart-wrap');
        if (!ov || !wrap) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = wrap.clientWidth || 0;
        const h = wrap.clientHeight || 0;
        if (w < 20 || h < 20) return;
        if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) {
            ov.width = Math.round(w * dpr);
            ov.height = Math.round(h * dpr);
        }
        const ctx = ov.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (!state.splitMtfEnabled || !state.splitMtfChart || !state.splitMtfSeries) return;
        const candles = state.splitMtfCandles || [];
        if (candles.length < 3) return;
        const prefs = getSplitMtfPrefs();
        const isLight = document.body && document.body.classList.contains('light-theme');
        const ts = state.splitMtfChart.timeScale();
        const cs = state.splitMtfSeries;
        const isOv = state.currentStock ? isOverseasStock(state.currentStock.code, state.currentStock.market) : false;
        const rightEdge = Math.max(40, w - 62);

        // 1. [Phase 1 #2] Higher-TF ICT·SMC Zones (OB / FVG / IFVG / BPR)
        if (prefs.ictZones && Array.isArray(state.splitMtfIctZones) && state.splitMtfIctZones.length) {
            const activeZ = state.splitMtfIctZones.filter(z => z && z.active).slice(-14);
            activeZ.forEach(z => {
                const yTop = cs.priceToCoordinate(Number(z.top));
                const yBot = cs.priceToCoordinate(Number(z.bottom));
                if (yTop == null || yBot == null || !Number.isFinite(yTop) || !Number.isFinite(yBot)) return;
                const xRaw = ts.timeToCoordinate(z.time);
                const x1 = (xRaw != null && Number.isFinite(xRaw)) ? Math.max(0, xRaw) : 0;
                const y1 = Math.min(yTop, yBot);
                const bh = Math.max(3, Math.abs(yBot - yTop));
                if (y1 + bh < 0 || y1 > h) return;
                const isBull = String(z.type || '').includes('Bull') || String(z.type || '').includes('상승');
                const isBpr = String(z.type || '').includes('BPR');
                const fillClr = isBpr
                    ? (isLight ? 'rgba(139, 92, 246, 0.16)' : 'rgba(167, 139, 250, 0.18)')
                    : (isBull ? (isLight ? 'rgba(16, 185, 129, 0.16)' : 'rgba(16, 185, 129, 0.18)')
                              : (isLight ? 'rgba(239, 68, 68, 0.14)' : 'rgba(239, 68, 68, 0.17)'));
                const strokeClr = isBpr ? '#a78bfa' : (isBull ? '#10b981' : '#ef4444');
                ctx.save();
                ctx.fillStyle = fillClr;
                ctx.fillRect(x1, y1, Math.max(8, rightEdge - x1), bh);
                ctx.strokeStyle = strokeClr;
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.strokeRect(x1, y1, Math.max(8, rightEdge - x1), bh);
                ctx.setLineDash([]);
                ctx.font = '700 9.5px Pretendard, system-ui, sans-serif';
                ctx.fillStyle = isLight ? (isBull ? '#047857' : '#b91c1c') : strokeClr;
                ctx.fillText(String(z.type || ''), Math.min(rightEdge - 66, x1 + 4), Math.max(11, y1 + 11));
                ctx.restore();
            });
        }

        // 2. [Phase 1 #6] Higher-TF VRVP Volume Profile (Right-edge histogram + POC)
        if (prefs.vrvp && state.splitMtfVrvp && Array.isArray(state.splitMtfVrvp.bins) && state.splitMtfVrvp.bins.length) {
            const vp = state.splitMtfVrvp;
            const maxBarW = Math.min(72, Math.max(36, w * 0.2));
            const maxVol = Math.max(...vp.bins.map(b => Number(b.vol || b.volume || 0)), 1);
            ctx.save();
            vp.bins.forEach(b => {
                const pLow = Number(b.low ?? b.priceLow ?? b.price ?? 0);
                const pHigh = Number(b.high ?? b.priceHigh ?? pLow);
                const y1 = cs.priceToCoordinate(pHigh);
                const y2 = cs.priceToCoordinate(pLow);
                if (y1 == null || y2 == null) return;
                const bw = (Number(b.vol || b.volume || 0) / maxVol) * maxBarW;
                const topY = Math.min(y1, y2);
                const bh = Math.max(2, Math.abs(y2 - y1) - 1);
                const isInVa = vp.vaLow && vp.vaHigh && pLow >= vp.vaLow && pHigh <= vp.vaHigh;
                ctx.fillStyle = isInVa
                    ? (isLight ? 'rgba(2, 132, 199, 0.28)' : 'rgba(56, 189, 248, 0.30)')
                    : (isLight ? 'rgba(100, 116, 139, 0.16)' : 'rgba(148, 163, 184, 0.18)');
                ctx.fillRect(rightEdge - bw, topY, bw, bh);
            });
            if (vp.pocPrice || vp.avgPrice) {
                const poc = Number(vp.pocPrice || vp.avgPrice);
                const yPoc = cs.priceToCoordinate(poc);
                if (yPoc != null && yPoc >= 6 && yPoc <= h - 6) {
                    ctx.strokeStyle = '#f59e0b';
                    ctx.lineWidth = 1.4;
                    ctx.setLineDash([5, 3]);
                    ctx.beginPath();
                    ctx.moveTo(0, yPoc);
                    ctx.lineTo(rightEdge, yPoc);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.font = '800 10px ui-monospace, monospace';
                    ctx.fillStyle = isLight ? '#b45309' : '#fbbf24';
                    ctx.fillText(`POC ${formatPrice(poc, isOv)}`, 6, Math.max(12, yPoc - 4));
                }
            }
            ctx.restore();
        }

        // 3. [Phase 1 #7] Higher-TF Auto Fibonacci (visible range high/low)
        if (prefs.autofib) {
            let visStart = 0, visEnd = candles.length - 1;
            try {
                const lr = ts.getVisibleLogicalRange();
                if (lr && Number.isFinite(lr.from) && Number.isFinite(lr.to)) {
                    visStart = Math.max(0, Math.floor(lr.from));
                    visEnd = Math.min(candles.length - 1, Math.ceil(lr.to));
                }
            } catch (e) {}
            let swHi = -Infinity, swLo = Infinity;
            for (let i = visStart; i <= visEnd; i++) {
                const ch = Number(candles[i].high) || Number(candles[i].close) || 0;
                const cl = Number(candles[i].low) || Number(candles[i].close) || Infinity;
                if (ch > swHi) swHi = ch;
                if (cl < swLo) swLo = cl;
            }
            if (swHi > swLo && Number.isFinite(swHi) && Number.isFinite(swLo)) {
                const fibs = [
                    { r: 0, clr: '#94a3b8' },
                    { r: 0.236, clr: '#38bdf8' },
                    { r: 0.382, clr: '#22d3ee' },
                    { r: 0.5, clr: '#f59e0b' },
                    { r: 0.618, clr: '#10b981' },
                    { r: 0.786, clr: '#a78bfa' },
                    { r: 1, clr: '#94a3b8' }
                ];
                ctx.save();
                ctx.font = '700 9.5px ui-monospace, monospace';
                fibs.forEach(f => {
                    const px = swHi - (swHi - swLo) * f.r;
                    const y = cs.priceToCoordinate(px);
                    if (y == null || y < 4 || y > h - 4) return;
                    ctx.strokeStyle = f.clr;
                    ctx.globalAlpha = f.r === 0.618 || f.r === 0.5 ? 0.78 : 0.45;
                    ctx.lineWidth = f.r === 0.618 ? 1.3 : 1;
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.moveTo(0, y);
                    ctx.lineTo(rightEdge, y);
                    ctx.stroke();
                    ctx.globalAlpha = 0.95;
                    ctx.fillStyle = isLight ? '#0f172a' : f.clr;
                    ctx.fillText(`Fib ${(f.r * 100).toFixed(1)}% · ${formatPrice(px, isOv)}`, 6, Math.max(11, y - 3));
                });
                ctx.restore();
            }
        }

        // 4. [Phase 3 #4] Higher-TF VCP Base Box & Pivot
        if (prefs.vcp && state.splitMtfVcp) {
            const vcp = state.splitMtfVcp;
            const x1Raw = ts.timeToCoordinate(vcp.startTime);
            const x2Raw = ts.timeToCoordinate(vcp.endTime);
            const yTop = cs.priceToCoordinate(vcp.pivotHigh);
            const yBot = cs.priceToCoordinate(vcp.baseLow);
            if (yTop != null && yBot != null) {
                const x1 = (x1Raw != null && Number.isFinite(x1Raw)) ? Math.max(0, x1Raw) : 0;
                const x2 = (x2Raw != null && Number.isFinite(x2Raw)) ? Math.min(rightEdge, x2Raw) : rightEdge;
                const y1 = Math.min(yTop, yBot);
                const bh = Math.max(4, Math.abs(yBot - yTop));
                ctx.save();
                ctx.fillStyle = vcp.contracted ? 'rgba(34, 211, 238, 0.11)' : 'rgba(148, 163, 184, 0.08)';
                ctx.fillRect(x1, y1, Math.max(12, x2 - x1), bh);
                ctx.strokeStyle = vcp.contracted ? '#22d3ee' : '#94a3b8';
                ctx.lineWidth = 1.4;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, yTop);
                ctx.lineTo(rightEdge, yTop);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = '800 10px Pretendard, system-ui, sans-serif';
                ctx.fillStyle = isLight ? '#0369a1' : '#67e8f9';
                ctx.fillText(`VCP ${vcp.contracted ? '수축' : '베이스'} (-${vcp.depthPct.toFixed(1)}%) · Pivot ${formatPrice(vcp.pivotHigh, isOv)}`, x1 + 5, Math.max(12, yTop - 5));
                ctx.restore();
            }
        }

        // 5. [v132 Opt-in] Custom Formula Price Overlays & BarColor Mirroring on Split MTF
        if (prefs.customFormulas && window.ChartFormulaVault && window.ChartFormulaEngine && candles.length >= 5) {
            const cfV = window.ChartFormulaVault;
            const cfE = window.ChartFormulaEngine;
            const ufs = cfV.getUserFunctions();
            const actives = cfV.getActiveFormulas().filter(f => !cfV.isHidden(f.id));
            const lrCf = ts.getVisibleLogicalRange();
            const fromCf = lrCf ? Math.max(0, Math.floor(lrCf.from) - 2) : 0;
            const toCf = lrCf ? Math.min(candles.length - 1, Math.ceil(lrCf.to) + 2) : candles.length - 1;
            const hasSplitBC = actives.some(f => f.kind === 'barcolor');
            if (state._splitMtfHollowSeries !== cs || state._splitMtfHollowApplied !== hasSplitBC) {
                try {
                    cs.applyOptions({
                        upColor: hasSplitBC ? 'rgba(0,0,0,0)' : '#ef4444',
                        downColor: hasSplitBC ? 'rgba(0,0,0,0)' : '#3b82f6',
                        borderVisible: hasSplitBC,
                        borderUpColor: '#ef4444',
                        borderDownColor: '#3b82f6'
                    });
                    state._splitMtfHollowSeries = cs;
                    state._splitMtfHollowApplied = hasSplitBC;
                } catch (e) {}
            }
            const dsKey = `split_${state.currentStock ? state.currentStock.code : ''}_${prefs.tfMode || 'auto'}`;
            let barSpan = 6;
            if (toCf > fromCf) {
                const xA = ts.timeToCoordinate(candles[fromCf].time);
                const xB = ts.timeToCoordinate(candles[Math.min(toCf, fromCf + 1)].time);
                if (xA != null && xB != null) barSpan = Math.max(2, Math.abs(xB - xA));
            }
            const bodyW = Math.max(2, Math.min(24, Math.round(barSpan * 0.66)));
            actives.forEach(f => {
                if (f.kind === 'barcolor') {
                    const res = cfE.evaluateFormula(f, candles, ufs, dsKey, { isOverseas: isOv });
                    if (!res || !res.ok || !Array.isArray(res.rules)) return;
                    ctx.save();
                    for (let i = fromCf; i <= toCf; i++) {
                        let col = null;
                        for (let r = 0; r < res.rules.length; r++) {
                            const vals = res.rules[r].values;
                            if (vals && vals[i] !== 0 && Number.isFinite(vals[i])) { col = res.rules[r].color; break; }
                        }
                        if (!col) continue;
                        const x = ts.timeToCoordinate(candles[i].time);
                        const yO = cs.priceToCoordinate(candles[i].open);
                        const yC = cs.priceToCoordinate(candles[i].close);
                        if (x == null || yO == null || yC == null || x < 0 || x > rightEdge) continue;
                        ctx.globalAlpha = res.alpha || 0.88;
                        ctx.fillStyle = col;
                        ctx.fillRect(x - bodyW / 2, Math.min(yO, yC), bodyW, Math.max(1.5, Math.abs(yC - yO)));
                    }
                    ctx.restore();
                } else if (f.kind === 'indicator' && f.scale === 'price') {
                    const res = cfE.evaluateFormula(f, candles, ufs, dsKey, { isOverseas: isOv });
                    if (!res || !res.ok || !Array.isArray(res.plots)) return;
                    res.plots.forEach(pl => {
                        ctx.save();
                        ctx.strokeStyle = pl.color || '#38bdf8';
                        ctx.lineWidth = pl.width || 1.5;
                        if (pl.style === 'dashed') ctx.setLineDash([4, 3]);
                        ctx.beginPath();
                        let started = false;
                        for (let i = fromCf; i <= toCf; i++) {
                            const v = pl.values[i];
                            if (!Number.isFinite(v)) { started = false; continue; }
                            const x = ts.timeToCoordinate(candles[i].time);
                            const y = cs.priceToCoordinate(v);
                            if (x == null || y == null || x < 0 || x > rightEdge) { started = false; continue; }
                            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
                        }
                        ctx.stroke();
                        ctx.restore();
                    });
                }
            });
        } else if (state.splitMtfSeries && state._splitMtfHollowSeries === cs && state._splitMtfHollowApplied) {
            try {
                cs.applyOptions({ upColor: '#ef4444', downColor: '#3b82f6', borderVisible: false });
                state._splitMtfHollowApplied = false;
            } catch (e) {}
        }
    }

    function destroySplitMtfIndicatorsOnly() {
        if (state.splitMtfChart && Array.isArray(state.splitMtfExtraSeries)) {
            state.splitMtfExtraSeries.forEach(ser => {
                try { state.splitMtfChart.removeSeries(ser); } catch (e) {}
            });
        }
        state.splitMtfExtraSeries = [];
        state.splitMtfSma20Series = null;
        state.splitMtfSma60Series = null;
        state.splitMtfIctZones = [];
        state.splitMtfVrvp = null;
        state.splitMtfVcp = null;
        if (state.splitMtfSeries) {
            try { state.splitMtfSeries.setMarkers([]); } catch (e) {}
        }
        if (state.splitMtfRsiChart) {
            try { state.splitMtfRsiChart.remove(); } catch (e) {}
            state.splitMtfRsiChart = null;
        }
        state.splitMtfRsiSeries = null;
        state.splitMtfRsiDataMap = null;
        state.splitMtfRsiDefaultHdr = '';
        const rsiEl = document.getElementById('cs-split-mtf-rsi-chart');
        if (rsiEl) rsiEl.innerHTML = '';
        const rsiWrap = document.getElementById('cs-split-mtf-rsi-wrap');
        if (rsiWrap) rsiWrap.style.display = 'none';
    }

    function destroySplitMtfChart() {
        if (state._splitOverlayRaf) {
            cancelAnimationFrame(state._splitOverlayRaf);
            state._splitOverlayRaf = null;
        }
        destroySplitMtfIndicatorsOnly();
        if (state.splitMtfChart) {
            try { state.splitMtfChart.remove(); } catch (e) {}
            state.splitMtfChart = null;
        }
        state.splitMtfSeries = null;
        state.splitMtfCandles = [];
        state.splitMtfPriceLines = [];
        state._splitMtfHorizSig = '';
        const box = document.getElementById('cs-split-mtf-chart');
        if (box) box.innerHTML = '';
        const ov = document.getElementById('cs-split-mtf-overlay');
        if (ov) {
            const ctx = ov.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, ov.width, ov.height);
        }
    }

    function resizeSplitMtfChart() {
        if (!state.splitMtfEnabled || !state.splitMtfChart) return;
        const chartEl = document.getElementById('cs-split-mtf-chart');
        if (chartEl && chartEl.clientWidth >= 40 && chartEl.clientHeight >= 40) {
            try {
                state.splitMtfChart.applyOptions({
                    width: chartEl.clientWidth,
                    height: chartEl.clientHeight
                });
            } catch (e) {}
        }
        const rsiEl = document.getElementById('cs-split-mtf-rsi-chart');
        if (state.splitMtfRsiChart && rsiEl && rsiEl.clientWidth >= 40 && rsiEl.clientHeight >= 30) {
            try {
                let psW = 72;
                try {
                    const uw = state.splitMtfChart.priceScale('right').width();
                    if (Number.isFinite(uw) && uw >= 50) psW = Math.round(uw);
                } catch (e) {}
                state.splitMtfRsiChart.applyOptions({
                    width: rsiEl.clientWidth,
                    height: rsiEl.clientHeight,
                    rightPriceScale: { minimumWidth: psW }
                });
                const lr = state.splitMtfChart.timeScale().getVisibleLogicalRange();
                if (lr) state.splitMtfRsiChart.timeScale().setVisibleLogicalRange(lr);
            } catch (e) {}
        }
        scheduleSplitMtfOverlayRedraw();
    }

    function syncSplitMtfHorizontalLines() {
        if (!state.splitMtfSeries) return;
        const prefs = getSplitMtfPrefs();
        const horiz = (state.userDrawings || []).filter(d => d && d.type === 'horizontal' && Number(d.price) > 0);
        const refItems = [];
        if (prefs.refLines) {
            const acc = state.currentInvestorAccum || null;
            if (acc && acc.foreign && Number(acc.foreign.avgPrice) > 0) {
                refItems.push({ price: Number(acc.foreign.avgPrice), color: '#22d3ee', title: '외인평단' });
            }
            if (acc && acc.inst && Number(acc.inst.avgPrice) > 0) {
                refItems.push({ price: Number(acc.inst.avgPrice), color: '#c084fc', title: '기관평단' });
            }
            if (acc && acc.major && Number(acc.major.avgPrice) > 0) {
                refItems.push({ price: Number(acc.major.avgPrice), color: '#f59e0b', title: '메이저평단' });
            }
            const st = state.currentStock;
            if (st && st.code && typeof readMyPositionForCode === 'function') {
                const pos = readMyPositionForCode(st.code);
                if (pos && Number(pos.avgPrice) > 0) {
                    refItems.push({ price: Number(pos.avgPrice), color: '#10b981', title: '내 평단' });
                }
            }
            if (st && Number(st.stopPrice) > 0) {
                refItems.push({ price: Number(st.stopPrice), color: '#ef4444', title: '손절기준' });
            }
            if (st && Number(st.targetPrice) > 0) {
                refItems.push({ price: Number(st.targetPrice), color: '#34d399', title: '1차목표' });
            }
        }

        const sig = horiz.map(h => `H:${Number(h.price).toFixed(4)}:${h.color || ''}`).join('|')
            + '||' + refItems.map(r => `R:${r.title}:${r.price.toFixed(4)}`).join('|');
        if (sig === state._splitMtfHorizSig) return;
        state._splitMtfHorizSig = sig;
        (state.splitMtfPriceLines || []).forEach(pl => {
            try { state.splitMtfSeries.removePriceLine(pl); } catch (e) {}
        });
        state.splitMtfPriceLines = [];

        horiz.forEach(h => {
            try {
                state.splitMtfPriceLines.push(state.splitMtfSeries.createPriceLine({
                    price: Number(h.price),
                    color: h.color || '#38bdf8',
                    lineWidth: 1,
                    lineStyle: h.dashed === false ? LightweightCharts.LineStyle.Solid : LightweightCharts.LineStyle.Dashed,
                    axisLabelVisible: true,
                    title: '수평선'
                }));
            } catch (e) {}
        });
        refItems.forEach(r => {
            try {
                state.splitMtfPriceLines.push(state.splitMtfSeries.createPriceLine({
                    price: r.price,
                    color: r.color,
                    lineWidth: 1,
                    lineStyle: LightweightCharts.LineStyle.Dotted,
                    axisLabelVisible: true,
                    title: r.title
                }));
            } catch (e) {}
        });
    }

    function updateSplitMtfHeaderBadges() {
        const prefs = getSplitMtfPrefs();
        const cnt = countActiveSplitIndicators(prefs);
        const indBtn = document.getElementById('cs-split-mtf-ind-btn');
        if (indBtn) {
            indBtn.textContent = `📊 지표 (${cnt})`;
            indBtn.classList.toggle('active', cnt > 0);
        }
        const logBtn = document.getElementById('cs-split-mtf-log-btn');
        if (logBtn) logBtn.classList.toggle('active', !!prefs.logScale);
        const tfSel = document.getElementById('cs-split-mtf-tf-sel');
        if (tfSel && tfSel.value !== (prefs.tfMode || 'auto')) tfSel.value = prefs.tfMode || 'auto';

        const legEl = document.getElementById('cs-split-mtf-legend');
        if (legEl) {
            const pills = [];
            if (prefs.sma5) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#ec4899;">SMA5</span>');
            if (prefs.sma20) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#f59e0b;">SMA20</span>');
            if (prefs.sma60) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#10b981;">SMA60</span>');
            if (prefs.sma120) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#60a5fa;">SMA120</span>');
            if (prefs.ema20) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#38bdf8;">EMA20</span>');
            if (prefs.ema50) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#a78bfa;">EMA50</span>');
            if (prefs.ema200) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#f43f5e;">EMA200</span>');
            if (prefs.ictZones) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#34d399;">ICT구름대</span>');
            if (prefs.ictSignals) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#fbbf24;">ICT타점</span>');
            if (prefs.bb) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#60a5fa;">BB(20)</span>');
            if (prefs.supertrend) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#34d399;">SuperTrend</span>');
            if (prefs.vrvp) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#fbbf24;">VRVP</span>');
            if (prefs.autofib) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#22d3ee;">AutoFib</span>');
            if (prefs.avwap) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#f97316;">AVWAP</span>');
            if (prefs.nwKernel) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#c084fc;">NW커널</span>');
            if (prefs.alphaTrend) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#2dd4bf;">AlphaTrend</span>');
            if (prefs.vcp) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#67e8f9;">VCP</span>');
            if (prefs.kalman) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#10b981;">Kalman</span>');
            if (prefs.gaussian) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#22d3ee;">Gaussian4P</span>');
            if (prefs.donchian) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#38bdf8;">Donchian20</span>');
            if (prefs.td9) pills.push('<span class="cs-split-mtf-leg-pill" style="color:#facc15;">TD9</span>');
            legEl.innerHTML = pills.join('');
        }
    }

    function applySplitMtfIndicatorsOnCandles(higherCandles, isReplayUpdate = false) {
        if (!state.splitMtfChart || !state.splitMtfSeries) return;
        const ch = state.splitMtfChart;
        const cs = state.splitMtfSeries;
        const prefs = getSplitMtfPrefs();

        destroySplitMtfIndicatorsOnly();
        state.splitMtfExtraSeries = [];

        const addLine = (data, color, width = 1.4, lineStyle = LightweightCharts.LineStyle.Solid) => {
            if (!Array.isArray(data) || data.length < 2) return null;
            const s = ch.addLineSeries({ color, lineWidth: width, lineStyle, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
            s.setData(data);
            state.splitMtfExtraSeries.push(s);
            return s;
        };

        // Phase 1 #1: SMA / EMA sets
        if (prefs.sma5) addLine(computeSimpleSmaData(higherCandles, 5), '#ec4899', 1.2);
        if (prefs.sma20) state.splitMtfSma20Series = addLine(computeSimpleSmaData(higherCandles, 20), '#f59e0b', 1.5);
        if (prefs.sma60) state.splitMtfSma60Series = addLine(computeSimpleSmaData(higherCandles, 60), '#10b981', 1.5);
        if (prefs.sma120) addLine(computeSimpleSmaData(higherCandles, 120), '#60a5fa', 1.3);
        if (prefs.ema20) addLine(computeSplitEmaData(higherCandles, 20), '#38bdf8', 1.3, LightweightCharts.LineStyle.Dashed);
        if (prefs.ema50) addLine(computeSplitEmaData(higherCandles, 50), '#a78bfa', 1.3, LightweightCharts.LineStyle.Dashed);
        if (prefs.ema200) addLine(computeSplitEmaData(higherCandles, 200), '#f43f5e', 1.4, LightweightCharts.LineStyle.Dashed);

        // Phase 1 #2: Higher-TF ICT Zones
        if (prefs.ictZones && typeof calculateICTConcepts === 'function') {
            try {
                state.splitMtfIctZones = calculateICTConcepts(higherCandles, !!state.strictMode) || [];
            } catch (e) { state.splitMtfIctZones = []; }
        }

        // Phase 1 #3: Higher-TF ICT Signal Markers
        if (prefs.ictSignals && typeof calculateICTSignals === 'function') {
            try {
                const sigs = calculateICTSignals(higherCandles) || [];
                const markers = sigs.slice(-24).map(s => ({
                    time: s.time,
                    position: s.type === 'Buy' ? 'belowBar' : 'aboveBar',
                    color: s.type === 'Buy' ? '#10b981' : '#ef4444',
                    shape: s.type === 'Buy' ? 'arrowUp' : 'arrowDown',
                    text: s.type === 'Buy' ? 'Buy' : 'Sell'
                }));
                cs.setMarkers(markers);
            } catch (e) {}
        }

        // Phase 1 #4: Bollinger Bands (20, 2σ)
        if (prefs.bb) {
            const bb = computeSplitBollinger(higherCandles, 20, 2);
            addLine(bb.upper, 'rgba(96, 165, 250, 0.8)', 1.2);
            addLine(bb.mid, 'rgba(148, 163, 184, 0.7)', 1.0, LightweightCharts.LineStyle.Dashed);
            addLine(bb.lower, 'rgba(96, 165, 250, 0.8)', 1.2);
        }

        // Phase 1 #5: SuperTrend (10, 3.0)
        if (prefs.supertrend) {
            const st = computeSplitSuperTrend(higherCandles, 10, 3.0);
            addLine(st.upPts, '#10b981', 1.8);
            addLine(st.dnPts, '#ef4444', 1.8);
        }

        // Phase 1 #6: Higher-TF VRVP
        if (prefs.vrvp && typeof calculateUsVolumeProfile === 'function') {
            try {
                const lastClose = Number(higherCandles[higherCandles.length - 1].close || 0);
                state.splitMtfVrvp = calculateUsVolumeProfile(higherCandles, lastClose);
            } catch (e) { state.splitMtfVrvp = null; }
        }

        // Phase 2: Volume Histogram Overlay (bottom 16%)
        if (prefs.volume) {
            try {
                const vSer = ch.addHistogramSeries({
                    priceFormat: { type: 'volume' },
                    priceScaleId: 'split_vol',
                    lastValueVisible: false,
                    priceLineVisible: false
                });
                ch.priceScale('split_vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
                vSer.setData(higherCandles.map(c => ({
                    time: c.time,
                    value: Number(c.volume) || 0,
                    color: (Number(c.close) >= Number(c.open)) ? 'rgba(239, 68, 68, 0.35)' : 'rgba(59, 130, 246, 0.35)'
                })));
                state.splitMtfExtraSeries.push(vSer);
            } catch (e) {}
        }

        // Phase 3 #1: Higher-TF Anchored VWAP (Swing Low & Swing High)
        if (prefs.avwap) {
            const av = computeSplitAnchoredVwap(higherCandles);
            addLine(av.lowPts, '#f97316', 1.6);
            addLine(av.highPts, '#fb7185', 1.3, LightweightCharts.LineStyle.Dashed);
        }

        // Phase 3 #2: Higher-TF Causal Nadaraya-Watson Kernel Envelope
        if (prefs.nwKernel) {
            const nw = computeSplitNwKernel(higherCandles, 8, 8, 2.5);
            addLine(nw.upper, 'rgba(192, 132, 252, 0.85)', 1.2, LightweightCharts.LineStyle.Dashed);
            addLine(nw.mid, '#c084fc', 1.5);
            addLine(nw.lower, 'rgba(192, 132, 252, 0.85)', 1.2, LightweightCharts.LineStyle.Dashed);
        }

        // Phase 3 #3: Higher-TF AlphaTrend
        if (prefs.alphaTrend) {
            const at = computeSplitAlphaTrend(higherCandles, 1.0, 14);
            addLine(at.upPts, '#2dd4bf', 1.8);
            addLine(at.dnPts, '#f43f5e', 1.8);
        }

        // Phase 3 #4: Higher-TF VCP Base
        if (prefs.vcp) {
            state.splitMtfVcp = detectSplitVcpBase(higherCandles);
        }

        // Phase 4 (Quant Lab V2): Higher-TF Kalman, Gaussian 4-Pole, Donchian 20, TD9 markers
        if (window.ChartQuantLabV2) {
            if (prefs.kalman && typeof window.ChartQuantLabV2.computeSplitKalmanLine === 'function') {
                addLine(window.ChartQuantLabV2.computeSplitKalmanLine(higherCandles), '#10b981', 1.8);
            }
            if (prefs.gaussian && typeof window.ChartQuantLabV2.computeSplitGaussianBands === 'function') {
                const gb = window.ChartQuantLabV2.computeSplitGaussianBands(higherCandles);
                if (gb) {
                    addLine(gb.mid, '#22d3ee', 1.6);
                    addLine(gb.upper, 'rgba(16,185,129,0.7)', 1.1, LightweightCharts.LineStyle.Dashed);
                    addLine(gb.lower, 'rgba(239,68,68,0.7)', 1.1, LightweightCharts.LineStyle.Dashed);
                }
            }
            if (prefs.donchian && typeof window.ChartQuantLabV2.computeSplitDonchianBands === 'function') {
                const db = window.ChartQuantLabV2.computeSplitDonchianBands(higherCandles);
                if (db) {
                    addLine(db.upper, '#38bdf8', 1.3);
                    addLine(db.lower, 'rgba(56,189,248,0.55)', 1.1, LightweightCharts.LineStyle.Dashed);
                }
            }
            if (prefs.td9 && typeof window.ChartQuantLabV2.computeSplitTDMarkers === 'function') {
                const tdMk = window.ChartQuantLabV2.computeSplitTDMarkers(higherCandles);
                if (tdMk && tdMk.length) {
                    try {
                        const existing = (typeof cs.markers === 'function' ? cs.markers() : []) || [];
                        const merged = existing.concat(tdMk).sort((a, b) => String(a.time).localeCompare(String(b.time)));
                        cs.setMarkers(merged);
                    } catch (e) {}
                }
            }
        }

        // Phase 2: Collapsible Mini Wilder RSI(14) Sub-Chart (v121: 1:1 Whitespace Alignment, 3-Way Crosshair Sync, 70/50/30 Axes, Resize)
        const rsiWrap = document.getElementById('cs-split-mtf-rsi-wrap');
        const rsiEl = document.getElementById('cs-split-mtf-rsi-chart');
        const rsiHdr = document.getElementById('cs-split-mtf-rsi-hdr');
        if (prefs.rsi && rsiWrap && rsiEl && typeof computeHTSRSI === 'function') {
            const rsiRes = computeHTSRSI(higherCandles, 14);
            const rsiPts = [];
            const ma9Pts = [];
            const rsiMap = new Map();
            let validRsiCount = 0;
            if (rsiRes && Array.isArray(rsiRes.rsiList)) {
                for (let ri = 0; ri < higherCandles.length; ri++) {
                    const tVal = higherCandles[ri].time;
                    const rv = rsiRes.rsiList[ri];
                    const mv = rsiRes.maList && rsiRes.maList[ri];
                    const hasRsi = rv != null && Number.isFinite(Number(rv));
                    const hasMa = mv != null && Number.isFinite(Number(mv));
                    if (hasRsi) {
                        const rNum = Number(Number(rv).toFixed(2));
                        const mNum = hasMa ? Number(Number(mv).toFixed(2)) : null;
                        rsiPts.push({ time: tVal, value: rNum });
                        validRsiCount++;
                        const dKey = timeToDayStr(tVal);
                        const rec = { time: tVal, rsi: rNum, sig: mNum, dayStr: dKey };
                        rsiMap.set(String(tVal), rec);
                        if (dKey) rsiMap.set(dKey, rec);
                    } else {
                        // Official LightweightCharts whitespace object so logical indices match upper chart 1:1!
                        rsiPts.push({ time: tVal });
                    }
                    if (hasMa) {
                        ma9Pts.push({ time: tVal, value: Number(Number(mv).toFixed(2)) });
                    } else {
                        ma9Pts.push({ time: tVal });
                    }
                }
            }
            if (validRsiCount >= 2) {
                const targetRsiH = Math.max(100, Math.min(260, Number(prefs.rsiHeight) || 150));
                rsiWrap.style.display = 'flex';
                rsiWrap.style.height = `${targetRsiH}px`;
                bindSplitRsiResizeControls();
                syncSplitRsiSizeButtons(targetRsiH);

                const latestRsi = rsiRes.latestRSI != null ? Number(rsiRes.latestRSI) : null;
                const latestMa9 = rsiRes.latestMA9 != null ? Number(rsiRes.latestMA9) : null;
                const stLbl = latestRsi != null ? (latestRsi >= 70 ? '과매수' : (latestRsi <= 30 ? '과매도' : '중립')) : '';
                const defaultHdrTxt = `Wilder RSI(14): ${latestRsi != null ? latestRsi.toFixed(1) : '-'}${latestMa9 != null ? ` · Sig(9): ${latestMa9.toFixed(1)}` : ''}${stLbl ? ` (${stLbl})` : ''}`;
                state.splitMtfRsiDefaultHdr = defaultHdrTxt;
                if (rsiHdr) rsiHdr.textContent = defaultHdrTxt;

                const tOpts = getLightweightChartThemeOpts();
                let upperPsW = 72;
                try {
                    const uw = ch.priceScale('right').width();
                    if (Number.isFinite(uw) && uw >= 50) upperPsW = Math.round(uw);
                } catch (e) {}
                const chartH = Math.max(70, rsiEl.clientHeight || (targetRsiH - 30));
                const rCh = LightweightCharts.createChart(rsiEl, {
                    width: Math.max(180, rsiEl.clientWidth || 300),
                    height: chartH,
                    layout: tOpts.layout,
                    grid: tOpts.grid,
                    rightPriceScale: {
                        borderColor: tOpts.rightPriceScale.borderColor,
                        autoScale: true,
                        minimumWidth: upperPsW,
                        scaleMargins: { top: 0.16, bottom: 0.16 }
                    },
                    timeScale: {
                        visible: false,
                        borderColor: tOpts.timeScale.borderColor,
                        timeVisible: false
                    },
                    crosshair: { mode: LightweightCharts.CrosshairMode.Normal }
                });
                const rSer = rCh.addLineSeries({
                    color: '#a78bfa',
                    lineWidth: 1.75,
                    priceLineVisible: false,
                    lastValueVisible: true,
                    autoscaleInfoProvider: () => ({ priceRange: { minValue: 5, maxValue: 95 } })
                });
                rSer.setData(rsiPts);
                if (ma9Pts.some(pt => pt.value !== undefined)) {
                    const mSer = rCh.addLineSeries({ color: '#f59e0b', lineWidth: 1.15, priceLineVisible: false, lastValueVisible: false });
                    mSer.setData(ma9Pts);
                }
                rSer.createPriceLine({ price: 70, color: 'rgba(239, 68, 68, 0.58)', lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                rSer.createPriceLine({ price: 50, color: 'rgba(148, 163, 184, 0.36)', lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dotted, axisLabelVisible: false, title: '' });
                rSer.createPriceLine({ price: 30, color: 'rgba(16, 185, 129, 0.58)', lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: '' });
                try {
                    const lr = ch.timeScale().getVisibleLogicalRange();
                    if (lr) rCh.timeScale().setVisibleLogicalRange(lr);
                    else rCh.timeScale().fitContent();
                } catch (e) {}

                // Bidirectional Logical Range sync (RSI pan/zoom -> upper Split MTF chart)
                rCh.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
                    if (state._syncingSplitRange || !lr || !state.splitMtfChart) return;
                    state._syncingSplitRange = true;
                    try {
                        state.splitMtfChart.timeScale().setVisibleLogicalRange(lr);
                        scheduleSplitMtfOverlayRedraw();
                    } catch (e) {} finally {
                        state._syncingSplitRange = false;
                    }
                });

                // Reverse Crosshair sync (RSI hover -> update RSI header + upper Split MTF chart + left Main chart)
                rCh.subscribeCrosshairMove((param) => {
                    if (state._syncingSplitRsiXhair) return;
                    const t = (param && param.time != null) ? param.time : null;
                    updateSplitRsiHeaderReadout(t);
                    state._syncingSplitRsiXhair = true;
                    try {
                        if (state.splitMtfChart && state.splitMtfSeries) {
                            if (t == null) {
                                if (typeof state.splitMtfChart.clearCrosshairPosition === 'function') state.splitMtfChart.clearCrosshairPosition();
                            } else {
                                const targetDay = timeToDayStr(t);
                                let cMatch = null;
                                for (let ci = state.splitMtfCandles.length - 1; ci >= 0; ci--) {
                                    if (String(state.splitMtfCandles[ci].time) === String(t) || timeToDayStr(state.splitMtfCandles[ci].time) <= targetDay) {
                                        cMatch = state.splitMtfCandles[ci];
                                        break;
                                    }
                                }
                                if (cMatch && typeof state.splitMtfChart.setCrosshairPosition === 'function') {
                                    state.splitMtfChart.setCrosshairPosition(cMatch.close, cMatch.time, state.splitMtfSeries);
                                }
                            }
                        }
                        if (!state._syncingSplitXhair) {
                            syncCrosshairToMainFromSplit(t);
                        }
                    } catch (e) {} finally {
                        state._syncingSplitRsiXhair = false;
                    }
                });

                state.splitMtfRsiChart = rCh;
                state.splitMtfRsiSeries = rSer;
                state.splitMtfRsiDataMap = rsiMap;
            }
        }

        // Log scale option
        try {
            ch.priceScale('right').applyOptions({
                mode: prefs.logScale ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal
            });
        } catch (e) {}

        // Price lines (drawings + foreign/inst/position refs)
        state._splitMtfHorizSig = '';
        syncSplitMtfHorizontalLines();
        updateSplitMtfHeaderBadges();
        if (!isReplayUpdate) resizeSplitMtfChart();
        scheduleSplitMtfOverlayRedraw();
    }

    function renderSplitMtfIndicatorPopover() {
        const pop = document.getElementById('cs-split-mtf-ind-pop');
        if (!pop) return;
        const p = getSplitMtfPrefs();
        const chk = (key, label) => `<label class="cs-split-pop-chk"><input type="checkbox" data-split-ind="${key}" ${p[key] ? 'checked' : ''}><span>${label}</span></label>`;
        pop.innerHTML = `
            <div class="cs-split-pop-sec">
                <div class="cs-split-pop-title">📈 Phase 1 · 핵심 상위봉 지표 (8종)</div>
                <div class="cs-split-pop-grid">
                    ${chk('sma5', 'SMA 5')}
                    ${chk('sma20', 'SMA 20')}
                    ${chk('sma60', 'SMA 60')}
                    ${chk('sma120', 'SMA 120')}
                    ${chk('ema20', 'EMA 20')}
                    ${chk('ema50', 'EMA 50')}
                    ${chk('ema200', 'EMA 200')}
                    ${chk('ictZones', 'ICT·SMC 구름대')}
                    ${chk('ictSignals', 'ICT 타점 마커')}
                    ${chk('bb', '볼린저밴드(20)')}
                    ${chk('supertrend', '슈퍼트렌드')}
                    ${chk('vrvp', 'VRVP 매물대')}
                    ${chk('autofib', '자동 피보나치')}
                    ${chk('refLines', '평단·포지션선')}
                </div>
            </div>
            <div class="cs-split-pop-sec">
                <div class="cs-split-pop-title">📊 Phase 2 · 서브 지표 &amp; 보조창</div>
                <div class="cs-split-pop-grid">
                    ${chk('volume', '거래량 히스토그램')}
                    ${chk('rsi', 'Wilder RSI(14) 창')}
                </div>
            </div>
            <div class="cs-split-pop-sec">
                <div class="cs-split-pop-title">⚡ Phase 3 · 퀀트 랩 고급 엔진 (4종)</div>
                <div class="cs-split-pop-grid">
                    ${chk('avwap', '앵커드 VWAP')}
                    ${chk('nwKernel', 'NW 커널 밴드')}
                    ${chk('alphaTrend', 'AlphaTrend')}
                    ${chk('vcp', 'VCP 수축 베이스')}
                </div>
            </div>
            <div class="cs-split-pop-sec">
                <div class="cs-split-pop-title">🛰️ Phase 4 · Quant Lab V2 신규 (4종)</div>
                <div class="cs-split-pop-grid">
                    ${chk('kalman', '칼만 필터')}
                    ${chk('gaussian', '가우시안 4극')}
                    ${chk('donchian', '돈치안 20')}
                    ${chk('td9', 'TD 시퀀셜 9')}
                </div>
            </div>
            <div class="cs-split-pop-sec">
                <div class="cs-split-pop-title">🧩 커스텀 수식 스튜디오 (선택 동기화)</div>
                <div class="cs-split-pop-grid">
                    ${chk('customFormulas', '커스텀 오버레이·캔들색칠 동기화')}
                </div>
            </div>
            <div class="cs-split-pop-actions">
                <button type="button" class="cs-split-pop-act-btn" id="cs-split-sync-main-btn" title="좌측 메인 차트에서 켠 주요 지표를 2분할 차트에 동기화">🔗 메인 주요지표 따라가기</button>
                <button type="button" class="cs-split-pop-act-btn is-reset" id="cs-split-reset-ind-btn">초기화</button>
            </div>
        `;
        pop.querySelectorAll('input[data-split-ind]').forEach(el => {
            el.addEventListener('change', () => {
                const k = el.getAttribute('data-split-ind');
                const prefs = getSplitMtfPrefs();
                prefs[k] = !!el.checked;
                saveSplitMtfPrefs(prefs);
                if (state.splitMtfCandles && state.splitMtfCandles.length >= 3) {
                    applySplitMtfIndicatorsOnCandles(state.splitMtfCandles, false);
                }
            });
        });
        const syncBtn = pop.querySelector('#cs-split-sync-main-btn');
        if (syncBtn) {
            syncBtn.addEventListener('click', () => {
                const prefs = getSplitMtfPrefs();
                const qlSt = (window.ChartQuantLab && typeof window.ChartQuantLab.getState === 'function')
                    ? window.ChartQuantLab.getState()
                    : {};
                prefs.ictZones = !!state.showICTZones;
                prefs.ictSignals = !!state.showICTSignals;
                prefs.rsi = !!state.showRSI;
                prefs.vrvp = !!state.showVrvp;
                prefs.logScale = !!state.logScale;
                prefs.vcp = !!qlSt.showVcp;
                prefs.avwap = !!qlSt.showAvwap;
                prefs.nwKernel = !!qlSt.showNw;
                prefs.alphaTrend = !!qlSt.showAtrend;
                prefs.supertrend = !!qlSt.showTop5;
                prefs.bb = !!qlSt.showClassic;
                prefs.autofib = !!qlSt.showAutoFib;
                const v2Active = new Set((window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function') ? window.ChartQuantLabV2.getActiveKeys() : []);
                prefs.kalman = v2Active.has('kalman');
                prefs.gaussian = v2Active.has('gaussian');
                prefs.donchian = v2Active.has('turtle');
                prefs.td9 = v2Active.has('tdseq');
                saveSplitMtfPrefs(prefs);
                renderSplitMtfIndicatorPopover();
                if (state.splitMtfCandles && state.splitMtfCandles.length >= 3) {
                    applySplitMtfIndicatorsOnCandles(state.splitMtfCandles, false);
                }
                showScannerToast('🔗 좌측 메인 차트의 활성 지표를 2분할 상위봉 차트에 동기화했습니다.');
            });
        }
        const resetBtn = pop.querySelector('#cs-split-reset-ind-btn');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                const keepTf = getSplitMtfPrefs().tfMode || 'auto';
                const keepPct = getSplitMtfPrefs().mainPct || 62;
                state.splitMtfPrefs = { ...DEFAULT_SPLIT_MTF_PREFS, tfMode: keepTf, mainPct: keepPct };
                saveSplitMtfPrefs(state.splitMtfPrefs);
                renderSplitMtfIndicatorPopover();
                if (state.splitMtfCandles && state.splitMtfCandles.length >= 3) {
                    applySplitMtfIndicatorsOnCandles(state.splitMtfCandles, false);
                }
            });
        }
    }

    function bindSplitMtfControls(container) {
        const tfSel = container.querySelector('#cs-split-mtf-tf-sel');
        if (tfSel) {
            tfSel.value = getSplitMtfPrefs().tfMode || 'auto';
            tfSel.addEventListener('change', () => {
                const prefs = getSplitMtfPrefs();
                prefs.tfMode = tfSel.value || 'auto';
                saveSplitMtfPrefs(prefs);
                if (state.splitMtfEnabled) renderSplitMtfChart();
            });
        }
        const indBtn = container.querySelector('#cs-split-mtf-ind-btn');
        const indPop = container.querySelector('#cs-split-mtf-ind-pop');
        if (indBtn && indPop) {
            indBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = indPop.style.display !== 'none';
                if (isOpen) {
                    indPop.style.display = 'none';
                    indBtn.setAttribute('aria-expanded', 'false');
                } else {
                    renderSplitMtfIndicatorPopover();
                    indPop.style.display = 'block';
                    indBtn.setAttribute('aria-expanded', 'true');
                }
            });
            indPop.addEventListener('click', (e) => e.stopPropagation());
            if (!window._csSplitPopDocCloseBound) {
                window._csSplitPopDocCloseBound = true;
                document.addEventListener('click', () => {
                    const pEl = document.getElementById('cs-split-mtf-ind-pop');
                    const bEl = document.getElementById('cs-split-mtf-ind-btn');
                    if (pEl && pEl.style.display !== 'none') {
                        pEl.style.display = 'none';
                        if (bEl) bEl.setAttribute('aria-expanded', 'false');
                    }
                });
            }
        }
        const logBtn = container.querySelector('#cs-split-mtf-log-btn');
        if (logBtn) {
            logBtn.addEventListener('click', () => {
                const prefs = getSplitMtfPrefs();
                prefs.logScale = !prefs.logScale;
                saveSplitMtfPrefs(prefs);
                if (state.splitMtfChart) {
                    try {
                        state.splitMtfChart.priceScale('right').applyOptions({
                            mode: prefs.logScale ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal
                        });
                    } catch (e) {}
                }
                updateSplitMtfHeaderBadges();
                scheduleSplitMtfOverlayRedraw();
            });
        }
        const resizer = container.querySelector('#cs-split-mtf-resizer');
        if (resizer) {
            resizer.addEventListener('dblclick', () => {
                applySplitWidthPct(62);
                saveSplitMtfPrefs(getSplitMtfPrefs());
                if (typeof window._csChartResizeHandler === 'function') window._csChartResizeHandler();
                resizeSplitMtfChart();
            });
            resizer.addEventListener('mousedown', (e) => {
                const wrap = document.getElementById('cs-chart-wrapper');
                if (!wrap || !state.splitMtfEnabled) return;
                e.preventDefault();
                resizer.classList.add('is-dragging');
                const onMove = (mv) => {
                    const rect = wrap.getBoundingClientRect();
                    if (rect.width < 300) return;
                    const pct = ((mv.clientX - rect.left) / rect.width) * 100;
                    applySplitWidthPct(pct);
                    if (typeof window._csChartResizeHandler === 'function') window._csChartResizeHandler();
                    resizeSplitMtfChart();
                };
                const onUp = () => {
                    resizer.classList.remove('is-dragging');
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    saveSplitMtfPrefs(getSplitMtfPrefs());
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        }
    }

    function timeToDayStr(t, isOv) {
        const useUs = typeof isOv === 'boolean'
            ? isOv
            : !!(state.currentStock && isUsStockSafe(state.currentStock));
        if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = t > 1e12 ? t : t * 1000;
            if (useUs && _csNyDateFmt) {
                try {
                    const nyStr = _csNyDateFmt.format(new Date(ms));
                    if (/^\d{4}-\d{2}-\d{2}$/.test(nyStr)) return nyStr;
                } catch (e) {}
            }
            return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
        }
        if (t && typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t || '').slice(0, 10);
    }

    function syncSplitRsiSizeButtons(hPx) {
        const wrap = document.getElementById('cs-split-mtf-rsi-wrap');
        if (!wrap) return;
        wrap.querySelectorAll('[data-split-rsi-h]').forEach(btn => {
            const sz = Number(btn.getAttribute('data-split-rsi-h'));
            btn.classList.toggle('active',
                (sz === 110 && hPx <= 125) ||
                (sz === 150 && hPx > 125 && hPx <= 180) ||
                (sz === 210 && hPx > 180)
            );
        });
    }

    function applySplitRsiHeight(hPx, save = true) {
        const h = Math.max(100, Math.min(260, Math.round(Number(hPx) || 150)));
        const wrap = document.getElementById('cs-split-mtf-rsi-wrap');
        if (wrap) wrap.style.height = `${h}px`;
        syncSplitRsiSizeButtons(h);
        if (save) saveSplitMtfPrefs({ rsiHeight: h });
        requestAnimationFrame(() => resizeSplitMtfChart());
    }

    function bindSplitRsiResizeControls() {
        const wrap = document.getElementById('cs-split-mtf-rsi-wrap');
        if (!wrap || wrap.dataset.rsiCtrlBound === '1') return;
        wrap.dataset.rsiCtrlBound = '1';
        wrap.querySelectorAll('[data-split-rsi-h]').forEach(btn => {
            btn.addEventListener('click', () => {
                const sz = Number(btn.getAttribute('data-split-rsi-h'));
                if (Number.isFinite(sz)) applySplitRsiHeight(sz, true);
            });
        });
        const resizer = document.getElementById('cs-split-mtf-rsi-resizer');
        if (resizer) {
            resizer.addEventListener('pointerdown', (ev) => {
                ev.preventDefault();
                const startY = ev.clientY;
                const startH = wrap.getBoundingClientRect().height || 150;
                resizer.classList.add('dragging');
                let curH = Math.round(startH);
                const onMove = (me) => {
                    curH = Math.max(100, Math.min(260, Math.round(startH + (startY - me.clientY))));
                    applySplitRsiHeight(curH, false);
                };
                const onUp = () => {
                    resizer.classList.remove('dragging');
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    applySplitRsiHeight(curH, true);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
            });
        }
    }

    function findSplitRsiRecord(targetTime) {
        const map = state.splitMtfRsiDataMap;
        if (!map || !map.size || targetTime == null) return null;
        if (map.has(String(targetTime))) return map.get(String(targetTime));
        const targetDay = timeToDayStr(targetTime);
        if (targetDay && map.has(targetDay)) return map.get(targetDay);
        if (targetDay && Array.isArray(state.splitMtfCandles)) {
            for (let i = state.splitMtfCandles.length - 1; i >= 0; i--) {
                const d = timeToDayStr(state.splitMtfCandles[i].time);
                if (d && d <= targetDay && map.has(d)) return map.get(d);
            }
        }
        return null;
    }

    function updateSplitRsiHeaderReadout(targetTime) {
        const rsiHdr = document.getElementById('cs-split-mtf-rsi-hdr');
        if (!rsiHdr) return;
        if (targetTime == null) {
            if (state.splitMtfRsiDefaultHdr) rsiHdr.textContent = state.splitMtfRsiDefaultHdr;
            return;
        }
        const rec = findSplitRsiRecord(targetTime);
        if (!rec) {
            if (state.splitMtfRsiDefaultHdr) rsiHdr.textContent = state.splitMtfRsiDefaultHdr;
            return;
        }
        const stLbl = rec.rsi >= 70 ? '과매수' : (rec.rsi <= 30 ? '과매도' : '중립');
        const sigTxt = rec.sig != null ? ` · Sig(9): ${rec.sig.toFixed(1)}` : '';
        rsiHdr.textContent = `${rec.dayStr} · Wilder RSI(14): ${rec.rsi.toFixed(1)}${sigTxt} (${stLbl})`;
    }

    function syncSplitRsiCrosshair(targetTime) {
        if (!state.splitMtfRsiChart || !state.splitMtfRsiSeries || state._syncingSplitRsiXhair) return;
        state._syncingSplitRsiXhair = true;
        try {
            if (targetTime == null) {
                if (typeof state.splitMtfRsiChart.clearCrosshairPosition === 'function') {
                    state.splitMtfRsiChart.clearCrosshairPosition();
                }
                updateSplitRsiHeaderReadout(null);
            } else {
                const rec = findSplitRsiRecord(targetTime);
                if (rec && typeof state.splitMtfRsiChart.setCrosshairPosition === 'function') {
                    state.splitMtfRsiChart.setCrosshairPosition(rec.rsi, rec.time, state.splitMtfRsiSeries);
                }
                updateSplitRsiHeaderReadout(rec ? rec.time : null);
            }
        } catch (e) {} finally {
            state._syncingSplitRsiXhair = false;
        }
    }

    function syncCrosshairToSplit(mainTime) {
        if (!state.splitMtfChart || !state.splitMtfSeries || !state.splitMtfCandles.length) return;
        state._syncingSplitXhair = true;
        try {
            if (mainTime == null) {
                if (typeof state.splitMtfChart.clearCrosshairPosition === 'function') state.splitMtfChart.clearCrosshairPosition();
                syncSplitRsiCrosshair(null);
            } else {
                const targetDay = timeToDayStr(mainTime);
                let match = null;
                for (let i = state.splitMtfCandles.length - 1; i >= 0; i--) {
                    if (timeToDayStr(state.splitMtfCandles[i].time) <= targetDay) {
                        match = state.splitMtfCandles[i];
                        break;
                    }
                }
                if (match && typeof state.splitMtfChart.setCrosshairPosition === 'function') {
                    state.splitMtfChart.setCrosshairPosition(match.close, match.time, state.splitMtfSeries);
                }
                syncSplitRsiCrosshair(match ? match.time : null);
            }
        } catch (e) {} finally {
            state._syncingSplitXhair = false;
        }
    }
    const syncCrosshairToSplitMtf = syncCrosshairToSplit;

    function syncCrosshairToMainFromSplit(splitTime) {
        if (!state.chartInstance || !state.candlestickSeries || !state.currentCandles.length) return;
        state._syncingSplitXhair = true;
        try {
            if (splitTime == null) {
                if (typeof state.chartInstance.clearCrosshairPosition === 'function') state.chartInstance.clearCrosshairPosition();
            } else {
                const targetDay = timeToDayStr(splitTime);
                let match = null;
                for (let i = state.currentCandles.length - 1; i >= 0; i--) {
                    if (timeToDayStr(state.currentCandles[i].time) <= targetDay) {
                        match = state.currentCandles[i];
                        break;
                    }
                }
                if (match && typeof state.chartInstance.setCrosshairPosition === 'function') {
                    state.chartInstance.setCrosshairPosition(match.close, match.time, state.candlestickSeries);
                }
            }
        } catch (e) {} finally {
            state._syncingSplitXhair = false;
        }
    }

    function renderSplitMtfChart() {
        destroySplitMtfChart();
        if (!state.splitMtfEnabled) return;
        const pane = document.getElementById('cs-split-mtf-pane');
        const chartEl = document.getElementById('cs-split-mtf-chart');
        const titleEl = document.getElementById('cs-split-mtf-title');
        if (!pane || !chartEl || !state.currentCandles || state.currentCandles.length < 5) return;

        const prefs = getSplitMtfPrefs();
        applySplitWidthPct(prefs.mainPct);
        const resolved = resolveSplitMtfCandles(state.currentCandles, false);
        const higherCandles = resolved.candles;

        if (titleEl) titleEl.textContent = `${resolved.titleBase} (${higherCandles.length}봉)`;
        if (higherCandles.length < 3) {
            chartEl.innerHTML = '<div style="padding:24px; text-align:center; color:#94a3b8; font-size:12px;">상위봉 집계에 필요한 캔들이 부족합니다.</div>';
            updateSplitMtfHeaderBadges();
            return;
        }

        state.splitMtfCandles = higherCandles;
        const themeOpts = getLightweightChartThemeOpts();
        const ch = LightweightCharts.createChart(chartEl, {
            width: Math.max(200, chartEl.clientWidth || 340),
            height: Math.max(180, chartEl.clientHeight || 480),
            layout: themeOpts.layout,
            grid: themeOpts.grid,
            crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
            rightPriceScale: {
                borderColor: themeOpts.rightPriceScale.borderColor,
                mode: prefs.logScale ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal
            },
            timeScale: { borderColor: themeOpts.timeScale.borderColor, timeVisible: false }
        });
        const cs = ch.addCandlestickSeries({
            upColor: '#ef4444',
            downColor: '#3b82f6',
            borderVisible: false,
            wickUpColor: '#ef4444',
            wickDownColor: '#3b82f6'
        });
        cs.setData(higherCandles);

        ch.timeScale().fitContent();
        state.splitMtfChart = ch;
        state.splitMtfSeries = cs;

        applySplitMtfIndicatorsOnCandles(higherCandles, false);

        if (state.replayMode && Array.isArray(state.currentCandles) && state.currentCandles.length >= 2) {
            syncSplitMtfForReplaySlice(state.currentCandles);
        }

        ch.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
            scheduleSplitMtfOverlayRedraw();
            if (state.splitMtfRsiChart && lr && !state._syncingSplitRange) {
                state._syncingSplitRange = true;
                try { state.splitMtfRsiChart.timeScale().setVisibleLogicalRange(lr); } catch (e) {} finally {
                    state._syncingSplitRange = false;
                }
            }
        });

        ch.subscribeCrosshairMove((param) => {
            const t = (param && param.time != null) ? param.time : null;
            syncSplitRsiCrosshair(t);
            if (!state._syncingSplitXhair) {
                syncCrosshairToMainFromSplit(t);
            }
        });
    }

    function toggleSplitMtfView(force) {
        if (window.innerWidth <= 768 && force !== false) {
            showScannerToast('2분할 MTF 보기는 데스크톱(>768px) 화면에서 지원됩니다.');
            return false;
        }
        const next = typeof force === 'boolean' ? force : !state.splitMtfEnabled;
        state.splitMtfEnabled = next;
        const wrap = document.getElementById('cs-chart-wrapper');
        const pane = document.getElementById('cs-split-mtf-pane');
        const btn = document.getElementById('cs-btn-split-mtf');
        if (wrap) {
            wrap.classList.toggle('cs-split-active', next);
            if (next) applySplitWidthPct(getSplitMtfPrefs().mainPct);
        }
        if (pane) pane.style.display = next ? 'flex' : 'none';
        if (btn) btn.classList.toggle('active', next);

        if (next) {
            requestAnimationFrame(() => {
                if (typeof window._csChartResizeHandler === 'function') window._csChartResizeHandler();
                renderSplitMtfChart();
            });
        } else {
            const pop = document.getElementById('cs-split-mtf-ind-pop');
            if (pop) pop.style.display = 'none';
            destroySplitMtfChart();
            requestAnimationFrame(() => {
                if (typeof window._csChartResizeHandler === 'function') window._csChartResizeHandler();
            });
        }
        return next;
    }

    // =========================================================================
    // [U1 #4] 1-Click Trade Journal Saver (📓 일지 저장) & Alt+A Quick Alert
    // =========================================================================
    function captureCompactChartThumb() {
        try {
            const box = document.getElementById('cs-chart-canvas-box');
            if (!box) return '';
            const canvases = Array.from(box.querySelectorAll('canvas'));
            if (!canvases.length) return '';
            const srcW = box.clientWidth || 640;
            const srcH = box.clientHeight || 380;
            const targetW = Math.min(480, Math.max(240, srcW));
            const targetH = Math.max(140, Math.round((srcH / Math.max(1, srcW)) * targetW));
            const out = document.createElement('canvas');
            out.width = targetW;
            out.height = targetH;
            const octx = out.getContext('2d');
            const isLight = document.body && document.body.classList.contains('light-theme');
            octx.fillStyle = isLight ? '#ffffff' : '#0b0f19';
            octx.fillRect(0, 0, targetW, targetH);
            const boxRect = box.getBoundingClientRect();
            const sx = targetW / Math.max(1, boxRect.width);
            const sy = targetH / Math.max(1, boxRect.height);
            canvases.forEach(cv => {
                if (!cv.width || !cv.height) return;
                const r = cv.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) return;
                const dx = (r.left - boxRect.left) * sx;
                const dy = (r.top - boxRect.top) * sy;
                const dw = r.width * sx;
                const dh = r.height * sy;
                try { octx.drawImage(cv, dx, dy, dw, dh); } catch (e) {}
            });
            return out.toDataURL('image/jpeg', 0.62);
        } catch (e) {
            return '';
        }
    }

    function saveCurrentTradeToJournal(opts = {}) {
        const st = state.currentStock;
        if (!st) {
            showScannerToast('먼저 차트에 종목을 불러온 뒤 매매일지에 저장해 주세요.');
            return false;
        }
        const isOv = isOverseasStock(st.code, st.market);
        const rPx = (v) => isOv ? Number(Number(v).toFixed(2)) : Math.round(Number(v));
        const lastC = (state.currentCandles && state.currentCandles.length) ? state.currentCandles[state.currentCandles.length - 1] : null;
        const curPx = (lastC && lastC.close > 0) ? lastC.close : (Number(st.price) || 0);
        const entryPrice = Number(opts.entryPrice) > 0 ? rPx(opts.entryPrice) : rPx(curPx);
        const stopLoss = Number(opts.stopLoss) > 0 ? rPx(opts.stopLoss) : rPx(st.stopPrice || curPx * 0.96);
        const targetPrice = Number(opts.targetPrice) > 0 ? rPx(opts.targetPrice) : rPx(st.targetPrice || curPx * 1.08);
        const direction = opts.direction === 'Short' ? 'Short' : 'Long';
        const engineTags = (window.ChartQuantLab && typeof window.ChartQuantLab.getActiveKeys === 'function')
            ? window.ChartQuantLab.getActiveKeys()
            : [];
        const thumb = captureCompactChartThumb();
        const kstToday = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
        const source = opts.source || 'AI 차트 스캐너';
        const riskAbs = Math.abs(entryPrice - stopLoss);
        const rewardAbs = Math.abs(targetPrice - entryPrice);
        const estRR = riskAbs > 0 ? Number((rewardAbs / riskAbs).toFixed(2)) : 0;

        try {
            const DB_KEY = 'dajavata_trader_db_v1';
            let db = {};
            const raw = localStorage.getItem(DB_KEY);
            if (raw) db = JSON.parse(raw) || {};
            if (!Array.isArray(db.journal)) db.journal = [];
            const entry = {
                id: 'journal-cs-' + Date.now(),
                entryDate: kstToday,
                exitDate: '',
                stockName: st.name || st.code,
                stockCode: st.code,
                market: st.market || (isOv ? 'NASDAQ' : 'KOSPI'),
                direction,
                timeframe: state.activeTimeframe || '1D',
                setup: `${source}${engineTags.length ? ` (${engineTags.join(', ')})` : ''}`,
                entryPrice,
                exitPrice: entryPrice,
                stopLoss,
                targetPrice,
                shares: 0,
                pnlAmount: 0,
                realizedR: 0,
                plannedR: estRR,
                status: 'snapshot',
                ruleCompliance: 'Yes',
                mistakes: [],
                notes: `[${source}] ${state.activeTimeframe || '1D'} · 진입 ${formatPrice(entryPrice, isOv)} / 손절 ${formatPrice(stopLoss, isOv)} / 목표 ${formatPrice(targetPrice, isOv)} (예상 R:R 1:${estRR})${engineTags.length ? ` · 활성 엔진: ${engineTags.join(', ')}` : ''}`,
                reviewed: false,
                engineTags,
                chartThumb: thumb
            };
            db.journal.unshift(entry);
            localStorage.setItem(DB_KEY, JSON.stringify(db));
            showScannerToast(`📓 매매일지에 저장 완료! (${st.name} · 진입 ${formatPrice(entryPrice, isOv)})`);
            return true;
        } catch (e) {
            showScannerToast('매매일지 저장 공간이 부족합니다. 오래된 이미지를 정리해 주세요.');
            return false;
        }
    }

    function triggerQuickCrosshairAlert() {
        const st = state.currentStock;
        if (!st) return;
        const isOv = isOverseasStock(st.code, st.market);
        const lastC = (state.currentCandles && state.currentCandles.length) ? state.currentCandles[state.currentCandles.length - 1] : null;
        const curPx = (lastC && lastC.close > 0) ? Number(lastC.close) : Number(st.price || 0);
        const hoveredPx = Number(state._lastCrosshairPrice);
        const targetRaw = (hoveredPx > 0) ? hoveredPx : curPx;
        if (!(targetRaw > 0)) return;
        const targetPx = isOv ? Number(targetRaw.toFixed(2)) : Math.round(targetRaw);
        const dir = targetPx >= curPx ? 'above' : 'below';
        addLocalPriceAlert({
            code: st.code,
            name: st.name,
            price: targetPx,
            dir,
            note: 'Alt+A 퀵 알림'
        });
    }

    // 차트 스캐너 연동 헬퍼 확장: window.openInDajavataScanner(code, name, opts)
    // opts.autoIndicators (예: ['avwap']) / opts.preset / opts.timeframe 지원
    function installOpenInDajavataScanner() {
        window.openInDajavataScanner = function (code, name, opts = null) {
            if (!code || code === 'MACRO') return;
            if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
                if (typeof window._dajavataUpdateUrlState === 'function') {
                    window._dajavataUpdateUrlState({ view: 'scanner', code: code, id: null, name: null, tab: null, action: null, market: null, page: null });
                }
                if (opts && typeof opts === 'object') {
                    if (opts.timeframe) {
                        const normTf = normalizeTfParam(opts.timeframe);
                        if (normTf) {
                            state.activeTimeframe = normTf;
                            state._urlTfOverride = true;
                        }
                    }
                    if (Array.isArray(opts.autoIndicators) && opts.autoIndicators.length) {
                        state._pendingAutoIndicators = opts.autoIndicators.slice();
                    }
                    if (opts.preset) {
                        state._pendingPreset = String(opts.preset);
                    }
                }
                window.ChartScanner.show();
                if (opts && opts.timeframe) {
                    const normTf = normalizeTfParam(opts.timeframe);
                    if (normTf) syncTimeframeUi(normTf);
                }
                if (typeof window.ChartScanner.selectStock === 'function') {
                    // [P1-08] 연속 호출 시 이전 지연 타이머 취소하여 구종목 뒤늦은 덮어쓰기 차단
                    if (state._openScannerTimer) clearTimeout(state._openScannerTimer);
                    state._openScannerTimer = setTimeout(() => {
                        state._openScannerTimer = null;
                        window.ChartScanner.selectStock(code, name || '');
                    }, 80);
                }
            } else {
                const isKR = /^\d{6}$/.test(code);
                const url = isKR
                    ? `https://finance.naver.com/item/main.naver?code=${code}`
                    : `https://finance.yahoo.com/quote/${code}`;
                window.open(url, '_blank');
            }
        };
        try {
            window.dispatchEvent(new CustomEvent('dajavata:scanner-loaded'));
        } catch (e) {}
    }
    installOpenInDajavataScanner();

    // [H-11] 로컬 데이터 금고(Vault) 복원 시 작도·프리셋·알림·오버레이 즉시 재동기화
    window.addEventListener('dajavata:vault-restored', () => {
        try {
            if (state.selectedStockCode) {
                state.userDrawings = loadUserDrawingsForStock(state.selectedStockCode);
                state._drawingsLoadedFor = state.selectedStockCode;
                state.selectedDrawingIdx = -1;
                state.multiPoints = [];
                const selBar = document.getElementById('cs-draw-sel-bar');
                if (selBar) { selBar.style.display = 'none'; selBar.innerHTML = ''; }
                syncDrawingCountBadge();
            }
            refreshUserPresetOptions();
            refreshAlertBadgeCount();
            updateScannerWatchlistTabCount();
            if (state.marketFilter === 'watchlist' && state.isMounted) {
                updateStockList({ skipAutoSelect: true });
            }
            redrawDrawings();
        } catch (e) {}
    });

    // [P0-12 / Extra 03] IndexedDB 초기 비동기 수화 완료 및 다중 탭 실시간 작도 동기화
    window.addEventListener('dajavata:drawings-hydrated', () => {
        try {
            if (state.selectedStockCode && state.isMounted) {
                const hydrated = loadUserDrawingsForStock(state.selectedStockCode);
                if (hydrated.length !== (state.userDrawings || []).length) {
                    state.userDrawings = hydrated;
                    state._drawingsLoadedFor = state.selectedStockCode;
                    syncDrawingCountBadge();
                    redrawDrawings();
                } else {
                    syncDrawingCountBadge();
                }
            }
        } catch (e) {}
    });
    window.addEventListener('dajavata:drawings-remote-update', (ev) => {
        try {
            const d = ev && ev.detail ? ev.detail : null;
            if (!d || !d.code || !state.selectedStockCode) return;
            if (String(d.code).toUpperCase() === String(state.selectedStockCode).toUpperCase()) {
                state.userDrawings = loadUserDrawingsForStock(state.selectedStockCode);
                state.selectedDrawingIdx = -1;
                syncDrawingCountBadge();
                redrawDrawings();
                if (d.conflict) {
                    showScannerToast('다른 탭에서 동일 종목 작도가 수정되어 최신 상태로 동기화되었습니다.');
                }
            }
        } catch (e) {}
    });

    // [U-2 / U-3] 워치리스트 변경 시 탭 카운트·관심 탭 리스트·헤더 토글·포지션 오버레이 즉시 동기화
    window.addEventListener('dajavata:watchlist-updated', () => {
        try {
            updateScannerWatchlistTabCount();
            if (state.currentStock) {
                const wlBtn = document.getElementById('btn-scanner-watchlist-toggle');
                if (wlBtn) {
                    const watched = isCodeInScannerWatchlist(state.currentStock.code);
                    wlBtn.classList.toggle('is-watched', watched);
                    wlBtn.innerHTML = `<span>${watched ? '★ 관심 등록됨' : '☆ 관심종목'}</span>`;
                }
            }
            if (state.marketFilter === 'watchlist' && state.isMounted) {
                updateStockList({ skipAutoSelect: true });
            }
            if (state.showMyPositionOverlay && state.isMounted) {
                redrawDrawings();
            }
        } catch (e) {}
    });

    // URL 딥링크(?view=scanner&market=US&code=NVDA&tf=15m&preset=classic&cmp=005930)로 직접 진입 시 중복 요청 없이 1회 즉시 렌더링
    function runChartScannerUrlBoot() {
        installOpenInDajavataScanner();
        try {
            const params = new URLSearchParams(window.location.search);
            if (params.get('view') === 'scanner') {
                const mkt = params.get('market');
                const codeParam = params.get('code') || params.get('symbol');
                const tfParam = normalizeTfParam(params.get('tf'));
                const presetParam = params.get('preset');
                const cmpParam = params.get('cmp') || params.get('compare');
                if (tfParam) {
                    state.activeTimeframe = tfParam;
                    state._urlTfOverride = true;
                }
                if (codeParam) {
                    const rawCode = String(codeParam).trim().toUpperCase();
                    if (_CS_VALID_TICKER_RE.test(rawCode)) {
                        const cleanCode = rawCode;
                        state.selectedStockCode = cleanCode;
                        if (isUsStockSafe(cleanCode)) {
                            state.marketFilter = 'overseas';
                            const usPool = (state.overseasUniverse && state.overseasUniverse.length > 0) ? state.overseasUniverse : OVERSEAS_STOCKS;
                            if (!usPool.some(s => s.code === cleanCode)) {
                                state.overseasUniverse.unshift(createUsStockEntry({
                                    code: cleanCode,
                                    name: cleanCode,
                                    market: 'US MARKET',
                                    price: null,
                                    changeRate: null,
                                    theme: '미국 나스닥/뉴욕 상장 종목'
                                }, 0));
                            }
                        }
                    }
                }
                if (mkt === 'US' || mkt === 'overseas') {
                    state.marketFilter = 'overseas';
                }
                if (cmpParam) {
                    const cClean = String(cmpParam).trim().toUpperCase();
                    if (_CS_VALID_TICKER_RE.test(cClean) && cClean !== String(state.selectedStockCode || '').trim().toUpperCase()) {
                        state.compareSymbol = cClean;
                        state.customCompareEntry = { code: cClean, label: cClean };
                        if (!state.customCompareItems) state.customCompareItems = [];
                        if (!state.customCompareItems.some(c => c.code === cClean)) {
                            state.customCompareItems.unshift({ code: cClean, label: cClean });
                        }
                    }
                }
                window.ChartScanner.show();
                if (tfParam) syncTimeframeUi(tfParam);
                if (mkt === 'US' || mkt === 'overseas' || (state.selectedStockCode && isOverseasStock(state.selectedStockCode))) {
                    window.ChartScanner.setMarketFilter('overseas');
                }
                if (presetParam) {
                    setTimeout(() => window.ChartScanner.applyQuantPreset(presetParam, { preview: true }), 80);
                } else if (params.get('ql')) {
                    const qlParam = params.get('ql');
                    setTimeout(() => window.ChartScanner.applyQuantKeys(qlParam), 100);
                }
            }
        } catch (e) { }
    }
    if (document.readyState !== 'loading') {
        runChartScannerUrlBoot();
    } else {
        document.addEventListener('DOMContentLoaded', runChartScannerUrlBoot);
    }

    // [M-5 / U-2] 지연 로드 및 외부 프록시 훅 동기화 이벤트
    try {
        window.dispatchEvent(new CustomEvent('dajavata:scanner-loaded'));
    } catch (e) {}

})();
