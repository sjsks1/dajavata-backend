"""
[v174 P0-01 / P1-03] Automated Crypto Arbitrage Desk Snapshot Updater
- Fetches Upbit, Bithumb, OKX (spot), Bybit, Gate.io, Bitget (perps + /contracts fundInterval 8h normalization)
- Zero-overwrite safeguard: preserves previous cache if live APIs return empty
- Syncs atomically to data/, dajavata_backend/data/, and dajavata/dist/data/
"""
import datetime
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests


def _get_json(session: requests.Session, url: str, timeout: float = 10.0):
    try:
        r = session.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=timeout)
        if r.status_code == 200:
            return r.json()
    except Exception:
        pass
    return None


def _post_json(session: requests.Session, url: str, body: dict, timeout: float = 10.0):
    try:
        r = session.post(url, json=body, headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/json"}, timeout=timeout)
        if r.status_code == 200:
            return r.json()
    except Exception:
        pass
    return None


def collect_crypto_desk_snapshot() -> dict:
    from http.cookiejar import DefaultCookiePolicy
    session = requests.Session()
    session.cookies.set_policy(DefaultCookiePolicy(allowed_domains=[]))

    def _get_bybit_or_bytick():
        d = _get_json(session, "https://api.bybit.com/v5/market/tickers?category=linear")
        if isinstance(d, dict) and ((d.get("result") or {}).get("list")):
            return d
        return _get_json(session, "https://api.bytick.com/v5/market/tickers?category=linear") or {}

    with ThreadPoolExecutor(max_workers=8) as pool:
        f_up_mkt = pool.submit(_get_json, session, "https://api.upbit.com/v1/market/all?isDetails=true")
        f_bithumb = pool.submit(_get_json, session, "https://api.bithumb.com/public/ticker/ALL_KRW")
        f_okx_spot = pool.submit(_get_json, session, "https://www.okx.com/api/v5/market/tickers?instType=SPOT")
        f_gate_fut = pool.submit(_get_json, session, "https://api.gateio.ws/api/v4/futures/usdt/contracts")
        f_bybit_fut = pool.submit(_get_bybit_or_bytick)
        f_bitget_fut = pool.submit(_get_json, session, "https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES")
        f_bitget_con = pool.submit(_get_json, session, "https://api.bitget.com/api/v2/mix/market/contracts?productType=USDT-FUTURES")
        f_hl_fut = pool.submit(_post_json, session, "https://api.hyperliquid.xyz/info", {"type": "metaAndAssetCtxs"})

        up_mkts_raw = f_up_mkt.result() or []
        bithumb_raw = f_bithumb.result() or {}
        okx_spot_raw = f_okx_spot.result() or {}
        gate_fut_raw = f_gate_fut.result() or []
        bybit_fut_raw = f_bybit_fut.result() or {}
        bitget_fut_raw = f_bitget_fut.result() or {}
        bitget_con_raw = f_bitget_con.result() or {}
        hl_fut_raw = f_hl_fut.result()

    bitget_iv_map = {}
    for c in (bitget_con_raw.get("data") if isinstance(bitget_con_raw, dict) else []) or []:
        if not isinstance(c, dict):
            continue
        sr = str(c.get("symbol") or "").upper()
        if sr.endswith("USDT"):
            try:
                iv = float(c.get("fundInterval") or 8)
                if 1.0 <= iv <= 24.0:
                    bitget_iv_map[sr[:-4]] = iv
            except Exception:
                pass

    caution_labels = {
        "PRICE_FLUCTUATIONS": "가격 급등락",
        "TRADING_VOLUME_SOARING": "거래량 급등",
        "DEPOSIT_AMOUNT_SOARING": "입금량 급등",
        "GLOBAL_PRICE_DIFFERENCES": "해외가격차이",
        "CONCENTRATION_OF_SMALL_ACCOUNTS": "소수계좌집중",
    }
    krw_meta = {}
    krw_codes = []
    for m in up_mkts_raw:
        if not isinstance(m, dict):
            continue
        code = str(m.get("market") or "")
        if not code.startswith("KRW-"):
            continue
        sym = code.split("-", 1)[1].upper()
        ev = m.get("market_event") if isinstance(m.get("market_event"), dict) else {}
        warn_flag = bool(ev.get("warning")) or str(m.get("market_warning") or "").upper() == "CAUTION"
        caut_obj = ev.get("caution") if isinstance(ev.get("caution"), dict) else {}
        caut_list = [caution_labels[k] for k, v in caut_obj.items() if v and k in caution_labels]
        if warn_flag:
            caut_list.insert(0, "투자유의")
        krw_meta[sym] = {
            "market": code,
            "name_ko": str(m.get("korean_name") or sym),
            "warning": warn_flag,
            "cautions": caut_list,
        }
        krw_codes.append(code)

    up_tickers = {}
    if krw_codes:
        chunks = [krw_codes[i:i + 95] for i in range(0, len(krw_codes), 95)]
        with ThreadPoolExecutor(max_workers=3) as pool:
            futs = [pool.submit(_get_json, session, "https://api.upbit.com/v1/ticker?markets=" + ",".join(ch)) for ch in chunks]
            for ft in futs:
                for tk in (ft.result() or []):
                    if isinstance(tk, dict) and str(tk.get("market") or "").startswith("KRW-"):
                        up_tickers[str(tk["market"]).split("-", 1)[1].upper()] = tk

    # [v178 B-14] Retry KRW-USDT single ticker if chunk failed; never substitute a hardcoded static rate
    usdt_krw = float((up_tickers.get("USDT") or {}).get("trade_price") or 0)
    if usdt_krw <= 0:
        u_retry = _get_json(session, "https://api.upbit.com/v1/ticker?markets=KRW-USDT", timeout=8)
        if isinstance(u_retry, list) and u_retry and isinstance(u_retry[0], dict):
            usdt_krw = float(u_retry[0].get("trade_price") or 0)

    bithumb_map = {}
    bt_data = bithumb_raw.get("data") if isinstance(bithumb_raw, dict) else {}
    if isinstance(bt_data, dict):
        for sym, info in bt_data.items():
            if sym == "date" or not isinstance(info, dict):
                continue
            try:
                p = float(info.get("closing_price") or 0)
                if p > 0:
                    bithumb_map[sym.upper()] = p
            except Exception:
                pass

    global_usdt = {}
    okx_spot_syms = set()
    for row in (okx_spot_raw.get("data") if isinstance(okx_spot_raw, dict) else []) or []:
        if not isinstance(row, dict):
            continue
        inst = str(row.get("instId") or "")
        if inst.endswith("-USDT"):
            try:
                p = float(row.get("last") or 0)
                if p > 0:
                    sym_o = inst[:-5].upper()
                    global_usdt[sym_o] = p
                    okx_spot_syms.add(sym_o)
            except Exception:
                pass

    funding_by_sym = {}

    def _norm_perp_sym(raw_sym: str, mark_px: float = 0.0, is_hl: bool = False):
        """[v215 B6] Hyperliquid k*(kPEPE/kSHIB/kBONK) 및 Bybit/Gate/Bitget 1000* 밈코인 계약 정규화"""
        s_raw = str(raw_sym or "").strip()
        if not s_raw:
            return "", mark_px
        if is_hl and s_raw.startswith("k") and len(s_raw) > 2 and s_raw[1:].isupper():
            return s_raw[1:].upper(), (mark_px / 1000.0 if mark_px > 0 else 0.0)
        s_up = s_raw.upper()
        if s_up.startswith("1000") and len(s_up) > 5 and s_up[4:].isalpha():
            return s_up[4:], (mark_px / 1000.0 if mark_px > 0 else 0.0)
        return s_up, mark_px

    def _put_funding(sym: str, ex: str, rate_8h_pct: float, mark_px: float = 0.0):
        if not sym or not (-5.0 <= rate_8h_pct <= 5.0):
            return
        entry = funding_by_sym.setdefault(sym, {"ex": {}, "mark": 0.0})
        entry["ex"][ex] = round(rate_8h_pct, 4)
        if mark_px > 0 and entry["mark"] <= 0:
            entry["mark"] = mark_px
        if mark_px > 0 and sym not in global_usdt:
            global_usdt[sym] = mark_px

    for it in ((bybit_fut_raw.get("result") or {}).get("list") if isinstance(bybit_fut_raw, dict) else []) or []:
        if not isinstance(it, dict):
            continue
        sr = str(it.get("symbol") or "")
        if sr.endswith("USDT"):
            try:
                fr = float(it.get("fundingRate"))
                iv_h = float(it.get("fundingIntervalHour") or 8)
                mp = float(it.get("markPrice") or it.get("lastPrice") or 0)
                sym_b, mp_u = _norm_perp_sym(sr[:-4], mp, is_hl=False)
                _put_funding(sym_b, "Bybit", fr * 100.0 * (8.0 / max(1.0, iv_h)), mp_u)
            except Exception:
                pass

    if isinstance(gate_fut_raw, list):
        for it in gate_fut_raw:
            if not isinstance(it, dict):
                continue
            nm = str(it.get("name") or "")
            if nm.endswith("_USDT"):
                try:
                    fr = float(it.get("funding_rate"))
                    iv_s = float(it.get("funding_interval") or 28800)
                    mp = float(it.get("mark_price") or it.get("last_price") or 0)
                    sym_g, mp_u = _norm_perp_sym(nm[:-5], mp, is_hl=False)
                    _put_funding(sym_g, "Gate", fr * 100.0 * (28800.0 / max(3600.0, iv_s)), mp_u)
                except Exception:
                    pass

    for it in (bitget_fut_raw.get("data") if isinstance(bitget_fut_raw, dict) else []) or []:
        if not isinstance(it, dict):
            continue
        sr = str(it.get("symbol") or "")
        if sr.endswith("USDT"):
            sym_orig = sr[:-4].upper()
            try:
                fr = float(it.get("fundingRate"))
                iv_h = float(bitget_iv_map.get(sym_orig, 8.0) or 8.0)
                mp = float(it.get("markPrice") or it.get("lastPr") or 0)
                sym_bg, mp_u = _norm_perp_sym(sym_orig, mp, is_hl=False)
                _put_funding(sym_bg, "Bitget", fr * 100.0 * (8.0 / max(1.0, iv_h)), mp_u)
            except Exception:
                pass

    hl_syms = set()
    if isinstance(hl_fut_raw, list) and len(hl_fut_raw) >= 2 and isinstance(hl_fut_raw[0], dict) and isinstance(hl_fut_raw[1], list):
        for u_item, ctx in zip(hl_fut_raw[0].get("universe") or [], hl_fut_raw[1]):
            if not isinstance(u_item, dict) or not isinstance(ctx, dict):
                continue
            raw_hl = str(u_item.get("name") or "")
            if not raw_hl:
                continue
            try:
                fr_1h = float(ctx.get("funding"))
                mp = float(ctx.get("markPx") or ctx.get("midPx") or 0)
                sym_h, mp_u = _norm_perp_sym(raw_hl, mp, is_hl=True)
                if sym_h:
                    _put_funding(sym_h, "Hyperliquid", fr_1h * 100.0 * 8.0, mp_u)
                    hl_syms.add(sym_h)
            except Exception:
                pass

    kimp_rows = []
    caution_rows = []
    krw_all_rows = []
    for sym, tk in up_tickers.items():
        if sym == "USDT":
            continue
        meta = krw_meta.get(sym) or {"name_ko": sym, "warning": False, "cautions": []}
        try:
            up_px = float(tk.get("trade_price") or 0)
            chg_24h = float(tk.get("signed_change_rate") or 0) * 100.0
            vol_eok = float(tk.get("acc_trade_price_24h") or 0) / 1e8
        except Exception:
            continue
        if up_px <= 0:
            continue
        bt_px = bithumb_map.get(sym)
        bt_gap = round((up_px / bt_px - 1.0) * 100.0, 2) if (bt_px and bt_px > 0) else None
        g_px = global_usdt.get(sym)
        kimp_pct = None
        if g_px and g_px > 0 and usdt_krw > 0:
            raw_kimp = (up_px / (g_px * usdt_krw) - 1.0) * 100.0
            if -60.0 <= raw_kimp <= 150.0:
                kimp_pct = round(raw_kimp, 2)
        row_obj = {
            "symbol": sym,
            "name_ko": meta["name_ko"],
            "upbit_krw": up_px,
            "bithumb_krw": bt_px,
            "global_usdt": g_px,
            "kimp_pct": kimp_pct,
            "chg_24h": round(chg_24h, 2),
            "vol_24h_eok": round(vol_eok, 1),
            "bithumb_gap_pct": bt_gap,
            "cautions": meta["cautions"],
        }
        krw_all_rows.append(row_obj)
        if kimp_pct is not None:
            kimp_rows.append(row_obj)
        if meta["cautions"]:
            caution_rows.append(row_obj)

    kimp_rows.sort(key=lambda x: x["vol_24h_eok"], reverse=True)
    kimp_top = kimp_rows[:90]
    caution_rows.sort(key=lambda x: x["vol_24h_eok"], reverse=True)
    top_gainers = sorted(krw_all_rows, key=lambda x: x["chg_24h"], reverse=True)[:12]
    top_volume = sorted(krw_all_rows, key=lambda x: x["vol_24h_eok"], reverse=True)[:12]

    equity_perp_deny = {
        "NVD", "NVDA", "KORU", "MSTU", "MSTR", "LGELECTRONICS", "SHEIN", "POPMART",
        "XIAOMI", "HANMI", "DJT", "CONL", "COIN", "TSLA", "AAPL", "AMZN", "MSFT",
        "META", "GOOG", "GOOGL", "QQQ", "SPY", "AMD", "PLTR", "NFLX", "CRCL", "HOOD",
        "ARM", "INTC", "AVGO", "SMCI", "MU", "SOXL", "SOXS", "TQQQ", "SQQQ", "NVDL",
        "NVDX", "TSLL", "TSLS", "UVXY", "SPXL", "SPXS", "IWM", "DIA", "TLT", "GLD",
        "SLV", "CVX", "XOM", "JPM", "LLY", "ORCL", "GME", "AMC", "TSM", "BABA",
        "SAMSUNG", "HYNIX", "SKHYNIX", "KODEX", "TIGER", "GOLD", "SILVER", "XAU",
        "XAG", "WTI", "BRENT", "SPX500", "NAS100", "US30", "DXY", "CIRCLE", "OPENAI",
        "SPACEX", "ANTHROPIC", "BYTEDANCE", "STRIPE", "DATABRICKS",
    }
    funding_rows = []
    for sym, info in funding_by_sym.items():
        if sym in equity_perp_deny or sym.endswith(("STOCK", "XSTOCK", "ETF")):
            continue
        ex_map = info["ex"]
        if len(ex_map) < 2:
            continue
        is_known_crypto = (sym in up_tickers) or (sym in okx_spot_syms) or (sym in bithumb_map) or (sym in hl_syms)
        if not is_known_crypto and any(abs(v) == 0.0 for v in ex_map.values()):
            continue
        sorted_ex = sorted(ex_map.items(), key=lambda kv: kv[1])
        long_ex, low_r = sorted_ex[0]
        short_ex, high_r = sorted_ex[-1]
        spread_8h = round(high_r - low_r, 4)
        funding_rows.append({
            "symbol": sym,
            "bybit_8h": ex_map.get("Bybit"),
            "hl_8h": ex_map.get("Hyperliquid"),
            "gate_8h": ex_map.get("Gate"),
            "bitget_8h": ex_map.get("Bitget"),
            "spread_8h_pct": spread_8h,
            "spread_apr_pct": round(spread_8h * 3.0 * 365.0, 1),
            "short_ex": short_ex,
            "long_ex": long_ex,
            "in_krw": sym in up_tickers,
        })
    funding_rows.sort(key=lambda x: x["spread_8h_pct"], reverse=True)
    funding_top = funding_rows[:60]

    def _find_kimp(s):
        for r in kimp_top:
            if r["symbol"] == s:
                return r["kimp_pct"]
        return None

    top20_k = [r["kimp_pct"] for r in kimp_top[:20] if r["kimp_pct"] is not None]
    avg_kimp = round(sum(top20_k) / len(top20_k), 2) if top20_k else None

    now_kst_str = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d %H:%M:%S KST")
    return {
        "updated_at": now_kst_str,
        "chg_basis": "utc_day_prev_close",
        "section_updated": {
            "kimp": now_kst_str,
            "funding": now_kst_str,
        },
        "section_stale": {
            "kimp": False,
            "funding": False,
        },
        "usdt_krw": usdt_krw,
        "btc_kimp": _find_kimp("BTC"),
        "eth_kimp": _find_kimp("ETH"),
        "avg_kimp_top20": avg_kimp,
        "counts": {
            "kimp": len(kimp_top),
            "funding": len(funding_top),
            "cautions": len(caution_rows),
        },
        "kimp_rows": kimp_top,
        "funding_rows": funding_top,
        "krw_alerts": {
            "cautions": caution_rows[:40],
            "top_gainers": top_gainers,
            "top_volume": top_volume,
        },
    }


def main():
    here = Path(__file__).resolve().parent
    root = here.parent if here.name == "dajavata_backend" else here
    targets = [
        root / "data" / "crypto_desk_cache.json",
        root / "dajavata_backend" / "data" / "crypto_desk_cache.json",
        root / "dajavata" / "dist" / "data" / "crypto_desk_cache.json",
    ]
    snap = collect_crypto_desk_snapshot()
    # [v180 D-04] Match update-data.yml smoke gate thresholds (>=20 kimp_rows, >=10 funding_rows)
    if float(snap.get("usdt_krw") or 0) <= 0 or len(snap.get("kimp_rows") or []) < 20 or len(snap.get("funding_rows") or []) < 10:
        print("[CryptoDesk][WARN] Incomplete live snapshot (<20 kimp or <10 funding or invalid usdt_krw); preserving existing cache.")
        return
    txt = json.dumps(snap, ensure_ascii=False, separators=(",", ":"))
    for p in targets:
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp.json")
        tmp.write_text(txt, encoding="utf-8")
        os.replace(tmp, p)
    top0 = snap["funding_rows"][0] if snap["funding_rows"] else {}
    print(f"[CryptoDesk] Updated {snap['updated_at']} | kimp={len(snap['kimp_rows'])} funding={len(snap['funding_rows'])} top_fund={top0.get('symbol')}:{top0.get('spread_8h_pct')}%")


if __name__ == "__main__":
    main()
