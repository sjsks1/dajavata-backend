#!/usr/bin/env python3
"""
DAJAVATA 실시간 속보 · 공시 와이어 (News & Disclosure Wire) 수집기
- Phase 1: 국내 속보(네이버 flashnews/mainnews, 구글뉴스 특징주/단독) + 미국 외신(CNBC/Google News US RSS + 한글 번역) + 국내 공시(OpenDART + 네이버 공시메모 폴백)
- Phase 2: 국내 4,200+ 종목 및 미국 주요 빅테크/S&P500 티커 자동 태깅 + 중요도(긴급/주요/일반) 및 리스크/재료 시그널 자동 분류
- Phase 3: 미국 SEC EDGAR 공식 무료 API (Form 4 내부자 거래 & 8-K 주요 공시) 통합
- 모든 결과는 data/, dajavata_backend/data/, dajavata/dist/data/ 3개 경로에 atomic 저장
"""

import os
import re
import json
import html
import time
import threading
import hashlib
import urllib.parse
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import requests

try:
    from dotenv import load_dotenv
    _ROOT = os.path.dirname(os.path.abspath(__file__))
    for _env_p in [os.path.join(_ROOT, ".env"), os.path.join(os.path.dirname(_ROOT), ".env")]:
        if os.path.exists(_env_p):
            load_dotenv(_env_p, override=False)
except Exception:
    pass

KST = timezone(timedelta(hours=9))
_NW_CACHE_LOCK = threading.Lock()
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BASE_DIR = os.path.dirname(SCRIPT_DIR) if os.path.basename(SCRIPT_DIR) == "dajavata_backend" else SCRIPT_DIR

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
}
SEC_HEADERS = {
    "User-Agent": "DAJAVATA Research Platform contact@dajavata.com",
    "Accept": "application/json",
}

# In-process translation cache to keep live Render API fast
_TRANSLATE_CACHE: Dict[str, str] = {}
_KR_UNIVERSE_CACHE: Optional[Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], List[str]]] = None

# Importance & Signal Keywords
RISK_KEYWORDS_KR = [
    "유상증자", "전환사채", "신주인수권부사채", "교환사채", "불성실공시", "거래정지", "상장폐지",
    "관리종목", "감자", "횡령", "배임", "압수수색", "적자전환", "하한가", "급락", "폭락",
    "블록딜", "오버행", "계약해지", "리콜", "파산", "부도",
]
RISK_KEYWORDS_US = [
    "bankruptcy", "plunge", "plunges", "tumbles", "slumps", "crash", "downgrade", "recall",
    "subpoena", "sec investigation", "fraud", "layoffs", "cuts guidance", "misses estimates",
    "warning", "tariff hike", "antitrust", "lawsuit",
]
HIGH_KEYWORDS_KR = [
    "[단독]", "단독]", "무상증자", "단일판매", "공급계약", "공개매수", "인수합병", "경영권",
    "세계 최초", "세계최초", "FDA", "임상 3상", "임상3상", "품목허가", "기술수출", "라이선스",
    "흑자전환", "사상 최대", "사상최대", "상한가", "대규모 수주", "FOMC", "연준", "파월",
    "기준금리", "금통위", "CPI", "PCE", "고용보고서", "비농업", "관세", "어닝 서프라이즈",
    "잠정실적", "실적 발표", "엔비디아", "삼성전자", "SK하이닉스",
]
HIGH_KEYWORDS_US = [
    "fomc", "federal reserve", "powell", "rate cut", "rate hike", "interest rate",
    "cpi", "inflation", "pce", "payrolls", "jobs report", "gdp", "tariff", "tariffs",
    "earnings", "beats estimates", "raises guidance", "guidance", "acquisition", "merger",
    "fda", "approval", "surges", "soars", "record high", "nvidia", "openai", "china ban",
]
MEDIUM_KEYWORDS_KR = [
    "[특징주]", "특징주]", "급등", "강세", "신고가", "수주", "계약", "영업이익", "어닝",
    "호실적", "자사주", "자기주식", "소각", "배당", "MOU", "업무협약", "양산", "특허",
    "정부", "정책", "승인", "임상", "AI", "HBM", "반도체", "로봇", "방산", "조선", "원전",
]
MEDIUM_KEYWORDS_US = [
    "rally", "rallies", "jumps", "gains", "upgrade", "price target", "buyback", "dividend",
    "stock split", "ipo", "semiconductor", "chip", "ai ", "cloud", "oil", "treasury",
    "yield", "dollar", "gold", "bitcoin", "apple", "tesla", "microsoft", "amazon", "meta",
    "alphabet", "google", "amd", "broadcom", "micron", "palantir", "eli lilly",
]

SKIP_DART_PATTERNS = [
    "증권발행실적보고서", "일괄신고추가서류", "기업설명회(IR)개최", "주주총회소집",
    "임원ㆍ주요주주특정증권등소유상황보고서", "주식등의대량보유상황보고서(일반)",
    "소유주식변동신고서", "감사보고서제출",
]

SEC_8K_ITEM_LABELS = {
    "1.01": "주요 계약 체결",
    "1.02": "주요 계약 해지",
    "1.05": "사이버보안 사고",
    "2.01": "자산 인수·매각 완료",
    "2.02": "분기·연간 실적 발표",
    "2.03": "직접 금융채무 발생",
    "2.05": "구조조정·비용 발생",
    "2.06": "자산 손상차손",
    "3.01": "상장폐지·규정 통지",
    "3.02": "미등록 주식 발행",
    "4.01": "회계법인 변경",
    "4.02": "재무제표 재작성",
    "5.01": "지배권 변동",
    "5.02": "임원·이사 선임/퇴임",
    "5.03": "정관·회계연도 변경",
    "5.07": "주주총회 투표 결과",
    "7.01": "공정공시(Reg FD)",
    "8.01": "기타 주요 공시",
    "9.01": "재무제표·첨부자료",
}

# Curated US major stocks/ETFs for instant ticker matching & SEC filtering
US_TICKER_ALIASES: List[Tuple[str, str, List[str]]] = [
    ("NVDA", "NVIDIA", ["nvidia", "엔비디아"]),
    ("AAPL", "Apple", ["apple", "애플", "iphone"]),
    ("MSFT", "Microsoft", ["microsoft", "마이크로소프트", "msft"]),
    ("AMZN", "Amazon", ["amazon", "아마존", "aws"]),
    ("GOOGL", "Alphabet", ["alphabet", "google", "알파벳", "구글"]),
    ("META", "Meta", ["meta platforms", "facebook", "메타", "페이스북"]),
    ("TSLA", "Tesla", ["tesla", "테슬라"]),
    ("AVGO", "Broadcom", ["broadcom", "브로드컴"]),
    ("TSM", "TSMC", ["tsmc", "taiwan semiconductor"]),
    ("AMD", "AMD", ["advanced micro devices", "amd"]),
    ("MU", "Micron", ["micron", "마이크론"]),
    ("INTC", "Intel", ["intel", "인텔"]),
    ("QCOM", "Qualcomm", ["qualcomm", "퀄컴"]),
    ("ARM", "Arm Holdings", ["arm holdings"]),
    ("ASML", "ASML", ["asml"]),
    ("TXN", "Texas Instruments", ["texas instruments"]),
    ("AMAT", "Applied Materials", ["applied materials"]),
    ("LRCX", "Lam Research", ["lam research"]),
    ("KLAC", "KLA", ["kla corp"]),
    ("SMCI", "Super Micro", ["super micro", "supermicro", "슈퍼마이크로"]),
    ("PLTR", "Palantir", ["palantir", "팔란티어"]),
    ("ORCL", "Oracle", ["oracle", "오라클"]),
    ("CRM", "Salesforce", ["salesforce", "세일즈포스"]),
    ("NOW", "ServiceNow", ["servicenow"]),
    ("ADBE", "Adobe", ["adobe", "어도비"]),
    ("NFLX", "Netflix", ["netflix", "넷플릭스"]),
    ("UBER", "Uber", ["uber", "우버"]),
    ("APP", "AppLovin", ["applovin"]),
    ("CRWD", "CrowdStrike", ["crowdstrike"]),
    ("PANW", "Palo Alto", ["palo alto networks"]),
    ("SNOW", "Snowflake", ["snowflake"]),
    ("LLY", "Eli Lilly", ["eli lilly", "일라이릴리", "일라이 릴리"]),
    ("NVO", "Novo Nordisk", ["novo nordisk", "노보노디스크"]),
    ("UNH", "UnitedHealth", ["unitedhealth"]),
    ("JNJ", "Johnson & Johnson", ["johnson & johnson"]),
    ("PFE", "Pfizer", ["pfizer", "화이자"]),
    ("MRK", "Merck", ["merck"]),
    ("ABBV", "AbbVie", ["abbvie"]),
    ("JPM", "JPMorgan", ["jpmorgan", "jp morgan", "jp모건"]),
    ("GS", "Goldman Sachs", ["goldman sachs", "골드만삭스"]),
    ("MS", "Morgan Stanley", ["morgan stanley", "모건스탠리"]),
    ("BAC", "Bank of America", ["bank of america"]),
    ("WFC", "Wells Fargo", ["wells fargo"]),
    ("C", "Citigroup", ["citigroup", "citibank"]),
    ("V", "Visa", ["visa inc"]),
    ("MA", "Mastercard", ["mastercard"]),
    ("BRK-B", "Berkshire Hathaway", ["berkshire hathaway", "버크셔"]),
    ("WMT", "Walmart", ["walmart", "월마트"]),
    ("COST", "Costco", ["costco", "코스트코"]),
    ("HD", "Home Depot", ["home depot"]),
    ("TGT", "Target", ["target corp"]),
    ("NKE", "Nike", ["nike", "나이키"]),
    ("SBUX", "Starbucks", ["starbucks", "스타벅스"]),
    ("MCD", "McDonald's", ["mcdonald"]),
    ("KO", "Coca-Cola", ["coca-cola"]),
    ("PEP", "PepsiCo", ["pepsico"]),
    ("DIS", "Disney", ["disney", "디즈니"]),
    ("XOM", "Exxon Mobil", ["exxon", "엑슨모빌"]),
    ("CVX", "Chevron", ["chevron", "셰브론"]),
    ("OXY", "Occidental", ["occidental"]),
    ("BA", "Boeing", ["boeing", "보잉"]),
    ("LMT", "Lockheed Martin", ["lockheed martin", "록히드"]),
    ("RTX", "RTX", ["raytheon"]),
    ("GE", "GE Aerospace", ["ge aerospace"]),
    ("CAT", "Caterpillar", ["caterpillar", "캐터필러"]),
    ("F", "Ford", ["ford motor"]),
    ("GM", "General Motors", ["general motors"]),
    ("RIVN", "Rivian", ["rivian", "리비안"]),
    ("COIN", "Coinbase", ["coinbase", "코인베이스"]),
    ("MSTR", "Strategy", ["microstrategy", "strategy inc"]),
    ("HOOD", "Robinhood", ["robinhood", "로빈후드"]),
    ("SOFI", "SoFi", ["sofi"]),
    ("RDDT", "Reddit", ["reddit", "레딧"]),
    ("IONQ", "IonQ", ["ionq", "아이온큐"]),
    ("RKLB", "Rocket Lab", ["rocket lab", "로켓랩"]),
    ("VST", "Vistra", ["vistra"]),
    ("CEG", "Constellation Energy", ["constellation energy"]),
    ("OKLO", "Oklo", ["oklo", "오클로"]),
    ("BABA", "Alibaba", ["alibaba", "알리바바"]),
    ("PDD", "PDD Holdings", ["pdd holdings", "temu"]),
    ("SPY", "S&P 500 ETF", ["s&p 500", "s&p500"]),
    ("QQQ", "Nasdaq 100 ETF", ["nasdaq 100", "나스닥 100", "나스닥100"]),
]
US_TICKER_NAME_MAP = {code: name for code, name, _ in US_TICKER_ALIASES}


def _safe_url(url: str) -> str:
    u = str(url or "").strip()
    if u.startswith("http://") or u.startswith("https://"):
        return u
    return ""


def _load_kr_universe() -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], List[str]]:
    global _KR_UNIVERSE_CACHE
    if _KR_UNIVERSE_CACHE is not None:
        return _KR_UNIVERSE_CACHE

    candidates = [
        os.path.join(BASE_DIR, "data", "all_stocks.json"),
        os.path.join(BASE_DIR, "dajavata_backend", "data", "all_stocks.json"),
        os.path.join(BASE_DIR, "dajavata", "dist", "data", "all_stocks.json"),
        os.path.join(SCRIPT_DIR, "data", "all_stocks.json"),
    ]
    name_map: Dict[str, Dict[str, Any]] = {}
    code_map: Dict[str, Dict[str, Any]] = {}
    for p in candidates:
        if not os.path.exists(p):
            continue
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            if not isinstance(data, list):
                continue
            for item in data:
                name = str(item.get("name") or "").strip()
                raw_code = str(item.get("code") or "").strip().upper()
                code = raw_code.zfill(6) if raw_code.isdigit() else raw_code
                if not name or len(name) < 2 or not re.fullmatch(r"[0-9][0-9A-Z]{5}", code):
                    continue
                is_etf = any(k in name for k in ("TIGER", "KODEX", "KBSTAR", "RISE", "ACE", "SOL", "ARIRANG", "PLUS", "HANARO", "ETN", "스팩", "우B"))
                info = {"code": code, "name": name, "market": "KR"}
                code_map[code] = info
                if not is_etf and len(name) >= 2:
                    name_map[name] = info
            break
        except Exception:
            continue

    generic_stop = {
        "대상", "우리", "한국", "동양", "현대", "남성", "신흥", "대원", "국보", "보해", "선진",
        "우진", "화천", "성신", "일성", "대한", "제일", "중앙", "서울", "부산", "대구", "인천",
        "광주", "동아", "삼양", "한일", "신라", "태양", "우주", "미래", "비전", "성공", "인수",
        "공시", "계약", "실적", "증시", "시장", "투자", "금융", "산업", "개발", "건설", "전자",
        "화학", "제약", "바이오", "테크", "홀딩스", "글로벌", "코리아", "파트너스", "캐피탈",
        "에셋", "리츠", "에너지", "파워", "시스템", "네트웍스", "미디어", "엔터", "푸드", "모터스",
        "지주", "상사", "물산", "통신", "증권", "은행", "보험", "카드", "저축", "조선", "해운",
        "항공", "철강", "금속", "기계", "소재", "부품", "장비", "반도체", "디스플레이", "배터리",
        "리더", "유니온", "노블", "프리미엄", "스탠다드", "스마트", "디지털", "사이언스", "솔루션",
    }
    names_sorted = sorted([n for n in name_map.keys() if n not in generic_stop and len(n) >= 2], key=len, reverse=True)
    _KR_UNIVERSE_CACHE = (name_map, code_map, names_sorted)
    return _KR_UNIVERSE_CACHE


def match_tickers(title: str, body: str = "", market_hint: str = "KR", explicit_tickers: Optional[List[Dict[str, str]]] = None) -> List[Dict[str, str]]:
    found: List[Dict[str, str]] = []
    seen = set()

    def _add(code: str, name: str, mkt: str):
        key = (mkt, code.upper())
        if key in seen or not code:
            return
        seen.add(key)
        found.append({"code": code, "name": name or code, "market": mkt})

    if explicit_tickers:
        for t in explicit_tickers:
            _add(str(t.get("code") or ""), str(t.get("name") or ""), str(t.get("market") or market_hint))

    text = f"{title} {body[:220]}"
    text_low = text.lower()

    # 1. Explicit 6-char KR codes inside parens like (005930) or alphanumeric (0091L0)
    name_map, code_map, names_sorted = _load_kr_universe()
    for m in re.findall(r"\(([0-9][0-9A-Z]{5})\)", text.upper()):
        if m in code_map:
            st = code_map[m]
            _add(st["code"], st["name"], "KR")

    # 2. Explicit US ticker notations like $NVDA or (NASDAQ: NVDA) or (NYSE: LLY)
    for m in re.findall(r"\$([A-Z]{1,5})\b", text):
        if m not in ("USD", "CEO", "CFO", "COO", "IPO", "ETF", "FED", "CPI", "GDP", "PCE", "SEC", "USA", "AI", "PC", "EV", "TV"):
            _add(m, US_TICKER_NAME_MAP.get(m, m), "US")
    for _, tk in re.findall(r"\((NASDAQ|NYSE|AMEX)\s*:\s*([A-Z]{1,5})\)", text, flags=re.I):
        tku = tk.upper()
        _add(tku, US_TICKER_NAME_MAP.get(tku, tku), "US")

    # 3. Curated US alias matching (works for both US headlines and KR headlines mentioning Nvidia/Tesla/etc.)
    for code, disp_name, aliases in US_TICKER_ALIASES:
        if len(found) >= 4:
            break
        hit = False
        for al in aliases:
            if al.isascii():
                if re.search(r"\b" + re.escape(al) + r"\b", text_low):
                    hit = True
                    break
            else:
                if al in text:
                    hit = True
                    break
        if not hit and len(code) >= 3 and re.search(r"\b" + re.escape(code) + r"\b", text):
            if code not in ("ARM", "APP", "NOW", "CAT", "RTX", "DIS", "COST"):
                hit = True
        if hit:
            _add(code, disp_name, "US")

    # 4. [v207 P2-15] KR stock name matching with longest-match span-masking & Hangul left-boundary for <=3-char names
    # Blocks false positives like "SK하이닉스" -> "이닉스", "전방산업" -> "전방", "릴레이" -> "레이", "알트코인" -> "알트"
    if len(found) < 4 and re.search(r"[가-힣]", text):
        masked_text = text
        _kr_ambig_stop = {"전방", "대상", "세방", "레이", "알트", "흥국", "대신", "국동", "성안", "신원", "동원"}
        for nm in names_sorted:
            if nm not in masked_text:
                continue
            if len(nm) <= 3 and re.fullmatch(r"[가-힣]+", nm):
                if nm in _kr_ambig_stop:
                    pat = r"(?<![가-힣A-Za-z])" + re.escape(nm) + r"(?=\s*\(|\s*주가|\s*실적|\s*공시|\s*상승|\s*급등|\s*하락)"
                else:
                    pat = r"(?<![가-힣])" + re.escape(nm) + r"(?![가-힣](?!(?:은|는|이|가|을|를|의|에|와|과|도|로|서|만|들)\b))"
                m = re.search(pat, masked_text)
                if not m:
                    continue
                masked_text = re.sub(pat, lambda _m: " " * (_m.end() - _m.start()), masked_text)
            elif len(nm) <= 3 and re.fullmatch(r"[A-Za-z]+", nm):
                # [v212 P2-12] Guard short ASCII KR group names (SK/LG/GS/DL/KT/HD) against English words (RISK/OLED) & composite names
                pat = r"(?<![A-Za-z가-힣])" + re.escape(nm) + r"(?![A-Za-z가-힣](?!(?:은|는|이|가|을|를|의|에|와|과|도|로|서|만|들)\b))"
                if not re.search(pat, masked_text):
                    continue
                masked_text = re.sub(pat, lambda _m: " " * (_m.end() - _m.start()), masked_text)
            else:
                if nm not in masked_text:
                    continue
                # [v212 P2-12] Mask ALL occurrences so 2nd "SK하이닉스" in body cannot leak "SK" or "이닉스"
                masked_text = masked_text.replace(nm, " " * len(nm))
            st = name_map[nm]
            _add(st["code"], st["name"], "KR")
            if len(found) >= 4:
                break

    return found[:4]


def classify_importance(title: str, title_orig: str = "", body: str = "", kind: str = "news") -> Tuple[str, str, str]:
    """Return (importance: high|medium|normal, signal: risk|catalyst|macro|disclosure|normal, badge_label)."""
    combined_kr = f"{title} {body[:120]}"
    combined_en = f"{title_orig} {body[:180]}".lower()

    # Check risk first
    for kw in RISK_KEYWORDS_KR:
        if kw in title:
            return "high", "risk", f"주의 · {kw}"
    for kw in RISK_KEYWORDS_US:
        if kw in title_orig.lower():
            return "high", "risk", "주의 · 리스크"

    # Check high-impact catalyst / macro
    for kw in HIGH_KEYWORDS_KR:
        if kw in title:
            sig = "macro" if kw in ("FOMC", "연준", "파월", "기준금리", "금통위", "CPI", "PCE", "고용보고서", "비농업", "관세") else "catalyst"
            return "high", sig, f"핵심 · {kw.strip('[]')}"
    for kw in HIGH_KEYWORDS_US:
        if kw in title_orig.lower():
            sig = "macro" if kw in ("fomc", "federal reserve", "powell", "rate cut", "rate hike", "interest rate", "cpi", "inflation", "pce", "payrolls", "jobs report", "gdp", "tariff", "tariffs") else "catalyst"
            return "high", sig, "핵심 · 거시/속보" if sig == "macro" else "핵심 · 주요재료"

    # SEC 8-K high-impact items
    if kind == "sec_8k":
        if any(k in combined_kr for k in ("실적 발표", "주요 계약", "인수·매각", "지배권", "재무제표 재작성", "상장폐지")):
            return "high", "disclosure", "SEC 8-K 핵심"
        return "medium", "disclosure", "SEC 8-K 공시"
    if kind == "sec_form4":
        return "medium", "disclosure", "SEC 내부자 Form 4"
    if kind == "dart":
        for kw in HIGH_KEYWORDS_KR:
            if kw in combined_kr:
                return "high", "disclosure", f"DART 핵심 · {kw.strip('[]')}"
        return "medium", "disclosure", "DART 전자공시"

    # Medium signals
    for kw in MEDIUM_KEYWORDS_KR:
        if kw in title:
            return "medium", "catalyst", f"주요 · {kw.strip('[]')}"
    for kw in MEDIUM_KEYWORDS_US:
        if kw in combined_en:
            return "medium", "catalyst", "주요 외신"

    return "normal", "normal", "실시간 속보"


def _norm_dedup_key(title: str) -> str:
    clean = re.sub(r"\[.*?\]|\(.*?\)|<.*?>|['\"‘’“”….,·\-—:/|!?]", " ", title or "")
    toks = [t.lower() for t in clean.split() if len(t) > 1]
    return "".join(toks[:7])


def _preload_translate_cache_from_static() -> None:
    if _TRANSLATE_CACHE:
        return
    for p in [
        os.path.join(BASE_DIR, "data", "news_wire_cache.json"),
        os.path.join(BASE_DIR, "dajavata_backend", "data", "news_wire_cache.json"),
        os.path.join(BASE_DIR, "dajavata", "dist", "data", "news_wire_cache.json"),
        os.path.join(SCRIPT_DIR, "data", "news_wire_cache.json"),
    ]:
        if not os.path.exists(p):
            continue
        try:
            with open(p, "r", encoding="utf-8") as f:
                d = json.load(f)
            for it in d.get("items") or []:
                orig = str(it.get("titleOrig") or "").strip()
                ko = str(it.get("title") or "").strip()
                if orig and ko and orig != ko and re.search(r"[가-힣]", ko):
                    _TRANSLATE_CACHE[orig] = ko
            break
        except Exception:
            continue


def translate_en_to_ko_batch(texts: List[str]) -> List[str]:
    """Fast batched English -> Korean translation with dual endpoints (gtx + clients5) and cache."""
    if not texts:
        return []
    _preload_translate_cache_from_static()
    out = list(texts)
    missing_idx = []
    for i, t in enumerate(texts):
        t_clean = (t or "").strip()
        if not t_clean:
            continue
        if t_clean in _TRANSLATE_CACHE:
            out[i] = _TRANSLATE_CACHE[t_clean]
        else:
            missing_idx.append(i)

    from http.cookiejar import DefaultCookiePolicy
    tr_sess = requests.Session()
    tr_sess.cookies.set_policy(DefaultCookiePolicy(allowed_domains=[]))
    tr_sess.headers.update(HEADERS)

    def _call_translate(text_payload: str) -> str:
        enc = urllib.parse.quote(text_payload)
        # 1) Primary: clients5 dict-chrome-ex (works reliably even on cloud IPs)
        try:
            u1 = f"https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=ko&q={enc}"
            r1 = tr_sess.get(u1, timeout=6)
            if r1.ok:
                j1 = r1.json()
                if isinstance(j1, list) and j1 and isinstance(j1[0], str):
                    return j1[0]
                if isinstance(j1, list) and j1 and isinstance(j1[0], list) and j1[0]:
                    return str(j1[0][0])
        except Exception:
            pass
        # 2) Secondary: translate.googleapis.com gtx
        try:
            u2 = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t&q={enc}"
            r2 = tr_sess.get(u2, timeout=6)
            if r2.ok:
                arr = r2.json()
                return "".join(seg[0] for seg in (arr[0] or []) if seg and seg[0])
        except Exception:
            pass
        return ""

    CHUNK = 6
    chunks = [missing_idx[start:start + CHUNK] for start in range(0, len(missing_idx), CHUNK)]

    def _run_chunk(idxs: List[int]) -> List[Tuple[int, str]]:
        res_pairs: List[Tuple[int, str]] = []
        # [v161 P1-25 / v165 P1-17] Pace requests & use numbered delimiters [0] ... to avoid Google 429 bursts
        batch_lines = [f"[{k}] {texts[i].replace(chr(10), ' ').strip()}" for k, i in enumerate(idxs)]
        joined = "\n".join(batch_lines)
        matched_map: Dict[int, str] = {}
        try:
            translated_full = _call_translate(joined)
            if not translated_full or not re.search(r"[가-힣]", translated_full):
                time.sleep(0.35)
                translated_full = _call_translate(joined)
            if translated_full:
                for ln in translated_full.split("\n"):
                    m_num = re.match(r"^\s*\[\s*(\d+)\s*\]\s*(.+)$", ln.strip())
                    if m_num:
                        k_num = int(m_num.group(1))
                        ko_val = m_num.group(2).strip()
                        if 0 <= k_num < len(idxs) and ko_val:
                            matched_map[idxs[k_num]] = ko_val
                # Fallback if delimiter stripped cleanly into exact line count
                if len(matched_map) < len(idxs):
                    raw_lines = [re.sub(r"^\s*\[\s*\d+\s*\]\s*", "", ln.strip()) for ln in translated_full.split("\n") if ln.strip()]
                    if len(raw_lines) == len(idxs):
                        for idx_pos, ko_text in zip(idxs, raw_lines):
                            if idx_pos not in matched_map and ko_text:
                                matched_map[idx_pos] = ko_text
            # Paced single-item retry for any headline still missing Korean translation (max_workers=2 prevents 429 cascade)
            unresolved = [idx_pos for idx_pos in idxs if idx_pos not in matched_map or not re.search(r"[가-힣]", matched_map[idx_pos])]
            for idx_pos in unresolved:
                try:
                    time.sleep(0.2)
                    ko1 = (_call_translate(texts[idx_pos].strip()) or "").strip()
                    if ko1 and re.search(r"[가-힣]", ko1):
                        matched_map[idx_pos] = ko1
                except Exception:
                    pass
            for idx_pos in idxs:
                if idx_pos in matched_map and re.search(r"[가-힣]", matched_map[idx_pos]):
                    res_pairs.append((idx_pos, matched_map[idx_pos]))
        except Exception as e:
            print(f"[Translate] batch error: {e}")
        return res_pairs

    try:
        if chunks:
            with ThreadPoolExecutor(max_workers=min(2, len(chunks))) as ex_tr:
                for pairs in ex_tr.map(_run_chunk, chunks):
                    with _NW_CACHE_LOCK:
                        for idx_pos, ko_text in pairs:
                            if len(_TRANSLATE_CACHE) >= 2000:
                                for old_k in list(_TRANSLATE_CACHE.keys())[:400]:
                                    _TRANSLATE_CACHE.pop(old_k, None)
                            _TRANSLATE_CACHE[texts[idx_pos].strip()] = ko_text
                            out[idx_pos] = ko_text
    finally:
        try:
            tr_sess.close()
        except Exception:
            pass
    return out


def fetch_naver_kr_news() -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    endpoints = [
        ("https://m.stock.naver.com/front-api/news/category?category=flashnews&page=1&pageSize=35", "속보"),
        ("https://m.stock.naver.com/front-api/news/category?category=mainnews&page=1&pageSize=25", "주요뉴스"),
    ]
    for url, sub_cat in endpoints:
        try:
            r = requests.get(url, headers=HEADERS, timeout=6)
            if not r.ok:
                continue
            items = r.json().get("result") or []
            for it in items:
                art_id = str(it.get("articleId") or "").strip()
                off_id = str(it.get("officeId") or "").strip()
                title = html.unescape(it.get("titleFull") or it.get("title") or "").strip()
                body = html.unescape(it.get("body") or "").strip()
                if not title:
                    continue
                office_name = str(it.get("officeName") or "네이버금융").strip()
                dt_raw = str(it.get("datetime") or "").strip()
                if len(dt_raw) == 14 and dt_raw.isdigit():
                    dt_obj = datetime.strptime(dt_raw, "%Y%m%d%H%M%S").replace(tzinfo=KST)
                else:
                    dt_obj = datetime.now(KST)

                origin_url = f"https://n.news.naver.com/mnews/article/{off_id}/{art_id}" if (off_id and art_id) else "https://finance.naver.com/news/"
                imp, sig, badge = classify_importance(title, "", body, "news")
                tickers = match_tickers(title, body, "KR")

                results.append({
                    "id": f"kr_nv_{off_id}_{art_id}" if (off_id and art_id) else "kr_nv_" + hashlib.md5(title.encode()).hexdigest()[:10],
                    "market": "KR",
                    "kind": "news",
                    "subCategory": sub_cat,
                    "importance": imp,
                    "signal": sig,
                    "badge": badge,
                    "title": title,
                    "titleOrig": "",
                    "summary": body[:240],
                    "source": office_name,
                    "url": _safe_url(origin_url),
                    "publishedAt": dt_obj.strftime("%Y-%m-%d %H:%M:%S"),
                    "publishedTs": int(dt_obj.timestamp()),
                    "tickers": tickers,
                })
        except Exception as e:
            print(f"[NaverKR] error ({sub_cat}): {e}")
    return results


def fetch_google_kr_rss() -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    queries = [
        ('"[특징주]" OR "[단독]" 증시 when:1d', "특징주·단독"),
        ('("공급계약" OR "무상증자" OR "공개매수" OR "임상" OR "상한가") 주식 when:1d', "핵심재료"),
    ]
    for q, sub_cat in queries:
        try:
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl=ko&gl=KR&ceid=KR:ko"
            r = requests.get(url, headers=HEADERS, timeout=7)
            if not r.ok:
                continue
            root = ET.fromstring(r.content)
            for item in root.findall(".//item")[:20]:
                raw_title = html.unescape((item.findtext("title") or "").strip())
                if not raw_title:
                    continue
                src_el = item.find("source")
                source_name = (src_el.text or "").strip() if src_el is not None else "언론사"
                if source_name and f" - {source_name}" in raw_title:
                    title = raw_title.rsplit(f" - {source_name}", 1)[0].strip()
                elif " - " in raw_title:
                    parts = raw_title.rsplit(" - ", 1)
                    title = parts[0].strip()
                    if source_name == "언론사":
                        source_name = parts[1].strip()
                else:
                    title = raw_title
                link = _safe_url((item.findtext("link") or "").strip())
                pub_raw = (item.findtext("pubDate") or "").strip()
                try:
                    dt_obj = parsedate_to_datetime(pub_raw).astimezone(KST)
                except Exception:
                    dt_obj = datetime.now(KST)

                imp, sig, badge = classify_importance(title, "", "", "news")
                tickers = match_tickers(title, "", "KR")
                uid = "kr_gn_" + hashlib.md5(title.encode("utf-8")).hexdigest()[:10]
                results.append({
                    "id": uid,
                    "market": "KR",
                    "kind": "news",
                    "subCategory": sub_cat,
                    "importance": imp,
                    "signal": sig,
                    "badge": badge,
                    "title": title,
                    "titleOrig": "",
                    "summary": "",
                    "source": source_name or "구글뉴스",
                    "url": link,
                    "publishedAt": dt_obj.strftime("%Y-%m-%d %H:%M:%S"),
                    "publishedTs": int(dt_obj.timestamp()),
                    "tickers": tickers,
                })
        except Exception as e:
            print(f"[GoogleKR] error ({sub_cat}): {e}")
    return results


def fetch_naver_disclosure_fallback() -> List[Dict[str, Any]]:
    """Keyless KR disclosure fallback using Naver Finance 공시·메모 (section_id3=406)."""
    results: List[Dict[str, Any]] = []
    try:
        url = "https://finance.naver.com/news/news_list.naver?mode=LSS3D&section_id=101&section_id2=258&section_id3=406"
        r = requests.get(url, headers=HEADERS, timeout=7)
        if not r.ok:
            return results
        text = r.content.decode("cp949", errors="ignore")
        # Extract blocks of articleSubject + articleSummary
        blocks = re.findall(
            r'<dd class="articleSubject">\s*<a href="([^"]+)"[^>]*title="([^"]+)"[^>]*>.*?</a>\s*</dd>\s*<dd class="articleSummary">(.*?)</dd>',
            text,
            flags=re.S,
        )
        for href, raw_title, summ_html in blocks[:30]:
            title = html.unescape(raw_title).strip()
            if not title or any(p in title for p in SKIP_DART_PATTERNS):
                continue
            press_m = re.search(r'<span class="press">([^<]+)</span>', summ_html)
            wdate_m = re.search(r'<span class="wdate">([^<]+)</span>', summ_html)
            press = html.unescape(press_m.group(1)).strip() if press_m else "공시·메모"
            wdate_str = wdate_m.group(1).strip() if wdate_m else ""
            # Strip HTML tags for summary
            summary_clean = re.sub(r"<span class=\"press\">.*$", "", summ_html, flags=re.S)
            summary_clean = html.unescape(re.sub(r"<[^>]+>", " ", summary_clean)).strip()
            summary_clean = re.sub(r"\s+", " ", summary_clean)[:220]

            try:
                dt_obj = datetime.strptime(wdate_str, "%Y-%m-%d %H:%M").replace(tzinfo=KST)
            except Exception:
                dt_obj = datetime.now(KST)

            full_url = "https://finance.naver.com" + html.unescape(href) if href.startswith("/") else html.unescape(href)
            # Convert to mobile readable n.news.naver.com if article_id & office_id present
            m_art = re.search(r"article_id=(\d+)", full_url)
            m_off = re.search(r"office_id=(\d+)", full_url)
            if m_art and m_off:
                full_url = f"https://n.news.naver.com/mnews/article/{m_off.group(1)}/{m_art.group(1)}"

            imp, sig, badge = classify_importance(title, "", summary_clean, "dart")
            tickers = match_tickers(title, summary_clean, "KR")
            results.append({
                "id": "kr_disc_" + hashlib.md5(title.encode("utf-8")).hexdigest()[:10],
                "market": "KR",
                "kind": "dart",
                "subCategory": "국내 공시",
                "importance": imp,
                "signal": sig,
                "badge": badge,
                "title": title,
                "titleOrig": "",
                "summary": summary_clean,
                "source": f"공시 · {press}",
                "url": _safe_url(full_url),
                "publishedAt": dt_obj.strftime("%Y-%m-%d %H:%M:%S"),
                "publishedTs": int(dt_obj.timestamp()),
                "tickers": tickers,
            })
    except Exception as e:
        print(f"[NaverDisclosure] error: {e}")

    # Secondary keyless disclosure fallback (works reliably from overseas Render/GitHub IPs)
    if len(results) < 10:
        try:
            q = '("단일판매" OR "공급계약" OR "유상증자" OR "자기주식" OR "잠정실적" OR "전환사채" OR "무상증자") 공시 when:2d'
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl=ko&gl=KR&ceid=KR:ko"
            r = requests.get(url, headers=HEADERS, timeout=7)
            if r.ok:
                root = ET.fromstring(r.content)
                for item in root.findall(".//item")[:22]:
                    raw_title = html.unescape((item.findtext("title") or "").strip())
                    if not raw_title:
                        continue
                    src_el = item.find("source")
                    source_name = (src_el.text or "").strip() if src_el is not None else "공시속보"
                    # [v165 P1-17] Exclude blog/opinion platforms & require real disclosure keyword in title
                    if any(bp in source_name for bp in ("브런치", "티스토리", "블로그", "brunch", "tistory")):
                        continue
                    title = raw_title.rsplit(f" - {source_name}", 1)[0].strip() if (source_name and f" - {source_name}" in raw_title) else raw_title
                    if not any(dk in title for dk in ("공시", "단일판매", "공급계약", "유상증자", "무상증자", "자기주식", "잠정실적", "전환사채", "배당", "공개매수", "합병", "분할")):
                        continue
                    link = _safe_url((item.findtext("link") or "").strip())
                    pub_raw = (item.findtext("pubDate") or "").strip()
                    try:
                        dt_obj = parsedate_to_datetime(pub_raw).astimezone(KST)
                    except Exception:
                        dt_obj = datetime.now(KST)
                    imp, sig, badge = classify_importance(title, "", "", "dart")
                    tickers = match_tickers(title, "", "KR")
                    results.append({
                        "id": "kr_gdisc_" + hashlib.md5(title.encode("utf-8")).hexdigest()[:10],
                        "market": "KR",
                        "kind": "dart",
                        "subCategory": "국내 공시속보",
                        "importance": imp,
                        "signal": sig,
                        "badge": badge,
                        "title": f"[공시] {title}" if not title.startswith("[") else title,
                        "titleOrig": "",
                        "summary": "",
                        "source": f"공시 · {source_name}",
                        "url": link,
                        "publishedAt": dt_obj.strftime("%Y-%m-%d %H:%M:%S"),
                        "publishedTs": int(dt_obj.timestamp()),
                        "tickers": tickers,
                    })
        except Exception as e:
            print(f"[GoogleDisclosure] error: {e}")
    return results


def fetch_kr_dart_disclosures() -> List[Dict[str, Any]]:
    """Fetch KOSPI/KOSDAQ official disclosures via OpenDART (primary) + Naver 공시메모 (fallback)."""
    api_key = (os.getenv("DART_API_KEY") or "").strip()
    results: List[Dict[str, Any]] = []
    if api_key:
        now_kst = datetime.now(KST)
        # [v165 P1-17] 5-day OpenDART lookback survives 3-4 day holiday weekends without falling back to noisy RSS
        bgn_de = (now_kst - timedelta(days=5)).strftime("%Y%m%d")
        today_ymd = now_kst.strftime("%Y%m%d")
        for corp_cls, market_label in [("Y", "KOSPI"), ("K", "KOSDAQ")]:
            try:
                url = (
                    f"https://opendart.fss.or.kr/api/list.json"
                    f"?crtfc_key={api_key}&bgn_de={bgn_de}&corp_cls={corp_cls}&page_count=35"
                )
                r = requests.get(url, headers=HEADERS, timeout=6)
                if not r.ok:
                    continue
                data = r.json()
                for idx, row in enumerate(data.get("list") or []):
                    report_nm = (row.get("report_nm") or "").strip()
                    if not report_nm or any(pat in report_nm for pat in SKIP_DART_PATTERNS):
                        continue
                    corp_name = (row.get("corp_name") or "").strip()
                    stock_code = (row.get("stock_code") or "").strip().zfill(6)
                    rcept_no = (row.get("rcept_no") or "").strip()
                    rcept_dt = (row.get("rcept_dt") or "").strip()
                    flr_nm = (row.get("flr_nm") or corp_name).strip()

                    title = f"[DART] {corp_name} — {report_nm}"
                    dart_url = f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={rcept_no}"
                    if len(rcept_dt) == 8 and rcept_dt.isdigit():
                        # Preserve order within same day using slight minute offset
                        base_dt = datetime.strptime(rcept_dt, "%Y%m%d").replace(tzinfo=KST)
                        if rcept_dt == today_ymd:
                            dt_obj = min(now_kst, now_kst - timedelta(minutes=idx * 2))
                        else:
                            dt_obj = base_dt.replace(hour=17, minute=max(0, 55 - idx))
                    else:
                        dt_obj = now_kst

                    imp, sig, badge = classify_importance(title, "", report_nm, "dart")
                    exp = [{"code": stock_code, "name": corp_name, "market": "KR"}] if (stock_code and stock_code != "000000") else []
                    tickers = match_tickers(corp_name, report_nm, "KR", explicit_tickers=exp)
                    results.append({
                        "id": f"kr_dart_{rcept_no}",
                        "market": "KR",
                        "kind": "dart",
                        "subCategory": f"DART {market_label}",
                        "importance": imp,
                        "signal": sig,
                        "badge": badge,
                        "title": title,
                        "titleOrig": "",
                        "summary": f"제출인: {flr_nm} · 시장: {market_label} · 접수번호: {rcept_no}",
                        "source": f"DART 전자공시 ({market_label})",
                        "url": _safe_url(dart_url),
                        "publishedAt": dt_obj.strftime("%Y-%m-%d %H:%M:%S"),
                        "publishedTs": int(dt_obj.timestamp()),
                        "tickers": tickers,
                    })
            except Exception as e:
                print(f"[OpenDART] error ({corp_cls}): {type(e).__name__}")

    # Always supplement or fall back with Naver 공시·메모 if OpenDART returned few/no items
    if len(results) < 12:
        results.extend(fetch_naver_disclosure_fallback())
    return results


def fetch_us_breaking_news() -> List[Dict[str, Any]]:
    """Fetch US breaking financial news from CNBC RSS & Google News US Markets RSS and translate titles to Korean."""
    raw_items: List[Dict[str, Any]] = []
    feeds = [
        ("https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114", "CNBC", "속보"),
        ("https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664", "CNBC Markets", "증시"),
        (
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote("(stock market OR Federal Reserve OR earnings OR Nvidia OR Apple OR Tesla OR tariff) when:1d")
            + "&hl=en-US&gl=US&ceid=US:en",
            "Google News US",
            "미국 외신",
        ),
    ]
    seen_orig = set()
    for url, default_src, sub_cat in feeds:
        try:
            r = requests.get(url, headers=HEADERS, timeout=7)
            if not r.ok:
                continue
            root = ET.fromstring(r.content)
            for item in root.findall(".//item")[:22]:
                orig_title = html.unescape((item.findtext("title") or "").strip())
                if not orig_title:
                    continue
                src_el = item.find("source")
                source_name = (src_el.text or "").strip() if src_el is not None and src_el.text else default_src
                if default_src == "Google News US" and source_name and f" - {source_name}" in orig_title:
                    orig_title = orig_title.rsplit(f" - {source_name}", 1)[0].strip()

                dk = _norm_dedup_key(orig_title)
                if not dk or dk in seen_orig:
                    continue
                seen_orig.add(dk)

                desc_raw = html.unescape((item.findtext("description") or "").strip())
                desc_clean = re.sub(r"<[^>]+>", " ", desc_raw)
                desc_clean = re.sub(r"\s+", " ", desc_clean).strip()[:220]
                if desc_clean.lower().startswith(orig_title.lower()[:30]):
                    desc_clean = ""

                link = _safe_url((item.findtext("link") or "").strip())
                pub_raw = (item.findtext("pubDate") or "").strip()
                try:
                    dt_obj = parsedate_to_datetime(pub_raw).astimezone(KST)
                except Exception:
                    dt_obj = datetime.now(KST)

                raw_items.append({
                    "orig_title": orig_title,
                    "desc": desc_clean,
                    "source": source_name,
                    "sub_cat": sub_cat,
                    "url": link,
                    "dt_obj": dt_obj,
                })
        except Exception as e:
            print(f"[USNews] error ({default_src}): {e}")

    # Sort newest first and cap at 42 before translating to stay ultra-fast (<2s)
    raw_items.sort(key=lambda x: x["dt_obj"].timestamp(), reverse=True)
    raw_items = raw_items[:42]

    orig_titles = [x["orig_title"] for x in raw_items]
    ko_titles = translate_en_to_ko_batch(orig_titles)

    results: List[Dict[str, Any]] = []
    for item, ko_title in zip(raw_items, ko_titles):
        orig = item["orig_title"]
        title_ko = ko_title if ko_title and ko_title != orig else orig
        imp, sig, badge = classify_importance(title_ko, orig, item["desc"], "news")
        tickers = match_tickers(f"{title_ko} {orig}", item["desc"], "US")
        uid = "us_news_" + hashlib.md5(orig.encode("utf-8")).hexdigest()[:10]
        results.append({
            "id": uid,
            "market": "US",
            "kind": "news",
            "subCategory": item["sub_cat"],
            "importance": imp,
            "signal": sig,
            "badge": badge,
            "title": title_ko,
            "titleOrig": orig,
            "summary": item["desc"],
            "source": item["source"],
            "url": item["url"],
            "publishedAt": item["dt_obj"].strftime("%Y-%m-%d %H:%M:%S"),
            "publishedTs": int(item["dt_obj"].timestamp()),
            "tickers": tickers,
        })
    return results


def _parse_sec_display_name(display_names: List[str], form: str) -> Tuple[str, str, str]:
    """Extract (company_name, ticker, insider_name) from SEC EFTS display_names list."""
    company = ""
    ticker = ""
    insider = ""
    for dn in display_names or []:
        s = str(dn or "").strip()
        # Pattern: "APPLE INC.  (AAPL)  (CIK 0000320193)"
        m = re.match(r"^(.*?)\s+\(([A-Z][A-Z0-9.\-]{0,5}(?:,\s*[A-Z0-9.\-]+)*)\)\s+\(CIK", s)
        if m:
            company = m.group(1).strip()
            ticker = m.group(2).split(",")[0].strip().upper()
            continue
        m_cik = re.match(r"^(.*?)\s+\(CIK", s)
        if m_cik:
            nm = m_cik.group(1).strip()
            if form == "4" and not insider:
                insider = nm
            elif not company:
                company = nm
    if not company and insider:
        company = insider
        insider = ""
    return company, ticker, insider


def _fmt_usd_compact(amount: float) -> str:
    if amount >= 1_000_000:
        return f"${amount / 1_000_000:.2f}M"
    if amount >= 1_000:
        return f"${amount / 1_000:.1f}K"
    return f"${amount:,.0f}"


_FORM4_XML_CACHE: Dict[str, Dict[str, Any]] = {}


def _enrich_sec_form4_xml(item: Dict[str, Any]) -> None:
    """Parse SEC Form 4 XML (with immutable in-memory cache & fallback CIK URLs) to distinguish Code P buys vs Code S sales."""
    xml_urls = item.pop("_xml_urls", None) or []
    legacy_url = item.pop("_xml_url", "")
    if legacy_url and legacy_url not in xml_urls:
        xml_urls.insert(0, legacy_url)
    if not xml_urls:
        return
    try:
        parsed = None
        for u in xml_urls:
            if u in _FORM4_XML_CACHE:
                parsed = _FORM4_XML_CACHE[u]
                break
        if parsed is None:
            raw_xml_bytes = None
            hit_url = ""
            for u in xml_urls:
                try:
                    time.sleep(0.15)
                    r = requests.get(u, headers=SEC_HEADERS, timeout=5.0)
                    if r.ok and len(r.content) >= 100 and b"<ownershipDocument" in r.content[:600]:
                        raw_xml_bytes = r.content
                        hit_url = u
                        break
                except Exception:
                    continue
            if not raw_xml_bytes:
                return
            root = ET.fromstring(raw_xml_bytes)
            role = (root.findtext(".//officerTitle") or "").strip()
            if not role:
                if (root.findtext(".//isDirector") or "").strip().lower() in ("1", "true"):
                    role = "Director"
                elif (root.findtext(".//isTenPercentOwner") or "").strip().lower() in ("1", "true"):
                    role = "10% Owner"

            buy_shares = 0.0
            buy_usd = 0.0
            sell_shares = 0.0
            sell_usd = 0.0
            for tx in root.findall(".//nonDerivativeTransaction"):
                code = (tx.findtext(".//transactionCode") or "").strip().upper()
                try:
                    sh = float((tx.findtext(".//transactionShares/value") or "0").replace(",", ""))
                except ValueError:
                    sh = 0.0
                try:
                    px = float((tx.findtext(".//transactionPricePerShare/value") or "0").replace(",", ""))
                except ValueError:
                    px = 0.0
                if code == "P" and sh > 0:
                    buy_shares += sh
                    buy_usd += sh * px
                elif code == "S" and sh > 0:
                    sell_shares += sh
                    sell_usd += sh * px
            parsed = {
                "role": role,
                "buy_shares": buy_shares,
                "buy_usd": buy_usd,
                "sell_shares": sell_shares,
                "sell_usd": sell_usd,
            }
            with _NW_CACHE_LOCK:
                if len(_FORM4_XML_CACHE) > 400:
                    _FORM4_XML_CACHE.clear()
                _FORM4_XML_CACHE[hit_url or xml_urls[0]] = parsed

        role = parsed["role"]
        buy_shares = parsed["buy_shares"]
        buy_usd = parsed["buy_usd"]
        sell_shares = parsed["sell_shares"]
        sell_usd = parsed["sell_usd"]

        tk = (item.get("tickers") or [{}])[0]
        ticker = tk.get("code", "")
        disp_company = tk.get("name", ticker)
        role_tag = f" {role}" if role else ""

        if buy_shares > 0:
            amt_str = f" {_fmt_usd_compact(buy_usd)}" if buy_usd > 0 else ""
            item["insiderMeta"] = {
                "action": "BUY",
                "amountUsd": round(buy_usd, 2),
                "shares": int(round(buy_shares)),
                "role": role or "내부자",
            }
            item["importance"] = "high"
            item["signal"] = "catalyst"
            item["badge"] = f"🟢 내부자 직접매수{amt_str}"
            item["title"] = f"[SEC 내부자 매수] {disp_company} ({ticker}){role_tag} 장내 직접매수{amt_str} ({int(round(buy_shares)):,}주)"
            item["summary"] = (
                f"미국 SEC Form 4 Code P(장내 현금 매수) · 직책: {role or '임원/주요주주'} · "
                f"매입수량: {int(round(buy_shares)):,}주"
                + (f" · 추정금액: {_fmt_usd_compact(buy_usd)}" if buy_usd > 0 else "")
            )
        elif sell_shares > 0:
            amt_str = f" {_fmt_usd_compact(sell_usd)}" if sell_usd > 0 else ""
            item["insiderMeta"] = {
                "action": "SELL",
                "amountUsd": round(sell_usd, 2),
                "shares": int(round(sell_shares)),
                "role": role or "내부자",
            }
            item["badge"] = f"SEC 내부자 매도{amt_str}"
            item["title"] = f"[SEC 내부자 매도] {disp_company} ({ticker}){role_tag} 장내 매도{amt_str} ({int(round(sell_shares)):,}주)"
            item["summary"] = (
                f"미국 SEC Form 4 Code S(장내 매도) · 직책: {role or '임원/주요주주'} · "
                f"매도수량: {int(round(sell_shares)):,}주"
                + (f" · 추정금액: {_fmt_usd_compact(sell_usd)}" if sell_usd > 0 else "")
            )
        else:
            item["insiderMeta"] = {
                "action": "OTHER",
                "amountUsd": 0.0,
                "shares": 0,
                "role": role or "내부자",
            }
            if role:
                item["summary"] = f"직책: {role} · " + (item.get("summary") or "")
    except Exception:
        pass


def fetch_sec_edgar_filings() -> List[Dict[str, Any]]:
    """Fetch recent US SEC EDGAR Form 8-K (material events) and Form 4 (insider trading + XML Code P buy parsing)."""
    results: List[Dict[str, Any]] = []
    now_kst = datetime.now(KST)
    start_dt = (now_kst - timedelta(days=7)).strftime("%Y-%m-%d")
    end_dt = (now_kst + timedelta(days=1)).strftime("%Y-%m-%d")

    mega_q = urllib.parse.quote(
        '"NVDA" OR "AAPL" OR "MSFT" OR "TSLA" OR "AMZN" OR "META" OR "GOOGL" OR "AMD" '
        'OR "AVGO" OR "MU" OR "PLTR" OR "LLY" OR "NFLX" OR "ORCL" OR "COIN" OR "JPM" OR "INTC" OR "UBER"'
    )
    queries = [
        (f"https://efts.sec.gov/LATEST/search-index?q={mega_q}&forms=8-K,4&dateRange=custom&startdt={start_dt}&enddt={end_dt}&from=0&size=35", True),
        (f"https://efts.sec.gov/LATEST/search-index?forms=8-K&dateRange=custom&startdt={start_dt}&enddt={end_dt}&from=0&size=25", False),
        (f"https://efts.sec.gov/LATEST/search-index?forms=4&dateRange=custom&startdt={start_dt}&enddt={end_dt}&from=0&size=40", False),
    ]

    def _fetch_sec_query(q_pair: Tuple[str, bool]) -> Tuple[List[Dict[str, Any]], bool]:
        u, is_m = q_pair
        try:
            resp = requests.get(u, headers=SEC_HEADERS, timeout=6.5)
            if resp.ok:
                return ((resp.json().get("hits") or {}).get("hits") or []), is_m
        except Exception as e:
            print(f"[SEC EDGAR] error: {e}")
        return [], is_m

    with ThreadPoolExecutor(max_workers=3) as ex_sec:
        query_hits = list(ex_sec.map(_fetch_sec_query, queries))

    seen_adsh = set()
    for hits, is_mega in query_hits:
        try:
            for idx, h in enumerate(hits):
                src = h.get("_source") or {}
                adsh = str(src.get("adsh") or "").strip()
                if not adsh or adsh in seen_adsh:
                    continue
                form = str(src.get("form") or "").strip().upper()
                if form not in ("8-K", "8-K/A", "4", "4/A"):
                    continue
                display_names = src.get("display_names") or []
                company, ticker, insider = _parse_sec_display_name(display_names, "4" if form.startswith("4") else "8-K")
                if not ticker:
                    continue
                seen_adsh.add(adsh)

                ciks = src.get("ciks") or []
                target_cik = ciks[-1] if (form.startswith("4") and len(ciks) >= 2) else (ciks[0] if ciks else "")
                cik_int = str(int(target_cik)) if target_cik.isdigit() else target_cik
                adsh_nodash = adsh.replace("-", "")
                sec_url = (
                    f"https://www.sec.gov/Archives/edgar/data/{cik_int}/{adsh_nodash}/"
                    if (cik_int and adsh_nodash)
                    else f"https://www.sec.gov/edgar/search/#/q={urllib.parse.quote(ticker)}"
                )
                hid = str(h.get("_id") or "")
                raw_xml_fname = hid.split(":", 1)[1] if ":" in hid else ""
                xml_fname = raw_xml_fname.split("/")[-1] if raw_xml_fname else ""
                xml_urls: List[str] = []
                if form.startswith("4") and adsh_nodash and xml_fname.lower().endswith(".xml"):
                    cand_ciks: List[str] = []
                    for c_raw in ([target_cik] + list(ciks)):
                        c_s = str(c_raw or "").strip()
                        if not c_s:
                            continue
                        c_norm = str(int(c_s)) if c_s.isdigit() else c_s
                        if c_norm not in cand_ciks:
                            cand_ciks.append(c_norm)
                    for c_norm in cand_ciks[:2]:
                        xml_urls.append(f"https://www.sec.gov/Archives/edgar/data/{c_norm}/{adsh_nodash}/{xml_fname}")

                file_date = str(src.get("file_date") or "").strip()
                try:
                    dt_obj = datetime.strptime(file_date, "%Y-%m-%d").replace(hour=22, minute=max(0, 50 - (idx % 45)), tzinfo=KST)
                    if dt_obj > now_kst:
                        dt_obj = now_kst - timedelta(minutes=5 + idx)
                except Exception:
                    dt_obj = now_kst - timedelta(hours=1)

                items_list = src.get("items") or []
                disp_company = US_TICKER_NAME_MAP.get(ticker, company.title() if company.isupper() else company)

                if form.startswith("4"):
                    kind = "sec_form4"
                    sub_cat = "SEC Form 4 내부자"
                    who = f" ({insider})" if insider else ""
                    title = f"[SEC 내부자] {disp_company} ({ticker}) 임원·주요주주 지분 변동 공시{who}"
                    title_orig = f"SEC Form 4: {company} ({ticker}) Insider Ownership Filing"
                    summary = f"미국 SEC Form 4 내부자 거래/지분 변동 신고 · 공시일: {file_date} · 보고자: {insider or '임원/주요주주'} · 접수번호: {adsh}"
                else:
                    kind = "sec_8k"
                    sub_cat = "SEC 8-K 주요공시"
                    item_labels = [SEC_8K_ITEM_LABELS.get(str(it), f"Item {it}") for it in items_list[:3]]
                    item_str = ", ".join(item_labels) if item_labels else "주요 경영사항"
                    title = f"[SEC 8-K] {disp_company} ({ticker}) — {item_str}"
                    title_orig = f"SEC {form}: {company} ({ticker}) — Items: {', '.join(items_list) or 'Material Event'}"
                    summary = f"미국 SEC Form {form} 수시 주요공시 · 항목: {item_str} · 공시일: {file_date} · 접수번호: {adsh}"

                imp, sig, badge = classify_importance(title, title_orig, summary, kind)
                if is_mega and imp == "normal":
                    imp = "medium"
                entry: Dict[str, Any] = {
                    "id": f"us_sec_{adsh_nodash}",
                    "market": "US",
                    "kind": kind,
                    "subCategory": sub_cat,
                    "importance": imp,
                    "signal": sig,
                    "badge": badge,
                    "title": title,
                    "titleOrig": title_orig,
                    "summary": summary,
                    "source": f"SEC EDGAR ({form})",
                    "url": _safe_url(sec_url),
                    "publishedAt": dt_obj.strftime("%Y-%m-%d %H:%M:%S"),
                    "publishedTs": int(dt_obj.timestamp()),
                    "tickers": [{"code": ticker, "name": disp_company, "market": "US"}],
                }
                if xml_urls:
                    entry["_xml_urls"] = xml_urls
                results.append(entry)
        except Exception as e:
            print(f"[SEC EDGAR] error: {e}")

    # Enrich up to 24 Form 4 filings with real XML transaction codes (Code P open-market buy vs Code S sale)
    # [v133] SEC EDGAR fair-access <=10 req/s: max_workers=2 + 0.15s pacing prevents 403/429
    form4_targets = [x for x in results if x.get("kind") == "sec_form4" and x.get("_xml_urls")][:24]
    if form4_targets:
        with ThreadPoolExecutor(max_workers=2) as ex:
            list(ex.map(_enrich_sec_form4_xml, form4_targets))
    for x in results:
        x.pop("_xml_url", None)
        x.pop("_xml_urls", None)

    # Prioritize real Code P insider buys, mega-caps, then newest
    results.sort(
        key=lambda x: (
            2 if (x.get("insiderMeta") or {}).get("action") == "BUY" else (1 if x["tickers"][0]["code"] in US_TICKER_NAME_MAP else 0),
            x["publishedTs"],
        ),
        reverse=True,
    )
    return results[:50]


def collect_news_wire() -> Dict[str, Any]:
    """Fetch all 5 channels in parallel, deduplicate, sort newest-first, and return unified payload."""
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=5) as ex:
        f_kr_nv = ex.submit(fetch_naver_kr_news)
        f_kr_gn = ex.submit(fetch_google_kr_rss)
        f_kr_dart = ex.submit(fetch_kr_dart_disclosures)
        f_us_news = ex.submit(fetch_us_breaking_news)
        f_us_sec = ex.submit(fetch_sec_edgar_filings)

        kr_nv = f_kr_nv.result()
        kr_gn = f_kr_gn.result()
        kr_dart = f_kr_dart.result()
        us_news = f_us_news.result()
        us_sec = f_us_sec.result()

    combined = kr_nv + kr_gn + kr_dart + us_news + us_sec
    seen_keys = set()
    deduped: List[Dict[str, Any]] = []
    for it in combined:
        dk = f"{it['market']}_{it['kind']}_{_norm_dedup_key(it.get('title') or '')}"
        if not dk or dk in seen_keys:
            continue
        seen_keys.add(dk)
        deduped.append(it)

    deduped.sort(key=lambda x: int(x.get("publishedTs") or 0), reverse=True)
    final_items = deduped[:220]

    counts = {
        "all": len(final_items),
        "krNews": sum(1 for x in final_items if x["market"] == "KR" and x["kind"] == "news"),
        "usNews": sum(1 for x in final_items if x["market"] == "US" and x["kind"] == "news"),
        "dart": sum(1 for x in final_items if x["kind"] == "dart"),
        "sec": sum(1 for x in final_items if x["kind"] in ("sec_8k", "sec_form4")),
        "high": sum(1 for x in final_items if x["importance"] == "high"),
    }
    now_kst = datetime.now(KST)
    elapsed = round(time.time() - t0, 2)
    return {
        "updatedAt": now_kst.strftime("%Y-%m-%d %H:%M:%S KST"),
        "updatedTs": int(now_kst.timestamp()),
        "elapsedSec": elapsed,
        "counts": counts,
        "items": final_items,
    }


def merge_with_channel_safeguard(payload: Dict[str, Any], prev_payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """[v136 P1-20 / v138 P1-03] Shared 48h per-(market, kind) channel safeguard for both batch & live API."""
    if not isinstance(payload, dict) or not payload.get("items"):
        return payload
    prev_items = prev_payload.get("items") if isinstance(prev_payload, dict) and isinstance(prev_payload.get("items"), list) else []
    if not prev_items:
        return payload
    cur_items = list(payload.get("items") or [])
    cur_channels = {(str(x.get("market") or ""), str(x.get("kind") or "")) for x in cur_items if isinstance(x, dict)}
    seen_ids = {x.get("id") for x in cur_items if isinstance(x, dict) and x.get("id")}
    cutoff_ts = int(time.time()) - 48 * 3600
    preserved = []
    for ch_key in (("KR", "news"), ("US", "news"), ("KR", "dart"), ("US", "sec_8k"), ("US", "sec_form4")):
        if ch_key not in cur_channels:
            ch_prev = [
                x for x in prev_items
                if isinstance(x, dict)
                and (str(x.get("market") or ""), str(x.get("kind") or "")) == ch_key
                and int(x.get("publishedTs") or 0) >= cutoff_ts
                and x.get("id") not in seen_ids
            ][:30]
            if ch_prev:
                preserved.extend(ch_prev)
                for x in ch_prev:
                    if x.get("id"):
                        seen_ids.add(x["id"])
                print(f"[NewsWire] Channel safeguard preserved {len(ch_prev)} items for {ch_key}")
    if preserved:
        merged = cur_items + preserved
        merged.sort(key=lambda x: int(x.get("publishedTs") or 0), reverse=True)
        payload["items"] = merged[:220]
        payload["counts"] = {
            "all": len(payload["items"]),
            "krNews": sum(1 for x in payload["items"] if x.get("market") == "KR" and x.get("kind") == "news"),
            "usNews": sum(1 for x in payload["items"] if x.get("market") == "US" and x.get("kind") == "news"),
            "dart": sum(1 for x in payload["items"] if x.get("kind") == "dart"),
            "sec": sum(1 for x in payload["items"] if x.get("kind") in ("sec_8k", "sec_form4")),
            "high": sum(1 for x in payload["items"] if x.get("importance") == "high"),
        }
    return payload


def save_news_wire_cache(payload: Dict[str, Any]) -> None:
    if not payload or not payload.get("items"):
        print("[NewsWire] Safeguard triggered: 0 items collected, preserving existing cache.")
        return

    target_dirs = [
        os.path.join(BASE_DIR, "data"),
        os.path.join(BASE_DIR, "dajavata_backend", "data"),
        os.path.join(BASE_DIR, "dajavata", "dist", "data"),
    ]

    # [v136 P1-20 / v138 P1-03] Per-(market, kind) channel safeguard
    prev_obj_found = None
    for d in target_dirs:
        cand = os.path.join(d, "news_wire_cache.json")
        if os.path.exists(cand) and os.path.getsize(cand) > 100:
            try:
                with open(cand, "r", encoding="utf-8") as f:
                    prev_obj = json.load(f)
                if isinstance(prev_obj, dict) and isinstance(prev_obj.get("items"), list):
                    prev_obj_found = prev_obj
                    break
            except Exception:
                pass
    if prev_obj_found:
        payload = merge_with_channel_safeguard(payload, prev_obj_found)

    all_items = payload.get("items") or []
    highs = [x for x in all_items if x.get("importance") == "high"][:8]
    picked = highs if len(highs) >= 3 else all_items[:8]
    ticker_payload = {
        "updatedAt": payload.get("updatedAt", ""),
        "updatedTs": payload.get("updatedTs", 0),
        "items": [
            {
                "id": x.get("id", ""),
                "market": x.get("market", "KR"),
                "importance": x.get("importance", "normal"),
                "signal": x.get("signal", ""),
                "badge": x.get("badge", "속보"),
                "title": x.get("title", ""),
                "publishedAt": x.get("publishedAt", ""),
            }
            for x in picked
        ],
    }

    for d in target_dirs:
        if not os.path.exists(os.path.dirname(d)) and d != os.path.join(BASE_DIR, "data"):
            continue
        os.makedirs(d, exist_ok=True)
        out_path = os.path.join(d, "news_wire_cache.json")
        tmp_path = out_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp_path, out_path)
        kb = os.path.getsize(out_path) / 1024.0
        print(f"[NewsWire] Saved {out_path} ({kb:.1f} KB, {len(payload['items'])} items)")

        tick_path = os.path.join(d, "news_ticker.json")
        tick_tmp = tick_path + ".tmp"
        with open(tick_tmp, "w", encoding="utf-8") as f:
            json.dump(ticker_payload, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(tick_tmp, tick_path)
        tkb = os.path.getsize(tick_path) / 1024.0
        print(f"[NewsWire] Saved {tick_path} ({tkb:.1f} KB, {len(ticker_payload['items'])} ticker items)")


def main():
    print("=== Updating DAJAVATA Real-Time News & Disclosure Wire ===")
    payload = collect_news_wire()
    print(f"[NewsWire] Collected in {payload['elapsedSec']}s -> counts={payload['counts']}")
    save_news_wire_cache(payload)


if __name__ == "__main__":
    main()
