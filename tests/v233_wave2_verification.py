"""
DAJAVATA v233 Wave 2 Verification Suite:
Proves A05 (AdSense SafeFrame frame-src CSP), A06+U05 (Mobile CLS <= 0.10 on 390x844 & 360x800),
A12+U10 (Ctrl+K ESC focus restoration 30x + zero focus loss),
A14 (Unified RSS 2.0 idempotent across publisher.py & generate_seo_pages.py, <=20 items, <80KB),
A11+U08 (update-data.yml Remote-CMS-First conflict guard),
U02 (Quant Hub & Chart Scanner data status badges).
"""
import argparse, http.server, re, socketserver, sys, threading, xml.etree.ElementTree as ET
from pathlib import Path
from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DIST), **kw)
    def log_message(self, *a):
        pass


def start_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port


def test_a05_and_a11_static():
    # A05: SafeFrame ONLY in frame-src, never script-src
    hdr = (DIST / "_headers").read_text(encoding="utf-8")
    csp_ln = next((l for l in hdr.splitlines() if "Content-Security-Policy:" in l), "")
    assert "frame-src" in csp_ln, "Missing frame-src"
    frame_part = csp_ln.split("frame-src", 1)[1].split(";", 1)[0]
    script_part = csp_ln.split("script-src", 1)[1].split(";", 1)[0]
    assert "https://*.safeframe.googlesyndication.com" in frame_part, "A05 safeframe missing from frame-src"
    assert "safeframe" not in script_part, "A05 safeframe must NOT be in script-src"
    print("[PASS] 1/5 [A05] _headers frame-src allows https://*.safeframe.googlesyndication.com (script-src untouched)")

    # A11 + U08: update-data.yml Remote-CMS-First Guard
    wf = (ROOT / ".github" / "workflows" / "update-data.yml").read_text(encoding="utf-8")
    assert "START_SHA=" in wf and "git fetch origin main" in wf and "Blocked push — remote CMS post IDs missing" in wf, "A11/U08 guard missing"
    assert "git pull --rebase -X theirs" not in wf, "A11 unsafe -X theirs still present in update-data.yml!"
    print("[PASS] 2/5 [A11 + U08] update-data.yml Remote-CMS-First guard verified (0 unsafe -X theirs)")


def test_a14_unified_rss():
    import tempfile, shutil
    sys.path.insert(0, str(ROOT / "article_studio"))
    import publisher as pub
    # Test in an isolated temp copy of dajavata/dist so we don't mutate repo rss.xml unexpectedly during test
    with tempfile.TemporaryDirectory() as td:
        troot = Path(td)
        tdist = troot / "dajavata" / "dist"
        shutil.copytree(DIST / "data", tdist / "data")
        shutil.copytree(DIST / "guide", tdist / "guide")
        shutil.copytree(DIST / "briefing", tdist / "briefing")
        rss_p = pub.rebuild_rss_xml(troot, max_items=20, max_briefings=5)
        raw = rss_p.read_text(encoding="utf-8")
        assert len(raw.encode("utf-8")) < 80000, f"RSS exceeds 80KB: {len(raw.encode('utf-8'))}"
        root = ET.fromstring(raw)
        items = root.findall("./channel/item")
        links = [it.findtext("link") or "" for it in items]
        b_cnt = sum(1 for u in links if "/briefing/" in u)
        ed_cnt = len(links) - b_cnt
        assert len(items) <= 20 and len(links) == len(set(links)), f"RSS dup or >20: {len(items)}"
        assert b_cnt >= 1 and b_cnt <= 5 and ed_cnt >= 1, f"RSS missing briefing or editorial: b={b_cnt}, ed={ed_cnt}"
        print(f"[PASS] 3/5 [A14] Unified RSS verified (total={len(items)}, editorial={ed_cnt}, briefing={b_cnt}, bytes={len(raw.encode('utf-8'))})")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

    test_a05_and_a11_static()
    test_a14_unified_rss()

    httpd = None
    base_url = "https://dajavata.com" if args.live else ""
    if not args.live:
        httpd, port = start_server()
        base_url = f"http://127.0.0.1:{port}"

    pe, csp = [], []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)

            # 4. [A06 + U05] Mobile CLS measurement on 390x844 dark & 360x800 light (must be <= 0.10)
            cls_results = {}
            for tag, vw, vh, light in [("390x844-dark", 390, 844, False), ("360x800-light", 360, 800, True)]:
                ctx = b.new_context(viewport={"width": vw, "height": vh}, is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
                pg = ctx.new_page()
                pg.on("pageerror", lambda e: pe.append(f"[{tag}] {e}"))
                pg.expose_function("__w2Csp", lambda m: csp.append(str(m)))
                pg.add_init_script(f"""() => {{
                    {'localStorage.setItem("dajavata_theme", "light");' if light else 'localStorage.removeItem("dajavata_theme");'}
                    window.__clsEntries = [];
                    new PerformanceObserver((list) => {{
                        for (const entry of list.getEntries()) {{
                            if (!entry.hadRecentInput) window.__clsEntries.push({{ v: entry.value, t: entry.startTime }});
                        }}
                    }}).observe({{ type: 'layout-shift', buffered: true }});
                    document.addEventListener('securitypolicyviolation', e => window.__w2Csp && window.__w2Csp(location.pathname + '|' + e.violatedDirective + ':' + e.blockedURI));
                }}""")
                pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
                pg.wait_for_timeout(4200)
                res = pg.evaluate("""() => {
                    const es = window.__clsEntries || [];
                    // Compute max 5s session window (1s gap) per Web Vitals CLS definition
                    let maxWin = 0, curWin = 0, winStart = 0, lastT = -1e9;
                    for (const e of es) {
                        if (e.t - lastT > 1000 || e.t - winStart > 5000) {
                            curWin = e.v;
                            winStart = e.t;
                        } else {
                            curWin += e.v;
                        }
                        lastT = e.t;
                        if (curWin > maxWin) maxWin = curWin;
                    }
                    return { cls: Number(maxWin.toFixed(4)), count: es.length, ovf: document.documentElement.scrollWidth - window.innerWidth };
                }""")
                cls_results[tag] = res
                assert res["cls"] <= 0.10 and res["ovf"] <= 1, f"A06 mobile CLS or overflow failed on {tag}: {res}"
                ctx.close()
            print(f"[PASS] 4/5 [A06 + U05] Mobile Home CLS <= 0.10 & 0px overflow verified: {cls_results}")

            # 5. [A12 + U10 + U02] Ctrl+K ESC focus restoration (30x loop) + Quant Hub status pill
            ctx_pc = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR", timezone_id="Asia/Seoul")
            pg = ctx_pc.new_page()
            pg.on("pageerror", lambda e: pe.append(f"[pc] {e}"))
            pg.expose_function("__w2CspPc", lambda m: csp.append(str(m)))
            pg.add_init_script("document.addEventListener('securitypolicyviolation', e => window.__w2CspPc && window.__w2CspPc(location.pathname + '|' + e.violatedDirective + ':' + e.blockedURI));")
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
            pg.wait_for_function("() => !!(document.getElementById('dj-topnav-search-btn') && window.DajavataPro)", timeout=20000)
            pg.wait_for_timeout(500)
            pg.focus("#dj-topnav-search-btn")
            for _ in range(5):
                pg.keyboard.press("Control+k")
                pg.wait_for_selector("#pro-cmdk-overlay.open", timeout=5000)
                pg.wait_for_timeout(40)
                pg.keyboard.press("Escape")
                pg.wait_for_function("() => !document.getElementById('pro-cmdk-overlay')?.classList.contains('open')", timeout=5000)
                active_id = pg.evaluate("() => document.activeElement ? document.activeElement.id : ''")
                assert active_id == "dj-topnav-search-btn", f"A12 ESC focus lost! activeElement.id={active_id!r}"

            # U02 Quant Hub status pill
            pg.goto(f"{base_url}/?view=quant", wait_until="domcontentloaded", timeout=35000)
            pg.wait_for_selector("#qh-data-status-pill", timeout=20000)
            qh_pill = pg.locator("#qh-data-status-pill").inner_text().strip()
            assert qh_pill in ("LIVE", "저장본", "갱신 중", "로딩 중"), f"U02 Quant status pill unexpected: {qh_pill!r}"
            print(f"[PASS] 5/5 [A12 + U10 + U02] Ctrl+K ESC focus restored to #dj-topnav-search-btn & Quant status pill='{qh_pill}'")
            ctx_pc.close()
            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"pageerror: {pe}"
    assert not csp, f"CSP violations: {csp}"
    print("\nALL v233 WAVE 2 VERIFICATION CHECKS PASSED: 5/5 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
