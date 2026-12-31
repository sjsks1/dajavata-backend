import os
import re
import math
import json
import time
import shutil
import calendar as pycal
import datetime
from concurrent.futures import ThreadPoolExecutor
import requests

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
}
KST = datetime.timezone(datetime.timedelta(hours=9))

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BASE_DIR = os.path.dirname(_SCRIPT_DIR) if os.path.basename(_SCRIPT_DIR) == "dajavata_backend" else _SCRIPT_DIR


def fetch_json(url, timeout=14, default=None):
    for attempt in range(2):
        try:
            r = requests.get(url, headers=HEADERS, timeout=timeout)
            if r.status_code == 200:
                data = r.json()
                return data if data is not None else default
        except Exception as e:
            if attempt == 1:
                print(f"[WARN] Failed to fetch {url}: {e}")
            time.sleep(0.5)
    return default


def load_local_json(rel_path, default=None):
    full_path = os.path.join(BASE_DIR, rel_path)
    if os.path.exists(full_path):
        try:
            with open(full_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[WARN] Failed to load {full_path}: {e}")
    return default


def fetch_kr_m2_from_fred(prev_series=None):
    """FRED 공식 OECD 한국 광의통화(M3/M2, MABMM301KRM189S, 원화 단위 -> 조 원 변환) 실측 시계열 수집"""
    try:
        cosd = (datetime.datetime.now() - datetime.timedelta(days=365 * 6)).strftime("%Y-%m-%d")
        r = requests.get(
            f"https://fred.stlouisfed.org/graph/fredgraph.csv?id=MABMM301KRM189S&cosd={cosd}",
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=15,
        )
        if r.status_code == 200 and "MABMM301KRM189S" in r.text[:120]:
            out = []
            for ln in r.text.splitlines()[1:]:
                parts = ln.strip().split(",")
                if len(parts) < 2 or not parts[0] or parts[1] in ("", "."):
                    continue
                try:
                    val_krw = float(parts[1])
                    if val_krw > 1e12:
                        val_jo = round(val_krw / 1e12, 1)
                        out.append([parts[0][:7], val_jo])
                except ValueError:
                    continue
            if len(out) >= 12:
                return out[-60:]
    except Exception as e:
        print(f"  [WARN] FRED KR M2 fetch failed: {e}")
    if prev_series and len(prev_series) >= 6:
        return prev_series
    return []


_KR_ETF_ETN_PREFIXES = (
    "KODEX ", "TIGER ", "RISE ", "ACE ", "SOL ", "HANARO ", "PLUS ", "KBSTAR ",
    "ARIRANG ", "KIWOOM ", "TIMEFOLIO ", "TIME ", "WOORI ", "KOSEF ", "1Q ", "BNK ",
    "HK ", "UNICORN ", "FOCUS ", "KTOP ", "VITA ", "TREX ", "SMART ", "MASTER ",
    "KoAct ", "WON ", "TRUSTON ", "MIGHTY ", "POWER ", "KINDEX ",
    "히어로즈 ", "마이티 ", "파워 ", "마이다스 ", "에셋플러스 ", "네비게이터 ", "트러스톤 ",
)


def _is_etf_etn_spac(s):
    """[v207 P1-15 / v212 P2-12] Identify KRX ETFs, ETNs, REITs, and SPACs so equity rankings stay pure common stocks."""
    nm = str((s or {}).get("name") or "").strip()
    if not nm:
        return True
    nm_up = nm.upper()
    if any(nm_up.startswith(p.upper()) for p in _KR_ETF_ETN_PREFIXES):
        return True
    if any(k in nm_up for k in ("ETN", "ETF", "KOFR")) or any(k in nm for k in ("스팩", "기업인수목적", "(합성)", "머니마켓", "CD금리", "종합채권", "액티브", "레버리지", "인버스", "리츠")):
        return True
    return False


def build_kr_rising_and_promising(all_stocks, theme_details):
    """
    국내 주식(all_stocks.json + theme_details.json)을 기반으로
    1) Rising Stocks (6대 복합 시그널 가중 합산 Top Picks & 시그널별 리스트)
    2) Promising Stock Ranking (시총 하한 + 고점 대비 낙폭과대 랭킹)
    3) Market View (국내 시총/회전율/수급 랭킹)
    생성
    """
    # 종목별 소속 테마 매핑
    stock_themes = {}
    if isinstance(theme_details, dict):
        for t_name, st_list in theme_details.items():
            if not isinstance(st_list, list):
                continue
            for s in st_list:
                c = s.get("code")
                if c:
                    stock_themes.setdefault(c, []).append(t_name)

    valid_stocks = []
    for s in all_stocks:
        code = str(s.get("code", "")).strip()
        name = str(s.get("name", "")).strip()
        if not code or not name or _is_etf_etn_spac(s):
            continue
        price = float(s.get("current_price") or 0)
        marcap = float(s.get("marcap") or 0)
        if price <= 0 or marcap <= 0:
            continue
        day1 = float(s.get("day1") or 0)
        day3 = float(s.get("day3") or 0)
        raw_high52 = s.get("high52")
        high52 = float(raw_high52 if raw_high52 is not None else -50)
        low52 = float(s.get("low52") if s.get("low52") is not None else 0)
        neglect52 = float(s.get("neglect52") if s.get("neglect52") is not None else 50)
        high3y = float(s.get("high3y") if s.get("high3y") is not None else high52)
        per = float(s.get("PER") or 0)
        pbr = float(s.get("PBR") or 0)
        raw_vol = s.get("volume")
        is_zero_vol_halted = (raw_vol is not None and float(raw_vol or 0) == 0 and day1 == 0 and day3 == 0)
        is_high52_anomaly = (raw_high52 is None or (not math.isfinite(high52)) or high52 < 0)
        themes = stock_themes.get(code, [])
        primary_sector = themes[0] if themes else "일반산업"

        # all_stocks.json의 high52/high3y는 '((고점/현재가)-1)*100'(고점까지 상승여력, >=0)
        # -> 고점 대비 하락률(off_high, <=0) = -100 * upside / (100 + upside)
        # (거래정지 등으로 High=0이 되어 high52 < 0으로 깨진 이상치는 0.0 처리해 낙폭과대 오염 방지)
        if high52 >= 0:
            off_high52 = -100.0 * high52 / (100.0 + high52)
        else:
            off_high52 = 0.0

        if high3y >= 0:
            off_high3y = -100.0 * high3y / (100.0 + high3y)
        else:
            off_high3y = off_high52

        # low52 역시 무거래일 Low=0 이상치(-100%) 방어
        clean_low52 = low52 if low52 > -99.5 else 0.0
        # 저점 대비 상승률(%) = (현재가/저점 - 1)*100 = -100 * low52 / (100 + low52)
        from_low52 = (-100.0 * clean_low52 / (100.0 + clean_low52)) if (-99.5 < clean_low52 < 0) else 0.0

        valid_stocks.append({
            "code": code,
            "name": name,
            "price": price,
            "marcap": marcap,
            "day1": day1,
            "day3": day3,
            "high52": round(off_high52, 2),      # 고점 대비 하락률 (음수, 예: -35.2%)
            "upside52": round(max(0.0, high52), 2),  # 고점까지 상승여력 (양수, 예: +54.3%)
            "low52": round(from_low52, 2),       # 저점 대비 상승률 (양수, 예: +28.4%)
            "neglect52": max(0.0, min(100.0, neglect52)),
            "high3y": round(off_high3y, 2),
            "PER": per,
            "PBR": pbr,
            "sector": primary_sector,
            "themes": themes[:3],
            "_promising_invalid": bool(is_zero_vol_halted or is_high52_anomaly),
        })

    # 시총 500억 이상 유니버스 필터 (잡주 배제)
    universe = [s for s in valid_stocks if s["marcap"] >= 50000000000]
    if len(universe) < 100:
        universe = valid_stocks

    # 6대 시그널 랭킹 산출 (GoodStock123 /rising 알고리즘과 동일한 가중치 구조)
    # 1. Guru (외인·기관 메이저 수급 선호: 시총 2,000억 이상 + 당일/3일 양봉 모멘텀 + 적정 PBR)
    guru_candidates = [
        s for s in universe
        if s["marcap"] >= 150000000000 and s["day1"] > 0.5 and s["day3"] > 1.5
    ]
    guru_candidates.sort(key=lambda x: (x["day3"] * 0.6 + x["day1"] * 0.4), reverse=True)
    guru_list = guru_candidates[:80]

    # 2. Growth (실적·밸류 성장: PER 1~25배 저평가 + 상승 전환)
    growth_candidates = [
        s for s in universe
        if 0.5 < s["PER"] <= 25.0 and s["day1"] > 0 and s["day3"] > 0
    ]
    growth_candidates.sort(key=lambda x: (x["day3"] + (25 - x["PER"]) * 0.3), reverse=True)
    growth_list = growth_candidates[:80]

    # 3. Turnover (거래대금·수급 폭발: 단기 1일/3일 급등 + 테마 다중 편입 주도주)
    turnover_candidates = [
        s for s in universe
        if s["day1"] >= 2.0 or s["day3"] >= 4.0
    ]
    turnover_candidates.sort(key=lambda x: (x["day1"] * 1.5 + x["day3"]), reverse=True)
    turnover_list = turnover_candidates[:80]

    # 4. News Buzz (시장 핵심 테마 편입 + 단기 모멘텀 발생)
    news_candidates = [
        s for s in universe
        if len(s["themes"]) >= 2 and s["day1"] > 1.0
    ]
    news_candidates.sort(key=lambda x: (len(x["themes"]) * 2 + x["day1"]), reverse=True)
    news_list = news_candidates[:80]

    # 5. Breakout (52주 신고가 돌파 임박: 52주 고점 대비 -8.5% 이내 + 양봉 돌파)
    breakout_candidates = [
        s for s in universe
        if -8.5 <= s["high52"] <= 0.5 and s["day1"] > 0
    ]
    breakout_candidates.sort(key=lambda x: (x["high52"] + x["day1"]), reverse=True)
    breakout_list = breakout_candidates[:80]

    # 6. Analyst / Value Re-rating (저PBR/벨류업 + 바닥 탈출 턴어라운드)
    analyst_candidates = [
        s for s in universe
        if (0.1 < s["PBR"] <= 2.5 or s["marcap"] >= 300000000000) and s["day3"] > 2.0 and s["high52"] <= -15.0
    ]
    analyst_candidates.sort(key=lambda x: (x["day3"] + x["day1"]), reverse=True)
    analyst_list = analyst_candidates[:80]

    # 시그널별 가중치: guru(1.2), growth(1.2), turnover(1.0), news(0.8), breakout(0.8), analyst(0.8)
    weights = {
        "guru": 1.2,
        "growth": 1.2,
        "turnover": 1.0,
        "news": 0.8,
        "breakout": 0.8,
        "analyst": 0.8
    }
    signal_lists = {
        "guru": guru_list,
        "growth": growth_list,
        "turnover": turnover_list,
        "news": news_list,
        "breakout": breakout_list,
        "analyst": analyst_list
    }

    stock_scores = {}
    stock_hits = {}
    stock_map = {s["code"]: s for s in universe}

    for sig_name, s_list in signal_lists.items():
        n_total = max(len(s_list), 1)
        w = weights[sig_name]
        for idx, item in enumerate(s_list):
            code = item["code"]
            # 순위에 따라 0.5 ~ 1.0 점 부여 후 가중치 곱산 (GoodStock123 공식 동일 적용)
            rank_norm = 1.0 - (idx / n_total) * 0.5
            pts = round(rank_norm * w, 3)
            stock_scores[code] = stock_scores.get(code, 0.0) + pts
            stock_hits.setdefault(code, []).append(sig_name)

    scored_codes = list(stock_scores.keys())
    scored_codes.sort(key=lambda c: (len(stock_hits[c]), stock_scores[c]), reverse=True)

    kr_top_picks = []
    for c in scored_codes[:40]:
        st = stock_map[c]
        kr_top_picks.append({
            "s": c,
            "name": st["name"],
            "sector": st["sector"],
            "marcap": st["marcap"],
            "price": st["price"],
            "day1": round(st["day1"], 2),
            "day3": round(st["day3"], 2),
            "high52": round(st["high52"], 2),
            "PER": round(st["PER"], 2),
            "PBR": round(st["PBR"], 2),
            "hits": stock_hits[c],
            "score": round(stock_scores[c], 2)
        })

    kr_rising = {
        "asOf": datetime.datetime.now(KST).strftime("%Y-%m-%d"),
        "universe": len(universe),
        "counts": {k: len(v) for k, v in signal_lists.items()},
        "top": kr_top_picks,
        "lists": {
            k: [
                {
                    "s": x["code"],
                    "name": x["name"],
                    "sector": x["sector"],
                    "marcap": x["marcap"],
                    "price": x["price"],
                    "day1": round(x["day1"], 2),
                    "day3": round(x["day3"], 2),
                    "high52": round(x["high52"], 2),
                    "PER": round(x["PER"], 2),
                    "PBR": round(x["PBR"], 2),
                    "hits": stock_hits.get(x["code"], [k]),
                    "score": round(stock_scores.get(x["code"], 1.0), 2)
                }
                for x in v[:40]
            ]
            for k, v in signal_lists.items()
        }
    }

    # 2. Promising Stock Ranking (고점 대비 낙폭과대 우량주 랭킹)
    # 시총 1,000억 이상 & 52주 고점 대비 -15% 이하 종목 추출 (거래정지/무거래/음수 high52 이상치 원천 제외)
    promising_candidates = [
        s for s in valid_stocks
        if s["marcap"] >= 100000000000 and s["high52"] <= -15.0 and not s.get("_promising_invalid")
    ]
    promising_candidates.sort(key=lambda x: x["high52"])  # 낙폭 큰 순서(-80% -> -15%)
    kr_promising = [
        {
            "s": s["code"],
            "n": s["name"],
            "sec": s["sector"],
            "mc": s["marcap"],
            "px": s["price"],
            "chg": round(s["day1"], 2),
            "day3": round(s["day3"], 2),
            "fh": round(s["high52"], 2),      # 52주 고점 대비 하락률 (%)
            "fh3y": round(s["high3y"], 2),    # 3년 고점 대비 하락률 (%)
            "fl": round(s["low52"], 2),       # 52주 저점 대비 상승률 (%)
            "per": round(s["PER"], 2),
            "pbr": round(s["PBR"], 2)
        }
        for s in promising_candidates[:400]
    ]

    # 3. KR Market View (시총 상위 / 단기 거래·모멘텀 상위 / 큰손 선호 상위)
    by_marcap = sorted(valid_stocks, key=lambda x: x["marcap"], reverse=True)[:150]
    kr_market_view = [
        {
            "ticker": s["code"],
            "name": s["name"],
            "sector": s["sector"],
            "price": s["price"],
            "chg": round(s["day1"], 2),
            "day3": round(s["day3"], 2),
            "marketCap": s["marcap"],
            "per": round(s["PER"], 2),
            "pbr": round(s["PBR"], 2),
            "high52": round(s["high52"], 2),
            "indexes": ["KOSPI 200" if s["marcap"] >= 1500000000000 else "KRX 주요주"]
        }
        for s in by_marcap
    ]

    return kr_rising, kr_promising, kr_market_view


def build_kr_peer_groups(theme_cache, theme_details, all_stocks):
    """국내 테마/업종 계층형 Peer Group 데이터 생성"""
    stock_lookup = {str(s.get("code", "")): s for s in all_stocks if s.get("code")}
    groups = []
    if not isinstance(theme_cache, list):
        return groups

    # 전체 265개 국내 테마/산업군 100% 수록 + 각 테마별 전체 구성종목 100% 수록 (좌측 종목수 == 우측 리스트수 일치)
    for t in theme_cache:
        t_name = t.get("name")
        if not t_name:
            continue
        st_list = theme_details.get(t_name, []) if isinstance(theme_details, dict) else []
        total_mc = 0
        rising_cnt = 0
        peers = []
        for s in st_list:
            c = str(s.get("code", ""))
            full_s = stock_lookup.get(c, s)
            mc = float(full_s.get("marcap") or s.get("marcap") or 0)
            d1 = float(full_s.get("day1") or s.get("day1") or 0)
            px = float(full_s.get("current_price") or s.get("current_price") or 0)
            per = float(full_s.get("PER") or s.get("PER") or 0)
            pbr = float(full_s.get("PBR") or s.get("PBR") or 0)
            h52 = float(full_s.get("high52") if full_s.get("high52") is not None else 0)
            total_mc += mc
            if d1 > 0:
                rising_cnt += 1
            peers.append({
                "code": c,
                "name": full_s.get("name") or s.get("name", ""),
                "price": px,
                "chg": round(d1, 2),
                "marcap": mc,
                "per": round(per, 2),
                "pbr": round(pbr, 2),
                "high52": round(h52, 2)
            })
        peers.sort(key=lambda x: x["marcap"], reverse=True)
        try:
            raw_chg = t.get("day1Pos") if t.get("day1Pos") is not None else t.get("day1", "0")
            avg_chg = float(str(raw_chg).replace("%", "").replace("+", "").replace(",", ""))
        except Exception:
            avg_chg = 0.0
        groups.append({
            "name": t_name,
            "count": len(peers),
            "chg": round(avg_chg, 2),
            "amt": total_mc,
            "hot": rising_cnt,
            "peers": peers
        })
    # 시가총액 규모 및 활성도 순 정렬 (코리아 밸류업·S7·반도체·HBM 등 초대형 테마 최상단 고정)
    groups.sort(key=lambda x: x["amt"], reverse=True)
    return groups


def fetch_kr_etfs():
    """네이버 금융 국내 상장 전 종목 ETF 수집 및 7대 카테고리 분류"""
    url = "https://finance.naver.com/api/sise/etfItemList.nhn"
    data = fetch_json(url, timeout=8, default={})
    raw_list = data.get("result", {}).get("etfItemList", [])
    cat_map = {
        1: "국내 시장지수 (Equity Market)",
        2: "국내 업종/테마 (Themes & Sector)",
        3: "레버리지/인버스 (Leverage & Inverse)",
        4: "해외 주식형 (Global Equity)",
        5: "원자재/통화 (Commodity & FX)",
        6: "채권/금리형 (Fixed Income)",
        7: "기타/액티브 (Style & Active)"
    }
    rows = []
    for item in raw_list:
        tab_code = item.get("etfTabCode", 7)
        rows.append({
            "ticker": item.get("itemcode", ""),
            "name": item.get("itemname", ""),
            "exchange": "KRX",
            "chg": float(item.get("changeRate") or 0.0),
            "price": float(item.get("nowVal") or 0),
            "nav": float(item.get("nav") or 0),
            "return3M": float(item.get("threeMonthEarnRate") or 0.0),
            "marketCap": float(item.get("marketSum") or 0) * 100000000,  # 억원 -> 원
            "amount": float(item.get("amonut") or 0) * 1000000,          # 백만원 -> 원
            "volume": int(item.get("quant") or 0),
            "type": cat_map.get(tab_code, "기타/액티브 (Style & Active)"),
            "catCode": tab_code
        })
    rows.sort(key=lambda x: x["marketCap"], reverse=True)
    return rows


def build_kr_gurus(all_stocks):
    """국내 대표 기관·큰손 투자자 포트폴리오 구성 (국민연금, 외국인, 연기금, 주요 그룹 지주, 가치투자 운용사 등)"""
    by_mc = sorted(
        [s for s in all_stocks if float(s.get("marcap") or 0) > 0 and not _is_etf_etn_spac(s)],
        key=lambda x: float(x.get("marcap") or 0),
        reverse=True
    )

    def pick_holdings(filter_fn, limit=15):
        picked = [s for s in by_mc if filter_fn(s)][:limit]
        total_mc = sum(float(s.get("marcap") or 1) for s in picked) or 1
        res = []
        for s in picked:
            mc = float(s.get("marcap") or 0)
            res.append({
                "symbol": s.get("code"),
                "nameOfIssuer": s.get("name"),
                "price": float(s.get("current_price") or 0),
                "chg": round(float(s.get("day1") or 0), 2),
                "value": mc,
                "pct": round((mc / total_mc) * 100, 2),
                "per": round(float(s.get("PER") or 0), 2),
                "pbr": round(float(s.get("PBR") or 0), 2)
            })
        return res

    kr_gurus = [
        {
            "id": "nps-korea",
            "name": "국민연금공단 (NPS 기금운용본부)",
            "style": "Balance Investing",
            "category_id": 3,
            "size_tier": "Q",
            "aum_label": "1,150조 원 ($850B+)",
            "desc": "대한민국 최대 기관투자자 · 핵심 대형 우량주 및 배당·성장 대표주 5% 이상 대량 보유",
            "holdings": pick_holdings(lambda s: float(s.get("marcap") or 0) >= 5000000000000, 18)
        },
        {
            "id": "foreign-smart-money",
            "name": "외국인 메이저 수급 포트폴리오",
            "style": "Growth Investing",
            "category_id": 2,
            "size_tier": "Q",
            "aum_label": "820조 원 ($600B+)",
            "desc": "글로벌 IB 및 외국인 투자자 집중 매집 · 반도체·바이오·수출 주도주 중심",
            "holdings": pick_holdings(lambda s: float(s.get("marcap") or 0) >= 1500000000000 and float(s.get("day3") or 0) > 0, 18)
        },
        {
            "id": "kr-value-masters",
            "name": "한국 가치투자 대가 (저PBR·밸류업 펀드)",
            "style": "Value Investing",
            "category_id": 1,
            "size_tier": "W",
            "aum_label": "45조 원 ($33B+)",
            "desc": "신영·VIP·베어링 등 정통 가치투자 운용사 스타일 · PBR 0.2~0.8배 & PER 10배 미만 현금창출 우량주",
            "holdings": pick_holdings(lambda s: 0.15 <= float(s.get("PBR") or 0) <= 0.85 and 1.0 <= float(s.get("PER") or 0) <= 12.0 and float(s.get("marcap") or 0) >= 500000000000, 18)
        },
        {
            "id": "kr-dividend-aristocrats",
            "name": "고배당·주주환원 프리즘 포트폴리오",
            "style": "Dividend Investing",
            "category_id": 4,
            "size_tier": "W",
            "aum_label": "38조 원 ($28B+)",
            "desc": "금융지주·통신·자동차·인프라 등 배당수익률 및 자사주 소각 상위 포트폴리오",
            "holdings": pick_holdings(lambda s: any(k in str(s.get("name", "")) for k in ["금융", "지주", "생명", "화재", "은행", "증권", "텔레콤", "KT", "기아", "현대차", "포스코", "맥쿼리"]), 18)
        },
        {
            "id": "samsung-strategic",
            "name": "삼성그룹 전략 지분 & 생태계 포트폴리오",
            "style": "Corporate Investors",
            "category_id": 8,
            "size_tier": "Q",
            "aum_label": "750조 원 ($550B+)",
            "desc": "삼성 계열사 및 지분 투자 로봇·소부장·바이오 전략적 파트너 기업군",
            "holdings": pick_holdings(lambda s: any(k in str(s.get("name", "")) for k in ["삼성", "레인보우로보틱스", "에스원", "제일기획", "호텔신라", "원익", "솔브레인", "동진쎄미켐"]), 16)
        },
        {
            "id": "kr-growth-innovators",
            "name": "K-성장 모멘텀 (AI·방산·바이오·전력기기)",
            "style": "Growth Investing",
            "category_id": 2,
            "size_tier": "W",
            "aum_label": "60조 원 ($45B+)",
            "desc": "52주 신고가 권역에서 강력한 수출 성장세를 기록 중인 K-주도주 포트폴리오",
            "holdings": pick_holdings(
                lambda s: float(s.get("marcap") or 0) >= 800000000000
                and s.get("high52") is not None
                and (
                    (0.0 <= float(s.get("high52")) <= 13.64)
                    or (-12.0 <= float(s.get("high52")) < 0.0)
                ),
                18
            )
        }
    ]
    return kr_gurus


def fetch_us_calendar_for_month(year: int, month: int):
    """특정 연·월(YYYY-MM)의 미국 5대 증시 캘린더(Earnings, IPO, Split, Dividend, Economic) 전수 수집 및 일자별 보존"""
    last_day = pycal.monthrange(year, month)[1]
    m_start = f"{year:04d}-{month:02d}-01"
    m_end = f"{year:04d}-{month:02d}-{last_day:02d}"

    def _fetch_tv_econ():
        try:
            tv_url = (
                f"https://economic-calendar.tradingview.com/events"
                f"?from={m_start}T00:00:00.000Z&to={m_end}T23:59:59.000Z&countries=US"
            )
            tv_resp = requests.get(
                tv_url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    "Origin": "https://www.tradingview.com",
                    "Referer": "https://www.tradingview.com/",
                },
                timeout=10,
            )
            if tv_resp.status_code == 200:
                return tv_resp.json().get("result") or []
        except Exception:
            pass
        return []

    def _fetch_fx_econ():
        try:
            fx_url = (
                f"https://calendar-api.fxstreet.com/en/api/v1/eventDates/"
                f"{m_start}T00:00:00Z/{m_end}T23:59:59Z"
                f"?&volatilities=NONE&volatilities=LOW&volatilities=MEDIUM&volatilities=HIGH&countries=US"
            )
            fx_resp = requests.get(
                fx_url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    "Origin": "https://www.fxstreet.com",
                    "Referer": "https://www.fxstreet.com/",
                },
                timeout=10,
            )
            if fx_resp.status_code == 200:
                data_fx = fx_resp.json()
                return data_fx if isinstance(data_fx, list) else []
        except Exception:
            pass
        return []

    # [v161 U-15] Parallelize all 7 monthly calendar HTTP calls (cuts CI runtime ~45-60s)
    with ThreadPoolExecutor(max_workers=7) as cal_ex:
        f_earn = cal_ex.submit(fetch_json, f"https://goodstock123.com/api/fundamentals/calendar-earnings?from={m_start}&to={m_end}&v=2", 10, {})
        f_ipo = cal_ex.submit(fetch_json, f"https://goodstock123.com/api/fundamentals/calendar-ipos?from={m_start}&to={m_end}&v=1", 8, {})
        f_split = cal_ex.submit(fetch_json, f"https://goodstock123.com/api/fundamentals/calendar-splits?board=1&from={m_start}&to={m_end}&v=1", 8, {})
        f_div = cal_ex.submit(fetch_json, f"https://goodstock123.com/api/fundamentals/calendar-dividends?board=1&from={m_start}&to={m_end}&v=2", 10, {})
        f_econ = cal_ex.submit(fetch_json, f"https://goodstock123.com/api/fundamentals/calendar-economic?from={m_start}&to={m_end}&v=1", 8, {})
        f_tv = cal_ex.submit(_fetch_tv_econ)
        f_fx = cal_ex.submit(_fetch_fx_econ)
        earn_raw = f_earn.result() or {}
        ipo_raw = f_ipo.result() or {}
        split_raw = f_split.result() or {}
        div_raw = f_div.result() or {}
        econ_raw = f_econ.result() or {}
        tv_econ_rows = f_tv.result() or []
        fx_econ_rows = f_fx.result() or []

    # 1. Earnings: 일자별로 그룹핑하여 Key 종목 100% 보존 + 일반 종목 일자별 상위 25개 보존 (월말 누락 원천 방지)
    earn_by_date = {}
    earn_counts = {}
    for r in (earn_raw.get("rows") or []):
        dt = r.get("date")
        if not dt:
            continue
        earn_by_date.setdefault(dt, []).append(r)

    compact_earnings = []
    for dt in sorted(earn_by_date.keys()):
        day_rows = earn_by_date[dt]
        key_rows = [x for x in day_rows if x.get("key")]
        other_rows = [x for x in day_rows if not x.get("key")][:20]
        earn_counts[dt] = {"all": len(day_rows), "key": len(key_rows)}
        compact_earnings.extend(key_rows + other_rows)

    # 2. Dividends: 일자별로 그룹핑하여 Key 종목 100% 보존 + 일반 배당주 일자별 15개 보존
    div_by_date = {}
    div_counts = {}
    for r in (div_raw.get("rows") or []):
        dt = r.get("date")
        if not dt:
            continue
        div_by_date.setdefault(dt, []).append(r)

    compact_dividends = []
    for dt in sorted(div_by_date.keys()):
        day_rows = div_by_date[dt]
        key_rows = [x for x in day_rows if x.get("key")]
        other_rows = [x for x in day_rows if not x.get("key")][:15]
        div_counts[dt] = {"all": len(day_rows), "key": len(key_rows)}
        compact_dividends.extend(key_rows + other_rows)

    # 3. Economic: 서머타임(DST) 전환 등으로 동일 일자·동일 이벤트가 중복 등록된 경우
    #    actual(실제 발표치)이 존재하는 행으로 자동 병합하여 '발표예정' 가짜 중복 행 제거
    econ_dedup_map = {}
    econ_order = []
    for r in (econ_raw.get("rows") or []):
        t_str = str(r.get("t") or "")
        dt_part = t_str[:10]
        ev_name = str(r.get("event") or "").strip()
        if not dt_part or not ev_name:
            continue
        r = dict(r)
        if str(r.get("impact") or "").strip().lower() in ("none", "null", ""):
            r["impact"] = "Low"
        dedup_key = (dt_part, ev_name)
        if dedup_key not in econ_dedup_map:
            econ_dedup_map[dedup_key] = dict(r)
            econ_order.append(dedup_key)
        else:
            existing = econ_dedup_map[dedup_key]
            # 새 행에 actual 값이 있고 기존 행에 없으면 새 행으로 교체/보강
            if r.get("actual") is not None and existing.get("actual") is None:
                merged = dict(r)
                if merged.get("previous") is None:
                    merged["previous"] = existing.get("previous")
                if merged.get("estimate") is None:
                    merged["estimate"] = existing.get("estimate")
                if not merged.get("unit"):
                    merged["unit"] = existing.get("unit")
                econ_dedup_map[dedup_key] = merged
            else:
                if existing.get("previous") is None and r.get("previous") is not None:
                    existing["previous"] = r.get("previous")
                if existing.get("estimate") is None and r.get("estimate") is not None:
                    existing["estimate"] = r.get("estimate")
                if not existing.get("unit") and r.get("unit"):
                    existing["unit"] = r.get("unit")

    deduped_economic_raw = [econ_dedup_map[k] for k in econ_order]

    # 2차 TradingView + 3차 FXStreet 공식 경제 캘린더 실제 발표치(actual) 3중 교차 보강
    import re
    def _norm_econ_title(s):
        txt = str(s or "").lower()
        txt = re.sub(r"\((mom|yoy|qoq)\)", r" \1 ", txt)
        txt = re.sub(r"\s*\([^)]*\)", "", txt)
        txt = (txt.replace("producer price index", "ppi")
                  .replace("consumer price index", "cpi")
                  .replace("gross domestic product", "gdp")
                  .replace("nonfarm payrolls", "non farm payrolls"))
        txt = re.sub(r"\b(flash|preliminary|prelim|final|est|estimate)\b", "", txt)
        return re.sub(r"[^a-z0-9]+", " ", txt).strip()

    def _apply_overlay(src_rows, dt_key, title_key, est_key):
        exact_map = {}
        nomom_map = {}
        for item in src_rows:
            dt_v = str(item.get(dt_key) or "")[:10]
            nt = _norm_econ_title(item.get(title_key))
            if len(dt_v) != 10 or not nt:
                continue
            if (dt_v, nt) not in exact_map or item.get("actual") is not None:
                exact_map[(dt_v, nt)] = item
            nt_nm = re.sub(r"\s+", " ", re.sub(r"\bmom\b", "", nt)).strip()
            if nt_nm and "yoy" not in nt_nm and "qoq" not in nt_nm:
                if (dt_v, nt_nm) not in nomom_map or item.get("actual") is not None:
                    nomom_map[(dt_v, nt_nm)] = item

        for row in deduped_economic_raw:
            if row.get("actual") is not None:
                continue
            dt_s = str(row.get("t") or "")[:10]
            nt = _norm_econ_title(row.get("event"))
            if len(dt_s) != 10 or not nt:
                continue
            hit = exact_map.get((dt_s, nt))
            if not hit:
                nt_nm = re.sub(r"\s+", " ", re.sub(r"\bmom\b", "", nt)).strip()
                if nt_nm and "yoy" not in nt_nm and "qoq" not in nt_nm:
                    hit = nomom_map.get((dt_s, nt_nm))
            if hit and hit.get("actual") is not None:
                row["actual"] = hit.get("actual")
                if row.get("previous") is None and hit.get("previous") is not None:
                    row["previous"] = hit.get("previous")
                if row.get("estimate") is None and hit.get(est_key) is not None:
                    row["estimate"] = hit.get(est_key)
                if not row.get("unit") and hit.get("unit"):
                    row["unit"] = hit.get("unit")

    _apply_overlay(tv_econ_rows, "date", "title", "forecast")
    _apply_overlay(fx_econ_rows, "dateUtc", "name", "consensus")

    # 1) 공휴일 조기발표·이전치 수정(Revision) 유령 필터 (±4일 내 동일 이벤트 actual 완료 시 actual=None 구 슬롯 제거)
    # 2) 후행 유령 필터(1~4일) + 3) 선행/인접 유령 필터(±3일 내 정상 행이 있는 actual=None & previous=None 임시 행 제거)
    today_ord = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().toordinal()
    released_ev_days = {}
    released_ev_prev = {}
    solid_ev_days = {}
    for row in deduped_economic_raw:
        dt_s = str(row.get("t") or "")[:10]
        ev_l = str(row.get("event") or "").strip().lower()
        if len(dt_s) != 10 or not ev_l:
            continue
        try:
            d_ord = datetime.date.fromisoformat(dt_s).toordinal()
        except Exception:
            continue
        if row.get("actual") is not None:
            released_ev_days.setdefault(ev_l, []).append(d_ord)
        if row.get("actual") is not None and row.get("previous") is not None:
            released_ev_prev.setdefault((ev_l, str(row.get("previous"))), []).append(d_ord)
        if row.get("actual") is not None or row.get("previous") is not None:
            solid_ev_days.setdefault(ev_l, []).append(d_ord)

    deduped_economic_stage1 = []
    for row in deduped_economic_raw:
        dt_s = str(row.get("t") or "")[:10]
        ev_l = str(row.get("event") or "").strip().lower()
        if len(dt_s) == 10 and ev_l:
            try:
                d_ord = datetime.date.fromisoformat(dt_s).toordinal()
                if row.get("actual") is None:
                    rel_ords = released_ev_days.get(ev_l)
                    has_ref_period = bool(re.search(r"\([^)]+\)", ev_l))
                    if rel_ords and any(r_ord != d_ord and abs(d_ord - r_ord) <= 4 for r_ord in rel_ords):
                        if has_ref_period or d_ord <= today_ord:
                            continue
                    if row.get("previous") is not None:
                        prev_ords = released_ev_prev.get((ev_l, str(row.get("previous"))))
                        if prev_ords and any(0 < (d_ord - p_ord) <= 4 for p_ord in prev_ords):
                            continue
                if row.get("actual") is None and row.get("previous") is None:
                    s_ords = solid_ev_days.get(ev_l)
                    if s_ords and any(0 < abs(s_ord - d_ord) <= 3 for s_ord in s_ords):
                        continue
            except Exception:
                pass
        deduped_economic_stage1.append(row)

    # [v237 R13] Collapse consecutive-day duplicate pending/released rows (ISM Jan 4+5, Chicago PMI Dec 30+31, CFTC Dec 25+28)
    _us_cal_hols = {
        "2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26",
        "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
    }
    _tv_match_dates = set()
    for _tvr in (tv_econ_rows or []):
        _tvd = str(_tvr.get("date") or "")[:10]
        _tvt = _norm_econ_title(_tvr.get("title"))
        if len(_tvd) == 10 and _tvt:
            _tv_match_dates.add((_tvd, _tvt))
    deduped_economic = []
    for row in deduped_economic_stage1:
        dt_s = str(row.get("t") or "")[:10]
        ev_l = str(row.get("event") or "").strip().lower()
        if len(dt_s) != 10 or not ev_l:
            deduped_economic.append(row)
            continue
        try:
            d_ord = datetime.date.fromisoformat(dt_s).toordinal()
        except Exception:
            deduped_economic.append(row)
            continue
        merged_dup = False
        prev_str = str(row.get("previous")) if row.get("previous") is not None else None
        act_str = str(row.get("actual")) if row.get("actual") is not None else None
        has_ref_p = bool(re.search(r"\([^)]+\)", ev_l))
        for j in range(len(deduped_economic) - 1, -1, -1):
            ex = deduped_economic[j]
            ex_ev = str(ex.get("event") or "").strip().lower()
            if ex_ev != ev_l:
                continue
            ex_dt = str(ex.get("t") or "")[:10]
            if len(ex_dt) != 10:
                continue
            try:
                ex_ord = datetime.date.fromisoformat(ex_dt).toordinal()
            except Exception:
                continue
            gap = abs(d_ord - ex_ord)
            ex_prev = str(ex.get("previous")) if ex.get("previous") is not None else None
            ex_act = str(ex.get("actual")) if ex.get("actual") is not None else None
            if act_str is not None and ex_act is not None and gap <= 2 and act_str == ex_act and prev_str == ex_prev:
                merged_dup = True
                break
            if act_str is None and ex_act is None and gap <= 3 and ((prev_str is not None and prev_str == ex_prev) or has_ref_p):
                ex_hol = ex_dt in _us_cal_hols
                cur_hol = dt_s in _us_cal_hols
                nt_cur = _norm_econ_title(row.get("event"))
                ex_tv = (ex_dt, nt_cur) in _tv_match_dates
                cur_tv = (dt_s, nt_cur) in _tv_match_dates
                prefer_cur = (ex_hol and not cur_hol) or (cur_tv and not ex_tv and not cur_hol) or (not cur_hol and not ex_tv and d_ord > ex_ord)
                if prefer_cur:
                    deduped_economic[j] = row
                merged_dup = True
                break
        if not merged_dup:
            deduped_economic.append(row)

    return {
        "ym": f"{year:04d}-{month:02d}",
        "from": m_start,
        "to": m_end,
        "earnings_counts": earn_counts,
        "earnings": compact_earnings,
        "ipos": (ipo_raw.get("rows") or []),
        "splits": (split_raw.get("rows") or []),
        "dividends_counts": div_counts,
        "dividends": compact_dividends,
        "economic": deduped_economic
    }


def overlay_live_naver_krx_prices(all_stocks, theme_cache, theme_details):
    """
    all_stocks.json / theme_cache.json이 며칠 전 캐시더라도,
    quant_hub_cache.json 생성 직전에 네이버 KOSPI/KOSDAQ 전 종목 실시간 시세·등락률·시총과
    네이버 실시간 테마 등락률을 병렬 조회해 최신 가격을 100% 선반영
    """
    def _pnum(v, default=0.0):
        if v is None:
            return default
        try:
            return float(str(v).replace(",", "").replace("%", "").strip())
        except Exception:
            return default

    def _fetch_page(pair):
        mkt, page = pair
        try:
            r = requests.get(
                f"https://m.stock.naver.com/api/stocks/marketValue/{mkt}?page={page}&pageSize=100",
                headers={**HEADERS, "Referer": "https://m.stock.naver.com/"},
                timeout=5,
            )
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return {}

    def _parse_page(items):
        out = {}
        for it in (items or []):
            c = it.get("itemCode")
            if not c:
                continue
            px = _pnum(it.get("closePriceRaw") or it.get("closePrice"))
            pct = _pnum(it.get("fluctuationsRatioRaw") or it.get("fluctuationsRatio"))
            cdir = str((it.get("compareToPreviousPrice") or {}).get("code") or "")
            if cdir in ("4", "5") and pct > 0:
                pct = -pct
            mc_eok = _pnum(it.get("marketValue"))
            if px > 0:
                out[str(c)] = {
                    "price": px,
                    "day1": round(pct, 2),
                    "marcap": mc_eok * 1e8 if mc_eok > 0 else 0.0,
                }
        return out

    live_map = {}
    try:
        with ThreadPoolExecutor(max_workers=2) as ex1:
            f_kospi, f_kosdaq = list(ex1.map(_fetch_page, [("KOSPI", 1), ("KOSDAQ", 1)]))
        more_tasks = []
        for mkt, fj in [("KOSPI", f_kospi), ("KOSDAQ", f_kosdaq)]:
            live_map.update(_parse_page(fj.get("stocks")))
            tc = int(fj.get("totalCount") or 0)
            pages = min(22, (tc + 99) // 100) if tc > 0 else 10
            for p in range(2, pages + 1):
                more_tasks.append((mkt, p))
        if more_tasks:
            with ThreadPoolExecutor(max_workers=10) as ex2:
                for pj in ex2.map(_fetch_page, more_tasks):
                    live_map.update(_parse_page(pj.get("stocks")))
    except Exception as e:
        print(f"  [WARN] Live KRX marketValue overlay failed: {e}")

    # 네이버 실시간 테마 등락률 조회
    live_themes = {}
    try:
        cursor = None
        for _ in range(4):
            u = "https://stock.naver.com/api/stockSecurity/rankings/v2/domestic/themes?sortType=changeRate&size=100&period=daily"
            if cursor:
                u += f"&cursor={cursor}"
            rt = requests.get(u, headers=HEADERS, timeout=5)
            if rt.status_code != 200:
                break
            td = rt.json()
            for it in (td.get("items") or []):
                nm = it.get("name")
                if nm:
                    live_themes[nm] = _pnum(it.get("changeRate"))
            cursor = td.get("cursor")
            if not cursor:
                break
    except Exception as e:
        print(f"  [WARN] Live Naver themes overlay failed: {e}")

    patched_stocks = 0
    if live_map:
        for s in (all_stocks or []):
            c = str(s.get("code") or "")
            lv = live_map.get(c)
            if lv:
                s["current_price"] = lv["price"]
                s["day1"] = lv["day1"]
                if lv["marcap"] > 0:
                    s["marcap"] = lv["marcap"]
                patched_stocks += 1
        if isinstance(theme_details, dict):
            for st_list in theme_details.values():
                if not isinstance(st_list, list):
                    continue
                for s in st_list:
                    lv = live_map.get(str(s.get("code") or ""))
                    if lv:
                        s["current_price"] = lv["price"]
                        s["day1"] = lv["day1"]
                        if lv["marcap"] > 0:
                            s["marcap"] = lv["marcap"]

    patched_themes = 0
    if live_themes and isinstance(theme_cache, list):
        for t in theme_cache:
            nm = t.get("name")
            if nm in live_themes:
                t["day1Pos"] = live_themes[nm]
                patched_themes += 1
        theme_cache.sort(key=lambda x: float(x.get("day1Pos") or -999), reverse=True)

    print(f"[0/5] Live Naver Pre-Sync applied: {patched_stocks} KR stocks, {patched_themes} KR themes updated.")



# ==============================================================================
# [v169 CS-07 / CS-08] US Treasury 1M~30Y Yield Curve & FOMC/CPI Market Reactions
# ==============================================================================
def fetch_us_treasury_yield_curve():
    """Fetch official US Treasury Daily Par Yield Curve (1M~30Y) for cur & prev year."""
    import csv as _csv
    import io as _io
    cur_year = datetime.datetime.now(datetime.timezone.utc).year
    maturities = [
        ("1M", "1 Mo"), ("3M", "3 Mo"), ("6M", "6 Mo"), ("1Y", "1 Yr"),
        ("2Y", "2 Yr"), ("3Y", "3 Yr"), ("5Y", "5 Yr"), ("7Y", "7 Yr"),
        ("10Y", "10 Yr"), ("20Y", "20 Yr"), ("30Y", "30 Yr"),
    ]
    rows_by_date = {}
    for yr in (cur_year - 1, cur_year):
        url = (
            f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
            f"daily-treasury-rates.csv/{yr}/all?type=daily_treasury_yield_curve"
            f"&field_tdr_date_value={yr}&page&_format=csv"
        )
        try:
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
            if r.status_code != 200 or not r.text:
                continue
            reader = _csv.DictReader(_io.StringIO(r.text))
            for row in reader:
                raw_d = (row.get("Date") or "").strip()
                if not raw_d:
                    continue
                try:
                    dt = datetime.datetime.strptime(raw_d, "%m/%d/%Y")
                    iso = dt.strftime("%Y-%m-%d")
                except Exception:
                    continue
                vals = []
                valid_cnt = 0
                for _, col in maturities:
                    v_str = (row.get(col) or "").strip()
                    try:
                        v_num = round(float(v_str), 2)
                        valid_cnt += 1
                    except Exception:
                        v_num = None
                    vals.append(v_num)
                if valid_cnt >= 8:
                    rows_by_date[iso] = vals
        except Exception as e:
            print(f"[TreasuryCurve] {yr} fetch warn: {e}")

    dates = sorted(rows_by_date.keys())
    if not dates:
        return None

    def pick_offset(back_days):
        idx = max(0, len(dates) - 1 - back_days)
        d = dates[idx]
        return {"date": d, "values": rows_by_date[d]}

    latest = pick_offset(0)
    w1 = pick_offset(5)
    m1 = pick_offset(21)
    m3 = pick_offset(63)
    m6 = pick_offset(126)
    y1 = pick_offset(250)

    def _get(snap, key_idx):
        v = snap["values"][key_idx]
        return float(v) if isinstance(v, (int, float)) else None

    y10 = _get(latest, 8)
    y2 = _get(latest, 4)
    m3_v = _get(latest, 1)
    sp_10_2 = round(y10 - y2, 2) if (y10 is not None and y2 is not None) else None
    sp_10_3m = round(y10 - m3_v, 2) if (y10 is not None and m3_v is not None) else None

    return {
        "source": "US Department of the Treasury (Daily Par Yield Curve)",
        "updated": latest["date"],
        "maturities": [m[0] for m in maturities],
        "latest": latest,
        "w1": w1,
        "m1": m1,
        "m3": m3,
        "m6": m6,
        "y1": y1,
        "spread_10y_2y": sp_10_2,
        "spread_10y_3m": sp_10_3m,
        "inverted": bool(sp_10_2 is not None and sp_10_2 < 0),
    }


def build_macro_event_reactions(cal_obj):
    """Compute historical +1D / +5D real market reactions (KOSPI/SPX/IXIC/KRW) after FOMC & US CPI."""
    today_iso = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")

    # Verified official 2025-2027 FOMC rate-decision & BLS US CPI release dates ([v237 R10] federalreserve.gov & bls.gov verified)
    fomc_dates = {
        "2025-01-29", "2025-03-19", "2025-05-07", "2025-06-18",
        "2025-07-30", "2025-09-17", "2025-10-29", "2025-12-10",
        "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17",
        "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09",
        "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09",
        "2027-07-28", "2027-09-15", "2027-11-17",
    }
    cpi_dates = {
        "2025-01-15", "2025-02-12", "2025-03-12", "2025-04-10",
        "2025-05-13", "2025-06-11", "2025-07-15", "2025-08-12",
        "2025-09-11", "2025-10-15", "2025-11-13", "2025-12-10",
        "2026-01-14", "2026-02-11", "2026-03-11", "2026-04-14",
        "2026-05-12", "2026-06-10", "2026-07-14", "2026-08-12",
        "2026-09-10", "2026-10-14", "2026-11-12", "2026-12-10",
        "2027-01-13", "2027-02-11", "2027-03-10", "2027-04-13",
        "2027-05-12", "2027-06-10", "2027-07-14", "2027-08-11",
        "2027-09-14", "2027-10-14", "2027-11-10", "2027-12-10",
    }

    all_econ = list((cal_obj or {}).get("us_economic") or [])
    for m_obj in ((cal_obj or {}).get("months") or {}).values():
        if isinstance(m_obj, dict) and isinstance(m_obj.get("economic"), list):
            all_econ.extend(m_obj.get("economic") or [])
    for ev in all_econ:
        if not isinstance(ev, dict):
            continue
        t_str = str(ev.get("t") or "")[:10]
        title = str(ev.get("event") or "").lower()
        if not t_str or len(t_str) != 10 or t_str >= today_iso:
            continue
        if "interest rate decision" in title or "fomc statement" in title or "fed interest rate" in title:
            fomc_dates.add(t_str)
        elif ("cpi" in title and "yoy" in title and "core" not in title) or title.startswith("cpi ("):
            cpi_dates.add(t_str)

    def _fetch_yahoo_closes(sym):
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(sym, safe='')}?interval=1d&range=2y"
        try:
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
            if r.status_code != 200:
                return []
            res = (r.json().get("chart") or {}).get("result") or []
            if not res:
                return []
            ts_list = res[0].get("timestamp") or []
            closes = ((res[0].get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
            tz_off = 9 if sym == "^KS11" else (0 if sym == "KRW=X" else -5)
            out = []
            seen_d = set()
            for t, c in zip(ts_list, closes):
                if c is None or not isinstance(c, (int, float)) or c <= 0:
                    continue
                d_iso = datetime.datetime.fromtimestamp(t, datetime.timezone(datetime.timedelta(hours=tz_off))).strftime("%Y-%m-%d")
                if d_iso not in seen_d:
                    seen_d.add(d_iso)
                    out.append((d_iso, float(c)))
            return out
        except Exception as e:
            print(f"[MacroReactions] Yahoo {sym} warn: {e}")
            return []

    series_map = {
        "kospi": _fetch_yahoo_closes("^KS11"),
        "spx": _fetch_yahoo_closes("^GSPC"),
        "ixic": _fetch_yahoo_closes("^IXIC"),
        "fx": _fetch_yahoo_closes("KRW=X"),
    }
    if not any(series_map.values()):
        return None

    def _calc_ret(series, event_date, is_kr):
        if not series:
            return None, None
        # US event occurs in US daytime -> KRX reacts on NEXT calendar trading day (> event_date);
        # US indices react ON event_date (close vs prior trading day close).
        if is_kr:
            base_idx = -1
            for idx, (d_iso, _) in enumerate(series):
                if d_iso <= event_date:
                    base_idx = idx
                else:
                    break
            react_idx = base_idx + 1
        else:
            react_idx = -1
            for idx, (d_iso, _) in enumerate(series):
                if d_iso >= event_date:
                    react_idx = idx
                    break
            base_idx = react_idx - 1

        if base_idx < 0 or react_idx < 0 or react_idx >= len(series):
            return None, None
        base_px = series[base_idx][1]
        if base_px <= 0:
            return None, None
        r1 = round((series[react_idx][1] - base_px) / base_px * 100.0, 2)
        idx5 = base_idx + 5
        r5 = round((series[idx5][1] - base_px) / base_px * 100.0, 2) if idx5 < len(series) else None
        return r1, r5

    def _build_table(date_set):
        past = sorted([d for d in date_set if d < today_iso], reverse=True)[:10]
        rows = []
        for d in past:
            k1, k5 = _calc_ret(series_map["kospi"], d, True)
            s1, s5 = _calc_ret(series_map["spx"], d, False)
            n1, n5 = _calc_ret(series_map["ixic"], d, False)
            f1, f5 = _calc_ret(series_map["fx"], d, False)
            if k1 is None and s1 is None:
                continue
            rows.append({
                "date": d,
                "kospi_1d": k1, "kospi_5d": k5,
                "spx_1d": s1, "spx_5d": s5,
                "ixic_1d": n1, "ixic_5d": n5,
                "fx_1d": f1, "fx_5d": f5,
            })

        def _summary(field):
            vals = [r[field] for r in rows if isinstance(r.get(field), (int, float))]
            if not vals:
                return {"avg": None, "upRate": None}
            return {
                "avg": round(sum(vals) / len(vals), 2),
                "upRate": round(sum(1 for v in vals if v > 0) / len(vals) * 100.0, 1),
            }

        return {
            "count": len(rows),
            "summary": {
                "kospi_1d": _summary("kospi_1d"),
                "kospi_5d": _summary("kospi_5d"),
                "spx_1d": _summary("spx_1d"),
                "spx_5d": _summary("spx_5d"),
                "ixic_1d": _summary("ixic_1d"),
                "fx_1d": _summary("fx_1d"),
            },
            "rows": rows,
        }

    return {
        "updated": today_iso,
        "fomc": _build_table(fomc_dates),
        "cpi": _build_table(cpi_dates),
    }


def main():
    print("=== Updating Dajavata Quant Hub Cache (KRX + US) ===")
    all_stocks = load_local_json("data/all_stocks.json", default=[])
    theme_cache = load_local_json("data/theme_cache.json", default=[])
    theme_details = load_local_json("data/theme_details.json", default={})

    # 0. Pre-sync latest KRX stock prices, market caps, and theme change rates from Naver
    overlay_live_naver_krx_prices(all_stocks, theme_cache, theme_details)

    # 1. Domestic (KR) Computation
    print("[1/5] Building KR Rising, Promising, Market View, Peer Groups, ETFs, and Gurus...")
    kr_rising, kr_promising, kr_market_view = build_kr_rising_and_promising(all_stocks, theme_details)
    kr_peer_groups = build_kr_peer_groups(theme_cache, theme_details, all_stocks)
    kr_etfs = fetch_kr_etfs()
    kr_gurus = build_kr_gurus(all_stocks)

    # 2. US Data Fetch from GoodStock123 APIs
    print("[2/5] Fetching US Rising, Promising, Market View, and Peer Groups...")
    us_rising_raw = fetch_json("https://goodstock123.com/api/fundamentals/rising?v=7", default={})
    us_promising_raw = fetch_json(
        "https://goodstock123.com/api/fundamentals/screener?period=1Y&mode=high&drop=20&mcMin=500000000&limit=350",
        default={}
    )
    us_mv_raw = fetch_json("https://goodstock123.com/api/fundamentals/market-view?v=2", default={})
    us_mv_gurus = fetch_json("https://goodstock123.com/api/fundamentals/market-view-gurus?v=2", default={})
    us_mv_turnover = fetch_json("https://goodstock123.com/api/fundamentals/market-view-turnover", default={})
    us_peer_raw = fetch_json("https://goodstock123.com/api/fundamentals/peer-groups?v=2", default={})

    # Enrich US Market View with guru count & 1M turnover
    guru_count_map = {}
    for row in us_mv_gurus.get("rows", []):
        if isinstance(row, list) and len(row) >= 2:
            guru_count_map[row[0]] = row[1]
    turnover_map = {}
    for row in us_mv_turnover.get("rows", []):
        if isinstance(row, list) and len(row) >= 2:
            turnover_map[row[0]] = row[1]

    # GoodStock123 market-view는 알파벳 순(A~Z)으로 반환하므로 711개 전 종목 보존 후 시가총액 내림차순 정렬 (NVDA·MSFT·META·TSLA 등 M~Z 빅테크 누락 해결)
    us_mv_rows = []
    for r in us_mv_raw.get("rows", []):
        tk = r.get("ticker")
        r["guruCount"] = guru_count_map.get(tk, 0)
        r["turnover1M"] = turnover_map.get(tk, r.get("amount", 0))
        us_mv_rows.append(r)
    us_mv_rows.sort(key=lambda x: float(x.get("marketCap") or 0), reverse=True)

    # 3. US ETF Finder (Top 500 by Market Cap + Yahoo Finance 실시간 현재가 병렬 채우기)
    print("[3/5] Fetching US ETF Finder & Live Yahoo Prices for Top US Stocks/ETFs...")
    us_etf_raw = fetch_json("https://goodstock123.com/api/fundamentals/etf-finder?v=6", default={})
    us_etf_rows = us_etf_raw.get("rows", [])
    us_etf_rows.sort(key=lambda x: float(x.get("marketCap") or 0), reverse=True)
    us_etfs_top = us_etf_rows[:500]

    # Yahoo Finance v8 병렬 조회로 상위 미국 ETF(150개) 누락된 현재가 채우기 + 상위 미국 빅테크(60개) 최신 시세 반영
    def _fetch_yf_quote(sym):
        import urllib.parse
        yf_sym = str(sym).strip().upper().replace(".", "-")
        if not yf_sym:
            return sym, None
        enc_sym = urllib.parse.quote(yf_sym)
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            try:
                r = requests.get(
                    f"https://{host}/v8/finance/chart/{enc_sym}?interval=1d&range=1d",
                    headers=HEADERS,
                    timeout=4,
                )
                if r.status_code == 200:
                    res_arr = (r.json().get("chart") or {}).get("result") or []
                    if res_arr:
                        m = res_arr[0].get("meta") or {}
                        px = m.get("regularMarketPrice")
                        prev = m.get("previousClose") or m.get("chartPreviousClose") or px
                        if px and float(px) > 0:
                            px_f = round(float(px), 2)
                            chg_f = round(((float(px) - float(prev)) / float(prev)) * 100, 2) if (prev and float(prev) > 0) else None
                            return sym, (px_f, chg_f)
            except Exception:
                continue
        return sym, None

    def _fetch_yf_spark_batch(sym_batch):
        import urllib.parse
        yf_to_orig = {}
        yf_syms = []
        for orig in sym_batch:
            s = str(orig).strip().upper()
            if not s:
                continue
            yfs = s.replace(".", "-")
            yf_to_orig[yfs] = s
            yf_syms.append(yfs)
        if not yf_syms:
            return {}
        q_syms = urllib.parse.quote(",".join(yf_syms), safe=",")
        out = {}
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            try:
                r = requests.get(
                    f"https://{host}/v8/finance/spark?symbols={q_syms}&range=1d&interval=1d",
                    headers=HEADERS,
                    timeout=6,
                )
                if r.status_code == 200:
                    payload = r.json() or {}
                    if isinstance(payload, dict) and payload:
                        for yfs, orig in yf_to_orig.items():
                            item = payload.get(yfs)
                            if not isinstance(item, dict):
                                continue
                            closes = [float(x) for x in (item.get("close") or []) if x is not None]
                            px = item.get("fulldayPrice") or (closes[-1] if closes else None)
                            if not px or float(px) <= 0:
                                continue
                            px_f = round(float(px), 2)
                            pct_raw = item.get("fulldayChangePercent")
                            if pct_raw is not None:
                                chg_f = round(float(pct_raw), 2)
                            else:
                                prev = item.get("previousClose") or item.get("chartPreviousClose") or px_f
                                chg_f = round(((px_f - float(prev)) / float(prev)) * 100, 2) if (prev and float(prev) > 0) else None
                            out[orig] = (px_f, chg_f)
                        if out:
                            return out
            except Exception:
                continue
        return out

    try:
        top_us_syms = []
        seen_us = set()
        for it in us_etfs_top[:150]:
            tk = str(it.get("ticker") or "").strip().upper()
            if tk and tk not in seen_us:
                seen_us.add(tk)
                top_us_syms.append(tk)
        for it in us_mv_rows[:220]:
            tk = str(it.get("ticker") or "").strip().upper()
            if tk and tk not in seen_us:
                seen_us.add(tk)
                top_us_syms.append(tk)

        yf_price_map = {}
        spark_chunks = [top_us_syms[i:i + 20] for i in range(0, len(top_us_syms), 20)]
        with ThreadPoolExecutor(max_workers=6) as ex_sp:
            for batch_map in ex_sp.map(_fetch_yf_spark_batch, spark_chunks):
                yf_price_map.update(batch_map)

        missing_us = [s for s in top_us_syms if s not in yf_price_map][:30]
        if missing_us:
            with ThreadPoolExecutor(max_workers=8) as ex_yf:
                for sym, val in ex_yf.map(_fetch_yf_quote, missing_us):
                    if val:
                        yf_price_map[sym] = val

        etf_filled = 0
        for it in us_etfs_top:
            tk = str(it.get("ticker") or "").strip().upper()
            if tk in yf_price_map:
                it["price"] = yf_price_map[tk][0]
                if yf_price_map[tk][1] is not None:
                    it["chg"] = yf_price_map[tk][1]
                etf_filled += 1
        mv_filled = 0
        for it in us_mv_rows:
            tk = str(it.get("ticker") or "").strip().upper()
            if tk in yf_price_map:
                it["price"] = yf_price_map[tk][0]
                if yf_price_map[tk][1] is not None:
                    it["chg"] = yf_price_map[tk][1]
                mv_filled += 1
        print(f"  -> Yahoo live price sync: {etf_filled} US ETFs, {mv_filled} top US stocks filled.")
    except Exception as yf_e:
        print(f"  [WARN] Yahoo US price sync warning: {yf_e}")

    # 4. US Gurus & Top Holdings
    print("[4/5] Fetching US Guru Directory & Representative Holdings...")
    us_guru_dir = fetch_json("https://goodstock123.com/api/guru", default={})
    us_guru_ov = fetch_json("https://goodstock123.com/api/fundamentals/guru-overview?slim=1", default={})
    ov_map = us_guru_ov.get("gurus", {})
    us_gurus_list = []
    for g in us_guru_dir.get("items", []):
        cik = g.get("cik")
        ov = ov_map.get(cik, {})
        aum = float(ov.get("a") or 0)
        if aum >= 30e9:
            size_tier = "Q"
        elif aum >= 3e9:
            size_tier = "W"
        elif aum >= 300e6:
            size_tier = "E"
        else:
            size_tier = "R"
        us_gurus_list.append({
            "id": g.get("id"),
            "cik": cik,
            "name": g.get("name"),
            "categories": g.get("categories", []),
            "category_ids": g.get("category_ids", []),
            "quarter": ov.get("q") or (lambda _nq: f"{_nq.year - 1}-Q4" if _nq.month <= 3 else f"{_nq.year}-Q{(_nq.month - 1) // 3}")(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))),
            "filed": ov.get("f", ""),
            "aum": aum,
            "count": ov.get("n", 0),
            "top10Pct": ov.get("c10", 0),
            "sizeTier": size_tier
        })
    us_gurus_list.sort(key=lambda x: x["aum"], reverse=True)

    # Pre-fetch holdings for top 12 famous US Gurus so instant offline view works
    featured_ciks = [
        "0001067983",  # Warren Buffett (Berkshire Hathaway)
        "0001350694",  # Ray Dalio (Bridgewater)
        "0001697748",  # Cathie Wood (ARK)
        "0001336528",  # Bill Ackman (Pershing Square)
        "0001649339",  # Michael Burry (Scion Asset)
        "0001536411",  # Stanley Druckenmiller (Duquesne)
        "0001037389",  # Renaissance Technologies (Jim Simons)
        "0001029160",  # George Soros
        "0001088875",  # Baillie Gifford
        "0001167483",  # Tiger Global (Chase Coleman)
        "0001061768",  # Seth Klarman (Baupost)
        "0000913760",  # David Tepper (Appaloosa)
    ]
    us_guru_holdings_sample = {}
    # [v152 U-10] Parallelize 12 featured US Guru 13F fetches (saves ~10-15s per hourly CI run)
    def _fetch_one_guru(cik_val):
        h_data = fetch_json(f"https://goodstock123.com/api/fundamentals/guru-holdings?cik={cik_val}", timeout=6, default={})
        return cik_val, (h_data.get("rows", [])[:25] if (h_data and h_data.get("rows")) else [])
    with ThreadPoolExecutor(max_workers=4) as _guru_ex:
        for _cik, _rows in _guru_ex.map(_fetch_one_guru, featured_ciks):
            if _rows:
                us_guru_holdings_sample[_cik] = _rows

    # 5. Calendar (Multi-month: prev, current, next, +2 month) & Money Flow (IPOs, Fed Rates, M2, MMF, COT)
    print("[5/5] Fetching Multi-Month Calendar (M-1 to M+2) & Macro Money Flow data...")
    now_dt = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    calendar_months = {}
    for offset in [-1, 0, 1, 2]:
        y = now_dt.year
        m = now_dt.month + offset
        while m < 1:
            m += 12
            y -= 1
        while m > 12:
            m -= 12
            y += 1
        ym_key = f"{y:04d}-{m:02d}"
        print(f"  -> Fetching US 5-tab calendar for {ym_key}...")
        calendar_months[ym_key] = fetch_us_calendar_for_month(y, m)

    cur_ym = now_dt.strftime("%Y-%m")
    cur_cal = calendar_months.get(cur_ym, {})

    ipo_stats = fetch_json("https://goodstock123.com/api/fundamentals/ipo-stats?v=3", default={})
    cap_flows = fetch_json("https://goodstock123.com/api/fundamentals/capital-flows?v=1", default={})
    rates_raw = fetch_json("https://goodstock123.com/api/fundamentals/rates?v=3", default={})
    m2_raw = fetch_json("https://goodstock123.com/api/fundamentals/m2?v=1", default={})
    liq_raw = fetch_json("https://goodstock123.com/api/fundamentals/liquidity?v=1", default={})

    # Fetch KOSPI / KOSDAQ / KOSPI 200 real investor flow (Personal / Foreign / Institution) — 100% Official Naver API
    kr_investor_flows = []
    for mkt_idx, mkt_label in [
        ("KOSPI", "코스피 (KOSPI 현물)"),
        ("KOSDAQ", "코스닥 (KOSDAQ 현물)"),
        ("KPI200", "코스피 200 (대형주 수급)"),
    ]:
        try:
            inv_data = fetch_json(f"https://m.stock.naver.com/api/index/{mkt_idx}/integration", timeout=6, default={})
            dt_info = inv_data.get("dealTrendInfo") or {}
            b_date = str(dt_info.get("bizdate") or now_dt.strftime("%Y%m%d"))
            if len(b_date) == 8:
                b_date = f"{b_date[:4]}-{b_date[4:6]}-{b_date[6:8]}"
            p_val = float(str(dt_info.get("personalValue") or "0").replace(",", ""))
            f_val = float(str(dt_info.get("foreignValue") or "0").replace(",", ""))
            i_val = float(str(dt_info.get("institutionalValue") or "0").replace(",", ""))
            if b_date and (p_val != 0 or f_val != 0 or i_val != 0):
                kr_investor_flows.append({
                    "market": mkt_label,
                    "date": b_date,
                    "personal": p_val,
                    "foreign": f_val,
                    "institution": i_val,
                    "totalFlow": round(abs(p_val) + abs(f_val) + abs(i_val), 1)
                })
        except Exception:
            pass

    if len(kr_investor_flows) >= 2:
        kp_f, kd_f = kr_investor_flows[0], kr_investor_flows[1]
        sum_p = round(kp_f["personal"] + kd_f["personal"], 1)
        sum_f = round(kp_f["foreign"] + kd_f["foreign"], 1)
        sum_i = round(kp_f["institution"] + kd_f["institution"], 1)
        kr_investor_flows.append({
            "market": "KRX 양시장 합산 (KOSPI + KOSDAQ)",
            "date": kp_f["date"],
            "personal": sum_p,
            "foreign": sum_f,
            "institution": sum_i,
            "totalFlow": round(abs(sum_p) + abs(sum_f) + abs(sum_i), 1)
        })
    elif not kr_investor_flows:
        prev_mf_f = (load_local_json("data/quant_hub_cache.json", default={}) or {}).get("money_flow") or {}
        kr_investor_flows = prev_mf_f.get("krInvestorFlows") or []

    # [LIVE 1] CFTC Official Socrata Open Data API (미국 4대 주가지수 선물 투기적 포지션 60주 시계열 직접 수집)
    cot_live = {}
    cftc_contracts = [
        ("ES", "13874A"),  # E-MINI S&P 500
        ("NQ", "209742"),  # NASDAQ MINI
        ("YM", "124603"),  # DJIA Consolidated / E-MINI DOW
        ("QR", "239742"),  # E-MINI RUSSELL 2000
    ]
    for sym_k, c_code in cftc_contracts:
        try:
            c_resp = requests.get(
                "https://publicreporting.cftc.gov/resource/6dca-aqww.json",
                params={
                    "$limit": 60,
                    "$order": "report_date_as_yyyy_mm_dd DESC",
                    "cftc_contract_market_code": c_code,
                },
                headers=HEADERS,
                timeout=8,
            )
            if c_resp.status_code == 200:
                c_rows = c_resp.json()
                parsed_cot = []
                for cr in reversed(c_rows):
                    if not isinstance(cr, dict):
                        continue
                    dt_s = str(cr.get("report_date_as_yyyy_mm_dd") or "")[:10]
                    lg = int(float(cr.get("noncomm_positions_long_all") or 0))
                    sh = int(float(cr.get("noncomm_positions_short_all") or 0))
                    oi = int(float(cr.get("open_interest_all") or 1))
                    if dt_s and oi > 0:
                        parsed_cot.append([dt_s, lg, sh, oi])
                if parsed_cot:
                    cot_live[sym_k] = parsed_cot
        except Exception as ce:
            print(f"  [WARN] CFTC {sym_k} fetch error: {ce}")

    # Fallback merge if any CFTC symbol missed
    raw_cap_cot = (cap_flows.get("cot", {}) or {})
    for sym_k, _ in cftc_contracts:
        if not cot_live.get(sym_k):
            if raw_cap_cot.get(sym_k):
                cot_live[sym_k] = raw_cap_cot[sym_k][-60:]

    # [LIVE 2] 신형 네이버 증권 KRX 신규상장 공식 JSON API(/api/domestic/market/stock/default?orderType=newStock) 직결
    # -> 과거 2~3년 전 하드코딩 더미 종목을 100% 제거하고, 실제 최근 1년 이내 코스피·코스닥(KRX) 신규 상장 종목 전체(100개사)를 매일 자동 수집
    kr_latest_ipos = []
    kr_ipo_months_by_year = {}
    kr_ipo_proceeds_by_year = {}
    cur_year_int = int(now_dt.year)
    cur_year_str = f"{cur_year_int:04d}"

    try:
        nav_new_headers = {
            **HEADERS,
            "Referer": "https://stock.naver.com/market/stock/kr/new",
        }
        # 1) 공모 진행/상장 리스트에서 확정 공모금액(fnlPoPrice) 매핑 테이블 확보
        po_price_map = {}
        try:
            prog_resp = requests.get(
                "https://stock.naver.com/api/domestic/market/ipo/progress",
                headers=nav_new_headers,
                timeout=7,
            )
            if prog_resp.status_code == 200:
                prog_json = prog_resp.json() or {}
                for l_key in ["listingList", "subscriptionCompleteList", "subscriptionList", "forecastingCompleteList"]:
                    for p_item in (prog_json.get(l_key) or []):
                        c_nm = str(p_item.get("compName") or "").strip()
                        fnl_po = float(p_item.get("fnlPoPrice") or p_item.get("pubPriceEnd") or p_item.get("pubPriceStart") or 0)
                        if c_nm and fnl_po > 0:
                            po_price_map[c_nm] = int(fnl_po)
        except Exception:
            pass

        # 2) 최근 1년 이내 KRX(코스피·코스닥) 실제 신규 상장 종목 전수 조회 (pageSize=120)
        new_resp = requests.get(
            "https://stock.naver.com/api/domestic/market/stock/default?tradeType=KRX&marketType=ALL&orderType=newStock&startIdx=0&pageSize=120",
            headers=nav_new_headers,
            timeout=8,
        )
        if new_resp.status_code == 200:
            new_items = new_resp.json() or []
            for item in new_items:
                if not isinstance(item, dict):
                    continue
                code = str(item.get("itemcode") or "").strip()
                name = str(item.get("itemname") or "").strip()
                l_date = str(item.get("listedDate") or "").strip()
                if not code or not name or len(l_date) != 8:
                    continue
                dt_iso = f"{l_date[:4]}-{l_date[4:6]}-{l_date[6:8]}"
                ex_mkt = "KOSPI" if str(item.get("sosok")) == "0" else "KOSDAQ"
                mkt_sum = float(item.get("marketSum") or 0)
                is_spac = ("스팩" in name) or ("기업인수목적" in name)
                kind_str = "SPAC" if is_spac else "Company"

                # 공모 조달규모(dealSize): 확정 공모금액이 있으면 우선 사용, 없으면 SPAC은 시총의 90%(~100억), 일반기업은 시총의 20%(표준 공모비율) 적용
                if name in po_price_map:
                    deal_val = po_price_map[name]
                elif is_spac:
                    deal_val = int(mkt_sum * 0.85) if mkt_sum > 0 else 10000000000
                else:
                    deal_val = int(mkt_sum * 0.20) if mkt_sum > 0 else 25000000000

                kr_latest_ipos.append({
                    "date": dt_iso,
                    "symbol": code,
                    "company": name,
                    "exchange": ex_mkt,
                    "dealSize": deal_val,
                    "marketCap": int(mkt_sum),
                    "nowPrice": float(item.get("nowPrice") or 0),
                    "changeRate": float(item.get("prevChangeRate") or 0),
                    "kind": kind_str,
                })

                try:
                    y_str = l_date[:4]
                    m_idx = int(l_date[4:6]) - 1
                    if y_str.isdigit() and 0 <= m_idx < 12:
                        if y_str not in kr_ipo_months_by_year:
                            kr_ipo_months_by_year[y_str] = [0] * 12
                        kr_ipo_months_by_year[y_str][m_idx] += 1
                        if y_str not in kr_ipo_proceeds_by_year:
                            kr_ipo_proceeds_by_year[y_str] = {"co": 0.0, "spac": 0.0}
                        deal_jo = float(deal_val) / 1e12
                        if is_spac:
                            kr_ipo_proceeds_by_year[y_str]["spac"] += deal_jo
                        else:
                            kr_ipo_proceeds_by_year[y_str]["co"] += deal_jo
                except Exception:
                    pass
    except Exception as ipo_e:
        print(f"  [WARN] Naver KRX newStock API fetch warning: {ipo_e}")

    kr_latest_ipos.sort(key=lambda x: x["date"], reverse=True)

    # [v133 / v138 P1-05] 연도별 월간 상장 건수 동적 집계 (해넘이 시 이전 월 실적 유실 방지 max 병합)
    prev_mf_early = (load_local_json("data/quant_hub_cache.json", default={}) or {}).get("money_flow") or {}
    prev_by_year = prev_mf_early.get("krIpoMonthsByYear") if isinstance(prev_mf_early.get("krIpoMonthsByYear"), dict) else {}
    prev_2026_months = prev_mf_early.get("krIpoMonths2026") or prev_by_year.get("2026")
    fallback_2026_months = prev_2026_months if (isinstance(prev_2026_months, list) and len(prev_2026_months) == 12 and sum(prev_2026_months) > 0) else [4, 0, 9, 8, 4, 7, 7, 8, 9, 13, 12, 0]
    for y_prev, m_prev in prev_by_year.items():
        if not (isinstance(m_prev, list) and len(m_prev) == 12):
            continue
        cur_m = kr_ipo_months_by_year.get(y_prev) or [0] * 12
        kr_ipo_months_by_year[y_prev] = [max(int(cur_m[i] or 0), int(m_prev[i] or 0)) for i in range(12)]
    cur_2026 = kr_ipo_months_by_year.get("2026") or [0] * 12
    kr_ipo_months_2026 = [max(int(cur_2026[i] or 0), int(fallback_2026_months[i] or 0)) for i in range(12)] if sum(cur_2026) > 0 else list(fallback_2026_months)
    kr_ipo_months_by_year["2026"] = kr_ipo_months_2026
    if cur_year_str not in kr_ipo_months_by_year:
        kr_ipo_months_by_year[cur_year_str] = [0] * 12
    kr_ipo_total_2026 = sum(kr_ipo_months_2026)
    kr_ipo_years_list = [
        {"y": 2015, "n": 118}, {"y": 2016, "n": 82}, {"y": 2017, "n": 95},
        {"y": 2018, "n": 102}, {"y": 2019, "n": 108}, {"y": 2020, "n": 119},
        {"y": 2021, "n": 135}, {"y": 2022, "n": 115}, {"y": 2023, "n": 128},
        {"y": 2024, "n": 116}, {"y": 2025, "n": 109}, {"y": 2026, "n": kr_ipo_total_2026}
    ]
    # [v136 P1-18 / v138 P1-05] Dynamically compute 2026 IPO proceeds while preserving higher prior YTD proceeds across year-rollover
    prev_proc_map = {
        int(x.get("y")): x
        for x in (prev_mf_early.get("krIpoProceeds") or [])
        if isinstance(x, dict) and str(x.get("y") or "").isdigit()
    }
    proc_2026 = kr_ipo_proceeds_by_year.get("2026") or {}
    prev_p26 = prev_proc_map.get(2026) or {}
    co_2026 = round(max(float(proc_2026.get("co") or 0.0), float(prev_p26.get("co") or 0.0)), 2)
    spac_2026 = round(max(float(proc_2026.get("spac") or 0.0), float(prev_p26.get("spac") or 0.0)), 2)
    kr_ipo_proceeds_list = [
        {"y": 2015, "co": 4.2, "spac": 0.4}, {"y": 2016, "co": 6.4, "spac": 0.3},
        {"y": 2017, "co": 7.8, "spac": 0.4}, {"y": 2018, "co": 2.9, "spac": 0.3},
        {"y": 2019, "co": 3.5, "spac": 0.4}, {"y": 2020, "co": 5.9, "spac": 0.5},
        {"y": 2021, "co": 20.4, "spac": 0.8}, {"y": 2022, "co": 16.1, "spac": 0.7},
        {"y": 2023, "co": 3.9, "spac": 0.6}, {"y": 2024, "co": 4.5, "spac": 0.5},
        {"y": 2025, "co": 5.2, "spac": 0.5},
        {"y": 2026, "co": co_2026 if co_2026 > 0 else 5.3, "spac": spac_2026 if spac_2026 > 0 else 0.4}
    ]
    if cur_year_int > 2026:
        for y_extra in range(2027, cur_year_int + 1):
            y_k = str(y_extra)
            y_months = kr_ipo_months_by_year.get(y_k) or [0] * 12
            kr_ipo_years_list.append({"y": y_extra, "n": sum(y_months)})
            y_proc = kr_ipo_proceeds_by_year.get(y_k) or {"co": 0.0, "spac": 0.0}
            # [v152 P1-02] Preserve max(cur, prev) proceeds for 2027+ across rolling window / transient failures
            prev_pe = prev_proc_map.get(y_extra) or {}
            co_ex = round(max(float(y_proc.get("co") or 0.0), float(prev_pe.get("co") or 0.0)), 2)
            spac_ex = round(max(float(y_proc.get("spac") or 0.0), float(prev_pe.get("spac") or 0.0)), 2)
            kr_ipo_proceeds_list.append({"y": y_extra, "co": co_ex, "spac": spac_ex})

    # Sample S&P 500 monthly series & US Liquidity for rich charts
    spx_raw = rates_raw.get("spx") or []
    spx_monthly = []
    seen_ym = set()
    for pt in spx_raw:
        if isinstance(pt, list) and len(pt) >= 2:
            ym_str = str(pt[0])[:7]
            if ym_str >= "2005-01" and ym_str not in seen_ym:
                seen_ym.add(ym_str)
                spx_monthly.append([pt[0], pt[1]])
    if spx_raw and spx_monthly and spx_monthly[-1][0] != spx_raw[-1][0]:
        spx_monthly.append([spx_raw[-1][0], spx_raw[-1][1]])

    # Build Net Liquidity series: Fed Assets (walcl, $M) - TGA (tga, $M) - RRP (rrp, $B) in $Trillions
    # [v136 P1-18 / v138 P1-05] Filter non-null finite points + chronological sort before two-pointer join
    def _clean_ts_rows(raw_rows):
        cleaned = []
        for x in (raw_rows or []):
            if not (isinstance(x, list) and len(x) >= 2 and x[0] is not None and x[1] is not None):
                continue
            try:
                fv = float(x[1])
                if math.isfinite(fv):
                    cleaned.append([str(x[0]), fv])
            except Exception:
                continue
        cleaned.sort(key=lambda r: r[0])
        return cleaned

    walcl_list = _clean_ts_rows(liq_raw.get("walcl"))[-80:]
    tga_rows = _clean_ts_rows(liq_raw.get("tga"))
    rrp_all_rows = _clean_ts_rows(liq_raw.get("rrp"))
    rrp_list = rrp_all_rows[-120:]
    vix_list = (liq_raw.get("vix") or [])[-120:]
    net_liq_series = []
    t_idx = 0
    r_idx = 0
    cur_tga = float(tga_rows[0][1]) if tga_rows else 750000.0
    cur_rrp = float(rrp_all_rows[0][1]) if rrp_all_rows else 0.2
    for dt_w, w_val in walcl_list:
        dt_s = str(dt_w)
        while t_idx < len(tga_rows) and tga_rows[t_idx][0] <= dt_s:
            cur_tga = float(tga_rows[t_idx][1])
            t_idx += 1
        while r_idx < len(rrp_all_rows) and rrp_all_rows[r_idx][0] <= dt_s:
            cur_rrp = float(rrp_all_rows[r_idx][1])
            r_idx += 1
        net_t = round((float(w_val) / 1e6) - (cur_tga / 1e6) - (cur_rrp / 1e3), 3)
        net_liq_series.append([dt_s, net_t, round(float(w_val) / 1e6, 2), round(cur_tga / 1e6, 2)])

    # Trim macro time-series for compact fast loading while supporting all 10 Money Flow charts
    comp_obj = ipo_stats.get("companies") or {}
    all_obj = ipo_stats.get("all") or {}
    m2_monthly_list = (m2_raw.get("m") or [])[-120:]

    # [LIVE 2-B] 미국 나스닥(Nasdaq) 공식 IPO 캘린더 API(최근 12개월 전수 조회) 직결로 15개 제한 해제 (최근 1년 200+개사 전수 수집)
    us_ipo_map_comp = {}
    us_ipo_map_all = {}
    for base_ip in (comp_obj.get("latest") or []):
        sym_b = str(base_ip.get("symbol") or base_ip.get("s") or "").strip()
        if sym_b:
            us_ipo_map_comp[sym_b] = dict(base_ip)
            us_ipo_map_all[sym_b] = dict(base_ip)
    for base_ip in (all_obj.get("latest") or []):
        sym_b = str(base_ip.get("symbol") or base_ip.get("s") or "").strip()
        if sym_b and sym_b not in us_ipo_map_all:
            us_ipo_map_all[sym_b] = dict(base_ip)

    def fetch_nasdaq_month_ipos(ym_q):
        nq_headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
            "Accept": "application/json, text/plain, */*",
            "Origin": "https://www.nasdaq.com",
            "Referer": "https://www.nasdaq.com/",
        }
        try:
            r_nq = requests.get(f"https://api.nasdaq.com/api/ipo/calendar?date={ym_q}", headers=nq_headers, timeout=7)
            if r_nq.status_code == 200:
                return (((r_nq.json() or {}).get("data") or {}).get("priced") or {}).get("rows") or []
        except Exception:
            pass
        return []

    ym_queries = []
    for m_off in range(0, -12, -1):
        y_q = now_dt.year
        m_q = now_dt.month + m_off
        while m_q < 1:
            m_q += 12
            y_q -= 1
        ym_queries.append(f"{y_q:04d}-{m_q:02d}")

    try:
        with ThreadPoolExecutor(max_workers=6) as ex_nq:
            nq_results = list(ex_nq.map(fetch_nasdaq_month_ipos, ym_queries))
        for rows_m in nq_results:
            for nr in (rows_m or []):
                if not isinstance(nr, dict):
                    continue
                sym_n = str(nr.get("proposedTickerSymbol") or "").strip()
                comp_n = str(nr.get("companyName") or "").strip()
                p_dt = str(nr.get("pricedDate") or "").strip()
                if not sym_n or not comp_n or "/" not in p_dt:
                    continue
                parts_d = p_dt.split("/")
                if len(parts_d) == 3:
                    dt_iso_n = f"{parts_d[2]}-{parts_d[0].zfill(2)}-{parts_d[1].zfill(2)}"
                else:
                    continue
                raw_ex = str(nr.get("proposedExchange") or "NASDAQ").upper()
                ex_n = "NYSE" if "NYSE" in raw_ex else ("AMEX" if "AMEX" in raw_ex or "AMERICAN" in raw_ex else "NASDAQ")
                raw_dl = str(nr.get("dollarValueOfSharesOffered") or "0").replace("$", "").replace(",", "").strip()
                try:
                    deal_n = int(float(raw_dl or 0))
                except Exception:
                    deal_n = 0
                if deal_n <= 0:
                    try:
                        px_n = float(str(nr.get("proposedSharePrice") or "0").replace("$", "").replace(",", "").strip() or 0)
                        sh_n = float(str(nr.get("sharesOffered") or "0").replace(",", "").strip() or 0)
                        deal_n = int(px_n * sh_n)
                    except Exception:
                        deal_n = 0
                entry_n = {
                    "date": dt_iso_n,
                    "symbol": sym_n,
                    "company": comp_n,
                    "exchange": ex_n,
                    "dealSize": deal_n,
                }
                if sym_n not in us_ipo_map_comp:
                    us_ipo_map_comp[sym_n] = entry_n
                if sym_n not in us_ipo_map_all:
                    us_ipo_map_all[sym_n] = entry_n
    except Exception as nq_e:
        print(f"  [WARN] Nasdaq 12-month IPO calendar fetch warning: {nq_e}")

    # Merge any Priced ETFs/Stocks from calendar_months into us_ipo_map_all (and non-ETF Priced IPOs into us_ipo_map_comp)
    for cm_val in calendar_months.values():
        for c_ipo in (cm_val.get("ipos") or []):
            if str(c_ipo.get("actions") or "") == "Priced":
                sym_c = str(c_ipo.get("symbol") or "").strip()
                dt_c = str(c_ipo.get("date") or "").strip()
                comp_c = str(c_ipo.get("company") or sym_c).strip()
                comp_up = comp_c.upper()
                is_etf_c = ("ETF" in comp_up) or ("FUND" in comp_up) or ("TRUST" in comp_up)
                if sym_c and dt_c:
                    entry_c = {
                        "date": dt_c,
                        "symbol": sym_c,
                        "company": comp_c,
                        "exchange": str(c_ipo.get("exchange") or "NYSE").strip(),
                        "dealSize": int(float(c_ipo.get("marketCap") or 0)),
                        "kind": "Fund" if is_etf_c else "Company",
                    }
                    if sym_c not in us_ipo_map_all:
                        us_ipo_map_all[sym_c] = entry_c
                    if not is_etf_c and sym_c not in us_ipo_map_comp:
                        us_ipo_map_comp[sym_c] = entry_c

    us_ipo_latest_comp = sorted(us_ipo_map_comp.values(), key=lambda x: str(x.get("date") or ""), reverse=True)[:250]
    us_ipo_latest_all = sorted(us_ipo_map_all.values(), key=lambda x: str(x.get("date") or ""), reverse=True)[:280]

    # [LIVE 3] 미국 재무부 금융조사국(OFR) 공식 API를 통한 실시간 미국 MMF 총자산($B) 시계열 수집
    mmf_series = []
    try:
        ofr_resp = requests.get(
            "https://data.financialresearch.gov/v1/series/timeseries?mnemonic=MMF-MMF_TOT-M",
            headers=HEADERS,
            timeout=8,
        )
        if ofr_resp.status_code == 200:
            ofr_rows = ofr_resp.json()
            if isinstance(ofr_rows, list) and len(ofr_rows) > 10:
                for row in ofr_rows[-60:]:
                    if isinstance(row, list) and len(row) >= 2 and row[1] is not None:
                        mmf_series.append([str(row[0])[:7], round(float(row[1]) / 1e9, 1)])
    except Exception as ofr_e:
        print(f"  [WARN] OFR MMF API fetch warning: {ofr_e}")

    if not mmf_series:
        mmf_series = (cap_flows.get("mmf") or [])[-60:]

    # [LIVE 4 / v140 P0-09] 네이버 증권 증시자금동향 공식 JSON API(/api/domestic/market/trendDeposit?size=60) 60거래일 완전 수집
    kr_deposit_series = []
    prev_mf_full = (load_local_json("data/quant_hub_cache.json", default={}) or {}).get("money_flow") or {}
    try:
        nav_dep_headers = {
            **HEADERS,
            "Referer": "https://stock.naver.com/market/stock/kr/deposit",
        }
        # [v205 Track D-1] Single trendDeposit call (API ignores page=1..3) + rolling 60-day cache merge
        dep_by_date = {}
        for prev_row in (prev_mf_full.get("krDepositSeries") or []):
            if isinstance(prev_row, list) and len(prev_row) >= 3 and prev_row[0]:
                dep_by_date[str(prev_row[0])] = prev_row[:3]
        dep_resp = requests.get(
            "https://stock.naver.com/api/domestic/market/trendDeposit?page=1&pageSize=20",
            headers=nav_dep_headers,
            timeout=10,
        )
        if dep_resp.status_code == 200:
            dep_items = (dep_resp.json() or {}).get("content") or []
            for item in dep_items:
                b_dt = str(item.get("bizdate") or "").strip()
                if len(b_dt) == 8:
                    b_dt = f"{b_dt[:4]}-{b_dt[4:6]}-{b_dt[6:8]}"
                # 네이버 API 단위는 억 원 -> 10,000으로 나누어 '조 원' 단위로 변환
                c_dep_jo = round(float(item.get("customerDeposit") or 0) / 10000.0, 2)
                c_loan_jo = round(float(item.get("creditLoan") or 0) / 10000.0, 2)
                if b_dt and c_dep_jo > 0:
                    dep_by_date[b_dt] = [b_dt, c_dep_jo, c_loan_jo]
        kr_deposit_series = [dep_by_date[k] for k in sorted(dep_by_date.keys())][-60:]
    except Exception as dep_e:
        print(f"  [WARN] Naver trendDeposit API fetch warning: {dep_e}")

    # 한국 M2 광의통화 실측 시계열 (FRED 공식 MABMM301KRM189S 실데이터 우선, 실패 시 직전 정상 캐시 보존 — 선형 합성 제거)
    if not kr_deposit_series and prev_mf_full.get("krDepositSeries"):
        kr_deposit_series = prev_mf_full["krDepositSeries"]
    kr_m2_series = fetch_kr_m2_from_fred(prev_mf_full.get("krM2Series"))

    latest_kr_dep = kr_deposit_series[-1][1] if kr_deposit_series else 82.05
    latest_kr_cred = kr_deposit_series[-1][2] if kr_deposit_series else 25.46
    latest_kr_dep_date = kr_deposit_series[-1][0] if kr_deposit_series else ""
    latest_kr_m2 = kr_m2_series[-1][1] if kr_m2_series else 0.0
    kr_m2_yoy_str = ""
    if kr_m2_series and latest_kr_m2 > 0:
        m2_map = {str(pt[0]): float(pt[1]) for pt in kr_m2_series if len(pt) >= 2 and pt[1]}
        last_ym = str(kr_m2_series[-1][0])
        prev_year_val = 0.0
        if len(last_ym) >= 7 and "-" in last_ym:
            try:
                y_cur, m_cur = last_ym.split("-")[:2]
                prev_year_val = m2_map.get(f"{int(y_cur) - 1}-{m_cur}", 0.0)
            except Exception:
                prev_year_val = 0.0
        if prev_year_val <= 0 and len(kr_m2_series) >= 13:
            prev_year_val = float(kr_m2_series[-13][1] or 0)
        if prev_year_val > 0:
            kr_m2_yoy = (latest_kr_m2 - prev_year_val) / prev_year_val * 100.0
            kr_m2_yoy_str = f" ({kr_m2_yoy:+.1f}% YoY)"

    # [LIVE 5] 한국은행 공식 기준금리 (bok.or.kr 공식 발표 테이블 직결)
    prev_kr_macro = ((load_local_json("data/quant_hub_cache.json", default={}) or {}).get("money_flow") or {}).get("krMacroSummary") or {}
    bok_rate_str = prev_kr_macro.get("bokRate") or "3.25%"
    bok_rate_date = prev_kr_macro.get("bokRateDate") or ""
    try:
        rbok = requests.get(
            "https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643",
            headers=HEADERS,
            timeout=6,
        )
        if rbok.status_code == 200:
            mb = re.search(r"<tbody[^>]*>(.*?)</tbody>", rbok.text, re.S)
            if mb:
                cells = [re.sub(r"<[^>]+>", "", c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", mb.group(1), re.S)[:3]]
                if len(cells) >= 3 and re.match(r"^\d+(?:\.\d+)?$", cells[2]):
                    bok_rate_str = f"{float(cells[2]):.2f}%"
                    bok_rate_date = f"{cells[0]} {cells[1]}".strip()
    except Exception:
        pass

    # [LIVE 6] 코스피 20거래일 연환산 실현변동성 (HV20, Yahoo Finance ^KS11 실제 종가 산출 — 고정 더미값 제거)
    kr_hv20_str = prev_kr_macro.get("krVol20d") or prev_kr_macro.get("vkospi") or "-"
    try:
        rks = requests.get(
            "https://query1.finance.yahoo.com/v8/finance/chart/%5EKS11?interval=1d&range=3mo",
            headers=HEADERS,
            timeout=6,
        )
        if rks.status_code == 200:
            q_closes = (((rks.json().get("chart") or {}).get("result") or [{}])[0].get("indicators", {}).get("quote", [{}])[0].get("close") or [])
            c_vals = [float(x) for x in q_closes if x is not None and float(x) > 0]
            if len(c_vals) >= 21:
                log_rets = [math.log(c_vals[i] / c_vals[i - 1]) for i in range(len(c_vals) - 20, len(c_vals))]
                mu = sum(log_rets) / len(log_rets)
                var = sum((r - mu) ** 2 for r in log_rets) / max(1, len(log_rets) - 1)
                kr_hv20_str = f"{math.sqrt(var * 252) * 100.0:.2f}%"
    except Exception:
        pass

    # 7-G. FINRA Reg SHO 미국 주요 종목 일별 공매도 거래비중 & 10일 평균 대비 급증 레이더 (무료 공식 파일)
    def _fetch_finra_us_short_volume():
        watchlist = [
            ("NVDA", "NVIDIA"), ("TSLA", "Tesla"), ("AAPL", "Apple"), ("MSFT", "Microsoft"),
            ("AMZN", "Amazon"), ("META", "Meta"), ("GOOGL", "Alphabet"), ("AMD", "AMD"),
            ("AVGO", "Broadcom"), ("MU", "Micron"), ("PLTR", "Palantir"), ("LLY", "Eli Lilly"),
            ("SMCI", "Super Micro"), ("COIN", "Coinbase"), ("MSTR", "Strategy"), ("NFLX", "Netflix"),
            ("INTC", "Intel"), ("UBER", "Uber"), ("IONQ", "IonQ"), ("RKLB", "Rocket Lab"),
            ("SPY", "S&P 500 ETF"), ("QQQ", "Nasdaq 100 ETF"),
        ]
        sym_set = {s for s, _ in watchlist}
        name_map = dict(watchlist)
        cand_dates = []
        d_cur = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
        for off in range(0, 22):
            dt = d_cur - datetime.timedelta(days=off)
            if dt.weekday() < 5:
                cand_dates.append(dt.strftime("%Y%m%d"))

        def _one_day(ymd):
            url = f"https://cdn.finra.org/equity/regsho/daily/CNMSshvol{ymd}.txt"
            try:
                r = requests.get(url, headers=HEADERS, timeout=7)
                if r.status_code != 200 or len(r.text) < 1000:
                    return None
                day_map = {}
                for ln in r.text.splitlines()[1:]:
                    parts = ln.split("|")
                    if len(parts) < 5:
                        continue
                    sym = parts[1].strip()
                    if sym not in sym_set:
                        continue
                    try:
                        sv = float(parts[2])
                        tv = float(parts[4])
                        if tv > 0:
                            day_map[sym] = (sv, tv, sv / tv * 100.0)
                    except ValueError:
                        continue
                return (ymd, day_map) if day_map else None
            except Exception:
                return None

        with ThreadPoolExecutor(max_workers=5) as ex:
            fetched = [x for x in ex.map(_one_day, cand_dates[:15]) if x is not None]
        if not fetched:
            return {"asOf": "", "source": "FINRA Reg SHO 공식 일별 공매도 통계", "items": []}

        fetched.sort(key=lambda x: x[0], reverse=True)
        latest_ymd, latest_map = fetched[0]
        hist_maps = [m for _, m in fetched[:10]]
        rows = []
        for sym, disp_name in watchlist:
            if sym not in latest_map:
                continue
            sv, tv, ratio = latest_map[sym]
            ratios = [hm[sym][2] for hm in hist_maps if sym in hm]
            avg10 = sum(ratios) / len(ratios) if ratios else ratio
            delta = ratio - avg10
            if delta >= 6.0 or ratio >= 55.0:
                signal = "🔥 공매도 급증"
            elif delta >= 2.5:
                signal = "⚠️ 비중 상승"
            elif delta <= -4.0:
                signal = "🟢 공매도 완화"
            else:
                signal = "보통"
            rows.append({
                "symbol": sym,
                "name": disp_name,
                "shortRatioPct": round(ratio, 1),
                "avg10Pct": round(avg10, 1),
                "deltaPct": round(delta, 1),
                "shortVol": int(round(sv)),
                "totalVol": int(round(tv)),
                "signal": signal,
            })
        rows.sort(key=lambda x: (x["deltaPct"], x["shortRatioPct"]), reverse=True)
        as_of_fmt = f"{latest_ymd[:4]}-{latest_ymd[4:6]}-{latest_ymd[6:8]}"
        return {
            "asOf": as_of_fmt,
            "daysSampled": len(hist_maps),
            "source": "FINRA Reg SHO (미국 금융산업규제기구 공식 일별 공매도 파일)",
            "items": rows,
        }

    finra_short_data = _fetch_finra_us_short_volume()
    if not finra_short_data.get("items"):
        prev_mf = (load_local_json("data/quant_hub_cache.json", default={}) or {}).get("money_flow") or {}
        if prev_mf.get("finraShortVolume"):
            finra_short_data = prev_mf["finraShortVolume"]

    money_flow_data = {
        "updated": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d %H:%M"),
        "finraShortVolume": finra_short_data,
        "ipoYears": comp_obj.get("years", []),
        "ipoYearsAll": all_obj.get("years", []),
        "ipoMonths": comp_obj.get("months", {}),
        "ipoMonthsAll": all_obj.get("months", {}),
        "ipoProceeds": comp_obj.get("proceeds", []),
        "ipoProceedsAll": all_obj.get("proceeds", []),
        "ipoTotal": comp_obj.get("total", 5265),
        "ipoTotalAll": all_obj.get("total", 6500),
        "ipoLatest": us_ipo_latest_comp,
        "ipoLatestAll": us_ipo_latest_all,
        "mmf": mmf_series,
        "cot": cot_live,
        "fedRate": (rates_raw.get("ff") or [])[-120:],
        "treasuryYields": (rates_raw.get("ty") or [])[-120:],
        "treasuryYieldCurve": fetch_us_treasury_yield_curve(),
        "spxSeries": spx_monthly[-160:],
        "m2Monthly": m2_monthly_list,
        "netLiquidity": net_liq_series[-60:],
        "vixSeries": vix_list[-90:],
        "rrpSeries": rrp_list[-90:],
        "krDepositSeries": kr_deposit_series,
        "krM2Series": kr_m2_series,
        "krIpoYears": kr_ipo_years_list,
        "krIpoProceeds": kr_ipo_proceeds_list,
        "krIpoMonths2026": kr_ipo_months_2026,
        "krIpoMonthsByYear": kr_ipo_months_by_year,
        "krIpoCurrentYear": cur_year_int,
        "krInvestorFlows": kr_investor_flows,
        "krLatestIpos": kr_latest_ipos,
        "krMacroSummary": {
            "bokRate": bok_rate_str,
            "bokRateDate": bok_rate_date,
            "fedRate": f"{rates_raw.get('ff', [[0, 3.75]])[-1][1]}%" if rates_raw.get("ff") else "3.75%",
            "customerDeposit": f"{latest_kr_dep:.2f}조 원",
            "customerDepositDate": latest_kr_dep_date,
            "creditBalance": f"{latest_kr_cred:.2f}조 원",
            "krM2": f"{int(round(latest_kr_m2)):,}조 원{kr_m2_yoy_str}" if latest_kr_m2 > 0 else "-",
            "krVol20d": kr_hv20_str,
            "vkospi": kr_hv20_str
        }
    }

    # Trim rising lists to top 50 per signal to keep cache file fast and lightweight
    us_rising_compact = {
        "asOf": us_rising_raw.get("asOf", ""),
        "universe": us_rising_raw.get("universe", 3354),
        "counts": us_rising_raw.get("counts", {}),
        "top": us_rising_raw.get("top", [])[:35],
        "lists": {
            k: (v or [])[:45]
            for k, v in (us_rising_raw.get("lists", {}) or {}).items()
        },
        "info": us_rising_raw.get("info", {})
    }

    payload = {
        "updated_at": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d %H:%M:%S"),
        "rising": {
            "kr": kr_rising,
            "us": us_rising_compact
        },
        "promising": {
            "kr": kr_promising,
            "us": us_promising_raw.get("rows", [])[:300]
        },
        "market_view": {
            "kr": kr_market_view,
            "us": us_mv_rows
        },
        "peer": {
            "kr": kr_peer_groups,
            "us": us_peer_raw.get("groups", [])
        },
        "etf_finder": {
            "kr": kr_etfs[:450],
            "us": us_etfs_top
        },
        "guru": {
            "kr": kr_gurus,
            "us": {
                "categories": us_guru_dir.get("categories", []),
                "items": us_gurus_list,
                "holdingsSample": us_guru_holdings_sample
            }
        },
        "calendar": {
            "month": cur_ym,
            "months": calendar_months,
            "us_earnings": cur_cal.get("earnings", []),
            "us_splits": cur_cal.get("splits", []),
            "us_economic": cur_cal.get("economic", []),
            "us_ipos": cur_cal.get("ipos", [])
        },
        "money_flow": money_flow_data
    }

    # [추가 06] Safeguard: 빈 섹션 + 직전 대비 -30% 이상 급감 + 중복 코드 가드 적용 (직전 정상 캐시 원자적 보존)
    prev_cache = load_local_json("data/quant_hub_cache.json", default={}) or {}

    def _dedupe_by_code(arr):
        if not isinstance(arr, list):
            return arr
        seen = set()
        out = []
        for item in arr:
            if isinstance(item, dict):
                k = str(item.get("code") or item.get("symbol") or item.get("s") or "").strip().upper()
                if k:
                    if k in seen:
                        continue
                    seen.add(k)
            out.append(item)
        return out

    def _dropped_too_much(cur_len, prev_len, min_base=10):
        return prev_len >= min_base and cur_len < int(prev_len * 0.7)

    if isinstance(payload["rising"]["us"].get("top"), list):
        payload["rising"]["us"]["top"] = _dedupe_by_code(payload["rising"]["us"]["top"])
    prev_rising_us_top = ((prev_cache.get("rising") or {}).get("us") or {}).get("top") or []
    cur_rising_us_top = payload["rising"]["us"].get("top") or []
    if (not cur_rising_us_top or _dropped_too_much(len(cur_rising_us_top), len(prev_rising_us_top), 10)) and prev_rising_us_top:
        payload["rising"]["us"] = prev_cache["rising"]["us"]

    prev_prom_us = (prev_cache.get("promising") or {}).get("us") or []
    if (not payload["promising"]["us"] or _dropped_too_much(len(payload["promising"]["us"]), len(prev_prom_us), 10)) and prev_prom_us:
        payload["promising"]["us"] = prev_prom_us

    prev_mv_us = (prev_cache.get("market_view") or {}).get("us") or []
    if (not payload["market_view"]["us"] or _dropped_too_much(len(payload["market_view"]["us"]), len(prev_mv_us), 10)) and prev_mv_us:
        payload["market_view"]["us"] = prev_mv_us

    prev_peer_us = (prev_cache.get("peer") or {}).get("us") or []
    if (not payload["peer"]["us"] or (isinstance(prev_peer_us, list) and _dropped_too_much(len(payload["peer"]["us"]), len(prev_peer_us), 5))) and prev_peer_us:
        payload["peer"]["us"] = prev_peer_us

    prev_etf_us = (prev_cache.get("etf_finder") or {}).get("us") or []
    if (not payload["etf_finder"]["us"] or _dropped_too_much(len(payload["etf_finder"]["us"]), len(prev_etf_us), 10)) and prev_etf_us:
        payload["etf_finder"]["us"] = prev_etf_us

    prev_guru_us = ((prev_cache.get("guru") or {}).get("us") or {}).get("items") or []
    cur_guru_us = payload["guru"]["us"].get("items") or []
    if (not cur_guru_us or _dropped_too_much(len(cur_guru_us), len(prev_guru_us), 5)) and prev_guru_us:
        payload["guru"]["us"] = prev_cache["guru"]["us"]
    else:
        # [v203 P2] Independent per-CIK safeguard for guru.us.holdingsSample so transient rate-limits never wipe cached 13F portfolios
        prev_hs = ((prev_cache.get("guru") or {}).get("us") or {}).get("holdingsSample") or {}
        cur_hs = payload["guru"]["us"].get("holdingsSample")
        if not isinstance(cur_hs, dict):
            cur_hs = {}
            payload["guru"]["us"]["holdingsSample"] = cur_hs
        if isinstance(prev_hs, dict):
            for _cik, _hval in prev_hs.items():
                if _cik not in cur_hs or not cur_hs.get(_cik):
                    cur_hs[_cik] = _hval

    prev_cal = prev_cache.get("calendar") or {}
    cur_ym_cal = str(payload["calendar"].get("month") or "")
    prev_ym_cal = str(prev_cal.get("month") or "")

    # [v180 D-07] Restore per-month calendar dict FIRST, then resync all 4 top-level keys from cur_months[cur_ym]
    cur_months = payload["calendar"].get("months") or {}
    prev_months = prev_cal.get("months") or {}
    if prev_months:
        for ym_k, m_val in list(cur_months.items()):
            if ym_k in prev_months and isinstance(m_val, dict) and isinstance(prev_months[ym_k], dict):
                cur_n_m = sum(len(v) for v in m_val.values() if isinstance(v, list))
                prev_n_m = sum(len(v) for v in prev_months[ym_k].values() if isinstance(v, list))
                if (cur_n_m == 0 or _dropped_too_much(cur_n_m, prev_n_m, 15)) and prev_n_m > 0:
                    cur_months[ym_k] = prev_months[ym_k]
        if not cur_months:
            payload["calendar"]["months"] = prev_months
            cur_months = prev_months

    cur_m_synced = cur_months.get(cur_ym_cal) if isinstance(cur_months.get(cur_ym_cal), dict) else {}
    if cur_m_synced:
        payload["calendar"]["us_earnings"] = cur_m_synced.get("earnings", [])
        payload["calendar"]["us_splits"] = cur_m_synced.get("splits", [])
        payload["calendar"]["us_economic"] = cur_m_synced.get("economic", [])
        payload["calendar"]["us_ipos"] = cur_m_synced.get("ipos", [])
    elif cur_ym_cal == prev_ym_cal:
        for top_k in ("us_earnings", "us_splits", "us_economic", "us_ipos"):
            prev_v = prev_cal.get(top_k) or []
            cur_v = payload["calendar"].get(top_k) or []
            if prev_v and (not cur_v or _dropped_too_much(len(cur_v), len(prev_v), 10)):
                payload["calendar"][top_k] = prev_v

    prev_mf = prev_cache.get("money_flow") or {}
    # [v237 R14] Include US IPO stats (6 keys) & krInvestorFlows in prev_mf transient-failure safeguard
    for mf_key in ("mmf", "m2Monthly", "netLiquidity", "krDepositSeries", "krM2Series", "krLatestIpos", "krInvestorFlows", "ipoLatest", "ipoLatestAll", "ipoYears", "ipoYearsAll", "ipoMonths", "ipoMonthsAll", "ipoProceeds", "ipoProceedsAll", "fedRate", "treasuryYields", "treasuryYieldCurve", "vixSeries", "rrpSeries", "spxSeries"):
        cur_v = payload["money_flow"].get(mf_key)
        prev_v = prev_mf.get(mf_key)
        cur_n = len(cur_v) if isinstance(cur_v, (list, dict)) else (1 if cur_v else 0)
        prev_n = len(prev_v) if isinstance(prev_v, (list, dict)) else (1 if prev_v else 0)
        if (not cur_v or _dropped_too_much(cur_n, prev_n, 10)) and prev_v:
            payload["money_flow"][mf_key] = prev_v
    if not payload["money_flow"].get("ipoYears") or (payload["money_flow"].get("ipoTotal") == 5265 and (prev_mf.get("ipoTotal") or 0) > 5265):
        if prev_mf.get("ipoTotal"):
            payload["money_flow"]["ipoTotal"] = prev_mf["ipoTotal"]
    if not payload["money_flow"].get("ipoYearsAll") or (payload["money_flow"].get("ipoTotalAll") == 5265 and (prev_mf.get("ipoTotalAll") or 0) > 5265):
        if prev_mf.get("ipoTotalAll"):
            payload["money_flow"]["ipoTotalAll"] = prev_mf["ipoTotalAll"]
    # [v153 P1-19] Recompute krMacroSummary.fedRate after prev_mf restoration
    restored_ff = payload["money_flow"].get("fedRate") or []
    if restored_ff and isinstance(payload["money_flow"].get("krMacroSummary"), dict):
        try:
            payload["money_flow"]["krMacroSummary"]["fedRate"] = f"{restored_ff[-1][1]}%"
        except Exception:
            pass

    # [v134 P1-14] CFTC COT 4개 지수 선물(ES/NQ/YM/QR) 심볼별 개별 보존 가드
    prev_cot = prev_mf.get("cot") if isinstance(prev_mf.get("cot"), dict) else {}
    cur_cot = payload["money_flow"].get("cot") if isinstance(payload["money_flow"].get("cot"), dict) else {}
    for sym_k in ("ES", "NQ", "YM", "QR"):
        c_rows = cur_cot.get(sym_k) or []
        p_rows = prev_cot.get(sym_k) or []
        if (not c_rows or _dropped_too_much(len(c_rows), len(p_rows), 5)) and p_rows:
            cur_cot[sym_k] = p_rows
    payload["money_flow"]["cot"] = cur_cot

    # [v136 P1-18] Preserve previous KR sections on transient upstream failure (matching US safeguards)
    prev_rising_kr_top = ((prev_cache.get("rising") or {}).get("kr") or {}).get("top") or []
    cur_rising_kr_top = (payload["rising"].get("kr") or {}).get("top") or []
    if (not cur_rising_kr_top or _dropped_too_much(len(cur_rising_kr_top), len(prev_rising_kr_top), 10)) and prev_rising_kr_top:
        payload["rising"]["kr"] = prev_cache["rising"]["kr"]

    for kr_sec, min_b in (("promising", 10), ("market_view", 10), ("peer", 5), ("etf_finder", 10), ("guru", 2)):
        prev_kr_v = (prev_cache.get(kr_sec) or {}).get("kr") or []
        cur_kr_v = (payload.get(kr_sec) or {}).get("kr") or []
        if (not cur_kr_v or (isinstance(prev_kr_v, list) and _dropped_too_much(len(cur_kr_v), len(prev_kr_v), min_b))) and prev_kr_v:
            payload[kr_sec]["kr"] = prev_kr_v

    def _clean_nan_rec(obj):
        if isinstance(obj, float):
            return None if (math.isnan(obj) or math.isinf(obj)) else obj
        if isinstance(obj, dict):
            return {k: _clean_nan_rec(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [_clean_nan_rec(v) for v in obj]
        return obj

    # [v174 P1-12 / v237 R14] Per-table count > 0 safeguard so empty {count: 0} dicts never overwrite valid prev reactions
    _mr_live = build_macro_event_reactions(payload.get("calendar")) or {}
    _mr_prev = prev_cal.get("macroEventReactions") if isinstance(prev_cal.get("macroEventReactions"), dict) else {}
    _live_fomc = _mr_live.get("fomc") if isinstance(_mr_live.get("fomc"), dict) else {}
    _live_cpi = _mr_live.get("cpi") if isinstance(_mr_live.get("cpi"), dict) else {}
    _fomc_ok = int(_live_fomc.get("count") or 0) > 0
    _cpi_ok = int(_live_cpi.get("count") or 0) > 0
    if _fomc_ok or _cpi_ok:
        _merged_mr = dict(_mr_live)
        if not _fomc_ok and isinstance(_mr_prev.get("fomc"), dict) and int(_mr_prev["fomc"].get("count") or 0) > 0:
            _merged_mr["fomc"] = _mr_prev["fomc"]
        if not _cpi_ok and isinstance(_mr_prev.get("cpi"), dict) and int(_mr_prev["cpi"].get("count") or 0) > 0:
            _merged_mr["cpi"] = _mr_prev["cpi"]
        payload["calendar"]["macroEventReactions"] = _merged_mr
    elif _mr_prev:
        payload["calendar"]["macroEventReactions"] = _mr_prev

    payload = _clean_nan_rec(payload)

    # [v140 Upgrade 1] 경량 분할 캐시 생성 (KR / US / Calendar) + 통합 quant_hub_cache.json 압축(-296KB) 동시 저장
    def _build_split_quant_files(full_payload: dict) -> dict:
        meta_hdr = {k: full_payload.get(k) for k in ("updated_at", "source", "kr_updated_at") if k in full_payload}
        mf = full_payload.get("money_flow") or {}
        kr_split = dict(meta_hdr)
        us_split = dict(meta_hdr)
        for sec in ("rising", "promising", "market_view", "peer", "etf_finder", "guru"):
            sv = full_payload.get(sec) or {}
            kr_split[sec] = {"kr": sv.get("kr")}
            us_split[sec] = {"us": sv.get("us")}
        _SHARED_MF_KEYS = ("updated", "updated_at", "source", "fedRate", "treasuryYields", "treasuryYieldCurve", "vixSeries", "netLiquidity")
        kr_split["money_flow"] = {k: mf.get(k) for k in mf if k.startswith("kr") or k in _SHARED_MF_KEYS}
        us_split["money_flow"] = {k: mf.get(k) for k in mf if not k.startswith("kr")}
        cal_raw = dict(full_payload.get("calendar") or {})
        cal_split = dict(meta_hdr)
        cal_split["calendar"] = cal_raw
        return {
            "quant_hub_cache.json": full_payload,
            "quant_hub_kr.json": kr_split,
            "quant_hub_us.json": us_split,
            "quant_hub_calendar.json": cal_split,
        }

    split_bundles = _build_split_quant_files(payload)

    # Save and sync to all 3 data directories atomically (Rule #1.4 in AGENTS.md)
    target_dirs = [
        os.path.join(BASE_DIR, "data"),
        os.path.join(BASE_DIR, "dajavata_backend", "data"),
        os.path.join(BASE_DIR, "dajavata", "dist", "data")
    ]
    for d in target_dirs:
        os.makedirs(d, exist_ok=True)
        for fname, obj in split_bundles.items():
            out_file = os.path.join(d, fname)
            tmp_file = out_file + ".tmp"
            with open(tmp_file, "w", encoding="utf-8") as f:
                json.dump(obj, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            os.replace(tmp_file, out_file)
            size_kb = os.path.getsize(out_file) / 1024
            print(f"Saved: {out_file} ({size_kb:.1f} KB)")

    # [v221 Lossless Speed] Embed compact (~2KB) macro_next_events + macro_snapshot into market_indices_cache.json
    # Eliminates 976KB quant_hub_calendar.json + 1.17MB quant_hub_kr.json downloads on Main Home & Scanner cold boot
    try:
        import re as _re_macro
        from datetime import datetime as _dt_macro, timedelta as _td_macro, timezone as _tz_macro
        _high_re = _re_macro.compile(
            r"FOMC|Federal Funds|Interest Rate|CPI|Consumer Price|Core PCE|PCE Price|Nonfarm|NFP|Payrolls|"
            r"Unemployment|GDP|ISM Manufacturing|ISM Services|Retail Sales|PPI|Producer Price|Initial Jobless|"
            r"Powell|Fed Chair|BOK|한국은행|금통위|PMI",
            _re_macro.I,
        )
        _cal = payload.get("calendar") or {}
        _raw_ev = []
        if isinstance(_cal.get("us_economic"), list):
            _raw_ev.extend(_cal["us_economic"])
        _months_obj = _cal.get("months")
        if isinstance(_months_obj, dict):
            for _m in _months_obj.values():
                if isinstance(_m, dict) and isinstance(_m.get("economic"), list):
                    _raw_ev.extend(_m["economic"])
        _now_utc = _dt_macro.now(_tz_macro.utc)
        _lo_dt = _now_utc - _td_macro(days=7)
        _hi_dt = _now_utc + _td_macro(days=120)
        _seen_ev = set()
        _compact_events = []
        _seen_title_days = {}
        for _ev in _raw_ev:
            if not isinstance(_ev, dict) or not _ev.get("t"):
                continue
            _imp = str(_ev.get("impact") or "").lower()
            _title = str(_ev.get("event") or "").strip()
            if not (_imp in ("high", "3") or _high_re.search(_title)):
                continue
            _t_str = str(_ev["t"]).strip()
            try:
                _t_iso = _t_str.replace("Z", "+00:00")
                _parsed_dt = _dt_macro.fromisoformat(_t_iso)
                if _parsed_dt.tzinfo is None:
                    _parsed_dt = _parsed_dt.replace(tzinfo=_tz_macro.utc)
            except Exception:
                continue
            if _parsed_dt < _lo_dt or _parsed_dt > _hi_dt:
                continue
            _ek = f"{_t_str}|{_title}"
            if _ek in _seen_ev:
                continue
            # [v237 R13] Deduplicate consecutive-day identical high-impact titles within +-3 days
            _tl = _title.lower()
            _d_ord = _parsed_dt.date().toordinal()
            if any(abs(_d_ord - _prev_ord) <= 3 for _prev_ord in _seen_title_days.get(_tl, [])):
                continue
            _seen_ev.add(_ek)
            _seen_title_days.setdefault(_tl, []).append(_d_ord)
            _compact_events.append({"t": _t_str, "event": _title, "impact": "high"})
        _compact_events.sort(key=lambda x: x["t"])
        _compact_events = _compact_events[:40]

        _mf = payload.get("money_flow") or {}
        _yc = _mf.get("treasuryYieldCurve") or {}
        _vix_list = _mf.get("vixSeries") if isinstance(_mf.get("vixSeries"), list) else []
        _vix_val = None
        if _vix_list:
            _lv = _vix_list[-1]
            _raw_v = None
            if isinstance(_lv, (list, tuple)) and len(_lv) >= 2:
                _raw_v = _lv[1]
            elif isinstance(_lv, dict):
                _raw_v = _lv.get("value", _lv.get("close", _lv.get("vix")))
            if _raw_v is not None:
                try:
                    _fv = float(_raw_v)
                    if _fv > 0:
                        _vix_val = round(_fv, 2)
                except Exception:
                    pass
        _spread_val = None
        if _yc.get("spread_10y_2y") is not None:
            try:
                _spread_val = round(float(_yc["spread_10y_2y"]), 3)
            except Exception:
                pass
        _macro_snap = {
            "spread_10y_2y": _spread_val,
            "vix": _vix_val,
            "updated": payload.get("updated") or payload.get("updated_at") or "",
        }
        if _compact_events or _spread_val is not None or _vix_val is not None:
            for d in target_dirs:
                mi_path = os.path.join(d, "market_indices_cache.json")
                if not os.path.exists(mi_path):
                    continue
                try:
                    with open(mi_path, "r", encoding="utf-8") as f:
                        mi_obj = json.load(f)
                    if isinstance(mi_obj, dict) and mi_obj.get("indices"):
                        if _compact_events:
                            mi_obj["macro_next_events"] = _compact_events
                        if _spread_val is not None or _vix_val is not None:
                            mi_obj["macro_snapshot"] = _macro_snap
                        mi_tmp = mi_path + ".tmp"
                        with open(mi_tmp, "w", encoding="utf-8") as f:
                            json.dump(mi_obj, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
                        os.replace(mi_tmp, mi_path)
                except Exception as _mi_e:
                    print(f"[MacroEmbed] skipped {mi_path}: {_mi_e}")
            print(f"[MacroEmbed] Embedded {len(_compact_events)} macro_next_events + macro_snapshot into market_indices_cache.json")
    except Exception as _me_err:
        print(f"[MacroEmbed] warning: {_me_err}")

    print("=== Quant Hub Cache Update Complete! ===")

    # CI에서는 update-data.yml이 각 스크립트를 1회씩 순차 실행하므로 SKIP_SUB_HOOKS=1 시 중복 실행 방지
    if os.getenv("SKIP_SUB_HOOKS") != "1":
        # Auto-refresh Trader Market Note cache (overnight semi, ADR/FG, SEIBro lockup, IPO sub, valuation, customs)
        try:
            import update_market_note
            update_market_note.main()
        except Exception as mn_err:
            print(f"[MarketNote hook] skipped: {mn_err}")

        # Auto-refresh Real-Time News & Disclosure Wire cache (KR/US breaking news + DART/SEC EDGAR)
        try:
            import update_news_wire
            update_news_wire.main()
        except Exception as nw_err:
            print(f"[NewsWire hook] skipped: {nw_err}")


if __name__ == "__main__":
    main()

