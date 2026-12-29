#!/usr/bin/env python3
"""
DAJAVATA v196 Hybrid Smart Chart History Extension E2E Verification Suite
Verifies:
  1) Default KR Daily (000660) loads 5Y (~1,200+ bars) & exposes 6 range buttons (3M/6M/1Y/3Y/5Y/10Y)
  2) Clicking 10Y triggers on-demand ?range=10y fetch & loads ~2,400+ bars cleanly
  3) Clicking 5Y/3Y/1Y/6M/3M zooms immediately & switching stocks resets back to fast 5Y default
  4) Weekly (1W) loads 20Y (~1,000+ bars) & Monthly (1M) loads 20Y (~240+ bars)
  5) Crypto (KRW-BTC) hides 5Y/10Y buttons & loads ~1,000 daily bars cleanly
  6) Zero pageerror, zero CSP violations & Mobile 390x844 0px overflow
"""
import argparse
import http.server
import socketserver
import subprocess
import sys
import threading
import time
import urllib.request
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


def start_local_backend():
    # Start local uvicorn on port 8001 if not already listening
    try:
        urllib.request.urlopen("http://127.0.0.1:8001/", timeout=1.5)
        return None
    except Exception:
        pass
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8001"],
        cwd=str(ROOT / "dajavata_backend"),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    deadline = time.time() + 25
    while time.time() < deadline:
        try:
            urllib.request.urlopen("http://127.0.0.1:8001/", timeout=1.5)
            return proc
        except Exception:
            time.sleep(0.5)
    proc.terminate()
    raise RuntimeError("Local uvicorn failed to boot on port 8001")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="Verify live https://dajavata.com + Render")
    args = ap.parse_args()

    httpd = None
    backend_proc = None
    if args.live:
        base_url = "https://dajavata.com"
    else:
        backend_proc = start_local_backend()
        httpd, base_url = start_local_server()
        # Use localhost so chart_scanner.js picks up http://localhost:8001 first
        base_url = base_url.replace("127.0.0.1", "localhost")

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

            # 1) Default 5Y Daily KR (000660)
            page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.candlestickSeries && Array.isArray(st.currentCandles) && st.currentCandles.length > 900;
                }""",
                timeout=40000,
            )
            page.wait_for_timeout(400)
            info_5y = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const btns = Array.from(document.querySelectorAll('#cs-day-range-group .cs-range-btn')).map(b => b.textContent.trim());
                    return { bars: st.currentCandles.length, first: st.currentCandles[0].time, last: st.currentCandles[st.currentCandles.length-1].time, btns };
                }"""
            )
            record(
                "Default KR Daily loads 5Y (~1,200+ bars) & exposes 3M/6M/1Y/3Y/5Y/10Y pills",
                info_5y["bars"] >= 1100 and info_5y["btns"] == ["3M", "6M", "1Y", "3Y", "5Y", "10Y"],
                str(info_5y),
            )

            # 2) On-demand 10Y click -> fetches ~2,400+ bars
            page.click('#cs-day-range-group button[data-range-ext="10y"]')
            page.wait_for_function(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    return st && Array.isArray(st.currentCandles) && st.currentCandles.length >= 2000;
                }""",
                timeout=35000,
            )
            page.wait_for_timeout(300)
            info_10y = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const act = document.querySelector('#cs-day-range-group .cs-range-btn.active')?.textContent.trim();
                    return { bars: st.currentCandles.length, first: st.currentCandles[0].time, act };
                }"""
            )
            record(
                "Clicking 10Y triggers on-demand 10Y fetch (~2,400+ bars) & activates 10Y pill",
                info_10y["bars"] >= 2200 and info_10y["act"] == "10Y",
                str(info_10y),
            )

            # 3) Instant 5Y zoom on loaded 10Y data & switching stock resets to fast 5Y default
            page.click('#cs-day-range-group button[data-bars="1260"]')
            page.wait_for_timeout(200)
            vr_5y = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const vr = st.chartInstance.timeScale().getVisibleLogicalRange();
                    return { span: Math.round(vr.to - vr.from), total: st.currentCandles.length };
                }"""
            )
            page.evaluate("() => window.ChartScanner.selectStock('005930')")
            page.wait_for_function(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    return st && st.currentStock && st.currentStock.code === '005930' && !st.isLoadingChart && st.currentCandles.length >= 1100 && st.currentCandles.length < 1600;
                }""",
                timeout=35000,
            )
            reset_info = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    return { code: st.currentStock.code, bars: st.currentCandles.length, ext: st.dailyRangeExt };
                }"""
            )
            record(
                "5Y instant zoom works on 10Y data & switching stock resets to fast 5Y default",
                1100 <= vr_5y["span"] <= 1400 and reset_info["bars"] >= 1100 and reset_info["bars"] < 1600 and reset_info["ext"] == "",
                f"vr5y={vr_5y}, reset={reset_info}",
            )

            # 4) Weekly 20Y (~1,000+ bars) & Monthly 20Y (~240+ bars)
            page.click('.cs-tf-pill-group button[data-tf="1W"]')
            page.wait_for_function(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    return st && st.activeTimeframe === '1W' && !st.isLoadingChart && st.currentCandles.length >= 900;
                }""",
                timeout=35000,
            )
            wk_bars = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().currentCandles.length")
            page.click('.cs-tf-pill-group button[data-tf="1M"]')
            page.wait_for_function(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    return st && st.activeTimeframe === '1M' && !st.isLoadingChart && st.currentCandles.length >= 200;
                }""",
                timeout=35000,
            )
            mo_bars = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().currentCandles.length")
            record(
                "KR Weekly loads 20Y (~1,000+ bars) & Monthly loads 20Y (~240+ bars)",
                wk_bars >= 900 and mo_bars >= 200,
                f"week={wk_bars}, month={mo_bars}",
            )

            # 5) Crypto (KRW-BTC) 1D hides 5Y/10Y buttons & loads ~1,000 daily bars
            page.goto(f"{base_url}/?view=scanner&code=KRW-BTC&tf=1D", wait_until="domcontentloaded")
            page.wait_for_function(
                """() => {
                    const cs = window.ChartScanner;
                    if (!cs || !cs.__loaded || !cs._p0TestHooks) return false;
                    const st = cs._p0TestHooks.getState();
                    return st && st.currentStock && st.currentStock.code === 'KRW-BTC' && !st.isLoadingChart && st.currentCandles.length >= 800;
                }""",
                timeout=40000,
            )
            page.wait_for_timeout(300)
            cr_info = page.evaluate(
                """() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const b10 = document.querySelector('#cs-day-range-group button[data-range-ext="10y"]');
                    const b5 = document.querySelector('#cs-day-range-group button[data-bars="1260"]');
                    return {
                        bars: st.currentCandles.length,
                        hide10: !!(b10 && getComputedStyle(b10).display === 'none'),
                        hide5: !!(b5 && getComputedStyle(b5).display === 'none'),
                    };
                }"""
            )
            record(
                "Crypto (KRW-BTC) loads ~1,000 daily bars & hides 5Y/10Y pills honestly",
                cr_info["bars"] >= 900 and cr_info["hide10"] and cr_info["hide5"],
                str(cr_info),
            )

            # 6) Zero pageerror, zero CSP violations & Mobile 390x844 0px overflow
            csp = page.evaluate("() => window.__csp || []")
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            merr = []
            mpage.on("pageerror", lambda e: merr.append(str(e)))
            mpage.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            mpage.wait_for_selector("#cs-day-range-group", timeout=30000)
            mpage.wait_for_timeout(450)
            ovf = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            record(
                "Zero pageerror, zero CSP violations & Mobile 390x844 0px overflow",
                len(page_errors) == 0 and len(csp) == 0 and len(merr) == 0 and ovf <= 1,
                f"pe={page_errors}, csp={csp}, merr={merr}, ovf={ovf}",
            )
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()
        if backend_proc:
            backend_proc.terminate()

    print(f"\nv196 Hybrid Smart Chart History Summary: {passed}/{passed + failed} PASS")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
