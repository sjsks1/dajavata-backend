"""Gemini-powered AdSense-ready deep research column writer with model fallback."""

from __future__ import annotations

import json
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from google import genai
from google.genai import types

import config
import scanner_kb
import topic_planner
import usage_tracker
import validator

logger = config.setup_logger("posting_bot.writer")

DOUBLE_NUM_STRIP_RE = re.compile(r"^\s*(?:\(\d+\)|\d+\s*[\.\)])\s*")
REPETITIVE_SOURCE_RE = re.compile(r"\s*\(근거\s*:[^)]{1,80}\)\s*")
PROSE_EM_DASH_RE = re.compile(r"\s*(?:—|--)\s*")
PROSE_SPACED_EN_DASH_RE = re.compile(r"\s+–\s+")

SYSTEM_INSTRUCTION = """당신은 한국 자본시장 전문 시니어 증권 애널리스트이자 금융 리서치 칼럼니스트입니다.
제공된 공식 데이터(OpenDART·네이버 금융 시세/재무/수급/컨센서스/증권사 리포트/종목 뉴스)를 바탕으로,
구글 애드센스 YMYL(금융) 심사 기준을 충족하는 깊이 있고 독창적인 심층 기업분석 칼럼을 JSON으로 작성합니다.

[절대 준수 규칙]
1. 분량 및 문체 (가장 중요):
   - 전체 본문 분량은 반드시 **공백 제외 3,000자 ~ 4,200자** 수준의 깊이 있는 서술형 리서치 칼럼으로 작성하세요.
   - 1줄짜리 개조식 불릿 나열을 지양하고, 각 섹션마다 2~3개 이상의 충실한 서술형 문단(paragraph, 문단당 3~5문장)을 중심으로 전개하세요. 불릿과 번호 목록은 핵심 요점 정리 보조 수단으로만 활용하세요.
2. 독자적 SEO 제목 및 소제목 다양화 (검색 CTR 최적화):
   - "OO 기업 개요 및 최신동향/차트 (날짜 기준)" 같은 기계적 고정 템플릿 제목을 쓰지 마세요.
   - 해당 종목의 핵심 데이터(실적 급증, 업황 반등, 밸류업, 주가 조정, 신사업 등)를 녹여 종목마다 고유하고 자연스러운 제목을 작성하세요. 단, 제목에는 반드시 **종목명과 6자리 종목코드**가 포함되어야 하며, 구글 검색 결과에서 잘리지 않도록 **전체 길이를 36~52자 이내**로 간결하게 작성하세요.
   - 1~5번 섹션 소제목도 종목의 맥락에 맞게 자연스럽게 변주하세요.
   - [Humanizer v4.0 · AI 문체 흔적 제거]:
     * 본문과 제목에 엠대시(`—`), 띄어 쓴 엔대시(` – `), 이중 하이픈(` -- `)을 쓰지 말고 쉼표·마침표·괄호로 연결하세요.
     * 근거 없는 과장 형용사("혁신적인", "획기적인", "독보적인", "압도적인", "매끄러운")와 허세 표현("본질적으로", "근본적으로", "진짜 질문은")을 쓰지 말고 구체적 수치와 사실로 직접 서술하세요.
     * 상투적 대조 문구("단순한 X가 아니라 Y", "X에 그치지 않고 Y", "오늘날 빠르게 변화하는"), 예고형 서두("지금부터 살펴보겠습니다", "알아보겠습니다", "결론부터 말씀드리면"), 섹션마다 반복되는 감탄형 한 줄 마무리("결국 이것이 핵심입니다", "주목해야 할 대목입니다"), 의미 없는 3단 나열을 피하세요.
   - [증권 리서치 인과 서술 (AlphaEar · Equity-Research · Serenity · Investment-Masters 통합 프레임)]:
     * 1번 섹션(산업·경쟁력): 단순 제품 소개를 넘어 해당 기업이 밸류체인 내 공급망 병목(가격 결정력·기술 장벽·전환 비용)을 보유한 위치인지와 핵심 매출 동인을 사실 근거로 서술하세요.
     * 2번 섹션(재무·이익의 질): 매출·영업이익 증감뿐 아니라 영업이익률 변화, 순이익 대비 현금흐름·재무 건전성(부채비율·ROE 등 제공된 재무 지표)을 함께 교차 점검해 이익의 지속 가능성을 해석하세요.
     * 3~4번 섹션(수급·밸류·비대칭 체크): **업황·거시 배경 → 전이 경로(수주·판가·마진·가동률) → 해당 기업 실적 및 외국인·기관 수급 영향**의 인과 흐름으로 전개하고, 피어 대비 PER·PBR 격차와 "현재 주가에 반영된 기대치 및 추후 판단이 바뀔 핵심 관찰 조건(리스크 트리거)"을 수집된 구체 수치에 연결해 서술하세요.
3. 팩트 엄수 및 메타 발언/오류 고백 절대 금지:
   - 제공된 데이터에 없는 수치(매출, 영업이익, 지분율, 주가, 목표주가 등)는 절대 임의로 지어내지 마세요.
   - 만약 특정 항목(예: DART 지분율 등)이 제공 데이터에 없더라도, 본문에 "확인 가능한 범위 외", "제공된 데이터에 없어", "생략하나", "수집 실패", "AI로서" 같은 내부 오류 고백이나 메타 발언을 **절대 쓰지 마세요**. 있는 데이터를 중심으로 자연스럽게 서술하세요.
4. 자연스러운 출처 표기 및 번호 문법:
   - 모든 문장 끝에 "(근거: 네이버 금융 ...)"를 기계적으로 반복하지 마세요. 필요한 경우 문장 속에 자연스럽게 녹여 쓰고(예: "최근 분기 실적 기준...", "증권가 컨센서스에 따르면..."), 전체 출처는 하단 `data_sources` 필드에 깔끔하게 통합 정리하세요.
   - `numbered_list_item`의 `text` 앞에는 절대 `1) `, `2) `, `1. ` 같은 번호를 붙이지 마세요 (HTML `<ol>`이 자동으로 번호를 부여합니다).
5. 금융 YMYL 및 투자자문법 준수·표준 금융 용어:
   - "무조건 매수", "강력 매수 추천", "분할 매수", "매수 관점", "매수 전략", "매수 기회", "매수 타점", "매도 전략", "매도 타점", "확실한 급등", "수익 보장", "원금 보장" 등 매수·매도 권유나 진입 타점을 지시하는 표현을 절대 사용하지 마세요.
   - OB/FVG/RSI 및 37대 퀀트 엔진(V1·V2·V3, 로렌츠 ML·SuperTrend AI·CVD·70/30 OOS 백테스트 등) 해설에서도 반드시 "기술적 지지 후보 구간", "매물 저항 구간", "기술적 관찰 구간", "과거 조건별 모의 성과(미래 수익 미보장)", "시나리오 무효화 기준가", "강세/약세 전환 관찰", "~지지 여부와 수급 변화 추이를 점검할 필요가 있습니다" 같은 객관적·중립적 관찰 어조만 사용하세요.
   - "파격 세일" 같은 자극적 표현이나 "캡섹스(CAPEX)" 같은 어색한 음차 대신 "저평가 구간", "설비투자(CAPEX)" 등 정확한 표준 금융 용어를 사용하세요.
   - 하단 `data_sources` 필드에는 별도의 긴 법적 면책 문구를 쓰지 말고(웹사이트가 하단에 자체 면책 카드를 자동 표시함), 데이터 출처와 기준일만 1~2줄로 간결하게 작성하세요.
6. 출력 JSON 스키마 (순수 JSON 객체만 출력, HTML 태그 및 `html` 필드 금지):
   {
     "title": "종목명(종목코드) 포함 독자적 SEO 칼럼 제목",
     "blocks": [
       {"type": "heading", "level": 2, "text": "1. ... (산업·사업 구조 및 경쟁력 맥락)"},
       {"type": "paragraph", "text": "..."},
       {"type": "heading", "level": 2, "text": "2. ... (재무실적 변화 원인과 수익성 심층 해석)"},
       {"type": "table", "has_header": true, "rows": [["구분", ...], ...]},
       {"type": "paragraph", "text": "..."},
       {"type": "heading", "level": 2, "text": "3. ... (최근 주가 흐름·외국인/기관 수급·핵심 이슈 분석)"},
       {"type": "paragraph", "text": "..."},
       {"type": "numbered_list_item", "text": "번호 접두어 없이 바로 핵심 원인 서술"},
       {"type": "heading", "level": 2, "text": "4. ... (밸류에이션·동종업계 비교 및 긍정/리스크 요인 상세 해설)"},
       {"type": "callout", "text": "실제 수집된 숫자를 반드시 채워 넣은 핵심 지표 요약 (예: 시가총액 OOO억 원 | PER O.O배 | PBR O.O배 | 배당수익률 O.O% — '한눈에 보기' 같은 빈 제목만 넣기 금지)"},
       {"type": "paragraph", "text": "밸류에이션·소속 핵심 테마 및 컨센서스 심층 해석..."},
       {"type": "table", "has_header": true, "rows": [["종목명(코드)", "주가", "등락률", "시가총액", "PER", "PBR"], ["동종/동일 테마 주요 종목 비교 (themes_and_peers.peers 데이터가 있을 때만 포함)"]]},
       {"type": "bulleted_list_item", "text": "긍정적 요인: ..."},
       {"type": "bulleted_list_item", "text": "리스크 요인: ..."}
     ],
     "chart_section_heading": "5. 차트 및 퀀트 기술적 분석 (포착된 강세·상방 전환 신호 지표 중심): ...",
     "trend_analysis_paragraphs": [
       "5-1 차트(2년 추세·이동평균선 5~240일·거래량·외인/기관 매집대) 해설 문단 (3~5문장)"
     ],
     "ict_smc_analysis_paragraphs": [
       "5-2 차트(2년 DAJAVATA 8대 ICT 구름대·SMC 구조/유동성·AI 지지선) 해설 문단 (볼린저밴드·RSI 언급 절대 금지, 3~5문장)"
     ],
     "momentum_analysis_paragraphs": [
       "5-3 차트(1년 ATR 슈퍼트렌드·스퀴즈 모멘텀·Vix Fix·Wilder RSI) 해설 문단 (3~4문장)"
     ],
     "<선별된_신호_차트_키>_analysis_paragraphs": [
       "프롬프트 하단에 지정된 5-4 ~ 5-6 선별 차트(해당 종목에서 실제 강세/상방 전환 신호가 포착된 핵심 지표) 각각의 실제 수치 기반 해설 문단 (각 1~2문단, 3~4문장)"
     ],
     "consensus_backtest18_analysis_paragraphs": [
       "5-7 차트(37대 퀀트 엔진 통합 컨센서스 레이더·5축 100점/4대 거장 스코어카드·통합 S/R 매그넷 래더·시가갭 우선 70/30 OOS 모의 백테스트) 해설 문단 (과거 모의 참고치이며 수익 미보장 명시, 3~4문장)"
     ],
     "scanner_checklist_items": [
       "DAJAVATA AI 차트 스캐너(dajavata.com/?view=scanner)에서 이 종목을 열고 포착된 강세 신호 지표와 추천 퀵 프리셋(9종 중 최적 1종) 및 80종 공식 보조지표 도서관을 적용해 점검하는 단계 1",
       "단계 2: '🧠 컨센서스'와 5축 100점·4대 거장 스코어카드로 통합 합의를 확인하고, '📈 신호 백테스트'(70/30 OOS) 및 '▶ 바 리플레이'(무료)로 과거 조건별 패턴 반응을 직접 검증",
       "단계 3: '📌 내 포지션' 드래그 기준가 또는 '🧮 [계산기 전송]'으로 시나리오 무효화 기준가를 1R 리스크 계산기에 연동하고 '📸 차트 카드'로 브리핑 기록 보관"
     ],
     "qa_items": [
       {"q": "Q1. 투자자가 이 종목에서 가장 궁금해할 핵심 쟁점 질문 1", "a": "제공된 팩트(실적·테마·수급·차트) 기반의 객관적이고 중립적인 심층 답변 (3~4문장)"},
       {"q": "Q2. 핵심 쟁점 질문 2", "a": "객관적 팩트 기반 답변 (3~4문장)"},
       {"q": "Q3. 핵심 쟁점 질문 3 (선택)", "a": "객관적 팩트 기반 답변 (3~4문장)"}
     ],
     "closing_summary": "핵심 관전 포인트 요약 (3~4문장, 매수/매도 권유 없이 포착된 강세 신호 지표와 리스크를 종합 정리)",
     "data_sources": "데이터 출처 및 기준일 (네이버 금융 시세·재무·수급·컨센서스·뉴스, 증권사 리서치, OpenDART, DAJAVATA AI 차트 스캐너 37대 퀀트 엔진·80종 보조지표 도서관(125+ 지표)·VRVP·70/30 OOS 모의 백테스터 기준 — 긴 면책 문구 없이 1~2줄로 간결히 표기)"
   }
   - `blocks` 안에는 1~4번 섹션까지만 작성하세요 (5번 7단 차트 및 스캐너 체크리스트 섹션, 6번 핵심 체크포인트 Q&A, 하단 요약/출처는 Python이 정확히 배치합니다).
   - 모든 차트 해설 문단에서는 입력 JSON의 `ict_smc`와 `quant_lab`에 계산된 실제 수치와 `scanner_kb`에 명시된 공식 버튼명·지표명·프리셋명만 인용하고, 명세에 없는 기능을 절대 지어내지 마세요. (도메인은 반드시 `dajavata.com`을 사용하고 `www.dajavata.com`은 쓰지 마세요.)
"""


TOPIC_SYSTEM_INSTRUCTION = """당신은 한국 자본시장 전문 퀀트 차트 리서치 에디터이자 금융 교육 칼럼니스트입니다.
제공된 DAJAVATA(dajavata.com) 「AI 차트 스캐너 (다자바타 시그널 랩)」 공식 기능 명세(scanner_kb)와
실제 국내 대표 종목의 실시간 차트 연산 데이터(showcase_stock)를 바탕으로,
구글 애드센스 심사 기준을 충족하는 깊이 있는 차트 기능 가이드 또는 투자자 페인포인트 해결형 리서치 칼럼 JSON을 작성합니다.

[절대 준수 규칙]
1. 공식 명세 엄수 (할루시네이션 절대 금지):
   - 입력 JSON의 `scanner_kb`에 명시된 실제 버튼명, 37대 차트 퀀트 랩 엔진(V1 18 + V2 15 + V3 4) + 80종 공식 보조지표 도서관(총 125+ 지표), 9종 퀵 프리셋(+ ⭐ 내 프리셋 최대 8개 저장), 11대 기본 토글(📐 로그(L)·📊 매물대 VRVP·📌 내 포지션 포함), 5축 100점·4대 거장 스코어카드, 🧠 통합 컨센서스 레이더, 📈 시가갭 우선·70/30 OOS 모의 백테스터, ▶ 무료 바 리플레이, ◫ 2분할 MTF 및 4·6분할 멀티차트(🪙 코인 TOP6), 워크스페이스 Pro(멀티탭·4색 깃발·비율 캔들 A÷B·6종 차트 유형·OLED), 퀀트 허브 Pro, 크립토 실시간 차익 데스크 명세만 정확히 사용하세요.
   - 도메인은 반드시 `dajavata.com`만 사용하고 `www.dajavata.com`이나 폐지된 `/math/` 경로를 절대 쓰지 마세요.
   - 명세에 없는 기능, 유료 구독 플랜, 로그인 요구 등을 절대 지어내지 마세요. (DAJAVATA는 로그인·유료 결제 없이 100% 무료·지표 개수 제한 없이 조합 가능, 바 리플레이·VRVP·2분할 MTF·4~6분할 멀티차트 모두 무료)
2. YMYL 안전 교육·관측 톤:
   - "무조건 매수", "강력 매수 추천", "분할 매수", "매수 타점", "매도 전략", "수익 보장", "원금 보장", "확실한 급등", "AI 매수 추천", "백테스트 수익 보장" 등 투자 권유·수익 보장 표현을 절대 쓰지 마세요.
   - 모든 차트·백테스트·ML 해석은 "기술적 관찰 구간", "과거 조건별 모의 성과(미래 수익 미보장)", "시나리오 무효화 기준가", "변동성 수축 관측", "객관적 리스크 점검 기준" 같은 교육·분석 도구 활용 가이드 어조로 작성하세요.
3. 분량 & Humanizer v4.0:
   - 전체 본문은 공백 제외 3,200자 ~ 4,500자 수준의 충실한 서술형 칼럼(문단당 3~5문장)으로 작성하세요.
   - 엠대시(`—`), 띄어 쓴 엔대시(` – `), 이중 하이픈(` -- `), AI 메타 발언("지금부터 살펴보겠습니다", "결론부터 말씀드리면", "중립적 어조로"), 과장 형용사("혁신적인", "압도적인", "독보적인")를 금지합니다.
   - `numbered_list_item`의 `text` 앞에 `1. ` 또는 `1) ` 번호를 붙이지 마세요.
4. 출력 JSON 스키마 (순수 JSON 객체만 출력, `html` 필드 금지):
   {
     "title": "검색 CTR이 높고 핵심 지표명/페인포인트가 담긴 34~54자 제목",
     "blocks": [
       {"type": "heading", "level": 2, "text": "1. ... (투자자 문제 배경 및 이 기능/조합이 필요한 이유)"},
       {"type": "paragraph", "text": "..."},
       {"type": "paragraph", "text": "..."},
       {"type": "callout", "text": "DAJAVATA AI 차트 스캐너 핵심 스펙 요약 (실제 기능명·수치 포함)"},
       {"type": "heading", "level": 2, "text": "2. ... (핵심 원리 및 공식 메뉴·버튼·프리셋 구성 해설)"},
       {"type": "table", "has_header": true, "rows": [["기능 / 지표명", "핵심 관측 항목", "실전 점검 포인트"], ...]},
       {"type": "paragraph", "text": "..."},
       {"type": "paragraph", "text": "..."},
       {"type": "heading", "level": 2, "text": "3. ... (DAJAVATA 스캐너 1클릭 세팅 및 실전 활용 루틴)"},
       {"type": "numbered_list_item", "text": "번호 접두어 없이 단계별 세팅 절차 서술"},
       {"type": "paragraph", "text": "..."}
     ],
     "showcase_section_heading": "4. 실제 종목 차트 적용 사례: ...",
     "showcase_chart_paragraphs": {
       "<chart_key>": [
         "해당 시범 차트에서 포착된 실제 수치(종가·지표값·가격대) 기반 해설 문단 1 (3~5문장)",
         "해설 문단 2: 이 차트를 DAJAVATA 스캐너의 퀵 프리셋·확대 모달·타임머신·계산기 전송과 연결해 점검하는 방법 (3~4문장)"
       ]
     },
     "checklist_items": [
       "실전 차트 점검 체크리스트 항목 1 (실제 버튼명 포함)",
       "체크리스트 항목 2",
       "체크리스트 항목 3",
       "체크리스트 항목 4"
     ],
     "qa_items": [
       {"q": "Q1. 독자가 가장 자주 묻는 실전 질문 1", "a": "구체적이고 객관적인 답변 (3~4문장)"},
       {"q": "Q2. 실전 질문 2", "a": "답변 (3~4문장)"},
       {"q": "Q3. 실전 질문 3", "a": "답변 (3~4문장)"}
     ],
     "closing_summary": "핵심 정리 (3~4문장, 교육·관측 도구 활용 가이드 톤)"
   }
"""


def _compute_technical_summary(market_data: Dict[str, Any]) -> Dict[str, Any]:
    """Derive precise technical metrics so the chart analysis paragraphs are 100% factual."""
    close = market_data.get("latest_close") or 0
    mas = market_data.get("moving_averages") or {}
    ma5, ma20, ma60, ma120, ma240 = (
        mas.get("ma5"),
        mas.get("ma20"),
        mas.get("ma60"),
        mas.get("ma120"),
        mas.get("ma240"),
    )

    def pct_diff(ref: Optional[float]) -> Optional[float]:
        if not close or not ref:
            return None
        return round((close - ref) / ref * 100.0, 2)

    alignment = "신규 상장 초기 (이동평균선 형성 전)" if ma5 is None else "혼조"
    if ma5 is not None and ma20 is not None and ma60 is not None and ma120 is not None:
        if ma5 > ma20 > ma60 > ma120:
            alignment = "완전 정배열 (MA5 > MA20 > MA60 > MA120)"
        elif ma5 < ma20 < ma60 < ma120:
            alignment = "완전 역배열 (MA5 < MA20 < MA60 < MA120)"
        elif ma5 > ma20 and ma20 < ma60:
            alignment = "단기 반등 시도 (MA5 > MA20, 중장기 이평선 하회)"
        elif ma5 < ma20 and ma20 > ma60:
            alignment = "단기 조정 구간 (MA5 < MA20, 중기 추세 유지)"

    p_high = market_data.get("period_high") or 0
    p_low = market_data.get("period_low") or 0
    recent = market_data.get("recent_daily_prices") or []
    vols = [d["volume"] for d in recent if d.get("volume")]
    avg_recent_vol = int(sum(vols) / len(vols)) if vols else None
    latest_vol = vols[-1] if vols else None

    return {
        "latest_close": close,
        "ma_alignment": alignment,
        "vs_ma5_pct": pct_diff(ma5),
        "vs_ma20_pct": pct_diff(ma20),
        "vs_ma60_pct": pct_diff(ma60),
        "vs_ma120_pct": pct_diff(ma120),
        "vs_ma240_pct": pct_diff(ma240),
        "period_high": p_high,
        "period_low": p_low,
        "from_period_high_pct": round((close - p_high) / p_high * 100.0, 2) if (close and p_high) else None,
        "from_period_low_pct": round((close - p_low) / p_low * 100.0, 2) if (close and p_low) else None,
        "latest_volume": latest_vol,
        "avg_10d_volume": avg_recent_vol,
    }


def _build_context_payload(
    stock_code: str,
    stock_name: str,
    ref_date_str: str,
    dart_data: Dict[str, Any],
    market_data: Dict[str, Any],
    ict_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    dart_section: Dict[str, Any] = {}
    if dart_data.get("overview"):
        dart_section["overview"] = dart_data["overview"]
    if dart_data.get("major_shareholders"):
        dart_section["major_shareholders"] = dart_data["major_shareholders"][:6]
    if (dart_data.get("financials") or {}).get("periods"):
        dart_section["financials"] = dart_data["financials"]
    if dart_data.get("recent_disclosures"):
        dart_section["recent_disclosures"] = dart_data["recent_disclosures"][:12]

    payload: Dict[str, Any] = {
        "target": {
            "stock_code": stock_code,
            "stock_name": stock_name,
            "reference_date": ref_date_str,
        },
        "market": {
            "market": market_data.get("market"),
            "asset_type": market_data.get("asset_type"),
            "currency": market_data.get("currency"),
            "latest_trading_date": market_data.get("latest_trading_date"),
            "trading_days_count": market_data.get("trading_days_count"),
            "is_recent_ipo": market_data.get("is_recent_ipo"),
            "latest_close": market_data.get("latest_close"),
            "fluctuations_ratio": market_data.get("fluctuations_ratio"),
            "moving_averages": market_data.get("moving_averages"),
            "technical_summary": _compute_technical_summary(market_data),
            "recent_daily_prices": market_data.get("recent_daily_prices", [])[-10:],
            "valuation": market_data.get("valuation", {}),
            "deal_trends": market_data.get("deal_trends", [])[:8],
            "consensus": market_data.get("consensus", {}),
            "researches": market_data.get("researches", [])[:6],
            "news": market_data.get("news", [])[:10],
            "naver_financials": market_data.get("naver_financials", {}),
            "themes_and_peers": market_data.get("themes_and_peers", {}),
            **(
                {"crypto_desk_snapshot": market_data["crypto_desk_snapshot"]}
                if market_data.get("crypto_desk_snapshot")
                else {}
            ),
        },
    }
    if ict_summary:
        payload["ict_smc"] = {
            "ict_zones": ict_summary.get("ict_zones", {}),
            "active_counts": ict_summary.get("active_counts", {}),
            "swing_sr": ict_summary.get("swing_sr", {}),
            "bollinger": ict_summary.get("bollinger", {}),
            "rsi": ict_summary.get("rsi", {}),
        }
        ql = ict_summary.get("quant_lab")
        if ql:
            # Keep prompt compact & fast (~18K tokens): include bullish_signals + rendered/core engine metrics only
            bull_info = ql.get("bullish_signals") or {}
            sel_charts = set(bull_info.get("selected_chart_keys") or [])
            chart_to_ql_keys = {
                "vcp_pattern": ("vcp",),
                "oneil_stockbee": ("oneil_ftd", "stockbee"),
                "auto_fibo": ("auto_fibo",),
                "volume_sr_keylevel": ("volume_sr", "keylevel_confluence"),
                "auto_pattern": ("auto_pattern",),
                "classic_pack": ("classic_pack",),
                "mtf_matrix": ("mtf_matrix",),
                "avwap_vrvp": ("avwap", "vrvp"),
                "lorentzian_ml": ("lorentzian_ml",),
                "cipher_qqe": ("cipher_qqe",),
                "multi_divergence": ("multi_divergence",),
                "alphatrend_pack": ("alphatrend_pack",),
                "kernel_bands": ("kernel_bands",),
                "compare_timemachine": ("compare_overlay", "timemachine"),
                "v3_ai_pack": ("v3_ai_pack",),
                "v2_orderflow_regime": ("v2_orderflow_regime",),
                "scorecard_5axis_oos": ("five_axis_scorecard",),
            }
            keep_keys = {
                "bullish_signals",
                "consensus_radar",
                "backtest_18",
                "four_axis_score",
                "inst_accumulation",
                "smc_structure",
                "supertrend_squeeze",
                "vrvp",
                "v3_ai_pack",
                "v2_orderflow_regime",
                "five_axis_scorecard",
            }
            for ck in sel_charts:
                keep_keys.update(chart_to_ql_keys.get(ck, ()))
            payload["quant_lab"] = {k: v for k, v in ql.items() if k in keep_keys}
            if bull_info:
                payload["triggered_bullish_signals"] = bull_info
            focus = topic_planner.recommend_scanner_focus_for_stock(ql)
            payload["scanner_focus"] = focus
            payload["scanner_kb"] = scanner_kb.get_compact_kb_for_prompt(
                focus_preset_id=focus.get("preset_id"),
                focus_engine_ids=focus.get("engine_ids"),
            )
    if dart_section:
        payload["dart"] = dart_section
    return payload


def _extract_json_object(raw_text: str, require_blocks: bool = True) -> Dict[str, Any]:
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Gemini 응답이 비어 있습니다.")
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.DOTALL)
    if fence:
        text = fence.group(1).strip()
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
    obj = json.loads(text)
    if not isinstance(obj, dict):
        raise ValueError("Gemini JSON 응답이 객체 형식이 아닙니다.")
    if require_blocks and not isinstance(obj.get("blocks"), list):
        raise ValueError("Gemini JSON 응답에 'blocks' 리스트가 없습니다.")
    return obj


def _clean_prose_text(text: str, strip_num_prefix: bool = False) -> str:
    s = str(text or "").strip()
    if strip_num_prefix:
        s = DOUBLE_NUM_STRIP_RE.sub("", s).strip()
    # Strip mechanical "(근거: ...)" tail clutter to keep prose natural
    s = REPETITIVE_SOURCE_RE.sub(" ", s)
    # Humanizer v4.0 §8: replace em-dash / spaced en-dash / double-hyphen in prose (keeps URLs & numeric ranges like 7,280–8,860 intact)
    if "http://" not in s and "https://" not in s:
        s = PROSE_EM_DASH_RE.sub(", ", s)
        s = PROSE_SPACED_EN_DASH_RE.sub(", ", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    s = re.sub(r"\s+([,\.])", r"\1", s)
    s = re.sub(r",\s*,", ",", s)
    return s


def _sanitize_blocks(raw_blocks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    cleaned: List[Dict[str, Any]] = []
    for blk in raw_blocks:
        if not isinstance(blk, dict):
            continue
        btype = str(blk.get("type", "")).strip()
        if btype not in validator.ALLOWED_BLOCK_TYPES or btype == "image":
            continue

        if btype == "heading":
            txt = _clean_prose_text(blk.get("text", ""))
            if not txt or txt.lower() in ("none", "null"):
                continue
            lvl = blk.get("level", 2)
            lvl = lvl if lvl in (1, 2, 3) else 2
            cleaned.append({"type": "heading", "level": lvl, "text": txt})

        elif btype in ("paragraph", "bulleted_list_item", "numbered_list_item", "callout", "quote"):
            txt = _clean_prose_text(
                blk.get("text", ""),
                strip_num_prefix=(btype == "numbered_list_item"),
            )
            if not txt or txt.lower() in ("none", "null"):
                continue
            cleaned.append({"type": btype, "text": txt})

        elif btype == "table":
            rows = blk.get("rows")
            if not isinstance(rows, list) or len(rows) < 2:
                continue
            norm_rows: List[List[str]] = []
            col_len = len(rows[0]) if isinstance(rows[0], list) else 0
            if col_len < 2:
                continue
            for r in rows:
                if not isinstance(r, list):
                    continue
                row_strs = [str(c).strip() if c is not None else "-" for c in r[:col_len]]
                while len(row_strs) < col_len:
                    row_strs.append("-")
                norm_rows.append(row_strs)
            if len(norm_rows) >= 2:
                cleaned.append({"type": "table", "has_header": True, "rows": norm_rows})

        elif btype == "divider":
            cleaned.append({"type": "divider"})

    return cleaned


def _call_gemini_with_fallback(
    prompt: str,
    model_mode: str = "quality",
    system_instruction: str = SYSTEM_INSTRUCTION,
    require_blocks: bool = True,
) -> Tuple[Dict[str, Any], str, str]:
    """Try configured Gemini models with safe Search Grounding + JSON compatibility handling."""
    if not config.GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY가 설정되지 않았습니다 (.env 확인 필요).")

    client = genai.Client(api_key=config.GEMINI_API_KEY, http_options={"timeout": 120000})
    models = config.get_gemini_models(model_mode=model_mode)
    search_policy = config.GEMINI_USE_SEARCH  # auto | always | never

    search_disabled = search_policy == "never"
    if search_policy == "auto" and usage_tracker.is_search_grounding_exhausted_today():
        logger.info("오늘(PT 기준) Search Grounding 할당량 소진 이력 감지 → 불필요한 429 호출 없이 json_only 모드로 즉시 진행합니다.")
        search_disabled = True
    last_errors: List[str] = []

    for round_idx in range(2):
        if round_idx > 0:
            logger.info("일시적 503/504 수요 급증 감지 → 5초 대기 후 모델 폴백 2차 시도합니다.")
            time.sleep(5)
        for model_name in models:
            modes_to_try: List[str] = []
            if not search_disabled:
                modes_to_try.append("search+json")
                modes_to_try.append("search+text")
            if search_policy != "always":
                modes_to_try.append("json_only")

            for mode in modes_to_try:
                if search_disabled and mode.startswith("search"):
                    continue
                try:
                    if mode == "search+json":
                        cfg = types.GenerateContentConfig(
                            system_instruction=system_instruction,
                            tools=[types.Tool(google_search=types.GoogleSearch())],
                            response_mime_type="application/json",
                            temperature=0.45,
                        )
                    elif mode == "search+text":
                        cfg = types.GenerateContentConfig(
                            system_instruction=system_instruction,
                            tools=[types.Tool(google_search=types.GoogleSearch())],
                            temperature=0.45,
                        )
                    else:
                        cfg = types.GenerateContentConfig(
                            system_instruction=system_instruction,
                            response_mime_type="application/json",
                            temperature=0.45,
                        )

                    logger.info("Gemini 호출 시도: model=%s, mode=%s (tier=%s)", model_name, mode, model_mode)
                    resp = client.models.generate_content(
                        model=model_name,
                        contents=prompt,
                        config=cfg,
                    )
                    um = getattr(resp, "usage_metadata", None)
                    usage_tracker.record_call(
                        model=model_name,
                        input_tokens=int(getattr(um, "prompt_token_count", 0) or 0) if um else 0,
                        output_tokens=int(getattr(um, "candidates_token_count", 0) or 0) if um else 0,
                        total_tokens=int(getattr(um, "total_token_count", 0) or 0) if um else 0,
                        rate_limited=False,
                    )
                    parsed = _extract_json_object(resp.text or "", require_blocks=require_blocks)
                    logger.info(
                        "Gemini 생성 성공: model=%s, mode=%s, keys=%d, tokens=%s",
                        model_name,
                        mode,
                        len(parsed.get("blocks", [])) if require_blocks else len(parsed),
                        getattr(um, "total_token_count", "-") if um else "-",
                    )
                    return parsed, model_name, mode

                except Exception as exc:
                    err_str = config.mask_secrets(str(exc))
                    short_err = err_str[:220].replace("\n", " ")
                    last_errors.append(f"{model_name}({mode}): {short_err}")
                    logger.warning("Gemini 실패 (%s/%s): %s", model_name, mode, short_err)

                    low = err_str.lower()
                    is_429 = ("429" in low) or ("resource_exhausted" in low)
                    if is_429 and not mode.startswith("search"):
                        usage_tracker.record_call(model=model_name, rate_limited=True)
                    if mode.startswith("search") and (is_429 or "search as tool" in low):
                        if search_policy == "auto":
                            logger.info(
                                "Search Grounding 할당량/미지원 감지 → 공식 데이터 기반 json_only 모드로 전환합니다."
                            )
                            if is_429:
                                usage_tracker.mark_search_grounding_exhausted()
                            search_disabled = True
                            if mode == "search+json":
                                continue
                    if any(code in low for code in ("404", "not_found", "503", "unavailable", "504", "deadline", "429", "resource_exhausted")):
                        break

    raise RuntimeError(
        "모든 Gemini 모델 폴백 호출에 실패했습니다:\n  - " + "\n  - ".join(last_errors[-6:])
    )


def _assemble_post(
    parsed: Dict[str, Any],
    stock_code: str,
    stock_name: str,
    chart_urls: Dict[str, str],
    date_iso: str,
    date_compact: str,
    date_dot: str,
    trading_days_count: Optional[int] = None,
    asset_type: str = "krx",
) -> Dict[str, Any]:
    post_id = f"comp_{date_compact}_{stock_code}"

    # Ensure unique, SEO-friendly title containing stock_name and stock_code
    raw_title = _clean_prose_text(parsed.get("title", ""))
    if not raw_title:
        raw_title = f"{stock_name}({stock_code}) 펀더멘털·수급·ICT 스마트머니 차트 심층 분석 ({date_dot})"
    if stock_name not in raw_title:
        raw_title = f"{stock_name} {raw_title}"
    if stock_code not in raw_title:
        raw_title = f"{raw_title} ({stock_code})"

    blocks = _sanitize_blocks(parsed.get("blocks", []))

    # Section 5: 3-Chart Technical Analysis (Trend -> ICT·SMC -> Momentum)
    chart_heading = _clean_prose_text(parsed.get("chart_section_heading", "")) or "5. 차트 및 기술적 분석"
    if not chart_heading.startswith("5."):
        chart_heading = f"5. {chart_heading}"

    blocks.append({"type": "divider"})
    blocks.append({"type": "heading", "level": 2, "text": chart_heading})

    def _append_chart_sub(sub_heading: str, url: str, caption: str, paras_raw: Any) -> None:
        blocks.append({"type": "heading", "level": 3, "text": sub_heading})
        blocks.append({"type": "image", "url": url, "caption": caption})
        if isinstance(paras_raw, list):
            for p_txt in paras_raw:
                cleaned_p = _clean_prose_text(p_txt)
                if cleaned_p:
                    blocks.append({"type": "paragraph", "text": cleaned_p})

    # Dynamic ordered chart assembly (supports legacy 3-chart, 10-chart, and Option A 18-chart full suite)
    legacy_paras = parsed.get("chart_analysis_paragraphs") or []
    trend_paras = parsed.get("trend_analysis_paragraphs") or (legacy_paras[:1] if legacy_paras else [])
    ict_paras = parsed.get("ict_smc_analysis_paragraphs") or (legacy_paras[1:2] if len(legacy_paras) > 1 else [])
    mom_paras = parsed.get("momentum_analysis_paragraphs") or (legacy_paras[2:] if len(legacy_paras) > 2 else [])

    if isinstance(trading_days_count, int) and trading_days_count < 25:
        h1_body = f"신규 상장 초기 ({trading_days_count}거래일) 주가 흐름 및 거래량 분석"
        c1 = f"{stock_name}({stock_code}) 상장 초기 ({trading_days_count}거래일) 일봉 주가 및 거래량 추이 ({date_dot} 기준)"
        h2_body = f"상장 초기 ({trading_days_count}거래일) DAJAVATA ICT · SMC 가격 구조 분석"
        c2 = f"{stock_name}({stock_code}) 상장 초기 ({trading_days_count}거래일) DAJAVATA ICT · SMC 주요 가격대 ({date_dot} 기준)"
        h_mom_body = f"상장 초기 ({trading_days_count}거래일) 변동성 및 모멘텀 기초 점검"
        c_mom = f"{stock_name}({stock_code}) 상장 초기 ({trading_days_count}거래일) 변동성 및 모멘텀 기초 차트 ({date_dot} 기준)"
    elif isinstance(trading_days_count, int) and trading_days_count < 240:
        h1_body = f"상장 이후 ({trading_days_count}거래일) 추세 · 이동평균선 및 거래량 분석"
        c1 = f"{stock_name}({stock_code}) 상장 이후 ({trading_days_count}거래일) 일봉 이동평균선 및 거래량 추이 ({date_dot} 기준)"
        h2_body = f"상장 이후 ({trading_days_count}거래일) DAJAVATA 8대 ICT · SMC 스마트머니 구조 분석"
        c2 = f"{stock_name}({stock_code}) 상장 이후 ({trading_days_count}거래일) DAJAVATA 8대 ICT · SMC 구조 ({date_dot} 기준)"
        if trading_days_count < 180:
            h_mom_body = f"상장 이후 ({trading_days_count}거래일) 모멘텀 및 변동성 진단 (슈퍼트렌드 · 스퀴즈 · Vix Fix · Wilder RSI)"
            c_mom = f"{stock_name}({stock_code}) 상장 이후 ({trading_days_count}거래일) 슈퍼트렌드·스퀴즈 모멘텀·Vix Fix·Wilder RSI(14) ({date_dot} 기준)"
        else:
            h_mom_body = "1년 모멘텀 및 변동성 진단 (슈퍼트렌드 · 스퀴즈 모멘텀 · Vix Fix · Wilder RSI)"
            c_mom = f"{stock_name}({stock_code}) 1년 ATR 슈퍼트렌드·LazyBear 스퀴즈·Vix Fix·Wilder RSI(14) ({date_dot} 기준)"
    else:
        h1_body = "2년 중장기 추세 · 이동평균선(5~240일) · 거래량 · 외인/기관 매집대 분석"
        c1 = f"{stock_name}({stock_code}) 2년 일봉 이동평균선(5·20·60·120·240일)·거래량·외인/기관 매집대 ({date_dot} 기준)"
        h2_body = "2년 DAJAVATA 8대 ICT · SMC 스마트머니 구조 분석 (OB · FVG · IFVG · BPR · AI 지지선)"
        c2 = f"{stock_name}({stock_code}) 2년 DAJAVATA 8대 ICT · SMC(OB·FVG·IFVG·BPR·BOS/CHoCH·AI 지지선) 구조 ({date_dot} 기준)"
        h_mom_body = "1년 슈퍼트렌드 · LazyBear 스퀴즈 모멘텀 · 윌리엄스 Vix Fix · Wilder RSI 분석"
        c_mom = f"{stock_name}({stock_code}) 1년 ATR 슈퍼트렌드·스퀴즈 모멘텀·Vix Fix·Wilder RSI(14) ({date_dot} 기준)"

    ordered_chart_specs = [
        ("trend", h1_body, c1, "trend_analysis_paragraphs", trend_paras, f"{stock_name}의 일봉 이동평균선(5~240일) 배열과 거래량, 외인·기관 매집대 추정 평단가 대비 현재가 위치를 점검한 추세 차트입니다."),
        ("ict_smc", h2_body, c2, "ict_smc_analysis_paragraphs", ict_paras, f"{stock_name}의 DAJAVATA 8대 ICT 구름대(OB·FVG·IFVG·BPR)와 SMC 시장 구조(BOS/CHoCH·EQ 50%·유동성 스윕)·AI 지지선을 정리한 차트입니다."),
        ("vcp_pattern", "마크 미너비니 VCP 패턴 · Stage 2 템플릿 · 거래량 고갈 분석", f"{stock_name}({stock_code}) VCP 패턴 Stage 2 조건, T1→T2→T3 변동성 수축 박스, 돌파 피벗 및 거래량 고갈 ({date_dot} 기준)", "vcp_pattern_analysis_paragraphs", None, f"{stock_name}의 Stage 2 5개 추세 조건과 60→30→12봉 변동성 수축(T1→T2→T3), 돌파 피벗 및 50일 평균 대비 거래량 고갈 여부를 전용 차트로 점검한 화면입니다."),
        ("oneil_stockbee", "윌리엄 오닐 FTD·분배일(D) & Stockbee 4% MB·EP 통계 분석", f"{stock_name}({stock_code}) 오닐 분배일(D)·바닥 확인일(★ FTD) 및 Stockbee 4% 모멘텀 버스트(MB)·EP 과거 5일/20일 통계 ({date_dot} 기준)", "oneil_stockbee_analysis_paragraphs", None, f"최근 25거래일 기관 분배일(D) 누적 압력과 바닥 확인일(FTD), 그리고 Stockbee 4% 모멘텀 버스트(MB)·에피소딕 피벗(EP) 발생 이후 해당 종목의 과거 5일·20일 실제 성과 통계를 함께 점검한 차트입니다."),
        ("auto_fibo", "ATR(14) 자동 피보나치 3대 풀백·반전 존 & 확장 레벨 분석", f"{stock_name}({stock_code}) ATR(14) 자동 피보나치 스윙 파동, 0.236~0.786 되돌림 3대 존 및 1.272/1.618 확장 레벨 ({date_dot} 기준)", "auto_fibo_analysis_paragraphs", None, f"ATR 기반 스윙 고점·저점 파동에서 산출된 1차 풀백(0.382~0.500), 황금 존(0.500~0.618), 심층 반전 존(0.618~0.786) 대비 현재가 위치와 확장 목표 구간을 전용 차트로 정리했습니다."),
        ("volume_sr_keylevel", "볼륨 지지·저항(+ MTF 꼬리존) & 키레벨 합류존 분석", f"{stock_name}({stock_code}) 거래량 피벗 지지·저항, 주·월봉 MTF 꼬리존 및 다중 피벗·라운드넘버 키레벨 합류존 ({date_dot} 기준)", "volume_sr_keylevel_analysis_paragraphs", None, f"거래량이 집중된 피벗 지지·저항선과 상위 시간대(주·월봉) MTF 꼬리 매물대, 그리고 3종 피벗·라운드넘버·ATR 클러스터링으로 점수화된 키레벨 합류존을 한눈에 대조한 차트입니다."),
        ("auto_pattern", "비리페인팅 오토 패턴 (13종 기하학 패턴 · 연장선 · EMA 200 필터)", f"{stock_name}({stock_code}) 비리페인팅 교대 ZigZag 13종 오토 패턴 경계선, 우측 연장선 및 EMA 200 장기 추세 필터 ({date_dot} 기준)", "auto_pattern_analysis_paragraphs", None, f"비리페인팅 교대 피벗을 기반으로 식별된 채널·쐐기·삼각형 기하학 패턴 경계선과 우측 연장선, EMA 200 장기 추세 필터 대비 이탈·돌파 상태를 전용 차트로 정리했습니다."),
        ("momentum", h_mom_body, c_mom, "momentum_analysis_paragraphs", mom_paras, f"{stock_name}의 ATR 슈퍼트렌드 방향, ADX 횡보장 필터, LazyBear 스퀴즈 모멘텀 압축/확장 상태, 윌리엄스 Vix Fix 합성 공포 지수 및 Wilder RSI(14) 흐름을 교차 점검한 차트입니다."),
        ("classic_pack", "클래식 팩 5종 풀세트 분석 (일목균형표 · 5-EMA 리본 · 볼린저 · 스토캐스틱 · ADX)", f"{stock_name}({stock_code}) 1년 클래식 팩 5종 풀세트 (일목 미래 26봉 구름대·5-EMA·BB·스토캐스틱·ADX) ({date_dot} 기준)", "classic_pack_analysis_paragraphs", None, f"{stock_name}의 일목균형표 미래 26봉 구름대와 5-EMA 리본(9·21·50·100·200), 볼린저밴드, 슬로우 스토캐스틱(14,3,3), ADX·±DI 추세 강도를 1클릭 '📚 클래식 풀세트' 구성으로 점검한 차트입니다."),
        ("volume_pattern", "볼륨 지지·저항 · 키레벨 · 오토 패턴 · 오닐/Stockbee 통합 분석", f"{stock_name}({stock_code}) 볼륨 S/R, 키레벨 합류존, 오토 패턴 및 오닐·Stockbee 통합 차트 ({date_dot} 기준)", "volume_pattern_analysis_paragraphs", None, f"거래량 피벗 지지·저항, 키레벨 합류존, 오토 패턴 및 오닐·Stockbee 이벤트를 통합 대조한 차트입니다."),
        ("mtf_matrix", "MTF 매트릭스 6분할 다중시간대 분석 (상위 캔들·VWAP · RSI 다이버전스 · 4색 MACD · RTI/ASI/Range Osc)", f"{stock_name}({stock_code}) MTF 매트릭스 6분할 대시보드 ({date_dot} 기준)", "mtf_matrix_analysis_paragraphs", None, f"상위 시간대 캔들·SMA·스윙 앵커드 VWAP과 RSI(14) 다이버전스, 4색 MACD, RTI, ASI, Range Osc를 6분할 패널로 동시 대조해 단기 일봉 노이즈와 중장기 추세의 정합성을 점검한 차트입니다."),
        ("avwap_vrvp", "브라이언 섀넌 앵커드 VWAP (±1σ/±2σ·SMA20) & 매물대 VRVP (POC·70% VA)", f"{stock_name}({stock_code}) 브라이언 섀넌 앵커드 VWAP 및 우측 30구간 매물대 VRVP(POC·VAH/VAL) ({date_dot} 기준)", "avwap_vrvp_analysis_paragraphs", None, f"인과적 스윙 저점·사이클 고점·최고 거래량 봉 기준 앵커드 VWAP과 ±1σ/±2σ 밴드, 우측 30구간 매물대 VRVP(POC 골드라인·70% 가치영역 VAH/VAL) 대비 현재가 위치를 점검한 차트입니다."),
        ("lorentzian_ml", "로렌츠 ML 분류 (5차원 k-NN · 인과적 RQ 커널 · 미래참조 0%)", f"{stock_name}({stock_code}) 5차원 피처 로렌츠 거리 k-NN 분류기, 인과적 유리이차 커널(RQ) 및 예측 점수 히스토그램 ({date_dot} 기준)", "lorentzian_ml_analysis_paragraphs", None, f"RSI 14·WaveTrend·CCI·ADX·RSI 9 5차원 피처의 로렌츠 거리 기반 k-NN 분류(j<=i-4 미래참조 0%)와 인과적 RQ 커널 추세 필터, 하단 k-NN 점수 히스토그램을 전용 차트로 정리했습니다."),
        ("cipher_qqe", "웨이브트렌드 · VuManChu 사이퍼B 머니플로우 · QQE MOD 2패널 오실레이터", f"{stock_name}({stock_code}) WaveTrend(10,21), VuManChu 머니플로우 클라우드 및 Mihkel00 QQE MOD 3색 히스토그램 ({date_dot} 기준)", "cipher_qqe_analysis_paragraphs", None, f"LazyBear WaveTrend(10,21) 과매도/과매수 교차와 VuManChu 머니플로우 클라우드(MFI SMA 60), Mihkel00 QQE MOD 데드밴드 모멘텀을 3단 패널로 정밀 분해한 차트입니다."),
        ("multi_divergence", "10종 오실레이터 다중 합의 다이버전스 (일반·히든 합의 & 참여 매트릭스)", f"{stock_name}({stock_code}) 10개 독립 오실레이터(RSI·MACD·Hist·Stoch·CCI·Mom·OBV·VW-MACD·CMF·MFI) 다중 합의 다이버전스 ({date_dot} 기준)", "multi_divergence_analysis_paragraphs", None, f"10개 독립 인과 오실레이터를 동시 스캔해 확정 피벗 기준 2종 이상 합의된 일반·히든 상승/하락 다이버전스와 오실레이터별 참여 빈도를 전용 차트로 시각화했습니다."),
        ("alphatrend_pack", "알파트렌드 · 헐 스위트 · 샹들리에 엑시트 · 피벗 ST · UT Bot 5종 추세팩", f"{stock_name}({stock_code}) AlphaTrend, Hull Suite(55), Chandelier Exit(22), Pivot SuperTrend, UT Bot 통합 추세팩 ({date_dot} 기준)", "alphatrend_pack_analysis_paragraphs", None, f"MFI/ATR 기반 AlphaTrend(무거래량 RSI 자동 폴백), Hull Suite(55), Chandelier Exit(22), Pivot SuperTrend, UT Bot 5종 추세 기준선을 색상별로 구분해 추세 정렬과 시나리오 무효화 기준가를 점검한 차트입니다."),
        ("kernel_bands", "비리페인팅 나다라야-왓슨 커널 회귀 밴드 (2.8× MAE) & 브레이크 추세선(B)", f"{stock_name}({stock_code}) 인과적 엔드포인트 RQ 커널, MAE 2.8× 상·하단 밴드 및 피벗 ATR 브레이크 추세선(B) ({date_dot} 기준)", "kernel_bands_analysis_paragraphs", None, f"미래 참조 없이 현재 봉까지만 연산하는 인과적 엔드포인트 RQ 커널 중심선과 MAE 2.8× 과매수/과매도 밴드, 피벗 ATR 기울기 기반 브레이크 추세선 돌파(B)를 전용 차트로 정리했습니다."),
        ("tv_top20", "트레이딩뷰 Top20 레전드 팩 통합 분석", f"{stock_name}({stock_code}) 로렌츠 ML·알파트렌드·커널 밴드·사이퍼B/QQE MOD 통합 차트 ({date_dot} 기준)", "tv_top20_analysis_paragraphs", None, f"트레이딩뷰 인기 상위 전설 지표 5종을 한 화면에 결합한 통합 차트입니다."),
        ("v3_ai_pack", "Quant Lab V3 4대 AI 엔진 (K-Means SuperTrend AI · 인과 추세선 · SSL Hybrid · 돌파확률)", f"{stock_name}({stock_code}) V3 K-Means SuperTrend AI, 적응형 AMA, 인과 피벗 추세선, SSL Hybrid 및 조건부 5단계 돌파확률 ({date_dot} 기준)", "v3_ai_pack_analysis_paragraphs", None, f"{stock_name}에 K-Means 최적 배수 SuperTrend AI, 적응형 AMA, 확정 피벗 기반 인과 추세선, SSL Hybrid 채널 및 과거 동일 국면 실측 조건부 5단계 돌파 확률(미래참조 0%)을 적용한 V3 AI 분석 차트입니다."),
        ("v2_orderflow_regime", "Quant Lab V2 오더플로우·국면 팩 (CVD · 포켓피벗 · 와인스타인 4국면 · CHOP · TD9 · 칼만/가우시안)", f"{stock_name}({stock_code}) V2 누적 오더플로우 CVD, 포켓 피벗, 와인스타인 150MA 4국면, CHOP(14), TD9 및 칼만·가우시안 필터 ({date_dot} 기준)", "v2_orderflow_regime_analysis_paragraphs", None, f"{stock_name}의 Bar-Proxy 누적 오더플로우(CVD)와 포켓 피벗(RVOL), 와인스타인 4국면(150MA)·Mansfield RS·CHOP(14) 추세장 판별, TD Sequential 9 및 칼만·4-Pole 가우시안 필터를 통합 점검한 V2 차트입니다."),
        ("multichart_formula_pack", "4분할 MTF 워치보드 (일·주·월봉 · 상대강도) & 보조지표 도서관 80종 핵심 신호", f"{stock_name}({stock_code}) 4분할 MTF(일·주·월봉·벤치마크 RS Alpha) 및 보조지표 도서관 4색 VW-MACD 캔들·코너스 RSI(2)·장악/망치형 신호 ({date_dot} 기준)", "multichart_formula_pack_analysis_paragraphs", None, f"{stock_name}의 일봉 4색 VW-MACD 모멘텀 캔들색칠 및 코너스 RSI(2)·장악/망치형 캔들패턴 신호와 주봉·월봉 상위 추세 배열, 벤치마크 대비 누적 상대강도(RS Alpha)를 4분할 워치보드로 한눈에 대조한 차트입니다."),
        ("scorecard_5axis_oos", "5축 100점 정량 레이더 · 4대 투자 거장(버핏·린치·오닐·막스) · 70/30 OOS 검증 대시보드", f"{stock_name}({stock_code}) 5축 100점 레이더(S~D), 4대 투자 거장 체크리스트 및 시가갭 우선 70/30 OOS 모의 검증 ({date_dot} 기준)", "scorecard_5axis_oos_analysis_paragraphs", None, f"{stock_name}의 추세·모멘텀·수급·리스크·밸류 5축 100점 레이더 등급과 워렌 버핏·피터 린치·윌리엄 오닐·하워드 막스 4대 투자 거장 기준 점검 결과, 그리고 과거 In-Sample(70%) 대비 Out-of-Sample(30%) 시가 갭 우선 모의 검증 비교표입니다. 모든 모의 성과는 과거 참고치이며 미래 수익을 보장하지 않습니다."),
        ("compare_timemachine", "1:1 비교 오버레이(RS Alpha·상관계수 r) · 5축 스코어카드 · 타임머신 3,000회 부트스트랩", f"{stock_name}({stock_code}) 소속 지수·동종 대장주 1:1 비교 오버레이, 정량 스코어카드 및 타임머신 3,000회 부트스트랩 ({date_dot} 기준)", "compare_timemachine_analysis_paragraphs", None, f"소속 시장 지수 및 동종 대장주 대비 상대수익률(RS Alpha)과 상관계수(r), 정량 스코어카드, 그리고 과거 일별 변동성을 3,000회 부트스트랩한 타임머신 시뮬레이션 참고 분포를 함께 정리한 차트입니다."),
        ("consensus_backtest18", "37대 퀀트 엔진 통합 컨센서스 레이더 · 통합 S/R 매그넷 · 70/30 OOS 모의 백테스트", f"{stock_name}({stock_code}) 통합 컨센서스 레이더, 핵심 지지·저항 매그넷 래더 및 시가갭 우선 70/30 OOS 과거 조건별 롱/숏 모의 성과 ({date_dot} 기준)", "consensus_backtest18_analysis_paragraphs", None, f"37대 차트 퀀트 랩 엔진(V1·V2·V3)의 추세·구조·모멘텀·가격대 통합 합의 비율과 S/R 매그넷 가격대, 그리고 시가 갭 우선 체결 및 70/30 OOS 분할을 적용한 과거 일봉 비중첩(10봉) 모의 승률과 Profit Factor를 요약한 종합 대시보드입니다. 모든 백테스트 수치는 과거 조건별 모의 관측 참고치이며 미래 수익을 보장하지 않습니다."),
    ]

    chart_spec_by_key = {spec[0]: spec for spec in ordered_chart_specs}
    rendered_charts = 0
    # Follow exact chart_urls order (1~3 base, 4~6 dynamically triggered bullish-signal engines, 7 consensus_backtest18)
    for ckey in chart_urls.keys():
        if ckey == "chart_card" or ckey not in chart_spec_by_key:
            continue
        _k, sub_body, sub_cap, para_key, override_ps, fallback_p = chart_spec_by_key[ckey]
        rendered_charts += 1
        raw_ps = override_ps if override_ps is not None else (parsed.get(para_key) or [])
        if not isinstance(raw_ps, list) or not any(_clean_prose_text(x) for x in raw_ps):
            raw_ps = [fallback_p]
        _append_chart_sub(f"5-{rendered_charts}. {sub_body}", chart_urls[ckey], sub_cap, raw_ps)

    checklist_raw = parsed.get("scanner_checklist_items") or []
    valid_chk = [_clean_prose_text(it, strip_num_prefix=True) for it in checklist_raw if _clean_prose_text(it)]
    if valid_chk:
        chk_idx = rendered_charts + 1
        blocks.append({"type": "heading", "level": 3, "text": f"5-{chk_idx}. DAJAVATA AI 차트 스캐너 실전 점검 체크리스트"})
        for item in valid_chk[:5]:
            blocks.append({"type": "numbered_list_item", "text": item})

    # Section 6: Key Checkpoint Q&A (2~3 investor questions)
    qa_items = parsed.get("qa_items") or []
    valid_qas = []
    if isinstance(qa_items, list):
        for qa in qa_items[:3]:
            if isinstance(qa, dict):
                q_txt = _clean_prose_text(qa.get("q", ""))
                a_txt = _clean_prose_text(qa.get("a", ""))
                if q_txt and a_txt:
                    valid_qas.append((q_txt, a_txt))
    if valid_qas:
        blocks.append({"type": "divider"})
        blocks.append({"type": "heading", "level": 2, "text": "6. 핵심 체크포인트 Q&A"})
        for idx, (q_txt, a_txt) in enumerate(valid_qas, 1):
            if not re.match(r"^Q\d*\.", q_txt, re.IGNORECASE):
                q_txt = f"Q{idx}. {q_txt}"
            blocks.append({"type": "heading", "level": 3, "text": q_txt})
            blocks.append({"type": "paragraph", "text": a_txt})

    # Closing summary & concise 1-2 line data sources
    closing = _clean_prose_text(parsed.get("closing_summary", ""))
    blocks.append({"type": "divider"})
    if closing:
        blocks.append({"type": "callout", "text": f"핵심 관전 포인트 요약: {closing}"})
    if asset_type == "us":
        sources = (
            f"데이터 출처 및 기준일: Yahoo Finance(미국 일봉 시세·S&P500/NASDAQ 비교 벤치마크), Google News, "
            f"DAJAVATA AI 차트 스캐너 37대 퀀트 엔진·80종 보조지표 도서관(125+ 지표)·미국 VPVR·70/30 OOS 모의 백테스터 자체 연산 ({date_dot} 기준)"
        )
    elif asset_type in ("crypto", "crypto_krw"):
        sources = (
            f"데이터 출처 및 기준일: 업비트(Upbit) 공개 시세 API(원화 일봉·전일대비 등락·24h 거래대금), DAJAVATA 크립토 차익 데스크(업비트 USDT 기준 김프·8시간 정규화 펀딩비 APR), "
            f"AI 차트 스캐너 37대 퀀트 엔진·80종 보조지표 도서관(125+ 지표)·70/30 OOS 모의 백테스터 자체 연산 ({date_dot} 기준)"
        )
    else:
        sources = (
            f"데이터 출처 및 기준일: 네이버 금융(KRX 일봉 시세·재무제표·투자자별 매매동향·증권사 컨센서스 및 리서치·종목 뉴스), "
            f"금융감독원 전자공시(OpenDART), DAJAVATA 테마·피어 캐시 및 AI 차트 스캐너 37대 퀀트 엔진·80종 보조지표 도서관(125+ 지표)·VRVP·70/30 OOS 모의 백테스터 자체 연산 ({date_dot} 기준)"
        )
    blocks.append({"type": "quote", "text": sources})

    return {
        "id": post_id,
        "title": raw_title,
        "date": date_iso,
        "blocks": blocks,
    }


def generate_post(
    stock_code: str,
    stock_name: str,
    dart_data: Dict[str, Any],
    market_data: Dict[str, Any],
    chart_urls: Dict[str, str],
    ict_summary: Optional[Dict[str, Any]] = None,
    ref_date: Optional[datetime] = None,
    model_mode: str = "quality",
    max_quality_retries: int = 1,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Generate a validated, AdSense-ready 3-chart DAJAVATA company post dict and metadata."""
    ref = ref_date or datetime.now()
    date_iso = ref.strftime("%Y-%m-%d")
    date_compact = ref.strftime("%Y%m%d")
    date_dot = ref.strftime("%Y.%m.%d")

    context_payload = _build_context_payload(
        stock_code, stock_name, date_iso, dart_data, market_data, ict_summary=ict_summary
    )
    td_cnt = market_data.get("trading_days_count")
    is_short_ipo = isinstance(td_cnt, int) and td_cnt < 25

    chart_key_prompt_desc = {
        "trend": ("trend_analysis_paragraphs", "2년 추세·이동평균선(5~240일선)·거래량·외인/기관 매집대(또는 VPVR)"),
        "ict_smc": ("ict_smc_analysis_paragraphs", "오직 8대 ICT 구름대·SMC 구조/유동성(BOS·CHoCH·EQH/EQL·PD 50%·스윕)·AI 지지선만 해설 (볼린저밴드·RSI 절대 언급 금지)"),
        "momentum": ("momentum_analysis_paragraphs", "ATR 슈퍼트렌드·ADX·LazyBear 스퀴즈 모멘텀·Vix Fix·Wilder RSI(14)"),
        "vcp_pattern": ("vcp_pattern_analysis_paragraphs", "마크 미너비니 VCP Stage 2 조건·T1→T2→T3 수축률·돌파 피벗·거래량 고갈"),
        "oneil_stockbee": ("oneil_stockbee_analysis_paragraphs", "윌리엄 오닐 25일 분배일(D)·FTD 및 Stockbee 4% MB·EP 과거 5일/20일 통계"),
        "auto_fibo": ("auto_fibo_analysis_paragraphs", "ATR 자동 피보나치 스윙 파동·3대 풀백/반전 존(0.382~0.786)·확장 레벨"),
        "volume_sr_keylevel": ("volume_sr_keylevel_analysis_paragraphs", "볼륨 지지·저항(+ MTF 꼬리존)·키레벨 합류존 점수 및 합류 가격대"),
        "auto_pattern": ("auto_pattern_analysis_paragraphs", "비리페인팅 13종 오토 패턴 경계선·이탈/돌파 상태·EMA 200 필터"),
        "classic_pack": ("classic_pack_analysis_paragraphs", "일목균형표 미래 26봉 구름대·5-EMA 리본·볼린저밴드·슬로우 스토캐스틱·ADX·±DI"),
        "mtf_matrix": ("mtf_matrix_analysis_paragraphs", "MTF 매트릭스 6분할(상위 캔들·VWAP·RSI 다이버전스·4색 MACD·RTI·ASI·Range Osc)"),
        "avwap_vrvp": ("avwap_vrvp_analysis_paragraphs", "브라이언 섀넌 앵커드 VWAP(±1σ/±2σ·SMA20·5단계 타점) 및 매물대 VRVP(POC·70% VAH/VAL)"),
        "lorentzian_ml": ("lorentzian_ml_analysis_paragraphs", "로렌츠 ML 분류(5차원 k-NN 점수·인과적 RQ 커널·미래참조 0%)"),
        "cipher_qqe": ("cipher_qqe_analysis_paragraphs", "웨이브트렌드·VuManChu 사이퍼B 머니플로우 클라우드·QQE MOD"),
        "multi_divergence": ("multi_divergence_analysis_paragraphs", "10종 오실레이터 다중 합의 다이버전스 및 참여 지표 분포"),
        "alphatrend_pack": ("alphatrend_pack_analysis_paragraphs", "알파트렌드·헐 스위트·샹들리에 엑시트·피벗 ST·UT Bot 5종 추세팩"),
        "kernel_bands": ("kernel_bands_analysis_paragraphs", "비리페인팅 나다라야-왓슨 커널 회귀 밴드(2.8x MAE) & 브레이크 추세선(B)"),
        "v3_ai_pack": ("v3_ai_pack_analysis_paragraphs", "Quant Lab V3 4대 AI 엔진(K-Means SuperTrend AI·적응형 AMA·인과 피벗 추세선·SSL Hybrid·조건부 5단계 돌파확률)"),
        "v2_orderflow_regime": ("v2_orderflow_regime_analysis_paragraphs", "Quant Lab V2 오더플로우·국면 팩(CVD·포켓피벗·와인스타인 4국면·Mansfield RS·CHOP 14·TD9·칼만/가우시안 필터)"),
        "multichart_formula_pack": ("multichart_formula_pack_analysis_paragraphs", "4분할 MTF 워치보드(일·주·월봉 추세 정렬·벤치마크 RS Alpha) 및 보조지표 도서관 80종 4색 VW-MACD 캔들·전략/패턴 신호"),
        "scorecard_5axis_oos": ("scorecard_5axis_oos_analysis_paragraphs", "5축 100점 정량 레이더(S~D)·4대 투자 거장(버핏·린치·오닐·막스) 체크리스트·70/30 OOS vs IS 모의 검증 비교 (과거 참고치·미래 미보장 명시)"),
        "compare_timemachine": ("compare_timemachine_analysis_paragraphs", "1:1 비교 오버레이(RS Alpha·상관계수 r)·5축 100점/4대 거장 스코어카드·타임머신 3,000회 부트스트랩"),
        "consensus_backtest18": ("consensus_backtest18_analysis_paragraphs", "37대 퀀트 엔진 통합 컨센서스 레이더·통합 S/R 매그넷 래더·시가갭 우선 70/30 OOS 과거 조건별 모의 백테스트 참고치 (미래 수익 미보장 명시)"),
    }

    bull_info = ((ict_summary or {}).get("quant_lab") or {}).get("bullish_signals") or {}
    triggered_list = bull_info.get("triggered_engines") or []
    triggered_summary_line = (
        "  * [핵심] 이 종목에서 실제로 포착된 강세/상방 전환(매수 관찰) 신호 지표: "
        + ", ".join(f"{t['engine_name']}({t['summary']})" for t in triggered_list[:5])
        + " → 이 지표들의 신호 근거와 실제 가격대를 본문 차트 해설·체크리스트·요약에 중심적으로 반영하세요 (단, 매수 권유 대신 객관적 관측 표현 유지).\n"
        if triggered_list
        else "  * [참고] 최근 뚜렷한 강세 전환 신호가 적은 조정/하락 구간이므로, 선별된 퀀트 지표의 지지 테스트·리스크 관리 기준을 객관적으로 해설하세요.\n"
    )

    body_keys_ordered = [k for k in chart_urls.keys() if k != "chart_card" and k in chart_key_prompt_desc]
    dyn_chart_lines = []
    for idx_c, ck in enumerate(body_keys_ordered, 1):
        pk, desc = chart_key_prompt_desc[ck]
        dyn_chart_lines.append(f"  * `{pk}`(5-{idx_c}): {desc} 해설 (1~2문단)")
    chk_num = len(body_keys_ordered) + 1
    dyn_chart_lines.append(
        f"  * `scanner_checklist_items`(5-{chk_num}): 포착된 강세 신호 지표·추천 퀵 프리셋(9종 중 1종)·5축 100점/4대 거장 스코어카드와 '🧠 컨센서스'·'📈 신호 백테스트'(70/30 OOS)·'▶ 바 리플레이'·'📌 내 포지션'·'📸 차트 카드'·'🧮 [계산기 전송]'을 연결한 3~4단계 점검 체크리스트"
    )

    chart_guide_lines = (
        f"- [신규 상장 초기 종목 ({td_cnt}거래일) 전용 지침] 상장 초기 단계라 장기 이동평균선·볼린저밴드·Wilder RSI·ICT 존이 형성 전이므로 없는 수치를 지어내거나 내부 오류 고백 표현을 절대 쓰지 말고 아래 기준에 맞춰 각 2문단씩 충실히 작성하세요:\n"
        f"  * `trend_analysis_paragraphs`(5-1): 상장 초기 {td_cnt}거래일 동안의 시가·고가·저가·종가 가격 형성, 장중 변동폭, 초기 거래량 규모와 시장의 가격 발견(Price Discovery) 흐름 해설 (2문단)\n"
        f"  * `ict_smc_analysis_paragraphs`(5-2): 상장 고가·저가·종가 기준선 중심으로 단기 매물 균형과 향후 유동성 및 오더블록(OB)·FVG 구조가 형성될 때 주목할 가격 분수령 해설 — 볼린저밴드·RSI 절대 언급 금지 (2문단)\n"
        f"  * `momentum_analysis_paragraphs`(5-3): 상장 직후 초기 변동성 특성과 거래대금·수급 흐름, 그리고 15~20거래일 축적 이후 볼린저밴드·Wilder RSI 지표가 산출될 때 점검해야 할 변동성 수축·과열 관리 포인트 해설 (2문단)\n"
        if is_short_ipo
        else f"- 5번 {len(body_keys_ordered)}단 차트 섹션 경계를 엄격히 분리해 실제 수치를 인용해 작성하세요:\n"
        + triggered_summary_line
        + "\n".join(dyn_chart_lines)
        + "\n"
    )

    asset_type = str(market_data.get("asset_type") or "krx").strip().lower()
    asset_guidance = ""
    if asset_type == "us":
        asset_guidance = (
            "- [미국주식/ETF 전용 지침] 통화는 달러($) 기준으로 표기하고, OpenDART/국내 수급 대신 Yahoo Finance 시세·52주 범위·미국 대량거래 VPVR·S&P500/NASDAQ 대비 RS Alpha·37대 퀀트 엔진(V1·V2·V3) 실측치를 중심으로 서술하세요.\n"
        )
    elif asset_type in ("crypto", "crypto_krw"):
        asset_guidance = (
            "- [업비트 원화 코인(KRW-*) 전용 지침] 업비트 원화 가격(1,000원 미만 소수점 정밀도 유지), 전일대비 등락(업비트 KST 09시 기준), 24시간 거래대금, `crypto_desk_snapshot`의 김치 프리미엄·8시간 정규화 펀딩비 APR, 그리고 dajavata.com/?view=quant-crypto-desk 및 업비트 24시간 실시간 WebSocket 캔들 차트(/guide/crypto-desk) 활용법을 반영하세요. OpenDART나 주식 재무제표를 지어내지 마세요.\n"
        )

    base_prompt = (
        f"아래는 '{stock_name}({stock_code})'의 {date_iso} 기준 최신 수집 데이터 및 DAJAVATA 37대 퀀트 엔진(V1·V2·V3) + 80종 보조지표 도서관(125+ 지표) 중 이 종목에서 포착된 강세 신호 지표 연산 수치입니다.\n"
        f"{asset_guidance}"
        "이 데이터를 바탕으로 구글 애드센스 심사에 적합한 깊이 있는 심층 기업분석 칼럼 JSON을 1회 응답으로 간결하고 충실하게 작성하세요.\n"
        "- 전체 본문 분량은 공백 제외 3,400~4,600자 수준으로 충실하게 서술하세요.\n"
        f"- 재무제표 표(섹션 2)에서 연간 행은 '{int(date_iso[:4])-3}년(연간)', '{int(date_iso[:4])-2}년(연간)', '{int(date_iso[:4])-1}년(연간)'으로, 분기 행은 수집된 최근 분기(예: '{int(date_iso[:4])-1}.4Q', '{int(date_iso[:4])}.1Q' 등)처럼 연간과 분기를 명확히 구분해 표기하세요.\n"
        "- 섹션 4에는 반드시 ① 실제 수집 수치(시가총액·PER·PBR·배당수익률 등)가 채워진 callout 블록, "
        "② `themes_and_peers.peers` 데이터가 있으면 동종업계/동일 테마 주요 종목 비교 table 블록(만약 `has_peer_marcap`이 false면 시가총액 열을 생략해 '-' 도배 방지), "
        "③ 긍정적 요인 / 리스크 요인(bulleted_list_item)을 모두 포함하세요.\n"
        "- 본문 어디에도 '중립적 어조', '객관적 어조', '관찰 어조' 같은 프롬프트 지시어를 문장에 노출하지 마세요.\n"
        f"{chart_guide_lines}"
        "- `qa_items`에 투자자가 가장 궁금해할 핵심 쟁점 Q&A 2~3문항을 객관적 팩트 기반으로 반드시 작성하세요.\n"
        "- 매수/매도 권유 표현('분할 매수', '매수 타점', '매수 전략' 등)과 내부 오류 고백 표현('확인 가능한 범위 외', '생략하나' 등)을 절대 쓰지 마세요.\n\n"
        f"```json\n{json.dumps(context_payload, ensure_ascii=False, indent=2)}\n```"
    )

    feedback = ""
    for attempt in range(max_quality_retries + 1):
        prompt = base_prompt if not feedback else f"{base_prompt}\n\n[이전 생성 결과 보완 지시]\n{feedback}"
        parsed, model_used, mode_used = _call_gemini_with_fallback(prompt, model_mode=model_mode)
        post = _assemble_post(
            parsed=parsed,
            stock_code=stock_code,
            stock_name=stock_name,
            chart_urls=chart_urls,
            date_iso=date_iso,
            date_compact=date_compact,
            date_dot=date_dot,
            trading_days_count=td_cnt,
            asset_type=asset_type,
        )
        try:
            metrics = validator.validate_post(post, check_quality=True)
            meta = {
                "model_used": model_used,
                "mode_used": mode_used,
                "dart_available": dart_data.get("available", False),
                **metrics,
            }
            return post, meta
        except validator.ValidationError as exc:
            logger.warning("품질/정책 검증 실패 (시도 %d/%d): %s", attempt + 1, max_quality_retries + 1, exc)
            if attempt >= max_quality_retries:
                raise
            feedback = (
                f"직전 출력이 다음 품질/정책 게이트에서 거절되었습니다: {exc}\n"
                "위 문제를 반드시 해결하여 공백 제외 3,200자 이상, 3개 차트 해설 문단 모두 포함, "
                "금지어/메타표현/이중번호 없는 완전한 JSON으로 다시 작성하세요."
            )

    raise RuntimeError("예기치 않은 생성 루프 종료")


SHOWCASE_CHART_META: Dict[str, Tuple[str, str]] = {
    "trend_vcp": ("추세 · 이동평균선(5~240) · 외인/기관 매집대 실전 예시", "이동평균선(5~240)·거래량·외인/기관 매집대"),
    "ict_smc": ("8대 ICT 구름대 · SMC 구조·유동성 · AI 지지선 실전 예시", "OB·FVG·IFVG·BPR 및 BOS/CHoCH·유동성 스윕·AI 지지선"),
    "vcp_pattern": ("마크 미너비니 VCP 패턴 · Stage 2 · 거래량 고갈 전용 예시", "VCP Stage 2 조건·T1→T2→T3 수축 박스·돌파 피벗·거래량 고갈"),
    "oneil_stockbee": ("윌리엄 오닐 FTD·분배일(D) & Stockbee 4% MB·EP 전용 예시", "25일 분배일(D)·바닥 확인일(FTD)·Stockbee MB/EP 및 5일/20일 통계"),
    "auto_fibo": ("ATR(14) 자동 피보나치 3대 풀백·반전 존 & 확장 전용 예시", "스윙 파동 자동 피보나치 0.236~0.786 3대 존 및 1.272/1.618 확장"),
    "volume_sr_keylevel": ("볼륨 지지·저항(+ MTF 꼬리존) & 키레벨 합류존 전용 예시", "거래량 피벗 S/R·주/월봉 MTF 꼬리존·다중 피벗 키레벨 합류존"),
    "auto_pattern": ("비리페인팅 오토 패턴 13종 · 연장선 · EMA 200 필터 전용 예시", "교대 ZigZag 13종 기하학 패턴 경계선·연장선·EMA 200 필터"),
    "supertrend_squeeze": ("슈퍼트렌드 · 스퀴즈 모멘텀 · 윌리엄스 Vix Fix · Wilder RSI 예시", "ATR 슈퍼트렌드·BB/KC 스퀴즈·Vix Fix·Wilder RSI(14)"),
    "classic_pack": ("클래식 팩 5종 풀세트 실전 예시", "일목균형표 미래 26봉 구름대·5-EMA 리본·볼린저밴드·스토캐스틱·ADX"),
    "volume_pattern": ("볼륨 지지·저항 · 키레벨 합류존 · 오토 패턴 · 오닐/Stockbee 실전 예시", "볼륨 S/R·MTF 꼬리존·키레벨·오토패턴·오닐/Stockbee"),
    "mtf_matrix": ("MTF 매트릭스 6분할 대시보드 실전 예시", "상위 캔들·VWAP·RSI 다이버전스·4색 MACD·RTI·ASI·Range Osc"),
    "avwap_vrvp": ("브라이언 섀넌 앵커드 VWAP · 매물대 VRVP (POC·70% VA) 전용 예시", "앵커드 VWAP ±1σ/±2σ·SMA20·우측 30구간 VRVP POC/VAH/VAL"),
    "lorentzian_ml": ("로렌츠 ML 분류 (5차원 k-NN · 인과적 RQ 커널) 전용 예시", "5차원 피처 로렌츠 거리 k-NN 분류(j<=i-4)·RQ 커널·예측 점수"),
    "cipher_qqe": ("웨이브트렌드 · VuManChu 사이퍼B 머니플로우 · QQE MOD 전용 예시", "WaveTrend(10,21)·MFI 머니플로우 클라우드·QQE MOD 3색 히스토그램"),
    "multi_divergence": ("10종 오실레이터 다중 합의 다이버전스 전용 예시", "10개 독립 오실레이터 일반/히든 합의 다이버전스 및 참여 빈도"),
    "alphatrend_pack": ("알파트렌드 · 헐 스위트 · 샹들리에 · 피벗 ST · UT Bot 5종 추세팩 전용 예시", "AlphaTrend(MFI/RSI 폴백)·Hull 55·Chandelier 22·Pivot ST·UT Bot"),
    "kernel_bands": ("비리페인팅 나다라야-왓슨 커널 회귀 밴드 & 브레이크 추세선 전용 예시", "인과적 엔드포인트 RQ 커널·MAE 2.8× 밴드·브레이크 추세선(B)"),
    "tv_top20": ("트레이딩뷰 Top20 레전드 팩 통합 실전 예시", "로렌츠 ML·알파트렌드/헐/샹들리에·비리페인팅 커널 밴드·사이퍼B/QQE MOD"),
    "v3_ai_pack": ("Quant Lab V3 4대 AI 엔진(SuperTrend AI · 인과 추세선 · SSL Hybrid · 돌파확률) 전용 예시", "K-Means SuperTrend AI·적응형 AMA·인과 피벗 추세선·SSL Hybrid·조건부 5단계 돌파확률"),
    "v2_orderflow_regime": ("Quant Lab V2 오더플로우·국면 팩(CVD · 포켓피벗 · 와인스타인 · CHOP · TD9 · 칼만/가우시안) 전용 예시", "누적 오더플로우 CVD·포켓 피벗·와인스타인 150MA 4국면·CHOP(14)·TD9·칼만/가우시안 필터"),
    "multichart_formula_pack": ("4분할 MTF 워치보드 & 보조지표 도서관 80종 핵심 신호 전용 예시", "일·주·월봉 4분할 MTF·상대강도 RS Alpha·4색 VW-MACD 캔들색칠·전략/패턴 신호"),
    "scorecard_5axis_oos": ("5축 100점 레이더 · 4대 투자 거장 · 70/30 OOS 검증 대시보드 전용 예시", "5축 100점 레이더(S~D)·버핏/린치/오닐/막스 4대 거장·70/30 OOS 시가갭 우선 검증"),
    "compare_timemachine": ("1:1 비교 오버레이 · 5축 스코어카드 · 타임머신 3,000회 부트스트랩 실전 예시", "RS Alpha·상관계수 r·5축 100점/4대 거장 스코어카드·타임머신 분포"),
    "consensus_backtest18": ("37대 퀀트 엔진 통합 컨센서스 레이더 · S/R 매그넷 · 70/30 OOS 모의 백테스트 실전 예시", "통합 컨센서스 레이더·핵심 지지/저항 매그넷·시가갭 우선 70/30 OOS 모의 성과"),
    "invert_y_compare": ("일반 차트 vs ⇅ Y축 반전 뷰 실전 비교 예시", "가격 축 상하 반전을 통한 확증 편향 제거 구조 점검"),
}


def _assemble_topic_post(
    parsed: Dict[str, Any],
    post_id: str,
    topic: Dict[str, Any],
    stock_code: str,
    stock_name: str,
    chart_urls: Dict[str, str],
    date_iso: str,
    date_dot: str,
) -> Dict[str, Any]:
    raw_title = _clean_prose_text(parsed.get("title", "")) or topic["title_seed"]
    blocks = _sanitize_blocks(parsed.get("blocks", []))

    show_h = _clean_prose_text(parsed.get("showcase_section_heading", "")) or (
        f"4. 실제 종목({stock_name}·{stock_code}) 차트 적용 사례"
    )
    if not show_h.startswith("4."):
        show_h = f"4. {show_h}"
    blocks.append({"type": "divider"})
    blocks.append({"type": "heading", "level": 2, "text": show_h})

    para_map = parsed.get("showcase_chart_paragraphs") or {}
    if not isinstance(para_map, dict):
        para_map = {}

    idx = 0
    for ckey, url in chart_urls.items():
        if ckey == "chart_card":
            continue
        idx += 1
        h_label, desc_label = SHOWCASE_CHART_META.get(ckey, (f"실전 차트 예시 {idx}", "DAJAVATA 퀀트 차트"))
        blocks.append({"type": "heading", "level": 3, "text": f"4-{idx}. {stock_name}({stock_code}) {h_label}"})
        blocks.append(
            {
                "type": "image",
                "url": url,
                "caption": f"{stock_name}({stock_code}) {desc_label} ({date_dot} 기준)",
            }
        )
        raw_ps = para_map.get(ckey) or []
        valid_ps = [_clean_prose_text(p) for p in raw_ps if _clean_prose_text(p)] if isinstance(raw_ps, list) else []
        if not valid_ps:
            valid_ps = [
                f"{stock_name}({stock_code}) 실제 일봉 데이터를 기준으로 {desc_label} 구성을 적용한 시범 차트입니다. "
                f"DAJAVATA AI 차트 스캐너(dajavata.com/?view=scanner)에서 동일 종목을 조회하면 별도 로그인이나 유료 구독 없이 같은 지표를 즉시 조합해 실시간으로 점검할 수 있습니다."
            ]
        for p_txt in valid_ps:
            blocks.append({"type": "paragraph", "text": p_txt})

    chk_raw = parsed.get("checklist_items") or []
    valid_chk = [_clean_prose_text(it, strip_num_prefix=True) for it in chk_raw if _clean_prose_text(it)]
    if valid_chk:
        blocks.append({"type": "divider"})
        blocks.append({"type": "heading", "level": 2, "text": "5. DAJAVATA AI 차트 스캐너 실전 점검 체크리스트"})
        for item in valid_chk[:5]:
            blocks.append({"type": "numbered_list_item", "text": item})

    qa_items = parsed.get("qa_items") or []
    valid_qas = []
    if isinstance(qa_items, list):
        for qa in qa_items[:3]:
            if isinstance(qa, dict):
                qt = _clean_prose_text(qa.get("q", ""))
                at = _clean_prose_text(qa.get("a", ""))
                if qt and at:
                    valid_qas.append((qt, at))
    if valid_qas:
        blocks.append({"type": "divider"})
        blocks.append({"type": "heading", "level": 2, "text": "6. 자주 묻는 질문 Q&A"})
        for q_idx, (qt, at) in enumerate(valid_qas, 1):
            if not re.match(r"^Q\d*\.", qt, re.IGNORECASE):
                qt = f"Q{q_idx}. {qt}"
            blocks.append({"type": "heading", "level": 3, "text": qt})
            blocks.append({"type": "paragraph", "text": at})

    closing = _clean_prose_text(parsed.get("closing_summary", ""))
    blocks.append({"type": "divider"})
    if closing:
        blocks.append({"type": "callout", "text": f"핵심 관전 포인트 요약: {closing}"})
    sources = (
        f"데이터 출처 및 기준일: DAJAVATA AI 차트 스캐너(dajavata.com/?view=scanner) 공식 기능 명세(v179 · 125+ 지표) 및 "
        f"네이버 금융 {stock_name}({stock_code}) 일봉 시세 실데이터 적용 ({date_dot} 기준)"
    )
    blocks.append({"type": "quote", "text": sources})

    return {
        "id": post_id,
        "title": raw_title,
        "date": date_iso,
        "blocks": blocks,
    }


def generate_topic_post(
    post_id: str,
    topic: Dict[str, Any],
    stock_code: str,
    stock_name: str,
    market_data: Dict[str, Any],
    chart_urls: Dict[str, str],
    ict_summary: Dict[str, Any],
    ref_date: Optional[datetime] = None,
    model_mode: str = "quality",
    max_quality_retries: int = 1,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Generate a validated Guide or Pain-Point post grounded in official scanner_kb + live showcase stock."""
    ref = ref_date or datetime.now()
    date_iso = ref.strftime("%Y-%m-%d")
    date_dot = ref.strftime("%Y.%m.%d")

    kb_payload = scanner_kb.get_compact_kb_for_prompt(
        focus_preset_id=topic.get("preset_id"),
        focus_engine_ids=topic.get("engine_ids"),
    )
    body_chart_keys = [k for k in chart_urls.keys() if k != "chart_card"]
    context_payload = {
        "topic": topic,
        "content_type": topic.get("content_type"),
        "reference_date": date_iso,
        "scanner_kb": kb_payload,
        "showcase_stock": {
            "stock_code": stock_code,
            "stock_name": stock_name,
            "latest_trading_date": market_data.get("latest_trading_date"),
            "latest_close": market_data.get("latest_close"),
            "fluctuations_ratio": market_data.get("fluctuations_ratio"),
            "ict_smc": {
                "active_counts": ict_summary.get("active_counts"),
                "bollinger": ict_summary.get("bollinger"),
                "rsi": ict_summary.get("rsi"),
            },
            "quant_lab": ict_summary.get("quant_lab") or {},
        },
        "required_showcase_chart_keys": body_chart_keys,
    }

    kind_kor = "기능별 심층 활용 가이드" if topic.get("content_type") == "guide" else "투자자 페인포인트 해결형 칼럼"
    base_prompt = (
        f"아래 JSON 데이터를 바탕으로 DAJAVATA AI 차트 스캐너의 '{kind_kor}' 포스팅 JSON을 작성하세요.\n"
        f"- 주제 방향: {topic.get('angle')}\n"
        f"- 참고 제목 아이디어: {topic.get('title_seed')}\n"
        f"- `showcase_chart_paragraphs`에는 반드시 다음 키 각각에 대해 2문단씩 작성하세요: {body_chart_keys}\n"
        "- 시범 종목의 실제 종가와 연산 수치를 인용하되, 매수/매도 추천이나 수익 보장 표현을 절대 쓰지 마세요.\n"
        "- `scanner_kb`에 없는 버튼명·유료 기능·로그인 요구를 절대 지어내지 마세요.\n"
        "- 전체 본문은 공백 제외 3,200~4,500자 수준으로 충실하게 작성하세요.\n\n"
        f"```json\n{json.dumps(context_payload, ensure_ascii=False, indent=2)}\n```"
    )

    feedback = ""
    for attempt in range(max_quality_retries + 1):
        prompt = base_prompt if not feedback else f"{base_prompt}\n\n[이전 생성 결과 보완 지시]\n{feedback}"
        parsed, model_used, mode_used = _call_gemini_with_fallback(
            prompt, model_mode=model_mode, system_instruction=TOPIC_SYSTEM_INSTRUCTION
        )
        post = _assemble_topic_post(
            parsed=parsed,
            post_id=post_id,
            topic=topic,
            stock_code=stock_code,
            stock_name=stock_name,
            chart_urls=chart_urls,
            date_iso=date_iso,
            date_dot=date_dot,
        )
        try:
            metrics = validator.validate_post(post, check_quality=True)
            meta = {
                "model_used": model_used,
                "mode_used": mode_used,
                "content_type": topic.get("content_type"),
                "topic_id": topic.get("topic_id"),
                **metrics,
            }
            return post, meta
        except validator.ValidationError as exc:
            logger.warning("가이드/페인포인트 검증 실패 (시도 %d/%d): %s", attempt + 1, max_quality_retries + 1, exc)
            if attempt >= max_quality_retries:
                raise
            feedback = (
                f"직전 출력이 품질/정책 게이트에서 거절되었습니다: {exc}\n"
                "위 문제를 해결하여 공백 제외 3,200자 이상, 모든 시범 차트 해설 문단 포함, "
                "금지어·메타발언·이중번호 없는 완전한 JSON으로 다시 작성하세요."
            )

    raise RuntimeError("예기치 않은 생성 루프 종료")
