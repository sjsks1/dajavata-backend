"""
DAJAVATA Package 1 (R-02): 5-Resolution Layout & Visual Regression Gate
Verifies 2560x1440 (QHD), 1920x1080 (FHD), 1440x900, 390x844 (Mobile Dark), 360x800 (Mobile Light).
Prevents header wrapping, button shifts, signature color overrides, collapsed charts, and overflow.
Optionally saves baseline PNG screenshots in tests/visual_baselines/ for Package 2 Before/After diffing.
"""
import argparse, http.server, socketserver, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
BASELINES = ROOT / "tests" / "visual_baselines"

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DIST), **kw)
    def log_message(self, *a):
        pass

def start_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="", help="Target URL (uses local dist server if omitted)")
    ap.add_argument("--save-baselines", action="store_true", help="Save reference screenshots for visual comparison")
    args = ap.parse_args()

    httpd = None
    base = args.base_url.rstrip("/")
    is_local = (not base) or ("127.0.0.1" in base) or ("localhost" in base)
    if not base:
        httpd, port = start_server()
        base = f"http://127.0.0.1:{port}"
    if args.save_baselines:
        BASELINES.mkdir(parents=True, exist_ok=True)

    profiles = [
        ("qhd-2560-dark",   {"width": 2560, "height": 1440}, False, False, ["/", "/?view=scanner", "/?view=quant", "/?view=trader"]),
        ("fhd-1920-dark",   {"width": 1920, "height": 1080}, False, False, ["/", "/?view=scanner", "/?view=market-note", "/?view=news-wire"]),
        ("hd-1440-light",   {"width": 1440, "height": 900},  False, True,  ["/", "/?view=scanner", "/?view=quant", "/?view=market-note", "/?view=news-wire", "/?view=trader"]),
        ("mob-390-dark",    {"width": 390,  "height": 844},  True,  False, ["/", "/?view=scanner", "/?view=quant", "/?view=trader"]),
        ("mob-360-light",   {"width": 360,  "height": 800},  True,  True,  ["/", "/?view=scanner", "/?view=market-note", "/?view=news-wire", "/?view=trader"]),
    ]

    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            for pname, vp, mob, light, views in profiles:
                ctx = browser.new_context(viewport=vp, is_mobile=mob, has_touch=mob, locale="ko-KR", timezone_id="Asia/Seoul")
                page = ctx.new_page()
                pe, ce, csp = [], [], []
                page.on("pageerror", lambda e: pe.append(str(e)))
                page.on("console", lambda m: ce.append(m.text) if (m.type == "error" and not (is_local and "ERR_CONNECTION_REFUSED" in m.text)) else None)
                page.expose_function("__layoutReportCsp", lambda msg: csp.append(str(msg)))
                page.add_init_script("window.__csp=[];document.addEventListener('securitypolicyviolation',e=>{const m=location.pathname+location.search+'|'+e.violatedDirective+':'+e.blockedURI;window.__csp.push(m);if(typeof window.__layoutReportCsp==='function')window.__layoutReportCsp(m);});")

                for vpath in views:
                    page.goto(base + vpath, wait_until="domcontentloaded", timeout=35000)
                    page.wait_for_timeout(2000 if vpath in ("/", "/?view=scanner", "/?view=trader") else 1400)
                    if light:
                        page.evaluate("() => document.body.classList.add('light-theme')")
                        page.wait_for_timeout(260)

                    # 1. Universal 0px horizontal overflow check
                    ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth })")
                    if ov["sw"] > ov["vw"] + 1:
                        errors.append(f"[{pname} {vpath}] Horizontal overflow: {ov}")

                    # 2. QHD 2560x1440 Chart Scanner ironclad single-line header + signature emerald 6개월 check
                    if pname == "qhd-2560-dark" and vpath == "/?view=scanner":
                        m = page.evaluate("""() => {
                            const t = document.querySelector('.cs-title-wrap')?.getBoundingClientRect();
                            const c = document.querySelector('.cs-controls-right')?.getBoundingClientRect();
                            const r6 = document.querySelector('button[data-bars="135"]');
                            const cw = document.querySelector('.cs-chart-wrapper')?.getBoundingClientRect();
                            return {
                                wrapped: !!(t && c && c.top > t.top + 10),
                                rangeBg: r6 ? getComputedStyle(r6).backgroundColor : '',
                                chartH: cw ? Math.round(cw.height) : 0
                            };
                        }""")
                        if m["wrapped"]:
                            errors.append(f"[{pname} {vpath}] Chart Scanner top header WRAPPED onto 2 lines!")
                        if m["rangeBg"] != "rgb(16, 185, 129)":
                            errors.append(f"[{pname} {vpath}] 6개월 signature green lost: {m['rangeBg']}")
                        if m["chartH"] < 250:
                            errors.append(f"[{pname} {vpath}] Chart wrapper collapsed: {m['chartH']}px")
                        # [v161] Also verify QHD top header NEVER wraps even when Compare Overlay is active
                        cmp_wrapped = page.evaluate("""() => {
                            const sel = document.getElementById('cs-compare-select');
                            const badge = document.getElementById('cs-compare-alpha-badge');
                            if (sel) sel.value = 'KOSPI';
                            if (badge) { badge.style.display = 'inline-flex'; badge.textContent = 'RS Alpha +760.9%p · 상관 0.56'; }
                            const t = document.querySelector('.cs-title-wrap')?.getBoundingClientRect();
                            const c = document.querySelector('.cs-controls-right')?.getBoundingClientRect();
                            const wrapped = !!(t && c && c.top > t.top + 10);
                            if (sel) sel.value = '';
                            if (badge) { badge.style.display = 'none'; badge.textContent = ''; }
                            return wrapped;
                        }""")
                        if cmp_wrapped:
                            errors.append(f"[{pname} {vpath}] Chart Scanner top header WRAPPED when Compare Overlay active!")

                    # 3. Light theme footer & emerald active range check
                    if pname == "hd-1440-light" and vpath == "/":
                        fbg = page.evaluate("() => getComputedStyle(document.querySelector('.dajavata-global-footer')).backgroundColor")
                        if fbg != "rgb(241, 245, 249)":
                            errors.append(f"[{pname} {vpath}] Light footer bg mismatch: {fbg}")
                    if pname == "hd-1440-light" and vpath == "/?view=scanner":
                        r6_bg = page.evaluate("() => getComputedStyle(document.querySelector('button[data-bars=\"135\"]')).backgroundColor")
                        if r6_bg != "rgb(4, 120, 87)":
                            errors.append(f"[{pname} {vpath}] Light 6개월 green mismatch: {r6_bg}")

                    if args.save_baselines and vpath in ("/", "/?view=scanner", "/?view=trader"):
                        slug = "home" if vpath == "/" else vpath.split("=")[-1]
                        page.screenshot(path=str(BASELINES / f"{pname}_{slug}.png"))

                if pe:
                    errors.append(f"[{pname}] pageerror: {pe[:3]}")
                if ce:
                    errors.append(f"[{pname}] console.error: {ce[:3]}")
                if csp:
                    errors.append(f"[{pname}] CSP violations: {csp[:3]}")
                print(f"[{'PASS' if not [e for e in errors if e.startswith('[' + pname)] else 'FAIL'}] {pname:15s} ({len(views)} views)")
                ctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    if errors:
        print("\nLAYOUT REGRESSION ERRORS:")
        for e in errors:
            print("  -", e)
        sys.exit(1)
    print("\nLAYOUT_REGRESSION_5RES_ALL_PASS")

if __name__ == "__main__":
    main()
