#!/usr/bin/env python3
"""DAJAVATA Data Quality & Pipeline Parity Gate (v166 U-12).

Standalone read-only verifier checking:
1. Public data JSONs exist, parse cleanly, and stay non-empty across data/, dajavata_backend/data/, dajavata/dist/data/.
2. Zero private fields (_ipHashes / ipHash) leak into public dist/data/long_short_votes_db.json.
3. quant_hub_kr.json preserves all shared macro-flow keys (treasuryYields, fedRate, vixSeries, netLiquidity, updated).
4. Core record count floors (themes >= 200, stocks >= 2000, formulas >= 80, news items >= 10).
5. Backend Python pipeline scripts pass py_compile with 0 syntax errors.
"""
import json
import py_compile
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIRS = [
    ROOT / "data",
    ROOT / "dajavata_backend" / "data",
    ROOT / "dajavata" / "dist" / "data",
]
CORE_PUBLIC_JSONS = [
    "theme_cache.json",
    "all_stocks.json",
    "theme_details.json",
    "market_indices_cache.json",
    "daily_briefing.json",
    "quant_hub_cache.json",
    "quant_hub_kr.json",
    "quant_hub_us.json",
    "quant_hub_calendar.json",
    "market_note_cache.json",
    "news_wire_cache.json",
    "news_ticker.json",
    "rrg_history.json",
    "formula_library.json",
    "books_db.json",
    "insights_db.json",
    "company_db.json",
    "learning_db.json",
]
SHARED_MF_KEYS = ("treasuryYields", "fedRate", "vixSeries", "netLiquidity", "updated")
PY_PIPELINES = [
    ROOT / "dajavata_backend" / "main.py",
    ROOT / "dajavata_backend" / "generate_seo_pages.py",
    ROOT / "dajavata_backend" / "update_quant_hub.py",
    ROOT / "dajavata_backend" / "update_market_note.py",
    ROOT / "dajavata_backend" / "update_news_wire.py",
]


def load_json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def main() -> int:
    errors = []
    checks = 0

    # 1. Core public JSON existence & valid JSON across all 3 mirror directories
    for d in DATA_DIRS:
        for fn in CORE_PUBLIC_JSONS:
            p = d / fn
            checks += 1
            if not p.exists():
                errors.append(f"MISSING: {p.relative_to(ROOT)}")
                continue
            try:
                load_json(p)
            except Exception as exc:
                errors.append(f"INVALID_JSON: {p.relative_to(ROOT)} ({exc})")

    dist_data = ROOT / "dajavata" / "dist" / "data"

    # 2. Record count floors on dist/data/
    try:
        checks += 1
        tc = load_json(dist_data / "theme_cache.json")
        themes = tc.get("themes") if isinstance(tc, dict) else tc
        if not isinstance(themes, list) or len(themes) < 200:
            errors.append(f"LOW_THEMES: {len(themes) if isinstance(themes, list) else type(themes).__name__} < 200")
    except Exception as exc:
        errors.append(f"THEME_CACHE_ERR: {exc}")

    try:
        checks += 1
        st = load_json(dist_data / "all_stocks.json")
        stocks = st.get("stocks") if isinstance(st, dict) else st
        if not isinstance(stocks, list) or len(stocks) < 2000:
            errors.append(f"LOW_STOCKS: {len(stocks) if isinstance(stocks, list) else type(stocks).__name__} < 2000")
    except Exception as exc:
        errors.append(f"STOCKS_ERR: {exc}")

    try:
        checks += 1
        fl = load_json(dist_data / "formula_library.json")
        items = fl.get("items") if isinstance(fl, dict) else fl
        if not isinstance(items, list) or len(items) < 80:
            errors.append(f"LOW_FORMULAS: {len(items) if isinstance(items, list) else type(items).__name__} < 80")
    except Exception as exc:
        errors.append(f"FORMULA_LIB_ERR: {exc}")

    try:
        checks += 1
        nw = load_json(dist_data / "news_wire_cache.json")
        nw_items = nw.get("items") if isinstance(nw, dict) else []
        if not isinstance(nw_items, list) or len(nw_items) < 10:
            errors.append(f"LOW_NEWS: {len(nw_items) if isinstance(nw_items, list) else 0} < 10")
    except Exception as exc:
        errors.append(f"NEWS_WIRE_ERR: {exc}")

    # 3. Split quant_hub_kr.json shared macro-flow keys parity
    try:
        checks += 1
        qh_kr = load_json(dist_data / "quant_hub_kr.json")
        mf = qh_kr.get("money_flow") if isinstance(qh_kr, dict) else None
        if not isinstance(mf, dict):
            errors.append("QH_KR_MISSING_MACRO_FLOW")
        else:
            missing_mf = [k for k in SHARED_MF_KEYS if k not in mf]
            if missing_mf:
                errors.append(f"QH_KR_MISSING_SHARED_KEYS: {missing_mf}")
    except Exception as exc:
        errors.append(f"QH_KR_ERR: {exc}")

    # 4. Zero PII/IP-hash leak in public long_short_votes_db.json
    votes_p = dist_data / "long_short_votes_db.json"
    if votes_p.exists():
        checks += 1
        raw_txt = votes_p.read_text(encoding="utf-8")
        if '"_ipHashes"' in raw_txt or '"ipHash"' in raw_txt:
            errors.append("PII_LEAK: _ipHashes/ipHash found in dajavata/dist/data/long_short_votes_db.json")

    # 5. [v230 UP-10] Plan A Market Indices series/seriesTs/session bounds & GOLD/WTI parity
    try:
        checks += 1
        mi_obj = load_json(dist_data / "market_indices_cache.json")
        mi_idx = mi_obj.get("indices") if isinstance(mi_obj, dict) else {}
        if not isinstance(mi_idx, dict):
            errors.append("MI_INVALID_DICT")
        else:
            for k in ("KOSPI", "KOSDAQ", "NASDAQ", "SP500", "SOX", "USDKRW"):
                rec = mi_idx.get(k)
                if not isinstance(rec, dict):
                    errors.append(f"MI_MISSING_{k}")
                    continue
                ser = rec.get("series") or []
                sts = rec.get("seriesTs") or []
                if len(ser) < 2:
                    errors.append(f"MI_SHORT_SERIES_{k}:{len(ser)}")
                if sts and len(sts) != len(ser):
                    errors.append(f"MI_SERIES_TS_LEN_MISMATCH_{k}:{len(ser)}!={len(sts)}")
                s0 = rec.get("sessionStart")
                s1 = rec.get("sessionEnd")
                if k != "USDKRW":
                    if s0 is None or s1 is None or not (int(s1) > int(s0)):
                        errors.append(f"MI_BAD_SESSION_BOUNDS_{k}:{s0}>={s1}")
                    elif sts and (int(sts[0]) < int(s0) - 900 or int(sts[-1]) > int(s1) + 900):
                        errors.append(f"MI_SERIES_OUTSIDE_SESSION_{k}:{sts[0]}..{sts[-1]} vs {s0}..{s1}")
            for fut_k in ("GOLD", "WTI"):
                f_rec = mi_idx.get(fut_k)
                if isinstance(f_rec, dict):
                    f_ser = f_rec.get("series") or []
                    if len(f_ser) < 4:
                        errors.append(f"MI_FUTURES_SERIES_TOO_SHORT_{fut_k}:{len(f_ser)}<4")
    except Exception as exc:
        errors.append(f"MI_PLAN_A_ERR: {exc}")

    # 5b. [v232 UP-1] 3-directory JSON SHA-256 parity + root<->backend Python mirror parity + /briefing/ KPI % check
    import hashlib as _hl
    import re
    checks += 1
    for mir in ("update_quant_hub.py", "update_market_note.py", "update_news_wire.py"):
        p_root = ROOT / mir
        p_be = ROOT / "dajavata_backend" / mir
        if p_root.exists() and p_be.exists():
            if _hl.sha256(p_root.read_bytes()).hexdigest() != _hl.sha256(p_be.read_bytes()).hexdigest():
                errors.append(f"MIRROR_DRIFT:{mir}")
    checks += 1
    for pub_fn in (
        "theme_cache.json", "all_stocks.json", "market_indices_cache.json",
        "daily_briefing.json", "quant_hub_kr.json", "quant_hub_us.json",
        "quant_hub_calendar.json", "crypto_desk_cache.json",
        "market_note_cache.json", "news_wire_cache.json", "formula_library.json",
    ):
        d_hashes = set()
        for d_dir in (ROOT / "data", ROOT / "dajavata_backend" / "data", dist_data):
            fp = d_dir / pub_fn
            if fp.exists():
                d_hashes.add(_hl.sha256(fp.read_bytes()).hexdigest())
            else:
                d_hashes.add(f"MISSING:{d_dir}")
        if len(d_hashes) != 1:
            errors.append(f"THREE_DIR_DRIFT:{pub_fn}")
    br_idx = ROOT / "dajavata" / "dist" / "briefing" / "index.html"
    if br_idx.exists():
        checks += 1
        br_html = br_idx.read_text(encoding="utf-8", errors="ignore")
        if not re.search(r'[+-]\d+\.\d{2}%', br_html):
            errors.append("BRIEFING_INDEX_EMPTY_KPI_PCT")

    # 6. [v230 UP-10] Zero noindex+AdSense collision & zero www.dajavata.com canonical leaks
    import re
    dist_root = ROOT / "dajavata" / "dist"
    checks += 1
    bad_ads = []
    bad_www = []
    noindex_meta_re = re.compile(r'<meta[^>]+name=["\']robots["\'][^>]+noindex', re.IGNORECASE)
    for html_p in list(dist_root.glob("*.html")) + list((dist_root / "themes").glob("*.html")) + list((dist_root / "briefing").glob("*.html")):
        if not html_p.is_file():
            continue
        txt = html_p.read_text(encoding="utf-8", errors="ignore")
        low = txt.lower()
        if noindex_meta_re.search(txt) and "adsbygoogle" in low:
            bad_ads.append(str(html_p.relative_to(ROOT)))
        if "www.dajavata.com" in low:
            bad_www.append(str(html_p.relative_to(ROOT)))
    if bad_ads:
        errors.append(f"NOINDEX_ADSENSE_COLLISION: {bad_ads[:5]}")
    if bad_www:
        errors.append(f"WWW_CANONICAL_LEAK: {bad_www[:5]}")

    # 7. Backend Python pipeline syntax check
    for py_file in PY_PIPELINES:
        checks += 1
        if not py_file.exists():
            errors.append(f"MISSING_PY: {py_file.relative_to(ROOT)}")
            continue
        try:
            py_compile.compile(str(py_file), doraise=True)
        except Exception as exc:
            errors.append(f"PY_COMPILE_FAIL: {py_file.relative_to(ROOT)} ({exc})")

    if errors:
        print(f"DATA_QUALITY_GATE: FAIL ({len(errors)} errors / {checks} checks)")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(f"DATA_QUALITY_GATE: PASS ({checks}/{checks} checks, 0 errors)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
