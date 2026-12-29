"""OpenDART API collector for company overview, major shareholders, financials, and disclosures."""

from __future__ import annotations

import io
import json
import time
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import requests

import config

logger = config.setup_logger("posting_bot.dart")

DART_BASE = "https://opendart.fss.or.kr/api"


def _download_corp_code_map(retries: int = 3) -> Dict[str, str]:
    """Download latest corpCode.xml from OpenDART with retry backoff and cache to posting_bot/cache/corp_codes.json."""
    if not config.DART_API_KEY:
        return {}
    cache_file = config.CACHE_DIR / "corp_codes.json"
    last_err: Optional[str] = None
    for attempt in range(1, retries + 1):
        try:
            res = requests.get(
                f"{DART_BASE}/corpCode.xml",
                params={"crtfc_key": config.DART_API_KEY},
                timeout=20,
            )
            if res.status_code in (500, 502, 503, 504):
                last_err = f"HTTP {res.status_code}"
                if attempt < retries:
                    time.sleep(0.8 * attempt)
                    continue
                logger.warning("OpenDART corpCode.xml 다운로드 실패 (%d회 재시도 후 %s)", retries, last_err)
                return {}
            res.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(res.content)) as zf:
                xml_name = zf.namelist()[0]
                root = ET.fromstring(zf.read(xml_name))
            mapping: Dict[str, str] = {}
            rows = []
            for el in root.findall("list"):
                sc = (el.findtext("stock_code") or "").strip().upper()
                cc = (el.findtext("corp_code") or "").strip()
                if sc and cc:
                    mapping[sc] = cc
                    rows.append({"stock_code": sc, "corp_code": cc})
            if rows:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                with open(cache_file, "w", encoding="utf-8") as f:
                    json.dump(rows, f, ensure_ascii=False)
            return mapping
        except Exception as exc:
            last_err = config.mask_secrets(str(exc))
            if attempt < retries:
                time.sleep(0.8 * attempt)
                continue
            logger.warning("OpenDART corpCode.xml 다운로드 실패 (%d회 시도): %s", retries, last_err)
            return {}
    return {}


def _load_corp_code_map(force_refresh: bool = False) -> Dict[str, str]:
    """Return {stock_code(6): corp_code(8)} from bot cache, dajavata cache, or DART corpCode.xml."""
    if force_refresh:
        return _download_corp_code_map()

    # 1. Prefer bot-managed fresh cache first, then existing dajavata caches
    for candidate in (
        config.CACHE_DIR / "corp_codes.json",
        config.DEPLOY_REPO / "data" / "corp_codes.json",
        config.LOCAL_ROOT / "data" / "corp_codes.json",
    ):
        if candidate.is_file():
            try:
                with open(candidate, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, list) and data:
                    mapping = {
                        str(item.get("stock_code", "")).strip().upper(): str(item.get("corp_code", "")).strip()
                        for item in data
                        if item.get("stock_code") and item.get("corp_code")
                    }
                    if mapping:
                        return mapping
                elif isinstance(data, dict) and data:
                    return {str(k).strip().upper(): str(v).strip() for k, v in data.items()}
            except Exception as exc:
                logger.warning("corp_codes.json 로드 실패 (%s): %s", candidate, exc)

    # 2. Fallback: download from OpenDART
    return _download_corp_code_map()


def _dart_get(
    endpoint: str,
    params: Dict[str, Any],
    timeout: int = 12,
    retries: int = 3,
) -> Optional[Dict[str, Any]]:
    if not config.DART_API_KEY:
        return None
    q = {"crtfc_key": config.DART_API_KEY, **params}
    last_err: Optional[str] = None
    for attempt in range(1, retries + 1):
        try:
            r = requests.get(f"{DART_BASE}/{endpoint}", params=q, timeout=timeout)
            if r.status_code in (500, 502, 503, 504):
                last_err = f"HTTP {r.status_code}"
                if attempt < retries:
                    time.sleep(0.8 * attempt)
                    continue
                logger.warning("DART %s 조회 실패 (%d회 재시도 후 %s)", endpoint, retries, last_err)
                return None
            r.raise_for_status()
            data = r.json()
            if data.get("status") == "000":
                return data
            return None
        except Exception as exc:
            last_err = config.mask_secrets(str(exc))
            if attempt < retries:
                time.sleep(0.8 * attempt)
                continue
            logger.warning("DART %s 조회 실패 (%d회 시도): %s", endpoint, retries, last_err)
            return None
    return None


def _parse_amount(val: Any) -> Optional[int]:
    if val is None:
        return None
    s = str(val).replace(",", "").strip()
    if not s or s == "-":
        return None
    try:
        return int(float(s))
    except ValueError:
        return None


def _format_krw_eok(amount_won: Optional[int]) -> str:
    if amount_won is None:
        return "-"
    eok = amount_won / 1e8
    if abs(eok) >= 10000:
        jo = int(eok // 10000) if eok >= 0 else -int(abs(eok) // 10000)
        rem = abs(eok) % 10000
        return f"{jo:,}조 {rem:,.0f}억 원"
    return f"{eok:,.0f}억 원"


def _extract_key_accounts(rows: List[Dict[str, Any]], fs_div: str) -> Dict[str, Optional[int]]:
    """Extract revenue, operating income, net income from DART fnlttSinglAcnt rows."""
    filtered = [r for r in rows if r.get("fs_div") == fs_div]
    if not filtered:
        return {}

    def find_acc(candidates: Tuple[str, ...]) -> Optional[Dict[str, Any]]:
        for name in candidates:
            for r in filtered:
                acct = (r.get("account_nm") or "").strip()
                if acct == name:
                    return r
        for name in candidates:
            for r in filtered:
                acct = (r.get("account_nm") or "").strip()
                if name in acct:
                    return r
        return None

    rev = find_acc(("매출액", "영업수익", "수익(매출액)", "매출"))
    op = find_acc(("영업이익", "영업이익(손실)"))
    ni = find_acc(("당기순이익", "당기순이익(손실)", "분기순이익", "반기순이익"))

    def cur_val(row: Optional[Dict[str, Any]]) -> Optional[int]:
        if not row:
            return None
        return _parse_amount(row.get("thstrm_amount"))

    def prev_val(row: Optional[Dict[str, Any]]) -> Optional[int]:
        if not row:
            return None
        return _parse_amount(row.get("frmtrm_amount"))

    return {
        "revenue": cur_val(rev),
        "revenue_prev": prev_val(rev),
        "operating_profit": cur_val(op),
        "operating_profit_prev": prev_val(op),
        "net_income": cur_val(ni),
        "net_income_prev": prev_val(ni),
    }


def _collect_financials(corp_code: str, ref_date: datetime) -> Dict[str, Any]:
    """Collect latest annual + recent quarterly financials (CFS preferred, OFS fallback).
    [v202 P1-1] Quarter-aware multi-year fallback ensures Q1 (Jan-Mar) rollover never returns [].
    """
    cur_year = ref_date.year
    primary_periods = [
        (cur_year - 1, "11011", f"{cur_year - 1}년 연간"),
        (cur_year, "11013", f"{cur_year}년 1분기"),
        (cur_year, "11012", f"{cur_year}년 2분기(반기)"),
        (cur_year, "11014", f"{cur_year}년 3분기"),
    ]
    fallback_periods = [
        (cur_year - 2, "11011", f"{cur_year - 2}년 연간"),
        (cur_year - 1, "11013", f"{cur_year - 1}년 1분기"),
        (cur_year - 1, "11012", f"{cur_year - 1}년 2분기(반기)"),
        (cur_year - 1, "11014", f"{cur_year - 1}년 3분기"),
    ]
    results: List[Dict[str, Any]] = []
    seen_keys = set()
    fs_used = "CFS"

    def _fetch_period(year: int, reprt_code: str, label: str):
        nonlocal fs_used
        key = (year, reprt_code)
        if key in seen_keys:
            return None
        seen_keys.add(key)
        data = _dart_get(
            "fnlttSinglAcnt.json",
            {"corp_code": corp_code, "bsns_year": str(year), "reprt_code": reprt_code},
        )
        if not data or not data.get("list"):
            return None
        rows = data["list"]
        extracted = _extract_key_accounts(rows, "CFS")
        used = "CFS"
        if not extracted or (extracted.get("revenue") is None and extracted.get("operating_profit") is None):
            extracted = _extract_key_accounts(rows, "OFS")
            used = "OFS"
        if not extracted or (extracted.get("revenue") is None and extracted.get("operating_profit") is None):
            return None
        fs_used = used
        rev = extracted.get("revenue")
        op = extracted.get("operating_profit")
        op_prev = extracted.get("operating_profit_prev")
        ni = extracted.get("net_income")
        opm = f"{(op / rev * 100):.2f}%" if (rev and op is not None and rev != 0) else "-"
        op_yoy = "-"
        if op is not None and op_prev is not None and op_prev != 0:
            if op_prev > 0:
                yoy = (op - op_prev) / abs(op_prev) * 100
                op_yoy = f"{yoy:+.1f}%"
            elif op > 0:
                op_yoy = "흑자전환"
            else:
                op_yoy = "적자지속"
        time.sleep(0.12)
        return {
            "period": label,
            "fs_div": used,
            "revenue_won": rev,
            "revenue_text": _format_krw_eok(rev),
            "operating_profit_won": op,
            "operating_profit_text": _format_krw_eok(op),
            "opm": opm,
            "net_income_won": ni,
            "net_income_text": _format_krw_eok(ni),
            "op_yoy": op_yoy,
        }

    for year, reprt_code, label in primary_periods:
        rec = _fetch_period(year, reprt_code, label)
        if rec:
            results.append(rec)

    # Jan-Mar rollover fallback: if cur_year-1 annual or cur_year quarters are not filed yet
    if len(results) < 2:
        prior_res: List[Dict[str, Any]] = []
        for year, reprt_code, label in fallback_periods:
            rec = _fetch_period(year, reprt_code, label)
            if rec:
                prior_res.append(rec)
        results = prior_res + results

    return {"fs_basis": "K-IFRS 연결" if fs_used == "CFS" else "K-IFRS 별도", "periods": results}


def _collect_major_shareholders(corp_code: str, ref_date: datetime) -> List[Dict[str, Any]]:
    """Fetch latest major shareholder list from OpenDART (with Q1 year-rollover fallback)."""
    cur_year = ref_date.year
    for year, reprt_code in (
        (cur_year, "11014"),
        (cur_year, "11012"),
        (cur_year, "11013"),
        (cur_year - 1, "11011"),
        (cur_year - 1, "11014"),
        (cur_year - 1, "11012"),
        (cur_year - 1, "11013"),
        (cur_year - 2, "11011"),
    ):
        data = _dart_get(
            "hyslrSttus.json",
            {"corp_code": corp_code, "bsns_year": str(year), "reprt_code": reprt_code},
        )
        if data and data.get("list"):
            out = []
            for row in data["list"][:8]:
                out.append(
                    {
                        "name": row.get("nm", ""),
                        "relation": row.get("relate", ""),
                        "stock_kind": row.get("stock_knd", ""),
                        "shares": row.get("trmend_posesn_stock_co", ""),
                        "ratio_pct": row.get("trmend_posesn_stock_qota_rt", ""),
                        "bsns_year": str(year),
                        "reprt_code": reprt_code,
                    }
                )
            return out
    return []


def collect_dart_data(stock_code: str, ref_date: Optional[datetime] = None) -> Dict[str, Any]:
    """Collect OpenDART overview, shareholders, financials, and recent disclosures."""
    ref = ref_date or datetime.now()
    result: Dict[str, Any] = {
        "available": False,
        "corp_code": None,
        "overview": {},
        "major_shareholders": [],
        "financials": {"fs_basis": "", "periods": []},
        "recent_disclosures": [],
        "warnings": [],
    }

    if not config.DART_API_KEY:
        result["warnings"].append("DART_API_KEY가 설정되지 않아 OpenDART 수집을 건너뛰었습니다.")
        return result

    clean_code = stock_code.strip().upper()
    corp_map = _load_corp_code_map()
    corp_code = corp_map.get(clean_code)
    if not corp_code:
        cache_file = config.CACHE_DIR / "corp_codes.json"
        cache_stale = (not cache_file.is_file()) or ((time.time() - cache_file.stat().st_mtime) >= 86400)
        if cache_stale:
            logger.info("종목코드 %s 미등록 감지 → OpenDART corpCode.xml 최신 목록 갱신을 시도합니다.", clean_code)
            refreshed = _load_corp_code_map(force_refresh=True)
            if refreshed:
                corp_code = refreshed.get(clean_code)
    if not corp_code:
        result["warnings"].append(f"종목코드 {clean_code}에 해당하는 DART corp_code를 찾지 못했습니다.")
        return result

    result["corp_code"] = corp_code
    result["available"] = True

    # 1. Company overview
    ov = _dart_get("company.json", {"corp_code": corp_code})
    if ov:
        result["overview"] = {
            "corp_name": ov.get("corp_name", ""),
            "corp_name_eng": ov.get("corp_name_eng", ""),
            "ceo_nm": ov.get("ceo_nm", ""),
            "corp_cls": ov.get("corp_cls", ""),
            "est_dt": ov.get("est_dt", ""),
            "acc_mt": ov.get("acc_mt", ""),
            "hm_url": ov.get("hm_url", ""),
            "adres": ov.get("adres", ""),
            "induty_code": ov.get("induty_code", ""),
        }

    # 2. Major shareholders
    result["major_shareholders"] = _collect_major_shareholders(corp_code, ref)

    # 3. Financials
    result["financials"] = _collect_financials(corp_code, ref)

    # 4. Recent disclosures (last 90 days)
    bgn_de = (ref - timedelta(days=90)).strftime("%Y%m%d")
    end_de = ref.strftime("%Y%m%d")
    disc = _dart_get(
        "list.json",
        {
            "corp_code": corp_code,
            "bgn_de": bgn_de,
            "end_de": end_de,
            "page_count": "15",
        },
    )
    if disc and disc.get("list"):
        result["recent_disclosures"] = [
            {
                "date": item.get("rcept_dt", ""),
                "title": item.get("report_nm", ""),
                "filer": item.get("flr_nm", ""),
                "remark": item.get("rm", ""),
            }
            for item in disc["list"][:15]
        ]

    return result
