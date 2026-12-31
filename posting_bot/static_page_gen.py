"""Static SEO HTML generator for DAJAVATA company analysis posts.

Generates zero-JS-dependency, Googlebot & AdSense friendly static HTML pages:
- dajavata/dist/company/index.html        (https://dajavata.com/company/)
- dajavata/dist/company/{post_id}.html    (https://dajavata.com/company/{post_id}.html)

Never alters existing SPA code; works purely alongside dajavata/dist/index.html.
"""

from __future__ import annotations

import html
import json
import os
import re
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import config

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_BRAND_SVG = (
    '<svg width="26" height="26" viewBox="0 0 256 256" aria-hidden="true">'
    '<rect x="8" y="8" width="240" height="240" rx="54" fill="#131826" '
    'stroke="rgba(96,165,250,0.28)" stroke-width="8"/>'
    '<path fill="#3b82f6" d="M 56 48 H 132 C 182 48 216 81 216 128 C 216 175 182 208 '
    '132 208 H 56 C 51.6 208 48 204.4 48 200 V 56 C 48 51.6 51.6 48 56 48 Z '
    'M 76 76 V 180 H 130 C 164 180 188 158 188 128 C 188 98 164 76 130 76 H 76 Z"/>'
    '<rect x="92" y="136" width="16" height="30" rx="4" fill="#60a5fa"/>'
    '<rect x="116" y="116" width="16" height="50" rx="4" fill="#38bdf8"/>'
    '<rect x="140" y="94" width="16" height="72" rx="4" fill="#f94d5d"/>'
    "</svg>"
)

_COMMON_CSS = """
:root {
  --bg: #0a0b10;
  --surface: #111622;
  --surface-2: #171d2d;
  --border: rgba(148, 163, 184, 0.16);
  --text: #e2e8f0;
  --text-strong: #ffffff;
  --muted: #94a3b8;
  --accent: #3b82f6;
  --accent-soft: rgba(59, 130, 246, 0.14);
  --emerald: #10b981;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', -apple-system, BlinkMacSystemFont, sans-serif;
  line-height: 1.75;
  -webkit-font-smoothing: antialiased;
}
a { color: #60a5fa; text-decoration: none; }
a:hover { text-decoration: underline; }
.topbar {
  position: sticky;
  top: 0;
  z-index: 50;
  background: rgba(10, 11, 16, 0.92);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
}
.topbar-inner {
  max-width: 1020px;
  margin: 0 auto;
  padding: 12px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--text-strong);
  font-weight: 900;
  font-size: 16px;
  letter-spacing: 0.8px;
  text-decoration: none;
}
.brand:hover { text-decoration: none; opacity: 0.92; }
.nav-links {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 13.5px;
  font-weight: 600;
}
.nav-links a {
  color: #cbd5e1;
  padding: 5px 10px;
  border-radius: 6px;
  transition: background 0.15s ease, color 0.15s ease;
}
.nav-links a:hover, .nav-links a.active {
  background: var(--accent-soft);
  color: #93c5fd;
  text-decoration: none;
}
.nav-links a.cta {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: #ffffff;
  padding: 6px 12px;
}
.nav-links a.cta:hover { opacity: 0.92; color: #ffffff; }
.container {
  max-width: 960px;
  margin: 0 auto;
  padding: 28px 20px 64px;
}
.breadcrumb {
  font-size: 12.5px;
  color: var(--muted);
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.breadcrumb a { color: var(--muted); }
.breadcrumb a:hover { color: #93c5fd; }
.article-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 32px;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--accent-soft);
  color: #60a5fa;
  border: 1px solid rgba(59, 130, 246, 0.28);
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
}
.article-header h1 {
  margin: 12px 0 14px;
  font-size: clamp(22px, 3.2vw, 30px);
  line-height: 1.38;
  color: var(--text-strong);
  word-break: keep-all;
}
.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding-bottom: 18px;
  margin-bottom: 24px;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
  color: var(--muted);
}
.app-open-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.04);
  color: #e2e8f0;
  font-size: 12.5px;
  font-weight: 600;
}
.app-open-link:hover {
  background: var(--accent-soft);
  border-color: rgba(59, 130, 246, 0.45);
  color: #93c5fd;
  text-decoration: none;
}
.article-body h2 {
  font-size: 20px;
  line-height: 1.4;
  margin: 30px 0 12px;
  color: var(--text-strong);
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.14);
  scroll-margin-top: 76px;
}
.toc-box {
  background: rgba(15, 23, 42, 0.65);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px 20px;
  margin: 0 0 24px;
}
.toc-title {
  font-size: 13px;
  font-weight: 700;
  color: #93c5fd;
  margin: 0 0 10px;
  letter-spacing: 0.3px;
}
.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 6px 18px;
}
.toc-list li a {
  font-size: 13.5px;
  color: #cbd5e1;
  line-height: 1.5;
  display: inline-block;
}
.toc-list li a:hover {
  color: #60a5fa;
  text-decoration: underline;
}
.exec-summary-box {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(59, 130, 246, 0.08));
  border: 1px solid rgba(59, 130, 246, 0.28);
  border-left: 4px solid #10b981;
  border-radius: 10px;
  padding: 16px 20px;
  margin: 0 0 20px;
}
.exec-summary-title {
  font-size: 13px;
  font-weight: 800;
  color: #34d399;
  margin: 0 0 8px;
  letter-spacing: 0.2px;
}
.exec-summary-metrics {
  font-size: 13.5px;
  font-weight: 600;
  color: #f8fafc;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 8px 12px;
  margin: 0 0 10px;
  line-height: 1.55;
}
.exec-summary-text {
  margin: 0;
  font-size: 14.5px;
  color: #e2e8f0;
  line-height: 1.72;
  word-break: keep-all;
}
.article-body h3 {
  font-size: 17px;
  line-height: 1.45;
  margin: 22px 0 10px;
  color: #f1f5f9;
}
.article-body p {
  margin: 0 0 15px;
  color: #cbd5e1;
  font-size: 15.5px;
  line-height: 1.82;
  word-break: keep-all;
}
.article-body ul, .article-body ol {
  margin: 8px 0 18px 22px;
  padding: 0;
}
.article-body li {
  margin-bottom: 8px;
  color: #e2e8f0;
  font-size: 15px;
  line-height: 1.72;
}
.article-body figure {
  margin: 20px 0;
  text-align: center;
}
.article-body img {
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: #0f141e;
}
.article-body figcaption {
  font-size: 12.5px;
  color: var(--muted);
  margin-top: 8px;
}
.table-wrap {
  overflow-x: auto;
  margin: 20px 0;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
}
.article-body table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
  text-align: left;
  background: rgba(15, 23, 42, 0.36);
}
.article-body th, .article-body td {
  border: 1px solid rgba(148, 163, 184, 0.28);
  padding: 11px 14px;
  color: #e2e8f0;
  vertical-align: top;
  line-height: 1.62;
  word-break: keep-all;
}
.article-body th.nowrap, .article-body td.nowrap {
  white-space: nowrap;
}
.article-body th.wrap, .article-body td.wrap {
  white-space: normal;
  min-width: 150px;
}
.article-body th {
  background: rgba(59, 130, 246, 0.16);
  border-bottom: 2px solid rgba(96, 165, 250, 0.42);
  color: #ffffff;
  font-weight: 700;
}
.article-body tbody tr:nth-child(even) td {
  background: rgba(255, 255, 255, 0.03);
}
.article-body tbody tr:hover td {
  background: rgba(59, 130, 246, 0.09);
}
.callout {
  background: rgba(59, 130, 246, 0.1);
  border-left: 4px solid var(--accent);
  padding: 14px 18px;
  border-radius: 8px;
  margin: 18px 0;
  color: #e2e8f0;
  font-size: 14.5px;
}
.article-body blockquote {
  border-left: 3px solid #64748b;
  padding: 4px 0 4px 14px;
  margin: 18px 0;
  color: var(--muted);
  font-size: 13.5px;
}
.article-body hr {
  border: none;
  border-top: 1px solid var(--border);
  margin: 24px 0;
}
.disclaimer {
  margin-top: 32px;
  padding: 18px 20px;
  background: rgba(245, 158, 11, 0.07);
  border: 1px solid rgba(245, 158, 11, 0.28);
  border-radius: 10px;
  font-size: 13px;
  color: #cbd5e1;
  line-height: 1.7;
}
.disclaimer-title {
  color: #fbbf24;
  font-weight: 700;
  margin-bottom: 6px;
}
.related-section {
  margin-top: 36px;
}
.related-section h2 {
  font-size: 18px;
  color: var(--text-strong);
  margin: 0 0 14px;
}
.post-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
}
.post-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  color: inherit;
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.post-card:hover {
  border-color: rgba(59, 130, 246, 0.5);
  transform: translateY(-2px);
  text-decoration: none;
}
.post-card-date {
  font-size: 12px;
  color: var(--muted);
}
.post-card-title {
  font-size: 15.5px;
  font-weight: 700;
  color: var(--text-strong);
  line-height: 1.45;
  word-break: keep-all;
}
.post-card-excerpt {
  font-size: 13.5px;
  color: var(--muted);
  line-height: 1.6;
}
.index-hero {
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.14), rgba(16, 185, 129, 0.08));
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 28px;
  margin-bottom: 24px;
}
.index-hero h1 {
  margin: 10px 0 10px;
  font-size: clamp(22px, 3vw, 28px);
  color: var(--text-strong);
}
.index-hero p {
  margin: 0;
  color: #cbd5e1;
  font-size: 14.5px;
  line-height: 1.75;
}
.index-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.index-item {
  display: block;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 22px 24px;
  color: inherit;
  text-decoration: none;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.index-item:hover {
  border-color: rgba(59, 130, 246, 0.55);
  background: var(--surface-2);
  text-decoration: none;
}
.index-item-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  color: var(--muted);
  margin-bottom: 8px;
}
.index-item h2 {
  margin: 0 0 8px;
  font-size: 18px;
  color: var(--text-strong);
  line-height: 1.45;
  word-break: keep-all;
}
.index-item p {
  margin: 0 0 12px;
  font-size: 14px;
  color: #94a3b8;
  line-height: 1.65;
}
.index-item-more {
  font-size: 13px;
  font-weight: 700;
  color: #60a5fa;
}
.site-footer {
  border-top: 1px solid var(--border);
  background: rgba(15, 20, 30, 0.8);
  padding: 24px 20px;
  font-size: 12.5px;
  color: var(--muted);
}
.footer-inner {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.footer-links {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
.footer-links a { color: var(--muted); }
.footer-links a:hover { color: #e2e8f0; }
@media (max-width: 640px) {
  .article-card { padding: 20px 16px; }
  .index-hero { padding: 20px 16px; }
  .index-item { padding: 18px 16px; }
  .topbar-inner { padding: 10px 14px; }
  .container { padding: 18px 14px 48px; }
}
""".strip()


def _esc(val: Any) -> str:
    return html.escape(str(val) if val is not None else "", quote=True)


def safe_post_id(post_id: str) -> str:
    pid = str(post_id or "").strip()
    if not pid or not _SAFE_ID_RE.match(pid):
        raise ValueError(f"정적 파일명으로 사용할 수 없는 게시글 ID입니다: {post_id!r}")
    return pid


def _atomic_write_text(target_path: Path, text: str) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=str(target_path.parent),
        prefix=f".{target_path.name}.",
        suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_name, target_path)
    except Exception:
        if os.path.exists(tmp_name):
            try:
                os.remove(tmp_name)
            except OSError:
                pass
        raise


def _extract_plain_text(blocks: List[Dict[str, Any]], max_len: int = 180) -> str:
    parts: List[str] = []
    for blk in blocks or []:
        if not isinstance(blk, dict):
            continue
        btype = blk.get("type")
        if btype in ("paragraph", "bulleted_list_item", "numbered_list_item", "callout"):
            txt = str(blk.get("text") or "").strip()
            if txt:
                parts.append(txt)
        if sum(len(x) for x in parts) >= max_len + 40:
            break
    joined = re.sub(r"\s+", " ", " ".join(parts)).strip()
    if len(joined) > max_len:
        return joined[:max_len].rstrip() + "..."
    return joined


def _resolve_static_image_src(raw_url: str) -> str:
    url = str(raw_url or "").strip()
    if not url:
        return ""
    if url.startswith(("http://", "https://", "data:image/", "/")):
        return url
    return "/" + url.lstrip("./")


def _resolve_og_image(
    blocks: List[Dict[str, Any]],
    site_base_url: str,
    post_id: str = "",
    root_dir: Optional[Path] = None,
) -> str:
    base = site_base_url.rstrip("/")
    if post_id and root_dir:
        card_rel = f"data/company_images/{post_id}_0_chart_card.webp"
        if (root_dir / "dajavata" / "dist" / card_rel).is_file():
            return f"{base}/{card_rel}"
    for blk in blocks or []:
        if isinstance(blk, dict) and blk.get("type") == "image":
            u = str(blk.get("url") or "").strip()
            if not u or u.startswith("data:"):
                continue
            if u.startswith(("http://", "https://")):
                return u
            return f"{base}/{u.lstrip('./')}"
    return f"{base}/og-image.png"


def _extract_ticker_code(post: Dict[str, Any]) -> str:
    pid = str(post.get("id") or "")
    # Upbit crypto (comp_YYYYMMDD_KRW-BTC)
    m_c = re.search(r"_(KRW-[A-Z0-9]{2,12})$", pid, re.IGNORECASE)
    if m_c:
        return m_c.group(1).upper()
    # KRX 6-char alphanumeric (comp_YYYYMMDD_005930 or 0091L0)
    m2 = re.search(r"_(\d[0-9A-Za-z]{5})$", pid)
    if m2:
        return m2.group(1).upper()
    # US equity ticker (comp_YYYYMMDD_NVDA or BRK-B, excluding guide_/pain_)
    m_us = re.match(r"^comp_\d{8}_([A-Z][A-Z0-9\-]{0,9})$", pid)
    if m_us:
        cand = m_us.group(1).upper()
        if not cand.startswith(("GUIDE", "PAIN")):
            return cand
    title = str(post.get("title") or "")
    m = re.search(r"\((\d[0-9A-Za-z]{5}|KRW-[A-Z0-9]{2,12}|[A-Z]{1,5}(?:-[A-Z])?)\)", title)
    return m.group(1).upper() if m else ""


def _probe_image_dims(src: str, root_dir: Optional[Path] = None) -> tuple[int, int]:
    """Read actual pixel width/height for local chart images to prevent CLS; fallback to 1200x720."""
    if root_dir and src.startswith("/"):
        cand = root_dir / "dajavata" / "dist" / src.lstrip("/")
        if cand.is_file():
            try:
                from PIL import Image
                with Image.open(cand) as im:
                    w, h = im.size
                    if w > 0 and h > 0:
                        return int(w), int(h)
            except Exception:
                pass
    return 1200, 720


_FAQ_HEADING_RE = re.compile(r"^Q\d*\.\s*(.+)$", re.IGNORECASE)
_TOKEN_RE = re.compile(r"[가-힣]{2,}|[A-Za-z0-9]{2,}")
_STOP_TOKENS = {
    "분석", "기업", "차트", "주가", "실적", "전망", "심층", "기준", "종목", "리포트",
    "다자바타", "개요", "핵심", "진단", "흐름", "전략", "밸류에이션", "수급", "투자", "시장",
    "최근", "분기", "연간", "대비", "기반", "구조", "요인", "포인트", "체크포인트", "신규", "상장",
}


def _extract_toc_items(blocks: List[Dict[str, Any]]) -> List[tuple[str, str]]:
    """Extract (anchor_id, text) pairs for all H2 headings in document order."""
    items: List[tuple[str, str]] = []
    sec_num = 0
    for blk in blocks or []:
        if not isinstance(blk, dict) or blk.get("type") != "heading":
            continue
        lvl = blk.get("level", 2)
        if lvl not in (2, 3):
            lvl = 2
        if lvl == 2:
            txt = str(blk.get("text") or "").strip()
            if txt:
                sec_num += 1
                items.append((f"sec-{sec_num}", txt))
    return items


def _extract_faq_pairs(blocks: List[Dict[str, Any]]) -> List[tuple[str, str]]:
    """Extract Q&A pairs (level-3 headings starting with 'Q1.' + following paragraphs) for FAQPage JSON-LD."""
    pairs: List[tuple[str, str]] = []
    blks = blocks or []
    n = len(blks)
    for i, blk in enumerate(blks):
        if not isinstance(blk, dict) or blk.get("type") != "heading" or blk.get("level") != 3:
            continue
        raw_q = str(blk.get("text") or "").strip()
        m = _FAQ_HEADING_RE.match(raw_q)
        if not m:
            continue
        q_clean = m.group(1).strip()
        ans_parts: List[str] = []
        for j in range(i + 1, n):
            nxt = blks[j]
            if not isinstance(nxt, dict):
                continue
            nt = nxt.get("type")
            if nt in ("heading", "divider", "callout", "quote", "image"):
                break
            if nt == "paragraph":
                t = str(nxt.get("text") or "").strip()
                if t:
                    ans_parts.append(t)
        if q_clean and ans_parts:
            pairs.append((q_clean, " ".join(ans_parts)))
    return pairs


def _post_keywords(post: Dict[str, Any]) -> set[str]:
    title = str(post.get("title") or "")
    snippet = _extract_plain_text(post.get("blocks") or [], max_len=240)
    tokens = {tok.lower() for tok in _TOKEN_RE.findall(f"{title} {snippet}")}
    return {t for t in tokens if t not in _STOP_TOKENS and not t.isdigit()}


def _select_related_posts(
    current_post: Dict[str, Any],
    all_posts: List[Dict[str, Any]],
    limit: int = 6,
) -> List[Dict[str, Any]]:
    """Prefer thematically similar posts by keyword overlap, then fill remaining slots with latest posts."""
    cur_pid = str(current_post.get("id") or "").strip()
    cur_kw = _post_keywords(current_post)
    candidates: List[tuple[int, int, Dict[str, Any]]] = []
    for idx, other in enumerate(all_posts or []):
        if not isinstance(other, dict):
            continue
        oid = str(other.get("id") or "").strip()
        if not oid or oid == cur_pid or not _SAFE_ID_RE.match(oid):
            continue
        overlap = len(cur_kw & _post_keywords(other)) if cur_kw else 0
        # Sort: higher overlap first (if >= 2 meaningful shared keywords), then original recency order
        score = overlap if overlap >= 2 else 0
        candidates.append((score, -idx, other))
    candidates.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [c[2] for c in candidates[:limit]]


def _blocks_to_semantic_html(
    blocks: List[Dict[str, Any]],
    fallback_alt: str,
    root_dir: Optional[Path] = None,
) -> str:
    if not blocks:
        return "<p>본문 내용이 없습니다.</p>"

    out: List[str] = []
    list_buf: Optional[str] = None
    h2_counter = 0

    def close_list() -> None:
        nonlocal list_buf
        if list_buf:
            out.append("</ul>" if list_buf == "ul" else "</ol>")
            list_buf = None

    for blk in blocks:
        if not isinstance(blk, dict):
            continue
        btype = blk.get("type")
        text = str(blk.get("text") or "")

        if btype == "bulleted_list_item":
            if list_buf != "ul":
                close_list()
                out.append("<ul>")
                list_buf = "ul"
            out.append(f"<li>{_esc(text)}</li>")
            continue

        if btype == "numbered_list_item":
            if list_buf != "ol":
                close_list()
                out.append("<ol>")
                list_buf = "ol"
            out.append(f"<li>{_esc(text)}</li>")
            continue

        close_list()

        if btype == "heading":
            lvl = blk.get("level", 2)
            lvl = 2 if lvl not in (2, 3) else lvl
            if lvl == 2 and text.strip():
                h2_counter += 1
                out.append(f'<h2 id="sec-{h2_counter}">{_esc(text)}</h2>')
            else:
                out.append(f"<h{lvl}>{_esc(text)}</h{lvl}>")
        elif btype == "paragraph":
            body = _esc(text).replace("\n", "<br>")
            out.append(f"<p>{body}</p>")
        elif btype == "image":
            src = _resolve_static_image_src(str(blk.get("url") or ""))
            if not src:
                continue
            cap = str(blk.get("caption") or "").strip()
            alt = cap or fallback_alt
            w, h = _probe_image_dims(src, root_dir=root_dir)
            cap_html = f"<figcaption>{_esc(cap)}</figcaption>" if cap else ""
            out.append(
                f'<figure><img src="{_esc(src)}" alt="{_esc(alt)}" width="{w}" height="{h}" decoding="async">{cap_html}</figure>'
            )
        elif btype == "table":
            rows = blk.get("rows") or []
            has_header = bool(blk.get("has_header", True))
            valid_rows = [r for r in rows if isinstance(r, list)]
            out.append('<div class="table-wrap"><table>')
            body_start = 0
            if has_header and valid_rows:
                hdr_cells = "".join(
                    f'<th class="{"wrap" if len(str(c or "")) > 16 else "nowrap"}">{_esc(c)}</th>'
                    for c in valid_rows[0]
                )
                out.append(f"<thead><tr>{hdr_cells}</tr></thead>")
                body_start = 1
            if len(valid_rows) > body_start:
                out.append("<tbody>")
                for row in valid_rows[body_start:]:
                    cells = "".join(
                        f'<td class="{"wrap" if len(str(c or "")) > 22 else "nowrap"}">{_esc(c)}</td>'
                        for c in row
                    )
                    out.append(f"<tr>{cells}</tr>")
                out.append("</tbody>")
            out.append("</table></div>")
        elif btype == "callout":
            out.append(f'<div class="callout">{_esc(text).replace(chr(10), "<br>")}</div>')
        elif btype == "quote":
            out.append(f"<blockquote>{_esc(text)}</blockquote>")
        elif btype == "divider":
            out.append("<hr>")

    close_list()
    return re.sub(r"www\.dajavata\.com", "dajavata.com", "\n".join(out), flags=re.IGNORECASE)


def _render_topbar(active: str = "company", scanner_href: str = "/?view=scanner") -> str:
    comp_cls = ' class="active"' if active == "company" else ""
    return f"""<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="/">{_BRAND_SVG}<span>DAJAVATA</span></a>
    <nav class="nav-links" aria-label="주요 메뉴">
      <a href="/briefing/">시황 브리핑</a>
      <a href="/themes/">주도 테마</a>
      <a href="/company/"{comp_cls}>기업분석</a>
      <a href="/guide/">기능 가이드</a>
      <a href="/learning/">학습 자료</a>
      <a href="{_esc(scanner_href)}" rel="nofollow">AI 차트 스캐너</a>
      <a href="/?view=quant" rel="nofollow">퀀트 허브</a>
      <a class="cta" href="/">실시간 플랫폼</a>
    </nav>
  </div>
</header>"""


def _render_footer() -> str:
    yr = datetime.now(timezone(timedelta(hours=9))).year
    return f"""<footer class="site-footer">
  <div class="footer-inner">
    <div>© {yr} DAJAVATA(다자바타) · 금융 데이터 분석 및 기업 리서치 플랫폼</div>
    <div class="footer-links">
      <a href="/">메인 홈</a>
      <a href="/briefing/">시황 브리핑</a>
      <a href="/themes/">주도 테마</a>
      <a href="/company/">기업분석 전체 목록</a>
      <a href="/guide/">기능 가이드</a>
      <a href="/learning/">학습 자료</a>
      <a href="/about">사이트 소개</a>
      <a href="/privacy">개인정보처리방침</a>
      <a href="/terms">이용약관·면책</a>
      <a href="/contact">고객 지원</a>
    </div>
  </div>
</footer>"""


def _format_seo_title(raw_title: str) -> str:
    """Keep <title> concise so Google does not truncate or rewrite long report headlines."""
    clean = str(raw_title or "").strip()
    if len(clean) <= 52:
        return f"{clean} | DAJAVATA"
    return clean


def _render_learning_cluster_box() -> str:
    return """<aside class="toc-box" aria-label="리포트 지표 학습 가이드" style="margin:24px 0 0;">
        <div class="toc-title">📖 이 리포트에 쓰인 차트 지표 해설 (인터랙티브 학습 가이드)</div>
        <ul class="toc-list">
          <li><a href="/learning/learn_20261213_investor_accum">외국인·기관 매집 가격대(추정 평단가) &amp; 미국 VPVR 원리</a></li>
          <li><a href="/learning/learn_20261210_ict_smc">ICT·SMC 스마트머니 8대 구조(OB·FVG·IFVG·BPR) 해석법</a></li>
          <li><a href="/learning/learn_20261210_ma_volume">이동평균선(5·20·60·120·240일) 배열과 거래량 추세 읽기</a></li>
          <li><a href="/learning/learn_20261210_bb_rsi">볼린저밴드(%B·밴드폭)와 Wilder RSI(14) 모멘텀 해석법</a></li>
        </ul>
      </aside>"""


def _count_article_chars_and_read_min(blocks: List[Dict[str, Any]]) -> tuple[int, int]:
    """Return (non_space_char_count, estimated_reading_minutes) for Schema.org wordCount & meta display."""
    parts: List[str] = []
    for blk in blocks or []:
        if not isinstance(blk, dict):
            continue
        if blk.get("type") in ("heading", "paragraph", "bulleted_list_item", "numbered_list_item", "callout", "quote"):
            txt = str(blk.get("text") or "").strip()
            if txt:
                parts.append(txt)
    chars_no_space = len(re.sub(r"\s+", "", "".join(parts)))
    read_min = max(1, round(chars_no_space / 550))
    return chars_no_space, read_min


def _extract_exec_summary(blocks: List[Dict[str, Any]]) -> tuple[str, str]:
    """Extract factual (metrics_line, closing_summary) from existing callout blocks for top-of-page citability."""
    metrics_line = ""
    closing_line = ""
    for blk in blocks or []:
        if not isinstance(blk, dict) or blk.get("type") != "callout":
            continue
        txt = str(blk.get("text") or "").strip()
        if not txt:
            continue
        if txt.startswith("핵심 관전 포인트 요약:"):
            closing_line = txt.split(":", 1)[1].strip()
        elif not metrics_line and ("|" in txt or re.search(r"시가총액|PER|PBR", txt)):
            metrics_line = txt
    return metrics_line, closing_line


def _render_exec_summary_box(blocks: List[Dict[str, Any]], fallback_desc: str) -> str:
    metrics_line, closing_line = _extract_exec_summary(blocks)
    summary_text = closing_line or fallback_desc
    if not metrics_line and not summary_text:
        return ""
    metrics_html = (
        f'<div class="exec-summary-metrics">{_esc(metrics_line)}</div>'
        if metrics_line
        else ""
    )
    text_html = f'<p class="exec-summary-text">{_esc(summary_text)}</p>' if summary_text else ""
    return (
        '<section class="exec-summary-box" aria-label="리포트 핵심 요약">'
        '<div class="exec-summary-title">📌 리포트 핵심 요약 (Quick Scan)</div>'
        f"{metrics_html}{text_html}"
        "</section>"
    )


def _extract_company_name_from_title(title: str, ticker_code: str) -> str:
    if ticker_code:
        m = re.search(rf"([가-힣A-Za-z0-9·&]+)\s*\(\s*{re.escape(ticker_code)}\s*\)", title)
        if m:
            return m.group(1).strip()
    return ""


def _resolve_og_image_info(
    blocks: List[Dict[str, Any]],
    site_base_url: str,
    root_dir: Optional[Path] = None,
    post_id: str = "",
) -> tuple[str, int, int]:
    base = site_base_url.rstrip("/")
    if post_id and root_dir:
        card_rel = f"/data/company_images/{post_id}_0_chart_card.webp"
        if (root_dir / "dajavata" / "dist" / card_rel.lstrip("/")).is_file():
            w, h = _probe_image_dims(card_rel, root_dir=root_dir)
            return f"{base}{card_rel}", w, h
    for blk in blocks or []:
        if isinstance(blk, dict) and blk.get("type") == "image":
            u = str(blk.get("url") or "").strip()
            if not u or u.startswith("data:"):
                continue
            rel_src = _resolve_static_image_src(u)
            w, h = _probe_image_dims(rel_src, root_dir=root_dir)
            abs_url = u if u.startswith(("http://", "https://")) else f"{base}/{u.lstrip('./')}"
            return abs_url, w, h
    return f"{base}/og-image.png", 1200, 630


def build_post_static_html(
    post: Dict[str, Any],
    all_posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
    root_dir: Optional[Path] = None,
) -> str:
    """Build a standalone, crawlable static HTML page for one company analysis post."""
    pid = safe_post_id(post["id"])
    base = site_base_url.rstrip("/")
    title = str(post.get("title") or "").strip()
    date_str = str(post.get("date") or "").strip() or datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")
    blocks = post.get("blocks") or []

    canon_url = f"{base}/company/{pid}"
    spa_url = f"/?view=company-detail&id={pid}"
    ticker_code = _extract_ticker_code(post)
    scanner_url = f"/?view=scanner&code={ticker_code}" if ticker_code else "/?view=scanner"
    desc = _extract_plain_text(blocks, max_len=155) or f"{title} - 다자바타 기업 개요 및 ICT·SMC 차트 심층 분석"
    og_image, og_w, og_h = _resolve_og_image_info(blocks, base, root_dir=root_dir, post_id=pid)
    body_html = _blocks_to_semantic_html(blocks, fallback_alt=title, root_dir=root_dir)
    chars_no_space, read_min = _count_article_chars_and_read_min(blocks)
    exec_summary_html = _render_exec_summary_box(blocks, desc)
    company_name = _extract_company_name_from_title(title, ticker_code)

    article_ld: Dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": title,
        "description": desc,
        "inLanguage": "ko-KR",
        "wordCount": chars_no_space,
        "datePublished": date_str,
        "dateModified": date_str,
        "mainEntityOfPage": {"@type": "WebPage", "@id": canon_url},
        "image": {
            "@type": "ImageObject",
            "url": og_image,
            "width": og_w,
            "height": og_h,
        },
        "author": {
            "@type": "Organization",
            "name": "DAJAVATA 리서치",
            "url": f"{base}/about",
        },
        "publisher": {
            "@type": "Organization",
            "name": "DAJAVATA",
            "url": f"{base}/",
            "logo": {
                "@type": "ImageObject",
                "url": f"{base}/icon-512.png",
                "width": 512,
                "height": 512,
            },
        },
    }
    if ticker_code:
        if ticker_code.startswith("KRW-"):
            about_obj: Dict[str, Any] = {
                "@type": "FinancialProduct",
                "tickerSymbol": f"UPBIT:{ticker_code}",
            }
        elif re.fullmatch(r"\d[0-9A-Z]{5}", ticker_code):
            about_obj = {
                "@type": "Corporation",
                "tickerSymbol": f"KRX:{ticker_code}",
            }
        else:
            about_obj = {
                "@type": "Corporation",
                "tickerSymbol": f"US:{ticker_code}",
            }
        if company_name:
            about_obj["name"] = company_name
        article_ld["about"] = about_obj
    breadcrumb_ld = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "DAJAVATA 홈", "item": f"{base}/"},
            {"@type": "ListItem", "position": 2, "name": "기업개요 및 차트분석", "item": f"{base}/company/"},
            {"@type": "ListItem", "position": 3, "name": title, "item": canon_url},
        ],
    }

    related_cards: List[str] = []
    for other in _select_related_posts(post, all_posts, limit=6):
        oid = str(other.get("id") or "").strip()
        otitle = str(other.get("title") or "").strip()
        odate = str(other.get("date") or "").strip()
        oexcerpt = _extract_plain_text(other.get("blocks") or [], max_len=95)
        related_cards.append(
            f'<a class="post-card" href="/company/{_esc(oid)}">'
            f'<span class="post-card-date">{_esc(odate)}</span>'
            f'<span class="post-card-title">{_esc(otitle)}</span>'
            f'<span class="post-card-excerpt">{_esc(oexcerpt)}</span>'
            f"</a>"
        )

    related_html = ""
    if related_cards:
        related_html = (
            '<section class="related-section" aria-label="다른 기업분석 리포트">'
            "<h2>연관 및 최신 기업개요 · 차트분석 리포트</h2>"
            f'<div class="post-grid">{"".join(related_cards)}</div>'
            "</section>"
        )

    toc_items = _extract_toc_items(blocks)
    toc_html = ""
    if len(toc_items) >= 3:
        toc_lis = "".join(
            f'<li><a href="#{_esc(anchor)}">{_esc(label)}</a></li>'
            for anchor, label in toc_items
        )
        toc_html = (
            '<nav class="toc-box" aria-label="리포트 목차">'
            '<div class="toc-title">목차 (바로가기)</div>'
            f'<ul class="toc-list">{toc_lis}</ul>'
            "</nav>"
        )

    faq_pairs = _extract_faq_pairs(blocks)
    faq_script_tag = ""
    if faq_pairs:
        faq_ld = {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": q_txt,
                    "acceptedAnswer": {"@type": "Answer", "text": a_txt},
                }
                for q_txt, a_txt in faq_pairs
            ],
        }
        faq_json = json.dumps(faq_ld, ensure_ascii=False).replace("</", "<\\/")
        faq_script_tag = f'\n  <script type="application/ld+json">{faq_json}</script>'

    article_json = json.dumps(article_ld, ensure_ascii=False).replace("</", "<\\/")
    breadcrumb_json = json.dumps(breadcrumb_ld, ensure_ascii=False).replace("</", "<\\/")
    seo_title = _format_seo_title(title)

    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{_esc(seo_title)}</title>
  <meta name="description" content="{_esc(desc)}">
  <link rel="canonical" href="{_esc(canon_url)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="DAJAVATA">
  <meta property="og:title" content="{_esc(seo_title)}">
  <meta property="og:description" content="{_esc(desc)}">
  <meta property="og:url" content="{_esc(canon_url)}">
  <meta property="og:image" content="{_esc(og_image)}">
  <meta property="article:published_time" content="{_esc(date_str)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0a0b10">
  <meta name="google-adsense-account" content="ca-pub-1550353566137169">
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1550353566137169" crossorigin="anonymous"></script>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin="anonymous">
  <link rel="preload" as="style" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <script type="application/ld+json">{article_json}</script>
  <script type="application/ld+json">{breadcrumb_json}</script>{faq_script_tag}
  <style>{_COMMON_CSS}</style>
</head>
<body>
  {_render_topbar("company", scanner_href=scanner_url)}
  <main class="container">
    <nav class="breadcrumb" aria-label="경로">
      <a href="/">홈</a><span>›</span>
      <a href="/company/">기업개요 및 차트분석</a><span>›</span>
      <span>{_esc(title)}</span>
    </nav>
    <article class="article-card">
      <header class="article-header">
        <span class="badge">기업분석 리서치</span>
        <h1>{_esc(title)}</h1>
        <div class="meta-row">
          <span>작성일: <time datetime="{_esc(date_str)}">{_esc(date_str)}</time> · 작성: DAJAVATA 리서치 · 읽기 약 {read_min}분</span>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <a class="app-open-link" href="{_esc(scanner_url)}" rel="nofollow">실시간 AI 차트 분석 →</a>
            <a class="app-open-link" href="{_esc(spa_url)}" rel="nofollow">앱에서 열기</a>
          </div>
        </div>
      </header>
      {exec_summary_html}
      {toc_html}
      <div class="article-body">
        {body_html}
      </div>
      {_render_learning_cluster_box()}
      <aside class="disclaimer" aria-label="투자 유의사항">
        <div class="disclaimer-title">투자 유의사항 및 법적 면책 고지 (Disclaimer)</div>
        본 리포트는 금융감독원 전자공시(OpenDART) 및 공개 시장 데이터를 바탕으로 작성된 정보 제공 목적의 분석 자료이며,
        특정 종목에 대한 매수·매도 권유나 투자 자문이 아닙니다. 모든 투자의 최종 판단과 책임은 투자자 본인에게 있습니다.
      </aside>
    </article>
    {related_html}
  </main>
  {_render_footer()}
</body>
</html>
"""


def build_company_index_html(
    all_posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
) -> str:
    """Build the crawlable index page at dajavata/dist/company/index.html."""
    base = site_base_url.rstrip("/")
    canon_url = f"{base}/company/"
    desc = (
        "다자바타(DAJAVATA) 기업개요 및 차트분석 아카이브. 국내 주요 상장 기업의 연결 재무실적, "
        "지배구조, 밸류에이션(PER·PBR), 2년 이동평균선 추세 및 ICT·SMC 스마트머니 기술적 분석 리포트를 제공합니다."
    )

    items_html: List[str] = []
    item_list_ld: List[Dict[str, Any]] = []
    for idx, post in enumerate(all_posts, 1):
        if not isinstance(post, dict):
            continue
        pid = str(post.get("id") or "").strip()
        if not pid or not _SAFE_ID_RE.match(pid):
            continue
        title = str(post.get("title") or "").strip()
        date_str = str(post.get("date") or "").strip()
        excerpt = _extract_plain_text(post.get("blocks") or [], max_len=210)
        url_rel = f"/company/{pid}"
        url_abs = f"{base}{url_rel}"
        items_html.append(
            f'<a class="index-item" href="{_esc(url_rel)}">'
            f'<div class="index-item-meta"><span class="badge">기업분석</span><span>{_esc(date_str)}</span></div>'
            f"<h2>{_esc(title)}</h2>"
            f"<p>{_esc(excerpt)}</p>"
            f'<span class="index-item-more">심층 리포트 전체 읽기 →</span>'
            f"</a>"
        )
        item_list_ld.append(
            {
                "@type": "ListItem",
                "position": idx,
                "url": url_abs,
                "name": title,
            }
        )

    collection_ld = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": "기업개요 및 차트분석 | DAJAVATA(다자바타)",
        "description": desc,
        "url": canon_url,
        "mainEntity": {
            "@type": "ItemList",
            "itemListElement": item_list_ld,
        },
    }
    collection_json = json.dumps(collection_ld, ensure_ascii=False).replace("</", "<\\/")
    list_body = "".join(items_html) if items_html else "<p>등록된 기업분석 리포트가 아직 없습니다.</p>"

    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>기업개요 및 차트분석 | DAJAVATA(다자바타)</title>
  <meta name="description" content="{_esc(desc)}">
  <link rel="canonical" href="{_esc(canon_url)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="DAJAVATA">
  <meta property="og:title" content="기업개요 및 차트분석 | DAJAVATA(다자바타)">
  <meta property="og:description" content="{_esc(desc)}">
  <meta property="og:url" content="{_esc(canon_url)}">
  <meta property="og:image" content="{_esc(base)}/og-image.png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0a0b10">
  <meta name="google-adsense-account" content="ca-pub-1550353566137169">
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1550353566137169" crossorigin="anonymous"></script>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin="anonymous">
  <link rel="preload" as="style" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <script type="application/ld+json">{collection_json}</script>
  <style>{_COMMON_CSS}</style>
</head>
<body>
  {_render_topbar("company")}
  <main class="container">
    <nav class="breadcrumb" aria-label="경로">
      <a href="/">홈</a><span>›</span><span>기업개요 및 차트분석</span>
    </nav>
    <section class="index-hero">
      <span class="badge">DAJAVATA RESEARCH · 총 {len(items_html)}편</span>
      <h1>기업개요 및 차트분석 리포트</h1>
      <p>
        금융감독원 전자공시(OpenDART) 재무제표와 한국거래소(KRX) 시세 데이터를 결합해,
        국내 주요 상장사의 사업 구조·연결 실적·동종업계 밸류에이션·2년 이동평균선 추세·ICT/SMC 스마트머니 구조(OB·FVG·IFVG·BPR)·모멘텀(볼린저밴드·Wilder RSI)을 심층 분석합니다.
      </p>
    </section>
    <section class="index-list" aria-label="기업분석 리포트 목록">
      {list_body}
    </section>
  </main>
  {_render_footer()}
</body>
</html>
"""


def generate_company_static_site(
    root_dir: Path,
    posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
) -> List[Path]:
    """Generate /company/index.html and /company/{id}.html under root_dir/dajavata/dist/company."""
    out_dir = root_dir / config.COMPANY_STATIC_REL_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    written: List[Path] = []

    valid_posts = [
        p for p in (posts or [])
        if isinstance(p, dict) and str(p.get("id") or "").strip() and _SAFE_ID_RE.match(str(p.get("id")).strip())
    ]

    index_path = out_dir / "index.html"
    _atomic_write_text(index_path, build_company_index_html(valid_posts, site_base_url=site_base_url))
    written.append(index_path)

    expected_names = {"index.html"}
    for post in valid_posts:
        pid = safe_post_id(post["id"])
        fname = f"{pid}.html"
        expected_names.add(fname)
        post_path = out_dir / fname
        _atomic_write_text(
            post_path,
            build_post_static_html(post, valid_posts, site_base_url=site_base_url, root_dir=root_dir),
        )
        written.append(post_path)

    # Remove stale static post HTML files whose posts were deleted from company_db.json
    for existing_html in out_dir.glob("*.html"):
        if existing_html.name not in expected_names:
            try:
                existing_html.unlink()
            except OSError:
                pass

    return written


def build_llms_txt(
    posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
) -> str:
    """Build a concise, factual v179-synced /llms.txt index of DAJAVATA static research & interactive learning pages."""
    base = site_base_url.rstrip("/")
    lines = [
        "# DAJAVATA (다자바타)",
        "",
        "> 국내 코스피·코스닥 4,200+ 및 미국 6,000+ 전 종목의 실시간 테마 수급, 외인·기관 추정 매집 가격대, ICT·SMC 차트 스캐너, 글로벌 퀀트 허브, 심층 기업분석 리포트를 무료로 제공하는 금융 데이터 분석 플랫폼입니다.",
        "",
        "## 핵심 서비스",
        f"- [메인 홈 · 글로벌 마켓 브리핑 & 시가총액 히트맵]({base}/): 28개 글로벌 지수 상황판, 국장·미장·테마 스퀘어 트리맵 히트맵, RRG 섹터 로테이션 레이더",
        f"- [DAJAVATA 마켓 인텔리전스 (PULSE) 가이드]({base}/guide/market-note): 야간선물·글로벌 반도체 상관 보드, Cboe VIX 기간구조·미 연준 FRED 5대 거시 레짐·Kalshi 실자금 예측시장 보드, KR/US 공포·탐욕 & 20일 ADR, 관세청 10대 품목 월별 수출입 실적, SEIBro 의무보유 해제·공모주 청약 레이더, 5년 시장 밸류에이션 밴드",
        f"- [실시간 속보 · 공시 와이어 (LIVE) 가이드]({base}/guide/news-wire): 국내 실시간 속보·특징주·OpenDART 공시, 미국 외신 한글 자동번역, 미국 SEC EDGAR 공식 Form 8-K 주요공시·Form 4 내부자 거래 및 1클릭 종목 차트·브리핑 연동",
        f"- [AI 차트 스캐너 가이드]({base}/guide/chart-scanner): 국내 4,200+ · 미국 6,000+ · 업비트 원화 코인(`KRW-*`) 24시간 실시간 WebSocket 움직이는 캔들, 8대 ICT·SMC 구름대(OB·FVG·IFVG·BPR), 외인·기관 추정 매집 가격대, 125+ 퀀트·지표 엔진(37대 내장 + 80종 공식 보조지표 도서관), 멀티탭·4색 깃발·비율 캔들(`A÷B`)·6종 차트 유형, 2분할 MTF 및 4·6분할 멀티차트 5종 동기화, 3-Fold 워크포워드 백테스터",
        f"- [글로벌 퀀트 허브 가이드]({base}/guide/quant-hub): KR/US 급등 포착, 낙폭과대 우량주, 동종업계 피어 비교, ETF 파인더(3종 거치+적립 DCA·환율 반영 비교기), 실적·경제 캘린더(과거 FOMC·미국 CPI 실측 시장 반응표 & `.ics`), 머니 플로우(미국 국채 1M~30Y 수익률 곡선·예탁금·MMF·CFTC COT·FINRA Reg SHO)",
        f"- [크립토 실시간 차익 데스크 가이드]({base}/guide/crypto-desk): 업비트 WebSocket 24시간 실시간 티커, 업비트 USDT 기준 김치 프리미엄(90종·역프 필터), Bybit·Gate·Bitget 8시간 정규화 펀딩비 차익(60종·연환산 APR), 원화 마켓 주의/급등 경보 레이더",
        f"- [DAJAVATA 전체 문서 인덱스 (llms-full.txt)]({base}/llms-full.txt): 전체 기능 가이드·학습 자료·기업분석 리포트 통합 텍스트 카탈로그",
        f"- [DAJAVATA RSS 2.0 피드]({base}/rss.xml): 기업분석 리포트·학습 자료·기능 가이드 최신 글 전체 본문 RSS 피드",
        f"- [기업개요 및 차트분석 아카이브]({base}/company/): OpenDART 연결 재무제표·KRX 수급·2년 이동평균선·ICT/SMC 3단 차트 심층 리포트",
        f"- [기술적 분석 학습 아카데미]({base}/learning/): 인터랙티브 3D 아이소메트릭 계측기 도해 포함 실전 차트·수급 학습 가이드",
        f"- [데일리 증시 시황 브리핑 아카이브 (Static HTML)]({base}/briefing/): 최근 14거래일 국내·글로벌 주요 지수 및 당일 주도 테마 TOP 10 일별 자동 리포트",
        f"- [국내 증시 전체 주도 테마 아카이브 (Static HTML)]({base}/themes/): 코스피·코스닥 전체 264+ 주도 테마의 1일·3일 수급, 대장주, 구성 종목 PER/PBR 및 AI 차트 바로가기",
        "",
        "## 대표 기능 가이드 (Static HTML)",
        f"- [DAJAVATA 기능 가이드 허브]({base}/guide/)",
        f"- [AI 차트 스캐너 · 37대 퀀트 엔진 및 통합 시그널 타임라인 가이드]({base}/guide/chart-scanner)",
        f"- [공식 보조지표 도서관 · 파라미터 튜닝 & 프리셋 가이드]({base}/guide/formula-studio)",
        f"- [외국인·기관 추정 매집가 & 미국 VPVR 매물대 분석 가이드]({base}/guide/accumulation)",
        f"- [1R 리스크 계산기 · 수수료 반영 손익분기 & 1호가 민감도 가이드]({base}/guide/risk-calculator)",
        f"- [한·미 증시 실적·배당·IPO·거시 일정 캘린더 가이드]({base}/guide/us-calendar)",
        f"- [한·미 ETF 파인더 & RRG 4사분면 자금 순환 레이더 가이드]({base}/guide/etf-compare)",
        f"- [포트폴리오 X-Ray · 상관관계·변동성·환노출/환헤지 진단 가이드]({base}/guide/portfolio-xray)",
        f"- [크립토 실시간 차익 데스크 · 업비트 김프·펀딩비·24h WS 차트 가이드]({base}/guide/crypto-desk)",
        "",
        "## 인터랙티브 학습 가이드 (Static HTML)",
        f"- [외국인·기관 매집 가격대(추정 평단가) & 미국 VPVR 원리]({base}/learning/learn_20261213_investor_accum): 잔고 추적형(Running Inventory) 평단가, 30구간 매물대, 미국 대량거래 VPVR (3D 도해 포함)",
        f"- [ICT·SMC 스마트머니 8대 구조(OB·FVG·IFVG·BPR) 해석법]({base}/learning/learn_20261210_ict_smc): 오더블록·공정가치갭·무효화·IFVG·BPR 원리 (3D 도해 포함)",
        f"- [이동평균선(5·20·60·120·240일) 배열과 거래량 추세 읽기]({base}/learning/learn_20261210_ma_volume): 장단기 이평선 정배열·이격도·거래량 동반 돌파 해석",
        f"- [볼린저밴드(%B·밴드폭)와 Wilder RSI(14) 모멘텀 해석법]({base}/learning/learn_20261210_bb_rsi): 변동성 스퀴즈·과열/침체 구간 점검 기준",
        "",
        "## 최신 기업개요 및 차트분석 리포트 (Static HTML)",
    ]

    valid_posts = [
        p for p in (posts or [])
        if isinstance(p, dict) and str(p.get("id") or "").strip() and _SAFE_ID_RE.match(str(p.get("id")).strip())
    ]
    for post in valid_posts[:50]:
        pid = safe_post_id(post["id"])
        title = str(post.get("title") or "").strip()
        date_str = str(post.get("date") or "").strip()
        lines.append(f"- [{title}]({base}/company/{pid}) ({date_str})")

    lines.extend([
        "",
        "## 사이트 신뢰 정보 및 데이터 출처",
        f"- [사이트 소개 및 분석 방법론]({base}/about)",
        f"- [개인정보처리방침 (Local-First · Zero-PII)]({base}/privacy)",
        f"- [이용약관 및 투자 면책 고지]({base}/terms)",
        f"- [고객 지원 및 FAQ]({base}/contact)",
        "",
        "## 데이터 출처 및 투자 유의사항",
        "- 주요 데이터 출처: 금융감독원 전자공시(OpenDART), 미국 SEC EDGAR(Form 8-K/Form 4), 한국거래소(KRX) 및 네이버 금융 공개 시세·수급(하나은행 공식 매매기준율), 관세청 수출입 무역통계(공공데이터포털), 한국예탁결제원(SEIBro), Yahoo Finance, Cboe VIX 기간구조, 미 연준 FRED 5대 거시 레짐, Kalshi 예측시장, FINRA Reg SHO 공매도 거래량, US Treasury OFR, CFTC COT, Nasdaq IPO Calendar.",
        "- 본 플랫폼의 모든 데이터, 차트 지표, 리포트는 정보 제공 및 학습 목적이며 특정 종목의 매수·매도 권유나 투자 자문이 아닙니다.",
        "",
    ])
    return "\n".join(lines)


def write_llms_txt(
    root_dir: Path,
    posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
) -> Path:
    """Atomically write dajavata/dist/llms.txt under root_dir."""
    target = root_dir / config.LLMS_TXT_REL_PATH
    _atomic_write_text(target, build_llms_txt(posts, site_base_url=site_base_url))
    return target


def _extract_post_lead_snippet(post: Dict[str, Any], max_len: int = 165) -> str:
    """Return a concise single-line text lead from post blocks for llms-full.txt."""
    parts: List[str] = []
    for blk in (post.get("blocks") or []):
        if not isinstance(blk, dict):
            continue
        if blk.get("type") == "paragraph":
            txt = re.sub(r"\s+", " ", str(blk.get("text") or "")).strip()
            if txt:
                parts.append(txt)
                if sum(len(x) for x in parts) >= max_len:
                    break
    joined = " ".join(parts).strip()
    if len(joined) > max_len:
        return joined[: max_len - 1].rstrip() + "…"
    return joined or str(post.get("title") or "").strip()


def update_llms_full_txt(
    root_dir: Path,
    posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
) -> Optional[Path]:
    """Safely update only Section 3 (company reports) in dajavata/dist/llms-full.txt without disturbing Sections 1/2/4 or AUTO-LIVE-INDEX."""
    target = root_dir / config.LLMS_FULL_REL_PATH
    if not target.is_file():
        return None
    raw = target.read_text(encoding="utf-8")
    base = site_base_url.rstrip("/")
    valid_posts = [
        p for p in (posts or [])
        if isinstance(p, dict) and str(p.get("id") or "").strip() and _SAFE_ID_RE.match(str(p.get("id")).strip())
    ]
    sec3_lines = [f"## 3. 기업개요 및 차트분석 심층 리포트 ({len(valid_posts)}편 · /company/)"]
    for post in valid_posts:
        pid = safe_post_id(post["id"])
        title = str(post.get("title") or "").strip()
        date_str = str(post.get("date") or "").strip()
        snippet = _extract_post_lead_snippet(post)
        sec3_lines.append(f"- [{title}]({base}/company/{pid}) ({date_str}): {snippet}")
    sec3_block = "\n".join(sec3_lines) + "\n\n"

    pattern = re.compile(
        r"## 3\. 기업개요 및 차트분석 심층 리포트[^\n]*\n.*?(?=## 4\.)",
        flags=re.S,
    )
    if pattern.search(raw):
        updated = pattern.sub(lambda _m: sec3_block, raw, count=1)
    else:
        return None
    if updated != raw:
        _atomic_write_text(target, updated)
    return target


def _post_date_to_rfc2822(date_str: str) -> str:
    """Convert YYYY-MM-DD to KST RFC-2822 pubDate string (09:00:00 +0900)."""
    from datetime import datetime, timedelta, timezone
    from email.utils import format_datetime

    kst = timezone(timedelta(hours=9))
    try:
        dt = datetime.strptime(str(date_str or "").strip()[:10], "%Y-%m-%d").replace(
            hour=9, minute=0, second=0, tzinfo=kst
        )
    except ValueError:
        dt = datetime.now(kst)
    return format_datetime(dt)


def _render_rss_post_html(post: Dict[str, Any], site_base_url: str) -> str:
    """Render post blocks into clean HTML suitable for RSS 2.0 CDATA description."""
    base = site_base_url.rstrip("/")
    blocks = post.get("blocks") or []
    out: List[str] = []
    sec_idx = 0
    in_ul = False
    in_ol = False

    def close_list() -> None:
        nonlocal in_ul, in_ol
        if in_ul:
            out.append("</ul>")
            in_ul = False
        if in_ol:
            out.append("</ol>")
            in_ol = False

    for blk in blocks:
        if not isinstance(blk, dict):
            continue
        btype = str(blk.get("type") or "")
        text = str(blk.get("text") or "").strip()
        if btype != "bulleted_list_item" and in_ul:
            close_list()
        if btype != "numbered_list_item" and in_ol:
            close_list()

        if btype == "heading":
            sec_idx += 1
            lvl = int(blk.get("level") or 2)
            tag = "h3" if lvl >= 3 else "h2"
            out.append(f'<{tag} id="sec-{sec_idx}">{_esc(text)}</{tag}>')
        elif btype == "paragraph":
            if text:
                out.append(f"<p>{_esc(text)}</p>")
        elif btype == "bulleted_list_item":
            if not in_ul:
                out.append("<ul>")
                in_ul = True
            out.append(f"<li>{_esc(text)}</li>")
        elif btype == "numbered_list_item":
            if not in_ol:
                out.append("<ol>")
                in_ol = True
            out.append(f"<li>{_esc(text)}</li>")
        elif btype == "image":
            raw_url = str(blk.get("url") or "").strip()
            cap = str(blk.get("caption") or "").strip()
            if raw_url:
                abs_url = raw_url if raw_url.startswith(("http://", "https://")) else f"{base}/{raw_url.lstrip('/')}"
                out.append(
                    f'<figure><img src="{_esc(abs_url)}" alt="{_esc(cap)}" loading="lazy">'
                    f"<figcaption>{_esc(cap)}</figcaption></figure>"
                )
        elif btype == "table":
            rows = blk.get("rows") or []
            if rows:
                has_header = bool(blk.get("has_header", True))
                tbl = ['<div class="tbl-wrap"><table>']
                if has_header and isinstance(rows[0], list):
                    tbl.append("<thead><tr>" + "".join(f"<th>{_esc(c)}</th>" for c in rows[0]) + "</tr></thead>")
                    body_rows = rows[1:]
                else:
                    body_rows = rows
                tbl.append("<tbody>")
                for r in body_rows:
                    if isinstance(r, list):
                        tbl.append("<tr>" + "".join(f"<td>{_esc(c)}</td>" for c in r) + "</tr>")
                tbl.append("</tbody></table></div>")
                out.append("".join(tbl))
        elif btype == "callout":
            out.append(f'<div class="callout">{_esc(text).replace(chr(10), "<br>")}</div>')
        elif btype == "quote":
            out.append(f"<blockquote>{_esc(text)}</blockquote>")
        elif btype == "divider":
            out.append("<hr>")

    close_list()
    html_body = re.sub(r"www\.dajavata\.com", "dajavata.com", "\n".join(out), flags=re.IGNORECASE)
    # Prevent CDATA termination edge case
    return html_body.replace("]]>", "]]]]><![CDATA[>")


def write_rss_xml(
    root_dir: Path,
    posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
    max_briefing_items: int = 5,
) -> Path:
    """Self-contained RSS 2.0 writer that refreshes /company/* items while preserving existing /briefing/ (<=14), /guide/, /learning/, and /books/ items and their original pubDates."""
    import xml.etree.ElementTree as ET
    from datetime import datetime, timedelta, timezone
    from email.utils import format_datetime, parsedate_to_datetime
    from xml.sax.saxutils import escape as xml_escape

    target = root_dir / config.RSS_REL_PATH
    base = site_base_url.rstrip("/")
    kst = timezone(timedelta(hours=9))
    now_rfc = format_datetime(datetime.now(kst))

    preserved_briefing: List[str] = []
    preserved_other: List[str] = []

    if target.is_file():
        try:
            existing_xml = target.read_text(encoding="utf-8")
            for m in re.finditer(r"<item>.*?</item>", existing_xml, flags=re.S):
                item_blk = m.group(0).strip()
                m_link = re.search(r"<link>(.*?)</link>", item_blk, flags=re.S)
                link_val = (m_link.group(1) if m_link else "").strip()
                if "/company/" in link_val:
                    continue
                if "/briefing/" in link_val:
                    # [v235 S23] Unified RSS policy: keep only existing on-disk briefing HTMLs (<=5)
                    b_slug = link_val.rstrip("/").rsplit("/briefing/", 1)[-1]
                    b_file = root_dir / "dajavata" / "dist" / "briefing" / f"{b_slug}.html"
                    if b_slug and b_file.is_file() and len(preserved_briefing) < max_briefing_items:
                        preserved_briefing.append(item_blk)
                else:
                    preserved_other.append(item_blk)
        except Exception:
            pass

    company_items: List[str] = []
    valid_posts = [
        p for p in (posts or [])
        if isinstance(p, dict) and str(p.get("id") or "").strip() and _SAFE_ID_RE.match(str(p.get("id")).strip())
    ]
    for post in valid_posts[:14]:
        pid = safe_post_id(post["id"])
        title = str(post.get("title") or "").strip()
        link = f"{base}/company/{pid}"
        pub_rfc = _post_date_to_rfc2822(str(post.get("date") or ""))
        # [v217 P2] Lean RSS summary (<60KB total): first 2 paragraphs + lead chart thumbnail instead of 20KB full HTML dump
        blocks = post.get("blocks") or []
        paras = [str(b.get("text") or "").strip() for b in blocks if isinstance(b, dict) and b.get("type") == "paragraph" and str(b.get("text") or "").strip()]
        lead_img = next((b for b in blocks if isinstance(b, dict) and b.get("type") == "image" and str(b.get("url") or "").strip()), None)
        sum_parts = []
        if lead_img:
            r_u = str(lead_img.get("url") or "").strip()
            abs_u = r_u if r_u.startswith(("http://", "https://")) else f"{base}/{r_u.lstrip('/')}"
            sum_parts.append(f'<p><img src="{_esc(abs_u)}" alt="{_esc(str(lead_img.get("caption") or title))}" loading="lazy"></p>')
        for p_txt in paras[:2]:
            if len(p_txt) > 320:
                cut = p_txt[:316]
                sp_idx = cut.rfind(" ")
                p_trim = (cut[:sp_idx] if sp_idx >= 180 else cut).rstrip(" ,.;:·-") + "…"
            else:
                p_trim = p_txt
            sum_parts.append(f"<p>{_esc(p_trim)}</p>")
        if not sum_parts:
            sum_parts.append(f"<p>{_esc(title)} — DAJAVATA 기업분석 및 퀀트·차트 리포트 전문 보기</p>")
        sum_parts.append(f'<p><a href="{_esc(link)}">리포트 전문 및 10종 차트 보기 →</a></p>')
        body_html = "\n".join(sum_parts).replace("]]>", "]]]]><![CDATA[>")
        company_items.append(
            "    <item>\n"
            f"      <title>{xml_escape(title)}</title>\n"
            f"      <link>{xml_escape(link)}</link>\n"
            f'      <guid isPermaLink="true">{xml_escape(link)}</guid>\n'
            f"      <pubDate>{xml_escape(pub_rfc)}</pubDate>\n"
            "      <category>기업분석</category>\n"
            "      <dc:creator>DAJAVATA</dc:creator>\n"
            f"      <description><![CDATA[{body_html}]]></description>\n"
            "    </item>"
        )

    def _indent_item(raw_item: str) -> str:
        if raw_item.startswith("    <item>"):
            return raw_item
        return "\n".join("    " + ln if idx == 0 else ln for idx, ln in enumerate(raw_item.splitlines()))

    def _item_sort_ts(raw_item: str) -> float:
        m_pub = re.search(r"<pubDate>(.*?)</pubDate>", raw_item, flags=re.S)
        if m_pub:
            try:
                return parsedate_to_datetime(m_pub.group(1).strip()).timestamp()
            except Exception:
                pass
        return 0.0

    briefing_sorted = sorted([_indent_item(x) for x in preserved_briefing], key=_item_sort_ts, reverse=True)[:max_briefing_items]
    editorial_sorted = sorted(company_items + [_indent_item(x) for x in preserved_other], key=_item_sort_ts, reverse=True)[:max(0, 20 - len(briefing_sorted))]
    all_items = sorted(briefing_sorted + editorial_sorted, key=_item_sort_ts, reverse=True)[:20]

    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
        "  <channel>",
        "    <title>DAJAVATA (다자바타) — 기업분석 · 차트학습 · 투자 가이드</title>",
        f"    <link>{xml_escape(base + '/')}</link>",
        "    <description>국내·미국 주식 테마 수급, 외국인·기관 매집 분석, 심층 기업분석 리포트 및 기술적 분석 학습 아카이브</description>",
        "    <language>ko</language>",
        f"    <lastBuildDate>{xml_escape(now_rfc)}</lastBuildDate>",
        f'    <atom:link href="{xml_escape(base + "/rss.xml")}" rel="self" type="application/rss+xml" />',
        *all_items,
        "  </channel>",
        "</rss>",
        "",
    ]
    xml_text = "\n".join(xml_lines)
    # Validate well-formed XML before writing
    ET.fromstring(xml_text)
    _atomic_write_text(target, xml_text)
    return target


def update_index_html_noscript_archive(
    root_dir: Path,
    posts: List[Dict[str, Any]],
    limit: int = 10,
) -> Optional[Path]:
    """Safely update ONLY the <noscript> company archive <ul> inside dajavata/dist/index.html.

    Strict marker guard: only replaces the block between <!-- COMPANY-ARCHIVE-START -->
    and <!-- COMPANY-ARCHIVE-END -->. Never touches JS, CSS, or interactive app markup.
    Returns the updated Path if content changed, else None.
    """
    target = root_dir / "dajavata" / "dist" / "index.html"
    if not target.is_file():
        return None
    raw = target.read_text(encoding="utf-8")
    start_m = "<!-- COMPANY-ARCHIVE-START -->"
    end_m = "<!-- COMPANY-ARCHIVE-END -->"
    s_idx = raw.find(start_m)
    e_idx = raw.find(end_m)
    if s_idx == -1 or e_idx == -1 or e_idx <= s_idx:
        return None

    valid_posts = [
        p for p in (posts or [])
        if isinstance(p, dict) and str(p.get("id") or "").strip() and _SAFE_ID_RE.match(str(p.get("id")).strip())
    ]
    if not valid_posts:
        return None

    indent = " " * 20
    li_indent = " " * 24
    items = [f'{li_indent}<li><a href="/company/">기업분석 전체 목록</a></li>']
    for post in valid_posts[: max(1, limit)]:
        pid = safe_post_id(post["id"])
        title = str(post.get("title") or "").strip()
        if not title:
            continue
        items.append(f'{li_indent}<li><a href="/company/{_esc(pid)}">{_esc(title)}</a></li>')

    replacement = (
        f"{start_m}\n"
        f"{indent}<ul>\n"
        + "\n".join(items)
        + f"\n{indent}</ul>\n"
        f"{indent}{end_m}"
    )
    new_raw = raw[:s_idx] + replacement + raw[e_idx + len(end_m):]
    if new_raw == raw:
        return None
    _atomic_write_text(target, new_raw)
    return target
