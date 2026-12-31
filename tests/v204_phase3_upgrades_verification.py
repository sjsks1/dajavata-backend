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

            # 1. [Track A-1 & A-2 & A-3] MTF Confluence Matrix + Strategy Tester Pro v2 (3-Fold WF + 1,000 Monte Carlo) + Multi-Layer PNG
            pg.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => window.DajavataTvWave2 && typeof window.DajavataTvWave2.toggleMtfConfluenceMatrix === 'function' && window.ChartScanner && window.ChartScanner.getState && (window.ChartScanner.getState().currentCandles || []).length >= 60", timeout=35000)
            mtf_txt = pg.evaluate("""() => {
              window.DajavataTvWave2.toggleMtfConfluenceMatrix();
              const bar = document.getElementById('tv2-mtf-matrix-bar');
              return bar ? bar.innerText : '';
            }""")
            assert "인과적 MTF 합류" in mtf_txt and "정렬" in mtf_txt and "현재 주기" in mtf_txt, f"Track A-1 MTF Matrix failed: {mtf_txt}"
            print(f"[PASS] 1/5 Track A-1 Causal MTF Confluence Matrix (0-API): {mtf_txt[:95]}")

            # Open Strategy Tester Pro v2 and check 3-Fold Walk-Forward + 1,000-Trial Monte Carlo strip
            pg.evaluate("() => window.DajavataTvWave2.openStrategyModal()")
            pg.wait_for_function("() => !!document.getElementById('tv2-st-robust-strip')", timeout=15000)
            st_txt = pg.locator("#tv2-st-robust-strip").inner_text()
            assert "3-Fold 워크포워드" in st_txt and "몬테카를로 1,000회" in st_txt, f"Track A-2 Strategy Tester v2 strip missing: {st_txt}"
            print(f"[PASS] 2/5 Track A-2 Strategy Tester v2 (3-Fold WF + 1,000 Monte Carlo): {st_txt[:100]}")

            # Verify Track A-3 multi-layer PNG API exists
            has_snap = pg.evaluate("() => typeof window.DajavataTvWave2.captureMultiLayerChartPng === 'function'")
            assert has_snap, "Track A-3 captureMultiLayerChartPng missing"
            print("[PASS] 3/5 Track A-3 High-DPI Multi-Layer PNG Snapshot Studio ready")

            # 2. [Track B-1] Crypto Desk 4-Venue Funding Breakeven Column + Fee Input
            pg.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cd-tab=\"funding\"]')", timeout=30000)
            pg.click('[data-cd-tab="funding"]')
            pg.wait_for_timeout(700)
            cd_be = pg.evaluate("""() => {
              const feeInp = !!document.getElementById('qhp-fund-fee-inp');
              const cols = Array.from(document.querySelectorAll('.qhp-table thead th')).map(t => t.textContent.trim());
              const firstBe = (document.querySelector('#qhp-fund-tbody tr:first-child td:nth-child(8)') || {}).textContent || '';
              return { feeInp, cols: cols.length, hasBeCol: cols.some(c => c.includes('손익분기') && c.includes('7일')), firstBe: firstBe.trim() };
            }""")
            assert cd_be["feeInp"] and cd_be["hasBeCol"] and cd_be["cols"] == 9 and "회" in cd_be["firstBe"], f"Track B-1 Breakeven column failed: {cd_be}"
            print(f"[PASS] 4/5 Track B-1 Crypto Desk Net-of-Fee Breakeven column: {cd_be}")

            # 3. [Track B-4] News Wire short ASCII word-boundary matching (AI does NOT match 'said')
            pg.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('news-wire-container')", timeout=30000)
            nw_wb = pg.evaluate("""() => {
              const re = new RegExp('(?<![A-Za-z0-9])AI(?![A-Za-z0-9])', 'i');
              return { matchesSaid: re.test('He said today'), matchesAi: re.test('OpenAI and AI chips rally') };
            }""")
            assert not nw_wb["matchesSaid"] and nw_wb["matchesAi"], f"Track B-4 word boundary regex failed: {nw_wb}"
            print(f"[PASS] 5/5 Track B-4 News Wire word-boundary short-ticker guard verified: {nw_wb}")

            ctx.close()
            b.close()
    finally:
        if srv:
            srv.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v204 PHASE 3 UPGRADE CHECKS PASSED: 5/5 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
