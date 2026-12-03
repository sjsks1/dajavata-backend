"""
Dajavata Global Market Indices & KR Top-600 Snapshot Updater
- Fetches all 28 global indices (KOSPI/KOSDAQ from Naver basic+integration+intraday + Yahoo Finance v8 query1/query2)
- Fetches top 600 KOSPI/KOSDAQ stocks live quotes from Naver marketValue API
- Saves `market_indices_cache.json` atomically to all 3 synced data directories:
  data/, dajavata_backend/data/, dajavata/dist/data/
"""
import os
import json
import datetime
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
import requests

KST = datetime.timezone(datetime.timedelta(hours=9))

GLOBAL_INDEX_YAHOO_SYMBOLS = {
    "KOSPI": "^KS11",
    "KOSDAQ": "^KQ11",
    "NASDAQ": "^IXIC",
    "SP500": "^GSPC",
    "SOX": "^SOX",
    "DOW": "^DJI",
    "RUT": "^RUT",
    "N225": "^N225",
    "TWII": "^TWII",
    "STOXX50": "^STOXX50E",
    "DAX": "^GDAXI",
    "FTSE100": "^FTSE",
    "CAC40": "^FCHI",
    "FTSEMIB": "FTSEMIB.MI",
    "AEX": "^AEX",
    "BEL20": "^BFX",
    "IBEX35": "^IBEX",
    "PSI20": "PSI20.LS",
    "ISEQ": "^ISEQ",
    "OMXC": "^OMXC25",
    "OMXS": "^OMX",
    "OMXH": "^OMXH25",
    "ATG": "GD.AT",
    "BUX": "^BUX.BD",
    "USDKRW": "KRW=X",
    "US10Y": "^TNX",
    "GOLD": "GC=F",
    "WTI": "CL=F",
}

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Referer": "https://m.stock.naver.com/",
}


def _pnum(v, default=0.0):
    if v is None:
        return default
    try:
        return float(str(v).replace(",", "").replace("%", "").replace("+", "").strip())
    except Exception:
        return default


def fetch_yahoo_index(item_pair):
    k, sym = item_pair
    enc = urllib.parse.quote(sym)
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/{enc}?interval=15m&range=1d"
        try:
            r = requests.get(url, headers={"User-Agent": HEADERS["User-Agent"]}, timeout=4)
            if r.status_code != 200:
                continue
            res = (r.json().get("chart") or {}).get("result")
            if not res:
                continue
            m = res[0].get("meta") or {}
            q = ((res[0].get("indicators") or {}).get("quote") or [{}])[0]
            closes = [round(float(x), 2) for x in (q.get("close") or []) if x is not None]
            highs = [float(x) for x in (q.get("high") or []) if x is not None]
            lows = [float(x) for x in (q.get("low") or []) if x is not None]
            price = float(m.get("regularMarketPrice") or (closes[-1] if closes else 0))
            if price <= 0:
                continue
            prev = float(m.get("chartPreviousClose") or m.get("previousClose") or (closes[0] if closes else price))
            chg = round(price - prev, 2)
            chg_pct = round((chg / prev) * 100, 2) if prev else 0.0
            day_high = float(m.get("regularMarketDayHigh") or (max(highs) if highs else price))
            day_low = float(m.get("regularMarketDayLow") or (min(lows) if lows else price))
            h52 = float(m.get("fiftyTwoWeekHigh") or max(price, day_high))
            l52 = float(m.get("fiftyTwoWeekLow") or min(price, day_low))
            if len(closes) > 12:
                step = max(1, len(closes) // 12)
                series = closes[::step][:11] + [round(price, 2)]
            elif len(closes) >= 2:
                series = closes
            else:
                series = [round(prev, 2), round(price, 2)]
            return k, {
                "price": round(price, 2),
                "prev": round(prev, 2),
                "chg": chg,
                "chgPct": chg_pct,
                "high": round(day_high, 2),
                "low": round(day_low, 2),
                "high52": round(h52, 2),
                "low52": round(l52, 2),
                "series": series,
            }
        except Exception:
            continue
    return k, None


def overlay_naver_kr_index(idx_code, existing=None):
    cur_obj = dict(existing or {})
    try:
        ri = requests.get(f"https://m.stock.naver.com/api/index/{idx_code}/basic", headers=HEADERS, timeout=4)
        if ri.status_code == 200:
            d = ri.json()
            price = _pnum(d.get("closePrice"))
            chg = _pnum(d.get("compareToPreviousClosePrice"))
            pct = _pnum(d.get("fluctuationsRatio"))
            cdir = str((d.get("compareToPreviousPrice") or {}).get("code") or "")
            if cdir in ("4", "5"):
                chg = -abs(chg)
                pct = -abs(pct)
            if price > 0:
                cur_obj.update({
                    "price": round(price, 2),
                    "prev": round(price - chg, 2),
                    "chg": round(chg, 2),
                    "chgPct": round(pct, 2),
                    "marketStatus": d.get("marketStatus") or "",
                })
    except Exception:
        pass

    try:
        rint = requests.get(f"https://m.stock.naver.com/api/index/{idx_code}/integration", headers=HEADERS, timeout=4)
        if rint.status_code == 200:
            infos = rint.json().get("totalInfos") or []
            info_map = {it.get("code"): it.get("value") for it in infos if isinstance(it, dict)}
            if info_map.get("lastClosePrice"):
                cur_obj["prev"] = round(_pnum(info_map["lastClosePrice"]), 2)
            if info_map.get("highPrice"):
                cur_obj["high"] = round(_pnum(info_map["highPrice"]), 2)
            if info_map.get("lowPrice"):
                cur_obj["low"] = round(_pnum(info_map["lowPrice"]), 2)
            if info_map.get("highPriceOf52Weeks"):
                cur_obj["high52"] = round(_pnum(info_map["highPriceOf52Weeks"]), 2)
            if info_map.get("lowPriceOf52Weeks"):
                cur_obj["low52"] = round(_pnum(info_map["lowPriceOf52Weeks"]), 2)
    except Exception:
        pass

    if not cur_obj.get("series") or len(cur_obj.get("series", [])) < 2:
        try:
            rc = requests.get(
                f"https://api.stock.naver.com/chart/domestic/index/{idx_code}?periodType=day",
                headers=HEADERS,
                timeout=4,
            )
            if rc.status_code == 200:
                pts = rc.json().get("priceInfos") or []
                vals = [round(_pnum(p.get("currentPrice") or p.get("closePrice")), 2) for p in pts if p.get("currentPrice") or p.get("closePrice")]
                if len(vals) > 12:
                    step = max(1, len(vals) // 12)
                    cur_obj["series"] = vals[::step][:11] + [vals[-1]]
                elif len(vals) >= 2:
                    cur_obj["series"] = vals
        except Exception:
            pass

    return cur_obj if cur_obj.get("price", 0) > 0 else None


def fetch_kr_mkt_page(pair):
    mkt, page = pair
    page_out = {}
    try:
        rs = requests.get(
            f"https://m.stock.naver.com/api/stocks/marketValue/{mkt}?page={page}&pageSize=100",
            headers=HEADERS,
            timeout=5,
        )
        if rs.status_code == 200:
            for it in rs.json().get("stocks", []):
                code = it.get("itemCode")
                if not code:
                    continue
                px = _pnum(it.get("closePrice"))
                pct = _pnum(it.get("fluctuationsRatio"))
                cdir = str((it.get("compareToPreviousPrice") or {}).get("code") or "")
                if cdir in ("4", "5") and pct > 0:
                    pct = -pct
                mc_eok = _pnum(it.get("marketValue"))
                if px > 0:
                    page_out[code] = {
                        "price": px,
                        "chg": round(pct, 2),
                        "marcap_eok": mc_eok,
                    }
    except Exception:
        pass
    return page_out


def collect_market_snapshot():
    indices_out = {}
    stocks_out = {}

    with ThreadPoolExecutor(max_workers=14) as ex:
        for k, val in ex.map(fetch_yahoo_index, GLOBAL_INDEX_YAHOO_SYMBOLS.items()):
            if val:
                indices_out[k] = val

    for idx_code in ("KOSPI", "KOSDAQ"):
        merged = overlay_naver_kr_index(idx_code, indices_out.get(idx_code))
        if merged:
            indices_out[idx_code] = merged

    mkt_tasks = [(m, p) for m in ("KOSPI", "KOSDAQ") for p in (1, 2, 3)]
    with ThreadPoolExecutor(max_workers=6) as ex_mkt:
        for chunk_map in ex_mkt.map(fetch_kr_mkt_page, mkt_tasks):
            stocks_out.update(chunk_map)

    return {
        "ok": True,
        "updated_at": datetime.datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S"),
        "indices": indices_out,
        "stocks": stocks_out,
    }


def save_snapshot(payload):
    if not payload or (len(payload.get("indices") or {}) < 5 and len(payload.get("stocks") or {}) < 20):
        print("[MarketIndices] Empty payload, skipping overwrite.")
        return False

    script_dir = os.path.dirname(os.path.abspath(__file__))
    base_dir = os.path.dirname(script_dir) if os.path.basename(script_dir) == "dajavata_backend" else script_dir
    target_dirs = [
        os.path.join(base_dir, "data"),
        os.path.join(base_dir, "dajavata_backend", "data"),
        os.path.join(base_dir, "dajavata", "dist", "data"),
    ]
    for t_dir in target_dirs:
        os.makedirs(t_dir, exist_ok=True)
        target_path = os.path.join(t_dir, "market_indices_cache.json")
        tmp_path = target_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp_path, target_path)
    print(
        f"[MarketIndices] Saved {len(payload['indices'])} indices & {len(payload['stocks'])} KR stocks "
        f"(updated_at={payload['updated_at']}) to 3 data dirs."
    )
    return True


if __name__ == "__main__":
    snap = collect_market_snapshot()
    save_snapshot(snap)
