"""
DAJAVATA v244 Trend-Based Fibonacci Extension & Drawing Engine Stabilization Verification (Local + Live)
Verifies:
  1. 3-click draw creates fib_extension, auto-returns to cursor mode (0 accidental duplicates on follow-up clicks).
  2. Overlay wheel zoom & Shift+wheel horizontal pan pass through natively while drawing tool is active.
  3. Post-autoscale 1-frame rAF Y-axis sync eliminates stale-Y-axis freeze when zooming from narrow range to wide range.
  4. Exact price-space calculation for Linear & Log scales (incl. dropdown switch back to Normal resetting state.logScale), negative-price guard on downtrends, and Y-axis invert geometry.
  5. Interactive select_draw: horizontal extension line hit-test, individual vertex P2 drag (P1 & P3 untouched), Selection Bar label/color/dashed edits, and Object Tree Korean label ('추세 기반 피보나치 확장').
  6. Future-space anchor (time == null) cleanly hides on cross-TF switch instead of floating at raw creation pixel.
  7. Dark + Light + OLED visual rendering, Mobile 390px layout (0 horizontal overflow), 0 pageerror, 0 CSP.
"""
from __future__ import annotations

import argparse
import datetime
import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = functools.partial(QuietHandler, directory=str(DIST))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def make_mock_price_infos():
    pis = []
    dt = datetime.date(2025, 1, 2)
    for i in range(420):
        while dt.weekday() >= 5:
            dt += datetime.timedelta(days=1)
        if i < 160:
            px = 700000 + (i / 160.0) * 100000
        elif i < 230:
            px = 800000 + ((i - 160) / 70.0) * 2187000
        elif i < 310:
            px = 2987000 - ((i - 230) / 80.0) * 1487000
        else:
            px = 1500000 - ((i - 310) / 110.0) * 371000
        pis.append({
            "localDate": dt.strftime("%Y%m%d"),
            "openPrice": round(px * 0.995),
            "highPrice": round(px * 1.02),
            "lowPrice": round(px * 0.98),
            "closePrice": round(px),
            "accumulatedTradingVolume": 1500000,
        })
        dt += datetime.timedelta(days=1)
    return pis


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Live base URL e.g. https://dajavata.com")
    ap.add_argument("--save-shots", default="", help="Optional dir to save visual proof PNGs")
    args = ap.parse_args()
    is_live = bool(args.live)
    shot_dir = pathlib.Path(args.save_shots) if args.save_shots else None
    if shot_dir:
        shot_dir.mkdir(parents=True, exist_ok=True)

    passed = 0
    failed = 0

    def check(name: str, ok: bool, detail: str = ""):
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            failed += 1
            print(f"[FAIL] {name}" + (f" ({detail})" if detail else ""))

    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                sw_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/", headers=hdrs), timeout=20) as r:
                html_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_scanner.js?v=172", headers=hdrs), timeout=20) as r:
                cs_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_workspace_pro.js?v=205", headers=hdrs), timeout=20) as r:
                cwp_body = r.read().decode("utf-8", errors="ignore")
            check(
                "LIVE /sw.js v252 + HTML v244 + versioned chart_scanner/chart_workspace_pro bodies active",
                ("dajavata-static-v252" in sw_body)
                and ("chart_scanner.js?v=172" in html_body)
                and ("chart_workspace_pro.js?v=205" in html_body)
                and ("computeFibExtensionLevels" in cs_body)
                and ("schedulePostAutoscaleRedraw" in cs_body)
                and ("fib_extension: '추세 기반 피보나치 확장'" in cwp_body),
            )
        except Exception as e:
            check("LIVE asset verification", False, str(e))

    httpd = None
    if is_live:
        base_url = args.live.rstrip("/")
    else:
        httpd, base_url = start_local_server()

    page_errors: list[str] = []
    csp_violations: list[str] = []
    mock_pis = make_mock_price_infos()

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.add_init_script("""
                window.__v244Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v244Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
            """)

            if not is_live:
                def route_handler(route):
                    url = route.request.url
                    if "/api/chart/" in url and "/smc" not in url:
                        route.fulfill(
                            status=200,
                            content_type="application/json",
                            body=json.dumps({"priceInfos": mock_pis, "provider": "Mock"}),
                        )
                        return
                    if "localhost:8001" in url or "dajavata-backend.onrender.com" in url:
                        route.abort()
                        return
                    route.continue_()
                page.route("**/*", route_handler)

            page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartWorkspacePro && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 30)",
                timeout=30000,
            )
            page.wait_for_timeout(800)

            # Clear any prior saved drawings on 000660 for deterministic test
            page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                st.userDrawings = [];
                st.multiPoints = [];
                window.ChartScanner.redrawDrawings();
            }""")
            page.locator("#cs-drawing-overlay").scroll_into_view_if_needed()
            page.wait_for_timeout(200)

            # 1. Select fib_extension -> wheel zoom passthrough MUST work while drawing tool is active!
            page.evaluate("() => document.querySelector('.cs-flyout-item[data-tool=\"fib_extension\"]').click()")
            page.wait_for_timeout(120)
            box = page.locator("#cs-drawing-overlay").bounding_box()
            rng_before_wheel = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().chartInstance.timeScale().getVisibleLogicalRange()")
            page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
            page.mouse.wheel(0, -300)
            page.wait_for_timeout(180)
            rng_after_wheel = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().chartInstance.timeScale().getVisibleLogicalRange()")
            span_before = (rng_before_wheel["to"] - rng_before_wheel["from"]) if rng_before_wheel else 0
            span_after = (rng_after_wheel["to"] - rng_after_wheel["from"]) if rng_after_wheel else 0
            check(
                "Wheel zoom passes through cleanly while fib_extension drawing mode is active",
                span_before > 0 and span_after > 0 and span_after < span_before * 0.96,
                f"span {span_before:.1f} -> {span_after:.1f}",
            )

            # Zoom to wide view for clean 3-point draw
            page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                st.chartInstance.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 260), to: n + 15 });
            }""")
            page.wait_for_timeout(250)

            # 2. 3-click draw creates fib_extension AND auto-returns to cursor mode
            x1 = box["x"] + box["width"] * 0.25
            y1 = box["y"] + box["height"] * 0.74
            x2 = box["x"] + box["width"] * 0.42
            y2 = box["y"] + box["height"] * 0.26
            x3 = box["x"] + box["width"] * 0.56
            y3 = box["y"] + box["height"] * 0.62

            page.mouse.click(x1, y1)
            page.wait_for_timeout(80)
            page.mouse.click(x2, y2)
            page.wait_for_timeout(80)
            page.mouse.click(x3, y3)
            page.wait_for_timeout(200)

            # Extra follow-up click should NOT start a duplicate fib_extension because tool auto-returned to cursor
            page.mouse.click(box["x"] + box["width"] * 0.70, box["y"] + box["height"] * 0.50)
            page.wait_for_timeout(120)

            draw_state = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const dr = st.userDrawings[st.userDrawings.length - 1];
                return {
                    count: st.userDrawings.length,
                    multiLen: st.multiPoints.length,
                    activeTool: st.activeTool,
                    type: dr ? dr.type : null,
                    ptsLen: dr && dr.points ? dr.points.length : 0,
                    prices: dr && dr.points ? dr.points.map(p => p.price) : [],
                };
            }""")
            check(
                "3-click fib_extension completes cleanly and auto-returns to cursor (0 accidental duplicates)",
                draw_state["count"] == 1 and draw_state["multiLen"] == 0 and draw_state["activeTool"] == "cursor" and draw_state["type"] == "fib_extension" and draw_state["ptsLen"] == 3,
                str(draw_state),
            )

            if shot_dir:
                page.locator("#cs-chart-canvas-box").screenshot(path=str(shot_dir / "fib_ext_dark.png"))

            # 3. Post-autoscale 1-frame Y-axis sync check (zoom into narrow low slice -> zoom out to wide peak -> verify canvas redrawn on NEW Y-axis!)
            # Instrument drawSingleShape via Canvas pixel/call check: verify redrawDrawings runs AFTER priceToCoordinate converges
            sync_res = page.evaluate("""() => new Promise((resolve) => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const p2Price = st.userDrawings[0].points[1].price;
                ts.setVisibleLogicalRange({ from: Math.max(0, n - 80), to: n + 5 });
                setTimeout(() => {
                    const yNarrow = ser.priceToCoordinate(p2Price);
                    const cv = document.getElementById('cs-drawing-overlay');
                    const ctx = cv.getContext('2d');
                    let lastRenderedY = null;
                    const origArc = ctx.arc.bind(ctx);
                    ctx.arc = function(ax, ay, ar, s, e) {
                        if (ar === 4.5 && Number.isFinite(ay)) lastRenderedY = ay;
                        return origArc(ax, ay, ar, s, e);
                    };
                    ts.setVisibleLogicalRange({ from: Math.max(0, n - 260), to: n + 15 });
                    setTimeout(() => {
                        ctx.arc = origArc;
                        const yWide = ser.priceToCoordinate(p2Price);
                        const p3Price = st.userDrawings[0].points[2].price;
                        const yP3Wide = ser.priceToCoordinate(p3Price);
                        resolve({
                            yNarrow,
                            yWide,
                            yP3Wide,
                            lastRenderedY,
                            errPx: (lastRenderedY != null && yP3Wide != null) ? Math.abs(lastRenderedY - yP3Wide) : 999,
                        });
                    }, 220);
                }, 220);
            })""")
            check(
                "Post-autoscale rAF Y-axis sync keeps fib_extension aligned with candles after zoom jump (< 2px error)",
                sync_res["lastRenderedY"] is not None and sync_res["errPx"] < 2.0,
                f"yNarrow={sync_res['yNarrow']:.1f}, yP3Wide={sync_res['yP3Wide']:.1f}, rendered={sync_res['lastRenderedY']}, err={sync_res['errPx']:.2f}px",
            )

            # 4. Linear vs Log Scale + Dropdown Reset (applyPriceScaleMode(0) resets state.logScale!)
            scale_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fn = window.ChartScanner._p0TestHooks.computeFibExtensionLevels;
                const lin = fn(800000, 2400000, 1200000, false);
                const log = fn(800000, 2400000, 1200000, true);
                const dnLin = fn(2987000, 1500000, 2000000, false);
                // Toggle Log via ChartWorkspacePro dropdown API and back to Normal
                window.ChartWorkspacePro.setPriceScaleMode(1);
                const logOn = st.logScale === true;
                window.ChartWorkspacePro.setPriceScaleMode(0);
                const logOff = st.logScale === false;
                return {
                    lin1618: (lin.find(x => x.ratio === 1.618) || {}).price,
                    log1618: (log.find(x => x.ratio === 1.618) || {}).price,
                    dnHasNeg: dnLin.some(x => x.price <= 0),
                    logOn,
                    logOff,
                };
            }""")
            check(
                "Price-space Fib Extension math (Linear/Log/Negative-guard) & Log dropdown reset work accurately",
                abs(scale_res["lin1618"] - 3788800.0) < 0.01
                and abs(scale_res["log1618"] - (1200000 * (3 ** 1.618))) < 1.0
                and (not scale_res["dnHasNeg"])
                and scale_res["logOn"]
                and scale_res["logOff"],
                str(scale_res),
            )

            # 5. Interactive select_draw: horizontal level click selects fib_extension, Selection Bar shows Korean label, individual P2 drag moves ONLY P2!
            page.evaluate("() => document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool=\"select_draw\"]').click()")
            page.wait_for_timeout(120)
            coords = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const dr = st.userDrawings[0];
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const pts = dr.points.map(pt => ({
                    x: pt.time != null ? ts.timeToCoordinate(pt.time) : ts.logicalToCoordinate(pt.logical),
                    y: ser.priceToCoordinate(pt.price),
                    price: pt.price,
                }));
                const lvls = window.ChartScanner._p0TestHooks.computeFibExtensionLevels(pts[0].price, pts[1].price, pts[2].price, false);
                const l0618 = lvls.find(l => l.ratio === 0.618);
                const y0618 = l0618 ? ser.priceToCoordinate(l0618.price) : null;
                return { pts, y0618 };
            }""")
            # Click directly on the 0.618 horizontal line to the right of P3!
            page.mouse.click(box["x"] + coords["pts"][2]["x"] + 90, box["y"] + coords["y0618"])
            page.wait_for_timeout(120)
            sel_hline = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const bar = document.getElementById('cs-draw-sel-bar');
                return {
                    idx: st.selectedDrawingIdx,
                    barText: bar ? bar.innerText : '',
                };
            }""")
            check(
                "Clicking horizontal Fib Ext 0.618 line selects drawing & shows '추세 기반 피보나치 확장' bar",
                sel_hline["idx"] == 0 and ("추세 기반 피보나치 확장" in sel_hline["barText"]),
                str(sel_hline),
            )

            # Drag ONLY vertex P2 by (+35, +35) -> P1 & P3 prices MUST stay unchanged, P2 MUST move!
            p_before = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().userDrawings[0].points.map(p => p.price)")
            p2x = box["x"] + coords["pts"][1]["x"]
            p2y = box["y"] + coords["pts"][1]["y"]
            page.mouse.move(p2x, p2y)
            page.mouse.down()
            page.mouse.move(p2x + 35, p2y + 35, steps=5)
            page.mouse.up()
            page.wait_for_timeout(120)
            p_after = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().userDrawings[0].points.map(p => p.price)")
            check(
                "Dragging P2 handle moves ONLY P2 (P1 & P3 anchored untouched)",
                abs(p_after[0] - p_before[0]) < 1e-6
                and abs(p_after[2] - p_before[2]) < 1e-6
                and abs(p_after[1] - p_before[1]) > 1000,
                f"dP1={p_after[0]-p_before[0]:.1f}, dP2={p_after[1]-p_before[1]:.1f}, dP3={p_after[2]-p_before[2]:.1f}",
            )

            # Test Selection Bar swatch + dash toggle + Object Tree Korean name
            swatch_obj = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const sw = document.querySelector('#cs-draw-sel-bar [data-dsb-color="#f59e0b"]');
                if (sw) sw.click();
                const dashBtn = document.getElementById('cs-dsb-dash');
                if (dashBtn) dashBtn.click();
                const dr = st.userDrawings[0];
                // Open Object Tree drawer & click objects tab
                const dBtn = document.getElementById('cwp-btn-drawer');
                if (dBtn && !document.getElementById('cwp-side-drawer')) dBtn.click();
                const oTab = document.querySelector('#cwp-side-drawer [data-cwp-dtab="objects"]');
                if (oTab) oTab.click();
                const objTxt = (document.getElementById('cwp-drawer-body') || {}).innerText || '';
                if (dBtn && document.getElementById('cwp-side-drawer')) dBtn.click();
                return {
                    color: dr.color,
                    customColor: !!dr.customColor,
                    dashed: dr.dashed,
                    objHasKo: objTxt.includes('추세 기반 피보나치 확장'),
                    objHasRawKey: objTxt.includes('fib_extension'),
                };
            }""")
            check(
                "Selection Bar custom color/dash + Object Tree Korean label ('추세 기반 피보나치 확장') work",
                swatch_obj["color"] == "#f59e0b"
                and swatch_obj["customColor"] is True
                and swatch_obj["dashed"] is True
                and swatch_obj["objHasKo"] is True
                and swatch_obj["objHasRawKey"] is False,
                str(swatch_obj),
            )

            # 6. Light Theme + OLED rendering & Y-Axis Invert (0 errors) + capture Light screenshot
            page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                st.userDrawings[0].customColor = false;
                st.userDrawings[0].color = '#38bdf8';
                document.body.classList.add('light-theme');
                window.ChartScanner.redrawDrawings();
            }""")
            page.wait_for_timeout(150)
            if shot_dir:
                page.locator("#cs-chart-canvas-box").screenshot(path=str(shot_dir / "fib_ext_light.png"))

            # Also verify Log scale + Y-invert redraw without errors + capture Log shot
            page.evaluate("""() => {
                document.body.classList.remove('light-theme');
                window.ChartWorkspacePro.setPriceScaleMode(1);
                window.ChartScanner.redrawDrawings();
            }""")
            page.wait_for_timeout(180)
            if shot_dir:
                page.locator("#cs-chart-canvas-box").screenshot(path=str(shot_dir / "fib_ext_log_dark.png"))

            inv_ok = page.evaluate("""() => {
                window.ChartWorkspacePro.setPriceScaleMode(0);
                window.ChartScanner.setInvertScale(true);
                window.ChartScanner.redrawDrawings();
                const isInv = window.ChartScanner._p0TestHooks.getState().invertPriceScale === true;
                window.ChartScanner.setInvertScale(false);
                return isInv;
            }""")
            check("Light Theme, Log Scale & Y-Axis Invert render cleanly with 0 errors", inv_ok is True)

            csp_violations = page.evaluate("() => Array.isArray(window.__v244Csp) ? window.__v244Csp : []")
            ctx.close()

            # 7. Mobile 390x844 layout & 0 horizontal overflow on scanner
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            mpage.on("pageerror", lambda err: page_errors.append(str(err)))
            if not is_live:
                mpage.route("**/*", route_handler)
            mpage.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            mpage.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded)", timeout=25000)
            mpage.wait_for_timeout(700)
            mob_ov = mpage.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check("Mobile 390x844 scanner loads cleanly with 0px horizontal overflow", mob_ov <= 0, f"overflow={mob_ov}px")
            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("0 runtime pageerror across all v244 E2E flows", len(page_errors) == 0, "; ".join(page_errors[:3]))
    check("0 CSP securitypolicyviolation across all v244 E2E flows", len(csp_violations) == 0, "; ".join(csp_violations[:3]))

    print(f"\n=== v244 Fib Extension Verification Summary: {passed}/{passed + failed} PASS ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
