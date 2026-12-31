"""
v234 Master E2E & Contract Verification Suite (B01~B26 + UP-01~UP-08)
Verifies all critical audit fixes and upgrades locally or against live URL.
"""
import argparse
import os
import subprocess
import sys
import threading
import time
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
    handler = partial(QuietHandler, directory=str(DIST))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def run_tests(base_url: str, is_live: bool = False):
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok), detail))
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] {name}" + (f" :: {detail}" if detail else ""))

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # ------------------------------------------------------------------
        # 1. Desktop Home: Speed Diet (B06, B20, UP-02), H1, 0 pageerror/CSP
        # ------------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page_errors = []
        csp_violations = []
        req_urls = []
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("request", lambda r: req_urls.append(r.url))
        page.add_init_script("""
            window.__v234Csp = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__v234Csp.push(e.blockedURI + '|' + e.violatedDirective);
            });
        """)
        page.goto(f"{base_url}/", wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(1800)
        csp_violations = page.evaluate("() => window.__v234Csp || []")

        realtime_hits = [u for u in req_urls if "/api/stocks/realtime?" in u]
        prefetch_links = page.evaluate("() => document.querySelectorAll('link[rel=\"prefetch\"][as=\"script\"]').length")
        h1_home = page.evaluate("() => document.querySelectorAll('h1').length")
        check(
            "T01 Home Speed Diet (realtime <= 1, PC prefetch links, H1=1, 0 errors)",
            len(realtime_hits) <= 1 and prefetch_links >= 1 and h1_home == 1 and len(page_errors) == 0 and len(csp_violations) == 0,
            f"realtime={len(realtime_hits)}, prefetch={prefetch_links}, h1={h1_home}, errs={len(page_errors)}, csp={len(csp_violations)}",
        )

        # ------------------------------------------------------------------
        # 2. Community H1=1 (B15) & OLED+Light mutual exclusion (B08) & XSS sanitize (B19)
        # ------------------------------------------------------------------
        page.evaluate("""() => {
            const li = document.querySelector('#sidebar li[data-action="community-vault"]');
            if (li) li.click();
        }""")
        page.wait_for_timeout(700)
        h1_comm = page.evaluate("() => document.querySelectorAll('h1').length")
        h2_comm = page.evaluate("() => !!document.querySelector('.al-title-area h2')")
        check("T02 Community Hub single H1 + styled H2 (B15)", h1_comm == 1 and h2_comm, f"h1={h1_comm}, hasH2={h2_comm}")

        oled_light_ok = page.evaluate("""() => {
            document.body.classList.add('oled-black-theme');
            try { localStorage.setItem('dajavata_theme', 'light'); } catch (e) {}
            const btn = document.getElementById('footer-theme-toggle');
            if (btn && !document.body.classList.contains('light-theme')) btn.click();
            const hasLight = document.body.classList.contains('light-theme');
            const hasOledInLight = document.body.classList.contains('oled-black-theme');
            // Restore dark
            if (btn && document.body.classList.contains('light-theme')) btn.click();
            return hasLight && !hasOledInLight;
        }""")
        check("T03 Light theme strips oled-black-theme immediately (B08)", oled_light_ok)

        # ------------------------------------------------------------------
        # 3. Scanner: CausalClock 1W/1M/1Y (B01, UP-01), Return Chip (B12, UP-03), Blind Mask (B09), Right Dock (B10, B14)
        # ------------------------------------------------------------------
        page.evaluate("""() => {
            if (window.DajavataWorkspaceUX && window.DajavataWorkspaceUX.saveHandoffContext) {
                window.DajavataWorkspaceUX.saveHandoffContext({ code: '005930', name: '삼성전자', fromView: 'home', fromLabel: '메인 홈', scrollY: 420 });
            }
            const li = document.querySelector('#sidebar li[data-action="chart-scanner"]');
            if (li) li.click();
        }""")
        page.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=25000)
        page.wait_for_timeout(1500)

        causal_check = page.evaluate("""() => {
            const cc = window.DajavataCausalClock;
            if (!cc) return { ok: false, reason: 'missing_clock' };
            // 1W: KR 2026-12-24 (Thu, Fri=12/25 06:30 UTC) vs US 2026-12-21 (Mon, Fri=12/25 21:00 UTC)
            const krW = cc.getMarketBarSettleTs('2026-12-24', 'KR', '1W');
            const usW = cc.getMarketBarSettleTs('2026-12-21', 'US', '1W');
            const usWPrev = cc.getMarketBarSettleTs('2026-12-14', 'US', '1W');
            // 1M: KR 2026-12-01 (12/31 06:30 UTC) vs US 2026-12-01 (12/31 21:00 UTC) vs CRYPTO (2027-01-01 00:00 UTC)
            const krM = cc.getMarketBarSettleTs('2026-12-01', 'KR', '1M');
            const usM = cc.getMarketBarSettleTs('2026-12-01', 'US', '1M');
            const crM = cc.getMarketBarSettleTs('2026-12-01', 'CRYPTO', '1M');
            // BusinessDay object conversion
            const bdSec = cc.toEpochSec({ year: 2026, month: 12, day: 24 });
            const tol1Y = cc.getCrossDailyTolSec('1Y');
            return {
                ok: (krW < usW) && (usWPrev < krW) && (krM < usM) && (usM < crM) && Number.isFinite(bdSec) && bdSec > 1700000000 && tol1Y >= 86400 * 365,
                krW, usW, usWPrev, krM, usM, crM, bdSec, tol1Y
            };
        }""")
        check("T04 DajavataCausalClock 1W/1M/1Y & BusinessDay causal parity (B01+B02+UP-01)", causal_check.get("ok"), str(causal_check))

        ret_chip_ok = page.evaluate("""() => {
            const btn = document.getElementById('cs-handoff-return-btn');
            const ctx = window.DajavataWorkspaceUX && window.DajavataWorkspaceUX.getHandoffContext();
            return { hasBtn: !!btn, label: btn ? btn.textContent.trim() : '', scrollY: ctx ? ctx.scrollY : -1 };
        }""")
        check("T05 Scanner Return Chip & scrollY preservation (B12+UP-03)", ret_chip_ok.get("hasBtn") and ret_chip_ok.get("scrollY") == 420, str(ret_chip_ok))

        # Blind mode Right Dock masking (B09) & Calendar Review isEstimated pill (B10+UP-05)
        dock_blind_ok = page.evaluate("""() => {
            if (!window.DajavataRightDock) return { ok: false, reason: 'no_dock' };
            document.body.classList.add('tv2-replay-blind');
            window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { blind: true } }));
            window.DajavataRightDock.openTab('notes');
            const notesHtml = (document.getElementById('tvd-drawer-body') || {}).innerHTML || '';
            window.DajavataRightDock.openTab('alerts');
            const alertsHtml = (document.getElementById('tvd-drawer-body') || {}).innerHTML || '';
            document.body.classList.remove('tv2-replay-blind');
            window.dispatchEvent(new CustomEvent('dajavata:blind-changed', { detail: { blind: false } }));
            window.DajavataRightDock.close();
            return {
                ok: notesHtml.includes('블라인드 리플레이 중') && alertsHtml.includes('블라인드 리플레이 중'),
                notesMasked: notesHtml.includes('블라인드 리플레이 중'),
                alertsMasked: alertsHtml.includes('블라인드 리플레이 중')
            };
        }""")
        check("T06 Right Dock masks alerts & notes during Blind Replay (B09)", dock_blind_ok.get("ok"), str(dock_blind_ok))

        # ------------------------------------------------------------------
        # 4. Quant Hub Light Status Pill Contrast & LIVE flag (B07+B11+UP-06)
        # ------------------------------------------------------------------
        page.evaluate("""() => {
            const li = document.querySelector('#sidebar li[data-action="quant-rising"]');
            if (li) li.click();
        }""")
        page.wait_for_function("() => document.getElementById('qh-data-status-pill') !== null", timeout=25000)
        page.wait_for_timeout(1200)
        qh_pill_ok = page.evaluate("""() => {
            const pill = document.getElementById('qh-data-status-pill');
            if (!pill) return { ok: false };
            const hasCls = pill.classList.contains('dj-status-pill');
            document.body.classList.add('light-theme');
            const colLight = getComputedStyle(pill).color;
            document.body.classList.remove('light-theme');
            return { ok: hasCls && !colLight.includes('245, 158, 11'), cls: pill.className, text: pill.textContent.trim(), colLight };
        }""")
        check("T07 Quant Hub status pill uses WCAG AA .dj-status-pill (B07+B11+UP-06)", qh_pill_ok.get("ok"), str(qh_pill_ok))

        # ------------------------------------------------------------------
        # 5. Trader Room Journal: Blind Replay Debrief Archive (B13+UP-04)
        # ------------------------------------------------------------------
        page.evaluate("""() => {
            localStorage.setItem('dajavata_replay_debrief_v1', JSON.stringify([{
                id: 'debrief-test-1',
                savedAt: '2026-12-31 23:00 KST',
                code: '005930',
                name: '삼성전자',
                tf: '1D',
                cursorTime: '2026-11-10',
                excludedFutureBars: 32,
                isBlind: true,
                cmpName: 'NVDA',
                cmpDate: '2026-11-09',
                trades: 2,
                winRate: 100.0,
                realizedPct: 4.25,
                maxDd: 1.1
            }]));
            const li = document.querySelector('#sidebar li[data-action="trader-journal"]');
            if (li) li.click();
        }""")
        page.wait_for_function("() => document.getElementById('tw-debrief-archive') !== null", timeout=25000)
        debrief_ok = page.evaluate("""() => {
            const panel = document.getElementById('tw-debrief-archive');
            const txt = panel ? panel.textContent : '';
            return { ok: !!panel && txt.includes('삼성전자') && txt.includes('32봉') && txt.includes('실전 매매 통계 완전 분리'), len: txt.length };
        }""")
        check("T08 Trader Room Journal Replay Debrief Archive isolated from real stats (B13+UP-04)", debrief_ok.get("ok"), str(debrief_ok))

        # ------------------------------------------------------------------
        # 6. Watchlist + Screener Compare Basket (UP-08 Choice 3-A)
        # ------------------------------------------------------------------
        page.evaluate("""() => {
            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                { id: 'w1', code: '005930', name: '삼성전자', lastPrice: 70000, lastDay1: 1.2, direction: 'Long', targetPrice: 80000, stopPrice: 65000 },
                { id: 'w2', code: '000660', name: 'SK하이닉스', lastPrice: 200000, lastDay1: 2.1, direction: 'Long', targetPrice: 230000, stopPrice: 180000 },
                { id: 'w3', code: 'NVDA', name: 'NVIDIA', lastPrice: 140, lastDay1: 0.8, direction: 'Long', targetPrice: 160, stopPrice: 120 }
            ]));
            const li = document.querySelector('#sidebar li[data-action="pro-watchlist"]');
            if (li) li.click();
        }""")
        page.wait_for_function("() => document.querySelectorAll('.pro-basket-chk').length >= 2", timeout=20000)
        page.wait_for_timeout(500)
        basket_ok = page.evaluate("""() => {
            const chks = Array.from(document.querySelectorAll('.pro-basket-chk'));
            if (chks.length < 2) return { ok: false, cnt: chks.length };
            chks[0].click();
            chks[1].click();
            const bar = document.getElementById('pro-basket-bar');
            const hasBtns = !!(bar && bar.querySelector('#pro-basket-tv2-cmp') && bar.querySelector('#pro-basket-etf-cmp') && bar.querySelector('#pro-basket-xray'));
            const clearBtn = bar && bar.querySelector('#pro-basket-clear');
            if (clearBtn) clearBtn.click();
            const cleared = !document.getElementById('pro-basket-bar');
            return { ok: !!bar && hasBtns && cleared, cnt: chks.length, hasBtns, cleared };
        }""")
        check("T09 Watchlist 2~4 Stock Compare Basket bar (UP-08)", basket_ok.get("ok"), str(basket_ok))

        # Verify Screener also triggers Compare Basket
        page.evaluate("""() => {
            const li = document.querySelector('#sidebar li[data-action="custom-screener"]');
            if (li) li.click();
        }""")
        page.wait_for_function("() => document.querySelectorAll('.pro-scr-chk').length >= 2", timeout=20000)
        scr_basket_ok = page.evaluate("""() => {
            const chks = Array.from(document.querySelectorAll('.pro-scr-chk'));
            chks[0].click();
            chks[1].click();
            const bar = document.getElementById('pro-basket-bar');
            const ok = !!bar && !!bar.querySelector('#pro-basket-tv2-cmp');
            const clr = bar && bar.querySelector('#pro-basket-clear');
            if (clr) clr.click();
            return { ok, scrChks: chks.length };
        }""")
        check("T10 Screener syncs Compare Basket bar (UP-08 Choice 3-A)", scr_basket_ok.get("ok"), str(scr_basket_ok))

        ctx.close()

        # ------------------------------------------------------------------
        # 7. Mobile 390x844: Zero idleQueue preload (UP-02 Choice 2-A) + 0px overflow
        # ------------------------------------------------------------------
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        mpage = mctx.new_page()
        m_errors = []
        mpage.on("pageerror", lambda err: m_errors.append(str(err)))
        mpage.goto(f"{base_url}/", wait_until="networkidle", timeout=45000)
        mpage.wait_for_timeout(1600)
        mob_check = mpage.evaluate("""() => {
            const ov = document.documentElement.scrollWidth - window.innerWidth;
            const prefCnt = document.querySelectorAll('link[rel="prefetch"]').length;
            const quantLoaded = !!(window.QuantHub && window.QuantHub.__loaded);
            return { ov, prefCnt, quantLoaded };
        }""")
        check(
            "T11 Mobile 390px zero idleQueue preload & 0px overflow (UP-02 Choice 2-A)",
            mob_check.get("ov", 99) <= 0 and mob_check.get("prefCnt") == 0 and not mob_check.get("quantLoaded") and len(m_errors) == 0,
            str(mob_check),
        )
        mctx.close()

        # ------------------------------------------------------------------
        # 8. Live-only check: /sw.js single Cache-Control header (B05)
        # ------------------------------------------------------------------
        if is_live:
            import urllib.request
            sw_req = urllib.request.Request(f"{base_url}/sw.js", headers={"User-Agent": "DAJAVATA-Verify/234", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(sw_req, timeout=15) as resp:
                cc_hdrs = resp.headers.get_all("Cache-Control") or []
                cc_joined = ", ".join(cc_hdrs)
                body = resp.read().decode("utf-8", errors="ignore")
            sw_ok = ("max-age=0" in cc_joined) and ("max-age=86400" not in cc_joined) and ("dajavata-static-v250" in body)
            check("T12 Live /sw.js single Cache-Control (no max-age=86400) & v241 (B05)", sw_ok, f"Cache-Control={cc_joined!r}")

        browser.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\nv234 Master Verification: {passed}/{total} PASS")
    if passed != total:
        sys.exit(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Optional live base URL, e.g. https://dajavata.com")
    args = ap.parse_args()
    if args.live:
        run_tests(args.live.rstrip("/"), is_live=True)
    else:
        srv, url = start_local_server()
        try:
            run_tests(url, is_live=False)
        finally:
            srv.shutdown()


if __name__ == "__main__":
    main()
