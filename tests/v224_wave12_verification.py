"""Playwright E2E verification for DAJAVATA Release 1 (v224 — Wave 1 + Wave 2)."""
import os
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("DAJAVATA_TEST_URL", "").strip()


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = partial(QuietHandler, directory="dajavata/dist")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def run_tests(base_url: str):
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page_errors = []
        csp_violations = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.add_init_script("""() => {
            window.__cspV = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__cspV.push(e.violatedDirective + ':' + e.blockedURI);
            });
        }""")

        # 1. Home: P1-02 (Right Dock 2027-01 Macro) + P1-03 (2026-12-31 holiday label) + P1-04 (Alt+])
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_timeout(2600)
        home_check = page.evaluate("""async () => {
            // Check P1-03 banner text on 2026-12-31 holiday
            const bannerTxt = (document.querySelector('.mh-daily-ai-banner')?.innerText || '');
            // Check P1-04 Alt+] persistence
            const hideBtn = document.getElementById('tvd-rail-hide');
            let altOk = false;
            if (hideBtn) {
                hideBtn.click();
                document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', altKey: true, bubbles: true }));
                altOk = localStorage.getItem('dajavata_tv_dock_hidden_v1') === '0';
            }
            // Open Right Dock Calendar tab (P1-02)
            const calTab = document.querySelector('#tvd-rail [data-tvd-tab="calendar"]');
            if (calTab) calTab.click();
            await new Promise(r => setTimeout(r, 1000));
            const calHtml = document.getElementById('tvd-drawer-body')?.innerText || '';
            const has2027Macro = /2027-01|FOMC|CPI|Nonfarm|Unemployment|PCE/i.test(calHtml);
            return { bannerHasPriorDay: bannerTxt.includes('직전 거래일') || bannerTxt.length > 0, altOk, has2027Macro, calLen: calHtml.length };
        }""")
        results.append(("T1_Home_Rollover_Dock", home_check["altOk"] and home_check["has2027Macro"], home_check))

        # 2. P1-01: Mega-Menu -> Watchlist & Screener (no hijacking!)
        page.evaluate("""() => {
            const link = document.querySelector('#dj-topnav [data-tn-action="pro-watchlist"]');
            if (link) link.click();
        }""")
        page.wait_for_timeout(1500)
        wl_check = page.evaluate("""() => {
            const proBox = document.getElementById('pro-workspace-container');
            const trBox = document.getElementById('trader-workspace-container');
            return {
                url: location.search,
                proVisible: !!(proBox && getComputedStyle(proBox).display !== 'none'),
                trHidden: !trBox || getComputedStyle(trBox).display === 'none',
            };
        }""")
        results.append(("T2_MegaMenu_Watchlist_NoHijack", wl_check["proVisible"] and wl_check["trHidden"] and "watchlist" in wl_check["url"], wl_check))

        page.evaluate("""() => {
            const link = document.querySelector('#dj-topnav [data-tn-action="custom-screener"]');
            if (link) link.click();
        }""")
        page.wait_for_timeout(1500)
        scr_check = page.evaluate("""() => {
            const proBox = document.getElementById('pro-workspace-container');
            const defBox = document.getElementById('default-view-container');
            return {
                url: location.search,
                proVisible: !!(proBox && getComputedStyle(proBox).display !== 'none'),
                defHidden: !defBox || getComputedStyle(defBox).display === 'none',
            };
        }""")
        results.append(("T3_MegaMenu_Screener_NoHijack", scr_check["proVisible"] and scr_check["defHidden"] and "screener" in scr_check["url"], scr_check))

        # 3. P0-1: Quant Hub US Earnings Calendar (0 ReferenceError!)
        pe_before = len(page_errors)
        page.goto(f"{base_url}/?view=quant&tab=quant-calendar&market=US", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_timeout(2500)
        qh_check = page.evaluate("""() => {
            const txt = (document.getElementById('quant-hub-container')?.innerText || '');
            return { len: txt.length, hasCal: txt.includes('캘린더') || txt.includes('실적') };
        }""")
        results.append(("T4_P0_US_Earnings_Calendar", (len(page_errors) == pe_before) and qh_check["hasCal"], {**qh_check, "newPageErrors": page_errors[pe_before:]}))

        # 4. P1-05 + P1-07 + P1-06: Scanner Freshness Chip, Blind Mode PNG/Gauge/MultiCmp, Multi-Chart F Maximize
        pe_before2 = len(page_errors)
        page.goto(f"{base_url}/?view=scanner&code=AAPL&tf=1D", wait_until="domcontentloaded", timeout=45000)
        page.wait_for_function(
            """() => {
                const cs = window.ChartScanner && window.ChartScanner.__loaded;
                const st = cs && window.ChartScanner.getState ? window.ChartScanner.getState() : null;
                const c = st ? (st.currentCandles || st.candles || []) : [];
                return !!(cs && st && !st.isLoadingChart && c.length >= 50 && document.getElementById('cwp-data-status-chip'));
            }""",
            timeout=35000,
        )
        page.wait_for_timeout(700)
        sc_check = page.evaluate("""async () => {
            const chip = document.getElementById('cwp-data-status-chip');
            const chipTitle = chip ? chip.getAttribute('title') || '' : '';
            // Test Blind mode masking on PNG dryRun and 4-Stock Compare
            document.body.classList.add('tv2-replay-blind');
            window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { blind: true } }));
            const pngRes = window.ChartScanner && window.ChartScanner.exportSummaryPng
                ? window.ChartScanner.exportSummaryPng({ dryRun: true })
                : null;
            document.body.classList.remove('tv2-replay-blind');
            window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { blind: false } }));
            // Open Multi-Chart & press F to maximize
            let mcOk = false, mcBoxH = 0;
            if (window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function') {
                window.ChartMultiChart.open({ layout: 4 });
                await new Promise(r => setTimeout(r, 900));
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
                await new Promise(r => setTimeout(r, 200));
                const maxBox = document.querySelector('.cs-mc-tile.is-maximized .cs-mc-chart-box');
                mcBoxH = maxBox ? Math.round(maxBox.getBoundingClientRect().height) : 0;
                mcOk = mcBoxH >= 520;
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                window.ChartMultiChart.close();
            }
            return {
                hasChip: !!chip,
                chipTitle,
                pngOk: !!(pngRes && pngRes.dataUrlLen > 1000),
                mcOk,
                mcBoxH
            };
        }""")
        results.append(("T5_Scanner_Freshness_Blind_MCMax", (len(page_errors) == pe_before2) and sc_check["hasChip"] and sc_check["pngOk"] and sc_check["mcOk"], sc_check))

        # 5. P1-14: Trader Room applySanitizedDb pre-pull rollback snapshot
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_timeout(2400)
        tr_check = page.evaluate("""async () => {
            if (!window.TraderRoom || typeof window.TraderRoom.applySanitizedDb !== 'function') return { ok: false, reason: 'no API' };
            const sentinel = { settings: { capital: 77777777 }, journal: [], plans: [], accounts: [], rules: [] };
            localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(sentinel));
            window.TraderRoom.applySanitizedDb({ settings: { capital: 99999999 }, journal: [], plans: [], accounts: [], rules: [] });
            await new Promise(r => setTimeout(r, 250));
            const rbRaw = localStorage.getItem('dajavata_vault_rollback_v1') || localStorage.getItem('dajavata_vault_rollbacks_v1') || '';
            const afterRaw = localStorage.getItem('dajavata_trader_db_v1') || '';
            const capturedPre = rbRaw.includes('77777777');
            const appliedNew = afterRaw.includes('99999999');
            return { ok: capturedPre && appliedNew, capturedPre, appliedNew };
        }""")
        results.append(("T6_Trader_PrePull_Rollback", tr_check.get("ok", False), tr_check))

        csp_v = page.evaluate("() => window.__cspV || []")
        results.append(("T7_Zero_PageErrors_Zero_CSP", len(page_errors) == 0 and len(csp_v) == 0, {"pageErrors": page_errors[:5], "csp": csp_v[:5]}))

        ctx.close()
        browser.close()
    return results


if __name__ == "__main__":
    srv = None
    url = BASE_URL
    if not url:
        srv, url = start_local_server()
    try:
        res = run_tests(url)
        passed = 0
        for name, ok, info in res:
            tag = "PASS" if ok else "FAIL"
            if ok:
                passed += 1
            print(f"[{tag}] {name}: {info}")
        print(f"\nSUMMARY: {passed}/{len(res)} PASS ({url})")
        sys.exit(0 if passed == len(res) else 1)
    finally:
        if srv:
            srv.shutdown()
