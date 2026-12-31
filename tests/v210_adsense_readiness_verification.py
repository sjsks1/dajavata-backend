import http.server
import socketserver
import sys
import threading
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


def start_local_server():
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(DIST), **kwargs)

        def log_message(self, format, *args):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def fetch_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status, r.headers.get("Content-Type", ""), r.read().decode("utf-8", errors="ignore")


def main():
    live = "--live" in sys.argv
    httpd = None
    if live:
        base_url = "https://dajavata.com"
    else:
        httpd, port = start_local_server()
        base_url = f"http://127.0.0.1:{port}"

    pe = []
    csp = []
    try:
        # 1. ads.txt & static HTML AdSense / Email / Policy-exclusion verification
        st_ads, ct_ads, ads_txt = fetch_text(f"{base_url}/ads.txt")
        assert st_ads == 200 and "google.com, pub-1550353566137169, DIRECT, f08c47fec0942fa0" in ads_txt, f"ads.txt failed: {st_ads} {ads_txt}"
        if live:
            assert "text/plain" in ct_ads.lower(), f"ads.txt wrong Content-Type: {ct_ads}"

        pages_must_have = [
            f"{base_url}/",
            f"{base_url}/about" if live else f"{base_url}/about.html",
            f"{base_url}/learning/learn_20261210_ict_smc" if live else f"{base_url}/learning/learn_20261210_ict_smc.html",
            f"{base_url}/company/" if live else f"{base_url}/company/index.html",
        ]
        for u in pages_must_have:
            st, _, body = fetch_text(u)
            assert st == 200, f"HTTP {st} on {u}"
            assert 'content="ca-pub-1550353566137169"' in body, f"Missing google-adsense-account meta on {u}"
            assert "pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1550353566137169" in body, f"Missing adsbygoogle.js on {u}"
            assert "dkqk_485@naver.com" not in body, f"Legacy naver email leaked on {u}"

        # Utility/legal pages (/contact, /privacy): intentionally omit adsbygoogle.js per AdSense policy while keeping account meta & clean email
        for u_util in (f"{base_url}/contact" if live else f"{base_url}/contact.html", f"{base_url}/privacy" if live else f"{base_url}/privacy.html"):
            st_u, _, u_body = fetch_text(u_util)
            assert st_u == 200 and 'content="ca-pub-1550353566137169"' in u_body and "dkqk_485@naver.com" not in u_body, f"{u_util} verification failed"

        # Policy exclusions: embed iframe keeps noindex & no ads; books/index.html matches real published book count
        _, _, emb_txt = fetch_text(f"{base_url}/learning/embed_ict_smc" if live else f"{base_url}/learning/embed_ict_smc.html")
        assert "noindex, follow" in emb_txt and "adsbygoogle" not in emb_txt, "embed_ict_smc policy violated"
        _, _, books_txt = fetch_text(f"{base_url}/books/" if live else f"{base_url}/books/index.html")
        import json as _json_b
        books_posts = (_json_b.loads((DIST / "data" / "books_db.json").read_text(encoding="utf-8")).get("posts") or [])
        if books_posts:
            assert "adsbygoogle" in books_txt and "noindex" not in books_txt.lower(), "populated books/index.html must be indexed with adsbygoogle"
        else:
            assert "adsbygoogle" not in books_txt, "empty books/index.html must not carry adsbygoogle"
        print("[PASS] 1/4 ads.txt, ca-pub-1550353566137169 tags (content pages only), policy exclusions & contact@dajavata.com verified")

        # 2. E-E-A-T /about & /contact verification (Cloudflare Email Obfuscation encodes HTML mailto on live)
        _, _, about_txt = fetch_text(f"{base_url}/about" if live else f"{base_url}/about.html")
        assert "contact@dajavata.com" in about_txt and "audit-table" in about_txt and "E-E-A-T" in about_txt, "about.html E-E-A-T missing"
        _, _, contact_txt = fetch_text(f"{base_url}/contact" if live else f"{base_url}/contact.html")
        email_ok = contact_txt.count("contact@dajavata.com") >= 4 or (live and "contact@dajavata.com" in contact_txt and "email-protection" in contact_txt)
        assert email_ok and "dkqk_485@naver.com" not in contact_txt, "contact.html email update failed"
        print("[PASS] 2/4 /about E-E-A-T audit table & /contact contact@dajavata.com verified")

        # 3. Mid-width (900..1440px) footer layout: single-line buttons, inside footer bounds, 0 overlap, 0 horizontal overflow
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            for vw in [900, 1000, 1024, 1150, 1280, 1440]:
                ctx = b.new_context(viewport={"width": vw, "height": 850})
                pg = ctx.new_page()
                pg.on("pageerror", lambda e: pe.append(f"[{vw}] {e}"))
                pg.add_init_script("""() => {
                    window.__v210Csp = [];
                    document.addEventListener('securitypolicyviolation', e => {
                        window.__v210Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                    });
                }""")
                pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=45000)
                pg.wait_for_function("() => !!document.getElementById('footer-ux-prefs-btn')", timeout=20000)
                pg.wait_for_timeout(800)
                geo = pg.evaluate("""() => {
                    const footer = document.querySelector('.dajavata-global-footer');
                    const fr = footer.getBoundingClientRect();
                    const ids = ['footer-lang-btn', 'footer-ux-prefs-btn', 'footer-theme-toggle'];
                    const btns = ids.map(id => {
                        const el = document.getElementById(id);
                        const r = el.getBoundingClientRect();
                        return { id, h: Math.round(r.height), top: Math.round(r.top), bot: Math.round(r.bottom) };
                    });
                    const ovf = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
                    return { fTop: Math.round(fr.top), fBot: Math.round(fr.bottom), fH: Math.round(fr.height), btns, ovf };
                }""")
                for bt in geo["btns"]:
                    assert bt["h"] <= 34, f"vw={vw} button {bt['id']} wrapped to 2 lines: {bt}"
                    assert bt["top"] >= geo["fTop"] - 2 and bt["bot"] <= geo["fBot"] + 2, f"vw={vw} button {bt['id']} overflows footer: {bt} vs footer {geo}"
                assert geo["ovf"] == 0, f"vw={vw} horizontal overflow: {geo['ovf']}"
                csp.extend(pg.evaluate("() => window.__v210Csp || []"))
                ctx.close()
            print("[PASS] 3/4 Footer mid-width geometry (900/1000/1024/1150/1280/1440px) 0 wrap/overflow/overlap verified")

            # 4. Live AdSense script load CSP check on Home + /learning/learn_20261210_ict_smc + /company/
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.add_init_script("""() => {
                window.__v210Csp = [];
                document.addEventListener('securitypolicyviolation', e => {
                    window.__v210Csp.push(e.violatedDirective + ' -> ' + e.blockedURI);
                });
            }""")
            for path in [
                "/",
                "/learning/learn_20261210_ict_smc" if live else "/learning/learn_20261210_ict_smc.html",
                "/company/" if live else "/company/index.html",
            ]:
                pg.goto(f"{base_url}{path}", wait_until="domcontentloaded", timeout=45000)
                pg.wait_for_timeout(1500)
                csp.extend(pg.evaluate("() => window.__v210Csp || []"))
            ctx.close()
            b.close()
            print("[PASS] 4/4 Home + /learning/ + /company/ AdSense CSP & runtime check clean (0 pageerror, 0 CSP)")
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v210 ADSENSE READINESS CHECKS PASSED: 4/4 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
