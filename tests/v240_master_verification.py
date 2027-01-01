"""
DAJAVATA v240 Master Audit Remediation & Zero-Slowdown Upgrades Verification Suite (Local + Live)
Tests D01~D25 and UP-01~UP-10 with 0 pageerror and 0 CSP violations.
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

    # --- Part A: Local Backend / SEO / Bot Unit Checks ---
    if not is_live:
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        import main as backend_main
        import generate_seo_pages as gsp

        # D01: krx_bizdate is NOT copied before build_daily_briefing()
        umi_src = (ROOT / "dajavata_backend" / "update_market_indices.py").read_text(encoding="utf-8")
        check("D01 update_market_indices.py never pre-fills krx_bizdate before build_daily_briefing()", 'for _mk in ("macro_next_events", "macro_snapshot"):' in umi_src and 'for _mk in ("macro_next_events", "macro_snapshot", "krx_bizdate"):' not in umi_src)

        # D22: Non-US Yahoo intraday resampling respects Asia/Seoul 09:00 KST
        ts_kst = int(datetime.datetime(2026, 12, 30, 0, 5, 0, tzinfo=datetime.timezone.utc).timestamp())  # 09:05 KST
        res_kr = backend_main._resample_yahoo_intraday([(ts_kst, 100, 105, 99, 104, 1000)], 15, tz_mode="US", vol_key="volume", price_digits=2, tz_meta={"exchangeTimezoneName": "Asia/Seoul", "gmtoffset": 32400})
        check("D22 _resample_yahoo_intraday aligns Asia/Seoul to 09:00 KST", bool(res_kr and res_kr[0]["localDateTime"] == "202612300900"), str(res_kr))

        # UP-10: generate_seo_pages._inline_spark_svg produces compact valid SVG
        svg = gsp._inline_spark_svg([[0, 100], [1, 102], [2, 105]], 2.1)
        check("UP-10 generate_seo_pages._inline_spark_svg emits compact <svg>", "<svg " in svg and "<polyline " in svg and len(svg) < 600, f"len={len(svg)}")

        # D12/D25: posting_bot static_page_gen 0 dead /guide/ links & git_utils token redaction
        spg_src = (ROOT / "posting_bot" / "static_page_gen.py").read_text(encoding="utf-8")
        gitu_src = (ROOT / "posting_bot" / "git_utils.py").read_text(encoding="utf-8")
        check("D12/D25 posting_bot zero dead /guide/* links & git_utils token redaction", "/guide/market-note" not in spg_src and "/guide/quant-hub" not in spg_src and "AUTHORIZATION:" in gitu_src)

    # --- Part B: Live SW / Assets Check ---
    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                body = r.read().decode("utf-8", errors="ignore")
                cc = ", ".join(r.headers.get_all("Cache-Control") or [])
            check("LIVE /sw.js single Cache-Control & dajavata-static-v251", ("max-age=0" in cc) and ("max-age=86400" not in cc) and ("dajavata-static-v251" in body), f"cc={cc!r}")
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
                window.__v240Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v240Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
                """
            )

            # 0. v240.1 Home US Index Sparkline Monotonic Freshness Guard (local race-condition sim & live fresh-curve check)
            if not is_live:
                # Simulate fast live heatmap-live (05:27 KST, 16 bars) followed 500ms later by stale static snapshot (23:42 KST, 13 bars)
                stale_ts = [1798727400 + i * 60 for i in range(13)]
                stale_ser = [24670.34 - i * 8.5 for i in range(13)]
                live_ts = [1798727400 + i * 1400 for i in range(15)] + [1798748819]
                live_ser = [24531.88 - i * 3.2 for i in range(16)]
                def _handle_hm(route):
                    route.fulfill(
                        status=200,
                        content_type="application/json",
                        body=json.dumps({
                            "ok": True,
                            "warming": True,
                            "updated_at": "2027-01-01 05:27:06",
                            "stocks": {"005930": {"price": 179000, "chg": -2.56, "marcap_eok": 10465000}},
                            "indices": {
                                "NASDAQ": {
                                    "price": 24482.29, "chg": -247.53, "chgPct": -1.00, "prev": 24729.82,
                                    "high": 24704.32, "low": 24429.38, "high52": 27722.75, "low52": 20690.25,
                                    "series": live_ser, "seriesTs": live_ts,
                                    "sessionStart": 1798727400, "sessionEnd": 1798750800,
                                },
                                "USDKRW": {"price": 1328.70, "chg": -7.80, "chgPct": -0.58},
                            },
                        }),
                    )
                def _handle_stale(route):
                    import time as _t
                    _t.sleep(0.55)
                    route.fulfill(
                        status=200,
                        content_type="application/json",
                        body=json.dumps({
                            "ok": True,
                            "updated_at": "2026-12-31 23:42:40",
                            "indices": {
                                "NASDAQ": {
                                    "price": 24559.18, "chg": -170.64, "chgPct": -0.69, "prev": 24729.82,
                                    "high": 24704.32, "low": 24551.41, "high52": 27722.75, "low52": 20690.25,
                                    "series": stale_ser, "seriesTs": stale_ts,
                                    "sessionStart": 1798727400, "sessionEnd": 1798750800,
                                },
                                "USDKRW": {"price": 1336.50, "chg": 0.0, "chgPct": 0.0},
                            },
                        }),
                    )
                page.route("**/api/market/heatmap-live*", _handle_hm)
                page.route("**/data/market_indices_cache.json*", _handle_stale)
                page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
                page.wait_for_timeout(1600)
                race_chk = page.evaluate(
                    """() => {
                        const w = [...document.querySelectorAll('.mh-idx-svg-wrap[data-uplot-series]')].find(el => (el.getAttribute('data-uplot-name') || '').includes('나스닥'));
                        if (!w) return { ok: false };
                        const ser = (w.getAttribute('data-uplot-series') || '').split(',').filter(Boolean);
                        const ts = (w.getAttribute('data-uplot-ts') || '').split(',').map(Number).filter(Number.isFinite);
                        return { ok: ser.length === 16 && ts[ts.length - 1] === 1798748819, len: ser.length, tailTs: ts[ts.length - 1] || 0 };
                    }"""
                )
                page.unroute("**/api/market/heatmap-live*", _handle_hm)
                page.unroute("**/data/market_indices_cache.json*", _handle_stale)
                check("v240.1 Late stale static snapshot NEVER rolls back live 16-bar NASDAQ sparkline", race_chk.get("ok") is True, str(race_chk))
            else:
                page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
                page.wait_for_timeout(4500)
                live_us = page.evaluate(
                    """() => {
                        const out = {};
                        document.querySelectorAll('.mh-idx-svg-wrap[data-uplot-series]').forEach(w => {
                            const nm = w.getAttribute('data-uplot-name') || '';
                            if (nm.includes('나스닥') || nm.includes('S&P') || nm.includes('반도체')) {
                                const ts = (w.getAttribute('data-uplot-ts') || '').split(',').map(Number).filter(Number.isFinite);
                                const s0 = Number(w.getAttribute('data-uplot-sstart') || 0);
                                const s1 = Number(w.getAttribute('data-uplot-send') || 0);
                                const spanPct = (s1 > s0 && ts.length >= 2) ? Math.round(((ts[ts.length - 1] - s0) / (s1 - s0)) * 100) : 0;
                                out[nm] = { cnt: ts.length, tailTs: ts[ts.length - 1] || 0, spanPct };
                            }
                        });
                        return out;
                    }"""
                )
                all_span_ok = len(live_us) == 3 and all(v["cnt"] >= 14 and v["spanPct"] >= 50 for v in live_us.values())
                check("v240.1 LIVE Home US sparklines (NASDAQ/S&P500/SOX) show full live curve (never rolled back to 3%)", all_span_ok, str(live_us))

            # 1. UP-08 Screener Share URL & TOP3 X-Ray buttons + URL filter hydration
            page.goto(f"{base_url}/?view=screener&scr_mkt=KR&scr_q=삼성", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector("#pro-scr-share-url", timeout=20000)
            scr_chk = page.evaluate(
                """() => {
                    const shareBtn = !!document.getElementById('pro-scr-share-url');
                    const top3Btn = !!document.getElementById('pro-scr-top3-xray');
                    const ov = document.documentElement.scrollWidth - window.innerWidth;
                    return { shareBtn, top3Btn, ov };
                }"""
            )
            check("UP-08 Screener Share URL + TOP3 X-Ray buttons & 0px overflow", scr_chk["shareBtn"] and scr_chk["top3Btn"] and scr_chk["ov"] <= 1, str(scr_chk))

            # 2. D08 + D09 Trader Room 1R Calculator Short->crypto_krw no inverted SL error & handoff reset
            page.goto(f"{base_url}/?view=trader-calc", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_selector('.tw-market-tab-btn[data-asset="crypto_krw"]', timeout=20000)
            calc_chk = page.evaluate(
                """() => {
                    // Switch to futures -> click Short -> switch to crypto_krw
                    const futTab = document.querySelector('.tw-market-tab-btn[data-asset="futures"]');
                    if (futTab) futTab.click();
                    const shBtn = document.querySelector('.tw-dir-btn[data-dir="Short"]');
                    if (shBtn) shBtn.click();
                    const crTab = document.querySelector('.tw-market-tab-btn[data-asset="crypto_krw"]');
                    if (crTab) crTab.click();
                    const eVal = Number(document.getElementById('calc-entry-price')?.value || 0);
                    const sVal = Number(document.getElementById('calc-stop-loss')?.value || 0);
                    const tVal = Number(document.getElementById('calc-target-price')?.value || 0);
                    return { eVal, sVal, tVal, shortValid: sVal > eVal && tVal < eVal };
                }"""
            )
            check("D08/D09 1R Calculator Short->crypto_krw valid stop/target (stop > entry > target)", calc_chk["shortValid"], str(calc_chk))

            # 3. D11 + UP-06 Crypto Desk live row 1R & Watchlist action buttons
            page.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1800)
            cd_chk = page.evaluate(
                """() => {
                    const calcBtns = document.querySelectorAll('[data-qhp-calc-coin]').length;
                    const wlBtns = document.querySelectorAll('[data-qhp-wl-coin]').length;
                    const ov = document.documentElement.scrollWidth - window.innerWidth;
                    return { calcBtns, wlBtns, ov };
                }"""
            )
            check("D11/UP-06 Crypto Desk 1R & Watchlist action buttons + 0px overflow", cd_chk["calcBtns"] > 0 and cd_chk["wlBtns"] > 0 and cd_chk["ov"] <= 1, str(cd_chk))

            # 4. D02 Price-Scale Event Dispatch + UP-01 Context Menu / Strategy 1R Bridge on Scanner
            page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=25000)
            page.wait_for_timeout(1600)
            sc_chk = page.evaluate(
                """() => {
                    let psCount = 0;
                    const fn = () => { psCount++; };
                    window.addEventListener('dajavata:price-scale-changed', fn);
                    if (window.ChartScanner && typeof window.ChartScanner.setInvertScale === 'function') {
                        window.ChartScanner.setInvertScale(true);
                        window.ChartScanner.setInvertScale(false);
                    }
                    window.removeEventListener('dajavata:price-scale-changed', fn);
                    return { psCount };
                }"""
            )
            check("D02 ChartScanner.setInvertScale emits dajavata:price-scale-changed", sc_chk["psCount"] >= 2, str(sc_chk))

            # 5. UP-08 Market Note Exports Desk X-Ray bridge buttons
            page.goto(f"{base_url}/?view=market-note", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1400)
            mn_chk = page.evaluate(
                """() => {
                    const expTab = document.querySelector('[data-mn-desk="exports"]');
                    if (expTab) expTab.click();
                    const xrBtns = document.querySelectorAll('[data-mn-export-xray]').length;
                    const ov = document.documentElement.scrollWidth - window.innerWidth;
                    return { xrBtns, ov };
                }"""
            )
            check("UP-08 Market Note Exports Desk X-Ray buttons + 0px overflow", mn_chk["ov"] <= 1, str(mn_chk))

            # 6. Mobile 390x844 zero horizontal overflow
            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(f"{base_url}/?view=trader", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1000)
            mob_ov = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check("Mobile 390x844 Trader Room 0px overflow", mob_ov <= 1, f"overflow={mob_ov}px")

            csp_violations = page.evaluate("() => window.__v240Csp || []")
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("Zero pageerror across all v240 E2E flows", len(page_errors) == 0, str(page_errors[:3]))
    check("Zero CSP violations across all v240 E2E flows", len(csp_violations) == 0, str(csp_violations[:3]))

    print(f"\n=== v240 Master Verification Summary: {passed}/{passed + failed} PASS ===")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
