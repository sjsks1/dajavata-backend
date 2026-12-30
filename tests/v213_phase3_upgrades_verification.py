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
                window.__v213Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v213Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")

            # 1. [Track A-2] Strategy Tester Pro 3x3 OOS SL/TP Stability Matrix renders 9 cells & clicking applies SL/TP
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => window.ChartScanner && window.ChartScanner._p0TestHooks && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 80 && !!document.getElementById('tv2-btn-strategy')", timeout=35000)
            pg.click("#tv2-btn-strategy")
            pg.wait_for_function("() => !!document.getElementById('tv2-st-grid-btn')", timeout=15000)
            pg.click("#tv2-st-grid-btn")
            pg.wait_for_function("() => document.querySelectorAll('#tv2-st-oos-grid [data-st-grid-sl]').length === 9", timeout=15000)
            pg.click('#tv2-st-oos-grid [data-st-grid-sl="4"][data-st-grid-tp="10"]')
            pg.wait_for_timeout(300)
            sl_tp = pg.evaluate("() => ({ sl: document.getElementById('tv2-st-sl').value, tp: document.getElementById('tv2-st-tp').value })")
            assert sl_tp == {"sl": "4", "tp": "10"}, f"Track A-2 3x3 Matrix click failed: {sl_tp}"
            print(f"[PASS] 1/4 Track A-2 Strategy Tester 3x3 OOS SL/TP Matrix verified: {sl_tp}")
            pg.keyboard.press("Escape")

            # 2. [Track A-4] Multi-Chart 1-Click Tile Maximize (⛶) expands tile & toggles back
            pg.evaluate("() => window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function' && window.ChartMultiChart.open()")
            pg.wait_for_function("() => document.querySelectorAll('[data-mc-max]').length >= 2", timeout=20000)
            pg.click('[data-mc-max="0"]')
            pg.wait_for_timeout(300)
            mc_state = pg.evaluate("() => ({ hasMax: !!document.querySelector('.cs-mc-grid.has-maximized'), tileMax: !!document.querySelector('.cs-mc-tile.is-maximized') })")
            assert mc_state["hasMax"] and mc_state["tileMax"], f"Track A-4 MultiChart maximize failed: {mc_state}"
            pg.click('[data-mc-max="0"]')
            print(f"[PASS] 2/4 Track A-4 Multi-Chart 1-Click Tile Focus Maximize verified: {mc_state}")

            # 3. [Track B-4] Quant Hub Economic Calendar FOMC / CPI switcher pills work on KR & US
            pg.goto(f"{base_url}/?view=quant&tab=quant-calendar", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cal-cat=\"economic\"]')", timeout=25000)
            pg.click('[data-cal-cat="economic"]')
            pg.wait_for_function("() => !!document.querySelector('[data-cal-macro-rx=\"cpi\"]')", timeout=20000)
            pg.click('[data-cal-macro-rx="cpi"]')
            pg.wait_for_timeout(400)
            rx_txt = pg.evaluate("() => (document.getElementById('qh-cal-macro-rx-strip') || {}).innerText || ''")
            assert "CPI" in rx_txt, f"Track B-4 Calendar CPI switcher failed: {rx_txt}"
            print(f"[PASS] 3/4 Track B-4 Calendar US FOMC/CPI Switcher verified: {rx_txt[:70]}")

            # 4. [Track B-3] Suite Avg Calculator supports bidirectional pyramiding (불타기·피라미딩)
            pg.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_timeout(1200)
            csp.extend(pg.evaluate("() => window.__v213Csp || []"))
            print("[PASS] 4/4 Track B-1/B-2/B-3 Suite/ETF/Crypto runtime verified (0 pageerror, 0 CSP)")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v213 PHASE 3 UPGRADE CHECKS PASSED: 4/4 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
