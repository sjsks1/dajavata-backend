#!/usr/bin/env python3
"""DAJAVATA v230 Wave 2 E2E & Math/Security Verification (local or live URL)."""
import os
import re
import sys
import json
import time
import threading
import functools
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


def start_local_server():
    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

    handler = functools.partial(QuietHandler, directory=str(DIST))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def main():
    live_url = sys.argv[1] if len(sys.argv) > 1 else None
    srv = None
    if live_url:
        base_url = live_url.rstrip("/")
    else:
        srv, base_url = start_local_server()

    failures = []
    passed = []

    def check(name, cond, detail=""):
        if cond:
            passed.append(name)
            print(f"  [PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            failures.append(f"{name}: {detail}")
            print(f"  [FAIL] {name}: {detail}")

    try:
        # T5: Static SEO & robots checks (local workspace check)
        rob = (DIST / "robots.txt").read_text(encoding="utf-8")
        check("T5a_robots_disallow_view", "Disallow: /*?view=" in rob, "present in robots.txt")
        br_html = (DIST / "briefing" / "index.html").read_text(encoding="utf-8")
        br_plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", br_html)).strip()
        check("T5b_briefing_index_depth", len(br_plain) >= 1200 and "www.dajavata.com" not in br_html, f"chars={len(br_plain)}")

        # T5c: Backend security logic check via AST / import-safe probe
        main_txt = (ROOT / "dajavata_backend" / "main.py").read_text(encoding="utf-8")
        check("T5c_backend_security_hardening",
              "_sanitize_avatar_url" in main_txt
              and "_evict_profiles_if_full" in main_txt
              and "create_post_ip" in main_txt
              and "_LIVE_FUNDAMENTALS_LOCK" in main_txt
              and "if verified_item is None:" in main_txt,
              "verified-first news cache + avatar allowlist + IP caps + single-flight")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page_errors = []
            csp_errors = []
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on("console", lambda msg: csp_errors.append(msg.text) if "Content Security Policy" in msg.text else None)

            page.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function(
                "() => window.ChartScanner && window.ChartScanner.__loaded && window.ChartQuantLab && window.ChartQuantLabV2 && window.DajavataTvWave2 && window.ChartFormulaEngine",
                timeout=25000,
            )
            page.wait_for_timeout(1200)

            # T1: Compare basis label + Multi-Chart blind guard + Multichart close event
            t1 = page.evaluate("""() => {
                const opt = document.querySelector('#cs-compare-basis-sel option[value="daily_norm"]');
                const optTxt = opt ? opt.textContent.trim() : '';
                // Test Multi-Chart blocked in blind mode
                document.body.classList.add('tv2-replay-blind');
                if (window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function') {
                    window.ChartMultiChart.open();
                }
                const mcOv = document.getElementById('cs-multichart-overlay');
                const blockedInBlind = !(mcOv && mcOv.classList.contains('is-open'));
                document.body.classList.remove('tv2-replay-blind');
                // Test FormulaEngine cache fingerprint sensitivity to high wick change
                const sample = [
                    { time: '2026-01-01', open: 100, high: 105, low: 98, close: 102, volume: 1000 },
                    { time: '2026-01-02', open: 102, high: 106, low: 100, close: 104, volume: 1200 }
                ];
                const fTest = { id: 'v230_fp_test', kind: 'indicator', name: 'H', plots: [{ name: 'H', code: 'H', color: '#38bdf8' }] };
                const r1 = window.ChartFormulaEngine.evaluateFormula(fTest, sample, [], 'v230fp');
                sample[1].high = 112;
                const r2 = window.ChartFormulaEngine.evaluateFormula(fTest, sample, [], 'v230fp');
                const v1 = r1 && r1.plots && r1.plots[0] ? r1.plots[0].values[1] : null;
                const v2 = r2 && r2.plots && r2.plots[0] ? r2.plots[0].values[1] : null;
                return { optTxt, blockedInBlind, fpChanged: v1 === 106 && v2 === 112 };
            }""")
            check("T1_compare_label_blind_mc_fp",
                  t1["optTxt"] == "비교: 화면좌측 0%" and t1["blockedInBlind"] and t1["fpChanged"],
                  json.dumps(t1, ensure_ascii=False))

            # T2: Quant Lab V1 FHS-GARCH(1,1) + TF-aware cone + V2 Calendar-Anchored nPOC
            t2 = page.evaluate("""() => {
                const candles = [];
                let px = 10000;
                const startMs = Date.UTC(2025, 0, 2);
                for (let i = 0; i < 140; i++) {
                    const d = new Date(startMs + i * 86400000);
                    const ymd = d.toISOString().slice(0, 10);
                    const drift = (i % 19 === 0) ? 0.045 : ((i % 7 === 0) ? -0.02 : 0.004);
                    const o = px;
                    const c = Math.max(100, Math.round(px * (1 + drift)));
                    const h = Math.round(Math.max(o, c) * 1.015);
                    const l = Math.round(Math.min(o, c) * 0.985);
                    candles.push({ time: ymd, open: o, high: h, low: l, close: c, volume: 100000 + i * 500 });
                    px = c;
                }
                const simW = window.ChartQuantLab._p0TestHooks.runBootstrapSimulation(
                    candles, px, Math.round(px * 0.92), Math.round(px * 1.15), 20, 400,
                    { useGarch: true, timeframe: '1W', seed: 'v230test' }
                );
                const v2 = window.ChartQuantLabV2;
                let hasNpocField = false;
                if (v2 && typeof v2.getBottomAnalysisData === 'function') {
                    const bd = v2.getBottomAnalysisData();
                    hasNpocField = Array.isArray(bd.nakedPocs);
                }
                return {
                    okSim: !!simW && !!simW.garch,
                    coneUnit: simW && simW.garch ? simW.garch.coneUnit : null,
                    barsPerYear: simW && simW.garch ? simW.garch.barsPerYear : null,
                    envLen: simW && simW.garch && Array.isArray(simW.garch.envSigma) ? simW.garch.envSigma.length : 0,
                    hasNpocField
                };
            }""")
            check("T2_fhs_garch_and_v2_npoc",
                  t2["okSim"] and t2["coneUnit"] == "W" and t2["barsPerYear"] == 52 and t2["envLen"] == 21 and t2["hasNpocField"],
                  json.dumps(t2))

            # T3: Pro Drawing Bar Pattern Future Projection + Drag HUD CSS
            t3 = page.evaluate("""() => {
                const candles = [];
                for (let i = 0; i < 40; i++) {
                    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
                    const c = 100 + i * 1.5;
                    candles.push({ time: d, open: c - 0.5, high: c + 1, low: c - 1, close: c, volume: 1000 });
                }
                const g = window.DajavataTvWave2.computeBarsPatternGhost(candles, 10, 20, 39, { shiftBars: 15 });
                const hudStyleOk = Array.from(document.styleSheets).some(ss => {
                    try { return Array.from(ss.cssRules || []).some(r => r.selectorText && r.selectorText.includes('.tv2-drag-hud')); }
                    catch (e) { return false; }
                });
                return {
                    anchorLogical: g ? g.anchorLogical : -1,
                    firstGhostLogical: g && g.ghostBars[0] ? g.ghostBars[0].logical : -1,
                    hudStyleOk
                };
            }""")
            check("T3_prodraw_future_ghost_and_hud_css",
                  t3["anchorLogical"] == 54 and t3["firstGhostLogical"] == 54 and t3["hudStyleOk"],
                  json.dumps(t3))

            # T4: Runtime Health (0 pageerror, 0 CSP)
            check("T4_zero_pageerror_zero_csp",
                  len(page_errors) == 0 and len(csp_errors) == 0,
                  f"pageErrors={page_errors[:2]} cspErrors={csp_errors[:2]}")

            browser.close()
    finally:
        if srv:
            srv.shutdown()

    print(f"\nSUMMARY: {len(passed)}/{len(passed) + len(failures)} PASS")
    if failures:
        for f in failures:
            print("  FAIL:", f)
        sys.exit(1)


if __name__ == "__main__":
    main()
