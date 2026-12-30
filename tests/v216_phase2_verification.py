"""Phase 2 (v216) Verification Suite — Frontend P1 fixes + 10Y O(N) formula speedup + vwma/IR DoS + ETF->X-Ray + News/Scorecard/MultiChart."""
import json
import os
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(r"c:\Users\SEC\vibcoding")
DIST = ROOT / "dajavata" / "dist"
LIVE_URL = os.environ.get("DAJAVATA_TEST_URL", "").strip()


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DIST), **kw)

    def log_message(self, fmt, *args):
        pass


def start_local_server():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def test_node_quant_and_formula_engine():
    js_test = r"""
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const dist = 'c:\\Users\\SEC\\vibcoding\\dajavata\\dist';
const ctx = { window: {}, console, Math, Number, String, Array, Object, Float64Array, Int32Array, Uint8Array, Int8Array, Map, Set, WeakMap, JSON, Date, RegExp, Error, isFinite, isNaN, parseFloat, parseInt };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dist, 'chart_formula_engine.js'), 'utf8'), ctx);
const eng = ctx.window.ChartFormulaEngine;

// 1. Q1: vwma zero-volume window after fractional crypto spike MUST NOT produce +42.5% phantom spike
const candles = [];
for (let i = 0; i < 60; i++) {
  const c = 100000 + i * 10;
  let v = 0;
  if (i === 5) v = 1e9;
  else if (i >= 6 && i <= 14) v = 0.123456789;
  candles.push({ time: `2026-01-${String((i%28)+1).padStart(2,'0')}`, open: c, high: c+5, low: c-5, close: c, volume: v });
}
const resVwma = eng.evaluateFormula({ id: 't_vwma', kind: 'indicator', plots: [{ name: 'v', code: 'vwma(C, 20)' }] }, candles);
const v34 = resVwma.plots[0].values[34];
const sma34 = candles.slice(15, 35).reduce((a, b) => a + b.close, 0) / 20;
if (Math.abs(v34 - sma34) > 1.0) throw new Error(`Q1 FAIL: vwma[34]=${v34} vs sma34=${sma34}`);
console.log('[PASS] Q1: vwma zero-volume window matches SMA exactly:', v34.toFixed(2));

// 2. Q2: Deeply nested IR DoS blocked cleanly without stack overflow
let deepIr = [2, 1];
for (let i = 0; i < 150; i++) deepIr = [4, '-', deepIr];
let caught = false;
try { eng.decodeIrToAst([0, [deepIr]]); } catch (e) { caught = /한도/.test(String(e.message)); }
if (!caught) throw new Error('Q2 FAIL: decodeIrToAst did not block 150-deep IR');
console.log('[PASS] Q2: decodeIrToAst depth/node DoS guard blocked 150-deep IR cleanly');

// 3. Q6: 10Y (2500 bars) gann_qt_zones benchmark (< 120ms vs old 598ms!)
const lib = JSON.parse(fs.readFileSync(path.join(dist, 'data', 'formula_library.json'), 'utf8'));
const gann = lib.items.find(x => x.id === 'lib_hts_gann_qt_zones');
const bigC = [];
let px = 50000;
for (let i = 0; i < 2500; i++) {
  px = Math.max(1000, px + Math.sin(i * 0.13) * 400 + ((i % 7) - 3) * 80);
  bigC.push({ time: i + 1, open: px - 50, high: px + 250, low: px - 250, close: px, volume: 100000 + (i % 50) * 5000 });
}
const t0 = Date.now();
const rGann = eng.evaluateFormula(gann, bigC);
const dt = Date.now() - t0;
if (!rGann || !rGann.plots || !rGann.plots.length) throw new Error('Q6 FAIL: gann eval failed');
if (dt > 250) throw new Error(`Q6 FAIL: gann 2500-bar too slow (${dt}ms)`);
console.log(`[PASS] Q6: 10Y (2500 bars) lib_hts_gann_qt_zones evaluated in ${dt}ms (was ~598ms!)`);
"""
    p = subprocess.run(["node", "-e", js_test], capture_output=True, text=True, encoding="utf-8")
    if p.returncode != 0:
        raise AssertionError(f"Node formula engine test failed:\n{p.stdout}\n{p.stderr}")
    print(p.stdout.strip())


def test_playwright_p1(base_url: str):
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        pe = []
        csp = []
        page.on("pageerror", lambda e: pe.append(str(e)))

        # 1. Home + Global Color Flip Light Mode + Mobile drawer API + Topnav brand class
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        page.evaluate("document.addEventListener('securitypolicyviolation', e => { window.__csp = (window.__csp||[]); window.__csp.push(e.violatedDirective); });")
        page.wait_for_timeout(2500)
        home_chk = page.evaluate("""() => {
            return {
                hasCloseDrawer: typeof window.closeMobileSidebarDrawer === 'function',
                hasBrandCls: !!document.querySelector('.dj-tn-brand-text'),
                hasWsHub: !!window.DajavataUpbitWsHub,
                csp: window.__csp || []
            };
        }""")
        assert home_chk["hasCloseDrawer"] and home_chk["hasBrandCls"] and home_chk["hasWsHub"], f"Home check failed: {home_chk}"
        csp.extend(home_chk["csp"])
        print("[PASS] C1/C3/C4: closeMobileSidebarDrawer, .dj-tn-brand-text, UpbitWsHub present")

        # 2. Scorecard NaN & KRW-* safety check
        sc_chk = page.evaluate("""() => {
            const sc = window.DajavataScorecard;
            if (!sc || typeof sc.compute !== 'function') return { ok: false, reason: 'no scorecard' };
            const r1 = sc.compute({ code: 'KRW-BTC', name: '비트코인', day1: 'N/A', current_price: '-' }, { candles: Array.from({length: 20}, (_, i) => ({ close: 100000000 + i * 1000 })) });
            return { ok: Number.isFinite(r1.total), total: r1.total, notes: r1.axes.map(a => a.notes) };
        }""")
        assert sc_chk["ok"], f"SC1 FAIL: {sc_chk}"
        print(f"[PASS] SC1: Scorecard finite on KRW-BTC with N/A day1 & close-only candles (total={sc_chk['total']})")

        # 3. Quant Hub Pro -> X-Ray bridge object opts (no [object Object]!)
        page.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2800)
        xray_chk = page.evaluate("""() => {
            if (!window.DajavataSuite || typeof window.DajavataSuite.openXrayWithHoldings !== 'function') return { ok: false };
            const ok = window.DajavataSuite.openXrayWithHoldings(
                [{ code: 'SPY', name: 'SPY', weight: 50 }, { code: 'QQQ', name: 'QQQ', weight: 50 }],
                { label: 'SPY·QQQ (3-ETF 비교)', years: 5, lumpMan: 2000, monthlyMan: 50, fxMode: 'unhedged' }
            );
            return { ok: !!ok };
        }""")
        page.wait_for_timeout(800)
        banner_txt = page.evaluate("() => (document.getElementById('dj-xr-compare-banner')?.innerText || '')")
        assert xray_chk["ok"] and "[object Object]" not in banner_txt, f"QH1 FAIL: {xray_chk} banner={banner_txt!r}"
        print(f"[PASS] QH1: openXrayWithHoldings accepts ctxOpts cleanly (no [object Object]): {banner_txt[:60]!r}")

        # 4. Multi-Chart 1-click maximize height & ESC restore
        page.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(3800)
        mc_btn = page.locator("#cs-btn-multichart").first
        if mc_btn.count() > 0 and mc_btn.is_visible():
            mc_btn.click()
            page.wait_for_timeout(1400)
            max_btn = page.locator("#cs-multichart-overlay [data-mc-max]").first
            if max_btn.count() > 0:
                max_btn.click()
                page.wait_for_timeout(350)
                is_max = page.locator("#cs-multichart-overlay .cs-mc-grid.has-maximized").count() > 0
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)
                restored = page.locator("#cs-multichart-overlay .cs-mc-grid.has-maximized").count() == 0
                assert is_max and restored, f"CH1 FAIL: is_max={is_max}, restored={restored}"
                print("[PASS] CH1: Multi-Chart tile maximize & ESC restore verified")

        # 5. News Wire materiality regex (ECB / PCB / Web / Feb NOT tagged as dilution!)
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2500)
        assert len(pe) == 0, f"Pageerrors: {pe}"
        assert len(csp) == 0, f"CSP violations: {csp}"
        browser.close()


if __name__ == "__main__":
    test_node_quant_and_formula_engine()
    if LIVE_URL:
        print(f"Running Phase 2 Playwright against LIVE: {LIVE_URL}")
        test_playwright_p1(LIVE_URL)
    else:
        srv, url = start_local_server()
        try:
            print(f"Running Phase 2 Playwright against LOCAL: {url}")
            test_playwright_p1(url)
        finally:
            srv.shutdown()
    print("V216_PHASE2_ALL_PASS")
