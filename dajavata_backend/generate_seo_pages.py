#!/usr/bin/env python3
"""
DAJAVATA Automated SEO/GEO Static Page Generator (v142 Track 3)
Generates:
  1. /themes/index.html + Top 50 Theme Detail Pages (/themes/theme-{id}.html)
  2. /briefing/index.html + Rolling 14-Day Daily Market Briefing Pages (/briefing/YYYY-MM-DD.html)
  3. Updates sitemap.xml (preserving all existing manual/article URLs) & llms.txt

Zero fabricated data: strictly uses real theme_cache.json, theme_details.json,
market_indices_cache.json, and daily_briefing.json. Idempotent & safe for GitHub Actions.
"""
import datetime
import html
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
DATA_DIR = DIST / "data"
THEMES_OUT = DIST / "themes"
BRIEFING_OUT = DIST / "briefing"
SITEMAP_PATH = DIST / "sitemap.xml"
LLMS_PATH = DIST / "llms.txt"
ARCHIVE_PATH = DATA_DIR / "briefing_archive.json"

SITE_ORIGIN = "https://dajavata.com"
TOP_THEME_LIMIT = 500  # [v153 U-02] Permanent all-theme (~264) HTML archive — zero daily 404 link rot
SITEMAP_THEME_LIMIT = 20  # [v179.1 SEO Diet] Index only top 20 deepest flagship themes in sitemap; keep all other ~244 as HTTP 200 noindex,follow
MAX_BRIEFING_DAYS = 14


def kst_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))


def esc(s) -> str:
    return html.escape("" if s is None else str(s), quote=True)


def safe_float(v, default=0.0) -> float:
    try:
        f = float(str(v).replace(",", "").replace("%", "").replace("+", "").strip())
        return f if f == f else default
    except Exception:
        return default


def fmt_pct(v) -> str:
    f = safe_float(v, 0.0)
    sign = "+" if f > 0 else ""
    return f"{sign}{f:.2f}%"


def fmt_krw(v) -> str:
    f = safe_float(v, 0.0)
    if f <= 0:
        return "-"
    return f"{int(round(f)):,}원"


def fmt_marcap(v) -> str:
    f = safe_float(v, 0.0)
    if f <= 0:
        return "-"
    eok = f / 1e8 if f > 1e7 else f
    if eok >= 10000:
        return f"{eok / 10000:.1f}조"
    return f"{int(round(eok)):,}억"


def load_json(path: Path, default=None):
    if not path.is_file():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def json_ld_script(obj: dict) -> str:
    # Strictly avoid HTML-escaping ampersands inside application/ld+json
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'<script type="application/ld+json">{raw}</script>'


COMMON_CSS = """
    :root { --bg:#0a0b10; --surface:#111622; --surface2:rgba(255,255,255,0.03); --border:rgba(148,163,184,0.18); --text:#e2e8f0; --strong:#ffffff; --muted:#94a3b8; --pos:#f87171; --neg:#60a5fa; --accent:#38bdf8; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--bg); color:var(--text); font-family:'Pretendard Variable','Pretendard','Malgun Gothic',sans-serif; line-height:1.7; }
    a { color:#60a5fa; text-decoration:none; } a:hover { text-decoration:underline; }
    .topbar { position:sticky; top:0; z-index:40; background:rgba(10,11,16,0.92); backdrop-filter:blur(10px); border-bottom:1px solid var(--border); }
    .topbar-inner { max-width:1040px; margin:0 auto; padding:12px 20px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .brand { font-weight:900; font-size:16px; color:var(--strong); letter-spacing:0.8px; }
    .nav { display:flex; gap:8px; flex-wrap:wrap; font-size:13px; font-weight:600; }
    .nav a { color:#cbd5e1; padding:4px 9px; border-radius:6px; }
    .nav a:hover, .nav a[aria-current="page"] { background:rgba(59,130,246,0.16); color:#93c5fd; text-decoration:none; }
    .container { max-width:1040px; margin:0 auto; padding:28px 20px 64px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:28px; margin-bottom:20px; }
    .badge { display:inline-block; padding:3px 10px; border-radius:999px; background:rgba(56,189,248,0.14); border:1px solid rgba(56,189,248,0.32); color:#38bdf8; font-size:12px; font-weight:700; }
    h1 { margin:12px 0 10px; font-size:clamp(22px,3vw,30px); color:var(--strong); line-height:1.35; }
    h2 { margin:24px 0 12px; font-size:18px; color:var(--strong); }
    .lead { color:var(--muted); font-size:14.5px; margin:0 0 20px; padding-bottom:16px; border-bottom:1px solid var(--border); }
    .kpi-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(165px, 1fr)); gap:12px; margin:18px 0; }
    .kpi { background:var(--surface2); border:1px solid var(--border); border-radius:10px; padding:14px; }
    .kpi-lbl { font-size:12px; color:var(--muted); margin-bottom:4px; }
    .kpi-val { font-size:20px; font-weight:900; color:var(--strong); font-family:monospace; }
    .pos { color:var(--pos); } .neg { color:var(--neg); }
    .tbl-wrap { overflow-x:auto; margin-top:12px; }
    table { width:100%; border-collapse:collapse; font-size:13.5px; }
    th { text-align:left; padding:9px 10px; color:var(--muted); border-bottom:1px solid var(--border); font-weight:700; white-space:nowrap; }
    td { padding:9px 10px; border-bottom:1px solid rgba(148,163,184,0.1); white-space:nowrap; }
    tr:hover td { background:rgba(56,189,248,0.05); }
    .theme-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:12px; margin-top:16px; }
    .theme-card { display:flex; flex-direction:column; gap:6px; padding:16px; background:var(--surface2); border:1px solid var(--border); border-radius:11px; color:var(--text); transition:border-color 0.15s ease; }
    .theme-card:hover { border-color:#38bdf8; text-decoration:none; }
    .theme-card-top { display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .theme-card-name { font-weight:800; font-size:15px; color:var(--strong); }
    .theme-card-meta { font-size:12px; color:var(--muted); display:flex; justify-content:space-between; gap:6px; }
    .pill-links { display:flex; gap:8px; flex-wrap:wrap; margin-top:14px; }
    .pill-link { padding:5px 11px; border-radius:999px; background:rgba(255,255,255,0.04); border:1px solid var(--border); font-size:12.5px; color:#cbd5e1; }
    .pill-link:hover { border-color:#38bdf8; color:#fff; text-decoration:none; }
    .cta-row { display:flex; gap:10px; flex-wrap:wrap; margin-top:24px; }
    .btn { display:inline-block; padding:10px 18px; border-radius:9px; font-weight:800; font-size:13.5px; background:linear-gradient(135deg,#2563eb,#1d4ed8); color:#fff; }
    .btn.sec { background:rgba(255,255,255,0.06); border:1px solid var(--border); color:#e2e8f0; }
    .btn:hover { text-decoration:none; opacity:0.92; }
    .mini-btn { display:inline-block; padding:4px 9px; border-radius:6px; background:rgba(56,189,248,0.14); border:1px solid rgba(56,189,248,0.32); color:#7dd3fc; font-size:12px; font-weight:700; }
    .mini-btn:hover { background:#0284c7; color:#fff; text-decoration:none; }
    .disclaimer { margin-top:24px; padding:14px 16px; border-radius:10px; background:rgba(245,158,11,0.06); border:1px solid rgba(245,158,11,0.25); font-size:12.5px; color:#cbd5e1; }
    footer { border-top:1px solid var(--border); background:rgba(15,20,30,0.85); padding:22px 20px; font-size:12.5px; color:var(--muted); }
    .footer-inner { max-width:1040px; margin:0 auto; display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .footer-links { display:flex; gap:12px; flex-wrap:wrap; }
    @media (max-width:640px) { .card { padding:18px 14px; } }
"""


def render_shell(title: str, desc: str, canonical: str, ld_obj: dict, active_nav: str, body_html: str, robots: str = "") -> str:
    def nav_attr(k: str) -> str:
        return ' aria-current="page"' if active_nav == k else ""

    robots_meta = f'\n  <meta name="robots" content="{esc(robots)}">' if robots else ""
    is_noindex = bool(robots and "noindex" in robots.lower())
    adsense_head = (
        ""
        if is_noindex
        else (
            '\n  <meta name="google-adsense-account" content="ca-pub-1550353566137169">'
            '\n  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1550353566137169" crossorigin="anonymous"></script>'
        )
    )

    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}">{robots_meta}
  <link rel="canonical" href="{esc(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="DAJAVATA">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{esc(canonical)}">
  <meta property="og:image" content="{SITE_ORIGIN}/og-image.png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0a0b10">{adsense_head}
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  {json_ld_script(ld_obj)}
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin="anonymous">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <style>{COMMON_CSS}</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/">DAJAVATA</a>
      <nav class="nav" aria-label="주요 메뉴">
        <a href="/">메인 홈</a>
        <a href="/themes/"{nav_attr("themes")}>주도 테마</a>
        <a href="/briefing/"{nav_attr("briefing")}>데일리 시황</a>
        <a href="/guide/"{nav_attr("guide")}>기능 가이드</a>
        <a href="/company/">기업분석</a>
        <a href="/learning/">학습 자료</a>
        <a href="/?view=scanner" rel="nofollow">AI 차트 스캐너</a>
      </nav>
    </div>
  </header>
  <main class="container">
    {body_html}
  </main>
  <footer>
    <div class="footer-inner">
      <div>© {kst_now().year} DAJAVATA(다자바타) · 무료 · 무로그인 · Zero-PII 로컬 우선 금융 데이터 분석</div>
      <div class="footer-links">
        <a href="/about">사이트 소개</a>
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관·면책</a>
        <a href="/contact">문의</a>
      </div>
    </div>
  </footer>
</body>
</html>
"""


def select_top_themes(themes_raw: list, details_map: dict, limit: int = TOP_THEME_LIMIT) -> list:
    candidates = []
    seen_ids = set()
    for t in themes_raw:
        if not isinstance(t, dict):
            continue
        tid = str(t.get("theme_id") or "").strip()
        name = str(t.get("name") or "").strip()
        if not tid or not re.fullmatch(r"[A-Za-z0-9_-]+", tid) or not name or tid in seen_ids:
            continue
        stocks = details_map.get(name) if isinstance(details_map, dict) else []
        if not isinstance(stocks, list) or len(stocks) < 2:
            continue
        seen_ids.add(tid)
        d1 = safe_float(t.get("day1Pos", t.get("day1", 0.0)))
        d3 = safe_float(t.get("day3Pos", t.get("day3", 0.0)))
        score = safe_float(t.get("score", 0.0))
        # Prioritize liquid/active themes with strong momentum + depth
        rank_key = (abs(d1) * 3.0 + min(len(stocks), 30) * 0.4 + score * 0.05)
        candidates.append((rank_key, d1, d3, t, stocks))

    candidates.sort(key=lambda x: (-x[0], -x[1], x[3].get("theme_id", "")))
    return candidates[:limit]


def select_flagship_theme_ids(selected: list, limit: int = SITEMAP_THEME_LIMIT) -> set:
    """Stably pick top flagship themes by constituent depth & total market cap (no daily 1d-% flapping)."""
    scored = []
    for _, _, _, th, stocks in selected:
        tid = str(th.get("theme_id") or "").strip()
        if not tid:
            continue
        tot_cap = sum(safe_float(s.get("marcap", 0.0)) for s in stocks)
        scored.append((len(stocks), tot_cap, tid))
    scored.sort(key=lambda x: (-x[0], -x[1], x[2]))
    return {x[2] for x in scored[:limit]}


def generate_theme_pages(today_ymd: str, themes_raw: list, details_map: dict) -> list:
    THEMES_OUT.mkdir(parents=True, exist_ok=True)
    selected = select_top_themes(themes_raw, details_map, TOP_THEME_LIMIT)
    if not selected:
        print("[SEO] No valid themes found; skipping /themes/ generation.")
        return []

    flagship_ids = select_flagship_theme_ids(selected, SITEMAP_THEME_LIMIT)
    # [v241 UP241-10 / v242 S01+S09] Preload 5-day RRG trajectory history (actual schema: days[].themes{name:{rawX,rawY}} -> 100-centered vs per-day cross-sectional median)
    rrg_hist_raw = load_json(DATA_DIR / "rrg_history.json", {}) or {}
    rrg_by_theme: dict = {}
    if isinstance(rrg_hist_raw, dict):
        _days = rrg_hist_raw.get("days") if isinstance(rrg_hist_raw.get("days"), list) else []
        if _days:
            for _day in _days[-5:]:
                if not isinstance(_day, dict) or not isinstance(_day.get("themes"), dict):
                    continue
                _th_map = _day["themes"]
                _xs = sorted(safe_float(_m.get("rawX", 0.0)) for _m in _th_map.values() if isinstance(_m, dict))
                _ys = sorted(safe_float(_m.get("rawY", 0.0)) for _m in _th_map.values() if isinstance(_m, dict))
                if not _xs or not _ys:
                    continue
                _med_x = _xs[len(_xs) // 2]
                _med_y = _ys[len(_ys) // 2]
                for _tnm, _m in _th_map.items():
                    if not isinstance(_m, dict):
                        continue
                    _k = str(_tnm or "").strip()
                    if not _k:
                        continue
                    _rx = 100.0 + (safe_float(_m.get("rawX", _med_x), _med_x) - _med_x)
                    _ry = 100.0 + (safe_float(_m.get("rawY", _med_y), _med_y) - _med_y)
                    rrg_by_theme.setdefault(_k, []).append((_rx, _ry))
        else:
            _snaps = rrg_hist_raw.get("snapshots") if isinstance(rrg_hist_raw.get("snapshots"), list) else []
            for _sn in _snaps[-5:]:
                if not isinstance(_sn, dict):
                    continue
                for _row in (_sn.get("themes") or _sn.get("items") or []):
                    if not isinstance(_row, dict):
                        continue
                    _tnm = str(_row.get("name") or "").strip()
                    if not _tnm:
                        continue
                    _x = safe_float(_row.get("rsRatio", _row.get("x", 100.0)), 100.0)
                    _y = safe_float(_row.get("rsMomentum", _row.get("y", 100.0)), 100.0)
                    rrg_by_theme.setdefault(_tnm, []).append((_x, _y))

    def _inline_rrg_mini_svg(pts: list) -> str:
        if not isinstance(pts, list) or len(pts) < 2:
            return ""
        w, h = 112, 34
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        mnx, mxx = min(xs + [98.0]), max(xs + [102.0])
        mny, mxy = min(ys + [98.0]), max(ys + [102.0])
        sx = max(1e-6, mxx - mnx)
        sy = max(1e-6, mxy - mny)
        coords = [f"{round(6 + ((x - mnx) / sx) * (w - 12), 1)},{round((h - 5) - ((y - mny) / sy) * (h - 10), 1)}" for x, y in pts]
        lx, ly = pts[-1]
        col = "#34d399" if (lx >= 100 and ly >= 100) else ("#fbbf24" if lx >= 100 else ("#38bdf8" if ly >= 100 else "#f87171"))
        quad = "선도(Leading)" if (lx >= 100 and ly >= 100) else ("약화(Weakening)" if lx >= 100 else ("개선(Improving)" if ly >= 100 else "소외(Lagging)"))
        cx, cy = coords[-1].split(",")
        return (
            f'<div class="kpi"><div class="kpi-lbl">5일 RRG 자금 궤적 ({quad})</div>'
            f'<svg viewBox="0 0 {w} {h}" width="{w}" height="{h}" style="display:block;margin-top:4px;" aria-hidden="true">'
            f'<line x1="4" y1="{h/2}" x2="{w-4}" y2="{h/2}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="2,2"/>'
            f'<polyline fill="none" stroke="{col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="{" ".join(coords)}"/>'
            f'<circle cx="{cx}" cy="{cy}" r="2.6" fill="{col}"/>'
            f'</svg></div>'
        )

    generated_urls = []
    written_files = {"index.html"}

    # [v149 P1-25] Write all new pages first, then remove stale files only after complete generation
    # Build each Top 50 Theme Detail Page
    for rank_idx, (_, d1, d3, th, stocks) in enumerate(selected, start=1):
        tid = str(th.get("theme_id")).strip()
        name = str(th.get("name")).strip()
        high52 = safe_float(th.get("high52", 0.0))
        neglect52 = safe_float(th.get("neglect52", 0.0))
        upd = str(th.get("update") or today_ymd)

        sorted_stocks = sorted(
            stocks,
            key=lambda s: (-safe_float(s.get("day1", 0.0)), -safe_float(s.get("marcap", 0.0))),
        )
        top_stocks = sorted_stocks[:15]
        leader = top_stocks[0] if top_stocks else {}
        leader_name = str(leader.get("name") or "-")
        leader_code = str(leader.get("code") or "")
        leader_d1 = safe_float(leader.get("day1", 0.0))

        pos_cnt = sum(1 for s in stocks if safe_float(s.get("day1", 0.0)) > 0)
        neg_cnt = sum(1 for s in stocks if safe_float(s.get("day1", 0.0)) < 0)
        per_vals = [safe_float(s.get("PER", 0.0)) for s in stocks if 0 < safe_float(s.get("PER", 0.0)) < 200]
        med_per = sorted(per_vals)[len(per_vals) // 2] if per_vals else None

        regime_txt = (
            "단기 수급 유입 및 강세 흐름"
            if d1 >= 2.0
            else ("완만한 상승·순환 흐름" if d1 > 0 else ("조정·차익 실현 흐름" if d1 <= -2.0 else "혼조·보합권 수렴"))
        )

        title = f"{name} 관련주 · 대장주 · 테마 수급 분석 | DAJAVATA(다자바타)"
        desc = (
            f"국내 증시 {name} 테마({len(stocks)}종목) 실시간 등락률 {fmt_pct(d1)}, 3일 추이 {fmt_pct(d3)}, "
            f"대장주 {leader_name}({fmt_pct(leader_d1)}) 포함 핵심 구성 종목 시세·시가총액·PER·AI 차트 분석."
        )
        canonical = f"{SITE_ORIGIN}/themes/theme-{tid}"

        rows_html = []
        for idx_s, s in enumerate(top_stocks, start=1):
            sc = str(s.get("code") or "")
            sn = str(s.get("name") or sc)
            sd1 = safe_float(s.get("day1", 0.0))
            sd3 = safe_float(s.get("day3", 0.0))
            per_v = safe_float(s.get("PER", 0.0))
            pbr_v = safe_float(s.get("PBR", 0.0))
            cls1 = "pos" if sd1 > 0 else ("neg" if sd1 < 0 else "")
            cls3 = "pos" if sd3 > 0 else ("neg" if sd3 < 0 else "")
            rows_html.append(
                f"<tr>"
                f"<td>{idx_s}</td>"
                f"<td><strong>{esc(sn)}</strong> <span style='color:#94a3b8;font-family:monospace;'>{esc(sc)}</span></td>"
                f"<td style='font-family:monospace;'>{esc(fmt_krw(s.get('current_price')))}</td>"
                f"<td class='{cls1}' style='font-weight:800;font-family:monospace;'>{esc(fmt_pct(sd1))}</td>"
                f"<td class='{cls3}' style='font-family:monospace;'>{esc(fmt_pct(sd3))}</td>"
                f"<td style='font-family:monospace;'>{esc(fmt_marcap(s.get('marcap')))}</td>"
                f"<td style='font-family:monospace;'>{f'{per_v:.1f}' if per_v > 0 else '-'} / {f'{pbr_v:.2f}' if pbr_v > 0 else '-'}</td>"
                f"<td><a class='mini-btn' href='/?view=scanner&code={esc(sc)}&tf=1D' rel='nofollow'>AI 차트 →</a></td>"
                f"</tr>"
            )

        # [v180 D-32] Prioritize indexable flagship themes in related pills so internal PageRank aligns with sitemap.xml
        flagship_related = [
            f"<a class='pill-link' href='/themes/theme-{esc(ot.get('theme_id'))}'>{esc(ot.get('name'))} ({esc(fmt_pct(od1))})</a>"
            for _, od1, _, ot, _ in selected
            if str(ot.get("theme_id")) != tid and str(ot.get("theme_id")) in flagship_ids
        ][:8]
        related = flagship_related if len(flagship_related) >= 4 else [
            f"<a class='pill-link' href='/themes/theme-{esc(ot.get('theme_id'))}'>{esc(ot.get('name'))} ({esc(fmt_pct(od1))})</a>"
            for _, od1, _, ot, _ in selected[:12]
            if str(ot.get("theme_id")) != tid
        ][:8]

        ld_obj = {
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "WebPage",
                    "name": title,
                    "description": desc,
                    "url": canonical,
                    "dateModified": today_ymd,
                    "inLanguage": "ko-KR",
                },
                {
                    "@type": "Dataset",
                    "name": f"DAJAVATA {name} 테마 구성 종목 및 수급 데이터",
                    "description": desc,
                    "url": canonical,
                    "isAccessibleForFree": True,
                    "license": f"{SITE_ORIGIN}/terms",
                    "inLanguage": "ko-KR",
                    "temporalCoverage": f"{today_ymd}/..",
                    "keywords": [name, "KRX", "테마주", "수급"],
                    "variableMeasured": ["1일 등락률", "3일 누적 흐름", "52주 고점 복귀 여력", "구성 종목 수급"],
                    "creator": {"@type": "Organization", "name": "DAJAVATA", "url": SITE_ORIGIN},
                    "dateModified": today_ymd,
                },
                {
                    "@type": "BreadcrumbList",
                    "itemListElement": [
                        {"@type": "ListItem", "position": 1, "name": "DAJAVATA 메인", "item": f"{SITE_ORIGIN}/"},
                        {"@type": "ListItem", "position": 2, "name": "주도 테마 허브", "item": f"{SITE_ORIGIN}/themes/"},
                        {"@type": "ListItem", "position": 3, "name": name, "item": canonical},
                    ],
                },
            ],
        }

        d1_cls = "pos" if d1 > 0 else ("neg" if d1 < 0 else "")
        d3_cls = "pos" if d3 > 0 else ("neg" if d3 < 0 else "")
        body_html = f"""
    <article class="card">
      <span class="badge">KRX THEME ARCHIVE · RANK #{rank_idx} · 기준 {esc(upd)}</span>
      <h1>{esc(name)} 관련주 · 대장주 · 수급 현황 ({len(stocks)}종목)</h1>
      <p class="lead">현재 <strong>{esc(name)}</strong> 테마는 <strong>{regime_txt}</strong>을 기록 중이며, 전체 {len(stocks)}개 구성 종목 중 상승 {pos_cnt}종목 · 하락 {neg_cnt}종목입니다. 선도 대장주는 <strong>{esc(leader_name)}({esc(leader_code)})</strong>({esc(fmt_pct(leader_d1))}){f'이며, 유효 구성 종목의 중앙 PER은 약 {med_per:.1f}배입니다.' if med_per else '입니다.'}</p>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-lbl">테마 1일 등락률</div><div class="kpi-val {d1_cls}">{esc(fmt_pct(d1))}</div></div>
        <div class="kpi"><div class="kpi-lbl">테마 3일 누적 흐름</div><div class="kpi-val {d3_cls}">{esc(fmt_pct(d3))}</div></div>
        <div class="kpi"><div class="kpi-lbl">52주 고점 복귀 여력</div><div class="kpi-val">{esc(fmt_pct(high52))}</div></div>
        <div class="kpi"><div class="kpi-lbl">52주 소외도 지표</div><div class="kpi-val">{neglect52:.1f}%</div></div>
        <div class="kpi"><div class="kpi-lbl">구성 종목 / 상승 비중</div><div class="kpi-val">{len(stocks)}종목 ({pos_cnt}↑)</div></div>
        {_inline_rrg_mini_svg(rrg_by_theme.get(name) or []) if tid in flagship_ids else ""}
      </div>

      <h2>📋 {esc(name)} 핵심 관련주 · 대장주 TOP {len(top_stocks)}</h2>
      <div class="tbl-wrap">
        <table>
          <thead>
            <tr><th>순위</th><th>종목명 (코드)</th><th>현재가</th><th>1일 등락</th><th>3일 추이</th><th>시가총액</th><th>PER / PBR</th><th>실시간 차트</th></tr>
          </thead>
          <tbody>
            {"".join(rows_html)}
          </tbody>
        </table>
      </div>

      <div class="cta-row">
        <a class="btn" href="/?view=scanner&code={esc(leader_code)}&tf=1D" rel="nofollow">대장주 {esc(leader_name)} AI 차트 열기 →</a>
        <a class="btn sec" href="/?view=themes" rel="nofollow">실시간 전체 테마 수급판 보기</a>
        <a class="btn sec" href="/themes/">전체 주도 테마 허브</a>
      </div>

      <h2>🔥 함께 주목받는 주도 테마</h2>
      <div class="pill-links">{"".join(related)}</div>

      <h2>📚 후속 분석 · 시황 브리핑 &amp; 핵심 가이드</h2>
      <div class="pill-links">
        <a class="pill-link" href="/briefing/">데일리 증시 시황 브리핑 아카이브</a>
        <a class="pill-link" href="/guide/chart-scanner">37대 퀀트 엔진 AI 차트 스캐너 가이드</a>
        <a class="pill-link" href="/guide/accumulation">외인·기관 추정 매집가 &amp; VPVR 가이드</a>
        <a class="pill-link" href="/guide/etf-compare">한·미 ETF 비교 &amp; RRG 자금순환 레이더</a>
      </div>

      <div class="disclaimer">
        ※ 본 페이지는 한국거래소(KRX) 및 공개 시장 데이터 기반의 정량 정보 요약이며, 특정 테마나 종목의 매수·매도 권유가 아닙니다. 모든 투자 판단과 책임은 투자자 본인에게 있습니다.
      </div>
    </article>"""

        is_flagship = tid in flagship_ids
        html_out = render_shell(
            title,
            desc,
            canonical,
            ld_obj,
            "themes",
            body_html,
            robots="" if is_flagship else "noindex, follow",
        )
        fname = f"theme-{tid}.html"
        (THEMES_OUT / fname).write_text(html_out, encoding="utf-8")
        written_files.add(fname)
        if is_flagship:
            generated_urls.append((canonical, today_ymd, "daily", "0.75"))

    # Build /themes/index.html Hub
    hub_cards = []
    for rank_idx, (_, d1, d3, th, stocks) in enumerate(selected, start=1):
        tid = str(th.get("theme_id")).strip()
        name = str(th.get("name")).strip()
        top_s = sorted(stocks, key=lambda s: -safe_float(s.get("day1", 0.0)))[:2]
        leaders_str = ", ".join(str(s.get("name") or "") for s in top_s if s.get("name"))
        d1_cls = "pos" if d1 > 0 else ("neg" if d1 < 0 else "")
        nf_attr = '' if tid in flagship_ids else ' rel="nofollow"'
        hub_cards.append(
            f'<a class="theme-card" href="/themes/theme-{esc(tid)}"{nf_attr}>'
            f'<div class="theme-card-top"><span class="theme-card-name">#{rank_idx} {esc(name)}</span>'
            f'<span class="{d1_cls}" style="font-weight:900;font-family:monospace;">{esc(fmt_pct(d1))}</span></div>'
            f'<div class="theme-card-meta"><span>대장주: {esc(leaders_str)}</span><span>{len(stocks)}종목 · 3일 {esc(fmt_pct(d3))}</span></div>'
            f'</a>'
        )

    hub_title = f"국내 증시 전체 주도 테마 {len(selected)}종 · 관련주·대장주 수급 허브 | DAJAVATA(다자바타)"
    hub_desc = f"코스피·코스닥 실시간 전체 주도 테마 {len(selected)}종의 1일·3일 등락률, 대장주, 구성 종목 시세·PER·PBR 및 AI 차트 분석을 무료로 제공합니다."
    hub_canon = f"{SITE_ORIGIN}/themes/"
    hub_ld = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "CollectionPage", "name": hub_title, "description": hub_desc, "url": hub_canon, "dateModified": today_ymd, "inLanguage": "ko-KR"},
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "DAJAVATA 메인", "item": f"{SITE_ORIGIN}/"},
                    {"@type": "ListItem", "position": 2, "name": "전체 주도 테마 허브", "item": hub_canon},
                ],
            },
        ],
    }
    hub_body = f"""
    <section class="card">
      <span class="badge">LIVE THEME DIRECTORY · UPDATED {esc(today_ymd)}</span>
      <h1>국내 증시 전체 주도 테마 {len(selected)}종 · 관련주 · 대장주 아카이브</h1>
      <p class="lead">실시간 시장 수급과 종목 깊이를 기준으로 정리한 국내 증시 전체 {len(selected)}개 테마의 대장주·등락률·밸류에이션 영구 아카이브입니다. 각 테마를 클릭하면 구성 종목 전체 표와 AI 차트 스캐너 바로가기를 확인할 수 있습니다.</p>
      <div class="theme-grid">{"".join(hub_cards)}</div>
      <div class="cta-row">
        <a class="btn" href="/?view=themes" rel="nofollow">실시간 전체 테마 대시보드 열기 →</a>
        <a class="btn sec" href="/briefing/">데일리 증시 시황 아카이브</a>
      </div>
    </section>"""
    (THEMES_OUT / "index.html").write_text(
        render_shell(hub_title, hub_desc, hub_canon, hub_ld, "themes", hub_body),
        encoding="utf-8",
    )
    # [v153 U-02 / v179.1 SEO Diet] Keep all previously published theme-*.html pages on disk (0 404s)
    # while ensuring non-flagship historical files stay out of sitemap.xml (no thin-content crawl bloat).
    for existing_f in sorted(THEMES_OUT.glob("theme-*.html")):
        if existing_f.name not in written_files:
            try:
                old_html = existing_f.read_text(encoding="utf-8")
                patched = old_html
                if 'name="robots"' not in patched and '<link rel="canonical"' in patched:
                    patched = patched.replace(
                        '<link rel="canonical"',
                        '<meta name="robots" content="noindex, follow">\n  <link rel="canonical"',
                        1,
                    )
                if "noindex" in patched.lower() and "ca-pub-1550353566137169" in patched:
                    patched = re.sub(r'[ \t]*<meta name="google-adsense-account"[^>]*>\r?\n?', "", patched)
                    patched = re.sub(r'[ \t]*<script async src="https://pagead2\.googlesyndication\.com/pagead/js/adsbygoogle\.js\?client=ca-pub-1550353566137169"[^>]*></script>\r?\n?', "", patched)
                if patched != old_html:
                    existing_f.write_text(patched, encoding="utf-8")
            except Exception:
                pass
    generated_urls.insert(0, (hub_canon, today_ymd, "daily", "0.9"))
    print(
        f"[SEO] Generated /themes/index.html + {len(selected)} theme detail pages "
        f"(permanent HTTP 200 archive; {len(flagship_ids)} flagship in sitemap, {max(0, len(selected) - len(flagship_ids))} noindex,follow)."
    )
    return generated_urls


def parse_ymd_from_briefing(briefing: dict, fallback_ymd: str) -> str:
    raw = str(briefing.get("date") or "")
    m = re.search(r"(20\d{2})\D+(\d{1,2})\D+(\d{1,2})", raw)
    if m:
        return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    return fallback_ymd


def _inline_spark_svg(series_vals: list, chg_pct: float) -> str:
    """[v240 UP-10] Pure zero-JS inline SVG sparkline (<550B) for static SEO briefing index cards."""
    pts = []
    for it in (series_vals or []):
        v = it[1] if isinstance(it, (list, tuple)) and len(it) >= 2 else (it.get("v") if isinstance(it, dict) else it)
        fv = safe_float(v, float("nan"))
        if fv == fv and fv != 0.0:
            pts.append(fv)
    if len(pts) < 2:
        return ""
    if len(pts) > 24:
        step = (len(pts) - 1) / 23.0
        pts = [pts[int(round(i * step))] for i in range(24)]
    mn, mx = min(pts), max(pts)
    span = mx - mn
    coords = []
    n_p = len(pts)
    for i, v in enumerate(pts):
        x = 2.0 + (i / (n_p - 1)) * 96.0
        y = (13.0 if span <= 1e-12 else (3.0 + (1.0 - (v - mn) / span) * 20.0))
        coords.append(f"{x:.1f},{y:.1f}")
    col = "#f43f5e" if chg_pct > 0 else ("#38bdf8" if chg_pct < 0 else "#94a3b8")
    return (
        f'<svg viewBox="0 0 100 26" width="100" height="26" aria-hidden="true" '
        f'style="display:block;margin:6px auto 0;width:100%;max-width:110px;height:26px;">'
        f'<polyline fill="none" stroke="{col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" '
        f'points="{" ".join(coords)}"/></svg>'
    )


def generate_briefing_pages(today_ymd: str, themes_raw: list, details_map: dict, indices_raw: dict, daily_brief: dict) -> list:
    BRIEFING_OUT.mkdir(parents=True, exist_ok=True)
    archive = load_json(ARCHIVE_PATH, [])
    if not isinstance(archive, list):
        archive = []

    snap_ymd = parse_ymd_from_briefing(daily_brief if isinstance(daily_brief, dict) else {}, today_ymd)
    idx_map = (indices_raw.get("indices") or {}) if isinstance(indices_raw, dict) else {}

    def pick_idx(keys):
        for k in keys:
            v = idx_map.get(k)
            if isinstance(v, dict):
                raw_px = v.get("value") if v.get("value") is not None else v.get("price")
                if raw_px is not None and str(raw_px).strip() != "":
                    px_num = safe_float(raw_px, 0.0)
                    val_str = f"{px_num:,.2f}" if px_num != 0 else str(raw_px)
                    return {
                        "key": k,
                        "name": v.get("name") or k,
                        "value": val_str,
                        "changePct": safe_float(v.get("chgPct", v.get("changePct", v.get("change_pct", 0.0)))),
                    }
        return None

    key_indices = []
    for label, ks in [
        ("코스피 (KOSPI)", ["KOSPI", "kospi"]),
        ("코스닥 (KOSDAQ)", ["KOSDAQ", "kosdaq"]),
        ("나스닥 (NASDAQ)", ["NASDAQ", "IXIC", "^IXIC"]),
        ("S&P 500", ["SP500", "GSPC", "^GSPC"]),
        ("원/달러 환율", ["USDKRW", "KRW=X"]),
        ("필라델피아 반도체", ["SOX", "^SOX"]),
    ]:
        got = pick_idx(ks)
        if got:
            got["label"] = label
            key_indices.append(got)

    def _theme_pct(t, num_key, str_key):
        v = t.get(num_key)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return float(v)
        return safe_float(t.get(str_key, 0.0))

    top_themes = sorted(
        [t for t in themes_raw if isinstance(t, dict) and t.get("name")],
        key=lambda t: -_theme_pct(t, "day1Pos", "day1"),
    )[:10]
    top_themes_compact = []
    for t in top_themes:
        nm = str(t.get("name"))
        tid = str(t.get("theme_id") or "")
        st_list = details_map.get(nm) if isinstance(details_map, dict) else []
        leader = ""
        if isinstance(st_list, list) and st_list:
            top1 = max(st_list, key=lambda s: safe_float(s.get("day1", 0.0)))
            leader = f"{top1.get('name', '')} ({fmt_pct(top1.get('day1', 0.0))})"
        top_themes_compact.append({
            "name": nm,
            "theme_id": tid,
            "day1": round(_theme_pct(t, "day1Pos", "day1"), 2),
            "day3": round(_theme_pct(t, "day3Pos", "day3"), 2),
            "leader": leader,
        })

    # [v150 P2-12] Empty-data guard: never write an empty briefing entry or overwrite valid archive when both sources failed
    if not key_indices and not top_themes_compact:
        print("[SEO][WARN] Both market_indices_cache and theme_cache empty; skipping briefing overwrite.")
        return []

    # [v160 P0-06] Anchor snap_ymd to official KRX krx_bizdate (blocks holiday 12/25, 12/31, 01/01 fake pages)
    krx_biz_ymd = str((indices_raw or {}).get("krx_bizdate") or "").strip()
    if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", krx_biz_ymd):
        snap_ymd = krx_biz_ymd
    try:
        snap_dt = datetime.datetime.strptime(snap_ymd, "%Y-%m-%d")
        if snap_dt.weekday() == 5:
            snap_ymd = (snap_dt - datetime.timedelta(days=1)).strftime("%Y-%m-%d")
        elif snap_dt.weekday() == 6:
            snap_ymd = (snap_dt - datetime.timedelta(days=2)).strftime("%Y-%m-%d")
    except Exception:
        pass
    if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", snap_ymd):
        snap_ymd = today_ymd

    # [v207 P2-16 / v215 B7] Only copy daily_briefing headline/summary when its date matches snap_ymd AND passes schema quality guard
    _db_date_raw = str((daily_brief or {}).get("date") or "")
    _db_m = re.search(r"(20\d{2})\D+(\d{1,2})\D+(\d{1,2})", _db_date_raw)
    _db_ymd = f"{_db_m.group(1)}-{int(_db_m.group(2)):02d}-{int(_db_m.group(3)):02d}" if _db_m else ""
    _db_sum = str((daily_brief or {}).get("summary") or "").strip()
    _db_bul = (daily_brief or {}).get("bullets")
    _db_has_body = len(_db_sum) >= 40 and ((isinstance(_db_bul, list) and len(_db_bul) > 0) or (isinstance((daily_brief or {}).get("topThemes"), list) and len((daily_brief or {}).get("topThemes") or []) > 0))
    _use_daily_brief = bool(_db_ymd == snap_ymd and _db_has_body)

    entry = {
        "ymd": snap_ymd,
        "updated_at": str((daily_brief or {}).get("updated_at") if _use_daily_brief else ((indices_raw or {}).get("updated_at") or kst_now().strftime("%H:%M KST"))),
        "headline": str((daily_brief or {}).get("headline") if (_use_daily_brief and (daily_brief or {}).get("headline")) else f"{snap_ymd} 국내·글로벌 증시 데일리 브리핑"),
        "summary": str((daily_brief or {}).get("summary") if _use_daily_brief else ""),
        "indices": key_indices,
        "top_themes": top_themes_compact,
    }

    prev_latest = archive[0] if archive and isinstance(archive[0], dict) else None
    is_dup_holiday = (
        prev_latest is not None
        and prev_latest.get("ymd") != snap_ymd
        and prev_latest.get("indices") == key_indices
        and prev_latest.get("top_themes") == top_themes_compact
    )
    if not is_dup_holiday:
        archive = [a for a in archive if isinstance(a, dict) and a.get("ymd") != snap_ymd]
        archive.insert(0, entry)
    archive.sort(key=lambda a: str(a.get("ymd") or ""), reverse=True)
    archive = archive[:MAX_BRIEFING_DAYS]

    # Persist archive across all 3 data directories
    archive_txt = json.dumps(archive, ensure_ascii=False, indent=2)
    for d in [ROOT / "data", ROOT / "dajavata_backend" / "data", DATA_DIR]:
        try:
            d.mkdir(parents=True, exist_ok=True)
            (d / "briefing_archive.json").write_text(archive_txt, encoding="utf-8")
        except Exception:
            pass

    generated_urls = []
    written_briefs = {"index.html"}
    for item in archive:
        ymd = str(item["ymd"])
        if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", ymd):
            continue
        written_briefs.add(f"{ymd}.html")
        hl = str(item.get("headline") or f"{ymd} 데일리 증시 시황")
        sm = str(item.get("summary") or "")
        upd = str(item.get("updated_at") or "")
        _live_idx_map = (indices_raw or {}).get("indices") if isinstance((indices_raw or {}).get("indices"), dict) else {}
        idx_cards = "".join(
            f'<div class="kpi"><div class="kpi-lbl">{esc(ix.get("label") or ix.get("name"))}</div>'
            f'<div class="kpi-val">{esc(ix.get("value"))}</div>'
            f'<div class="{"pos" if safe_float(ix.get("changePct")) > 0 else ("neg" if safe_float(ix.get("changePct")) < 0 else "")}" style="font-size:13px;font-weight:800;font-family:monospace;">{esc(fmt_pct(ix.get("changePct")))}</div>'
            f'{_inline_spark_svg((_live_idx_map.get(str(ix.get("key") or ix.get("id") or ix.get("name") or "")) or {}).get("series") if ymd == snap_ymd else [], safe_float(ix.get("changePct")))}</div>'
            for ix in (item.get("indices") or [])
        )
        th_rows_list = []
        for i, th in enumerate(item.get("top_themes") or [], start=1):
            tid_val = str(th.get("theme_id") or "").strip()
            has_theme_page = bool(tid_val and (THEMES_OUT / f"theme-{tid_val}.html").is_file())
            link_cell = (
                f'<a class="mini-btn" href="/themes/theme-{esc(tid_val)}">테마 상세 →</a>'
                if has_theme_page
                else '<a class="mini-btn" href="/?view=themes" rel="nofollow">테마 목록 →</a>'
            )
            d1_v = safe_float(th.get("day1"))
            d1_cls = "pos" if d1_v > 0 else ("neg" if d1_v < 0 else "")
            th_rows_list.append(
                f"<tr><td>{i}</td><td><strong>{esc(th.get('name'))}</strong></td>"
                f"<td class='{d1_cls}' style='font-weight:800;font-family:monospace;'>{esc(fmt_pct(th.get('day1')))}</td>"
                f"<td style='font-family:monospace;'>{esc(fmt_pct(th.get('day3')))}</td>"
                f"<td>{esc(th.get('leader') or '-')}</td>"
                f"<td>{link_cell}</td></tr>"
            )
        th_rows = "".join(th_rows_list)

        title = f"{ymd} 국내·글로벌 증시 데일리 브리핑 · 주도 테마 TOP 10 | DAJAVATA"
        raw_desc = f"{ymd} 증시 시황: {hl}. {sm} 코스피·코스닥·미국 지수 및 주도 테마 TOP 10 리포트."
        desc = (raw_desc[:152].rstrip() + "…") if len(raw_desc) > 155 else raw_desc
        canonical = f"{SITE_ORIGIN}/briefing/{ymd}"
        ld_obj = {
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "Article",
                    "headline": title,
                    "description": desc,
                    "image": f"{SITE_ORIGIN}/og-image.png",
                    "datePublished": ymd,
                    "dateModified": ymd,
                    "author": {"@type": "Organization", "@id": f"{SITE_ORIGIN}/#organization", "name": "DAJAVATA", "url": SITE_ORIGIN},
                    "publisher": {
                        "@type": "Organization",
                        "@id": f"{SITE_ORIGIN}/#organization",
                        "name": "DAJAVATA",
                        "url": SITE_ORIGIN,
                        "logo": {"@type": "ImageObject", "url": f"{SITE_ORIGIN}/icon-512.png", "width": 512, "height": 512},
                    },
                    "mainEntityOfPage": {"@type": "WebPage", "@id": canonical},
                    "inLanguage": "ko-KR",
                },
                {
                    "@type": "Dataset",
                    "name": f"DAJAVATA {ymd} 국내·글로벌 증시 데일리 시황 및 주도 테마 데이터",
                    "description": desc,
                    "url": canonical,
                    "isAccessibleForFree": True,
                    "license": f"{SITE_ORIGIN}/terms",
                    "inLanguage": "ko-KR",
                    "temporalCoverage": ymd,
                    "keywords": ["코스피", "코스닥", "미국증시", "주도테마", ymd],
                    "variableMeasured": ["국내외 지수 등락률", "당일 주도 테마 TOP 10", "3일 누적 수급"],
                    "creator": {"@type": "Organization", "name": "DAJAVATA", "url": SITE_ORIGIN},
                    "dateModified": ymd,
                },
                {
                    "@type": "BreadcrumbList",
                    "itemListElement": [
                        {"@type": "ListItem", "position": 1, "name": "DAJAVATA 메인", "item": f"{SITE_ORIGIN}/"},
                        {"@type": "ListItem", "position": 2, "name": "데일리 시황 아카이브", "item": f"{SITE_ORIGIN}/briefing/"},
                        {"@type": "ListItem", "position": 3, "name": ymd, "item": canonical},
                    ],
                },
            ],
        }
        body_html = f"""
    <article class="card">
      <span class="badge">DAILY MARKET BRIEFING · {esc(ymd)} · {esc(upd)}</span>
      <h1>{esc(ymd)} 증시 데일리 시황 · 주도 테마 리포트</h1>
      <p class="lead"><strong>{esc(hl)}</strong>{f' — {esc(sm)}' if sm else ''}</p>
      {f'<h2>🌐 주요 국내·글로벌 지수 마감 현황</h2><div class="kpi-grid">{idx_cards}</div>' if idx_cards else ''}
      <h2>🔥 당일 실시간 주도 테마 TOP 10</h2>
      <div class="tbl-wrap">
        <table>
          <thead><tr><th>순위</th><th>테마명</th><th>1일 등락</th><th>3일 추이</th><th>선도 대장주</th><th>상세</th></tr></thead>
          <tbody>{th_rows}</tbody>
        </table>
      </div>
      <div class="cta-row">
        <a class="btn" href="/">실시간 메인 홈 커맨드 센터 →</a>
        <a class="btn sec" href="/themes/">전체 주도 테마 허브</a>
        <a class="btn sec" href="/briefing/">최근 시황 아카이브 목록</a>
      </div>
      <div class="disclaimer">
        ※ 본 데일리 브리핑은 공개 시장 데이터 기반의 사실 요약이며, 특정 금융상품의 매수·매도 권유가 아닙니다.
      </div>
    </article>"""
        (BRIEFING_OUT / f"{ymd}.html").write_text(
            render_shell(title, desc, canonical, ld_obj, "briefing", body_html),
            encoding="utf-8",
        )
        generated_urls.append((canonical, ymd, "weekly", "0.8"))

    # Hub /briefing/index.html
    hub_cards = "".join(
        f'<a class="theme-card" href="/briefing/{esc(a["ymd"])}">'
        f'<div class="theme-card-top"><span class="theme-card-name">📅 {esc(a["ymd"])} 시황 리포트</span>'
        f'<span style="font-size:11.5px;color:#38bdf8;font-weight:700;">{esc(a.get("updated_at") or "")}</span></div>'
        f'<div style="font-size:13px;color:#cbd5e1;">{esc(a.get("headline") or "")}</div>'
        f'<div class="theme-card-meta"><span>주도 테마: {esc(", ".join(t.get("name","") for t in (a.get("top_themes") or [])[:3]))}</span></div>'
        f'</a>'
        for a in archive
    )
    hub_title = "데일리 증시 시황 · 주도 테마 브리핑 아카이브 (최근 14거래일) | DAJAVATA"
    hub_desc = "매일 자동 업데이트되는 국내 코스피·코스닥·미국 주요 지수 및 당일 주도 테마 TOP 10 데일리 브리핑 아카이브입니다."
    hub_canon = f"{SITE_ORIGIN}/briefing/"
    hub_ld = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "CollectionPage", "name": hub_title, "description": hub_desc, "url": hub_canon, "dateModified": today_ymd, "inLanguage": "ko-KR"},
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "DAJAVATA 메인", "item": f"{SITE_ORIGIN}/"},
                    {"@type": "ListItem", "position": 2, "name": "데일리 시황 아카이브", "item": hub_canon},
                ],
            },
        ],
    }
    # [v230 P2-18] Enrich /briefing/index.html with live market regime summary + editorial methodology (>1,200 chars)
    idx_map = (indices_raw.get("indices") if isinstance(indices_raw, dict) else {}) or {}
    kpi_defs = [
        ("KOSPI", "코스피 (KOSPI)"),
        ("KOSDAQ", "코스닥 (KOSDAQ)"),
        ("NASDAQ", "미국 나스닥"),
        ("SP500", "미국 S&P 500"),
        ("USDKRW", "원/달러 환율"),
        ("GOLD", "국제 금 선물"),
    ]
    kpi_cards = []
    for k_id, k_lbl in kpi_defs:
        item = idx_map.get(k_id) if isinstance(idx_map, dict) else None
        if not isinstance(item, dict):
            continue
        raw_px = item.get("value") if item.get("value") is not None else item.get("price")
        px_num = safe_float(raw_px, 0.0)
        val = f"{px_num:,.2f}" if px_num > 0 else (str(raw_px) if raw_px not in (None, "") else "-")
        chg = item.get("chgPct")
        if chg is None:
            chg = item.get("changePct")
        if chg is None:
            chg = item.get("changeRate")
        chg_str = f"{float(chg):+.2f}%" if chg is not None else ""
        chg_col = "#f87171" if (chg is not None and float(chg) > 0) else ("#60a5fa" if (chg is not None and float(chg) < 0) else "#94a3b8")
        kpi_cards.append(
            f'<div style="padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,0.22);background:rgba(15,23,42,0.45);">'
            f'<div style="font-size:11.5px;color:#94a3b8;font-weight:700;">{esc(k_lbl)}</div>'
            f'<div style="font-size:16px;font-weight:800;color:#f8fafc;margin-top:2px;">{esc(val)} <span style="font-size:12px;color:{chg_col};">{esc(chg_str)}</span></div>'
            f'{_inline_spark_svg(item.get("series") or [], safe_float(chg, 0.0))}'
            f'</div>'
        )
    kpi_grid_html = (
        f'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:14px 0 18px;">{"".join(kpi_cards)}</div>'
        if kpi_cards else ""
    )
    hub_body = f"""
    <section class="card">
      <span class="badge">ROLLING 14-DAY MARKET ARCHIVE</span>
      <h1>DAJAVATA 데일리 증시 시황 아카이브</h1>
      <p class="lead">매일 한국 증시 장 마감과 글로벌 주요 지수 마감 시점에 맞춰 자동 기록되는 코스피·코스닥·미국 주요 지수 및 당일 주도 테마 TOP 10 일별 리포트 아카이브입니다. 최근 14거래일의 시장 온도, 섹터 순환매, 주도 대장주 변화 흐름을 한눈에 추적할 수 있습니다.</p>
      {kpi_grid_html}
      <div class="theme-grid">{hub_cards}</div>
      <div style="margin-top:20px;padding:16px 18px;border-radius:12px;border:1px solid rgba(148,163,184,0.22);background:rgba(15,23,42,0.35);line-height:1.75;font-size:13.5px;color:#cbd5e1;">
        <h2 style="margin:0 0 8px;font-size:16px;color:#f8fafc;">데일리 시황 리포트 집계 기준 및 활용 가이드</h2>
        <p style="margin:0 0 8px;">DAJAVATA 데일리 시황 리포트는 한국거래소(KRX) 정규장 마감 데이터, 미국 뉴욕증시(NYSE·NASDAQ) 주요 지수, 서울외환시장 기준 원/달러 환율, 그리고 국내 260여 개 주식 테마의 당일 등락률 및 3거래일 연속 추세를 교차 집계해 객관적인 사실 요약 형태로 제공합니다.</p>
        <p style="margin:0 0 8px;">각 일자별 상세 리포트에서는 ① 한·미 핵심 지수 등락 및 시장 국면 요약, ② 당일 자금이 집중된 상위 10개 주도 테마와 3일 누적 모멘텀, ③ 테마별 선도 대장주의 가격·등락률 흐름을 함께 확인할 수 있으며, 상단 메뉴의 실시간 마켓 커맨드 센터와 AI 차트 스캐너에서 종목별 정량 지표·수급 데이터를 바로 교차 검증할 수 있습니다.</p>
        <p style="margin:0;color:#94a3b8;font-size:12.5px;">※ 모든 데일리 시황 아카이브는 공개 시장 데이터를 구조화한 정보 제공용 리포트이며, 특정 종목이나 금융상품에 대한 매수·매도 권유가 아닙니다. 최종 투자 판단과 책임은 이용자 본인에게 있습니다.</p>
      </div>
      <div class="cta-row">
        <a class="btn" href="/">실시간 메인 홈 시황판 →</a>
        <a class="btn sec" href="/themes/">전체 주도 테마 아카이브</a>
        <a class="btn sec" href="/guide/">DAJAVATA 기능 가이드</a>
      </div>
    </section>"""
    (BRIEFING_OUT / "index.html").write_text(
        render_shell(hub_title, hub_desc, hub_canon, hub_ld, "briefing", hub_body),
        encoding="utf-8",
    )
    # [v153 P1-22] Remove stale briefing files ONLY after all new pages + index.html have been safely written
    for old_f in BRIEFING_OUT.glob("20*.html"):
        if old_f.name not in written_briefs:
            try:
                old_f.unlink()
            except Exception:
                pass
    generated_urls.insert(0, (hub_canon, today_ymd, "daily", "0.9"))
    print(f"[SEO] Generated /briefing/index.html + {len(archive)} daily briefing page(s).")
    return generated_urls


def update_sitemap(theme_urls: list, brief_urls: list, today_ymd: str) -> int:
    ns = "http://www.sitemaps.org/schemas/sitemap/0.9"
    replace_themes = bool(theme_urls)
    replace_briefings = bool(brief_urls)
    existing = []
    if SITEMAP_PATH.is_file():
        try:
            tree = ET.parse(SITEMAP_PATH)
            root = tree.getroot()
            for u in root.findall(f"{{{ns}}}url"):
                loc_el = u.find(f"{{{ns}}}loc")
                if loc_el is None or not loc_el.text:
                    continue
                loc = loc_el.text.strip()
                # [v149 P1-24] Replace /themes/* or /briefing/* ONLY when that section generated valid URLs
                if replace_themes and loc.startswith(f"{SITE_ORIGIN}/themes/"):
                    continue
                if replace_briefings and loc.startswith(f"{SITE_ORIGIN}/briefing/"):
                    continue
                lm = (u.findtext(f"{{{ns}}}lastmod") or today_ymd).strip()
                cf = (u.findtext(f"{{{ns}}}changefreq") or "weekly").strip()
                pr = (u.findtext(f"{{{ns}}}priority") or "0.7").strip()
                if loc == f"{SITE_ORIGIN}/":
                    lm = today_ymd
                existing.append((loc, lm, cf, pr))
        except Exception as e:
            print(f"[SEO][ERROR] Failed to parse existing sitemap.xml — aborting overwrite to preserve static URLs: {e}")
            return 0

    # Only include /books/ in sitemap when books/index.html is indexable (no noindex meta)
    books_idx_path = DIST / "books" / "index.html"
    books_is_noindex = (
        books_idx_path.is_file()
        and "noindex" in books_idx_path.read_text(encoding="utf-8", errors="ignore").lower()
    )
    if books_is_noindex:
        existing = [x for x in existing if x[0] != f"{SITE_ORIGIN}/books/"]
    elif not any(x[0] == f"{SITE_ORIGIN}/books/" for x in existing):
        existing.append((f"{SITE_ORIGIN}/books/", today_ymd, "weekly", "0.85"))

    merged = []
    seen = set()
    for row in existing + list(theme_urls or []) + list(brief_urls or []):
        if row[0] in seen:
            continue
        seen.add(row[0])
        merged.append(row)

    lines = ['<?xml version="1.0" encoding="UTF-8"?>', f'<urlset xmlns="{ns}">']
    for loc, lm, cf, pr in merged:
        lines.append("  <url>")
        lines.append(f"    <loc>{esc(loc)}</loc>")
        lines.append(f"    <lastmod>{esc(lm)}</lastmod>")
        lines.append(f"    <changefreq>{esc(cf)}</changefreq>")
        lines.append(f"    <priority>{esc(pr)}</priority>")
        lines.append("  </url>")
    lines.append("</urlset>")
    SITEMAP_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"[SEO] Updated sitemap.xml with {len(merged)} total URLs.")
    return len(merged)


def update_llms_txt() -> None:
    if not LLMS_PATH.is_file():
        return
    txt = LLMS_PATH.read_text(encoding="utf-8")
    additions = [
        (
            "https://dajavata.com/themes/",
            "- [국내 증시 전체 주도 테마 아카이브 (Static HTML)](https://dajavata.com/themes/): 코스피·코스닥 전체 264+ 주도 테마의 1일·3일 수급, 대장주, 구성 종목 PER/PBR 및 AI 차트 바로가기",
        ),
        (
            "https://dajavata.com/briefing/",
            "- [데일리 증시 시황 브리핑 아카이브 (Static HTML)](https://dajavata.com/briefing/): 최근 14거래일 국내·글로벌 주요 지수 및 당일 주도 테마 TOP 10 일별 자동 리포트",
        ),
    ]
    changed = False
    for url_part, line in additions:
        if url_part not in txt:
            anchor = "https://dajavata.com/books/"
            pos = txt.find(anchor)
            if pos != -1:
                nl = txt.find("\n", pos)
                if nl != -1:
                    txt = txt[: nl + 1] + line + "\n" + txt[nl + 1 :]
                    changed = True
                else:
                    txt = txt + "\n" + line + "\n"
                    changed = True
            else:
                txt = txt.rstrip() + "\n" + line + "\n"
                changed = True
    if changed:
        LLMS_PATH.write_text(txt, encoding="utf-8")
        print("[SEO] Updated llms.txt with /themes/ and /briefing/ hubs.")


def update_llms_full_and_rss(today_ymd: str, themes_raw: list, brief_urls: list, flagship_ids: set | None = None) -> None:
    """[v150 U-10 / v152 P1-13 / v180 D-32] Auto-refresh llms-full.txt (indexable flagship themes prioritized) & rss.xml (existing HTML + <=14 cap)."""
    llms_full = DIST / "llms-full.txt"
    if llms_full.is_file():
        try:
            txt = llms_full.read_text(encoding="utf-8")
            valid_themes = [
                t for t in (themes_raw or [])
                if isinstance(t, dict)
                and t.get("name")
                and t.get("theme_id")
                and (THEMES_OUT / f"theme-{str(t.get('theme_id')).strip()}.html").is_file()
            ]
            flag_only = [t for t in valid_themes if flagship_ids and str(t.get("theme_id")).strip() in flagship_ids]
            pool_th = flag_only if len(flag_only) >= 5 else valid_themes
            top_th = sorted(
                pool_th,
                key=lambda t: -safe_float(t.get("day1Pos", t.get("day1", 0.0))),
            )[:10]
            latest_brief_url = next((u[0] for u in (brief_urls or []) if re.search(r"/briefing/20\d{2}-\d{2}-\d{2}$", u[0])), f"{SITE_ORIGIN}/briefing/")
            block_lines = [
                "<!-- AUTO-LIVE-INDEX-START -->",
                f"## 실시간 자동 갱신 시황 & 주도 테마 스냅샷 ({today_ymd})",
                f"- [최신 데일리 증시 시황 브리핑]({latest_brief_url})",
                f"- [국내 증시 전체 주도 테마 허브]({SITE_ORIGIN}/themes/)",
            ]
            for t in top_th:
                tid = str(t.get("theme_id")).strip()
                nm = str(t.get("name")).strip()
                d1 = safe_float(t.get("day1Pos", t.get("day1", 0.0)))
                block_lines.append(f"- [{nm} 관련주·대장주 ({d1:+.2f}%)]({SITE_ORIGIN}/themes/theme-{tid})")
            block_lines.append("<!-- AUTO-LIVE-INDEX-END -->")
            block = "\n".join(block_lines) + "\n"
            if "<!-- AUTO-LIVE-INDEX-START -->" in txt and "<!-- AUTO-LIVE-INDEX-END -->" in txt:
                new_txt = re.sub(r"<!-- AUTO-LIVE-INDEX-START -->.*?<!-- AUTO-LIVE-INDEX-END -->\n?", block, txt, flags=re.S)
            else:
                new_txt = txt.rstrip() + "\n\n" + block
            if new_txt != txt:
                llms_full.write_text(new_txt, encoding="utf-8")
                print("[SEO] Updated llms-full.txt live index section.")
        except Exception as e:
            print(f"[SEO][WARN] llms-full.txt update skipped: {e}")

    rss_path = DIST / "rss.xml"
    if rss_path.is_file() and brief_urls:
        try:
            latest_brief_url = next((u[0] for u in brief_urls if re.search(r"/briefing/20\d{2}-\d{2}-\d{2}$", u[0])), "")
            if latest_brief_url:
                from email.utils import format_datetime
                rss_txt = rss_path.read_text(encoding="utf-8")
                pub_rfc = format_datetime(kst_now())
                m_bd = re.search(r"/briefing/(20\d{2}-\d{2}-\d{2})$", latest_brief_url)
                brief_ymd = m_bd.group(1) if m_bd else today_ymd
                changed = False
                if latest_brief_url not in rss_txt:
                    item_xml = (
                        "    <item>\n"
                        f"      <title>{esc(brief_ymd)} 국내·글로벌 증시 데일리 시황 브리핑</title>\n"
                        f"      <link>{esc(latest_brief_url)}</link>\n"
                        f"      <guid isPermaLink=\"true\">{esc(latest_brief_url)}</guid>\n"
                        f"      <pubDate>{pub_rfc}</pubDate>\n"
                        "      <category>데일리 시황</category>\n"
                        "      <dc:creator>DAJAVATA</dc:creator>\n"
                        f"      <description>{esc(brief_ymd)} 코스피·코스닥·나스닥·S&amp;P500·원달러 환율 및 당일 주도 테마 TOP 10 자동 리포트</description>\n"
                        "    </item>\n"
                    )
                    m_anchor = re.search(r"^[ \t]*<item>", rss_txt, flags=re.M)
                    if m_anchor:
                        idx = m_anchor.start()
                        rss_txt = rss_txt[:idx] + item_xml + rss_txt[idx:]
                        changed = True
                # [v233 A14] Unified RSS cap: up to 5 latest valid /briefing/ items + up to 15 editorial/guide items (<=20 total, GUID-deduped)
                brief_seen = 0
                editorial_seen = 0
                seen_guids = set()
                def _cap_rss_items(m):
                    nonlocal brief_seen, editorial_seen
                    blk = m.group(0)
                    m_g = re.search(r"<guid[^>]*>(.*?)</guid>", blk, flags=re.S)
                    guid = m_g.group(1).strip() if m_g else ""
                    if guid:
                        if guid in seen_guids:
                            return ""
                        seen_guids.add(guid)
                    m_b = re.search(r"/briefing/(20\d{2}-\d{2}-\d{2})", blk)
                    if m_b:
                        if not (BRIEFING_OUT / f"{m_b.group(1)}.html").is_file():
                            return ""
                        brief_seen += 1
                        if brief_seen > 5:
                            return ""
                        return blk
                    editorial_seen += 1
                    if editorial_seen > 15:
                        return ""
                    return blk
                pruned_txt = re.sub(r"\s*<item>.*?</item>", _cap_rss_items, rss_txt, flags=re.S)
                if pruned_txt != rss_txt:
                    rss_txt = pruned_txt
                    changed = True
                # Always keep <lastBuildDate> fresh when rss changes
                if changed and "<lastBuildDate>" in rss_txt:
                    rss_txt = re.sub(r"<lastBuildDate>.*?</lastBuildDate>", f"<lastBuildDate>{pub_rfc}</lastBuildDate>", rss_txt, count=1)
                if changed:
                    ET.fromstring(rss_txt.encode("utf-8"))
                    rss_path.write_text(rss_txt, encoding="utf-8")
                    print(f"[SEO] Updated rss.xml ({brief_ymd}, unified <=5 briefing + <=15 editorial).")
        except Exception as e:
            print(f"[SEO][WARN] rss.xml update skipped: {e}")


def main():
    today_ymd = kst_now().strftime("%Y-%m-%d")
    themes_raw = load_json(DATA_DIR / "theme_cache.json", [])
    if isinstance(themes_raw, dict):
        themes_raw = themes_raw.get("themes", [])
    details_map = load_json(DATA_DIR / "theme_details.json", {})
    indices_raw = load_json(DATA_DIR / "market_indices_cache.json", {})
    daily_brief = load_json(DATA_DIR / "daily_briefing.json", {})

    # [v180 D-32] Anchor lastmod/dateModified to official krx_bizdate so weekend/holiday runs don't churn timestamps
    krx_biz = str((indices_raw or {}).get("krx_bizdate") or "").strip()
    effective_ymd = krx_biz if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", krx_biz) else today_ymd

    theme_urls = generate_theme_pages(effective_ymd, themes_raw, details_map)
    selected_all = select_top_themes(themes_raw, details_map, TOP_THEME_LIMIT)
    flagship_ids = select_flagship_theme_ids(selected_all, SITEMAP_THEME_LIMIT)
    brief_urls = generate_briefing_pages(effective_ymd, themes_raw, details_map, indices_raw, daily_brief)
    total = update_sitemap(theme_urls, brief_urls, effective_ymd)
    update_llms_txt()
    update_llms_full_and_rss(effective_ymd, themes_raw, brief_urls, flagship_ids=flagship_ids)
    print(f"[SEO] Complete. Total indexed URLs in sitemap.xml: {total}")


if __name__ == "__main__":
    main()
