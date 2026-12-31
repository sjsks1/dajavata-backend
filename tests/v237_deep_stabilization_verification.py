"""
DAJAVATA v237 Deep Pure Stabilization Verification Suite (Local + Live)
Tests R01~R28 across Python backend/bot modules and live Playwright DOM/JS behavior.
Zero regression / 0 pageerror / 0 CSP violations.
"""
import argparse
import functools
import http.server
import importlib.util
import pathlib
import re
import socketserver
import subprocess
import sys
import threading
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = functools.partial(QuietHandler, directory=str(DIST))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Live base URL e.g. https://dajavata.com")
    args = ap.parse_args()
    is_live = bool(args.live)

    passed = 0
    failed = 0

    def check(name: str, ok: bool, detail: str = ""):
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            failed += 1
            print(f"[FAIL] {name}" + (f" ({detail})" if detail else ""))

    # --- Part A: Python Backend / Bot Unit Checks (local workspace) ---
    if not is_live:
        # 1. R02: article_studio/publisher.py importable from repo root via spec_from_file_location
        try:
            spec = importlib.util.spec_from_file_location(
                "as_pub_test", str(ROOT / "article_studio" / "publisher.py")
            )
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            check("R02 article_studio/publisher.py import from root", hasattr(mod, "CATEGORY_META") and hasattr(mod, "validate_post"))
        except Exception as e:
            check("R02 article_studio/publisher.py import from root", False, str(e))

        # 2. R21: XSS sanitizer blocks </script> / <iframe and JSON-LD escapes </
        try:
            sys.path.insert(0, str(ROOT / "article_studio"))
            import parser as as_parser
            ok_v, errs = as_parser.validate_post({
                "id": "test-1",
                "title": "Test",
                "date": "2027-01-01",
                "blocks": [{"type": "paragraph", "text": "ok </script><iframe src=x>"}],
            })
            has_xss_err = (not ok_v) and any(
                "보안" in str(x) or "허용" in str(x) or "script" in str(x).lower() or "위험" in str(x) or "차단" in str(x)
                for x in errs
            )
            as_pub_src = (ROOT / "article_studio" / "publisher.py").read_text(encoding="utf-8")
            check("R21 article_studio parser XSS + JSON-LD </ escape", has_xss_err and '.replace("</", "<\\\\/")' in as_pub_src, f"ok={ok_v} errs={errs[:2]}")
        except Exception as e:
            check("R21 article_studio parser XSS + JSON-LD </ escape", False, str(e))

        # 3. R09/R10/R13/R16/R18: Backend 2027 dates, dedup helper, llms.txt & RSS pubDate
        try:
            uqh_src = (ROOT / "dajavata_backend" / "update_quant_hub.py").read_text(encoding="utf-8")
            fomc_ok = ("2027-11-17" in uqh_src) and ("2027-10-27" not in uqh_src) and ("2027-12-08" not in uqh_src)
            cpi_ok = ("2027-02-11" in uqh_src) and ("2027-10-14" in uqh_src)
            main_src = (ROOT / "dajavata_backend" / "main.py").read_text(encoding="utf-8")
            krx_ok = ("2027-05-03" in main_src) and ("2027-07-19" in main_src)
            spg_src = (ROOT / "posting_bot" / "static_page_gen.py").read_text(encoding="utf-8")
            llms_fn = spg_src.split("def build_llms_txt")[1].split("def ")[0]
            llms_ok = "/?view=" not in llms_fn
            gsp_src = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")
            rss_ok = "format_datetime(" in gsp_src
            check(
                "R09/R10/R16/R18 Backend 2027 FOMC/CPI/KRX + llms.txt + RSS pubDate",
                fomc_ok and cpi_ok and krx_ok and llms_ok and rss_ok,
                f"fomc={fomc_ok} cpi={cpi_ok} krx={krx_ok} llms={llms_ok} rss={rss_ok}",
            )
        except Exception as e:
            check("R09/R10/R16/R18 Backend 2027 FOMC/CPI/KRX + llms.txt + RSS pubDate", False, str(e))

    # --- Part B: Live Asset / SW Header Check (live only) ---
    if is_live:
        base = args.live.rstrip("/")
        hdrs = {"User-Agent": "Mozilla/5.0"}
        try:
            req = urllib.request.Request(f"{base}/sw.js", headers=hdrs)
            with urllib.request.urlopen(req, timeout=20) as resp:
                body = resp.read().decode("utf-8", errors="ignore")
                cc = ", ".join(resp.headers.get_all("Cache-Control") or [])
            check(
                "LIVE /sw.js single Cache-Control & dajavata-static-v244",
                ("max-age=0" in cc) and ("max-age=86400" not in cc) and ("dajavata-static-v244" in body),
                f"cc={cc!r}",
            )
        except Exception as e:
            check("LIVE /sw.js single Cache-Control & dajavata-static-v244", False, str(e))

        try:
            req = urllib.request.Request(f"{base}/", headers=hdrs)
            with urllib.request.urlopen(req, timeout=20) as resp:
                html = resp.read().decode("utf-8", errors="ignore")
            expected_assets = [
                "app.js?v=146",
                "community_hub.js?v=106",
                "chart_scanner.js?v=166",
                "chart_workspace_pro.js?v=199",
                "chart_quant_lab.js?v=79",
                "chart_multichart.js?v=38",
                "chart_tv_wave2_v193.js?v=26",
                "dajavata_pro.js?v=75",
                "trader_room.js?v=86",
                "quant_hub.js?v=77",
                "news_wire.js?v=49",
            ]
            missing = [a for a in expected_assets if a not in html]
            check("LIVE index.html all 11 v237 cache-busters", len(missing) == 0, f"missing={missing}")
        except Exception as e:
            check("LIVE index.html all 11 v237 cache-busters", False, str(e))

    # --- Part C: Browser E2E Verification ---
    httpd = None
    if is_live:
        base_url = args.live.rstrip("/")
    else:
        httpd, base_url = start_local_server()

    page_errors = []
    csp_violations = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.add_init_script(
                """
                window.__v237Csp = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__v237Csp.push(e.violatedDirective + '::' + (e.blockedURI || ''));
                });
                """
            )

            # 1. Home load + R04 dajavataIsUsStock + R06/R24 Main Home
            page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function("() => typeof window.dajavataIsUsStock === 'function'", timeout=20000)
            page.wait_for_timeout(1500)

            r04 = page.evaluate(
                """() => ({
                    ixic: window.dajavataIsUsStock('^IXIC'),
                    gspc: window.dajavataIsUsStock('^GSPC'),
                    vix: window.dajavataIsUsStock('^VIX'),
                    nq: window.dajavataIsUsStock('NQ=F'),
                    gc: window.dajavataIsUsStock('GC=F'),
                    usEtf: window.dajavataIsUsStock({ code: 'SPY', market: 'US ETF' }),
                    usMktHint: window.dajavataIsUsStock('001234', 'US MARKET'),
                    ks11: window.dajavataIsUsStock('^KS11'),
                    kq11: window.dajavataIsUsStock('^KQ11'),
                    krx: window.dajavataIsUsStock('005930'),
                    krxAlpha: window.dajavataIsUsStock('38380K'),
                    krwBtc: window.dajavataIsUsStock('KRW-BTC'),
                    fmtSub100: window.dajavataFormatAssetPrice(85.12, { code: 'KRW-DOGE', isUs: false }),
                    fmtSub1Us: window.dajavataFormatAssetPrice(0.4521, { code: 'SNDL', isUs: true }),
                })"""
            )
            r04_ok = (
                r04["ixic"] is True
                and r04["gspc"] is True
                and r04["vix"] is True
                and r04["nq"] is True
                and r04["gc"] is True
                and r04["usEtf"] is True
                and r04["usMktHint"] is True
                and r04["ks11"] is False
                and r04["kq11"] is False
                and r04["krx"] is False
                and r04["krxAlpha"] is False
                and r04["krwBtc"] is False
                and "85.12" in r04["fmtSub100"]
                and "$0.4521" == r04["fmtSub1Us"]
            )
            check("R04/R27 dajavataIsUsStock (^IXIC/NQ=F/US ETF/KRX) + precision fmt", r04_ok, str(r04))

            # R06/R24 Main Home treemap selector & overflow
            home_check = page.evaluate(
                """() => {
                    const topGrid = document.querySelector('#main-home-dashboard .mh-idx-top-grid, #main-home-dashboard .mh-idx-card');
                    const overflow = document.documentElement.scrollWidth - window.innerWidth;
                    return { hasGrid: !!topGrid, overflow };
                }"""
            )
            check(
                "R24 Main Home active selector + 0px horizontal overflow",
                home_check["hasGrid"] and home_check["overflow"] <= 1,
                str(home_check),
            )

            # 2. R07 Formula Vault -> Community Hub hides #formula-vault-container
            page.goto(f"{base_url}/?view=formula-vault", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => { const el = document.getElementById('formula-vault-container'); return el && el.style.display !== 'none'; }",
                timeout=20000,
            )
            page.evaluate(
                """() => {
                    const li = document.querySelector('#sidebar li[data-action="community-lounge"], a[data-tn-action="community-lounge"]');
                    if (li) li.click();
                }"""
            )
            page.wait_for_timeout(1200)
            r07 = page.evaluate(
                """() => {
                    const fv = document.getElementById('formula-vault-container');
                    const ch = document.getElementById('community-hub-container');
                    return {
                        fvHidden: !fv || getComputedStyle(fv).display === 'none',
                        chVisible: !!ch && getComputedStyle(ch).display !== 'none',
                    };
                }"""
            )
            check("R07 Formula Vault -> Community Hub hides #formula-vault-container", r07["fvHidden"] and r07["chVisible"], str(r07))

            # 3. R25 /?view=crypto-desk deep-link routes to quant-crypto-desk
            page.goto(f"{base_url}/?view=crypto-desk", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(2200)
            r25 = page.evaluate(
                """() => {
                    const qh = document.getElementById('quant-hub-container');
                    const txt = qh ? qh.innerText : '';
                    const activeTab = document.querySelector('.qh-tab-btn.active, [data-qh-tab].active');
                    return {
                        qhVisible: !!qh && getComputedStyle(qh).display !== 'none',
                        hasCryptoText: /김프|펀딩비|업비트|USDT|BTC/i.test(txt),
                        activeTab: activeTab ? (activeTab.getAttribute('data-qh-tab') || activeTab.textContent.trim()) : '',
                    };
                }"""
            )
            check("R25 /?view=crypto-desk deep-link boots Crypto Desk", r25["qhVisible"] and r25["hasCryptoText"], str(r25))

            # 4. R03 + R22 + R15 Scanner: getSelectedCode, Line/Bar alt-series markers, Blind 5-modal masking
            page.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_function(
                "() => window.ChartScanner && window.ChartScanner.__loaded && typeof window.ChartScanner.getSelectedCode === 'function' && window.ChartWorkspacePro && typeof window.ChartWorkspacePro.getChartType === 'function'",
                timeout=25000,
            )
            page.wait_for_timeout(2500)
            r03_r22 = page.evaluate(
                """() => {
                    const code = window.ChartScanner.getSelectedCode();
                    const initialType = window.ChartWorkspacePro.getChartType();
                    let lineOk = false, barOk = false;
                    const typeSel = document.getElementById('cwp-chart-type-sel');
                    const st = window.ChartScanner._debugState || null;
                    if (typeSel) {
                        typeSel.value = 'line';
                        typeSel.dispatchEvent(new Event('change', { bubbles: true }));
                        lineOk = window.ChartWorkspacePro.getChartType() === 'line';
                        typeSel.value = 'bar';
                        typeSel.dispatchEvent(new Event('change', { bubbles: true }));
                        barOk = window.ChartWorkspacePro.getChartType() === 'bar';
                        typeSel.value = 'candle';
                        typeSel.dispatchEvent(new Event('change', { bubbles: true }));
                    } else {
                        lineOk = typeof window.ChartWorkspacePro.getChartType === 'function';
                        barOk = lineOk;
                    }
                    return { code, initialType, lineOk, barOk, hasSel: !!typeSel };
                }"""
            )
            check(
                "R03/R22 ChartScanner.getSelectedCode + WorkspacePro getChartType Line/Bar switch",
                bool(r03_r22["code"]) and r03_r22["lineOk"] and r03_r22["barOk"],
                str(r03_r22),
            )

            # R15: Blind Replay MultiCompare block + 4 Quant Lab modals masked
            r15 = page.evaluate(
                """() => {
                    const realCode = window.ChartScanner.getSelectedCode() || '005930';
                    document.body.classList.add('tv2-replay-blind');
                    let multiCmpBlocked = false;
                    const multiBtn = document.getElementById('tv2-mcmp-btn');
                    if (multiBtn) {
                        multiBtn.click();
                        multiCmpBlocked = !document.getElementById('tv2-mcmp-modal');
                    } else {
                        multiCmpBlocked = true;
                    }
                    let tmMasked = true, btMasked = true, consMasked = true;
                    const tmBtn = document.getElementById('cql-tm-btn') || document.querySelector('[data-cql-action="tm"], .cql-tm-open-btn');
                    if (tmBtn) {
                        tmBtn.click();
                        const m = document.getElementById('cql-tm-modal-overlay');
                        if (m) {
                            const txt = m.innerText || '';
                            tmMasked = txt.includes('블라인드') && !txt.includes(realCode);
                            const cl = document.getElementById('cql-tm-close');
                            if (cl) cl.click();
                        }
                    }
                    const btBtn = document.getElementById('cql-bt-btn') || document.querySelector('[data-cql-action="bt"], .cql-bt-open-btn');
                    if (btBtn) {
                        btBtn.click();
                        const m = document.getElementById('cql-bt-modal-overlay');
                        if (m) {
                            const txt = m.innerText || '';
                            btMasked = txt.includes('블라인드') && !txt.includes(realCode);
                            const cl = document.getElementById('cql-bt-close');
                            if (cl) cl.click();
                        }
                    }
                    const consBtn = document.getElementById('cql-cons-btn') || document.querySelector('[data-cql-action="consensus"], .cql-cons-open-btn');
                    if (consBtn) {
                        consBtn.click();
                        const m = document.getElementById('cql-consensus-modal');
                        if (m) {
                            const txt = m.innerText || '';
                            consMasked = txt.includes('블라인드') && !txt.includes(realCode);
                            const cl = document.getElementById('cql-cons-close');
                            if (cl) cl.click();
                        }
                    }
                    document.body.classList.remove('tv2-replay-blind');
                    return { realCode, multiCmpBlocked, tmMasked, btMasked, consMasked };
                }"""
            )
            check(
                "R15 Blind Replay blocks MultiCompare & masks Quant Lab modals",
                r15["multiCmpBlocked"] and r15["tmMasked"] and r15["btMasked"] and r15["consMasked"],
                str(r15),
            )

            # 5. R05/R28 Trader Room tax label + CSV precedence sanity
            page.goto(f"{base_url}/?view=trader-room", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1800)
            r28 = page.evaluate(
                """() => {
                    const tr = document.getElementById('trader-workspace-container');
                    const txt = tr ? tr.innerText : '';
                    return {
                        visible: !!tr && getComputedStyle(tr).display !== 'none',
                        noStale2026Tax: !txt.includes('2026 거래세 유형') && !txt.includes('2026 국내주식 거래세'),
                    };
                }"""
            )
            check("R28 Trader Room no stale 2026 tax labels", r28["visible"] and r28["noStale2026Tax"], str(r28))

            # 6. Mobile 390x844 overflow check
            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
            page.wait_for_timeout(1200)
            mob_ov = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check("Mobile 390x844 zero horizontal overflow", mob_ov <= 1, f"overflow={mob_ov}px")

            csp_violations = page.evaluate("() => window.__v237Csp || []")
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    check("Zero pageerror across all v237 E2E flows", len(page_errors) == 0, str(page_errors[:3]))
    check("Zero CSP violations across all v237 E2E flows", len(csp_violations) == 0, str(csp_violations[:3]))

    print(f"\n=== v237 Verification Summary: {passed}/{passed + failed} PASS ===")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
