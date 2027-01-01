/* =========================================================================
   DAJAVATA Chart Quant Lab (window.ChartQuantLab)
   100% Client-Side Pure-JS Technical & Quantitative Engines on Existing OHLCV
   (Zero API Keys · Zero AI Tokens · Zero Server Load · All ON/OFF Toggles)
   1. Minervini VCP (Volatility Contraction Pattern) & Stage 2 Trend Template
   2. William O'Neil Distribution Day (D) & Follow-Through Day (★ FTD)
   3. Stockbee Momentum Burst (MB) & Episodic Pivot (EP) + Historical 5D/20D Stats
   4. 4-Axis Observed Momentum & Trend Quality Scorecard (Neutral Observation)
   5. Time Machine Monte Carlo Bootstrap Simulator (3,000 paths from empirical returns)
   6. Auto Fibonacci Pullback & Reversal Zones (ATR Swing + Candle Close Reaction + Auto SL/TP/BE)
   7. Orderflow Volume Support & Resistance (Volume-Filtered Pivot S/R + B/S/D + Diamonds + S/R Flip)
   8. Smart Money Concepts Structure & Liquidity (BOS/CHoCH + Strong/Weak + EQH/EQL + Premium/Discount + PWH/PMH)
   9. Key Level Confluence & Target Zones (Multi-Source ATR Clustering + Dual-Nature Scoring + Hold/Breakout + Snap TP2 + 4-Profile Auto)
   10. Market Matrix MTF 6-Panel Dashboard (HTF Candles·SMA·Swing VWAP·HH/HL/LH/LL + RSI + 4-Color MACD + RTI + ASI + Range Osc + Linear Reg Channel & EMA89)
   11. Auto Chart Patterns (13 Geometric Patterns: 3 Channels · 4 Wedges · 6 Triangles + Auto Extension Rays + Breakout/Retest + EMA 200 Filter)
   ========================================================================= */
(function () {
    'use strict';

    const PREF_KEY = 'dajavata_chart_quant_lab_v1';

    const state = {
        showVcp: false,
        showOneil: false,
        showStockbee: false,
        showScorecard: false,
        showAutoFib: false,
        showVolSr: false,
        showSmc: false,
        showKlc: false,
        showMtf: false,
        showAcp: false,
        showTop5: false,
        showClassic: false,
        showAvwap: false,
        showMl: false,
        showCipher: false,
        showMdiv: false,
        showAtrend: false,
        showNw: false,
        mlK: 8,                   // 5 | 8 | 12 (Lorentzian k-NN 이웃 수)
        mlUseKernel: true,        // Causal Rational Quadratic 커널 추세 필터
        mdivMin: 2,               // 2 | 3 | 4 (다이버전스 최소 합의 오실레이터 수)
        mdivHidden: false,        // 히든 다이버전스 포함 여부
        atShowAlpha: true,        // AlphaTrend (MFI+ATR 동적 추세선)
        atShowHull: true,         // Hull Suite (HMA 55 리본)
        atShowChand: true,        // Chandelier Exit (22, 3.0 ATR)
        atShowPivotSt: false,     // Pivot Point SuperTrend (옵션)
        atShowUtBot: false,       // UT Bot Alerts (옵션)
        nwMult: 2.8,              // 2.2 | 2.8 | 3.4 (커널 밴드 MAE 배수)
        nwShowTl: true,           // Trendlines with Breaks 동시 표시
        avwapSwingLen: 7,         // 5 (단기) | 7 (표준) | 10 (중기)
        avwapShowHigh: true,      // 최근 고점 앵커 AVWAP (저항선) 동시 표시
        avwapShowSma20: true,     // 20일 이동평균선 비교선 표시
        avwapShowMarkers: true,   // 섀넌 5단계 타점(안착·돌파·홀딩·손절·청산) 마커 표시
        avwapShowBands: false,    // AVWAP ±1σ / ±2σ 표준편차 밴드 (옵트인, 기본 OFF)
        mtfMacdColor: true,       // MTF MACD 커스텀: 교차 상태별 선 색상(초록/빨강) + 골든/데드 도트
        mtfRsiDiv: true,          // MTF RSI 자동 다이버전스(상승·하락 피벗 연결선) 표시
        clsShowIchi: true,        // 메인 차트 일목균형표 구름대 (9·26·52, 미래 26봉 선행 투영)
        clsIchiLines: false,      // 일목 전환선(9)·기준선(26) 표시 (선택)
        clsShowEma5: true,        // 메인 차트 5-EMA 리본 (9·21·50·100·200)
        clsShowBb: true,          // 메인 차트 볼린저 밴드 (20, 2.0 + 스퀴즈 밴드폭)
        clsShowStoch: true,       // 하단 오실레이터: 슬로우 스토캐스틱 (14, 3, 3)
        clsShowAdx: true,         // 하단 오실레이터: ADX · +DI / -DI (14)
        clsOscBars: 90,           // 60 | 90 | 150
        top5ShowSt: true,         // 메인 차트 SuperTrend (ATR 동적 추세선)
        top5StPreset: 'std',      // 'scalp' (7,2.0) | 'std' (10,3.0) | 'swing' (14,4.0)
        top5ShowSqz: true,        // 하단 오실레이터: Squeeze Momentum (BB vs KC)
        top5ShowWvf: true,        // 하단 오실레이터: Williams Vix Fix (투매 공포 탐지)
        top5WvfPreset: 'std',     // 'scalp' (14) | 'std' (22) | 'swing' (30)
        top5OscBars: 90,          // 60 | 90 | 150
        fibMode: 'balanced',      // 'responsive' (1.5x) | 'balanced' (2.0x) | 'structural' (3.5x)
        fibDirMode: 'stock',      // 'stock' (현물 매수·과열경계) | 'both' (양방향 롱/숏)
        fibMoveBE: true,          // TP1 도달 시 본절(진입가) 자동 이동
        fibShowHistory: true,     // 지난 시나리오 라인 표시
        fibShowDash: true,        // 우상단 컴팩트 상태표 표시
        vsrPivotLen: 5,           // 3 | 5 | 8 | 10
        vsrVolThresh: 35,         // 20 | 35(주식권장) | 50(원본) | 70 | 80 (%)
        vsrColorScheme: 'kr',     // 'kr' (빨강 저항·초록 지지) | 'orig' (파랑 저항·초록 지지)
        vsrShowMid: true,         // 중앙선 표시
        vsrShowFlip: true,        // 직전 돌파구간 리테스트 잔상(S/R Flip) 표시
        vsrShowMtfWick: false,    // + MTF 프랙탈 꼬리존 오버레이 (기본 OFF)
        vsrMtfStyle: 'zone',      // 'zone' (존 채움) | 'line' (경계선만)
        vsrMtfVolMa: 6,           // 6 (기본) | 10 | 20
        vsrMtfMaxPerTf: 2,        // 2 | 4 | 6 (시간대별 근접 저항/지지 최대 개수)
        vsrMtfTfs: { cur: false, '60m': true, '1D': true, '1W': true, '1M': true },
        smcSwingLen: 10,          // 5 (단기) | 10 (표준) | 20 (장기)
        smcShowStruct: true,      // BOS · CHoCH 표시
        smcShowLiq: true,         // Strong/Weak High·Low + EQH/EQL 유동성 표시
        smcShowPd: true,          // Premium · 50% EQ · Discount 존 표시
        smcShowHtf: true,         // PDH/PDL · PWH/PWL · PMH/PML 이전 고저점 표시
        smcShowSweep: false,      // + 유동성 스윕 반전·타깃 (기본 OFF)
        smcSweepMode: 'auto',     // 'auto' | 'balanced' | 'aggressive' | 'conservative'
        smcSweepTarget: 'magnet', // 'magnet' (R-Ladder + Opposing Pool Magnet) | 'fixed' (1R/2R/3R)
        smcSweepDir: 'stock',     // 'stock' (현물 매수·고점스윕경계) | 'both' (양방향 롱·숏)
        smcSweepShowSkip: false,  // 조건 미달 스윕 Skip 표시
        smcSweepMoveBE: true,     // TP1 도달 시 본절(BE Armed) 자동 이동
        klcProfile: 'auto',       // 'auto' | 'balanced' | 'strict' | 'scalp' | 'swing'
        klcTradeMode: 'both',     // 'both' | 'hold' | 'breakout'
        klcDirMode: 'stock',      // 'stock' (현물 매수·저항경계) | 'both' (양방향 롱/숏)
        klcPivotFormula: 'traditional', // 'traditional' | 'fibonacci' | 'camarilla'
        klcRoundNum: true,        // KRX/USD 적응형 라운드 넘버 포함
        klcSnapTp2: true,         // 반대쪽 합류 구간 앞 TP2 자동 당김
        klcShowTable: true,       // 우상단 4대 프로필 성과표 표시
        mtfTf: 'auto',            // 'auto' | 'cur' | '60m' | '1D' | '1W' | '1M'
        mtfBars: 90,              // 60 | 90 | 150
        mtfLayout: 'bottom',      // 'bottom' (3x2 하단 확장) | 'dock' (우측 플로팅 도킹)
        mtfShowReg: false,        // 메인 차트 선형 회귀 채널 (100봉 ±2σ)
        mtfShowEma89: false,      // 메인 차트 EMA 89 추세선
        acpZzLen: 8,              // 5 (단기) | 8 (표준) | 14 (장기)
        acpPivots: 5,             // 5 | 6 (전환점 개수)
        acpMaxPatterns: 6,        // 3 | 6 | 10
        acpExtend: true,          // 최신 패턴 경계선 우측 자동 연장
        acpAvoidOverlap: true,    // 겹치는 중복 패턴 제외
        acpShowZigZag: true,      // 내부 지그재그 연결선 표시
        acpShowEma200: false,     // EMA 200 추세 방향 필터 표시
        barCollapsed: false,      // 요약 바 접힘 상태 (2개 이상 ON 시)
        barSizeMode: 'default',   // 'default' (260px) | 'wide' (480px) | 'full' (전체 펼치기)
        barCustomHeight: 0,       // 사용자 하단 드래그 커스텀 높이 (160~900px, 0이면 barSizeMode 따름)
        mtfDrawerCollapsed: false,
        top5DrawerCollapsed: false,
        clsDrawerCollapsed: false,
        tvDrawerCollapsed: false,
        acpEnabled: {
            ch_rising: true, ch_falling: true, ch_ranging: true,
            wd_con_rise: true, wd_con_fall: true, wd_exp_rise: true, wd_exp_fall: true,
            tri_sym: true, tri_asc: true, tri_desc: true, tri_exp_bi: true, tri_exp_asc: true, tri_exp_desc: true,
        },
        candles: [],
        stock: null,
        isOverseas: false,
        timeframe: '1D',
        vcp: null,
        oneil: null,
        stockbee: null,
        scorecard: null,
        autoFib: null,
        volSr: null,
        smc: null,
        smcSweep: null,
        klc: null,
        mtf: null,
        mtfWick: null,
        acp: null,
        top5: null,
        classic: null,
        avwap: null,
        ml: null,
        cipher: null,
        mdiv: null,
        atrend: null,
        nw: null,
        redrawCallback: null,
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const _CQL_KR_BENCHMARKS = new Set(['KOSPI', 'KOSDAQ', '^KS11', '^KQ11']);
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
        if (code.startsWith('KRW-') || ['KOSPI', 'KOSDAQ', 'KONEX', 'KRX', 'UPBIT', 'CRYPTO'].includes(market) || currency === 'KRW') return false;
        if (_CQL_KR_BENCHMARKS.has(code)) return false;
        if (/^\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code)) return false;
        if (/^\d+$/.test(code)) return false;
        return code.length > 0;
    }

    function getTfMeta(tf) {
        const raw = String(tf || '1D').trim();
        if (raw === '1D' || raw === 'day' || raw === 'dayCandle' || raw === '1d') {
            return { code: '1D', isDaily: true, label: '일봉', unit: '일', barWord: '거래일' };
        }
        if (raw === '1W' || raw === 'week' || raw === 'weekCandle') {
            return { code: '1W', isDaily: false, label: '주봉', unit: '봉', barWord: '봉' };
        }
        if (raw === '1M' || raw === 'month' || raw === 'monthCandle') {
            return { code: '1M', isDaily: false, label: '월봉', unit: '봉', barWord: '봉' };
        }
        if (raw === '1Y' || raw === 'year' || raw === 'yearCandle') {
            return { code: '1Y', isDaily: false, label: '년봉', unit: '봉', barWord: '봉' };
        }
        if (/^\d+m$/.test(raw)) {
            return { code: raw, isDaily: false, label: raw.replace(/m$/, '분봉'), unit: '봉', barWord: '봉' };
        }
        if (/^\d+h$/i.test(raw)) {
            return { code: raw, isDaily: false, label: raw.replace(/h$/i, '시간봉'), unit: '봉', barWord: '봉' };
        }
        return { code: raw, isDaily: false, label: raw, unit: '봉', barWord: '봉' };
    }

    function fmtPx(v, isOverseas) {
        if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) return '-';
        const n = Number(v);
        if (isOverseas) {
            const d = Math.abs(n) > 0 && Math.abs(n) < 1 ? 4 : 2;
            return '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
        }
        const a = Math.abs(n);
        const isCr = String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-');
        if ((isCr || a < 100) && a > 0 && a < 1000) {
            if (a < 0.1) return n.toFixed(5) + '원';
            if (a < 10) return n.toFixed(4) + '원';
            return n.toFixed(2) + '원';
        }
        return Math.round(n).toLocaleString('ko-KR') + '원';
    }

    function formatCandleTime(t) {
        if (t == null) return '-';
        if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = t > 1e12 ? t : t * 1000;
            const kst = new Date(ms + 9 * 3600 * 1000);
            const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(kst.getUTCDate()).padStart(2, '0');
            const hh = String(kst.getUTCHours()).padStart(2, '0');
            const mi = String(kst.getUTCMinutes()).padStart(2, '0');
            return `${mm}-${dd} ${hh}:${mi} KST`;
        }
        if (typeof t === 'object' && t.year && t.month && t.day) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t);
    }

    let activeEscHandler = null;
    let activeZoomCleanup = null;
    let activeZoomRedraw = null;
    let activeModalGuardCleanup = null;

    function createModalA11yGuard(overlayEl, onClose) {
        const prevFocus = document.activeElement;
        if (document.body) document.body.dataset.csModalOpen = '1';

        const getFocusables = () => {
            if (!overlayEl) return [];
            return Array.from(overlayEl.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )).filter((el) => el.offsetParent !== null);
        };

        const focusFirst = () => {
            if (!overlayEl || !overlayEl.isConnected) return;
            const list = getFocusables();
            if (list.length > 0 && typeof list[0].focus === 'function') {
                try { list[0].focus(); } catch (e) {}
            } else {
                const dlg = overlayEl.querySelector('.cql-modal, [role="dialog"]') || overlayEl;
                if (dlg) {
                    if (!dlg.hasAttribute('tabindex')) dlg.setAttribute('tabindex', '-1');
                    try { dlg.focus(); } catch (e) {}
                }
            }
        };
        requestAnimationFrame(focusFirst);

        const onKeydownCapture = (e) => {
            if (!overlayEl || !overlayEl.isConnected) {
                cleanup();
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (typeof onClose === 'function') onClose();
                return;
            }
            if (e.key === 'Tab') {
                const list = getFocusables();
                if (list.length > 0) {
                    const first = list[0];
                    const last = list[list.length - 1];
                    if (e.shiftKey) {
                        if (document.activeElement === first || !overlayEl.contains(document.activeElement)) {
                            e.preventDefault();
                            last.focus();
                        }
                    } else {
                        if (document.activeElement === last || !overlayEl.contains(document.activeElement)) {
                            e.preventDefault();
                            first.focus();
                        }
                    }
                }
                e.stopPropagation();
            }
        };
        window.addEventListener('keydown', onKeydownCapture, true);

        let cleaned = false;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            window.removeEventListener('keydown', onKeydownCapture, true);
            if (document.body) {
                const anyStillOpen = document.querySelector('.cql-modal-overlay, .dajavata-modal-overlay.active');
                if (!anyStillOpen) delete document.body.dataset.csModalOpen;
            }
            if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') {
                try { prevFocus.focus(); } catch (e) {}
            }
        };
        return cleanup;
    }

    function closeAllModals() {
        if (typeof activeZoomCleanup === 'function') {
            try { activeZoomCleanup(); } catch (e) {}
            activeZoomCleanup = null;
        }
        activeZoomRedraw = null;
        const tm = document.getElementById('cql-tm-modal-overlay');
        if (tm) tm.remove();
        const gd = document.getElementById('cql-guide-modal-overlay');
        if (gd) gd.remove();
        const acpPop = document.getElementById('cql-acp-popover-overlay');
        if (acpPop) acpPop.remove();
        const zm = document.getElementById('cql-zoom-modal-overlay');
        if (zm) zm.remove();
        const bt = document.getElementById('cql-backtest-modal');
        if (bt) bt.remove();
        window._cqlRedrawBacktestModal = null;
        window._cqlRedrawTmFan = null;
        const cons = document.getElementById('cql-consensus-modal');
        if (cons) cons.remove();
        if (typeof activeModalGuardCleanup === 'function') {
            const fn = activeModalGuardCleanup;
            activeModalGuardCleanup = null;
            try { fn(); } catch (e) {}
        }
        if (activeEscHandler) {
            document.removeEventListener('keydown', activeEscHandler);
            activeEscHandler = null;
        }
        if (document.body && !document.querySelector('.cql-modal-overlay, .dajavata-modal-overlay.active')) {
            delete document.body.dataset.csModalOpen;
        }
    }

    function loadPrefs() {
        try {
            const raw = localStorage.getItem(PREF_KEY);
            if (!raw) return;
            const p = JSON.parse(raw);
            if (typeof p.showVcp === 'boolean') state.showVcp = p.showVcp;
            if (typeof p.showAvwap === 'boolean') state.showAvwap = p.showAvwap;
            if (typeof p.showMl === 'boolean') state.showMl = p.showMl;
            if (typeof p.showCipher === 'boolean') state.showCipher = p.showCipher;
            if (typeof p.showMdiv === 'boolean') state.showMdiv = p.showMdiv;
            if (typeof p.showAtrend === 'boolean') state.showAtrend = p.showAtrend;
            if (typeof p.showNw === 'boolean') state.showNw = p.showNw;
            if ([5, 8, 12].includes(Number(p.mlK))) state.mlK = Number(p.mlK);
            if (typeof p.mlUseKernel === 'boolean') state.mlUseKernel = p.mlUseKernel;
            if ([2, 3, 4].includes(Number(p.mdivMin))) state.mdivMin = Number(p.mdivMin);
            if (typeof p.mdivHidden === 'boolean') state.mdivHidden = p.mdivHidden;
            if (typeof p.atShowAlpha === 'boolean') state.atShowAlpha = p.atShowAlpha;
            if (typeof p.atShowHull === 'boolean') state.atShowHull = p.atShowHull;
            if (typeof p.atShowChand === 'boolean') state.atShowChand = p.atShowChand;
            if (typeof p.atShowPivotSt === 'boolean') state.atShowPivotSt = p.atShowPivotSt;
            if (typeof p.atShowUtBot === 'boolean') state.atShowUtBot = p.atShowUtBot;
            if ([2.2, 2.8, 3.4].includes(Number(p.nwMult))) state.nwMult = Number(p.nwMult);
            if (typeof p.nwShowTl === 'boolean') state.nwShowTl = p.nwShowTl;
            if ([5, 7, 10].includes(Number(p.avwapSwingLen))) state.avwapSwingLen = Number(p.avwapSwingLen);
            if (typeof p.avwapShowHigh === 'boolean') state.avwapShowHigh = p.avwapShowHigh;
            if (typeof p.avwapShowSma20 === 'boolean') state.avwapShowSma20 = p.avwapShowSma20;
            if (typeof p.avwapShowMarkers === 'boolean') state.avwapShowMarkers = p.avwapShowMarkers;
            if (typeof p.avwapShowBands === 'boolean') state.avwapShowBands = p.avwapShowBands;
            if (typeof p.showOneil === 'boolean') state.showOneil = p.showOneil;
            if (typeof p.showStockbee === 'boolean') state.showStockbee = p.showStockbee;
            if (typeof p.showScorecard === 'boolean') state.showScorecard = p.showScorecard;
            if (typeof p.showAutoFib === 'boolean') state.showAutoFib = p.showAutoFib;
            if (typeof p.showVolSr === 'boolean') state.showVolSr = p.showVolSr;
            if (typeof p.showSmc === 'boolean') state.showSmc = p.showSmc;
            if (typeof p.showKlc === 'boolean') state.showKlc = p.showKlc;
            if (p.fibMode === 'responsive' || p.fibMode === 'balanced' || p.fibMode === 'structural') state.fibMode = p.fibMode;
            if (p.fibDirMode === 'stock' || p.fibDirMode === 'both') state.fibDirMode = p.fibDirMode;
            if (typeof p.fibMoveBE === 'boolean') state.fibMoveBE = p.fibMoveBE;
            if (typeof p.fibShowHistory === 'boolean') state.fibShowHistory = p.fibShowHistory;
            if (typeof p.fibShowDash === 'boolean') state.fibShowDash = p.fibShowDash;
            if ([3, 5, 8, 10].includes(Number(p.vsrPivotLen))) state.vsrPivotLen = Number(p.vsrPivotLen);
            if ([20, 30, 35, 50, 70, 80].includes(Number(p.vsrVolThresh))) state.vsrVolThresh = Number(p.vsrVolThresh);
            if (p.vsrColorScheme === 'kr' || p.vsrColorScheme === 'orig') state.vsrColorScheme = p.vsrColorScheme;
            if (typeof p.vsrShowMid === 'boolean') state.vsrShowMid = p.vsrShowMid;
            if (typeof p.vsrShowFlip === 'boolean') state.vsrShowFlip = p.vsrShowFlip;
            if (typeof p.vsrShowMtfWick === 'boolean') state.vsrShowMtfWick = p.vsrShowMtfWick;
            if (p.vsrMtfStyle === 'zone' || p.vsrMtfStyle === 'line') state.vsrMtfStyle = p.vsrMtfStyle;
            if ([6, 10, 20].includes(Number(p.vsrMtfVolMa))) state.vsrMtfVolMa = Number(p.vsrMtfVolMa);
            if ([2, 4, 6].includes(Number(p.vsrMtfMaxPerTf))) state.vsrMtfMaxPerTf = Number(p.vsrMtfMaxPerTf);
            if (p.vsrMtfTfs && typeof p.vsrMtfTfs === 'object') {
                ['cur', '60m', '1D', '1W', '1M'].forEach((k) => {
                    if (typeof p.vsrMtfTfs[k] === 'boolean') state.vsrMtfTfs[k] = p.vsrMtfTfs[k];
                });
            }
            if ([5, 10, 20].includes(Number(p.smcSwingLen))) state.smcSwingLen = Number(p.smcSwingLen);
            if (typeof p.smcShowStruct === 'boolean') state.smcShowStruct = p.smcShowStruct;
            if (typeof p.smcShowLiq === 'boolean') state.smcShowLiq = p.smcShowLiq;
            if (typeof p.smcShowPd === 'boolean') state.smcShowPd = p.smcShowPd;
            if (typeof p.smcShowHtf === 'boolean') state.smcShowHtf = p.smcShowHtf;
            if (typeof p.smcShowSweep === 'boolean') state.smcShowSweep = p.smcShowSweep;
            if (['auto', 'balanced', 'aggressive', 'conservative'].includes(p.smcSweepMode)) state.smcSweepMode = p.smcSweepMode;
            if (p.smcSweepTarget === 'magnet' || p.smcSweepTarget === 'fixed') state.smcSweepTarget = p.smcSweepTarget;
            if (p.smcSweepDir === 'stock' || p.smcSweepDir === 'both') state.smcSweepDir = p.smcSweepDir;
            if (typeof p.smcSweepShowSkip === 'boolean') state.smcSweepShowSkip = p.smcSweepShowSkip;
            if (typeof p.smcSweepMoveBE === 'boolean') state.smcSweepMoveBE = p.smcSweepMoveBE;
            if (['auto', 'balanced', 'strict', 'scalp', 'swing'].includes(p.klcProfile)) state.klcProfile = p.klcProfile;
            if (['both', 'hold', 'breakout'].includes(p.klcTradeMode)) state.klcTradeMode = p.klcTradeMode;
            if (p.klcDirMode === 'stock' || p.klcDirMode === 'both') state.klcDirMode = p.klcDirMode;
            if (['traditional', 'fibonacci', 'camarilla'].includes(p.klcPivotFormula)) state.klcPivotFormula = p.klcPivotFormula;
            if (typeof p.klcRoundNum === 'boolean') state.klcRoundNum = p.klcRoundNum;
            if (typeof p.klcSnapTp2 === 'boolean') state.klcSnapTp2 = p.klcSnapTp2;
            if (typeof p.klcShowTable === 'boolean') state.klcShowTable = p.klcShowTable;
            if (typeof p.showMtf === 'boolean') state.showMtf = p.showMtf;
            if (['auto', 'cur', '60m', '1D', '1W', '1M'].includes(p.mtfTf)) state.mtfTf = p.mtfTf;
            if ([60, 90, 150].includes(Number(p.mtfBars))) state.mtfBars = Number(p.mtfBars);
            if (p.mtfLayout === 'bottom' || p.mtfLayout === 'dock') state.mtfLayout = p.mtfLayout;
            if (typeof p.mtfShowReg === 'boolean') state.mtfShowReg = p.mtfShowReg;
            if (typeof p.mtfShowEma89 === 'boolean') state.mtfShowEma89 = p.mtfShowEma89;
            if (typeof p.mtfMacdColor === 'boolean') state.mtfMacdColor = p.mtfMacdColor;
            if (typeof p.mtfRsiDiv === 'boolean') state.mtfRsiDiv = p.mtfRsiDiv;
            if (typeof p.showAcp === 'boolean') state.showAcp = p.showAcp;
            if (typeof p.showTop5 === 'boolean') state.showTop5 = p.showTop5;
            if (typeof p.showClassic === 'boolean') state.showClassic = p.showClassic;
            if (typeof p.clsShowIchi === 'boolean') state.clsShowIchi = p.clsShowIchi;
            if (typeof p.clsIchiLines === 'boolean') state.clsIchiLines = p.clsIchiLines;
            if (typeof p.clsShowEma5 === 'boolean') state.clsShowEma5 = p.clsShowEma5;
            if (typeof p.clsShowBb === 'boolean') state.clsShowBb = p.clsShowBb;
            if (typeof p.clsShowStoch === 'boolean') state.clsShowStoch = p.clsShowStoch;
            if (typeof p.clsShowAdx === 'boolean') state.clsShowAdx = p.clsShowAdx;
            if ([60, 90, 150].includes(Number(p.clsOscBars))) state.clsOscBars = Number(p.clsOscBars);
            if (typeof p.top5ShowSt === 'boolean') state.top5ShowSt = p.top5ShowSt;
            if (['scalp', 'std', 'swing'].includes(p.top5StPreset)) state.top5StPreset = p.top5StPreset;
            if (typeof p.top5ShowSqz === 'boolean') state.top5ShowSqz = p.top5ShowSqz;
            if (typeof p.top5ShowWvf === 'boolean') state.top5ShowWvf = p.top5ShowWvf;
            if (['scalp', 'std', 'swing'].includes(p.top5WvfPreset)) state.top5WvfPreset = p.top5WvfPreset;
            if ([60, 90, 150].includes(Number(p.top5OscBars))) state.top5OscBars = Number(p.top5OscBars);
            if ([5, 8, 14].includes(Number(p.acpZzLen))) state.acpZzLen = Number(p.acpZzLen);
            if ([5, 6].includes(Number(p.acpPivots))) state.acpPivots = Number(p.acpPivots);
            if ([3, 6, 10].includes(Number(p.acpMaxPatterns))) state.acpMaxPatterns = Number(p.acpMaxPatterns);
            if (typeof p.acpExtend === 'boolean') state.acpExtend = p.acpExtend;
            if (typeof p.acpAvoidOverlap === 'boolean') state.acpAvoidOverlap = p.acpAvoidOverlap;
            if (typeof p.acpShowZigZag === 'boolean') state.acpShowZigZag = p.acpShowZigZag;
            if (typeof p.acpShowEma200 === 'boolean') state.acpShowEma200 = p.acpShowEma200;
            if (typeof p.barCollapsed === 'boolean') state.barCollapsed = p.barCollapsed;
            if (['default', 'wide', 'full'].includes(p.barSizeMode)) state.barSizeMode = p.barSizeMode;
            if (Number.isFinite(Number(p.barCustomHeight)) && Number(p.barCustomHeight) >= 160 && Number(p.barCustomHeight) <= 900) {
                state.barCustomHeight = Math.round(Number(p.barCustomHeight));
            }
            if (typeof p.mtfDrawerCollapsed === 'boolean') state.mtfDrawerCollapsed = p.mtfDrawerCollapsed;
            if (typeof p.top5DrawerCollapsed === 'boolean') state.top5DrawerCollapsed = p.top5DrawerCollapsed;
            if (typeof p.clsDrawerCollapsed === 'boolean') state.clsDrawerCollapsed = p.clsDrawerCollapsed;
            if (typeof p.tvDrawerCollapsed === 'boolean') state.tvDrawerCollapsed = p.tvDrawerCollapsed;
            if (p.acpEnabled && typeof p.acpEnabled === 'object') {
                Object.keys(state.acpEnabled).forEach((k) => {
                    if (typeof p.acpEnabled[k] === 'boolean') state.acpEnabled[k] = p.acpEnabled[k];
                });
            }
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(PREF_KEY, JSON.stringify({
                showVcp: state.showVcp,
                showAvwap: state.showAvwap,
                showMl: state.showMl,
                showCipher: state.showCipher,
                showMdiv: state.showMdiv,
                showAtrend: state.showAtrend,
                showNw: state.showNw,
                mlK: state.mlK,
                mlUseKernel: state.mlUseKernel,
                mdivMin: state.mdivMin,
                mdivHidden: state.mdivHidden,
                atShowAlpha: state.atShowAlpha,
                atShowHull: state.atShowHull,
                atShowChand: state.atShowChand,
                atShowPivotSt: state.atShowPivotSt,
                atShowUtBot: state.atShowUtBot,
                nwMult: state.nwMult,
                nwShowTl: state.nwShowTl,
                avwapSwingLen: state.avwapSwingLen,
                avwapShowHigh: state.avwapShowHigh,
                avwapShowSma20: state.avwapShowSma20,
                avwapShowMarkers: state.avwapShowMarkers,
                avwapShowBands: state.avwapShowBands,
                showOneil: state.showOneil,
                showStockbee: state.showStockbee,
                showScorecard: state.showScorecard,
                showAutoFib: state.showAutoFib,
                showVolSr: state.showVolSr,
                showSmc: state.showSmc,
                showKlc: state.showKlc,
                fibMode: state.fibMode,
                fibDirMode: state.fibDirMode,
                fibMoveBE: state.fibMoveBE,
                fibShowHistory: state.fibShowHistory,
                fibShowDash: state.fibShowDash,
                vsrPivotLen: state.vsrPivotLen,
                vsrVolThresh: state.vsrVolThresh,
                vsrColorScheme: state.vsrColorScheme,
                vsrShowMid: state.vsrShowMid,
                vsrShowFlip: state.vsrShowFlip,
                vsrShowMtfWick: state.vsrShowMtfWick,
                vsrMtfStyle: state.vsrMtfStyle,
                vsrMtfVolMa: state.vsrMtfVolMa,
                vsrMtfMaxPerTf: state.vsrMtfMaxPerTf,
                vsrMtfTfs: state.vsrMtfTfs,
                smcSwingLen: state.smcSwingLen,
                smcShowStruct: state.smcShowStruct,
                smcShowLiq: state.smcShowLiq,
                smcShowPd: state.smcShowPd,
                smcShowHtf: state.smcShowHtf,
                smcShowSweep: state.smcShowSweep,
                smcSweepMode: state.smcSweepMode,
                smcSweepTarget: state.smcSweepTarget,
                smcSweepDir: state.smcSweepDir,
                smcSweepShowSkip: state.smcSweepShowSkip,
                smcSweepMoveBE: state.smcSweepMoveBE,
                klcProfile: state.klcProfile,
                klcTradeMode: state.klcTradeMode,
                klcDirMode: state.klcDirMode,
                klcPivotFormula: state.klcPivotFormula,
                klcRoundNum: state.klcRoundNum,
                klcSnapTp2: state.klcSnapTp2,
                klcShowTable: state.klcShowTable,
                showMtf: state.showMtf,
                mtfTf: state.mtfTf,
                mtfBars: state.mtfBars,
                mtfLayout: state.mtfLayout,
                mtfShowReg: state.mtfShowReg,
                mtfShowEma89: state.mtfShowEma89,
                mtfMacdColor: state.mtfMacdColor,
                mtfRsiDiv: state.mtfRsiDiv,
                showAcp: state.showAcp,
                showTop5: state.showTop5,
                showClassic: state.showClassic,
                clsShowIchi: state.clsShowIchi,
                clsIchiLines: state.clsIchiLines,
                clsShowEma5: state.clsShowEma5,
                clsShowBb: state.clsShowBb,
                clsShowStoch: state.clsShowStoch,
                clsShowAdx: state.clsShowAdx,
                clsOscBars: state.clsOscBars,
                top5ShowSt: state.top5ShowSt,
                top5StPreset: state.top5StPreset,
                top5ShowSqz: state.top5ShowSqz,
                top5ShowWvf: state.top5ShowWvf,
                top5WvfPreset: state.top5WvfPreset,
                top5OscBars: state.top5OscBars,
                acpZzLen: state.acpZzLen,
                acpPivots: state.acpPivots,
                acpMaxPatterns: state.acpMaxPatterns,
                acpExtend: state.acpExtend,
                acpAvoidOverlap: state.acpAvoidOverlap,
                acpShowZigZag: state.acpShowZigZag,
                acpShowEma200: state.acpShowEma200,
                barCollapsed: state.barCollapsed,
                barSizeMode: state.barSizeMode,
                barCustomHeight: state.barCustomHeight,
                mtfDrawerCollapsed: state.mtfDrawerCollapsed,
                top5DrawerCollapsed: state.top5DrawerCollapsed,
                clsDrawerCollapsed: state.clsDrawerCollapsed,
                tvDrawerCollapsed: state.tvDrawerCollapsed,
                acpEnabled: state.acpEnabled,
            }));
        } catch (e) {}
    }

    function smaAt(candles, idx, period) {
        if (idx < period - 1) return null;
        let sum = 0;
        for (let i = idx - period + 1; i <= idx; i++) sum += Number(candles[i].close) || 0;
        return sum / period;
    }

    function avgVolAt(candles, idx, period) {
        const start = Math.max(0, idx - period + 1);
        const cnt = idx - start + 1;
        if (cnt <= 0) return 0;
        let sum = 0;
        for (let i = start; i <= idx; i++) sum += Number(candles[i].volume) || 0;
        return sum / cnt;
    }

    function computeAtr(candles, period = 14) {
        if (!candles || candles.length < period + 2) return 0;
        let sum = 0;
        const start = candles.length - period;
        for (let i = start; i < candles.length; i++) {
            const c = candles[i];
            const prevC = candles[i - 1].close;
            const tr = Math.max(c.high - c.low, Math.abs(c.high - prevC), Math.abs(c.low - prevC));
            sum += tr;
        }
        return sum / period;
    }

    // =========================================================================
    // 6. Auto Fibonacci Pullback & Reversal Zones Engine (Non-Repainting Causal)
    //    - ATR(14) Swing Confirmation: Responsive(1.5x) / Balanced(2.0x) / Structural(3.5x)
    //    - A=0, B=1 Coordinates -> Pullback(0.5~0.618), Rev1(1.414~1.618), Rev2(2.0~2.272)
    //    - Candle-Close Reaction Signals + Next-Bar Open Entry + 0.25xATR SL + Auto BE
    // =========================================================================
    function computeAtrSeries(candles, period = 14) {
        const n = candles.length;
        const atr = new Array(n).fill(0);
        if (n < 2) return atr;
        const tr = new Array(n).fill(0);
        tr[0] = Math.max(0, (Number(candles[0].high) || 0) - (Number(candles[0].low) || 0));
        for (let i = 1; i < n; i++) {
            const h = Number(candles[i].high) || 0;
            const l = Number(candles[i].low) || 0;
            const pc = Number(candles[i - 1].close) || 0;
            tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
        }
        let trSum = 0;
        const seedLen = Math.min(period, n);
        for (let i = 0; i < seedLen; i++) {
            trSum += tr[i];
            atr[i] = trSum / (i + 1);
        }
        for (let i = period; i < n; i++) {
            atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
        }
        return atr;
    }

    function computeAutoFibZones(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const atr = computeAtrSeries(candles, 14);
        const modeMultMap = { responsive: 1.5, balanced: 2.0, structural: 3.5 };
        const mult = modeMultMap[state.fibMode] || 2.0;
        const isStockMode = state.fibDirMode === 'stock';

        // 1) Causal ATR-based Swing Detection (A -> B confirmed at confirmedIdx)
        const confirmedWaves = [];
        let dir = 0; // 1 = rising leg, -1 = falling leg
        let pivIdx = 0;
        let pivPx = Number(candles[0].close) || 0;
        let extIdx = 0;
        let extPx = pivPx;

        const checkWaveQuality = (aIdx, aPx, bIdx, bPx, cIdx) => {
            const span = Math.abs(bPx - aPx);
            const curAtr = atr[cIdx] || (bPx * 0.02);
            if (curAtr <= 0 || span < curAtr * mult * 1.1) return false;
            if (bIdx - aIdx < 2) return false;
            let pathLen = 0;
            for (let k = aIdx + 1; k <= bIdx; k++) {
                pathLen += Math.abs((Number(candles[k].close) || 0) - (Number(candles[k - 1].close) || 0));
            }
            const eff = pathLen > 0 ? (span / pathLen) : 0;
            return eff >= 0.24;
        };

        for (let i = 1; i < n; i++) {
            const c = candles[i];
            const hi = Number(c.high) || 0;
            const lo = Number(c.low) || 0;
            const cl = Number(c.close) || 0;
            const curAtr = atr[i] || (cl * 0.02);
            const thresh = curAtr * mult;

            if (dir === 0) {
                if (cl - pivPx >= thresh) {
                    dir = 1;
                    // Find lowest low from 0..i as A
                    let lowI = 0, lowV = Number(candles[0].low) || cl;
                    for (let k = 1; k <= i; k++) {
                        if ((Number(candles[k].low) || lowV) < lowV) { lowV = Number(candles[k].low); lowI = k; }
                    }
                    pivIdx = lowI; pivPx = lowV;
                    extIdx = i; extPx = hi;
                } else if (pivPx - cl >= thresh) {
                    dir = -1;
                    let highI = 0, highV = Number(candles[0].high) || cl;
                    for (let k = 1; k <= i; k++) {
                        if ((Number(candles[k].high) || highV) > highV) { highV = Number(candles[k].high); highI = k; }
                    }
                    pivIdx = highI; pivPx = highV;
                    extIdx = i; extPx = lo;
                }
                continue;
            }

            if (dir === 1) {
                if (hi > extPx) { extPx = hi; extIdx = i; }
                if (extPx - cl >= thresh) {
                    if (checkWaveQuality(pivIdx, pivPx, extIdx, extPx, i)) {
                        confirmedWaves.push({
                            bias: 'bull',
                            aIdx: pivIdx, aTime: candles[pivIdx].time, aPx: pivPx,
                            bIdx: extIdx, bTime: candles[extIdx].time, bPx: extPx,
                            confirmedIdx: i,
                        });
                    }
                    dir = -1;
                    pivIdx = extIdx; pivPx = extPx;
                    extIdx = i; extPx = lo;
                }
            } else {
                if (lo < extPx) { extPx = lo; extIdx = i; }
                if (cl - extPx >= thresh) {
                    if (checkWaveQuality(pivIdx, pivPx, extIdx, extPx, i)) {
                        confirmedWaves.push({
                            bias: 'bear',
                            aIdx: pivIdx, aTime: candles[pivIdx].time, aPx: pivPx,
                            bIdx: extIdx, bTime: candles[extIdx].time, bPx: extPx,
                            confirmedIdx: i,
                        });
                    }
                    dir = 1;
                    pivIdx = extIdx; pivPx = extPx;
                    extIdx = i; extPx = hi;
                }
            }
        }

        if (confirmedWaves.length === 0) {
            return {
                mode: state.fibMode,
                mult,
                dirMode: state.fibDirMode,
                wave: null,
                signals: [],
                trades: [],
                activeTrade: null,
            };
        }

        // Build zones helper (A = 0, B = 1)
        const buildWaveObj = (w) => {
            const span = w.bPx - w.aPx; // positive for bull, negative for bear
            const pxAt = (r) => w.aPx + r * span;
            const mkZone = (r1, r2) => {
                const p1 = pxAt(r1), p2 = pxAt(r2);
                return { lo: Math.min(p1, p2), hi: Math.max(p1, p2), r1, r2 };
            };
            return {
                ...w,
                span,
                pxAt,
                line0: w.aPx,
                line1: w.bPx,
                line2618: pxAt(2.618),
                pullback: mkZone(0.5, 0.618),
                rev1: mkZone(1.414, 1.618),
                rev2: mkZone(2.0, 2.272),
                invalidated: false,
                invalidatedIdx: null,
                aBreakStreak: 0,
                pbState: 'armed',   // armed | touched | signal | failed
                pbTouchIdx: null,
                pbExtreme: null,
                r1State: 'armed',   // armed | touched | signal | invalidated | expired
                r1TouchIdx: null,
                r1Extreme: null,
                r1BreakStreak: 0,
                r2State: 'armed',
                r2TouchIdx: null,
                r2Extreme: null,
                r2BreakStreak: 0,
            };
        };

        // 2) Bar-by-Bar Causal State Machine over all bars
        const waveByConfirmIdx = new Map();
        confirmedWaves.forEach((w) => waveByConfirmIdx.set(w.confirmedIdx, w));

        let curWave = null;
        const signals = [];
        const closedTrades = [];
        let activeTrade = null;
        let pendingSignal = null;

        const shouldReplaceWave = (cur, nextRaw) => {
            if (!cur || cur.invalidated) return true;
            if (cur.bias === 'bull') {
                if (nextRaw.bias === 'bull' && nextRaw.bPx > cur.bPx) return true;
                if (nextRaw.bias === 'bear' && nextRaw.bPx < cur.aPx) return true;
            } else {
                if (nextRaw.bias === 'bear' && nextRaw.bPx < cur.bPx) return true;
                if (nextRaw.bias === 'bull' && nextRaw.bPx > cur.aPx) return true;
            }
            return false;
        };

        const createTradePlan = (sig, entryIdx, entryPx) => {
            const curAtr = atr[sig.idx] || (entryPx * 0.02);
            const buf = curAtr * 0.25;
            const w = sig.wave;
            const isLong = sig.dir === 'long';
            let sl, tp1, tp2;

            if (sig.kind === 'pullback') {
                sl = isLong
                    ? (Math.min(w.pullback.lo, sig.extreme != null ? sig.extreme : w.pullback.lo) - buf)
                    : (Math.max(w.pullback.hi, sig.extreme != null ? sig.extreme : w.pullback.hi) + buf);
                tp1 = w.bPx;
                tp2 = w.pxAt(1.272);
            } else if (sig.kind === 'rev1') {
                sl = isLong
                    ? ((sig.extreme != null ? sig.extreme : w.rev1.lo) - buf)
                    : ((sig.extreme != null ? sig.extreme : w.rev1.hi) + buf);
                tp1 = w.bPx;
                tp2 = w.pxAt(0.618);
            } else {
                sl = isLong
                    ? ((sig.extreme != null ? sig.extreme : w.rev2.lo) - buf)
                    : ((sig.extreme != null ? sig.extreme : w.rev2.hi) + buf);
                tp1 = w.pxAt(1.618);
                tp2 = w.bPx;
            }

            const risk = isLong ? (entryPx - sl) : (sl - entryPx);
            const rew1 = isLong ? (tp1 - entryPx) : (entryPx - tp1);
            const rew2 = isLong ? (tp2 - entryPx) : (entryPx - tp2);
            // Skip if risk invalid or TP1 <= 0 or TP2 < 1.0R or entry already gapped past SL/TP2
            if (!(risk > 0) || !(rew1 > 0) || rew2 < risk * 1.0) return null;

            return {
                id: `${sig.kind}_${sig.idx}`,
                kind: sig.kind,
                dir: sig.dir,
                label: sig.label,
                sigIdx: sig.idx,
                entryIdx,
                entryTime: entryIdx < n ? candles[entryIdx].time : candles[n - 1].time,
                entry: entryPx,
                initSL: sl,
                curSL: sl,
                tp1,
                tp2,
                r1: Number((rew1 / risk).toFixed(1)),
                r2: Number((rew2 / risk).toFixed(1)),
                status: entryIdx < n ? 'active' : 'pending', // pending | active | t1_hit | closed
                outcome: null, // T2_HIT | SL_HIT | BE_EXIT | REPLACED
                t1Hit: false,
                exitIdx: null,
                exitTime: null,
                exitPx: null,
            };
        };

        for (let i = 0; i < n; i++) {
            const c = candles[i];
            const op = Number(c.open) || 0;
            const hi = Number(c.high) || 0;
            const lo = Number(c.low) || 0;
            const cl = Number(c.close) || 0;

            // Step A: Activate pending signal at today's open (fallback to close when open is 0/missing)
            if (pendingSignal) {
                const effOpen = op > 0 ? op : cl;
                const plan = effOpen > 0 ? createTradePlan(pendingSignal, i, effOpen) : null;
                if (plan) {
                    if (activeTrade && pendingSignal.kind !== 'pullback') {
                        activeTrade.status = 'closed';
                        activeTrade.outcome = 'REPLACED';
                        activeTrade.exitIdx = i;
                        activeTrade.exitTime = c.time;
                        activeTrade.exitPx = effOpen;
                        closedTrades.push(activeTrade);
                        activeTrade = plan;
                    } else if (!activeTrade) {
                        activeTrade = plan;
                    }
                }
                pendingSignal = null;
            }

            // Step B: Update active trade SL / TP1 / TP2 on bar i
            if (activeTrade && (activeTrade.status === 'active' || activeTrade.status === 't1_hit')) {
                const isLong = activeTrade.dir === 'long';
                const hitSL = isLong ? (lo <= activeTrade.curSL) : (hi >= activeTrade.curSL);
                const hitT1 = isLong ? (hi >= activeTrade.tp1) : (lo <= activeTrade.tp1);
                const hitT2 = isLong ? (hi >= activeTrade.tp2) : (lo <= activeTrade.tp2);

                if (hitSL) {
                    activeTrade.status = 'closed';
                    activeTrade.outcome = activeTrade.t1Hit ? 'BE_EXIT' : 'SL_HIT';
                    activeTrade.exitIdx = i;
                    activeTrade.exitTime = c.time;
                    activeTrade.exitPx = activeTrade.curSL;
                    closedTrades.push(activeTrade);
                    activeTrade = null;
                } else {
                    if (!activeTrade.t1Hit && hitT1) {
                        activeTrade.t1Hit = true;
                        activeTrade.status = 't1_hit';
                        if (state.fibMoveBE) activeTrade.curSL = activeTrade.entry;
                    }
                    if (hitT2) {
                        activeTrade.status = 'closed';
                        activeTrade.outcome = 'T2_HIT';
                        activeTrade.exitIdx = i;
                        activeTrade.exitTime = c.time;
                        activeTrade.exitPx = activeTrade.tp2;
                        closedTrades.push(activeTrade);
                        activeTrade = null;
                    }
                }
            }

            // Step C: Check newly confirmed wave at bar i
            const candWave = waveByConfirmIdx.get(i);
            if (candWave && shouldReplaceWave(curWave, candWave)) {
                curWave = buildWaveObj(candWave);
                // Pre-check if pullback was already touched between B and confirmation bar i
                for (let k = curWave.bIdx + 1; k <= i; k++) {
                    const ck = candles[k];
                    const klo = Number(ck.low) || 0, khi = Number(ck.high) || 0;
                    if (klo <= curWave.pullback.hi && khi >= curWave.pullback.lo) {
                        curWave.pbState = 'touched';
                        curWave.pbTouchIdx = curWave.pbTouchIdx == null ? k : curWave.pbTouchIdx;
                        curWave.pbExtreme = curWave.bias === 'bull'
                            ? (curWave.pbExtreme == null ? klo : Math.min(curWave.pbExtreme, klo))
                            : (curWave.pbExtreme == null ? khi : Math.max(curWave.pbExtreme, khi));
                    }
                }
            }

            if (!curWave || curWave.invalidated) continue;

            const isBull = curWave.bias === 'bull';

            // Step D: Wave Invalidation (2 consecutive closes beyond A)
            const brokeA = isBull ? (cl < curWave.aPx) : (cl > curWave.aPx);
            curWave.aBreakStreak = brokeA ? (curWave.aBreakStreak + 1) : 0;
            if (curWave.aBreakStreak >= 2) {
                curWave.invalidated = true;
                curWave.invalidatedIdx = i;
                continue;
            }

            // Step E: Pullback Zone Reaction
            const pb = curWave.pullback;
            if (curWave.pbState === 'armed' || curWave.pbState === 'touched') {
                const touched = lo <= pb.hi && hi >= pb.lo;
                if (touched) {
                    if (curWave.pbState === 'armed') curWave.pbTouchIdx = i;
                    curWave.pbState = 'touched';
                    curWave.pbExtreme = isBull
                        ? (curWave.pbExtreme == null ? lo : Math.min(curWave.pbExtreme, lo))
                        : (curWave.pbExtreme == null ? hi : Math.max(curWave.pbExtreme, hi));
                }
                if (curWave.pbState === 'touched') {
                    const brokeOut = isBull ? (cl < pb.lo) : (cl > pb.hi);
                    if (brokeOut || (i - curWave.pbTouchIdx > 30)) {
                        curWave.pbState = 'failed';
                    } else {
                        const reclaimed = isBull ? (cl > pb.hi && (op <= 0 || cl > op)) : (cl < pb.lo && (op <= 0 || cl < op));
                        if (reclaimed) {
                            curWave.pbState = 'signal';
                            const sigDir = isBull ? 'long' : 'short';
                            const isAlertOnly = isStockMode && sigDir === 'short';
                            const lbl = isBull ? 'PB Long' : (isStockMode ? 'PB 되돌림 경계' : 'PB Short');
                            const sigObj = {
                                kind: 'pullback', dir: sigDir, label: lbl, alertOnly: isAlertOnly,
                                idx: i, time: c.time, high: hi, low: lo, close: cl,
                                extreme: curWave.pbExtreme, wave: curWave,
                            };
                            signals.push(sigObj);
                            if (!isAlertOnly && !activeTrade) pendingSignal = sigObj;
                        }
                    }
                }
            }

            // Step F: Reversal 1 & Reversal 2 Zone Reactions
            const processRev = (kind, zone, stKey, tIdxKey, extKey, brkKey) => {
                const st = curWave[stKey];
                if (st !== 'armed' && st !== 'touched') return;
                const touched = lo <= zone.hi && hi >= zone.lo;
                if (touched) {
                    if (st === 'armed') curWave[tIdxKey] = i;
                    curWave[stKey] = 'touched';
                    curWave[extKey] = isBull
                        ? (curWave[extKey] == null ? hi : Math.max(curWave[extKey], hi))
                        : (curWave[extKey] == null ? lo : Math.min(curWave[extKey], lo));
                }
                if (curWave[stKey] === 'touched') {
                    const pushedBeyond = isBull ? (cl > zone.hi) : (cl < zone.lo);
                    curWave[brkKey] = pushedBeyond ? (curWave[brkKey] + 1) : 0;
                    if (curWave[brkKey] >= 2) {
                        curWave[stKey] = 'invalidated';
                        return;
                    }
                    if (i - curWave[tIdxKey] > 100) {
                        curWave[stKey] = 'expired';
                        return;
                    }
                    const rejected = isBull ? (cl < zone.lo && (op <= 0 || cl < op)) : (cl > zone.hi && (op <= 0 || cl > op));
                    if (rejected) {
                        curWave[stKey] = 'signal';
                        const sigDir = isBull ? 'short' : 'long';
                        const isAlertOnly = isStockMode && sigDir === 'short';
                        const num = kind === 'rev1' ? '1' : '2';
                        const lbl = sigDir === 'long'
                            ? `Rev${num} Long`
                            : (isStockMode ? `과열${num} 경계` : `Rev${num} Short`);
                        const sigObj = {
                            kind, dir: sigDir, label: lbl, alertOnly: isAlertOnly,
                            idx: i, time: c.time, high: hi, low: lo, close: cl,
                            extreme: curWave[extKey], wave: curWave,
                        };
                        signals.push(sigObj);
                        if (!isAlertOnly) pendingSignal = sigObj;
                    }
                }
            };

            processRev('rev1', curWave.rev1, 'r1State', 'r1TouchIdx', 'r1Extreme', 'r1BreakStreak');
            processRev('rev2', curWave.rev2, 'r2State', 'r2TouchIdx', 'r2Extreme', 'r2BreakStreak');
        }

        // If a signal triggered on the very last bar, expose as pending trade plan
        let pendingTrade = null;
        if (pendingSignal) {
            pendingTrade = createTradePlan(pendingSignal, n, Number(candles[n - 1].close) || 0);
        }

        return {
            mode: state.fibMode,
            mult,
            dirMode: state.fibDirMode,
            wave: curWave,
            signals: signals.slice(-16),
            allSignals: signals,
            trades: closedTrades.slice(-6),
            activeTrade: activeTrade || pendingTrade,
        };
    }

    // =========================================================================
    // 7. Orderflow Volume Support & Resistance Engine (Causal Pivot + Vol Filter)
    //    - Left/Right Pivot Length L (default 5), confirmed at pIdx + L
    //    - Volume Strength % = pivotVol / max(vol, 100) * 100 >= Threshold (default 50%)
    //    - Zone Thickness = 100-bar Avg Candle Range (High - Low)
    //    - Dynamic Proximity Opacity + Mitigation Split + B/S/D Estimate + Diamond (10-bar cooldown)
    //    - DAJAVATA Exclusive: Broken S/R Flip Ghost + Distance % & R:R Auto-Check
    // =========================================================================
    function fmtCompactVol(v) {
        const abs = Math.abs(Number(v) || 0);
        const sign = Number(v) < 0 ? '-' : '';
        if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(1)}B`;
        if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1)}M`;
        if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
        return `${sign}${Math.round(abs)}`;
    }

    function computeVolumeSr(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const L = Math.max(2, Math.min(15, Number(state.vsrPivotLen) || 5));
        const thresh = Math.max(0, Math.min(95, Number(state.vsrVolThresh) || 50));

        let activeRes = null;
        let activeSup = null;
        let brokenFlip = null;
        const diamonds = [];

        const rollingMaxVol = (endIdx) => {
            const st = Math.max(0, endIdx - 99);
            let mx = 0;
            for (let k = st; k <= endIdx; k++) {
                const vol = Number(candles[k].volume) || 0;
                if (vol > mx) mx = vol;
            }
            return mx;
        };

        const rollingAvgRange = (endIdx) => {
            const st = Math.max(0, endIdx - 99);
            let sum = 0, cnt = 0;
            for (let k = st; k <= endIdx; k++) {
                const rng = Math.max(0, (Number(candles[k].high) || 0) - (Number(candles[k].low) || 0));
                if (rng > 0) { sum += rng; cnt++; }
            }
            return cnt > 0 ? (sum / cnt) : ((Number(candles[endIdx].close) || 1) * 0.02);
        };

        const calcOrderflowBSD = (centerIdx) => {
            const s = Math.max(0, centerIdx - L);
            const e = Math.min(n - 1, centerIdx + L);
            let buyVol = 0, sellVol = 0;
            for (let k = s; k <= e; k++) {
                const ck = candles[k];
                const vol = Number(ck.volume) || 0;
                if ((Number(ck.close) || 0) >= (Number(ck.open) || 0)) buyVol += vol;
                else sellVol += vol;
            }
            return { buyVol, sellVol, delta: buyVol - sellVol };
        };

        for (let i = L * 2; i < n; i++) {
            const pIdx = i - L;
            const pc = candles[pIdx];
            const pHi = Number(pc.high) || 0;
            const pLo = Number(pc.low) || 0;
            const pVol = Number(pc.volume) || 0;

            let isPivHigh = pHi > 0;
            let isPivLow = pLo > 0;
            for (let k = pIdx - L; k <= pIdx + L; k++) {
                if (k === pIdx) continue;
                const ck = candles[k];
                if ((Number(ck.high) || 0) > pHi || ((Number(ck.high) || 0) === pHi && k > pIdx)) isPivHigh = false;
                if ((Number(ck.low) || 0) < pLo || ((Number(ck.low) || 0) === pLo && k > pIdx)) isPivLow = false;
                if (!isPivHigh && !isPivLow) break;
            }

            if (isPivHigh || isPivLow) {
                const maxV = rollingMaxVol(pIdx);
                const volPct = maxV > 0 ? (pVol / maxV) * 100 : 0;
                if (volPct >= thresh) {
                    const avgRng = rollingAvgRange(pIdx);
                    const halfW = avgRng * 0.5;
                    const bsd = calcOrderflowBSD(pIdx);
                    if (isPivHigh) {
                        activeRes = {
                            kind: 'res',
                            mid: pHi,
                            hi: pHi + halfW,
                            lo: Math.max(1e-12, pHi * 1e-6, pHi - halfW),
                            pivotIdx: pIdx,
                            confirmIdx: i,
                            confirmTime: candles[i].time,
                            volPct: Number(volPct.toFixed(1)),
                            buyVol: bsd.buyVol,
                            sellVol: bsd.sellVol,
                            delta: bsd.delta,
                            testedHigh: Math.max(1e-12, pHi * 1e-6, pHi - halfW),
                            lastDiamondIdx: -999,
                        };
                    }
                    if (isPivLow) {
                        activeSup = {
                            kind: 'sup',
                            mid: pLo,
                            hi: pLo + halfW,
                            lo: Math.max(1e-12, pLo * 1e-6, pLo - halfW),
                            pivotIdx: pIdx,
                            confirmIdx: i,
                            confirmTime: candles[i].time,
                            volPct: Number(volPct.toFixed(1)),
                            buyVol: bsd.buyVol,
                            sellVol: bsd.sellVol,
                            delta: bsd.delta,
                            testedLow: pLo + halfW,
                            lastDiamondIdx: -999,
                        };
                    }
                }
            }

            // Evaluate current bar i against active Resistance & Support
            const cur = candles[i];
            const cHi = Number(cur.high) || 0;
            const cLo = Number(cur.low) || 0;
            const cCl = Number(cur.close) || 0;

            if (activeRes && i > activeRes.confirmIdx) {
                if (cCl > activeRes.hi) {
                    brokenFlip = {
                        ...activeRes,
                        flipLabel: '↺ 돌파→지지 리테스트',
                        brokenIdx: i,
                        brokenTime: cur.time,
                    };
                    activeRes = null;
                } else {
                    if (cHi > activeRes.testedHigh) {
                        activeRes.testedHigh = Math.min(activeRes.hi, cHi);
                    }
                    if (cHi >= activeRes.mid && cHi <= activeRes.hi && (i - activeRes.lastDiamondIdx >= 10)) {
                        activeRes.lastDiamondIdx = i;
                        diamonds.push({ kind: 'res', idx: i, time: cur.time, price: cHi });
                    }
                }
            }

            if (activeSup && i > activeSup.confirmIdx) {
                if (cCl < activeSup.lo) {
                    brokenFlip = {
                        ...activeSup,
                        flipLabel: '↺ 이탈→저항 리테스트',
                        brokenIdx: i,
                        brokenTime: cur.time,
                    };
                    activeSup = null;
                } else {
                    if (cLo < activeSup.testedLow) {
                        activeSup.testedLow = Math.max(activeSup.lo, cLo);
                    }
                    if (cLo <= activeSup.mid && cLo >= activeSup.lo && (i - activeSup.lastDiamondIdx >= 10)) {
                        activeSup.lastDiamondIdx = i;
                        diamonds.push({ kind: 'sup', idx: i, time: cur.time, price: cLo });
                    }
                }
            }
        }

        const lastClose = Number(candles[n - 1].close) || 0;
        const avgRangeNow = rollingAvgRange(n - 1);
        const resDistPct = (activeRes && lastClose > 0) ? Number((((activeRes.mid - lastClose) / lastClose) * 100).toFixed(2)) : null;
        const supDistPct = (activeSup && lastClose > 0) ? Number((((activeSup.mid - lastClose) / lastClose) * 100).toFixed(2)) : null;
        const resNear = !!(activeRes && Math.abs(activeRes.lo - lastClose) <= avgRangeNow * 1.4);
        const supNear = !!(activeSup && Math.abs(lastClose - activeSup.hi) <= avgRangeNow * 1.4);
        let estRR = null;
        if (activeRes && activeSup && lastClose > activeSup.lo && activeRes.mid > lastClose) {
            const risk = lastClose - activeSup.lo;
            const reward = activeRes.mid - lastClose;
            if (risk > 0) estRR = Number((reward / risk).toFixed(2));
        }

        return {
            pivotLen: L,
            volThresh: thresh,
            lastClose,
            avgRangeNow,
            activeRes,
            activeSup,
            brokenFlip,
            diamonds: diamonds.slice(-24),
            allDiamonds: diamonds,
            resDistPct,
            supDistPct,
            resNear,
            supNear,
            estRR,
            barsTotal: n,
        };
    }

    // =========================================================================
    // 8. Smart Money Concepts Structure & Liquidity Engine (Non-Repainting Causal)
    //    - BOS (Break of Structure) & CHoCH (Change of Character)
    //    - Strong/Weak High·Low & Equal Highs/Lows (EQH/EQL within 0.15x ATR)
    //    - Premium (>50%) / Equilibrium (50%) / Discount (<50%) Active Swing Range
    //    - Previous Day (PDH/PDL) · Week (PWH/PWL) · Month (PMH/PML) Reference Lines
    // =========================================================================
    const _nyDateFmt = (() => {
        try {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/New_York',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
        } catch (e) {
            return null;
        }
    })();

    function candleTimeToDateParts(t, isOverseas = false) {
        let y = 0, m = 0, d = 0;
        if (typeof t === 'string') {
            const mt = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (mt) {
                y = Number(mt[1]);
                m = Number(mt[2]);
                d = Number(mt[3]);
            }
        } else if (t && typeof t === 'object' && t.year && t.month && t.day) {
            y = Number(t.year);
            m = Number(t.month);
            d = Number(t.day);
        } else if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = t > 1e12 ? t : t * 1000;
            if (isOverseas && _nyDateFmt) {
                try {
                    const nyStr = _nyDateFmt.format(new Date(ms)); // YYYY-MM-DD in America/New_York (auto EST/EDT)
                    const mt = nyStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
                    if (mt) {
                        y = Number(mt[1]);
                        m = Number(mt[2]);
                        d = Number(mt[3]);
                    }
                } catch (e) {}
            }
            if (!y || !m || !d) {
                const kst = new Date(ms + 9 * 3600 * 1000);
                y = kst.getUTCFullYear();
                m = kst.getUTCMonth() + 1;
                d = kst.getUTCDate();
            }
        }
        if (!y || !m || !d) return null;
        const pad2 = (v) => String(v).padStart(2, '0');
        const dayKey = `${y}-${pad2(m)}-${pad2(d)}`;
        const monthKey = `${y}-${pad2(m)}`;
        const yearKey = `${y}`;
        const dt = new Date(Date.UTC(y, m - 1, d));
        const dow = dt.getUTCDay(); // 0=Sun..6=Sat
        const diffToMon = (dow + 6) % 7;
        const mon = new Date(dt.getTime() - diffToMon * 86400000);
        const weekKey = `${mon.getUTCFullYear()}-${pad2(mon.getUTCMonth() + 1)}-${pad2(mon.getUTCDate())}`;
        return { dayKey, weekKey, monthKey, yearKey };
    }

    function computeSmcStructure(candles, tfMeta) {
        const len = Math.max(5, Math.min(20, Number(state.smcSwingLen) || 10));
        if (!Array.isArray(candles) || candles.length < Math.max(25, len * 2 + 5)) return null;
        const n = candles.length;
        const atrArr = computeAtrSeries(candles, 14);
        const last = candles[n - 1];
        const lastClose = Number(last.close) || 0;
        if (lastClose <= 0) return null;

        const swingHighs = [];
        const swingLows = [];
        const breaks = [];
        const eqLevels = [];

        let activeHigh = null;
        let activeLow = null;
        let trend = 0; // 1 = bullish, -1 = bearish, 0 = neutral

        for (let i = len * 2; i < n; i++) {
            const p = i - len;
            const cP = candles[p];
            const pH = Number(cP.high) || 0;
            const pL = Number(cP.low) || 0;

            let isHigh = true;
            let isLow = true;
            for (let k = p - len; k <= p + len; k++) {
                if (k === p) continue;
                const ck = candles[k];
                const kH = Number(ck.high) || 0;
                const kL = Number(ck.low) || 0;
                // Strict on left, >= on right prevents duplicate plateaus
                if (k < p ? kH >= pH : kH > pH) isHigh = false;
                if (k < p ? kL <= pL : kL < pL) isLow = false;
                if (!isHigh && !isLow) break;
            }

            if (isHigh && pH > 0) {
                const prevSH = swingHighs.length ? swingHighs[swingHighs.length - 1] : null;
                const tol = Math.max((atrArr[p] || 0) * 0.15, pH * 0.0025);
                if (prevSH && (p - prevSH.idx) >= 3 && Math.abs(pH - prevSH.price) <= tol) {
                    eqLevels.push({
                        kind: 'EQH',
                        fromIdx: prevSH.idx,
                        toIdx: p,
                        fromTime: prevSH.time,
                        toTime: cP.time,
                        price: (prevSH.price + pH) / 2,
                    });
                }
                const sh = { idx: p, confirmIdx: i, time: cP.time, price: pH, crossed: false };
                swingHighs.push(sh);
                activeHigh = sh;
            }

            if (isLow && pL > 0) {
                const prevSL = swingLows.length ? swingLows[swingLows.length - 1] : null;
                const tol = Math.max((atrArr[p] || 0) * 0.15, pL * 0.0025);
                if (prevSL && (p - prevSL.idx) >= 3 && Math.abs(pL - prevSL.price) <= tol) {
                    eqLevels.push({
                        kind: 'EQL',
                        fromIdx: prevSL.idx,
                        toIdx: p,
                        fromTime: prevSL.time,
                        toTime: cP.time,
                        price: (prevSL.price + pL) / 2,
                    });
                }
                const sl = { idx: p, confirmIdx: i, time: cP.time, price: pL, crossed: false };
                swingLows.push(sl);
                activeLow = sl;
            }

            const curClose = Number(candles[i].close) || 0;
            if (activeHigh && !activeHigh.crossed && curClose > activeHigh.price) {
                const bType = trend === -1 ? 'CHoCH' : 'BOS';
                activeHigh.crossed = true;
                trend = 1;
                breaks.push({
                    type: bType,
                    dir: 'bull',
                    fromIdx: activeHigh.idx,
                    toIdx: i,
                    fromTime: activeHigh.time,
                    toTime: candles[i].time,
                    price: activeHigh.price,
                });
            } else if (activeLow && !activeLow.crossed && curClose < activeLow.price) {
                const bType = trend === 1 ? 'CHoCH' : 'BOS';
                activeLow.crossed = true;
                trend = -1;
                breaks.push({
                    type: bType,
                    dir: 'bear',
                    fromIdx: activeLow.idx,
                    toIdx: i,
                    fromTime: activeLow.time,
                    toTime: candles[i].time,
                    price: activeLow.price,
                });
            }
        }

        // Active structural swing range for Strong/Weak + Premium/Discount
        let rangeHigh = swingHighs.length ? { ...swingHighs[swingHighs.length - 1] } : null;
        let rangeLow = swingLows.length ? { ...swingLows[swingLows.length - 1] } : null;
        const lookStart = Math.max(0, Math.min(
            rangeHigh ? rangeHigh.idx : Math.max(0, n - len * 3),
            rangeLow ? rangeLow.idx : Math.max(0, n - len * 3)
        ));
        // Extend trailing extreme to include any newer high/low formed after the last confirmed pivot
        let trailHi = { idx: lookStart, time: candles[lookStart].time, price: -Infinity };
        let trailLo = { idx: lookStart, time: candles[lookStart].time, price: Infinity };
        for (let k = lookStart; k < n; k++) {
            const h = Number(candles[k].high) || 0;
            const l = Number(candles[k].low) || 0;
            if (h > trailHi.price) trailHi = { idx: k, time: candles[k].time, price: h };
            if (l > 0 && l < trailLo.price) trailLo = { idx: k, time: candles[k].time, price: l };
        }
        if (!rangeHigh || trailHi.price > rangeHigh.price) rangeHigh = trailHi;
        if (!rangeLow || (trailLo.price < rangeLow.price && trailLo.price < Infinity)) rangeLow = trailLo;

        let strongLevel = null;
        let weakLevel = null;
        let pd = null;
        if (rangeHigh && rangeLow && rangeHigh.price > rangeLow.price) {
            if (trend === 1) {
                strongLevel = { kind: 'Strong Low', price: rangeLow.price, time: rangeLow.time, dir: 'bull' };
                weakLevel = { kind: 'Weak High', price: rangeHigh.price, time: rangeHigh.time, dir: 'bull' };
            } else if (trend === -1) {
                strongLevel = { kind: 'Strong High', price: rangeHigh.price, time: rangeHigh.time, dir: 'bear' };
                weakLevel = { kind: 'Weak Low', price: rangeLow.price, time: rangeLow.time, dir: 'bear' };
            } else {
                strongLevel = { kind: 'Swing Low', price: rangeLow.price, time: rangeLow.time, dir: 'neutral' };
                weakLevel = { kind: 'Swing High', price: rangeHigh.price, time: rangeHigh.time, dir: 'neutral' };
            }
            const eq = (rangeHigh.price + rangeLow.price) / 2;
            const rawPct = ((lastClose - rangeLow.price) / (rangeHigh.price - rangeLow.price)) * 100;
            const posPct = Math.max(0, Math.min(100, Math.round(rawPct)));
            const zoneKey = posPct >= 55 ? 'premium' : (posPct <= 45 ? 'discount' : 'eq');
            const zoneLabel = zoneKey === 'premium'
                ? `Premium ${posPct}% (고평가권)`
                : (zoneKey === 'discount' ? `Discount ${posPct}% (할인권)` : `Equilibrium ${posPct}% (균형)`);
            pd = {
                hi: rangeHigh.price,
                lo: rangeLow.price,
                eq,
                posPct,
                zoneKey,
                zoneLabel,
            };
        }

        // Higher Timeframe Previous High / Low (PDH/PDL on intraday, PWH/PWL & PMH/PML on daily/intraday)
        const tfCode = String((tfMeta && tfMeta.code) || state.timeframe || '1D');
        // [v243 Z04] Case-sensitive m/h check so Monthly '1M' is never treated as intraday
        const isIntraday = /^\d+[mhH]$/.test(tfCode);
        const isWeeklyOrHigher = tfCode === '1W' || tfCode === '1M' || tfCode === '1Y';
        const isMonthlyOrHigher = tfCode === '1M' || tfCode === '1Y';

        const dayMap = new Map();
        const weekMap = new Map();
        const monthMap = new Map();
        const pushBucket = (map, key, h, l) => {
            if (!key) return;
            const cur = map.get(key);
            if (!cur) map.set(key, { key, hi: h, lo: l });
            else {
                if (h > cur.hi) cur.hi = h;
                if (l < cur.lo) cur.lo = l;
            }
        };
        for (let k = 0; k < n; k++) {
            const parts = candleTimeToDateParts(candles[k].time, state.isOverseas);
            if (!parts) continue;
            const h = Number(candles[k].high) || 0;
            const l = Number(candles[k].low) || 0;
            if (h <= 0 || l <= 0) continue;
            if (isIntraday) pushBucket(dayMap, parts.dayKey, h, l);
            if (!isWeeklyOrHigher) pushBucket(weekMap, parts.weekKey, h, l);
            if (!isMonthlyOrHigher) pushBucket(monthMap, parts.monthKey, h, l);
        }

        const getPrevBucket = (map) => {
            const arr = Array.from(map.values());
            return arr.length >= 2 ? arr[arr.length - 2] : null;
        };

        const htf = {
            prevDay: isIntraday ? getPrevBucket(dayMap) : null,
            prevWeek: !isWeeklyOrHigher ? getPrevBucket(weekMap) : null,
            prevMonth: !isMonthlyOrHigher ? getPrevBucket(monthMap) : null,
        };

        const recentBreaks = breaks.slice(-12);
        const latestBreak = recentBreaks.length ? recentBreaks[recentBreaks.length - 1] : null;

        return {
            swingLen: len,
            trend,
            breaks: recentBreaks,
            latestBreak,
            eqLevels: eqLevels.slice(-4),
            strongLevel,
            weakLevel,
            pd,
            htf,
            lastClose,
            barsTotal: n,
        };
    }

    // =========================================================================
    // 8B. Liquidity Sweep Reversal & Targets Upgrade (Opt-in inside [🏛️ SMC 구조·유동성])
    //     - Causal BSL(Pink) & SSL(Emerald) Pools (confirmed after swingLen bars)
    //     - Candle-Close Sweep + Absorption Score (0~100%) + Skip Filtered Sweeps
    //     - Fixed 1R/2R/3R vs Opposing Pool Magnet (TP3 🧲) + TP1->BE Armed + Orderflow Delta
    // =========================================================================
    const SMC_SWEEP_MODES = {
        aggressive:   { key: 'aggressive',   label: 'Aggressive',   minScore: 45, maxDepth: 1.60, volMult: 0.75 },
        balanced:     { key: 'balanced',     label: 'Balanced',     minScore: 55, maxDepth: 1.25, volMult: 0.90 },
        conservative: { key: 'conservative', label: 'Conservative', minScore: 68, maxDepth: 0.95, volMult: 1.05 },
    };

    function computeSmcSweepReversal(candles, opts = {}) {
        const len = Math.max(5, Math.min(20, Number(state.smcSwingLen) || 10));
        if (!Array.isArray(candles) || candles.length < Math.max(30, len * 2 + 8)) return null;
        const n = candles.length;
        const atrArr = computeAtrSeries(candles, 14);
        const lastClose = Number(candles[n - 1].close) || 0;
        if (!(lastClose > 0)) return null;

        // 20-bar average volume
        const avgVol20 = new Array(n).fill(0);
        let vSum = 0;
        for (let i = 0; i < n; i++) {
            vSum += Number(candles[i].volume) || 0;
            if (i >= 20) vSum -= Number(candles[i - 20].volume) || 0;
            avgVol20[i] = vSum / Math.min(20, i + 1);
        }

        // Orderflow Delta (recent 10 bars volume-weighted close position: -100..+100)
        let ofNum = 0, ofDen = 0;
        for (let i = Math.max(0, n - 10); i < n; i++) {
            const c = candles[i];
            const rng = Math.max(1e-9, (Number(c.high) || 0) - (Number(c.low) || 0));
            const pos = ((2 * c.close - c.high - c.low) / rng); // -1..+1
            const w = Number(c.volume) > 0 ? Number(c.volume) : 1;
            ofNum += pos * w;
            ofDen += w;
        }
        const orderflowDelta = ofDen > 0 ? Math.round((ofNum / ofDen) * 100) : 0;

        // Precompute causal confirmed swing highs (BSL) & lows (SSL) keyed by confirmIdx = p + len
        const bslConfirmAt = new Map();
        const sslConfirmAt = new Map();
        for (let i = len * 2; i < n; i++) {
            const p = i - len;
            const cP = candles[p];
            const pH = Number(cP.high) || 0;
            const pL = Number(cP.low) || 0;
            let isH = pH > 0, isL = pL > 0;
            for (let k = p - len; k <= p + len; k++) {
                if (k === p) continue;
                if (k < p ? candles[k].high >= pH : candles[k].high > pH) isH = false;
                if (k < p ? candles[k].low <= pL : candles[k].low < pL) isL = false;
                if (!isH && !isL) break;
            }
            const rngP = Math.max(1e-9, pH - pL);
            const volRelP = avgVol20[p] > 0 ? Math.min(2, (Number(cP.volume) || 0) / avgVol20[p]) : 1;
            const atrP = atrArr[p] || (lastClose * 0.02);
            if (isH) {
                const initScore = Math.max(30, Math.min(99, Math.round(((pH - Math.max(cP.open, cP.close)) / rngP) * 50 + volRelP * 25 + 15)));
                bslConfirmAt.set(i, {
                    kind: 'BSL', idx: p, confirmIdx: i, time: cP.time, price: pH,
                    lo: pH - atrP * 0.16, hi: pH + atrP * 0.16, initScore, swept: false,
                });
            }
            if (isL) {
                const initScore = Math.max(30, Math.min(99, Math.round(((Math.min(cP.open, cP.close) - pL) / rngP) * 50 + volRelP * 25 + 15)));
                sslConfirmAt.set(i, {
                    kind: 'SSL', idx: p, confirmIdx: i, time: cP.time, price: pL,
                    lo: pL - atrP * 0.16, hi: pL + atrP * 0.16, initScore, swept: false,
                });
            }
        }

        const runMode = (modeCfg) => {
            const bslPools = [];
            const sslPools = [];
            const signals = [];
            const skips = [];
            const closedTrades = [];
            let activeTr = null;
            const startEval = opts && opts.fullHistory ? (len * 2) : Math.max(len * 2, n - 240);

            for (let i = len * 2; i < n; i++) {
                if (bslConfirmAt.has(i)) {
                    bslPools.push({ ...bslConfirmAt.get(i) });
                    if (bslPools.length > 6) bslPools.shift();
                }
                if (sslConfirmAt.has(i)) {
                    sslPools.push({ ...sslConfirmAt.get(i) });
                    if (sslPools.length > 6) sslPools.shift();
                }
                if (i < startEval) continue;

                const c = candles[i];
                const atr = atrArr[i] || (c.close * 0.02);

                // 1) Manage active sweep trade
                if (activeTr) {
                    const isLong = activeTr.dir === 'long';
                    const slHit = isLong ? (c.low <= activeTr.curSL) : (c.high >= activeTr.curSL);
                    const t1Now = !activeTr.t1Hit && (isLong ? (c.high >= activeTr.tp1) : (c.low <= activeTr.tp1));
                    const t2Now = !activeTr.t2Hit && (isLong ? (c.high >= activeTr.tp2) : (c.low <= activeTr.tp2));
                    const t3Now = !activeTr.t3Hit && (isLong ? (c.high >= activeTr.tp3) : (c.low <= activeTr.tp3));

                    if (slHit) {
                        const rem = activeTr.t2Hit ? 0.2 : (activeTr.t1Hit ? 0.5 : 1.0);
                        const slR = activeTr.beArmed ? 0 : -1.0;
                        activeTr.realizedR += rem * slR;
                        activeTr.status = activeTr.beArmed ? 'be_stop' : 'stop';
                        activeTr.exitIdx = i;
                        activeTr.exitTime = c.time;
                        closedTrades.push(activeTr);
                        activeTr = null;
                        continue;
                    }
                    if (t1Now) {
                        activeTr.t1Hit = true;
                        activeTr.realizedR += 0.5 * activeTr.r1;
                        if (state.smcSweepMoveBE) {
                            activeTr.curSL = activeTr.entry;
                            activeTr.beArmed = true;
                        }
                        activeTr.status = 't1_hit';
                    }
                    if (t2Now && activeTr.t1Hit) {
                        activeTr.t2Hit = true;
                        activeTr.realizedR += 0.3 * activeTr.r2;
                        activeTr.status = 't2_hit';
                    }
                    if (t3Now && activeTr.t2Hit) {
                        activeTr.t3Hit = true;
                        activeTr.realizedR += 0.2 * activeTr.r3;
                        activeTr.status = 'tp3';
                        activeTr.exitIdx = i;
                        activeTr.exitTime = c.time;
                        closedTrades.push(activeTr);
                        activeTr = null;
                        continue;
                    }
                }

                // 2) Evaluate liquidity sweeps on closed bar i
                const rng = Math.max(1e-9, c.high - c.low);
                const volRatio = avgVol20[i] > 0 ? (Number(c.volume) || 0) / avgVol20[i] : 1.0;

                const checkPools = (pools, isSsl) => {
                    for (let j = pools.length - 1; j >= 0; j--) {
                        const pool = pools[j];
                        if (pool.swept) continue;
                        // Hard break without recovery invalidates pool
                        if (isSsl ? (c.close < pool.price) : (c.close > pool.price)) {
                            pool.swept = true;
                            continue;
                        }
                        // Liquidity Sweep: wick breaches level, close recovers cleanly back inside!
                        const sweptWick = isSsl
                            ? (c.low < pool.price && c.close > pool.price)
                            : (c.high > pool.price && c.close < pool.price);
                        if (!sweptWick) continue;

                        pool.swept = true;
                        const depthAtr = isSsl ? (pool.price - c.low) / atr : (c.high - pool.price) / atr;
                        const closePos = isSsl ? ((c.close - c.low) / rng) : ((c.high - c.close) / rng);
                        const wickRatio = isSsl
                            ? ((Math.min(c.open, c.close) - c.low) / rng)
                            : ((c.high - Math.max(c.open, c.close)) / rng);
                        const volScore = avgVol20[i] > 0 ? Math.min(25, Math.round(volRatio * 14)) : 12;
                        const depthAdj = (depthAtr >= 0.04 && depthAtr <= 0.85) ? 10 : (depthAtr > 1.15 ? -12 : 3);
                        const score = Math.max(5, Math.min(99, Math.round(closePos * 45 + wickRatio * 20 + volScore + depthAdj)));

                        const passed = score >= modeCfg.minScore
                            && depthAtr <= modeCfg.maxDepth
                            && (!(avgVol20[i] > 0) || volRatio >= modeCfg.volMult);

                        const dir = isSsl ? 'long' : 'short';
                        const effectiveSmcDir = (opts && opts.dirMode) ? opts.dirMode : state.smcSweepDir;
                        const alertOnly = (!isSsl && effectiveSmcDir === 'stock');
                        if (!passed) {
                            skips.push({ time: c.time, dir, score, high: c.high, low: c.low, poolPrice: pool.price });
                            return;
                        }

                        signals.push({ time: c.time, dir, score, high: c.high, low: c.low, poolPrice: pool.price, alertOnly });
                        if (alertOnly || activeTr) return;

                        const entry = c.close;
                        const rawSl = isSsl ? (c.low - atr * 0.25) : (c.high + atr * 0.25);
                        let riskDist = Math.abs(entry - rawSl);
                        riskDist = Math.max(atr * 0.45, Math.min(atr * 3.0, riskDist));
                        if (!(riskDist > 0)) return;

                        const sl = isSsl ? (entry - riskDist) : (entry + riskDist);
                        const tp1 = isSsl ? (entry + riskDist) : (entry - riskDist);
                        const tp2 = isSsl ? (entry + riskDist * 2) : (entry - riskDist * 2);
                        let tp3 = isSsl ? (entry + riskDist * 3) : (entry - riskDist * 3);
                        let r3 = 3.0;
                        let tp3Magnet = false;

                        if (state.smcSweepTarget === 'magnet') {
                            const oppPools = (isSsl ? bslPools : sslPools).filter((op) => !op.swept && (
                                isSsl
                                    ? (op.price >= entry + riskDist * 2.2 && op.price <= entry + riskDist * 5.5)
                                    : (op.price <= entry - riskDist * 2.2 && op.price >= entry - riskDist * 5.5)
                            ));
                            if (oppPools.length) {
                                oppPools.sort((a, b) => isSsl ? (a.price - b.price) : (b.price - a.price));
                                tp3 = oppPools[0].price;
                                r3 = Number((Math.abs(tp3 - entry) / riskDist).toFixed(2));
                                tp3Magnet = true;
                            }
                        }

                        activeTr = {
                            dir, score, entry, initSL: sl, curSL: sl, riskDist,
                            tp1, tp2, tp3, r1: 1.0, r2: 2.0, r3, tp3Magnet,
                            t1Hit: false, t2Hit: false, t3Hit: false, beArmed: false,
                            realizedR: 0, status: 'active',
                            entryIdx: i, exitIdx: null,
                            entryTime: c.time, exitTime: null,
                        };
                        return;
                    }
                };

                checkPools(sslPools, true);
                checkPools(bslPools, false);
            }

            // Honest Win-Rate: strictly trades that actually reached at least TP1!
            const total = closedTrades.length;
            const wins = closedTrades.filter((t) => t.t1Hit).length;
            const avgR = total > 0 ? Number((closedTrades.reduce((s, t) => s + t.realizedR, 0) / total).toFixed(2)) : 0;
            const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;

            // [P0-04] Strict OOS isolation: when autoTrainEndIdx is set, evaluate Auto mode
            // strictly on trades BOTH entered AND closed inside [0, autoTrainEndIdx - 1]
            const trainEnd = (opts && Number.isFinite(Number(opts.autoTrainEndIdx)) && Number(opts.autoTrainEndIdx) > 0)
                ? Math.floor(Number(opts.autoTrainEndIdx))
                : null;
            const trainClosed = trainEnd !== null
                ? closedTrades.filter((t) => Number.isFinite(t.entryIdx) && Number.isFinite(t.exitIdx) && t.entryIdx < trainEnd && t.exitIdx < trainEnd)
                : closedTrades;
            const trainTotal = trainClosed.length;
            const trainWins = trainClosed.filter((t) => t.t1Hit).length;
            const trainAvgR = trainTotal > 0 ? Number((trainClosed.reduce((s, t) => s + t.realizedR, 0) / trainTotal).toFixed(2)) : 0;
            const trainWinRate = trainTotal > 0 ? Math.round((trainWins / trainTotal) * 100) : 0;

            return {
                modeKey: modeCfg.key,
                modeLabel: modeCfg.label,
                bslPools: bslPools.filter((p) => !p.swept).slice(-3),
                sslPools: sslPools.filter((p) => !p.swept).slice(-3),
                signals: signals.slice(-12),
                allSignals: signals,
                skips: skips.slice(-10),
                activeTrade: activeTr,
                total, wins, winRate, avgR,
                trainTotal, trainWins, trainWinRate, trainAvgR,
                latestSignal: signals.length ? signals[signals.length - 1] : null,
            };
        };

        const modeKeys = ['aggressive', 'balanced', 'conservative'];
        const byMode = {};
        for (const k of modeKeys) byMode[k] = runMode(SMC_SWEEP_MODES[k]);

        const isOosStrictAuto = !!(opts && Number.isFinite(Number(opts.autoTrainEndIdx)) && Number(opts.autoTrainEndIdx) > 0);
        let chosenKey = state.smcSweepMode;
        if (chosenKey === 'auto' || !byMode[chosenKey]) {
            const elig = modeKeys.map((k) => byMode[k]).filter((r) => (isOosStrictAuto ? r.trainTotal : r.total) >= 2);
            if (elig.length) {
                elig.sort((a, b) => isOosStrictAuto
                    ? (b.trainAvgR - a.trainAvgR || b.trainWinRate - a.trainWinRate)
                    : (b.avgR - a.avgR || b.winRate - a.winRate));
                chosenKey = elig[0].modeKey;
            } else {
                chosenKey = 'balanced';
            }
        }

        return {
            selectedKey: chosenKey,
            isAuto: state.smcSweepMode === 'auto',
            autoSelectionScope: isOosStrictAuto ? 'IS_CLOSED_ONLY' : 'FULL_HISTORY',
            selected: byMode[chosenKey],
            byMode,
            orderflowDelta,
            lastClose,
        };
    }

    // =========================================================================
    // 9. Key Level Confluence & Target Zones Engine (Non-Repainting Causal)
    //    - 4 Price Sources + Dual-Nature Filter (Price-Printed >=1 & Formula/Psych >=1)
    //    - ATR(14) x 0.35 Clustering + Transparent Scoring (18pt/src + 8pt HTF + 6pt Swing)
    //    - Adaptive KRX/USD Round Numbers + 3 Pivot Formulas (Traditional/Fibonacci/Camarilla)
    //    - Hold (Wick Rejection) & Breakout (Body Break) Signals + Vol >= 0.9x Avg20
    //    - 3-Tier Split TP (50/30/20%) + Snap TP2 + TP1->BE + Time Exit + 4-Profile Auto
    // =========================================================================
    const KLC_PROFILES = {
        balanced: { key: 'balanced', label: 'Balanced', minScore: 36, minSrc: 2, wickMin: 0.35, bodyMin: 0.50, volMult: 0.90, slMult: 1.00, tpScale: 1.00, timeExit: 60, swingLen: 10 },
        strict:   { key: 'strict',   label: 'Strict 3×', minScore: 54, minSrc: 3, wickMin: 0.40, bodyMin: 0.55, volMult: 1.05, slMult: 1.00, tpScale: 1.00, timeExit: 60, swingLen: 10 },
        scalp:    { key: 'scalp',    label: 'Scalp Fast', minScore: 36, minSrc: 2, wickMin: 0.30, bodyMin: 0.45, volMult: 0.80, slMult: 0.75, tpScale: 0.75, timeExit: 40, swingLen: 6 },
        swing:    { key: 'swing',    label: 'Swing Wide', minScore: 44, minSrc: 2, wickMin: 0.38, bodyMin: 0.55, volMult: 0.95, slMult: 1.50, tpScale: 1.50, timeExit: 80, swingLen: 14 },
    };

    // [v232 P1-12] Precision-preserving axis/crosshair formatter for sub-$1 US & sub-1000 KRW crypto
    function fmtAxisPrice(v, isOv) {
        if (!Number.isFinite(v)) return '-';
        const a = Math.abs(v);
        if (isOv) {
            if (a > 0 && a < 0.1) return v.toFixed(5);
            if (a > 0 && a < 1) return v.toFixed(4);
            return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        const isCryp = String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-');
        if ((isCryp || a < 100) && a > 0 && a < 1000) {
            if (a < 0.1) return v.toFixed(5);
            if (a < 10) return v.toFixed(4);
            return v.toFixed(2);
        }
        return Math.round(v).toLocaleString('ko-KR');
    }

    function getAdaptiveRoundStep(price, isOverseas) {
        if (isOverseas) {
            if (price < 0.1) return 0.01;
            if (price < 1) return 0.1;
            if (price < 5) return 0.5;
            if (price < 20) return 1;
            if (price < 100) return 5;
            if (price < 300) return 10;
            if (price < 800) return 25;
            if (price < 2500) return 50;
            return 100;
        }
        if (price < 0.01) return 0.001;
        if (price < 0.1) return 0.01;
        if (price < 1) return 0.1;
        if (price < 10) return 1;
        if (price < 100) return 10;
        if (price < 1000) return 100;
        if (price < 5000) return 500;
        if (price < 15000) return 1000;
        if (price < 50000) return 5000;
        if (price < 200000) return 10000;
        if (price < 1000000) return 50000;
        return 100000;
    }

    function fmtRoundLbl(val, isOverseas) {
        if (isOverseas) return `RN $${val >= 1000 ? (val / 1000).toFixed(1) + 'K' : val}`;
        if (val < 1000) {
            return `RN ${val < 1 ? val.toFixed(3) : (Number.isInteger(val) ? val : val.toFixed(1))}원`;
        }
        if (val >= 10000) {
            const man = val / 10000;
            return `RN ${Number.isInteger(man) ? man : man.toFixed(1)}만`;
        }
        return `RN ${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}천`;
    }

    function calcPivotLevels(hi, lo, cl, formula, prefix, isHtf) {
        if (!(hi > 0 && lo > 0 && cl > 0 && hi >= lo)) return [];
        const pp = (hi + lo + cl) / 3;
        const rng = hi - lo;
        const out = [{ price: pp, label: `${prefix}PP`, nature: 'formula', isHtf }];
        if (formula === 'fibonacci') {
            out.push({ price: pp + rng * 0.382, label: `${prefix}R1`, nature: 'formula', isHtf });
            out.push({ price: pp - rng * 0.382, label: `${prefix}S1`, nature: 'formula', isHtf });
            out.push({ price: pp + rng * 0.618, label: `${prefix}R2`, nature: 'formula', isHtf });
            out.push({ price: pp - rng * 0.618, label: `${prefix}S2`, nature: 'formula', isHtf });
        } else if (formula === 'camarilla') {
            out.push({ price: cl + rng * 1.1 / 4, label: `${prefix}R1`, nature: 'formula', isHtf });
            out.push({ price: cl - rng * 1.1 / 4, label: `${prefix}S1`, nature: 'formula', isHtf });
            out.push({ price: cl + rng * 1.1 / 2, label: `${prefix}R2`, nature: 'formula', isHtf });
            out.push({ price: cl - rng * 1.1 / 2, label: `${prefix}S2`, nature: 'formula', isHtf });
        } else {
            out.push({ price: 2 * pp - lo, label: `${prefix}R1`, nature: 'formula', isHtf });
            out.push({ price: 2 * pp - hi, label: `${prefix}S1`, nature: 'formula', isHtf });
            out.push({ price: pp + rng, label: `${prefix}R2`, nature: 'formula', isHtf });
            out.push({ price: pp - rng, label: `${prefix}S2`, nature: 'formula', isHtf });
        }
        return out.filter((lv) => lv.price > 0 && Number.isFinite(lv.price));
    }

    function buildKlcZones(refPrice, atrVal, prevA, prevB, recentSH, recentSL, isIntraday, isOverseas) {
        if (!(refPrice > 0) || !(atrVal > 0)) return [];
        const cands = [];
        const formula = state.klcPivotFormula || 'traditional';

        if (prevA) {
            const pA = isIntraday ? 'PD' : 'PW';
            const htfA = !isIntraday;
            cands.push({ price: prevA.hi, label: `${pA}H`, nature: 'price', isHtf: htfA, isSwing: false });
            cands.push({ price: prevA.lo, label: `${pA}L`, nature: 'price', isHtf: htfA, isSwing: false });
            cands.push({ price: prevA.cl, label: `${pA}C`, nature: 'price', isHtf: htfA, isSwing: false });
            const pivA = calcPivotLevels(prevA.hi, prevA.lo, prevA.cl, formula, isIntraday ? '' : 'W.', htfA);
            for (const lv of pivA) cands.push(lv);
        }
        if (prevB) {
            const pB = isIntraday ? 'PW' : 'PM';
            cands.push({ price: prevB.hi, label: `${pB}H`, nature: 'price', isHtf: true, isSwing: false });
            cands.push({ price: prevB.lo, label: `${pB}L`, nature: 'price', isHtf: true, isSwing: false });
            const pivB = calcPivotLevels(prevB.hi, prevB.lo, prevB.cl, formula, isIntraday ? 'W.' : 'M.', true);
            // Keep PP, R1, S1 from higher period to avoid over-crowding
            for (const lv of pivB.slice(0, 3)) cands.push(lv);
        }
        (recentSH || []).forEach((p) => {
            if (p > 0) cands.push({ price: p, label: 'Swing H', nature: 'price', isHtf: false, isSwing: true });
        });
        (recentSL || []).forEach((p) => {
            if (p > 0) cands.push({ price: p, label: 'Swing L', nature: 'price', isHtf: false, isSwing: true });
        });
        if (state.klcRoundNum) {
            const step = getAdaptiveRoundStep(refPrice, isOverseas);
            const base = Math.round(refPrice / step) * step;
            for (let k = -3; k <= 3; k++) {
                const v = base + k * step;
                if (v > 0) {
                    cands.push({ price: v, label: fmtRoundLbl(v, isOverseas), nature: 'formula', isHtf: false, isSwing: false });
                }
            }
        }

        if (cands.length < 2) return [];
        cands.sort((a, b) => a.price - b.price);

        const tol = Math.max(atrVal * 0.35, refPrice * 0.003);
        const clusters = [];
        let cur = [cands[0]];
        for (let i = 1; i < cands.length; i++) {
            if (cands[i].price - cur[0].price <= tol) {
                cur.push(cands[i]);
            } else {
                clusters.push(cur);
                cur = [cands[i]];
            }
        }
        clusters.push(cur);

        const zones = [];
        const pad = Math.max(atrVal * 0.09, refPrice * 0.0012);
        for (const cl of clusters) {
            if (cl.length < 2) continue;
            // Deduplicate identical labels inside same cluster
            const seen = new Set();
            const uniq = [];
            for (const item of cl) {
                if (seen.has(item.label)) continue;
                seen.add(item.label);
                uniq.push(item);
            }
            if (uniq.length < 2) continue;
            const hasPrice = uniq.some((u) => u.nature === 'price');
            const hasFormula = uniq.some((u) => u.nature === 'formula');
            if (!hasPrice || !hasFormula) continue; // Dual-Nature Rule

            let minP = Infinity, maxP = -Infinity, sumP = 0;
            let hasHtf = false, hasSwing = false;
            for (const u of uniq) {
                if (u.price < minP) minP = u.price;
                if (u.price > maxP) maxP = u.price;
                sumP += u.price;
                if (u.isHtf) hasHtf = true;
                if (u.isSwing) hasSwing = true;
            }
            const mid = sumP / uniq.length;
            const lo = minP - pad;
            const hi = maxP + pad;
            const score = uniq.length * 18 + (hasHtf ? 8 : 0) + (hasSwing ? 6 : 0);
            const role = (refPrice >= lo && refPrice <= hi) ? 'test' : (mid > refPrice ? 'res' : 'sup');
            zones.push({
                lo,
                hi,
                mid,
                count: uniq.length,
                score,
                hasHtf,
                hasSwing,
                labels: uniq.map((u) => u.label),
                role,
                dist: Math.abs(mid - refPrice),
            });
        }

        zones.sort((a, b) => a.dist - b.dist);
        return zones.slice(0, 6);
    }

    function computeKeyLevelConfluence(candles, tfMeta, isOverseas, opts = {}) {
        if (!Array.isArray(candles) || candles.length < 35) return null;
        const n = candles.length;
        const atrArr = computeAtrSeries(candles, 14);
        const last = candles[n - 1];
        const lastClose = Number(last.close) || 0;
        if (lastClose <= 0) return null;

        const tfCode = String((tfMeta && tfMeta.code) || state.timeframe || '1D');
        // [v243 Z04] Case-sensitive m/h check so Monthly '1M' is never treated as intraday
        const isIntraday = /^\d+[mhH]$/.test(tfCode);

        // Precompute 20-bar average volume
        const avgVol20 = new Array(n).fill(0);
        let vSum = 0;
        for (let i = 0; i < n; i++) {
            vSum += Number(candles[i].volume) || 0;
            if (i >= 20) vSum -= Number(candles[i - 20].volume) || 0;
            avgVol20[i] = vSum / Math.min(20, i + 1);
        }

        // Precompute causal Period A (Day on intraday / Week on daily) & Period B (Week on intraday / Month on daily)
        const prevAArr = new Array(n).fill(null);
        const prevBArr = new Array(n).fill(null);
        let curA = null, lastA = null;
        let curB = null, lastB = null;
        for (let i = 0; i < n; i++) {
            const parts = candleTimeToDateParts(candles[i].time, isOverseas);
            const h = Number(candles[i].high) || 0;
            const l = Number(candles[i].low) || 0;
            const cl = Number(candles[i].close) || 0;
            const keyA = parts ? (isIntraday ? parts.dayKey : parts.weekKey) : `idx_${Math.floor(i / 5)}`;
            const keyB = parts ? (isIntraday ? parts.weekKey : parts.monthKey) : `idx_${Math.floor(i / 20)}`;

            if (!curA) {
                curA = { key: keyA, hi: h, lo: l, cl };
            } else if (curA.key !== keyA) {
                lastA = { ...curA };
                curA = { key: keyA, hi: h, lo: l, cl };
            } else {
                if (h > curA.hi) curA.hi = h;
                if (l > 0 && l < curA.lo) curA.lo = l;
                curA.cl = cl;
            }

            if (!curB) {
                curB = { key: keyB, hi: h, lo: l, cl };
            } else if (curB.key !== keyB) {
                lastB = { ...curB };
                curB = { key: keyB, hi: h, lo: l, cl };
            } else {
                if (h > curB.hi) curB.hi = h;
                if (l > 0 && l < curB.lo) curB.lo = l;
                curB.cl = cl;
            }
            prevAArr[i] = lastA;
            prevBArr[i] = lastB;
        }

        // Helper: causal confirmed recent 2 Swing Highs & 2 Swing Lows for a given swingLen
        const buildSwingsCache = (swLen) => {
            const shAt = new Array(n);
            const slAt = new Array(n);
            const sh = [];
            const sl = [];
            for (let i = 0; i < n; i++) {
                if (i >= swLen * 2) {
                    const p = i - swLen;
                    const pH = Number(candles[p].high) || 0;
                    const pL = Number(candles[p].low) || 0;
                    let isH = true, isL = true;
                    for (let k = p - swLen; k <= p + swLen; k++) {
                        if (k === p) continue;
                        if (k < p ? candles[k].high >= pH : candles[k].high > pH) isH = false;
                        if (k < p ? candles[k].low <= pL : candles[k].low < pL) isL = false;
                        if (!isH && !isL) break;
                    }
                    if (isH && pH > 0) { sh.push(pH); if (sh.length > 2) sh.shift(); }
                    if (isL && pL > 0) { sl.push(pL); if (sl.length > 2) sl.shift(); }
                }
                shAt[i] = sh.slice();
                slAt[i] = sl.slice();
            }
            return { shAt, slAt };
        };

        const swingsByLen = {
            6: buildSwingsCache(6),
            10: buildSwingsCache(10),
            14: buildSwingsCache(14),
        };

        const runProfile = (prof) => {
            const { shAt, slAt } = swingsByLen[prof.swingLen] || swingsByLen[10];
            const useFull = !!(opts && (opts.fullHistory || Number(opts.autoTrainEndIdx) > 0));
            const startBar = useFull ? 22 : Math.max(22, n - 240);
            const closedTrades = [];
            const signals = [];
            let activeTr = null;
            let cachedZones = [];
            let lastKeySig = '';
            let lastAnchorPx = 0;

            for (let i = startBar; i < n; i++) {
                const c = candles[i];
                const prev = candles[i - 1];
                const atr = atrArr[i] || (Number(c.close) * 0.02);
                const pA = prevAArr[i];
                const pB = prevBArr[i];
                const rSH = shAt[i];
                const rSL = slAt[i];
                const keySig = `${pA ? pA.key : ''}|${pB ? pB.key : ''}|${rSH.join(',')}|${rSL.join(',')}`;
                if (keySig !== lastKeySig || Math.abs(c.close - lastAnchorPx) > atr * 1.4 || !cachedZones.length) {
                    cachedZones = buildKlcZones(c.close, atr, pA, pB, rSH, rSL, isIntraday, isOverseas);
                    lastKeySig = keySig;
                    lastAnchorPx = c.close;
                }

                // 1) Manage active trade
                if (activeTr) {
                    const isLong = activeTr.dir === 'long';
                    const slHit = isLong ? (c.low <= activeTr.curSL) : (c.high >= activeTr.curSL);
                    const t1HitNow = !activeTr.t1Hit && (isLong ? (c.high >= activeTr.tp1) : (c.low <= activeTr.tp1));
                    const t2HitNow = !activeTr.t2Hit && (isLong ? (c.high >= activeTr.tp2) : (c.low <= activeTr.tp2));
                    const t3HitNow = !activeTr.t3Hit && (isLong ? (c.high >= activeTr.tp3) : (c.low <= activeTr.tp3));

                    if (slHit) {
                        const rem = activeTr.t2Hit ? 0.2 : (activeTr.t1Hit ? 0.5 : 1.0);
                        const slR = activeTr.t1Hit ? 0 : -1.0;
                        activeTr.realizedR += rem * slR;
                        activeTr.status = activeTr.t1Hit ? 'be_stop' : 'stop';
                        activeTr.outcomeLabel = activeTr.t1Hit
                            ? `${activeTr.realizedR >= 0 ? '+' : ''}${activeTr.realizedR.toFixed(1)}R BE`
                            : `-1.0R Stop`;
                        activeTr.exitIdx = i;
                        activeTr.exitTime = c.time;
                        activeTr.exitPrice = activeTr.curSL;
                        closedTrades.push(activeTr);
                        activeTr = null;
                        continue;
                    }
                    if (t1HitNow) {
                        activeTr.t1Hit = true;
                        activeTr.realizedR += 0.5 * activeTr.r1;
                        activeTr.curSL = activeTr.entry; // Move SL to Breakeven!
                        activeTr.status = 't1_hit';
                    }
                    if (t2HitNow && activeTr.t1Hit) {
                        activeTr.t2Hit = true;
                        activeTr.realizedR += 0.3 * activeTr.r2;
                        activeTr.status = 't2_hit';
                    }
                    if (t3HitNow && activeTr.t2Hit) {
                        activeTr.t3Hit = true;
                        activeTr.realizedR += 0.2 * activeTr.r3;
                        activeTr.status = 'tp3';
                        activeTr.outcomeLabel = `+${activeTr.realizedR.toFixed(1)}R TP3`;
                        activeTr.exitIdx = i;
                        activeTr.exitTime = c.time;
                        activeTr.exitPrice = activeTr.tp3;
                        closedTrades.push(activeTr);
                        activeTr = null;
                        continue;
                    }
                    if ((i - activeTr.entryIdx) >= prof.timeExit) {
                        const rem = activeTr.t2Hit ? 0.2 : (activeTr.t1Hit ? 0.5 : 1.0);
                        const curR = isLong
                            ? (c.close - activeTr.entry) / activeTr.riskDist
                            : (activeTr.entry - c.close) / activeTr.riskDist;
                        activeTr.realizedR += rem * curR;
                        activeTr.status = 'time_exit';
                        activeTr.outcomeLabel = `${activeTr.realizedR >= 0 ? '+' : ''}${activeTr.realizedR.toFixed(1)}R Time`;
                        activeTr.exitIdx = i;
                        activeTr.exitTime = c.time;
                        activeTr.exitPrice = c.close;
                        closedTrades.push(activeTr);
                        activeTr = null;
                        continue;
                    }
                    continue; // Single active trade rule
                }

                // 2) Evaluate new signal on candle close
                const rng = Math.max(1e-9, (Number(c.high) || 0) - (Number(c.low) || 0));
                const body = Math.abs(c.close - c.open);
                const lowerWick = Math.min(c.open, c.close) - c.low;
                const upperWick = c.high - Math.max(c.open, c.close);
                const volOk = !(avgVol20[i] > 0) || ((Number(c.volume) || 0) >= avgVol20[i] * prof.volMult);
                if (!volOk) continue;

                let chosenSig = null;
                for (const z of cachedZones) {
                    if (z.count < prof.minSrc || z.score < prof.minScore) continue;
                    // Hold signals
                    if (state.klcTradeMode !== 'breakout') {
                        if (c.low <= z.hi && c.low >= z.lo - atr * 0.5 && c.close > z.hi && c.close > c.open && (lowerWick / rng) >= prof.wickMin) {
                            chosenSig = { kind: 'Hold', dir: 'long', zone: z, alertOnly: false };
                            break;
                        }
                        if (c.high >= z.lo && c.high <= z.hi + atr * 0.5 && c.close < z.lo && c.close < c.open && (upperWick / rng) >= prof.wickMin) {
                            chosenSig = { kind: 'Hold', dir: 'short', zone: z, alertOnly: state.klcDirMode === 'stock' };
                            break;
                        }
                    }
                    // Breakout signals
                    if (state.klcTradeMode !== 'hold') {
                        if (prev.close <= z.hi && c.close >= z.hi + atr * 0.10 && c.close > c.open && (body / rng) >= prof.bodyMin) {
                            chosenSig = { kind: 'Breakout', dir: 'long', zone: z, alertOnly: false };
                            break;
                        }
                        if (prev.close >= z.lo && c.close <= z.lo - atr * 0.10 && c.close < c.open && (body / rng) >= prof.bodyMin) {
                            chosenSig = { kind: 'Breakout', dir: 'short', zone: z, alertOnly: state.klcDirMode === 'stock' };
                            break;
                        }
                    }
                }

                if (!chosenSig) continue;
                signals.push({
                    time: c.time,
                    dir: chosenSig.dir,
                    kind: chosenSig.kind,
                    count: chosenSig.zone.count,
                    score: chosenSig.zone.score,
                    high: c.high,
                    low: c.low,
                    alertOnly: chosenSig.alertOnly,
                });

                if (chosenSig.alertOnly) continue; // Stock spot mode: resistance alert only, no short trade

                const isLong = chosenSig.dir === 'long';
                const entry = c.close;
                const rawSl = isLong
                    ? Math.min(chosenSig.zone.lo, c.low) - atr * 0.25 * prof.slMult
                    : Math.max(chosenSig.zone.hi, c.high) + atr * 0.25 * prof.slMult;
                let riskDist = Math.abs(entry - rawSl);
                const minDist = atr * 0.5 * prof.slMult;
                const maxDist = atr * 3.0 * prof.slMult;
                riskDist = Math.max(minDist, Math.min(maxDist, riskDist));
                if (!(riskDist > 0)) continue;

                const sl = isLong ? (entry - riskDist) : (entry + riskDist);
                const r1 = 1.0 * prof.tpScale;
                let r2 = 2.0 * prof.tpScale;
                const r3 = 3.0 * prof.tpScale;
                const tp1 = isLong ? (entry + riskDist * r1) : (entry - riskDist * r1);
                let tp2 = isLong ? (entry + riskDist * r2) : (entry - riskDist * r2);
                const tp3 = isLong ? (entry + riskDist * r3) : (entry - riskDist * r3);
                let snappedTp2 = false;

                // Snap TP2 before opposing confluence zone if strictly between TP1 and TP3
                if (state.klcSnapTp2) {
                    const oppZones = cachedZones.filter((oz) => oz !== chosenSig.zone && (
                        isLong ? (oz.lo > tp1 && oz.lo < tp3) : (oz.hi < tp1 && oz.hi > tp3)
                    ));
                    if (oppZones.length) {
                        oppZones.sort((a, b) => isLong ? (a.lo - b.lo) : (b.hi - a.hi));
                        const snappedPx = isLong ? (oppZones[0].lo - atr * 0.05) : (oppZones[0].hi + atr * 0.05);
                        if (isLong ? (snappedPx > tp1 && snappedPx < tp2) : (snappedPx < tp1 && snappedPx > tp2)) {
                            tp2 = snappedPx;
                            r2 = Math.abs(tp2 - entry) / riskDist;
                            snappedTp2 = true;
                        }
                    }
                }

                activeTr = {
                    dir: chosenSig.dir,
                    kind: chosenSig.kind,
                    count: chosenSig.zone.count,
                    score: chosenSig.zone.score,
                    entryIdx: i,
                    entryTime: c.time,
                    entry,
                    initSL: sl,
                    curSL: sl,
                    riskDist,
                    tp1, tp2, tp3,
                    r1: Number(r1.toFixed(2)),
                    r2: Number(r2.toFixed(2)),
                    r3: Number(r3.toFixed(2)),
                    snappedTp2,
                    t1Hit: false, t2Hit: false, t3Hit: false,
                    realizedR: 0,
                    status: 'active',
                    outcomeLabel: '',
                    exitTime: null,
                    exitPrice: null,
                };
            }

            // Latest current-bar confluence zones (for live chart rendering)
            const curAtr = atrArr[n - 1] || (lastClose * 0.02);
            const liveZones = buildKlcZones(
                lastClose, curAtr, prevAArr[n - 1], prevBArr[n - 1],
                shAt[n - 1], slAt[n - 1], isIntraday, isOverseas
            );

            const total = closedTrades.length;
            const wins = closedTrades.filter((t) => t.realizedR > 0).length;
            const sumR = closedTrades.reduce((acc, t) => acc + t.realizedR, 0);
            const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
            const avgR = total > 0 ? Number((sumR / total).toFixed(2)) : 0;

            // [P0-04] Strict OOS isolation for KLC Auto profile selection:
            // use ONLY trades entered AND closed strictly inside [0, autoTrainEndIdx - 1]
            const trainEnd = (opts && Number.isFinite(Number(opts.autoTrainEndIdx)) && Number(opts.autoTrainEndIdx) > 0)
                ? Math.floor(Number(opts.autoTrainEndIdx))
                : null;
            const trainClosed = trainEnd !== null
                ? closedTrades.filter((t) => Number.isFinite(t.entryIdx) && Number.isFinite(t.exitIdx) && t.entryIdx < trainEnd && t.exitIdx < trainEnd)
                : closedTrades;
            const trainTradesCount = trainClosed.length;
            const trainWins = trainClosed.filter((t) => t.realizedR > 0).length;
            const trainSumR = trainClosed.reduce((acc, t) => acc + t.realizedR, 0);
            const trainWinRate = trainTradesCount > 0 ? Math.round((trainWins / trainTradesCount) * 100) : 0;
            const trainAvgR = trainTradesCount > 0 ? Number((trainSumR / trainTradesCount).toFixed(2)) : 0;

            return {
                profileKey: prof.key,
                profileLabel: prof.label,
                tradesCount: total,
                wins,
                winRate,
                avgR,
                trainTradesCount,
                trainWins,
                trainWinRate,
                trainAvgR,
                activeTrade: activeTr,
                closedTrades: closedTrades.slice(-3),
                signals: signals.slice(-14),
                allSignals: signals,
                zones: liveZones,
            };
        };

        const profileKeys = ['balanced', 'strict', 'scalp', 'swing'];
        const resultsByProfile = {};
        for (const k of profileKeys) {
            resultsByProfile[k] = runProfile(KLC_PROFILES[k]);
        }

        const isOosStrictAuto = !!(opts && Number.isFinite(Number(opts.autoTrainEndIdx)) && Number(opts.autoTrainEndIdx) > 0);
        let selectedKey = state.klcProfile;
        if (selectedKey === 'auto' || !resultsByProfile[selectedKey]) {
            const eligible = profileKeys
                .map((k) => resultsByProfile[k])
                .filter((r) => (isOosStrictAuto ? r.trainTradesCount : r.tradesCount) >= 3);
            if (eligible.length) {
                eligible.sort((a, b) => isOosStrictAuto
                    ? (b.trainAvgR - a.trainAvgR || b.trainWinRate - a.trainWinRate)
                    : (b.avgR - a.avgR || b.winRate - a.winRate));
                selectedKey = eligible[0].profileKey;
            } else {
                selectedKey = 'balanced';
            }
        }

        const activeRes = resultsByProfile[selectedKey];
        const liveZones = activeRes.zones || [];
        const nearestRes = liveZones.find((z) => z.role === 'res') || null;
        const nearestSup = liveZones.find((z) => z.role === 'sup') || null;
        const testingZone = liveZones.find((z) => z.role === 'test') || null;

        return {
            selectedKey,
            isAuto: state.klcProfile === 'auto',
            selected: activeRes,
            stats: profileKeys.map((k) => ({
                key: k,
                label: resultsByProfile[k].profileLabel,
                tradesCount: resultsByProfile[k].tradesCount,
                winRate: resultsByProfile[k].winRate,
                avgR: resultsByProfile[k].avgR,
            })),
            zones: liveZones.slice(0, 4),
            nearestRes,
            nearestSup,
            testingZone,
            lastClose,
            isIntraday,
        };
    }

    // =========================================================================
    // 10. Market Matrix MTF 6-Panel Dashboard Engine (Zero Extra API on 1D->1W/1M)
    //     - HTF Candles + SMA(20/50/200) + Swing Anchored VWAP + HH/HL/LH/LL
    //     - RSI(14)+MA(9) | 4-Color MACD(12,26,9) | RTI(80/20) | ASI(+8/-8) | Range Osc(±100)
    //     - Explicit Closed(Confirmed) vs Live(Forming) Bar Distinction
    //     - Optional Main-Chart Linear Regression Channel (100±2σ) & EMA 89
    // =========================================================================
    const mtfDailyCache = new Map(); // code -> { ts, candles }
    let mtfFetchSeq = 0;

    function getMtfRank(code) {
        const c = String(code || '1D').trim();
        if (c === '1M' || c === 'month' || c === 'monthCandle') return 43200;
        if (c === '1Y' || c === 'year' || c === 'yearCandle') return 525600;
        if (c === '1W' || c === 'week' || c === 'weekCandle') return 10080;
        if (c === '1D' || c === 'day' || c === 'dayCandle' || c === '1d') return 1440;
        const mMatch = c.match(/^(\d+)m$/);
        if (mMatch) return Math.max(1, Number(mMatch[1]));
        const hMatch = c.match(/^(\d+)h$/i);
        if (hMatch) return Math.max(60, Number(hMatch[1]) * 60);
        return 1440;
    }

    function getAllowedMtfOptions(tfCode) {
        const curRank = getMtfRank(tfCode);
        const all = [
            { value: 'cur', label: `현재봉 (${getTfMeta(tfCode).label})`, rank: curRank },
            { value: '60m', label: '60분봉 (1H)', rank: 60 },
            { value: '1D', label: '일봉 (1D)', rank: 1440 },
            { value: '1W', label: '주봉 (1W)', rank: 10080 },
            { value: '1M', label: '월봉 (1M)', rank: 43200 },
            { value: '1Y', label: '연봉 (1Y)', rank: 525600 },
        ];
        return all.filter((o) => o.value === 'cur' || o.rank > curRank);
    }

    function resolveEffectiveMtf(tfCode, requested) {
        const curRank = getMtfRank(tfCode);
        const allowed = getAllowedMtfOptions(tfCode);
        if (requested && requested !== 'auto' && allowed.some((o) => o.value === requested)) {
            return requested;
        }
        // Smart default: intraday -> 1D, 1D -> 1W, 1W -> 1M, 1M/1Y -> cur
        if (curRank < 1440) return '1D';
        if (curRank === 1440) return '1W';
        if (curRank === 10080) return '1M';
        return 'cur';
    }

    function aggregateCandlesToTf(candles, targetTf, isOverseas = state.isOverseas) {
        if (!Array.isArray(candles) || !candles.length) return [];
        if (targetTf === 'cur') return candles.slice();
        const useUsSession = typeof isOverseas === 'boolean' ? isOverseas : (state.stock ? isUsStockSafe(state.stock) : !!state.isOverseas);
        const buckets = new Map();
        const order = [];
        for (let i = 0; i < candles.length; i++) {
            const c = candles[i];
            const o = Number(c.open), h = Number(c.high), l = Number(c.low), cl = Number(c.close), v = Number(c.volume) || 0;
            if (!(cl > 0)) continue;
            let key = '';
            let barTime = null;
            if (targetTf === '60m') {
                if (typeof c.time === 'number' && Number.isFinite(c.time)) {
                    const sec = c.time > 1e12 ? Math.floor(c.time / 1000) : Math.floor(c.time);
                    const bucketSec = Math.floor(sec / 3600) * 3600;
                    key = String(bucketSec);
                    barTime = bucketSec;
                } else {
                    const p = candleTimeToDateParts(c.time, useUsSession);
                    key = p ? p.dayKey : String(i);
                    barTime = key;
                }
            } else {
                const p = candleTimeToDateParts(c.time, useUsSession);
                if (!p) continue;
                key = targetTf === '1D' ? p.dayKey : (targetTf === '1W' ? p.weekKey : (targetTf === '1Y' ? p.yearKey : p.monthKey));
                barTime = key;
            }
            const cur = buckets.get(key);
            if (!cur) {
                const item = { time: barTime, endTime: c.time, open: o || cl, high: h || cl, low: l || cl, close: cl, volume: v };
                buckets.set(key, item);
                order.push(item);
            } else {
                if (h > cur.high) cur.high = h;
                if (l > 0 && l < cur.low) cur.low = l;
                cur.close = cl;
                cur.volume += v;
                cur.endTime = c.time;
            }
        }
        return order;
    }

    function computeEmaSeries(values, period) {
        const n = values.length;
        const out = new Array(n).fill(null);
        if (n < period || period < 1) return out;
        const k = 2 / (period + 1);
        let sum = 0;
        let validCnt = 0;
        let prevEma = null;
        for (let i = 0; i < n; i++) {
            const v = values[i];
            if (v == null || !Number.isFinite(v)) continue;
            if (prevEma === null) {
                sum += v;
                validCnt++;
                if (validCnt === period) {
                    prevEma = sum / period;
                    out[i] = prevEma;
                }
            } else {
                prevEma = v * k + prevEma * (1 - k);
                out[i] = prevEma;
            }
        }
        return out;
    }

    function computeSmaSeries(values, period) {
        const n = values.length;
        const out = new Array(n).fill(null);
        for (let i = period - 1; i < n; i++) {
            let sum = 0, cnt = 0;
            for (let j = i - period + 1; j <= i; j++) {
                const v = values[j];
                if (v != null && Number.isFinite(v)) { sum += v; cnt++; }
            }
            if (cnt === period) out[i] = sum / period;
        }
        return out;
    }

    function computeMtfIndicators(htfCandles, mainCandles, effectiveTf) {
        const n = Array.isArray(htfCandles) ? htfCandles.length : 0;
        const mainN = Array.isArray(mainCandles) ? mainCandles.length : 0;

        // Main-chart optional overlays (EMA 89 + 100-bar Linear Regression Channel ±2σ)
        const mainCloses = mainCandles.map((c) => Number(c.close) || 0);
        const mainEma89 = mainN >= 89 ? computeEmaSeries(mainCloses, 89) : null;
        let mainReg = null;
        if (mainN >= 30) {
            const rLen = Math.min(100, mainN);
            const rStart = mainN - rLen;
            let sx = 0, sy = 0, sxx = 0, sxy = 0;
            for (let j = 0; j < rLen; j++) {
                const y = mainCloses[rStart + j];
                sx += j; sy += y; sxx += j * j; sxy += j * y;
            }
            const denom = rLen * sxx - sx * sx;
            if (Math.abs(denom) > 1e-9) {
                const slope = (rLen * sxy - sx * sy) / denom;
                const intercept = (sy - slope * sx) / rLen;
                let sqErr = 0;
                for (let j = 0; j < rLen; j++) {
                    const diff = mainCloses[rStart + j] - (intercept + slope * j);
                    sqErr += diff * diff;
                }
                const sd = Math.sqrt(sqErr / rLen);
                const y1 = intercept;
                const y2 = intercept + slope * (rLen - 1);
                mainReg = {
                    t1: mainCandles[rStart].time,
                    t2: mainCandles[mainN - 1].time,
                    y1, y2,
                    up1: y1 + sd * 2, up2: y2 + sd * 2,
                    lo1: y1 - sd * 2, lo2: y2 - sd * 2,
                    slope,
                };
            }
        }

        if (n < 15) {
            return {
                effectiveTf,
                bars: n,
                insufficient: true,
                mainEma89,
                mainReg,
            };
        }

        const closes = htfCandles.map((c) => Number(c.close) || 0);
        const highs = htfCandles.map((c) => Number(c.high) || 0);
        const lows = htfCandles.map((c) => Number(c.low) || 0);

        // 1) Panel 1: SMA 20/50/200 + Causal Swing HH/HL/LH/LL + Swing Anchored VWAP
        const sma20 = computeSmaSeries(closes, 20);
        const sma50 = computeSmaSeries(closes, 50);
        const sma200 = computeSmaSeries(closes, 200);

        const swLen = n >= 60 ? 5 : 3;
        const swingLabels = [];
        const pivotResets = new Set();
        let lastSH = null, lastSL = null;
        for (let i = swLen * 2; i < n; i++) {
            const p = i - swLen;
            let isH = true, isL = true;
            for (let k = p - swLen; k <= p + swLen; k++) {
                if (k === p) continue;
                if (k < p ? highs[k] >= highs[p] : highs[k] > highs[p]) isH = false;
                if (k < p ? lows[k] <= lows[p] : lows[k] < lows[p]) isL = false;
                if (!isH && !isL) break;
            }
            if (isH) {
                const tag = lastSH == null ? 'H' : (highs[p] >= lastSH ? 'HH' : 'LH');
                lastSH = highs[p];
                swingLabels.push({ idx: p, kind: 'high', tag, price: highs[p] });
                pivotResets.add(p);
            }
            if (isL) {
                const tag = lastSL == null ? 'L' : (lows[p] >= lastSL ? 'HL' : 'LL');
                lastSL = lows[p];
                swingLabels.push({ idx: p, kind: 'low', tag, price: lows[p] });
                pivotResets.add(p);
            }
        }

        // Swing Anchored VWAP (resets at each swing pivot; adaptive EMA fallback if volume=0)
        const swingVwap = new Array(n).fill(null);
        let cumPV = 0, cumV = 0, adaptPx = closes[0];
        for (let i = 0; i < n; i++) {
            const tp = (highs[i] + lows[i] + closes[i]) / 3;
            const vol = Number(htfCandles[i].volume) || 0;
            if (pivotResets.has(i)) {
                cumPV = 0; cumV = 0; adaptPx = tp;
            }
            if (vol > 0) {
                cumPV += tp * vol;
                cumV += vol;
                const rawV = cumPV / cumV;
                adaptPx = adaptPx * 0.8 + rawV * 0.2;
                swingVwap[i] = adaptPx;
            } else {
                adaptPx = adaptPx * 0.9 + tp * 0.1;
                swingVwap[i] = adaptPx;
            }
        }

        // 2) Panel 2: Wilder RSI(14) + SMA(9)
        const rsi = new Array(n).fill(null);
        let avgGain = 0, avgLoss = 0;
        const rsiP = 14;
        for (let i = 1; i < n; i++) {
            const diff = closes[i] - closes[i - 1];
            const g = diff > 0 ? diff : 0;
            const l = diff < 0 ? -diff : 0;
            if (i <= rsiP) {
                avgGain += g; avgLoss += l;
                if (i === rsiP) {
                    avgGain /= rsiP; avgLoss /= rsiP;
                    rsi[i] = (avgGain === 0 && avgLoss === 0) ? 50 : (avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss)));
                }
            } else {
                avgGain = (avgGain * (rsiP - 1) + g) / rsiP;
                avgLoss = (avgLoss * (rsiP - 1) + l) / rsiP;
                rsi[i] = (avgGain === 0 && avgLoss === 0) ? 50 : (avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss)));
            }
        }
        const rsiSig = computeSmaSeries(rsi, 9);
        // Auto RSI Divergence detector (confirmed 3-bar swing pivots on closed bars)
        const rsiDivs = [];
        const pivL = 3;
        const lowPivs = [], highPivs = [];
        for (let i = pivL + 14; i < n - pivL; i++) {
            if (rsi[i] == null) continue;
            let isLo = true, isHi = true;
            for (let k = 1; k <= pivL; k++) {
                if (lows[i] > lows[i - k] || lows[i] >= lows[i + k]) isLo = false;
                if (highs[i] < highs[i - k] || highs[i] <= highs[i + k]) isHi = false;
            }
            if (isLo) lowPivs.push({ idx: i, px: lows[i], r: rsi[i] });
            if (isHi) highPivs.push({ idx: i, px: highs[i], r: rsi[i] });
        }
        for (let k = 1; k < lowPivs.length; k++) {
            const a = lowPivs[k - 1], b = lowPivs[k];
            const dist = b.idx - a.idx;
            if (dist >= 4 && dist <= 48 && b.px < a.px && b.r > a.r + 2.0 && a.r <= 46) {
                rsiDivs.push({ type: 'bull', i1: a.idx, i2: b.idx, r1: a.r, r2: b.r });
            }
        }
        for (let k = 1; k < highPivs.length; k++) {
            const a = highPivs[k - 1], b = highPivs[k];
            const dist = b.idx - a.idx;
            if (dist >= 4 && dist <= 48 && b.px > a.px && b.r < a.r - 2.0 && a.r >= 54) {
                rsiDivs.push({ type: 'bear', i1: a.idx, i2: b.idx, r1: a.r, r2: b.r });
            }
        }
        rsiDivs.sort((x, y) => x.i2 - y.i2);
        const rsiLatestDiv = rsiDivs.length ? rsiDivs[rsiDivs.length - 1] : null;

        // 3) Panel 3: MACD (12, 26, 9) + 4-Color Histogram + Custom Cross Dots & Dynamic Color
        const ema12 = computeEmaSeries(closes, 12);
        const ema26 = computeEmaSeries(closes, 26);
        const macdLine = closes.map((_, i) => (ema12[i] != null && ema26[i] != null) ? (ema12[i] - ema26[i]) : null);
        const macdSig = computeEmaSeries(macdLine, 9);
        const macdHist = macdLine.map((m, i) => (m != null && macdSig[i] != null) ? (m - macdSig[i]) : null);
        const macdCrosses = [];
        for (let i = 1; i < n; i++) {
            const pm = macdLine[i - 1], ps = macdSig[i - 1];
            const cm = macdLine[i], cs = macdSig[i];
            if (pm == null || ps == null || cm == null || cs == null) continue;
            if (pm <= ps && cm > cs) {
                macdCrosses.push({ idx: i, type: 'gold', aboveZero: cm >= 0, val: cm });
            } else if (pm >= ps && cm < cs) {
                macdCrosses.push({ idx: i, type: 'dead', aboveZero: cm >= 0, val: cm });
            }
        }
        const macdLatestCross = macdCrosses.length ? macdCrosses[macdCrosses.length - 1] : null;

        // 4) Panel 4: RTI (Relative Trend Index, fixed causal 20-bar range position 0..100 + SMA 9)
        const rtiRaw = new Array(n).fill(null);
        const rtiLen = 20;
        for (let i = rtiLen - 1; i < n; i++) {
            let hi = -Infinity, lo = Infinity, sum = 0;
            for (let j = i - rtiLen + 1; j <= i; j++) {
                if (highs[j] > hi) hi = highs[j];
                if (lows[j] < lo) lo = lows[j];
                sum += closes[j];
            }
            const mean = sum / rtiLen;
            let sq = 0;
            for (let j = i - rtiLen + 1; j <= i; j++) sq += (closes[j] - mean) ** 2;
            const sd = Math.sqrt(sq / rtiLen);
            const upper = (hi + (mean + sd * 2)) / 2;
            const lower = (lo + (mean - sd * 2)) / 2;
            const span = upper - lower;
            rtiRaw[i] = span > 1e-9 ? ((closes[i] - lower) / span) * 100 : 50;
        }
        const rti = computeEmaSeries(rtiRaw, 3);
        const rtiSig = computeSmaSeries(rti, 9);

        // 5) Panel 5: ASI (Adaptive Strength / Return Z-Score Index, fixed causal retLen=10 + EMA 9)
        const asiRaw = new Array(n).fill(null);
        const retLen = 10;
        const rets = new Array(n).fill(null);
        for (let i = retLen; i < n; i++) {
            if (closes[i - retLen] > 0) rets[i] = ((closes[i] - closes[i - retLen]) / closes[i - retLen]) * 100;
        }
        for (let i = retLen + 10; i < n; i++) {
            const winStart = Math.max(retLen, i - 49);
            let sum = 0, cnt = 0;
            for (let j = winStart; j <= i; j++) {
                if (rets[j] != null) { sum += rets[j]; cnt++; }
            }
            if (cnt >= 8) {
                const mu = sum / cnt;
                let sq = 0;
                for (let j = winStart; j <= i; j++) {
                    if (rets[j] != null) sq += (rets[j] - mu) ** 2;
                }
                const sd = Math.sqrt(sq / cnt);
                asiRaw[i] = sd > 1e-6 ? Math.max(-14, Math.min(14, ((rets[i] - mu) / sd) * 3.2)) : 0;
            }
        }
        const asi = computeEmaSeries(asiRaw, 3);
        const asiSig = computeEmaSeries(asi, 9);

        // 6) Panel 6: Range Oscillator (Fixed causal ATR14 & 20-bar mid -> 0% length drift)
        const htfAtr = computeAtrSeries(htfCandles, 14);
        const rangeOsc = new Array(n).fill(null);
        const roLen = 20;
        for (let i = roLen - 1; i < n; i++) {
            let sum = 0;
            for (let j = i - roLen + 1; j <= i; j++) sum += closes[j];
            const mid = sum / roLen;
            const band = Math.max(htfAtr[i] * 2.0, mid * 0.015);
            rangeOsc[i] = band > 1e-9 ? Math.max(-180, Math.min(180, ((closes[i] - mid) / band) * 100)) : 0;
        }

        const pickPair = (arr) => {
            const live = n >= 1 ? arr[n - 1] : null;
            const closed = n >= 2 ? arr[n - 2] : live;
            return { closed, live };
        };

        return {
            effectiveTf,
            bars: n,
            insufficient: false,
            candles: htfCandles,
            sma20, sma50, sma200, swingVwap, swingLabels,
            rsi, rsiSig, rsiDivs, rsiLatestDiv,
            macdLine, macdSig, macdHist, macdCrosses, macdLatestCross,
            rti, rtiSig,
            asi, asiSig,
            rangeOsc,
            vals: {
                price: pickPair(closes),
                rsi: pickPair(rsi),
                macd: pickPair(macdHist),
                rti: pickPair(rti),
                asi: pickPair(asi),
                rangeOsc: pickPair(rangeOsc),
            },
            mainEma89,
            mainReg,
        };
    }

    let mtfAbortCtrl = null;
    let mtfWickAbortCtrl = null;
    function setMtfDailyCache(code, candles) {
        if (!code || !Array.isArray(candles) || candles.length < 20) return;
        if (mtfDailyCache.has(code)) mtfDailyCache.delete(code);
        mtfDailyCache.set(code, { ts: Date.now(), candles });
        while (mtfDailyCache.size > 30) {
            const oldestKey = mtfDailyCache.keys().next().value;
            if (!oldestKey) break;
            mtfDailyCache.delete(oldestKey);
        }
    }

    function clipDailyBarsToCurrentCandles(dailyBars, curCandles, isOverseas) {
        if (!Array.isArray(dailyBars) || !dailyBars.length) return [];
        if (!Array.isArray(curCandles) || !curCandles.length) return dailyBars;
        const lastBar = curCandles[curCandles.length - 1];
        const lastParts = lastBar ? candleTimeToDateParts(lastBar.time, !!isOverseas) : null;
        const lastDayStr = lastParts && lastParts.dayKey ? lastParts.dayKey : '';
        if (!lastDayStr) return dailyBars;

        // Zero-lookahead: strictly keep completed daily bars BEFORE lastDayStr
        const pastDays = [];
        for (let i = 0; i < dailyBars.length; i++) {
            const c = dailyBars[i];
            if (!c) continue;
            const p = candleTimeToDateParts(c.time, !!isOverseas);
            const dKey = p && p.dayKey ? p.dayKey : String(c.time || '').slice(0, 10);
            if (dKey && dKey < lastDayStr) {
                pastDays.push(c);
            }
        }

        // Synthesize/update partial current day bar strictly from curCandles (no future bars)
        let partialOpen = null;
        let partialHigh = -Infinity;
        let partialLow = Infinity;
        let partialClose = null;
        let partialVol = 0;
        for (let i = 0; i < curCandles.length; i++) {
            const b = curCandles[i];
            if (!b) continue;
            const bp = candleTimeToDateParts(b.time, !!isOverseas);
            if (bp && bp.dayKey === lastDayStr) {
                if (partialOpen === null) partialOpen = Number(b.open) || Number(b.close) || 0;
                const hi = Number(b.high);
                const lo = Number(b.low);
                if (Number.isFinite(hi) && hi > partialHigh) partialHigh = hi;
                if (Number.isFinite(lo) && lo < partialLow) partialLow = lo;
                const cl = Number(b.close);
                if (Number.isFinite(cl) && cl > 0) partialClose = cl;
                partialVol += Number(b.volume) || 0;
            }
        }
        if (partialClose !== null && partialClose > 0) {
            const o = (partialOpen !== null && partialOpen > 0) ? partialOpen : partialClose;
            pastDays.push({
                time: lastDayStr,
                open: o,
                high: Number.isFinite(partialHigh) ? Math.max(partialHigh, o, partialClose) : Math.max(o, partialClose),
                low: Number.isFinite(partialLow) ? Math.min(partialLow, o, partialClose) : Math.min(o, partialClose),
                close: partialClose,
                volume: partialVol
            });
        }
        return pastDays;
    }

    function recomputeMtfAsyncIfNeeded() {
        const mySeq = ++mtfFetchSeq;
        if (mtfAbortCtrl) { try { mtfAbortCtrl.abort(); } catch (e) {} mtfAbortCtrl = null; }
        if (!state.showMtf || !state.candles.length) {
            state.mtf = null;
            return;
        }
        const tfMeta = getTfMeta(state.timeframe);
        const effTf = resolveEffectiveMtf(tfMeta.code, state.mtfTf);
        const curRank = getMtfRank(tfMeta.code);
        const effRank = effTf === 'cur' ? curRank : getMtfRank(effTf);

        // Case 1: Daily/Weekly/Monthly -> 100% instant client-side aggregation (0 API calls!)
        if (curRank >= 1440 || effTf === 'cur' || effRank <= 60) {
            const htfCandles = aggregateCandlesToTf(state.candles, effTf);
            state.mtf = computeMtfIndicators(htfCandles, state.candles, effTf);
            renderSummaryBar();
            renderMtfMatrixPanel();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            return;
        }

        // Case 2: Intraday (5m/15m/60m) requesting 1D or 1W -> try local aggregate first; if < 25 bars, reuse /api/chart/{code}?timeframe=day once
        const localAgg = aggregateCandlesToTf(state.candles, effTf);
        const code = state.stock && state.stock.code;
        if (localAgg.length >= 25 || !code) {
            state.mtf = computeMtfIndicators(localAgg, state.candles, effTf);
            renderSummaryBar();
            renderMtfMatrixPanel();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            return;
        }

        const cached = mtfDailyCache.get(code);
        if (cached && (Date.now() - cached.ts) < 300000 && cached.candles.length >= 20) {
            const clippedDaily = clipDailyBarsToCurrentCandles(cached.candles, state.candles, state.isOverseas);
            const htfCandles = effTf === '1D' ? clippedDaily : aggregateCandlesToTf(clippedDaily, effTf);
            state.mtf = computeMtfIndicators(htfCandles, state.candles, effTf);
            renderSummaryBar();
            renderMtfMatrixPanel();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            return;
        }

        // Show immediate local fallback while fetching daily cache once in background
        state.mtf = computeMtfIndicators(localAgg, state.candles, effTf);
        renderSummaryBar();
        renderMtfMatrixPanel();

        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        mtfAbortCtrl = ctrl;
        const apiBase = 'https://dajavata-backend.onrender.com';
        fetch(`${apiBase}/api/chart/${encodeURIComponent(code)}?periodType=dayCandle`, ctrl ? { signal: ctrl.signal } : undefined)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                if (mySeq !== mtfFetchSeq || !d || !state.showMtf || !state.stock || state.stock.code !== code) return;
                const raw = d.priceInfos || d.candles || d.data || (Array.isArray(d) ? d : []);
                const parsed = raw.map((it) => {
                    const ds = String(it.localDate || it.date || it.time || '');
                    const t = /^\d{8}$/.test(ds) ? `${ds.slice(0, 4)}-${ds.slice(4, 6)}-${ds.slice(6, 8)}` : ds;
                    return {
                        time: t,
                        open: Number(it.openPrice ?? it.open ?? it.closePrice ?? it.close) || 0,
                        high: Number(it.highPrice ?? it.high ?? it.closePrice ?? it.close) || 0,
                        low: Number(it.lowPrice ?? it.low ?? it.closePrice ?? it.close) || 0,
                        close: Number(it.closePrice ?? it.close) || 0,
                        volume: Number(it.accumulatedTradingVolume ?? it.volume) || 0,
                    };
                }).filter((c) => c.time && c.close > 0);
                if (parsed.length >= 20) {
                    setMtfDailyCache(code, parsed);
                    const clippedDaily = clipDailyBarsToCurrentCandles(parsed, state.candles, state.isOverseas);
                    const htfCandles = effTf === '1D' ? clippedDaily : aggregateCandlesToTf(clippedDaily, effTf);
                    state.mtf = computeMtfIndicators(htfCandles, state.candles, effTf);
                    renderSummaryBar();
                    renderMtfMatrixPanel();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                }
            })
            .catch(() => {});
    }

    // =========================================================================
    // 7B. MTF Volume-Based Fractal Wick S/R Upgrade (Option inside [🧱 볼륨 지지·저항])
    //     - 5-Bar Williams Fractal High/Low + Vol > SMA(Vol, N)
    //     - Exact Candle Wick Range (BodyTop~High for R, Low~BodyBot for S)
    //     - Multi-Timeframe Direct Overlay (D / W / M or 60m / D / W) + Label Merging (D·W-R)
    // =========================================================================
    let mtfWickFetchSeq = 0;

    function getMtfWickTfDefs(curTfCode) {
        const curRank = getMtfRank(curTfCode);
        const defs = [
            { key: 'cur', short: curTfCode, label: `현재(${getTfMeta(curTfCode).label})`, rank: curRank, rgb: '56, 189, 248' },
            { key: '60m', short: '1H', label: '60분', rank: 60, rgb: '56, 189, 248' },
            { key: '1D', short: 'D', label: '일봉(D)', rank: 1440, rgb: '245, 158, 11' },
            { key: '1W', short: 'W', label: '주봉(W)', rank: 10080, rgb: '168, 85, 247' },
            { key: '1M', short: 'M', label: '월봉(M)', rank: 43200, rgb: '236, 72, 153' },
        ];
        return defs.filter((d) => d.key === 'cur' || d.rank > curRank);
    }

    function extractFractalWickZones(htfCandles, def, volMaLen, maxPerSide, curPrice) {
        if (!Array.isArray(htfCandles) || htfCandles.length < 7 || !(curPrice > 0)) return [];
        const n = htfCandles.length;
        const vols = htfCandles.map((c) => Number(c.volume) || 0);
        const hasVol = vols.some((v) => v > 0);
        const vMa = computeSmaSeries(vols, Math.max(2, volMaLen));

        const resList = [];
        const supList = [];
        for (let p = 2; p <= n - 3; p++) {
            const c0 = htfCandles[p - 2], c1 = htfCandles[p - 1], cp = htfCandles[p], c3 = htfCandles[p + 1], c4 = htfCandles[p + 2];
            const volOk = !hasVol || (vMa[p] == null ? true : vols[p] > vMa[p]);
            if (!volOk) continue;

            const forming = (p === n - 3); // 2nd confirming bar is still live/forming
            const o = Number(cp.open) || Number(cp.close) || 0;
            const cl = Number(cp.close) || 0;
            const hi = Number(cp.high) || 0;
            const lo = Number(cp.low) || 0;
            if (!(hi > 0 && lo > 0 && cl > 0)) continue;

            // 5-bar Williams Fractal High -> Upper Wick Resistance Zone (max(O,C) ~ High)
            if (hi > c1.high && c1.high >= c0.high && hi > c3.high && c3.high >= c4.high) {
                const bodyTop = Math.max(o, cl);
                const zLo = Math.min(bodyTop, hi - curPrice * 0.0004);
                resList.push({
                    kind: 'R',
                    tfKey: def.key,
                    tfShort: def.short,
                    rgb: def.rgb,
                    lo: zLo,
                    hi,
                    anchorPx: hi,
                    forming,
                    dist: Math.abs(hi - curPrice),
                    recency: p,
                });
            }
            // 5-bar Williams Fractal Low -> Lower Wick Support Zone (Low ~ min(O,C))
            if (lo < c1.low && c1.low <= c0.low && lo < c3.low && c3.low <= c4.low) {
                const bodyBot = Math.min(o, cl);
                const zHi = Math.max(bodyBot, lo + curPrice * 0.0004);
                supList.push({
                    kind: 'S',
                    tfKey: def.key,
                    tfShort: def.short,
                    rgb: def.rgb,
                    lo,
                    hi: zHi,
                    anchorPx: lo,
                    forming,
                    dist: Math.abs(lo - curPrice),
                    recency: p,
                });
            }
        }

        // Keep nearest `maxPerSide` resistances above/near price & supports below/near price
        const pickTop = (arr, isRes) => {
            const preferred = arr.filter((z) => isRes ? (z.hi >= curPrice * 0.985) : (z.lo <= curPrice * 1.015));
            const pool = preferred.length ? preferred : arr;
            pool.sort((a, b) => a.dist - b.dist || b.recency - a.recency);
            return pool.slice(0, maxPerSide);
        };
        return [...pickTop(resList, true), ...pickTop(supList, false)];
    }

    function computeMtfWickZones(mainCandles, tfMeta, dailyOverrideCandles) {
        if (!Array.isArray(mainCandles) || mainCandles.length < 20) return null;
        const curPrice = Number(mainCandles[mainCandles.length - 1].close) || 0;
        if (!(curPrice > 0)) return null;

        const defs = getMtfWickTfDefs(tfMeta.code);
        const curRank = getMtfRank(tfMeta.code);
        const volMaLen = Number(state.vsrMtfVolMa) || 6;
        const maxPerSide = Number(state.vsrMtfMaxPerTf) || 2;
        const rawZones = [];

        for (const def of defs) {
            if (!state.vsrMtfTfs[def.key]) continue;
            let htfCandles = null;
            if (def.key === 'cur') {
                htfCandles = mainCandles;
            } else if (curRank >= 1440 || def.rank <= 60) {
                htfCandles = aggregateCandlesToTf(mainCandles, def.key);
            } else if (dailyOverrideCandles && dailyOverrideCandles.length >= 15) {
                htfCandles = def.key === '1D' ? dailyOverrideCandles : aggregateCandlesToTf(dailyOverrideCandles, def.key);
            } else {
                htfCandles = aggregateCandlesToTf(mainCandles, def.key);
            }
            if (htfCandles && htfCandles.length >= 7) {
                rawZones.push(...extractFractalWickZones(htfCandles, def, volMaLen, maxPerSide, curPrice));
            }
        }

        // Merge identical/near-identical price zones across multiple timeframes (e.g., D·W-R)
        const merged = [];
        for (const z of rawZones) {
            const match = merged.find((m) => m.kind === z.kind && Math.abs(m.anchorPx - z.anchorPx) / curPrice <= 0.0025);
            if (match) {
                if (!match.tfShorts.includes(z.tfShort)) match.tfShorts.push(z.tfShort);
                match.lo = Math.min(match.lo, z.lo);
                match.hi = Math.max(match.hi, z.hi);
                match.rgb = z.rgb; // Higher TF color takes precedence
                match.forming = match.forming && z.forming;
            } else {
                merged.push({
                    ...z,
                    tfShorts: [z.tfShort],
                });
            }
        }
        merged.sort((a, b) => a.dist - b.dist);
        return {
            zones: merged.slice(0, 14),
            totalZones: merged.length,
            nearestRes: merged.find((z) => z.kind === 'R' && z.hi >= curPrice) || null,
            nearestSup: merged.find((z) => z.kind === 'S' && z.lo <= curPrice) || null,
        };
    }

    function recomputeMtfWickAsyncIfNeeded() {
        const mySeq = ++mtfWickFetchSeq;
        if (mtfWickAbortCtrl) { try { mtfWickAbortCtrl.abort(); } catch (e) {} mtfWickAbortCtrl = null; }
        if (!state.showVolSr || !state.vsrShowMtfWick || !state.candles.length) {
            state.mtfWick = null;
            return;
        }
        const tfMeta = getTfMeta(state.timeframe);
        const curRank = getMtfRank(tfMeta.code);
        const needsDaily = curRank < 1440 && (state.vsrMtfTfs['1D'] || state.vsrMtfTfs['1W'] || state.vsrMtfTfs['1M']);
        const code = state.stock && state.stock.code;

        if (!needsDaily || !code) {
            state.mtfWick = computeMtfWickZones(state.candles, tfMeta, null);
            renderSummaryBar();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            return;
        }

        const cached = mtfDailyCache.get(code);
        if (cached && (Date.now() - cached.ts) < 300000 && cached.candles.length >= 20) {
            const clippedDaily = clipDailyBarsToCurrentCandles(cached.candles, state.candles, state.isOverseas);
            state.mtfWick = computeMtfWickZones(state.candles, tfMeta, clippedDaily);
            renderSummaryBar();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            return;
        }

        // Immediate local fallback while loading daily cache once
        state.mtfWick = computeMtfWickZones(state.candles, tfMeta, null);
        renderSummaryBar();
        if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());

        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        mtfWickAbortCtrl = ctrl;
        fetch(`https://dajavata-backend.onrender.com/api/chart/${encodeURIComponent(code)}?periodType=dayCandle`, ctrl ? { signal: ctrl.signal } : undefined)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                if (mySeq !== mtfWickFetchSeq || !d || !state.showVolSr || !state.vsrShowMtfWick || !state.stock || state.stock.code !== code) return;
                const raw = d.priceInfos || d.candles || d.data || (Array.isArray(d) ? d : []);
                const parsed = raw.map((it) => {
                    const ds = String(it.localDate || it.date || it.time || '');
                    const t = /^\d{8}$/.test(ds) ? `${ds.slice(0, 4)}-${ds.slice(4, 6)}-${ds.slice(6, 8)}` : ds;
                    return {
                        time: t,
                        open: Number(it.openPrice ?? it.open ?? it.closePrice ?? it.close) || 0,
                        high: Number(it.highPrice ?? it.high ?? it.closePrice ?? it.close) || 0,
                        low: Number(it.lowPrice ?? it.low ?? it.closePrice ?? it.close) || 0,
                        close: Number(it.closePrice ?? it.close) || 0,
                        volume: Number(it.accumulatedTradingVolume ?? it.volume) || 0,
                    };
                }).filter((c) => c.time && c.close > 0);
                if (parsed.length >= 20) {
                    setMtfDailyCache(code, parsed);
                    if (state.showVolSr && state.vsrShowMtfWick) {
                        const clippedDaily = clipDailyBarsToCurrentCandles(parsed, state.candles, state.isOverseas);
                        state.mtfWick = computeMtfWickZones(state.candles, tfMeta, clippedDaily);
                        renderSummaryBar();
                        if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                    }
                }
            })
            .catch(() => {});
    }

    // =========================================================================
    // 11. Auto Chart Patterns Engine (13 Classic Geometric Patterns)
    //     - 3 Channels · 4 Wedges · 6 Triangles via Non-Repainting Alternating ZigZag
    //     - Auto Right-Extension Rays + Closed-Bar Breakout & Retest Status + EMA 200 Filter
    // =========================================================================
    const ACP_CATALOG = [
        // Channels (3)
        { id: 'ch_rising',    name: '상승 채널',         group: 'channel',  spacing: 'parallel',    bias: 'bull',    hint: '고점·저점 평행 상승 (하단 지지 / 이탈 시 약세 전환)' },
        { id: 'ch_falling',   name: '하락 채널',         group: 'channel',  spacing: 'parallel',    bias: 'bear',    hint: '고점·저점 평행 하락 (상단 돌파 시 추세 변화)' },
        { id: 'ch_ranging',   name: '횡보 채널(박스권)',  group: 'channel',  spacing: 'parallel',    bias: 'neutral', hint: '수평 박스권 (상단 돌파·하단 이탈 후 리테스트 주시)' },
        // Wedges (4)
        { id: 'wd_con_rise',  name: '수렴형 상승 쐐기',   group: 'wedge',    spacing: 'contracting', bias: 'bear',    hint: '상승폭 축소 (하단 이탈 마감 시 하락 반전 경향)' },
        { id: 'wd_con_fall',  name: '수렴형 하락 쐐기',   group: 'wedge',    spacing: 'contracting', bias: 'bull',    hint: '하락폭 축소 (상단 돌파 마감 시 상승 반전 경향)' },
        { id: 'wd_exp_rise',  name: '확산형 상승 쐐기',   group: 'wedge',    spacing: 'expanding',   bias: 'neutral', hint: '상승 중 변동폭 확대 (경계선 돌파·이탈 확인)' },
        { id: 'wd_exp_fall',  name: '확산형 하락 쐐기',   group: 'wedge',    spacing: 'expanding',   bias: 'neutral', hint: '하락 중 변동폭 확대 (경계선 돌파·이탈 확인)' },
        // Triangles (6)
        { id: 'tri_sym',      name: '대칭 삼각수렴',      group: 'triangle', spacing: 'contracting', bias: 'neutral', hint: '고점 하락 + 저점 상승 (직전 추세 및 돌파 방향 확인)' },
        { id: 'tri_asc',      name: '상승 삼각수렴',      group: 'triangle', spacing: 'contracting', bias: 'bull',    hint: '수평 저항 + 저점 상승 (상단 저항 돌파 경향)' },
        { id: 'tri_desc',     name: '하락 삼각수렴',      group: 'triangle', spacing: 'contracting', bias: 'bear',    hint: '수평 지지 + 고점 하락 (하단 지지 이탈 경향)' },
        { id: 'tri_exp_bi',   name: '양방향 확산 삼각형', group: 'triangle', spacing: 'expanding',   bias: 'neutral', hint: '고점 상승 + 저점 하락 (변동성 확대 구간)' },
        { id: 'tri_exp_asc',  name: '상승 확산 삼각형',   group: 'triangle', spacing: 'expanding',   bias: 'bull',    hint: '수평 하단 + 고점 확대' },
        { id: 'tri_exp_desc', name: '하락 확산 삼각형',   group: 'triangle', spacing: 'expanding',   bias: 'bear',    hint: '수평 상단 + 저점 확대' },
    ];
    const ACP_MAP = Object.fromEntries(ACP_CATALOG.map((p) => [p.id, p]));

    function fitLineOLS(pts) {
        if (!pts || pts.length < 2) return null;
        if (pts.length === 2) {
            const dx = pts[1].idx - pts[0].idx;
            if (dx === 0) return null;
            const m = (pts[1].price - pts[0].price) / dx;
            const b = pts[0].price - m * pts[0].idx;
            return { m, b, at: (x) => m * x + b };
        }
        let sx = 0, sy = 0, sxx = 0, sxy = 0;
        const k = pts.length;
        for (let i = 0; i < k; i++) {
            sx += pts[i].idx; sy += pts[i].price;
            sxx += pts[i].idx * pts[i].idx; sxy += pts[i].idx * pts[i].price;
        }
        const denom = k * sxx - sx * sx;
        if (Math.abs(denom) < 1e-9) return null;
        const m = (k * sxy - sx * sy) / denom;
        const b = (sy - m * sx) / k;
        return { m, b, at: (x) => m * x + b };
    }

    function extractZigZagPivots(candles, zzLen) {
        const n = candles.length;
        const raw = [];
        for (let p = zzLen; p < n - zzLen; p++) {
            const pH = Number(candles[p].high) || 0;
            const pL = Number(candles[p].low) || 0;
            let isH = pH > 0, isL = pL > 0;
            for (let k = p - zzLen; k <= p + zzLen; k++) {
                if (k === p) continue;
                if (k < p ? candles[k].high >= pH : candles[k].high > pH) isH = false;
                if (k < p ? candles[k].low <= pL : candles[k].low < pL) isL = false;
                if (!isH && !isL) break;
            }
            if (isH) raw.push({ idx: p, time: candles[p].time, price: pH, kind: 'H' });
            if (isL) raw.push({ idx: p, time: candles[p].time, price: pL, kind: 'L' });
        }
        // Enforce strict alternating H <-> L pivots
        const alt = [];
        for (const pv of raw) {
            if (!alt.length) {
                alt.push(pv);
                continue;
            }
            const prev = alt[alt.length - 1];
            if (prev.kind === pv.kind) {
                if ((pv.kind === 'H' && pv.price > prev.price) || (pv.kind === 'L' && pv.price < prev.price)) {
                    alt[alt.length - 1] = pv;
                }
            } else {
                alt.push(pv);
            }
        }
        // [v225 P1-12] Attach raw confirmed pivot stream for causal prefix-invariant ACP backtest
        alt._rawConfirmed = raw;
        return alt;
    }

    function computeAutoPatterns(candles) {
        if (!Array.isArray(candles) || candles.length < 35) return null;
        const n = candles.length;
        const zzLen = Math.max(4, Math.min(20, Number(state.acpZzLen) || 8));
        const pCnt = state.acpPivots === 6 ? 6 : 5;
        const maxKeep = Math.max(1, Math.min(12, Number(state.acpMaxPatterns) || 6));

        const closes = candles.map((c) => Number(c.close) || 0);
        const ema200 = n >= 200 ? computeEmaSeries(closes, 200) : null;
        const lastClose = closes[n - 1] || 0;
        const lastEma200 = ema200 ? ema200[n - 1] : null;
        const emaBias = lastEma200 == null
            ? null
            : (lastClose >= lastEma200 ? 'above' : 'below');

        const pivots = extractZigZagPivots(candles, zzLen);
        if (pivots.length < pCnt) {
            return { patterns: [], latest: null, ema200, lastEma200, emaBias, lastClose };
        }

        const cands = [];
        // Scan from newest window backwards so most recent formations get priority under Avoid Overlap
        for (let end = pivots.length - 1; end >= pCnt - 1; end--) {
            const win = pivots.slice(end - pCnt + 1, end + 1);
            const highs = win.filter((p) => p.kind === 'H');
            const lows = win.filter((p) => p.kind === 'L');
            if (highs.length < 2 || lows.length < 2) continue;

            const x0 = win[0].idx;
            const x1 = win[win.length - 1].idx;
            const dx = x1 - x0;
            if (dx < 8) continue;

            // Bar Ratio filter (reject severely lopsided pivot spacing)
            let minGap = Infinity, maxGap = 0;
            for (let j = 1; j < win.length; j++) {
                const g = win[j].idx - win[j - 1].idx;
                if (g < minGap) minGap = g;
                if (g > maxGap) maxGap = g;
            }
            if (maxGap > 0 && (minGap / maxGap) < 0.20) continue;

            const upLine = fitLineOLS(highs);
            const loLine = fitLineOLS(lows);
            if (!upLine || !loLine) continue;

            const u0 = upLine.at(x0), u1 = upLine.at(x1);
            const l0 = loLine.at(x0), l1 = loLine.at(x1);
            if (!(u0 > l0 && u1 > l1)) continue;

            const patHi = Math.max(u0, u1);
            const patLo = Math.min(l0, l1);
            const patH = patHi - patLo;
            if (!(patH > 0)) continue;

            // Error Threshold check (pivots must fit boundaries within <= 22% of pattern height)
            let fitErrOk = true;
            for (const hp of highs) {
                if (Math.abs(hp.price - upLine.at(hp.idx)) > patH * 0.22) { fitErrOk = false; break; }
            }
            if (!fitErrOk) continue;
            for (const lp of lows) {
                if (Math.abs(lp.price - loLine.at(lp.idx)) > patH * 0.22) { fitErrOk = false; break; }
            }
            if (!fitErrOk) continue;

            // Reject if interior bars violate boundaries heavily (> 32% outside)
            let badBars = 0;
            for (let b = x0; b <= x1; b++) {
                const cl = closes[b];
                if (cl > upLine.at(b) + patH * 0.30 || cl < loLine.at(b) - patH * 0.30) badBars++;
            }
            if (badBars > Math.max(1, Math.floor(dx * 0.08))) continue;

            // Classify into exact 13 pattern IDs
            const du = (u1 - u0) / patH;
            const dl = (l1 - l0) / patH;
            const FLAT = 0.20;
            const gap0 = u0 - l0;
            const gap1 = u1 - l1;
            const gapRatio = gap1 / Math.max(1e-9, gap0);
            const isParallel = Math.abs(gapRatio - 1) <= 0.22;
            const isContracting = gapRatio < 0.78;
            const isExpanding = gapRatio > 1.22;

            let patId = null;
            if (isParallel) {
                if (Math.abs(du) <= FLAT && Math.abs(dl) <= FLAT) patId = 'ch_ranging';
                else if (du > FLAT && dl > FLAT) patId = 'ch_rising';
                else if (du < -FLAT && dl < -FLAT) patId = 'ch_falling';
            } else if (isContracting) {
                if (du > FLAT && dl > FLAT) patId = 'wd_con_rise';
                else if (du < -FLAT && dl < -FLAT) patId = 'wd_con_fall';
                else if (Math.abs(du) <= FLAT && dl > FLAT) patId = 'tri_asc';
                else if (du < -FLAT && Math.abs(dl) <= FLAT) patId = 'tri_desc';
                else if (du < -FLAT && dl > FLAT) patId = 'tri_sym';
                else if (du <= 0 && dl >= 0) patId = 'tri_sym';
            } else if (isExpanding) {
                if (du > FLAT && dl > FLAT) patId = 'wd_exp_rise';
                else if (du < -FLAT && dl < -FLAT) patId = 'wd_exp_fall';
                else if (du > FLAT && Math.abs(dl) <= FLAT) patId = 'tri_exp_asc';
                else if (Math.abs(du) <= FLAT && dl < -FLAT) patId = 'tri_exp_desc';
                else if (du > FLAT && dl < -FLAT) patId = 'tri_exp_bi';
            }

            if (!patId || !state.acpEnabled[patId]) continue;

            const meta = ACP_MAP[patId];
            cands.push({
                id: patId,
                name: meta.name,
                group: meta.group,
                spacing: meta.spacing,
                bias: meta.bias,
                x0, x1, dx,
                confirmedAt: x1 + zzLen,
                t0: candles[x0].time,
                t1: candles[x1].time,
                u0, u1, l0, l1,
                upLine, loLine,
                patH,
                pivots: win,
                statusText: '완료',
                statusTone: 'neutral',
                extEndIdx: x1,
            });
        }

        const allCandidatesChrono = cands.slice().reverse();

        // Apply Avoid Overlap (keep newest non-overlapping formations)
        const selected = [];
        for (const cand of cands) {
            if (state.acpAvoidOverlap) {
                const overlaps = selected.some((s) => !(cand.x1 <= s.x0 + 2 || cand.x0 >= s.x1 - 2));
                if (overlaps) continue;
            }
            selected.push(cand);
            if (selected.length >= maxKeep) break;
        }
        selected.reverse(); // Chronological order (newest last)

        // Evaluate Breakout / Retest status on latest pattern
        const latest = selected.length ? selected[selected.length - 1] : null;
        if (latest) {
            const projEnd = Math.min(n - 1, latest.x1 + Math.max(28, latest.dx));
            latest.extEndIdx = projEnd;
            let brkUpIdx = -1, brkDnIdx = -1;
            let retestUp = false, retestDn = false;
            for (let i = latest.x1 + 1; i <= projEnd; i++) {
                const uAt = latest.upLine.at(i);
                const lAt = latest.loLine.at(i);
                const c = candles[i];
                if (brkUpIdx < 0 && brkDnIdx < 0) {
                    if (c.close > uAt) brkUpIdx = i;
                    else if (c.close < lAt) brkDnIdx = i;
                } else if (brkUpIdx >= 0 && !retestUp) {
                    if (c.low <= uAt * 1.008 && c.close >= uAt * 0.992) retestUp = true;
                } else if (brkDnIdx >= 0 && !retestDn) {
                    if (c.high >= lAt * 0.992 && c.close <= lAt * 1.008) retestDn = true;
                }
            }
            const curU = latest.upLine.at(n - 1);
            const curL = latest.loLine.at(n - 1);
            latest.curU = curU;
            latest.curL = curL;
            if (brkUpIdx >= 0) {
                if (retestUp && lastClose >= curU * 0.99) {
                    latest.statusText = '🔄 상단 돌파 후 리테스트';
                    latest.statusTone = 'bull';
                } else if (lastClose >= curU) {
                    latest.statusText = '▲ 상단 돌파 마감';
                    latest.statusTone = 'bull';
                } else {
                    latest.statusText = '⚠ 상단 돌파 후 재진입';
                    latest.statusTone = 'warn';
                }
            } else if (brkDnIdx >= 0) {
                if (retestDn && lastClose <= curL * 1.01) {
                    latest.statusText = '🔄 하단 이탈 후 리테스트';
                    latest.statusTone = 'bear';
                } else if (lastClose <= curL) {
                    latest.statusText = '▼ 하단 이탈 마감';
                    latest.statusTone = 'bear';
                } else {
                    latest.statusText = '⚠ 하단 이탈 후 복귀';
                    latest.statusTone = 'warn';
                }
            } else {
                latest.statusText = '⏳ 패턴 내부 진행 중';
                latest.statusTone = 'neutral';
            }
        }

        return {
            patterns: selected,
            allCandidates: allCandidatesChrono,
            zzLen,
            latest,
            ema200,
            lastEma200,
            emaBias,
            lastClose,
        };
    }

    // =========================================================================
    // 1. Minervini VCP & Stage 2 Trend Template Engine
    // =========================================================================
    function computeVcp(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const lastIdx = n - 1;
        const last = candles[lastIdx];
        const close = Number(last.close) || 0;
        if (close <= 0) return null;

        const ma20 = smaAt(candles, lastIdx, 20);
        const ma50 = smaAt(candles, lastIdx, 50);
        const ma150 = smaAt(candles, lastIdx, 150);
        const ma200 = smaAt(candles, lastIdx, 200);
        const ma200Prev20 = n >= 220 ? smaAt(candles, lastIdx - 20, 200) : null;

        const look52 = candles.slice(Math.max(0, n - 252));
        let high52 = -Infinity, low52 = Infinity;
        for (const c of look52) {
            if (c.high > high52) high52 = c.high;
            if (c.low < low52) low52 = c.low;
        }

        const criteria = [
            { label: '종가 > 50일선', pass: ma50 ? close > ma50 : null },
            { label: '종가 > 150일선', pass: ma150 ? close > ma150 : null },
            { label: '종가 > 200일선', pass: ma200 ? close > ma200 : null },
            { label: '150일선 > 200일선', pass: (ma150 && ma200) ? ma150 > ma200 : null },
            { label: '200일선 우상향(20봉)', pass: (ma200 && ma200Prev20) ? ma200 > ma200Prev20 : null },
            { label: '50일선 > 150일선', pass: (ma50 && ma150) ? ma50 > ma150 : null },
            { label: '52주 저점 대비 +30%↑', pass: low52 > 0 ? close >= low52 * 1.30 : false },
            { label: '52주 고점 대비 -25% 이내', pass: high52 > 0 ? close >= high52 * 0.75 : false },
        ];
        const validCrit = criteria.filter((c) => c.pass !== null);
        const passCnt = validCrit.filter((c) => c.pass).length;
        const stage2Ratio = validCrit.length ? passCnt / validCrit.length : 0;

        // Detect tightening swing contractions over last ~100 bars
        const winLen = Math.min(110, n);
        const winStart = n - winLen;
        const contractions = [];
        // Partition the recent window into 3 sequential contraction bands (T1 -> T2 -> T3) anchored from the peak
        let peakIdx = winStart;
        for (let i = winStart; i < n - 6; i++) {
            if (candles[i].high >= candles[peakIdx].high) peakIdx = i;
        }
        const span = lastIdx - peakIdx;
        if (span >= 15) {
            const segCount = span >= 45 ? 3 : 2;
            const segLen = Math.floor(span / segCount);
            for (let s = 0; s < segCount; s++) {
                const sStart = peakIdx + s * segLen;
                const sEnd = (s === segCount - 1) ? lastIdx : Math.min(lastIdx, sStart + segLen);
                if (sEnd - sStart < 3) continue;
                let hi = -Infinity, lo = Infinity, hiIdx = sStart, loIdx = sStart;
                for (let k = sStart; k <= sEnd; k++) {
                    if (candles[k].high > hi) { hi = candles[k].high; hiIdx = k; }
                    if (candles[k].low < lo) { lo = candles[k].low; loIdx = k; }
                }
                if (hi > 0 && lo > 0 && hi >= lo) {
                    const depthPct = ((hi - lo) / hi) * 100.0;
                    contractions.push({
                        label: `T${s + 1}`,
                        startTime: candles[sStart].time,
                        endTime: candles[sEnd].time,
                        high: hi,
                        low: lo,
                        depthPct: Number(depthPct.toFixed(1)),
                    });
                }
            }
        }

        let isTightening = false;
        if (contractions.length >= 2) {
            const firstD = contractions[0].depthPct;
            const lastD = contractions[contractions.length - 1].depthPct;
            isTightening = (lastD < firstD * 0.85) && lastD <= 14.0;
        }

        // Volume Dry-Up check (last 5 bars avg vs 50-bar avg)
        const v5 = avgVolAt(candles, lastIdx, 5);
        const v50 = avgVolAt(candles, lastIdx, Math.min(50, n));
        const volDryRatio = v50 > 0 ? Number((v5 / v50).toFixed(2)) : 1.0;
        const isVolDry = volDryRatio <= 0.78;

        // Pivot breakout price = highest high of the tightest/latest contraction
        const latestBox = contractions.length ? contractions[contractions.length - 1] : null;
        const pivotPrice = latestBox ? latestBox.high : high52;
        const distPivotPct = pivotPrice > 0 ? Number(((close - pivotPrice) / pivotPrice * 100.0).toFixed(1)) : 0;

        let grade = '관망/형성 전';
        if (stage2Ratio >= 0.75 && isTightening && isVolDry) grade = 'A급 VCP 수축';
        else if (stage2Ratio >= 0.75 && isTightening) grade = 'Stage 2 수축 진행';
        else if (stage2Ratio >= 0.75) grade = 'Stage 2 상승추세';
        else if (isTightening) grade = '바닥 변동성 수축';

        return {
            passCnt,
            totalCrit: validCrit.length,
            grade,
            isTightening,
            isVolDry,
            volDryRatio,
            pivotPrice,
            distPivotPct,
            contractions,
            ma20,
            ma50,
            high52,
            low52,
        };
    }

    // =========================================================================
    // 2. William O'Neil Distribution Days (D) & Follow-Through Days (★ FTD)
    // =========================================================================
    function computeOneil(candles, isDaily = true) {
        if (!Array.isArray(candles) || candles.length < 25) return null;
        const n = candles.length;
        const allDistDays = [];
        const allFtdDays = [];

        // [v149 P1-04] Scan full history for 3Y backtester while preserving recent 80/180-bar overlay slices
        for (let i = 1; i < n; i++) {
            const c = candles[i];
            const prev = candles[i - 1];
            if (!prev || prev.close <= 0) continue;
            const pct = ((c.close - prev.close) / prev.close) * 100.0;
            if (pct <= -0.20 && c.volume > prev.volume && prev.volume > 0) {
                allDistDays.push({
                    idx: i,
                    time: c.time,
                    high: c.high,
                    low: c.low,
                    pct: Number(pct.toFixed(2)),
                    recent25: i >= n - 25,
                });
            }
        }
        const scanStart = Math.max(1, n - 80);
        const distDays = allDistDays.filter((d) => d.idx >= scanStart);

        // Follow-Through Day (FTD) detection across full history
        let rallyDay = 0;
        let rallyLow = Infinity;
        for (let i = 15; i < n; i++) {
            const c = candles[i];
            const prev = candles[i - 1];
            if (!prev || prev.close <= 0) continue;
            const pct = ((c.close - prev.close) / prev.close) * 100.0;

            // Check if in a >= 3% pullback from recent 15-bar high
            let hi15 = -Infinity;
            for (let k = Math.max(0, i - 15); k < i; k++) {
                if (candles[k].high > hi15) hi15 = candles[k].high;
            }
            const ddFromHi = hi15 > 0 ? ((c.low - hi15) / hi15) * 100.0 : 0;

            if (rallyDay === 0) {
                const rng = Math.max(1e-9, c.high - c.low);
                const upperHalf = (c.close - c.low) / rng >= 0.5;
                if (ddFromHi <= -3.0 && (pct > 0 || upperHalf)) {
                    rallyDay = 1;
                    rallyLow = Math.min(c.low, prev.low);
                }
            } else {
                if (c.low < rallyLow) {
                    // Undercut reset
                    rallyDay = 0;
                    rallyLow = Infinity;
                } else {
                    rallyDay += 1;
                    if (rallyDay >= 4 && rallyDay <= 10 && pct >= 1.5 && c.volume > prev.volume && prev.volume > 0) {
                        allFtdDays.push({
                            idx: i,
                            time: c.time,
                            low: c.low,
                            high: c.high,
                            pct: Number(pct.toFixed(2)),
                            dayNum: rallyDay,
                        });
                        rallyDay = 0;
                        rallyLow = Infinity;
                    } else if (rallyDay > 10) {
                        rallyDay = 0;
                        rallyLow = Infinity;
                    }
                }
            }
        }
        const ftdStart = Math.max(15, n - 180);
        const ftdDays = allFtdDays.filter((d) => d.idx >= ftdStart);

        const activeDist25 = distDays.filter((d) => d.recent25).length;
        const unit = isDaily ? '일' : '봉';
        let status = '안정 (매물 분산 적음)';
        let tone = 'ok';
        if (activeDist25 >= 5) { status = `고점 분배 주의 (5${unit}↑)`; tone = 'risk'; }
        else if (activeDist25 >= 3) { status = `분배 경계 (3~4${unit})`; tone = 'warn'; }

        return {
            activeDist25,
            status,
            tone,
            distDays: distDays.slice(-18),
            ftdDays: ftdDays.slice(-8),
            allDistDays,
            allFtdDays,
            latestFtd: ftdDays.length ? ftdDays[ftdDays.length - 1] : null,
        };
    }

    // =========================================================================
    // 3. Stockbee Momentum Burst (MB) & Episodic Pivot (EP) + Historical Stats
    // =========================================================================
    function computeStockbee(candles) {
        if (!Array.isArray(candles) || candles.length < 25) return null;
        const n = candles.length;
        const events = [];

        for (let i = 20; i < n; i++) {
            const c = candles[i];
            const prev = candles[i - 1];
            if (!prev || prev.close <= 0) continue;
            const pct = ((c.close - prev.close) / prev.close) * 100.0;
            const gapPct = ((c.open - prev.close) / prev.close) * 100.0;
            const avgV = avgVolAt(candles, i - 1, 20);
            const volRatio = avgV > 0 ? c.volume / avgV : 1.0;
            const rng = Math.max(1e-9, c.high - c.low);
            const closePos = (c.close - c.low) / rng;

            // Prior 10-day tight range check for EP
            let hi10 = -Infinity, lo10 = Infinity;
            for (let k = i - 10; k < i; k++) {
                if (candles[k].high > hi10) hi10 = candles[k].high;
                if (candles[k].low < lo10) lo10 = candles[k].low;
            }
            const priorRangePct = lo10 > 0 ? ((hi10 - lo10) / lo10) * 100.0 : 99;

            let type = null;
            let dir = 'up';
            if ((gapPct >= 3.0 || (pct >= 6.0 && priorRangePct <= 14.0)) && volRatio >= 1.9 && pct >= 3.0) {
                type = 'EP';
            } else if (pct >= 4.0 && volRatio >= 1.35 && closePos >= 0.65) {
                type = 'MB';
            } else if (pct <= -4.0 && volRatio >= 1.35 && closePos <= 0.35) {
                type = '4down';
                dir = 'down';
            }

            if (type) {
                const fwd5 = (i + 5 < n && c.close > 0) ? ((candles[i + 5].close - c.close) / c.close) * 100.0 : null;
                const fwd20 = (i + 20 < n && c.close > 0) ? ((candles[i + 20].close - c.close) / c.close) * 100.0 : null;
                events.push({
                    idx: i,
                    time: c.time,
                    type,
                    dir,
                    high: c.high,
                    low: c.low,
                    pct: Number(pct.toFixed(1)),
                    volRatio: Number(volRatio.toFixed(1)),
                    fwd5,
                    fwd20,
                });
            }
        }

        const bullEvents = events.filter((e) => e.dir !== 'down' && e.type !== '4down');
        const f5 = bullEvents.map((e) => e.fwd5).filter((v) => v !== null);
        const f20 = bullEvents.map((e) => e.fwd20).filter((v) => v !== null);
        const avg5 = f5.length ? Number((f5.reduce((a, b) => a + b, 0) / f5.length).toFixed(2)) : null;
        const win5 = f5.length ? Math.round((f5.filter((v) => v > 0).length / f5.length) * 100) : null;
        const avg20 = f20.length ? Number((f20.reduce((a, b) => a + b, 0) / f20.length).toFixed(2)) : null;
        const win20 = f20.length ? Math.round((f20.filter((v) => v > 0).length / f20.length) * 100) : null;

        return {
            totalCount: bullEvents.length,
            mbCount: bullEvents.filter((e) => e.type === 'MB').length,
            epCount: bullEvents.filter((e) => e.type === 'EP').length,
            downCount: events.length - bullEvents.length,
            avg5,
            win5,
            avg20,
            win20,
            events: bullEvents.slice(-28),
            allEvents: events,
        };
    }

    // =========================================================================
    // 4. 4-Axis Observed Momentum & Trend Quality Scorecard (AlphaGBM Neutral)
    // =========================================================================
    function computeScorecard(candles, vcp, oneil) {
        if (!Array.isArray(candles) || candles.length < 25) return null;
        const n = candles.length;
        const lastIdx = n - 1;
        const last = candles[lastIdx];
        const close = Number(last.close) || 0;
        if (close <= 0) return null;

        const ma20 = smaAt(candles, lastIdx, 20) || close;
        const ma50 = smaAt(candles, lastIdx, Math.min(50, n)) || close;
        const ma20Prev = n >= 30 ? (smaAt(candles, lastIdx - 10, 20) || ma20) : ma20;

        // Axis 1: Trend Structure (0~25)
        let trend = 5;
        if (close > ma20) trend += 7;
        if (close > ma50) trend += 6;
        if (ma20 > ma50) trend += 4;
        if (ma20 > ma20Prev) trend += 3;
        trend = Math.min(25, Math.max(0, Math.round(trend)));

        // Axis 2: Confirmation / Breakout proximity (0~25)
        const hi20 = Math.max(...candles.slice(Math.max(0, n - 20)).map((c) => c.high));
        const nearHi20 = hi20 > 0 ? close / hi20 : 0.9;
        let confirm = Math.round(Math.max(0, Math.min(18, (nearHi20 - 0.82) / 0.18 * 18)));
        if (vcp && vcp.isTightening) confirm += 4;
        if (oneil && oneil.activeDist25 <= 2) confirm += 3;
        confirm = Math.min(25, Math.max(0, confirm));

        // Axis 3: Risk & Extension Control (0~25)
        const atr = computeAtr(candles, 14);
        const atrPct = close > 0 ? (atr / close) * 100.0 : 3.0;
        const extFrom50 = ma50 > 0 ? Math.abs((close - ma50) / ma50 * 100.0) : 0;
        let risk = 25;
        if (atrPct > 6.0) risk -= 8;
        else if (atrPct > 4.0) risk -= 4;
        if (extFrom50 > 22) risk -= 9;
        else if (extFrom50 > 12) risk -= 4;
        if (oneil && oneil.activeDist25 >= 5) risk -= 5;
        risk = Math.min(25, Math.max(2, Math.round(risk)));

        // Axis 4: Volume Participation (0~25)
        const v10 = avgVolAt(candles, lastIdx, 10);
        const v50 = avgVolAt(candles, lastIdx, Math.min(50, n));
        let upVol = 0, downVol = 0;
        for (let i = Math.max(1, n - 15); i < n; i++) {
            if (candles[i].close >= candles[i - 1].close) upVol += Number(candles[i].volume) || 0;
            else downVol += Number(candles[i].volume) || 0;
        }
        const upVolShare = (upVol + downVol) > 0 ? upVol / (upVol + downVol) : 0.5;
        let part = Math.round(upVolShare * 18);
        if (v50 > 0 && v10 >= v50 * 0.9) part += 7;
        else if (v50 > 0 && v10 >= v50 * 0.65) part += 4;
        part = Math.min(25, Math.max(0, part));

        const total = trend + confirm + risk + part;
        return {
            total,
            atr,
            atrPct: Number(atrPct.toFixed(2)),
            extFrom50: Number(((close - ma50) / ma50 * 100.0).toFixed(1)),
            axes: [
                { key: '추세 구조', val: trend, max: 25, color: '#38bdf8' },
                { key: '돌파 확인', val: confirm, max: 25, color: '#10b981' },
                { key: '변동성 안정', val: risk, max: 25, color: '#a78bfa' },
                { key: '수급 참여도', val: part, max: 25, color: '#fbbf24' },
            ],
        };
    }

    // =========================================================================
    // Canvas Overlay Drawing (Hooks cleanly into chart_scanner.js redrawDrawings)
    // =========================================================================
    function isSeriesYInverted(series, candles) {
        if (!series || !Array.isArray(candles)) return false;
        for (let i = candles.length - 1; i >= 0; i--) {
            const c = candles[i];
            if (c && Number(c.high) > Number(c.low)) {
                try {
                    const yH = series.priceToCoordinate(Number(c.high));
                    const yL = series.priceToCoordinate(Number(c.low));
                    if (yH != null && yL != null && Number.isFinite(yH) && Number.isFinite(yL) && yH !== yL) {
                        return yL < yH;
                    }
                } catch (e) {}
            }
        }
        return false;
    }

    function safeRoundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(x, y, w, h, r);
            return;
        }
        const rad = Math.min(r, w / 2, h / 2);
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        ctx.lineTo(x + rad, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
    }

    function drawPill(ctx, text, x, y, bg, border, fg) {
        ctx.save();
        ctx.font = 'bold 10px Pretendard Variable, sans-serif';
        const w = ctx.measureText(text).width + 10;
        const h = 16;
        const rx = x - w / 2;
        const ry = y - h / 2;
        ctx.fillStyle = bg;
        ctx.fillRect(rx, ry, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1;
        ctx.strokeRect(rx, ry, w, h);
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y);
        ctx.restore();
    }

    // =========================================================================
    // 14. Brian Shannon Anchored VWAP Engine (Causal · Zero-Lookahead)
    //     - Higher-Low Auto Re-anchoring Support AVWAP + Recent Swing High Resistance AVWAP
    //     - Optional SMA20 Comparison + 3-State Slope (Rising/Flat/Falling) + AVWAP Pinch
    //     - 5-Step Signals: Reclaim Buy, High-Vol Breakout, Next-Bar Fail Stop,
    //       Low-Vol Shakeout Hold, First Close-Below-AVWAP Trailing Exit
    // =========================================================================
    function computeAnchoredVwap(candles) {
        if (!Array.isArray(candles) || candles.length < 30) return null;
        const n = candles.length;
        const len = [5, 7, 10].includes(Number(state.avwapSwingLen)) ? Number(state.avwapSwingLen) : 7;
        const atrArr = computeAtrSeries(candles, 14);
        const closes = candles.map(c => Number(c.close) || 0);
        const sma20 = computeSmaSeries(closes, 20);
        const lastClose = closes[n - 1];
        if (!(lastClose > 0)) return null;

        // 20-bar average volume & rolling max volume (causal)
        const avgVol20 = new Array(n).fill(0);
        const maxVol20 = new Array(n).fill(0);
        let vSum = 0;
        for (let i = 0; i < n; i++) {
            const v = Number(candles[i].volume) || 0;
            vSum += v;
            if (i >= 20) vSum -= (Number(candles[i - 20].volume) || 0);
            avgVol20[i] = vSum / Math.min(20, i + 1);
            let mV = 0;
            for (let k = Math.max(0, i - 19); k <= i; k++) {
                const kv = Number(candles[k].volume) || 0;
                if (kv > mV) mV = kv;
            }
            maxVol20[i] = mV;
        }

        // Causal confirmed swing lows & highs (confirmed at i = p + len)
        const lowConfirmAt = new Map();
        const highConfirmAt = new Map();
        for (let i = len * 2; i < n; i++) {
            const p = i - len;
            const pL = Number(candles[p].low) || 0;
            const pH = Number(candles[p].high) || 0;
            let isL = pL > 0, isH = pH > 0;
            for (let k = p - len; k <= p + len; k++) {
                if (k === p) continue;
                if (k < p ? candles[k].low <= pL : candles[k].low < pL) isL = false;
                if (k < p ? candles[k].high >= pH : candles[k].high > pH) isH = false;
                if (!isL && !isH) break;
            }
            if (isL) lowConfirmAt.set(i, { idx: p, confirmIdx: i, price: pL, time: candles[p].time });
            if (isH) highConfirmAt.set(i, { idx: p, confirmIdx: i, price: pH, time: candles[p].time });
        }

        const calcAvwapFrom = (anchorIdx, endIdx, withBands = false) => {
            const out = new Array(n).fill(null);
            const u1 = withBands ? new Array(n).fill(null) : null;
            const l1 = withBands ? new Array(n).fill(null) : null;
            const u2 = withBands ? new Array(n).fill(null) : null;
            const l2 = withBands ? new Array(n).fill(null) : null;
            // [v211 P1-11] Weighted Welford online variance prevents Float64 cancellation on 1e8+ KRW-BTC
            let wMean = 0, wM2 = 0, vv = 0;
            for (let k = anchorIdx; k <= endIdx; k++) {
                const c = candles[k];
                const typ = ((Number(c.high) || 0) + (Number(c.low) || 0) + (Number(c.close) || 0)) / 3;
                const vol = Number(c.volume) > 0 ? Number(c.volume) : 1;
                vv += vol;
                const delta = typ - wMean;
                wMean += (vol / vv) * delta;
                wM2 += vol * delta * (typ - wMean);
                const vwap = vv > 0 ? wMean : typ;
                out[k] = vwap;
                if (withBands) {
                    const variance = vv > 0 ? Math.max(0, wM2 / vv) : 0;
                    const std = Math.sqrt(variance);
                    const floorP = Math.max(1e-12, vwap * 1e-6);
                    u1[k] = vwap + std;
                    l1[k] = Math.max(floorP, vwap - std);
                    u2[k] = vwap + std * 2;
                    l2[k] = Math.max(floorP, vwap - std * 2);
                }
            }
            return withBands ? { vwap: out, upper1: u1, lower1: l1, upper2: u2, lower2: l2 } : out;
        };

        // Step-by-step causal simulation with Higher-Low Re-anchoring
        let curLowAnchor = null;
        let prevLowPrice = null;
        let curLowSeries = new Array(n).fill(null);
        let curLowBands = null;
        let curHighAnchor = null;
        let curHighSeries = new Array(n).fill(null);

        const activeLowVal = new Array(n).fill(null);
        const activeHighVal = new Array(n).fill(null);
        const anchorChanges = []; // { idx, time, price, isHigherLow }
        const signals = [];       // { idx, time, kind, dir, price, label, pct, bars }
        const closedTrades = [];
        let activeTrade = null;

        // Seed initial low/high anchor from first 30% or first len*2 bars so curve exists early
        let initLowIdx = 0, initHighIdx = 0;
        for (let k = 1; k < Math.min(n, len * 2); k++) {
            if (candles[k].low < candles[initLowIdx].low) initLowIdx = k;
            if (candles[k].high > candles[initHighIdx].high) initHighIdx = k;
        }
        // [v225 P2-06] O(N) incremental Welford accumulators (eliminates ~150x O(N^2) tail recalculations on 10Y charts)
        const stepAvwapAcc = (acc, k) => {
            const c = candles[k];
            const typ = ((Number(c.high) || 0) + (Number(c.low) || 0) + (Number(c.close) || 0)) / 3;
            const vol = Number(c.volume) > 0 ? Number(c.volume) : 1;
            acc.vv += vol;
            const delta = typ - acc.wMean;
            acc.wMean += (vol / acc.vv) * delta;
            acc.wM2 += vol * delta * (typ - acc.wMean);
            return acc.vv > 0 ? acc.wMean : typ;
        };
        const seedAvwapAcc = (anchorIdx, upToIdx) => {
            const acc = { wMean: 0, wM2: 0, vv: 0, lastVal: null };
            for (let k = anchorIdx; k <= upToIdx; k++) acc.lastVal = stepAvwapAcc(acc, k);
            return acc;
        };

        curLowAnchor = { idx: initLowIdx, price: candles[initLowIdx].low, time: candles[initLowIdx].time, isHL: false };
        prevLowPrice = curLowAnchor.price;
        let lowAcc = seedAvwapAcc(initLowIdx, Math.min(n - 1, len * 2 - 1));
        curHighAnchor = { idx: initHighIdx, price: candles[initHighIdx].high, time: candles[initHighIdx].time };
        let highAcc = seedAvwapAcc(initHighIdx, Math.min(n - 1, len * 2 - 1));

        for (let i = len * 2; i < n; i++) {
            let reseededHigh = false;
            let reseededLow = false;
            // Check newly confirmed swing high
            if (highConfirmAt.has(i)) {
                const sh = highConfirmAt.get(i);
                if (!curHighAnchor || sh.price >= curHighAnchor.price * 0.96 || (sh.idx - curHighAnchor.idx) >= 35) {
                    curHighAnchor = sh;
                    highAcc = seedAvwapAcc(sh.idx, i);
                    reseededHigh = true;
                }
            }
            // Check newly confirmed swing low -> Brian Shannon Higher-Low Re-anchoring!
            if (lowConfirmAt.has(i)) {
                const sl = lowConfirmAt.get(i);
                const isHL = prevLowPrice != null && sl.price > prevLowPrice * 1.003;
                const stale = curLowAnchor && (sl.idx - curLowAnchor.idx) >= 55;
                const lowerReset = curLowAnchor && sl.price < curLowAnchor.price * 0.97 && !activeTrade;
                if (isHL || stale || lowerReset) {
                    curLowAnchor = { ...sl, isHL };
                    lowAcc = seedAvwapAcc(sl.idx, i);
                    reseededLow = true;
                    if (isHL) {
                        anchorChanges.push({ idx: sl.idx, time: sl.time, price: sl.price, isHL: true });
                    }
                }
                prevLowPrice = sl.price;
            }

            const vLow = reseededLow ? lowAcc.lastVal : stepAvwapAcc(lowAcc, i);
            const vHigh = reseededHigh ? highAcc.lastVal : stepAvwapAcc(highAcc, i);
            activeLowVal[i] = vLow;
            activeHighVal[i] = vHigh;
            if (!(vLow > 0)) continue;

            const c = candles[i];
            const prev = candles[i - 1];
            const atr = atrArr[i] || (c.close * 0.02);
            const rng = Math.max(1e-9, c.high - c.low);
            const body = Math.abs(c.close - c.open);
            const vol = Number(c.volume) || 0;
            const avgV = avgVol20[i] || 1;
            const vLowPrev5 = i >= 5 && curLowSeries[i - 5] > 0 ? curLowSeries[i - 5] : (i >= 1 && curLowSeries[i - 1] > 0 ? curLowSeries[i - 1] : vLow);
            const slopeNorm = (vLow - vLowPrev5) / Math.max(1e-9, atr);
            const slopeState = slopeNorm >= 0.06 ? 'rising' : (slopeNorm <= -0.06 ? 'falling' : 'flat');

            // 1) Manage active Shannon trade
            if (activeTrade) {
                const isNextBar = (i === activeTrade.entryIdx + 1);
                const isBigBear = c.close < c.open && (body / rng) >= 0.42;
                // Step 4: Next-bar high-volume big bearish failure stop
                if (isNextBar && isBigBear && (avgV <= 0 || vol >= avgV * 1.15) && c.close < activeTrade.entry) {
                    const pct = ((c.close - activeTrade.entry) / activeTrade.entry) * 100;
                    signals.push({
                        idx: i, time: c.time, kind: 'fail_stop', dir: -1, price: c.close,
                        label: `⚠️ 익일 손절 (${pct.toFixed(1)}%)`, pct, bars: 1
                    });
                    closedTrades.push({ entryIdx: activeTrade.entryIdx, exitIdx: i, pct, bars: 1, reason: 'fail_stop' });
                    activeTrade = null;
                    continue;
                }
                // Step 5B: First close strictly below AVWAP -> Full Trailing Exit
                if (c.close < vLow * 0.999) {
                    const pct = ((c.close - activeTrade.entry) / activeTrade.entry) * 100;
                    const bars = i - activeTrade.entryIdx;
                    signals.push({
                        idx: i, time: c.time, kind: 'close_exit', dir: -1, price: c.close,
                        label: `🔴 청산 (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% · ${bars}봉)`, pct, bars
                    });
                    closedTrades.push({ entryIdx: activeTrade.entryIdx, exitIdx: i, pct, bars, reason: 'close_exit' });
                    activeTrade = null;
                    continue;
                }
                // Step 5A: Low-volume big bear candle ABOVE AVWAP -> Shakeout Hold!
                if (isBigBear && avgV > 0 && vol <= avgV * 0.68 && c.close >= vLow) {
                    signals.push({
                        idx: i, time: c.time, kind: 'shakeout_hold', dir: 0, price: c.high,
                        label: '🛡️ 저거래량 홀딩'
                    });
                }
                continue;
            }

            // 2) Evaluate new Shannon entry (only when not currently in trade)
            const isBull = c.close > c.open;
            const prevV = curLowSeries[i - 1] || vLow;
            const touchedAndReclaimed = isBull
                && slopeState !== 'falling'
                && (c.low <= vLow * 1.008 || prev.close <= prevV * 1.004)
                && c.close > vLow * 1.002
                && (c.close - vLow) <= atr * 1.65;
            const highVolBreakout = isBull
                && slopeState !== 'falling'
                && prev.close <= prevV * 1.01
                && c.close > vLow * 1.005
                && avgV > 0 && vol >= avgV * 1.55 && vol >= maxVol20[i] * 0.92;

            if (highVolBreakout || (touchedAndReclaimed && (curLowAnchor.isHL || slopeState === 'rising'))) {
                const kind = highVolBreakout ? 'vol_breakout' : 'reclaim';
                signals.push({
                    idx: i, time: c.time, kind, dir: 1, price: c.close,
                    label: highVolBreakout ? '💥 대량거래 돌파' : '🟢 AVWAP 안착'
                });
                activeTrade = { entryIdx: i, entryTime: c.time, entry: c.close, kind };
            }
        }

        // Major Cycle High Resistance AVWAP (Brian Shannon rule: keep the highest peak within ~180 bars
        // until price actually breaks above it, rather than prematurely resetting to a minor lower high)
        const majorLookbackStart = Math.max(0, n - 180);
        const majorLookbackEnd = Math.max(majorLookbackStart, n - Math.max(4, Math.floor(len * 0.6)));
        let majorHiIdx = -1, majorHiPx = -Infinity;
        for (let k = majorLookbackStart; k <= majorLookbackEnd; k++) {
            const hk = Number(candles[k].high) || 0;
            if (hk > majorHiPx) {
                majorHiPx = hk;
                majorHiIdx = k;
            }
        }
        if (majorHiIdx >= 0 && (!curHighAnchor || majorHiPx > curHighAnchor.price * 1.015)) {
            curHighAnchor = { idx: majorHiIdx, price: majorHiPx, time: candles[majorHiIdx].time, isMajor: true };
            curHighSeries = calcAvwapFrom(majorHiIdx, n - 1);
        }

        // Latest status telemetry
        if (curLowAnchor) {
            curLowBands = calcAvwapFrom(curLowAnchor.idx, n - 1, true);
        }
        const lastLowAvwap = curLowSeries[n - 1];
        const lastHighAvwap = curHighSeries[n - 1];
        const lastSma20 = sma20[n - 1];
        const lastAtr = atrArr[n - 1] || (lastClose * 0.02);
        const lowPrev5 = n >= 6 && curLowSeries[n - 6] > 0 ? curLowSeries[n - 6] : lastLowAvwap;
        const slopeNormNow = (lastLowAvwap && lowPrev5) ? (lastLowAvwap - lowPrev5) / Math.max(1e-9, lastAtr) : 0;
        const slopeNow = slopeNormNow >= 0.06 ? 'rising' : (slopeNormNow <= -0.06 ? 'falling' : 'flat');
        const slopeLabel = slopeNow === 'rising' ? '↗ 상승 지지' : (slopeNow === 'falling' ? '↘ 하락 저항' : '→ 평평·수렴');
        const distPct = lastLowAvwap > 0 ? ((lastClose - lastLowAvwap) / lastLowAvwap) * 100 : 0;
        const pinchGapAtr = (lastLowAvwap > 0 && lastHighAvwap > 0) ? Math.abs(lastHighAvwap - lastLowAvwap) / Math.max(1e-9, lastAtr) : 99;
        const isPinch = pinchGapAtr <= 1.25;
        const beatsSma20 = !!(lastSma20 > 0 && lastLowAvwap > 0 && lastClose < lastSma20 && lastClose >= lastLowAvwap * 0.992);

        const totalClosed = closedTrades.length;
        const winCnt = closedTrades.filter(t => t.pct > 0).length;
        const avgPct = totalClosed > 0 ? closedTrades.reduce((s, t) => s + t.pct, 0) / totalClosed : 0;
        const entrySignals = signals.filter(s => s.kind === 'reclaim' || s.kind === 'vol_breakout');

        return {
            lowAnchor: curLowAnchor,
            highAnchor: curHighAnchor,
            lowSeries: curLowSeries,
            lowUpper1: curLowBands ? curLowBands.upper1 : null,
            lowLower1: curLowBands ? curLowBands.lower1 : null,
            lowUpper2: curLowBands ? curLowBands.upper2 : null,
            lowLower2: curLowBands ? curLowBands.lower2 : null,
            highSeries: curHighSeries,
            activeLowHistory: activeLowVal,
            sma20,
            anchorChanges: anchorChanges.slice(-6),
            signals: signals.slice(-24),
            allSignals: signals,
            allEntrySignals: entrySignals,
            activeTrade,
            lastClose,
            lastLowAvwap,
            lastHighAvwap,
            lastSma20,
            slopeNow,
            slopeLabel,
            distPct,
            isPinch,
            beatsSma20,
            totalClosed,
            winRate: totalClosed > 0 ? Math.round((winCnt / totalClosed) * 100) : 0,
            avgPct,
        };
    }

    function drawOnCanvas(ctx, chart, series) {
        if (!ctx || !chart || !series) return;
        const timeScale = chart.timeScale();
        const W = ctx.canvas.clientWidth || ctx.canvas.width || 900;
        const H = ctx.canvas.clientHeight || ctx.canvas.height || 500;
        const tsW = (timeScale && typeof timeScale.width === 'function') ? timeScale.width() : 0;
        const rightX = (Number.isFinite(tsW) && tsW > 60) ? Math.min(W, Math.round(tsW)) : (W - 64);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, rightX, H);
        ctx.clip();

        // 1. Minervini VCP Contraction Boxes + Pivot Line
        if (state.showVcp && state.vcp) {
            const v = state.vcp;
            const palette = [
                { fill: 'rgba(56, 189, 248, 0.08)', stroke: '#38bdf8' },
                { fill: 'rgba(16, 185, 129, 0.11)', stroke: '#10b981' },
                { fill: 'rgba(250, 204, 21, 0.14)', stroke: '#facc15' },
            ];
            (v.contractions || []).forEach((box, idx) => {
                const x1 = timeScale.timeToCoordinate(box.startTime);
                const x2 = timeScale.timeToCoordinate(box.endTime);
                const y1 = series.priceToCoordinate(box.high);
                const y2 = series.priceToCoordinate(box.low);
                if (x1 == null || x2 == null || y1 == null || y2 == null) return;
                if ([x1, x2, y1, y2].some((vNum) => isNaN(vNum))) return;
                const col = palette[idx % palette.length];
                const left = Math.max(40, Math.min(x1, x2));
                const width = Math.max(8, Math.abs(x2 - x1));
                const top = Math.min(y1, y2);
                const height = Math.max(4, Math.abs(y2 - y1));
                if (top > H + 10 || top + height < -10) return;

                ctx.save();
                ctx.fillStyle = col.fill;
                ctx.fillRect(left, top, width, height);
                ctx.strokeStyle = col.stroke;
                ctx.lineWidth = 1.25;
                ctx.setLineDash([4, 3]);
                ctx.strokeRect(left, top, width, height);
                ctx.setLineDash([]);
                ctx.restore();

                drawPill(ctx, `${box.label} -${box.depthPct}%`, left + width / 2, Math.max(14, top - 10), 'rgba(15,23,42,0.9)', col.stroke, col.stroke);
            });

            // Pivot Breakout Dashed Line
            if (v.pivotPrice) {
                const yPiv = series.priceToCoordinate(v.pivotPrice);
                if (yPiv !== null && !isNaN(yPiv) && yPiv > 4 && yPiv < H - 4) {
                    ctx.save();
                    ctx.strokeStyle = '#10b981';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([6, 4]);
                    ctx.beginPath();
                    ctx.moveTo(46, yPiv);
                    ctx.lineTo(rightX, yPiv);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.restore();
                    drawPill(ctx, `VCP Pivot ${fmtPx(v.pivotPrice, state.isOverseas)}`, rightX - 64, yPiv - 11, 'rgba(6,78,59,0.95)', '#10b981', '#a7f3d0');
                }
            }
        }

        // 2. William O'Neil Distribution Days (D) & Follow-Through Days (★ FTD)
        if (state.showOneil && state.oneil) {
            const _onS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            (state.oneil.distDays || []).forEach((d) => {
                const x = timeScale.timeToCoordinate(d.time);
                const y = series.priceToCoordinate(d.high);
                if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
                const bg = d.recent25 ? 'rgba(185, 28, 28, 0.92)' : 'rgba(100, 116, 139, 0.72)';
                const br = d.recent25 ? '#f87171' : '#94a3b8';
                drawPill(ctx, 'D', x, Math.max(12, Math.min(H - 12, y - 14 * _onS)), bg, br, '#ffffff');
            });
            (state.oneil.ftdDays || []).forEach((f) => {
                const x = timeScale.timeToCoordinate(f.time);
                const y = series.priceToCoordinate(f.low);
                if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
                drawPill(ctx, `★ FTD`, x, Math.max(12, Math.min(H - 12, y + 16 * _onS)), 'rgba(6, 78, 59, 0.94)', '#fbbf24', '#fde047');
            });
        }

        // 3. Stockbee Momentum Burst (MB) & Episodic Pivot (EP)
        if (state.showStockbee && state.stockbee) {
            const _sbS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            const ftdTimes = new Set(
                (state.showOneil && state.oneil && Array.isArray(state.oneil.ftdDays))
                    ? state.oneil.ftdDays.map((f) => String(f.time))
                    : []
            );
            (state.stockbee.events || []).forEach((ev) => {
                const x = timeScale.timeToCoordinate(ev.time);
                const y = series.priceToCoordinate(ev.low);
                if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
                const isEp = ev.type === 'EP';
                const yOffset = ftdTimes.has(String(ev.time)) ? 34 : 16;
                drawPill(
                    ctx,
                    isEp ? `⚡EP` : `🚀MB`,
                    x,
                    Math.max(12, Math.min(H - 12, y + yOffset * _sbS)),
                    isEp ? 'rgba(124, 58, 237, 0.92)' : 'rgba(2, 132, 199, 0.92)',
                    isEp ? '#c4b5fd' : '#7dd3fc',
                    '#ffffff'
                );
            });
        }

        // 4. Smart Money Concepts Structure & Liquidity (BOS/CHoCH, Strong/Weak, EQH/EQL, Premium/Discount, HTF H/L)
        if (state.showSmc && state.smc) {
            drawSmcOnCanvas(ctx, timeScale, series, W, H, rightX, state.smc);
        }
        // 4B. Liquidity Sweep Reversal & Targets (Opt-in inside SMC)
        if (state.showSmc && state.smcShowSweep && state.smcSweep) {
            drawSmcSweepOnCanvas(ctx, timeScale, series, W, H, rightX, state.smcSweep);
        }

        // 5. Auto Fibonacci Pullback & Reversal Zones (A->B, 3 Zones, Signals, SL/TP1/TP2, Dashboard)
        if (state.showAutoFib && state.autoFib) {
            drawAutoFibOnCanvas(ctx, timeScale, series, W, H, rightX, state.autoFib);
        }

        // 6. Orderflow Volume Support & Resistance (Active Res/Sup, Mitigation, B/S/D Box, Diamonds, S/R Flip)
        if (state.showVolSr && state.volSr) {
            drawVolSrOnCanvas(ctx, timeScale, series, W, H, rightX, state.volSr);
        }
        // 6B. MTF Volume-Based Fractal Wick S/R Overlay (Optional inside Volume S/R)
        if (state.showVolSr && state.vsrShowMtfWick && state.mtfWick) {
            drawMtfWickZonesOnCanvas(ctx, timeScale, series, W, H, rightX, state.mtfWick);
        }

        // 7. Key Level Confluence & Target Zones (Multi-Source Zones, Hold/Breakout, 3-Tier TP + Snap TP2, Profile Table)
        if (state.showKlc && state.klc) {
            drawKlcOnCanvas(ctx, timeScale, series, W, H, rightX, state.klc);
        }

        // 8. Market Matrix Optional Main-Chart Overlays (Linear Regression Channel ±2σ & EMA 89)
        if (state.showMtf && state.mtf && (state.mtfShowReg || state.mtfShowEma89)) {
            drawMtfMainOverlays(ctx, timeScale, series, W, H, rightX, state.mtf);
        }

        // 9. Auto Chart Patterns (13 Geometric Patterns + Extension Rays + EMA 200 Filter)
        if (state.showAcp && state.acp) {
            drawAutoPatternsOnCanvas(ctx, timeScale, series, W, H, rightX, state.acp);
        }

        // 10. Top 5 Pack — SuperTrend (ATR Dynamic Trailing Trendline + Buy/Sell Flips)
        if (state.showTop5 && state.top5ShowSt && state.top5 && state.top5.st) {
            drawSuperTrendOnCanvas(ctx, timeScale, series, W, H, rightX, state.top5);
        }

        // 11. Classic Essential Pack — Ichimoku Cloud · Bollinger Bands · 5-EMA Ribbon
        if (state.showClassic && state.classic) {
            drawClassicOnCanvas(ctx, timeScale, series, W, H, rightX, state.classic);
        }

        // 12~19. Anchored VWAP + TradingView Top-20 Legend Overlay Engines
        const needTightRight = (state.showAvwap && state.avwap)
            || (state.showNw && state.nw)
            || (state.showAtrend && state.atrend)
            || (state.showMdiv && state.mdiv)
            || (state.showMl && state.ml);
        if (needTightRight) {
            let priceScaleW = 84;
            try {
                if (chart && typeof chart.priceScale === 'function') {
                    const ps = chart.priceScale('right');
                    if (ps && typeof ps.width === 'function') {
                        const pw = Number(ps.width());
                        if (Number.isFinite(pw) && pw > 40) priceScaleW = Math.ceil(pw) + 8;
                    }
                }
            } catch (e) {}
            const avRightX = Math.max(120, Math.min(rightX, W - priceScaleW));

            if (state.showAvwap && state.avwap) {
                drawAvwapOnCanvas(ctx, timeScale, series, W, H, avRightX, state.avwap);
            }
            const tvl = window.ChartTvLegends;
            if (tvl) {
                if (state.showNw && state.nw && typeof tvl.drawKernelBandsOnCanvas === 'function') {
                    tvl.drawKernelBandsOnCanvas(ctx, timeScale, series, W, H, avRightX, state.candles, state.nw, {
                        isOverseas: state.isOverseas,
                        showTrendlines: state.nwShowTl
                    });
                }
                if (state.showAtrend && state.atrend && typeof tvl.drawAlphaPackOnCanvas === 'function') {
                    tvl.drawAlphaPackOnCanvas(ctx, timeScale, series, W, H, avRightX, state.candles, state.atrend, {
                        isOverseas: state.isOverseas,
                        showAlpha: state.atShowAlpha,
                        showHull: state.atShowHull,
                        showChand: state.atShowChand,
                        showPivotSt: state.atShowPivotSt,
                        showUtBot: state.atShowUtBot
                    });
                }
                if (state.showMdiv && state.mdiv && typeof tvl.drawMultiDivOnCanvas === 'function') {
                    tvl.drawMultiDivOnCanvas(ctx, timeScale, series, W, H, avRightX, state.candles, state.mdiv);
                }
                if (state.showMl && state.ml && typeof tvl.drawLorentzianOnCanvas === 'function') {
                    tvl.drawLorentzianOnCanvas(ctx, timeScale, series, W, H, avRightX, state.candles, state.ml, {
                        showKernel: state.mlUseKernel
                    });
                }
            }
        }
        ctx.restore();
    }

    function drawAvwapOnCanvas(ctx, timeScale, series, W, H, rightX, av) {
        if (!av || !state.candles.length) return;
        const isLight = document.body && document.body.classList.contains('light-theme');
        const toX = (t) => {
            try { const x = timeScale.timeToCoordinate(t); return x != null && Number.isFinite(x) ? x : null; } catch (e) { return null; }
        };
        const toY = (p) => {
            try { const y = series.priceToCoordinate(p); return y != null && Number.isFinite(y) ? y : null; } catch (e) { return null; }
        };

        const drawCurveSeries = (arr, color, width, dash = [], maxIdx = state.candles.length - 1, breakOnJump = false) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.setLineDash(dash);
            ctx.beginPath();
            let started = false;
            let prevVal = null;
            const limit = Math.min(state.candles.length - 1, maxIdx);
            for (let i = 0; i <= limit; i++) {
                const v = arr[i];
                if (v == null || !(v > 0)) { started = false; prevVal = null; continue; }
                const x = toX(state.candles[i].time);
                const y = toY(v);
                if (x == null || y == null || x < 2 || x > rightX + 4) { started = false; prevVal = null; continue; }
                if (breakOnJump && prevVal != null && Math.abs(v - prevVal) / Math.max(1e-9, prevVal) > 0.045) {
                    started = false;
                }
                if (!started) { ctx.moveTo(x, y); started = true; }
                else ctx.lineTo(x, y);
                prevVal = v;
            }
            ctx.stroke();
            ctx.restore();
        };

        // 0) Historical Higher-Low re-anchored AVWAP trail (before current active anchor) + subtle HL pivot dots
        if (Array.isArray(av.activeLowHistory) && av.lowAnchor && av.lowAnchor.idx > 2) {
            drawCurveSeries(
                av.activeLowHistory,
                isLight ? 'rgba(15, 23, 42, 0.34)' : 'rgba(16, 185, 129, 0.42)',
                1.4,
                [4, 4],
                av.lowAnchor.idx,
                true
            );
            (av.anchorChanges || []).forEach(ac => {
                if (av.lowAnchor && ac.idx === av.lowAnchor.idx) return;
                const ax = toX(ac.time), ay = toY(ac.price);
                if (ax == null || ay == null || ax < 10 || ax > rightX - 4) return;
                ctx.save();
                ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.55)' : 'rgba(52, 211, 153, 0.65)';
                ctx.beginPath();
                ctx.arc(ax, ay, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            });
        }

        // 1) Optional Pinch compression band between Low & High AVWAP near latest bars
        if (av.isPinch && state.avwapShowHigh && av.lastLowAvwap > 0 && av.lastHighAvwap > 0) {
            const y1 = toY(av.lastHighAvwap), y2 = toY(av.lastLowAvwap);
            const xStart = toX(state.candles[Math.max(0, state.candles.length - 18)].time);
            if (y1 != null && y2 != null && xStart != null && xStart < rightX) {
                ctx.save();
                ctx.fillStyle = isLight ? 'rgba(245, 158, 11, 0.14)' : 'rgba(251, 191, 36, 0.12)';
                ctx.fillRect(Math.max(4, xStart), Math.min(y1, y2), Math.max(18, rightX - Math.max(4, xStart)), Math.max(4, Math.abs(y2 - y1)));
                ctx.restore();
            }
        }

        // 2) Optional 20-day SMA comparison line
        if (state.avwapShowSma20 && Array.isArray(av.sma20)) {
            drawCurveSeries(av.sma20, isLight ? 'rgba(217, 119, 6, 0.72)' : 'rgba(251, 191, 36, 0.68)', 1.3, [3, 3]);
        }

        // 3) Major Swing High AVWAP (Resistance)
        if (state.avwapShowHigh && Array.isArray(av.highSeries)) {
            const hiClr = isLight ? '#e11d48' : '#fb7185';
            drawCurveSeries(av.highSeries, hiClr, 2.0, [6, 4]);
            if (av.highAnchor) {
                const hx = toX(av.highAnchor.time), hy = toY(av.highAnchor.price);
                if (hx != null && hy != null && hx >= 10 && hx <= rightX - 4) {
                    ctx.save();
                    ctx.fillStyle = hiClr;
                    ctx.beginPath(); ctx.arc(hx, hy, 4.8, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = isLight ? '#ffffff' : '#020617';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                    const hTxt = '⚓ 고점 기준';
                    ctx.font = '800 10px Pretendard, sans-serif';
                    const tw = ctx.measureText(hTxt).width + 10;
                    const bx = Math.max(6, Math.min(rightX - tw - 4, hx - tw / 2));
                    const by = Math.max(14, hy - 18);
                    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.88)';
                    safeRoundRect(ctx, bx, by - 8, tw, 16, 4);
                    ctx.fill();
                    ctx.strokeStyle = hiClr;
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.fillStyle = hiClr;
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(hTxt, bx + 5, by);
                    ctx.restore();
                }
            }
        }

        // 4) Active Higher-Low Support AVWAP (Shannon Signature Bold Line) + Optional ±1σ / ±2σ Bands
        const lowClr = isLight ? '#0f172a' : '#10b981';
        if (state.avwapShowBands && Array.isArray(av.lowUpper1) && Array.isArray(av.lowLower1)) {
            const fillBand = (upArr, loArr, fillStyle) => {
                const topPts = [];
                const botPts = [];
                for (let i = 0; i < state.candles.length; i++) {
                    const u = upArr[i], l = loArr[i];
                    if (u == null || l == null || !(u > 0) || !(l > 0)) continue;
                    const x = toX(state.candles[i].time);
                    const yu = toY(u), yl = toY(l);
                    if (x == null || yu == null || yl == null || x < 2 || x > rightX + 4) continue;
                    topPts.push({ x, y: yu });
                    botPts.push({ x, y: yl });
                }
                if (topPts.length >= 2) {
                    ctx.save();
                    ctx.fillStyle = fillStyle;
                    ctx.beginPath();
                    topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
                    for (let idx = botPts.length - 1; idx >= 0; idx--) ctx.lineTo(botPts[idx].x, botPts[idx].y);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                }
            };
            if (Array.isArray(av.lowUpper2) && Array.isArray(av.lowLower2)) {
                fillBand(av.lowUpper2, av.lowLower2, isLight ? 'rgba(14, 165, 233, 0.05)' : 'rgba(56, 189, 248, 0.05)');
                drawCurveSeries(av.lowUpper2, isLight ? 'rgba(217, 119, 6, 0.55)' : 'rgba(251, 191, 36, 0.45)', 1.1, [3, 4]);
                drawCurveSeries(av.lowLower2, isLight ? 'rgba(217, 119, 6, 0.55)' : 'rgba(251, 191, 36, 0.45)', 1.1, [3, 4]);
            }
            fillBand(av.lowUpper1, av.lowLower1, isLight ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.09)');
            drawCurveSeries(av.lowUpper1, isLight ? 'rgba(5, 150, 105, 0.62)' : 'rgba(52, 211, 153, 0.58)', 1.25, [5, 4]);
            drawCurveSeries(av.lowLower1, isLight ? 'rgba(5, 150, 105, 0.62)' : 'rgba(52, 211, 153, 0.58)', 1.25, [5, 4]);
        }
        drawCurveSeries(av.lowSeries, lowClr, 2.6, []);
        if (av.lowAnchor) {
            const lx = toX(av.lowAnchor.time), ly = toY(av.lowAnchor.price);
            if (lx != null && ly != null && lx >= 10 && lx <= rightX - 4) {
                ctx.save();
                ctx.fillStyle = lowClr;
                ctx.beginPath(); ctx.arc(lx, ly, 5.2, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = isLight ? '#ffffff' : '#020617';
                ctx.lineWidth = 1.6;
                ctx.stroke();
                const lTxt = av.lowAnchor.isHL ? '⚓ HL 기준점' : '⚓ 저점 기준';
                ctx.font = '800 10px Pretendard, sans-serif';
                const tw = ctx.measureText(lTxt).width + 10;
                const bx = Math.max(6, Math.min(rightX - tw - 4, lx - tw / 2));
                const by = Math.min(H - 14, ly + 17);
                ctx.fillStyle = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(15,23,42,0.90)';
                safeRoundRect(ctx, bx, by - 8, tw, 16, 4);
                ctx.fill();
                ctx.strokeStyle = lowClr;
                ctx.lineWidth = 1.1;
                ctx.stroke();
                ctx.fillStyle = isLight ? '#0f172a' : '#34d399';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(lTxt, bx + 5, by);
                ctx.restore();
            }
        }

        // Track occupied boxes so right-edge tags & 5-step signals never collide
        const placedBoxes = [];
        const collides = (x1, y1, w1, h1) => placedBoxes.some(b =>
            x1 < b.x + b.w + 4 && x1 + w1 + 4 > b.x && y1 < b.y + b.h + 3 && y1 + h1 + 3 > b.y
        );

        // 5) Right-edge price pills (strictly inside chart area left of Y-axis, with Pinch separation)
        const drawEdgeTag = (yPos, text, borderClr, fillBg, textFg) => {
            if (yPos == null || yPos < 14 || yPos > H - 14) return;
            ctx.save();
            ctx.font = '800 10.5px Pretendard, sans-serif';
            const tw = ctx.measureText(text).width + 14;
            const bx = Math.max(8, rightX - tw - 6);
            const by = yPos - 9;
            ctx.fillStyle = fillBg;
            safeRoundRect(ctx, bx, by, tw, 18, 4);
            ctx.fill();
            ctx.strokeStyle = borderClr;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = textFg;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, bx + 7, yPos);
            ctx.restore();
            placedBoxes.push({ x: bx, y: by, w: tw, h: 18 });
        };
        let yLowTag = av.lastLowAvwap > 0 ? toY(av.lastLowAvwap) : null;
        let yHighTag = (state.avwapShowHigh && av.lastHighAvwap > 0) ? toY(av.lastHighAvwap) : null;
        if (yLowTag != null && yHighTag != null && Math.abs(yLowTag - yHighTag) < 22) {
            const mid = (yLowTag + yHighTag) / 2;
            if (av.lastHighAvwap >= av.lastLowAvwap) {
                yHighTag = Math.max(16, mid - 12);
                yLowTag = Math.min(H - 16, mid + 12);
            } else {
                yLowTag = Math.max(16, mid - 12);
                yHighTag = Math.min(H - 16, mid + 12);
            }
        }
        if (yLowTag != null) {
            drawEdgeTag(
                yLowTag,
                `⚓ 지지 AVWAP ${fmtPx(av.lastLowAvwap, state.isOverseas)}`,
                lowClr,
                isLight ? '#0f172a' : 'rgba(6, 78, 59, 0.94)',
                isLight ? '#ffffff' : '#a7f3d0'
            );
        }
        if (yHighTag != null) {
            drawEdgeTag(
                yHighTag,
                `⚓ 고점 AVWAP ${fmtPx(av.lastHighAvwap, state.isOverseas)}`,
                isLight ? '#be123c' : '#fb7185',
                isLight ? '#be123c' : 'rgba(136, 19, 55, 0.92)',
                '#ffe4e6'
            );
        }

        // 6) 5-Step Shannon Markers (TradingView-clean arrows + translucent bordered badges + 2D de-collision)
        if (state.avwapShowMarkers && Array.isArray(av.signals)) {
            // Render newest-first priority for text pills so the most recent signals always get crisp labels
            const visibleSigs = av.signals
                .map(s => {
                    const c = state.candles[s.idx];
                    if (!c) return null;
                    const x = toX(s.time);
                    if (x == null || x < 14 || x > rightX - 10) return null;
                    const isUp = s.kind === 'reclaim' || s.kind === 'vol_breakout';
                    const yBase = isUp ? toY(c.low) : toY(c.high);
                    if (yBase == null) return null;
                    return { s, c, x, yBase, isUp };
                })
                .filter(Boolean)
                .reverse();

            visibleSigs.forEach(({ s, x, yBase, isUp }) => {
                const isHold = s.kind === 'shakeout_hold';
                const accent = isUp
                    ? (s.kind === 'vol_breakout' ? (isLight ? '#0284c7' : '#38bdf8') : (isLight ? '#059669' : '#34d399'))
                    : (isHold ? (isLight ? '#b45309' : '#fbbf24') : (isLight ? '#dc2626' : '#f87171'));

                // Compact TradingView-style triangle pointer right next to the candle wick
                const triTipY = isUp ? Math.min(H - 12, yBase + 4) : Math.max(12, yBase - 4);
                const triBaseY = isUp ? triTipY + 6 : triTipY - 6;
                ctx.save();
                ctx.fillStyle = accent;
                ctx.beginPath();
                ctx.moveTo(x, triTipY);
                ctx.lineTo(x - 4.2, triBaseY);
                ctx.lineTo(x + 4.2, triBaseY);
                ctx.closePath();
                ctx.fill();
                ctx.restore();

                // Compact readable badge label
                let shortLbl = s.label;
                if (s.kind === 'reclaim') shortLbl = '안착';
                else if (s.kind === 'vol_breakout') shortLbl = '💥돌파';
                else if (s.kind === 'shakeout_hold') shortLbl = '🛡️홀딩';
                else if (s.kind === 'fail_stop') shortLbl = `⚠️손절 ${Number(s.pct || 0).toFixed(1)}%`;
                else if (s.kind === 'close_exit') {
                    const p = Number(s.pct || 0);
                    shortLbl = `청산 ${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;
                }

                ctx.save();
                ctx.font = '800 10px Pretendard, sans-serif';
                const tw = Math.ceil(ctx.measureText(shortLbl).width) + 10;
                const th = 16;
                const bx = Math.max(6, Math.min(rightX - tw - 6, Math.round(x - tw / 2)));

                // Find non-overlapping vertical slot (max 2 tiers away from candle; skip pill if crowded, keeping clean triangle)
                let chosenBy = null;
                const offsets = isUp ? [13, 31, 49] : [-29, -47, -65];
                for (let oi = 0; oi < offsets.length; oi++) {
                    const candY = Math.max(6, Math.min(H - th - 6, Math.round(yBase + offsets[oi])));
                    if (!collides(bx, candY, tw, th)) {
                        chosenBy = candY;
                        break;
                    }
                }
                if (chosenBy != null) {
                    ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.93)' : 'rgba(15, 23, 42, 0.88)';
                    safeRoundRect(ctx, bx, chosenBy, tw, th, 4);
                    ctx.fill();
                    ctx.strokeStyle = accent;
                    ctx.lineWidth = 1.15;
                    ctx.stroke();
                    ctx.fillStyle = accent;
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(shortLbl, bx + 5, chosenBy + th / 2 + 0.5);
                    placedBoxes.push({ x: bx, y: chosenBy, w: tw, h: th });
                }
                ctx.restore();
            });
        }
    }

    // =========================================================================
    // 13. Classic Essential Pack Engine: Ichimoku Cloud · 5-EMA Ribbon · BB · Stochastic · ADX/±DI
    // =========================================================================
    function computeClassicPack(candles) {
        const n = candles.length;
        if (n < 28) return null;
        const highs = candles.map((c) => Number(c.high));
        const lows = candles.map((c) => Number(c.low));
        const closes = candles.map((c) => Number(c.close));
        const lastClose = closes[n - 1];

        // 1) Ichimoku Cloud (9, 26, 52, displaced +26)
        const midRange = (idx, len) => {
            if (idx < len - 1) return null;
            let hi = -Infinity, lo = Infinity;
            for (let j = idx - len + 1; j <= idx; j++) {
                if (highs[j] > hi) hi = highs[j];
                if (lows[j] < lo) lo = lows[j];
            }
            return (hi + lo) / 2;
        };
        const tenkan = new Array(n).fill(null);
        const kijun = new Array(n).fill(null);
        const rawSpanA = new Array(n).fill(null);
        const rawSpanB = new Array(n).fill(null);
        const disp = n >= 60 ? 26 : Math.max(8, Math.floor(n / 3));
        const spanBLen = Math.min(52, Math.max(14, n - disp - Math.min(8, Math.floor(n / 6))));
        for (let i = 0; i < n; i++) {
            tenkan[i] = midRange(i, 9);
            kijun[i] = midRange(i, Math.min(26, Math.max(12, Math.floor(n / 2))));
            if (tenkan[i] != null && kijun[i] != null) rawSpanA[i] = (tenkan[i] + kijun[i]) / 2;
            rawSpanB[i] = midRange(i, spanBLen);
        }
        const spanA = new Array(n).fill(null);
        const spanB = new Array(n).fill(null);
        for (let i = 0; i < n; i++) {
            const src = i - disp;
            if (src >= 0) {
                spanA[i] = rawSpanA[src];
                spanB[i] = rawSpanB[src];
            }
        }
        const futureSpanA = [];
        const futureSpanB = [];
        for (let k = 1; k <= disp; k++) {
            const src = n - 1 - disp + k;
            if (src >= 0 && src < n) {
                futureSpanA.push(rawSpanA[src]);
                futureSpanB.push(rawSpanB[src]);
            }
        }
        const curA = spanA[n - 1], curB = spanB[n - 1];
        let ichiPos = '표본 부족', ichiThickPct = 0, ichiCloudBull = true;
        if (curA != null && curB != null && lastClose > 0) {
            const topC = Math.max(curA, curB), botC = Math.min(curA, curB);
            ichiThickPct = Number((((topC - botC) / lastClose) * 100).toFixed(2));
            ichiCloudBull = curA >= curB;
            if (lastClose > topC) ichiPos = '구름 위 (상승·지지)';
            else if (lastClose < botC) ichiPos = '구름 아래 (하락·저항)';
            else ichiPos = '구름 내부 (변곡·관망)';
        }

        // 2) 5-EMA Ribbon (9, 21, 50, 100, 200)
        const ema9 = computeEmaSeries(closes, 9);
        const ema21 = computeEmaSeries(closes, 21);
        const ema50 = computeEmaSeries(closes, 50);
        const ema100 = computeEmaSeries(closes, 100);
        const ema200 = computeEmaSeries(closes, 200);
        const e9 = ema9[n - 1], e21 = ema21[n - 1], e50 = ema50[n - 1], e100 = ema100[n - 1], e200 = ema200[n - 1];
        let emaAlign = '혼조';
        if (e9 != null && e21 != null && e50 != null) {
            if (e9 > e21 && e21 > e50 && (e100 == null || e50 > e100)) emaAlign = '정배열 (상승 우위)';
            else if (e9 < e21 && e21 < e50 && (e100 == null || e50 < e100)) emaAlign = '역배열 (하락 우위)';
        }
        let ema921Cross = null;
        for (let i = n - 1; i >= Math.max(1, n - 40); i--) {
            if (ema9[i - 1] != null && ema21[i - 1] != null && ema9[i] != null && ema21[i] != null) {
                if (ema9[i - 1] <= ema21[i - 1] && ema9[i] > ema21[i]) { ema921Cross = { type: 'gold', barsAgo: n - 1 - i }; break; }
                if (ema9[i - 1] >= ema21[i - 1] && ema9[i] < ema21[i]) { ema921Cross = { type: 'dead', barsAgo: n - 1 - i }; break; }
            }
        }
        const aboveEma200 = e200 != null ? (lastClose >= e200) : null;

        // 3) Bollinger Bands (20, 2.0) + BandWidth Squeeze
        const bbLen = 20;
        const bbMid = new Array(n).fill(null);
        const bbUp = new Array(n).fill(null);
        const bbLo = new Array(n).fill(null);
        const bbBw = new Array(n).fill(null);
        for (let i = bbLen - 1; i < n; i++) {
            let sum = 0;
            for (let j = i - bbLen + 1; j <= i; j++) sum += closes[j];
            const mu = sum / bbLen;
            let sq = 0;
            for (let j = i - bbLen + 1; j <= i; j++) sq += (closes[j] - mu) ** 2;
            const sd = Math.sqrt(sq / bbLen);
            bbMid[i] = mu;
            bbUp[i] = mu + 2.0 * sd;
            bbLo[i] = mu - 2.0 * sd;
            bbBw[i] = mu > 1e-9 ? ((bbUp[i] - bbLo[i]) / mu) * 100 : 0;
        }
        const curBw = bbBw[n - 1] || 0;
        const curU = bbUp[n - 1], curL = bbLo[n - 1];
        const curPctB = (curU != null && curL != null && curU > curL) ? ((lastClose - curL) / (curU - curL)) * 100 : 50;
        const recentBws = [];
        for (let i = Math.max(bbLen - 1, n - 120); i < n; i++) if (bbBw[i] != null) recentBws.push(bbBw[i]);
        recentBws.sort((a, b) => a - b);
        const sqzCutoff = recentBws.length >= 20 ? recentBws[Math.floor(recentBws.length * 0.15)] : 0;
        const bbSqueeze = recentBws.length >= 20 && curBw <= sqzCutoff;
        const bbPosText = curPctB >= 100 ? '상단 돌파(과열)' : (curPctB <= 0 ? '하단 이탈(과매도)' : (curPctB >= 80 ? '상단 근접' : (curPctB <= 20 ? '하단 근접' : '중심권')));

        // 4) Slow Stochastic (14, 3, 3) + 80/20 Zone Crosses
        const stKLen = 14;
        const rawK = new Array(n).fill(null);
        for (let i = stKLen - 1; i < n; i++) {
            let hi = -Infinity, lo = Infinity;
            for (let j = i - stKLen + 1; j <= i; j++) {
                if (highs[j] > hi) hi = highs[j];
                if (lows[j] < lo) lo = lows[j];
            }
            rawK[i] = (hi - lo) > 1e-9 ? ((closes[i] - lo) / (hi - lo)) * 100 : 50;
        }
        const stochK = computeSmaSeries(rawK, 3);
        const stochD = computeSmaSeries(stochK, 3);
        const stochCrosses = [];
        for (let i = 1; i < n; i++) {
            const pk = stochK[i - 1], pd = stochD[i - 1], ck = stochK[i], cd = stochD[i];
            if (pk == null || pd == null || ck == null || cd == null) continue;
            if (pk <= pd && ck > cd && (ck <= 26 || cd <= 26)) {
                stochCrosses.push({ idx: i, type: 'gold', val: ck });
            } else if (pk >= pd && ck < cd && (ck >= 74 || cd >= 74)) {
                stochCrosses.push({ idx: i, type: 'dead', val: ck });
            }
        }
        const stochLatestCross = stochCrosses.length ? stochCrosses[stochCrosses.length - 1] : null;

        // 5) ADX · +DI / -DI (14 full series)
        const period = 14;
        const tr = new Array(n).fill(0), dmP = new Array(n).fill(0), dmM = new Array(n).fill(0);
        for (let i = 1; i < n; i++) {
            const h = highs[i], l = lows[i], ph = highs[i - 1], pl = lows[i - 1], pc = closes[i - 1];
            tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            const up = h - ph, dn = pl - l;
            dmP[i] = (up > dn && up > 0) ? up : 0;
            dmM[i] = (dn > up && dn > 0) ? dn : 0;
        }
        const adxArr = new Array(n).fill(null);
        const pdiArr = new Array(n).fill(null);
        const mdiArr = new Array(n).fill(null);
        const dxArr = new Array(n).fill(null);
        if (n > period * 2) {
            let sTr = 0, sP = 0, sM = 0;
            for (let i = 1; i <= period; i++) { sTr += tr[i]; sP += dmP[i]; sM += dmM[i]; }
            for (let i = period; i < n; i++) {
                if (i > period) {
                    sTr = sTr - sTr / period + tr[i];
                    sP = sP - sP / period + dmP[i];
                    sM = sM - sM / period + dmM[i];
                }
                const pdi = sTr > 1e-9 ? (sP / sTr) * 100 : 0;
                const mdi = sTr > 1e-9 ? (sM / sTr) * 100 : 0;
                pdiArr[i] = pdi;
                mdiArr[i] = mdi;
                const den = pdi + mdi;
                dxArr[i] = den > 1e-9 ? (Math.abs(pdi - mdi) / den) * 100 : 0;
            }
            let sumDx = 0;
            for (let i = period; i < period * 2; i++) sumDx += (dxArr[i] || 0);
            adxArr[period * 2 - 1] = sumDx / period;
            for (let i = period * 2; i < n; i++) {
                adxArr[i] = ((adxArr[i - 1] * (period - 1)) + (dxArr[i] || 0)) / period;
            }
        }
        const curAdx = adxArr[n - 1], curPdi = pdiArr[n - 1], curMdi = mdiArr[n - 1];
        const adxLabel = curAdx == null ? '-' : (curAdx >= 40 ? '강추세' : (curAdx >= 20 ? '안정 추세' : '횡보 구간'));

        return {
            bars: n,
            lastClose,
            ichi: { tenkan, kijun, spanA, spanB, futureSpanA, futureSpanB, pos: ichiPos, thickPct: ichiThickPct, cloudBull: ichiCloudBull },
            ema5: { ema9, ema21, ema50, ema100, ema200, align: emaAlign, cross921: ema921Cross, aboveEma200 },
            bb: { mid: bbMid, up: bbUp, lo: bbLo, bw: bbBw, curBw: Number(curBw.toFixed(1)), pctB: Number(curPctB.toFixed(0)), squeeze: bbSqueeze, posText: bbPosText },
            stoch: { k: stochK, d: stochD, crosses: stochCrosses, latestCross: stochLatestCross, lastK: stochK[n - 1], lastD: stochD[n - 1] },
            adx: { adx: adxArr, pdi: pdiArr, mdi: mdiArr, curAdx, curPdi, curMdi, label: adxLabel },
        };
    }

    function drawClassicOnCanvas(ctx, timeScale, series, W, H, rightX, cls) {
        if (!cls || !state.candles.length) return;
        const isLight = document.body.classList.contains('light-theme');
        const n = state.candles.length;
        const safeY = (p) => {
            if (p == null || !Number.isFinite(p)) return null;
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };
        const safeX = (t) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : null;
        };

        // 1) Ichimoku Cloud (historical + forward 26-bar projection into right margin)
        if (state.clsShowIchi && cls.ichi) {
            const ic = cls.ichi;
            ctx.save();
            // Fill cloud polygons bar-by-bar
            for (let i = 1; i < n; i++) {
                const a0 = ic.spanA[i - 1], b0 = ic.spanB[i - 1], a1 = ic.spanA[i], b1 = ic.spanB[i];
                if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
                const x0 = safeX(state.candles[i - 1].time), x1 = safeX(state.candles[i].time);
                if (x0 == null || x1 == null || Math.max(x0, x1) < 20 || Math.min(x0, x1) > rightX) continue;
                const ya0 = safeY(a0), yb0 = safeY(b0), ya1 = safeY(a1), yb1 = safeY(b1);
                if (ya0 == null || yb0 == null || ya1 == null || yb1 == null) continue;
                const bull = (a1 >= b1);
                ctx.fillStyle = bull
                    ? (isLight ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.13)')
                    : (isLight ? 'rgba(239, 68, 68, 0.13)' : 'rgba(239, 68, 68, 0.13)');
                ctx.beginPath();
                ctx.moveTo(x0, ya0); ctx.lineTo(x1, ya1); ctx.lineTo(x1, yb1); ctx.lineTo(x0, yb0);
                ctx.closePath();
                ctx.fill();
            }
            // Span A & Span B boundary lines
            const drawArr = (arr, col, lw, dash = false) => {
                ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw;
                if (dash) ctx.setLineDash([4, 3]);
                ctx.beginPath();
                let on = false;
                for (let i = 0; i < n; i++) {
                    const v = arr[i]; if (v == null) { on = false; continue; }
                    const x = safeX(state.candles[i].time), y = safeY(v);
                    if (x == null || y == null || x < 20 || x > rightX) { on = false; continue; }
                    if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
                }
                ctx.stroke(); ctx.restore();
            };
            drawArr(ic.spanA, isLight ? 'rgba(5,150,105,0.68)' : 'rgba(52,211,153,0.62)', 1.15);
            drawArr(ic.spanB, isLight ? 'rgba(220,38,38,0.65)' : 'rgba(248,113,113,0.60)', 1.15);

            // Future 26-bar Cloud projection into right margin (when space is available)
            const lastX = safeX(state.candles[n - 1].time);
            const prevX = n >= 2 ? safeX(state.candles[n - 2].time) : null;
            if (lastX != null && prevX != null && lastX > prevX && lastX < rightX - 8 && ic.futureSpanA.length > 1) {
                const barStep = Math.max(2, Math.min(24, lastX - prevX));
                let prevFX = lastX;
                let prevFA = ic.spanA[n - 1] != null ? ic.spanA[n - 1] : ic.futureSpanA[0];
                let prevFB = ic.spanB[n - 1] != null ? ic.spanB[n - 1] : ic.futureSpanB[0];
                for (let k = 0; k < ic.futureSpanA.length; k++) {
                    const fx = lastX + (k + 1) * barStep;
                    if (fx > rightX - 2) break;
                    const fa = ic.futureSpanA[k], fb = ic.futureSpanB[k];
                    if (fa == null || fb == null || prevFA == null || prevFB == null) { prevFX = fx; prevFA = fa; prevFB = fb; continue; }
                    const yA0 = safeY(prevFA), yB0 = safeY(prevFB), yA1 = safeY(fa), yB1 = safeY(fb);
                    if (yA0 != null && yB0 != null && yA1 != null && yB1 != null) {
                        ctx.fillStyle = fa >= fb ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.15)';
                        ctx.beginPath();
                        ctx.moveTo(prevFX, yA0); ctx.lineTo(fx, yA1); ctx.lineTo(fx, yB1); ctx.lineTo(prevFX, yB0);
                        ctx.closePath(); ctx.fill();
                        ctx.strokeStyle = fa >= fb ? 'rgba(52,211,153,0.55)' : 'rgba(248,113,113,0.55)';
                        ctx.lineWidth = 1.0; ctx.setLineDash([3, 3]);
                        ctx.beginPath(); ctx.moveTo(prevFX, yA0); ctx.lineTo(fx, yA1); ctx.moveTo(prevFX, yB0); ctx.lineTo(fx, yB1); ctx.stroke();
                        ctx.setLineDash([]);
                    }
                    prevFX = fx; prevFA = fa; prevFB = fb;
                }
            }

            if (state.clsIchiLines) {
                drawArr(ic.tenkan, '#38bdf8', 1.25);
                drawArr(ic.kijun, '#f59e0b', 1.35);
            }
            ctx.restore();
        }

        // 2) Bollinger Bands (20, 2.0)
        if (state.clsShowBb && cls.bb) {
            const bb = cls.bb;
            ctx.save();
            // Subtle band fill
            for (let i = 1; i < n; i++) {
                if (bb.up[i - 1] == null || bb.lo[i - 1] == null || bb.up[i] == null || bb.lo[i] == null) continue;
                const x0 = safeX(state.candles[i - 1].time), x1 = safeX(state.candles[i].time);
                if (x0 == null || x1 == null || Math.max(x0, x1) < 20 || Math.min(x0, x1) > rightX) continue;
                const yu0 = safeY(bb.up[i - 1]), yl0 = safeY(bb.lo[i - 1]), yu1 = safeY(bb.up[i]), yl1 = safeY(bb.lo[i]);
                if (yu0 == null || yl0 == null || yu1 == null || yl1 == null) continue;
                ctx.fillStyle = isLight ? 'rgba(59, 130, 246, 0.06)' : 'rgba(56, 189, 248, 0.06)';
                ctx.beginPath();
                ctx.moveTo(x0, yu0); ctx.lineTo(x1, yu1); ctx.lineTo(x1, yl1); ctx.lineTo(x0, yl0);
                ctx.closePath(); ctx.fill();
            }
            const drawBb = (arr, col, lw, dash = false) => {
                ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw;
                if (dash) ctx.setLineDash([4, 4]);
                ctx.beginPath(); let on = false;
                for (let i = 0; i < n; i++) {
                    const v = arr[i]; if (v == null) { on = false; continue; }
                    const x = safeX(state.candles[i].time), y = safeY(v);
                    if (x == null || y == null || x < 20 || x > rightX) { on = false; continue; }
                    if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
                }
                ctx.stroke(); ctx.restore();
            };
            drawBb(bb.up, isLight ? '#2563eb' : '#60a5fa', 1.3);
            drawBb(bb.mid, isLight ? 'rgba(100,116,139,0.75)' : 'rgba(148,163,184,0.65)', 1.05, true);
            drawBb(bb.lo, isLight ? '#2563eb' : '#60a5fa', 1.3);
            ctx.restore();
        }

        // 3) 5-EMA Ribbon (9, 21, 50, 100, 200)
        if (state.clsShowEma5 && cls.ema5) {
            const e5 = cls.ema5;
            const specs = [
                { arr: e5.ema9, col: isLight ? '#0284c7' : '#38bdf8', lw: 1.35, tag: 'E9' },
                { arr: e5.ema21, col: isLight ? '#ca8a04' : '#facc15', lw: 1.45, tag: 'E21' },
                { arr: e5.ema50, col: isLight ? '#ea580c' : '#fb923c', lw: 1.55, tag: 'E50' },
                { arr: e5.ema100, col: isLight ? '#7c3aed' : '#a78bfa', lw: 1.65, tag: 'E100' },
                { arr: e5.ema200, col: isLight ? '#db2777' : '#f472b6', lw: 2.0, tag: 'E200' },
            ];
            const usedTagYs = [];
            specs.forEach((sp) => {
                ctx.save();
                ctx.strokeStyle = sp.col;
                ctx.lineWidth = sp.lw;
                ctx.beginPath();
                let on = false, lastY = null;
                for (let i = 0; i < n; i++) {
                    const v = sp.arr[i]; if (v == null) { on = false; continue; }
                    const x = safeX(state.candles[i].time), y = safeY(v);
                    if (x == null || y == null || x < 20 || x > rightX) { on = false; continue; }
                    if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
                    lastY = y;
                }
                ctx.stroke();
                if (lastY != null && lastY > 10 && lastY < H - 10) {
                    let ty = lastY;
                    while (usedTagYs.some((uy) => Math.abs(uy - ty) < 13) && ty < H - 14) ty += 13;
                    usedTagYs.push(ty);
                    ctx.font = '800 9.5px ui-monospace, Pretendard, sans-serif';
                    ctx.fillStyle = sp.col;
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(sp.tag, rightX - 6, ty);
                }
                ctx.restore();
            });
        }
    }

    function renderClassicOscPanel() {
        const host = document.getElementById('cs-classic-osc-panel');
        if (!host) return;
        const showDrawer = state.showClassic && (state.clsShowStoch || state.clsShowAdx) && state.classic;
        if (!showDrawer) {
            host.style.display = 'none';
            host.innerHTML = '';
            return;
        }
        host.style.display = 'block';
        const cls = state.classic;
        const both = state.clsShowStoch && state.clsShowAdx;
        const stockName = (state.stock && (state.stock.name || state.stock.code)) || '';
        const curTf = getTfMeta(state.timeframe);

        const sk = cls.stoch.lastK != null ? cls.stoch.lastK.toFixed(1) : '-';
        const sd = cls.stoch.lastD != null ? cls.stoch.lastD.toFixed(1) : '-';
        const stBadgeCls = (cls.stoch.lastK != null && cls.stoch.lastK <= 20) ? 'ok' : ((cls.stoch.lastK != null && cls.stoch.lastK >= 80) ? 'bear' : 'muted');
        const stCrossTxt = cls.stoch.latestCross
            ? `${cls.stoch.latestCross.type === 'gold' ? '🟢과매도 골든' : '🔴과매수 데드'} (${Math.max(0, cls.bars - 1 - cls.stoch.latestCross.idx)}봉전)`
            : '80 과매수 / 20 과매도';

        const ax = cls.adx.curAdx != null ? cls.adx.curAdx.toFixed(1) : '-';
        const pdi = cls.adx.curPdi != null ? cls.adx.curPdi.toFixed(1) : '-';
        const mdi = cls.adx.curMdi != null ? cls.adx.curMdi.toFixed(1) : '-';
        const adxBadgeCls = (cls.adx.curAdx != null && cls.adx.curAdx >= 25) ? 'ok' : ((cls.adx.curAdx != null && cls.adx.curAdx < 20) ? 'warn' : 'muted');

        const clsRangeTxt = fmtMiniRangeSpan(state.candles, state.clsOscBars || 90);
        host.innerHTML = `
            <div class="cql-mtf-head">
                <div class="cql-mtf-title-wrap">
                    <strong class="cql-mtf-title">📚 클래식 오실레이터 (스토캐스틱 &amp; ADX·±DI)</strong>
                    <span class="cql-mtf-meta">${esc(stockName)} · <b>${esc(curTf.label)}</b> (${cls.bars}봉)${clsRangeTxt ? ` · <span class="cql-range-pill">${esc(clsRangeTxt)}</span>` : ''}</span>
                </div>
                <div class="cql-mtf-tools">
                    <select id="cql-cls-bars-sel" class="cql-fib-sel" title="하단 오실레이터 표시 봉 수">
                        <option value="60" ${state.clsOscBars === 60 ? 'selected' : ''}>최근 60봉</option>
                        <option value="90" ${state.clsOscBars === 90 ? 'selected' : ''}>최근 90봉</option>
                        <option value="150" ${state.clsOscBars === 150 ? 'selected' : ''}>최근 150봉</option>
                    </select>
                    <button type="button" class="cql-fib-sel" id="cql-cls-osc-fold" title="패널 접기/펼치기">${state.clsDrawerCollapsed ? '▼ 펼치기' : '▲ 접기'}</button>
                    <button type="button" class="cql-mtf-close" id="cql-cls-osc-close" title="하단 오실레이터만 숨기기 (일목·EMA·BB는 유지)">×</button>
                </div>
            </div>
            ${state.clsDrawerCollapsed ? '' : `
            <div class="cql-top5-grid ${both ? 'two-col' : 'one-col'}">
                ${state.clsShowStoch ? `
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>🌊 스토캐스틱 (14,3,3)</b> <small>${esc(stCrossTxt)}</small></span>
                            <span class="cql-mtf-badges"><span class="cql-mtf-badge ${stBadgeCls}">%K ${sk} / %D ${sd}</span><button type="button" class="cql-zoom-btn" data-zoom-kind="classic" data-zoom-key="stoch" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-top5-canvas cql-zoomable-cv" id="cql-cls-cv-stoch" data-zoom-kind="classic" data-zoom-key="stoch" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                ` : ''}
                ${state.clsShowAdx ? `
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>💪 ADX · +DI / -DI (14)</b> <small>20 횡보 / 40 강추세 · 🟢+DI / 🔴-DI</small></span>
                            <span class="cql-mtf-badges"><span class="cql-mtf-badge ${adxBadgeCls}">ADX ${ax} (${esc(cls.adx.label)}) · +${pdi}/-${mdi}</span><button type="button" class="cql-zoom-btn" data-zoom-kind="classic" data-zoom-key="adx" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-top5-canvas cql-zoomable-cv" id="cql-cls-cv-adx" data-zoom-kind="classic" data-zoom-key="adx" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                ` : ''}
            </div>
            `}
        `;

        const bSel = host.querySelector('#cql-cls-bars-sel');
        if (bSel) bSel.addEventListener('change', () => { state.clsOscBars = Number(bSel.value) || 90; savePrefs(); paintClassicOscCanvases(state.classic); });
        const foldBtn = host.querySelector('#cql-cls-osc-fold');
        if (foldBtn) foldBtn.addEventListener('click', () => { state.clsDrawerCollapsed = !state.clsDrawerCollapsed; savePrefs(); renderClassicOscPanel(); });
        const closeBtn = host.querySelector('#cql-cls-osc-close');
        if (closeBtn) closeBtn.addEventListener('click', () => {
            state.clsShowStoch = false;
            state.clsShowAdx = false;
            savePrefs();
            renderSummaryBar();
            renderClassicOscPanel();
        });
        host.querySelectorAll('[data-zoom-kind]').forEach((el) => {
            el.addEventListener('click', () => {
                openMiniChartZoomModal(el.getAttribute('data-zoom-kind'), el.getAttribute('data-zoom-key'));
            });
        });
        if (!state.clsDrawerCollapsed) requestAnimationFrame(() => paintClassicOscCanvases(cls));
    }

    function fmtMiniAxisDate(t, compact = true) {
        const isIntraday = typeof state.timeframe === 'string' && /^(?:\d+[mh]|minute)/.test(state.timeframe);
        if (typeof t === 'number' && Number.isFinite(t)) {
            const ms = (t > 1e12 ? t : t * 1000) + 9 * 3600000;
            const d = new Date(ms);
            const yy = String(d.getUTCFullYear()).slice(-2);
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(d.getUTCDate()).padStart(2, '0');
            if (isIntraday) {
                const hh = String(d.getUTCHours()).padStart(2, '0');
                const mi = String(d.getUTCMinutes()).padStart(2, '0');
                return compact ? `${mm}.${dd} ${hh}:${mi}` : `${d.getUTCFullYear()}-${mm}-${dd} ${hh}:${mi}`;
            }
            return compact ? `${yy}.${mm}.${dd}` : `${d.getUTCFullYear()}-${mm}-${dd}`;
        }
        if (t && typeof t === 'object' && t.year && t.month && t.day) {
            const mm = String(t.month).padStart(2, '0');
            const dd = String(t.day).padStart(2, '0');
            return compact ? `${String(t.year).slice(-2)}.${mm}.${dd}` : `${t.year}-${mm}-${dd}`;
        }
        const s = String(t || '').slice(0, 10);
        if (compact && s.length === 10) return `${s.slice(2, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}`;
        return s;
    }

    function fmtMiniCompactNum(v, signed = false) {
        if (v == null || !Number.isFinite(v)) return '-';
        const sign = v < 0 ? '-' : (signed && v > 0 ? '+' : '');
        const av = Math.abs(v);
        if (av >= 1e9) return `${sign}${(av / 1e9).toFixed(1)}B`;
        if (av >= 1e6) return `${sign}${(av / 1e6).toFixed(1)}M`;
        if (av >= 1e4) return `${sign}${(av / 1e3).toFixed(1)}K`;
        if (av >= 1000) return `${sign}${(av / 1e3).toFixed(1)}K`;
        if (av >= 100) return `${sign}${Math.round(av)}`;
        return `${sign}${av.toFixed(1)}`;
    }

    function fmtMiniRangeSpan(candles, winBars) {
        if (!Array.isArray(candles) || candles.length < 2) return '';
        const total = candles.length;
        const win = Math.min(total, Math.max(20, Number(winBars) || 90));
        if (document.body && document.body.classList.contains('tv2-replay-blind')) {
            return `🙈 블라인드 구간 · ${win}봉`;
        }
        const start = total - win;
        const t0 = fmtMiniAxisDate(candles[start].time, false);
        const t1 = fmtMiniAxisDate(candles[total - 1].time, false);
        return (t0 && t1) ? `${t0} ~ ${t1} · ${win}봉` : `${win}봉`;
    }

    function drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, candles, start, total, isLight, pillOpts) {
        const plotW = Math.max(20, w - padL - padR);
        const plotH = Math.max(20, h - padT - padB);
        const win = Math.max(1, total - start);

        // Right Y-axis & bottom X-axis borders
        ctx.save();
        ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.42)' : 'rgba(148,163,184,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(w - padR, padT); ctx.lineTo(w - padR, h - padB);
        ctx.moveTo(padL, h - padB); ctx.lineTo(w - padR, h - padB);
        ctx.stroke();

        // X-axis evenly spaced date ticks + subtle vertical grid
        if (Array.isArray(candles) && candles.length >= total) {
            const xTicks = Math.max(3, Math.min(6, Math.floor(plotW / 86)));
            ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (let k = 0; k < xTicks; k++) {
                const rel = xTicks > 1 ? Math.round((k / (xTicks - 1)) * (win - 1)) : 0;
                const idx = start + rel;
                const bar = candles[idx];
                if (!bar) continue;
                const x = padL + ((rel + 0.5) / win) * plotW;
                ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.10)';
                ctx.lineWidth = 0.8;
                ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, h - padB); ctx.stroke();

                const lbl = (document.body && document.body.classList.contains('tv2-replay-blind')) ? `#${idx + 1}` : fmtMiniAxisDate(bar.time, true);
                const cx = Math.max(padL + 24, Math.min(w - padR - 24, x));
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.fillText(lbl, cx, h - padB + 4);
            }
        }

        // Optional right-axis TradingView-style current-value pill
        if (pillOpts && pillOpts.text && Number.isFinite(pillOpts.y)) {
            const py = Math.max(padT + 8, Math.min(h - padB - 8, pillOpts.y));
            const rx = w - padR + 2;
            const rw = Math.max(36, padR - 4);
            ctx.fillStyle = pillOpts.bg || '#38bdf8';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(rx, py - 7.5, rw, 15, 3.5);
            else ctx.rect(rx, py - 7.5, rw, 15);
            ctx.fill();
            ctx.fillStyle = pillOpts.fg || '#0b1220';
            ctx.font = 'bold 9px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pillOpts.text, rx + rw * 0.5, py + 0.5);
        }
        ctx.restore();
    }

    function paintClassicOscCanvases(cls) {
        if (!cls) return;
        const isLight = document.body.classList.contains('light-theme');
        const total = cls.bars;
        const win = Math.min(total, Math.max(25, state.clsOscBars || 90));
        const start = total - win;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const padL = 8, padR = 54, padT = 10, padB = 22;

        const prepCanvas = (id) => {
            const cv = document.getElementById(id);
            if (!cv) return null;
            const w = Math.max(180, Math.round(cv.clientWidth || 320));
            const h = Math.max(125, Math.round(cv.clientHeight || 152));
            cv.width = Math.round(w * dpr);
            cv.height = Math.round(h * dpr);
            const ctx = cv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const _isOledC = !isLight && document.body && document.body.classList.contains('oled-black-theme');
            ctx.fillStyle = isLight ? '#f8fafc' : (_isOledC ? '#000000' : '#0b1220');
            ctx.fillRect(0, 0, w, h);
            return { ctx, w, h };
        };

        const drawLine = (ctx, arr, toX, toY, col, lw) => {
            ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
            let on = false;
            for (let i = start; i < total; i++) {
                const v = arr[i]; if (v == null) { on = false; continue; }
                if (!on) { ctx.moveTo(toX(i), toY(v)); on = true; } else ctx.lineTo(toX(i), toY(v));
            }
            ctx.stroke(); ctx.restore();
        };

        // 1) Slow Stochastic (14, 3, 3)
        if (state.clsShowStoch && cls.stoch) {
            const p = prepCanvas('cql-cls-cv-stoch');
            if (p) {
                const { ctx, w, h } = p;
                const plotW = w - padL - padR, plotH = h - padT - padB;
                const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
                const toY = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;

                ctx.fillStyle = isLight ? 'rgba(239,68,68,0.06)' : 'rgba(239,68,68,0.08)';
                ctx.fillRect(padL, toY(100), plotW, toY(80) - toY(100));
                ctx.fillStyle = isLight ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.08)';
                ctx.fillRect(padL, toY(20), plotW, toY(0) - toY(20));

                ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
                [{ v: 100, c: null }, { v: 80, c: 'rgba(239,68,68,0.55)' }, { v: 50, c: 'rgba(148,163,184,0.35)' }, { v: 20, c: 'rgba(16,185,129,0.55)' }, { v: 0, c: null }].forEach((r) => {
                    const y = toY(r.v);
                    if (r.c) {
                        ctx.save(); ctx.strokeStyle = r.c; ctx.setLineDash([4, 3]);
                        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
                        ctx.restore();
                    }
                    ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                    ctx.fillText(String(r.v), w - padR + 5, y);
                });

                drawLine(ctx, cls.stoch.d, toX, toY, '#f59e0b', 1.25);
                drawLine(ctx, cls.stoch.k, toX, toY, '#38bdf8', 1.6);

                (cls.stoch.crosses || []).forEach((cr) => {
                    if (cr.idx < start || cr.idx >= total) return;
                    ctx.beginPath();
                    ctx.arc(toX(cr.idx), toY(cr.val), 3.3, 0, Math.PI * 2);
                    ctx.fillStyle = cr.type === 'gold' ? '#22c55e' : '#ef4444';
                    ctx.fill();
                    ctx.lineWidth = 1.1; ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a'; ctx.stroke();
                });

                const lk = cls.stoch.k[total - 1];
                drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, state.candles, start, total, isLight,
                    lk != null ? { y: toY(lk), text: lk.toFixed(1), bg: '#38bdf8', fg: '#0b1220' } : null);
            }
        }

        // 2) ADX · +DI / -DI (14)
        if (state.clsShowAdx && cls.adx) {
            const p = prepCanvas('cql-cls-cv-adx');
            if (p) {
                const { ctx, w, h } = p;
                let maxV = 50;
                for (let i = start; i < total; i++) {
                    [cls.adx.adx[i], cls.adx.pdi[i], cls.adx.mdi[i]].forEach((v) => { if (v != null && v > maxV) maxV = v; });
                }
                const hi = Math.min(100, Math.ceil(maxV * 1.1));
                const plotW = w - padL - padR, plotH = h - padT - padB;
                const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
                const toY = (v) => padT + (1 - v / hi) * plotH;

                ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
                [{ v: hi, c: null }, { v: 40, c: 'rgba(239,68,68,0.5)' }, { v: 20, c: 'rgba(245,158,11,0.55)' }, { v: 0, c: null }].forEach((r) => {
                    if (r.v > hi) return;
                    const y = toY(r.v);
                    if (r.c) {
                        ctx.save(); ctx.strokeStyle = r.c; ctx.setLineDash([4, 3]);
                        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
                        ctx.restore();
                    }
                    ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                    ctx.fillText(String(Math.round(r.v)), w - padR + 5, y);
                });

                drawLine(ctx, cls.adx.pdi, toX, toY, isLight ? '#059669' : '#22c55e', 1.3);
                drawLine(ctx, cls.adx.mdi, toX, toY, isLight ? '#dc2626' : '#ef4444', 1.3);
                drawLine(ctx, cls.adx.adx, toX, toY, isLight ? '#0f172a' : '#f8fafc', 1.85);

                const la = cls.adx.adx[total - 1];
                drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, state.candles, start, total, isLight,
                    la != null ? { y: toY(la), text: la.toFixed(1), bg: isLight ? '#0f172a' : '#e2e8f0', fg: isLight ? '#ffffff' : '#0b1220' } : null);
            }
        }
    }

    // =========================================================================
    // 12. Top 5 Pack Engine: SuperTrend (+ADX14) · Squeeze Momentum · Williams Vix Fix
    // =========================================================================
    function computeAdx14(candles) {
        const n = candles.length;
        if (n < 28) return { adx: null, plusDi: null, minusDi: null, regime: '표본 부족', tone: 'muted' };
        const period = 14;
        const tr = new Array(n).fill(0);
        const dmP = new Array(n).fill(0);
        const dmM = new Array(n).fill(0);
        for (let i = 1; i < n; i++) {
            const h = Number(candles[i].high), l = Number(candles[i].low);
            const ph = Number(candles[i - 1].high), pl = Number(candles[i - 1].low), pc = Number(candles[i - 1].close);
            tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            const up = h - ph;
            const dn = pl - l;
            dmP[i] = (up > dn && up > 0) ? up : 0;
            dmM[i] = (dn > up && dn > 0) ? dn : 0;
        }
        let sTr = 0, sP = 0, sM = 0;
        for (let i = 1; i <= period; i++) { sTr += tr[i]; sP += dmP[i]; sM += dmM[i]; }
        const dx = [];
        let lastPdi = 0, lastMdi = 0;
        for (let i = period; i < n; i++) {
            if (i > period) {
                sTr = sTr - sTr / period + tr[i];
                sP = sP - sP / period + dmP[i];
                sM = sM - sM / period + dmM[i];
            }
            const pdi = sTr > 1e-9 ? (sP / sTr) * 100 : 0;
            const mdi = sTr > 1e-9 ? (sM / sTr) * 100 : 0;
            lastPdi = pdi; lastMdi = mdi;
            const denom = pdi + mdi;
            dx.push(denom > 1e-9 ? (Math.abs(pdi - mdi) / denom) * 100 : 0);
        }
        if (dx.length < period) return { adx: null, plusDi: lastPdi, minusDi: lastMdi, regime: '표본 부족', tone: 'muted' };
        let adx = 0;
        for (let i = 0; i < period; i++) adx += dx[i];
        adx /= period;
        for (let i = period; i < dx.length; i++) adx = ((adx * (period - 1)) + dx[i]) / period;
        const regime = adx >= 25 ? '추세장 (신뢰 양호)' : (adx >= 20 ? '전환·약추세' : '횡보 주의 (잦은 전환 경계)');
        const tone = adx >= 25 ? 'bull' : (adx >= 20 ? 'warn' : 'bear');
        return { adx: Number(adx.toFixed(1)), plusDi: Number(lastPdi.toFixed(1)), minusDi: Number(lastMdi.toFixed(1)), regime, tone };
    }

    function computeTop5Pack(candles) {
        const n = candles.length;
        if (n < 25) return null;
        const highs = candles.map((c) => Number(c.high));
        const lows = candles.map((c) => Number(c.low));
        const closes = candles.map((c) => Number(c.close));

        // 1) SuperTrend (ATR Period & Multiplier)
        const stCfg = state.top5StPreset === 'scalp'
            ? { period: 7, mult: 2.0, label: '단타(7,2.0)' }
            : (state.top5StPreset === 'swing'
                ? { period: 14, mult: 4.0, label: '스윙(14,4.0)' }
                : { period: 10, mult: 3.0, label: '표준(10,3.0)' });
        const atrArr = computeAtrSeries(candles, stCfg.period);
        const fUpper = new Array(n).fill(null);
        const fLower = new Array(n).fill(null);
        const stDir = new Array(n).fill(1);
        const stLine = new Array(n).fill(null);
        const stFlips = [];
        const startSt = Math.min(n - 1, stCfg.period);
        for (let i = startSt; i < n; i++) {
            const hl2 = (highs[i] + lows[i]) / 2;
            const a = atrArr[i] || (closes[i] * 0.02);
            const bUp = hl2 + stCfg.mult * a;
            const bLo = hl2 - stCfg.mult * a;
            if (i === startSt) {
                fUpper[i] = bUp;
                fLower[i] = bLo;
                stDir[i] = closes[i] >= hl2 ? 1 : -1;
            } else {
                fUpper[i] = (bUp < fUpper[i - 1] || closes[i - 1] > fUpper[i - 1]) ? bUp : fUpper[i - 1];
                fLower[i] = (bLo > fLower[i - 1] || closes[i - 1] < fLower[i - 1]) ? bLo : fLower[i - 1];
                const prevDir = stDir[i - 1];
                if (prevDir === -1 && closes[i] > fUpper[i]) stDir[i] = 1;
                else if (prevDir === 1 && closes[i] < fLower[i]) stDir[i] = -1;
                else stDir[i] = prevDir;
                if (stDir[i] !== prevDir) {
                    stFlips.push({
                        idx: i,
                        time: candles[i].time,
                        dir: stDir[i],
                        price: stDir[i] === 1 ? fLower[i] : fUpper[i],
                        close: closes[i],
                    });
                }
            }
            stLine[i] = stDir[i] === 1 ? fLower[i] : fUpper[i];
        }
        const adxInfo = computeAdx14(candles);
        const lastClose = closes[n - 1];
        const lastSt = stLine[n - 1];
        const lastStDir = stDir[n - 1];
        const stDistPct = (lastSt && lastClose > 0) ? ((lastClose - lastSt) / lastClose) * 100 : 0;
        const latestFlip = stFlips.length ? stFlips[stFlips.length - 1] : null;

        // 2) Squeeze Momentum (LazyBear: BB(20, 2.0) vs KC(20, 1.5xTR) + LinReg(20))
        const sqzLen = 20;
        const bbMult = 2.0;
        const kcMult = 1.5;
        const trArr = new Array(n).fill(0);
        for (let i = 0; i < n; i++) {
            if (i === 0) trArr[i] = highs[i] - lows[i];
            else trArr[i] = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
        }
        const sqzState = new Array(n).fill(0); // 1 = ON (압축·검정), -1 = OFF (해제·회색), 0 = neutral
        const deltaSrc = new Array(n).fill(null);
        for (let i = sqzLen - 1; i < n; i++) {
            let sumC = 0, sumTr = 0, hh = -Infinity, ll = Infinity;
            for (let j = i - sqzLen + 1; j <= i; j++) {
                sumC += closes[j];
                sumTr += trArr[j];
                if (highs[j] > hh) hh = highs[j];
                if (lows[j] < ll) ll = lows[j];
            }
            const ma = sumC / sqzLen;
            let sq = 0;
            for (let j = i - sqzLen + 1; j <= i; j++) sq += (closes[j] - ma) ** 2;
            const sd = Math.sqrt(sq / sqzLen);
            const upperBB = ma + bbMult * sd;
            const lowerBB = ma - bbMult * sd;
            const rangeMa = sumTr / sqzLen;
            const upperKC = ma + kcMult * rangeMa;
            const lowerKC = ma - kcMult * rangeMa;
            if (lowerBB > lowerKC && upperBB < upperKC) sqzState[i] = 1;
            else if (lowerBB < lowerKC && upperBB > upperKC) sqzState[i] = -1;
            else sqzState[i] = 0;
            const midBasis = (((hh + ll) / 2) + ma) / 2;
            deltaSrc[i] = closes[i] - midBasis;
        }
        // Closed-form OLS linear regression value at end of window
        const sqzVal = new Array(n).fill(null);
        const sumX = (sqzLen * (sqzLen - 1)) / 2;
        const sumX2 = ((sqzLen - 1) * sqzLen * (2 * sqzLen - 1)) / 6;
        const denomX = sqzLen * sumX2 - sumX * sumX;
        for (let i = sqzLen * 2 - 2; i < n; i++) {
            let sumY = 0, sumXY = 0, valid = true;
            for (let k = 0; k < sqzLen; k++) {
                const v = deltaSrc[i - sqzLen + 1 + k];
                if (v == null) { valid = false; break; }
                sumY += v;
                sumXY += k * v;
            }
            if (!valid || denomX === 0) continue;
            const slope = (sqzLen * sumXY - sumX * sumY) / denomX;
            const intercept = (sumY - slope * sumX) / sqzLen;
            sqzVal[i] = intercept + slope * (sqzLen - 1);
        }
        let sqzOnStreak = 0;
        for (let i = n - 1; i >= 0; i--) {
            if (sqzState[i] === 1) sqzOnStreak++;
            else break;
        }
        let recentReleaseBars = -1;
        for (let i = n - 1; i >= Math.max(1, n - 5); i--) {
            if (sqzState[i] === -1 && sqzState[i - 1] === 1) {
                recentReleaseBars = (n - 1) - i;
                break;
            }
        }
        const curSqzV = sqzVal[n - 1];
        const prevSqzV = n >= 2 ? sqzVal[n - 2] : null;
        let sqzMomLabel = '중립';
        if (curSqzV != null && prevSqzV != null) {
            if (curSqzV >= 0) sqzMomLabel = curSqzV >= prevSqzV ? '상승 가속 (밝은초록)' : '상승 둔화 (어두운초록)';
            else sqzMomLabel = curSqzV <= prevSqzV ? '하락 가속 (밝은빨강)' : '하락 둔화 (어두운빨강)';
        }
        const sqzStatusText = sqzOnStreak > 0
            ? `변동성 압축 ${sqzOnStreak}봉째 · ${sqzMomLabel}`
            : (recentReleaseBars >= 0
                ? `압축 해제 (${recentReleaseBars === 0 ? '방금' : `${recentReleaseBars}봉전`}) · ${sqzMomLabel}`
                : `발산 진행 중 · ${sqzMomLabel}`);

        // 3) Williams Vix Fix (CM_Williams_Vix_Fix)
        const wvfCfg = state.top5WvfPreset === 'scalp'
            ? { pd: 14, bbl: 16, mult: 2.0, lb: 35, ph: 0.85, label: '단타(14)' }
            : (state.top5WvfPreset === 'swing'
                ? { pd: 30, bbl: 24, mult: 2.0, lb: 65, ph: 0.85, label: '스윙(30)' }
                : { pd: 22, bbl: 20, mult: 2.0, lb: 50, ph: 0.85, label: '표준(22)' });
        const wvfArr = new Array(n).fill(null);
        for (let i = 0; i < n; i++) {
            const st = Math.max(0, i - wvfCfg.pd + 1);
            let hiC = -Infinity;
            for (let j = st; j <= i; j++) if (closes[j] > hiC) hiC = closes[j];
            wvfArr[i] = hiC > 1e-9 ? Math.max(0, ((hiC - lows[i]) / hiC) * 100) : 0;
        }
        const wvfUpperBB = new Array(n).fill(null);
        const wvfRangeHi = new Array(n).fill(null);
        const wvfExtreme = new Array(n).fill(false);
        for (let i = 0; i < n; i++) {
            if (i >= wvfCfg.bbl - 1) {
                let sum = 0;
                for (let j = i - wvfCfg.bbl + 1; j <= i; j++) sum += wvfArr[j];
                const mu = sum / wvfCfg.bbl;
                let sq = 0;
                for (let j = i - wvfCfg.bbl + 1; j <= i; j++) sq += (wvfArr[j] - mu) ** 2;
                wvfUpperBB[i] = mu + wvfCfg.mult * Math.sqrt(sq / wvfCfg.bbl);
            }
            const lbSt = Math.max(0, i - wvfCfg.lb + 1);
            let hiW = 0;
            for (let j = lbSt; j <= i; j++) if (wvfArr[j] > hiW) hiW = wvfArr[j];
            wvfRangeHi[i] = hiW * wvfCfg.ph;
            const isBB = wvfUpperBB[i] != null && wvfArr[i] > 0 && wvfArr[i] >= wvfUpperBB[i];
            const isPct = hiW > 0.5 && wvfArr[i] >= wvfRangeHi[i];
            wvfExtreme[i] = isBB || isPct;
        }
        // Video's 4-stage practical bottom checklist (never treat green bar alone as buy!)
        let recentExtremeIdx = -1;
        for (let i = n - 1; i >= Math.max(0, n - 5); i--) {
            if (wvfExtreme[i]) { recentExtremeIdx = i; break; }
        }
        const win60St = Math.max(0, n - 60);
        let lo60 = Infinity, hi60 = -Infinity;
        for (let i = win60St; i < n; i++) {
            if (lows[i] < lo60) lo60 = lows[i];
            if (highs[i] > hi60) hi60 = highs[i];
        }
        const c1Fear = recentExtremeIdx >= 0;
        const c2Support = (hi60 > lo60) && ((lastClose - lo60) / (hi60 - lo60) <= 0.28 || lows[n - 1] <= lo60 * 1.03);
        let c3WickRebound = false;
        for (let i = Math.max(0, n - 3); i < n; i++) {
            const rng = highs[i] - lows[i];
            const lowWick = Math.min(Number(candles[i].open), closes[i]) - lows[i];
            if (rng > 1e-9 && (lowWick / rng >= 0.35 || (closes[i] > Number(candles[i].open) && (closes[i] - lows[i]) / rng >= 0.6))) {
                c3WickRebound = true; break;
            }
        }
        const prev3Hi = n >= 4 ? Math.max(highs[n - 2], highs[n - 3], highs[n - 4]) : highs[n - 1];
        const c4Struct = n >= 3 && (closes[n - 1] > prev3Hi || (recentExtremeIdx >= 0 && recentExtremeIdx < n - 1 && closes[n - 1] > highs[recentExtremeIdx]));
        const checks = [
            { ok: c1Fear, label: '① 공포극단' },
            { ok: c2Support, label: '② 지지권 근접' },
            { ok: c3WickRebound, label: '③ 아래꼬리·반발' },
            { ok: c4Struct, label: '④ 단기구조 회복' },
        ];
        const checkCnt = checks.filter((c) => c.ok).length;
        const wvfLatest = wvfArr[n - 1] || 0;
        const wvfNowExtreme = wvfExtreme[n - 1];

        return {
            bars: n,
            lastClose,
            st: {
                cfg: stCfg,
                line: stLine,
                dir: stDir,
                flips: stFlips,
                latestFlip,
                lastVal: lastSt,
                lastDir: lastStDir,
                distPct: Number(stDistPct.toFixed(2)),
                adx: adxInfo,
            },
            sqz: {
                state: sqzState,
                val: sqzVal,
                onStreak: sqzOnStreak,
                recentReleaseBars,
                momLabel: sqzMomLabel,
                statusText: sqzStatusText,
                latestVal: curSqzV,
            },
            wvf: {
                cfg: wvfCfg,
                arr: wvfArr,
                upperBB: wvfUpperBB,
                rangeHi: wvfRangeHi,
                extreme: wvfExtreme,
                latestVal: Number(wvfLatest.toFixed(2)),
                nowExtreme: wvfNowExtreme,
                recentExtremeIdx,
                checks,
                checkCnt,
            },
        };
    }

    function drawSuperTrendOnCanvas(ctx, timeScale, series, W, H, rightX, top5) {
        const st = top5 && top5.st;
        if (!st || !st.line || !state.candles.length) return;
        const isLight = document.body.classList.contains('light-theme');
        const safeY = (p) => {
            if (p == null) return null;
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };
        const safeX = (t) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : null;
        };
        const n = state.candles.length;
        const bullStroke = isLight ? '#059669' : '#22c55e';
        const bearStroke = isLight ? '#dc2626' : '#ef4444';
        const bullFill = isLight ? 'rgba(5, 150, 105, 0.08)' : 'rgba(34, 197, 94, 0.08)';
        const bearFill = isLight ? 'rgba(220, 38, 38, 0.08)' : 'rgba(239, 68, 68, 0.08)';

        // 1) Draw subtle ribbon + crisp trailing SuperTrend line per direction segment
        ctx.save();
        for (let i = 1; i < n; i++) {
            const p0 = st.line[i - 1], p1 = st.line[i];
            if (p0 == null || p1 == null) continue;
            if (st.dir[i] !== st.dir[i - 1]) continue;
            const x0 = safeX(state.candles[i - 1].time);
            const x1 = safeX(state.candles[i].time);
            if (x0 == null || x1 == null) continue;
            if (Math.max(x0, x1) < -20 || Math.min(x0, x1) > W + 20) continue;
            const y0 = safeY(p0), y1 = safeY(p1);
            const cy0 = safeY(state.candles[i - 1].close), cy1 = safeY(state.candles[i].close);
            if (y0 == null || y1 == null) continue;
            const isBull = st.dir[i] === 1;
            if (cy0 != null && cy1 != null) {
                ctx.fillStyle = isBull ? bullFill : bearFill;
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                ctx.lineTo(x1, cy1);
                ctx.lineTo(x0, cy0);
                ctx.closePath();
                ctx.fill();
            }
            ctx.strokeStyle = isBull ? bullStroke : bearStroke;
            ctx.lineWidth = 2.1;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
        }

        // 2) Draw Buy / Sell flip tags (spaced to avoid visual clutter)
        let lastTagX = -999;
        const flips = st.flips || [];
        ctx.font = '800 10px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let k = 0; k < flips.length; k++) {
            const fl = flips[k];
            const fx = safeX(fl.time);
            const fy = safeY(fl.price);
            if (fx == null || fy == null) continue;
            if (fx < 36 || fx > rightX - 24) continue;
            if (fx - lastTagX < 52 && k < flips.length - 1) continue;
            lastTagX = fx;
            const isBull = fl.dir === 1;
            const txt = isBull ? '▲ ST Buy' : '▼ ST Sell';
            const tw = ctx.measureText(txt).width + 12;
            const _stS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            const ty = Math.max(18, Math.min(H - 18, isBull ? (fy + 16 * _stS) : (fy - 16 * _stS)));
            ctx.fillStyle = isBull ? (isLight ? '#059669' : '#16a34a') : (isLight ? '#dc2626' : '#dc2626');
            ctx.beginPath();
            safeRoundRect(ctx, fx - tw / 2, ty - 9, tw, 18, 5);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillText(txt, fx, ty);
        }

        // 3) Right-edge current SuperTrend trailing price badge
        if (st.lastVal != null) {
            const ly = safeY(st.lastVal);
            if (ly != null && ly > 12 && ly < H - 12) {
                const isBull = st.lastDir === 1;
                const badgeTxt = `${isBull ? 'ST 지지' : 'ST 저항'} ${fmtPx(st.lastVal, state.isOverseas)}`;
                ctx.font = '800 10.5px Pretendard, sans-serif';
                const bw = ctx.measureText(badgeTxt).width + 14;
                const bx = Math.max(44, rightX - bw - 8);
                ctx.fillStyle = isBull ? (isLight ? 'rgba(5,150,105,0.94)' : 'rgba(22,163,74,0.92)') : (isLight ? 'rgba(220,38,38,0.94)' : 'rgba(220,38,38,0.92)');
                ctx.beginPath();
                safeRoundRect(ctx, bx, ly - 10, bw, 20, 5);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(badgeTxt, bx + bw / 2, ly);
            }
        }
        ctx.restore();
    }

    function renderTop5OscPanel() {
        const host = document.getElementById('cs-top5-osc-panel');
        if (!host) return;
        const showDrawer = state.showTop5 && (state.top5ShowSqz || state.top5ShowWvf) && state.top5;
        if (!showDrawer) {
            host.style.display = 'none';
            host.innerHTML = '';
            return;
        }
        host.style.display = 'block';
        const t5 = state.top5;
        const both = state.top5ShowSqz && state.top5ShowWvf;
        const stockName = (state.stock && (state.stock.name || state.stock.code)) || '';
        const curTf = getTfMeta(state.timeframe);

        const sqzBadgeCls = t5.sqz.onStreak > 0 ? 'warn' : (t5.sqz.latestVal >= 0 ? 'ok' : 'bear');
        const wvfBadgeCls = t5.wvf.nowExtreme ? 'ok' : (t5.wvf.recentExtremeIdx >= 0 ? 'warn' : 'muted');
        const checksHtml = t5.wvf.checks.map((c) => `<span class="cql-wvf-chk ${c.ok ? 'pass' : ''}">${c.ok ? '✓' : '·'} ${esc(c.label)}</span>`).join('');

        const top5RangeTxt = fmtMiniRangeSpan(state.candles, state.top5OscBars || 90);
        host.innerHTML = `
            <div class="cql-mtf-head">
                <div class="cql-mtf-title-wrap">
                    <strong class="cql-mtf-title">⚡ 스퀴즈 모멘텀 &amp; 윌리엄스 Vix Fix</strong>
                    <span class="cql-mtf-meta">${esc(stockName)} · <b>${esc(curTf.label)}</b> (${t5.bars}봉)${top5RangeTxt ? ` · <span class="cql-range-pill">${esc(top5RangeTxt)}</span>` : ''}</span>
                </div>
                <div class="cql-mtf-tools">
                    <select id="cql-top5-bars-sel" class="cql-fib-sel" title="하단 오실레이터 표시 봉 수">
                        <option value="60" ${state.top5OscBars === 60 ? 'selected' : ''}>최근 60봉</option>
                        <option value="90" ${state.top5OscBars === 90 ? 'selected' : ''}>최근 90봉</option>
                        <option value="150" ${state.top5OscBars === 150 ? 'selected' : ''}>최근 150봉</option>
                    </select>
                    <button type="button" class="cql-fib-sel" id="cql-top5-osc-fold" title="패널 접기/펼치기">${state.top5DrawerCollapsed ? '▼ 펼치기' : '▲ 접기'}</button>
                    <button type="button" class="cql-mtf-close" id="cql-top5-osc-close" title="하단 오실레이터만 숨기기 (슈퍼트렌드는 유지)">×</button>
                </div>
            </div>
            ${state.top5DrawerCollapsed ? '' : `
            <div class="cql-top5-grid ${both ? 'two-col' : 'one-col'}">
                ${state.top5ShowSqz ? `
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>🔥 스퀴즈 모멘텀</b> <small>BB(20,2) vs KC(20,1.5) · ⚫압축 / ⚪해제</small></span>
                            <span class="cql-mtf-badges"><span class="cql-mtf-badge ${sqzBadgeCls}">${esc(t5.sqz.statusText)}</span><button type="button" class="cql-zoom-btn" data-zoom-kind="top5" data-zoom-key="sqz" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-top5-canvas cql-zoomable-cv" id="cql-top5-cv-sqz" data-zoom-kind="top5" data-zoom-key="sqz" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                ` : ''}
                ${state.top5ShowWvf ? `
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>😱 윌리엄스 Vix Fix (${esc(t5.wvf.cfg.label)})</b> <small>투매·공포 극단 탐지 (초록=BB상단 또는 85%↑)</small></span>
                            <span class="cql-mtf-badges"><span class="cql-mtf-badge ${wvfBadgeCls}">WVF ${t5.wvf.latestVal} ${t5.wvf.nowExtreme ? '🟢공포극단' : '(평온)'}</span><button type="button" class="cql-zoom-btn" data-zoom-kind="top5" data-zoom-key="wvf" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-top5-canvas cql-zoomable-cv" id="cql-top5-cv-wvf" data-zoom-kind="top5" data-zoom-key="wvf" title="클릭하여 크게 확대 보기"></canvas>
                        <div class="cql-wvf-checklist">
                            <span class="cql-wvf-chk-title">바닥 4단계 검증 (${t5.wvf.checkCnt}/4):</span>
                            ${checksHtml}
                        </div>
                    </div>
                ` : ''}
            </div>
            `}
        `;

        const bSel = host.querySelector('#cql-top5-bars-sel');
        if (bSel) bSel.addEventListener('change', () => { state.top5OscBars = Number(bSel.value) || 90; savePrefs(); paintTop5OscCanvases(state.top5); });
        const foldBtn = host.querySelector('#cql-top5-osc-fold');
        if (foldBtn) foldBtn.addEventListener('click', () => { state.top5DrawerCollapsed = !state.top5DrawerCollapsed; savePrefs(); renderTop5OscPanel(); });
        const closeBtn = host.querySelector('#cql-top5-osc-close');
        if (closeBtn) closeBtn.addEventListener('click', () => {
            state.top5ShowSqz = false;
            state.top5ShowWvf = false;
            savePrefs();
            renderSummaryBar();
            renderTop5OscPanel();
        });
        host.querySelectorAll('[data-zoom-kind]').forEach((el) => {
            el.addEventListener('click', () => {
                openMiniChartZoomModal(el.getAttribute('data-zoom-kind'), el.getAttribute('data-zoom-key'));
            });
        });
        if (!state.top5DrawerCollapsed) requestAnimationFrame(() => paintTop5OscCanvases(t5));
    }

    function paintTop5OscCanvases(t5) {
        if (!t5) return;
        const isLight = document.body.classList.contains('light-theme');
        const total = t5.bars;
        const win = Math.min(total, Math.max(25, state.top5OscBars || 90));
        const start = total - win;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const padL = 8, padR = 54, padT = 10, padB = 22;

        const prepCanvas = (id) => {
            const cv = document.getElementById(id);
            if (!cv) return null;
            const w = Math.max(180, Math.round(cv.clientWidth || 320));
            const h = Math.max(125, Math.round(cv.clientHeight || 148));
            cv.width = Math.round(w * dpr);
            cv.height = Math.round(h * dpr);
            const ctx = cv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const _isOledT = !isLight && document.body && document.body.classList.contains('oled-black-theme');
            ctx.fillStyle = isLight ? '#f8fafc' : (_isOledT ? '#000000' : '#0b1220');
            ctx.fillRect(0, 0, w, h);
            return { ctx, w, h };
        };

        // 1) Squeeze Momentum Canvas
        if (state.top5ShowSqz && t5.sqz) {
            const p = prepCanvas('cql-top5-cv-sqz');
            if (p) {
                const { ctx, w, h } = p;
                const vals = t5.sqz.val;
                const states = t5.sqz.state;
                let maxAbs = 1e-6;
                for (let i = start; i < total; i++) {
                    if (vals[i] != null && Math.abs(vals[i]) > maxAbs) maxAbs = Math.abs(vals[i]);
                }
                const lo = -maxAbs * 1.15, hi = maxAbs * 1.15;
                const plotW = w - padL - padR;
                const plotH = h - padT - padB;
                const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
                const toY = (v) => padT + (1 - (v - lo) / (hi - lo)) * plotH;
                const y0 = toY(0);

                // Horizontal grid & Y-axis ticks (+max / 0 / -max)
                ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
                [maxAbs, 0, -maxAbs].forEach((tv) => {
                    const ty = toY(tv);
                    ctx.save();
                    ctx.strokeStyle = tv === 0
                        ? (isLight ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.35)')
                        : (isLight ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.12)');
                    if (tv !== 0) ctx.setLineDash([3, 3]);
                    ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(w - padR, ty); ctx.stroke();
                    ctx.restore();
                    ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                    ctx.fillText(tv === 0 ? '0' : fmtMiniCompactNum(tv, true), w - padR + 5, ty);
                });

                const bw = Math.max(2, Math.min(8, (plotW / win) * 0.68));
                for (let i = start; i < total; i++) {
                    const v = vals[i];
                    if (v != null) {
                        const prev = i > 0 ? (vals[i - 1] ?? 0) : 0;
                        let col;
                        if (v >= 0) col = v >= prev ? '#22c55e' : (isLight ? 'rgba(21,128,61,0.55)' : 'rgba(34,197,94,0.40)');
                        else col = v <= prev ? '#ef4444' : (isLight ? 'rgba(185,28,28,0.55)' : 'rgba(239,68,68,0.40)');
                        const x = toX(i), y = toY(v);
                        ctx.fillStyle = col;
                        ctx.fillRect(x - bw / 2, Math.min(y0, y), bw, Math.max(1.2, Math.abs(y - y0)));
                    }
                    const stCode = states[i];
                    const dx = toX(i);
                    ctx.beginPath();
                    ctx.arc(dx, y0, Math.max(2.0, Math.min(3.0, bw * 0.42)), 0, Math.PI * 2);
                    if (stCode === 1) ctx.fillStyle = isLight ? '#0f172a' : '#f43f5e';
                    else if (stCode === -1) ctx.fillStyle = isLight ? '#94a3b8' : '#cbd5e1';
                    else ctx.fillStyle = '#38bdf8';
                    ctx.fill();
                }

                const lastV = vals[total - 1];
                drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, state.candles, start, total, isLight,
                    lastV != null ? {
                        y: toY(lastV),
                        text: fmtMiniCompactNum(lastV, true),
                        bg: lastV >= 0 ? '#22c55e' : '#ef4444',
                        fg: '#ffffff'
                    } : null);
            }
        }

        // 2) Williams Vix Fix Canvas
        if (state.top5ShowWvf && t5.wvf) {
            const p = prepCanvas('cql-top5-cv-wvf');
            if (p) {
                const { ctx, w, h } = p;
                const arr = t5.wvf.arr;
                const uBB = t5.wvf.upperBB;
                const rHi = t5.wvf.rangeHi;
                const ext = t5.wvf.extreme;
                let maxV = 4;
                for (let i = start; i < total; i++) {
                    if (arr[i] != null && arr[i] > maxV) maxV = arr[i];
                    if (uBB[i] != null && uBB[i] > maxV) maxV = uBB[i];
                    if (rHi[i] != null && rHi[i] > maxV) maxV = rHi[i];
                }
                const hi = maxV * 1.12;
                const plotW = w - padL - padR;
                const plotH = h - padT - padB;
                const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
                const toY = (v) => padT + (1 - v / hi) * plotH;
                const y0 = toY(0);

                // Horizontal grid & Y ticks (max / mid / 0)
                ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
                [hi, hi * 0.5, 0].forEach((tv) => {
                    const ty = toY(tv);
                    ctx.save();
                    ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.12)';
                    ctx.setLineDash([3, 3]);
                    ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(w - padR, ty); ctx.stroke();
                    ctx.restore();
                    ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                    ctx.fillText(tv === 0 ? '0' : tv.toFixed(1), w - padR + 5, ty);
                });

                const bw = Math.max(2, Math.min(8, (plotW / win) * 0.68));
                for (let i = start; i < total; i++) {
                    const v = arr[i];
                    if (v == null) continue;
                    const x = toX(i), y = toY(v);
                    ctx.fillStyle = ext[i] ? '#22c55e' : (isLight ? '#94a3b8' : 'rgba(148,163,184,0.48)');
                    ctx.fillRect(x - bw / 2, y, bw, Math.max(1, y0 - y));
                }

                const drawDash = (seriesArr, col) => {
                    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.25; ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    let on = false;
                    for (let i = start; i < total; i++) {
                        const v = seriesArr[i]; if (v == null) { on = false; continue; }
                        if (!on) { ctx.moveTo(toX(i), toY(v)); on = true; } else ctx.lineTo(toX(i), toY(v));
                    }
                    ctx.stroke(); ctx.restore();
                };
                drawDash(uBB, isLight ? '#d97706' : '#fbbf24');
                drawDash(rHi, isLight ? '#0284c7' : '#38bdf8');

                const lv = arr[total - 1];
                drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, state.candles, start, total, isLight,
                    lv != null ? {
                        y: toY(lv),
                        text: lv.toFixed(1),
                        bg: ext[total - 1] ? '#22c55e' : '#64748b',
                        fg: '#ffffff'
                    } : null);
            }
        }
    }

    function drawAutoPatternsOnCanvas(ctx, timeScale, series, W, H, rightX, acp) {
        const isLight = document.body.classList.contains('light-theme');
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        // Optional EMA 200 Direction Filter curve
        if (state.acpShowEma200 && Array.isArray(acp.ema200) && state.candles.length === acp.ema200.length) {
            ctx.save();
            ctx.strokeStyle = isLight ? '#db2777' : '#f472b6';
            ctx.lineWidth = 1.7;
            ctx.beginPath();
            let started = false;
            let lastY = null;
            for (let i = 0; i < acp.ema200.length; i++) {
                const v = acp.ema200[i];
                if (v == null) continue;
                const x = timeScale.timeToCoordinate(state.candles[i].time);
                const y = safeY(v);
                if (x == null || y == null || x < 40 || x > rightX) { started = false; continue; }
                if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
                lastY = y;
            }
            ctx.stroke();
            if (lastY != null && lastY > 12 && lastY < H - 12) {
                drawPill(ctx, `EMA200 ${fmtPx(acp.lastEma200, state.isOverseas)}`, rightX - 66, lastY - 12,
                    'rgba(157, 23, 77, 0.92)', '#f472b6', '#ffffff');
            }
            ctx.restore();
        }

        const list = acp.patterns || [];
        list.forEach((pat, idx) => {
            const isLatest = (idx === list.length - 1);
            let rawX0 = timeScale.timeToCoordinate(pat.t0);
            const rawX1 = timeScale.timeToCoordinate(pat.t1);
            let yU0 = safeY(pat.u0), yU1 = safeY(pat.u1);
            let yL0 = safeY(pat.l0), yL1 = safeY(pat.l1);
            if (rawX1 == null || yU0 == null || yU1 == null || yL0 == null || yL1 == null) return;
            // 시작 봉이 좌측으로 스크롤 아웃되었어도 끝 봉이 화면에 보이면 좌측 경계로 선형 보간해 패턴 유지
            if (rawX0 == null) {
                const vr = timeScale.getVisibleLogicalRange();
                const i0 = pat.x0 != null ? pat.x0 : pat.i0;
                const i1 = pat.x1 != null ? pat.x1 : pat.i1;
                const barSpan = Math.max(1, (i1 != null ? i1 : 1) - (i0 != null ? i0 : 0));
                if (vr && i0 != null && i1 != null && rawX1 > 44) {
                    const pxPerBar = Math.max(2, (rightX - 44) / Math.max(10, vr.to - vr.from));
                    rawX0 = rawX1 - barSpan * pxPerBar;
                } else {
                    return;
                }
            }
            if (rawX1 < 44 || rawX0 > rightX) return;

            const rgb = pat.bias === 'bull'
                ? '16, 185, 129'
                : (pat.bias === 'bear' ? '239, 68, 68' : '56, 189, 248');
            const alphaScale = isLatest ? 1.0 : 0.48;

            ctx.save();
            // Translucent pattern polygon
            ctx.beginPath();
            ctx.moveTo(rawX0, yU0);
            ctx.lineTo(rawX1, yU1);
            ctx.lineTo(rawX1, yL1);
            ctx.lineTo(rawX0, yL0);
            ctx.closePath();
            ctx.fillStyle = `rgba(${rgb}, ${(isLatest ? 0.11 : 0.055).toFixed(3)})`;
            ctx.fill();

            // Upper & lower solid boundary lines
            ctx.strokeStyle = `rgba(${rgb}, ${(0.88 * alphaScale).toFixed(2)})`;
            ctx.lineWidth = isLatest ? 1.8 : 1.15;
            ctx.beginPath();
            ctx.moveTo(rawX0, yU0); ctx.lineTo(rawX1, yU1);
            ctx.moveTo(rawX0, yL0); ctx.lineTo(rawX1, yL1);
            ctx.stroke();

            // Optional internal ZigZag pivot polyline
            if (state.acpShowZigZag && Array.isArray(pat.pivots) && pat.pivots.length >= 2) {
                ctx.strokeStyle = `rgba(${rgb}, ${(0.45 * alphaScale).toFixed(2)})`;
                ctx.lineWidth = 1.0;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                let on = false;
                pat.pivots.forEach((pv) => {
                    const px = timeScale.timeToCoordinate(pv.time);
                    const py = safeY(pv.price);
                    if (px == null || py == null) return;
                    if (!on) { ctx.moveTo(px, py); on = true; } else ctx.lineTo(px, py);
                });
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Auto Right-Extension Rays on latest pattern (수렴 삼각형/쐐기 꼭짓점에서 연장 종료하여 X자 교차 방지)
            if (isLatest && state.acpExtend && rawX1 < rightX - 10 && rawX1 > rawX0) {
                const spanPx = rawX1 - rawX0;
                const dU = (yU1 - yU0) / spanPx;
                const dL = (yL1 - yL0) / spanPx;
                let extX = rightX - 6;
                const gapAt1 = yL1 - yU1;
                const slopeDiff = dU - dL; // 수렴 시 gapAt1과 같은 부호로 교차점 존재
                if (Math.abs(slopeDiff) > 1e-6) {
                    const dxApex = gapAt1 / slopeDiff;
                    if (dxApex > 0 && rawX1 + dxApex < extX) {
                        extX = rawX1 + dxApex;
                    }
                }
                const ratio = (extX - rawX0) / spanPx;
                const extYU = yU0 + (yU1 - yU0) * ratio;
                const extYL = yL0 + (yL1 - yL0) * ratio;
                ctx.strokeStyle = `rgba(${rgb}, 0.72)`;
                ctx.lineWidth = 1.3;
                ctx.setLineDash([6, 4]);
                ctx.beginPath();
                ctx.moveTo(rawX1, yU1); ctx.lineTo(extX, Math.max(-40, Math.min(H + 40, extYU)));
                ctx.moveTo(rawX1, yL1); ctx.lineTo(extX, Math.max(-40, Math.min(H + 40, extYL)));
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Crisp pattern title pill
            const midX = Math.max(92, Math.min(rightX - 92, (rawX0 + rawX1) / 2));
            const topY = Math.max(14, Math.min(H - 14, Math.min(yU0, yU1) - 12));
            const lbl = isLatest ? `${pat.name} · ${pat.statusText}` : pat.name;
            const pillBg = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(15, 23, 42, 0.92)';
            const pillFg = isLight ? `rgb(${rgb})` : '#f8fafc';
            ctx.globalAlpha = isLatest ? 1.0 : 0.72;
            drawPill(ctx, lbl, midX, topY, pillBg, `rgba(${rgb}, 0.85)`, pillFg);
            ctx.restore();
        });
    }

    function openAcpFilterModal() {
        closeAllModals();
        const overlay = document.createElement('div');
        overlay.id = 'cql-acp-popover-overlay';
        overlay.className = 'cql-modal-overlay';

        const groups = [
            { key: 'channel', title: '채널 계열 (3종)' },
            { key: 'wedge', title: '쐐기 계열 (4종)' },
            { key: 'triangle', title: '삼각형 계열 (6종)' },
        ];
        const bodyHtml = groups.map((g) => {
            const items = ACP_CATALOG.filter((p) => p.group === g.key);
            return `
                <div class="cql-acp-group">
                    <div class="cql-acp-group-hd">${esc(g.title)}</div>
                    <div class="cql-acp-check-grid">
                        ${items.map((it) => `
                            <label class="cql-acp-item" title="${esc(it.hint)}">
                                <input type="checkbox" class="cql-acp-chk" data-id="${esc(it.id)}" ${state.acpEnabled[it.id] ? 'checked' : ''}>
                                <span><b>${esc(it.name)}</b><small>${esc(it.hint)}</small></span>
                            </label>
                        `).join('')}
                    </div>
                </div>
            `;
        }).join('');

        overlay.innerHTML = `
            <div class="cql-modal cql-acp-modal" role="dialog" aria-modal="true" aria-label="13대 오토 차트 패턴 선택">
                <div class="cql-modal-head">
                    <div>
                        <h3>🔺 13대 차트 패턴 선택 필터</h3>
                        <p>원하는 패턴만 체크해 집중 관찰할 수 있습니다. (설정은 브라우저에 자동 저장)</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cql-acp-close" aria-label="닫기">×</button>
                </div>
                <div class="cql-acp-quick-bar">
                    <button type="button" class="cql-fib-sel" data-preset="all">전체 켜기 (13)</button>
                    <button type="button" class="cql-fib-sel" data-preset="none">전체 끄기</button>
                    <button type="button" class="cql-fib-sel" data-preset="channel">채널만 (3)</button>
                    <button type="button" class="cql-fib-sel" data-preset="wedge">쐐기만 (4)</button>
                    <button type="button" class="cql-fib-sel" data-preset="contract">수렴형만 (5)</button>
                    <button type="button" class="cql-fib-sel" data-preset="classic">핵심 5종 (박스·하락쐐기·삼각수렴)</button>
                </div>
                <div class="cql-acp-body">${bodyHtml}</div>
                <div class="cql-tm-footer">
                    <span class="cql-disclaimer">※ 체크 변경 시 차트에 즉시 반영됩니다.</span>
                    <button type="button" class="cql-fib-calc-btn" id="cql-acp-done">확인 · 적용</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const applyChange = () => {
            savePrefs();
            state.acp = computeAutoPatterns(state.candles);
            renderSummaryBar();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
        };
        const syncBoxes = () => {
            overlay.querySelectorAll('.cql-acp-chk').forEach((el) => {
                const id = el.getAttribute('data-id');
                el.checked = !!state.acpEnabled[id];
            });
        };
        overlay.querySelectorAll('.cql-acp-chk').forEach((el) => {
            el.addEventListener('change', () => {
                state.acpEnabled[el.getAttribute('data-id')] = el.checked;
                applyChange();
            });
        });
        overlay.querySelectorAll('[data-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const pr = btn.getAttribute('data-preset');
                const classicSet = new Set(['ch_ranging', 'wd_con_fall', 'tri_sym', 'tri_asc', 'tri_desc']);
                ACP_CATALOG.forEach((p) => {
                    if (pr === 'all') state.acpEnabled[p.id] = true;
                    else if (pr === 'none') state.acpEnabled[p.id] = false;
                    else if (pr === 'channel') state.acpEnabled[p.id] = (p.group === 'channel');
                    else if (pr === 'wedge') state.acpEnabled[p.id] = (p.group === 'wedge');
                    else if (pr === 'contract') state.acpEnabled[p.id] = (p.spacing === 'contracting');
                    else if (pr === 'classic') state.acpEnabled[p.id] = classicSet.has(p.id);
                });
                syncBoxes();
                applyChange();
            });
        });
        overlay.querySelector('#cql-acp-close').addEventListener('click', closeAllModals);
        overlay.querySelector('#cql-acp-done').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        activeModalGuardCleanup = createModalA11yGuard(overlay, closeAllModals);
    }

    function drawMtfWickZonesOnCanvas(ctx, timeScale, series, W, H, rightX, mtfWick) {
        const isLight = document.body.classList.contains('light-theme');
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };
        const zoneLeft = Math.max(48, rightX - Math.min(420, Math.round((rightX - 48) * 0.52)));
        const zoneRight = rightX - 4;
        const isLineOnly = state.vsrMtfStyle === 'line';
        const usedLabelYs = [];

        (mtfWick.zones || []).forEach((z) => {
            const yHi = safeY(z.hi);
            const yLo = safeY(z.lo);
            if (yHi == null || yLo == null) return;
            const top = Math.min(yHi, yLo);
            const bot = Math.max(yHi, yLo);
            const h = Math.max(3, bot - top);
            if (top > H + 10 || bot < -10) return;

            const rgb = z.rgb || '168, 85, 247';
            const isMerged = z.tfShorts.length > 1;
            ctx.save();
            if (!isLineOnly) {
                ctx.fillStyle = `rgba(${rgb}, ${(isMerged ? 0.16 : 0.10).toFixed(2)})`;
                ctx.fillRect(zoneLeft, top, Math.max(24, zoneRight - zoneLeft), h);
            }
            // High/Low outer boundary (solid) & Body inner boundary (dashed)
            ctx.strokeStyle = `rgba(${rgb}, ${(isMerged ? 0.85 : 0.65).toFixed(2)})`;
            ctx.lineWidth = isMerged ? 1.45 : 1.05;
            ctx.beginPath();
            ctx.moveTo(zoneLeft, z.kind === 'R' ? top : bot);
            ctx.lineTo(zoneRight, z.kind === 'R' ? top : bot);
            ctx.stroke();

            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = `rgba(${rgb}, 0.48)`;
            ctx.lineWidth = 0.95;
            ctx.beginPath();
            ctx.moveTo(zoneLeft, z.kind === 'R' ? bot : top);
            ctx.lineTo(zoneRight, z.kind === 'R' ? bot : top);
            ctx.stroke();
            ctx.setLineDash([]);

            // Left-aligned MTF tag (avoids colliding with right-side Vol S/R B/S/D box!)
            let ly = Math.max(12, Math.min(H - 12, (top + bot) / 2));
            let tries = 0;
            while (usedLabelYs.some((uy) => Math.abs(uy - ly) < 15) && tries < 4) {
                ly += (z.kind === 'R' ? -15 : 15);
                tries++;
            }
            ly = Math.max(12, Math.min(H - 12, ly));
            usedLabelYs.push(ly);

            const tag = `${z.tfShorts.join('·')}-${z.kind}${z.forming ? '·진행' : ''} ${fmtPx(z.anchorPx, state.isOverseas)}`;
            const pillBg = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.90)';
            const pillFg = isLight ? `rgb(${rgb})` : '#f8fafc';
            drawPill(ctx, tag, zoneLeft + Math.min(82, Math.max(52, tag.length * 3.1)), ly, pillBg, `rgba(${rgb}, 0.85)`, pillFg);
            ctx.restore();
        });
    }

    function drawMtfMainOverlays(ctx, timeScale, series, W, H, rightX, mtf) {
        const isLight = document.body.classList.contains('light-theme');
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        // 1) Linear Regression Channel (100 bars ±2σ)
        if (state.mtfShowReg && mtf.mainReg) {
            const rg = mtf.mainReg;
            const rawX1 = timeScale.timeToCoordinate(rg.t1);
            const rawX2 = timeScale.timeToCoordinate(rg.t2);
            const y1 = safeY(rg.y1), y2 = safeY(rg.y2);
            const up1 = safeY(rg.up1), up2 = safeY(rg.up2);
            const lo1 = safeY(rg.lo1), lo2 = safeY(rg.lo2);
            if (rawX1 != null && rawX2 != null && y1 != null && y2 != null && up1 != null && up2 != null && lo1 != null && lo2 != null) {
                const isUp = rg.slope >= 0;
                const fillCol = isUp ? 'rgba(16, 185, 129, 0.07)' : 'rgba(239, 68, 68, 0.07)';
                const strokeCol = isUp ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(rawX1, up1);
                ctx.lineTo(rawX2, up2);
                ctx.lineTo(rawX2, lo2);
                ctx.lineTo(rawX1, lo1);
                ctx.closePath();
                ctx.fillStyle = fillCol;
                ctx.fill();

                ctx.strokeStyle = strokeCol;
                ctx.lineWidth = 1.25;
                ctx.beginPath();
                ctx.moveTo(rawX1, up1); ctx.lineTo(rawX2, up2);
                ctx.moveTo(rawX1, lo1); ctx.lineTo(rawX2, lo2);
                ctx.stroke();

                ctx.setLineDash([5, 4]);
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.moveTo(rawX1, y1); ctx.lineTo(rawX2, y2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();
            }
        }

        // 2) Main Chart EMA 89
        if (state.mtfShowEma89 && Array.isArray(mtf.mainEma89) && state.candles.length === mtf.mainEma89.length) {
            ctx.save();
            ctx.strokeStyle = isLight ? '#d97706' : '#f59e0b';
            ctx.lineWidth = 1.75;
            ctx.beginPath();
            let started = false;
            for (let i = 0; i < mtf.mainEma89.length; i++) {
                const v = mtf.mainEma89[i];
                if (v == null) continue;
                const x = timeScale.timeToCoordinate(state.candles[i].time);
                const y = safeY(v);
                if (x == null || y == null || x < 40 || x > rightX) { started = false; continue; }
                if (!started) { ctx.moveTo(x, y); started = true; }
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
        }
    }

    // =========================================================================
    // MTF Market Matrix 6-Panel Dedicated Drawer Renderer (Zero Main-Chart Overlap)
    // =========================================================================
    function renderMtfMatrixPanel() {
        const host = document.getElementById('cs-mtf-matrix-panel');
        if (!host) return;
        if (!state.showMtf || !state.candles.length) {
            host.style.display = 'none';
            host.classList.remove('cql-mtf-docked');
            host.innerHTML = '';
            return;
        }
        host.style.display = 'block';
        host.classList.toggle('cql-mtf-docked', state.mtfLayout === 'dock');

        const m = state.mtf;
        const curTf = getTfMeta(state.timeframe);
        const allowedOpts = getAllowedMtfOptions(curTf.code);
        const effTf = m ? m.effectiveTf : resolveEffectiveMtf(curTf.code, state.mtfTf);
        const effLbl = effTf === 'cur' ? curTf.label : (allowedOpts.find((o) => o.value === effTf)?.label || effTf);
        const stockName = (state.stock && (state.stock.name || state.stock.code)) || '';

        const fmtVal = (v, dec = 1) => (v == null || !Number.isFinite(v)) ? '-' : Number(v).toFixed(dec);
        const pairHtml = (pair, dec = 1, isPrice = false) => {
            if (!pair) return '<span class="cql-mtf-badge muted">표본 부족</span>';
            const cTxt = isPrice ? fmtPx(pair.closed, state.isOverseas) : fmtVal(pair.closed, dec);
            const lTxt = isPrice ? fmtPx(pair.live, state.isOverseas) : fmtVal(pair.live, dec);
            return `<span class="cql-mtf-badge ok" title="이미 마감 확정된 직전 상위 봉 값">확정 ${esc(cTxt)}</span><span class="cql-mtf-badge live" title="현재 진행 중인 상위 봉 실시간 값 (마감 전 변동 가능)">진행 ${esc(lTxt)}</span>`;
        };

        const tfSelectHtml = allowedOpts.map((o) => `<option value="${esc(o.value)}" ${effTf === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('');

        const mtfRangeTxt = (m && Array.isArray(m.candles)) ? fmtMiniRangeSpan(m.candles, state.mtfBars || 90) : '';
        host.innerHTML = `
            <div class="cql-mtf-head">
                <div class="cql-mtf-title-wrap">
                    <strong class="cql-mtf-title">🧩 마켓 매트릭스 (MTF 6분할)</strong>
                    <span class="cql-mtf-meta">${esc(stockName)} · 메인 <b>${esc(curTf.label)}</b> → 패널 <b>${esc(effLbl)}</b> (${m ? m.bars : 0}봉)${mtfRangeTxt ? ` · <span class="cql-range-pill">${esc(mtfRangeTxt)}</span>` : ''}</span>
                </div>
                <div class="cql-mtf-tools">
                    <select id="cql-mtf-tf-sel" class="cql-fib-sel" title="6개 패널이 공유할 상위 시간대 (현재 차트 이상만 허용)">
                        ${tfSelectHtml}
                    </select>
                    <select id="cql-mtf-bars-sel" class="cql-fib-sel" title="각 미니 차트에 표시할 최근 봉 수">
                        <option value="60" ${state.mtfBars === 60 ? 'selected' : ''}>최근 60봉</option>
                        <option value="90" ${state.mtfBars === 90 ? 'selected' : ''}>최근 90봉</option>
                        <option value="150" ${state.mtfBars === 150 ? 'selected' : ''}>최근 150봉</option>
                    </select>
                    <select id="cql-mtf-layout-sel" class="cql-fib-sel" title="패널 배치 (하단 3×2 확장 또는 우측 플로팅 도킹)">
                        <option value="bottom" ${state.mtfLayout === 'bottom' ? 'selected' : ''}>하단 3×2</option>
                        <option value="dock" ${state.mtfLayout === 'dock' ? 'selected' : ''}>우측 도킹</option>
                    </select>
                    <label class="cql-fib-chk" title="메인 차트에 최근 100봉 선형 회귀 채널(중심±2σ) 표시"><input type="checkbox" id="cql-mtf-reg" ${state.mtfShowReg ? 'checked' : ''}> 회귀채널</label>
                    <label class="cql-fib-chk" title="메인 차트에 EMA 89 추세선 표시"><input type="checkbox" id="cql-mtf-ema89" ${state.mtfShowEma89 ? 'checked' : ''}> EMA89</label>
                    <label class="cql-fib-chk" title="MACD 커스텀(ChrisMoody MTF): 골든/데드 교차 도트 및 교차 상태별 MACD선 색상(초록/빨강) 자동 전환"><input type="checkbox" id="cql-mtf-macdcol" ${state.mtfMacdColor ? 'checked' : ''}> MACD교차</label>
                    <label class="cql-fib-chk" title="RSI 자동 다이버전스(상승·하락 피벗 연결선) 표시"><input type="checkbox" id="cql-mtf-rsidiv" ${state.mtfRsiDiv ? 'checked' : ''}> RSI다이버</label>
                    <button type="button" class="cql-fib-sel" id="cql-mtf-fold-btn" title="6분할 매트릭스 접기/펼치기">${state.mtfDrawerCollapsed ? '▼ 펼치기' : '▲ 접기'}</button>
                    <button type="button" class="cql-mtf-close" id="cql-mtf-close-btn" title="MTF 매트릭스 닫기">×</button>
                </div>
            </div>
            ${state.mtfDrawerCollapsed ? '' : ((!m || m.insufficient) ? `
                <div class="cql-mtf-empty">선택한 상위 시간대(<b>${esc(effLbl)}</b>)에 집계된 봉 수가 부족합니다 (현재 ${m ? m.bars : 0}봉 / 최소 15봉 필요). 다른 상위 시간대를 선택해 주세요.</div>
            ` : `
                <div class="cql-mtf-grid">
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>① 상위 캔들</b> <small>SMA20·50·200 · VWAP · HH/LL</small></span>
                            <span class="cql-mtf-badges">${pairHtml(m.vals.price, 0, true)}<button type="button" class="cql-zoom-btn" data-zoom-kind="mtf" data-zoom-key="candle" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-zoomable-cv" id="cql-mtf-cv-candle" data-zoom-kind="mtf" data-zoom-key="candle" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>② RSI (14)</b> <small>${m.rsiLatestDiv ? `${m.rsiLatestDiv.type === 'bull' ? '🟢상승다이버' : '🔴하락다이버'} (${Math.max(0, m.bars - 1 - m.rsiLatestDiv.i2)}봉전)` : '평균(9) · 70/30'}</small></span>
                            <span class="cql-mtf-badges">${pairHtml(m.vals.rsi, 1)}<button type="button" class="cql-zoom-btn" data-zoom-kind="mtf" data-zoom-key="rsi" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-zoomable-cv" id="cql-mtf-cv-rsi" data-zoom-kind="mtf" data-zoom-key="rsi" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>③ MACD (12,26,9)</b> <small>${m.macdLatestCross ? `${m.macdLatestCross.aboveZero ? '0선↑' : '0선↓'} ${m.macdLatestCross.type === 'gold' ? '🟢골든' : '🔴데드'} (${Math.max(0, m.bars - 1 - m.macdLatestCross.idx)}봉전)` : '4색·교차 커스텀'}</small></span>
                            <span class="cql-mtf-badges">${pairHtml(m.vals.macd, 2)}<button type="button" class="cql-zoom-btn" data-zoom-kind="mtf" data-zoom-key="macd" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-zoomable-cv" id="cql-mtf-cv-macd" data-zoom-kind="mtf" data-zoom-key="macd" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>④ RTI</b> <small>통계 범위 위치 · 80/20</small></span>
                            <span class="cql-mtf-badges">${pairHtml(m.vals.rti, 1)}<button type="button" class="cql-zoom-btn" data-zoom-kind="mtf" data-zoom-key="rti" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-zoomable-cv" id="cql-mtf-cv-rti" data-zoom-kind="mtf" data-zoom-key="rti" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>⑤ ASI</b> <small>수익률 Z-강도 · ±8</small></span>
                            <span class="cql-mtf-badges">${pairHtml(m.vals.asi, 2)}<button type="button" class="cql-zoom-btn" data-zoom-kind="mtf" data-zoom-key="asi" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-zoomable-cv" id="cql-mtf-cv-asi" data-zoom-kind="mtf" data-zoom-key="asi" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                    <div class="cql-mtf-card">
                        <div class="cql-mtf-card-hd">
                            <span><b>⑥ Range Osc</b> <small>중심 이탈도 · ±100</small></span>
                            <span class="cql-mtf-badges">${pairHtml(m.vals.rangeOsc, 1)}<button type="button" class="cql-zoom-btn" data-zoom-kind="mtf" data-zoom-key="ro" title="크게 확대해서 보기 (휠 줌·드래그·십자선)">🔍</button></span>
                        </div>
                        <canvas class="cql-mtf-canvas cql-zoomable-cv" id="cql-mtf-cv-ro" data-zoom-kind="mtf" data-zoom-key="ro" title="클릭하여 크게 확대 보기"></canvas>
                    </div>
                </div>
                <div class="cql-mtf-foot">
                    ※ <b>확정</b> = 마감된 직전 상위 봉 수치 · <b>진행</b> = 마감 전 변동 가능한 현재 상위 봉 수치 · 각 차트 또는 <b>🔍 버튼</b>을 클릭하면 전체 화면 확대(휠 줌·좌우 드래그·십자선 수치)로 자세히 볼 수 있습니다.
                </div>
            `)}
        `;

        // Bind header events
        const tfSel = host.querySelector('#cql-mtf-tf-sel');
        if (tfSel) tfSel.addEventListener('change', () => { state.mtfTf = tfSel.value; savePrefs(); recomputeMtfAsyncIfNeeded(); });
        const bSel = host.querySelector('#cql-mtf-bars-sel');
        if (bSel) bSel.addEventListener('change', () => { state.mtfBars = Number(bSel.value) || 90; savePrefs(); renderMtfMatrixPanel(); });
        const lSel = host.querySelector('#cql-mtf-layout-sel');
        if (lSel) lSel.addEventListener('change', () => { state.mtfLayout = lSel.value; savePrefs(); renderMtfMatrixPanel(); });
        const regChk = host.querySelector('#cql-mtf-reg');
        if (regChk) regChk.addEventListener('change', () => { state.mtfShowReg = regChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
        const emaChk = host.querySelector('#cql-mtf-ema89');
        if (emaChk) emaChk.addEventListener('change', () => { state.mtfShowEma89 = emaChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
        const macdColChk = host.querySelector('#cql-mtf-macdcol');
        if (macdColChk) macdColChk.addEventListener('change', () => { state.mtfMacdColor = macdColChk.checked; savePrefs(); if (state.mtf && !state.mtf.insufficient) paintMtfCanvases(state.mtf); });
        const rsiDivChk = host.querySelector('#cql-mtf-rsidiv');
        if (rsiDivChk) rsiDivChk.addEventListener('change', () => { state.mtfRsiDiv = rsiDivChk.checked; savePrefs(); if (state.mtf && !state.mtf.insufficient) paintMtfCanvases(state.mtf); });
        const mtfFoldBtn = host.querySelector('#cql-mtf-fold-btn');
        if (mtfFoldBtn) mtfFoldBtn.addEventListener('click', () => { state.mtfDrawerCollapsed = !state.mtfDrawerCollapsed; savePrefs(); renderMtfMatrixPanel(); });
        const closeBtn = host.querySelector('#cql-mtf-close-btn');
        if (closeBtn) closeBtn.addEventListener('click', () => {
            state.showMtf = false;
            const chk = document.getElementById('cs-chk-ql-mtf');
            const lbl = document.getElementById('cs-lbl-ql-mtf');
            if (chk) chk.checked = false;
            if (lbl) lbl.classList.remove('active');
            savePrefs();
            renderSummaryBar();
            renderMtfMatrixPanel();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
        });

        if (m && !m.insufficient && !state.mtfDrawerCollapsed) {
            host.querySelectorAll('[data-zoom-kind]').forEach((el) => {
                el.addEventListener('click', () => {
                    openMiniChartZoomModal(el.getAttribute('data-zoom-kind'), el.getAttribute('data-zoom-key'));
                });
            });
            requestAnimationFrame(() => paintMtfCanvases(m));
        }
    }

    // =========================================================================
    // 🔍 Interactive Mini-Chart Zoom, Pan & Crosshair Lightbox (All 8 Mini Panels)
    // =========================================================================
    function openMiniChartZoomModal(kind, initialKey) {
        const isMtf = (kind === 'mtf');
        const isCls = (kind === 'classic');
        const isTv = (kind === 'tv');
        const m = isMtf ? state.mtf : null;
        const t5 = (kind === 'top5') ? state.top5 : null;
        const cls = isCls ? state.classic : null;
        const tv = isTv ? state.cipher : null;
        if (isMtf && (!m || m.insufficient)) return;
        if (kind === 'top5' && !t5) return;
        if (isCls && !cls) return;
        if (isTv && !tv) return;

        const prevFocusEl = document.activeElement;
        closeAllModals();
        const candles = isMtf ? m.candles : state.candles;
        const total = candles.length;
        if (total < 10) return;

        const tabs = isMtf ? [
            { key: 'candle', label: '① 상위 캔들', desc: 'OHLC · SMA20/50/200 · VWAP · HH/HL/LH/LL' },
            { key: 'rsi', label: '② RSI (14)', desc: 'RSI(14) · 평균(9) · 70/50/30 기준선' },
            { key: 'macd', label: '③ MACD (12,26,9)', desc: '4색 히스토그램 · 골든/데드 교차 도트 · 동적 색상' },
            { key: 'rti', label: '④ RTI', desc: '통계 범위 위치(20) · 평균(9) · 80/20 기준선' },
            { key: 'asi', label: '⑤ ASI', desc: '수익률 Z-강도 · EMA(9) · ±8 기준선' },
            { key: 'ro', label: '⑥ Range Osc', desc: '20봉 중심 대비 2×ATR 이탈도 · ±100 기준선' },
        ] : (isCls ? [
            { key: 'stoch', label: '🌊 스토캐스틱 (14,3,3)', desc: '%K / %D · 80 과매수 데드 / 20 과매도 골든 교차 도트' },
            { key: 'adx', label: '💪 ADX · +DI / -DI (14)', desc: 'ADX 추세 강도 · +DI(상승) / -DI(하락) · 20/40 기준선' },
        ] : (isTv ? [
            { key: 'wt', label: '🌊 VuManChu Cipher B (WaveTrend + 자금흐름 구름)', desc: 'WT1/WT2 파형 · +60/-60 과매수·과매도 교차 도트 · 자금흐름(MFI) 구름' },
            { key: 'qqe', label: '🔵 Mihkel00 QQE MOD (회색 횡보 필터 + 모멘텀)', desc: 'RSI(6) 평활 모멘텀 · BB 횡보 필터(회색 구간) · 블루 매수 / 레드 매도' },
        ] : [
            { key: 'sqz', label: '🔥 스퀴즈 모멘텀', desc: 'BB(20,2) vs KC(20,1.5) 압축(⚫/🔴)→해제(⚪) · 4색 선형회귀' },
            { key: 'wvf', label: '😱 윌리엄스 Vix Fix', desc: '가격 기반 합성 공포 지수 · BB(20,2) 상단 · 50봉 85% 기준선' },
        ]));

        let activeKey = tabs.some((t) => t.key === initialKey) ? initialKey : tabs[0].key;
        const defaultWin = Math.min(total, Math.max(30, isMtf ? (Number(state.mtfBars) || 90) : (isCls ? (Number(state.clsOscBars) || 90) : (isTv ? Math.min(total, 150) : (Number(state.top5OscBars) || 90)))));
        let winSize = defaultWin;
        let endIdx = total; // exclusive
        let hoverIdx = total - 1;
        let hoverY = null;
        let isDragging = false;
        let dragStartX = 0;
        let dragStartEnd = total;

        const isBlindZoom = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const stockName = isBlindZoom ? '🙈 블라인드 종목' : ((state.stock && (state.stock.name || state.stock.code)) || '');
        const curTf = getTfMeta(state.timeframe);
        const effLbl = isMtf
            ? (m.effectiveTf === 'cur' ? curTf.label : (getAllowedMtfOptions(curTf.code).find((o) => o.value === m.effectiveTf)?.label || m.effectiveTf))
            : curTf.label;

        const overlay = document.createElement('div');
        overlay.id = 'cql-zoom-modal-overlay';
        overlay.className = 'cql-modal-overlay';
        overlay.innerHTML = `
            <div class="cql-modal cql-zoom-modal" role="dialog" aria-modal="true" aria-label="미니 차트 확대 보기" tabindex="-1">
                <div class="cql-modal-head cql-zoom-head">
                    <div>
                        <h3 id="cql-zoom-title">🔍 ${esc(stockName)} · ${esc(effLbl)}</h3>
                        <p id="cql-zoom-sub">마우스 휠로 확대/축소 · 좌우 드래그로 과거 이동 · 마우스 오버로 정확한 날짜·수치 확인 (←/→ 패널 전환)</p>
                    </div>
                    <div class="cql-zoom-ctrl-btns">
                        <button type="button" class="cql-fib-sel" id="cql-zoom-in" title="확대 (+)">➕ 확대</button>
                        <button type="button" class="cql-fib-sel" id="cql-zoom-out" title="축소 (-)">➖ 축소</button>
                        <button type="button" class="cql-fib-sel" id="cql-zoom-all" title="전체 기간 보기">🗺️ 전체(${total}봉)</button>
                        <button type="button" class="cql-fib-sel" id="cql-zoom-reset" title="기본 보기 복원">↺ 초기화</button>
                        <button type="button" class="cql-fib-calc-btn" id="cql-zoom-save" title="현재 확대 차트를 고화질 PNG 이미지로 저장">📸 PNG</button>
                        <button type="button" class="cql-close-btn" id="cql-zoom-close" aria-label="닫기">×</button>
                    </div>
                </div>
                <div class="cql-zoom-tabs" id="cql-zoom-tabs">
                    ${tabs.map((t) => `<button type="button" class="cql-zoom-tab ${t.key === activeKey ? 'active' : ''}" data-ztab="${esc(t.key)}">${esc(t.label)}</button>`).join('')}
                </div>
                <div class="cql-zoom-hud" id="cql-zoom-hud"></div>
                <div class="cql-zoom-canvas-wrap">
                    <canvas id="cql-zoom-canvas" class="cql-zoom-canvas"></canvas>
                </div>
                <div class="cql-zoom-foot">
                    <span id="cql-zoom-range-info">표시 구간</span>
                    <span>※ 휠: 확대/축소 · 드래그: 좌우 스크롤 · ←/→: 패널 전환 · ESC: 닫기</span>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        if (document.body) document.body.dataset.csModalOpen = '1';
        const zoomCloseBtn = overlay.querySelector('#cql-zoom-close');
        if (zoomCloseBtn && typeof zoomCloseBtn.focus === 'function') {
            zoomCloseBtn.focus();
        } else {
            const modalBox = overlay.querySelector('.cql-zoom-modal');
            if (modalBox && typeof modalBox.focus === 'function') modalBox.focus();
        }

        const cv = overlay.querySelector('#cql-zoom-canvas');
        const hudEl = overlay.querySelector('#cql-zoom-hud');
        const rangeInfoEl = overlay.querySelector('#cql-zoom-range-info');
        const titleEl = overlay.querySelector('#cql-zoom-title');

        const fmtTickTime = (t) => {
            if (t == null) return '';
            if (typeof t === 'number' && Number.isFinite(t)) {
                const ms = t > 1e12 ? t : t * 1000;
                const kst = new Date(ms + 9 * 3600 * 1000);
                const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
                const dd = String(kst.getUTCDate()).padStart(2, '0');
                const hh = String(kst.getUTCHours()).padStart(2, '0');
                const mi = String(kst.getUTCMinutes()).padStart(2, '0');
                return `${mm}/${dd} ${hh}:${mi}`;
            }
            const s = String(t);
            return s.length >= 10 ? s.slice(2, 10) : s;
        };

        const clampWindow = () => {
            winSize = Math.max(Math.min(20, total), Math.min(total, Math.round(winSize)));
            endIdx = Math.max(winSize, Math.min(total, Math.round(endIdx)));
            const start = endIdx - winSize;
            if (hoverIdx < start || hoverIdx >= endIdx) hoverIdx = endIdx - 1;
        };

        const updateHud = () => {
            const idx = Math.max(0, Math.min(total - 1, hoverIdx));
            const c = candles[idx];
            const dt = isBlindZoom ? `Bar #${idx + 1}` : formatCandleTime(c.time);
            const fNum = (v, d = 2) => (v == null || !Number.isFinite(v)) ? '-' : Number(v).toFixed(d);
            let html = `<span class="cql-zh-dt">📅 ${esc(dt)}</span>`;
            if (activeKey === 'candle' && m) {
                const sma20Txt = m.sma20[idx] != null ? fmtPx(m.sma20[idx], state.isOverseas) : (total < 20 ? `표본부족(${total}/20)` : '-');
                const sma50Txt = m.sma50[idx] != null ? fmtPx(m.sma50[idx], state.isOverseas) : (total < 50 ? `표본부족(${total}/50)` : `표본부족(${idx + 1}/50)`);
                const sma200Txt = m.sma200[idx] != null ? fmtPx(m.sma200[idx], state.isOverseas) : (total < 200 ? `표본부족(${total}/200)` : `표본부족(${idx + 1}/200)`);
                html += `<span>시가 <b>${esc(fmtPx(c.open, state.isOverseas))}</b></span>`
                    + `<span>고가 <b class="up">${esc(fmtPx(c.high, state.isOverseas))}</b></span>`
                    + `<span>저가 <b class="dn">${esc(fmtPx(c.low, state.isOverseas))}</b></span>`
                    + `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>SMA20 <b style="color:#38bdf8">${esc(sma20Txt)}</b></span>`
                    + `<span>SMA50 <b style="color:#f59e0b">${esc(sma50Txt)}</b></span>`
                    + `<span>SMA200 <b style="color:#a855f7">${esc(sma200Txt)}</b></span>`
                    + `<span>VWAP <b style="color:#ec4899">${esc(fmtPx(m.swingVwap[idx], state.isOverseas))}</b></span>`;
            } else if (activeKey === 'rsi' && m) {
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>RSI(14) <b style="color:#a78bfa">${fNum(m.rsi[idx], 1)}</b></span>`
                    + `<span>평균(9) <b style="color:#fbbf24">${fNum(m.rsiSig[idx], 1)}</b></span>`;
            } else if (activeKey === 'macd' && m) {
                const mv = m.macdLine[idx], sv = m.macdSig[idx], hv = m.macdHist[idx];
                const stateLbl = (mv != null && sv != null) ? (mv >= sv ? '🟢 상승 우위' : '🔴 하락 우위') : '-';
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>MACD <b>${fNum(mv, 2)}</b></span>`
                    + `<span>Signal <b style="color:#f59e0b">${fNum(sv, 2)}</b></span>`
                    + `<span>Hist <b>${fNum(hv, 2)}</b></span>`
                    + `<span>상태 <b>${stateLbl}</b></span>`;
            } else if (activeKey === 'rti' && m) {
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>RTI <b style="color:#38bdf8">${fNum(m.rti[idx], 1)}</b></span>`
                    + `<span>평균(9) <b style="color:#fbbf24">${fNum(m.rtiSig[idx], 1)}</b></span>`;
            } else if (activeKey === 'asi' && m) {
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>ASI <b style="color:#34d399">${fNum(m.asi[idx], 2)}</b></span>`
                    + `<span>EMA(9) <b style="color:#f59e0b">${fNum(m.asiSig[idx], 2)}</b></span>`;
            } else if (activeKey === 'ro' && m) {
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>Range Osc <b>${fNum(m.rangeOsc[idx], 1)}</b></span>`;
            } else if (activeKey === 'sqz' && t5) {
                const sv = t5.sqz.val[idx];
                const stCode = t5.sqz.state[idx];
                const stTxt = stCode === 1 ? '🔴 압축 ON (에너지 축적)' : (stCode === -1 ? '⚪ 압축 해제 (발산)' : '🔵 중립');
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>스퀴즈 <b>${stTxt}</b></span>`
                    + `<span>모멘텀 <b>${fNum(sv, 2)}</b></span>`;
            } else if (activeKey === 'wvf' && t5) {
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>WVF <b style="color:${t5.wvf.extreme[idx] ? '#4ade80' : '#cbd5e1'}">${fNum(t5.wvf.arr[idx], 2)} ${t5.wvf.extreme[idx] ? '(🟢 공포극단)' : '(평온)'}</b></span>`
                    + `<span>BB상단 <b style="color:#fbbf24">${fNum(t5.wvf.upperBB[idx], 2)}</b></span>`
                    + `<span>85%기준 <b style="color:#38bdf8">${fNum(t5.wvf.rangeHi[idx], 2)}</b></span>`;
            } else if (activeKey === 'stoch' && cls) {
                const kv = cls.stoch.k[idx], dv = cls.stoch.d[idx];
                const zone = kv != null ? (kv >= 80 ? '🔴 과매수' : (kv <= 20 ? '🟢 과매도' : '중립')) : '-';
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>%K <b style="color:#38bdf8">${fNum(kv, 1)}</b></span>`
                    + `<span>%D <b style="color:#f59e0b">${fNum(dv, 1)}</b></span>`
                    + `<span>구간 <b>${zone}</b></span>`;
            } else if (activeKey === 'adx' && cls) {
                const av = cls.adx.adx[idx], pv = cls.adx.pdi[idx], mv = cls.adx.mdi[idx];
                const st = av != null ? (av >= 40 ? '강추세' : (av >= 20 ? '안정 추세' : '횡보')) : '-';
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>ADX <b>${fNum(av, 1)} (${st})</b></span>`
                    + `<span>+DI <b style="color:#22c55e">${fNum(pv, 1)}</b></span>`
                    + `<span>-DI <b style="color:#ef4444">${fNum(mv, 1)}</b></span>`;
            } else if (activeKey === 'wt' && tv) {
                const w1 = tv.wt1[idx], w2 = tv.wt2[idx], mf = tv.mfCloud[idx] || 0;
                const zone = w1 != null ? (w1 >= 60 ? '🔴 과매수권' : (w1 <= -60 ? '🟢 과매도권' : '중립권')) : '-';
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>WT1 <b style="color:#38bdf8">${fNum(w1, 1)}</b></span>`
                    + `<span>WT2 <b style="color:#818cf8">${fNum(w2, 1)}</b></span>`
                    + `<span>자금흐름(MFI) <b style="color:${mf >= 0 ? '#34d399' : '#fb7185'}">${mf >= 0 ? '+' : ''}${fNum(mf, 1)}</b></span>`
                    + `<span>구간 <b>${zone}</b></span>`;
            } else if (activeKey === 'qqe' && tv) {
                const qv = tv.qqeZero[idx] || 0, qs = tv.qqeState[idx] || 0;
                const stTxt = qs > 0 ? '🔵 매수 모멘텀' : (qs < 0 ? '🔴 매도 모멘텀' : '⚪ 횡보(중립 필터)');
                html += `<span>종가 <b>${esc(fmtPx(c.close, state.isOverseas))}</b></span>`
                    + `<span>QQE MOD <b style="color:${qs > 0 ? '#38bdf8' : (qs < 0 ? '#f87171' : '#94a3b8')}">${qv >= 0 ? '+' : ''}${fNum(qv, 2)}</b></span>`
                    + `<span>임계밴드 <b style="color:#fbbf24">±${fNum(Math.abs(tv.bbUp[idx] || 0), 2)}</b></span>`
                    + `<span>상태 <b>${stTxt}</b></span>`;
            }
            hudEl.innerHTML = html;
        };

        const renderZoom = () => {
            clampWindow();
            const start = endIdx - winSize;
            const tabObj = tabs.find((t) => t.key === activeKey) || tabs[0];
            titleEl.textContent = `🔍 ${stockName} · ${effLbl} — ${tabObj.label}`;
            rangeInfoEl.textContent = isBlindZoom
                ? `표시 구간: Bar #${start + 1} ~ Bar #${endIdx} (${winSize} / ${total}봉 · 블라인드)`
                : `표시 구간: ${formatCandleTime(candles[start].time)} ~ ${formatCandleTime(candles[endIdx - 1].time)} (${winSize} / ${total}봉)`;
            updateHud();

            const isLight = document.body.classList.contains('light-theme');
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const rect = cv.getBoundingClientRect();
            const w = Math.max(300, Math.round(rect.width || 960));
            const h = Math.max(260, Math.round(rect.height || 460));
            cv.width = Math.round(w * dpr);
            cv.height = Math.round(h * dpr);
            const ctx = cv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const _isOledZ = !isLight && document.body && document.body.classList.contains('oled-black-theme');
            ctx.fillStyle = isLight ? '#f8fafc' : (_isOledZ ? '#000000' : '#0b1220');
            ctx.fillRect(0, 0, w, h);

            const padL = 14, padR = 72, padT = 18, padB = 30;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const toX = (idx) => padL + ((idx - start + 0.5) / winSize) * plotW;

            // X-axis vertical grid & date labels (6~8 ticks)
            const tickCnt = Math.min(8, Math.max(4, Math.floor(plotW / 120)));
            ctx.save();
            ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.10)';
            ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
            ctx.font = '600 10.5px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (let t = 0; t <= tickCnt; t++) {
                const idx = Math.min(endIdx - 1, Math.max(start, Math.round(start + (t / tickCnt) * (winSize - 1))));
                const tx = toX(idx);
                ctx.beginPath(); ctx.moveTo(tx, padT); ctx.lineTo(tx, h - padB); ctx.stroke();
                ctx.fillText(isBlindZoom ? `#${idx + 1}` : fmtTickTime(candles[idx].time), Math.max(padL + 28, Math.min(w - padR - 28, tx)), h - padB + 8);
            }
            ctx.restore();

            let yMin = 0, yMax = 100, isPriceAxis = false;
            const drawHGrid = (vals, fmtFn, colorMap) => {
                ctx.save();
                ctx.font = '600 10.5px ui-monospace, Pretendard, sans-serif';
                ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
                vals.forEach((v) => {
                    const py = padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                    if (py < padT - 4 || py > h - padB + 4) return;
                    const customC = colorMap && colorMap[v];
                    ctx.strokeStyle = customC || (isLight ? 'rgba(148,163,184,0.26)' : 'rgba(148,163,184,0.16)');
                    ctx.setLineDash(customC ? [5, 4] : []);
                    ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(w - padR, py); ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                    ctx.fillText(fmtFn(v), w - 6, py);
                });
                ctx.restore();
            };

            const drawCurve = (arr, col, lw, dashed = false) => {
                ctx.save();
                ctx.strokeStyle = col;
                ctx.lineWidth = lw;
                if (dashed) ctx.setLineDash([5, 4]);
                ctx.beginPath();
                let on = false;
                for (let i = start; i < endIdx; i++) {
                    const v = arr[i];
                    if (v == null || !Number.isFinite(v)) { on = false; continue; }
                    const x = toX(i), y = padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                    if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.restore();
            };

            if (activeKey === 'candle' && m) {
                isPriceAxis = true;
                let lo = Infinity, hi = -Infinity;
                for (let i = start; i < endIdx; i++) {
                    const c = candles[i];
                    if (c.low < lo) lo = c.low;
                    if (c.high > hi) hi = c.high;
                    [m.sma20[i], m.sma50[i], m.sma200[i], m.swingVwap[i]].forEach((v) => {
                        if (v != null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
                    });
                }
                const sp = Math.max(1e-6, hi - lo);
                yMin = lo - sp * 0.06; yMax = hi + sp * 0.06;
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                const gridVals = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => yMax - f * (yMax - yMin));
                drawHGrid(gridVals, (v) => fmtAxisPrice(v, state.isOverseas));

                const _zPol = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                    ? window.DajavataWorkspaceUX.getCandleColors()
                    : { up: '#ef4444', down: '#3b82f6' };
                const bw = Math.max(2, Math.min(14, (plotW / winSize) * 0.68));
                for (let i = start; i < endIdx; i++) {
                    const c = candles[i];
                    const x = toX(i);
                    const up = c.close >= c.open;
                    const col = up ? _zPol.up : _zPol.down;
                    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2;
                    ctx.beginPath(); ctx.moveTo(x, toY(c.high)); ctx.lineTo(x, toY(c.low)); ctx.stroke();
                    const yO = toY(c.open), yC = toY(c.close);
                    ctx.fillRect(x - bw / 2, Math.min(yO, yC), bw, Math.max(1.5, Math.abs(yC - yO)));
                }
                drawCurve(m.sma20, '#38bdf8', 1.6);
                drawCurve(m.sma50, '#f59e0b', 1.6);
                drawCurve(m.sma200, '#a855f7', 1.8);
                drawCurve(m.swingVwap, '#ec4899', 1.5, true);

                ctx.save();
                ctx.font = '800 10.5px Pretendard, sans-serif';
                ctx.textAlign = 'center';
                m.swingLabels.forEach((sl) => {
                    if (sl.idx < start || sl.idx >= endIdx) return;
                    const sx = toX(sl.idx);
                    const isHi = sl.kind === 'high' || sl.isHigh === true;
                    const sy = isHi ? Math.max(padT + 10, toY(sl.price) - 10) : Math.min(h - padB - 10, toY(sl.price) + 12);
                    ctx.fillStyle = (sl.tag === 'HH' || sl.tag === 'HL') ? '#10b981' : '#f87171';
                    ctx.fillText(sl.tag, sx, sy);
                });
                ctx.restore();
            } else if ((activeKey === 'rsi' || activeKey === 'rti' || activeKey === 'asi') && m) {
                const cfg = activeKey === 'rsi'
                    ? { main: m.rsi, sig: m.rsiSig, lo: 0, hi: 100, refs: [70, 50, 30], cm: { 70: 'rgba(239,68,68,0.55)', 50: 'rgba(148,163,184,0.45)', 30: 'rgba(16,185,129,0.55)' }, col: '#a78bfa', scol: '#fbbf24' }
                    : (activeKey === 'rti'
                        ? { main: m.rti, sig: m.rtiSig, lo: 0, hi: 100, refs: [80, 50, 20], cm: { 80: 'rgba(239,68,68,0.55)', 50: 'rgba(148,163,184,0.45)', 20: 'rgba(16,185,129,0.55)' }, col: '#38bdf8', scol: '#fbbf24' }
                        : { main: m.asi, sig: m.asiSig, lo: -14, hi: 14, refs: [8, 0, -8], cm: { 8: 'rgba(239,68,68,0.55)', 0: 'rgba(148,163,184,0.45)', '-8': 'rgba(16,185,129,0.55)' }, col: '#34d399', scol: '#f59e0b' });
                yMin = cfg.lo; yMax = cfg.hi;
                drawHGrid(cfg.refs, (v) => String(v), cfg.cm);
                drawCurve(cfg.sig, cfg.scol, 1.45);
                drawCurve(cfg.main, cfg.col, 2.0);
                if (activeKey === 'rsi' && state.mtfRsiDiv && Array.isArray(m.rsiDivs)) {
                    const toYR = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(padL, padT, plotW, plotH);
                    ctx.clip();
                    m.rsiDivs.forEach((dv) => {
                        if (dv.i2 < start || dv.i1 >= endIdx) return;
                        const x1 = toX(dv.i1), y1 = toYR(dv.r1), x2 = toX(dv.i2), y2 = toYR(dv.r2);
                        const col = dv.type === 'bull' ? '#22c55e' : '#ef4444';
                        ctx.strokeStyle = col; ctx.lineWidth = 2.0;
                        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
                        [[x1, y1], [x2, y2]].forEach(([px, py]) => {
                            ctx.beginPath(); ctx.arc(px, py, 3.8, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
                        });
                        ctx.font = '800 10px Pretendard, sans-serif'; ctx.fillStyle = col; ctx.textAlign = 'center';
                        ctx.fillText(dv.type === 'bull' ? 'Bull Div' : 'Bear Div', x2, dv.type === 'bull' ? Math.min(h - padB - 10, y2 + 13) : Math.max(padT + 10, y2 - 11));
                    });
                    ctx.restore();
                }
            } else if (activeKey === 'macd' && m) {
                let maxAbs = 1e-6;
                for (let i = start; i < endIdx; i++) {
                    [m.macdLine[i], m.macdSig[i], m.macdHist[i]].forEach((v) => { if (v != null && Math.abs(v) > maxAbs) maxAbs = Math.abs(v); });
                }
                yMin = -maxAbs * 1.12; yMax = maxAbs * 1.12;
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                const y0 = toY(0);
                drawHGrid([maxAbs * 0.7, 0, -maxAbs * 0.7], (v) => Math.abs(v) >= 100 ? Math.round(v).toString() : v.toFixed(1), { 0: 'rgba(148,163,184,0.55)' });

                const bw = Math.max(2, Math.min(12, (plotW / winSize) * 0.65));
                for (let i = start; i < endIdx; i++) {
                    const hv = m.macdHist[i]; if (hv == null) continue;
                    const prevH = i > 0 ? (m.macdHist[i - 1] ?? 0) : 0;
                    let col = hv >= 0 ? (hv >= prevH ? '#10b981' : 'rgba(16,185,129,0.42)') : (hv <= prevH ? '#ef4444' : 'rgba(239,68,68,0.42)');
                    const x = toX(i), y = toY(hv);
                    ctx.fillStyle = col;
                    ctx.fillRect(x - bw / 2, Math.min(y0, y), bw, Math.max(1.2, Math.abs(y - y0)));
                }
                if (state.mtfMacdColor) {
                    drawCurve(m.macdSig, isLight ? '#d97706' : '#f59e0b', 1.5);
                    ctx.save(); ctx.lineWidth = 2.1;
                    for (let i = start + 1; i < endIdx; i++) {
                        const p0 = m.macdLine[i - 1], p1 = m.macdLine[i], s1 = m.macdSig[i];
                        if (p0 == null || p1 == null) continue;
                        ctx.strokeStyle = (s1 != null ? p1 >= s1 : p1 >= 0) ? (isLight ? '#059669' : '#22c55e') : (isLight ? '#dc2626' : '#ef4444');
                        ctx.beginPath(); ctx.moveTo(toX(i - 1), toY(p0)); ctx.lineTo(toX(i), toY(p1)); ctx.stroke();
                    }
                    (m.macdCrosses || []).forEach((cr) => {
                        if (cr.idx < start || cr.idx >= endIdx) return;
                        ctx.beginPath(); ctx.arc(toX(cr.idx), toY(cr.val), 4.6, 0, Math.PI * 2);
                        ctx.fillStyle = cr.type === 'gold' ? '#22c55e' : '#ef4444';
                        ctx.fill();
                        ctx.lineWidth = 1.4; ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a'; ctx.stroke();
                    });
                    ctx.restore();
                } else {
                    drawCurve(m.macdLine, '#38bdf8', 1.9);
                    drawCurve(m.macdSig, '#f97316', 1.5);
                }
            } else if (activeKey === 'ro' && m) {
                let maxAbs = 115;
                for (let i = start; i < endIdx; i++) if (m.rangeOsc[i] != null && Math.abs(m.rangeOsc[i]) > maxAbs) maxAbs = Math.abs(m.rangeOsc[i]);
                yMin = -maxAbs * 1.05; yMax = maxAbs * 1.05;
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                drawHGrid([100, 0, -100], (v) => String(v), { 100: 'rgba(239,68,68,0.55)', 0: 'rgba(148,163,184,0.45)', '-100': 'rgba(16,185,129,0.55)' });
                ctx.save(); ctx.lineWidth = 2.1;
                for (let i = start + 1; i < endIdx; i++) {
                    const p0 = m.rangeOsc[i - 1], p1 = m.rangeOsc[i];
                    if (p0 == null || p1 == null) continue;
                    ctx.strokeStyle = p1 > 100 ? '#f87171' : (p1 < -100 ? '#fbbf24' : (p1 >= 0 ? '#10b981' : '#ef4444'));
                    ctx.beginPath(); ctx.moveTo(toX(i - 1), toY(p0)); ctx.lineTo(toX(i), toY(p1)); ctx.stroke();
                }
                ctx.restore();
            } else if (activeKey === 'sqz' && t5) {
                const vals = t5.sqz.val, sts = t5.sqz.state;
                let maxAbs = 1e-6;
                for (let i = start; i < endIdx; i++) if (vals[i] != null && Math.abs(vals[i]) > maxAbs) maxAbs = Math.abs(vals[i]);
                yMin = -maxAbs * 1.15; yMax = maxAbs * 1.15;
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                const y0 = toY(0);
                drawHGrid([maxAbs * 0.7, 0, -maxAbs * 0.7], (v) => Math.abs(v) >= 100 ? Math.round(v).toString() : v.toFixed(1), { 0: 'rgba(148,163,184,0.55)' });
                const bw = Math.max(2.5, Math.min(13, (plotW / winSize) * 0.68));
                for (let i = start; i < endIdx; i++) {
                    const v = vals[i];
                    if (v != null) {
                        const prev = i > 0 ? (vals[i - 1] ?? 0) : 0;
                        const col = v >= 0 ? (v >= prev ? '#22c55e' : 'rgba(34,197,94,0.42)') : (v <= prev ? '#ef4444' : 'rgba(239,68,68,0.42)');
                        const x = toX(i), y = toY(v);
                        ctx.fillStyle = col;
                        ctx.fillRect(x - bw / 2, Math.min(y0, y), bw, Math.max(1.5, Math.abs(y - y0)));
                    }
                    ctx.beginPath();
                    ctx.arc(toX(i), y0, Math.max(2.6, Math.min(4.2, bw * 0.42)), 0, Math.PI * 2);
                    ctx.fillStyle = sts[i] === 1 ? (isLight ? '#0f172a' : '#f43f5e') : (sts[i] === -1 ? (isLight ? '#94a3b8' : '#cbd5e1') : '#38bdf8');
                    ctx.fill();
                }
            } else if (activeKey === 'wvf' && t5) {
                const arr = t5.wvf.arr, uBB = t5.wvf.upperBB, rHi = t5.wvf.rangeHi, ext = t5.wvf.extreme;
                let maxV = 4;
                for (let i = start; i < endIdx; i++) {
                    if (arr[i] != null && arr[i] > maxV) maxV = arr[i];
                    if (uBB[i] != null && uBB[i] > maxV) maxV = uBB[i];
                    if (rHi[i] != null && rHi[i] > maxV) maxV = rHi[i];
                }
                yMin = 0; yMax = maxV * 1.12;
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                const y0 = toY(0);
                drawHGrid([maxV * 0.25, maxV * 0.5, maxV * 0.75, maxV], (v) => v.toFixed(1));
                const bw = Math.max(2.5, Math.min(13, (plotW / winSize) * 0.68));
                for (let i = start; i < endIdx; i++) {
                    const v = arr[i]; if (v == null) continue;
                    ctx.fillStyle = ext[i] ? '#22c55e' : (isLight ? '#94a3b8' : 'rgba(148,163,184,0.48)');
                    const y = toY(v);
                    ctx.fillRect(toX(i) - bw / 2, y, bw, Math.max(1.5, y0 - y));
                }
                drawCurve(uBB, isLight ? '#d97706' : '#fbbf24', 1.65, true);
                drawCurve(rHi, isLight ? '#0284c7' : '#38bdf8', 1.65, true);
            } else if (activeKey === 'stoch' && cls) {
                yMin = 0; yMax = 100;
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                ctx.fillStyle = isLight ? 'rgba(239,68,68,0.06)' : 'rgba(239,68,68,0.08)';
                ctx.fillRect(padL, toY(100), plotW, toY(80) - toY(100));
                ctx.fillStyle = isLight ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.08)';
                ctx.fillRect(padL, toY(20), plotW, toY(0) - toY(20));
                drawHGrid([80, 50, 20], (v) => String(v), { 80: 'rgba(239,68,68,0.55)', 50: 'rgba(148,163,184,0.4)', 20: 'rgba(16,185,129,0.55)' });
                drawCurve(cls.stoch.d, '#f59e0b', 1.5);
                drawCurve(cls.stoch.k, '#38bdf8', 2.0);
                ctx.save();
                (cls.stoch.crosses || []).forEach((cr) => {
                    if (cr.idx < start || cr.idx >= endIdx) return;
                    ctx.beginPath(); ctx.arc(toX(cr.idx), toY(cr.val), 4.6, 0, Math.PI * 2);
                    ctx.fillStyle = cr.type === 'gold' ? '#22c55e' : '#ef4444'; ctx.fill();
                    ctx.lineWidth = 1.4; ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a'; ctx.stroke();
                });
                ctx.restore();
            } else if (activeKey === 'adx' && cls) {
                let maxV = 50;
                for (let i = start; i < endIdx; i++) {
                    [cls.adx.adx[i], cls.adx.pdi[i], cls.adx.mdi[i]].forEach((v) => { if (v != null && v > maxV) maxV = v; });
                }
                yMin = 0; yMax = Math.min(100, maxV * 1.1);
                drawHGrid([40, 20], (v) => String(v), { 40: 'rgba(239,68,68,0.55)', 20: 'rgba(245,158,11,0.55)' });
                drawCurve(cls.adx.pdi, isLight ? '#059669' : '#22c55e', 1.7);
                drawCurve(cls.adx.mdi, isLight ? '#dc2626' : '#ef4444', 1.7);
                drawCurve(cls.adx.adx, isLight ? '#0f172a' : '#f8fafc', 2.2);
            } else if (activeKey === 'wt' && tv) {
                yMin = -95; yMax = 95;
                drawHGrid([-60, -40, 0, 40, 60], (v) => String(v), {
                    60: 'rgba(239,68,68,0.45)',
                    '-60': 'rgba(16,185,129,0.45)',
                    0: isLight ? 'rgba(100,116,139,0.5)' : 'rgba(148,163,184,0.4)'
                });
                const toY = (v) => padT + (1 - (Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * plotH;
                const y0 = toY(0);
                const bw = Math.max(2, Math.min(14, (plotW / winSize) * 0.85));
                for (let i = start; i < endIdx; i++) {
                    const mf = (tv.mfCloud[i] || 0) * 3.0;
                    const x = toX(i), yM = toY(mf);
                    ctx.fillStyle = mf >= 0 ? 'rgba(16,185,129,0.26)' : 'rgba(244,63,94,0.26)';
                    ctx.fillRect(x - bw / 2, Math.min(y0, yM), bw, Math.abs(yM - y0));
                }
                const drawWtCurve = (arr, col, lw) => {
                    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
                    let st = false;
                    for (let i = start; i < endIdx; i++) {
                        const v = arr[i]; if (v == null) { st = false; continue; }
                        const x = toX(i), y = toY(v);
                        if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
                    }
                    ctx.stroke(); ctx.restore();
                };
                drawWtCurve(tv.wt1, isLight ? '#0284c7' : '#38bdf8', 2.2);
                drawWtCurve(tv.wt2, isLight ? '#1e3a8a' : '#818cf8', 1.6);
                (tv.allEntrySignals || tv.signals || []).forEach((s) => {
                    if (s.idx < start || s.idx >= endIdx) return;
                    const x = toX(s.idx), y = toY(s.wt);
                    ctx.save();
                    ctx.fillStyle = s.dir > 0 ? '#10b981' : '#ef4444';
                    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.stroke();
                    ctx.restore();
                });
            } else if (activeKey === 'qqe' && tv) {
                let maxAbs = 18;
                for (let i = start; i < endIdx; i++) {
                    maxAbs = Math.max(maxAbs, Math.abs(tv.qqeZero[i] || 0), Math.abs(tv.bbUp[i] || 0), Math.abs(tv.bbLo[i] || 0));
                }
                yMin = -maxAbs * 1.12; yMax = maxAbs * 1.12;
                drawHGrid([-Math.round(maxAbs), 0, Math.round(maxAbs)], (v) => String(v), {
                    0: isLight ? 'rgba(100,116,139,0.5)' : 'rgba(148,163,184,0.4)'
                });
                const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;
                const y0 = toY(0);
                const bw = Math.max(2, Math.min(12, (plotW / winSize) * 0.72));
                for (let i = start; i < endIdx; i++) {
                    const v = tv.qqeZero[i] || 0;
                    const qst = tv.qqeState[i] || 0;
                    const x = toX(i), y = toY(v);
                    ctx.fillStyle = qst > 0
                        ? (isLight ? '#0284c7' : '#38bdf8')
                        : (qst < 0 ? (isLight ? '#e11d48' : '#fb7185') : (isLight ? 'rgba(148,163,184,0.55)' : 'rgba(148,163,184,0.34)'));
                    ctx.fillRect(x - bw / 2, Math.min(y0, y), bw, Math.max(1.2, Math.abs(y - y0)));
                }
                [tv.bbUp, tv.bbLo].forEach((band) => {
                    ctx.save(); ctx.strokeStyle = isLight ? 'rgba(217,119,6,0.72)' : 'rgba(251,191,36,0.62)';
                    ctx.lineWidth = 1.4; ctx.setLineDash([5, 3]); ctx.beginPath();
                    for (let i = start; i < endIdx; i++) {
                        const x = toX(i), y = toY(band[i] || 0);
                        if (i === start) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    }
                    ctx.stroke(); ctx.restore();
                });
            }

            // Live Crosshair overlay
            if (hoverIdx >= start && hoverIdx < endIdx) {
                const hx = toX(hoverIdx);
                ctx.save();
                ctx.strokeStyle = isLight ? 'rgba(2,132,199,0.55)' : 'rgba(56,189,248,0.55)';
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 3]);
                ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, h - padB); ctx.stroke();
                if (hoverY != null && hoverY >= padT && hoverY <= h - padB) {
                    ctx.beginPath(); ctx.moveTo(padL, hoverY); ctx.lineTo(w - padR, hoverY); ctx.stroke();
                    const yVal = yMin + (1 - (hoverY - padT) / plotH) * (yMax - yMin);
                    const yTxt = isPriceAxis ? fmtAxisPrice(yVal, state.isOverseas) : yVal.toFixed(1);
                    ctx.setLineDash([]);
                    ctx.fillStyle = '#0284c7';
                    ctx.fillRect(w - padR + 2, hoverY - 9, padR - 4, 18);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '700 10px ui-monospace, Pretendard, sans-serif';
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText(yTxt, w - padR / 2, hoverY);
                }
                ctx.restore();
            }
        };

        const zoomBy = (factor, anchorRatio = 0.75) => {
            const oldWin = winSize;
            const newWin = Math.max(Math.min(20, total), Math.min(total, Math.round(oldWin * factor)));
            const oldStart = endIdx - oldWin;
            const anchorBar = oldStart + anchorRatio * oldWin;
            winSize = newWin;
            endIdx = Math.round(anchorBar + (1 - anchorRatio) * newWin);
            renderZoom();
        };

        overlay.querySelectorAll('[data-ztab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeKey = btn.getAttribute('data-ztab');
                overlay.querySelectorAll('[data-ztab]').forEach((b) => b.classList.toggle('active', b === btn));
                renderZoom();
            });
        });
        overlay.querySelector('#cql-zoom-in').addEventListener('click', () => zoomBy(0.7));
        overlay.querySelector('#cql-zoom-out').addEventListener('click', () => zoomBy(1.4));
        overlay.querySelector('#cql-zoom-all').addEventListener('click', () => { winSize = total; endIdx = total; renderZoom(); });
        overlay.querySelector('#cql-zoom-reset').addEventListener('click', () => { winSize = defaultWin; endIdx = total; hoverIdx = total - 1; renderZoom(); });
        overlay.querySelector('#cql-zoom-save').addEventListener('click', () => {
            try {
                const isLight = document.body.classList.contains('light-theme');
                const out = document.createElement('canvas');
                const scale = Math.max(1, cv.width / Math.max(1, cv.clientWidth || 900));
                const padTop = Math.round(64 * scale);
                out.width = cv.width;
                out.height = cv.height + padTop;
                const octx = out.getContext('2d');
                const _isOledSave = !isLight && document.body && document.body.classList.contains('oled-black-theme');
                octx.fillStyle = isLight ? '#ffffff' : (_isOledSave ? '#000000' : '#0f172a');
                octx.fillRect(0, 0, out.width, out.height);
                octx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
                octx.font = `800 ${Math.round(14 * scale)}px Pretendard, sans-serif`;
                octx.fillText(titleEl.textContent || 'DAJAVATA Chart', Math.round(14 * scale), Math.round(22 * scale));
                octx.fillStyle = isLight ? '#475569' : '#94a3b8';
                octx.font = `600 ${Math.round(11 * scale)}px Pretendard, sans-serif`;
                const hudPlain = (hudEl.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
                octx.fillText(hudPlain, Math.round(14 * scale), Math.round(44 * scale), Math.max(120, out.width - Math.round(32 * scale)));
                octx.drawImage(cv, 0, padTop);
                const a = document.createElement('a');
                // [v241 V12] Mask hidden stock code in saved zoom modal PNG filename during Blind Replay
                const safeName = `${isBlindZoom ? 'BLIND' : ((state.stock && state.stock.code) || stockName || 'chart')}_${activeKey}`.replace(/[^\w가-힣-]/g, '');
                a.download = `dajavata_${safeName}.png`;
                a.href = out.toDataURL('image/png');
                a.click();
            } catch (err) {}
        });
        overlay.querySelector('#cql-zoom-close').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });

        cv.addEventListener('wheel', (e) => {
            e.preventDefault();
            const rect = cv.getBoundingClientRect();
            const ratio = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left - 14) / Math.max(1, rect.width - 86)));
            zoomBy(e.deltaY < 0 ? 0.8 : 1.25, ratio);
        }, { passive: false });

        cv.addEventListener('mousedown', (e) => {
            isDragging = true;
            dragStartX = e.clientX;
            dragStartEnd = endIdx;
            cv.style.cursor = 'grabbing';
        });
        const onMouseMove = (e) => {
            const rect = cv.getBoundingClientRect();
            const plotW = Math.max(1, rect.width - 86);
            if (isDragging) {
                const dx = e.clientX - dragStartX;
                const barsDelta = Math.round((-dx / plotW) * winSize);
                endIdx = dragStartEnd + barsDelta;
                renderZoom();
                return;
            }
            const relX = e.clientX - rect.left - 14;
            const relY = e.clientY - rect.top;
            if (relX >= 0 && relX <= plotW) {
                const start = endIdx - winSize;
                hoverIdx = Math.max(start, Math.min(endIdx - 1, start + Math.floor((relX / plotW) * winSize)));
                hoverY = relY;
                renderZoom();
            }
        };
        const onMouseUp = () => {
            if (isDragging) { isDragging = false; cv.style.cursor = 'crosshair'; }
        };
        cv.addEventListener('mousemove', onMouseMove);
        cv.addEventListener('mouseleave', () => { if (!isDragging) { hoverY = null; renderZoom(); } });
        window.addEventListener('mouseup', onMouseUp);

        // Touch drag pan support for mobile/tablet
        let touchStartX = null, touchStartEnd = total;
        cv.addEventListener('touchstart', (e) => {
            if (e.touches.length === 1) { touchStartX = e.touches[0].clientX; touchStartEnd = endIdx; }
        }, { passive: true });
        cv.addEventListener('touchmove', (e) => {
            if (touchStartX != null && e.touches.length === 1) {
                const rect = cv.getBoundingClientRect();
                const dx = e.touches[0].clientX - touchStartX;
                endIdx = touchStartEnd + Math.round((-dx / Math.max(1, rect.width - 86)) * winSize);
                renderZoom();
            }
        }, { passive: true });
        cv.addEventListener('touchend', () => { touchStartX = null; });

        const onZoomResize = () => { if (document.getElementById('cql-zoom-modal-overlay')) renderZoom(); };
        window.addEventListener('resize', onZoomResize);

        const onZoomKeydownCapture = (e) => {
            if (!document.getElementById('cql-zoom-modal-overlay')) return;
            // Stop background scanner hotkeys while zoom modal is open
            if (e.key === 'Tab') {
                const focusables = Array.from(overlay.querySelectorAll(
                    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                )).filter((el) => el.offsetParent !== null);
                if (focusables.length > 0) {
                    const first = focusables[0];
                    const last = focusables[focusables.length - 1];
                    if (e.shiftKey) {
                        if (document.activeElement === first || !overlay.contains(document.activeElement)) {
                            e.preventDefault();
                            last.focus();
                        }
                    } else {
                        if (document.activeElement === last || !overlay.contains(document.activeElement)) {
                            e.preventDefault();
                            first.focus();
                        }
                    }
                }
                e.stopPropagation();
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeAllModals();
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                const curI = tabs.findIndex((t) => t.key === activeKey);
                const nextI = (curI + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                activeKey = tabs[nextI].key;
                overlay.querySelectorAll('[data-ztab]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-ztab') === activeKey));
                renderZoom();
            } else if (e.key === '+' || e.key === '=') {
                e.preventDefault();
                e.stopPropagation();
                zoomBy(0.75);
            } else if (e.key === '-') {
                e.preventDefault();
                e.stopPropagation();
                zoomBy(1.3);
            } else if (!e.ctrlKey && !e.metaKey) {
                // Prevent scanner single-key hotkeys (j/k/l/?/etc.) from leaking to background
                e.stopPropagation();
            }
        };
        window.addEventListener('keydown', onZoomKeydownCapture, true);

        activeZoomCleanup = () => {
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('resize', onZoomResize);
            window.removeEventListener('keydown', onZoomKeydownCapture, true);
            if (overlay && overlay.parentNode) overlay.remove();
            if (document.body && !document.querySelector('.cql-modal-overlay, .dajavata-modal-overlay.active')) {
                delete document.body.dataset.csModalOpen;
            }
            if (prevFocusEl && prevFocusEl.isConnected && typeof prevFocusEl.focus === 'function') {
                try { prevFocusEl.focus(); } catch (err) {}
            }
        };
        activeZoomRedraw = renderZoom;
        requestAnimationFrame(renderZoom);
    }

    function paintMtfCanvases(m) {
        const isLight = document.body.classList.contains('light-theme');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const total = m.candles.length;
        const win = Math.min(total, Math.max(20, Number(state.mtfBars) || 90));
        const start = total - win;

        const prepCanvas = (id) => {
            const cv = document.getElementById(id);
            if (!cv) return null;
            const rect = cv.getBoundingClientRect();
            const w = Math.max(220, Math.round(rect.width || 320));
            const h = Math.max(115, Math.round(rect.height || 132));
            cv.width = Math.round(w * dpr);
            cv.height = Math.round(h * dpr);
            const ctx = cv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            return { ctx, w, h };
        };

        const padL = 8, padR = 54, padT = 10, padB = 22;

        // 1) Panel 1: HTF Candles + SMA(20/50/200) + Swing Anchored VWAP + HH/HL/LH/LL
        const p1 = prepCanvas('cql-mtf-cv-candle');
        if (p1) {
            const { ctx, w, h } = p1;
            let lo = Infinity, hi = -Infinity;
            for (let i = start; i < total; i++) {
                const c = m.candles[i];
                if (c.low < lo) lo = c.low;
                if (c.high > hi) hi = c.high;
                [m.sma20[i], m.sma50[i], m.sma200[i], m.swingVwap[i]].forEach((v) => {
                    if (v != null && Number.isFinite(v)) {
                        if (v < lo) lo = v;
                        if (v > hi) hi = v;
                    }
                });
            }
            const span = Math.max(1e-6, hi - lo);
            lo -= span * 0.06; hi += span * 0.06;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
            const toY = (val) => padT + (1 - (val - lo) / (hi - lo)) * plotH;

            // Grid lines + right axis labels
            ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.14)';
            ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
            ctx.font = '600 8.5px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            [0.12, 0.5, 0.88].forEach((f) => {
                const pv = hi - f * (hi - lo);
                const py = toY(pv);
                ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(w - padR, py); ctx.stroke();
                const shortPx = (Math.abs(pv) > 0 && Math.abs(pv) < 10) ? fmtAxisPrice(pv, state.isOverseas) : (state.isOverseas ? pv.toFixed(1) : fmtMiniCompactNum(pv, false));
                ctx.fillText(shortPx, w - padR + 4, py);
            });

            // Candlesticks ([v241 V15 / E09] Respect KR vs Global candle polarity)
            const _mtfPol = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                ? window.DajavataWorkspaceUX.getCandleColors()
                : { up: '#ef4444', down: '#3b82f6' };
            const cw = Math.max(1.5, Math.min(7, (plotW / win) * 0.66));
            for (let i = start; i < total; i++) {
                const c = m.candles[i];
                const x = toX(i);
                const isUp = c.close >= c.open;
                const col = isUp ? _mtfPol.up : _mtfPol.down;
                ctx.strokeStyle = col;
                ctx.fillStyle = col;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, toY(c.high));
                ctx.lineTo(x, toY(c.low));
                ctx.stroke();
                const yO = toY(c.open), yC = toY(c.close);
                const top = Math.min(yO, yC);
                const bh = Math.max(1.2, Math.abs(yC - yO));
                ctx.fillRect(x - cw / 2, top, cw, bh);
            }

            // SMA 20 / 50 / 200 & Swing Anchored VWAP
            const drawArr = (arr, col, lw, dash) => {
                ctx.save();
                ctx.strokeStyle = col;
                ctx.lineWidth = lw;
                if (dash) ctx.setLineDash(dash);
                ctx.beginPath();
                let on = false;
                for (let i = start; i < total; i++) {
                    const v = arr[i];
                    if (v == null || !Number.isFinite(v)) { on = false; continue; }
                    const x = toX(i), y = toY(v);
                    if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.restore();
            };
            drawArr(m.sma20, '#38bdf8', 1.15);
            drawArr(m.sma50, '#f59e0b', 1.15);
            drawArr(m.sma200, '#a855f7', 1.15);
            drawArr(m.swingVwap, '#ec4899', 1.3, [3, 2]);

            // HH / HL / LH / LL micro labels (latest 6 visible)
            const visSwings = (m.swingLabels || []).filter((s) => s.idx >= start && s.idx < total).slice(-6);
            ctx.font = '800 8.5px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'center';
            visSwings.forEach((s) => {
                const x = toX(s.idx);
                const y = toY(s.price);
                const isBull = s.tag === 'HH' || s.tag === 'HL';
                ctx.fillStyle = isBull ? (isLight ? '#047857' : '#34d399') : (isLight ? '#dc2626' : '#f87171');
                ctx.textBaseline = s.kind === 'high' ? 'bottom' : 'top';
                ctx.fillText(s.tag, x, s.kind === 'high' ? Math.max(10, y - 2) : Math.min(h - padB - 4, y + 2));
            });

            const lastBar = m.candles[total - 1];
            drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, m.candles, start, total, isLight,
                lastBar ? {
                    y: toY(lastBar.close),
                    text: state.isOverseas ? lastBar.close.toFixed(1) : fmtMiniCompactNum(lastBar.close, false),
                    bg: lastBar.close >= lastBar.open ? _mtfPol.up : _mtfPol.down,
                    fg: '#ffffff'
                } : null);
        }

        // Generic line + signal oscillator painter (RSI, RTI, ASI)
        const paintOsc = (id, mainArr, sigArr, cfg) => {
            const p = prepCanvas(id);
            if (!p) return;
            const { ctx, w, h } = p;
            let lo = cfg.min, hi = cfg.max;
            for (let i = start; i < total; i++) {
                [mainArr[i], sigArr ? sigArr[i] : null].forEach((v) => {
                    if (v != null && Number.isFinite(v)) {
                        if (v < lo) lo = v;
                        if (v > hi) hi = v;
                    }
                });
            }
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
            const toY = (val) => padT + (1 - (val - lo) / Math.max(1e-6, hi - lo)) * plotH;

            // Band shading between upper & lower
            if (cfg.hiRef != null && cfg.loRef != null) {
                const yHi = toY(cfg.hiRef), yLo = toY(cfg.loRef);
                ctx.fillStyle = isLight ? 'rgba(56, 189, 248, 0.06)' : 'rgba(56, 189, 248, 0.07)';
                ctx.fillRect(padL, yHi, plotW, Math.max(1, yLo - yHi));
            }
            // Reference lines
            ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            (cfg.refs || []).forEach((rv) => {
                const y = toY(rv.v);
                ctx.save();
                ctx.strokeStyle = rv.col;
                ctx.lineWidth = rv.mid ? 1 : 0.9;
                ctx.setLineDash(rv.mid ? [2, 3] : [4, 3]);
                ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
                ctx.restore();
                ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                ctx.fillText(String(rv.v), w - padR + 5, y);
            });

            // Signal line
            if (sigArr) {
                ctx.save();
                ctx.strokeStyle = isLight ? '#d97706' : '#fbbf24';
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                let on = false;
                for (let i = start; i < total; i++) {
                    const v = sigArr[i];
                    if (v == null) { on = false; continue; }
                    if (!on) { ctx.moveTo(toX(i), toY(v)); on = true; } else ctx.lineTo(toX(i), toY(v));
                }
                ctx.stroke();
                ctx.restore();
            }

            // Main line
            ctx.save();
            ctx.strokeStyle = cfg.mainCol;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            let on = false;
            for (let i = start; i < total; i++) {
                const v = mainArr[i];
                if (v == null) { on = false; continue; }
                if (!on) { ctx.moveTo(toX(i), toY(v)); on = true; } else ctx.lineTo(toX(i), toY(v));
            }
            ctx.stroke();
            ctx.restore();

            const lv = mainArr[total - 1];
            drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, m.candles, start, total, isLight,
                lv != null && Number.isFinite(lv) ? {
                    y: toY(lv),
                    text: Math.abs(lv) >= 100 ? Math.round(lv).toString() : lv.toFixed(1),
                    bg: cfg.mainCol,
                    fg: '#0b1220'
                } : null);
        };

        paintOsc('cql-mtf-cv-rsi', m.rsi, m.rsiSig, {
            min: 10, max: 90, hiRef: 70, loRef: 30, mainCol: '#a855f7',
            refs: [{ v: 70, col: 'rgba(239,68,68,0.55)' }, { v: 50, col: 'rgba(148,163,184,0.4)', mid: true }, { v: 30, col: 'rgba(16,185,129,0.55)' }],
        });
        if (state.mtfRsiDiv && Array.isArray(m.rsiDivs) && m.rsiDivs.length) {
            const cvRsi = document.getElementById('cql-mtf-cv-rsi');
            if (cvRsi) {
                const ctxR = cvRsi.getContext('2d');
                const rw = cvRsi.width / dpr, rh = cvRsi.height / dpr;
                const pW = rw - padL - padR, pH = rh - padT - padB;
                let rsiLo = 10, rsiHi = 90;
                for (let k = start; k < total; k++) {
                    const rv = m.rsi && m.rsi[k];
                    if (rv != null && Number.isFinite(rv)) {
                        if (rv < rsiLo) rsiLo = rv;
                        if (rv > rsiHi) rsiHi = rv;
                    }
                }
                const rsiSpan = Math.max(1e-6, rsiHi - rsiLo);
                const toXR = (idx) => padL + ((idx - start + 0.5) / win) * pW;
                const toYR = (val) => padT + (1 - (Math.max(rsiLo, Math.min(rsiHi, val)) - rsiLo) / rsiSpan) * pH;
                ctxR.save();
                ctxR.beginPath();
                ctxR.rect(padL, padT, pW, pH);
                ctxR.clip();
                m.rsiDivs.forEach((dv) => {
                    if (dv.i2 < start || dv.i1 >= total) return;
                    const x1 = toXR(dv.i1), y1 = toYR(dv.r1), x2 = toXR(dv.i2), y2 = toYR(dv.r2);
                    const col = dv.type === 'bull' ? '#22c55e' : '#ef4444';
                    ctxR.strokeStyle = col; ctxR.lineWidth = 1.6;
                    ctxR.beginPath(); ctxR.moveTo(x1, y1); ctxR.lineTo(x2, y2); ctxR.stroke();
                    ctxR.fillStyle = col;
                    ctxR.beginPath(); ctxR.arc(x2, y2, 2.8, 0, Math.PI * 2); ctxR.fill();
                });
                ctxR.restore();
            }
        }
        paintOsc('cql-mtf-cv-rti', m.rti, m.rtiSig, {
            min: 0, max: 100, hiRef: 80, loRef: 20, mainCol: '#38bdf8',
            refs: [{ v: 80, col: 'rgba(239,68,68,0.55)' }, { v: 50, col: 'rgba(148,163,184,0.4)', mid: true }, { v: 20, col: 'rgba(16,185,129,0.55)' }],
        });
        paintOsc('cql-mtf-cv-asi', m.asi, m.asiSig, {
            min: -10, max: 10, hiRef: 8, loRef: -8, mainCol: '#10b981',
            refs: [{ v: 8, col: 'rgba(239,68,68,0.55)' }, { v: 0, col: 'rgba(148,163,184,0.45)', mid: true }, { v: -8, col: 'rgba(16,185,129,0.55)' }],
        });

        // 3) Panel 3: MACD (12,26,9) + 4-Color Histogram
        const p3 = prepCanvas('cql-mtf-cv-macd');
        if (p3) {
            const { ctx, w, h } = p3;
            let maxAbs = 1e-6;
            for (let i = start; i < total; i++) {
                [m.macdLine[i], m.macdSig[i], m.macdHist[i]].forEach((v) => {
                    if (v != null && Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
                });
            }
            const lo = -maxAbs * 1.12, hi = maxAbs * 1.12;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
            const toY = (val) => padT + (1 - (val - lo) / (hi - lo)) * plotH;
            const y0 = toY(0);

            ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            [maxAbs, 0, -maxAbs].forEach((tv) => {
                const ty = toY(tv);
                ctx.save();
                ctx.strokeStyle = tv === 0
                    ? (isLight ? 'rgba(100,116,139,0.45)' : 'rgba(148,163,184,0.35)')
                    : (isLight ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.12)');
                if (tv !== 0) ctx.setLineDash([3, 3]);
                ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(w - padR, ty); ctx.stroke();
                ctx.restore();
                ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                ctx.fillText(tv === 0 ? '0' : fmtMiniCompactNum(tv, true), w - padR + 5, ty);
            });

            const bw = Math.max(1.5, Math.min(6, (plotW / win) * 0.65));
            for (let i = start; i < total; i++) {
                const hv = m.macdHist[i];
                if (hv == null) continue;
                const prevH = i > 0 ? (m.macdHist[i - 1] ?? 0) : 0;
                // 4-color momentum histogram
                let col = '#10b981';
                if (hv >= 0) col = hv >= prevH ? '#10b981' : 'rgba(16, 185, 129, 0.42)';
                else col = hv <= prevH ? '#ef4444' : 'rgba(239, 68, 68, 0.42)';
                const x = toX(i), y = toY(hv);
                ctx.fillStyle = col;
                ctx.fillRect(x - bw / 2, Math.min(y0, y), bw, Math.max(1, Math.abs(y - y0)));
            }

            const drawLine = (arr, col, lw) => {
                ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
                let on = false;
                for (let i = start; i < total; i++) {
                    const v = arr[i]; if (v == null) { on = false; continue; }
                    if (!on) { ctx.moveTo(toX(i), toY(v)); on = true; } else ctx.lineTo(toX(i), toY(v));
                }
                ctx.stroke(); ctx.restore();
            };
            if (state.mtfMacdColor) {
                // Custom MACD (ChrisMoody): Dynamic green/red MACD line + orange signal + Golden/Dead cross dots
                drawLine(m.macdSig, isLight ? '#d97706' : '#f59e0b', 1.15);
                ctx.save();
                ctx.lineWidth = 1.65;
                for (let i = start + 1; i < total; i++) {
                    const p0 = m.macdLine[i - 1], p1 = m.macdLine[i], s1 = m.macdSig[i];
                    if (p0 == null || p1 == null) continue;
                    const bull = s1 != null ? (p1 >= s1) : (p1 >= 0);
                    ctx.strokeStyle = bull ? (isLight ? '#059669' : '#22c55e') : (isLight ? '#dc2626' : '#ef4444');
                    ctx.beginPath();
                    ctx.moveTo(toX(i - 1), toY(p0));
                    ctx.lineTo(toX(i), toY(p1));
                    ctx.stroke();
                }
                if (Array.isArray(m.macdCrosses)) {
                    m.macdCrosses.forEach((cr) => {
                        if (cr.idx < start || cr.idx >= total) return;
                        const cx = toX(cr.idx);
                        const cy = toY(cr.val);
                        ctx.beginPath();
                        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
                        ctx.fillStyle = cr.type === 'gold' ? '#22c55e' : '#ef4444';
                        ctx.fill();
                        ctx.lineWidth = 1.1;
                        ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a';
                        ctx.stroke();
                    });
                }
                ctx.restore();
            } else {
                drawLine(m.macdLine, '#38bdf8', 1.4);
                drawLine(m.macdSig, '#f97316', 1.2);
            }
            const lm = m.macdLine[total - 1];
            drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, m.candles, start, total, isLight,
                lm != null && Number.isFinite(lm) ? {
                    y: toY(lm),
                    text: fmtMiniCompactNum(lm, true),
                    bg: lm >= 0 ? '#10b981' : '#ef4444',
                    fg: '#ffffff'
                } : null);
        }

        // 6) Panel 6: Range Oscillator (+100 / 0 / -100 with regime color coding)
        const p6 = prepCanvas('cql-mtf-cv-ro');
        if (p6) {
            const { ctx, w, h } = p6;
            let maxAbs = 115;
            for (let i = start; i < total; i++) {
                const v = m.rangeOsc[i];
                if (v != null && Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
            }
            const lo = -maxAbs * 1.05, hi = maxAbs * 1.05;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const toX = (idx) => padL + ((idx - start + 0.5) / win) * plotW;
            const toY = (val) => padT + (1 - (val - lo) / (hi - lo)) * plotH;

            ctx.font = '600 9px ui-monospace, Pretendard, sans-serif';
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            [{ v: 100, c: 'rgba(239,68,68,0.55)' }, { v: 0, c: 'rgba(148,163,184,0.45)' }, { v: -100, c: 'rgba(16,185,129,0.55)' }].forEach((r) => {
                const y = toY(r.v);
                ctx.save(); ctx.strokeStyle = r.c; ctx.setLineDash([4, 3]);
                ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
                ctx.restore();
                ctx.fillStyle = isLight ? '#64748b' : '#94a3b8';
                ctx.fillText(String(r.v), w - padR + 5, y);
            });

            ctx.lineWidth = 1.75;
            for (let i = start + 1; i < total; i++) {
                const v0 = m.rangeOsc[i - 1], v1 = m.rangeOsc[i];
                if (v0 == null || v1 == null) continue;
                let col = v1 >= 0 ? '#10b981' : '#ef4444';
                if (v1 > 100) col = '#38bdf8';
                else if (v1 < -100) col = '#f59e0b';
                ctx.strokeStyle = col;
                ctx.beginPath();
                ctx.moveTo(toX(i - 1), toY(v0));
                ctx.lineTo(toX(i), toY(v1));
                ctx.stroke();
            }

            const lro = m.rangeOsc[total - 1];
            drawMiniAxesAndPill(ctx, w, h, padL, padR, padT, padB, m.candles, start, total, isLight,
                lro != null && Number.isFinite(lro) ? {
                    y: toY(lro),
                    text: lro.toFixed(1),
                    bg: lro >= 0 ? '#10b981' : '#ef4444',
                    fg: '#ffffff'
                } : null);
        }
    }

    function drawKlcOnCanvas(ctx, timeScale, series, W, H, rightX, klc) {
        const isLight = document.body.classList.contains('light-theme');
        const safeX = (t, fallback) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : fallback;
        };
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        const zoneLeft = Math.max(48, rightX - Math.min(460, Math.round((rightX - 48) * 0.56)));
        const zoneRight = rightX - 4;

        // 1) Nearest 4 Current Confluence Zones (Red Res / Emerald Sup / Amber Testing)
        (klc.zones || []).forEach((z) => {
            const yHi = safeY(z.hi);
            const yLo = safeY(z.lo);
            if (yHi == null || yLo == null) return;
            const top = Math.min(yHi, yLo);
            const h = Math.max(8, Math.abs(yLo - yHi));
            if (top > H + 12 || top + h < -12) return;

            const rgb = z.role === 'test'
                ? '245, 158, 11'
                : (z.role === 'res' ? '239, 68, 68' : '16, 185, 129');
            const fg = z.role === 'test'
                ? (isLight ? '#b45309' : '#fcd34d')
                : (z.role === 'res' ? (isLight ? '#dc2626' : '#fca5a5') : (isLight ? '#047857' : '#6ee7b7'));
            const scoreNorm = Math.max(0, Math.min(1, (z.score - 36) / 54));
            const fillAlpha = (isLight ? 0.10 : 0.12) + scoreNorm * 0.14;
            const strokeAlpha = 0.48 + scoreNorm * 0.36;

            ctx.save();
            ctx.fillStyle = `rgba(${rgb}, ${fillAlpha.toFixed(3)})`;
            ctx.fillRect(zoneLeft, top, Math.max(30, zoneRight - zoneLeft), h);
            ctx.strokeStyle = `rgba(${rgb}, ${strokeAlpha.toFixed(2)})`;
            ctx.lineWidth = z.count >= 3 ? 1.45 : 1.05;
            ctx.strokeRect(zoneLeft, top, Math.max(30, zoneRight - zoneLeft), h);

            const roleTxt = z.role === 'test' ? '테스트' : (z.role === 'res' ? '저항' : '지지');
            const srcStr = z.labels.slice(0, W >= 620 ? 3 : 2).join(', ') + (z.labels.length > (W >= 620 ? 3 : 2) ? '…' : '');
            const tagTxt = `${z.count}× ${roleTxt} (${srcStr}) · ${z.score}점`;
            ctx.font = '700 10px Pretendard, sans-serif';
            ctx.fillStyle = fg;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const ly = Math.max(12, Math.min(H - 12, top + h / 2));
            ctx.fillText(tagTxt, zoneRight - 6, ly);
            ctx.restore();
        });

        const sel = klc.selected;
        if (!sel) return;

        // 2) Past & Active Trade Plans (Entry / SL or BE / TP1 / TP2(Snap) / TP3 + Outcome Badge)
        const drawKlcPlan = (tr, isActive) => {
            const x1 = Math.max(46, safeX(tr.entryTime, zoneLeft));
            const x2 = isActive ? (zoneRight - 4) : Math.max(x1 + 16, safeX(tr.exitTime, x1 + 42));
            if (x2 < 46 || x1 > rightX) return;
            const yEn = safeY(tr.entry);
            const ySl = safeY(tr.curSL);
            const yT1 = safeY(tr.tp1);
            const yT2 = safeY(tr.tp2);
            const yT3 = safeY(tr.tp3);
            if (yEn == null || ySl == null || yT1 == null || yT2 == null || yT3 == null) return;

            ctx.save();
            ctx.globalAlpha = isActive ? 0.96 : 0.34;
            // Risk & Reward shading
            ctx.fillStyle = 'rgba(239, 68, 68, 0.11)';
            ctx.fillRect(x1, Math.min(yEn, ySl), Math.max(8, x2 - x1), Math.abs(ySl - yEn));
            ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
            ctx.fillRect(x1, Math.min(yEn, yT3), Math.max(8, x2 - x1), Math.abs(yT3 - yEn));

            const hLine = (y, col, dash, lw) => {
                if (y < 6 || y > H - 6) return;
                ctx.strokeStyle = col;
                ctx.lineWidth = lw;
                ctx.setLineDash(dash);
                ctx.beginPath();
                ctx.moveTo(x1, y);
                ctx.lineTo(x2, y);
                ctx.stroke();
                ctx.setLineDash([]);
            };
            hLine(yEn, isLight ? '#334155' : '#e2e8f0', [4, 3], isActive ? 1.35 : 1.0);
            hLine(ySl, tr.t1Hit ? '#06b6d4' : '#ef4444', [], isActive ? 1.75 : 1.05);
            hLine(yT1, '#10b981', [5, 3], isActive ? 1.35 : 0.95);
            hLine(yT2, tr.snappedTp2 ? '#f59e0b' : '#10b981', [4, 3], isActive ? 1.45 : 0.95);
            hLine(yT3, '#059669', [], isActive ? 1.65 : 1.0);
            ctx.restore();

            if (isActive) {
                const lx = Math.min(zoneRight - 84, Math.max(x1 + 74, (x1 + x2) / 2));
                drawPill(ctx, `진입 ${fmtPx(tr.entry, state.isOverseas)}`, lx, yEn, 'rgba(30,41,59,0.94)', '#94a3b8', '#f8fafc');
                drawPill(ctx, `${tr.t1Hit ? 'BE 본절' : 'SL 손절'} ${fmtPx(tr.curSL, state.isOverseas)}`, lx, ySl,
                    tr.t1Hit ? 'rgba(8,145,178,0.94)' : 'rgba(127,29,29,0.94)', tr.t1Hit ? '#22d3ee' : '#f87171', '#ffffff');
                drawPill(ctx, `${tr.t1Hit ? '✓ TP1' : 'TP1'} ${fmtPx(tr.tp1, state.isOverseas)} (${tr.r1}R)`, lx, yT1, 'rgba(6,78,59,0.92)', '#34d399', '#a7f3d0');
                drawPill(ctx, `${tr.t2Hit ? '✓ ' : ''}${tr.snappedTp2 ? 'TP2(Snap)' : 'TP2'} ${fmtPx(tr.tp2, state.isOverseas)} (${tr.r2}R)`, lx, yT2,
                    tr.snappedTp2 ? 'rgba(180,83,9,0.94)' : 'rgba(6,95,70,0.94)', tr.snappedTp2 ? '#fbbf24' : '#10b981', '#ffffff');
                drawPill(ctx, `TP3 ${fmtPx(tr.tp3, state.isOverseas)} (${tr.r3}R)`, lx, yT3, 'rgba(4,120,87,0.95)', '#10b981', '#ecfdf5');
            } else if (tr.outcomeLabel) {
                const yOut = safeY(tr.exitPrice) ?? yEn;
                const isWin = tr.realizedR > 0;
                drawPill(ctx, tr.outcomeLabel, Math.min(zoneRight - 40, x2), Math.max(14, Math.min(H - 14, yOut)),
                    isWin ? 'rgba(6,95,70,0.88)' : 'rgba(153,27,27,0.88)', isWin ? '#34d399' : '#f87171', '#ffffff');
            }
        };

        (sel.closedTrades || []).slice(-2).forEach((tr) => drawKlcPlan(tr, false));
        if (sel.activeTrade) drawKlcPlan(sel.activeTrade, true);

        // 3) Candle-Close Reaction Signal Pills (Buy/Sell Hold & Breakout)
        (sel.signals || []).forEach((sg) => {
            const x = timeScale.timeToCoordinate(sg.time);
            const y = series.priceToCoordinate(sg.dir === 'long' ? sg.low : sg.high);
            if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
            const isLong = sg.dir === 'long';
            const lbl = sg.alertOnly
                ? `⚠ 저항${sg.kind === 'Hold' ? '반락' : '이탈'} (${sg.count}×)`
                : `${isLong ? '▲' : '▼'} ${sg.kind} (${sg.count}×)`;
            const bg = isLong
                ? 'rgba(5, 150, 105, 0.94)'
                : (sg.alertOnly ? 'rgba(217, 119, 6, 0.94)' : 'rgba(220, 38, 38, 0.94)');
            const br = isLong ? '#6ee7b7' : (sg.alertOnly ? '#fde68a' : '#fca5a5');
            const _klcS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            const yPos = Math.max(14, Math.min(H - 14, isLong ? (y + 18 * _klcS) : (y - 18 * _klcS)));
            drawPill(ctx, lbl, x, yPos, bg, br, '#ffffff');
        });

        // 4) Right-Top Compact 4-Profile & Confluence Table (auto-hidden < 560px; shifts below AutoFib dash if both ON)
        if (state.klcShowTable && W >= 560) {
            const tr = sel.activeTrade;
            const sigTxt = tr
                ? `${tr.dir === 'long' ? 'Long' : 'Short'} ${tr.kind} (${tr.count}×)`
                : '대기 중 (Flat Waiting)';
            const supTxt = klc.nearestSup
                ? `${klc.nearestSup.count}× · ${klc.nearestSup.score}점 · ${fmtPx(klc.nearestSup.mid, state.isOverseas)}`
                : '없음';
            const resTxt = klc.nearestRes
                ? `${klc.nearestRes.count}× · ${klc.nearestRes.score}점 · ${fmtPx(klc.nearestRes.mid, state.isOverseas)}`
                : '없음';
            const profHdr = klc.isAuto ? `Auto → ${sel.profileLabel}` : sel.profileLabel;

            const bw = 256, pad = 10, rh = 18;
            const infoRows = [
                ['활성 프로필', profHdr, isLight ? '#0369a1' : '#38bdf8'],
                ['현재 시그널', sigTxt, tr ? (tr.dir === 'long' ? (isLight ? '#047857' : '#34d399') : (isLight ? '#dc2626' : '#f87171')) : '#94a3b8'],
                ['근접 지지', supTxt, isLight ? '#047857' : '#34d399'],
                ['근접 저항', resTxt, isLight ? '#dc2626' : '#f87171'],
            ];
            const statRows = klc.stats || [];
            const bh = pad * 2 + 22 + infoRows.length * rh + 14 + statRows.length * 17;
            const bx = Math.max(48, rightX - bw - 10);
            const by = (state.showAutoFib && state.fibShowDash) ? 176 : 12;
            if (by + bh > H - 8) return;

            ctx.save();
            ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.93)' : 'rgba(15, 23, 42, 0.91)';
            ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.58)' : 'rgba(56, 189, 248, 0.36)';
            ctx.lineWidth = 1;
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeRect(bx, by, bw, bh);

            ctx.font = '800 11px Pretendard, sans-serif';
            ctx.fillStyle = isLight ? '#0369a1' : '#38bdf8';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText('🎯 키레벨 합류 · 4대 프로필 표', bx + pad, by + pad + 6);

            infoRows.forEach(([k, v, col], idx) => {
                const ry = by + pad + 26 + idx * rh;
                ctx.font = '600 10px Pretendard, sans-serif';
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.textAlign = 'left';
                ctx.fillText(k, bx + pad, ry);
                ctx.font = '700 10px Pretendard, sans-serif';
                ctx.fillStyle = col;
                ctx.textAlign = 'right';
                ctx.fillText(String(v).slice(0, 26), bx + bw - pad, ry);
            });

            const sepY = by + pad + 26 + infoRows.length * rh + 2;
            ctx.strokeStyle = isLight ? 'rgba(148,163,184,0.35)' : 'rgba(148,163,184,0.22)';
            ctx.beginPath();
            ctx.moveTo(bx + pad, sepY);
            ctx.lineTo(bx + bw - pad, sepY);
            ctx.stroke();

            statRows.forEach((st, idx) => {
                const ry = sepY + 12 + idx * 17;
                const isSel = st.key === klc.selectedKey;
                ctx.font = isSel ? '800 10px ui-monospace, Pretendard, sans-serif' : '600 9.5px ui-monospace, Pretendard, sans-serif';
                ctx.fillStyle = isSel ? (isLight ? '#0369a1' : '#38bdf8') : (isLight ? '#475569' : '#94a3b8');
                ctx.textAlign = 'left';
                ctx.fillText(`${isSel ? '▶ ' : '  '}${st.label}`, bx + pad, ry);
                ctx.textAlign = 'right';
                const rSign = st.avgR > 0 ? '+' : '';
                ctx.fillStyle = st.tradesCount === 0
                    ? '#94a3b8'
                    : (st.avgR >= 0 ? (isLight ? '#047857' : '#34d399') : (isLight ? '#dc2626' : '#f87171'));
                ctx.fillText(`${st.tradesCount}회 · 승률 ${st.winRate}% · ${rSign}${st.avgR}R`, bx + bw - pad, ry);
            });
            ctx.restore();
        }
    }

    function drawSmcOnCanvas(ctx, timeScale, series, W, H, rightX, smc) {
        const isLight = document.body.classList.contains('light-theme');
        const safeX = (t, fallback) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : fallback;
        };
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        // 1) Premium / Equilibrium (50%) / Discount Zone (subtle right-side shading, Y-invert agnostic)
        if (state.smcShowPd && smc.pd) {
            const yHi = safeY(smc.pd.hi);
            const yEq = safeY(smc.pd.eq);
            const yLo = safeY(smc.pd.lo);
            if (yHi != null && yEq != null && yLo != null && Math.abs(yLo - yHi) > 8) {
                const isInvertedY = yHi > yLo;
                const pdW = Math.min(250, Math.max(110, Math.round((rightX - 46) * 0.28)));
                const pdLeft = Math.max(46, rightX - pdW - 4);
                const pdRight = rightX - 4;

                ctx.save();
                // Premium half (between high and equilibrium — handles both normal & Y-inverted scale)
                const premTop = Math.max(4, Math.min(yHi, yEq));
                const premBot = Math.min(H - 4, Math.max(yHi, yEq));
                if (premBot > premTop + 2) {
                    ctx.fillStyle = isLight ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.09)';
                    ctx.fillRect(pdLeft, premTop, pdRight - pdLeft, premBot - premTop);
                    ctx.font = '700 9.5px Pretendard, sans-serif';
                    ctx.fillStyle = isLight ? '#dc2626' : '#fca5a5';
                    ctx.textAlign = 'right';
                    ctx.textBaseline = isInvertedY ? 'bottom' : 'top';
                    ctx.fillText('Premium (고평가 50%↑)', pdRight - 5, isInvertedY ? (premBot - 4) : (premTop + 4));
                }

                // Discount half (between equilibrium and low — handles both normal & Y-inverted scale)
                const discTop = Math.max(4, Math.min(yEq, yLo));
                const discBot = Math.min(H - 4, Math.max(yEq, yLo));
                if (discBot > discTop + 2) {
                    ctx.fillStyle = isLight ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.09)';
                    ctx.fillRect(pdLeft, discTop, pdRight - pdLeft, discBot - discTop);
                    ctx.font = '700 9.5px Pretendard, sans-serif';
                    ctx.fillStyle = isLight ? '#059669' : '#6ee7b7';
                    ctx.textAlign = 'right';
                    ctx.textBaseline = isInvertedY ? 'top' : 'bottom';
                    ctx.fillText('Discount (할인 50%↓)', pdRight - 5, isInvertedY ? (discTop + 4) : (discBot - 4));
                }

                // 50% Equilibrium dashed midline
                if (yEq > 6 && yEq < H - 6) {
                    ctx.strokeStyle = isLight ? 'rgba(100, 116, 139, 0.72)' : 'rgba(148, 163, 184, 0.65)';
                    ctx.lineWidth = 1.1;
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.moveTo(pdLeft, yEq);
                    ctx.lineTo(pdRight, yEq);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.font = '700 9.5px Pretendard, sans-serif';
                    ctx.fillStyle = isLight ? '#475569' : '#cbd5e1';
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'bottom';
                    ctx.fillText(`50% EQ ${fmtPx(smc.pd.eq, state.isOverseas)}`, pdRight - 5, yEq - 2);
                }
                ctx.restore();
            }
        }

        // 2) Previous Day / Week / Month High & Low Reference Lines (with label anti-overlap)
        if (state.smcShowHtf && smc.htf) {
            const htfLines = [];
            if (smc.htf.prevMonth) {
                htfLines.push({ lbl: 'PMH', px: smc.htf.prevMonth.hi, col: isLight ? '#7c3aed' : '#c084fc' });
                htfLines.push({ lbl: 'PML', px: smc.htf.prevMonth.lo, col: isLight ? '#7c3aed' : '#c084fc' });
            }
            if (smc.htf.prevWeek) {
                htfLines.push({ lbl: 'PWH', px: smc.htf.prevWeek.hi, col: isLight ? '#0284c7' : '#38bdf8' });
                htfLines.push({ lbl: 'PWL', px: smc.htf.prevWeek.lo, col: isLight ? '#0284c7' : '#38bdf8' });
            }
            if (smc.htf.prevDay) {
                htfLines.push({ lbl: 'PDH', px: smc.htf.prevDay.hi, col: isLight ? '#d97706' : '#fbbf24' });
                htfLines.push({ lbl: 'PDL', px: smc.htf.prevDay.lo, col: isLight ? '#d97706' : '#fbbf24' });
            }
            const usedYs = [];
            const lineLeft = Math.max(46, rightX - Math.min(200, Math.round((rightX - 46) * 0.24)));
            htfLines.forEach((hl) => {
                const y = safeY(hl.px);
                if (y == null || y < 10 || y > H - 10) return;
                ctx.save();
                ctx.strokeStyle = hl.col;
                ctx.globalAlpha = isLight ? 0.58 : 0.50;
                ctx.lineWidth = 1;
                ctx.setLineDash([2, 4]);
                ctx.beginPath();
                ctx.moveTo(lineLeft, y);
                ctx.lineTo(rightX - 4, y);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.globalAlpha = 0.92;

                // Anti-overlap shift for micro text
                let ty = y - 2;
                if (usedYs.some((uy) => Math.abs(uy - ty) < 12)) {
                    ty = y + 11;
                }
                usedYs.push(ty);
                ctx.font = '700 9.5px ui-monospace, Pretendard, sans-serif';
                ctx.fillStyle = hl.col;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`${hl.lbl} ${fmtPx(hl.px, state.isOverseas)}`, lineLeft + 2, Math.max(12, Math.min(H - 4, ty)));
                ctx.restore();
            });
        }

        // 3) BOS & CHoCH Horizontal Structural Break Lines
        if (state.smcShowStruct && Array.isArray(smc.breaks)) {
            smc.breaks.forEach((b) => {
                const rawX1 = timeScale.timeToCoordinate(b.fromTime);
                const rawX2 = timeScale.timeToCoordinate(b.toTime);
                const y = safeY(b.price);
                if (y == null || y < 8 || y > H - 8) return;
                if (rawX1 == null && rawX2 == null) return;
                const x1 = rawX1 == null ? 46 : Math.max(46, Math.min(rightX, rawX1));
                const x2 = rawX2 == null ? rightX - 6 : Math.max(46, Math.min(rightX - 4, rawX2));
                if (x2 - x1 < 8) return;

                const isBull = b.dir === 'bull';
                const isChoch = b.type === 'CHoCH';
                const lineCol = isChoch
                    ? (isBull ? (isLight ? '#0284c7' : '#22d3ee') : (isLight ? '#d97706' : '#fbbf24'))
                    : (isBull ? (isLight ? '#059669' : '#10b981') : (isLight ? '#dc2626' : '#ef4444'));

                ctx.save();
                ctx.strokeStyle = lineCol;
                ctx.lineWidth = isChoch ? 1.65 : 1.2;
                ctx.setLineDash(isChoch ? [] : [5, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, y);
                ctx.lineTo(x2, y);
                ctx.stroke();
                ctx.setLineDash([]);

                const midX = (x1 + x2) / 2;
                const lblY = isBull ? Math.max(12, y - 9) : Math.min(H - 12, y + 9);
                const bg = isChoch
                    ? (isBull ? 'rgba(8, 145, 178, 0.92)' : 'rgba(217, 119, 6, 0.92)')
                    : (isBull ? 'rgba(6, 95, 70, 0.90)' : 'rgba(153, 27, 27, 0.90)');
                drawPill(ctx, b.type, midX, lblY, bg, lineCol, '#ffffff');
                ctx.restore();
            });
        }

        // 4) Strong/Weak High·Low & Equal Highs/Lows (EQH/EQL) Liquidity Structure
        if (state.smcShowLiq) {
            const drawSwLine = (lv, isStrong) => {
                if (!lv) return;
                const y = safeY(lv.price);
                if (y == null || y < 10 || y > H - 10) return;
                const xStart = Math.max(46, Math.min(rightX - 60, safeX(lv.time, Math.max(46, rightX * 0.45))));
                const isHigh = lv.kind.includes('High');
                const col = isStrong
                    ? (isHigh ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#059669' : '#34d399'))
                    : (isLight ? '#64748b' : '#94a3b8');

                ctx.save();
                ctx.strokeStyle = col;
                ctx.lineWidth = isStrong ? 1.35 : 1.05;
                ctx.setLineDash(isStrong ? [6, 3] : [3, 3]);
                ctx.beginPath();
                ctx.moveTo(xStart, y);
                ctx.lineTo(rightX - 6, y);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();

                const _smcS = isSeriesYInverted(series, state.candles) ? -1 : 1;
                const pillY = Math.max(14, Math.min(H - 14, isHigh ? (y - 10 * _smcS) : (y + 10 * _smcS)));
                const pillX = Math.max(88, rightX - 66);
                const bg = isStrong
                    ? (isHigh ? 'rgba(127, 29, 29, 0.92)' : 'rgba(6, 78, 59, 0.92)')
                    : 'rgba(30, 41, 59, 0.88)';
                drawPill(ctx, lv.kind, pillX, pillY, bg, col, '#f8fafc');
            };
            drawSwLine(smc.strongLevel, true);
            drawSwLine(smc.weakLevel, false);

            // EQH / EQL Dotted Liquidity Pools
            (smc.eqLevels || []).forEach((eq) => {
                const rawX1 = timeScale.timeToCoordinate(eq.fromTime);
                const rawX2 = timeScale.timeToCoordinate(eq.toTime);
                const y = safeY(eq.price);
                if (y == null || y < 10 || y > H - 10) return;
                if (rawX1 == null && rawX2 == null) return;
                const x1 = rawX1 == null ? 46 : Math.max(46, Math.min(rightX, rawX1));
                const x2 = rawX2 == null ? rightX - 6 : Math.max(46, Math.min(rightX - 4, rawX2));
                if (x2 - x1 < 6) return;

                const isEqh = eq.kind === 'EQH';
                const col = isEqh ? '#f97316' : '#06b6d4';
                ctx.save();
                ctx.strokeStyle = col;
                ctx.lineWidth = 1.4;
                ctx.setLineDash([2, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, y);
                ctx.lineTo(x2, y);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();

                const midX = (x1 + x2) / 2;
                const _eqS = isSeriesYInverted(series, state.candles) ? -1 : 1;
                const lblY = Math.max(12, Math.min(H - 12, isEqh ? (y - 10 * _eqS) : (y + 10 * _eqS)));
                drawPill(ctx, eq.kind, midX, lblY, isEqh ? 'rgba(154, 52, 18, 0.92)' : 'rgba(21, 94, 117, 0.92)', col, '#ffffff');
            });
        }
    }

    function drawSmcSweepOnCanvas(ctx, timeScale, series, W, H, rightX, sw) {
        const sel = sw && sw.selected;
        if (!sel) return;
        const isLight = document.body.classList.contains('light-theme');
        const safeX = (t, fallback) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : fallback;
        };
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        // 1) BSL (Pink) & SSL (Emerald) Liquidity Pool Boxes + Dotted Reference Lines
        const drawPool = (pool, isBsl) => {
            const yHi = safeY(pool.hi);
            const yLo = safeY(pool.lo);
            const yMid = safeY(pool.price);
            if (yHi == null || yLo == null || yMid == null) return;
            const top = Math.min(yHi, yLo);
            const h = Math.max(6, Math.abs(yLo - yHi));
            if (top > H + 10 || top + h < -10) return;

            const xStart = Math.max(46, Math.min(rightX - 60, safeX(pool.time, Math.max(46, rightX * 0.45))));
            const rgb = isBsl ? '236, 72, 153' : '16, 185, 129';
            ctx.save();
            ctx.fillStyle = `rgba(${rgb}, ${isLight ? 0.10 : 0.12})`;
            ctx.fillRect(xStart, top, Math.max(24, rightX - 6 - xStart), h);

            ctx.strokeStyle = `rgba(${rgb}, 0.80)`;
            ctx.lineWidth = 1.15;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(xStart, yMid);
            ctx.lineTo(rightX - 6, yMid);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = '700 9.5px ui-monospace, Pretendard, sans-serif';
            ctx.fillStyle = isBsl ? (isLight ? '#be185d' : '#f9a8d4') : (isLight ? '#047857' : '#6ee7b7');
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${pool.kind} ${pool.initScore}%`, xStart + 4, Math.max(12, Math.min(H - 12, yMid)));
            ctx.restore();
        };
        (sel.bslPools || []).forEach((p) => drawPool(p, true));
        (sel.sslPools || []).forEach((p) => drawPool(p, false));

        // 2) Skip Filtered Sweeps (if enabled)
        if (state.smcSweepShowSkip) {
            (sel.skips || []).forEach((sk) => {
                const x = timeScale.timeToCoordinate(sk.time);
                const y = safeY(sk.dir === 'long' ? sk.low : sk.high);
                if (x == null || y == null || x < 42 || x > rightX) return;
                const _swSkS = isSeriesYInverted(series, state.candles) ? -1 : 1;
                const yPos = Math.max(12, Math.min(H - 12, sk.dir === 'long' ? (y + 16 * _swSkS) : (y - 16 * _swSkS)));
                drawPill(ctx, `Skip ${sk.score}%`, x, yPos, 'rgba(51, 65, 85, 0.78)', '#94a3b8', '#cbd5e1');
            });
        }

        // 3) Passed Sweep Signals (Buy XX% / Sell XX% / ⚠ 고점스윕 XX%)
        const _swSgS = isSeriesYInverted(series, state.candles) ? -1 : 1;
        (sel.signals || []).forEach((sg) => {
            const x = timeScale.timeToCoordinate(sg.time);
            const y = safeY(sg.dir === 'long' ? sg.low : sg.high);
            if (x == null || y == null || x < 42 || x > rightX) return;
            const isLong = sg.dir === 'long';
            const lbl = sg.alertOnly ? `⚠ 고점스윕 ${sg.score}%` : `${isLong ? '▲ Buy' : '▼ Sell'} ${sg.score}%`;
            const bg = isLong ? 'rgba(5, 150, 105, 0.94)' : (sg.alertOnly ? 'rgba(217, 119, 6, 0.94)' : 'rgba(219, 39, 119, 0.94)');
            const br = isLong ? '#6ee7b7' : (sg.alertOnly ? '#fde68a' : '#f9a8d4');
            const yPos = Math.max(14, Math.min(H - 14, isLong ? (y + 18 * _swSgS) : (y - 18 * _swSgS)));
            drawPill(ctx, lbl, x, yPos, bg, br, '#ffffff');
        });

        // 4) Active Sweep Trade Plan (Entry / SL or BE Armed / TP1 / TP2 / TP3 Magnet)
        const tr = sel.activeTrade;
        if (tr) {
            const x1 = Math.max(48, safeX(tr.entryTime, rightX * 0.55));
            const x2 = rightX - 6;
            const yEn = safeY(tr.entry), ySl = safeY(tr.curSL);
            const yT1 = safeY(tr.tp1), yT2 = safeY(tr.tp2), yT3 = safeY(tr.tp3);
            if (x2 > x1 + 8 && yEn != null && ySl != null && yT1 != null && yT2 != null && yT3 != null) {
                const hLine = (y, col, dash, lw) => {
                    if (y < 6 || y > H - 6) return;
                    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash(dash);
                    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); ctx.restore();
                };
                hLine(yEn, '#94a3b8', [4, 3], 1.3);
                hLine(ySl, tr.beArmed ? '#06b6d4' : '#ef4444', [], 1.7);
                hLine(yT1, '#10b981', [5, 3], 1.3);
                hLine(yT2, '#10b981', [4, 3], 1.4);
                hLine(yT3, tr.tp3Magnet ? '#ec4899' : '#059669', [], 1.7);

                const lx = Math.min(x2 - 76, Math.max(x1 + 70, (x1 + x2) / 2));
                drawPill(ctx, `스윕진입 ${fmtPx(tr.entry, state.isOverseas)}`, lx, yEn, 'rgba(30,41,59,0.94)', '#94a3b8', '#f8fafc');
                drawPill(ctx, `${tr.beArmed ? 'BE Armed' : 'SL'} ${fmtPx(tr.curSL, state.isOverseas)}`, lx, ySl,
                    tr.beArmed ? 'rgba(8,145,178,0.94)' : 'rgba(127,29,29,0.94)', tr.beArmed ? '#22d3ee' : '#f87171', '#ffffff');
                drawPill(ctx, `${tr.t1Hit ? '✓ ' : ''}TP1 ${fmtPx(tr.tp1, state.isOverseas)} (1R)`, lx, yT1, 'rgba(6,78,59,0.92)', '#34d399', '#a7f3d0');
                drawPill(ctx, `${tr.t2Hit ? '✓ ' : ''}TP2 ${fmtPx(tr.tp2, state.isOverseas)} (2R)`, lx, yT2, 'rgba(6,95,70,0.94)', '#10b981', '#ecfdf5');
                drawPill(ctx, `${tr.tp3Magnet ? '🧲 TP3 Magnet' : 'TP3'} ${fmtPx(tr.tp3, state.isOverseas)} (${tr.r3}R)`, lx, yT3,
                    tr.tp3Magnet ? 'rgba(157,23,77,0.94)' : 'rgba(4,120,87,0.95)', tr.tp3Magnet ? '#f472b6' : '#10b981', '#ffffff');
            }
        }
    }

    function drawVolSrOnCanvas(ctx, timeScale, series, W, H, rightX, vsr) {
        const isLight = document.body.classList.contains('light-theme');
        const safeX = (t, fallback) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : fallback;
        };
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        const resRgb = state.vsrColorScheme === 'orig' ? '59, 130, 246' : '239, 68, 68';
        const resHex = state.vsrColorScheme === 'orig' ? (isLight ? '#1d4ed8' : '#60a5fa') : (isLight ? '#dc2626' : '#f87171');
        const supRgb = '16, 185, 129';
        const supHex = isLight ? '#047857' : '#34d399';
        const zoneRight = rightX - 6;

        // 1) Broken S/R Flip Ghost Zone (dashed subtle retest reference)
        if (state.vsrShowFlip && vsr.brokenFlip) {
            const bf = vsr.brokenFlip;
            const x1 = Math.max(44, safeX(bf.brokenTime, 60));
            const yHi = safeY(bf.hi);
            const yLo = safeY(bf.lo);
            if (yHi != null && yLo != null && x1 < zoneRight - 20) {
                const top = Math.min(yHi, yLo);
                const h = Math.max(4, Math.abs(yLo - yHi));
                if (top < H + 10 && top + h > -10) {
                    ctx.save();
                    ctx.fillStyle = isLight ? 'rgba(245, 158, 11, 0.08)' : 'rgba(251, 191, 36, 0.07)';
                    ctx.fillRect(x1, top, zoneRight - x1, h);
                    ctx.strokeStyle = isLight ? 'rgba(180, 83, 9, 0.65)' : 'rgba(251, 191, 36, 0.55)';
                    ctx.lineWidth = 1.1;
                    ctx.setLineDash([5, 4]);
                    ctx.strokeRect(x1, top, zoneRight - x1, h);
                    ctx.setLineDash([]);
                    ctx.font = '700 10px Pretendard, sans-serif';
                    ctx.fillStyle = isLight ? '#b45309' : '#fcd34d';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`${bf.flipLabel} (${fmtPx(bf.mid, state.isOverseas)})`, x1 + 6, Math.max(12, Math.min(H - 12, top + h / 2)));
                    ctx.restore();
                }
            }
        }

        // 2) Active Resistance & Support Zone Renderer (Dynamic Proximity + Mitigation Split + Right B/S/D Box)
        const drawZone = (z, isRes, isNear) => {
            if (!z) return;
            const x1 = Math.max(44, safeX(z.confirmTime, 48));
            const yHi = safeY(z.hi);
            const yLo = safeY(z.lo);
            const yMid = safeY(z.mid);
            if (yHi == null || yLo == null || yMid == null) return;
            const top = Math.min(yHi, yLo);
            const bot = Math.max(yHi, yLo);
            const h = Math.max(6, bot - top);
            if (top > H + 10 || bot < -10) return;

            const ageBars = Math.max(1, vsr.barsTotal - z.confirmIdx);
            const ageFade = Math.min(1, 0.35 + (ageBars / 50) * 0.65);
            const baseAlpha = (isNear ? 0.24 : 0.13) * ageFade;
            const rgb = isRes ? resRgb : supRgb;
            const hex = isRes ? resHex : supHex;
            const boxW = Math.max(16, zoneRight - x1);

            ctx.save();
            // Subtle tested/mitigated base fill across full zone
            ctx.fillStyle = `rgba(${rgb}, ${(baseAlpha * 0.42).toFixed(3)})`;
            ctx.fillRect(x1, top, boxW, h);

            // Untested remaining band highlighted stronger (Y-invert agnostic)
            if (isRes) {
                const yTest = safeY(z.testedHigh);
                if (yTest != null) {
                    const utTop = Math.max(top, Math.min(yHi, yTest));
                    const utBot = Math.min(bot, Math.max(yHi, yTest));
                    if (utBot - utTop > 1) {
                        ctx.fillStyle = `rgba(${rgb}, ${baseAlpha.toFixed(3)})`;
                        ctx.fillRect(x1, utTop, boxW, utBot - utTop);
                    }
                }
            } else {
                const yTest = safeY(z.testedLow);
                if (yTest != null) {
                    const utTop = Math.max(top, Math.min(yLo, yTest));
                    const utBot = Math.min(bot, Math.max(yLo, yTest));
                    if (utBot - utTop > 1) {
                        ctx.fillStyle = `rgba(${rgb}, ${baseAlpha.toFixed(3)})`;
                        ctx.fillRect(x1, utTop, boxW, utBot - utTop);
                    }
                }
            }

            // Outer zone border (brighter when price approaches)
            ctx.strokeStyle = `rgba(${rgb}, ${(isNear ? 0.85 : 0.48).toFixed(2)})`;
            ctx.lineWidth = isNear ? 1.5 : 1.05;
            ctx.strokeRect(x1, top, boxW, h);

            // Middle line (exact pivot price)
            if (state.vsrShowMid && yMid > 6 && yMid < H - 6) {
                ctx.strokeStyle = `rgba(${rgb}, 0.82)`;
                ctx.lineWidth = 1.25;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, yMid);
                ctx.lineTo(zoneRight, yMid);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Right-side Orderflow Info Box (% Strength + B / S / D)
            const infoW = W >= 560 ? 156 : 112;
            const infoH = Math.max(38, Math.min(52, h + 14));
            const ix = Math.max(48, zoneRight - infoW - 2);
            const iy = Math.max(8, Math.min(H - infoH - 8, yMid - infoH / 2));

            ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.90)';
            ctx.strokeStyle = `rgba(${rgb}, 0.72)`;
            ctx.lineWidth = 1.1;
            ctx.fillRect(ix, iy, infoW, infoH);
            ctx.strokeRect(ix, iy, infoW, infoH);

            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.font = '800 10.5px Pretendard, sans-serif';
            ctx.fillStyle = hex;
            const titleTxt = `${isRes ? '저항' : '지지'} ${z.volPct}%${isNear ? ' 🔥' : ''}`;
            ctx.fillText(titleTxt, ix + 7, iy + 13);

            ctx.textAlign = 'right';
            ctx.font = '700 10px Pretendard, sans-serif';
            ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            ctx.fillText(fmtPx(z.mid, state.isOverseas), ix + infoW - 6, iy + 13);

            if (W >= 560) {
                ctx.textAlign = 'left';
                ctx.font = '600 9.5px ui-monospace, Pretendard, sans-serif';
                ctx.fillStyle = isLight ? '#334155' : '#cbd5e1';
                const dSign = z.delta >= 0 ? '+' : '';
                ctx.fillText(`B:${fmtCompactVol(z.buyVol)} S:${fmtCompactVol(z.sellVol)} D:${dSign}${fmtCompactVol(z.delta)}`, ix + 7, iy + infoH - 11);
            }
            ctx.restore();
        };

        drawZone(vsr.activeRes, true, vsr.resNear);
        drawZone(vsr.activeSup, false, vsr.supNear);

        // 3) Diamond Retest Markers (◆ Orange above Res, ◆ Yellow below Sup)
        (vsr.diamonds || []).forEach((dm) => {
            const x = timeScale.timeToCoordinate(dm.time);
            const y = safeY(dm.price);
            if (x == null || y == null || isNaN(x) || x < 42 || x > rightX) return;
            const isRes = dm.kind === 'res';
            const _vsrS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            const dy = Math.max(12, Math.min(H - 12, isRes ? (y - 12 * _vsrS) : (y + 12 * _vsrS)));
            const r = 5.5;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(x, dy - r);
            ctx.lineTo(x + r, dy);
            ctx.lineTo(x, dy + r);
            ctx.lineTo(x - r, dy);
            ctx.closePath();
            ctx.fillStyle = isRes ? '#f97316' : '#facc15';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#0f172a' : '#ffffff';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.restore();
        });
    }

    function drawAutoFibOnCanvas(ctx, timeScale, series, W, H, rightX, fib) {
        const isLight = document.body.classList.contains('light-theme');
        const w = fib.wave;
        if (!w) return;

        const safeX = (t, fallback) => {
            const x = timeScale.timeToCoordinate(t);
            return (x != null && !isNaN(x)) ? x : fallback;
        };
        const safeY = (p) => {
            const y = series.priceToCoordinate(p);
            return (y != null && !isNaN(y)) ? y : null;
        };

        const xA = safeX(w.aTime, 46);
        const xB = safeX(w.bTime, Math.max(80, rightX * 0.45));
        const yA = safeY(w.aPx);
        const yB = safeY(w.bPx);
        const zoneLeft = Math.max(44, Math.min(rightX - 40, xB));
        const zoneRight = rightX - 6;

        // 1) Reference lines (0, 1, 2.618)
        const refLines = [
            { px: w.line0, lbl: `0 (${fmtPx(w.line0, state.isOverseas)})` },
            { px: w.line1, lbl: `1 (${fmtPx(w.line1, state.isOverseas)})` },
            { px: w.line2618, lbl: `2.618 (${fmtPx(w.line2618, state.isOverseas)})` },
        ];
        refLines.forEach((rl) => {
            const y = safeY(rl.px);
            if (y == null || y < 8 || y > H - 8) return;
            ctx.save();
            ctx.strokeStyle = isLight ? 'rgba(71, 85, 105, 0.45)' : 'rgba(148, 163, 184, 0.36)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(zoneLeft, y);
            ctx.lineTo(zoneRight, y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = '700 10px Pretendard, sans-serif';
            ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(rl.lbl, zoneRight - 2, y - 2);
            ctx.restore();
        });

        // 2) Three Fibonacci Zones (Pullback Blue, Reversal 1 Orange, Reversal 2 Purple — Gray if invalidated)
        const inv = !!w.invalidated;
        const zoneDefs = [
            {
                z: w.pullback,
                name: 'Pullback (0.5–0.618)',
                st: w.pbState,
                fill: inv ? 'rgba(148,163,184,0.09)' : 'rgba(56, 189, 248, 0.14)',
                stroke: inv ? '#64748b' : '#38bdf8',
                fg: inv ? '#94a3b8' : (isLight ? '#0369a1' : '#7dd3fc'),
            },
            {
                z: w.rev1,
                name: state.fibDirMode === 'stock' && w.bias === 'bull' ? '과열 1차 (1.414–1.618)' : 'Rev 1 (1.414–1.618)',
                st: w.r1State,
                fill: (inv || w.r1State === 'invalidated') ? 'rgba(148,163,184,0.08)' : 'rgba(245, 158, 11, 0.14)',
                stroke: (inv || w.r1State === 'invalidated') ? '#64748b' : '#f59e0b',
                fg: (inv || w.r1State === 'invalidated') ? '#94a3b8' : (isLight ? '#b45309' : '#fcd34d'),
            },
            {
                z: w.rev2,
                name: state.fibDirMode === 'stock' && w.bias === 'bull' ? '과열 2차 (2.0–2.272)' : 'Rev 2 (2.0–2.272)',
                st: w.r2State,
                fill: (inv || w.r2State === 'invalidated') ? 'rgba(148,163,184,0.08)' : 'rgba(168, 85, 247, 0.14)',
                stroke: (inv || w.r2State === 'invalidated') ? '#64748b' : '#a855f7',
                fg: (inv || w.r2State === 'invalidated') ? '#94a3b8' : (isLight ? '#6d28d9' : '#d8b4fe'),
            },
        ];

        zoneDefs.forEach((zd) => {
            const yHi = safeY(zd.z.hi);
            const yLo = safeY(zd.z.lo);
            if (yHi == null || yLo == null) return;
            const top = Math.min(yHi, yLo);
            const h = Math.max(4, Math.abs(yLo - yHi));
            if (top > H + 10 || top + h < -10) return;

            ctx.save();
            ctx.fillStyle = zd.fill;
            ctx.fillRect(zoneLeft, top, Math.max(20, zoneRight - zoneLeft), h);
            ctx.strokeStyle = zd.stroke;
            ctx.lineWidth = 1.1;
            ctx.strokeRect(zoneLeft, top, Math.max(20, zoneRight - zoneLeft), h);

            ctx.font = '700 10.5px Pretendard, sans-serif';
            ctx.fillStyle = zd.fg;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const rangeTxt = `${zd.name} · ${fmtPx(zd.z.lo, state.isOverseas)}~${fmtPx(zd.z.hi, state.isOverseas)}`;
            ctx.fillText(rangeTxt, zoneRight - 6, Math.max(12, Math.min(H - 12, top + h / 2)));
            ctx.restore();
        });

        // 3) A -> B Impulse Wave Dashed Connector & Labels
        if (yA != null && yB != null) {
            ctx.save();
            ctx.strokeStyle = isLight ? 'rgba(51, 65, 85, 0.65)' : 'rgba(203, 213, 225, 0.65)';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(xA, yA);
            ctx.lineTo(xB, yB);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            const _fibAbS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            if (xA >= 36 && xA <= rightX) {
                drawPill(ctx, 'A', xA, Math.max(14, Math.min(H - 14, w.bias === 'bull' ? (yA + 14 * _fibAbS) : (yA - 14 * _fibAbS))),
                    isLight ? '#334155' : '#1e293b', '#94a3b8', '#f8fafc');
            }
            if (xB >= 36 && xB <= rightX) {
                drawPill(ctx, 'B', xB, Math.max(14, Math.min(H - 14, w.bias === 'bull' ? (yB - 14 * _fibAbS) : (yB + 14 * _fibAbS))),
                    isLight ? '#0369a1' : '#0f172a', '#38bdf8', '#f8fafc');
            }
        }

        // 4) Trade Plans (Historical faint + Active crisp with Entry / SL / TP1 / TP2 + R-multiples)
        const drawPlan = (tr, isActive) => {
            const x1 = Math.max(44, safeX(tr.entryTime, zoneLeft));
            const x2 = isActive ? (zoneRight - 4) : Math.max(x1 + 14, safeX(tr.exitTime, x1 + 40));
            if (x2 < 44 || x1 > rightX) return;
            const yEn = safeY(tr.entry);
            const ySl = safeY(tr.curSL);
            const yT1 = safeY(tr.tp1);
            const yT2 = safeY(tr.tp2);
            if (yEn == null || ySl == null || yT1 == null || yT2 == null) return;

            const alpha = isActive ? 1.0 : 0.36;
            ctx.save();
            ctx.globalAlpha = alpha;
            // Risk box (Entry <-> SL)
            ctx.fillStyle = 'rgba(239, 68, 68, 0.11)';
            ctx.fillRect(x1, Math.min(yEn, ySl), Math.max(8, x2 - x1), Math.abs(ySl - yEn));
            // Reward box (Entry <-> TP2)
            ctx.fillStyle = 'rgba(16, 185, 129, 0.11)';
            ctx.fillRect(x1, Math.min(yEn, yT2), Math.max(8, x2 - x1), Math.abs(yT2 - yEn));

            const hLine = (y, color, dash, lw) => {
                if (y < 6 || y > H - 6) return;
                ctx.strokeStyle = color;
                ctx.lineWidth = lw;
                ctx.setLineDash(dash);
                ctx.beginPath();
                ctx.moveTo(x1, y);
                ctx.lineTo(x2, y);
                ctx.stroke();
                ctx.setLineDash([]);
            };
            hLine(yEn, '#94a3b8', [4, 3], 1.2);
            hLine(ySl, '#ef4444', [], isActive ? 1.8 : 1.1);
            hLine(yT1, '#10b981', [5, 3], isActive ? 1.5 : 1.0);
            hLine(yT2, '#10b981', [], isActive ? 1.8 : 1.1);
            ctx.restore();

            if (isActive) {
                const lx = Math.min(zoneRight - 72, Math.max(x1 + 66, (x1 + x2) / 2));
                drawPill(ctx, `진입 ${fmtPx(tr.entry, state.isOverseas)}`, lx, yEn, 'rgba(30,41,59,0.94)', '#94a3b8', '#f8fafc');
                drawPill(ctx, `${tr.t1Hit && state.fibMoveBE ? '본절SL' : '손절SL'} ${fmtPx(tr.curSL, state.isOverseas)}`, lx, ySl, 'rgba(127,29,29,0.94)', '#f87171', '#fecaca');
                drawPill(ctx, `${tr.t1Hit ? '✓ T1 Hit' : 'TP1'} ${fmtPx(tr.tp1, state.isOverseas)} (${tr.r1}R)`, lx, yT1, 'rgba(6,78,59,0.94)', '#34d399', '#a7f3d0');
                drawPill(ctx, `TP2 ${fmtPx(tr.tp2, state.isOverseas)} (${tr.r2}R)`, lx, yT2, 'rgba(6,95,70,0.95)', '#10b981', '#ecfdf5');
            }
        };

        if (state.fibShowHistory) {
            (fib.trades || []).forEach((tr) => drawPlan(tr, false));
        }
        if (fib.activeTrade) {
            drawPlan(fib.activeTrade, true);
        }

        // 5) Candle-Close Confirmed Signal Pills
        (fib.signals || []).forEach((sg) => {
            const x = timeScale.timeToCoordinate(sg.time);
            const y = series.priceToCoordinate(sg.dir === 'long' ? sg.low : sg.high);
            if (x == null || y == null || isNaN(x) || isNaN(y) || x < 42 || x > rightX) return;
            const isLong = sg.dir === 'long';
            const bg = isLong
                ? 'rgba(5, 150, 105, 0.94)'
                : (sg.alertOnly ? 'rgba(217, 119, 6, 0.94)' : 'rgba(220, 38, 38, 0.94)');
            const br = isLong ? '#6ee7b7' : (sg.alertOnly ? '#fde68a' : '#fca5a5');
            const _fibSgS = isSeriesYInverted(series, state.candles) ? -1 : 1;
            const yPos = Math.max(14, Math.min(H - 14, isLong ? (y + 18 * _fibSgS) : (y - 18 * _fibSgS)));
            drawPill(ctx, `${isLong ? '▲' : (sg.alertOnly ? '⚠' : '▼')} ${sg.label}`, x, yPos, bg, br, '#ffffff');
        });

        // 6) Compact Right-Top Status Dashboard (auto-hidden on narrow viewports < 520px)
        if (state.fibShowDash && W >= 520) {
            const stMap = {
                armed: '대기 (Armed)',
                touched: '터치 (Touched)',
                signal: '시그널 확정',
                failed: '실패 (Failed)',
                invalidated: '추세돌파 취소',
                expired: '만료',
            };
            const stShortMap = {
                armed: '대기',
                touched: '터치',
                signal: '시그널',
                failed: '실패',
                invalidated: '돌파취소',
                expired: '만료',
            };
            const modeLbl = state.fibMode === 'responsive' ? 'Responsive (1.5×)' : (state.fibMode === 'structural' ? 'Structural (3.5×)' : 'Balanced (2.0×)');
            const biasLbl = w.invalidated ? '파동 무효화 (대기)' : (w.bias === 'bull' ? '상승 파동 (Bullish)' : '하락 파동 (Bearish)');
            const tr = fib.activeTrade;
            const trLbl = !tr ? '대기 중 (Idle)'
                : (tr.status === 'pending' ? `${tr.label} (다음봉 대기)`
                    : (tr.status === 't1_hit' ? `${tr.label} · T1 Hit` : `${tr.label} Active`));

            const rows = [
                ['스윙 모드', modeLbl, isLight ? '#0f172a' : '#f8fafc'],
                ['기준 파동', biasLbl, w.invalidated ? '#94a3b8' : (w.bias === 'bull' ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171'))],
                ['Pullback', stMap[w.pbState] || w.pbState, isLight ? '#0369a1' : '#38bdf8'],
                ['Rev 1 / 2', `${stShortMap[w.r1State] || w.r1State} · ${stShortMap[w.r2State] || w.r2State}`, isLight ? '#b45309' : '#fbbf24'],
                ['시나리오', trLbl, tr ? (tr.dir === 'long' ? (isLight ? '#047857' : '#34d399') : (isLight ? '#dc2626' : '#f87171')) : '#94a3b8'],
            ];

            const bw = 236, rh = 20, pad = 10;
            const bh = pad * 2 + 20 + rows.length * rh;
            const bx = Math.max(48, rightX - bw - 10);
            const by = 12;

            ctx.save();
            ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.90)';
            ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.55)' : 'rgba(56, 189, 248, 0.35)';
            ctx.lineWidth = 1;
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeRect(bx, by, bw, bh);

            ctx.font = '800 11px Pretendard, sans-serif';
            ctx.fillStyle = isLight ? '#0369a1' : '#38bdf8';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText('🌀 자동 피보나치 상태표', bx + pad, by + pad + 6);

            rows.forEach(([k, v, col], idx) => {
                const ry = by + pad + 26 + idx * rh;
                ctx.font = '600 10.5px Pretendard, sans-serif';
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.textAlign = 'left';
                ctx.fillText(k, bx + pad, ry);
                ctx.font = '700 10.5px Pretendard, sans-serif';
                ctx.fillStyle = col;
                ctx.textAlign = 'right';
                ctx.fillText(String(v).slice(0, 22), bx + bw - pad, ry);
            });
            ctx.restore();
        }
    }

    // =========================================================================
    // TradingView Top-20 Oscillator Drawer (WaveTrend · Cipher B MFI Cloud · QQE MOD)
    // =========================================================================
    function renderTvOscPanel(hoverTime = null) {
        const host = document.getElementById('cs-tv-legend-osc-panel');
        if (!host) return;
        const tvl = window.ChartTvLegends;
        if (!state.showCipher || !state.cipher || !state.candles.length || !tvl || typeof tvl.renderCipherPanel !== 'function') {
            host.style.display = 'none';
            host.innerHTML = '';
            return;
        }
        tvl.renderCipherPanel(host, state.candles, state.cipher, {
            hoverTime,
            collapsed: !!state.tvDrawerCollapsed,
            onToggleCollapse: () => {
                state.tvDrawerCollapsed = !state.tvDrawerCollapsed;
                savePrefs();
                renderTvOscPanel();
            },
            onZoom: (key) => {
                openMiniChartZoomModal('tv', key || 'wt');
            },
            onClose: () => {
                state.showCipher = false;
                savePrefs();
                syncAllToolbarCheckboxes();
                renderSummaryBar();
                renderTvOscPanel();
            }
        });
    }

    function notifyQuantLabUpdated() {
        try {
            window.dispatchEvent(new CustomEvent('dajavata:ql-updated'));
        } catch (e) {}
    }

    // =========================================================================
    // Compact Quant Lab Summary Strip (Visible only when any of the 4 toggles is ON)
    // =========================================================================
    function renderSummaryBar() {
        const bar = document.getElementById('cs-quant-lab-bar');
        if (!bar) { notifyQuantLabUpdated(); return; }

        const anyOn = state.showVcp || state.showOneil || state.showStockbee || state.showScorecard || state.showAutoFib || state.showVolSr || state.showSmc || state.showKlc || state.showMtf || state.showAcp || state.showTop5 || state.showClassic || state.showAvwap || state.showMl || state.showCipher || state.showMdiv || state.showAtrend || state.showNw;
        let barResizer = document.getElementById('cql-bar-resizer');
        if (!anyOn || !state.candles.length) {
            bar.style.display = 'none';
            bar.style.maxHeight = '';
            bar.classList.remove('cql-bar-collapsed', 'cql-bar-size-wide', 'cql-bar-size-full');
            bar.innerHTML = '';
            if (barResizer) barResizer.style.display = 'none';
            notifyQuantLabUpdated();
            return;
        }
        bar.style.display = 'flex';
        const activeCount = [
            state.showVcp, state.showOneil, state.showStockbee, state.showScorecard,
            state.showAutoFib, state.showVolSr, state.showSmc, state.showKlc,
            state.showMtf, state.showAcp, state.showTop5, state.showClassic, state.showAvwap,
            state.showMl, state.showCipher, state.showMdiv, state.showAtrend, state.showNw,
        ].filter(Boolean).length;
        const showCtrlRow = activeCount >= 1;
        const isCollapsed = showCtrlRow && !!state.barCollapsed;
        bar.classList.toggle('cql-bar-collapsed', isCollapsed);
        const sizeMode = state.barSizeMode || 'default';
        bar.classList.toggle('cql-bar-size-wide', !isCollapsed && !state.barCustomHeight && sizeMode === 'wide');
        bar.classList.toggle('cql-bar-size-full', !isCollapsed && !state.barCustomHeight && sizeMode === 'full');
        if (!isCollapsed && state.barCustomHeight >= 160 && state.barCustomHeight <= 900) {
            bar.style.maxHeight = `${state.barCustomHeight}px`;
        } else {
            bar.style.maxHeight = '';
        }

        // 하단 자유 드래그 높이 조절 핸들 생성/상태 동기화 (Pointer Events · 모바일/태블릿 터치 호환)
        if (!barResizer && bar.parentNode) {
            barResizer = document.createElement('div');
            barResizer.id = 'cql-bar-resizer';
            barResizer.className = 'cql-bar-resizer';
            barResizer.title = '드래그하여 보조지표 조정창 높이 자유 조절 · 더블클릭 시 기본 높이 복원';
            barResizer.innerHTML = '<span class="cql-bar-resizer-grip"></span><span class="cql-bar-resizer-lbl">↕ 드래그로 보조지표 조정창 높이 조절 (더블클릭 초기화)</span>';
            bar.parentNode.insertBefore(barResizer, bar.nextSibling);
            barResizer.addEventListener('pointerdown', (ev) => {
                if (ev.pointerType === 'mouse' && ev.button !== 0) return;
                ev.preventDefault();
                const activePid = ev.pointerId;
                const startY = ev.clientY;
                const startH = bar.getBoundingClientRect().height || 260;
                const origCustomHeight = state.barCustomHeight;
                const origSizeMode = state.barSizeMode;
                const maxH = Math.min(900, Math.max(260, Math.round(window.innerHeight * 0.65)));
                try { barResizer.setPointerCapture(activePid); } catch (e) {}
                barResizer.classList.add('is-dragging');
                bar.classList.add('is-resizing');
                document.body.style.cursor = 'ns-resize';
                document.body.style.userSelect = 'none';
                const onMove = (mv) => {
                    if (mv.pointerId !== activePid) return;
                    const nextH = Math.max(160, Math.min(maxH, Math.round(startH + (mv.clientY - startY))));
                    state.barCustomHeight = nextH;
                    state.barSizeMode = 'default';
                    bar.classList.remove('cql-bar-size-wide', 'cql-bar-size-full');
                    bar.style.maxHeight = `${nextH}px`;
                };
                const onUp = (upEv) => {
                    if (upEv && upEv.pointerId !== activePid) return;
                    try { barResizer.releasePointerCapture(activePid); } catch (e) {}
                    barResizer.classList.remove('is-dragging');
                    bar.classList.remove('is-resizing');
                    document.body.style.cursor = '';
                    document.body.style.userSelect = '';
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                    if (upEv && upEv.type === 'pointercancel') {
                        state.barCustomHeight = origCustomHeight;
                        state.barSizeMode = origSizeMode;
                        bar.style.maxHeight = origCustomHeight >= 160 ? `${origCustomHeight}px` : `${Math.round(startH)}px`;
                        renderSummaryBar();
                        return;
                    }
                    savePrefs();
                    renderSummaryBar();
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
            });
            barResizer.addEventListener('dblclick', () => {
                state.barCustomHeight = 0;
                state.barSizeMode = 'default';
                savePrefs();
                renderSummaryBar();
            });
        }
        if (barResizer) {
            const showHandle = !isCollapsed && (sizeMode !== 'full' || state.barCustomHeight > 0);
            barResizer.style.display = showHandle ? 'flex' : 'none';
        }

        if (isCollapsed) {
            bar.innerHTML = `
                <div class="cql-bar-ctrl-row">
                    <span class="cql-bar-ctrl-info">📐 퀀트 랩 <b>${activeCount}개</b> 활성 (차트 표시 유지 중 · 요약 접힘)</span>
                    <span class="cql-bar-ctrl-btns">
                        <button type="button" class="cql-fib-sel cql-bar-journal-btn" id="cql-bar-save-journal" title="현재 차트 이미지와 활성 퀀트 지표·가격대를 트레이더 룸 매매일지에 1클릭 저장">📓 일지 저장</button>
                        <button type="button" class="cql-fib-sel" id="cql-bar-toggle-btn">▼ 요약 펼치기</button>
                        <button type="button" class="cql-fib-sel cql-bar-reset-btn" id="cql-bar-reset-all">🧹 전체 OFF</button>
                    </span>
                </div>
            `;
            const jBtn = bar.querySelector('#cql-bar-save-journal');
            if (jBtn) jBtn.addEventListener('click', () => {
                if (window.ChartScanner && typeof window.ChartScanner.saveCurrentTradeToJournal === 'function') {
                    window.ChartScanner.saveCurrentTradeToJournal({ source: '차트 퀀트 랩' });
                }
            });
            const tBtn = bar.querySelector('#cql-bar-toggle-btn');
            if (tBtn) tBtn.addEventListener('click', () => { state.barCollapsed = false; savePrefs(); renderSummaryBar(); });
            const rBtn = bar.querySelector('#cql-bar-reset-all');
            if (rBtn) rBtn.addEventListener('click', () => applyQuantPreset('reset'));
            notifyQuantLabUpdated();
            return;
        }

        const tfMeta = getTfMeta(state.timeframe);
        const unit = tfMeta.unit;
        const parts = [];
        if (showCtrlRow) {
            const ctrlTitle = activeCount >= 2
                ? `📐 퀀트 랩 <b>${activeCount}개</b> 동시 활성`
                : `📐 퀀트 랩 <b>1개</b> 활성`;
            const isDefAct = !state.barCustomHeight && sizeMode === 'default';
            const isWideAct = !state.barCustomHeight && sizeMode === 'wide';
            const isFullAct = !state.barCustomHeight && sizeMode === 'full';
            const customTag = state.barCustomHeight ? ` (${state.barCustomHeight}px)` : '';
            parts.push(`
                <div class="cql-bar-ctrl-row">
                    <span class="cql-bar-ctrl-info">${ctrlTitle}${customTag}</span>
                    <span class="cql-bar-ctrl-btns">
                        <span class="cql-size-group" role="group" aria-label="조정창 높이 모드">
                            <button type="button" class="cql-size-btn ${isDefAct ? 'active' : ''}" data-cql-size="default" title="기본 높이 (260px)">기본</button>
                            <button type="button" class="cql-size-btn ${isWideAct ? 'active' : ''}" data-cql-size="wide" title="넓은 조정창 (480px)">↕ 넓게</button>
                            <button type="button" class="cql-size-btn ${isFullAct ? 'active' : ''}" data-cql-size="full" title="스크롤 없이 전체 조정창 한눈에 펼치기">⤢ 전체</button>
                        </span>
                        <button type="button" class="cql-fib-sel cql-bar-journal-btn" id="cql-bar-save-journal" title="현재 차트 이미지와 활성 퀀트 지표·가격대를 트레이더 룸 매매일지에 1클릭 저장">📓 일지 저장</button>
                        <button type="button" class="cql-fib-sel" id="cql-bar-toggle-btn">▲ 요약 접기</button>
                        <button type="button" class="cql-fib-sel cql-bar-reset-btn" id="cql-bar-reset-all">🧹 전체 OFF</button>
                    </span>
                </div>
            `);
        }
        if (state._urlPresetPreview) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn" id="cql-preset-preview-banner">
                    <strong>👁️ 공유 프리셋 미리보기 (${esc(state._urlPresetPreview)})</strong>
                    <span>내 기존 저장 설정을 덮어쓰지 않고 임시 미리보기 중입니다.</span>
                    <button type="button" class="cql-fib-sel" id="cql-btn-save-preview-preset" style="margin-left:6px;">💾 내 설정으로 저장</button>
                </div>
            `);
        }
        if (state.datasetMeta && state.datasetMeta.isFallbackDaily) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn">
                    <strong>ℹ️ 일봉 대체 계산</strong>
                    <span>요청 ${esc(state.datasetMeta.requestedTf || '')} 공급자 지연으로 실제 일봉 데이터 기준 계산 중</span>
                </div>
            `);
        }
        if (state.datasetMeta && state.datasetMeta.isCloseOnly) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn">
                    <strong>⚠️ 종가 기준 시세</strong>
                    <span>고·저가 결측 데이터입니다 (꼬리·스윕·ATR 지표는 참고용)</span>
                </div>
            `);
        }
        if (!tfMeta.isDaily) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn">
                    <strong>ℹ️ ${esc(tfMeta.label)} 기준</strong>
                    <span>일봉 기준 권장 · 현재 ${esc(tfMeta.label)} 단위 계산</span>
                </div>
            `);
        }
        if (state.showVcp && state.vcp) {
            const v = state.vcp;
            const cStr = v.contractions.length ? v.contractions.map((c) => `${c.label} -${c.depthPct}%`).join(' → ') : '수축 탐색 중';
            parts.push(`
                <div class="cql-chip cql-vcp">
                    <strong>📐 VCP</strong>
                    <span>${esc(v.grade)} (Stage2 ${v.passCnt}/${v.totalCrit})</span>
                    <span class="cql-sub">${esc(cStr)} · 거래량비 ${v.volDryRatio}x${v.isVolDry ? '(고갈)' : ''} · 피벗 ${esc(fmtPx(v.pivotPrice, state.isOverseas))} (${v.distPivotPct > 0 ? '+' : ''}${v.distPivotPct}%)</span>
                </div>
            `);
        }
        if (state.showOneil && state.oneil) {
            const o = state.oneil;
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-${esc(o.tone)}">
                    <strong>🛡️ 오닐 분배·FTD</strong>
                    <span>${tfMeta.isDaily ? '25일 분배일' : '25봉 분배봉'} ${o.activeDist25}회 (${esc(o.status)})</span>
                    <span class="cql-sub">${o.latestFtd ? `최근 FTD: ${esc(formatCandleTime(o.latestFtd.time))} (+${o.latestFtd.pct}%)` : '최근 180봉 FTD 미탐지'}</span>
                </div>
            `);
        }
        if (state.showStockbee && state.stockbee) {
            const s = state.stockbee;
            const stat5 = s.avg5 !== null ? `5${unit}평균 ${s.avg5 > 0 ? '+' : ''}${s.avg5}% (상승 ${s.win5}%)` : '표본 부족';
            const stat20 = s.avg20 !== null ? `20${unit}평균 ${s.avg20 > 0 ? '+' : ''}${s.avg20}% (상승 ${s.win20}%)` : '';
            parts.push(`
                <div class="cql-chip cql-stockbee">
                    <strong>🚀 Stockbee MB·EP</strong>
                    <span>총 ${s.totalCount}회 (MB ${s.mbCount} · EP ${s.epCount})</span>
                    <span class="cql-sub">과거 성과: ${esc(stat5)}${stat20 ? ` · ${esc(stat20)}` : ''}</span>
                </div>
            `);
        }
        if (state.showScorecard && state.scorecard) {
            const sc = state.scorecard;
            const barsHtml = sc.axes.map((ax) => `
                <span class="cql-axis-mini" title="${esc(ax.key)} ${ax.val}/${ax.max}">
                    <span>${esc(ax.key)} <b>${ax.val}</b></span>
                    <span class="cql-axis-track"><span style="width:${Math.round(ax.val / ax.max * 100)}%; background:${ax.color};"></span></span>
                </span>
            `).join('');
            parts.push(`
                <div class="cql-chip cql-score">
                    <strong>📊 4축 관측 스코어 ${sc.total}/100</strong>
                    <span class="cql-axes-wrap">${barsHtml}</span>
                    <span class="cql-sub">ATR ${sc.atrPct}% · ${tfMeta.isDaily ? '50일선' : '50봉선'} 이격 ${sc.extFrom50 > 0 ? '+' : ''}${sc.extFrom50}%</span>
                </div>
            `);
        }
        if (state.showAutoFib) {
            const f = state.autoFib;
            const w = f && f.wave;
            const tr = f && f.activeTrade;
            const waveTxt = w
                ? (w.invalidated ? '파동 무효화(새 파동 대기)' : `${w.bias === 'bull' ? '상승파동' : '하락파동'} A ${fmtPx(w.aPx, state.isOverseas)} → B ${fmtPx(w.bPx, state.isOverseas)}`)
                : '기준 파동 탐색 중';
            const planTxt = tr
                ? `진입 ${fmtPx(tr.entry, state.isOverseas)} · SL ${fmtPx(tr.curSL, state.isOverseas)} · TP1 ${fmtPx(tr.tp1, state.isOverseas)}(${tr.r1}R) · TP2 ${fmtPx(tr.tp2, state.isOverseas)}(${tr.r2}R)`
                : (w && !w.invalidated ? `눌림목 ${fmtPx(w.pullback.lo, state.isOverseas)}~${fmtPx(w.pullback.hi, state.isOverseas)} (캔들 마감 반응 대기)` : '조건 충족 시 자동 산출');
            const canSendCalc = !!(tr && tr.dir === 'long') || !!(w && !w.invalidated && w.bias === 'bull');
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🌀 자동 피보나치 존</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-fib-mode-sel" class="cql-fib-sel" title="ATR(14) 파동 확정 배수">
                            <option value="responsive" ${state.fibMode === 'responsive' ? 'selected' : ''}>Responsive (1.5×)</option>
                            <option value="balanced" ${state.fibMode === 'balanced' ? 'selected' : ''}>Balanced (2.0×)</option>
                            <option value="structural" ${state.fibMode === 'structural' ? 'selected' : ''}>Structural (3.5×)</option>
                        </select>
                        <select id="cql-fib-dir-sel" class="cql-fib-sel" title="현물 주식 관점 vs 롱/숏 양방향 관점">
                            <option value="stock" ${state.fibDirMode === 'stock' ? 'selected' : ''}>🇰🇷 주식 현물</option>
                            <option value="both" ${state.fibDirMode === 'both' ? 'selected' : ''}>⚡ 양방향 롱·숏</option>
                        </select>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-fib-be" ${state.fibMoveBE ? 'checked' : ''}> TP1→본절</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-fib-hist" ${state.fibShowHistory ? 'checked' : ''}> 과거이력</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-fib-dash" ${state.fibShowDash ? 'checked' : ''}> 상태표</label>
                        ${canSendCalc ? `<button type="button" class="cql-fib-calc-btn" id="cql-fib-send-calc" title="자동 피보나치 진입·손절·목표가를 트레이더 룸 리스크 계산기로 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">${esc(waveTxt)} · ${esc(planTxt)}</span>
                </div>
            `);
        }
        if (state.showVolSr) {
            const v = state.volSr;
            const resTxt = v && v.activeRes
                ? `저항 ${fmtPx(v.activeRes.mid, state.isOverseas)}(${v.resDistPct >= 0 ? '+' : ''}${v.resDistPct}%, 강도 ${v.activeRes.volPct}%)`
                : '활성 저항 없음';
            const supTxt = v && v.activeSup
                ? `지지 ${fmtPx(v.activeSup.mid, state.isOverseas)}(${v.supDistPct >= 0 ? '+' : ''}${v.supDistPct}%, 강도 ${v.activeSup.volPct}%)`
                : '활성 지지 없음';
            const rrTxt = v && v.estRR != null
                ? ` · 손익비 ${v.estRR}:1${v.estRR < 1.2 ? '(좁음·주의)' : ''}`
                : '';
            const canSendVsr = !!(v && v.activeSup && v.lastClose > v.activeSup.lo);
            const mtfWickDefs = getMtfWickTfDefs(tfMeta.code);
            const mtfWickSubHtml = state.vsrShowMtfWick ? `
                        <span class="cql-fib-controls" style="padding-left:6px; border-left:1px solid rgba(148,163,184,0.28);">
                            ${mtfWickDefs.map((d) => `<label class="cql-fib-chk" title="${esc(d.label)} 프랙탈 거래량 꼬리존 표시"><input type="checkbox" class="cql-vsr-mtf-tf" data-tf="${esc(d.key)}" ${state.vsrMtfTfs[d.key] ? 'checked' : ''}> ${esc(d.short)}</label>`).join('')}
                            <select id="cql-vsr-mtf-style" class="cql-fib-sel" title="꼬리존 표시 방식 (색 채움 vs 경계선만)">
                                <option value="zone" ${state.vsrMtfStyle === 'zone' ? 'selected' : ''}>존 채움</option>
                                <option value="line" ${state.vsrMtfStyle === 'line' ? 'selected' : ''}>경계선만</option>
                            </select>
                            <select id="cql-vsr-mtf-vma" class="cql-fib-sel" title="프랙탈 거래량 통과 기준 이동평균 기간">
                                <option value="6" ${state.vsrMtfVolMa === 6 ? 'selected' : ''}>VolMA 6</option>
                                <option value="10" ${state.vsrMtfVolMa === 10 ? 'selected' : ''}>VolMA 10</option>
                                <option value="20" ${state.vsrMtfVolMa === 20 ? 'selected' : ''}>VolMA 20</option>
                            </select>
                            <select id="cql-vsr-mtf-max" class="cql-fib-sel" title="시간대별 근접 저항·지지 표시 개수">
                                <option value="2" ${state.vsrMtfMaxPerTf === 2 ? 'selected' : ''}>각 2개</option>
                                <option value="4" ${state.vsrMtfMaxPerTf === 4 ? 'selected' : ''}>각 4개</option>
                                <option value="6" ${state.vsrMtfMaxPerTf === 6 ? 'selected' : ''}>각 6개</option>
                            </select>
                        </span>
            ` : '';
            const mw = state.vsrShowMtfWick ? state.mtfWick : null;
            const mwTxt = mw
                ? ` · MTF 꼬리존 ${mw.totalZones}개${mw.nearestRes ? ` (상위저항 ${mw.nearestRes.tfShorts.join('·')}-R ${fmtPx(mw.nearestRes.anchorPx, state.isOverseas)})` : ''}${mw.nearestSup ? ` (상위지지 ${mw.nearestSup.tfShorts.join('·')}-S ${fmtPx(mw.nearestSup.anchorPx, state.isOverseas)})` : ''}`
                : '';
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🧱 볼륨 지지·저항</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-vsr-len-sel" class="cql-fib-sel" title="피벗 좌우 캔들 비교 길이 (확정 지연 봉 수)">
                            <option value="3" ${state.vsrPivotLen === 3 ? 'selected' : ''}>피벗 3봉</option>
                            <option value="5" ${state.vsrPivotLen === 5 ? 'selected' : ''}>피벗 5봉(기본)</option>
                            <option value="8" ${state.vsrPivotLen === 8 ? 'selected' : ''}>피벗 8봉</option>
                            <option value="10" ${state.vsrPivotLen === 10 ? 'selected' : ''}>피벗 10봉</option>
                        </select>
                        <select id="cql-vsr-vol-sel" class="cql-fib-sel" title="최근 100봉 최대 거래량 대비 통과 기준(%)">
                            <option value="20" ${state.vsrVolThresh === 20 ? 'selected' : ''}>거래량 20%↑</option>
                            <option value="35" ${state.vsrVolThresh === 35 ? 'selected' : ''}>거래량 35%↑(주식권장)</option>
                            <option value="50" ${state.vsrVolThresh === 50 ? 'selected' : ''}>거래량 50%↑(원본)</option>
                            <option value="70" ${state.vsrVolThresh === 70 ? 'selected' : ''}>거래량 70%↑</option>
                            <option value="80" ${state.vsrVolThresh === 80 ? 'selected' : ''}>거래량 80%↑</option>
                        </select>
                        <select id="cql-vsr-col-sel" class="cql-fib-sel" title="저항·지지 색상 테마">
                            <option value="kr" ${state.vsrColorScheme === 'kr' ? 'selected' : ''}>🔴🟢 표준색상</option>
                            <option value="orig" ${state.vsrColorScheme === 'orig' ? 'selected' : ''}>🔵🟢 원본색상</option>
                        </select>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-vsr-mid" ${state.vsrShowMid ? 'checked' : ''}> 중앙선</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-vsr-flip" ${state.vsrShowFlip ? 'checked' : ''}> 돌파잔상</label>
                        <label class="cql-fib-chk" title="상위 시간대(주봉·월봉/일봉) 5봉 프랙탈 + Vol MA 통과 실제 꼬리 매물대를 메인 차트에 직접 오버레이"><input type="checkbox" id="cql-vsr-mtf" ${state.vsrShowMtfWick ? 'checked' : ''}> + MTF 꼬리존</label>
                        ${mtfWickSubHtml}
                        ${canSendVsr ? `<button type="button" class="cql-fib-calc-btn" id="cql-vsr-send-calc" title="현재가·지지 하단 손절·저항 목표가를 리스크 계산기로 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">${esc(resTxt)} · ${esc(supTxt)}${esc(rrTxt)} · 리테스트 ◆ ${v ? v.diamonds.length : 0}회${esc(mwTxt)}</span>
                </div>
            `);
        }
        if (state.showSmc) {
            const m = state.smc;
            const trendTxt = !m ? '구조 분석 중'
                : (m.trend === 1 ? '상승 구조(Bullish)' : (m.trend === -1 ? '하락 구조(Bearish)' : '중립·횡보'));
            const lastBrkTxt = m && m.latestBreak
                ? `최근 ${m.latestBreak.type}(${m.latestBreak.dir === 'bull' ? '상방' : '하방'} · ${formatCandleTime(m.latestBreak.toTime)})`
                : '최근 돌파 미발생';
            const pdTxt = m && m.pd
                ? `현재 위치 ${m.pd.zoneLabel} · 50% EQ ${fmtPx(m.pd.eq, state.isOverseas)}`
                : '';
            const htfParts = [];
            if (m && m.htf && m.htf.prevWeek) {
                htfParts.push(`PWH ${fmtPx(m.htf.prevWeek.hi, state.isOverseas)} / PWL ${fmtPx(m.htf.prevWeek.lo, state.isOverseas)}`);
            }
            if (m && m.htf && m.htf.prevDay) {
                htfParts.push(`PDH ${fmtPx(m.htf.prevDay.hi, state.isOverseas)} / PDL ${fmtPx(m.htf.prevDay.lo, state.isOverseas)}`);
            }
            const eqCnt = m && Array.isArray(m.eqLevels) ? m.eqLevels.length : 0;
            const sw = state.smcShowSweep ? state.smcSweep : null;
            const swSel = sw && sw.selected;
            const swTr = swSel && swSel.activeTrade;
            const canSendSw = !!(swTr && swTr.dir === 'long');
            const swSubControls = state.smcShowSweep ? `
                        <span class="cql-fib-controls" style="padding-left:6px; border-left:1px solid rgba(148,163,184,0.28);">
                            <select id="cql-smc-sw-mode" class="cql-fib-sel" title="스윕 흡수 반응 점수 필터 (Auto는 TP1 도달 평균R 최고 모드 자동 선택)">
                                <option value="auto" ${state.smcSweepMode === 'auto' ? 'selected' : ''}>⚡ Auto</option>
                                <option value="balanced" ${state.smcSweepMode === 'balanced' ? 'selected' : ''}>Balanced (55%↑)</option>
                                <option value="aggressive" ${state.smcSweepMode === 'aggressive' ? 'selected' : ''}>Aggressive (45%↑)</option>
                                <option value="conservative" ${state.smcSweepMode === 'conservative' ? 'selected' : ''}>Conservative (68%↑)</option>
                            </select>
                            <select id="cql-smc-sw-tgt" class="cql-fib-sel" title="TP3 목표가 산출 방식">
                                <option value="magnet" ${state.smcSweepTarget === 'magnet' ? 'selected' : ''}>🧲 Pool Magnet</option>
                                <option value="fixed" ${state.smcSweepTarget === 'fixed' ? 'selected' : ''}>Fixed 1·2·3R</option>
                            </select>
                            <select id="cql-smc-sw-dir" class="cql-fib-sel" title="현물 주식 관점 vs 양방향 롱·숏">
                                <option value="stock" ${state.smcSweepDir === 'stock' ? 'selected' : ''}>🇰🇷 현물</option>
                                <option value="both" ${state.smcSweepDir === 'both' ? 'selected' : ''}>⚡ 양방향</option>
                            </select>
                            <label class="cql-fib-chk"><input type="checkbox" id="cql-smc-sw-skip" ${state.smcSweepShowSkip ? 'checked' : ''}> Skip표시</label>
                            <label class="cql-fib-chk"><input type="checkbox" id="cql-smc-sw-be" ${state.smcSweepMoveBE ? 'checked' : ''}> TP1→BE</label>
                            ${canSendSw ? `<button type="button" class="cql-fib-calc-btn" id="cql-smc-sw-calc" title="스윕 반전 진입·손절·목표가를 리스크 계산기로 즉시 전송">🧮 계산기 전송</button>` : ''}
                        </span>
            ` : '';
            const swSummary = (sw && swSel)
                ? ` · 스윕[${sw.isAuto ? 'Auto→' : ''}${swSel.modeLabel} ${swSel.total}회·TP1승률${swSel.winRate}%·평균${swSel.avgR >= 0 ? '+' : ''}${swSel.avgR}R] · Delta ${sw.orderflowDelta >= 0 ? '+' : ''}${sw.orderflowDelta}%${swTr ? ` · 진행중 ${swTr.beArmed ? 'BE Armed' : 'Active'} 진입 ${fmtPx(swTr.entry, state.isOverseas)}→TP3${swTr.tp3Magnet ? '(🧲)' : ''} ${fmtPx(swTr.tp3, state.isOverseas)}` : (swSel.latestSignal ? ` · 최근스윕 ${swSel.latestSignal.dir === 'long' ? 'Buy' : 'Sell'} ${swSel.latestSignal.score}%` : '')}`
                : '';
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🏛️ SMC 구조·유동성</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-smc-len-sel" class="cql-fib-sel" title="시장 구조(BOS·CHoCH) 스윙 피벗 길이">
                            <option value="5" ${state.smcSwingLen === 5 ? 'selected' : ''}>단기 5봉</option>
                            <option value="10" ${state.smcSwingLen === 10 ? 'selected' : ''}>표준 10봉</option>
                            <option value="20" ${state.smcSwingLen === 20 ? 'selected' : ''}>장기 20봉</option>
                        </select>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-smc-struct" ${state.smcShowStruct ? 'checked' : ''}> BOS·CHoCH</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-smc-liq" ${state.smcShowLiq ? 'checked' : ''}> 유동성·EQH/L</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-smc-pd" ${state.smcShowPd ? 'checked' : ''}> 프리미엄·디스카운트</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-smc-htf" ${state.smcShowHtf ? 'checked' : ''}> 전주·전월 고저</label>
                        <label class="cql-fib-chk" title="BSL/SSL 유동성 풀 스윕 반전 점수(%)·Skip·Opposing Pool Magnet(TP3 자석)·TP1→BE Armed·Orderflow Delta 표시"><input type="checkbox" id="cql-smc-sweep" ${state.smcShowSweep ? 'checked' : ''}> + 스윕 반전·타깃</label>
                        ${swSubControls}
                    </span>
                    <span class="cql-sub">${esc(trendTxt)} · ${esc(lastBrkTxt)}${pdTxt ? ` · ${esc(pdTxt)}` : ''}${htfParts.length ? ` · ${esc(htfParts.join(' · '))}` : ''} · EQH/L ${eqCnt}건${esc(swSummary)}</span>
                </div>
            `);
        }
        if (state.showKlc) {
            const k = state.klc;
            const sel = k && k.selected;
            const tr = sel && sel.activeTrade;
            const profTxt = k ? `${k.isAuto ? 'Auto→' : ''}${sel.profileLabel}(${sel.tradesCount}회·승률${sel.winRate}%·평균${sel.avgR >= 0 ? '+' : ''}${sel.avgR}R)` : '분석 중';
            const supTxt = k && k.nearestSup
                ? `지지 ${fmtPx(k.nearestSup.mid, state.isOverseas)}(${k.nearestSup.count}×·${k.nearestSup.score}점)`
                : '근접 지지 없음';
            const resTxt = k && k.nearestRes
                ? `저항 ${fmtPx(k.nearestRes.mid, state.isOverseas)}(${k.nearestRes.count}×·${k.nearestRes.score}점)`
                : '근접 저항 없음';
            const planTxt = tr
                ? `진행중 ${tr.kind} 진입 ${fmtPx(tr.entry, state.isOverseas)} · ${tr.t1Hit ? 'BE' : 'SL'} ${fmtPx(tr.curSL, state.isOverseas)} · TP2${tr.snappedTp2 ? '(Snap)' : ''} ${fmtPx(tr.tp2, state.isOverseas)}`
                : (k && k.testingZone ? `테스트 구간(${k.testingZone.count}×·${k.testingZone.score}점) 캔들 마감 대기` : '합류 구간 캔들 마감 반응 대기');
            const canSendKlc = !!(tr && tr.dir === 'long') || !!(k && k.nearestSup && k.lastClose > k.nearestSup.lo);
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🎯 키레벨 합류존</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-klc-prof-sel" class="cql-fib-sel" title="시그널 엄격도·손익 폭 프로필 (Auto는 과거 평균R 최고 프로필 자동 선택)">
                            <option value="auto" ${state.klcProfile === 'auto' ? 'selected' : ''}>⚡ Auto (최적R)</option>
                            <option value="balanced" ${state.klcProfile === 'balanced' ? 'selected' : ''}>Balanced (표준)</option>
                            <option value="strict" ${state.klcProfile === 'strict' ? 'selected' : ''}>Strict (3중합류↑)</option>
                            <option value="scalp" ${state.klcProfile === 'scalp' ? 'selected' : ''}>Scalp Fast (단타)</option>
                            <option value="swing" ${state.klcProfile === 'swing' ? 'selected' : ''}>Swing Wide (스윙)</option>
                        </select>
                        <select id="cql-klc-mode-sel" class="cql-fib-sel" title="반전(Hold) vs 몸통 돌파(Breakout) 시그널 필터">
                            <option value="both" ${state.klcTradeMode === 'both' ? 'selected' : ''}>반전+돌파 전체</option>
                            <option value="hold" ${state.klcTradeMode === 'hold' ? 'selected' : ''}>반전(Hold)만</option>
                            <option value="breakout" ${state.klcTradeMode === 'breakout' ? 'selected' : ''}>돌파(Breakout)만</option>
                        </select>
                        <select id="cql-klc-dir-sel" class="cql-fib-sel" title="현물 주식 관점 vs 양방향 롱·숏">
                            <option value="stock" ${state.klcDirMode === 'stock' ? 'selected' : ''}>🇰🇷 주식 현물</option>
                            <option value="both" ${state.klcDirMode === 'both' ? 'selected' : ''}>⚡ 양방향 롱·숏</option>
                        </select>
                        <select id="cql-klc-piv-sel" class="cql-fib-sel" title="피벗 지지·저항 계산 공식">
                            <option value="traditional" ${state.klcPivotFormula === 'traditional' ? 'selected' : ''}>피벗 Traditional</option>
                            <option value="fibonacci" ${state.klcPivotFormula === 'fibonacci' ? 'selected' : ''}>피벗 Fibonacci</option>
                            <option value="camarilla" ${state.klcPivotFormula === 'camarilla' ? 'selected' : ''}>피벗 Camarilla</option>
                        </select>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-klc-rn" ${state.klcRoundNum ? 'checked' : ''}> 라운드넘버</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-klc-snap" ${state.klcSnapTp2 ? 'checked' : ''}> Snap TP2</label>
                        <label class="cql-fib-chk"><input type="checkbox" id="cql-klc-tbl" ${state.klcShowTable ? 'checked' : ''}> 성과표</label>
                        ${canSendKlc ? `<button type="button" class="cql-fib-calc-btn" id="cql-klc-send-calc" title="키레벨 합류존 진입·손절·목표가를 트레이더 룸 리스크 계산기로 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">${esc(profTxt)} · ${esc(supTxt)} · ${esc(resTxt)} · ${esc(planTxt)}</span>
                </div>
            `);
        }
        if (state.showMtf) {
            const m = state.mtf;
            const curTf = getTfMeta(state.timeframe);
            const effTf = m ? m.effectiveTf : resolveEffectiveMtf(curTf.code, state.mtfTf);
            const effLbl = effTf === 'cur' ? curTf.label : (getAllowedMtfOptions(curTf.code).find((o) => o.value === effTf)?.label || effTf);
            const mTxt = (m && !m.insufficient)
                ? `확정 RSI ${m.vals.rsi.closed != null ? m.vals.rsi.closed.toFixed(1) : '-'} · MACD ${m.vals.macd.closed != null ? m.vals.macd.closed.toFixed(2) : '-'} · RTI ${m.vals.rti.closed != null ? m.vals.rti.closed.toFixed(1) : '-'} · ASI ${m.vals.asi.closed != null ? m.vals.asi.closed.toFixed(1) : '-'} · RangeOsc ${m.vals.rangeOsc.closed != null ? m.vals.rangeOsc.closed.toFixed(1) : '-'}`
                : '하단 6분할 매트릭스 패널 로딩 중';
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🧩 MTF 매트릭스 (${esc(effLbl)})</strong>
                    <span class="cql-fib-controls">
                        <button type="button" class="cql-fib-calc-btn" id="cql-mtf-jump-btn" title="하단 6분할 마켓 매트릭스 패널로 바로 스크롤 이동">↓ 6분할 차트 보기</button>
                        <button type="button" class="cql-fib-sel" id="cql-mtf-dock-quick" title="하단 3×2 확장 ↔ 우측 플로팅 도킹 즉시 전환">${state.mtfLayout === 'dock' ? '▤ 하단 3×2로' : '📌 우측 도킹'}</button>
                    </span>
                    <span class="cql-sub">${esc(mTxt)}</span>
                </div>
            `);
        }
        if (state.showAcp) {
            const a = state.acp;
            const enabledCnt = Object.values(state.acpEnabled).filter(Boolean).length;
            const lat = a && a.latest;
            const patSummary = lat
                ? `최근 패턴: ${lat.name} (${lat.statusText}) · 총 ${a.patterns.length}개 탐지`
                : `선택 조건(${enabledCnt}/13종) 패턴 미탐지 (지그재그 민감도 조절 권장)`;
            const emaTxt = a && a.emaBias
                ? (a.emaBias === 'above' ? ' · EMA200 위(상단 돌파 우위)' : ' · EMA200 아래(하락쐐기 반전 외 신중)')
                : '';
            const canSendAcp = !!(lat && a.lastClose > 0 && lat.curL > 0 && a.lastClose > lat.curL);
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🔺 오토 패턴 (13종)</strong>
                    <span class="cql-fib-controls">
                        <button type="button" class="cql-fib-sel" id="cql-acp-filter-btn" title="13가지 차트 패턴(채널·쐐기·삼각형) 개별 선택 및 그룹 프리셋">🎛️ 패턴 선택 (${enabledCnt}/13)</button>
                        <select id="cql-acp-zz-sel" class="cql-fib-sel" title="지그재그 전환점 탐색 길이">
                            <option value="5" ${state.acpZzLen === 5 ? 'selected' : ''}>단기 5봉</option>
                            <option value="8" ${state.acpZzLen === 8 ? 'selected' : ''}>표준 8봉</option>
                            <option value="14" ${state.acpZzLen === 14 ? 'selected' : ''}>장기 14봉</option>
                        </select>
                        <select id="cql-acp-piv-sel" class="cql-fib-sel" title="패턴 구성 전환점 개수">
                            <option value="5" ${state.acpPivots === 5 ? 'selected' : ''}>5 피벗</option>
                            <option value="6" ${state.acpPivots === 6 ? 'selected' : ''}>6 피벗</option>
                        </select>
                        <select id="cql-acp-max-sel" class="cql-fib-sel" title="차트에 표시할 최근 패턴 최대 개수">
                            <option value="3" ${state.acpMaxPatterns === 3 ? 'selected' : ''}>최근 3개</option>
                            <option value="6" ${state.acpMaxPatterns === 6 ? 'selected' : ''}>최근 6개</option>
                            <option value="10" ${state.acpMaxPatterns === 10 ? 'selected' : ''}>최근 10개</option>
                        </select>
                        <label class="cql-fib-chk" title="최신 패턴 경계선을 우측으로 점선 자동 연장"><input type="checkbox" id="cql-acp-ext" ${state.acpExtend ? 'checked' : ''}> 연장선</label>
                        <label class="cql-fib-chk" title="내부 지그재그 전환점 연결선 표시"><input type="checkbox" id="cql-acp-zz" ${state.acpShowZigZag ? 'checked' : ''}> 지그재그</label>
                        <label class="cql-fib-chk" title="겹치는 중복 패턴 제외"><input type="checkbox" id="cql-acp-ov" ${state.acpAvoidOverlap ? 'checked' : ''}> 겹침방지</label>
                        <label class="cql-fib-chk" title="추세 방향 필터용 EMA 200 선 표시"><input type="checkbox" id="cql-acp-ema" ${state.acpShowEma200 ? 'checked' : ''}> EMA200</label>
                        ${canSendAcp ? `<button type="button" class="cql-fib-calc-btn" id="cql-acp-send-calc" title="최신 패턴 경계선 기준 손절·목표가를 트레이더 룸 리스크 계산기로 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">${esc(patSummary)}${esc(emaTxt)}</span>
                </div>
            `);
        }
        if (state.showTop5 && state.top5) {
            const t5 = state.top5;
            const st = t5.st;
            const sqz = t5.sqz;
            const wvf = t5.wvf;
            const stTxt = state.top5ShowSt && st && st.lastVal != null
                ? `ST ${st.lastDir === 1 ? '▲상승' : '▼하락'} ${fmtPx(st.lastVal, state.isOverseas)} (${st.distPct >= 0 ? '+' : ''}${st.distPct}%) · ADX ${st.adx.adx != null ? st.adx.adx : '-'} ${st.adx.regime}`
                : '슈퍼트렌드 OFF';
            const sqzTxt = state.top5ShowSqz ? ` · 스퀴즈[${sqz.statusText}]` : '';
            const wvfTxt = state.top5ShowWvf ? ` · VixFix ${wvf.latestVal}${wvf.nowExtreme ? '(🟢극단)' : ''} [바닥검증 ${wvf.checkCnt}/4]` : '';
            const canSendSt = !!(state.top5ShowSt && st && st.lastDir === 1 && st.lastVal > 0 && t5.lastClose > st.lastVal);
            const hasOsc = state.top5ShowSqz || state.top5ShowWvf;
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>⚡ 슈퍼트렌드·스퀴즈</strong>
                    <span class="cql-fib-controls">
                        <label class="cql-fib-chk" title="메인 차트 위 ATR 동적 추세선(SuperTrend) + Buy/Sell 전환 표시"><input type="checkbox" id="cql-t5-st" ${state.top5ShowSt ? 'checked' : ''}> 📈 슈퍼트렌드</label>
                        ${state.top5ShowSt ? `
                        <select id="cql-t5-st-sel" class="cql-fib-sel" title="슈퍼트렌드 ATR 기간·배수 프리셋">
                            <option value="scalp" ${state.top5StPreset === 'scalp' ? 'selected' : ''}>단타(7, 2.0)</option>
                            <option value="std" ${state.top5StPreset === 'std' ? 'selected' : ''}>표준(10, 3.0)</option>
                            <option value="swing" ${state.top5StPreset === 'swing' ? 'selected' : ''}>스윙(14, 4.0)</option>
                        </select>
                        ` : ''}
                        <label class="cql-fib-chk" title="하단 드로어: BB vs KC 변동성 압축(⚫)→해제(⚪) + 4색 모멘텀 히스토그램"><input type="checkbox" id="cql-t5-sqz" ${state.top5ShowSqz ? 'checked' : ''}> 🔥 스퀴즈</label>
                        <label class="cql-fib-chk" title="하단 드로어: 가격 기반 합성 공포 지수(Williams Vix Fix) + 4단계 바닥 검증"><input type="checkbox" id="cql-t5-wvf" ${state.top5ShowWvf ? 'checked' : ''}> 😱 VixFix</label>
                        ${state.top5ShowWvf ? `
                        <select id="cql-t5-wvf-sel" class="cql-fib-sel" title="윌리엄스 Vix Fix 룩백 기간 프리셋">
                            <option value="scalp" ${state.top5WvfPreset === 'scalp' ? 'selected' : ''}>Vix 단타(14)</option>
                            <option value="std" ${state.top5WvfPreset === 'std' ? 'selected' : ''}>Vix 표준(22)</option>
                            <option value="swing" ${state.top5WvfPreset === 'swing' ? 'selected' : ''}>Vix 스윙(30)</option>
                        </select>
                        ` : ''}
                        ${hasOsc ? `<button type="button" class="cql-fib-sel" id="cql-t5-jump-osc" title="하단 스퀴즈·VixFix 오실레이터 패널로 이동">↓ 오실레이터 보기</button>` : ''}
                        ${canSendSt ? `<button type="button" class="cql-fib-calc-btn" id="cql-t5-send-calc" title="현재 슈퍼트렌드 동적 지지선을 트레일링 손절가로 리스크 계산기에 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">${esc(stTxt)}${esc(sqzTxt)}${esc(wvfTxt)}</span>
                </div>
            `);
        }
        if (state.showClassic && state.classic) {
            const c = state.classic;
            const ichiTxt = state.clsShowIchi ? `일목[${c.ichi.pos} · 두께 ${c.ichi.thickPct}%]` : '';
            const emaTxt = state.clsShowEma5
                ? `EMA[${c.ema5.align}${c.ema5.cross921 ? ` · 9×21 ${c.ema5.cross921.type === 'gold' ? '골든' : '데드'}(${c.ema5.cross921.barsAgo}봉전)` : ''}${c.ema5.aboveEma200 != null ? (c.ema5.aboveEma200 ? ' · E200↑' : ' · E200↓') : ''}]`
                : '';
            const bbTxt = state.clsShowBb ? `BB[${c.bb.posText} · %B ${c.bb.pctB}% · 폭 ${c.bb.curBw}%${c.bb.squeeze ? ' ⚡스퀴즈' : ''}]` : '';
            const stochTxt = state.clsShowStoch && c.stoch.lastK != null ? `Stoch %K ${c.stoch.lastK.toFixed(1)}/%D ${c.stoch.lastD != null ? c.stoch.lastD.toFixed(1) : '-'}` : '';
            const adxTxt = state.clsShowAdx && c.adx.curAdx != null ? `ADX ${c.adx.curAdx.toFixed(1)}(${c.adx.label})` : '';
            const subLine = [ichiTxt, emaTxt, bbTxt, stochTxt, adxTxt].filter(Boolean).join(' · ') || '표시할 지표를 체크해 주세요';
            const hasClsOsc = state.clsShowStoch || state.clsShowAdx;
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>📚 클래식 팩 (무제한 무료)</strong>
                    <span class="cql-fib-controls">
                        <label class="cql-fib-chk" title="메인 차트: 일목균형표 선행 구름대(9·26·52, 미래 26봉 투영)"><input type="checkbox" id="cql-cls-ichi" ${state.clsShowIchi ? 'checked' : ''}> ☁️ 일목구름</label>
                        ${state.clsShowIchi ? `<label class="cql-fib-chk" title="일목 전환선(9)·기준선(26) 함께 표시"><input type="checkbox" id="cql-cls-ichiln" ${state.clsIchiLines ? 'checked' : ''}> 전환·기준선</label>` : ''}
                        <label class="cql-fib-chk" title="메인 차트: 5대 지수이평선 리본(EMA 9·21·50·100·200)"><input type="checkbox" id="cql-cls-ema5" ${state.clsShowEma5 ? 'checked' : ''}> 📏 5-EMA</label>
                        <label class="cql-fib-chk" title="메인 차트: 볼린저 밴드(20, 2.0) + 스퀴즈 밴드폭"><input type="checkbox" id="cql-cls-bb" ${state.clsShowBb ? 'checked' : ''}> 🎯 볼린저밴드</label>
                        <label class="cql-fib-chk" title="하단 드로어: 슬로우 스토캐스틱(14,3,3) + 80/20 교차 도트"><input type="checkbox" id="cql-cls-stoch" ${state.clsShowStoch ? 'checked' : ''}> 🌊 스토캐스틱</label>
                        <label class="cql-fib-chk" title="하단 드로어: ADX · +DI / -DI(14) 추세 강도 및 방향"><input type="checkbox" id="cql-cls-adx" ${state.clsShowAdx ? 'checked' : ''}> 💪 ADX·±DI</label>
                        ${hasClsOsc ? `<button type="button" class="cql-fib-sel" id="cql-cls-jump-osc" title="하단 스토캐스틱·ADX 오실레이터 패널로 이동">↓ 오실레이터 보기</button>` : ''}
                        <button type="button" class="cql-fib-calc-btn" id="cql-cls-send-calc" title="현재가 아래 가장 가까운 일목구름·EMA·볼린저 지지선을 손절가로 트레이더 룸 리스크 계산기에 즉시 전송">🧮 계산기 전송</button>
                    </span>
                    <span class="cql-sub">${esc(subLine)}</span>
                </div>
            `);
        }
        if (state.showAvwap && state.avwap) {
            const av = state.avwap;
            const ancDate = av.lowAnchor ? formatCandleTime(av.lowAnchor.time) : '-';
            const distTxt = `${av.distPct >= 0 ? '+' : ''}${av.distPct.toFixed(2)}%`;
            const pinchTxt = av.isPinch ? ' · 🔥 Pinch 수렴(돌파임박)' : '';
            const smaTxt = av.beatsSma20 ? ' · ✨ 20일선 이탈 자리 AVWAP 지지 중' : '';
            const statTxt = av.totalClosed > 0
                ? ` · 3년 시뮬 ${av.totalClosed}회(승률 ${av.winRate}%, 평균 ${av.avgPct >= 0 ? '+' : ''}${av.avgPct.toFixed(1)}%)`
                : '';
            const canSendAv = !!(av.lastLowAvwap > 0 && av.lastClose > 0);
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>⚓ 앵커드 VWAP (브라이언 섀넌)</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-avwap-len-sel" class="cql-fib-sel" title="Higher-Low 스윙 저점 탐지 민감도">
                            <option value="5" ${state.avwapSwingLen === 5 ? 'selected' : ''}>단기 5봉</option>
                            <option value="7" ${state.avwapSwingLen === 7 ? 'selected' : ''}>표준 7봉(권장)</option>
                            <option value="10" ${state.avwapSwingLen === 10 ? 'selected' : ''}>중기 10봉</option>
                        </select>
                        <label class="cql-fib-chk" title="최근 고점 앵커 저항 AVWAP 동시 표시"><input type="checkbox" id="cql-avwap-high" ${state.avwapShowHigh ? 'checked' : ''}> 고점 AVWAP</label>
                        <label class="cql-fib-chk" title="20일 이동평균선 비교선 표시"><input type="checkbox" id="cql-avwap-sma20" ${state.avwapShowSma20 ? 'checked' : ''}> 20일선 대조</label>
                        <label class="cql-fib-chk" title="섀넌 5단계(안착·돌파·홀딩·손절·청산) 마커 표시"><input type="checkbox" id="cql-avwap-mk" ${state.avwapShowMarkers ? 'checked' : ''}> 5단계 타점</label>
                        <label class="cql-fib-chk" title="지지 AVWAP 기준 ±1σ / ±2σ 표준편차 밴드 표시"><input type="checkbox" id="cql-avwap-bands" ${state.avwapShowBands ? 'checked' : ''}> ±σ 밴드</label>
                        ${canSendAv ? `<button type="button" class="cql-fib-calc-btn" id="cql-avwap-send-calc" title="현재 저점 AVWAP 지지선을 손절 기준으로 리스크 계산기 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">${esc(av.slopeLabel)} · 지지 ${fmtPx(av.lastLowAvwap, state.isOverseas)} (${distTxt}) · 기준 ${esc(ancDate)}${esc(pinchTxt)}${esc(smaTxt)}${esc(statTxt)}</span>
                </div>
            `);
        }
        if (state.showMl && state.ml) {
            const ml = state.ml;
            const dirLabel = ml.lastDir > 0 ? '▲ 매수 우위' : (ml.lastDir < 0 ? '▼ 매도 우위' : '● 중립');
            const kLabel = ml.kernelRising ? '커널 ↗ 상승' : '커널 ↘ 하락';
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🤖 로렌츠 ML 분류 (k-NN)</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-ml-k-sel" class="cql-fib-sel" title="로렌츠 거리 최근접 이웃 개수(k)">
                            <option value="5" ${state.mlK === 5 ? 'selected' : ''}>민감 k=5</option>
                            <option value="8" ${state.mlK === 8 ? 'selected' : ''}>표준 k=8(권장)</option>
                            <option value="12" ${state.mlK === 12 ? 'selected' : ''}>안정 k=12</option>
                        </select>
                        <label class="cql-fib-chk" title="Rational Quadratic 커널 추세선 및 필터 동시 적용"><input type="checkbox" id="cql-ml-kernel" ${state.mlUseKernel ? 'checked' : ''}> RQ 커널 필터</label>
                    </span>
                    <span class="cql-sub">${esc(dirLabel)} (점수 ${ml.lastPred >= 0 ? '+' : ''}${ml.lastPred}) · ${esc(kLabel)} (${fmtPx(ml.lastKernel, state.isOverseas)}) · 누적 전환 ${ml.totalSignals}회</span>
                </div>
            `);
        }
        if (state.showCipher && state.cipher) {
            const cp = state.cipher;
            const mfTxt = cp.lastMf >= 0 ? `자금유입 +${cp.lastMf.toFixed(1)}` : `자금유출 ${cp.lastMf.toFixed(1)}`;
            const qqeTxt = cp.lastQqeDir > 0 ? 'QQE 매수' : (cp.lastQqeDir < 0 ? 'QQE 매도' : 'QQE 횡보');
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🌊 웨이브·사이퍼B·QQE</strong>
                    <span class="cql-fib-controls">
                        <button type="button" class="cql-fib-sel" id="cql-cipher-jump-osc" title="하단 WaveTrend·Cipher B·QQE MOD 오실레이터 패널로 이동">↓ 오실레이터 보기</button>
                    </span>
                    <span class="cql-sub">WT1 ${cp.lastWt1.toFixed(1)} / WT2 ${cp.lastWt2.toFixed(1)} · ${esc(mfTxt)} · ${esc(qqeTxt)} (${cp.lastQqe >= 0 ? '+' : ''}${cp.lastQqe.toFixed(1)})</span>
                </div>
            `);
        }
        if (state.showMdiv && state.mdiv) {
            const md = state.mdiv;
            const latTxt = md.latest ? `최근 ${md.latest.label} (${formatCandleTime(md.latest.pivotTime)})` : '최근 구간 다이버전스 없음';
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🔀 10종 다이버전스 합의</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-mdiv-min-sel" class="cql-fib-sel" title="다이버전스로 인정할 최소 오실레이터 합의 수">
                            <option value="2" ${state.mdivMin === 2 ? 'selected' : ''}>2종↑ 합의</option>
                            <option value="3" ${state.mdivMin === 3 ? 'selected' : ''}>3종↑ 합의(권장)</option>
                            <option value="4" ${state.mdivMin === 4 ? 'selected' : ''}>4종↑ 강력</option>
                        </select>
                        <label class="cql-fib-chk" title="추세 지속형 히든 다이버전스 포함"><input type="checkbox" id="cql-mdiv-hid" ${state.mdivHidden ? 'checked' : ''}> 히든 포함</label>
                    </span>
                    <span class="cql-sub">상승 ${md.bullCount}회 · 하락 ${md.bearCount}회 · ${esc(latTxt)}</span>
                </div>
            `);
        }
        if (state.showAtrend && state.atrend) {
            const ap = state.atrend;
            const canSendAt = !!(ap.lastClose > 0 && ((ap.lastAlpha > 0 && ap.lastAlpha < ap.lastClose) || (ap.lastChand > 0 && ap.lastChand < ap.lastClose)));
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>🎯 알파·헐·샹들리에 추세팩</strong>
                    <span class="cql-fib-controls">
                        <label class="cql-fib-chk" title="AlphaTrend (MFI+ATR 동적 추세선)"><input type="checkbox" id="cql-at-alpha" ${state.atShowAlpha ? 'checked' : ''}> Alpha</label>
                        <label class="cql-fib-chk" title="Hull Suite (HMA 55 리본)"><input type="checkbox" id="cql-at-hull" ${state.atShowHull ? 'checked' : ''}> Hull</label>
                        <label class="cql-fib-chk" title="Chandelier Exit (22, 3.0 ATR 트레일링 스탑)"><input type="checkbox" id="cql-at-chand" ${state.atShowChand ? 'checked' : ''}> 샹들리에</label>
                        <label class="cql-fib-chk" title="Pivot Point SuperTrend"><input type="checkbox" id="cql-at-ppst" ${state.atShowPivotSt ? 'checked' : ''}> 피벗ST</label>
                        <label class="cql-fib-chk" title="UT Bot Alerts"><input type="checkbox" id="cql-at-ut" ${state.atShowUtBot ? 'checked' : ''}> UT Bot</label>
                        ${canSendAt ? `<button type="button" class="cql-fib-calc-btn" id="cql-at-send-calc" title="AlphaTrend/샹들리에 지지선을 손절가로 리스크 계산기에 즉시 전송">🧮 계산기 전송</button>` : ''}
                    </span>
                    <span class="cql-sub">Alpha ${fmtPx(ap.lastAlpha, state.isOverseas)}(${ap.alphaBull ? '↗' : '↘'}) · Hull ${ap.hullBull ? '상승' : '하락'} · 샹들리에 ${fmtPx(ap.lastChand, state.isOverseas)}</span>
                </div>
            `);
        }
        if (state.showNw && state.nw) {
            const nw = state.nw;
            parts.push(`
                <div class="cql-chip cql-fib-chip">
                    <strong>📈 커널 회귀 밴드 (Non-Repainting)</strong>
                    <span class="cql-fib-controls">
                        <select id="cql-nw-mult-sel" class="cql-fib-sel" title="커널 MAE 밴드 폭 배수">
                            <option value="2.2" ${state.nwMult === 2.2 ? 'selected' : ''}>좁게 2.2×</option>
                            <option value="2.8" ${state.nwMult === 2.8 ? 'selected' : ''}>표준 2.8×</option>
                            <option value="3.4" ${state.nwMult === 3.4 ? 'selected' : ''}>넓게 3.4×</option>
                        </select>
                        <label class="cql-fib-chk" title="LuxAlgo Trendlines with Breaks 동시 표시"><input type="checkbox" id="cql-nw-tl" ${state.nwShowTl ? 'checked' : ''}> 추세선 돌파</label>
                    </span>
                    <span class="cql-sub">${esc(nw.posLabel)} · 상단 ${fmtPx(nw.lastUpper, state.isOverseas)} · 하단 ${fmtPx(nw.lastLower, state.isOverseas)}</span>
                </div>
            `);
        }
        const metricCount = (state.showVcp && state.vcp ? 1 : 0)
            + (state.showOneil && state.oneil ? 1 : 0)
            + (state.showStockbee && state.stockbee ? 1 : 0)
            + (state.showScorecard && state.scorecard ? 1 : 0)
            + (state.showAutoFib && state.autoFib ? 1 : 0)
            + (state.showVolSr && state.volSr ? 1 : 0)
            + (state.showSmc && state.smc ? 1 : 0)
            + (state.showKlc && state.klc ? 1 : 0)
            + (state.showMtf && state.mtf ? 1 : 0)
            + (state.showAcp && state.acp ? 1 : 0)
            + (state.showTop5 && state.top5 ? 1 : 0)
            + (state.showClassic && state.classic ? 1 : 0)
            + (state.showAvwap && state.avwap ? 1 : 0)
            + (state.showMl && state.ml ? 1 : 0)
            + (state.showCipher && state.cipher ? 1 : 0)
            + (state.showMdiv && state.mdiv ? 1 : 0)
            + (state.showAtrend && state.atrend ? 1 : 0)
            + (state.showNw && state.nw ? 1 : 0);
        if (metricCount === 0) {
            parts.push(`
                <div class="cql-chip cql-oneil cql-tone-warn">
                    <strong>ℹ️ 캔들 표본 부족</strong>
                    <span>퀀트 랩 계산에는 최소 30봉 이상이 필요합니다 (현재 ${state.candles.length}봉)</span>
                </div>
            `);
        }
        bar.innerHTML = parts.join('');

        // [v105] 3단 높이 토글 바인딩 (기본 / 넓게 / 전체)
        bar.querySelectorAll('[data-cql-size]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-cql-size') || 'default';
                state.barSizeMode = mode;
                state.barCustomHeight = 0;
                savePrefs();
                renderSummaryBar();
            });
        });

        // [v105] 각 활성 지표 카드 우측에 개별 빠른 끄기(×) 버튼 자동 부착
        const chipOffRules = [
            ['📐 VCP', 'showVcp'],
            ['🛡️ 오닐', 'showOneil'],
            ['🚀 Stockbee', 'showStockbee'],
            ['📊 4축', 'showScorecard'],
            ['🌀 자동 피보나치', 'showAutoFib'],
            ['🧱 볼륨 지지', 'showVolSr'],
            ['🏛️ SMC', 'showSmc'],
            ['🎯 키레벨', 'showKlc'],
            ['🧩 MTF', 'showMtf'],
            ['🔺 오토 패턴', 'showAcp'],
            ['⚡ 슈퍼트렌드', 'showTop5'],
            ['📚 클래식', 'showClassic'],
            ['⚓ 앵커드', 'showAvwap'],
            ['🤖 로렌츠', 'showMl'],
            ['🌊 웨이브', 'showCipher'],
            ['🔀 10종', 'showMdiv'],
            ['🎯 알파', 'showAtrend'],
            ['📈 커널', 'showNw'],
        ];
        bar.querySelectorAll('.cql-chip').forEach((chipEl) => {
            const strongTxt = (chipEl.querySelector('strong') && chipEl.querySelector('strong').textContent) || '';
            const matched = chipOffRules.find(([prefix]) => strongTxt.includes(prefix));
            if (!matched) return;
            const key = matched[1];
            const xBtn = document.createElement('button');
            xBtn.type = 'button';
            xBtn.className = 'cql-chip-close';
            xBtn.setAttribute('data-cql-off', key);
            xBtn.setAttribute('aria-label', `${strongTxt.trim()} 끄기`);
            xBtn.title = `${strongTxt.trim()} 끄기`;
            xBtn.textContent = '×';
            xBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                state[key] = false;
                if (key === 'showMtf' && mtfAbortCtrl) {
                    try { mtfAbortCtrl.abort(); } catch (e) {}
                    mtfAbortCtrl = null;
                }
                if (key === 'showVolSr' && mtfWickAbortCtrl) {
                    try { mtfWickAbortCtrl.abort(); } catch (e) {}
                    mtfWickAbortCtrl = null;
                }
                savePrefs();
                syncAllToolbarCheckboxes();
                renderSummaryBar();
                renderMtfMatrixPanel();
                renderTop5OscPanel();
                renderClassicOscPanel();
                renderTvOscPanel();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            });
            chipEl.classList.add('cql-chip-closable');
            chipEl.appendChild(xBtn);
        });

        const barJournalBtn = bar.querySelector('#cql-bar-save-journal');
        if (barJournalBtn) barJournalBtn.addEventListener('click', () => {
            if (window.ChartScanner && typeof window.ChartScanner.saveCurrentTradeToJournal === 'function') {
                window.ChartScanner.saveCurrentTradeToJournal({ source: '차트 퀀트 랩' });
            }
        });
        const barToggleBtn = bar.querySelector('#cql-bar-toggle-btn');
        if (barToggleBtn) barToggleBtn.addEventListener('click', () => { state.barCollapsed = !state.barCollapsed; savePrefs(); renderSummaryBar(); });
        const barResetBtn = bar.querySelector('#cql-bar-reset-all');
        if (barResetBtn) barResetBtn.addEventListener('click', () => applyQuantPreset('reset'));
        const savePreviewBtn = bar.querySelector('#cql-btn-save-preview-preset');
        if (savePreviewBtn) savePreviewBtn.addEventListener('click', () => {
            state._urlPresetPreview = '';
            savePrefs();
            renderSummaryBar();
        });

        // Bind Auto Fib inline control events
        if (state.showAutoFib) {
            const recomputeAndDraw = () => {
                savePrefs();
                state.autoFib = computeAutoFibZones(state.candles);
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') {
                    requestAnimationFrame(() => state.redrawCallback());
                }
            };
            const mSel = bar.querySelector('#cql-fib-mode-sel');
            if (mSel) mSel.addEventListener('change', () => { state.fibMode = mSel.value; recomputeAndDraw(); });
            const dSel = bar.querySelector('#cql-fib-dir-sel');
            if (dSel) dSel.addEventListener('change', () => { state.fibDirMode = dSel.value; recomputeAndDraw(); });
            const beChk = bar.querySelector('#cql-fib-be');
            if (beChk) beChk.addEventListener('change', () => { state.fibMoveBE = beChk.checked; recomputeAndDraw(); });
            const hChk = bar.querySelector('#cql-fib-hist');
            if (hChk) hChk.addEventListener('change', () => { state.fibShowHistory = hChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const dashChk = bar.querySelector('#cql-fib-dash');
            if (dashChk) dashChk.addEventListener('change', () => { state.fibShowDash = dashChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const calcBtn = bar.querySelector('#cql-fib-send-calc');
            if (calcBtn) {
                calcBtn.addEventListener('click', () => {
                    const f = state.autoFib;
                    const tr = f && f.activeTrade;
                    const w = f && f.wave;
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    const minFloor = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));
                    let entry = 0, stop = 0, target = 0;
                    if (tr && tr.dir === 'long') {
                        entry = roundPx(tr.entry);
                        const rawStop = (tr.curSL > 0 && tr.curSL < tr.entry) ? tr.curSL : (tr.initSL || tr.entry * 0.96);
                        stop = roundPx(Math.max(minFloor, rawStop));
                        target = roundPx(tr.tp1);
                    } else if (w && w.bias === 'bull') {
                        const atrNow = computeAtr(state.candles, 14) || (w.bPx * 0.02);
                        entry = roundPx(w.pullback.hi);
                        stop = roundPx(Math.max(minFloor, w.pullback.lo - atrNow * 0.25));
                        target = roundPx(w.bPx);
                    }
                    if (entry > 0 && stop > 0 && stop < entry && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, '자동 피보나치');
                    }
                });
            }
        }

        // Bind Volume S/R inline control events
        if (state.showVolSr) {
            const recomputeVsr = () => {
                savePrefs();
                state.volSr = computeVolumeSr(state.candles);
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') {
                    requestAnimationFrame(() => state.redrawCallback());
                }
            };
            const lSel = bar.querySelector('#cql-vsr-len-sel');
            if (lSel) lSel.addEventListener('change', () => { state.vsrPivotLen = Number(lSel.value) || 5; recomputeVsr(); });
            const vSel = bar.querySelector('#cql-vsr-vol-sel');
            if (vSel) vSel.addEventListener('change', () => { state.vsrVolThresh = Number(vSel.value) || 50; recomputeVsr(); });
            const cSel = bar.querySelector('#cql-vsr-col-sel');
            if (cSel) cSel.addEventListener('change', () => { state.vsrColorScheme = cSel.value; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const mChk = bar.querySelector('#cql-vsr-mid');
            if (mChk) mChk.addEventListener('change', () => { state.vsrShowMid = mChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const fChk = bar.querySelector('#cql-vsr-flip');
            if (fChk) fChk.addEventListener('change', () => { state.vsrShowFlip = fChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const mtfWChk = bar.querySelector('#cql-vsr-mtf');
            if (mtfWChk) mtfWChk.addEventListener('change', () => {
                state.vsrShowMtfWick = mtfWChk.checked;
                savePrefs();
                if (state.vsrShowMtfWick) recomputeMtfWickAsyncIfNeeded();
                else {
                    state.mtfWick = null;
                    renderSummaryBar();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                }
            });
            bar.querySelectorAll('.cql-vsr-mtf-tf').forEach((el) => {
                el.addEventListener('change', () => {
                    const k = el.getAttribute('data-tf');
                    if (k) {
                        state.vsrMtfTfs[k] = el.checked;
                        savePrefs();
                        recomputeMtfWickAsyncIfNeeded();
                    }
                });
            });
            const mStyle = bar.querySelector('#cql-vsr-mtf-style');
            if (mStyle) mStyle.addEventListener('change', () => { state.vsrMtfStyle = mStyle.value; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const mVma = bar.querySelector('#cql-vsr-mtf-vma');
            if (mVma) mVma.addEventListener('change', () => { state.vsrMtfVolMa = Number(mVma.value) || 6; savePrefs(); recomputeMtfWickAsyncIfNeeded(); });
            const mMax = bar.querySelector('#cql-vsr-mtf-max');
            if (mMax) mMax.addEventListener('change', () => { state.vsrMtfMaxPerTf = Number(mMax.value) || 2; savePrefs(); recomputeMtfWickAsyncIfNeeded(); });
            const vsrCalcBtn = bar.querySelector('#cql-vsr-send-calc');
            if (vsrCalcBtn) {
                vsrCalcBtn.addEventListener('click', () => {
                    const v = state.volSr;
                    if (!v || !v.activeSup) return;
                    const floorPx = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    const entry = roundPx(v.lastClose);
                    const stop = roundPx(Math.max(floorPx, v.activeSup.lo));
                    const target = roundPx((v.activeRes && v.activeRes.mid > v.lastClose) ? v.activeRes.mid : (v.lastClose + (v.lastClose - v.activeSup.lo) * 2));
                    if (entry > stop && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, '볼륨 지지·저항');
                    }
                });
            }
        }

        // Bind SMC Structure & Liquidity inline control events
        if (state.showSmc) {
            const recomputeSmc = () => {
                savePrefs();
                state.smc = computeSmcStructure(state.candles, getTfMeta(state.timeframe));
                state.smcSweep = state.smcShowSweep ? computeSmcSweepReversal(state.candles) : null;
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') {
                    requestAnimationFrame(() => state.redrawCallback());
                }
            };
            const redrawOnly = () => {
                savePrefs();
                if (typeof state.redrawCallback === 'function') {
                    requestAnimationFrame(() => state.redrawCallback());
                }
            };
            const lenSel = bar.querySelector('#cql-smc-len-sel');
            if (lenSel) lenSel.addEventListener('change', () => { state.smcSwingLen = Number(lenSel.value) || 10; recomputeSmc(); });
            const stChk = bar.querySelector('#cql-smc-struct');
            if (stChk) stChk.addEventListener('change', () => { state.smcShowStruct = stChk.checked; redrawOnly(); });
            const lqChk = bar.querySelector('#cql-smc-liq');
            if (lqChk) lqChk.addEventListener('change', () => { state.smcShowLiq = lqChk.checked; redrawOnly(); });
            const pdChk = bar.querySelector('#cql-smc-pd');
            if (pdChk) pdChk.addEventListener('change', () => { state.smcShowPd = pdChk.checked; redrawOnly(); });
            const htfChk = bar.querySelector('#cql-smc-htf');
            if (htfChk) htfChk.addEventListener('change', () => { state.smcShowHtf = htfChk.checked; redrawOnly(); });
            const swChk = bar.querySelector('#cql-smc-sweep');
            if (swChk) swChk.addEventListener('change', () => { state.smcShowSweep = swChk.checked; recomputeSmc(); });
            const swMode = bar.querySelector('#cql-smc-sw-mode');
            if (swMode) swMode.addEventListener('change', () => { state.smcSweepMode = swMode.value; recomputeSmc(); });
            const swTgt = bar.querySelector('#cql-smc-sw-tgt');
            if (swTgt) swTgt.addEventListener('change', () => { state.smcSweepTarget = swTgt.value; recomputeSmc(); });
            const swDir = bar.querySelector('#cql-smc-sw-dir');
            if (swDir) swDir.addEventListener('change', () => { state.smcSweepDir = swDir.value; recomputeSmc(); });
            const swSkip = bar.querySelector('#cql-smc-sw-skip');
            if (swSkip) swSkip.addEventListener('change', () => { state.smcSweepShowSkip = swSkip.checked; redrawOnly(); });
            const swBe = bar.querySelector('#cql-smc-sw-be');
            if (swBe) swBe.addEventListener('change', () => { state.smcSweepMoveBE = swBe.checked; recomputeSmc(); });
            const swCalcBtn = bar.querySelector('#cql-smc-sw-calc');
            if (swCalcBtn) {
                swCalcBtn.addEventListener('click', () => {
                    const tr = state.smcSweep && state.smcSweep.selected && state.smcSweep.selected.activeTrade;
                    if (!tr || tr.dir !== 'long') return;
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    const entry = roundPx(tr.entry);
                    // TP1 도달 후 본절 이동(curSL === entry) 상태에서는 initSL을 사용해 데드클릭(0-리스크) 방지
                    const rawStop = (tr.curSL < tr.entry) ? tr.curSL : (tr.initSL < tr.entry ? tr.initSL : tr.entry * 0.96);
                    const stop = roundPx(rawStop);
                    const target = roundPx(tr.tp2);
                    if (entry > stop && target > entry && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, 'SMC 스윕 반전');
                    }
                });
            }
        }

        // Bind Key Level Confluence inline control events
        if (state.showKlc) {
            const recomputeKlc = () => {
                savePrefs();
                state.klc = computeKeyLevelConfluence(state.candles, getTfMeta(state.timeframe), state.isOverseas);
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') {
                    requestAnimationFrame(() => state.redrawCallback());
                }
            };
            const pSel = bar.querySelector('#cql-klc-prof-sel');
            if (pSel) pSel.addEventListener('change', () => { state.klcProfile = pSel.value; recomputeKlc(); });
            const mSel = bar.querySelector('#cql-klc-mode-sel');
            if (mSel) mSel.addEventListener('change', () => { state.klcTradeMode = mSel.value; recomputeKlc(); });
            const dSel = bar.querySelector('#cql-klc-dir-sel');
            if (dSel) dSel.addEventListener('change', () => { state.klcDirMode = dSel.value; recomputeKlc(); });
            const pivSel = bar.querySelector('#cql-klc-piv-sel');
            if (pivSel) pivSel.addEventListener('change', () => { state.klcPivotFormula = pivSel.value; recomputeKlc(); });
            const rnChk = bar.querySelector('#cql-klc-rn');
            if (rnChk) rnChk.addEventListener('change', () => { state.klcRoundNum = rnChk.checked; recomputeKlc(); });
            const snapChk = bar.querySelector('#cql-klc-snap');
            if (snapChk) snapChk.addEventListener('change', () => { state.klcSnapTp2 = snapChk.checked; recomputeKlc(); });
            const tblChk = bar.querySelector('#cql-klc-tbl');
            if (tblChk) tblChk.addEventListener('change', () => { state.klcShowTable = tblChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const klcCalcBtn = bar.querySelector('#cql-klc-send-calc');
            if (klcCalcBtn) {
                klcCalcBtn.addEventListener('click', () => {
                    const k = state.klc;
                    if (!k) return;
                    const tr = k.selected && k.selected.activeTrade;
                    const floorPx = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    let entry = 0, stop = 0, target = 0;
                    if (tr && tr.dir === 'long') {
                        entry = roundPx(tr.entry);
                        const rawStop = (tr.curSL < tr.entry) ? tr.curSL : (tr.initSL < tr.entry ? tr.initSL : tr.entry * 0.96);
                        stop = roundPx(Math.max(floorPx, rawStop));
                        target = roundPx(tr.tp2);
                    } else if (k.nearestSup) {
                        entry = roundPx(k.lastClose);
                        stop = roundPx(Math.max(floorPx, k.nearestSup.lo));
                        target = roundPx((k.nearestRes && k.nearestRes.lo > k.lastClose) ? k.nearestRes.lo : (k.lastClose + (k.lastClose - k.nearestSup.lo) * 2));
                    }
                    if (entry > stop && target > entry && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, '키레벨 합류존');
                    }
                });
            }
        }

        // Bind MTF Matrix quick jump & dock toggle buttons
        if (state.showMtf) {
            const jumpBtn = bar.querySelector('#cql-mtf-jump-btn');
            if (jumpBtn) {
                jumpBtn.addEventListener('click', () => {
                    const host = document.getElementById('cs-mtf-matrix-panel');
                    if (host) host.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
            }
            const dockBtn = bar.querySelector('#cql-mtf-dock-quick');
            if (dockBtn) {
                dockBtn.addEventListener('click', () => {
                    state.mtfLayout = state.mtfLayout === 'dock' ? 'bottom' : 'dock';
                    savePrefs();
                    renderSummaryBar();
                    renderMtfMatrixPanel();
                });
            }
        }

        // Bind Auto Chart Patterns inline control events
        if (state.showAcp) {
            const recomputeAcp = () => {
                savePrefs();
                state.acp = computeAutoPatterns(state.candles);
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const redrawAcpOnly = () => {
                savePrefs();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const fltBtn = bar.querySelector('#cql-acp-filter-btn');
            if (fltBtn) fltBtn.addEventListener('click', openAcpFilterModal);
            const zzSel = bar.querySelector('#cql-acp-zz-sel');
            if (zzSel) zzSel.addEventListener('change', () => { state.acpZzLen = Number(zzSel.value) || 8; recomputeAcp(); });
            const pSel = bar.querySelector('#cql-acp-piv-sel');
            if (pSel) pSel.addEventListener('change', () => { state.acpPivots = Number(pSel.value) || 5; recomputeAcp(); });
            const mSel = bar.querySelector('#cql-acp-max-sel');
            if (mSel) mSel.addEventListener('change', () => { state.acpMaxPatterns = Number(mSel.value) || 6; recomputeAcp(); });
            const extChk = bar.querySelector('#cql-acp-ext');
            if (extChk) extChk.addEventListener('change', () => { state.acpExtend = extChk.checked; redrawAcpOnly(); });
            const zzChk = bar.querySelector('#cql-acp-zz');
            if (zzChk) zzChk.addEventListener('change', () => { state.acpShowZigZag = zzChk.checked; redrawAcpOnly(); });
            const ovChk = bar.querySelector('#cql-acp-ov');
            if (ovChk) ovChk.addEventListener('change', () => { state.acpAvoidOverlap = ovChk.checked; recomputeAcp(); });
            const emaChk = bar.querySelector('#cql-acp-ema');
            if (emaChk) emaChk.addEventListener('change', () => { state.acpShowEma200 = emaChk.checked; redrawAcpOnly(); });
            const acpCalcBtn = bar.querySelector('#cql-acp-send-calc');
            if (acpCalcBtn) {
                acpCalcBtn.addEventListener('click', () => {
                    const a = state.acp;
                    const lat = a && a.latest;
                    if (!lat) return;
                    const floorPx = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    const entry = roundPx(a.lastClose);
                    const stop = roundPx(Math.max(floorPx, lat.curL * 0.992));
                    const estTarget = Math.max(lat.curU + lat.patH * 0.85, a.lastClose + (a.lastClose - stop) * 2);
                    const target = roundPx(estTarget);
                    if (entry > stop && target > entry && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, '오토 차트 패턴');
                    }
                });
            }
        }
        if (state.showTop5) {
            const recomputeTop5 = () => {
                savePrefs();
                state.top5 = computeTop5Pack(state.candles);
                renderSummaryBar();
                renderTop5OscPanel();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const stChk = bar.querySelector('#cql-t5-st');
            if (stChk) stChk.addEventListener('change', () => { state.top5ShowSt = stChk.checked; savePrefs(); renderSummaryBar(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const stSel = bar.querySelector('#cql-t5-st-sel');
            if (stSel) stSel.addEventListener('change', () => { state.top5StPreset = stSel.value; recomputeTop5(); });
            const sqzChk = bar.querySelector('#cql-t5-sqz');
            if (sqzChk) sqzChk.addEventListener('change', () => { state.top5ShowSqz = sqzChk.checked; savePrefs(); renderSummaryBar(); renderTop5OscPanel(); });
            const wvfChk = bar.querySelector('#cql-t5-wvf');
            if (wvfChk) wvfChk.addEventListener('change', () => { state.top5ShowWvf = wvfChk.checked; savePrefs(); renderSummaryBar(); renderTop5OscPanel(); });
            const wvfSel = bar.querySelector('#cql-t5-wvf-sel');
            if (wvfSel) wvfSel.addEventListener('change', () => { state.top5WvfPreset = wvfSel.value; recomputeTop5(); });
            const jumpOsc = bar.querySelector('#cql-t5-jump-osc');
            if (jumpOsc) jumpOsc.addEventListener('click', () => {
                const host = document.getElementById('cs-top5-osc-panel');
                if (host) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
            const t5CalcBtn = bar.querySelector('#cql-t5-send-calc');
            if (t5CalcBtn) {
                t5CalcBtn.addEventListener('click', () => {
                    const t5 = state.top5;
                    if (!t5 || !t5.st || t5.st.lastVal == null) return;
                    const floorPx = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    const entry = roundPx(t5.lastClose);
                    const stop = roundPx(Math.max(floorPx, t5.st.lastVal));
                    const target = roundPx(entry + (entry - stop) * 2.5);
                    if (entry > stop && target > entry && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, '슈퍼트렌드·스퀴즈');
                    }
                });
            }
        }
        if (state.showClassic) {
            const redrawClsMain = () => {
                savePrefs();
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const cIchi = bar.querySelector('#cql-cls-ichi');
            if (cIchi) cIchi.addEventListener('change', () => { state.clsShowIchi = cIchi.checked; redrawClsMain(); });
            const cIchiLn = bar.querySelector('#cql-cls-ichiln');
            if (cIchiLn) cIchiLn.addEventListener('change', () => { state.clsIchiLines = cIchiLn.checked; redrawClsMain(); });
            const cEma5 = bar.querySelector('#cql-cls-ema5');
            if (cEma5) cEma5.addEventListener('change', () => { state.clsShowEma5 = cEma5.checked; redrawClsMain(); });
            const cBb = bar.querySelector('#cql-cls-bb');
            if (cBb) cBb.addEventListener('change', () => { state.clsShowBb = cBb.checked; redrawClsMain(); });
            const cStoch = bar.querySelector('#cql-cls-stoch');
            if (cStoch) cStoch.addEventListener('change', () => { state.clsShowStoch = cStoch.checked; savePrefs(); renderSummaryBar(); renderClassicOscPanel(); });
            const cAdx = bar.querySelector('#cql-cls-adx');
            if (cAdx) cAdx.addEventListener('change', () => { state.clsShowAdx = cAdx.checked; savePrefs(); renderSummaryBar(); renderClassicOscPanel(); });
            const jumpClsOsc = bar.querySelector('#cql-cls-jump-osc');
            if (jumpClsOsc) jumpClsOsc.addEventListener('click', () => {
                const host = document.getElementById('cs-classic-osc-panel');
                if (host) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
            const clsCalcBtn = bar.querySelector('#cql-cls-send-calc');
            if (clsCalcBtn) {
                clsCalcBtn.addEventListener('click', () => {
                    const c = state.classic;
                    if (!c || !c.lastClose) return;
                    const floorPx = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));
                    const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
                    const entry = roundPx(c.lastClose);
                    const n = c.bars - 1;
                    const cands = [];
                    if (c.ichi.spanA[n] != null && c.ichi.spanB[n] != null) cands.push(Math.min(c.ichi.spanA[n], c.ichi.spanB[n]));
                    if (c.ema5.ema21[n] != null) cands.push(c.ema5.ema21[n]);
                    if (c.ema5.ema50[n] != null) cands.push(c.ema5.ema50[n]);
                    if (c.bb.lo[n] != null) cands.push(c.bb.lo[n]);
                    const validStops = cands.filter((p) => p > 0 && p < entry * 0.985 && p > entry * 0.84).sort((a, b) => b - a);
                    const stop = roundPx(validStops.length ? validStops[0] : Math.max(floorPx, entry * 0.95));
                    const target = roundPx(entry + (entry - stop) * 2.0);
                    if (entry > stop && target > entry && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        sendToRiskCalculator(entry, stop, target, '클래식 5종 팩');
                    }
                });
            }
        }
        if (state.showAvwap) {
            const recompAv = () => {
                savePrefs();
                state.avwap = computeAnchoredVwap(state.candles);
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const lenSel = bar.querySelector('#cql-avwap-len-sel');
            if (lenSel) lenSel.addEventListener('change', () => { state.avwapSwingLen = Number(lenSel.value) || 7; recompAv(); });
            const hiChk = bar.querySelector('#cql-avwap-high');
            if (hiChk) hiChk.addEventListener('change', () => { state.avwapShowHigh = hiChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const smaChk = bar.querySelector('#cql-avwap-sma20');
            if (smaChk) smaChk.addEventListener('change', () => { state.avwapShowSma20 = smaChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const mkChk = bar.querySelector('#cql-avwap-mk');
            if (mkChk) mkChk.addEventListener('change', () => { state.avwapShowMarkers = mkChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const bandChk = bar.querySelector('#cql-avwap-bands');
            if (bandChk) bandChk.addEventListener('change', () => { state.avwapShowBands = bandChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
            const avCalcBtn = bar.querySelector('#cql-avwap-send-calc');
            if (avCalcBtn) {
                avCalcBtn.addEventListener('click', () => {
                    const av = state.avwap;
                    if (!av || !(av.lastClose > 0)) return;
                    const _cdA = String((state.stock && state.stock.code) || '').toUpperCase();
                    const _isCrA = _cdA.startsWith('KRW-');
                    const _epsA = _isCrA ? 1e-6 : (state.isOverseas ? 0.0001 : 1);
                    const rPx = (v) => (typeof window.dajavataRoundAssetPrice === 'function'
                        ? window.dajavataRoundAssetPrice(v, { code: _cdA, isUs: state.isOverseas && !_isCrA, isCryptoKrw: _isCrA })
                        : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))));
                    const entry = rPx(av.lastClose);
                    const rawStop = av.lastLowAvwap > 0 && av.lastLowAvwap < av.lastClose
                        ? av.lastLowAvwap * 0.992
                        : av.lastClose * 0.95;
                    const stop = rPx(Math.max(_epsA, rawStop));
                    const risk = Math.max(_epsA, entry - stop);
                    const target = rPx((av.lastHighAvwap > entry + risk) ? av.lastHighAvwap : (entry + risk * 2.2));
                    sendToRiskCalculator(entry, stop, target, '브라이언 섀넌 앵커드 VWAP');
                });
            }
        }
        if (state.showMl) {
            const recompMl = () => {
                savePrefs();
                state.ml = null;
                ensureComputed('showMl');
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const kSel = bar.querySelector('#cql-ml-k-sel');
            if (kSel) kSel.addEventListener('change', () => { state.mlK = Number(kSel.value) || 8; recompMl(); });
            const kChk = bar.querySelector('#cql-ml-kernel');
            if (kChk) kChk.addEventListener('change', () => { state.mlUseKernel = kChk.checked; recompMl(); });
        }
        if (state.showCipher) {
            const jumpCip = bar.querySelector('#cql-cipher-jump-osc');
            if (jumpCip) jumpCip.addEventListener('click', () => {
                const host = document.getElementById('cs-tv-legend-osc-panel');
                if (host) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        }
        if (state.showMdiv) {
            const recompMd = () => {
                savePrefs();
                state.mdiv = null;
                ensureComputed('showMdiv');
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const mSel = bar.querySelector('#cql-mdiv-min-sel');
            if (mSel) mSel.addEventListener('change', () => { state.mdivMin = Number(mSel.value) || 2; recompMd(); });
            const hChk = bar.querySelector('#cql-mdiv-hid');
            if (hChk) hChk.addEventListener('change', () => { state.mdivHidden = hChk.checked; recompMd(); });
        }
        if (state.showAtrend) {
            const bindAt = (sel, key) => {
                const el = bar.querySelector(sel);
                if (el) el.addEventListener('change', () => {
                    state[key] = el.checked;
                    savePrefs();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                });
            };
            bindAt('#cql-at-alpha', 'atShowAlpha');
            bindAt('#cql-at-hull', 'atShowHull');
            bindAt('#cql-at-chand', 'atShowChand');
            bindAt('#cql-at-ppst', 'atShowPivotSt');
            bindAt('#cql-at-ut', 'atShowUtBot');
            const atCalcBtn = bar.querySelector('#cql-at-send-calc');
            if (atCalcBtn) {
                atCalcBtn.addEventListener('click', () => {
                    const ap = state.atrend;
                    if (!ap || !(ap.lastClose > 0)) return;
                    const _cdT = String((state.stock && state.stock.code) || '').toUpperCase();
                    const _isCrT = _cdT.startsWith('KRW-');
                    const _epsT = _isCrT ? 1e-6 : (state.isOverseas ? 0.0001 : 1);
                    const rPx = (v) => (typeof window.dajavataRoundAssetPrice === 'function'
                        ? window.dajavataRoundAssetPrice(v, { code: _cdT, isUs: state.isOverseas && !_isCrT, isCryptoKrw: _isCrT })
                        : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))));
                    const entry = rPx(ap.lastClose);
                    const cands = [ap.lastAlpha, ap.lastChand].filter(v => v > 0 && v < ap.lastClose);
                    const rawStop = cands.length ? Math.max(...cands) * 0.994 : ap.lastClose * 0.95;
                    const stop = rPx(Math.max(_epsT, rawStop));
                    const risk = Math.max(_epsT, entry - stop);
                    const target = rPx(entry + risk * 2.2);
                    sendToRiskCalculator(entry, stop, target, 'AlphaTrend·샹들리에 추세팩');
                });
            }
        }
        if (state.showNw) {
            const recompNw = () => {
                savePrefs();
                state.nw = null;
                ensureComputed('showNw');
                renderSummaryBar();
                if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
            };
            const mSel = bar.querySelector('#cql-nw-mult-sel');
            if (mSel) mSel.addEventListener('change', () => { state.nwMult = Number(mSel.value) || 2.8; recompNw(); });
            const tChk = bar.querySelector('#cql-nw-tl');
            if (tChk) tChk.addEventListener('change', () => { state.nwShowTl = tChk.checked; savePrefs(); if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback()); });
        }
        notifyQuantLabUpdated();
    }

    // =========================================================================
    // Bottom Visual Analysis Tables & Real TP/SL Backtester Data Providers (v97)
    // =========================================================================
    function getBottomAnalysisData() {
        const candles = state.candles || [];
        if (!candles.length) return { activeCount: 0, engines: [], signals: [], levels: [] };
        const isOv = !!state.isOverseas;
        const idxByTime = new Map();
        candles.forEach((c, i) => idxByTime.set(String(c.time), i));

        const engines = [];
        const signals = [];
        const levels = [];
        const addEng = (id, icon, name) => engines.push({ id, icon, name });
        const addSig = (engineId, engineIcon, engineName, idx, time, price, dir, badgeText, logic) => {
            const ix = Number.isFinite(idx) ? idx : idxByTime.get(String(time));
            const c = Number.isFinite(ix) ? candles[ix] : null;
            const resolvedTime = time != null ? time : (c ? c.time : null);
            const resolvedPx = (Number(price) > 0) ? Number(price) : (c ? Number(c.close) : 0);
            if (resolvedTime == null) return;
            signals.push({
                engineId, engineIcon, engineName,
                idx: Number.isFinite(ix) ? ix : -1,
                time: resolvedTime,
                timeText: formatCandleTime(resolvedTime),
                price: resolvedPx,
                priceText: fmtPx(resolvedPx, isOv),
                dir: dir > 0 ? 1 : (dir < 0 ? -1 : 0),
                badgeText: String(badgeText || engineName),
                logic: String(logic || '')
            });
        };
        const addLvl = (engineId, icon, name, bias, statusText, keyLevelsText, detailText) => {
            levels.push({ engineId, icon, name, bias, statusText, keyLevelsText, detailText });
        };

        if (state.showVcp && state.vcp) {
            const v = state.vcp;
            addEng('vcp', '📐', 'VCP 패턴');
            const bias = v.passCnt >= 6 ? 'bull' : (v.passCnt <= 3 ? 'bear' : 'neutral');
            addLvl('vcp', '📐', 'VCP · Stage 2', bias, `${v.passCnt}/${v.totalCrit} 충족${v.isTightening ? ' · 수축' : ''}`, v.pivotPrice ? `피벗 ${fmtPx(v.pivotPrice, isOv)}` : '-', `변동성 수축 ${v.contractions ? v.contractions.length : 0}단계${v.isVolDry ? ' · 거래량 고갈' : ''}`);
            // [v105] VCP 수축 단계 완료 및 피벗/50일선 돌파 타점 추출
            (v.contractions || []).forEach((c) => {
                const cIdx = idxByTime.get(String(c.endTime));
                addSig('vcp', '📐', 'VCP 패턴', cIdx, c.endTime, c.high, 1, `VCP ${c.label} 수축 (-${c.depthPct}%)`, `고점 ${fmtPx(c.high, isOv)}~저점 ${fmtPx(c.low, isOv)} 변동성 수축 완료`);
            });
            if (candles.length >= 20) {
                // [v180 D-27] Strict causal VCP pivot breakouts (zero lookahead from future final pivotPrice)
                const causalVcpHits = collectCausalVcpBreakouts(candles).filter(h => h.idx >= Math.max(1, candles.length - 120));
                causalVcpHits.slice(-3).forEach((h) => {
                    const cBar = candles[h.idx];
                    if (cBar) addSig('vcp', '📐', 'VCP 피벗돌파', h.idx, cBar.time, cBar.close, 1, '🚀 VCP 피벗 돌파', `당시 인과 피벗 종가 상향 돌파`);
                });
            }
            if (!((v.contractions || []).length) && candles.length >= 52 && v.ma50 > 0) {
                const lastI = candles.length - 1;
                addSig('vcp', '📐', 'VCP 추세점검', lastI, candles[lastI].time, candles[lastI].close, v.passCnt >= 6 ? 1 : (v.passCnt <= 3 ? -1 : 0), `Stage2 ${v.passCnt}/${v.totalCrit}`, `피벗 ${fmtPx(v.pivotPrice, isOv)} 대비 ${v.distPivotPct > 0 ? '+' : ''}${v.distPivotPct}%`);
            }
        }
        if (state.showOneil && state.oneil) {
            const o = state.oneil;
            addEng('oneil', '🛡️', '오닐 FTD·분배');
            const bias = o.activeDist25 >= 5 ? 'bear' : (o.latestFtd ? 'bull' : 'neutral');
            addLvl('oneil', '🛡️', '오닐 분배·FTD', bias, `분배일 ${o.activeDist25}회${o.latestFtd ? ' · ★FTD 포착' : ''}`, o.latestFtd ? `FTD ${fmtPx(o.latestFtd.price, isOv)}` : '-', `최근 25봉 기관 분배일 ${o.activeDist25}회 (5회↑ 경계)`);
            (o.ftdDays || []).slice(-6).forEach(d => addSig('oneil', '🛡️', '오닐 FTD', d.idx, d.time, d.price, 1, '★ FTD 바닥확인', '조정 후 4~10봉 내 거래량 동반 +1.5%↑ 반등'));
            (o.distDays || []).slice(-4).forEach(d => addSig('oneil', '🛡️', '오닐 분배', d.idx, d.time, d.price, -1, 'D 분배일', '거래량 증가 동반 -0.2%↓ 하락'));
        }
        if (state.showStockbee && state.stockbee) {
            const s = state.stockbee;
            addEng('stockbee', '🚀', 'Stockbee MB·EP');
            const bias = s.totalCount > 0 ? 'bull' : 'neutral';
            addLvl('stockbee', '🚀', 'Stockbee MB·EP', bias, `누적 ${s.totalCount}회`, s.avg5 != null ? `5봉 평균 ${s.avg5 >= 0 ? '+' : ''}${s.avg5.toFixed(1)}%` : '-', `20봉 평균 ${s.avg20 != null ? `${s.avg20 >= 0 ? '+' : ''}${s.avg20.toFixed(1)}%` : '-'}`);
            (s.events || []).slice(-8).forEach(e => {
                const isEp = String(e.type || '').toUpperCase() === 'EP';
                addSig('stockbee', '🚀', 'Stockbee', e.idx, e.time, e.price, e.dir === 'down' || e.type === '4down' ? -1 : 1, e.label || (isEp ? '⚡ EP 돌파' : '🚀 MB 버스트'), isEp ? '대량거래 갭/박스권 돌파(EP)' : '거래량 폭발 +4%↑ 모멘텀 버스트');
            });
        }
        if (state.showScorecard && state.scorecard) {
            const sc = state.scorecard;
            addEng('score', '📊', '4축 스코어');
            const bias = sc.total >= 65 ? 'bull' : (sc.total <= 40 ? 'bear' : 'neutral');
            addLvl('score', '📊', '4축 정량 스코어', bias, `${sc.total}/100점`, `ATR ${sc.atrPct}% · 50선 ${sc.extFrom50 >= 0 ? '+' : ''}${sc.extFrom50}%`, `추세·돌파·안정·수급 4축 정량 합산`);
            // [v105] 4축 스코어 추세·수급 전환 타점 + 현재 구간 정량 체크포인트 추출
            const scEvents = [];
            const startI = Math.max(51, candles.length - 180);
            for (let i = startI; i < candles.length; i++) {
                const p20 = smaAt(candles, i - 1, 20), p50 = smaAt(candles, i - 1, 50);
                const c20 = smaAt(candles, i, 20), c50 = smaAt(candles, i, 50);
                if (p20 != null && p50 != null && c20 != null && c50 != null) {
                    if (p20 <= p50 && c20 > c50) {
                        scEvents.push({ idx: i, dir: 1, badge: '4축 추세 골든(20/50)', logic: '20봉·50봉 중기 추세 상향 전환' });
                    } else if (p20 >= p50 && c20 < c50) {
                        scEvents.push({ idx: i, dir: -1, badge: '4축 추세 데드(20/50)', logic: '20봉·50봉 중기 추세 하향 전환' });
                    }
                }
            }
            scEvents.slice(-5).forEach((ev) => addSig('score', '📊', '4축 스코어', ev.idx, candles[ev.idx].time, candles[ev.idx].close, ev.dir, ev.badge, ev.logic));
            const lastIdxSc = candles.length - 1;
            const scDir = sc.total >= 65 ? 1 : (sc.total <= 40 ? -1 : 0);
            addSig('score', '📊', '4축 스코어', lastIdxSc, candles[lastIdxSc].time, candles[lastIdxSc].close, scDir, `4축 ${sc.total}/100점 (${scDir > 0 ? '강세권' : (scDir < 0 ? '약세권' : '중립권')})`, `추세·돌파·변동성·수급 합산 · 50선 이격 ${sc.extFrom50 >= 0 ? '+' : ''}${sc.extFrom50}%`);
        }
        if (state.showAutoFib && state.autoFib) {
            const f = state.autoFib;
            addEng('fib', '🌀', '자동 피보나치');
            const w = f.wave;
            const bias = w ? (w.bias === 'bull' ? 'bull' : 'bear') : 'neutral';
            const lvlTxt = w && w.pullback ? `눌림 ${fmtPx(w.pullback.lo, isOv)}~${fmtPx(w.pullback.hi, isOv)}` : '-';
            addLvl('fib', '🌀', '자동 피보나치', bias, w ? `${w.bias === 'bull' ? '상승 파동' : '하락 파동'} · ${w.pbState}` : '파동 탐색', lvlTxt, `확정 시그널 ${(f.allSignals || f.signals || []).length}건`);
            (f.allSignals || f.signals || []).slice(-8).forEach(s => {
                const isSh = s.dir === 'short' || s.dir === 'bear' || s.type === 'sell';
                addSig('fib', '🌀', '자동 피보나치', s.idx, s.time, s.price, isSh ? -1 : 1, s.label || (isSh ? '피보 과열/저항' : '피보 눌림 반등'), 'ATR 파동 0.5~0.618/1.618 마감봉 반응 확정');
            });
        }
        if (state.showVolSr && state.volSr) {
            const v = state.volSr;
            addEng('vsr', '🧱', '볼륨 지지·저항');
            const bias = v.supNear ? 'bull' : (v.resNear ? 'bear' : 'neutral');
            const rTxt = v.activeRes ? `저항 ${fmtPx(v.activeRes.lo, isOv)}` : '저항 -';
            const sTxt = v.activeSup ? `지지 ${fmtPx(v.activeSup.hi, isOv)}` : '지지 -';
            addLvl('vsr', '🧱', '볼륨 지지·저항', bias, v.supNear ? '지지대 근접' : (v.resNear ? '저항대 근접' : '구간 중립'), `${sTxt} / ${rTxt}`, `거래량 상위 ${state.vsrVolThresh}%↑ 피벗 매물대`);
            (v.diamonds || []).slice(-6).forEach(d => addSig('vsr', '🧱', '볼륨 S/R', d.idx, d.time, d.price, d.kind === 'sup' ? 1 : -1, d.kind === 'sup' ? '◆ 지지 리테스트' : '◆ 저항 리테스트', '대량거래 매물대 터치 후 반전 반응'));
        }
        if (state.showSmc && state.smc) {
            const sm = state.smc;
            addEng('smc', '🏛️', 'SMC 구조·유동성');
            const bias = sm.trend === 1 ? 'bull' : (sm.trend === -1 ? 'bear' : 'neutral');
            const pdTxt = sm.pd ? `${sm.pd.zoneKey === 'discount' ? '할인권' : (sm.pd.zoneKey === 'premium' ? '프리미엄' : '균형')} (EQ ${fmtPx(sm.pd.eq, isOv)})` : '-';
            addLvl('smc', '🏛️', 'SMC 구조·유동성', bias, sm.trend === 1 ? '상승 BOS 구조' : (sm.trend === -1 ? '하락 BOS 구조' : '중립'), pdTxt, `BOS·CHoCH ${(sm.breaks || []).length}건 · 스윕 ${state.smcSweep && state.smcSweep.selected ? (state.smcSweep.selected.signals || []).length : 0}건`);
            (sm.breaks || []).slice(-6).forEach(b => addSig('smc', '🏛️', 'SMC 구조', b.toIdx, b.toTime, b.price, b.dir === 'bull' ? 1 : -1, `${b.type || 'BOS'} ${b.dir === 'bull' ? '상승' : '하락'}`, b.type === 'CHoCH' ? '시장 추세 성격 전환(CHoCH)' : '기존 추세 구조 돌파(BOS)'));
            if (state.smcSweep && state.smcSweep.selected) {
                (state.smcSweep.selected.signals || []).slice(-6).forEach(s => {
                    const isSh = s.dir === 'short' || s.dir === 'bear';
                    addSig('smc', '🏛️', 'SMC 스윕', s.idx, s.time, s.poolPrice, isSh ? -1 : 1, isSh ? 'BSL 고점 스윕' : 'SSL 저점 스윕', `유동성 꼬리 이탈 후 종가 회복 (흡수 ${s.score || 0}점)`);
                });
            }
        }
        if (state.showKlc && state.klc) {
            const k = state.klc;
            addEng('klc', '🎯', '키레벨 합류존');
            const bias = k.nearestSup && (!k.nearestRes || Math.abs(k.lastClose - k.nearestSup.hi) <= Math.abs(k.nearestRes.lo - k.lastClose)) ? 'bull' : 'neutral';
            const kTxt = `${k.nearestSup ? `지지 ${fmtPx(k.nearestSup.hi, isOv)}` : '지지 -'} / ${k.nearestRes ? `저항 ${fmtPx(k.nearestRes.lo, isOv)}` : '저항 -'}`;
            addLvl('klc', '🎯', '키레벨 합류존', bias, `활성 합류존 ${(k.zones || []).length}개`, kTxt, `다중 근거(전주/전월·피벗·라운드넘버) 합류 구간`);
            if (k.selected) {
                (k.selected.allSignals || k.selected.signals || []).slice(-8).forEach(s => {
                    const isSh = s.dir === 'short' || s.dir === 'bear' || s.side === 'short';
                    addSig('klc', '🎯', '키레벨 합류', s.idx, s.time, s.price, isSh ? -1 : 1, `KLC ${s.kind || '반응'} ${isSh ? '저항' : '지지'}`, `다중 키레벨 합류존 마감봉 반응 (${s.score || 0}점)`);
                });
            }
        }
        if (state.showMtf && state.mtf && !state.mtf.insufficient) {
            const m = state.mtf;
            addEng('mtf', '🧩', 'MTF 매트릭스');
            const rsiVal = m.vals && m.vals.rsi ? m.vals.rsi.closed : null;
            const macdVal = m.vals && m.vals.macd ? m.vals.macd.closed : null;
            const bias = (macdVal != null && macdVal > 0) ? 'bull' : ((macdVal != null && macdVal < 0) ? 'bear' : 'neutral');
            addLvl('mtf', '🧩', `MTF (${m.effectiveTf || '상위'})`, bias, `상위 RSI ${rsiVal != null ? Number(rsiVal).toFixed(1) : '-'}`, `MACD ${macdVal != null ? Number(macdVal).toFixed(2) : '-'}`, '상위 시간대 6분할 추세·모멘텀 동조화');
            // [v105 / v106 B-01 / v108 H-01] MTF 상위 시간대 MACD 골든/데드 교차 + RSI 다이버전스 타점 추출 (주/월봉 말일 매핑·lookahead 차단)
            const htfCs = Array.isArray(m.candles) ? m.candles : [];
            const mapHtfToMain = (hIdx) => {
                const hc = htfCs[hIdx];
                if (!hc) return null;
                const mappedIdx = mapHtfCandleToMainIdx(candles, idxByTime, htfCs, hIdx, m.effectiveTf);
                if (mappedIdx < 0 || !candles[mappedIdx]) return null;
                return { idx: mappedIdx, time: candles[mappedIdx].time, price: Number(hc.close) || candles[mappedIdx].close };
            };
            (m.macdCrosses || []).slice(-5).forEach((cr) => {
                const mapped = mapHtfToMain(cr.idx);
                if (!mapped) return;
                const isBull = cr.type === 'gold';
                addSig('mtf', '🧩', `MTF (${m.effectiveTf || '상위'})`, mapped.idx, mapped.time, mapped.price, isBull ? 1 : -1, isBull ? `MTF MACD 골든 (${m.effectiveTf || '상위'})` : `MTF MACD 데드 (${m.effectiveTf || '상위'})`, `${m.effectiveTf || '상위'} MACD 시그널 ${isBull ? '상향' : '하향'} 교차${cr.aboveZero ? ' (0선 위)' : ' (0선 아래)'}`);
            });
            (m.rsiDivs || []).slice(-3).forEach((dv) => {
                const mapped = mapHtfToMain(dv.i2);
                if (!mapped) return;
                const isBull = dv.type === 'bull';
                addSig('mtf', '🧩', `MTF RSI (${m.effectiveTf || '상위'})`, mapped.idx, mapped.time, mapped.price, isBull ? 1 : -1, isBull ? 'MTF RSI 상승 다이버전스' : 'MTF RSI 하락 다이버전스', `상위 RSI ${Number(dv.r1 || 0).toFixed(1)} → ${Number(dv.r2 || 0).toFixed(1)} 추세 반전 괴리`);
            });
        }
        if (state.showAcp && state.acp) {
            const a = state.acp;
            addEng('acp', '🔺', '오토 패턴');
            const lat = a.latest;
            const emaDir = a.emaBias === 'above' ? 'bull' : (a.emaBias === 'below' ? 'bear' : 'neutral');
            const bias = lat ? (lat.statusTone === 'bull' ? 'bull' : (lat.statusTone === 'bear' ? 'bear' : emaDir)) : emaDir;
            const acpStatus = lat ? `${lat.name}${lat.statusText ? ` · ${lat.statusText}` : ''}` : '패턴 탐색 중';
            const acpLevels = (lat && lat.curU != null && lat.curL != null) ? `상단 ${fmtPx(lat.curU, isOv)} / 하단 ${fmtPx(lat.curL, isOv)}` : '-';
            const acpEmaTxt = a.emaBias === 'above' ? '상방' : (a.emaBias === 'below' ? '하방' : '미계산');
            addLvl('acp', '🔺', '오토 패턴(13종)', bias, acpStatus, acpLevels, `탐지 패턴 ${(a.patterns || []).length}개 · EMA200 ${acpEmaTxt}`);
            // [v105] 오토 패턴 13종 개별 패턴 돌파/이탈 및 패턴 완성 타점 추출
            (a.patterns || []).slice(-6).forEach((pt) => {
                const projEnd = Math.min(candles.length - 1, pt.x1 + Math.max(28, pt.dx || 20));
                let brkIdx = -1;
                let brkDir = 0;
                for (let k = pt.x1 + 1; k <= projEnd; k++) {
                    const uAt = pt.upLine && typeof pt.upLine.at === 'function' ? pt.upLine.at(k) : null;
                    const lAt = pt.loLine && typeof pt.loLine.at === 'function' ? pt.loLine.at(k) : null;
                    const cl = Number(candles[k].close) || 0;
                    if (uAt != null && cl > uAt) { brkIdx = k; brkDir = 1; break; }
                    if (lAt != null && cl < lAt) { brkIdx = k; brkDir = -1; break; }
                }
                if (brkIdx >= 0 && candles[brkIdx]) {
                    addSig('acp', '🔺', '오토 패턴', brkIdx, candles[brkIdx].time, candles[brkIdx].close, brkDir, `${brkDir > 0 ? '▲' : '▼'} ${pt.name} ${brkDir > 0 ? '상단 돌파' : '하단 이탈'}`, `${pt.dx || 0}봉 수렴 패턴 경계선 종가 ${brkDir > 0 ? '상향 돌파' : '하향 이탈'}`);
                } else if (pt.x1 >= 0 && candles[pt.x1]) {
                    const pDir = pt.bias === 'bull' ? 1 : (pt.bias === 'bear' ? -1 : 0);
                    addSig('acp', '🔺', '오토 패턴', pt.x1, candles[pt.x1].time, candles[pt.x1].close, pDir, `🔺 ${pt.name} 완성`, `패턴 내부 진행 중 (${pt.dx || 0}봉 구간) · 경계선 돌파 주시`);
                }
            });
        }
        if (state.showTop5 && state.top5) {
            const t5 = state.top5;
            addEng('top5', '⚡', '슈퍼트렌드·스퀴즈');
            const stBull = t5.st && t5.st.lastDir > 0;
            addLvl('top5', '⚡', '슈퍼트렌드·스퀴즈', stBull ? 'bull' : 'bear', `${stBull ? '상승 추세' : '하락 추세'} · ${t5.sqz ? t5.sqz.statusText : ''}`, t5.st && t5.st.lastVal ? `ST 기준 ${fmtPx(t5.st.lastVal, isOv)}` : '-', `VixFix ${t5.wvf ? t5.wvf.latestVal : '-'}${t5.wvf && t5.wvf.nowExtreme ? ' (🟢 공포극단)' : ''}`);
            if (t5.st && Array.isArray(t5.st.dir)) {
                const flips = [];
                for (let i = 1; i < t5.st.dir.length; i++) {
                    if (t5.st.dir[i] && t5.st.dir[i - 1] && t5.st.dir[i] !== t5.st.dir[i - 1]) {
                        flips.push({ idx: i, dir: t5.st.dir[i] > 0 ? 1 : -1 });
                    }
                }
                flips.slice(-6).forEach(fl => addSig('top5', '⚡', '슈퍼트렌드', fl.idx, candles[fl.idx].time, candles[fl.idx].close, fl.dir, fl.dir > 0 ? 'ST 상승 전환' : 'ST 하락 전환', 'ATR 동적 트레일링 추세선 돌파 전환'));
            }
        }
        if (state.showClassic && state.classic) {
            const cl = state.classic;
            addEng('classic', '📚', '클래식 팩');
            const al = cl.ema5 ? String(cl.ema5.align || '') : '';
            const bias = al.includes('정배열') ? 'bull' : (al.includes('역배열') ? 'bear' : 'neutral');
            let lastEma200 = null;
            if (cl.ema5 && Array.isArray(cl.ema5.ema200)) {
                for (let k = cl.ema5.ema200.length - 1; k >= 0; k--) {
                    if (cl.ema5.ema200[k] != null && Number.isFinite(Number(cl.ema5.ema200[k]))) {
                        lastEma200 = Number(cl.ema5.ema200[k]);
                        break;
                    }
                }
            }
            const fmtNum1 = (val) => (val != null && Number.isFinite(Number(val))) ? Number(val).toFixed(1) : '-';
            const stochTxt = cl.stoch ? `${fmtNum1(cl.stoch.lastK)}/${fmtNum1(cl.stoch.lastD)}` : '-';
            const adxTxt = cl.adx ? fmtNum1(cl.adx.curAdx) : '-';
            addLvl('classic', '📚', '클래식 5종 팩', bias, `${al || '혼조'} · 일목 ${cl.ichi ? cl.ichi.pos : '-'}`, lastEma200 != null ? `EMA200 ${fmtPx(lastEma200, isOv)}` : '-', `스토캐스틱 ${stochTxt} · ADX ${adxTxt}`);
            // [v105] 클래식 5종 팩: 스토캐스틱 골든/데드 + 일목 구름대 돌파 + EMA200 교차 타점 추출
            if (cl.stoch && Array.isArray(cl.stoch.crosses)) {
                cl.stoch.crosses.slice(-4).forEach((cr) => {
                    if (!candles[cr.idx]) return;
                    const isBull = cr.type === 'gold';
                    addSig('classic', '📚', '클래식 스토캐스틱', cr.idx, candles[cr.idx].time, candles[cr.idx].close, isBull ? 1 : -1, isBull ? '스토캐스틱 과매도 골든' : '스토캐스틱 과매수 데드', `Stoch %K ${Number(cr.val || 0).toFixed(1)} ${isBull ? '과매도권 상향 교차' : '과매수권 하향 교차'}`);
                });
            }
            if (cl.ichi && Array.isArray(cl.ichi.spanA) && Array.isArray(cl.ichi.spanB)) {
                const icHits = [];
                const stI = Math.max(1, candles.length - 180);
                for (let k = stI; k < candles.length; k++) {
                    const pA = cl.ichi.spanA[k - 1], pB = cl.ichi.spanB[k - 1];
                    const cA = cl.ichi.spanA[k], cB = cl.ichi.spanB[k];
                    if (pA == null || pB == null || cA == null || cB == null) continue;
                    const pTop = Math.max(pA, pB), pBot = Math.min(pA, pB);
                    const cTop = Math.max(cA, cB), cBot = Math.min(cA, cB);
                    const pCl = Number(candles[k - 1].close) || 0, cCl = Number(candles[k].close) || 0;
                    if (pCl <= pTop && cCl > cTop) icHits.push({ idx: k, dir: 1, badge: '일목 구름대 상향 돌파', logic: `선행스팬 상단(${fmtPx(cTop, isOv)}) 돌파 마감` });
                    else if (pCl >= pBot && cCl < cBot) icHits.push({ idx: k, dir: -1, badge: '일목 구름대 하향 이탈', logic: `선행스팬 하단(${fmtPx(cBot, isOv)}) 이탈 마감` });
                }
                icHits.slice(-3).forEach((h) => addSig('classic', '📚', '클래식 일목균형표', h.idx, candles[h.idx].time, candles[h.idx].close, h.dir, h.badge, h.logic));
            }
            if (cl.ema5 && Array.isArray(cl.ema5.ema200)) {
                const eHits = [];
                const stI = Math.max(1, candles.length - 180);
                for (let k = stI; k < candles.length; k++) {
                    const pE = cl.ema5.ema200[k - 1], cE = cl.ema5.ema200[k];
                    if (pE == null || cE == null) continue;
                    const pCl = Number(candles[k - 1].close) || 0, cCl = Number(candles[k].close) || 0;
                    if (pCl <= pE && cCl > cE) eHits.push({ idx: k, dir: 1, badge: 'EMA200 상향 돌파', logic: `장기 추세선 EMA200(${fmtPx(cE, isOv)}) 돌파` });
                    else if (pCl >= pE && cCl < cE) eHits.push({ idx: k, dir: -1, badge: 'EMA200 하향 이탈', logic: `장기 추세선 EMA200(${fmtPx(cE, isOv)}) 이탈` });
                }
                eHits.slice(-2).forEach((h) => addSig('classic', '📚', '클래식 EMA200', h.idx, candles[h.idx].time, candles[h.idx].close, h.dir, h.badge, h.logic));
            }
        }
        if (state.showAvwap && state.avwap) {
            const av = state.avwap;
            addEng('avwap', '⚓', '앵커드 VWAP');
            const bias = av.slopeNow === 'rising' && av.distPct >= 0 ? 'bull' : (av.slopeNow === 'falling' ? 'bear' : 'neutral');
            addLvl('avwap', '⚓', '섀넌 앵커드 VWAP', bias, `${av.slopeLabel} (${av.distPct >= 0 ? '+' : ''}${av.distPct.toFixed(2)}%)`, `지지 ${fmtPx(av.lastLowAvwap, isOv)}${av.lastHighAvwap > 0 ? ` / 고점 ${fmtPx(av.lastHighAvwap, isOv)}` : ''}`, av.isPinch ? '🔥 Pinch 수렴 압축(돌파 임박)' : `Higher-Low 기준 ${av.lowAnchor ? formatCandleTime(av.lowAnchor.time) : '-'}`);
            const avSigSrc = (av.allSignals && av.allSignals.length) ? av.allSignals : (av.signals || av.allEntrySignals || []);
            avSigSrc.slice(-10).forEach(s => {
                const isAvBear = s.dir === -1 || s.kind === 'fail_stop' || s.kind === 'close_exit' || s.kind === 'stop' || s.kind === 'exit';
                addSig('avwap', '⚓', '앵커드 VWAP', s.idx, s.time, s.price, isAvBear ? -1 : 1, s.label || (isAvBear ? 'AVWAP 이탈' : 'AVWAP 안착'), '브라이언 섀넌 5단계 AVWAP 거래량·가격 타점');
            });
        }
        if (state.showMl && state.ml) {
            const ml = state.ml;
            addEng('ml', '🤖', '로렌츠 ML');
            const bias = ml.lastDir > 0 ? 'bull' : (ml.lastDir < 0 ? 'bear' : 'neutral');
            addLvl('ml', '🤖', `로렌츠 ML (k=${state.mlK})`, bias, `${ml.lastDir > 0 ? '매수 우위' : (ml.lastDir < 0 ? '매도 우위' : '중립')} (점수 ${ml.lastPred >= 0 ? '+' : ''}${ml.lastPred})`, `RQ 커널 ${fmtPx(ml.lastKernel, isOv)} (${ml.kernelRising ? '↗' : '↘'})`, `5차원 로렌츠 거리 k-NN · 누적 전환 ${ml.totalSignals}회`);
            (ml.signals || []).slice(-8).forEach(s => addSig('ml', '🤖', '로렌츠 ML', s.idx, s.time, s.price, s.dir, s.label, `k=${state.mlK} 유사 패턴 합의 점수 ${s.score >= 0 ? '+' : ''}${s.score}`));
        }
        if (state.showCipher && state.cipher) {
            const cp = state.cipher;
            addEng('cipher', '🌊', '웨이브·사이퍼B');
            const bias = cp.lastQqeDir > 0 ? 'bull' : (cp.lastQqeDir < 0 ? 'bear' : 'neutral');
            addLvl('cipher', '🌊', '웨이브·사이퍼B·QQE', bias, `WT ${cp.lastWt1.toFixed(1)} / MFI ${cp.lastMf >= 0 ? '+' : ''}${cp.lastMf.toFixed(1)}`, `QQE ${cp.lastQqe >= 0 ? '+' : ''}${cp.lastQqe.toFixed(1)}`, cp.lastQqeDir > 0 ? 'QQE 매수 모멘텀 우위' : (cp.lastQqeDir < 0 ? 'QQE 매도 모멘텀 우위' : 'QQE 회색 횡보 필터'));
            (cp.signals || []).slice(-8).forEach(s => addSig('cipher', '🌊', '웨이브·사이퍼B', s.idx, s.time, s.price, s.dir, s.label, `WaveTrend ${s.wt != null ? s.wt.toFixed(1) : ''} 과매도/과매수 교차`));
        }
        if (state.showMdiv && state.mdiv) {
            const md = state.mdiv;
            addEng('mdiv', '🔀', '10종 다이버전스');
            const bias = md.latest ? (md.latest.dir > 0 ? 'bull' : 'bear') : 'neutral';
            addLvl('mdiv', '🔀', `10종 다이버전스 (${state.mdivMin}종↑)`, bias, `상승 ${md.bullCount}회 · 하락 ${md.bearCount}회`, md.latest ? `최근 ${fmtPx(md.latest.price, isOv)}` : '-', md.latest ? md.latest.label : '최근 구간 다이버전스 없음');
            (md.divergences || []).slice(-8).forEach(d => addSig('mdiv', '🔀', '10종 다이버전스', d.idx, d.time, d.price, d.dir, d.label, `합의 지표: ${(d.names || []).join('·')}`));
        }
        if (state.showAtrend && state.atrend) {
            const ap = state.atrend;
            addEng('atrend', '🎯', '알파·헐·샹들리에');
            const bias = (ap.alphaBull && ap.hullBull) ? 'bull' : ((!ap.alphaBull && !ap.hullBull) ? 'bear' : 'neutral');
            addLvl('atrend', '🎯', '알파·헐·샹들리에', bias, `Alpha ${ap.alphaBull ? '↗ 상승' : '↘ 하락'} · Hull ${ap.hullBull ? '상승' : '하락'}`, `Alpha ${fmtPx(ap.lastAlpha, isOv)} / 샹들리에 ${fmtPx(ap.lastChand, isOv)}`, 'MFI+ATR 동적 추세선 및 샹들리에 트레일링 스탑');
            (ap.alphaSignals || []).slice(-6).forEach(s => addSig('atrend', '🎯', '알파트렌드', s.idx, s.time, s.price, s.dir, s.label, 'AlphaTrend(2봉 lag) 골든/데드 교차'));
            if (state.atShowUtBot) {
                (ap.utSignals || []).slice(-4).forEach(s => addSig('atrend', '🎯', 'UT Bot', s.idx, s.time, s.price, s.dir, s.label, 'UT Bot ATR 트레일링 스탑 돌파'));
            }
        }
        if (state.showNw && state.nw) {
            const nw = state.nw;
            addEng('nw', '📈', '커널 회귀 밴드');
            const bias = nw.posLabel === '하단 과매도권' ? 'bull' : (nw.posLabel === '상단 과열권' ? 'bear' : 'neutral');
            addLvl('nw', '📈', `커널 밴드 (${nw.mult}×)`, bias, nw.posLabel, `상단 ${fmtPx(nw.lastUpper, isOv)} / 하단 ${fmtPx(nw.lastLower, isOv)}`, `중심 커널 ${fmtPx(nw.lastMid, isOv)} (Non-Repainting)`);
            (nw.signals || []).slice(-6).forEach(s => addSig('nw', '📈', '커널 밴드', s.idx, s.time, s.price, s.dir, s.label, `MAE ${nw.mult}× 엔벨로프 극단 터치 후 반전`));
            if (state.nwShowTl) {
                (nw.breaks || []).slice(-4).forEach(b => addSig('nw', '📈', '추세선 돌파', b.idx, b.time, b.price, b.dir, b.label, 'LuxAlgo 자동 피벗 추세선 종가 돌파'));
            }
        }

        signals.sort((a, b) => (b.idx - a.idx));
        return {
            activeCount: engines.length,
            engines,
            signals: signals.slice(0, 48),
            allSignals: signals,
            levels
        };
    }

    function toEpochSec(t) {
        if (t == null) return NaN;
        if (typeof t === 'number') {
            return Number.isFinite(t) ? (t > 1e12 ? Math.floor(t / 1000) : t) : NaN;
        }
        if (typeof t === 'object' && t.year != null && t.month != null && t.day != null) {
            const ms = Date.UTC(Number(t.year), Number(t.month) - 1, Number(t.day));
            return Number.isFinite(ms) ? Math.floor(ms / 1000) : NaN;
        }
        const s = String(t).trim();
        if (!s) return NaN;
        if (/^-?\d+(\.\d+)?$/.test(s)) {
            const n = Number(s);
            return Number.isFinite(n) ? (n > 1e12 ? Math.floor(n / 1000) : n) : NaN;
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
            const ms = Date.parse(s + 'T00:00:00Z');
            return Number.isFinite(ms) ? Math.floor(ms / 1000) : NaN;
        }
        const ms = Date.parse(s);
        return Number.isFinite(ms) ? Math.floor(ms / 1000) : NaN;
    }

    function computeHtfPeriodEndEpoch(hc, htfTf) {
        if (!hc) return NaN;
        if (hc.endTime != null) {
            const endEp = toEpochSec(hc.endTime);
            if (Number.isFinite(endEp)) return endEp;
        }
        const startEp = toEpochSec(hc.time);
        if (!Number.isFinite(startEp)) return NaN;
        const tf = String(htfTf || '').trim().toUpperCase();
        if (tf === '1W' || tf === 'WEEK' || tf === 'WEEKCANDLE') {
            return startEp + 6 * 86400 + 86399;
        }
        if (tf === '1M' || tf === 'MONTH' || tf === 'MONTHCANDLE') {
            const dt = new Date(startEp * 1000);
            const monthEndMs = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0, 23, 59, 59);
            return Number.isFinite(monthEndMs) ? Math.floor(monthEndMs / 1000) : startEp;
        }
        if (tf === '1Y' || tf === 'YEAR' || tf === 'YEARCANDLE') {
            const dt = new Date(startEp * 1000);
            const yearEndMs = Date.UTC(dt.getUTCFullYear(), 11, 31, 23, 59, 59);
            return Number.isFinite(yearEndMs) ? Math.floor(yearEndMs / 1000) : startEp;
        }
        if (tf === '1D' || tf === 'DAY' || tf === 'DAYCANDLE') {
            return startEp + 86399;
        }
        if (tf === '60M' || tf === '1H') {
            return startEp + 3599;
        }
        return startEp;
    }

    function mapHtfCandleToMainIdx(candles, idxByTime, htfCs, hIdx, htfTf) {
        const hc = htfCs && htfCs[hIdx];
        if (!hc || !Array.isArray(candles) || !candles.length) return -1;
        const tfNorm = String(htfTf || '').trim().toUpperCase();
        const isSameTf = tfNorm === 'CUR';
        if (isSameTf && idxByTime) {
            const exact = idxByTime.get(String(hc.time));
            if (Number.isFinite(exact)) return exact;
        }
        const periodEndEpoch = computeHtfPeriodEndEpoch(hc, htfTf);
        if (Number.isFinite(periodEndEpoch)) {
            const firstEpoch = toEpochSec(candles[0].time);
            if (Number.isFinite(firstEpoch) && periodEndEpoch < firstEpoch) return -1;
            for (let k = candles.length - 1; k >= 0; k--) {
                const cEpoch = toEpochSec(candles[k].time);
                if (Number.isFinite(cEpoch)) {
                    if (cEpoch <= periodEndEpoch) return k;
                }
            }
            return -1;
        }
        const refKey = String(hc.endTime != null ? hc.endTime : hc.time);
        if (idxByTime) {
            const exactFallback = idxByTime.get(refKey);
            if (Number.isFinite(exactFallback)) return exactFallback;
        }
        if (refKey < String(candles[0].time)) return -1;
        for (let k = candles.length - 1; k >= 0; k--) {
            if (String(candles[k].time) <= refKey) return k;
        }
        return -1;
    }

    function collectCausalVcpBreakouts(candles) {
        const out = [];
        if (!Array.isArray(candles) || candles.length < 28) return out;
        for (let i = 22; i < candles.length - 1; i++) {
            let hi20 = -Infinity, lo20 = Infinity, hi5 = -Infinity, lo5 = Infinity;
            for (let k = i - 20; k < i; k++) {
                const h = Number(candles[k].high) || Number(candles[k].close) || 0;
                const l = Number(candles[k].low) || Number(candles[k].close) || 0;
                if (h > hi20) hi20 = h;
                if (l > 0 && l < lo20) lo20 = l;
                if (k >= i - 5) {
                    if (h > hi5) hi5 = h;
                    if (l > 0 && l < lo5) lo5 = l;
                }
            }
            if (!(lo20 > 0) || !(lo5 > 0) || !(hi20 > lo20)) continue;
            const range20Pct = (hi20 - lo20) / lo20;
            const range5Pct = (hi5 - lo5) / lo5;
            const isTight = range5Pct <= 0.085 || (range20Pct > 0 && range5Pct <= range20Pct * 0.55);
            if (!isTight) continue;
            const cl = Number(candles[i].close) || 0;
            const prevCl = Number(candles[i - 1].close) || 0;
            if (cl > hi20 && prevCl <= hi20) {
                out.push({ idx: i, time: candles[i].time, dir: 1, price: cl, label: '📐 VCP 수축·피벗 돌파' });
            } else if (cl < lo20 && prevCl >= lo20) {
                out.push({ idx: i, time: candles[i].time, dir: -1, price: cl, label: '📐 VCP 수축·하단 이탈' });
            }
        }
        return out;
    }

    function collectCausalScoreCrosses(candles) {
        const out = [];
        if (!Array.isArray(candles) || candles.length < 52) return out;
        for (let i = 51; i < candles.length - 1; i++) {
            const p20 = smaAt(candles, i - 1, 20);
            const p50 = smaAt(candles, i - 1, 50);
            const c20 = smaAt(candles, i, 20);
            const c50 = smaAt(candles, i, 50);
            if (p20 == null || p50 == null || c20 == null || c50 == null) continue;
            const cl = Number(candles[i].close) || 0;
            if (p20 <= p50 && c20 > c50) {
                out.push({ idx: i, time: candles[i].time, dir: 1, price: cl, label: '📊 4축 MA20/50 골든 전환' });
            } else if (p20 >= p50 && c20 < c50) {
                out.push({ idx: i, time: candles[i].time, dir: -1, price: cl, label: '📊 4축 MA20/50 데드 전환' });
            }
        }
        return out;
    }

    function collectCausalMtfSignals(candles, idxByTime, tfMeta) {
        const out = [];
        if (!Array.isArray(candles) || candles.length < 30) return out;
        let m = (state.mtf && !state.mtf.insufficient && Array.isArray(state.mtf.candles) && state.mtf.candles.length)
            ? state.mtf
            : null;
        if (!m) {
            const effTf = resolveEffectiveMtf(tfMeta.code, state.mtfTf);
            const htfCandles = aggregateCandlesToTf(candles, effTf);
            if (Array.isArray(htfCandles) && htfCandles.length >= 20) {
                m = computeMtfIndicators(htfCandles, candles, effTf);
            }
        }
        if (!m || m.insufficient || !Array.isArray(m.candles)) return out;
        const htfCs = m.candles;
        (m.macdCrosses || []).forEach((cr) => {
            const mi = mapHtfCandleToMainIdx(candles, idxByTime, htfCs, cr.idx, m.effectiveTf);
            if (mi >= 0 && mi < candles.length - 1) {
                const isBull = cr.type === 'gold';
                out.push({
                    idx: mi,
                    time: candles[mi].time,
                    dir: isBull ? 1 : -1,
                    price: Number(candles[mi].close) || 0,
                    label: isBull ? `🧩 MTF MACD 골든 (${m.effectiveTf || '상위'})` : `🧩 MTF MACD 데드 (${m.effectiveTf || '상위'})`
                });
            }
        });
        return out;
    }

    function collectCausalAcpBreakouts(candles) {
        const out = [];
        if (!Array.isArray(candles) || candles.length < 30) return out;
        const a = state.acp || computeAutoPatterns(candles);
        const list = (a && Array.isArray(a.allCandidates) && a.allCandidates.length) ? a.allCandidates : ((a && a.patterns) || []);
        if (!list.length) return out;
        const zzPad = Number(a && a.zzLen) || Math.max(4, Math.min(20, Number(state.acpZzLen) || 8));
        const seenBarDir = new Set();
        // [v149 P1-05 / v225 P1-12] Causal non-repainting confirmation: never discard breakouts after right-wing confirmation
        list.forEach((pt) => {
            const confirmedAt = Number.isFinite(pt.confirmedAt) ? pt.confirmedAt : (pt.x1 + zzPad);
            const projEnd = Math.min(candles.length - 2, pt.x1 + Math.max(28, pt.dx || 20));
            if (confirmedAt > projEnd) return;
            for (let k = confirmedAt; k <= projEnd; k++) {
                const uAt = pt.upLine && typeof pt.upLine.at === 'function' ? pt.upLine.at(k) : null;
                const lAt = pt.loLine && typeof pt.loLine.at === 'function' ? pt.loLine.at(k) : null;
                const cl = Number(candles[k].close) || 0;
                if (uAt != null && cl > uAt) {
                    const key = `${k}:1`;
                    if (!seenBarDir.has(key)) {
                        seenBarDir.add(key);
                        out.push({ idx: k, time: candles[k].time, dir: 1, price: cl, label: `🔺 ${pt.name} 상단 돌파` });
                    }
                    break;
                }
                if (lAt != null && cl < lAt) {
                    const key = `${k}:-1`;
                    if (!seenBarDir.has(key)) {
                        seenBarDir.add(key);
                        out.push({ idx: k, time: candles[k].time, dir: -1, price: cl, label: `🔺 ${pt.name} 하단 이탈` });
                    }
                    break;
                }
            }
        });
        out.sort((x, y) => x.idx - y.idx);
        return out;
    }

    function getCompactQuantSummary() {
        const candles = state.candles || [];
        if (!candles.length || !state.stock || !state.stock.code) return null;
        let score = null;
        if (state.scorecard && Number.isFinite(Number(state.scorecard.total))) {
            score = Math.round(Number(state.scorecard.total));
        }
        let mtfDir = null;
        if (state.mtf && !state.mtf.insufficient && state.mtf.vals && state.mtf.vals.macd && state.mtf.vals.macd.closed != null) {
            const mv = Number(state.mtf.vals.macd.closed);
            mtfDir = mv > 0 ? 'up' : (mv < 0 ? 'down' : 'flat');
        }
        let bullCount = 0;
        let bearCount = 0;
        try {
            const bData = getBottomAnalysisData();
            if (bData && Array.isArray(bData.levels)) {
                bullCount = bData.levels.filter(lv => lv && lv.bias === 'bull').length;
                bearCount = bData.levels.filter(lv => lv && lv.bias === 'bear').length;
            }
        } catch (e) {}
        return {
            code: String(state.stock.code).trim().toUpperCase(),
            score,
            mtfDir,
            bullCount,
            bearCount
        };
    }

    function getBacktestEntrySets(mode = 'active', dir = 'long', btCtx = {}) {
        const candles = state.candles || [];
        if (candles.length < 30) return [];
        const isAll = (mode === 'all');
        const isShort = (dir === 'short');
        const idxByTime = new Map();
        candles.forEach((c, i) => idxByTime.set(String(c.time), i));
        const toIdx = (s) => (s && Number.isFinite(s.idx) ? s.idx : idxByTime.get(String(s && s.time)));
        const sets = [];

        const pushSet = (id, name, activeFlag, collectFn) => {
            if (!isAll && !activeFlag) return;
            try {
                const raw = collectFn() || [];
                const uniq = Array.from(new Set(raw.filter(i => Number.isFinite(i) && i >= 0 && i < candles.length - 1))).sort((a, b) => a - b);
                sets.push({ id, name, active: !!activeFlag, entries: uniq });
            } catch (e) {
                sets.push({ id, name, active: !!activeFlag, entries: [] });
            }
        };

        const tfMeta = getTfMeta(state.timeframe);
        const tvl = window.ChartTvLegends;

        pushSet('vcp', isShort ? '📐 VCP 수축·하단 이탈' : '📐 VCP 수축·피벗 돌파', state.showVcp, () => {
            return collectCausalVcpBreakouts(candles).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(s => s.idx);
        });
        pushSet('oneil', isShort ? '🛡️ 오닐 분배일(D)' : '🛡️ 오닐 FTD 바닥확인', state.showOneil, () => {
            const o = state.oneil || computeOneil(candles, tfMeta.isDaily);
            return ((o && (isShort ? (o.allDistDays || o.distDays) : (o.allFtdDays || o.ftdDays))) || []).map(toIdx);
        });
        pushSet('stockbee', isShort ? '🚀 Stockbee 하락돌파(4%↓)' : '🚀 Stockbee MB·EP', state.showStockbee, () => {
            const sb = state.stockbee || computeStockbee(candles);
            return ((sb && (sb.allEvents || sb.events)) || []).filter(e => isShort ? (e.dir === 'down' || e.type === '4down') : (e.dir !== 'down' && e.type !== '4down')).map(toIdx);
        });
        pushSet('score', isShort ? '📊 4축 스코어 약세 전환' : '📊 4축 스코어 강세 전환', state.showScorecard, () => {
            return collectCausalScoreCrosses(candles).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(s => s.idx);
        });
        pushSet('fib', isShort ? '🌀 자동 피보나치 저항' : '🌀 자동 피보나치 반등', state.showAutoFib, () => {
            const f = state.autoFib || computeAutoFibZones(candles);
            return ((f && (f.allSignals || f.signals)) || []).filter(s => {
                const sh = s.dir === 'short' || s.dir === 'bear' || s.type === 'sell';
                return isShort ? sh : !sh;
            }).map(toIdx);
        });
        pushSet('vsr', isShort ? '🧱 볼륨 저항 리테스트' : '🧱 볼륨 지지 리테스트', state.showVolSr, () => {
            const v = state.volSr || computeVolumeSr(candles);
            return ((v && (v.allDiamonds || v.diamonds)) || []).filter(d => isShort ? d.kind === 'res' : d.kind === 'sup').map(toIdx);
        });
        const oosSplitIdx = (btCtx && Number.isFinite(Number(btCtx.oosSplitIdx)) && Number(btCtx.oosSplitIdx) > 0)
            ? Math.floor(Number(btCtx.oosSplitIdx))
            : null;
        pushSet('smc', isShort ? '🏛️ SMC 고점 스윕(BSL)' : '🏛️ SMC 유동성 스윕', state.showSmc, () => {
            const sw = computeSmcSweepReversal(candles, { fullHistory: true, autoTrainEndIdx: oosSplitIdx, dirMode: 'both' });
            let list = (sw && sw.selected && (sw.selected.allSignals || sw.selected.signals)) || [];
            let filtered = list.filter(s => {
                const sh = s.dir === 'short' || s.dir === 'bear';
                return isShort ? sh : !sh;
            });
            if (filtered.length < 2 && sw && sw.byMode && sw.byMode.aggressive) {
                const aggList = sw.byMode.aggressive.allSignals || sw.byMode.aggressive.signals || [];
                const aggFilt = aggList.filter(s => {
                    const sh = s.dir === 'short' || s.dir === 'bear';
                    return isShort ? sh : !sh;
                });
                if (aggFilt.length > filtered.length) filtered = aggFilt;
            }
            return filtered.map(toIdx);
        });
        pushSet('klc', isShort ? '🎯 키레벨 합류존 저항' : '🎯 키레벨 합류존 지지', state.showKlc, () => {
            const kl = computeKeyLevelConfluence(candles, tfMeta, state.isOverseas, { fullHistory: true, autoTrainEndIdx: oosSplitIdx || 0 });
            const list = (kl && kl.selected && (kl.selected.allSignals || kl.selected.signals)) || [];
            return list.filter(s => {
                const sh = s.dir === 'short' || s.dir === 'bear' || s.side === 'short';
                return isShort ? sh : !sh;
            }).map(toIdx);
        });
        pushSet('mtf', '🧩 MTF MACD 모멘텀 전환', state.showMtf, () => {
            return collectCausalMtfSignals(candles, idxByTime, tfMeta).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(s => s.idx);
        });
        pushSet('acp', '🔺 오토 패턴 경계 돌파', state.showAcp, () => {
            return collectCausalAcpBreakouts(candles).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(s => s.idx);
        });
        pushSet('top5', isShort ? '⚡ 슈퍼트렌드 매도전환' : '⚡ 슈퍼트렌드 매수전환', state.showTop5, () => {
            const t5 = state.top5 || computeTop5Pack(candles, state.top5StPreset, state.top5WvfPreset);
            const dirs = t5 && t5.st && t5.st.dir;
            if (!Array.isArray(dirs)) return [];
            const out = [];
            for (let i = 1; i < dirs.length; i++) {
                if (isShort ? (dirs[i] < 0 && dirs[i - 1] > 0) : (dirs[i] > 0 && dirs[i - 1] < 0)) out.push(i);
            }
            return out;
        });
        pushSet('classic', isShort ? '📚 클래식 스토캐스틱 데드' : '📚 클래식 스토캐스틱 골든', state.showClassic, () => {
            const cl = state.classic || computeClassicPack(candles);
            if (!cl || !cl.stoch || !Array.isArray(cl.stoch.k)) return [];
            const out = [];
            for (let i = 2; i < cl.stoch.k.length; i++) {
                const pk = cl.stoch.k[i - 1], pd = cl.stoch.d[i - 1], ck = cl.stoch.k[i], cd = cl.stoch.d[i];
                if (pk == null || pd == null || ck == null || cd == null) continue;
                if (isShort ? (pk >= pd && ck < cd && ck >= 65) : (pk <= pd && ck > cd && ck <= 35)) out.push(i);
            }
            return out;
        });
        pushSet('avwap', isShort ? '⚓ 앵커드 VWAP 이탈' : '⚓ 섀넌 앵커드 VWAP', state.showAvwap, () => {
            const av = state.avwap || computeAnchoredVwap(candles);
            if (isShort) {
                return ((av && (av.allSignals || av.signals || av.markers || [])) || []).filter(s => s.dir === -1 || s.kind === 'fail_stop' || s.kind === 'close_exit' || s.kind === 'stop' || s.kind === 'exit').map(toIdx);
            }
            return ((av && av.allEntrySignals) || []).map(toIdx);
        });
        if (tvl) {
            pushSet('ml', isShort ? '🤖 로렌츠 ML 매도' : '🤖 로렌츠 ML 매수', state.showMl, () => {
                const ml = state.ml || tvl.computeLorentzianML(candles, { k: state.mlK, useKernel: state.mlUseKernel });
                return ((ml && ml.allEntrySignals) || []).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(toIdx);
            });
            pushSet('cipher', isShort ? '🌊 웨이브·사이퍼B 고점' : '🌊 웨이브·사이퍼B 바닥', state.showCipher, () => {
                const cp = state.cipher || tvl.computeWaveCipherQqe(candles);
                return ((cp && cp.allEntrySignals) || []).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(toIdx);
            });
            pushSet('mdiv', isShort ? '🔀 10종 다이버전스 하락' : '🔀 10종 다이버전스 상승', state.showMdiv, () => {
                const md = state.mdiv || tvl.computeMultiDivergence(candles, { minDiv: state.mdivMin, showHidden: state.mdivHidden });
                return ((md && md.allEntrySignals) || []).filter(d => (isShort ? d.dir < 0 : d.dir > 0)).map(toIdx);
            });
            pushSet('atrend', isShort ? '🎯 알파트렌드 매도' : '🎯 알파트렌드 매수', state.showAtrend, () => {
                const ap = state.atrend || tvl.computeAlphaTrendPack(candles);
                return ((ap && ap.allEntrySignals) || []).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(toIdx);
            });
            pushSet('nw', `📈 커널 회귀 (${state.nwMult}×) 반전`, state.showNw, () => {
                const nw = state.nw || tvl.computeKernelBands(candles, { mult: state.nwMult });
                return ((nw && nw.allEntrySignals) || []).filter(s => (isShort ? s.dir < 0 : s.dir > 0)).map(toIdx);
            });
        }
        return sets;
    }

    // =========================================================================
    // 5. Time Machine Monte Carlo Bootstrap Simulator Modal (Long+Short · Gap Slippage · 30-Path Fan)
    // =========================================================================
    function runBootstrapSimulation(candles, entry, stop, target, horizonDays, paths, opts = {}) {
        const dir = opts.direction === 'short' ? 'short' : 'long';
        const useGapSlip = opts.useGapSlippage !== false;
        const useGarch = !!opts.useGarch;
        const isShort = dir === 'short';
        const recent = candles.slice(Math.max(0, candles.length - 250));
        const dailyRets = [];
        for (let i = 1; i < recent.length; i++) {
            const prevC = Number(recent[i - 1].close);
            const cur = recent[i];
            const cCl = Number(cur.close);
            if (prevC > 0 && cCl > 0) {
                const cOp = Number(cur.open) > 0 ? Number(cur.open) : cCl;
                const cHi = Number(cur.high) > 0 ? Number(cur.high) : Math.max(cOp, cCl);
                const cLo = Number(cur.low) > 0 ? Number(cur.low) : Math.min(cOp, cCl);
                dailyRets.push({
                    oRet: (cOp - prevC) / prevC,
                    cRet: (cCl - prevC) / prevC,
                    hRet: (cHi - prevC) / prevC,
                    lRet: (cLo - prevC) / prevC,
                });
            }
        }
        const validOrder = isShort
            ? (entry > 0 && stop > entry && target > 0 && target < entry)
            : (entry > 0 && stop > 0 && stop < entry && target > entry);
        if (dailyRets.length < 15 || !validOrder) {
            return null;
        }

        const riskUnit = Math.abs(entry - stop);
        const rewardUnit = Math.abs(target - entry);
        const rrRatio = rewardUnit / riskUnit;
        let hitTarget = 0, hitStop = 0, neither = 0, gapSlipCount = 0;
        let sumR = 0;
        const terminalRets = [];
        const samplePaths = [];
        const retLen = dailyRets.length;
        // [P3-06] 선택형 재현 시드(Mulberry32 PRNG) 지원 — 빈 값이면 기존 Math.random 유지
        const rawSeed = opts && opts.seed !== undefined && opts.seed !== null ? String(opts.seed).trim() : '';
        let rngFn = Math.random;
        if (rawSeed) {
            let h = 2166136261 >>> 0;
            for (let si = 0; si < rawSeed.length; si++) {
                h ^= rawSeed.charCodeAt(si);
                h = Math.imul(h, 16777619);
            }
            let a = (h >>> 0) || 123456789;
            rngFn = () => {
                a = (a + 0x6D2B79F5) >>> 0;
                let t = Math.imul(a ^ (a >>> 15), 1 | a);
                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
        }

        // [v226 U10 / v230 P1-10 + UP-7] Filtered Historical Simulation (FHS) GARCH(1,1) with TF/Asset-aware annualization & K-step mean variance cone
        const garchInfo = (() => {
            const tfRaw = String(opts.timeframe || state.timeframe || '1D');
            const codeUp = String((state.stock && state.stock.code) || '').toUpperCase();
            const isCrypto = codeUp.startsWith('KRW-');
            const isYearly = /^(?:1Y|year|yearCandle)$/i.test(tfRaw);
            const isMonthly = /^(?:1M|month|monthCandle)$/.test(tfRaw);
            const isWeekly = /^(?:1W|week|weekCandle)$/i.test(tfRaw);
            const intraM = tfRaw.match(/^(\d+)([mh])$/i) || tfRaw.match(/^minute(\d+)$/i);
            let barsPerYear = isCrypto ? 365 : 252;
            let coneUnit = 'D';
            if (isYearly) { barsPerYear = 1; coneUnit = 'Y'; }
            else if (isMonthly) { barsPerYear = 12; coneUnit = 'M'; }
            else if (isWeekly) { barsPerYear = 52; coneUnit = 'W'; }
            else if (intraM) {
                const unitCh = String(intraM[2] || 'm').toLowerCase();
                const mins = Number(intraM[1]) * (unitCh === 'h' ? 60 : 1);
                const sessMins = isCrypto ? 1440 : 390;
                barsPerYear = Math.max(252, Math.round((isCrypto ? 365 : 252) * (sessMins / Math.max(1, mins))));
                coneUnit = '봉';
            }
            const rArr = dailyRets.map(x => x.cRet);
            const m = rArr.reduce((a, x) => a + x, 0) / Math.max(1, rArr.length);
            const uncondVar = Math.max(1e-8, rArr.reduce((a, x) => a + (x - m) * (x - m), 0) / Math.max(1, rArr.length - 1));
            const alpha = 0.08, beta = 0.88;
            const omega = Math.max(1e-10, uncondVar * (1 - alpha - beta));
            let h = uncondVar;
            const histSigmas = new Float64Array(rArr.length);
            for (let i = 0; i < rArr.length; i++) {
                histSigmas[i] = Math.sqrt(Math.max(1e-8, h));
                const eps = rArr[i] - m;
                h = omega + alpha * eps * eps + beta * h;
            }
            const ab = alpha + beta;
            // K-step cumulative average conditional variance: (1/K) * sum_{k=0..K-1} [uncondVar + ab^k * (h - uncondVar)]
            const meanVarK = (K) => {
                if (K <= 1) return h;
                const geom = (1 - Math.pow(ab, K)) / Math.max(1e-6, 1 - ab);
                return Math.max(1e-8, uncondVar + (geom / K) * (h - uncondVar));
            };
            const h1 = meanVarK(1);
            const h5 = meanVarK(5);
            const h20 = meanVarK(20);
            // Expected cumulative 1-sigma envelope curve over horizonDays for Fan Chart overlay
            const envSigma = [];
            let cumV = 0;
            for (let d = 0; d <= horizonDays; d++) {
                if (d === 0) envSigma.push(0);
                else {
                    const hk = Math.max(1e-8, uncondVar + Math.pow(ab, d - 1) * (h - uncondVar));
                    cumV += hk;
                    envSigma.push(Math.sqrt(cumV));
                }
            }
            return {
                alpha, beta, omega, mean: m, uncondVar, uncondStd: Math.sqrt(uncondVar), curVar: h,
                histSigmas, barsPerYear, coneUnit, envSigma,
                vol1dAnn: Math.sqrt(Math.max(1e-8, h1) * barsPerYear) * 100,
                vol5dAnn: Math.sqrt(Math.max(1e-8, h5) * barsPerYear) * 100,
                vol20dAnn: Math.sqrt(Math.max(1e-8, h20) * barsPerYear) * 100
            };
        })();

        let ruinHits = 0;
        const floorPx = Math.max(1e-8, entry * 1e-6);
        const qTrackN = Math.min(paths, 300);
        const dayQuant = Array.from({ length: horizonDays + 1 }, () => new Float64Array(qTrackN));
        for (let qi = 0; qi < qTrackN; qi++) dayQuant[0][qi] = entry;

        for (let p = 0; p < paths; p++) {
            let px = entry;
            let outcome = 0; // 1 target, -1 stop, 0 neither
            let exitPx = entry;
            let simVar = garchInfo.curVar;
            const recPath = p < 30 ? [entry] : null;
            const trackQ = p < qTrackN;
            let maxAdversePct = 0;
            for (let d = 0; d < horizonDays; d++) {
                const sIdx = Math.floor(rngFn() * retLen);
                const sample = dailyRets[sIdx];
                // [v232 P1-7] Consistent mean-centered FHS scaling across O/H/L/C + asset-aware floor
                const histSig = (garchInfo.histSigmas && garchInfo.histSigmas[sIdx] > 1e-6) ? garchInfo.histSigmas[sIdx] : garchInfo.uncondStd;
                const volScale = useGarch
                    ? Math.max(0.4, Math.min(2.5, Math.sqrt(Math.max(1e-8, simVar)) / Math.max(1e-5, histSig)))
                    : 1.0;
                const effORet = useGarch ? (garchInfo.mean + (sample.oRet - garchInfo.mean) * volScale) : sample.oRet;
                const effCRet = useGarch ? (garchInfo.mean + (sample.cRet - garchInfo.mean) * volScale) : sample.cRet;
                const effLRet = useGarch ? (effORet + (sample.lRet - sample.oRet) * volScale) : sample.lRet;
                const effHRet = useGarch ? (effORet + (sample.hRet - sample.oRet) * volScale) : sample.hRet;
                const barOpen = Math.max(floorPx, px * (1 + effORet));
                const nextPx = Math.max(floorPx, px * (1 + effCRet));
                const barLow = Math.min(barOpen, nextPx, Math.max(floorPx, px * (1 + effLRet)));
                const barHigh = Math.max(barOpen, nextPx, Math.max(floorPx, px * (1 + effHRet)));
                const advPct = isShort ? ((barHigh - entry) / entry) * 100 : ((entry - barLow) / entry) * 100;
                if (advPct > maxAdversePct) maxAdversePct = advPct;

                if (!isShort) {
                    if (useGapSlip && barOpen <= stop) {
                        outcome = -1;
                        exitPx = barOpen;
                        gapSlipCount++;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                    if (useGapSlip && barOpen >= target) {
                        outcome = 1;
                        exitPx = barOpen;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                    if (barLow <= stop) {
                        outcome = -1;
                        exitPx = stop;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                    if (barHigh >= target) {
                        outcome = 1;
                        exitPx = target;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                } else {
                    if (useGapSlip && barOpen >= stop) {
                        outcome = -1;
                        exitPx = barOpen;
                        gapSlipCount++;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                    if (useGapSlip && barOpen <= target) {
                        outcome = 1;
                        exitPx = barOpen;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                    if (barHigh >= stop) {
                        outcome = -1;
                        exitPx = stop;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                    if (barLow <= target) {
                        outcome = 1;
                        exitPx = target;
                        if (recPath) recPath.push(exitPx);
                        break;
                    }
                }
                px = nextPx;
                if (useGarch) {
                    const epsSim = effCRet - garchInfo.mean;
                    simVar = garchInfo.omega + garchInfo.alpha * epsSim * epsSim + garchInfo.beta * simVar;
                }
                exitPx = px;
                if (recPath) recPath.push(px);
                if (trackQ) dayQuant[d + 1][p] = px;
            }
            if (trackQ) {
                for (let dFill = 1; dFill <= horizonDays; dFill++) {
                    if (!(dayQuant[dFill][p] > 0)) dayQuant[dFill][p] = exitPx;
                }
            }
            if (maxAdversePct >= 20) ruinHits++;
            if (recPath) samplePaths.push({ outcome, pts: recPath });
            const signedDiff = isShort ? (entry - exitPx) : (exitPx - entry);
            const rVal = signedDiff / riskUnit;
            if (outcome === 1) { hitTarget++; sumR += rVal; }
            else if (outcome === -1) { hitStop++; sumR += rVal; }
            else { neither++; sumR += rVal; }
            terminalRets.push((signedDiff / entry) * 100.0);
        }

        terminalRets.sort((a, b) => a - b);
        const p25 = terminalRets[Math.floor(paths * 0.25)];
        const p50 = terminalRets[Math.floor(paths * 0.50)];
        const p75 = terminalRets[Math.floor(paths * 0.75)];

        return {
            direction: dir,
            useGapSlippage: useGapSlip,
            gapSlipPct: Number((gapSlipCount / paths * 100).toFixed(1)),
            sampleDays: dailyRets.length,
            paths,
            horizonDays,
            rrRatio: Number(rrRatio.toFixed(2)),
            targetPct: Number((hitTarget / paths * 100).toFixed(1)),
            stopPct: Number((hitStop / paths * 100).toFixed(1)),
            neitherPct: Number((neither / paths * 100).toFixed(1)),
            expectancyR: Number((sumR / paths).toFixed(2)),
            p25: Number(p25.toFixed(1)),
            p50: Number(p50.toFixed(1)),
            p75: Number(p75.toFixed(1)),
            quantileBand: (() => {
                const q10 = [], q50 = [], q90 = [];
                for (let d = 0; d <= horizonDays; d++) {
                    const arr = Array.from(dayQuant[d]).sort((a, b) => a - b);
                    q10.push(arr[Math.floor((arr.length - 1) * 0.10)] || entry);
                    q50.push(arr[Math.floor((arr.length - 1) * 0.50)] || entry);
                    q90.push(arr[Math.floor((arr.length - 1) * 0.90)] || entry);
                }
                return { p10: q10, p50: q50, p90: q90 };
            })(),
            ruinProbPct: Number(((ruinHits / Math.max(1, paths)) * 100).toFixed(1)),
            quarterKellyPct: (() => {
                const pWin = hitTarget / Math.max(1, paths);
                const rewardR = Math.max(0.01, Math.abs(target - entry) / Math.max(1e-9, Math.abs(entry - stop)));
                const fullK = pWin - ((1 - pWin) / rewardR);
                return Number(Math.max(0, Math.min(25, fullK * 25)).toFixed(1));
            })(),
            garch: garchInfo,
            useGarch,
            samplePaths,
        };
    }

    function drawTimeMachineFanChart(canvas, res, entry, stop, target) {
        if (!canvas || !res || !Array.isArray(res.samplePaths) || res.samplePaths.length === 0) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = canvas.clientWidth || 520;
        const cssH = 148;
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        const isLight = document.body.classList.contains('light-theme');
        const isOledFan = !isLight && document.body.classList.contains('oled-black-theme');
        ctx.fillStyle = isLight ? '#f8fafc' : (isOledFan ? '#000000' : '#0b1220');
        ctx.fillRect(0, 0, cssW, cssH);

        const padL = 48, padR = 14, padT = 14, padB = 22;
        const plotW = Math.max(40, cssW - padL - padR);
        const plotH = Math.max(40, cssH - padT - padB);

        let yMin = Math.min(entry, stop, target);
        let yMax = Math.max(entry, stop, target);
        res.samplePaths.forEach(sp => sp.pts.forEach(v => {
            if (v < yMin) yMin = v;
            if (v > yMax) yMax = v;
        }));
        const span = Math.max(1e-6, yMax - yMin);
        yMin -= span * 0.08;
        yMax += span * 0.08;

        const xOf = (d) => padL + (d / Math.max(1, res.horizonDays)) * plotW;
        const yOf = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;

        const drawRef = (val, color, label) => {
            const y = yOf(val);
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(cssW - padR, y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = color;
            ctx.font = '700 9.5px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(label, padL - 5, y + 3);
            ctx.restore();
        };
        drawRef(target, '#10b981', 'TP');
        drawRef(entry, isLight ? '#475569' : '#94a3b8', 'IN');
        drawRef(stop, '#ef4444', 'SL');

        // [v232 P1-8 / UP-5] Clip plot area so GARCH lognormal cone & P10/P50/P90 quantile fan never bleed over margins/captions
        ctx.save();
        ctx.beginPath();
        ctx.rect(padL, padT, plotW, plotH);
        ctx.clip();

        // Subtle ±1σ GARCH(1,1) Lognormal Volatility Cone Envelope
        if (res.useGarch && res.garch && Array.isArray(res.garch.envSigma) && res.garch.envSigma.length > 1) {
            const env = res.garch.envSigma;
            ctx.save();
            ctx.fillStyle = isLight ? 'rgba(56, 189, 248, 0.10)' : 'rgba(56, 189, 248, 0.12)';
            ctx.beginPath();
            for (let d = 0; d < env.length; d++) {
                const ux = xOf(d), uy = yOf(entry * Math.exp(env[d]));
                if (d === 0) ctx.moveTo(ux, uy); else ctx.lineTo(ux, uy);
            }
            for (let d = env.length - 1; d >= 0; d--) {
                const lx = xOf(d), ly = yOf(entry * Math.exp(-env[d]));
                ctx.lineTo(lx, ly);
            }
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.35)' : 'rgba(125, 211, 252, 0.35)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            for (let d = 0; d < env.length; d++) {
                const ux = xOf(d), uy = yOf(entry * Math.exp(env[d]));
                if (d === 0) ctx.moveTo(ux, uy); else ctx.lineTo(ux, uy);
            }
            ctx.stroke();
            ctx.beginPath();
            for (let d = 0; d < env.length; d++) {
                const lx = xOf(d), ly = yOf(entry * Math.exp(-env[d]));
                if (d === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly);
            }
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
        }

        // [v232 UP-5] Empirical P10-P90 quantile ribbon + P50 median curve
        if (res.quantileBand && Array.isArray(res.quantileBand.p10) && res.quantileBand.p10.length > 1) {
            const { p10, p50, p90 } = res.quantileBand;
            ctx.save();
            ctx.fillStyle = isLight ? 'rgba(99, 102, 241, 0.11)' : 'rgba(129, 140, 248, 0.14)';
            ctx.beginPath();
            for (let d = 0; d < p90.length; d++) {
                const x = xOf(d), y = yOf(p90[d]);
                if (d === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            for (let d = p10.length - 1; d >= 0; d--) {
                ctx.lineTo(xOf(d), yOf(p10[d]));
            }
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = isLight ? '#4f46e5' : '#a5b4fc';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let d = 0; d < p50.length; d++) {
                const x = xOf(d), y = yOf(p50[d]);
                if (d === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
        }

        // 30 Monte Carlo sample trajectories
        res.samplePaths.forEach(sp => {
            ctx.save();
            ctx.strokeStyle = sp.outcome === 1
                ? 'rgba(16, 185, 129, 0.48)'
                : (sp.outcome === -1 ? 'rgba(239, 68, 68, 0.46)' : 'rgba(148, 163, 184, 0.36)');
            ctx.lineWidth = 1.15;
            ctx.beginPath();
            sp.pts.forEach((v, idx) => {
                const x = xOf(idx), y = yOf(v);
                if (idx === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            });
            ctx.stroke();
            ctx.restore();
        });
        ctx.restore();

        ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
        ctx.font = '600 9.5px Pretendard, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`몬테카를로 대표 30경로 팬(Fan) · ${res.direction === 'short' ? '숏(매도)' : '롱(매수)'}${res.useGapSlippage ? ` · 갭 슬리피지 반영(${res.gapSlipPct}%)` : ''}`, padL, cssH - 6);
    }

    function openGuideModal() {
        closeAllModals();
        const overlay = document.createElement('div');
        overlay.id = 'cql-guide-modal-overlay';
        overlay.className = 'cql-modal-overlay';
        overlay.innerHTML = `
            <div class="cql-modal cql-guide-modal" role="dialog" aria-modal="true" aria-label="차트 퀀트 랩 지표 해석 가이드">
                <div class="cql-modal-head">
                    <div>
                        <h3>❓ AI 차트 퀀트 랩 33대 지표 가이드 (V1 18 + V2 TV TOP 15)</h3>
                        <p>모든 연산은 추가 API·AI 토큰 없이 현재 차트의 실제 캔들(OHLCV)만으로 브라우저에서 즉시 계산됩니다.</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cql-guide-close" aria-label="닫기">×</button>
                </div>
                <div class="cql-guide-presets">
                    <span class="cql-guide-preset-lbl">⚡ 1클릭 실전 조합:</span>
                    <button type="button" class="cql-fib-sel" data-qpreset="swing">🌊 스윙 추세 (VCP·SMC·오토패턴)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="confluence">🎯 타점 합류 (피보나치·볼륨S/R·키레벨)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="mtf">🧩 멀티 타임프레임 (MTF 6분할·꼬리존)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="top5">⚡ 추세·공포 포착 (슈퍼트렌드·스퀴즈·VixFix)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="classic">📚 클래식 풀세트 (일목·5EMA·BB·스토캐스틱·ADX)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="avwap">⚓ 섀넌 AVWAP (앵커드VWAP·20일선·5단계타점)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="tvtop">🏆 트레이딩뷰 Top20 (로렌츠ML·사이퍼B·알파트렌드)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="v2_swing">🛰️ V2 스윙 국면 (와인스타인·칼만·CHOP·돈치안)</button>
                    <button type="button" class="cql-fib-sel" data-qpreset="v2_orderflow">💧 V2 오더플로우 반전 (CVD·포켓피벗·TD9·Z-Score)</button>
                    <button type="button" class="cql-fib-sel cql-bar-reset-btn" data-qpreset="reset">🧹 전체 OFF</button>
                </div>
                <div class="cql-guide-list">
                    <div class="cql-guide-item" style="border-color:rgba(56,189,248,0.45); background:rgba(14,165,233,0.08);">
                        <strong>🛰️ [신규 V2] TradingView TOP 15 비중복 5대 통합 팩 (15종 · 11종 인과 백테스트)</strong>
                        <p>기존 18종과 0% 중복되는 최신 퀀트 팩입니다. ① <b>💧 오더플로우·CVD</b>(CVD 누적델타·포켓피벗/RVOL·와이코프 VSA), ② <b>🧭 국면·상대강도</b>(CHOP·허스트 국면 필터·와인스타인 Stage 1~4+맨스필드 RS), ③ <b>⏱️ 소진·파동·TPO</b>(TD 시퀀셜 9/13/TDST·자동 엘리엇 파동·마켓프로파일 TPO), ④ <b>🛰️ 칼만·가우시안·DSP</b>(적응형 칼만 필터·가우시안 4극 채널·KAMA/ER·Ehlers SuperSmoother/Laguerre RSI), ⑤ <b>📐 통계회귀·터틀</b>(거래량가중 Z-Score ±2σ·돈치안 터틀 20/55 &amp; ATR 피라미딩·2차 다항회귀 VP)를 하단 2×2 오실레이터·본차트 십자선 동기화·2분할 MTF Phase 4까지 함께 지원합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>📐 마크 미너비니 VCP &amp; Stage 2 추세</strong>
                        <p>이동평균선 정배열·52주 고저 위치 등 8대 추세 조건과 최근 변동성 수축 구간(T1→T2→T3), 거래량 고갈 여부, 직전 수축 고점 피벗선을 표시합니다. (일봉 기준 권장)</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🛡️ 윌리엄 오닐 분배일(D) &amp; 바닥 확인일(★ FTD)</strong>
                        <p>전일 대비 -0.2% 이상 하락하며 거래량이 증가한 날을 분배일(D)로 카운트(최근 25봉 5회 이상 시 경계)하고, 조정 후 4~10봉 내 거래량 동반 +1.5%↑ 반등일을 ★ FTD로 포착합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🚀 Stockbee 모멘텀 버스트(MB) &amp; 에피소딕 피벗(EP)</strong>
                        <p>거래량 급증 +4%↑ 장대양봉(MB)과 대량거래 갭/박스권 돌파(EP)를 마커로 표시하고, 해당 종목 과거 전체 캔들에서 신호 이후 5봉·20봉 평균 수익률 및 상승 비율을 집계합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>📊 4축 정량 관측 스코어 (100점)</strong>
                        <p>추세 구조·돌파 확인·변동성 안정·수급 참여도(각 25점)와 ATR%·50선 이격도를 중립적으로 수치화합니다. 매수/매도 신호가 아닌 현재 차트 상태의 정량 요약입니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🌀 자동 피보나치 존 (Pullback &amp; Reversal Zones)</strong>
                        <p>ATR(14) 기준(Responsive 1.5× · Balanced 2.0× · Structural 3.5×)으로 객관적인 기준 파동(A→B)과 3대 대응 존(🔵 눌림목 0.5~0.618 · 🟠 1차 반전/과열 1.414~1.618 · 🟣 2차 반전/과열 2.0~2.272)을 자동 산출합니다. 단순 터치가 아닌 <b>캔들 마감 반응(복귀/이탈)</b>이 확인될 때만 리페인팅 없는 시그널과 진입·손절(0.25×ATR)·1/2차 목표가(TP1 도달 시 본절 이동)를 계산하며, 트레이더 룸 리스크 계산기로 1클릭 전송됩니다. <i>※ A·B 포인트는 되돌림 이후 확정되므로 과거 차트 복기 시 확정 시점과 상위 타임프레임 추세를 함께 참고하세요.</i></p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🧱 볼륨 지지·저항 (Orderflow Volume S/R + MTF 프랙탈 꼬리존)</strong>
                        <p>좌우 피벗(기본 5봉) 중 최근 100봉 최대 거래량 대비 기준치(주식 권장 35%↑)가 실린 <b>최신 저항 1개·지지 1개</b>만 자동 식별하며, B/S/D 추정 박스·다이아몬드(◆) 리테스트·돌파 잔상(S/R Flip)·계산기 전송을 지원합니다. 추가로 요약 바의 <b>[+ MTF 꼬리존]</b>을 켜면 <b>상위 시간대(주봉 W · 월봉 M / 분봉에선 60m·D·W)</b>의 5봉 프랙탈 + Vol MA 통과 <b>실제 캔들 꼬리(몸통~고/저가) 매물대</b>까지 메인 차트 가격축에 직접 겹쳐 표시(동일 가격대 다중 시간대 라벨 D·W-R 자동 병합)합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🏛️ SMC 구조·유동성 (Smart Money Concepts + 유동성 스윕 반전·타깃)</strong>
                        <p>기존 <b>ICT 8대 구름대(FVG·OB·IFVG·BPR)</b>와 겹치지 않는 4대 시장 구조·유동성 도구(① BOS·CHoCH, ② Strong/Weak &amp; EQH·EQL, ③ Premium·50% EQ·Discount, ④ PWH/PMH/PDH)를 제공합니다. 추가로 요약 바의 <b>[+ 스윕 반전·타깃]</b>을 켜면 <b>BSL(분홍)·SSL(초록) 유동성 풀</b>에서 꼬리 이탈 후 종가 회복 시 <b>흡수 반응 점수(0~100%)</b>·Skip 비교·<b>TP3 Opposing Pool Magnet(🧲 반대편 유동성 자석)</b>·<b>TP1→BE Armed</b>·<b>Orderflow Delta</b> 및 계산기 전송까지 함께 사용할 수 있습니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🎯 키레벨 합류존 (Key Level Confluence &amp; Target Zones)</strong>
                        <p>전주·전월(분봉은 전일·전주) 고저종가·스윙 H/L 등 <b>실제 가격이 찍힌 레벨</b>과 피벗(Traditional·Fibonacci·Camarilla)·KRX/USD 적응형 라운드 넘버 등 <b>공식·심리 레벨</b>이 <b>양쪽 최소 1개 이상</b> 0.35×ATR 안에 겹친 자리만 선별해 점수화(1개 18점 + 상위주기 8점 + 스윙 6점)합니다. 캔들 마감 기준 <b>Hold(꼬리 반전)</b>·<b>Breakout(몸통 돌파)</b> 시그널과 3단계 분할 목표(50%/30%/20%), 반대 구간 앞 <b>Snap TP2</b>, TP1 도달 시 본절(BE) 이동 및 4대 프로필(Balanced·Strict·Scalp·Swing·Auto) 과거 성과표를 함께 제공합니다. <i>※ 성과표 승률은 TP1 본절(+0.5R)을 포함한 과거 참고 수치이며 미래 수익을 보장하지 않습니다.</i></p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🧩 MTF 마켓 매트릭스 (6분할 상위 시간대 대시보드 + 커스텀 MTF MACD)</strong>
                        <p>현재 차트를 바꾸지 않고도 <b>상위 시간대(일봉→주봉/월봉 · 분봉→60분/일봉/주봉)</b>의 6개 미니 차트(① 상위 캔들·SMA20/50/200·스윙 앵커드 VWAP·HH/HL/LH/LL, ② RSI(14)+평균(9), ③ <b>커스텀 MTF MACD(12,26,9) — 골든·데드 교차 도트 &amp; 상태별 초록/빨강 선 자동 전환</b>, ④ RTI 80/20, ⑤ ASI ±8, ⑥ Range Oscillator ±100)를 하단 3×2 또는 우측 도킹 패널로 동시 확인합니다. 미마감 상위 봉의 착시를 막기 위해 <b>확정(직전 마감봉)</b>과 <b>진행(현재 봉)</b> 수치를 구분 표기하며, 메인 차트용 <b>선형 회귀 채널(±2σ)</b>과 <b>EMA 89</b>도 선택 표시할 수 있습니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🔺 오토 패턴 (13대 기하학 차트 패턴 자동 식별)</strong>
                        <p>마감봉 확정 ZigZag 전환점(5~6 피벗)을 분석해 <b>채널 3종(상승·하락·횡보), 쐐기 4종(수렴·확산), 삼각형 6종(대칭·상승·하락·확산)</b> 총 13가지 차트 패턴을 자동 탐지합니다. <b>[🎛️ 패턴 선택]</b>에서 원하는 패턴만 골라 볼 수 있으며, 원본에 없는 <b>최신 패턴 경계선 우측 자동 연장선</b>, <b>종가 돌파·리테스트 자동 상태 판정</b>, <b>EMA 200 추세 방향 필터</b> 및 리스크 계산기 1클릭 전송을 제공합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>⚡ 슈퍼트렌드 · 스퀴즈 모멘텀 · 윌리엄스 Vix Fix (TOP 5 통합 팩)</strong>
                        <p>트레이딩뷰 글로벌 인기 지표 핵심 3종을 하나의 버튼 안에서 개별 선택해 사용합니다. ① <b>슈퍼트렌드(ATR)</b>: 메인 차트 위 동적 추세선 + Buy/Sell 전환 + <b>ADX(14) 횡보장 경고</b> + 트레일링 손절 계산기 전송, ② <b>스퀴즈 모멘텀</b>: BB(20,2) vs KC(20,1.5) 변동성 압축(⚫)→해제(⚪) 도트 &amp; 4색 선형회귀 히스토그램, ③ <b>윌리엄스 Vix Fix</b>: 옵션 VIX가 없는 개별 주식의 투매·공포 극단 구간(초록 막대)을 포착하고 <b>바닥 4단계 실전 검증 체크(공포극단·지지근접·아래꼬리·단기구조 회복)</b>를 자동 병기합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>📚 클래식 핵심 팩 (일목구름 · 5-EMA 리본 · 볼린저밴드 · 스토캐스틱 · ADX·±DI)</strong>
                        <p>트레이딩뷰 무료 2개 지표 제한 없이 필수 5종을 한 번에 무료 조합합니다. 메인 차트 위 <b>☁️ 일목균형표 선행 구름대(9·26·52, 미래 26봉 투영 · 구름 위/내부/아래 및 두께 판정)</b> · <b>📏 5-EMA 리본(9·21·50·100·200, 정배열·9×21 교차·E200 필터)</b> · <b>🎯 볼린저 밴드(20, 2σ · 스퀴즈 밴드폭)</b>와 하단 드로어의 <b>🌊 스토캐스틱(14,3,3 · 80/20 교차 도트)</b> · <b>💪 ADX·+DI/-DI(14)</b>(🔍 클릭 확대·줌·십자선 지원)를 개별 선택할 수 있으며, MTF ② RSI 카드에는 <b>자동 RSI 다이버전스(상승·하락 피벗 연결선)</b>도 함께 제공됩니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>⚓ 앵커드 VWAP (브라이언 섀넌 5단계 매매전략)</strong>
                        <p>가격과 거래량을 한 선에 결합해 <b>높아진 새 저점(Higher Low)</b>에서 자동 리앵커링되는 <b>지지 AVWAP</b>과 <b>최근 고점 저항 AVWAP</b>, <b>20일선 대조선</b>을 함께 표시합니다. 기울기(↗상승/→평평/↘하락)와 <b>Pinch(수렴 압축)</b>를 자동 판독하며, <b>① AVWAP 터치 후 양봉 재안착(🟢) · ② 최대 거래량 돌파(💥) · ③ 익일 대량음봉 즉각 손절(⚠️) · ④ 저거래량 음봉 흔들기 홀딩(🛡️) · ⑤ 종가 이탈 전량 청산(🔴)</b> 5단계 타점을 제공합니다. 좌측 작도 툴바의 <b>[⚓ 수동 AVWAP]</b>으로 원하는 캔들에도 자유롭게 추가할 수 있습니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🤖 로렌츠 ML 분류 (Lorentzian Classification · jdehorty)</strong>
                        <p>RSI(14)·WaveTrend·CCI(20)·ADX(20)·RSI(9) 5차원 정규화 특징 공간에서 <b>로렌츠 거리</b>로 과거 유사 패턴 k개(5/8/12)를 탐색해 방향 점수를 산출하며, <b>인과적 Rational Quadratic 커널 추세선</b>으로 역추세 잡음을 필터링합니다. (미래참조 0%)</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🌊 웨이브·사이퍼B·QQE (WaveTrend · VuManChu Cipher B · QQE MOD)</strong>
                        <p>하단 2분할 오실레이터 패널에서 <b>WaveTrend(10,21) 과매도/과매수 교차 도트</b>와 <b>자금흐름(MFI) 구름</b>, 그리고 <b>QQE MOD 회색 횡보 필터 + 블루/레드 모멘텀 막대</b>를 메인 차트 십자선과 동기화해 확인합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🔀 10종 다이버전스 합의 (Divergence for Many Indicators v4)</strong>
                        <p>RSI·MACD·Hist·Stoch·CCI·Mom·OBV·VW-MACD·CMF·MFI 10대 오실레이터의 확정 피벗 다이버전스를 동시 스캔해 <b>최소 2~4종 이상 합의</b>된 반전 자리만 연결선과 합의 배지로 표시합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>🎯 알파·헐·샹들리에 추세팩 (AlphaTrend · Hull Suite · Chandelier · Pivot ST · UT Bot)</strong>
                        <p>거래량·MFI 기반 <b>AlphaTrend</b>, 초저지연 <b>Hull Suite(HMA55)</b>, <b>Chandelier Exit</b> 트레일링 스탑을 기본 표시하고 <b>Pivot Point SuperTrend</b>·<b>UT Bot Alerts</b>를 선택 조합하며, 1클릭 손절가 계산기 전송을 지원합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>📈 커널 회귀 밴드 (Non-Repainting Nadaraya-Watson · Trendlines with Breaks)</strong>
                        <p>리페인팅 없는 <b>인과적 Endpoint Rational Quadratic 커널</b>과 MAE 변동성 엔벨로프(상·하단 반전 삼각형), 그리고 <b>LuxAlgo 자동 추세선 돌파(B↑/B↓)</b>를 메인 차트에 함께 표시합니다.</p>
                    </div>
                    <div class="cql-guide-item">
                        <strong>⏱️ 타임머신 몬테카를로 시뮬레이터</strong>
                        <p>해당 종목의 실제 최근 변동성 분포에서 3,000회 무작위 경로를 추출해 지정한 손절가 vs 목표가의 선도달 비율과 기대 R값을 통계적으로 검증하며, 트레이더 룸 리스크 계산기로 1클릭 연동됩니다.</p>
                    </div>
                </div>
                <div class="cql-tm-footer">
                    <span class="cql-disclaimer">※ 모든 지표는 과거 가격·거래량 기반 객관적 관찰 도구이며, 투자 판단의 책임은 이용자 본인에게 있습니다.</span>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        overlay.querySelectorAll('[data-qpreset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                applyQuantPreset(btn.getAttribute('data-qpreset'));
                closeAllModals();
            });
        });
        overlay.querySelector('#cql-guide-close').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        activeModalGuardCleanup = createModalA11yGuard(overlay, closeAllModals);
    }

    function openTimeMachineModal() {
        if (!state.candles || state.candles.length < 25) {
            alert('시뮬레이션에 필요한 캔들 데이터가 아직 불러와지지 않았습니다.');
            return;
        }
        closeAllModals();
        ensureComputed('showVcp');

        const lastClose = Number(state.candles[state.candles.length - 1].close) || 0;
        const atr = computeAtr(state.candles, 14) || (lastClose * 0.025);
        const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });

        const defEntry = roundPx(lastClose);
        const defStop = roundPx(Math.max(lastClose * 0.5, lastClose - atr * 1.5));
        const defTarget = roundPx(lastClose + atr * 3.0);
        const isBlindTm = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const stockName = isBlindTm ? '🙈 블라인드 종목' : ((state.stock && (state.stock.name || state.stock.code)) || '현재 종목');
        const stockCode = isBlindTm ? 'BLIND' : ((state.stock && state.stock.code) || '');
        const dm = state.datasetMeta || {};
        const actualTf = dm.actualTf || state.timeframe || '1D';
        const tfMeta = getTfMeta(actualTf);
        const tfVolText = tfMeta.isDaily ? '일별' : tfMeta.label;
        const tfBarUnit = tfMeta.barWord;
        const metaParts = [];
        metaParts.push(`실제 주기: ${tfMeta.label}${dm.isFallbackDaily && dm.requestedTf ? ` (요청 ${dm.requestedTf} → 일봉 대체)` : ''}`);
        if (!isBlindTm && dm.provider) metaParts.push(`공급자: ${dm.provider}`);
        if (!isBlindTm && dm.lastBarKst) metaParts.push(`마지막 봉: ${dm.lastBarKst}`);
        if (isBlindTm) metaParts.push('블라인드 리플레이 모드(종목·날짜 비공개)');
        const closeOnlyWarn = dm.isCloseOnly
            ? `<span style="display:block; margin-top:6px; padding:6px 10px; border-radius:6px; background:rgba(245,158,11,0.14); border:1px solid rgba(245,158,11,0.35); color:#fbbf24; font-size:11.5px;">⚠️ 현재 데이터는 종가 기준 시세(고·저가 결측)입니다. 장중 꼬리·손절 선도달은 종가 기준으로만 참고하세요.</span>`
            : '';
        const tfSubDesc = (tfMeta.isDaily
            ? `${esc(stockName)} (${esc(stockCode)}) 실제 최근 일별 변동성 기반 3,000회 부트스트랩 검증`
            : `${esc(stockName)} (${esc(stockCode)}) 현재 ${esc(tfMeta.label)} 변동성 기반 3,000회 부트스트랩 검증 (일봉 기준 권장)`)
            + `<span style="display:block; font-size:11px; color:#94a3b8; margin-top:3px;">${esc(metaParts.join(' · '))}</span>${closeOnlyWarn}`;

        const overlay = document.createElement('div');
        overlay.id = 'cql-tm-modal-overlay';
        overlay.className = 'cql-modal-overlay';
        overlay.innerHTML = `
            <div class="cql-modal" role="dialog" aria-modal="true" aria-label="타임머신 몬테카를로 시뮬레이터">
                <div class="cql-modal-head">
                    <div>
                        <h3>⏱️ 타임머신 몬테카를로 시뮬레이터</h3>
                        <p>${tfSubDesc}</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cql-tm-close" aria-label="닫기">×</button>
                </div>
                <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                    <div style="display:inline-flex; gap:6px;">
                        <button type="button" class="cql-mini-btn primary" id="cql-tm-dir-long" data-tm-dir="long">🟢 롱 (매수 상승)</button>
                        <button type="button" class="cql-mini-btn" id="cql-tm-dir-short" data-tm-dir="short">🔴 숏 (매도 하락)</button>
                    </div>
                    <div style="display:inline-flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; color:#94a3b8;" title="시드를 입력하면 동일 조건에서 100% 동일한 3,000경로 결과를 재현합니다 (MC-v2 Mulberry32)">
                            <span>🎲 시드</span>
                            <input type="text" id="cql-tm-seed-input" class="cql-tm-seed-inp" placeholder="랜덤(선택)" maxlength="24">
                        </label>
                        <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; color:#94a3b8; cursor:pointer;">
                            <input type="checkbox" id="cql-tm-gap-slip" checked>
                            <span>시가 갭 슬리피지 반영</span>
                        </label>
                        <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; color:#94a3b8; cursor:pointer;" title="GARCH(1,1) 조건부 변동성 군집 모델로 최근 급등락 국면의 테일 리스크 반영">
                            <input type="checkbox" id="cql-tm-garch-chk" checked>
                            <span>GARCH(1,1) 변동성 군집</span>
                        </label>
                    </div>
                </div>
                <div class="cql-tm-form">
                    <label><span>진입 기준가</span><input type="number" step="any" id="cql-in-entry" value="${defEntry}"></label>
                    <label><span>손절 기준가</span><input type="number" step="any" id="cql-in-stop" value="${defStop}"></label>
                    <label><span>목표 기준가</span><input type="number" step="any" id="cql-in-target" value="${defTarget}"></label>
                    <label><span>검증 기간</span>
                        <select id="cql-in-days">
                            <option value="20">${tfMeta.isDaily ? '20거래일 (약 1개월)' : `20봉 (${esc(tfMeta.label)})`}</option>
                            <option value="40" selected>${tfMeta.isDaily ? '40거래일 (약 2개월)' : `40봉 (${esc(tfMeta.label)})`}</option>
                            <option value="60">${tfMeta.isDaily ? '60거래일 (약 3개월)' : `60봉 (${esc(tfMeta.label)})`}</option>
                        </select>
                    </label>
                </div>
                <div id="cql-tm-rr-preview" class="cql-tm-rr-preview"></div>
                <div class="cql-tm-presets">
                    <button type="button" class="cql-mini-btn" id="cql-preset-atr">ATR 1.5x / 3.0x 기본값</button>
                    ${state.vcp && state.vcp.pivotPrice ? `<button type="button" class="cql-mini-btn" id="cql-preset-vcp">VCP 피벗 기준 (${esc(fmtPx(state.vcp.pivotPrice, state.isOverseas))})</button>` : ''}
                    <button type="button" class="cql-mini-btn primary" id="cql-run-sim">▶ 3,000회 시뮬레이션 실행</button>
                </div>
                <div id="cql-tm-result" class="cql-tm-result"></div>
                <div class="cql-tm-footer">
                    <button type="button" class="cql-mini-btn" id="cql-send-calc">🧮 트레이더 룸 리스크 계산기로 넘기기 →</button>
                    <span class="cql-disclaimer">※ 과거 ${esc(tfVolText)} 변동성 분포 기반 통계 시뮬레이션이며, 미래 수익을 보장하거나 매수·매도를 권유하지 않습니다.</span>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        let tmDir = 'long';

        let lastTmSimSnap = null;
        const tmFloorOf = (refPx) => Math.max(1e-6, refPx < 1 ? 0.00001 : (refPx < 100 ? 0.0001 : (state.isOverseas ? 0.01 : 1)));
        const renderSim = () => {
            const entry = Number(document.getElementById('cql-in-entry').value);
            const stop = Number(document.getElementById('cql-in-stop').value);
            const target = Number(document.getElementById('cql-in-target').value);
            const days = Number(document.getElementById('cql-in-days').value) || 40;
            const useGapSlippage = !!(document.getElementById('cql-tm-gap-slip') && document.getElementById('cql-tm-gap-slip').checked);
            const useGarch = !!(document.getElementById('cql-tm-garch-chk') && document.getElementById('cql-tm-garch-chk').checked);
            const seedVal = (document.getElementById('cql-tm-seed-input') && document.getElementById('cql-tm-seed-input').value || '').trim();
            const resEl = document.getElementById('cql-tm-result');
            if (!resEl) return;

            const validOrder = tmDir === 'short'
                ? (target > 0 && target < entry && stop > entry)
                : (stop > 0 && entry > stop && target > entry);
            if (!validOrder) {
                resEl.innerHTML = `<div class="cql-tm-err">${tmDir === 'short' ? '숏 모드에서는 목표가 &lt; 진입가 &lt; 손절가 순서로 양수 가격을 입력해 주세요.' : '손절가 &lt; 진입가 &lt; 목표가 순서로 양수 가격을 입력해 주세요.'}</div>`;
                return;
            }
            const res = runBootstrapSimulation(state.candles, entry, stop, target, days, 3000, { direction: tmDir, useGapSlippage, useGarch, seed: seedVal });
            if (!res) {
                resEl.innerHTML = `<div class="cql-tm-err">캔들 표본이 부족해 시뮬레이션을 실행할 수 없습니다.</div>`;
                return;
            }
            const riskPct = ((Math.abs(entry - stop) / entry) * 100).toFixed(1);
            const rewPct = ((Math.abs(target - entry) / entry) * 100).toFixed(1);
            resEl.innerHTML = `
                <div class="cql-tm-kpis">
                    <div class="cql-tm-kpi ok"><span>목표가 선도달</span><strong>${res.targetPct}%</strong><small>+${rewPct}% 도달</small></div>
                    <div class="cql-tm-kpi risk"><span>손절가 선도달</span><strong>${res.stopPct}%</strong><small>-${riskPct}% 터치</small></div>
                    <div class="cql-tm-kpi muted"><span>기간 내 미도달</span><strong>${res.neitherPct}%</strong><small>${res.horizonDays}${esc(tfBarUnit)} 종료</small></div>
                    <div class="cql-tm-kpi cyan"><span>기대 R값 / 손익비</span><strong>${res.expectancyR > 0 ? '+' : ''}${res.expectancyR}R</strong><small>손익비 ${res.rrRatio} : 1</small></div>
                </div>
                <div class="cql-tm-bar" aria-label="시뮬레이션 도달 비율">
                    <div style="width:${res.targetPct}%; background:#10b981;" title="목표가 선도달 ${res.targetPct}%"></div>
                    <div style="width:${res.neitherPct}%; background:#64748b;" title="미도달 ${res.neitherPct}%"></div>
                    <div style="width:${res.stopPct}%; background:#ef4444;" title="손절가 선도달 ${res.stopPct}%"></div>
                </div>
                <div style="margin-top:8px; border-radius:8px; overflow:hidden; border:1px solid rgba(148,163,184,0.2);">
                    <canvas id="cql-tm-fan-canvas" style="width:100%; height:148px; display:block;" aria-label="몬테카를로 30경로 팬 차트"></canvas>
                </div>
                <div class="cql-tm-meta">
                    엔진: <b>${res.useGarch ? 'MC-v2 FHS-GARCH(1,1)' : 'MC-v2'}</b>${seedVal ? ` (시드: <b>${esc(seedVal)}</b>)` : ''} · ${res.garch ? `GARCH 연환산 콘(±1σ): 1${esc(res.garch.coneUnit || 'D')} <b>${res.garch.vol1dAnn.toFixed(1)}%</b> → 5${esc(res.garch.coneUnit || 'D')} <b>${res.garch.vol5dAnn.toFixed(1)}%</b> → 20${esc(res.garch.coneUnit || 'D')} <b>${res.garch.vol20dAnn.toFixed(1)}%</b> · ` : ''}표본 <b>${res.sampleDays}${esc(tfBarUnit)}</b> × <b>${res.paths.toLocaleString()}회</b> ·
                    종료 시점 수익률 사분위: 하위 25% <b>${res.p25 > 0 ? '+' : ''}${res.p25}%</b> | 중앙값 <b>${res.p50 > 0 ? '+' : ''}${res.p50}%</b> | 상위 25% <b>${res.p75 > 0 ? '+' : ''}${res.p75}%</b>
                    · <span title="보유 기간 내 진입가 대비 -20% 이상 역행 경험 확률">파산위험(-20%DD): <b>${res.ruinProbPct ?? 0}%</b></span> · <span title="실측 승률과 손익비 기반 1/4 켈리 권장 비중">1/4 켈리 권장비중: <b>${res.quarterKellyPct ?? 0}%</b></span>
                </div>
            `;
            lastTmSimSnap = { res, entry, stop, target };
            requestAnimationFrame(() => drawTimeMachineFanChart(resEl.querySelector('#cql-tm-fan-canvas'), res, entry, stop, target));
        };

        const updateRrPreview = () => {
            const pv = document.getElementById('cql-tm-rr-preview');
            if (!pv) return;
            const entry = Number(document.getElementById('cql-in-entry').value);
            const stop = Number(document.getElementById('cql-in-stop').value);
            const target = Number(document.getElementById('cql-in-target').value);
            const validOrder = tmDir === 'short'
                ? (target > 0 && target < entry && stop > entry)
                : (stop > 0 && entry > stop && target > entry);
            if (validOrder) {
                const riskPct = ((Math.abs(entry - stop) / entry) * 100).toFixed(1);
                const rewPct = ((Math.abs(target - entry) / entry) * 100).toFixed(1);
                const rr = (Math.abs(target - entry) / Math.abs(entry - stop)).toFixed(2);
                pv.innerHTML = `[${tmDir === 'short' ? '숏' : '롱'}] 실시간 기준폭: <b class="cql-rr-risk">손절 -${riskPct}%</b> · <b class="cql-rr-ok">목표 +${rewPct}%</b> · <b class="cql-rr-cyan">손익비 ${rr} : 1</b>`;
            } else {
                pv.innerHTML = `<span class="cql-rr-risk">${tmDir === 'short' ? '목표가 &lt; 진입가 &lt; 손절가 순서로 입력해 주세요.' : '손절가 &lt; 진입가 &lt; 목표가 순서로 입력해 주세요.'}</span>`;
            }
        };

        overlay.querySelectorAll('[data-tm-dir]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextDir = btn.getAttribute('data-tm-dir') || 'long';
                if (nextDir === tmDir) return;
                tmDir = nextDir;
                overlay.querySelector('#cql-tm-dir-long').classList.toggle('primary', tmDir === 'long');
                overlay.querySelector('#cql-tm-dir-short').classList.toggle('primary', tmDir === 'short');
                const entry = Number(document.getElementById('cql-in-entry').value) || defEntry;
                if (tmDir === 'short') {
                    document.getElementById('cql-in-stop').value = roundPx(entry + atr * 1.5);
                    document.getElementById('cql-in-target').value = roundPx(Math.max(tmFloorOf(entry), entry - atr * 3.0));
                } else {
                    document.getElementById('cql-in-stop').value = roundPx(Math.max(tmFloorOf(entry), entry - atr * 1.5));
                    document.getElementById('cql-in-target').value = roundPx(entry + atr * 3.0);
                }
                updateRrPreview();
                renderSim();
            });
        });
        const gapChk = overlay.querySelector('#cql-tm-gap-slip');
        if (gapChk) gapChk.addEventListener('change', renderSim);
        const garchChk = overlay.querySelector('#cql-tm-garch-chk');
        if (garchChk) garchChk.addEventListener('change', renderSim);
        const daysIn = overlay.querySelector('#cql-in-days');
        if (daysIn) daysIn.addEventListener('change', renderSim);

        ['#cql-in-entry', '#cql-in-stop', '#cql-in-target'].forEach((id) => {
            const el = overlay.querySelector(id);
            if (el) el.addEventListener('input', updateRrPreview);
        });
        updateRrPreview();

        overlay.querySelector('#cql-tm-close').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        activeModalGuardCleanup = createModalA11yGuard(overlay, closeAllModals);
        overlay.querySelector('#cql-run-sim').addEventListener('click', () => { updateRrPreview(); renderSim(); });
        overlay.querySelector('#cql-preset-atr').addEventListener('click', () => {
            document.getElementById('cql-in-entry').value = defEntry;
            document.getElementById('cql-in-stop').value = tmDir === 'short' ? roundPx(defEntry + atr * 1.5) : defStop;
            document.getElementById('cql-in-target').value = tmDir === 'short' ? roundPx(Math.max(tmFloorOf(defEntry), defEntry - atr * 3.0)) : defTarget;
            updateRrPreview();
            renderSim();
        });
        const vcpBtn = overlay.querySelector('#cql-preset-vcp');
        if (vcpBtn && state.vcp && state.vcp.pivotPrice) {
            vcpBtn.addEventListener('click', () => {
                const piv = roundPx(state.vcp.pivotPrice);
                if (tmDir !== 'long') {
                    tmDir = 'long';
                    overlay.querySelector('#cql-tm-dir-long').classList.toggle('primary', true);
                    overlay.querySelector('#cql-tm-dir-short').classList.toggle('primary', false);
                }
                document.getElementById('cql-in-entry').value = piv;
                document.getElementById('cql-in-stop').value = roundPx(Math.max(tmFloorOf(piv), piv * 0.93));
                document.getElementById('cql-in-target').value = roundPx(piv * 1.18);
                updateRrPreview();
                renderSim();
            });
        }
        overlay.querySelector('#cql-send-calc').addEventListener('click', () => {
            const entry = Number(document.getElementById('cql-in-entry').value);
            const stop = Number(document.getElementById('cql-in-stop').value);
            const target = Number(document.getElementById('cql-in-target').value);
            const dirStr = tmDir === 'short' ? 'Short' : 'Long';
            const okOrder = dirStr === 'Short' ? (target > 0 && target < entry && stop > entry) : (stop > 0 && stop < entry && target > entry);
            if (!okOrder) {
                alert(dirStr === 'Short' ? '목표가 < 진입가 < 손절가 순서로 올바르게 입력해 주세요.' : '손절가 < 진입가 < 목표가 순서로 올바르게 입력해 주세요.');
                return;
            }
            if (sendToRiskCalculator(entry, stop, target, '타임머신 시뮬레이터', dirStr) !== false) {
                closeAllModals();
            }
        });

        window._cqlRedrawTmFan = () => {
            if (!lastTmSimSnap) return;
            const cv = overlay.querySelector('#cql-tm-fan-canvas');
            if (cv) drawTimeMachineFanChart(cv, lastTmSimSnap.res, lastTmSimSnap.entry, lastTmSimSnap.stop, lastTmSimSnap.target);
        };
        renderSim();
    }

    function sendToRiskCalculator(entry, stop, target, sourceLabel = '차트 퀀트 랩', direction = 'Long') {
        // [v243 Z07] Never leak secret Blind Replay stock or distorted Ratio Mode prices into Trader Room Risk Calculator
        const _cqlNotify = (msg) => {
            let el = document.getElementById('dajavata-toast') || document.getElementById('cs-toast-banner');
            if (!el) {
                el = document.createElement('div');
                el.id = 'dajavata-toast';
                el.style.cssText = 'position:fixed;bottom:30px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.94);color:#f8fafc;border:1px solid rgba(56,189,248,0.45);padding:10px 18px;border-radius:10px;font-size:13px;font-weight:700;z-index:99999;box-shadow:0 10px 28px rgba(0,0,0,0.45);transition:opacity 0.25s;pointer-events:none;';
                document.body.appendChild(el);
            }
            el.textContent = String(msg);
            el.style.opacity = '1';
            el.style.display = 'block';
            clearTimeout(el._cqlTimer);
            el._cqlTimer = setTimeout(() => { el.style.opacity = '0'; }, 2600);
        };
        if (document.body && document.body.classList.contains('tv2-replay-blind')) {
            _cqlNotify('🙈 블라인드 리플레이 중에는 리스크 계산기 전송이 잠겨 있습니다.');
            return false;
        }
        if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode()) {
            _cqlNotify('📐 비율(Ratio) 비교 모드에서는 리스크 계산기 전송이 잠겨 있습니다.');
            return false;
        }
        if (!window.TraderRoom || typeof window.TraderRoom.navigate !== 'function') return false;
        const st = state.stock || {};
        const code = String(st.code || '').trim();
        const name = String(st.name || code || '').trim();
        const isCrypto = !!(st.isCrypto || code.toUpperCase().startsWith('KRW-'));
        const isUs = !isCrypto && (!!state.isOverseas || (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(code, st.market) : (/^[A-Za-z.\-^=]{1,12}$/.test(code) && !/^\d{6}$/.test(code))));
        const market = isCrypto ? 'UPBIT' : String(st.market || (isUs ? 'NASDAQ' : 'KOSPI')).trim();
        const dm = state.datasetMeta || {};
        const actualTf = dm.actualTf || state.timeframe || '1D';
        const isShortKr = !isUs && !isCrypto && direction === 'Short';
        window.TraderRoom.navigate('trader-calc', {
            assetType: isCrypto ? 'crypto_krw' : (isUs ? 'us' : (isShortKr ? 'custom' : 'krx')),
            direction,
            code,
            symbol: code,
            name,
            stockName: name,
            market,
            currency: isUs ? 'USD' : 'KRW',
            timeframe: actualTf,
            requestedTimeframe: dm.requestedTf || state.timeframe || actualTf,
            entry,
            entryPrice: entry,
            stop,
            stopPrice: stop,
            target,
            targetPrice: target,
            source: isShortKr ? `${sourceLabel}(KRW 숏 시뮬)` : sourceLabel,
        });
    }

    // =========================================================================
    // Public Interface for chart_scanner.js
    // =========================================================================
    // =========================================================================
    // Lazy Compute Engine, Preset Applier & Theme MutationObserver
    // =========================================================================
    function ensureComputed(key) {
        if (!state.candles || !state.candles.length) return;
        const tfMeta = getTfMeta(state.timeframe);
        try {
        if (key === 'showVcp' && !state.vcp) {
            state.vcp = computeVcp(state.candles);
        } else if (key === 'showOneil' && !state.oneil) {
            state.oneil = computeOneil(state.candles, tfMeta.isDaily);
        } else if (key === 'showStockbee' && !state.stockbee) {
            state.stockbee = computeStockbee(state.candles);
        } else if (key === 'showScorecard' && !state.scorecard) {
            if (!state.vcp) state.vcp = computeVcp(state.candles);
            if (!state.oneil) state.oneil = computeOneil(state.candles, tfMeta.isDaily);
            state.scorecard = computeScorecard(state.candles, state.vcp, state.oneil);
        } else if (key === 'showAutoFib' && !state.autoFib) {
            state.autoFib = computeAutoFibZones(state.candles);
        } else if (key === 'showVolSr') {
            if (!state.volSr) state.volSr = computeVolumeSr(state.candles);
            if (state.vsrShowMtfWick && !state.mtfWick) recomputeMtfWickAsyncIfNeeded();
        } else if (key === 'showSmc') {
            if (!state.smc) state.smc = computeSmcStructure(state.candles, tfMeta);
            if (state.smcShowSweep && !state.smcSweep) state.smcSweep = computeSmcSweepReversal(state.candles);
        } else if (key === 'showKlc' && !state.klc) {
            state.klc = computeKeyLevelConfluence(state.candles, tfMeta, state.isOverseas);
        } else if (key === 'showAcp' && !state.acp) {
            state.acp = computeAutoPatterns(state.candles);
        } else if (key === 'showTop5' && !state.top5) {
            state.top5 = computeTop5Pack(state.candles);
        } else if (key === 'showClassic' && !state.classic) {
            state.classic = computeClassicPack(state.candles);
        } else if (key === 'showAvwap' && !state.avwap) {
            state.avwap = computeAnchoredVwap(state.candles);
        } else if (key === 'showMl' && !state.ml && window.ChartTvLegends) {
            state.ml = window.ChartTvLegends.computeLorentzianML(state.candles, { k: state.mlK, useKernel: state.mlUseKernel });
        } else if (key === 'showCipher' && !state.cipher && window.ChartTvLegends) {
            state.cipher = window.ChartTvLegends.computeWaveCipherQqe(state.candles);
        } else if (key === 'showMdiv' && !state.mdiv && window.ChartTvLegends) {
            state.mdiv = window.ChartTvLegends.computeMultiDivergence(state.candles, { minDiv: state.mdivMin, showHidden: state.mdivHidden });
        } else if (key === 'showAtrend' && !state.atrend && window.ChartTvLegends) {
            state.atrend = window.ChartTvLegends.computeAlphaTrendPack(state.candles);
        } else if (key === 'showNw' && !state.nw && window.ChartTvLegends) {
            state.nw = window.ChartTvLegends.computeKernelBands(state.candles, { mult: state.nwMult });
        } else if (key === 'showMtf' && !state.mtf) {
            recomputeMtfAsyncIfNeeded();
        }
        } catch (err) {}
    }

    const TOOLBAR_BINDINGS = [
        ['#cs-chk-ql-vcp', '#cs-lbl-ql-vcp', 'showVcp'],
        ['#cs-chk-ql-oneil', '#cs-lbl-ql-oneil', 'showOneil'],
        ['#cs-chk-ql-stockbee', '#cs-lbl-ql-stockbee', 'showStockbee'],
        ['#cs-chk-ql-score', '#cs-lbl-ql-score', 'showScorecard'],
        ['#cs-chk-ql-fib', '#cs-lbl-ql-fib', 'showAutoFib'],
        ['#cs-chk-ql-vsr', '#cs-lbl-ql-vsr', 'showVolSr'],
        ['#cs-chk-ql-smc', '#cs-lbl-ql-smc', 'showSmc'],
        ['#cs-chk-ql-klc', '#cs-lbl-ql-klc', 'showKlc'],
        ['#cs-chk-ql-mtf', '#cs-lbl-ql-mtf', 'showMtf'],
        ['#cs-chk-ql-acp', '#cs-lbl-ql-acp', 'showAcp'],
        ['#cs-chk-ql-top5', '#cs-lbl-ql-top5', 'showTop5'],
        ['#cs-chk-ql-classic', '#cs-lbl-ql-classic', 'showClassic'],
        ['#cs-chk-ql-avwap', '#cs-lbl-ql-avwap', 'showAvwap'],
        ['#cs-chk-ql-ml', '#cs-lbl-ql-ml', 'showMl'],
        ['#cs-chk-ql-cipher', '#cs-lbl-ql-cipher', 'showCipher'],
        ['#cs-chk-ql-mdiv', '#cs-lbl-ql-mdiv', 'showMdiv'],
        ['#cs-chk-ql-atrend', '#cs-lbl-ql-atrend', 'showAtrend'],
        ['#cs-chk-ql-nw', '#cs-lbl-ql-nw', 'showNw'],
    ];

    function syncAllToolbarCheckboxes() {
        TOOLBAR_BINDINGS.forEach(([id, lblId, key]) => {
            const chk = document.querySelector(id);
            const lbl = document.querySelector(lblId);
            if (chk) chk.checked = !!state[key];
            if (lbl) lbl.classList.toggle('active', !!state[key]);
        });
    }

    const QL_SLUG_TO_KEY = {
        vcp: 'showVcp',
        oneil: 'showOneil',
        stockbee: 'showStockbee',
        score: 'showScorecard',
        fib: 'showAutoFib',
        vsr: 'showVolSr',
        smc: 'showSmc',
        klc: 'showKlc',
        mtf: 'showMtf',
        acp: 'showAcp',
        top5: 'showTop5',
        classic: 'showClassic',
        avwap: 'showAvwap',
        ml: 'showMl',
        cipher: 'showCipher',
        mdiv: 'showMdiv',
        atrend: 'showAtrend',
        nw: 'showNw',
    };

    function getActiveQuantSlugs() {
        return Object.keys(QL_SLUG_TO_KEY).filter((slug) => !!state[QL_SLUG_TO_KEY[slug]]);
    }

    function applyCustomQuantSlugs(rawList) {
        const slugs = Array.isArray(rawList)
            ? rawList
            : String(rawList || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        const valid = slugs.filter((s) => !!QL_SLUG_TO_KEY[s]);
        if (!valid.length) return false;
        Object.values(QL_SLUG_TO_KEY).forEach((k) => { state[k] = false; });
        state.barCollapsed = false;
        valid.forEach((s) => { state[QL_SLUG_TO_KEY[s]] = true; });
        if (state.showTop5 && !state.top5ShowSt && !state.top5ShowSqz && !state.top5ShowWvf) {
            state.top5ShowSt = true; state.top5ShowSqz = true; state.top5ShowWvf = true;
        }
        if (state.showClassic && !state.clsShowIchi && !state.clsShowEma5 && !state.clsShowBb && !state.clsShowStoch && !state.clsShowAdx) {
            state.clsShowIchi = true; state.clsShowEma5 = true; state.clsShowBb = true; state.clsShowStoch = true; state.clsShowAdx = true;
        }
        // URL 공유 딥링크(&ql=) 복원 시 사용자의 기존 localStorage 기본 프리셋은 덮어쓰지 않음
        syncAllToolbarCheckboxes();
        Object.values(QL_SLUG_TO_KEY).forEach((k) => { if (state[k]) ensureComputed(k); });
        if (!state.showMtf) state.mtf = null;
        if (!state.showVolSr) state.mtfWick = null;
        renderSummaryBar();
        renderMtfMatrixPanel();
        renderTop5OscPanel();
        renderClassicOscPanel();
        renderTvOscPanel();
        if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
        return true;
    }

    function applyQuantPreset(name, opts = {}) {
        const isPreview = !!(opts && opts.preview);
        const allKeys = ['showVcp', 'showOneil', 'showStockbee', 'showScorecard', 'showAutoFib', 'showVolSr', 'showSmc', 'showKlc', 'showMtf', 'showAcp', 'showTop5', 'showClassic', 'showAvwap', 'showMl', 'showCipher', 'showMdiv', 'showAtrend', 'showNw'];
        allKeys.forEach((k) => { state[k] = false; });
        state.barCollapsed = false;
        state._urlPresetPreview = isPreview ? String(name || '') : '';
        const isV2Preset = (name === 'v2_swing' || name === 'v2_orderflow');
        if (name === 'avwap') {
            state.showAvwap = true;
            state.avwapShowHigh = true;
            state.avwapShowSma20 = true;
            state.avwapShowMarkers = true;
        } else if (name === 'tvtop') {
            state.showMl = true;
            state.showCipher = true;
            state.showAtrend = true;
        } else if (name === 'v2_swing') {
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
                window.ChartQuantLabV2.applyCustomKeys(['weinstein', 'kalman', 'regime', 'turtle'], { persist: !isPreview });
            }
        } else if (name === 'v2_orderflow') {
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
                window.ChartQuantLabV2.applyCustomKeys(['cvd', 'pocket', 'tdseq', 'zscore'], { persist: !isPreview });
            }
        } else if (name === 'reset') {
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
                window.ChartQuantLabV2.applyCustomKeys([], { persist: !isPreview });
            }
            if (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.applyCustomKeys === 'function') {
                window.ChartQuantLabV3.applyCustomKeys([], { persist: !isPreview });
            }
        } else if (name === 'swing') {
            state.showVcp = true;
            state.showSmc = true;
            state.showAcp = true;
        } else if (name === 'confluence') {
            state.showAutoFib = true;
            state.showVolSr = true;
            state.showKlc = true;
        } else if (name === 'mtf') {
            state.showMtf = true;
            state.showVolSr = true;
            state.vsrShowMtfWick = true;
        } else if (name === 'top5') {
            state.showTop5 = true;
            state.top5ShowSt = true;
            state.top5ShowSqz = true;
            state.top5ShowWvf = true;
            state.showSmc = true;
        } else if (name === 'classic') {
            state.showClassic = true;
            state.clsShowIchi = true;
            state.clsShowEma5 = true;
            state.clsShowBb = true;
            state.clsShowStoch = true;
            state.clsShowAdx = true;
            state.showMtf = true;
            state.mtfRsiDiv = true;
            state.mtfMacdColor = true;
        }
        // [v136 P2-01 / v148 P1-03] Clear V2 & V3 indicators when switching to any V1 preset (respecting preview isolation)
        if (!isV2Preset && name !== 'reset' && window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
            window.ChartQuantLabV2.applyCustomKeys([], { persist: !isPreview });
        }
        if (name !== 'reset' && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.applyCustomKeys === 'function') {
            window.ChartQuantLabV3.applyCustomKeys([], { persist: !isPreview });
        }
        // [P1-13] URL ?preset= 공유 링크 미리보기 시 개인 localStorage 설정 덮어쓰기 차단
        if (!isPreview) {
            savePrefs();
        }
        syncAllToolbarCheckboxes();
        allKeys.forEach((k) => { if (state[k]) ensureComputed(k); });
        if (!state.showMtf) state.mtf = null;
        if (!state.showVolSr) state.mtfWick = null;
        renderSummaryBar();
        renderMtfMatrixPanel();
        renderTop5OscPanel();
        renderClassicOscPanel();
        renderTvOscPanel();
        if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
    }

    loadPrefs();
    let mtfResizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(mtfResizeTimer);
        mtfResizeTimer = setTimeout(() => {
            if (state.showMtf && !state.mtfDrawerCollapsed && state.mtf && !state.mtf.insufficient) paintMtfCanvases(state.mtf);
            if (state.showTop5 && !state.top5DrawerCollapsed && state.top5 && (state.top5ShowSqz || state.top5ShowWvf)) paintTop5OscCanvases(state.top5);
            if (state.showClassic && !state.clsDrawerCollapsed && state.classic && (state.clsShowStoch || state.clsShowAdx)) paintClassicOscCanvases(state.classic);
            if (state.showCipher && state.cipher) renderTvOscPanel();
        }, 140);
    });
    if (!window.__cqlV1BlindBound) {
        window.__cqlV1BlindBound = true;
        const _cqlV1Repaint = () => {
            requestAnimationFrame(() => {
                if (state.showMtf && !state.mtfDrawerCollapsed && state.mtf && !state.mtf.insufficient) renderMtfMatrixPanel();
                if (state.showTop5 && !state.top5DrawerCollapsed && state.top5 && (state.top5ShowSqz || state.top5ShowWvf)) renderTop5OscPanel();
                if (state.showClassic && !state.clsDrawerCollapsed && state.classic && (state.clsShowStoch || state.clsShowAdx)) renderClassicOscPanel();
                if (state.showCipher && state.cipher) renderTvOscPanel();
            });
        };
        window.addEventListener('dajavata:blind-changed', _cqlV1Repaint);
        window.addEventListener('dajavata:candle-colors-changed', _cqlV1Repaint);
    }
    if (typeof MutationObserver !== 'undefined' && document.body) {
        const getThemeSig = () => `${document.body.classList.contains('light-theme') ? 'L' : 'D'}|${document.body.classList.contains('oled-black-theme') ? 'O' : 'N'}`;
        let lastLightState = getThemeSig();
        new MutationObserver(() => {
            const curLight = getThemeSig();
            if (curLight === lastLightState) return;
            lastLightState = curLight;
            if (state.showMtf && !state.mtfDrawerCollapsed && state.mtf && !state.mtf.insufficient) {
                requestAnimationFrame(() => paintMtfCanvases(state.mtf));
            }
            if (state.showTop5 && !state.top5DrawerCollapsed && state.top5 && (state.top5ShowSqz || state.top5ShowWvf)) {
                requestAnimationFrame(() => paintTop5OscCanvases(state.top5));
            }
            if (state.showClassic && !state.clsDrawerCollapsed && state.classic && (state.clsShowStoch || state.clsShowAdx)) {
                requestAnimationFrame(() => paintClassicOscCanvases(state.classic));
            }
            if (state.showCipher && state.cipher) {
                requestAnimationFrame(() => renderTvOscPanel());
            }
            if (typeof activeZoomRedraw === 'function' && document.getElementById('cql-zoom-modal-overlay')) {
                requestAnimationFrame(() => activeZoomRedraw());
            }
            if (typeof window._cqlRedrawTmFan === 'function' && document.getElementById('cql-tm-modal-overlay')) {
                requestAnimationFrame(() => window._cqlRedrawTmFan());
            }
            if (typeof window._cqlRedrawBacktestModal === 'function' && document.getElementById('cql-backtest-modal')) {
                requestAnimationFrame(() => window._cqlRedrawBacktestModal());
            }
            if (typeof state.redrawCallback === 'function') {
                requestAnimationFrame(() => state.redrawCallback());
            }
        }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    // [v241 UP241-01] 3-Tier Support/Resistance Price-Magnet Cluster Radar (0 API, O(N) over candles + active engines)
    function getPriceMagnetClusters(candlesArg, opts = {}) {
        const candles = (Array.isArray(candlesArg) && candlesArg.length >= 20) ? candlesArg : state.candles;
        if (!Array.isArray(candles) || candles.length < 20) return { resistances: [], supports: [], refPrice: 0 };
        const n = candles.length;
        const last = candles[n - 1];
        const refPrice = Number(last && last.close) || 0;
        if (!(refPrice > 0)) return { resistances: [], supports: [], refPrice: 0 };

        const maxDistPct = Math.max(2, Math.min(50, Number(opts.maxDistPct) || 20));
        const atrArr = computeAtrSeries(candles, 14);
        const atrVal = Number(atrArr[n - 1]) || (refPrice * 0.02);
        const cands = [];
        const addCand = (price, label, weight = 1) => {
            const p = Number(price);
            if (!Number.isFinite(p) || p <= 0) return;
            const distPct = Math.abs((p - refPrice) / refPrice) * 100;
            if (distPct < 0.08 || distPct > maxDistPct) return;
            cands.push({ price: p, label: String(label || '레벨'), weight });
        };

        // (a) Recent 20 / 60-bar highs & lows + key MAs (always available even when overlays are OFF)
        const win20 = candles.slice(Math.max(0, n - 20));
        const win60 = candles.slice(Math.max(0, n - 60));
        let hi20 = -Infinity, lo20 = Infinity, sum20 = 0;
        for (const b of win20) {
            if (b.high > hi20) hi20 = b.high;
            if (b.low > 0 && b.low < lo20) lo20 = b.low;
            sum20 += Number(b.close) || 0;
        }
        addCand(hi20, '20봉 고점', 1.2);
        addCand(lo20, '20봉 저점', 1.2);
        addCand(sum20 / win20.length, 'SMA20', 1.0);

        let hi60 = -Infinity, lo60 = Infinity, sum60 = 0;
        for (const b of win60) {
            if (b.high > hi60) hi60 = b.high;
            if (b.low > 0 && b.low < lo60) lo60 = b.low;
            sum60 += Number(b.close) || 0;
        }
        addCand(hi60, '60봉 고점', 1.4);
        addCand(lo60, '60봉 저점', 1.4);
        if (win60.length >= 40) addCand(sum60 / win60.length, 'SMA60', 1.1);

        if (n >= 120) {
            let s120 = 0;
            for (let i = n - 120; i < n; i++) s120 += Number(candles[i].close) || 0;
            addCand(s120 / 120, 'SMA120', 1.2);
        }

        // (b) [v242 S15] Reuse active Quant Lab V1 computed levels ONLY when synced to same candles & read exact return schemas
        const sameCandles = (
            !candlesArg
            || candlesArg === state.candles
            || (Array.isArray(state.candles) && state.candles.length === n && state.candles[n - 1] && last && state.candles[n - 1].time === last.time)
        );
        if (sameCandles) {
            if (state.showAvwap && state.avwap) {
                if (Number.isFinite(state.avwap.lastLowAvwap)) addCand(state.avwap.lastLowAvwap, '저점 AVWAP', 1.6);
                if (Number.isFinite(state.avwap.lastHighAvwap)) addCand(state.avwap.lastHighAvwap, '고점 AVWAP', 1.6);
            }
            if (state.showKlc && state.klc && Array.isArray(state.klc.zones)) {
                state.klc.zones.forEach(z => {
                    if (z && Number.isFinite(z.mid)) addCand(z.mid, `KLC(${(z.labels || []).slice(0, 2).join('+')})`, 1.8);
                });
            }
            if (state.showVolSr && state.volSr) {
                if (state.volSr.activeRes && Number.isFinite(state.volSr.activeRes.mid)) addCand(state.volSr.activeRes.mid, '볼륨 저항', 1.6);
                if (state.volSr.activeSup && Number.isFinite(state.volSr.activeSup.mid)) addCand(state.volSr.activeSup.mid, '볼륨 지지', 1.6);
                if (state.volSr.brokenFlip && Number.isFinite(state.volSr.brokenFlip.mid)) addCand(state.volSr.brokenFlip.mid, '볼륨 플립', 1.5);
            }
            if (state.showAutoFib && state.autoFib && state.autoFib.wave) {
                const fw = state.autoFib.wave;
                if (Number.isFinite(fw.line0)) addCand(fw.line0, 'Fib 0%', 1.2);
                if (Number.isFinite(fw.line1)) addCand(fw.line1, 'Fib 100%', 1.2);
                if (Number.isFinite(fw.line2618)) addCand(fw.line2618, 'Fib 261.8%', 1.3);
                if (fw.pullback && Number.isFinite(fw.pullback.lo) && Number.isFinite(fw.pullback.hi)) {
                    addCand((fw.pullback.lo + fw.pullback.hi) / 2, 'Fib 되돌림', 1.4);
                }
                if (fw.rev1 && Number.isFinite(fw.rev1.lo) && Number.isFinite(fw.rev1.hi)) {
                    addCand((fw.rev1.lo + fw.rev1.hi) / 2, 'Fib 반전1', 1.4);
                }
                if (fw.rev2 && Number.isFinite(fw.rev2.lo) && Number.isFinite(fw.rev2.hi)) {
                    addCand((fw.rev2.lo + fw.rev2.hi) / 2, 'Fib 반전2', 1.3);
                }
            }
            if (state.showSmc && state.smc && state.smc.htf) {
                const htf = state.smc.htf;
                if (htf.prevDay) {
                    if (Number.isFinite(htf.prevDay.hi)) addCand(htf.prevDay.hi, 'PDH', 1.4);
                    if (Number.isFinite(htf.prevDay.lo)) addCand(htf.prevDay.lo, 'PDL', 1.4);
                }
                if (htf.prevWeek) {
                    if (Number.isFinite(htf.prevWeek.hi)) addCand(htf.prevWeek.hi, 'PWH', 1.5);
                    if (Number.isFinite(htf.prevWeek.lo)) addCand(htf.prevWeek.lo, 'PWL', 1.5);
                }
                if (htf.prevMonth) {
                    if (Number.isFinite(htf.prevMonth.hi)) addCand(htf.prevMonth.hi, 'PMH', 1.5);
                    if (Number.isFinite(htf.prevMonth.lo)) addCand(htf.prevMonth.lo, 'PML', 1.5);
                }
            }
        }
        // (c) Reuse KLC dual-nature clusters from latest bar if KLC wasn't toggled ON yet
        if (!(sameCandles && state.showKlc && state.klc) && n >= 35) {
            const pA = { hi: hi20, lo: lo20, cl: Number(candles[Math.max(0, n - 2)].close) || refPrice };
            const pB = { hi: hi60, lo: lo60, cl: refPrice };
            const autoKlc = buildKlcZones(refPrice, atrVal, pA, pB, [hi20, hi60], [lo20, lo60], false, !!state.isOverseas);
            autoKlc.forEach(z => addCand(z.mid, (z.labels || [])[0] || '합류 레벨', 1.5));
        }

        if (!cands.length) return { resistances: [], supports: [], refPrice };
        cands.sort((a, b) => a.price - b.price);
        const tol = Math.max(atrVal * 0.45, refPrice * 0.0045);
        const clusters = [];
        let cur = [cands[0]];
        for (let i = 1; i < cands.length; i++) {
            if (cands[i].price - cur[0].price <= tol) {
                cur.push(cands[i]);
            } else {
                clusters.push(cur);
                cur = [cands[i]];
            }
        }
        clusters.push(cur);

        const resistances = [];
        const supports = [];
        for (const cl of clusters) {
            let sumW = 0, sumP = 0;
            let best = cl[0];
            const uniqLabels = new Set();
            for (const it of cl) {
                sumW += it.weight;
                sumP += it.price * it.weight;
                uniqLabels.add(it.label);
                if (it.weight > best.weight) best = it;
            }
            const avgPrice = sumW > 0 ? (sumP / sumW) : cl[0].price;
            const distPct = ((avgPrice - refPrice) / refPrice) * 100;
            const entry = {
                avgPrice,
                distPct,
                count: uniqLabels.size,
                score: Number(sumW.toFixed(2)),
                topLabel: best.label,
                labels: Array.from(uniqLabels).slice(0, 4)
            };
            if (avgPrice > refPrice) resistances.push(entry);
            else if (avgPrice < refPrice) supports.push(entry);
        }
        resistances.sort((a, b) => a.distPct - b.distPct);
        supports.sort((a, b) => b.distPct - a.distPct);
        return {
            refPrice,
            resistances: resistances.slice(0, 3),
            supports: supports.slice(0, 3)
        };
    }

    window.ChartQuantLab = {
        getPriceMagnetClusters,
        refreshTheme() {
            if (state.showTop5 && state.top5 && !state.top5DrawerCollapsed) {
                try { paintTop5OscCanvases(state.top5); } catch (e) {}
            }
            if (state.showClassic && state.classic && !state.clsDrawerCollapsed) {
                try { paintClassicOscCanvases(state.classic); } catch (e) {}
            }
            if (state.showMtf && state.mtf && !state.mtfDrawerCollapsed) {
                try { paintMtfCanvases(state.mtf); } catch (e) {}
            }
            if (state.showCipher && state.cipher && !state.tvDrawerCollapsed) {
                try { renderTvOscPanel(); } catch (e) {}
            }
        },
        getState() {
            return {
                showVcp: state.showVcp,
                showAvwap: state.showAvwap,
                showMl: state.showMl,
                showCipher: state.showCipher,
                showMdiv: state.showMdiv,
                showAtrend: state.showAtrend,
                showNw: state.showNw,
                mlK: state.mlK,
                mlUseKernel: state.mlUseKernel,
                mdivMin: state.mdivMin,
                mdivHidden: state.mdivHidden,
                atShowAlpha: state.atShowAlpha,
                atShowHull: state.atShowHull,
                atShowChand: state.atShowChand,
                atShowPivotSt: state.atShowPivotSt,
                atShowUtBot: state.atShowUtBot,
                nwMult: state.nwMult,
                nwShowTl: state.nwShowTl,
                avwapSwingLen: state.avwapSwingLen,
                avwapShowHigh: state.avwapShowHigh,
                avwapShowSma20: state.avwapShowSma20,
                avwapShowMarkers: state.avwapShowMarkers,
                avwapShowBands: state.avwapShowBands,
                showOneil: state.showOneil,
                showStockbee: state.showStockbee,
                showScorecard: state.showScorecard,
                showAutoFib: state.showAutoFib,
                showVolSr: state.showVolSr,
                showSmc: state.showSmc,
                showKlc: state.showKlc,
                showMtf: state.showMtf,
                fibMode: state.fibMode,
                fibDirMode: state.fibDirMode,
                vsrPivotLen: state.vsrPivotLen,
                vsrVolThresh: state.vsrVolThresh,
                vsrShowMtfWick: state.vsrShowMtfWick,
                vsrMtfStyle: state.vsrMtfStyle,
                smcSwingLen: state.smcSwingLen,
                smcShowSweep: state.smcShowSweep,
                smcSweepMode: state.smcSweepMode,
                smcSweepTarget: state.smcSweepTarget,
                klcProfile: state.klcProfile,
                klcTradeMode: state.klcTradeMode,
                klcPivotFormula: state.klcPivotFormula,
                mtfTf: state.mtfTf,
                mtfLayout: state.mtfLayout,
                mtfShowReg: state.mtfShowReg,
                mtfShowEma89: state.mtfShowEma89,
                mtfMacdColor: state.mtfMacdColor,
                mtfRsiDiv: state.mtfRsiDiv,
                showAcp: state.showAcp,
                showTop5: state.showTop5,
                showClassic: state.showClassic,
                clsShowIchi: state.clsShowIchi,
                clsIchiLines: state.clsIchiLines,
                clsShowEma5: state.clsShowEma5,
                clsShowBb: state.clsShowBb,
                clsShowStoch: state.clsShowStoch,
                clsShowAdx: state.clsShowAdx,
                clsOscBars: state.clsOscBars,
                top5ShowSt: state.top5ShowSt,
                top5StPreset: state.top5StPreset,
                top5ShowSqz: state.top5ShowSqz,
                top5ShowWvf: state.top5ShowWvf,
                top5WvfPreset: state.top5WvfPreset,
                top5OscBars: state.top5OscBars,
                acpZzLen: state.acpZzLen,
                acpPivots: state.acpPivots,
                acpMaxPatterns: state.acpMaxPatterns,
                acpExtend: state.acpExtend,
                acpAvoidOverlap: state.acpAvoidOverlap,
                acpShowZigZag: state.acpShowZigZag,
                acpShowEma200: state.acpShowEma200,
                barCollapsed: state.barCollapsed,
                barSizeMode: state.barSizeMode,
                barCustomHeight: state.barCustomHeight,
                mtfDrawerCollapsed: state.mtfDrawerCollapsed,
                top5DrawerCollapsed: state.top5DrawerCollapsed,
                clsDrawerCollapsed: state.clsDrawerCollapsed,
                tvDrawerCollapsed: state.tvDrawerCollapsed,
                acpEnabled: state.acpEnabled,
            };
        },
        getActiveKeys() {
            return getActiveQuantSlugs();
        },
        applyCustomKeys(rawList) {
            return applyCustomQuantSlugs(rawList);
        },
        bindToolbar(container, redrawFn) {
            state.redrawCallback = redrawFn;
            const bindChk = (id, labelId, key) => {
                const chk = container.querySelector(id);
                const lbl = container.querySelector(labelId);
                if (!chk) return;
                chk.checked = !!state[key];
                if (lbl) lbl.classList.toggle('active', !!state[key]);
                chk.addEventListener('change', () => {
                    state[key] = chk.checked;
                    if (lbl) lbl.classList.toggle('active', state[key]);
                    savePrefs();
                    if (state[key]) ensureComputed(key);
                    renderSummaryBar();
                    if (typeof state.redrawCallback === 'function') {
                        requestAnimationFrame(() => state.redrawCallback());
                    }
                });
            };
            bindChk('#cs-chk-ql-vcp', '#cs-lbl-ql-vcp', 'showVcp');
            bindChk('#cs-chk-ql-oneil', '#cs-lbl-ql-oneil', 'showOneil');
            bindChk('#cs-chk-ql-stockbee', '#cs-lbl-ql-stockbee', 'showStockbee');
            bindChk('#cs-chk-ql-score', '#cs-lbl-ql-score', 'showScorecard');
            bindChk('#cs-chk-ql-fib', '#cs-lbl-ql-fib', 'showAutoFib');
            const vsrChk = container.querySelector('#cs-chk-ql-vsr');
            const vsrLbl = container.querySelector('#cs-lbl-ql-vsr');
            if (vsrChk) {
                vsrChk.checked = !!state.showVolSr;
                if (vsrLbl) vsrLbl.classList.toggle('active', !!state.showVolSr);
                vsrChk.addEventListener('change', () => {
                    state.showVolSr = vsrChk.checked;
                    if (vsrLbl) vsrLbl.classList.toggle('active', state.showVolSr);
                    savePrefs();
                    if (state.showVolSr) {
                        ensureComputed('showVolSr');
                    } else {
                        if (mtfWickAbortCtrl) { try { mtfWickAbortCtrl.abort(); } catch (e) {} mtfWickAbortCtrl = null; }
                        state.mtfWick = null;
                    }
                    renderSummaryBar();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                });
            }
            bindChk('#cs-chk-ql-klc', '#cs-lbl-ql-klc', 'showKlc');
            bindChk('#cs-chk-ql-acp', '#cs-lbl-ql-acp', 'showAcp');
            bindChk('#cs-chk-ql-avwap', '#cs-lbl-ql-avwap', 'showAvwap');
            bindChk('#cs-chk-ql-ml', '#cs-lbl-ql-ml', 'showMl');
            bindChk('#cs-chk-ql-mdiv', '#cs-lbl-ql-mdiv', 'showMdiv');
            bindChk('#cs-chk-ql-atrend', '#cs-lbl-ql-atrend', 'showAtrend');
            bindChk('#cs-chk-ql-nw', '#cs-lbl-ql-nw', 'showNw');
            const cipChk = container.querySelector('#cs-chk-ql-cipher');
            const cipLbl = container.querySelector('#cs-lbl-ql-cipher');
            if (cipChk) {
                cipChk.checked = !!state.showCipher;
                if (cipLbl) cipLbl.classList.toggle('active', !!state.showCipher);
                cipChk.addEventListener('change', () => {
                    state.showCipher = cipChk.checked;
                    if (cipLbl) cipLbl.classList.toggle('active', state.showCipher);
                    savePrefs();
                    if (state.showCipher) ensureComputed('showCipher');
                    renderSummaryBar();
                    renderTvOscPanel();
                });
            }
            const t5Chk = container.querySelector('#cs-chk-ql-top5');
            const t5Lbl = container.querySelector('#cs-lbl-ql-top5');
            if (t5Chk) {
                t5Chk.checked = !!state.showTop5;
                if (t5Lbl) t5Lbl.classList.toggle('active', !!state.showTop5);
                t5Chk.addEventListener('change', () => {
                    state.showTop5 = t5Chk.checked;
                    if (t5Lbl) t5Lbl.classList.toggle('active', state.showTop5);
                    if (state.showTop5 && !state.top5ShowSt && !state.top5ShowSqz && !state.top5ShowWvf) {
                        state.top5ShowSt = true;
                        state.top5ShowSqz = true;
                        state.top5ShowWvf = true;
                    }
                    savePrefs();
                    if (state.showTop5) ensureComputed('showTop5');
                    renderSummaryBar();
                    renderTop5OscPanel();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                });
            }
            const clsChk = container.querySelector('#cs-chk-ql-classic');
            const clsLbl = container.querySelector('#cs-lbl-ql-classic');
            if (clsChk) {
                clsChk.checked = !!state.showClassic;
                if (clsLbl) clsLbl.classList.toggle('active', !!state.showClassic);
                clsChk.addEventListener('change', () => {
                    state.showClassic = clsChk.checked;
                    if (clsLbl) clsLbl.classList.toggle('active', state.showClassic);
                    if (state.showClassic && !state.clsShowIchi && !state.clsShowEma5 && !state.clsShowBb && !state.clsShowStoch && !state.clsShowAdx) {
                        state.clsShowIchi = true;
                        state.clsShowEma5 = true;
                        state.clsShowBb = true;
                        state.clsShowStoch = true;
                        state.clsShowAdx = true;
                    }
                    savePrefs();
                    if (state.showClassic) ensureComputed('showClassic');
                    renderSummaryBar();
                    renderClassicOscPanel();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                });
            }
            const smcChk = container.querySelector('#cs-chk-ql-smc');
            const smcLbl = container.querySelector('#cs-lbl-ql-smc');
            if (smcChk) {
                smcChk.checked = !!state.showSmc;
                if (smcLbl) smcLbl.classList.toggle('active', !!state.showSmc);
                smcChk.addEventListener('change', () => {
                    state.showSmc = smcChk.checked;
                    if (smcLbl) smcLbl.classList.toggle('active', state.showSmc);
                    savePrefs();
                    if (state.showSmc) ensureComputed('showSmc');
                    renderSummaryBar();
                    if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                });
            }
            const mtfChk = container.querySelector('#cs-chk-ql-mtf');
            const mtfLbl = container.querySelector('#cs-lbl-ql-mtf');
            if (mtfChk) {
                mtfChk.checked = !!state.showMtf;
                if (mtfLbl) mtfLbl.classList.toggle('active', !!state.showMtf);
                mtfChk.addEventListener('change', () => {
                    state.showMtf = mtfChk.checked;
                    if (mtfLbl) mtfLbl.classList.toggle('active', state.showMtf);
                    savePrefs();
                    if (state.showMtf) {
                        recomputeMtfAsyncIfNeeded();
                        if (state.mtfLayout !== 'dock') {
                            setTimeout(() => {
                                const host = document.getElementById('cs-mtf-matrix-panel');
                                if (host) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            }, 80);
                        }
                    } else {
                        if (mtfAbortCtrl) { try { mtfAbortCtrl.abort(); } catch (e) {} mtfAbortCtrl = null; }
                        state.mtf = null;
                        renderSummaryBar();
                        renderMtfMatrixPanel();
                        if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
                    }
                });
            }

            const tmBtn = container.querySelector('#cs-btn-ql-timemachine');
            if (tmBtn) {
                tmBtn.addEventListener('click', openTimeMachineModal);
            }
            const btBtn = container.querySelector('#cs-btn-ql-backtest');
            if (btBtn) {
                btBtn.addEventListener('click', openBacktestModal);
            }
            const consBtn = container.querySelector('#cs-btn-ql-consensus');
            if (consBtn) {
                consBtn.addEventListener('click', openConsensusModal);
            }
            const guideBtn = container.querySelector('#cs-btn-ql-guide');
            if (guideBtn) {
                guideBtn.addEventListener('click', openGuideModal);
            }
            const quickPresetSel = container.querySelector('#cs-sel-ql-preset');
            if (quickPresetSel) {
                quickPresetSel.addEventListener('change', () => {
                    const val = quickPresetSel.value;
                    if (val) applyQuantPreset(val);
                    quickPresetSel.value = '';
                });
            }
            renderSummaryBar();
        },
        onCandlesLoaded(candles, stock, isOverseas, timeframe, datasetMeta = null) {
            // 종목 또는 타임프레임 전환 시 이전 비동기 MTF/꼬리존 요청 무효화 및 구데이터 모달 정리
            mtfFetchSeq++;
            mtfWickFetchSeq++;
            if (mtfAbortCtrl) { try { mtfAbortCtrl.abort(); } catch (e) {} mtfAbortCtrl = null; }
            if (mtfWickAbortCtrl) { try { mtfWickAbortCtrl.abort(); } catch (e) {} mtfWickAbortCtrl = null; }
            const prevCode = state.stock && state.stock.code;
            const nextCode = stock && stock.code;
            const nextTf = (datasetMeta && datasetMeta.actualTf) || timeframe || '1D';
            if ((prevCode && nextCode && prevCode !== nextCode) || (state.timeframe && state.timeframe !== nextTf)) {
                closeAllModals();
            }
            state.candles = Array.isArray(candles) ? candles : [];
            state.stock = stock || null;
            state.isOverseas = stock ? isUsStockSafe(stock) : !!isOverseas;
            state.datasetMeta = datasetMeta || null;
            state.timeframe = nextTf;
            // Lazy Compute: reset cached outputs and compute ONLY currently active (ON) engines!
            state.vcp = null;
            state.oneil = null;
            state.stockbee = null;
            state.scorecard = null;
            state.autoFib = null;
            state.volSr = null;
            state.mtfWick = null;
            state.smc = null;
            state.smcSweep = null;
            state.klc = null;
            state.acp = null;
            state.top5 = null;
            state.classic = null;
            state.avwap = null;
            state.ml = null;
            state.cipher = null;
            state.mdiv = null;
            state.atrend = null;
            state.nw = null;
            state.mtf = null;
            if (state.showVcp) ensureComputed('showVcp');
            if (state.showOneil) ensureComputed('showOneil');
            if (state.showStockbee) ensureComputed('showStockbee');
            if (state.showScorecard) ensureComputed('showScorecard');
            if (state.showAutoFib) ensureComputed('showAutoFib');
            if (state.showVolSr) ensureComputed('showVolSr');
            if (state.showSmc) ensureComputed('showSmc');
            if (state.showKlc) ensureComputed('showKlc');
            if (state.showAcp) ensureComputed('showAcp');
            if (state.showTop5) ensureComputed('showTop5');
            if (state.showClassic) ensureComputed('showClassic');
            if (state.showAvwap) ensureComputed('showAvwap');
            if (state.showMl) ensureComputed('showMl');
            if (state.showCipher) ensureComputed('showCipher');
            if (state.showMdiv) ensureComputed('showMdiv');
            if (state.showAtrend) ensureComputed('showAtrend');
            if (state.showNw) ensureComputed('showNw');
            renderTop5OscPanel();
            renderClassicOscPanel();
            renderTvOscPanel();
            if (state.showMtf) {
                recomputeMtfAsyncIfNeeded();
            } else {
                renderSummaryBar();
                renderMtfMatrixPanel();
            }
        },
        drawOnCanvas(ctx, chart, series) {
            drawOnCanvas(ctx, chart, series);
        },
        syncCrosshairTime(timeVal) {
            const removeAll = () => {
                document.querySelectorAll('.cql-xhair-line, .cql-xhair-tip').forEach(el => { el.style.display = 'none'; });
            };
            if (timeVal == null || !state.candles || !state.candles.length) {
                removeAll();
                return;
            }
            const toKey = (t) => {
                if (typeof t === 'number') return t;
                if (t && typeof t === 'object' && t.year) return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
                return String(t || '');
            };
            const targetKey = toKey(timeVal);
            const targetParts = candleTimeToDateParts(timeVal, !!state.isOverseas);
            const findIdx = (arr, effectiveTf) => {
                if (!Array.isArray(arr) || !arr.length) return -1;
                // 1) Exact match (handles same-TF bars & exact numeric/date hits)
                for (let i = arr.length - 1; i >= 0; i--) {
                    if (toKey(arr[i].time) === targetKey) return i;
                }
                // 2) Numeric intraday timeVal matched against higher-TF MTF bars
                if (typeof targetKey === 'number' && Number.isFinite(targetKey)) {
                    const sec = targetKey > 1e12 ? Math.floor(targetKey / 1000) : Math.floor(targetKey);
                    const sampleT = arr[arr.length - 1].time;
                    if (effectiveTf === '60m' || typeof sampleT === 'number') {
                        const bucketSec = Math.floor(sec / 3600) * 3600;
                        for (let i = arr.length - 1; i >= 0; i--) {
                            const bt = Number(arr[i].time);
                            if (!Number.isFinite(bt)) continue;
                            const bSec = bt > 1e12 ? Math.floor(bt / 1000) : Math.floor(bt);
                            if (bSec === bucketSec || bSec <= sec) return i;
                        }
                        return -1;
                    }
                    if (targetParts) {
                        for (let i = arr.length - 1; i >= 0; i--) {
                            const bp = candleTimeToDateParts(arr[i].time, !!state.isOverseas);
                            if (!bp) continue;
                            if (effectiveTf === '1Y') {
                                if (bp.yearKey <= targetParts.yearKey) return i;
                            } else if (effectiveTf === '1M') {
                                if (bp.monthKey <= targetParts.monthKey) return i;
                            } else if (effectiveTf === '1W') {
                                if (bp.weekKey === targetParts.weekKey || bp.dayKey <= targetParts.dayKey) return i;
                            } else {
                                if (bp.dayKey <= targetParts.dayKey) return i;
                            }
                        }
                        return -1;
                    }
                }
                // 3) String date matched against higher-TF bars (1D/1W/1M/1Y)
                if (targetParts) {
                    for (let i = arr.length - 1; i >= 0; i--) {
                        const bp = candleTimeToDateParts(arr[i].time, !!state.isOverseas);
                        if (!bp) continue;
                        if (effectiveTf === '1Y') {
                            if (bp.yearKey <= targetParts.yearKey) return i;
                        } else if (effectiveTf === '1M') {
                            if (bp.monthKey <= targetParts.monthKey) return i;
                        } else if (effectiveTf === '1W') {
                            if (bp.weekKey === targetParts.weekKey || bp.dayKey <= targetParts.dayKey) return i;
                        } else {
                            if (bp.dayKey <= targetParts.dayKey) return i;
                        }
                    }
                } else if (typeof targetKey === 'string' && /^\d{4}-\d{2}-\d{2}/.test(targetKey)) {
                    const dayStr = targetKey.slice(0, 10);
                    for (let i = arr.length - 1; i >= 0; i--) {
                        if (String(toKey(arr[i].time)).slice(0, 10) <= dayStr) return i;
                    }
                }
                return -1;
            };
            const isBlindNow = typeof document !== 'undefined' && document.body && document.body.classList.contains('tv2-replay-blind');
            const getCardReadout = (cvId, idx, bar) => {
                const dStr = isBlindNow ? `Bar #${idx + 1}` : (bar ? fmtMiniAxisDate(bar.time, true) : '');
                if (!dStr) return '';
                if (cvId === 'cql-top5-cv-sqz' && state.top5 && state.top5.sqz) {
                    const v = state.top5.sqz.val[idx];
                    return v != null ? `${dStr} · SQZ ${fmtMiniCompactNum(v, true)}` : dStr;
                }
                if (cvId === 'cql-top5-cv-wvf' && state.top5 && state.top5.wvf) {
                    const v = state.top5.wvf.arr[idx];
                    return v != null ? `${dStr} · WVF ${v.toFixed(1)}` : dStr;
                }
                if (cvId === 'cql-cls-cv-stoch' && state.classic && state.classic.stoch) {
                    const k = state.classic.stoch.k[idx], d = state.classic.stoch.d[idx];
                    return k != null ? `${dStr} · %K ${k.toFixed(1)} / %D ${d != null ? d.toFixed(1) : '-'}` : dStr;
                }
                if (cvId === 'cql-cls-cv-adx' && state.classic && state.classic.adx) {
                    const a = state.classic.adx.adx[idx], p = state.classic.adx.pdi[idx], m2 = state.classic.adx.mdi[idx];
                    return a != null ? `${dStr} · ADX ${a.toFixed(1)} (+${p != null ? p.toFixed(0) : '-'}/-${m2 != null ? m2.toFixed(0) : '-'})` : dStr;
                }
                if (cvId === 'cql-tv-wt-canvas' && state.cipher) {
                    const w1 = state.cipher.wt1 && state.cipher.wt1[idx];
                    const mf = state.cipher.mfCloud && state.cipher.mfCloud[idx];
                    return w1 != null ? `${dStr} · WT ${w1.toFixed(1)} · MF ${mf != null ? (mf >= 0 ? '+' : '') + mf.toFixed(1) : '-'}` : dStr;
                }
                if (cvId === 'cql-tv-qqe-canvas' && state.cipher) {
                    const q = state.cipher.qqeZero && state.cipher.qqeZero[idx];
                    return q != null ? `${dStr} · QQE ${q >= 0 ? '+' : ''}${q.toFixed(1)}` : dStr;
                }
                if (state.mtf && state.mtf.candles && state.mtf.candles[idx]) {
                    const m = state.mtf;
                    if (cvId === 'cql-mtf-cv-candle') return `${dStr} · ${fmtPx(m.candles[idx].close, state.isOverseas)}`;
                    if (cvId === 'cql-mtf-cv-rsi') return m.rsi[idx] != null ? `${dStr} · RSI ${m.rsi[idx].toFixed(1)}` : dStr;
                    if (cvId === 'cql-mtf-cv-macd') return m.macdLine[idx] != null ? `${dStr} · MACD ${fmtMiniCompactNum(m.macdLine[idx], true)}` : dStr;
                    if (cvId === 'cql-mtf-cv-rti') return m.rti[idx] != null ? `${dStr} · RTI ${m.rti[idx].toFixed(1)}` : dStr;
                    if (cvId === 'cql-mtf-cv-asi') return m.asi[idx] != null ? `${dStr} · ASI ${m.asi[idx].toFixed(2)}` : dStr;
                    if (cvId === 'cql-mtf-cv-ro') return m.rangeOsc[idx] != null ? `${dStr} · RO ${m.rangeOsc[idx].toFixed(1)}` : dStr;
                }
                return dStr;
            };
            const placeOnPanel = (panelId, arr, winBars, padR, effectiveTf) => {
                const host = document.getElementById(panelId);
                if (!host || host.style.display === 'none' || !arr || !arr.length) return;
                const idx = findIdx(arr, effectiveTf);
                const total = arr.length;
                const win = Math.min(total, Math.max(25, winBars || 90));
                const start = total - win;
                host.querySelectorAll('.cql-mtf-card, .cql-tv-osc-card').forEach(card => {
                    const cv = card.querySelector('canvas.cql-mtf-canvas, canvas.cql-tv-osc-canvas');
                    if (!cv) return;
                    let line = card.querySelector('.cql-xhair-line');
                    let tip = card.querySelector('.cql-xhair-tip');
                    if (cv.clientWidth <= 0 || cv.clientHeight <= 0) {
                        if (line) line.style.display = 'none';
                        if (tip) tip.style.display = 'none';
                        return;
                    }
                    if (!line) {
                        card.style.position = 'relative';
                        line = document.createElement('div');
                        line.className = 'cql-xhair-line';
                        card.appendChild(line);
                    }
                    if (!tip) {
                        tip = document.createElement('div');
                        tip.className = 'cql-xhair-tip';
                        card.appendChild(tip);
                    }
                    if (idx < start || idx >= total) {
                        line.style.display = 'none';
                        tip.style.display = 'none';
                        return;
                    }
                    const padL = 8;
                    const plotW = Math.max(20, cv.clientWidth - padL - padR);
                    const xInCv = padL + ((idx - start + 0.5) / Math.max(1, win)) * plotW;
                    line.style.display = 'block';
                    line.style.left = `${(cv.offsetLeft + xInCv).toFixed(1)}px`;
                    line.style.top = `${cv.offsetTop + 10}px`;
                    line.style.height = `${Math.max(24, cv.clientHeight - 32)}px`;

                    const txt = getCardReadout(cv.id, idx, arr[idx]);
                    if (txt) {
                        tip.textContent = txt;
                        tip.style.display = 'block';
                        tip.style.top = `${cv.offsetTop + 4}px`;
                        const tipW = tip.offsetWidth || 130;
                        const maxL = Math.max(cv.offsetLeft + 6, cv.offsetLeft + cv.clientWidth - padR - tipW - 4);
                        const wantL = (xInCv > cv.clientWidth * 0.55)
                            ? Math.max(cv.offsetLeft + 6, cv.offsetLeft + xInCv - tipW - 8)
                            : Math.min(maxL, cv.offsetLeft + xInCv + 8);
                        tip.style.left = `${wantL.toFixed(1)}px`;
                    } else {
                        tip.style.display = 'none';
                    }
                });
            };
            placeOnPanel('cs-top5-osc-panel', state.candles, state.top5OscBars || 90, 54, 'cur');
            placeOnPanel('cs-classic-osc-panel', state.candles, state.clsOscBars || 90, 54, 'cur');
            placeOnPanel('cs-tv-legend-osc-panel', state.candles, Math.min(state.candles.length, 150), 54, 'cur');
            if (state.mtf && Array.isArray(state.mtf.candles) && state.mtf.candles.length) {
                placeOnPanel('cs-mtf-matrix-panel', state.mtf.candles, state.mtfBars || 90, 54, state.mtf.effectiveTf || 'cur');
            }
        },
        exportPresetSnapshot() {
            return {
                showVcp: !!state.showVcp,
                showOneil: !!state.showOneil,
                showStockbee: !!state.showStockbee,
                showScorecard: !!state.showScorecard,
                showAutoFib: !!state.showAutoFib,
                showVolSr: !!state.showVolSr,
                showSmc: !!state.showSmc,
                showKlc: !!state.showKlc,
                showMtf: !!state.showMtf,
                showAcp: !!state.showAcp,
                showTop5: !!state.showTop5,
                showClassic: !!state.showClassic,
                showAvwap: !!state.showAvwap,
                showMl: !!state.showMl,
                showCipher: !!state.showCipher,
                showMdiv: !!state.showMdiv,
                showAtrend: !!state.showAtrend,
                showNw: !!state.showNw,
                mlK: state.mlK,
                mlUseKernel: !!state.mlUseKernel,
                mdivMin: state.mdivMin,
                mdivHidden: !!state.mdivHidden,
                atShowAlpha: !!state.atShowAlpha,
                atShowHull: !!state.atShowHull,
                atShowChand: !!state.atShowChand,
                atShowPivotSt: !!state.atShowPivotSt,
                atShowUtBot: !!state.atShowUtBot,
                nwMult: state.nwMult,
                nwShowTl: !!state.nwShowTl,
                avwapSwingLen: state.avwapSwingLen,
                avwapShowHigh: !!state.avwapShowHigh,
                avwapShowSma20: !!state.avwapShowSma20,
                avwapShowMarkers: !!state.avwapShowMarkers,
                avwapShowBands: !!state.avwapShowBands,
                vsrShowMtfWick: !!state.vsrShowMtfWick,
                clsShowIchi: !!state.clsShowIchi,
                clsShowEma5: !!state.clsShowEma5,
                clsShowBb: !!state.clsShowBb,
                clsShowStoch: !!state.clsShowStoch,
                clsShowAdx: !!state.clsShowAdx,
                top5ShowSt: !!state.top5ShowSt,
                top5ShowSqz: !!state.top5ShowSqz,
                top5ShowWvf: !!state.top5ShowWvf
            };
        },
        applyPresetSnapshot(snap, opts) {
            if (!snap || typeof snap !== 'object') return;
            const persist = !opts || opts.persist !== false;
            const boolKeys = [
                'showVcp', 'showOneil', 'showStockbee', 'showScorecard', 'showAutoFib',
                'showVolSr', 'showSmc', 'showKlc', 'showMtf', 'showAcp', 'showTop5', 'showClassic', 'showAvwap',
                'showMl', 'showCipher', 'showMdiv', 'showAtrend', 'showNw',
                'mlUseKernel', 'mdivHidden', 'atShowAlpha', 'atShowHull', 'atShowChand', 'atShowPivotSt', 'atShowUtBot', 'nwShowTl',
                'avwapShowHigh', 'avwapShowSma20', 'avwapShowMarkers', 'avwapShowBands',
                'vsrShowMtfWick', 'clsShowIchi', 'clsShowEma5', 'clsShowBb', 'clsShowStoch', 'clsShowAdx',
                'top5ShowSt', 'top5ShowSqz', 'top5ShowWvf'
            ];
            boolKeys.forEach(k => { if (typeof snap[k] === 'boolean') state[k] = snap[k]; });
            if ([5, 7, 10].includes(Number(snap.avwapSwingLen))) state.avwapSwingLen = Number(snap.avwapSwingLen);
            if ([5, 8, 12].includes(Number(snap.mlK))) state.mlK = Number(snap.mlK);
            if ([2, 3, 4].includes(Number(snap.mdivMin))) state.mdivMin = Number(snap.mdivMin);
            if ([2.2, 2.8, 3.4].includes(Number(snap.nwMult))) state.nwMult = Number(snap.nwMult);
            const map = [
                ['#cs-chk-ql-vcp', '#cs-lbl-ql-vcp', 'showVcp'],
                ['#cs-chk-ql-oneil', '#cs-lbl-ql-oneil', 'showOneil'],
                ['#cs-chk-ql-stockbee', '#cs-lbl-ql-stockbee', 'showStockbee'],
                ['#cs-chk-ql-score', '#cs-lbl-ql-score', 'showScorecard'],
                ['#cs-chk-ql-fib', '#cs-lbl-ql-fib', 'showAutoFib'],
                ['#cs-chk-ql-vsr', '#cs-lbl-ql-vsr', 'showVolSr'],
                ['#cs-chk-ql-smc', '#cs-lbl-ql-smc', 'showSmc'],
                ['#cs-chk-ql-klc', '#cs-lbl-ql-klc', 'showKlc'],
                ['#cs-chk-ql-mtf', '#cs-lbl-ql-mtf', 'showMtf'],
                ['#cs-chk-ql-acp', '#cs-lbl-ql-acp', 'showAcp'],
                ['#cs-chk-ql-top5', '#cs-lbl-ql-top5', 'showTop5'],
                ['#cs-chk-ql-classic', '#cs-lbl-ql-classic', 'showClassic'],
                ['#cs-chk-ql-avwap', '#cs-lbl-ql-avwap', 'showAvwap'],
                ['#cs-chk-ql-ml', '#cs-lbl-ql-ml', 'showMl'],
                ['#cs-chk-ql-cipher', '#cs-lbl-ql-cipher', 'showCipher'],
                ['#cs-chk-ql-mdiv', '#cs-lbl-ql-mdiv', 'showMdiv'],
                ['#cs-chk-ql-atrend', '#cs-lbl-ql-atrend', 'showAtrend'],
                ['#cs-chk-ql-nw', '#cs-lbl-ql-nw', 'showNw']
            ];
            map.forEach(([cid, lid, key]) => {
                const c = document.querySelector(cid);
                const l = document.querySelector(lid);
                if (c) c.checked = !!state[key];
                if (l) l.classList.toggle('active', !!state[key]);
                if (state[key]) ensureComputed(key);
            });
            if (persist) savePrefs();
            renderSummaryBar();
            renderTop5OscPanel();
            renderClassicOscPanel();
            renderTvOscPanel();
            if (state.showMtf) recomputeMtfAsyncIfNeeded();
            else renderMtfMatrixPanel();
            if (typeof state.redrawCallback === 'function') requestAnimationFrame(() => state.redrawCallback());
        },
        openBacktest: openBacktestModal,
        applyPreset: applyQuantPreset,
        openConsensus: openConsensusModal,
        openTimeMachine: openTimeMachineModal,
        openGuide: openGuideModal,
        openMiniZoom: openMiniChartZoomModal,
        getBottomAnalysisData,
        getBacktestEntrySets,
        getCompactQuantSummary,
        getOneilMetrics() {
            const candles = state.candles || [];
            if (candles.length < 25) return null;
            try {
                const tfMeta = getTfMeta(state.timeframe);
                const o = state.oneil || computeOneil(candles, tfMeta.isDaily);
                if (!o) return null;
                return {
                    activeDist25: Number(o.activeDist25) || 0,
                    status: o.status || '',
                    tone: o.tone || 'ok',
                    distCount: Array.isArray(o.distDays) ? o.distDays.length : 0,
                    hasLatestFtd: !!o.latestFtd
                };
            } catch (e) {
                return null;
            }
        },
        createModalA11yGuard,
        closeModals: closeAllModals,
        _p0TestHooks: {
            computeSmcSweepReversal,
            computeKeyLevelConfluence,
            computeAutoFibZones,
            computeVcp,
            computeVolumeSr,
            computeAnchoredVwap,
            computeTop5Pack,
            computeClassicPack,
            computeAutoPatterns,
            runBootstrapSimulation,
            getState: () => state
        },
    };

    // =========================================================================
    // [Package C-3] Instant 3-Year 14-Engine Signal Backtest Scorecard (Zero-Cost Client Engine)
    // =========================================================================
    function openBacktestModal() {
        closeAllModals();
        const candles = state.candles || [];
        if (candles.length < 30) {
            alert('신호 백테스트를 실행하려면 최소 30봉 이상의 캔들 데이터가 필요합니다.');
            return;
        }
        const st = state.stock || { name: '종목', code: '' };
        const tfMeta = getTfMeta(state.timeframe);

        // 14대 엔진 시그널을 읽기 전용으로 수집 (기존 상태 오염 없이 미계산 엔진만 임시 산출)
        const engines = [];
        const safeCollect = (id, name, icon, collectFn) => {
            try {
                const sigs = collectFn() || [];
                engines.push({ id, name, icon, signals: sigs });
            } catch (e) {
                engines.push({ id, name, icon, signals: [] });
            }
        };

        const idxByTime = new Map();
        candles.forEach((c, i) => idxByTime.set(String(c.time), i));

        safeCollect('autofib', '자동 피보나치 반응', '🌀', () => {
            const res = state.autoFib || computeAutoFibZones(candles);
            const list = (res && (res.allSignals || res.signals)) || [];
            return list.map(s => ({
                idx: s.idx != null ? s.idx : idxByTime.get(String(s.time)),
                time: s.time,
                dir: s.dir === 'short' || s.dir === 'bear' || s.type === 'sell' ? -1 : 1,
                price: s.price || (candles[s.idx] ? candles[s.idx].close : 0),
                label: s.label || (s.dir === 'short' || s.dir === 'bear' ? '피보 저항' : '피보 반등')
            }));
        });
        safeCollect('vsr', '볼륨 지지·저항', '🧱', () => {
            const v = state.volSr || computeVolumeSr(candles);
            return ((v && (v.allDiamonds || v.diamonds)) || []).map(d => {
                const ix = d.idx != null ? d.idx : idxByTime.get(String(d.time));
                const isSup = d.kind === 'sup';
                return {
                    idx: ix,
                    time: d.time,
                    dir: isSup ? 1 : -1,
                    price: d.price || (candles[ix] ? candles[ix].close : 0),
                    label: isSup ? '◆ 볼륨 지지 리테스트' : '◆ 볼륨 저항 리테스트'
                };
            });
        });
        const buildSmcSignals = (trainEnd) => {
            const smcOpts = trainEnd > 0
                ? { fullHistory: true, autoTrainEndIdx: trainEnd, dirMode: 'both' }
                : { fullHistory: true, dirMode: 'both' };
            const sw = computeSmcSweepReversal(candles, smcOpts);
            const selList = (sw && sw.selected && (sw.selected.allSignals || sw.selected.signals)) || [];
            const aggList = (sw && sw.byMode && sw.byMode.aggressive && (sw.byMode.aggressive.allSignals || sw.byMode.aggressive.signals)) || [];
            const maxEnd = trainEnd > 0 ? trainEnd : candles.length;
            const selValid = selList.filter(s => {
                const ix = s.idx != null ? s.idx : idxByTime.get(String(s.time));
                return Number.isFinite(ix) && ix >= 0 && ix + 10 < maxEnd;
            });
            const allowAutoFallback = !state.smcSweepMode || state.smcSweepMode === 'auto';
            const list = (!allowAutoFallback || selValid.length >= 2) ? selList : (aggList.length ? aggList : selList);
            return list.map(s => {
                const ix = s.idx != null ? s.idx : idxByTime.get(String(s.time));
                const isShort = s.dir === 'short' || s.dir === 'bear';
                return {
                    idx: ix,
                    time: s.time,
                    dir: isShort ? -1 : 1,
                    price: s.poolPrice || (candles[ix] ? candles[ix].close : 0),
                    label: `${isShort ? 'BSL 고점 스윕' : 'SSL 저점 스윕'}${s.score ? ` (${s.score}점)` : ''}`
                };
            });
        };
        const buildKlcSignals = (trainEnd) => {
            const kl = computeKeyLevelConfluence(
                candles,
                tfMeta,
                state.isOverseas,
                trainEnd > 0 ? { fullHistory: true, autoTrainEndIdx: trainEnd } : { fullHistory: true }
            );
            const list = (kl && kl.selected && (kl.selected.allSignals || kl.selected.signals)) || [];
            return list.map(s => {
                const ix = s.idx != null ? s.idx : idxByTime.get(String(s.time));
                const isShort = s.dir === 'short' || s.dir === 'bear' || s.side === 'short';
                return {
                    idx: ix,
                    time: s.time,
                    dir: isShort ? -1 : 1,
                    price: s.price || (candles[ix] ? candles[ix].close : 0),
                    label: `KLC ${s.kind || '반응'} ${isShort ? '저항' : '지지'}${s.score ? ` (${s.score}점)` : ''}`
                };
            });
        };
        safeCollect('smc', 'SMC 유동성 스윕', '🏛️', () => buildSmcSignals(0));
        safeCollect('klc', '키레벨 합류존', '🎯', () => buildKlcSignals(0));
        safeCollect('supertrend', '슈퍼트렌드 추세전환', '⚡', () => {
            const t5 = state.top5 || computeTop5Pack(candles, state.top5StPreset, state.top5WvfPreset);
            const dirs = t5 && t5.st && t5.st.dir;
            if (!Array.isArray(dirs)) return [];
            const out = [];
            for (let i = 1; i < dirs.length; i++) {
                if (dirs[i] && dirs[i - 1] && dirs[i] !== dirs[i - 1]) {
                    out.push({
                        idx: i,
                        time: candles[i].time,
                        dir: dirs[i] > 0 ? 1 : -1,
                        price: candles[i].close,
                        label: dirs[i] > 0 ? 'ST 상승전환' : 'ST 하락전환'
                    });
                }
            }
            return out;
        });
        safeCollect('classic', '클래식 스토캐스틱', '🌊', () => {
            const cl = state.classic || computeClassicPack(candles);
            if (!cl || !cl.stoch || !Array.isArray(cl.stoch.k)) return [];
            const out = [];
            for (let i = 2; i < cl.stoch.k.length; i++) {
                const pk = cl.stoch.k[i - 1], pd = cl.stoch.d[i - 1], ck = cl.stoch.k[i], cd = cl.stoch.d[i];
                if (pk == null || pd == null || ck == null || cd == null) continue;
                if (pk <= pd && ck > cd && ck <= 35) {
                    out.push({ idx: i, time: candles[i].time, dir: 1, price: candles[i].close, label: '스토캐스틱 과매도 골든' });
                } else if (pk >= pd && ck < cd && ck >= 65) {
                    out.push({ idx: i, time: candles[i].time, dir: -1, price: candles[i].close, label: '스토캐스틱 과매수 데드' });
                }
            }
            return out;
        });
        safeCollect('stockbee', 'Stockbee MB·EP', '🚀', () => {
            const sb = state.stockbee || computeStockbee(candles);
            return ((sb && (sb.allEvents || sb.events)) || []).map(e => ({
                idx: e.idx != null ? e.idx : idxByTime.get(String(e.time)),
                time: e.time,
                dir: e.dir === 'down' || e.type === '4down' ? -1 : 1,
                price: e.price || (candles[e.idx] ? candles[e.idx].close : 0),
                label: e.label || e.type || 'MB/EP'
            }));
        });
        safeCollect('avwap', '섀넌 앵커드 VWAP', '⚓', () => {
            const av = state.avwap || computeAnchoredVwap(candles);
            const longs = ((av && av.allEntrySignals) || []).map(s => ({
                idx: s.idx,
                time: s.time,
                dir: 1,
                price: s.price,
                label: s.label
            }));
            const shorts = ((av && (av.allSignals || av.signals || av.markers)) || [])
                .filter(s => s.dir === -1 || s.kind === 'fail_stop' || s.kind === 'close_exit' || s.kind === 'stop' || s.kind === 'exit')
                .map(s => ({
                    idx: s.idx != null ? s.idx : idxByTime.get(String(s.time)),
                    time: s.time,
                    dir: -1,
                    price: s.price || (candles[s.idx] ? candles[s.idx].close : 0),
                    label: s.label || 'AVWAP 이탈'
                }));
            return [...longs, ...shorts];
        });
        safeCollect('vcp', 'VCP 수축·피벗 돌파', '📐', () => collectCausalVcpBreakouts(candles));
        safeCollect('score', '4축 스코어 강세 전환', '📊', () => collectCausalScoreCrosses(candles));
        safeCollect('mtf', 'MTF MACD 모멘텀 전환', '🧩', () => collectCausalMtfSignals(candles, idxByTime, tfMeta));
        safeCollect('acp', '오토 패턴 경계 돌파', '🔺', () => collectCausalAcpBreakouts(candles));
        safeCollect('oneil', '오닐 FTD 바닥확인', '🛡️', () => {
            const on = state.oneil || computeOneil(candles, tfMeta.isDaily);
            const ftd = ((on && (on.allFtdDays || on.ftdDays)) || []).map(d => ({
                idx: d.idx != null ? d.idx : idxByTime.get(String(d.time)),
                time: d.time,
                dir: 1,
                price: d.price || (candles[d.idx] ? candles[d.idx].close : 0),
                label: '★ FTD'
            }));
            const dist = ((on && (on.allDistDays || on.distDays)) || []).map(d => ({
                idx: d.idx != null ? d.idx : idxByTime.get(String(d.time)),
                time: d.time,
                dir: -1,
                price: d.price || (candles[d.idx] ? candles[d.idx].close : 0),
                label: 'D 분배일'
            }));
            return [...ftd, ...dist];
        });
        if (window.ChartTvLegends) {
            safeCollect('ml', '로렌츠 ML 분류', '🤖', () => {
                const ml = state.ml || window.ChartTvLegends.computeLorentzianML(candles, { k: state.mlK, useKernel: state.mlUseKernel });
                return ((ml && ml.allEntrySignals) || []).map(s => ({ idx: s.idx, time: s.time, dir: s.dir, price: s.price, label: s.label }));
            });
            safeCollect('cipher', '웨이브·사이퍼B', '🌊', () => {
                const cp = state.cipher || window.ChartTvLegends.computeWaveCipherQqe(candles);
                return ((cp && cp.allEntrySignals) || []).map(s => ({ idx: s.idx, time: s.time, dir: s.dir, price: s.price, label: s.label }));
            });
            safeCollect('mdiv', '10종 다이버전스', '🔀', () => {
                const md = state.mdiv || window.ChartTvLegends.computeMultiDivergence(candles, { minDiv: state.mdivMin, showHidden: state.mdivHidden });
                return ((md && md.allEntrySignals) || []).map(s => ({ idx: s.idx, time: s.time, dir: s.dir, price: s.price, label: s.label }));
            });
            safeCollect('atrend', '알파트렌드 추세전환', '🎯', () => {
                const ap = state.atrend || window.ChartTvLegends.computeAlphaTrendPack(candles);
                return ((ap && ap.allEntrySignals) || []).map(s => ({ idx: s.idx, time: s.time, dir: s.dir, price: s.price, label: s.label }));
            });
            safeCollect('nw', '커널 회귀 반전', '📈', () => {
                const nw = state.nw || window.ChartTvLegends.computeKernelBands(candles, { mult: state.nwMult });
                return ((nw && (nw.allEntrySignals || nw.signals)) || []).map(s => ({
                    idx: s.idx != null ? s.idx : idxByTime.get(String(s.time)),
                    time: s.time,
                    dir: s.dir === -1 ? -1 : 1,
                    price: s.price || (candles[s.idx] ? candles[s.idx].close : 0),
                    label: s.label || (s.dir === -1 ? '▼ 커널 과열 반전' : '▲ 커널 과매도 반전')
                }));
            });
        }
        // [v134 / v136 P0-01] Include Quant Lab V2 (11 causal engines) & Active Indicator Library signals in 3Y Backtest Modal
        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBacktestEntrySets === 'function') {
            ['long', 'short'].forEach(dMode => {
                const dirNum = dMode === 'short' ? -1 : 1;
                const sets = window.ChartQuantLabV2.getBacktestEntrySets('all', dMode) || [];
                sets.forEach(sObj => {
                    if (!sObj || !Array.isArray(sObj.entries) || !sObj.entries.length) return;
                    const rawId = String(sObj.id || '');
                    const eid = rawId.startsWith('v2_') ? rawId : `v2_${rawId}`;
                    let target = engines.find(x => x.id === eid);
                    if (!target) {
                        target = { id: eid, name: sObj.name || rawId, icon: '🛰️', signals: [] };
                        engines.push(target);
                    }
                    sObj.entries.forEach(i => {
                        if (Number.isInteger(i) && candles[i]) {
                            target.signals.push({ idx: i, time: candles[i].time, dir: dirNum, price: candles[i].close, label: sObj.name || 'V2' });
                        }
                    });
                });
            });
        }
        // [v146] Include Quant Lab V3 (4 causal AI/Geometric/SSL/Probability engines) in 3Y Backtest Modal
        if (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getBacktestEntrySets === 'function') {
            ['long', 'short'].forEach(dMode => {
                const dirNum = dMode === 'short' ? -1 : 1;
                const sets = window.ChartQuantLabV3.getBacktestEntrySets('all', dMode) || [];
                sets.forEach(sObj => {
                    if (!sObj || !Array.isArray(sObj.entries) || !sObj.entries.length) return;
                    const rawId = String(sObj.id || '');
                    const eid = rawId.startsWith('v3_') ? rawId : `v3_${rawId}`;
                    let target = engines.find(x => x.id === eid);
                    if (!target) {
                        target = { id: eid, name: sObj.name || rawId, icon: '🧠', signals: [] };
                        engines.push(target);
                    }
                    sObj.entries.forEach(i => {
                        if (Number.isInteger(i) && candles[i]) {
                            target.signals.push({ idx: i, time: candles[i].time, dir: dirNum, price: candles[i].close, label: sObj.name || 'V3' });
                        }
                    });
                });
            });
        }
        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getBacktestEntrySets === 'function') {
            ['long', 'short'].forEach(dMode => {
                const dirNum = dMode === 'short' ? -1 : 1;
                const sets = window.ChartFormulaStudio.getBacktestEntrySets('active', dMode) || [];
                sets.forEach(sObj => {
                    if (!sObj || !Array.isArray(sObj.entries) || !sObj.entries.length) return;
                    const rawId = String(sObj.id || '');
                    const eid = rawId.startsWith('cf_') ? rawId : `cf_${rawId}`;
                    let target = engines.find(x => x.id === eid);
                    if (!target) {
                        target = { id: eid, name: sObj.name || rawId, icon: '📚', hasLookahead: Boolean(sObj.hasLookahead), signals: [] };
                        engines.push(target);
                    } else if (sObj.hasLookahead) {
                        target.hasLookahead = true;
                    }
                    sObj.entries.forEach(i => {
                        if (Number.isInteger(i) && candles[i]) {
                            target.signals.push({ idx: i, time: candles[i].time, dir: dirNum, price: candles[i].close, label: sObj.name || '도서관', hasLookahead: Boolean(sObj.hasLookahead) });
                        }
                    });
                });
            });
        }

        let nonOverlap = true;
        let btDir = 'long';
        let includeCost = false;
        let showOos = false;
        // [v136 U-02 / v138 U-04] Multi-Condition Regime Filter + Confirm Signal Combo + ATR Trailing
        let regimeFilter = 'none'; // 'none' | 'ema_bull' | 'ma150_up' | 'chop_trend'
        let confirmFilter = 'none'; // 'none' | 'pocket_pivot' | 'cipher_buy' | 'ml_buy' | 'active_lib_sig'
        let exitMode = 'fixed10';  // 'fixed10' | 'atr_trail'
        const roundTripCostPct = state.isOverseas ? 0.15 : 0.25;
        const oosSplitIdx = Math.floor(candles.length * 0.7);

        // [v138 P1-06] Scale long-term Stage2 MA by timeframe (1D:150, 1W:30, 1M:12)
        const _tfUpper = String(state.timeframe || '1D').toUpperCase();
        const _longMaLen = _tfUpper === '1W' ? 30 : (_tfUpper === '1M' ? 12 : 150);
        const _longMaLabel = _tfUpper === '1W' ? '30주MA(S2)' : (_tfUpper === '1M' ? '12월MA(S2)' : '150MA(S2)');

        // Precompute causal ATR(14), EMA(20/60), SMA(_longMaLen), CHOP(14) for U-02/U-04 (0ms)
        const _btCloses = candles.map(c => Number(c.close) || 0);
        const _btAtr14 = new Array(candles.length).fill(0);
        const _btEma20 = new Array(candles.length).fill(null);
        const _btEma60 = new Array(candles.length).fill(null);
        const _btSmaLong = new Array(candles.length).fill(null);
        const _btChop14 = new Array(candles.length).fill(50);
        let _trSum = 0, _e20 = _btCloses[0] || 0, _e60 = _btCloses[0] || 0, _sLong = 0;
        const _k20 = 2 / 21, _k60 = 2 / 61;
        const _trs = new Array(candles.length).fill(0);
        for (let i = 0; i < candles.length; i++) {
            const h = Number(candles[i].high) || _btCloses[i];
            const l = Number(candles[i].low) || _btCloses[i];
            const pc = i > 0 ? _btCloses[i - 1] : _btCloses[i];
            const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            _trs[i] = tr;
            if (i < 14) { _trSum += tr; _btAtr14[i] = _trSum / (i + 1); }
            else { _btAtr14[i] = (_btAtr14[i - 1] * 13 + tr) / 14; }
            _e20 = i === 0 ? _btCloses[0] : (_btCloses[i] * _k20 + _e20 * (1 - _k20));
            _e60 = i === 0 ? _btCloses[0] : (_btCloses[i] * _k60 + _e60 * (1 - _k60));
            if (i >= 19) _btEma20[i] = _e20;
            if (i >= 59) _btEma60[i] = _e60;
            _sLong += _btCloses[i];
            if (i >= _longMaLen) _sLong -= _btCloses[i - _longMaLen];
            if (i >= _longMaLen - 1) _btSmaLong[i] = _sLong / _longMaLen;
            if (i >= 14) {
                let sumTr = 0, hh = -Infinity, ll = Infinity;
                for (let k = i - 13; k <= i; k++) {
                    sumTr += _trs[k];
                    if (candles[k].high > hh) hh = candles[k].high;
                    if (candles[k].low < ll) ll = candles[k].low;
                }
                const rng = hh - ll;
                _btChop14[i] = (rng > 1e-9 && sumTr > 0) ? Math.min(100, Math.max(0, 100 * Math.log10(sumTr / rng) / Math.log10(14))) : 50;
            }
        }

        // [v149 P0-01 / P1-09 / P1-10] Dynamic OOS-aware confirmation map + strict causal max(A,B) execution time (0% lookahead)
        let _confirmIdxMap = {};
        const rebuildConfirmIdxMap = (activeEngines) => {
            const nextMap = {
                pocket_pivot: new Set(),
                cipher_buy: new Set(),
                ml_buy: new Set(),
                active_lib_sig: new Set()
            };
            (activeEngines || []).forEach(eObj => {
                if (!eObj || !Array.isArray(eObj.signals)) return;
                const eSet = new Set();
                eObj.signals.forEach(s => { if (Number.isFinite(s.idx)) eSet.add(`${s.idx}:${s.dir}`); });
                nextMap[`eng:${eObj.id}`] = eSet;
                if (eObj.id === 'oneil' || eObj.id === 'pocket' || eObj.id === 'v2_pocket') {
                    eSet.forEach(k => nextMap.pocket_pivot.add(k));
                } else if (eObj.id === 'cipher') {
                    eSet.forEach(k => nextMap.cipher_buy.add(k));
                } else if (eObj.id === 'ml') {
                    eSet.forEach(k => nextMap.ml_buy.add(k));
                } else if (String(eObj.id || '').startsWith('cf_') && !eObj.hasLookahead) {
                    eSet.forEach(k => nextMap.active_lib_sig.add(k));
                }
            });
            _confirmIdxMap = nextMap;
        };
        rebuildConfirmIdxMap(engines);

        // Returns causal execution bar index = max(A, B): if B happened at d <= 0 -> idx; if B confirmed later at d > 0 -> idx + d
        const resolveConfirmExecIdx = (idx, dirNum) => {
            if (confirmFilter === 'none') return idx;
            const set = _confirmIdxMap[confirmFilter];
            if (!set || set.size === 0) return -1;
            for (let d = 0; d >= -2; d--) {
                if (set.has(`${idx + d}:${dirNum}`)) return idx;
            }
            for (let d = 1; d <= 2; d++) {
                if (set.has(`${idx + d}:${dirNum}`)) return idx + d;
            }
            return -1;
        };

        const passesRegimeOnly = (idx, dirNum) => {
            if (regimeFilter === 'none') return true;
            if (regimeFilter === 'ema_bull') {
                if (_btEma20[idx] == null || _btEma60[idx] == null) return false;
                return dirNum > 0 ? (_btEma20[idx] > _btEma60[idx]) : (_btEma20[idx] < _btEma60[idx]);
            }
            if (regimeFilter === 'ma150_up') {
                if (_btSmaLong[idx] == null) return false;
                const slopeLag = Math.min(5, Math.max(1, Math.floor(_longMaLen / 6)));
                const prevLong = _btSmaLong[Math.max(0, idx - slopeLag)];
                if (prevLong == null) return false;
                return dirNum > 0 ? (_btCloses[idx] > _btSmaLong[idx] && _btSmaLong[idx] >= prevLong) : (_btCloses[idx] < _btSmaLong[idx] && _btSmaLong[idx] <= prevLong);
            }
            if (regimeFilter === 'chop_trend') {
                return _btChop14[idx] < 50;
            }
            return true;
        };

        // [v149 P0-02] Strict Open-Gap-First chronological fill ordering (Long/Short symmetric) + S1 audit metadata
        const simAtrTrailReturn = (startIdx, dirNum, feePct, maxEndIdx) => {
            const entry = _btCloses[startIdx];
            const atr = _btAtr14[startIdx] > 0 ? _btAtr14[startIdx] : entry * 0.02;
            const riskDist = atr * 1.5;
            let sl = dirNum > 0 ? (entry - riskDist) : (entry + riskDist);
            const tp1 = dirNum > 0 ? (entry + riskDist * 1.5) : (entry - riskDist * 1.5);
            const tp2 = dirNum > 0 ? (entry + atr * 3.0) : (entry - atr * 3.0);
            let partialDone = false;
            let partialPct = 0;
            const limitEnd = Math.min(maxEndIdx, startIdx + 20);
            let exitIdx = limitEnd;
            let exitPrice = _btCloses[limitEnd];
            let exitReason = '20봉 만기 청산';
            let gapFilled = false;
            let remPct = 0;
            const pctOf = (px) => (((px - entry) / entry) * 100 * dirNum);
            for (let k = startIdx + 1; k <= limitEnd; k++) {
                const op = Number(candles[k].open) || _btCloses[k];
                const hi = Number(candles[k].high) || _btCloses[k];
                const lo = Number(candles[k].low) || _btCloses[k];
                const cl = _btCloses[k];
                // Step 1: Market-Open gap conditions happen BEFORE intraday H/L
                if (dirNum > 0 ? (op <= sl) : (op >= sl)) {
                    remPct = pctOf(op);
                    exitIdx = k;
                    exitPrice = op;
                    exitReason = partialDone ? '시가갭 본절/트레일' : '시가갭 SL 손절';
                    gapFilled = true;
                    break;
                }
                if (dirNum > 0 ? (op >= tp2) : (op <= tp2)) {
                    if (!partialDone) {
                        partialDone = true;
                        partialPct = pctOf(op);
                    }
                    remPct = pctOf(op);
                    exitIdx = k;
                    exitPrice = op;
                    exitReason = '시가갭 TP2 전량익절';
                    gapFilled = true;
                    break;
                }
                if (!partialDone && (dirNum > 0 ? (op >= tp1) : (op <= tp1))) {
                    partialDone = true;
                    partialPct = pctOf(op);
                    sl = entry;
                    gapFilled = true;
                }
                // Step 2: Intraday H/L checks for remaining quantity (conservative SL-before-TP when open inside band)
                const hitSl = dirNum > 0 ? (lo <= sl) : (hi >= sl);
                if (hitSl) {
                    remPct = pctOf(sl);
                    exitIdx = k;
                    exitPrice = sl;
                    exitReason = partialDone ? 'TP1후 본절/트레일' : '장중 SL 손절';
                    break;
                }
                if (!partialDone && (dirNum > 0 ? (hi >= tp1) : (lo <= tp1))) {
                    partialDone = true;
                    partialPct = pctOf(tp1);
                    sl = entry;
                }
                if (dirNum > 0 ? (hi >= tp2) : (lo <= tp2)) {
                    remPct = pctOf(tp2);
                    exitIdx = k;
                    exitPrice = tp2;
                    exitReason = '장중 TP2 익절';
                    break;
                }
                // ATR Trailing stop update at bar close after TP1
                if (partialDone) {
                    const trail = dirNum > 0 ? (cl - atr * 1.5) : (cl + atr * 1.5);
                    if (dirNum > 0 && trail > sl) sl = trail;
                    if (dirNum < 0 && trail < sl) sl = trail;
                }
                if (k === limitEnd) {
                    remPct = pctOf(cl);
                    exitPrice = cl;
                    exitReason = partialDone ? 'TP1후 만기 청산' : '20봉 만기 청산';
                }
            }
            const blended = partialDone ? (0.5 * partialPct + 0.5 * remPct) : remPct;
            return { ret: blended - feePct, exitIdx, exitPrice, exitReason, partialDone, gapFilled };
        };

        // [v149 P1-01] Shared causal barrier simulator for 5x5 sensitivity heatmap (exact open-gap fills)
        const simBarrierReturn = (startIdx, dirNum, slM, tpM, feePct, maxEndIdx) => {
            const entry = _btCloses[startIdx];
            const atr = _btAtr14[startIdx] > 0 ? _btAtr14[startIdx] : entry * 0.02;
            const slPx = dirNum > 0 ? (entry - atr * slM) : (entry + atr * slM);
            const tpPx = dirNum > 0 ? (entry + atr * tpM) : (entry - atr * tpM);
            const limitEnd = Math.min(maxEndIdx, startIdx + 20);
            const pctOf = (px) => (((px - entry) / entry) * 100 * dirNum);
            let exitIdx = limitEnd;
            let rawRet = pctOf(_btCloses[limitEnd]);
            for (let k = startIdx + 1; k <= limitEnd; k++) {
                const op = Number(candles[k].open) || _btCloses[k];
                const hi = Number(candles[k].high) || _btCloses[k];
                const lo = Number(candles[k].low) || _btCloses[k];
                if (dirNum > 0 ? (op <= slPx) : (op >= slPx)) { rawRet = pctOf(op); exitIdx = k; break; }
                if (dirNum > 0 ? (op >= tpPx) : (op <= tpPx)) { rawRet = pctOf(op); exitIdx = k; break; }
                if (dirNum > 0 ? (lo <= slPx) : (hi >= slPx)) { rawRet = pctOf(slPx); exitIdx = k; break; }
                if (dirNum > 0 ? (hi >= tpPx) : (lo <= tpPx)) { rawRet = pctOf(tpPx); exitIdx = k; break; }
            }
            return { ret: rawRet - feePct, exitIdx };
        };

        const resolveCausalCandidates = (sigList, wantDir, minStartIdx, maxEndExclusive, minHorizon) => {
            const seenExec = new Set();
            const out = [];
            for (let i = 0; i < (sigList || []).length; i++) {
                const s = sigList[i];
                if (!s || !Number.isFinite(s.idx) || s.dir !== wantDir) continue;
                const execIdx = resolveConfirmExecIdx(s.idx, wantDir);
                if (execIdx < minStartIdx || execIdx + minHorizon >= maxEndExclusive) continue;
                if (!passesRegimeOnly(execIdx, wantDir)) continue;
                if (seenExec.has(execIdx)) continue;
                seenExec.add(execIdx);
                out.push({
                    ...s,
                    origIdx: s.idx,
                    origTime: s.time,
                    idx: execIdx,
                    time: candles[execIdx].time,
                    confirmLag: execIdx - s.idx
                });
            }
            out.sort((a, b) => a.idx - b.idx);
            return out;
        };

        const evalEngine = (eng, useNonOverlap, dirMode, applyCost) => {
            const wantDir = dirMode === 'short' ? -1 : 1;
            const feePct = applyCost ? roundTripCostPct : 0;
            const minHorizon = exitMode === 'atr_trail' ? 20 : 10;
            const valid = resolveCausalCandidates(eng.signals, wantDir, 0, candles.length, minHorizon);
            const trades = [];
            let eq = 100;
            const firstTradeBar = valid.length ? valid[0].idx : 0;
            const eqPts = [{ label: '시작', val: 100, barIdx: firstTradeBar }];
            let win10 = 0, sum5 = 0, sum10 = 0, sum20 = 0, cnt20 = 0;
            let grossWin = 0, grossLoss = 0, sumMfe = 0, sumMae = 0;
            let nextAllowedIdx = -1;
            for (let vi = 0; vi < valid.length; vi++) {
                const s = valid[vi];
                if (useNonOverlap && s.idx < nextAllowedIdx) continue;
                const entry = candles[s.idx].close;
                if (!(entry > 0)) continue;
                const c5 = candles[s.idx + 5];
                const c10 = candles[s.idx + 10];
                const has20 = s.idx + 20 < candles.length;
                const c20 = has20 ? candles[s.idx + 20] : null;
                const r5 = (((c5.close - entry) / entry) * 100 * s.dir) - feePct;
                let r10;
                let actualExitIdx = s.idx + 10;
                let exitPrice = c10 ? c10.close : entry;
                let exitReason = '10봉 고정 청산';
                let gapFilled = false;
                let partialDone = false;
                if (exitMode === 'atr_trail') {
                    const sim = simAtrTrailReturn(s.idx, s.dir, feePct, candles.length - 1);
                    r10 = sim.ret;
                    actualExitIdx = sim.exitIdx;
                    exitPrice = sim.exitPrice;
                    exitReason = sim.exitReason;
                    gapFilled = sim.gapFilled;
                    partialDone = sim.partialDone;
                    if (useNonOverlap) nextAllowedIdx = sim.exitIdx + 1;
                } else {
                    if (useNonOverlap) nextAllowedIdx = s.idx + 10;
                    r10 = (((c10.close - entry) / entry) * 100 * s.dir) - feePct;
                }
                const r20 = c20 ? ((((c20.close - entry) / entry) * 100 * s.dir) - feePct) : null;
                let maxF = 0, maxA = 0;
                const endI = Math.min(candles.length - 1, actualExitIdx);
                for (let k = s.idx + 1; k <= endI; k++) {
                    const hiR = ((candles[k].high - entry) / entry) * 100 * s.dir;
                    const loR = ((candles[k].low - entry) / entry) * 100 * s.dir;
                    const fav = Math.max(hiR, loR);
                    const adv = Math.min(hiR, loR);
                    if (fav > maxF) maxF = fav;
                    if (adv < maxA) maxA = adv;
                }
                if (r10 > 0) { win10++; grossWin += r10; }
                else { grossLoss += Math.abs(r10); }
                sum5 += r5; sum10 += r10; sumMfe += maxF; sumMae += maxA;
                if (r20 != null) { sum20 += r20; cnt20++; }
                eq *= (1 + Math.max(-99, r10) / 100);
                const tStr = formatCandleTime(s.time);
                const origDateStr = formatCandleTime(s.origTime);
                const exitDateStr = candles[actualExitIdx] ? formatCandleTime(candles[actualExitIdx].time) : tStr;
                eqPts.push({ label: tStr, val: eq, barIdx: Math.min(candles.length - 1, actualExitIdx) });
                trades.push({
                    ...s,
                    dateStr: tStr,
                    origDateStr,
                    exitIdx: actualExitIdx,
                    exitDateStr,
                    exitPrice,
                    exitReason,
                    gapFilled,
                    partialDone,
                    feeApplied: feePct,
                    entry, r5, r10, r20, mfe: maxF, mae: maxA
                });
            }
            const n = trades.length;
            const isValid = resolveCausalCandidates(eng.signals, wantDir, 0, oosSplitIdx, minHorizon);
            let isNextAllowedIdx = -1;
            let isCount = 0, isWins = 0, isEq = 100;
            const isFirstBar = isValid.length ? isValid[0].idx : 0;
            const isEqPts = [{ label: '시작', val: 100, barIdx: isFirstBar }];
            for (let vi = 0; vi < isValid.length; vi++) {
                const s = isValid[vi];
                if (useNonOverlap && s.idx < isNextAllowedIdx) continue;
                const entry = candles[s.idx].close;
                if (!(entry > 0)) continue;
                let r10, isExIdx = s.idx + 10;
                if (exitMode === 'atr_trail') {
                    const sim = simAtrTrailReturn(s.idx, s.dir, feePct, oosSplitIdx - 1);
                    r10 = sim.ret;
                    isExIdx = sim.exitIdx;
                    if (useNonOverlap) isNextAllowedIdx = sim.exitIdx + 1;
                } else {
                    if (useNonOverlap) isNextAllowedIdx = s.idx + 10;
                    const c10 = candles[s.idx + 10];
                    r10 = (((c10.close - entry) / entry) * 100 * s.dir) - feePct;
                }
                isCount++;
                if (r10 > 0) isWins++;
                isEq *= (1 + Math.max(-99, r10) / 100);
                isEqPts.push({ label: formatCandleTime(s.time), val: isEq, barIdx: Math.min(oosSplitIdx - 1, isExIdx) });
            }
            const oosValid = resolveCausalCandidates(eng.signals, wantDir, oosSplitIdx, candles.length, minHorizon);
            let oosNextAllowedIdx = 0;
            let oosCount = 0, oosWins = 0, oosEq = isEq;
            const oosEqPts = [{ label: 'OOS 시작', val: isEq, barIdx: Math.min(candles.length - 1, oosSplitIdx) }];
            for (let vi = 0; vi < oosValid.length; vi++) {
                const s = oosValid[vi];
                if (useNonOverlap && s.idx < oosNextAllowedIdx) continue;
                const entry = candles[s.idx].close;
                if (!(entry > 0)) continue;
                let r10, oosExIdx = s.idx + 10;
                if (exitMode === 'atr_trail') {
                    const sim = simAtrTrailReturn(s.idx, s.dir, feePct, candles.length - 1);
                    r10 = sim.ret;
                    oosExIdx = sim.exitIdx;
                    if (useNonOverlap) oosNextAllowedIdx = sim.exitIdx + 1;
                } else {
                    if (useNonOverlap) oosNextAllowedIdx = s.idx + 10;
                    const c10 = candles[s.idx + 10];
                    r10 = (((c10.close - entry) / entry) * 100 * s.dir) - feePct;
                }
                oosCount++;
                if (r10 > 0) oosWins++;
                oosEq *= (1 + Math.max(-99, r10) / 100);
                oosEqPts.push({ label: formatCandleTime(s.time), val: oosEq, barIdx: Math.min(candles.length - 1, oosExIdx) });
            }
            const isWinRate = isCount > 0 ? (isWins / isCount) * 100 : 0;
            const oosWinRate = oosCount > 0 ? (oosWins / oosCount) * 100 : 0;
            let oosStatus = 'low';
            let oosTag = '표본부족';
            if (oosCount >= 2 && isCount >= 1) {
                if (oosWinRate >= isWinRate - 10) {
                    oosStatus = 'ok';
                    oosTag = '✅ 유지';
                } else {
                    oosStatus = 'warn';
                    oosTag = '⚠️ 괴리';
                }
            }
            const expectancyPct = n > 0 ? sum10 / n : 0;
            return {
                ...eng,
                validCandidates: valid,
                trades,
                eqPts,
                count: n,
                winRate10: n > 0 ? (win10 / n) * 100 : 0,
                avg5: n > 0 ? sum5 / n : 0,
                avg10: expectancyPct,
                expectancyPct,
                avg20: cnt20 > 0 ? sum20 / cnt20 : null,
                pf: grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0),
                mfe: n > 0 ? sumMfe / n : 0,
                mae: n > 0 ? sumMae / n : 0,
                finalEq: eq - 100,
                oos: {
                    isCount,
                    oosCount,
                    isWinRate,
                    oosWinRate,
                    status: oosStatus,
                    tag: oosTag,
                    isEqPts,
                    oosEqPts,
                    finalOosEq: oosEq - 100
                }
            };
        };

        // [v136 P1-05 / v149 P1-09] Recompute SMC/KLC strictly on IS boundary AND rebuild confirm map for A+B OOS consistency
        const smcOosCache = { on: null, off: null };
        const klcOosCache = { on: null, off: null };
        let lastResolvedEngines = engines;
        const computeAllResults = () => {
            const key = showOos ? 'on' : 'off';
            const trainEnd = showOos ? oosSplitIdx : 0;
            if (!smcOosCache[key]) {
                try { smcOosCache[key] = buildSmcSignals(trainEnd); } catch (e) { smcOosCache[key] = []; }
            }
            if (!klcOosCache[key]) {
                try { klcOosCache[key] = buildKlcSignals(trainEnd); } catch (e) { klcOosCache[key] = []; }
            }
            const resolvedEngines = engines.map(eng => (
                eng.id === 'smc'
                    ? { ...eng, signals: smcOosCache[key] }
                    : (eng.id === 'klc' ? { ...eng, signals: klcOosCache[key] } : eng)
            ));
            lastResolvedEngines = resolvedEngines;
            rebuildConfirmIdxMap(resolvedEngines);
            return resolvedEngines
                .map(useEng => evalEngine(useEng, nonOverlap, btDir, includeCost))
                .sort((a, b) => {
                    const pa = a.count > 0 ? (Number.isFinite(a.pf) ? a.pf : 1e9) : -1;
                    const pb = b.count > 0 ? (Number.isFinite(b.pf) ? b.pf : 1e9) : -1;
                    return pb - pa;
                });
        };

        let results = computeAllResults();
        let selectedId = (results.find(r => r.count > 0) || results[0]).id;

        const overlay = document.createElement('div');
        overlay.className = 'cql-modal-overlay';
        overlay.id = 'cql-backtest-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');

        const drawEq = (cv, res) => {
            if (!cv || !res) return;
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = Math.max(240, cv.clientWidth || 320);
            const h = 140;
            cv.width = Math.round(w * dpr);
            cv.height = Math.round(h * dpr);
            const ctx = cv.getContext('2d');
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, w, h);

            const useOosTwoTone = !!(showOos && res.oos && Array.isArray(res.oos.isEqPts) && Array.isArray(res.oos.oosEqPts) && (res.oos.isEqPts.length + res.oos.oosEqPts.length > 2));
            const isPts = useOosTwoTone ? res.oos.isEqPts : [];
            const oosTail = useOosTwoTone ? res.oos.oosEqPts.slice(1) : [];
            const pts = useOosTwoTone ? [...isPts, ...oosTail] : (res.eqPts || [{ val: 100 }]);
            const splitPtIdx = useOosTwoTone ? (isPts.length - 1) : -1;
            // [v218 Track B-2] Compute passive Buy-and-Hold benchmark curve over matching candle span
            const bhVals = [];
            let bhFinalPct = null;
            if (Array.isArray(candles) && candles.length >= 2) {
                const trsAll = Array.isArray(res.trades) ? res.trades : [];
                // [v225 P1-11] Chronologically align Buy-and-Hold curve 1:1 to each strategy point's barIdx & OOS divider
                const firstPtBar = (pts[0] && Number.isFinite(pts[0].barIdx)) ? pts[0].barIdx : ((trsAll.length && Number.isFinite(trsAll[0].idx)) ? trsAll[0].idx : 0);
                const startBar = Math.max(0, Math.min(candles.length - 2, firstPtBar));
                const lastPtBar = (pts.length && Number.isFinite(pts[pts.length - 1].barIdx)) ? pts[pts.length - 1].barIdx : (candles.length - 1);
                const endBar = Math.max(startBar, Math.min(candles.length - 1, lastPtBar));
                const baseCl = Number(candles[startBar] && candles[startBar].close);
                const endCl = Number(candles[endBar] && candles[endBar].close);
                if (baseCl > 0 && endCl > 0 && pts.length >= 2) {
                    bhFinalPct = ((endCl / baseCl) - 1) * 100;
                    for (let i = 0; i < pts.length; i++) {
                        const biRaw = Number.isFinite(pts[i] && pts[i].barIdx)
                            ? pts[i].barIdx
                            : Math.round(startBar + (i / (pts.length - 1)) * (endBar - startBar));
                        const bi = Math.max(0, Math.min(candles.length - 1, biRaw));
                        const cl = Number(candles[bi] && candles[bi].close) || baseCl;
                        bhVals.push(100 * (cl / baseCl));
                    }
                }
            }
            const vals = pts.map(p => p.val);
            const allScaleVals = bhVals.length ? vals.concat(bhVals) : vals;
            const minV = Math.min(95, ...allScaleVals);
            const maxV = Math.max(105, ...allScaleVals);
            const padL = 46, padR = 14, padT = 16, padB = 22;
            const xOf = (i) => padL + (i / Math.max(1, pts.length - 1)) * (w - padL - padR);
            const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV || 1)) * (h - padT - padB);
            const y100 = yOf(100);
            ctx.strokeStyle = isLight ? 'rgba(100,116,139,0.35)' : 'rgba(148,163,184,0.3)';
            ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(padL, y100); ctx.lineTo(w - padR, y100); ctx.stroke();
            ctx.setLineDash([]);
            if (bhVals.length >= 2) {
                ctx.save();
                ctx.strokeStyle = isLight ? 'rgba(100,116,139,0.72)' : 'rgba(148,163,184,0.68)';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                bhVals.forEach((bv, i) => {
                    const x = xOf(i), y = yOf(bv);
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                });
                ctx.stroke();
                ctx.restore();
            }

            const dispFinalEq = useOosTwoTone ? res.oos.finalOosEq : res.finalEq;
            const isPos = dispFinalEq >= 0;
            const lineClr = isPos ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');

            if (useOosTwoTone) {
                const splitX = xOf(splitPtIdx);
                ctx.save();
                ctx.strokeStyle = isLight ? 'rgba(100,116,139,0.55)' : 'rgba(148,163,184,0.48)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath(); ctx.moveTo(splitX, padT + 6); ctx.lineTo(splitX, h - padB); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
                ctx.font = '700 9.5px monospace';
                ctx.textAlign = 'center';
                ctx.fillText('IS | OOS', Math.max(padL + 26, Math.min(w - padR - 26, splitX)), h - 6);
                ctx.restore();

                // IS segment (#3b82f6)
                if (isPts.length >= 2) {
                    ctx.beginPath();
                    for (let i = 0; i <= splitPtIdx; i++) {
                        const x = xOf(i), y = yOf(pts[i].val);
                        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    }
                    ctx.strokeStyle = '#3b82f6';
                    ctx.lineWidth = 2.2;
                    ctx.stroke();
                }
                // OOS segment (#10b981 or #f59e0b if degraded)
                if (oosTail.length >= 1) {
                    const oosClr = res.oos.status === 'warn' ? (isLight ? '#b45309' : '#f59e0b') : (isLight ? '#059669' : '#10b981');
                    ctx.beginPath();
                    for (let i = splitPtIdx; i < pts.length; i++) {
                        const x = xOf(i), y = yOf(pts[i].val);
                        if (i === splitPtIdx) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    }
                    ctx.strokeStyle = oosClr;
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                }
            } else {
                ctx.beginPath();
                pts.forEach((p, i) => {
                    const x = xOf(i), y = yOf(p.val);
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                });
                ctx.strokeStyle = lineClr;
                ctx.lineWidth = 2.2;
                ctx.stroke();
            }

            ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
            ctx.font = '10px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(`${(maxV - 100).toFixed(0)}%`, 4, padT + 6);
            ctx.fillText('0%', 16, y100 + 3);
            ctx.fillText(`${(minV - 100).toFixed(0)}%`, 4, h - padB);
            ctx.fillStyle = useOosTwoTone ? (isLight ? '#1d4ed8' : '#93c5fd') : lineClr;
            ctx.font = 'bold 11px Pretendard, sans-serif';
            const expTxt = res.count ? ` · 기대값 ${res.expectancyPct >= 0 ? '+' : ''}${res.expectancyPct.toFixed(2)}%` : '';
            const bhTxt = bhFinalPct != null ? ` · B&H ${bhFinalPct >= 0 ? '+' : ''}${bhFinalPct.toFixed(1)}%` : '';
            const eqLbl = exitMode === 'atr_trail' ? '트레일 누적' : '10봉 누적';
            let titleTxt = `${res.icon} ${res.name} · ${eqLbl} ${dispFinalEq >= 0 ? '+' : ''}${dispFinalEq.toFixed(1)}%${bhTxt}${expTxt} (${res.count}회)`;
            const maxTxtW = Math.max(120, w - padL - padR - 8);
            while (titleTxt.length > 10 && ctx.measureText(titleTxt).width > maxTxtW) {
                titleTxt = titleTxt.slice(0, -2) + '…';
            }
            ctx.fillText(titleTxt, padL + 6, padT + 2);
        };

        const renderBody = () => {
            const isLight = !!(document.body && document.body.classList.contains('light-theme'));
            const cur = results.find(r => r.id === selectedId) || results[0];
            const dirBtnStyle = (d) => {
                const on = btDir === d;
                const clr = d === 'short' ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#059669' : '#34d399');
                const bg = on
                    ? (d === 'short' ? (isLight ? '#fef2f2' : 'rgba(248,113,113,0.18)') : (isLight ? '#ecfdf5' : 'rgba(52,211,153,0.18)'))
                    : (isLight ? '#f8fafc' : 'rgba(15,23,42,0.5)');
                const bd = on ? clr : (isLight ? '#cbd5e1' : 'rgba(148,163,184,0.28)');
                return `padding:3px 9px; border-radius:6px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid ${bd}; background:${bg}; color:${on ? clr : (isLight ? '#475569' : '#94a3b8')};`;
            };
            overlay.innerHTML = `
                <div class="cql-modal" style="width:min(94vw, 960px); max-width:100%; max-height:90vh; overflow-y:auto; padding:16px 18px; box-sizing:border-box;">
                    <div class="cql-modal-head">
                        <div>
                            <h3 style="margin:0; font-size:16px;">📈 3년 원클릭 18대 신호 백테스트 스코어카드 — ${(document.body && document.body.classList.contains('tv2-replay-blind')) ? '🙈 블라인드 종목 (BLIND)' : `${esc(st.name)} (${esc(st.code)})`}</h3>
                            <div style="font-size:11.5px; color:${isLight ? '#475569' : '#94a3b8'}; margin-top:3px; display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px;">
                                <span>현재 차트 ${candles.length}봉(${esc(state.timeframe)}) 기준 · ${exitMode === 'atr_trail' ? '완전 20봉 윈도우 진입 → ATR 트레일링 청산 시뮬레이션' : '완전 10봉 윈도우 진입 → 5/10/20봉 보유 시뮬레이션'} (${includeCost ? `왕복 비용 ${roundTripCostPct}% 차감 반영` : '수수료 미포함 참고 통계'})</span>
                                <span style="display:inline-flex; align-items:center; gap:4px;">
                                    <button type="button" data-bt-dir="long" style="${dirBtnStyle('long')}">롱(매수)</button>
                                    <button type="button" data-bt-dir="short" style="${dirBtnStyle('short')}">숏(매도)</button>
                                </span>
                                <label style="display:inline-flex; align-items:center; gap:5px; font-weight:700; color:${isLight ? '#0369a1' : '#7dd3fc'}; cursor:pointer; user-select:none;">
                                    <input type="checkbox" id="cql-bt-nonoverlap" ${nonOverlap ? 'checked' : ''}>
                                    <span>${exitMode === 'atr_trail' ? '비중첩 트레일 포지션' : '비중첩 10봉 포지션'}</span>
                                </label>
                                <label style="display:inline-flex; align-items:center; gap:5px; font-weight:700; color:${isLight ? '#b45309' : '#fbbf24'}; cursor:pointer; user-select:none;" title="거래당 왕복 수수료·슬리피지(${roundTripCostPct}%)를 수익률에서 차감">
                                    <input type="checkbox" id="cql-bt-cost-chk" ${includeCost ? 'checked' : ''}>
                                    <span>💸 비용(${roundTripCostPct}%)</span>
                                </label>
                                <label style="display:inline-flex; align-items:center; gap:5px; font-weight:700; color:${isLight ? '#6d28d9' : '#c4b5fd'}; cursor:pointer; user-select:none;" title="전반 70%(IS)와 후반 30%(OOS) 구간의 승률 유지력 검증 (SMC/KLC IS 경계 엄격 분리)">
                                    <input type="checkbox" id="cql-bt-oos-chk" ${showOos ? 'checked' : ''}>
                                    <span>🧪 70/30 OOS</span>
                                </label>
                                <label style="display:inline-flex; align-items:center; gap:5px; font-weight:700; color:${isLight ? '#047857' : '#34d399'}; cursor:pointer; user-select:none;" title="1.5×ATR 손절 · +1.5R 50% 분할익절 후 본절 스탑 · 3×ATR 익절 및 ATR 트레일링">
                                    <input type="checkbox" id="cql-bt-atr-trail-chk" ${exitMode === 'atr_trail' ? 'checked' : ''}>
                                    <span>🎯 ATR 1.5×/3× 트레일링</span>
                                </label>
                                <select id="cql-bt-regime-sel" aria-label="레짐 필터 선택" style="padding:2px 7px; border-radius:6px; font-size:11px; font-weight:700; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(148,163,184,0.32)'}; background:${isLight ? '#f8fafc' : 'rgba(15,23,42,0.8)'}; color:${isLight ? '#0f172a' : '#e2e8f0'};">
                                    <option value="none" ${regimeFilter === 'none' ? 'selected' : ''}>🔗 결합 필터: 없음 (단독)</option>
                                    <option value="ema_bull" ${regimeFilter === 'ema_bull' ? 'selected' : ''}>🔗 필터: EMA20/60 추세정배열</option>
                                    <option value="ma150_up" ${regimeFilter === 'ma150_up' ? 'selected' : ''}>🔗 필터: ${_longMaLabel} 장기상승</option>
                                    <option value="chop_trend" ${regimeFilter === 'chop_trend' ? 'selected' : ''}>🔗 필터: CHOP&lt;50 추세장</option>
                                </select>
                                <select id="cql-bt-confirm-sel" aria-label="결합 확인 신호 선택" style="padding:2px 7px; border-radius:6px; font-size:11px; font-weight:700; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(16,185,129,0.4)'}; background:${isLight ? '#f0fdf4' : 'rgba(16,185,129,0.12)'}; color:${isLight ? '#065f46' : '#6ee7b7'};">
                                    <option value="none" ${confirmFilter === 'none' ? 'selected' : ''}>➕ A+B 결합 확인: 없음</option>
                                    <option value="pocket_pivot" ${confirmFilter === 'pocket_pivot' ? 'selected' : ''}>➕ ±2봉 오닐/포켓피봇 확인</option>
                                    <option value="cipher_buy" ${confirmFilter === 'cipher_buy' ? 'selected' : ''}>➕ ±2봉 웨이브-사이퍼 확인</option>
                                    <option value="ml_buy" ${confirmFilter === 'ml_buy' ? 'selected' : ''}>➕ ±2봉 로렌츠 ML 확인</option>
                                    <option value="active_lib_sig" ${confirmFilter === 'active_lib_sig' ? 'selected' : ''}>➕ ±2봉 활성 도서관 신호 확인</option>
                                    ${(lastResolvedEngines || engines).filter(e => e && ((Array.isArray(e.signals) && e.signals.length >= 2) || confirmFilter === `eng:${e.id}`)).map(e => `<option value="eng:${esc(e.id)}" ${confirmFilter === `eng:${e.id}` ? 'selected' : ''}>➕ ±2봉 ${esc(e.name)}</option>`).join('')}
                                </select>
                                <button type="button" id="cql-bt-sens-btn" style="padding:2px 8px; border-radius:6px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid ${isLight ? '#a78bfa' : 'rgba(167,139,250,0.45)'}; background:${isLight ? '#f5f3ff' : 'rgba(139,92,246,0.16)'}; color:${isLight ? '#5b21b6' : '#ddd6fe'};" title="선택한 엔진의 손절(SL 1.0~2.0×ATR) × 익절(TP 2.0~4.0×ATR) 5×5 민감도 히트맵으로 과최적화 여부를 즉시 진단">🔬 5×5 민감도 히트맵</button>
                                <button type="button" id="cql-bt-apply-combo-btn" style="padding:2px 8px; border-radius:6px; font-size:11px; font-weight:800; cursor:pointer; border:1px solid ${isLight ? '#059669' : 'rgba(16,185,129,0.45)'}; background:${isLight ? '#ecfdf5' : 'rgba(16,185,129,0.16)'}; color:${isLight ? '#065f46' : '#6ee7b7'};" title="선택한 우승 엔진(및 결합 B엔진)을 현재 라이브 차트에 즉시 활성화하고 사용자 프리셋으로 저장합니다">📌 이 조합 차트 적용·프리셋 저장</button>
                            </div>
                            <div id="cql-bt-sens-slot" style="display:none; margin-top:8px;"></div>
                        </div>
                        <button type="button" class="cql-close-btn" id="cql-bt-close" aria-label="닫기">✕</button>
                    </div>

                    <div style="overflow-x:auto; margin:12px 0 14px;">
                        <table class="cql-bt-table" style="width:100%; min-width:0; border-collapse:collapse; font-size:12px; white-space:nowrap;">
                            <thead>
                                <tr style="border-bottom:1px solid rgba(148,163,184,0.25); color:${isLight ? '#334155' : '#94a3b8'}; text-align:right;">
                                    <th style="text-align:left; padding:7px 8px;">퀀트 엔진 (클릭해 상세 보기)</th>
                                    <th style="padding:7px 7px;">신호 수</th>
                                    <th style="padding:7px 7px;">${exitMode === 'atr_trail' ? '트레일 승률' : '10봉 승률'}</th>
                                    <th style="padding:7px 7px;">평균 5봉</th>
                                    <th style="padding:7px 7px;">${exitMode === 'atr_trail' ? '평균 트레일' : '평균 10봉'}</th>
                                    <th style="padding:7px 7px;">평균 20봉</th>
                                    <th style="padding:7px 7px;">PF</th>
                                    <th style="padding:7px 8px;">평균 MFE / MAE</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${results.map(r => {
                                    const active = r.id === cur.id;
                                    const bg = active ? (isLight ? '#eff6ff' : 'rgba(56,189,248,0.14)') : 'transparent';
                                    const oosPillHtml = (showOos && r.oos) ? (() => {
                                        const o = r.oos;
                                        const cls = o.status === 'ok' ? 'is-ok' : (o.status === 'warn' ? 'is-warn' : 'is-low');
                                        return `<div class="cql-bt-oos-pill ${cls}">IS ${o.isCount ? o.isWinRate.toFixed(0) + '%' : '-'}(${o.isCount})→OOS ${o.oosCount ? o.oosWinRate.toFixed(0) + '%' : '-'}(${o.oosCount}) ${o.tag}</div>`;
                                    })() : '';
                                    return `
                                        <tr data-bt-eng="${r.id}" style="cursor:pointer; background:${bg}; border-bottom:1px solid rgba(148,163,184,0.12); text-align:right;">
                                            <td style="text-align:left; padding:8px; font-weight:700;"><div>${r.icon} ${esc(r.name)}${r.hasLookahead ? ' <span style="font-size:10px; padding:1px 5px; border-radius:4px; background:rgba(245,158,11,0.2); color:#f59e0b;">⚠ 사후참고</span>' : ''}${confirmFilter === `eng:${r.id}` ? ' <span style="font-size:10px; padding:1px 5px; border-radius:4px; background:rgba(148,163,184,0.2); color:#94a3b8;">동일엔진=단독</span>' : ''}</div>${oosPillHtml}</td>
                                            <td style="padding:8px;">${r.count}건</td>
                                            <td style="padding:8px; font-weight:800; color:${r.winRate10 >= 55 ? (isLight ? '#059669' : '#10b981') : (r.winRate10 >= 45 ? (isLight ? '#b45309' : '#f59e0b') : (isLight ? '#dc2626' : '#ef4444'))};">${r.count ? r.winRate10.toFixed(1) + '%' : '-'}</td>
                                            <td style="padding:8px; color:${r.avg5 >= 0 ? (isLight ? '#059669' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${r.count ? (r.avg5 >= 0 ? '+' : '') + r.avg5.toFixed(2) + '%' : '-'}</td>
                                            <td style="padding:8px; font-weight:700; color:${r.avg10 >= 0 ? (isLight ? '#059669' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${r.count ? (r.avg10 >= 0 ? '+' : '') + r.avg10.toFixed(2) + '%' : '-'}</td>
                                            <td style="padding:8px; color:${r.avg20 != null && r.avg20 >= 0 ? (isLight ? '#059669' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${r.avg20 != null ? (r.avg20 >= 0 ? '+' : '') + r.avg20.toFixed(2) + '%' : '-'}</td>
                                            <td style="padding:8px; font-weight:800;">${r.count ? (!Number.isFinite(r.pf) ? '∞' : r.pf.toFixed(2)) : '-'}</td>
                                            <td style="padding:8px; font-family:monospace; font-size:11px;">
                                                ${r.count ? `<span style="color:${isLight ? '#059669' : '#10b981'};">+${r.mfe.toFixed(1)}%</span> / <span style="color:${isLight ? '#dc2626' : '#ef4444'};">${r.mae.toFixed(1)}%</span>` : '-'}
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div style="position:relative; border:1px solid rgba(148,163,184,0.2); border-radius:10px; padding:8px 10px; margin-bottom:10px;">
                        <canvas id="cql-bt-eq-canvas" style="width:100%; height:140px; display:block; cursor:crosshair;"></canvas>
                        <div id="cql-bt-eq-tip" style="display:none; position:absolute; top:8px; right:12px; pointer-events:none; padding:4px 9px; border-radius:6px; font-size:11px; font-family:monospace; font-weight:700; background:${isLight ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,42,0.92)'}; color:${isLight ? '#0f172a' : '#f8fafc'}; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(56,189,248,0.4)'}; box-shadow:0 4px 12px rgba(2,6,23,0.22);"></div>
                    </div>
                    ${(() => {
                        const trsS = Array.isArray(cur.trades) ? cur.trades : [];
                        const nS = trsS.length;
                        if (nS === 0) return '';
                        let winsS = 0, sumW = 0, sumL = 0, cntL = 0, maxLossRun = 0, curLossRun = 0;
                        trsS.forEach(t => {
                            const r = Number(t.r10 || 0);
                            if (r > 0) {
                                winsS++; sumW += r; curLossRun = 0;
                            } else if (r < 0) {
                                cntL++; sumL += Math.abs(r); curLossRun++;
                                if (curLossRun > maxLossRun) maxLossRun = curLossRun;
                            }
                        });
                        const p = winsS / nS;
                        const z = 1.96, z2 = z * z;
                        const denom = 1 + z2 / nS;
                        const center = (p + z2 / (2 * nS)) / denom;
                        const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * nS)) / nS)) / denom;
                        const ciLo = Math.max(0, (center - half) * 100);
                        const ciHi = Math.min(100, (center + half) * 100);
                        const avgW = winsS > 0 ? (sumW / winsS) : 0;
                        const avgL = cntL > 0 ? (sumL / cntL) : 0;
                        const bRatio = avgL > 0 ? (avgW / avgL) : (avgW > 0 ? 2.0 : 0);
                        const fullKelly = bRatio > 0 ? (p - (1 - p) / bRatio) : 0;
                        const halfKellyPct = Math.max(0, Math.min(25, fullKelly * 50));
                        // [v226 U9] Sortino, Calmar, Max DD %, Max Underwater Duration (trades) + 1-click CSV export
                        let peakEq = 100, maxDdPct = 0, curUw = 0, maxUw = 0, eqRun = 100;
                        let sumRAll = 0, downSqSum = 0;
                        trsS.forEach(t => {
                            const r = Number(t.r10 || 0);
                            sumRAll += r;
                            if (r < 0) downSqSum += r * r;
                            eqRun *= (1 + Math.max(-99, r) / 100);
                            if (eqRun >= peakEq) { peakEq = eqRun; curUw = 0; }
                            else {
                                curUw++;
                                if (curUw > maxUw) maxUw = curUw;
                                const dd = ((peakEq - eqRun) / peakEq) * 100;
                                if (dd > maxDdPct) maxDdPct = dd;
                            }
                        });
                        const meanR = sumRAll / nS;
                        const downDev = Math.sqrt(downSqSum / nS);
                        // [v230 P1-10] Annualized Sortino (tradesPerYear) & CAGR-based Calmar (spanYears >= 0.25)
                        const parseTsSec = (t) => {
                            if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? t / 1000 : t;
                            if (typeof t === 'string' && t.length >= 10) {
                                const ms = Date.parse(t.slice(0, 10) + 'T00:00:00Z');
                                return Number.isFinite(ms) ? ms / 1000 : NaN;
                            }
                            if (t && typeof t === 'object' && t.year) return Date.UTC(t.year, (t.month || 1) - 1, t.day || 1) / 1000;
                            return NaN;
                        };
                        const cSpan0 = candles.length ? parseTsSec(candles[0].time) : NaN;
                        const cSpan1 = candles.length ? parseTsSec(candles[candles.length - 1].time) : NaN;
                        const rawSpanYears = (Number.isFinite(cSpan0) && Number.isFinite(cSpan1) && cSpan1 > cSpan0)
                            ? ((cSpan1 - cSpan0) / (365.25 * 86400))
                            : (candles.length / 252);
                        const isShortWindow = rawSpanYears < 0.25;
                        const spanYears = Math.max(0.01, rawSpanYears);
                        const tradesPerYear = Math.max(0.1, Math.min(365, nS / spanYears));
                        const sortinoTxt = nS < 3
                            ? '-'
                            : (downDev > 1e-6
                                ? (isShortWindow ? (meanR / downDev) : ((meanR / downDev) * Math.sqrt(tradesPerYear))).toFixed(2)
                                : (meanR > 0 ? '∞' : '0.00'));
                        const eqFactor = Math.max(0.01, eqRun / 100);
                        const totRetPct = eqRun - 100;
                        const cagrPct = isShortWindow ? totRetPct : ((Math.pow(eqFactor, 1 / spanYears) - 1) * 100);
                        const calmarTxt = nS < 3
                            ? '-'
                            : (maxDdPct > 0.1 ? (cagrPct / maxDdPct).toFixed(2) : (cagrPct > 0 ? '∞' : '0.00'));
                        const metricScopeTag = `${isShortWindow ? ' (단기 비연환산)' : ''}${!nonOverlap ? ' (중첩)' : ''}`;
                        // [v232 UP-6] Deterministic 200-trial random-entry permutation P-value (counters multi-engine data snooping)
                        const permPVal = (() => {
                            if (nS < 5 || candles.length < 30) return null;
                            const obsMean = meanR;
                            const maxEntryBar = candles.length - 12;
                            if (maxEntryBar < 10) return null;
                            let seedP = (nS * 2654435761 + candles.length * 1013904223) >>> 0;
                            const nextRnd = () => {
                                seedP = (seedP + 0x6D2B79F5) >>> 0;
                                let t = Math.imul(seedP ^ (seedP >>> 15), 1 | seedP);
                                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
                            };
                            const signDir = btDir === 'short' ? -1 : 1;
                            let geCount = 0;
                            const trials = 200;
                            for (let tr = 0; tr < trials; tr++) {
                                let sumRnd = 0;
                                for (let k = 0; k < nS; k++) {
                                    const bi = Math.floor(nextRnd() * maxEntryBar);
                                    const ePx = Number(candles[bi] && candles[bi].close) || 0;
                                    const xPx = Number(candles[Math.min(candles.length - 1, bi + 10)] && candles[Math.min(candles.length - 1, bi + 10)].close) || 0;
                                    if (ePx > 0 && xPx > 0) sumRnd += signDir * (((xPx / ePx) - 1) * 100);
                                }
                                if ((sumRnd / nS) >= obsMean) geCount++;
                            }
                            return (geCount + 1) / (trials + 1);
                        })();
                        const permBadgeHtml = permPVal != null
                            ? `<span style="padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:800;background:${permPVal < 0.05 ? (isLight ? '#dcfce7' : 'rgba(16,185,129,0.2)') : (isLight ? '#f1f5f9' : 'rgba(148,163,184,0.16)')};color:${permPVal < 0.05 ? (isLight ? '#15803d' : '#34d399') : (isLight ? '#475569' : '#94a3b8')};" title="200회 무작위 진입 대조군 순열검정 p-value (p<0.05 시 통계적 우위 시사)">🎲 p=${permPVal.toFixed(3)}</span>`
                            : '';
                        const sampleTag = nS < 20
                            ? `<span style="padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:800;background:${isLight ? '#fef3c7' : 'rgba(245,158,11,0.2)'};color:${isLight ? '#b45309' : '#fbbf24'};">⚠️ 소표본 (${nS}건&lt;20)</span>`
                            : `<span style="padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:800;background:${isLight ? '#e0f2fe' : 'rgba(56,189,248,0.16)'};color:${isLight ? '#0369a1' : '#7dd3fc'};">🔬 다중엔진(${results.length}종)</span>`;
                        return `
                            <div id="cql-bt-stat-conf-strip" style="display:flex;flex-wrap:wrap;align-items:center;gap:9px;padding:7px 11px;margin-bottom:10px;border-radius:8px;border:1px solid ${isLight ? '#cbd5e1' : 'rgba(148,163,184,0.24)'};background:${isLight ? '#f8fafc' : 'rgba(15,23,42,0.52)'};font-size:11.5px;">
                                <span>📊 <b>Wilson CI:</b> ${ciLo.toFixed(1)}~${ciHi.toFixed(1)}%</span>
                                <span>📉 <b>MDD:</b> -${maxDdPct.toFixed(1)}% (수중 ${maxUw}거래 · ${maxLossRun}연패)</span>
                                <span title="${isShortWindow ? '단기 비연환산 Trade Sortino / RoMaD' : `연환산 기준 기간 ${spanYears.toFixed(2)}년 · CAGR ${cagrPct >= 0 ? '+' : ''}${cagrPct.toFixed(1)}%`}">📐 <b>Sortino:</b> ${sortinoTxt} · <b>${isShortWindow ? 'RoMaD' : 'Calmar'}:</b> ${calmarTxt}${metricScopeTag}</span> ${permBadgeHtml}
                                <span>⚖️ <b>Half-Kelly:</b> ${halfKellyPct.toFixed(1)}%</span>
                                <span style="margin-left:auto;display:inline-flex;align-items:center;gap:6px;">
                                    ${sampleTag}
                                    <button type="button" id="cql-bt-csv-btn" class="cql-mini-btn" style="padding:2px 8px;font-size:11px;" title="현재 전략 거래내역 CSV 파일 다운로드">📥 CSV</button>
                                </span>
                            </div>
                        `;
                    })()}
                    ${(() => {
                        // [v166 U-05] Bull (EMA20 > EMA60) vs Bear/Pullback (EMA20 <= EMA60) Regime Split Strip (0-API)
                        const trsR = Array.isArray(cur.trades) ? cur.trades : [];
                        const cArrR = state.candles || [];
                        if (trsR.length < 3 || cArrR.length < 65) return '';
                        const calcEmaArr = (arr, per) => {
                            const out = new Array(arr.length).fill(null);
                            const k = 2 / (per + 1);
                            let prev = null;
                            for (let i = 0; i < arr.length; i++) {
                                const v = Number(arr[i] && arr[i].close);
                                if (!(v > 0)) continue;
                                prev = prev == null ? v : (v * k + prev * (1 - k));
                                out[i] = prev;
                            }
                            return out;
                        };
                        const e20 = calcEmaArr(cArrR, 20);
                        const e60 = calcEmaArr(cArrR, 60);
                        const timeIdx = new Map();
                        cArrR.forEach((c, idx) => timeIdx.set(String(c.time), idx));
                        const bull = [], bear = [];
                        trsR.forEach(t => {
                            const bi = Number.isFinite(t.idx) ? t.idx : (Number.isFinite(t.barIdx) ? t.barIdx : timeIdx.get(String(t.time)));
                            if (bi == null || e20[bi] == null || e60[bi] == null) return;
                            const rv = Number(t.r10 || 0);
                            if (e20[bi] > e60[bi]) bull.push(rv);
                            else bear.push(rv);
                        });
                        if (!bull.length && !bear.length) return '';
                        const aggR = (arr) => {
                            if (!arr.length) return { n: 0, wr: 0, avg: 0 };
                            const wins = arr.filter(x => x > 0).length;
                            return { n: arr.length, wr: (wins / arr.length) * 100, avg: arr.reduce((a, b) => a + b, 0) / arr.length };
                        };
                        const bS = aggR(bull), rS = aggR(bear);
                        return `
                            <div id="cql-bt-regime-strip" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px; margin-bottom:10px; font-size:11.5px;">
                                <div style="padding:7px 10px; border-radius:8px; border:1px solid ${isLight ? '#a7f3d0' : 'rgba(16,185,129,0.32)'}; background:${isLight ? '#ecfdf5' : 'rgba(16,185,129,0.08)'}; color:${isLight ? '#065f46' : '#a7f3d0'};">
                                    <b>📈 상승추세 구간 (EMA20 &gt; EMA60)</b>: ${bS.n}회 · 승률 <b>${bS.wr.toFixed(1)}%</b> · 평균 <b>${bS.avg >= 0 ? '+' : ''}${bS.avg.toFixed(2)}%</b>
                                </div>
                                <div style="padding:7px 10px; border-radius:8px; border:1px solid ${isLight ? '#fecdd3' : 'rgba(244,63,94,0.32)'}; background:${isLight ? '#fff1f2' : 'rgba(244,63,94,0.08)'}; color:${isLight ? '#9f1239' : '#fecdd3'};">
                                    <b>📉 하락·조정 구간 (EMA20 ≤ EMA60)</b>: ${rS.n}회 · 승률 <b>${rS.wr.toFixed(1)}%</b> · 평균 <b>${rS.avg >= 0 ? '+' : ''}${rS.avg.toFixed(2)}%</b>
                                </div>
                            </div>
                        `;
                    })()}
                    ${(() => {
                        const trs = Array.isArray(cur.trades) ? cur.trades : [];
                        if (trs.length < 4) return '';
                        // [v162 U-03] 3-Fold Rolling Walk-Forward Efficiency Ratio + 500-Path Deterministic Monte Carlo Band
                        const rets = trs.map(t => Number(t.r10 || 0));
                        const foldLen = Math.max(1, Math.floor(rets.length / 4));
                        const foldStats = [0, 1, 2].map(fi => {
                            const isSlice = rets.slice(fi * foldLen, (fi + 1) * foldLen);
                            const oosSlice = rets.slice((fi + 1) * foldLen, fi === 2 ? rets.length : (fi + 2) * foldLen);
                            const isAvg = isSlice.length ? isSlice.reduce((a, b) => a + b, 0) / isSlice.length : 0;
                            const oosAvg = oosSlice.length ? oosSlice.reduce((a, b) => a + b, 0) / oosSlice.length : 0;
                            return { fi: fi + 1, isAvg, oosAvg };
                        });
                        const meanIs = foldStats.reduce((s, f) => s + f.isAvg, 0) / 3;
                        const meanOos = foldStats.reduce((s, f) => s + f.oosAvg, 0) / 3;
                        // [v163 QNT-02] Only compute WFA efficiency when IS > +0.05%; never divide by |negative IS|
                        const hasValidIs = meanIs > 0.05;
                        const wfaRatio = hasValidIs ? (meanOos / meanIs) : null;
                        const wfaOk = hasValidIs && wfaRatio >= 0.5 && meanOos > 0;
                        // Deterministic Mulberry32 PRNG for reproducible 500-path bootstrap
                        let seed = 0x6D2B79F5 ^ (rets.length * 2654435761);
                        const rand = () => {
                            seed = (seed + 0x6D2B79F5) | 0;
                            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
                            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
                        };
                        const PATHS = 500;
                        const steps = Math.min(rets.length, 40);
                        const perStep = Array.from({ length: steps + 1 }, () => []);
                        const mdds = [];
                        let ruinCnt = 0;
                        for (let p = 0; p < PATHS; p++) {
                            let eq = 100, peak = 100, maxDd = 0, ruined = false;
                            perStep[0].push(0);
                            for (let s = 1; s <= steps; s++) {
                                const rRaw = rets[Math.floor(rand() * rets.length)] || 0;
                                // [v163 QNT-03] Match main backtest capital floor (-99% per trade, never multiply negative balance)
                                const r = Math.max(-99, rRaw);
                                eq = Math.max(0, eq * (1 + r / 100));
                                if (eq > peak) peak = eq;
                                const dd = peak > 0 ? Math.min(100, ((peak - eq) / peak) * 100) : 0;
                                if (dd > maxDd) maxDd = dd;
                                if (eq <= 80) ruined = true;
                                perStep[s].push(eq - 100);
                            }
                            mdds.push(maxDd);
                            if (ruined) ruinCnt++;
                        }
                        const pctVal = (arr, q) => {
                            const s = arr.slice().sort((a, b) => a - b);
                            return s[Math.min(s.length - 1, Math.max(0, Math.floor(s.length * q)))];
                        };
                        const p05 = perStep.map(a => pctVal(a, 0.05));
                        const p50 = perStep.map(a => pctVal(a, 0.50));
                        const p95 = perStep.map(a => pctVal(a, 0.95));
                        const worst5Mdd = pctVal(mdds, 0.95);
                        const ruinPct = (ruinCnt / PATHS) * 100;
                        const allV = [...p05, ...p95, 0];
                        const minV = Math.min(...allV), maxV = Math.max(...allV);
                        const span = Math.max(2, maxV - minV);
                        const W = 320, H = 76, px = 8, py = 6;
                        const toX = (i) => px + (i / Math.max(1, steps)) * (W - px * 2);
                        const toY = (v) => py + (1 - (v - minV) / span) * (H - py * 2);
                        const polyBand = p95.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ')
                            + ' ' + p05.slice().reverse().map((v, ri) => `${toX(steps - ri).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
                        const medLine = p50.map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
                        const zeroY = toY(0).toFixed(1);
                        const t5 = p05[steps], t50 = p50[steps], t95 = p95[steps];
                        return `
                        <div id="cql-bt-wfa-mc-panel" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px; margin-bottom:12px; padding:10px 12px; border-radius:10px; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(56,189,248,0.24)'}; background:${isLight ? '#f8fafc' : 'rgba(15,23,42,0.55)'}; font-size:11.5px;">
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:5px;">
                                    <span style="font-weight:800; color:${isLight ? '#0369a1' : '#7dd3fc'};">🔬 3-Fold 구간 검증 (고정 전략 IS/OOS 비교)</span>
                                </div>
                                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:5px;">
                                    ${foldStats.map(f => `<span style="padding:2px 7px; border-radius:6px; background:${isLight ? '#ffffff' : 'rgba(30,41,59,0.85)'}; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(148,163,184,0.22)'};">F${f.fi}: IS ${f.isAvg >= 0 ? '+' : ''}${f.isAvg.toFixed(1)}% → <b style="color:${f.oosAvg >= 0 ? (isLight ? '#047857' : '#34d399') : (isLight ? '#be123c' : '#f87171')};">OOS ${f.oosAvg >= 0 ? '+' : ''}${f.oosAvg.toFixed(1)}%</b></span>`).join('')}
                                </div>
                                <div style="font-size:11px; color:${isLight ? '#334155' : '#cbd5e1'};">
                                    WFA 효율비(OOS/IS): <strong style="color:${wfaOk ? (isLight ? '#047857' : '#34d399') : (isLight ? '#b45309' : '#fbbf24')};">${wfaRatio != null ? `${wfaRatio.toFixed(2)}x (${wfaOk ? '과최적화 안정' : '표본·변동 주의'})` : `산출 불가 (IS ${meanIs >= 0 ? '+' : ''}${meanIs.toFixed(2)}% ≤ 0)`}</strong>
                                </div>
                            </div>
                            <div>
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                                    <span style="font-weight:800; color:${isLight ? '#5b21b6' : '#c4b5fd'};">🎲 몬테카를로 500회 (5%·50%·95%)</span>
                                    <span style="font-size:10.5px; font-weight:700; color:${ruinPct >= 15 ? (isLight ? '#be123c' : '#f87171') : (isLight ? '#047857' : '#34d399')};">파산(-20%) ${ruinPct.toFixed(1)}% · 최악5% MDD -${worst5Mdd.toFixed(1)}%</span>
                                </div>
                                <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:64px; display:block;" aria-label="몬테카를로 5%~95% 신뢰 밴드">
                                    <line x1="${px}" y1="${zeroY}" x2="${W - px}" y2="${zeroY}" stroke="${isLight ? '#94a3b8' : 'rgba(148,163,184,0.35)'}" stroke-dasharray="3 3" stroke-width="1"/>
                                    <polygon points="${polyBand}" fill="${isLight ? 'rgba(99,102,241,0.18)' : 'rgba(139,92,246,0.22)'}"/>
                                    <path d="${medLine}" fill="none" stroke="${isLight ? '#4f46e5' : '#a78bfa'}" stroke-width="2"/>
                                </svg>
                                <div style="display:flex; justify-content:space-between; font-size:10.5px; font-family:monospace; color:${isLight ? '#334155' : '#cbd5e1'};">
                                    <span>5% 최악: ${t5 >= 0 ? '+' : ''}${t5.toFixed(1)}%</span>
                                    <span><b>50% 중앙: ${t50 >= 0 ? '+' : ''}${t50.toFixed(1)}%</b></span>
                                    <span>95% 상위: ${t95 >= 0 ? '+' : ''}${t95.toFixed(1)}%</span>
                                </div>
                            </div>
                        </div>`;
                    })()}

                    <div style="font-size:12px; font-weight:700; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <span>🎯 ${cur.icon} ${esc(cur.name)} 과거 시그널 내역 (${cur.trades.length}건${cur.count ? ` · 기대값 ${cur.expectancyPct >= 0 ? '+' : ''}${cur.expectancyPct.toFixed(2)}%` : ''} · 행 클릭 점프 / 🔍 검산 상세)</span>
                        <span style="display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            ${cur.trades.length ? `<button type="button" id="cql-bt-copy-audit" style="padding:2px 8px; border-radius:6px; font-size:10.5px; font-weight:700; cursor:pointer; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(148,163,184,0.35)'}; background:${isLight ? '#ffffff' : 'rgba(30,41,59,0.85)'}; color:${isLight ? '#0f172a' : '#e2e8f0'};" title="백테스트 IS/OOS·WFA·몬테카를로 검증 로그 마크다운 복사">📋 검증 로그 복사</button>` : ''}
                            <span style="font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px; background:rgba(56,189,248,0.14); color:${isLight ? '#0369a1' : '#7dd3fc'};">체결 모델 v2.1 (인과 확정·시가 선행)</span>
                        </span>
                    </div>
                    <div style="max-height:240px; overflow-y:auto; overflow-x:auto; border:1px solid rgba(148,163,184,0.18); border-radius:8px;">
                        ${cur.trades.length ? `
                            <table class="cql-bt-table" style="width:100%; min-width:0; border-collapse:collapse; font-size:11.5px; white-space:nowrap;">
                                <thead>
                                    <tr style="background:${isLight ? '#f1f5f9' : 'rgba(15,23,42,0.75)'}; text-align:right;">
                                        <th style="text-align:left; padding:6px 8px;">진입확정일</th>
                                        <th style="text-align:left; padding:6px 8px;">시그널</th>
                                        <th style="padding:6px 8px;">방향</th>
                                        <th style="padding:6px 8px;">5봉</th>
                                        <th style="padding:6px 8px;">${exitMode === 'atr_trail' ? '트레일' : '10봉'}</th>
                                        <th style="padding:6px 8px;">20봉</th>
                                        <th style="padding:6px 8px;">MFE / MAE</th>
                                        <th style="padding:6px 8px; text-align:center;">검산 · 리플레이</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${cur.trades.slice().reverse().slice(0, 60).map((t, i) => {
                                        const tIdx = cur.trades.length - 1 - i;
                                        const pxFmt = (v) => fmtPx(v, state.isOverseas);
                                        const isBlindBt = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                                        const dispDate = isBlindBt ? `Bar #${t.idx != null ? t.idx + 1 : tIdx + 1}` : t.dateStr;
                                        const dispOrig = isBlindBt ? `Bar #${t.origIdx != null ? t.origIdx + 1 : (t.idx != null ? Math.max(1, t.idx + 1 - (t.confirmLag || 0)) : tIdx + 1)}` : (t.origDateStr || t.dateStr);
                                        const dispExit = isBlindBt ? (t.exitIdx != null ? `Bar #${t.exitIdx + 1}` : '청산봉') : (t.exitDateStr || '-');
                                        return `
                                        <tr data-bt-jump="${tIdx}" style="cursor:pointer; border-top:1px solid rgba(148,163,184,0.1); text-align:right;">
                                            <td style="text-align:left; padding:6px 8px; font-family:monospace;">${esc(dispDate)}${t.confirmLag > 0 ? ` <span style="font-size:10px; color:#38bdf8;" title="신호 A(${esc(dispOrig)}) 발생 후 +${t.confirmLag}봉 뒤 B 확정 시점 진입">(+${t.confirmLag}봉)</span>` : ''}</td>
                                            <td style="text-align:left; padding:6px 8px;">${esc(t.label)}</td>
                                            <td style="padding:6px 8px; font-weight:700; color:${t.dir > 0 ? (isLight ? '#047857' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${t.dir > 0 ? '매수' : '매도'}</td>
                                            <td style="padding:6px 8px; color:${t.r5 >= 0 ? (isLight ? '#047857' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${t.r5 >= 0 ? '+' : ''}${t.r5.toFixed(1)}%</td>
                                            <td style="padding:6px 8px; font-weight:700; color:${t.r10 >= 0 ? (isLight ? '#047857' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${t.r10 >= 0 ? '+' : ''}${t.r10.toFixed(1)}%</td>
                                            <td style="padding:6px 8px; color:${t.r20 != null && t.r20 >= 0 ? (isLight ? '#047857' : '#10b981') : (isLight ? '#dc2626' : '#ef4444')};">${t.r20 != null ? (t.r20 >= 0 ? '+' : '') + t.r20.toFixed(1) + '%' : '-'}</td>
                                            <td style="padding:6px 8px; font-family:monospace;">+${t.mfe.toFixed(1)}% / ${t.mae.toFixed(1)}%</td>
                                            <td style="padding:6px 8px; text-align:center;">
                                                <button type="button" class="cs-ql-replay-btn" data-bt-audit="${tIdx}" title="신호 확정·체결·비용 검산 상세 펼치기" style="margin-right:4px;">🔍</button>
                                                <button type="button" class="cs-ql-replay-btn" data-bt-replay="${tIdx}" title="이 시그널 직전 봉부터 바 리플레이 시작">▶</button>
                                            </td>
                                        </tr>
                                        <tr data-bt-audit-row="${tIdx}" style="display:none; background:${isLight ? '#f8fafc' : 'rgba(15,23,42,0.65)'}; font-size:11px; color:${isLight ? '#334155' : '#cbd5e1'};">
                                            <td colspan="8" style="padding:6px 10px; text-align:left; white-space:normal; line-height:1.5;">
                                                <strong>🔍 거래 검산:</strong>
                                                신호 A <code>${esc(dispOrig)}</code> → 진입확정 <code>${esc(dispDate)}</code>${t.confirmLag > 0 ? ` (+${t.confirmLag}봉 B확정 대기)` : ' (당봉 확정)'} ·
                                                진입가 <strong>${pxFmt(t.entry)}</strong> → 청산 <code>${esc(dispExit)}</code> <strong>${pxFmt(t.exitPrice)}</strong> (${esc(t.exitReason || '-')}${t.gapFilled ? ' · ⚡시가갭반영' : ''}${t.partialDone ? ' · 50%분할' : ''}) ·
                                                왕복비용 <code>${(t.feeApplied || 0).toFixed(2)}%</code> · 순수익 <strong>${t.r10 >= 0 ? '+' : ''}${t.r10.toFixed(2)}%</strong>
                                            </td>
                                        </tr>
                                    `;
                                    }).join('')}
                                </tbody>
                            </table>
                        ` : '<div style="padding:18px; text-align:center; color:#64748b;">현재 차트 구간에서 포착된 시그널이 없습니다. 다른 엔진 행을 클릭해 비교해보세요.</div>'}
                    </div>
                </div>
            `;

            overlay.querySelector('#cql-bt-close').addEventListener('click', closeAllModals);
            overlay.querySelectorAll('[data-bt-dir]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const nextDir = btn.getAttribute('data-bt-dir') === 'short' ? 'short' : 'long';
                    if (nextDir === btDir) return;
                    btDir = nextDir;
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId && r.count > 0)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            });
            const nonOvChk = overlay.querySelector('#cql-bt-nonoverlap');
            if (nonOvChk) {
                nonOvChk.addEventListener('change', () => {
                    nonOverlap = nonOvChk.checked;
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            }
            const costChk = overlay.querySelector('#cql-bt-cost-chk');
            if (costChk) {
                costChk.addEventListener('change', () => {
                    includeCost = costChk.checked;
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            }
            const oosChk = overlay.querySelector('#cql-bt-oos-chk');
            if (oosChk) {
                oosChk.addEventListener('change', () => {
                    showOos = oosChk.checked;
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            }
            const atrTrailChk = overlay.querySelector('#cql-bt-atr-trail-chk');
            if (atrTrailChk) {
                atrTrailChk.addEventListener('change', () => {
                    exitMode = atrTrailChk.checked ? 'atr_trail' : 'fixed10';
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            }
            const regimeSel = overlay.querySelector('#cql-bt-regime-sel');
            if (regimeSel) {
                regimeSel.addEventListener('change', () => {
                    regimeFilter = regimeSel.value || 'none';
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId && r.count > 0)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            }
            const confirmSel = overlay.querySelector('#cql-bt-confirm-sel');
            if (confirmSel) {
                confirmSel.addEventListener('change', () => {
                    confirmFilter = confirmSel.value || 'none';
                    results = computeAllResults();
                    if (!results.some(r => r.id === selectedId && r.count > 0)) {
                        selectedId = (results.find(r => r.count > 0) || results[0]).id;
                    }
                    renderBody();
                });
            }
            const sensBtn = overlay.querySelector('#cql-bt-sens-btn');
            const applyComboBtn = overlay.querySelector('#cql-bt-apply-combo-btn');
            if (applyComboBtn) {
                applyComboBtn.addEventListener('click', () => {
                    const targetRes = results.find(r => r.id === selectedId) || results[0];
                    if (!targetRes) return;
                    const v1Map = {
                        autofib: 'showAutoFib', vsr: 'showVolSr', smc: 'showSmc', klc: 'showKlc',
                        oneil: 'showOneil', stockbee: 'showStockbee', vcp: 'showVcp', score: 'showScorecard',
                        mtf: 'showMtf', acp: 'showAcp', top5: 'showTop5', supertrend: 'showTop5', classic: 'showClassic',
                        avwap: 'showAvwap', ml: 'showMl', cipher: 'showCipher', mdiv: 'showMdiv',
                        atrend: 'showAtrend', nw: 'showNw'
                    };
                    const activateEngineId = (eid) => {
                        if (!eid) return;
                        if (v1Map[eid]) {
                            state[v1Map[eid]] = true;
                        } else if (eid.startsWith('v2_') && window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function' && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
                            const k = eid.slice(3);
                            const curK = window.ChartQuantLabV2.getActiveKeys();
                            if (!curK.includes(k)) window.ChartQuantLabV2.applyCustomKeys(curK.concat([k]), { persist: true });
                        } else if (eid.startsWith('v3_') && window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getActiveKeys === 'function' && typeof window.ChartQuantLabV3.applyCustomKeys === 'function') {
                            const k = eid.slice(3);
                            const curK = window.ChartQuantLabV3.getActiveKeys();
                            if (!curK.includes(k)) window.ChartQuantLabV3.applyCustomKeys(curK.concat([k]), { persist: true });
                        } else if (eid.startsWith('cf_') && window.ChartFormulaVault && typeof window.ChartFormulaVault.setActive === 'function') {
                            const rawFid = eid.slice(3);
                            const normFid = (typeof window.ChartFormulaVault.getById === 'function' && window.ChartFormulaVault.getById(rawFid))
                                ? rawFid
                                : rawFid.replace(/_[bs]$/, '');
                            if (typeof window.ChartFormulaVault.getById === 'function' && !window.ChartFormulaVault.getById(normFid) && typeof window.ChartFormulaVault.installFromLibrary === 'function') {
                                window.ChartFormulaVault.installFromLibrary(normFid, false);
                            }
                            window.ChartFormulaVault.setActive(normFid, true);
                        }
                    };
                    activateEngineId(targetRes.id);
                    let comboName = targetRes.name;
                    if (confirmFilter && confirmFilter.startsWith('eng:')) {
                        const bId = confirmFilter.slice(4);
                        if (bId && bId !== targetRes.id) {
                            activateEngineId(bId);
                            const bObj = results.find(r => r.id === bId);
                            if (bObj) comboName += ` + ${bObj.name}`;
                        }
                    } else if (confirmFilter === 'cipher_buy') { state.showCipher = true; comboName += ' + 사이퍼B'; }
                    else if (confirmFilter === 'ml_buy') { state.showMl = true; comboName += ' + 로렌츠ML'; }
                    else if (confirmFilter === 'pocket_pivot') { state.showOneil = true; comboName += ' + 오닐'; }
                    try {
                        // [v153 P0-04] Apply via real QuantLab/FormulaStudio pipeline & write exact scanner preset schema
                        const snapQl = window.ChartQuantLab.exportPresetSnapshot();
                        if (typeof window.ChartQuantLab.applyPresetSnapshot === 'function') {
                            window.ChartQuantLab.applyPresetSnapshot(snapQl);
                        } else {
                            savePrefs();
                        }
                        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.recomputeAllActive === 'function') {
                            window.ChartFormulaStudio.recomputeAllActive();
                        }
                        if (typeof state.redrawCallback === 'function') {
                            requestAnimationFrame(() => { try { state.redrawCallback(); } catch (e) {} });
                        }
                        const cfV = window.ChartFormulaVault;
                        const cfActiveIds = (cfV && typeof cfV.getActiveFormulas === 'function')
                            ? cfV.getActiveFormulas().map(f => f.id).filter(Boolean)
                            : [];
                        const cfParamsById = {};
                        if (cfV && typeof cfV.getById === 'function') {
                            cfActiveIds.forEach(fid => {
                                const fObj = cfV.getById(fid);
                                if (fObj && fObj.params) cfParamsById[fid] = { ...fObj.params };
                            });
                        }
                        const rawP = localStorage.getItem('dajavata_ql_user_presets_v1');
                        const listP = rawP ? JSON.parse(rawP) : [];
                        const arrP = Array.isArray(listP) ? listP : [];
                        const presetEntry = {
                            id: `bt_${Date.now()}`,
                            name: `🏆 ${comboName}`.slice(0, 28),
                            ql: snapQl,
                            ql2: window.ChartQuantLabV2 && window.ChartQuantLabV2.getActiveKeys ? window.ChartQuantLabV2.getActiveKeys() : [],
                            ql3: window.ChartQuantLabV3 && window.ChartQuantLabV3.getActiveKeys ? window.ChartQuantLabV3.getActiveKeys() : [],
                            cfActiveIds,
                            cfParamsById,
                            hollowCandles: !!(cfV && typeof cfV.getUiPrefs === 'function' && cfV.getUiPrefs().hollowCandles),
                            createdAt: new Date().toISOString()
                        };
                        arrP.unshift(presetEntry);
                        localStorage.setItem('dajavata_ql_user_presets_v1', JSON.stringify(arrP.slice(0, 8)));
                        window.dispatchEvent(new CustomEvent('dajavata:user-presets-changed', { detail: { id: presetEntry.id } }));
                    } catch (e) { console.warn('[Backtest Apply Preset]', e); }
                    applyComboBtn.textContent = '✓ 차트 적용 & 프리셋 저장 완료';
                    applyComboBtn.disabled = true;
                });
            }
            const sensSlot = overlay.querySelector('#cql-bt-sens-slot');
            if (sensBtn && sensSlot) {
                sensBtn.addEventListener('click', () => {
                    if (sensSlot.style.display !== 'none') { sensSlot.style.display = 'none'; return; }
                    const targetRes = results.find(r => r.id === selectedId) || results[0];
                    const candPool = (targetRes && Array.isArray(targetRes.validCandidates))
                        ? targetRes.validCandidates.filter(c => c.idx + 20 < candles.length)
                        : [];
                    if (candPool.length < 3) {
                        sensSlot.style.display = 'block';
                        sensSlot.innerHTML = `<div style="padding:8px 10px; border-radius:8px; font-size:11.5px; background:${isLight ? '#f8fafc' : 'rgba(15,23,42,0.7)'}; border:1px solid rgba(148,163,184,0.25);">20봉 완결 표본이 3건 미만이라 5×5 민감도 히트맵을 산출할 수 없습니다.</div>`;
                        return;
                    }
                    const slMults = [1.0, 1.25, 1.5, 1.75, 2.0];
                    const tpMults = [2.0, 2.5, 3.0, 3.5, 4.0];
                    const fee = includeCost ? roundTripCostPct : 0;
                    const wantDir = btDir === 'short' ? -1 : 1;
                    let robustCells = 0;
                    let minCellN = Infinity;
                    let maxCellN = 0;
                    const rowsHtml = slMults.map(slM => {
                        const cells = tpMults.map(tpM => {
                            let gw = 0, gl = 0, wins = 0, cnt = 0;
                            let nextAllowed = -1;
                            for (let ci = 0; ci < candPool.length; ci++) {
                                const si = candPool[ci].idx;
                                if (nonOverlap && si < nextAllowed) continue;
                                const sim = simBarrierReturn(si, wantDir, slM, tpM, fee, candles.length - 1);
                                if (nonOverlap) nextAllowed = sim.exitIdx + 1;
                                cnt++;
                                if (sim.ret > 0) { wins++; gw += sim.ret; } else { gl += Math.abs(sim.ret); }
                            }
                            if (cnt < minCellN) minCellN = cnt;
                            if (cnt > maxCellN) maxCellN = cnt;
                            const isInf = gl === 0 && gw > 0;
                            const pf = gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0);
                            const wr = cnt > 0 ? (wins / cnt) * 100 : 0;
                            if (cnt >= 3 && (isInf || pf >= 1.2)) robustCells++;
                            const bg = (isInf || pf >= 1.6) ? 'rgba(16,185,129,0.28)' : (pf >= 1.15 ? 'rgba(56,189,248,0.22)' : (pf >= 0.9 ? 'rgba(245,158,11,0.2)' : 'rgba(244,63,94,0.22)'));
                            return `<td style="padding:5px 7px; text-align:center; background:${bg}; border:1px solid rgba(148,163,184,0.18); font-family:monospace; font-size:11px;"><strong>PF ${isInf ? '∞' : pf.toFixed(2)}</strong><br><span style="font-size:10px;opacity:0.85;">${wr.toFixed(0)}% (${cnt})</span></td>`;
                        }).join('');
                        return `<tr><th style="padding:5px 8px; text-align:left; font-size:11px;">SL ${slM}×ATR</th>${cells}</tr>`;
                    }).join('');
                    const lowSample = minCellN < 10;
                    const verdict = lowSample
                        ? `⚠️ 표본 부족 (${minCellN}~${maxCellN}건 · 참고용 평탄도)`
                        : (robustCells >= 15 ? '🟢 넓은 안정 고원(Plateau) — 관측 평탄도 양호' : (robustCells >= 8 ? '🟡 부분 유효 구간 — 변수 범위 주의' : '🔴 뾰족한 피크/취약 구간 — 과최적화 경계'));
                    sensSlot.style.display = 'block';
                    sensSlot.innerHTML = `
                        <div style="padding:10px 12px; border-radius:10px; background:${isLight ? '#f8fafc' : 'rgba(15,23,42,0.78)'}; border:1px solid ${isLight ? '#cbd5e1' : 'rgba(167,139,250,0.35)'};">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px; font-size:11.5px; font-weight:800;">
                                <span>🔬 ${esc(targetRes.name)} · 5×5 고정 장벽(SL×TP, 시가갭·셀별 비중복)</span>
                                <span>${verdict} (${robustCells}/25 셀 PF≥1.2)</span>
                            </div>
                            <table style="width:100%; border-collapse:collapse;">
                                <thead><tr><th style="padding:4px 8px; text-align:left; font-size:11px;">SL \\ TP</th>${tpMults.map(t => `<th style="padding:4px 6px; text-align:center; font-size:11px;">TP ${t}×ATR</th>`).join('')}</tr></thead>
                                <tbody>${rowsHtml}</tbody>
                            </table>
                        </div>
                    `;
                });
            }
            overlay.querySelectorAll('[data-bt-audit]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idxKey = btn.getAttribute('data-bt-audit');
                    const aRow = overlay.querySelector(`[data-bt-audit-row="${idxKey}"]`);
                    if (aRow) aRow.style.display = aRow.style.display === 'none' ? 'table-row' : 'none';
                });
            });
            overlay.querySelectorAll('[data-bt-eng]').forEach(tr => {
                tr.addEventListener('click', () => {
                    selectedId = tr.getAttribute('data-bt-eng');
                    renderBody();
                });
            });
            overlay.querySelectorAll('[data-bt-jump]').forEach(tr => {
                tr.addEventListener('click', () => {
                    const t = cur.trades[Number(tr.getAttribute('data-bt-jump'))];
                    if (t && window.ChartScanner && typeof window.ChartScanner.jumpToCandleTime === 'function') {
                        closeAllModals();
                        window.ChartScanner.jumpToCandleTime(t.time, t.entry, `${cur.icon} ${t.label}`);
                    }
                });
            });
            overlay.querySelectorAll('[data-bt-replay]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const t = cur.trades[Number(btn.getAttribute('data-bt-replay'))];
                    if (t && window.ChartScanner && typeof window.ChartScanner.startBarReplayAtTime === 'function') {
                        closeAllModals();
                        window.ChartScanner.startBarReplayAtTime(t.time);
                    }
                });
            });
            // [v166 U-02] Backtest causal verification log markdown copy
            const btCopyAudit = overlay.querySelector('#cql-bt-copy-audit');
            if (btCopyAudit) {
                btCopyAudit.addEventListener('click', async () => {
                    const panelTxt = (overlay.querySelector('#cql-bt-wfa-mc-panel')?.innerText || '').replace(/📋 검증 로그 복사/g, '').trim();
                    const regTxt = (overlay.querySelector('#cql-bt-regime-strip')?.innerText || '').trim();
                    const _isBlindLog = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                    const md = [
                        `### 🔬 DAJAVATA 백테스트 인과 검증 로그 — ${_isBlindLog ? '🙈 블라인드 종목 (BLIND)' : `${st.name} (${st.code})`}`,
                        `- **전략**: ${cur.name || cur.key || '-'} · 거래 수: ${(cur.trades || []).length}회`,
                        regTxt ? `- **레짐 분리**: ${regTxt.replace(/\n+/g, ' | ')}` : '',
                        panelTxt ? `\n${panelTxt}` : ''
                    ].filter(Boolean).join('\n');
                    let ok = false;
                    try {
                        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                            await navigator.clipboard.writeText(md);
                            ok = true;
                        }
                    } catch (e) { ok = false; }
                    btCopyAudit.textContent = ok ? '✅ 복사됨' : '⚠️ 권한 확인';
                    setTimeout(() => { btCopyAudit.textContent = '📋 검증 로그 복사'; }, 1800);
                });
            }
            requestAnimationFrame(() => {
                const csvBtn = overlay.querySelector('#cql-bt-csv-btn');
                if (csvBtn && cur && Array.isArray(cur.trades)) {
                    csvBtn.addEventListener('click', () => {
                        const csvSafe = (val) => {
                            let s = String(val == null ? '' : val);
                            if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
                            return `"${s.replace(/"/g, '""')}"`;
                        };
                        const _isBlindCsv = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                        const safeCode = _isBlindCsv ? 'BLIND' : String((state.stock && state.stock.code) || 'chart').replace(/[^A-Za-z0-9._-]/g, '_');
                        const safeId = String(cur.id || 'strategy').replace(/[^A-Za-z0-9._-]/g, '_');
                        const pfTxtCsv = Number.isFinite(cur.pf) ? cur.pf.toFixed(2) : (cur.pf === Infinity ? 'INF' : '0.00');
                        const metaLine = `# SUMMARY,Symbol=${safeCode},TF=${String(state.timeframe || '1D')},Dir=${btDir},Exit=${exitMode},CostPct=${includeCost ? roundTripCostPct : 0},Strategy=${safeId},Trades=${cur.trades.length},WinRate=${Number(cur.winRate10 || 0).toFixed(1)}%,AvgRet=${Number(cur.avg10 || 0).toFixed(2)}%,PF=${pfTxtCsv}`;
                        const hdr = ['No', 'EntryDate', 'ExitDate', 'EntryPx', 'ExitPx', 'ReturnPct', 'MFE_Pct', 'MAE_Pct', 'ExitReason'];
                        const rows = cur.trades.map((t, i) => [
                            i + 1,
                            csvSafe(_isBlindCsv ? `Bar #${t.idx != null ? t.idx + 1 : i + 1}` : (t.dateStr || '')),
                            csvSafe(_isBlindCsv ? (t.exitIdx != null ? `Bar #${t.exitIdx + 1}` : '청산봉') : (t.exitDateStr || '')),
                            Number(t.entry || 0),
                            Number(t.exitPrice || 0),
                            Number(t.r10 || 0).toFixed(2),
                            Number(t.mfe || 0).toFixed(2),
                            Number(t.mae || 0).toFixed(2),
                            csvSafe(t.exitReason || '')
                        ].join(','));
                        const blob = new Blob(['\uFEFF' + metaLine + '\n' + hdr.join(',') + '\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
                        const a = document.createElement('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = `dajavata_backtest_${safeCode}_${safeId}.csv`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
                    });
                }
                const cvEl = overlay.querySelector('#cql-bt-eq-canvas');
                drawEq(cvEl, cur);
                // [v166 U-05] Interactive equity-curve hover tooltip (trade #, cumulative %, drawdown %)
                const tipEl = overlay.querySelector('#cql-bt-eq-tip');
                if (cvEl && tipEl && !cvEl._cqlTipBound) {
                    cvEl._cqlTipBound = true;
                    const getPts = () => {
                        const useOos = !!(showOos && cur.oos && Array.isArray(cur.oos.isEqPts) && Array.isArray(cur.oos.oosEqPts) && (cur.oos.isEqPts.length + cur.oos.oosEqPts.length > 2));
                        return useOos ? [...cur.oos.isEqPts, ...cur.oos.oosEqPts.slice(1)] : (cur.eqPts || [{ val: 100 }]);
                    };
                    cvEl.addEventListener('mousemove', (ev) => {
                        const pts = getPts();
                        if (pts.length < 2) return;
                        const rect = cvEl.getBoundingClientRect();
                        const plotW = Math.max(1, rect.width - 46 - 14);
                        const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left - 46) / plotW));
                        const pIdx = Math.min(pts.length - 1, Math.max(0, Math.round(ratio * (pts.length - 1))));
                        const pt = pts[pIdx];
                        let peak = 100;
                        for (let j = 0; j <= pIdx; j++) { if (pts[j].val > peak) peak = pts[j].val; }
                        const cumPct = pt.val - 100;
                        const ddPct = peak > 0 ? ((pt.val - peak) / peak) * 100 : 0;
                        const _isBlindEq = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                        const rawDt = _isBlindEq ? '' : (pt.label || pt.time || '');
                        const dtLbl = rawDt ? ` (${String(rawDt).slice(0, 16)})` : '';
                        tipEl.textContent = `#${pIdx}${dtLbl} · 누적 ${cumPct >= 0 ? '+' : ''}${cumPct.toFixed(2)}% · DD ${ddPct.toFixed(2)}%`;
                        tipEl.style.display = 'block';
                    });
                    cvEl.addEventListener('mouseleave', () => { tipEl.style.display = 'none'; });
                }
            });
        };

        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        document.body.appendChild(overlay);
        window._cqlRedrawBacktestModal = renderBody;
        renderBody();
        activeModalGuardCleanup = createModalA11yGuard(overlay, closeAllModals);
    }

    // =========================================================================
    // [U1 #2] 14-Engine Quant Consensus Radar & Unified S/R Magnet Ladder
    //         (Zero-API Read-Only Cross-Engine Aggregation + 1-Click Stop Transfer)
    // =========================================================================
    function openConsensusModal() {
        closeAllModals();
        const candles = state.candles || [];
        if (candles.length < 30) {
            alert('컨센서스 레이더를 분석하려면 최소 30봉 이상의 캔들 데이터가 필요합니다.');
            return;
        }
        const st = state.stock || { name: '현재 종목', code: '' };
        const tfMeta = getTfMeta(state.timeframe);
        const lastClose = Number(candles[candles.length - 1].close) || 0;
        if (!(lastClose > 0)) return;
        const isOv = !!state.isOverseas;
        const roundPx = ((v) => { const _c = (state.stock && state.stock.code) || ''; return typeof window.dajavataRoundAssetPrice === 'function' ? window.dajavataRoundAssetPrice(v, _c, state.stock && state.stock.market) : (state.isOverseas ? Number(Number(v).toFixed(2)) : Math.round(Number(v))); });
        const floorPx = ((String((state.stock && state.stock.code) || '').toUpperCase().startsWith('KRW-') && ((state.candles && state.candles.length && Number(state.candles[state.candles.length - 1].close) < 1000) || false)) ? 0.00001 : (state.isOverseas ? 0.01 : 1));

        const safeGet = (cached, fn) => {
            if (cached) return cached;
            try { return fn(); } catch (e) { return null; }
        };

        const vcp = safeGet(state.vcp, () => computeVcp(candles));
        const oneil = safeGet(state.oneil, () => computeOneil(candles, tfMeta.isDaily));
        const stockbee = safeGet(state.stockbee, () => computeStockbee(candles));
        const scorecard = safeGet(state.scorecard, () => computeScorecard(candles, vcp, oneil));
        const autoFib = safeGet(state.autoFib, () => computeAutoFibZones(candles));
        const volSr = safeGet(state.volSr, () => computeVolumeSr(candles));
        const smc = safeGet(state.smc, () => computeSmcStructure(candles, tfMeta));
        const klc = safeGet(state.klc, () => computeKeyLevelConfluence(candles, tfMeta, isOv));
        const acp = safeGet(state.acp, () => computeAutoPatterns(candles));
        const top5 = safeGet(state.top5, () => computeTop5Pack(candles));
        const classic = safeGet(state.classic, () => computeClassicPack(candles));
        const avwap = safeGet(state.avwap, () => computeAnchoredVwap(candles));
        const tvl = window.ChartTvLegends;
        const mlRes = tvl ? safeGet(state.ml, () => tvl.computeLorentzianML(candles, { k: state.mlK, useKernel: state.mlUseKernel })) : null;
        const cipRes = tvl ? safeGet(state.cipher, () => tvl.computeWaveCipherQqe(candles)) : null;
        const mdivRes = tvl ? safeGet(state.mdiv, () => tvl.computeMultiDivergence(candles, { minDiv: state.mdivMin, showHidden: state.mdivHidden })) : null;
        const atRes = tvl ? safeGet(state.atrend, () => tvl.computeAlphaTrendPack(candles)) : null;
        const nwRes = tvl ? safeGet(state.nw, () => tvl.computeKernelBands(candles, { mult: state.nwMult })) : null;

        let ictZones = [];
        try {
            const csSt = window.ChartScanner && typeof window.ChartScanner.getState === 'function' ? window.ChartScanner.getState() : null;
            if (csSt && Array.isArray(csSt.currentICTZones)) {
                ictZones = csSt.currentICTZones.filter(z => z && z.active);
            }
        } catch (e) {}

        const items = [];
        const pushItem = (pillar, icon, name, bias, detail) => items.push({ pillar, icon, name, bias, detail });

        // --- Pillar 1: Trend (추세) ---
        if (vcp) {
            const b = vcp.passCnt >= 6 ? 'bull' : (vcp.passCnt <= 3 ? 'bear' : 'neutral');
            pushItem('trend', '📐', 'VCP Stage 2', b, `${vcp.passCnt}/${vcp.totalCrit} 충족${vcp.isTightening ? ' · 수축' : ''}`);
        }
        if (top5 && top5.st) {
            const b = top5.st.lastDir > 0 ? 'bull' : (top5.st.lastDir < 0 ? 'bear' : 'neutral');
            pushItem('trend', '⚡', '슈퍼트렌드', b, `${b === 'bull' ? '상승 추세' : '하락 추세'} (${top5.st.distPct >= 0 ? '+' : ''}${top5.st.distPct}%)`);
        }
        if (avwap) {
            const aboveLow = avwap.lastLowAvwap > 0 && lastClose >= avwap.lastLowAvwap;
            const b = (avwap.slopeNow === 'rising' && aboveLow) ? 'bull' : ((avwap.slopeNow === 'falling' || !aboveLow) ? 'bear' : 'neutral');
            pushItem('trend', '⚓', '앵커드 VWAP', b, `${avwap.slopeLabel} (${avwap.distPct >= 0 ? '+' : ''}${avwap.distPct.toFixed(1)}%)`);
        }
        if (classic && classic.ema5) {
            const al = String(classic.ema5.align || '');
            const b = al.includes('정배열') ? 'bull' : (al.includes('역배열') ? 'bear' : 'neutral');
            pushItem('trend', '📈', '5-EMA 리본', b, `${al || '혼조'}${classic.ema5.aboveEma200 ? ' · 200선↑' : ' · 200선↓'}`);
        }
        if (classic && classic.ichi) {
            const pos = String(classic.ichi.pos || '');
            const b = pos.includes('위') ? 'bull' : (pos.includes('아래') ? 'bear' : 'neutral');
            pushItem('trend', '☁️', '일목 구름대', b, `${pos || '구름대 내'} · ${classic.ichi.cloudBull ? '양운' : '음운'}`);
        }
        if (mlRes) {
            const b = mlRes.lastDir > 0 ? 'bull' : (mlRes.lastDir < 0 ? 'bear' : 'neutral');
            pushItem('trend', '🤖', '로렌츠 ML', b, `${b === 'bull' ? '매수 우위' : (b === 'bear' ? '매도 우위' : '중립')} (${mlRes.lastPred >= 0 ? '+' : ''}${mlRes.lastPred})`);
        }
        if (atRes) {
            const b = (atRes.alphaBull && atRes.hullBull) ? 'bull' : ((!atRes.alphaBull && !atRes.hullBull) ? 'bear' : 'neutral');
            pushItem('trend', '🎯', '알파·헐 추세', b, `Alpha ${atRes.alphaBull ? '↗' : '↘'} · Hull ${atRes.hullBull ? '상승' : '하락'}`);
        }

        // --- Pillar 2: Structure (구조) ---
        if (smc) {
            const b = smc.trend === 1 ? 'bull' : (smc.trend === -1 ? 'bear' : 'neutral');
            const pdTxt = smc.pd ? ` · ${smc.pd.zoneKey === 'discount' ? '할인권' : (smc.pd.zoneKey === 'premium' ? '프리미엄' : '균형')}` : '';
            pushItem('structure', '🏛️', 'SMC 구조', b, `${b === 'bull' ? '상승 BOS' : (b === 'bear' ? '하락 BOS' : '중립')}${pdTxt}`);
        }
        if (autoFib && autoFib.wave) {
            const b = autoFib.wave.bias === 'bull' ? 'bull' : (autoFib.wave.bias === 'bear' ? 'bear' : 'neutral');
            pushItem('structure', '🌀', '자동 피보나치', b, `${b === 'bull' ? '상승 파동' : '하락 파동'} · PB ${autoFib.wave.pbState}`);
        }
        if (acp) {
            const lat = acp.latest;
            const emaDir = acp.emaBias === 'above' ? 'bull' : (acp.emaBias === 'below' ? 'bear' : 'neutral');
            const b = lat ? (lat.statusTone === 'bull' ? 'bull' : (lat.statusTone === 'bear' ? 'bear' : emaDir)) : emaDir;
            pushItem('structure', '🔺', '오토 패턴', b, lat ? `${lat.name}${lat.statusText ? ` (${lat.statusText})` : ''}` : `EMA200 ${acp.emaBias === 'above' ? '상방' : (acp.emaBias === 'below' ? '하방' : '중립')}`);
        }

        // --- Pillar 3: Momentum (모멘텀) ---
        if (oneil) {
            const recentFtd = oneil.latestFtd && (candles.length - 1 - oneil.latestFtd.idx) <= 20;
            const b = oneil.activeDist25 >= 5 ? 'bear' : (recentFtd || oneil.activeDist25 <= 2 ? 'bull' : 'neutral');
            pushItem('momentum', '🛡️', '오닐 분배·FTD', b, `분배일 ${oneil.activeDist25}회${recentFtd ? ' · ★FTD' : ''}`);
        }
        if (stockbee) {
            const recentEv = (stockbee.events || []).filter(e => (candles.length - 1 - e.idx) <= 15);
            const b = recentEv.length > 0 ? 'bull' : 'neutral';
            pushItem('momentum', '🚀', 'Stockbee MB·EP', b, recentEv.length > 0 ? `최근 15봉 ${recentEv.length}건 발생` : `누적 ${stockbee.totalCount}건`);
        }
        if (top5 && top5.sqz) {
            const v = Number(top5.sqz.latestVal) || 0;
            const b = v > 0 ? 'bull' : (v < 0 ? 'bear' : 'neutral');
            pushItem('momentum', '🔥', '스퀴즈 모멘텀', b, `${top5.sqz.momLabel || (v >= 0 ? '양의 모멘텀' : '음의 모멘텀')}`);
        }
        if (scorecard) {
            const b = scorecard.total >= 65 ? 'bull' : (scorecard.total <= 40 ? 'bear' : 'neutral');
            pushItem('momentum', '📊', '4축 정량 스코어', b, `${scorecard.total}/100점 · ATR ${scorecard.atrPct}%`);
        }
        if (cipRes) {
            const b = (cipRes.lastQqeDir > 0 || (cipRes.lastWt1 > cipRes.lastWt2 && cipRes.lastMf >= 0)) ? 'bull'
                : ((cipRes.lastQqeDir < 0 || (cipRes.lastWt1 < cipRes.lastWt2 && cipRes.lastMf < 0)) ? 'bear' : 'neutral');
            pushItem('momentum', '🌊', '사이퍼B·QQE', b, `WT ${cipRes.lastWt1.toFixed(0)} · MFI ${cipRes.lastMf >= 0 ? '+' : ''}${cipRes.lastMf.toFixed(1)}`);
        }
        if (mdivRes && mdivRes.latest && (candles.length - 1 - mdivRes.latest.idx) <= 25) {
            const b = mdivRes.latest.dir > 0 ? 'bull' : 'bear';
            pushItem('momentum', '🔀', '10종 다이버전스', b, `${mdivRes.latest.label}`);
        }

        // --- Pillar 4: Levels (핵심 가격대 위치) ---
        if (volSr) {
            const b = volSr.supNear ? 'bull' : (volSr.resNear ? 'bear' : 'neutral');
            pushItem('levels', '🧱', '볼륨 S/R', b, volSr.supNear ? '지지대 근접' : (volSr.resNear ? '저항대 근접' : '구간 중앙'));
        }
        if (klc) {
            const supD = klc.nearestSup ? Math.abs((lastClose - klc.nearestSup.hi) / lastClose) * 100 : 99;
            const resD = klc.nearestRes ? Math.abs((klc.nearestRes.lo - lastClose) / lastClose) * 100 : 99;
            const b = supD <= 3.0 ? 'bull' : (resD <= 2.5 ? 'bear' : 'neutral');
            pushItem('levels', '🎯', '키레벨 합류존', b, supD <= 3.0 ? `지지 -${supD.toFixed(1)}% 근접` : (resD <= 2.5 ? `저항 +${resD.toFixed(1)}% 근접` : `활성 존 ${(klc.zones || []).length}개`));
        }
        if (nwRes) {
            const b = nwRes.posLabel === '하단 과매도권' ? 'bull' : (nwRes.posLabel === '상단 과열권' ? 'bear' : 'neutral');
            pushItem('levels', '📈', '커널 회귀 밴드', b, `${nwRes.posLabel}`);
        }

        // [v161 P1-08] Keep V2 strictly V2-only (prevent V3 double-render) and include V3 + active Formula Library in top gauge
        const v2ConsLevels = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBottomAnalysisData === 'function')
            ? ((window.ChartQuantLabV2.getBottomAnalysisData().levels) || [])
            : [];
        const v3ConsLevels = (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getBottomAnalysisData === 'function')
            ? ((window.ChartQuantLabV3.getBottomAnalysisData().levels) || [])
            : [];
        const cfsConsLevels = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getBottomAnalysisData === 'function')
            ? ((window.ChartFormulaStudio.getBottomAnalysisData().levels) || [])
            : [];
        const extConsAll = [...v2ConsLevels, ...v3ConsLevels, ...cfsConsLevels];
        const extBullCnt = extConsAll.filter(lv => lv && lv.bias === 'bull').length;
        const extBearCnt = extConsAll.filter(lv => lv && lv.bias === 'bear').length;
        const extNeutCnt = extConsAll.length - extBullCnt - extBearCnt;
        const bullCnt = items.filter(x => x.bias === 'bull').length + extBullCnt;
        const neutCnt = items.filter(x => x.bias === 'neutral').length + extNeutCnt;
        const bearCnt = items.filter(x => x.bias === 'bear').length + extBearCnt;
        const totalCnt = Math.max(1, items.length + extConsAll.length);
        const bullPct = (bullCnt / totalCnt) * 100;
        const neutPct = (neutCnt / totalCnt) * 100;
        const bearPct = (bearCnt / totalCnt) * 100;

        // Build Unified S/R Price Magnet Ladder across 6 engines
        const rawLevels = [];
        const addLvl = (price, lo, hi, engine, label) => {
            const p = Number(price);
            if (!Number.isFinite(p) || p <= 0) return;
            const distPct = ((p - lastClose) / lastClose) * 100;
            if (Math.abs(distPct) > 35) return;
            rawLevels.push({
                price: p,
                lo: Number.isFinite(Number(lo)) && Number(lo) > 0 ? Number(lo) : p,
                hi: Number.isFinite(Number(hi)) && Number(hi) > 0 ? Number(hi) : p,
                engine,
                label,
                distPct
            });
        };

        if (avwap) {
            if (avwap.lastLowAvwap > 0) addLvl(avwap.lastLowAvwap, avwap.lastLowAvwap, avwap.lastLowAvwap, 'AVWAP', '지지 AVWAP');
            if (avwap.lastHighAvwap > 0) addLvl(avwap.lastHighAvwap, avwap.lastHighAvwap, avwap.lastHighAvwap, 'AVWAP', '고점 AVWAP');
            const nLast = candles.length - 1;
            if (avwap.lowUpper1 && avwap.lowUpper1[nLast] > 0) addLvl(avwap.lowUpper1[nLast], avwap.lowUpper1[nLast], avwap.lowUpper1[nLast], 'AVWAP', 'AVWAP +1σ');
            if (avwap.lowLower1 && avwap.lowLower1[nLast] > 0) addLvl(avwap.lowLower1[nLast], avwap.lowLower1[nLast], avwap.lowLower1[nLast], 'AVWAP', 'AVWAP -1σ');
        }
        if (volSr) {
            if (volSr.activeRes) addLvl(volSr.activeRes.mid || volSr.activeRes.lo, volSr.activeRes.lo, volSr.activeRes.hi, 'Vol S/R', '볼륨 저항대');
            if (volSr.activeSup) addLvl(volSr.activeSup.mid || volSr.activeSup.hi, volSr.activeSup.lo, volSr.activeSup.hi, 'Vol S/R', '볼륨 지지대');
        }
        if (klc && Array.isArray(klc.zones)) {
            klc.zones.forEach(z => {
                const mid = (Number(z.lo) + Number(z.hi)) / 2;
                addLvl(mid, z.lo, z.hi, 'KLC', `KLC ${z.role === 'res' ? '저항' : (z.role === 'sup' ? '지지' : '테스트')}`);
            });
        }
        if (autoFib && autoFib.wave) {
            const w = autoFib.wave;
            if (w.pullback) addLvl((w.pullback.lo + w.pullback.hi) / 2, w.pullback.lo, w.pullback.hi, 'AutoFib', '피보 눌림(0.5~0.618)');
            if (w.rev1) addLvl((w.rev1.lo + w.rev1.hi) / 2, w.rev1.lo, w.rev1.hi, 'AutoFib', '피보 1차반전(1.414~1.618)');
            if (w.line1 > 0) addLvl(w.line1, w.line1, w.line1, 'AutoFib', '피보 파동 B(1.0)');
            if (w.line0 > 0) addLvl(w.line0, w.line0, w.line0, 'AutoFib', '피보 파동 A(0.0)');
        }
        if (top5 && top5.st && top5.st.lastVal > 0) {
            addLvl(top5.st.lastVal, top5.st.lastVal, top5.st.lastVal, 'SuperTrend', `ST ${top5.st.lastDir > 0 ? '지지' : '저항'}`);
        }
        if (atRes) {
            if (atRes.lastAlpha > 0) addLvl(atRes.lastAlpha, atRes.lastAlpha, atRes.lastAlpha, 'AlphaTrend', 'AlphaTrend 추세선');
            if (atRes.lastChand > 0) addLvl(atRes.lastChand, atRes.lastChand, atRes.lastChand, 'Chandelier', '샹들리에 스탑');
        }
        if (nwRes) {
            if (nwRes.lastUpper > 0) addLvl(nwRes.lastUpper, nwRes.lastUpper, nwRes.lastUpper, 'NW Kernel', '커널 상단 밴드');
            if (nwRes.lastLower > 0) addLvl(nwRes.lastLower, nwRes.lastLower, nwRes.lastLower, 'NW Kernel', '커널 하단 밴드');
        }
        ictZones.slice(-10).forEach(z => {
            const lo = Number(z.bottom), hi = Number(z.top);
            if (lo > 0 && hi > 0) {
                addLvl((lo + hi) / 2, lo, hi, 'ICT', z.type || 'ICT 구름대');
            }
        });
        // [v230 UP-7] Merge active untested TPO Naked POC (nPOC) magnet rays from Quant Lab V2
        try {
            const v2Data = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getBottomAnalysisData === 'function')
                ? window.ChartQuantLabV2.getBottomAnalysisData() : null;
            let npList = (v2Data && Array.isArray(v2Data.nakedPocs) && v2Data.nakedPocs.length) ? v2Data.nakedPocs : [];
            if (!npList.length && window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.computeCalendarNakedPocs === 'function') {
                npList = window.ChartQuantLabV2.computeCalendarNakedPocs(candles, state.timeframe, state.isOverseas) || [];
            }
            if (npList.length) {
                npList.forEach(np => {
                    const p = Number(np && np.price);
                    if (p > 0) {
                        const _isBlindCons = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                        const sLbl = (!_isBlindCons && np.sessionKey) ? `미테스트 nPOC (${np.sessionKey})` : '미테스트 nPOC';
                        addLvl(p, p, p, 'TPO nPOC', sLbl);
                    }
                });
            }
        } catch (e) {}

        rawLevels.sort((a, b) => b.price - a.price);
        const clusters = [];
        rawLevels.forEach(lvl => {
            const match = clusters.find(cl => Math.abs(lvl.price - cl.avgPrice) / Math.max(1e-9, cl.avgPrice) <= 0.012);
            if (match) {
                match.items.push(lvl);
                match.engines.add(lvl.engine);
                match.lo = Math.min(match.lo, lvl.lo);
                match.hi = Math.max(match.hi, lvl.hi);
                match.avgPrice = match.items.reduce((s, it) => s + it.price, 0) / match.items.length;
                match.distPct = ((match.avgPrice - lastClose) / lastClose) * 100;
            } else {
                clusters.push({
                    avgPrice: lvl.price,
                    lo: lvl.lo,
                    hi: lvl.hi,
                    distPct: lvl.distPct,
                    items: [lvl],
                    engines: new Set([lvl.engine])
                });
            }
        });
        clusters.sort((a, b) => b.avgPrice - a.avgPrice);

        const resClusters = clusters.filter(c => c.avgPrice >= lastClose).slice(-6);
        const supClusters = clusters.filter(c => c.avgPrice < lastClose).slice(0, 6);
        const nearestResPrice = resClusters.length ? resClusters[resClusters.length - 1].avgPrice : 0;

        const pillarMeta = [
            { key: 'trend', title: '📈 추세 (Trend)' },
            { key: 'structure', title: '🏛️ 구조 (Structure)' },
            { key: 'momentum', title: '🔥 모멘텀 (Momentum)' },
            { key: 'levels', title: '🎯 핵심 구간 (Levels)' }
        ];

        const renderClusterRow = (cl, isSup, idx) => {
            const engCnt = cl.engines.size;
            const isConfluence = engCnt >= 2;
            const tags = Array.from(new Set(cl.items.map(i => i.label))).slice(0, 4);
            const stopCandidate = roundPx(Math.max(floorPx, Math.min(cl.lo, cl.avgPrice) * 0.994));
            return `
                <div class="cql-cons-cluster ${isSup ? 'is-sup' : 'is-res'} ${isConfluence ? 'is-conf' : ''}">
                    <div class="cql-cons-cl-main">
                        <span class="cql-cons-cl-px">${fmtPx(cl.avgPrice, isOv)}</span>
                        <span class="cql-cons-cl-dist ${cl.distPct >= 0 ? 'up' : 'dn'}">${cl.distPct >= 0 ? '+' : ''}${cl.distPct.toFixed(2)}%</span>
                        ${isConfluence ? `<span class="cql-cons-star">★ ${engCnt}중 합류</span>` : `<span class="cql-cons-single">${esc(Array.from(cl.engines)[0])}</span>`}
                    </div>
                    <div class="cql-cons-cl-tags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
                    <div class="cql-cons-micro-actions">
                        ${isConfluence ? `<button type="button" class="cql-cons-micro-btn" data-cons-hline="${roundPx(cl.avgPrice)}" data-cons-hlabel="${esc(`${engCnt}중 합류 ${isSup ? '지지' : '저항'}`)}" data-cons-hcolor="${isSup ? '#10b981' : '#f43f5e'}" title="이 합류 가격대를 메인 차트에 수평선으로 즉시 작도">📌 수평선</button><button type="button" class="cql-cons-micro-btn is-alert" data-cons-alert="${roundPx(cl.avgPrice)}" data-cons-alabel="${esc(`${engCnt}중 합류 ${isSup ? '지지' : '저항'}`)}" title="이 합류 가격대에 로컬 가격 도달 알림 등록">🔔 알림</button>` : ''}
                        ${isSup ? `<button type="button" class="cql-fib-calc-btn cql-cons-stop-btn" data-cons-stop="${stopCandidate}" data-cons-idx="${idx}" title="이 지지 가격대 하단(${fmtPx(stopCandidate, isOv)})을 손절가로 리스크 계산기에 즉시 전송">🧮 이 가격을 손절로 계산기 전송</button>` : ''}
                    </div>
                </div>
            `;
        };

        const overlay = document.createElement('div');
        overlay.className = 'cql-modal-overlay';
        overlay.id = 'cql-consensus-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.innerHTML = `
            <div class="cql-modal cql-cons-modal" style="width:min(94vw, 960px); max-width:100%; max-height:90vh; overflow-y:auto; padding:18px 20px; box-sizing:border-box;">
                <div class="cql-modal-head">
                    <div>
                        <h3>🧠 37대 엔진 + 도서관 컨센서스 레이더 &amp; 통합 S/R 매그넷 래더 — ${(document.body && document.body.classList.contains('tv2-replay-blind')) ? '🙈 블라인드 종목 (BLIND)' : `${esc(st.name)} (${esc(st.code)})`}</h3>
                        <p>현재 차트 ${candles.length}봉(${esc(state.timeframe)}) · 현재가 <b>${fmtPx(lastClose, isOv)}</b> · V1 18종 + V2 활성 ${v2ConsLevels.length}종 + V3/도서관 즉시 집계</p>
                    </div>
                    <button type="button" class="cql-close-btn" id="cql-cons-close" aria-label="닫기">✕</button>
                </div>

                <div class="cql-cons-meter-box">
                    <div class="cql-cons-meter-head">
                        <span class="bull">▲ 상승 우위 <b>${bullCnt}</b></span>
                        <span class="neut">● 중립 <b>${neutCnt}</b></span>
                        <span class="bear">▼ 하락 우위 <b>${bearCnt}</b></span>
                    </div>
                    <div class="cql-cons-meter-bar">
                        <span class="seg-bull" style="width:${bullPct.toFixed(1)}%"></span>
                        <span class="seg-neut" style="width:${neutPct.toFixed(1)}%"></span>
                        <span class="seg-bear" style="width:${bearPct.toFixed(1)}%"></span>
                    </div>
                </div>

                <div class="cql-cons-pillars">
                    ${pillarMeta.map(pm => {
                        const pItems = items.filter(x => x.pillar === pm.key);
                        return `
                            <div class="cql-cons-pillar-card">
                                <div class="cql-cons-pillar-title">${pm.title}</div>
                                <div class="cql-cons-pills">
                                    ${pItems.map(it => `
                                        <div class="cql-cons-pill bias-${it.bias}">
                                            <span class="nm">${it.icon} ${esc(it.name)}</span>
                                            <span class="dt">${esc(it.detail)}</span>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>

                ${v2ConsLevels.length ? `
                <div class="cql-cons-pillar-card" style="margin-bottom:12px; border-color:rgba(56,189,248,0.35);">
                    <div class="cql-cons-pillar-title">🛰️ Quant Lab V2 (TV TOP 15 · 활성 ${v2ConsLevels.length}종)</div>
                    <div class="cql-cons-pills">
                        ${v2ConsLevels.map(lv => `
                            <div class="cql-cons-pill bias-${lv.bias === 'bull' ? 'bull' : (lv.bias === 'bear' ? 'bear' : 'neutral')}">
                                <span class="nm">${lv.icon} ${esc(lv.name)}</span>
                                <span class="dt">${esc(lv.keyLevelsText)}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>` : ''}

                ${(() => {
                    // [v136 U-03] Multi-Timeframe Confluence Matrix (1D / 1W / 1M — 0 extra API calls)
                    const aggBars = (src, mode) => {
                        const map = new Map();
                        src.forEach(b => {
                            const parts = typeof candleTimeToDateParts === 'function'
                                ? candleTimeToDateParts(b.time, isOv)
                                : null;
                            let k = '';
                            if (parts) {
                                k = mode === '1W' ? parts.weekKey : (mode === '1M' ? parts.monthKey : parts.dayKey);
                            } else {
                                const s = formatCandleTime(b.time);
                                if (!s || s.length < 10) return;
                                k = mode === '1M' ? s.slice(0, 7) : s.slice(0, 10);
                            }
                            if (!k) return;
                            const prev = map.get(k);
                            if (!prev) map.set(k, { open: b.open, high: b.high, low: b.low, close: b.close });
                            else {
                                if (b.high > prev.high) prev.high = b.high;
                                if (b.low < prev.low) prev.low = b.low;
                                prev.close = b.close;
                            }
                        });
                        return Array.from(map.values());
                    };
                    const evalTfSnapshot = (bars, label) => {
                        if (!bars || bars.length < 10) {
                            return { label, n: bars ? bars.length : 0, trend: 'neutral', mom: 'neutral', score: 0, rsiVal: NaN, statusTxt: '표본 부족' };
                        }
                        const cl = bars.map(x => Number(x.close) || 0);
                        const n = cl.length;
                        const emaCalc = (p) => {
                            const k = 2 / (p + 1);
                            let e = cl[0];
                            for (let i = 1; i < n; i++) e = cl[i] * k + e * (1 - k);
                            return e;
                        };
                        const eFast = emaCalc(Math.min(20, Math.max(5, Math.floor(n * 0.25))));
                        const eSlow = emaCalc(Math.min(60, Math.max(10, Math.floor(n * 0.5))));
                        // [v138 P0-04] True Wilder RMA RSI(14) with flat-price 50 guard
                        const rP = Math.min(14, n - 1);
                        let avgG = 0, avgL = 0;
                        for (let i = 1; i <= rP; i++) {
                            const df = cl[i] - cl[i - 1];
                            if (df > 0) avgG += df; else avgL += Math.abs(df);
                        }
                        avgG /= rP;
                        avgL /= rP;
                        for (let i = rP + 1; i < n; i++) {
                            const df = cl[i] - cl[i - 1];
                            avgG = (avgG * (rP - 1) + (df > 0 ? df : 0)) / rP;
                            avgL = (avgL * (rP - 1) + (df < 0 ? -df : 0)) / rP;
                        }
                        const rsiVal = (avgG === 0 && avgL === 0) ? 50 : (avgL === 0 ? 100 : (100 - 100 / (1 + avgG / avgL)));
                        const cur = cl[n - 1];
                        const trend = (cur > eFast && eFast >= eSlow) ? 'bull' : ((cur < eFast && eFast <= eSlow) ? 'bear' : 'neutral');
                        const mom = rsiVal >= 55 ? 'bull' : (rsiVal <= 45 ? 'bear' : 'neutral');
                        const sc = (trend === 'bull' ? 1 : (trend === 'bear' ? -1 : 0)) + (mom === 'bull' ? 1 : (mom === 'bear' ? -1 : 0));
                        const statusTxt = sc >= 2 ? '강세 정배열' : (sc <= -2 ? '약세 역배열' : (sc > 0 ? '완만 상승' : (sc < 0 ? '완만 약세' : '중립 횡보')));
                        return { label, n, trend, mom, score: sc, rsiVal, statusTxt };
                    };
                    const curTfStr = String(state.timeframe || '1D');
                    const isDailyBase = /^(1D|day|dayCandle)$/i.test(curTfStr);
                    const isWeeklyBase = /^(1W|week|weekCandle)$/i.test(curTfStr);
                    // [v243 Z04] Case-sensitive 1M check so 1-minute '1m' is never treated as Monthly
                    const isMonthlyBase = /^(?:1M|month|monthCandle)$/.test(curTfStr);
                    if ((!isDailyBase && !isWeeklyBase && !isMonthlyBase) || candles.length < 15) return '';
                    const tfRows = isDailyBase
                        ? [
                            evalTfSnapshot(candles, '일봉 (1D)'),
                            evalTfSnapshot(aggBars(candles, '1W'), '주봉 (1W)'),
                            evalTfSnapshot(aggBars(candles, '1M'), '월봉 (1M)')
                        ]
                        : (isWeeklyBase
                            ? [
                                evalTfSnapshot(candles, '주봉 (1W)'),
                                evalTfSnapshot(aggBars(candles, '1M'), '월봉 (1M)')
                            ]
                            : [evalTfSnapshot(candles, '월봉 (1M)')]);
                    const totalTfs = tfRows.length;
                    const bullTfs = tfRows.filter(x => x.score > 0).length;
                    const bearTfs = tfRows.filter(x => x.score < 0).length;
                    const alignSummary = bullTfs === totalTfs ? `🔥 ${totalTfs}/${totalTfs} 타임프레임 강세 정배열` : (bearTfs === totalTfs ? `❄️ ${totalTfs}/${totalTfs} 타임프레임 약세 역배열` : `⚖️ 상승 ${bullTfs} · 하락 ${bearTfs} (혼조/전환 구간)`);
                    const isLightCons = !!(document.body && document.body.classList.contains('light-theme'));
                    const summaryColor = bullTfs === totalTfs
                        ? (isLightCons ? '#047857' : '#10b981')
                        : (bearTfs === totalTfs ? (isLightCons ? '#dc2626' : '#ef4444') : (isLightCons ? '#0369a1' : '#38bdf8'));
                    return `
                    <div class="cql-cons-pillar-card" id="cql-mtf-confluence-matrix" style="margin-bottom:12px; border-color:rgba(16,185,129,0.35);">
                        <div class="cql-cons-pillar-title" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                            <span>📐 ${isDailyBase ? '일봉 · 주봉 · 월봉 3중' : (isWeeklyBase ? '주봉 · 월봉 2중' : '월봉')} 타임프레임 정배열 매트릭스</span>
                            <span style="font-size:11.5px; font-weight:800; color:${summaryColor};">${alignSummary}</span>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(${totalTfs}, minmax(0, 1fr)); gap:8px; margin-top:6px;">
                            ${tfRows.map(r => `
                                <div class="cql-cons-pill bias-${r.score > 0 ? 'bull' : (r.score < 0 ? 'bear' : 'neutral')}" style="flex-direction:column; align-items:flex-start; gap:3px; padding:8px 10px;">
                                    <span class="nm" style="font-weight:800;">${r.label} <small style="opacity:0.75;">(${r.n}봉)</small></span>
                                    <span class="dt">${r.statusTxt} · RSI ${Number.isFinite(r.rsiVal) ? r.rsiVal.toFixed(1) : '-'}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>`;
                })()}

                ${(() => {
                    // [v150 U-03] Integrate Quant Lab V3 (4 engines) + active Formula Library indicators into Consensus Radar
                    const v3List = (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getBottomAnalysisData === 'function')
                        ? ((window.ChartQuantLabV3.getBottomAnalysisData().levels) || []) : [];
                    const cfsList = (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getBottomAnalysisData === 'function')
                        ? ((window.ChartFormulaStudio.getBottomAnalysisData().levels) || []) : [];
                    if (!v3List.length && !cfsList.length) return '';
                    return `
                <div class="cql-cons-pillar-card" style="margin-bottom:12px; border-color:rgba(167,139,250,0.38);">
                    <div class="cql-cons-pillar-title">🧠 Quant Lab V3 (${v3List.length}종) &amp; 활성 보조지표 도서관 (${cfsList.length}종)</div>
                    <div class="cql-cons-pills">
                        ${v3List.concat(cfsList).slice(0, 12).map(lv => `
                            <div class="cql-cons-pill bias-${lv.bias === 'bull' ? 'bull' : (lv.bias === 'bear' ? 'bear' : 'neutral')}">
                                <span class="nm">${lv.icon || '✨'} ${esc(lv.name)}</span>
                                <span class="dt">${esc(lv.keyLevelsText || lv.status || '')}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>`;
                })()}

                <div class="cql-cons-ladder-section">
                    <div class="cql-cons-ladder-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <strong>🧲 통합 지지·저항 매그넷 래더 (AVWAP · Vol S/R · KLC · AutoFib · SuperTrend · AlphaTrend · Chandelier · NW Kernel · ICT OB/FVG · 1.2% 합류 클러스터)</strong>
                        <button type="button" class="cql-cons-micro-btn" id="cql-cons-batch-plot" title="상위 3개 합류 지지·저항 가격대를 메인 차트에 한 번에 수평선으로 작도">🧲 상위 3개 합류 S/R 일괄 작도</button>
                    </div>
                    <div class="cql-cons-ladder">
                        ${resClusters.length ? resClusters.map((c, i) => renderClusterRow(c, false, i)).join('') : '<div class="cql-cons-empty">상단 ±35% 이내 탐지된 저항 매물대 없음</div>'}
                        <div class="cql-cons-cur-row">
                            <span>📍 현재가 기준선</span>
                            <strong>${fmtPx(lastClose, isOv)}</strong>
                            <span>상단 저항 ${resClusters.length}개 · 하단 지지 ${supClusters.length}개</span>
                        </div>
                        ${supClusters.length ? supClusters.map((c, i) => renderClusterRow(c, true, i)).join('') : '<div class="cql-cons-empty">하단 ±35% 이내 탐지된 지지 매물대 없음</div>'}
                    </div>
                </div>

                <div class="cql-tm-footer">
                    <span class="cql-disclaimer">※ 37대 엔진(V1 18 + V2 15 + V3 4) 및 활성 도서관 지표의 객관적 관찰 가격대를 한눈에 집계한 참고 화면이며, 최종 진입·손절 결정은 본인의 리스크 원칙에 따릅니다.</span>
                </div>
            </div>
        `;

        overlay.querySelector('#cql-cons-close').addEventListener('click', closeAllModals);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAllModals(); });
        const batchPlotBtn = overlay.querySelector('#cql-cons-batch-plot');
        if (batchPlotBtn) {
            batchPlotBtn.addEventListener('click', () => {
                if (!(window.ChartScanner && typeof window.ChartScanner.addHorizontalLevel === 'function')) return;
                const topConfs = []
                    .concat(supClusters.map(c => ({ ...c, _isSup: true })), resClusters.map(c => ({ ...c, _isSup: false })))
                    .sort((a, b) => (b.engines.size - a.engines.size) || (Math.abs(a.distPct) - Math.abs(b.distPct)))
                    .slice(0, 3);
                let plottedCnt = 0;
                topConfs.forEach(cl => {
                    const engCnt = cl.engines.size;
                    if (window.ChartScanner.addHorizontalLevel(
                        roundPx(cl.avgPrice),
                        `${engCnt}중 합류 ${cl._isSup ? '지지' : '저항'}`,
                        cl._isSup ? '#10b981' : '#f43f5e'
                    ) !== false) {
                        plottedCnt += 1;
                    }
                });
                if (plottedCnt > 0) {
                    batchPlotBtn.textContent = `✓ ${plottedCnt}개 합류선 작도 완료`;
                    batchPlotBtn.disabled = true;
                }
            });
        }
        overlay.querySelectorAll('.cql-cons-stop-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const stopVal = Number(btn.getAttribute('data-cons-stop'));
                const entryVal = roundPx(lastClose);
                if (!(stopVal > 0) || !(entryVal > stopVal)) return;
                const risk = entryVal - stopVal;
                const targetVal = roundPx((nearestResPrice > entryVal + risk * 0.8) ? nearestResPrice : (entryVal + risk * 2.2));
                if (sendToRiskCalculator(entryVal, stopVal, targetVal, '33대 엔진 컨센서스 합류 지지', 'Long') !== false) {
                    closeAllModals();
                }
            });
        });
        overlay.querySelectorAll('[data-cons-hline]').forEach(btn => {
            btn.addEventListener('click', () => {
                const px = Number(btn.getAttribute('data-cons-hline'));
                const lbl = btn.getAttribute('data-cons-hlabel') || '합류 레벨';
                const clr = btn.getAttribute('data-cons-hcolor') || '#38bdf8';
                if (window.ChartScanner && typeof window.ChartScanner.addHorizontalLevel === 'function') {
                    if (window.ChartScanner.addHorizontalLevel(px, lbl, clr) !== false) {
                        btn.textContent = '✓ 작도됨';
                        btn.disabled = true;
                    }
                }
            });
        });
        overlay.querySelectorAll('[data-cons-alert]').forEach(btn => {
            btn.addEventListener('click', () => {
                const px = Number(btn.getAttribute('data-cons-alert'));
                const lbl = btn.getAttribute('data-cons-alabel') || '합류 레벨';
                if (window.ChartScanner && typeof window.ChartScanner.addPriceAlert === 'function') {
                    if (window.ChartScanner.addPriceAlert(px, lbl) !== false) {
                        btn.textContent = '✓ 등록됨';
                        btn.disabled = true;
                    }
                }
            });
        });

        document.body.appendChild(overlay);
        activeModalGuardCleanup = createModalA11yGuard(overlay, closeAllModals);
    }

    // [v122 IMP-5] V1/MTF/TV 12종 하단 오실레이터 캔버스 직접 호버 십자선 연동 (클릭 확대 무간섭)
    if (!window._cqlDirectHoverBound && typeof document !== 'undefined') {
        window._cqlDirectHoverBound = true;
        let _lastHoverCv = null;
        document.addEventListener('mousemove', (e) => {
            const cv = e.target && e.target.closest ? e.target.closest('canvas.cql-mtf-canvas, canvas.cql-tv-osc-canvas') : null;
            if (!cv) {
                if (_lastHoverCv) {
                    _lastHoverCv = null;
                    const onOtherOsc = e.target && e.target.closest && e.target.closest('canvas.cql-v2-osc-cv, canvas.cfs-osc-cv, #cs-chart-canvas-box');
                    if (!onOtherOsc) {
                        if (window.ChartQuantLab && typeof window.ChartQuantLab.syncCrosshairTime === 'function') window.ChartQuantLab.syncCrosshairTime(null);
                        if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.syncCrosshairTime === 'function') window.ChartQuantLabV2.syncCrosshairTime(null);
                        if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.syncCrosshairTime === 'function') window.ChartFormulaStudio.syncCrosshairTime(null);
                    }
                }
                return;
            }
            const panel = cv.closest('#cs-top5-osc-panel, #cs-classic-osc-panel, #cs-tv-legend-osc-panel, #cs-mtf-matrix-panel');
            if (!panel) return;
            _lastHoverCv = cv;
            let arr = state.candles;
            let winBars = 90;
            if (panel.id === 'cs-top5-osc-panel') {
                winBars = state.top5OscBars || 90;
            } else if (panel.id === 'cs-classic-osc-panel') {
                winBars = state.clsOscBars || 90;
            } else if (panel.id === 'cs-tv-legend-osc-panel') {
                winBars = Math.min((arr || []).length, 150);
            } else if (panel.id === 'cs-mtf-matrix-panel') {
                arr = state.mtf && Array.isArray(state.mtf.candles) ? state.mtf.candles : null;
                winBars = state.mtfBars || 90;
            }
            if (!arr || !arr.length) return;
            const rect = cv.getBoundingClientRect();
            const padL = 8, padR = 54;
            const plotW = Math.max(20, rect.width - padL - padR);
            const relX = Math.max(0, Math.min(plotW - 0.001, e.clientX - rect.left - padL));
            const total = arr.length;
            const win = Math.min(total, Math.max(25, winBars));
            const start = total - win;
            const localIdx = Math.max(0, Math.min(win - 1, Math.floor((relX / plotW) * win)));
            const bar = arr[start + localIdx];
            if (!bar || bar.time == null) return;
            if (window.ChartQuantLab && typeof window.ChartQuantLab.syncCrosshairTime === 'function') {
                window.ChartQuantLab.syncCrosshairTime(bar.time);
            }
            // [v150 P0-03] Also broadcast V1/MTF/TV oscillator hover to main chart & sibling panels
            try { window.dispatchEvent(new CustomEvent('dajavata:osc-hover-time', { detail: { time: bar.time, source: 'v1' } })); } catch (e) {}
        }, { passive: true });
        document.addEventListener('pointerleave', (e) => {
            const cv = e.target && typeof e.target.closest === 'function' ? e.target.closest('canvas.cql-mtf-canvas, canvas.cql-tv-osc-canvas') : null;
            if (!cv) return;
            try { window.dispatchEvent(new CustomEvent('dajavata:osc-hover-time', { detail: { time: null, source: 'v1' } })); } catch (err) {}
        }, true);
    }
})();
