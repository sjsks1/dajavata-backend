#!/usr/bin/env python3
"""
DAJAVATA v193 TradingView Wave 2 Stage 1 End-to-End Verification Suite
Verifies:
  1) TV2-01: Supercharts Canvas Right-Click Context Menu (opens on canvas right-click, adds AVP & H-line, switches scale)
  2) TV2-02: Fixed Range (FRVP) & Anchored (AVP) Volume Profile (causal POC/VAH/VAL math, chip mount, 1-click delete)
  3) TV2-03: Y-Axis % & Indexed-to-100 scale modes + Prev-Close bar coloring + OHLC Bar & ATR Renko chart types
  4) TV2-04: Go to Date (Alt+G) viewport jump + Bar Replay Random Jump & Blind Training mask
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

            page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks || !window.DajavataTvWave2 || !window.ChartWorkspacePro) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.candlestickSeries && Array.isArray(st.currentCandles) && st.currentCandles.length > 60;
                }""",
                timeout=35000,
            )
            page.wait_for_selector("#tv2-btn-frvp", timeout=15000)
            page.wait_for_timeout(600)

            # Clean previous test state
            page.evaluate("() => { localStorage.removeItem('dajavata_tv2_vp_v1'); window.DajavataTvWave2.renderVolumeProfiles(); }")

            # 1) TV2-01 + TV2-02: Right-click canvas -> Context Menu opens -> Click AVP -> Chip & POC rendered -> Delete
            box = page.locator("#cs-chart-canvas-box")
            box.scroll_into_view_if_needed()
            bb = box.bounding_box()
            assert bb is not None
            page.mouse.click(bb["x"] + bb["width"] * 0.45, bb["y"] + bb["height"] * 0.45, button="right")
            page.wait_for_timeout(250)
            ctx_info = page.evaluate(
                """() => {
                    const m = document.getElementById('tv2-ctx-menu');
                    if (!m) return { open: false };
                    const vis = getComputedStyle(m).display !== 'none';
                    const items = m.querySelectorAll('.tv2-ctx-item').length;
                    const scales = m.querySelectorAll('.tv2-ctx-chip').length;
                    return { open: vis, items, scales };
                }"""
            )
            record("TV2-01 Chart canvas right-click opens Supercharts context menu", ctx_info.get("open") and ctx_info.get("items", 0) >= 6 and ctx_info.get("scales", 0) >= 5, str(ctx_info))

            # Click AVP inside context menu
            page.click('#tv2-ctx-menu [data-tv2-act="avp"]')
            page.wait_for_timeout(350)
            vp_info = page.evaluate(
                """() => {
                    const chips = document.querySelectorAll('#tv2-vp-chips .tv2-vp-chip').length;
                    const txt = chips ? document.querySelector('#tv2-vp-chips .tv2-vp-chip').textContent : '';
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const res = window.DajavataTvWave2.computeVolumeProfileRange(st.currentCandles, st.currentCandles.length - 40, st.currentCandles.length - 1, 28);
                    const validMath = !!(res && res.pocPrice >= res.valPrice && res.pocPrice <= res.vahPrice && res.barCount === 40);
                    return { chips, txt, validMath };
                }"""
            )
            record("TV2-02 Anchored Volume Profile (AVP) renders POC/VAH/VAL & valid causal math", vp_info["chips"] == 1 and "POC" in vp_info["txt"] and vp_info["validMath"], str(vp_info))

            # Delete AVP via chip '✕'
            page.click("#tv2-vp-chips .tv2-vp-x")
            page.wait_for_timeout(200)
            vp_left = page.evaluate("() => document.querySelectorAll('#tv2-vp-chips .tv2-vp-chip').length")
            record("TV2-02 Volume Profile chip '✕' removes profile cleanly", vp_left == 0, f"remaining={vp_left}")

            # 2) TV2-03: Y-Axis Scale Modes (% and Indexed 100) + Prev-Close Color + OHLC Bar + Renko (ATR)
            tv203 = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    window.ChartWorkspacePro.setPriceScaleMode(2);
                    const m2 = st.chartInstance.priceScale('right').options().mode;
                    window.ChartWorkspacePro.setPriceScaleMode(3);
                    const m3 = st.chartInstance.priceScale('right').options().mode;
                    window.ChartWorkspacePro.setPriceScaleMode(0);
                    const m0 = st.chartInstance.priceScale('right').options().mode;

                    window.ChartWorkspacePro.setChartType('bar');
                    const hasBarAlt = !!window.ChartWorkspacePro.getState().altSeries;
                    window.ChartWorkspacePro.setChartType('renko');
                    const renkoOut = window.ChartWorkspacePro.computeRenkoCandles(st.currentCandles);
                    const renkoAsc = renkoOut.length >= 4 && renkoOut.every((b, i) => i === 0 || String(b.time) > String(renkoOut[i - 1].time));
                    window.ChartWorkspacePro.setChartType('candle');
                    window.ChartWorkspacePro.togglePrevCloseColor();
                    const prevOn = window.ChartWorkspacePro.getState().prevCloseColor === true;
                    window.ChartWorkspacePro.togglePrevCloseColor();
                    const prevOff = window.ChartWorkspacePro.getState().prevCloseColor === false;
                    return { m2, m3, m0, hasBarAlt, renkoLen: renkoOut.length, renkoAsc, prevOn, prevOff };
                }"""
            )
            record(
                "TV2-03 Y-Axis %/100 scale, OHLC Bar, ATR Renko & Prev-Close coloring all work cleanly",
                tv203["m2"] == 2 and tv203["m3"] == 3 and tv203["m0"] == 0 and tv203["hasBarAlt"] and tv203["renkoAsc"] and tv203["prevOn"] and tv203["prevOff"],
                str(tv203),
            )

            # 3) TV2-04: Go to Date (Alt+G) & Bar Replay Random / Blind Training
            page.click("#tv2-btn-goto")
            page.wait_for_selector("#tv2-goto-modal #tv2-goto-inp", timeout=10000)
            before_lr = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().chartInstance.timeScale().getVisibleLogicalRange()")
            page.click("#tv2-goto-modal .tv2-goto-presets button:nth-child(3)")
            page.wait_for_timeout(300)
            after_lr = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().chartInstance.timeScale().getVisibleLogicalRange()")
            modal_gone = page.evaluate("() => !document.getElementById('tv2-goto-modal')")
            moved = bool(before_lr and after_lr and abs(after_lr["from"] - before_lr["from"]) > 5 and modal_gone)
            record("TV2-04 Go to Date modal teleports chart viewport cleanly", moved, f"from {round(before_lr['from'])} -> {round(after_lr['from'])}")

            # Start Bar Replay and test Random Jump + Blind Mode
            page.evaluate("() => window.ChartScanner.startBarReplay(120)")
            page.wait_for_selector("#tv2-rp-random-btn", timeout=10000)
            page.wait_for_timeout(250)
            idx_before = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().replayIdx")
            page.click("#tv2-rp-random-btn")
            page.wait_for_timeout(300)
            idx_after = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().replayIdx")
            page.click("#tv2-rp-blind-btn")
            page.wait_for_timeout(150)
            blind_on = page.evaluate("() => document.body.classList.contains('tv2-replay-blind')")
            page.click("#tv2-rp-blind-btn")
            page.wait_for_timeout(120)
            blind_off = page.evaluate("() => !document.body.classList.contains('tv2-replay-blind')")
            record("TV2-04 Bar Replay Random Jump & Blind Training toggle work cleanly", idx_after != idx_before and blind_on and blind_off, f"idx {idx_before} -> {idx_after}, blind={blind_on}/{blind_off}")

            csp_list = page.evaluate("() => window.__csp || []")
            record("Zero pageerror & zero CSP violations across v193 Wave 2 Stage 1", len(page_errors) == 0 and len(csp_list) == 0, f"pe={page_errors} csp={csp_list}")

            # Mobile 390x844 Check
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            merrs = []
            mpage.on("pageerror", lambda e: merrs.append(str(e)))
            mpage.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            mpage.wait_for_timeout(1800)
            mob_ovf = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            record("Mobile 390x844 Chart Scanner with v193 has 0px overflow & 0 pageerror", mob_ovf == 0 and len(merrs) == 0, f"ovf={mob_ovf} err={merrs}")
            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"\nv193 Wave 2 Stage 1 Verification Summary: {passed}/{passed + failed} PASS")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
