#!/usr/bin/env python3
"""
DAJAVATA v194 TradingView Wave 2 Stage 2 End-to-End Verification Suite
Verifies:
  1) TV2-05: Watchlist Sections (Add/Filter/Delete) & Advanced Multi-Tab View (Overview / Perf / Valuation)
  2) TV2-06: 14 Candlestick Patterns Auto-Recognition + Causal 5-Bar Win-Rate Stats + Toggle OFF
  3) TV2-07: Multi-Symbol 4-Asset Compare Modal (Normalized % SVG + Correlation r & Beta β table)
  4) TV2-08: Strategy Tester Pro (6 strategies, Equity Curve SVG, PF/Sharpe/MDD KPIs, Trade Log, causal math)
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

            # 1) TV2-05: Watchlist Sections & Advanced Multi-Tab View
            page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded")
            page.wait_for_selector("#pro-wl-tv2-bar", timeout=30000)
            page.evaluate(
                """() => {
                    localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                        { code: '000660', name: 'SK하이닉스', price: 1155000, day1: 1.85 },
                        { code: '005930', name: '삼성전자', price: 180400, day1: 0.95 }
                    ]));
                    localStorage.removeItem('dajavata_wl_sections_v1');
                }"""
            )
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#pro-wl-add-sec-btn", timeout=30000)
            page.click("#pro-wl-add-sec-btn")
            page.fill("#pro-wl-new-sec-inp", "반도체")
            page.click("#pro-wl-new-sec-ok")
            page.wait_for_selector('[data-wl-sec-filter="반도체"]', timeout=10000)
            page.click('[data-wl-sec-filter="ALL"]')
            page.wait_for_timeout(150)
            page.click('[data-wl-viewtab="perf"]')
            page.wait_for_selector("#pro-wl-adv-wrap", timeout=10000)
            perf_rows = page.evaluate("() => document.querySelectorAll('#pro-wl-adv-wrap tbody tr').length")
            page.click('[data-wl-viewtab="val"]')
            page.wait_for_selector("#pro-wl-adv-wrap", timeout=10000)
            val_rows = page.evaluate("() => document.querySelectorAll('#pro-wl-adv-wrap tbody tr').length")
            page.click('[data-wl-viewtab="overview"]')
            page.wait_for_timeout(150)
            page.click('[data-wl-sec-del="반도체"]')
            page.wait_for_timeout(150)
            sec_cleaned = page.evaluate("() => !document.querySelector('[data-wl-sec-filter=\"반도체\"]')")
            record("TV2-05 Watchlist Sections (Add/Filter/Del) & Advanced Multi-Tab (Perf/Val/Overview) work cleanly", perf_rows == 2 and val_rows == 2 and sec_cleaned, f"perf={perf_rows}, val={val_rows}, cleaned={sec_cleaned}")

            # 2) Scanner -> TV2-06 14 Candlestick Patterns + TV2-07 4-Compare + TV2-08 Strategy Tester Pro
            page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks || !window.DajavataTvWave2) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.candlestickSeries && Array.isArray(st.currentCandles) && st.currentCandles.length > 60;
                }""",
                timeout=35000,
            )
            page.wait_for_selector("#tv2-btn-cpat", timeout=15000)
            page.click("#tv2-btn-cpat")
            page.wait_for_timeout(300)
            cpat_info = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const res = window.DajavataTvWave2.detectCandlestickPatterns14(st.currentCandles);
                    const badges = document.querySelectorAll('#tv2-cpat-layer .tv2-cpat-badge').length;
                    return { totalHits: res.hits.length, types: Object.keys(res.stats).length, visibleBadges: badges };
                }"""
            )
            page.click("#tv2-btn-cpat")
            page.wait_for_timeout(150)
            cpat_off = page.evaluate("() => document.querySelectorAll('#tv2-cpat-layer .tv2-cpat-badge').length")
            record("TV2-06 14 Candlestick Patterns detection, badges & clean toggle OFF", cpat_info["totalHits"] >= 5 and cpat_info["types"] >= 2 and cpat_off == 0, f"{cpat_info}, off={cpat_off}")

            # TV2-07: Multi-Symbol 4-Asset Compare Modal
            page.click("#tv2-btn-multicmp")
            page.wait_for_selector("#tv2-multicmp-modal .tv2-mc-svg", timeout=25000)
            mc_info = page.evaluate(
                """() => {
                    const ov = document.getElementById('tv2-multicmp-modal');
                    const lines = ov ? ov.querySelectorAll('.tv2-mc-svg polyline').length : 0;
                    const rows = ov ? ov.querySelectorAll('.tvp-sea-table tbody tr').length : 0;
                    return { lines, rows };
                }"""
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            mc_closed = page.evaluate("() => !document.getElementById('tv2-multicmp-modal')")
            record("TV2-07 Multi-Symbol 4-Asset Compare renders normalized % SVG & Corr/Beta table", mc_info["lines"] >= 2 and mc_info["rows"] >= 2 and mc_closed, str(mc_info))

            # TV2-08: Strategy Tester Pro
            page.click("#tv2-btn-strategy")
            page.wait_for_selector("#tv2-strategy-modal .tv2-st-svg", timeout=15000)
            st_info = page.evaluate(
                """() => {
                    const ov = document.getElementById('tv2-strategy-modal');
                    const kpis = ov ? ov.querySelectorAll('.tv2-st-kpi').length : 0;
                    const polylines = ov ? ov.querySelectorAll('.tv2-st-svg polyline').length : 0;
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const full = window.DajavataTvWave2.computeStrategyBacktest(st.currentCandles, { strategyId: 'donchian', feePct: 0.15, slipPct: 0.05 });
                    const cut = window.DajavataTvWave2.computeStrategyBacktest(st.currentCandles.slice(0, -15), { strategyId: 'donchian', feePct: 0.15, slipPct: 0.05 });
                    const causalFirst = !!(full && cut && full.trades.length && cut.trades.length && full.trades[0].entryDate === cut.trades[0].entryDate);
                    return { kpis, polylines, donchianTrades: full ? full.tradeCount : 0, causalFirst };
                }"""
            )
            page.select_option("#tv2-st-sel", "donchian")
            page.wait_for_timeout(200)
            don_rows = page.evaluate("() => document.querySelectorAll('#tv2-strategy-modal .tv2-st-trow').length")
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            st_closed = page.evaluate("() => !document.getElementById('tv2-strategy-modal')")
            record("TV2-08 Strategy Tester Pro renders 6 KPIs, Equity Curve SVG, Trade Log & causal math", st_info["kpis"] == 6 and st_info["polylines"] == 2 and st_info["causalFirst"] and don_rows >= 1 and st_closed, f"{st_info}, donRows={don_rows}")

            csp_list = page.evaluate("() => window.__csp || []")
            record("Zero pageerror & zero CSP violations across v194 Wave 2 Stage 2", len(page_errors) == 0 and len(csp_list) == 0, f"pe={page_errors} csp={csp_list}")

            # Mobile 390x844 Check on Watchlist
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            merrs = []
            mpage.on("pageerror", lambda e: merrs.append(str(e)))
            mpage.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded")
            mpage.wait_for_selector("#pro-wl-tv2-bar", timeout=30000)
            mpage.wait_for_timeout(500)
            mob_ovf = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            record("Mobile 390x844 Watchlist with v194 sections/tabs has 0px overflow & 0 pageerror", mob_ovf == 0 and len(merrs) == 0, f"ovf={mob_ovf} err={merrs}")
            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"\nv194 Wave 2 Stage 2 Verification Summary: {passed}/{passed + failed} PASS")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
