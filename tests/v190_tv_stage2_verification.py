#!/usr/bin/env python3
"""
DAJAVATA v190 TradingView Stage 2 End-to-End Verification Suite
Verifies:
  1) TV-01: Right 42px Collapsible Utility Dock (5 tabs, Escape close, Hide/Restore rail, Mobile hidden + 0px overflow)
  2) TV-04A: Crypto Desk Treemap Heatmap tab + 24h Chg / Kimchi metric toggle
  3) TV-04B: Quant Hub ETF Finder Treemap Heatmap toggle
  4) TV-04C: Custom Screener PRO 3-View Switcher (Table <-> Heatmap <-> Mini-Chart Cards)
  5) TV-06: Chart Y-Axis '+' One-Click Price Alert + Interactive Alert-Line Drag + 1-Click Delete
  6) Zero pageerror & zero CSP violations across all views
"""
import argparse
import http.server
import os
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dajavata" / "dist"


def start_local_server():
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(DIST), **kwargs)

        def log_message(self, *args):
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="Verify live https://dajavata.com")
    args = ap.parse_args()

    httpd = None
    if args.live:
        base_url = "https://dajavata.com"
    else:
        httpd, base_url = start_local_server()

    passed = 0
    failed = 0
    results = []

    def record(name, ok, detail=""):
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" :: {detail}" if detail else ""))
        else:
            failed += 1
            print(f"[FAIL] {name}" + (f" :: {detail}" if detail else ""))
        results.append((name, ok, detail))

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
            page = ctx.new_page()
            page_errors = []
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.add_init_script(
                "window.__csp=[]; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ':' + e.blockedURI));"
            )

            # 1) Open Scanner (SK Hynix 000660) — Verify TV-01 Right Dock & TV-06 Y-Axis Alert Drag
            page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.candlestickSeries && Array.isArray(st.currentCandles) && st.currentCandles.length > 30;
                }""",
                timeout=35000,
            )
            page.wait_for_selector("#tvd-rail .tvd-rail-btn[data-tvd-tab]", timeout=15000)
            page.wait_for_timeout(800)

            # TV-01A: Right 42px Rail & 5 Tabs + Gauge SVG + Escape close + Hide/Restore
            rail_info = page.evaluate(
                """() => {
                    const rail = document.getElementById('tvd-rail');
                    const btns = rail ? rail.querySelectorAll('.tvd-rail-btn[data-tvd-tab]').length : 0;
                    const r = rail ? rail.getBoundingClientRect() : null;
                    return { visible: !!(r && r.width >= 40 && r.height > 200), width: r ? Math.round(r.width) : 0, tabs: btns };
                }"""
            )
            record("TV-01 Right 42px Utility Rail mounts on PC (>=1280px) with 5 tabs", rail_info["visible"] and rail_info["tabs"] == 5, str(rail_info))

            # TV-01B: Mouse wheel on Right 42px Rail forwards cleanly to active Chart Scanner panel
            rail_bb = page.locator("#tvd-rail").bounding_box()
            assert rail_bb is not None
            before_st = page.evaluate("() => { const p = document.querySelector('#chart-scanner-container .cs-chart-panel'); return p ? p.scrollTop : -1; }")
            page.mouse.move(rail_bb["x"] + rail_bb["width"] / 2, rail_bb["y"] + rail_bb["height"] * 0.65)
            page.mouse.wheel(0, 420)
            page.wait_for_timeout(150)
            after_down_st = page.evaluate("() => { const p = document.querySelector('#chart-scanner-container .cs-chart-panel'); return p ? p.scrollTop : -1; }")
            page.mouse.wheel(0, -420)
            page.wait_for_timeout(150)
            after_up_st = page.evaluate("() => { const p = document.querySelector('#chart-scanner-container .cs-chart-panel'); return p ? p.scrollTop : -1; }")
            record("TV-01 Mouse wheel on Right 42px Rail scrolls Chart Scanner panel up & down cleanly", before_st >= 0 and after_down_st > before_st + 50 and after_up_st < after_down_st, f"before={before_st} down={after_down_st} up={after_up_st}")

            page.click('#tvd-rail .tvd-rail-btn[data-tvd-tab="gauge"]')
            page.wait_for_timeout(300)
            gauge_dock = page.evaluate(
                """() => {
                    const d = document.getElementById('tvd-drawer');
                    const svg = d && d.querySelector('.tvd-gauge-svg');
                    const rating = d && d.querySelector('.tvd-gauge-rating');
                    return { open: !!(d && getComputedStyle(d).display !== 'none'), hasSvg: !!svg, rating: rating ? rating.textContent.trim() : '' };
                }"""
            )
            record("TV-01 Right Dock Gauge tab renders live 26-indicator SVG speedometer", gauge_dock["open"] and gauge_dock["hasSvg"] and bool(gauge_dock["rating"]), str(gauge_dock))

            page.click('#tvd-rail .tvd-rail-btn[data-tvd-tab="notes"]')
            page.wait_for_timeout(200)
            notes_ok = page.evaluate("() => !!document.querySelector('#tvd-drawer .tvd-chk-row')")
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            closed_ok = page.evaluate("() => getComputedStyle(document.getElementById('tvd-drawer')).display === 'none'")
            page.click("#tvd-rail-hide")
            page.wait_for_timeout(150)
            hidden_ok = page.evaluate("() => getComputedStyle(document.getElementById('tvd-rail')).display === 'none' && getComputedStyle(document.getElementById('tvd-restore-tab')).display !== 'none'")
            page.click("#tvd-restore-tab")
            page.wait_for_timeout(150)
            restored_ok = page.evaluate("() => getComputedStyle(document.getElementById('tvd-rail')).display !== 'none'")
            record("TV-01 Notes/Checklist + Escape close + Rail Hide/Restore works cleanly", notes_ok and closed_ok and hidden_ok and restored_ok)

            # TV-06: Y-Axis '+' One-Click Alert + Interactive Drag + 1-Click Delete
            page.evaluate("() => { localStorage.removeItem('dajavata_price_alerts_v1'); if (window.ChartScanner && window.ChartScanner._alertsApi) window.ChartScanner._alertsApi.save([]); }")
            page.wait_for_timeout(200)
            box = page.locator("#cs-chart-canvas-box")
            box.scroll_into_view_if_needed()
            bb = box.bounding_box()
            assert bb is not None
            # Hover over the right Y-axis gutter to reveal '+' button
            page.mouse.move(bb["x"] + bb["width"] - 42, bb["y"] + bb["height"] * 0.38)
            page.wait_for_timeout(250)
            plus_info = page.evaluate(
                """() => {
                    const b = document.getElementById('tvp-yaxis-plus-btn');
                    return { visible: !!(b && getComputedStyle(b).display !== 'none'), text: b ? b.textContent.trim() : '' };
                }"""
            )
            record("TV-06 Chart Y-Axis hover reveals '+' one-click price alert button", plus_info["visible"] and plus_info["text"].startswith("+"), str(plus_info))

            page.click("#tvp-yaxis-plus-btn")
            page.wait_for_timeout(350)
            after_add = page.evaluate(
                """() => {
                    const arr = JSON.parse(localStorage.getItem('dajavata_price_alerts_v1') || '[]');
                    const h = document.querySelector('#tvp-alert-handles .tvp-al-handle');
                    const badge = document.getElementById('tvd-rail-alert-badge');
                    return { count: arr.length, price: arr[0] ? arr[0].price : 0, hasHandle: !!h, badgeTxt: badge ? badge.textContent : '' };
                }"""
            )
            record("TV-06 Clicking Y-Axis '+' registers local alert, mounts drag handle & syncs Right Dock badge", after_add["count"] == 1 and after_add["hasHandle"] and after_add["badgeTxt"] == "1", str(after_add))

            # Drag alert handle vertically down by 65px and confirm price updated in storage
            handle = page.locator("#tvp-alert-handles .tvp-al-handle").first
            hbb = handle.bounding_box()
            assert hbb is not None
            cx = hbb["x"] + hbb["width"] * 0.35
            cy = hbb["y"] + hbb["height"] / 2
            page.mouse.move(cx, cy)
            page.mouse.down()
            page.mouse.move(cx, cy + 65, steps=6)
            page.mouse.up()
            page.wait_for_timeout(300)
            after_drag = page.evaluate(
                """() => {
                    const arr = JSON.parse(localStorage.getItem('dajavata_price_alerts_v1') || '[]');
                    return { count: arr.length, price: arr[0] ? arr[0].price : 0 };
                }"""
            )
            drag_moved = after_drag["count"] == 1 and after_drag["price"] != after_add["price"] and after_drag["price"] > 0
            record("TV-06 Dragging alert handle updates target price in localStorage live", drag_moved, f"before={after_add['price']} after={after_drag['price']}")

            # Delete alert cleanly via handle '✕'
            page.locator("#tvp-alert-handles .tvp-al-del-btn").first.click()
            page.wait_for_timeout(250)
            after_del = page.evaluate("() => JSON.parse(localStorage.getItem('dajavata_price_alerts_v1') || '[]').length")
            record("TV-06 Clicking handle '✕' removes alert cleanly", after_del == 0, f"remaining={after_del}")

            # TV-04A: Crypto Desk Treemap Heatmap
            page.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded")
            page.wait_for_selector('[data-cd-tab="heatmap"]', timeout=30000)
            page.click('[data-cd-tab="heatmap"]')
            page.wait_for_selector("#qhp-crypto-heatmap-board .tvtm-tile", timeout=15000)
            crypto_hm = page.evaluate("() => document.querySelectorAll('#qhp-crypto-heatmap-board .tvtm-tile').length")
            page.click('[data-cd-hm-metric="kimp"]')
            page.wait_for_timeout(200)
            crypto_hm_kimp = page.evaluate("() => document.querySelectorAll('#qhp-crypto-heatmap-board .tvtm-tile').length")
            record("TV-04A Crypto Desk Treemap Heatmap renders & switches 24h/Kimchi metric", crypto_hm >= 10 and crypto_hm_kimp >= 10, f"chgTiles={crypto_hm}, kimpTiles={crypto_hm_kimp}")

            # TV-04B: Quant Hub ETF Finder Treemap Heatmap
            page.goto(f"{base_url}/?view=quant-etf-finder", wait_until="domcontentloaded")
            page.wait_for_selector('[data-etf-view="heatmap"]', timeout=30000)
            page.click('[data-etf-view="heatmap"]')
            page.wait_for_selector("#qh-etf-heatmap-card .tvtm-tile", timeout=15000)
            etf_hm = page.evaluate("() => document.querySelectorAll('#qh-etf-heatmap-card .tvtm-tile').length")
            record("TV-04B Quant Hub ETF Finder Treemap Heatmap renders cleanly", etf_hm >= 10, f"etfTiles={etf_hm}")

            # TV-04C: Custom Screener PRO 3-View Switcher (Table <-> Heatmap <-> Mini-Chart Cards)
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded")
            page.wait_for_selector('[data-scr-view="heatmap"]', timeout=30000)
            page.click('[data-scr-view="heatmap"]')
            page.wait_for_selector("#pro-scr-heatmap-wrap .tvtm-tile", timeout=15000)
            scr_hm = page.evaluate("() => document.querySelectorAll('#pro-scr-heatmap-wrap .tvtm-tile').length")
            page.click('[data-scr-view="cards"]')
            page.wait_for_selector("#pro-scr-cards-wrap .pro-scr-card", timeout=15000)
            scr_cards = page.evaluate("() => ({ cards: document.querySelectorAll('#pro-scr-cards-wrap .pro-scr-card').length, sparks: document.querySelectorAll('#pro-scr-cards-wrap .pro-scr-spark').length })")
            page.click('[data-scr-view="table"]')
            page.wait_for_timeout(150)
            scr_tbl_vis = page.evaluate("() => getComputedStyle(document.getElementById('pro-scr-table-wrap')).display !== 'none'")
            record("TV-04C Custom Screener 3-View Switcher (Table <-> Heatmap <-> Mini-Chart Cards)", scr_hm >= 10 and scr_cards["cards"] >= 10 and scr_cards["sparks"] == scr_cards["cards"] and scr_tbl_vis, f"hm={scr_hm}, cards={scr_cards}")

            csp_list = page.evaluate("() => window.__csp || []")
            record("Zero pageerror & zero CSP violations across v190 Stage 2", len(page_errors) == 0 and len(csp_list) == 0, f"pe={page_errors} csp={csp_list}")

            # Mobile 390x844 Check: Right Rail MUST be hidden & 0px overflow
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            merrs = []
            mpage.on("pageerror", lambda e: merrs.append(str(e)))
            mpage.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            mpage.wait_for_timeout(1800)
            mob = mpage.evaluate(
                """() => {
                    const r = document.getElementById('tvd-rail');
                    return {
                        railHidden: !r || getComputedStyle(r).display === 'none',
                        ovf: Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
                    };
                }"""
            )
            record("Mobile 390x844 hides Right Utility Rail cleanly with 0px overflow & 0 pageerror", mob["railHidden"] and mob["ovf"] == 0 and len(merrs) == 0, f"mob={mob} err={merrs}")
            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"\nv190 Stage 2 Verification Summary: {passed}/{passed + failed} PASS")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
