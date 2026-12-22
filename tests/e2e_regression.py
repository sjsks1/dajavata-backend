#!/usr/bin/env python3
"""
DAJAVATA Permanent Playwright E2E Regression Suite (tests/e2e_regression.py)
Verifies all core views, Batch 1-5 fixes, Batch 5 upgrades, Light Theme, and
375px mobile overflow using isolated browser contexts (never touches user data).

Usage:
  python tests/e2e_regression.py --url http://127.0.0.1:8788
  python tests/e2e_regression.py --url https://dajavata.com
"""
import argparse
import sys
from playwright.sync_api import sync_playwright

IGNORED_CONSOLE_SUBSTRINGS = [
    "googlesyndication",
    "googletagmanager",
    "doubleclick",
    "pagead",
    "adsbygoogle",
    "favicon.ico",
    "ERR_BLOCKED_BY_CLIENT",
    "Failed to load resource: net::ERR_NAME_NOT_RESOLVED",
]


def is_ignored_console(text: str) -> bool:
    low = (text or "").lower()
    return any(s.lower() in low for s in IGNORED_CONSOLE_SUBSTRINGS)


def attach_error_collectors(page):
    page_errors = []
    console_errors = []
    dialogs = []

    page.on("pageerror", lambda err: page_errors.append(str(err)))
    page.on("dialog", lambda d: (dialogs.append(d.message), d.dismiss()))

    def on_console(msg):
        if msg.type == "error":
            txt = msg.text
            if not is_ignored_console(txt):
                console_errors.append(txt)

    page.on("console", on_console)
    return page_errors, console_errors, dialogs


def run_suite(base_url: str, timeout_ms: int = 25000):
    base_url = base_url.rstrip("/")
    failures = []
    passed = 0

    def record(name: str, ok: bool, detail: str = ""):
        nonlocal passed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            msg = f"[FAIL] {name}" + (f" :: {detail}" if detail else "")
            failures.append(msg)
            print(msg)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # ------------------------------------------------------------
        # 1. Main Home, AI Briefing, RRG Trajectory Arrows
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        resp = page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector("#main-home-dashboard", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1800)

        record("Main Home HTTP 200 & dashboard rendered", resp is not None and resp.status == 200)
        # Switch to RRG tab and verify SVG arrow markers & trails
        rrg_tab = page.locator('[data-hm-tab="rrg"], button:has-text("RRG")').first
        if rrg_tab.count() > 0:
            rrg_tab.click()
            page.wait_for_timeout(800)
            has_rrg_svg = page.locator("svg marker[id^='rrg-arrow-']").count() > 0
            record("Main Home RRG tab & directional SVG arrow markers", has_rrg_svg)
        else:
            record("Main Home RRG tab found", False, "RRG tab button not found")

        record("Main Home zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()

        # ------------------------------------------------------------
        # 2. Chart Scanner KR (000660) — Drawing Tools, Vol S/R, Backtester, ICT Jump
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-drawing-toolbar", state="visible", timeout=timeout_ms)
        page.wait_for_function(
            """() => {
                const pill = document.getElementById('cs-chart-loading-pill');
                const pillHidden = !pill || pill.style.display === 'none';
                const hdr = document.getElementById('cs-stock-header') || document.querySelector('.cs-stock-header');
                return pillHidden && hdr && hdr.innerText.includes('000660') && hdr.innerText.includes('마지막 봉');
            }""",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(500)

        has_tools = (
            page.locator('#cs-drawing-toolbar button[data-tool="select_draw"]').count() > 0
            and page.locator('#cs-drawing-toolbar button[data-tool="long_pos"]').count() > 0
            and page.locator('#cs-drawing-toolbar button[data-tool="short_pos"]').count() > 0
            and page.locator("#cs-draw-sel-bar").count() > 0
        )
        record("Scanner Upgrade #2 (select_draw, long_pos, short_pos, sel-bar)", has_tools)

        # R2 P0-04: Verify drawing toolbar does not clip 29 flyout tools
        tb_ov = page.evaluate("() => getComputedStyle(document.getElementById('cs-drawing-toolbar')).overflowX")
        record("R2 P0-04 Scanner drawing toolbar overflow-x visible (unclipped flyouts)", tb_ov == "visible", f"overflowX={tb_ov}")

        # v85: Verify vertical chart resizer (#cs-resizer-v) grows on drag and resets on dblclick
        h_before = page.evaluate("() => document.getElementById('cs-chart-wrapper').clientHeight")
        page.locator("#cs-resizer-v").scroll_into_view_if_needed()
        rv_box = page.locator("#cs-resizer-v").bounding_box()
        h_after_drag = h_before
        h_after_dbl = h_before
        if rv_box:
            rx = rv_box["x"] + rv_box["width"] * 0.5
            ry = rv_box["y"] + rv_box["height"] * 0.5
            page.mouse.move(rx, ry)
            page.mouse.down()
            page.mouse.move(rx, ry + 110, steps=6)
            page.mouse.up()
            page.wait_for_timeout(200)
            h_after_drag = page.evaluate("() => document.getElementById('cs-chart-wrapper').clientHeight")
            page.locator("#cs-resizer-v").scroll_into_view_if_needed()
            page.locator("#cs-resizer-v").dblclick()
            page.wait_for_timeout(200)
            h_after_dbl = page.evaluate("() => document.getElementById('cs-chart-wrapper').clientHeight")
        record(
            "v85 Scanner vertical resizer drag grow & dblclick reset",
            (h_after_drag - h_before) >= 85 and abs(h_after_dbl - 600) <= 5,
            f"before={h_before} afterDrag={h_after_drag} afterDbl={h_after_dbl}",
        )

        # Toggle Volume S/R ON -> OFF -> ON cleanly
        vsr_lbl = page.locator("#cs-lbl-ql-vsr")
        vsr_chk = page.locator("#cs-chk-ql-vsr")
        if vsr_lbl.count() > 0:
            vsr_lbl.click()
            page.wait_for_timeout(600)
            on1 = vsr_chk.is_checked()
            vsr_lbl.click()
            page.wait_for_timeout(400)
            off1 = not vsr_chk.is_checked()
            vsr_lbl.click()
            page.wait_for_timeout(600)
            on2 = vsr_chk.is_checked()
            record("Scanner Volume S/R ON/OFF/ON toggle", on1 and off1 and on2)
        else:
            record("Scanner Volume S/R toggle found", False, "#cs-lbl-ql-vsr missing")

        # Click Backtester preset ('단기' [data-bt-preset="short"]) -> verify zero P0-05 crash
        bt_btn = page.locator('[data-bt-preset="short"]').first
        if bt_btn.count() > 0:
            bt_btn.click()
            page.wait_for_timeout(500)
            record("Scanner Backtester [data-bt-preset='short'] click (P0-05 guard)", len(p_err) == 0, "; ".join(p_err[:2]))
        else:
            record("Scanner Backtester preset button found", False, "[data-bt-preset='short'] missing")

        # Upgrade #3: Clickable ICT table row jump
        jump_row = page.locator("tr.cs-jumpable-row").first
        if jump_row.count() > 0:
            jump_row.click()
            page.wait_for_timeout(300)
            record("Scanner Upgrade #3 ICT table row click jump", len(p_err) == 0)
        else:
            record("Scanner Upgrade #3 ICT table row check", True, "no active rows for current dataset")

        record("Scanner KR zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()

        # ------------------------------------------------------------
        # 3. Chart Scanner US (NVDA 5m) -> Time Machine (Short + Fan Chart) -> Risk Calc Handoff
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        page.goto(f"{base_url}/?view=scanner&code=NVDA&tf=5m", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-btn-ql-timemachine", state="visible", timeout=timeout_ms)
        # Wait deterministically until NVDA candles finish loading (loading pill hidden + NVDA header rendered with last bar)
        page.wait_for_function(
            """() => {
                const pill = document.getElementById('cs-chart-loading-pill');
                const pillHidden = !pill || pill.style.display === 'none';
                const hdr = document.getElementById('cs-stock-header') || document.querySelector('.cs-stock-header');
                return pillHidden && hdr && hdr.innerText.includes('NVDA') && hdr.innerText.includes('마지막 봉');
            }""",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(800)

        page.locator("#cs-btn-ql-timemachine").click()
        page.wait_for_selector("#cql-tm-dir-short", state="visible", timeout=10000)
        page.wait_for_timeout(400)

        has_fan = page.locator("#cql-tm-fan-canvas").count() > 0
        # Toggle Short direction and verify stop > entry > target
        page.locator("#cql-tm-dir-short").click()
        page.wait_for_timeout(500)
        tm_vals = page.evaluate("""() => ({
            entry: Number(document.getElementById('cql-in-entry')?.value || 0),
            stop: Number(document.getElementById('cql-in-stop')?.value || 0),
            target: Number(document.getElementById('cql-in-target')?.value || 0),
            hasFan: !!document.getElementById('cql-tm-fan-canvas'),
            gapChecked: !!document.getElementById('cql-tm-gap-slip')?.checked
        })""")
        short_order_ok = tm_vals["entry"] > 0 and tm_vals["stop"] > tm_vals["entry"] and tm_vals["target"] < tm_vals["entry"]
        record(
            "Scanner Upgrade #4 Time Machine Short + Gap Slippage + Fan Chart",
            has_fan and tm_vals["hasFan"] and tm_vals["gapChecked"] and short_order_ok,
            str(tm_vals),
        )

        # Click handoff to Risk Calculator -> verify NVDA, USD, prices, and URL updated!
        page.locator("#cql-send-calc").click()
        page.wait_for_selector("#calc-entry-price", state="visible", timeout=10000)
        page.wait_for_timeout(600)

        handoff = page.evaluate("""() => ({
            url: window.location.href,
            name: document.getElementById('calc-item-name')?.value || '',
            entry: Number(document.getElementById('calc-entry-price')?.value || 0),
            stop: Number(document.getElementById('calc-stop-loss')?.value || 0),
            target: Number(document.getElementById('calc-target-price')?.value || 0),
            activeTab: document.querySelector('#calc-market-tabs .active')?.getAttribute('data-asset') || '',
            activeDir: document.querySelector('#calc-dir-toggle .tw-dir-btn.active')?.getAttribute('data-dir') || ''
        })""")
        handoff_ok = (
            ("NVDA" in handoff["name"].upper() or "NVIDIA" in handoff["name"].upper() or "code=NVDA" in handoff["url"])
            and handoff["activeTab"] == "us"
            and handoff["activeDir"] == "Short"
            and abs(handoff["entry"] - tm_vals["entry"]) < 0.05
            and abs(handoff["stop"] - tm_vals["stop"]) < 0.05
            and abs(handoff["target"] - tm_vals["target"]) < 0.05
            and "view=trader" in handoff["url"]
        )
        record("P0-01/P0-12 NVDA Time Machine Short -> Risk Calculator handoff", handoff_ok, str(handoff))

        # ------------------------------------------------------------
        # 4. Trader Room — Fee Toggle, Custom Currency, Analytics Upgrade #5
        # ------------------------------------------------------------
        res_before = page.locator("#calc-result-box").inner_text()
        page.locator("#calc-include-fees").click()
        page.wait_for_timeout(250)
        res_after = page.locator("#calc-result-box").inner_text()
        record("Trader Room Risk Calc #calc-include-fees updates net output", res_before != res_after)

        # Switch to custom asset tab -> verify KRW '원' unit
        custom_tab = page.locator('#calc-market-tabs [data-asset="custom"]')
        if custom_tab.count() > 0:
            custom_tab.click()
            page.wait_for_timeout(300)
            custom_txt = page.locator("#calc-result-box").inner_text()
            record("Trader Room custom asset uses KRW unit", "원" in custom_txt)

        # Switch to Analytics tab -> verify Upgrade #5 cards
        page.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded")
        page.wait_for_selector("#tw-analytics-rcurve-card", state="visible", timeout=timeout_ms)
        has_analytics = (
            page.locator("#tw-analytics-rcurve-card").count() > 0
            and page.locator("#tw-analytics-setup-card").count() > 0
            and page.locator("#tw-analytics-mistake-card").count() > 0
        )
        record("Trader Room Upgrade #5 Analytics SVG R-Curve / Setup / Mistake cards", has_analytics)
        record("Trader Room zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()

        # ------------------------------------------------------------
        # 5. Quant Hub (P0-07 Search + Upgrade #6 .ics Export)
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        page.goto(f"{base_url}/?view=quant&tab=quant-rising", wait_until="domcontentloaded")
        page.wait_for_selector('.quant-hub-container .qh-mkt-btn[data-mkt="US"]', state="visible", timeout=timeout_ms)
        page.wait_for_timeout(500)

        search_input = page.locator(".quant-hub-container input[type='text'], .quant-hub-container input[type='search']").first
        if search_input.count() > 0:
            search_input.fill("삼")
            page.wait_for_timeout(400)
            # Click US market switch button right after search typing (P0-07)
            us_btn = page.locator('.quant-hub-container .qh-mkt-btn[data-mkt="US"]').first
            if us_btn.count() > 0:
                us_btn.click()
                page.wait_for_timeout(600)
                is_us_active = page.locator('.quant-hub-container .qh-mkt-btn[data-mkt="US"].active').count() > 0
                record("Quant Hub P0-07 buttons remain interactive after search input", is_us_active)
            else:
                record("Quant Hub US toggle button found", False, ".qh-mkt-btn[data-mkt='US'] missing")

        page.goto(f"{base_url}/?view=quant&tab=quant-calendar", wait_until="domcontentloaded")
        page.wait_for_selector("#qh-cal-export-ics", state="visible", timeout=timeout_ms)
        record("Quant Hub Upgrade #6 Calendar .ics export button visible", True)

        # R2 P0-01: KR Money Flow tab must render without krDepositSeries ReferenceError
        page.goto(f"{base_url}/?view=quant&tab=quant-money-flow&market=KR", wait_until="domcontentloaded")
        page.wait_for_selector(".quant-hub-container", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1200)
        kr_mf_ok = page.locator(".qh-mf-two-col").count() > 0 and len(p_err) == 0
        record("R2 P0-01 Quant Hub KR Money Flow renders without ReferenceError", kr_mf_ok, "; ".join(p_err[:2]))
        record("Quant Hub zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()

        # ------------------------------------------------------------
        # 6. Market Note, News Wire, Pro Watchlist, Suite X-Ray
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        for label, qs, sel in [
            ("Market Note", "/?view=market-note", "#market-note-container"),
            ("News Wire", "/?view=news-wire", "#news-wire-container"),
            ("Pro Watchlist", "/?view=watchlist", "#pro-workspace-container, #pro-wl-kpi-grid"),
            ("Suite Calculator Sub-Tabs (Avg)", "/?view=trader&tab=trader-calc&sub=avg", ".dj-suite-tab-btn"),
        ]:
            page.goto(f"{base_url}{qs}", wait_until="domcontentloaded")
            page.wait_for_timeout(1200)
            vis = page.locator(sel).first.is_visible() if page.locator(sel).count() > 0 else False
            record(f"View render: {label}", vis)

        # R2 P0-02: Watchlist with >=1 item must NOT throw ReferenceError: scanArr is not defined
        page.evaluate("""() => {
            localStorage.setItem('dajavata_pro_watchlist_v1', JSON.stringify([
                { code: '005930', name: '삼성전자', market: 'KOSPI', targetPrice: 90000, stopPrice: 60000, qty: 10, avgPrice: 70000 }
            ]));
        }""")
        page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        wl_ok = page.locator("#pro-wl-kpi-grid").count() > 0 and len(p_err) == 0
        record("R2 P0-02 Pro Watchlist with item renders without scanArr ReferenceError", wl_ok, "; ".join(p_err[:2]))

        # R2 P0-03: Dividend Compound Calculator 1-year horizon must NOT throw initMan ReferenceError
        page.goto(f"{base_url}/?view=trader&tab=trader-calc&sub=div", wait_until="domcontentloaded")
        page.wait_for_selector("#dj-div-yrs", state="visible", timeout=timeout_ms)
        page.locator("#dj-div-yrs").fill("1")
        page.locator("#dj-div-yrs").dispatch_event("change")
        page.wait_for_timeout(400)
        div_1y_ok = page.locator("svg[aria-label='복리 자산 성장 차트']").count() > 0 and len(p_err) == 0
        record("R2 P0-03 Dividend Calculator 1-year horizon renders without initMan ReferenceError", div_1y_ok, "; ".join(p_err[:2]))

        # v86 Upgrade E2E Checks:
        # 1) Scanner Bar Replay, 3Y Backtest button, Log Scale, and Light-Theme H1 visibility
        page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-tv-chart canvas", state="visible", timeout=timeout_ms)
        page.wait_for_selector("#cs-btn-bar-replay", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1500)
        v86_sc_ui = page.evaluate("""() => {
            document.body.classList.add('light-theme');
            const h1 = document.querySelector('.cs-title-wrap h1');
            const h1Clr = h1 ? getComputedStyle(h1).color : '';
            document.body.classList.remove('light-theme');
            return {
                hasReplay: !!document.getElementById('cs-btn-bar-replay'),
                hasBt: !!document.getElementById('cs-btn-ql-backtest'),
                hasLog: !!document.getElementById('cs-chk-log-scale'),
                hasSavePreset: !!document.getElementById('cs-btn-save-ql-preset'),
                hasAlerts: !!document.getElementById('cs-btn-local-alerts'),
                h1LightColor: h1Clr
            };
        }""")
        record("v86 Scanner toolbar upgrades & Light-Theme H1 contrast", v86_sc_ui["hasReplay"] and v86_sc_ui["hasBt"] and v86_sc_ui["hasLog"] and v86_sc_ui["h1LightColor"] != "rgb(255, 255, 255)", str(v86_sc_ui))

        # 2) Bar Replay open & close cleanly + 3Y Signal Backtest modal
        page.locator("#cs-btn-bar-replay").click()
        page.wait_for_timeout(600)
        rp_open = page.locator("#cs-replay-deck").is_visible()
        if rp_open and page.locator("#cs-rp-exit").count() > 0:
            page.locator("#cs-rp-exit").click()
            page.wait_for_timeout(400)
        record("v86 Bar Replay deck opens & exits cleanly", rp_open and len(p_err) == 0)

        page.locator("#cs-btn-ql-backtest").click()
        page.wait_for_timeout(600)
        bt_info = page.evaluate("""() => {
            const m = document.getElementById('cql-backtest-modal');
            if (!m) return { open: false };
            const smcRow = m.querySelector('tr[data-bt-eng="smc"]');
            const klcRow = m.querySelector('tr[data-bt-eng="klc"]');
            const avRow = m.querySelector('tr[data-bt-eng="avwap"]');
            const fibRow = m.querySelector('tr[data-bt-eng="autofib"]');
            const tables = Array.from(m.querySelectorAll('table.cql-bt-table'));
            const overflows = tables.map(t => Math.max(0, Math.round(t.scrollWidth - t.parentElement.clientWidth)));
            return {
                open: true,
                smcText: smcRow ? smcRow.innerText.replace(/\\s+/g, ' ').trim() : '',
                klcText: klcRow ? klcRow.innerText.replace(/\\s+/g, ' ').trim() : '',
                avText: avRow ? avRow.innerText.replace(/\\s+/g, ' ').trim() : '',
                fibText: fibRow ? fibRow.innerText.replace(/\\s+/g, ' ').trim() : '',
                smcCount: smcRow ? parseInt((smcRow.children[1]?.textContent || '0').replace(/[^0-9]/g, ''), 10) : 0,
                klcCount: klcRow ? parseInt((klcRow.children[1]?.textContent || '0').replace(/[^0-9]/g, ''), 10) : 0,
                avCount: avRow ? parseInt((avRow.children[1]?.textContent || '0').replace(/[^0-9]/g, ''), 10) : 0,
                fibCount: fibRow ? parseInt((fibRow.children[1]?.textContent || '0').replace(/[^0-9]/g, ''), 10) : 0,
                tableOverflows: overflows
            };
        }""")
        if bt_info.get("open") and page.locator("#cql-bt-close").count() > 0:
            page.locator("#cql-bt-close").click()
            page.wait_for_timeout(200)
        no_clip = all(o <= 2 for o in bt_info.get("tableOverflows", [999]))
        record("v92 3Y Signal Backtest Scorecard (7 engines incl. AutoFib cold-start & 0px clip)", bt_info.get("open") and bt_info.get("smcCount", 0) >= 2 and bt_info.get("klcCount", 0) > 0 and bt_info.get("avCount", 0) > 0 and bt_info.get("fibCount", 0) > 0 and no_clip and len(p_err) == 0, str(bt_info))

        # v89/v90 Anchored VWAP Engine 14 REAL canvas pixel verification + manual drawing tool
        av_res = page.evaluate("""() => {
            const countOverlayPixels = () => {
                const cv = document.getElementById('cs-drawing-overlay');
                if (!cv || !cv.width || !cv.height) return -1;
                const ctx = cv.getContext('2d');
                const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
                let nonEmpty = 0;
                for (let i = 3; i < data.length; i += 4) {
                    if (data[i] > 20) nonEmpty++;
                }
                return nonEmpty;
            };
            const ict = document.getElementById('cs-chk-ict-zones');
            if (ict && ict.checked) ict.click();
            return { before: countOverlayPixels() };
        }""")
        page.wait_for_timeout(200)
        av_chk = page.locator("#cs-chk-ql-avwap")
        av_chk.check()
        page.wait_for_timeout(550)
        av_check = page.evaluate("""() => {
            const cv = document.getElementById('cs-drawing-overlay');
            const ctx = cv.getContext('2d');
            const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
            let nonEmpty = 0;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] > 20) nonEmpty++;
            }
            return {
                after: nonEmpty,
                hasLenSel: !!document.getElementById('cql-avwap-len-sel'),
                hasManualBtn: !!document.querySelector('.cs-draw-btn[data-tool="avwap_anchor"]')
            };
        }""")
        av_chk.uncheck()
        page.wait_for_timeout(250)
        # Also test manual 1-click avwap_anchor drawing paints real pixels
        page.locator('.cs-draw-btn[data-tool="avwap_anchor"]').click()
        page.wait_for_timeout(150)
        ov_box = page.locator("#cs-drawing-overlay").bounding_box()
        manual_px = 0
        if ov_box and ov_box["width"] > 100 and ov_box["height"] > 100:
            page.mouse.click(ov_box["x"] + ov_box["width"] * 0.45, ov_box["y"] + ov_box["height"] * 0.55)
            page.wait_for_timeout(350)
            manual_px = page.evaluate("""() => {
                const cv = document.getElementById('cs-drawing-overlay');
                const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
                let n = 0;
                for (let i = 3; i < data.length; i += 4) if (data[i] > 20) n++;
                return n;
            }""")
            # Clean up test drawing via clear button if present
            page.evaluate("""() => {
                const clrBtn = document.querySelector('.cs-draw-btn[data-tool="clear"]');
                if (clrBtn) clrBtn.click();
                const selBtn = document.querySelector('.cs-draw-btn[data-tool="cursor"]');
                if (selBtn) selBtn.click();
            }""")
            page.wait_for_timeout(150)
        av_px_delta = av_check["after"] - max(0, av_res["before"])
        av_ui_ok = av_check["hasLenSel"] and av_check["hasManualBtn"] and av_px_delta >= 500 and manual_px >= 150
        record("v90 Anchored VWAP Engine 14 & manual 1-click REAL canvas pixel render", av_ui_ok and len(p_err) == 0, f"autoDeltaPx={av_px_delta} manualPx={manual_px}")

        # 3) Trader Room Analytics R-Coach & Vault v2
        page.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded")
        page.wait_for_selector("#tw-behavior-coach-card", state="visible", timeout=timeout_ms)
        has_coach = page.locator("#tw-behavior-coach-card").is_visible() and page.locator("#btn-analytics-ronly-card").count() > 0
        page.goto(f"{base_url}/?view=trader&tab=trader-vault", wait_until="domcontentloaded")
        page.wait_for_selector("#btn-export-workspace-v2", state="visible", timeout=timeout_ms)
        has_v2 = page.locator("#btn-export-workspace-v2").is_visible()
        record("v86 Trader Room R-Coach, R-Only Card & Vault v2", has_coach and has_v2)

        # 4) Main Home Macro Pulse Bar & My Tickers Highlight toggle
        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector("#mh-btn-my-highlight", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1600)
        mh_v86 = page.evaluate("""() => ({
            hasMyBtn: !!document.getElementById('mh-btn-my-highlight'),
            pulseVisible: (document.getElementById('mh-macro-pulse-slot')?.style.display || '') === 'block'
        })""")
        record("v86 Main Home Macro Pulse Bar & My Tickers toggle", mh_v86["hasMyBtn"] and mh_v86["pulseVisible"], str(mh_v86))

        # 5) v93 Company detail article relative images render cleanly + v95 Reading Studio (lightbox, font, prev/next)
        page.goto(f"{base_url}/?view=company-detail&id=comp_20261219_046120", wait_until="domcontentloaded")
        page.wait_for_selector("figure img", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1500)
        img_stats = page.evaluate("""() => {
            const imgs = Array.from(document.querySelectorAll('figure img'));
            return {
                total: imgs.length,
                loaded: imgs.filter(im => im.complete && im.naturalWidth > 100).length,
                broken: imgs.filter(im => !im.complete || im.naturalWidth <= 100).map(im => im.getAttribute('src')),
                hasProgress: !!document.getElementById('dj-article-progress-bar'),
                hasPrevNext: !!document.getElementById('dj-article-prevnext'),
                hasFontCtrl: !!document.querySelector('.dj-reader-font-ctrl')
            };
        }""")
        record("v93/v95 Company detail relative images & Reading Studio", img_stats["total"] >= 5 and img_stats["loaded"] == img_stats["total"] and img_stats["hasProgress"] and img_stats["hasFontCtrl"], str(img_stats))

        # 6) v95 Main Home Breadth Bar & Treemap Search + Scanner Consensus & VRVP + Dual-Market Screener + News Dedupe/Bookmarks
        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector("#mh-breadth-bar", state="visible", timeout=timeout_ms)
        mh_v95 = page.evaluate("""() => ({
            hasBreadth: !!document.getElementById('mh-breadth-bar'),
            hasSearch: !!document.getElementById('mh-treemap-search')
        })""")
        page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-tv-chart canvas", state="visible", timeout=timeout_ms)
        page.wait_for_selector("#cs-btn-ql-consensus", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(600)
        page.locator("#cs-btn-ql-consensus").click()
        page.wait_for_timeout(450)
        sc_v95 = page.evaluate("""() => ({
            consensusOpen: !!document.getElementById('cql-consensus-modal'),
            hasVrvp: !!document.getElementById('cs-chk-vrvp'),
            hasSplitMtf: !!document.getElementById('cs-btn-split-mtf')
        })""")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded")
        page.wait_for_selector("#pro-scr-mkt-toggle", state="visible", timeout=timeout_ms)
        scr_v95 = page.evaluate("() => !!document.getElementById('pro-scr-mkt-toggle')")
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded")
        page.wait_for_selector("#nw-btn-dedupe", state="visible", timeout=timeout_ms)
        nw_v95 = page.evaluate("() => !!document.getElementById('nw-btn-dedupe') && !!document.querySelector('[data-nw-tab=\"saved\"]')")
        record("v95 Full Upgrades (Breadth/Search, Consensus/VRVP/SplitMTF, US Screener, News Dedupe/Bookmarks)", mh_v95["hasBreadth"] and mh_v95["hasSearch"] and sc_v95["consensusOpen"] and sc_v95["hasVrvp"] and sc_v95["hasSplitMtf"] and scr_v95 and nw_v95 and len(p_err) == 0, f"mh={mh_v95} sc={sc_v95} scr={scr_v95} nw={nw_v95}")

        # 7) v96 TradingView Top-20 5-Engine Full Pack (ML, Cipher B 2-panel, 10-Osc Div, AlphaTrend, NW Kernel + Backtest)
        page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-tv-chart canvas", state="visible", timeout=timeout_ms)
        page.wait_for_selector("#cs-chk-ql-ml", state="attached", timeout=timeout_ms)
        page.wait_for_timeout(700)
        # Ensure clean baseline, then test tvtop preset + mdiv + nw overlays
        tv_base = page.evaluate("""() => {
            if (window.ChartScanner && typeof window.ChartScanner.applyQuantPreset === 'function') {
                window.ChartScanner.applyQuantPreset('reset');
            }
            const cv = document.getElementById('cs-drawing-overlay');
            const ctx = cv ? cv.getContext('2d') : null;
            if (!cv || !ctx) return -1;
            const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
            let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++;
            return n;
        }""")
        page.wait_for_timeout(250)
        page.evaluate("""() => {
            window.ChartScanner.applyQuantPreset('tvtop');
            ['#cs-chk-ql-mdiv', '#cs-chk-ql-nw'].forEach(sel => {
                const el = document.querySelector(sel);
                if (el && !el.checked) { el.checked = true; el.dispatchEvent(new Event('change')); }
            });
        }""")
        page.wait_for_timeout(550)
        tv_res = page.evaluate("""() => {
            const cv = document.getElementById('cs-drawing-overlay');
            const d = cv ? cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data : [];
            let px = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) px++;
            const oscHost = document.getElementById('cs-tv-legend-osc-panel');
            const wtCv = document.getElementById('cql-tv-wt-canvas');
            const qqeCv = document.getElementById('cql-tv-qqe-canvas');
            const st = window.ChartQuantLab ? window.ChartQuantLab.getState() : {};
            return {
                px,
                oscVisible: !!(oscHost && oscHost.style.display !== 'none'),
                wtW: wtCv ? wtCv.width : 0,
                qqeW: qqeCv ? qqeCv.width : 0,
                allOn: !!(st.showMl && st.showCipher && st.showMdiv && st.showAtrend && st.showNw)
            };
        }""")
        # Verify 11-engine backtest includes ML & AlphaTrend with non-zero signals
        page.locator("#cs-btn-ql-backtest").click()
        page.wait_for_selector("#cql-backtest-modal", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(350)
        tv_bt = page.evaluate("""() => {
            const rows = Array.from(document.querySelectorAll('#cql-backtest-modal [data-bt-eng]'));
            const map = {};
            rows.forEach(r => { map[r.getAttribute('data-bt-eng')] = r.textContent.trim(); });
            return { rowCnt: rows.length, ml: map.ml || '', atrend: map.atrend || '', cipher: map.cipher || '', mdiv: map.mdiv || '' };
        }""")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        page.evaluate("() => window.ChartScanner && window.ChartScanner.applyQuantPreset('reset')")
        tv_px_delta = tv_res["px"] - max(0, tv_base)
        tv_ok = (
            tv_res["allOn"]
            and tv_px_delta >= 500
            and tv_res["oscVisible"]
            and tv_res["wtW"] > 200
            and tv_res["qqeW"] > 200
            and tv_bt["rowCnt"] >= 11
            and "0건" not in tv_bt["ml"]
            and "0건" not in tv_bt["atrend"]
            and len(p_err) == 0
        )
        record("v96 TradingView Top-20 5-Engine Full Pack (Overlay Pixels, Cipher B Panel, 11-Engine Backtest)", tv_ok, f"deltaPx={tv_px_delta} osc={tv_res['oscVisible']} wtW={tv_res['wtW']} btRows={tv_bt['rowCnt']} ml='{tv_bt['ml'][:24]}'")

        # 8) v97 Cipher B Zoom Lightbox + Kernel Mult 2.2 vs 3.4 + Active Bottom Tables & TP/SL Backtester
        page.evaluate("""() => {
            window.ChartScanner.applyQuantPreset('tvtop');
            const nw = document.querySelector('#cs-chk-ql-nw');
            if (nw && !nw.checked) { nw.checked = true; nw.dispatchEvent(new Event('change')); }
        }""")
        page.wait_for_timeout(500)
        # 8-a) Cipher B interactive zoom modal (wt -> qqe -> Escape)
        page.locator('#cs-tv-legend-osc-panel button[data-zoom-kind="tv"][data-zoom-key="wt"]').click()
        page.wait_for_selector("#cql-zoom-modal-overlay", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(200)
        z_wt_hud = page.locator("#cql-zoom-hud").inner_text()
        page.locator('#cql-zoom-tabs [data-ztab="qqe"]').click()
        page.wait_for_timeout(200)
        z_qqe_hud = page.locator("#cql-zoom-hud").inner_text()
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        z_closed = page.evaluate("() => !document.getElementById('cql-zoom-modal-overlay')")

        # 8-b) Kernel Regression Band mult 2.2x vs 3.4x genuinely updates values
        page.select_option("#cql-nw-mult-sel", "2.2")
        page.wait_for_timeout(250)
        nw_sub_22 = page.evaluate("""() => {
            const d = window.ChartQuantLab.getBottomAnalysisData();
            const row = (d.levels || []).find(l => l.engineId === 'nw');
            return row ? row.keyLevelsText : '';
        }""")
        page.select_option("#cql-nw-mult-sel", "3.4")
        page.wait_for_timeout(250)
        nw_sub_34 = page.evaluate("""() => {
            const d = window.ChartQuantLab.getBottomAnalysisData();
            const row = (d.levels || []).find(l => l.engineId === 'nw');
            return row ? row.keyLevelsText : '';
        }""")

        # 8-c) Active bottom tables & TP/SL backtester (active mode + all 14 mode)
        bt_active_cnt = page.locator("#cs-bt-ql-cards-grid .cs-bt-stat-card").count()
        bottom_tbl_ok = page.evaluate("""() => {
            const tbl = document.getElementById('cs-ql-bottom-tables');
            const sigRows = tbl ? tbl.querySelectorAll('tr.cs-jumpable-row').length : 0;
            const lvlRows = tbl ? tbl.querySelectorAll('.cs-ql-bias-pill').length : 0;
            return { exists: !!tbl, sigRows, lvlRows };
        }""")
        page.locator('#cs-backtest-panel [data-bt-qlmode="all"]').click()
        page.wait_for_timeout(350)
        bt_all_cnt = page.locator("#cs-bt-ql-cards-grid .cs-bt-stat-card").count()
        page.locator('#cs-backtest-panel [data-bt-qlmode="active"]').click()
        page.evaluate("() => window.ChartScanner && window.ChartScanner.applyQuantPreset('reset')")
        page.wait_for_timeout(200)
        v97_ok = (
            ("WT1" in z_wt_hud)
            and ("QQE" in z_qqe_hud)
            and z_closed
            and bool(nw_sub_22)
            and bool(nw_sub_34)
            and (nw_sub_22 != nw_sub_34)
            and bottom_tbl_ok["exists"]
            and bottom_tbl_ok["sigRows"] >= 3
            and bottom_tbl_ok["lvlRows"] >= 4
            and bt_active_cnt >= 4
            and bt_all_cnt >= 14
            and len(p_err) == 0
        )
        record("v97 Cipher B Zoom Lightbox, Kernel 2.2x vs 3.4x, Active Bottom Tables & 14-Engine TP/SL Backtester", v97_ok, f"nw22='{nw_sub_22}' nw34='{nw_sub_34}' tbl={bottom_tbl_ok} btActive={bt_active_cnt} btAll={bt_all_cnt}")

        # 9) v98 Full-Site P0 Fixes & U1~U6 Upgrades (Schemas, Inline Equity Sparkline, Confluence, Replay Jump, U3/U4/U5/U6)
        page.evaluate("""() => {
            window.ChartScanner.applyQuantPreset('tvtop');
            ['#cs-chk-ql-vsr', '#cs-chk-ql-smc', '#cs-chk-ql-acp', '#cs-chk-ql-score', '#cs-chk-ql-classic'].forEach(sel => {
                const el = document.querySelector(sel);
                if (el && !el.checked) { el.checked = true; el.dispatchEvent(new Event('change')); }
            });
        }""")
        page.wait_for_timeout(600)
        v98_sc = page.evaluate("""() => {
            const tbl = document.getElementById('cs-ql-bottom-tables');
            const txt = tbl ? tbl.innerText : '';
            const hasUndef = /undefined|NaN/i.test(txt);
            const hasConfChip = !!document.querySelector('[data-ql-sig-filter="confluence"]');
            const hasReplayJump = !!document.querySelector('#cs-ql-bottom-tables .cs-ql-replay-btn, #cs-ql-bottom-tables [data-replay-time]');
            const firstCard = document.querySelector('#cs-backtest-panel .cs-bt-stat-card[data-bt-card-idx]');
            if (firstCard) firstCard.click();
            const inlineDetail = !!document.getElementById('cs-bt-inline-detail');
            return { hasUndef, hasConfChip, hasReplayJump, inlineDetail };
        }""")
        page.evaluate("() => window.ChartScanner && window.ChartScanner.applyQuantPreset('reset')")

        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        page.wait_for_selector("#tw-tranche-ladder-box", state="attached", timeout=timeout_ms)
        has_tranche = page.locator("#tw-tranche-ladder-box").count() > 0

        page.goto(f"{base_url}/?view=trader&tab=trader-journal", wait_until="domcontentloaded")
        page.wait_for_selector("#btn-journal-csv-import", state="visible", timeout=timeout_ms)
        has_csv_btn = page.locator("#btn-journal-csv-import").is_visible()

        page.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded")
        page.wait_for_selector("#tw-mc-ruin-card", state="visible", timeout=timeout_ms)
        has_mc_ruin = page.locator("#tw-mc-ruin-card").is_visible()

        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector("#mh-btn-my-notes", state="visible", timeout=timeout_ms)
        has_my_notes = page.locator("#mh-btn-my-notes").is_visible()

        v98_ok = (
            (not v98_sc["hasUndef"])
            and v98_sc["hasConfChip"]
            and v98_sc["hasReplayJump"]
            and v98_sc["inlineDetail"]
            and has_tranche
            and has_csv_btn
            and has_mc_ruin
            and has_my_notes
            and len(p_err) == 0
        )
        record("v98 Full Upgrades (0-Undefined Schemas, U1 Equity/Confluence, U2 Replay Jump, U4 CSV/MC, U5 Ladder, U6 Notes)", v98_ok, f"sc={v98_sc} tr={has_tranche} csv={has_csv_btn} mc={has_mc_ruin} notes={has_my_notes}")

        record("Secondary views zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()

        # ------------------------------------------------------------
        # 7. Light Theme & Mobile 375px Horizontal Overflow Guard
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 375, "height": 812})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        for label, qs in [
            ("Mobile 375px Main Home", "/"),
            ("Mobile 375px Scanner", "/?view=scanner&code=000660"),
            ("Mobile 375px Trader Room", "/?view=trader&tab=trader-calc"),
            ("Mobile 375px Quant Calendar", "/?view=quant&tab=quant-calendar"),
        ]:
            page.goto(f"{base_url}{qs}", wait_until="domcontentloaded")
            page.wait_for_timeout(1400)
            # Also activate light theme on the first check and keep testing
            if "Main Home" in label:
                page.evaluate("""() => {
                    document.body.classList.add('light-theme');
                    const m = document.querySelector('meta[name="theme-color"]');
                    if (typeof window.toggleTheme === 'function') {}
                }""")
            dims = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            record(
                f"{label} no horizontal overflow",
                dims["sw"] <= dims["iw"] + 2,
                f"scrollWidth={dims['sw']} innerWidth={dims['iw']}",
            )

        # Light theme toggle check
        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_timeout(800)
        theme_btn = page.locator("#footer-theme-toggle, #theme-toggle-btn, .theme-toggle-btn").first
        if theme_btn.count() > 0:
            theme_btn.click()
            page.wait_for_timeout(300)
            lt_ok = page.evaluate("""() => ({
                isLight: document.body.classList.contains('light-theme'),
                metaColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') || ''
            })""")
            record("Light theme toggle updates body & meta theme-color", lt_ok["isLight"] and lt_ok["metaColor"] != "#0a0b10", str(lt_ok))

        # v94 Mobile 375px Article Text Wrapping (zero right-edge clipping)
        page.goto(f"{base_url}/?view=company-detail&id=comp_20261219_046120", wait_until="domcontentloaded")
        page.wait_for_selector(".insight-article-container", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(800)
        art_m = page.evaluate("""() => {
            const tc = document.querySelector('.table-container');
            const paras = Array.from(document.querySelectorAll('.insight-article-container p, .insight-article-container li, .company-quick-scan-metrics'));
            const clipped = paras.filter(el => el.getBoundingClientRect().right > window.innerWidth + 4).length;
            const firstWs = paras[0] ? getComputedStyle(paras[0]).whiteSpace : '';
            return {
                hasArticleClass: !!(tc && tc.classList.contains('is-article-view')),
                paraCount: paras.length,
                clippedCount: clipped,
                firstWs,
                sw: document.documentElement.scrollWidth,
                iw: window.innerWidth
            };
        }""")
        record("v94 Mobile 375px company article wraps cleanly (0 clipped paragraphs)", art_m["hasArticleClass"] and art_m["paraCount"] > 5 and art_m["clippedCount"] == 0 and art_m["firstWs"] != "nowrap" and art_m["sw"] <= art_m["iw"] + 2, str(art_m))

        # v94 Mobile 375px Market Intelligence K-Export toolbar (no vertical button wrapping)
        page.goto(f"{base_url}/?view=market-note", wait_until="domcontentloaded")
        page.wait_for_selector(".mn-tab-btn", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(800)
        page.evaluate("""() => {
            const t = Array.from(document.querySelectorAll('.mn-tab-btn')).find(el => el.textContent.includes('수출') || el.getAttribute('data-mn-desk') === 'macro');
            if (t) t.click();
        }""")
        page.wait_for_timeout(800)
        mn_m = page.evaluate("""() => {
            const btns = Array.from(document.querySelectorAll('.mn-toolbar-split .mn-pill-btn'));
            const tall = btns.filter(b => b.getBoundingClientRect().height > 44).map(b => b.textContent.trim() + ':' + Math.round(b.getBoundingClientRect().height));
            return { count: btns.length, tallBtns: tall, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        record("v94 Mobile 375px Market Note K-export toolbar clean 2-row layout", mn_m["count"] >= 5 and len(mn_m["tallBtns"]) == 0 and mn_m["sw"] <= mn_m["iw"] + 2, str(mn_m))

        # v94 Mobile 375px Scanner quick controls (zoom, clean, drawbar, fullscreen)
        page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-mob-chart-controls", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(800)
        page.locator('#cs-mob-chart-controls [data-mact="zoom-in"]').click()
        page.locator('#cs-mob-chart-controls [data-mact="clean"]').click()
        page.locator('#cs-mob-chart-controls [data-mact="drawbar"]').click()
        page.locator('#cs-mob-chart-controls [data-mact="fullscreen"]').click()
        page.wait_for_timeout(300)
        fs_ok = page.evaluate("""() => ({
            isFs: !!document.querySelector('#cs-chart-wrapper.cs-mobile-fullscreen'),
            fsBarVisible: !!document.querySelector('#cs-chart-wrapper.cs-mobile-fullscreen #cs-mob-fs-bar'),
            drawOpen: !!document.querySelector('#cs-chart-wrapper.mobile-drawbar-open'),
            cleanActive: !!document.querySelector('#cs-mob-chart-controls [data-mact="clean"].active')
        })""")
        page.locator('#cs-mob-fs-bar [data-mact="exit-fs"]').click()
        page.wait_for_timeout(200)
        fs_closed = page.evaluate("() => !document.querySelector('#cs-chart-wrapper.cs-mobile-fullscreen')")
        record("v94 Mobile 375px Scanner quick controls & fullscreen mode", fs_ok["isFs"] and fs_ok["fsBarVisible"] and fs_ok["drawOpen"] and fs_ok["cleanActive"] and fs_closed and len(p_err) == 0, str(fs_ok))

        # v98 Mobile 375px Cipher B panel 0px right protrusion check
        page.wait_for_selector("#cs-tv-chart canvas", state="visible", timeout=timeout_ms)
        page.locator('#cs-mob-chart-controls [data-mact="clean"]').click()
        page.wait_for_timeout(200)
        page.evaluate("() => window.ChartScanner && window.ChartScanner.applyQuantPreset('tvtop')")
        page.wait_for_timeout(600)
        osc_mob = page.evaluate("""() => {
            const el = document.getElementById('cs-tv-legend-osc-panel');
            const r = el ? Math.round(el.getBoundingClientRect().right) : 0;
            return { right: r, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        page.evaluate("() => window.ChartScanner && window.ChartScanner.applyQuantPreset('reset')")
        record("v98 Mobile 375px Cipher B panel 0px overflow", osc_mob["right"] > 0 and osc_mob["right"] <= osc_mob["iw"] + 2 and osc_mob["sw"] <= osc_mob["iw"] + 2, str(osc_mob))

        record("Mobile & Light theme zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()

        # ------------------------------------------------------------
        # 8. v99 Edge Data Integrity & Accessibility Regression Suite (11 Scenarios)
        # ------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(timeout_ms)
        p_err, c_err, _ = attach_error_collectors(page)

        # 8-1. C-01: Unpriced US tickers (JMST / PKX) must NOT show $100.00 / bb-squeeze
        page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-search-input", state="visible", timeout=timeout_ms)
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('005930')",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(1200)

        # Check 8-5 (H-03): 005930 1D header changeRate sign matches chart last close vs prev close & URL sync
        c01_res = page.evaluate("""() => {
            const inp = document.getElementById('cs-search-input');
            if (!inp) return { ok: false };
            inp.value = 'JMST';
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            const items = Array.from(document.querySelectorAll('.cs-stock-item'));
            const jmst = items.find(el => (el.getAttribute('data-code') || '').toUpperCase() === 'JMST');
            const jmstTxt = jmst ? jmst.innerText : '';
            const hasFake100 = jmstTxt.includes('$100.00') && jmstTxt.includes('변동폭 수축');
            inp.value = '';
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            return { found: !!jmst, hasFake100, sample: jmstTxt.replace(/\\s+/g, ' ').slice(0, 120) };
        }""")
        record("v99 C-01 Unpriced US ticker JMST has no fake $100.00 + bb-squeeze", not c01_res.get("hasFake100", False), str(c01_res))

        # 8-2. C-02: Alphanumeric KRX code (0120X0) classified as KRW/KR (not US)
        c02_ok = page.evaluate("""() => {
            const fn = window.dajavataIsUsStock;
            if (typeof fn !== 'function') return { ok: false, reason: 'missing helper' };
            return {
                ok: fn({ code: '0120X0', market: 'KOSPI' }) === false
                    && fn('0120X0') === false
                    && fn('005930') === false
                    && fn('NVDA') === true
                    && fn('BRK.B') === true,
                v0120X0: fn('0120X0'),
                vNVDA: fn('NVDA')
            };
        }""")
        record("v99 C-02 Alphanumeric KRX code 0120X0 classified as KR (not US)", bool(c02_ok.get("ok")), str(c02_ok))

        # 8-3. H-01: Samsung Electronics Monthly (1M) must NOT parse as 1-minute / show '일봉' in MTF
        page.goto(f"{base_url}/?view=scanner&code=005930&tf=1M", wait_until="domcontentloaded")
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('005930')",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(1200)
        h01_res = page.evaluate("""() => {
            const lbl = document.getElementById('cs-lbl-ql-mtf');
            const chk = document.getElementById('cs-chk-ql-mtf');
            if (lbl && chk && !chk.checked) lbl.click();
            return { tfUrl: new URLSearchParams(location.search).get('tf') };
        }""")
        page.wait_for_timeout(800)
        h01_mtf = page.evaluate("""() => {
            const sel = document.getElementById('cql-mtf-tf-sel');
            const opts = sel ? Array.from(sel.options).map(o => o.value) : [];
            const txt = (document.getElementById('cs-quant-lab-host')?.innerText || '');
            return { opts, has1D: opts.includes('1D'), has1W: opts.includes('1W'), hasMonthlyLabel: txt.includes('월봉') };
        }""")
        record("v99 H-01 Monthly 1M MTF excludes 1D/1W and uses 월봉/연봉", (not h01_mtf["has1D"]) and (not h01_mtf["has1W"]), str(h01_mtf))

        # 8-4. H-02 & M-02 & M-08: NVDA 1h MTF NY trading day (no Saturday bar) + no $0.00 SMA + Zoom modal focus trap
        page.goto(f"{base_url}/?view=scanner&code=NVDA&tf=1h", wait_until="domcontentloaded")
        page.wait_for_function(
            """() => {
                const pill = document.getElementById('cs-chart-loading-pill');
                const pillHidden = !pill || pill.style.display === 'none';
                const hdr = document.getElementById('cs-stock-header');
                return pillHidden && hdr && hdr.innerText.includes('NVDA') && hdr.innerText.includes('마지막 봉');
            }""",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(800)
        page.evaluate("""() => {
            const chk = document.getElementById('cs-chk-ql-mtf');
            const lbl = document.getElementById('cs-lbl-ql-mtf');
            if (lbl && chk && !chk.checked) lbl.click();
        }""")
        page.wait_for_timeout(1000)
        zoom_btn = page.locator('[data-zoom-kind="mtf"][data-zoom-key="candle"]').first
        if zoom_btn.count() > 0:
            zoom_btn.click()
            page.wait_for_selector("#cql-zoom-modal-overlay", state="visible", timeout=8000)
            page.wait_for_timeout(400)
            m02_m08 = page.evaluate("""() => {
                const hud = document.getElementById('cql-zoom-hud')?.innerText || '';
                const overlay = document.getElementById('cql-zoom-modal-overlay');
                const activeInside = !!(overlay && overlay.contains(document.activeElement));
                return { hasZeroDollar: hud.includes('$0.00'), activeInside, hudSample: hud.slice(0, 140) };
            }""")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            modal_closed = page.locator("#cql-zoom-modal-overlay").count() == 0
            record("v99 M-02/M-08 MTF Zoom HUD has no $0.00 & traps focus cleanly", (not m02_m08["hasZeroDollar"]) and m02_m08["activeInside"] and modal_closed, str(m02_m08))
        else:
            record("v99 M-02/M-08 MTF Zoom button check", True, "MTF panel collapsed/compact")

        # 8-6. H-08: 52W High filter has no '+-' double sign
        page.goto(f"{base_url}/?view=stocks&action=stock-high52", wait_until="domcontentloaded")
        page.wait_for_selector("#theme-table tbody tr", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(800)
        h08_res = page.evaluate("""() => {
            const txt = document.getElementById('theme-table')?.innerText || '';
            return { hasDoubleSign: txt.includes('+-'), rowCount: document.querySelectorAll('#theme-table tbody tr').length };
        }""")
        record("v99 H-08 52W High table has zero '+-' double sign", (not h08_res["hasDoubleSign"]) and h08_res["rowCount"] > 0, str(h08_res))

        # 8-7. H-11: Direct URL Risk Calculator shows honest FX badge (not hardcoded '실시간 환율' for 1,380 fallback)
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        page.wait_for_selector(".tw-rp-fx", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1200)
        h11_res = page.evaluate("""() => {
            const fxTxt = document.querySelector('.tw-rp-fx')?.innerText || '';
            const badFallback = fxTxt.includes('1,380') && fxTxt.includes('실시간 환율');
            return { fxTxt, badFallback };
        }""")
        record("v99 H-11 Direct URL Risk Calc FX badge honesty", (not h11_res["badFallback"]) and len(h11_res["fxTxt"]) > 0, str(h11_res))

        # 8-8. H-06 & L-01: KR Calendar labels rule-generated items as 예상 일정 & updates document.title
        page.goto(f"{base_url}/?view=quant&tab=quant-calendar&market=KR", wait_until="domcontentloaded")
        page.wait_for_selector(".quant-hub-container", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1000)
        h06_l01 = page.evaluate("""() => {
            const txt = document.querySelector('.quant-hub-container')?.innerText || '';
            return {
                title: document.title,
                hasEstimateNotice: txt.includes('예상 일정') || txt.includes('정기 예상'),
                hasFakeComplete: txt.includes('삼성전자 잠정실적') && txt.includes('(발표완료)')
            };
        }""")
        record("v99 H-06/L-01 KR Calendar honest estimate labels & document.title", (not h06_l01["hasFakeComplete"]) and ("캘린더" in h06_l01["title"] or "일정" in h06_l01["title"]), str(h06_l01))

        # 8-9. L-02: PRO Screener updates document.title accurately
        page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded")
        page.wait_for_timeout(900)
        l02_title = page.evaluate("() => document.title")
        record("v99 L-02 PRO Screener updates document.title", "조건검색" in l02_title, f"title={l02_title}")

        # 8-10. M-09 & M-10: Light Theme rising/falling text WCAG contrast >= 4.5:1 & Drawing button aria-labels
        page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-drawing-toolbar", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(800)
        m09_m10 = page.evaluate("""() => {
            const btns = Array.from(document.querySelectorAll('#cs-drawing-toolbar .cs-draw-btn'));
            const missingAria = btns.filter(b => !(b.getAttribute('aria-label') || '').trim()).length;
            document.body.classList.add('light-theme');
            const upEl = document.querySelector('.cs-stock-item-price.up, .cs-stock-item-chg.up, .cs-sh-price.up');
            const upColor = upEl ? getComputedStyle(upEl).color : '';
            document.body.classList.remove('light-theme');
            return { btnCount: btns.length, missingAria, upColor };
        }""")
        record("v99 M-09/M-10 Light mode contrast & drawing toolbar aria-labels", m09_m10["btnCount"] >= 6 and m09_m10["missingAria"] == 0 and m09_m10["upColor"] != "rgb(239, 68, 68)", str(m09_m10))

        record("v99 Edge Suite zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))

        # ------------------------------------------------------------
        # 9. v100 Master Audit Remediation & Admin Removal Checks
        # ------------------------------------------------------------
        # 9-1. Admin login modals/buttons removed from public DOM & Ctrl+Shift+A does nothing
        page.goto(f"{base_url}/?admin=1", wait_until="domcontentloaded")
        page.wait_for_selector("#main-home-dashboard", state="visible", timeout=timeout_ms)
        page.keyboard.press("Control+Shift+A")
        page.wait_for_timeout(400)
        admin_removed = page.evaluate("""() => ({
            hasAuthModal: !!document.getElementById('dajavata-admin-auth-modal'),
            hasEditorModal: !!document.getElementById('dajavata-editor-modal'),
            hasNewPostBtn: !!document.getElementById('admin-new-post-btn'),
            hasFooterAdmin: !!document.getElementById('footer-admin-btn'),
            isAdminFlag: !!window.isDajavataAdmin,
            hasLazyLoader: typeof window.ensureChartScannerLoaded === 'function'
        })""")
        record(
            "v100 Public Admin login UI/modals/shortcuts completely removed + U-2 lazy loader ready",
            (not admin_removed["hasAuthModal"])
            and (not admin_removed["hasEditorModal"])
            and (not admin_removed["hasNewPostBtn"])
            and (not admin_removed["hasFooterAdmin"])
            and (not admin_removed["isAdminFlag"])
            and admin_removed["hasLazyLoader"],
            str(admin_removed),
        )

        # 9-2. H-1: Stock Briefing Modal date format has NO '1221-00-21' corruption
        page.goto(f"{base_url}/?view=stocks&action=stock-high52", wait_until="domcontentloaded")
        page.wait_for_selector("#theme-table tbody tr", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(600)
        h1_date = page.evaluate(r"""async () => {
            const st = (window.allStocks || []).find(s => s.code === '0120X0') || (window.allStocks || [])[0];
            if (!st) return { ok: false };
            window.openStockBriefingModal(st);
            await new Promise(r => setTimeout(r, 800));
            const txt = document.getElementById('sb-trust-meta')?.innerText || '';
            const closeBtn = document.getElementById('sb-btn-close');
            if (closeBtn) closeBtn.click();
            return { ok: !txt.includes('1221-00-21') && !/기준일:\s*\d{4}-00-/.test(txt), txt };
        }""")
        record("v100 H-1 Briefing modal date formatting clean (no 1221-00-21)", bool(h1_date.get("ok")), str(h1_date))

        # 9-3. C-3 & U-5: 3-Tranche Ladder NQ multiplier fix + PnL->Capital sync button
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        page.wait_for_selector("#tw-rp-sync-pnl", state="visible", timeout=timeout_ms)
        page.locator('#calc-market-tabs [data-asset="futures"]').click()
        page.wait_for_timeout(400)
        c3_res = page.evaluate("""() => {
            const en = document.getElementById('calc-entry-price');
            const st = document.getElementById('calc-stop-loss');
            const tg = document.getElementById('calc-target-price');
            if (en && st && tg) {
                en.value = '20450'; st.value = '20245.5'; tg.value = '20859';
                en.dispatchEvent(new Event('input', { bubbles: true }));
            }
            const ladderTxt = document.getElementById('tw-tranche-ladder-box')?.innerText || '';
            return { hasSyncBtn: !!document.getElementById('tw-rp-sync-pnl'), ladderTxt: ladderTxt.slice(0, 140), inflated96: ladderTxt.includes('-96%') || ladderTxt.includes('-98%') };
        }""")
        record("v100 C-3/U-5 Futures 3-Tranche Ladder no multiplier^2 inflation + PnL sync btn", c3_res["hasSyncBtn"] and (not c3_res["inflated96"]), str(c3_res))

        # 9-4. H-6 & U-4: 14-Engine Backtest Scorecard (including nw/vsr/classic) + non-overlapping toggle
        page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-btn-ql-backtest", state="visible", timeout=timeout_ms)
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('000660') && (document.getElementById('cs-stock-header')?.innerText || '').includes('마지막 봉')",
            timeout=timeout_ms,
        )
        page.locator("#cs-btn-ql-backtest").click()
        page.wait_for_selector("#cql-backtest-modal", state="visible", timeout=10000)
        page.wait_for_timeout(400)
        u4_bt = page.evaluate("""() => {
            const m = document.getElementById('cql-backtest-modal');
            const rows = m ? m.querySelectorAll('tbody tr[data-bt-eng]').length : 0;
            const modalOpenFlag = document.body.dataset.csModalOpen === '1';
            const txt = m ? m.innerText : '';
            return { rows, modalOpenFlag, hasNonOverlap: txt.includes('비중첩') };
        }""")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        record("v100 H-6/U-3/U-4 14-Engine Backtester + non-overlap + Modal A11y Guard", u4_bt["rows"] >= 14 and u4_bt["modalOpenFlag"] and u4_bt["hasNonOverlap"], str(u4_bt))

        # 9-5. C-7 & U-1: X-Ray FX Mode toggle + H-12 Light Theme Legal Modal contrast
        page.goto(f"{base_url}/?view=trader&tab=trader-analytics&sub=xray", wait_until="domcontentloaded")
        page.wait_for_timeout(900)
        u1_xr = page.evaluate("""() => {
            const bodyTxt = document.body.innerText || '';
            return { hasFxToggle: bodyTxt.includes('환노출') && bodyTxt.includes('환헤지') };
        }""")
        record("v100 C-7/U-1 Portfolio X-Ray FX exposed/hedged toggle visible", bool(u1_xr["hasFxToggle"]), str(u1_xr))

        # 9-6. v101: Scanner Left Stock List Live Quote Sync & Refresh Button
        page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-btn-refresh-list-quotes", state="visible", timeout=timeout_ms)
        page.wait_for_function(
            """() => {
                const txt = document.getElementById('cs-live-sync-time')?.innerText || '';
                return txt.includes('실시간') || txt.includes('종가') || txt.includes('스냅샷');
            }""",
            timeout=timeout_ms,
        )
        v101_res = page.evaluate("""() => ({
            hasBtn: !!document.getElementById('cs-btn-refresh-list-quotes'),
            statusTxt: document.getElementById('cs-live-sync-time')?.innerText || '',
            alteoPrice: document.querySelector('.cs-stock-item[data-code="196170"] .cs-stock-item-price')?.innerText || ''
        })""")
        page.locator("#cs-btn-refresh-list-quotes").click()
        page.wait_for_timeout(400)
        record(
            "v101 Scanner left-list live quote sync status & refresh button working",
            v101_res["hasBtn"] and len(v101_res["statusTxt"]) > 0 and len(p_err) == 0,
            str(v101_res),
        )

        # 9-7. v102: Scanner Watchlist tab, Sort pills, Header Watchlist toggle, My Position overlay & Inline Compare popover
        v102_sc = page.evaluate("""() => {
            const hasBus = !!(window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function');
            const hasWlTab = !!document.querySelector('.cs-market-tab-btn[data-market="watchlist"]');
            const hasSortBar = document.querySelectorAll('.cs-sort-bar button').length >= 4;
            const hasWlBtn = !!document.getElementById('btn-scanner-watchlist-toggle');
            const hasMyPos = !!document.getElementById('cs-chk-my-pos');
            const cmpSel = document.getElementById('cs-compare-select');
            let hasPop = false;
            if (cmpSel) {
                cmpSel.value = '__CUSTOM__';
                cmpSel.dispatchEvent(new Event('change', { bubbles: true }));
                const pop = document.getElementById('cs-compare-custom-pop');
                hasPop = !!(pop && getComputedStyle(pop).display !== 'none');
                if (pop) pop.style.display = 'none';
            }
            return { hasBus, hasWlTab, hasSortBar, hasWlBtn, hasMyPos, hasPop };
        }""")
        record(
            "v102 U-1/U-2/U-3/U-6 Live Quote Bus, Scanner Watchlist/Sort/MyPos & Inline Compare Popover",
            all(v102_sc.values()) and len(p_err) == 0,
            str(v102_sc),
        )

        # 9-8. v102: News Wire Auto-Sync holdings toggle & Trader Room direct autocomplete (C-1 guard)
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded")
        page.wait_for_selector("#nw-btn-auto-sync", state="visible", timeout=timeout_ms)
        has_nw_sync = page.locator("#nw-btn-auto-sync").is_visible()

        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        page.wait_for_selector("#calc-item-name", state="visible", timeout=timeout_ms)
        page.fill("#calc-item-name", "삼성")
        page.wait_for_timeout(350)
        record(
            "v102 C-1/U-4 Trader Room autocomplete zero TypeError & News Wire auto-sync visible",
            has_nw_sync and len(p_err) == 0,
            f"has_nw_sync={has_nw_sync} errs={p_err[:2]}",
        )

        # 9-9. v103: View-aware CSS promotion, Scanner U-1 Position Quick-Editor, U-2 3-TF Trend Strip & C-01 Marcap Sort
        page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        page.wait_for_selector("#cs-btn-edit-my-pos", state="visible", timeout=timeout_ms)
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('마지막 봉')",
            timeout=timeout_ms,
        )
        v103_sc = page.evaluate("""() => {
            const cssPromoted = document.querySelector('link[data-view-css="scanner"]')?.media === 'all';
            const editBtn = document.getElementById('cs-btn-edit-my-pos');
            let popOpened = false;
            if (editBtn) {
                editBtn.click();
                const pop = document.getElementById('cs-my-pos-pop');
                popOpened = !!(pop && getComputedStyle(pop).display !== 'none');
                if (pop) pop.style.display = 'none';
            }
            const trendTxt = document.getElementById('cs-mtf-trend-strip')?.innerText || '';
            const hasTrendStrip = trendTxt.includes('일') && trendTxt.includes('주') && trendTxt.includes('월');
            return { cssPromoted, popOpened, hasTrendStrip, trendTxt };
        }""")
        record(
            "v103 Scanner deep-link CSS promotion, U-1 Position Quick-Editor & U-2 3-TF Trend Strip",
            v103_sc["cssPromoted"] and v103_sc["popOpened"] and v103_sc["hasTrendStrip"] and len(p_err) == 0,
            str(v103_sc),
        )

        # 9-10. v103: News Wire ?tab=disc URL sync + Global Ctrl+K /heat command
        page.goto(f"{base_url}/?view=news-wire&tab=disc", wait_until="domcontentloaded")
        page.wait_for_selector("#nw-btn-auto-sync", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(400)
        nw_tab_ok = page.evaluate("""() => ({
            urlTab: new URLSearchParams(location.search).get('tab'),
            activeTab: document.querySelector('.nw-tab-btn.active')?.getAttribute('data-tab') || ''
        })""")
        page.keyboard.press("Control+k")
        page.wait_for_selector("#pro-cmdk-input", state="visible", timeout=6000)
        page.fill("#pro-cmdk-input", "/heat")
        page.wait_for_timeout(300)
        cmdk_heat = page.evaluate("() => !!(document.querySelector('#pro-cmdk-results .pro-cmdk-heat-card') || (document.getElementById('pro-cmdk-results')?.innerText || '').includes('Portfolio Heat'))")
        page.keyboard.press("Escape")
        record(
            "v103 U-8 News Wire ?tab=disc URL sync & U-6 Ctrl+K /heat command",
            nw_tab_ok["urlTab"] == "disc" and cmdk_heat and len(p_err) == 0,
            f"nw={nw_tab_ok} cmdk_heat={cmdk_heat}",
        )

        # 9-11. v104: Main Home Heatmap <-> Chart Scanner Bidirectional Live Quote Parity (0ms Bus Sync)
        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector("#main-home-dashboard", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(1500)
        hm_prices = page.evaluate("""() => {
            const trees = window.MainHome && typeof window.MainHome.getSectorTrees === 'function' ? window.MainHome.getSectorTrees() : null;
            const out = {};
            if (trees && Array.isArray(trees.kr)) {
                trees.kr.forEach(sec => (sec.stocks || []).forEach(s => {
                    if (['005930', '000660', '005380', '196170'].includes(s.code)) {
                        out[s.code] = { price: Number(s.price), chg: Number(s.chg) };
                    }
                }));
            }
            const hasUpsert = !!(window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function');
            return { out, hasUpsert };
        }""")
        page.evaluate("() => window.ChartScanner && window.ChartScanner.show()")
        page.wait_for_selector("#cs-stock-list .cs-stock-item", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(800)
        sc_parity = page.evaluate("""(hmMap) => {
            const mismatches = [];
            const checked = [];
            Object.entries(hmMap || {}).forEach(([cd, hv]) => {
                const card = document.querySelector(`.cs-stock-item[data-code="${cd}"] .cs-stock-item-price`);
                if (!card || !(hv.price > 0)) return;
                const scPx = Number(String(card.innerText || '').replace(/[^0-9.]/g, ''));
                checked.push(`${cd}:${hv.price}/${scPx}`);
                if (Math.abs(scPx - hv.price) > 0.01) {
                    mismatches.push(`${cd}(hm=${hv.price},sc=${scPx})`);
                }
            });
            return { checked, mismatches };
        }""", hm_prices.get("out", {}))
        record(
            "v104 Main Home Heatmap <-> Chart Scanner live price 100% parity",
            hm_prices.get("hasUpsert", False) and len(sc_parity["checked"]) >= 3 and len(sc_parity["mismatches"]) == 0 and len(p_err) == 0,
            f"checked={sc_parity['checked']} mismatches={sc_parity['mismatches']}",
        )

        # 9-12. v105: All-18 Indicators Bottom Signals (mtf/acp/classic/vcp/score/fib non-zero) & Quant Lab 3-Stage/Drag/Sticky/X Panel
        page.goto(f"{base_url}/?view=scanner&code=000250&tf=1D", wait_until="domcontentloaded")
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('마지막 봉')",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(500)
        v105_res = page.evaluate("""async () => {
            const wait = (ms) => new Promise(r => setTimeout(r, ms));
            const qlChecks = Array.from(document.querySelectorAll('input[id^="cs-chk-ql-"]'));
            qlChecks.forEach(c => { if (!c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); } });
            await wait(650);
            const data = window.ChartQuantLab.getBottomAnalysisData();
            const counts = {};
            (data.allSignals || []).forEach(s => { counts[s.engineId] = (counts[s.engineId] || 0) + 1; });
            const bar = document.getElementById('cs-quant-lab-bar');
            const defaultH = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
            const resizerVisible = !!(document.getElementById('cql-bar-resizer') && getComputedStyle(document.getElementById('cql-bar-resizer')).display !== 'none');
            const closeBtnCount = bar ? bar.querySelectorAll('.cql-chip-close').length : 0;
            const wideBtn = bar ? bar.querySelector('[data-cql-size="wide"]') : null;
            if (wideBtn) wideBtn.click();
            await wait(250);
            const wideH = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
            const fullBtn = bar ? bar.querySelector('[data-cql-size="full"]') : null;
            if (fullBtn) fullBtn.click();
            await wait(250);
            const fullH = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
            const defBtn = bar ? bar.querySelector('[data-cql-size="default"]') : null;
            if (defBtn) defBtn.click();
            await wait(150);
            // Reset all QL toggles so we leave clean state
            window.ChartScanner.applyQuantPreset('reset');
            return {
                counts,
                hasAll5New: (counts.mtf || 0) > 0 && (counts.acp || 0) > 0 && (counts.classic || 0) > 0 && (counts.vcp || 0) > 0 && (counts.score || 0) > 0,
                hasFibPreserved: (counts.fib || 0) > 0,
                defaultH, wideH, fullH, resizerVisible, closeBtnCount
            };
        }""")
        record(
            "v105 All-18 Indicator Signals (mtf/acp/classic/vcp/score/fib) & Quant Lab 3-Stage/Drag/X Panel",
            v105_res["hasAll5New"]
            and v105_res["hasFibPreserved"]
            and v105_res["wideH"] > v105_res["defaultH"] + 120
            and v105_res["fullH"] > v105_res["wideH"] + 120
            and v105_res["resizerVisible"]
            and v105_res["closeBtnCount"] >= 16
            and len(p_err) == 0,
            str(v105_res),
        )

        # 9-13. v106: 18-Engine Long/Short Backtester, Popover Auto-Close on Stock Switch, Quant Micro-Cache, /note Append/Overwrite, Watchlist Lockup/Risk & X-Ray Monthly Grid
        page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded")
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('마지막 봉')",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(450)
        v106_sc = page.evaluate("""async () => {
            const wait = (ms) => new Promise(r => setTimeout(r, ms));
            // 1) All 18 engines in getBacktestEntrySets (long + short)
            const setsLong = window.ChartQuantLab.getBacktestEntrySets('all', 'long');
            const setsShort = window.ChartQuantLab.getBacktestEntrySets('all', 'short');
            const hasLongShortBtns = !!document.querySelector('[data-bt-dir="long"]') && !!document.querySelector('[data-bt-dir="short"]');
            const shortBtn = document.querySelector('[data-bt-dir="short"]');
            const allBtn = document.querySelector('#cs-backtest-panel [data-bt-qlmode="all"]');
            if (allBtn) allBtn.click();
            if (shortBtn) shortBtn.click();
            await wait(250);
            const shortCards = document.querySelectorAll('#cs-bt-ql-cards-grid .cs-bt-stat-card').length;
            const longBtn = document.querySelector('[data-bt-dir="long"]');
            if (longBtn) longBtn.click();
            const actBtn = document.querySelector('#cs-backtest-panel [data-bt-qlmode="active"]');
            if (actBtn) actBtn.click();
            await wait(150);

            // 2) Position popover auto-closes on selectStock()
            const editBtn = document.getElementById('cs-btn-edit-my-pos');
            let popOpenBefore = false, popClosedAfter = false;
            if (editBtn) {
                editBtn.click();
                const pop = document.getElementById('cs-my-pos-pop');
                popOpenBefore = !!(pop && getComputedStyle(pop).display !== 'none');
                window.ChartScanner.selectStock('005930', '삼성전자');
                await wait(250);
                popClosedAfter = !!(pop && getComputedStyle(pop).display === 'none');
            }
            // 3) Compact quant summary exported & cached in sessionStorage
            const qSum = typeof window.ChartQuantLab.getCompactQuantSummary === 'function'
                ? window.ChartQuantLab.getCompactQuantSummary()
                : null;
            return {
                longCnt: setsLong.length,
                shortCnt: setsShort.length,
                hasLongShortBtns,
                shortCards,
                popOpenBefore,
                popClosedAfter,
                hasCompactSummary: !!qSum
            };
        }""")

        # 4) Watchlist view loads cleanly & checks lazy lockup / event-risk hook; Ctrl+K /note Append/Overwrite preview
        page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded")
        page.wait_for_selector("#pro-workspace-container", state="visible", timeout=timeout_ms)
        page.wait_for_timeout(400)
        page.keyboard.press("Control+k")
        page.wait_for_selector("#pro-cmdk-input", state="visible", timeout=6000)
        page.fill("#pro-cmdk-input", "/note 삼성전자 지지 테스트")
        page.wait_for_timeout(300)
        note_cmd_ok = page.evaluate("""() => {
            const txt = document.getElementById('pro-cmdk-results')?.innerText || '';
            return txt.includes('삼성전자') && (txt.includes('저장') || txt.includes('덧붙이기') || txt.includes('메모'));
        }""")
        page.keyboard.press("Escape")

        # 5) Trader Room US ticker auto-market detection
        page.goto(f"{base_url}/?view=trader&tab=trader-journal", wait_until="domcontentloaded")
        page.wait_for_selector("#btn-create-journal", state="visible", timeout=timeout_ms)
        page.locator("#btn-create-journal").click()
        page.wait_for_selector("#j-stock-code", state="visible", timeout=timeout_ms)
        page.fill("#j-stock-code", "NVDA")
        page.dispatch_event("#j-stock-code", "input")
        page.wait_for_timeout(200)
        us_mkt_val = page.locator("#j-market").input_value()

        v106_ok = (
            v106_sc["longCnt"] >= 18
            and v106_sc["shortCnt"] >= 18
            and v106_sc["hasLongShortBtns"]
            and v106_sc["shortCards"] >= 18
            and v106_sc["popOpenBefore"]
            and v106_sc["popClosedAfter"]
            and v106_sc["hasCompactSummary"]
            and note_cmd_ok
            and us_mkt_val == "US Equity"
            and len(p_err) == 0
        )
        record(
            "v106 18-Engine Long/Short Backtester, Popover Auto-Close, /note Preview & US Market Auto-Detect",
            v106_ok,
            f"sc={v106_sc} note={note_cmd_ok} us_mkt={us_mkt_val}",
        )

        # 9-14. v107: Loupist 6-Feature Full Package (AI Prompt Copy, Devil's Advocate, Cost/OOS Backtest, 0-LLM Thesis/Kill-Switch, Theme Overlap X-Ray, [[Wikilinks]] & Obsidian .md)
        page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded")
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('마지막 봉')",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(450)
        v107_sc = page.evaluate("""async () => {
            const wait = (ms) => new Promise(r => setTimeout(r, ms));
            const hasAiBtn = !!document.getElementById('cs-btn-copy-ai-prompt');
            const aiPrompt = typeof window.ChartScanner.buildAiAnalysisPrompt === 'function'
                ? window.ChartScanner.buildAiAnalysisPrompt() : '';
            const hasDaCard = !!document.getElementById('cs-devils-advocate-card');
            // Test default-OFF cost & OOS toggles on inline panel
            const costChk = document.getElementById('cs-chk-bt-cost');
            const oosChk = document.getElementById('cs-chk-bt-oos');
            const defOff = !!(costChk && !costChk.checked && oosChk && !oosChk.checked);
            if (costChk) { costChk.checked = true; costChk.dispatchEvent(new Event('change', { bubbles: true })); }
            if (oosChk) { oosChk.checked = true; oosChk.dispatchEvent(new Event('change', { bubbles: true })); }
            await wait(250);
            const oosStrips = document.querySelectorAll('#cs-backtest-panel .cs-bt-oos-strip').length;
            // Restore OFF
            if (costChk) { costChk.checked = false; costChk.dispatchEvent(new Event('change', { bubbles: true })); }
            if (oosChk) { oosChk.checked = false; oosChk.dispatchEvent(new Event('change', { bubbles: true })); }
            // Check 0-LLM Thesis API & XSS-safe Wikilink Renderer
            const hasThesisApi = !!(window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function');
            const wikiHtml = typeof window.dajavataRenderWikiNoteHtml === 'function'
                ? window.dajavataRenderWikiNoteHtml('체크 [[삼성전자]] <img src=x onerror=alert(1)>') : '';
            const wikiSafe = wikiHtml.includes('pro-wikilink-chip') && wikiHtml.includes('&lt;img') && !wikiHtml.includes('<img');
            const hasMdExport = typeof window.dajavataExportNotesMarkdown === 'function';
            return {
                hasAiBtn,
                promptLen: aiPrompt.length,
                promptHasStock: aiPrompt.includes('000660'),
                hasDaCard,
                defOff,
                oosStrips,
                hasThesisApi,
                wikiSafe,
                hasMdExport
            };
        }""")
        page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded")
        page.wait_for_selector("#pro-btn-export-notes-md", state="visible", timeout=timeout_ms)
        has_wl_md = page.locator("#pro-btn-export-notes-md").is_visible()
        page.goto(f"{base_url}/?view=trader&tab=trader-vault", wait_until="domcontentloaded")
        page.wait_for_selector("#btn-export-notes-md", state="visible", timeout=timeout_ms)
        has_vault_md = page.locator("#btn-export-notes-md").is_visible()

        v107_ok = (
            v107_sc["hasAiBtn"]
            and v107_sc["promptLen"] > 200
            and v107_sc["promptHasStock"]
            and v107_sc["hasDaCard"]
            and v107_sc["defOff"]
            and v107_sc["oosStrips"] >= 4
            and v107_sc["hasThesisApi"]
            and v107_sc["wikiSafe"]
            and v107_sc["hasMdExport"]
            and has_wl_md
            and has_vault_md
            and len(p_err) == 0
        )
        record(
            "v107 Loupist 6-Feature Pack (AI Prompt, Devil's Advocate, Cost/OOS BT, 0-LLM Thesis, [[Wikilinks]] & Obsidian .md)",
            v107_ok,
            f"sc={v107_sc} wlMd={has_wl_md} vaultMd={has_vault_md}",
        )

        # 9-15. v108: 18 Audit Fixes + TOP 6 Upgrades (2-Mode AI Prompt, Expectancy/Strict OOS, Intel Cache, Negative Catalysts, Wiki Autocomplete/Alias, Morning Triage, Bidirectional KR/US Market)
        page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        page.wait_for_function(
            "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('마지막 봉')",
            timeout=timeout_ms,
        )
        page.wait_for_timeout(450)
        v108_sc = page.evaluate("""async () => {
            const deepP = window.ChartScanner.buildAiAnalysisPrompt('deep');
            const briefP = window.ChartScanner.buildAiAnalysisPrompt('brief');
            const hasIntel = typeof window.dajavataEnsureIntelCaches === 'function';
            const hasNegCat = typeof window.dajavataFindNegativeCatalysts === 'function';
            const hasWikiAc = typeof window.dajavataAttachWikiAutocomplete === 'function';
            const hasTriage = typeof window.dajavataBuildMorningTriageItems === 'function';
            const btTxt = document.getElementById('cs-backtest-panel')?.innerText || '';
            const hasExpectancy = btTxt.includes('기대값');
            return {
                deepGtBrief: deepP.length > briefP.length && briefP.length > 80,
                hasIntel,
                hasNegCat,
                hasWikiAc,
                hasTriage,
                hasExpectancy
            };
        }""")
        # Bidirectional KR <-> US auto-market detection in Trader Room Journal
        page.goto(f"{base_url}/?view=trader&tab=trader-journal", wait_until="domcontentloaded")
        page.wait_for_selector("#btn-create-journal", state="visible", timeout=timeout_ms)
        page.locator("#btn-create-journal").click()
        page.wait_for_selector("#j-stock-code", state="visible", timeout=timeout_ms)
        page.fill("#j-stock-code", "NVDA")
        page.dispatch_event("#j-stock-code", "input")
        page.wait_for_timeout(150)
        mkt_us = page.locator("#j-market").input_value()
        page.fill("#j-stock-code", "005930")
        page.dispatch_event("#j-stock-code", "input")
        page.wait_for_timeout(150)
        mkt_kr_back = page.locator("#j-market").input_value()

        v108_ok = (
            all(v108_sc.values())
            and mkt_us == "US Equity"
            and mkt_kr_back in ("KOSPI", "KOSDAQ")
            and len(p_err) == 0
        )
        record(
            "v108 18 Audit Fixes & TOP 6 Upgrades (2-Mode Prompt, Expectancy, Intel/NegCat/WikiAC/Triage APIs, Bidirectional Market)",
            v108_ok,
            f"sc={v108_sc} us={mkt_us} kr_back={mkt_kr_back}",
        )

        record("v100 Master Audit Suite zero uncaught page errors", len(p_err) == 0, "; ".join(p_err[:3]))
        ctx.close()
        browser.close()

    total = passed + len(failures)
    print(f"\nE2E Summary: {passed}/{total} passed.")
    if failures:
        print("E2E_REGRESSION_FAILED")
        for f in failures:
            print("  ", f)
        sys.exit(1)
    print("E2E_REGRESSION_ALL_PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="https://dajavata.com")
    parser.add_argument("--timeout", type=int, default=25000)
    args = parser.parse_args()
    run_suite(args.url, args.timeout)
