"""Safe multi-directory publisher, static SEO page generator, and GitHub pusher
for DAJAVATA Learning (학습자료) & Insights (이것저것) articles.

Zero-Regression guarantees:
- Never modifies existing SPA source files (index.html, app.js, style.css, etc.).
- Preserves existing posts arrays (len(new) >= len(old) on publish).
- Syncs JSON atomically across all 3 local dirs + all 3 deploy clone dirs.
- Copies WebP images to all 4 post_images dirs (no base64).
- Generates clean extensionless Pretty-URL static SEO pages + sitemap.xml + llms.txt.
- Uses posting_bot/git_utils.py + GITHUB_TOKEN (never printed) and stages ONLY touched files.
"""

from __future__ import annotations

import base64
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import urllib.request
import xml.etree.ElementTree as ET

import certifi
from PIL import Image

_THIS_STUDIO_DIR = str(Path(__file__).resolve().parent)
if _THIS_STUDIO_DIR not in sys.path:
    sys.path.insert(0, _THIS_STUDIO_DIR)
from parser import validate_post

KST = timezone(timedelta(hours=9))
STUDIO_DIR = Path(__file__).resolve().parent
LOCAL_ROOT = STUDIO_DIR.parent
DEPLOY_REPO = Path(r"C:\Users\SEC\Documents\GitHub\dajavata-backend")
UPLOADS_DIR = STUDIO_DIR / "uploads"
BACKUPS_DIR = STUDIO_DIR / "backups"
INDEXNOW_KEY = "dajavata9f3c7e2b4a81650d9c4e7f2a1b8c6d5e"

sys.path.insert(0, str(LOCAL_ROOT / "posting_bot"))
import git_utils  # noqa: E402

CATEGORY_META = {
    "learning": {
        "db_name": "learning_db.json",
        "static_dir": "learning",
        "badge": "학습 자료",
        "section_title": "학습 자료",
        "spa_view": "learning-detail",
        "id_prefix": "learn",
        "nav_key": "learning",
        "disclaimer": (
            "본 학습 자료는 투자 이론, 차트 구조 및 금융 데이터 해석 원리를 이해하기 위한 교육 콘텐츠이며, "
            "특정 금융상품의 매수·매도를 권유하거나 투자 수익을 보장하지 않습니다. 모든 투자 판단의 책임은 본인에게 있습니다."
        ),
    },
    "insights": {
        "db_name": "insights_db.json",
        "static_dir": "insights",
        "badge": "이것저것 · 인사이트",
        "section_title": "이것저것",
        "spa_view": "insight",
        "id_prefix": "ins",
        "nav_key": "insights",
        "disclaimer_title": "투자 유의사항 및 면책 고지:",
        "disclaimer": (
            "본 칼럼 및 인사이트는 정보 제공과 시장 연구 목적으로 작성되었으며, "
            "특정 종목이나 자산의 매수·매도를 추천하거나 수익을 보장하지 않습니다. 모든 투자 결정의 법적 책임은 투자자 본인에게 있습니다."
        ),
        "index_desc": "DAJAVATA 이것저것 아카이브 — 시장 인사이트 및 투자 연구 칼럼 모음",
    },
    "books": {
        "db_name": "books_db.json",
        "static_dir": "books",
        "badge": "투자 서재 · BOOK",
        "section_title": "투자 서재 · 북리뷰",
        "spa_view": "books-detail",
        "id_prefix": "book",
        "nav_key": "books",
        "disclaimer_title": "투자 서재 · 북리뷰 안내 및 면책 고지:",
        "disclaimer": (
            "본 서평은 도서 학습 기록 및 투자 사고력 확장을 위한 개인 리뷰이며, "
            "특정 종목·부동산·금융상품의 매수·매도 권유나 수익 보장이 아닙니다. 모든 투자 판단의 책임은 본인에게 있습니다."
        ),
        "index_desc": "DAJAVATA 투자 아카이브(투자 서재 · 북리뷰) — 주식·경제·거시·부동산·투자심리 필독서 실전 서평, 별점, 한 줄 통찰 모음",
    },
    "math": {
        "db_name": "books_db.json",
        "static_dir": "books",
        "badge": "투자 서재 · BOOK",
        "section_title": "투자 서재 · 북리뷰",
        "spa_view": "books-detail",
        "id_prefix": "book",
        "nav_key": "books",
        "disclaimer_title": "투자 서재 · 북리뷰 안내 및 면책 고지:",
        "disclaimer": (
            "본 서평은 도서 학습 기록 및 투자 사고력 확장을 위한 개인 리뷰이며, "
            "특정 종목·부동산·금융상품의 매수·매도 권유나 수익 보장이 아닙니다. 모든 투자 판단의 책임은 본인에게 있습니다."
        ),
        "index_desc": "DAJAVATA 투자 아카이브(투자 서재 · 북리뷰) — 주식·경제·거시·부동산·투자심리 필독서 실전 서평, 별점, 한 줄 통찰 모음",
    },
}

_ADSENSE_HEAD = (
    '<meta name="google-adsense-account" content="ca-pub-1550353566137169">\n'
    '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1550353566137169" crossorigin="anonymous"></script>\n'
)

_LEARNING_3D_EMBEDS = {
    "learn_20261213_investor_accum": (
        '<div class="dajavata-anatomy-embed-wrap" style="margin: 0 0 24px 0;">\n'
        '  <iframe\n'
        '    class="dajavata-anatomy-frame"\n'
        '    data-anatomy-id="learn_20261213_investor_accum"\n'
        '    src="/learning/embed_investor_accum?v=2"\n'
        '    title="외국인·기관 매집 가격대 인터랙티브 3D 도해"\n'
        '    scrolling="no"\n'
        '    style="width:100%; height:720px; border:1px solid rgba(148,163,184,0.18); border-radius:12px; display:block; background:#101521; overflow:hidden;"\n'
        '  ></iframe>\n'
        '</div>\n'
    ),
    "learn_20261210_ict_smc": (
        '<div class="dajavata-anatomy-embed-wrap" style="margin: 0 0 24px 0;">\n'
        '  <iframe\n'
        '    class="dajavata-anatomy-frame"\n'
        '    data-anatomy-id="learn_20261210_ict_smc"\n'
        '    src="/learning/embed_ict_smc?v=2"\n'
        '    title="ICT·SMC 스마트머니 인터랙티브 3D 도해"\n'
        '    scrolling="no"\n'
        '    style="width:100%; height:720px; border:1px solid rgba(148,163,184,0.18); border-radius:12px; display:block; background:#101521; overflow:hidden;"\n'
        '  ></iframe>\n'
        '</div>\n'
    ),
}

_BRAND_SVG = (
    '<svg width="26" height="26" viewBox="0 0 256 256" aria-hidden="true">'
    '<rect x="8" y="8" width="240" height="240" rx="54" fill="#131826" stroke="rgba(96,165,250,0.28)" stroke-width="8"/>'
    '<path fill="#3b82f6" d="M 56 48 H 132 C 182 48 216 81 216 128 C 216 175 182 208 132 208 H 56 C 51.6 208 48 204.4 48 200 V 56 C 48 51.6 51.6 48 56 48 Z M 76 76 V 180 H 130 C 164 180 188 158 188 128 C 188 98 164 76 130 76 H 76 Z"/>'
    '<rect x="92" y="136" width="16" height="30" rx="4" fill="#60a5fa"/>'
    '<rect x="116" y="116" width="16" height="50" rx="4" fill="#38bdf8"/>'
    '<rect x="140" y="94" width="16" height="72" rx="4" fill="#f94d5d"/>'
    "</svg>"
)

_STATIC_CSS = """
:root { --bg:#0a0b10; --surface:#111622; --surface-2:#171d2d; --border:rgba(148,163,184,0.16); --text:#e2e8f0; --strong:#ffffff; --muted:#94a3b8; --accent:#3b82f6; --emerald:#10b981; }
*{box-sizing:border-box} html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font-family:'Pretendard Variable','Pretendard','Malgun Gothic',-apple-system,sans-serif;line-height:1.78;-webkit-font-smoothing:antialiased}
a{color:#60a5fa;text-decoration:none} a:hover{text-decoration:underline}
.topbar{position:sticky;top:0;z-index:50;background:rgba(10,11,16,0.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
.topbar-inner{max-width:1020px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
.brand{display:inline-flex;align-items:center;gap:10px;color:var(--strong);font-weight:900;font-size:16px;letter-spacing:.8px}
.brand:hover{text-decoration:none;opacity:.92}
.nav-links{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:13.5px;font-weight:600}
.nav-links a{color:#cbd5e1;padding:5px 10px;border-radius:6px}
.nav-links a:hover,.nav-links a.active{background:rgba(59,130,246,0.15);color:#93c5fd;text-decoration:none}
.nav-links a.cta{background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;padding:6px 12px}
.container{max-width:960px;margin:0 auto;padding:28px 20px 64px}
.breadcrumb{font-size:12.5px;color:var(--muted);margin-bottom:14px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.article-card{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:32px}
.badge{display:inline-flex;align-items:center;background:rgba(59,130,246,0.14);color:#60a5fa;border:1px solid rgba(59,130,246,0.28);font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px}
.article-header h1{margin:12px 0 14px;font-size:clamp(22px,3.2vw,30px);line-height:1.38;color:var(--strong);word-break:keep-all}
.meta-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:16px;margin-bottom:22px;border-bottom:1px solid var(--border);font-size:13px;color:var(--muted)}
.btn-app{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;background:rgba(59,130,246,0.16);border:1px solid rgba(59,130,246,0.4);color:#93c5fd;font-size:12.5px;font-weight:700}
.btn-app:hover{background:#2563eb;color:#fff;text-decoration:none}
.quick-scan{background:linear-gradient(135deg,rgba(16,185,129,0.08),rgba(59,130,246,0.07));border:1px solid rgba(16,185,129,0.26);border-left:4px solid #10b981;border-radius:12px;padding:18px 20px;margin:0 0 18px}
.quick-scan-title{font-size:13.5px;font-weight:800;color:#34d399;margin:0 0 10px}
.quick-scan-metrics{font-size:13px;font-weight:700;color:#f1f5f9;background:rgba(15,23,42,0.55);border:1px solid var(--border);border-radius:8px;padding:9px 13px;margin-bottom:10px}
.quick-scan-text{margin:0;font-size:14.2px;color:#e2e8f0;line-height:1.7}
.toc-box{background:rgba(15,23,42,0.45);border:1px solid var(--border);border-radius:12px;padding:16px 20px;margin:0 0 26px}
.toc-title{font-size:13px;font-weight:800;color:#93c5fd;margin-bottom:10px}
.toc-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px 16px}
.toc-list a{font-size:13px;color:#cbd5e1;display:block;padding:4px 0}
.toc-list a:hover{color:#60a5fa;text-decoration:none}
.article-body h2{font-size:20px;color:var(--strong);margin:32px 0 12px;padding-bottom:8px;border-bottom:1px solid var(--border);scroll-margin-top:78px}
.article-body p{margin:0 0 16px;font-size:15.5px;color:#dbe4f0}
.article-body ul,.article-body ol{margin:0 0 18px;padding-left:22px}
.article-body li{margin-bottom:7px;font-size:15px}
.article-body figure{margin:22px 0;text-align:center}
.article-body figure img{max-width:100%;height:auto;border-radius:10px;border:1px solid var(--border);display:block;margin:0 auto}
.article-body figcaption{font-size:12.5px;color:var(--muted);margin-top:8px}
.article-body .callout{background:rgba(59,130,246,0.1);border:1px solid rgba(59,130,246,0.28);border-left:4px solid #3b82f6;border-radius:10px;padding:14px 16px;margin:18px 0;font-size:14.5px;color:#e2e8f0}
.article-body blockquote{margin:18px 0;padding:12px 16px;border-left:3px solid #64748b;background:rgba(255,255,255,0.03);border-radius:0 8px 8px 0;color:#cbd5e1;font-size:14px}
.article-body hr{border:none;border-top:1px solid var(--border);margin:24px 0}
.tbl-wrap{overflow-x:auto;margin:18px 0;border:1px solid rgba(148,163,184,0.24);border-radius:10px}
.article-body table{width:100%;border-collapse:collapse;font-size:14px}
.article-body th,.article-body td{padding:11px 14px;border:1px solid rgba(148,163,184,0.22);text-align:left;vertical-align:top;line-height:1.6}
.article-body th{background:rgba(59,130,246,0.14);color:#f8fafc;font-weight:800;white-space:nowrap}
.article-body tbody tr:nth-child(even) td{background:rgba(148,163,184,0.04)}
.disclaimer{margin-top:30px;padding:16px 18px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.22);border-radius:10px;font-size:12.5px;color:var(--muted);line-height:1.65}
.post-grid{display:flex;flex-direction:column;gap:14px}
.post-item{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:20px 22px;display:block;transition:border-color .16s}
.post-item:hover{border-color:rgba(59,130,246,0.5);text-decoration:none}
.post-item h2{margin:6px 0 8px;font-size:18px;color:var(--strong)}
.post-item p{margin:0;font-size:13.8px;color:var(--muted)}
.footer{margin-top:40px;padding-top:20px;border-top:1px solid var(--border);font-size:12.5px;color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px}
@media(max-width:680px){.article-card{padding:20px 16px}.container{padding:18px 14px 48px}}
"""


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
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


def _atomic_write_json(path: Path, data: Dict[str, Any]) -> None:
    _atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2))


def _load_github_token() -> str:
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        return token
    for env_path in (LOCAL_ROOT / "posting_bot" / ".env", LOCAL_ROOT / ".env"):
        if env_path.is_file():
            for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.strip().startswith("GITHUB_TOKEN="):
                    t = line.strip().split("=", 1)[1].strip().strip('"').strip("'")
                    if t:
                        return t
    return ""


def _run_deploy_git(args: List[str], token: str, net: bool = False) -> str:
    git_exe = git_utils.find_git_executable()
    cmd = [git_exe]
    b64 = ""
    if net:
        ca_path = certifi.where()
        if ca_path and Path(ca_path).is_file():
            cmd += ["-c", "http.sslBackend=openssl", "-c", f"http.sslCAInfo={ca_path}"]
        if token:
            b64 = base64.b64encode(f"x-access-token:{token}".encode("utf-8")).decode("ascii")
            cmd += ["-c", f"http.extraHeader=AUTHORIZATION: basic {b64}"]
    cmd += args
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GCM_INTERACTIVE"] = "never"
    p = subprocess.run(cmd, cwd=str(DEPLOY_REPO), capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=90)
    if p.returncode != 0:
        err = (p.stderr or p.stdout or "").replace(token, "***")
        if b64:
            err = err.replace(b64, "***")
        raise RuntimeError(f"git {' '.join(args[:3])} failed ({p.returncode}): {err.strip()}")
    return p.stdout.strip()


def load_category_db(category: str, prefer_deploy: bool = False) -> Dict[str, Any]:
    meta = CATEGORY_META[category]
    cands = [
        LOCAL_ROOT / "data" / meta["db_name"],
        LOCAL_ROOT / "dajavata" / "dist" / "data" / meta["db_name"],
    ]
    if prefer_deploy:
        cands.insert(0, DEPLOY_REPO / "data" / meta["db_name"])
    for p in cands:
        if p.is_file():
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(d, dict) and isinstance(d.get("posts"), list):
                    return d
            except Exception:
                pass
    return {"posts": [], "updated_at": datetime.now(KST).isoformat()}


def _get_image_dims(rel_url: str) -> Tuple[int, int]:
    fname = Path(rel_url).name
    for cand in (
        UPLOADS_DIR / fname,
        LOCAL_ROOT / "dajavata" / "dist" / rel_url.lstrip("/"),
        LOCAL_ROOT / "dajavata" / "dist" / "images" / "learning" / fname,
        LOCAL_ROOT / rel_url.lstrip("/"),
    ):
        if cand.is_file():
            try:
                with Image.open(cand) as im:
                    return im.size
            except Exception:
                pass
    return (0, 0)


def _blocks_to_static_html(blocks: List[Dict[str, Any]]) -> Tuple[str, List[Tuple[str, str]], int]:
    """Render blocks into static HTML + TOC list [(sec_id, title)] + char count."""
    parts: List[str] = []
    toc: List[Tuple[str, str]] = []
    chars = 0
    i = 0
    n = len(blocks)

    while i < n:
        b = blocks[i]
        bt = b.get("type")
        if bt == "heading":
            txt = str(b.get("text") or "").strip()
            chars += len(re.sub(r"\s+", "", txt))
            sec_id = f"sec-{len(toc) + 1}"
            toc.append((sec_id, txt))
            parts.append(f'<h2 id="{sec_id}">{html.escape(txt)}</h2>')
            i += 1
        elif bt == "paragraph":
            txt = str(b.get("text") or "").strip()
            chars += len(re.sub(r"\s+", "", txt))
            p_html = html.escape(txt).replace("\n", "<br>")
            parts.append(f"<p>{p_html}</p>")
            i += 1
        elif bt == "bulleted_list_item":
            items = []
            while i < n and blocks[i].get("type") == "bulleted_list_item":
                t = str(blocks[i].get("text") or "").strip()
                chars += len(re.sub(r"\s+", "", t))
                items.append(f"<li>{html.escape(t)}</li>")
                i += 1
            parts.append("<ul>" + "".join(items) + "</ul>")
        elif bt == "numbered_list_item":
            items = []
            while i < n and blocks[i].get("type") == "numbered_list_item":
                t = str(blocks[i].get("text") or "").strip()
                chars += len(re.sub(r"\s+", "", t))
                items.append(f"<li>{html.escape(t)}</li>")
                i += 1
            parts.append("<ol>" + "".join(items) + "</ol>")
        elif bt == "callout":
            txt = str(b.get("text") or "").strip()
            chars += len(re.sub(r"\s+", "", txt))
            parts.append(f'<div class="callout">{html.escape(txt)}</div>')
            i += 1
        elif bt == "quote":
            txt = str(b.get("text") or "").strip()
            chars += len(re.sub(r"\s+", "", txt))
            parts.append(f"<blockquote>{html.escape(txt)}</blockquote>")
            i += 1
        elif bt == "divider":
            parts.append("<hr>")
            i += 1
        elif bt == "image":
            raw_url = str(b.get("url") or "").strip()
            cap = str(b.get("caption") or "").strip()
            src = raw_url if raw_url.startswith(("http://", "https://", "/")) else f"/{raw_url.lstrip('/')}"
            w, h = _get_image_dims(raw_url)
            dim_attr = f' width="{w}" height="{h}"' if (w and h) else ""
            cap_html = f"<figcaption>{html.escape(cap)}</figcaption>" if cap else ""
            parts.append(
                f'<figure><img src="{html.escape(src)}" alt="{html.escape(cap or "참고 이미지")}" loading="lazy"{dim_attr}>{cap_html}</figure>'
            )
            i += 1
        elif bt == "table":
            rows = b.get("rows") or []
            if rows:
                thead = "".join(f"<th>{html.escape(str(c))}</th>" for c in rows[0])
                tbody_rows = []
                for r in rows[1:]:
                    tbody_rows.append("<tr>" + "".join(f"<td>{html.escape(str(c))}</td>" for c in r) + "</tr>")
                parts.append(f'<div class="tbl-wrap"><table><thead><tr>{thead}</tr></thead><tbody>{"".join(tbody_rows)}</tbody></table></div>')
            i += 1
        else:
            i += 1

    return "\n".join(parts), toc, chars


def _extract_plain_summary(post: Dict[str, Any]) -> str:
    qs = post.get("quick_scan") or {}
    if isinstance(qs, dict) and qs.get("summary"):
        return str(qs["summary"]).strip()
    texts = []
    for b in post.get("blocks") or []:
        if b.get("type") in ("paragraph", "callout"):
            t = str(b.get("text") or "").strip()
            if t:
                texts.append(t)
    joined = re.sub(r"\s+", " ", " ".join(texts)).strip()
    return joined[:180] + ("…" if len(joined) > 180 else "")


def render_static_post_html(category: str, post: Dict[str, Any]) -> str:
    meta = CATEGORY_META[category]
    pid = str(post["id"])
    title = str(post["title"])
    date_str = str(post.get("date") or datetime.now(KST).strftime("%Y-%m-%d"))
    canonical = f"https://dajavata.com/{meta['static_dir']}/{pid}"
    spa_url = f"/?view={meta['spa_view']}&id={pid}"
    body_html, toc, chars = _blocks_to_static_html(post.get("blocks") or [])
    read_min = max(1, round(chars / 550))
    summary_desc = _extract_plain_summary(post)

    qs = post.get("quick_scan") or {}
    qs_hl = str(qs.get("highlight") or "").strip() if isinstance(qs, dict) else ""
    qs_sum = str(qs.get("summary") or "").strip() if isinstance(qs, dict) else ""
    quick_scan_html = ""
    if qs_hl or qs_sum:
        quick_scan_html = (
            '<section class="quick-scan" aria-label="핵심 요약">'
            '<div class="quick-scan-title">📌 핵심 요약 (Quick Scan)</div>'
            + (f'<div class="quick-scan-metrics">{html.escape(qs_hl)}</div>' if qs_hl else "")
            + (f'<p class="quick-scan-text">{html.escape(qs_sum)}</p>' if qs_sum else "")
            + "</section>"
        )

    toc_html = ""
    if len(toc) >= 2:
        toc_items = "".join(f'<li><a href="#{sid}">{html.escape(st)}</a></li>' for sid, st in toc)
        toc_html = (
            '<nav class="toc-box" aria-label="목차">'
            '<div class="toc-title">목차 (바로가기)</div>'
            f'<ul class="toc-list">{toc_items}</ul>'
            "</nav>"
        )

    bm = post.get("book_meta") if isinstance(post.get("book_meta"), dict) else {}
    book_cat_labels = {"stock": "📈 주식", "economy": "🌍 경제·거시", "realestate": "🏠 부동산", "mindset": "🧠 마인드·심리"}
    book_meta_html = ""
    if category in ("books", "math") and bm:
        bt = str(bm.get("bookTitle") or "").strip()
        ba = str(bm.get("bookAuthor") or "").strip()
        bc = book_cat_labels.get(str(bm.get("bookCategory") or "stock").lower(), "📈 주식")
        br = bm.get("rating")
        bo = str(bm.get("oneLiner") or "").strip()
        brdr = str(bm.get("targetReader") or "").strip()
        try:
            r_num = round(min(5.0, max(1.0, float(br))), 1) if br not in (None, "") else None
        except Exception:
            r_num = None
        stars_str = f"★ {r_num:.1f} / 5.0" if r_num is not None else ""
        if bt or ba or bo or brdr or stars_str:
            book_meta_html = (
                '<section style="background:linear-gradient(135deg,rgba(245,158,11,0.09),rgba(16,185,129,0.06));border:1px solid rgba(245,158,11,0.34);border-left:4px solid #f59e0b;border-radius:12px;padding:16px 18px;margin:0 0 18px;">'
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">'
                f'<span class="badge" style="background:rgba(245,158,11,0.16);color:#fcd34d;border-color:rgba(245,158,11,0.4);">{html.escape(bc)}</span>'
                + (f'<span style="font-weight:800;color:#fbbf24;font-size:13px;">{html.escape(stars_str)}</span>' if stars_str else "")
                + "</div>"
                + (f'<div style="font-size:15.5px;font-weight:800;color:#fff;margin-bottom:6px;">『{html.escape(bt)}』' + (f' <span style="font-size:13px;font-weight:500;color:#94a3b8;">· {html.escape(ba)} 저</span>' if ba else "") + "</div>" if bt else "")
                + (f'<div style="font-size:13.8px;color:#e2e8f0;background:rgba(15,23,42,0.55);border:1px solid var(--border);border-radius:8px;padding:9px 12px;margin-bottom:6px;">💡 <strong>한 줄 통찰:</strong> {html.escape(bo)}</div>' if bo else "")
                + (f'<div style="font-size:12.5px;color:#94a3b8;">🎯 추천 독자: {html.escape(brdr)}</div>' if brdr else "")
                + "</section>"
            )

    if category in ("books", "math") and bm.get("bookTitle"):
        ld_obj: Dict[str, Any] = {
            "@context": "https://schema.org",
            "@type": "Review",
            "name": title,
            "reviewBody": summary_desc,
            "datePublished": date_str,
            "dateModified": date_str,
            "inLanguage": "ko-KR",
            "mainEntityOfPage": {"@type": "WebPage", "@id": canonical},
            "author": {"@type": "Organization", "name": "DAJAVATA", "url": "https://dajavata.com/"},
            "publisher": {
                "@type": "Organization",
                "name": "DAJAVATA",
                "logo": {"@type": "ImageObject", "url": "https://dajavata.com/icon-512.png"},
            },
            "itemReviewed": {
                "@type": "Book",
                "name": str(bm.get("bookTitle") or title),
                "author": {"@type": "Person", "name": str(bm.get("bookAuthor") or "저자 미상")},
            },
        }
        try:
            rv = round(min(5.0, max(1.0, float(bm.get("rating") or 5.0))), 1)
            ld_obj["reviewRating"] = {"@type": "Rating", "ratingValue": rv, "bestRating": 5, "worstRating": 1}
        except Exception:
            pass
    else:
        # [v240 D13 / v241 V30] Resolve primary article image & real local pixel dimensions (fallback og-image.png 1200x630)
        _art_img_url = "https://dajavata.com/og-image.png"
        _art_img_w, _art_img_h = 1200, 630
        for _blk in (post.get("blocks") or []):
            if isinstance(_blk, dict) and _blk.get("type") == "image":
                _raw_src = str(_blk.get("src") or _blk.get("url") or "").strip()
                if _raw_src:
                    _art_img_url = _raw_src if _raw_src.startswith("http") else f"https://dajavata.com/{_raw_src.lstrip('/')}"
                    _rel_local = _raw_src.split("dajavata.com/", 1)[-1].lstrip("/") if "dajavata.com/" in _raw_src else _raw_src.lstrip("/")
                    _img_p = Path(__file__).resolve().parent.parent / "dajavata" / "dist" / _rel_local
                    if _img_p.is_file():
                        try:
                            from PIL import Image as _PilImg
                            with _PilImg.open(_img_p) as _im:
                                _iw, _ih = _im.size
                                if _iw > 0 and _ih > 0:
                                    _art_img_w, _art_img_h = int(_iw), int(_ih)
                        except Exception:
                            pass
                    break
        ld_obj = {
            "@context": "https://schema.org",
            "@type": "Article",
            "headline": title,
            "description": summary_desc,
            "image": {"@type": "ImageObject", "url": _art_img_url, "width": _art_img_w, "height": _art_img_h},
            "datePublished": date_str,
            "dateModified": date_str,
            "inLanguage": "ko-KR",
            "wordCount": chars,
            "mainEntityOfPage": {"@type": "WebPage", "@id": canonical},
            "author": {"@type": "Organization", "name": "DAJAVATA", "url": "https://dajavata.com/"},
            "publisher": {
                "@type": "Organization",
                "name": "DAJAVATA",
                "logo": {"@type": "ImageObject", "url": "https://dajavata.com/icon-512.png", "width": 512, "height": 512},
            },
        }
    _og_img_url = "https://dajavata.com/og-image.png"
    for _blk_og in (post.get("blocks") or []):
        if isinstance(_blk_og, dict) and _blk_og.get("type") == "image":
            _raw_og = str(_blk_og.get("src") or _blk_og.get("url") or "").strip()
            if _raw_og:
                _og_img_url = _raw_og if _raw_og.startswith("http") else f"https://dajavata.com/{_raw_og.lstrip('/')}"
                break
    ld_json = json.dumps(ld_obj, ensure_ascii=False).replace("</", "<\\/")

    has_tex = (category == "math") or bool(re.search(r"\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]", body_html + quick_scan_html))
    katex_head = (
        '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" crossorigin="anonymous">\n'
        '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js" crossorigin="anonymous"></script>\n'
        '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" crossorigin="anonymous"></script>\n'
        '<script>document.addEventListener("DOMContentLoaded",function(){if(typeof renderMathInElement==="function"){renderMathInElement(document.querySelector(".article-card")||document.body,{delimiters:[{left:"$$",right:"$$",display:true},{left:"$",right:"$",display:false},{left:"\\\\(",right:"\\\\)",display:false},{left:"\\\\[",right:"\\\\]",display:true}],throwOnError:false});}});</script>\n'
        if has_tex else ""
    )
    disc_title = meta.get("disclaimer_title") or "투자 유의사항 및 면책 고지:"
    disc_style = ' style="background:rgba(245,158,11,0.07);border-color:rgba(245,158,11,0.3);"' if category in ("books", "math") else ""
    embed_3d_html = _LEARNING_3D_EMBEDS.get(pid, "") if category == "learning" else ""

    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{html.escape(title)} | DAJAVATA</title>
<meta name="description" content="{html.escape(summary_desc[:155])}">
<link rel="canonical" href="{canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="DAJAVATA">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(summary_desc[:155])}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{html.escape(_og_img_url)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
{_ADSENSE_HEAD}{katex_head}<script type="application/ld+json">{ld_json}</script>
<style>{_STATIC_CSS}.katex-display{{overflow-x:auto;overflow-y:hidden;padding:6px 0;}}</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="/">{_BRAND_SVG}<span>DAJAVATA</span></a>
    <nav class="nav-links">
      <a href="/">마켓 브리핑</a>
      <a href="/books/" class="{'active' if category in ('books', 'math') else ''}">투자 서재 · 북리뷰</a>
      <a href="/company/">기업분석</a>
      <a href="/learning/" class="{'active' if category == 'learning' else ''}">학습 자료</a>
      <a href="/guide/">기능 가이드</a>
      <a class="cta" href="{spa_url}" rel="nofollow">앱에서 열기</a>
    </nav>
  </div>
</header>
<main class="container">
  <div class="breadcrumb"><a href="/">홈</a> <span>›</span> <a href="/{meta['static_dir']}/">{meta['section_title']}</a> <span>›</span> <span>{html.escape(title)}</span></div>
  <article class="article-card">
    <header class="article-header">
      <span class="badge">{meta['badge']}</span>
      <h1>{html.escape(title)}</h1>
      <div class="meta-row">
        <span>작성일: {html.escape(date_str)} · 작성: DAJAVATA · 읽기 약 {read_min}분</span>
        <a class="btn-app" href="{spa_url}" rel="nofollow">실시간 플랫폼에서 보기 →</a>
      </div>
    </header>
    {book_meta_html}
    {quick_scan_html}
    {toc_html}
    <div class="article-body">
      {embed_3d_html}{body_html}
    </div>
    <div class="disclaimer"{disc_style}><strong>{html.escape(disc_title)}</strong> {html.escape(meta['disclaimer'])}</div>
  </article>
  <footer class="footer">
    <span>© 2026–{datetime.now(KST).year} DAJAVATA</span>
    <span><a href="/about">사이트 소개</a> · <a href="/privacy">개인정보처리방침</a> · <a href="/terms">이용약관</a> · <a href="/contact">문의</a></span>
  </footer>
</main>
</body>
</html>
"""


def render_static_index_html(category: str, posts: List[Dict[str, Any]]) -> str:
    meta = CATEGORY_META[category]
    canonical = f"https://dajavata.com/{meta['static_dir']}/"
    items_html = []
    for p in posts:
        pid = str(p.get("id") or "")
        t = str(p.get("title") or "")
        d = str(p.get("date") or "")
        desc = _extract_plain_summary(p)
        items_html.append(
            f'<a class="post-item" href="/{meta["static_dir"]}/{html.escape(pid)}">'
            f'<span class="badge">{html.escape(d)} · {meta["badge"]}</span>'
            f"<h2>{html.escape(t)}</h2>"
            f"<p>{html.escape(desc)}</p>"
            "</a>"
        )
    list_body = "".join(items_html) or '<div class="article-card">아직 등록된 게시글이 없습니다.</div>'
    idx_desc = meta.get("index_desc") or f"DAJAVATA {meta['section_title']} 아카이브 — 투자 이론, 차트 가이드, 시장 인사이트 칼럼 모음"
    is_empty_noindex = (category in ("books", "math", "insights") and not posts)
    robots_meta = '\n<meta name="robots" content="noindex, follow">' if is_empty_noindex else ""
    adsense_meta = "" if is_empty_noindex else f"\n{_ADSENSE_HEAD.rstrip()}"
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{meta['section_title']} | DAJAVATA(다자바타)</title>
<meta name="description" content="{html.escape(idx_desc)}">{robots_meta}
<link rel="canonical" href="{canonical}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">{adsense_meta}
<style>{_STATIC_CSS}</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="/">{_BRAND_SVG}<span>DAJAVATA</span></a>
    <nav class="nav-links">
      <a href="/">마켓 브리핑</a>
      <a href="/books/" class="{'active' if category in ('books', 'math') else ''}">투자 서재 · 북리뷰</a>
      <a href="/company/">기업분석</a>
      <a href="/learning/" class="{'active' if category == 'learning' else ''}">학습 자료</a>
      <a href="/guide/">기능 가이드</a>
      <a class="cta" href="/?view={category}" rel="nofollow">실시간 플랫폼 열기</a>
    </nav>
  </div>
</header>
<main class="container">
  <div class="breadcrumb"><a href="/">홈</a> <span>›</span> <span>{meta['section_title']}</span></div>
  <h1 style="margin:0 0 18px;font-size:26px;color:#fff;">{meta['section_title']}</h1>
  <div class="post-grid">{list_body}</div>
  <footer class="footer">
    <span>© 2026–{datetime.now(KST).year} DAJAVATA</span>
    <span><a href="/about">사이트 소개</a> · <a href="/privacy">개인정보처리방침</a> · <a href="/terms">이용약관</a> · <a href="/contact">문의</a></span>
  </footer>
</main>
</body>
</html>
"""


def _update_sitemap_xml(sitemap_path: Path, add_urls: List[Tuple[str, str]], remove_urls: Optional[List[str]] = None) -> None:
    if not sitemap_path.is_file():
        return
    ET.register_namespace("", "http://www.sitemaps.org/schemas/sitemap/0.9")
    tree = ET.parse(sitemap_path)
    root = tree.getroot()
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"

    remove_set = set(remove_urls or [])
    dist_root = sitemap_path.parent
    existing_map: Dict[str, ET.Element] = {}
    for url_el in list(root.findall(f"{ns}url")):
        loc_el = url_el.find(f"{ns}loc")
        if loc_el is None or not loc_el.text:
            continue
        loc = loc_el.text.strip()
        # [v240 D13] Prune dead local HTML URLs so deleted briefings/posts never linger in sitemap.xml
        is_dead_local = False
        if loc.startswith("https://dajavata.com/"):
            rel_p = loc[len("https://dajavata.com/"):].strip("/")
            if rel_p:
                if not ((dist_root / f"{rel_p}.html").is_file() or (dist_root / rel_p / "index.html").is_file() or (dist_root / rel_p).is_file()):
                    is_dead_local = True
        if loc in remove_set or is_dead_local:
            root.remove(url_el)
        else:
            existing_map[loc] = url_el

    for loc, lastmod in add_urls:
        if loc in existing_map:
            lm = existing_map[loc].find(f"{ns}lastmod")
            if lm is None:
                lm = ET.SubElement(existing_map[loc], f"{ns}lastmod")
            lm.text = lastmod
        else:
            u_el = ET.SubElement(root, f"{ns}url")
            ET.SubElement(u_el, f"{ns}loc").text = loc
            ET.SubElement(u_el, f"{ns}lastmod").text = lastmod
            ET.SubElement(u_el, f"{ns}changefreq").text = "weekly"
            ET.SubElement(u_el, f"{ns}priority").text = "0.7"

    try:
        ET.indent(tree, space="  ")
    except Exception:
        pass
    xml_bytes = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    _atomic_write_text(sitemap_path, xml_bytes.decode("utf-8"))


def _safe_cdata(raw_html: str) -> str:
    return "<![CDATA[" + str(raw_html or "").replace("]]>", "]]]]><![CDATA[>") + "]]>"


def _parse_pub_dt_kst(date_str: str) -> datetime:
    s = str(date_str or "").strip()
    m_full = re.search(r"(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?", s)
    if m_full:
        y, mo, d, hh, mm, ss = (int(x or 0) for x in m_full.groups())
        return datetime(y, mo, d, hh, mm, ss, tzinfo=KST)
    m_date = re.search(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m_date:
        y, mo, d = (int(x) for x in m_date.groups())
        return datetime(y, mo, d, 9, 0, 0, tzinfo=KST)
    return datetime.now(KST)


def _extract_post_rss_html(category: str, post: Dict[str, Any]) -> str:
    """Build lean v217-compliant RSS 2.0 HTML summary (first image + concise paragraphs, total RSS < 60KB)."""
    img_html = ""
    paras: List[str] = []
    for b in post.get("blocks") or []:
        bt = b.get("type")
        if bt == "image" and not img_html:
            raw_u = str(b.get("url") or "").strip()
            if raw_u:
                abs_u = raw_u if raw_u.startswith(("http://", "https://")) else f"https://dajavata.com/{raw_u.lstrip('/')}"
                abs_u = abs_u.replace("www.dajavata.com", "dajavata.com")
                cap = str(b.get("caption") or post.get("title") or "이미지").strip()
                img_html = f'<p><img src="{html.escape(abs_u)}" alt="{html.escape(cap)}"/></p>'
        elif bt in ("paragraph", "callout"):
            txt = re.sub(r"\s+", " ", str(b.get("text") or "")).strip()
            if txt:
                paras.append(txt)
            if sum(len(x) for x in paras) >= 900:
                break
    excerpt = " ".join(paras).strip()
    if len(excerpt) > 1000:
        excerpt = excerpt[:1000].rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"
    if not excerpt:
        excerpt = _extract_plain_summary(post)
    return img_html + f"<p>{html.escape(excerpt)}</p>"


def rebuild_rss_xml(base_dir: Path, max_items: int = 20, max_briefings: int = 5) -> Path:
    """Generate lean unified RSS 2.0 feed (dajavata/dist/rss.xml, v233 A14: up to 15 editorial/guide + 5 latest briefings, < 80KB budget)."""
    dist_dir = base_dir / "dajavata/dist"
    data_dir = dist_dir / "data"
    editorial_items: List[Dict[str, Any]] = []

    cat_specs = [
        ("company", "company_db.json", "기업분석", "company"),
        ("learning", "learning_db.json", "학습자료", "learning"),
        ("insights", "insights_db.json", "이것저것", "insights"),
        ("books", "books_db.json", "투자서재·북리뷰", "books"),
    ]
    for cat_key, db_name, cat_label, url_dir in cat_specs:
        db_path = data_dir / db_name
        if not db_path.is_file():
            continue
        try:
            db = json.loads(db_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        for post in db.get("posts") or []:
            pid = str(post.get("id") or "").strip()
            title = str(post.get("title") or "").strip()
            if not pid or not title:
                continue
            dt = _parse_pub_dt_kst(str(post.get("date") or post.get("updated_at") or ""))
            desc_html = _extract_post_rss_html(cat_key, post)
            if not desc_html.strip():
                desc_html = f"<p>{html.escape(_extract_plain_summary(post))}</p>"
            editorial_items.append({
                "title": title,
                "link": f"https://dajavata.com/{url_dir}/{pid}",
                "category": cat_label,
                "dt": dt,
                "desc_html": desc_html,
            })

    # Include static /guide/*.html feature guide pages (Pretty URLs, excluding index.html)
    # [v242 S26] Never use volatile filesystem st_mtime; parse JSON-LD dateModified/datePublished & keep guides behind recent editorial posts
    guide_items: List[Dict[str, Any]] = []
    guide_dir = dist_dir / "guide"
    if guide_dir.is_dir():
        for gp in sorted(guide_dir.glob("*.html")):
            if gp.name.lower() == "index.html":
                continue
            try:
                gtxt = gp.read_text(encoding="utf-8")
                tm = re.search(r"<title>([\s\S]*?)</title>", gtxt, re.I)
                dm = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']*)["\']', gtxt, re.I)
                g_title = html.unescape(tm.group(1).strip()) if tm else gp.stem
                g_desc = html.unescape(dm.group(1).strip()) if dm else g_title
                jd_m = re.search(r'"(?:dateModified|datePublished)"\s*:\s*"(\d{4}-\d{2}-\d{2})', gtxt)
                g_dt = _parse_pub_dt_kst(f"{jd_m.group(1)} 09:00:00") if jd_m else _parse_pub_dt_kst("2026-01-01 09:00:00")
                guide_items.append({
                    "title": g_title,
                    "link": f"https://dajavata.com/guide/{gp.stem}",
                    "category": "기능가이드",
                    "dt": g_dt,
                    "desc_html": f'<p><img src="https://dajavata.com/og-image.png" alt="{html.escape(g_title)}"/></p><p>{html.escape(g_desc)}</p>',
                })
            except Exception:
                continue

    # [v233 A14] Preserve up to `max_briefings` latest existing /briefing/YYYY-MM-DD.html entries (unified with generate_seo_pages.py)
    briefing_items: List[Dict[str, Any]] = []
    briefing_dir = dist_dir / "briefing"
    if briefing_dir.is_dir() and max_briefings > 0:
        b_files = sorted(
            [bp for bp in briefing_dir.glob("20??-??-??.html") if bp.is_file()],
            key=lambda p: p.stem,
            reverse=True,
        )[:max_briefings]
        for bp in b_files:
            ymd = bp.stem
            b_dt = _parse_pub_dt_kst(f"{ymd} 16:00:00")
            briefing_items.append({
                "title": f"{ymd} 국내·글로벌 증시 데일리 시황 브리핑",
                "link": f"https://dajavata.com/briefing/{ymd}",
                "category": "데일리 시황",
                "dt": b_dt,
                "desc_html": f"<p>{html.escape(ymd)} 코스피·코스닥·나스닥·S&amp;P500·원달러 환율 및 당일 주도 테마 TOP 10 자동 리포트</p>",
            })

    editorial_items.sort(key=lambda x: x["dt"], reverse=True)
    guide_items.sort(key=lambda x: x["dt"], reverse=True)
    max_editorial = max(1, max_items - len(briefing_items))
    picked_editorial = editorial_items[:max_editorial]
    rem_slots = max(0, max_editorial - len(picked_editorial))
    merged = picked_editorial + guide_items[:rem_slots] + briefing_items
    seen_links = set()
    items: List[Dict[str, Any]] = []
    for it in sorted(merged, key=lambda x: x["dt"], reverse=True):
        lk = it["link"]
        if lk in seen_links:
            continue
        seen_links.add(lk)
        items.append(it)
    items = items[:max_items]
    now_rfc = format_datetime(datetime.now(KST))

    xml_parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
        "  <channel>",
        "    <title>DAJAVATA (다자바타) — 기업분석 · 차트학습 · 투자 가이드</title>",
        "    <link>https://dajavata.com/</link>",
        "    <description>국내·미국 주식 테마 수급, 외국인·기관 매집 분석, 심층 기업분석 리포트 및 기술적 분석 학습 아카이브</description>",
        "    <language>ko</language>",
        f"    <lastBuildDate>{now_rfc}</lastBuildDate>",
        '    <atom:link href="https://dajavata.com/rss.xml" rel="self" type="application/rss+xml" />',
    ]
    for it in items:
        xml_parts.extend([
            "    <item>",
            f"      <title>{html.escape(it['title'])}</title>",
            f"      <link>{html.escape(it['link'])}</link>",
            f"      <guid isPermaLink=\"true\">{html.escape(it['link'])}</guid>",
            f"      <pubDate>{format_datetime(it['dt'])}</pubDate>",
            f"      <category>{html.escape(it['category'])}</category>",
            "      <dc:creator>DAJAVATA</dc:creator>",
            f"      <description>{_safe_cdata(it['desc_html'])}</description>",
            "    </item>",
        ])
    xml_parts.extend(["  </channel>", "</rss>", ""])
    rss_text = "\n".join(xml_parts)
    # Strictly validate generated XML before writing
    ET.fromstring(rss_text.encode("utf-8"))
    rss_path = dist_dir / "rss.xml"
    _atomic_write_text(rss_path, rss_text)
    return rss_path


def ping_naver_indexnow(urls: List[str]) -> Dict[str, Any]:
    """Notify Naver & IndexNow endpoints of new/updated URLs (non-blocking best-effort)."""
    clean_urls = [u for u in dict.fromkeys(urls or []) if str(u).startswith("https://dajavata.com/")]
    if not clean_urls:
        return {"ok": False, "reason": "no_urls"}
    payload = json.dumps({
        "host": "dajavata.com",
        "key": INDEXNOW_KEY,
        "keyLocation": f"https://dajavata.com/{INDEXNOW_KEY}.txt",
        "urlList": clean_urls,
    }).encode("utf-8")
    results: Dict[str, Any] = {}
    for ep in ("https://searchadvisor.naver.com/indexnow", "https://api.indexnow.org/indexnow"):
        try:
            req = urllib.request.Request(
                ep,
                data=payload,
                headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": "DAJAVATA-Publisher/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                results[ep] = resp.status
        except Exception as exc:
            results[ep] = f"err:{exc}"
    return {"ok": any(isinstance(v, int) and 200 <= v < 300 for v in results.values()), "results": results}


def _collect_post_images(post: Dict[str, Any]) -> List[str]:
    imgs = []
    for b in post.get("blocks") or []:
        if b.get("type") == "image":
            u = str(b.get("url") or "").strip().lstrip("/")
            if u.startswith("data/post_images/"):
                imgs.append(u)
    return list(dict.fromkeys(imgs))


def publish_post(category: str, post: Dict[str, Any], push_to_github: bool = True) -> Dict[str, Any]:
    if category not in CATEGORY_META:
        raise ValueError(f"지원하지 않는 카테고리: {category}")
    ok, errs = validate_post(post)
    if not ok:
        raise ValueError("검증 실패: " + " | ".join(errs))

    meta = CATEGORY_META[category]
    token = _load_github_token()
    if push_to_github and not token:
        raise RuntimeError("GITHUB_TOKEN을 찾을 수 없습니다. posting_bot/.env를 확인하세요.")

    # 1. Pull latest deploy repo first with --autostash (never crashes if unrelated workflow file is pending)
    if push_to_github:
        try:
            _run_deploy_git(["pull", "--rebase", "--autostash", "origin", "main"], token, net=True)
        except RuntimeError:
            try:
                _run_deploy_git(["rebase", "--abort"], token, net=False)
            except Exception:
                pass
            raise

    # 2. Load existing DB (deploy repo as source of truth when pushing)
    db = load_category_db(category, prefer_deploy=push_to_github)
    existing_posts = list(db.get("posts") or [])
    BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    ts_bak = datetime.now(KST).strftime("%Y%m%d_%H%M%S")
    _atomic_write_json(BACKUPS_DIR / f"{category}_{ts_bak}.json", db)

    pid = str(post["id"])
    is_update = any(str(p.get("id")) == pid for p in existing_posts)
    if is_update:
        merged_posts = [post if str(p.get("id")) == pid else p for p in existing_posts]
    else:
        merged_posts = [post] + existing_posts

    if len(merged_posts) < len(existing_posts):
        raise RuntimeError("안전장치 발동: 기존 게시글 수가 줄어들어 업로드를 중단했습니다.")

    new_db = {
        "posts": merged_posts,
        "updated_at": datetime.now(KST).isoformat(),
    }

    target_bases = (LOCAL_ROOT, DEPLOY_REPO) if push_to_github else (LOCAL_ROOT,)

    # 3. Copy referenced WebP images to all 4 image dirs
    rel_imgs = _collect_post_images(post)
    staged_rel_paths: List[str] = []
    for rel_img in rel_imgs:
        fname = Path(rel_img).name
        src_file = None
        for cand in (UPLOADS_DIR / fname, LOCAL_ROOT / rel_img, LOCAL_ROOT / "dajavata" / "dist" / rel_img):
            if cand.is_file():
                src_file = cand
                break
        if not src_file:
            raise FileNotFoundError(f"이미지 파일을 찾을 수 없습니다: {rel_img}")
        for base in target_bases:
            for sub in (
                Path("data/post_images") / fname,
                Path("dajavata_backend/data/post_images") / fname,
                Path("dajavata/dist/data/post_images") / fname,
            ):
                dst = base / sub
                dst.parent.mkdir(parents=True, exist_ok=True)
                if src_file.resolve() != dst.resolve():
                    shutil.copy2(src_file, dst)
        staged_rel_paths.extend([
            f"data/post_images/{fname}",
            f"dajavata_backend/data/post_images/{fname}",
            f"dajavata/dist/data/post_images/{fname}",
        ])

    # 4. Sync JSON to 3 local dirs (+ 3 deploy dirs when pushing)
    json_rels = [
        f"data/{meta['db_name']}",
        f"dajavata_backend/data/{meta['db_name']}",
        f"dajavata/dist/data/{meta['db_name']}",
    ]
    for rel in json_rels:
        for base in target_bases:
            _atomic_write_json(base / rel, new_db)
    staged_rel_paths.extend(json_rels)

    # 5. Generate static SEO HTML (post page + category index) & update sitemap.xml
    post_html = render_static_post_html(category, post)
    idx_html = render_static_index_html(category, merged_posts)
    static_post_rel = f"dajavata/dist/{meta['static_dir']}/{pid}.html"
    static_idx_rel = f"dajavata/dist/{meta['static_dir']}/index.html"
    for base in target_bases:
        _atomic_write_text(base / static_post_rel, post_html)
        _atomic_write_text(base / static_idx_rel, idx_html)
    staged_rel_paths.extend([static_post_rel, static_idx_rel])

    lastmod = str(post.get("date") or datetime.now(KST).strftime("%Y-%m-%d"))
    sitemap_adds = [
        (f"https://dajavata.com/{meta['static_dir']}/", lastmod),
        (f"https://dajavata.com/{meta['static_dir']}/{pid}", lastmod),
    ]
    for base in target_bases:
        _update_sitemap_xml(base / "dajavata/dist/sitemap.xml", sitemap_adds)
        rebuild_rss_xml(base)
    staged_rel_paths.extend(["dajavata/dist/sitemap.xml", "dajavata/dist/rss.xml"])

    commit_sha = ""
    if push_to_github:
        unique_stage = list(dict.fromkeys(staged_rel_paths))
        _run_deploy_git(["add", "--", *unique_stage], token)
        st = _run_deploy_git(["status", "--short", "--", *unique_stage], token)
        if st:
            verb = "update" if is_update else "add"
            msg = f"content({category}): {verb} {post['title'][:50]} ({pid})"
            _run_deploy_git(["commit", "-m", msg], token)
            for attempt in range(3):
                try:
                    _run_deploy_git(["push", "origin", "main"], token, net=True)
                    break
                except RuntimeError:
                    if attempt == 2:
                        raise
                    # [v242 S12] Always abort failed rebase so deploy repo never wedges in rebase-merge/
                    try:
                        _run_deploy_git(["pull", "--rebase", "--autostash", "origin", "main"], token, net=True)
                    except RuntimeError:
                        try:
                            _run_deploy_git(["rebase", "--abort"], token, net=False)
                        except Exception:
                            pass
                        raise
            commit_sha = _run_deploy_git(["rev-parse", "--short", "HEAD"], token)
            try:
                ping_naver_indexnow([
                    f"https://dajavata.com/{meta['static_dir']}/",
                    f"https://dajavata.com/{meta['static_dir']}/{pid}",
                ])
            except Exception:
                pass

    return {
        "ok": True,
        "id": pid,
        "category": category,
        "isUpdate": is_update,
        "totalPosts": len(merged_posts),
        "images": rel_imgs,
        "commitSha": commit_sha,
        "liveSpaUrl": f"https://dajavata.com/?view={meta['spa_view']}&id={pid}",
        "liveStaticUrl": f"https://dajavata.com/{meta['static_dir']}/{pid}",
    }


def delete_post(category: str, post_id: str, push_to_github: bool = True) -> Dict[str, Any]:
    if category not in CATEGORY_META:
        raise ValueError(f"지원하지 않는 카테고리: {category}")
    meta = CATEGORY_META[category]
    token = _load_github_token()
    if push_to_github and not token:
        raise RuntimeError("GITHUB_TOKEN을 찾을 수 없습니다.")

    if push_to_github:
        try:
            _run_deploy_git(["pull", "--rebase", "--autostash", "origin", "main"], token, net=True)
        except RuntimeError:
            try:
                _run_deploy_git(["rebase", "--abort"], token, net=False)
            except Exception:
                pass
            raise

    db = load_category_db(category, prefer_deploy=push_to_github)
    existing_posts = list(db.get("posts") or [])
    new_posts = [p for p in existing_posts if str(p.get("id")) != str(post_id)]
    if len(new_posts) == len(existing_posts):
        raise ValueError(f"해당 ID의 글을 찾을 수 없습니다: {post_id}")

    target_bases = (LOCAL_ROOT, DEPLOY_REPO) if push_to_github else (LOCAL_ROOT,)
    new_db = {"posts": new_posts, "updated_at": datetime.now(KST).isoformat()}
    json_rels = [
        f"data/{meta['db_name']}",
        f"dajavata_backend/data/{meta['db_name']}",
        f"dajavata/dist/data/{meta['db_name']}",
    ]
    staged = list(json_rels)
    for rel in json_rels:
        for base in target_bases:
            _atomic_write_json(base / rel, new_db)

    static_post_rel = f"dajavata/dist/{meta['static_dir']}/{post_id}.html"
    static_idx_rel = f"dajavata/dist/{meta['static_dir']}/index.html"
    idx_html = render_static_index_html(category, new_posts)
    for base in target_bases:
        static_root = (base / "dajavata/dist" / meta["static_dir"]).resolve()
        p_file = (base / static_post_rel).resolve()
        if p_file.is_relative_to(static_root) and p_file.is_file():
            p_file.unlink()
        _atomic_write_text(base / static_idx_rel, idx_html)
        remove_urls = [f"https://dajavata.com/{meta['static_dir']}/{post_id}"]
        if category in ("books", "math", "insights") and not new_posts:
            remove_urls.append(f"https://dajavata.com/{meta['static_dir']}/")
        _update_sitemap_xml(
            base / "dajavata/dist/sitemap.xml",
            add_urls=[],
            remove_urls=remove_urls,
        )
        rebuild_rss_xml(base)
    staged.extend([static_idx_rel, "dajavata/dist/sitemap.xml", "dajavata/dist/rss.xml"])

    commit_sha = ""
    if push_to_github:
        _run_deploy_git(["add", "-A", "--", *staged, static_post_rel], token)
        st = _run_deploy_git(["status", "--short", "--", *staged, static_post_rel], token)
        if st:
            _run_deploy_git(["commit", "-m", f"content({category}): delete {post_id}"], token)
            for attempt in range(3):
                try:
                    _run_deploy_git(["push", "origin", "main"], token, net=True)
                    break
                except RuntimeError:
                    if attempt == 2:
                        raise
                    # [v242 S12] Always abort failed rebase so deploy repo never wedges in rebase-merge/
                    try:
                        _run_deploy_git(["pull", "--rebase", "--autostash", "origin", "main"], token, net=True)
                    except RuntimeError:
                        try:
                            _run_deploy_git(["rebase", "--abort"], token, net=False)
                        except Exception:
                            pass
                        raise
            commit_sha = _run_deploy_git(["rev-parse", "--short", "HEAD"], token)
            try:
                ping_naver_indexnow([
                    f"https://dajavata.com/{meta['static_dir']}/",
                    f"https://dajavata.com/{meta['static_dir']}/{post_id}",
                ])
            except Exception:
                pass

    return {"ok": True, "deletedId": post_id, "remainingPosts": len(new_posts), "commitSha": commit_sha}
