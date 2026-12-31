"""
DAJAVATA Phase 1 Read-Only Quality & Security Gate
Runs: oxlint (JS), ruff (Python), gitleaks (Secrets), lychee (Local Links),
      osv-scanner (Supply-Chain CVEs), stylelint (CSS), and optional axe-core (Playwright WCAG).
Zero modification to any production file.
"""
import argparse, json, os, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIN_DIR = ROOT / "tools" / "bin"
NODE_BIN = ROOT / "tools" / "node_tools" / "node_modules" / ".bin"
RUFF_EXE = shutil.which("ruff") or r"C:\Users\SEC\anaconda3\Scripts\ruff.exe"

def run_step(name, cmd, cwd=None, allow_fail=False):
    r = subprocess.run(cmd, cwd=str(cwd or ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    ok = (r.returncode == 0)
    status = "PASS" if ok else ("WARN" if allow_fail else "FAIL")
    print(f"[{status}] {name} (rc={r.returncode})")
    combined = ((r.stdout or "") + "\n" + (r.stderr or "")).strip()
    if not ok or os.environ.get("QG_VERBOSE"):
        for line in combined.splitlines()[:25]:
            print("  ", line)
    else:
        tail = [l for l in combined.splitlines() if l.strip()][-3:]
        for line in tail:
            print("  ", line)
    return ok or allow_fail

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--with-axe", action="store_true", help="Also run Playwright axe-core contrast check against local server")
    ap.add_argument("--strict-osv", action="store_true", help="Fail if osv-scanner finds CVEs")
    ap.add_argument("--strict-css", action="store_true", help="Fail on stylelint errors")
    args = ap.parse_args()

    all_ok = True

    # 1. oxlint — Zero-config JS error scanner (0 errors allowed; vendor/ excluded)
    oxlint = NODE_BIN / "oxlint.cmd"
    if oxlint.exists():
        js_files = [str(p) for p in sorted((ROOT / "dajavata" / "dist").glob("*.js"))]
        all_ok &= run_step("oxlint (Vanilla JS 0 errors)", [str(oxlint), "--quiet", *js_files])
        # [v232 UP-1] Global no-undef firewall: catches silent ReferenceErrors hidden inside try/catch blocks
        undef_r = subprocess.run(
            [str(oxlint), "-A", "all", "-D", "no-undef", *js_files],
            cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120
        )
        known_globals = {
            "window", "document", "navigator", "location", "history", "localStorage", "sessionStorage",
            "fetch", "Request", "Response", "Headers", "URL", "URLSearchParams", "AbortController",
            "setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame",
            "console", "performance", "Math", "Date", "JSON", "Intl", "Promise", "Set", "Map", "WeakMap", "WeakSet",
            "Float64Array", "Float32Array", "Int32Array", "Int8Array", "Uint8Array", "Uint32Array", "ArrayBuffer",
            "Blob", "FileReader", "Image", "AudioContext", "webkitAudioContext", "WebSocket", "EventSource",
            "BroadcastChannel", "MutationObserver", "ResizeObserver", "IntersectionObserver", "CustomEvent", "Event",
            "HTMLElement", "Element", "Node", "NodeFilter", "DOMParser", "XMLSerializer", "TextEncoder", "TextDecoder",
            "crypto", "btoa", "atob", "alert", "confirm", "prompt", "getComputedStyle", "matchMedia",
            "self", "caches", "clients", "LightweightCharts", "Chart", "google", "API_BASE",
            "escapeHtml", "showToast", "dajavataIsUsStock", "dajavataFormatAssetPrice", "dajavataRoundAssetPrice",
            "devicePixelRatio", "innerWidth", "innerHeight", "scrollTo", "CSS", "queueMicrotask", "structuredClone",
            "FormData", "Option", "MouseEvent", "KeyboardEvent", "PointerEvent", "TouchEvent", "WheelEvent",
            "Notification", "indexedDB", "IDBKeyRange", "DataView", "Worker", "postMessage", "onerror",
            "requestIdleCallback", "cancelIdleCallback", "ClipboardItem", "OffscreenCanvas", "Path2D",
            "DOMRect", "NodeList", "HTMLCanvasElement", "SVGElement", "SpeechSynthesisUtterance", "speechSynthesis",
            "File", "Clipboard", "Touch", "uPlot", "echarts", "scrollY", "scrollX", "screen",
            "DOMMatrix", "SVGPathElement", "XMLHttpRequest", "FileList", "DataTransfer", "DragEvent"
        }
        import re as _re
        undef_raw = (undef_r.stdout or "") + "\n" + (undef_r.stderr or "")
        if undef_r.returncode not in (0, 1) and "eslint(no-undef):" not in undef_raw:
            print(f"[FAIL] oxlint no-undef firewall execution error (rc={undef_r.returncode})")
            all_ok = False
        undef_bad = []
        for blk in undef_raw.split("eslint(no-undef):")[1:]:
            first_ln = blk.splitlines()[0].strip() if blk.splitlines() else ""
            m_sym = _re.search(r"'([^']+)' is not defined", first_ln)
            sym = m_sym.group(1) if m_sym else ""
            if sym and sym not in known_globals:
                loc = next((l.strip() for l in blk.splitlines()[1:4] if ".js:" in l), "")
                undef_bad.append(f"'{sym}' {loc}")
        if undef_bad:
            print(f"[FAIL] oxlint no-undef firewall ({len(undef_bad)} undefined symbol(s))")
            for ub in undef_bad[:15]:
                print("  ", ub)
            all_ok = False
        else:
            print("[PASS] oxlint no-undef firewall (0 undefined symbols)")
    else:
        print("[FAIL] oxlint not installed (required tool missing)")
        all_ok = False

    # 2. ruff — Python fatal/undefined/syntax error scanner (F821,F822,F823,E9)
    if Path(RUFF_EXE).exists():
        py_targets = [
            str(ROOT / "dajavata_backend"),
            str(ROOT / "posting_bot"),
            str(ROOT / "article_studio"),
            str(ROOT / "update_quant_hub.py"),
            str(ROOT / "update_market_note.py"),
            str(ROOT / "update_news_wire.py"),
        ]
        all_ok &= run_step("ruff (Python undefined/syntax check)", [RUFF_EXE, "check", "--select", "F821,F822,F823,E9", *py_targets])
    else:
        print("[SKIP] ruff not installed")

    # 3. gitleaks — Secret leak guard on public dist/ and backend/
    gitleaks = BIN_DIR / "gitleaks.exe"
    if gitleaks.exists():
        all_ok &= run_step("gitleaks (dajavata/dist)", [str(gitleaks), "dir", str(ROOT / "dajavata" / "dist"), "--no-banner"])
        all_ok &= run_step("gitleaks (dajavata_backend)", [str(gitleaks), "dir", str(ROOT / "dajavata_backend"), "--no-banner"])
    else:
        print("[SKIP] gitleaks not installed")

    # 4. lychee — Offline local link checker with Cloudflare Pretty URL fallback (.html)
    lychee = BIN_DIR / "lychee.exe"
    if lychee.exists():
        dist = ROOT / "dajavata" / "dist"
        html_targets = [str(dist / fn) for fn in ("index.html", "about.html", "privacy.html", "terms.html", "contact.html") if (dist / fn).exists()]
        all_ok &= run_step(
            "lychee (Offline Pretty-URL links)",
            [str(lychee), "--offline", "--root-dir", str(dist), "--fallback-extensions", "html", "--exclude", r"^/api/|^/cdn-cgi/|^mailto:|^javascript:|\?view=", *html_targets],
        )
    else:
        print("[SKIP] lychee not installed")

    # 5. osv-scanner — Supply-chain CVE audit on requirements.txt
    osv = BIN_DIR / "osv-scanner.exe"
    if osv.exists():
        all_ok &= run_step(
            "osv-scanner (requirements.txt CVEs)",
            [str(osv), "scan", f"--lockfile={ROOT / 'dajavata_backend' / 'requirements.txt'}"],
            allow_fail=not args.strict_osv,
        )
    else:
        print("[FAIL] osv-scanner not installed" if args.strict_osv else "[SKIP] osv-scanner not installed")
        if args.strict_osv:
            all_ok = False

    # 6. stylelint — CSS syntax & duplicate-property guard (using local config)
    stylelint = NODE_BIN / "stylelint.cmd"
    cfg = ROOT / "tools" / "stylelint.config.cjs"
    if stylelint.exists() and cfg.exists():
        css_files = [str(p) for p in sorted((ROOT / "dajavata" / "dist").glob("*.css"))]
        all_ok &= run_step(
            "stylelint (CSS syntax & error guard)",
            [str(stylelint), "--config", str(cfg), *css_files],
            allow_fail=not args.strict_css,
        )
    elif args.strict_css:
        print("[FAIL] stylelint or config missing under --strict-css")
        all_ok = False

    print("\n" + ("QUALITY_GATE_ALL_PASS" if all_ok else "QUALITY_GATE_FAILED"))
    sys.exit(0 if all_ok else 1)

if __name__ == "__main__":
    main()
