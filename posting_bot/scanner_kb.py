"""DAJAVATA AI 차트 스캐너(다자바타 시그널 랩) 공식 기능 지식베이스 (Single Source of Truth, v3 · v179 · 125+ 지표).

홈페이지(dajavata.com/?view=scanner)의 실제 기능·버튼명·지표명·프리셋명만 수록합니다.
포스팅봇의 주제 기획, 프롬프트 주입, 할루시네이션 방지 검증의 기준 데이터로 사용됩니다.
"""

from __future__ import annotations

from typing import Any, Dict, List

SCANNER_URL = "https://dajavata.com/?view=scanner"
SITE_NAME = "DAJAVATA (dajavata.com)"
SCANNER_NAME = "AI 차트 스캐너 (다자바타 시그널 랩)"

INFRASTRUCTURE_SPEC: Dict[str, Any] = {
    "universe": "국내주식 4,200+ 전 종목(코스피·코스닥) · 미국주식·ETF 6,000+ · 업비트 원화 코인(KRW-*) 24시간 실시간 WebSocket 캔들 지원",
    "indicator_total": "125+ 지표 (37대 퀀트 엔진 [V1 18 + V2 15 + V3 4] + 80종 공식 보조지표 도서관)",
    "timeframes": {
        "count": 15,
        "intraday": ["1분", "3분", "5분", "10분", "15분", "30분", "45분", "1시간", "2시간", "4시간", "8시간"],
        "higher": ["일봉", "주봉", "월봉", "년봉"],
        "daily_ranges": ["3개월", "6개월", "1년", "3년", "5년", "10년"],
        "session_note": "국내 KRX 09:00 KST / 미국 09:30 ET 세션 정렬 + 업비트 24시간 KST 실시간 WebSocket 틱·봉 갱신",
    },
    "free_advantage": (
        "트레이딩뷰 무료 플랜의 지표 개수 제한(2개)·유료 바 리플레이·유료 VRVP·유료 멀티 차트와 달리, "
        "37대 퀀트 엔진(V1·V2·V3)·80종 공식 보조지표 도서관(125+ 지표)·VRVP 매물대·무료 바 리플레이·"
        "2분할 MTF 및 4·6분할 멀티차트 5종 동기화를 100% 무료·개수 제한 없이 동시 조합 가능 (로그인/유료 결제 불필요)"
    ),
    "ui_features": [
        "다크 모드 / 라이트 모드 / OLED 트루블랙(#000000) & 글로벌 상승·하락 색반전(KR↔US) 실시간 전환",
        "워크스페이스 Pro: 멀티탭 종목 바, 4색 깃발(빨·주·초·파), 6종 퀵필터 칩, 비율 캔들(A÷B), 6종 차트 유형(표준·속빈·하이킨아시·라인·영역·베이스라인), 데이터 윈도우·오브젝트 트리",
        "4·6분할 멀티차트(1+2/2×2/2+3/3×2, 🪙 코인 TOP6 24h WS 공유, 5종 동기화, MTF 컨센서스 배지, PNG 저장)",
        "5축 100점 스코어카드(S/A/B/C/D) & 4대 거장(버핏·린치·오닐·막스) 체크리스트",
        "퀀트 허브 Pro(미국 국채 1M~30Y 수익률 곡선 · 과거 FOMC/CPI 실측 반응표 · 3-ETF 거치+적립 DCA 비교기) & 실시간 크립토 차익 데스크(업비트 김프·펀딩비 APR)",
    ],
}

STRATEGY_FILTER_CHIPS: List[str] = [
    "전체 시그널",
    "🌐 ICT 스마트 머니",
    "🔥 Wilder RSI 골든크로스",
    "🚀 추세 지지선 반등",
    "🛡️ 전고점 돌파 후 안착",
    "⚡ 이평선 수렴 & 정배열",
    "🎯 볼린저 밴드 스퀴즈",
    "💎 외인·기관 쌍끌이",
]

BASE_INDICATOR_TOGGLES: List[Dict[str, str]] = [
    {
        "id": "ict_cloud",
        "label": "🌐 ICT 구름대",
        "summary": "상승/하락 FVG · OB · IFVG · BPR 8대 구름대 개별 필터링",
    },
    {
        "id": "high_prob_cloud",
        "label": "⚡ 고확률 구름대만",
        "summary": "유동성 스윕 검증 완료 구름대 필터",
    },
    {
        "id": "ict_signal",
        "label": "🎯 ICT 타점",
        "summary": "유동성 스윕 후 기관 타점 Buy/Sell 표시",
    },
    {
        "id": "hts_spot",
        "label": "🧪 HTS 급소",
        "summary": "상승/하락 FVG, SSL/BSL 스윕 마커",
    },
    {
        "id": "wilder_rsi",
        "label": "📊 Wilder RSI",
        "summary": "RSI(14) 및 골든/데드 크로스",
    },
    {
        "id": "ai_support",
        "label": "🛡️ AI 지지선",
        "summary": "실시간 자동 스윙 지지선",
    },
    {
        "id": "inst_accum",
        "label": "🏦 외인·기관 매집대",
        "summary": "KRX 일별 순매수 기반 외국인·기관 매집 가격대 및 추정 평단가 (자동 매집저점·60일·120일·1년 / 미국주식은 대량거래 VPVR 자동 전환)",
    },
    {
        "id": "invert_y",
        "label": "⇅ Y축 반전 뷰",
        "summary": "가격 축 상하 반전으로 확증 편향 없이 지지·저항·추세 구조 검증",
    },
    {
        "id": "log_scale",
        "label": "📐 로그(L)",
        "summary": "로그 스케일 ON/OFF(단축키 L) — 장기 멀티배거 추세선·채널 각도를 왜곡 없이 분석",
    },
    {
        "id": "vrvp",
        "label": "📊 매물대 VRVP",
        "summary": "가시 구간 거래량 매물대(VRVP): 30구간 매수/매도 거래량 히스토그램 + POC 골드라인 + 70% Value Area(VAH/VAL) (국내·미국 전 주기 지원)",
    },
    {
        "id": "my_position",
        "label": "📌 내 포지션",
        "summary": "관심종목 워치리스트 및 트레이더 룸 활성 계획의 평단·목표·손절(TP/SL) 라인을 차트에 표시(1클릭 팝오버 + 캔버스 직접 드래그 편집)",
    },
]

QUANT_LAB_ENGINES: List[Dict[str, Any]] = [
    {
        "id": "vcp",
        "num": 1,
        "label": "📐 VCP 패턴",
        "short": "VCP 패턴",
        "preset_id": "swing_trend",
        "summary": "마크 미너비니 변동성 수축 패턴(VCP) & Stage 2 상승추세 템플릿, 수축 단계 및 돌파 피벗 자동 표시",
        "chart_focus": "trend_vcp",
        "keywords": ["VCP", "마크 미너비니", "Stage 2", "변동성 수축", "돌파 피벗"],
    },
    {
        "id": "oneil_ftd",
        "num": 2,
        "label": "🛡️ 오닐 FTD·분배일",
        "short": "오닐 FTD·분배일",
        "preset_id": "swing_trend",
        "summary": "윌리엄 오닐 기관 분배일(D) 및 바닥 확인일(★ FTD) 마커 자동 탐지",
        "chart_focus": "volume_pattern",
        "keywords": ["윌리엄 오닐", "분배일", "FTD", "바닥 확인일", "기관 수급"],
    },
    {
        "id": "stockbee",
        "num": 3,
        "label": "🚀 Stockbee MB·EP",
        "short": "Stockbee MB·EP",
        "preset_id": "swing_trend",
        "summary": "4% 모멘텀 버스트(MB) & 에피소딕 피벗(EP) 탐지 + 해당 종목 과거 5일/20일 실제 성과 통계 제공",
        "chart_focus": "volume_pattern",
        "keywords": ["Stockbee", "모멘텀 버스트", "에피소딕 피벗", "4% 돌파", "5일 20일 통계"],
    },
    {
        "id": "four_axis",
        "num": 4,
        "label": "📊 4축 스코어",
        "short": "4축 스코어",
        "preset_id": "confluence",
        "summary": "추세·확인·변동성·참여도 4개 축 정량 관측 스코어카드",
        "chart_focus": "compare_timemachine",
        "keywords": ["4축 스코어", "추세", "확인", "변동성", "참여도", "정량 관측"],
    },
    {
        "id": "auto_fibo",
        "num": 5,
        "label": "🌀 자동 피보나치",
        "short": "자동 피보나치",
        "preset_id": "confluence",
        "summary": (
            "ATR(14) 기반 자동 파동 탐색(Responsive/Balanced/Structural), 3대 풀백/반전 존, "
            "캔들 마감 반응 시그널, 손절·목표가·TP1 도달 시 본절(BE) 이동 자동 계산 및 우상단 상태표"
        ),
        "chart_focus": "supertrend_squeeze",
        "keywords": ["자동 피보나치", "ATR 파동", "풀백 존", "반전 존", "본절 이동"],
    },
    {
        "id": "volume_sr",
        "num": 6,
        "label": "🧱 볼륨 지지·저항",
        "short": "볼륨 지지·저항 (+ MTF 꼬리존)",
        "preset_id": "confluence",
        "summary": (
            "거래량이 몰린 피벗 고점·저점만 선별한 핵심 저항·지지, 우측 매수/매도 추정(B/S/D) 박스, "
            "다이아몬드(◆) 리테스트, 돌파 잔상(S/R Flip) + 선택형 [+ MTF 꼬리존]으로 상위 시간대(60m/일/주/월) "
            "거래량 통과 프랙탈 꼬리 매물대 메인 차트 직접 오버레이"
        ),
        "chart_focus": "volume_pattern",
        "keywords": ["볼륨 지지 저항", "S/R Flip", "리테스트", "MTF 꼬리존", "프랙탈 매물대"],
    },
    {
        "id": "smc_liquidity",
        "num": 7,
        "label": "🏛️ SMC 구조·유동성",
        "short": "SMC 구조·유동성 (+ 스윕 반전·타깃)",
        "preset_id": "swing_trend",
        "summary": (
            "BOS·CHoCH 시장 구조 전환, Strong/Weak High·Low, EQH/EQL 유동성 풀, "
            "Premium(50%↑)/EQ/Discount(50%↓) 구간, 전일(PDH/PDL)·전주(PWH/PWL)·전월(PMH/PML) 고저점 + "
            "선택형 [+ 스윕 반전·타깃]으로 BSL/SSL 스윕 흡수 점수(0~100%), 반대편 유동성 풀 자석 목표가(TP3 Pool Magnet), "
            "BE Armed, Orderflow Delta, 과거 TP1 도달률 자동 계산"
        ),
        "chart_focus": "ict_smc",
        "keywords": ["SMC", "BOS", "CHoCH", "EQH", "EQL", "프리미엄 디스카운트", "유동성 스윕"],
    },
    {
        "id": "keylevel",
        "num": 8,
        "label": "🎯 키레벨 합류존",
        "short": "키레벨 합류존",
        "preset_id": "confluence",
        "summary": (
            "다중 근거 ATR 합류 클러스터링 + 가격 흔적/공식 이중 근거 필터 + 투명 점수화 + "
            "3종 피벗(Traditional/Fibonacci/Camarilla) + 적응형 라운드넘버 + Hold/Breakout 마감 시그널 + "
            "3분할 익절(50/30/20%)·Snap TP2·4대 프로필(Balanced/Strict/Scalp/Swing) 성과표"
        ),
        "chart_focus": "volume_pattern",
        "keywords": ["키레벨 합류존", "피벗", "라운드넘버", "ATR 클러스터링", "합류 점수"],
    },
    {
        "id": "mtf_matrix",
        "num": 9,
        "label": "🧩 MTF 매트릭스",
        "short": "MTF 매트릭스 (6분할 대시보드)",
        "preset_id": "mtf",
        "summary": (
            "상위 시간대(자동/현재/60분/일/주/월)를 하단 3×2 또는 우측 도킹 6개 패널로 동시 확인 — "
            "① 상위 캔들+SMA(20/50/200)+스윙 앵커드 VWAP+HH/HL/LH/LL, ② RSI(14)+평균선+자동 상승/하락 다이버전스 탐지, "
            "③ 커스텀 4색 MACD(골든/데드 교차 도트 & 교차 색상 전환), ④ RTI(통계 범위 위치), "
            "⑤ ASI(수익률 Z-강도), ⑥ Range Osc(중심 이탈도) + 확정/진행 분리 배지 + "
            "선택형 메인 차트 선형 회귀채널(100±2σ) & EMA 89"
        ),
        "chart_focus": "mtf_matrix",
        "keywords": ["MTF 매트릭스", "6분할", "앵커드 VWAP", "RSI 다이버전스", "4색 MACD", "선형 회귀채널"],
    },
    {
        "id": "auto_pattern",
        "num": 10,
        "label": "🔺 오토 패턴",
        "short": "오토 패턴 (13종)",
        "preset_id": "swing_trend",
        "summary": (
            "비리페인팅 교대 ZigZag 기반 13대 클래식 기하학 패턴(상승·하락·횡보 채널 3종, 수렴·확산 쐐기 4종, "
            "대칭·상승·하락·확산 삼각형 6종) 자동 식별 + 경계선 우측 자동 연장선 + 돌파/이탈/리테스트 자동 판정 + "
            "EMA 200 추세 필터 + 13종 개별 선택 모달"
        ),
        "chart_focus": "volume_pattern",
        "keywords": ["오토 패턴", "채널", "쐐기", "삼각형", "ZigZag", "EMA 200"],
    },
    {
        "id": "supertrend_squeeze",
        "num": 11,
        "label": "⚡ 슈퍼트렌드·스퀴즈",
        "short": "슈퍼트렌드·스퀴즈 (TOP 5 통합 팩)",
        "preset_id": "trend_fear",
        "summary": (
            "메인 차트 ATR 슈퍼트렌드(단타/표준/스윙 + ADX 횡보장 주의 경고) + "
            "하단 LazyBear 스퀴즈 모멘텀(BB vs KC 압축→폭발 도트 & 4색 히스토그램) + "
            "윌리엄스 Vix Fix(합성 공포 지수 + 4단계 실전 바닥 검증 체크리스트)"
        ),
        "chart_focus": "supertrend_squeeze",
        "keywords": ["슈퍼트렌드", "스퀴즈 모멘텀", "LazyBear", "윌리엄스 Vix Fix", "공포 지수"],
    },
    {
        "id": "classic_pack",
        "num": 12,
        "label": "📚 클래식 팩",
        "short": "클래식 팩 (필수 핵심 지표 5종 풀세트)",
        "preset_id": "classic",
        "summary": (
            "메인 차트 일목균형표 구름대(9·26·52, 미래 26봉 선행 구름 투영 + 전환/기준선 선택) + "
            "5-EMA 리본(9·21·50·100·200 정배열/역배열·교차 요약) + 볼린저밴드(20, 2.0, %B·스퀴즈 경고) + "
            "하단 슬로우 스토캐스틱(14,3,3 과매수/과매도 골든·데드 도트) + ADX·±DI(14 추세 강도)"
        ),
        "chart_focus": "classic_pack",
        "keywords": ["일목균형표", "5-EMA 리본", "볼린저밴드", "스토캐스틱", "ADX"],
    },
    {
        "id": "timemachine",
        "num": 13,
        "label": "⏱️ 타임머신",
        "short": "타임머신 (몬테카를로 부트스트랩)",
        "preset_id": "trend_fear",
        "summary": "현재 종목의 실제 과거 일별 변동성을 기반으로 3,000회 부트스트랩 시뮬레이션을 돌려 목표가 vs 손절가 선도달 확률 산출",
        "chart_focus": "compare_timemachine",
        "keywords": ["타임머신", "몬테카를로", "부트스트랩", "3,000회 시뮬레이션", "선도달 확률"],
    },
    {
        "id": "avwap",
        "num": 14,
        "label": "⚓ 앵커드 VWAP",
        "short": "브라이언 섀넌 앵커드 VWAP",
        "preset_id": "avwap",
        "summary": (
            "인과적 확정 스윙 저점(Higher-Low 자동 리앵커링 지지), 최근 ~180봉 주요 사이클 고점(저항), "
            "최근 20봉 최고 거래량 봉 기준 자동 앵커링(swingLen 5/7/10, 기본 7) + ±1σ/±2σ 표준편차 밴드 + "
            "20일 이동평균선(SMA20) 대조 + 5단계 섀넌 타점(눌림 지지·재안착·돌파·이탈) 및 수동 1클릭 앵커링 작도(avwap_anchor) 지원"
        ),
        "chart_focus": "avwap_vrvp",
        "keywords": ["앵커드 VWAP", "브라이언 섀넌", "Higher-Low 리앵커링", "±1σ ±2σ", "SMA20", "수동 앵커링"],
    },
    {
        "id": "ml",
        "num": 15,
        "label": "🤖 로렌츠 ML",
        "short": "로렌츠 ML 분류 (jdehorty k-NN)",
        "preset_id": "tvtop",
        "summary": (
            "트레이딩뷰 #1: 5차원 정규화 피처(RSI 14, WaveTrend(10,11), CCI 20, ADX 20, RSI 9)의 로렌츠 거리 기반 "
            "k-NN(k=5/8/12, 기본 8, maxBarsBack=380, 미래참조 0% 경계 j<=i-4) 분류기 + 인과적 유리이차 커널(RQ Kernel, h=8, r=8, lookback=48) 추세 필터 결합"
        ),
        "chart_focus": "tv_top20",
        "keywords": ["로렌츠 ML", "Lorentzian Classification", "k-NN", "유리이차 커널", "미래참조 0%"],
    },
    {
        "id": "cipher",
        "num": 16,
        "label": "🌊 웨이브·사이퍼B",
        "short": "웨이브·사이퍼B·QQE MOD",
        "preset_id": "tvtop",
        "summary": (
            "트레이딩뷰 #2·#4·#6: LazyBear WaveTrend(10,21,4) + VuManChu 머니플로우 클라우드(MFI SMA 60) + "
            "Mihkel00 QQE MOD 2패널 오실레이터 (12대 인터랙티브 확대 모달 연동)"
        ),
        "chart_focus": "tv_top20",
        "keywords": ["WaveTrend", "VuManChu Cipher B", "머니플로우 클라우드", "QQE MOD", "2패널 오실레이터"],
    },
    {
        "id": "mdiv",
        "num": 17,
        "label": "🔀 10종 다이버전스",
        "short": "10종 오실레이터 다중 합의 다이버전스",
        "preset_id": "tvtop",
        "summary": (
            "트레이딩뷰 #5: 10개 독립 인과 오실레이터(RSI 14, MACD, MACD Hist, Stoch %K, CCI 10, Momentum 10, OBV, VW-MACD, CMF 20, MFI 14)를 "
            "확정 피벗(prd=3/5/8, 기본 5) 기준 동시 스캔해 2~4종 이상 합의(minDiv, 기본 2)된 일반·히든 상승/하락 다이버전스 탐지"
        ),
        "chart_focus": "tv_top20",
        "keywords": ["10종 다이버전스", "다중 합의", "일반 다이버전스", "히든 다이버전스", "LonesomeTheBlue"],
    },
    {
        "id": "atrend",
        "num": 18,
        "label": "🎯 알파·헐·샹들리에",
        "short": "알파트렌드·헐 스위트·샹들리에·피벗ST·UT Bot",
        "preset_id": "tvtop",
        "summary": (
            "트레이딩뷰 #7·#11·#12·#13·#17 통합 추세팩: AlphaTrend(MFI 14+ATR 14, 무거래량 RSI 14 자동 폴백) + "
            "Hull Suite(HMA 55 리본) + Chandelier Exit(ATR 22 트레일링 기준선) + Pivot Point SuperTrend + UT Bot Alerts"
        ),
        "chart_focus": "tv_top20",
        "keywords": ["AlphaTrend", "Hull Suite", "Chandelier Exit", "Pivot SuperTrend", "UT Bot"],
    },
    {
        "id": "nw",
        "num": 19,
        "label": "📈 커널 회귀 밴드",
        "short": "비리페인팅 나다라야-왓슨 커널 회귀 밴드",
        "preset_id": "tvtop",
        "summary": (
            "트레이딩뷰 #8·#19: 인과적 엔드포인트 RQ 커널(h=8, r=8, lookback=55) 중심선 + MAE 기반 상·하단 밴드"
            "(좁게 2.2× / 표준 2.8× / 넓게 3.4×, 기본 2.8×) 이탈/복귀 반전 시그널 + 인과적 피벗(len=14) ATR 기울기 브레이크 추세선(B)"
        ),
        "chart_focus": "tv_top20",
        "keywords": ["나다라야-왓슨", "커널 회귀 밴드", "비리페인팅", "MAE 밴드", "브레이크 추세선"],
    },
    # --- V2 Orderflow · Regime · Exhaustion · DSP Core Packs (15 Engines grouped into 5 packs) ---
    {
        "id": "v2_orderflow",
        "num": 20,
        "label": "📊 오더플로우·CVD",
        "short": "V2 오더플로우 CVD · 흡수 캔들 · 포켓피벗 · RVOL",
        "preset_id": "v2_orderflow",
        "summary": (
            "V2 오더플로우 팩: 캔들 내 체결위치 기반 Bar-Proxy 누적 델타(CVD) & 다이버전스, 대량거래 좁은 몸통 흡수(Absorption) 탐지, "
            "길 모랄레스 포켓 피벗(Pocket Pivot) 및 상대거래량(RVOL) 동시 관측"
        ),
        "chart_focus": "v2_orderflow_regime",
        "keywords": ["CVD", "오더플로우", "흡수 캔들", "포켓 피벗", "RVOL"],
    },
    {
        "id": "v2_regime",
        "num": 21,
        "label": "🧭 국면·상대강도",
        "short": "V2 와인스타인 4국면(150MA) · Mansfield RS · CHOP(14)",
        "preset_id": "v2_orderflow",
        "summary": (
            "V2 국면 판별 팩: 스탠 와인스타인 150일선 기반 4국면(Stage 1~4) 분류, 지수 대비 Mansfield 상대강도(RS), "
            "추세장(<38.2)과 횡보장(>61.8)을 분리하는 Choppiness Index(CHOP 14)"
        ),
        "chart_focus": "v2_orderflow_regime",
        "keywords": ["와인스타인 4국면", "150MA", "Mansfield RS", "CHOP 14", "국면 판별"],
    },
    {
        "id": "v2_exhaustion",
        "num": 22,
        "label": "⏳ 소진·파동·TPO",
        "short": "V2 TD Sequential 1~9(TDST) · 시장 프로파일 TPO · 엘더 임펄스",
        "preset_id": "v2_orderflow",
        "summary": (
            "V2 소진·프로파일 팩: 톰 디마크 TD Sequential 1~9 카운트 및 TDST 지지/저항선, "
            "세션 시간·가격 분포(TPO), 엘더 임펄스·파동 소진 국면 탐지"
        ),
        "chart_focus": "v2_orderflow_regime",
        "keywords": ["TD Sequential", "TDST", "TPO", "소진 9카운트", "추세 소진"],
    },
    {
        "id": "v2_dsp",
        "num": 23,
        "label": "🎛️ 칼만·가우시안·DSP",
        "short": "V2 적응형 칼만 필터 · 4-Pole 엘러스 가우시안 · 도미넌트 사이클",
        "preset_id": "v2_orderflow",
        "summary": (
            "V2 디지털 신호처리(DSP) 팩: 1D 적응형 칼만(Kalman) 필터, 4-Pole Ehlers 가우시안 스무딩 필터, "
            "노이즈 저감 추세 기울기 및 이격도 정밀 관측"
        ),
        "chart_focus": "v2_orderflow_regime",
        "keywords": ["칼만 필터", "가우시안 필터", "Ehlers", "DSP", "노이즈 제거"],
    },
    {
        "id": "v2_channel",
        "num": 24,
        "label": "📐 통계회귀·터틀",
        "short": "V2 선형회귀 채널 · 돈치안 터틀 · 변동성 수축 돌파",
        "preset_id": "swing_trend",
        "summary": (
            "V2 통계·터틀 팩: 인과적 선형회귀 채널(±2σ), 돈치안 20/55 터틀 브레이크아웃 및 ATR 트레일링 청산 기준선"
        ),
        "chart_focus": "v2_orderflow_regime",
        "keywords": ["선형회귀 채널", "터틀 트레이딩", "돈치안 채널", "ATR 트레일링"],
    },
    # --- V3 4 AI Engines (v179) ---
    {
        "id": "v3_supertrend_ai",
        "num": 25,
        "label": "🤖 AI·구조·확률 V3 (SuperTrend AI)",
        "short": "V3 K-Means SuperTrend AI · 적응형 AMA · 성과 점수(0~10)",
        "preset_id": "v3_ai",
        "summary": (
            "V3 AI #1: 9개 ATR 배수(1.0~5.0) 슈퍼트렌드의 인과적 성과를 3군집(Worst/Average/Best) K-Means 클러스터링해 "
            "종목별 최적 배수·추세선·적응형 이동평균(AMA)·0~10 성과 점수를 실시간 산출"
        ),
        "chart_focus": "v3_ai_pack",
        "keywords": ["K-Means", "SuperTrend AI", "적응형 AMA", "클러스터링", "V3 AI"],
    },
    {
        "id": "v3_pivot_tl",
        "num": 26,
        "label": "📐 V3 인과 피벗 추세선 돌파",
        "short": "V3 인과적 피벗 추세선(Pivot Trendlines with Breaks)",
        "preset_id": "v3_ai",
        "summary": (
            "V3 AI #2: 확정 스윙 고점·저점(piv+4 확정, 미래참조 0%)을 연결한 동적 하락 저항 추세선 및 상승 지지 추세선과 "
            "종가 돌파/이탈(Break) 신호를 자동 작도"
        ),
        "chart_focus": "v3_ai_pack",
        "keywords": ["피벗 추세선", "추세선 돌파", "Trendlines with Breaks", "비리페인팅"],
    },
    {
        "id": "v3_ssl_hybrid",
        "num": 27,
        "label": "🌊 V3 SSL 하이브리드",
        "short": "V3 SSL Hybrid (HMA60 기준선 · ATR 채널 · 지속 돌파)",
        "preset_id": "v3_ai",
        "summary": (
            "V3 AI #3: HMA60 기준선과 ATR(14)×0.2 중립 밴드·켈트너 채널을 결합해 강세·중립·약세 레짐 전환과 "
            "추세 지속 돌파 구간을 시각화"
        ),
        "chart_focus": "v3_ai_pack",
        "keywords": ["SSL Hybrid", "HMA60", "ATR 채널", "추세 지속", "V3 AI"],
    },
    {
        "id": "v3_breakout_prob",
        "num": 28,
        "label": "🎯 V3 조건부 5단계 돌파 확률",
        "short": "V3 실측 조건부 5단계 돌파 확률 (Empirical Breakout Probability)",
        "preset_id": "v3_ai",
        "summary": (
            "V3 AI #4: 현재 종목의 추세·RSI·거래량 국면과 동일한 과거 구간(j<=i-20, 미래참조 0%)을 스캔해 "
            "+20거래일 내 +5% 돌파 실측 확률(0~100%, Tier 1~5)과 표본 수(N)·중앙값 수익률을 산출"
        ),
        "chart_focus": "v3_ai_pack",
        "keywords": ["돌파 확률", "조건부 확률", "5단계 Tier", "실측 빈도", "V3 AI"],
    },
]

QUICK_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "swing_trend",
        "label": "🌊 스윙 추세 (VCP · SMC · 오토패턴)",
        "engines": ["vcp", "smc_liquidity", "auto_pattern"],
        "use_case": "중기 추세 형성 여부, 변동성 수축 돌파 구조, 시장 구조 전환(BOS/CHoCH)을 함께 점검할 때",
    },
    {
        "id": "confluence",
        "label": "🎯 타점 합류 (자동 피보나치 · 볼륨 S/R · 키레벨 합류존)",
        "engines": ["auto_fibo", "volume_sr", "keylevel"],
        "use_case": "되돌림 구간과 거래량 지지·저항, 다중 피벗 합류 가격대를 정밀하게 대조할 때",
    },
    {
        "id": "mtf",
        "label": "🧩 멀티 타임프레임 (MTF 매트릭스 · MTF 꼬리존)",
        "engines": ["mtf_matrix", "volume_sr"],
        "use_case": "일봉 흐름을 상위 주봉·월봉(또는 60분봉) 추세·다이버전스·꼬리 매물대와 교차 검증할 때",
    },
    {
        "id": "trend_fear",
        "label": "⚡ 추세·공포 포착 (슈퍼트렌드 · 스퀴즈 · Vix Fix)",
        "engines": ["supertrend_squeeze", "timemachine"],
        "use_case": "변동성 압축 후 방향성 확장 구간과 단기 투매 공포 구간을 정량 체크할 때",
    },
    {
        "id": "classic",
        "label": "📚 클래식 풀세트 (일목구름 · 5-EMA · 볼린저 · 스토캐스틱 · ADX)",
        "engines": ["classic_pack"],
        "use_case": "트레이딩뷰 무료 지표 2개 제한 없이 전통 핵심 지표 5종을 한 화면에 동시 조합할 때",
    },
    {
        "id": "avwap",
        "label": "⚓ 섀넌 AVWAP (앵커드VWAP · 20일선 · 5단계타점)",
        "engines": ["avwap"],
        "use_case": "브라이언 섀넌 Higher-Low 리앵커링 지지선·고점 저항 AVWAP·±1σ/±2σ 밴드와 20일선을 대조해 평균 거래 단가 흐름을 점검할 때",
    },
    {
        "id": "tvtop",
        "label": "🏆 트레이딩뷰 Top20 (로렌츠ML · 사이퍼B · 알파트렌드)",
        "engines": ["ml", "cipher", "atrend", "mdiv", "nw"],
        "use_case": "트레이딩뷰 인기 상위 전설 지표(로렌츠 ML·사이퍼B/QQE·10종 다이버전스·알파/헐/샹들리에·커널 밴드)를 미래참조 0%로 동시 조합할 때",
    },
    {
        "id": "v3_ai",
        "label": "🤖 V3 AI·구조·확률 (SuperTrend AI · SSL Hybrid · 돌파확률)",
        "engines": ["v3_supertrend_ai", "v3_pivot_tl", "v3_ssl_hybrid", "v3_breakout_prob"],
        "use_case": "K-Means 최적 배수 SuperTrend AI, 인과 피벗 추세선 돌파, SSL Hybrid, 실측 조건부 5단계 돌파확률을 한 화면에 결합할 때",
    },
    {
        "id": "v2_orderflow",
        "label": "📊 V2 오더플로우·국면 (CVD · 포켓피벗 · 와인스타인 · TD9 · 칼만)",
        "engines": ["v2_orderflow", "v2_regime", "v2_exhaustion", "v2_dsp"],
        "use_case": "누적 오더플로우 CVD·포켓피벗·와인스타인 4국면·CHOP(14)·TD9 소진·칼만/가우시안 필터로 국면과 수급을 정밀 진단할 때",
    },
]

UX_FEATURES: Dict[str, Dict[str, str]] = {
    "quick_preset": {
        "label": "⚡ 퀵 프리셋 드롭다운 (기본 9종 + ⭐ 내 프리셋 최대 8개 저장)",
        "summary": "9종 실전 조합(스윙 추세·타점 합류·멀티 타임프레임·추세·공포·클래식·섀넌 AVWAP·트레이딩뷰 Top20·V3 AI·V2 오더플로우), 🧹 전체 OFF, ⭐ 내 프리셋 최대 8개 저장",
    },
    "consensus_radar": {
        "label": "🧠 컨센서스 (37대 퀀트 엔진 통합 컨센서스 레이더 & S/R 매그넷 래더)",
        "summary": "V1·V2·V3 37대 퀀트 엔진의 추세·구조·모멘텀·가격대 합의 비율과 통합 핵심 지지·저항 매그넷 가격대 순위 요약",
    },
    "backtest_18": {
        "label": "📈 신호 백테스트 (시가갭 우선 체결 · 70/30 OOS · 3-Fold 워크포워드 모의 백테스터)",
        "summary": "3년 캔들 비중첩(10봉)·시가 갭 우선 체결(Open-Gap-First)·70/30 OOS 분할 및 3-Fold 워크포워드 검증, 승률·Profit Factor·MFE/MAE 및 2+엔진 합의 검증",
    },
    "bar_replay": {
        "label": "▶ 바 리플레이 (무료 · 미래참조 0% 키보드 훈련 · 일봉/분봉 비교 차단)",
        "summary": "미래 봉을 가린 상태에서 Space/←/→/B/S/X 키보드로 1봉씩 진행하며 V1·V2·V3·2분할 MTF 반응을 미래참조 0%로 실전 연습하는 무료 바 리플레이",
    },
    "split_mtf": {
        "label": "◫ 2분할 MTF 동기화 & 4·6분할 멀티차트 워치보드 (무료)",
        "summary": "2분할 MTF 독립 지표 풀 + 4·6분할 멀티차트(1+2/2×2/2+3/3×2, 🪙 코인 TOP6 24h WS 공유, 5종 동기화, 6종 캔들 전환, MTF 컨센서스 배지, PNG 저장)",
    },
    "formula_library": {
        "label": "🧪 공식 보조지표 도서관 80종 (?view=formula-vault · 파라미터 튜닝)",
        "summary": "80종 큐레이션 보조지표(캔들색칠·전략신호·10대 캔들패턴·배경음영·오실레이터) 1클릭 적용, ⚙ 파라미터·색상 튜닝 & +5봉 인과 미리보기, ⭐ 즐겨찾기 퀵바",
    },
    "workspace_pro": {
        "label": "🗂️ 워크스페이스 Pro (멀티탭 · 4색 깃발 · 비율 A÷B · 6종 차트 유형 · OLED)",
        "summary": "멀티탭 종목 고정, 4색 깃발·6종 퀵필터, 두 종목 상대비율 비율 캔들(A÷B), 6종 차트 유형(표준·속빈·하이킨아시·라인·영역·베이스라인), 데이터 윈도우·오브젝트 트리, OLED 트루블랙·글로벌 색반전",
    },
    "scorecard_5axis": {
        "label": "🏅 5축 100점 스코어카드(S~D) & 4대 거장(버핏·린치·오닐·막스) 체크리스트",
        "summary": "추세·구조, 모멘텀·AI, 수급·거래량, 변동성·리스크, 밸류·실적 5축 100점 등급과 버핏·린치·오닐·막스 4대 투자 거장 기준 동시 점검",
    },
    "crypto_desk": {
        "label": "🪙 실시간 크립토 차익 데스크 & 업비트 24h WebSocket 차트 (/guide/crypto-desk)",
        "summary": "업비트 원화(KRW-*) 24시간 실시간 WebSocket 움직이는 캔들, 업비트 USDT 기준 김프(90종)·역프 필터, Bybit·Gate·Bitget 8h 정규화 펀딩비 차익(60종), 업비트 호가 단위 1R 계산기",
    },
    "quant_hub_pro": {
        "label": "🌐 글로벌 퀀트 허브 Pro (미국 국채 수익률 곡선 · FOMC/CPI 반응표 · 3-ETF DCA)",
        "summary": "미국 국채 1M~30Y Par Yield Curve(10Y-2Y 장단기 스프레드), 과거 FOMC·미국 CPI 실측 시장 반응표, 3종 ETF 거치+적립 DCA 환율 반영 비교기",
    },
    "osc_modal": {
        "label": "🔍 12대 오실레이터/미니차트 인터랙티브 확대 모달",
        "summary": (
            "최대 1180×500px 확대 — MTF 6패널 + 스퀴즈/VixFix 2패널 + 스토캐스틱/ADX 2패널 + 웨이브·사이퍼B/QQE MOD 2패널 "
            "클릭 또는 🔍 버튼 확대, 마우스 휠 확대/축소, 드래그 스크롤, 실시간 십자선 HUD, ←/→ 패널 전환, [📸 PNG] 1클릭 이미지 저장"
        ),
    },
    "compare_overlay": {
        "label": "📊 1:1 비교 오버레이 & 대결 바",
        "summary": (
            "KOSPI/KOSDAQ/NASDAQ/S&P500/SOX 지수 또는 개별 대장주(삼성전자·SK하이닉스·NVDA 등)를 일봉~분·시봉까지 겹쳐 "
            "상대수익률(RS Alpha), 수익률 동조화 상관계수(r), 시총/PER/PBR을 1:1 대결 바로 비교"
        ),
    },
    "chart_card": {
        "label": "📸 차트 카드",
        "summary": "현재 종목명·코드·현재가·등락률·타임프레임·지표·작도·매집대·5축 등급이 담긴 고해상도 브리핑 카드 1클릭 저장·클립보드 복사",
    },
    "drawing_engine": {
        "label": "✏️ 트레이딩뷰급 전문 수동 작도 엔진",
        "summary": (
            "추세선·수동 앵커드 VWAP(1클릭)·롱/숏 손익비 박스(계산기 전송)·작도 선택/드래그/단건 삭제·"
            "피보나치·간·엘리엇 파동·하모닉 XABCD 등 30종+ 다중 포인트 작도 및 자석 모드·멀티차트 IDB 동기화 지원"
        ),
    },
    "calc_transfer": {
        "label": "🧮 [계산기 전송] 원클릭 연동",
        "summary": (
            "국내주식(증권거래세 0.20%/ETF 0.00%)·미국주식·업비트 원화 코인 호가 단위까지 지원하는 1R 리스크 계산기·3분할 래더·매매 전 4-Check 가드로 1클릭 전송"
        ),
    },
    "workflow_extras": {
        "label": "📌 내 포지션 · 🔔 로컬 가격 알림선 · 📓 일지 저장 · 🔗 링크",
        "summary": "차트 위 평단/TP/SL 드래그 편집, 로컬 가격 알림 관리(업비트 WS 초단위 평가), 트레이더 룸 매매일지 1클릭 저장, 로컬 볼트 v3(43+ 저장소) JSON 백업·복원",
    },
    "guide_drawer": {
        "label": "❓ 37대 지표 해석 가이드 모달 & 퀀트 랩 3단계 컨트롤 패널",
        "summary": "37대 퀀트 엔진 해석 가이드 모달, 하단 오실레이터 드로어 [▲ 접기 / ▼ 펼치기], 기본/넓게/전체 크기 조절 및 개별 × 닫기 지원",
    },
}

ENGINE_BY_ID: Dict[str, Dict[str, Any]] = {e["id"]: e for e in QUANT_LAB_ENGINES}
PRESET_BY_ID: Dict[str, Dict[str, Any]] = {p["id"]: p for p in QUICK_PRESETS}
BASE_TOGGLE_BY_ID: Dict[str, Dict[str, str]] = {b["id"]: b for b in BASE_INDICATOR_TOGGLES}


def get_compact_kb_for_prompt(
    focus_preset_id: str | None = None,
    focus_engine_ids: List[str] | None = None,
) -> Dict[str, Any]:
    """Return a clean, factual subset of the official scanner KB for Gemini prompts."""
    engines = [
        ENGINE_BY_ID[eid]
        for eid in (focus_engine_ids or [])
        if eid in ENGINE_BY_ID
    ]
    preset = PRESET_BY_ID.get(focus_preset_id or "") if focus_preset_id else None
    return {
        "scanner_name": SCANNER_NAME,
        "scanner_url": SCANNER_URL,
        "engine_count": len(QUANT_LAB_ENGINES),
        "preset_count": len(QUICK_PRESETS),
        "infrastructure": INFRASTRUCTURE_SPEC,
        "recommended_preset": preset,
        "focus_engines": engines if engines else QUANT_LAB_ENGINES,
        "quick_presets": [p["label"] for p in QUICK_PRESETS] + ["🧹 전체 OFF", "⭐ 내 프리셋 저장(최대 8개)"],
        "workflow_tools": {
            "consensus_radar": UX_FEATURES["consensus_radar"],
            "backtest_18": UX_FEATURES["backtest_18"],
            "bar_replay": UX_FEATURES["bar_replay"],
            "split_mtf": UX_FEATURES["split_mtf"],
            "formula_library": UX_FEATURES["formula_library"],
            "workspace_pro": UX_FEATURES["workspace_pro"],
            "scorecard_5axis": UX_FEATURES["scorecard_5axis"],
            "crypto_desk": UX_FEATURES["crypto_desk"],
            "quant_hub_pro": UX_FEATURES["quant_hub_pro"],
            "chart_card": UX_FEATURES["chart_card"],
            "timemachine": ENGINE_BY_ID["timemachine"],
            "calc_transfer": UX_FEATURES["calc_transfer"],
            "compare_overlay": UX_FEATURES["compare_overlay"],
            "osc_modal": UX_FEATURES["osc_modal"],
            "drawing_engine": UX_FEATURES["drawing_engine"],
            "workflow_extras": UX_FEATURES["workflow_extras"],
        },
        "base_toggles": [b["label"] for b in BASE_INDICATOR_TOGGLES],
        "strategy_chips": STRATEGY_FILTER_CHIPS,
    }
