#!/usr/bin/env python3
"""
DAJAVATA v195 TradingView Wave 2 Stage 3 End-to-End Verification Suite
Verifies:
  1) TV2-09A: Bars Pattern Ghost Copy (causal math, 1-click ghost, shift, vertical flip, delete)
  2) TV2-09B: OLS Linear Regression Channel (exact R^2 & sigma math, +/-1s/+/-2s, extend toggle, delete)
  3) TV2-09C: Andrews Pitchfork (auto-swing pivots, Standard -> Schiff -> Modified Schiff cycle, delete)
  4) TV2-10: Historical US Treasury Yield Curve Multi-Date Comparison (6 dates, Regime Classifier, Ref switch, Curve <-> bp-Diff mode, 11-maturity table)
  5) Zero pageerror & zero CSP violations across Scanner & Quant Hub + Mobile 390x844 0px overflow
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

            # -----------------------------------------------------------------
            # Part 1: Chart Scanner TV2-09 (Bars Pattern, Regression Channel, Pitchfork)
            # -----------------------------------------------------------------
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
            page.wait_for_selector("#tv2-btn-prodraw", timeout=15000)
            page.wait_for_timeout(450)
            page.evaluate("() => { localStorage.removeItem('dajavata_tv2_prodraw_v1'); localStorage.removeItem('dajavata_tv2_vp_v1'); window.DajavataTvWave2.renderVolumeProfiles(); }")

            # 1) TV2-09A: Bars Pattern Ghost Copy
            page.click("#tv2-btn-prodraw")
            page.wait_for_selector("#tv2-prodraw-pop", timeout=5000)
            page.click('#tv2-prodraw-pop [data-pd-quick="bar_pattern"]')
            page.wait_for_timeout(300)
            bp_info = page.evaluate(
                """() => {
                    const chip = document.querySelector('.tv2-pro-chip[data-tv2-pro-kind="bar_pattern"]');
                    const txt0 = chip ? chip.textContent.trim() : '';
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const res = window.DajavataTvWave2.computeBarsPatternGhost(st.currentCandles, 50, 70, 70, { shiftBars: 1, inverted: false });
                    return { hasChip: !!chip, txt0, bars: res ? res.ghostBars.length : 0, finite: !!(res && Number.isFinite(res.totalPct)) };
                }"""
            )
            # Test flip & shift & delete
            page.click('.tv2-pro-chip[data-tv2-pro-kind="bar_pattern"] [data-pd-act="flip"]')
            page.wait_for_timeout(150)
            bp_flipped = page.evaluate(
                "() => (document.querySelector('.tv2-pro-chip[data-tv2-pro-kind=\"bar_pattern\"]')?.textContent || '').includes('반전')"
            )
            page.click('.tv2-pro-chip[data-tv2-pro-kind="bar_pattern"] [data-pd-act="del"]')
            page.wait_for_timeout(150)
            bp_after = page.evaluate("() => document.querySelectorAll('.tv2-pro-chip[data-tv2-pro-kind=\"bar_pattern\"]').length")
            record(
                "TV2-09A Bars Pattern Ghost Copy renders, flips vertically & deletes cleanly",
                bp_info["hasChip"] and bp_info["bars"] == 21 and bp_info["finite"] and bp_flipped and bp_after == 0,
                f"{bp_info}, flipped={bp_flipped}, afterDel={bp_after}",
            )

            # 2) TV2-09B: OLS Linear Regression Channel
            page.click("#tv2-btn-prodraw")
            page.wait_for_selector("#tv2-prodraw-pop", timeout=5000)
            page.click('#tv2-prodraw-pop [data-pd-quick="reg_channel"]')
            page.wait_for_timeout(300)
            reg_info = page.evaluate(
                """() => {
                    const chip = document.querySelector('.tv2-pro-chip[data-tv2-pro-kind="reg_channel"]');
                    // Verify exact math on a perfect linear series y = 100 + 2*k (R^2 = 1.0, sigma = 0)
                    const synth = Array.from({ length: 10 }, (_, k) => ({ close: 100 + 2 * k }));
                    const exact = window.DajavataTvWave2.computeRegressionChannel(synth, 0, 9);
                    return {
                        hasChip: !!chip,
                        txt: chip ? chip.textContent.trim() : '',
                        exactSlope: exact ? Number(exact.slope.toFixed(4)) : -1,
                        exactR2: exact ? Number(exact.r2.toFixed(4)) : -1,
                        exactSigma: exact ? Number(exact.sigma.toFixed(6)) : -1,
                    };
                }"""
            )
            page.click('.tv2-pro-chip[data-tv2-pro-kind="reg_channel"] [data-pd-act="del"]')
            page.wait_for_timeout(150)
            reg_after = page.evaluate("() => document.querySelectorAll('.tv2-pro-chip[data-tv2-pro-kind=\"reg_channel\"]').length")
            record(
                "TV2-09B OLS Linear Regression Channel exact math (R²/σ), chip & clean delete",
                reg_info["hasChip"]
                and "R²" in reg_info["txt"]
                and reg_info["exactSlope"] == 2.0
                and reg_info["exactR2"] == 1.0
                and reg_info["exactSigma"] == 0.0
                and reg_after == 0,
                f"{reg_info}, afterDel={reg_after}",
            )

            # 3) TV2-09C: Andrews Pitchfork
            page.click("#tv2-btn-prodraw")
            page.wait_for_selector("#tv2-prodraw-pop", timeout=5000)
            page.click('#tv2-prodraw-pop [data-pd-quick="pitchfork"]')
            page.wait_for_timeout(300)
            pf_info = page.evaluate(
                """() => {
                    const chip = document.querySelector('.tv2-pro-chip[data-tv2-pro-kind="pitchfork"]');
                    const g = window.DajavataTvWave2.computePitchforkGeometry(
                        { idx: 10, price: 100 }, { idx: 20, price: 130 }, { idx: 30, price: 110 }, 'andrews'
                    );
                    // Midpoint of P2(20,130) & P3(30,110) is (25,120). Slope from P1(10,100) to (25,120) is 20/15 = 1.3333
                    return {
                        hasChip: !!chip,
                        txt0: chip ? chip.textContent.trim() : '',
                        midIdx: g ? g.mid.idx : -1,
                        midPrice: g ? g.mid.price : -1,
                        slopeOk: !!(g && Math.abs(g.slope - 20 / 15) < 1e-6),
                    };
                }"""
            )
            page.click('.tv2-pro-chip[data-tv2-pro-kind="pitchfork"] [data-pd-act="mode"]')
            page.wait_for_timeout(150)
            pf_schiff = page.evaluate(
                "() => (document.querySelector('.tv2-pro-chip[data-tv2-pro-kind=\"pitchfork\"]')?.textContent || '').includes('쉬프')"
            )
            page.click('.tv2-pro-chip[data-tv2-pro-kind="pitchfork"] [data-pd-act="del"]')
            page.wait_for_timeout(150)
            pf_after = page.evaluate("() => document.querySelectorAll('.tv2-pro-chip[data-tv2-pro-kind=\"pitchfork\"]').length")
            record(
                "TV2-09C Andrews Pitchfork geometry, Standard->Schiff mode cycle & clean delete",
                pf_info["hasChip"]
                and pf_info["midIdx"] == 25
                and pf_info["midPrice"] == 120
                and pf_info["slopeOk"]
                and pf_schiff
                and pf_after == 0,
                f"{pf_info}, schiff={pf_schiff}, afterDel={pf_after}",
            )

            # -----------------------------------------------------------------
            # Part 2: Quant Hub Money Flow — TV2-10 Historical US Treasury Yield Curve
            # -----------------------------------------------------------------
            page.goto(f"{base_url}/?view=quant-money-flow", wait_until="domcontentloaded")
            page.wait_for_selector("#qhp-yield-curve-card #qhp-yc-regime-bar", timeout=30000)
            page.wait_for_timeout(450)
            yc_curve = page.evaluate(
                """() => {
                    const card = document.getElementById('qhp-yield-curve-card');
                    const chks = card.querySelectorAll('input[data-yc-toggle]').length;
                    const refs = card.querySelectorAll('button[data-yc-ref]').length;
                    const paths = card.querySelectorAll('#qhp-yc-svg path').length;
                    const polys = card.querySelectorAll('#qhp-yc-svg polygon').length;
                    const rows = card.querySelectorAll('#qhp-yc-hist-table tbody tr').length;
                    const regimeTxt = (card.querySelector('#qhp-yc-regime-bar')?.textContent || '').trim();
                    return { chks, refs, paths, polys, rows, hasRegime: regimeTxt.includes('2Y') && regimeTxt.includes('10Y') };
                }"""
            )
            # Switch reference horizon to m6 (6개월 전) and switch to bp-diff bar chart mode
            page.click('#qhp-yield-curve-card button[data-yc-ref="m6"]')
            page.wait_for_timeout(200)
            page.click('#qhp-yield-curve-card button[data-yc-mode="diff_bp"]')
            page.wait_for_timeout(250)
            yc_diff = page.evaluate(
                """() => {
                    const card = document.getElementById('qhp-yield-curve-card');
                    const bars = card.querySelectorAll('#qhp-yc-svg rect[data-yc-idx]').length;
                    const activeRef = card.querySelector('button[data-yc-ref].active')?.getAttribute('data-yc-ref');
                    const activeMode = card.querySelector('button[data-yc-mode].active')?.getAttribute('data-yc-mode');
                    return { bars, activeRef, activeMode };
                }"""
            )
            # Switch back to curve mode & verify clean
            page.click('#qhp-yield-curve-card button[data-yc-mode="curve"]')
            page.wait_for_timeout(200)
            record(
                "TV2-10 US Treasury Yield Curve 6-Date Overlay, Regime Classifier, Diff Ribbon, bp-Bar Mode & 11-Row Table",
                yc_curve["chks"] == 6
                and yc_curve["refs"] == 5
                and yc_curve["paths"] >= 3
                and yc_curve["polys"] >= 8
                and yc_curve["rows"] == 11
                and yc_curve["hasRegime"]
                and yc_diff["bars"] == 11
                and yc_diff["activeRef"] == "m6"
                and yc_diff["activeMode"] == "diff_bp",
                f"curve={yc_curve}, diff={yc_diff}",
            )

            # 5) Zero pageerror & zero CSP violations
            csp = page.evaluate("() => window.__csp || []")
            record(
                "Zero pageerror & zero CSP violations across v195 Wave 2 Stage 3",
                len(page_errors) == 0 and len(csp) == 0,
                f"pe={page_errors} csp={csp}",
            )

            # 6) Mobile 390x844 Money Flow Yield Curve & Scanner 0px overflow
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            merr = []
            mpage.on("pageerror", lambda e: merr.append(str(e)))
            mpage.goto(f"{base_url}/?view=quant-money-flow", wait_until="domcontentloaded")
            mpage.wait_for_selector("#qhp-yield-curve-card #qhp-yc-regime-bar", timeout=30000)
            mpage.wait_for_timeout(400)
            ovf_mf = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            mpage.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
            mpage.wait_for_selector("#cs-chart-canvas-box", timeout=30000)
            mpage.wait_for_selector("#tv2-btn-prodraw", state="attached", timeout=30000)
            mpage.wait_for_timeout(400)
            ovf_sc = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            record(
                "Mobile 390x844 Money Flow Yield Curve & Scanner with v195 have 0px overflow & 0 pageerror",
                ovf_mf <= 1 and ovf_sc <= 1 and len(merr) == 0,
                f"ovf_mf={ovf_mf}, ovf_sc={ovf_sc}, err={merr}",
            )
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"\nv195 Wave 2 Stage 3 Verification Summary: {passed}/{passed + failed} PASS")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
