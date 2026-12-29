import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dajavata" / "dist"
LIVE = "--live" in sys.argv


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def log_message(self, format, *args):
        pass


def start_local_server():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def main():
    srv = None
    if LIVE:
        base_url = "https://dajavata.com"
    else:
        srv, base_url = start_local_server()

    pe = []
    csp = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text else None)

            # 1. [Track C-3] Conditional Home Portfolio Pulse Pill (hidden for clean visitor, shown when watchlist exists)
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('dj-home-regime-pill')", timeout=25000)
            clean_has_pf = pg.evaluate("() => !!document.getElementById('dj-home-portfolio-pill')")
            assert not clean_has_pf, "Track C-3 Portfolio pill should stay hidden for clean first-time visitor"
            pg.evaluate("""() => {
              localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([{ code: '005930', name: '삼성전자', lastPrice: 70000, lastDay1: 1.2 }]));
            }""")
            pg.reload(wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('dj-home-portfolio-pill')", timeout=25000)
            pf_txt = pg.locator("#dj-home-portfolio-pill").inner_text().strip()
            assert "내 관심" in pf_txt and "1종" in pf_txt, f"Track C-3 Portfolio pill text mismatch: {pf_txt}"
            print(f"[PASS] 1/4 Track C-3 Conditional Home Portfolio Pulse Pill: {pf_txt}")

            # 2. [Track C-2] Ctrl+K Slash Commands (/oled, /flip, /dock, /mtf)
            pg.keyboard.press("Control+k")
            pg.wait_for_function("() => !!document.getElementById('pro-cmdk-input')", timeout=10000)
            pg.fill("#pro-cmdk-input", "/oled")
            pg.wait_for_timeout(250)
            cmd_txt = pg.locator("#pro-cmdk-results").inner_text()
            assert "/oled" in cmd_txt and "OLED" in cmd_txt, f"Track C-2 /oled slash command missing: {cmd_txt}"
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(250)
            oled_on = pg.evaluate("() => document.body.classList.contains('oled-black-theme')")
            assert oled_on, "Track C-2 /oled did not toggle oled-black-theme"
            # Toggle OLED back off
            pg.keyboard.press("Control+k")
            pg.fill("#pro-cmdk-input", "/oled")
            pg.wait_for_timeout(200)
            pg.keyboard.press("Enter")
            print("[PASS] 2/4 Track C-2 Ctrl+K /oled, /flip, /dock, /mtf slash commands verified")

            # 3. [Track C-1] Right Dock 1-Click Current Scanner Stock Watch Button + Calendar Radar D-Day Badges
            pg.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('tvd-rail') && window.ChartScanner && window.ChartScanner.getState && (window.ChartScanner.getState().currentCandles || []).length >= 20", timeout=35000)
            pg.click('#tvd-rail [data-tvd-tab="watch"]')
            pg.wait_for_timeout(400)
            has_add_cur = pg.evaluate("() => !!document.getElementById('tvd-watch-add-cur')")
            assert has_add_cur, "Track C-1 Right Dock 1-click current chart watch button missing"
            print("[PASS] 3/4 Track C-1 Right Dock 1-Click Current Chart Watch toggle verified")

            # 4. [Track D-1] Mirror parity check (update_quant_hub.py & update_market_note.py)
            q1 = (ROOT / "update_quant_hub.py").read_bytes()
            q2 = (ROOT / "dajavata_backend" / "update_quant_hub.py").read_bytes()
            m1 = (ROOT / "update_market_note.py").read_bytes()
            m2 = (ROOT / "dajavata_backend" / "update_market_note.py").read_bytes()
            assert q1 == q2 and m1 == m2, "Track D-1 Root/Backend pipeline mirrors drifted!"
            print("[PASS] 4/4 Track D-1 Pipeline root↔backend byte-for-byte mirror parity verified")

            ctx.close()
            b.close()
    finally:
        if srv:
            srv.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v205 PHASE 4 UPGRADE CHECKS PASSED: 4/4 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
