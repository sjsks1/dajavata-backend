"""v236 Crosshair Sync & Oscillator Stability E2E Verification (Local + --live)."""
import argparse
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dajavata", "dist")


def start_local_server(port=8797):
    proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(port), "--directory", DIST],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(0.9)
    return proc, f"http://127.0.0.1:{port}"


def run_suite(base_url, is_live=False):
    results = []
    errors = []
    csp_viols = []

    def rec(name, ok, detail=""):
        results.append((name, ok, detail))
        status = "PASS" if ok else "FAIL"
        print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080})
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
        page.on(
            "console",
            lambda m: csp_viols.append(m.text)
            if "Content Security Policy" in (m.text or "")
            else None,
        )

        page.goto(f"{base_url}/?view=scanner", wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(2500)

        # Select SK Hynix (000660) via real left list click or selectStock string code
        page.evaluate(
            "() => window.ChartScanner && window.ChartScanner.selectStock && window.ChartScanner.selectStock('000660')"
        )
        page.wait_for_timeout(2500)

        # T01: Enable ALL 15 V2 indicators (including weinstein + cvd + regime + ehlers + zscore + kama)
        # Wait for benchmark 069500 to load and verify 0 pageerror + all results populated (C01)
        page.evaluate(
            """() => {
                if (window.ChartQuantLabV2 && window.ChartQuantLabV2.applyCustomKeys) {
                    const allV2 = window.ChartQuantLabV2.ALL_ITEMS.map(x => x.id);
                    window.ChartQuantLabV2.applyCustomKeys(allV2);
                }
                if (window.ChartQuantLabV3 && window.ChartQuantLabV3.applyCustomKeys) {
                    const allV3 = window.ChartQuantLabV3.ALL_ITEMS.map(x => x.id);
                    window.ChartQuantLabV3.applyCustomKeys(allV3);
                }
                if (window.ChartQuantLab && window.ChartQuantLab.applyPresetSnapshot) {
                    window.ChartQuantLab.applyPresetSnapshot({
                        showMtf: true, showTop5: true, showClassic: true, showCipher: true
                    });
                }
            }"""
        )
        page.wait_for_timeout(3200)

        t01 = page.evaluate(
            """() => {
                const st = window.ChartQuantLabV2 && window.ChartQuantLabV2._debugState;
                const keys = st && st.results ? Object.keys(st.results).filter(k => !!st.results[k]) : [];
                const oscIds = Array.from(document.querySelectorAll('#cql-v2-osc-wrap canvas[data-osc-id]'))
                    .map(c => c.getAttribute('data-osc-id'));
                return { resCnt: keys.length, keys, oscIds, hasBench: !!(st && st.results && st.results.weinstein && st.results.weinstein.hasBench) };
            }"""
        )
        t01_ok = (
            t01["resCnt"] >= 14
            and all(x in t01["oscIds"] for x in ["cvd", "regime", "ehlers", "zscore", "kama"])
            and len(errors) == 0
        )
        rec("T01 V2 all-15 recompute with Weinstein benchmark (C01)", t01_ok, str(t01))

        # T02: Main chart hover -> ALL V2 oscillators (top + bottom rows!) show synced crosshair & identical date
        page.locator("#cs-chart-canvas-box").scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        box = page.locator("#cs-chart-canvas-box").bounding_box()
        page.mouse.move(box["x"] + box["width"] * 0.55, box["y"] + box["height"] * 0.5)
        page.wait_for_timeout(400)
        t02 = page.evaluate(
            """() => Array.from(document.querySelectorAll('#cql-v2-osc-wrap [data-osc-tip]')).map(el => ({
                id: el.getAttribute('data-osc-tip'),
                disp: el.style.display,
                date: (el.textContent || '').split(' · ')[0]
            }))"""
        )
        dates_t02 = {x["date"] for x in t02 if x["disp"] == "block" and x["date"]}
        t02_ok = len(t02) >= 5 and all(x["disp"] == "block" for x in t02) and len(dates_t02) == 1
        rec("T02 Main hover syncs ALL V2 oscillators incl. Laguerre & KAMA (C01/C02)", t02_ok, str(t02))
        if not is_live:
            try:
                v2_wrap = page.locator("#cql-v2-osc-wrap")
                if v2_wrap.count() and v2_wrap.is_visible():
                    v2_wrap.screenshot(path=r"C:\Users\SEC\.gemini\antigravity\brain\18dd6318-9058-4aa7-b218-7a02a127f90f\scratch\v236_v2_osc_crosshair_proof.png")
            except Exception:
                pass

        # T03: Direct hover on V2 CVD -> ALL sibling V2 oscillators (incl. Laguerre & KAMA) & V1 sync!
        cvd_cv = page.locator('#cql-v2-osc-wrap canvas[data-osc-id="cvd"]')
        cvd_cv.scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        cb = cvd_cv.bounding_box()
        page.mouse.move(cb["x"] + cb["width"] * 0.45, cb["y"] + cb["height"] * 0.5)
        page.wait_for_timeout(350)
        t03 = page.evaluate(
            """() => ({
                v2: Array.from(document.querySelectorAll('#cql-v2-osc-wrap [data-osc-tip]')).map(el => ({
                    id: el.getAttribute('data-osc-tip'),
                    disp: el.style.display,
                    date: (el.textContent || '').split(' · ')[0]
                })),
                v1Vis: Array.from(document.querySelectorAll('.cql-xhair-line')).filter(e => e.style.display === 'block').length
            })"""
        )
        dates_t03 = {x["date"] for x in t03["v2"] if x["disp"] == "block" and x["date"]}
        t03_ok = len(t03["v2"]) >= 5 and all(x["disp"] == "block" for x in t03["v2"]) and len(dates_t03) == 1 and t03["v1Vis"] >= 6
        rec("T03 Direct hover on V2 CVD syncs all V2 siblings & V1 panels (C02)", t03_ok, f"dates={dates_t03} v1Vis={t03['v1Vis']}")

        # T04: Direct hover on V2 Laguerre RSI -> ALL sibling V2 oscillators sync!
        eh_cv = page.locator('#cql-v2-osc-wrap canvas[data-osc-id="ehlers"]')
        eh_cv.scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        eb = eh_cv.bounding_box()
        page.mouse.move(eb["x"] + eb["width"] * 0.6, eb["y"] + eb["height"] * 0.5)
        page.wait_for_timeout(350)
        t04 = page.evaluate(
            """() => Array.from(document.querySelectorAll('#cql-v2-osc-wrap [data-osc-tip]')).map(el => ({
                id: el.getAttribute('data-osc-tip'),
                disp: el.style.display,
                date: (el.textContent || '').split(' · ')[0]
            }))"""
        )
        dates_t04 = {x["date"] for x in t04 if x["disp"] == "block" and x["date"]}
        t04_ok = len(t04) >= 5 and all(x["disp"] == "block" for x in t04) and len(dates_t04) == 1
        rec("T04 Direct hover on V2 Laguerre syncs all V2 siblings (C02)", t04_ok, f"dates={dates_t04}")

        # T05: Hover V1 MTF 6-split (including 1W higher TF) -> syncs back to V2 & main chart!
        mtf_sel = page.locator("#cql-mtf-tf-sel")
        if mtf_sel.count() and mtf_sel.is_visible():
            mtf_sel.select_option("1W")
            page.wait_for_timeout(500)
        mtf_cv = page.locator("#cql-mtf-cv-rsi")
        mtf_cv.scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        mb = mtf_cv.bounding_box()
        page.mouse.move(mb["x"] + mb["width"] * 0.65, mb["y"] + mb["height"] * 0.5)
        page.wait_for_timeout(400)
        t05 = page.evaluate(
            """() => ({
                mtfVis: Array.from(document.querySelectorAll('#cs-mtf-matrix-panel .cql-xhair-line')).filter(e => e.style.display === 'block').length,
                v2Block: Array.from(document.querySelectorAll('#cql-v2-osc-wrap [data-osc-tip]')).filter(e => e.style.display === 'block').length
            })"""
        )
        t05_ok = t05["mtfVis"] == 6 and t05["v2Block"] >= 5
        rec("T05 Hover V1 MTF 1W syncs all 6 MTF cards + all V2 oscillators (C03)", t05_ok, str(t05))

        # T06: Formula Studio lower oscillator bidirectional sync (incl. higher-TF causal match)
        cfs_ok = page.evaluate(
            """async () => {
                if (!window.ChartFormulaVault || !window.ChartFormulaStudio) return { ok: false, reason: 'no_cfs' };
                await window.ChartFormulaVault.init();
                await window.ChartFormulaVault.loadOfficialLibrary();
                const lib = window.ChartFormulaVault.getLibrary() || [];
                const lowers = lib.filter(f => f && f.kind === 'indicator' && f.scale === 'osc').slice(0, 2);
                for (const f of lowers) {
                    const inst = await window.ChartFormulaVault.installFromLibrary(f.id);
                    if (inst && inst.id) await window.ChartFormulaVault.setActive(inst.id, true);
                }
                window.ChartFormulaStudio.recomputeAllActive();
                return { ok: true, count: lowers.length };
            }"""
        )
        page.wait_for_timeout(600)
        # Trigger sync with a weekend date (causal <= fallback check!)
        t06 = page.evaluate(
            """() => {
                window.ChartFormulaStudio.syncCrosshairTime('2026-12-13');
                const tips = Array.from(document.querySelectorAll('#cfs-osc-wrap .cfs-osc-tip')).map(e => ({
                    disp: e.style.display, txt: (e.textContent || '').slice(0, 30)
                }));
                return tips;
            }"""
        )
        t06_ok = cfs_ok.get("ok") and len(t06) >= 1 and all(x["disp"] == "block" for x in t06)
        rec("T06 CFS lower oscillator causal fallback sync (C03)", t06_ok, str(t06))

        # T07: Blind Replay mode masks dates on V1 & V2 oscillator tooltips (zero date leak!)
        t07 = page.evaluate(
            """() => {
                document.body.classList.add('tv2-replay-blind');
                window.ChartQuantLabV2.syncCrosshairTime('2026-12-14');
                window.ChartQuantLab.syncCrosshairTime('2026-12-14');
                return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
                    const v2Txts = Array.from(document.querySelectorAll('#cql-v2-osc-wrap [data-osc-tip]')).map(e => e.textContent || '');
                    const v1Txts = Array.from(document.querySelectorAll('#cs-top5-osc-panel .cql-xhair-tip')).map(e => e.textContent || '');
                    document.body.classList.remove('tv2-replay-blind');
                    r({ v2Txts, v1Txts });
                })));
            }"""
        )
        has_date_leak = any("2026-" in s or "26.12" in s for s in (t07["v2Txts"] + t07["v1Txts"]))
        has_bar_mask = any("Bar #" in s for s in t07["v2Txts"]) and any("Bar #" in s for s in t07["v1Txts"])
        rec("T07 Blind Replay date masking in V1 & V2 crosshair tips (C02/C03)", (not has_date_leak) and has_bar_mask, str(t07))

        # T08: US (AAPL) + Crypto (KRW-ETH) with ALL V2 indicators -> 0 pageerror, 0 CSP
        page.evaluate("() => window.ChartScanner.selectStock('AAPL')")
        page.wait_for_timeout(2500)
        us_res = page.evaluate(
            "() => Object.keys((window.ChartQuantLabV2 && window.ChartQuantLabV2._debugState && window.ChartQuantLabV2._debugState.results) || {}).filter(k => !!window.ChartQuantLabV2._debugState.results[k]).length"
        )
        page.evaluate("() => window.ChartScanner.selectStock('KRW-ETH')")
        page.wait_for_timeout(2500)
        cr_res = page.evaluate(
            "() => Object.keys((window.ChartQuantLabV2 && window.ChartQuantLabV2._debugState && window.ChartQuantLabV2._debugState.results) || {}).filter(k => !!window.ChartQuantLabV2._debugState.results[k]).length"
        )
        t08_ok = us_res >= 14 and cr_res >= 14 and len(errors) == 0 and len(csp_viols) == 0
        rec("T08 Cross-market US/Crypto V2 all-15 + 0 pageerror + 0 CSP (C01/C04)", t08_ok, f"us={us_res} crypto={cr_res} errs={len(errors)} csp={len(csp_viols)}")

        browser.close()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nV236_SUMMARY: {passed}/{len(results)} PASS (errors={len(errors)}, csp={len(csp_viols)})")
    if errors:
        print("ERRORS:", errors)
    if csp_viols:
        print("CSP:", csp_viols)
    return 0 if passed == len(results) else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Live base URL, e.g. https://dajavata.com")
    args = ap.parse_args()
    if args.live:
        sys.exit(run_suite(args.live.rstrip("/"), is_live=True))
    proc, url = start_local_server()
    try:
        sys.exit(run_suite(url, is_live=False))
    finally:
        proc.terminate()


if __name__ == "__main__":
    main()
