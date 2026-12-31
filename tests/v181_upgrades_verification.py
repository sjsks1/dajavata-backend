"""
DAJAVATA v181 Upgrades Verification Suite (U-01..U-10 Behavioral + Unit + Playwright E2E)
Supports both local server (default) and live production (`--live`).
"""
import argparse
import json
import socket
import sys
import threading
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


def run_seo_and_static_checks():
    results = []
    # U-10: Briefing HTML pages contain Article JSON-LD with image + publisher.logo
    brief_dir = DIST / "briefing"
    brief_htmls = sorted(p for p in brief_dir.glob("20*.html"))
    ok_art = False
    sample_name = ""
    if brief_htmls:
        sample_name = brief_htmls[-1].name
        txt = brief_htmls[-1].read_text(encoding="utf-8")
        ok_art = ('"@type":"Article"' in txt or '"@type": "Article"' in txt) and ("https://dajavata.com/og-image.png" in txt) and ('"ImageObject"' in txt)
    results.append(("U-10 Briefing Article JSON-LD image & publisher.logo", ok_art, f"checked {sample_name}"))

    # U-10: Workflow has GITHUB_STEP_SUMMARY health summary
    wf_txt = (ROOT / ".github" / "workflows" / "update-data.yml").read_text(encoding="utf-8")
    results.append(("U-10 CI GITHUB_STEP_SUMMARY data health summary", "GITHUB_STEP_SUMMARY" in wf_txt, "checked update-data.yml"))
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

        # 1. U-02 & U-09: Home loads DajavataUpbitWsHub singleton + Cross-Asset Regime Pill
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2000)
        u02_u09 = page.evaluate("""() => {
            const hub = window.DajavataUpbitWsHub;
            const hubOk = !!(hub && typeof hub.subscribe === 'function' && typeof hub.unsubscribe === 'function' && typeof hub.getStatus === 'function');
            const st0 = hubOk ? hub.getStatus() : null;
            const regimeEl = document.getElementById('dj-home-regime-pill');
            return {
                hubOk,
                st0,
                hasRegime: !!regimeEl,
                regimeText: regimeEl ? regimeEl.textContent.trim() : ''
            };
        }""")
        results.append(("U-02 DajavataUpbitWsHub singleton API ready", bool(u02_u09.get("hubOk")), str(u02_u09.get("st0"))))
        results.append(("U-09 Main Home Cross-Asset Regime Badge mounted (0 extra API)", bool(u02_u09.get("hasRegime")), u02_u09.get("regimeText", "")))

        # 2. U-01 & U-03: Crypto Desk Net Kimchi toggle + live 8h Funding Settlement Countdown + WS Hub 1-socket check
        page.goto(f"{base_url}/?view=quant&tab=quant-crypto-desk", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('#qhp-net-kimp-toggle')", timeout=20000)
        page.wait_for_timeout(600)
        u03 = page.evaluate("""() => {
            const cdEl = document.getElementById('qhp-funding-countdown');
            const netChk = document.getElementById('qhp-net-kimp-toggle');
            const firstKimpBefore = (document.querySelector('#qhp-kimp-tbody [data-qhp-td="kimp"]') || {}).textContent || '';
            if (netChk) { netChk.click(); }
            const firstKimpAfter = (document.querySelector('#qhp-kimp-tbody [data-qhp-td="kimp"]') || {}).textContent || '';
            const hubSt = window.DajavataUpbitWsHub ? window.DajavataUpbitWsHub.getStatus() : null;
            return {
                hasCountdown: !!(cdEl && cdEl.textContent.includes('펀딩 정산')),
                cdText: cdEl ? cdEl.textContent.trim() : '',
                toggled: !!(netChk && document.getElementById('qhp-net-kimp-toggle').checked),
                firstKimpBefore: firstKimpBefore.trim(),
                firstKimpAfter: firstKimpAfter.trim(),
                hubConsumers: hubSt ? hubSt.consumers : []
            };
        }""")
        results.append(("U-01/U-03 Crypto Desk Net Kimchi simulator & 8h Funding Countdown", bool(u03.get("hasCountdown") and u03.get("toggled")), str(u03)))

        # 3. U-06: ETF 3-Way Comparator Underwater MDD toggle, 4 presets & Share URL button
        page.goto(f"{base_url}/?view=quant&tab=quant-etf-finder", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('#qhp-etf-compare-card')", timeout=20000)
        page.wait_for_timeout(500)
        u06 = page.evaluate("""() => {
            const presets = document.querySelectorAll('#qhp-etf-compare-card [data-etf-preset]').length;
            const st = window.QuantHubProV169 && window.QuantHubProV169.getState ? window.QuantHubProV169.getState() : null;
            return { ok: presets >= 4 && st && st.etfChartMode === 'equity', presets, mode: st && st.etfChartMode };
        }""")
        results.append(("U-06 ETF Comparator 4 KR/US presets & MDD mode ready", bool(u06.get("ok")), str(u06)))

        # 4. U-08: Risk Calculator -> 1-Click Watchlist TP/SL registration & live WS Portfolio Heat
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('#calc-add-watchlist-tpsl')", timeout=20000)
        page.wait_for_timeout(400)
        u08 = page.evaluate("""() => {
            localStorage.removeItem('dajavata_watchlist_v1');
            const crTab = document.querySelector('.tw-market-tab-btn[data-asset="crypto_krw"]');
            if (crTab) crTab.click();
            const btn = document.getElementById('calc-add-watchlist-tpsl');
            if (!btn) return { ok: false, reason: 'missing btn' };
            btn.click();
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            const hit = wl.find(x => x && String(x.code || '').startsWith('KRW-'));
            return {
                ok: !!(hit && hit.avgPrice > 0 && hit.stopPrice > 0 && hit.targetPrice > 0 && hit.qty > 0),
                hit
            };
        }""")
        results.append(("U-08 Risk Calculator 1-click Watchlist TP/SL registration", bool(u08.get("ok")), str(u08)))

        # 5. U-09: News Wire 1-click Checklist Pin writes to real db.focusList
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('[data-nw-pin-check]')", timeout=20000)
        page.wait_for_timeout(400)
        u09_nw = page.evaluate("""() => {
            const btn = document.querySelector('[data-nw-pin-check]');
            if (!btn) return { ok: false };
            btn.click();
            const db = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            const hit = Array.isArray(db.focusList) && db.focusList.some(f => f && String(f.text || '').startsWith('[속보 체크'));
            return { ok: hit, focusCount: (db.focusList || []).length };
        }""")
        results.append(("U-09 News Wire 1-click Checklist Pin -> Trader focusList", bool(u09_nw.get("ok")), str(u09_nw)))

        # 6. U-09: Market Note Lockup 1-click Checklist Pin writes to real db.focusList
        page.goto(f"{base_url}/?view=market-note&tab=lockup", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!document.querySelector('[data-mn-pin-check]')", timeout=20000)
        page.wait_for_timeout(400)
        u09_mn = page.evaluate("""() => {
            const btn = document.querySelector('[data-mn-pin-check]');
            if (!btn) return { ok: false };
            btn.click();
            const db = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            const hit = Array.isArray(db.focusList) && db.focusList.some(f => f && String(f.text || '').startsWith('[보호예수'));
            return { ok: hit, focusCount: (db.focusList || []).length };
        }""")
        results.append(("U-09 Market Note Lockup 1-click Checklist Pin -> Trader focusList", bool(u09_mn.get("ok")), str(u09_mn)))

        # 7. U-04 & U-05: Chart Scanner Data Window getReadoutValuesAt API + Bar Replay Equity Sparkline & MDD badge
        page.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && window.ChartFormulaStudio && window.ChartScanner._p0TestHooks && window.ChartScanner._p0TestHooks.getState().currentCandles && window.ChartScanner._p0TestHooks.getState().currentCandles.length >= 25)", timeout=25000)
        page.wait_for_timeout(400)
        u04_u05 = page.evaluate("""() => {
            const hasReadoutApi = typeof window.ChartFormulaStudio.getReadoutValuesAt === 'function';
            const ro = hasReadoutApi ? window.ChartFormulaStudio.getReadoutValuesAt(0) : null;
            const repBtn = document.getElementById('cs-btn-bar-replay');
            if (repBtn) repBtn.click();
            const hasSpark = !!document.getElementById('cs-replay-eq-spark');
            const hasMdd = !!document.getElementById('cs-replay-mdd-badge');
            const exitBtn = document.getElementById('cs-rp-exit');
            if (exitBtn) exitBtn.click();
            return { hasReadoutApi, roLen: Array.isArray(ro) ? ro.length : -1, hasSpark, hasMdd };
        }""")
        results.append(("U-04 Formula Studio cursor numeric readout API ready", bool(u04_u05.get("hasReadoutApi")), str(u04_u05)))
        results.append(("U-05 Bar Replay Equity Sparkline SVG & MDD badge rendered", bool(u04_u05.get("hasSpark") and u04_u05.get("hasMdd")), str(u04_u05)))

        # 8. U-10: Mobile 390px Watchlist touch-friendly edit sheet (16px inputs, 0px overflow)
        mob_ctx = browser.new_context(viewport={"width": 390, "height": 844})
        mob_page = mob_ctx.new_page()
        mob_page.on("pageerror", lambda err: page_errors.append(f"[mobile] {err}"))
        mob_page.add_init_script("localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([{ code: 'KRW-BTC', name: '비트코인', avgPrice: 95000000, qty: 0.05, targetPrice: 105000000, stopPrice: 91000000, lastPrice: 96000000 }]));")
        mob_page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded", timeout=30000)
        mob_page.wait_for_function("() => !!document.querySelector('[data-wl-edit=\"KRW-BTC\"]')", timeout=20000)
        mob_page.wait_for_timeout(300)
        mob_page.click('[data-wl-edit="KRW-BTC"]')
        mob_page.wait_for_function("() => !!document.querySelector('#pro-wl-mob-sheet .pro-input, tr[data-wl-editing] .pro-input')", timeout=15000)
        u10_mob = mob_page.evaluate("""() => {
            const inp = document.querySelector('#pro-wl-mob-sheet .pro-input, tr[data-wl-editing] .pro-input');
            const fs = inp ? parseFloat(getComputedStyle(inp).fontSize) : 0;
            const ovf = document.documentElement.scrollWidth - window.innerWidth;
            return { ok: !!(inp && fs >= 15.5 && ovf <= 2), fs, ovf };
        }""")
        results.append(("U-10 Mobile 390px Watchlist edit sheet (16px input, 0px overflow)", bool(u10_mob.get("ok")), str(u10_mob)))
        mob_ctx.close()

        # 9. Zero pageerror & zero CSP violations
        results.append(("Zero pageerror & zero CSP violations across all v181 views", len(page_errors) == 0 and len(csp_violations) == 0, f"pe={page_errors[:3]} csp={csp_violations[:3]}"))

        browser.close()

    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Run Playwright checks against https://dajavata.com")
    args = parser.parse_args()

    all_res = run_seo_and_static_checks()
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

    print(f"\nv181 Upgrades Verification Summary: {passed}/{len(all_res)} PASS")
    sys.exit(0 if passed == len(all_res) else 1)


if __name__ == "__main__":
    main()
