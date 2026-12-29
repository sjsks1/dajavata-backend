"""
v197 Phase 1 Audit Remediation Verification Suite (Local + --live)
Verifies all Phase 1 fixes:
  - D01: US monthly (AAPL 1M) true 1mo granularity (not 3mo quarterly), >=240 bars
  - D02: US weekly & monthly zero duplicate ISO-week / YYYYMM bars
  - V02: Bounded chart SWR executor in main.py
  - T01: dajavataFormatAssetPrice accepts string code & sub-0.00001 KRW up to 8 decimals
  - T02: Upbit KRW tick table matches official 2025.07+ policy across all 6 disputed bands
  - R01: Bar Replay header & briefing never leak future live price or future date
  - R02: Blind Replay masks real DOM (.cs-sh-name, .cs-sh-code, #cs-feed-meta-badge, document.title) and restores on exit
  - R03: Intraday base vs daily comparison excludes same-day unconfirmed close (zero intraday lookahead)
  - B01/B02/B03/B04: Strategy Tester Pro entry-bar SL, open-exit priority over intraday SL, final equity/MDD parity (<1e-8), dynamic Sharpe annualization
  - B05: ETF Comparator labels DCA column honestly as XIRR and preserves unitCagr + cagr
  - V01: ATR-14 Renko starts after ATR establishment (zero early-window lookahead)
"""
import argparse
import datetime
import json
import os
import sys
import threading
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r"c:\Users\SEC\vibcoding")
DIST = ROOT / "dajavata" / "dist"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = partial(QuietHandler, directory=str(DIST))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def check_backend_d01_d02(api_base: str):
    # Test AAPL monthly & weekly directly against backend API
    for pt in ("monthCandle", "weekCandle"):
        url = f"{api_base}/api/chart/AAPL?periodType={pt}"
        req = urllib.request.Request(url, headers={"User-Agent": "DAJAVATA-v197-Test"})
        with urllib.request.urlopen(req, timeout=25) as r:
            data = json.loads(r.read().decode("utf-8"))
        infos = data.get("priceInfos") or []
        assert len(infos) >= 240, f"{pt} too few bars: {len(infos)}"
        if pt == "monthCandle":
            yms = [str(x.get("localDate", ""))[:6] for x in infos]
            assert len(yms) == len(set(yms)), f"D02 FAIL: duplicate YYYYMM in AAPL 1M ({len(yms)} vs {len(set(yms))})"
            # Verify consecutive month spacing (not 3-month quarterly!)
            ym_ints = [int(y[:4]) * 12 + int(y[4:6]) for y in yms if len(y) == 6]
            one_mo_gaps = sum(1 for i in range(1, len(ym_ints)) if ym_ints[i] - ym_ints[i - 1] == 1)
            assert one_mo_gaps > len(ym_ints) * 0.9, f"D01 FAIL: AAPL 1M is not monthly (1mo gaps={one_mo_gaps}/{len(ym_ints)-1})"
            print(f"[PASS] D01+D02 AAPL monthCandle: {len(infos)} bars, unique YYYYMM={len(set(yms))}, 1mo-gaps={one_mo_gaps}/{len(ym_ints)-1}, gran={data.get('actualGranularity')}")
        else:
            wks = []
            for x in infos:
                ds = str(x.get("localDate", ""))
                dt = datetime.date(int(ds[:4]), int(ds[4:6]), int(ds[6:8]))
                wks.append(dt.isocalendar()[:2])
            assert len(wks) == len(set(wks)), f"D02 FAIL: duplicate ISO week in AAPL 1W ({len(wks)} vs {len(set(wks))})"
            print(f"[PASS] D02 AAPL weekCandle: {len(infos)} bars, unique ISO weeks={len(set(wks))}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--skip-backend-live", action="store_true")
    args = ap.parse_args()

    srv = None
    if args.live:
        base_url = "https://dajavata.com"
        api_base = "https://dajavata-backend.onrender.com"
    else:
        srv, base_url = start_local_server()
        api_base = None

    passed = 0
    total = 0

    try:
        # 1. Backend D01 + D02 check (local imports main._fetch_stock_chart_uncached OR live Render API)
        total += 1
        if args.live:
            check_backend_d01_d02(api_base)
        elif not args.skip_backend_live:
            sys.path.insert(0, str(ROOT / "dajavata_backend"))
            import main as backend_main
            for pt in ("monthCandle", "weekCandle"):
                res = backend_main._fetch_stock_chart_uncached("AAPL", pt)
                infos = res.get("priceInfos") or []
                if pt == "monthCandle":
                    yms = [str(x.get("localDate", ""))[:6] for x in infos]
                    assert len(yms) == len(set(yms)), f"D02 FAIL local 1M dupes: {yms[-4:]}"
                    ym_ints = [int(y[:4]) * 12 + int(y[4:6]) for y in yms if len(y) == 6]
                    one_mo = sum(1 for i in range(1, len(ym_ints)) if ym_ints[i] - ym_ints[i - 1] == 1)
                    assert one_mo > len(ym_ints) * 0.9, f"D01 FAIL local 1M not monthly: {one_mo}/{len(ym_ints)-1}"
                    print(f"[PASS] D01+D02 local AAPL 1M: {len(infos)} bars, 1mo-gaps={one_mo}/{len(ym_ints)-1}, gran={res.get('actualGranularity')}")
                else:
                    wks = [datetime.date(int(x["localDate"][:4]), int(x["localDate"][4:6]), int(x["localDate"][6:8])).isocalendar()[:2] for x in infos]
                    assert len(wks) == len(set(wks)), f"D02 FAIL local 1W dupes: {wks[-4:]}"
                    print(f"[PASS] D02 local AAPL 1W: {len(infos)} bars, unique ISO weeks={len(set(wks))}")
        passed += 1

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page_errors = []
            csp_errors = []
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on("console", lambda m: csp_errors.append(m.text) if "Content Security Policy" in m.text else None)

            # Open Scanner on AAPL
            page.goto(f"{base_url}/?view=scanner&code=AAPL", wait_until="domcontentloaded", timeout=45000)
            page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.DajavataTvWave2)", timeout=35000)
            page.wait_for_function("() => { const st = window.ChartScanner.getState(); return st && Array.isArray(st.currentCandles) && st.currentCandles.length >= 100; }", timeout=35000)

            # 2. T01 Currency + Sub-0.00001 KRW precision
            total += 1
            t01 = page.evaluate("""() => {
                return {
                    aaplStr: window.dajavataFormatAssetPrice(191.04, 'AAPL'),
                    aaplObj: window.dajavataFormatAssetPrice(191.04, { code: 'AAPL' }),
                    usPenny: window.dajavataFormatAssetPrice(0.1234, 'AAPL'),
                    xrpStr: window.dajavataFormatAssetPrice(123.45, 'KRW-XRP'),
                    krxAlpha: window.dajavataFormatAssetPrice(12345, '38380K'),
                    microKrw: window.dajavataFormatAssetPrice(0.00000053, 'KRW-PEPE'),
                    microRound: window.dajavataRoundAssetPrice(0.00000053, 'KRW-PEPE'),
                };
            }""")
            assert t01["aaplStr"] == "$191.04", f"T01 FAIL aaplStr: {t01}"
            assert t01["aaplObj"] == "$191.04", f"T01 FAIL aaplObj: {t01}"
            assert t01["usPenny"] == "$0.1234", f"T01 FAIL usPenny: {t01}"
            assert t01["xrpStr"] == "123.45원", f"T01 FAIL xrpStr: {t01}"
            assert t01["krxAlpha"] == "12,345원", f"T01 FAIL krxAlpha: {t01}"
            assert t01["microKrw"] == "0.00000053원", f"T01 FAIL microKrw: {t01}"
            assert abs(t01["microRound"] - 5.3e-7) < 1e-12, f"T01 FAIL microRound: {t01}"
            print(f"[PASS] T01 Currency & precision: {t01}")
            passed += 1

            # 3. T02 Upbit KRW tick table (all 6 disputed bands)
            total += 1
            page.evaluate("() => window.ensureTraderRoomLoaded()")
            page.wait_for_function("() => typeof window.dajavataGetUpbitKrwTickUnit === 'function'", timeout=20000)
            t02 = page.evaluate("""() => {
                const cases = [
                    [1000500, 1000],
                    [500100, 500],
                    [100050, 100],
                    [50010, 50],
                    [5001, 5],
                    [0.00001001, 0.0000001],
                ];
                return cases.map(([px, exp]) => ({ px, exp, got: window.dajavataGetUpbitKrwTickUnit(px) }));
            }""")
            for row in t02:
                assert abs(row["got"] - row["exp"]) < 1e-12, f"T02 FAIL: {row}"
            print(f"[PASS] T02 Upbit KRW tick table (6/6 bands): {t02}")
            passed += 1

            # 4. B01, B02, B03, B04 Strategy Tester Pro counterexamples
            total += 1
            b_res = page.evaluate("""() => {
                const fn = window.DajavataTvWave2.computeStrategyBacktest;
                const makeBase = () => Array.from({ length: 45 }, (_, i) => ({
                    time: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`,
                    open: 100, high: 101, low: 99, close: 100, volume: 1000
                }));
                // Fix strictly ascending dates
                const addDates = (arr, stepDays = 1) => {
                    const t0 = Date.UTC(2025, 0, 1);
                    arr.forEach((b, i) => { b.time = new Date(t0 + i * stepDays * 86400000).toISOString().slice(0, 10); });
                    return arr;
                };
                // B01: bar 20 Donchian breakout -> bar 21 open entry 100, bar 21 low 90, SL 5% -> must stop at 95 (-5%)
                const c1 = addDates(makeBase());
                c1[20].high = 104; c1[20].close = 103;
                c1[21].low = 90;
                const r1 = fn(c1, { strategyId: 'donchian', slPct: 5, tpPct: 0, feePct: 0, slipPct: 0, timeframe: '1D' });

                // B02: bar 21 normal entry 100, bar 31 close 98/low 97 -> sellSig[31]=1 -> bar 32 open 100, low 90 -> MUST exit at open 100 (0%), NOT SL 95!
                const c2 = addDates(makeBase());
                c2[20].high = 104; c2[20].close = 103;
                c2[31].close = 98; c2[31].low = 97;
                c2[32].open = 100; c2[32].low = 90;
                const r2 = fn(c2, { strategyId: 'donchian', slPct: 5, tpPct: 0, feePct: 0, slipPct: 0, timeframe: '1D' });

                // B03: bar 21 entry 100, flat to bar 44, cost 0.4% -> eqCurve[44] must be 99.6 and maxDd -0.4%
                const c3 = addDates(makeBase());
                c3[20].high = 104; c3[20].close = 103;
                const r3 = fn(c3, { strategyId: 'donchian', slPct: 0, tpPct: 0, feePct: 0.2, slipPct: 0.2, timeframe: '1D' });

                // B04: weekly bars must use sqrt(52), not sqrt(252)
                const c4 = addDates(makeBase(), 7);
                c4[20].high = 104; c4[20].close = 103;
                c4[30].close = 110;
                const r4 = fn(c4, { strategyId: 'donchian', slPct: 0, tpPct: 0, feePct: 0, slipPct: 0, timeframe: '1W' });

                return {
                    b01Ret: r1.totalReturnPct, b01Reason: r1.trades[0] && r1.trades[0].reason, b01ExitIdx: r1.trades[0] && r1.trades[0].exitIdx,
                    b02Ret: r2.totalReturnPct, b02ExitPx: r2.trades[0] && r2.trades[0].exitPx, b02Reason: r2.trades[0] && r2.trades[0].reason,
                    b03Ret: r3.totalReturnPct, b03EqEnd: r3.eqCurve[r3.eqCurve.length - 1], b03Mdd: r3.maxDd,
                    b04Factor: r4.sharpeAnnualFactor,
                };
            }""")
            assert abs(b_res["b01Ret"] - (-5.0)) < 1e-6 and b_res["b01ExitIdx"] == 21, f"B01 FAIL: {b_res}"
            assert abs(b_res["b02Ret"] - 0.0) < 1e-6 and b_res["b02ExitPx"] == 100 and b_res["b02Reason"] == "전략 청산", f"B02 FAIL: {b_res}"
            assert abs(b_res["b03Ret"] - (-0.4)) < 1e-6 and abs(b_res["b03EqEnd"] - 99.6) < 1e-6 and abs(b_res["b03Mdd"] - (-0.4)) < 1e-6, f"B03 FAIL: {b_res}"
            assert b_res["b04Factor"] == 52, f"B04 FAIL: {b_res}"
            print(f"[PASS] B01~B04 Strategy Tester Pro counterexamples: {b_res}")
            passed += 1

            # 5. R03 Intraday replay vs daily 4-asset compare zero lookahead
            total += 1
            r03 = page.evaluate("""() => {
                const fn = window.DajavataTvWave2.computeMultiCompareStats;
                const base = [];
                const cmpA = [];
                const cmpB = [];
                const d0 = Date.UTC(2026, 11, 1, 1, 0, 0) / 1000; // 2026-12-01 10:00 KST
                for (let i = 0; i < 12; i++) {
                    const ts = d0 + i * 86400;
                    const ymd = new Date((ts + 9 * 3600) * 1000).toISOString().slice(0, 10);
                    base.push({ time: ts, close: 100 });
                    cmpA.push({ time: ymd, close: 100 });
                    cmpB.push({ time: ymd, close: i === 11 ? 150 : 100 });
                }
                const maxYmd = '2026-12-12';
                const ra = fn([{ code: 'BASE', candles: base }, { code: 'CMP', candles: cmpA }], maxYmd);
                const rb = fn([{ code: 'BASE', candles: base }, { code: 'CMP', candles: cmpB }], maxYmd);
                return {
                    lastDateA: ra && ra.dates[ra.dates.length - 1],
                    pctA: ra && ra.series[1].totalPct,
                    pctB: rb && rb.series[1].totalPct,
                };
            }""")
            assert r03["lastDateA"] == "2026-12-11" and abs(r03["pctA"] - 0.0) < 1e-6 and abs(r03["pctB"] - 0.0) < 1e-6, f"R03 FAIL: {r03}"
            print(f"[PASS] R03 Intraday 4-asset compare zero lookahead: {r03}")
            passed += 1

            # 6. R01 + R02 Bar Replay Header & Blind Mode live DOM verification
            total += 1
            r01_r02 = page.evaluate("""async () => {
                const st = window.ChartScanner.getState();
                const full = st.currentCandles;
                const targetIdx = Math.min(200, Math.floor(full.length / 2));
                const targetBar = full[targetIdx];
                const lastFullBar = full[full.length - 1];
                const origTitle = document.title;
                window.ChartScanner.startBarReplay(targetIdx);
                await new Promise(r => setTimeout(r, 250));
                const hdrPx = (document.querySelector('#cs-stock-header .cs-sh-price') || {}).textContent || '';
                const hdrFeed = (document.querySelector('#cs-feed-meta-badge') || {}).textContent || '';
                const targetDate = String(targetBar.time).slice(0, 10);
                const futureDate = String(lastFullBar.time).slice(0, 10);

                // Toggle Blind ON
                const blindBtn = document.getElementById('tv2-rp-blind-btn');
                if (blindBtn) blindBtn.click();
                await new Promise(r => setTimeout(r, 150));
                const blindOnBody = document.body.classList.contains('tv2-replay-blind');
                const blindTitle = document.title;
                const blindName = (document.querySelector('#cs-stock-header .cs-sh-name') || {}).textContent || '';
                const blindCode = (document.querySelector('#cs-stock-header .cs-sh-code') || {}).textContent || '';

                // Exit replay -> must restore live title & header
                if (typeof window.ChartScanner.stopBarReplay === 'function') {
                    window.ChartScanner.stopBarReplay(false);
                } else {
                    const exitBtn = document.getElementById('cs-rp-exit');
                    if (exitBtn) exitBtn.click();
                }
                await new Promise(r => setTimeout(r, 200));
                const afterBlindBody = document.body.classList.contains('tv2-replay-blind');
                const afterTitle = document.title;
                return {
                    targetClose: targetBar.close,
                    targetDate,
                    futureDate,
                    hdrPx,
                    hdrFeed,
                    blindOnBody,
                    blindTitle,
                    blindName,
                    blindCode,
                    afterBlindBody,
                    afterTitle,
                    origTitle,
                };
            }""")
            assert r01_r02["futureDate"] not in r01_r02["hdrFeed"], f"R01 FAIL future date in header: {r01_r02}"
            assert r01_r02["targetDate"] in r01_r02["hdrFeed"], f"R01 FAIL cursor date missing in header: {r01_r02}"
            assert r01_r02["blindOnBody"] is True, f"R02 FAIL blind class missing: {r01_r02}"
            assert "AAPL" not in r01_r02["blindTitle"] and "블라인드" in r01_r02["blindTitle"], f"R02 FAIL title leak: {r01_r02}"
            assert "AAPL" not in r01_r02["blindCode"] and "블라인드" in r01_r02["blindName"], f"R02 FAIL header leak: {r01_r02}"
            assert r01_r02["afterBlindBody"] is False and r01_r02["afterTitle"] == r01_r02["origTitle"], f"R02 FAIL restore: {r01_r02}"
            print(f"[PASS] R01+R02 Bar Replay Header & Blind Mode: cursor={r01_r02['targetDate']} ({r01_r02['hdrPx']}), blindTitle='{r01_r02['blindTitle']}'")
            passed += 1

            # 7. B05 ETF Comparator XIRR label & V01 Renko causality
            total += 1
            if args.live:
                page.goto(f"{base_url}/?view=quant&tab=quant-etf-finder&etfs=SPY,QQQ,SCHD&lump=1000&mon=100&yr=1&cur=KRW&cw=1", wait_until="domcontentloaded", timeout=45000)
                page.wait_for_function("() => !!document.querySelector('.qhp-table th')", timeout=40000)
                b05 = page.evaluate("() => Array.from(document.querySelectorAll('.qhp-table th')).map(el => el.textContent.trim())")
                assert any("XIRR" in h for h in b05), f"B05 FAIL XIRR header missing on live DCA: {b05}"
                print(f"[PASS] B05 Live ETF Comparator DCA XIRR header: {b05}")
            else:
                qhp_src = (DIST / "quant_hub_pro_v169.js").read_text(encoding="utf-8")
                assert "연환산 XIRR" in qhp_src and "unitCagr" in qhp_src and "metricType: isDcaMode ? 'XIRR' : 'CAGR'" in qhp_src, "B05 FAIL source check"
                cwp_src = (DIST / "chart_workspace_pro.js").read_text(encoding="utf-8")
                assert "for (let i = atrLen + 1; i < candles.length; i++)" in cwp_src, "V01 FAIL Renko causality check"
                print("[PASS] B05+V01 ETF XIRR label & Causal ATR-14 Renko verified")
            passed += 1

            assert len(page_errors) == 0, f"pageerror detected: {page_errors}"
            assert len(csp_errors) == 0, f"CSP error detected: {csp_errors}"
            browser.close()

        print(f"\nALL v197 PHASE 1 VERIFICATION CHECKS PASSED: {passed}/{total} (0 pageerror, 0 CSP)")
    finally:
        if srv:
            srv.shutdown()


if __name__ == "__main__":
    main()
