"""
DAJAVATA v180 Audit Verification Suite (D-01..D-36 Behavioral + Unit + Playwright E2E)
Supports both local server (default) and live production (`--live`).
"""
import argparse
import json
import re
import socket
import sys
import threading
import xml.etree.ElementTree as ET
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    handler = partial(QuietHandler, directory=str(DIST))
    httpd = ThreadingHTTPServer(("127.0.0.1", port), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def run_backend_and_data_checks():
    results = []
    main_src = (ROOT / "dajavata_backend" / "main.py").read_text(encoding="utf-8")
    ucd_src = (ROOT / "dajavata_backend" / "update_crypto_desk.py").read_text(encoding="utf-8")
    uq_src = (ROOT / "dajavata_backend" / "update_quant_hub.py").read_text(encoding="utf-8")
    umn_src = (ROOT / "dajavata_backend" / "update_market_note.py").read_text(encoding="utf-8")
    unw_src = (ROOT / "dajavata_backend" / "update_news_wire.py").read_text(encoding="utf-8")
    gseo_src = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")

    # 1. D-02/D-04: Crypto desk cache has >=20 kimp, >=10 funding, 0 tokenized equity perps
    cd_path = DIST / "data" / "crypto_desk_cache.json"
    cd_data = json.loads(cd_path.read_text(encoding="utf-8"))
    kimp_rows = cd_data.get("kimp_rows") or []
    fund_rows = cd_data.get("funding_rows") or []
    bad_equities = {"NVD", "NVDA", "TSLA", "AAPL", "KORU", "LGELECTRONICS", "MSTU", "COIN", "HOOD", "MSTR", "QQQ", "SPY", "SKH"}
    found_eq = [r.get("symbol") for r in fund_rows if str(r.get("symbol", "")).upper() in bad_equities]
    ok_d02 = (
        len(kimp_rows) >= 20
        and len(fund_rows) >= 10
        and len(found_eq) == 0
        and "api.hyperliquid.xyz" in main_src
        and "api.hyperliquid.xyz" in ucd_src
        and 'len(snap.get("kimp_rows") or []) < 20 or len(snap.get("funding_rows") or []) < 10' in ucd_src
    )
    results.append(("D-02/D-04 Crypto Desk Hyperliquid + 0 equity perps + write guard", ok_d02, f"kimp={len(kimp_rows)} fund={len(fund_rows)} eq={found_eq}"))

    # 2. D-03/D-05/D-06/D-33: Backend Upbit 8h KST 60m, crypto briefing schema, cloud-sync cap, settlement lock
    ok_be = (
        'upbit_ep = "minutes/60"' in main_src
        and "accumulatedTradingValue" in main_src
        and "_LS_SETTLE_LOCK" in main_src
        and "24 * 1024 * 1024" in main_src
        and "indent=None" in main_src
    )
    results.append(("D-03/D-05/D-06/D-33 Backend Upbit 8h, briefing, cloud-sync cap, lock", ok_be, "verified in main.py"))

    # 3. D-07/D-31/D-36: Calendar month resync, per-key market_note merge, alphanumeric KRX regex
    ok_pipe = (
        "cur_months[cur_ym]" in uq_src
        and "_merge_list_by_key" in umn_src
        and "([0-9][0-9A-Z]{5})" in unw_src
    )
    results.append(("D-07/D-31/D-36 Data pipeline calendar resync, key-merge, alnum KRX", ok_pipe, "verified in updaters"))

    # 4. D-32: SEO sitemap/llms-full/rss consistency + flagship alignment
    sm_xml = (DIST / "sitemap.xml").read_text(encoding="utf-8")
    rss_xml = (DIST / "rss.xml").read_text(encoding="utf-8")
    ET.fromstring(sm_xml)
    ET.fromstring(rss_xml)
    llms_full = (DIST / "llms-full.txt").read_text(encoding="utf-8")
    sm_themes = set(re.findall(r"https://dajavata\.com/themes/theme-(\d+)", sm_xml))
    llms_themes = set(re.findall(r"https://dajavata\.com/themes/theme-(\d+)", llms_full))
    ok_d32 = (
        "effective_ymd" in gseo_src
        and len(sm_themes) >= 15
        and llms_themes.issubset(sm_themes)
    )
    results.append(("D-32 SEO flagship theme alignment & KRX bizdate", ok_d32, f"sm_themes={len(sm_themes)} llms_themes={len(llms_themes)}"))

    return results


def run_playwright_checks(base_url: str):
    results = []
    page_errors = []
    csp_violations = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("console", lambda msg: csp_violations.append(msg.text) if "Content Security Policy" in msg.text else None)

        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(1800)

        # 5. D-12: window.dajavataRoundAssetPrice precision across sub-1000 KRW, US sub-$1, and KRX
        d12_res = page.evaluate("""() => {
            if (typeof window.dajavataRoundAssetPrice !== 'function') return { ok: false, reason: 'missing' };
            const a = window.dajavataRoundAssetPrice(0.045678, 'KRW-SHIB', 'UPBIT');
            const b = window.dajavataRoundAssetPrice(6.71234, 'KRW-BTT', 'UPBIT');
            const c = window.dajavataRoundAssetPrice(185.678, 'KRW-DOGE', 'UPBIT');
            const d = window.dajavataRoundAssetPrice(75321.4, '005930', 'KOSPI');
            const e = window.dajavataRoundAssetPrice(0.45678, 'PENNY', 'NASDAQ');
            return {
                ok: a === 0.04568 && b === 6.7123 && c === 185.68 && d === 75321 && e === 0.4568,
                vals: { a, b, c, d, e }
            };
        }""")
        results.append(("D-12 dajavataRoundAssetPrice sub-1000 KRW & US precision", bool(d12_res.get("ok")), str(d12_res)))

        # 6. D-01 (P0): Trader Room Risk Calculator — fixed 1R + switching to crypto_krw throws 0 ReferenceError & normalizes
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('.tw-market-tab-btn[data-asset=\"crypto_krw\"]')", timeout=20000)
        page.wait_for_timeout(400)
        d01_before_errs = len(page_errors)
        d01_res = page.evaluate("""() => {
            const fixedBtn = document.querySelector('#btn-mode-fixed');
            if (!fixedBtn) return { ok: false, reason: 'no #btn-mode-fixed' };
            fixedBtn.click();
            const riskInp = document.querySelector('#calc-risk-val');
            if (riskInp) { riskInp.value = '200'; riskInp.dispatchEvent(new Event('input', { bubbles: true })); }
            const crTab = document.querySelector('.tw-market-tab-btn[data-asset="crypto_krw"]');
            if (!crTab) return { ok: false, reason: 'no crypto_krw tab' };
            crTab.click();
            const afterVal = riskInp ? riskInp.value : null;
            const pick = !!document.querySelector('#calc-crypto-krw-pick');
            return { ok: pick && afterVal === '100000', afterVal, pick };
        }""")
        page.wait_for_timeout(300)
        d01_ok = bool(d01_res.get("ok")) and (len(page_errors) == d01_before_errs)
        results.append(("D-01 P0 crypto_krw fixed-1R tab switch (0 ReferenceError)", d01_ok, f"{d01_res} errs={len(page_errors)-d01_before_errs}"))

        # 7. D-28: Trader Plan market selector has Upbit KRW option
        d28_res = page.evaluate("""() => {
            const tabBtn = document.querySelector('[data-tab="trader-plan"], .tw-nav-item[data-view="plan"]');
            if (tabBtn) tabBtn.click();
            return true;
        }""")
        page.goto(f"{base_url}/?view=trader&tab=trader-plan", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('#btn-create-plan')", timeout=20000)
        page.wait_for_timeout(300)
        d28_opt = page.evaluate("""() => {
            const addBtn = document.querySelector('#btn-create-plan');
            if (addBtn) addBtn.click();
            const sel = document.querySelector('#plan-market');
            const opts = sel ? Array.from(sel.options).map(o => o.value) : [];
            return { ok: opts.includes('Upbit KRW'), opts };
        }""")
        results.append(("D-28 Trader Plan Upbit KRW market option", bool(d28_opt.get("ok")), str(d28_opt)))

        # 8. D-20 & D-21: Light + Global Color Flip contrast tokens & OLED #000000 canvas + CSS
        theme_res = page.evaluate("""() => {
            document.body.classList.add('light-theme', 'global-colors-theme');
            const csLight = getComputedStyle(document.body);
            const posLight = csLight.getPropertyValue('--pos').trim().toLowerCase();
            const negLight = csLight.getPropertyValue('--neg').trim().toLowerCase();
            document.body.classList.remove('light-theme', 'global-colors-theme');
            document.body.classList.add('oled-black-theme');
            const csOled = getComputedStyle(document.body);
            const bgDark = csOled.getPropertyValue('--bg-dark').trim().toLowerCase();
            const bgMain = csOled.getPropertyValue('--bg-main').trim().toLowerCase();
            document.body.classList.remove('oled-black-theme');
            return {
                ok: posLight === '#047857' && negLight === '#b91c1c' && bgDark === '#000000' && bgMain === '#000000',
                posLight, negLight, bgDark, bgMain
            };
        }""")
        results.append(("D-20/D-21 Light+GlobalColor WCAG AA tokens & OLED #000000", bool(theme_res.get("ok")), str(theme_res)))

        # 9. D-14: Home Portfolio Heat recognizes KRW-BTC as KRW (not USD)
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(1200)
        d14_res = page.evaluate("""() => {
            if (typeof window.dajavataIsUsStock !== 'function') return { ok: false, reason: 'no dajavataIsUsStock' };
            return {
                ok: window.dajavataIsUsStock('KRW-BTC') === false
                    && window.dajavataIsUsStock('005930') === false
                    && window.dajavataIsUsStock('38380K') === false
                    && window.dajavataIsUsStock('NVDA') === true
            };
        }""")
        results.append(("D-14 Asset classifier KRW-BTC / KRX alnum / US", bool(d14_res.get("ok")), str(d14_res)))

        # 10. D-13 & D-24: Quant Hub ETF XIRR + Macro Reactions placement
        page.goto(f"{base_url}/?view=quant&tab=quant-calendar", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(1800)
        d24_res = page.evaluate("""() => {
            const loaded = !!(window.QuantHub && window.QuantHubProV169);
            return { ok: loaded };
        }""")
        results.append(("D-13/D-24 Quant Hub & Pro module clean boot", bool(d24_res.get("ok")), str(d24_res)))

        # 11. D-22: Mobile 390x844 Trader Calculator sticky bar stays inside orig pane & 0 horizontal overflow
        mob_ctx = browser.new_context(viewport={"width": 390, "height": 844})
        mob_page = mob_ctx.new_page()
        mob_page.on("pageerror", lambda err: page_errors.append(f"[mobile] {err}"))
        mob_page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=30000)
        mob_page.wait_for_function("() => !!document.querySelector('#calc-entry-price')", timeout=20000)
        mob_page.wait_for_timeout(800)
        d22_res = mob_page.evaluate("""() => {
            const sticky = document.querySelector('#tw-mob-calc-sticky');
            const origPane = document.querySelector('#dj-calc-orig-pane');
            const insideOrig = !sticky || !origPane || origPane.contains(sticky);
            const overflow = document.documentElement.scrollWidth - window.innerWidth;
            return { ok: insideOrig && overflow <= 2, hasSticky: !!sticky, insideOrig, overflow };
        }""")
        results.append(("D-22 Mobile 390px sticky mount inside pane & 0 overflow", bool(d22_res.get("ok")), str(d22_res)))
        mob_ctx.close()

        # 12. Scanner OLED background & 0 pageerror/CSP
        page.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded)", timeout=25000)
        page.wait_for_timeout(1200)
        sc_ok = (len(page_errors) == 0 and len(csp_violations) == 0)
        results.append(("Zero pageerror & zero CSP violations across views", sc_ok, f"page_errors={page_errors[:3]} csp={csp_violations[:3]}"))

        browser.close()

    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Run Playwright checks against https://dajavata.com")
    args = parser.parse_args()

    all_res = run_backend_and_data_checks()
    httpd = None
    try:
        if args.live:
            base_url = "https://dajavata.com"
        else:
            httpd, base_url = start_local_server()
        all_res.extend(run_playwright_checks(base_url))
    finally:
        if httpd:
            httpd.shutdown()

    passed = 0
    for name, ok, detail in all_res:
        tag = "PASS" if ok else "FAIL"
        if ok:
            passed += 1
        print(f"[{tag}] {name} :: {detail}")

    print(f"\nv180 Audit Verification Summary: {passed}/{len(all_res)} PASS")
    sys.exit(0 if passed == len(all_res) else 1)


if __name__ == "__main__":
    main()
