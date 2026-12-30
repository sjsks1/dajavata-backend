"""Playwright E2E verification for DAJAVATA Release 3 (v226 — Option C Wave 5 Upgrades U1-U10 + PWA Offline)."""
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("DAJAVATA_TEST_URL", "").strip()


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local():
    handler = partial(QuietHandler, directory="dajavata/dist")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{port}"


def run_suite(base_url: str):
    results = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        pe, csp = [], []
        page.on("pageerror", lambda e: pe.append(str(e)))
        page.add_init_script("""() => {
            window.__cspV = [];
            document.addEventListener('securitypolicyviolation', (e) => window.__cspV.push(e.violatedDirective));
        }""")

        # T1: U1 Topbar Quick UX Popover + U2 Right Dock Cal Badge element + QHD 54px 1-line header
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2400)
        u12 = page.evaluate("""() => {
            const uxBtn = document.getElementById('dj-topnav-ux-btn');
            if (!uxBtn) return { ok: false, reason: 'no ux btn' };
            uxBtn.click();
            const pop = document.getElementById('dj-topnav-ux-pop');
            const hasOled = !!(pop && pop.querySelector('#dj-ux-pop-oled'));
            const hasFlip = !!(pop && pop.querySelector('#dj-ux-pop-flip'));
            if (pop) pop.querySelector('#dj-ux-pop-x').click();
            const calBadge = document.getElementById('tvd-rail-cal-badge');
            const navH = Math.round(document.getElementById('dj-topnav').getBoundingClientRect().height);
            return { ok: hasOled && hasFlip && !!calBadge && navH <= 64, hasOled, hasFlip, hasCalBadge: !!calBadge, navH };
        }""")
        results.append(("T1_U1_TopbarUxPop_U2_DockBadge", u12.get("ok", False), u12))

        # T2: U3 Market Note D-7/D-30 lockup pills + Accelerating K-Export Multi-Chart button
        page.goto(f"{base_url}/?view=market-note", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2600)
        u3 = page.evaluate("""async () => {
            const expTab = document.querySelector('[data-mn-desk="exports"]');
            if (expTab) expTab.click();
            await new Promise(r => setTimeout(r, 450));
            const kexpBtn = document.getElementById('mn-kexp-accel-mc-btn');
            const evTab = document.querySelector('[data-mn-desk="events"]');
            if (evTab) evTab.click();
            await new Promise(r => setTimeout(r, 450));
            const d7 = document.querySelector('[data-lockup-dday="d7"]');
            const d30 = document.querySelector('[data-lockup-dday="d30"]');
            if (d7) d7.click();
            await new Promise(r => setTimeout(r, 200));
            const d7Active = !!(document.querySelector('[data-lockup-dday="d7"].active'));
            return { ok: !!kexpBtn && !!d7 && !!d30 && d7Active, hasKexpMc: !!kexpBtn, hasD7: !!d7, hasD30: !!d30, d7Active };
        }""")
        results.append(("T2_U3_MarketNote_D7D30_KexpMc", u3.get("ok", False), u3))

        # T3: U4 News Wire Live Materiality Pill Counts
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2400)
        u4 = page.evaluate(r"""() => {
            const txt = (document.getElementById('nw-mat-filter-bar')?.innerText || '');
            const hasCounts = /실적·수주\s*\(\d+\)/.test(txt) && /내부자 Form 4\s*\(\d+\)/.test(txt);
            return { ok: hasCounts, sample: txt.slice(0, 120) };
        }""")
        results.append(("T3_U4_NewsWire_MatCounts", u4.get("ok", False), u4))

        # T4: U8 Crypto Desk Capital Funding Carry Input + Live Top-20 Avg Kimp ID
        page.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2800)
        u8 = page.evaluate("""async () => {
            const pill = document.getElementById('qhp-pill-top20-kimp');
            const fTab = document.querySelector('[data-cd-tab="funding"]');
            if (fTab) fTab.click();
            await new Promise(r => setTimeout(r, 400));
            const capInp = document.getElementById('qhp-fund-cap-inp');
            const tbodyTxt = (document.getElementById('qhp-fund-tbody')?.innerText || '');
            return { ok: !!pill && !!capInp && tbodyTxt.includes('원'), hasPill: !!pill, hasCapInp: !!capInp, hasKrwCarry: tbodyTxt.includes('원') };
        }""")
        results.append(("T4_U8_CryptoDesk_CapitalCarry", u8.get("ok", False), u8))

        # T5: U9 Backtest Sortino/Calmar/CSV + U10 GARCH(1,1) Time Machine + TPO nPOC
        page.goto(f"{base_url}/?view=scanner&code=AAPL&tf=1D", wait_until="domcontentloaded", timeout=45000)
        page.wait_for_function("""() => {
            const cs = window.ChartScanner && window.ChartScanner.__loaded;
            const st = cs && window.ChartScanner.getState ? window.ChartScanner.getState() : null;
            const c = st ? (st.currentCandles || st.candles || []) : [];
            return !!(cs && st && !st.isLoadingChart && c.length >= 60 && window.ChartQuantLab && window.ChartQuantLabV2);
        }""", timeout=35000)
        page.wait_for_timeout(700)
        u910 = page.evaluate("""async () => {
            // Test Time Machine GARCH(1,1)
            let garchOk = false, garchTxt = '';
            if (window.ChartQuantLab && typeof window.ChartQuantLab.openTimeMachine === 'function') {
                window.ChartQuantLab.openTimeMachine();
                await new Promise(r => setTimeout(r, 250));
                const gChk = document.getElementById('cql-tm-garch-chk');
                const runBtn = document.getElementById('cql-run-sim');
                if (runBtn) runBtn.click();
                await new Promise(r => setTimeout(r, 350));
                garchTxt = (document.getElementById('cql-tm-result')?.innerText || '');
                garchOk = !!gChk && garchTxt.includes('GARCH(1,1)');
                const ov = document.querySelector('.cql-modal-overlay');
                if (ov) ov.remove();
            }
            // Test Backtest Modal Sortino/Calmar/CSV
            let btOk = false, btSample = '';
            const btBtn = document.getElementById('cs-btn-ql-backtest');
            if (btBtn) btBtn.click();
            else if (window.ChartQuantLab && typeof window.ChartQuantLab.openBacktest === 'function') window.ChartQuantLab.openBacktest();
            await new Promise(r => setTimeout(r, 500));
            const strip = document.getElementById('cql-bt-stat-conf-strip')?.innerText || '';
            const csvBtn = document.getElementById('cql-bt-csv-btn');
            btSample = strip.slice(0, 140);
            btOk = strip.includes('Sortino') && strip.includes('Calmar') && !!csvBtn;
            const ov2 = document.getElementById('cql-backtest-modal') || document.querySelector('.cql-modal-overlay');
            if (ov2) ov2.remove();
            return { ok: garchOk && btOk, garchOk, btOk, btSample, garchSample: garchTxt.slice(-110) };
        }""")
        results.append(("T5_U9_BacktestSortinoCSV_U10_GARCH", u910.get("ok", False), u910))

        # T6: QHD 2560x1440 1-line header + Mobile 390x844 0-overflow + 0 pageErrors + 0 CSP
        page.set_viewport_size({"width": 2560, "height": 1440})
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
        page.wait_for_timeout(1200)
        qhd_h = page.evaluate("() => Math.round(document.getElementById('dj-topnav').getBoundingClientRect().height)")
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(400)
        mob_ov = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
        csp_v = page.evaluate("() => window.__cspV || []")
        results.append(("T6_QHD_Mobile_ZeroErrors_ZeroCSP", qhd_h <= 64 and mob_ov <= 2 and len(pe) == 0 and len(csp_v) == 0, {"qhd_h": qhd_h, "mob_ov": mob_ov, "pe": pe[:3], "csp": csp_v[:3]}))

        ctx.close()
        b.close()
    return results


if __name__ == "__main__":
    srv = None
    url = BASE_URL
    if not url:
        srv, url = start_local()
    try:
        res = run_suite(url)
        ok_cnt = 0
        for name, ok, info in res:
            if ok:
                ok_cnt += 1
            print(f"[{'PASS' if ok else 'FAIL'}] {name}: {info}")
        print(f"\nSUMMARY: {ok_cnt}/{len(res)} PASS ({url})")
        sys.exit(0 if ok_cnt == len(res) else 1)
    finally:
        if srv:
            srv.shutdown()
