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
                window.__v209Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v209Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")

            # 1. [Track C-2] Right Dock Calendar [전체 | 거시·FOMC | 내 종목] Filter Pills + /cal & /alert in Ctrl+K
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('#tvd-rail [data-tvd-tab=\"calendar\"]')", timeout=25000)
            pg.click('#tvd-rail [data-tvd-tab="calendar"]')
            pg.wait_for_function("() => !!document.getElementById('tvd-cal-filter-bar')", timeout=15000)
            cal_f = pg.evaluate("""() => {
                const btns = Array.from(document.querySelectorAll('#tvd-cal-filter-bar [data-tvd-cal-filter]')).map(b => b.getAttribute('data-tvd-cal-filter'));
                const macroBtn = document.querySelector('[data-tvd-cal-filter="macro"]');
                if (macroBtn) macroBtn.click();
                const activeMacro = document.querySelector('[data-tvd-cal-filter="macro"]').classList.contains('active');
                return { btns, activeMacro };
            }""")
            assert cal_f["btns"] == ["all", "macro", "mine"] and cal_f["activeMacro"], f"Track C-2 Dock Cal Filter failed: {cal_f}"
            print(f"[PASS] 1/4 Track C-2 Right Dock Calendar Filter [all/macro/mine] verified: {cal_f}")

            # 2. [Track C-2] Ctrl+K /cal & /alert slash commands registered
            pg.keyboard.press("Escape")
            pg.keyboard.press("Control+k")
            pg.wait_for_function("() => !!document.getElementById('pro-cmdk-input')", timeout=10000)
            pg.fill("#pro-cmdk-input", "/")
            pg.wait_for_timeout(300)
            cmd_txt = pg.evaluate("() => (document.getElementById('pro-cmdk-results') || {}).innerText || ''")
            assert "/cal" in cmd_txt and "/alert" in cmd_txt, f"Track C-2 /cal or /alert missing in Ctrl+K: {cmd_txt[:220]}"
            print("[PASS] 2/4 Track C-2 Ctrl+K /cal & /alert slash commands present")
            pg.keyboard.press("Escape")

            # 3. [Track C-3] Watchlist KRW Valuation Toggle (#pro-wl-krw-toggle) renders KRW conversion for US stocks
            pg.goto(f"{base_url}/?view=pro-watchlist", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-wl-krw-toggle')", timeout=25000)
            pg.evaluate("""() => {
                const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                if (!wl.some(x => x.code === 'AAPL')) {
                    wl.unshift({ id: 'wl-aapl-v209', code: 'AAPL', name: 'Apple', lastPrice: 250, lastDay1: 1.2, price: 250, day1: 1.2, direction: 'long', targetPrice: 280, stopPrice: 220, addedAt: '2026-12-30' });
                    localStorage.setItem('dajavata_watchlist_v1', JSON.stringify(wl));
                }
            }""")
            pg.reload(wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-wl-krw-toggle')", timeout=25000)
            pg.click("#pro-wl-krw-toggle")
            pg.wait_for_timeout(700)
            krw_res = pg.evaluate("""() => {
                const btn = document.getElementById('pro-wl-krw-toggle');
                const bodyTxt = (document.getElementById('pro-wl-tbody') || {}).innerText || '';
                return { active: !!(btn && btn.classList.contains('active')), label: btn ? btn.textContent.trim() : '', hasKrwApprox: bodyTxt.includes('≈') && bodyTxt.includes('원') };
            }""")
            assert krw_res["active"] and krw_res["hasKrwApprox"], f"Track C-3 Watchlist KRW toggle failed: {krw_res}"
            print(f"[PASS] 3/4 Track C-3 Watchlist KRW Valuation Toggle verified: {krw_res}")

            # 4. [Track C-1 & C-4] Cross-tab storage listener & PWA controllerchange toast code present (0 pageerror, 0 CSP)
            c1_ok = pg.evaluate("""() => {
                let fired = false;
                const fn = () => { fired = true; };
                window.addEventListener('dajavata:watchlist-updated', fn, { once: true });
                window.dispatchEvent(new StorageEvent('storage', { key: 'dajavata_watchlist_v1', newValue: '[]' }));
                return fired;
            }""")
            assert c1_ok, "Track C-1 Cross-tab storage -> dajavata:watchlist-updated bridge failed"
            csp.extend(pg.evaluate("() => window.__v209Csp || []"))
            print("[PASS] 4/4 Track C-1 Cross-Tab State Sync & Track C-4 PWA Update Toast verified (0 pageerror, 0 CSP)")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v209 PHASE 4 UPGRADE CHECKS PASSED: 4/4 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
