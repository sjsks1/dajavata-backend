from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Any, Dict, List, Optional, Sequence, Tuple
import weakref
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import ipaddress
import math
import secrets
import threading
import re
import shutil
import tempfile
import http.cookiejar
import requests
from requests.adapters import HTTPAdapter as _HTTPAdapter

_FAST_HTTP_SESSION = requests.Session()
_FAST_HTTP_SESSION.cookies.set_policy(http.cookiejar.DefaultCookiePolicy(allowed_domains=[]))
_fast_adapter = _HTTPAdapter(pool_connections=24, pool_maxsize=36, max_retries=0)
_FAST_HTTP_SESSION.mount("https://", _fast_adapter)
_FAST_HTTP_SESSION.mount("http://", _fast_adapter)
_chart_swr_inflight = set()
_briefing_swr_inflight = set()
_swr_lock = threading.Lock()


try:
    from market_calendar import KRX_HOLIDAYS_2026_2027 as _KRX_HOLIDAYS_2026_2027
    from market_calendar import is_krx_market_open_kst as _cal_is_kr_open_kst
except Exception:
    _KRX_HOLIDAYS_2026_2027 = frozenset({
        "2026-12-25", "2026-12-31",
        "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09",
        "2027-03-01", "2027-05-03", "2027-05-05", "2027-05-13", "2027-06-06", "2027-07-19",
        "2027-08-15", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16",
        "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11", "2027-12-25", "2027-12-27", "2027-12-31",
    })
    _cal_is_kr_open_kst = None


def _is_kr_market_open_kst() -> bool:
    dt = now_kst()
    if _cal_is_kr_open_kst is not None:
        return bool(_cal_is_kr_open_kst(dt))
    if dt.weekday() >= 5 or dt.strftime("%Y-%m-%d") in _KRX_HOLIDAYS_2026_2027:
        return False
    hm = dt.hour * 100 + dt.minute
    return 830 <= hm <= 2015
import xml.etree.ElementTree as ET
import json
import os
import datetime
import time
import asyncio
from dotenv import load_dotenv

load_dotenv()

NOTION_TOKEN = os.getenv("NOTION_TOKEN")
NOTION_DATABASE_ID = os.getenv("NOTION_DATABASE_ID")

app = FastAPI()

background_task_ref = None

# Cache for stock list
stock_list = []

_STOCK_MARKET_MAP: Dict[str, str] = {}


def load_stocks_sync():
    global stock_list, _STOCK_MARKET_MAP
    print("Loading KRX stock list...", flush=True)
    # 1차: 로컬 all_stocks.json 캐시에서 0.01초 만에 초고속 로드 (Render 부팅 시 포트 바인딩 지연 원천 차단)
    for cand in [
        os.path.join(os.path.dirname(__file__), "data", "all_stocks.json"),
        "data/all_stocks.json",
        "dajavata_backend/data/all_stocks.json",
        "../data/all_stocks.json"
    ]:
        if os.path.exists(cand) and os.path.getsize(cand) > 1000:
            try:
                with open(cand, "r", encoding="utf-8") as f:
                    cached_stocks = json.load(f)
                if isinstance(cached_stocks, list) and len(cached_stocks) > 100:
                    stock_list = [
                        {
                            "code": str(s.get("code", "")),
                            "name": str(s.get("name", "")),
                            "market": str(s.get("market", "KRX"))
                        }
                        for s in cached_stocks if s.get("code")
                    ]
                    _STOCK_MARKET_MAP = {s["code"].upper(): s["market"].upper() for s in stock_list if s.get("code")}
                    print(f"Loaded {len(stock_list)} stocks instantly from local cache ({cand}).", flush=True)
                    return
            except Exception as ce:
                print(f"Local stock cache read warning ({cand}): {ce}", flush=True)

    # 2차: 캐시 파일이 없을 때만 네트워크 API 폴백
    try:
        from fdr_fallback import StockListing
        df = StockListing('KRX')
        for _, row in df.iterrows():
            c_str = str(row['Code'])
            m_str = str(row['Market'])
            stock_list.append({
                "code": c_str,
                "name": str(row['Name']),
                "market": m_str
            })
            _STOCK_MARKET_MAP[c_str.upper()] = m_str.upper()
        print(f"Loaded {len(stock_list)} stocks from API.", flush=True)
    except Exception as e:
        print("Failed to load stocks:", e, flush=True)

async def _render_github_actions_watchdog():
    """[v138 U-01] Render 0-MB Self-Healing Watchdog: detects GitHub Actions cron drops and dispatches workflow_dispatch."""
    pat = (os.getenv("GITHUB_PAT") or "").strip()
    if not pat:
        print("[Watchdog] GITHUB_PAT not configured; watchdog stays idle (safe no-op).", flush=True)
        return
    last_dispatch_ts = 0.0
    print("[Watchdog] Active (15m poll; dispatches update-data.yml if raw cache age > 68m in active KST window).", flush=True)
    while True:
        try:
            kst_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
            hm = kst_now.hour * 100 + kst_now.minute
            is_wd_active = (kst_now.weekday() < 5) and (832 <= hm <= 2145)
            is_we_active = (kst_now.weekday() >= 5) and ((1032 <= hm <= 1125) or (1832 <= hm <= 1925))
            if (is_wd_active or is_we_active) and (time.time() - last_dispatch_ts > 2700.0):
                def _check_and_dispatch():
                    r = _FAST_HTTP_SESSION.get(
                        f"{_GITHUB_RAW_DATA_BASE}/market_indices_cache.json",
                        timeout=6,
                        headers={"Cache-Control": "no-cache", "User-Agent": "DAJAVATA-Watchdog/1.0"},
                    )
                    if r.status_code != 200:
                        return False, f"raw_status={r.status_code}"
                    raw_obj = r.json()
                    stamp = str((raw_obj or {}).get("updated_at") or "")
                    m = re.search(r"(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})", stamp)
                    if not m:
                        return False, "unparseable_stamp"
                    kst_tz = datetime.timezone(datetime.timedelta(hours=9))
                    upd_dt = datetime.datetime(
                        int(m.group(1)), int(m.group(2)), int(m.group(3)),
                        int(m.group(4)), int(m.group(5)), tzinfo=kst_tz
                    )
                    age_min = (datetime.datetime.now(kst_tz) - upd_dt).total_seconds() / 60.0
                    if age_min <= 78.0:
                        return False, f"fresh({age_min:.1f}m)"
                    disp = _FAST_HTTP_SESSION.post(
                        "https://api.github.com/repos/sjsks1/dajavata-backend/actions/workflows/update-data.yml/dispatches",
                        json={"ref": "main"},
                        headers={
                            "Authorization": f"Bearer {pat}",
                            "Accept": "application/vnd.github+json",
                            "X-GitHub-Api-Version": "2022-11-28",
                            "User-Agent": "DAJAVATA-Watchdog/1.0",
                        },
                        timeout=8,
                    )
                    return disp.status_code in (200, 201, 204), f"dispatched(status={disp.status_code},age={age_min:.1f}m)"

                ok_disp, note = await asyncio.to_thread(_check_and_dispatch)
                if ok_disp:
                    last_dispatch_ts = time.time()
                    print(f"[Watchdog] Self-healing workflow_dispatch triggered: {note}", flush=True)
                elif note.startswith("dispatched("):
                    print(f"[Watchdog] workflow_dispatch non-2xx (check GITHUB_PAT): {note}", flush=True)
        except Exception as we:
            print(f"[Watchdog] Check warning: {type(we).__name__}", flush=True)
        await asyncio.sleep(900)


async def periodic_update():
    print("!!! periodic_update 대기 시작 (Render 포트 스캔 통과를 위해 부팅 후 180초 대기) !!!", flush=True)
    await asyncio.sleep(180)
    # Render 무료 인스턴스(512MB RAM)에서는 무거운 전체 크롤링(update_themes.py)을 GitHub Actions에 위임하되, cron 드롭 감지 워치독만 경량 가동
    if os.getenv("RENDER"):
        print("[Render Mode] Heavy batch updates are delegated to GitHub Actions; starting lightweight watchdog.", flush=True)
        await _render_github_actions_watchdog()
        return

    last_run_hour_key = None
    while True:
        try:
            kst_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
            # 평일(월=0 ~ 금=4) 08시 ~ 21시 사이 매시 15분 도달 시 또는 캐시가 55분 이상 경과 시 실행
            is_weekday_active = (kst_now.weekday() < 5) and (8 <= kst_now.hour <= 21)
            hour_key = kst_now.strftime("%Y%m%d_%H")
            should_run = False

            if is_weekday_active and kst_now.minute >= 15 and last_run_hour_key != hour_key:
                should_run = True

            # 캐시 파일 노후도 점검 (theme_cache.json 또는 quant_hub_cache.json 중 하나라도 55분 이상 경과 시 실행)
            if is_weekday_active and not should_run:
                for cand in ['data/theme_cache.json', 'dajavata_backend/data/theme_cache.json', '../data/theme_cache.json']:
                    if os.path.exists(cand) and os.path.getsize(cand) > 100:
                        age_sec = time.time() - os.path.getmtime(cand)
                        if age_sec > 3500 and last_run_hour_key != hour_key:
                            should_run = True
                        break
                if not should_run:
                    for qcand in ['data/quant_hub_cache.json', 'dajavata_backend/data/quant_hub_cache.json', '../data/quant_hub_cache.json']:
                        if os.path.exists(qcand) and os.path.getsize(qcand) > 500:
                            q_age = time.time() - os.path.getmtime(qcand)
                            if q_age > 7200 and last_run_hour_key != hour_key:
                                should_run = True
                            break

            if should_run:
                last_run_hour_key = hour_key
                print(f"[{kst_now.strftime('%Y-%m-%d %H:%M:%S')} KST] Starting scheduled background update (themes, stocks & quant hub)...", flush=True)
                from update_themes import main as update_themes_main
                await update_themes_main()
                try:
                    from update_quant_hub import main as update_quant_hub_main
                    loop = asyncio.get_running_loop()
                    await loop.run_in_executor(None, update_quant_hub_main)
                except Exception as qe:
                    print(f"[QuantHub] Background update warning: {qe}", flush=True)
                print("Periodic background update finished.", flush=True)
        except Exception as e:
            print(f"Error during periodic background update: {e}", flush=True)
        
        await asyncio.sleep(60)

@app.on_event("startup")
async def startup_event():
    global background_task_ref
    print(">>> DAJAVATA FastAPI Server Ready & Listening on Port! <<<", flush=True)
    loop = asyncio.get_running_loop()
    loop.call_later(2.0, lambda: loop.run_in_executor(None, load_stocks_sync))
    background_task_ref = asyncio.create_task(periodic_update())

app.add_middleware(GZipMiddleware, minimum_size=1000)

# [v232 P1-20] Pre-auth body size & rate-limit guard for all 11 Admin CMS POST routes (prevents Render 512MB OOM DoS)
_ADMIN_CMS_SMALL_PATHS = frozenset({
    "/api/insights/verify-admin",
    "/api/insights/delete",
    "/api/company/delete",
    "/api/learning/delete",
    "/api/books/delete",
    "/api/math/delete",
})
_ADMIN_CMS_SAVE_PATHS = frozenset({
    "/api/insights/save",
    "/api/company/save",
    "/api/learning/save",
    "/api/books/save",
    "/api/math/save",
})


@app.middleware("http")
async def _admin_cms_preauth_guard(request: Request, call_next):
    if request.method == "POST":
        path = request.url.path
        limit_bytes = 0
        if path in _ADMIN_CMS_SMALL_PATHS:
            limit_bytes = 16 * 1024
        elif path in _ADMIN_CMS_SAVE_PATHS:
            limit_bytes = 2 * 1024 * 1024
        if limit_bytes > 0:
            if path != "/api/insights/verify-admin":
                try:
                    _check_rate_limit("admin_cms", get_client_ip(request), max_req=30, window_sec=60.0)
                except HTTPException as he:
                    return Response(
                        content=json.dumps({"detail": he.detail}, ensure_ascii=False),
                        status_code=he.status_code,
                        media_type="application/json",
                    )
            cl = request.headers.get("content-length")
            if cl:
                try:
                    if int(cl) > limit_bytes:
                        return Response(
                            content='{"detail":"Request body too large"}',
                            status_code=413,
                            media_type="application/json",
                        )
                except ValueError:
                    pass
            chunks = []
            total_b = 0
            async for chunk in request.stream():
                total_b += len(chunk)
                if total_b > limit_bytes:
                    return Response(
                        content='{"detail":"Request body too large"}',
                        status_code=413,
                        media_type="application/json",
                    )
                chunks.append(chunk)
            body_bytes = b"".join(chunks)
            request._body = body_bytes
    return await call_next(request)


def _encode_cached_json_payload(data_obj: Any) -> Dict[str, Any]:
    """[v232 UP-10] Pre-serialize JSON UTF-8 bytes + weak ETag to eliminate repeat json.dumps CPU spikes."""
    raw_bytes = json.dumps(data_obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    etag = f'W/"{hashlib.sha256(raw_bytes).hexdigest()[:16]}"'
    return {"bytes": raw_bytes, "etag": etag}


def _serve_preencoded_json(request: Optional[Request], raw_bytes: bytes, etag: str, cache_control: Optional[str] = None) -> Response:
    hdrs: Dict[str, str] = {"ETag": etag}
    if cache_control:
        hdrs["Cache-Control"] = cache_control
    inm = (request.headers.get("if-none-match") or "").strip() if request is not None else ""
    if inm and (inm == etag or inm == etag.replace("W/", "") or f"W/{inm}" == etag):
        return Response(status_code=304, headers=hdrs)
    return Response(content=raw_bytes, media_type="application/json; charset=utf-8", headers=hdrs)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://dajavata.com",
        "https://www.dajavata.com",
        "https://dajavata-backend.onrender.com",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$|^https://sjsks1\.github\.io$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

_KST_TZ = datetime.timezone(datetime.timedelta(hours=9))
_JSON_IO_LOCK = threading.RLock()
_ANALYTICS_LOCK = threading.RLock()
_MEM_CACHE_LOCK = threading.RLock()
_TRADER_CLOUD_LOCK = threading.RLock()
_VALID_TICKER_RE = re.compile(r"^[A-Za-z0-9._^=-]{1,16}$")

def _validate_ticker_code(code: str) -> str:
    clean = str(code or "").strip().upper()
    if not _VALID_TICKER_RE.match(clean) or ".." in clean or clean.startswith(".") or clean.endswith("."):
        raise HTTPException(status_code=400, detail="유효하지 않은 종목 코드 형식입니다.")
    return clean

def _sanitize_ohlc_bar(o: float, h: float, l: float, c: float) -> tuple:
    """거래정지(Open/High/Low=0) 등 이상 OHLC 봉 보정"""
    if c <= 0:
        return (o, h, l, c)
    if o <= 0:
        o = c
    if h <= 0:
        h = max(o, c)
    if l <= 0:
        l = min(o, c)
    h = max(h, o, c)
    l = min(l, o, c)
    return (o, h, l, c)

def now_kst() -> datetime.datetime:
    return datetime.datetime.now(_KST_TZ)

def _write_json_atomic(path: str, payload, indent: Optional[int] = 2):
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)
    tmp_path = f"{path}.tmp.{threading.get_ident()}"
    with open(tmp_path, "w", encoding="utf-8") as f:
        if indent is None:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(payload, f, ensure_ascii=False, indent=indent)
    os.replace(tmp_path, path)

def _prune_ttl_cache(cache_dict: dict, max_size: int, ttl_sec: float = 0.0):
    with _MEM_CACHE_LOCK:
        now_ts = time.time()
        snapshot = list(cache_dict.items())
        if ttl_sec > 0:
            for k, v in snapshot:
                if isinstance(v, dict) and (now_ts - float(v.get("ts", 0)) > ttl_sec):
                    cache_dict.pop(k, None)
        if len(cache_dict) > max_size:
            snapshot = list(cache_dict.items())
            ordered = sorted(
                snapshot,
                key=lambda kv: float(kv[1].get("ts", 0)) if isinstance(kv[1], dict) else 0.0
            )
            for k, _ in ordered[:max(0, len(snapshot) - max_size)]:
                cache_dict.pop(k, None)


def _cache_set(cache_dict: dict, key, val, max_size: int, ttl_sec: float = 0.0):
    """[v160 P1-24] Thread-safe TTL cache insert + prune under _MEM_CACHE_LOCK."""
    with _MEM_CACHE_LOCK:
        cache_dict[key] = val
    _prune_ttl_cache(cache_dict, max_size=max_size, ttl_sec=ttl_sec)


_RAW_JSON_ETAG_META = {}  # [v165 P1-13 / v167 P2-11] Lightweight ETag metadata (cap=12, <2KB) separate from heavy payload dicts

def _get_raw_etag_cache(key: str):
    """[v167 P2-11] Thread-safe ETag cache lookup under _MEM_CACHE_LOCK (falls back to _RAW_JSON_ETAG_META)."""
    with _MEM_CACHE_LOCK:
        entry = _RAW_JSON_ETAG_CACHE.get(key)
        if entry is not None:
            return {"ts": float(entry.get("ts") or 0.0), "etag": entry.get("etag") or "", "data": entry.get("data")}
        meta = _RAW_JSON_ETAG_META.get(key)
        if meta is not None:
            return {"ts": float(meta.get("ts") or 0.0), "etag": meta.get("etag") or "", "data": None}
        return None


def _touch_raw_etag_ts(key: str, ts_val: float):
    """[v167 P2-11] Thread-safe timestamp touch on HTTP 304 under _MEM_CACHE_LOCK."""
    with _MEM_CACHE_LOCK:
        if key in _RAW_JSON_ETAG_CACHE and isinstance(_RAW_JSON_ETAG_CACHE[key], dict):
            _RAW_JSON_ETAG_CACHE[key]["ts"] = ts_val
        if key in _RAW_JSON_ETAG_META and isinstance(_RAW_JSON_ETAG_META[key], dict):
            _RAW_JSON_ETAG_META[key]["ts"] = ts_val


def _set_raw_etag_cache(key: str, ts_val: float, etag_val: str, data_val):
    """[v153 P0-07 / U-04 / v165 P1-13] Lock-protected hard-capped ETag cache (cap=3 on Render 512MB, 4 locally) + 12-slot lightweight ETag metadata."""
    cap = 3 if os.getenv("RENDER") else 4
    with _MEM_CACHE_LOCK:
        _RAW_JSON_ETAG_META[key] = {"ts": ts_val, "etag": etag_val or ""}
        if len(_RAW_JSON_ETAG_META) > 12:
            old_m = sorted(_RAW_JSON_ETAG_META.items(), key=lambda kv: float((kv[1] or {}).get("ts", 0.0)))[:len(_RAW_JSON_ETAG_META) - 12]
            for mk, _ in old_m:
                _RAW_JSON_ETAG_META.pop(mk, None)
        # [v242 S14] Never store data=None tombstones in the 3-slot Render cache (metadata already lives in _RAW_JSON_ETAG_META)
        if data_val is None:
            _RAW_JSON_ETAG_CACHE.pop(key, None)
        else:
            _RAW_JSON_ETAG_CACHE[key] = {"ts": ts_val, "etag": etag_val or "", "data": data_val}
            if len(_RAW_JSON_ETAG_CACHE) > cap:
                oldest = sorted(_RAW_JSON_ETAG_CACHE.items(), key=lambda kv: float((kv[1] or {}).get("ts", 0.0)))[:len(_RAW_JSON_ETAG_CACHE) - cap]
                for rk, _ in oldest:
                    _RAW_JSON_ETAG_CACHE.pop(rk, None)

def fetch_block_children(block_id: str) -> list:
    """블록의 하위 블록(children)을 전부 가져온다 (페이지네이션 포함)."""
    headers = {
        "Authorization": f"Bearer {NOTION_TOKEN}",
        "Notion-Version": "2022-06-28",
    }
    results = []
    cursor = None
    while True:
        url = f"https://api.notion.com/v1/blocks/{block_id}/children?page_size=100"
        if cursor:
            url += f"&start_cursor={cursor}"
        r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=8)
        r.raise_for_status()
        data = r.json()
        results.extend(data.get("results", []))
        if not data.get("has_more"):
            break
        cursor = data.get("next_cursor")
    return results

def rich_text_to_str(rich_text: list) -> str:
    return "".join([t.get("plain_text", "") for t in rich_text])

def render_block(block) -> Optional[dict]:
    """블록 하나를 프론트에서 그리기 쉬운 딕셔너리로 변환."""
    block_type = block.get("type")
    block_data = block.get(block_type, {})
    
    if block_type == "image":
        image_obj = block_data.get("file") or block_data.get("external") or {}
        url = image_obj.get("url", "")
        caption = rich_text_to_str(block_data.get("caption", []))
        if not url:
            return None
        return {"type": "image", "url": url, "caption": caption}
        
    if block_type == "table":
        rows = fetch_block_children(block.get("id"))
        table_rows = []
        for row in rows:
            cells = row.get("table_row", {}).get("cells", [])
            table_rows.append([rich_text_to_str(cell) for cell in cells])
        if not table_rows:
            return None
        has_header = block_data.get("has_column_header", False)
        return {"type": "table", "rows": table_rows, "has_header": has_header}
        
    if block_type in ("heading_1", "heading_2", "heading_3"):
        text = rich_text_to_str(block_data.get("rich_text", []))
        if not text:
            return None
        return {"type": "heading", "level": int(block_type[-1]), "text": text}
        
    if block_type == "bulleted_list_item":
        text = rich_text_to_str(block_data.get("rich_text", []))
        if not text:
            return None
        return {"type": "bulleted_list_item", "text": text}
        
    if block_type == "numbered_list_item":
        text = rich_text_to_str(block_data.get("rich_text", []))
        if not text:
            return None
        return {"type": "numbered_list_item", "text": text}
        
    if block_type == "divider":
        return {"type": "divider"}
        
    # paragraph 등 나머지는 일반 텍스트로 처리
    text = rich_text_to_str(block_data.get("rich_text", []))
    if not text:
        return None
    return {"type": "paragraph", "text": text}

def get_page_blocks(page_id: str) -> list:
    """페이지 본문을 블록(문단/제목/표/이미지) 리스트로 가져온다."""
    try:
        blocks = fetch_block_children(page_id)
        rendered = [render_block(b) for b in blocks]
        return [b for b in rendered if b]
    except Exception as e:
        print(f"Error fetching page blocks for {page_id}: {e}")
        return []

INSIGHTS_DB_PATH = os.path.join(os.path.dirname(__file__), "data", "insights_db.json")

# 관리자 PIN SHA-256 단방향 해시 ([v152 P2-12] Render 운영 환경에서는 env 미설정 시 공개 기본 해시 폴백 차단)
DEFAULT_ADMIN_PIN_HASH = "131927c002782b5d68ee2f9519ff55a72f9b969b9afaf37cc39127486d01af2e"
env_pin = os.getenv("ADMIN_PIN")
env_pin_hash = os.getenv("ADMIN_PIN_HASH")
if env_pin:
    TARGET_ADMIN_PIN_HASH = hashlib.sha256(env_pin.encode("utf-8")).hexdigest()
elif env_pin_hash:
    TARGET_ADMIN_PIN_HASH = env_pin_hash.strip()
elif os.getenv("RENDER"):
    TARGET_ADMIN_PIN_HASH = ""
else:
    TARGET_ADMIN_PIN_HASH = DEFAULT_ADMIN_PIN_HASH

# 서버 측 무차별 대입(Brute-force) 방어 상태 저장소 (IP별 5회 실패 시 5분 차단)
ADMIN_AUTH_ATTEMPTS = {}

# 인증 완료된 1회용 세션 토큰 저장소 (유효시간 4시간)
ACTIVE_ADMIN_TOKENS = {}
_ADMIN_AUTH_LOCK = threading.Lock()

def get_client_ip(request: Request) -> str:
    """프록시(Cloudflare / Render) 환경을 고려한 스푸핑 불가 클라이언트 실제 IP 추출"""
    # [v134 P0-4 / v215 B3 / v242 S08] Trust CF-Connecting-IP ONLY when explicitly behind Cloudflare proxy (TRUST_CLOUDFLARE_PROXY=1); direct Render origin uses verified X-Forwarded-For
    if os.getenv("TRUST_CLOUDFLARE_PROXY") == "1":
        cf_ip = request.headers.get("cf-connecting-ip") or request.headers.get("true-client-ip")
        if cf_ip:
            cf_clean = cf_ip.strip()
            try:
                ipaddress.ip_address(cf_clean)
                return cf_clean
            except ValueError:
                pass
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parts = [p.strip() for p in forwarded.split(",") if p.strip()]
        if parts:
            # 우측 끝의 사설/루프백 프록시 홉은 스킵하되, 단일 외부 홉만 남으면 해당 IP 반환 ([v234 B26] 표준 ipaddress 검증)
            for candidate in reversed(parts):
                try:
                    ip_obj = ipaddress.ip_address(candidate)
                    if not (ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved):
                        return candidate
                except ValueError:
                    continue
            return parts[-1]
    return request.client.host if request.client else "unknown"

def verify_pin_secure(input_pin: str) -> bool:
    if not input_pin or not TARGET_ADMIN_PIN_HASH:
        return False
    input_hash = hashlib.sha256(input_pin.encode("utf-8")).hexdigest()
    return hmac.compare_digest(input_hash, TARGET_ADMIN_PIN_HASH)

# 관리자 세션 토큰 서명용 독립 시크릿 (환경변수 우선, 미설정 시 부팅 시점 256비트 무작위 생성 — PIN 해시와 분리)
ADMIN_SESSION_SECRET = os.getenv("ADMIN_SESSION_SECRET") or secrets.token_hex(32)


def _sign_admin_token(exp_ts: int, nonce: str) -> str:
    msg = f"{exp_ts}.{nonce}".encode("utf-8")
    key = hashlib.sha256(f"dajavata_tok_v2:{ADMIN_SESSION_SECRET}".encode("utf-8")).digest()
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:32]

def issue_admin_token(ttl_seconds: int = 4 * 3600) -> str:
    now_ts = int(time.time())
    exp_ts = now_ts + ttl_seconds
    nonce = secrets.token_hex(12)
    sig = _sign_admin_token(exp_ts, nonce)
    token = f"{exp_ts}.{nonce}.{sig}"
    with _ADMIN_AUTH_LOCK:
        # 만료 토큰 정리 후 메모리에도 기록
        for k, exp in list(ACTIVE_ADMIN_TOKENS.items()):
            if now_ts >= exp:
                ACTIVE_ADMIN_TOKENS.pop(k, None)
        if len(ACTIVE_ADMIN_TOKENS) > 100:
            ACTIVE_ADMIN_TOKENS.clear()
        ACTIVE_ADMIN_TOKENS[token] = float(exp_ts)
    return token

def is_authorized_admin(token: Optional[str] = None, pin: Optional[str] = None) -> bool:
    """세션 토큰(메모리 + 서버 재시작 내성 HMAC 무상태 토큰) 기반 관리자 인가 확인 (비로그인 라우트 PIN 직접 대입 차단)"""
    now = time.time()
    if token:
        with _ADMIN_AUTH_LOCK:
            if token in ACTIVE_ADMIN_TOKENS:
                if now < ACTIVE_ADMIN_TOKENS[token]:
                    return True
                else:
                    ACTIVE_ADMIN_TOKENS.pop(token, None)
        # Stateless HMAC-SHA256 토큰 검증 (Render 슬립/재시작 후에도 4시간 유효)
        parts = str(token).split(".")
        if len(parts) == 3:
            try:
                exp_ts = int(parts[0])
                nonce, sig = parts[1], parts[2]
                if now < exp_ts and len(nonce) >= 16:
                    expected_sig = _sign_admin_token(exp_ts, nonce)
                    if hmac.compare_digest(expected_sig, sig):
                        return True
            except Exception:
                pass
    return False

import html as _html_lib

_PUBLIC_RATE_BUCKETS: Dict[str, Dict[str, List[float]]] = {}
_PUBLIC_RATE_LOCK = threading.Lock()
_LIKE_DEDUP_SET: Dict[str, float] = {}
_UNLIKE_DEDUP_SET: Dict[str, float] = {}
_IMPORT_DEDUP_SET: Dict[str, float] = {}


def _check_rate_limit(bucket: str, client_ip: str, max_req: int, window_sec: float) -> None:
    """IP별 슬라이딩 윈도우 레이트 리밋 (공개 쓰기/AI 엔드포인트 남용 방어)"""
    ip_key = str(client_ip or "unknown")[:64]
    now = time.time()
    cutoff = now - window_sec
    with _PUBLIC_RATE_LOCK:
        bmap = _PUBLIC_RATE_BUCKETS.setdefault(bucket, {})
        if len(bmap) > 2000:
            # 오래된 IP 버킷 정리 + [v152 P2-11] 분산 IP 폭주 시 하드 상한 유지
            stale_ips = [k for k, ts_list in bmap.items() if not ts_list or ts_list[-1] < cutoff]
            for k in stale_ips:
                bmap.pop(k, None)
            if len(bmap) > 2000:
                oldest = sorted(bmap.items(), key=lambda kv: kv[1][-1] if kv[1] else 0.0)[:len(bmap) - 1600]
                for k, _ in oldest:
                    bmap.pop(k, None)
        arr = [t for t in bmap.get(ip_key, []) if t >= cutoff]
        if len(arr) >= max_req:
            bmap[ip_key] = arr
            raise HTTPException(status_code=429, detail="요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.")
        arr.append(now)
        bmap[ip_key] = arr


def sanitize_html_content(raw_html: str) -> str:
    """Stored XSS 방어를 위한 위험 태그·프로토콜·이벤트 핸들러 수렴 반복 살균 ([v136 P1-16 / v153 P0-06] 엔티티·NUL·data 화이트리스트·UI 위장 차단)"""
    if not raw_html:
        return ""
    # [v153 P0-06] Neutralize NUL-split event handlers (on\x00error=...) first, then map remaining NUL/controls to spaces so src=x\x00onerror= separates cleanly
    cleaned = re.sub(r'(?<=[\s/"\'`])o\x00*n[\x00a-z0-9_-]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|`[^`]*`|[^\s>]+)', '', str(raw_html), flags=re.IGNORECASE)
    cleaned = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]+', ' ', cleaned)

    def _decode_all_entities(s: str) -> str:
        # [v239 F02] Normalize HTML5 numeric character references including arbitrary leading zeros (&#x0000003a;, &#00000058;)
        s2 = re.sub(r'&#[xX]0*([0-9a-fA-F]+);?', lambda m: chr(min(int(m.group(1), 16), 0x10FFFF)), s)
        s2 = re.sub(r'&#0*([0-9]+);?', lambda m: chr(min(int(m.group(1), 10), 0x10FFFF)), s2)
        return _html_lib.unescape(s2)

    def _scrub_uri_attr(m):
        attr = m.group(1)
        val = (
            m.group(2) if m.group(2) is not None else (
                m.group(3) if m.group(3) is not None else (
                    m.group(4) if m.group(4) is not None else (m.group(5) or "")
                )
            )
        )
        # Also decode 2-hex-digit semicolon-less entities (e.g. &#x3aalert) & reject leading raw numeric entities
        val_2hex = re.sub(r'&#[xX]([0-9a-fA-F]{2});?', lambda hm: chr(int(hm.group(1), 16)), val)
        for cand_raw in (val, val_2hex):
            decoded = re.sub(r'[\x00-\x20]+', '', _decode_all_entities(cand_raw)).lower()
            if decoded.startswith(("javascript:", "vbscript:", "livescript:", "mocha:", "//", "/\\", "\\\\")):
                return f'{attr}="#"'
            if decoded.startswith("data:"):
                if not re.match(r'^data:image/(?:png|jpe?g|gif|webp);base64,', decoded):
                    return f'{attr}="#"'
        if re.match(r'^\s*&#', val):
            return f'{attr}="#"'
        return m.group(0)

    def _scrub_style_attr(m):
        val = m.group(1) if m.group(1) is not None else (m.group(2) if m.group(2) is not None else (m.group(3) or ""))
        dec = _decode_all_entities(val).lower()
        # [v178 B-27] Strip CSS comments and reject backslash hex escapes to block UI-spoofing bypasses
        if "\\" in dec:
            return ''
        dec_nc = re.sub(r'/\*.*?\*/', '', dec, flags=re.S)
        if re.search(r'expression\s*\(|url\s*\(|javascript:|vbscript:|data:|position\s*:\s*fixed|@import|behavior\s*:', dec_nc):
            return ''
        return m.group(0)

    # 최대 6회 수렴 루프로 <scr<iframe>ipt> 등 중첩 태그 재조립 우회를 원천 차단 ([v152 P2-12] 미수렴 시 잔여 <> 강제 이스케이프)
    converged = False
    for _ in range(6):
        prev = cleaned
        # 1. 위험 블록 태그(내용 포함) 제거
        cleaned = re.sub(
            r'<\s*(script|iframe|object|embed|applet|svg|math|form|style|textarea|title|noscript|template)[^>]*>.*?<\s*/\s*\1\s*>',
            '',
            cleaned,
            flags=re.IGNORECASE | re.DOTALL,
        )
        # 2. 닫히지 않은 위험/메타 단일 태그 제거 ([v239 F02] EOF 미닫힘 태그 <script ... 도 차단)
        cleaned = re.sub(
            r'<\s*/?\s*(script|iframe|object|embed|applet|svg|math|form|style|meta|base|link|input|button|textarea|template)[^>]*(?:>|$)',
            '',
            cleaned,
            flags=re.IGNORECASE,
        )
        # 3. 인라인 이벤트 핸들러 및 위험 srcdoc 속성 제거
        cleaned = re.sub(r'(?<=[\s/"\'`])on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|`[^`]*`|[^\s>]+)', '', cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r'(?<=[\s/"\'`])srcdoc\s*=\s*(?:"[^"]*"|\'[^\']*\'|`[^`]*`|[^\s>]+)', '', cleaned, flags=re.IGNORECASE)
        # 4. 위험 URI 스킴 무력화 (poster/srcset/background/ping 및 백틱 따옴표 포함)
        cleaned = re.sub(
            r'\b(href|src|action|formaction|xlink:href|poster|srcset|background|ping)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|`([^`]*)`|([^\s>]+))',
            _scrub_uri_attr,
            cleaned,
            flags=re.IGNORECASE,
        )
        # 5. 위험 인라인 style (position:fixed UI 위장 / expression / url(javascript:)) 차단
        cleaned = re.sub(
            r'(?<=[\s/"\'`])style\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))',
            _scrub_style_attr,
            cleaned,
            flags=re.IGNORECASE,
        )
        if cleaned == prev:
            converged = True
            break
    if not converged:
        cleaned = cleaned.replace("<", "&lt;").replace(">", "&gt;")
    return cleaned

def sanitize_insight_post(post: dict) -> dict:
    """칼럼 데이터 내 텍스트/HTML 및 블록 XSS 살균"""
    if not isinstance(post, dict):
        return post
    post["title"] = sanitize_html_content(str(post.get("title", ""))).strip()
    if "summary" in post and post.get("summary") is not None:
        post["summary"] = sanitize_html_content(str(post.get("summary") or "")).strip()
    if isinstance(post.get("quick_scan"), dict):
        qs_clean = dict(post["quick_scan"])
        for qk in ("highlight", "summary"):
            if qk in qs_clean and qs_clean[qk] is not None:
                qs_clean[qk] = sanitize_html_content(str(qs_clean[qk])).strip()
        post["quick_scan"] = qs_clean
    blocks = post.get("blocks", [])
    if isinstance(blocks, list):
        sanitized_blocks = []
        for b in blocks:
            if not isinstance(b, dict):
                continue
            b_copy = dict(b)
            if "text" in b_copy:
                raw_text = b_copy.get("text")
                if raw_text is not None and str(raw_text).strip() not in ("None", "null"):
                    b_copy["text"] = sanitize_html_content(str(raw_text))
                elif raw_text is None:
                    b_copy["text"] = ""
            if "caption" in b_copy and b_copy.get("caption") is not None:
                b_copy["caption"] = sanitize_html_content(str(b_copy.get("caption") or "")).strip()
            if "rows" in b_copy and isinstance(b_copy.get("rows"), list):
                b_copy["rows"] = [
                    [sanitize_html_content(str(cell or "")).strip() for cell in row]
                    for row in b_copy["rows"] if isinstance(row, list)
                ]
            if "html" in b_copy:
                raw_html = b_copy.get("html")
                if raw_html is not None and str(raw_html).strip() not in ("None", "null", ""):
                    b_copy["html"] = sanitize_html_content(str(raw_html))
                else:
                    b_copy.pop("html", None)
            if "url" in b_copy:
                url_str = str(b_copy["url"]).strip()
                is_safe_rel = (
                    url_str.startswith(("data/", "/data/", "./data/", "images/", "/images/", "assets/", "/assets/"))
                    and ".." not in url_str
                    and ":" not in url_str
                )
                is_safe_data_img = bool(re.match(r"^data:image/(?:png|jpe?g|gif|webp);base64,", url_str, flags=re.IGNORECASE))
                if not (url_str.startswith("http://") or url_str.startswith("https://") or is_safe_data_img or is_safe_rel):
                    b_copy["url"] = ""
                else:
                    b_copy["url"] = url_str
            sanitized_blocks.append(b_copy)
        post["blocks"] = sanitized_blocks
    return post

def load_local_insights_db():
    """로컬 insights_db.json에서 칼럼 목록을 즉각 로드 (0ms 초고속 캐시)"""
    if os.path.exists(INSIGHTS_DB_PATH):
        try:
            with open(INSIGHTS_DB_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data and isinstance(data.get("posts"), list):
                    return data
        except Exception as e:
            print(f"Error loading insights_db.json: {e}")
    return None

def save_local_insights_db(data):
    """insights_db.json에 칼럼 데이터를 안전하게 원자적 저장 및 3개 디렉터리 동기화"""
    with _JSON_IO_LOCK:
        _write_json_atomic(INSIGHTS_DB_PATH, data, indent=2)
        try:
            root_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "insights_db.json"))
            dist_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "insights_db.json"))
            for target_p in [root_data_path, dist_data_path]:
                if os.path.exists(os.path.dirname(target_p)):
                    _write_json_atomic(target_p, data, indent=2)
        except Exception as sync_e:
            print(f"Error syncing insights_db: {sync_e}")

@app.get("/api/insights")
def get_insights():
    # 1. 자체 관리자 DB(insights_db.json)가 존재하면 0ms 즉시 반환!
    cached = load_local_insights_db()
    if cached:
        return cached

    # 2. 로컬 DB가 아직 없을 경우 노션 API Fallback
    if not NOTION_TOKEN or not NOTION_DATABASE_ID:
        return {"posts": []}
    
    try:
        url = f"https://api.notion.com/v1/databases/{NOTION_DATABASE_ID}/query"
        headers = {
            "Authorization": f"Bearer {NOTION_TOKEN}",
            "Notion-Version": "2022-06-28",
            "Content-Type": "application/json"
        }
        data = {
            "sorts": [
                {
                    "timestamp": "created_time",
                    "direction": "descending"
                }
            ]
        }
        r = _FAST_HTTP_SESSION.post(url, headers=headers, json=data, timeout=8)
        r.raise_for_status()
        response = r.json()
        
        posts = []
        for page in response.get("results", []):
            props = page.get("properties", {})
            title = "Untitled"
            for k, v in props.items():
                if v.get("type") == "title":
                    title_arr = v.get("title", [])
                    if title_arr:
                        title = title_arr[0].get("plain_text", "Untitled")
                    break
            
            blocks = get_page_blocks(page.get("id"))
            
            created_at = page.get("created_time", "").split("T")[0]
            for k, v in props.items():
                if v.get("type") == "date":
                    date_obj = v.get("date")
                    if date_obj and date_obj.get("start"):
                        created_at = date_obj.get("start")
                    break

            posts.append({
                "id": page.get("id"),
                "title": title,
                "blocks": blocks,
                "date": created_at
            })
            
        result = {"posts": posts}
        save_local_insights_db(result)
        return result
    except Exception as e:
        print(f"Notion API Error: {e}")
        return {"posts": []}

class AdminVerifyRequest(BaseModel):
    pin: str

class AdminSavePostRequest(BaseModel):
    pin: Optional[str] = None
    token: Optional[str] = None
    post: dict

class AdminDeletePostRequest(BaseModel):
    pin: Optional[str] = None
    token: Optional[str] = None
    id: str

@app.post("/api/insights/verify-admin")
def verify_admin(req: AdminVerifyRequest, request: Request):
    ip = get_client_ip(request)
    now = time.time()
    
    with _ADMIN_AUTH_LOCK:
        # 1. IP 기반 무차별 대입(Brute-force) 락아웃 검사
        attempt = ADMIN_AUTH_ATTEMPTS.get(ip, {"fails": 0, "lockout_until": 0.0})
        if now < attempt["lockout_until"]:
            remain = int(attempt["lockout_until"] - now)
            raise HTTPException(
                status_code=429, 
                detail=f"비밀번호 연속 5회 오류로 차단되었습니다. {remain}초 후 다시 시도해주세요."
            )
            
        # 오래된 시도 기록 정리 (메모리 무한 증가 방지 — [v152 P2-11] 하드 상한 500개 유지)
        if len(ADMIN_AUTH_ATTEMPTS) > 300:
            for k, v in list(ADMIN_AUTH_ATTEMPTS.items()):
                last_ts = float(v.get("last_ts", 0.0))
                if now >= v.get("lockout_until", 0.0) and (v.get("fails", 0) == 0 or (now - last_ts > 3600.0)):
                    ADMIN_AUTH_ATTEMPTS.pop(k, None)
            if len(ADMIN_AUTH_ATTEMPTS) > 500:
                oldest = sorted(ADMIN_AUTH_ATTEMPTS.items(), key=lambda kv: float(kv[1].get("last_ts", 0.0)))[:len(ADMIN_AUTH_ATTEMPTS) - 300]
                for k, _ in oldest:
                    ADMIN_AUTH_ATTEMPTS.pop(k, None)

        # 2. PIN 해시 비교
        if verify_pin_secure(req.pin):
            ADMIN_AUTH_ATTEMPTS[ip] = {"fails": 0, "lockout_until": 0.0, "last_ts": now}
            pin_ok = True
        else:
            pin_ok = False
            fails = attempt["fails"] + 1
            if fails >= 5:
                ADMIN_AUTH_ATTEMPTS[ip] = {"fails": 0, "lockout_until": now + 300.0, "last_ts": now}
                raise HTTPException(
                    status_code=429, 
                    detail="비밀번호를 5회 연속 잘못 입력하여 5분간 입력이 제한됩니다."
                )
            else:
                ADMIN_AUTH_ATTEMPTS[ip] = {"fails": fails, "lockout_until": 0.0, "last_ts": now}
                raise HTTPException(
                    status_code=401, 
                    detail=f"PIN 번호가 일치하지 않습니다. (실패 {fails}/5회)"
                )

    if pin_ok:
        token = issue_admin_token(4 * 3600)
        return {"success": True, "token": token, "message": "Admin authenticated"}

@app.post("/api/insights/save")
def save_insight_post(req: AdminSavePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")
    
    post = req.post
    if not post or not post.get("title"):
        raise HTTPException(status_code=400, detail="Title is required")

    post = sanitize_insight_post(post)

    with _JSON_IO_LOCK:
        db = load_local_insights_db() or {"posts": []}
        posts = db.get("posts", [])

        post_id = post.get("id")
        if not post_id:
            post_id = f"post_{int(time.time())}"
            post["id"] = post_id

        existing_idx = next((i for i, p in enumerate(posts) if str(p.get("id")) == str(post_id)), -1)
        if existing_idx >= 0:
            posts[existing_idx] = post
        else:
            posts.insert(0, post)

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_insights_db(db)

    return {"success": True, "post": post, "total": len(posts)}

@app.post("/api/insights/delete")
def delete_insight_post(req: AdminDeletePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")

    with _JSON_IO_LOCK:
        db = load_local_insights_db() or {"posts": []}
        posts = db.get("posts", [])
        posts = [p for p in posts if str(p.get("id")) != str(req.id)]

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_insights_db(db)

    return {"success": True, "deleted_id": req.id, "total": len(posts)}

# ==============================================================================
# 기업 개요 및 차트 분석 전용 독립 DB & API (자체 CMS & 3-디렉터리 동기화)
# ==============================================================================
COMPANY_DB_PATH = os.path.join(os.path.dirname(__file__), "data", "company_db.json")

def load_local_company_db() -> Dict[str, Any]:
    """로컬 company_db.json에서 기업개요/차트분석 목록을 즉각 로드 (0ms 초고속 캐시)"""
    if os.path.exists(COMPANY_DB_PATH):
        try:
            with open(COMPANY_DB_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data and isinstance(data.get("posts"), list):
                    return data
        except Exception as e:
            print(f"Error loading company_db.json: {e}")
    return {"posts": []}

def save_local_company_db(data):
    """company_db.json에 기업개요 데이터를 안전하게 원자적 저장 및 3개 디렉터리 동기화"""
    with _JSON_IO_LOCK:
        _write_json_atomic(COMPANY_DB_PATH, data, indent=2)
        try:
            root_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "company_db.json"))
            dist_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "company_db.json"))
            for target_p in [root_data_path, dist_data_path]:
                if os.path.exists(os.path.dirname(target_p)):
                    _write_json_atomic(target_p, data, indent=2)
        except Exception as sync_e:
            print(f"Error syncing company_db: {sync_e}")

@app.get("/api/company")
def get_company():
    return load_local_company_db()

@app.post("/api/company/save")
def save_company_post(req: AdminSavePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")
    
    post = req.post
    if not post or not post.get("title"):
        raise HTTPException(status_code=400, detail="Title is required")

    post = sanitize_insight_post(post)

    with _JSON_IO_LOCK:
        db = load_local_company_db()
        posts = db.get("posts", [])

        post_id = post.get("id")
        if not post_id:
            post_id = f"comp_{int(time.time())}"
            post["id"] = post_id

        existing_idx = next((i for i, p in enumerate(posts) if str(p.get("id")) == str(post_id)), -1)
        if existing_idx >= 0:
            posts[existing_idx] = post
        else:
            posts.insert(0, post)

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_company_db(db)

    return {"success": True, "post": post, "total": len(posts)}

@app.post("/api/company/delete")
def delete_company_post(req: AdminDeletePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")

    with _JSON_IO_LOCK:
        db = load_local_company_db()
        posts = db.get("posts", [])
        posts = [p for p in posts if str(p.get("id")) != str(req.id)]
        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_company_db(db)

    return {"success": True, "deleted_id": req.id, "total": len(posts)}

# ==============================================================================
# 학습 자료 (Learning Hub) 전용 독립 DB & API (노션 완전 분리)
# ==============================================================================
LEARNING_DB_PATH = os.path.join(os.path.dirname(__file__), "data", "learning_db.json")

def load_local_learning_db() -> Dict[str, Any]:
    """로컬 learning_db.json에서 학습 자료 목록을 즉각 로드 (0ms 초고속 캐시)"""
    if os.path.exists(LEARNING_DB_PATH):
        try:
            with open(LEARNING_DB_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data and isinstance(data.get("posts"), list):
                    return data
        except Exception as e:
            print(f"Error loading learning_db.json: {e}")
    return {"posts": []}

def save_local_learning_db(data):
    """learning_db.json에 학습 자료 데이터를 안전하게 원자적 저장 및 3개 디렉터리 동기화"""
    with _JSON_IO_LOCK:
        _write_json_atomic(LEARNING_DB_PATH, data, indent=2)
        try:
            root_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "learning_db.json"))
            dist_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "learning_db.json"))
            for target_p in [root_data_path, dist_data_path]:
                if os.path.exists(os.path.dirname(target_p)):
                    _write_json_atomic(target_p, data, indent=2)
        except Exception as sync_e:
            print(f"Error syncing learning_db: {sync_e}")

@app.get("/api/learning")
def get_learning():
    return load_local_learning_db()

@app.post("/api/learning/save")
def save_learning_post(req: AdminSavePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")
    
    post = req.post
    if not post or not post.get("title"):
        raise HTTPException(status_code=400, detail="Title is required")

    post = sanitize_insight_post(post)

    with _JSON_IO_LOCK:
        db = load_local_learning_db()
        posts = db.get("posts", [])

        post_id = post.get("id")
        if not post_id:
            post_id = f"learn_{int(time.time())}"
            post["id"] = post_id

        existing_idx = next((i for i, p in enumerate(posts) if str(p.get("id")) == str(post_id)), -1)
        if existing_idx >= 0:
            posts[existing_idx] = post
        else:
            posts.insert(0, post)

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_learning_db(db)

    return {"success": True, "post": post, "total": len(posts)}

@app.post("/api/learning/delete")
def delete_learning_post(req: AdminDeletePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")

    with _JSON_IO_LOCK:
        db = load_local_learning_db()
        posts = db.get("posts", [])
        posts = [p for p in posts if str(p.get("id")) != str(req.id)]

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_learning_db(db)

    return {"success": True, "deleted_id": req.id, "total": len(posts)}

# ==============================================================================
# 투자 아카이브 (투자 서재 · 북리뷰) 전용 독립 DB & API (+ /api/math 하위호환 별칭)
# ==============================================================================
BOOKS_DB_PATH = os.path.join(os.path.dirname(__file__), "data", "books_db.json")
MATH_DB_PATH = os.path.join(os.path.dirname(__file__), "data", "math_db.json")

def _sanitize_book_meta(meta):
    """도서 북리뷰 메타데이터 안전 정제 (XSS 차단 + 수치 범위 보정)"""
    if not isinstance(meta, dict):
        return None
    allowed_cats = {"stock", "economy", "realestate", "mindset"}
    allowed_tools = {"", "scanner", "quant", "risk", "market-note", "themes"}
    cat = str(meta.get("bookCategory") or meta.get("category") or "stock").strip().lower()
    if cat not in allowed_cats:
        cat = "stock"
    tool = str(meta.get("linkedTool") or "").strip().lower()
    if tool not in allowed_tools:
        tool = ""
    raw_rating = meta.get("rating")
    try:
        rating_val = round(min(5.0, max(1.0, float(raw_rating))), 1) if raw_rating not in (None, "") else 5.0
    except Exception:
        rating_val = 5.0
    def _clean_plain(val, limit):
        txt = sanitize_html_content(str(val or ""))
        txt = re.sub(r"<[^>]+>", "", txt).strip()
        return txt[:limit]

    clean = {
        "bookTitle": _clean_plain(meta.get("bookTitle"), 140),
        "bookAuthor": _clean_plain(meta.get("bookAuthor"), 100),
        "bookCategory": cat,
        "rating": rating_val,
        "oneLiner": _clean_plain(meta.get("oneLiner"), 240),
        "targetReader": _clean_plain(meta.get("targetReader"), 160),
        "linkedTool": tool,
    }
    return clean

def load_local_books_db() -> Dict[str, Any]:
    """로컬 books_db.json에서 투자 서재 · 북리뷰 목록을 즉각 로드"""
    if os.path.exists(BOOKS_DB_PATH):
        try:
            with open(BOOKS_DB_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data and isinstance(data.get("posts"), list):
                    return data
        except Exception as e:
            print(f"Error loading books_db.json: {e}")
    return {"posts": []}

def save_local_books_db(data):
    """books_db.json에 북리뷰 데이터를 안전하게 원자적 저장 및 3개 디렉터리 동기화"""
    with _JSON_IO_LOCK:
        _write_json_atomic(BOOKS_DB_PATH, data, indent=2)
        try:
            root_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "books_db.json"))
            dist_data_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "books_db.json"))
            for target_p in [root_data_path, dist_data_path]:
                if os.path.exists(os.path.dirname(target_p)):
                    _write_json_atomic(target_p, data, indent=2)
        except Exception as sync_e:
            print(f"Error syncing books_db: {sync_e}")

def load_local_math_db():
    """구 수학 자료실 DB 하위호환 로더 (books_db 우선 반환)"""
    return load_local_books_db()

def save_local_math_db(data):
    """구 수학 자료실 DB 하위호환 세이버"""
    save_local_books_db(data)

@app.get("/api/books")
def get_book_posts():
    return load_local_books_db()

@app.post("/api/books/save")
def save_book_post(req: AdminSavePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")

    post = req.post
    if not post or not post.get("title"):
        raise HTTPException(status_code=400, detail="Title is required")

    raw_book_meta = post.get("book_meta") if isinstance(post, dict) else None
    post = sanitize_insight_post(post)
    if raw_book_meta is not None:
        post["book_meta"] = _sanitize_book_meta(raw_book_meta)

    with _JSON_IO_LOCK:
        db = load_local_books_db()
        posts = db.get("posts", [])

        post_id = post.get("id")
        if not post_id:
            post_id = f"book_{int(time.time())}"
            post["id"] = post_id

        existing_idx = next((i for i, p in enumerate(posts) if str(p.get("id")) == str(post_id)), -1)
        if existing_idx >= 0:
            posts[existing_idx] = post
        else:
            posts.insert(0, post)

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_books_db(db)

    return {"success": True, "post": post, "total": len(posts)}

@app.post("/api/books/delete")
def delete_book_post(req: AdminDeletePostRequest):
    if not is_authorized_admin(token=req.token):
        raise HTTPException(status_code=403, detail="Unauthorized")

    with _JSON_IO_LOCK:
        db = load_local_books_db()
        posts = db.get("posts", [])
        posts = [p for p in posts if str(p.get("id")) != str(req.id)]

        db["posts"] = posts
        db["updated_at"] = now_kst().isoformat()
        save_local_books_db(db)

    return {"success": True, "deleted_id": req.id, "total": len(posts)}

@app.get("/api/math")
def get_math_posts():
    return load_local_books_db()

@app.post("/api/math/save")
def save_math_post(req: AdminSavePostRequest):
    return save_book_post(req)

@app.post("/api/math/delete")
def delete_math_post(req: AdminDeletePostRequest):
    return delete_book_post(req)

def is_valid_num(val):
    if val is None:
        return False
    try:
        f = float(val)
        return not (math.isnan(f) or math.isinf(f))
    except Exception:
        return False

def fetch_stock_data(symbol: str, count: int = 300):
    """[v232 P1-19 / v235 S12] Pure-Python Naver fchart OHLCV loader (zero pandas/numpy RSS overhead on Render 512MB; catches upstream errors cleanly)."""
    url = f"https://fchart.stock.naver.com/sise.nhn?symbol={symbol}&timeframe=day&count={count}&requestType=0"
    try:
        res = _FAST_HTTP_SESSION.get(url, timeout=5)
        res.raise_for_status()
        root = ET.fromstring(res.text)
    except (requests.RequestException, ET.ParseError) as exc:
        raise HTTPException(status_code=503, detail="차트 데이터 일시 지연") from exc
    items = root.findall('.//item')
    if not items:
        return None

    rows = []
    for item in items:
        val = (item.attrib.get('data') or '').split('|')
        if len(val) < 6:
            continue
        raw_d = val[0].strip()
        iso_d = f"{raw_d[:4]}-{raw_d[4:6]}-{raw_d[6:8]}" if len(raw_d) == 8 and raw_d.isdigit() else raw_d
        try:
            rows.append({
                'Date': iso_d,
                'Open': float(val[1]),
                'High': float(val[2]),
                'Low': float(val[3]),
                'Close': float(val[4]),
                'Volume': float(val[5]),
            })
        except (ValueError, TypeError):
            continue
    if not rows:
        return None
    rows.sort(key=lambda r: r['Date'])
    return rows


def compute_hts_rsi(closes: List[float], period: int = 14) -> List[Optional[float]]:
    """Pure-Python Wilder RSI matching pandas ewm(alpha=1/period, min_periods=period, adjust=False)."""
    n = len(closes)
    out: List[Optional[float]] = [None] * n
    if n <= period:
        return out
    alpha = 1.0 / float(period)
    avg_u: Optional[float] = None
    avg_d: Optional[float] = None
    valid_cnt = 0
    for i in range(1, n):
        delta = closes[i] - closes[i - 1]
        u = delta if delta > 0.0 else 0.0
        d = -delta if delta < 0.0 else 0.0
        if avg_u is None or avg_d is None:
            avg_u = u
            avg_d = d
        else:
            avg_u = (1.0 - alpha) * avg_u + alpha * u
            avg_d = (1.0 - alpha) * avg_d + alpha * d
        valid_cnt += 1
        if valid_cnt >= period:
            if avg_d == 0.0:
                out[i] = 100.0 if (avg_u or 0.0) > 0.0 else None
            else:
                rs = (avg_u or 0.0) / avg_d
                out[i] = 100.0 - (100.0 / (1.0 + rs))
    return out


def _rolling_sma(vals: Sequence[Optional[float]], window: int) -> List[Optional[float]]:
    n = len(vals)
    out: List[Optional[float]] = [None] * n
    for i in range(window - 1, n):
        seg = vals[i - window + 1:i + 1]
        if any(v is None for v in seg):
            continue
        out[i] = sum(float(v) for v in seg if v is not None) / float(window)
    return out


def _rolling_std_ddof1(vals: List[float], window: int, means: List[Optional[float]]) -> List[Optional[float]]:
    n = len(vals)
    out: List[Optional[float]] = [None] * n
    if window < 2:
        return out
    denom = float(window - 1)
    for i in range(window - 1, n):
        m = means[i]
        if m is None:
            continue
        ss = 0.0
        for j in range(i - window + 1, i + 1):
            diff = vals[j] - m
            ss += diff * diff
        out[i] = math.sqrt(ss / denom)
    return out


_smc_chart_cache = {}


@app.get("/api/chart/smc")
def get_smc_data(request: Request, symbol: str):
    _check_rate_limit("chart_smc", get_client_ip(request), max_req=25, window_sec=60.0)
    symbol = _validate_ticker_code(symbol)
    now_smc = time.time()
    with _MEM_CACHE_LOCK:
        hit_smc = _smc_chart_cache.get(symbol)
        if hit_smc and (now_smc - float(hit_smc.get("ts", 0)) < 300.0):
            return hit_smc["data"]
    with _get_chart_key_lock(f"smc:{symbol}"):
        now_smc = time.time()
        with _MEM_CACHE_LOCK:
            hit_smc = _smc_chart_cache.get(symbol)
            if hit_smc and (now_smc - float(hit_smc.get("ts", 0)) < 300.0):
                return hit_smc["data"]
        rows = fetch_stock_data(symbol, count=300)
        if not rows:
            raise HTTPException(status_code=404, detail="Stock not found")

        dates = [r['Date'] for r in rows]
        closes: List[float] = [float(r['Close']) for r in rows]
        ohlc = [[r['Open'], r['Close'], r['Low'], r['High']] for r in rows]
        volumes = [r['Volume'] for r in rows]

        ma20 = _rolling_sma(closes, 20)
        ma60 = _rolling_sma(closes, 60)
        std20 = _rolling_std_ddof1(closes, 20, ma20)
        bb_up = [(m + 2.0 * s) if (m is not None and s is not None) else None for m, s in zip(ma20, std20)]
        bb_low = [(m - 2.0 * s) if (m is not None and s is not None) else None for m, s in zip(ma20, std20)]
        rsi = compute_hts_rsi(closes, period=14)
        rsi_ma = _rolling_sma(rsi, 9)

        buy_signals = []
        sell_signals = []
        for idx in range(1, len(rows)):
            r_cur, r_prev = rsi[idx], rsi[idx - 1]
            m_cur, m_prev = rsi_ma[idx], rsi_ma[idx - 1]
            if r_cur is None or r_prev is None or m_cur is None or m_prev is None:
                continue
            if r_cur < 60.0 and r_cur > m_cur and r_prev <= m_prev:
                buy_signals.append({'coord': [dates[idx], rows[idx]['Low']], 'value': 'Buy', 'rsi': r_cur})
            if r_cur > 60.0 and r_cur < m_cur and r_prev >= m_prev:
                sell_signals.append({'coord': [dates[idx], rows[idx]['High']], 'value': 'Sell', 'rsi': r_cur})

        smc_payload = {
            "dates": dates,
            "ohlc": ohlc,
            "volumes": volumes,
            "ma20": ma20,
            "ma60": ma60,
            "bb_up": bb_up,
            "bb_low": bb_low,
            "rsi": rsi,
            "rsi_ma": rsi_ma,
            "buy_signals": buy_signals,
            "sell_signals": sell_signals,
            "symbol": symbol,
        }
        with _MEM_CACHE_LOCK:
            _smc_chart_cache[symbol] = {"ts": now_smc, "data": smc_payload}
        _prune_ttl_cache(_smc_chart_cache, max_size=80 if os.getenv("RENDER") else 200, ttl_sec=300.0)
        return smc_payload

def get_zigzags(df, pct_change=0.15):
    zigzags = []
    last_high = df['High'].iloc[0]
    last_low = df['Low'].iloc[0]
    last_high_idx = 0
    last_low_idx = 0
    mode = 1 
    
    for i in range(1, len(df)):
        if mode == 1:
            if df['High'].iloc[i] > last_high:
                last_high = df['High'].iloc[i]
                last_high_idx = i
            elif df['Close'].iloc[i] < last_high * (1 - pct_change):
                zigzags.append({'index': last_high_idx, 'type': 'high', 'val': last_high})
                mode = -1
                last_low = df['Low'].iloc[i]
                last_low_idx = i
        else:
            if df['Low'].iloc[i] < last_low:
                last_low = df['Low'].iloc[i]
                last_low_idx = i
            elif df['Close'].iloc[i] > last_low * (1 + pct_change):
                zigzags.append({'index': last_low_idx, 'type': 'low', 'val': last_low})
                mode = 1
                last_high = df['High'].iloc[i]
                last_high_idx = i
                
    if mode == 1:
        zigzags.append({'index': last_high_idx, 'type': 'high', 'val': last_high})
    else:
        zigzags.append({'index': last_low_idx, 'type': 'low', 'val': last_low})
        
    return zigzags

# --- Theme calculation logic ([v241 V18] Verified active KRX ETFs; removed delisted/mismapped tickers) ---
THEME_ETF_MAP = {
    "2차전지": "305540",      # TIGER 2차전지테마
    "반도체 장비": "091160",   # KODEX 반도체
    "의료AI": "483020",       # KIWOOM 의료AI
    "로봇": "445290",        # KODEX 로봇액티브
    "우주항공": "0207G0",     # SOL 우주항공밸류체인
    "바이오/제약": "143860",   # TIGER 헬스케어
    "IT": "139260",         # TIGER IT
    "자동차": "091180",       # KODEX 자동차
    "건설": "117700",       # KODEX 건설
    "엔터테인먼트": "228810",  # TIGER 미디어컨텐츠
}

def calculate_rsi_for_theme(df, period=14):
    if df is None or len(df) < 2:
        return None
    period = min(period, len(df) - 1)
    delta = df['Close'].diff()
    gain = (delta.where(delta > 0, 0)).rolling(window=period, min_periods=1).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(window=period, min_periods=1).mean()
    rs = gain / loss
    rsi = 100 - (100 / (1 + rs))
    rsi = rsi.fillna(50)
    return rsi.iloc[-1]

def calculate_theme_metrics():
    """
    Fetches data using FinanceDataReader (No API Key Required) and calculates metrics for the frontend table.
    """
    import pandas as pd
    import FinanceDataReader as fdr
    results = []
    
    # Fetch 3 years of data
    start_date = (datetime.datetime.today() - datetime.timedelta(days=1095)).strftime("%Y-%m-%d")
    
    for s_name, ticker in THEME_ETF_MAP.items():
        try:
            # Fetch data from Naver Finance / KRX
            df = fdr.DataReader(ticker, start=start_date)
            if df is None or df.empty:
                continue
                
            # Reset index to make 'Date' a column if it's the index
            if df.index.name == 'Date':
                df = df.reset_index()
                
            # Ensure required columns exist
            if 'Close' not in df.columns:
                continue
                
            # Get latest close
            latest = df.iloc[-1]
            latest_price = latest['Close']
            
            # Calculate metrics
            day1_price = df.iloc[-2]['Close'] if len(df) >= 2 else latest_price
            day3_price = df.iloc[-4]['Close'] if len(df) >= 4 else day1_price
            
            day1_change = (latest_price - day1_price) / day1_price * 100
            day3_change = (latest_price - day3_price) / day3_price * 100
            
            # 52 weeks (approx 252 trading days)
            df_52w = df.tail(252)
            high_52w = df_52w['Close'].max()
            low_52w = df_52w['Close'].min()
            
            high_52w_pct = (latest_price - low_52w) / low_52w * 100 if low_52w > 0 else 0
            low_52w_pct = (latest_price - high_52w) / high_52w * 100 if high_52w > 0 else 0
            neglect_52w = int(100 - ((latest_price - low_52w) / (high_52w - low_52w) * 100)) if high_52w != low_52w else 50
            
            # 3 years (approx 756 trading days)
            high_3y = df['Close'].max()
            low_3y = df['Close'].min()
            
            high_3y_pct = (latest_price - low_3y) / low_3y * 100 if low_3y > 0 else 0
            low_3y_pct = (latest_price - high_3y) / high_3y * 100 if high_3y > 0 else 0
            neglect_3y = int(100 - ((latest_price - low_3y) / (high_3y - low_3y) * 100)) if high_3y != low_3y else 50
            
            # RSI
            rsi_d = calculate_rsi_for_theme(df, period=14)
            
            # Resample needs datetime index
            if 'Date' in df.columns:
                df_time = df.set_index('Date')
            else:
                df_time = df
                
            df_w = df_time.resample('W').last()
            rsi_w = calculate_rsi_for_theme(df_w, period=14)
            
            df_m = df_time.resample('ME').last()
            rsi_m = calculate_rsi_for_theme(df_m, period=14)
            
            # Expected Return (Mock logic based on neglect index or RSI)
            exp_return = max(0, neglect_52w * 1.5 - (rsi_d if rsi_d else 50) * 0.5)
            
            results.append({
                "name": s_name,
                "desc": f"{s_name} 관련 펀드(ETF: {ticker}) 성과입니다.",
                "day1": f"{day1_change:+.2f}%",
                "day1Pos": bool(day1_change >= 0),
                "day3": f"{day3_change:+.2f}%",
                "day3Pos": bool(day3_change >= 0),
                "high52": f"{high_52w_pct:+.1f}%",
                "high52Pos": bool(high_52w_pct >= 0),
                "low52": f"{low_52w_pct:+.1f}%",
                "low52Pos": bool(low_52w_pct >= 0),
                "neglect52": str(neglect_52w),
                "high3y": f"{high_3y_pct:+.1f}%",
                "high3yPos": bool(high_3y_pct >= 0),
                "low3y": f"{low_3y_pct:+.1f}%",
                "low3yPos": bool(low_3y_pct >= 0),
                "neglect3y": str(neglect_3y),
                "expReturn": f"{exp_return:.0f}%",
                "rsi_d": f"{rsi_d:.1f}" if is_valid_num(rsi_d) else "-",
                "rsi_w": f"{rsi_w:.1f}" if is_valid_num(rsi_w) else "-",
                "rsi_m": f"{rsi_m:.1f}" if is_valid_num(rsi_m) else "-",
                "update": now_kst().strftime("%m.%d")
            })
        except Exception as e:
            print(f"Error processing {s_name}: {e}")
            continue
            
    return results

def sanitize(obj):
    if isinstance(obj, dict):
        return {k: sanitize(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [sanitize(v) for v in obj]
    elif isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
        return None
    return obj

_live_naver_theme_cache: Dict[str, Any] = {"time": 0.0, "map": {}}

def fetch_live_naver_theme_rankings():
    """네이버 금융 실시간 테마 등락률을 0.4초 내에 조회 (3분 메모리 캐시)"""
    now_ts = time.time()
    if _live_naver_theme_cache["map"] and (now_ts - _live_naver_theme_cache["time"] < 180):
        return _live_naver_theme_cache["map"]

    theme_map = {}
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
    cursor = None
    try:
        for _ in range(4):
            url = "https://stock.naver.com/api/stockSecurity/rankings/v2/domestic/themes?sortType=changeRate&size=100&period=daily"
            if cursor:
                url += f"&cursor={cursor}"
            res = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=3)
            if res.status_code != 200:
                break
            data = res.json()
            items = data.get("items", [])
            if not items:
                break
            for idx, item in enumerate(items):
                t_name = item.get("name")
                t_code = str(item.get("code", ""))
                try:
                    chg = float(item.get("changeRate", 0))
                except Exception:
                    chg = 0.0
                if t_name:
                    theme_map[t_name] = {"code": t_code, "day1Pos": chg}
            cursor = data.get("cursor")
            if not cursor:
                break
        if theme_map:
            _live_naver_theme_cache["map"] = theme_map
            _live_naver_theme_cache["time"] = now_ts
    except Exception as e:
        print(f"[Live Theme Overlay] Error: {e}")
    return theme_map

def get_effective_kst_slot(file_kst_dt):
    """
    [v242 S25] KRX 실거래일(주말 + 공휴일 제외) 기준 08:15 ~ 20:15 매시 15분 정기 슬롯과 파일 수정 시각 중 최신값 산출
    """
    kst_tz = datetime.timezone(datetime.timedelta(hours=9))
    now_kst = datetime.datetime.now(kst_tz)
    slot_dt = file_kst_dt

    def _prev_krx_trading_day(d_start: datetime.date) -> datetime.date:
        d_cur = d_start - datetime.timedelta(days=1)
        for _ in range(14):
            if d_cur.weekday() < 5 and d_cur.strftime("%Y-%m-%d") not in _KRX_HOLIDAYS_2026_2027:
                return d_cur
            d_cur -= datetime.timedelta(days=1)
        return d_cur

    today_is_trading = (
        now_kst.weekday() < 5
        and now_kst.strftime("%Y-%m-%d") not in _KRX_HOLIDAYS_2026_2027
    )
    if today_is_trading:
        if now_kst.hour > 20 or (now_kst.hour == 20 and now_kst.minute >= 15):
            candidate_slot = now_kst.replace(hour=20, minute=15, second=0, microsecond=0)
        elif now_kst.hour > 8 or (now_kst.hour == 8 and now_kst.minute >= 15):
            target_hr = now_kst.hour if now_kst.minute >= 15 else (now_kst.hour - 1)
            candidate_slot = now_kst.replace(hour=target_hr, minute=15, second=0, microsecond=0)
        else:
            prev_d = _prev_krx_trading_day(now_kst.date())
            candidate_slot = datetime.datetime(prev_d.year, prev_d.month, prev_d.day, 20, 15, 0, tzinfo=kst_tz)
    else:
        prev_d = _prev_krx_trading_day(now_kst.date())
        candidate_slot = datetime.datetime(prev_d.year, prev_d.month, prev_d.day, 20, 15, 0, tzinfo=kst_tz)

    if candidate_slot > slot_dt:
        slot_dt = candidate_slot
    return slot_dt

_themes_response_cache: Dict[str, Any] = {"ts": 0.0, "data": None, "etag_seed": None}
_themes_refresh_lock = threading.Lock()
_themes_bg_inflight = False


def _format_themes_payload(raw_themes: list, effective_dt: datetime.datetime) -> dict:
    update_str = effective_dt.strftime("%m.%d %H:%M")
    updated_iso = effective_dt.strftime("%Y-%m-%d %H:%M:%S")
    formatted_themes = []
    for t in raw_themes:
        d1 = t.get('day1Pos')
        d3 = t.get('day3Pos')
        h52 = t.get('high52')
        l52 = t.get('low52')
        n52 = t.get('neglect52')
        h3y = t.get('high3y')
        l3y = t.get('low3y')
        n3y = t.get('neglect3y')
        exp = t.get('expReturn')
        formatted_themes.append({
            "name": t.get("name", ""),
            "theme_id": t.get("theme_id", ""),
            "desc": f"{t.get('name', '')} 테마 구성종목 평균 데이터입니다.",
            "day1": f"{d1:+.2f}%" if is_valid_num(d1) else "-",
            "day1Pos": bool(d1 >= 0) if is_valid_num(d1) else True,
            "day3": f"{d3:+.2f}%" if is_valid_num(d3) else "-",
            "day3Pos": bool(d3 >= 0) if is_valid_num(d3) else True,
            "high52": f"{h52:+.1f}%" if is_valid_num(h52) else "-",
            "high52Pos": bool(h52 >= 0) if is_valid_num(h52) else True,
            "low52": f"{l52:+.1f}%" if is_valid_num(l52) else "-",
            "low52Pos": bool(l52 >= 0) if is_valid_num(l52) else True,
            "neglect52": f"{n52:.0f}" if is_valid_num(n52) else "-",
            "high3y": f"{h3y:+.1f}%" if is_valid_num(h3y) else "-",
            "high3yPos": bool(h3y >= 0) if is_valid_num(h3y) else True,
            "low3y": f"{l3y:+.1f}%" if is_valid_num(l3y) else "-",
            "low3yPos": bool(l3y >= 0) if is_valid_num(l3y) else True,
            "neglect3y": f"{n3y:.0f}" if is_valid_num(n3y) else "-",
            "expReturn": f"{exp:.0f}%" if is_valid_num(exp) else "-",
            "rsi_d": "-",
            "rsi_w": "-",
            "rsi_m": "-",
            "update": update_str,
            "score": t.get("score", 100)
        })
    return {"themes": sanitize(formatted_themes), "updated_at": updated_iso}


def _trigger_themes_bg_refresh(raw_themes_snapshot: list, kst_dt: datetime.datetime):
    global _themes_bg_inflight
    if _themes_bg_inflight:
        return
    if not _themes_refresh_lock.acquire(blocking=False):
        return
    _themes_bg_inflight = True

    def _worker():
        global _themes_bg_inflight
        try:
            items = [dict(t) for t in raw_themes_snapshot]
            live_map = fetch_live_naver_theme_rankings()
            if live_map:
                for t in items:
                    t_name = t.get("name", "")
                    if t_name in live_map:
                        t["day1Pos"] = live_map[t_name]["day1Pos"]
                        if not t.get("theme_id") and live_map[t_name]["code"]:
                            t["theme_id"] = live_map[t_name]["code"]
                items.sort(key=lambda x: x.get("day1Pos") if x.get("day1Pos") is not None else -999, reverse=True)
                # [v138 P2-05 / v150 P1-21] Only advance effective timestamp when live_map actually succeeded & refresh ETag seed
                eff_dt = get_effective_kst_slot(kst_dt)
                live_payload = _format_themes_payload(items, eff_dt)
                _themes_response_cache["data"] = live_payload
                _themes_response_cache["etag_seed"] = _themes_payload_etag_seed(live_payload)
                _themes_response_cache["ts"] = time.time()
            else:
                # [v153 P1-21] Preserve existing warm live payload on transient Naver failure & retry in exactly 60s (180 - 120)
                if _themes_response_cache["data"] is not None:
                    _themes_response_cache["ts"] = time.time() - 120.0
                else:
                    fb_payload = _format_themes_payload(items, kst_dt)
                    _themes_response_cache["data"] = fb_payload
                    _themes_response_cache["etag_seed"] = _themes_payload_etag_seed(fb_payload)
                    _themes_response_cache["ts"] = time.time() - 120.0
        except Exception as e:
            print(f"[Themes SWR BG] warning: {e}")
        finally:
            _themes_bg_inflight = False
            try:
                _themes_refresh_lock.release()
            except Exception:
                pass

    try:
        threading.Thread(target=_worker, daemon=True).start()
    except Exception:
        _themes_bg_inflight = False
        try:
            _themes_refresh_lock.release()
        except Exception:
            pass


def _make_weak_etag(tag_seed: str) -> str:
    clean = str(tag_seed or "").strip().replace('"', "")
    if not clean:
        return ""
    return f'W/"{hashlib.md5(clean.encode("utf-8")).hexdigest()[:16]}"'


def _match_etag_304(request: Optional[Request], response: Response, tag_seed: str):
    etag = _make_weak_etag(tag_seed)
    if not etag:
        return None
    response.headers["ETag"] = etag
    if request is not None:
        inm = str(request.headers.get("if-none-match") or "").strip()
        if inm and (inm == etag or inm.replace("W/", "") == etag.replace("W/", "")):
            return Response(status_code=304, headers={"ETag": etag, "Cache-Control": response.headers.get("Cache-Control", "public, max-age=30")})
    return None


def _themes_payload_etag_seed(payload) -> str:
    """[v149 P1-23] Deterministic full-payload fingerprint so any theme value/count/timestamp change yields a distinct ETag."""
    try:
        raw = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str)
        return f"themes:{hashlib.sha256(raw.encode('utf-8')).hexdigest()[:24]}"
    except Exception:
        if isinstance(payload, dict):
            th_list = payload.get("themes") if isinstance(payload.get("themes"), list) else []
            return f"themes:{len(th_list)}:{payload.get('updated_at', '')}"
        return f"themes:{len(payload) if isinstance(payload, list) else 0}"


@app.get("/api/themes")
def get_themes(request: Request, response: Response):
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=60"
    now_t = time.time()
    if _themes_response_cache["data"] is not None and (now_t - _themes_response_cache["ts"] < 180.0):
        cached_th = _themes_response_cache["data"]
        tag_seed = _themes_response_cache.get("etag_seed") or _themes_payload_etag_seed(cached_th)
        _themes_response_cache["etag_seed"] = tag_seed
        # [v240 UP-09] Pre-encoded UTF-8 bytes + Weak ETag on warm /api/themes hits (saves 0.1-CPU json.dumps)
        enc_th = _themes_response_cache.get("encoded")
        if not enc_th or enc_th.get("seed") != tag_seed:
            enc_th = _encode_cached_json_payload(cached_th)
            enc_th["seed"] = tag_seed
            _themes_response_cache["encoded"] = enc_th
        return _serve_preencoded_json(request, enc_th["bytes"], enc_th["etag"], cache_control="public, max-age=30, stale-while-revalidate=60")
    cache_candidates = [
        'data/theme_cache.json',
        '../data/theme_cache.json',
        'dajavata_backend/data/theme_cache.json',
        os.path.join(os.path.dirname(__file__), 'data', 'theme_cache.json'),
        os.path.join(os.path.dirname(__file__), '..', 'data', 'theme_cache.json'),
    ]

    # [v140 P0-07] Render [skip ci] 환경에서도 GitHub Raw 최신 theme_cache.json을 ETag로 5분 주기 비차단 조회
    raw_list_seed = None
    try:
        raw_entry = _get_raw_etag_cache("theme_cache.json")
        if raw_entry and raw_entry.get("data") is not None and (now_t - float(raw_entry.get("ts") or 0) < 300.0):
            raw_list_seed = raw_entry.get("data")
        else:
            hdrs = {"User-Agent": "DAJAVATA-Backend/1.0"}
            if raw_entry and raw_entry.get("etag") and raw_entry.get("data") is not None:
                hdrs["If-None-Match"] = raw_entry["etag"]
            rr = _FAST_HTTP_SESSION.get(f"{_GITHUB_RAW_DATA_BASE}/theme_cache.json", headers=hdrs, timeout=3)
            if rr.status_code == 304 and raw_entry and raw_entry.get("data") is not None:
                _touch_raw_etag_ts("theme_cache.json", now_t)
                raw_list_seed = raw_entry.get("data")
            elif rr.status_code == 200:
                parsed_th = rr.json()
                if isinstance(parsed_th, list) and len(parsed_th) > 0:
                    _set_raw_etag_cache("theme_cache.json", now_t, rr.headers.get("ETag") or "", parsed_th)
                    raw_list_seed = parsed_th
    except Exception:
        fb_entry = _get_raw_etag_cache("theme_cache.json")
        if fb_entry and fb_entry.get("data") is not None:
            raw_list_seed = fb_entry.get("data")

    if isinstance(raw_list_seed, list) and len(raw_list_seed) > 0:
        kst_tz = datetime.timezone(datetime.timedelta(hours=9))
        seed_dt = datetime.datetime.now(kst_tz)
        try:
            raw_upd = str((raw_list_seed[0] or {}).get("update") or "").strip()
            m_upd = re.search(r"(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})", raw_upd)
            if m_upd:
                seed_dt = datetime.datetime(
                    int(m_upd.group(1)), int(m_upd.group(2)), int(m_upd.group(3)),
                    int(m_upd.group(4)), int(m_upd.group(5)), tzinfo=kst_tz
                )
            else:
                # [v150 P1-22] Also parse update_themes.py's "%m.%d %H:%M" format (with Jan-1 year-roll guard)
                m_short = re.match(r"^(\d{1,2})\.(\d{1,2})\s+(\d{2}):(\d{2})", raw_upd)
                if m_short:
                    mm, dd, hh, mi = int(m_short.group(1)), int(m_short.group(2)), int(m_short.group(3)), int(m_short.group(4))
                    yr = seed_dt.year - (1 if (mm > seed_dt.month and seed_dt.month <= 2) else 0)
                    seed_dt = datetime.datetime(yr, mm, dd, hh, mi, tzinfo=kst_tz)
        except Exception:
            pass
        # [v152 P1-11] 이미 살아있는 실시간 웜 캐시(<30분)는 구버전 GitHub Raw 시드로 덮어쓰지 않고 warming=True로 백그라운드 갱신
        if _themes_response_cache["data"] is not None and (now_t - _themes_response_cache["ts"] < 1800.0):
            _trigger_themes_bg_refresh(raw_list_seed, seed_dt)
            response.headers["Cache-Control"] = "no-store"
            return {**_themes_response_cache["data"], "warming": True}
        seed_payload = _format_themes_payload(raw_list_seed, seed_dt)
        # [v237 R12] Mark cold-boot seed immediately stale (now - 180s) so warming retries never lock on stale ETag
        _themes_response_cache["ts"] = now_t - 180.0
        _themes_response_cache["data"] = seed_payload
        _themes_response_cache["etag_seed"] = _themes_payload_etag_seed(seed_payload)
        _trigger_themes_bg_refresh(raw_list_seed, seed_dt)
        response.headers["Cache-Control"] = "no-store"
        return {**seed_payload, "warming": True}

    # 1. theme_cache.json 파일 후보군 중 가장 최신 파일 우선 검증 ([v138 P1-02] 비차단 SWR 즉시응답)
    existing_caches = [f for f in cache_candidates if os.path.exists(f) and os.path.getsize(f) > 10]
    existing_caches.sort(key=lambda x: os.path.getmtime(x), reverse=True)
    for cache_file in existing_caches:
        try:
            mtime = os.path.getmtime(cache_file)
            kst_tz = datetime.timezone(datetime.timedelta(hours=9))
            kst_dt = datetime.datetime.fromtimestamp(mtime, tz=kst_tz)

            with open(cache_file, 'r', encoding='utf-8') as f:
                raw_themes = json.load(f)

            if raw_themes and len(raw_themes) > 0:
                effective_dt = get_effective_kst_slot(kst_dt)
                needs_live_sync = (effective_dt > kst_dt) or (time.time() - mtime > 1200)
                if needs_live_sync:
                    # [v138 P1-02/P2-05] Serve existing cache immediately with honest file timestamp + warming=True while BG refreshes
                    seed_payload = _themes_response_cache["data"] or _format_themes_payload(raw_themes, kst_dt)
                    _trigger_themes_bg_refresh(raw_themes, kst_dt)
                    response.headers["Cache-Control"] = "no-store"
                    return {**seed_payload, "warming": True}

                payload_out = _format_themes_payload(raw_themes, kst_dt)
                tag_seed = _themes_payload_etag_seed(payload_out)
                _themes_response_cache["ts"] = time.time()
                _themes_response_cache["data"] = payload_out
                _themes_response_cache["etag_seed"] = tag_seed
                not_mod = _match_etag_304(request, response, tag_seed)
                if not_mod is not None:
                    return not_mod
                return payload_out
        except Exception as e:
            print(f"[Themes] Error reading {cache_file}:", e)
                
    # 2. theme_details.json 기반 실시간 복구 Fallback
    detail_candidates = [
        'data/theme_details.json',
        '../data/theme_details.json',
        'dajavata_backend/data/theme_details.json',
        os.path.join(os.path.dirname(__file__), 'data', 'theme_details.json'),
        os.path.join(os.path.dirname(__file__), '..', 'data', 'theme_details.json'),
    ]
    existing_details = [f for f in detail_candidates if os.path.exists(f) and os.path.getsize(f) > 10]
    existing_details.sort(key=lambda x: os.path.getmtime(x), reverse=True)
    for detail_file in existing_details:
            try:
                mtime = os.path.getmtime(detail_file)
                kst_dt = datetime.datetime.fromtimestamp(mtime, tz=datetime.timezone(datetime.timedelta(hours=9)))
                update_str = kst_dt.strftime("%m.%d %H:%M")
                updated_iso = kst_dt.strftime("%Y-%m-%d %H:%M:%S")
                with open(detail_file, 'r', encoding='utf-8') as f:
                    theme_details_map = json.load(f)
                if theme_details_map and len(theme_details_map) > 0:
                    formatted_themes = []
                    # [v237 R20] Pure-Python mean avoids ~100MB pandas/numpy RSS spike on Render 512MB fallback
                    def _col_mean(rows, col):
                        vals = []
                        for row in rows:
                            v = row.get(col) if isinstance(row, dict) else None
                            if isinstance(v, (int, float)) and not isinstance(v, bool) and not math.isnan(v) and not math.isinf(v):
                                vals.append(float(v))
                        return (sum(vals) / len(vals)) if vals else 0.0
                    for t_name, stocks in theme_details_map.items():
                        if not stocks:
                            continue
                        d1 = _col_mean(stocks, 'day1')
                        d3 = _col_mean(stocks, 'day3')
                        h52 = _col_mean(stocks, 'high52')
                        l52 = _col_mean(stocks, 'low52')
                        n52 = _col_mean(stocks, 'neglect52')
                        h3y = _col_mean(stocks, 'high3y')
                        l3y = _col_mean(stocks, 'low3y')
                        n3y = _col_mean(stocks, 'neglect3y')
                        exp = _col_mean(stocks, 'expReturn')
                        formatted_themes.append({
                            "name": t_name,
                            "theme_id": "",
                            "desc": f"{t_name} 테마 구성종목 평균 데이터입니다.",
                            "day1": f"{d1:+.2f}%" if is_valid_num(d1) else "-",
                            "day1Pos": bool(d1 >= 0) if is_valid_num(d1) else True,
                            "day3": f"{d3:+.2f}%" if is_valid_num(d3) else "-",
                            "day3Pos": bool(d3 >= 0) if is_valid_num(d3) else True,
                            "high52": f"{h52:+.1f}%" if is_valid_num(h52) else "-",
                            "high52Pos": bool(h52 >= 0) if is_valid_num(h52) else True,
                            "low52": f"{l52:+.1f}%" if is_valid_num(l52) else "-",
                            "low52Pos": bool(l52 >= 0) if is_valid_num(l52) else True,
                            "neglect52": f"{n52:.0f}" if is_valid_num(n52) else "-",
                            "high3y": f"{h3y:+.1f}%" if is_valid_num(h3y) else "-",
                            "high3yPos": bool(h3y >= 0) if is_valid_num(h3y) else True,
                            "low3y": f"{l3y:+.1f}%" if is_valid_num(l3y) else "-",
                            "low3yPos": bool(l3y >= 0) if is_valid_num(l3y) else True,
                            "neglect3y": f"{n3y:.0f}" if is_valid_num(n3y) else "-",
                            "expReturn": f"{exp:.0f}%" if is_valid_num(exp) else "-",
                            "rsi_d": "-",
                            "rsi_w": "-",
                            "rsi_m": "-",
                            "update": update_str,
                            "score": 100
                        })
                    if formatted_themes:
                        payload_out = {"themes": sanitize(formatted_themes), "updated_at": updated_iso}
                        tag_seed = _themes_payload_etag_seed(payload_out)
                        _themes_response_cache["ts"] = time.time()
                        _themes_response_cache["data"] = payload_out
                        _themes_response_cache["etag_seed"] = tag_seed
                        not_mod = _match_etag_304(request, response, tag_seed)
                        if not_mod is not None:
                            return not_mod
                        return payload_out
            except Exception as e:
                print(f"[Themes Fallback] Error reading {detail_file}:", e)
                
    # 3. 최후 수단: calculate_theme_metrics()
    themes = calculate_theme_metrics()
    now_kst = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    return {"themes": sanitize(themes), "updated_at": now_kst.strftime("%Y-%m-%d %H:%M:%S")}

_live_krx_market_cache = {"ts": 0.0, "map": {}}
_live_krx_market_lock = threading.Lock()
_live_krx_bg_inflight = False

def get_live_krx_market_map(max_age_sec: int = 120, non_blocking: bool = False):
    """
    네이버 증권 KOSPI/KOSDAQ 전 종목 실시간 시세(현재가·등락률·시가총액) 병렬 스냅샷 (2분 메모리 캐시)
    -> /api/stocks/fundamentals, /api/themes/detail, /api/quant/hub 전 카테고리에 실시간 가격 자동 오버레이
    [v140 P1-12] non_blocking=True 호출 시 40요청 동기 블로킹 대신 백그라운드 갱신 트리거 후 즉시 반환
    """
    global _live_krx_bg_inflight
    now_ts = time.time()
    if _live_krx_market_cache["map"] and (now_ts - _live_krx_market_cache["ts"] < max_age_sec):
        return _live_krx_market_cache["map"]

    if non_blocking:
        if not _live_krx_bg_inflight:
            _live_krx_bg_inflight = True
            def _bg_krx():
                global _live_krx_bg_inflight
                try:
                    get_live_krx_market_map(max_age_sec=max_age_sec, non_blocking=False)
                finally:
                    _live_krx_bg_inflight = False
            try:
                threading.Thread(target=_bg_krx, daemon=True).start()
            except Exception:
                _live_krx_bg_inflight = False
        return _live_krx_market_cache["map"]

    with _live_krx_market_lock:
        now_ts = time.time()
        if _live_krx_market_cache["map"] and (now_ts - _live_krx_market_cache["ts"] < max_age_sec):
            return _live_krx_market_cache["map"]

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Referer": "https://m.stock.naver.com/"
        }

        def _pnum(v, default=0.0):
            if v is None:
                return default
            try:
                return float(str(v).replace(",", "").replace("%", "").strip())
            except Exception:
                return default

        def _parse_stocks_page(items):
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
                        "marcap": mc_eok * 1e8 if mc_eok > 0 else 0.0
                    }
            return out

        def _fetch_page(pair):
            mkt, page = pair
            try:
                r = _FAST_HTTP_SESSION.get(
                    f"https://m.stock.naver.com/api/stocks/marketValue/{mkt}?page={page}&pageSize=100",
                    headers=headers,
                    timeout=4
                )
                if r.status_code == 200:
                    return r.json()
            except Exception:
                pass
            return {}

        merged = {}
        try:
            # 1페이지 먼저 병렬 조회해 전체 페이지 수(totalCount) 파악
            with ThreadPoolExecutor(max_workers=2) as ex1:
                first_kospi, first_kosdaq = list(ex1.map(_fetch_page, [("KOSPI", 1), ("KOSDAQ", 1)]))

            more_tasks = []
            for mkt, first_json in [("KOSPI", first_kospi), ("KOSDAQ", first_kosdaq)]:
                merged.update(_parse_stocks_page(first_json.get("stocks")))
                total_cnt = int(first_json.get("totalCount") or 0)
                total_pages = min(20, (total_cnt + 99) // 100) if total_cnt > 0 else 10
                for p in range(2, total_pages + 1):
                    more_tasks.append((mkt, p))

            if more_tasks:
                with ThreadPoolExecutor(max_workers=4 if os.getenv("RENDER") else 10) as ex2:
                    for pj in ex2.map(_fetch_page, more_tasks):
                        merged.update(_parse_stocks_page(pj.get("stocks")))
        except Exception as e:
            print(f"[Live KRX Snapshot] Warning: {e}")

        if len(merged) > 200:
            _live_krx_market_cache["map"] = merged
            _live_krx_market_cache["ts"] = time.time()
            return merged
        return _live_krx_market_cache["map"]


def _overlay_live_krx_on_stock_list(stock_items, live_map, update_str=None):
    if not live_map or not stock_items:
        return stock_items
    for s in stock_items:
        if not isinstance(s, dict):
            continue
        c = str(s.get("code") or "")
        live = live_map.get(c)
        if live:
            s["current_price"] = live["price"]
            s["day1"] = live["day1"]
            if live.get("marcap", 0) > 0:
                s["marcap"] = live["marcap"]
        if update_str:
            s["update"] = update_str
    return stock_items


_theme_details_mem_cache: Dict[str, Any] = {"path": "", "mtime": 0.0, "data": None}


def _load_theme_details_cached(file_path: str):
    mtime = os.path.getmtime(file_path)
    with _MEM_CACHE_LOCK:
        if (
            _theme_details_mem_cache["data"] is not None
            and _theme_details_mem_cache["path"] == file_path
            and _theme_details_mem_cache["mtime"] == mtime
        ):
            return _theme_details_mem_cache["data"]
    with open(file_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    if isinstance(data, dict) and data:
        with _MEM_CACHE_LOCK:
            _theme_details_mem_cache["path"] = file_path
            _theme_details_mem_cache["mtime"] = mtime
            _theme_details_mem_cache["data"] = data
    return data


def resolve_theme_details(theme_name: str):
    import urllib.parse
    cleaned_names = [
        theme_name,
        urllib.parse.unquote(theme_name),
        theme_name.strip(),
        urllib.parse.unquote(theme_name).strip()
    ]

    file_candidates = [
        os.path.join(os.path.dirname(__file__), 'data', 'theme_details.json'),
        'data/theme_details.json',
        '../data/theme_details.json',
        'dajavata_backend/data/theme_details.json'
    ]

    for file_path in file_candidates:
        if os.path.exists(file_path):
            try:
                data = _load_theme_details_cached(file_path)
                if not data or len(data) == 0:
                    continue
                
                live_map = get_live_krx_market_map(non_blocking=True)
                upd_s = now_kst().strftime("%m.%d %H:%M") if live_map else None

                # 1. Exact match
                for name in cleaned_names:
                    if name in data:
                        rows = _overlay_live_krx_on_stock_list([dict(x) for x in data[name]], live_map, upd_s)
                        return {"theme": name, "stocks": sanitize(rows)}
                
                # 2. Case-insensitive / whitespace-stripped match
                for name in cleaned_names:
                    norm_target = name.replace(' ', '').lower()
                    for k in data.keys():
                        if k.replace(' ', '').lower() == norm_target:
                            rows = _overlay_live_krx_on_stock_list([dict(x) for x in data[k]], live_map, upd_s)
                            return {"theme": k, "stocks": sanitize(rows)}
            except Exception as e:
                print(f"[Theme Detail] Error reading {file_path}:", e)
                
    raise HTTPException(status_code=404, detail=f"Theme '{theme_name}' not found")

@app.get("/api/themes/detail")
def get_theme_detail_query(name: str):
    return resolve_theme_details(name)

@app.get("/api/themes/{theme_name:path}")
def get_theme_details(theme_name: str):
    return resolve_theme_details(theme_name)

@app.get("/api/stocks")
def get_stocks():
    return stock_list

_live_fundamentals_time = 0
_LIVE_FUNDAMENTALS_LOCK = threading.Lock()

_live_fundamentals_encoded: Optional[Dict[str, Any]] = None


@app.get("/api/stocks/fundamentals")
def get_stocks_fundamentals(request: Request, response: Response):
    global _live_fundamentals_time, _live_fundamentals_encoded
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=60"
    now = time.time()
    if _live_fundamentals_encoded and (now - _live_fundamentals_time < 60):
        return _serve_preencoded_json(request, _live_fundamentals_encoded["bytes"], _live_fundamentals_encoded["etag"], "public, max-age=30, stale-while-revalidate=60")
    with _LIVE_FUNDAMENTALS_LOCK:
        now = time.time()
        if _live_fundamentals_encoded and (now - _live_fundamentals_time < 60):
            return _serve_preencoded_json(request, _live_fundamentals_encoded["bytes"], _live_fundamentals_encoded["etag"], "public, max-age=30, stale-while-revalidate=60")
        res = _load_stocks_fundamentals_locked(response, now)
        if _live_fundamentals_encoded and isinstance(res, dict) and not res.get("warming"):
            return _serve_preencoded_json(request, _live_fundamentals_encoded["bytes"], _live_fundamentals_encoded["etag"], "public, max-age=30, stale-while-revalidate=60")
        return res


def _load_stocks_fundamentals_locked(response: Response, now: float):
    global _live_fundamentals_time, _live_fundamentals_encoded

    tmp_raw_path = os.path.join(tempfile.gettempdir(), 'dajavata_all_stocks_raw.json')
    candidate_paths = [
        tmp_raw_path,
        'data/all_stocks.json',
        'dajavata_backend/data/all_stocks.json',
        '../data/all_stocks.json',
        os.path.join(os.path.dirname(__file__), 'data', 'all_stocks.json'),
        os.path.join(os.path.dirname(__file__), '..', 'data', 'all_stocks.json')
    ]
    existing_stock_files = [p for p in candidate_paths if os.path.exists(p) and os.path.getsize(p) > 1000]
    existing_stock_files.sort(key=lambda x: os.path.getmtime(x), reverse=True)
    file_path = existing_stock_files[0] if existing_stock_files else None

    # [v150 P1-24 / v235 S11 / v239 F08] Check GitHub Raw with 10-min ETag cooldown & atomic /tmp persistence on Render (0 extra RAM, no revert to stale deploy disk)
    raw_stocks_data = None
    has_tmp_raw = os.path.exists(tmp_raw_path) and os.path.getsize(tmp_raw_path) > 1000
    try:
        raw_entry = _get_raw_etag_cache("all_stocks.json")
        if raw_entry and (now - float(raw_entry.get("ts") or 0) < 600.0) and (raw_entry.get("data") is not None or has_tmp_raw):
            if raw_entry.get("data") is not None:
                raw_stocks_data = raw_entry.get("data")
            # Else on Render with stripped payload: honor 10-min cooldown & read freshest /tmp persisted GitHub Raw file
        else:
            hdrs = {"User-Agent": "DAJAVATA-Backend/1.0"}
            if raw_entry and raw_entry.get("etag") and (raw_entry.get("data") is not None or has_tmp_raw):
                hdrs["If-None-Match"] = raw_entry["etag"]
            rr = _FAST_HTTP_SESSION.get(f"{_GITHUB_RAW_DATA_BASE}/all_stocks.json", headers=hdrs, timeout=4)
            if rr.status_code == 304 and raw_entry:
                _touch_raw_etag_ts("all_stocks.json", now)
                if raw_entry.get("data") is not None:
                    raw_stocks_data = raw_entry.get("data")
            elif rr.status_code == 200:
                parsed_st = rr.json()
                if isinstance(parsed_st, list) and len(parsed_st) > 50:
                    _set_raw_etag_cache("all_stocks.json", now, rr.headers.get("ETag") or "", parsed_st)
                    raw_stocks_data = parsed_st
                    try:
                        _tmp_part = tmp_raw_path + ".tmp"
                        with open(_tmp_part, "w", encoding="utf-8") as _tf:
                            json.dump(parsed_st, _tf, ensure_ascii=False, separators=(",", ":"))
                        os.replace(_tmp_part, tmp_raw_path)
                    except Exception:
                        pass
    except Exception:
        fb_entry = _get_raw_etag_cache("all_stocks.json")
        if fb_entry and fb_entry.get("data") is not None:
            raw_stocks_data = fb_entry.get("data")

    if isinstance(raw_stocks_data, list) or file_path:
        try:
            if isinstance(raw_stocks_data, list):
                data = [dict(s) for s in raw_stocks_data if isinstance(s, dict)]
                kst_dt = now_kst()
            else:
                assert file_path is not None
                mtime = os.path.getmtime(file_path)
                kst_dt = datetime.datetime.fromtimestamp(mtime, tz=datetime.timezone(datetime.timedelta(hours=9)))
                with open(file_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)

            # 국내 전 종목 실시간 시세·등락률·시가총액 비차단 오버레이 ([v140 P1-12 / v150 P1-24])
            live_map = get_live_krx_market_map(non_blocking=True)
            if live_map:
                now_k = now_kst()
                update_str = now_k.strftime("%m.%d %H:%M")
                updated_iso = now_k.strftime("%Y-%m-%d %H:%M:%S")
                _overlay_live_krx_on_stock_list(data, live_map, update_str)
                result = {"stocks": sanitize(data), "updated_at": updated_iso}
                _live_fundamentals_encoded = _encode_cached_json_payload(result)
                _live_fundamentals_time = now
                # [v232 UP-10 / v235 S11 / v242 S14] Pop from 3-slot cache so empty tombstone never starves other JSONs (meta preserved in _RAW_JSON_ETAG_META)
                if os.getenv("RENDER"):
                    with _MEM_CACHE_LOCK:
                        _RAW_JSON_ETAG_CACHE.pop("all_stocks.json", None)
                return result
            else:
                # Do NOT cache un-overlaid cold-boot disk prices for 60s or stamp a fake future slot
                honest_upd = kst_dt.strftime("%m.%d %H:%M")
                honest_iso = kst_dt.strftime("%Y-%m-%d %H:%M:%S")
                for s in data:
                    if not s.get("update"):
                        s["update"] = honest_upd
                response.headers["Cache-Control"] = "no-store"
                return {"stocks": sanitize(data), "updated_at": honest_iso, "warming": True}
        except Exception as e:
            print(f"[Fundamentals] Error reading {file_path}:", e)

    # Fallback: extract unique stocks from theme_details.json
    detail_candidates = [
        'data/theme_details.json',
        'dajavata_backend/data/theme_details.json',
        '../data/theme_details.json',
        os.path.join(os.path.dirname(__file__), 'data', 'theme_details.json')
    ]
    for d_path in detail_candidates:
        if os.path.exists(d_path) and os.path.getsize(d_path) > 1000:
            try:
                mtime = os.path.getmtime(d_path)
                kst_dt = datetime.datetime.fromtimestamp(mtime, tz=datetime.timezone(datetime.timedelta(hours=9)))
                update_str = kst_dt.strftime("%m.%d %H:%M")
                updated_iso = kst_dt.strftime("%Y-%m-%d %H:%M:%S")
                with open(d_path, 'r', encoding='utf-8') as f:
                    theme_map = json.load(f)
                seen_codes = set()
                stocks_extracted = []
                for t_name, st_list in theme_map.items():
                    for s in st_list:
                        c = s.get('code')
                        if c and c not in seen_codes:
                            seen_codes.add(c)
                            s_copy = dict(s)
                            if not s_copy.get('update'):
                                s_copy['update'] = update_str
                            stocks_extracted.append(s_copy)
                if stocks_extracted:
                    result = {"stocks": sanitize(stocks_extracted), "updated_at": updated_iso}
                    _live_fundamentals_encoded = _encode_cached_json_payload(result)
                    _live_fundamentals_time = now
                    return result
            except Exception as e:
                print(f"[Fundamentals Fallback] Error reading {d_path}:", e)

    now_kst_fb = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    fallback_stocks = [{"code": s.get("code"), "name": s.get("name"), "current_price": 0, "day1": 0, "day3": 0, "marcap": 0, "update": now_kst_fb.strftime("%m.%d %H:%M")} for s in stock_list]
    return {"stocks": sanitize(fallback_stocks), "updated_at": now_kst_fb.strftime("%Y-%m-%d %H:%M:%S")}

_kr_realtime_cache = {}
_KR_REALTIME_TTL_SEC = 20.0

@app.get("/api/stocks/realtime")
def get_stocks_realtime(request: Request, codes: str, fresh: int = 0):
    """
    네이버 실시간 폴링 API 프록시: 종목코드 목록(쉼표 구분)을 받아 현재가 및 당일 등락률을 실시간 반환
    (20초 종목별 메모리 캐시 + 20개 단위 청크 ThreadPoolExecutor 병렬 처리)
    """
    _check_rate_limit("stocks_realtime_kr", get_client_ip(request), max_req=45, window_sec=60.0)
    seen = set()
    code_list = []
    for raw_c in str(codes or "").split(","):
        c_clean = raw_c.strip().upper()
        if c_clean and c_clean not in seen and _VALID_TICKER_RE.match(c_clean) and ".." not in c_clean and not c_clean.startswith(".") and not c_clean.endswith("."):
            seen.add(c_clean)
            code_list.append(c_clean)
            if len(code_list) >= 120:
                break
    if not code_list:
        return {"realtime": {}}

    now_ts = time.time()
    ttl_sec = 8 if (fresh == 1 and len(code_list) == 1) else _KR_REALTIME_TTL_SEC
    realtime_map = {}
    to_fetch = []
    for c in code_list:
        hit = _kr_realtime_cache.get(c)
        if hit and (now_ts - hit["ts"] < ttl_sec):
            realtime_map[c] = hit["data"]
        else:
            to_fetch.append(c)

    if not to_fetch:
        return {"realtime": realtime_map}

    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://finance.naver.com'
    }

    def _fetch_kr_chunk(chunk_codes):
        chunk = ",".join(chunk_codes)
        url = f"https://polling.finance.naver.com/api/realtime/domestic/stock/{chunk}"
        chunk_out = {}
        try:
            r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=4)
            if r.status_code == 200:
                data = r.json()
                for item in data.get("datas", []):
                    code = item.get("itemCode")
                    if code:
                        close_raw = item.get("closePriceRaw") or item.get("closePrice")
                        try:
                            price = float(str(close_raw).replace(",", ""))
                        except Exception:
                            price = None
                        ratio_raw = item.get("fluctuationsRatioRaw") or item.get("fluctuationsRatio")
                        try:
                            ratio = float(str(ratio_raw).replace("%", "").replace(",", ""))
                            cmp_code = str((item.get("compareToPreviousPrice") or {}).get("code") or item.get("rf") or "")
                            if cmp_code in ("4", "5") and ratio > 0:
                                ratio = -ratio
                        except Exception:
                            ratio = None
                        chunk_out[code] = {
                            "code": code,
                            "name": item.get("stockName"),
                            "current_price": price,
                            "day1": ratio,
                            "market_status": item.get("marketStatus"),
                            "traded_at": item.get("localTradedAt")
                        }
        except Exception as e:
            print(f"[Realtime API Error]: {e}")
        return chunk_out

    chunks = [to_fetch[i:i + 20] for i in range(0, len(to_fetch), 20)]
    if len(chunks) == 1:
        fetched = _fetch_kr_chunk(chunks[0])
        with _MEM_CACHE_LOCK:
            for k, v in fetched.items():
                realtime_map[k] = v
                _kr_realtime_cache[k] = {"ts": now_ts, "data": v}
    else:
        with ThreadPoolExecutor(max_workers=min(4, len(chunks))) as ex:
            for chunk_res in ex.map(_fetch_kr_chunk, chunks):
                with _MEM_CACHE_LOCK:
                    for k, v in chunk_res.items():
                        realtime_map[k] = v
                        _kr_realtime_cache[k] = {"ts": now_ts, "data": v}

    _prune_ttl_cache(_kr_realtime_cache, max_size=1200 if os.getenv("RENDER") else 2500, ttl_sec=_KR_REALTIME_TTL_SEC * 3)

    return {"realtime": realtime_map}


_us_realtime_cache = {}

@app.get("/api/stocks/realtime-us")
def get_us_stocks_realtime(request: Request, codes: str, fresh: int = 0):
    """
    미국 주식·ETF 실시간 시세 배치 프록시 (Yahoo Finance v8 병렬 조회 + 60초 메모리 캐시)
    -> 메인 홈 미장 히트맵 198종목, 퀀트 허브 US, 차트 스캐너 US 피드, 워치리스트 US 알림에서 공용 사용
    """
    _check_rate_limit("stocks_realtime_us", get_client_ip(request), max_req=30, window_sec=60.0)
    import urllib.parse
    raw_list = [c.strip().upper() for c in str(codes or "").split(",") if c.strip()]
    # 티커 유효성 검증 + 중복 제거 & 요청당 최대 65종목 제한
    seen = set()
    code_list = []
    for raw_c in raw_list:
        try:
            c = _validate_ticker_code(raw_c)
        except HTTPException:
            continue
        if c not in seen and len(code_list) < 65:
            seen.add(c)
            code_list.append(c)
    if not code_list:
        return {"realtime": {}}

    now_ts = time.time()
    us_ttl_sec = 15 if (fresh == 1 and len(code_list) == 1) else 60
    out_map = {}
    to_fetch = []
    with _MEM_CACHE_LOCK:
        for c in code_list:
            hit = _us_realtime_cache.get(c)
            if hit and (now_ts - hit["ts"] < us_ttl_sec):
                out_map[c] = hit["data"]
            else:
                to_fetch.append(c)

    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}

    def _fetch_spark_batch(sym_batch):
        """Yahoo Finance v8 Spark 배치 조회 (20종목을 HTTP 1회·약 1초 만에 일괄 조회)"""
        yf_to_orig = {}
        yf_syms = []
        for orig in sym_batch:
            yfs = _to_yahoo_symbol(orig)
            yf_to_orig[yfs] = orig
            yf_syms.append(yfs)
        q_syms = urllib.parse.quote(",".join(yf_syms), safe=",")
        batch_out = {}
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            url = f"https://{host}/v8/finance/spark?symbols={q_syms}&range=1d&interval=1d"
            try:
                r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=5)
                if r.status_code == 200:
                    payload = r.json() or {}
                    if isinstance(payload, dict) and payload:
                        for yfs, orig in yf_to_orig.items():
                            item = payload.get(yfs)
                            if not isinstance(item, dict):
                                continue
                            closes = [float(x) for x in (item.get("close") or []) if x is not None]
                            px = item.get("fulldayPrice")
                            if not px or float(px) <= 0:
                                px = closes[-1] if closes else None
                            if not px or float(px) <= 0:
                                continue
                            raw_px = float(px)
                            px_f = round(raw_px, 6 if raw_px < 0.1 else (4 if raw_px < 1.0 else 2))
                            pct_raw = item.get("fulldayChangePercent")
                            if pct_raw is not None:
                                chg_f = round(float(pct_raw), 2)
                            else:
                                prev = item.get("previousClose") or item.get("chartPreviousClose") or raw_px
                                chg_f = round(((raw_px - float(prev)) / float(prev)) * 100, 2) if (prev and float(prev) > 0) else 0.0
                            batch_out[orig] = {
                                "code": orig,
                                "name": orig,
                                "current_price": px_f,
                                "price": px_f,
                                "day1": chg_f,
                                "chg": chg_f,
                                "market": "US"
                            }
                        if batch_out:
                            return batch_out
            except Exception:
                continue
        return batch_out

    def _fetch_one_us(sym):
        yf_sym = _to_yahoo_symbol(sym)
        enc_sym = urllib.parse.quote(yf_sym)
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            url = f"https://{host}/v8/finance/chart/{enc_sym}?interval=1d&range=1d"
            try:
                r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=4)
                if r.status_code == 200:
                    res_arr = (r.json().get("chart") or {}).get("result") or []
                    if res_arr:
                        m = res_arr[0].get("meta") or {}
                        px = m.get("regularMarketPrice")
                        prev = m.get("previousClose") or m.get("chartPreviousClose") or px
                        if px and float(px) > 0:
                            raw_px = float(px)
                            px_f = round(raw_px, 6 if raw_px < 0.1 else (4 if raw_px < 1.0 else 2))
                            chg_f = round(((raw_px - float(prev)) / float(prev)) * 100, 2) if (prev and float(prev) > 0) else 0.0
                            return sym, {
                                "code": sym,
                                "name": m.get("shortName") or m.get("longName") or sym,
                                "current_price": px_f,
                                "price": px_f,
                                "day1": chg_f,
                                "chg": chg_f,
                                "market": m.get("exchangeName") or "US"
                            }
            except Exception:
                continue
        return sym, None

    if to_fetch:
        try:
            # 1차: 20종목씩 묶어 Spark 배치 병렬 조회 (60종목 = 단 3회 HTTP 호출, ~1초 완료)
            spark_chunks = [to_fetch[i:i + 20] for i in range(0, len(to_fetch), 20)]
            _us_pool_cap = 3 if os.getenv("RENDER") else 4
            with ThreadPoolExecutor(max_workers=min(_us_pool_cap, len(spark_chunks))) as ex_spark:
                for batch_res in ex_spark.map(_fetch_spark_batch, spark_chunks):
                    with _MEM_CACHE_LOCK:
                        for sym, info in batch_res.items():
                            _us_realtime_cache[sym] = {"ts": now_ts, "data": info}
                            out_map[sym] = info

            # 2차: Spark에서 누락된 소수 종목(최대 12개)만 개별 chart API로 보강
            missing = [c for c in to_fetch if c not in out_map][:12]
            if missing:
                _us_miss_cap = 3 if os.getenv("RENDER") else 6
                with ThreadPoolExecutor(max_workers=min(_us_miss_cap, len(missing))) as ex_us:
                    for sym, info in ex_us.map(_fetch_one_us, missing):
                        if info:
                            with _MEM_CACHE_LOCK:
                                _us_realtime_cache[sym] = {"ts": now_ts, "data": info}
                            out_map[sym] = info
            _prune_ttl_cache(_us_realtime_cache, max_size=600 if os.getenv("RENDER") else 1500, ttl_sec=300)
        except Exception as e:
            print(f"[US Realtime API Error]: {e}")

    return {"realtime": out_map}


_heatmap_live_cache: Dict[str, Any] = {"ts": 0.0, "data": None, "is_live": False}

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

_heatmap_refresh_lock = threading.Lock()
_heatmap_bg_inflight = False


def _trigger_heatmap_bg_refresh(urllib_parse):
    global _heatmap_bg_inflight
    if _heatmap_bg_inflight:
        return
    if not _heatmap_refresh_lock.acquire(blocking=False):
        return
    _heatmap_bg_inflight = True
    def _worker():
        global _heatmap_bg_inflight
        try:
            _fetch_heatmap_live_locked(urllib_parse, time.time())
        except Exception as e:
            print(f"[Heatmap SWR BG] warning: {e}")
        finally:
            _heatmap_bg_inflight = False
            try:
                _heatmap_refresh_lock.release()
            except Exception:
                pass
    try:
        threading.Thread(target=_worker, daemon=True).start()
    except Exception:
        _heatmap_bg_inflight = False
        try:
            _heatmap_refresh_lock.release()
        except Exception:
            pass


def _load_static_market_indices_seed():
    base_d = os.path.dirname(os.path.abspath(__file__))
    for p in (
        os.path.join(base_d, "data", "market_indices_cache.json"),
        os.path.normpath(os.path.join(base_d, "..", "data", "market_indices_cache.json")),
        os.path.normpath(os.path.join(base_d, "..", "dajavata", "dist", "data", "market_indices_cache.json")),
    ):
        if os.path.exists(p) and os.path.getsize(p) > 200:
            try:
                with open(p, "r", encoding="utf-8") as f:
                    d = json.load(f)
                if isinstance(d, dict) and d.get("indices") and d.get("stocks"):
                    return d
            except Exception:
                pass
    return None


@app.get("/api/market/heatmap-live")
def get_market_heatmap_live(request: Request, response: Response, refresh: bool = False):
    """
    메인 홈 히트맵 및 지수 상황판용 실시간 동기화 API ([v136 U-09 / v150 U-09 ETag/304] SWR 즉시응답 + 백그라운드 단일비행 갱신):
    1) 한국·미국·유럽·아시아·환율·원자재 28대 글로벌 지수 실시간 시세·고가/저가·52주 최고/최저·당일 스파크라인(Yahoo Finance v8 + 네이버)
    2) 네이버 증권 KOSPI/KOSDAQ 시가총액 상위 600개 종목의 당일 실시간 종가·등락률·시총 일괄 반환
    """
    import urllib.parse
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=60"
    now_ts = time.time()
    min_ttl = 20.0 if refresh else 45.0
    if _heatmap_live_cache["data"] and (now_ts - _heatmap_live_cache["ts"] < min_ttl):
        hm_data = _heatmap_live_cache["data"]
        if hm_data.get("warming"):
            response.headers["Cache-Control"] = "no-store"
            return hm_data
        tag_seed = f"heatmap:{hm_data.get('updated_at', '')}:{len(hm_data.get('indices') or {})}:{len(hm_data.get('stocks') or {})}"
        # [v240 UP-09] Pre-encoded UTF-8 bytes + Weak ETag on warm /api/market/heatmap-live hits
        enc_hm = _heatmap_live_cache.get("encoded")
        if not enc_hm or enc_hm.get("seed") != tag_seed:
            enc_hm = _encode_cached_json_payload(hm_data)
            enc_hm["seed"] = tag_seed
            _heatmap_live_cache["encoded"] = enc_hm
        return _serve_preencoded_json(request, enc_hm["bytes"], enc_hm["etag"], cache_control="public, max-age=30, stale-while-revalidate=60")

    if refresh:
        _check_rate_limit("heatmap_refresh", get_client_ip(request), max_req=4, window_sec=60.0)
    # [v136 U-09 / v136.1] SWR: 캐시가 존재하고 강제 refresh가 아니면 즉시 반환 후 백그라운드 갱신 (warming=True로 프론트 자동 재조회 유도)
    if not refresh and _heatmap_live_cache["data"] and (now_ts - _heatmap_live_cache["ts"] < 1800.0):
        _trigger_heatmap_bg_refresh(urllib.parse)
        response.headers["Cache-Control"] = "no-store"
        return {**_heatmap_live_cache["data"], "warming": True}

    # 콜드 부트 시 정적 시드가 있으면 즉시 반환하면서 백그라운드 라이브 수집 가동 ([v152 P1-12] is_live=False 표기)
    if not refresh and not _heatmap_live_cache["data"]:
        seed = _load_static_market_indices_seed()
        if seed:
            _heatmap_live_cache["data"] = seed
            _heatmap_live_cache["ts"] = now_ts - 60.0
            _heatmap_live_cache["is_live"] = False
            _trigger_heatmap_bg_refresh(urllib.parse)
            response.headers["Cache-Control"] = "no-store"
            return {**seed, "warming": True}

    # 동시 만료 시 중복 외부 갱신 방지
    if not _heatmap_refresh_lock.acquire(blocking=False):
        if not refresh and _heatmap_live_cache["data"]:
            response.headers["Cache-Control"] = "no-store"
            return {**_heatmap_live_cache["data"], "warming": True}
        _heatmap_refresh_lock.acquire()

    try:
        now_ts = time.time()
        if _heatmap_live_cache["data"] and (now_ts - _heatmap_live_cache["ts"] < min_ttl):
            hm_cached = _heatmap_live_cache["data"]
            if hm_cached.get("warming"):
                response.headers["Cache-Control"] = "no-store"
            return hm_cached
        return _fetch_heatmap_live_locked(urllib.parse, now_ts)
    finally:
        _heatmap_refresh_lock.release()


def _fetch_heatmap_live_locked(urllib_parse, now_ts: float):
    urllib = type("_U", (), {"parse": urllib_parse})()

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://m.stock.naver.com/"
    }
    stocks_out = {}
    indices_out = {}

    def _pnum(v, default=0.0):
        if v is None:
            return default
        try:
            return float(str(v).replace(",", "").replace("%", "").strip())
        except Exception:
            return default

    def _fetch_yahoo_idx(item_pair, req_timeout: float = 3.8):
        try:
            from market_indices_core import fetch_yahoo_index_canonical
        except ImportError:
            from dajavata_backend.market_indices_core import fetch_yahoo_index_canonical
        return fetch_yahoo_index_canonical(
            item_pair,
            http_get=_FAST_HTTP_SESSION.get,
            user_agent=headers["User-Agent"],
            timeout=req_timeout,
            now_epoch=int(now_ts),
        )

    # 0. [v138 P0-02 / v152 P1-12] 실제 라이브 캐시(is_live=True)만 우선 사용하고, 콜드 시드는 매시간 GitHub Raw 최신본과 병합
    prev_cached_snap = _heatmap_live_cache.get("data") if isinstance(_heatmap_live_cache.get("data"), dict) else None
    if prev_cached_snap and _heatmap_live_cache.get("is_live") and isinstance(prev_cached_snap.get("indices"), dict) and prev_cached_snap["indices"]:
        for _sk, _sv in prev_cached_snap["indices"].items():
            indices_out[_sk] = dict(_sv) if isinstance(_sv, dict) else _sv
    else:
        _seed_cands = [
            os.path.join(os.path.dirname(__file__), "data", "market_indices_cache.json"),
            "data/market_indices_cache.json",
            "../data/market_indices_cache.json",
            os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "market_indices_cache.json")),
        ]
        seed_snap = _load_freshest_json_with_raw(_seed_cands, "market_indices_cache.json", min_size=200)
        if isinstance(seed_snap, dict) and isinstance(seed_snap.get("indices"), dict):
            for _sk, _sv in seed_snap["indices"].items():
                indices_out[_sk] = dict(_sv) if isinstance(_sv, dict) else _sv

    def _fetch_kr_index(idx_code):
        # Worker thread MUST NOT read shared indices_out (prevents race & stale sparkline seed overwrite)
        cur_obj = {}
        try:
            ri = _FAST_HTTP_SESSION.get(f"https://m.stock.naver.com/api/index/{idx_code}/basic", headers=headers, timeout=2.8)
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
                        "marketStatus": d.get("marketStatus") or ""
                    })
                    _lta = str(d.get("localTradedAt") or "").strip()
                    if len(_lta) >= 10:
                        cur_obj["_naverKstDate"] = _lta[:10]
        except Exception:
            pass
        try:
            rint = _FAST_HTTP_SESSION.get(f"https://m.stock.naver.com/api/index/{idx_code}/integration", headers=headers, timeout=2.8)
            if rint.status_code == 200:
                info_map = {it.get("code"): it.get("value") for it in (rint.json().get("totalInfos") or []) if isinstance(it, dict)}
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
        try:
            _p = float(cur_obj.get("price") or 0)
            _h = float(cur_obj.get("high") or 0)
            _l = float(cur_obj.get("low") or 0)
            if _h > 0 and _l > 0 and _l > _h:
                _h, _l = _l, _h
            if _p > 0:
                if _h > 0 and _p > _h:
                    _h = _p
                if _l > 0 and _p < _l:
                    _l = _p
            if _h > 0:
                cur_obj["high"] = round(_h, 2)
            if _l > 0:
                cur_obj["low"] = round(_l, 2)
        except Exception:
            pass
        return idx_code, cur_obj

    def _fetch_usdkrw_naver():
        try:
            rfx = _FAST_HTTP_SESSION.get(
                "https://m.stock.naver.com/front-api/marketIndex/productDetail?category=exchange&reutersCode=FX_USDKRW",
                headers=headers,
                timeout=2.8,
            )
            if rfx.status_code == 200:
                fres = rfx.json().get("result") or {}
                fpx = _pnum(fres.get("closePrice"))
                fchg = _pnum(fres.get("fluctuations"))
                fpct = _pnum(fres.get("fluctuationsRatio"))
                ftc = str((fres.get("fluctuationsType") or {}).get("code") or "")
                if ftc in ("4", "5"):
                    fchg = -abs(fchg)
                    fpct = -abs(fpct)
                if fpx > 0:
                    return {
                        "price": round(fpx, 2),
                        "prev": round(fpx - fchg, 2),
                        "chg": round(fchg, 2),
                        "chgPct": round(fpct, 2),
                    }
        except Exception:
            pass
        return None

    def _fetch_mkt_page(pair):
        mkt, page = pair
        page_out = {}
        try:
            rs = _FAST_HTTP_SESSION.get(
                f"https://m.stock.naver.com/api/stocks/marketValue/{mkt}?page={page}&pageSize=100",
                headers=headers,
                timeout=3.5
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
                    page_out[code] = {
                        "price": px,
                        "chg": round(pct, 2),
                        "marcap_eok": mc_eok
                    }
        except Exception:
            pass
        return page_out

    # 1~2단계 전체 통합 병렬 실행 (28대 글로벌 지수 + KOSPI/KOSDAQ + 하나은행 환율 + 시총 600종목 6페이지 + 네이버 실시간 주도 테마 TOP 4 동시 수집)
    top_themes_live = []
    live_indices_fetched = 0
    yahoo_live_keys = set()
    try:
        mkt_tasks = [(m, p) for m in ("KOSPI", "KOSDAQ") for p in (1, 2, 3)]
        with ThreadPoolExecutor(max_workers=6 if os.getenv("RENDER") else 19) as ex_all:
            f_yahoo = [ex_all.submit(_fetch_yahoo_idx, pair) for pair in GLOBAL_INDEX_YAHOO_SYMBOLS.items()]
            f_kr = [ex_all.submit(_fetch_kr_index, c) for c in ("KOSPI", "KOSDAQ")]
            f_fx = ex_all.submit(_fetch_usdkrw_naver)
            f_mkt = [ex_all.submit(_fetch_mkt_page, p) for p in mkt_tasks]
            f_themes = ex_all.submit(fetch_live_naver_theme_rankings)

            for fut in f_yahoo:
                try:
                    k, val = fut.result()
                    if val:
                        # [v229 P1-12] Preserve series/seriesTs parity: only inherit prior multi-point curve when val lacks valid Plan A session bounds
                        _prev_obj = indices_out.get(k) if isinstance(indices_out.get(k), dict) else None
                        _prev_ser = _prev_obj.get("series") if _prev_obj else None
                        _new_ser = val.get("series")
                        _ss_raw = val.get("sessionStart")
                        _se_raw = val.get("sessionEnd")
                        _ss_i = int(_ss_raw) if isinstance(_ss_raw, (int, float)) else 0
                        _se_i = int(_se_raw) if isinstance(_se_raw, (int, float)) else 0
                        _has_plan_a = bool(
                            isinstance(val.get("seriesTs"), list)
                            and isinstance(_new_ser, list)
                            and len(val["seriesTs"]) == len(_new_ser)
                            and _ss_i > 0
                            and _se_i > _ss_i
                        )
                        if not _has_plan_a and isinstance(_new_ser, list) and len(_new_ser) < 3 and isinstance(_prev_ser, list) and len(_prev_ser) >= 4:
                            _px_raw = val.get("price")
                            _px_num = float(_px_raw) if isinstance(_px_raw, (int, float)) and _px_raw else float(_new_ser[-1])
                            val["series"] = list(_prev_ser[-11:]) + [round(_px_num, 2)]
                            val.pop("seriesTs", None)
                            val.pop("sessionStart", None)
                            val.pop("sessionEnd", None)
                        indices_out[k] = val
                        live_indices_fetched += 1
                        _ser_v = val.get("series")
                        if isinstance(_ser_v, list) and len(_ser_v) >= 2:
                            yahoo_live_keys.add(k)
                except Exception:
                    pass
            # [v227 / v232.1] Dedicated 1-shot retry (5.2s timeout) for missed featured US core indices on cold-start TLS timeout burst
            for _core_k in ("NASDAQ", "SP500", "SOX", "DOW", "RUT"):
                if _core_k not in yahoo_live_keys and _core_k in GLOBAL_INDEX_YAHOO_SYMBOLS:
                    try:
                        _rk, _rval = _fetch_yahoo_idx((_core_k, GLOBAL_INDEX_YAHOO_SYMBOLS[_core_k]), req_timeout=5.2)
                        if _rval:
                            indices_out[_rk] = _rval
                            live_indices_fetched += 1
                            if isinstance(_rval.get("series"), list) and len(_rval["series"]) >= 2:
                                yahoo_live_keys.add(_rk)
                    except Exception:
                        pass
            for fut in f_kr:
                try:
                    c, obj = fut.result()
                    if obj and float(obj.get("price") or 0) > 0:
                        live_indices_fetched += 1
                        # Yahoo 최신 스파크라인을 보존하면서 네이버 실시간 시세 필드만 오버레이 ([v242 S13] 신규 개장일 전일 커브 오염 차단)
                        merged_kr = dict(indices_out.get(c) or {})
                        merged_kr.update({k: v for k, v in obj.items() if k != "series"})
                        _kr_tz_chk = datetime.timezone(datetime.timedelta(hours=9))
                        _ks0_chk = int(merged_kr.get("sessionStart") or 0)
                        _ks1_chk = int(merged_kr.get("sessionEnd") or 0)
                        _kmstat_chk = str(merged_kr.get("marketStatus") or "").upper()
                        _n_day = str(merged_kr.pop("_naverKstDate", "") or "")
                        _y_day = datetime.datetime.fromtimestamp(_ks0_chk, _kr_tz_chk).strftime("%Y-%m-%d") if _ks0_chk > 0 else ""
                        _kr_prior_stale = bool(
                            (_n_day and _y_day and _n_day > _y_day)
                            or (_kmstat_chk == "OPEN" and _ks1_chk > 0 and int(now_ts) > _ks1_chk)
                        )
                        _kr_still_prior = _kr_prior_stale
                        if _kr_prior_stale or (c not in yahoo_live_keys) or (not merged_kr.get("series")) or (len(merged_kr.get("series") or []) < 2):
                            try:
                                rc = _FAST_HTTP_SESSION.get(f"https://api.stock.naver.com/chart/domestic/index/{c}?periodType=day", headers=headers, timeout=2.8)
                                if rc.status_code == 200:
                                    pts = rc.json().get("priceInfos") or []
                                    pairs = []
                                    _kr_tz = datetime.timezone(datetime.timedelta(hours=9))
                                    for p in pts:
                                        val = _pnum(p.get("currentPrice") or p.get("closePrice"))
                                        ldt = str(p.get("localDateTime") or "").strip()
                                        if val <= 0 or len(ldt) < 12:
                                            continue
                                        try:
                                            dt_p = datetime.datetime.strptime(ldt[:14].ljust(14, "0"), "%Y%m%d%H%M%S").replace(tzinfo=_kr_tz)
                                            pairs.append((int(dt_p.timestamp()), round(val, 2)))
                                        except Exception:
                                            continue
                                    if len(pairs) >= 2:
                                        dt_day = datetime.datetime.fromtimestamp(pairs[0][0], _kr_tz)
                                        s0 = int(dt_day.replace(hour=9, minute=0, second=0, microsecond=0).timestamp())
                                        s1 = int(dt_day.replace(hour=15, minute=30, second=0, microsecond=0).timestamp())
                                        # [v243 Z17] Reject lagging prior-session Naver intraday chart on new KRX open
                                        _chart_day = dt_day.strftime("%Y-%m-%d")
                                        _chart_is_prior = bool(
                                            (_n_day and _chart_day < _n_day)
                                            or (_kmstat_chk == "OPEN" and int(now_ts) > s1)
                                        )
                                        if not _chart_is_prior:
                                            if len(pairs) > 16:
                                                idxs = [round(i * (len(pairs) - 1) / 15) for i in range(16)]
                                                seen_i = []
                                                for ix in idxs:
                                                    if not seen_i or ix != seen_i[-1]:
                                                        seen_i.append(ix)
                                                pairs = [pairs[ix] for ix in seen_i]
                                            merged_kr["series"] = [p[1] for p in pairs]
                                            merged_kr["seriesTs"] = [p[0] for p in pairs]
                                            merged_kr["sessionStart"] = s0
                                            merged_kr["sessionEnd"] = s1
                                            _kr_still_prior = False
                            except Exception:
                                pass
                        # [v228.1 / v242 S13] Keep KR sparkline terminal point & timestamp synced ONLY when curve belongs to same session
                        if (not _kr_still_prior) and isinstance(merged_kr.get("series"), list) and len(merged_kr["series"]) >= 2:
                            merged_kr["series"] = list(merged_kr["series"])
                            merged_kr["series"][-1] = round(float(obj.get("price") or merged_kr["series"][-1]), 2)
                            if isinstance(merged_kr.get("seriesTs"), list) and len(merged_kr["seriesTs"]) == len(merged_kr["series"]):
                                merged_kr["seriesTs"] = list(merged_kr["seriesTs"])
                                _ks0 = int(merged_kr.get("sessionStart") or 0)
                                _ks1 = int(merged_kr.get("sessionEnd") or 0)
                                _kmstat = str(merged_kr.get("marketStatus") or "").upper()
                                _know = int(now_ts)
                                if _ks0 > 0 and _ks1 > _ks0:
                                    if _kmstat == "CLOSE" or _know >= _ks1:
                                        merged_kr["seriesTs"][-1] = _ks1
                                    elif _kmstat == "OPEN" and _ks0 <= _know < _ks1:
                                        merged_kr["seriesTs"][-1] = min(_ks1, max(int(merged_kr["seriesTs"][-1]), _know))
                        indices_out[c] = merged_kr
                except Exception:
                    pass
            try:
                fx_live = f_fx.result()
                if fx_live:
                    live_indices_fetched += 1
                    fx_obj = dict(indices_out.get("USDKRW") or {})
                    fx_obj.update(fx_live)
                    if isinstance(fx_obj.get("series"), list) and fx_obj["series"]:
                        # [v243 Z31] Copy series list before updating terminal price so shared cache list is never mutated in-place
                        fx_obj["series"] = list(fx_obj["series"])
                        fx_obj["series"][-1] = fx_live["price"]
                    indices_out["USDKRW"] = fx_obj
            except Exception:
                pass
            for fut in f_mkt:
                try:
                    stocks_out.update(fut.result() or {})
                except Exception:
                    pass
            try:
                live_th_map = f_themes.result() or {}
                if live_th_map:
                    ranked_th = sorted(
                        live_th_map.items(),
                        key=lambda kv: float((kv[1] or {}).get("day1Pos") or -999),
                        reverse=True,
                    )
                    top_themes_live = [
                        {"name": nm, "day1": round(float((info or {}).get("day1Pos") or 0), 2)}
                        for nm, info in ranked_th[:4]
                        if nm
                    ]
            except Exception:
                pass
    except Exception:
        pass

    # [H-12] 28대 글로벌 지수 low <= price <= high 일중 일관성 최종 보정
    for _idx_k, _idx_v in list(indices_out.items()):
        if not isinstance(_idx_v, dict):
            continue
        try:
            _p = float(_idx_v.get("price") or 0)
            _h = float(_idx_v.get("high") or 0)
            _l = float(_idx_v.get("low") or 0)
            if _h > 0 and _l > 0 and _l > _h:
                _h, _l = _l, _h
            if _p > 0:
                if _h > 0 and _p > _h:
                    _h = _p
                if _l > 0 and _p < _l:
                    _l = _p
            if _h > 0:
                _idx_v["high"] = round(_h, 2)
            if _l > 0:
                _idx_v["low"] = round(_l, 2)
        except Exception:
            pass

    # [v138 P0-02] Preserve previous cached stocks if live KRX stock fetch temporarily failed
    if len(stocks_out) <= 20 and prev_cached_snap and isinstance(prev_cached_snap.get("stocks"), dict) and len(prev_cached_snap["stocks"]) > 20:
        stocks_out = dict(prev_cached_snap["stocks"])

    # [v232.1] Guard against stamping fresh LIVE updated_at when ALL 3 featured US indices fell back to cold disk seed
    _us_core_live_ok = bool({"NASDAQ", "SP500", "SOX"} & yahoo_live_keys)
    _prev_was_live = bool(_heatmap_live_cache.get("is_live"))
    _us_seed_only = (not _us_core_live_ok) and (not _prev_was_live)
    _seed_updated_at = str((prev_cached_snap or {}).get("updated_at") or "").strip()

    res_payload = {
        "ok": True,
        "updated_at": (_seed_updated_at or now_kst().strftime("%Y-%m-%d %H:%M:%S")) if _us_seed_only else now_kst().strftime("%Y-%m-%d %H:%M:%S"),
        "indices": indices_out,
        "stocks": stocks_out,
        "topThemes": top_themes_live
    }
    if _us_seed_only:
        res_payload["warming"] = True
        res_payload["us_indices_partial"] = True
        if len(stocks_out) > 20 or live_indices_fetched > 0:
            _heatmap_live_cache["ts"] = time.time() - 36.0
            _heatmap_live_cache["data"] = res_payload
            _heatmap_live_cache["is_live"] = False
    elif len(stocks_out) > 20 or live_indices_fetched > 3:
        _heatmap_live_cache["ts"] = time.time()
        _heatmap_live_cache["data"] = res_payload
        _heatmap_live_cache["is_live"] = True
    return res_payload

_stock_briefing_cache = {}

_BRIEFING_SWR_POOL = None
_BRIEFING_SWR_POOL_LOCK = threading.Lock()


def _get_briefing_swr_pool():
    global _BRIEFING_SWR_POOL
    if _BRIEFING_SWR_POOL is None:
        with _BRIEFING_SWR_POOL_LOCK:
            if _BRIEFING_SWR_POOL is None:
                from concurrent.futures import ThreadPoolExecutor
                _BRIEFING_SWR_POOL = ThreadPoolExecutor(max_workers=3 if os.getenv("RENDER") else 6, thread_name_prefix="brief-swr")
    return _BRIEFING_SWR_POOL


@app.get("/api/stocks/briefing/{code}")
def get_stock_briefing(request: Request, code: str):
    """
    개별 종목 클릭 시 매수/매도 판단에 필요한 종합 브리핑(국내: 외인·기관 수급/지표/리포트/뉴스, 미국: Yahoo+GoodStock 지표/뉴스)을 병렬 수집하여 반환
    """
    _check_rate_limit("stocks_briefing", get_client_ip(request), max_req=40, window_sec=60.0)
    import urllib.parse
    clean_code = _validate_ticker_code(code)
    now_ts = time.time()
    is_crypto_brief = str(clean_code or "").upper().startswith("KRW-")
    brief_ttl = 60 if is_crypto_brief else (300 if _is_kr_market_open_kst() else 900)
    brief_swr_max = 180 if is_crypto_brief else 1800
    cached = _stock_briefing_cache.get(clean_code)
    if cached:
        age = now_ts - cached["ts"]
        if age < brief_ttl:
            return cached["data"]
        if age < brief_swr_max:
            # [v212 P1-18] Bounded SWR pool & inflight cap protects Render 0.1-CPU / 512MB from thread bursts
            _swr_cap = 6 if os.getenv("RENDER") else 16
            with _swr_lock:
                should_spawn = (clean_code not in _briefing_swr_inflight) and (len(_briefing_swr_inflight) < _swr_cap)
                if should_spawn:
                    _briefing_swr_inflight.add(clean_code)
            if should_spawn:
                def _bg_brief():
                    try:
                        _fetch_stock_briefing_uncached(clean_code, time.time())
                    except Exception:
                        pass
                    finally:
                        with _swr_lock:
                            _briefing_swr_inflight.discard(clean_code)
                try:
                    _get_briefing_swr_pool().submit(_bg_brief)
                except Exception:
                    with _swr_lock:
                        _briefing_swr_inflight.discard(clean_code)
            return cached["data"]

    # [v212 P1-18] Per-key single-flight lock prevents N concurrent cold requests from fanning out N*5 upstream HTTP calls
    key_lock = _get_chart_key_lock(f"brief:{clean_code}")
    with key_lock:
        cached2 = _stock_briefing_cache.get(clean_code)
        if cached2 and (time.time() - cached2["ts"]) < brief_ttl:
            return cached2["data"]
        return _fetch_stock_briefing_uncached(clean_code, time.time())


_YAHOO_CRUMB_LOCK = threading.Lock()
_YAHOO_CRUMB_STATE = {"cookie": "", "crumb": "", "ts": 0.0, "fail_ts": 0.0}
_YAHOO_CRUMB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"


def _get_yahoo_crumb_auth(force_refresh: bool = False, failed_crumb: str = ""):
    """[v160 P0-05] Thread-safe immutable (cookie_header, crumb) cache (1h TTL, 5m failure backoff, 0 leaked sessions)."""
    now = time.time()
    with _YAHOO_CRUMB_LOCK:
        if (
            not force_refresh
            and _YAHOO_CRUMB_STATE["cookie"]
            and _YAHOO_CRUMB_STATE["crumb"]
            and (now - _YAHOO_CRUMB_STATE["ts"]) < 3600
        ):
            return _YAHOO_CRUMB_STATE["cookie"], _YAHOO_CRUMB_STATE["crumb"]
        # Stampede guard: if another thread already refreshed past failed_crumb, reuse it
        if (
            force_refresh
            and failed_crumb
            and _YAHOO_CRUMB_STATE["crumb"]
            and _YAHOO_CRUMB_STATE["crumb"] != failed_crumb
            and (now - _YAHOO_CRUMB_STATE["ts"]) < 3600
        ):
            return _YAHOO_CRUMB_STATE["cookie"], _YAHOO_CRUMB_STATE["crumb"]
        # 5-min failure cooldown so Render AWS IPs fall back to _us_tv_scan in <200ms without 7s stalls
        if (now - _YAHOO_CRUMB_STATE["fail_ts"]) < 300:
            return "", ""

    cookie_hdr, crumb = "", ""
    sess = requests.Session()
    try:
        sess.headers.update({
            "User-Agent": _YAHOO_CRUMB_UA,
            "Accept": "application/json,text/plain,*/*",
        })
        sess.get("https://fc.yahoo.com", timeout=3.0)
        cr = sess.get("https://query1.finance.yahoo.com/v1/test/getcrumb", timeout=3.0)
        cand = (cr.text or "").strip() if cr.status_code == 200 else ""
        if cand and "<html" not in cand.lower() and len(cand) < 40:
            cookies_dict = sess.cookies.get_dict()
            if cookies_dict:
                cookie_hdr = "; ".join(f"{k}={v}" for k, v in cookies_dict.items())
                crumb = cand
    except Exception:
        pass
    finally:
        try:
            sess.close()
        except Exception:
            pass

    now_done = time.time()
    with _YAHOO_CRUMB_LOCK:
        if cookie_hdr and crumb:
            _YAHOO_CRUMB_STATE["cookie"] = cookie_hdr
            _YAHOO_CRUMB_STATE["crumb"] = crumb
            _YAHOO_CRUMB_STATE["ts"] = now_done
            _YAHOO_CRUMB_STATE["fail_ts"] = 0.0
            return cookie_hdr, crumb
        _YAHOO_CRUMB_STATE["fail_ts"] = now_done
    return "", ""


def _fetch_stock_briefing_uncached(clean_code: str, now_ts: float):
    global _UPBIT_COOLDOWN_UNTIL
    import urllib.parse
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://m.stock.naver.com/'
    }
    clean_up = str(clean_code or "").strip().upper()
    if clean_up.startswith("KRW-"):
        sym = clean_up.split("-", 1)[1]
        desk = None
        with _CRYPTO_DESK_LOCK:
            desk = _CRYPTO_DESK_CACHE.get("data")
        if not isinstance(desk, dict):
            try:
                p_desk = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "crypto_desk_cache.json")
                if os.path.isfile(p_desk):
                    with open(p_desk, "r", encoding="utf-8") as _fp:
                        desk = json.load(_fp)
            except Exception:
                desk = None
        matched = None
        if isinstance(desk, dict):
            for row in (desk.get("kimp_rows") or []):
                if isinstance(row, dict) and str(row.get("symbol") or "").upper() == sym:
                    matched = row
                    break
        # [v179 U-12 / v180 D-05] Long-tail Upbit KRW-* single-ticker fallback with 429 cooldown + caching + {label,value} schema
        live_single_px = None
        live_single_chg = None
        live_single_vol_eok = None
        if not matched and _UPBIT_KRW_RE.match(clean_up) and time.time() >= _UPBIT_COOLDOWN_UNTIL:
            try:
                r_u = _FAST_HTTP_SESSION.get(
                    f"https://api.upbit.com/v1/ticker?markets={clean_up}",
                    headers={"User-Agent": "Mozilla/5.0"},
                    timeout=5,
                )
                if r_u.status_code == 429:
                    _UPBIT_COOLDOWN_UNTIL = time.time() + 10.0
                elif r_u.status_code == 200:
                    arr_u = r_u.json()
                    if isinstance(arr_u, list) and arr_u and isinstance(arr_u[0], dict):
                        tk0 = arr_u[0]
                        px0 = float(tk0.get("trade_price") or 0)
                        if px0 > 0:
                            live_single_px = px0
                            live_single_chg = round(float(tk0.get("signed_change_rate") or 0) * 100.0, 2)
                            live_single_vol_eok = round(float(tk0.get("acc_trade_price_24h") or 0) / 1e8, 1)
            except Exception:
                pass
        tot_infos: Dict[str, Any] = {}
        if matched:
            if matched.get("kimp_pct") is not None:
                tot_infos["kimp"] = {"label": "김치프리미엄", "value": f"{matched['kimp_pct']:+.2f}%"}
            if matched.get("vol_24h_eok") is not None:
                tot_infos["accumulatedTradingValue"] = {"label": "24h 거래대금", "value": f"{matched['vol_24h_eok']:,.1f}억원"}
            if matched.get("global_usdt") is not None:
                tot_infos["globalUsdt"] = {"label": "해외 USDT", "value": f"${matched['global_usdt']}"}
            if matched.get("cautions"):
                tot_infos["cautions"] = {"label": "주의경보", "value": ", ".join(matched["cautions"])}
        elif live_single_vol_eok is not None:
            tot_infos["accumulatedTradingValue"] = {"label": "24h 거래대금", "value": f"{live_single_vol_eok:,.1f}억원"}
            tot_infos["source"] = {"label": "데이터 출처", "value": "Upbit 실시간 단건 조회"}
        crypto_res = {
            "code": clean_up,
            "name": (matched.get("name_ko") if matched else sym) or clean_up,
            "market": "UPBIT",
            "isOverseas": False,
            "isCrypto": True,
            "closePrice": matched.get("upbit_krw") if matched else live_single_px,
            "fluctuationsRatio": matched.get("chg_24h") if matched else live_single_chg,
            "totalInfos": tot_infos,
            "dealTrends": [],
            "consensus": {},
            "researches": [],
            "news": []
        }
        if crypto_res["closePrice"] is not None:
            # [v235 S10] Keep shared dict prune TTL at 1800s so crypto writes never purge KR/US stock briefings (read path enforces 60s crypto TTL)
            _cache_set(
                _stock_briefing_cache,
                clean_up,
                {"ts": now_ts, "data": crypto_res},
                max_size=120 if os.getenv("RENDER") else 300,
                ttl_sec=1800,
            )
        return crypto_res

    is_korean = (len(clean_code) == 6 and any(ch.isdigit() for ch in clean_code[:3])) or clean_code.isdigit()

    result: Dict[str, Any] = {
        "code": clean_code,
        "name": clean_code,
        "market": "KRX" if is_korean else "US",
        "isOverseas": not is_korean,
        "closePrice": None,
        "fluctuationsRatio": None,
        "totalInfos": {},
        "dealTrends": [],
        "consensus": {},
        "researches": [],
        "news": []
    }

    if not is_korean:
        base_sym = clean_code.split(".")[0] if clean_code.endswith((".O", ".N", ".K", ".A")) else clean_code
        yf_sym = _to_yahoo_symbol(base_sym)
        us_headers = {'User-Agent': headers['User-Agent']}

        def _us_chart_meta():
            enc_sym = urllib.parse.quote(yf_sym)
            for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
                try:
                    r = _FAST_HTTP_SESSION.get(f"https://{host}/v8/finance/chart/{enc_sym}?interval=1d&range=1d", headers=us_headers, timeout=4)
                    if r.status_code == 200:
                        res0 = ((r.json().get("chart") or {}).get("result") or [None])[0]
                        if res0 and res0.get("meta"):
                            return res0.get("meta") or {}
                except Exception:
                    continue
            return {}

        def _us_stats():
            try:
                r = _FAST_HTTP_SESSION.get(f"https://goodstock123.com/api/fundamentals/company-stats?symbol={urllib.parse.quote(base_sym)}", headers=us_headers, timeout=4)
                if r.status_code == 200:
                    return r.json() or {}
            except Exception:
                pass
            return {}

        def _us_news():
            items = []
            try:
                r = _FAST_HTTP_SESSION.get(f"https://query1.finance.yahoo.com/v1/finance/search?q={urllib.parse.quote(base_sym)}&quotesCount=0&newsCount=6", headers=us_headers, timeout=4)
                if r.status_code == 200:
                    for it in (r.json().get("news") or [])[:6]:
                        ts_p = it.get("providerPublishTime")
                        dt_s = datetime.datetime.fromtimestamp(ts_p, tz=_KST_TZ).strftime("%m.%d %H:%M") if ts_p else ""
                        items.append({
                            "title": it.get("title") or "",
                            "office": it.get("publisher") or "Yahoo Finance",
                            "datetime": dt_s,
                            "body": "",
                            "url": it.get("link") or f"https://finance.yahoo.com/quote/{yf_sym}"
                        })
            except Exception:
                pass
            return items

        def _us_options_quote():
            enc_sym = urllib.parse.quote(yf_sym)
            cookie_hdr, crumb = _get_yahoo_crumb_auth(force_refresh=False)
            if not cookie_hdr or not crumb:
                return {}
            out_opt = {}
            opt_ok = False
            for attempt in range(2):
                try:
                    req_hdrs = {
                        "User-Agent": _YAHOO_CRUMB_UA,
                        "Accept": "application/json,text/plain,*/*",
                        "Cookie": cookie_hdr,
                    }
                    r = _FAST_HTTP_SESSION.get(
                        f"https://query1.finance.yahoo.com/v7/finance/options/{enc_sym}",
                        params={"crumb": crumb},
                        headers=req_hdrs,
                        timeout=3.5,
                    )
                    if r.status_code in (401, 403) and attempt == 0:
                        cookie_hdr, crumb = _get_yahoo_crumb_auth(force_refresh=True, failed_crumb=crumb)
                        if not cookie_hdr or not crumb:
                            break
                        continue
                    if r.status_code == 200:
                        res0 = ((r.json().get("optionChain") or {}).get("result") or [None])[0]
                        if isinstance(res0, dict):
                            out_opt = dict(res0)
                            opt_ok = True
                    break
                except Exception:
                    break
            if opt_ok and cookie_hdr and crumb:
                try:
                    req_hdrs = {
                        "User-Agent": _YAHOO_CRUMB_UA,
                        "Accept": "application/json,text/plain,*/*",
                        "Cookie": cookie_hdr,
                    }
                    r_qs = _FAST_HTTP_SESSION.get(
                        f"https://query1.finance.yahoo.com/v10/finance/quoteSummary/{enc_sym}",
                        params={"modules": "financialData", "crumb": crumb},
                        headers=req_hdrs,
                        timeout=3.0,
                    )
                    if r_qs.status_code == 200:
                        fd = (((r_qs.json().get("quoteSummary") or {}).get("result") or [{}])[0] or {}).get("financialData") or {}
                        if isinstance(fd, dict) and fd:
                            out_opt["financialData"] = fd
                except Exception:
                    pass
            return out_opt

        def _us_tv_scan():
            """Cloud-friendly TradingView US scanner fallback (0 cookies/crumbs, works reliably on Render AWS IPs)."""
            tv_sym = base_sym.replace("-", ".")
            try:
                r = _FAST_HTTP_SESSION.post(
                    "https://scanner.tradingview.com/america/scan",
                    json={
                        "symbols": {"tickers": [f"NASDAQ:{tv_sym}", f"NYSE:{tv_sym}", f"AMEX:{tv_sym}"]},
                        "columns": [
                            "close",
                            "price_target_1y",
                            "price_target_1y_delta",
                            "price_earnings_ttm",
                            "price_book_fq",
                            "market_cap_basic",
                            "SMA50",
                            "SMA200",
                            "Volatility.M",
                        ],
                    },
                    headers={"User-Agent": headers["User-Agent"], "Accept": "application/json"},
                    timeout=4.0,
                )
                if r.status_code == 200:
                    rows = (r.json() or {}).get("data") or []
                    if rows and isinstance(rows[0].get("d"), list) and len(rows[0]["d"]) >= 9:
                        d = rows[0]["d"]
                        return {
                            "close": d[0],
                            "targetMeanPrice": d[1],
                            "upsidePct": d[2],
                            "trailingPE": d[3],
                            "pbr": d[4],
                            "marketCap": d[5],
                            "fiftyDayAverage": d[6],
                            "twoHundredDayAverage": d[7],
                            "volM": d[8],
                        }
            except Exception:
                pass
            return {}

        with ThreadPoolExecutor(max_workers=3 if os.getenv("RENDER") else 5) as ex_us:
            f_meta = ex_us.submit(_us_chart_meta)
            f_stats = ex_us.submit(_us_stats)
            f_news = ex_us.submit(_us_news)
            f_opt = ex_us.submit(_us_options_quote)
            f_tv = ex_us.submit(_us_tv_scan)
            meta = f_meta.result()
            stats = f_stats.result()
            news_list = f_news.result()
            opt_chain = f_opt.result()
            tv_data = f_tv.result()

        def _try_float(val):
            if val is None or isinstance(val, bool):
                return None
            try:
                s = str(val).strip().replace(",", "")
                if not s or s.upper() in ("N/A", "NA", "NONE", "NULL", "-", "--", "NAN", "INF", "-INF"):
                    return None
                f = float(s)
                if math.isnan(f) or math.isinf(f):
                    return None
                return f
            except Exception:
                return None

        if meta:
            px = _try_float(meta.get("regularMarketPrice"))
            prev = _try_float(meta.get("previousClose")) or _try_float(meta.get("chartPreviousClose")) or px
            pct = round(((px - prev) / prev) * 100, 2) if (px and prev) else None
            result["name"] = meta.get("shortName") or meta.get("longName") or base_sym
            result["market"] = meta.get("exchangeName") or "NASDAQ/NYSE"
            result["closePrice"] = f"${px:,.2f}" if px else None
            result["fluctuationsRatio"] = f"{pct:+.2f}" if pct is not None else None
            hi52 = _try_float(meta.get("fiftyTwoWeekHigh"))
            lo52 = _try_float(meta.get("fiftyTwoWeekLow"))
            if hi52 is not None and hi52 > 0:
                result["totalInfos"]["highPriceOf52Weeks"] = {"label": "52주 최고", "value": f"${hi52:,.2f}"}
            if lo52 is not None and lo52 > 0:
                result["totalInfos"]["lowPriceOf52Weeks"] = {"label": "52주 최저", "value": f"${lo52:,.2f}"}

        if isinstance(stats, dict) and stats:
            mc_f = _try_float(stats.get("marketCap") or stats.get("mc"))
            if mc_f is not None and mc_f > 0:
                mc_str = f"${mc_f/1e12:.2f}T" if mc_f >= 1e12 else (f"${mc_f/1e9:.1f}B" if mc_f >= 1e9 else f"${mc_f/1e6:.0f}M")
                result["totalInfos"]["marketValue"] = {"label": "시가총액", "value": mc_str}
            per_f = _try_float(stats.get("pe") or stats.get("per") or stats.get("peRatio"))
            if per_f is not None:
                result["totalInfos"]["per"] = {"label": "PER", "value": f"{per_f:.1f}배"}
            pbr_f = _try_float(stats.get("pb") or stats.get("pbr"))
            if pbr_f is not None:
                result["totalInfos"]["pbr"] = {"label": "PBR", "value": f"{pbr_f:.2f}배"}
        if isinstance(tv_data, dict) and tv_data:
            if "marketValue" not in result["totalInfos"]:
                mc_tv = _try_float(tv_data.get("marketCap"))
                if mc_tv is not None and mc_tv > 0:
                    mc_str = f"${mc_tv/1e12:.2f}T" if mc_tv >= 1e12 else (f"${mc_tv/1e9:.1f}B" if mc_tv >= 1e9 else f"${mc_tv/1e6:.0f}M")
                    result["totalInfos"]["marketValue"] = {"label": "시가총액", "value": mc_str}
            if "per" not in result["totalInfos"]:
                per_tv = _try_float(tv_data.get("trailingPE"))
                if per_tv is not None and per_tv > 0:
                    result["totalInfos"]["per"] = {"label": "PER", "value": f"{per_tv:.1f}배"}
            if "pbr" not in result["totalInfos"]:
                pbr_tv = _try_float(tv_data.get("pbr"))
                if pbr_tv is not None and pbr_tv > 0:
                    result["totalInfos"]["pbr"] = {"label": "PBR", "value": f"{pbr_tv:.2f}배"}

        # [v158 A-01] US Analyst Consensus & Nearest-Expiry Options Sentiment (Put/Call OI + ATM IV)
        px_now = _try_float((meta or {}).get("regularMarketPrice")) or _try_float((tv_data or {}).get("close"))
        q_opt = (opt_chain or {}).get("quote") if isinstance(opt_chain, dict) else {}
        if not isinstance(q_opt, dict):
            q_opt = {}
        fd_opt = (opt_chain or {}).get("financialData") if isinstance(opt_chain, dict) else {}
        if not isinstance(fd_opt, dict):
            fd_opt = {}
        def _fd_raw(k):
            v = fd_opt.get(k)
            return v.get("raw") if isinstance(v, dict) else v
        if px_now is None:
            px_now = _try_float(q_opt.get("regularMarketPrice"))
        tgt_mean = _try_float(
            _fd_raw("targetMeanPrice")
            or q_opt.get("targetMeanPrice")
            or (tv_data or {}).get("targetMeanPrice")
            or (stats or {}).get("targetMeanPrice")
            or (stats or {}).get("priceTarget")
            or (stats or {}).get("analystTargetPrice")
        )
        analyst_cnt = _try_float(_fd_raw("numberOfAnalystOpinions"))
        fwd_pe = _try_float(q_opt.get("forwardPE") or (stats or {}).get("forwardPE") or (stats or {}).get("forwardPe"))
        trl_pe = _try_float(q_opt.get("trailingPE") or (tv_data or {}).get("trailingPE") or (stats or {}).get("pe") or (stats or {}).get("per"))
        ma50 = _try_float(q_opt.get("fiftyDayAverage") or (tv_data or {}).get("fiftyDayAverage"))
        ma200 = _try_float(q_opt.get("twoHundredDayAverage") or (tv_data or {}).get("twoHundredDayAverage"))
        rating_str = q_opt.get("averageAnalystRating") or _fd_raw("recommendationKey") or (stats or {}).get("analystRating") or ""
        if tgt_mean and tgt_mean > 0:
            result["consensus"]["priceTargetMean"] = f"${tgt_mean:,.2f}"
        analyst_cns: Dict[str, Any] = {}
        if tgt_mean and tgt_mean > 0 and px_now and px_now > 0:
            analyst_cns["targetMean"] = round(tgt_mean, 2)
            analyst_cns["upsidePct"] = round(((tgt_mean / px_now) - 1.0) * 100.0, 2)
        if analyst_cnt and analyst_cnt > 0:
            analyst_cns["analystCount"] = int(analyst_cnt)
        if fwd_pe and fwd_pe > 0:
            analyst_cns["forwardPe"] = round(fwd_pe, 1)
        if trl_pe and trl_pe > 0:
            analyst_cns["trailingPe"] = round(trl_pe, 1)
        if ma50 and ma50 > 0 and px_now and px_now > 0:
            analyst_cns["ma50GapPct"] = round(((px_now / ma50) - 1.0) * 100.0, 2)
        if ma200 and ma200 > 0 and px_now and px_now > 0:
            analyst_cns["ma200GapPct"] = round(((px_now / ma200) - 1.0) * 100.0, 2)
        if rating_str:
            analyst_cns["rating"] = str(rating_str)[:36]
        if analyst_cns:
            result["analystConsensus"] = analyst_cns

        opt_list = (opt_chain or {}).get("options") if isinstance(opt_chain, dict) else None
        if isinstance(opt_list, list) and opt_list:
            first_exp = opt_list[0] or {}
            calls = first_exp.get("calls") or []
            puts = first_exp.get("puts") or []
            call_oi = sum(int(c.get("openInterest") or 0) for c in calls if isinstance(c, dict))
            put_oi = sum(int(p.get("openInterest") or 0) for p in puts if isinstance(p, dict))
            exp_ts = first_exp.get("expirationDate")
            exp_str = datetime.datetime.fromtimestamp(exp_ts, tz=_KST_TZ).strftime("%Y-%m-%d") if exp_ts else ""
            atm_iv = None
            if px_now and px_now > 0 and calls:
                near_calls = sorted(
                    [c for c in calls if isinstance(c, dict) and _try_float(c.get("strike")) and _try_float(c.get("impliedVolatility"))],
                    key=lambda c: abs((_try_float(c.get("strike")) or 0.0) - px_now)
                )[:2]
                if near_calls:
                    iv_vals = [
                        iv_f * 100.0
                        for c in near_calls
                        for iv_f in (_try_float(c.get("impliedVolatility")),)
                        if iv_f is not None and 0.01 < iv_f < 5.0
                    ]
                    if iv_vals:
                        atm_iv = round(sum(iv_vals) / len(iv_vals), 1)
            if call_oi > 0 or put_oi > 0 or atm_iv is not None:
                pcr = round(put_oi / call_oi, 2) if call_oi > 0 else None
                sent = "중립"
                if pcr is not None:
                    sent = "강세 우위 (Call 집중)" if pcr < 0.75 else ("헤지/경계 우위 (Put 집중)" if pcr > 1.15 else "중립 균형")
                result["optionsSnapshot"] = {
                    "expiry": exp_str,
                    "callOi": call_oi,
                    "putOi": put_oi,
                    "putCallOiRatio": pcr,
                    "atmIvPct": atm_iv,
                    "sentiment": sent,
                }

        result["news"] = news_list
        _cache_set(_stock_briefing_cache, clean_code, {"ts": now_ts, "data": result}, max_size=120 if os.getenv("RENDER") else 300, ttl_sec=1800)
        return result

    def _kr_basic():
        try:
            r = _FAST_HTTP_SESSION.get(f"https://m.stock.naver.com/api/stock/{clean_code}/basic", headers=headers, timeout=2.5)
            if r.status_code == 200:
                return r.json()
        except Exception as e:
            print(f"[Briefing Basic Error] {clean_code}: {e}")
        return None

    def _kr_integ():
        try:
            r = _FAST_HTTP_SESSION.get(f"https://m.stock.naver.com/api/stock/{clean_code}/integration", headers=headers, timeout=2.8)
            if r.status_code == 200:
                return r.json()
        except Exception as e:
            print(f"[Briefing Integration Error] {clean_code}: {e}")
        return None

    def _kr_news():
        try:
            r = _FAST_HTTP_SESSION.get(f"https://m.stock.naver.com/api/news/stock/{clean_code}?pageSize=6&page=1", headers=headers, timeout=2.5)
            if r.status_code == 200:
                return r.json()
        except Exception as e:
            print(f"[Briefing News Error] {clean_code}: {e}")
        return None

    with ThreadPoolExecutor(max_workers=3) as ex_kr:
        fb = ex_kr.submit(_kr_basic)
        fi = ex_kr.submit(_kr_integ)
        fn = ex_kr.submit(_kr_news)
        b_data = fb.result()
        i_data = fi.result()
        n_data = fn.result()

    if b_data:
        result["name"] = b_data.get("stockName") or clean_code
        result["market"] = b_data.get("stockExchangeName") or b_data.get("sosok") or "KRX"
        result["closePrice"] = b_data.get("closePrice")
        raw_ratio = b_data.get("fluctuationsRatio")
        cmp_code = str((b_data.get("compareToPreviousPrice") or {}).get("code") or "")
        if raw_ratio is not None and cmp_code in ("4", "5"):
            rs = str(raw_ratio).strip()
            if rs and not rs.startswith("-") and rs != "0" and rs != "0.00":
                raw_ratio = f"-{rs.lstrip('+')}"
        result["fluctuationsRatio"] = raw_ratio

    if i_data:
        if i_data.get("stockName"):
            result["name"] = i_data.get("stockName")
        info_map = {}
        for item in i_data.get("totalInfos", []):
            k = item.get("code") or item.get("key")
            if k:
                info_map[k] = {
                    "label": item.get("key") or k,
                    "value": item.get("value")
                }
        result["totalInfos"] = info_map
        result["dealTrends"] = i_data.get("dealTrendInfos", [])[:10]
        result["consensus"] = i_data.get("consensusInfo") or {}
        result["researches"] = i_data.get("researches", [])[:5]

    if n_data:
        news_items = []
        for group in (n_data if isinstance(n_data, list) else []):
            for it in group.get("items", []):
                dt_raw = str(it.get("datetime", ""))
                dt_fmt = f"{dt_raw[4:6]}.{dt_raw[6:8]} {dt_raw[8:10]}:{dt_raw[10:12]}" if len(dt_raw) >= 12 else dt_raw
                oid = it.get("officeId", "")
                aid = it.get("articleId", "")
                url = it.get("mobileNewsUrl") or (f"https://n.news.naver.com/mnews/article/{oid}/{aid}" if oid and aid else "#")
                news_items.append({
                    "title": it.get("titleFull") or it.get("title") or "",
                    "office": it.get("officeName") or "",
                    "datetime": dt_fmt,
                    "body": (it.get("body") or "")[:140],
                    "url": url
                })
                if len(news_items) >= 6:
                    break
            if len(news_items) >= 6:
                break
        result["news"] = news_items

    # [v158 A-02] KR Peer/Theme Relative Valuation (PER/PBR vs Peer Median) & Foreign/Dividend Summary
    try:
        st_per = _parse_float_safe((result.get("totalInfos") or {}).get("per", {}).get("value"))
        st_pbr = _parse_float_safe((result.get("totalInfos") or {}).get("pbr", {}).get("value"))
        td_path = next(
            (
                p for p in (
                    os.path.join(os.path.dirname(__file__), "data", "theme_details.json"),
                    "data/theme_details.json",
                    "../data/theme_details.json",
                    "dajavata_backend/data/theme_details.json",
                ) if os.path.exists(p)
            ),
            None,
        )
        if td_path:
            td_raw = _load_theme_details_cached(td_path)
            if isinstance(td_raw, dict):
                best_th_name: str = ""
                best_peers: List[Any] = []
                self_rec: Optional[Dict[str, Any]] = None
                best_score: int = -1
                _broad_kw = ("지수", "Index", "밸류업", "배당", "대형주", "시가총액", "그룹", "지주")
                for th_k, th_v in td_raw.items():
                    stocks_in_th: List[Any] = (th_v.get("stocks") or []) if isinstance(th_v, dict) else (th_v if isinstance(th_v, list) else [])
                    matched = next((s for s in stocks_in_th if str((s or {}).get("code") or "").strip().upper() == clean_code), None)
                    if matched is not None and len(stocks_in_th) >= 3:
                        th_nm = (th_v.get("name") if isinstance(th_v, dict) else "") or str(th_k)
                        is_broad = any(kw in th_nm for kw in _broad_kw)
                        # Prefer focused industry/theme cohorts (5..35 stocks, non-broad) over 100-stock index buckets
                        n_st = len(stocks_in_th)
                        sc = (1000 if not is_broad else 0) + (300 if 5 <= n_st <= 35 else 100) - abs(n_st - 15)
                        if sc > best_score:
                            best_score = sc
                            best_peers = stocks_in_th
                            best_th_name = th_nm
                            self_rec = matched
                if self_rec is not None:
                    if st_per <= 0:
                        st_per = _parse_float_safe(self_rec.get("PER") or self_rec.get("per"))
                    if st_pbr <= 0:
                        st_pbr = _parse_float_safe(self_rec.get("PBR") or self_rec.get("pbr"))
                if len(best_peers) >= 3 and (st_per > 0 or st_pbr > 0):
                    peer_pers = sorted(_parse_float_safe(s.get("PER") or s.get("per")) for s in best_peers if 0 < _parse_float_safe(s.get("PER") or s.get("per")) < 200)
                    peer_pbrs = sorted(_parse_float_safe(s.get("PBR") or s.get("pbr")) for s in best_peers if 0 < _parse_float_safe(s.get("PBR") or s.get("pbr")) < 30)
                    med_per = round(peer_pers[len(peer_pers) // 2], 1) if peer_pers else None
                    med_pbr = round(peer_pbrs[len(peer_pbrs) // 2], 2) if peer_pbrs else None
                    verdict = "업종 평균 수준"
                    if med_per and st_per > 0:
                        if st_per <= med_per * 0.8:
                            verdict = "동일 테마 대비 저평가"
                        elif st_per >= med_per * 1.35:
                            verdict = "동일 테마 대비 프리미엄"
                    elif med_pbr and st_pbr > 0:
                        if st_pbr <= med_pbr * 0.8:
                            verdict = "동일 테마 대비 저PBR"
                        elif st_pbr >= med_pbr * 1.35:
                            verdict = "동일 테마 대비 고PBR"
                    result["sectorValuation"] = {
                        "sectorName": best_th_name[:32],
                        "peerCount": len(best_peers),
                        "stockPer": round(st_per, 1) if st_per > 0 else None,
                        "sectorMedianPer": med_per,
                        "stockPbr": round(st_pbr, 2) if st_pbr > 0 else None,
                        "sectorMedianPbr": med_pbr,
                        "verdict": verdict,
                        "foreignRate": (result.get("totalInfos") or {}).get("foreignRate", {}).get("value") or "",
                        "dividendYield": (result.get("totalInfos") or {}).get("dividendYieldRatio", {}).get("value") or "",
                    }
    except Exception:
        pass

    if result.get("closePrice") is not None or result.get("totalInfos") or result.get("news") or result.get("dealTrends"):
        _cache_set(
            _stock_briefing_cache,
            clean_code,
            {"ts": now_ts, "data": result},
            max_size=120 if os.getenv("RENDER") else 300,
            ttl_sec=1800,
        )
    return result


_investor_flow_cache = {}  # key: clean_code -> {"ts": float, "data": dict}


def _parse_int_safe(val) -> int:
    if val is None:
        return 0
    s = str(val).replace(",", "").replace("+", "").strip()
    if not s or s == "-":
        return 0
    try:
        return int(float(s))
    except Exception:
        return 0


def _parse_float_safe(val) -> float:
    if val is None:
        return 0.0
    s = str(val).replace(",", "").replace("%", "").replace("+", "").replace("배", "").replace("원", "").strip()
    if not s or s == "-":
        return 0.0
    try:
        return float(s)
    except Exception:
        m = re.search(r"-?\d+(?:\.\d+)?", s)
        return float(m.group(0)) if m else 0.0


@app.get("/api/stocks/investor-flow/{code}")
def get_stock_investor_flow(request: Request, code: str, days: int = 240):
    """KRX 일별 외국인·기관·개인 순매수 수량 (최대 240거래일, 매집 가격대 추정용)"""
    _check_rate_limit("stocks_investor_flow", get_client_ip(request), max_req=30, window_sec=60.0)
    clean_code = _validate_ticker_code(code)
    if clean_code.upper().startswith("KRW-"):
        return {
            "code": clean_code.upper(),
            "market": "CRYPTO",
            "supported": False,
            "flows": [],
            "note": "가상자산(업비트 원화)은 주식 주체별 순매수 공시가 없어 거래량 매물대(VPVR) 모드를 사용합니다."
        }
    is_kr_code = bool(re.match(r"^[0-9A-Z]{6}$", clean_code) and any(ch.isdigit() for ch in clean_code[:3]))
    if not is_kr_code:
        return {
            "code": clean_code,
            "market": "US",
            "supported": False,
            "flows": [],
            "note": "미국 증시는 일별 투자자 주체별 순매수를 공시하지 않아 거래량 매물대(VPVR) 모드를 사용합니다."
        }

    target_days = max(60, min(int(days or 240), 240))
    now_ts = time.time()
    cached = _investor_flow_cache.get(clean_code)
    if cached and (now_ts - cached["ts"] < 900):
        c_data = cached["data"]
        flows_all = c_data.get("flows", [])
        if len(flows_all) >= target_days or c_data.get("complete"):
            return {**c_data, "flows": flows_all[-target_days:]}

    with _get_chart_key_lock(f"invflow:{clean_code}"):
        now_ts = time.time()
        cached = _investor_flow_cache.get(clean_code)
        if cached and (now_ts - cached["ts"] < 900):
            c_data = cached["data"]
            flows_all = c_data.get("flows", [])
            if len(flows_all) >= target_days or c_data.get("complete"):
                return {**c_data, "flows": flows_all[-target_days:]}
        return _fetch_investor_flow_locked(clean_code, target_days, now_ts)


def _fetch_investor_flow_locked(clean_code: str, target_days: int, now_ts: float):
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
        "Referer": f"https://m.stock.naver.com/domestic/stock/{clean_code}/investor"
    }

    by_date = {}
    cursor_bizdate = None
    max_pages = max(1, (target_days + 59) // 60)
    complete = False

    for _ in range(max_pages):
        url = f"https://m.stock.naver.com/api/stock/{clean_code}/trend?pageSize=60"
        if cursor_bizdate:
            url += f"&bizdate={cursor_bizdate}"
        try:
            r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=6)
            if r.status_code != 200:
                break
            rows = r.json()
            if not isinstance(rows, list) or len(rows) == 0:
                complete = True
                break
            oldest_raw = None
            added = 0
            for row in rows:
                bdate = str(row.get("bizdate") or "").strip()
                if len(bdate) != 8 or not bdate.isdigit():
                    continue
                oldest_raw = bdate
                iso_date = f"{bdate[:4]}-{bdate[4:6]}-{bdate[6:8]}"
                if iso_date not in by_date:
                    by_date[iso_date] = {
                        "date": iso_date,
                        "foreign": _parse_int_safe(row.get("foreignerPureBuyQuant")),
                        "inst": _parse_int_safe(row.get("organPureBuyQuant")),
                        "retail": _parse_int_safe(row.get("individualPureBuyQuant")),
                        "close": _parse_int_safe(row.get("closePrice")),
                        "volume": _parse_int_safe(row.get("accumulatedTradingVolume")),
                        "foreignRatio": _parse_float_safe(row.get("foreignerHoldRatio")),
                    }
                    added += 1
            if not oldest_raw or added == 0 or len(rows) < 60:
                complete = True
                break
            cursor_bizdate = oldest_raw
        except Exception:
            break

    flows_sorted = [by_date[k] for k in sorted(by_date.keys())]
    payload = {
        "code": clean_code,
        "market": "KR",
        "supported": True,
        "count": len(flows_sorted),
        "complete": complete or len(flows_sorted) >= 240,
        "flows": flows_sorted,
    }
    if flows_sorted:
        _cache_set(_investor_flow_cache, clean_code, {"ts": now_ts, "data": payload}, max_size=80 if os.getenv("RENDER") else 300, ttl_sec=900)
    return {**payload, "flows": flows_sorted[-target_days:]}

_stock_chart_cache = {}  # key: f"{clean_code}:{periodType}" -> {"ts": float, "data": dict}
class _WeakLock:
    __slots__ = ("lock", "__weakref__")
    def __init__(self):
        self.lock = threading.Lock()
    def __enter__(self):
        return self.lock.__enter__()
    def __exit__(self, *args):
        return self.lock.__exit__(*args)


_chart_inflight_locks: "weakref.WeakValueDictionary[str, _WeakLock]" = weakref.WeakValueDictionary()
_chart_locks_guard = threading.Lock()


def _get_chart_key_lock(key: str) -> _WeakLock:
    with _chart_locks_guard:
        lk = _chart_inflight_locks.get(key)
        if lk is None:
            lk = _WeakLock()
            _chart_inflight_locks[key] = lk
        return lk


_ALLOWED_CHART_PERIODS = frozenset({"dayCandle", "weekCandle", "monthCandle", "yearCandle", "day", "week", "month", "year"})


_chart_negative_cache = {}  # [v153 P0-07] Short 60s negative cache for 404/invalid tickers to block outbound amplification
_CHART_SWR_POOL = None
_CHART_SWR_POOL_LOCK = threading.Lock()


def _get_chart_swr_pool():
    global _CHART_SWR_POOL
    if _CHART_SWR_POOL is None:
        with _CHART_SWR_POOL_LOCK:
            if _CHART_SWR_POOL is None:
                from concurrent.futures import ThreadPoolExecutor
                _CHART_SWR_POOL = ThreadPoolExecutor(
                    max_workers=4 if os.getenv("RENDER") else 8,
                    thread_name_prefix="chart_swr",
                )
    return _CHART_SWR_POOL


def _commit_chart_cache_entry(clean_key: str, result: Dict[str, Any], cache_ttl: float, now_ts: Optional[float] = None) -> Tuple[Optional[Dict[str, Any]], bool]:
    """[v233 A02] Unified lock-safe chart cache commit used by BOTH sync fetch and SWR background worker.
    Never overwrites an existing complete cached history with a shorter partial fallback;
    keeps partial TTL short and pre-encodes bytes+ETag consistently across both paths.
    Returns (stored_or_kept_entry, was_written)."""
    if not isinstance(result, dict) or not result.get("priceInfos"):
        return None, False
    ts_now = time.time() if now_ts is None else float(now_ts)
    is_partial = bool(result.get("partial"))
    new_len = len(result.get("priceInfos") or [])
    _chart_cap = 160 if os.getenv("RENDER") else 500
    with _MEM_CACHE_LOCK:
        prev = _stock_chart_cache.get(clean_key)
        prev_complete = (
            isinstance(prev, dict)
            and isinstance(prev.get("data"), dict)
            and not prev["data"].get("partial")
            and len(prev["data"].get("priceInfos") or []) > new_len
        )
        if is_partial and prev_complete and isinstance(prev, dict):
            # Preserve complete history; record short retry cooldown so SWR doesn't thrash
            prev["partial_retry_at"] = ts_now + 30.0
            return prev, False
        store_ts = (ts_now - max(0.0, float(cache_ttl) - min(30.0, float(cache_ttl)))) if is_partial else ts_now
        _enc_ch = _encode_cached_json_payload(result)
        entry = {
            "ts": store_ts,
            "data": result,
            "bytes": _enc_ch["bytes"],
            "etag": _enc_ch["etag"],
        }
        _stock_chart_cache[clean_key] = entry
        _chart_negative_cache.pop(clean_key, None)
    _prune_ttl_cache(_stock_chart_cache, max_size=_chart_cap, ttl_sec=3600)
    return entry, True


@app.get("/api/chart/{code}")
def get_stock_chart(request: Request, code: str, periodType: str = "dayCandle", range: str = ""):
    _check_rate_limit("stock_chart", get_client_ip(request), max_req=70, window_sec=60.0)
    clean_code = _validate_ticker_code(code)
    period_clean = str(periodType or "dayCandle").strip()
    # [v235 S22] Preserve case-sensitive '1M' (Monthly) so it never gets lowercased to '1m' (1-minute)
    if period_clean == "1M":
        period_clean = "monthCandle"
    if period_clean not in _ALLOWED_CHART_PERIODS and _parse_intraday_spec(period_clean) is None:
        raise HTTPException(status_code=400, detail="Invalid periodType")
    periodType = period_clean
    range_norm = "10y" if (str(range or "").strip().lower() == "10y" and periodType in ("dayCandle", "day")) else ""
    clean_key = f"{clean_code}:{periodType}:{range_norm}" if range_norm else f"{clean_code}:{periodType}"
    now_ts = time.time()
    with _MEM_CACHE_LOCK:
        neg_ts = _chart_negative_cache.get(clean_key)
        if neg_ts and (now_ts - float(neg_ts) < 60.0):
            raise HTTPException(status_code=404, detail="Chart data not found")
    cached = _stock_chart_cache.get(clean_key)
    is_intra = _parse_intraday_spec(periodType) is not None or periodType == "day"
    if clean_code.startswith("KRW-"):
        cache_ttl = 15 if is_intra else 60
    else:
        cache_ttl = 90 if is_intra else (600 if _is_kr_market_open_kst() else 1800)
    if cached:
        age = now_ts - cached["ts"]
        _cached_partial = bool(isinstance(cached.get("data"), dict) and cached["data"].get("partial"))
        _retry_after = float(cached.get("partial_retry_at") or 0.0)
        # [v234 B04] Honor partial_retry_at cooldown even when age >= 3600 so Upbit 429 never thrashes synchronously
        if age < cache_ttl or (now_ts < _retry_after and not _cached_partial):
            if "bytes" not in cached or "etag" not in cached:
                enc_c = _encode_cached_json_payload(cached["data"])
                cached["bytes"] = enc_c["bytes"]
                cached["etag"] = enc_c["etag"]
            _cc_hit = "no-store" if (_cached_partial or age >= cache_ttl) else f"public, max-age={min(60, cache_ttl)}"
            return _serve_preencoded_json(request, cached["bytes"], cached["etag"], _cc_hit)
        if age < 3600:
            _swr_cap = 8 if os.getenv("RENDER") else 24
            with _swr_lock:
                should_spawn = (now_ts >= _retry_after) and (clean_key not in _chart_swr_inflight) and (len(_chart_swr_inflight) < _swr_cap)
                if should_spawn:
                    _chart_swr_inflight.add(clean_key)
            if should_spawn:
                def _bg_chart():
                    try:
                        res = _fetch_stock_chart_uncached(clean_code, periodType, chart_range=range_norm)
                        if isinstance(res, dict) and res.get("priceInfos"):
                            _commit_chart_cache_entry(clean_key, res, cache_ttl)
                    except Exception:
                        pass
                    finally:
                        with _swr_lock:
                            _chart_swr_inflight.discard(clean_key)
                try:
                    _get_chart_swr_pool().submit(_bg_chart)
                except Exception:
                    with _swr_lock:
                        _chart_swr_inflight.discard(clean_key)
            if "bytes" not in cached or "etag" not in cached:
                enc_c = _encode_cached_json_payload(cached["data"])
                cached["bytes"] = enc_c["bytes"]
                cached["etag"] = enc_c["etag"]
            _cc_swr = "no-store" if _cached_partial else f"public, max-age={min(30, cache_ttl)}"
            return _serve_preencoded_json(request, cached["bytes"], cached["etag"], _cc_swr)
    key_lock = _get_chart_key_lock(clean_key)
    with key_lock:
        now_ts = time.time()
        cached = _stock_chart_cache.get(clean_key)
        _cached_partial_lk = bool(cached and isinstance(cached.get("data"), dict) and cached["data"].get("partial"))
        _retry_after_lk = float(cached.get("partial_retry_at") or 0.0) if cached else 0.0
        if cached and ((now_ts - cached["ts"] < cache_ttl) or (now_ts < _retry_after_lk and not _cached_partial_lk)):
            _cached_partial = _cached_partial_lk
            if "bytes" not in cached or "etag" not in cached:
                enc_c = _encode_cached_json_payload(cached["data"])
                cached["bytes"] = enc_c["bytes"]
                cached["etag"] = enc_c["etag"]
            return _serve_preencoded_json(request, cached["bytes"], cached["etag"], "no-store" if _cached_partial else f"public, max-age={min(60, cache_ttl)}")
        try:
            result = _fetch_stock_chart_uncached(clean_code, periodType, chart_range=range_norm)
        except HTTPException as he:
            if he.status_code == 404:
                with _MEM_CACHE_LOCK:
                    _chart_negative_cache[clean_key] = now_ts
                    if len(_chart_negative_cache) > 500:
                        _chart_negative_cache.clear()
            raise
        if isinstance(result, dict) and result.get("priceInfos"):
            committed_entry, was_written = _commit_chart_cache_entry(clean_key, result, cache_ttl, now_ts=now_ts)
            if result.get("partial") and not was_written:
                # [v234 B04] Serve preserved complete history (committed_entry) instead of degraded 200-bar partial
                if committed_entry is not None and committed_entry.get("bytes") and committed_entry.get("etag"):
                    return _serve_preencoded_json(request, committed_entry["bytes"], committed_entry["etag"], "no-store")
                _enc_p = _encode_cached_json_payload(result)
                return _serve_preencoded_json(request, _enc_p["bytes"], _enc_p["etag"], "no-store")
            if committed_entry is not None:
                _cc_sync = "no-store" if result.get("partial") else f"public, max-age={min(60, cache_ttl)}"
                return _serve_preencoded_json(request, committed_entry["bytes"], committed_entry["etag"], _cc_sync)
        elif not result or (isinstance(result, dict) and not result.get("priceInfos")):
            with _MEM_CACHE_LOCK:
                _chart_negative_cache[clean_key] = now_ts
                if len(_chart_negative_cache) > 500:
                    _chart_negative_cache.clear()
        return result

def _parse_intraday_spec(periodType: str):
    """분/시봉 요청(1m~8h, minute1~minute60 등)을 (목표 분단위, Yahoo native interval, Yahoo range, 리샘플 여부)로 정규화"""
    raw_pt = str(periodType or "").strip()
    if raw_pt == "1M":
        return None
    pt = raw_pt.lower()
    spec_map = {
        "1m": (1, "1m", "5d", False),
        "minute1": (1, "1m", "5d", False),
        "2m": (2, "2m", "5d", False),
        "minute2": (2, "2m", "5d", False),
        "3m": (3, "1m", "5d", True),
        "minute3": (3, "1m", "5d", True),
        "5m": (5, "5m", "1mo", False),
        "minute5": (5, "5m", "1mo", False),
        "10m": (10, "5m", "1mo", True),
        "minute10": (10, "5m", "1mo", True),
        "15m": (15, "15m", "1mo", False),
        "minute15": (15, "15m", "1mo", False),
        "30m": (30, "30m", "1mo", False),
        "minute30": (30, "30m", "1mo", False),
        "45m": (45, "15m", "60d", True),
        "minute45": (45, "15m", "60d", True),
        "60m": (60, "60m", "3mo", False),
        "1h": (60, "60m", "3mo", False),
        "minute60": (60, "60m", "3mo", False),
        "90m": (90, "90m", "60d", False),
        "2h": (120, "60m", "6mo", True),
        "120m": (120, "60m", "6mo", True),
        "4h": (240, "60m", "1y", True),
        "240m": (240, "60m", "1y", True),
        "8h": (480, "60m", "1y", True),
        "480m": (480, "60m", "1y", True),
    }
    return spec_map.get(pt)


def _us_eastern_tz_for_ts(ts: float) -> datetime.timezone:
    """Windows 등 tzdata 미설치 환경에서도 미국 동부 서머타임(EDT UTC-4 / EST UTC-5)을 정확히 계산"""
    dt_utc = datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc)
    yr = dt_utc.year
    # 3월 둘째 일요일 07:00 UTC (02:00 EST -> 03:00 EDT)
    mar1 = datetime.datetime(yr, 3, 1, tzinfo=datetime.timezone.utc)
    mar_sun2_day = 1 + ((6 - mar1.weekday()) % 7) + 7
    dst_start = datetime.datetime(yr, 3, mar_sun2_day, 7, 0, tzinfo=datetime.timezone.utc)
    # 11월 첫째 일요일 06:00 UTC (02:00 EDT -> 01:00 EST)
    nov1 = datetime.datetime(yr, 11, 1, tzinfo=datetime.timezone.utc)
    nov_sun1_day = 1 + ((6 - nov1.weekday()) % 7)
    dst_end = datetime.datetime(yr, 11, nov_sun1_day, 6, 0, tzinfo=datetime.timezone.utc)
    return datetime.timezone(datetime.timedelta(hours=-4 if (dst_start <= dt_utc < dst_end) else -5))


def _to_yahoo_symbol(sym: str) -> str:
    """[v239 F10] Convert only US single-letter share classes (BRK.B -> BRK-B) while preserving exchange suffixes (.KS, .MI, .LS, .NYB, .HK, .T)."""
    return re.sub(r"^([A-Z]{1,5})\.([A-Z])$", r"\1-\2", str(sym or "").strip().upper())


def _resolve_yahoo_bar_tz(meta0: Optional[Dict[str, Any]], ts: float):
    """[v239 F01] Resolve exchange timezone for Yahoo chart bars so non-US indices/FX (^KS11, ^KQ11, ^N225, KRW=X) never shift back -1 day/month/year."""
    tz_name = str((meta0 or {}).get("exchangeTimezoneName") or "").strip()
    if not tz_name or tz_name in ("America/New_York", "US/Eastern"):
        return _us_eastern_tz_for_ts(ts)
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(tz_name)
    except Exception:
        pass
    _known_offsets = {
        "Asia/Seoul": 9 * 3600,
        "Asia/Tokyo": 9 * 3600,
        "Asia/Hong_Kong": 8 * 3600,
        "Asia/Taipei": 8 * 3600,
        "Asia/Shanghai": 8 * 3600,
        "Asia/Singapore": 8 * 3600,
        "UTC": 0,
        "Etc/UTC": 0,
    }
    if tz_name in _known_offsets:
        return datetime.timezone(datetime.timedelta(seconds=_known_offsets[tz_name]))
    gmtoff = (meta0 or {}).get("gmtoffset")
    if gmtoff is not None:
        try:
            return datetime.timezone(datetime.timedelta(seconds=int(gmtoff)))
        except Exception:
            pass
    return _us_eastern_tz_for_ts(ts)


def _resample_daily_period(bars: list, periodType: str, vol_key: str = "volume", price_digits: int = 4) -> list:
    """일봉 리스트를 weekCandle / monthCandle / yearCandle로 정확히 집계"""
    if not bars or periodType not in ("weekCandle", "week", "monthCandle", "month", "yearCandle", "year"):
        return bars
    if periodType in ("yearCandle", "year"):
        return _aggregate_annual_candles(bars, vol_key=vol_key, price_digits=price_digits)
    buckets: Dict[str, Dict[str, Any]] = {}
    order_keys: List[str] = []
    for it in bars:
        dt_s = str(it.get("localDate") or "")
        if len(dt_s) < 8:
            continue
        c = float(it.get("closePrice") or 0)
        if c <= 0:
            continue
        o, h, l, c = _sanitize_ohlc_bar(
            float(it.get("openPrice") or c),
            float(it.get("highPrice") or c),
            float(it.get("lowPrice") or c),
            c,
        )
        v = int(it.get(vol_key) or it.get("volume") or it.get("accumulatedTradingVolume") or 0)
        if periodType in ("monthCandle", "month"):
            bk = dt_s[:6]
            out_dt = f"{dt_s[:6]}01"
        else:
            d_obj = datetime.date(int(dt_s[:4]), int(dt_s[4:6]), int(dt_s[6:8]))
            iso_y, iso_w, _ = d_obj.isocalendar()
            bk = f"{iso_y}-W{iso_w:02d}"
            mon = d_obj - datetime.timedelta(days=d_obj.weekday())
            out_dt = mon.strftime("%Y%m%d")
        if bk not in buckets:
            buckets[bk] = {"localDate": out_dt, "openPrice": o, "highPrice": h, "lowPrice": l, "closePrice": c, vol_key: v}
            order_keys.append(bk)
        else:
            b = buckets[bk]
            if h > b["highPrice"]:
                b["highPrice"] = h
            if l < b["lowPrice"]:
                b["lowPrice"] = l
            b["closePrice"] = c
            b[vol_key] += v
    return [
        {
            "localDate": buckets[k]["localDate"],
            "openPrice": round(buckets[k]["openPrice"], price_digits),
            "highPrice": round(buckets[k]["highPrice"], price_digits),
            "lowPrice": round(buckets[k]["lowPrice"], price_digits),
            "closePrice": round(buckets[k]["closePrice"], price_digits),
            vol_key: int(buckets[k][vol_key]),
        }
        for k in order_keys
    ]


def _normalize_yahoo_intraday_tail(bars: list, interval_min: int, vol_key: str = "volume", price_digits: int = 4) -> list:
    """[M-01] Yahoo 분/시봉 말미의 중복 타임스탬프는 직전 봉에 안전 병합하고,
    인터벌 미만 간격으로 붙는 0거래량 동일 종가 스텁 봉은 isForming=True로 표시한다."""
    if not bars or len(bars) < 2:
        return bars
    out = [dict(b) for b in bars]
    # 1) 연속 중복 타임스탬프 병합
    deduped = [out[0]]
    for cur in out[1:]:
        prev = deduped[-1]
        if cur.get("localDateTime") and cur.get("localDateTime") == prev.get("localDateTime"):
            prev["highPrice"] = round(max(float(prev.get("highPrice") or 0), float(cur.get("highPrice") or 0)), price_digits)
            prev_low = float(prev.get("lowPrice") or 0)
            cur_low = float(cur.get("lowPrice") or 0)
            if prev_low > 0 and cur_low > 0:
                prev["lowPrice"] = round(min(prev_low, cur_low), price_digits)
            prev["closePrice"] = round(float(cur.get("closePrice") or prev.get("closePrice") or 0), price_digits)
            prev[vol_key] = int(prev.get(vol_key) or 0) + int(cur.get(vol_key) or 0)
        else:
            deduped.append(cur)
    if len(deduped) < 2 or not interval_min or interval_min <= 0:
        return deduped
    # 2) 말미 오프-인터벌 0거래량 스텁 봉 판별 -> isForming=True
    prev_bar = deduped[-2]
    last_bar = deduped[-1]
    dt_p = str(prev_bar.get("localDateTime") or "")
    dt_l = str(last_bar.get("localDateTime") or "")
    if len(dt_p) >= 12 and len(dt_l) >= 12:
        try:
            t_p = datetime.datetime.strptime(dt_p[:12], "%Y%m%d%H%M")
            t_l = datetime.datetime.strptime(dt_l[:12], "%Y%m%d%H%M")
            gap_min = (t_l - t_p).total_seconds() / 60.0
            last_vol = int(last_bar.get(vol_key) or 0)
            prev_c = float(prev_bar.get("closePrice") or 0)
            last_c = float(last_bar.get("closePrice") or 0)
            last_o = float(last_bar.get("openPrice") or last_c)
            last_h = float(last_bar.get("highPrice") or last_c)
            last_l = float(last_bar.get("lowPrice") or last_c)
            tol = max(1e-6, abs(prev_c) * 1e-6)
            is_same_close = abs(last_c - prev_c) <= tol
            is_flat_stub = abs(last_o - last_c) <= tol and abs(last_h - last_c) <= tol and abs(last_l - last_c) <= tol
            if 0 < gap_min < interval_min and last_vol == 0 and (is_same_close or is_flat_stub):
                last_bar["isForming"] = True
        except Exception:
            pass
    return deduped


def _resample_yahoo_intraday(raw_bars: list, bucket_min: int, tz_mode: str = "KR", vol_key: str = "accumulatedTradingVolume", price_digits: int = 2, tz_meta: Optional[dict] = None) -> list:
    """Yahoo 원시 분/시봉 리스트[(ts_unix, o, h, l, c, v)]를 거래소 현지 세션 정렬(KR 09:00 KST / US 09:30 ET / 비미국 현지 TZ)로 리샘플링"""
    if not raw_bars:
        return []
    kst_tz = datetime.timezone(datetime.timedelta(hours=9))
    ex_tz_name = str((tz_meta or {}).get("exchangeTimezoneName") or "").strip()
    eff_mode = tz_mode
    if tz_meta and ex_tz_name == "Asia/Seoul":
        eff_mode = "KR"
    elif tz_meta and ex_tz_name and not ex_tz_name.startswith("America/") and eff_mode == "US":
        eff_mode = "LOCAL"
    ny_tz = None
    if eff_mode == "US":
        try:
            from zoneinfo import ZoneInfo
            ny_tz = ZoneInfo("America/New_York")
        except Exception:
            ny_tz = None

    buckets = {}
    order_keys = []
    for ts, o_val, h_val, l_val, c_val, v_val in raw_bars:
        o_val, h_val, l_val, c_val = _sanitize_ohlc_bar(o_val, h_val, l_val, c_val)
        if eff_mode == "KR":
            dt_loc = datetime.datetime.fromtimestamp(ts, tz=kst_tz)
            total_min = dt_loc.hour * 60 + dt_loc.minute
            anchor = 540  # 09:00 KST
            if total_min >= anchor:
                aligned = anchor + ((total_min - anchor) // bucket_min) * bucket_min
            else:
                aligned = (total_min // bucket_min) * bucket_min
            bh, bm = divmod(aligned, 60)
            b_key = f"{dt_loc.strftime('%Y%m%d')}{bh:02d}{bm:02d}"
        elif eff_mode == "LOCAL":
            loc_tz = _resolve_yahoo_bar_tz(tz_meta, ts)
            dt_loc = datetime.datetime.fromtimestamp(ts, tz=loc_tz)
            total_min = dt_loc.hour * 60 + dt_loc.minute
            aligned = (total_min // bucket_min) * bucket_min
            bh, bm = divmod(aligned, 60)
            b_dt_loc = dt_loc.replace(hour=bh, minute=bm, second=0, microsecond=0)
            b_key = b_dt_loc.astimezone(datetime.timezone.utc).strftime("%Y%m%d%H%M")
        else:
            eff_ny_tz = ny_tz if ny_tz is not None else _us_eastern_tz_for_ts(ts)
            dt_ny = datetime.datetime.fromtimestamp(ts, tz=eff_ny_tz)
            total_min = dt_ny.hour * 60 + dt_ny.minute
            anchor = 570  # 09:30 ET
            if total_min >= anchor:
                aligned = anchor + ((total_min - anchor) // bucket_min) * bucket_min
            else:
                aligned = (total_min // bucket_min) * bucket_min
            bh, bm = divmod(aligned, 60)
            b_dt_ny = dt_ny.replace(hour=bh, minute=bm, second=0, microsecond=0)
            b_dt_utc = b_dt_ny.astimezone(datetime.timezone.utc)
            b_key = b_dt_utc.strftime("%Y%m%d%H%M")

        if b_key not in buckets:
            buckets[b_key] = {
                "localDateTime": b_key,
                "openPrice": round(o_val, price_digits),
                "highPrice": round(h_val, price_digits),
                "lowPrice": round(l_val, price_digits),
                "closePrice": round(c_val, price_digits),
                vol_key: v_val,
            }
            order_keys.append(b_key)
        else:
            b = buckets[b_key]
            if h_val > b["highPrice"]:
                b["highPrice"] = round(h_val, price_digits)
            if l_val < b["lowPrice"]:
                b["lowPrice"] = round(l_val, price_digits)
            b["closePrice"] = round(c_val, price_digits)
            b[vol_key] = int(b[vol_key]) + int(v_val)

    return [buckets[k] for k in order_keys]


def _aggregate_annual_candles(bars, vol_key="volume", price_digits=4):
    """월봉 리스트를 연도별(YYYY0101) 진짜 1년 1봉 OHLCV로 집계 (국내·미국 yearCandle 공통)."""
    buckets = {}
    for it in (bars or []):
        dt = str(it.get("localDate") or "")
        if len(dt) < 4:
            continue
        yr = dt[:4]
        o = float(it.get("openPrice") or 0)
        h = float(it.get("highPrice") or o)
        l = float(it.get("lowPrice") or o)
        c = float(it.get("closePrice") or o)
        v = int(it.get(vol_key) or it.get("volume") or it.get("accumulatedTradingVolume") or 0)
        if c <= 0:
            continue
        o, h, l, c = _sanitize_ohlc_bar(o, h, l, c)
        b = buckets.get(yr)
        if b is None:
            buckets[yr] = {"localDate": f"{yr}0101", "openPrice": o, "highPrice": h, "lowPrice": l, "closePrice": c, vol_key: v}
        else:
            if h > b["highPrice"]:
                b["highPrice"] = h
            if l < b["lowPrice"]:
                b["lowPrice"] = l
            b["closePrice"] = c
            b[vol_key] += v
    out = []
    for yr in sorted(buckets.keys()):
        b = buckets[yr]
        out.append({
            "localDate": b["localDate"],
            "openPrice": round(b["openPrice"], price_digits),
            "highPrice": round(b["highPrice"], price_digits),
            "lowPrice": round(b["lowPrice"], price_digits),
            "closePrice": round(b["closePrice"], price_digits),
            vol_key: int(b[vol_key]),
        })
    return out


_UPBIT_COOLDOWN_UNTIL = 0.0
_UPBIT_KRW_RE = re.compile(r"^KRW-[A-Z0-9]{1,12}$")


def _fetch_upbit_candles_sync(code: str, periodType: str = "dayCandle") -> dict:
    """
    [v174] 업비트 원화 마켓(KRW-*) 100% 무료 공개 OHLCV 캔들 조회
    - 지원 주기: 1m/2m/3m/5m/10m/15m/30m/45m/1h/90m/2h/4h/8h + dayCandle/weekCandle/monthCandle/yearCandle (및 week/month/year 별칭)
    - KST 벽시계(wall-clock) 기준 버킷 리샘플링으로 과거 봉 리페인팅 완전 차단
    """
    global _UPBIT_COOLDOWN_UNTIL
    clean = str(code or "").strip().upper()
    if not _UPBIT_KRW_RE.match(clean):
        raise HTTPException(status_code=400, detail=f"Invalid Upbit market code: {clean}")
    if time.time() < _UPBIT_COOLDOWN_UNTIL:
        raise HTTPException(status_code=503, detail="Upbit API temporary cooldown")

    pt_raw = str(periodType or "dayCandle").strip()
    pt_alias = {"day": "dayCandle", "week": "weekCandle", "month": "monthCandle", "year": "yearCandle"}
    pt = pt_alias.get(pt_raw, pt_raw)
    hdrs = {"User-Agent": "Mozilla/5.0"}

    def _fetch_one_upbit_page(ep: str, to_param: Optional[str] = None):
        global _UPBIT_COOLDOWN_UNTIL
        if time.time() < _UPBIT_COOLDOWN_UNTIL:
            return [], 429, True
        url = f"https://api.upbit.com/v1/candles/{ep}?market={clean}&count=200"
        if to_param:
            url += f"&to={to_param}"
        try:
            r = _FAST_HTTP_SESSION.get(url, headers=hdrs, timeout=8)
        except Exception:
            return [], 0, True
        status = int(r.status_code)
        if status == 429:
            _UPBIT_COOLDOWN_UNTIL = time.time() + 10.0
            return [], status, True
        if status >= 500:
            return [], status, True
        if status != 200:
            return [], status, False
        try:
            chunk = r.json()
        except Exception:
            return [], status, True
        if not isinstance(chunk, list):
            return [], status, False
        return chunk, status, False

    def _fetch_pages(ep: str, pages: int = 2):
        # [v221 / v223 D02+D03] For daily candles (pages>=3), fetch page 0 first then fetch remaining fixed-offset 200d chunks
        # with bounded max_workers=2. Retries failed chunks once; if a middle chunk still fails, truncates cleanly at the
        # contiguous newest boundary (zero 198-day silent holes!) and flags is_partial=True. Tops up to 1,000 unique bars if needed.
        if ep == "days" and pages >= 3:
            first_chunk, last_status, had_transient_err = _fetch_one_upbit_page(ep, None)
            if not first_chunk:
                return [], last_status, had_transient_err, False
            oldest_utc = first_chunk[-1].get("candle_date_time_utc") if isinstance(first_chunk[-1], dict) else None
            if len(first_chunk) < 200 or not oldest_utc:
                return list(first_chunk), last_status, had_transient_err, False
            try:
                from concurrent.futures import ThreadPoolExecutor as _UpbitTPE
                from datetime import datetime as _dt_upbit, timedelta as _td_upbit
                oldest_dt = _dt_upbit.fromisoformat(str(oldest_utc).replace("Z", "+00:00"))
                cursors = [
                    (oldest_dt - _td_upbit(days=200 * k)).strftime("%Y-%m-%dT%H:%M:%S")
                    for k in range(pages - 1)
                ]
                chunk_results: List[Optional[Tuple[Any, int, bool]]] = [None] * len(cursors)
                with _UpbitTPE(max_workers=2) as pool:
                    futs = [(idx, pool.submit(_fetch_one_upbit_page, ep, cur)) for idx, cur in enumerate(cursors)]
                    for idx, fut in futs:
                        chunk_results[idx] = fut.result()

                # Retry failed chunks at most once (sequentially, respecting 429 cooldown)
                for idx, res in enumerate(chunk_results):
                    if res is None:
                        continue
                    ch, st_code, tr_err = res
                    if tr_err and time.time() >= _UPBIT_COOLDOWN_UNTIL:
                        time.sleep(0.15)
                        chunk_results[idx] = _fetch_one_upbit_page(ep, cursors[idx])

                all_rows = list(first_chunk)
                is_partial = False
                oldest_full_utc = oldest_utc
                last_full_len = len(first_chunk)
                for idx, res_item in enumerate(chunk_results):
                    if res_item is None:
                        is_partial = True
                        break
                    ch, st_code, tr_err = res_item
                    if st_code:
                        last_status = st_code
                    if tr_err:
                        had_transient_err = True
                        # Stop before stitching past a failed chunk -> guarantees ZERO silent 198-day holes!
                        is_partial = True
                        break
                    if not ch:
                        # Newly listed coin reached pre-listing boundary cleanly
                        last_full_len = 0
                        break
                    all_rows.extend(ch)
                    last_full_len = len(ch)
                    if isinstance(ch[-1], dict) and ch[-1].get("candle_date_time_utc"):
                        oldest_full_utc = ch[-1]["candle_date_time_utc"]
                    if len(ch) < 200:
                        break

                # [v223 D03] If all chunks succeeded and coin has deep history (>=200 on last chunk) but unique days < 200*pages,
                # perform at most 1 bounded supplemental fetch to guarantee exact 1,000 unique candles.
                if not is_partial and last_full_len >= 200 and oldest_full_utc:
                    uniq_days = {r.get("candle_date_time_kst") for r in all_rows if isinstance(r, dict) and r.get("candle_date_time_kst")}
                    target_days = 200 * pages
                    if len(uniq_days) < target_days and time.time() >= _UPBIT_COOLDOWN_UNTIL:
                        extra_ch, extra_st, extra_err = _fetch_one_upbit_page(ep, oldest_full_utc)
                        if extra_st:
                            last_status = extra_st
                        if extra_ch and not extra_err:
                            all_rows.extend(extra_ch)

                return all_rows, last_status, had_transient_err, is_partial
            except Exception:
                # Seamless fallback to sequential pagination below if cursor parse fails
                pass

        all_rows = []
        to_param = None
        last_status = 0
        had_transient_err = False
        is_partial = False
        for p_idx in range(pages):
            if p_idx > 0:
                time.sleep(0.04)
            chunk, last_status, tr_err = _fetch_one_upbit_page(ep, to_param)
            if tr_err:
                had_transient_err = True
                if all_rows:
                    is_partial = True
                break
            if not chunk:
                break
            all_rows.extend(chunk)
            oldest_utc = chunk[-1].get("candle_date_time_utc") if isinstance(chunk[-1], dict) else None
            if not oldest_utc or len(chunk) < 200:
                break
            to_param = oldest_utc
        return all_rows, last_status, had_transient_err, is_partial

    spec = _parse_intraday_spec(pt)
    is_intra = spec is not None
    target_bucket_min = 0
    upbit_ep = "days"
    pages = 2

    if is_intra:
        mins = spec[0] if isinstance(spec, tuple) else int(spec)
        if mins in (1, 3, 5, 10, 15, 30, 60, 240):
            upbit_ep = f"minutes/{mins}"
            pages = 2
        elif mins == 2:
            upbit_ep = "minutes/1"
            target_bucket_min = 2
            pages = 2
        elif mins == 45:
            upbit_ep = "minutes/15"
            target_bucket_min = 45
            pages = 2
        elif mins == 90:
            upbit_ep = "minutes/30"
            target_bucket_min = 90
            pages = 2
        elif mins == 120:
            upbit_ep = "minutes/60"
            target_bucket_min = 120
            pages = 2
        elif mins == 480:
            # [v180 D-03] Use 1h candles (pages=4 -> 800h = 100 exact KST 00/08/16h bars) to eliminate UTC minutes/240 1h bleed
            upbit_ep = "minutes/60"
            target_bucket_min = 480
            pages = 4
        else:
            upbit_ep = "minutes/60"
            pages = 2
    elif pt == "weekCandle":
        upbit_ep = "weeks"
        pages = 2
    elif pt == "monthCandle":
        upbit_ep = "months"
        pages = 1
    elif pt == "yearCandle":
        upbit_ep = "months"
        pages = 1
    else:
        upbit_ep = "days"
        pages = 5

    raw, last_status, had_transient_err, is_partial = _fetch_pages(upbit_ep, pages=pages)
    if not raw:
        # [v178 B-12] Never poison 60s _chart_negative_cache on transient Upbit 429/5xx/network errors
        if had_transient_err or last_status in (429, 500, 502, 503, 504) or time.time() < _UPBIT_COOLDOWN_UNTIL:
            raise HTTPException(status_code=503, detail=f"Upbit API temporary unavailable ({last_status or 'timeout'})")
        raise HTTPException(status_code=404, detail=f"Upbit chart data not found for {clean}")

    # Upbit returns newest-first -> reverse to chronological ascending & deduplicate
    seen_k = set()
    asc: List[Dict[str, Any]] = []
    for row in reversed(raw):
        if not isinstance(row, dict):
            continue
        kst = str(row.get("candle_date_time_kst") or "")
        if not kst or kst in seen_k:
            continue
        seen_k.add(kst)
        try:
            o = float(row.get("opening_price") or 0)
            h = float(row.get("high_price") or 0)
            l = float(row.get("low_price") or 0)
            c = float(row.get("trade_price") or 0)
            v = float(row.get("candle_acc_trade_volume") or 0)
            o, h, l, c = _sanitize_ohlc_bar(o, h, l, c)
            if c <= 0:
                continue
            asc.append({"kst": kst, "o": o, "h": h, "l": l, "c": c, "v": v})
        except Exception:
            continue
    # [v221 / v223 D03] Guarantee strict chronological ascending order & cap daily candles at exact 1,000 bars
    asc.sort(key=lambda x: x["kst"])
    if upbit_ep == "days" and len(asc) > 1000:
        asc = asc[-1000:]

    # Wall-clock KST bucket resampling for 2m / 45m / 90m / 2h / 8h (zero historical repainting)
    if is_intra and target_bucket_min > 0 and asc:
        buckets: Dict[str, Dict[str, Any]] = {}
        bucket_order: List[str] = []
        for x in asc:
            d_part = x["kst"][:10]
            t_part = x["kst"][11:16]
            try:
                hh, mm = int(t_part[:2]), int(t_part[3:5])
            except Exception:
                continue
            total_m = hh * 60 + mm
            b_start_m = (total_m // target_bucket_min) * target_bucket_min
            bh, bm = divmod(b_start_m, 60)
            b_kst = f"{d_part}T{bh:02d}:{bm:02d}:00"
            if b_kst not in buckets:
                buckets[b_kst] = {"kst": b_kst, "o": x["o"], "h": x["h"], "l": x["l"], "c": x["c"], "v": x["v"]}
                bucket_order.append(b_kst)
            else:
                g = buckets[b_kst]
                g["h"] = max(g["h"], x["h"])
                g["l"] = min(g["l"], x["l"])
                g["c"] = x["c"]
                g["v"] += x["v"]
        asc = [buckets[k] for k in bucket_order]
    elif pt == "yearCandle":
        by_yr: Dict[str, Dict[str, Any]] = {}
        for x in asc:
            yr = x["kst"][:4]
            if yr not in by_yr:
                by_yr[yr] = {"kst": f"{yr}-01-01T00:00:00", "o": x["o"], "h": x["h"], "l": x["l"], "c": x["c"], "v": x["v"]}
            else:
                g = by_yr[yr]
                g["h"] = max(g["h"], x["h"])
                g["l"] = min(g["l"], x["l"])
                g["c"] = x["c"]
                g["v"] += x["v"]
        asc = [by_yr[y] for y in sorted(by_yr.keys())]

    price_infos = []
    for x in asc:
        digits = x["kst"].replace("-", "").replace("T", "").replace(":", "")
        if is_intra:
            price_infos.append({
                "localDateTime": digits[:14],
                "openPrice": x["o"],
                "highPrice": x["h"],
                "lowPrice": x["l"],
                "closePrice": x["c"],
                "accumulatedTradingVolume": round(x["v"], 4),
            })
        else:
            price_infos.append({
                "localDate": digits[:8],
                "openPrice": x["o"],
                "highPrice": x["h"],
                "lowPrice": x["l"],
                "closePrice": x["c"],
                "accumulatedTradingVolume": round(x["v"], 4),
            })

    out_payload: Dict[str, Any] = {
        "code": clean,
        "periodType": pt,
        "provider": "Upbit 실시간 API",
        "isCrypto": True,
        "partial": bool(is_partial),
        "priceInfos": price_infos,
    }
    if is_partial:
        out_payload["partialReason"] = "일부 과거 구간 조회 지연으로 끊김 없는 최신 연속 구간만 표시합니다."
    return out_payload


def _fetch_stock_chart_uncached(code: str, periodType: str = "dayCandle", chart_range: str = ""):
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
        # 해외 주식 판별 (한국 6자리 종목코드 예: 005930, 0233A0는 국내 주식; KRW-*는 업비트 원화 코인)
        clean_code = code.strip().upper()
        if clean_code.startswith("KRW-"):
            return _fetch_upbit_candles_sync(clean_code, periodType)
        is_korean = (len(clean_code) == 6 and any(ch.isdigit() for ch in clean_code[:3])) or clean_code.isdigit()
        is_overseas = not is_korean
        if is_overseas:
            import urllib.parse
            ticker = clean_code
            idx_alias = {
                "KOSPI": "^KS11",
                "KOSDAQ": "^KQ11",
                "NASDAQ": "^IXIC",
                "SP500": "^GSPC",
                "SOX": "^SOX",
                "DOW": "^DJI",
                "NBI": "^NBI",
                "RUT": "^RUT",
                "WTI": "CL=F",
                "GOLD": "GC=F",
                "USDKRW": "KRW=X",
                "BTC": "BTC-USD",
            }
            if ticker in idx_alias:
                base_ticker = ticker
                yf_ticker = urllib.parse.quote(idx_alias[ticker])
            elif ticker.startswith("^"):
                base_ticker = ticker
                yf_ticker = urllib.parse.quote(ticker)
            else:
                base_ticker = ticker.split('.')[0] if ticker.endswith(('.O', '.N', '.K', '.A')) else ticker
                yf_ticker = urllib.parse.quote(_to_yahoo_symbol(base_ticker))

            # 1차: Yahoo Finance v8 Chart API (전 세계 모든 미국 주식·ETF 6,000+ 실시간 지원 — 일봉 기본 5년/온디맨드 10년 + 주봉 20년 + 월봉 전체(3mo 강제축소 시 30y 정통월봉 폴백) + 전 분/시봉 1m~8h)
            yf_interval = "1d"
            yf_range = "10y" if chart_range == "10y" else "5y"
            us_intra_spec = _parse_intraday_spec(periodType)
            us_bucket_min = None
            us_needs_resample = False
            if periodType in ("weekCandle", "week"):
                yf_interval = "1wk"
                yf_range = "20y"
            elif periodType in ("monthCandle", "month"):
                yf_interval = "1mo"
                yf_range = "max"
            elif periodType in ("yearCandle", "year"):
                yf_interval = "1mo"
                yf_range = "max"
            elif us_intra_spec is not None:
                us_bucket_min, yf_interval, yf_range, us_needs_resample = us_intra_spec
            elif periodType == "day":
                yf_interval = "5m"
                yf_range = "5d"

            is_us_week = periodType in ("weekCandle", "week")
            is_us_month = periodType in ("monthCandle", "month")

            for yf_host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
                yf_url = f"https://{yf_host}/v8/finance/chart/{yf_ticker}?interval={yf_interval}&range={yf_range}"
                try:
                    yr = _FAST_HTTP_SESSION.get(yf_url, headers=headers, timeout=5)
                    if yr.status_code == 200:
                        ydata = yr.json()
                        result_list = (ydata.get("chart") or {}).get("result") or []
                        if result_list:
                            res0 = result_list[0]
                            meta0 = res0.get("meta") or {}
                            actual_gran = str(meta0.get("dataGranularity") or yf_interval)
                            eff_range = yf_range
                            # [v197 D01] Yahoo silently downgrades interval=1mo&range=max to 3mo (quarterly) on long-lived tickers like AAPL.
                            # Detect granularity mismatch and re-fetch with range=30y to preserve true 1mo bars.
                            if is_us_month and actual_gran != "1mo":
                                for _fb_range in ("30y", "10y"):
                                    try:
                                        yr_30 = _FAST_HTTP_SESSION.get(
                                            f"https://{yf_host}/v8/finance/chart/{yf_ticker}?interval=1mo&range={_fb_range}",
                                            headers=headers,
                                            timeout=5,
                                        )
                                        if yr_30.status_code == 200:
                                            ydata_30 = yr_30.json()
                                            r30_list = (ydata_30.get("chart") or {}).get("result") or []
                                            if r30_list and (r30_list[0].get("timestamp") or []):
                                                cand_gran = str(((r30_list[0].get("meta") or {}).get("dataGranularity")) or "1mo")
                                                if cand_gran == "1mo":
                                                    res0 = r30_list[0]
                                                    meta0 = res0.get("meta") or {}
                                                    actual_gran = cand_gran
                                                    eff_range = _fb_range
                                                    break
                                    except Exception:
                                        pass
                                # [v223 D04] Never silently accept downgraded 3mo quarterly bars as 1mo monthly bars
                                if actual_gran != "1mo":
                                    continue
                            timestamps = res0.get("timestamp") or []
                            quote_list = ((res0.get("indicators") or {}).get("quote")) or []
                            if timestamps and quote_list:
                                q = quote_list[0]
                                opens = q.get("open") or []
                                highs = q.get("high") or []
                                lows = q.get("low") or []
                                closes = q.get("close") or []
                                vols = q.get("volume") or []
                                is_intra = yf_interval.endswith("m") or yf_interval.endswith("h")
                                priceInfos = []
                                raw_intra_bars = []
                                seen_dates = set()
                                last_period_key = None
                                for idx_t, ts in enumerate(timestamps):
                                    if idx_t >= len(closes) or closes[idx_t] is None:
                                        continue
                                    c_val = float(closes[idx_t])
                                    if c_val <= 0:
                                        continue
                                    o_val = float(opens[idx_t]) if (idx_t < len(opens) and opens[idx_t] is not None) else c_val
                                    h_val = float(highs[idx_t]) if (idx_t < len(highs) and highs[idx_t] is not None) else max(o_val, c_val)
                                    l_val = float(lows[idx_t]) if (idx_t < len(lows) and lows[idx_t] is not None) else min(o_val, c_val)
                                    o_val, h_val, l_val, c_val = _sanitize_ohlc_bar(o_val, h_val, l_val, c_val)
                                    v_val = int(vols[idx_t]) if (idx_t < len(vols) and vols[idx_t] is not None) else 0
                                    if is_intra and us_needs_resample and us_bucket_min:
                                        raw_intra_bars.append((ts, o_val, h_val, l_val, c_val, v_val))
                                    elif is_intra:
                                        # [v241 V17] Align non-resampled KRX index intraday candles (^KS11/^KQ11/^KS200) to KST so 1m~1h match 3m/10m/2h (eliminates -9h shift)
                                        _ex_tz_i = str(meta0.get("exchangeTimezoneName") or "").strip()
                                        _is_seoul_i = (_ex_tz_i == "Asia/Seoul")
                                        _intra_tz = datetime.timezone(datetime.timedelta(hours=9)) if _is_seoul_i else datetime.timezone.utc
                                        dt_obj = datetime.datetime.fromtimestamp(ts, tz=_intra_tz)
                                        priceInfos.append({
                                            "localDateTime": dt_obj.strftime("%Y%m%d%H%M"),
                                            "openPrice": round(o_val, 4),
                                            "highPrice": round(h_val, 4),
                                            "lowPrice": round(l_val, 4),
                                            "closePrice": round(c_val, 4),
                                            "volume": v_val
                                        })
                                    else:
                                        # [v239 F01] Use actual security exchange timezone (Asia/Seoul, Asia/Tokyo, Europe/London, etc.) so non-US indices/FX never shift back -1 day/month/year
                                        dt_obj = datetime.datetime.fromtimestamp(ts, tz=_resolve_yahoo_bar_tz(meta0, ts))
                                        d_str = dt_obj.strftime("%Y%m%d")
                                        bar_obj = {
                                            "localDate": d_str,
                                            "openPrice": round(o_val, 4),
                                            "highPrice": round(h_val, 4),
                                            "lowPrice": round(l_val, 4),
                                            "closePrice": round(c_val, 4),
                                            "volume": v_val
                                        }
                                        # [v197 D02] Coalesce Yahoo trailing live-period duplicate bar into the active US week/month bar
                                        cur_period_key = None
                                        if is_us_week:
                                            iso_y, iso_w, _ = dt_obj.isocalendar()
                                            cur_period_key = (iso_y, iso_w)
                                        elif is_us_month:
                                            cur_period_key = d_str[:6]
                                        if cur_period_key is not None and priceInfos and last_period_key == cur_period_key:
                                            prev_bar = priceInfos[-1]
                                            if prev_bar["localDate"] == d_str:
                                                priceInfos[-1] = bar_obj
                                            else:
                                                merged_o = float(prev_bar["openPrice"])
                                                merged_h = max(float(prev_bar["highPrice"]), float(bar_obj["highPrice"]))
                                                merged_l = min(float(prev_bar["lowPrice"]), float(bar_obj["lowPrice"]))
                                                merged_c = float(bar_obj["closePrice"])
                                                merged_o, merged_h, merged_l, merged_c = _sanitize_ohlc_bar(merged_o, merged_h, merged_l, merged_c)
                                                # [v223 D01] Yahoo 1wk/1mo parent bar already includes cumulative period volume; trailing live snapshot overlaps -> idempotent max()
                                                merged_v = max(prev_bar["volume"], bar_obj["volume"])
                                                priceInfos[-1] = {
                                                    "localDate": prev_bar["localDate"],
                                                    "openPrice": round(merged_o, 4),
                                                    "highPrice": round(merged_h, 4),
                                                    "lowPrice": round(merged_l, 4),
                                                    "closePrice": round(merged_c, 4),
                                                    "volume": int(merged_v),
                                                }
                                            continue
                                        if priceInfos and priceInfos[-1]["localDate"] == d_str:
                                            priceInfos[-1] = bar_obj
                                            continue
                                        if d_str in seen_dates:
                                            continue
                                        seen_dates.add(d_str)
                                        last_period_key = cur_period_key
                                        priceInfos.append(bar_obj)
                                if is_intra and us_needs_resample and us_bucket_min and raw_intra_bars:
                                    priceInfos = _resample_yahoo_intraday(raw_intra_bars, us_bucket_min, tz_mode="US", vol_key="volume", price_digits=4, tz_meta=meta0)
                                elif periodType in ("yearCandle", "year") and priceInfos:
                                    priceInfos = _aggregate_annual_candles(priceInfos, vol_key="volume", price_digits=4)
                                if is_intra and priceInfos:
                                    eff_us_min = us_bucket_min or (5 if yf_interval == "5m" else (60 if yf_interval == "60m" else (int(yf_interval[:-1]) if yf_interval.endswith("m") and yf_interval[:-1].isdigit() else 5)))
                                    priceInfos = _normalize_yahoo_intraday_tail(priceInfos, eff_us_min, vol_key="volume", price_digits=4)
                                min_bars = 2 if periodType in ("yearCandle", "year") else 5
                                if len(priceInfos) >= min_bars:
                                    meta = meta0
                                    _max_bars = 250 if is_intra else (2700 if chart_range == "10y" else (1400 if periodType in ("dayCandle", "day") else 1100))
                                    return {
                                        "symbol": base_ticker,
                                        "shortName": meta.get("shortName") or meta.get("longName") or base_ticker,
                                        "exchangeName": meta.get("exchangeName") or "US",
                                        "regularMarketPrice": meta.get("regularMarketPrice"),
                                        "chartRange": chart_range or ("5y" if periodType in ("dayCandle", "day") else eff_range),
                                        "actualGranularity": actual_gran,
                                        "localDateTimeTz": "KST" if (is_intra and str(meta.get("exchangeTimezoneName") or "").strip() == "Asia/Seoul") else "UTC",
                                        "priceInfos": priceInfos[-_max_bars:]
                                    }
                except Exception as ye:
                    pass

            # 2차: 네이버 해외 증권 포맷 후보 (.O = 나스닥, .N = 뉴욕, .A = 아멕스, .K = 아르카)
            _pt_norm = {"week": "weekCandle", "month": "monthCandle", "year": "yearCandle"}.get(periodType, periodType)
            naver_pt = _pt_norm if _pt_norm in ("dayCandle", "weekCandle", "monthCandle", "yearCandle", "day") else "dayCandle"
            candidates = [f"{base_ticker}.O", f"{base_ticker}.N", f"{base_ticker}.A", f"{base_ticker}.K", ticker]
            for cand in candidates:
                url = f"https://api.stock.naver.com/chart/foreign/item/{cand}?periodType={naver_pt}"
                try:
                    r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=4)
                    if r.status_code == 200:
                        data = r.json()
                        if data.get('priceInfos') and len(data['priceInfos']) > 0:
                            if us_intra_spec is not None and naver_pt == "dayCandle":
                                data["actualPeriod"] = "dayCandle"
                                data["periodFallback"] = True
                            return data
                except Exception:
                    pass

            # 3차: GoodStock123 Price History API 폴백 (가짜 꼬리 *1.008 합성 금지 + 주/월/년봉 집계 지원)
            try:
                gs_range = "10Y" if (chart_range == "10y" or periodType in ("weekCandle", "week", "monthCandle", "month", "yearCandle", "year")) else "5Y"
                gs_url = f"https://goodstock123.com/api/fundamentals/price-history?symbol={base_ticker}&range={gs_range}"
                gr = _FAST_HTTP_SESSION.get(gs_url, headers=headers, timeout=5)
                if gr.status_code == 200:
                    gdata = gr.json()
                    pts = gdata.get("points") or gdata.get("rows") or gdata.get("prices") or []
                    if pts:
                        priceInfos = []
                        has_real_hl = False
                        for idx_p, pt in enumerate(pts):
                            d_raw = str(pt.get("date") or pt.get("d") or "").replace("-", "")
                            c_p = pt.get("close") or pt.get("c") or pt.get("price")
                            if len(d_raw) == 8 and c_p is not None:
                                c_f = float(c_p)
                                if c_f <= 0:
                                    continue
                                raw_h = pt.get("high") or pt.get("h")
                                raw_l = pt.get("low") or pt.get("l")
                                if raw_h is not None and raw_l is not None:
                                    has_real_hl = True
                                o_f = float(pt.get("open") or pt.get("o") or c_f)
                                h_f = float(raw_h) if raw_h is not None else max(o_f, c_f)
                                l_f = float(raw_l) if raw_l is not None else min(o_f, c_f)
                                o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(o_f, h_f, l_f, c_f)
                                priceInfos.append({
                                    "localDate": d_raw,
                                    "openPrice": round(o_f, 4),
                                    "highPrice": round(h_f, 4),
                                    "lowPrice": round(l_f, 4),
                                    "closePrice": round(c_f, 4),
                                    "volume": int(pt.get("volume") or pt.get("v") or 0)
                                })
                        if priceInfos:
                            if periodType in ("weekCandle", "week", "monthCandle", "month", "yearCandle", "year"):
                                priceInfos = _resample_daily_period(priceInfos, periodType, vol_key="volume", price_digits=4)
                            is_intra_req = _parse_intraday_spec(periodType) is not None
                            return {
                                "priceInfos": priceInfos[-(2700 if chart_range == "10y" else 1400):],
                                "isCloseOnly": not has_real_hl,
                                "actualPeriod": "dayCandle" if is_intra_req else periodType,
                                "periodFallback": is_intra_req,
                            }
            except Exception:
                pass
            
            # 4차: FinanceDataReader 폴백 (주/월/년봉 집계 지원 + 거래정지 0값 보정)
            # [v215 B2] Render 512MB 환경에서는 알 수 없는 티커 1회 조회로 pandas/numpy/lxml(~100MB RSS)이 영구 상주하지 않도록 비활성화
            if not os.getenv("RENDER"):
                try:
                    import FinanceDataReader as fdr
                    clean_ticker = base_ticker
                    df = fdr.DataReader(clean_ticker)
                    if not df.empty:
                        df = df.tail(2600 if (chart_range == "10y" or periodType in ("monthCandle", "month", "yearCandle", "year")) else 1300)
                        priceInfos = []
                        for dt, row in df.iterrows():
                            c_f = float(row['Close'])
                            if c_f <= 0:
                                continue
                            o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(float(row['Open']), float(row['High']), float(row['Low']), c_f)
                            priceInfos.append({
                                "localDate": getattr(dt, "strftime", lambda _f: str(dt)[:10].replace("-", ""))('%Y%m%d'),
                                "openPrice": round(o_f, 4),
                                "highPrice": round(h_f, 4),
                                "lowPrice": round(l_f, 4),
                                "closePrice": round(c_f, 4),
                                "volume": int(row['Volume']) if 'Volume' in row else 0
                            })
                        if periodType in ("weekCandle", "week", "monthCandle", "month", "yearCandle", "year"):
                            priceInfos = _resample_daily_period(priceInfos, periodType, vol_key="volume", price_digits=4)
                        is_intra_req = _parse_intraday_spec(periodType) is not None
                        return {
                            "priceInfos": priceInfos[-(2700 if chart_range == "10y" else 1400):],
                            "actualPeriod": "dayCandle" if is_intra_req else periodType,
                            "periodFallback": is_intra_req,
                        }
                except Exception as fe:
                    print(f"[Chart API] FDR 해외 주식 조회 실패 ({ticker}):", fe)
        else:
            # 국내 주식 (코스피 / 코스닥) — 전 분/시봉(1m, 3m, 5m, 10m, 15m, 30m, 45m, 1h, 2h, 4h, 8h) 완벽 지원
            kr_intra_spec = _parse_intraday_spec(periodType)
            if kr_intra_spec is not None:
                bucket_min, y_int, y_rng, kr_needs_resample = kr_intra_spec
                # [v203 P3 / v207 P3-8] O(1) Market-aware .KQ/.KS ordering via _STOCK_MARKET_MAP
                _kr_mkt_hint = _STOCK_MARKET_MAP.get(str(code).upper(), "")
                if not _kr_mkt_hint and stock_list:
                    try:
                        for _st_item in stock_list:
                            if str(_st_item.get("code") or "").upper() == str(code).upper():
                                _kr_mkt_hint = str(_st_item.get("market") or "").upper()
                                _STOCK_MARKET_MAP[str(code).upper()] = _kr_mkt_hint
                                break
                    except Exception:
                        pass
                _sfx_order = (".KQ", ".KS") if ("KOSDAQ" in _kr_mkt_hint or "코스닥" in _kr_mkt_hint) else (".KS", ".KQ")
                # 1차: Yahoo Finance KRX 분/시봉 (.KS / .KQ) — 최근 5일~1년 분/시봉 OHLCV 확보 후 필요 시 KRX 09:00 기준 정밀 리샘플링
                kst_tz = datetime.timezone(datetime.timedelta(hours=9))
                for sfx in _sfx_order:
                    fetched_kr_intra = False
                    for yf_host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
                        try:
                            y_url = f"https://{yf_host}/v8/finance/chart/{code}{sfx}?interval={y_int}&range={y_rng}"
                            yr = _FAST_HTTP_SESSION.get(y_url, headers={'User-Agent': headers['User-Agent']}, timeout=5)
                            if yr.status_code == 404:
                                break
                            if yr.status_code == 200:
                                y_res = (yr.json().get("chart") or {}).get("result")
                                if y_res:
                                    res0 = y_res[0]
                                    ts_list = res0.get("timestamp") or []
                                    q0 = ((res0.get("indicators") or {}).get("quote") or [{}])[0]
                                    opens = q0.get("open") or []
                                    highs = q0.get("high") or []
                                    lows = q0.get("low") or []
                                    closes = q0.get("close") or []
                                    vols = q0.get("volume") or []
                                    raw_bars = []
                                    priceInfos = []
                                    for idx_t, ts in enumerate(ts_list):
                                        if idx_t >= len(closes) or closes[idx_t] is None:
                                            continue
                                        c_val = float(closes[idx_t])
                                        if c_val <= 0:
                                            continue
                                        o_val = float(opens[idx_t]) if (idx_t < len(opens) and opens[idx_t] is not None) else c_val
                                        h_val = float(highs[idx_t]) if (idx_t < len(highs) and highs[idx_t] is not None) else max(o_val, c_val)
                                        l_val = float(lows[idx_t]) if (idx_t < len(lows) and lows[idx_t] is not None) else min(o_val, c_val)
                                        o_val, h_val, l_val, c_val = _sanitize_ohlc_bar(o_val, h_val, l_val, c_val)
                                        v_val = int(vols[idx_t]) if (idx_t < len(vols) and vols[idx_t] is not None) else 0
                                        if kr_needs_resample:
                                            raw_bars.append((ts, o_val, h_val, l_val, c_val, v_val))
                                        else:
                                            dt_kst = datetime.datetime.fromtimestamp(ts, tz=kst_tz)
                                            priceInfos.append({
                                                "localDateTime": dt_kst.strftime("%Y%m%d%H%M"),
                                                "openPrice": round(o_val, 2),
                                                "highPrice": round(h_val, 2),
                                                "lowPrice": round(l_val, 2),
                                                "closePrice": round(c_val, 2),
                                                "accumulatedTradingVolume": v_val
                                            })
                                    if kr_needs_resample and raw_bars:
                                        priceInfos = _resample_yahoo_intraday(raw_bars, bucket_min, tz_mode="KR", vol_key="accumulatedTradingVolume", price_digits=2)
                                    if priceInfos:
                                        priceInfos = _normalize_yahoo_intraday_tail(priceInfos, bucket_min, vol_key="accumulatedTradingVolume", price_digits=2)
                                    if len(priceInfos) >= 5:
                                        return {"priceInfos": priceInfos[-250:], "periodType": periodType}
                                    fetched_kr_intra = True
                                    break
                        except Exception:
                            pass
                    if fetched_kr_intra:
                        continue

                # 2차: 네이버 국내 장중 1분봉(periodType=day)을 KRX 09:00 기준으로 정확히 리샘플링 (45m/2h/4h/8h 포함)
                try:
                    nr = _FAST_HTTP_SESSION.get(f"https://api.stock.naver.com/chart/domestic/item/{code}?periodType=day", headers=headers, timeout=5)
                    if nr.status_code == 200:
                        raw_pts = nr.json().get("priceInfos") or []
                        if raw_pts:
                            buckets: Dict[str, Dict[str, Any]] = {}
                            order_keys: List[str] = []
                            for pt in raw_pts:
                                dt_s = str(pt.get("localDateTime") or "")
                                if len(dt_s) < 12:
                                    continue
                                hh = int(dt_s[8:10])
                                mm = int(dt_s[10:12])
                                total_min = hh * 60 + mm
                                anchor = 540  # 09:00 KST
                                if total_min >= anchor:
                                    aligned = anchor + ((total_min - anchor) // bucket_min) * bucket_min
                                else:
                                    aligned = (total_min // bucket_min) * bucket_min
                                b_hh, b_mm = divmod(aligned, 60)
                                b_key = f"{dt_s[:8]}{b_hh:02d}{b_mm:02d}"
                                c_p = float(pt.get("currentPrice") or pt.get("closePrice") or 0)
                                if c_p <= 0:
                                    continue
                                o_p = float(pt.get("openPrice") or c_p)
                                h_p = float(pt.get("highPrice") or max(o_p, c_p))
                                l_p = float(pt.get("lowPrice") or min(o_p, c_p))
                                vol = int(pt.get("accumulatedTradingVolume") or 0)
                                if b_key not in buckets:
                                    buckets[b_key] = {
                                        "localDateTime": b_key,
                                        "openPrice": o_p,
                                        "highPrice": h_p,
                                        "lowPrice": l_p,
                                        "closePrice": c_p,
                                        "accumulatedTradingVolume": vol
                                    }
                                    order_keys.append(b_key)
                                else:
                                    b = buckets[b_key]
                                    b["highPrice"] = max(b["highPrice"], h_p)
                                    b["lowPrice"] = min(b["lowPrice"], l_p)
                                    b["closePrice"] = c_p
                                    b["accumulatedTradingVolume"] = max(b["accumulatedTradingVolume"], vol)
                            resampled = []
                            prev_day = None
                            prev_cum_vol = 0
                            for k in order_keys:
                                b = buckets[k]
                                day_s = k[:8]
                                cur_cum = int(b.get("accumulatedTradingVolume") or 0)
                                if prev_day == day_s:
                                    bar_vol = max(0, cur_cum - prev_cum_vol)
                                    prev_cum_vol = max(prev_cum_vol, cur_cum)
                                else:
                                    bar_vol = cur_cum
                                    prev_cum_vol = cur_cum
                                prev_day = day_s
                                o_s, h_s, l_s, c_s = _sanitize_ohlc_bar(b["openPrice"], b["highPrice"], b["lowPrice"], b["closePrice"])
                                resampled.append({
                                    "localDateTime": b["localDateTime"],
                                    "openPrice": o_s,
                                    "highPrice": h_s,
                                    "lowPrice": l_s,
                                    "closePrice": c_s,
                                    "accumulatedTradingVolume": bar_vol,
                                })
                            if len(resampled) >= 2:
                                return {"priceInfos": resampled[-250:], "periodType": periodType}
                except Exception:
                    pass

            # 국내 일봉(dayCandle / day): [v196] 기본 만 5년(약 1,224봉) / 온디맨드 10년(약 2,456봉) 기간 지정 API 호출
            if periodType in ("dayCandle", "day"):
                _kr_lookback_days = 3700 if chart_range == "10y" else 1850
                try:
                    kst_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
                    end_dt_s = kst_now.strftime("%Y%m%d") + "2359"
                    start_dt_s = (kst_now - datetime.timedelta(days=_kr_lookback_days)).strftime("%Y%m%d") + "0000"
                    range_url = f"https://api.stock.naver.com/chart/domestic/item/{code}/day?startDateTime={start_dt_s}&endDateTime={end_dt_s}"
                    rr = _FAST_HTTP_SESSION.get(range_url, headers=headers, timeout=6)
                    if rr.status_code == 200:
                        rdata = rr.json()
                        raw_items = rdata if isinstance(rdata, list) else (rdata.get("priceInfos") or [])
                        if raw_items and len(raw_items) >= 5:
                            sanitized_day = []
                            for it in raw_items:
                                c_f = float(it.get("closePrice") or it.get("currentPrice") or 0)
                                if c_f <= 0:
                                    continue
                                o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(
                                    float(it.get("openPrice") or c_f),
                                    float(it.get("highPrice") or c_f),
                                    float(it.get("lowPrice") or c_f),
                                    c_f,
                                )
                                r_d = dict(it)
                                r_d["openPrice"] = o_f
                                r_d["highPrice"] = h_f
                                r_d["lowPrice"] = l_f
                                r_d["closePrice"] = c_f
                                sanitized_day.append(r_d)
                            if len(sanitized_day) >= 5:
                                return {"priceInfos": sanitized_day, "chartRange": chart_range or "5y"}
                except Exception:
                    pass

                # 국내 일봉 2차 고속 폴백: 네이버 fchart XML (5년 1,300봉 / 10년 2,600봉)
                try:
                    _fc_cnt = 2600 if chart_range == "10y" else 1300
                    fchart_day_url = f"https://fchart.stock.naver.com/sise.nhn?symbol={code}&timeframe=day&count={_fc_cnt}&requestType=0"
                    fr_day = _FAST_HTTP_SESSION.get(fchart_day_url, timeout=6)
                    if fr_day.status_code == 200:
                        root_day = ET.fromstring(fr_day.text)
                        items_day = root_day.findall('.//item')
                        if items_day:
                            priceInfos = []
                            for item in items_day:
                                parts = item.attrib['data'].split('|')
                                c_f = float(parts[4])
                                if c_f <= 0:
                                    continue
                                o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(float(parts[1]), float(parts[2]), float(parts[3]), c_f)
                                priceInfos.append({
                                    "localDate": parts[0],
                                    "openPrice": o_f,
                                    "highPrice": h_f,
                                    "lowPrice": l_f,
                                    "closePrice": c_f,
                                    "accumulatedTradingVolume": int(parts[5])
                                })
                            return {"priceInfos": priceInfos, "chartRange": chart_range or "5y"}
                except Exception as fe_day:
                    print(f"[Chart API] 일봉 fchart 폴백 실패 ({code}):", fe_day)

            # [v196] 국내 주봉·월봉 20년 고속 기간 지정 조회 (주봉 ~1,046봉 / 월봉 ~241봉, ~0.1초)
            if periodType in ("weekCandle", "week", "monthCandle", "month"):
                _wm_ep = "week" if periodType in ("weekCandle", "week") else "month"
                try:
                    kst_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
                    end_wm = kst_now.strftime("%Y%m%d") + "2359"
                    start_wm = (kst_now - datetime.timedelta(days=20 * 366)).strftime("%Y%m%d") + "0000"
                    wm_url = f"https://api.stock.naver.com/chart/domestic/item/{code}/{_wm_ep}?startDateTime={start_wm}&endDateTime={end_wm}"
                    rwm = _FAST_HTTP_SESSION.get(wm_url, headers=headers, timeout=6)
                    if rwm.status_code == 200:
                        wm_data = rwm.json()
                        wm_items = wm_data if isinstance(wm_data, list) else (wm_data.get("priceInfos") or [])
                        if wm_items and len(wm_items) >= 5:
                            sanitized_wm = []
                            for it in wm_items:
                                c_f = float(it.get("closePrice") or it.get("currentPrice") or 0)
                                if c_f <= 0:
                                    continue
                                o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(
                                    float(it.get("openPrice") or c_f),
                                    float(it.get("highPrice") or c_f),
                                    float(it.get("lowPrice") or c_f),
                                    c_f,
                                )
                                r_w = dict(it)
                                r_w["openPrice"] = o_f
                                r_w["highPrice"] = h_f
                                r_w["lowPrice"] = l_f
                                r_w["closePrice"] = c_f
                                sanitized_wm.append(r_w)
                            if len(sanitized_wm) >= 5:
                                return {"priceInfos": sanitized_wm, "chartRange": "20y"}
                except Exception:
                    pass

            # [v136 P2-09] Normalize short KR periodType aliases (week/month/year -> weekCandle/monthCandle/yearCandle)
            _kr_pt_norm = {
                "day": "dayCandle",
                "week": "weekCandle",
                "month": "monthCandle",
                "year": "yearCandle",
            }.get(periodType, periodType)
            url = f"https://api.stock.naver.com/chart/domestic/item/{code}?periodType={_kr_pt_norm}"
            try:
                r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=6)
                if r.status_code == 200:
                    data = r.json()
                    if data.get('priceInfos') and len(data['priceInfos']) > 0:
                        cleaned_infos = []
                        for it in data['priceInfos']:
                            c_f = float(it.get("closePrice") or it.get("currentPrice") or 0)
                            if c_f <= 0:
                                continue
                            o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(
                                float(it.get("openPrice") or c_f),
                                float(it.get("highPrice") or c_f),
                                float(it.get("lowPrice") or c_f),
                                c_f,
                            )
                            row_c = dict(it)
                            row_c["openPrice"] = o_f
                            row_c["highPrice"] = h_f
                            row_c["lowPrice"] = l_f
                            row_c["closePrice"] = c_f
                            cleaned_infos.append(row_c)
                        if cleaned_infos:
                            if periodType in ("yearCandle", "year"):
                                years_seen = {str(x.get("localDate") or "")[:4] for x in cleaned_infos if x.get("localDate")}
                                if len(cleaned_infos) > len(years_seen):
                                    cleaned_infos = _aggregate_annual_candles(cleaned_infos, vol_key="accumulatedTradingVolume", price_digits=2)
                            data["priceInfos"] = cleaned_infos
                            return data
            except Exception:
                pass

            # 2차 네이버 fchart XML 폴백 (장애 방지)
            tf_map = {
                'dayCandle': 'day',
                'day': 'day',
                'weekCandle': 'week',
                'week': 'week',
                'monthCandle': 'month',
                'month': 'month',
                'yearCandle': 'month',
                'year': 'month'
            }
            tf = tf_map.get(periodType, 'day')
            count = 240 if tf == 'month' else (1050 if tf == 'week' else (2600 if chart_range == "10y" else 1300))
            fchart_url = f"https://fchart.stock.naver.com/sise.nhn?symbol={code}&timeframe={tf}&count={count}&requestType=0"
            try:
                fr = _FAST_HTTP_SESSION.get(fchart_url, timeout=5)
                if fr.status_code == 200:
                    root = ET.fromstring(fr.text)
                    items = root.findall('.//item')
                    if items:
                        priceInfos = []
                        for item in items:
                            parts = item.attrib['data'].split('|')
                            c_f = float(parts[4])
                            if c_f <= 0:
                                continue
                            o_f, h_f, l_f, c_f = _sanitize_ohlc_bar(float(parts[1]), float(parts[2]), float(parts[3]), c_f)
                            priceInfos.append({
                                "localDate": parts[0],
                                "openPrice": o_f,
                                "highPrice": h_f,
                                "lowPrice": l_f,
                                "closePrice": c_f,
                                "accumulatedTradingVolume": int(parts[5])
                            })
                        if periodType in ("yearCandle", "year"):
                            priceInfos = _aggregate_annual_candles(priceInfos, vol_key="accumulatedTradingVolume", price_digits=2)
                        is_kr_intra_fb = kr_intra_spec is not None
                        return {
                            "priceInfos": priceInfos,
                            "actualPeriod": "dayCandle" if is_kr_intra_fb else periodType,
                            "periodFallback": is_kr_intra_fb,
                        }
            except Exception as fe:
                print(f"[Chart API] fchart 폴백 실패 ({code}):", fe)

        raise HTTPException(status_code=404, detail="Chart data not found")
    except HTTPException:
        raise
    except Exception as e:
        print(f"[Chart API] unexpected error ({code}): {e}")
        raise HTTPException(status_code=500, detail="차트 데이터를 불러오는 중 일시적 오류가 발생했습니다.")

_quant_hub_live_cache: Dict[str, Any] = {"ts": 0.0, "data": None}
_quant_hub_refresh_lock = threading.Lock()
_quant_hub_bg_inflight = False
_GITHUB_RAW_DATA_BASE = "https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data"
_RAW_JSON_ETAG_CACHE: Dict[str, Dict[str, Any]] = {}  # raw_filename -> {"ts": float, "etag": str, "data": dict}


def _extract_iso_stamp(obj: Any) -> str:
    if not isinstance(obj, dict):
        return ""
    s = str(obj.get("updated_at") or obj.get("updatedAt") or "")
    m = re.search(r"(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?", s)
    if m:
        hh = int(m.group(4)) if m.group(4) else 0
        mm = int(m.group(5)) if m.group(5) else 0
        return f"{m.group(1)}{int(m.group(2)):02d}{int(m.group(3)):02d}{hh:02d}{mm:02d}"
    return ""


def _load_freshest_json_with_raw(local_paths: List[str], raw_filename: str, min_size: int = 200) -> Optional[dict]:
    """[v136 P1-17 / v138 P1-02] 로컬 mtime 최신본과 GitHub Raw(ETag+30초 쿨다운) 최신본의 updated_at을 비교해 반환"""
    existing = []
    seen = set()
    for p in local_paths:
        np = os.path.normpath(os.path.abspath(p))
        if np in seen:
            continue
        seen.add(np)
        if os.path.exists(np) and os.path.getsize(np) > min_size:
            try:
                existing.append((os.path.getmtime(np), np))
            except Exception:
                pass
    existing.sort(key=lambda x: x[0], reverse=True)
    best = None
    for _, np in existing:
        try:
            with open(np, "r", encoding="utf-8") as f:
                cand = json.load(f)
            if isinstance(cand, dict) and cand:
                best = cand
                break
        except Exception:
            continue

    # [v138 P1-02 / v241 V19] ETag + 30s check cooldown + Render /tmp disk-backed 304 for quant_hub_cache.json (0 duplicate RAM + 100% 304 hit rate)
    now_t = time.time()
    cached_raw = _get_raw_etag_cache(raw_filename)
    _tmp_disk_path = os.path.join(tempfile.gettempdir(), f"dajavata_raw_{raw_filename}") if (os.getenv("RENDER") and raw_filename == "quant_hub_cache.json") else ""
    _has_disk_backup = bool(_tmp_disk_path and os.path.isfile(_tmp_disk_path) and os.path.getsize(_tmp_disk_path) > 500)
    raw_obj = None
    if cached_raw and cached_raw.get("data") is not None and (now_t - cached_raw.get("ts", 0.0) < 30.0):
        raw_obj = cached_raw.get("data")
    elif cached_raw and _has_disk_backup and (now_t - cached_raw.get("ts", 0.0) < 30.0):
        try:
            with open(_tmp_disk_path, "r", encoding="utf-8") as _df:
                raw_obj = json.load(_df)
        except Exception:
            raw_obj = None
    else:
        try:
            req_hdrs = {"Cache-Control": "no-cache", "User-Agent": "Mozilla/5.0"}
            if cached_raw and cached_raw.get("etag") and (cached_raw.get("data") is not None or _has_disk_backup):
                req_hdrs["If-None-Match"] = cached_raw["etag"]
            r = _FAST_HTTP_SESSION.get(
                f"{_GITHUB_RAW_DATA_BASE}/{raw_filename}",
                timeout=5,
                headers=req_hdrs,
            )
            if r.status_code == 304 and cached_raw:
                _touch_raw_etag_ts(raw_filename, now_t)
                if cached_raw.get("data") is not None:
                    raw_obj = cached_raw.get("data")
                elif _has_disk_backup:
                    try:
                        with open(_tmp_disk_path, "r", encoding="utf-8") as _df:
                            raw_obj = json.load(_df)
                    except Exception:
                        raw_obj = None
            elif r.status_code == 200:
                parsed = r.json()
                if isinstance(parsed, dict) and parsed:
                    if _tmp_disk_path:
                        _tp = f"{_tmp_disk_path}.tmp.{threading.get_ident()}"
                        try:
                            with open(_tp, "wb") as _wf:
                                _wf.write(r.content)
                            os.replace(_tp, _tmp_disk_path)
                        except Exception:
                            try:
                                if os.path.exists(_tp):
                                    os.remove(_tp)
                            except Exception:
                                pass
                    # [v152 P2-11 / v153 P0-07] Render 512MB RAM 보호: 공용 락 보호 하드캡 헬퍼 사용
                    _set_raw_etag_cache(raw_filename, now_t, r.headers.get("ETag") or "", None if _tmp_disk_path else parsed)
                    raw_obj = parsed
        except Exception:
            if cached_raw and cached_raw.get("data") is not None:
                raw_obj = cached_raw.get("data")
            elif _has_disk_backup:
                try:
                    with open(_tmp_disk_path, "r", encoding="utf-8") as _df:
                        raw_obj = json.load(_df)
                except Exception:
                    raw_obj = None

    if isinstance(raw_obj, dict) and raw_obj:
        if best is None or _extract_iso_stamp(raw_obj) > _extract_iso_stamp(best):
            best = raw_obj
    return best


def _load_local_quant_hub_fast(candidates: List[str]) -> Optional[dict]:
    existing = []
    for p in candidates:
        if os.path.exists(p) and os.path.getsize(p) > 500:
            try:
                existing.append((os.path.getmtime(p), p))
            except Exception:
                pass
    existing.sort(key=lambda x: x[0], reverse=True)
    for _, np in existing:
        try:
            with open(np, "r", encoding="utf-8") as f:
                cand = json.load(f)
            if isinstance(cand, dict) and cand:
                return cand
        except Exception:
            continue
    return None


def _build_quant_hub_live_payload(candidates: List[str]) -> Optional[dict]:
    payload_src = _load_freshest_json_with_raw(candidates, "quant_hub_cache.json", min_size=500)
    if not payload_src:
        return None
    # [v140 P0-06] Render 512MB RAM OOM 방지: 3MB 전체 json.loads(json.dumps()) 4중 복제 제거 -> KR 오버레이 슬라이스만 얕은 복사
    payload = dict(payload_src)
    live_map = get_live_krx_market_map()
    live_themes = fetch_live_naver_theme_rankings()
    if live_map:
        try:
            if isinstance(payload.get("rising"), dict):
                rising_c = dict(payload["rising"])
                kr_r = dict(rising_c.get("kr") or {})
                kr_r["top"] = [dict(x) for x in (kr_r.get("top") or [])]
                kr_lists = {}
                for lk, lv_list in (kr_r.get("lists") or {}).items():
                    kr_lists[lk] = [dict(x) for x in (lv_list or [])]
                kr_r["lists"] = kr_lists
                rising_c["kr"] = kr_r
                payload["rising"] = rising_c
                for item in kr_r["top"]:
                    lv = live_map.get(str(item.get("s") or ""))
                    if lv:
                        item["price"] = lv["price"]
                        item["day1"] = lv["day1"]
                        if lv["marcap"] > 0:
                            item["marcap"] = lv["marcap"]
                for lst in kr_r["lists"].values():
                    for item in lst:
                        lv = live_map.get(str(item.get("s") or ""))
                        if lv:
                            item["price"] = lv["price"]
                            item["day1"] = lv["day1"]
                            if lv["marcap"] > 0:
                                item["marcap"] = lv["marcap"]
            if isinstance(payload.get("promising"), dict):
                prom_c = dict(payload["promising"])
                prom_kr = [dict(x) for x in (prom_c.get("kr") or [])]
                for item in prom_kr:
                    lv = live_map.get(str(item.get("s") or ""))
                    if lv:
                        item["px"] = lv["price"]
                        item["chg"] = lv["day1"]
                        if lv["marcap"] > 0:
                            item["mc"] = lv["marcap"]
                prom_c["kr"] = prom_kr
                payload["promising"] = prom_c
            if isinstance(payload.get("market_view"), dict):
                mv_c = dict(payload["market_view"])
                mv_kr = [dict(x) for x in (mv_c.get("kr") or [])]
                for item in mv_kr:
                    lv = live_map.get(str(item.get("ticker") or ""))
                    if lv:
                        item["price"] = lv["price"]
                        item["chg"] = lv["day1"]
                        if lv["marcap"] > 0:
                            item["marketCap"] = lv["marcap"]
                mv_kr.sort(key=lambda x: float(x.get("marketCap") or 0), reverse=True)
                mv_c["kr"] = mv_kr
                payload["market_view"] = mv_c
            if isinstance(payload.get("peer"), dict):
                peer_c = dict(payload["peer"])
                peer_kr = []
                for grp in (peer_c.get("kr") or []):
                    gc = dict(grp)
                    t_nm = gc.get("name", "")
                    if live_themes and t_nm in live_themes:
                        gc["chg"] = round(float(live_themes[t_nm].get("day1Pos") or 0), 2)
                    peers = [dict(pr) for pr in (gc.get("peers") or [])]
                    for pr in peers:
                        lv = live_map.get(str(pr.get("code") or ""))
                        if lv:
                            pr["price"] = lv["price"]
                            pr["chg"] = lv["day1"]
                            if lv["marcap"] > 0:
                                pr["marcap"] = lv["marcap"]
                    peers.sort(key=lambda x: float(x.get("marcap") or 0), reverse=True)
                    gc["peers"] = peers
                    peer_kr.append(gc)
                peer_c["kr"] = peer_kr
                payload["peer"] = peer_c
            if isinstance(payload.get("guru"), dict):
                guru_c = dict(payload["guru"])
                guru_kr = []
                for g in (guru_c.get("kr") or []):
                    gc = dict(g)
                    holdings = [dict(h) for h in (gc.get("holdings") or [])]
                    for h in holdings:
                        lv = live_map.get(str(h.get("symbol") or ""))
                        if lv:
                            h["price"] = lv["price"]
                            h["chg"] = lv["day1"]
                            if lv["marcap"] > 0:
                                h["value"] = lv["marcap"]
                    gc["holdings"] = holdings
                    guru_kr.append(gc)
                guru_c["kr"] = guru_kr
                payload["guru"] = guru_c
            payload["updated_at"] = now_kst().strftime("%Y-%m-%d %H:%M:%S")
            payload["live_synced"] = True
        except Exception as oe:
            print(f"[QuantHub Live Overlay Warning]: {oe}")
    # [v241 V19] Lock-guarded commit: write data & clear encoded BEFORE updating ts
    with _MEM_CACHE_LOCK:
        _quant_hub_live_cache["data"] = payload
        _quant_hub_live_cache["encoded"] = {}
        _quant_hub_live_cache["ts"] = time.time()
        # [v240 UP-09 / v242 S14] Pop from 3-slot Render cache so empty tombstone never starves sibling JSONs
        if os.getenv("RENDER"):
            _RAW_JSON_ETAG_CACHE.pop("quant_hub_cache.json", None)
    return payload


def _slice_quant_hub_payload(data: dict, market: Optional[str] = None) -> dict:
    """[v140 Upgrade 1] ?market=kr|us|calendar 경량 분할 응답 헬퍼 (미지정 시 전체 100% 하위호환)"""
    m = str(market or "").strip().lower()
    if m not in ("kr", "us", "calendar") or not isinstance(data, dict):
        return data
    base = {k: data.get(k) for k in ("updated_at", "source", "kr_updated_at", "live_synced", "warming") if k in data}
    if m == "calendar":
        base["calendar"] = data.get("calendar") or {}
        return base
    for sec in ("rising", "promising", "market_view", "peer", "etf_finder", "guru"):
        sv = data.get(sec)
        if isinstance(sv, dict):
            base[sec] = {m: sv.get(m)}
    mf = data.get("money_flow")
    if isinstance(mf, dict):
        # [v152 P0-4] Keep shared macro series (treasuryYields/fedRate/vixSeries/netLiquidity/updated) in KR mode so Charts 7 & 8 never break
        _SHARED_MF_KEYS = ("updated", "updated_at", "source", "fedRate", "treasuryYields", "treasuryYieldCurve", "vixSeries", "netLiquidity")
        if m == "kr":
            base["money_flow"] = {k: mf.get(k) for k in mf if k.startswith("kr") or k in _SHARED_MF_KEYS}
        else:
            base["money_flow"] = {k: mf.get(k) for k in mf if not k.startswith("kr")}
    return base


def _trigger_quant_hub_bg_refresh(candidates: List[str]):
    global _quant_hub_bg_inflight
    if _quant_hub_bg_inflight:
        return
    if not _quant_hub_refresh_lock.acquire(blocking=False):
        return
    _quant_hub_bg_inflight = True

    def _worker():
        global _quant_hub_bg_inflight
        try:
            _build_quant_hub_live_payload(candidates)
        except Exception as e:
            print(f"[QuantHub SWR BG] warning: {e}")
        finally:
            _quant_hub_bg_inflight = False
            try:
                _quant_hub_refresh_lock.release()
            except Exception:
                pass

    try:
        threading.Thread(target=_worker, daemon=True).start()
    except Exception:
        _quant_hub_bg_inflight = False
        try:
            _quant_hub_refresh_lock.release()
        except Exception:
            pass


@app.get("/api/quant/hub")
def get_quant_hub(request: Request, response: Response, market: Optional[str] = None):
    """국내+미국 8대 퀀트·마켓 인텔리전스 통합 캐시 ([v138 P1-02 / v140 ?market=kr|us|calendar 경량 분할 / v150 U-09 ETag])"""
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=60"
    now_ts = time.time()
    # [v234 B20] Hourly CI batch cadence: keep Render warm cache 300s (5m) instead of 60s to avoid 1.2MB warming churn
    _qh_ttl = 300 if os.getenv("RENDER") else 60
    if _quant_hub_live_cache["data"] and (now_ts - _quant_hub_live_cache["ts"] < _qh_ttl):
        with _MEM_CACHE_LOCK:
            qh_data = _quant_hub_live_cache["data"]
            raw_m = str(market or "").strip().lower()
            # [v241 V19] Strict ?market= whitelist prevents arbitrary query strings from thrashing enc_map
            mkt_key = raw_m if raw_m in ("kr", "us", "calendar") else "all"
            tag_seed = f"quanthub:{mkt_key}:{qh_data.get('updated_at', '')}"
            # [v240 UP-09] Pre-encoded split slice cache eliminates repeat ~1MB json.dumps on Render 0.1-CPU
            enc_map = _quant_hub_live_cache.setdefault("encoded", {})
            enc_entry = enc_map.get(mkt_key)
        if not enc_entry or enc_entry.get("seed") != tag_seed:
            sliced = _slice_quant_hub_payload(qh_data, mkt_key if mkt_key != "all" else None)
            enc_entry = _encode_cached_json_payload(sliced)
            enc_entry["seed"] = tag_seed
            with _MEM_CACHE_LOCK:
                _em = _quant_hub_live_cache.setdefault("encoded", {})
                if len(_em) >= 4:
                    _em.clear()
                _em[mkt_key] = enc_entry
        return _serve_preencoded_json(request, enc_entry["bytes"], enc_entry["etag"], cache_control="public, max-age=30, stale-while-revalidate=60")

    _bd = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.path.join(_bd, "data", "quant_hub_cache.json"),
        os.path.join(_bd, "..", "data", "quant_hub_cache.json"),
        os.path.join(_bd, "..", "dajavata", "dist", "data", "quant_hub_cache.json"),
    ]

    # SWR: serve warm memory cache or fast local seed immediately while BG fetches Raw + live KRX overlay
    if _quant_hub_live_cache["data"]:
        _trigger_quant_hub_bg_refresh(candidates)
        response.headers["Cache-Control"] = "no-store"
        return _slice_quant_hub_payload({**_quant_hub_live_cache["data"], "warming": True}, market)

    local_seed = _load_local_quant_hub_fast(candidates)
    if local_seed:
        clean_seed = sanitize(local_seed)
        _quant_hub_live_cache["data"] = clean_seed
        # [v237 R12] Match Render _qh_ttl (300s) so cold-boot seed never locks fresh cache for 4 minutes
        _quant_hub_live_cache["ts"] = now_ts - float(_qh_ttl)
        _trigger_quant_hub_bg_refresh(candidates)
        response.headers["Cache-Control"] = "no-store"
        return _slice_quant_hub_payload({**clean_seed, "warming": True}, market)

    payload = _build_quant_hub_live_payload(candidates)
    if not payload:
        return {"error": "Quant Hub cache not found"}
    return _slice_quant_hub_payload(payload, market)


_guru_holdings_cache = {}
_peer_summary_cache = {}


@app.get("/api/quant/guru-holdings")
def get_us_guru_holdings(request: Request, cik: str):
    """특정 미국 구루(CIK)의 SEC 13F 포트폴리오 상세 보유종목 실시간 프록시 ([v152 P2-10/U-10] 10분 캐시 + 레이트리밋)"""
    raw_digits = "".join(ch for ch in str(cik or "") if ch.isdigit())
    if not raw_digits or len(raw_digits) > 10 or int(raw_digits) == 0:
        raise HTTPException(status_code=400, detail="Invalid CIK")
    clean_cik = raw_digits.zfill(10)
    now_ts = time.time()
    with _MEM_CACHE_LOCK:
        hit = _guru_holdings_cache.get(clean_cik)
    if hit and (now_ts - hit["ts"] < 600.0):
        return hit["data"]
    _check_rate_limit("quant_guru", get_client_ip(request), max_req=30, window_sec=60.0)
    with _get_chart_key_lock(f"guru:{clean_cik}"):
        now_ts = time.time()
        with _MEM_CACHE_LOCK:
            hit2 = _guru_holdings_cache.get(clean_cik)
        if hit2 and (now_ts - hit2["ts"] < 600.0):
            return hit2["data"]
        url = f"https://goodstock123.com/api/fundamentals/guru-holdings?cik={clean_cik}"
        headers = {"User-Agent": "Mozilla/5.0"}
        try:
            r = _FAST_HTTP_SESSION.get(url, headers=headers, timeout=8)
            if r.status_code == 200:
                payload = r.json()
                _cache_set(_guru_holdings_cache, clean_cik, {"ts": now_ts, "data": payload}, max_size=40 if os.getenv("RENDER") else 120, ttl_sec=1800)
                return payload
        except Exception as e:
            print(f"[QuantHub Guru API Error] {clean_cik}: {e}")
    return {"cik": clean_cik, "rows": []}


@app.get("/api/quant/peer-summary")
def get_us_peer_summary(request: Request, symbol: str):
    """미국 특정 티커(symbol)의 동종업계 Peer 비교 및 기업 통계 프록시 ([v152 P2-10/U-10] 10분 캐시 + 레이트리밋)"""
    import urllib.parse
    sym = _validate_ticker_code(symbol)
    now_ts = time.time()
    with _MEM_CACHE_LOCK:
        hit = _peer_summary_cache.get(sym)
    if hit and (now_ts - hit["ts"] < 600.0):
        return hit["data"]
    _check_rate_limit("quant_peer", get_client_ip(request), max_req=30, window_sec=60.0)
    with _get_chart_key_lock(f"peer:{sym}"):
        now_ts = time.time()
        with _MEM_CACHE_LOCK:
            hit2 = _peer_summary_cache.get(sym)
        if hit2 and (now_ts - hit2["ts"] < 600.0):
            return hit2["data"]
        q_sym = urllib.parse.quote(sym, safe="")
        headers = {"User-Agent": "Mozilla/5.0"}
        res_data = {"symbol": sym, "peer": {}, "stats": {}}
        try:
            r1 = _FAST_HTTP_SESSION.get(f"https://goodstock123.com/api/fundamentals/peer-summary?symbol={q_sym}", headers=headers, timeout=6)
            if r1.status_code == 200:
                res_data["peer"] = r1.json()
            r2 = _FAST_HTTP_SESSION.get(f"https://goodstock123.com/api/fundamentals/company-stats?symbol={q_sym}", headers=headers, timeout=6)
            if r2.status_code == 200:
                res_data["stats"] = r2.json()
            if res_data["peer"] or res_data["stats"]:
                _cache_set(_peer_summary_cache, sym, {"ts": now_ts, "data": res_data}, max_size=50 if os.getenv("RENDER") else 120, ttl_sec=1800)
        except Exception as e:
            print(f"[QuantHub Peer API Error] {sym}: {e}")
        return res_data


_calendar_month_cache = {}


@app.get("/api/quant/calendar")
def get_quant_calendar_month(request: Request, year: Optional[int] = None, month: Optional[int] = None, refresh: int = 0):
    """임의의 연·월(YYYY, MM)에 대한 5대 증시 캘린더(실적·IPO·분할·배당·거시경제) 실시간 조회"""
    import calendar as pycal
    now_dt = now_kst()
    y = max(2015, min(2035, int(year or now_dt.year)))
    m = max(1, min(12, int(month or now_dt.month)))
    ym_key = f"{y:04d}-{m:02d}"

    cached = _calendar_month_cache.get(ym_key)
    is_current_month = (y == now_dt.year and m == now_dt.month)
    cache_ttl = 60 if refresh else (900 if is_current_month else 1800)
    if cached and (time.time() - cached["ts"] < cache_ttl):
        return cached["data"]

    _check_rate_limit("quant_calendar", get_client_ip(request), max_req=20, window_sec=60.0)
    cal_lock = _get_chart_key_lock(f"cal:{ym_key}")
    with cal_lock:
        cached = _calendar_month_cache.get(ym_key)
        if cached and (time.time() - cached["ts"] < cache_ttl):
            return cached["data"]
        return _fetch_quant_calendar_month_locked(y, m, ym_key)


def _fetch_quant_calendar_month_locked(y: int, m: int, ym_key: str):
    import calendar as pycal
    last_day = pycal.monthrange(y, m)[1]
    m_start = f"{y:04d}-{m:02d}-01"
    m_end = f"{y:04d}-{m:02d}-{last_day:02d}"
    headers = {"User-Agent": "Mozilla/5.0"}

    def _get(u):
        try:
            r = _FAST_HTTP_SESSION.get(u, headers=headers, timeout=8)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return {}

    def _get_tv_economic():
        try:
            tv_url = (
                f"https://economic-calendar.tradingview.com/events"
                f"?from={m_start}T00:00:00.000Z&to={m_end}T23:59:59.000Z&countries=US"
            )
            tv_headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Origin": "https://www.tradingview.com",
                "Referer": "https://www.tradingview.com/",
            }
            r = _FAST_HTTP_SESSION.get(tv_url, headers=tv_headers, timeout=8)
            if r.status_code == 200:
                return r.json().get("result") or []
        except Exception:
            pass
        return []

    def _get_fx_economic():
        try:
            fx_url = (
                f"https://calendar-api.fxstreet.com/en/api/v1/eventDates/"
                f"{m_start}T00:00:00Z/{m_end}T23:59:59Z"
                f"?&volatilities=NONE&volatilities=LOW&volatilities=MEDIUM&volatilities=HIGH&countries=US"
            )
            fx_headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Origin": "https://www.fxstreet.com",
                "Referer": "https://www.fxstreet.com/",
            }
            r = _FAST_HTTP_SESSION.get(fx_url, headers=fx_headers, timeout=8)
            if r.status_code == 200:
                data_fx = r.json()
                return data_fx if isinstance(data_fx, list) else []
        except Exception:
            pass
        return []

    cal_urls = [
        f"https://goodstock123.com/api/fundamentals/calendar-earnings?from={m_start}&to={m_end}&v=2",
        f"https://goodstock123.com/api/fundamentals/calendar-ipos?from={m_start}&to={m_end}&v=1",
        f"https://goodstock123.com/api/fundamentals/calendar-splits?board=1&from={m_start}&to={m_end}&v=1",
        f"https://goodstock123.com/api/fundamentals/calendar-dividends?board=1&from={m_start}&to={m_end}&v=2",
        f"https://goodstock123.com/api/fundamentals/calendar-economic?from={m_start}&to={m_end}&v=1",
    ]
    with ThreadPoolExecutor(max_workers=4 if os.getenv("RENDER") else 7) as ex_cal:
        tv_fut = ex_cal.submit(_get_tv_economic)
        fx_fut = ex_cal.submit(_get_fx_economic)
        earn_raw, ipo_raw, split_raw, div_raw, econ_raw = list(ex_cal.map(_get, cal_urls))
        tv_econ_rows = tv_fut.result()
        fx_econ_rows = fx_fut.result()

    earn_by_date = {}
    earn_counts = {}
    for r in (earn_raw.get("rows") or []):
        dt = r.get("date")
        if dt:
            earn_by_date.setdefault(dt, []).append(r)

    compact_earnings = []
    for dt in sorted(earn_by_date.keys()):
        day_rows = earn_by_date[dt]
        key_rows = [x for x in day_rows if x.get("key")]
        other_rows = [x for x in day_rows if not x.get("key")][:30]
        earn_counts[dt] = {"all": len(day_rows), "key": len(key_rows)}
        compact_earnings.extend(key_rows + other_rows)

    div_by_date = {}
    div_counts = {}
    for r in (div_raw.get("rows") or []):
        dt = r.get("date")
        if dt:
            div_by_date.setdefault(dt, []).append(r)

    compact_dividends = []
    for dt in sorted(div_by_date.keys()):
        day_rows = div_by_date[dt]
        key_rows = [x for x in day_rows if x.get("key")]
        other_rows = [x for x in day_rows if not x.get("key")][:20]
        div_counts[dt] = {"all": len(day_rows), "key": len(key_rows)}
        compact_dividends.extend(key_rows + other_rows)

    econ_dedup_map = {}
    econ_order = []
    for r in (econ_raw.get("rows") or []):
        t_str = str(r.get("t") or "")
        dt_part = t_str[:10]
        ev_name = str(r.get("event") or "").strip()
        if not dt_part or not ev_name:
            continue
        dedup_key = (dt_part, ev_name)
        if dedup_key not in econ_dedup_map:
            row_copy = dict(r)
            # [v237 R28] Normalize None/null/empty impact to Low (parity with update_quant_hub.py)
            if str(row_copy.get("impact") or "").strip().lower() in ("none", "null", ""):
                row_copy["impact"] = "Low"
            econ_dedup_map[dedup_key] = row_copy
            econ_order.append(dedup_key)
        else:
            existing = econ_dedup_map[dedup_key]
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

    # 1) 공휴일 조기발표·이전치 수정(Revision)으로 남은 actual=None 유령 행 제거 (±4일 내 동일 이벤트 actual 완료 시)
    # 2) 후행 유령 필터: 직전 1~4일 내 동일 이벤트명 + 동일 previous 값으로 이미 actual 발표 완료된 중복 제거
    # 3) 선행/인접 유령 필터: ±3일 내 동일 이벤트명의 정상 행(actual 또는 previous 보유)이 존재하는데
    #    actual=None & previous=None인 불완전 임시 행(예: 12/15 S&P Global PMI 52Points) 자동 제거
    today_ord = now_kst().date().toordinal()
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

    # [v237 R13] Collapse consecutive-day duplicate pending/released rows (e.g. ISM Jan 4+5, Chicago PMI Dec 30+31, CFTC Dec 25+28)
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
                # Prefer non-US-holiday, then TradingView-confirmed date, else later date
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

    data = {
        "ym": ym_key,
        "from": m_start,
        "to": m_end,
        "earnings_counts": earn_counts,
        "earnings": compact_earnings,
        "ipos": ipo_raw.get("rows") or [],
        "splits": split_raw.get("rows") or [],
        "dividends_counts": div_counts,
        "dividends": compact_dividends,
        "economic": deduped_economic
    }
    # [v138 P1-05 / v165 P1-13] Thread-safe insert + Render 10-month cap (prevents ~50MB bloat on 512MB Render)
    if any((data["earnings"], data["ipos"], data["splits"], data["dividends"], data["economic"])):
        _cache_set(_calendar_month_cache, ym_key, {"ts": time.time(), "data": data}, max_size=10 if os.getenv("RENDER") else 36, ttl_sec=7200)
    return data


_daily_briefing_cache: Dict[str, Any] = {"ts": 0.0, "data": None}
_DAILY_BRIEFING_RAW_URL = "https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/daily_briefing.json"


@app.get("/api/market/daily-briefing")
def get_daily_market_briefing(request: Request, response: Response):
    """텔레그램 마감 브리핑 봇·GitHub Actions가 생성한 최신 AI 데일리 시황 요약 반환 ([v153 U-04] ETag/304 지원)"""
    response.headers["Cache-Control"] = "public, max-age=60, stale-while-revalidate=120"
    now = time.time()
    cached = _daily_briefing_cache.get("data")
    if cached and (now - _daily_briefing_cache.get("ts", 0.0) < 180):
        tag_seed = f"brief:{cached.get('date', '')}:{cached.get('updated_at', '')}:{len(cached.get('summary', ''))}"
        not_mod = _match_etag_304(request, response, tag_seed)
        if not_mod is not None:
            return not_mod
        return cached

    def _stamp(obj):
        if not isinstance(obj, dict):
            return ""
        ds = str(obj.get("date") or "")
        us = str(obj.get("updated_at") or "")
        dm = re.search(r"(\d{4})\D+(\d{1,2})\D+(\d{1,2})", ds) or re.search(r"(\d{4})\D+(\d{1,2})\D+(\d{1,2})", us)
        tm = re.search(r"(\d{1,2}):(\d{2})", us)
        ymd = f"{dm.group(1)}{int(dm.group(2)):02d}{int(dm.group(3)):02d}" if dm else "00000000"
        hm = f"{int(tm.group(1)):02d}{tm.group(2)}" if tm else "0000"
        return f"{ymd}{hm}"

    def _is_quality_briefing(obj):
        if not isinstance(obj, dict):
            return False
        s_txt = str(obj.get("summary") or "").strip()
        bul = obj.get("bullets")
        has_bul = isinstance(bul, list) and len(bul) > 0
        has_themes = isinstance(obj.get("topThemes"), list) and len(obj.get("topThemes") or []) > 0
        return len(s_txt) >= 40 and (has_bul or has_themes)

    best = None
    best_quality = False
    candidates = [
        os.path.join(os.path.dirname(__file__), "data", "daily_briefing.json"),
        "data/daily_briefing.json",
        "../data/daily_briefing.json",
        os.path.join(os.path.dirname(__file__), "..", "data", "daily_briefing.json"),
    ]
    for p in candidates:
        if os.path.exists(p) and os.path.getsize(p) > 20:
            try:
                with open(p, "r", encoding="utf-8") as f:
                    d = json.load(f)
                if isinstance(d, dict) and (d.get("summary") or d.get("headline")):
                    q = _is_quality_briefing(d)
                    if best is None or (q and not best_quality) or (q == best_quality and _stamp(d) > _stamp(best)):
                        best = d
                        best_quality = q
            except Exception:
                pass

    try:
        r = _FAST_HTTP_SESSION.get(_DAILY_BRIEFING_RAW_URL, timeout=4, headers={"Cache-Control": "no-cache"})
        if r.status_code == 200:
            raw_d = r.json()
            if isinstance(raw_d, dict) and (raw_d.get("summary") or raw_d.get("headline")):
                q = _is_quality_briefing(raw_d)
                if best is None or (q and not best_quality) or (q == best_quality and _stamp(raw_d) > _stamp(best)):
                    best = raw_d
                    best_quality = q
    except Exception:
        pass

    if best:
        result = {"available": True, **best}
        _daily_briefing_cache["ts"] = now
        _daily_briefing_cache["data"] = result
        return result
    return {"available": False}


@app.get("/")
def read_root():
    return {"message": "DAJAVATA API Server is running!"}


# ==============================================================================
# [신규] DAJAVATA 알파 라운지(커뮤니티·작도공유·등급/패스·클라우드 동기화) & 관리자 전용 방문자 분석 엔진
# ==============================================================================
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))


def _dedupe_paths(raw_list: List[str]) -> List[str]:
    out = []
    seen = set()
    for p in raw_list:
        np = os.path.normpath(os.path.abspath(p))
        if np not in seen:
            seen.add(np)
            out.append(np)
    return out


COMMUNITY_DB_PATHS = _dedupe_paths([
    os.path.join(_BACKEND_DIR, "data", "community_db.json"),
    os.path.join(_BACKEND_DIR, "..", "data", "community_db.json"),
    os.path.join(_BACKEND_DIR, "..", "dajavata", "dist", "data", "community_db.json"),
])

ANALYTICS_DB_PATHS = _dedupe_paths([
    os.path.join(_BACKEND_DIR, "data", "analytics_db.json"),
    os.path.join(_BACKEND_DIR, "..", "data", "analytics_db.json"),
])

TRADER_CLOUD_DB_PATHS = _dedupe_paths([
    os.path.join(_BACKEND_DIR, "data", "trader_cloud_db.json"),
])


def _load_json_first(paths, default_factory):
    for p in paths:
        if os.path.exists(p) and os.path.getsize(p) > 10:
            try:
                with open(p, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
    return default_factory()


def _save_json_all(paths, payload, indent: Optional[int] = 2) -> bool:
    saved_any = False
    with _JSON_IO_LOCK:
        for p in paths:
            try:
                _write_json_atomic(p, payload, indent=indent)
                saved_any = True
            except Exception as exc:
                print(f"[JSON SAVE WARN] {p}: {exc}")
    return saved_any


def _hash_owner_secret(secret_val: str) -> str:
    s = str(secret_val or "").strip()
    if len(s) < 16:
        return ""
    return hashlib.sha256(f"dajavata_owner_v1:{s}".encode("utf-8")).hexdigest()


def _verify_owner_secret(provided_secret: str, stored_hash: str) -> bool:
    if not provided_secret or not stored_hash:
        return False
    cand = _hash_owner_secret(provided_secret)
    if not cand:
        return False
    return hmac.compare_digest(cand, stored_hash)


_COMMUNITY_DB_MEM_CACHE = None
_ANALYTICS_MEM_CACHE = None
_ANALYTICS_LAST_FLUSH_TS = 0.0
_ANALYTICS_FLUSH_INTERVAL_SEC = 30.0


def _default_community_db():
    return {
        "updated_at": now_kst().strftime("%Y-%m-%d %H:%M"),
        "profiles": {},
        "vaultItems": [],
        "loungePosts": [],
        "researchRequests": [],
        "supportTickets": [],
    }


def _load_community_db_cached():
    global _COMMUNITY_DB_MEM_CACHE
    with _JSON_IO_LOCK:
        if _COMMUNITY_DB_MEM_CACHE is None:
            _COMMUNITY_DB_MEM_CACHE = _load_json_first(COMMUNITY_DB_PATHS, _default_community_db)
        return _COMMUNITY_DB_MEM_CACHE


def _save_community_db(payload):
    """커뮤니티 DB 저장 시 공개 정적 디렉토리(dist/data)에는 비밀글 본문·비밀번호 해시·소유권 해시를 마스킹하여 유출 방지"""
    global _COMMUNITY_DB_MEM_CACHE
    public_payload = dict(payload)
    public_profiles = {}
    for uid, prof in (payload.get("profiles") or {}).items():
        if isinstance(prof, dict):
            pc = dict(prof)
            pc.pop("ownerSecretHash", None)
            public_profiles[uid] = pc
    public_payload["profiles"] = public_profiles
    public_tickets = []
    for t in (payload.get("supportTickets") or []):
        tc = dict(t)
        tc.pop("password", None)
        tc.pop("passwordHash", None)
        tc.pop("ownerSecretHash", None)
        # [v215 B4 Zero-PII] 공개 정적 파일에는 비밀 여부와 무관하게 작성자 연락처(contact) 전량 제거 (official_desk 공식 안내만 예외)
        if str(tc.get("authorId") or "") != "official_desk":
            tc["contact"] = ""
        if tc.get("isSecret"):
            tc["body"] = "🔒 작성자와 다자바타 운영 데스크만 열람할 수 있는 비밀 문의글입니다."
            tc["contact"] = ""
            tc["locked"] = True
        public_tickets.append(tc)
    public_payload["supportTickets"] = public_tickets

    with _JSON_IO_LOCK:
        _COMMUNITY_DB_MEM_CACHE = None
        for p in COMMUNITY_DB_PATHS:
            try:
                norm_p = p.replace("\\", "/")
                to_write = public_payload if "/dist/data/" in norm_p else payload
                _write_json_atomic(p, to_write, indent=2)
            except Exception:
                pass
        _COMMUNITY_DB_MEM_CACHE = payload
        _COMMUNITY_READ_SNAP["ts"] = 0.0
        _COMMUNITY_READ_SNAP["data"] = None


def _recompute_user_tiers(profiles_map: dict):
    """기여 포인트(AP) 기반 5단계 알파 티어 자동 산정 (Lv5 알파 마스터는 40 AP 이상 중 상위 10%)"""
    eligible_top = []
    for uid, prof in profiles_map.items():
        if uid == "official_desk" or int(prof.get("tier") or 1) == 9:
            prof["tier"] = 9
            continue
        ap = int(prof.get("ap") or 0)
        if ap >= 40:
            prof["tier"] = 4
            eligible_top.append((ap, uid))
        elif ap >= 15:
            prof["tier"] = 3
        elif ap >= 5:
            prof["tier"] = 2
        else:
            prof["tier"] = 1
    if eligible_top:
        eligible_top.sort(reverse=True)
        total_users = max(len([u for u in profiles_map.values() if int(u.get("tier") or 1) != 9]), 1)
        top_n = max(1, int(round(total_users * 0.10)))
        for _, uid in eligible_top[:top_n]:
            profiles_map[uid]["tier"] = 5


_COMMUNITY_READ_SNAP: Dict[str, Any] = {"ts": 0.0, "data": None}


@app.get("/api/community/data")
def get_community_data(request: Request, user_id: Optional[str] = None, is_admin: Optional[bool] = False):
    _check_rate_limit("community_read", get_client_ip(request), max_req=40, window_sec=60.0)
    import copy as _copy
    now_ts = time.time()
    # [v165 P1-14] 5s read-only snapshot cache avoids 5x copy.deepcopy under _JSON_IO_LOCK on every request
    snap = _COMMUNITY_READ_SNAP.get("data")
    if not snap or (now_ts - float(_COMMUNITY_READ_SNAP.get("ts") or 0.0) > 5.0):
        with _JSON_IO_LOCK:
            db = _load_community_db_cached()
            profiles = _copy.deepcopy(db.get("profiles") or {})
            _recompute_user_tiers(profiles)
            snap = {
                "profiles": profiles,
                "vaultItems": _copy.deepcopy(db.get("vaultItems") or []),
                "loungePosts": _copy.deepcopy(db.get("loungePosts") or []),
                "researchRequests": _copy.deepcopy(db.get("researchRequests") or []),
                "supportTickets": _copy.deepcopy(db.get("supportTickets") or []),
                "updated_at": db.get("updated_at"),
            }
            _COMMUNITY_READ_SNAP["ts"] = now_ts
            _COMMUNITY_READ_SNAP["data"] = snap
    profiles: Dict[str, Any] = snap["profiles"] if isinstance(snap.get("profiles"), dict) else {}
    vault_items = snap["vaultItems"]
    lounge_posts = snap["loungePosts"]
    research_requests = snap["researchRequests"]
    raw_tickets = snap["supportTickets"]
    updated_at = snap["updated_at"]

    # [v140 P0-08] 관리자 토큰은 오직 X-Admin-Token 헤더로만 수용 (URL 쿼리 노출 차단)
    hdr_token = request.headers.get("x-admin-token") or ""
    verified_admin = is_authorized_admin(token=hdr_token)
    owner_secret = request.headers.get("x-owner-secret") or ""

    # 비밀 문의글 마스킹 보호 (토큰 검증된 관리자 또는 작성자 본인의 소유권 시크릿 일치 시에만 열람 가능)
    safe_tickets = []
    for t in raw_tickets:
        if not isinstance(t, dict):
            continue
        t_copy = dict(t)
        stored_owner_hash = str(t_copy.pop("ownerSecretHash", "") or "")
        t_copy.pop("password", None)
        t_copy.pop("passwordHash", None)
        is_verified_author = bool(
            user_id
            and t_copy.get("authorId") == user_id
            and _verify_owner_secret(owner_secret, stored_owner_hash)
        )
        if t_copy.get("isSecret") and not verified_admin and not is_verified_author:
            t_copy["body"] = "🔒 작성자와 다자바타 운영 데스크만 열람할 수 있는 비밀 문의글입니다."
            t_copy["contact"] = ""
            t_copy["locked"] = True
        else:
            # [v215 B4 Zero-PII] 비비밀 공개 티켓도 관리자/본인/공식데스크 외에는 연락처(contact) 비공개
            if not verified_admin and not is_verified_author and str(t_copy.get("authorId") or "") != "official_desk":
                t_copy["contact"] = ""
            t_copy["locked"] = False
        safe_tickets.append(t_copy)

    safe_profiles = {
        uid: _strip_profile_secrets(prof)
        for uid, prof in profiles.items()
        if isinstance(prof, dict)
    }

    return {
        "updated_at": updated_at,
        "profiles": safe_profiles,
        "vaultItems": vault_items,
        "loungePosts": lounge_posts,
        "researchRequests": research_requests,
        "supportTickets": safe_tickets,
    }


def _safe_float(val, default: float = 0.0) -> float:
    try:
        f = float(val)
        return f if math.isfinite(f) else default
    except Exception:
        return default


def _safe_int(val, default: int = 0) -> int:
    try:
        return int(float(val))
    except Exception:
        return default


_RESERVED_PROFILE_IDS = frozenset({"official_desk", "admin", "system", "guest"})
_PRIVATE_PROFILE_KEYS = frozenset({"ownerSecretHash", "ownerSecret", "password", "passwordHash", "secret", "token"})


def _strip_profile_secrets(prof: Optional[dict]) -> Optional[dict]:
    """프로필 응답에서 ownerSecretHash 등 민감 키를 일괄 제거한 안전 복사본 반환"""
    if not isinstance(prof, dict):
        return None
    return {k: v for k, v in prof.items() if k not in _PRIVATE_PROFILE_KEYS}


def _enforce_profile_mutation_auth(
    uid: str,
    profiles: dict,
    body: dict,
    header_owner_secret: str,
    is_admin: bool,
) -> str:
    """예약 ID 사칭 차단 및 기존 프로필 ownerSecretHash 소유권 검증"""
    uid_clean = str(uid or "").strip()
    if uid_clean.lower() in _RESERVED_PROFILE_IDS and not is_admin:
        raise HTTPException(status_code=403, detail="예약된 프로필 ID는 사용할 수 없습니다.")
    owner_secret_raw = str(body.get("ownerSecret") or header_owner_secret or "").strip()
    existing_prof = profiles.get(uid_clean)
    if isinstance(existing_prof, dict):
        stored_owner_hash = str(existing_prof.get("ownerSecretHash") or "")
        # [v215 B5] Fail-Closed: ownerSecretHash가 비어 있는 레거시 프로필도 비관리자 탈취 원천 차단
        if not is_admin:
            if not stored_owner_hash or not _verify_owner_secret(owner_secret_raw, stored_owner_hash):
                raise HTTPException(status_code=403, detail="프로필 소유권 인증에 실패했습니다.")
    return owner_secret_raw


def _handle_community_action_sync(body: dict, header_owner_secret: str, header_admin_token: str = "", client_ip: str = "") -> dict:
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="유효하지 않은 요청 본문입니다.")
    action = str(body.get("action") or "").strip()
    is_admin = is_authorized_admin(token=body.get("token") or header_admin_token)
    with _JSON_IO_LOCK:
        db = _load_community_db_cached()
        profiles = db.setdefault("profiles", {})
        now_str = now_kst().strftime("%Y-%m-%d %H:%M")
        today_str = now_str[:10]

        def _sanitize_avatar_url(raw_url: str) -> str:
            u = str(raw_url or "").strip()[:200]
            if not u or re.search(r"[\s\"'<>\\]", u):
                return ""
            if u.startswith("/images/") and ".." not in u:
                return u
            try:
                from urllib.parse import urlparse as _urlparse
                parsed = _urlparse(u)
                host = (parsed.hostname or "").lower()
                allowed_hosts = (
                    "dajavata.com",
                    "k.kakaocdn.net",
                    "t1.kakaocdn.net",
                    "lh3.googleusercontent.com",
                    "ssl.pstatic.net",
                )
                if parsed.scheme == "https" and (host in allowed_hosts or any(host.endswith("." + ah) for ah in allowed_hosts)):
                    return u
            except Exception:
                return ""
            return ""

        def _evict_profiles_if_full(prof_map: dict):
            if len(prof_map) < 2000:
                return
            evict_cands = [
                (k, str(v.get("lastRefillDate") or v.get("joined_at") or ""))
                for k, v in prof_map.items()
                if isinstance(v, dict) and int(v.get("tier") or 1) <= 1 and int(v.get("ap") or 0) <= 5
            ]
            if not evict_cands:
                evict_cands = [
                    (k, str(v.get("lastRefillDate") or v.get("joined_at") or ""))
                    for k, v in prof_map.items()
                    if isinstance(v, dict) and int(v.get("tier") or 1) <= 2
                ]
            evict_cands.sort(key=lambda kv: kv[1])
            for old_k, _ in evict_cands[:max(1, len(prof_map) - 1950)]:
                prof_map.pop(old_k, None)

        if action == "register_profile":
            if client_ip and not is_admin:
                _check_rate_limit("register_profile_ip", client_ip, max_req=15, window_sec=3600.0)
            uid = str(body.get("userId") or "").strip()[:64]
            nick = sanitize_html_content(str(body.get("nickname") or "트레이더").strip())[:24]
            if not uid:
                raise HTTPException(status_code=400, detail="Missing userId")
            owner_secret_raw = _enforce_profile_mutation_auth(uid, profiles, body, header_owner_secret, is_admin)
            owner_secret_hash = _hash_owner_secret(owner_secret_raw)
            prof = profiles.get(uid)
            if not prof:
                if not owner_secret_hash and not is_admin:
                    raise HTTPException(status_code=403, detail="유효한 기기 소유권 키가 필요합니다.")
                _evict_profiles_if_full(profiles)
                safe_av = _sanitize_avatar_url(str(body.get("avatar") or ""))
                prof = {
                    "id": uid,
                    "nickname": nick or "트레이더",
                    "provider": str(body.get("provider") or "kakao")[:20],
                    "avatar": safe_av,
                    "ap": 1,
                    "passes": 3,
                    "tier": 1,
                    "lastRefillDate": today_str,
                    "joined_at": today_str,
                }
                if owner_secret_hash:
                    prof["ownerSecretHash"] = owner_secret_hash
                profiles[uid] = prof
            else:
                if not prof.get("ownerSecretHash") and owner_secret_hash and is_admin:
                    prof["ownerSecretHash"] = owner_secret_hash
                if nick:
                    prof["nickname"] = nick
                if body.get("avatar"):
                    safe_av2 = _sanitize_avatar_url(str(body.get("avatar") or ""))
                    if safe_av2:
                        prof["avatar"] = safe_av2
                if prof.get("lastRefillDate") != today_str:
                    prof["lastRefillDate"] = today_str
                    if _safe_int(prof.get("passes"), 0) < 3:
                        prof["passes"] = 3
            _recompute_user_tiers(profiles)
            db["updated_at"] = now_str
            _save_community_db(db)
            return {"ok": True, "profile": _strip_profile_secrets(profiles[uid])}

        elif action == "share_vault":
            uid = str(body.get("authorId") or "guest").strip()[:64]
            if client_ip and not is_admin:
                _check_rate_limit("share_vault_ip", client_ip, max_req=20, window_sec=3600.0)
            _check_rate_limit("share_vault_user", uid, max_req=12, window_sec=3600.0)
            owner_secret_raw = _enforce_profile_mutation_auth(uid, profiles, body, header_owner_secret, is_admin)
            owner_secret_hash = _hash_owner_secret(owner_secret_raw)
            prof = profiles.get(uid)
            if not prof:
                # [v165 P1-14 / v230 P2-16] Require owner_secret_hash and enforce shared 2,000-profile cap on auto-creation
                if not owner_secret_hash and not is_admin:
                    raise HTTPException(status_code=403, detail="유효한 기기 소유권 키가 필요합니다.")
                _evict_profiles_if_full(profiles)
                prof = {
                    "id": uid,
                    "nickname": sanitize_html_content(str(body.get("authorNick") or "트레이더"))[:24],
                    "provider": "kakao",
                    "ap": 1,
                    "passes": 3,
                    "tier": 1,
                    "joined_at": today_str,
                }
                if owner_secret_hash:
                    prof["ownerSecretHash"] = owner_secret_hash
                profiles[uid] = prof
            prof["ap"] = _safe_int(prof.get("ap"), 0) + 1
            prof["passes"] = _safe_int(prof.get("passes"), 0) + 1
            _recompute_user_tiers(profiles)

            raw_fb = body.get("formulaBundle")
            safe_fb = None
            if isinstance(raw_fb, dict) and isinstance(raw_fb.get("formulas"), list):
                trimmed_formulas = []
                for f_item in raw_fb.get("formulas")[:15]:
                    if not isinstance(f_item, dict):
                        continue
                    fc = dict(f_item)
                    if "name" in fc:
                        fc["name"] = sanitize_html_content(str(fc["name"]))[:80]
                    if "desc" in fc:
                        fc["desc"] = sanitize_html_content(str(fc["desc"]))[:400]
                    if isinstance(fc.get("rules"), list):
                        fc["rules"] = [
                            {**r, "name": sanitize_html_content(str(r.get("name") or ""))[:48], "tip": sanitize_html_content(str(r.get("tip") or ""))[:180]}
                            for r in fc["rules"][:10] if isinstance(r, dict)
                        ]
                    trimmed_formulas.append(fc)
                try:
                    fb_json = json.dumps(trimmed_formulas, ensure_ascii=False)
                    if len(fb_json) <= 48000:
                        safe_fb = {
                            "schema": "dajavata_formula_bundle_v1",
                            "count": len(trimmed_formulas),
                            "formulas": trimmed_formulas,
                        }
                except Exception:
                    safe_fb = None

            raw_preview = body.get("chartPreview") or {"candles": [100, 102, 101, 105, 108, 106, 111], "fibLevels": [0.382, 0.618]}
            try:
                if len(json.dumps(raw_preview, ensure_ascii=False)) > 48000:
                    raw_preview = {"candles": [100, 102, 101, 105, 108, 106, 111], "fibLevels": [0.382, 0.618]}
            except Exception:
                raw_preview = {"candles": [100, 102, 101, 105, 108, 106, 111], "fibLevels": [0.382, 0.618]}
            raw_drawings = (body.get("drawings") or [])[:60] if isinstance(body.get("drawings"), list) else []
            try:
                if len(json.dumps(raw_drawings, ensure_ascii=False)) > 48000:
                    raw_drawings = raw_drawings[:20]
            except Exception:
                raw_drawings = []

            new_item = {
                "id": f"vault-{int(time.time() * 1000)}",
                "kind": str(body.get("kind") or "chart")[:20],
                "ticker": sanitize_html_content(str(body.get("ticker") or "005930").upper())[:12],
                "stockName": sanitize_html_content(str(body.get("stockName") or "종목"))[:40],
                "market": sanitize_html_content(str(body.get("market") or "KRX"))[:12],
                "timeframe": sanitize_html_content(str(body.get("timeframe") or "일봉 (1D)"))[:20],
                "stance": str(body.get("stance") or "BULL")[:12],
                "title": sanitize_html_content(str(body.get("title") or ""))[:100],
                "summary": sanitize_html_content(str(body.get("summary") or ""))[:600],
                "entryPrice": _safe_float(body.get("entryPrice"), 0.0),
                "stopPrice": _safe_float(body.get("stopPrice"), 0.0),
                "targetPrice": _safe_float(body.get("targetPrice"), 0.0),
                "rrRatio": sanitize_html_content(str(body.get("rrRatio") or "1 : 2.5"))[:16],
                "authorId": uid,
                "authorNick": prof["nickname"],
                "authorTier": prof["tier"],
                "imports": 0,
                "likes": 0,
                "tags": [sanitize_html_content(str(t))[:16] for t in (body.get("tags") or [])[:6]],
                "created_at": now_str,
                "chartPreview": raw_preview,
                "drawings": raw_drawings,
                "formulaBundle": safe_fb,
            }
            vaults = db.setdefault("vaultItems", [])
            vaults.insert(0, new_item)
            if len(vaults) > 500:
                del vaults[500:]
            db["updated_at"] = now_str
            _save_community_db(db)
            return {"ok": True, "item": new_item, "profile": _strip_profile_secrets(prof)}

        elif action == "import_vault":
            item_id = str(body.get("itemId") or body.get("id") or "")
            uid = str(body.get("userId") or body.get("importerId") or "").strip()[:64]
            if uid:
                _enforce_profile_mutation_auth(uid, profiles, body, header_owner_secret, is_admin)
            # [v203 P2] Never let unauthenticated arbitrary X-Owner-Secret bypass IP-based dedup
            verified_actor = uid if (uid and uid in profiles) else client_ip
            import_actor_key = hashlib.sha256(
                f"imp|{item_id}|{verified_actor}".encode("utf-8")
            ).hexdigest()[:24]
            for it in db.get("vaultItems") or []:
                if it.get("id") == item_id:
                    if len(_IMPORT_DEDUP_SET) > 5000:
                        _IMPORT_DEDUP_SET.clear()
                    if import_actor_key not in _IMPORT_DEDUP_SET:
                        author_id = it.get("authorId")
                        if uid and uid in profiles and author_id != uid and not is_admin:
                            cur_passes = _safe_int(profiles[uid].get("passes"), 0)
                            if cur_passes <= 0:
                                raise HTTPException(status_code=400, detail="열람권(Pass)이 부족합니다.")
                            profiles[uid]["passes"] = cur_passes - 1
                        _IMPORT_DEDUP_SET[import_actor_key] = time.time()
                        it["imports"] = _safe_int(it.get("imports"), 0) + 1
                        if uid and uid in profiles and author_id and author_id in profiles and author_id != uid:
                            profiles[author_id]["ap"] = _safe_int(profiles[author_id].get("ap"), 0) + 1
                        _recompute_user_tiers(profiles)
                        db["updated_at"] = now_str
                        _save_community_db(db)
                    return {"ok": True, "item": it, "profile": _strip_profile_secrets(profiles.get(uid))}
            raise HTTPException(status_code=404, detail="Vault item not found")

        elif action == "create_post":
            if client_ip and not is_admin:
                _check_rate_limit("create_post_ip", client_ip, max_req=15, window_sec=3600.0)
            uid = str(body.get("authorId") or "guest").strip()[:64]
            if uid.lower() != "guest":
                _enforce_profile_mutation_auth(uid, profiles, body, header_owner_secret, is_admin)
                prof = profiles.get(uid) or {"nickname": sanitize_html_content(str(body.get("authorNick") or "트레이더"))[:24], "tier": 1}
            else:
                uid = "guest"
                prof = {"nickname": sanitize_html_content(str(body.get("authorNick") or "트레이더"))[:24], "tier": 1}
            new_post = {
                "id": f"post-{int(time.time() * 1000)}",
                "channel": str(body.get("channel") or "kr-theme")[:24],
                "ticker": sanitize_html_content(str(body.get("ticker") or "").upper())[:12],
                "stockName": sanitize_html_content(str(body.get("stockName") or ""))[:40],
                "stance": str(body.get("stance") or "BULL")[:12],
                "title": sanitize_html_content(str(body.get("title") or ""))[:120],
                "body": sanitize_html_content(str(body.get("body") or ""))[:3000],
                "authorId": uid,
                "authorNick": prof.get("nickname", "트레이더"),
                "authorTier": prof.get("tier", 1),
                "likes": 0,
                "views": 1,
                "created_at": now_str,
                "comments": [],
            }
            posts = db.setdefault("loungePosts", [])
            posts.insert(0, new_post)
            if len(posts) > 500:
                del posts[500:]
            db["updated_at"] = now_str
            _save_community_db(db)
            return {"ok": True, "post": new_post}

        elif action == "like_item":
            t_type = str(body.get("targetType") or "lounge")
            t_id = str(body.get("targetId") or "")
            is_unlike = bool(body.get("unlike"))
            delta = -1 if is_unlike else 1
            # [v203 P2] Bind like dedup to verified profile or client_ip (prevents rotating fake X-Owner-Secret inflation)
            like_uid = str(body.get("userId") or "").strip()[:64]
            if like_uid and like_uid in profiles and header_owner_secret and _verify_owner_secret(header_owner_secret, str(profiles[like_uid].get("ownerSecretHash") or "")):
                like_actor = f"u:{like_uid}"
            else:
                like_actor = f"ip:{client_ip}"
            actor_key = hashlib.sha256(f"{t_type}|{t_id}|{like_actor}".encode("utf-8")).hexdigest()[:24]
            arr = db.get("vaultItems") if t_type == "vault" else db.get("loungePosts")
            for it in (arr or []):
                if it.get("id") == t_id:
                    if len(_LIKE_DEDUP_SET) > 5000:
                        _LIKE_DEDUP_SET.clear()
                    if len(_UNLIKE_DEDUP_SET) > 5000:
                        _UNLIKE_DEDUP_SET.clear()
                    already_liked = actor_key in _LIKE_DEDUP_SET
                    if not is_unlike:
                        if already_liked:
                            return {"ok": True, "likes": _safe_int(it.get("likes"), 0)}
                        _LIKE_DEDUP_SET[actor_key] = time.time()
                        _UNLIKE_DEDUP_SET.pop(actor_key, None)
                    else:
                        # [v153 P1-21] Only allow unlike when actor previously liked this item (prevents unauthenticated zero-out)
                        if not already_liked:
                            return {"ok": True, "likes": _safe_int(it.get("likes"), 0)}
                        _LIKE_DEDUP_SET.pop(actor_key, None)
                        _UNLIKE_DEDUP_SET[actor_key] = time.time()
                    it["likes"] = max(0, _safe_int(it.get("likes"), 0) + delta)
                    db["updated_at"] = now_str
                    _save_community_db(db)
                    return {"ok": True, "likes": it["likes"]}
            return {"ok": False}

        elif action == "add_comment":
            if client_ip and not is_admin:
                _check_rate_limit("add_comment_ip", client_ip, max_req=30, window_sec=3600.0)
            t_id = str(body.get("targetId") or "")
            c_body = sanitize_html_content(str(body.get("body") or "")).strip()[:1000]
            if not c_body:
                raise HTTPException(status_code=400, detail="Empty comment")
            c_uid = str(body.get("authorId") or body.get("userId") or "").strip()[:64]
            if c_uid:
                _enforce_profile_mutation_auth(c_uid, profiles, body, header_owner_secret, is_admin)
            c_prof = profiles.get(c_uid) if c_uid else None
            resolved_c_tier = (
                (9 if _safe_int(body.get("authorTier"), 9) >= 9 else max(1, min(5, _safe_int(body.get("authorTier"), 1))))
                if is_admin
                else max(1, min(5, _safe_int((c_prof or {}).get("tier"), 1)))
            )
            resolved_c_nick = (c_prof and c_prof.get("nickname")) or sanitize_html_content(str(body.get("authorNick") or "트레이더"))[:24]
            for p in (db.get("loungePosts") or []):
                if p.get("id") == t_id:
                    new_c = {
                        "id": f"c-{int(time.time() * 1000)}",
                        "authorNick": resolved_c_nick,
                        "authorTier": resolved_c_tier,
                        "body": c_body,
                        "created_at": now_str,
                    }
                    p.setdefault("comments", []).append(new_c)
                    if len(p["comments"]) > 200:
                        p["comments"] = p["comments"][-200:]
                    db["updated_at"] = now_str
                    _save_community_db(db)
                    return {"ok": True, "comment": new_c}
            raise HTTPException(status_code=404, detail="Post not found")

        elif action == "create_request":
            uid = str(body.get("authorId") or "").strip()[:64]
            # [v136 P1-15] Require registered profile + ownerSecret so unregistered IDs cannot bypass pass deduction
            prof = profiles.get(uid) if uid else None
            if not prof and not is_admin:
                raise HTTPException(status_code=403, detail="등록된 트레이더 프로필로만 리서치 요청을 작성할 수 있습니다.")
            _enforce_profile_mutation_auth(uid, profiles, body, header_owner_secret, is_admin)
            reward = max(0, min(5, _safe_int(body.get("rewardPass"), 1)))
            if prof and reward > 0:
                if _safe_int(prof.get("passes"), 0) < reward:
                    raise HTTPException(status_code=400, detail=f"보유 알파 패스({_safe_int(prof.get('passes'), 0)}개)가 부족합니다.")
                prof["passes"] = max(0, _safe_int(prof.get("passes"), 0) - reward)
            new_req = {
                "id": f"req-{int(time.time() * 1000)}",
                "status": "open",
                "ticker": sanitize_html_content(str(body.get("ticker") or "").upper())[:12],
                "stockName": sanitize_html_content(str(body.get("stockName") or ""))[:40],
                "title": sanitize_html_content(str(body.get("title") or ""))[:120],
                "body": sanitize_html_content(str(body.get("body") or ""))[:1500],
                "tags": [sanitize_html_content(str(t))[:16] for t in (body.get("tags") or [])[:6]],
                "rewardPass": reward,
                "authorId": uid,
                "authorNick": (prof and prof.get("nickname")) or sanitize_html_content(str(body.get("authorNick") or "트레이더"))[:24],
                "authorTier": (prof and prof.get("tier")) or 1,
                "created_at": now_str,
                "acceptedAnswerId": None,
                "answers": [],
            }
            reqs = db.setdefault("researchRequests", [])
            reqs.insert(0, new_req)
            if len(reqs) > 300:
                del reqs[300:]
            db["updated_at"] = now_str
            _save_community_db(db)
            return {"ok": True, "request": new_req, "profile": _strip_profile_secrets(prof)}

        elif action == "submit_research_answer":
            if client_ip and not is_admin:
                _check_rate_limit("research_answer_ip", client_ip, max_req=20, window_sec=3600.0)
            req_id = str(body.get("requestId") or "")
            ans_uid = str(body.get("authorId") or "").strip()[:64]
            if ans_uid:
                _enforce_profile_mutation_auth(ans_uid, profiles, body, header_owner_secret, is_admin)
            ans_prof = profiles.get(ans_uid) if ans_uid else None
            resolved_ans_tier = (
                (9 if _safe_int(body.get("authorTier"), 9) >= 9 else max(1, min(5, _safe_int(body.get("authorTier"), 1))))
                if is_admin
                else max(1, min(5, _safe_int((ans_prof or {}).get("tier"), 1)))
            )
            resolved_ans_nick = (ans_prof and ans_prof.get("nickname")) or sanitize_html_content(str(body.get("authorNick") or "트레이더"))[:24]
            for rq in (db.get("researchRequests") or []):
                if rq.get("id") == req_id:
                    ans = {
                        "id": f"ans-{int(time.time() * 1000)}",
                        "vaultItemId": str(body.get("vaultItemId") or "")[:64],
                        "vaultTitle": sanitize_html_content(str(body.get("vaultTitle") or "리서치 분석 답변"))[:100],
                        "comment": sanitize_html_content(str(body.get("comment") or ""))[:800],
                        "authorId": ans_uid,
                        "authorNick": resolved_ans_nick,
                        "authorTier": resolved_ans_tier,
                        "created_at": now_str,
                        "isAccepted": False,
                    }
                    rq.setdefault("answers", []).append(ans)
                    if len(rq["answers"]) > 50:
                        rq["answers"] = rq["answers"][-50:]
                    db["updated_at"] = now_str
                    _save_community_db(db)
                    return {"ok": True, "answer": ans}
            raise HTTPException(status_code=404, detail="Request not found")

        elif action == "accept_research_answer":
            req_id = str(body.get("requestId") or "")
            ans_id = str(body.get("answerId") or "")
            requester_id = str(body.get("requesterId") or body.get("userId") or "").strip()
            owner_secret_raw = str(body.get("ownerSecret") or header_owner_secret or "").strip()
            for rq in (db.get("researchRequests") or []):
                if rq.get("id") == req_id and rq.get("status") == "open":
                    if not requester_id or (rq.get("authorId") and rq.get("authorId") != requester_id):
                        raise HTTPException(status_code=403, detail="요청 작성자 본인만 답변을 채택할 수 있습니다.")
                    req_prof = profiles.get(requester_id)
                    if not req_prof and not is_admin:
                        raise HTTPException(status_code=403, detail="등록된 요청자 프로필만 답변을 채택할 수 있습니다.")
                    stored_req_hash = str((req_prof or {}).get("ownerSecretHash") or "")
                    if not is_admin:
                        if not stored_req_hash or not _verify_owner_secret(owner_secret_raw, stored_req_hash):
                            raise HTTPException(status_code=403, detail="요청 작성자 소유권 인증에 실패했습니다.")
                    for ans in (rq.get("answers") or []):
                        if ans.get("id") == ans_id:
                            ans_uid = ans.get("authorId")
                            if ans_uid and ans_uid == requester_id and not is_admin:
                                raise HTTPException(status_code=400, detail="본인이 작성한 답변은 직접 채택할 수 없습니다.")
                            ans["isAccepted"] = True
                            rq["status"] = "fulfilled"
                            rq["acceptedAnswerId"] = ans_id
                            if ans_uid and ans_uid in profiles:
                                profiles[ans_uid]["ap"] = _safe_int(profiles[ans_uid].get("ap"), 0) + 3
                                profiles[ans_uid]["passes"] = _safe_int(profiles[ans_uid].get("passes"), 0) + _safe_int(rq.get("rewardPass"), 1)
                                _recompute_user_tiers(profiles)
                            db["updated_at"] = now_str
                            _save_community_db(db)
                            return {"ok": True, "request": rq}
            raise HTTPException(status_code=400, detail="Cannot accept answer")

        elif action == "create_ticket":
            if client_ip and not is_admin:
                _check_rate_limit("create_ticket_ip", client_ip, max_req=10, window_sec=3600.0)
            raw_pw = str(body.get("password") or "")[:32]
            pw_hash = hashlib.sha256(raw_pw.encode("utf-8")).hexdigest() if raw_pw else ""
            owner_secret_raw = str(body.get("ownerSecret") or header_owner_secret or "").strip()
            owner_secret_hash = _hash_owner_secret(owner_secret_raw)
            tkt_uid = str(body.get("authorId") or "guest").strip()[:64]
            if tkt_uid and tkt_uid.lower() != "guest":
                _enforce_profile_mutation_auth(tkt_uid, profiles, body, header_owner_secret, is_admin)
                tkt_prof = profiles.get(tkt_uid)
            else:
                tkt_uid = "guest"
                tkt_prof = None
            resolved_tkt_tier = (
                (9 if _safe_int(body.get("authorTier"), 9) >= 9 else max(1, min(5, _safe_int(body.get("authorTier"), 1))))
                if is_admin
                else max(1, min(5, _safe_int((tkt_prof or {}).get("tier"), 1)))
            )
            resolved_tkt_nick = (tkt_prof and tkt_prof.get("nickname")) or sanitize_html_content(str(body.get("authorNick") or "방문자"))[:24]
            new_tkt = {
                "id": f"tkt-{int(time.time() * 1000)}",
                "category": str(body.get("category") or "feature")[:24],
                "title": sanitize_html_content(str(body.get("title") or ""))[:120],
                "body": sanitize_html_content(str(body.get("body") or ""))[:2500],
                "contact": sanitize_html_content(str(body.get("contact") or ""))[:80],
                "authorId": tkt_uid,
                "authorNick": resolved_tkt_nick,
                "authorTier": resolved_tkt_tier,
                "isSecret": bool(body.get("isSecret")),
                "passwordHash": pw_hash,
                "ownerSecretHash": owner_secret_hash,
                "status": "open",
                "created_at": now_str,
                "staffReply": None,
                "staffReplyAt": None,
            }
            tkts = db.setdefault("supportTickets", [])
            tkts.insert(0, new_tkt)
            if len(tkts) > 300:
                del tkts[300:]
            db["updated_at"] = now_str
            _save_community_db(db)
            safe_tkt = {k: v for k, v in new_tkt.items() if k not in ("password", "passwordHash", "ownerSecretHash")}
            return {"ok": True, "ticket": safe_tkt}

        elif action == "admin_reply_ticket":
            if not is_admin:
                raise HTTPException(status_code=403, detail="관리자 권한이 필요합니다.")
            tkt_id = str(body.get("ticketId") or "")
            reply_txt = sanitize_html_content(str(body.get("reply") or "")).strip()
            for t in (db.get("supportTickets") or []):
                if t.get("id") == tkt_id:
                    t["staffReply"] = reply_txt
                    t["staffReplyAt"] = now_str
                    t["status"] = "answered"
                    db["updated_at"] = now_str
                    _save_community_db(db)
                    safe_t = {k: v for k, v in t.items() if k not in ("password", "passwordHash", "ownerSecretHash")}
                    return {"ok": True, "ticket": safe_t}
            raise HTTPException(status_code=404, detail="Ticket not found")

        return {"ok": False, "detail": "Unknown action"}


async def _read_json_body_limited(req: Request, max_bytes: int, invalid_msg: str = "유효하지 않은 JSON 본문입니다."):
    """[v202 P1-3] Stream-bounded JSON body reader to prevent pre-parse OOM on Render 512MB RAM."""
    cl_hdr = req.headers.get("content-length")
    if cl_hdr:
        try:
            if int(cl_hdr) > max_bytes:
                raise HTTPException(status_code=413, detail=f"요청 본문 용량 한도({max_bytes // 1024}KB)를 초과했습니다.")
        except ValueError:
            pass
    chunks = []
    total = 0
    async for chunk in req.stream():
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(status_code=413, detail=f"요청 본문 용량 한도({max_bytes // 1024}KB)를 초과했습니다.")
        chunks.append(chunk)
    raw = b"".join(chunks)
    if not raw:
        raise HTTPException(status_code=400, detail=invalid_msg)
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail=invalid_msg)


@app.post("/api/community/action")
async def post_community_action(req: Request):
    client_ip = get_client_ip(req)
    _check_rate_limit("community_action", client_ip, max_req=30, window_sec=60.0)
    body = await _read_json_body_limited(req, 512 * 1024, "유효하지 않은 JSON 본문입니다.")
    hdr_secret = req.headers.get("x-owner-secret") or ""
    hdr_admin_tok = req.headers.get("x-admin-token") or ""
    if not hdr_admin_tok:
        auth_hdr = req.headers.get("authorization") or ""
        if auth_hdr.lower().startswith("bearer "):
            hdr_admin_tok = auth_hdr[7:].strip()
    return await asyncio.to_thread(_handle_community_action_sync, body, hdr_secret, hdr_admin_tok, client_ip)


_TRADER_CLOUD_MEM_CACHE = None


# --- 트레이더 룸 & 차트 작도 클라우드 백업/복원 API (기기 소유권 시크릿 검증 필수) ---
def _handle_trader_cloud_sync(body: dict, header_owner_secret: str, client_ip: str = "unknown") -> dict:
    global _TRADER_CLOUD_MEM_CACHE
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    uid = str(body.get("userId") or "").strip()[:64]
    mode = str(body.get("mode") or "pull").strip()
    owner_secret = str(body.get("ownerSecret") or header_owner_secret or "").strip()
    if not uid:
        raise HTTPException(status_code=400, detail="Missing userId")
    owner_hash = _hash_owner_secret(owner_secret)
    if not owner_hash:
        raise HTTPException(status_code=401, detail="소유권 인증 토큰이 필요합니다.")

    with _TRADER_CLOUD_LOCK:
        # [v212 P1-18] In-memory write-through cache eliminates 24MB disk JSON re-parses on every pull/push
        if _TRADER_CLOUD_MEM_CACHE is None:
            _TRADER_CLOUD_MEM_CACHE = _load_json_first(TRADER_CLOUD_DB_PATHS, lambda: {"users": {}})
        cloud_db = _TRADER_CLOUD_MEM_CACHE
        users_map = cloud_db.setdefault("users", {})
        existing = users_map.get(uid)
        now_str = now_kst().strftime("%Y-%m-%d %H:%M:%S")

        if mode == "push":
            if existing:
                stored_hash = str(existing.get("ownerSecretHash") or "")
                if not stored_hash or not _verify_owner_secret(owner_secret, stored_hash):
                    raise HTTPException(status_code=403, detail="해당 백업의 소유권 검증에 실패했습니다.")
            else:
                # [v180 D-06] Limit new UID creation per IP/day to prevent Render 512MB OOM & backup eviction
                _check_rate_limit("trader_cloud_new_uid", client_ip, max_req=5, window_sec=86400.0)
            t_db = body.get("traderDb") or {}
            s_dr = body.get("scannerDrawings") or {}
            try:
                t_db_bytes = len(json.dumps(t_db, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
                s_dr_bytes = len(json.dumps(s_dr, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
                if t_db_bytes > 260000 or s_dr_bytes > 260000:
                    raise HTTPException(status_code=413, detail="백업 데이터 용량 한도(250KB UTF-8)를 초과했습니다.")
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(status_code=400, detail="유효하지 않은 백업 형식입니다.")
            max_users = 400 if os.getenv("RENDER") else 2500
            if uid not in users_map and len(users_map) >= max_users:
                oldest_k = min(users_map.keys(), key=lambda k: str((users_map.get(k) or {}).get("updated_at") or ""))
                users_map.pop(oldest_k, None)
            users_map[uid] = {
                "updated_at": now_str,
                "nickname": sanitize_html_content(str(body.get("nickname") or ""))[:32],
                "ownerSecretHash": owner_hash,
                "traderDb": t_db,
                "scannerDrawings": s_dr,
                "_bytes": t_db_bytes + s_dr_bytes + 256,
            }
            # [v180 D-06 / v202 P1-3 / v207 P2-16] Enforce total DB ceiling using cached integer _bytes (avoids O(N) full JSON re-serialization spikes)
            max_total_bytes = 24 * 1024 * 1024 if os.getenv("RENDER") else 80 * 1024 * 1024
            per_user_sizes = {}
            for k, v in users_map.items():
                if isinstance(v, dict) and isinstance(v.get("_bytes"), int) and v["_bytes"] > 0:
                    per_user_sizes[k] = v["_bytes"]
                else:
                    sz = len(json.dumps(v, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + len(k.encode("utf-8")) + 12
                    per_user_sizes[k] = sz
                    if isinstance(v, dict):
                        v["_bytes"] = sz
            est_total = sum(per_user_sizes.values()) + 64
            if est_total > max_total_bytes:
                evict_order = sorted(
                    (k for k in users_map.keys() if k != uid),
                    key=lambda k: str((users_map.get(k) or {}).get("updated_at") or ""),
                )
                for oldest_k in evict_order:
                    if est_total <= max_total_bytes or len(users_map) <= 1:
                        break
                    users_map.pop(oldest_k, None)
                    est_total -= per_user_sizes.get(oldest_k, 0)
            if not _save_json_all(TRADER_CLOUD_DB_PATHS, cloud_db, indent=None):
                raise HTTPException(status_code=500, detail="서버 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.")
            return {"ok": True, "updated_at": now_str}
        else:
            if not existing:
                return {"ok": True, "hasBackup": False, "record": None}
            stored_hash = str(existing.get("ownerSecretHash") or "")
            if not stored_hash or not _verify_owner_secret(owner_secret, stored_hash):
                raise HTTPException(status_code=403, detail="해당 백업의 소유권 검증에 실패했습니다.")
            safe_rec = {k: v for k, v in existing.items() if k != "ownerSecretHash"}
            return {"ok": True, "hasBackup": True, "record": safe_rec}


@app.post("/api/trader/cloud-sync")
async def post_trader_cloud_sync(req: Request):
    client_ip = get_client_ip(req)
    _check_rate_limit("trader_cloud_sync", client_ip, max_req=20, window_sec=60.0)
    body = await _read_json_body_limited(req, 1024 * 1024, "Invalid JSON")
    hdr_secret = req.headers.get("x-owner-secret") or ""
    return await asyncio.to_thread(_handle_trader_cloud_sync, body, hdr_secret, client_ip)


# --- 관리자 전용 방문자 수 & 유입 경로(Referrer/UTM) 트래킹 엔진 (일반 방문자에게는 100% 비공개) ---
def _classify_referrer(ref_url: str, utm_source: str = "") -> str:
    combined = f"{ref_url} {utm_source}".lower()
    if not ref_url.strip() and not utm_source.strip():
        return "직접 접속 / 북마크 (Direct)"
    if "cafe.naver" in combined or "blog.naver" in combined:
        return "네이버 카페 · 블로그"
    if "naver.com" in combined:
        return "네이버 검색 (Naver)"
    if "google." in combined:
        return "구글 검색 (Google)"
    if "kakao" in combined or "daum.net" in combined:
        return "카카오톡 · 다음 (Kakao)"
    if "youtube.com" in combined or "youtu.be" in combined:
        return "유튜브 (YouTube)"
    if "instagram" in combined or "threads" in combined or "t.co" in combined or "twitter" in combined or "facebook" in combined:
        return "SNS (인스타·X·쓰레드)"
    if "dcinside" in combined or "fmkorea" in combined or "clien" in combined or "tradingview" in combined:
        return "주식·투자 커뮤니티"
    if "dajavata.com" in combined or "localhost" in combined or "127.0.0.1" in combined:
        return "내부 메뉴 이동"
    return "기타 외부 링크 (Referral)"


def _default_analytics_db() -> Dict[str, Any]:
    return {
        "daily": {},
        "hourly": {f"{h:02d}": 0 for h in range(24)},
        "sources": {},
        "views": {},
        "devices": {"PC Desktop": 0, "Mobile / Tablet": 0},
        "recentVisits": [],
    }


_ANALYTICS_UV_SETS: Dict[str, set] = {}


def _track_visitor_hit_sync(body: dict, client_ip: str, ua: str) -> dict:
    global _ANALYTICS_MEM_CACHE, _ANALYTICS_LAST_FLUSH_TS
    kst_now = now_kst()
    date_str = kst_now.strftime("%Y-%m-%d")
    hour_str = kst_now.strftime("%H")
    time_str = kst_now.strftime("%Y-%m-%d %H:%M:%S")

    # [v215 B1] 클라이언트 visitorId 길이 무제한 DoS/OOM 차단: 64자 절삭 후 고정 16자 해시로 정규화
    raw_vid = str(body.get("visitorId") or "").strip()[:64]
    vid_seed = raw_vid if raw_vid else f"{client_ip}_{ua[:40]}_{date_str}"
    vid = hashlib.sha256(vid_seed.encode("utf-8", errors="ignore")).hexdigest()[:16]
    ref_raw = str(body.get("referrer") or "").strip()[:300]
    utm_raw = str(body.get("utmSource") or "").strip()[:80]
    view_name = str(body.get("view") or "전체 테마").strip()[:50]
    device_type = "Mobile / Tablet" if re.search(r"Mobile|Android|iPhone|iPad", ua, re.I) else "PC Desktop"
    source_cat = _classify_referrer(ref_raw, utm_raw)

    with _ANALYTICS_LOCK:
        if _ANALYTICS_MEM_CACHE is None:
            _ANALYTICS_MEM_CACHE = _load_json_first(ANALYTICS_DB_PATHS, _default_analytics_db)
        adb = _ANALYTICS_MEM_CACHE

        # 1. 일별 PV & UV(고유 방문자) 집계 + 180일 초과 정리 + [v207 P2-16] 과거일 uv_list -> 정수 uv 자동 압축 (512MB RAM 보호)
        daily_map = adb.setdefault("daily", {})
        cutoff_date_str = (kst_now - datetime.timedelta(days=180)).strftime("%Y-%m-%d")
        for old_k in list(daily_map.keys()):
            sk = str(old_k)
            if sk < cutoff_date_str:
                daily_map.pop(old_k, None)
                _ANALYTICS_UV_SETS.pop(sk, None)
            elif sk < date_str and isinstance(daily_map.get(old_k), dict) and "uv_list" in daily_map[old_k]:
                old_obj = daily_map[old_k]
                old_obj["uv"] = max(int(old_obj.get("uv") or 0), len(old_obj.get("uv_list") or []))
                old_obj.pop("uv_list", None)
                _ANALYTICS_UV_SETS.pop(sk, None)
        for stale_k in list(_ANALYTICS_UV_SETS.keys()):
            if stale_k != date_str:
                _ANALYTICS_UV_SETS.pop(stale_k, None)
        day_obj = daily_map.setdefault(date_str, {"pv": 0, "uv_list": []})
        day_obj["pv"] = int(day_obj.get("pv") or 0) + 1
        is_new_uv = False
        uv_list = day_obj.setdefault("uv_list", [])
        uv_set = _ANALYTICS_UV_SETS.get(date_str)
        if uv_set is None:
            uv_set = set(uv_list)
            _ANALYTICS_UV_SETS[date_str] = uv_set
        if vid not in uv_set:
            if len(uv_list) < 20000:
                uv_list.append(vid)
                uv_set.add(vid)
                is_new_uv = True

        # 2. 시간대별 집계
        hr_map = adb.setdefault("hourly", {})
        hr_map[hour_str] = int(hr_map.get(hour_str) or 0) + 1

        # 3. 유입 경로(Source) 집계 (세션 최초 유입이거나 신규 UV이고 내부 이동이 아닐 때만 1회 집계)
        is_entry = bool(body.get("isEntry", is_new_uv))
        if (is_entry or is_new_uv) and source_cat != "내부 메뉴 이동":
            src_map = adb.setdefault("sources", {})
            src_map[source_cat] = int(src_map.get(source_cat) or 0) + 1

        # 4. 인기 메뉴/뷰 집계 (최대 60개 키 상한, 초과 시 "other"로 합산)
        vw_map = adb.setdefault("views", {})
        if view_name in vw_map or len(vw_map) < 60:
            vw_map[view_name] = int(vw_map.get(view_name) or 0) + 1
        else:
            vw_map["other"] = int(vw_map.get("other") or 0) + 1

        # 5. 기기별 집계 (방문자 세션 진입 기준으로 집계)
        if is_entry or is_new_uv:
            dv_map = adb.setdefault("devices", {"PC Desktop": 0, "Mobile / Tablet": 0})
            dv_map[device_type] = int(dv_map.get(device_type) or 0) + 1

        # 6. 최근 실시간 방문 로그 (최신 80건 유지)
        recent = adb.setdefault("recentVisits", [])
        recent.insert(0, {
            "time": time_str,
            "visitorId": vid[:8],
            "source": source_cat,
            "referrer": ref_raw or "(직접 주소 입력 / 북마크)",
            "view": view_name,
            "device": device_type,
        })
        adb["recentVisits"] = recent[:80]

        now_mono = time.time()
        if (now_mono - _ANALYTICS_LAST_FLUSH_TS) >= _ANALYTICS_FLUSH_INTERVAL_SEC:
            _save_json_all(ANALYTICS_DB_PATHS, adb)
            _ANALYTICS_LAST_FLUSH_TS = now_mono
    return {"ok": True}


@app.post("/api/analytics/track")
async def track_visitor_hit(req: Request):
    client_ip = get_client_ip(req)
    _check_rate_limit("analytics_track", client_ip, max_req=40, window_sec=60.0)
    try:
        body = await _read_json_body_limited(req, 16 * 1024, "Invalid JSON")
        if not isinstance(body, dict):
            body = {}
    except HTTPException as he:
        if he.status_code == 413:
            raise
        body = {}
    except Exception:
        body = {}
    ua = req.headers.get("user-agent", "")
    return await asyncio.to_thread(_track_visitor_hit_sync, body, client_ip, ua)


def _admin_analytics_summary_sync(body: dict) -> dict:
    global _ANALYTICS_MEM_CACHE, _ANALYTICS_LAST_FLUSH_TS
    if not isinstance(body, dict) or not is_authorized_admin(token=body.get("token")):
        raise HTTPException(status_code=403, detail="관리자 전용 통계입니다. (권한 없음)")

    with _ANALYTICS_LOCK:
        if body.get("reset") is True:
            empty_adb = _default_analytics_db()
            _ANALYTICS_MEM_CACHE = empty_adb
            _ANALYTICS_UV_SETS.clear()
            _save_json_all(ANALYTICS_DB_PATHS, empty_adb)
            _ANALYTICS_LAST_FLUSH_TS = time.time()
            adb = empty_adb
        else:
            if _ANALYTICS_MEM_CACHE is None:
                _ANALYTICS_MEM_CACHE = _load_json_first(ANALYTICS_DB_PATHS, _default_analytics_db)
            adb = _ANALYTICS_MEM_CACHE
        daily_snapshot = {
            str(k): {
                "pv": int(v.get("pv") or 0),
                "uv": max(int(v.get("uv") or 0), len(v.get("uv_list") or [])),
            }
            for k, v in (adb.get("daily") or {}).items()
            if isinstance(v, dict)
        }
        hourly_snap = dict(adb.get("hourly") or {})
        sources_snap = dict(adb.get("sources") or {})
        views_snap = dict(adb.get("views") or {})
        devices_snap = dict(adb.get("devices") or {})
        recent_snap = list((adb.get("recentVisits") or [])[:50])

    kst_now = now_kst()
    today_str = kst_now.strftime("%Y-%m-%d")
    yest_str = (kst_now - datetime.timedelta(days=1)).strftime("%Y-%m-%d")

    daily_series = []
    uv_7d = 0
    pv_7d = 0
    uv_30d = 0
    pv_30d = 0

    for d_off in range(13, -1, -1):
        d_key = (kst_now - datetime.timedelta(days=d_off)).strftime("%Y-%m-%d")
        d_info = daily_snapshot.get(d_key) or {"pv": 0, "uv": 0}
        daily_series.append({"date": d_key, "uv": d_info["uv"], "pv": d_info["pv"]})

    for d_off in range(30):
        d_key = (kst_now - datetime.timedelta(days=d_off)).strftime("%Y-%m-%d")
        d_info = daily_snapshot.get(d_key)
        if d_info:
            uv_30d += d_info["uv"]
            pv_30d += d_info["pv"]
            if d_off < 7:
                uv_7d += d_info["uv"]
                pv_7d += d_info["pv"]

    today_info = daily_snapshot.get(today_str) or {"pv": 0, "uv": 0}
    yest_info = daily_snapshot.get(yest_str) or {"pv": 0, "uv": 0}

    return {
        "ok": True,
        "today": {"date": today_str, "uv": today_info["uv"], "pv": today_info["pv"]},
        "yesterday": {"date": yest_str, "uv": yest_info["uv"], "pv": yest_info["pv"]},
        "sum7d": {"uv": uv_7d, "pv": pv_7d},
        "sum30d": {"uv": uv_30d, "pv": pv_30d},
        "dailySeries": daily_series,
        "hourly": hourly_snap,
        "sources": sources_snap,
        "views": views_snap,
        "devices": devices_snap,
        "recentVisits": recent_snap,
    }


@app.post("/api/analytics/admin-summary")
async def get_admin_analytics_summary(req: Request):
    """오직 관리자(세션 토큰 인증 완료자)만 조회할 수 있는 방문자 수 & 유입 경로 대시보드 API"""
    _check_rate_limit("admin_analytics", get_client_ip(req), max_req=20, window_sec=60.0)
    body = await _read_json_body_limited(req, 16 * 1024, "Invalid JSON")
    return await asyncio.to_thread(_admin_analytics_summary_sync, body)


# =============================================================================
# [전업 트레이더 증시노트 API] 야간선물·ADR·공포탐욕·보호예수·공모주·밸류·관세청 & 익일 롱/숏 투표
# =============================================================================
MARKET_NOTE_PATHS = [
    os.path.join(os.path.dirname(__file__), "data", "market_note_cache.json"),
    os.path.join(os.path.dirname(__file__), "..", "data", "market_note_cache.json"),
    os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "market_note_cache.json"),
]
LONG_SHORT_DB_PATHS = [
    os.path.join(os.path.dirname(__file__), "data", "long_short_votes_db.json"),
    os.path.join(os.path.dirname(__file__), "..", "data", "long_short_votes_db.json"),
    os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "long_short_votes_db.json"),
]
_market_note_mem_cache: Dict[str, Any] = {"ts": 0.0, "data": None}


@app.get("/api/market/note")
def get_market_note(request: Request, response: Response):
    """증시노트 통합 캐시 ([v136 P1-17/U-09 / v150 U-09 ETag] 로컬 vs GitHub Raw 최신 시각 비교 + 120s 메모리 캐시)"""
    response.headers["Cache-Control"] = "public, max-age=60, stale-while-revalidate=180"
    now_ts = time.time()
    if _market_note_mem_cache["data"] and (now_ts - _market_note_mem_cache["ts"] < 120):
        mn_data = _market_note_mem_cache["data"]
        tag_seed = f"marketnote:{mn_data.get('updated_at', '')}"
        not_mod = _match_etag_304(request, response, tag_seed)
        if not_mod is not None:
            return not_mod
        return mn_data

    payload = _load_freshest_json_with_raw(MARKET_NOTE_PATHS, "market_note_cache.json", min_size=200)
    if not payload:
        return {"error": "market_note_cache.json not found"}
    _market_note_mem_cache["data"] = payload
    _market_note_mem_cache["ts"] = now_ts
    tag_seed = f"marketnote:{payload.get('updated_at', '')}"
    not_mod = _match_etag_304(request, response, tag_seed)
    if not_mod is not None:
        return not_mod
    return payload


_LS_SETTLE_LAST_FETCH_TS = 0.0
_LS_SETTLE_LOCK = threading.Lock()


def _get_next_krx_target_date(kst_now: datetime.datetime) -> tuple[str, bool]:
    """Return (target_trading_date_YYYY_MM_DD, is_open_for_voting). Voting closes 23:30 KST before trading day (skips weekends & KRX holidays)."""
    d = kst_now.date()
    hm = kst_now.hour * 60 + kst_now.minute
    cand = d + datetime.timedelta(days=1)
    if hm >= 23 * 60 + 30:
        cand = cand + datetime.timedelta(days=1)
    while cand.weekday() >= 5 or cand.strftime("%Y-%m-%d") in _KRX_HOLIDAYS_2026_2027:
        cand = cand + datetime.timedelta(days=1)
    return cand.strftime("%Y-%m-%d"), True


def _fetch_kospi_settlement_price_map() -> dict:
    """외부 HTTP(네이버 KOSPI 일별 등락률) 조회 — 성공 시 15분 / 실패 시 60초 쿨다운, 하락 부호 보정 적용."""
    global _LS_SETTLE_LAST_FETCH_TS
    now_ts = time.time()
    with _LS_SETTLE_LOCK:
        if now_ts - _LS_SETTLE_LAST_FETCH_TS < 900.0:
            return {}
        _LS_SETTLE_LAST_FETCH_TS = now_ts - 840.0  # short 60s retry window unless fetch succeeds
    price_map: Dict[str, float] = {}
    try:
        r = _FAST_HTTP_SESSION.get("https://m.stock.naver.com/api/index/KOSPI/price?pageSize=30&page=1", headers={"User-Agent": "Mozilla/5.0"}, timeout=6)
        if r.status_code == 200:
            for row in r.json() or []:
                if not isinstance(row, dict):
                    continue
                dt = str(row.get("localTradedAt") or "").strip()[:10]
                ratio = str(row.get("fluctuationsRatio") or "0").replace(",", "")
                cdir = str((row.get("compareToPreviousPrice") or {}).get("code") or "")
                try:
                    val = float(ratio)
                    if cdir in ("4", "5") and val > 0:
                        val = -val
                    if len(dt) == 10:
                        price_map[dt] = val
                except Exception:
                    pass
    except Exception:
        pass
    if price_map:
        with _LS_SETTLE_LOCK:
            _LS_SETTLE_LAST_FETCH_TS = time.time()
    return price_map


def _get_unsettled_long_short_dates(db: dict) -> list:
    sessions = db.get("sessions") or {}
    kst_now = now_kst()
    kst_today = kst_now.strftime("%Y-%m-%d")
    can_settle_today = (kst_now.hour > 15) or (kst_now.hour == 15 and kst_now.minute >= 40)
    return [
        dt for dt, s in sessions.items()
        if (dt < kst_today or (dt == kst_today and can_settle_today))
        and not s.get("settled")
        and (s.get("longCount", 0) + s.get("shortCount", 0)) > 0
    ]


def _settle_past_long_short_sessions(db: dict, price_map: Optional[dict] = None) -> bool:
    """Auto-settle past sessions against real Naver KOSPI daily close ratio (15:40 KST 마감 후 정산, 장중 조기 정산 방지)."""
    sessions = db.get("sessions") or {}
    unsettled_dates = _get_unsettled_long_short_dates(db)
    if not unsettled_dates:
        return False
    if price_map is None:
        price_map = _fetch_kospi_settlement_price_map()
    if not price_map:
        return False
    changed = False
    cutoff_holiday_ymd = (now_kst().date() - datetime.timedelta(days=7)).strftime("%Y-%m-%d")
    for dt in unsettled_dates:
        sess = sessions[dt]
        if dt in price_map:
            chg = price_map[dt]
            actual = "long" if chg > 0 else ("short" if chg < 0 else "flat")
            lc = int(sess.get("longCount", 0))
            sc = int(sess.get("shortCount", 0))
            majority = "long" if lc > sc else ("short" if sc > lc else "tie")
            sess["actual"] = actual
            sess["kospiChangePct"] = round(chg, 2)
            sess["majority"] = majority
            sess["hit"] = (majority == actual) if (majority in ("long", "short") and actual in ("long", "short")) else None
            sess["settled"] = True
            changed = True
        elif dt in _KRX_HOLIDAYS_2026_2027 or dt <= cutoff_holiday_ymd:
            sess["actual"] = "holiday"
            sess["hit"] = None
            sess["settled"] = True
            changed = True
    return changed


def _save_long_short_db_safe(db: dict) -> bool:
    """공개 dist/data 경로에는 voter 해시와 _ipHashes를 모두 제거한 집계본만 저장 ([v165 P0-2])."""
    ok_any = False
    public_db = {"sessions": {}}
    for dt, sess in (db.get("sessions") or {}).items():
        if isinstance(sess, dict):
            pub_s = dict(sess)
            pub_s.pop("voters", None)
            pub_s.pop("_ipHashes", None)
            public_db["sessions"][dt] = pub_s
    for p in LONG_SHORT_DB_PATHS:
        try:
            is_dist = ("dist" in p.replace("\\", "/").split("/"))
            _write_json_atomic(p, public_db if is_dist else db, indent=2)
            ok_any = True
        except Exception:
            pass
    return ok_any


def _format_long_short_response(db: dict, target_date: str, owner_hash: str) -> dict:
    sessions = db.get("sessions") or {}
    cur = sessions.get(target_date) or {"longCount": 0, "shortCount": 0, "voters": {}}
    lc = int(cur.get("longCount", 0))
    sc = int(cur.get("shortCount", 0))
    tot = lc + sc
    my_vote = (cur.get("voters") or {}).get(owner_hash) if owner_hash else None

    history = []
    hits = 0
    decided = 0
    for dt in sorted(sessions.keys(), reverse=True):
        s = sessions[dt]
        if not s.get("settled"):
            continue
        if s.get("hit") is True:
            hits += 1
            decided += 1
        elif s.get("hit") is False:
            decided += 1
        history.append({
            "date": dt,
            "longCount": int(s.get("longCount", 0)),
            "shortCount": int(s.get("shortCount", 0)),
            "majority": s.get("majority"),
            "actual": s.get("actual"),
            "kospiChangePct": s.get("kospiChangePct"),
            "hit": s.get("hit"),
        })

    return {
        "ok": True,
        "targetDate": target_date,
        "cutoffNote": "매일 23:30 KST 마감 (익일 KOSPI 종가 기준 자동 정산)",
        "longCount": lc,
        "shortCount": sc,
        "totalVotes": tot,
        "longPct": round(lc / tot * 100.0, 1) if tot > 0 else 50.0,
        "shortPct": round(sc / tot * 100.0, 1) if tot > 0 else 50.0,
        "myVote": my_vote,
        "accuracyPct": round(hits / decided * 100.0, 1) if decided > 0 else None,
        "settledCount": decided,
        "history": history[:20],
    }


@app.get("/api/market/long-short")
def get_long_short_status(req: Request):
    """익일 국내 증시(KOSPI) 롱/숏 심리 투표 현황 및 다수의견 누적 적중률 조회 (Zero-PII)"""
    _check_rate_limit("long_short_read", get_client_ip(req), max_req=45, window_sec=60.0)
    kst_now = now_kst()
    target_date, _ = _get_next_krx_target_date(kst_now)
    with _JSON_IO_LOCK:
        db = _load_json_first(LONG_SHORT_DB_PATHS, lambda: {"sessions": {}})
        need_settle = bool(_get_unsettled_long_short_dates(db))
    if need_settle:
        price_map = _fetch_kospi_settlement_price_map()
        if price_map:
            with _JSON_IO_LOCK:
                db = _load_json_first(LONG_SHORT_DB_PATHS, lambda: {"sessions": {}})
                if _settle_past_long_short_sessions(db, price_map):
                    _save_long_short_db_safe(db)
    secret = (req.headers.get("X-Owner-Secret") or "").strip()
    owner_hash = hashlib.sha256(secret.encode("utf-8")).hexdigest()[:24] if secret else ""
    return _format_long_short_response(db, target_date, owner_hash)


def _cast_long_short_vote_sync(body: dict, header_secret: str, client_ip: str) -> dict:
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid JSON")
    side = str(body.get("side") or "").strip().lower()
    if side not in ("long", "short"):
        raise HTTPException(status_code=400, detail="side는 'long' 또는 'short'여야 합니다.")

    secret = (header_secret or str(body.get("ownerSecret") or "")).strip()
    if len(secret) < 8:
        secret = f"ip-fallback-{client_ip}"
    owner_hash = hashlib.sha256(secret.encode("utf-8")).hexdigest()[:24]

    kst_now = now_kst()
    target_date, _ = _get_next_krx_target_date(kst_now)
    with _JSON_IO_LOCK:
        pre_db = _load_json_first(LONG_SHORT_DB_PATHS, lambda: {"sessions": {}})
        need_settle = bool(_get_unsettled_long_short_dates(pre_db))
    price_map = _fetch_kospi_settlement_price_map() if need_settle else None

    with _JSON_IO_LOCK:
        db = _load_json_first(LONG_SHORT_DB_PATHS, lambda: {"sessions": {}})
        settled_changed = _settle_past_long_short_sessions(db, price_map) if price_map else False

        sessions = db.setdefault("sessions", {})
        # [v153 P1-21] Prune old settled sessions beyond latest 45 days so long_short_votes_db stays compact
        if len(sessions) > 45:
            for old_d in sorted(sessions.keys())[:-45]:
                if old_d != target_date:
                    sessions.pop(old_d, None)
        sess = sessions.setdefault(target_date, {"longCount": 0, "shortCount": 0, "voters": {}, "settled": False})
        voters = sess.setdefault("voters", {})
        # [v160 P1-24] Anti-stuffing: cap max unique voter hashes per IP per trading session (3) & total voters (5,000)
        ip_hash = hashlib.sha256(f"ls-ip:{client_ip}".encode("utf-8")).hexdigest()[:16]
        ip_map = sess.setdefault("_ipHashes", {})
        ip_seen = ip_map.get(ip_hash) if isinstance(ip_map.get(ip_hash), list) else []
        prev_vote = voters.get(owner_hash)
        if prev_vote is None:
            if owner_hash not in ip_seen and len(ip_seen) >= 3:
                raise HTTPException(status_code=429, detail="동일 네트워크에서 허용된 일일 투표 기기 수를 초과했습니다.")
            if len(voters) >= 5000:
                raise HTTPException(status_code=429, detail="오늘의 투표 집계 정원에 도달했습니다.")
        if prev_vote != side or settled_changed:
            if prev_vote != side:
                if prev_vote == "long":
                    sess["longCount"] = max(0, int(sess.get("longCount", 0)) - 1)
                elif prev_vote == "short":
                    sess["shortCount"] = max(0, int(sess.get("shortCount", 0)) - 1)
                voters[owner_hash] = side
                if owner_hash not in ip_seen:
                    ip_seen.append(owner_hash)
                    ip_map[ip_hash] = ip_seen[-5:]
                if side == "long":
                    sess["longCount"] = int(sess.get("longCount", 0)) + 1
                else:
                    sess["shortCount"] = int(sess.get("shortCount", 0)) + 1
            if not _save_long_short_db_safe(db):
                raise HTTPException(status_code=500, detail="투표 저장에 실패했습니다.")

        return _format_long_short_response(db, target_date, owner_hash)


@app.post("/api/market/long-short/vote")
async def cast_long_short_vote(req: Request):
    """익일 국내 증시(KOSPI) 롱/숏 1일 1표 익명 투표 (Zero-PII 기기 해시 중복 방지)"""
    client_ip = get_client_ip(req)
    _check_rate_limit("long_short_vote", client_ip, max_req=15, window_sec=60.0)
    body = await _read_json_body_limited(req, 16 * 1024, "Invalid JSON")
    hdr_secret = (req.headers.get("X-Owner-Secret") or "").strip()
    return await asyncio.to_thread(_cast_long_short_vote_sync, body, hdr_secret, client_ip)


# ==============================================================================
# DAJAVATA 실시간 속보 · 공시 와이어 (News & Disclosure Wire) API
# ==============================================================================
NEWS_WIRE_CACHE_PATHS = [
    os.path.join(os.path.dirname(__file__), "data", "news_wire_cache.json"),
    os.path.join(os.path.dirname(__file__), "..", "data", "news_wire_cache.json"),
    os.path.join(os.path.dirname(__file__), "..", "dajavata", "dist", "data", "news_wire_cache.json"),
]
_NEWS_WIRE_MEM: Dict[str, Any] = {"ts": 0.0, "payload": None}
_NEWS_SUMMARY_CACHE: Dict[str, Dict[str, Any]] = {}


_NEWS_WIRE_REFRESH_LOCK = threading.Lock()
_NEWS_WIRE_BG_INFLIGHT = False


def _collect_news_wire_locked() -> Optional[dict]:
    import update_news_wire  # lazy import for fast Render boot
    payload = update_news_wire.collect_news_wire()
    if payload and payload.get("items"):
        # [v138 P1-03] Apply shared 48h 5-channel safeguard (KR/US news, DART, SEC 8-K/Form 4)
        prev_mem = _NEWS_WIRE_MEM.get("payload")
        static_fb = prev_mem if (isinstance(prev_mem, dict) and prev_mem.get("items")) else _load_freshest_json_with_raw(NEWS_WIRE_CACHE_PATHS, "news_wire_cache.json", min_size=100)
        if static_fb:
            payload = update_news_wire.merge_with_channel_safeguard(payload, static_fb)
        _NEWS_WIRE_MEM["ts"] = time.time()
        _NEWS_WIRE_MEM["payload"] = payload
        return payload
    return None


def _trigger_news_wire_bg_refresh():
    global _NEWS_WIRE_BG_INFLIGHT
    if _NEWS_WIRE_BG_INFLIGHT:
        return
    if not _NEWS_WIRE_REFRESH_LOCK.acquire(blocking=False):
        return
    _NEWS_WIRE_BG_INFLIGHT = True
    def _worker():
        global _NEWS_WIRE_BG_INFLIGHT
        try:
            _collect_news_wire_locked()
        except Exception as e:
            print(f"[NewsWire SWR BG] warning: {e}")
        finally:
            _NEWS_WIRE_BG_INFLIGHT = False
            try:
                _NEWS_WIRE_REFRESH_LOCK.release()
            except Exception:
                pass
    try:
        threading.Thread(target=_worker, daemon=True).start()
    except Exception:
        _NEWS_WIRE_BG_INFLIGHT = False
        try:
            _NEWS_WIRE_REFRESH_LOCK.release()
        except Exception:
            pass


@app.get("/api/news/wire")
def get_news_wire(request: Request, response: Response, refresh: bool = False):
    """실시간 국내/미국 속보 + DART/SEC EDGAR 공시 통합 피드 ([v136 U-09 / v138 P1-03 / v150 U-09 ETag] SWR 즉시응답 + warming 플래그)"""
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=90"
    now = time.time()
    ttl = 150.0
    if refresh:
        _check_rate_limit("news_wire_refresh", get_client_ip(request), max_req=4, window_sec=60.0)
    min_ttl = 15.0 if refresh else ttl
    if _NEWS_WIRE_MEM.get("payload") and (now - float(_NEWS_WIRE_MEM.get("ts") or 0)) < min_ttl:
        nw_data = _NEWS_WIRE_MEM["payload"]
        nw_upd = nw_data.get("updatedAt") or nw_data.get("updated_at") or ""
        tag_seed = f"newswire:{nw_upd}:{len(nw_data.get('items') or [])}"
        not_mod = _match_etag_304(request, response, tag_seed)
        if not_mod is not None:
            return not_mod
        return nw_data

    # [v136 U-09 / v138 P1-03] SWR: 비강제 요청 시 기존 메모리/정적 캐시 즉시 반환 + warming=True & no-store
    if not refresh and _NEWS_WIRE_MEM.get("payload") and (now - float(_NEWS_WIRE_MEM.get("ts") or 0)) < 1800.0:
        _trigger_news_wire_bg_refresh()
        response.headers["Cache-Control"] = "no-store"
        return {**_NEWS_WIRE_MEM["payload"], "warming": True}

    if not refresh and not _NEWS_WIRE_MEM.get("payload"):
        # [v165 P3-04] Serve local disk seed immediately on cold boot without blocking on GitHub Raw
        seed = _load_json_first(NEWS_WIRE_CACHE_PATHS, lambda: None)
        if not (isinstance(seed, dict) and seed.get("items")):
            seed = _load_freshest_json_with_raw(NEWS_WIRE_CACHE_PATHS, "news_wire_cache.json", min_size=100)
        if seed and seed.get("items"):
            _NEWS_WIRE_MEM["ts"] = now - ttl
            _NEWS_WIRE_MEM["payload"] = seed
            _trigger_news_wire_bg_refresh()
            response.headers["Cache-Control"] = "no-store"
            return {**seed, "warming": True}

    if not _NEWS_WIRE_REFRESH_LOCK.acquire(blocking=False):
        if not refresh and _NEWS_WIRE_MEM.get("payload"):
            response.headers["Cache-Control"] = "no-store"
            return {**_NEWS_WIRE_MEM["payload"], "warming": True}
        _NEWS_WIRE_REFRESH_LOCK.acquire()

    try:
        now = time.time()
        if _NEWS_WIRE_MEM.get("payload") and (now - float(_NEWS_WIRE_MEM.get("ts") or 0)) < (15.0 if refresh else ttl):
            return _NEWS_WIRE_MEM["payload"]
        res = _collect_news_wire_locked()
        if res:
            return res
    except Exception as e:
        print(f"[NewsWire API] live collect fallback: {e}")
    finally:
        _NEWS_WIRE_REFRESH_LOCK.release()

    cached = _load_json_first(NEWS_WIRE_CACHE_PATHS, lambda: {"updatedAt": "", "counts": {}, "items": []})
    if cached and cached.get("items"):
        _NEWS_WIRE_MEM["ts"] = now - 60.0
        _NEWS_WIRE_MEM["payload"] = cached
    return cached


def _build_extractive_summary(title: str, title_orig: str, summary: str, source: str, market: str, kind: str) -> Dict[str, Any]:
    """API 키 미설정/한도 초과 시에도 즉시 동작하는 중립적 핵심 요약 폴백"""
    kind_desc = {
        "dart": "금융감독원 DART 전자공시 및 국내 공시 채널을 통해 접수된 공식 공시 항목입니다.",
        "sec_8k": "미국 SEC EDGAR Form 8-K 수시 주요공시(실적·계약·경영변동 등 중대 이벤트)입니다.",
        "sec_form4": "미국 SEC EDGAR Form 4 내부자(임원·이사·주요주주) 지분 변동 신고 내역입니다.",
        "news": f"{'미국·글로벌' if market == 'US' else '국내'} 주요 금융 매체({source or '속보'})의 실시간 보도입니다.",
    }.get(kind, "실시간 금융 시장 속보입니다.")

    bullets = [f"핵심 이슈: {title}"]
    if summary and summary.strip() and summary.strip() != title.strip():
        clean_s = re.sub(r"\s+", " ", summary).strip()
        bullets.append(f"세부 내용: {clean_s[:150]}{'…' if len(clean_s) > 150 else ''}")
    elif title_orig and title_orig.strip():
        bullets.append(f"원문 헤드라인: {title_orig[:140]}")
    else:
        bullets.append(f"출처 및 분류: {kind_desc}")

    bullets.append("확인 포인트: 상단 원문 링크에서 전체 본문·수치 및 공시 첨부 서류를 직접 교차 확인하시기 바랍니다.")

    impact = (
        "공시·속보 발표 직후 단기 변동성이 확대될 수 있으므로, 차트 수급·거래량 및 관련 섹터 동향을 함께 점검하는 것이 좋습니다."
        if kind in ("dart", "sec_8k", "sec_form4")
        else "시장 심리 및 관련 업종 수급에 참고되는 속보이며, 투자 판단은 본인의 리스크 관리 기준에 따라 결정하시기 바랍니다."
    )
    return {
        "ok": True,
        "mode": "extractive",
        "bullets": bullets[:3],
        "impact": impact,
        "disclaimer": "정보 제공 목적의 자동 요약이며 특정 종목의 매수·매도 권유가 아닙니다.",
    }


def _summarize_news_item_sync(body: dict) -> dict:
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid JSON")
    title = str(body.get("title") or "").strip()[:300]
    title_orig = str(body.get("titleOrig") or "").strip()[:300]
    summary = str(body.get("summary") or "").strip()[:600]
    source = str(body.get("source") or "").strip()[:80]
    market = str(body.get("market") or "KR").strip().upper()
    kind = str(body.get("kind") or "news").strip().lower()
    item_id = str(body.get("id") or "").strip()[:100]

    if not title:
        raise HTTPException(status_code=400, detail="요약할 기사 제목이 필요합니다.")

    # [v225 P1-15a / v230 P1-13] Resolve verified server news item FIRST so untrusted bodies can NEVER poison cache or spend LLM tokens
    verified_item = None
    try:
        _nw_obj = None
        with _MEM_CACHE_LOCK:
            _mem_nw = _NEWS_WIRE_MEM.get("payload")
        if isinstance(_mem_nw, dict) and _mem_nw.get("items"):
            _nw_obj = _mem_nw
        else:
            try:
                _nw_obj = _load_freshest_json_with_raw(NEWS_WIRE_CACHE_PATHS, "news_wire_cache.json", min_size=100)
            except Exception:
                _nw_obj = None
            if not (isinstance(_nw_obj, dict) and _nw_obj.get("items")):
                for _nwp in NEWS_WIRE_CACHE_PATHS:
                    if os.path.exists(_nwp):
                        with open(_nwp, "r", encoding="utf-8") as _nf:
                            _nw_obj = json.load(_nf)
                        break
        _nw_items = _nw_obj.get("items") if isinstance(_nw_obj, dict) else []
        if isinstance(_nw_items, list):
            for _cand in _nw_items:
                if not isinstance(_cand, dict):
                    continue
                _cid = str(_cand.get("id") or "").strip()
                _ctitle = str(_cand.get("title") or "").strip()
                if (item_id and _cid == item_id) or (title and _ctitle == title):
                    verified_item = _cand
                    break
    except Exception:
        verified_item = None

    if verified_item is None:
        return _build_extractive_summary(title, title_orig, summary, source, market, kind)

    v_id = str(verified_item.get("id") or "").strip()[:100]
    v_title = str(verified_item.get("title") or title).strip()[:300]
    v_title_orig = str(verified_item.get("titleOrig") or "").strip()[:300]
    v_summary = str(verified_item.get("summary") or "").strip()[:600]
    v_source = str(verified_item.get("source") or source).strip()[:80]
    v_market = str(verified_item.get("market") or market).strip().upper()
    v_kind = str(verified_item.get("kind") or kind).strip().lower()

    cache_key = hashlib.sha256(f"{v_id}|{v_title}|{v_source}".encode("utf-8")).hexdigest()[:24]
    now_sum_ts = time.time()
    with _MEM_CACHE_LOCK:
        cached_entry = _NEWS_SUMMARY_CACHE.get(cache_key)
    if isinstance(cached_entry, dict) and isinstance(cached_entry.get("data"), dict) and (now_sum_ts - float(cached_entry.get("ts") or 0) < 21600.0):
        return cached_entry["data"]

    with _get_chart_key_lock(f"nsum:{cache_key}"):
        now_sum_ts = time.time()
        with _MEM_CACHE_LOCK:
            cached_entry = _NEWS_SUMMARY_CACHE.get(cache_key)
        if isinstance(cached_entry, dict) and isinstance(cached_entry.get("data"), dict) and (now_sum_ts - float(cached_entry.get("ts") or 0) < 21600.0):
            return cached_entry["data"]
        return _generate_news_summary_locked(cache_key, now_sum_ts, v_title, v_title_orig, v_summary, v_source, v_market, v_kind)


def _generate_news_summary_locked(cache_key: str, now_sum_ts: float, v_title: str, v_title_orig: str, v_summary: str, v_source: str, v_market: str, v_kind: str) -> dict:
    gemini_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    result = None

    if gemini_key:
        prompt = (
            "당신은 객관적이고 중립적인 금융 시장 리서치 요약기입니다. "
            "아래 뉴스/공시 메타데이터를 바탕으로 투자 권유(매수/매도 지시) 없이 사실 중심으로 한국어 3줄 요약을 JSON으로 작성하세요.\n"
            f"- 시장/구분: {v_market} / {v_kind}\n"
            f"- 출처: {v_source}\n"
            f"- 제목: {v_title}\n"
            + (f"- 영문 원제: {v_title_orig}\n" if v_title_orig else "")
            + (f"- 본문 발췌: {v_summary}\n" if v_summary else "")
            + '\n반드시 아래 JSON 스키마만 출력하세요:\n'
            '{"bullets": ["핵심 사실 1 (45자 내외)", "핵심 사실 2 (45자 내외)", "체크 포인트 3 (45자 내외)"], "impact": "관련 업종/시장 관점의 중립적 참고 코멘트 1문장"}'
        )
        for model_name in ("gemini-2.5-flash", "gemini-2.5-flash-lite"):
            try:
                api_url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
                resp = _FAST_HTTP_SESSION.post(
                    api_url,
                    headers={"x-goog-api-key": gemini_key},
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "temperature": 0.2,
                            "maxOutputTokens": 420,
                            "responseMimeType": "application/json",
                        },
                    },
                    timeout=11,
                )
                if not resp.ok:
                    continue
                j = resp.json()
                txt = (
                    ((j.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [{}]
                )[0].get("text", "")
                if not txt:
                    continue
                txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt.strip())
                parsed = json.loads(txt)
                bullets = [str(b).strip() for b in (parsed.get("bullets") or []) if str(b).strip()][:3]
                impact = str(parsed.get("impact") or "").strip()
                if len(bullets) >= 2:
                    result = {
                        "ok": True,
                        "mode": "ai",
                        "bullets": bullets,
                        "impact": impact or "시장 수급 및 관련 섹터 동향을 함께 참고하시기 바랍니다.",
                        "disclaimer": "AI 자동 요약(정보 제공 목적)이며 특정 종목의 매수·매도 권유가 아닙니다.",
                    }
                    break
            except Exception:
                continue

    if result is None:
        result = _build_extractive_summary(v_title, v_title_orig, v_summary, v_source, v_market, v_kind)

    # [v232 P2-16a] Do not lock extractive fallback for 6h when Gemini key is configured — retry after 60s
    store_ts = now_sum_ts if (result.get("mode") == "ai" or not gemini_key) else (now_sum_ts - 21540.0)
    with _MEM_CACHE_LOCK:
        _NEWS_SUMMARY_CACHE[cache_key] = {"ts": store_ts, "data": result}
    _prune_ttl_cache(_NEWS_SUMMARY_CACHE, max_size=400, ttl_sec=21600)
    return result


@app.post("/api/news/summarize")
async def summarize_news_item(req: Request):
    """온디맨드 AI 3줄 요약 (URL/제목 해시 기반 서버 캐싱으로 중복 토큰 소모 0원, 스레드 오프로딩)"""
    _check_rate_limit("news_summarize", get_client_ip(req), max_req=12, window_sec=60.0)
    body = await _read_json_body_limited(req, 32 * 1024, "Invalid JSON")
    return await asyncio.to_thread(_summarize_news_item_sync, body)


_CRYPTO_DESK_CACHE: dict = {"ts": 0.0, "data": None}
_CRYPTO_DESK_LOCK = threading.Lock()
_CRYPTO_DESK_REFRESH_LOCK = threading.Lock()
_BITGET_INTERVAL_CACHE: dict = {"ts": 0.0, "map": {}}


def _load_crypto_desk_disk_fallback():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    for cand in (
        os.path.join(base_dir, "data", "crypto_desk_cache.json"),
        os.path.join("data", "crypto_desk_cache.json"),
    ):
        try:
            if os.path.isfile(cand):
                with open(cand, "r", encoding="utf-8") as _fp:
                    d = json.load(_fp)
                if isinstance(d, dict) and (d.get("kimp_rows") or d.get("funding_rows")):
                    return d
        except Exception:
            pass
    return None


def _get_bitget_fund_intervals(get_json_fn) -> dict:
    now_t = time.time()
    with _CRYPTO_DESK_LOCK:
        if _BITGET_INTERVAL_CACHE["map"] and (now_t - _BITGET_INTERVAL_CACHE["ts"] < 3600.0):
            return dict(_BITGET_INTERVAL_CACHE["map"])
    raw = get_json_fn("https://api.bitget.com/api/v2/mix/market/contracts?productType=USDT-FUTURES", 8.0) or {}
    cmap = {}
    for c in (raw.get("data") if isinstance(raw, dict) else []) or []:
        if not isinstance(c, dict):
            continue
        sym_raw = str(c.get("symbol") or "").upper()
        if not sym_raw.endswith("USDT"):
            continue
        try:
            iv = float(c.get("fundInterval") or 8)
            if 1.0 <= iv <= 24.0:
                cmap[sym_raw[:-4]] = iv
        except Exception:
            pass
    if cmap:
        with _CRYPTO_DESK_LOCK:
            _BITGET_INTERVAL_CACHE["ts"] = now_t
            _BITGET_INTERVAL_CACHE["map"] = cmap
        return cmap
    with _CRYPTO_DESK_LOCK:
        return dict(_BITGET_INTERVAL_CACHE["map"])


def _fetch_crypto_desk_live_sync() -> dict:
    """
    [v174 CS-11] 실시간 크립토 차익 데스크 (업비트 USDT 기준 김프 · 멀티 거래소 8h 정규화 펀딩비 차익 · 원화 마켓 경보 레이더)
    - 100% 공개 거래소 REST API 병렬 조회 (Render US IP 451 회피: Upbit/Bithumb/OKX/Gate/Bybit/Bitget)
    - [v174 P0-01/P1-03] Bitget fundInterval 8h 정규화 + Single-Flight 락 + 빈 응답 캐시 오염 차단 + 디스크 폴백
    """
    now_ts = time.time()
    with _CRYPTO_DESK_LOCK:
        if _CRYPTO_DESK_CACHE["data"] is not None and (now_ts - _CRYPTO_DESK_CACHE["ts"] < 15.0):
            return _CRYPTO_DESK_CACHE["data"]

    with _CRYPTO_DESK_REFRESH_LOCK:
        now_ts = time.time()
        with _CRYPTO_DESK_LOCK:
            if _CRYPTO_DESK_CACHE["data"] is not None and (now_ts - _CRYPTO_DESK_CACHE["ts"] < 15.0):
                return _CRYPTO_DESK_CACHE["data"]
            prev_warm = _CRYPTO_DESK_CACHE["data"]

        return _fetch_crypto_desk_live_core(prev_warm)


def _fetch_crypto_desk_live_core(prev_warm=None) -> dict:
    from concurrent.futures import ThreadPoolExecutor

    hdrs = {"User-Agent": "Mozilla/5.0"}

    def _get_json(url: str, timeout: float = 8.0):
        try:
            r = _FAST_HTTP_SESSION.get(url, headers=hdrs, timeout=timeout)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return None

    def _get_bybit_or_bytick():
        d = _get_json("https://api.bybit.com/v5/market/tickers?category=linear")
        if isinstance(d, dict) and ((d.get("result") or {}).get("list")):
            return d
        return _get_json("https://api.bytick.com/v5/market/tickers?category=linear") or {}

    def _get_hyperliquid_meta():
        try:
            r = _FAST_HTTP_SESSION.post(
                "https://api.hyperliquid.xyz/info",
                json={"type": "metaAndAssetCtxs"},
                headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/json"},
                timeout=8,
            )
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return None

    with ThreadPoolExecutor(max_workers=4 if os.getenv("RENDER") else 8) as pool:
        f_up_mkt = pool.submit(_get_json, "https://api.upbit.com/v1/market/all?isDetails=true")
        f_bithumb = pool.submit(_get_json, "https://api.bithumb.com/public/ticker/ALL_KRW")
        f_okx_spot = pool.submit(_get_json, "https://www.okx.com/api/v5/market/tickers?instType=SPOT")
        f_gate_fut = pool.submit(_get_json, "https://api.gateio.ws/api/v4/futures/usdt/contracts")
        f_bybit_fut = pool.submit(_get_bybit_or_bytick)
        f_bitget_fut = pool.submit(_get_json, "https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES")
        f_bitget_iv = pool.submit(_get_bitget_fund_intervals, _get_json)
        f_hl_fut = pool.submit(_get_hyperliquid_meta)

        up_mkts_raw = f_up_mkt.result() or []
        bithumb_raw = f_bithumb.result() or {}
        okx_spot_raw = f_okx_spot.result() or {}
        gate_fut_raw = f_gate_fut.result() or []
        bybit_fut_raw = f_bybit_fut.result() or {}
        bitget_fut_raw = f_bitget_fut.result() or {}
        bitget_iv_map = f_bitget_iv.result() or {}
        hl_fut_raw = f_hl_fut.result()

    # 1. Upbit KRW market metadata + caution flags
    CAUTION_LABELS = {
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
        caut_list = [CAUTION_LABELS[k] for k, v in caut_obj.items() if v and k in CAUTION_LABELS]
        if warn_flag:
            caut_list.insert(0, "투자유의")
        krw_meta[sym] = {
            "market": code,
            "name_ko": str(m.get("korean_name") or sym),
            "warning": warn_flag,
            "cautions": caut_list,
        }
        krw_codes.append(code)

    # Fetch Upbit KRW tickers in <=100 chunks
    up_tickers = {}
    if krw_codes:
        chunks = [krw_codes[i:i + 95] for i in range(0, len(krw_codes), 95)]
        with ThreadPoolExecutor(max_workers=3) as pool:
            futs = [pool.submit(_get_json, "https://api.upbit.com/v1/ticker?markets=" + ",".join(ch)) for ch in chunks]
            for ft in futs:
                arr = ft.result() or []
                for tk in arr:
                    if not isinstance(tk, dict):
                        continue
                    mc = str(tk.get("market") or "")
                    if mc.startswith("KRW-"):
                        up_tickers[mc.split("-", 1)[1].upper()] = tk

    # [v178 B-13/B-14] Unify warm/disk fallback early & never use a hardcoded static fallback for usdt_krw
    base_fb = prev_warm if isinstance(prev_warm, dict) else _load_crypto_desk_disk_fallback()
    usdt_tk = up_tickers.get("USDT") or {}
    usdt_krw = float(usdt_tk.get("trade_price") or 0)
    usdt_krw_fallback_used = False
    if usdt_krw <= 0:
        try:
            u_retry = _get_json("https://api.upbit.com/v1/ticker?markets=KRW-USDT", timeout=5)
            if isinstance(u_retry, list) and u_retry and isinstance(u_retry[0], dict):
                usdt_krw = float(u_retry[0].get("trade_price") or 0)
        except Exception:
            pass
    if usdt_krw <= 0 and isinstance(base_fb, dict) and float(base_fb.get("usdt_krw") or 0) > 0:
        usdt_krw = float(base_fb["usdt_krw"])
        usdt_krw_fallback_used = True

    # Bithumb KRW prices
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

    # Global USDT Spot prices (OKX primary, fallback Bybit/Gate mark)
    global_usdt = {}
    okx_spot_syms = set()
    for row in (okx_spot_raw.get("data") if isinstance(okx_spot_raw, dict) else []) or []:
        if not isinstance(row, dict):
            continue
        inst = str(row.get("instId") or "")
        if inst.endswith("-USDT"):
            sym = inst[:-5].upper()
            try:
                p = float(row.get("last") or 0)
                if p > 0:
                    global_usdt[sym] = p
                    okx_spot_syms.add(sym)
            except Exception:
                pass

    # 2. Multi-exchange Funding Rates normalized to 8h
    funding_by_sym: dict = {}

    def _norm_perp_sym(raw_sym: str, mark_px: float = 0.0, is_hl: bool = False):
        """[v215 B6] Hyperliquid k*(kPEPE/kSHIB/kBONK) 및 Bybit/Gate/Bitget 1000* 밈코인 계약 정규화 (1단위 가격 보정 포함)"""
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

    # Bybit linear
    bybit_list = ((bybit_fut_raw.get("result") or {}).get("list") if isinstance(bybit_fut_raw, dict) else []) or []
    for it in bybit_list:
        if not isinstance(it, dict):
            continue
        sym_raw = str(it.get("symbol") or "")
        if not sym_raw.endswith("USDT"):
            continue
        try:
            _fr_raw = it.get("fundingRate")
            if _fr_raw is None:
                continue
            fr = float(_fr_raw)
            iv_h = float(it.get("fundingIntervalHour") or 8)
            norm_8h = fr * 100.0 * (8.0 / max(1.0, iv_h))
            mp = float(it.get("markPrice") or it.get("lastPrice") or 0)
            sym, mp_unit = _norm_perp_sym(sym_raw[:-4], mp, is_hl=False)
            _put_funding(sym, "Bybit", norm_8h, mp_unit)
        except Exception:
            pass

    # Gate.io USDT perps
    if isinstance(gate_fut_raw, list):
        for it in gate_fut_raw:
            if not isinstance(it, dict):
                continue
            nm = str(it.get("name") or "")
            if not nm.endswith("_USDT"):
                continue
            try:
                _fr_raw = it.get("funding_rate")
                if _fr_raw is None:
                    continue
                fr = float(_fr_raw)
                iv_s = float(it.get("funding_interval") or 28800)
                norm_8h = fr * 100.0 * (28800.0 / max(3600.0, iv_s))
                mp = float(it.get("mark_price") or it.get("last_price") or 0)
                sym, mp_unit = _norm_perp_sym(nm[:-5], mp, is_hl=False)
                _put_funding(sym, "Gate", norm_8h, mp_unit)
            except Exception:
                pass

    # Bitget USDT futures (normalized to 8h using Bitget /contracts fundInterval)
    bg_list = (bitget_fut_raw.get("data") if isinstance(bitget_fut_raw, dict) else []) or []
    for it in bg_list:
        if not isinstance(it, dict):
            continue
        sym_raw = str(it.get("symbol") or "")
        if not sym_raw.endswith("USDT"):
            continue
        sym_orig = sym_raw[:-4].upper()
        try:
            _fr_raw = it.get("fundingRate")
            if _fr_raw is None:
                continue
            fr = float(_fr_raw)
            iv_h = float(bitget_iv_map.get(sym_orig, 8.0) or 8.0)
            norm_8h = fr * 100.0 * (8.0 / max(1.0, iv_h))
            mp = float(it.get("markPrice") or it.get("lastPr") or 0)
            sym, mp_unit = _norm_perp_sym(sym_orig, mp, is_hl=False)
            _put_funding(sym, "Bitget", norm_8h, mp_unit)
        except Exception:
            pass

    # Hyperliquid USDT-equiv perps (US-IP safe, 1h funding normalized x8 -> 8h)
    hl_syms = set()
    if isinstance(hl_fut_raw, list) and len(hl_fut_raw) >= 2 and isinstance(hl_fut_raw[0], dict) and isinstance(hl_fut_raw[1], list):
        hl_uni = hl_fut_raw[0].get("universe") or []
        hl_ctxs = hl_fut_raw[1]
        for u_item, ctx in zip(hl_uni, hl_ctxs):
            if not isinstance(u_item, dict) or not isinstance(ctx, dict):
                continue
            raw_hl_name = str(u_item.get("name") or "")
            if not raw_hl_name:
                continue
            try:
                _hl_fr = ctx.get("funding")
                if _hl_fr is None:
                    continue
                fr_1h = float(_hl_fr)
                mp = float(ctx.get("markPx") or ctx.get("midPx") or 0)
                sym, mp_unit = _norm_perp_sym(raw_hl_name, mp, is_hl=True)
                if sym:
                    _put_funding(sym, "Hyperliquid", fr_1h * 100.0 * 8.0, mp_unit)
                    hl_syms.add(sym)
            except Exception:
                pass

    # 3. Build Kimp Rows & KRW Alerts
    kimp_rows: List[Dict[str, Any]] = []
    caution_rows: List[Dict[str, Any]] = []
    krw_all_rows: List[Dict[str, Any]] = []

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
            fair_krw = g_px * usdt_krw
            raw_kimp = (up_px / fair_krw - 1.0) * 100.0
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

    # 4. Build Funding Arbitrage Rows ([v180 D-02] preserve in_krw on Upbit fallback + filter tokenized equity perps)
    krw_sym_set = set(up_tickers.keys())
    if not krw_sym_set and isinstance(base_fb, dict):
        for r_fb in (base_fb.get("kimp_rows") or []):
            if isinstance(r_fb, dict) and r_fb.get("symbol"):
                krw_sym_set.add(str(r_fb["symbol"]).upper())
        for r_fb in (base_fb.get("funding_rows") or []):
            if isinstance(r_fb, dict) and r_fb.get("in_krw") and r_fb.get("symbol"):
                krw_sym_set.add(str(r_fb["symbol"]).upper())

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
        # Exclude unverified non-crypto/stale contracts that have a 0.0% placeholder on one venue
        is_known_crypto = (sym in krw_sym_set) or (sym in okx_spot_syms) or (sym in bithumb_map) or (sym in hl_syms)
        if not is_known_crypto and any(abs(v) == 0.0 for v in ex_map.values()):
            continue
        sorted_ex = sorted(ex_map.items(), key=lambda kv: kv[1])
        long_ex, low_r = sorted_ex[0]
        short_ex, high_r = sorted_ex[-1]
        spread_8h = round(high_r - low_r, 4)
        spread_apr = round(spread_8h * 3.0 * 365.0, 1)
        funding_rows.append({
            "symbol": sym,
            "bybit_8h": ex_map.get("Bybit"),
            "hl_8h": ex_map.get("Hyperliquid"),
            "gate_8h": ex_map.get("Gate"),
            "bitget_8h": ex_map.get("Bitget"),
            "spread_8h_pct": spread_8h,
            "spread_apr_pct": spread_apr,
            "short_ex": short_ex,
            "long_ex": long_ex,
            "in_krw": sym in krw_sym_set,
        })
    funding_rows.sort(key=lambda x: x["spread_8h_pct"], reverse=True)
    funding_top = funding_rows[:60]

    now_kst_str = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d %H:%M:%S KST")
    # [v178 B-13] Total outage fallback always flags section_stale=True & preserves chg_basis/section_updated
    if not kimp_top and not funding_top:
        if isinstance(base_fb, dict):
            fb_copy = dict(base_fb)
            fb_upd = str(fb_copy.get("updated_at") or now_kst_str)
            fb_sec = fb_copy.get("section_updated") if isinstance(fb_copy.get("section_updated"), dict) else {}
            fb_copy["chg_basis"] = fb_copy.get("chg_basis") or "utc_day_prev_close"
            fb_copy["section_updated"] = {
                "kimp": fb_sec.get("kimp") or fb_upd,
                "funding": fb_sec.get("funding") or fb_upd,
            }
            fb_copy["section_stale"] = {"kimp": True, "funding": True}
            return fb_copy

    # [v176 D-16 / v178 B-13] Section-independent warm/disk fallback & explicit per-section freshness timestamps
    prev_sec_upd = (base_fb.get("section_updated") if isinstance(base_fb, dict) and isinstance(base_fb.get("section_updated"), dict) else {})
    prev_upd = (base_fb.get("updated_at") if isinstance(base_fb, dict) else "") or ""
    kimp_stale = bool(usdt_krw_fallback_used)
    funding_stale = False
    kimp_updated_at = now_kst_str
    funding_updated_at = now_kst_str

    if not kimp_top and isinstance(base_fb, dict) and base_fb.get("kimp_rows"):
        kimp_top = base_fb["kimp_rows"]
        caution_rows = ((base_fb.get("krw_alerts") or {}).get("cautions")) or caution_rows
        top_gainers = ((base_fb.get("krw_alerts") or {}).get("top_gainers")) or top_gainers
        top_volume = ((base_fb.get("krw_alerts") or {}).get("top_volume")) or top_volume
        if base_fb.get("usdt_krw"):
            usdt_krw = float(base_fb["usdt_krw"])
        kimp_stale = True
        kimp_updated_at = prev_sec_upd.get("kimp") or prev_upd or now_kst_str

    if not funding_top and isinstance(base_fb, dict) and base_fb.get("funding_rows"):
        funding_top = base_fb["funding_rows"]
        funding_stale = True
        funding_updated_at = prev_sec_upd.get("funding") or prev_upd or now_kst_str

    def _find_kimp(s):
        for r in kimp_top:
            if r["symbol"] == s:
                return r["kimp_pct"]
        return None

    top20_k: List[float] = [float(r["kimp_pct"]) for r in kimp_top[:20] if r["kimp_pct"] is not None]
    avg_kimp = round(sum(top20_k) / len(top20_k), 2) if top20_k else None

    result = {
        "updated_at": now_kst_str,
        "chg_basis": "utc_day_prev_close",
        "section_updated": {
            "kimp": kimp_updated_at,
            "funding": funding_updated_at,
        },
        "section_stale": {
            "kimp": kimp_stale,
            "funding": funding_stale,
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
    if kimp_top or funding_top:
        # [v241 V29] Pre-encode UTF-8 bytes & weak ETag once on commit (eliminates repeat json.dumps+md5 on 15s cache hits)
        _cd_enc = _encode_cached_json_payload(result)
        with _CRYPTO_DESK_LOCK:
            _CRYPTO_DESK_CACHE["data"] = result
            _CRYPTO_DESK_CACHE["encoded"] = _cd_enc
            _CRYPTO_DESK_CACHE["ts"] = time.time()
    return result


@app.get("/api/crypto/desk")
async def get_crypto_desk(request: Request):
    """[v175 U-10 / v241 V29] 실시간 크립토 김프(업비트 USDT 기준) · 3거래소 펀딩비 차익 · 원화 마켓 경보 (사전직렬화 ETag/304 지원)"""
    _check_rate_limit("crypto_desk", get_client_ip(request), max_req=40, window_sec=60.0)
    data = await asyncio.to_thread(_fetch_crypto_desk_live_sync)
    st_flags = data.get("section_stale") if isinstance(data, dict) else {}
    any_stale = bool(isinstance(st_flags, dict) and (st_flags.get("kimp") or st_flags.get("funding")))
    cc_val = "no-store" if any_stale else "public, max-age=10, stale-while-revalidate=20"
    with _CRYPTO_DESK_LOCK:
        _cd_enc = _CRYPTO_DESK_CACHE.get("encoded") if (_CRYPTO_DESK_CACHE.get("data") is data) else None
    if not isinstance(_cd_enc, dict) or not _cd_enc.get("bytes"):
        _cd_enc = _encode_cached_json_payload(data)
    if any_stale:
        return Response(
            content=_cd_enc["bytes"],
            media_type="application/json; charset=utf-8",
            headers={"ETag": _cd_enc["etag"], "Cache-Control": cc_val},
        )
    return _serve_preencoded_json(request, _cd_enc["bytes"], _cd_enc["etag"], cache_control=cc_val)


@app.on_event("shutdown")
def _flush_analytics_on_shutdown():
    """[v136 P2-09] Render 슬립/재배포 직전 메모리 버퍼 방문통계를 안전하게 디스크로 플러시"""
    global _ANALYTICS_MEM_CACHE, _ANALYTICS_LAST_FLUSH_TS
    try:
        with _ANALYTICS_LOCK:
            if _ANALYTICS_MEM_CACHE is not None:
                _save_json_all(ANALYTICS_DB_PATHS, _ANALYTICS_MEM_CACHE)
                _ANALYTICS_LAST_FLUSH_TS = time.time()
    except Exception:
        pass




