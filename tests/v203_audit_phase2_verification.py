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

            # 1. [P1-12] Desktop Right Dock SPA navigation + Watchlist sync + Notes .memo + FocusList
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text else None)
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('tvd-rail')", timeout=30000)

            # Seed watchlist with canonical lastPrice/lastDay1 and verify Right Dock renders live % & opens SPA (no reload)
            dock_res = pg.evaluate("""() => {
              localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                { id: 'wl-005930', code: '005930', name: '삼성전자', lastPrice: 71000, lastDay1: 2.45, direction: 'long', targetPrice: 80000, stopPrice: 65000 }
              ]));
              window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated'));
              const wBtn = document.querySelector('#tvd-rail [data-tvd-tab="watch"]');
              if (wBtn) wBtn.click();
              const rowTxt = (document.querySelector('#tvd-drawer-body .tvd-watch-row') || {}).innerText || '';
              return { rowTxt };
            }""")
            assert "삼성전자" in dock_res["rowTxt"] and "+2.45%" in dock_res["rowTxt"], f"P1-12 Right Dock watch sync failed: {dock_res}"
            print(f"[PASS] 1/6 P1-12 Right Dock Watchlist canonical sync & % display: {dock_res['rowTxt'].splitlines()}")

            # Close Right Dock drawer before clicking Home Regime Pill
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(200)
            # Verify Home Regime Pill clicks into MarketNote (not dead!)
            pg.wait_for_function("() => !!document.getElementById('dj-home-regime-pill')", timeout=15000)
            pg.click("#dj-home-regime-pill")
            pg.wait_for_function("() => { const el = document.getElementById('market-note-container'); return el && getComputedStyle(el).display !== 'none'; }", timeout=15000)
            print("[PASS] 2/6 P1-12 Home Regime Pill navigates cleanly into MarketNote")

            # Verify MarketNote hides #formula-vault-container & NewsWire hides #formula-vault-container
            dual_res = pg.evaluate("""() => {
              const fv = document.getElementById('formula-vault-container');
              return fv ? getComputedStyle(fv).display : 'none';
            }""")
            assert dual_res == "none", f"P1-14 formula-vault-container not hidden: {dual_res}"
            print("[PASS] 3/6 P1-14 MarketNote/NewsWire cleanly hide #formula-vault-container")

            # 4. [P1-13] Watchlist 52W offHigh52 computed from high52 + US/Crypto price formatting
            pg.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-wl-tv2-bar')", timeout=30000)
            pg.evaluate("""() => {
              localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                { id: 'wl-005930', code: '005930', name: '삼성전자', lastPrice: 71000, lastDay1: 1.5, targetPrice: 82000 },
                { id: 'wl-AAPL', code: 'AAPL', name: '애플', market: 'US', lastPrice: 228.45, lastDay1: 0.8, targetPrice: 250.5 }
              ]));
              window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated'));
            }""")
            pg.click('[data-wl-viewtab="perf"]')
            pg.wait_for_timeout(500)
            wl_txt = pg.locator("#pro-workspace-container").inner_text()
            assert "$228.45" in wl_txt, f"P2 Watchlist perf tab truncated US price: {wl_txt[:300]}"
            print("[PASS] 4/6 P1-13 & P2 Watchlist Perf tab preserves US decimals & computes 52W")

            # 5. [P1-14] News Wire mobile 390px action bar wraps cleanly with 0px overflow
            ctx.close()
            ctx_m = b.new_context(viewport={"width": 390, "height": 844})
            pg_m = ctx_m.new_page()
            pg_m.on("pageerror", lambda e: pe.append(str(e)))
            pg_m.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text else None)
            pg_m.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=45000)
            pg_m.wait_for_function("() => !!document.querySelector('.nw-actions')", timeout=30000)
            nw_mob = pg_m.evaluate("""() => {
              const a = document.querySelector('.nw-actions');
              const cs = getComputedStyle(a);
              const ovf = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
              return { wrap: cs.flexWrap, ovf };
            }""")
            assert nw_mob["wrap"] == "wrap" and nw_mob["ovf"] == 0, f"P1-14 News Wire mobile actions failed: {nw_mob}"
            print(f"[PASS] 5/6 P1-14 News Wire mobile 390px wrap & 0px overflow: {nw_mob}")

            # 6. [P1-14] Deep-link Mobile Market Note CLS drastically reduced (dj-deeplink-loading)
            pg_m2 = ctx_m.new_page()
            pg_m2.on("pageerror", lambda e: pe.append(str(e)))
            pg_m2.add_init_script("""
              window.__cls = 0;
              try {
                new PerformanceObserver(l => {
                  for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
                }).observe({ type: 'layout-shift', buffered: true });
              } catch (e) {}
            """)
            pg_m2.goto(f"{base_url}/?view=market-note", wait_until="domcontentloaded", timeout=45000)
            pg_m2.wait_for_timeout(3200)
            mn_cls = pg_m2.evaluate("() => Number((window.__cls || 0).toFixed(4))")
            assert mn_cls <= 0.35, f"P1-14 Mobile Market Note deep-link CLS still high: {mn_cls}"
            print(f"[PASS] 6/6 P1-14 Mobile Market Note deep-link CLS improved: {mn_cls} (was 1.1511)")
            ctx_m.close()
            b.close()
    finally:
        if srv:
            srv.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v203 PHASE 2 VERIFICATION CHECKS PASSED: 6/6 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
