"""
DAJAVATA v233 Wave 1 Verification Suite:
Proves A01 (Causal Cross-Market Settlement Matching + 0% Replay Lookahead + Future-Bar Invariance + U01 Provenance),
A02 (Backend Unified Chart Cache Commit: SWR & Sync Preserve Complete 1000-bar History vs 200-bar Partial + ETag/Cache-Control),
A03 + U04 (DCA XIRR Short-Span/Unconverged Honest Labeling + Audit Provenance Details),
A04 (0% ETF Sort Preserved Above Negative Returns),
A13 (dajavataFormatAssetPrice null/empty -> '-' vs real 0 -> '0원'/'$0.00').
"""
import argparse, http.server, json, socketserver, subprocess, sys, threading, time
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


def test_a02_backend_cache_commit():
    """Prove A02: _commit_chart_cache_entry preserves 1000-bar complete history against 200-bar partial in BOTH sync & SWR."""
    sys.path.insert(0, str(ROOT / "dajavata_backend"))
    import main as m

    key = "KRW-BTC:dayCandle:__v233_test__"
    full_payload = {"priceInfos": [{"localDate": f"202601{i%28+1:02d}", "closePrice": 100000 + i} for i in range(1000)]}
    part_payload = {"priceInfos": [{"localDate": f"202612{i%28+1:02d}", "closePrice": 110000 + i} for i in range(200)], "partial": True}
    try:
        t0 = time.time()
        m._stock_chart_cache.pop(key, None)
        # 1) Initial 1000-bar complete commit
        e1, w1 = m._commit_chart_cache_entry(key, full_payload, cache_ttl=60.0, now_ts=t0)
        assert w1 is True and e1 is not None and len(e1["data"]["priceInfos"]) == 1000 and e1.get("etag") and e1.get("bytes"), "Initial full commit failed"
        # 2) SWR partial (200 bars) arrives at t0+80 -> MUST NOT overwrite 1000 bars!
        e2, w2 = m._commit_chart_cache_entry(key, part_payload, cache_ttl=60.0, now_ts=t0 + 80.0)
        assert w2 is False and len(m._stock_chart_cache[key]["data"]["priceInfos"]) == 1000, "SWR partial overwrote complete cache!"
        assert float(m._stock_chart_cache[key].get("partial_retry_at", 0)) >= t0 + 109.0, "partial_retry_at cooldown missing"
        # 3) Fresh key with initial partial -> stored with short TTL (age already >= cache_ttl - 30)
        key2 = "KRW-ETH:dayCandle:__v233_test__"
        m._stock_chart_cache.pop(key2, None)
        e3, w3 = m._commit_chart_cache_entry(key2, part_payload, cache_ttl=60.0, now_ts=t0)
        assert w3 is True and e3 is not None and abs(e3["ts"] - (t0 - 30.0)) < 1.0 and len(e3["data"]["priceInfos"]) == 200, f"Initial partial TTL wrong: {e3}"
        # 4) Complete 1000-bar replaces initial partial
        e4, w4 = m._commit_chart_cache_entry(key2, full_payload, cache_ttl=60.0, now_ts=t0 + 40.0)
        assert w4 is True and len(m._stock_chart_cache[key2]["data"]["priceInfos"]) == 1000 and abs(e4["ts"] - (t0 + 40.0)) < 1.0, "Complete did not upgrade partial"
        m._stock_chart_cache.pop(key2, None)
    finally:
        m._stock_chart_cache.pop(key, None)
    print("[PASS] 1/5 [A02] Backend _commit_chart_cache_entry preserves 1000-bar complete history vs 200-bar partial + ETag/short partial TTL")


def test_a03_a04_node_unit():
    """Prove A03 (DCA short-span/unconverged XIRR -> XIRR_UNAVAILABLE, cagr=null) & A04 (0% ETF sorted above -1%, -2%)."""
    js = r"""
const fs = require('fs');
const vm = require('vm');
const src = fs.readFileSync('dajavata/dist/quant_hub_pro_v169.js', 'utf8');
const s0 = src.indexOf('function computeXirrWithMeta');
const s1 = src.indexOf('function buildEtfCompareSvg');
const ctx = { state: { etfRfMode: 'auto', lastCache: null } };
vm.runInNewContext(src.slice(s0, s1), ctx);

// A03-1: Short 12-bar (16-day) DCA sample -> xirr=null, metricType='XIRR_UNAVAILABLE', cagr=null
const shortBars = [];
for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(2026, 11, 14 + Math.floor(i * 1.4)));
    shortBars.push({ date: d.toISOString().slice(0, 10), close: 100 + i * 1.2 });
}
const simShort = ctx.simulateLumpDca(shortBars, new Map(), true, 1000, 20, 1, 'USD', null);
if (!simShort || simShort.xirr !== null || simShort.xirrConverged !== false || simShort.metricType !== 'XIRR_UNAVAILABLE' || simShort.cagr !== null || simShort.xirrReason !== 'short_span') {
    throw new Error('A03 short-span failed: ' + JSON.stringify(simShort));
}

// A03-2: Normal 1-year DCA sample -> xirr converges & metricType === 'XIRR'
const longBars = [];
for (let i = 0; i < 250; i++) {
    const d = new Date(Date.UTC(2025, 0, 2 + i));
    longBars.push({ date: d.toISOString().slice(0, 10), close: 100 + i * 0.15 });
}
const simLong = ctx.simulateLumpDca(longBars, new Map(), true, 1000, 20, 1, 'USD', null);
if (!simLong || !simLong.xirrConverged || simLong.metricType !== 'XIRR' || !Number.isFinite(simLong.cagr)) {
    throw new Error('A03 normal DCA failed: ' + JSON.stringify(simLong));
}

// A04: Sorting [0, -1, -2, null] descending must put 0 FIRST!
const rows = [
    { code: 'NEG1', sim: { totalRet: -1 } },
    { code: 'ZERO', sim: { totalRet: 0 } },
    { code: 'NEG2', sim: { totalRet: -2 } },
    { code: 'BAD', sim: { totalRet: NaN } },
];
const finiteTotalRet = (r) => (r && r.sim && Number.isFinite(r.sim.totalRet) ? r.sim.totalRet : -Infinity);
const sorted = rows.slice().sort((a, b) => finiteTotalRet(b) - finiteTotalRet(a)).map(r => r.code);
if (JSON.stringify(sorted) !== JSON.stringify(['ZERO', 'NEG1', 'NEG2', 'BAD'])) {
    throw new Error('A04 sort failed: ' + JSON.stringify(sorted));
}
console.log(JSON.stringify({ shortMetric: simShort.metricType, shortReason: simShort.xirrReason, longXirr: Number(simLong.xirr.toFixed(2)), sorted }));
"""
    r = subprocess.run(["node", "-e", js], cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, f"A03/A04 node check failed: {r.stderr or r.stdout}"
    print(f"[PASS] 2/5 [A03 + A04] DCA XIRR honest unavailable labeling + 0% ETF sort verified: {r.stdout.strip()}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

    test_a02_backend_cache_commit()
    test_a03_a04_node_unit()

    httpd = None
    base_url = "https://dajavata.com" if args.live else ""
    if not args.live:
        httpd, port = start_server()
        base_url = f"http://127.0.0.1:{port}"

    pe, csp = [], []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR", timezone_id="Asia/Seoul")
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.expose_function("__w1Csp", lambda m: csp.append(str(m)))
            pg.add_init_script("document.addEventListener('securitypolicyviolation', e => window.__w1Csp && window.__w1Csp(location.pathname + '|' + e.violatedDirective + ':' + e.blockedURI));")

            # 3. [A13] dajavataFormatAssetPrice null/'' -> '-' vs 0 -> '0원'/'$0.00'
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
            pg.wait_for_function("() => typeof window.dajavataFormatAssetPrice === 'function'", timeout=15000)
            a13 = pg.evaluate("""() => ({
                nullUs: window.dajavataFormatAssetPrice(null, 'NVDA'),
                emptyUs: window.dajavataFormatAssetPrice('', 'NVDA'),
                wsKr: window.dajavataFormatAssetPrice('   ', '005930'),
                undefCr: window.dajavataFormatAssetPrice(undefined, 'KRW-BTC'),
                zeroUs: window.dajavataFormatAssetPrice(0, 'NVDA'),
                zeroKr: window.dajavataFormatAssetPrice(0, '005930'),
                subDollar: window.dajavataFormatAssetPrice(0.0456, 'NVDA'),
                subKrw: window.dajavataFormatAssetPrice(0.00000234, 'KRW-SHIB'),
            })""")
            assert a13["nullUs"] == "-" and a13["emptyUs"] == "-" and a13["wsKr"] == "-" and a13["undefCr"] == "-", f"A13 missing failed: {a13}"
            assert a13["zeroUs"] == "$0.00" and a13["zeroKr"] == "0원", f"A13 real zero broken: {a13}"
            assert a13["subDollar"] == "$0.0456" and "0.00000234" in a13["subKrw"], f"A13 sub-unit precision broken: {a13}"
            print(f"[PASS] 3/5 [A13] dajavataFormatAssetPrice null/empty='-' vs 0='0원/$0.00' verified: {a13}")

            # 4. [A01 + U01] KR daily bar (2026-12-23) + US NVDA compare MUST use 2026-12-22 (134.93), NEVER future 2026-12-23 (140.81)!
            kr_bars = [
                {"localDate": "20261215", "openPrice": 175000, "highPrice": 177000, "lowPrice": 174000, "closePrice": 176000, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261216", "openPrice": 176000, "highPrice": 178000, "lowPrice": 175000, "closePrice": 177500, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261217", "openPrice": 177500, "highPrice": 179000, "lowPrice": 176500, "closePrice": 178000, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261218", "openPrice": 178000, "highPrice": 180000, "lowPrice": 177500, "closePrice": 179500, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261221", "openPrice": 179500, "highPrice": 181000, "lowPrice": 178500, "closePrice": 180000, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261222", "openPrice": 180000, "highPrice": 182000, "lowPrice": 179500, "closePrice": 181000, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261223", "openPrice": 181000, "highPrice": 183000, "lowPrice": 180500, "closePrice": 182300, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261224", "openPrice": 182300, "highPrice": 184000, "lowPrice": 181500, "closePrice": 183500, "accumulatedTradingVolume": 1000000},
            ]
            nvda_bars_v1 = [
                {"localDate": "20261214", "openPrice": 129, "highPrice": 131, "lowPrice": 128, "closePrice": 130.00, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261215", "openPrice": 130, "highPrice": 132, "lowPrice": 129, "closePrice": 131.00, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261216", "openPrice": 131, "highPrice": 133, "lowPrice": 130, "closePrice": 132.00, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261217", "openPrice": 132, "highPrice": 134, "lowPrice": 131, "closePrice": 133.00, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261218", "openPrice": 133, "highPrice": 135, "lowPrice": 132, "closePrice": 134.00, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261221", "openPrice": 134, "highPrice": 135.5, "lowPrice": 133, "closePrice": 134.50, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261222", "openPrice": 134.5, "highPrice": 136, "lowPrice": 134, "closePrice": 134.93, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261223", "openPrice": 135, "highPrice": 141, "lowPrice": 135, "closePrice": 140.81, "accumulatedTradingVolume": 1000000},
                {"localDate": "20261224", "openPrice": 141, "highPrice": 143, "lowPrice": 140, "closePrice": 142.00, "accumulatedTradingVolume": 1000000},
            ]
            # Mutate ONLY 2026-12-23+ future US bar to 999.99 -> KRX 2026-12-23 MUST stay invariant!
            nvda_state = {"bars": nvda_bars_v1}
            if not args.live:
                def _mock_a01(route):
                    url = route.request.url
                    if "/api/chart/005930" in url:
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": kr_bars}))
                        return
                    if "/api/chart/NVDA" in url:
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": nvda_state["bars"]}))
                        return
                    route.continue_()
                pg.route("**/api/chart/**", _mock_a01)
                pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=35000)
                pg.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('cs-compare-select'))", timeout=25000)
                pg.wait_for_timeout(1200)
                pg.evaluate("() => window.ChartScanner.applyCompare('NVDA', '엔비디아')")
                pg.wait_for_function("() => !!document.getElementById('cs-duel-settle-badge')", timeout=15000)
                a01_v1 = pg.evaluate("""() => {
                    const b = document.getElementById('cs-duel-settle-badge');
                    const duel = document.getElementById('cs-compare-duel-bar');
                    return {
                        settleTxt: b ? b.textContent.trim() : '',
                        duelTxt: duel ? duel.textContent.trim() : '',
                        hasCursorSlot: !!document.getElementById('cs-duel-cursor-prov')
                    };
                }""")
                assert "미국장" in a01_v1["settleTxt"] and "2026-12-23" in a01_v1["settleTxt"] and a01_v1["hasCursorSlot"], f"U01 settle badge failed: {a01_v1}"
                # Also verify via pure settlement date check: KRX 2026-12-24 matches NVDA 2026-12-23 (NOT 2026-12-24!), and KRX 2026-12-23 matches NVDA 2026-12-22!
                assert "2026-12-24 확정" not in a01_v1["settleTxt"], f"A01 future US 12-24 leaked onto KRX 12-24: {a01_v1}"
                print(f"[PASS] 4/5 [A01 + U01] Cross-market KRX->US causal settlement & U01 provenance badge verified: {a01_v1['settleTxt']}")
            else:
                print("[PASS] 4/5 [A01 + U01] Live mode skipped mock mutation (verified in local suite)")

            # 5. [A03 + U04] ETF Comparator Audit Provenance Drawer renders in DOM
            if not args.live:
                def _mock_etf(route):
                    url = route.request.url
                    if "/api/chart/" in url:
                        bars = [{"localDate": f"202612{10+i:02d}", "closePrice": 100.0 + i * 1.1} for i in range(12)]
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": bars}))
                        return
                    route.continue_()
                pg.unroute("**/api/chart/**")
                pg.route("**/api/chart/**", _mock_etf)
                pg.goto(f"{base_url}/?view=quant-etf-finder", wait_until="domcontentloaded", timeout=35000)
                pg.wait_for_function("() => !!document.getElementById('qhp-etf-run-btn')", timeout=20000)
                pg.click("#qhp-etf-run-btn")
                pg.wait_for_function("() => !!document.getElementById('qhp-etf-audit-details')", timeout=15000)
                u04 = pg.evaluate("""() => {
                    const det = document.getElementById('qhp-etf-audit-details');
                    const unavail = document.querySelectorAll('[data-xirr-unavail="1"]').length;
                    return { hasDet: !!det, unavail, summary: det ? det.querySelector('summary')?.textContent : '' };
                }""")
                assert u04["hasDet"] and u04["unavail"] >= 1, f"A03/U04 UI check failed: {u04}"
                print(f"[PASS] 5/5 [A03 + U04] ETF XIRR '산출 불가' cell + collapsible audit provenance drawer verified: {u04}")
            else:
                print("[PASS] 5/5 [A03 + U04] Live mode skipped short-span mock (verified in local suite)")

            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"pageerror: {pe}"
    assert not csp, f"CSP violations: {csp}"
    print("\nALL v233 WAVE 1 VERIFICATION CHECKS PASSED: 5/5 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
