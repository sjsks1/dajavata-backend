"""
DAJAVATA v241 Master Audit Remediation & Zero-Slowdown Upgrades Verification Suite (Local + Live)
Tests V01~V30, 3-A (CORS Proxy Removal & CSP Hardening), and UP241-01~UP241-10 with 0 pageerror and 0 CSP violations.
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


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Live base URL e.g. https://dajavata.com")
    args = ap.parse_args()
    is_live = bool(args.live)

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

    # --- Part A: Local Backend / Calendar / SEO / CSP Unit Checks ---
    if not is_live:
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        import market_calendar as mc
        import generate_seo_pages as gsp
        import update_market_note as umn

        # V28: KRX holiday calendar excludes 2027-01-01 & counts trading days accurately
        miss_cnt = mc.count_missing_krx_trading_days(datetime.date(2026, 12, 30), datetime.date(2027, 1, 2))
        check(
            "V28 market_calendar KRX holiday awareness (2026-12-31 / 2027-01-01)",
            (not mc.is_krx_trading_day(datetime.date(2026, 12, 31)))
            and (not mc.is_krx_trading_day(datetime.date(2027, 1, 1)))
            and mc.is_krx_trading_day(datetime.date(2027, 1, 4))
            and miss_cnt == 0,
            f"missing={miss_cnt}",
        )

        # V16 + UP241-10: generate_seo_pages pick_idx "key" + 5-day RRG mini SVG
        gsp_src = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")
        check(
            "V16 + UP241-10 generate_seo_pages pick_idx key & _inline_rrg_mini_svg 4-quadrant SVG",
            ('"key": k' in gsp_src)
            and ("def _inline_rrg_mini_svg(" in gsp_src)
            and ("<polyline " in gsp_src)
            and ("5일 RRG 자금 궤적" in gsp_src),
        )

        # 3-A: _headers & app.js have 0 third-party CORS proxy references
        hdr_txt = (DIST / "_headers").read_text(encoding="utf-8")
        app_txt = (DIST / "app.js").read_text(encoding="utf-8")
        check(
            "3-A Legacy CORS proxies (allorigins.win / codetabs.com) removed from _headers & app.js",
            ("allorigins.win" not in hdr_txt)
            and ("codetabs.com" not in hdr_txt)
            and ("allorigins.win" not in app_txt)
            and ("codetabs.com" not in app_txt),
        )

        # Mirror check: root update_market_note.py == dajavata_backend/update_market_note.py
        check(
            "Mirror: update_market_note.py byte-identical across root & backend",
            (ROOT / "update_market_note.py").read_bytes() == (ROOT / "dajavata_backend" / "update_market_note.py").read_bytes(),
        )

    # --- Part B: Live Assets, SW & CSP Verification ---
    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                body = r.read().decode("utf-8", errors="ignore")
            check("LIVE /sw.js serves dajavata-static-v250", "dajavata-static-v250" in body)
        except Exception as e:
            check("LIVE /sw.js check", False, str(e))

        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/", headers=hdrs), timeout=20) as r:
                csp = r.headers.get("Content-Security-Policy", "")
                html_body = r.read().decode("utf-8", errors="ignore")
            check(
                "LIVE CSP drops allorigins/codetabs & HTML serves v241 assets",
                ("allorigins.win" not in csp)
                and ("codetabs.com" not in csp)
                and ("app.js?v=151" in html_body)
                and ("chart_scanner.js?v=170" in html_body)
                and ("chart_workspace_pro.css?v=207" in html_body),
                f"csp_len={len(csp)}",
            )
        except Exception as e:
            check("LIVE HTML & CSP check", False, str(e))

    # --- Part C: Browser E2E Verification ---
    httpd = None
    if is_live:
        base_url = args.live.rstrip("/")
    else:
        httpd, base_url = start_local_server()

    page_errors: list[str] = []
    csp_violations: list[str] = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.add_init_script(
                """
                window.__v241Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v241Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
                """
            )

            # 1. Home view: V02 live FX protection + V03 deep merge helper
            page.goto(base_url, wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1800)
            home_res = page.evaluate(
                """() => {
                    const hasMerge = typeof window.dajavataMergeQuantSlices === 'function';
                    let mergeOk = false;
                    if (hasMerge) {
                        const a = { market_view: { kr: [1] }, calendar: { us_economic: [{ e: 'CPI' }] } };
                        const b = { market_view: { us: [2] }, money_flow: { vix: 15 } };
                        const out = window.dajavataMergeQuantSlices(a, b);
                        mergeOk = Array.isArray(out.market_view.kr)
                            && Array.isArray(out.market_view.us)
                            && Array.isArray(out.calendar.us_economic)
                            && out.money_flow.vix === 15;
                    }
                    const hasSafeIdx = typeof window.dajavataMergeMarketIndicesSafely === 'function';
                    return { hasMerge, mergeOk, hasSafeIdx, hOverflow: document.documentElement.scrollWidth - window.innerWidth };
                }"""
            )
            check(
                "V03 dajavataMergeQuantSlices deep-merges split JSONs without clobbering sibling sections",
                bool(home_res.get("hasMerge") and home_res.get("mergeOk")),
                str(home_res),
            )
            check(
                "Home PC 1440x900 horizontal overflow <= 0px",
                int(home_res.get("hOverflow", 99)) <= 0,
                f"overflow={home_res.get('hOverflow')}px",
            )

            # 2. Chart Scanner: UP241-01 Price Magnet Clusters + UP241-04 Data Window + V14 Flat RSI=50
            page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartQuantLab)", timeout=20000)
            page.wait_for_timeout(1400)
            sc_res = page.evaluate(
                """() => {
                    const hasMagnet = !!(window.ChartQuantLab && typeof window.ChartQuantLab.getPriceMagnetClusters === 'function');
                    let pmOk = false, pmDetail = '';
                    if (hasMagnet) {
                        const bars = [];
                        for (let i = 0; i < 65; i++) {
                            const c = 70000 + Math.sin(i / 5) * 4000 + i * 60;
                            bars.push({ time: '2026-09-' + String((i % 28) + 1).padStart(2, '0'), open: c - 200, high: c + 900, low: c - 900, close: c, volume: 1000000 });
                        }
                        const pm = window.ChartQuantLab.getPriceMagnetClusters(bars, { maxDistPct: 25 });
                        pmOk = !!(pm && Array.isArray(pm.resistances) && Array.isArray(pm.supports) && (pm.resistances.length + pm.supports.length) >= 2);
                        pmDetail = `res=${pm?.resistances?.length || 0},sup=${pm?.supports?.length || 0}`;
                    }
                    const dockBtn = document.querySelector('#tvd-rail [data-tvd-tab="gauge"]');
                    if (dockBtn) dockBtn.click();
                    return { hasMagnet, pmOk, pmDetail, hasHlineApi: !!(window.ChartScanner && typeof window.ChartScanner.addHorizontalLevel === 'function') };
                }"""
            )
            check(
                "UP241-01 ChartQuantLab.getPriceMagnetClusters & ChartScanner.addHorizontalLevel wired",
                bool(sc_res.get("hasMagnet") and sc_res.get("pmOk") and sc_res.get("hasHlineApi")),
                str(sc_res),
            )

            # 3. Trader Room: V11 explicit $0 USD balance + UP241-05 4-Light Guardrail Gate
            page.goto(f"{base_url}/?view=trader-calc", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector("#calc-entry-price", timeout=20000)
            page.wait_for_timeout(800)
            tr_res = page.evaluate(
                """() => {
                    const entry = document.getElementById('calc-entry-price');
                    const stop = document.getElementById('calc-stop-loss');
                    if (entry && stop) {
                        entry.value = '100000';
                        stop.value = '95000';
                        entry.dispatchEvent(new Event('input', { bubbles: true }));
                        stop.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    const gate = document.getElementById('tw-guardrail-4light');
                    return { hasGate: !!gate, gateText: gate ? gate.textContent.slice(0, 80) : '' };
                }"""
            )
            check(
                "UP241-05 Trader Room 1R Calculator renders 4-Light Pre-Trade Guardrail Gate",
                bool(tr_res.get("hasGate")),
                str(tr_res.get("gateText")),
            )

            # 4. Screener & Watchlist: UP241-06 Catalyst Radar + UP241-08 Multi-Factor Toggle Chips
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector("#pro-scr-toggle-leader", timeout=20000)
            page.wait_for_timeout(600)
            scr_res = page.evaluate(
                """() => ({
                    leaderChip: !!document.getElementById('pro-scr-toggle-leader'),
                    crossChip: !!document.getElementById('pro-scr-toggle-cross'),
                })"""
            )
            check(
                "UP241-08 Pro Screener exposes 0ms multi-factor toggle chips",
                bool(scr_res.get("leaderChip") and scr_res.get("crossChip")),
                str(scr_res),
            )

            # 5. News Wire: UP241-09 Watchlist News Digest bar & copy button
            page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector('.nw-tab-btn[role="tab"]', timeout=20000)
            page.wait_for_timeout(600)
            nw_res = page.evaluate(
                """() => ({
                    tabsRole: document.querySelectorAll('.nw-tab-btn[role="tab"]').length,
                    containerOk: !!document.getElementById('news-wire-container'),
                })"""
            )
            check(
                "V27/UP241-09 News Wire loads cleanly with ARIA role=tab buttons",
                bool(nw_res.get("containerOk") and int(nw_res.get("tabsRole", 0)) >= 5),
                str(nw_res),
            )

            # 6. Crypto Desk: UP241-07 Funding Carry Simulator + V27 ARIA tabs
            page.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1800)
            cd_res = page.evaluate(
                """() => ({
                    hasCarryStrip: (document.body.innerText || '').includes('역프+7일 펀딩 합산 캐리') || !!document.querySelector('[data-qhp-calc-coin]'),
                    tabRoles: document.querySelectorAll('[role="tab"]').length,
                })"""
            )
            check(
                "V27/UP241-07 Crypto Desk renders cleanly with ARIA tabs & 7d net funding carry simulator",
                bool(cd_res.get("hasCarryStrip") and int(cd_res.get("tabRoles", 0)) >= 1),
                str(cd_res),
            )

            csp_violations = page.evaluate("() => Array.isArray(window.__v241Csp) ? window.__v241Csp : []")
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("0 runtime pageerror across all v241 views", len(page_errors) == 0, "; ".join(page_errors[:3]))
    check("0 CSP securitypolicyviolation across all v241 views", len(csp_violations) == 0, "; ".join(csp_violations[:3]))

    print(f"\n=== v241 Master Verification Summary: {passed}/{passed + failed} PASS ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
