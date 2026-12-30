"""Naver Finance primary market data collector (OHLCV, valuation, investor flow, consensus, news).

Uses the exact Naver Finance endpoints proven in dajavata_backend/main.py so it
does not fail under KRX/pykrx server restrictions.
"""

from __future__ import annotations

import html as html_lib
import json
import math
import re
import statistics
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import pandas as pd
import requests

import config

logger = config.setup_logger("posting_bot.market")


def resolve_ticker(ticker: Optional[str] = None, name: Optional[str] = None) -> Tuple[str, str]:
    """Resolve either a 6-digit ticker or Korean stock name to (code, name)."""
    all_stocks: List[Dict[str, Any]] = []
    for candidate in (
        config.DEPLOY_REPO / "data" / "all_stocks.json",
        config.LOCAL_ROOT / "data" / "all_stocks.json",
    ):
        if candidate.is_file():
            try:
                with open(candidate, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, list):
                    all_stocks = data
                    break
            except Exception:
                pass

    if ticker:
        clean = ticker.strip().upper()
        for item in all_stocks:
            if str(item.get("code", "")).strip().upper() == clean:
                return clean, str(item.get("name") or clean)
        # Fallback: query Naver basic API directly
        try:
            r = requests.get(
                f"https://m.stock.naver.com/api/stock/{clean}/basic",
                headers=config.NAVER_HEADERS,
                timeout=6,
            )
            if r.status_code == 200:
                b = r.json()
                if b.get("stockName"):
                    return clean, str(b["stockName"])
        except Exception:
            pass
        return clean, clean

    if name:
        q = re.sub(r"[\r\n\t]+", " ", name).strip()
        # If pasted string already contains a 6-char KRX ticker (e.g. "이글루(067920)" or "엔키화이트햇(0091L0)"), use it directly
        code_m = re.search(
            r"(?<![0-9A-Za-z])(?=(?:[0-9A-Za-z]*\d){4})(\d[0-9A-Za-z]{5})(?![0-9A-Za-z])",
            q,
        )
        if code_m:
            return resolve_ticker(ticker=code_m.group(1).upper())
        # Strip any parenthesized suffix like "이글루 (코스닥)"
        q_clean = re.sub(r"\s*\([^)]*\)\s*", " ", q).strip() or q
        # Exact match first
        for item in all_stocks:
            if str(item.get("name", "")).strip() == q_clean:
                return str(item["code"]).strip(), q_clean
        # Case-insensitive substring match
        q_low = q_clean.lower()
        for item in all_stocks:
            if q_low in str(item.get("name", "")).lower():
                return str(item["code"]).strip(), str(item["name"]).strip()
        raise ValueError(f"종목명 '{q}'에 해당하는 종목을 all_stocks.json에서 찾지 못했습니다.")

    raise ValueError("ticker 또는 name 중 하나를 지정해야 합니다.")


def fetch_daily_ohlcv(stock_code: str, count: int = 520) -> pd.DataFrame:
    """Fetch daily OHLCV candles from Naver fchart XML API."""
    url = (
        f"https://fchart.stock.naver.com/sise.nhn"
        f"?symbol={stock_code}&timeframe=day&count={count}&requestType=0"
    )
    res = requests.get(url, headers=config.NAVER_HEADERS, timeout=10)
    res.raise_for_status()

    root = ET.fromstring(res.text.strip())
    rows = []
    for item in root.findall(".//item"):
        raw = item.attrib.get("data", "")
        parts = raw.split("|")
        if len(parts) < 6:
            continue
        try:
            dt = pd.to_datetime(parts[0], format="%Y%m%d")
            o, h, l, c, v = (
                float(parts[1]),
                float(parts[2]),
                float(parts[3]),
                float(parts[4]),
                float(parts[5]),
            )
            if c <= 0:
                continue
            rows.append({"Date": dt, "Open": o, "High": h, "Low": l, "Close": c, "Volume": v})
        except (ValueError, TypeError):
            continue

    if not rows:
        raise RuntimeError(f"네이버 fchart에서 {stock_code} 일봉 데이터를 가져오지 못했습니다.")

    df = pd.DataFrame(rows).drop_duplicates(subset=["Date"]).sort_values("Date").set_index("Date")
    return df


def _fetch_json(url: str, timeout: int = 8) -> Optional[Any]:
    try:
        r = requests.get(url, headers=config.NAVER_HEADERS, timeout=timeout)
        if r.status_code == 200:
            return r.json()
    except Exception as exc:
        logger.warning("Naver API 요청 실패 (%s): %s", url, exc)
    return None


def _fetch_article_body(url: str, max_chars: int = 550, timeout: int = 4) -> str:
    """Fetch first 400~550 chars of a Naver mobile news article body with short timeout fallback."""
    if not url or not url.startswith("http"):
        return ""
    try:
        r = requests.get(url, headers=config.NAVER_HEADERS, timeout=timeout)
        if r.status_code != 200 or not r.text:
            return ""
        page = r.text
        # Target Naver news article body container (#dic_area or <article>)
        m = re.search(r'<article[^>]*id=["\']dic_area["\'][^>]*>([\s\S]*?)</article>', page, re.IGNORECASE)
        if not m:
            m = re.search(r'<div[^>]*id=["\']dic_area["\'][^>]*>([\s\S]*?)</div>', page, re.IGNORECASE)
        if not m:
            m = re.search(r'<article[^>]*>([\s\S]*?)</article>', page, re.IGNORECASE)
        if not m:
            return ""
        chunk = m.group(1)
        # Remove scripts, styles, image captions, and HTML tags
        chunk = re.sub(r"<(script|style|em|figcaption)[^>]*>[\s\S]*?</\1>", " ", chunk, flags=re.IGNORECASE)
        chunk = re.sub(r"<br\s*/?>", " ", chunk, flags=re.IGNORECASE)
        chunk = re.sub(r"<[^>]+>", " ", chunk)
        chunk = html_lib.unescape(chunk)
        chunk = re.sub(r"\s+", " ", chunk).strip()
        return chunk[:max_chars]
    except Exception:
        return ""


def _fetch_google_news_rss(stock_name: str, max_items: int = 6, timeout: int = 6) -> List[Dict[str, Any]]:
    """Fallback news collector via Google News RSS when Naver stock news returns < 3 items (e.g. newly listed IPOs)."""
    q_name = (stock_name or "").strip()
    if not q_name or len(q_name) < 2:
        return []
    query = quote(f'"{q_name}" (주가 OR 상장 OR 공모 OR 실적 OR 사업)')
    url = f"https://news.google.com/rss/search?q={query}&hl=ko&gl=KR&ceid=KR:ko"
    try:
        r = requests.get(url, headers={"User-Agent": config.NAVER_HEADERS["User-Agent"]}, timeout=timeout)
        if r.status_code != 200 or not r.text:
            return []
        root = ET.fromstring(r.text)
        items: List[Dict[str, Any]] = []
        seen_titles = set()
        for it in root.findall(".//item"):
            raw_title = (it.findtext("title") or "").strip()
            if not raw_title:
                continue
            office = (it.findtext("source") or "").strip()
            clean_title = raw_title
            if " - " in raw_title:
                t_head, t_tail = raw_title.rsplit(" - ", 1)
                if t_head.strip():
                    clean_title = t_head.strip()
                    if not office:
                        office = t_tail.strip()
            if clean_title in seen_titles:
                continue
            seen_titles.add(clean_title)

            pub_raw = (it.findtext("pubDate") or "").strip()
            dt_fmt = ""
            if pub_raw:
                try:
                    dt_fmt = parsedate_to_datetime(pub_raw).strftime("%Y.%m.%d")
                except Exception:
                    dt_fmt = pub_raw[:16]

            desc_raw = it.findtext("description") or ""
            desc_clean = re.sub(r"<[^>]+>", " ", desc_raw)
            desc_clean = html_lib.unescape(re.sub(r"\s+", " ", desc_clean)).strip()

            items.append(
                {
                    "title": clean_title,
                    "office": office or "Google 뉴스",
                    "date": dt_fmt,
                    "summary": desc_clean[:200] if desc_clean and desc_clean != raw_title else clean_title,
                }
            )
            if len(items) >= max_items:
                break
        return items
    except Exception as exc:
        logger.warning("Google News RSS 보조 수집 실패 (%s): %s", q_name, exc)
        return []


def _load_first_json(filename: str) -> Any:
    for root in (config.DEPLOY_REPO, config.LOCAL_ROOT):
        p = root / "data" / filename
        if p.is_file():
            try:
                with open(p, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
    return None


def _format_marcap_krw(val: Any) -> str:
    if val is None:
        return ""
    try:
        v = float(val)
    except (ValueError, TypeError):
        return ""
    if v <= 0:
        return ""
    eok = v / 1e8
    if eok >= 10000:
        jo = int(eok // 10000)
        rem = eok % 10000
        return f"{jo:,}조 {rem:,.0f}억 원"
    return f"{eok:,.0f}억 원"


def collect_themes_and_peers(stock_code: str) -> Dict[str, Any]:
    """Zero-API extraction of target stock's core themes (up to 5) and scale-matched peer competitors (3~5)."""
    clean = stock_code.strip().upper()
    themes: List[str] = []
    peers_out: List[Dict[str, Any]] = []
    primary_peer_group = ""

    # Build marcap/PER/PBR lookup from all_stocks.json
    all_stocks = _load_first_json("all_stocks.json")
    stock_meta: Dict[str, Dict[str, Any]] = {}
    if isinstance(all_stocks, list):
        for s in all_stocks:
            if isinstance(s, dict) and s.get("code"):
                stock_meta[str(s["code"]).strip().upper()] = s

    target_marcap = float((stock_meta.get(clean) or {}).get("marcap") or 0.0)

    # 1. Primary: quant_hub_cache.json -> peer.kr (industry/sector peer groups)
    qh = _load_first_json("quant_hub_cache.json")
    peer_groups = ((qh or {}).get("peer") or {}).get("kr") if isinstance(qh, dict) else None
    matched_groups: List[Dict[str, Any]] = []
    if isinstance(peer_groups, list):
        for grp in peer_groups:
            if not isinstance(grp, dict):
                continue
            plist = grp.get("peers") or []
            if any(str(p.get("code", "")).strip().upper() == clean for p in plist if isinstance(p, dict)):
                gname = str(grp.get("name") or "").strip()
                if gname and gname not in themes:
                    themes.append(gname)
                matched_groups.append(grp)

    if matched_groups:
        def _group_score(grp: Dict[str, Any]) -> Tuple[int, float, int]:
            plist = [p for p in (grp.get("peers") or []) if isinstance(p, dict)]
            n = len(plist)
            too_broad = 1 if n > 65 else 0
            # Compute top-5 peer average log-distance from target_marcap so mega-cap themes (SK/NAVER/KB)
            # are penalized when the target is a mid/small-cap specialist like 이글루(1,383억)
            mcaps = sorted(
                [
                    float(
                        p.get("marcap")
                        or p.get("cap")
                        or p.get("mc")
                        or (stock_meta.get(str(p.get("code", "")).upper()) or {}).get("marcap")
                        or 0.0
                    )
                    for p in plist
                    if str(p.get("code", "")).upper() != clean
                ],
                reverse=True,
            )
            mcaps = [m for m in mcaps if m > 0]
            if target_marcap > 0 and mcaps:
                top_slice = mcaps[:5]
                avg_log_dist = sum(abs(math.log10(m) - math.log10(target_marcap)) for m in top_slice) / len(top_slice)
            else:
                avg_log_dist = 0.0
            return (too_broad, round(avg_log_dist, 3), n)

        matched_groups.sort(key=_group_score)
        best = matched_groups[0]
        primary_peer_group = str(best.get("name") or "").strip()
        candidates = [
            p for p in (best.get("peers") or [])
            if isinstance(p, dict) and str(p.get("code", "")).strip().upper() != clean
        ]

        def _peer_marcap(p: Dict[str, Any]) -> float:
            code_k = str(p.get("code", "")).strip().upper()
            v = p.get("marcap") or p.get("cap") or p.get("mc") or (stock_meta.get(code_k) or {}).get("marcap") or 0.0
            try:
                return float(v)
            except (ValueError, TypeError):
                return 0.0

        candidates.sort(key=_peer_marcap, reverse=True)
        for p in candidates[:5]:
            code_k = str(p.get("code", "")).strip().upper()
            meta = stock_meta.get(code_k) or {}
            mc_val = _peer_marcap(p)
            per_v = p.get("per") if p.get("per") is not None else meta.get("PER")
            pbr_v = p.get("pbr") if p.get("pbr") is not None else meta.get("PBR")
            peers_out.append(
                {
                    "code": code_k,
                    "name": str(p.get("name", "")).strip(),
                    "price": p.get("price") or meta.get("current_price"),
                    "change_pct": p.get("chg") if p.get("chg") is not None else meta.get("day1"),
                    "market_cap": _format_marcap_krw(mc_val),
                    "per": per_v,
                    "pbr": pbr_v,
                }
            )

    # 2. Fallback/supplement: theme_details.json (prefer focused themes < 50 stocks)
    td = _load_first_json("theme_details.json")
    if isinstance(td, dict):
        td_matched: List[Tuple[str, List[Dict[str, Any]]]] = []
        for tname, members in td.items():
            if not isinstance(members, list):
                continue
            if any(str(m.get("code", "")).strip().upper() == clean for m in members if isinstance(m, dict)):
                if tname not in themes:
                    themes.append(tname)
                td_matched.append((tname, members))

        if not peers_out and td_matched:
            td_matched.sort(key=lambda pair: (len(pair[1]) >= 50, len(pair[1])))
            tname, members = td_matched[0]
            primary_peer_group = primary_peer_group or tname
            cands = [
                m for m in members
                if isinstance(m, dict) and str(m.get("code", "")).strip().upper() != clean
            ]
            cands.sort(
                key=lambda m: float(m.get("marcap") or (stock_meta.get(str(m.get("code", "")).upper()) or {}).get("marcap") or 0.0),
                reverse=True,
            )
            for m in cands[:5]:
                mc_code = str(m.get("code", "")).strip().upper()
                meta = stock_meta.get(mc_code) or {}
                mc_val = float(m.get("marcap") or meta.get("marcap") or 0.0)
                peers_out.append(
                    {
                        "code": mc_code,
                        "name": str(m.get("name", "")).strip(),
                        "price": m.get("current_price") or meta.get("current_price"),
                        "change_pct": m.get("day1"),
                        "market_cap": _format_marcap_krw(mc_val),
                        "per": m.get("PER") if m.get("PER") is not None else meta.get("PER"),
                        "pbr": m.get("PBR") if m.get("PBR") is not None else meta.get("PBR"),
                    }
                )

    has_marcap = any(bool(p.get("market_cap")) for p in peers_out)
    return {
        "themes": themes[:5],
        "primary_peer_group": primary_peer_group,
        "has_peer_marcap": has_marcap,
        "peers": peers_out[:5],
    }


def fetch_extended_deal_trends(stock_code: str, max_pages: int = 2) -> List[Dict[str, Any]]:
    """Fetch 60~120 trading days of KRX foreign/institutional net-buy trends for accumulation zones."""
    clean = stock_code.strip().upper()
    out: List[Dict[str, Any]] = []
    seen_dates: set[str] = set()
    cursor_bizdate = ""
    for _ in range(max_pages):
        url_t = (
            f"https://m.stock.naver.com/api/stock/{clean}/trend?pageSize=60&bizdate={cursor_bizdate}"
            if cursor_bizdate
            else f"https://m.stock.naver.com/api/stock/{clean}/trend?pageSize=60"
        )
        data = _fetch_json(url_t, timeout=6)
        if not isinstance(data, list) or not data:
            break
        added = 0
        oldest_d = ""
        for t in data:
            if not isinstance(t, dict):
                continue
            d = str(t.get("bizdate") or "").strip()
            if d:
                oldest_d = d
            if not d or d in seen_dates:
                continue
            seen_dates.add(d)
            added += 1
            out.append(
                {
                    "date": d,
                    "close": t.get("closePrice", ""),
                    "foreign_net": t.get("foreignerPureBuyQuant", ""),
                    "organ_net": t.get("organPureBuyQuant", ""),
                    "individual_net": t.get("individualPureBuyQuant", ""),
                    "foreign_hold_ratio": t.get("foreignerHoldRatio", ""),
                }
            )
        if added == 0 or not oldest_d or oldest_d == cursor_bizdate:
            break
        cursor_bizdate = oldest_d
    return out


def fetch_comparison_series(
    market_name: str,
    peers: Optional[List[Dict[str, Any]]] = None,
    count: int = 220,
) -> Dict[str, Dict[str, Any]]:
    """Fetch 1-year daily OHLCV for the home index (KOSPI/KOSDAQ) and top sector peer for 1:1 overlay."""
    idx_symbol = "KOSDAQ" if "KOSDAQ" in str(market_name or "").upper() or "코스닥" in str(market_name or "") else "KOSPI"
    targets: List[Tuple[str, str, str, Dict[str, Any]]] = [
        ("index", idx_symbol, f"{idx_symbol} 지수", {}),
    ]
    for p in (peers or []):
        if isinstance(p, dict) and p.get("code") and p.get("name"):
            targets.append(
                (
                    "peer",
                    str(p["code"]).strip(),
                    f"{p['name']} ({p['code']})",
                    {
                        "per": p.get("per"),
                        "pbr": p.get("pbr"),
                        "marcap": p.get("market_cap") or p.get("marcap"),
                        "change_pct": p.get("change_pct"),
                    },
                )
            )
            break

    out: Dict[str, Dict[str, Any]] = {}

    def _load(t_item: Tuple[str, str, str, Dict[str, Any]]) -> Tuple[str, Optional[Dict[str, Any]]]:
        key, sym, label, meta = t_item
        try:
            cdf = fetch_daily_ohlcv(sym, count=count)
            return key, {"label": label, "symbol": sym, "df": cdf, "meta": meta}
        except Exception as exc:
            logger.debug("비교 시계열 수집 건너뜀 (%s): %s", sym, exc)
            return key, None

    with ThreadPoolExecutor(max_workers=len(targets)) as ex:
        for k, val in ex.map(_load, targets):
            if val is not None:
                out[k] = val
    return out


def collect_market_data(stock_code: str, candle_count: int = 520) -> Tuple[Dict[str, Any], pd.DataFrame]:
    """Collect 2-year OHLCV + Naver Finance basic/integration/news(with body) + extended flow + comparison series."""
    clean = stock_code.strip().upper()
    df = fetch_daily_ohlcv(clean, count=candle_count)

    with ThreadPoolExecutor(max_workers=6) as ex:
        f_basic = ex.submit(_fetch_json, f"https://m.stock.naver.com/api/stock/{clean}/basic")
        f_integ = ex.submit(_fetch_json, f"https://m.stock.naver.com/api/stock/{clean}/integration")
        f_news = ex.submit(_fetch_json, f"https://m.stock.naver.com/api/news/stock/{clean}?pageSize=10&page=1")
        f_fin_a = ex.submit(_fetch_json, f"https://m.stock.naver.com/api/stock/{clean}/finance/annual")
        f_fin_q = ex.submit(_fetch_json, f"https://m.stock.naver.com/api/stock/{clean}/finance/quarter")
        f_ext_trend = ex.submit(fetch_extended_deal_trends, clean, 2)
        b_data = f_basic.result()
        i_data = f_integ.result()
        n_data = f_news.result()
        fin_a_data = f_fin_a.result()
        fin_q_data = f_fin_q.result()
        ext_trends = f_ext_trend.result()

    # Technical indicators from OHLCV (including 1-year MA240)
    close_s = df["Close"]
    ma5 = round(float(close_s.tail(5).mean()), 1) if len(df) >= 5 else None
    ma20 = round(float(close_s.tail(20).mean()), 1) if len(df) >= 20 else None
    ma60 = round(float(close_s.tail(60).mean()), 1) if len(df) >= 60 else None
    ma120 = round(float(close_s.tail(120).mean()), 1) if len(df) >= 120 else None
    ma240 = round(float(close_s.tail(240).mean()), 1) if len(df) >= 240 else None

    recent_days = []
    tail_df = df.tail(10).copy()
    tail_df["pct"] = tail_df["Close"].pct_change() * 100.0
    for idx, row in tail_df.iterrows():
        recent_days.append(
            {
                "date": pd.Timestamp(str(idx)).strftime("%Y-%m-%d"),
                "open": int(row["Open"]),
                "high": int(row["High"]),
                "low": int(row["Low"]),
                "close": int(row["Close"]),
                "volume": int(row["Volume"]),
                "change_pct": round(float(row["pct"]), 2) if pd.notna(row["pct"]) else None,
            }
        )

    latest_date = df.index[-1].strftime("%Y-%m-%d")
    latest_close = int(df["Close"].iloc[-1])

    result: Dict[str, Any] = {
        "code": clean,
        "name": clean,
        "market": "KRX",
        "latest_trading_date": latest_date,
        "trading_days_count": len(df),
        "is_recent_ipo": len(df) < 60,
        "latest_close": latest_close,
        "close_price_str": f"{latest_close:,}",
        "fluctuations_ratio": None,
        "moving_averages": {"ma5": ma5, "ma20": ma20, "ma60": ma60, "ma120": ma120, "ma240": ma240},
        "period_high": int(df["High"].max()),
        "period_low": int(df["Low"].min()),
        "recent_daily_prices": recent_days,
        "valuation": {},
        "deal_trends": [],
        "consensus": {},
        "researches": [],
        "news": [],
        "naver_financials": {"unit": "억 원", "annual": [], "quarter": []},
        "themes_and_peers": collect_themes_and_peers(clean),
    }

    if isinstance(b_data, dict):
        result["name"] = b_data.get("stockName") or result["name"]
        result["market"] = b_data.get("stockExchangeName") or b_data.get("sosok") or "KRX"
        if b_data.get("closePrice"):
            result["close_price_str"] = str(b_data["closePrice"])
        raw_ratio = b_data.get("fluctuationsRatio")
        cmp_code = str((b_data.get("compareToPreviousPrice") or {}).get("code") or "")
        if raw_ratio is not None and cmp_code in ("4", "5") and not str(raw_ratio).strip().startswith("-"):
            result["fluctuations_ratio"] = f"-{str(raw_ratio).strip()}"
        else:
            result["fluctuations_ratio"] = raw_ratio

    if isinstance(i_data, dict):
        if i_data.get("stockName"):
            result["name"] = i_data["stockName"]
        val_map = {}
        for item in i_data.get("totalInfos", []) or []:
            k = item.get("code") or item.get("key")
            if k:
                val_map[k] = {"label": item.get("key") or k, "value": item.get("value")}
        result["valuation"] = val_map

        # Investor deal trends (foreign / institutional / individual)
        trends = []
        for t in (i_data.get("dealTrendInfos") or [])[:10]:
            trends.append(
                {
                    "date": t.get("bizdate", ""),
                    "close": t.get("closePrice", ""),
                    "foreign_net": t.get("foreignerPureBuyQuant", ""),
                    "organ_net": t.get("organPureBuyQuant", ""),
                    "individual_net": t.get("individualPureBuyQuant", ""),
                    "foreign_hold_ratio": t.get("foreignerHoldRatio", ""),
                }
            )
        result["deal_trends"] = trends

        if isinstance(i_data.get("consensusInfo"), dict):
            result["consensus"] = i_data["consensusInfo"]

        researches = []
        for r_item in (i_data.get("researches") or [])[:6]:
            researches.append(
                {
                    "title": r_item.get("tit", ""),
                    "broker": r_item.get("bnm", ""),
                    "date": r_item.get("wdt", ""),
                    "target_price": r_item.get("goalPrc", ""),
                }
            )
        result["researches"] = researches

    if isinstance(n_data, list):
        news_items = []
        for group in n_data:
            for it in group.get("items", []) or []:
                dt_raw = str(it.get("datetime", ""))
                dt_fmt = (
                    f"{dt_raw[0:4]}.{dt_raw[4:6]}.{dt_raw[6:8]}"
                    if len(dt_raw) >= 8
                    else dt_raw
                )
                oid = str(it.get("officeId") or "")
                aid = str(it.get("articleId") or "")
                art_url = it.get("mobileNewsUrl") or (
                    f"https://n.news.naver.com/mnews/article/{oid}/{aid}" if (oid and aid) else ""
                )
                news_items.append(
                    {
                        "title": it.get("titleFull") or it.get("title") or "",
                        "office": it.get("officeName") or "",
                        "date": dt_fmt,
                        "summary": (it.get("body") or "")[:200],
                        "url": art_url,
                    }
                )
                if len(news_items) >= 10:
                    break
            if len(news_items) >= 10:
                break

        # Fetch actual article bodies (400~550 chars) for top 5 news items in parallel
        top_n = news_items[:5]
        if top_n:
            with ThreadPoolExecutor(max_workers=5) as ex_news:
                bodies = list(ex_news.map(lambda item: _fetch_article_body(item.get("url", "")), top_n))
            for item, body_txt in zip(top_n, bodies):
                if body_txt:
                    item["article_body"] = body_txt

        for item in news_items:
            item.pop("url", None)
        result["news"] = news_items

    # Supplemental fallback: if Naver stock news returned fewer than 3 items (e.g. newly listed stock),
    # augment with Google News RSS by stock name without altering primary Naver results.
    if len(result["news"]) < 3 and result.get("name") and result["name"] != clean:
        rss_items = _fetch_google_news_rss(result["name"], max_items=6)
        if rss_items:
            existing_titles = {str(n.get("title") or "").strip() for n in result["news"]}
            for r_it in rss_items:
                if r_it["title"] not in existing_titles:
                    result["news"].append(r_it)
                    existing_titles.add(r_it["title"])
                if len(result["news"]) >= 10:
                    break

    def _parse_naver_fin(raw_fin: Any, kind: str) -> List[Dict[str, Any]]:
        if not isinstance(raw_fin, dict):
            return []
        fi = raw_fin.get("financeInfo") or {}
        titles = fi.get("trTitleList") or []
        row_list = fi.get("rowList") or []
        key_metrics = ("매출액", "영업이익", "영업이익률", "당기순이익", "ROE", "PER", "PBR")
        rows_by_title = {}
        for row in row_list:
            rt = str(row.get("title") or "").strip()
            if any(rt.startswith(km) for km in key_metrics):
                rows_by_title[rt] = row.get("columns") or {}

        q_map = {"03": "1Q", "06": "2Q", "09": "3Q", "12": "4Q"}
        periods_out = []
        for col in titles:
            key = str(col.get("key") or "")
            raw_title = str(col.get("title") or key).strip().rstrip(".")
            is_cons = col.get("isConsensus") == "Y"

            m_ym = re.match(r"^(\d{4})[\.\-]?(\d{2})$", raw_title)
            if m_ym:
                yr, mo = m_ym.group(1), m_ym.group(2)
                if kind == "annual":
                    label = f"{yr}년(연간 컨센서스)" if is_cons else f"{yr}년(연간)"
                else:
                    q_tag = q_map.get(mo, f"{mo}월")
                    label = f"{yr}.{q_tag}(컨센서스)" if is_cons else f"{yr}.{q_tag}"
            else:
                if kind == "annual":
                    label = f"{raw_title}(연간 컨센서스)" if is_cons else f"{raw_title}(연간)"
                else:
                    label = f"{raw_title}(컨센서스)" if is_cons else raw_title

            entry: Dict[str, Any] = {"period": label}
            for metric_name, col_map in rows_by_title.items():
                cell = col_map.get(key) or {}
                val = cell.get("value")
                if val is not None and str(val).strip() != "":
                    entry[metric_name] = str(val).strip()
            if len(entry) > 1:
                periods_out.append(entry)
        return periods_out

    result["naver_financials"] = {
        "unit": "억 원 (비율은 %)",
        "annual": _parse_naver_fin(fin_a_data, "annual"),
        "quarter": _parse_naver_fin(fin_q_data, "quarter"),
    }

    result["deal_trends_extended"] = ext_trends if ext_trends else list(result.get("deal_trends") or [])
    result["_compare_series"] = fetch_comparison_series(
        market_name=result.get("market", "KRX"),
        peers=(result.get("themes_and_peers") or {}).get("peers"),
        count=min(220, max(60, len(df))),
    )

    return result, df
