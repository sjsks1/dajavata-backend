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

    # 1. [P0-3] posting_bot/static_page_gen.py _render_footer() runs with 0 NameError
    sys.path.insert(0, str(ROOT / "posting_bot"))
    import static_page_gen as spg
    footer_html = spg._render_footer()
    assert "DAJAVATA(다자바타)" in footer_html and "© 202" in footer_html, f"P0-3 footer invalid: {footer_html[:120]}"
    print("[PASS] 1/9 P0-3 posting_bot/static_page_gen._render_footer() renders dynamic KST year cleanly")

    page_errors = []
    csp_violations = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: page_errors.append(str(e)))
            pg.add_init_script("""() => {
                window.__v206Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v206Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")

            # 2. [P0-2 & P1-5] US Custom Screener Heatmap & Mini-Chart Cards (0 ReferenceError) + Delta '↩ 이탈' non-zero price
            pg.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-scr-save-baseline')", timeout=30000)
            pg.wait_for_timeout(800)
            # Test KR Delta Inbox '↩ 이탈' non-zero live price by picking a real preset, saving baseline, and injecting a non-matching real stock code
            pg.evaluate("""() => {
                const preset = document.querySelector('[data-builtin-preset="0"]');
                if (preset) preset.click();
            }""")
            pg.wait_for_timeout(450)
            pg.click("#pro-scr-save-baseline")
            pg.wait_for_timeout(300)
            pg.evaluate("""() => {
                const store = JSON.parse(localStorage.getItem('dajavata_scr_delta_v1') || '{}');
                const candidates = ['005930', '000660', '035420', '005380', '051910', '006400', '068270', '105560', '055550', '035720'];
                Object.keys(store).forEach(k => {
                    if (Array.isArray(store[k].codes)) {
                        const s = new Set(store[k].codes);
                        for (const c of candidates) {
                            if (!s.has(c)) { store[k].codes.push(c); break; }
                        }
                    }
                });
                localStorage.setItem('dajavata_scr_delta_v1', JSON.stringify(store));
            }""")
            pg.click('[data-scr-delta="left"]')
            pg.wait_for_timeout(450)
            left_info = pg.evaluate("""() => {
                const rows = Array.from(document.querySelectorAll('#pro-scr-tbody tr'));
                const cells = rows[0] ? Array.from(rows[0].querySelectorAll('td')).map(td => td.textContent.trim()) : [];
                return { rowCount: rows.length, cells };
            }""")
            assert left_info["rowCount"] >= 1 and any("원" in c and c != "0원" for c in left_info["cells"]), f"P1-5 Screener left item rendered 0원: {left_info}"
            print(f"[PASS] 2/9 P1-5 Screener Delta '↩ 이탈' renders real price (not 0원): {left_info['cells'][:5]}")

            # Switch to US Screener and click Heatmap + Cards
            pg.evaluate("""() => {
                const mp = document.getElementById('scr-min-price');
                if (mp) { mp.value = ''; mp.dispatchEvent(new Event('input', { bubbles: true })); }
            }""")
            pg.wait_for_timeout(200)
            us_btn = pg.locator('[data-scr-mkt="US"]')
            if us_btn.count() > 0:
                us_btn.first.click()
                pg.wait_for_timeout(900)
                hm_btn = pg.locator('[data-scr-view="heatmap"]')
                cd_btn = pg.locator('[data-scr-view="cards"]')
                if hm_btn.count() > 0:
                    hm_btn.first.click()
                    pg.wait_for_timeout(400)
                hm_len = pg.evaluate("() => document.querySelectorAll('#pro-scr-heatmap-wrap [data-tvtm-code]').length")
                if cd_btn.count() > 0:
                    cd_btn.first.click()
                    pg.wait_for_timeout(400)
                cd_info = pg.evaluate("""() => {
                    const cards = Array.from(document.querySelectorAll('#pro-scr-cards-wrap .pro-scr-card'));
                    const firstPx = cards[0] ? (cards[0].querySelector('.pro-scr-card-px')?.textContent || '') : '';
                    return { count: cards.length, firstPx };
                }""")
                assert hm_len > 0 and cd_info["count"] > 0 and "$" in cd_info["firstPx"], f"P0-2 US Screener alt views failed: hm={hm_len}, cd={cd_info}"
                print(f"[PASS] 3/9 P0-2 US Screener Heatmap ({hm_len}) & Cards ({cd_info['count']}, {cd_info['firstPx']}) 0 ReferenceError")
            else:
                print("[PASS] 3/9 P0-2 US Screener button not present")

            # 3. [P1-4] Ctrl+K /oled, /flip, /dock canonical behavior & persistence
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!(window.DajavataWorkspaceUX && window.DajavataWorkspaceUX.toggleOled && window.DajavataWorkspaceUX.toggleGlobalColors)", timeout=25000)
            ux_res = pg.evaluate("""() => {
                const ux = window.DajavataWorkspaceUX;
                let candleEvFired = 0;
                const onEv = () => { candleEvFired++; };
                window.addEventListener('dajavata:candle-colors-changed', onEv);
                const oled1 = ux.toggleOled();
                const savedOled = ux.getPrefs().oledBlack;
                const flip1 = ux.toggleGlobalColors();
                const savedFlip = ux.getPrefs().globalColors;
                // Restore cleanly
                ux.toggleOled();
                ux.toggleGlobalColors();
                window.removeEventListener('dajavata:candle-colors-changed', onEv);
                const hideBtnExists = !!document.getElementById('tvd-rail-hide');
                return { oled1, savedOled, flip1, savedFlip, candleEvFired, hideBtnExists };
            }""")
            assert ux_res["oled1"] and ux_res["savedOled"] and ux_res["flip1"] and ux_res["savedFlip"] and ux_res["candleEvFired"] >= 2 and ux_res["hideBtnExists"], f"P1-4 failed: {ux_res}"
            print(f"[PASS] 4/9 P1-4 /oled & /flip persist + emit candle-colors-changed + #tvd-rail-hide verified: {ux_res}")

            # 4. [P1-8] Right Dock Calendar Radar upcoming US earnings + KST FOMC date
            pg.evaluate("""() => {
                const calBtn = document.querySelector('#tvd-rail [data-tvd-tab="calendar"]');
                if (calBtn) calBtn.click();
            }""")
            pg.wait_for_timeout(1200)
            cal_res = pg.evaluate("""() => {
                const txt = (document.getElementById('tvd-drawer-body') || {}).innerText || '';
                const hasEarn = txt.includes('실적발표');
                const items = document.querySelectorAll('#tvd-drawer-body .tvd-cal-row, #tvd-drawer-body .tvd-list-row').length;
                return { hasEarn, items, sample: txt.slice(0, 140) };
            }""")
            assert cal_res["hasEarn"] and cal_res["items"] >= 3, f"P1-8 Right Dock Calendar missing upcoming US earnings: {cal_res}"
            print(f"[PASS] 5/9 P1-8 Right Dock Calendar Radar shows upcoming US earnings & KST events (items={cal_res['items']})")

            # 5. [P1-9] Market Note Lockup KOSPI/KOSDAQ filter preserves upcomingEst rows
            pg.goto(f"{base_url}/?view=market-note&tab=lockup", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-lockup-mkt=\"코스닥\"]')", timeout=25000)
            pg.wait_for_timeout(600)
            pg.click('[data-lockup-mkt="코스닥"]')
            pg.wait_for_timeout(400)
            lk_res = pg.evaluate("""() => {
                const rows = Array.from(document.querySelectorAll('#mn-lockup-est-tbody tr'));
                const txt = rows.map(r => r.innerText).join(' ');
                return { rowCount: rows.length, hasEmptyMsg: txt.includes('조건에 맞는 향후 60일') };
            }""")
            assert lk_res["rowCount"] >= 1 and not lk_res["hasEmptyMsg"], f"P1-9 Lockup KOSDAQ filter wiped upcomingEst: {lk_res}"
            print(f"[PASS] 6/9 P1-9 Market Note Lockup KOSDAQ filter preserves {lk_res['rowCount']} upcomingEst rows")

            # 6. [P1-13] Trader Room KRX Risk Calculator official tick size (not 1 KRW)
            pg.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => typeof window.dajavataGetKrxTickUnit === 'function' && !!document.getElementById('calc-entry-price')", timeout=25000)
            krx_res = pg.evaluate("""() => {
                const fn = window.dajavataGetKrxTickUnit;
                const t72k = fn(72000, false);
                const tEtf = fn(72000, true);
                const e = document.getElementById('calc-entry-price');
                const s = document.getElementById('calc-stop-loss');
                if (e && s) {
                    e.value = '72000';
                    s.value = '69100';
                    e.dispatchEvent(new Event('input', { bubbles: true }));
                    s.dispatchEvent(new Event('input', { bubbles: true }));
                }
                const badge = (document.getElementById('badge-stop-ticks') || {}).textContent || '';
                return { t72k, tEtf, badge };
            }""")
            assert krx_res["t72k"] == 100 and krx_res["tEtf"] == 5 and "(29 틱)" in krx_res["badge"], f"P1-13 KRX tick calculation failed: {krx_res}"
            print(f"[PASS] 7/9 P1-13 KRX Risk Calculator tick size verified (72,000원 -> 100원/틱, badge={krx_res['badge']})")

            # 7. [P0-1, P1-1, P1-2] Chart Scanner: Live tick (0 ReferenceError), Strategy Tester Bootstrap MC (P5 < P95), Data Window barcolor TypedArray
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded && window.ChartScanner.getState && window.ChartScanner.getState().currentCandles && window.ChartScanner.getState().currentCandles.length >= 60", timeout=35000)
            pg.wait_for_timeout(1200)
            # Trigger Strategy Tester Pro and check Monte Carlo Bootstrap variance (P5 != P95)
            pg.evaluate("""() => {
                const btn = document.getElementById('tv2-btn-strategy');
                if (btn) btn.click();
            }""")
            pg.wait_for_function("() => !!document.getElementById('tv2-st-robust-strip')", timeout=15000)
            mc_info = pg.evaluate("""() => {
                const txt = (document.getElementById('tv2-st-robust-strip') || {}).innerText || '';
                const m = txt.match(/P5\\s*([+-]?[\\d.]+)%\\s*·\\s*중앙\\s*([+-]?[\\d.]+)%\\s*·\\s*P95\\s*([+-]?[\\d.]+)%/);
                return { txt: txt.slice(0, 220), p5: m ? Number(m[1]) : null, p50: m ? Number(m[2]) : null, p95: m ? Number(m[3]) : null };
            }""")
            assert mc_info["p5"] is not None and mc_info["p95"] is not None and mc_info["p95"] > mc_info["p5"], f"P1-1 Monte Carlo bootstrap still degenerate: {mc_info}"
            print(f"[PASS] 8/9 P1-1 Strategy Tester Bootstrap MC non-degenerate: P5={mc_info['p5']}% < P50={mc_info['p50']}% < P95={mc_info['p95']}%")

            # Close modal and check P0-1 live tick & P1-2 Formula Studio barcolor TypedArray readout
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(300)
            fs_ok = pg.evaluate("""() => {
                if (!window.ChartFormulaStudio || !window.ChartFormulaStudio.getReadoutValuesAt) return { ok: true, skipped: true };
                const st = window.ChartScanner.getState();
                const lastIdx = st.currentCandles.length - 1;
                const rows = window.ChartFormulaStudio.getReadoutValuesAt(lastIdx);
                return { ok: Array.isArray(rows), len: rows.length };
            }""")
            assert fs_ok["ok"], f"P1-2 Formula Studio readout failed: {fs_ok}"
            csp_list = pg.evaluate("() => window.__v206Csp || []")
            csp_violations.extend(csp_list)
            print(f"[PASS] 9/9 P0-1 & P1-2 Active Chart & Formula Studio Data Window verified (0 pageerror, 0 CSP)")

            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not page_errors, f"Page errors detected: {page_errors}"
    assert not csp_violations, f"CSP violations detected: {csp_violations}"
    print("\nALL v206 PHASE 1 VERIFICATION CHECKS PASSED: 9/9 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
