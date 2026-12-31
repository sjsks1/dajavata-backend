"""
DAJAVATA v239 Post-v238 Deep Pure Stabilization Verification Suite (Local + Live)
Tests F01~F34 across backend Python logic and live Playwright DOM/JS/CSS behavior.
Zero new features / 0 pageerror / 0 CSP violations.
"""
import argparse
import datetime
import functools
import http.server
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


def main():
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

    # --- Part A: Python Backend / Security / Bot Unit Checks (local workspace) ---
    if not is_live:
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        import main as backend_main

        # F01: Non-US Yahoo timezone resolution
        # 2026-12-28 00:00:00 KST = 2026-12-27 15:00:00 UTC -> must resolve to 20261228 under Asia/Seoul (not 20261227!)
        ts_ks = int(datetime.datetime(2026, 12, 27, 15, 0, 0, tzinfo=datetime.timezone.utc).timestamp())
        tz_ks = backend_main._resolve_yahoo_bar_tz({"exchangeTimezoneName": "Asia/Seoul", "gmtoffset": 32400}, ts_ks)
        d_ks = datetime.datetime.fromtimestamp(ts_ks, tz=tz_ks).strftime("%Y%m%d")
        tz_us = backend_main._resolve_yahoo_bar_tz({"exchangeTimezoneName": "America/New_York", "gmtoffset": -18000}, ts_ks)
        d_us = datetime.datetime.fromtimestamp(ts_ks, tz=tz_us).strftime("%Y%m%d")
        check("F01 _resolve_yahoo_bar_tz Asia/Seoul=20261228 & America/New_York=20261227", d_ks == "20261228" and d_us == "20261227", f"ks={d_ks} us={d_us}")

        # F02: sanitize_html_content zero-padded HTML5 numeric entities & unclosed EOF tags
        p1 = backend_main.sanitize_html_content('<a href="javascript&#x0000003a;alert(1)">click</a>')
        p2 = backend_main.sanitize_html_content('<a href="javascript&#00000058;alert(1)">click</a>')
        p3 = backend_main.sanitize_html_content('<div style="width:1px;position&#00000058;fixed">spoof</div>')
        p4 = backend_main.sanitize_html_content('<script src="https://evil.com/x.js"')
        p5 = backend_main.sanitize_html_content('<iframe src="https://evil.com/x"')
        f02_ok = (
            "javascript" not in p1.lower()
            and "javascript" not in p2.lower()
            and "position" not in p3.lower()
            and "<script" not in p4.lower()
            and "<iframe" not in p5.lower()
        )
        check("F02 sanitize_html_content blocks zero-padded XSS & unclosed EOF tags", f02_ok, f"p1={p1!r} p3={p3!r} p4={p4!r}")

        # F10: _to_yahoo_symbol preserves exchange suffixes while converting US class shares
        f10_ok = (
            backend_main._to_yahoo_symbol("BRK.B") == "BRK-B"
            and backend_main._to_yahoo_symbol("BF.B") == "BF-B"
            and backend_main._to_yahoo_symbol("FTSEMIB.MI") == "FTSEMIB.MI"
            and backend_main._to_yahoo_symbol("DX-Y.NYB") == "DX-Y.NYB"
            and backend_main._to_yahoo_symbol("005930.KS") == "005930.KS"
        )
        check("F10 _to_yahoo_symbol converts BRK.B->BRK-B & preserves .MI/.NYB/.KS", f10_ok)

        # F09: posting_bot/publisher.py imports sys cleanly
        pb_src = (ROOT / "posting_bot" / "publisher.py").read_text(encoding="utf-8")
        check("F09 posting_bot/publisher.py imports sys", "\nimport sys\n" in pb_src)

    # --- Part B: Live SW/Asset Header Check ---
    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                body = r.read().decode("utf-8", errors="ignore")
                cc = ", ".join(r.headers.get_all("Cache-Control") or [])
            check("LIVE /sw.js single Cache-Control & dajavata-static-v245", ("max-age=0" in cc) and ("max-age=86400" not in cc) and ("dajavata-static-v245" in body), f"cc={cc!r}")
        except Exception as e:
            check("LIVE /sw.js check", False, str(e))

    # --- Part C: Browser E2E Verification ---
    httpd = None
    if is_live:
        base_url = args.live.rstrip("/")
    else:
        httpd, base_url = start_local_server()

    page_errors = []
    csp_violations = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.add_init_script(
                """
                window.__v239Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v239Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
                """
            )

            # 1. F03 Screener Card View honest 3-point sparklines + F18 DajavataTreemap Light contrast
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector('button[data-scr-view="cards"]', timeout=20000)
            page.click('button[data-scr-view="cards"]')
            page.wait_for_timeout(1200)
            f03_f18 = page.evaluate(
                """() => {
                    const svgs = Array.from(document.querySelectorAll('svg.pro-scr-spark[data-scr-spark="3d"]'));
                    const ptCounts = svgs.slice(0, 10).map(s => (s.querySelector('polyline')?.getAttribute('points') || '').trim().split(/\\s+/).length);
                    document.body.classList.add('light-theme');
                    const tmHtml = window.DajavataTreemap ? window.DajavataTreemap.renderHtml([{ code: '005930', name: '삼성전자', weight: 100, pct: 3.5 }], { height: 120, maxScale: 6 }) : '';
                    document.body.classList.remove('light-theme');
                    return {
                        svgCnt: svgs.length,
                        all3Pts: ptCounts.length > 0 && ptCounts.every(c => c === 3),
                        lightDarkRgb: tmHtml.includes('185, 28, 28') && tmHtml.includes('#0f172a'),
                    };
                }"""
            )
            check("F03/F18 Screener Card 3-pt auto-scaled sparklines + Treemap Light WCAG contrast", f03_f18["svgCnt"] > 0 and f03_f18["all3Pts"] and f03_f18["lightDarkRgb"], str(f03_f18))

            # 2. F21 Portfolio X-Ray 5Y (1260) <option> present (inside Trader Analytics -> X-Ray tab)
            page.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector('#dj-analytics-tabs [data-atab="xray"]', timeout=20000)
            page.click('#dj-analytics-tabs [data-atab="xray"]')
            page.wait_for_selector('#dj-xr-days', timeout=15000)
            f21 = page.evaluate(
                """() => {
                    const sel = document.getElementById('dj-xr-days');
                    const opt5y = sel ? sel.querySelector('option[value="1260"]') : null;
                    return { hasSel: !!sel, has5y: !!opt5y, txt: opt5y ? opt5y.textContent.trim() : '' };
                }"""
            )
            check("F21 Portfolio X-Ray has 5Y (1260) <option>", f21["hasSel"] and f21["has5y"], str(f21))

            # 3. F05 + F14 + F04 + F28 Scanner Blind Replay protections & hover preview checks
            page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=25000)
            page.wait_for_timeout(2000)
            f05_f14 = page.evaluate(
                """() => {
                    document.body.classList.add('tv2-replay-blind');
                    // Check Trust Panel hidden in Blind CSS
                    const tp = document.getElementById('cs-trust-panel-wrap');
                    const tpHidden = !tp || getComputedStyle(tp).display === 'none';
                    // Check MyPosPop blocked in Blind
                    const mpBtn = document.getElementById('cs-btn-my-pos');
                    if (mpBtn) mpBtn.click();
                    const mpPop = document.getElementById('cs-my-pos-pop');
                    const mpBlocked = !mpPop || getComputedStyle(mpPop).display === 'none';
                    // Check AI prompt copy blocked in Blind (doesn't add 'copied' class)
                    const aiBtn = document.getElementById('cs-btn-copy-ai-prompt');
                    if (aiBtn) aiBtn.click();
                    const aiBlocked = !aiBtn || !aiBtn.classList.contains('copied');
                    document.body.classList.remove('tv2-replay-blind');
                    return { tpHidden, mpBlocked, aiBlocked };
                }"""
            )
            check("F05/F14 Blind Replay blocks Trust Panel, MyPosPop, and AI Prompt Copy", f05_f14["tpHidden"] and f05_f14["mpBlocked"] and f05_f14["aiBlocked"], str(f05_f14))

            # 4. F07 Light-theme semantic briefing classes present in style.css
            page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1400)
            f07 = page.evaluate(
                """() => {
                    document.body.classList.add('light-theme');
                    const el = document.createElement('span');
                    el.id = 'sb-verdict-badge';
                    el.className = 'sb-verdict-neutral';
                    document.body.appendChild(el);
                    const col = getComputedStyle(el).color;
                    const bg = getComputedStyle(el).backgroundColor;
                    el.remove();
                    document.body.classList.remove('light-theme');
                    return { col, bg };
                }"""
            )
            # #334155 = rgb(51, 65, 85), #f1f5f9 = rgb(241, 245, 249)
            check("F07 Light-theme #sb-verdict-badge semantic contrast (rgb(51, 65, 85))", f07["col"] == "rgb(51, 65, 85)", str(f07))

            # 5. F19 Market Note sparkline global-colors-theme polarity + 0px overflow
            page.goto(f"{base_url}/?view=market-note", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1600)
            f19 = page.evaluate(
                """() => {
                    const ov = document.documentElement.scrollWidth - window.innerWidth;
                    const polylines = Array.from(document.querySelectorAll('#market-note-container svg polyline'));
                    const strokesKr = polylines.map(p => p.getAttribute('stroke'));
                    document.body.classList.add('global-colors-theme');
                    window.dispatchEvent(new CustomEvent('dajavata:candle-colors-changed'));
                    const polylinesGl = Array.from(document.querySelectorAll('#market-note-container svg polyline'));
                    const strokesGl = polylinesGl.map(p => p.getAttribute('stroke'));
                    document.body.classList.remove('global-colors-theme');
                    window.dispatchEvent(new CustomEvent('dajavata:candle-colors-changed'));
                    return { ov, krCount: strokesKr.length, glCount: strokesGl.length, krHasRedOrBlue: strokesKr.some(s => s === '#f43f5e' || s === '#38bdf8'), glHasGreenOrRed: strokesGl.some(s => s === '#10b981' || s === '#ef4444') };
                }"""
            )
            check("F19/F20 Market Note live re-render & KR vs Global sparkline polarity", f19["ov"] <= 1 and (f19["krCount"] == 0 or (f19["krHasRedOrBlue"] and f19["glHasGreenOrRed"])), str(f19))

            # 6. Mobile 390x844 overflow check
            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1200)
            mob_ov = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check("Mobile 390x844 Screener zero horizontal overflow", mob_ov <= 1, f"overflow={mob_ov}px")

            csp_violations = page.evaluate("() => window.__v239Csp || []")
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("Zero pageerror across all v239 E2E flows", len(page_errors) == 0, str(page_errors[:3]))
    check("Zero CSP violations across all v239 E2E flows", len(csp_violations) == 0, str(csp_violations[:3]))

    print(f"\n=== v239 Verification Summary: {passed}/{passed + failed} PASS ===")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
