"""
DAJAVATA Dual-Guard Layer 2 — Guard #1: Cross-Module Contract, Key, DOM ID & CSSOM Guard
Zero production code impact; runs in ~2-3 seconds before every deploy.

Checks:
  1. Cross-module window.<Module>.<method>() calls match actual exported properties
     (catches ChartScanner.openStock, ChartWorkspacePro.getChartType, DajavataLiveQuotes.getFxRate, etc.).
  2. localStorage.getItem('dajavata_*') keys exist in at least one write/vault site
     (catches dajavata_workspace_ux_v1 vs dajavata_workspace_prefs_v1 and dajavata_alpha_uid typos).
  3. Standalone static document.getElementById('...') targets exist in index.html or JS id= definitions
     (catches #mh-treemap-search-input dead selector typos without flagging valid `||` fallback chains).
  4. Dead CSSOM [style*="#..."] selectors on JS-styled elements are 0 across all 15 dist/*.css files.
  5. High-risk domain anti-patterns (unguarded st.timeframe, raw .replace('.', '-') in Yahoo lookup,
     IDE diff-preview truncation corruption across all 59 source files).
"""
from __future__ import annotations

import pathlib
import re
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
BACKEND = ROOT / "dajavata_backend"

TRACKED_MODULES = [
    "ChartScanner",
    "ChartWorkspacePro",
    "ChartQuantLab",
    "ChartQuantLabV2",
    "ChartQuantLabV3",
    "ChartFormulaEngine",
    "ChartFormulaStudio",
    "ChartFormulaVault",
    "ChartMultiChart",
    "DajavataPro",
    "DajavataSuite",
    "DajavataScorecard",
    "DajavataVisual",
    "DajavataTvPower",
    "DajavataTvWave2",
    "DajavataRightDock",
    "DajavataTreemap",
    "DajavataSymbolPreview",
    "DajavataLiveQuotes",
    "DajavataCausalClock",
    "DajavataUpbitWsHub",
    "DajavataUserUniverse",
    "TraderRoom",
    "QuantHub",
    "QuantHubPro",
    "CryptoDesk",
    "MarketNote",
    "NewsWire",
    "CommunityHub",
]

OBJECT_BUILTIN_PROPS = {
    "toString", "valueOf", "hasOwnProperty", "constructor", "prototype",
    "call", "apply", "bind", "keys", "values", "entries", "length",
    "__loaded", "__isStub", "__v",
}

LEGACY_READ_ONLY_KEYS = {
    "dajavata_theme",
    "dajavata_drawings_v1",
    "dajavata_drawings_v2",
    "dajavata_formulas_v1",
    "dajavata_vault_v1",
    "dajavata_vault_v2",
    "dajavata_admin_token",
    "dajavata_admin_session",
}

EXTERNAL_OR_OPTIONAL_IDS = {
    "google_translate_element",
    "dajavata-admin-auth-modal",
    "dajavata-editor-modal",
    "admin-new-post-btn",
    "chart-scanner-css",
    "trader-room-css",
    "quant-hub-css",
    "market-note-css",
    "news-wire-css",
    "dajavata-pro-css",
    "dajavata-suite-css",
}

# Fast non-backtracking unrolled JS comment stripper (preserves strings & line numbers)
_JS_TOKEN_RE = re.compile(
    r"""(?P<str>'[^'\\\n]*(?:\\.[^'\\\n]*)*'|"[^"\\\n]*(?:\\.[^"\\\n]*)*"|`[^`\\]*(?:\\.[^`\\]*)*`)|(?P<line>//[^\n]*)|(?P<block>/\*[\s\S]*?\*/)"""
)


def strip_js_comments(src: str) -> str:
    def _repl(m: re.Match[str]) -> str:
        if m.group("str") is not None:
            return m.group("str")
        blk = m.group("block")
        if blk is not None:
            return "\n" * blk.count("\n")
        return ""
    return _JS_TOKEN_RE.sub(_repl, src)


def extract_top_level_object_keys(src: str, brace_open_idx: int) -> set[str]:
    keys: set[str] = set()
    n = len(src)
    i = brace_open_idx + 1
    depth = 1
    in_str = None
    buf = []
    while i < n and depth > 0:
        ch = src[i]
        if in_str:
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ("'", '"', "`"):
            if depth == 1:
                j = i + 1
                qchars = []
                while j < n:
                    if src[j] == "\\" and j + 1 < n:
                        qchars.append(src[j + 1])
                        j += 2
                        continue
                    if src[j] == ch:
                        break
                    qchars.append(src[j])
                    j += 1
                k = j + 1
                while k < n and src[k] in " \t\r\n":
                    k += 1
                if k < n and src[k] == ":":
                    keys.add("".join(qchars))
                i = j + 1
                continue
            in_str = ch
            i += 1
            continue
        if ch in "{[(":
            if depth == 1 and ch == "(":
                tok = "".join(buf).strip()
                m = re.search(r"(?:async\s+|get\s+|set\s+)?([A-Za-z_$][A-Za-z0-9_$]*)$", tok)
                if m:
                    keys.add(m.group(1))
                buf.clear()
            depth += 1
            i += 1
            continue
        if ch in "}])":
            depth -= 1
            if depth == 0:
                tok = "".join(buf).strip()
                m = re.fullmatch(r"([A-Za-z_$][A-Za-z0-9_$]*)", tok)
                if m:
                    keys.add(m.group(1))
                break
            i += 1
            continue
        if depth == 1:
            if ch == ":":
                tok = "".join(buf).strip()
                m = re.search(r"([A-Za-z_$][A-Za-z0-9_$]*)$", tok)
                if m:
                    keys.add(m.group(1))
                buf.clear()
            elif ch == ",":
                tok = "".join(buf).strip()
                m = re.fullmatch(r"([A-Za-z_$][A-Za-z0-9_$]*)", tok)
                if m:
                    keys.add(m.group(1))
                buf.clear()
            else:
                buf.append(ch)
        i += 1
    return keys


def collect_module_exports(cleaned_js: dict[str, str], index_html: str) -> dict[str, set[str]]:
    exports: dict[str, set[str]] = {m: set() for m in TRACKED_MODULES}
    all_sources = list(cleaned_js.items()) + [("index.html", index_html)]
    for _, cleaned in all_sources:
        for mod in TRACKED_MODULES:
            if f"window.{mod}" not in cleaned:
                continue
            for m in re.finditer(rf"\bwindow\.{mod}\s*=\s*\{{", cleaned):
                exports[mod] |= extract_top_level_object_keys(cleaned, m.end() - 1)
            for m in re.finditer(rf"Object\.assign\s*\(\s*window\.{mod}\s*,\s*\{{", cleaned):
                exports[mod] |= extract_top_level_object_keys(cleaned, m.end() - 1)
            for m in re.finditer(rf"\bwindow\.{mod}\s*=\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*;", cleaned):
                var_name = m.group(1)
                if var_name not in ("window", "null", "undefined", "true", "false"):
                    for vm in re.finditer(rf"\b(?:const|let|var)\s+{re.escape(var_name)}\s*=\s*\{{", cleaned):
                        exports[mod] |= extract_top_level_object_keys(cleaned, vm.end() - 1)
                    for vp in re.finditer(rf"\b{re.escape(var_name)}\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=", cleaned):
                        exports[mod].add(vp.group(1))
            for m in re.finditer(rf"\bwindow\.{mod}\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=", cleaned):
                exports[mod].add(m.group(1))
            for m in re.finditer(rf"Object\.defineProperty\s*\(\s*window\.{mod}\s*,\s*['\"]([A-Za-z_$][A-Za-z0-9_$]*)['\"]", cleaned):
                exports[mod].add(m.group(1))
            for m in re.finditer(rf"\bwindow\.{mod}\s*=\s*\(\s*function\b", cleaned):
                tail_slice = cleaned[m.start():]
                for rm in re.finditer(r"\breturn\s*\{", tail_slice):
                    ks = extract_top_level_object_keys(tail_slice, rm.end() - 1)
                    if len(ks) >= 2:
                        exports[mod] |= ks
    return exports


def check_cross_module_calls(cleaned_js: dict[str, str], index_html: str, exports: dict[str, set[str]]) -> list[str]:
    issues: list[str] = []
    enforced = {m for m, ks in exports.items() if len(ks) >= 2}
    call_pat = re.compile(
        r"\bwindow\.(" + "|".join(sorted(enforced)) + r")(?:\?\.)?\.([A-Za-z_$][A-Za-z0-9_$]*)\s*\("
    )
    for fname, cleaned in list(cleaned_js.items()) + [("index.html", index_html)]:
        for m in call_pat.finditer(cleaned):
            mod, prop = m.group(1), m.group(2)
            if prop in OBJECT_BUILTIN_PROPS:
                continue
            if prop not in exports[mod]:
                line_no = cleaned[: m.start()].count("\n") + 1
                issues.append(f"{fname}:L{line_no} calls window.{mod}.{prop}() — NOT exported by {mod}")
    return issues


def check_localstorage_symmetry(cleaned_js: dict[str, str], index_html: str) -> list[str]:
    all_src = "\n".join(cleaned_js.values()) + "\n" + index_html
    reads: dict[str, list[str]] = {}
    writes: set[str] = set()

    write_pats = [
        re.compile(r"localStorage\.setItem\s*\(\s*['\"](dajavata_[a-zA-Z0-9_-]+)['\"]"),
        re.compile(r"localStorage\.removeItem\s*\(\s*['\"](dajavata_[a-zA-Z0-9_-]+)['\"]"),
        re.compile(r"(?:const|let|var)\s+[A-Z0-9_]+KEY[A-Z0-9_]*\s*=\s*['\"](dajavata_[a-zA-Z0-9_-]+)['\"]"),
        re.compile(r"['\"](dajavata_[a-zA-Z0-9_-]+)['\"]\s*(?:,|\])"),
    ]
    for pat in write_pats:
        for m in pat.finditer(all_src):
            writes.add(m.group(1))

    read_pat = re.compile(r"localStorage\.getItem\s*\(\s*['\"](dajavata_[a-zA-Z0-9_-]+)['\"]\s*\)")
    for fname, cleaned in list(cleaned_js.items()) + [("index.html", index_html)]:
        for m in read_pat.finditer(cleaned):
            k = m.group(1)
            if k in LEGACY_READ_ONLY_KEYS:
                continue
            if k not in writes:
                line_no = cleaned[: m.start()].count("\n") + 1
                reads.setdefault(k, []).append(f"{fname}:L{line_no}")

    return [f"localStorage key '{k}' read at {', '.join(locs[:3])} but NEVER written anywhere" for k, locs in sorted(reads.items())]


def check_static_dom_ids(cleaned_js: dict[str, str], index_html: str) -> list[str]:
    all_src = index_html + "\n" + "\n".join(cleaned_js.values())
    defined_ids: set[str] = set()

    # 1. HTML attributes: id="foo" / id='foo'
    for m in re.finditer(r"""\bid\s*=\s*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"]""", all_src):
        defined_ids.add(m.group(1))
    # 2. Ternary template IDs: id="${cond ? '' : 'foo'}"
    for m in re.finditer(r"""\bid\s*=\s*["']\$\{[^}]*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"][^}]*\}["']""", all_src):
        defined_ids.add(m.group(1))
    # 3. JS DOM property assignments & mount helper args: .id = 'foo', setAttribute('id', 'foo'), mount*(..., 'dj-...')
    for m in re.finditer(r"""\.id\s*=\s*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"]""", all_src):
        defined_ids.add(m.group(1))
    for m in re.finditer(r"""setAttribute\s*\(\s*['"]id['"]\s*,\s*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"]""", all_src):
        defined_ids.add(m.group(1))
    for m in re.finditer(r"""mount[A-Za-z0-9_]*\s*\([^)]*,\s*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"]""", all_src):
        defined_ids.add(m.group(1))
    # 4. Object/table configs declaring id: 'foo'
    for m in re.finditer(r"""\bid\s*:\s*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"]""", all_src):
        defined_ids.add(m.group(1))
    # 5. Template dynamic prefixes: id="foo-${...}"
    dyn_prefixes: set[str] = set()
    for m in re.finditer(r"""\bid\s*=\s*['"`]([A-Za-z][A-Za-z0-9_:-]*-)\$\{""", all_src):
        dyn_prefixes.add(m.group(1))
    for m in re.finditer(r"""\.id\s*=\s*`([A-Za-z][A-Za-z0-9_:-]*-)\$\{""", all_src):
        dyn_prefixes.add(m.group(1))
    for m in re.finditer(r"""\.id\s*=\s*['"]([A-Za-z][A-Za-z0-9_:-]*-)['"]\s*\+""", all_src):
        dyn_prefixes.add(m.group(1))

    get_id_pat = re.compile(r"""document\.getElementById\s*\(\s*['"]([A-Za-z][A-Za-z0-9_:-]{1,80})['"]\s*\)""")
    seen_missing: dict[str, list[str]] = {}
    for fname, cleaned in cleaned_js.items():
        for m in get_id_pat.finditer(cleaned):
            tid = m.group(1)
            if tid in defined_ids or tid in EXTERNAL_OR_OPTIONAL_IDS:
                continue
            if any(tid.startswith(pref) for pref in dyn_prefixes):
                continue
            # Ignore intentional `||` fallback chains if a valid sibling exists in the same expression
            ctx_before = cleaned[max(0, m.start() - 120): m.start()]
            ctx_after = cleaned[m.end(): min(len(cleaned), m.end() + 120)]
            if "||" in ctx_before.split("\n")[-1] or ctx_after.lstrip().startswith("||"):
                continue
            line_no = cleaned[: m.start()].count("\n") + 1
            seen_missing.setdefault(tid, []).append(f"{fname}:L{line_no}")

    return [f"DOM id '#{tid}' queried via standalone getElementById at {', '.join(locs[:3])} but never defined" for tid, locs in sorted(seen_missing.items())]


def check_dead_cssom_rules(css_texts: dict[str, str], cleaned_js: dict[str, str]) -> list[str]:
    """
    Detect CSS `[style*="#..."]` rules targeting element IDs whose `style.color` / `style.background`
    is assigned via JS CSSOM (browsers serialize JS style assignments to rgb(...), making hex matchers 100% dead).
    """
    all_js = "\n".join(cleaned_js.values())
    # IDs known to have colors mutated via JS CSSOM (e.g. el.style.color = '#...')
    js_styled_ids = {"sb-verdict-badge", "sb-price-hero", "sb-flow-summary-badge"}
    # Also dynamically detect `<var> = document.getElementById('foo')` followed shortly by `<var>.style.`
    for m in re.finditer(r"(\w+)\s*=\s*document\.getElementById\s*\(\s*['\"]([A-Za-z][A-Za-z0-9_-]+)['\"]\s*\)", all_js):
        var_name, el_id = m.group(1), m.group(2)
        window_slice = all_js[m.end(): m.end() + 450]
        if re.search(rf"\b{re.escape(var_name)}\.style\.(?:color|background|borderColor)\s*=", window_slice):
            js_styled_ids.add(el_id)

    issues: list[str] = []
    pat = re.compile(r"#([A-Za-z][A-Za-z0-9_-]+)\s*\[style\*=['\"]?#[0-9a-fA-F]{3,8}")
    for fname, raw in css_texts.items():
        for m in pat.finditer(raw):
            el_id = m.group(1)
            if el_id in js_styled_ids:
                line_no = raw[: m.start()].count("\n") + 1
                issues.append(f"{fname}:L{line_no} dead CSSOM hex matcher on JS-styled '#{el_id}' ({m.group(0)})")
    return issues


def check_domain_antipatterns(cleaned_js: dict[str, str], css_texts: dict[str, str], py_texts: dict[str, str]) -> list[str]:
    issues: list[str] = []
    for group in (cleaned_js, css_texts, py_texts):
        for fname, raw in group.items():
            if "truncated for diff preview" in raw:
                issues.append(f"{fname}: contains corrupted 'truncated for diff preview' string!")
    # Prevent F04 regression: st.timeframe used WITHOUT st.activeTimeframe
    dock_src = cleaned_js.get("tv_right_dock_v190.js", "")
    for m in re.finditer(r"\bst\.timeframe\b", dock_src):
        line_start = dock_src.rfind("\n", 0, m.start()) + 1
        line_end = dock_src.find("\n", m.end())
        line_txt = dock_src[line_start: (len(dock_src) if line_end == -1 else line_end)]
        if "st.activeTimeframe" not in line_txt:
            line_no = dock_src[: m.start()].count("\n") + 1
            issues.append(f"tv_right_dock_v190.js:L{line_no} uses 'st.timeframe' without 'st.activeTimeframe'")
    main_py = py_texts.get("main.py", "")
    if "def _to_yahoo_symbol(" not in main_py:
        issues.append("dajavata_backend/main.py: missing _to_yahoo_symbol() helper (F10)")
    if "def _resolve_yahoo_bar_tz(" not in main_py:
        issues.append("dajavata_backend/main.py: missing _resolve_yahoo_bar_tz() helper (F01)")
    # [v240 UP-10] SEO & Rollover Integrity Guards:
    # 1. update_market_indices.py must NOT copy krx_bizdate before build_daily_briefing() (D01 2027 freeze guard)
    umi_py = py_texts.get("update_market_indices.py", "")
    if 'for _mk in ("macro_next_events", "macro_snapshot", "krx_bizdate"):' in umi_py:
        issues.append("dajavata_backend/update_market_indices.py: pre-filling krx_bizdate before build_daily_briefing() freezes rollover (D01)")
    # 2. posting_bot/static_page_gen.py build_llms_txt() must only reference existing /guide/*.html files (D12)
    spg_path = ROOT / "posting_bot" / "static_page_gen.py"
    if spg_path.is_file():
        spg_txt = spg_path.read_text(encoding="utf-8", errors="ignore")
        for m in re.finditer(r"\{base\}/guide/([a-z0-9-]+)", spg_txt):
            slug = m.group(1)
            if not (DIST / "guide" / f"{slug}.html").is_file():
                issues.append(f"posting_bot/static_page_gen.py: dead /guide/{slug} link in build_llms_txt() (D12)")
    # 3. Local sitemap.xml must contain 0 dead local HTML URLs (D14)
    sm_path = DIST / "sitemap.xml"
    if sm_path.is_file():
        sm_txt = sm_path.read_text(encoding="utf-8", errors="ignore")
        for m in re.finditer(r"<loc>https://dajavata\.com/([^<]+)</loc>", sm_txt):
            rel = m.group(1).strip("/")
            if rel and not ((DIST / f"{rel}.html").is_file() or (DIST / rel / "index.html").is_file() or (DIST / rel).is_file()):
                issues.append(f"dajavata/dist/sitemap.xml: dead local URL /{rel} (D14)")
    return issues


def main() -> int:
    t0 = time.perf_counter()
    js_texts = {p.name: p.read_text(encoding="utf-8", errors="ignore") for p in sorted(DIST.glob("*.js"))}
    cleaned_js = {k: strip_js_comments(v) for k, v in js_texts.items()}
    css_texts = {p.name: p.read_text(encoding="utf-8", errors="ignore") for p in sorted(DIST.glob("*.css"))}
    py_texts = {p.name: p.read_text(encoding="utf-8", errors="ignore") for p in sorted(BACKEND.glob("*.py"))}
    index_html = (DIST / "index.html").read_text(encoding="utf-8", errors="ignore")

    print("=== DAJAVATA Dual-Guard #1: Cross-Module Contract, Key, DOM ID & CSSOM AST Guard ===")
    exports = collect_module_exports(cleaned_js, index_html)
    exported_total = sum(len(v) for v in exports.values())
    print(f"Indexed {len(js_texts)} JS, {len(css_texts)} CSS, {len(py_texts)} PY files ({exported_total} exported symbols across {len(TRACKED_MODULES)} namespaces)")

    checks = [
        ("C1 Cross-module window.<Mod>.<method>() contract", check_cross_module_calls(cleaned_js, index_html, exports)),
        ("C2 localStorage dajavata_* read/write symmetry", check_localstorage_symmetry(cleaned_js, index_html)),
        ("C3 Standalone static document.getElementById('#id') existence", check_static_dom_ids(cleaned_js, index_html)),
        ("C4 Zero dead CSSOM [style*='#...'] on JS-styled elements", check_dead_cssom_rules(css_texts, cleaned_js)),
        ("C5 Domain anti-patterns & file integrity", check_domain_antipatterns(cleaned_js, css_texts, py_texts)),
    ]

    failed = 0
    for title, issues in checks:
        if not issues:
            print(f"[PASS] {title}")
        else:
            failed += 1
            print(f"[FAIL] {title} ({len(issues)} issue(s)):")
            for item in issues[:25]:
                print(f"   - {item}")
            if len(issues) > 25:
                print(f"   ... and {len(issues) - 25} more")

    dt = time.perf_counter() - t0
    print(f"\n=== Contract Guard Summary: {len(checks) - failed}/{len(checks)} PASS ({dt:.2f}s) ===")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
