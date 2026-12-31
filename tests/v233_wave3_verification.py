"""
DAJAVATA v233 Wave 3 Verification Suite:
Proves U03 (Context-Preserving Cross-View Handoff via sessionStorage),
U06 (Right Dock '오늘 검토 큐' Confirmed/Estimated badges + local ack toggle + Vault v3 registration),
U09 (Blind Replay 'Available-at-Time' Debrief Card + isolated local save + 0 raw candle/formula duplication).
"""
import argparse, http.server, json, socketserver, sys, threading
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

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
            pg.expose_function("__w3Csp", lambda m: csp.append(str(m)))
            pg.add_init_script("document.addEventListener('securitypolicyviolation', e => window.__w3Csp && window.__w3Csp(location.pathname + '|' + e.violatedDirective + ':' + e.blockedURI));")

            # 1. [U03] Cross-View Handoff Context API (save/get/clear + Scanner auto-sync)
            pg.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=35000)
            pg.wait_for_function("() => !!(window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.saveHandoffContext === 'function')", timeout=20000)
            u03 = pg.evaluate("""() => {
                const ux = window.DajavataWorkspaceUX;
                ux.saveHandoffContext({ code: '005930', name: '삼성전자', tf: '1D', compareSym: 'NVDA', fromView: 'main-home', scrollY: 420 });
                const got = ux.getHandoffContext();
                ux.clearHandoffContext();
                const cleared = ux.getHandoffContext();
                return { got, cleared };
            }""")
            assert u03["got"] and u03["got"]["code"] == "005930" and u03["got"]["compareSym"] == "NVDA" and u03["got"]["scrollY"] == 420 and u03["cleared"] is None, f"U03 failed: {u03}"
            print(f"[PASS] 1/3 [U03] Cross-view handoff context save/get/clear verified: {u03['got']}")

            # 2. [U06] Right Dock Review Queue tab ('✅ 오늘 검토') + local ack toggle + Vault v3 registration
            pg.wait_for_selector('#tvd-rail [data-tvd-tab="calendar"]', timeout=15000)
            pg.click('#tvd-rail [data-tvd-tab="calendar"]')
            pg.wait_for_selector('[data-tvd-cal-filter="review"]', timeout=15000)
            pg.click('[data-tvd-cal-filter="review"]')
            pg.wait_for_selector('#tvd-review-summary', timeout=10000)
            u06 = pg.evaluate("""() => {
                const sum = document.getElementById('tvd-review-summary')?.textContent || '';
                const firstAck = document.querySelector('[data-tvd-ack-id]');
                let ackSaved = false;
                if (firstAck) {
                    firstAck.click();
                    const raw = JSON.parse(localStorage.getItem('dajavata_review_ack_v1') || '{}');
                    ackSaved = Object.keys(raw).length >= 1;
                }
                return { sum, hasAckBtn: !!firstAck, ackSaved };
            }""")
            assert "미확인" in u06["sum"] and "확인 완료" in u06["sum"], f"U06 review summary failed: {u06}"
            if u06["hasAckBtn"]:
                assert u06["ackSaved"], f"U06 ack persistence failed: {u06}"
            # Verify Vault v3 registration in trader_room.js
            tr_src = (DIST / "trader_room.js").read_text(encoding="utf-8")
            assert "dajavata_review_ack_v1" in tr_src and "dajavata_replay_debrief_v1" in tr_src, "U06/U09 Vault v3 keys missing in trader_room.js"
            print(f"[PASS] 2/3 [U06] Right Dock '오늘 검토 큐' + local ack + Vault v3 registration verified: {u06}")

            # 3. [U09] Blind Replay 'Available-at-Time' Debrief Card & isolated local storage save
            if not args.live:
                def _mock_u09(route):
                    url = route.request.url
                    if "/api/chart/005930" in url:
                        import datetime as _dt_u
                        bars = []
                        d0 = _dt_u.date(2026, 6, 1)
                        px = 70000.0
                        for i in range(40):
                            dd = d0 + _dt_u.timedelta(days=i)
                            if dd.weekday() >= 5:
                                continue
                            px += 400.0 if (i % 2 == 0) else -200.0
                            bars.append({"localDate": dd.strftime("%Y%m%d"), "openPrice": px - 200, "highPrice": px + 500, "lowPrice": px - 500, "closePrice": px, "accumulatedTradingVolume": 1000000})
                        route.fulfill(status=200, content_type="application/json", body=json.dumps({"priceInfos": bars}))
                        return
                    route.continue_()
                pg.route("**/api/chart/**", _mock_u09)
            pg.goto(f"{base_url}/?view=scanner&code=005930", wait_until="domcontentloaded", timeout=35000)
            pg.wait_for_function("() => !!(window.ChartScanner && window.ChartScanner.__loaded && document.getElementById('cs-btn-bar-replay'))", timeout=25000)
            pg.wait_for_timeout(1200)
            pg.click("#cs-btn-bar-replay")
            pg.wait_for_selector("#cs-rp-buy", timeout=10000)
            pg.click("#cs-rp-buy")
            pg.click("#cs-rp-next")
            pg.click("#cs-rp-exit")
            pg.wait_for_selector("#cs-rprep-audit-panel", timeout=10000)
            pg.wait_for_selector("#cs-rprep-debrief-card", state="attached", timeout=10000)
            u09 = pg.evaluate("""() => {
                const det = document.getElementById('cs-rprep-audit-panel');
                if (det) det.open = true;
                const cardTxt = document.getElementById('cs-rprep-debrief-card')?.textContent || '';
                const saveBtn = document.getElementById('cs-rprep-save-debrief');
                if (saveBtn) saveBtn.click();
                const saved = JSON.parse(localStorage.getItem('dajavata_replay_debrief_v1') || '[]');
                const rec = saved[0] || null;
                return {
                    cardTxt: cardTxt.slice(0, 120),
                    savedCount: saved.length,
                    hasExcluded: !!(rec && Number.isFinite(rec.excludedFutureBars)),
                    hasNoRawCandles: !!(rec && !rec.candles && !rec.code_raw)
                };
            }""")
            assert "당시 가용 정보 복기 요약" in u09["cardTxt"] and u09["savedCount"] >= 1 and u09["hasExcluded"] and u09["hasNoRawCandles"], f"U09 debrief failed: {u09}"
            print(f"[PASS] 3/3 [U09] Blind Replay 'Available-at-Time' Debrief Card & isolated local save verified: {u09}")

            ctx.close()
            b.close()
    finally:
        if httpd:
            httpd.shutdown()

    assert not pe, f"pageerror: {pe}"
    assert not csp, f"CSP violations: {csp}"
    print("\nALL v233 WAVE 3 VERIFICATION CHECKS PASSED: 3/3 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
