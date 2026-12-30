"""v219 Phase 4B Track A/B/C Advanced Upgrades + Full-Site Regression Sweep."""
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def log_message(self, format, *args):
        pass


def start_local_server():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def run():
    live_url = os.environ.get("DAJAVATA_TEST_URL", "").rstrip("/")
    srv = None
    if live_url:
        base_url = live_url
    else:
        srv, base_url = start_local_server()

    results = []

    def check(name, cond, detail=""):
        results.append((name, bool(cond), detail))
        print(f"[{'PASS' if cond else 'FAIL'}] {name}" + (f" :: {detail}" if detail else ""))

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page_errors = []
        csp_errors = []
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("console", lambda msg: csp_errors.append(msg.text) if "Content Security Policy" in msg.text else None)

        # 1. Home: DajavataUserUniverse + Offline/Online Status Pill + Right Dock Alt+] & Memo Switcher
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2400)
        home_res = page.evaluate("""() => {
            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([{ code: '005930', name: '삼성전자' }]));
            localStorage.setItem('dajavata_stock_notes_v1', JSON.stringify({
                '005930': { name: '삼성전자', memo: '메모 A' },
                'NVDA': { name: 'NVIDIA', memo: '메모 B' }
            }));
            const hasUniv = !!(window.DajavataUserUniverse && window.DajavataUserUniverse.has('005930', ''));
            window.dispatchEvent(new Event('offline'));
            const pillOff = document.getElementById('dj-net-status-pill');
            const offShown = !!(pillOff && pillOff.classList.contains('is-offline') && pillOff.style.display !== 'none');
            window.dispatchEvent(new Event('online'));
            const onShown = !!(pillOff && pillOff.classList.contains('is-online'));
            // Test Alt+] Right Dock toggle & Memo stock switcher
            document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', altKey: true, bubbles: true }));
            const dockOpened = !!(window.DajavataRightDock && window.DajavataRightDock.getState().activeTab);
            if (window.DajavataRightDock) window.DajavataRightDock.openTab('notes');
            const memoSel = document.getElementById('tvd-memo-stock-sel');
            const optCount = memoSel ? memoSel.options.length : 0;
            if (window.DajavataRightDock) window.DajavataRightDock.close();
            return { hasUniv, offShown, onShown, dockOpened, optCount };
        }""")
        check("1. DajavataUserUniverse + Offline/Online Pill + Right Dock Alt+] & Memo Switcher", home_res["hasUniv"] and home_res["offShown"] and home_res["onShown"] and home_res["dockOpened"] and home_res["optCount"] >= 2, str(home_res))

        # 2. Scanner: Complete Blind Drill button + 6-Strategy Leaderboard (fresh v18!)
        page.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function(
            "() => !!(window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('tv2-btn-blind-drill') && document.getElementById('tv2-btn-strategy') && document.getElementById('cwp-ohlcv-legend') && document.getElementById('cwp-ohlcv-legend').textContent.includes('종'))",
            timeout=25000,
        )
        page.wait_for_timeout(500)
        sc_res = page.evaluate("""() => {
            const hasDrill = !!document.getElementById('tv2-btn-blind-drill');
            const stBtn = document.getElementById('tv2-btn-strategy');
            if (stBtn) stBtn.click();
            const bdBtn = document.getElementById('tv2-st-board-btn');
            if (bdBtn) bdBtn.click();
            const rows = document.querySelectorAll('#tv2-st-leaderboard .tv2-st-board-row').length;
            const cBtn = document.getElementById('tv2-strategy-close');
            if (cBtn) cBtn.click();
            return { hasDrill, hasBdBtn: !!bdBtn, rows };
        }""")
        check("2. Scanner Complete Blind Drill button + 6-Strategy Leaderboard (6 rows)", sc_res["hasDrill"] and sc_res["hasBdBtn"] and sc_res["rows"] == 6, str(sc_res))

        # 3. Quant Hub: Yield Curve Regime -> 3-ETF 1-Click button
        page.goto(f"{base_url}/?view=quant&tab=quant-money-flow", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(3200)
        yc_btn = page.evaluate("() => !!document.getElementById('qhp-yc-regime-etf-btn')")
        check("3. Quant Hub Yield Curve Regime -> 3-ETF 1-click preset button", yc_btn)

        # 4. Trader Room X-Ray: Transaction Cost Toggle
        page.goto(f"{base_url}/?view=trader&tab=trader-analytics", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2400)
        xr_res = page.evaluate("""() => {
            const tabBtn = document.querySelector('[data-atab="xray"]');
            if (tabBtn) tabBtn.click();
            return !!document.getElementById('dj-xray-fee-toggle');
        }""")
        check("4. Portfolio X-Ray rebalance transaction cost toggle present", xr_res)

        # 5. Market Note: K-Export Multi-Chart handoff button
        page.goto(f"{base_url}/?view=market-note&tab=customs", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2600)
        mn_mc_cnt = page.evaluate("() => document.querySelectorAll('[data-mn-hs-mc]').length")
        check("5. Market Note K-Export accelerating cards show Multi-Chart handoff button", mn_mc_cnt >= 1, f"buttons={mn_mc_cnt}")

        # 6. Multi-viewport & Multi-theme zero-regression check (QHD 2560x1440 single-line header + Mobile 360x800 + Light/OLED/Global-Flip)
        qctx = browser.new_context(viewport={"width": 2560, "height": 1440})
        qpage = qctx.new_page()
        qpage.on("pageerror", lambda err: page_errors.append(str(err)))
        qpage.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        qpage.wait_for_timeout(2000)
        qhd_ok = qpage.evaluate("""() => {
            const nav = document.getElementById('dj-topnav');
            const h = nav ? nav.getBoundingClientRect().height : 999;
            document.body.classList.add('light-theme', 'global-colors-theme');
            const ovLt = document.documentElement.scrollWidth - window.innerWidth;
            document.body.classList.remove('light-theme');
            document.body.classList.add('oled-black-theme');
            const ovOled = document.documentElement.scrollWidth - window.innerWidth;
            return { navH: Math.round(h), ovLt, ovOled };
        }""")
        qctx.close()
        check("6. QHD 2560x1440 1-line header + Light/Global-Flip/OLED zero overflow", qhd_ok["navH"] <= 60 and qhd_ok["ovLt"] <= 2 and qhd_ok["ovOled"] <= 2, str(qhd_ok))

        mctx = browser.new_context(viewport={"width": 360, "height": 800})
        mpage = mctx.new_page()
        mpage.on("pageerror", lambda err: page_errors.append(str(err)))
        mpage.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        mpage.wait_for_timeout(2000)
        mob_ov = mpage.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        mctx.close()
        check("7. Mobile 360x800 zero horizontal overflow", mob_ov <= 2, f"overflow={mob_ov}px")

        check("8. Zero pageerror & Zero CSP violations", len(page_errors) == 0 and len(csp_errors) == 0, f"pageerr={page_errors[:2]} csp={csp_errors[:2]}")
        browser.close()

    if srv:
        srv.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nv219 Phase 4B Verification: {passed}/{len(results)} PASS")
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run()
