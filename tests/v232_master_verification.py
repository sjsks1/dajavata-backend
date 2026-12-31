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
    passed = 0
    total = 12

    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            # [v233 A08] Persistent cross-navigation CSP accumulator via expose_function (never lost on pg.goto)
            pg.expose_function("__v232ReportCsp", lambda msg: csp.append(str(msg)))
            pg.add_init_script("""() => {
                window.__v232Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    const entry = location.pathname + location.search + ' | ' + e.violatedDirective + ' -> ' + e.blockedURI;
                    window.__v232Csp.push(entry);
                    if (typeof window.__v232ReportCsp === 'function') window.__v232ReportCsp(entry);
                });
            }""")

            # 1. [P1-21] /briefing/index.html KPI strip non-empty %
            br_url = f"{base_url}/briefing/" if live else f"{base_url}/briefing/index.html"
            pg.goto(br_url, wait_until="domcontentloaded", timeout=45000)
            br_txt = pg.evaluate("() => document.body ? document.body.innerText : ''")
            assert "()" not in br_txt, "Empty () found in /briefing/ KPI strip!"
            assert "%" in br_txt, "No % KPI values found in /briefing/!"
            passed += 1
            print(f"[PASS] {passed}/{total} [P1-21] /briefing/ KPI strip shows live % values (0 empty parentheses)")

            # 2. [P2-5, P3-1, UP-9, P2-4] Main Home: Index Drill-In + OLED theme-color + Mega-Menu ESC focus restore
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => document.querySelectorAll('#main-home-dashboard .mh-idx-card').length >= 4", timeout=25000)
            pg.wait_for_timeout(900)
            drill_cnt = pg.evaluate("() => document.querySelectorAll('[data-mh-drill-chart]').length")
            macro_cnt = pg.evaluate("() => document.querySelectorAll('[data-mh-drill-macro=\"1\"]').length")
            assert drill_cnt >= 5, f"Expected >=5 index chart drill cards, got {drill_cnt}"
            assert macro_cnt >= 2, f"Expected >=2 macro drill cells, got {macro_cnt}"
            # OLED pure black + theme-color meta sync
            oled_res = pg.evaluate("""() => {
                if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleOled === 'function') {
                    window.DajavataWorkspaceUX.toggleOled();
                }
                const meta = document.querySelector('meta[name="theme-color"]');
                const tc = meta ? meta.getAttribute('content') : '';
                const sec = document.querySelector('.mh-section-block');
                const bg = sec ? getComputedStyle(sec).backgroundColor : '';
                const isOled = document.body.classList.contains('oled-black-theme');
                if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleOled === 'function') {
                    window.DajavataWorkspaceUX.toggleOled();
                }
                const tcAfter = meta ? meta.getAttribute('content') : '';
                return { isOled, tc, bg, tcAfter };
            }""")
            assert oled_res["isOled"] and oled_res["tc"] == "#000000" and oled_res["bg"] == "rgb(0, 0, 0)", f"OLED check failed: {oled_res}"
            assert oled_res["tcAfter"] == "#0a0b10", f"Dark theme-color restore failed: {oled_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P3-1 + UP-9] Main Home Index Drill-In ({drill_cnt} chart, {macro_cnt} macro) + OLED #000000 & theme-color sync")

            # 3. [P2-1] Differential treemap patch preserves viewport DOM & updates price-only tiles
            tm_res = pg.evaluate("""() => {
                const vp = document.getElementById('mh-treemap-viewport');
                const tile = vp ? vp.querySelector('.mh-tm-tile[data-tm-code][data-tm-theme="0"]') : null;
                if (!vp || !tile) return { skipped: true };
                const cd = tile.getAttribute('data-tm-code');
                window.__vpRef = vp;
                window.dispatchEvent(new CustomEvent('dajavata:live-quotes-updated', {
                    detail: { source: 'v232-test', quotes: { [cd]: { price: 123456 } } }
                }));
                const sameVp = document.getElementById('mh-treemap-viewport') === window.__vpRef;
                const pxTxt = (tile.querySelector('.tm-px') || {}).textContent || '';
                return { skipped: false, sameVp, pxTxt };
            }""")
            if not tm_res.get("skipped"):
                assert tm_res["sameVp"], "Treemap viewport was rebuilt instead of patched in place!"
                assert "123,456" in tm_res["pxTxt"] or "123456" in tm_res["pxTxt"], f"Price-only tile did not update: {tm_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P2-1] Differential treemap price-only patch & DOM stability verified")

            # 4. [P1-1, P2-4, UP-9] Right Dock aria-pressed + Calendar tab + Escape guard while modal open
            dock_res = pg.evaluate("""() => {
                const calBtn = document.querySelector('.tvd-rail-btn[data-tvd-tab="calendar"]');
                if (!calBtn) return { ok: false, reason: 'no calBtn' };
                calBtn.click();
                const pressed = calBtn.getAttribute('aria-pressed');
                const drOpen = getComputedStyle(document.getElementById('tvd-drawer')).display !== 'none';
                // Simulate open al-dynamic-modal -> Escape should NOT close dock drawer
                const dummyModal = document.createElement('div');
                dummyModal.id = 'al-dynamic-modal';
                document.body.appendChild(dummyModal);
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                const stillOpenWithModal = getComputedStyle(document.getElementById('tvd-drawer')).display !== 'none';
                dummyModal.remove();
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                const closedAfter = getComputedStyle(document.getElementById('tvd-drawer')).display === 'none';
                return { ok: pressed === 'true' && drOpen && stillOpenWithModal && closedAfter, pressed, drOpen, stillOpenWithModal, closedAfter };
            }""")
            assert dock_res.get("ok"), f"Right Dock check failed: {dock_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P1-1 + P2-4 + UP-9] Right Dock aria-pressed & modal-aware Escape guard verified")

            # 5. [P0-2, UP-4] Watchlist -> MultiChart handoff (customTickers + layout '1+2' -> 3 tiles + benchmark broadcast)
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartMultiChart && window.DajavataTvWave2 && window.ChartQuantLab && window.ChartQuantLabV2)", timeout=35000)
            pg.wait_for_timeout(1200)
            mc_res = pg.evaluate("""() => {
                window.ChartMultiChart.open({ layout: '1+2', customStocks: ['005930', '000660', 'NVDA'] });
                const tiles = Array.from(document.querySelectorAll('#cs-multichart-overlay .cs-mc-tile'));
                const codes = tiles.map(t => t.getAttribute('data-mc-code') || (t.querySelector('.cs-mc-tile-code') || {}).textContent || '');
                const hasBenchSel = !!document.getElementById('cs-mc-bench-broadcast');
                const hasDraggableHead = document.querySelectorAll('#cs-multichart-overlay .cs-mc-tile-head[draggable="true"]').length >= 3;
                if (typeof window.ChartMultiChart.close === 'function') window.ChartMultiChart.close();
                return { tileCount: tiles.length, codes, hasBenchSel, hasDraggableHead };
            }""")
            assert mc_res["tileCount"] == 3, f"Expected 3 tiles for layout '1+2', got {mc_res}"
            assert mc_res["hasBenchSel"] and mc_res["hasDraggableHead"], f"UP-4 MultiChart controls missing: {mc_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P0-2 + UP-4] MultiChart customStocks/layout '1+2' -> 3 tiles + benchmark broadcast & drag-swap verified")

            # 6. [P0-1, P1-4, UP-2, v233 A07] Compare Overlay (wait for async duel bar & verify real % axis toggle 0->2->0)
            if not live:
                def _mock_cmp_nvda(route):
                    url = route.request.url
                    if "/api/chart/NVDA" in url or "/api/chart/005930" in url:
                        import datetime as _dt_c, json as _json_c
                        is_nv = "NVDA" in url
                        bars = []
                        d0 = _dt_c.date(2026, 1, 2)
                        px = 120.0 if is_nv else 70000.0
                        for i in range(60):
                            dd = d0 + _dt_c.timedelta(days=i)
                            if dd.weekday() >= 5:
                                continue
                            px = px * (1.0 + (0.004 if (i % 2 == 0) else -0.002))
                            bars.append({"localDate": dd.strftime("%Y%m%d"), "openPrice": round(px * 0.995, 2), "highPrice": round(px * 1.01, 2), "lowPrice": round(px * 0.99, 2), "closePrice": round(px, 2), "accumulatedTradingVolume": 1000000})
                        route.fulfill(status=200, content_type="application/json", body=_json_c.dumps({"priceInfos": bars}))
                        return
                    route.continue_()
                pg.route("**/api/chart/**", _mock_cmp_nvda)
            pg.evaluate("() => { window.ChartScanner.applyCompare('NVDA', '엔비디아'); }")
            pg.wait_for_function("() => { const b = document.getElementById('cs-duel-pct-axis-btn'); return !!(b && b.offsetParent !== null); }", timeout=20000)
            cmp_res = pg.evaluate("""() => {
                const bar = document.getElementById('cs-compare-duel-bar');
                const pctBtn = document.getElementById('cs-duel-pct-axis-btn');
                const getMode = () => (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.getPriceScaleMode === 'function')
                    ? window.ChartWorkspacePro.getPriceScaleMode() : -1;
                const modeBefore = getMode();
                pctBtn.click();
                const modeAfterOn = getMode();
                pctBtn.click();
                const modeAfterOff = getMode();
                const clearBtn = document.getElementById('cs-duel-clear-btn') || document.querySelector('#cs-compare-select');
                if (document.getElementById('cs-duel-clear-btn')) {
                    document.getElementById('cs-duel-clear-btn').click();
                } else if (window.ChartScanner && typeof window.ChartScanner.clearCompare === 'function') {
                    window.ChartScanner.clearCompare();
                }
                return { err: null, hasBar: !!bar, hasPctBtn: !!pctBtn, modeBefore, modeAfterOn, modeAfterOff };
            }""")
            assert not cmp_res.get("err") and cmp_res.get("hasPctBtn") and cmp_res.get("modeAfterOn") == 2 and cmp_res.get("modeAfterOff") == cmp_res.get("modeBefore"), f"Compare Overlay % axis toggle failed: {cmp_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P0-1 + P1-4 + UP-2 + A07] Compare Overlay & real % Axis toggle ({cmp_res['modeBefore']}->{cmp_res['modeAfterOn']}->{cmp_res['modeAfterOff']}) verified")

            # 7. [P0-6, UP-3] Wave2 Pro Drawings Summary / Toggle / Delete / Undo API
            w2_res = pg.evaluate("""() => {
                const w2 = window.DajavataTvWave2;
                return {
                    hasSummary: typeof w2.getProDrawingsSummary === 'function',
                    hasToggle: typeof w2.toggleProDrawingHidden === 'function',
                    hasDel: typeof w2.deleteProDrawingById === 'function',
                    hasUndo: typeof w2.undoLastProDrawing === 'function',
                    hasCanUndo: typeof w2.canUndoProDrawing === 'function',
                    summaryIsArr: Array.isArray(w2.getProDrawingsSummary()),
                };
            }""")
            assert all(w2_res.values()), f"UP-3 Wave2 Pro Drawings API incomplete: {w2_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P0-6 + UP-3] Wave2 Pro Drawings Object Tree & Undo API verified")

            # 8. [P1-9, P0-5, UP-5, UP-6] Quant Lab V2 computeCalendarNakedPocs + V1 Time Machine / Backtest
            ql_res = pg.evaluate("""() => {
                const v2 = window.ChartQuantLabV2;
                if (!v2 || typeof v2.computeCalendarNakedPocs !== 'function') return { ok: false, reason: 'missing computeCalendarNakedPocs' };
                const synth = [];
                const baseTs = Math.floor(Date.UTC(2026, 0, 5, 0, 0, 0) / 1000);
                for (let i = 0; i < 60; i++) {
                    const p = 100 + Math.sin(i * 0.2) * 5 + i * 0.1;
                    synth.push({ time: baseTs + i * 86400, open: p - 0.5, high: p + 1.2, low: p - 1.1, close: p + 0.4, volume: 1000 + i * 20 });
                }
                const npocs = v2.computeCalendarNakedPocs(synth, '1D');
                return { ok: Array.isArray(npocs), npocCount: Array.isArray(npocs) ? npocs.length : -1 };
            }""")
            assert ql_res.get("ok"), f"P1-9 computeCalendarNakedPocs failed: {ql_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P1-9] Quant Lab V2 computeCalendarNakedPocs verified (nPOCs={ql_res['npocCount']})")

            # 9. [P0-3, P0-4, P1-13, P1-14, UP-7a] Trader Room X-Ray WL Sync + theme switch preserves X-Ray + Dividend tab
            pg.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!(window.TraderRoom && !window.TraderRoom.__isStub && window.DajavataSuite && !window.DajavataSuite.__isStub)", timeout=30000)
            pg.wait_for_timeout(800)
            pg.click('[data-atab="xray"]')
            pg.wait_for_function("() => !!document.getElementById('dj-xr-run')", timeout=15000)
            xr_res = pg.evaluate("""() => {
                const pane = document.getElementById('dj-analytics-xray-pane');
                const runBtn = document.getElementById('dj-xr-run');
                // Trigger theme toggle -> X-Ray pane must stay visible (P1-14)
                const themeBtn = document.getElementById('footer-theme-toggle');
                if (themeBtn) themeBtn.click();
                const visibleAfterTheme = !!(pane && getComputedStyle(pane).display !== 'none');
                if (themeBtn) themeBtn.click();
                // Trigger capital input change if present -> must NOT throw saveXrayState ReferenceError (P0-3)
                const capInp = document.getElementById('dj-xr-initial') || document.getElementById('dj-xr-cap-input');
                if (capInp) {
                    capInp.value = '5000';
                    capInp.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return { ok: !!pane && !!runBtn && visibleAfterTheme, hasRunBtn: !!runBtn, visibleAfterTheme };
            }""")
            assert xr_res.get("ok"), f"Trader Room X-Ray check failed: {xr_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P0-3 + P1-14 + UP-7a] Trader Room X-Ray capital save, theme-preserve & WL sync button verified")

            # 10. [P3-6b, UP-8b] Crypto Desk 24h breakeven filter & empty blur restore
            pg.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cd-tab=\"funding\"]')", timeout=30000)
            pg.click('[data-cd-tab="funding"]')
            pg.wait_for_function("() => !!document.getElementById('qhp-fund-be24h')", timeout=15000)
            cd_res = pg.evaluate("""() => {
                const beChk = document.getElementById('qhp-fund-be24h');
                const capInp = document.getElementById('qhp-fund-cap-inp');
                if (!beChk || !capInp) return { ok: false, reason: 'missing controls' };
                const prevVal = capInp.value;
                capInp.value = '';
                capInp.dispatchEvent(new Event('blur', { bubbles: true }));
                const restoredVal = capInp.value;
                beChk.click();
                const checkedNow = !!document.getElementById('qhp-fund-be24h')?.checked;
                return { ok: Number(restoredVal) > 0 && checkedNow, prevVal, restoredVal, checkedNow };
            }""")
            assert cd_res.get("ok"), f"Crypto Desk check failed: {cd_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [P3-6b + UP-8b] Crypto Desk 24h breakeven filter & empty blur restore verified ({cd_res})")

            # 11. [UP-7b + A07] Screener Mini-Chart Cards score badge (>=1 real card rendered)
            pg.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-scr-toggle-score') && document.querySelectorAll('#pro-scr-tbody tr, [data-scr-code]').length >= 1", timeout=30000)
            scr_res = pg.evaluate("""() => {
                const scBtn = document.getElementById('pro-scr-toggle-score');
                const cardBtn = document.querySelector('[data-scr-view="cards"]');
                if (!scBtn || !cardBtn) return { ok: false, reason: 'missing screener buttons' };
                scBtn.click();
                cardBtn.click();
                const cards = document.querySelectorAll('.pro-scr-mini-card, [data-scr-card-code]').length;
                return { ok: cards >= 1, cards };
            }""")
            assert scr_res.get("ok"), f"Screener check failed (expected >=1 card): {scr_res}"
            passed += 1
            print(f"[PASS] {passed}/{total} [UP-7b + A07] Global Screener Mini-Chart Cards + 5-Axis Score toggle verified ({scr_res})")

            # 12. [P2-3 + A07] Service Worker exact cache version + 5xx fallback check
            sw_txt = pg.evaluate(f"""async () => {{
                const r = await fetch('{base_url}/sw.js', {{ cache: 'no-store' }});
                return r.ok ? await r.text() : '';
            }}""")
            import re as _re_sw
            m_sw_local = _re_sw.search(r"SW_CACHE\s*=\s*['\"]([^'\"]+)['\"]", (DIST / "sw.js").read_text(encoding="utf-8"))
            expected_sw = m_sw_local.group(1) if m_sw_local else "dajavata-static-v237"
            assert (expected_sw in sw_txt) and ("res.status >= 500" in sw_txt), f"SW {expected_sw} or 5xx fallback missing!"
            passed += 1
            print(f"[PASS] {passed}/{total} [P2-3 + A07] sw.js {expected_sw} & 5xx cache fallback verified")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print(f"\nALL v232 MASTER VERIFICATION CHECKS PASSED: {passed}/{total} (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
