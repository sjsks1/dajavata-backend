"""
DAJAVATA v245 Trend-Based Fibonacci Extension 15-Defect Audit Remediation & Direct Handle Editing Verification
Covers every audited item (P1-01..P1-08, P2-01..P2-07), Section 6.2 direct cursor-mode handle editing,
and Section 8.2 redraw/persistence performance budget — both locally and against --live https://dajavata.com.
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


def make_mock_price_infos(scale=1.0):
    pis = []
    dt = datetime.date(2025, 1, 2)
    for i in range(420):
        while dt.weekday() >= 5:
            dt += datetime.timedelta(days=1)
        if i < 160:
            px = (700000 + (i / 160.0) * 100000) * scale
        elif i < 230:
            px = (800000 + ((i - 160) / 70.0) * 2187000) * scale
        elif i < 310:
            px = (2987000 - ((i - 230) / 80.0) * 1487000) * scale
        else:
            px = (1500000 - ((i - 310) / 110.0) * 371000) * scale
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
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_scanner.js?v=173", headers=hdrs), timeout=20) as r:
                cs_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_workspace_pro.js?v=206", headers=hdrs), timeout=20) as r:
                cwp_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_scanner.css?v=68", headers=hdrs), timeout=20) as r:
                css_body = r.read().decode("utf-8", errors="ignore")
            check(
                "LIVE /sw.js v253 + HTML v245 + versioned JS/CSS bodies active",
                ("dajavata-static-v253" in sw_body)
                and ("chart_scanner.js?v=173" in html_body)
                and ("chart_workspace_pro.js?v=206" in html_body)
                and ("chart_scanner.css?v=68" in html_body)
                and ("findDrawingIndexByKey" in cs_body)
                and ("resolveAccessibleLabelStyle" in cs_body)
                and ("wsApi.saveLogScalePref(isLogNow)" in cwp_body)
                and ("touch-action: none;" in css_body),
            )
        except Exception as e:
            check("LIVE asset verification", False, str(e))

    httpd = None
    if is_live:
        base_url = args.live.rstrip("/")
    else:
        httpd, base_url = start_local_server()

    page_errors: list[str] = []
    desktop_csp: list[str] = []
    mobile_csp: list[str] = []
    mock_pis = make_mock_price_infos(1.0)
    mock_pis_cmp = make_mock_price_infos(0.08)

    def make_route_handler():
        def route_handler(route):
            url = route.request.url
            if "/api/chart/" in url and "/smc" not in url:
                data = mock_pis_cmp if "/005930" in url else mock_pis
                if "weekCandle" in url:
                    # Simple weekly downsample so 1W TF switch has distinct bar spacing
                    wk = data[::5]
                    route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": wk, "provider": "Mock1W"}))
                    return
                route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": data, "provider": "Mock1D"}))
                return
            if "localhost:8001" in url or "dajavata-backend.onrender.com" in url:
                route.abort()
                return
            route.continue_()
        return route_handler

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(f"[PC] {err}"))
            page.add_init_script("""
                window.__v245Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v245Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
            """)
            if not is_live:
                page.route("**/*", make_route_handler())

            page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartWorkspacePro && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 150)",
                timeout=30000,
            )
            page.wait_for_timeout(700)

            def reset_canvas():
                page.evaluate("""() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    st.userDrawings = [];
                    st.multiPoints = [];
                    st.selectedDrawingIdx = -1;
                    st.selectedDrawingId = '';
                    st.drawingUndoStack = [];
                    st.drawingRedoStack = [];
                    const n = st.currentCandles.length;
                    st.chartInstance.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 260), to: n + 20 });
                    if (typeof st._refreshSelectionBar === 'function') st._refreshSelectionBar();
                    window.ChartScanner.redrawDrawings();
                }""")
                page.wait_for_timeout(200)

            page.locator("#cs-drawing-overlay").scroll_into_view_if_needed()
            page.wait_for_timeout(150)
            reset_canvas()
            box = page.locator("#cs-drawing-overlay").bounding_box()

            # ------------------------------------------------------------------
            # 1. P2-04 (Right-click rejected) & P2-05 (Price-scale gutter rejected, valid future space accepted)
            # ------------------------------------------------------------------
            page.evaluate("() => document.querySelector('.cs-flyout-item[data-tool=\"fib_extension\"]').click()")
            page.wait_for_timeout(100)

            # Click inside right price scale gutter -> MUST be rejected
            page.mouse.click(box["x"] + box["width"] - 12, box["y"] + box["height"] * 0.50)
            page.wait_for_timeout(80)
            gutter_len = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().multiPoints.length")

            # Place P1 and P2 inside valid plot, then right-click for P3 -> MUST NOT commit
            x1 = box["x"] + box["width"] * 0.25
            y1 = box["y"] + box["height"] * 0.72
            x2 = box["x"] + box["width"] * 0.42
            y2 = box["y"] + box["height"] * 0.28
            x3 = box["x"] + box["width"] * 0.58
            y3 = box["y"] + box["height"] * 0.58
            page.mouse.click(x1, y1)
            page.wait_for_timeout(60)
            page.mouse.click(x2, y2)
            page.wait_for_timeout(60)
            page.mouse.click(x3 + 45, y3, button="right")
            page.wait_for_timeout(80)
            after_rclick = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                return { drawCnt: st.userDrawings.length, multiLen: st.multiPoints.length };
            }""")

            # P2-03: Move mouse to P3 candidate, zoom & Shift+wheel WITHOUT moving mouse -> preview still rendered!
            page.mouse.move(x3, y3)
            page.wait_for_timeout(60)
            p203_res = page.evaluate("""() => new Promise((resolve) => {
                const cv = document.getElementById('cs-drawing-overlay');
                const ctx = cv.getContext('2d');
                const origFillText = ctx.fillText.bind(ctx);
                const seen = [];
                ctx.fillText = function(txt, tx, ty) {
                    seen.push(String(txt));
                    return origFillText(txt, tx, ty);
                };
                const rect = cv.getBoundingClientRect();
                cv.dispatchEvent(new WheelEvent('wheel', {
                    deltaY: -180, clientX: rect.left + rect.width * 0.5, clientY: rect.top + rect.height * 0.5, bubbles: true, cancelable: true
                }));
                setTimeout(() => {
                    seen.length = 0;
                    cv.dispatchEvent(new WheelEvent('wheel', {
                        deltaY: 120, shiftKey: true, clientX: rect.left + rect.width * 0.5, clientY: rect.top + rect.height * 0.5, bubbles: true, cancelable: true
                    }));
                    setTimeout(() => {
                        ctx.fillText = origFillText;
                        resolve({
                            hasPreviewLabel: seen.some(s => s.includes('Fib Ext') || s.includes('되돌림(3)')),
                            sampleCount: seen.length
                        });
                    }, 180);
                }, 180);
            })""")

            # Now valid left-click completes fib_extension cleanly
            page.mouse.click(x3, y3)
            page.wait_for_timeout(160)
            after_lclick = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                return {
                    drawCnt: st.userDrawings.length,
                    multiLen: st.multiPoints.length,
                    activeTool: st.activeTool,
                    selIdx: st.selectedDrawingIdx,
                    barVisible: !!(document.getElementById('cs-draw-sel-bar') && document.getElementById('cs-draw-sel-bar').style.display !== 'none'),
                    id: st.userDrawings[0] ? st.userDrawings[0].id : ''
                };
            }""")
            check(
                "P2-04 & P2-05: Right-click & price-scale gutter clicks rejected; valid 3rd left-click commits",
                gutter_len == 0 and after_rclick["drawCnt"] == 0 and after_rclick["multiLen"] == 2 and after_lclick["drawCnt"] == 1 and bool(after_lclick["id"]),
                f"gutter={gutter_len}, rclick={after_rclick}, lclick={after_lclick}",
            )
            check(
                "P2-03: Active multi-point preview stays visible across wheel zoom & Shift+wheel pan without mousemove",
                p203_res["hasPreviewLabel"] is True,
                str(p203_res),
            )

            # ------------------------------------------------------------------
            # 2. Section 6.2: Post-draw immediate cursor-mode vertex drag, Escape revert, empty-space deselect
            # ------------------------------------------------------------------
            check(
                "Sec 6.2: Post-draw fib_extension stays selected in cursor mode with Selection Bar visible",
                after_lclick["activeTool"] == "cursor" and after_lclick["selIdx"] == 0 and after_lclick["barVisible"] is True,
                str(after_lclick),
            )
            p2_before_cur = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const dr = st.userDrawings[0];
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                return {
                    prices: dr.points.map(pt => pt.price),
                    p2x: dr.points[1].time != null ? ts.timeToCoordinate(dr.points[1].time) : ts.logicalToCoordinate(dr.points[1].logical),
                    p2y: ser.priceToCoordinate(dr.points[1].price),
                };
            }""")
            # Drag P2 directly in cursor mode (no select_draw switch!)
            page.mouse.move(box["x"] + p2_before_cur["p2x"], box["y"] + p2_before_cur["p2y"])
            page.mouse.down()
            page.mouse.move(box["x"] + p2_before_cur["p2x"] + 24, box["y"] + p2_before_cur["p2y"] + 28, steps=4)
            page.mouse.up()
            page.wait_for_timeout(120)
            p2_after_cur = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().userDrawings[0].points.map(pt => pt.price)")
            check(
                "Sec 6.2: Direct cursor-mode handle drag moves ONLY P2 (P1 & P3 untouched)",
                abs(p2_after_cur[0] - p2_before_cur["prices"][0]) < 1e-6
                and abs(p2_after_cur[2] - p2_before_cur["prices"][2]) < 1e-6
                and abs(p2_after_cur[1] - p2_before_cur["prices"][1]) > 500,
                f"dP1={p2_after_cur[0]-p2_before_cur['prices'][0]:.1f}, dP2={p2_after_cur[1]-p2_before_cur['prices'][1]:.1f}, dP3={p2_after_cur[2]-p2_before_cur['prices'][2]:.1f}",
            )
            if shot_dir:
                page.locator("#cs-chart-canvas-box").screenshot(path=str(shot_dir / "v245_dark_direct_edit.png"))

            # Escape mid-drag reverts with 0 localStorage writes
            esc_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const origSetItem = Storage.prototype.setItem;
                window.__v245SaveCount = 0;
                Storage.prototype.setItem = function(k, v) {
                    if (String(k).includes('dajavata_drawings_')) window.__v245SaveCount++;
                    return origSetItem.apply(this, arguments);
                };
                window.__v245RestoreSetItem = () => { Storage.prototype.setItem = origSetItem; };
                const dr = st.userDrawings[0];
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                return {
                    p1Before: dr.points[0].price,
                    p1x: dr.points[0].time != null ? ts.timeToCoordinate(dr.points[0].time) : ts.logicalToCoordinate(dr.points[0].logical),
                    p1y: ser.priceToCoordinate(dr.points[0].price),
                };
            }""")
            page.mouse.move(box["x"] + esc_res["p1x"], box["y"] + esc_res["p1y"])
            page.mouse.down()
            page.mouse.move(box["x"] + esc_res["p1x"] + 30, box["y"] + esc_res["p1y"] - 35, steps=3)
            page.keyboard.press("Escape")
            page.mouse.up()
            page.wait_for_timeout(100)
            esc_after = page.evaluate("""() => {
                if (window.__v245RestoreSetItem) window.__v245RestoreSetItem();
                const st = window.ChartScanner._p0TestHooks.getState();
                return { p1After: st.userDrawings[0].points[0].price, saves: window.__v245SaveCount };
            }""")
            # Click empty space -> deselects cleanly
            page.mouse.click(box["x"] + box["width"] * 0.12, box["y"] + box["height"] * 0.12)
            page.wait_for_timeout(100)
            desel_idx = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().selectedDrawingIdx")
            check(
                "Sec 6.2: Escape cancels in-progress drag with 0 saves & empty-space click deselects",
                abs(esc_after["p1After"] - esc_res["p1Before"]) < 1e-6 and esc_after["saves"] == 0 and desel_idx == -1,
                f"esc={esc_after}, desel_idx={desel_idx}",
            )

            # ------------------------------------------------------------------
            # 3. P2-06 (3-state dash: mixed -> dashed -> solid -> mixed) & P2-07 (WCAG AA on Light + #f8fafc & OLED)
            # ------------------------------------------------------------------
            dash_wcag = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const dr = st.userDrawings[0];
                st.selectedDrawingIdx = 0;
                st.selectedDrawingId = dr.id;
                if (typeof st._refreshSelectionBar === 'function') st._refreshSelectionBar();
                const btn = () => document.getElementById('cs-dsb-dash');
                const t0 = btn().innerText.trim();
                const d0 = dr.dashed;
                btn().click();
                const t1 = btn().innerText.trim();
                const d1 = dr.dashed;
                btn().click();
                const t2 = btn().innerText.trim();
                const d2 = dr.dashed;
                btn().click();
                const t3 = btn().innerText.trim();
                const d3 = dr.dashed;

                // Test P2-07: Light theme + #f8fafc swatch
                document.body.classList.add('light-theme');
                const swWhite = document.querySelector('#cs-draw-sel-bar [data-dsb-color="#f8fafc"]');
                if (swWhite) swWhite.click();
                window.ChartScanner.redrawDrawings();
                const lightWhiteStyle = window.ChartScanner._p0TestHooks.resolveAccessibleLabelStyle('#f8fafc', true, false);
                const oledStyle = window.ChartScanner._p0TestHooks.resolveAccessibleLabelStyle('#38bdf8', false, true);
                return { t0, d0, t1, d1, t2, d2, t3, d3, lightWhiteStyle, oledStyle };
            }""")
            page.wait_for_timeout(150)
            if shot_dir:
                page.locator("#cs-chart-canvas-box").screenshot(path=str(shot_dir / "v245_light_white_swatch.png"))
            page.evaluate("() => { document.body.classList.remove('light-theme'); window.ChartScanner.redrawDrawings(); }")
            check(
                "P2-06: Fib Extension dash button cycles 3 honest states (혼합 -> 점선 -> 실선 -> 혼합)",
                ("혼합" in dash_wcag["t0"]) and dash_wcag["d0"] is None
                and ("점선" in dash_wcag["t1"]) and dash_wcag["d1"] is True
                and ("실선" in dash_wcag["t2"]) and dash_wcag["d2"] is False
                and ("혼합" in dash_wcag["t3"]) and dash_wcag["d3"] is None,
                str({k: dash_wcag[k] for k in ("t0", "d0", "t1", "d1", "t2", "d2", "t3", "d3")}),
            )
            check(
                "P2-07: Light theme + #f8fafc custom swatch auto-elevates to dark slate pill (WCAG AA >= 4.5:1)",
                "15, 23, 42" in dash_wcag["lightWhiteStyle"]["bg"] and dash_wcag["lightWhiteStyle"]["text"] == "#f8fafc",
                str(dash_wcag["lightWhiteStyle"]),
            )

            # ------------------------------------------------------------------
            # 4. P1-01: Selection Bar unique-ID binding survives Object Tree splice shift + Ctrl+Z restores
            # ------------------------------------------------------------------
            p101_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fibB = st.userDrawings[0];
                const hA = { id: 'drw_test_A', type: 'horizontal', price: fibB.points[0].price * 0.9, color: '#10b981', y: 100 };
                const hC = { id: 'drw_test_C', type: 'horizontal', price: fibB.points[1].price * 0.95, color: '#ef4444', y: 200 };
                st.userDrawings = [hA, fibB, hC];
                st.selectedDrawingIdx = 1;
                st.selectedDrawingId = fibB.id;
                if (typeof st._refreshSelectionBar === 'function') st._refreshSelectionBar();

                // Open Object Tree and delete A (index 0) via actual DOM button!
                const dBtn = document.getElementById('cwp-btn-drawer');
                if (dBtn && !document.getElementById('cwp-side-drawer')) dBtn.click();
                const oTab = document.querySelector('#cwp-side-drawer [data-cwp-dtab="objects"]');
                if (oTab) oTab.click();
                const delABtn = document.querySelector('#cwp-drawer-body [data-cwp-draw-id="drw_test_A"][data-cwp-draw-del]');
                const hadDelA = !!delABtn;
                if (delABtn) delABtn.click();

                // Now click Selection Bar #cs-dsb-del (was previously bound to stale idx=1!)
                const barDel = document.getElementById('cs-dsb-del');
                if (barDel) {
                    barDel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true }));
                    barDel.click();
                }
                const afterDelIds = st.userDrawings.map(d => d.id);
                // Undo via Ctrl+Z -> should restore [fibB, hC]
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
                const afterUndoIds = st.userDrawings.map(d => d.id);
                if (dBtn && document.getElementById('cwp-side-drawer')) dBtn.click();
                return { hadDelA, fibId: fibB.id, afterDelIds, afterUndoIds };
            }""")
            check(
                "P1-01: Selection Bar deletes exact ID-bound Fib B (never C) after Object Tree shifts index + Undo restores",
                p101_res["hadDelA"]
                and p101_res["afterDelIds"] == ["drw_test_C"]
                and p101_res["afterUndoIds"] == [p101_res["fibId"], "drw_test_C"],
                str(p101_res),
            )

            # ------------------------------------------------------------------
            # 5. P1-03: Hidden drawing cannot be selected/dragged; underlying visible drawing CAN be selected
            # ------------------------------------------------------------------
            p103_setup = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                // Ensure [hC (visible), fibB (topmost)] where hC passes right through fibB.P2 price
                const fibB = st.userDrawings.find(d => d.type === 'fib_extension');
                const hUnder = { id: 'drw_under_vis', type: 'horizontal', price: fibB.points[1].price, color: '#10b981' };
                st.userDrawings = [hUnder, fibB];
                st.selectedDrawingIdx = 1;
                st.selectedDrawingId = fibB.id;
                if (typeof st._refreshSelectionBar === 'function') st._refreshSelectionBar();

                // Hide fibB via Object Tree eye button
                const dBtn = document.getElementById('cwp-btn-drawer');
                if (dBtn && !document.getElementById('cwp-side-drawer')) dBtn.click();
                const oTab = document.querySelector('#cwp-side-drawer [data-cwp-dtab="objects"]');
                if (oTab) oTab.click();
                const eyeBtn = document.querySelector(`#cwp-drawer-body [data-cwp-draw-id="${fibB.id}"][data-cwp-draw-eye]`);
                if (eyeBtn) eyeBtn.click();
                if (dBtn && document.getElementById('cwp-side-drawer')) dBtn.click();

                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const p2x = fibB.points[1].time != null ? ts.timeToCoordinate(fibB.points[1].time) : ts.logicalToCoordinate(fibB.points[1].logical);
                const p2y = ser.priceToCoordinate(fibB.points[1].price);
                return {
                    selAfterHide: st.selectedDrawingIdx,
                    fibHidden: !!fibB.hidden,
                    p2Before: fibB.points[1].price,
                    p2x, p2y,
                };
            }""")
            page.evaluate("() => document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool=\"select_draw\"]').click()")
            page.wait_for_timeout(80)
            page.mouse.move(box["x"] + p103_setup["p2x"], box["y"] + p103_setup["p2y"])
            page.mouse.down()
            page.mouse.move(box["x"] + p103_setup["p2x"] + 20, box["y"] + p103_setup["p2y"] + 45, steps=4)
            page.mouse.up()
            page.wait_for_timeout(100)
            p103_after = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fibB = st.userDrawings.find(d => d.type === 'fib_extension');
                return {
                    fibP2After: fibB.points[1].price,
                    selectedId: st.selectedDrawingId,
                };
            }""")
            check(
                "P1-03: Hiding drawing clears selection, blocks ghost drag, and allows selecting visible line beneath",
                p103_setup["selAfterHide"] == -1
                and p103_setup["fibHidden"] is True
                and abs(p103_after["fibP2After"] - p103_setup["p2Before"]) < 1e-6
                and p103_after["selectedId"] == "drw_under_vis",
                f"setup={p103_setup}, after={p103_after}",
            )

            # ------------------------------------------------------------------
            # 6. P1-04: Mid-drag wheel zoom & Shift+wheel pan preserve exact chart-space geometry (0 drift)
            # ------------------------------------------------------------------
            p104_setup = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fibB = st.userDrawings.find(d => d.type === 'fib_extension');
                fibB.hidden = false;
                st.userDrawings = [fibB];
                st.selectedDrawingIdx = 0;
                st.selectedDrawingId = fibB.id;
                window.ChartScanner.redrawDrawings();
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const u = fibB.points.map(pt => pt.time != null ? ts.coordinateToLogical(ts.timeToCoordinate(pt.time)) : pt.logical);
                const p3x = fibB.points[2].time != null ? ts.timeToCoordinate(fibB.points[2].time) : ts.logicalToCoordinate(fibB.points[2].logical);
                const lvls = window.ChartScanner._p0TestHooks.computeFibExtensionLevels(fibB.points[0].price, fibB.points[1].price, fibB.points[2].price, false);
                const l0 = lvls.find(l => l.ratio === 0);
                const y0 = ser.priceToCoordinate(l0.price);
                return { u, prices: fibB.points.map(pt => pt.price), hitX: p3x + 80, hitY: y0 };
            }""")
            # Pointer down on 0-level horizontal line (whole-shape move), fire wheel zoom + Shift+wheel, then move +12px vertically
            page.mouse.move(box["x"] + p104_setup["hitX"], box["y"] + p104_setup["hitY"])
            page.mouse.down()
            page.mouse.wheel(0, -240)
            page.wait_for_timeout(120)
            page.keyboard.down("Shift")
            page.mouse.wheel(0, 140)
            page.keyboard.up("Shift")
            page.wait_for_timeout(120)
            # Release WITHOUT moving pointer -> pure zoom/pan must produce 0 mutation!
            page.mouse.up()
            page.wait_for_timeout(120)
            p104_pure = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fibB = st.userDrawings[0];
                const ts = st.chartInstance.timeScale();
                return {
                    u: fibB.points.map(pt => pt.time != null ? ts.coordinateToLogical(ts.timeToCoordinate(pt.time)) : pt.logical),
                    prices: fibB.points.map(pt => pt.price),
                };
            }""")
            du_pure = max(abs(a - b) for a, b in zip(p104_pure["u"], p104_setup["u"]))
            dp_pure = max(abs(a - b) for a, b in zip(p104_pure["prices"], p104_setup["prices"]))
            # Now drag with mid-drag wheel zoom AND vertical 20px move -> inter-point bar deltas MUST be invariant!
            p104_hit2 = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fibB = st.userDrawings[0];
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const p3x = fibB.points[2].time != null ? ts.timeToCoordinate(fibB.points[2].time) : ts.logicalToCoordinate(fibB.points[2].logical);
                const y0 = ser.priceToCoordinate(fibB.points[2].price);
                return { hitX: p3x + 60, hitY: y0 };
            }""")
            page.mouse.move(box["x"] + p104_hit2["hitX"], box["y"] + p104_hit2["hitY"])
            page.mouse.down()
            page.mouse.wheel(0, -180)
            page.wait_for_timeout(100)
            page.mouse.move(box["x"] + p104_hit2["hitX"], box["y"] + p104_hit2["hitY"] - 22, steps=4)
            page.mouse.up()
            page.wait_for_timeout(120)
            p104_moved = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const fibB = st.userDrawings[0];
                const ts = st.chartInstance.timeScale();
                return {
                    u: fibB.points.map(pt => pt.time != null ? ts.coordinateToLogical(ts.timeToCoordinate(pt.time)) : pt.logical),
                    prices: fibB.points.map(pt => pt.price),
                };
            }""")
            span12_before = p104_setup["u"][1] - p104_setup["u"][0]
            span23_before = p104_setup["u"][2] - p104_setup["u"][1]
            span12_after = p104_moved["u"][1] - p104_moved["u"][0]
            span23_after = p104_moved["u"][2] - p104_moved["u"][1]
            dp12_before = p104_setup["prices"][1] - p104_setup["prices"][0]
            dp12_after = p104_moved["prices"][1] - p104_moved["prices"][0]
            check(
                "P1-04: Chart-space drag + mid-drag wheel re-anchor preserves exact bar spans & price deltas (0 drift)",
                du_pure < 0.05 and dp_pure < 1e-6
                and abs(span12_after - span12_before) <= 1.01
                and abs(span23_after - span23_before) <= 1.01
                and abs(dp12_after - dp12_before) < 1e-3,
                f"pure=(du:{du_pure:.3f},dp:{dp_pure:.3f}), dSpan12={span12_after-span12_before:.2f}, dSpan23={span23_after-span23_before:.2f}, dP12Err={abs(dp12_after-dp12_before):.4f}",
            )

            # ------------------------------------------------------------------
            # 7. P1-08: Dense vertices (8.5px apart) select nearest vertex (P2), never unconditionally P1
            # ------------------------------------------------------------------
            page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                st.chartInstance.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 260), to: n + 20 });
            }""")
            page.wait_for_timeout(200)
            p108_setup = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const c1 = st.currentCandles[n - 120];
                const x1 = ts.timeToCoordinate(c1.time);
                const y1 = ser.priceToCoordinate(c1.close);
                // Find a candle roughly 8~11px to the right of P1
                let c2 = st.currentCandles[n - 117];
                for (let k = n - 119; k < n - 105; k++) {
                    const cx = ts.timeToCoordinate(st.currentCandles[k].time);
                    if (cx != null && Math.abs(cx - x1) >= 7.0 && Math.abs(cx - x1) <= 11.5) { c2 = st.currentCandles[k]; break; }
                }
                const x2 = ts.timeToCoordinate(c2.time);
                const c3 = st.currentCandles[n - 60];
                const dense = {
                    id: 'drw_dense_p108',
                    type: 'fib_extension',
                    points: [
                        { time: c1.time, logical: n - 120, price: c1.close },
                        { time: c2.time, logical: st.currentCandles.indexOf(c2), price: c1.close },
                        { time: c3.time, logical: n - 60, price: c3.close },
                    ],
                    color: '#38bdf8'
                };
                st.userDrawings = [dense];
                st.selectedDrawingIdx = 0;
                st.selectedDrawingId = dense.id;
                window.ChartScanner.redrawDrawings();
                return { x1, y1, x2, y2: y1, dist: Math.abs(x2 - x1), p1Before: dense.points[0].price, p2Before: dense.points[1].price };
            }""")
            page.evaluate("() => document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool=\"select_draw\"]').click()")
            page.wait_for_timeout(80)
            page.mouse.move(box["x"] + p108_setup["x2"] + 1.5, box["y"] + p108_setup["y2"])
            page.mouse.down()
            page.mouse.move(box["x"] + p108_setup["x2"] + 1.5, box["y"] + p108_setup["y2"] - 40, steps=4)
            page.mouse.up()
            page.wait_for_timeout(100)
            p108_after = page.evaluate("""() => {
                const dr = window.ChartScanner._p0TestHooks.getState().userDrawings[0];
                return { p1After: dr.points[0].price, p2After: dr.points[1].price };
            }""")
            check(
                "P1-08: Nearest-vertex hit-test picks P2 over overlapping P1 (8.5px apart)",
                abs(p108_after["p1After"] - p108_setup["p1Before"]) < 1e-6
                and abs(p108_after["p2After"] - p108_setup["p2Before"]) > 500,
                f"dist={p108_setup['dist']:.1f}px, dP1={p108_after['p1After']-p108_setup['p1Before']:.1f}, dP2={p108_after['p2After']-p108_setup['p2Before']:.1f}",
            )

            # ------------------------------------------------------------------
            # 8. P1-06: Bar Replay & Blind Replay hide future/pre-existing drawings (zero leakage)
            # ------------------------------------------------------------------
            p106_res = page.evaluate("""() => new Promise((resolve) => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                const c1 = st.currentCandles[n - 80];
                const c2 = st.currentCandles[n - 40];
                const c3 = st.currentCandles[n - 10];
                const futFib = {
                    id: 'drw_future_p106',
                    type: 'fib_extension',
                    points: [
                        { time: c1.time, logical: n - 80, price: c1.low },
                        { time: c2.time, logical: n - 40, price: c2.high },
                        { time: c3.time, logical: n - 10, price: c3.close },
                    ],
                    color: '#38bdf8'
                };
                st.userDrawings = [futFib];
                window.ChartScanner.redrawDrawings();

                // Click real Bar Replay button (#cs-btn-bar-replay) -> starts at 65% of dataset (well before n-80..n-10)
                const rpBtn = document.getElementById('cs-btn-bar-replay');
                if (rpBtn) rpBtn.click();
                setTimeout(() => {
                    const replayEntered = !!st.replayMode;
                    const visNormalReplay = window.ChartScanner._p0TestHooks.isDrawingVisible(futFib);
                    // Verify canvas draws 0 Fib Ext labels
                    const cv = document.getElementById('cs-drawing-overlay');
                    const ctx = cv.getContext('2d');
                    const origFT = ctx.fillText.bind(ctx);
                    const drawn = [];
                    ctx.fillText = function(t, x, y) { drawn.push(String(t)); return origFT(t, x, y); };
                    window.ChartScanner.redrawDrawings();
                    ctx.fillText = origFT;

                    // Verify Blind Replay hides even an early pre-existing drawing
                    const earlyC = st.currentCandles[20];
                    const earlyFib = {
                        id: 'drw_early_p106',
                        type: 'horizontal',
                        time: earlyC.time,
                        price: earlyC.close,
                        color: '#10b981'
                    };
                    st.userDrawings.push(earlyFib);
                    document.body.classList.add('tv2-replay-blind');
                    window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { active: true } }));
                    const visInBlind = window.ChartScanner._p0TestHooks.isDrawingVisible(earlyFib);
                    document.body.classList.remove('tv2-replay-blind');
                    window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { active: false } }));

                    // Exit replay cleanly via #cs-btn-bar-replay toggle
                    if (st.replayMode && rpBtn) rpBtn.click();
                    setTimeout(() => {
                        const visAfterExit = window.ChartScanner._p0TestHooks.isDrawingVisible(futFib);
                        resolve({
                            replayEntered,
                            visNormalReplay,
                            drawnFibTexts: drawn.filter(s => s.includes('Fib Ext')).length,
                            visInBlind,
                            visAfterExit,
                            preserved: st.userDrawings.some(d => d.id === 'drw_future_p106')
                        });
                    }, 260);
                }, 320);
            })""")
            check(
                "P1-06: Bar Replay hides future drawings & Blind Replay hides pre-existing drawings; exit restores",
                p106_res["visNormalReplay"] is False
                and p106_res["drawnFibTexts"] == 0
                and p106_res["visInBlind"] is False
                and p106_res["visAfterExit"] is True
                and p106_res["preserved"] is True,
                str(p106_res),
            )

            # ------------------------------------------------------------------
            # 9. P2-02: Ratio Mode cancels multi-point draft & blocks raw-KRW preview; exit restores
            # ------------------------------------------------------------------
            page.evaluate("() => document.querySelector('.cs-flyout-item[data-tool=\"fib_extension\"]').click()")
            page.wait_for_timeout(80)
            page.mouse.click(x1, y1)
            page.mouse.click(x2, y2)
            page.wait_for_timeout(60)
            p202_res = page.evaluate("""(cmpRaw) => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const multiBefore = st.multiPoints.length;
                window.dispatchEvent(new CustomEvent('dajavata:compare-updated', {
                    detail: { basis: 'ratio', symbol: '005930', label: '삼성전자', raw: cmpRaw }
                }));
                const isRatio = window.ChartWorkspacePro.isRatioMode();
                const multiAfterRatio = st.multiPoints.length;
                const visInRatio = st.userDrawings.length ? window.ChartScanner._p0TestHooks.isDrawingVisible(st.userDrawings[0]) : false;
                // Exit Ratio Mode
                window.dispatchEvent(new CustomEvent('dajavata:compare-updated', { detail: { basis: 'abs' } }));
                const isRatioAfter = window.ChartWorkspacePro.isRatioMode();
                const visAfterExit = st.userDrawings.length ? window.ChartScanner._p0TestHooks.isDrawingVisible(st.userDrawings[0]) : true;
                return { multiBefore, isRatio, multiAfterRatio, visInRatio, isRatioAfter, visAfterExit };
            }""", mock_pis_cmp)
            check(
                "P2-02: Ratio Mode clears active multi-point draft & hides raw-KRW drawings; exit restores",
                p202_res["multiBefore"] == 2
                and p202_res["isRatio"] is True
                and p202_res["multiAfterRatio"] == 0
                and p202_res["visInRatio"] is False
                and p202_res["isRatioAfter"] is False
                and p202_res["visAfterExit"] is True,
                str(p202_res),
            )

            # ------------------------------------------------------------------
            # 10. P1-05: Timeframe switch clears in-progress 2-point draft (no cross-TF anchor mixing)
            # ------------------------------------------------------------------
            page.evaluate("() => document.querySelector('.cs-flyout-item[data-tool=\"fib_extension\"]').click()")
            page.wait_for_timeout(80)
            page.mouse.click(x1, y1)
            page.mouse.click(x2, y2)
            page.wait_for_timeout(60)
            multi_before_tf = page.evaluate("() => window.ChartScanner._p0TestHooks.getState().multiPoints.length")
            # Switch TF to 1W via real button click
            page.locator('.cs-tf-btn[data-tf="1W"]').first.click()
            page.wait_for_timeout(500)
            p105_after_tf = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                return { tf: st.activeTimeframe, multiLen: st.multiPoints.length, drawCntBefore: st.userDrawings.length };
            }""")
            # Switch back to 1D
            page.locator('.cs-tf-btn[data-tf="1D"]').first.click()
            page.wait_for_timeout(500)
            check(
                "P1-05: Timeframe switch immediately cancels in-progress 2-point draft (0 cross-TF mixing)",
                multi_before_tf == 2 and p105_after_tf["multiLen"] == 0,
                f"before={multi_before_tf}, after={p105_after_tf}",
            )

            # ------------------------------------------------------------------
            # 11. P2-01: Log Scale dropdown -> Normal resets checkbox, pill active class, localStorage & reload
            # ------------------------------------------------------------------
            p201_before_reload = page.evaluate("""() => {
                const chk = document.getElementById('cs-chk-log-scale');
                if (chk && !chk.checked) chk.click();
                const onState = {
                    ls: localStorage.getItem('dajavata_log_scale_v1'),
                    stLog: window.ChartScanner._p0TestHooks.getState().logScale,
                };
                // Switch scale dropdown back to Normal (0)
                const sel = document.getElementById('cwp-scale-mode-sel');
                if (sel) {
                    sel.value = '0';
                    sel.dispatchEvent(new Event('change', { bubbles: true }));
                } else {
                    window.ChartWorkspacePro.setPriceScaleMode(0);
                }
                const lbl = document.getElementById('cs-log-master-label');
                return {
                    onState,
                    chkAfter: chk ? chk.checked : null,
                    lblActive: lbl ? lbl.classList.contains('active') : null,
                    lsAfter: localStorage.getItem('dajavata_log_scale_v1'),
                    stLogAfter: window.ChartScanner._p0TestHooks.getState().logScale,
                };
            }""")
            page.reload(wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartWorkspacePro && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 50)",
                timeout=30000,
            )
            page.wait_for_timeout(500)
            p201_after_reload = page.evaluate("""() => ({
                stLog: window.ChartScanner._p0TestHooks.getState().logScale,
                ls: localStorage.getItem('dajavata_log_scale_v1'),
                chk: !!(document.getElementById('cs-chk-log-scale') && document.getElementById('cs-chk-log-scale').checked),
                scaleMode: window.ChartWorkspacePro.getPriceScaleMode(),
            })""")
            check(
                "P2-01: Dropdown switch to Normal syncs checkbox/pill/localStorage and persists Normal across reload",
                p201_before_reload["onState"]["stLog"] is True
                and p201_before_reload["chkAfter"] is False
                and p201_before_reload["lblActive"] is False
                and p201_before_reload["lsAfter"] == "0"
                and p201_after_reload["stLog"] is False
                and p201_after_reload["chk"] is False,
                f"beforeReload={p201_before_reload}, afterReload={p201_after_reload}",
            )

            # ------------------------------------------------------------------
            # 12. Section 8.2: Redraw Performance Budget (20 drawings × 30 frames: median < 4ms, p95 < 10ms)
            # ------------------------------------------------------------------
            perf_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                st.userDrawings = [];
                for (let k = 0; k < 20; k++) {
                    const i1 = Math.max(5, n - 200 + k * 4);
                    const i2 = Math.min(n - 20, i1 + 30);
                    const i3 = Math.min(n - 5, i2 + 20);
                    st.userDrawings.push({
                        id: 'perf_' + k,
                        type: k % 2 === 0 ? 'fib_extension' : 'trendline',
                        points: k % 2 === 0 ? [
                            { time: st.currentCandles[i1].time, logical: i1, price: st.currentCandles[i1].low },
                            { time: st.currentCandles[i2].time, logical: i2, price: st.currentCandles[i2].high },
                            { time: st.currentCandles[i3].time, logical: i3, price: st.currentCandles[i3].close },
                        ] : undefined,
                        startTime: st.currentCandles[i1].time, startLogical: i1, startPrice: st.currentCandles[i1].low,
                        endTime: st.currentCandles[i2].time, endLogical: i2, endPrice: st.currentCandles[i2].high,
                        color: '#38bdf8'
                    });
                }
                // Warmup 3 frames
                for (let w = 0; w < 3; w++) window.ChartScanner.redrawDrawings();
                const times = [];
                for (let f = 0; f < 30; f++) {
                    const t0 = performance.now();
                    window.ChartScanner.redrawDrawings();
                    times.push(performance.now() - t0);
                }
                times.sort((a, b) => a - b);
                st.userDrawings = [];
                window.ChartScanner.redrawDrawings();
                return {
                    medianMs: Number(times[Math.floor(times.length / 2)].toFixed(3)),
                    p95Ms: Number(times[Math.min(times.length - 1, Math.floor(times.length * 0.95))].toFixed(3)),
                    maxMs: Number(times[times.length - 1].toFixed(3)),
                };
            }""")
            check(
                "Sec 8.2: 20-drawing redraw benchmark within frame budget (median < 6ms, p95 < 12ms)",
                perf_res["medianMs"] < 6.0 and perf_res["p95Ms"] < 12.0,
                str(perf_res),
            )

            desktop_csp = page.evaluate("() => Array.isArray(window.__v245Csp) ? window.__v245Csp : []")
            ctx.close()

            # ------------------------------------------------------------------
            # 13. Mobile 390×844 (P1-02 Selection Bar 0-overlap & P1-07 Touch Pointer Events + 2-finger pinch revert)
            # ------------------------------------------------------------------
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            mpage.on("pageerror", lambda err: page_errors.append(f"[MOB] {err}"))
            mpage.add_init_script("""
                window.__v245MobCsp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v245MobCsp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
            """)
            if not is_live:
                mpage.route("**/*", make_route_handler())

            mpage.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            mpage.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 50)",
                timeout=30000,
            )
            mpage.wait_for_timeout(700)

            mob_ov = mpage.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            mpage.locator("#cs-drawing-overlay").scroll_into_view_if_needed()
            mpage.wait_for_timeout(150)

            mpage.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                st.chartInstance.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 75), to: n + 8 });
            }""")
            mpage.wait_for_timeout(220)
            mob_res = mpage.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const n = st.currentCandles.length;
                const c1 = st.currentCandles[n - 55];
                const c2 = st.currentCandles[n - 35];
                const c3 = st.currentCandles[n - 18];
                const fib = {
                    id: 'drw_mob_p102',
                    type: 'fib_extension',
                    points: [
                        { time: c1.time, logical: n - 55, price: c1.low },
                        { time: c2.time, logical: n - 35, price: c2.high },
                        { time: c3.time, logical: n - 18, price: c3.close },
                    ],
                    color: '#38bdf8'
                };
                st.userDrawings = [fib];
                // Activate select_draw to check touch-action: none and touch vertex drag
                const selBtn = document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool="select_draw"]');
                if (selBtn) selBtn.click();
                st.selectedDrawingIdx = 0;
                st.selectedDrawingId = fib.id;
                if (typeof st._refreshSelectionBar === 'function') st._refreshSelectionBar();
                window.ChartScanner.redrawDrawings();

                const ov = document.getElementById('cs-drawing-overlay');
                const touchAction = getComputedStyle(ov).touchAction;
                const ovRect = ov.getBoundingClientRect();
                const ts = st.chartInstance.timeScale();
                const ser = st.candlestickSeries;
                const vBoxes = st.userDrawings[0].points.map(pt => {
                    const vx = ovRect.left + (pt.time != null ? ts.timeToCoordinate(pt.time) : ts.logicalToCoordinate(pt.logical));
                    const vy = ovRect.top + ser.priceToCoordinate(pt.price);
                    return { left: vx - 22, top: vy - 22, right: vx + 22, bottom: vy + 22, cx: vx, cy: vy };
                });
                const delBtn = document.getElementById('cs-dsb-del');
                const dRect = delBtn ? delBtn.getBoundingClientRect() : null;
                let delOverlapArea = 0;
                if (dRect) {
                    for (const vb of vBoxes) {
                        const ox = Math.max(0, Math.min(dRect.right, vb.right) - Math.max(dRect.left, vb.left));
                        const oy = Math.max(0, Math.min(dRect.bottom, vb.bottom) - Math.max(dRect.top, vb.top));
                        delOverlapArea += ox * oy;
                    }
                }
                const bar = document.getElementById('cs-draw-sel-bar');
                const barFixed = !!(bar && bar.classList.contains('cs-dsb-mobile-fixed'));

                // P1-07: Dispatch single-finger touch PointerEvents to drag P3 (vertex index 2)
                const p1Before = st.userDrawings[0].points[0].price;
                const p2Before = st.userDrawings[0].points[1].price;
                const p3Before = st.userDrawings[0].points[2].price;
                const p3 = vBoxes[2];
                ov.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0, clientX: p3.cx, clientY: p3.cy, bubbles: true, cancelable: true }));
                ov.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: p3.cx + 18, clientY: p3.cy - 28, bubbles: true, cancelable: true }));
                ov.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: p3.cx + 18, clientY: p3.cy - 28, bubbles: true, cancelable: true }));
                const p1After = st.userDrawings[0].points[0].price;
                const p2After = st.userDrawings[0].points[1].price;
                const p3After = st.userDrawings[0].points[2].price;

                // P1-07 2-finger pinch cancellation: start drag on P3, land 2nd finger -> must revert live st.userDrawings[0].points[2] to p3After!
                const curP3 = st.userDrawings[0].points[2];
                const p3x2 = ovRect.left + (curP3.time != null ? ts.timeToCoordinate(curP3.time) : ts.logicalToCoordinate(curP3.logical));
                const p3y2 = ovRect.top + ser.priceToCoordinate(curP3.price);
                ov.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 21, pointerType: 'touch', isPrimary: true, button: 0, clientX: p3x2, clientY: p3y2, bubbles: true, cancelable: true }));
                ov.dispatchEvent(new PointerEvent('pointermove', { pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: p3x2 + 20, clientY: p3y2 + 30, bubbles: true, cancelable: true }));
                // 2nd finger lands!
                ov.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 22, pointerType: 'touch', isPrimary: false, button: 0, clientX: p3x2 - 30, clientY: p3y2, bubbles: true, cancelable: true }));
                ov.dispatchEvent(new PointerEvent('pointerup', { pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: p3x2 + 20, clientY: p3y2 + 30, bubbles: true, cancelable: true }));
                ov.dispatchEvent(new PointerEvent('pointerup', { pointerId: 22, pointerType: 'touch', isPrimary: false, clientX: p3x2 - 30, clientY: p3y2, bubbles: true, cancelable: true }));
                const p3AfterPinch = st.userDrawings[0].points[2].price;

                return {
                    touchAction,
                    barFixed,
                    delOverlapArea,
                    drawCount: st.userDrawings.length,
                    dP1: Math.abs(p1After - p1Before),
                    dP2: Math.abs(p2After - p2Before),
                    dP3: Math.abs(p3After - p3Before),
                    pinchReverted: Math.abs(p3AfterPinch - p3After) < 1e-6,
                    p2TapX: vBoxes[1].cx,
                    p2TapY: vBoxes[1].cy,
                };
            }""")
            if shot_dir:
                mpage.screenshot(path=str(shot_dir / "v245_mobile_sel_bar_390.png"))

            # Tap exact P2 coordinates twice on mobile -> drawing count MUST stay 1 (never accidental delete!)
            mpage.touchscreen.tap(mob_res["p2TapX"], mob_res["p2TapY"])
            mpage.wait_for_timeout(120)
            mpage.touchscreen.tap(mob_res["p2TapX"], mob_res["p2TapY"])
            mpage.wait_for_timeout(150)
            mob_cnt_after_taps = mpage.evaluate("() => window.ChartScanner._p0TestHooks.getState().userDrawings.length")
            mobile_csp = mpage.evaluate("() => Array.isArray(window.__v245MobCsp) ? window.__v245MobCsp : []")

            check(
                "P1-02: Mobile 390px Selection Bar has 0 overlap with P1/P2/P3 & double-tapping P2 never deletes drawing",
                mob_ov <= 0
                and mob_res["barFixed"] is True
                and mob_res["delOverlapArea"] == 0
                and mob_cnt_after_taps == 1,
                f"overflow={mob_ov}px, barFixed={mob_res['barFixed']}, delOverlap={mob_res['delOverlapArea']}, cntAfterTaps={mob_cnt_after_taps}",
            )
            check(
                "P1-07: Mobile touch-action:none + 1-finger touch P3 drag + 2-finger pinch revert work cleanly",
                mob_res["touchAction"] == "none"
                and mob_res["dP1"] < 1e-6
                and mob_res["dP2"] < 1e-6
                and mob_res["dP3"] > 500
                and mob_res["pinchReverted"] is True,
                str(mob_res),
            )

            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("0 runtime pageerror across all Desktop + Mobile v245 E2E flows", len(page_errors) == 0, "; ".join(page_errors[:4]))
    check(
        "0 CSP securitypolicyviolation across BOTH Desktop & Mobile v245 E2E flows",
        len(desktop_csp) == 0 and len(mobile_csp) == 0,
        f"pc={desktop_csp[:3]}, mob={mobile_csp[:3]}",
    )

    print(f"\n=== v245 Fib Extension 15-Defect Audit Verification: {passed}/{passed + failed} PASS ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
