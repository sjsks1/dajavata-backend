"""
DAJAVATA Phase 1 axe-core WCAG Contrast & Accessibility Gate
Injects local tools/node_tools/node_modules/axe-core/axe.min.js into Playwright
and audits PC/Mobile × Dark/Light views without touching any production code.
"""
import argparse, http.server, json, socketserver, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
AXE_JS = ROOT / "tools" / "node_tools" / "node_modules" / "axe-core" / "axe.min.js"

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DIST), **kw)
    def log_message(self, *a):
        pass

def start_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="", help="Existing server URL (starts local server if omitted)")
    ap.add_argument("--strict", action="store_true", help="Fail if critical/serious violations > threshold")
    args = ap.parse_args()

    if not AXE_JS.exists():
        print(f"[ERROR] axe.min.js not found at {AXE_JS}")
        sys.exit(2)
    axe_src = AXE_JS.read_text(encoding="utf-8")

    httpd = None
    base = args.base_url.rstrip("/")
    if not base:
        httpd, port = start_server()
        base = f"http://127.0.0.1:{port}"

    views = ["/", "/?view=scanner", "/?view=quant", "/?view=market-note", "/?view=news-wire", "/?view=trader"]
    profiles = [
        ("desktop-dark", {"width": 1440, "height": 900}, False, False),
        ("desktop-light", {"width": 1440, "height": 900}, False, True),
        ("mobile-390-light", {"width": 390, "height": 844}, True, True),
    ]
    summary = []
    total_critical = 0
    total_contrast_nodes = 0

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            for pname, vp, mob, light in profiles:
                ctx = browser.new_context(viewport=vp, is_mobile=mob, has_touch=mob, locale="ko-KR", timezone_id="Asia/Seoul")
                page = ctx.new_page()
                for v in views:
                    page.goto(base + v, wait_until="domcontentloaded", timeout=25000)
                    page.wait_for_timeout(1400)
                    if light:
                        page.evaluate("() => document.body.classList.add('light-theme')")
                        page.wait_for_timeout(150)
                    page.add_script_tag(content=axe_src)
                    res = page.evaluate("""async () => {
                        const r = await axe.run(document, {
                            runOnly: { type: 'rule', values: ['color-contrast', 'button-name', 'image-alt', 'html-has-lang', 'document-title'] }
                        });
                        return r.violations.map(v => ({
                            id: v.id,
                            impact: v.impact,
                            count: v.nodes.length,
                            samples: v.nodes.slice(0, 3).map(n => ({
                                target: (n.target || []).join(' '),
                                msg: (n.failureSummary || '').split('\\n').slice(0, 2).join(' ')
                            }))
                        }));
                    }""")
                    c_nodes = sum(x["count"] for x in res if x["id"] == "color-contrast")
                    crit = sum(x["count"] for x in res if x["impact"] == "critical")
                    total_critical += crit
                    total_contrast_nodes += c_nodes
                    summary.append((pname, v, c_nodes, crit, res))
                ctx.close()
            browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    print(f"=== axe-core WCAG Audit ({len(profiles)} profiles x {len(views)} views) ===")
    for pname, v, c_nodes, crit, res in summary:
        print(f"  {pname:17s} {v:20s} | contrast_issues={c_nodes:3d} | critical={crit:2d}")
        for item in res:
            if item["count"] > 0 and (item["impact"] == "critical" or item["id"] == "color-contrast"):
                for s in item["samples"][:2]:
                    print(f"      [{item['id']}] {s['target']} -> {s['msg'][:110]}")
    print(f"\nTOTAL: color-contrast nodes={total_contrast_nodes}, critical={total_critical}")
    if args.strict and (total_critical > 0 or total_contrast_nodes > 0):
        sys.exit(1)
    print("AXE_CONTRAST_GATE_DONE")

if __name__ == "__main__":
    main()
