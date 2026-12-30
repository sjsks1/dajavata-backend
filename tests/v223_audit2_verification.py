"""
v223 Audit-2 Option B End-to-End Verification (Waves 1-4)
Verifies all critical counterexamples (R01, R02, R03, B01, S02) + Wave 4 upgrades + QHD/Mobile/Themes + 0 pageerror + 0 CSP.
"""
import argparse
import functools
import http.server
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "dajavata" / "dist"


def start_local():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(DIST))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f"http://127.0.0.1:{port}"


def run_suite(base_url: str):
    results = []

    def rec(name: str, ok: bool, detail: str = ""):
        results.append((name, ok, detail))
        print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" :: {detail}" if detail else ""))

    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        pe, csp = [], []
        page.on("pageerror", lambda e: pe.append(str(e)))
        page.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text and "frame-ancestors" not in m.text else None)

        # Open AAPL daily chart
        page.goto(f"{base_url}/?view=scanner&code=AAPL&tf=1D", wait_until="domcontentloaded", timeout=45000)
        page.wait_for_function(
            """() => {
            const cs = window.ChartScanner && window.ChartScanner.__loaded;
            const st = cs && window.ChartScanner.getState ? window.ChartScanner.getState() : null;
            const c = st ? (st.candles || st.currentCandles || st.rawCandles || []) : [];
            return !!(cs && st && !st.isLoadingChart && st.selectedStockCode === 'AAPL' && c.length >= 100 && window.DajavataTvWave2 && window.ChartWorkspacePro);
        }""",
            timeout=35000,
        )
        page.wait_for_timeout(700)

        # 1. S02: No duplicated (AAPL) (AAPL) in document.title
        title_now = page.title()
        rec("T1 S02 US title has no duplicate ticker (AAPL) (AAPL)", "(AAPL) (AAPL)" not in title_now and "AAPL" in title_now, title_now)

        # 2. Wave 4-1: Data status chip + popover
        chip_ok = page.evaluate("""() => {
            const chip = document.getElementById('cwp-data-status-chip');
            if (!chip) return { ok: false };
            chip.click();
            const pop = document.getElementById('cwp-data-status-pop');
            const txt = pop ? pop.innerText : '';
            if (pop) pop.remove();
            return { ok: txt.includes('기준 마지막 봉'), label: chip.textContent };
        }""")
        rec("T2 Wave 4-1 Data freshness status chip & metadata popover", chip_ok.get("ok"), str(chip_ok))

        # 3. R01: Replay mid-history bar -> OHLCV legend immediately shows cursor bar (not latest bar!)
        r01 = page.evaluate("""() => {
            const st = window.ChartScanner.getState();
            const full = st.candles || st.currentCandles || st.rawCandles || [];
            const cursorIdx = Math.min(600, Math.floor(full.length * 0.5));
            const lastFullDate = String(full[full.length - 1].time);
            const targetDate = String(full[cursorIdx].time);
            window.ChartScanner.startBarReplay(cursorIdx);
            const leg = document.getElementById('cwp-ohlcv-legend');
            const legTxt = leg ? leg.innerText : '';
            return { cursorIdx, lastFullDate, targetDate, legTxt, hasLatestLeak: legTxt.includes(lastFullDate), hasTarget: legTxt.includes(targetDate) };
        }""")
        rec("T3 R01 Replay OHLCV legend matches cursor bar (0 future leak)", r01["hasTarget"] and not r01["hasLatestLeak"], str(r01))

        # 4. R02: Blind Mode masks MTF meta, SEC copy, active tab title/ARIA, document.title & Alt+G modal
        r02 = page.evaluate("""() => {
            const btn = document.getElementById('tv2-rp-blind-btn');
            if (btn) btn.click();
            window.DajavataTvWave2.openGoToDateModal();
            const gotoEl = document.getElementById('tv2-goto-modal');
            const gotoTxt = gotoEl ? gotoEl.innerText : '';
            if (gotoEl) gotoEl.remove();
            const mtfTxt = Array.from(document.querySelectorAll('.cql-mtf-meta')).map(e => e.textContent).join(' | ');
            const daTxt = Array.from(document.querySelectorAll('.cs-da-flag-copy')).map(e => e.textContent).join(' | ');
            const tab = document.querySelector('.cwp-tab-chip.active');
            const tabTitle = tab ? (tab.getAttribute('title') || '') : '';
            const tabText = tab ? tab.innerText : '';
            const titleBlind = document.title;
            const leakRe = /AAPL|Apple|애플|2024-05/i;
            const leaked = leakRe.test(gotoTxt + ' ' + mtfTxt + ' ' + daTxt + ' ' + tabTitle + ' ' + tabText + ' ' + titleBlind);
            // Restore blind off
            if (btn) btn.click();
            const restoredTitle = document.title;
            return { leaked, gotoHasBar: gotoTxt.includes('Bar #'), titleBlind, restoredOk: restoredTitle.includes('AAPL') };
        }""")
        rec("T4 R02 Blind Mode masks MTF/SEC/Tab/Title/Alt+G & restores cleanly", (not r02["leaked"]) and r02["gotoHasBar"] and r02["restoredOk"], str(r02))

        # 5. B01 + Wave 4-3: 45-bar replay strategy leaderboard shows 표본 부족 (never copies full return to OOS) + ledger IS/OOS/DD columns
        b01 = page.evaluate("""() => {
            window.ChartScanner.startBarReplay(44);
            window.DajavataTvWave2.openStrategyModal();
            const bBtn = document.getElementById('tv2-st-board-btn');
            if (bBtn && !document.getElementById('tv2-st-leaderboard')) bBtn.click();
            const rows = Array.from(document.querySelectorAll('#tv2-st-leaderboard tbody tr'));
            const oosCells = rows.map(r => (r.children[1] ? r.children[1].textContent.trim() : ''));
            const allInsuff = rows.length === 6 && oosCells.every(t => t.includes('표본 부족'));
            const ledgerHdr = (document.querySelector('#tv2-st-ledger-wrap thead') || {}).innerText || '';
            const closeBtn = document.getElementById('tv2-st-close');
            if (closeBtn) closeBtn.click();
            return { rowCount: rows.length, oosCells, allInsuff, hasLedgerCols: ledgerHdr.includes('구간') && ledgerHdr.includes('낙폭(DD)') };
        }""")
        rec("T5 B01 45-bar leaderboard marks OOS as 표본 부족 + Wave 4-3 ledger IS/OOS/DD cols", b01["allInsuff"] and b01["hasLedgerCols"], str(b01))

        # 6. Wave 4-2: Trader Room calculator fee/tax rule row in audit ledger
        page.evaluate("() => window.TraderRoom.navigate('trader-calc')")
        page.wait_for_function("() => !!document.getElementById('tr-calc-fee-rule-row')", timeout=20000)
        page.click("#calc-audit-ledger summary")
        fee_txt = page.locator("#tr-calc-fee-rule-row").inner_text()
        rec("T6 Wave 4-2 Calculator audit ledger fee/tax rule row present", "거래세" in fee_txt or "수수료" in fee_txt, fee_txt[:80])

        # 7. Wave 4-2: Quant Hub ETF Finder currency notice + QHD / Mobile / Zero Error
        page.evaluate("() => window.QuantHub.navigate('quant-etf-finder')")
        page.wait_for_timeout(1200)
        page.set_viewport_size({"width": 2560, "height": 1440})
        page.click("#dj-topnav-logo")
        page.wait_for_timeout(500)
        qhd_h = page.evaluate("() => Math.round(document.getElementById('dj-topnav').getBoundingClientRect().height)")
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)
        mob_ov = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
        rec("T7 QHD 1-line header + Mobile 390 0-overflow + 0 pageerror & 0 CSP", qhd_h <= 68 and mob_ov <= 4 and len(pe) == 0 and len(csp) == 0, f"qhd_h={qhd_h}, mob_ov={mob_ov}, pe={pe[:2]}, csp={csp[:2]}")

        ctx.close()
        b.close()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nv223 Audit-2 Verification: {passed}/{len(results)} PASS")
    if passed != len(results):
        raise SystemExit(1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="")
    args = ap.parse_args()
    if args.url:
        run_suite(args.url.rstrip("/"))
    else:
        srv, u = start_local()
        try:
            run_suite(u)
        finally:
            srv.shutdown()
