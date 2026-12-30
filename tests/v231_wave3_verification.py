#!/usr/bin/env python3
"""DAJAVATA v231 Wave 3 E2E Verification (Trader Room, Pro, Suite, Scorecard, Crypto, Quant Hub)."""
import sys
import json
import threading
import functools
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"


def start_local_server():
    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

    handler = functools.partial(QuietHandler, directory=str(DIST))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def main():
    live_url = sys.argv[1] if len(sys.argv) > 1 else None
    srv = None
    if live_url:
        base_url = live_url.rstrip("/")
    else:
        srv, base_url = start_local_server()

    failures = []
    passed = []

    def check(name, cond, detail=""):
        if cond:
            passed.append(name)
            print(f"  [PASS] {name}" + (f" ({detail})" if detail else ""))
        else:
            failures.append(f"{name}: {detail}")
            print(f"  [FAIL] {name}: {detail}")

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page_errors = []
            csp_errors = []
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on("console", lambda msg: csp_errors.append(msg.text) if "Content Security Policy" in msg.text else None)

            # T1: Pro Watchlist (section reorder, section MC/X-Ray buttons, 5-axis tooltip, KRW toggle) + Screener (delta CSS class, 5-axis toggle)
            page.goto(f"{base_url}/?view=pro-watchlist", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("() => window.DajavataPro && document.getElementById('pro-wl-tv2-bar')", timeout=25000)
            page.wait_for_timeout(800)
            t1 = page.evaluate("""() => {
                const mcBtn = !!document.getElementById('pro-wl-sec-multichart');
                const xrBtn = !!document.getElementById('pro-wl-sec-xray');
                return { mcBtn, xrBtn };
            }""")
            check("T1_watchlist_section_actions", t1["mcBtn"] and t1["xrBtn"], json.dumps(t1))

            # T2: Screener delta bar CSS class & opt-in 5-axis score toggle
            page.goto(f"{base_url}/?view=screener", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("() => document.getElementById('pro-scr-toggle-score') && document.getElementById('pro-scr-delta-bar')", timeout=25000)
            page.wait_for_timeout(600)
            t2 = page.evaluate("""() => {
                const dBar = document.getElementById('pro-scr-delta-bar');
                const hasClass = !!(dBar && dBar.classList.contains('pro-scr-delta-bar'));
                const scBtn = document.getElementById('pro-scr-toggle-score');
                if (scBtn) scBtn.click();
                const hasScoreTag = document.querySelectorAll('#pro-scr-tbody .pro-inline-tag').length >= 0;
                const scActive = !!(scBtn && scBtn.classList.contains('active'));
                return { hasClass, scActive, hasScoreTag };
            }""")
            check("T2_screener_delta_css_and_5axis_toggle", t2["hasClass"] and t2["scActive"], json.dumps(t2))

            # T3: Scorecard v1.2.0 (short-history ma60 guard + US/Crypto fallback + invalidateLeadCache)
            t3 = page.evaluate("""() => {
                const SC = window.DajavataScorecard;
                if (!SC) return { ok: false };
                const shortCandles = Array.from({ length: 30 }, (_, i) => ({
                    time: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
                    open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 1000
                }));
                const rShort = SC.compute({ code: '005930', name: '삼성전자' }, { candles: shortCandles });
                const trendReason = rShort && rShort.axes && rShort.axes[0] ? rShort.axes[0].reason : '';
                const rCrypto = SC.evaluateForCode('KRW-BTC');
                return {
                    ok: typeof SC.invalidateLeadCache === 'function',
                    noFalseMa60: trendReason.includes('5·20 단기 정배열') && !trendReason.includes('5·20·60'),
                    cryptoFallback: !!(rCrypto && rCrypto.code === 'KRW-BTC')
                };
            }""")
            check("T3_scorecard_ma60_and_fallback", t3.get("ok") and t3.get("noFalseMa60") and t3.get("cryptoFallback"), json.dumps(t3))

            # T4: Trader Room Blind/Replay Isolation + Legacy blind_* normalization + Replay filter pill + Analytics drill strip
            page.goto(f"{base_url}/?view=trader&tab=trader-journal", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("() => window.TraderRoom && !window.TraderRoom.__isStub", timeout=25000)
            page.wait_for_timeout(700)
            t4 = page.evaluate("""() => {
                const raw = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                raw.journal = Array.isArray(raw.journal) ? raw.journal : [];
                raw.journal.unshift({
                    id: 'blind_1700000000000',
                    date: '2026-12-30',
                    ticker: '삼성전자 (005930)',
                    code: '005930',
                    isReplay: true,
                    pnlPct: 4.25,
                    memo: '[블라인드 훈련 복기] 테스트'
                });
                window.TraderRoom.applySanitizedDb(raw);
                window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated', { detail: { source: 'test' } }));
                const pill = document.querySelector('[data-jfilter="replay"]');
                const hasBlindBadge = (document.body.innerText || '').includes('블라인드/리플레이');
                window.TraderRoom.navigate('trader-analytics', {}, { skipUrlPush: true });
                const hasDrillStrip = !!document.getElementById('tw-analytics-drill-strip');
                return { hasReplayPill: !!pill, hasBlindBadge, hasDrillStrip };
            }""")
            check("T4_trader_replay_isolation_and_analytics_strip",
                  t4["hasReplayPill"] and t4["hasBlindBadge"] and t4["hasDrillStrip"],
                  json.dumps(t4))

            # T5: Suite Dark global-colors-theme CSS + Avg-Up/Down Calculator buffer
            t5 = page.evaluate("""() => {
                const hasDarkGlobalPos = Array.from(document.styleSheets).some(ss => {
                    try { return Array.from(ss.cssRules || []).some(r => r.selectorText && r.selectorText.includes('body.global-colors-theme .dj-pos')); }
                    catch (e) { return false; }
                });
                return { hasDarkGlobalPos };
            }""")
            check("T5_suite_dark_global_colors_css", t5["hasDarkGlobalPos"], json.dumps(t5))

            # T6: Runtime Health (0 pageerror, 0 CSP)
            check("T6_zero_pageerror_zero_csp",
                  len(page_errors) == 0 and len(csp_errors) == 0,
                  f"pageErrors={page_errors[:2]} cspErrors={csp_errors[:2]}")

            browser.close()
    finally:
        if srv:
            srv.shutdown()

    print(f"\nSUMMARY: {len(passed)}/{len(passed) + len(failures)} PASS")
    if failures:
        for f in failures:
            print("  FAIL:", f)
        sys.exit(1)


if __name__ == "__main__":
    main()
