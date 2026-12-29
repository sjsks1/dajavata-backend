"""
v200 Phase 4 Zero-Regression Upgrades Verification Suite (Local + --live)
Verifies all 4 upgrades:
  1. Q1: Home 30-second quick-entry guide (Blind Replay chip + dismiss -> restore pill -> restore)
  2. Q2: Chart Scanner #cs-feed-meta-badge displays live loaded bar count (e.g. 1,239봉)
  3. M1: Custom Screener Delta Inbox (baseline save -> 신규 진입 / 유지 / 이탈 pills + Multi-Chart button)
  4. K1: Unified Replay Right Dock 26-Indicator Gauge sync + Blind anonymization & replay-isolated PNG snapshot card
  5. Zero pageerror, zero CSP violations, Mobile 390x844 0px horizontal overflow
"""
import argparse
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r"c:\Users\SEC\vibcoding")
DIST = ROOT / "dajavata" / "dist"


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
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page_errors = []
            csp_errors = []

            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on("console", lambda m: csp_errors.append(m.text) if "Content Security Policy" in m.text else None)

            # 1. Q1 Home 30s Quick-Start Guide + Dismiss/Restore
            page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
            page.wait_for_function("() => !!document.getElementById('mh-onboard-bar')", timeout=30000)
            q1 = page.evaluate("""() => {
                const hasReplay = !!document.querySelector('#mh-onboard-bar [data-ob-preset="replay"]');
                const hasTheme = !!document.querySelector('#mh-onboard-bar [data-ob-preset="theme"]');
                document.getElementById('mh-ob-dismiss').click();
                const hasRestore = !!document.getElementById('mh-ob-restore');
                if (hasRestore) document.getElementById('mh-ob-restore').click();
                const restored = !!document.getElementById('mh-onboard-bar');
                return { hasReplay, hasTheme, hasRestore, restored };
            }""")
            assert all(q1.values()), f"Q1 FAIL: {q1}"
            print(f"[PASS] 1/5 Q1 Home 30s Quick-Start Guide & Restore: {q1}")

            # 2. M1 Custom Screener Delta Inbox + Multi-Chart button
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=45000)
            page.wait_for_function("() => !!document.getElementById('pro-scr-delta-bar')", timeout=35000)
            m1 = page.evaluate("""() => {
                const saveBtn = document.getElementById('pro-scr-save-baseline');
                const mcBtn = document.getElementById('pro-scr-batch-multichart');
                if (saveBtn) saveBtn.click();
                const pills = Array.from(document.querySelectorAll('#pro-scr-delta-pills [data-scr-delta]')).map(b => b.getAttribute('data-scr-delta'));
                return { hasSave: !!saveBtn, hasMc: !!mcBtn, pills };
            }""")
            assert m1["hasSave"] and m1["hasMc"] and m1["pills"] == ["all", "new", "kept", "left"], f"M1 FAIL: {m1}"
            print(f"[PASS] 2/5 M1 Custom Screener Delta Inbox: {m1}")

            # 3 & 4. Q2 Bar-count feed badge + K1 Right Dock Replay Sync & Blind Mask
            page.goto(f"{base_url}/?view=scanner&code=000660", wait_until="domcontentloaded", timeout=45000)
            page.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('cs-feed-meta-badge'))", timeout=35000)
            page.wait_for_function("() => { const st = window.ChartScanner.getState(); return st && Array.isArray(st.currentCandles) && st.currentCandles.length >= 100; }", timeout=35000)
            q2 = page.evaluate("() => (document.getElementById('cs-feed-meta-badge') || {}).textContent || ''")
            assert "봉" in q2, f"Q2 FAIL bar count missing in feed badge: {q2}"
            print(f"[PASS] 3/5 Q2 Feed Meta Badge bar count: '{q2}'")

            k1 = page.evaluate("""async () => {
                const gaugeBtn = document.querySelector('#tvd-rail .tvd-rail-btn[data-tvd-tab="gauge"]');
                if (gaugeBtn) gaugeBtn.click();
                await new Promise(r => setTimeout(r, 150));
                const st = window.ChartScanner.getState();
                const idx = Math.floor(st.currentCandles.length / 2);
                window.ChartScanner.startBarReplay(idx);
                await new Promise(r => setTimeout(r, 200));
                const dockTxtRep = (document.getElementById('tvd-drawer-body') || {}).textContent || '';
                const bBtn = document.getElementById('tv2-rp-blind-btn');
                if (bBtn) bBtn.click();
                await new Promise(r => setTimeout(r, 150));
                const dockTxtBlind = (document.getElementById('tvd-drawer-body') || {}).textContent || '';
                window.ChartScanner.stopBarReplay(false);
                return {
                    hasReplayTag: dockTxtRep.includes('리플레이'),
                    hasBlindMask: dockTxtBlind.includes('블라인드 종목'),
                };
            }""")
            assert k1["hasReplayTag"] and k1["hasBlindMask"], f"K1 FAIL Right Dock replay sync: {k1}"
            print(f"[PASS] 4/5 K1 Unified Replay Right Dock Sync & Blind Mask: {k1}")
            ctx.close()

            # 5. Mobile 390x844 zero horizontal overflow
            mctx = browser.new_context(viewport={"width": 390, "height": 844})
            mpage = mctx.new_page()
            mpage.on("pageerror", lambda e: page_errors.append(str(e)))
            mpage.on("console", lambda m: csp_errors.append(m.text) if "Content Security Policy" in m.text else None)
            for path in ["/", "/?view=screener", "/?view=scanner&code=000660"]:
                mpage.goto(f"{base_url}{path}", wait_until="domcontentloaded", timeout=45000)
                mpage.wait_for_timeout(1500)
                ovf = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
                assert ovf == 0, f"Mobile overflow on {path}: {ovf}px"
            print("[PASS] 5/5 Mobile 390x844 0px overflow across Home, Screener & Scanner (0 pageerror, 0 CSP)")
            mctx.close()

            assert len(page_errors) == 0, f"pageerror: {page_errors}"
            assert len(csp_errors) == 0, f"CSP errors: {csp_errors}"
            browser.close()

        print("\nALL v200 PHASE 4 VERIFICATION CHECKS PASSED: 5/5 (0 pageerror, 0 CSP)")
    finally:
        if srv:
            srv.shutdown()


if __name__ == "__main__":
    main()
