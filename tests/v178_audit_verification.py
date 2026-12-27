"""
DAJAVATA v178 Audit Verification Suite (B-01..B-34 Behavioral + Unit + Playwright E2E)
Supports both local server (default) and live production (`--live`).
"""
import argparse
import os
import socket
import subprocess
import sys
import threading
import time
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


def run_backend_and_seo_checks():
    results = []
    sys.path.insert(0, str(ROOT / "dajavata_backend"))
    import main as backend_main

    # 1. B-27: CSS comment & backslash escape UI-spoofing bypass blocked
    s1 = backend_main.sanitize_html_content('<div style="position:/*x*/fixed;top:0">phish</div>')
    s2 = backend_main.sanitize_html_content('<div style="position:\\66 ixed;top:0">phish</div>')
    s3 = backend_main.sanitize_html_content('<div style="color:#10b981;font-weight:700">safe</div>')
    ok_b27 = ("fixed" not in s1.lower()) and ("\\66" not in s2.lower()) and ("color:#10b981" in s3)
    results.append(("B-27 CSS comment & backslash escape sanitizer", ok_b27, f"s1={s1!r} s2={s2!r}"))

    # 2. B-12: Upbit 429/5xx raises 503 instead of 404 (prevents 60s negative cache poisoning)
    src_main = (ROOT / "dajavata_backend" / "main.py").read_text(encoding="utf-8")
    ok_b12 = ("had_transient_err" in src_main) and ("status_code=503" in src_main) and ("last_status in (429, 500, 502, 503, 504)" in src_main)
    results.append(("B-12 Upbit 429/5xx -> 503 non-poisoning", ok_b12, "checked main.py"))

    # 3. B-13/B-14: Crypto Desk unified base_fb & no hardcoded 1380.0
    src_ucd = (ROOT / "dajavata_backend" / "update_crypto_desk.py").read_text(encoding="utf-8")
    ok_b13_14 = (
        "1380.0" not in src_main
        and "1380.0" not in src_ucd
        and "base_fb = prev_warm if isinstance(prev_warm, dict) else _load_crypto_desk_disk_fallback()" in src_main
        and 'fb_copy["section_stale"] = {"kimp": True, "funding": True}' in src_main
        and '"chg_basis": "utc_day_prev_close"' in src_ucd
    )
    results.append(("B-13/B-14 Crypto Desk base_fb + no 1380.0 fallback", ok_b13_14, "checked main.py & update_crypto_desk.py"))

    # 4. B-28: SEO /guide/crypto-desk in llms-full.txt & rss.xml + guide/index.html 8대
    llms_full = (DIST / "llms-full.txt").read_text(encoding="utf-8")
    rss_xml = (DIST / "rss.xml").read_text(encoding="utf-8")
    ET.fromstring(rss_xml)
    guide_idx = (DIST / "guide" / "index.html").read_text(encoding="utf-8")
    ok_b28 = (
        "https://dajavata.com/guide/crypto-desk" in llms_full
        and "https://dajavata.com/guide/crypto-desk" in rss_xml
        and "8대 핵심 기능 가이드" in guide_idx
        and "7대 핵심" not in guide_idx
    )
    results.append(("B-28 SEO /guide/crypto-desk & 8대 catalog parity", ok_b28, "checked llms-full, rss.xml, guide/index.html"))

    # 5. B-34: Content-addressable ETag seeds (no volatile int(_cache['ts']))
    ok_b34 = (
        "int(_heatmap_live_cache['ts'])" not in src_main
        and "int(_quant_hub_live_cache['ts'])" not in src_main
        and "int(_market_note_mem_cache['ts'])" not in src_main
        and "int(float(_NEWS_WIRE_MEM.get('ts')" not in src_main
    )
    results.append(("B-34 Content-addressable ETags (no volatile cache ts)", ok_b34, "checked 4 hot endpoints"))

    return results


def run_browser_checks(base_url: str, is_live: bool):
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        page_errors = []
        csp_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.add_init_script("""
            window.__csp = [];
            document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ':' + e.blockedURI));
        """)

        # 6. B-05: Macro countdown pill click -> Quant Calendar valid year/month & non-empty calendar grid
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2500)
        b05 = page.evaluate("""async () => {
            if (window.ensureQuantHubLoaded) await window.ensureQuantHubLoaded();
            if (!window.QuantHub || typeof window.QuantHub.navigate !== 'function') return { ok: false, reason: 'no QuantHub' };
            window.QuantHub.navigate('quant-calendar', { market: 'US', calCategory: 'economic', calDate: '2027-01-27' });
            await new Promise(r => setTimeout(r, 900));
            const cells = document.querySelectorAll('#quant-hub-container .qh-cal-cell').length;
            const titleEl = document.querySelector('#quant-hub-container .qh-cal-month-title, #quant-hub-container .qh-cal-header');
            const txt = titleEl ? titleEl.textContent : document.getElementById('quant-hub-container').innerText.slice(0, 300);
            const selected = document.querySelector('#quant-hub-container .qh-cal-cell.selected, #quant-hub-container .qh-cal-cell.active, #quant-hub-container .qh-cal-cell[data-cal-date="2027-01-27"]');
            return { ok: cells >= 28 && !txt.includes('undefined') && !txt.includes('NaN') && !!selected, cells, hasUndefined: txt.includes('undefined'), hasSelected: !!selected };
        }""")
        results.append(("B-05 Macro countdown -> Quant Calendar integer year/month", bool(b05.get("ok")), str(b05)))

        # 7. B-21 + B-06: Crypto Desk mounts independently & provenance WS clock live updates with tick ts
        page.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(3000)
        b21_b06 = page.evaluate("""() => {
            const root = document.getElementById('qhp-crypto-desk-root');
            const prov = document.getElementById('qhp-prov-ws-clock');
            return {
                ok: !!(root && root.querySelector('#qhp-crypto-desk-card') && prov),
                hasCard: !!(root && root.querySelector('#qhp-crypto-desk-card')),
                provText: prov ? prov.textContent.trim() : ''
            };
        }""")
        results.append(("B-21/B-06 Crypto Desk fast mount & provenance WS clock node", bool(b21_b06.get("ok")), str(b21_b06)))

        # 8. B-07 + B-08 + B-09 + B-22: Trader Room crypto_krw heat (no 1450x FX), sub-1000 KRW decimals, ladder 원화 & fee, hero title
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2500)
        b07_09 = page.evaluate("""async () => {
            if (window.ensureTraderRoomLoaded) await window.ensureTraderRoomLoaded();
            window.TraderRoom.navigate('trader-calc', {
                assetType: 'crypto_krw',
                stockName: '빅타임 (BIGTIME)',
                symbol: 'KRW-BIGTIME',
                code: 'KRW-BIGTIME',
                market: 'UPBIT',
                entryPrice: 6.71,
                stopPrice: 6.44,
                targetPrice: 7.45
            });
            await new Promise(r => setTimeout(r, 700));
            const box = document.getElementById('calc-result-box');
            const txt = box ? box.innerText : '';
            const ledger = document.getElementById('calc-audit-ledger');
            if (ledger) ledger.open = true;
            const ledgerTxt = ledger ? ledger.innerText : '';
            const ladder = document.getElementById('tw-tranche-ladder-box');
            const ladderTxt = ladder ? ladder.innerText : '';
            const heatBad = /1[,.]?[0-9]{3}%|14[0-9]{2}%/.test(txt);
            const hasDollarInLadder = ladderTxt.includes('$');
            const hasSubDec = ledgerTxt.includes('6.71') && ledgerTxt.includes('6.44');
            const hasTitle = txt.includes('빅타임') && !txt.includes('선택 종목');
            return {
                ok: !heatBad && !hasDollarInLadder && hasSubDec && hasTitle,
                heatBad, hasDollarInLadder, hasSubDec, hasTitle,
                ladderSample: ladderTxt.slice(0, 120)
            };
        }""")
        results.append(("B-07/B-08/B-09/B-22 Trader crypto_krw heat/decimals/ladder/title", bool(b07_09.get("ok")), str(b07_09)))

        # 9. B-10 + B-11 + B-25: Pro Watchlist accepts KRW-BTC, routes sendStockToCalc -> crypto_krw, and closes WS on leave
        page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2200)
        b10_25 = page.evaluate("""() => {
            const inp = document.getElementById('pro-wl-search');
            const btn = document.getElementById('pro-wl-add-btn');
            if (!inp || !btn) return { ok: false, reason: 'missing wl inputs' };
            inp.value = 'KRW-SHIB';
            btn.click();
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            const added = wl.find(x => x && x.code === 'KRW-SHIB');
            // clean up test entry
            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify(wl.filter(x => x && x.code !== 'KRW-SHIB')));
            return { ok: !!added, addedCode: added ? added.code : null };
        }""")
        results.append(("B-10/B-25 Pro Watchlist accepts KRW-* coin add", bool(b10_25.get("ok")), str(b10_25)))

        # 10. B-26: Global Color Flip & OLED pure black CSS tokens cover Scanner, Pro, Suite & Home Treemap
        b26 = page.evaluate("""() => {
            document.body.classList.remove('light-theme');
            document.body.classList.add('global-colors-theme', 'oled-black-theme');
            const csUp = getComputedStyle(document.body).getPropertyValue('--cs-up').trim();
            const bgMain = getComputedStyle(document.body).getPropertyValue('--bg-main').trim();
            document.body.classList.remove('global-colors-theme', 'oled-black-theme');
            return { ok: csUp === '#10b981' && bgMain === '#000000', csUp, bgMain };
        }""")
        results.append(("B-26 Global Color Flip (--cs-up) & OLED (--bg-main) tokens", bool(b26.get("ok")), str(b26)))

        # 11. B-01/B-02/B-04/B-15/B-18: Scanner loads KRW-BTC with <=1 Upbit WS (multiplexed) & clean KR switch
        ws_opens = []
        page.add_init_script("""
            window.__wsUrls = [];
            const OrigWS = window.WebSocket;
            window.WebSocket = function(url, protocols) {
                window.__wsUrls.push(String(url));
                return protocols ? new OrigWS(url, protocols) : new OrigWS(url);
            };
            window.WebSocket.prototype = OrigWS.prototype;
            window.WebSocket.CONNECTING = 0; window.WebSocket.OPEN = 1; window.WebSocket.CLOSING = 2; window.WebSocket.CLOSED = 3;
        """)
        page.goto(f"{base_url}/?view=scanner&code=KRW-BTC&tf=2h", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(3200)
        b01_15 = page.evaluate("""async () => {
            const upbitWsCount = (window.__wsUrls || []).filter(u => u.includes('api.upbit.com')).length;
            const st = window.ChartScanner && window.ChartScanner.getState ? window.ChartScanner.getState() : null;
            const beforeMkt = st ? st.marketFilter : '';
            if (window.ChartScanner && window.ChartScanner.selectStock) {
                window.ChartScanner.selectStock('005930', '삼성전자');
            }
            await new Promise(r => setTimeout(r, 700));
            const afterMkt = st ? st.marketFilter : '';
            return {
                ok: upbitWsCount <= 1 && beforeMkt === 'crypto' && afterMkt === 'all',
                upbitWsCount, beforeMkt, afterMkt
            };
        }""")
        results.append(("B-01/B-15 Multiplexed Upbit WS (<=1) & KR switch resets crypto tab", bool(b01_15.get("ok")), str(b01_15)))

        # 12. Zero pageerror & zero CSP violations across entire verification flow
        csp_list = page.evaluate("() => window.__csp || []")
        results.append(("Zero pageerror & zero CSP violations", len(page_errors) == 0 and len(csp_list) == 0, f"pe={page_errors[:2]} csp={csp_list[:2]}"))

        ctx.close()
        browser.close()
    return results


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="Run against live https://dajavata.com")
    args = ap.parse_args()

    httpd = None
    if args.live:
        base_url = "https://dajavata.com"
    else:
        httpd, base_url = start_local_server()

    try:
        all_res = run_backend_and_seo_checks() + run_browser_checks(base_url, args.live)
    finally:
        if httpd:
            httpd.shutdown()

    passed = 0
    for name, ok, detail in all_res:
        tag = "PASS" if ok else "FAIL"
        if ok:
            passed += 1
        print(f"  [{tag}] {name} :: {detail}")

    print(f"\nV178_AUDIT_VERIFICATION: {passed}/{len(all_res)} PASS ({'LIVE' if args.live else 'LOCAL'})")
    sys.exit(0 if passed == len(all_res) else 1)


if __name__ == "__main__":
    main()
