#!/usr/bin/env python3
"""
DAJAVATA v192 TradingView Stage 3 End-to-End Verification Suite
Verifies:
  1) TV-05: Individual Stock Seasonality Chart & 12-Month Return Heatmap (causal math + SVG + 12 win cards + Escape)
  2) TV-08: Intraday Session Breaks & Extended-Hours Shading (renders breaks on intraday TF + clean toggle OFF)
  3) TV-09: Unified 4-Tab Calendar Hub (4-card monthly count summary + Economic Importance multi-chip filter)
  4) TV-10: Symbol Hover 0.3s Mini Sparkline Quick Preview (hover dwell -> card visible + SVG spark + Escape)
  5) Zero pageerror & zero CSP violations + Mobile 390x844 0px overflow
"""
import argparse
import http.server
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
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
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

    def record(name, ok, detail=""):
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" :: {detail}" if detail else ""))
        else:
            failed += 1
            print(f"[FAIL] {name}" + (f" :: {detail}" if detail else ""))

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

            # 1) TV-05: Individual Stock Seasonality Modal (SK Hynix 000660 1D)
            page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks || !window.DajavataTvPower) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.candlestickSeries && Array.isArray(st.currentCandles) && st.currentCandles.length > 60;
                }""",
                timeout=35000,
            )
            page.wait_for_selector("#tvp-btn-seasonals", timeout=15000)
            page.click("#tvp-btn-seasonals")
            page.wait_for_selector("#tvp-seasonals-modal .tvp-sea-svg", timeout=10000)
            sea_info = page.evaluate(
                """() => {
                    const ov = document.getElementById('tvp-seasonals-modal');
                    const mcards = ov ? ov.querySelectorAll('.tvp-sea-mcard').length : 0;
                    const rows = ov ? ov.querySelectorAll('.tvp-sea-table tbody tr').length : 0;
                    const lines = ov ? ov.querySelectorAll('.tvp-sea-svg polyline').length : 0;
                    // Causal parity check: truncating future candles must not change past year returns
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const full = window.DajavataTvPower.computeSeasonality(st.currentCandles);
                    const cut = window.DajavataTvPower.computeSeasonality(st.currentCandles.slice(0, -10));
                    const causalSame = !!(full && cut && full.years[0].year === cut.years[0].year && full.years[0].months[0] === cut.years[0].months[0]);
                    return { mcards, rows, lines, causalSame };
                }"""
            )
            record(
                "TV-05 Stock Seasonality Modal renders multi-year SVG, 12 win cards, heatmap table & causal math",
                sea_info["mcards"] == 12 and sea_info["rows"] >= 2 and sea_info["lines"] >= 2 and sea_info["causalSame"],
                str(sea_info),
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            sea_closed = page.evaluate("() => !document.getElementById('tvp-seasonals-modal')")
            record("TV-05 Escape closes Seasonality Modal cleanly", sea_closed)

            # 2) TV-08: Intraday Session Breaks (open 15m chart -> verify breaks drawn & toggle OFF clears)
            page.goto(f"{base_url}/?view=scanner&code=000660&tf=15m", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks || !window.DajavataTvPower) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.candlestickSeries && Array.isArray(st.currentCandles) && st.currentCandles.length > 30 && typeof st.currentCandles[0].time === 'number';
                }""",
                timeout=35000,
            )
            page.wait_for_selector("#tvp-btn-sessions", timeout=15000)
            page.wait_for_timeout(600)
            sb_on = page.evaluate("() => window.DajavataTvPower.refreshSessionBreaks()")
            page.click("#tvp-btn-sessions")
            page.wait_for_timeout(200)
            sb_off = page.evaluate("() => window.DajavataTvPower.refreshSessionBreaks()")
            page.click("#tvp-btn-sessions")
            record("TV-08 Intraday Session Breaks renders trading-day breaks & toggles OFF cleanly", sb_on >= 1 and sb_off == 0, f"on={sb_on}, off={sb_off}")

            # 3) TV-09: Unified 4-Tab Calendar Hub
            page.goto(f"{base_url}/?view=quant-calendar", wait_until="domcontentloaded")
            page.wait_for_selector("#qh-tv09-hub-bar .qh-tv09-card", timeout=30000)
            hub_cnt = page.evaluate("() => document.querySelectorAll('#qh-tv09-hub-bar .qh-tv09-card').length")
            page.click('#qh-tv09-hub-bar [data-cal-cat="economic"]')
            page.wait_for_selector("#qh-cal-imp-bar [data-cal-imp='high']", timeout=10000)
            page.click('#qh-cal-imp-bar [data-cal-imp="high"]')
            page.wait_for_timeout(250)
            imp_active = page.evaluate("() => document.querySelector('#qh-cal-imp-bar [data-cal-imp=\"high\"]').classList.contains('active')")
            page.click('#qh-tv09-hub-bar [data-cal-cat="ipo"]')
            page.wait_for_timeout(250)
            ipo_active = page.evaluate("() => document.querySelector('#qh-tv09-hub-bar [data-cal-cat=\"ipo\"]').classList.contains('active')")
            record("TV-09 Unified 4-Tab Calendar Hub + Economic Importance Filter works cleanly", hub_cnt == 4 and imp_active and ipo_active, f"hubCards={hub_cnt}")

            # 4) TV-10: Symbol Hover 0.3s Mini Sparkline Quick Preview
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded")
            page.wait_for_selector("#pro-scr-tbody tr[data-scr-code]", timeout=30000)
            page.wait_for_timeout(500)
            first_row = page.locator("#pro-scr-tbody tr[data-scr-code]").first
            rbb = first_row.bounding_box()
            assert rbb is not None
            page.mouse.move(rbb["x"] + 90, rbb["y"] + rbb["height"] / 2)
            page.wait_for_timeout(550)
            hp_info = page.evaluate(
                """() => {
                    const c = document.getElementById('tvp-hover-preview');
                    if (!c) return { visible: false };
                    const vis = getComputedStyle(c).display !== 'none';
                    const r = c.getBoundingClientRect();
                    return {
                        visible: vis,
                        hasSpark: !!c.querySelector('.tvp-hp-spark'),
                        hasChartBtn: !!c.querySelector('#tvp-hp-open-chart'),
                        inViewport: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight
                    };
                }"""
            )
            record("TV-10 Symbol Hover 0.3s Quick Preview opens inside viewport with SVG sparkline & actions", hp_info.get("visible") and hp_info.get("hasSpark") and hp_info.get("hasChartBtn") and hp_info.get("inViewport"), str(hp_info))
            page.keyboard.press("Escape")
            page.wait_for_timeout(120)
            hp_closed = page.evaluate("() => getComputedStyle(document.getElementById('tvp-hover-preview')).display === 'none'")
            record("TV-10 Escape dismisses hover preview cleanly", hp_closed)

            csp_list = page.evaluate("() => window.__csp || []")
            record("Zero pageerror & zero CSP violations across v192 Stage 3", len(page_errors) == 0 and len(csp_list) == 0, f"pe={page_errors} csp={csp_list}")

            # Mobile 390x844 Check
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            merrs = []
            mpage.on("pageerror", lambda e: merrs.append(str(e)))
            mpage.goto(f"{base_url}/?view=quant-calendar", wait_until="domcontentloaded")
            mpage.wait_for_selector("#qh-tv09-hub-bar", timeout=30000)
            mpage.wait_for_timeout(500)
            mob_ovf = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            record("Mobile 390x844 Unified 4-Tab Calendar Hub has 0px overflow & 0 pageerror", mob_ovf == 0 and len(merrs) == 0, f"ovf={mob_ovf} err={merrs}")
            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"\nv192 Stage 3 Verification Summary: {passed}/{passed + failed} PASS")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
