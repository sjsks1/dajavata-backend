"""Playwright E2E verification for DAJAVATA Release 1 (v229 — Wave 1 P0/P1 + UP-1/2/3)."""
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
        pe = []
        page.on("pageerror", lambda e: pe.append(str(e)))
        page.add_init_script("""() => {
            window.__cspV = [];
            document.addEventListener('securitypolicyviolation', (e) => window.__cspV.push(e.violatedDirective));
        }""")

        # T1: P0-1 News Wire 'saved' tab zero crash + live materiality pill counts
        page.goto(f"{base_url}/?view=news-wire", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2200)
        t1 = page.evaluate("""async () => {
            const savedBtn = document.querySelector('.nw-tabs [data-nw-tab="saved"]');
            if (!savedBtn) return { ok: false, reason: 'no saved tab' };
            savedBtn.click();
            await new Promise(r => setTimeout(r, 350));
            const barTxt = document.getElementById('nw-mat-filter-bar')?.innerText || '';
            const krBtn = document.querySelector('.nw-tabs [data-nw-tab="kr"]');
            if (krBtn) krBtn.click();
            await new Promise(r => setTimeout(r, 350));
            const krBar = document.getElementById('nw-mat-filter-bar')?.innerText || '';
            return { ok: barTxt.includes('실적·수주') && krBar.includes('실적·수주'), barTxt: barTxt.slice(0, 70), krBar: krBar.slice(0, 70) };
        }""")
        results.append(("T1_P0_NewsWire_SavedTab_ZeroCrash", t1.get("ok", False) and len(pe) == 0, t1))

        # T2: P1-01 Topbar UX Popover OLED persistence, Light->OLED no conflict, ESC close + UP-1 Zero-FOUC
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2200)
        t2 = page.evaluate("""async () => {
            // Switch to Light first, then click OLED in topbar popover -> must remove light-theme & persist oled=true
            const ft = document.getElementById('footer-theme-toggle');
            if (ft && !document.body.classList.contains('light-theme')) ft.click();
            await new Promise(r => setTimeout(r, 150));
            const uxBtn = document.getElementById('dj-topnav-ux-btn');
            uxBtn.click();
            await new Promise(r => setTimeout(r, 100));
            const zIdx = Number(getComputedStyle(document.getElementById('dj-topnav-ux-pop')).zIndex || 0);
            document.getElementById('dj-ux-pop-oled').click();
            await new Promise(r => setTimeout(r, 150));
            const hasLight = document.body.classList.contains('light-theme');
            const hasOled = document.body.classList.contains('oled-black-theme');
            const prefs = JSON.parse(localStorage.getItem('dajavata_workspace_prefs_v1') || '{}');
            // Test ESC close
            uxBtn.click();
            await new Promise(r => setTimeout(r, 80));
            const openBeforeEsc = !!document.getElementById('dj-topnav-ux-pop');
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await new Promise(r => setTimeout(r, 80));
            const closedAfterEsc = !document.getElementById('dj-topnav-ux-pop');
            // Reset OLED
            if (window.DajavataWorkspaceUX) window.DajavataWorkspaceUX.toggleOled();
            return { ok: zIdx >= 2000 && !hasLight && hasOled && prefs.oledBlack === true && openBeforeEsc && closedAfterEsc, zIdx, hasLight, hasOled, savedOled: prefs.oledBlack, openBeforeEsc, closedAfterEsc };
        }""")
        results.append(("T2_P1_TopbarUxPop_OLED_ESC", t2.get("ok", False), t2))

        # T3: P1-02 Main Home U5 Differential Treemap Patching (data-tm-code + .tm-px) & P2-1 ticks space-between
        t3 = page.evaluate("""() => {
            const tile = document.querySelector('#main-home-dashboard .mh-tm-tile[data-tm-code][data-tm-theme="0"]');
            const tickWrap = document.querySelector('#main-home-dashboard .mh-idx-time-ticks');
            const jc = tickWrap ? getComputedStyle(tickWrap).justifyContent : '';
            const hasSafe = !!(window.MainHome && typeof window.MainHome.renderSafe === 'function');
            return { ok: !!tile && jc === 'space-between' && hasSafe, hasTile: !!tile, jc, hasSafe };
        }""")
        results.append(("T3_P1_TreemapDiff_TicksAlign", t3.get("ok", False), t3))

        # T4: P1-04 Market Note D-7/D-30 actually filters upcomingEstimated
        page.goto(f"{base_url}/?view=market-note", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(2400)
        t4 = page.evaluate("""async () => {
            const evTab = document.querySelector('[data-mn-desk="events"]');
            if (evTab) evTab.click();
            await new Promise(r => setTimeout(r, 450));
            const allEstRows = document.querySelectorAll('#mn-lockup-est-tbody tr').length;
            const d7Btn = document.querySelector('[data-lockup-dday="d7"]');
            if (d7Btn) d7Btn.click();
            await new Promise(r => setTimeout(r, 250));
            const d7EstRows = document.querySelectorAll('#mn-lockup-est-tbody tr').length;
            const d30Btn = document.querySelector('[data-lockup-dday="d30"]');
            if (d30Btn) d30Btn.click();
            await new Promise(r => setTimeout(r, 250));
            const d30EstRows = document.querySelectorAll('#mn-lockup-est-tbody tr').length;
            return { ok: allEstRows > 0 && d7EstRows <= d30EstRows && d30EstRows <= allEstRows && (d7EstRows < allEstRows || allEstRows <= 5), allEstRows, d7EstRows, d30EstRows };
        }""")
        results.append(("T4_P1_MarketNote_LockupD7D30_EstFilter", t4.get("ok", False), t4))

        # T5: UP-3 Mobile 1-tap Display Quick Bar + Mobile 0 overflow + 0 pageErrors + 0 CSP
        page.set_viewport_size({"width": 390, "height": 844})
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=40000)
        page.wait_for_timeout(1600)
        t5 = page.evaluate("""() => {
            const bar = document.getElementById('dj-mob-ux-bar');
            const ov = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
            const csp = window.__cspV || [];
            return { ok: !!bar && ov <= 2 && csp.length === 0, hasMobBar: !!bar, ov, csp };
        }""")
        results.append(("T5_UP3_MobUxBar_ZeroErr_ZeroCSP", t5.get("ok", False) and len(pe) == 0, {**t5, "pe": pe[:3]}))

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
        ok_cnt = sum(1 for _, ok, _ in res if ok)
        for name, ok, info in res:
            print(f"[{'PASS' if ok else 'FAIL'}] {name}: {info}")
        print(f"\nSUMMARY: {ok_cnt}/{len(res)} PASS ({url})")
        sys.exit(0 if ok_cnt == len(res) else 1)
    finally:
        if srv:
            srv.shutdown()
