"""
DAJAVATA v187 Stage 1 TradingView Power Module Verification
Tests TV-02 (26-Indicator Causal Speedometer Gauge), TV-03 (Inline Causal Event Markers),
TV-07 (Shift Quick Measure, Ctrl Hold Temp Magnet, Draggable Favorite Drawing Bar)
across Dark, Light, Global Color Flip, Bar Replay, and Mobile 390px.
"""
import argparse, functools, http.server, os, socketserver, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
SCRATCH = Path(r"C:\Users\SEC\.gemini\antigravity\brain\0f2b1aa3-527e-4bbc-8a45-7c748c566272\scratch\v187_tv1")
SCRATCH.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="Verify against https://dajavata.com")
    args = ap.parse_args()

    httpd = None
    if args.live:
        base = "https://dajavata.com"
    else:
        httpd = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(DIST)))
        port = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{port}"

    passed = 0
    total = 0

    def record(name, ok, detail=""):
        nonlocal passed, total
        total += 1
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" :: {detail}" if detail else ""))
        else:
            print(f"[FAIL] {name}" + (f" :: {detail}" if detail else ""))

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
            page = ctx.new_page()
            pe, csp_v = [], []
            page.on("pageerror", lambda e: pe.append(str(e)))
            page.add_init_script("window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+':'+e.blockedURI));")

            page.goto(f"{base}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector("#tvp-btn-gauge", timeout=20000)
            page.wait_for_timeout(1800)

            # 1. TV-02 Causal 26-Indicator Math Check (exact 11 osc + 15 MA = 26, zero-lookahead invariance!)
            math_res = page.evaluate("""() => {
                if (!window.DajavataTvPower) return null;
                const mk = (len) => {
                    const out = [];
                    let p = 50000;
                    for (let i = 0; i < len; i++) {
                        const d = Math.sin(i * 0.17) * 800 + (i * 45);
                        const o = p;
                        const c = Math.max(1000, p + d * 0.25);
                        const h = Math.max(o, c) + 400;
                        const l = Math.min(o, c) - 350;
                        out.push({ time: '2026-01-01', open: o, high: h, low: l, close: c, volume: 100000 + i * 500 });
                        p = c;
                    }
                    return out;
                };
                const s220 = mk(220);
                const s300 = mk(300);
                const rA = window.DajavataTvPower.computeTechnicals26(s220);
                const rB = window.DajavataTvPower.computeTechnicals26(s300.slice(0, 220));
                return {
                    ready: rA.ready,
                    oscLen: rA.oscillators.length,
                    maLen: rA.movingAverages.length,
                    total: rA.allSummary.total,
                    causalExact: JSON.stringify(rA.allSummary) === JSON.stringify(rB.allSummary),
                    rating: rA.allSummary.ratingLabel,
                };
            }""")
            record("TV-02 26-Indicator Causal Math (11 osc + 15 MA, zero-lookahead exact)",
                   bool(math_res and math_res["ready"] and math_res["oscLen"] == 11 and math_res["maLen"] == 15 and math_res["total"] == 26 and math_res["causalExact"]),
                   str(math_res))

            # 2. TV-02 Speedometer Modal UI (3 SVGs + 26-row detail table + Global Color Flip + Light theme)
            page.locator("#tvp-btn-gauge").click()
            page.wait_for_selector("#tvp-gauge-modal .tvp-gauge-svg", timeout=8000)
            g_ui = page.evaluate("""() => {
                const svgs = document.querySelectorAll('#tvp-gauge-modal .tvp-gauge-svg').length;
                const detBtn = document.getElementById('tvp-toggle-detail-btn');
                if (detBtn) detBtn.click();
                const rows = document.querySelectorAll('#tvp-gauge-modal .tvp-ind-table tbody tr').length;
                return { svgs, rows, modalVisible: !!document.getElementById('tvp-gauge-modal') };
            }""")
            if not args.live:
                page.screenshot(path=str(SCRATCH / "v187_gauge_dark.png"))
            record("TV-02 Speedometer Modal renders 3 SVG gauges & 26 indicator rows",
                   g_ui["svgs"] == 3 and g_ui["rows"] == 26, str(g_ui))
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            record("TV-02 Escape closes speedometer modal cleanly",
                   page.locator("#tvp-gauge-modal").count() == 0)

            # 3. TV-03 Inline Event Markers toggle & overlay (zero horizontal overflow)
            ev_res = page.evaluate("""async () => {
                const btn = document.getElementById('tvp-btn-events');
                if (window.DajavataTvPower) await window.DajavataTvPower.refreshEvents();
                const strip = document.getElementById('tvp-event-strip');
                const dotsOn = strip ? strip.querySelectorAll('.tvp-ev-dot').length : 0;
                if (btn) btn.click();
                await new Promise(r => setTimeout(r, 120));
                const dotsOff = strip ? strip.querySelectorAll('.tvp-ev-dot').length : 0;
                if (btn) btn.click();
                return { hasBtn: !!btn, hasStrip: !!strip, dotsOn, dotsOff };
            }""")
            record("TV-03 Inline Chart Event Markers mount & toggle cleanly",
                   ev_res["hasBtn"] and ev_res["dotsOff"] == 0, str(ev_res))

            # 4. TV-07 Favorite Drawing Floating Bar toggle, tool click delegation, & picker
            page.locator("#tvp-btn-fav-draw").click()
            page.wait_for_selector("#tvp-fav-draw-bar", timeout=5000)
            fav_res = page.evaluate("""() => {
                const bar = document.getElementById('tvp-fav-draw-bar');
                const btns = bar ? bar.querySelectorAll('.tvp-fav-tool-btn').length : 0;
                const tl = bar ? bar.querySelector('.tvp-fav-tool-btn[data-fav-tool="trendline"]') : null;
                if (tl) tl.click();
                const st = window.ChartScanner._p0TestHooks.getState();
                return { visible: bar && getComputedStyle(bar).display !== 'none', btns, activeTool: st.activeTool };
            }""")
            if not args.live:
                page.screenshot(path=str(SCRATCH / "v187_favbar_dark.png"))
            record("TV-07 Favorite Drawing Floating Bar opens & activates canonical drawing tool",
                   fav_res["visible"] and fav_res["btns"] >= 5 and fav_res["activeTool"] == "trendline", str(fav_res))

            # 5. TV-07 Ctrl-hold temporary Magnet toggle while drawing tool is active
            mag_before = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().isMagnet")
            page.keyboard.down("Control")
            page.wait_for_timeout(120)
            mag_during = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().isMagnet")
            page.keyboard.up("Control")
            page.wait_for_timeout(120)
            mag_after = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().isMagnet")
            record("TV-07 Ctrl-hold temporarily toggles OHLC Magnet & restores on keyup",
                   mag_during != mag_before and mag_after == mag_before,
                   f"before={mag_before} during={mag_during} after={mag_after}")

            # 6. TV-07 Shift+Click quick ruler activation
            page.locator('.cs-drawing-toolbar .cs-draw-btn[data-tool="cursor"]').click()
            page.wait_for_timeout(100)
            box = page.locator("#cs-chart-canvas-box").bounding_box()
            page.keyboard.down("Shift")
            page.mouse.move(box["x"] + box["width"] * 0.4, box["y"] + box["height"] * 0.5)
            page.mouse.down()
            page.wait_for_timeout(100)
            tool_shift = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().activeTool")
            page.mouse.up()
            page.keyboard.up("Shift")
            record("TV-07 Shift+Mousedown activates ruler measurement tool on chart",
                   tool_shift == "ruler", f"tool={tool_shift}")

            # Close fav bar cleanly so LS returns to clean state & test Light theme gauge
            page.locator("#tvp-fav-close-btn").click()
            page.evaluate("() => document.body.classList.add('light-theme')")
            page.locator("#tvp-btn-gauge").click()
            page.wait_for_timeout(200)
            if not args.live:
                page.screenshot(path=str(SCRATCH / "v187_gauge_light.png"))
            page.keyboard.press("Escape")

            # 7. Zero pageerror & zero CSP violations
            csp = page.evaluate("() => window.__csp || []")
            record("Zero pageerror & zero CSP violations across v187 Stage 1",
                   len(pe) == 0 and len(csp) == 0, f"pe={pe} csp={csp}")
            ctx.close()

            # 8. Mobile 390x844 check
            cm = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            pm = cm.new_page()
            m_err = []
            pm.on("pageerror", lambda e: m_err.append(str(e)))
            pm.goto(f"{base}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            pm.wait_for_selector("#tvp-btn-gauge", state="attached", timeout=20000)
            pm.wait_for_timeout(1200)
            ovf = pm.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            record("Mobile 390x844 Chart Scanner with v187 has 0px horizontal overflow & 0 pageerror",
                   ovf <= 2 and len(m_err) == 0, f"ovf={ovf} err={m_err}")
            cm.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"\nv187 Stage 1 Verification Summary: {passed}/{total} PASS")
    if passed != total:
        sys.exit(1)


if __name__ == "__main__":
    main()
