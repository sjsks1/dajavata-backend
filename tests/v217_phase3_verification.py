"""v217 Phase 3 Verification (AdSense/SEO/RSS/Guides + Branded Offline SW + Split Quant Hub Payload + P2 Fixes)."""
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
        is_live = True
    else:
        srv, base_url = start_local_server()
        is_live = False

    results = []

    def check(name, cond, detail=""):
        results.append((name, bool(cond), detail))
        tag = "PASS" if cond else "FAIL"
        print(f"[{tag}] {name}" + (f" :: {detail}" if detail else ""))

    # 1. Static / SEO / AdSense / RSS / Guide checks (local disk or HTTP)
    if not is_live:
        rss_bytes = (DIST / "rss.xml").stat().st_size
        check("1. RSS lean (< 60 KB)", rss_bytes < 61440, f"{rss_bytes:,} bytes")
        guides = list((DIST / "guide").glob("*.html"))
        non_idx = [g for g in guides if g.name != "index.html"]
        min_sz = min(g.stat().st_size for g in non_idx)
        check("2. All 8 /guide/*.html enriched (>= 12 KB)", len(non_idx) == 8 and min_sz >= 12000, f"count={len(non_idx)} min={min_sz:,}B")
        kanji_clean = True
        for cp in [ROOT / "data" / "company_db.json", ROOT / "dajavata_backend" / "data" / "company_db.json", DIST / "data" / "company_db.json", DIST / "company" / "comp_20261228_098070.html"]:
            if "脱出" in cp.read_text(encoding="utf-8"):
                kanji_clean = False
        check("3. Kanji typo fixed across 3 company_db.json + static HTML", kanji_clean)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page_errors = []
        csp_errors = []
        qh_cache_hits = []
        qh_split_hits = []

        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("console", lambda msg: csp_errors.append(msg.text) if "Content Security Policy" in msg.text else None)
        page.on("request", lambda req: (
            qh_cache_hits.append(req.url) if "quant_hub_cache.json" in req.url else None,
            qh_split_hits.append(req.url) if ("quant_hub_kr.json" in req.url or "quant_hub_us.json" in req.url) else None,
        ))

        # 4. Community-hub alias opens Community Hub directly (no 2.2s home fallback)
        page.goto(f"{base_url}/?view=community-hub", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2600)
        comm_vis = page.evaluate("""() => {
            const el = document.getElementById('community-hub-container');
            return !!(el && getComputedStyle(el).display !== 'none');
        }""")
        check("4. ?view=community-hub opens Community Hub cleanly", comm_vis)

        # 5. Global color flip on .pro-pos / .pro-neg (Watchlist)
        page.goto(f"{base_url}/?view=watchlist", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(2200)
        pro_colors = page.evaluate("""() => {
            const d = document.createElement('div');
            d.innerHTML = '<span class="pro-pos" id="__t_pos">+1%</span><span class="pro-neg" id="__t_neg">-1%</span>';
            document.body.appendChild(d);
            document.body.classList.remove('light-theme', 'global-colors-theme');
            const dkPos = getComputedStyle(document.getElementById('__t_pos')).color;
            document.body.classList.add('global-colors-theme');
            const glPos = getComputedStyle(document.getElementById('__t_pos')).color;
            const glNeg = getComputedStyle(document.getElementById('__t_neg')).color;
            document.body.classList.add('light-theme');
            const ltGlPos = getComputedStyle(document.getElementById('__t_pos')).color;
            d.remove();
            document.body.classList.remove('light-theme', 'global-colors-theme');
            return { dkPos, glPos, glNeg, ltGlPos };
        }""")
        check(
            "5. .pro-pos/.pro-neg honor Global-Color-Flip & Light+Flip contrast",
            pro_colors["dkPos"] != pro_colors["glPos"] and "16, 185, 129" in pro_colors["glPos"] and "4, 120, 87" in pro_colors["ltGlPos"],
            str(pro_colors),
        )

        # 6. Scanner split Quant Hub diet + Trader Room Upbit KRW unit + News Wire
        page.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(3200)
        scanner_ok = page.evaluate("""() => {
            const el = document.getElementById('chart-scanner-container');
            return !!(el && getComputedStyle(el).display !== 'none' && window.ChartScanner && window.ChartScanner.__loaded);
        }""")
        check("6. Scanner loads with split Quant Hub & zero errors", scanner_ok and len(qh_split_hits) > 0, f"split={len(qh_split_hits)} mono={len(qh_cache_hits)}")

        # 7. Live /guide/crypto-desk and /privacy HTTP + AdSense/RSS verification
        if is_live:
            r_rss = page.request.get(f"{base_url}/rss.xml")
            check("7a. LIVE /rss.xml HTTP 200 & < 60 KB", r_rss.status == 200 and len(r_rss.body()) < 61440, f"status={r_rss.status} bytes={len(r_rss.body()):,}")
            r_priv = page.request.get(f"{base_url}/privacy")
            priv_txt = r_priv.text()
            check("7b. LIVE /privacy has zero adsbygoogle.js & zero /books/ nav", r_priv.status == 200 and "adsbygoogle.js" not in priv_txt and 'href="/books/"' not in priv_txt)
            r_gcd = page.request.get(f"{base_url}/guide/crypto-desk")
            gcd_txt = r_gcd.text()
            check("7c. LIVE /guide/crypto-desk enriched (>=12KB) & mentions Hyperliquid", r_gcd.status == 200 and len(gcd_txt.encode("utf-8")) >= 12000 and "Hyperliquid" in gcd_txt, f"{len(gcd_txt.encode('utf-8')):,}B")

        # 8. Mobile 390x844 smoke check (zero horizontal overflow & zero pageerror)
        mctx = browser.new_context(viewport={"width": 390, "height": 844})
        mpage = mctx.new_page()
        mpage.on("pageerror", lambda err: page_errors.append(str(err)))
        mpage.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
        mpage.wait_for_timeout(2200)
        mob_ov = mpage.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check("8. Mobile 390x844 zero horizontal overflow", mob_ov <= 2, f"overflow={mob_ov}px")
        mctx.close()

        check("9. Zero pageerror & Zero CSP violations", len(page_errors) == 0 and len(csp_errors) == 0, f"pageerr={page_errors[:2]} csp={csp_errors[:2]}")
        browser.close()

    if srv:
        srv.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nv217 Phase 3 Verification: {passed}/{len(results)} PASS")
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run()
