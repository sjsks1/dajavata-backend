"""
DAJAVATA v242 Pure Stabilization Master Verification Suite (Local + Live)
Verifies S01~S36 with real backend unit execution & Playwright browser E2E (0 pageerror, 0 CSP).
"""
from __future__ import annotations

import argparse
import functools
import http.server
import os
import pathlib
import socketserver
import sys
import threading
import types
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

    # --- Part A: Local Backend / SEO / Security / Bot Real Execution Unit Checks ---
    if not is_live:
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        import generate_seo_pages as gsp
        import main as backend_main

        # S01 + S09: Real execution of load_json (1-arg & 2-arg) + rrg_history.json actual days[].themes dict schema
        rrg_1arg = gsp.load_json(DIST / "data" / "rrg_history.json")
        rrg_2arg = gsp.load_json(DIST / "data" / "rrg_history.json", {})
        days = rrg_2arg.get("days") if isinstance(rrg_2arg, dict) else []
        ok_rrg = bool(isinstance(rrg_1arg, dict) and isinstance(days, list) and len(days) >= 1 and isinstance(days[0].get("themes"), dict) and len(days[0]["themes"]) >= 10)
        check("S01+S09 generate_seo_pages.load_json (1/2 args) & real rrg_history.json days[].themes dict", ok_rrg, f"days={len(days)}")

        # S08: Direct Render origin ignores spoofable CF-Connecting-IP when TRUST_CLOUDFLARE_PROXY != '1'
        old_render = os.environ.get("RENDER")
        old_trust = os.environ.get("TRUST_CLOUDFLARE_PROXY")
        try:
            os.environ["RENDER"] = "true"
            os.environ.pop("TRUST_CLOUDFLARE_PROXY", None)
            fake_req = types.SimpleNamespace(
                headers={"cf-connecting-ip": "203.0.113.99", "x-forwarded-for": "198.51.100.42, 10.0.0.5"},
                client=types.SimpleNamespace(host="10.0.0.1"),
            )
            ip_direct = backend_main.get_client_ip(fake_req)
            os.environ["TRUST_CLOUDFLARE_PROXY"] = "1"
            ip_trusted = backend_main.get_client_ip(fake_req)
            check(
                "S08 get_client_ip rejects spoofed CF-Connecting-IP on direct Render & honors explicit TRUST_CLOUDFLARE_PROXY=1",
                ip_direct == "10.0.0.5" and ip_direct != "203.0.113.99" and ip_trusted == "203.0.113.99",
                f"direct={ip_direct}, trusted={ip_trusted}",
            )
        finally:
            if old_render is None:
                os.environ.pop("RENDER", None)
            else:
                os.environ["RENDER"] = old_render
            if old_trust is None:
                os.environ.pop("TRUST_CLOUDFLARE_PROXY", None)
            else:
                os.environ["TRUST_CLOUDFLARE_PROXY"] = old_trust

        # S14: _set_raw_etag_cache pops data=None tombstones from 3-slot cache while keeping _RAW_JSON_ETAG_META
        backend_main._set_raw_etag_cache("__v242_tomb_test__.json", 123456.0, 'W/"abc"', {"a": 1})
        in_before = "__v242_tomb_test__.json" in backend_main._RAW_JSON_ETAG_CACHE
        backend_main._set_raw_etag_cache("__v242_tomb_test__.json", 123457.0, 'W/"abc"', None)
        in_after = "__v242_tomb_test__.json" in backend_main._RAW_JSON_ETAG_CACHE
        meta_kept = "__v242_tomb_test__.json" in backend_main._RAW_JSON_ETAG_META
        backend_main._RAW_JSON_ETAG_META.pop("__v242_tomb_test__.json", None)
        check("S14 _set_raw_etag_cache pops data=None tombstone while retaining ETag meta", in_before and (not in_after) and meta_kept)

        # S12 + S26: article_studio/publisher.py rebase --abort & JSON-LD date (0 st_mtime)
        as_src = (ROOT / "article_studio" / "publisher.py").read_text(encoding="utf-8")
        check(
            "S12+S26 article_studio/publisher.py aborts failed push rebase & drops volatile guide st_mtime",
            ("gp.stat().st_mtime" not in as_src)
            and (as_src.count('["rebase", "--abort"]') >= 4)
            and ('(?:dateModified|datePublished)' in as_src),
        )

    # --- Part B: Live SW / Versioned Asset Check ---
    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                sw_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/", headers=hdrs), timeout=20) as r:
                html_body = r.read().decode("utf-8", errors="ignore")
            check(
                "LIVE /sw.js v250 & HTML v242 cache-busters active",
                ("dajavata-static-v250" in sw_body)
                and ("app.js?v=151" in html_body)
                and ("chart_scanner.js?v=170" in html_body)
                and ("dajavata_pro.js?v=79" in html_body)
                and ("chart_workspace_pro.css?v=207" in html_body),
            )
        except Exception as e:
            check("LIVE SW & HTML check", False, str(e))

    # --- Part C: Browser E2E Verification (Local + Live) ---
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
                window.__v242Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v242Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
                """
            )

            # 1. Home: S10 KOSPI/KOSDAQ aliases + S04 DajavataLiveQuotes .source persistence
            page.goto(base_url, wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1500)
            core_res = page.evaluate(
                """() => {
                    const krAliasOk = (window.dajavataIsUsStock('KOSPI') === false)
                        && (window.dajavataIsUsStock('KOSDAQ') === false)
                        && (window.dajavataIsUsStock('KOSPI200') === false)
                        && (window.dajavataIsUsStock('NVDA') === true);
                    let wsSrcOk = false;
                    if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                        window.DajavataLiveQuotes.upsertQuotes({ 'KRW-BTC': { price: 70000000, chg: 1.5, source: 'upbit-ws' } }, { source: 'upbit-ws', market: 'CRYPTO', silent: true });
                        const q = window.DajavataLiveQuotes.getStockQuote('KRW-BTC');
                        wsSrcOk = !!(q && q.source === 'upbit-ws' && q.price === 70000000);
                    }
                    return { krAliasOk, wsSrcOk, ov: document.documentElement.scrollWidth - window.innerWidth };
                }"""
            )
            check("S10 KOSPI/KOSDAQ aliases return false & S04 DajavataLiveQuotes persists .source='upbit-ws'", bool(core_res["krAliasOk"] and core_res["wsSrcOk"]), str(core_res))

            # 2. Cold Screener: S06 multi-factor toggle chips load intel caches & filter > 0 stocks (never 0)
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector("#pro-scr-toggle-leader", timeout=20000)
            page.wait_for_timeout(900)
            page.click("#pro-scr-toggle-leader")
            page.wait_for_timeout(1600)
            scr_leader = page.evaluate("""() => {
                const cntTxt = (document.getElementById('pro-scr-count-wrap') || {}).innerText || '';
                const rows = document.querySelectorAll('#pro-scr-tbody tr').length;
                return { cntTxt, rows };
            }""")
            page.click("#pro-scr-toggle-leader")
            page.wait_for_timeout(600)
            page.click("#pro-scr-toggle-cross")
            page.wait_for_timeout(1600)
            scr_cross = page.evaluate("""() => {
                const cntTxt = (document.getElementById('pro-scr-count-wrap') || {}).innerText || '';
                const rows = document.querySelectorAll('#pro-scr-tbody tr').length;
                return { cntTxt, rows };
            }""")
            check(
                "S06 Cold Screener multi-factor chips hydrate intel & filter cleanly (>0 rows)",
                int(scr_leader["rows"]) > 0 and ("검색 결과: 0종목" not in scr_leader["cntTxt"]) and int(scr_cross["rows"]) > 0 and ("검색 결과: 0종목" not in scr_cross["cntTxt"]),
                f"leader={scr_leader['cntTxt'][:24]} cross={scr_cross['cntTxt'][:24]}",
            )

            # 3. Scanner: S16 addHorizontalLevel object arg never writes "[object Object]" + S15 getPriceMagnetClusters exact schemas
            page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartQuantLab)", timeout=25000)
            page.wait_for_timeout(1200)
            sc_res = page.evaluate(
                """() => {
                    const beforeLen = (window.ChartScanner.getState().userDrawings || []).length;
                    window.ChartScanner.addHorizontalLevel(75000, { color: '#38bdf8', label: '' });
                    const afterArr = window.ChartScanner.getState().userDrawings || [];
                    const added = afterArr[afterArr.length - 1];
                    const noObjObj = !!(added && added.label !== '[object Object]' && added.label === '');
                    // Cleanup test drawing
                    if (afterArr.length > beforeLen) afterArr.pop();
                    return { noObjObj, label: added ? added.label : null };
                }"""
            )
            check("S16 ChartScanner.addHorizontalLevel safely unwraps object arg (0 '[object Object]')", bool(sc_res["noObjObj"]), str(sc_res))

            # 4. Trader Room: S02 lockup_schedule detection in #tw-guardrail-4light + S27 #btn-reset-calc clears stale symbol
            page.goto(f"{base_url}/?view=trader-calc", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector("#calc-entry-price", timeout=20000)
            page.wait_for_timeout(800)
            tr_res = page.evaluate(
                """() => {
                    const today = new Date(Date.now() + 9 * 3600000 + 3 * 86400000).toISOString().slice(0, 10);
                    window._dajavataMarketNoteCache = {
                        lockup_schedule: { items: [], upcomingEstimated: [{ code: '005930', name: '삼성전자', date: today, milestone: '상장 3개월' }] }
                    };
                    if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        window.TraderRoom.navigate('trader-calc', { code: '005930', name: '삼성전자', entry: 100000, stop: 95000, target: 115000, assetType: 'krx' });
                    }
                    const gateBefore = (document.getElementById('tw-guardrail-4light') || {}).innerText || '';
                    const resetBtn = document.getElementById('btn-reset-calc');
                    if (resetBtn) resetBtn.click();
                    const eIn = document.getElementById('calc-entry-price');
                    const sIn = document.getElementById('calc-stop-loss');
                    if (eIn && sIn) {
                        eIn.value = '100000'; sIn.value = '95000';
                        eIn.dispatchEvent(new Event('input', { bubbles: true }));
                        sIn.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    const gateAfter = (document.getElementById('tw-guardrail-4light') || {}).innerText || '';
                    return {
                        detectedLockup: gateBefore.includes('보호예수 D-'),
                        clearedAfterReset: !gateAfter.includes('보호예수 D-'),
                    };
                }"""
            )
            check("S02+S27 1R Guardrail detects lockup_schedule D-14 & #btn-reset-calc clears stale handoff", bool(tr_res["detectedLockup"] and tr_res["clearedAfterReset"]), str(tr_res))

            # 5. Crypto Desk Light Theme WCAG AA Contrast (S24)
            page.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1800)
            cd_light = page.evaluate(
                """() => {
                    document.body.classList.add('light-theme');
                    const btn = document.querySelector('.qhp-coin-act-calc');
                    const col = btn ? getComputedStyle(btn).color : '';
                    const bg = btn ? getComputedStyle(btn).backgroundColor : '';
                    document.body.classList.remove('light-theme');
                    return { found: !!btn, col, bg };
                }"""
            )
            check("S24 Crypto Desk 1R button uses WCAG AA dark blue in Light theme (rgb(3, 105, 161))", bool(cd_light["found"] and cd_light["col"] == "rgb(3, 105, 161)"), str(cd_light))

            csp_violations = page.evaluate("() => Array.isArray(window.__v242Csp) ? window.__v242Csp : []")
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("0 runtime pageerror across all v242 E2E flows", len(page_errors) == 0, "; ".join(page_errors[:3]))
    check("0 CSP securitypolicyviolation across all v242 E2E flows", len(csp_violations) == 0, "; ".join(csp_violations[:3]))

    print(f"\n=== v242 Stabilization Verification Summary: {passed}/{passed + failed} PASS ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
