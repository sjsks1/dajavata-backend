"""
Dajavata Global Market Indices & KR Top-600 Snapshot Updater
- Fetches all 28 global indices (KOSPI/KOSDAQ from Naver basic+integration+intraday + Yahoo Finance v8 query1/query2)
- Fetches top 600 KOSPI/KOSDAQ stocks live quotes from Naver marketValue API
- Saves `market_indices_cache.json` atomically to all 3 synced data directories:
  data/, dajavata_backend/data/, dajavata/dist/data/
"""
import os
import re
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
            ts_raw = res[0].get("timestamp") or []
            cl_raw = q.get("close") or []
            pts_pair = [
                (int(t), round(float(c), 2))
                for t, c in zip(ts_raw, cl_raw)
                if t is not None and c is not None
            ]
            closes = [p[1] for p in pts_pair]
            highs = [float(x) for x in (q.get("high") or []) if x is not None]
            lows = [float(x) for x in (q.get("low") or []) if x is not None]
            price = float(m.get("regularMarketPrice") or (closes[-1] if closes else 0))
            if price <= 0:
                continue
            prev = float(m.get("chartPreviousClose") or m.get("previousClose") or (closes[0] if closes else price))
            # [v165 P1-16] On weekends/holidays Yahoo sets previousClose == regularMarketPrice for futures/rates -> fetch 5d daily last-2-closes
            if prev > 0 and abs(price - prev) < 1e-6 and ("=F" in sym or sym in ("^TNX", "^VIX", "DX-Y.NYB")):
                try:
                    r5 = requests.get(f"https://{host}/v8/finance/chart/{enc}?interval=1d&range=5d", headers={"User-Agent": HEADERS["User-Agent"]}, timeout=4)
                    if r5.status_code == 200:
                        res5 = (r5.json().get("chart") or {}).get("result") or []
                        if res5:
                            dc = [float(x) for x in (((res5[0].get("indicators") or {}).get("quote") or [{}])[0].get("close") or []) if x is not None and float(x) > 0]
                            for c_prev in reversed(dc[:-1]):
                                if abs(price - c_prev) > 1e-6:
                                    prev = c_prev
                                    break
                except Exception:
                    pass
            chg = round(price - prev, 2)
            chg_pct = round((chg / prev) * 100, 2) if prev else 0.0
            day_high = float(m.get("regularMarketDayHigh") or (max(highs) if highs else price))
            day_low = float(m.get("regularMarketDayLow") or (min(lows) if lows else price))
            h52 = float(m.get("fiftyTwoWeekHigh") or max(price, day_high))
            l52 = float(m.get("fiftyTwoWeekLow") or min(price, day_low))

            # [v228 Plan A] Extract exact regular-session bounds & bar timestamps for honest proportional X-axis rendering
            reg_p = (m.get("currentTradingPeriod") or {}).get("regular") or {}
            sess_start = int(reg_p.get("start") or 0)
            sess_end = int(reg_p.get("end") or 0)
            # Yahoo legacy metadata reports KRX close as 15:00 (21600s); normalize to official 15:30 KST (23400s)
            if k in ("KOSPI", "KOSDAQ") and sess_start > 0 and (sess_end - sess_start) == 21600:
                sess_end = sess_start + 23400
            now_epoch = int(datetime.datetime.now(datetime.timezone.utc).timestamp())
            rmt = int(m.get("regularMarketTime") or 0)

            # Early-session (<6 15m bars): fetch 1m real intraday bars so even minute 2 after open renders true curve
            if len(pts_pair) < 6:
                try:
                    r1m = requests.get(f"https://{host}/v8/finance/chart/{enc}?interval=1m&range=1d", headers={"User-Agent": HEADERS["User-Agent"]}, timeout=4)
                    if r1m.status_code == 200:
                        res1m = (r1m.json().get("chart") or {}).get("result") or []
                        if res1m:
                            t1m = res1m[0].get("timestamp") or []
                            c1m = (((res1m[0].get("indicators") or {}).get("quote") or [{}])[0].get("close")) or []
                            p1m = [(int(t), round(float(c), 2)) for t, c in zip(t1m, c1m) if t is not None and c is not None]
                            if len(p1m) > len(pts_pair):
                                pts_pair = p1m
                except Exception:
                    pass

            # Keep points inside the active regular session when bounds are valid
            if sess_start > 0 and sess_end > sess_start:
                in_sess = [p for p in pts_pair if sess_start - 300 <= p[0] <= sess_end + 300]
                if in_sess:
                    pts_pair = in_sess

            # Non-live fallback only when session is closed/missing and still <2 bars
            in_live_sess = (sess_start > 0 and sess_end > sess_start and sess_start <= now_epoch < sess_end)
            if len(pts_pair) < 2 and not in_live_sess:
                try:
                    r5m = requests.get(f"https://{host}/v8/finance/chart/{enc}?interval=15m&range=5d", headers={"User-Agent": HEADERS["User-Agent"]}, timeout=4)
                    if r5m.status_code == 200:
                        res5m = (r5m.json().get("chart") or {}).get("result") or []
                        if res5m:
                            t5m = res5m[0].get("timestamp") or []
                            c5m = (((res5m[0].get("indicators") or {}).get("quote") or [{}])[0].get("close")) or []
                            p5m = [(int(t), round(float(c), 2)) for t, c in zip(t5m, c5m) if t is not None and c is not None]
                            if len(p5m) >= 4:
                                pts_pair = p5m[-12:]
                                sess_start, sess_end = pts_pair[0][0], pts_pair[-1][0]
                except Exception:
                    pass

            # Anchor terminal live/close point accurately
            if sess_start > 0 and sess_end > sess_start:
                if k in ("KOSPI", "KOSDAQ") and now_epoch >= sess_end:
                    last_ts = sess_end
                elif sess_start <= rmt <= sess_end:
                    last_ts = rmt
                elif pts_pair:
                    last_ts = min(sess_end, max(pts_pair[-1][0], min(now_epoch, sess_end)))
                else:
                    last_ts = max(sess_start + 60, min(now_epoch, sess_end))
            else:
                last_ts = rmt or (pts_pair[-1][0] if pts_pair else now_epoch)

            px_r = round(price, 2)
            if pts_pair:
                if abs(last_ts - pts_pair[-1][0]) <= 60:
                    pts_pair[-1] = (max(pts_pair[-1][0], last_ts), px_r)
                elif last_ts > pts_pair[-1][0]:
                    pts_pair.append((last_ts, px_r))
                else:
                    pts_pair[-1] = (pts_pair[-1][0], px_r)
            elif sess_start > 0 and sess_end > sess_start:
                pts_pair = [(sess_start, round(prev, 2)), (max(sess_start + 60, min(last_ts, sess_end)), px_r)]
            else:
                pts_pair = [(now_epoch - 60, round(prev, 2)), (now_epoch, px_r)]

            # Downsample evenly to at most 16 points, preserving first and terminal point
            if len(pts_pair) > 16:
                idxs = [round(i * (len(pts_pair) - 1) / 15) for i in range(16)]
                seen_i = []
                for ix in idxs:
                    if not seen_i or ix != seen_i[-1]:
                        seen_i.append(ix)
                pts_pair = [pts_pair[ix] for ix in seen_i]

            series = [p[1] for p in pts_pair]
            series_ts = [p[0] for p in pts_pair]
            out_obj = {
                "price": px_r,
                "prev": round(prev, 2),
                "chg": chg,
                "chgPct": chg_pct,
                "high": round(day_high, 2),
                "low": round(day_low, 2),
                "high52": round(h52, 2),
                "low52": round(l52, 2),
                "series": series,
                "seriesTs": series_ts,
            }
            if sess_start > 0 and sess_end > sess_start:
                out_obj["sessionStart"] = sess_start
                out_obj["sessionEnd"] = sess_end
            return k, out_obj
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
                pairs = []
                for p in pts:
                    val = _pnum(p.get("currentPrice") or p.get("closePrice"))
                    ldt = str(p.get("localDateTime") or "").strip()
                    if val <= 0 or len(ldt) < 12:
                        continue
                    try:
                        dt = datetime.datetime.strptime(ldt[:14].ljust(14, "0"), "%Y%m%d%H%M%S").replace(tzinfo=KST)
                        pairs.append((int(dt.timestamp()), round(val, 2)))
                    except Exception:
                        continue
                if len(pairs) >= 2:
                    dt_day = datetime.datetime.fromtimestamp(pairs[0][0], KST)
                    s0 = int(dt_day.replace(hour=9, minute=0, second=0, microsecond=0).timestamp())
                    s1 = int(dt_day.replace(hour=15, minute=30, second=0, microsecond=0).timestamp())
                    if len(pairs) > 16:
                        idxs = [round(i * (len(pairs) - 1) / 15) for i in range(16)]
                        seen_i = []
                        for ix in idxs:
                            if not seen_i or ix != seen_i[-1]:
                                seen_i.append(ix)
                        pairs = [pairs[ix] for ix in seen_i]
                    cur_obj["series"] = [p[1] for p in pairs]
                    cur_obj["seriesTs"] = [p[0] for p in pairs]
                    cur_obj["sessionStart"] = s0
                    cur_obj["sessionEnd"] = s1
        except Exception:
            pass

    # [v228.1] Sync terminal sparkline tip & timestamp with fresher Naver KR realtime price
    if cur_obj.get("price", 0) > 0 and isinstance(cur_obj.get("series"), list) and len(cur_obj["series"]) >= 2:
        cur_obj["series"][-1] = round(float(cur_obj["price"]), 2)
        if isinstance(cur_obj.get("seriesTs"), list) and len(cur_obj["seriesTs"]) == len(cur_obj["series"]):
            s0 = int(cur_obj.get("sessionStart") or 0)
            s1 = int(cur_obj.get("sessionEnd") or 0)
            mstat = str(cur_obj.get("marketStatus") or "").upper()
            now_ep = int(datetime.datetime.now(datetime.timezone.utc).timestamp())
            if s0 > 0 and s1 > s0:
                if mstat == "CLOSE" or now_ep >= s1:
                    cur_obj["seriesTs"][-1] = s1
                elif mstat == "OPEN" and s0 <= now_ep < s1:
                    cur_obj["seriesTs"][-1] = min(s1, max(int(cur_obj["seriesTs"][-1]), now_ep))

    return cur_obj if cur_obj.get("price", 0) > 0 else None


def overlay_naver_usdkrw(existing=None):
    """Overlay official Hana Bank USD/KRW exchange rate so Main Home & PULSE match Korean official rate."""
    cur_obj = dict(existing or {})
    try:
        r = requests.get(
            "https://m.stock.naver.com/front-api/marketIndex/productDetail?category=exchange&reutersCode=FX_USDKRW",
            headers=HEADERS,
            timeout=4,
        )
        if r.status_code == 200:
            res = r.json().get("result") or {}
            price = _pnum(res.get("closePrice"))
            chg = _pnum(res.get("fluctuations"))
            pct = _pnum(res.get("fluctuationsRatio"))
            ft_code = str((res.get("fluctuationsType") or {}).get("code") or "")
            if ft_code in ("4", "5"):
                chg = -abs(chg)
                pct = -abs(pct)
            if price > 0:
                cur_obj.update({
                    "price": round(price, 2),
                    "prev": round(price - chg, 2),
                    "chg": round(chg, 2),
                    "chgPct": round(pct, 2),
                })
                if isinstance(cur_obj.get("series"), list) and cur_obj["series"]:
                    cur_obj["series"][-1] = round(price, 2)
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

    fx_merged = overlay_naver_usdkrw(indices_out.get("USDKRW"))
    if fx_merged:
        indices_out["USDKRW"] = fx_merged

    # 모든 28대 지수에 대해 low <= price <= high (및 52주 범위) 정합성 클램프 적용
    for idx_k, idx_v in indices_out.items():
        if not isinstance(idx_v, dict):
            continue
        px = float(idx_v.get("price") or 0)
        if px <= 0:
            continue
        raw_h = float(idx_v.get("high") or 0)
        raw_l = float(idx_v.get("low") or 0)
        clamped_h = max(raw_h, px) if raw_h > 0 else px
        clamped_l = min(raw_l, px) if raw_l > 0 else px
        if clamped_l > clamped_h:
            clamped_l, clamped_h = min(px, clamped_l), max(px, clamped_h)
        idx_v["high"] = round(clamped_h, 2)
        idx_v["low"] = round(clamped_l, 2)
        if idx_v.get("high52") is not None:
            h52 = float(idx_v.get("high52") or 0)
            idx_v["high52"] = round(max(h52, clamped_h), 2) if h52 > 0 else round(clamped_h, 2)
        if idx_v.get("low52") is not None:
            l52 = float(idx_v.get("low52") or 0)
            idx_v["low52"] = round(min(l52, clamped_l), 2) if l52 > 0 else round(clamped_l, 2)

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


def build_daily_briefing(payload, base_dir):
    """
    28대 글로벌 지수 + 시총 상위 600종목 + theme_cache.json을 종합해
    메인 홈 최상단 AI 데일리 시황 배너용 `daily_briefing.json` 자동 생성
    """
    idx = payload.get("indices") or {}
    stocks = payload.get("stocks") or {}
    kospi = idx.get("KOSPI") or {}
    kosdaq = idx.get("KOSDAQ") or {}
    nasdaq = idx.get("NASDAQ") or {}
    sp500 = idx.get("SP500") or {}
    usdkrw = idx.get("USDKRW") or {}

    def fmt_idx(name, d):
        if not d or not d.get("price"):
            return ""
        pct = float(d.get("chgPct") or 0)
        sign = "+" if pct >= 0 else ""
        return f"{name} {float(d['price']):,.2f} ({sign}{pct:.2f}%)"

    # 상승/하락 종목 비중 집계 (상위 600종목)
    up_cnt = sum(1 for v in stocks.values() if float(v.get("chg") or 0) > 0)
    dn_cnt = sum(1 for v in stocks.values() if float(v.get("chg") or 0) < 0)

    # 최신 네이버 공식 실시간 테마 API에서 당일 주도 테마 TOP 4 직접 조회 (0.3초 · 낡은 로컬 theme_cache.json 혼입 원천 차단)
    top_themes = []
    try:
        r_th = requests.get(
            "https://stock.naver.com/api/stockSecurity/rankings/v2/domestic/themes?sortType=changeRate&size=50&period=daily",
            headers=HEADERS,
            timeout=5,
        )
        if r_th.status_code == 200:
            items = (r_th.json() or {}).get("items") or []
            parsed_live = []
            for it in items:
                nm = str(it.get("name") or "").strip()
                if not nm:
                    continue
                try:
                    chg = float(it.get("changeRate") or 0)
                except Exception:
                    chg = 0.0
                parsed_live.append({"name": nm, "day1": round(chg, 2)})
            parsed_live.sort(key=lambda x: x["day1"], reverse=True)
            top_themes = parsed_live[:4]
    except Exception:
        pass

    # 실시간 네이버 테마 API 일시 장애 시에만 정적 theme_cache.json 폴백
    if not top_themes:
        for cand in (
            os.path.join(base_dir, "data", "theme_cache.json"),
            os.path.join(base_dir, "dajavata_backend", "data", "theme_cache.json"),
        ):
            if os.path.exists(cand) and os.path.getsize(cand) > 500:
                try:
                    with open(cand, "r", encoding="utf-8") as tf:
                        t_arr = json.load(tf)
                    if isinstance(t_arr, list):
                        def _d1(t):
                            v = t.get("day1Pos") if t.get("day1Pos") is not None else t.get("day1", 0)
                            try:
                                return float(str(v).replace("%", "").replace("+", "").replace(",", ""))
                            except Exception:
                                return 0.0
                        sorted_t = sorted(t_arr, key=_d1, reverse=True)
                        for t in sorted_t[:4]:
                            nm = t.get("name")
                            v1 = _d1(t)
                            if nm:
                                top_themes.append({"name": nm, "day1": round(v1, 2)})
                    break
                except Exception:
                    pass

    kp_pct = float(kospi.get("chgPct") or 0)
    kd_pct = float(kosdaq.get("chgPct") or 0)
    if kp_pct >= 1.5 and kd_pct >= 1.5:
        mood = "국내 양대 증시 동반 강세 · 위험자산 선호 확대"
    elif kp_pct >= 0 and kd_pct >= 0:
        mood = "코스피·코스닥 견조한 상승 흐름 유지"
    elif kp_pct < 0 and kd_pct < 0:
        mood = "국내 증시 동반 숨고르기 · 업종별 차별화 장세"
    else:
        mood = "코스피·코스닥 혼조세 · 주도 테마 중심 순환매"

    headline = f"{mood} ({fmt_idx('KOSPI', kospi)} · {fmt_idx('KOSDAQ', kosdaq)})"
    us_parts = [p for p in (fmt_idx("나스닥", nasdaq), fmt_idx("S&P500", sp500), fmt_idx("원/달러", usdkrw)) if p]
    theme_str = ", ".join([f"{t['name']}({t['day1']:+.2f}%)" for t in top_themes[:3]]) if top_themes else "주요 섹터 순환매 진행"
    kst_now = datetime.datetime.now(KST)
    kr_status = str(kospi.get("marketStatus") or "").strip().upper()
    is_closed_or_weekend = (kst_now.weekday() >= 5) or (kr_status in ("CLOSE", "CLOSED", "END", "AFTER_CLOSE", "AFTER_MARKET", "PRE_OPEN"))
    theme_lead_phrase = "직전 거래일 주도 테마는" if is_closed_or_weekend else "당일 주도 테마는"
    summary = (
        f"국내 시총 상위 600종목 중 상승 {up_cnt}종목 · 하락 {dn_cnt}종목 기록. "
        f"{theme_lead_phrase} {theme_str} 순으로 수급이 집중되고 있습니다."
        + (f" 글로벌 지표: {' / '.join(us_parts)}." if us_parts else "")
    )
    bullets = [f"🔥 {t['name']} {t['day1']:+.2f}%" for t in top_themes[:4]]
    now_str = payload.get("updated_at") or datetime.datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S")
    # [v160 P0-06] Use official KRX dealTrendInfo.bizdate so holidays (12/25, 12/31, 01/01) & weekends never emit fake briefing dates
    krx_biz_ymd = str(payload.get("krx_bizdate") or "").strip()
    if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", krx_biz_ymd):
        try:
            _r_bz = requests.get(
                "https://m.stock.naver.com/api/index/KOSPI/basic",
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=6,
            )
            if _r_bz.status_code == 200:
                _j_bz = _r_bz.json() or {}
                _raw_bz = str((_j_bz.get("dealTrendInfo") or {}).get("bizdate") or _j_bz.get("localTradedAt") or "").strip()
                if len(_raw_bz) >= 8 and _raw_bz[:8].isdigit():
                    krx_biz_ymd = f"{_raw_bz[:4]}-{_raw_bz[4:6]}-{_raw_bz[6:8]}"
                elif re.match(r"20\d{2}-\d{2}-\d{2}", _raw_bz[:10]):
                    krx_biz_ymd = _raw_bz[:10]
        except Exception:
            pass
    if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", krx_biz_ymd):
        payload["krx_bizdate"] = krx_biz_ymd
        brief_ymd = krx_biz_ymd
    else:
        # [v163 YR-02] Fallback holiday-aware step-back (covers 12/31, 01/01 & 2027 KRX holidays even when both Naver calls fail)
        krx_holidays = {
            "2026-12-25", "2026-12-31",
            "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09",
            "2027-03-01", "2027-05-05", "2027-05-13", "2027-06-06",
            "2027-08-15", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16",
            "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11", "2027-12-25", "2027-12-27", "2027-12-31",
        }
        brief_dt = datetime.datetime.now(KST)
        try:
            brief_dt = datetime.datetime.strptime(now_str[:10], "%Y-%m-%d").replace(tzinfo=KST)
        except Exception:
            pass
        for _ in range(10):
            if brief_dt.weekday() >= 5 or brief_dt.strftime("%Y-%m-%d") in krx_holidays:
                brief_dt -= datetime.timedelta(days=1)
            else:
                break
        brief_ymd = brief_dt.strftime("%Y-%m-%d")
    return {
        "available": True,
        "date": brief_ymd,
        "updated_at": now_str[11:16] + " KST",
        "headline": headline,
        "summary": summary,
        "bullets": bullets,
        "topThemes": top_themes[:4],
    }


def _sanitize_market_indices_payload(payload, prev_payload=None):
    """[추가 06] indices/stocks 독립 품질 가드: 섹션별 급감(-30%), 가격 이상치, 미래 날짜 차단."""
    if not isinstance(payload, dict):
        return None
    now_kst = datetime.datetime.now(KST)
    max_allowed_dt = (now_kst + datetime.timedelta(days=2)).strftime("%Y-%m-%d")
    upd = str(payload.get("updated_at") or "")
    if len(upd) >= 10 and upd[:10] > max_allowed_dt:
        payload["updated_at"] = now_kst.strftime("%Y-%m-%d %H:%M:%S")

    raw_indices = payload.get("indices") if isinstance(payload.get("indices"), dict) else {}
    clean_indices = {}
    for k, v in raw_indices.items():
        if not isinstance(v, dict):
            continue
        try:
            px = float(v.get("price") or 0)
        except Exception:
            px = 0.0
        hi = v.get("high")
        lo = v.get("low")
        if px <= 0:
            continue
        if hi is not None and lo is not None:
            try:
                if float(hi) < float(lo):
                    continue
            except Exception:
                pass
        clean_indices[str(k).strip().upper()] = v

    raw_stocks = payload.get("stocks") if isinstance(payload.get("stocks"), dict) else {}
    clean_stocks = {}
    for k, v in raw_stocks.items():
        if not isinstance(v, dict):
            continue
        try:
            px = float(v.get("price") or 0)
        except Exception:
            px = 0.0
        if px <= 0:
            continue
        clean_stocks[str(k).strip().upper()] = v

    prev_indices = (prev_payload.get("indices") if isinstance(prev_payload, dict) and isinstance(prev_payload.get("indices"), dict) else {})
    prev_stocks = (prev_payload.get("stocks") if isinstance(prev_payload, dict) and isinstance(prev_payload.get("stocks"), dict) else {})

    # 독립 섹션별 급감(-30%) 또는 최소 하한 미달 시 직전 정상 섹션 원자적 보존
    indices_fallback = False
    stocks_fallback = False
    if len(clean_indices) < 5 or (len(prev_indices) >= 10 and len(clean_indices) < int(len(prev_indices) * 0.7)):
        if prev_indices:
            print(f"[MarketIndices][QualityGuard] indices 급감({len(prev_indices)}->{len(clean_indices)}), 직전 정상 indices 보존")
            clean_indices = prev_indices
            indices_fallback = True
    elif prev_indices:
        # [v153 P2-13] Preserve individual core benchmarks if transiently missing while other indices succeeded
        for core_k in ("KOSPI", "KOSDAQ", "NASDAQ", "SP500", "USDKRW"):
            if core_k not in clean_indices and core_k in prev_indices:
                clean_indices[core_k] = prev_indices[core_k]
    if len(clean_stocks) < 20 or (len(prev_stocks) >= 100 and len(clean_stocks) < int(len(prev_stocks) * 0.7)):
        if prev_stocks:
            print(f"[MarketIndices][QualityGuard] stocks 급감({len(prev_stocks)}->{len(clean_stocks)}), 직전 정상 stocks 보존")
            clean_stocks = prev_stocks
            stocks_fallback = True

    if len(clean_indices) < 5 and len(clean_stocks) < 20:
        return None
    out = dict(payload)
    out["indices"] = clean_indices
    out["stocks"] = clean_stocks
    attempt_at = payload.get("updated_at")
    prev_updated_at = prev_payload.get("updated_at") if isinstance(prev_payload, dict) else None
    out["last_attempt_at"] = attempt_at
    if indices_fallback and stocks_fallback and prev_updated_at:
        # [v135 P1-14] 양쪽 수집이 모두 실패해 직전 데이터로 대체된 경우 이전 관측 시각 보존 & stale 명시
        out["updated_at"] = prev_updated_at
        out["ok"] = False
        out["stale"] = True
    elif indices_fallback or stocks_fallback:
        out["stale"] = False
        out["partial_stale"] = True
        out["indices_as_of"] = (prev_payload.get("indices_as_of") or prev_updated_at) if indices_fallback else attempt_at
        out["stocks_as_of"] = (prev_payload.get("stocks_as_of") or prev_updated_at) if stocks_fallback else attempt_at
    else:
        out["stale"] = False
        out["partial_stale"] = False
        out["indices_as_of"] = attempt_at
        out["stocks_as_of"] = attempt_at
    return out


def save_snapshot(payload):
    if not payload:
        print("[MarketIndices] Empty payload, skipping overwrite.")
        return False

    script_dir = os.path.dirname(os.path.abspath(__file__))
    base_dir = os.path.dirname(script_dir) if os.path.basename(script_dir) == "dajavata_backend" else script_dir
    target_dirs = [
        os.path.join(base_dir, "data"),
        os.path.join(base_dir, "dajavata_backend", "data"),
        os.path.join(base_dir, "dajavata", "dist", "data"),
    ]
    prev_payload = None
    for t_dir in target_dirs:
        p = os.path.join(t_dir, "market_indices_cache.json")
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    prev_payload = json.load(f)
                break
            except Exception:
                continue

    safe_payload = _sanitize_market_indices_payload(payload, prev_payload)
    if not safe_payload:
        print("[MarketIndices] Payload failed quality guard, skipping overwrite.")
        return False

    # [v221 Lossless Speed] Preserve compact macro_next_events & macro_snapshot written by update_quant_hub.py
    if isinstance(prev_payload, dict):
        for _mk in ("macro_next_events", "macro_snapshot"):
            if _mk not in safe_payload and prev_payload.get(_mk):
                safe_payload[_mk] = prev_payload[_mk]

    briefing_payload = None if safe_payload.get("stale") else build_daily_briefing(safe_payload, base_dir)
    for t_dir in target_dirs:
        os.makedirs(t_dir, exist_ok=True)
        write_pairs = [("market_indices_cache.json", safe_payload)]
        if briefing_payload is not None:
            write_pairs.append(("daily_briefing.json", briefing_payload))
        for fname, obj in write_pairs:
            target_path = os.path.join(t_dir, fname)
            tmp_path = target_path + ".tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
            os.replace(tmp_path, target_path)
    print(
        f"[MarketIndices] Saved {len(safe_payload['indices'])} indices, {len(safe_payload['stocks'])} KR stocks & daily_briefing.json "
        f"(updated_at={safe_payload['updated_at']}) to 3 data dirs."
    )
    return True


if __name__ == "__main__":
    snap = collect_market_snapshot()
    saved_ok = save_snapshot(snap)
    if not saved_ok:
        print("::warning::[MarketIndices][QualityGuard] Snapshot save skipped; existing cache preserved.")
