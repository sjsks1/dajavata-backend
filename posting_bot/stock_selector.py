"""Automatic stock selector for scheduled posting mode.

Selects unposted leading/popular Korean stocks from dajavata's existing cache
(quant_hub_cache.json -> all_stocks.json fallback), excluding already-posted
tickers, ETFs/ETNs, SPACs, and preferred shares.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Set, Tuple

import config

logger = config.setup_logger("posting_bot.selector")

KRX_CODE_RE = re.compile(r"^[0-9][0-9A-Z]{5}$")
CODE_6_RE = re.compile(r"(?<![0-9A-Za-z])(?=(?:[0-9A-Za-z]*\d){4})(\d[0-9A-Za-z]{5})(?![0-9A-Za-z])")
POST_ID_CODE_RE = re.compile(r"_(\d[0-9A-Za-z]{5})$")
TITLE_CODE_RE = re.compile(r"\((\d[0-9A-Za-z]{5})\)")
EXCLUDE_NAME_KEYWORDS = (
    "스팩",
    "SPAC",
    "ETF",
    "ETN",
    "리츠",
    "REIT",
    "액티브",
    "인버스",
    "레버리지",
    "KODEX",
    "TIGER",
    "KBSTAR",
    "RISE",
    "ACE",
    "SOL",
    "HANARO",
    "ARIRANG",
    "KOSEF",
    "TIMEFOLIO",
    "UNICORN",
    "KOACT",
    "KINDEX",
    "TREX",
    "히어로즈",
    "마이티",
)
# Brand prefixes that require a trailing space so real companies (e.g. BNK금융지주, 파워로직스) are never excluded
EXCLUDE_NAME_PREFIXES = (
    "PLUS ",
    "KIWOOM ",
    "WON ",
    "1Q ",
    "BNK ",
    "WOORI ",
    "FOCUS ",
    "VITA ",
    "SMART ",
    "파워 ",
    "마이다스 ",
    "에셋플러스 ",
    "네비게이터 ",
    "트러스톤 ",
)


def _extract_posted_codes(company_db_path: Path, cooldown_days: int = 30) -> Set[str]:
    """Return set of 6-digit stock codes already posted (within cooldown_days, or all if <=0)."""
    if not company_db_path.is_file():
        return set()
    try:
        with open(company_db_path, "r", encoding="utf-8") as f:
            db = json.load(f)
    except Exception as exc:
        logger.warning("company_db.json 읽기 실패 (%s): %s", company_db_path, exc)
        return set()

    cutoff = datetime.now() - timedelta(days=cooldown_days) if cooldown_days > 0 else None
    posted: Set[str] = set()

    for post in db.get("posts", []):
        if not isinstance(post, dict):
            continue
        if cutoff:
            d_str = str(post.get("date", ""))
            try:
                dt = datetime.strptime(d_str, "%Y-%m-%d")
                if dt < cutoff:
                    continue
            except ValueError:
                pass
        pid_str = str(post.get("id", ""))
        m_pid = POST_ID_CODE_RE.search(pid_str)
        if m_pid:
            posted.add(m_pid.group(1).upper())
        title_str = str(post.get("title", ""))
        for m in TITLE_CODE_RE.findall(title_str):
            posted.add(m.upper())
        for m in CODE_6_RE.findall(title_str):
            up = m.upper()
            if KRX_CODE_RE.fullmatch(up):
                posted.add(up)
    return posted


def _is_eligible_stock(code: str, name: str) -> bool:
    up_code = str(code or "").strip().upper()
    if not KRX_CODE_RE.fullmatch(up_code):
        return False
    # Exclude preferred shares (name ends with 우/우B/우(전환) or numeric code ending in 5/7/9 with 우)
    if name.endswith("우") or name.endswith("우B") or name.endswith("우(전환)"):
        return False
    upper = name.strip().upper()
    if any(kw in upper for kw in EXCLUDE_NAME_KEYWORDS):
        return False
    if any(upper.startswith(pref) for pref in EXCLUDE_NAME_PREFIXES):
        return False
    return True


def _extract_qh_kr_items(bucket_val: Any) -> List[Dict[str, Any]]:
    """Support both legacy list and current dict ({asOf, top, lists}) quant_hub_cache.json formats."""
    if isinstance(bucket_val, list):
        return [it for it in bucket_val if isinstance(it, dict)]
    if isinstance(bucket_val, dict):
        merged: List[Dict[str, Any]] = []
        seen_codes: Set[str] = set()
        top_list = bucket_val.get("top")
        if isinstance(top_list, list):
            for it in top_list:
                if isinstance(it, dict):
                    c = str(it.get("s") or it.get("code") or "").strip().upper()
                    if c and c not in seen_codes:
                        seen_codes.add(c)
                        merged.append(it)
        lists_obj = bucket_val.get("lists")
        if isinstance(lists_obj, dict):
            for sub in lists_obj.values():
                if not isinstance(sub, list):
                    continue
                for it in sub:
                    if isinstance(it, dict):
                        c = str(it.get("s") or it.get("code") or "").strip().upper()
                        if c and c not in seen_codes:
                            seen_codes.add(c)
                            merged.append(it)
        return merged
    return []


def pick_stocks_for_schedule(
    count: int = 1,
    cooldown_days: int = 30,
    min_market_cap_krw: float = 100_000_000_000.0,  # 1,000억 원
    company_db_path: Path | None = None,
    quant_cache_path: Path | None = None,
    all_stocks_path: Path | None = None,
) -> List[Tuple[str, str, str]]:
    """Return up to `count` tuples of (code, name, selection_reason)."""
    db_path = company_db_path or (config.DEPLOY_REPO / "data" / "company_db.json")
    qh_path = quant_cache_path or (config.DEPLOY_REPO / "data" / "quant_hub_cache.json")
    all_path = all_stocks_path or (config.DEPLOY_REPO / "data" / "all_stocks.json")

    posted = _extract_posted_codes(db_path, cooldown_days=cooldown_days)
    selected: List[Tuple[str, str, str]] = []
    seen: Set[str] = set(posted)

    # 1. Primary: quant_hub_cache.json (rising.kr -> promising.kr)
    if qh_path.is_file():
        try:
            with open(qh_path, "r", encoding="utf-8") as f:
                qh = json.load(f)
            for bucket_key, reason_label in (
                ("rising", "quant_hub 급등 초입 포착(rising.kr)"),
                ("promising", "quant_hub 낙폭과대 우량주(promising.kr)"),
            ):
                raw_kr = (qh.get(bucket_key) or {}).get("kr")
                items = _extract_qh_kr_items(raw_kr)
                if not items:
                    continue
                # Prefer larger market cap & positive daily momentum
                scored = []
                for it in items:
                    if not isinstance(it, dict):
                        continue
                    code = str(it.get("s") or it.get("code") or "").strip().upper()
                    name = str(it.get("n") or it.get("name") or "").strip()
                    mc = float(it.get("marcap") or it.get("mc") or 0.0)
                    chg = float(it.get("chg") or it.get("day1") or 0.0)
                    if code in seen or not _is_eligible_stock(code, name):
                        continue
                    if mc > 0 and mc < min_market_cap_krw:
                        continue
                    scored.append((mc, chg, code, name))
                scored.sort(key=lambda x: (x[1] > 0, x[0]), reverse=True)
                for _mc, _chg, code, name in scored:
                    if code in seen:
                        continue
                    seen.add(code)
                    selected.append((code, name, reason_label))
                    if len(selected) >= count:
                        return selected
        except Exception as exc:
            logger.warning("quant_hub_cache.json 파싱 실패: %s", exc)

    # 2. Fallback: all_stocks.json sorted by recent 1-day gain
    if all_path.is_file() and len(selected) < count:
        try:
            with open(all_path, "r", encoding="utf-8") as f:
                stocks = json.load(f)
            if isinstance(stocks, list):
                cands = []
                for it in stocks:
                    if not isinstance(it, dict):
                        continue
                    code = str(it.get("code") or "").strip()
                    name = str(it.get("name") or "").strip()
                    day1 = float(it.get("day1") or 0.0)
                    if code in seen or not _is_eligible_stock(code, name):
                        continue
                    cands.append((day1, code, name))
                cands.sort(key=lambda x: x[0], reverse=True)
                for _day1, code, name in cands:
                    if code in seen:
                        continue
                    seen.add(code)
                    selected.append((code, name, "all_stocks.json 상승 상위 폴백"))
                    if len(selected) >= count:
                        return selected
        except Exception as exc:
            logger.warning("all_stocks.json 파싱 실패: %s", exc)

    return selected
