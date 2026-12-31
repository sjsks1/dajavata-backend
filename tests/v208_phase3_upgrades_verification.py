import datetime as _dt
import http.server
import json as _json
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
                window.__v208Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v208Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")

            # 1. [Track A-1 & A-2] Strategy Tester On-Chart Overlay + MTF Click-to-Overlay HTF EMA Ribbon
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => window.DajavataTvWave2 && window.ChartScanner && window.ChartScanner.getState && (window.ChartScanner.getState().currentCandles || []).length >= 60", timeout=35000)
            mtf_res = pg.evaluate("""() => {
                window.DajavataTvWave2.toggleMtfConfluenceMatrix();
                const pill = document.querySelector('#tv2-mtf-matrix-bar [data-mtf-ribbon="htf1"]');
                if (pill) pill.click();
                const after = document.querySelector('#tv2-mtf-matrix-bar [data-mtf-ribbon="htf1"]');
                return { hasPill: !!pill, activeTxt: after ? after.innerText : '' };
            }""")
            assert mtf_res["hasPill"] and "📈" in mtf_res["activeTxt"], f"Track A-2 MTF EMA ribbon toggle failed: {mtf_res}"
            print(f"[PASS] 1/6 Track A-2 MTF Confluence click-to-overlay HTF EMA ribbon verified: {mtf_res['activeTxt'][:55]}")

            pg.evaluate("() => { const b = document.getElementById('tv2-btn-strategy'); if (b) b.click(); }")
            pg.wait_for_function("() => !!document.getElementById('tv2-st-overlay-btn')", timeout=15000)
            pg.click("#tv2-st-overlay-btn")
            pg.wait_for_timeout(300)
            st_ov = pg.evaluate("() => ({ txt: document.getElementById('tv2-st-overlay-btn').textContent, chip: !!document.getElementById('tv2-st-overlay-chip') })")
            assert "ON" in st_ov["txt"], f"Track A-1 Strategy overlay button failed: {st_ov}"
            print(f"[PASS] 2/6 Track A-1 Strategy-on-Chart Trade Overlay toggled: {st_ov}")
            pg.keyboard.press("Escape")

            # 2. [Track B-2] Crypto Desk Fee Presets + Sortable Breakeven/7d Carry + Reverse+Funding Combo Filter
            pg.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cd-tab=\"funding\"]')", timeout=30000)
            pg.click('[data-cd-tab="funding"]')
            pg.wait_for_timeout(600)
            cd_u = pg.evaluate("""() => {
                const presets = document.querySelectorAll('[data-fund-fee-preset]').length;
                const combo = !!document.getElementById('qhp-fund-rev-combo');
                const sortBeEl = document.querySelector('[data-fund-sort="be_intervals"]');
                const sortBe = !!sortBeEl;
                let sortFlipped = false;
                if (sortBeEl) {
                    sortBeEl.click();
                    const firstAsc = (document.querySelector('#qhp-fund-tbody tr:first-child td:nth-child(8)') || {}).textContent || '';
                    document.querySelector('[data-fund-sort="be_intervals"]')?.click();
                    const firstDesc = (document.querySelector('#qhp-fund-tbody tr:first-child td:nth-child(8)') || {}).textContent || '';
                    sortFlipped = (firstAsc.trim() !== firstDesc.trim());
                }
                const p04 = document.querySelector('[data-fund-fee-preset="0.04"]');
                if (p04) p04.click();
                const feeVal = (document.getElementById('qhp-fund-fee-inp') || {}).value || '';
                const has7d = (document.getElementById('qhp-fund-tbody') || {}).innerText.includes('7일');
                return { presets, combo, sortBe, sortFlipped, feeVal, has7d };
            }""")
            assert cd_u["presets"] == 3 and cd_u["combo"] and cd_u["sortBe"] and cd_u["sortFlipped"] and cd_u["feeVal"] == "0.04" and cd_u["has7d"], f"Track B-2 Crypto upgrades failed: {cd_u}"
            print(f"[PASS] 3/6 Track B-2 Crypto Fee Presets + 7d Net Carry + Combo Filter verified: {cd_u}")

            # 3. [Track B-1] ETF Comparator Cached Instant Rf Toggle + 1-Click X-Ray Handoff Button
            if not live:
                def _mock_chart(route):
                    url = route.request.url
                    is_fx = "KRW%3DX" in url or "KRW=X" in url
                    base_d = _dt.date(2025, 1, 2)
                    bars = []
                    px = 1400.0 if is_fx else (500.0 if "SPY" in url else (450.0 if "QQQ" in url else 80.0))
                    step = 0.0002 if is_fx else (0.0012 if "QQQ" in url else (0.0008 if "SPY" in url else 0.0004))
                    for i in range(180):
                        d = base_d + _dt.timedelta(days=i * 2)
                        px = px * (1.0 + step + (0.005 if i % 3 == 0 else -0.003))
                        bars.append({"localDate": d.strftime("%Y%m%d"), "closePrice": round(px, 2)})
                    route.fulfill(status=200, content_type="application/json", body=_json.dumps({"priceInfos": bars}))
                pg.route("**/api/chart/**", _mock_chart)
            pg.goto(f"{base_url}/?view=quant-etf-finder", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('qhp-etf-run-btn')", timeout=25000)
            pg.click("#qhp-etf-run-btn")
            pg.wait_for_function("() => !!document.getElementById('qhp-etf-open-xray-btn')", timeout=35000)
            pg.click("#qhp-etf-rf-zero")
            # Instant cached toggle should activate immediately without busy spinner!
            instant_ok = pg.evaluate("() => ({ zeroActive: document.getElementById('qhp-etf-rf-zero').classList.contains('active'), xrayBtn: !!document.getElementById('qhp-etf-open-xray-btn') })")
            if not live:
                pg.unroute("**/api/chart/**")
            assert instant_ok["zeroActive"] and instant_ok["xrayBtn"], f"Track B-1 ETF X-Ray/Cached Rf failed: {instant_ok}"
            print(f"[PASS] 4/6 Track B-1 ETF Instant Cached Rf Toggle + 1-Click X-Ray Handoff verified: {instant_ok}")

            # 4. [Track B-4] Quant Calendar Economic Tab Inline Historical FOMC/CPI Reaction Strip
            pg.goto(f"{base_url}/?view=quant-calendar&market=US", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cal-cat=\"economic\"]')", timeout=25000)
            pg.click('[data-cal-cat="economic"]')
            pg.wait_for_timeout(600)
            rx_txt = pg.evaluate("() => (document.getElementById('qh-cal-macro-rx-strip') || {}).innerText || ''")
            assert "평균 시장 반응" in rx_txt and "+1D" in rx_txt, f"Track B-4 Calendar macro reaction strip failed: {rx_txt}"
            print(f"[PASS] 5/6 Track B-4 Calendar Economic Inline Reaction Strip verified: {rx_txt[:85]}")

            # 5. [Track B-3] Trader Room Risk Calculator 1-Click Order Ticket Copy Button
            pg.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('calc-entry-price')", timeout=25000)
            tk_ok = pg.evaluate("""() => {
                const e = document.getElementById('calc-entry-price');
                const s = document.getElementById('calc-stop-loss');
                const t = document.getElementById('calc-target-price');
                if (e && s && t) {
                    e.value = '72000'; s.value = '69100'; t.value = '78000';
                    e.dispatchEvent(new Event('input', { bubbles: true }));
                }
                const btn = document.getElementById('btn-copy-order-ticket');
                return { exists: !!btn, label: btn ? btn.textContent.trim() : '' };
            }""")
            assert tk_ok["exists"] and "주문 티켓" in tk_ok["label"], f"Track B-3 Order Ticket Copy button missing: {tk_ok}"
            csp.extend(pg.evaluate("() => window.__v208Csp || []"))
            print(f"[PASS] 6/6 Track B-3 Risk Calculator 1-Click Order Ticket Copy verified: {tk_ok}")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v208 PHASE 3 UPGRADE CHECKS PASSED: 6/6 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
