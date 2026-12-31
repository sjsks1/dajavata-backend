#!/usr/bin/env python3
"""
DAJAVATA P0 Comprehensive Verification Suite (tests/p0_verification.py)
Verifies P0-01..P0-12 + Extra 01, 02, 03, 07 + 6-Combo (1440/375/390 x Dark/Light)
using isolated Chromium contexts against a local or remote server.
"""
import argparse
import sys
from playwright.sync_api import sync_playwright


def run_p0_suite(base_url: str):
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

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # =====================================================================
        # 1. P0-A: IndexedDB 10-Step Safe Migration, 45 Stocks / 35 Drawings,
        #          Multi-Tab Isolation & v108 Vault v3 Compat / Corrupt Guard
        # =====================================================================
        ctx_idb = browser.new_context(viewport={"width": 1440, "height": 900})
        page_a = ctx_idb.new_page()
        page_a.set_default_timeout(25000)

        # Seed legacy v108 localStorage BEFORE app loads
        page_a.add_init_script("""
            if (!sessionStorage.getItem('__p0a_seeded')) {
                sessionStorage.setItem('__p0a_seeded', '1');
                localStorage.setItem('dajavata_user_drawings_v1', JSON.stringify({
                    order: ['005930', '000660'],
                    items: {
                        '005930': [{ type: 'horizontal', price: 75000, color: '#38bdf8' }],
                        '000660': [{ type: 'horizontal', price: 200000, color: '#f59e0b' }]
                    }
                }));
            }
        """)
        page_a.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        page_a.wait_for_timeout(1500)

        mig_res = page_a.evaluate("""async () => {
            await window.DajavataDrawingsVault.ready();
            const st = window.DajavataDrawingsVault.getStatus();
            const legacyRaw = localStorage.getItem('dajavata_user_drawings_v1');
            const d5930 = window.DajavataDrawingsVault.getForStock('005930');
            const d0660 = window.DajavataDrawingsVault.getForStock('000660');
            return {
                mode: st.mode,
                idbVerified: st.idbVerified,
                legacyPreserved: !!legacyRaw,
                c5930: d5930.length,
                p5930: d5930[0] && d5930[0].price,
                c0660: d0660.length
            };
        }""")
        record(
            "P0-A1 IndexedDB 10-step migration preserves localStorage & verifies records",
            mig_res["idbVerified"] and mig_res["legacyPreserved"] and mig_res["c5930"] == 1 and mig_res["p5930"] == 75000 and mig_res["c0660"] == 1,
            str(mig_res),
        )

        # Write 45 stocks & 35 drawings on 005930 -> reload -> verify ZERO 30/40 truncation
        page_a.evaluate("""async () => {
            const draw35 = Array.from({ length: 35 }, (_, i) => ({
                type: 'horizontal', price: 70000 + i * 500, label: 'L' + (i + 1)
            }));
            await window.DajavataDrawingsVault.saveForStock('005930', draw35);
            for (let s = 1; s <= 44; s++) {
                const code = 'TST' + String(s).padStart(3, '0');
                await window.DajavataDrawingsVault.saveForStock(code, [{ type: 'horizontal', price: 1000 + s }]);
            }
        }""")
        page_a.reload(wait_until="domcontentloaded")
        page_a.wait_for_timeout(1500)
        persist_res = page_a.evaluate("""async () => {
            await window.DajavataDrawingsVault.ready();
            const st = window.DajavataDrawingsVault.getStatus();
            const d5930 = window.DajavataDrawingsVault.getForStock('005930');
            const firstStock = window.DajavataDrawingsVault.getForStock('TST001');
            const lastStock = window.DajavataDrawingsVault.getForStock('TST044');
            return {
                stockCount: st.stockCount,
                d5930Len: d5930.length,
                firstPrice: firstStock[0] && firstStock[0].price,
                lastPrice: lastStock[0] && lastStock[0].price,
                exportedStocks: window.DajavataDrawingsVault.exportAllSync().order.length
            };
        }""")
        record(
            "P0-A2 45+ stocks & 35 drawings per stock survive reload without 30/40 truncation",
            persist_res["stockCount"] >= 45 and persist_res["d5930Len"] == 35 and persist_res["firstPrice"] == 1001 and persist_res["lastPrice"] == 1044 and persist_res["exportedStocks"] >= 45,
            str(persist_res),
        )

        # Extra 03: Multi-tab concurrent saves to DIFFERENT stocks must NEVER overwrite each other
        page_b = ctx_idb.new_page()
        page_b.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        page_b.wait_for_timeout(1200)
        page_a.evaluate("() => window.DajavataDrawingsVault.saveForStock('TAB_A_ONLY', [{ type: 'horizontal', price: 12345 }])")
        page_b.evaluate("() => window.DajavataDrawingsVault.saveForStock('TAB_B_ONLY', [{ type: 'horizontal', price: 67890 }])")
        page_a.wait_for_timeout(800)
        mt_res = page_a.evaluate("""async () => {
            await window.DajavataDrawingsVault.ready();
            const a = window.DajavataDrawingsVault.getForStock('TAB_A_ONLY');
            const b = window.DajavataDrawingsVault.getForStock('TAB_B_ONLY');
            return { aPx: a[0] && a[0].price, bPx: b[0] && b[0].price };
        }""")
        record(
            "P0-A3 Multi-tab concurrent edits to different stocks do not overwrite each other",
            mt_res["aPx"] == 12345 and mt_res["bPx"] == 67890,
            str(mt_res),
        )
        page_b.close()

        # Extra 07: v108 backup restore + malformed backup rejection preserves existing data
        compat_res = page_a.evaluate("""async () => {
            const bad = await window.DajavataDrawingsVault.importAll('{broken json');
            const stillHas35 = window.DajavataDrawingsVault.getForStock('005930').length;
            const v108Payload = {
                order: ['005930', 'NVDA'],
                items: {
                    '005930': [{ type: 'horizontal', price: 88888 }],
                    'NVDA': [{ type: 'horizontal', price: 145.5 }, { type: 'horizontal', price: 150.0 }]
                }
            };
            const okImp = await window.DajavataDrawingsVault.importAll(v108Payload, { merge: false });
            const nvda = window.DajavataDrawingsVault.getForStock('NVDA');
            const s5930 = window.DajavataDrawingsVault.getForStock('005930');
            return { badOk: bad.ok, stillHas35, impOk: okImp.ok, nvdaLen: nvda.length, s5930Px: s5930[0] && s5930[0].price };
        }""")
        record(
            "P0-A4 Corrupted backup rejected (original preserved) & v108 Vault format restores cleanly",
            (not compat_res["badOk"]) and compat_res["stillHas35"] == 35 and compat_res["impOk"] and compat_res["nvdaLen"] == 2 and compat_res["s5930Px"] == 88888,
            str(compat_res),
        )

        # =====================================================================
        # 2. P0-C: Risk Calculator Independent Financial Math Unit Tests
        # =====================================================================
        calc_res = page_a.evaluate("""() => {
            const R = window.TraderRoom._RiskEngine;
            const krFeeOn = R.calculate({ assetType: 'krx', capital: 10000000, riskMode: 'percent', riskValue: 1, entryPrice: 72000, stopLoss: 69100, targetPrice: 77800, includeFees: true });
            const krEtfOn = R.calculate({ assetType: 'krx', krxIsEtf: true, capital: 10000000, riskMode: 'percent', riskValue: 1, entryPrice: 72000, stopLoss: 69100, targetPrice: 77800, includeFees: true });
            const krFeeOff = R.calculate({ assetType: 'krx', capital: 10000000, riskMode: 'percent', riskValue: 1, entryPrice: 72000, stopLoss: 69100, targetPrice: 77800, includeFees: false });
            const krZero = R.calculate({ assetType: 'krx', capital: 250000, riskMode: 'percent', riskValue: 1, entryPrice: 72000, stopLoss: 69100, targetPrice: 77800, includeFees: true });
            const usInt = R.calculate({ assetType: 'us', capital: 10000, riskMode: 'percent', riskValue: 1, entryPrice: 140, stopLoss: 135, targetPrice: 155, includeFees: true, allowFractional: false });
            const usFrac = R.calculate({ assetType: 'us', capital: 10000, riskMode: 'percent', riskValue: 1, entryPrice: 140, stopLoss: 135, targetPrice: 155, includeFees: true, allowFractional: true });
            const fut = R.calculate({ assetType: 'futures', futuresSymbol: 'MNQ', capital: 20000, riskMode: 'percent', riskValue: 1, entryPrice: 20000, stopLoss: 19950, targetPrice: 20150, includeFees: true });
            const crypto = R.calculate({ assetType: 'crypto', cryptoSymbol: 'BTCUSDT', capital: 10000, riskMode: 'percent', riskValue: 1, entryPrice: 90000, stopLoss: 88000, targetPrice: 95000, includeFees: true });
            const custom = R.calculate({ assetType: 'custom', capital: 10000000, riskMode: 'percent', riskValue: 1, entryPrice: 50000, stopLoss: 48000, targetPrice: 56000, customMultiplier: 2, customFeePct: 0.2, includeFees: true });
            return {
                krFeeOn: { qty: krFeeOn.qty, netLoss: Math.round(krFeeOn.netLoss), allowed: krFeeOn.allowedRisk },
                krEtfOn: { qty: krEtfOn.qty, netLoss: Math.round(krEtfOn.netLoss), allowed: krEtfOn.allowedRisk },
                krFeeOff: { qty: krFeeOff.qty, netLoss: Math.round(krFeeOff.netLoss), allowed: krFeeOff.allowedRisk },
                krZero: { qty: krZero.qty, warnLen: krZero.warnings.length },
                usInt: { qty: usInt.qty, netLoss: Number(usInt.netLoss.toFixed(2)), allowed: usInt.allowedRisk },
                usFrac: { qty: usFrac.qty, netLoss: Number(usFrac.netLoss.toFixed(2)), allowed: usFrac.allowedRisk },
                fut: { qty: fut.qty, netLoss: Number(fut.netLoss.toFixed(2)), allowed: fut.allowedRisk },
                crypto: { qty: crypto.qty, netLoss: Number(crypto.netLoss.toFixed(2)), allowed: crypto.allowedRisk },
                custom: { qty: custom.qty, netLoss: Math.round(custom.netLoss), allowed: custom.allowedRisk }
            };
        }""")
        # [v233 A10] 2026 KRX stock tax 0.20% + 0.015%x2 -> 32 * (2900 + 141100*0.00015 + 69100*0.002) = 97,900; ETF 0.00% tax strictly lower
        all_under_1r = (
            calc_res["krFeeOn"]["qty"] == 32
            and calc_res["krFeeOn"]["netLoss"] == 97900
            and calc_res["krFeeOn"]["netLoss"] <= calc_res["krFeeOn"]["allowed"]
            and calc_res["krEtfOn"]["netLoss"] <= calc_res["krEtfOn"]["allowed"]
            and calc_res["krEtfOn"]["qty"] >= calc_res["krFeeOn"]["qty"]
            and calc_res["krFeeOff"]["qty"] == 34
            and calc_res["krFeeOff"]["netLoss"] <= calc_res["krFeeOff"]["allowed"]
            and calc_res["krZero"]["qty"] == 0
            and calc_res["krZero"]["warnLen"] >= 1
            and calc_res["usInt"]["netLoss"] <= calc_res["usInt"]["allowed"]
            and calc_res["usFrac"]["netLoss"] <= calc_res["usFrac"]["allowed"]
            and calc_res["fut"]["netLoss"] <= calc_res["fut"]["allowed"]
            and calc_res["crypto"]["netLoss"] <= calc_res["crypto"]["allowed"]
            and calc_res["custom"]["netLoss"] <= calc_res["custom"]["allowed"]
        )
        record("P0-C Risk Calculator 1R ceiling holds across KR/US/Futures/Crypto/Custom + 0-qty guard", all_under_1r, str(calc_res))
        ctx_idb.close()

        # =====================================================================
        # 3. P0-B, P0-D, P0-E (Scanner + QuantLab + Prefix-Invariance + Search)
        # =====================================================================
        ctx_sc = browser.new_context(viewport={"width": 1440, "height": 900})
        page_sc = ctx_sc.new_page()
        page_sc.set_default_timeout(25000)
        page_sc.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        page_sc.wait_for_selector("#cs-stock-list", state="visible", timeout=25000)
        page_sc.wait_for_timeout(3500)

        p0b_res = page_sc.evaluate("""() => {
            const CS = window.ChartScanner._p0TestHooks;
            const QL = window.ChartQuantLab._p0TestHooks;

            // 1) Deterministic 747-bar synthetic OHLCV with multi-sweeps & multiple FVGs
            let seed = 4219;
            const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
            const candles747 = [];
            let px = 100000;
            const startDay = Date.UTC(2024, 0, 2);
            for (let i = 0; i < 747; i++) {
                const dt = new Date(startDay + i * 86400000);
                const iso = dt.toISOString().slice(0, 10);
                const wave = Math.sin(i / 14) * 0.018 + (rand() - 0.5) * 0.032;
                const open = px;
                const close = Math.max(10000, Math.round(open * (1 + wave)));
                const wickUp = Math.round(open * (0.004 + rand() * 0.018));
                const wickDn = Math.round(open * (0.004 + rand() * 0.018));
                const high = Math.max(open, close) + wickUp;
                const low = Math.max(5000, Math.min(open, close) - wickDn);
                const volume = Math.round(1000000 * (0.5 + rand() * 2.5));
                candles747.push({ time: iso, open, high, low, close, volume });
                px = close;
            }

            // P0-01: zero creation-bar triggers (barIdx > createdIdx strictly)
            const sig747 = CS.calculateICTSignals(candles747);
            const sameBarViolations = sig747.filter(s => s.barIdx <= s.createdIdx).length;

            // Extra 01: Multi-active FVG queue explicit unit test
            // Build bars: SSL sweep #1 -> Bullish FVG #1 [100..112] at idx=15 -> SSL sweep #2 -> Bullish FVG #2 [130..142] at idx=30 -> retest FVG #2 then FVG #1!
            const qBars = [];
            const pushBar = (d, o, h, l, c) => qBars.push({ time: `2025-01-${String(d).padStart(2,'0')}`, open: o, high: h, low: l, close: c, volume: 1000 });
            for (let d = 1; d <= 12; d++) pushBar(d, 100, 105, d === 6 ? 90 : 95, 100); // idx 0..11: swing low at idx=5 (90), confirmed at idx=7
            pushBar(13, 98, 100, 88, 96);    // idx 12: SSL sweep #1 (<90)
            pushBar(14, 96, 100, 95, 99);    // idx 13: h1 = 100
            pushBar(15, 99, 118, 99, 117);   // idx 14: impulse
            pushBar(16, 118, 126, 112, 124); // idx 15: l3=112 > idx13 h1=100 -> Bullish FVG #1 [100..112] created at idx=15!
            // Stay above 112 for 11 bars so idx=21 (low=120) is a valid 5-left-bar swing low (16..23 all >= 120)
            for (let d = 17; d <= 27; d++) pushBar(d, 126, 130, d === 22 ? 120 : 124, 127); // idx 16..26: swing low at idx=21 (120), confirmed at idx=23
            pushBar(28, 125, 128, 119, 126); // idx 27: SSL sweep #2 (<120) — MUST NOT wipe FVG #1!
            pushBar(29, 126, 130, 125, 129); // idx 28: h1 = 130
            pushBar(30, 129, 146, 128, 145); // idx 29: impulse
            pushBar(31, 146, 152, 142, 150); // idx 30: l3=142 > idx28 h1=130 -> Bullish FVG #2 [130..142] created at idx=30!
            qBars.push({ time: '2025-02-01', open: 148, high: 149, low: 135, close: 139, volume: 1000 }); // idx 31: retests FVG #2 [130..142] -> Buy #1!
            qBars.push({ time: '2025-02-02', open: 120, high: 122, low: 106, close: 110, volume: 1000 }); // idx 32: retests FVG #1 [100..112] -> Buy #2 (proves FVG #1 survived FVG #2!)
            const qSigs = CS.calculateICTSignals(qBars);
            const fvg2Triggered = qSigs.some(s => s.type === 'Buy' && s.barIdx === 31 && s.createdIdx === 30);
            const fvg1TriggeredAfterCreation = qSigs.some(s => s.type === 'Buy' && s.barIdx === 32 && s.createdIdx === 15) && fvg2Triggered;

            // P0-02: Bearish BPR strict separation
            const bprOk = !CS.isBullishZone({ type: 'Bearish BPR' })
                && CS.isBearishZone({ type: 'Bearish BPR' })
                && CS.isBullishZone({ type: 'Bullish BPR' })
                && !CS.isBearishZone({ type: 'Bullish BPR' });

            // P0-04: SMC Auto & KLC Auto OOS strict invariance (mutate OOS 30% massively -> selectedKey must NOT change!)
            const splitIdx = Math.floor(candles747.length * 0.7);
            const mutated747 = candles747.map((c, idx) => idx < splitIdx ? { ...c } : {
                ...c,
                open: Math.round(c.open * (idx % 2 === 0 ? 1.45 : 0.65)),
                high: Math.round(c.high * 1.55),
                low: Math.round(c.low * 0.55),
                close: Math.round(c.close * (idx % 2 === 0 ? 1.40 : 0.60)),
            });
            const qlSt = QL.getState();
            const prevSmcM = qlSt.smcSweepMode;
            const prevKlcP = qlSt.klcProfile;
            qlSt.smcSweepMode = 'auto';
            qlSt.klcProfile = 'auto';
            const smcBase = QL.computeSmcSweepReversal(candles747, { fullHistory: true, autoTrainEndIdx: splitIdx });
            const smcMut = QL.computeSmcSweepReversal(mutated747, { fullHistory: true, autoTrainEndIdx: splitIdx });
            const klcBase = QL.computeKeyLevelConfluence(candles747, { isDaily: true, isIntraday: false }, false, { autoTrainEndIdx: splitIdx });
            const klcMut = QL.computeKeyLevelConfluence(mutated747, { isDaily: true, isIntraday: false }, false, { autoTrainEndIdx: splitIdx });
            qlSt.smcSweepMode = prevSmcM;
            qlSt.klcProfile = prevKlcP;
            const oosInvariant = (smcBase && smcMut && smcBase.selectedKey === smcMut.selectedKey && smcBase.autoSelectionScope === 'IS_CLOSED_ONLY')
                && (klcBase && klcMut && klcBase.selectedKey === klcMut.selectedKey);

            // Extra 02: Prefix-Invariance Test (500 vs 600 vs 747 bars on past confirmed horizon <= 475)
            const c500 = candles747.slice(0, 500);
            const c600 = candles747.slice(0, 600);
            const cutTime = candles747[475].time;
            const normSigTimes = (arr) => (arr || []).filter(s => String(s.time) <= cutTime).map(s => `${s.time}:${s.type || s.dir || s.kind || ''}`);
            const ict500 = normSigTimes(CS.calculateICTSignals(c500));
            const ict600 = normSigTimes(CS.calculateICTSignals(c600));
            const ict747 = normSigTimes(sig747);
            const ictPrefixOk = JSON.stringify(ict500) === JSON.stringify(ict600) && JSON.stringify(ict600) === JSON.stringify(ict747);

            const rsi500 = CS.computeHTSRSI(c500, 14).rsiList.slice(0, 475);
            const rsi747 = CS.computeHTSRSI(candles747, 14).rsiList.slice(0, 475);
            const rsiPrefixOk = JSON.stringify(rsi500) === JSON.stringify(rsi747);

            const st500 = QL.computeTop5Pack(c500, 'default', 'default').st.dir.slice(0, 475);
            const st747 = QL.computeTop5Pack(candles747, 'default', 'default').st.dir.slice(0, 475);
            const stPrefixOk = JSON.stringify(st500) === JSON.stringify(st747);

            const smcS500 = normSigTimes(QL.computeSmcSweepReversal(c500, { fullHistory: true }).selected.allSignals);
            const smcS747 = normSigTimes(QL.computeSmcSweepReversal(candles747, { fullHistory: true }).selected.allSignals);
            // Note: with fixed non-auto mode, signals are strictly causal
            qlSt.smcSweepMode = 'balanced';
            const smcFix500 = normSigTimes(QL.computeSmcSweepReversal(c500, { fullHistory: true }).selected.allSignals);
            const smcFix600 = normSigTimes(QL.computeSmcSweepReversal(c600, { fullHistory: true }).selected.allSignals);
            const smcFix747 = normSigTimes(QL.computeSmcSweepReversal(candles747, { fullHistory: true }).selected.allSignals);
            qlSt.smcSweepMode = prevSmcM;
            const smcPrefixOk = JSON.stringify(smcFix500) === JSON.stringify(smcFix600) && JSON.stringify(smcFix600) === JSON.stringify(smcFix747);

            // P0-07: Holiday/DST-aware period candle finality (Tuesday 16:30 KST must NOT be confirmed for 1W/1M/1Y!)
            const tueAfterClose = new Date('2026-12-22T07:30:00Z'); // 16:30 KST Tuesday
            const friHolidayOpen = new Date('2026-12-25T02:00:00Z'); // 11:00 KST Friday (Christmas holiday, last bar Thu Dec 24)
            const friAfterClose = new Date('2026-12-25T07:30:00Z'); // 16:30 KST Friday
            const barTue = [{ time: '2026-12-22', open: 100, high: 105, low: 99, close: 103 }];
            const barThu = [{ time: '2026-12-24', open: 100, high: 105, low: 99, close: 103 }];
            const finTue1W = CS.evaluateLastCandleFinality(barTue, '1W', false, false, tueAfterClose);
            const finTue1M = CS.evaluateLastCandleFinality(barTue, '1M', false, false, tueAfterClose);
            const finTue1Y = CS.evaluateLastCandleFinality(barTue, '1Y', false, false, tueAfterClose);
            const finTue1D = CS.evaluateLastCandleFinality(barTue, '1D', false, false, tueAfterClose);
            const finFriHol = CS.evaluateLastCandleFinality(barThu, '1W', false, false, friHolidayOpen);
            const finFriEnd = CS.evaluateLastCandleFinality(barThu, '1W', false, false, friAfterClose);

            return {
                sig747Len: sig747.length,
                sameBarViolations,
                fvg1TriggeredAfterCreation,
                bprOk,
                oosInvariant,
                smcAutoKey: smcBase && smcBase.selectedKey,
                klcAutoKey: klcBase && klcBase.selectedKey,
                ictPrefixOk,
                rsiPrefixOk,
                stPrefixOk,
                smcPrefixOk,
                finTue1W: finTue1W.status,
                finTue1M: finTue1M.status,
                finTue1Y: finTue1Y.status,
                finTue1D: finTue1D.status,
                finFriHol: finFriHol.status,
                finFriEnd: finFriEnd.status
            };
        }""")
        record("P0-01 + Extra 01 ICT FVG zero creation-bar triggers & multi-active queue", p0b_res["sameBarViolations"] == 0 and p0b_res["fvg1TriggeredAfterCreation"], str({k: p0b_res[k] for k in ["sig747Len", "sameBarViolations", "fvg1TriggeredAfterCreation"]}))
        record("P0-02 Bearish BPR strict directional separation", p0b_res["bprOk"])
        record("P0-04 SMC Auto & KLC Auto strict IS-closed OOS invariance", p0b_res["oosInvariant"], f"smc={p0b_res['smcAutoKey']} klc={p0b_res['klcAutoKey']}")
        record("Extra 02 Prefix-Invariance (500 vs 600 vs 747 bars: ICT/RSI/SuperTrend/SMC)", p0b_res["ictPrefixOk"] and p0b_res["rsiPrefixOk"] and p0b_res["stPrefixOk"] and p0b_res["smcPrefixOk"], str({k: p0b_res[k] for k in ["ictPrefixOk", "rsiPrefixOk", "stPrefixOk", "smcPrefixOk"]}))
        record(
            "P0-07 Period finality (Tue 16:30 KST -> 1W/1M/1Y forming, 1D confirmed; Fri holiday -> pending_verify)",
            p0b_res["finTue1W"] == "forming" and p0b_res["finTue1M"] == "forming" and p0b_res["finTue1Y"] == "forming" and p0b_res["finTue1D"] == "confirmed" and p0b_res["finFriHol"] == "pending_verify" and p0b_res["finFriEnd"] == "confirmed",
            str({k: p0b_res[k] for k in ["finTue1W", "finTue1M", "finTue1Y", "finTue1D", "finFriHol", "finFriEnd"]}),
        )

        # P0-03 UI Check: Short Backtester defaults to RSI > 60 & optional RSI>40 toggle works
        short_btn = page_sc.locator('[data-bt-dir="short"]').first
        if short_btn.count() > 0:
            short_btn.click()
            page_sc.wait_for_timeout(450)
            bt_txt_60 = page_sc.locator("#cs-backtest-panel").inner_text()
            rsi40_chk = page_sc.locator("#cs-chk-bt-rsi40")
            has_60 = "(>60)" in bt_txt_60
            has_40_chk = rsi40_chk.count() > 0
            if has_40_chk:
                rsi40_chk.click()
                page_sc.wait_for_timeout(350)
                bt_txt_40 = page_sc.locator("#cs-backtest-panel").inner_text()
                has_40_mode = "(>40)" in bt_txt_40
            else:
                has_40_mode = False
            record("P0-03 Short Backtester defaults to RSI>60 & optional RSI>40 compare toggle works", has_60 and has_40_chk and has_40_mode, f"has60={has_60} has40Mode={has_40_mode}")
        else:
            record("P0-03 Short Backtester button found", False, "missing [data-bt-dir='short']")

        # P0-06 UI Check: Switching 1D -> 1W -> 1D separates weekly bar basis from dailyChangeRate
        w_btn = page_sc.locator('.cs-tf-btn[data-tf="1W"]').first
        d_btn = page_sc.locator('.cs-tf-btn[data-tf="1D"]').first
        if w_btn.count() > 0 and d_btn.count() > 0:
            w_btn.click()
            page_sc.wait_for_function(
                "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('[주봉]')",
                timeout=20000,
            )
            page_sc.wait_for_timeout(400)
            p06_w = page_sc.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const chgTxt = (document.querySelector('#cs-stock-header .cs-sh-change')?.innerText || '').trim();
                return { day1: st.currentStock && st.currentStock.dailyChangeRate, tf1W: st.currentStock && st.currentStock.tfChangeRates && st.currentStock.tfChangeRates['1W'], chgTxt };
            }""")
            d_btn.click()
            page_sc.wait_for_function(
                "() => (document.getElementById('cs-stock-header')?.innerText || '').includes('[일봉]')",
                timeout=20000,
            )
            page_sc.wait_for_timeout(400)
            p06_d = page_sc.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const chgTxt = (document.querySelector('#cs-stock-header .cs-sh-change')?.innerText || '').trim();
                return { day1: st.currentStock && st.currentStock.dailyChangeRate, chgTxt };
            }""")
            record(
                "P0-06 Switching 1D->1W->1D keeps dailyChangeRate isolated & labels weekly header basis",
                ("주봉" in p06_w["chgTxt"]) and ("주봉" not in p06_d["chgTxt"]) and (p06_w["day1"] == p06_d["day1"]) and (p06_w["tf1W"] != p06_w["day1"]),
                f"1W={p06_w} 1D={p06_d}",
            )
        else:
            record("P0-06 1W/1D timeframe buttons found", False, "missing 1W/1D btn")

        # P0-08: Search exact ticker 'T' while sorted by marcap -> #1 MUST be 'T'
        marcap_btn = page_sc.locator('.cs-sort-pill[data-sort="marcap"]').first
        if marcap_btn.count() > 0:
            marcap_btn.click()
            page_sc.wait_for_timeout(300)
        page_sc.fill("#cs-search-input", "T")
        page_sc.wait_for_timeout(500)
        top_code = page_sc.evaluate("() => { const el = document.querySelector('#cs-stock-list .cs-stock-item'); return el ? el.getAttribute('data-code') : ''; }")
        record("P0-08 Search 'T' under marcap sort places exact ticker 'T' at #1", top_code == "T", f"top_code={top_code}")
        page_sc.fill("#cs-search-input", "")
        page_sc.wait_for_timeout(300)
        ctx_sc.close()

        # =====================================================================
        # 4. P0-09 (Europe Futures Spot Proxy) & P0-11 (Calendar Full Pagination + Full Deterministic .ics)
        # =====================================================================
        ctx_hq = browser.new_context(viewport={"width": 1440, "height": 900})
        page_hq = ctx_hq.new_page()
        page_hq.set_default_timeout(25000)

        page_hq.goto(f"{base_url}/", wait_until="domcontentloaded")
        page_hq.wait_for_selector("#main-home-dashboard", state="visible", timeout=20000)
        page_hq.wait_for_timeout(1500)
        eu_tab = page_hq.locator('button:has-text("유럽 주요 증시"), [data-idx-group="EUROPE"]').first
        if eu_tab.count() > 0:
            eu_tab.click()
            page_hq.wait_for_timeout(600)
            eu_txt = page_hq.locator("#main-home-dashboard").inner_text()
            proxy_cnt = page_hq.locator('[data-spot-proxy="1"]').count()
            record("P0-09 Europe futures (STOXX50F/DAXF) show honest spot-reference badge when futures absent", proxy_cnt >= 2 and "현물 지수 참조(선물 미수신)" in eu_txt, f"proxy_cards={proxy_cnt}")
        else:
            record("P0-09 Europe index tab found", False, "missing EU tab")

        # P0-11: Quant Hub Calendar US 2026-12 All -> pagination + full deterministic .ics
        page_hq.goto(f"{base_url}/?view=quant&tab=quant-calendar&market=US", wait_until="domcontentloaded")
        page_hq.wait_for_selector("#qh-cal-export-ics", state="visible", timeout=20000)
        page_hq.wait_for_timeout(1500)
        all_btn = page_hq.locator('.qh-cal-mode-btn[data-cal-mode="all"]').first
        if all_btn.count() > 0:
            all_btn.click()
            page_hq.wait_for_timeout(600)
        show_all_month = page_hq.locator("#qh-cal-show-all-month")
        if show_all_month.count() > 0:
            show_all_month.click()
            page_hq.wait_for_timeout(600)

        # Intercept Blob creation to read exact .ics text twice without downloading to disk
        ics_res = page_hq.evaluate("""() => {
            const origCreate = URL.createObjectURL;
            const origClick = HTMLAnchorElement.prototype.click;
            const captured = [];
            URL.createObjectURL = function (blob) {
                captured.push(blob);
                return 'blob:mock';
            };
            HTMLAnchorElement.prototype.click = function () {};
            try {
                const btn = document.getElementById('qh-cal-export-ics');
                btn.click();
                btn.click();
            } finally {
                URL.createObjectURL = origCreate;
                HTMLAnchorElement.prototype.click = origClick;
            }
            const hasLoadMore = !!document.getElementById('qh-cal-load-more') || !!document.getElementById('qh-cal-show-all-rows');
            const rowsBefore = document.querySelectorAll('#qh-cal-detail-scroll tbody tr').length;
            const expandBtn = document.getElementById('qh-cal-show-all-rows');
            if (expandBtn) expandBtn.click();
            const rowsAfter = document.querySelectorAll('#qh-cal-detail-scroll tbody tr').length;
            return Promise.all(captured.map(b => b.text())).then(texts => {
                const countEvents = (t) => (t.match(/BEGIN:VEVENT/g) || []).length;
                const extractUids = (t) => (t.match(/^UID:.*$/gm) || []);
                const u1 = extractUids(texts[0] || '');
                const u2 = extractUids(texts[1] || '');
                return {
                    hasLoadMore,
                    rowsBefore,
                    rowsAfter,
                    icsCount1: countEvents(texts[0] || ''),
                    icsCount2: countEvents(texts[1] || ''),
                    uidsIdentical: u1.length > 0 && JSON.stringify(u1) === JSON.stringify(u2),
                    uniqueUids: new Set(u1).size === u1.length
                };
            });
        }""")
        record(
            "P0-11 Calendar pagination (>200 rows) + full unclipped .ics + deterministic stable UIDs",
            ics_res["icsCount1"] > 200 and ics_res["icsCount1"] == ics_res["rowsAfter"] and ics_res["uidsIdentical"] and ics_res["uniqueUids"],
            str(ics_res),
        )
        ctx_hq.close()

        # =====================================================================
        # 5. 6-Combo Visual & Layout Guard (1440 / 375 / 390 x Dark / Light)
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
            pg = c.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            if theme == "light":
                pg.add_init_script("localStorage.setItem('dajavata_theme', 'light');")
            pg.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
            pg.wait_for_timeout(1600)
            ov = pg.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            ok_c = ov["sw"] <= ov["iw"] and len(errs) == 0
            if not ok_c:
                combo_ok = False
            combo_details.append(f"{w}x{h}-{theme}:sw={ov['sw']}/iw={ov['iw']}/err={len(errs)}")
            c.close()
        record("P0-F 6-Combo PC/375/390 x Dark/Light zero overflow & zero pageerror", combo_ok, "; ".join(combo_details))

        browser.close()

    print(f"\nP0 Verification Summary: {passed}/{passed + len(failures)} passed.")
    if failures:
        print("P0_VERIFICATION_FAILED")
        for f in failures:
            print("  ", f)
        sys.exit(1)
    print("P0_VERIFICATION_ALL_PASS")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="")
    args = ap.parse_args()
    if args.url:
        run_p0_suite(args.url)
    else:
        import http.server, socketserver, threading
        from pathlib import Path
        dist_dir = str(Path(__file__).resolve().parent.parent / "dajavata" / "dist")
        class _QH(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *a, **kw):
                super().__init__(*a, directory=dist_dir, **kw)
            def log_message(self, *a):
                pass
        srv = socketserver.TCPServer(("127.0.0.1", 0), _QH)
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            run_p0_suite(f"http://127.0.0.1:{port}")
        finally:
            srv.shutdown()
