import http.server
import socketserver
import sys
import threading
import urllib.request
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
        # 1. [P2-12] Python unit checks: update_news_wire.py SK/LG/이닉스 all-occurrence masking & _is_etf_etn_spac TIME/리츠
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        import update_news_wire as unw
        import update_quant_hub as uqh

        m1 = unw.match_tickers("SK하이닉스 HBM4 수주 확대", "SK하이닉스 실적 급증 및 RISK 관리 강화")
        codes1 = [x["code"] for x in m1]
        assert "000660" in codes1 and "034730" not in codes1 and "452400" not in codes1, f"P2-12 SK/이닉스 leak: {m1}"
        assert uqh._is_etf_etn_spac({"name": "TIME 미국배당액티브"}) is True
        assert uqh._is_etf_etn_spac({"name": "신한알파리츠"}) is True
        assert uqh._is_etf_etn_spac({"name": "삼성전자"}) is False
        print("[PASS] 1/5 P2-12 News Wire all-occurrence SK/RISK masking & KRX ETF/REIT filter verified")

        # 2. [P1-17] Verify a non-flagship noindex theme page has 0 AdSense tags
        noindex_sample = None
        for tp in sorted((DIST / "themes").glob("theme-*.html")):
            if "noindex" in tp.read_text(encoding="utf-8", errors="ignore").lower():
                noindex_sample = tp.stem
                break
        assert noindex_sample, "Expected at least 1 noindex theme page"
        u_th = f"{base_url}/themes/{noindex_sample}" if live else f"{base_url}/themes/{noindex_sample}.html"
        body_th = urllib.request.urlopen(urllib.request.Request(u_th, headers={"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"}), timeout=15).read().decode("utf-8", errors="ignore")
        assert "noindex" in body_th.lower() and "ca-pub-1550353566137169" not in body_th, f"P1-17 noindex theme still has AdSense: {u_th}"
        print(f"[PASS] 2/5 P1-17 Non-flagship noindex theme ({noindex_sample}) has 0 AdSense tags")

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)

            # 3. [P1-15] Cross-tab Dark <-> Light sync + Right Dock .tvd-btn-sec styled + 2-letter ticker macro exclusion
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.add_init_script("""() => {
                window.__v212Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v212Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('#tvd-rail [data-tvd-tab=\"calendar\"]')", timeout=25000)

            # Test cross-tab dajavata_theme -> light
            theme_sync = pg.evaluate("""() => {
                window.dispatchEvent(new StorageEvent('storage', { key: 'dajavata_theme', newValue: 'light' }));
                const isL = document.body.classList.contains('light-theme') && document.documentElement.getAttribute('data-theme') === 'light';
                window.dispatchEvent(new StorageEvent('storage', { key: 'dajavata_theme', newValue: 'dark' }));
                const isD = !document.body.classList.contains('light-theme');
                return { isL, isD };
            }""")
            assert theme_sync["isL"] and theme_sync["isD"], f"P1-15 Cross-tab theme sync failed: {theme_sync}"

            # Open Right Dock Calendar and verify styled .tvd-btn-sec + /cal doesn't close already-open calendar
            pg.click('#tvd-rail [data-tvd-tab="calendar"]')
            pg.wait_for_function("() => !!document.querySelector('#tvd-cal-filter-bar .tvd-btn-sec.active')", timeout=15000)
            dock_chk = pg.evaluate("""() => {
                const btn = document.querySelector('#tvd-cal-filter-bar .tvd-btn-sec.active');
                const cs = getComputedStyle(btn);
                // Calling openTab('calendar') again must KEEP drawer open (not toggle off!)
                window.DajavataRightDock.openTab('calendar');
                const openAfter = window.DajavataRightDock.getState().activeTab === 'calendar';
                return { borderRadius: cs.borderRadius, openAfter };
            }""")
            assert dock_chk["borderRadius"] != "0px" and dock_chk["openAfter"], f"P1-15/P2-1 Dock check failed: {dock_chk}"
            csp.extend(pg.evaluate("() => window.__v212Csp || []"))
            ctx.close()
            print(f"[PASS] 3/5 P1-15 & P2-1 Cross-tab theme sync, styled .tvd-btn-sec & non-toggling /cal verified: {dock_chk}")

            # 4. [P1-16] Tablet 790px top mega-menu 0px horizontal overflow
            ctx2 = b.new_context(viewport={"width": 790, "height": 850})
            pg2 = ctx2.new_page()
            pg2.on("pageerror", lambda e: pe.append(str(e)))
            pg2.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg2.wait_for_timeout(1200)
            tab_ovf = pg2.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            assert tab_ovf == 0, f"P1-16 Tablet 790px horizontal overflow: {tab_ovf}px"
            ctx2.close()
            print("[PASS] 4/5 P1-16 Tablet 790px Top Mega-Menu 0px horizontal overflow verified")

            # 5. [P2-7] Global Color Flip keeps Trader Room .tw-btn-danger red (not emerald green)
            ctx3 = b.new_context(viewport={"width": 1440, "height": 900})
            pg3 = ctx3.new_page()
            pg3.on("pageerror", lambda e: pe.append(str(e)))
            pg3.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=45000)
            pg3.wait_for_timeout(1200)
            danger_col = pg3.evaluate("""() => {
                document.body.classList.add('global-colors-theme');
                const probe = document.createElement('button');
                probe.className = 'tw-btn tw-btn-danger';
                document.body.appendChild(probe);
                const col = getComputedStyle(probe).color;
                probe.remove();
                return col;
            }""")
            assert danger_col == "rgb(248, 113, 113)", f"P2-7 .tw-btn-danger leaked green on Global Color Flip: {danger_col}"
            ctx3.close()
            b.close()
            print(f"[PASS] 5/5 P2-7 Global Color Flip preserves semantic red .tw-btn-danger ({danger_col}) (0 pageerror, 0 CSP)")
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v212 PHASE 2 VERIFICATION CHECKS PASSED: 5/5 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
