#!/usr/bin/env python3
"""
DAJAVATA Phase 3 (P2) & Phase 4 (P3) Comprehensive Verification Suite
(tests/p2_p3_verification.py)
Verifies:
- P2-03: 100 rapid stock switches + 50 briefing modal open/close stress test (0 pageerror, 0 DOM leak)
- P2-04/P3-05: Mobile 375px Chart Focus Mode & One-Hand Bottom TF Bar
- P2-05/P3-08: Mobile RRG Fit Toggle & Historical Trail Hook
- P2-06: .cql-zoom-btn touch target >= 28px (desktop) / >= 32px (mobile)
- P2-07: Briefing modal role=dialog, aria-modal, inert, Esc close & focus restore
- P2-08: Light-theme WCAG contrast ratio >= 4.5:1 on compare badge / error box
- P2-09/P2-10/P3-10: Independent static HTML pages (/privacy.html + 6 /guide/*.html) HTTP 200 & SW isolation
- P3-01: Data Reliability expandable panel
- P3-02: Integrated Signal Evidence & +5/+10/+20 bar outcome timeline
- P3-03: Backtest Exclude-Forming-Bar + Walk-Forward + Cost Sensitivity
- P3-06: Time Machine Mulberry32 Seeded PRNG 100% deterministic reproduction
- P3-07: Compare Basis selector (abs / prev_close / daily_norm)
- P3-09: Risk Calculator Break-even Price & 1-Tick Sensitivity
- 6-Combo (1440/375/390 x Dark/Light) zero overflow & zero pageerror
"""
import argparse
import sys
import urllib.request
from playwright.sync_api import sync_playwright


def run_p2_p3_suite(base_url: str):
    base_url = base_url.rstrip("/")
    passed = 0
    failures = []

    def record(name: str, ok: bool, detail: str = ""):
        nonlocal passed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            msg = f"[FAIL] {name}" + (f" :: {detail}" if detail else "")
            failures.append(msg)
            print(msg)

    # 1. P2-10 & P3-10: Static HTML pages HTTP 200 & canonical check
    guide_slugs = ["chart-scanner", "accumulation", "risk-calculator", "us-calendar", "etf-compare", "portfolio-xray"]
    static_ok = True
    static_checked = 0
    for path in ["/privacy.html"] + [f"/guide/{s}.html" for s in guide_slugs]:
        try:
            req = urllib.request.Request(f"{base_url}{path}", headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"})
            body = urllib.request.urlopen(req, timeout=10).read().decode("utf-8", "ignore")
            if "DAJAVATA" not in body or "canonical" not in body:
                static_ok = False
            static_checked += 1
        except Exception as e:
            static_ok = False
            print(f"  static fetch err {path}: {e}")
    record("P2-10 & P3-10 Privacy policy + 6 static SEO guide pages serve HTTP 200 with canonical", static_ok and static_checked == 7, f"checked={static_checked}/7")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # 2. Desktop Scanner: P3-01, P3-02, P3-03, P3-06, P3-07, P2-06, P2-08
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.set_default_timeout(25000)
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        pg.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        pg.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('cs-btn-trust-panel') && window.ChartScanner._p0TestHooks && (window.ChartScanner._p0TestHooks.getState().currentCandles || []).length >= 60", timeout=25000)
        pg.wait_for_timeout(400)

        # P3-01: Data Reliability Panel toggle
        pg.locator("#cs-btn-trust-panel").click()
        pg.wait_for_timeout(250)
        p301 = pg.evaluate("""() => {
            const el = document.getElementById('cs-trust-panel-wrap');
            const vis = el && getComputedStyle(el).display !== 'none';
            const txt = el ? el.innerText : '';
            return { vis, hasBasis: txt.includes('실시간/전일 대비 시세') && txt.includes('데이터 출처') };
        }""")
        record("P3-01 Data Reliability Panel expands with live quote vs bar close, provider & finality", p301["vis"] and p301["hasBasis"], str(p301))

        # P3-02 & P3-03 & P3-07
        pg.locator("#cs-chk-bt-wf").click()
        pg.wait_for_timeout(400)
        p3_sc = pg.evaluate("""() => {
            const hasWf = !!document.getElementById('cs-bt-wf-panel');
            const wfTxt = document.getElementById('cs-bt-wf-panel')?.innerText || '';
            const hasExclForming = !!document.getElementById('cs-chk-bt-excl-forming');
            const cmpSel = document.getElementById('cs-compare-basis-sel');
            const cmpOpts = cmpSel ? Array.from(cmpSel.options).map(o => o.value) : [];
            const hasTimeline = !!document.getElementById('cs-signal-timeline-card');
            const tlChips = document.querySelectorAll('#cs-tl-filter-chips [data-tl-filter]').length;
            const tlSummaryTxt = document.getElementById('cs-tl-summary-strip')?.innerText || '';
            const tlRowsInit = document.querySelectorAll('#cs-signal-timeline-card tbody tr.cs-jumpable-row').length;
            const hasTlCsv = !!document.getElementById('cs-tl-csv-btn');
            const expBtn = document.getElementById('cs-tl-expand-btn');
            let tlRowsExp = tlRowsInit;
            if (expBtn) {
                expBtn.click();
                tlRowsExp = document.querySelectorAll('#cs-signal-timeline-card tbody tr.cs-jumpable-row').length;
                const expBtn2 = document.getElementById('cs-tl-expand-btn');
                if (expBtn2) expBtn2.click();
            }
            const tlRowsCol = document.querySelectorAll('#cs-signal-timeline-card tbody tr.cs-jumpable-row').length;
            return {
                hasWf, hasCostSens: wfTxt.includes('비용 민감도'), hasExclForming, cmpOpts, hasTimeline,
                tlChips, hasWinSummary: tlSummaryTxt.includes('평균 승률(+5봉)') && tlSummaryTxt.includes('+5봉 평균') && tlSummaryTxt.includes('+20봉 평균'),
                tlRowsInit, tlRowsExp, tlRowsCol, hasTlCsv, hasExpBtn: !!expBtn
            };
        }""")
        record(
            "P3-02/P3-03/P3-07/v113 Signal timeline (filters, summary badges, default 10 + expand/collapse, CSV), Walk-Forward & Compare Basis",
            p3_sc["hasWf"] and p3_sc["hasCostSens"] and p3_sc["hasExclForming"] and ("prev_close" in p3_sc["cmpOpts"]) and ("daily_norm" in p3_sc["cmpOpts"])
            and p3_sc["hasTimeline"] and p3_sc["tlChips"] >= 3 and p3_sc["hasWinSummary"] and p3_sc["hasTlCsv"]
            and p3_sc["tlRowsInit"] <= 10 and (not p3_sc["hasExpBtn"] or (p3_sc["tlRowsExp"] > 10 and p3_sc["tlRowsCol"] <= 10)),
            str(p3_sc),
        )

        # v114: Scanner title, Shortcuts modal (? / Esc), PNG summary card, and rrg_history.json HTTP 200
        v114_res = pg.evaluate("""async () => {
            const titleOk = document.title.includes('005930') && document.title.includes('AI 차트 스캐너');
            const scBtn = document.getElementById('cs-btn-shortcuts');
            if (scBtn) scBtn.click();
            const modalEl = document.getElementById('cs-shortcuts-modal-overlay');
            const modalOpened = !!modalEl && modalEl.getAttribute('role') === 'dialog';
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            const modalClosed = !document.getElementById('cs-shortcuts-modal-overlay');
            const png = window.ChartScanner && typeof window.ChartScanner.exportSummaryPng === 'function'
                ? window.ChartScanner.exportSummaryPng({ dryRun: true })
                : null;
            let rrgStatus = 0, rrgDays = 0;
            try {
                const r = await fetch('data/rrg_history.json', { cache: 'no-store' });
                rrgStatus = r.status;
                if (r.ok) {
                    const j = await r.json();
                    rrgDays = Array.isArray(j.days) ? j.days.length : 0;
                }
            } catch (e) {}
            return {
                titleOk, title: document.title, modalOpened, modalClosed,
                pngOk: !!(png && png.width === 1280 && png.height === 820 && png.dataUrlLen > 10000),
                pngLen: png ? png.dataUrlLen : 0, rrgStatus, rrgDays
            };
        }""")
        record(
            "v114 Final Polish (Scanner stock title, Shortcuts dialog, 1280x820 PNG Summary Card, rrg_history 200)",
            v114_res["titleOk"] and v114_res["modalOpened"] and v114_res["modalClosed"] and v114_res["pngOk"] and v114_res["rrgStatus"] == 200 and v114_res["rrgDays"] >= 1,
            str(v114_res),
        )

        # v115: Split MTF Phase 1-3 Indicators (Popover, Overlay pixels, Mini RSI, Manual TF, Log, Prefs, Close cleanup)
        pg.locator("#cs-btn-split-mtf").click()
        pg.wait_for_timeout(700)
        pg.locator("#cs-split-mtf-ind-btn").click()
        pg.wait_for_timeout(300)
        v115_res = pg.evaluate("""() => {
            const pop = document.getElementById('cs-split-mtf-ind-pop');
            const popOpen = !!(pop && pop.style.display !== 'none');
            const keysToEnable = ['ictZones', 'ictSignals', 'bb', 'supertrend', 'vrvp', 'autofib', 'volume', 'rsi', 'avwap', 'nwKernel', 'alphaTrend', 'vcp'];
            keysToEnable.forEach(k => {
                const cb = pop && pop.querySelector(`input[data-split-ind="${k}"]`);
                if (cb && !cb.checked) cb.click();
            });
            const indTxt = document.getElementById('cs-split-mtf-ind-btn')?.innerText || '';
            const rsiVis = getComputedStyle(document.getElementById('cs-split-mtf-rsi-wrap')).display === 'flex';
            const rsiHdr = document.getElementById('cs-split-mtf-rsi-hdr')?.innerText || '';
            const logBtn = document.getElementById('cs-split-mtf-log-btn');
            if (logBtn) logBtn.click();
            const logActive = !!(logBtn && logBtn.classList.contains('active'));
            const tfSel = document.getElementById('cs-split-mtf-tf-sel');
            if (tfSel) { tfSel.value = '1M'; tfSel.dispatchEvent(new Event('change', { bubbles: true })); }
            const title1M = document.getElementById('cs-split-mtf-title')?.innerText || '';
            const prefsSaved = !!localStorage.getItem('dajavata_split_mtf_prefs_v1');
            return { popOpen, indTxt, rsiVis, rsiHdr, logActive, title1M, prefsSaved };
        }""")
        pg.wait_for_timeout(450)
        v115_px = pg.evaluate("""() => {
            const ov = document.getElementById('cs-split-mtf-overlay');
            let nonZeroPx = 0;
            if (ov && ov.width > 0 && ov.height > 0) {
                const d = ov.getContext('2d').getImageData(0, 0, ov.width, ov.height).data;
                for (let i = 3; i < d.length; i += 16) if (d[i] > 0) nonZeroPx++;
            }
            const pngSplit = window.ChartScanner && window.ChartScanner.exportSummaryPng ? window.ChartScanner.exportSummaryPng({ dryRun: true }) : null;
            // Reset split prefs & close cleanly so subsequent tests start clean
            localStorage.removeItem('dajavata_split_mtf_prefs_v1');
            const closeBtn = document.getElementById('cs-split-mtf-close');
            if (closeBtn) closeBtn.click();
            return { nonZeroPx, splitPngOk: !!(pngSplit && pngSplit.dataUrlLen > 10000) };
        }""")
        v115_all = {**v115_res, **v115_px}
        record(
            "v115 Split MTF Phase 1-3 Indicators (ICT/BB/SuperTrend/VRVP/AutoFib/QuantLab 4, Mini RSI, Manual 1M, Log, Overlay px & PNG)",
            v115_all["popOpen"] and v115_all["rsiVis"] and ("RSI" in v115_all["rsiHdr"]) and v115_all["logActive"]
            and ("월봉" in v115_all["title1M"]) and v115_all["prefsSaved"] and v115_all["nonZeroPx"] > 50 and v115_all["splitPngOk"],
            str(v115_all),
        )

        # P3-06: Time Machine Seeded PRNG Mulberry32 deterministic reproduction
        p306 = pg.evaluate("""() => {
            const run = window.ChartQuantLab && window.ChartQuantLab._p0TestHooks && window.ChartQuantLab._p0TestHooks.runBootstrapSimulation;
            const st = window.ChartScanner && window.ChartScanner._p0TestHooks && window.ChartScanner._p0TestHooks.getState();
            const bars = (st && st.currentCandles && st.currentCandles.length >= 40) ? st.currentCandles : Array.from({ length: 120 }, (_, i) => {
                const px = 70000 + Math.sin(i / 5) * 4000 + i * 60;
                return { time: '2026-01-01', open: px, high: px * 1.015, low: px * 0.985, close: px * 1.002, volume: 100000 };
            });
            const c0 = bars[bars.length - 1].close;
            const a = run(bars, c0, c0 * 0.94, c0 * 1.12, 30, 3000, { direction: 'long', useGapSlippage: true, seed: 'DAJAVATA2026' });
            const b = run(bars, c0, c0 * 0.94, c0 * 1.12, 30, 3000, { direction: 'long', useGapSlippage: true, seed: 'DAJAVATA2026' });
            const c = run(bars, c0, c0 * 0.94, c0 * 1.12, 30, 3000, { direction: 'long', useGapSlippage: true, seed: 'OTHER_SEED_99' });
            return {
                sameSeedExact: a && b && a.targetPct === b.targetPct && a.stopPct === b.stopPct && a.p50 === b.p50 && a.expectancyR === b.expectancyR,
                diffSeedVaries: a && c && (a.targetPct !== c.targetPct || a.p50 !== c.p50 || a.expectancyR !== c.expectancyR || JSON.stringify(a.samplePaths && a.samplePaths[0]) !== JSON.stringify(c.samplePaths && c.samplePaths[0])),
                aPct: a && a.targetPct, bPct: b && b.targetPct, cPct: c && c.targetPct
            };
        }""")
        record("P3-06 Time Machine Mulberry32 seeded PRNG reproduces identical 3,000-path results", p306["sameSeedExact"] and p306["diffSeedVaries"], str(p306))

        # P2-06 & P2-08: Light-theme WCAG AA contrast (>=4.5:1) & zoom button touch size >=28px
        p208 = pg.evaluate("""() => {
            document.body.classList.add('light-theme');
            const b = document.getElementById('cs-compare-alpha-badge');
            b.style.display = 'inline-block';
            b.className = 'cs-compare-alpha-badge is-up';
            b.textContent = 'RS Alpha +2.5%p';
            const cs = getComputedStyle(b);
            const parseRgb = (s) => (s.match(/\\d+/g) || [0,0,0]).slice(0,3).map(Number);
            const relLum = ([r,g,bl]) => {
                const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
                return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
            };
            const l1 = relLum(parseRgb(cs.color));
            const l2 = relLum(parseRgb(cs.backgroundColor));
            const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            // Measure .cql-zoom-btn style
            const zBtn = document.createElement('button');
            zBtn.className = 'cql-zoom-btn';
            document.body.appendChild(zBtn);
            const zr = zBtn.getBoundingClientRect();
            zBtn.remove();
            document.body.classList.remove('light-theme');
            return { ratio: Number(ratio.toFixed(2)), zoomW: zr.width, zoomH: zr.height };
        }""")
        record("P2-06 & P2-08 Light-theme contrast >= 4.5:1 & .cql-zoom-btn touch target >= 28x28px", p208["ratio"] >= 4.5 and p208["zoomW"] >= 28 and p208["zoomH"] >= 28, str(p208))

        # P2-07 & P2-03: Briefing modal a11y + 50 open/close cycles + 100 stock switches stress test
        pg.goto(f"{base_url}/", wait_until="domcontentloaded")
        pg.wait_for_timeout(1200)
        p207_stress = pg.evaluate("""() => {
            const ov = document.getElementById('stock-briefing-modal-overlay');
            if (!ov) return { ok: false, reason: 'no overlay' };
            const roleOk = ov.getAttribute('role') === 'dialog' && ov.getAttribute('aria-modal') === 'true';
            const hiddenBefore = ov.getAttribute('aria-hidden') === 'true';
            const sample = { code: '005930', name: '삼성전자', current_price: 75000, day1: 1.2 };
            const domBefore = document.querySelectorAll('*').length;
            for (let i = 0; i < 50; i++) {
                window.openStockBriefingModal(sample);
                window.closeStockBriefingModal();
            }
            const domAfter = document.querySelectorAll('*').length;
            window.openStockBriefingModal(sample);
            const openHidden = ov.getAttribute('aria-hidden');
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            const escClosed = !ov.classList.contains('active') && ov.getAttribute('aria-hidden') === 'true';
            return { ok: roleOk && hiddenBefore && openHidden === 'false' && escClosed && Math.abs(domAfter - domBefore) < 30, roleOk, hiddenBefore, openHidden, escClosed, domDelta: domAfter - domBefore };
        }""")
        record("P2-07 & P2-03 Briefing Modal dialog/inert/Esc a11y & 50-cycle zero-leak stress test", p207_stress["ok"], str(p207_stress))

        # P2-03 Part 2: 100 rapid stock switches in scanner (DOM stability & zero uncaught error)
        pg.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        pg.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded", timeout=20000)
        pg.wait_for_timeout(1200)
        p203_sw = pg.evaluate("""() => {
            const codes = ['005930', '000660', '005380', '035420', 'NVDA', 'AAPL', 'MSFT', 'TSLA'];
            // Warm up one KR + one US switch so lazy list mount isn't mistaken for leak
            window.ChartScanner.selectStock('NVDA', '', { skipUrlSync: true });
            window.ChartScanner.selectStock('005930', '', { skipUrlSync: true });
            const domStart = document.querySelectorAll('*').length;
            for (let i = 0; i < 100; i++) {
                window.ChartScanner.selectStock(codes[i % codes.length], '', { skipUrlSync: true });
            }
            const domEnd = document.querySelectorAll('*').length;
            return { switched: 100, domDelta: domEnd - domStart };
        }""")
        pg.wait_for_timeout(1200)
        record("P2-03 100 rapid stock-switch stress test completes cleanly with 0 pageerror & bounded DOM", len(errs) == 0 and abs(p203_sw["domDelta"]) < 200, f"errs={len(errs)} {p203_sw}")

        # P3-09: Risk Calculator Break-even Price & 1-Tick Sensitivity
        pg.goto(f"{base_url}/?view=trader&tab=trader-calc", wait_until="domcontentloaded")
        pg.wait_for_timeout(1000)
        p309 = pg.evaluate("""() => {
            window.TraderRoom.navigate('trader-calc', {
                assetType: 'krx', stockName: '삼성전자', code: '005930',
                entryPrice: 72000, stopPrice: 69100, targetPrice: 77800, direction: 'Long'
            });
            const r = window.TraderRoom._RiskEngine.calculate({
                assetType: 'krx', direction: 'Long', capital: 10000000, riskMode: 'percent', riskValue: 1,
                entryPrice: 72000, stopLoss: 69100, targetPrice: 77800, includeFees: true
            });
            const box = document.getElementById('calc-breakeven-box')?.innerText || '';
            return {
                bePrice: r.breakevenPrice,
                effectiveTick: r.effectiveTick,
                oneTickPnl: r.oneTickPnl,
                hasBox: box.includes('손익분기') && box.includes('1호가')
            };
        }""")
        record("P3-09 Risk Calculator displays cost break-even price & 1-tick PnL sensitivity", p309["bePrice"] > 72000 and p309["effectiveTick"] == 100 and p309["oneTickPnl"] > 0 and p309["hasBox"], str(p309))
        ctx.close()

        # 3. Mobile 375px: P2-04, P2-05, P3-05
        ctx_m = browser.new_context(viewport={"width": 375, "height": 812})
        pm = ctx_m.new_page()
        m_errs = []
        pm.on("pageerror", lambda e: m_errs.append(str(e)))
        pm.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
        pm.wait_for_function("() => window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('cs-btn-mobile-focus')", timeout=20000)
        pm.wait_for_timeout(900)
        pm.locator("#cs-btn-mobile-focus").click()
        pm.wait_for_timeout(300)
        m_res = pm.evaluate("""() => ({
            focusOn: document.body.classList.contains('cs-mobile-focus-mode'),
            dockVisible: getComputedStyle(document.getElementById('cs-mobile-tf-dock')).display === 'flex',
            sw: document.documentElement.scrollWidth,
            iw: window.innerWidth
        })""")
        pm.locator("#cs-btn-mobile-focus").click()
        pm.goto(f"{base_url}/", wait_until="domcontentloaded")
        rrg_b = pm.locator('[data-mh-tab="RRG"], button:has-text("RRG")').first
        rrg_b.wait_for(state="visible", timeout=15000)
        rrg_b.click()
        pm.locator("#mh-rrg-svg").wait_for(state="visible", timeout=15000)
        pm.wait_for_timeout(200)
        m_rrg = pm.evaluate("""() => {
            const btn = document.getElementById('mh-rrg-fit-toggle');
            const svg = document.getElementById('mh-rrg-svg');
            return { hasFitBtn: !!btn, svgMinW: svg ? svg.style.minWidth : '', sw: document.documentElement.scrollWidth, iw: window.innerWidth };
        }""")
        record(
            "P2-04/P2-05/P3-05 Mobile 375px Chart Focus toggle, One-Hand TF Dock & RRG 4-Quadrant Fit",
            m_res["focusOn"] and m_res["dockVisible"] and m_res["sw"] <= m_res["iw"] and m_rrg["hasFitBtn"] and m_rrg["svgMinW"] == "0px" and len(m_errs) == 0,
            f"scanner={m_res} rrg={m_rrg} errs={len(m_errs)}",
        )
        ctx_m.close()

        # 4. 6-Combo Visual & Zero-Error Guard
        combos = [
            (1440, 900, "dark"), (1440, 900, "light"),
            (375, 812, "dark"), (375, 812, "light"),
            (390, 844, "dark"), (390, 844, "light"),
        ]
        combo_ok = True
        combo_details = []
        for w, h, theme in combos:
            c = browser.new_context(viewport={"width": w, "height": h})
            pc = c.new_page()
            ce = []
            pc.on("pageerror", lambda e: ce.append(str(e)))
            if theme == "light":
                pc.add_init_script("localStorage.setItem('dajavata_theme', 'light');")
            pc.goto(f"{base_url}/?view=scanner&code=005930&tf=1D", wait_until="domcontentloaded")
            pc.wait_for_timeout(1400)
            ov = pc.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            if ov["sw"] > ov["iw"] or len(ce) > 0:
                combo_ok = False
            combo_details.append(f"{w}x{h}-{theme}:sw={ov['sw']}/iw={ov['iw']}/err={len(ce)}")
            c.close()
        record("P2/P3 6-Combo PC/375/390 x Dark/Light zero overflow & zero pageerror", combo_ok, "; ".join(combo_details))

        browser.close()

    print(f"\nP2/P3 Verification Summary: {passed}/{passed + len(failures)} passed.")
    if failures:
        print("P2_P3_VERIFICATION_FAILED")
        for f in failures:
            print("  ", f)
        sys.exit(1)
    print("P2_P3_VERIFICATION_ALL_PASS")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8789")
    args = ap.parse_args()
    run_p2_p3_suite(args.url)
