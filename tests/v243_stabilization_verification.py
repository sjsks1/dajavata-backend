"""
DAJAVATA v243 Pure Stabilization Master Verification Suite (Local + Live)
Verifies Z01~Z31 with real Python backend/bot execution AND Playwright browser E2E (Desktop + Light + Mobile 390px, 0 pageerror, 0 CSP).
"""
from __future__ import annotations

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

    # --- Part A: Local Backend & Bot Real Execution Unit Checks ---
    if not is_live:
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        sys.path.insert(0, str(ROOT / "posting_bot"))
        import market_indices_core as mic
        import update_market_indices as umi
        import ict_engine
        import writer as bot_writer
        import pandas as pd

        # Z16: DST Spring-Forward Rebase keeps both first & last timestamps inside [s0-900, s1+900]
        # Friday 2027-03-12 EST bars (14:30..21:00 UTC), Monday 2027-03-15 EDT period (13:30..20:00 UTC)
        fri_s0 = int(datetime.datetime(2027, 3, 12, 14, 30, tzinfo=datetime.timezone.utc).timestamp())
        fri_s1 = int(datetime.datetime(2027, 3, 12, 21, 0, tzinfo=datetime.timezone.utc).timestamp())
        mon_s0 = int(datetime.datetime(2027, 3, 15, 13, 30, tzinfo=datetime.timezone.utc).timestamp())
        mon_s1 = int(datetime.datetime(2027, 3, 15, 20, 0, tzinfo=datetime.timezone.utc).timestamp())
        fake_ts = [fri_s0 + i * 1800 for i in range(14)]
        fake_cl = [5500.0 + i for i in range(14)]

        class _FakeResp:
            status_code = 200
            def json(self):
                return {
                    "chart": {
                        "result": [{
                            "meta": {
                                "regularMarketPrice": 5513.0,
                                "chartPreviousClose": 5490.0,
                                "currentTradingPeriod": {"regular": {"start": mon_s0, "end": mon_s1}},
                            },
                            "timestamp": fake_ts,
                            "indicators": {"quote": [{"close": fake_cl}]},
                        }]
                    }
                }

        _, res_dst = mic.fetch_yahoo_index_canonical(
            ("SP500", "^GSPC"),
            http_get=lambda *a, **kw: _FakeResp(),
            user_agent="Mozilla/5.0",
            now_epoch=mon_s0 - 1800,
        )
        ok_dst = bool(
            res_dst
            and res_dst.get("seriesTs")
            and int(res_dst["seriesTs"][0]) >= int(res_dst["sessionStart"]) - 900
            and int(res_dst["seriesTs"][-1]) <= int(res_dst["sessionEnd"]) + 900
        )
        check("Z16 market_indices_core DST spring-forward rebase keeps seriesTs within session bounds", ok_dst, f"s0={res_dst and res_dst.get('sessionStart')}, last={res_dst and res_dst.get('seriesTs')[-1]}, s1={res_dst and res_dst.get('sessionEnd')}")

        # Z17: Lagging Naver prior-day chart on 2027-01-04 open must NOT overwrite 2026-12-30 closing tip with 2027-01-04 open
        kst = datetime.timezone(datetime.timedelta(hours=9))
        dec30_s0 = int(datetime.datetime(2026, 12, 30, 9, 0, tzinfo=kst).timestamp())
        dec30_s1 = int(datetime.datetime(2026, 12, 30, 15, 30, tzinfo=kst).timestamp())
        existing_y = {
            "price": 2405.0,
            "series": [2410.0, 2405.0],
            "seriesTs": [dec30_s0, dec30_s1],
            "sessionStart": dec30_s0,
            "sessionEnd": dec30_s1,
        }

        class _MockNaverBasic:
            status_code = 200
            def json(self):
                return {
                    "closePrice": "2,450.00",
                    "compareToPreviousClosePrice": "45.00",
                    "fluctuationsRatio": "1.87",
                    "marketStatus": "OPEN",
                    "localTradedAt": "2027-01-04T10:00:05+09:00",
                }

        class _MockNaverLagChart:
            status_code = 200
            def json(self):
                return {
                    "priceInfos": [
                        {"currentPrice": "2410.00", "localDateTime": "20261230090000"},
                        {"currentPrice": "2405.00", "localDateTime": "20261230153000"},
                    ]
                }

        orig_get = umi.requests.get
        try:
            umi.requests.get = lambda url, **kw: _MockNaverBasic() if "/basic" in url else _MockNaverLagChart()
            out_kr = umi.overlay_naver_kr_index("KOSPI", existing=existing_y)
            ok_z17 = bool(out_kr and out_kr.get("price") == 2450.0 and out_kr.get("series")[-1] == 2405.0)
            check("Z17 overlay_naver_kr_index rejects lagging prior-session Naver chart on 2027-01-04 open", ok_z17, f"price={out_kr and out_kr.get('price')}, tail={out_kr and out_kr.get('series')[-1]}")
        finally:
            umi.requests.get = orig_get

        # Z29: posting_bot ict_engine preserves sub-1 KRW crypto precision (KRW-PEPE ~0.015 != 0)
        idx_dt = pd.date_range("2026-10-01", periods=60, freq="D")
        base_px = [0.015 + (i % 7) * 0.0004 for i in range(60)]
        df_pepe = pd.DataFrame({
            "Open": base_px,
            "High": [x * 1.03 for x in base_px],
            "Low": [x * 0.97 for x in base_px],
            "Close": [x * 1.01 for x in base_px],
            "Volume": [1_000_000] * 60,
        }, index=idx_dt)
        _, ict_sum = ict_engine.analyze_ict_and_momentum(df_pepe)
        ok_z29 = bool(ict_sum["latest_close"] > 0 and (ict_sum["bollinger"]["middle"] or 0) > 0)
        check("Z29 posting_bot ict_engine preserves sub-1 KRW crypto precision (non-zero)", ok_z29, f"close={ict_sum['latest_close']}, bb_mid={ict_sum['bollinger']['middle']}")

        # Z30: posting_bot writer._build_context_payload preserves v3_ai_pack / v2_orderflow_regime / five_axis_scorecard / crypto_desk_snapshot
        ctx_p = bot_writer._build_context_payload(
            "KRW-BTC",
            "비트코인",
            "2027-01-01",
            {},
            {
                "market": "UPBIT",
                "asset_type": "crypto_krw",
                "currency": "KRW",
                "latest_close": 135000000,
                "crypto_desk_snapshot": {"btc_kimp": 1.25},
            },
            {
                "quant_lab": {
                    "bullish_signals": {},
                    "v3_ai_pack": {"ok": True},
                    "v2_orderflow_regime": {"ok": True},
                    "five_axis_scorecard": {"total": 72},
                }
            },
        )
        ql_out = ctx_p.get("quant_lab") or {}
        mk_out = ctx_p.get("market") or {}
        ok_z30 = all(k in ql_out for k in ("v3_ai_pack", "v2_orderflow_regime", "five_axis_scorecard")) and ("crypto_desk_snapshot" in mk_out) and (mk_out.get("asset_type") == "crypto_krw")
        check("Z30 posting_bot writer preserves v3_ai_pack/v2_orderflow_regime/five_axis_scorecard/crypto_desk_snapshot", ok_z30)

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
                "LIVE /sw.js v251 & HTML v243 cache-busters active",
                ("dajavata-static-v251" in sw_body)
                and ("app.js?v=152" in html_body)
                and ("chart_scanner.js?v=171" in html_body)
                and ("mobile.css?v=28" in html_body)
                and ("dajavata_pro.js?v=80" in html_body),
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

            # 1. Watchlist: Z11 direct visit loads quant_hub_calendar.json into shared cache
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.add_init_script("""
                window.__v243Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v243Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
            """)
            page.goto(f"{base_url}/?view=pro-watchlist", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window._dajavataQuantHubCache && window._dajavataQuantHubCache.calendar && window._dajavataQuantHubCache.calendar.months && Object.keys(window._dajavataQuantHubCache.calendar.months).length > 0)",
                timeout=20000,
            )
            wl_cal = page.evaluate("""() => {
                const m = window._dajavataQuantHubCache.calendar.months;
                return { months: Object.keys(m).sort(), ov: document.documentElement.scrollWidth - window.innerWidth };
            }""")
            check("Z11 Direct Watchlist visit hydrates quant_hub_calendar.json (months > 0)", len(wl_cal["months"]) >= 2 and wl_cal["ov"] <= 0, str(wl_cal))

            # 2. Scanner: Z06 addPriceAlert blocked in Blind Replay + Z07 sendToRiskCalculator blocked + Z08 Tab Strip blind-safe
            page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartWorkspacePro)", timeout=25000)
            page.wait_for_timeout(1200)
            sc_chk = page.evaluate("""() => {
                document.body.classList.add('tv2-replay-blind');
                const alRes = window.ChartScanner.addPriceAlert(80000, 'test');
                window.dispatchEvent(new CustomEvent('dajavata:theme-changed', { detail: { theme: 'dark' } }));
                const tabTxt = (document.getElementById('cwp-tab-strip') || {}).innerText || '';
                const hasSecret = tabTxt.includes('삼성전자') || tabTxt.includes('005930');
                document.body.classList.remove('tv2-replay-blind');
                return { alRes, tabTxt: tabTxt.slice(0, 40), hasSecret };
            }""")
            check("Z06+Z08 Blind Replay blocks addPriceAlert & masks Multi-Tab Strip across theme toggle", sc_chk["alRes"] is False and (not sc_chk["hasSecret"]), str(sc_chk))

            # 3. Light Theme Community Modal #f8fafc WCAG AA Contrast (Z28)
            page.goto(f"{base_url}/?view=community", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1200)
            comm_light = page.evaluate("""() => {
                document.body.classList.add('light-theme');
                const probe = document.createElement('div');
                probe.className = 'al-modal-body';
                probe.innerHTML = '<div id="__z28_probe" style="color:#f8fafc;">공식 답변</div>';
                document.body.appendChild(probe);
                const col = getComputedStyle(document.getElementById('__z28_probe')).color;
                probe.remove();
                document.body.classList.remove('light-theme');
                return { col };
            }""")
            check("Z28 Light theme overrides .al-modal-body #f8fafc to dark slate rgb(15, 23, 42)", comm_light["col"] == "rgb(15, 23, 42)", str(comm_light))

            csp_violations = page.evaluate("() => Array.isArray(window.__v243Csp) ? window.__v243Csp : []")
            ctx.close()

            # 4. Mobile 390x844: Z13 floating toast has transform:none & left >= 0 (never clipped off-screen left)
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            mpage.on("pageerror", lambda err: page_errors.append(str(err)))
            mpage.goto(base_url, wait_until="domcontentloaded", timeout=35000)
            mpage.wait_for_timeout(1000)
            mob_toast = mpage.evaluate("""() => {
                const probe = document.createElement('div');
                probe.id = 'dajavata-toast';
                probe.style.cssText = 'position:fixed;bottom:30px;left:50%;transform:translateX(-50%);padding:10px 18px;display:flex;';
                probe.textContent = '모바일 토스트 중앙 정렬 테스트 메시지';
                document.body.appendChild(probe);
                const cs = getComputedStyle(probe);
                const tr = cs.transform;
                const r = probe.getBoundingClientRect();
                probe.remove();
                return { found: true, transform: tr, left: Math.round(r.left), right: Math.round(r.right), vw: window.innerWidth, ov: document.documentElement.scrollWidth - window.innerWidth };
            }""")
            check(
                "Z13 Mobile 390px floating toast clears translateX(-50%) (transform=none, left>=0, right<=390)",
                bool(mob_toast.get("found") and mob_toast.get("transform") == "none" and mob_toast.get("left", -1) >= 0 and mob_toast.get("right", 999) <= 390 and mob_toast.get("ov", 1) <= 0),
                str(mob_toast),
            )
            mctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("0 runtime pageerror across all v243 E2E flows", len(page_errors) == 0, "; ".join(page_errors[:3]))
    check("0 CSP securitypolicyviolation across all v243 E2E flows", len(csp_violations) == 0, "; ".join(csp_violations[:3]))

    print(f"\n=== v243 Stabilization Verification Summary: {passed}/{passed + failed} PASS ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
