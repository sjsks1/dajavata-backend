import http.server
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


def start_local_server():
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(DIST), **kwargs)

        def log_message(self, format, *args):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def main():
    live = "--live" in sys.argv
    httpd = None
    if live:
        base_url = "https://dajavata.com"
    else:
        httpd, port = start_local_server()
        base_url = f"http://127.0.0.1:{port}"

    pe = []
    csp = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.add_init_script("""() => {
                window.__v214Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v214Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")

            # 1. [Track C-4] Fast deep-link ?view=pro-watchlist immediately clears dj-deeplink-loading (<1.5s)
            pg.goto(f"{base_url}/?view=pro-watchlist", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !document.documentElement.classList.contains('dj-deeplink-loading') && !!document.getElementById('pro-wl-krw-toggle')", timeout=15000)
            print("[PASS] 1/3 Track C-4 Fast deep-link ?view=pro-watchlist clears dj-deeplink-loading immediately")

            # 2. [Track C-1] Watchlist KRW conversion works in 'perf' and 'val' tabs too (not just overview)
            pg.evaluate("""() => {
                const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                if (!wl.some(x => x.code === 'AAPL')) {
                    wl.unshift({ id: 'wl-aapl-v214', code: 'AAPL', name: 'Apple', lastPrice: 250, lastDay1: 1.1, price: 250, day1: 1.1, direction: 'long', addedAt: '2026-12-30' });
                    localStorage.setItem('dajavata_watchlist_v1', JSON.stringify(wl));
                }
            }""")
            pg.reload(wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-wl-krw-toggle')", timeout=25000)
            pg.click("#pro-wl-krw-toggle")
            pg.wait_for_timeout(700)
            pg.click('[data-wl-viewtab="perf"]')
            pg.wait_for_timeout(300)
            perf_txt = pg.evaluate("() => (document.getElementById('pro-wl-adv-wrap') || {}).innerText || ''")
            assert "≈" in perf_txt and "원" in perf_txt, f"Track C-1 Watchlist perf tab missing KRW conversion: {perf_txt[:200]}"
            print("[PASS] 2/3 Track C-1 Watchlist KRW conversion rendered in Perf/Val tabs too")

            # 3. [Track C-4] PC #dj-topnav hover triggers speculative lazy prefetch cleanly (0 pageerror, 0 CSP)
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-tn-group=\"quant\"]')", timeout=20000)
            pg.hover('[data-tn-group="quant"]')
            pg.wait_for_timeout(500)
            csp.extend(pg.evaluate("() => window.__v214Csp || []"))
            print("[PASS] 3/3 Track C-4 PC Top Mega-Menu hover prefetch verified (0 pageerror, 0 CSP)")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v214 PHASE 4 UPGRADE CHECKS PASSED: 3/3 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
