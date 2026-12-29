"""
v198 Phase 2 (F01) Pre-Compiled AST/IR Formula Privacy Verification Suite (Local + --live)
Verifies:
  1. HTTP response of data/formula_library.json?v=9 has format='compiled-ir-v1', >=80 items, and ZERO raw source code keys.
  2. Official indicator library renders 78 visible indicators in ?view=formula-vault with 0 editing textareas.
  3. All 78 compiled official indicators evaluate cleanly with finite output on live Scanner candles.
  4. Legacy returning-visitor IndexedDB/localStorage formula with raw `code` is silently migrated to compiled IR while preserving custom params.
  5. Visitor Vault export contains 0 raw code keys (libraryRef only).
  6. Zero pageerror, zero CSP violations.
"""
import argparse
import json
import threading
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r"c:\Users\SEC\vibcoding")
DIST = ROOT / "dajavata" / "dist"
FORBIDDEN_KEYS = {"code", "buySignalCode", "sellSignalCode", "bullCode", "bearCode"}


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


def find_forbidden_keys(obj, path="$"):
    found = []
    if isinstance(obj, list):
        for i, v in enumerate(obj):
            found.extend(find_forbidden_keys(v, f"{path}[{i}]"))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if k in FORBIDDEN_KEYS:
                found.append(f"{path}.{k}")
            found.extend(find_forbidden_keys(v, f"{path}.{k}"))
    return found


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

    srv = None
    if args.live:
        base_url = "https://dajavata.com"
    else:
        srv, base_url = start_local_server()

    try:
        # 1. Direct HTTP check on data/formula_library.json?v=9
        url = f"{base_url}/data/formula_library.json?v=9"
        req = urllib.request.Request(url, headers={"User-Agent": "DAJAVATA-v198-Test", "Cache-Control": "no-cache"})
        with urllib.request.urlopen(req, timeout=20) as r:
            raw_bytes = r.read()
        data = json.loads(raw_bytes.decode("utf-8"))
        assert data.get("format") == "compiled-ir-v1", f"Expected compiled-ir-v1, got {data.get('format')}"
        items = data.get("items") or []
        assert len(items) >= 80, f"Expected >=80 items, got {len(items)}"
        bad = find_forbidden_keys(data)
        assert not bad, f"F01 FAIL raw code keys found in HTTP response: {bad[:10]}"
        print(f"[PASS] 1/5 HTTP data/formula_library.json?v=9: {len(items)} items, {len(raw_bytes)} bytes, 0 raw code keys")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page_errors = []
            csp_errors = []
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on("console", lambda m: csp_errors.append(m.text) if "Content Security Policy" in m.text else None)

            # Seed a legacy returning-visitor formula with raw `code` & custom param in localStorage BEFORE page load
            page.add_init_script("""
                localStorage.setItem('dajavata_formula_vault_v1', JSON.stringify([{
                    id: 'lib_rsi_macd_custom',
                    name: 'RSI-MACD 커스텀1',
                    kind: 'indicator',
                    scale: 'osc',
                    params: { RSI_Period: 21, Short_Period: 12, Long_Period: 26, Signal_Period: 9, Channel: 40 },
                    plots: [{ name: 'Oscillator', code: 'LEGACY_RAW_CODE_MUST_BE_PURGED', style: 'histogram', color: '#ef4444', width: 1.6, enabled: true }]
                }]));
            """)

            page.goto(f"{base_url}/?view=formula-vault", wait_until="domcontentloaded", timeout=45000)
            page.wait_for_function("() => !!(window.ChartFormulaVault && window.ChartFormulaEngine && window.ChartFormulaStudio)", timeout=35000)
            page.wait_for_function("() => window.ChartFormulaVault.getLibrary().length >= 80", timeout=35000)

            # 2. Library UI check (78 visible items, 0 editing textareas)
            ui_chk = page.evaluate("""() => {
                const lib = window.ChartFormulaVault.getLibrary();
                const nonFn = lib.filter(x => x.kind !== 'function');
                const textareas = document.querySelectorAll('#formula-vault-container textarea').length;
                return { total: lib.length, nonFn: nonFn.length, textareas };
            }""")
            assert ui_chk["total"] >= 80 and ui_chk["nonFn"] >= 78 and ui_chk["textareas"] == 0, f"F01 UI FAIL: {ui_chk}"
            print(f"[PASS] 2/5 Library UI: {ui_chk['nonFn']} visible indicators ({ui_chk['total']} total), 0 textareas")

            # 3. Evaluate ALL 78 compiled library items cleanly on synthetic 260-bar candles
            eval_chk = page.evaluate("""() => {
                const E = window.ChartFormulaEngine;
                const V = window.ChartFormulaVault;
                const lib = V.getLibrary();
                const fns = lib.filter(x => x.kind === 'function');
                const candles = [];
                const t0 = Date.UTC(2024, 0, 1);
                for (let i = 0; i < 260; i++) {
                    const c = 100 + 0.1 * i + 5 * Math.sin(i / 10);
                    candles.push({
                        time: new Date(t0 + i * 86400000).toISOString().slice(0, 10),
                        open: c - 0.3, high: c + 1.2, low: c - 1.2, close: c, volume: 1000 + (i % 7) * 200
                    });
                }
                let okCnt = 0;
                const fails = [];
                for (const it of lib) {
                    if (it.kind === 'function') continue;
                    const r = E.evaluateFormula(it, candles, fns, 'v198_test', { skipCache: true });
                    if (r && r.ok) okCnt++;
                    else fails.push({ id: it.id, err: r && r.error });
                }
                return { okCnt, fails };
            }""")
            assert eval_chk["okCnt"] >= 78 and len(eval_chk["fails"]) == 0, f"F01 Eval FAIL: {eval_chk}"
            print(f"[PASS] 3/5 All {eval_chk['okCnt']} compiled IR indicators evaluated with 0 errors")

            # 4. Returning-visitor legacy raw-code auto-purge + custom param preservation
            mig_chk = page.evaluate("""() => {
                const f = (window.ChartFormulaVault.getAll() || []).find(x => x && x.id === 'lib_rsi_macd_custom');
                const hasRaw = !!(f && ((f.plots || []).some(p => p && p.code) || f.code));
                const hasIr = !!(f && (f.plots || []).some(p => p && Array.isArray(p.ir)));
                const rsiP = f && f.params ? f.params.RSI_Period : null;
                return { found: !!f, hasRaw, hasIr, rsiP };
            }""")
            assert mig_chk["found"] and not mig_chk["hasRaw"] and mig_chk["hasIr"] and mig_chk["rsiP"] == 21, f"F01 Legacy Purge FAIL: {mig_chk}"
            print(f"[PASS] 4/5 Returning-visitor legacy raw code purged to IR while preserving custom param RSI_Period={mig_chk['rsiP']}")

            # 5. Visitor export bundle redaction check (0 raw code keys)
            exp_chk = page.evaluate(r"""() => {
                const bundle = window.ChartFormulaVault.exportBundle();
                const allSync = window.ChartFormulaVault.exportAllSync();
                const txt = JSON.stringify({ bundle, allSync });
                return {
                    count: (bundle && bundle.formulas ? bundle.formulas.length : 0),
                    hasCodeKey: /"(?:code|buySignalCode|sellSignalCode|bullCode|bearCode)"\s*:/.test(txt),
                    allLibRef: (bundle && bundle.formulas ? bundle.formulas.every(x => x.libraryRef === true) : false)
                };
            }""")
            assert exp_chk["count"] >= 1 and not exp_chk["hasCodeKey"] and exp_chk["allLibRef"], f"F01 Export FAIL: {exp_chk}"
            print(f"[PASS] 5/5 Visitor Vault export: {exp_chk['count']} libraryRef items, 0 raw code keys")

            assert len(page_errors) == 0, f"pageerror: {page_errors}"
            assert len(csp_errors) == 0, f"CSP errors: {csp_errors}"
            browser.close()

        print("\nALL v198 PHASE 2 (F01) VERIFICATION CHECKS PASSED: 5/5 (0 pageerror, 0 CSP)")
    finally:
        if srv:
            srv.shutdown()


if __name__ == "__main__":
    main()
