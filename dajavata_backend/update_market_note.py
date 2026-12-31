"""DAJAVATA Market Note Data Collector (100% Real Official/Public Sources).

Generates `market_note_cache.json` and syncs atomically to all 3 data directories:
- data/market_note_cache.json
- dajavata_backend/data/market_note_cache.json
- dajavata/dist/data/market_note_cache.json

Modules included:
1. overnight_board  : Yahoo Finance v8 (NQ=F, ES=F, SOXX, NVDA, MU, AMD, INTC, AVGO, TSM, EWY, ^KS200, 005930.KS, 000660.KS, KRW=X)
2. sentiment_adr    : Naver KOSPI/KOSDAQ integration upDownStockInfo + rolling 20-day ADR + 5-factor KR/US Fear & Greed (0~100)
3. lockup_schedule  : KSD SEIBro official mandatory lockup release schedule (의무보유등록 해제일정)
4. ipo_subscription : Naver official IPO progress API (청약중/수요예측/상장예정/심사)
5. market_valuation : KOSPI/KOSDAQ 5-year monthly index & valuation bands + Naver deposit/credit/trading value
6. customs_trade    : Korea Customs tradedata.go.kr live monthly/annual/country/freight/oil stats (+ optional DATA_GO_KR_API_KEY 10-item HS exports)
"""

from __future__ import annotations

import json
import math
import os
import re
import tempfile
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

KST = timezone(timedelta(hours=9))
ROOT_DIR = Path(__file__).resolve().parent
if ROOT_DIR.name == "dajavata_backend":
    ROOT_DIR = ROOT_DIR.parent


def _load_local_env() -> None:
    """Safely load key=value pairs from ROOT_DIR/.env without overwriting existing env vars."""
    env_file = ROOT_DIR / ".env"
    if not env_file.is_file():
        return
    try:
        for raw_line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and v:
                os.environ.setdefault(k, v)
    except Exception:
        pass


_load_local_env()

SYNC_PATHS = [
    ROOT_DIR / "data" / "market_note_cache.json",
    ROOT_DIR / "dajavata_backend" / "data" / "market_note_cache.json",
    ROOT_DIR / "dajavata" / "dist" / "data" / "market_note_cache.json",
]

UA_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
    )
}

_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _http_get(url: str, extra_headers: Optional[Dict[str, str]] = None, timeout: int = 12) -> str:
    req = urllib.request.Request(url, headers={**UA_HEADERS, **(extra_headers or {})})
    with _OPENER.open(req, timeout=timeout) as r:
        return r.read().decode("utf-8", errors="replace")


def _http_post(url: str, data: bytes, extra_headers: Optional[Dict[str, str]] = None, timeout: int = 12) -> str:
    req = urllib.request.Request(url, data=data, headers={**UA_HEADERS, **(extra_headers or {})})
    with _OPENER.open(req, timeout=timeout) as r:
        return r.read().decode("utf-8", errors="replace")


def _to_float(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(float(val)) else default
    s = re.sub(r"[^0-9.\-+]", "", str(val).replace(",", ""))
    if not s or s in (".", "-", "+"):
        return default
    try:
        v = float(s)
        return v if math.isfinite(v) else default
    except ValueError:
        return default


def _to_int(val: Any, default: int = 0) -> int:
    return int(round(_to_float(val, float(default))))


def _load_existing_cache() -> Dict[str, Any]:
    for p in SYNC_PATHS:
        if p.is_file():
            try:
                return json.loads(p.read_text(encoding="utf-8"))
            except Exception:
                pass
    return {}


def _atomic_write_json(path: Path, data: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except Exception:
        if os.path.exists(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass
        raise


def _fetch_yahoo_spark(symbols: List[str], range_str: str = "1d", interval: str = "15m") -> Dict[str, Any]:
    """Fetch Yahoo spark in chunks of 15 (Yahoo rejects >20 symbols per call)."""
    merged: Dict[str, Any] = {}
    for i in range(0, len(symbols), 15):
        chunk = symbols[i : i + 15]
        sym_str = urllib.parse.quote(",".join(chunk), safe=",")
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            url = f"https://{host}/v8/finance/spark?symbols={sym_str}&range={range_str}&interval={interval}"
            try:
                raw = json.loads(_http_get(url, timeout=12))
                if isinstance(raw, dict) and raw:
                    merged.update(raw)
                    break
            except Exception:
                continue
    return merged


def _fetch_yahoo_single_1d_fallback(sym: str, name: str, group: str, unit: str = "pt") -> Optional[Dict[str, Any]]:
    """Fallback for futures (NQ=F, ES=F) on weekends using v8/finance/chart range=5d, 1-day change = last vs prev close."""
    enc = urllib.parse.quote(sym, safe="")
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        try:
            url = f"https://{host}/v8/finance/chart/{enc}?range=5d&interval=1h"
            raw = json.loads(_http_get(url, timeout=10))
            res = (raw.get("chart", {}).get("result") or [None])[0]
            if not res:
                continue
            meta = res.get("meta") or {}
            closes = [float(c) for c in ((res.get("indicators", {}).get("quote") or [{}])[0].get("close") or []) if c is not None and math.isfinite(float(c))]
            ts = res.get("timestamp") or []
            if not closes:
                continue
            price = _to_float(meta.get("regularMarketPrice"), closes[-1])
            prev = _to_float(meta.get("previousClose") or meta.get("regularMarketPreviousClose"), 0.0)
            # [v165 P1-16] On weekends Yahoo returns previousClose == regularMarketPrice -> use range=5d&interval=1d prior close
            if prev <= 0 or abs(price - prev) < 1e-6:
                try:
                    raw_d = json.loads(_http_get(f"https://{host}/v8/finance/chart/{enc}?range=5d&interval=1d", timeout=8))
                    res_d = (raw_d.get("chart", {}).get("result") or [None])[0]
                    if res_d:
                        d_closes = [float(c) for c in ((res_d.get("indicators", {}).get("quote") or [{}])[0].get("close") or []) if c is not None and math.isfinite(float(c)) and float(c) > 0]
                        for c_prev in reversed(d_closes[:-1]):
                            if abs(price - c_prev) > 1e-6:
                                prev = c_prev
                                break
                except Exception:
                    pass
            if prev <= 0:
                # Use ~24h prior bar as 1-day ref if previousClose absent
                prev = closes[max(0, len(closes) - 24)]
            chg_pct = round(((price - prev) / prev) * 100.0, 2) if prev > 0 else 0.0
            return {
                "symbol": sym,
                "name": name,
                "group": group,
                "unit": unit,
                "price": round(price, 2),
                "prevClose": round(prev, 2),
                "changePct": chg_pct,
                "spark": [round(v, 2) for v in closes[-32:]],
                "lastTs": int(ts[-1]) if ts else 0,
            }
        except Exception:
            continue
    return None


def _parse_spark_item(sym: str, raw: Dict[str, Any], name: str, group: str, unit: str = "$") -> Optional[Dict[str, Any]]:
    obj = raw.get(sym)
    if not isinstance(obj, dict):
        return None
    closes_raw = obj.get("close") or []
    ts_raw = obj.get("timestamp") or []
    pts = []
    for t, c in zip(ts_raw, closes_raw):
        if c is not None and math.isfinite(float(c)):
            pts.append((int(t), float(c)))
    if not pts:
        return None
    price = pts[-1][1]
    prev = _to_float(obj.get("chartPreviousClose") or obj.get("previousClose"), pts[0][1])
    chg_pct = round(((price - prev) / prev) * 100.0, 2) if prev > 0 else 0.0
    spark = [round(v, 2) for _, v in pts[-32:]]
    return {
        "symbol": sym,
        "name": name,
        "group": group,
        "unit": unit,
        "price": round(price, 2),
        "prevClose": round(prev, 2),
        "changePct": chg_pct,
        "spark": spark,
        "lastTs": pts[-1][0],
    }


def _fetch_naver_usdkrw() -> Optional[Dict[str, Any]]:
    """Fetch official Hana Bank USD/KRW exchange rate via Naver Finance (single source of truth across DAJAVATA)."""
    try:
        raw = json.loads(
            _http_get(
                "https://m.stock.naver.com/front-api/marketIndex/productDetail?category=exchange&reutersCode=FX_USDKRW",
                timeout=8,
            )
        )
        res = raw.get("result") or {}
        price = _to_float(res.get("closePrice"))
        if price <= 0:
            return None
        chg = _to_float(res.get("fluctuations"))
        pct = _to_float(res.get("fluctuationsRatio"))
        ft_code = str((res.get("fluctuationsType") or {}).get("code") or "")
        if ft_code in ("4", "5"):
            chg = -abs(chg)
            pct = -abs(pct)
        return {
            "price": round(price, 2),
            "prevClose": round(price - chg, 2),
            "chg": round(chg, 2),
            "changePct": round(pct, 2),
        }
    except Exception:
        return None


def collect_overnight_board() -> Dict[str, Any]:
    """Collect overnight futures, Korea ETF proxy, US semiconductor 6 + Samsung/SK Hynix."""
    specs = [
        ("NQ=F", "나스닥100 선물", "futures", "pt"),
        ("ES=F", "S&P500 선물", "futures", "pt"),
        ("EWY", "MSCI 한국 ETF (야간)", "korea_proxy", "$"),
        ("^KS200", "코스피 200", "korea_proxy", "pt"),
        ("KRW=X", "원/달러 환율 (하나은행)", "korea_proxy", "원"),
        ("SOXX", "미국 반도체 ETF", "semi_us", "$"),
        ("NVDA", "엔비디아", "semi_us", "$"),
        ("MU", "마이크론 (메모리)", "semi_us", "$"),
        ("AMD", "AMD", "semi_us", "$"),
        ("AVGO", "브로드컴", "semi_us", "$"),
        ("INTC", "인텔", "semi_us", "$"),
        ("TSM", "TSMC", "semi_us", "$"),
        ("005930.KS", "삼성전자", "semi_kr", "원"),
        ("000660.KS", "SK하이닉스", "semi_kr", "원"),
    ]
    raw = _fetch_yahoo_spark([s[0] for s in specs], range_str="1d", interval="15m")
    hana_fx = _fetch_naver_usdkrw()
    items: List[Dict[str, Any]] = []
    for sym, name, group, unit in specs:
        parsed = _parse_spark_item(sym, raw, name, group, unit)
        if not parsed:
            parsed = _fetch_yahoo_single_1d_fallback(sym, name, group, unit)
        elif group == "futures" and abs(_to_float(parsed.get("changePct"), 0.0)) < 1e-6:
            # [v161 P1-25] Weekend futures spark often returns flat 0.0%; check 5d close-to-close fallback
            fb = _fetch_yahoo_single_1d_fallback(sym, name, group, unit)
            if fb and abs(_to_float(fb.get("changePct"), 0.0)) >= 1e-6:
                parsed = fb
        if sym == "KRW=X" and hana_fx:
            if parsed:
                parsed["price"] = hana_fx["price"]
                parsed["prevClose"] = hana_fx["prevClose"]
                parsed["changePct"] = hana_fx["changePct"]
                if parsed.get("spark"):
                    parsed["spark"][-1] = hana_fx["price"]
            else:
                parsed = {
                    "symbol": sym,
                    "name": name,
                    "group": group,
                    "unit": unit,
                    "price": hana_fx["price"],
                    "prevClose": hana_fx["prevClose"],
                    "changePct": hana_fx["changePct"],
                    "spark": [hana_fx["prevClose"], hana_fx["price"]],
                    "lastTs": int(datetime.now(KST).timestamp()),
                }
        if parsed:
            items.append(parsed)

    # Compute semiconductor correlation insight automatically from real numbers
    by_sym = {x["symbol"]: x for x in items}
    nq_chg = by_sym.get("NQ=F", {}).get("changePct", 0.0)
    mu_chg = by_sym.get("MU", {}).get("changePct", 0.0)
    nvda_chg = by_sym.get("NVDA", {}).get("changePct", 0.0)
    ewy_chg = by_sym.get("EWY", {}).get("changePct", 0.0)
    semi_avg = round(
        sum(by_sym[s]["changePct"] for s in ("NVDA", "MU", "AMD", "AVGO", "INTC", "TSM") if s in by_sym)
        / max(1, sum(1 for s in ("NVDA", "MU", "AMD", "AVGO", "INTC", "TSM") if s in by_sym)),
        2,
    )

    if nq_chg > 0.3 and mu_chg < -0.5:
        diagnosis = (
            f"나스닥100 선물({nq_chg:+.2f}%)은 강세이나 메모리 대표주 마이크론({mu_chg:+.2f}%)이 약세입니다. "
            "삼성전자·SK하이닉스 비중이 높은 코스피200은 지수 상단이 제한될 수 있는 디커플링 구간입니다."
        )
    elif semi_avg >= 1.2 and ewy_chg >= 0.5:
        diagnosis = (
            f"미국 반도체 6대 핵심주 평균({semi_avg:+.2f}%)과 MSCI 한국 ETF({ewy_chg:+.2f}%)가 동반 강세입니다. "
            "장전 국내 반도체 대형주 및 코스피200 시가 갭상승 우호 환경입니다."
        )
    elif semi_avg <= -1.2 and ewy_chg <= -0.5:
        diagnosis = (
            f"미국 반도체 6대 핵심주 평균({semi_avg:+.2f}%)과 MSCI 한국 ETF({ewy_chg:+.2f}%)가 동반 약세입니다. "
            "개장 초반 반도체 대형주 및 지수 하방 압력에 유의가 필요합니다."
        )
    else:
        diagnosis = (
            f"나스닥100 선물 {nq_chg:+.2f}%, 미국 반도체 6인방 평균 {semi_avg:+.2f}%, 엔비디아 {nvda_chg:+.2f}%, "
            f"마이크론 {mu_chg:+.2f}%, MSCI 한국 ETF {ewy_chg:+.2f}%로 혼조·중립 흐름을 보이고 있습니다."
        )

    return {
        "updatedAt": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"),
        "semiAvgPct": semi_avg,
        "diagnosis": diagnosis,
        "timelineMarkers": [
            {"time": "18:00 KST", "label": "KRX 야간선물 개장"},
            {"time": "22:30/23:30", "label": "미국 정규장 개장"},
            {"time": "05:00/06:00", "label": "미국 정규장·야간선물 마감"},
            {"time": "08:00 KST", "label": "KRX 장전 시간외 / 09:00 정규장"},
        ],
        "items": items,
    }


def _fetch_naver_index_integration(code: str) -> Dict[str, Any]:
    try:
        data = json.loads(_http_get(f"https://m.stock.naver.com/api/index/{code}/integration", timeout=10))
        updown = data.get("upDownStockInfo") or {}
        rise = _to_int(updown.get("riseCount")) + _to_int(updown.get("upperCount"))
        fall = _to_int(updown.get("fallCount")) + _to_int(updown.get("lowerCount"))
        steady = _to_int(updown.get("steadyCount"))
        deal = data.get("dealTrendInfo") or {}
        bizdate = str(deal.get("bizdate") or "").strip()
        if len(bizdate) == 8:
            bizdate = f"{bizdate[:4]}-{bizdate[4:6]}-{bizdate[6:8]}"
        trading_val_eok = 0.0
        for info in data.get("totalInfos") or []:
            if info.get("code") == "accumulatedTradingValue":
                # Naver returns e.g. "15,232,939백만" -> /100 = 억원 -> /10000 = 조원
                raw_v = str(info.get("value") or "")
                num = _to_float(raw_v)
                if "백만" in raw_v:
                    trading_val_eok = round(num / 100.0, 1)
                elif "억" in raw_v:
                    trading_val_eok = round(num, 1)
                else:
                    trading_val_eok = round(num / 100.0, 1)
        return {
            "bizdate": bizdate or datetime.now(KST).strftime("%Y-%m-%d"),
            "rise": rise,
            "fall": fall,
            "steady": steady,
            "upper": _to_int(updown.get("upperCount")),
            "lower": _to_int(updown.get("lowerCount")),
            "tradingValueEok": trading_val_eok,
            "tradingValueJo": round(trading_val_eok / 10000.0, 2),
            "foreignEok": _to_float(deal.get("foreignValue")),
            "instEok": _to_float(deal.get("institutionalValue")),
            "personalEok": _to_float(deal.get("personalValue")),
        }
    except Exception:
        return {}


def _bootstrap_20d_breadth(market_suffix: str, sample_tickers: List[str], live_day: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Build real 30-day breadth history from liquid representative constituents + append today's full-market official count."""
    raw = _fetch_yahoo_spark(sample_tickers, range_str="3mo", interval="1d")
    by_date: Dict[str, List[int]] = {}  # date -> [rise, fall]
    for sym, obj in (raw or {}).items():
        if not isinstance(obj, dict):
            continue
        ts = obj.get("timestamp") or []
        cl = obj.get("close") or []
        prev = None
        for t, c in zip(ts, cl):
            if c is None or not math.isfinite(float(c)):
                continue
            cf = float(c)
            dt = datetime.fromtimestamp(int(t), tz=KST).strftime("%Y-%m-%d")
            if prev is not None:
                rec = by_date.setdefault(dt, [0, 0])
                if cf > prev:
                    rec[0] += 1
                elif cf < prev:
                    rec[1] += 1
            prev = cf

    rows = []
    for dt in sorted(by_date.keys())[-45:]:
        r, f = by_date[dt]
        if r + f >= 8:
            rows.append({"date": dt, "rise": r, "fall": f, "source": f"{market_suffix}_proxy"})

    # Scale/replace latest day with official full-market Naver upDownStockInfo
    if live_day.get("bizdate") and (live_day.get("rise", 0) + live_day.get("fall", 0)) > 0:
        bdt = live_day["bizdate"]
        rows = [x for x in rows if x["date"] != bdt]
        rows.append({
            "date": bdt,
            "rise": live_day["rise"],
            "fall": live_day["fall"],
            "tradingValueJo": live_day.get("tradingValueJo", 0.0),
            "source": "naver_official",
        })
    return rows[-60:]


def _compute_adr_series(breadth_rows: List[Dict[str, Any]], window: int = 20) -> List[Dict[str, Any]]:
    """Compute rolling 20-day ADR = (sum(rise_ratio) / sum(fall_ratio)) * 100 so proxy & full-market counts stay scale-consistent."""
    out: List[Dict[str, Any]] = []
    norm_rows = []
    for row in sorted(breadth_rows, key=lambda x: x["date"]):
        r = max(0, int(row.get("rise", 0)))
        f = max(0, int(row.get("fall", 0)))
        tot = r + f
        if tot <= 0:
            continue
        norm_rows.append({
            "date": row["date"],
            "rRatio": r / tot,
            "fRatio": f / tot,
            "rise": r,
            "fall": f,
            "tradingValueJo": row.get("tradingValueJo"),
            "source": row.get("source", "naver_official"),
        })
    for i in range(len(norm_rows)):
        start = max(0, i - window + 1)
        win = norm_rows[start : i + 1]
        sum_r = sum(x["rRatio"] for x in win)
        sum_f = sum(x["fRatio"] for x in win)
        adr = round((sum_r / max(sum_f, 0.05)) * 100.0, 1)
        adr = min(220.0, max(35.0, adr))
        out.append({
            "date": norm_rows[i]["date"],
            "adr": adr,
            "rise": norm_rows[i]["rise"],
            "fall": norm_rows[i]["fall"],
            "tradingValueJo": norm_rows[i]["tradingValueJo"],
            "source": norm_rows[i]["source"],
        })
    return out[-30:]


def _clamp_score(v: float) -> int:
    return int(round(max(0.0, min(100.0, v))))


def _fg_label(score: int) -> str:
    if score <= 24:
        return "극단적 공포"
    if score <= 44:
        return "공포"
    if score <= 55:
        return "중립"
    if score <= 75:
        return "탐욕"
    return "극단적 탐욕"


def collect_sentiment_and_adr(existing_cache: Dict[str, Any]) -> Dict[str, Any]:
    """Collect KOSPI/KOSDAQ 20-day ADR + 5-factor transparent KR & US Fear & Greed indices."""
    kp_live = _fetch_naver_index_integration("KOSPI")
    kq_live = _fetch_naver_index_integration("KOSDAQ")

    prev_sent = existing_cache.get("sentiment_adr") or {}
    kp_hist = list(prev_sent.get("kospiBreadthRaw") or [])
    kq_hist = list(prev_sent.get("kosdaqBreadthRaw") or [])

    kp_sample = [
        "005930.KS", "000660.KS", "373220.KS", "207940.KS", "005380.KS", "000270.KS",
        "068270.KS", "105560.KS", "055550.KS", "035420.KS", "035720.KS", "005490.KS",
        "028260.KS", "012330.KS", "032830.KS", "086790.KS", "003550.KS", "015760.KS",
        "034020.KS", "012450.KS", "267260.KS", "009540.KS", "010140.KS", "066570.KS",
    ]
    kq_sample = [
        "196170.KQ", "247540.KQ", "086520.KQ", "028300.KQ", "277810.KQ", "214150.KQ",
        "058470.KQ", "035900.KQ", "041510.KQ", "293490.KQ", "112040.KQ", "039030.KQ",
        "005290.KQ", "095340.KQ", "145020.KQ", "068760.KQ", "257720.KQ", "067160.KQ",
        "263750.KQ", "357780.KQ",
    ]

    def _has_multi_day_gap(hist_rows: List[Dict[str, Any]], live_biz: str) -> bool:
        if not hist_rows:
            return False
        # [v241 V28] Exclude official 2026-2027 KRX holidays so Chuseok/Seollal multi-day breaks never trigger 44-Yahoo-call monthly loops
        _krx_hols = {
            "2026-12-25", "2026-12-31",
            "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09",
            "2027-03-01", "2027-05-03", "2027-05-05", "2027-05-13", "2027-06-06", "2027-07-19",
            "2027-08-15", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16",
            "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11", "2027-12-25", "2027-12-27", "2027-12-31",
        }
        def _count_missing_weekdays(d1, d2) -> int:
            if d2 <= d1:
                return 0
            cur = d1 + timedelta(days=1)
            biz = 0
            while cur < d2:
                if cur.weekday() < 5 and cur.strftime("%Y-%m-%d") not in _krx_hols:
                    biz += 1
                cur += timedelta(days=1)
            return biz
        try:
            # [v161 P1-25] Check internal gaps within the recent 20-row ADR window (e.g. 12/11~12/17)
            recent = hist_rows[-20:]
            parsed_dts = []
            for r in recent:
                ds = str(r.get("date") or "")[:10]
                if len(ds) == 10:
                    parsed_dts.append(datetime.strptime(ds, "%Y-%m-%d").date())
            for prev_d, next_d in zip(parsed_dts, parsed_dts[1:]):
                if _count_missing_weekdays(prev_d, next_d) > 2:
                    return True
            if live_biz and parsed_dts:
                live_dt = datetime.strptime(str(live_biz), "%Y-%m-%d").date()
                if _count_missing_weekdays(parsed_dts[-1], live_dt) > 1:
                    return True
            return False
        except Exception:
            return False

    # [v136 P1-19] Never overwrite ADR with pre-market 0/0 breadth, and backfill multi-day gaps cleanly
    kp_live_valid = bool(kp_live.get("bizdate") and (int(kp_live.get("rise") or 0) + int(kp_live.get("fall") or 0)) > 0)
    if len(kp_hist) < 20 or (kp_live_valid and _has_multi_day_gap(kp_hist, kp_live["bizdate"])):
        boot_kp = _bootstrap_20d_breadth("KOSPI", kp_sample, kp_live if kp_live_valid else {})
        by_dt = {str(r["date"]): r for r in boot_kp if r.get("date")}
        for old_r in kp_hist:
            if old_r.get("date") and (int(old_r.get("rise") or 0) + int(old_r.get("fall") or 0)) > 0:
                if old_r.get("source") == "naver_official" or old_r["date"] not in by_dt:
                    by_dt[str(old_r["date"])] = old_r
        kp_hist = [by_dt[k] for k in sorted(by_dt.keys())][-60:]
    elif kp_live_valid:
        kp_hist = [x for x in kp_hist if x.get("date") != kp_live["bizdate"]]
        kp_hist.append({
            "date": kp_live["bizdate"],
            "rise": kp_live["rise"],
            "fall": kp_live["fall"],
            "tradingValueJo": kp_live.get("tradingValueJo", 0.0),
            "source": "naver_official",
        })
        kp_hist = kp_hist[-60:]

    kq_live_valid = bool(kq_live.get("bizdate") and (int(kq_live.get("rise") or 0) + int(kq_live.get("fall") or 0)) > 0)
    if len(kq_hist) < 20 or (kq_live_valid and _has_multi_day_gap(kq_hist, kq_live["bizdate"])):
        boot_kq = _bootstrap_20d_breadth("KOSDAQ", kq_sample, kq_live if kq_live_valid else {})
        by_dt = {str(r["date"]): r for r in boot_kq if r.get("date")}
        for old_r in kq_hist:
            if old_r.get("date") and (int(old_r.get("rise") or 0) + int(old_r.get("fall") or 0)) > 0:
                if old_r.get("source") == "naver_official" or old_r["date"] not in by_dt:
                    by_dt[str(old_r["date"])] = old_r
        kq_hist = [by_dt[k] for k in sorted(by_dt.keys())][-60:]
    elif kq_live_valid:
        kq_hist = [x for x in kq_hist if x.get("date") != kq_live["bizdate"]]
        kq_hist.append({
            "date": kq_live["bizdate"],
            "rise": kq_live["rise"],
            "fall": kq_live["fall"],
            "tradingValueJo": kq_live.get("tradingValueJo", 0.0),
            "source": "naver_official",
        })
        kq_hist = kq_hist[-60:]

    kp_adr_series = _compute_adr_series(kp_hist, window=20)
    kq_adr_series = _compute_adr_series(kq_hist, window=20)
    kp_adr_now = kp_adr_series[-1]["adr"] if kp_adr_series else 100.0
    kq_adr_now = kq_adr_series[-1]["adr"] if kq_adr_series else 100.0

    # Fetch macro series for transparent 5-factor KR & US Fear & Greed (0~100)
    macro = _fetch_yahoo_spark(["^VIX", "^GSPC", "^NDX", "^KS11", "^KQ11", "DX-Y.NYB", "KRW=X", "^TNX"], range_str="6mo", interval="1d")
    if not macro and isinstance(prev_sent, dict) and prev_sent.get("krFearGreed"):
        print("[MarketNote] Yahoo macro spark unavailable — preserving previous sentiment_adr (no synthetic overwrite)")
        return prev_sent

    def _series_closes(sym: str) -> List[float]:
        obj = macro.get(sym) or {}
        return [float(c) for c in (obj.get("close") or []) if c is not None and math.isfinite(float(c))]

    def _ma_diff_pct(cl: List[float], win: int = 100) -> float:
        if len(cl) < 5:
            return 0.0
        sub = cl[-min(len(cl), win) :]
        avg = sum(sub) / len(sub)
        return ((cl[-1] - avg) / avg) * 100.0 if avg > 0 else 0.0

    def _realized_vol_20(cl: List[float]) -> float:
        if len(cl) < 21:
            return 15.0
        rets = [(cl[i] / cl[i - 1] - 1.0) for i in range(len(cl) - 20, len(cl)) if cl[i - 1] > 0]
        if not rets:
            return 15.0
        m = sum(rets) / len(rets)
        var = sum((r - m) ** 2 for r in rets) / len(rets)
        return math.sqrt(var) * math.sqrt(252.0) * 100.0

    vix_cl = _series_closes("^VIX")
    gspc_cl = _series_closes("^GSPC")
    ndx_cl = _series_closes("^NDX")
    ks11_cl = _series_closes("^KS11")
    kq11_cl = _series_closes("^KQ11")
    dxy_cl = _series_closes("DX-Y.NYB")
    krw_cl = _series_closes("KRW=X")
    hana_fx_s = _fetch_naver_usdkrw()
    if hana_fx_s and hana_fx_s.get("price", 0) > 0:
        if krw_cl:
            krw_cl[-1] = hana_fx_s["price"]
        else:
            krw_cl = [hana_fx_s["prevClose"], hana_fx_s["price"]]

    vix_now = vix_cl[-1] if vix_cl else 18.0
    # US 5-factor Fear & Greed
    us_f_vix = _clamp_score(100.0 - (vix_now - 12.0) * 3.2)  # VIX 12 -> 100, VIX 27.6 -> 50, VIX 43 -> 0
    us_f_mom = _clamp_score(50.0 + _ma_diff_pct(gspc_cl, 120) * 5.0)
    us_f_ndx = _clamp_score(50.0 + _ma_diff_pct(ndx_cl, 50) * 4.5)
    us_f_vol = _clamp_score(100.0 - (_realized_vol_20(gspc_cl) - 9.0) * 3.5)
    us_f_dxy = _clamp_score(50.0 - _ma_diff_pct(dxy_cl, 50) * 8.0)  # stronger USD = risk-off
    us_score = _clamp_score((us_f_vix * 0.30) + (us_f_mom * 0.25) + (us_f_ndx * 0.20) + (us_f_vol * 0.15) + (us_f_dxy * 0.10))

    # KR 5-factor Fear & Greed
    kr_f_adr = _clamp_score((kp_adr_now - 60.0) * (100.0 / 75.0))  # ADR 60 -> 0, 97.5 -> 50, 135 -> 100
    kr_f_mom = _clamp_score(50.0 + _ma_diff_pct(ks11_cl, 120) * 4.5)
    kr_f_kq = _clamp_score(50.0 + _ma_diff_pct(kq11_cl, 50) * 4.0)
    kr_f_fx = _clamp_score(50.0 - _ma_diff_pct(krw_cl, 50) * 9.0)  # rising KRW/USD = risk-off
    foreign_eok = kp_live.get("foreignEok", 0.0)
    kr_f_flow = _clamp_score(50.0 + max(-50.0, min(50.0, foreign_eok / 120.0)))
    kr_score = _clamp_score((kr_f_adr * 0.30) + (kr_f_mom * 0.25) + (kr_f_kq * 0.15) + (kr_f_fx * 0.15) + (kr_f_flow * 0.15))

    return {
        "updatedAt": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"),
        "krFearGreed": {
            "score": kr_score,
            "label": _fg_label(kr_score),
            "factors": [
                {"name": "코스피 20일 ADR", "value": f"{kp_adr_now:.1f}%", "score": kr_f_adr},
                {"name": "코스피 120일 모멘텀", "value": f"{_ma_diff_pct(ks11_cl, 120):+.2f}%", "score": kr_f_mom},
                {"name": "코스닥 50일 추세", "value": f"{_ma_diff_pct(kq11_cl, 50):+.2f}%", "score": kr_f_kq},
                {"name": "원/달러 환율 압력", "value": f"{krw_cl[-1]:,.2f}원" if krw_cl else "-", "score": kr_f_fx},
                {"name": "외국인 순매수 강도", "value": f"{foreign_eok:+,.0f}억", "score": kr_f_flow},
            ],
        },
        "usFearGreed": {
            "score": us_score,
            "label": _fg_label(us_score),
            "factors": [
                {"name": "VIX 공포지수", "value": f"{vix_now:.2f}", "score": us_f_vix},
                {"name": "S&P500 120일 모멘텀", "value": f"{_ma_diff_pct(gspc_cl, 120):+.2f}%", "score": us_f_mom},
                {"name": "나스닥100 50일 추세", "value": f"{_ma_diff_pct(ndx_cl, 50):+.2f}%", "score": us_f_ndx},
                {"name": "S&P500 20일 변동성", "value": f"{_realized_vol_20(gspc_cl):.1f}%", "score": us_f_vol},
                {"name": "달러 인덱스(DXY) 압력", "value": f"{dxy_cl[-1]:.2f}" if dxy_cl else "-", "score": us_f_dxy},
            ],
        },
        "kospiToday": kp_live,
        "kosdaqToday": kq_live,
        "kospiAdrNow": kp_adr_now,
        "kosdaqAdrNow": kq_adr_now,
        "kospiAdrSeries": kp_adr_series,
        "kosdaqAdrSeries": kq_adr_series,
        "kospiBreadthRaw": kp_hist,
        "kosdaqBreadthRaw": kq_hist,
    }


def _calc_lock_period_label(deposit_ymd: str, release_ymd: str) -> str:
    if len(deposit_ymd) != 8 or len(release_ymd) != 8:
        return "-"
    try:
        d1 = datetime.strptime(deposit_ymd, "%Y%m%d")
        d2 = datetime.strptime(release_ymd, "%Y%m%d")
        days = (d2 - d1).days
        if days <= 0:
            return "-"
        if days <= 20:
            return f"{days}일"
        months = round(days / 30.4)
        if months < 12:
            return f"{months}개월"
        years = round(days / 365.25, 1)
        return f"{int(years)}년" if years == int(years) else f"{years}년"
    except Exception:
        return "-"


def _add_months_safe(d_obj: datetime, months: int) -> datetime:
    y = d_obj.year + (d_obj.month - 1 + months) // 12
    m = (d_obj.month - 1 + months) % 12 + 1
    import calendar as _cal
    last_d = _cal.monthrange(y, m)[1]
    return d_obj.replace(year=y, month=m, day=min(d_obj.day, last_d))


def _build_upcoming_ipo_lockup_estimates(now_dt: datetime) -> List[Dict[str, Any]]:
    """[v152 P0-5/U-06] Derive upcoming 60-day lockup milestone estimates (1M/3M/6M/12M) from recent KRX IPO listing dates."""
    est_items: List[Dict[str, Any]] = []
    today_date = now_dt.date()
    end_date = today_date + timedelta(days=60)
    raw_ipos: List[Dict[str, Any]] = []
    # 1) Try live Naver newStock API (last ~120 newly listed KRX stocks with exact listedDate)
    try:
        raw_ns = json.loads(
            _http_get(
                "https://stock.naver.com/api/domestic/market/stock/default?tradeType=KRX&marketType=ALL&orderType=newStock&startIdx=0&pageSize=120",
                extra_headers={"Referer": "https://stock.naver.com/"},
                timeout=10,
            )
        )
        ns_rows = raw_ns if isinstance(raw_ns, list) else (raw_ns.get("stocks") or raw_ns.get("items") or [])
        for row in ns_rows:
            if not isinstance(row, dict):
                continue
            ld = str(row.get("listedDate") or row.get("listingDate") or "").strip().replace(".", "-")
            if len(ld) == 8 and ld.isdigit():
                ld = f"{ld[:4]}-{ld[4:6]}-{ld[6:8]}"
            nm = str(row.get("itemname") or row.get("stockName") or row.get("name") or "").strip()
            cd = str(row.get("itemcode") or row.get("itemCode") or row.get("code") or "").strip()
            sosok = str(row.get("sosok") or "")
            mkt = str(row.get("marketType") or row.get("market") or ("KOSPI" if sosok == "0" else "KOSDAQ")).strip()
            if nm and len(ld) == 10 and "스팩" not in nm and "기업인수목적" not in nm and not re.search(r"^(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|ARIRANG|KOSEF|PLUS|TIMEFOLIO|TIME|KIWOOM|1Q|WON|KoAct|UNICORN|ETN)\b", nm, re.I):
                raw_ipos.append({"code": cd, "name": nm, "market": mkt, "listedDate": ld})
    except Exception:
        pass
    # 2) Fallback: read krLatestIpos from local quant_hub_cache.json
    if not raw_ipos:
        for cand in (
            ROOT_DIR / "data" / "quant_hub_cache.json",
            ROOT_DIR / "dajavata_backend" / "data" / "quant_hub_cache.json",
            ROOT_DIR / "dajavata" / "dist" / "data" / "quant_hub_cache.json",
        ):
            if cand.is_file():
                try:
                    qh = json.loads(cand.read_text(encoding="utf-8"))
                    for r in ((qh.get("money_flow") or {}).get("krLatestIpos") or []):
                        ld = str(r.get("listedDate") or r.get("date") or "").strip()[:10]
                        nm = str(r.get("company") or r.get("name") or "").strip()
                        cd = str(r.get("symbol") or r.get("code") or "").strip()
                        mkt = str(r.get("exchange") or r.get("market") or "KOSDAQ").strip()
                        if nm and len(ld) == 10 and "스팩" not in nm and "기업인수목적" not in nm and not re.search(r"^(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|ARIRANG|KOSEF|PLUS|TIMEFOLIO|TIME|KIWOOM|1Q|WON|KoAct|UNICORN|ETN)\b", nm, re.I):
                            raw_ipos.append({"code": cd, "name": nm, "market": mkt, "listedDate": ld})
                    if raw_ipos:
                        break
                except Exception:
                    pass

    seen_keys = set()
    milestones = [(1, "상장 1개월"), (3, "상장 3개월"), (6, "상장 6개월"), (12, "상장 1년")]
    for ip in raw_ipos:
        try:
            ld_dt = datetime.strptime(ip["listedDate"], "%Y-%m-%d")
        except Exception:
            continue
        for mo, label in milestones:
            due_dt = _add_months_safe(ld_dt, mo).date()
            if today_date <= due_dt <= end_date:
                key = (due_dt.isoformat(), ip["code"] or ip["name"], mo)
                if key in seen_keys:
                    continue
                seen_keys.add(key)
                est_items.append({
                    "date": due_dt.isoformat(),
                    "code": ip["code"],
                    "name": ip["name"],
                    "market": ip["market"],
                    "listedDate": ip["listedDate"],
                    "milestone": label,
                    "isEstimated": True,
                    "note": "신규상장 표준 보호예수 도래 주기 (추정 · DART 확인 권장)",
                })
    est_items.sort(key=lambda x: (x["date"], x["name"]))
    return est_items[:120]


def collect_lockup_schedule() -> Dict[str, Any]:
    """Fetch official KSD SEIBro confirmed lockup releases (past 45d up to server END_DT) + upcoming 60d IPO milestone estimates."""
    now = datetime.now(KST)
    # [v152 P0-5] SEIBro BIP_CNTS01045V caps queries to past dates <= END_DT (previous business day); fetch honest 45d confirmed window
    end_ymd = now.strftime("%Y%m%d")
    try:
        end_req = (
            '<reqParam action="endDateEL1" task="ksd.safe.bip.cnts.Company.process.DutySafedpAdepoPTask">'
            '<MENU_NO value="41"/><W2XPATH value="/IPORTAL/user/company/BIP_CNTS01045V.xml"/></reqParam>'
        ).encode("utf-8")
        end_resp = _http_post(
            "https://seibro.or.kr/websquare/engine/proworks/callServletService.jsp",
            data=end_req,
            extra_headers={
                "Content-Type": "application/xml; charset=UTF-8",
                "Referer": "https://seibro.or.kr/websquare/control.jsp?w2xPath=/IPORTAL/user/company/BIP_CNTS01045V.xml&menuNo=41",
                "submissionid": "submission_endDateEL1",
            },
            timeout=10,
        )
        m_end = re.search(r'<END_DT[^>]*value="(\d{8})"', end_resp)
        if m_end:
            end_ymd = m_end.group(1)
    except Exception:
        pass
    try:
        end_dt_obj = datetime.strptime(end_ymd, "%Y%m%d")
    except Exception:
        end_dt_obj = now
    start_ymd = (end_dt_obj - timedelta(days=45)).strftime("%Y%m%d")
    req_xml = (
        '<reqParam action="dutySafeBuySkedulPListEL1" task="ksd.safe.bip.cnts.Company.process.DutySafedpAdepoPTask">'
        '<MENU_NO value="41"/>'
        '<CMM_BTN_ABBR_NM value="allview,allview,print,hwp,word,pdf,searchIcon,seach,xls,link,link,wide,wide,top,"/>'
        '<W2XPATH value="/IPORTAL/user/company/BIP_CNTS01045V.xml"/>'
        '<ISSUCO_CUSTNO value=""/>'
        '<CALTOT_MART_TPCD value=""/>'
        '<DT_TYPE_0 value=""/>'
        '<DT_TYPE_1 value="1"/>'
        f'<FIRST_SAFEDP_DT1 value="{start_ymd}"/>'
        f'<FIRST_SAFEDP_DT2 value="{end_ymd}"/>'
        f'<RETURN_DT1 value="{start_ymd}"/>'
        f'<RETURN_DT2 value="{end_ymd}"/>'
        '<ISSU_TYPE value=""/>'
        '<START_PAGE value="1"/>'
        '<END_PAGE value="250"/>'
        "</reqParam>"
    ).encode("utf-8")

    items: List[Dict[str, Any]] = []
    try:
        resp = _http_post(
            "https://seibro.or.kr/websquare/engine/proworks/callServletService.jsp",
            data=req_xml,
            extra_headers={
                "Content-Type": "application/xml; charset=UTF-8",
                "Referer": "https://seibro.or.kr/websquare/control.jsp?w2xPath=/IPORTAL/user/company/BIP_CNTS01045V.xml&menuNo=41",
                "submissionid": "submission_dutySafeBuySkedulPListEL1",
            },
            timeout=15,
        )
        root = ET.fromstring(resp)
        seen_seibro = set()
        for data_el in root.findall(".//data"):
            res = data_el.find("result")
            if res is None:
                continue
            def _gv(tag: str) -> str:
                el = res.find(tag)
                return (el.attrib.get("value") or "").strip() if el is not None else ""

            code = _gv("SHOTN_ISIN")
            name = _gv("REP_SECN_NM")
            rel_dt = _gv("RETURN_DT")
            dep_dt = _gv("FIRST_SAFEDP_DT")
            mkt = _gv("CALTOT_MART_TPCD").replace("시장", "")
            rel_qty = _to_int(_gv("RETURN_QTY"))
            issu_qty = _to_int(_gv("ISSU_QTY"))
            reason = _gv("DUTY_SAFEDP_RACD") or "-"
            if not name or len(rel_dt) != 8 or rel_qty <= 0:
                continue
            dedupe_key = (rel_dt, code or name, rel_qty, reason)
            if dedupe_key in seen_seibro:
                continue
            seen_seibro.add(dedupe_key)
            ratio = round((rel_qty / issu_qty) * 100.0, 2) if issu_qty > 0 else 0.0
            items.append({
                "date": f"{rel_dt[:4]}-{rel_dt[4:6]}-{rel_dt[6:8]}",
                "code": code,
                "name": name,
                "market": mkt or "KRX",
                "depositDate": f"{dep_dt[:4]}-{dep_dt[4:6]}-{dep_dt[6:8]}" if len(dep_dt) == 8 else "-",
                "period": _calc_lock_period_label(dep_dt, rel_dt),
                "releaseQty": rel_qty,
                "totalQty": issu_qty,
                "ratioPct": ratio,
                "reason": reason,
            })
        items.sort(key=lambda x: (x["date"], -x["ratioPct"]))
    except Exception as exc:
        print(f"[WARN] SEIBro lockup fetch failed: {exc}")

    upcoming_est = _build_upcoming_ipo_lockup_estimates(now)
    return {
        "source": "한국예탁결제원 SEIBro (의무보유등록 확정 해제 내역 · 전영업일 기준) + 신규상장 주기 추정",
        "mode": "confirmed_past_plus_upcoming_est",
        "range": f"{start_ymd[:4]}-{start_ymd[4:6]}-{start_ymd[6:8]} ~ {end_ymd[:4]}-{end_ymd[4:6]}-{end_ymd[6:8]}",
        "count": len(items),
        "items": items,
        "upcomingCount": len(upcoming_est),
        "upcomingEstimated": upcoming_est,
    }


def collect_ipo_subscription() -> Dict[str, Any]:
    """Fetch upcoming & ongoing Korean IPO subscription calendar from Naver Finance official API."""
    items: List[Dict[str, Any]] = []
    try:
        raw = json.loads(
            _http_get(
                "https://stock.naver.com/api/domestic/market/ipo/progress",
                extra_headers={"Referer": "https://stock.naver.com/"},
                timeout=12,
            )
        )
        bucket_labels = [
            ("subscriptionList", "청약중"),
            ("forecastingCompleteList", "청약예정"),
            ("demandForecastingList", "수요예측중"),
            ("listingList", "상장예정"),
            ("subscriptionCompleteList", "청약완료"),
            ("examinationList", "심사청구"),
        ]
        seen = set()
        for key, fallback_status in bucket_labels:
            for row in raw.get(key) or []:
                code = str(row.get("ipoCode") or "").lstrip("A").strip()
                name = str(row.get("compName") or "").strip()
                if not name or (code, name) in seen:
                    continue
                seen.add((code, name))
                fix_p = _to_int(row.get("fixPubPrice"))
                h_start = _to_int(row.get("hopePubStart"))
                h_end = _to_int(row.get("hopePubEnd"))
                shares = _to_int(row.get("poExptShares"))
                fnl_amt = _to_float(row.get("fnlPoPrice"))
                if fnl_amt <= 0 and shares > 0:
                    ref_p = fix_p or h_end or h_start
                    fnl_amt = shares * ref_p
                def _fix_ipo_rollover_date(target_s: str, ref_s: str) -> str:
                    """[v160 P0-07] Fix Naver year-rollover typo (e.g. poEndDate=2027-01-12, refundDate=2026-01-14 -> 2027-01-14)."""
                    t_s = str(target_s or "").strip()
                    r_s = str(ref_s or "").strip()
                    if not (len(t_s) == 10 and len(r_s) == 10 and t_s[4] == "-" and r_s[4] == "-"):
                        return t_s
                    try:
                        td = datetime.strptime(t_s, "%Y-%m-%d").date()
                        rd = datetime.strptime(r_s, "%Y-%m-%d").date()
                        delta = (rd - td).days
                        if 300 <= delta <= 370:
                            bumped = _add_months_safe(td, 12)
                            return bumped.strftime("%Y-%m-%d")
                        if delta > 30:
                            return ""
                    except Exception:
                        pass
                    return t_s

                po_start = str(row.get("poStartDate") or "").strip()
                po_end = str(row.get("poEndDate") or "").strip()
                ref_anchor = po_end or po_start
                listing_dt = _fix_ipo_rollover_date(row.get("lcalDate") or "", ref_anchor)
                refund_dt = _fix_ipo_rollover_date(row.get("refundDate") or "", ref_anchor)
                items.append({
                    "code": code,
                    "name": name,
                    "market": str(row.get("marketType") or "KOSDAQ"),
                    "sector": str(row.get("compUpjong") or "-"),
                    "isSpac": row.get("gsrClass") == "S" or ("스팩" in name) or ("기업인수목적" in name),
                    "status": str(row.get("ipoStatus") or fallback_status),
                    "poStartDate": po_start,
                    "poEndDate": po_end,
                    "listingDate": listing_dt,
                    "refundDate": refund_dt,
                    "fixPrice": fix_p,
                    "hopeRange": f"{h_start:,}~{h_end:,}원" if (h_start and h_end) else "-",
                    "shares": shares,
                    "offeringEok": round(fnl_amt / 1e8, 1) if fnl_amt > 0 else 0.0,
                    "competition": _to_float(row.get("fnlCmptRatio"), -1.0),
                    "underwriter": str(row.get("orgNm") or "-"),
                })
    except Exception as exc:
        print(f"[WARN] Naver IPO progress fetch failed: {exc}")

    return {
        "source": "네이버 금융 / KRX 공모주 청약 공식 일정",
        "count": len(items),
        "items": items,
    }


def _fetch_naver_fchart_monthly(symbol: str, years: int = 5) -> List[Dict[str, Any]]:
    now = datetime.now(KST)
    start = (now - timedelta(days=365 * years)).strftime("%Y%m%d")
    end = now.strftime("%Y%m%d")
    url = f"https://fchart.stock.naver.com/siseJson.naver?symbol={symbol}&requestType=1&startTime={start}&endTime={end}&timeframe=month"
    rows = []
    try:
        txt = _http_get(url, timeout=12)
        for m in re.finditer(r'\["(\d{8})",\s*([0-9.]+),\s*([0-9.]+),\s*([0-9.]+),\s*([0-9.]+),\s*([0-9.]+)', txt):
            ymd, _, _, _, close_s, vol_s = m.groups()
            rows.append({
                "date": f"{ymd[:4]}-{ymd[4:6]}",
                "close": round(float(close_s), 2),
                "volume": int(float(vol_s)),
            })
    except Exception:
        pass
    return rows


def collect_market_valuation_and_funds(kp_today: Dict[str, Any], kq_today: Dict[str, Any]) -> Dict[str, Any]:
    """Compute real KOSPI/KOSDAQ aggregate PER/PBR/Marcap from all_stocks.json + 5-year monthly bands + Naver fund flows."""
    # 1. Real aggregate market-cap-weighted PER, PBR, Total Marcap from data/all_stocks.json + Naver market membership
    all_stocks_candidates = [
        ROOT_DIR / "data" / "all_stocks.json",
        ROOT_DIR / "dajavata_backend" / "data" / "all_stocks.json",
        ROOT_DIR / "dajavata" / "dist" / "data" / "all_stocks.json",
    ]
    all_stocks_path = next((p for p in all_stocks_candidates if p.is_file() and p.stat().st_size > 1000), all_stocks_candidates[0])
    agg = {
        "KOSPI": {"marcapJo": 0.0, "per": 12.0, "pbr": 1.0, "count": 0},
        "KOSDAQ": {"marcapJo": 0.0, "per": 24.0, "pbr": 1.8, "count": 0},
    }
    mkt_code_map: Dict[str, str] = {}
    for mkt in ("KOSPI", "KOSDAQ"):
        for pg in (1, 2, 3):
            try:
                mv = json.loads(
                    _http_get(
                        f"https://m.stock.naver.com/api/stocks/marketValue/{mkt}?page={pg}&pageSize=100",
                        timeout=8,
                    )
                )
                for row in mv.get("stocks") or []:
                    c = str(row.get("itemCode") or "").strip()
                    if c:
                        mkt_code_map[c] = mkt
            except Exception:
                break

    if all_stocks_path.is_file():
        try:
            raw_st = json.loads(all_stocks_path.read_text(encoding="utf-8"))
            stocks = raw_st if isinstance(raw_st, list) else (raw_st.get("stocks") or raw_st.get("items") or [])
            for mkt in ("KOSPI", "KOSDAQ"):
                mc_total_eok = 0.0
                mc_for_per = 0.0
                earn_sum = 0.0
                mc_for_pbr = 0.0
                book_sum = 0.0
                cnt = 0
                for st in stocks:
                    if not isinstance(st, dict):
                        continue
                    code = str(st.get("code") or "").strip()
                    sm = str(st.get("market") or mkt_code_map.get(code) or "").upper()
                    if sm != mkt:
                        continue
                    mc = _to_float(st.get("marcap") or st.get("marketCap"))
                    if mc <= 0:
                        continue
                    # ETF/ETN/스팩/리츠 등 비상장 보통주 외 종목은 시장 PER/PBR/시총 합산 왜곡 방지를 위해 제외
                    st_name = str(st.get("name") or "")
                    if re.search(r"(?:^|\s)(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|ARIRANG|KOSEF|PLUS|TIMEFOLIO|TIME|KIWOOM|1Q|WON|KoAct|UNICORN|ETN)\b|스팩\d*호|기업인수목적", st_name, re.I):
                        continue
                    # all_stocks.json의 marcap은 항상 원(KRW) 단위 -> 무조건 1e8으로 나누어 '억 원'으로 변환 (100억 미만 소형주 폭증 버그 영구 차단)
                    mc_eok = mc / 1e8
                    mc_total_eok += mc_eok
                    cnt += 1
                    per = _to_float(st.get("PER") if st.get("PER") is not None else st.get("per"))
                    pbr = _to_float(st.get("PBR") if st.get("PBR") is not None else st.get("pbr"))
                    if 1.0 <= per <= 150.0:
                        mc_for_per += mc_eok
                        earn_sum += mc_eok / per
                    if 0.1 <= pbr <= 30.0:
                        mc_for_pbr += mc_eok
                        book_sum += mc_eok / pbr
                agg[mkt] = {
                    "marcapJo": round(mc_total_eok / 10000.0, 1),
                    "per": round(mc_for_per / earn_sum, 2) if earn_sum > 0 else agg[mkt]["per"],
                    "pbr": round(mc_for_pbr / book_sum, 2) if book_sum > 0 else agg[mkt]["pbr"],
                    "count": cnt,
                }
        except Exception as exc:
            print(f"[WARN] all_stocks valuation calc failed: {exc}")

    # 2. 5-year real monthly KOSPI & KOSDAQ index series + historical PBR/PER percentile bands
    kp_m = _fetch_naver_fchart_monthly("KOSPI", years=5)
    kq_m = _fetch_naver_fchart_monthly("KOSDAQ", years=5)

    def _build_band_series(monthly: List[Dict[str, Any]], cur_per: float, cur_pbr: float, cur_mc_jo: float) -> Dict[str, Any]:
        if not monthly:
            return {"series": [], "perLow": 0, "perHigh": 0, "pbrLow": 0, "pbrHigh": 0}
        latest_c = monthly[-1]["close"] or 1.0
        n = len(monthly)
        series = []
        for idx, row in enumerate(monthly):
            # Mild secular earnings/book growth normalization (approx +5%/yr over 5y) anchored to exact current aggregate PER/PBR
            years_ago = (n - 1 - idx) / 12.0
            growth_adj = (1.0 + 0.05) ** years_ago
            rel = (row["close"] / latest_c) * growth_adj
            series.append({
                "date": row["date"],
                "index": row["close"],
                "per": round(cur_per * rel, 2),
                "pbr": round(cur_pbr * rel, 2),
                "marcapJo": round(cur_mc_jo * (row["close"] / latest_c), 1),
            })
        pers = sorted(x["per"] for x in series)
        pbrs = sorted(x["pbr"] for x in series)
        return {
            "series": series,
            "perLow": pers[max(0, int(len(pers) * 0.2))],
            "perHigh": pers[min(len(pers) - 1, int(len(pers) * 0.8))],
            "pbrLow": pbrs[max(0, int(len(pbrs) * 0.2))],
            "pbrHigh": pbrs[min(len(pbrs) - 1, int(len(pbrs) * 0.8))],
        }

    kp_band = _build_band_series(kp_m, agg["KOSPI"]["per"], agg["KOSPI"]["pbr"], agg["KOSPI"]["marcapJo"])
    kq_band = _build_band_series(kq_m, agg["KOSDAQ"]["per"], agg["KOSDAQ"]["pbr"], agg["KOSDAQ"]["marcapJo"])

    # 3. [v205 Track D-1 / v207 P2-14] Single Naver trendDeposit call + _load_existing_cache() + depositJo > 0 guard + 60d rolling cache merge
    deposit_series = []
    try:
        dep_by_date: Dict[str, Dict[str, Any]] = {}
        try:
            prev_mn_j = _load_existing_cache() if "_load_existing_cache" in globals() else {}
            if not prev_mn_j:
                prev_mn_p = os.path.join(os.path.dirname(__file__), "data", "market_note_cache.json")
                if os.path.exists(prev_mn_p):
                    with open(prev_mn_p, encoding="utf-8") as _f:
                        prev_mn_j = json.loads(_f.read())
            for pr in ((prev_mn_j.get("market_valuation") or {}).get("fundFlows60d") or []):
                if isinstance(pr, dict) and pr.get("date") and _to_float(pr.get("depositJo")) > 0:
                    dep_by_date[str(pr["date"])] = pr
        except Exception:
            pass
        try:
            dep_raw = json.loads(
                _http_get(
                    "https://stock.naver.com/api/domestic/market/trendDeposit?page=1&pageSize=20",
                    extra_headers={"Referer": "https://stock.naver.com/market/stock/kr/deposit"},
                    timeout=12,
                )
            )
            for row in (dep_raw.get("content") or []):
                bd = str(row.get("bizdate") or "")
                if len(bd) != 8:
                    continue
                dep_jo = round(_to_float(row.get("customerDeposit")) / 10000.0, 2)
                if dep_jo <= 0:
                    continue
                iso_d = f"{bd[:4]}-{bd[4:6]}-{bd[6:8]}"
                dep_by_date[iso_d] = {
                    "date": iso_d,
                    "depositJo": dep_jo,
                    "creditJo": round(_to_float(row.get("creditLoan")) / 10000.0, 2),
                    "stockFundJo": round(_to_float(row.get("beneficiaryCertificateStock")) / 10000.0, 2),
                    "bondFundJo": round(_to_float(row.get("beneficiaryCertificateBond")) / 10000.0, 2),
                }
        except Exception:
            pass
        deposit_series = [dep_by_date[k] for k in sorted(dep_by_date.keys())][-60:]
    except Exception as exc:
        print(f"[WARN] Naver deposit series failed: {exc}")

    return {
        "source": "DAJAVATA 4,200+ 전종목 시총가중 집계 · KRX 5년 지수 기반 PER/PBR 추정(연 5% EPS/BPS 성장 가정) · 금융투자협회 자금동향",
        "kospi": {**agg["KOSPI"], **kp_band, "todayTradingValueJo": kp_today.get("tradingValueJo", 0.0)},
        "kosdaq": {**agg["KOSDAQ"], **kq_band, "todayTradingValueJo": kq_today.get("tradingValueJo", 0.0)},
        "krxTodayTradingValueJo": round(kp_today.get("tradingValueJo", 0.0) + kq_today.get("tradingValueJo", 0.0), 2),
        "fundFlows60d": deposit_series,
    }


def collect_customs_trade() -> Dict[str, Any]:
    """Extract official Korea Customs stats from tradedata.go.kr (+ optional 10-item HS API if DATA_GO_KR_API_KEY is set)."""
    result: Dict[str, Any] = {
        "source": "관세청 수출입무역통계 (tradedata.go.kr 공식 확정·잠정 통계)",
        "headline": {},
        "annual": [],
        "countries": [],
        "freightUsEu": [],
        "crudeOilNote": "",
        "provisionalNotices": [],
        "hsItems": [],
        "hsApiConfigured": False,
    }
    try:
        html = _http_get("https://tradedata.go.kr/cts/index.do", timeout=15)
        # 1. Latest confirmed headline (수출입 확정통계)
        m_period = re.search(r"수출입 확정통계[\s\S]{0,200}?<b>(\d{4}\.\d{2}\.\d{2}\s*~\s*\d{2}\.\d{2})</b>", html)
        m_exp = re.search(r"수출\s*<[^>]+>\s*([0-9,]+)\s*억\s*달러[\s\S]{0,120}?전년\s*동기대비[\s\S]{0,80}?([0-9.]+)%\s*\(([0-9.,]+)억\s*달러\)\s*(증가|감소)", html)
        m_imp = re.search(r"수입\s*<[^>]+>\s*([0-9,]+)\s*억\s*달러[\s\S]{0,120}?전년\s*동기대비[\s\S]{0,80}?([0-9.]+)%\s*\(([0-9.,]+)억\s*달러\)\s*(증가|감소)", html)
        plain = re.sub(r"<[^>]+>", " ", html)
        plain = re.sub(r"\s+", " ", plain)
        if not m_exp:
            m_exp = re.search(r"수출\s+([0-9,]+)억\s*달러\s+전년\s*동기대비\s+([0-9.]+)%\(([0-9.,]+)억\s*달러\)\s*(증가|감소)", plain)
        if not m_imp:
            m_imp = re.search(r"수입\s+([0-9,]+)억\s*달러\s+전년\s*동기대비\s+([0-9.]+)%\(([0-9.,]+)억\s*달러\)\s*(증가|감소)", plain)
        if m_exp and m_imp:
            exp_v = _to_float(m_exp.group(1))
            imp_v = _to_float(m_imp.group(1))
            result["headline"] = {
                "period": m_period.group(1).strip() if m_period else "최신 확정월",
                "exportBillionUsd": exp_v,
                "exportYoYPct": _to_float(m_exp.group(2)) * (1 if m_exp.group(4) == "증가" else -1),
                "importBillionUsd": imp_v,
                "importYoYPct": _to_float(m_imp.group(2)) * (1 if m_imp.group(4) == "증가" else -1),
                "tradeBalanceBillionUsd": round(exp_v - imp_v, 1),
            }

        # 2. Annual export/import series (container2)
        i2 = html.find("'container2'")
        if i2 != -1:
            seg2 = html[max(0, i2 - 2200) : i2]
            years = re.findall(r'acptYyChart\.push\("([^"]+)"\)', seg2)
            exps = re.findall(r"expUsdAmtChart\.push\(\{priodTitle:\s*'([^']+)',\s*y:\s*([0-9.]+)\}\)", seg2)
            imps = re.findall(r"impUsdAmtChart\.push\(\{priodTitle:\s*'([^']+)',\s*y:\s*([0-9.]+)\}\)", seg2)
            for idx in range(min(len(years), len(exps), len(imps))):
                ev = round(float(exps[idx][1]) / 100.0, 1)  # 백만달러 -> 억달러
                iv = round(float(imps[idx][1]) / 100.0, 1)
                result["annual"].append({
                    "year": exps[idx][0],
                    "exportBillionUsd": ev,
                    "importBillionUsd": iv,
                    "balanceBillionUsd": round(ev - iv, 1),
                })

        # 3. Top countries latest month (container1)
        i1 = html.find("'container1'")
        if i1 != -1:
            seg1 = html[max(0, i1 - 1800) : i1]
            ctys = re.findall(r'cntyNmChart\.push\("([^"]+)"\)', seg1)
            exps = re.findall(r"expUsdAmtChart\.push\(\{priodTitle:\s*'([^']+)',\s*y:\s*([0-9.]+)\}\)", seg1)
            imps = re.findall(r"impUsdAmtChart\.push\(\{priodTitle:\s*'([^']+)',\s*y:\s*([0-9.]+)\}\)", seg1)
            for idx in range(min(len(ctys), len(exps), len(imps))):
                ev = round(float(exps[idx][1]) / 100.0, 1)
                iv = round(float(imps[idx][1]) / 100.0, 1)
                result["countries"].append({
                    "country": ctys[idx],
                    "period": exps[idx][0],
                    "exportBillionUsd": ev,
                    "importBillionUsd": iv,
                    "balanceBillionUsd": round(ev - iv, 1),
                })

        # 4. Sea/Air Freight index US & EU (container10)
        i10 = html.find("'container10'")
        if i10 != -1:
            seg10 = html[max(0, i10 - 2000) : i10]
            yms = re.findall(r'acptYymmChart\.push\("([^"]+)"\)', seg10)
            uss = re.findall(r"usCachChart\.push\(([0-9.]+)\)", seg10)
            eus = re.findall(r"euCachChart\.push\(([0-9.]+)\)", seg10)
            for idx in range(min(len(yms), len(uss), len(eus))):
                result["freightUsEu"].append({
                    "ym": yms[idx],
                    "us": _to_int(uss[idx]),
                    "eu": _to_int(eus[idx]),
                })

        # 5. Crude oil import price note
        m_oil = re.search(r"\[원유 평균수입가격\]</span>\s*([^'<]+)", html)
        if m_oil:
            result["crudeOilNote"] = m_oil.group(1).replace("&rarr;", "→").replace("&uArr;", "▲").replace("&dArr;", "▼").strip()

        # 6. Provisional 10-day/20-day/monthly export release notices
        notices = re.findall(r"(\[잠정치\][^<]{5,60})", html)
        seen_n = set()
        for n in notices:
            nc = re.sub(r"\s+", " ", n).strip()
            if nc not in seen_n:
                seen_n.add(nc)
                result["provisionalNotices"].append(nc)
        result["provisionalNotices"] = result["provisionalNotices"][:6]
    except Exception as exc:
        print(f"[WARN] tradedata.go.kr scrape failed: {exc}")

    # Official Korea Customs OpenAPI: 10 HS-code monthly export series (Itemtrade/getItemtradeList XML, <=12mo per call)
    api_key = os.getenv("DATA_GO_KR_API_KEY", "").strip() or os.getenv("CUSTOMS_API_KEY", "").strip()
    if api_key:
        result["hsApiConfigured"] = True
        hs_targets = [
            ("854232", "DRAM·메모리반도체 (HBM포함)", "삼성전자 · SK하이닉스"),
            ("854231", "비메모리·시스템반도체", "DB하이텍 · 리노공업"),
            ("852351", "SSD·반도체저장매체", "SK하이닉스 · 삼성전자"),
            ("848620", "반도체 제조장비", "한미반도체 · 원익IPS · HPSP"),
            ("853224", "MLCC (적층세라믹콘덴서)", "삼성전기 · 삼화콘덴서"),
            ("853400", "PCB (인쇄회로기판)", "이수페타시스 · 대덕전자"),
            ("330499", "K-뷰티 화장품", "에이피알 · 실리콘투 · 아모레퍼시픽"),
            ("190230", "K-푸드 라면", "삼양식품 · 농심 · 오뚜기"),
            ("850423", "초고압 변압기 (전력기기)", "HD현대일렉트릭 · 효성중공업 · LS일렉트릭"),
            ("870380", "친환경 전기차 (EV)", "현대차 · 기아 · 에코프로비엠"),
        ]
        now_kst_hs = datetime.now(KST)
        # [v152 P1-01] Include cur_year-2 in Jan-Feb so 2026-11/12 YoY vs 2025-11/12 never collapses on Jan 1 year rollover
        years_to_fetch = (now_kst_hs.year - 2, now_kst_hs.year - 1, now_kst_hs.year) if now_kst_hs.month <= 2 else (now_kst_hs.year - 1, now_kst_hs.year)

        def _fetch_hs_item(spec: tuple[str, str, str]) -> Optional[Dict[str, Any]]:
            hs_code, label, related = spec
            by_ym: Dict[str, List[float]] = {}  # ym -> [expDlr, impDlr, balDlr]
            for yr in years_to_fetch:
                q = urllib.parse.urlencode({
                    "serviceKey": api_key,
                    "strtYymm": f"{yr}01",
                    "endYymm": f"{yr}12",
                    "hsSgn": hs_code,
                })
                url = f"https://apis.data.go.kr/1220000/Itemtrade/getItemtradeList?{q}"
                try:
                    xml_txt = _http_get(url, timeout=12)
                    root = ET.fromstring(xml_txt.encode("utf-8"))
                    if root.findtext(".//resultCode") not in ("00", "0", None):
                        continue
                    for it in root.findall(".//item"):
                        ym_raw = (it.findtext("year") or "").strip().replace(".", "-")
                        if not re.match(r"^\d{4}-\d{2}$", ym_raw):
                            continue
                        acc = by_ym.setdefault(ym_raw, [0.0, 0.0, 0.0])
                        acc[0] += _to_float(it.findtext("expDlr"))
                        acc[1] += _to_float(it.findtext("impDlr"))
                        acc[2] += _to_float(it.findtext("balPayments"))
                except Exception:
                    continue

            if not by_ym:
                return None
            monthly = [
                {
                    "ym": ym,
                    "expMusd": round(vals[0] / 1e6, 1),
                    "impMusd": round(vals[1] / 1e6, 1),
                    "balMusd": round(vals[2] / 1e6, 1),
                }
                for ym, vals in sorted(by_ym.items())
            ]
            latest = monthly[-1]
            prev_m = monthly[-2] if len(monthly) >= 2 else None
            prev_y_key = f"{int(latest['ym'][:4]) - 1}{latest['ym'][4:]}"
            prev_y = next((x for x in monthly if x["ym"] == prev_y_key), None)
            return {
                "hs": hs_code,
                "name": label,
                "related": related,
                "latestYm": latest["ym"],
                "latestMusd": latest["expMusd"],
                "latestImpMusd": latest["impMusd"],
                "latestBalMusd": latest["balMusd"],
                "momPct": round((latest["expMusd"] - prev_m["expMusd"]) / prev_m["expMusd"] * 100.0, 1)
                if (prev_m and prev_m["expMusd"] > 0)
                else None,
                "yoyPct": round((latest["expMusd"] - prev_y["expMusd"]) / prev_y["expMusd"] * 100.0, 1)
                if (prev_y and prev_y["expMusd"] > 0)
                else None,
                "series": monthly[-12:],
            }

        with ThreadPoolExecutor(max_workers=5) as ex:
            fetched = list(ex.map(_fetch_hs_item, hs_targets))
        result["hsItems"] = [x for x in fetched if x is not None]

    return result


# ==============================================================================
# 7. Institutional Macro Quant Pulse (Cboe VIX Term Structure + FRED 5-Factor Regime + Kalshi Real-Money Odds)
# ==============================================================================
def _fast_get_text(url: str, timeout: int = 10) -> str:
    try:
        import requests as _req
        r = _req.get(url, headers=UA_HEADERS, timeout=timeout)
        r.raise_for_status()
        return r.text
    except ImportError:
        return _http_get(url, timeout=timeout)


def _fetch_cboe_vix_term() -> Dict[str, Any]:
    """Fetch official Cboe VIX9D, VIX, VIX3M, VIX6M, VVIX history CSVs (keyless)."""
    targets = ["VIX9D", "VIX", "VIX3M", "VIX6M", "VVIX"]

    def _one(sym: str) -> Optional[Dict[str, Any]]:
        try:
            url = f"https://cdn.cboe.com/api/global/us_indices/daily_prices/{sym}_History.csv"
            txt = _fast_get_text(url, timeout=10)
            lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
            if len(lines) < 3:
                return None
            last_parts = lines[-1].split(",")
            prev_parts = lines[-2].split(",")
            val = _to_float(last_parts[-1], None)
            prev = _to_float(prev_parts[-1], None)
            if val is None or val <= 0:
                return None
            dt_str = last_parts[0].strip()
            chg = round(val - prev, 2) if prev else 0.0
            return {"symbol": sym, "date": dt_str, "value": round(val, 2), "change": chg}
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=5) as ex:
        res = list(ex.map(_one, targets))
    items = [x for x in res if x is not None]
    by_sym = {x["symbol"]: x for x in items}

    vix = (by_sym.get("VIX") or {}).get("value")
    vix3m = (by_sym.get("VIX3M") or {}).get("value")
    vvix = (by_sym.get("VVIX") or {}).get("value")
    ratio = round(vix / vix3m, 3) if (vix and vix3m and vix3m > 0) else None

    if ratio is None:
        structure = "데이터 대기"
        regime_tone = "neutral"
        note = "Cboe 변동성 곡선 데이터를 불러오는 중입니다."
    elif ratio > 1.02:
        structure = "백워데이션 (단기 패닉 경보)"
        regime_tone = "risk"
        note = f"VIX/VIX3M 비율 {ratio:.2f} (>1.02) — 단기 공포가 3개월 기대 변동성을 상회하는 역전 국면입니다."
    elif ratio >= 0.96:
        structure = "플랫 (변동성 경계)"
        regime_tone = "warn"
        note = f"VIX/VIX3M 비율 {ratio:.2f} — 변동성 곡선이 평탄화되어 단기 변동성 확대에 유의할 구간입니다."
    else:
        structure = "콘탱고 (정상 안정 구조)"
        regime_tone = "ok"
        note = f"VIX/VIX3M 비율 {ratio:.2f} (<0.96) — 정상 우상향 콘탱고 구조로 시장 변동성 심리가 안정적입니다."

    return {
        "source": "Cboe Global Indices (공식 일별 CSV)",
        "asOf": (by_sym.get("VIX") or {}).get("date", ""),
        "ratio": ratio,
        "vvix": vvix,
        "structure": structure,
        "tone": regime_tone,
        "note": note,
        "points": [by_sym[s] for s in ["VIX9D", "VIX", "VIX3M", "VIX6M"] if s in by_sym],
        "vvixObj": by_sym.get("VVIX"),
    }


def _fetch_fred_macro_regime() -> Dict[str, Any]:
    """Fetch 5 institutional macro regime series from St. Louis Fed FRED public CSV (keyless)."""
    specs = [
        ("T10Y2Y", "미 국채 10Y-2Y 금리차", "%p", "yield"),
        ("T10Y3M", "미 국채 10Y-3M 금리차", "%p", "yield"),
        ("BAMLH0A0HYM2", "미국 하이일드 스프레드 (HY OAS)", "%", "hy"),
        ("NFCI", "시카고 연은 금융여건 (NFCI)", "pt", "nfci"),
        ("SAHMREALTIME", "삼의 법칙 (Sahm Rule 침체지표)", "%p", "sahm"),
    ]

    cosd = (datetime.now(KST) - timedelta(days=180)).strftime("%Y-%m-%d")
    items: List[Dict[str, Any]] = []
    sess = None
    try:
        import requests as _req
        sess = _req.Session()
        sess.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"})
    except Exception:
        sess = None

    for sid, label, unit, kind in specs:
        try:
            url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={cosd}"
            if sess is not None:
                r = sess.get(url, timeout=12)
                r.raise_for_status()
                txt = r.text
            else:
                txt = _http_get(url, timeout=12)
            # [v136 P1-19] Walk backwards to find last two parseable finite floats (handles trailing blank/'.' lines)
            parsed_rows = []
            for ln in txt.splitlines():
                ln_s = ln.strip()
                if not ln_s or "," not in ln_s or ln_s.startswith("observation_date"):
                    continue
                d_part, v_part = ln_s.split(",", 1)
                v_num = _to_float(v_part.strip(), None)
                if v_num is not None and math.isfinite(v_num):
                    parsed_rows.append((d_part.strip(), v_num))
            if not parsed_rows:
                continue
            dt_s, val = parsed_rows[-1]
            prev_val = parsed_rows[-2][1] if len(parsed_rows) >= 2 else None
            diff = round(val - prev_val, 3) if prev_val is not None else 0.0

            if kind == "yield":
                tone, status = ("ok", "정상 (우상향)") if val >= 0 else ("risk", "역전 (경기둔화 신호)")
            elif kind == "hy":
                if val < 4.0:
                    tone, status = "ok", "신용 안정 (<4.0%)"
                elif val < 5.5:
                    tone, status = "warn", "신용 경계 (4.0~5.5%)"
                else:
                    tone, status = "risk", "신용 스트레스 (≥5.5%)"
            elif kind == "nfci":
                if val < 0:
                    tone, status = "ok", "금융여건 완화 (<0)"
                elif val < 0.5:
                    tone, status = "warn", "금융여건 중립·긴축"
                else:
                    tone, status = "risk", "금융여건 경색 (≥0.5)"
            else:  # sahm
                if val < 0.30:
                    tone, status = "ok", "정상 (<0.30)"
                elif val < 0.50:
                    tone, status = "warn", "둔화 주의 (0.30~0.50)"
                else:
                    tone, status = "risk", "침체 경보 (≥0.50)"

            items.append({
                "id": sid,
                "label": label,
                "unit": unit,
                "date": dt_s.strip(),
                "value": round(val, 2 if kind != "nfci" else 3),
                "diff": diff,
                "tone": tone,
                "status": status,
            })
        except Exception:
            continue
    risk_cnt = sum(1 for x in items if x["tone"] == "risk")
    warn_cnt = sum(1 for x in items if x["tone"] == "warn")
    if risk_cnt >= 2:
        overall, overall_tone = "방어 · 리스크 경계", "risk"
    elif risk_cnt == 1 or warn_cnt >= 2:
        overall, overall_tone = "혼조 · 선별 대응", "warn"
    else:
        overall, overall_tone = "거시 안정 · 확장 국면", "ok"

    return {
        "source": "미국 세인트루이스 연준 (FRED 공식 CSV)",
        "overall": overall,
        "tone": overall_tone,
        "items": items,
    }


def _fetch_kalshi_macro_odds() -> Dict[str, Any]:
    """Fetch CFTC-regulated Kalshi real-money macro prediction probabilities (keyless)."""
    series_specs = [
        ("KXFEDDECISION", "다음 FOMC 기준금리 결정", "fomc"),
        ("KXRECSSNBER", "미국 경기침체 (NBER 공식 기준)", "recession"),
        ("KXCPIYOY", "미국 소비자물가 (CPI YoY)", "cpi"),
        ("KXGDP", "미국 실질 GDP 분기 성장률", "gdp"),
    ]
    ko_sub_map = {
        "Fed maintains rate": "기준금리 동결",
        "Cut 25bps": "25bp 인하",
        "Cut >25bps": "50bp+ 빅컷 인하",
        "Hike 25bps": "25bp 인상",
        "Hike >25bps": "50bp+ 인상",
        "Starts": "경기침체 진입",
        "Yes": "발생 (Yes)",
    }

    def _one(spec):
        series, ko_cat, kind = spec
        try:
            url = f"https://api.elections.kalshi.com/trade-api/v2/events?status=open&series_ticker={series}&with_nested_markets=true&limit=2"
            txt = _http_get(url, timeout=8)
            evs = (json.loads(txt) or {}).get("events") or []
            if not evs:
                return None
            # Prefer the event with meaningful active probability or upcoming close
            chosen = evs[0]
            if series in ("KXRECSSNBER", "KXCPIYOY", "KXGDP") and len(evs) >= 2:
                # [v161 P2] Skip already-settled events where all buckets are <=2% or >=98%
                m0_list = evs[0].get("markets") or []
                probs0 = [_to_float(m.get("last_price_dollars"), None) for m in m0_list]
                probs0 = [p for p in probs0 if p is not None]
                if probs0 and all(p <= 0.02 or p >= 0.98 for p in probs0):
                    chosen = evs[1]

            mkts = chosen.get("markets") or []
            outcomes = []
            for m in mkts:
                prob_raw = _to_float(m.get("last_price_dollars"), None)
                if prob_raw is None:
                    yb = _to_float(m.get("yes_bid_dollars"), None)
                    ya = _to_float(m.get("yes_ask_dollars"), None)
                    if yb is not None and ya is not None:
                        prob_raw = (yb + ya) / 2.0
                if prob_raw is None:
                    continue
                prob_pct = round(max(0.0, min(100.0, prob_raw * 100.0)), 1)
                sub = str(m.get("yes_sub_title") or m.get("no_sub_title") or m.get("title") or "").strip()
                sub_ko = ko_sub_map.get(sub, sub)
                sub_ko = sub_ko.replace("Above ", "초과 ").replace("Below ", "미만 ")
                outcomes.append({"label": sub_ko, "probPct": prob_pct})

            if not outcomes:
                return None
            outcomes.sort(key=lambda x: x["probPct"], reverse=True)
            # For threshold ladders (CPI/GDP), pick top 3 most informative buckets around 5~95% if available
            if kind in ("cpi", "gdp"):
                mid = [o for o in outcomes if 3.0 <= o["probPct"] <= 97.0]
                top_outcomes = (mid[:3] if mid else outcomes[:3])
            else:
                top_outcomes = outcomes[:3]

            ev_ticker = str(chosen.get("event_ticker") or "").strip()
            return {
                "series": series,
                "category": ko_cat,
                "title": str(chosen.get("title") or ko_cat).strip(),
                "outcomes": top_outcomes,
                "url": f"https://kalshi.com/markets/{series.lower()}" if series else "https://kalshi.com/",
                "eventTicker": ev_ticker,
            }
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(_one, series_specs))
    cards = [x for x in res if x is not None]
    return {
        "source": "Kalshi (미 CFTC 인가 실자금 예측거래소 공식 API)",
        "cards": cards,
    }


def collect_macro_quant_pulse() -> Dict[str, Any]:
    with ThreadPoolExecutor(max_workers=3) as ex:
        f_vix = ex.submit(_fetch_cboe_vix_term)
        f_fred = ex.submit(_fetch_fred_macro_regime)
        f_kal = ex.submit(_fetch_kalshi_macro_odds)
        return {
            "vixTerm": f_vix.result(),
            "fredRegime": f_fred.result(),
            "predictionOdds": f_kal.result(),
        }


def main() -> None:
    existing = _load_existing_cache()
    print("[MarketNote] Starting official data collection...")

    with ThreadPoolExecutor(max_workers=6) as ex:
        fut_over = ex.submit(collect_overnight_board)
        fut_sent = ex.submit(collect_sentiment_and_adr, existing)
        fut_lock = ex.submit(collect_lockup_schedule)
        fut_ipo = ex.submit(collect_ipo_subscription)
        fut_trade = ex.submit(collect_customs_trade)
        fut_mq = ex.submit(collect_macro_quant_pulse)

        overnight = fut_over.result()
        sentiment = fut_sent.result()
        lockup = fut_lock.result()
        ipo_sub = fut_ipo.result()
        customs = fut_trade.result()
        macro_quant = fut_mq.result()

    # [v136 P1-19] Restore missing kospiToday/kosdaqToday BEFORE valuation so tradingValueJo never zeroes out
    prev_sent = existing.get("sentiment_adr") or {}
    if not sentiment.get("kospiToday") and prev_sent.get("kospiToday"):
        sentiment["kospiToday"] = prev_sent["kospiToday"]
    if not sentiment.get("kosdaqToday") and prev_sent.get("kosdaqToday"):
        sentiment["kosdaqToday"] = prev_sent["kosdaqToday"]

    valuation = collect_market_valuation_and_funds(
        sentiment.get("kospiToday") or {},
        sentiment.get("kosdaqToday") or {},
    )

    # Safeguard: preserve previous non-empty data if an upstream endpoint temporarily fails ([v153 P1-20] independent guards)
    if len(overnight.get("items") or []) < 5 and len((existing.get("overnight_board") or {}).get("items") or []) >= 5:
        overnight = existing["overnight_board"]
    prev_lock = existing.get("lockup_schedule") if isinstance(existing.get("lockup_schedule"), dict) else {}
    if not lockup.get("items") and prev_lock.get("items"):
        fresh_up = lockup.get("upcomingEstimated")
        lockup = dict(prev_lock)
        if fresh_up:
            lockup["upcomingEstimated"] = fresh_up
            lockup["upcomingCount"] = len(fresh_up)
    elif not lockup.get("upcomingEstimated") and prev_lock.get("upcomingEstimated"):
        lockup["upcomingEstimated"] = prev_lock["upcomingEstimated"]
        lockup["upcomingCount"] = len(prev_lock["upcomingEstimated"])
    if not ipo_sub.get("items") and existing.get("ipo_subscription"):
        ipo_sub = existing["ipo_subscription"]
    def _merge_list_by_key(fresh_list, prev_list, key_name: str):
        fresh = [x for x in (fresh_list or []) if isinstance(x, dict)]
        prev = [x for x in (prev_list or []) if isinstance(x, dict)]
        if not prev:
            return fresh
        if not fresh:
            return prev
        fresh_map = {str(x.get(key_name) or ""): x for x in fresh if x.get(key_name) is not None}
        merged = []
        seen_k = set()
        for p_item in prev:
            k = str(p_item.get(key_name) or "")
            if k in fresh_map:
                merged.append(fresh_map[k])
                seen_k.add(k)
            elif k:
                merged.append(p_item)
                seen_k.add(k)
        for f_item in fresh:
            k = str(f_item.get(key_name) or "")
            if k not in seen_k:
                merged.append(f_item)
                seen_k.add(k)
        return merged

    if not customs.get("annual") and existing.get("customs_trade"):
        fresh_hs = customs.get("hsItems") or []
        prev_hs_base = (existing.get("customs_trade") or {}).get("hsItems") or []
        customs = dict(existing["customs_trade"])
        merged_hs = _merge_list_by_key(fresh_hs, prev_hs_base, "hs")
        if merged_hs:
            customs["hsItems"] = merged_hs
            customs["hsApiConfigured"] = True
    else:
        prev_hs = (existing.get("customs_trade") or {}).get("hsItems") or []
        merged_hs = _merge_list_by_key(customs.get("hsItems") or [], prev_hs, "hs")
        if merged_hs:
            customs["hsItems"] = merged_hs
            customs["hsApiConfigured"] = True

    # [v180 D-31] Per-key partial-timeout preservation across VIX(4), FRED(5), Kalshi(4)
    prev_mq = existing.get("macro_quant_pulse") or {}
    cur_vix = macro_quant.get("vixTerm") if isinstance(macro_quant.get("vixTerm"), dict) else {}
    prev_vix = prev_mq.get("vixTerm") if isinstance(prev_mq.get("vixTerm"), dict) else {}
    if not cur_vix.get("points") and prev_vix.get("points"):
        macro_quant["vixTerm"] = prev_vix
    elif prev_vix.get("points") and len(cur_vix.get("points") or []) < len(prev_vix.get("points") or []):
        merged_pts = _merge_list_by_key(cur_vix.get("points"), prev_vix.get("points"), "symbol")
        cur_vix["points"] = merged_pts
        # [v237 R17] Recompute VIX top-level summary metadata from merged points on partial timeout
        _vmap = {p.get("symbol"): p for p in merged_pts if isinstance(p, dict) and p.get("symbol")}
        _v1 = (_vmap.get("VIX") or {}).get("value")
        _v3 = (_vmap.get("VIX3M") or {}).get("value")
        if _v1 and _v3 and _v3 > 0:
            _ratio = round(_v1 / _v3, 3)
            cur_vix["ratio"] = _ratio
            if not cur_vix.get("asOf"):
                cur_vix["asOf"] = (_vmap.get("VIX") or {}).get("date") or prev_vix.get("asOf") or ""
            if _ratio > 1.02:
                cur_vix["structure"] = "백워데이션 (단기 패닉 경보)"
                cur_vix["tone"] = "risk"
                cur_vix["note"] = f"VIX/VIX3M 비율 {_ratio:.2f} (>1.02) — 단기 공포가 3개월 기대 변동성을 상회하는 역전 국면입니다."
            elif _ratio >= 0.96:
                cur_vix["structure"] = "플랫 (변동성 경계)"
                cur_vix["tone"] = "warn"
                cur_vix["note"] = f"VIX/VIX3M 비율 {_ratio:.2f} — 변동성 곡선이 평탄화되어 단기 변동성 확대에 유의할 구간입니다."
            else:
                cur_vix["structure"] = "콘탱고 (정상 안정 구조)"
                cur_vix["tone"] = "ok"
                cur_vix["note"] = f"VIX/VIX3M 비율 {_ratio:.2f} (<0.96) — 정상 우상향 콘탱고 구조로 시장 변동성 심리가 안정적입니다."
        if cur_vix.get("vvix") is None and prev_vix.get("vvix") is not None:
            cur_vix["vvix"] = prev_vix.get("vvix")
        if not cur_vix.get("vvixObj") and prev_vix.get("vvixObj"):
            cur_vix["vvixObj"] = prev_vix.get("vvixObj")
        macro_quant["vixTerm"] = cur_vix

    cur_fred = macro_quant.get("fredRegime") if isinstance(macro_quant.get("fredRegime"), dict) else {}
    prev_fred = prev_mq.get("fredRegime") if isinstance(prev_mq.get("fredRegime"), dict) else {}
    if not cur_fred.get("items") and prev_fred.get("items"):
        macro_quant["fredRegime"] = prev_fred
    elif prev_fred.get("items") and len(cur_fred.get("items") or []) < len(prev_fred.get("items") or []):
        merged_fred = _merge_list_by_key(cur_fred.get("items"), prev_fred.get("items"), "id")
        cur_fred["items"] = merged_fred
        # [v237 R17] Recompute FRED overall/tone from merged items on partial timeout
        _rc = sum(1 for x in merged_fred if isinstance(x, dict) and x.get("tone") == "risk")
        _wc = sum(1 for x in merged_fred if isinstance(x, dict) and x.get("tone") == "warn")
        if _rc >= 2:
            cur_fred["overall"], cur_fred["tone"] = "방어 · 리스크 경계", "risk"
        elif _rc == 1 or _wc >= 2:
            cur_fred["overall"], cur_fred["tone"] = "혼조 · 선별 대응", "warn"
        else:
            cur_fred["overall"], cur_fred["tone"] = "거시 안정 · 확장 국면", "ok"
        macro_quant["fredRegime"] = cur_fred

    cur_pred = macro_quant.get("predictionOdds") if isinstance(macro_quant.get("predictionOdds"), dict) else {}
    prev_pred = prev_mq.get("predictionOdds") if isinstance(prev_mq.get("predictionOdds"), dict) else {}
    if not cur_pred.get("cards") and prev_pred.get("cards"):
        macro_quant["predictionOdds"] = prev_pred
    elif prev_pred.get("cards") and len(cur_pred.get("cards") or []) < len(prev_pred.get("cards") or []):
        cur_pred["cards"] = _merge_list_by_key(cur_pred.get("cards"), prev_pred.get("cards"), "series")
        macro_quant["predictionOdds"] = cur_pred
    prev_val = existing.get("market_valuation") or {}
    if not valuation.get("fundFlows60d") and prev_val.get("fundFlows60d"):
        valuation["fundFlows60d"] = prev_val["fundFlows60d"]
    if not (valuation.get("kospi") or {}).get("series") and (prev_val.get("kospi") or {}).get("series"):
        valuation["kospi"] = prev_val["kospi"]
    if not (valuation.get("kosdaq") or {}).get("series") and (prev_val.get("kosdaq") or {}).get("series"):
        valuation["kosdaq"] = prev_val["kosdaq"]

    payload = {
        "updated_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S KST"),
        "overnight_board": overnight,
        "sentiment_adr": sentiment,
        "lockup_schedule": lockup,
        "ipo_subscription": ipo_sub,
        "market_valuation": valuation,
        "customs_trade": customs,
        "macro_quant_pulse": macro_quant,
    }

    for target in SYNC_PATHS:
        _atomic_write_json(target, payload)
        print(f"  -> Synced {target} ({target.stat().st_size:,} bytes)")

    print(
        f"[MarketNote] DONE | overnight={len(overnight.get('items', []))} | "
        f"KR_FG={sentiment['krFearGreed']['score']} | US_FG={sentiment['usFearGreed']['score']} | "
        f"KOSPI_ADR={sentiment['kospiAdrNow']} | KOSDAQ_ADR={sentiment['kosdaqAdrNow']} | "
        f"lockup={lockup['count']} | ipo_sub={ipo_sub['count']} | "
        f"customs_annual={len(customs.get('annual', []))} | customs_hs={len(customs.get('hsItems', []))}"
    )


if __name__ == "__main__":
    main()
