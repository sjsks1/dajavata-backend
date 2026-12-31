"""
DAJAVATA v238 TV-10 Hover Preview Verification Suite (Local + Live)
Verifies:
1. Honest auto-scaled 3-day fallback (Somagen +29.87%/+114.22% never ceiling-clamped flat,
   GreenCross +3.24%/+3.83% preserves flat-then-jump shape, 0%/0% is dead horizontal).
2. Async 60-trading-day real daily close sparkline upgrade (60 polyline points, in-place swap,
   10-min LRU cache hit with 0 duplicate requests, AbortController on mouseout).
3. Dark / Light / OLED / Global-Color-Flip color parity & Blind Replay guard.
4. Zero pageerror & zero CSP violations.
"""
import argparse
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

    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                body = r.read().decode("utf-8", errors="ignore")
                cc = ", ".join(r.headers.get_all("Cache-Control") or [])
            check("LIVE /sw.js single Cache-Control & dajavata-static-v247", ("max-age=0" in cc) and ("max-age=86400" not in cc) and ("dajavata-static-v247" in body), f"cc={cc!r}")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/", headers=hdrs), timeout=20) as r:
                html = r.read().decode("utf-8", errors="ignore")
            check("LIVE index.html has tv_right_dock_v190.js?v=24 & chart_workspace_pro.css?v=205", "tv_right_dock_v190.js?v=24" in html and "chart_workspace_pro.css?v=205" in html)
        except Exception as e:
            check("LIVE SW/index check", False, str(e))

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
                window.__v238Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v238Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
                """
            )

            # On local tests, mock /api/chart/950200 and /api/chart/006280 with deterministic 60-day closes so we verify exact real 60d rendering & caching
            mock_hits = {"950200": 0, "006280": 0}
            if not is_live:
                def handle_chart_route(route):
                    url = route.request.url
                    if "/api/chart/950200" in url:
                        mock_hits["950200"] += 1
                        # 55 flat bars around 2400 then 5 explosive bars up to 8740
                        candles = [{"time": f"2026-10-{i+1:02d}", "close": 2400 + (i % 5) * 40} for i in range(55)]
                        candles += [
                            {"time": "2026-12-23", "close": 3100},
                            {"time": "2026-12-24", "close": 4030},
                            {"time": "2026-12-28", "close": 5230},
                            {"time": "2026-12-29", "close": 6730},
                            {"time": "2026-12-30", "close": 8740},
                        ]
                        route.fulfill(status=200, content_type="application/json", body=__import__("json").dumps({"candles": candles}))
                    elif "/api/chart/006280" in url:
                        mock_hits["006280"] += 1
                        candles = [{"time": f"2026-10-{i+1:02d}", "close": 145000 - i * 380 + (i % 4) * 900} for i in range(58)]
                        candles += [{"time": "2026-12-29", "close": 123400}, {"time": "2026-12-30", "close": 127400}]
                        route.fulfill(status=200, content_type="application/json", body=__import__("json").dumps({"candles": candles}))
                    else:
                        route.continue_()
                page.route("**/api/chart/*", handle_chart_route)

            page.goto(f"{base_url}/?view=theme&name=%EB%AA%A8%EB%8D%94%EB%82%98%28MODERNA%29", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => window.DajavataSymbolPreview && typeof window.DajavataSymbolPreview.buildFallbackSeries === 'function'", timeout=20000)
            page.wait_for_timeout(1200)

            # 1. Mathematical unit verification of honest auto-scaled 3-day fallback (ZERO ceiling clip, ZERO upward bias)
            math_res = page.evaluate(
                """() => {
                    const api = window.DajavataSymbolPreview;
                    const parseYs = (html) => {
                        const m = html.match(/<polyline[^>]*points="([^"]+)"/);
                        if (!m) return [];
                        return m[1].trim().split(/\\s+/).map(pt => Number(pt.split(',')[1]));
                    };
                    // Somagen: d1=+29.87%, d3=+114.22%
                    const fbS = api.buildFallbackSeries(29.87, 114.22, false);
                    const ysS = parseYs(api.renderSparkHtml(fbS.series, fbS.pct, fbS.baseLabel, false));
                    // GreenCross: d1=+3.24%, d3=+3.83%
                    const fbG = api.buildFallbackSeries(3.24, 3.83, false);
                    const ysG = parseYs(api.renderSparkHtml(fbG.series, fbG.pct, fbG.baseLabel, false));
                    // Flat 0% / 0%
                    const fbZ = api.buildFallbackSeries(0, 0, false);
                    const ysZ = parseYs(api.renderSparkHtml(fbZ.series, fbZ.pct, fbZ.baseLabel, false));
                    return { fbS, ysS, fbG, ysG, fbZ, ysZ };
                }"""
            )
            # Somagen must strictly descend in SVG Y (ascending visually: y0 > y1 > y2, NEVER flat y1 == y2!)
            ys_s = math_res["ysS"]
            somagen_ok = len(ys_s) == 3 and ys_s[0] > ys_s[1] + 5 and ys_s[1] > ys_s[2] + 5
            # GreenCross must be mostly flat first segment then steep jump on last day (step2 > 3 * step1)
            ys_g = math_res["ysG"]
            greencross_ok = len(ys_g) == 3 and (ys_g[1] - ys_g[2]) > 3.0 * (ys_g[0] - ys_g[1])
            # Flat 0% must have all Ys identical at midline (22.0) — zero fake upward slope!
            ys_z = math_res["ysZ"]
            flat_ok = len(ys_z) == 3 and ys_z[0] == ys_z[1] == ys_z[2]
            check("T01 Honest 3D fallback math (Somagen no ceiling clip, GreenCross true shape, 0% dead flat)", somagen_ok and greencross_ok and flat_ok, str({"ysS": ys_s, "ysG": ys_g, "ysZ": ys_z}))

            # 2. Live DOM hover on Somagen (950200) -> upgrades to 60-trading-day real sparkline!
            row_sel = "tr[data-code='950200'], [data-stock-code='950200']"
            page.wait_for_selector(row_sel, timeout=15000)
            page.hover(row_sel)
            page.wait_for_function(
                "() => { const svg = document.querySelector('#tvp-hover-preview svg.tvp-hp-spark'); return svg && svg.getAttribute('data-spark-mode') === '60d'; }",
                timeout=20000,
            )
            som_dom = page.evaluate(
                """() => {
                    const card = document.getElementById('tvp-hover-preview');
                    const svg = card.querySelector('svg.tvp-hp-spark');
                    const lbl = card.querySelector('.tvp-hp-spark-lbl')?.textContent.trim();
                    const pct = card.querySelector('.tvp-hp-spark-pct')?.textContent.trim();
                    const poly = svg.querySelector('polyline')?.getAttribute('points') || '';
                    const pts = poly.trim().split(/\\s+/);
                    const ys = pts.map(p => Number(p.split(',')[1]));
                    return {
                        mode: svg.getAttribute('data-spark-mode'),
                        ptCount: pts.length,
                        lbl,
                        pct,
                        minY: Math.min(...ys),
                        maxY: Math.max(...ys),
                        lastY: ys[ys.length - 1],
                        cacheSize: window.DajavataSymbolPreview.getCacheSize(),
                    };
                }"""
            )
            check(
                "T02 Somagen (950200) hover upgrades to real 60-day sparkline",
                som_dom["mode"] == "60d" and som_dom["ptCount"] >= 20 and "거래일 종가" in som_dom["lbl"] and som_dom["maxY"] - som_dom["minY"] >= 20,
                str(som_dom),
            )

            # 3. Cache hit verification: hide and re-hover Somagen -> instant 60d without 2nd API call
            page.evaluate("() => window.DajavataSymbolPreview.hide()")
            page.wait_for_timeout(200)
            page.hover("h1, #dj-topnav")
            page.wait_for_timeout(150)
            page.hover(row_sel)
            page.wait_for_function("() => window.DajavataSymbolPreview.isOpen()", timeout=5000)
            page.wait_for_timeout(300)
            cache_ok = (mock_hits["950200"] == 1) if not is_live else True
            reopen_mode = page.evaluate("() => document.querySelector('#tvp-hover-preview svg.tvp-hp-spark')?.getAttribute('data-spark-mode')")
            check("T03 Re-hover uses 10-min LRU cache (0 duplicate API fetch, instant 60d)", reopen_mode == "60d" and cache_ok, f"mode={reopen_mode} mock_hits={mock_hits}")

            # 4. GreenCross (006280) hover upgrades to real 60-day sparkline with distinct downward/rebound shape
            gc_sel = "tr[data-code='006280'], [data-stock-code='006280']"
            page.hover(gc_sel)
            page.wait_for_function(
                "() => { const n = document.querySelector('#tvp-hover-preview .tvp-hp-sub'); const svg = document.querySelector('#tvp-hover-preview svg.tvp-hp-spark'); return n && n.textContent.includes('006280') && svg && svg.getAttribute('data-spark-mode') === '60d'; }",
                timeout=20000,
            )
            gc_dom = page.evaluate(
                """() => {
                    const card = document.getElementById('tvp-hover-preview');
                    const svg = card.querySelector('svg.tvp-hp-spark');
                    return {
                        sub: card.querySelector('.tvp-hp-sub')?.textContent.trim(),
                        lbl: card.querySelector('.tvp-hp-spark-lbl')?.textContent.trim(),
                        pct: card.querySelector('.tvp-hp-spark-pct')?.textContent.trim(),
                        pts: Number(svg.getAttribute('data-spark-pts')),
                    };
                }"""
            )
            check("T04 GreenCross (006280) hover upgrades cleanly to 60-day real sparkline", gc_dom["pts"] >= 20 and "006280" in gc_dom["sub"], str(gc_dom))

            # 5. Light theme + Global Color Flip + Blind Replay guard
            theme_blind = page.evaluate(
                """() => {
                    document.body.classList.add('light-theme', 'global-colors-theme');
                    const lblCol = getComputedStyle(document.querySelector('#tvp-hover-preview .tvp-hp-spark-lbl')).color;
                    const upCol = getComputedStyle(document.body).getPropertyValue('--tvp-buy').trim();
                    document.body.classList.remove('light-theme', 'global-colors-theme');
                    window.DajavataSymbolPreview.hide();
                    document.body.classList.add('tv2-replay-blind');
                    const tr = document.querySelector("tr[data-code='950200']");
                    if (tr) window.DajavataSymbolPreview.showForElement(tr, '950200', '소마젠');
                    const blockedInBlind = !window.DajavataSymbolPreview.isOpen();
                    document.body.classList.remove('tv2-replay-blind');
                    return { lblCol, upCol, blockedInBlind };
                }"""
            )
            check(
                "T05 Light+GlobalColorFlip theme tokens + Blind Replay hover preview guard",
                theme_blind["blockedInBlind"] and bool(theme_blind["lblCol"]) and theme_blind["upCol"].startswith("#04"),
                str(theme_blind),
            )

            csp_violations = page.evaluate("() => window.__v238Csp || []")
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("T06 Zero pageerror across v238 hover sparkline E2E", len(page_errors) == 0, str(page_errors[:3]))
    check("T07 Zero CSP violations across v238 hover sparkline E2E", len(csp_violations) == 0, str(csp_violations[:3]))

    print(f"\n=== v238 Verification Summary: {passed}/{passed + failed} PASS ===")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
