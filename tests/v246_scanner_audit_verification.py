"""
DAJAVATA v246 Full Scanner Audit Remediation Verification (All 23 Defects: P1-01..P1-14, P2-01..P2-09)
Supports both local isolated verification and --live https://dajavata.com verification.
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


def make_mock_price_infos(const_price=None, vol=1500000, count=420):
    pis = []
    dt = datetime.date(2025, 1, 2)
    for i in range(count):
        while dt.weekday() >= 5:
            dt += datetime.timedelta(days=1)
        if const_price is not None:
            px = const_price
        elif i < 160:
            px = 700000 + (i / 160.0) * 100000
        elif i < 230:
            px = 800000 + ((i - 160) / 70.0) * 2187000
        elif i < 310:
            px = 2987000 - ((i - 230) / 80.0) * 1487000
        else:
            px = 1500000 - ((i - 310) / 110.0) * 371000
        pis.append({
            "localDate": dt.strftime("%Y%m%d"),
            "openPrice": round(px * 0.995) if const_price is None else round(px),
            "highPrice": round(px * 1.02) if const_price is None else round(px),
            "lowPrice": round(px * 0.98) if const_price is None else round(px),
            "closePrice": round(px),
            "accumulatedTradingVolume": vol,
        })
        dt += datetime.timedelta(days=1)
    return pis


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

    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{base}/sw.js", headers=hdrs), timeout=20) as r:
                sw_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/", headers=hdrs), timeout=20) as r:
                html_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_scanner.js?v=174", headers=hdrs), timeout=20) as r:
                cs_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/chart_workspace_pro.js?v=207", headers=hdrs), timeout=20) as r:
                cwp_body = r.read().decode("utf-8", errors="ignore")
            with urllib.request.urlopen(urllib.request.Request(f"{base}/app.js?v=153", headers=hdrs), timeout=20) as r:
                app_body = r.read().decode("utf-8", errors="ignore")
            check(
                "LIVE /sw.js v254 + HTML v246 + versioned scanner/workspace/app bodies active",
                ("dajavata-static-v254" in sw_body)
                and ("chart_scanner.js?v=174" in html_body)
                and ("chart_workspace_pro.js?v=207" in html_body)
                and ("app.js?v=153" in html_body)
                and ("recomputeReplayPaperAt" in cs_body)
                and ("getMemoizedFibExtLevels" in cs_body)
                and ("matchesListFiltersForStock" in cwp_body)
                and ("dajavata:all-stocks-ready" in app_body),
            )
        except Exception as e:
            check("LIVE asset verification", False, str(e))

    httpd = None
    if is_live:
        base_url = args.live.rstrip("/")
    else:
        httpd, base_url = start_local_server()

    page_errors: list[str] = []
    csp_violations: list[str] = []
    mock_main = make_mock_price_infos()
    mock_samsung = make_mock_price_infos(const_price=50100)
    mock_naver_short = make_mock_price_infos(const_price=200000, count=2)

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.add_init_script("""
                window.__v246Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v246Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
            """)

            if not is_live:
                def route_handler(route):
                    url = route.request.url
                    if "/api/chart/005930" in url and "/smc" not in url:
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": mock_samsung, "provider": "Mock005930"}))
                        return
                    if "/api/chart/035420" in url and "/smc" not in url:
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": mock_naver_short, "provider": "Mock035420"}))
                        return
                    if "/api/chart/" in url and "/smc" not in url:
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": mock_main, "provider": "Mock000660"}))
                        return
                    if "localhost:8001" in url or "dajavata-backend.onrender.com" in url:
                        route.abort()
                        return
                    route.continue_()
                page.route("**/*", route_handler)

            page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartWorkspacePro && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 250)",
                timeout=30000,
            )
            page.wait_for_timeout(700)

            # ------------------------------------------------------------------
            # 1. P1-01 & P1-02: Causal Bar Replay AI Prompt (deep & brief) + Risk Calculator Transfer
            # ------------------------------------------------------------------
            p101_102 = page.evaluate("""() => new Promise((resolve) => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const hooks = window.ChartScanner._p0TestHooks;
                const fullLen = st.currentCandles.length;
                const targetBarIdx = Math.min(215, fullLen - 40);
                const livePrice = Number(st.currentStock.price || st.currentCandles[fullLen - 1].close);
                const targetClose = Number(st.currentCandles[targetBarIdx].close);
                const rpBtn = document.getElementById('cs-btn-bar-replay');
                if (rpBtn) rpBtn.click();
                setTimeout(() => {
                    const slider = document.getElementById('cs-rp-slider');
                    if (slider) {
                        slider.value = String(targetBarIdx);
                        slider.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    setTimeout(() => {
                        const deepA = hooks.buildAiAnalysisPrompt('deep');
                        const briefA = hooks.buildAiAnalysisPrompt('brief');
                        // Mutate future bars > targetBarIdx -> prompts MUST remain byte-identical!
                        const savedFuture = st.replayFullCandles.slice(targetBarIdx + 1).map(b => ({ ...b }));
                        for (let i = targetBarIdx + 1; i < st.replayFullCandles.length; i++) {
                            st.replayFullCandles[i].close = 9999999;
                        }
                        const deepB = hooks.buildAiAnalysisPrompt('deep');
                        const briefB = hooks.buildAiAnalysisPrompt('brief');
                        // Restore future bars
                        for (let i = 0; i < savedFuture.length; i++) {
                            st.replayFullCandles[targetBarIdx + 1 + i] = savedFuture[i];
                        }

                        // P1-02: Intercept TraderRoom.navigate & click #btn-calc-transfer
                        const origTr = window.TraderRoom;
                        let captured = null;
                        window.TraderRoom = { navigate: (tab, payload) => { captured = { tab, payload }; } };
                        const origUrlUpd = window._dajavataUpdateUrlState;
                        window._dajavataUpdateUrlState = () => {};
                        const calcBtn = document.getElementById('btn-calc-transfer');
                        if (calcBtn) calcBtn.click();
                        window.TraderRoom = origTr;
                        window._dajavataUpdateUrlState = origUrlUpd;

                        const fmtTarget = Math.round(targetClose).toLocaleString();
                        const fmtLive = Math.round(livePrice).toLocaleString();
                        resolve({
                            targetClose,
                            livePrice,
                            deepHasTarget: deepA.includes(fmtTarget),
                            briefHasTarget: briefA.includes(fmtTarget),
                            deepHasLive: targetClose !== livePrice ? deepA.includes(fmtLive) : false,
                            briefHasLive: targetClose !== livePrice ? briefA.includes(fmtLive) : false,
                            deepFutureInvariant: deepA === deepB,
                            briefFutureInvariant: briefA === briefB,
                            calcPayload: captured ? captured.payload : null,
                        });
                    }, 180);
                }, 260);
            })""")
            p102_pay = p101_102["calcPayload"] or {}
            exp_sl = round(p101_102["targetClose"] * 0.96)
            exp_tp = round(p101_102["targetClose"] * 1.08)
            check(
                "P1-01: Bar Replay deep & brief AI prompts use cursor C_t & are byte-invariant to future bars",
                p101_102["deepHasTarget"] and p101_102["briefHasTarget"]
                and (not p101_102["deepHasLive"]) and (not p101_102["briefHasLive"])
                and p101_102["deepFutureInvariant"] and p101_102["briefFutureInvariant"],
                f"target={p101_102['targetClose']}, live={p101_102['livePrice']}",
            )
            check(
                "P1-02: Bar Replay Risk Calculator transfer sends exact cursor entry/SL/TP + isReplay metadata",
                p102_pay.get("entryPrice") == p101_102["targetClose"]
                and p102_pay.get("stopPrice") == exp_sl
                and p102_pay.get("targetPrice") == exp_tp
                and p102_pay.get("isReplay") is True,
                str(p102_pay),
            )

            # ------------------------------------------------------------------
            # 2. P1-04, P1-05, P1-06: Same-bar MFE/MAE = 0%, Rewind removes future trades, Exact un-clamped MDD
            # ------------------------------------------------------------------
            p104_106 = page.evaluate("""() => new Promise((resolve) => {
                const runStep = (fn) => {
                    try { fn(); } catch (err) { resolve({ __err: String(err && err.stack || err) }); }
                };
                runStep(() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const full = st.replayFullCandles;
                    const b215 = Math.min(215, full.length - 40);
                    const setBar = (idx) => {
                        const sl = document.getElementById('cs-rp-slider');
                        sl.value = String(idx);
                        sl.dispatchEvent(new Event('input', { bubbles: true }));
                    };
                    // P1-05: Same-bar close buy -> immediate close => MFE=0, MAE=0
                    setBar(b215);
                    document.getElementById('cs-rp-buy').click();
                    document.getElementById('cs-rp-close-pos').click();
                    const sameH = st.replayPaper.history[0];

                    // Reset replay cleanly for P1-04 rewind test
                    document.getElementById('cs-btn-bar-replay').click();
                    setTimeout(() => runStep(() => {
                        document.getElementById('cs-btn-bar-replay').click();
                        setTimeout(() => runStep(() => {
                            const slIn0 = document.getElementById('cs-rp-sl');
                            const tpIn0 = document.getElementById('cs-rp-tp');
                            if (slIn0) { slIn0.value = '0'; slIn0.dispatchEvent(new Event('change')); }
                            if (tpIn0) { tpIn0.value = '0'; tpIn0.dispatchEvent(new Event('change')); }
                            setBar(b215);
                            document.getElementById('cs-rp-buy').click();
                            setBar(b215 + 1);
                            const clBtn = document.getElementById('cs-rp-close-pos');
                            if (clBtn) clBtn.click();
                            const at216 = { trades: st.replayPaper.trades, histLen: st.replayPaper.history.length };
                            // Rewind 2 bars to b215 - 1 (before entry!)
                            document.getElementById('cs-rp-prev').click();
                            document.getElementById('cs-rp-prev').click();
                            const at214 = {
                                idx: st.replayIdx,
                                trades: st.replayPaper.trades,
                                realized: st.replayPaper.realizedPct,
                                histLen: st.replayPaper.history.length,
                                hasPos: !!st.replayPaper.pos,
                            };
                            // Step back forward to b215 -> open pos restored; b215+1 -> 1 closed trade restored!
                            document.getElementById('cs-rp-next').click();
                            const restored215 = { hasPos: !!st.replayPaper.pos, trades: st.replayPaper.trades };
                            document.getElementById('cs-rp-next').click();
                            const restored216 = { hasPos: !!st.replayPaper.pos, trades: st.replayPaper.trades };

                            // P1-06: Find peak bar & set end bar to -62.09% for exact un-clamped equity/MDD check
                            document.getElementById('cs-btn-bar-replay').click();
                            setTimeout(() => runStep(() => {
                                document.getElementById('cs-btn-bar-replay').click();
                                setTimeout(() => runStep(() => {
                                    const f2 = st.replayFullCandles;
                                    const peakIdx = f2.reduce((best, c, i) => (c.close > f2[best].close && i < f2.length - 5) ? i : best, 20);
                                    const origEndClose = f2[f2.length - 1].close;
                                    const forcedEndClose = Math.round(f2[peakIdx].close * (1 - 0.6209));
                                    f2[f2.length - 1].close = forcedEndClose;
                                    const slIn = document.getElementById('cs-rp-sl');
                                    const tpIn = document.getElementById('cs-rp-tp');
                                    if (slIn) { slIn.value = '0'; slIn.dispatchEvent(new Event('change')); }
                                    if (tpIn) { tpIn.value = '0'; tpIn.dispatchEvent(new Event('change')); }
                                    setBar(peakIdx);
                                    document.getElementById('cs-rp-buy').click();
                                    setBar(f2.length - 1);
                                    const p106 = { eq: st.replayPaper.eq, maxDd: st.replayPaper.maxDd, trades: st.replayPaper.trades };
                                    f2[f2.length - 1].close = origEndClose;
                                    const repClose = document.getElementById('cs-rprep-close');
                                    if (repClose) repClose.click();
                                    if (st.replayMode) document.getElementById('cs-btn-bar-replay').click();
                                    resolve({ sameH, at216, at214, restored215, restored216, p106 });
                                }), 200);
                            }), 200);
                        }), 200);
                    }), 200);
                });
            })""")
            if "__err" in p104_106:
                raise RuntimeError("p104_106 JS error: " + p104_106["__err"])
            check(
                "P1-05: Same-close entry & exit produces exact 0% MFE and 0% MAE",
                p104_106["sameH"]["mfePct"] == 0 and p104_106["sameH"]["maePct"] == 0,
                str(p104_106["sameH"]),
            )
            check(
                "P1-04: Rewinding before entry clears future trades & stepping forward restores deterministically",
                p104_106["at216"]["trades"] == 1
                and p104_106["at214"]["trades"] == 0
                and p104_106["at214"]["realized"] == 0
                and p104_106["at214"]["histLen"] == 0
                and p104_106["at214"]["hasPos"] is False
                and p104_106["restored215"]["hasPos"] is True
                and p104_106["restored216"]["trades"] == 1,
                f"214={p104_106['at214']}, r215={p104_106['restored215']}, r216={p104_106['restored216']}",
            )
            check(
                "P1-06: Single -62.09% paper loss computes exact equity 37.91 & MDD 62.09% (un-clamped)",
                abs(p104_106["p106"]["eq"] - 37.91) < 0.05 and abs(p104_106["p106"]["maxDd"] - 62.09) < 0.05,
                str(p104_106["p106"]),
            )

            # ------------------------------------------------------------------
            # 3. P1-03, P1-11, P1-12: Blind Replay Alerts Masking + Storage Quota Guard + 40-Alert No-Eviction Cap
            # ------------------------------------------------------------------
            p103_112 = page.evaluate("""() => {
                localStorage.removeItem('dajavata_price_alerts_v1');
                // P1-11: Inject QuotaExceededError on alerts & presets
                const origSet = Storage.prototype.setItem;
                Storage.prototype.setItem = function(k, v) {
                    if (k === 'dajavata_price_alerts_v1' || k === 'dajavata_ql_user_presets_v1') {
                        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
                    }
                    return origSet.apply(this, arguments);
                };
                const failAlertRet = window.ChartScanner.addPriceAlert(990000, 'quota_test');
                const storedAfterFail = localStorage.getItem('dajavata_price_alerts_v1');
                Storage.prototype.setItem = origSet;

                // P1-03: Register real alert on 000660 -> enter Blind -> open modal -> 0 identifying strings!
                const ok1 = window.ChartScanner.addPriceAlert(990000, 'sk_secret_note');
                document.body.classList.add('tv2-replay-blind');
                const btnAl = document.getElementById('cs-btn-local-alerts');
                if (btnAl) btnAl.click();
                const mod = document.getElementById('cs-alerts-modal');
                const modTxt = mod ? (mod.textContent || '') : '';
                const modAttrs = mod ? Array.from(mod.querySelectorAll('*')).map(el => (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '')).join(' ') : '';
                const cls = document.getElementById('cs-al-close');
                if (cls) cls.click();
                document.body.classList.remove('tv2-replay-blind');

                // P1-12: Add 40 alerts (850000..850039), then 41st (850040) MUST fail & keep 850000 intact!
                localStorage.removeItem('dajavata_price_alerts_v1');
                let added40 = 0;
                for (let i = 0; i < 40; i++) {
                    if (window.ChartScanner.addPriceAlert(850000 + i, 'a' + i)) added40++;
                }
                const ret41 = window.ChartScanner.addPriceAlert(850040, 'overflow41');
                const saved40 = JSON.parse(localStorage.getItem('dajavata_price_alerts_v1') || '[]');
                const minPrice = Math.min(...saved40.map(a => a.price));
                localStorage.removeItem('dajavata_price_alerts_v1');
                return {
                    failAlertRet,
                    storedAfterFail,
                    ok1,
                    blindLeakedName: modTxt.includes('SK하이닉스') || modAttrs.includes('SK하이닉스'),
                    blindLeakedCode: modTxt.includes('000660') || modAttrs.includes('000660'),
                    blindLeakedPrice: modTxt.includes('990,000') || modTxt.includes('sk_secret_note'),
                    blindHasMask: modTxt.includes('블라인드 알림 #1'),
                    added40,
                    ret41,
                    savedLen: saved40.length,
                    minPrice,
                };
            }""")
            check(
                "P1-11: Storage QuotaExceededError returns false & never fakes saved alerts",
                p103_112["failAlertRet"] is False and p103_112["storedAfterFail"] is None,
                str({k: p103_112[k] for k in ("failAlertRet", "storedAfterFail")}),
            )
            check(
                "P1-03: Blind Replay local alerts modal hides all ticker/code/price/note strings",
                p103_112["ok1"] is True
                and (not p103_112["blindLeakedName"])
                and (not p103_112["blindLeakedCode"])
                and (not p103_112["blindLeakedPrice"])
                and p103_112["blindHasMask"] is True,
                str({k: p103_112[k] for k in ("blindLeakedName", "blindLeakedCode", "blindLeakedPrice", "blindHasMask")}),
            )
            check(
                "P1-12: 41st price alert is rejected at 40-cap without evicting oldest active alert (850000)",
                p103_112["added40"] == 40 and p103_112["ret41"] is False and p103_112["savedLen"] == 40 and p103_112["minPrice"] == 850000,
                str({k: p103_112[k] for k in ("added40", "ret41", "savedLen", "minPrice")}),
            )

            # ------------------------------------------------------------------
            # 4. P1-07 & P1-14: Backtest Ruin Stop + Crypto Intraday & Yearly Finality
            # ------------------------------------------------------------------
            p107_114 = page.evaluate("""() => {
                const hooks = window.ChartScanner._p0TestHooks;
                const cs = Array.from({ length: 40 }, (_, i) => ({ time: i, open: 100, high: 101, low: 99, close: 100 }));
                Object.assign(cs[6], { open: 220, high: 225, low: 200, close: 205 });
                Object.assign(cs[11], { open: 90, high: 90, low: 86, close: 87 });
                const bt = hooks.runSignalBacktestOnCandles(cs, [5, 10], 8, 4, 15, 'short', {});
                const refNow = new Date('2026-08-12T04:00:00Z');
                const old1m = hooks.evaluateLastCandleFinality([{ time: Date.UTC(2026, 7, 10, 0, 0) / 1000 }], '1m', true, false, refNow, true);
                const live1m = hooks.evaluateLastCandleFinality([{ time: Date.UTC(2026, 7, 12, 3, 59, 30) / 1000 }], '1m', true, false, refNow, true);
                const cur1Y = hooks.evaluateLastCandleFinality([{ time: '2026-01-01' }], '1Y', false, false, refNow, true);
                const old1Y = hooks.evaluateLastCandleFinality([{ time: '2025-01-01' }], '1Y', false, false, refNow, true);
                return { bt, old1m, live1m, cur1Y, old1Y };
            }""")
            check(
                "P1-07: Backtest stops funded trades at ruin (equity=0, mdd=100%, trades=1, ret=-120%)",
                p107_114["bt"]["blownUp"] is True
                and p107_114["bt"]["trades"] == 1
                and abs(p107_114["bt"]["cumRet"] - (-100.0)) < 1e-6
                and abs(p107_114["bt"]["mdd"] - 100.0) < 1e-6
                and p107_114["bt"]["tradeLog"][0]["ret"] == -120.0
                and p107_114["bt"]["unfundedSignalsCount"] == 1,
                str(p107_114["bt"]),
            )
            check(
                "P1-14: Crypto 1m (old=confirmed, live=forming) & 1Y (2026=forming, 2025=confirmed) exact boundaries",
                p107_114["old1m"]["isForming"] is False
                and p107_114["live1m"]["isForming"] is True
                and p107_114["cur1Y"]["isForming"] is True
                and p107_114["old1Y"]["isForming"] is False,
                str({k: p107_114[k]["isForming"] for k in ("old1m", "live1m", "cur1Y", "old1Y")}),
            )

            # ------------------------------------------------------------------
            # 5. P1-08: Ratio Compare switch to insufficient-bar stock clears stale Ratio Mode atomically
            # ------------------------------------------------------------------
            if not is_live:
                p108_res = page.evaluate("""() => new Promise((resolve) => {
                    const cmpSel = document.getElementById('cs-compare-select');
                    const basSel = document.getElementById('cs-compare-basis-sel');
                    if (basSel) { basSel.value = 'ratio'; basSel.dispatchEvent(new Event('change')); }
                    if (cmpSel) {
                        if (!Array.from(cmpSel.options).some(o => o.value === '005930')) cmpSel.add(new Option('삼성전자', '005930'));
                        if (!Array.from(cmpSel.options).some(o => o.value === '035420')) cmpSel.add(new Option('NAVER', '035420'));
                        cmpSel.value = '005930';
                        cmpSel.dispatchEvent(new Event('change'));
                    }
                    setTimeout(() => {
                        const on005930 = window.ChartWorkspacePro.isRatioMode();
                        const ban1 = !!(document.getElementById('cwp-ratio-banner'));
                        cmpSel.value = '035420';
                        cmpSel.dispatchEvent(new Event('change'));
                        setTimeout(() => {
                            const on035420 = window.ChartWorkspacePro.isRatioMode();
                            const ban2 = !!(document.getElementById('cwp-ratio-banner'));
                            const badgeTxt = (document.getElementById('cs-compare-alpha-badge') || {}).textContent || '';
                            cmpSel.value = '';
                            cmpSel.dispatchEvent(new Event('change'));
                            basSel.value = 'abs';
                            basSel.dispatchEvent(new Event('change'));
                            resolve({ on005930, ban1, on035420, ban2, badgeTxt });
                        }, 320);
                    }, 360);
                })""")
                check(
                    "P1-08: Switching Ratio compare from 005930 to 2-bar 035420 clears stale ratio chart & banner",
                    p108_res["on005930"] is True and p108_res["ban1"] is True
                    and p108_res["on035420"] is False and p108_res["ban2"] is False
                    and ("2/5봉" in p108_res["badgeTxt"]),
                    str(p108_res),
                )
            else:
                # Live-safe direct event transition test (zero extra server load)
                p108_live = page.evaluate("""() => {
                    const st = window.ChartScanner._p0TestHooks.getState();
                    const fakeRaw = st.currentCandles.slice(-40).map(c => ({ localDate: String(c.time).replace(/-/g, ''), closePrice: 50100 }));
                    window.dispatchEvent(new CustomEvent('dajavata:compare-updated', {
                        detail: { symbol: '005930', label: '삼성전자', basis: 'ratio', raw: fakeRaw, reqSeq: 9001 }
                    }));
                    const on1 = window.ChartWorkspacePro.isRatioMode();
                    window.dispatchEvent(new CustomEvent('dajavata:compare-updated', {
                        detail: { symbol: '035420', label: 'NAVER', basis: 'ratio', raw: [], failed: true, reqSeq: 9002 }
                    }));
                    const on2 = window.ChartWorkspacePro.isRatioMode();
                    const ban2 = !!document.getElementById('cwp-ratio-banner');
                    return { on1, on2, ban2 };
                }""")
                check(
                    "P1-08 (LIVE): Failed compare event atomically exits Ratio Mode & clears stale banner",
                    p108_live["on1"] is True and p108_live["on2"] is False and p108_live["ban2"] is False,
                    str(p108_live),
                )

            # ------------------------------------------------------------------
            # 6. P1-09: All volume=0 candles show '거래량 없음' for VRVP & AVWAP (0 fabricated prices)
            # ------------------------------------------------------------------
            p109_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const origVols = st.currentCandles.map(c => c.volume);
                st.currentCandles.forEach(c => { c.volume = 0; });
                const origVrvp = st.showVrvp;
                st.showVrvp = true;
                const ancIdx = Math.max(10, st.currentCandles.length - 60);
                const avDraw = {
                    id: 'drw_av_zerovol',
                    type: 'avwap_anchor',
                    anchor: { time: st.currentCandles[ancIdx].time, logical: ancIdx, price: st.currentCandles[ancIdx].close },
                    color: '#10b981'
                };
                const origDraws = st.userDrawings;
                st.userDrawings = [avDraw];
                const cv = document.getElementById('cs-drawing-overlay');
                const ctx = cv.getContext('2d');
                const origFT = ctx.fillText.bind(ctx);
                const texts = [];
                ctx.fillText = function(t, x, y) { texts.push(String(t)); return origFT(t, x, y); };
                window.ChartScanner.redrawDrawings();
                ctx.fillText = origFT;
                // Restore
                st.currentCandles.forEach((c, i) => { c.volume = origVols[i]; });
                st.showVrvp = origVrvp;
                st.userDrawings = origDraws;
                window.ChartScanner.redrawDrawings();
                return {
                    hasVrvpNoVol: texts.some(t => t.includes('VRVP 거래량 없음')),
                    hasAvwapNoVol: texts.some(t => t.includes('AVWAP 거래량 없음')),
                    hasFakePoc: texts.some(t => t.startsWith('POC ')),
                    hasFakeAvwapPx: texts.some(t => t.includes('AVWAP') && (t.includes('원') || t.includes('$'))),
                };
            }""")
            check(
                "P1-09: All volume=0 candles show '거래량 없음' for VRVP & AVWAP with 0 fabricated prices",
                p109_res["hasVrvpNoVol"] and p109_res["hasAvwapNoVol"]
                and (not p109_res["hasFakePoc"]) and (not p109_res["hasFakeAvwapPx"]),
                str(p109_res),
            )

            # ------------------------------------------------------------------
            # 7. P1-10, P2-05, P2-06: Single-ID duplicate preset delete + 8 Cloud Chips UI sync + 6 Basic Indicators restore
            # ------------------------------------------------------------------
            p110_206 = page.evaluate("""() => {
                localStorage.removeItem('dajavata_ql_user_presets_v1');
                const st = window.ChartScanner._p0TestHooks.getState();
                const saveBtn = document.getElementById('cs-btn-save-ql-preset');
                const origPrompt = window.prompt;

                // Configure 111100 + all 8 clouds ON -> save '같은이름' #1
                const setInd = (sel, want) => {
                    const b = document.querySelector(`button.cs-ind-btn[data-ind="${sel}"]`);
                    if (b && b.classList.contains('active') !== want) b.click();
                };
                setInd('ict-signals', true);
                setInd('hts-signals', true);
                setInd('wilder-rsi', true);
                setInd('support-line', true);
                setInd('high-prob', false);
                const vChk = document.getElementById('cs-chk-vrvp');
                if (vChk && vChk.checked) vChk.click();
                document.getElementById('cs-btn-all-clouds').click();

                let promptQueue = ['같은이름', '같은이름', '셋업3', '셋업4', '셋업5', '셋업6', '셋업7', '셋업8'];
                window.prompt = () => promptQueue.shift() || null;
                saveBtn.click(); // saves #1 (111100, all 8 clouds ON)

                // Flip to 000011 + all 8 clouds OFF -> save #2..#8
                setInd('ict-signals', false);
                setInd('hts-signals', false);
                setInd('wilder-rsi', false);
                setInd('support-line', false);
                setInd('high-prob', true);
                if (vChk && !vChk.checked) vChk.click();
                document.getElementById('cs-btn-none-clouds').click();
                for (let k = 0; k < 7; k++) saveBtn.click();

                const beforeDel = JSON.parse(localStorage.getItem('dajavata_ql_user_presets_v1') || '[]');
                const firstPresetId = beforeDel[beforeDel.length - 1].id; // oldest is #1 (111100)
                // 9th click: type '같은이름' -> MUST delete ONLY 1 entry (8 -> 7, never 6!)
                window.prompt = () => '같은이름';
                saveBtn.click();
                window.prompt = origPrompt;
                const afterDel = JSON.parse(localStorage.getItem('dajavata_ql_user_presets_v1') || '[]');

                // Apply #1 (111100 + all 8 clouds ON) via dropdown change!
                const sel = document.getElementById('cs-sel-ql-preset');
                sel.value = 'user:' + firstPresetId;
                sel.dispatchEvent(new Event('change'));

                const restoredInds = [
                    !!st.showICTSignals, !!st.showHTSSignals, !!st.showWilderRSI,
                    !!st.showSupportLine, !!st.strictMode, !!st.showVrvp
                ];
                const chips = Array.from(document.querySelectorAll('.cs-cloud-chip'));
                const activeChips = chips.filter(c => c.classList.contains('active') && c.getAttribute('aria-pressed') === 'true').length;
                const trueCloudStates = Object.values(st.cloudZoneTypes).filter(Boolean).length;
                localStorage.removeItem('dajavata_ql_user_presets_v1');
                return {
                    beforeDelLen: beforeDel.length,
                    afterDelLen: afterDel.length,
                    keptOtherSameName: afterDel.some(p => p.id === firstPresetId && p.name === '같은이름'),
                    restoredInds,
                    activeChips,
                    totalChips: chips.length,
                    trueCloudStates,
                };
            }""")
            check(
                "P1-10: Deleting duplicate-named preset removes strictly 1 item (8 -> 7) preserving sibling",
                p110_206["beforeDelLen"] == 8 and p110_206["afterDelLen"] == 7 and p110_206["keptOtherSameName"] is True,
                str({k: p110_206[k] for k in ("beforeDelLen", "afterDelLen", "keptOtherSameName")}),
            )
            check(
                "P2-05 & P2-06: Applying preset restores all 6 basic indicators (111100) & syncs all 8 cloud chips UI/aria-pressed",
                p110_206["restoredInds"] == [True, True, True, True, False, False]
                and p110_206["activeChips"] == 8 and p110_206["trueCloudStates"] == 8,
                str({k: p110_206[k] for k in ("restoredInds", "activeChips", "trueCloudStates")}),
            )

            # ------------------------------------------------------------------
            # 8. P2-01, P2-02, P2-03, P2-04: Late KR DB sync + exact 5.0/10.0% 52W bounds + unified count + visible Enter
            # ------------------------------------------------------------------
            p201_204 = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const origAll = window.allStocks;
                const origUni = st.universeStocks;
                st.universeStocks = [];
                st._syncedAllStocksRef = null;
                window.allStocks = [
                    { code: '020560', name: '아시아나항공', market: 'KOSPI', current_price: 10000, day1: 1.5, high52: 5.146, low52: -25.0, marcap: 2e12 },
                    { code: '000120', name: 'CJ대한통운', market: 'KOSPI', current_price: 90000, day1: -1.0, high52: 18.0, low52: -10.34, marcap: 2e12 },
                    { code: '000810', name: '삼성화재', market: 'KOSPI', current_price: 350000, day1: 1.2, high52: 4.5, low52: -20.0, marcap: 16e12 },
                    { code: '005930', name: '삼성전자', market: 'KOSPI', current_price: 75000, day1: 2.0, high52: 5.000, low52: -15.0, marcap: 450e12 },
                    { code: '0126Z0', name: '삼성중공우', market: 'KOSPI', current_price: 12000, day1: 6.4, high52: 12.0, low52: -10.000, marcap: 1e12 },
                ];
                // P2-01: Fire late all-stocks-ready event
                window.dispatchEvent(new CustomEvent('dajavata:all-stocks-ready', { detail: { count: 5 } }));
                const inp = document.getElementById('cs-search-input');
                inp.value = '아시아나항공';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                const asianaFound = !!document.querySelector('#cs-stock-list .cs-stock-item[data-code="020560"]');

                // P2-02: Exact 5.000 vs 5.146 (near_high52) and 10.000 vs 10.34 (near_low52)
                inp.value = '';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                document.querySelector('[data-cwp-qf="near_high52"]').click();
                const hi5000 = window.ChartWorkspacePro.matchesListFilters({ code: '005930' });
                const hi5146 = window.ChartWorkspacePro.matchesListFilters({ code: '020560' });
                document.querySelector('[data-cwp-qf="near_low52"]').click();
                const lo1000 = window.ChartWorkspacePro.matchesListFilters({ code: '0126Z0' });
                const lo1034 = window.ChartWorkspacePro.matchesListFilters({ code: '000120' });

                // P2-03 & P2-04: Search '삼성' + ±5% big_move5 -> count === visible rows & Enter picks visible 0126Z0!
                inp.value = '삼성';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                document.querySelector('[data-cwp-qf="big_move5"]').click();
                const countTxt = Number((document.getElementById('cs-filtered-count') || {}).textContent.replace(/,/g, ''));
                const visItems = Array.from(document.querySelectorAll('#cs-stock-list .cs-stock-item')).filter(el => el.style.display !== 'none');
                const visCodes = visItems.map(el => el.getAttribute('data-code'));
                // Intercept selectStock by watching selectedStockCode right after Enter
                const prevSel = st.selectedStockCode;
                inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                const pickedOnEnter = st.selectedStockCode;

                // Clean reset
                document.querySelector('[data-cwp-qf="all"]').click();
                inp.value = '';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                window.allStocks = origAll;
                st.universeStocks = origUni;
                st._syncedAllStocksRef = null;
                window.ChartScanner.refreshStockList();
                return { asianaFound, hi5000, hi5146, lo1000, lo1034, countTxt, visLen: visItems.length, visCodes, pickedOnEnter, prevSel };
            }""")
            check(
                "P2-01: Late window.allStocks hydration enables immediate KR search ('아시아나항공')",
                p201_204["asianaFound"] is True,
                str(p201_204["asianaFound"]),
            )
            check(
                "P2-02: 52-week proximity filters enforce exact <=5.0% and <=10.0% boundaries",
                p201_204["hi5000"] is True and p201_204["hi5146"] is False
                and p201_204["lo1000"] is True and p201_204["lo1034"] is False,
                str({k: p201_204[k] for k in ("hi5000", "hi5146", "lo1000", "lo1034")}),
            )
            check(
                "P2-03 & P2-04: Captured count equals visible filtered rows & Enter selects first visible stock (0126Z0)",
                p201_204["countTxt"] == p201_204["visLen"]
                and p201_204["visLen"] >= 1
                and p201_204["visCodes"][0] == "0126Z0"
                and p201_204["pickedOnEnter"] == "0126Z0",
                str({k: p201_204[k] for k in ("countTxt", "visLen", "visCodes", "pickedOnEnter")}),
            )

            # ------------------------------------------------------------------
            # 9. P2-07, P2-08, P2-09: Distinct Gann 3-mode geometry + Fib Retracement hit-test & color/dash reflection
            # ------------------------------------------------------------------
            page.goto(f"{base_url}/?view=scanner&code=000660&tf=1D", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 150)",
                timeout=30000,
            )
            page.wait_for_timeout(500)
            page.locator("#cs-drawing-overlay").scroll_into_view_if_needed()
            box = page.locator("#cs-drawing-overlay").bounding_box()

            p207_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const cv = document.getElementById('cs-drawing-overlay');
                const ctx = cv.getContext('2d');
                const measureType = (t) => {
                    st.userDrawings = [{ id: 'g_' + t, type: t, startX: 180, startY: 350, endX: 470, endY: 210 }];
                    const rects = [];
                    const labels = [];
                    const origSR = ctx.strokeRect.bind(ctx);
                    const origFT = ctx.fillText.bind(ctx);
                    ctx.strokeRect = function(x, y, w, h) { rects.push({ w, h }); return origSR(x, y, w, h); };
                    ctx.fillText = function(txt) { labels.push(String(txt)); return origFT.apply(this, arguments); };
                    window.ChartScanner.redrawDrawings();
                    ctx.strokeRect = origSR;
                    ctx.fillText = origFT;
                    return { rect: rects[rects.length - 1], label: labels.find(l => l.includes('Gann')) || '' };
                };
                return {
                    box: measureType('gann_box'),
                    sq: measureType('gann_square'),
                    sqFix: measureType('gann_square_fixed'),
                };
            }""")
            check(
                "P2-07: Gann Box, Gann Square & Gann Square Fixed render distinct geometry (Fixed |w-h|<0.01)",
                p207_res["box"]["label"] == "Gann Box"
                and p207_res["sq"]["label"] == "Gann Square"
                and p207_res["sqFix"]["label"] == "Gann Square 1:1 (Fixed)"
                and abs(p207_res["box"]["rect"]["w"] - p207_res["box"]["rect"]["h"]) > 50
                and abs(p207_res["sqFix"]["rect"]["w"] - p207_res["sqFix"]["rect"]["h"]) < 0.01,
                str(p207_res),
            )

            # P2-08 & P2-09: Fib Retracement horizontal line hit-test + custom color & 3-state dash reflection
            page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                st.userDrawings = [{
                    id: 'drw_fib_ret_1',
                    type: 'fibonacci',
                    startX: 180, startY: 350, endX: 470, endY: 210,
                    color: '#38bdf8'
                }];
                st.selectedDrawingIdx = -1;
                st.selectedDrawingId = '';
                document.querySelector('#cs-drawing-toolbar .cs-draw-btn[data-tool="select_draw"]').click();
                window.ChartScanner.redrawDrawings();
            }""")
            page.wait_for_timeout(100)
            # Click far right on 0.5 horizontal line (x=720, y=280)!
            page.mouse.click(box["x"] + 720, box["y"] + 280)
            page.wait_for_timeout(120)
            p208_209 = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const selIdx = st.selectedDrawingIdx;
                // Click #f59e0b swatch & toggle dash once (undefined -> true all-dashed)
                const sw = document.querySelector('#cs-draw-sel-bar [data-dsb-color="#f59e0b"]');
                if (sw) sw.click();
                const db = document.getElementById('cs-dsb-dash');
                if (db) db.click();

                const cv = document.getElementById('cs-drawing-overlay');
                const ctx = cv.getContext('2d');
                const strokes = [];
                const origStroke = ctx.stroke.bind(ctx);
                const origSetDash = ctx.setLineDash.bind(ctx);
                let curDash = [];
                ctx.setLineDash = function(d) { curDash = Array.from(d || []); return origSetDash(d); };
                ctx.stroke = function() {
                    strokes.push({ style: String(ctx.strokeStyle).toLowerCase(), dash: curDash.slice() });
                    return origStroke();
                };
                window.ChartScanner.redrawDrawings();
                ctx.stroke = origStroke;
                ctx.setLineDash = origSetDash;
                const amberDashedCount = strokes.filter(s => s.style === '#f59e0b' && s.dash.length === 2).length;
                return { selIdx, amberDashedCount, dashedState: st.userDrawings[0].dashed, customColor: st.userDrawings[0].customColor };
            }""")
            check(
                "P2-08 & P2-09: Fib Retracement 0.5 horizontal line selects cleanly & reflects #f59e0b + dashed style",
                p208_209["selIdx"] == 0 and p208_209["amberDashedCount"] >= 8
                and p208_209["dashedState"] is True and p208_209["customColor"] is True,
                str(p208_209),
            )

            # ------------------------------------------------------------------
            # 10. P1-13: Reload with 1 persisted trendline -> Ctrl+Z with 0 edits MUST NOT delete or save
            # ------------------------------------------------------------------
            page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const code = st.selectedStockCode;
                const c1 = st.currentCandles[st.currentCandles.length - 80];
                const c2 = st.currentCandles[st.currentCandles.length - 30];
                localStorage.setItem('dajavata_drawings_' + code, JSON.stringify([{
                    id: 'drw_persist_p113',
                    type: 'trendline',
                    p1: { time: c1.time, logical: st.currentCandles.length - 80, price: c1.low },
                    p2: { time: c2.time, logical: st.currentCandles.length - 30, price: c2.high },
                    color: '#38bdf8'
                }]));
            }""")
            page.reload(wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartScanner._p0TestHooks.getState().currentCandles.length > 50)",
                timeout=30000,
            )
            page.wait_for_timeout(500)
            p113_res = page.evaluate("""() => {
                const st = window.ChartScanner._p0TestHooks.getState();
                const beforeLen = st.userDrawings.length;
                let saveCalls = 0;
                const origSet = Storage.prototype.setItem;
                Storage.prototype.setItem = function(k, v) {
                    if (String(k).includes('dajavata_drawings_')) saveCalls++;
                    return origSet.apply(this, arguments);
                };
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
                Storage.prototype.setItem = origSet;
                const afterLen = st.userDrawings.length;
                localStorage.removeItem('dajavata_drawings_' + st.selectedStockCode);
                return { beforeLen, afterLen, saveCalls };
            }""")
            check(
                "P1-13: Fresh reload Ctrl+Z with empty undo stack keeps persisted drawing & makes 0 storage writes",
                p113_res["beforeLen"] == 1 and p113_res["afterLen"] == 1 and p113_res["saveCalls"] == 0,
                str(p113_res),
            )

            csp_violations = page.evaluate("() => Array.isArray(window.__v246Csp) ? window.__v246Csp : []")
            ctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("0 runtime pageerror across all v246 23-defect E2E flows", len(page_errors) == 0, "; ".join(page_errors[:4]))
    check("0 CSP securitypolicyviolation across all v246 23-defect E2E flows", len(csp_violations) == 0, "; ".join(csp_violations[:4]))

    print(f"\n=== v246 Full Scanner 23-Defect Audit Verification: {passed}/{passed + failed} PASS ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
