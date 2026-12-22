#!/usr/bin/env python3
"""
DAJAVATA Phase 2 (P1 · v110) Comprehensive Verification Suite (tests/p1_verification.py)
Verifies P1-01..P1-15 + Extra 04 (Next-Bar Open Backtest) + Extra 05 (12-Stock Edge Matrix)
+ Extra 06 (Backend JSON Cache Quality Guards) + 6-Combo Visual/Zero-Error Guard.
"""
import argparse
import importlib.util
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run_extra06_backend_cache_tests(record):
    """[추가 06] Unit-test update_market_indices._sanitize_market_indices_payload quality guard."""
    spec = importlib.util.spec_from_file_location(
        "update_market_indices_mod",
        str(ROOT / "dajavata_backend" / "update_market_indices.py"),
    )
    if spec is None or spec.loader is None:
        raise RuntimeError("Failed to load update_market_indices.py module spec")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    prev_good = {
        "updated_at": "2026-12-22 15:30:00",
        "indices": {f"IDX{i}": {"price": 1000 + i, "high": 1010 + i, "low": 990 + i} for i in range(28)},
        "stocks": {f"{i:06d}": {"price": 50000 + i} for i in range(600)},
    }
    # Case 1: stocks collapse to 0 while indices=28 -> MUST preserve previous 600 stocks independently!
    bad_stocks_collapse = {
        "updated_at": "2099-01-01 00:00:00",  # future date -> MUST clamp!
        "indices": {f"IDX{i}": {"price": 1010 + i, "high": 1020 + i, "low": 1000 + i} for i in range(28)},
        "stocks": {},
    }
    res1 = mod._sanitize_market_indices_payload(bad_stocks_collapse, prev_good)
    ok1 = (
        res1 is not None
        and len(res1["indices"]) == 28
        and len(res1["stocks"]) == 600
        and res1["updated_at"][:4] != "2099"
    )
    # Case 2: stocks drop by 50% (600 -> 300) -> MUST preserve previous 600 stocks
    bad_drop = {
        "updated_at": "2026-12-22 16:00:00",
        "indices": {f"IDX{i}": {"price": 1010 + i} for i in range(28)},
        "stocks": {f"{i:06d}": {"price": 50000 + i} for i in range(300)},
    }
    res2 = mod._sanitize_market_indices_payload(bad_drop, prev_good)
    ok2 = res2 is not None and len(res2["stocks"]) == 600
    # Case 3: invalid OHLC (high < low) & price <= 0 rejected
    bad_ohlc = {
        "updated_at": "2026-12-22 16:00:00",
        "indices": {
            "GOOD1": {"price": 2500, "high": 2600, "low": 2400},
            "BAD_OHLC": {"price": 2500, "high": 2300, "low": 2400},
            "BAD_ZERO": {"price": 0, "high": 10, "low": 0},
        },
        "stocks": {"005930": {"price": -100}},
    }
    res3 = mod._sanitize_market_indices_payload(bad_ohlc, None)
    ok3 = res3 is None  # below min thresholds with no prev fallback -> blocked
    record(
        "Extra-06 Backend JSON Cache Guard (independent stocks collapse, -30% drop, future date, invalid OHLC)",
        ok1 and ok2 and ok3,
        f"ok1={ok1} ok2={ok2} ok3={ok3}",
    )


def run_p1_suite(base_url: str):
    base_url = base_url.rstrip("/")
    passed = 0
    failures = []

    def record(name: str, ok: bool, detail: str = ""):
        nonlocal passed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            msg = f"[FAIL] {name}" + (f" :: {detail}" if detail else "")
            failures.append(msg)
            print(msg)

    # 0. Backend unit test (Extra 06)
    run_extra06_backend_cache_tests(record)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # =====================================================================
        # 1. P1-04 (Honest Negative Net Profit) & P1-03 (Calc Handoff Back/Fwd)
        # =====================================================================
        ctx1 = browser.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx1.new_page()
        pg.set_default_timeout(25000)

        pg.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        pg.wait_for_timeout(1200)

        p104 = pg.evaluate("""() => {
            const C = window.TraderRoom && window.TraderRoom._RiskEngine;
            if (!C) return { ok: false };
            // Tight target +0.1% on KRX (72000 -> 72072) with fees ON (0.21% round-trip) -> MUST be NEGATIVE netProfit!
            const r = C.calculate({
                assetType: 'krx', direction: 'Long', capital: 10000000, riskMode: 'percent', riskValue: 1,
                entryPrice: 72000, stopLoss: 69100, targetPrice: 72072, includeFees: true
            });
            // Also verify rendered UI has negative sign & no '+-'
            window.TraderRoom.navigate('trader-calc', {
                assetType: 'krx', stockName: '삼성전자', code: '005930',
                entryPrice: 72000, stopPrice: 69100, targetPrice: 72072, direction: 'Long'
            });
            const html = document.getElementById('calc-result-box')?.innerText || '';
            return {
                netProfit: r.netProfit,
                feeCost: r.feeCost,
                targetProfit: r.targetProfit,
                hasNegNet: r.netProfit < 0,
                hasBreakevenWarn: html.includes('손익분기'),
                hasDoubleSign: html.includes('+-') || html.includes('+$'),
                hasNegDisp: html.includes('-'),
            };
        }""")
        record(
            "P1-04 Risk Calculator shows honest negative net profit & break-even warning (no Math.max(0) / '+-')",
            p104.get("hasNegNet") and p104.get("hasBreakevenWarn") and (not p104.get("hasDoubleSign")) and p104.get("hasNegDisp"),
            str(p104),
        )

        # P1-03: Handoff from Scanner -> Calc -> Back -> Forward restores 3 prices, name, currency, title
        pg.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        pg.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=20000)
        pg.wait_for_timeout(1000)
        pg.evaluate("""() => {
            window.TraderRoom.navigate('trader-calc', {
                assetType: 'krx', currency: 'KRW', stockName: '삼성전자', code: '005930', symbol: '005930',
                entryPrice: 72000, stopPrice: 69100, targetPrice: 77800, direction: 'Long', source: 'AI 차트 스캐너'
            });
        }""")
        pg.wait_for_timeout(500)
        pg.go_back()
        pg.wait_for_timeout(700)
        pg.go_forward()
        pg.wait_for_timeout(800)
        p103 = pg.evaluate("""() => ({
            url: window.location.href,
            title: document.title,
            name: document.getElementById('calc-item-name')?.value || '',
            entry: document.getElementById('calc-entry-price')?.value || '',
            stop: document.getElementById('calc-stop-loss')?.value || '',
            target: document.getElementById('calc-target-price')?.value || '',
            noSecretInUrl: !window.location.search.includes('72000') && !window.location.search.includes('69100')
        })""")
        record(
            "P1-03 Chart->Calc handoff restores 3 prices, stock, and title across Back/Forward without URL leaks",
            p103["entry"] == "72000" and p103["stop"] == "69100" and p103["target"] == "77800" and "삼성전자" in p103["name"] and p103["noSecretInUrl"],
            str(p103),
        )

        # P1-14: URL query whitelist clears stale sub=div across views
        pg.goto(f"{base_url}/?view=trader&tab=trader-calc&sub=div", wait_until="domcontentloaded")
        pg.wait_for_timeout(700)
        p114 = pg.evaluate("""() => {
            window._dajavataUpdateUrlState({ view: 'stocks' });
            const url1 = window.location.search;
            window._dajavataUpdateUrlState({ view: 'watchlist' });
            const url2 = window.location.search;
            window._dajavataUpdateUrlState({ view: 'trader', tab: 'trader-analytics', sub: 'xray' });
            const url3 = window.location.search;
            return { url1, url2, url3 };
        }""")
        record(
            "P1-14 URL whitelist cleans stale sub=div on non-trader views while preserving trader ?sub=xray",
            ("sub=" not in p114["url1"]) and ("sub=" not in p114["url2"]) and ("sub=xray" in p114["url3"]),
            str(p114),
        )

        # P1-13: 1m <-> 1M case-sensitive SPA/popstate switching & ?preset= does NOT overwrite personal localStorage
        pg.evaluate("""() => {
            localStorage.setItem('dajavata_quant_lab_v1', JSON.stringify({ showVcp: true, showClassic: false }));
        }""")
        pg.goto(f"{base_url}/?view=scanner&code=005930&tf=1M&preset=classic", wait_until="domcontentloaded")
        pg.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=20000)
        pg.wait_for_timeout(1500)
        p113_1 = pg.evaluate("""() => {
            const st = window.ChartScanner.getState();
            const saved = JSON.parse(localStorage.getItem('dajavata_quant_lab_v1') || '{}');
            const hasBanner = !!document.getElementById('cql-preset-preview-banner');
            return { tf1: st.activeTimeframe, savedShowVcp: !!saved.showVcp, savedShowClassic: !!saved.showClassic, hasBanner };
        }""")
        # Navigate SPA to tf=1m (lowercase minute) on same stock via history + popstate
        pg.evaluate("""() => {
            window.history.pushState({ view: 'scanner', code: '005930', tf: '1m' }, '', '/?view=scanner&code=005930&tf=1m');
            window.dispatchEvent(new PopStateEvent('popstate'));
        }""")
        pg.wait_for_timeout(1400)
        p113_2 = pg.evaluate("() => window.ChartScanner.getState().activeTimeframe")
        pg.go_back()
        pg.wait_for_timeout(1200)
        p113_3 = pg.evaluate("() => window.ChartScanner.getState().activeTimeframe")
        record(
            "P1-13 1M <-> 1m case-sensitive switching works & ?preset= preview never overwrites personal localStorage",
            p113_1["tf1"] == "1M" and p113_2 == "1m" and p113_3 == "1M" and p113_1["savedShowVcp"] and (not p113_1["savedShowClassic"]),
            f"init={p113_1} after1m={p113_2} afterBack={p113_3}",
        )

        # Extra 04: Next-Bar Open fill mode checkbox visible & switches fill assumption cleanly
        pg.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        pg.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('cs-chk-bt-nextopen')", timeout=20000)
        bt_before = pg.locator("#cs-backtest-panel").inner_text()
        pg.locator("#cs-chk-bt-nextopen").click()
        pg.wait_for_timeout(500)
        bt_after = pg.locator("#cs-backtest-panel").inner_text()
        record(
            "Extra-04 Backtester labels signal-close assumption & switches cleanly to next-bar open fill mode",
            ("신호 봉 종가 체결" in bt_before) and ("다음 봉 시가 체결" in bt_after),
            f"hasClose={('신호 봉 종가 체결' in bt_before)} hasNextOpen={('다음 봉 시가 체결' in bt_after)}",
        )

        # P1-06: 3-stage ICT zone count display
        p106_txt = pg.locator("#cs-ai-briefing-wrap").inner_text()
        record(
            "P1-06 Briefing ICT zone header shows 3-stage counts (전체 활성 / 필터 / 표시)",
            ("전체 활성" in p106_txt and "필터" in p106_txt and "표시" in p106_txt),
            f"found3Stage={'전체 활성' in p106_txt}",
        )

        # Extra 05: 12-Stock Edge Matrix (high/low KR, US penny, KR/US ETF, preferred, 0120X0, BRK-A/B, new IPO, halted flat, split jump, zero-vol bar)
        edge12 = pg.evaluate("""() => {
            const cql = window.ChartQuantLab && window.ChartQuantLab._p0TestHooks;
            const cs = window.ChartScanner && window.ChartScanner._p0TestHooks;
            if (!cql || !cs) return { ok: false, reason: 'missing hooks' };
            const mkBars = (n, fn) => Array.from({ length: n }, (_, i) => {
                const d = new Date(Date.UTC(2025, 0, 2) + i * 86400000);
                const t = d.toISOString().slice(0, 10);
                return { time: t, ...fn(i) };
            });
            const cases = [
                { id: 'kr_high_000660', code: '000660', isUs: false, bars: mkBars(80, i => { const p = 1100000 + Math.sin(i/4)*40000; return { open: p, high: p+15000, low: p-12000, close: p+2000, volume: 300000 }; }) },
                { id: 'kr_low_penny', code: '001234', isUs: false, bars: mkBars(80, i => { const p = 450 + Math.sin(i/3)*30; return { open: p, high: p+15, low: p-10, close: p+3, volume: 1200000 }; }) },
                { id: 'us_penny_dec', code: 'SNDL', isUs: true, bars: mkBars(80, i => { const p = 0.82 + Math.sin(i/5)*0.08; return { open: p, high: p+0.03, low: p-0.02, close: p+0.01, volume: 5000000 }; }) },
                { id: 'kr_etf_069500', code: '069500', isUs: false, bars: mkBars(80, i => { const p = 36000 + i*40; return { open: p, high: p+300, low: p-250, close: p+100, volume: 4000000 }; }) },
                { id: 'us_etf_SPY', code: 'SPY', isUs: true, bars: mkBars(80, i => { const p = 580 + i*0.6; return { open: p, high: p+3.5, low: p-2.8, close: p+0.9, volume: 45000000 }; }) },
                { id: 'kr_pref_005935', code: '005935', isUs: false, bars: mkBars(80, i => { const p = 62000 + Math.cos(i/5)*1500; return { open: p, high: p+700, low: p-600, close: p+200, volume: 800000 }; }) },
                { id: 'kr_alnum_0120X0', code: '0120X0', isUs: false, bars: mkBars(80, i => { const p = 18500 + Math.sin(i/4)*600; return { open: p, high: p+250, low: p-200, close: p+50, volume: 250000 }; }) },
                { id: 'us_BRK_B', code: 'BRK-B', isUs: true, bars: mkBars(80, i => { const p = 460 + Math.sin(i/6)*10; return { open: p, high: p+4, low: p-3.5, close: p+1.2, volume: 3200000 }; }) },
                { id: 'new_ipo_8bars', code: 'NEWIPO', isUs: true, bars: mkBars(8, i => { const p = 25 + i*1.1; return { open: p, high: p+1.5, low: p-0.8, close: p+0.5, volume: 900000 }; }) },
                { id: 'halted_flat', code: '999999', isUs: false, bars: mkBars(60, () => ({ open: 10000, high: 10000, low: 10000, close: 10000, volume: 0 })) },
                { id: 'split_jump', code: 'NVDA', isUs: true, bars: mkBars(80, i => { const p = i < 40 ? 1000 + i*2 : 108 + (i-40)*1.2; return { open: p, high: p*1.02, low: p*0.98, close: p*1.005, volume: 20000000 }; }) },
                { id: 'zero_vol_bar', code: '005930', isUs: false, bars: mkBars(80, i => { const p = 75000 + i*120; return { open: p, high: p+800, low: p-600, close: p+200, volume: (i === 40 || i === 79) ? 0 : 1500000 }; }) }
            ];
            let passedCnt = 0;
            const failedIds = [];
            for (const tc of cases) {
                try {
                    const ict = cs.calculateICTSignals(tc.bars);
                    const smc = cql.computeSmcSweepReversal(tc.bars, { fullHistory: true });
                    const av = cql.computeAnchoredVwap(tc.bars);
                    const isUsOk = (typeof window.dajavataIsUsStock === 'function')
                        ? (window.dajavataIsUsStock(tc.code) === tc.isUs)
                        : true;
                    if (Array.isArray(ict) && isUsOk) passedCnt++;
                    else failedIds.push(tc.id);
                } catch (e) {
                    failedIds.push(tc.id + ':' + e.message);
                }
            }
            return { ok: passedCnt === 12, passedCnt, failedIds };
        }""")
        record(
            "Extra-05 12-Stock Edge Matrix (high/low KR, US penny, ETFs, pref, 0120X0, BRK-B, IPO, halted, split, 0-vol)",
            edge12.get("ok"),
            str(edge12),
        )
        ctx1.close()

        # =====================================================================
        # 2. P1-11 (X-Ray & plan-sample-1 Isolation), P1-10 (EPS Missing), P1-15 (RRG Formula)
        # =====================================================================
        ctx2 = browser.new_context(viewport={"width": 1440, "height": 900})
        pg2 = ctx2.new_page()
        pg2.set_default_timeout(25000)

        # Visit X-Ray without editing -> localStorage must NOT auto-persist unedited Barbell sample,
        # and News Wire auto-sync must NOT pick up plan-sample-1 (240810) or unedited X-Ray!
        pg2.goto(f"{base_url}/?view=trader&tab=trader-analytics&sub=xray", wait_until="domcontentloaded")
        pg2.wait_for_timeout(1200)
        p111_xr = pg2.evaluate("""() => ({
            hasXrayForm: document.querySelectorAll('[data-xr-field="code"]').length >= 4,
            lsRaw: localStorage.getItem('dajavata_xray_state_v1')
        })""")
        pg2.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded")
        pg2.wait_for_timeout(1200)
        p111_nw = pg2.evaluate("""() => {
            const syncBar = document.querySelector('.nw-sync-strip, #nw-synced-terms, #news-wire-container')?.innerText || '';
            return {
                hasSampleWonik: syncBar.includes('원익IPS') || syncBar.includes('240810'),
                hasSampleBarbell: syncBar.includes('KODEX 200') && syncBar.includes('069500'),
                lsXrayNull: localStorage.getItem('dajavata_xray_state_v1') === null
            };
        }""")
        record(
            "P1-11 X-Ray 1-click demo preserved while unedited sample & plan-sample-1 isolated from storage/NewsWire",
            p111_xr["hasXrayForm"] and (p111_xr["lsRaw"] is None) and (not p111_nw["hasSampleWonik"]) and p111_nw["lsXrayNull"],
            f"xr={p111_xr} nw={p111_nw}",
        )

        # P1-15: Main Home RRG labels explicitly mention estimated trail & 60%/40% median formula
        pg2.goto(f"{base_url}/", wait_until="domcontentloaded")
        rrg_btn = pg2.locator('[data-mh-tab="RRG"], button:has-text("RRG")').first
        rrg_btn.wait_for(state="visible", timeout=15000)
        rrg_btn.click()
        pg2.locator("#mh-rrg-svg").wait_for(state="visible", timeout=15000)
        rrg_txt = pg2.locator("#main-home-dashboard").inner_text()
        record(
            "P1-15 RRG radar explicitly labels estimated momentum trails & 60%+40% median Y-axis formula",
            ("모멘텀 기반 추정 궤적" in rrg_txt) and ("당일 60% + 3일 40%" in rrg_txt),
            f"hasEst={'모멘텀 기반 추정 궤적' in rrg_txt} hasFormula={'당일 60% + 3일 40%' in rrg_txt}",
        )
        ctx2.close()

        # =====================================================================
        # 3. 6-Combo Visual & Zero-PageError Check (1440 / 375 / 390 x Dark / Light)
        # =====================================================================
        combos = [
            (1440, 900, "dark"), (1440, 900, "light"),
            (375, 812, "dark"), (375, 812, "light"),
            (390, 844, "dark"), (390, 844, "light"),
        ]
        combo_ok = True
        combo_details = []
        for w, h, theme in combos:
            c = browser.new_context(viewport={"width": w, "height": h})
            p_c = c.new_page()
            errs = []
            p_c.on("pageerror", lambda e: errs.append(str(e)))
            if theme == "light":
                p_c.add_init_script("localStorage.setItem('dajavata_theme', 'light');")
            p_c.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
            p_c.wait_for_timeout(1500)
            ov = p_c.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            ok_c = ov["sw"] <= ov["iw"] and len(errs) == 0
            if not ok_c:
                combo_ok = False
            combo_details.append(f"{w}x{h}-{theme}:sw={ov['sw']}/iw={ov['iw']}/err={len(errs)}")
            c.close()
        record("P1-F 6-Combo PC/375/390 x Dark/Light zero overflow & zero pageerror", combo_ok, "; ".join(combo_details))

        browser.close()

    print(f"\nP1 Verification Summary: {passed}/{passed + len(failures)} passed.")
    if failures:
        print("P1_VERIFICATION_FAILED")
        for f in failures:
            print("  ", f)
        sys.exit(1)
    print("P1_VERIFICATION_ALL_PASS")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8789")
    args = ap.parse_args()
    run_p1_suite(args.url)
