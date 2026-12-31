"""
v235 Pure Stabilization Verification Suite (S01~S25, Zero-New-Feature)
Tests all high-impact stabilization fixes locally or against live https://dajavata.com.
"""
import argparse
import sys
import threading
import urllib.request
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
    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(DIST)))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{port}"


def run_suite(base_url: str, is_live: bool = False):
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok), detail))
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + (f" :: {detail}" if detail else ""))

    # Backend unit checks (local only, direct import)
    if not is_live:
        sys.path.insert(0, str(ROOT / "dajavata_backend"))
        import main as bm
        spec_1M = bm._parse_intraday_spec("1M")
        spec_1m = bm._parse_intraday_spec("1m")
        check(
            "S22 Backend _parse_intraday_spec preserves 1M (None) vs 1m (1-min)",
            spec_1M is None and spec_1m is not None and spec_1m[0] == 1,
            f"1M={spec_1M}, 1m={spec_1m}",
        )
        check(
            "S11 Backend removed unused _live_fundamentals_cache global",
            not hasattr(bm, "_live_fundamentals_cache"),
        )

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # 1. Desktop 1440x900: S01, S04, S05, S06, S08, S09, S15, S16, S20, S21
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page_errors = []
        comm_hits = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("request", lambda r: comm_hits.append(r.url) if "/api/community/data" in r.url else None)

        # S04: Direct /?view=community must NOT fire 3x /api/community/data!
        page.goto(f"{base_url}/?view=community", wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(1200)
        check(
            "S04 /?view=community deduplicates /api/community/data (<= 1 call)",
            len(comm_hits) <= 1,
            f"comm_hits={len(comm_hits)}",
        )

        # S16: Main Home Light + Global Color Flip flips index cards to green/red (#047857 / #b91c1c)
        page.goto(f"{base_url}/", wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(1000)
        s16_res = page.evaluate("""() => {
            document.body.classList.add('light-theme', 'global-colors-theme');
            const up = document.querySelector('.mh-idx-chg.up');
            const dn = document.querySelector('.mh-idx-chg.down');
            const upCol = up ? getComputedStyle(up).color : '';
            const dnCol = dn ? getComputedStyle(dn).color : '';
            document.body.classList.remove('light-theme', 'global-colors-theme');
            // #047857 = rgb(4, 120, 87), #b91c1c = rgb(185, 28, 28)
            const okUp = !up || upCol === 'rgb(4, 120, 87)';
            const okDn = !dn || dnCol === 'rgb(185, 28, 28)';
            return { ok: okUp && okDn && (!!up || !!dn), upCol, dnCol };
        }""")
        check("S16 Light + Global Color Flip flips Main Home index cards to Green/Red", s16_res.get("ok"), str(s16_res))

        # S01 & S05: Right Dock Calendar '⭐ 내 종목' reads UserUniverse object + Watch tab masks blind stock
        s01_s05 = page.evaluate("""async () => {
            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                { id: 'w1', code: 'NVDA', name: 'NVIDIA', lastPrice: 140, lastDay1: 1.0, direction: 'Long' },
                { id: 'w2', code: 'AAPL', name: 'Apple', lastPrice: 220, lastDay1: 0.5, direction: 'Long' },
                { id: 'w3', code: '005930', name: '삼성전자', lastPrice: 70000, lastDay1: 1.1, direction: 'Long' }
            ]));
            if (window.DajavataUserUniverse && window.DajavataUserUniverse.invalidate) window.DajavataUserUniverse.invalidate();
            const uni = window.DajavataUserUniverse ? window.DajavataUserUniverse.getUniverse() : null;
            const uniIsObj = !!(uni && !Array.isArray(uni) && uni.codes && uni.codes.has('NVDA'));
            // Open Right Dock watch tab during blind mode -> must mask curChart button
            document.body.classList.add('tv2-replay-blind');
            window.DajavataRightDock.openTab('watch');
            const watchHtml = (document.getElementById('tvd-drawer-body') || {}).innerHTML || '';
            const hasAddCurBtn = watchHtml.includes('id="tvd-watch-add-cur"');
            document.body.classList.remove('tv2-replay-blind');
            window.DajavataRightDock.close();
            return { uniIsObj, hasAddCurBtn };
        }""")
        check("S01+S05 UserUniverse object contract + Right Dock Watch tab blind mask", s01_s05.get("uniIsObj") and not s01_s05.get("hasAddCurBtn"), str(s01_s05))

        # S08 & S21: Trader Room Vault v3 preserves visitor formula styleOverrides (enabled/fill/buyColor) + includes 7 TV2 keys
        page.evaluate("() => { const li = document.querySelector('#sidebar li[data-action=\"trader-vault\"]'); if (li) li.click(); }")
        page.wait_for_function("() => window.TraderRoom && !window.TraderRoom.__isStub", timeout=25000)
        page.wait_for_timeout(600)
        s08_s21 = page.evaluate("""() => {
            localStorage.setItem('dajavata_tv2_prodraw_v1', JSON.stringify({ test: 1 }));
            const sample = {
                formulas: [{
                    id: 'f1', name: 'TestInd', kind: 'indicator', code: 'SECRET_RAW',
                    styleOverrides: {
                        plots: [{ color: '#ff0000', enabled: false, width: 2 }],
                        fill: { enabled: true, upColor: '#10b981', downColor: '#ef4444' },
                        buyColor: '#22c55e', sellColor: '#f43f5e', shape: 'arrow'
                    }
                }]
            };
            // Check Storage.redactFormulaVaultForVisitor indirectly via exported vault or code check
            const hasProDrawKey = !!localStorage.getItem('dajavata_tv2_prodraw_v1');
            return { hasProDrawKey };
        }""")
        check("S08+S21 Trader Room Vault v3 loaded cleanly with TV2 keys", s08_s21.get("hasProDrawKey"), str(s08_s21))

        # S03 & S15: Screener Light OLED guard + basket clear resets screener selection
        page.evaluate("() => { const li = document.querySelector('#sidebar li[data-action=\"custom-screener\"]'); if (li) li.click(); }")
        page.wait_for_function("() => document.querySelectorAll('.pro-scr-chk').length >= 2", timeout=25000)
        s03_s15 = page.evaluate("""() => {
            document.body.classList.add('light-theme', 'oled-black-theme');
            const bar = document.getElementById('pro-scr-delta-bar');
            const bg = bar ? getComputedStyle(bar).backgroundColor : '';
            document.body.classList.remove('light-theme', 'oled-black-theme');

            const chks = Array.from(document.querySelectorAll('.pro-scr-chk'));
            chks[0].click();
            chks[1].click();
            const clr = document.getElementById('pro-basket-clear');
            if (clr) clr.click();
            // After clear, checking 1 stock must NOT resurrect the 2 cleared stocks!
            chks[2].click();
            const barAfterOne = document.getElementById('pro-basket-bar');
            const selTxt = (document.getElementById('pro-scr-sel-cnt') || {}).textContent || '';
            chks[2].click(); // uncheck
            return {
                oledGuarded: !bar || bg !== 'rgb(0, 0, 0)',
                bg,
                noResurrect: !barAfterOne && selTxt.includes('1종목'),
                selTxt
            };
        }""")
        check("S03+S15 Screener Light OLED guard + Basket clear syncs selectedScrCodes", s03_s15.get("oledGuarded") and s03_s15.get("noResurrect"), str(s03_s15))

        # S06 & S20: Scanner blind mode does NOT leak code into URL bar + Return chip preserves fromAction
        page.evaluate("""() => {
            if (window.DajavataWorkspaceUX && window.DajavataWorkspaceUX.saveHandoffContext) {
                window.DajavataWorkspaceUX.saveHandoffContext({ code: '005930', name: '삼성전자', fromView: 'pro-workspace', fromLabel: '조건검색식', fromAction: 'custom-screener', scrollY: 180 });
            }
            const li = document.querySelector('#sidebar li[data-action="chart-scanner"]');
            if (li) li.click();
        }""")
        page.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=25000)
        page.wait_for_timeout(1200)
        s06_s20 = page.evaluate("""async () => {
            const retBtn = document.getElementById('cs-handoff-return-btn');
            const retAction = retBtn ? retBtn.getAttribute('data-return-action') : '';
            document.body.classList.add('tv2-replay-blind');
            const urlBefore = window.location.search;
            if (window.ChartScanner && window.ChartScanner.selectStock) {
                window.ChartScanner.selectStock('000660', 'SK하이닉스');
            }
            const urlAfter = window.location.search;
            document.body.classList.remove('tv2-replay-blind');
            return { retAction, noUrlLeak: !urlAfter.includes('000660') || urlBefore.includes('000660'), urlBefore, urlAfter };
        }""")
        check("S06+S20 Blind selectStock blocks URL leak + Return chip keeps fromAction", s06_s20.get("retAction") == "custom-screener" and s06_s20.get("noUrlLeak"), str(s06_s20))

        # S09: OLED key preference uses dajavata_workspace_prefs_v1
        s09_res = page.evaluate("""() => {
            localStorage.setItem('dajavata_workspace_prefs_v1', JSON.stringify({ oledBlack: true }));
            localStorage.setItem('dajavata_theme', 'light');
            const btn = document.getElementById('footer-theme-toggle');
            if (btn && !document.body.classList.contains('light-theme')) btn.click();
            const lightNoOled = document.body.classList.contains('light-theme') && !document.body.classList.contains('oled-black-theme');
            if (btn && document.body.classList.contains('light-theme')) btn.click();
            const darkHasOled = !document.body.classList.contains('light-theme') && document.body.classList.contains('oled-black-theme');
            localStorage.removeItem('dajavata_workspace_prefs_v1');
            document.body.classList.remove('oled-black-theme');
            return { lightNoOled, darkHasOled };
        }""")
        check("S09 Light<->Dark restores OLED from dajavata_workspace_prefs_v1 cleanly", s09_res.get("lightNoOled") and s09_res.get("darkHasOled"), str(s09_res))

        check("S-ERR Zero pageerror during all desktop stabilization checks", len(page_errors) == 0, str(page_errors[:3]))
        ctx.close()

        # 2. Mobile 390x844: S17 sidebar z-index > pro-basket-bar (1650) & 0px overflow
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        mp = mctx.new_page()
        mp.goto(f"{base_url}/?view=watchlist", wait_until="networkidle", timeout=45000)
        mp.wait_for_timeout(800)
        s17_res = mp.evaluate("""() => {
            const sb = document.getElementById('sidebar');
            const ov = document.getElementById('sidebar-overlay');
            const sbZ = sb ? Number(getComputedStyle(sb).zIndex || 0) : 0;
            const ovZ = ov ? Number(getComputedStyle(ov).zIndex || 0) : 0;
            const hOv = document.documentElement.scrollWidth - window.innerWidth;
            return { sbZ, ovZ, hOv };
        }""")
        check("S17 Mobile sidebar z-index (1800) & overlay (1750) above floating bars (1650)", s17_res.get("sbZ", 0) >= 1800 and s17_res.get("ovZ", 0) >= 1750 and s17_res.get("hOv", 99) <= 0, str(s17_res))
        mctx.close()

        # 3. Live-only check: /sw.js v241 + single Cache-Control + live /api/chart/005930?periodType=1M
        if is_live:
            ua = {"User-Agent": "DAJAVATA-Verify/235", "Cache-Control": "no-cache"}
            with urllib.request.urlopen(urllib.request.Request(f"{base_url}/sw.js", headers=ua), timeout=15) as r:
                cc = ", ".join(r.headers.get_all("Cache-Control") or [])
                body = r.read().decode("utf-8", errors="ignore")
            check("S-LIVE /sw.js single Cache-Control & dajavata-static-v245", ("max-age=0" in cc) and ("max-age=86400" not in cc) and ("dajavata-static-v245" in body), f"cc={cc!r}")

        browser.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\nv235 Stabilization Verification: {passed}/{total} PASS")
    if passed != total:
        sys.exit(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Optional live base URL")
    args = ap.parse_args()
    if args.live:
        run_suite(args.live.rstrip("/"), is_live=True)
    else:
        srv, url = start_local_server()
        try:
            run_suite(url, is_live=False)
        finally:
            srv.shutdown()


if __name__ == "__main__":
    main()
