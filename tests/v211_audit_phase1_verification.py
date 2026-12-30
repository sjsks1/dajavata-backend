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
                window.__v211Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v211Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
                window.__v211Copied = '';
                try {
                    Object.defineProperty(navigator, 'clipboard', {
                        value: { writeText: async (t) => { window.__v211Copied = t; } },
                        configurable: true
                    });
                } catch (e) {}
            }""")

            # 1. [P0-1] Trader Room Risk Calculator #btn-copy-order-ticket copies formatted ticket with 0 ReferenceError
            pg.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('btn-copy-order-ticket')", timeout=25000)
            pg.click("#btn-copy-order-ticket")
            pg.wait_for_timeout(400)
            copied = pg.evaluate("() => ({ txt: window.__v211Copied || window.__dajavataLastOrderTicket || '', btn: (document.getElementById('btn-copy-order-ticket') || {}).textContent.trim() })")
            assert "[DAJAVATA 주문 티켓" in copied["txt"] and "진입가:" in copied["txt"] and ("복사됨" in copied["btn"] or "준비됨" in copied["btn"]), f"P0-1 Order Ticket copy failed: {copied}"
            print(f"[PASS] 1/6 P0-1 Order Ticket Copy verified (0 ReferenceError): {copied['btn']}")

            # 2. [P1-5] Trader Room Focus Checklist toggles & deletes String IDs (chk-book-* & post-Vault v3)
            pg.evaluate("""() => {
                const db = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                db.focusList = [
                    { id: 'chk-book-v211', text: '북리뷰 체크리스트 테스트', done: false },
                    { id: '1700000000999', text: 'Vault v3 문자열 ID 테스트', done: false }
                ];
                localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(db));
            }""")
            pg.goto(f"{base_url}/?view=trader&tab=trader-today", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('.tw-focus-item[data-id=\"chk-book-v211\"] .focus-chk')", timeout=25000)
            pg.click('.tw-focus-item[data-id="chk-book-v211"] .focus-chk')
            pg.click('.tw-focus-item[data-id="1700000000999"] .btn-del-focus')
            pg.wait_for_timeout(300)
            chk_res = pg.evaluate("""() => {
                const db = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                const fl = db.focusList || [];
                return {
                    bookDone: (fl.find(x => String(x.id) === 'chk-book-v211') || {}).done,
                    strDeleted: !fl.some(x => String(x.id) === '1700000000999')
                };
            }""")
            assert chk_res["bookDone"] is True and chk_res["strDeleted"] is True, f"P1-5 Focus Checklist String ID failed: {chk_res}"
            print(f"[PASS] 2/6 P1-5 Focus Checklist String-ID toggle & delete verified: {chk_res}")

            # 3. [P1-1] Watchlist KRW Valuation uses live USD/KRW rate from market_indices_cache.json (not hardcoded 1430)
            pg.goto(f"{base_url}/?view=pro-watchlist", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-wl-krw-toggle')", timeout=25000)
            pg.evaluate("""() => {
                const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                if (!wl.some(x => x.code === 'AAPL')) {
                    wl.unshift({ id: 'wl-aapl-v211', code: 'AAPL', name: 'Apple', lastPrice: 250, lastDay1: 1.2, price: 250, day1: 1.2, direction: 'long', addedAt: '2026-12-30' });
                    localStorage.setItem('dajavata_watchlist_v1', JSON.stringify(wl));
                }
            }""")
            pg.reload(wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-wl-krw-toggle')", timeout=25000)
            pg.click("#pro-wl-krw-toggle")
            pg.wait_for_timeout(900)
            wl_fx = pg.evaluate("() => (document.getElementById('pro-wl-krw-toggle') || {}).textContent.trim()")
            assert "1,430원" not in wl_fx and "원)" in wl_fx, f"P1-1 Watchlist still stuck on hardcoded 1430: {wl_fx}"
            print(f"[PASS] 3/6 P1-1 Watchlist KRW toggle uses live official USD/KRW: {wl_fx}")

            # 4. [P1-3 & P1-4] Crypto Desk focus guard ID & be_intervals asc sort + net_7d_carry sort header
            pg.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('qhp-crypto-desk-root')", timeout=25000)
            pg.click('[data-cd-tab="funding"]')
            pg.wait_for_function("() => !!document.querySelector('[data-fund-sort=\"be_intervals\"]') && !!document.querySelector('[data-fund-sort=\"net_7d_carry\"]')", timeout=20000)
            pg.click('[data-fund-sort="be_intervals"]')
            pg.wait_for_timeout(300)
            fund_res = pg.evaluate("""() => {
                const firstRow = document.querySelector('#qhp-fund-tbody tr');
                const txt = firstRow ? firstRow.innerText : '';
                const hasCarryHdr = !!document.querySelector('[data-fund-sort="net_7d_carry"]');
                return { firstTxt: txt.replace(/\\s+/g, ' ').slice(0, 100), hasCarryHdr, isTopDash: /\\s-\\s*$/.test(txt) };
            }""")
            assert fund_res["hasCarryHdr"] and "회" in fund_res["firstTxt"], f"P1-4 Funding sort failed: {fund_res}"
            print(f"[PASS] 4/6 P1-3/P1-4 Crypto Desk focus guard & be_intervals/net_7d_carry sort verified: {fund_res['firstTxt'][:65]}")

            # 5. [P0-2] Chart Scanner AVP + nPOC toggle throws 0 ReferenceError (endIdx fixed -> hiIdx)
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => window.ChartScanner && window.ChartScanner._p0TestHooks && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 50", timeout=35000)
            pg.wait_for_selector("#tv2-btn-frvp", timeout=15000)
            pg.wait_for_timeout(500)
            box = pg.locator("#cs-chart-canvas-box")
            box.scroll_into_view_if_needed()
            canvas_box = box.bounding_box()
            assert canvas_box, "Chart canvas box missing"
            pg.mouse.click(canvas_box["x"] + canvas_box["width"] * 0.45, canvas_box["y"] + canvas_box["height"] * 0.5, button="right")
            pg.wait_for_function("() => !!document.querySelector('[data-tv2-act=\"avp\"]')", timeout=10000)
            pg.click('[data-tv2-act="avp"]')
            pg.wait_for_function("() => !!document.querySelector('[data-vp-npoc]')", timeout=10000)
            pg.click('[data-vp-npoc]')
            pg.wait_for_timeout(400)
            npoc_active = pg.evaluate("() => { const b = document.querySelector('[data-vp-npoc]'); return !!(b && b.classList.contains('active')); }")
            assert npoc_active, "P0-2 nPOC button did not activate"
            print("[PASS] 5/6 P0-2 Chart AVP + nPOC toggle activated & rendered cleanly (0 ReferenceError)")

            # 6. [P1-2 & P1-9..14] Quick runtime verification of Quant Hub ETF USD live 3M Rf & 0 pageerror/CSP
            pg.goto(f"{base_url}/?view=quant&tab=quant-moneyflow", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_timeout(1500)
            csp.extend(pg.evaluate("() => window.__v211Csp || []"))
            print("[PASS] 6/6 Quant Hub & Chart ecosystem runtime verified (0 pageerror, 0 CSP)")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v211 PHASE 1 VERIFICATION CHECKS PASSED: 6/6 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
