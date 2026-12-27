"""
DAJAVATA v179 Stage 2 Zero-Regression Upgrades Verification Suite (U-01..U-12)
Supports both local server (default) and live production (`--live`).
"""
import argparse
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


def run_browser_checks(base_url: str):
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        # Desktop 1440x900
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        page_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.add_init_script("""
            window.__csp = [];
            document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ':' + e.blockedURI));
        """)

        # 1. U-01: Unified window.dajavataFormatAssetPrice across KR / US / Upbit sub-1000 / Ratio
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2200)
        u01 = page.evaluate("""() => {
            const fn = window.dajavataFormatAssetPrice;
            if (typeof fn !== 'function') return { ok: false };
            const kr = fn(72500, { code: '005930' });
            const us = fn(0.4567, { code: 'PENNY', isUs: true });
            const crMicro = fn(0.02512, { code: 'KRW-SHIB' });
            const crMid = fn(6.71, { code: 'KRW-BIGTIME' });
            const ratio = fn(1.23456, { isRatio: true });
            return {
                ok: kr === '72,500원' && us === '$0.4567' && crMicro === '0.02512원' && crMid === '6.7100원' && ratio === '1.2346',
                kr, us, crMicro, crMid, ratio
            };
        }""")
        results.append(("U-01 Unified window.dajavataFormatAssetPrice formatter", bool(u01.get("ok")), str(u01)))

        # 2. U-05 + U-10: Home BTC Kimchi live event update & Vault restore re-applies OLED/Global Color Flip
        u05_10 = page.evaluate("""() => {
            window.dispatchEvent(new CustomEvent('dajavata:crypto-kimp-updated', { detail: { btcKimp: 3.45, usdtKrw: 1350, ts: Date.now() } }));
            const pill = document.getElementById('dj-home-kimp-pill');
            const pillTxt = pill ? pill.innerText : '';
            const prev = localStorage.getItem('dajavata_workspace_prefs_v1');
            localStorage.setItem('dajavata_workspace_prefs_v1', JSON.stringify({ oledBlack: true, globalColors: true }));
            document.body.classList.remove('light-theme', 'oled-black-theme', 'global-colors-theme');
            window.dispatchEvent(new CustomEvent('dajavata:vault-restored'));
            const hasOled = document.body.classList.contains('oled-black-theme');
            const hasGlobal = document.body.classList.contains('global-colors-theme');
            if (prev === null) localStorage.removeItem('dajavata_workspace_prefs_v1');
            else localStorage.setItem('dajavata_workspace_prefs_v1', prev);
            document.body.classList.remove('oled-black-theme', 'global-colors-theme');
            return { ok: pillTxt.includes('+3.45%') && hasOled && hasGlobal, pillTxt, hasOled, hasGlobal };
        }""")
        results.append(("U-05/U-10 Home BTC Kimp live event sync & Vault restore theme sync", bool(u05_10.get("ok")), str(u05_10)))

        # 3. U-04: Crypto Desk table has in-place data-qhp-td cells
        page.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2800)
        u04 = page.evaluate("""() => {
            const upCells = document.querySelectorAll('#qhp-kimp-tbody [data-qhp-td="upbit"]').length;
            const kpCells = document.querySelectorAll('#qhp-kimp-tbody [data-qhp-td="kimp"]').length;
            return { ok: upCells >= 10 && kpCells >= 10, upCells, kpCells };
        }""")
        results.append(("U-04 Crypto Desk top-6 in-place table WS hooks", bool(u04.get("ok")), str(u04)))

        # 4. U-06: 3-ETF Comparator Enter-to-run & #1/#2 Chart Compare bridge button
        if "127.0.0.1" in base_url:
            import json as _json
            us_raw = _json.loads((DIST / "data" / "us_candles.json").read_text(encoding="utf-8"))
            us_map = us_raw.get("us") or us_raw
            def _mock_chart(route):
                u = route.request.url
                code = u.split("/api/chart/", 1)[1].split("?", 1)[0].upper()
                rows = (us_map.get(code) or {}).get("1D") or (us_map.get("SPY") or {}).get("1D") or (us_map.get("NVDA") or {}).get("1D") or []
                pis = [{"localDate": str(r.get("time") or r.get("date") or "").replace("-", ""), "closePrice": r.get("close")} for r in rows]
                route.fulfill(status=200, content_type="application/json", body=_json.dumps({"priceInfos": pis}))
            page.route("**/api/chart/**", _mock_chart)
        page.goto(f"{base_url}/?view=quant-etf-finder", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2600)
        u06 = page.evaluate("""async () => {
            const i0 = document.querySelector('#qhp-etf-compare-card [data-etf-t="0"]');
            const i1 = document.querySelector('#qhp-etf-compare-card [data-etf-t="1"]');
            const i2 = document.querySelector('#qhp-etf-compare-card [data-etf-t="2"]');
            if (!i0 || !i1 || !i2) return { ok: false, reason: 'no etf inputs' };
            i0.value = 'SPY'; i0.dispatchEvent(new Event('input', { bubbles: true }));
            i1.value = 'NVDA'; i1.dispatchEvent(new Event('input', { bubbles: true }));
            i2.value = 'AAPL'; i2.dispatchEvent(new Event('input', { bubbles: true }));
            const curSel = document.getElementById('qhp-etf-curr');
            if (curSel) { curSel.value = 'USD'; curSel.dispatchEvent(new Event('change', { bubbles: true })); }
            i0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            for (let i = 0; i < 30; i++) {
                await new Promise(r => setTimeout(r, 350));
                const btn = document.getElementById('qhp-etf-open-compare-btn');
                if (btn) return { ok: true, top1: btn.getAttribute('data-top1'), top2: btn.getAttribute('data-top2') };
            }
            return { ok: false, reason: 'compare bridge btn not rendered' };
        }""")
        if "127.0.0.1" in base_url:
            page.unroute("**/api/chart/**")
        results.append(("U-06 3-ETF Comparator Enter run & #1/#2 Chart Compare bridge", bool(u06.get("ok")), str(u06)))

        # 5. U-07 + U-12(desktop hidden): Risk Calculator Upbit tick-snap button snaps Entry/Stop/Target & sticky bar hidden on desktop
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2200)
        u07 = page.evaluate("""async () => {
            if (window.ensureTraderRoomLoaded) await window.ensureTraderRoomLoaded();
            window.TraderRoom.navigate('trader-calc', {
                assetType: 'crypto_krw',
                stockName: '비트코인',
                symbol: 'KRW-BTC',
                code: 'KRW-BTC',
                market: 'UPBIT',
                entryPrice: 100000420,
                stopPrice: 96000310,
                targetPrice: 108000120
            });
            await new Promise(r => setTimeout(r, 600));
            const snapBtn = document.getElementById('btn-snap-krx-ticks');
            const visible = snapBtn && getComputedStyle(snapBtn).display !== 'none';
            const label = snapBtn ? snapBtn.textContent.trim() : '';
            if (snapBtn) snapBtn.click();
            await new Promise(r => setTimeout(r, 200));
            const eVal = Number(document.getElementById('calc-entry-price')?.value || 0);
            const sVal = Number(document.getElementById('calc-stop-loss')?.value || 0);
            const tVal = Number(document.getElementById('calc-target-price')?.value || 0);
            const sticky = document.getElementById('tw-mob-calc-sticky');
            const stickyHiddenDesktop = !sticky || getComputedStyle(sticky).display === 'none';
            return {
                ok: visible && label.includes('업비트') && eVal === 100000000 && sVal === 96000000 && tVal === 108001000 && stickyHiddenDesktop,
                visible, label, eVal, sVal, tVal, stickyHiddenDesktop
            };
        }""")
        results.append(("U-07/U-12 Upbit tick-snap button & desktop sticky hidden", bool(u07.get("ok")), str(u07)))

        # 6. U-11: News Wire keyboard triage focus persistence & M quick read-toggle
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2400)
        u11 = page.evaluate("""() => {
            const hint = document.querySelector('.nw-kbd-hint');
            const cardsBefore = document.querySelectorAll('#nw-feed-list .nw-card').length;
            if (!cardsBefore) return { ok: false, reason: 'no cards' };
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
            const focused1 = document.querySelector('#nw-feed-list .nw-card.is-kbd-focus');
            const id1 = focused1 ? focused1.getAttribute('data-nw-card-id') : '';
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
            const card1 = id1 ? document.querySelector(`.nw-card[data-nw-card-id="${id1}"]`) : null;
            const markedRead = !!(card1 && card1.classList.contains('is-read'));
            const stillHasFocus = !!document.querySelector('#nw-feed-list .nw-card.is-kbd-focus');
            return { ok: !!(hint && hint.textContent.includes('M 읽음') && markedRead && stillHasFocus), markedRead, stillHasFocus };
        }""")
        results.append(("U-11 News Wire keyboard focus persistence & M read shortcut", bool(u11.get("ok")), str(u11)))

        # 7. U-02 + U-03 + U-09: Multi-Chart MTF consensus strip & drawings-changed event bus
        page.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(3000)
        u02_03_09 = page.evaluate("""async () => {
            let drawEvFired = false;
            window.addEventListener('dajavata:drawings-changed', () => { drawEvFired = true; }, { once: true });
            const api = window.ChartScanner && window.ChartScanner._workspaceApi;
            if (api && typeof api.persistAndRedrawDrawings === 'function') api.persistAndRedrawDrawings();
            if (window.ChartMultiChart && typeof window.ChartMultiChart.open === 'function') {
                window.ChartMultiChart.open({ layout: 4, source: 'mtf' });
                await new Promise(r => setTimeout(r, 1200));
            }
            const consEl = document.getElementById('cs-mc-mtf-consensus');
            const hasCons = !!consEl;
            if (window.ChartMultiChart && typeof window.ChartMultiChart.close === 'function') window.ChartMultiChart.close();
            return { ok: drawEvFired && hasCons, drawEvFired, hasCons, consText: consEl ? consEl.textContent : '' };
        }""")
        results.append(("U-03/U-09 Multi-Chart MTF consensus badge & drawings-changed event", bool(u02_03_09.get("ok")), str(u02_03_09)))

        # 8. Desktop zero pageerror & zero CSP
        csp_d = page.evaluate("() => window.__csp || []")
        results.append(("Desktop zero pageerror & zero CSP violations", len(page_errors) == 0 and len(csp_d) == 0, f"pe={page_errors[:2]} csp={csp_d[:2]}"))
        ctx.close()

        # 9. U-12 Mobile (390x844): Sticky Risk Calculator live summary bar visible with 0px overflow
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR")
        mpage = mctx.new_page()
        mpe = []
        mpage.on("pageerror", lambda e: mpe.append(str(e)))
        mpage.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=25000)
        mpage.wait_for_timeout(2400)
        u12_mob = mpage.evaluate("""() => {
            const bar = document.getElementById('tw-mob-calc-sticky');
            const cs = bar ? getComputedStyle(bar) : null;
            const ovf = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
            return {
                ok: !!(bar && cs && cs.display === 'flex' && ovf === 0 && bar.innerText.includes('1R')),
                display: cs ? cs.display : 'missing',
                ovf,
                text: bar ? bar.innerText.replace(/\\s+/g, ' ').slice(0, 80) : ''
            };
        }""")
        results.append(("U-12 Mobile 390px sticky Risk Calculator summary bar & 0px overflow", bool(u12_mob.get("ok")) and len(mpe) == 0, str(u12_mob)))
        mctx.close()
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
        all_res = run_browser_checks(base_url)
    finally:
        if httpd:
            httpd.shutdown()

    passed = 0
    for name, ok, detail in all_res:
        tag = "PASS" if ok else "FAIL"
        if ok:
            passed += 1
        print(f"  [{tag}] {name} :: {detail}")

    print(f"\nV179_UPGRADES_VERIFICATION: {passed}/{len(all_res)} PASS ({'LIVE' if args.live else 'LOCAL'})")
    sys.exit(0 if passed == len(all_res) else 1)


if __name__ == "__main__":
    main()
