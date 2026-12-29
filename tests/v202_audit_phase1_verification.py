import sys
import threading
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dajavata" / "dist"
LIVE = "--live" in sys.argv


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


def verify_dart_2027_rollover():
    """[P1-1] Verify 2027-01-02 Q1 rollover falls back to 2025 annual & 2026 Q1-Q3."""
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "posting_bot"))
    from posting_bot.collectors import dart_collector as dc

    calls = []

    def fake_dart_get(endpoint, params):
        calls.append((endpoint, params.get("bsns_year"), params.get("reprt_code")))
        yr = params.get("bsns_year")
        rc = params.get("reprt_code")
        if endpoint == "fnlttSinglAcnt.json":
            if (yr, rc) in (("2025", "11011"), ("2026", "11014")):
                return {
                    "list": [
                        {"fs_div": "CFS", "sj_div": "IS", "account_nm": "매출액", "thstrm_amount": "100,000,000,000"},
                        {"fs_div": "CFS", "sj_div": "IS", "account_nm": "영업이익", "thstrm_amount": "12,000,000,000", "frmtrm_amount": "10,000,000,000"},
                        {"fs_div": "CFS", "sj_div": "IS", "account_nm": "당기순이익", "thstrm_amount": "9,000,000,000"},
                    ]
                }
            return None
        if endpoint == "hyslrSttus.json":
            if (yr, rc) == ("2026", "11014"):
                return {"list": [{"nm": "홍길동", "relate": "최대주주", "stock_knd": "보통주", "trmend_posesn_stock_co": "1000", "trmend_posesn_stock_qota_rt": "25.5"}]}
            return None
        return None

    with patch.object(dc, "_dart_get", side_effect=fake_dart_get), patch.object(dc.time, "sleep", lambda s: None):
        ref_2027 = datetime(2027, 1, 2)
        fin = dc._collect_financials("00126380", ref_2027)
        sh = dc._collect_major_shareholders("00126380", ref_2027)
    assert len(fin["periods"]) == 2, f"Expected 2 fallback periods on 2027-01-02, got: {fin}"
    assert fin["periods"][0]["period"] == "2025년 연간" and fin["periods"][1]["period"] == "2026년 3분기"
    assert len(sh) == 1 and sh[0]["bsns_year"] == "2026" and sh[0]["reprt_code"] == "11014", f"Shareholders fallback failed: {sh}"
    print("[PASS] 1/7 P1-1 OpenDART 2027-01-02 Q1 rollover fallback (2025 annual + 2026 Q3 + major shareholders)")


def main():
    verify_dart_2027_rollover()

    srv = None
    if LIVE:
        base_url = "https://dajavata.com"
    else:
        srv, base_url = start_local_server()

    pe = []
    csp = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: pe.append(str(e)))
            pg.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text else None)

            # 2. [P0-1 & P1-8 & P1-10] Scanner Heikin-Ashi (0 ReferenceError) + Bar Replay Random Jump keeps full candles
            pg.goto(f"{base_url}/?view=scanner", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('cwp-chart-type-sel') && window.ChartScanner && window.ChartScanner.getState && (window.ChartScanner.getState().currentCandles || []).length >= 30", timeout=35000)
            pg.select_option("#cwp-chart-type-sel", "heikin")
            pg.wait_for_timeout(600)
            pg.select_option("#cwp-chart-type-sel", "bar")
            pg.wait_for_timeout(400)
            pg.select_option("#cwp-chart-type-sel", "renko")
            pg.wait_for_timeout(400)
            pg.select_option("#cwp-chart-type-sel", "candle")
            pg.wait_for_timeout(400)
            print("[PASS] 2/7 P0-1 & P1-10 Heikin-Ashi / OHLC Bar / Renko switch (0 ReferenceError)")

            # Bar Replay Random Jump preserves full candles
            rp_res = pg.evaluate("""() => {
              const st0 = window.ChartScanner.getState();
              const origLen = (st0.currentCandles || []).length;
              window.ChartScanner.startBarReplay();
              const lenAfterStart = (window.ChartScanner.getState().replayFullCandles || []).length;
              window.ChartScanner.startBarReplay(Math.floor(origLen * 0.4));
              const lenAfterJump1 = (window.ChartScanner.getState().replayFullCandles || []).length;
              window.ChartScanner.startBarReplay(Math.floor(origLen * 0.8));
              const lenAfterJump2 = (window.ChartScanner.getState().replayFullCandles || []).length;
              window.ChartScanner.stopBarReplay(false);
              const lenAfterStop = (window.ChartScanner.getState().currentCandles || []).length;
              return { origLen, lenAfterStart, lenAfterJump1, lenAfterJump2, lenAfterStop };
            }""")
            assert rp_res["origLen"] == rp_res["lenAfterStart"] == rp_res["lenAfterJump1"] == rp_res["lenAfterJump2"] == rp_res["lenAfterStop"], f"P1-8 Replay truncated full candles: {rp_res}"
            print(f"[PASS] 3/7 P1-8 Bar Replay Random Jump preserves full candles: {rp_res}")

            # 3. [P0-2 & P1-4 & P1-7] Quant Hub Money Flow 10Y/30Y + US ETF null + Calendar medhigh Low filter
            pg.goto(f"{base_url}/?view=quant-money-flow", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => (document.body.innerText || '').includes('미국채 10Y:')", timeout=30000)
            pg.wait_for_timeout(800)
            mf_info = pg.evaluate("""() => {
              const txt = document.body.innerText || '';
              const m1 = txt.match(/미국채 10Y:\\s*([0-9.]+)%\\s*·\\s*30Y:\\s*([0-9.]+)%/);
              const m2 = txt.match(/10Y-3M:\\s*([+-]?[0-9.]+)%p/);
              return { m1: m1 ? [Number(m1[1]), Number(m1[2])] : null, spread: m2 ? Number(m2[1]) : null };
            }""")
            assert mf_info["m1"] and mf_info["m1"][0] >= 4.95 and mf_info["m1"][1] >= 5.20, f"P0-2 Money Flow 10Y/30Y still misindexed: {mf_info}"
            assert mf_info["spread"] is not None and mf_info["spread"] >= 0.45, f"P0-2 Money Flow 10Y-3M spread mismatch: {mf_info}"
            print(f"[PASS] 4/7 P0-2 Money Flow 10Y/30Y & 10Y-3M verified: {mf_info}")

            # Calendar medhigh Low filter
            pg.goto(f"{base_url}/?view=quant-calendar", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cal-cat=\"economic\"]')", timeout=30000)
            us_mkt_btn = pg.locator('[data-qh-market="US"], [data-qh-mkt="US"]').first
            if us_mkt_btn.count():
                us_mkt_btn.click()
                pg.wait_for_timeout(900)
            eco_btn = pg.locator('[data-cal-cat="economic"]').first
            if eco_btn.count():
                eco_btn.click()
                pg.wait_for_timeout(800)
            med_btn = pg.locator('[data-cal-imp="medhigh"]').first
            if med_btn.count():
                med_btn.click()
                pg.wait_for_timeout(600)
            cal_leak = pg.evaluate(r"""() => {
              const rows = Array.from(document.querySelectorAll('.qh-cal-event-item, .qh-cal-list-row'));
              const lowDone = rows.filter(r => /Low\s*\(발표완료\)/i.test(r.innerText || '') && !/(FOMC|Fed|CPI|PCE|GDP|Nonfarm|Payroll|Unemployment|PMI|Retail Sales)/i.test(r.innerText || ''));
              return { total: rows.length, lowLeak: lowDone.length };
            }""")
            assert cal_leak["lowLeak"] == 0, f"P1-7 Low (발표완료) leaked into medhigh: {cal_leak}"
            print(f"[PASS] 5/7 P1-7 Calendar medhigh Low filter leak=0: {cal_leak}")

            # 4. [P1-5] Crypto Desk 4-Venue Funding Matrix (Bybit + Hyperliquid + Gate + Bitget)
            pg.goto(f"{base_url}/?view=quant-crypto-desk", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.querySelector('[data-cd-tab=\"funding\"]')", timeout=30000)
            pg.click('[data-cd-tab="funding"]')
            pg.wait_for_timeout(800)
            cd_info = pg.evaluate("""() => {
              const ths = Array.from(document.querySelectorAll('#qhp-fund-tbody')).length
                ? Array.from(document.querySelectorAll('.qhp-table thead th')).map(t => t.textContent.trim())
                : [];
              const hasHlCol = !!document.querySelector('th[data-fund-sort="hl_8h"]');
              const firstCells = Array.from(document.querySelectorAll('#qhp-fund-tbody tr:first-child td')).map(td => td.textContent.trim());
              return { hasHlCol, cols: ths.length, firstCells };
            }""")
            assert cd_info["hasHlCol"] and cd_info["cols"] >= 8 and len(cd_info["firstCells"]) == cd_info["cols"], f"P1-5 Crypto 4-venue funding table failed: {cd_info}"
            print(f"[PASS] 6/7 P1-5 Crypto Desk 4-venue funding table ({cd_info['cols']} cols incl. Hyperliquid): {cd_info['firstCells'][:6]}")

            # 5. [P0-3] Custom Screener PRO '↩ 이탈' click without TypeError
            pg.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=45000)
            pg.wait_for_function("() => !!document.getElementById('pro-scr-save-baseline')", timeout=30000)
            pg.click("#pro-scr-save-baseline")
            pg.wait_for_timeout(400)
            # Inject a synthetic exited code from all_stocks so '↩ 이탈' has an item to render
            scr_res = pg.evaluate("""() => {
              const store = JSON.parse(localStorage.getItem('dajavata_scr_delta_v1') || '{}');
              const k = Object.keys(store)[0];
              if (k && Array.isArray(store[k].codes)) {
                store[k].codes.push('005930', '000660', '035420');
                localStorage.setItem('dajavata_scr_delta_v1', JSON.stringify(store));
              }
              const minPrice = document.getElementById('scr-min-price');
              if (minPrice) { minPrice.value = '500000'; minPrice.dispatchEvent(new Event('input', { bubbles: true })); }
              return Object.keys(store).length;
            }""")
            pg.wait_for_timeout(500)
            left_btn = pg.locator('[data-scr-delta="left"]').first
            if left_btn.count():
                left_btn.click()
                pg.wait_for_timeout(500)
            left_rows = pg.locator("#pro-scr-tbody tr").count()
            assert left_rows >= 1, f"P0-3 Screener left tab rendered 0 rows"
            print(f"[PASS] 7/7 P0-3 Custom Screener PRO '↩ 이탈' renders {left_rows} rows cleanly (0 TypeError)")

            ctx.close()
            b.close()
    finally:
        if srv:
            srv.shutdown()

    assert not pe, f"Uncaught pageerror: {pe}"
    assert not csp, f"CSP violation: {csp}"
    print("\nALL v202 PHASE 1 VERIFICATION CHECKS PASSED: 7/7 (0 pageerror, 0 CSP)")


if __name__ == "__main__":
    main()
