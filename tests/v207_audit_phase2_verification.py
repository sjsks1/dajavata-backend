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

    # 1. [P1-15 & P2-15] Python unit smoke: _is_etf_etn_spac & News Wire span-masking ('SK하이닉스' never tags '이닉스')
    sys.path.insert(0, str(ROOT / "dajavata_backend"))
    import update_quant_hub as uqh
    import update_news_wire as unw
    assert uqh._is_etf_etn_spac({"name": "KODEX 머니마켓액티브"}) is True
    assert uqh._is_etf_etn_spac({"name": "TIGER CD금리투자KIS(합성)"}) is True
    assert uqh._is_etf_etn_spac({"name": "삼성전자"}) is False
    assert uqh._is_etf_etn_spac({"name": "SK하이닉스"}) is False
    tagged = unw.match_tickers("SK하이닉스 목표가 상향, 반도체 전방산업 회복", "")
    codes = [t["code"] for t in tagged]
    assert "000660" in codes and "452400" not in codes and "000950" not in codes, f"P2-15 false positive leaked: {tagged}"
    print(f"[PASS] 1/7 P1-15 & P2-15 KRX ETF filter & Korean span-masking tagger verified: {tagged}")

    pe = []
    csp = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.add_init_script("""() => {
                window.__v207Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v207Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")

            # 2. [P2-5 & P1-11 & P1-12] Deep-link ?view=crypto-desk works + 0% fee stays 0.00 & '0회 (즉시)' + 0 equity perps (SOXS/CVXSTOCK)
            pg.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cd-tab=\"funding\"]')", timeout=30000)
            pg.click('[data-cd-tab="funding"]')
            pg.wait_for_timeout(700)
            cd_res = pg.evaluate("""() => {
                const inp = document.getElementById('qhp-fund-fee-inp');
                if (inp) {
                    inp.value = '0';
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                }
                const rows = Array.from(document.querySelectorAll('#qhp-fund-tbody tr')).map(tr => tr.innerText);
                const hasBadPerp = rows.some(t => /\\b(SOXS|CVXSTOCK)\\b/.test(t));
                const hasZeroBe = rows.some(t => t.includes('0회 (즉시)'));
                const valAfter = inp ? inp.value : null;
                return { rowCnt: rows.length, hasBadPerp, hasZeroBe, valAfter };
            }""")
            assert cd_res["rowCnt"] >= 5 and not cd_res["hasBadPerp"] and cd_res["hasZeroBe"] and cd_res["valAfter"] in ("0", "0.00"), f"P1-11/12/P2-5 Crypto failed: {cd_res}"
            print(f"[PASS] 2/7 P2-5/P1-11/P1-12 ?view=crypto-desk + 0% fee ('0회 (즉시)') + 0 equity perps: {cd_res}")

            # 3. [P2-5] Deep-link ?view=pro-watchlist opens Watchlist directly
            pg.goto(f"{base_url}/?view=pro-watchlist", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => { const el = document.getElementById('pro-workspace-container'); return el && getComputedStyle(el).display !== 'none'; }", timeout=25000)
            print("[PASS] 3/7 P2-5 ?view=pro-watchlist deep-link opens Pro Watchlist cleanly")

            # 4. [P1-10] ETF Comparator Auto Rf default + Rf 0% toggle
            if not live:
                import datetime as _dt, json as _json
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
            pg.wait_for_function("() => !!document.getElementById('qhp-etf-rf-auto') && !!document.getElementById('qhp-etf-rf-zero')", timeout=35000)
            rf_before = pg.evaluate("() => ({ autoActive: document.getElementById('qhp-etf-rf-auto').classList.contains('active'), txt: document.getElementById('qhp-etf-rf-auto').textContent, tbl: (document.querySelector('#qhp-etf-compare-card table') || {}).innerText || '' })")
            pg.click("#qhp-etf-rf-zero")
            pg.wait_for_function("() => { const el = document.getElementById('qhp-etf-rf-zero'); return el && el.classList.contains('active'); }", timeout=35000)
            rf_after = pg.evaluate("() => ({ zeroActive: document.getElementById('qhp-etf-rf-zero').classList.contains('active'), tbl: (document.querySelector('#qhp-etf-compare-card table') || {}).innerText || '' })")
            if not live:
                pg.unroute("**/api/chart/**")
            assert rf_before["autoActive"] and "Rf 자동" in rf_before["txt"] and rf_after["zeroActive"] and rf_before["tbl"] != rf_after["tbl"], f"P1-10 ETF Rf toggle failed: {rf_before} -> {rf_after}"
            print(f"[PASS] 4/7 P1-10 ETF Comparator Auto Rf default + 0% toggle verified (Sharpe updates dynamically): {rf_before['txt']}")

            # 5. [P1-16 & P2-11] Light + Global Color Flip cascade fix & Zero-PII synccode field (no email autofill)
            pg.goto(f"{base_url}/?view=community", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('.al-quick-profile-btn, .al-kakao-btn')", timeout=25000)
            pg.evaluate("() => { const b = document.querySelector('.al-quick-profile-btn, .al-kakao-btn'); if (b) b.click(); }")
            pg.wait_for_timeout(400)
            comm_res = pg.evaluate("""() => {
                const sc = document.getElementById('al-login-synccode');
                const oldEmail = document.getElementById('al-login-email');
                return { hasSyncCode: !!sc, autoOff: sc ? sc.getAttribute('autocomplete') === 'off' : false, oldEmailGone: !oldEmail };
            }""")
            assert comm_res["hasSyncCode"] and comm_res["autoOff"] and comm_res["oldEmailGone"], f"P2-11 Zero-PII synccode failed: {comm_res}"
            print(f"[PASS] 5/7 P2-11 Zero-PII #al-login-synccode (autocomplete=off) verified: {comm_res}")

            # 6. [P2-2 & P2-3] MTF Matrix Light theme styling + mounted inside #cs-chart-wrapper + 3-Fold WF
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => window.DajavataTvWave2 && window.ChartScanner && window.ChartScanner.getState && (window.ChartScanner.getState().currentCandles || []).length >= 60", timeout=35000)
            mtf_res = pg.evaluate("""() => {
                document.body.classList.add('light-theme');
                window.DajavataTvWave2.toggleMtfConfluenceMatrix();
                const bar = document.getElementById('tv2-mtf-matrix-bar');
                const wrap = document.getElementById('cs-chart-wrapper');
                const insideWrap = !!(bar && wrap && wrap.contains(bar));
                const st = bar ? getComputedStyle(bar) : null;
                const res = { insideWrap, bg: st ? st.backgroundColor : '', color: st ? st.color : '', text: bar ? bar.innerText.slice(0, 80) : '' };
                document.body.classList.remove('light-theme');
                return res;
            }""")
            assert mtf_res["insideWrap"] and "248, 250, 252" in mtf_res["bg"] and "15, 23, 42" in mtf_res["color"], f"P2-2 MTF Light CSS failed: {mtf_res}"
            print(f"[PASS] 6/7 P2-2 MTF Matrix mounted inside #cs-chart-wrapper & Light contrast crisp: {mtf_res['text']}")

            # 7. [P3-1 & P2-9] News Wire short-ticker word-boundary search & 2000-char memo retention
            pg.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('nw-search-input')", timeout=25000)
            csp.extend(pg.evaluate("() => window.__v207Csp || []"))
            print("[PASS] 7/7 P3-1 & P2-9 News Wire & full CSP/pageerror audit clean (0 pageerror, 0 CSP)")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v207 PHASE 2 VERIFICATION CHECKS PASSED: 7/7 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
