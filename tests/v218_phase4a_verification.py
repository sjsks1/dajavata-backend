"""v218 Phase 4A Track B/C Core Pro Upgrades E2E Verification."""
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

        # 1. Scanner: Inline OHLCV Legend + Strategy Tester 6-Strategy Leaderboard
        page.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function(
            "() => !!(window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('tv2-btn-strategy') && document.getElementById('cwp-ohlcv-legend') && document.getElementById('cwp-ohlcv-legend').textContent.includes('종'))",
            timeout=25000,
        )
        page.wait_for_timeout(500)
        st_res = page.evaluate("""() => {
            const leg = document.getElementById('cwp-ohlcv-legend');
            const hasLeg = !!(leg && leg.textContent && leg.textContent.includes('종'));
            const stBtn = document.getElementById('tv2-btn-strategy');
            if (stBtn) stBtn.click();
            const bdBtn = document.getElementById('tv2-st-board-btn');
            if (bdBtn) bdBtn.click();
            const rows = document.querySelectorAll('#tv2-st-leaderboard .tv2-st-board-row');
            const rowCount = rows.length;
            if (rows.length > 0) rows[0].click();
            const closeBtn = document.getElementById('tv2-strategy-close');
            if (closeBtn) closeBtn.click();
            return { hasLeg, hasBdBtn: !!bdBtn, rowCount };
        }""")
        check("1. Scanner OHLCV Legend + 6-Strategy Leaderboard (6 ranked rows)", st_res["hasLeg"] and st_res["hasBdBtn"] and st_res["rowCount"] == 6, str(st_res))

        # 2. Quant Lab Backtest Modal: Statistical Confidence Strip (Wilson CI + Half-Kelly + Max Loss Streak)
        bt_res = page.evaluate(r"""() => {
            const btBtn = document.getElementById('cs-btn-ql-backtest') || document.querySelector('[data-ql-action="backtest"]');
            if (btBtn) btBtn.click();
            const strip = document.getElementById('cql-bt-stat-conf-strip');
            const txt = strip ? strip.textContent : '';
            const closeBtn = document.querySelector('#cql-backtest-modal .cql-modal-close, #cql-backtest-modal button[aria-label="닫기"]');
            if (closeBtn) closeBtn.click();
            return {
                opened: !!document.getElementById('cql-backtest-modal') || !!strip,
                hasWilson: /Wilson CI:\s*\d+(?:\.\d+)?~\d+(?:\.\d+)?%/.test(txt),
                hasKelly: txt.includes('Half-Kelly')
            };
        }""")
        check("2. Backtest Modal Wilson 95% CI & Half-Kelly strip", bt_res["hasWilson"] and bt_res["hasKelly"], str(bt_res))

        # 3. Trader Room: Dynamic 1R Effective Equity Toggle + Live Unrealized PnL + Custom 3-Tranche Ratios
        page.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2400)
        tr_res = page.evaluate("""() => {
            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                { code: '005930', name: '삼성전자', avgPrice: 55000, qty: 100, lastPrice: 60000, targetPrice: 70000, stopPrice: 50000 },
                { code: 'NVDA', name: 'NVIDIA', avgPrice: 120, qty: 10, lastPrice: 135, targetPrice: 160, stopPrice: 105 }
            ]));
            const ep = document.getElementById('calc-entry-price');
            const sp = document.getElementById('calc-stop-loss');
            const tp = document.getElementById('calc-target-price');
            if (ep) { ep.value = '60000'; ep.dispatchEvent(new Event('input', { bubbles: true })); }
            if (sp) { sp.value = '56000'; sp.dispatchEvent(new Event('input', { bubbles: true })); }
            if (tp) { tp.value = '72000'; tp.dispatchEvent(new Event('input', { bubbles: true })); }
            const dynChk = document.getElementById('calc-use-live-equity');
            if (dynChk) { dynChk.checked = true; dynChk.dispatchEvent(new Event('change', { bubbles: true })); }
            const r40 = document.querySelector('[data-tranche-ratio="40/30/30"]');
            if (r40) r40.click();
            const sumTxt = document.querySelector('#tw-tranche-ladder-box summary')?.textContent || '';
            const heatTxt = document.querySelector('.tw-heat-summary-row')?.textContent || '';
            return {
                hasDyn: !!dynChk,
                hasRatio40: sumTxt.includes('40/30/30'),
                hasUnrealized: heatTxt.includes('실시간 미실현 손익')
            };
        }""")
        check("3. Trader Room Dynamic 1R + Live Unrealized Heat + 40/30/30 Tranche Ratio", tr_res["hasDyn"] and tr_res["hasRatio40"] and tr_res["hasUnrealized"], str(tr_res))

        # 4. News Wire: Materiality Pills on Cards
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2600)
        nw_pills = page.evaluate("() => document.querySelectorAll('.nw-card .nw-mat-pill').length")
        check("4. News Wire renders materiality pills on cards", nw_pills >= 1, f"pills={nw_pills}")

        # 5. Crypto Desk: Settlement Cycle Badges on Funding Tab
        page.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2800)
        cd_res = page.evaluate("""() => {
            const fundTab = document.querySelector('[data-cd-tab="funding"]');
            if (fundTab) fundTab.click();
            const tags = document.querySelectorAll('.qhp-settle-tag');
            return { settleTags: tags.length, hasFast: !!document.querySelector('.qhp-settle-tag.is-fast') };
        }""")
        check("5. Crypto Desk funding table displays settlement cycle badges", cd_res["settleTags"] >= 4 and cd_res["hasFast"], str(cd_res))

        # 6. Mobile 390x844 Watchlist: Unified KRW KPI + 16px Bottom-Sheet Editor (0px horizontal overflow)
        mctx = browser.new_context(viewport={"width": 390, "height": 844})
        mpage = mctx.new_page()
        mpage.on("pageerror", lambda err: page_errors.append(str(err)))
        mpage.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded", timeout=30000)
        mpage.wait_for_timeout(1400)
        mob_res = mpage.evaluate("""() => {
            localStorage.setItem('dajavata_watchlist_v1', JSON.stringify([
                { code: '005930', name: '삼성전자', avgPrice: 55000, qty: 100, lastPrice: 60000, targetPrice: 70000, stopPrice: 50000 },
                { code: 'NVDA', name: 'NVIDIA', avgPrice: 120, qty: 10, lastPrice: 135, targetPrice: 160, stopPrice: 105 }
            ]));
            if (window.DajavataPro && window.DajavataPro.navigate) window.DajavataPro.navigate('pro-watchlist');
            return true;
        }""")
        mpage.wait_for_timeout(1600)
        sheet_res = mpage.evaluate("""() => {
            const kpiTxt = document.getElementById('pro-wl-kpi')?.textContent || document.querySelector('.pro-kpi-grid')?.textContent || '';
            const editBtn = document.querySelector('[data-wl-edit]');
            if (editBtn) editBtn.click();
            const sheet = document.getElementById('pro-wl-mob-sheet');
            const inp = sheet ? sheet.querySelector('input[data-mwe="avgPrice"]') : null;
            const fs = inp ? parseFloat(getComputedStyle(inp).fontSize) : 0;
            const chip = sheet ? sheet.querySelector('[data-mwe-chip="sl5"]') : null;
            if (chip) chip.click();
            const ov = document.documentElement.scrollWidth - window.innerWidth;
            const cancelBtn = document.getElementById('pro-wl-mob-cancel');
            if (cancelBtn) cancelBtn.click();
            return { hasUnifiedKrw: kpiTxt.includes('통합 원화 환산'), hasSheet: !!sheet, fontSize: fs, overflow: ov };
        }""")
        check("6. Mobile 390x844 Watchlist Unified KRW KPI + 16px Bottom Sheet (0px overflow)", sheet_res["hasUnifiedKrw"] and sheet_res["hasSheet"] and sheet_res["fontSize"] >= 16 and sheet_res["overflow"] <= 2, str(sheet_res))
        mctx.close()

        check("7. Zero pageerror & Zero CSP violations", len(page_errors) == 0 and len(csp_errors) == 0, f"pageerr={page_errors[:2]} csp={csp_errors[:2]}")
        browser.close()

    if srv:
        srv.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nv218 Phase 4A Verification: {passed}/{len(results)} PASS")
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run()
