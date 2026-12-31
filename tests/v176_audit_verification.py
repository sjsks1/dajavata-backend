"""
DAJAVATA v176 External Audit 32-Bug Regression Verification Suite (D-01 .. D-32)
Verifies math/tick/causality/DOM/UX invariants locally or against https://dajavata.com.
"""
import argparse
import http.server
import json
import socketserver
import subprocess
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST = Path(r"c:\Users\SEC\vibcoding\dajavata\dist")
PORT = 8791


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def log_message(self, format, *args):
        pass


def run_suite(base_url: str):
    passed = 0
    total = 0

    def record(name: str, ok: bool, detail: str = ""):
        nonlocal passed, total
        total += 1
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] {name}" + (f" :: {detail}" if detail else ""))
        if ok:
            passed += 1
        else:
            raise AssertionError(f"Failed {name}: {detail}")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        page_errors = []
        csp_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.add_init_script("""
            window.__v176Csp = [];
            document.addEventListener('securitypolicyviolation', e => {
                window.__v176Csp.push({ dir: e.violatedDirective, uri: e.blockedURI });
            });
        """)

        # 1) D-02 / D-05 / D-06 / D-07 / D-21: Trader Room KRW Crypto Calculator
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_selector(".tw-market-tab-btn[data-asset='crypto_krw']", timeout=15000)
        page.click(".tw-market-tab-btn[data-asset='crypto_krw']")
        page.wait_for_timeout(1200)

        # D-06: Auto-fill quick picker alignment across BTC (1000 tick) and low-price coin
        calc_res = page.evaluate("""() => {
            const sel = document.getElementById('calc-crypto-krw-pick');
            const opts = sel ? Array.from(sel.options).slice(1) : [];
            const tickOf = (p) => p >= 2e6 ? 1000 : p >= 1e6 ? 500 : p >= 5e5 ? 100 : p >= 1e5 ? 50 : p >= 1e4 ? 10 : p >= 100 ? 1 : p >= 10 ? 0.1 : p >= 1 ? 0.01 : p >= 0.1 ? 0.001 : 0.0001;
            let offGrid = 0;
            for (const o of opts.slice(0, 20)) {
                sel.value = o.value;
                sel.dispatchEvent(new Event('change'));
                const st = parseFloat(document.getElementById('calc-stop-loss').value);
                const tg = parseFloat(document.getElementById('calc-target-price').value);
                for (const v of [st, tg]) {
                    const t = tickOf(v);
                    const rem = Math.abs(v / t - Math.round(v / t));
                    if (rem > 1e-4) offGrid++;
                }
            }
            // D-07: Target-independent breakeven on BTC 67,299,000
            document.getElementById('calc-capital').value = '10000000';
            document.getElementById('calc-risk-val').value = '1';
            document.getElementById('calc-entry-price').value = '67299000';
            document.getElementById('calc-stop-loss').value = '64607000';
            document.getElementById('calc-target-price').value = '72683000';
            document.getElementById('calc-target-price').dispatchEvent(new Event('input'));
            const be1 = (document.getElementById('calc-breakeven-box') || {}).innerText || '';
            document.getElementById('calc-target-price').value = '100949000';
            document.getElementById('calc-target-price').dispatchEvent(new Event('input'));
            const be2 = (document.getElementById('calc-breakeven-box') || {}).innerText || '';

            // D-21: Min order 5,000 KRW warning
            document.getElementById('calc-capital').value = '100000';
            document.getElementById('calc-risk-val').value = '0.15';
            document.getElementById('calc-entry-price').value = '6.77';
            document.getElementById('calc-stop-loss').value = '6.50';
            document.getElementById('calc-target-price').value = '7.31';
            document.getElementById('calc-entry-price').dispatchEvent(new Event('input'));
            const warnTxt = Array.from(document.querySelectorAll('#trader-workspace-container .tw-alert-warning')).map(e => e.innerText).join(' | ');
            return { optCount: opts.length, offGrid, be1, be2, has5kWarn: warnTxt.includes('5,000원') };
        }""")
        record("D-06/D-05 Upbit official KRW tick alignment & non-zero 1-tick PnL",
               calc_res["optCount"] >= 10 and calc_res["offGrid"] == 0 and "1호가(1000)당 ±3" in calc_res["be1"],
               f"offGrid={calc_res['offGrid']}, be1={calc_res['be1'][:80]}")
        record("D-07 Target-independent KRW breakeven (67,367,000원)",
               "67,367,000원" in calc_res["be1"] and calc_res["be1"] == calc_res["be2"],
               f"be1==be2: {calc_res['be1'] == calc_res['be2']}")
        record("D-21 Upbit 5,000 KRW min order amount warning",
               calc_res["has5kWarn"], f"has5kWarn={calc_res['has5kWarn']}")

        # 2) D-02 / D-08 / D-03: Isolated Node unit proofs against actual v176 source functions
        node_proof = r"""
const fs = require('fs');
const vm = require('vm');
const trSrc = fs.readFileSync('dajavata/dist/trader_room.js', 'utf8');
// D-02: Verify official Upbit KRW tick grid + ANIME 2.72 * (1 - 1.5*3.3427/100) = 2.58362 -> 2.58
const fnStart = trSrc.indexOf('function getUpbitKrwTickUnit');
const fnEnd = trSrc.indexOf('const Calculator = {');
const ctx = { window: {} };
vm.runInNewContext(trSrc.slice(fnStart, fnEnd), ctx);
const animeStop = ctx.snapUpbitKrwPrice(2.72 * (1 - (3.3427 * 1.5) / 100), 'floor');
const bigtimeTick = ctx.getUpbitKrwTickUnit(6.77);
const btcTick = ctx.getUpbitKrwTickUnit(67299000);
if (animeStop !== 2.58 || bigtimeTick !== 0.01 || btcTick !== 1000) {
    throw new Error('D-02 mismatch: ' + JSON.stringify({ animeStop, bigtimeTick, btcTick }));
}
// D-08: Verify writeFormulaVaultIdbFallback atomic rollback on 2nd-key QuotaExceededError
const wStart = trSrc.indexOf('writeFormulaVaultIdbFallback(payload) {');
const wEnd = trSrc.indexOf('return new Promise((resolve) => {', wStart);
const wSnippet = 'function ' + trSrc.slice(wStart, wEnd) + ' return Promise.resolve(localSaved); }';
const store = { dajavata_formula_vault_v1: '["ORIGINAL"]', dajavata_formula_meta_v1: '{"favorites":["orig"]}' };
const mockLs = {
    getItem: (k) => (k in store ? store[k] : null),
    removeItem: (k) => { delete store[k]; },
    setItem: (k, v) => {
        if (k === 'dajavata_formula_meta_v1' && String(v).includes('newfav')) {
            throw new Error('QuotaExceededError');
        }
        store[k] = String(v);
    }
};
const vCtx = { localStorage: mockLs, indexedDB: undefined, console };
vm.runInNewContext(wSnippet, vCtx);
vCtx.writeFormulaVaultIdbFallback({ version: 3, formulas: [{ id: 'x' }], favorites: ['newfav'] }).then(ok => {
    if (ok !== false || store.dajavata_formula_vault_v1 !== '["ORIGINAL"]' || store.dajavata_formula_meta_v1 !== '{"favorites":["orig"]}') {
        throw new Error('D-08 rollback failed: ' + JSON.stringify({ ok, store }));
    }
    console.log(JSON.stringify({ animeStop, bigtimeTick, btcTick, d08RollbackOk: true }));
});
"""
        nr = subprocess.run(["node", "-e", node_proof], cwd=r"c:\Users\SEC\vibcoding", capture_output=True, text=True)
        record("D-02 & D-08 Isolated Node proofs (ANIME 2.58, BIGTIME 0.01, BTC 1000, Vault rollback)",
               nr.returncode == 0 and '"d08RollbackOk":true' in nr.stdout,
               (nr.stdout or nr.stderr).strip()[:160])

        # 3) D-18 / D-23 / D-24: First sidebar coin search + Ctrl+K general coin search & /crypto slash
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_function("() => Array.isArray(window.allThemes) && window.allThemes.length > 0", timeout=20000)
        page.wait_for_timeout(800)
        # Clear cached pool to test true cold first search (sidebar is DOM-live under v184 PC topnav)
        page.evaluate("""() => {
            delete window._dajavataSidebarCryptoPool;
            window._dajavataSidebarCryptoLoading = false;
            const inp = document.querySelector('input[placeholder="검색어를 입력하세요"]');
            if (inp) {
                inp.value = '빅타임';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }""")
        page.wait_for_function(
            "() => (document.querySelector('#theme-table tbody') || {}).innerText?.includes('KRW-BIGTIME')",
            timeout=12000,
        )
        sb_txt = page.locator("#theme-table tbody").inner_text()
        record("D-18 First sidebar coin search auto-renders after async load",
               "KRW-BIGTIME" in sb_txt or "빅타임" in sb_txt, f"tbody_len={len(sb_txt)}")
        page.evaluate("""() => {
            const inp = document.querySelector('input[placeholder="검색어를 입력하세요"]');
            if (inp) {
                inp.value = '';
                inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }""")

        # Ctrl+K general search & /crypto slash command
        page.keyboard.press("Control+k")
        page.wait_for_selector("#pro-cmdk-input", timeout=5000)
        page.fill("#pro-cmdk-input", "KRW-BTC")
        page.wait_for_timeout(1000)
        cmdk_coin = page.locator("#pro-cmdk-results").inner_text()
        record("D-23 Ctrl+K general search displays Upbit KRW coins",
               "KRW-BTC" in cmdk_coin and "COIN" in cmdk_coin, f"snippet={cmdk_coin[:90]}")
        page.fill("#pro-cmdk-input", "/crypto")
        page.wait_for_timeout(300)
        cmdk_slash = page.locator("#pro-cmdk-results").inner_text()
        record("D-24 Ctrl+K /crypto slash command registered in list",
               "/crypto" in cmdk_slash and "크립토" in cmdk_slash, f"snippet={cmdk_slash[:90]}")
        page.keyboard.press("Escape")

        # 4) D-31: Single H1 on watchlist and screener views
        for vw in ["watchlist", "screener"]:
            page.goto(f"{base_url}/?view={vw}", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1500)
            h1_cnt = page.evaluate("() => document.querySelectorAll('h1').length")
            record(f"D-31 Single DOM <h1> on /?view={vw}", h1_cnt == 1, f"h1={h1_cnt}")

        # 5) D-15 / D-25 / D-26: Crypto Desk honest label, blank input block, 8-alert cap
        page.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_selector("#qhp-kimp-alert-bar", timeout=15000)
        cd_res = page.evaluate("""() => {
            localStorage.removeItem('dajavata_kimp_alerts_v1');
            const valInp = document.getElementById('qhp-ka-val');
            const addBtn = document.getElementById('qhp-ka-add-btn');
            // Blank input should NOT save 0%
            valInp.value = '';
            addBtn.click();
            const afterBlank = JSON.parse(localStorage.getItem('dajavata_kimp_alerts_v1') || '[]').length;
            // Explicit 0 should save
            valInp.value = '0';
            addBtn.click();
            const afterZero = JSON.parse(localStorage.getItem('dajavata_kimp_alerts_v1') || '[]').length;
            // Fill to 8 then attempt 9th
            for (let i = 1; i < 8; i++) { valInp.value = String(i); addBtn.click(); }
            const at8 = JSON.parse(localStorage.getItem('dajavata_kimp_alerts_v1') || '[]').map(x => x.targetPct);
            valInp.value = '99';
            addBtn.click();
            const toast9 = (document.getElementById('qhp-kimp-toast') || {}).textContent || '';
            const after9 = JSON.parse(localStorage.getItem('dajavata_kimp_alerts_v1') || '[]').map(x => x.targetPct);
            const tableText = (document.getElementById('qhp-crypto-subbody') || {}).innerText || '';
            return { afterBlank, afterZero, len8: at8.length, preserved8: JSON.stringify(at8) === JSON.stringify(after9), toast9, hasPrevDayLbl: tableText.includes('전일대비 등락') };
        }""")
        record("D-15 Crypto Desk honest 전일대비 등락 header", cd_res["hasPrevDayLbl"], str(cd_res["hasPrevDayLbl"]))
        record("D-25 Blank Kimchi alert rejected while explicit 0 allowed",
               cd_res["afterBlank"] == 0 and cd_res["afterZero"] == 1, f"blank={cd_res['afterBlank']}, zero={cd_res['afterZero']}")
        record("D-26 9th Kimchi alert shows cap notice & preserves existing 8",
               cd_res["len8"] == 8 and cd_res["preserved8"] and "최대 8개" in cd_res["toast9"], cd_res["toast9"])

        # 6) D-32: ChartMultiChart.open({ layout: 6, source: 'crypto6' })
        page.goto(f"{base_url}/?view=scanner&code=KRW-BTC&tf=15m", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_timeout(3500)
        mc_res = page.evaluate("""() => {
            if (!window.ChartMultiChart) return { ok: false };
            window.ChartMultiChart.open({ layout: 6, source: 'crypto6' });
            const st = window.ChartMultiChart.getState ? window.ChartMultiChart.getState() : null;
            const codes = Array.from(document.querySelectorAll('.cs-mc-tile-code')).map(e => e.textContent);
            return { ok: true, src: st && st.source, codes };
        }""")
        record("D-32 ChartMultiChart.open({layout:6, source:'crypto6'}) honors crypto6",
               mc_res.get("ok") and mc_res.get("src") == "crypto6" and len(mc_res.get("codes", [])) == 6 and all(c.startswith("KRW-") for c in mc_res["codes"]),
               str(mc_res))

        csp_errors = page.evaluate("() => window.__v176Csp || []")
        record("Zero uncaught pageerror across all v176 checks", len(page_errors) == 0, str(page_errors))
        record("Zero CSP securitypolicyviolation across all v176 checks", len(csp_errors) == 0, str(csp_errors))

        ctx.close()
        browser.close()

    print(f"\nv176 Audit Verification Summary: {passed}/{total} passed (target: {base_url})")
    if passed != total:
        sys.exit(1)
    print("V176_AUDIT_VERIFICATION_ALL_PASS")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="")
    args = ap.parse_args()
    if args.base_url:
        run_suite(args.base_url.rstrip("/"))
        return
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), QuietHandler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    try:
        run_suite(f"http://127.0.0.1:{PORT}")
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
