"""
Shared Global Market Index Sparkline & Session-Normalization Engine (v229 UP-10).
Used by both `update_market_indices.py` (CI batch) and `main.py` (Render live API)
so batch snapshots and live endpoints stay 100% consistent with zero drift.

Fixes:
- P1-12a: Yahoo next-session rollover rebasing (e.g. TWII/N225/KRX/EU/US before next open)
          so historical completed session bars NEVER clamp to X=0 or append a bogus now_epoch tail.
- P1-12b: 24h futures (GOLD GC=F, WTI CL=F) 15m/5d intraday recovery (no 2-point diagonal line
          or flat high==low==price when 1d bars are empty).
- P3-9:   IEEE -0.0 normalization on chg / chgPct.
"""
import datetime
import urllib.parse

KST = datetime.timezone(datetime.timedelta(hours=9))


def _norm_zero(v: float) -> float:
    return 0.0 if v == 0 else v


def _downsample_pairs(pts_pair, max_pts: int = 16):
    if len(pts_pair) <= max_pts:
        return list(pts_pair)
    idxs = [round(i * (len(pts_pair) - 1) / (max_pts - 1)) for i in range(max_pts)]
    seen = []
    for ix in idxs:
        if not seen or ix != seen[-1]:
            seen.append(ix)
    return [pts_pair[ix] for ix in seen]


def fetch_yahoo_index_canonical(
    item_pair,
    http_get,
    user_agent: str,
    timeout: float = 3.8,
    now_epoch: int | None = None,
):
    """Fetch a single Yahoo Finance global index with Plan A real session bounds & timestamps."""
    k, sym = item_pair
    enc = urllib.parse.quote(sym)
    now_ep = int(now_epoch if now_epoch is not None else datetime.datetime.now(datetime.timezone.utc).timestamp())
    req_hdrs = {"User-Agent": user_agent}

    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/{enc}?interval=15m&range=1d"
        try:
            r = http_get(url, headers=req_hdrs, timeout=timeout)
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
            highs = [float(x) for x in (q.get("high") or []) if x is not None and float(x) > 0]
            lows = [float(x) for x in (q.get("low") or []) if x is not None and float(x) > 0]
            price = float(m.get("regularMarketPrice") or (closes[-1] if closes else 0))
            if price <= 0:
                continue

            prev = float(m.get("chartPreviousClose") or m.get("previousClose") or (closes[0] if closes else price))
            # Weekend/holiday 5d daily-close fallback so futures/yields never overwrite with 0.00%
            if prev > 0 and abs(price - prev) < 1e-6 and ("=F" in sym or sym in ("^TNX", "^VIX", "DX-Y.NYB")):
                try:
                    r5 = http_get(f"https://{host}/v8/finance/chart/{enc}?interval=1d&range=5d", headers=req_hdrs, timeout=min(timeout, 3.2))
                    if r5.status_code == 200:
                        res5 = (r5.json().get("chart") or {}).get("result") or []
                        if res5:
                            dc = [
                                float(x)
                                for x in ((((res5[0].get("indicators") or {}).get("quote") or [{}])[0].get("close")) or [])
                                if x is not None and float(x) > 0
                            ]
                            for c_prev in reversed(dc[:-1]):
                                if abs(price - c_prev) > 1e-6:
                                    prev = c_prev
                                    break
                except Exception:
                    pass

            chg = _norm_zero(round(price - prev, 2))
            chg_pct = _norm_zero(round((chg / prev) * 100, 2) if prev else 0.0)
            day_high = float(m.get("regularMarketDayHigh") or (max(highs) if highs else price))
            day_low = float(m.get("regularMarketDayLow") or (min(lows) if lows else price))
            # [v232 P2-17] Expand flat futures/rollover high==low using real intraday quotes even when >=2 bars exist
            if abs(day_high - day_low) < 1e-6 and (highs or lows):
                if highs:
                    day_high = max(day_high, max(highs))
                if lows:
                    day_low = min(day_low, min(lows))
            h52 = float(m.get("fiftyTwoWeekHigh") or max(price, day_high))
            l52 = float(m.get("fiftyTwoWeekLow") or min(price, day_low))

            # Extract regular trading period bounds
            reg_p = (m.get("currentTradingPeriod") or {}).get("regular") or {}
            sess_start = int(reg_p.get("start") or 0)
            sess_end = int(reg_p.get("end") or 0)
            # Yahoo legacy metadata reports KRX close as 15:00 (21600s); normalize to official 15:30 KST (23400s)
            if k in ("KOSPI", "KOSDAQ") and sess_start > 0 and (sess_end - sess_start) == 21600:
                sess_end = sess_start + 23400
            rmt = int(m.get("regularMarketTime") or 0)

            # Early-session (<6 15m bars): fetch 1m real intraday bars
            if len(pts_pair) < 6:
                try:
                    r1m = http_get(f"https://{host}/v8/finance/chart/{enc}?interval=1m&range=1d", headers=req_hdrs, timeout=min(timeout, 3.2))
                    if r1m.status_code == 200:
                        res1m = (r1m.json().get("chart") or {}).get("result") or []
                        if res1m:
                            t1m = res1m[0].get("timestamp") or []
                            q1m = ((res1m[0].get("indicators") or {}).get("quote") or [{}])[0]
                            c1m = q1m.get("close") or []
                            p1m = [(int(t), round(float(c), 2)) for t, c in zip(t1m, c1m) if t is not None and c is not None]
                            if len(p1m) > len(pts_pair):
                                pts_pair = p1m
                except Exception:
                    pass

            # [v229 P1-12a] Rebase session bounds if Yahoo already rolled currentTradingPeriod forward to next open
            if sess_start > 0 and sess_end > sess_start and pts_pair:
                in_sess = [p for p in pts_pair if sess_start - 300 <= p[0] <= sess_end + 300]
                if in_sess:
                    pts_pair = in_sess
                elif pts_pair[-1][0] < sess_start - 300:
                    dur = sess_end - sess_start
                    day_shift = round((sess_start - pts_pair[0][0]) / 86400.0) * 86400
                    if day_shift >= 86400:
                        cand_s0 = sess_start - int(day_shift)
                        cand_s1 = sess_end - int(day_shift)
                        if (
                            cand_s0 - 600 <= pts_pair[0][0] <= cand_s1 + 600
                            and cand_s0 - 600 <= pts_pair[-1][0] <= cand_s1 + 600
                        ):
                            sess_start, sess_end = cand_s0, cand_s1
                        else:
                            sess_start = pts_pair[0][0]
                            sess_end = max(pts_pair[-1][0], sess_start + dur)
                    else:
                        sess_start = pts_pair[0][0]
                        sess_end = max(pts_pair[-1][0], sess_start + dur)
                elif pts_pair[0][0] > sess_end + 300:
                    # [v232 P2-17] Symmetric forward rebase when Yahoo lags currentTradingPeriod on prior session
                    dur = sess_end - sess_start
                    day_shift = round((pts_pair[0][0] - sess_start) / 86400.0) * 86400
                    if day_shift >= 86400:
                        cand_s0 = sess_start + int(day_shift)
                        cand_s1 = sess_end + int(day_shift)
                        if (
                            cand_s0 - 600 <= pts_pair[0][0] <= cand_s1 + 600
                            and cand_s0 - 600 <= pts_pair[-1][0] <= cand_s1 + 600
                        ):
                            sess_start, sess_end = cand_s0, cand_s1
                        else:
                            sess_start = pts_pair[0][0]
                            sess_end = max(pts_pair[-1][0], sess_start + dur)
                    else:
                        sess_start = pts_pair[0][0]
                        sess_end = max(pts_pair[-1][0], sess_start + dur)

            # [v229 P1-12b] 5d intraday recovery for closed/missing sessions AND 24h futures (=F) or >30m-elapsed empty 1d
            in_live_sess = (sess_start > 0 and sess_end > sess_start and sess_start <= now_ep < sess_end)
            need_5d = len(pts_pair) < 2 and (
                (not in_live_sess)
                or ("=F" in sym)
                or (sess_start > 0 and (now_ep - sess_start) > 1800)
            )
            if need_5d:
                try:
                    r5m = http_get(f"https://{host}/v8/finance/chart/{enc}?interval=15m&range=5d", headers=req_hdrs, timeout=min(timeout, 3.2))
                    if r5m.status_code == 200:
                        res5m = (r5m.json().get("chart") or {}).get("result") or []
                        if res5m:
                            t5m = res5m[0].get("timestamp") or []
                            q5m = ((res5m[0].get("indicators") or {}).get("quote") or [{}])[0]
                            c5m = q5m.get("close") or []
                            h5m = q5m.get("high") or []
                            l5m = q5m.get("low") or []
                            p5m = [(int(t), round(float(c), 2)) for t, c in zip(t5m, c5m) if t is not None and c is not None]
                            if len(p5m) >= 2:
                                cur_5m = [p for p in p5m if sess_start > 0 and sess_start - 300 <= p[0] <= sess_end + 300]
                                if len(cur_5m) >= 2:
                                    pts_pair = cur_5m
                                    # Repair flat high==low==price on futures using real current-session 15m highs/lows
                                    if abs(day_high - day_low) < 1e-6:
                                        cur_hs = [float(h) for t, h in zip(t5m, h5m) if t is not None and h is not None and float(h) > 0 and sess_start - 300 <= int(t) <= sess_end + 300]
                                        cur_ls = [float(l) for t, l in zip(t5m, l5m) if t is not None and l is not None and float(l) > 0 and sess_start - 300 <= int(t) <= sess_end + 300]
                                        if cur_hs:
                                            day_high = max(day_high, max(cur_hs))
                                        if cur_ls:
                                            day_low = min(day_low, min(cur_ls))
                                elif len(p5m) >= 4:
                                    pts_pair = p5m[-16:]
                                    sess_start, sess_end = pts_pair[0][0], pts_pair[-1][0]
                                    in_live_sess = False
                except Exception:
                    pass

            # Yahoo returns 0 intraday bars for CME/NYMEX futures (GC=F, CL=F); fall back to 1mo daily bars
            if len(pts_pair) < 2 and "=F" in sym:
                try:
                    r1mo = http_get(f"https://{host}/v8/finance/chart/{enc}?interval=1d&range=1mo", headers=req_hdrs, timeout=min(timeout, 3.2))
                    if r1mo.status_code == 200:
                        res1mo = (r1mo.json().get("chart") or {}).get("result") or []
                        if res1mo:
                            t1mo = res1mo[0].get("timestamp") or []
                            q1mo = ((res1mo[0].get("indicators") or {}).get("quote") or [{}])[0]
                            c1mo = q1mo.get("close") or []
                            h1mo = q1mo.get("high") or []
                            l1mo = q1mo.get("low") or []
                            p1mo = [(int(t), round(float(c), 2)) for t, c in zip(t1mo, c1mo) if t is not None and c is not None and float(c) > 0]
                            if len(p1mo) >= 4:
                                pts_pair = p1mo[-16:]
                                sess_start, sess_end = pts_pair[0][0], pts_pair[-1][0]
                                if abs(day_high - day_low) < 1e-6:
                                    valid_h = [float(x) for x in h1mo[-2:] if x is not None and float(x) > 0]
                                    valid_l = [float(x) for x in l1mo[-2:] if x is not None and float(x) > 0]
                                    if valid_h:
                                        day_high = max(day_high, valid_h[-1])
                                    if valid_l:
                                        day_low = min(day_low, valid_l[-1])
                except Exception:
                    pass

            # Clamp high/low consistency
            if day_high > 0 and day_low > 0 and day_low > day_high:
                day_high, day_low = day_low, day_high
            if day_high > 0 and price > day_high:
                day_high = price
            if day_low > 0 and price < day_low:
                day_low = price

            # Anchor terminal live/close point accurately
            if sess_start > 0 and sess_end > sess_start:
                if now_ep >= sess_end:
                    # Closed session: never append a future now_ep point; anchor cleanly to sess_end (or last bar)
                    last_ts = sess_end if k in ("KOSPI", "KOSDAQ") else (max(pts_pair[-1][0], min(rmt, sess_end)) if pts_pair and sess_start <= rmt <= sess_end else (pts_pair[-1][0] if pts_pair else sess_end))
                elif sess_start <= rmt <= sess_end:
                    last_ts = rmt
                elif pts_pair:
                    last_ts = min(sess_end, max(pts_pair[-1][0], min(now_ep, sess_end)))
                else:
                    last_ts = max(sess_start + 60, min(now_ep, sess_end))
            else:
                last_ts = rmt or (pts_pair[-1][0] if pts_pair else now_ep)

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
                pts_pair = [(now_ep - 60, round(prev, 2)), (now_ep, px_r)]

            pts_pair = _downsample_pairs(pts_pair, 16)
            out_obj = {
                "price": px_r,
                "prev": round(prev, 2),
                "chg": chg,
                "chgPct": chg_pct,
                "high": round(day_high, 2),
                "low": round(day_low, 2),
                "high52": round(max(h52, day_high), 2),
                "low52": round(min(l52, day_low), 2),
                "series": [p[1] for p in pts_pair],
                "seriesTs": [p[0] for p in pts_pair],
            }
            if sess_start > 0 and sess_end > sess_start:
                out_obj["sessionStart"] = sess_start
                out_obj["sessionEnd"] = sess_end
            return k, out_obj
        except Exception:
            continue
    return k, None
