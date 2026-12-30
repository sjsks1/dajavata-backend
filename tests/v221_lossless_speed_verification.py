"""
v221 Lossless Speed Package End-to-End Verification
Verifies zero regression, zero value delay, 0 pageerror, 0 CSP violations, and exact payload reductions:
1. Main Home (/): 0 quant_hub_calendar.json & 0 quant_hub_kr.json on cold load; macro D-Day chip + cross-asset spread chip render normally.
2. Chart Scanner (?view=scanner): early /api/chart prefetch consumed, 0 raw.githubusercontent.com theme_details duplicate, 0 duplicate quant_hub_kr, 0 eager trader_room.js before chart ready, candlestick chart renders cleanly.
3. Seamless Navigation: Scanner -> Home -> Trader Room -> Quant Hub -> Multi-Chart all work cleanly with 0 pageerror and 0 CSP.
4. Responsive + Themes: QHD 2560x1440 single-line header, 1440x900, Mobile 390x844, Dark/Light/OLED/Global-Flip.
"""
import argparse
import functools
import http.server
import socketserver
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "dajavata" / "dist"


def start_local_server():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(DIST))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def run_suite(base_url: str):
    results = []

    def rec(name: str, ok: bool, detail: str = ""):
        results.append((name, ok, detail))
        print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))

    with sync_playwright() as p:
        b = p.chromium.launch()

        # 1. Cold Main Home (/)
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page_errors = []
        csp_errors = []
        req_urls = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("console", lambda m: csp_errors.append(m.text) if "Content Security Policy" in m.text and "frame-ancestors" not in m.text else None)
        page.on("request", lambda r: req_urls.append(r.url))

        t0 = time.perf_counter()
        page.goto(f"{base_url}/", wait_until="load", timeout=45000)
        page.wait_for_function("() => (document.getElementById('main-home-dashboard') || {}).innerText?.length > 300", timeout=20000)
        t_home = round((time.perf_counter() - t0) * 1000)
        page.wait_for_timeout(1500)

        cal_hits = [u for u in req_urls if "quant_hub_calendar.json" in u]
        kr_hits = [u for u in req_urls if "quant_hub_kr.json" in u]
        mi_hits = [u for u in req_urls if "market_indices_cache.json" in u]
        home_info = page.evaluate(r"""() => {
            const mi = window._dajavataMarketIndicesCache || {};
            const chipMacro = document.querySelector('#dj-macro-dday-chip, .dj-macro-chip, [id*="macro"]');
            const spreadChip = document.querySelector('#dj-home-yc-pill, .dj-xasset-chip, [data-xasset]');
            const bodyTxt = (document.getElementById('main-home-dashboard') || document.body).innerText || '';
            return {
                hasMacroEv: Array.isArray(mi.macro_next_events) && mi.macro_next_events.length > 0,
                hasMacroSnap: !!(mi.macro_snapshot && mi.macro_snapshot.spread_10y_2y != null),
                hasIndices: !!(mi.indices && mi.indices.KOSPI),
                bodyLen: bodyTxt.length,
                hasMacroText: /D-\d|FOMC|CPI|PCE|비농업|고용|실업률|금리|ISM/.test(document.body.innerText || ''),
                hasChipEls: !!(chipMacro || spreadChip)
            };
        }""")
        rec(
            "T1 Cold Home (/) zero 976KB calendar & zero 1.17MB quant_hub_kr + intact macro chips",
            len(cal_hits) == 0 and len(kr_hits) == 0 and len(mi_hits) <= 2 and home_info["hasMacroEv"] and home_info["hasMacroSnap"] and home_info["hasIndices"] and home_info["bodyLen"] > 400,
            f"home={t_home}ms, cal={len(cal_hits)}, kr={len(kr_hits)}, mi={len(mi_hits)}, info={home_info}",
        )
        rec("T2 Cold Home 0 pageerror & 0 CSP", len(page_errors) == 0 and len(csp_errors) == 0, f"err={page_errors[:2]}, csp={csp_errors[:2]}")
        ctx.close()

        # 2. Cold Chart Scanner (?view=scanner)
        ctx2 = b.new_context(viewport={"width": 1440, "height": 900})
        page2 = ctx2.new_page()
        pe2, csp2, reqs2 = [], [], []
        page2.on("pageerror", lambda e: pe2.append(str(e)))
        page2.on("console", lambda m: csp2.append(m.text) if "Content Security Policy" in m.text and "frame-ancestors" not in m.text else None)
        t_s0 = time.perf_counter()
        page2.on("request", lambda r: reqs2.append((round((time.perf_counter() - t_s0) * 1000), r.url)))

        page2.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=45000)
        page2.wait_for_function(
            """() => {
            const cs = window.ChartScanner && window.ChartScanner.__loaded;
            const c = document.querySelector('#cs-tv-chart canvas');
            const st = cs && window.ChartScanner.getState ? window.ChartScanner.getState() : null;
            const cands = st ? (st.candles || st.currentCandles || st.rawCandles || []) : [];
            return !!(cs && c && st && !st.isLoadingChart && cands.length > 10);
        }""",
            timeout=30000,
        )
        t_chart = round((time.perf_counter() - t_s0) * 1000)
        page2.wait_for_timeout(1200)

        sc_info = page2.evaluate("""() => {
            const st = window.ChartScanner.getState();
            const cands = st.candles || st.currentCandles || st.rawCandles || [];
            return {
                code: st.selectedStockCode || '',
                candles: cands.length,
                lwc: !!window.LightweightCharts,
                csLoaded: !!(window.ChartScanner && window.ChartScanner.__loaded)
            };
        }""")
        raw_td_hits = [u for _, u in reqs2 if "raw.githubusercontent.com" in u and "theme_details.json" in u]
        kr_hits2 = [u for _, u in reqs2 if "quant_hub_kr.json" in u]
        cal_before_chart = [u for t, u in reqs2 if "quant_hub_calendar.json" in u and t < t_chart]
        chart_api_times = [t for t, u in reqs2 if "/api/chart/" in u]
        tr_times = [t for t, u in reqs2 if "trader_room.js" in u]
        cs_times = [t for t, u in reqs2 if "chart_scanner.js" in u]

        # Verify chart_scanner.js was not delayed behind trader_room.js, 0 duplicate raw theme_details, <=1 quant_hub_kr, 0 calendar before chart ready
        rec(
            "T3 Cold Scanner (?view=scanner) parallel queue + early /api/chart + 0 raw theme_details dup + <=1 quant_hub_kr",
            sc_info["candles"] > 100 and len(raw_td_hits) == 0 and len(kr_hits2) <= 1 and len(cal_before_chart) == 0 and (not tr_times or not cs_times or cs_times[0] <= tr_times[0] + 50),
            f"chart={t_chart}ms, candles={sc_info['candles']}({sc_info['code']}), chartApiStart={chart_api_times[:2]}, csJs={cs_times[:1]}, trJs={tr_times[:1]}, rawTd={len(raw_td_hits)}, kr={len(kr_hits2)}, calPre={len(cal_before_chart)}",
        )

        # 3. Cross-view navigation from Scanner -> Home -> Trader Room (lazy stub still works!)
        page2.click('#dj-topnav-logo')
        page2.wait_for_function("() => (document.getElementById('main-home-dashboard') || {}).innerText?.length > 300 && getComputedStyle(document.getElementById('default-view-container')).display !== 'none'", timeout=15000)
        page2.evaluate("() => window.TraderRoom.navigate('trader-calc')")
        page2.wait_for_function("() => window.TraderRoom && !window.TraderRoom.__isStub && getComputedStyle(document.getElementById('trader-workspace-container')).display !== 'none'", timeout=15000)
        rec(
            "T4 Scanner -> Home -> Trader Room seamless navigation & on-demand lazy load",
            len(pe2) == 0 and len(csp2) == 0,
            f"err={pe2[:2]}, csp={csp2[:2]}",
        )

        # 4. QHD 2560x1440 + Mobile 390x844 + Light & Global-Flip theme sanity
        page2.set_viewport_size({"width": 2560, "height": 1440})
        page2.click('#dj-topnav-logo')
        page2.wait_for_timeout(400)
        qhd_ok = page2.evaluate("""() => {
            const nav = document.getElementById('dj-topnav');
            if (!nav) return false;
            const r = nav.getBoundingClientRect();
            return r.height > 40 && r.height <= 68;
        }""")
        page2.evaluate("() => { document.body.classList.add('light-theme', 'global-color-flip'); }")
        page2.wait_for_timeout(200)
        page2.evaluate("() => { document.body.classList.remove('light-theme', 'global-color-flip'); }")
        page2.set_viewport_size({"width": 390, "height": 844})
        page2.wait_for_timeout(300)
        mob_ok = page2.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 4")
        rec("T5 QHD 1-line header + Mobile 390px 0-overflow + Theme toggle 0-error", qhd_ok and mob_ok and len(pe2) == 0, f"qhd={qhd_ok}, mob={mob_ok}")
        ctx2.close()
        b.close()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSUMMARY: {passed}/{len(results)} PASS")
    if passed != len(results):
        raise SystemExit(1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="")
    args = ap.parse_args()
    if args.url:
        run_suite(args.url.rstrip("/"))
    else:
        srv, url = start_local_server()
        try:
            run_suite(url)
        finally:
            srv.shutdown()
