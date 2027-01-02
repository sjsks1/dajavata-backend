#!/usr/bin/env python3
"""
DAJAVATA Permanent Static Regression Guard (tests/static_guard.py)
Runs in ~3 seconds before every deploy to catch syntax errors, import crashes,
security regressions, and previously-fixed P0/P1/P2 bugs.
"""
import json
import os
import py_compile
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
BACKEND = ROOT / "dajavata_backend"
WORKFLOW = ROOT / ".github" / "workflows" / "update-data.yml"

errors = []
checks = 0


def check(name: str, condition: bool, detail: str = ""):
    global checks
    checks += 1
    if not condition:
        msg = f"[FAIL] {name}" + (f" :: {detail}" if detail else "")
        errors.append(msg)
        print(msg)
    else:
        print(f"[PASS] {name}")


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def main():
    print("=== DAJAVATA Static Regression Guard ===")

    # 1. Python syntax check (py_compile)
    py_files = sorted(BACKEND.glob("*.py"))
    root_qh = ROOT / "update_quant_hub.py"
    if root_qh.exists():
        py_files.append(root_qh)
    for pf in py_files:
        try:
            py_compile.compile(str(pf), doraise=True)
            check(f"py_compile {pf.relative_to(ROOT)}", True)
        except Exception as e:
            check(f"py_compile {pf.relative_to(ROOT)}", False, str(e))

    # 2. FastAPI main.py import smoke test (catches missing typing imports like Dict/Any)
    smoke = subprocess.run(
        [sys.executable, "-c", f"import sys; sys.path.insert(0, r'{BACKEND}'); import main; assert hasattr(main, 'app')"],
        capture_output=True,
        text=True,
        timeout=30,
    )
    check(
        "backend main.py import smoke",
        smoke.returncode == 0,
        (smoke.stderr or smoke.stdout).strip()[:300],
    )

    # 3. JavaScript full eager syntax check (vm.Script catches inner-block syntax errors that node --check can miss)
    js_files = sorted(DIST.glob("*.js"))
    check("dist JS files discovered", len(js_files) >= 10, f"found {len(js_files)}")
    for jf in js_files:
        res = subprocess.run(
            ["node", "-e", "const fs=require('fs'),vm=require('vm'); new vm.Script(fs.readFileSync(process.argv[1],'utf8'),{filename:process.argv[1]});", str(jf)],
            capture_output=True,
            text=True,
            timeout=15,
        )
        check(
            f"vm.Script syntax {jf.name}",
            res.returncode == 0,
            (res.stderr or res.stdout).strip()[:300],
        )

    # 4. Critical P0/P1/P2 static regression invariants
    cs_js = read_text(DIST / "chart_scanner.js")
    cql_js = read_text(DIST / "chart_quant_lab.js")
    tr_js = read_text(DIST / "trader_room.js")
    qh_js = read_text(DIST / "quant_hub.js")
    ch_js = read_text(DIST / "community_hub.js")
    app_js = read_text(DIST / "app.js")
    sw_js = read_text(DIST / "sw.js")
    idx_html = read_text(DIST / "index.html")
    main_py = read_text(BACKEND / "main.py")
    mn_py = read_text(BACKEND / "update_market_note.py")

    # No dead synthetic wave fallback
    check(
        "no generateFallbackDataset in chart_scanner.js",
        "generateFallbackDataset" not in cs_js,
        "Found synthetic candle fallback function or reference",
    )

    # No startsWith('0') KOSPI/KOSDAQ heuristic in dist JS
    starts_zero_hits = []
    for jf in js_files:
        txt = read_text(jf)
        if re.search(r"startsWith\(['\"]0['\"]\)\s*\?\s*['\"]KOSPI['\"]", txt):
            starts_zero_hits.append(jf.name)
    check(
        "no startsWith('0') KOSPI heuristic",
        len(starts_zero_hits) == 0,
        f"Found in {starts_zero_hits}",
    )

    # P0-05: no stray briefingEl.querySelector inside bindSignalBacktestEvents
    m_bt = re.search(r"function bindSignalBacktestEvents\([\s\S]*?\n    \}", cs_js)
    check(
        "no stray briefingEl in bindSignalBacktestEvents",
        bool(m_bt) and ("briefingEl.querySelector" not in m_bt.group(0)),
    )

    # P0-13: zoom lightbox uses sl.kind === 'high' (not broken sl.isHigh)
    check(
        "zoom lightbox uses sl.kind === 'high'",
        "sl.kind === 'high'" in cql_js and "sl.isHigh ?" not in cql_js,
    )

    # P0-03: no 100M× market-cap explosion in update_market_note.py
    check(
        "no mc > 1e10 explosion in update_market_note.py",
        "mc > 1e10" not in mn_py and "mc / 1e8" in mn_py,
    )

    # P0-02: workflow uses PUBLIC_FILES whitelist instead of wildcard *.json
    if WORKFLOW.exists():
        wf_txt = read_text(WORKFLOW)
        check(
            "workflow uses PUBLIC_FILES whitelist (blocks analytics_db leak)",
            "PUBLIC_FILES=" in wf_txt and "cp data/*.json dajavata/dist/data" not in wf_txt,
        )
        check(
            "workflow sets SKIP_SUB_HOOKS=1",
            "SKIP_SUB_HOOKS" in wf_txt,
        )

    # Security: token-only is_authorized_admin + GZip + ticker validator + lock + asyncio.to_thread
    m_auth = re.search(r"def is_authorized_admin\([\s\S]*?\ndef ", main_py)
    check(
        "is_authorized_admin is strictly token-only",
        bool(m_auth) and ("verify_pin_secure" not in m_auth.group(0)),
    )
    check("backend has GZipMiddleware", "GZipMiddleware" in main_py)
    check("backend has _validate_ticker_code", "def _validate_ticker_code(" in main_py)
    check("backend has _JSON_IO_LOCK", "_JSON_IO_LOCK = threading.RLock()" in main_py)
    check("backend uses asyncio.to_thread", "asyncio.to_thread(" in main_py)

    # Main Home live KOSPI/KOSDAQ .id check
    check(
        "community_hub live briefing checks .id for KOSPI",
        "x.id === 'KOSPI'" in ch_js,
    )

    # PWA sw.js offline 503 fallback & root /sw.js registration
    check("sw.js has 503 offline Response fallback", "new Response(" in sw_js and "status: 503" in sw_js)
    check("index.html registers root /sw.js", "register('/sw.js'" in idx_html)

    # Batch 5 Upgrade markers present
    check("Upgrade #2 drawing selection bar & long/short pos", "cs-draw-sel-bar" in cs_js and "'long_pos'" in cs_js)
    check("Upgrade #3 ICT table jumpToTime", "cs-jumpable-row" in cs_js and "jumpChartToTime" in cs_js)
    check("Upgrade #4 Time Machine Short & Fan Chart", "cql-tm-fan-canvas" in cql_js and "cql-tm-dir-short" in cql_js)
    check("Upgrade #5 Trader Room Analytics SVG R-Curve", "tw-analytics-rcurve-card" in tr_js and "tw-analytics-mistake-card" in tr_js)
    check("Upgrade #6 Quant Hub .ics export & RRG arrows", "qh-cal-export-ics" in qh_js and "rrg-arrow-" in ch_js)

    # App SEO hook exported
    check("app.js exports dajavataUpdateSeoMeta", "window.dajavataUpdateSeoMeta" in app_js)

    # Mirror sync check for update_quant_hub.py
    bk_qh = BACKEND / "update_quant_hub.py"
    if root_qh.exists() and bk_qh.exists():
        check(
            "update_quant_hub.py root & backend mirrors match",
            read_text(root_qh) == read_text(bk_qh),
            "Root and backend update_quant_hub.py differ",
        )

    # Round-2 P0 permanent regression guards
    cs_css = read_text(DIST / "chart_scanner.css")
    st_css = read_text(DIST / "style.css")
    suite_js = read_text(DIST / "dajavata_suite.js")
    if WORKFLOW.exists():
        wf_txt2 = read_text(WORKFLOW)
        check("R2 P0-10 workflow PUBLIC_FILES includes news_ticker.json", "news_ticker.json" in wf_txt2)
    check("R2 P0-01 quant_hub KR money flow uses krDepositList (not bare krDepositSeries)", not re.search(r"(?<!\.)krDepositSeries\.length", qh_js))
    check("R2 P0-03 dajavata_suite dividend 1yr uses init (not bare initMan)", "initMan * 10000" not in suite_js)
    check("R2 P0-04 chart_scanner.css toolbar keeps overflow: visible (no flyout clipping)", not re.search(r"\.cs-drawing-toolbar\s*\{[^}]*overflow-y:\s*auto", cs_css))
    check("v85 chart_scanner.css .cs-chart-wrapper has flex-shrink: 0 (vertical drag resize)", bool(re.search(r"\.cs-chart-wrapper\s*\{[^}]*flex-shrink:\s*0", cs_css)))
    check("R2 P0-06 style.css has no stray orphan rule before .sb-close-btn", "}\n    color: #b45309;\n}" not in st_css)
    check("R2 P0-08 app.js sanitizes inline styles & URL schemes", "function sanitizeInlineStyle(" in app_js and "function sanitizeSafeUrl(" in app_js)
    check("R2 P0-09 app.js routes both insight and insights-detail", "view === 'insight' || view === 'insights-detail'" in app_js)
    check("R2 P1-23 main.py _validate_ticker_code blocks '..'", '".." in clean' in main_py)

    # v86 Full Upgrade (Packages P + C + T + H) permanent guards
    check("v86 P-11 chart_scanner.css overrides .cs-title-wrap h1 in light-theme", "body.light-theme .cs-title-wrap h1" in cs_css)
    check("v86 P-01 dajavata_suite X-Ray merges duplicate codes", "mergedDupCount" in suite_js and "dj-xr-weight-sum" in suite_js)
    check("v86 P-02 trader_room multi-market journal & Partial badge", "formatTradeMoney" in tr_js and "renderComplianceBadge" in tr_js)
    check("v86 C-1..5 scanner 3-handle pos, bar replay, log scale, local alerts", "getPosBoxGeometry" in cs_js and "startBarReplay" in cs_js and "cs-chk-log-scale" in cs_js and "dajavata_price_alerts_v1" in cs_js)
    check("v86 C-3/C-4 quant_lab 3Y backtest modal & crosshair sync", "openBacktestModal" in cql_js and "syncCrosshairTime" in cql_js)
    check("v86 T-1..4 trader_room Vault v2, R-Coach & Portfolio Heat", "dajavata_workspace_v2" in tr_js and "tw-behavior-coach-card" in tr_js and "computePortfolioHeatAndTilt" in tr_js)
    check("v86 H-1 app.js briefing catalyst ribbon & 1-click TP/SL watchlist", "sb-catalyst-ribbon" in app_js and "sb-btn-add-watchlist" in app_js)
    check("v86 H-2/H-3 home macro pulse streak & quant smart-money converge", "mh-macro-pulse-slot" in ch_js and "dajavata_visit_streak_v1" in ch_js and "'converge'" in qh_js)
    pro_js = read_text(DIST / "dajavata_pro.js")
    check("v89 Engine 14 Brian Shannon Anchored VWAP (auto + manual + screener)", "function computeAnchoredVwap(" in cql_js and "computeManualAvwapPoints" in cs_js and "avwap_anchor" in cs_js and "섀넌 AVWAP" in pro_js)
    check("v93 sanitizeSafeUrl allows relative data/ asset paths safely", "(?:data|images|img|assets)" in app_js and "is_safe_rel" in main_py)
    mob_css = read_text(DIST / "mobile.css")
    mob_js = read_text(DIST / "mobile_ux.js")
    mn_css = read_text(DIST / "market_note.css")
    check("v94 mobile article unwrap, K-export toolbar stack & chart pinch-zoom/controls", "#theme-table:not(.single-insight-table)" in mob_css and "mn-toolbar-sorts" in mn_css and "pinchGuardBound" in cs_js and "cs-mob-chart-controls" in mob_js and "cs-mobile-fullscreen" in mob_css)
    nw_js = read_text(DIST / "news_wire.js")
    check("v95 B-01 briefing modal initializes activeTargets object (never null)", "activeTargets = null;" not in app_js and "sb-peer-strip" in app_js and "dj-img-lightbox" in app_js)
    check("v95 U1 VRVP, AVWAP sigma bands, 14-engine consensus & 2-pane MTF", "renderVrvpOnCanvas" in cs_js and "avwapShowBands" in cql_js and "openConsensusModal" in cql_js and "toggleSplitMtfView" in cs_js)
    check("v95 U2 Dual-market screener, persistent risk profile, tax harvest & /slash cmdk", "pro-scr-mkt-toggle" in pro_js and "dj-tax-harvest-card" in suite_js and "reloadFromStorage" in suite_js and "dajavata_recent_stocks_v1" in pro_js)
    check("v95 U3 Home breadth/search, News dedupe/bookmarks & B-02/B-07 fixes", "mh-breadth-bar" in ch_js and "mh-treemap-search" in ch_js and "dajavata_news_bookmarks_v1" in nw_js and "nw-btn-dedupe" in nw_js and "kospiAdrNow" in ch_js)
    tvl_js = read_text(DIST / "chart_tv_legends.js") if (DIST / "chart_tv_legends.js").exists() else ""
    check(
        "v96 TradingView Top-20 5-Engine Full Pack (ML, Cipher B, MultiDiv, AlphaTrend, NW Kernel)",
        bool(tvl_js)
        and "window.ChartTvLegends" in tvl_js
        and "computeLorentzianML" in tvl_js
        and "computeWaveCipherQqe" in tvl_js
        and "computeMultiDivergence" in tvl_js
        and "computeAlphaTrendPack" in tvl_js
        and "computeKernelBands" in tvl_js
        and "chart_tv_legends.js" in idx_html
        and "cs-chk-ql-ml" in cs_js
        and "cs-tv-legend-osc-panel" in cs_js
        and "renderTvOscPanel" in cql_js
        and "tvtop" in cql_js
        and "cql-tv-osc-panel" in cs_css,
    )
    check(
        "v97 Cipher B zoom modal, Kernel mult range fix, active bottom tables & TP/SL backtester",
        "rawMult >= 1.0 && rawMult <= 5.0" in tvl_js
        and 'data-zoom-kind="tv"' in tvl_js
        and "activeKey === 'wt'" in cql_js
        and "getBottomAnalysisData" in cql_js
        and "getBacktestEntrySets" in cql_js
        and "cs-ql-bottom-tables-slot" in cs_js
        and "data-bt-qlmode" in cs_js
        and "dajavata:ql-updated" in cs_js,
    )
    check(
        "v98 Track 1 Scanner/QuantLab schema fixes, O(n) mdiv, causal split replay & U1/U2",
        "v.diamonds" in cql_js
        and "sc.extFrom50" in cql_js
        and "cl.adx.curAdx" in cql_js
        and "const ev12 = computeEma(vv, 12)" in tvl_js
        and "syncSplitMtfForReplaySlice" in cs_js
        and "cs-bt-inline-detail" in cs_js
        and "startBarReplayAtTime" in cs_js
        and 'data-ql-sig-filter="confluence"' in cs_js,
    )
    check(
        "v98 Track 2 Trader/Pro/Suite Vault v3, Heat USD, CSV import, MC Ruin & 3-Tranche Ladder",
        "dajavata_workspace_v3" in tr_js
        and "dajavata_vault_rollback_v1" in tr_js
        and "btn-journal-csv-import" in tr_js
        and "tw-mc-ruin-card" in tr_js
        and "tw-tranche-ladder-box" in tr_js
        and "sortJournalChronological" in tr_js
        and "usdAccountBalance" in pro_js
        and "CME Futures" in suite_js,
    )
    check(
        "v98 Track 3 Home/Quant/News/CMS/Backend P0 fixes & U6 notes/export/read-history",
        "isDisclosureKind" in nw_js
        and "nw-btn-export-saved-md" in nw_js
        and "mh-btn-my-notes" in ch_js
        and "dajavata_read_articles_v1" in app_js
        and "ownerSecretHash" in main_py
        and "Number(a.chg ?? a.day1)" in qh_js,
    )
    check(
        "v99 C-01/C-02/H-01..H-12/M-01..M-11/U-01..U-04 Scanner & QuantLab invariants",
        "quoteStatus" in cs_js
        and "drawingHistoryByCode" in cs_js
        and "sslBrokenLevel" in cs_js
        and "detectFormingLastCandle" in cs_js
        and "dajavata_chart_workspace_v1" in cs_js
        and "formatUsDisplayName" in cs_js
        and "America/New_York" in cql_js
        and "c.match(/^(\\d+)m$/i)" not in cql_js
        and "#c81e1e" in cs_css
        and "#1d4ed8" in cs_css,
    )
    check(
        "v99 App/Home/QuantHub/Backend invariants (KR alphanumeric, flat RSI, 52W, KR calendar, index bounds)",
        "window.dajavataIsUsStock" in app_js
        and "window.dajavataFormatSignedPct" in app_js
        and "dajavataIsValidHigh52Candidate" in app_js
        and "sb-data-trust-strip" in app_js
        and "isEstimated" in qh_js
        and "syncQuantDocumentTitle" in qh_js
        and "_normalize_yahoo_intraday_tail" in main_py,
    )
    check(
        "v99 Trader/Suite/Pro invariants (FX honesty, X-Ray null corr, PRO title sync)",
        "hydrateFxRateAsync" in tr_js
        and "getUsdKrwMeta" in tr_js
        and "arithSharpe" in suite_js
        and "dj-trust-strip" in suite_js
        and "isUsStockSafe" in pro_js
        and "나만의 조건검색식 (PRO)" in pro_js,
    )
    check(
        "v100 Public homepage admin login UI & modals cleanly removed",
        "dajavata-admin-auth-modal" not in idx_html
        and "dajavata-editor-modal" not in idx_html
        and "admin-new-post-btn" not in idx_html
        and "footer-admin-btn" not in idx_html
        and "window.isDajavataAdmin = false" in app_js,
    )
    check(
        "v100 Security C-1/C-2 (Alpha Lounge secret stripping & 5-entity escapeHtml + slash XSS)",
        "_strip_profile_secrets" in main_py
        and "_RESERVED_PROFILE_IDS" in main_py
        and ("(?<=[\\s/\"\\'])on" in main_py or "(?<=[\\s/\"\\'`])on" in main_py or "[\\s/]+on" in main_py)
        and "&quot;" in app_js
        and "&#39;" in app_js,
    )
    check(
        "v100 Scanner/QuantLab C-5/C-6/H-2..H-6/U-2/U-3/U-4 invariants",
        "ensureChartScannerLoaded" in idx_html
        and "isMarketCurrentlyOpen" in cs_js
        and "createModalA11yGuard" in cql_js
        and "nextAllowedIdx" in cql_js
        and "dajavata:vault-restored" in cs_js
        and "runChartScannerUrlBoot" in cs_js,
    )
    check(
        "v100 Trader/Suite/Pro/CSS C-3/C-4/C-7/H-11..H-13/U-1/U-5 invariants",
        "res.lossPerUnit * totQ * res.multiplier" not in tr_js
        and "tw-table-wrap" in tr_js
        and "tw-rp-sync-pnl" in tr_js
        and "dajavata_chart_workspace_v1" in tr_js
        and "fxMode" in suite_js
        and "dj-tax-fx-reset" in suite_js
        and "body.light-theme .dajavata-modal-tabs" in st_css
        and "#theme-table:not(.single-insight-table)" in st_css,
    )
    check(
        "v101 Scanner left-list 3-stage live quote sync & manual refresh button",
        "syncScannerListLiveQuotes" in cs_js
        and "cs-btn-refresh-list-quotes" in cs_js
        and "patchVisibleStockCardsInDom" in cs_js
        and "startScannerLivePoll" in cs_js
        and "_dajavataHeatmapLiveCache" in ch_js
        and ".cs-live-refresh-btn" in cs_css,
    )
    check(
        "v102 Unified Live Quote Bus, complete ChartScanner proxy stub & off-screen CSS deferral",
        "window.DajavataLiveQuotes" in app_js
        and "dajavata:live-quotes-updated" in app_js
        and "getState: function" in idx_html
        and "media=\"print\" onload=\"this.media='all'\"" in idx_html
        and "dajavata-backend.onrender.com" in idx_html
        and "dajavata:scanner-loaded" in cs_js
        and "attachProScannerHooks" in pro_js,
    )
    check(
        "v102 Scanner Watchlist tab, Sort pills, My Position overlay, Inline Compare & News auto-sync",
        'data-market="watchlist"' in cs_js
        and "btn-scanner-watchlist-toggle" in cs_js
        and "cs-sort-bar" in cs_js
        and "getSavedPositionLevels" in cs_js
        and "cs-compare-custom-pop" in cs_js
        and "COMPARE_BENCHMARK_LIST" in cs_js
        and "nw-btn-auto-sync" in nw_js
        and "handleCrossDevice403" in ch_js
        and "if not is_admin:" in main_py,
    )
    check(
        "v103 Scanner/QuantLab C-01/H-04..H-07/U-1..U-3 invariants",
        "* 13800" in cs_js
        and "sizeMeta.shortLabel" not in cs_js
        and "watchlistStockCache" in cs_js
        and "formatKrMarcapLabel" in cs_js
        and "cs-btn-edit-my-pos" in cs_js
        and "cs-mtf-trend-strip" in cs_js
        and "data-cs-calc-sig" in cs_js
        and "clipDailyBarsToCurrentCandles" in cql_js,
    )
    check(
        "v103 Trader/Suite/Pro/CSS C-02/H-02/H-03/H-10/M-03..M-10/U-4..U-6 invariants",
        "isClosedTrade" in tr_js
        and "getClosedJournal" in tr_js
        and "dajavata_show_my_pos_v1" in tr_js
        and "dajavata_recent_compares_v1" in tr_js
        and "dj-xray-inst-strip" in suite_js
        and "dj-grid-2col" in suite_js
        and "/heat" in pro_js
        and "/note" in pro_js
        and "color-scheme: light" in st_css,
    )
    check(
        "v103 App/Home/Quant/News/MarketNote/Backend H-01/H-08..H-10/M-06..M-12/U-7..U-8 invariants",
        "data-view-css" in idx_html
        and ("window.openInDajavataScanner.__isStub = true" in idx_html or "_openScannerStub.__isStub = true" in idx_html)
        and "BroadcastChannel('dajavata_quotes_v1')" in app_js
        and "al-modal-title" in ch_js
        and "qh-cal-retry-month" in qh_js
        and "mn-lockup-mine" in (DIST / "market_note.js").read_text(encoding="utf-8")
        and "DART_API_KEY" in (ROOT / ".github" / "workflows" / "update-data.yml").read_text(encoding="utf-8")
        and "dajavata-static-v255" in (DIST / "sw.js").read_text(encoding="utf-8"),
    )
    check(
        "v104 Unified Bidirectional Live Quote Sync (Heatmap <-> Scanner 0ms parity + viewport scroll)",
        "upsertQuotes" in app_js
        and "getAllQuotes" in app_js
        and "applyBusQuotesToSectorTrees" in ch_js
        and "_mhLiveQuotesBusBound" in ch_js
        and "_csLiveQuotesBusHandler" in cs_js
        and "_csLiveScrollBound" in cs_js,
    )
    check(
        "v105 All-18 Indicator Bottom Signals (no slice-32 starvation) & Quant Lab 3-Stage/Drag/Sticky/X Panel",
        "allSignals: signals" in cql_js
        and "cql-bar-resizer" in cql_js
        and "data-cql-size" in cql_js
        and "cql-chip-close" in cql_js
        and "barSizeMode" in cql_js
        and "cs-ql-fchip-cnt" in cs_js
        and ".cql-bar-size-full" in cs_css
        and "position: sticky;" in cs_css,
    )
    check(
        "v106 Master Finale (B-01..B-14 + U-1..U-6: epoch MTF, 18-engine Long/Short BT, TP/SL drag, Lockup D-day, X-Ray Monthly, Quote Bus)",
        "function toEpochSec(" in cql_js
        and "data-bt-dir" in cs_js
        and "data-bt-dir" in cql_js
        and "_myPosLineCoords" in cs_js
        and "dajavata_scanner_qcache_v1" in cs_js
        and "getCompactQuantSummary" in cql_js
        and "pointerdown" in cql_js
        and "pro-wl-event-risk-banner" in pro_js
        and "dj-xray-monthly-grid" in suite_js
        and "dajavata:stock-notes-updated" in pro_js
        and "autoDetectUsMarketForCode" in tr_js
        and "fetchOrReuse(!!forceFetch" in ch_js
        and "pretendardvariable-dynamic-subset.min.css" in read_text(DIST / "privacy.html")
        and "37대 차트 퀀트 랩 엔진" in idx_html,
    )
    check(
        "v107 Loupist 6-Feature Pack (AI Prompt Copy, 0-LLM Thesis/Kill-Switch, Devil's Advocate, Cost/OOS Backtest, Hidden Theme Overlap, [[Wikilinks]] & Obsidian .md)",
        "cs-btn-copy-ai-prompt" in cs_js
        and "buildAiAnalysisPrompt" in cs_js
        and "cs-devils-advocate-card" in cs_js
        and "cs-chk-bt-cost" in cs_js
        and "cs-chk-bt-oos" in cs_js
        and "cql-bt-cost-chk" in cql_js
        and "cql-bt-oos-chk" in cql_js
        and "window.DajavataThesisChecks" in pro_js
        and "dajavata_thesis_checks_v1" in tr_js
        and "sb-devils-advocate-box" in app_js
        and "pro-wl-theme-overlap-box" in pro_js
        and "dj-xray-theme-overlap-box" in suite_js
        and "window.dajavataRenderWikiNoteHtml" in pro_js
        and "window.dajavataExportNotesMarkdown" in pro_js
        and "btn-export-notes-md" in tr_js,
    )
    check(
        "v108 Full Audit 18 Fixes & TOP 6 Upgrades (Zero-Lookahead MTF, Strict 70/30 OOS + Expectancy, Intel Cache, Negative Catalyst, Wiki Autocomplete/Backlinks, Morning Triage, Backend _try_float)",
        "computeHtfPeriodEndEpoch" in cql_js
        and "expectancyPct" in cs_js
        and "btExpandedKey" in cs_js
        and "computeAccountRiskPct" in cs_js
        and "Math.max(0, equity * (1 + ret / 100))" in cs_js
        and "tvTimeKey" in tvl_js
        and "window.dajavataEnsureIntelCaches" in pro_js
        and "window.dajavataFindNegativeCatalysts" in pro_js
        and "window.dajavataAttachWikiAutocomplete" in pro_js
        and "window.dajavataBuildMorningTriageItems" in pro_js
        and "dj-xray-theme-cap-sel" in suite_js
        and "dj-routine-triage-bar" in suite_js
        and "mh-morning-triage-slot" in ch_js
        and "def _try_float(" in main_py,
    )
    check(
        "v109 P0-A Drawings IndexedDB Vault, Multi-Tab Sync & Legacy Vault v3 Compat (no 30/40 truncation)",
        "window.DajavataDrawingsVault" in tr_js
        and "dajavata_drawings_idb_v1" in tr_js
        and "dajavata_drawings_sync_v1" in tr_js
        and "exportAllSync" in tr_js
        and "window.DajavataDrawingsVault.saveForStock" in cs_js
        and "list.slice(-30)" not in cs_js
        and "store.order.length > 40" not in cs_js
        and "DajavataDrawingsVault.getDrawnCodes" in pro_js,
    )
    check(
        "v109 P0-B Multi-Active FVG Queue, Strict Bull/Bear BPR, RSI>60 Unification & Strict IS-Closed OOS Auto",
        "activeBullFvgs" in cs_js
        and "activeBearFvgs" in cs_js
        and "i <= fvg.createdIdx" in cs_js
        and "function isBullishZone(" in cs_js
        and "z.type.includes('BPR')" not in cs_js.replace("else if (z.type.includes('BPR')) tagClass = 'bpr';", "")
        and "cs-chk-bt-rsi40" in cs_js
        and "autoTrainEndIdx" in cql_js
        and "IS_CLOSED_ONLY" in cql_js,
    )
    check(
        "v109 P0-C Risk Calculator Fee-Inclusive Floor & Reverse-Verification Guard",
        "calcStopLossForQty" in tr_js
        and "effectiveRiskPerUnit" in tr_js
        and "stopFeeCost" in tr_js
        and "_RiskEngine: Calculator" in tr_js,
    )
    check(
        "v109 P0-D Live Quote vs Period Close, Holiday-Aware Finality, EU Spot Proxy & Zero Hardcoded Featured Prices",
        "tfClosePrices" in cs_js
        and "evaluateLastCandleFinality" in cs_js
        and "pending_verify" in cs_js
        and "makeFeaturedMeta" in cs_js
        and "price: 1304000" not in cs_js
        and "price: 217.09" not in cs_js
        and "현물 지수 참조(선물 미수신)" in ch_js,
    )
    check(
        "v109 P0-E 3-Tier Search Exact-Match Priority, IME Guard, Calendar Pagination & Full Deterministic .ics",
        "getSearchTier" in cs_js
        and "isComposingSearch" in cs_js
        and "_lastCalDisplayEvents" in qh_js
        and "qh-cal-load-more" in qh_js
        and "fnv1aHex" in qh_js
        and "calEvents.slice(0, 120)" not in qh_js,
    )
    up_themes_py = (ROOT / "dajavata_backend" / "update_themes.py").read_text(encoding="utf-8")
    up_idx_py = (ROOT / "dajavata_backend" / "update_market_indices.py").read_text(encoding="utf-8")
    up_qh_py = (ROOT / "update_quant_hub.py").read_text(encoding="utf-8")
    check(
        "v110 P1-A Routing & State Parity (1m vs 1M case-sensitive tfChanged, ?preset= preview isolation, URL whitelist, calc handoff)",
        "normTfExact" in app_js
        and "VIEW_ALLOWED_URL_PARAMS" in app_js
        and "resolveCalcHandoff" in tr_js
        and "dajavata_calc_handoff_v1" in tr_js
        and "cql-preset-preview-banner" in cql_js
        and "applyPreset: applyQuantPreset" in cql_js,
    )
    check(
        "v110 P1-B Honest Negative Net Profit (no Math.max(0) clamp), ATR 3.5% Estimate Badge & Next-Bar Open Backtest",
        "netProfit = Math.max(0, targetProfit - feeCost)" not in tr_js
        and "손익분기 미달" in tr_js
        and "ATR 결측 · 3.5% 가정 기준" in app_js
        and "cs-chk-bt-nextopen" in cs_js
        and "fillMode === 'next_open'" in cs_js,
    )
    check(
        "v110 P1-C Async Race Guards (compareReqSeq on selectStock/setTimeframe/catch, spinner seq, qcache loadedCode, timer cancel)",
        "if (myCompareSeq !== compareReqSeq) return;" in cs_js
        and "state._openScannerTimer" in cs_js
        and "liveListLastSuccessTs" in cs_js
        and "toSigEpoch" in cs_js
        and "filteredActiveZones" in cs_js,
    )
    check(
        "v110 P1-D Signal/Personalization Honesty (US candidate separation, EPS missing label, RRG formula/estimate, X-Ray/sample isolation)",
        "수급 강세 후보" in cs_js
        and "강세 모멘텀 후보" in cs_js
        and "예정일 경과 (실적 미수신)" in qh_js
        and "집계완료 (공시참조)" not in qh_js
        and "모멘텀 기반 추정 궤적" in ch_js
        and "당일 60% + 3일 40%" in ch_js
        and "xray.userEdited === true" in nw_js
        and "pl.id === 'plan-sample-1'" in nw_js
        and "xrRaw.userEdited === true" in suite_js,
    )
    check(
        "v110 Extra-06 Backend JSON Cache Quality Guards (-30% drop rate, independent indices/stocks, dedupe, bounds)",
        "themes_dropped" in up_themes_py
        and "stocks_dropped" in up_themes_py
        and "def _sanitize_market_indices_payload" in up_idx_py
        and "def _dropped_too_much" in up_qh_py
        and "def _dedupe_by_code" in up_qh_py,
    )
    sw_txt = (DIST / "sw.js").read_text(encoding="utf-8")
    priv_txt = (DIST / "privacy.html").read_text(encoding="utf-8")
    check(
        "v111 P2-A Performance, Mobile Focus, RRG Fit & Touch Target (>=28px/32px)",
        "_inflightChartFetchMap" in cs_js
        and "_savedListScrollTop" in cs_js
        and "cs-btn-mobile-focus" in cs_js
        and "mh-rrg-fit-toggle" in ch_js
        and "min-width: 28px" in cs_css
        and "min-width: 32px" in cs_css,
    )
    check(
        "v111 P2-B Modal A11y (dialog/aria-modal/inert/focus-trap), Light-Theme Contrast & Safe SW Scope",
        "overlay.setAttribute('role', 'dialog')" in app_js
        and "overlay.setAttribute('aria-modal', 'true')" in app_js
        and "getBriefingFocusables" in app_js
        and "body.light-theme .cs-compare-alpha-badge.is-up" in cs_css
        and "k.startsWith('dajavata-static-')" in sw_txt
        and "isRootSpaNav" in sw_txt
        and "비식별 합산 통계" in priv_txt
        and 'name="mobile-web-app-capable"' in idx_html,
    )
    guide_slugs = ["chart-scanner", "accumulation", "risk-calculator", "us-calendar", "etf-compare", "portfolio-xray"]
    check(
        "v112 P3-A Scanner Upgrades (Trust Panel, Signal Timeline, Walk-Forward/Forming-Excl, Mobile TF Dock, Compare Basis)",
        "cs-trust-panel-wrap" in cs_js
        and "cs-signal-timeline-card" in cs_js
        and "cs-chk-bt-excl-forming" in cs_js
        and "cs-chk-bt-wf" in cs_js
        and "cs-mobile-tf-dock" in cs_js
        and "cs-compare-basis-sel" in cs_js,
    )
    check(
        "v112 P3-B Seeded Time Machine (MC-v2), Calc Break-even/1-Tick, Real RRG History & 6 Static SEO Guides",
        "cql-tm-seed-input" in cql_js
        and "0x6D2B79F5" in cql_js
        and "calc-breakeven-box" in tr_js
        and "oneTickPnl" in tr_js
        and "rrg_history.json" in up_themes_py
        and "rrg_history.json" in ch_js
        and all((DIST / "guide" / f"{sl}.html").exists() for sl in guide_slugs),
    )
    check(
        "v113 Signal Timeline & Quant Lab Tables (Category Filter, Win-Rate/+5/+10/+20 Summary, Default 10 + Expand/Collapse, CSV)",
        "renderSignalTimelineCard" in cs_js
        and "cs-tl-summary-strip" in cs_js
        and "cs-tl-filter-chips" in cs_js
        and "cs-tl-expand-btn" in cs_js
        and "cs-tl-csv-btn" in cs_js
        and "cs-ql-sig-expand-btn" in cs_js
        and "cs-ql-summary-strip" in cs_js
        and "data-ql-dir-filter" in cs_js
        and ".cs-sig-summary-strip" in cs_css
        and ".cs-table-expand-btn" in cs_css,
    )
    headers_txt = (DIST / "_headers").read_text(encoding="utf-8")
    llms_txt = (DIST / "llms.txt").read_text(encoding="utf-8")
    check(
        "v114 Final Polish (rrg_history seed, quant-* CSS promote, HSTS, llms/guide links, titles, shortcuts, pulse, PNG card)",
        (DIST / "data" / "rrg_history.json").exists()
        and "v.indexOf('quant-') === 0" in idx_html
        and "/light/style.css" not in idx_html
        and "/guide/" in idx_html
        and "/guide/chart-scanner" in llms_txt
        and "Strict-Transport-Security" in headers_txt
        and "/guide/*" in headers_txt
        and "openScannerShortcutsModal" in cs_js
        and "exportScannerSummaryPng" in cs_js
        and "cs-btn-export-png" in cs_js
        and "cs-btn-shortcuts" in cs_js
        and "state.tlExpanded = false" in cs_js
        and "포트폴리오 X-Ray" in (DIST / "dajavata_suite.js").read_text(encoding="utf-8"),
    )
    check(
        "v115 Split MTF Phase 1-3 Indicators (ICT/BB/SuperTrend/VRVP/AutoFib/RefLines, TF/Log/Resizer/RSI/Volume, AVWAP/NW/AlphaTrend/VCP)",
        "SPLIT_MTF_PREFS_KEY" in cs_js
        and "cs-split-mtf-ind-pop" in cs_js
        and "cs-split-mtf-overlay" in cs_js
        and "cs-split-mtf-rsi-wrap" in cs_js
        and "cs-split-mtf-tf-sel" in cs_js
        and "cs-split-mtf-resizer" in cs_js
        and "computeSplitSuperTrend" in cs_js
        and "computeSplitNwKernel" in cs_js
        and "computeSplitAlphaTrend" in cs_js
        and "detectSplitVcpBase" in cs_js
        and ".cs-split-mtf-ind-pop" in cs_css,
    )
    import xml.etree.ElementTree as _ET
    idx_h1s = re.findall(r"<h1\b[^>]*>[\s\S]*?</h1>", idx_html, re.I)
    rss_file = DIST / "rss.xml"
    rss_items_cnt = 0
    if rss_file.is_file():
        try:
            rss_items_cnt = len(_ET.fromstring(rss_file.read_bytes()).findall("./channel/item"))
        except Exception:
            rss_items_cnt = -1
    idxnow_file = DIST / "dajavata9f3c7e2b4a81650d9c4e7f2a1b8c6d5e.txt"
    check(
        "v116 Naver SEO Indexing (single H1 in index.html, valid RSS 2.0, IndexNow key, SPA nofollow & publisher.py hook)",
        len(idx_h1s) == 1
        and "application/rss+xml" in idx_html
        and 'rel="nofollow"' in idx_html
        and rss_items_cnt >= 15
        and idxnow_file.is_file()
        and idxnow_file.read_text(encoding="utf-8").strip() == "dajavata9f3c7e2b4a81650d9c4e7f2a1b8c6d5e"
        and "rebuild_rss_xml" in (ROOT / "article_studio" / "publisher.py").read_text(encoding="utf-8"),
    )

    cql2_path = DIST / "chart_quant_lab_v2.js"
    cql2_js = cql2_path.read_text(encoding="utf-8") if cql2_path.is_file() else ""
    check(
        "v117 Quant Lab V2 (TV TOP 15 · 5 Modular Packs · 11 Causal Backtest · Split MTF Phase 4 · Vault v3)",
        cql2_path.is_file()
        and "chart_quant_lab_v2.js?v=" in idx_html
        and "dajavata_chart_quant_lab_v2" in tr_js
        and "ChartQuantLabV2.drawOnCanvas" in cs_js
        and "ChartQuantLabV2.getBacktestEntrySets" in cs_js
        and "computeSplitKalmanLine" in cql2_js
        and "computeGaussianChannel" in cql2_js
        and "computeTDSequential" in cql2_js
        and "computeAutoElliott" in cql2_js
        and "computeTPO" in cql2_js
        and "computePolyRegVP" in cql2_js
        and ".cs-ql2-popover" in cs_css,
    )
    check(
        "v118 Quant Lab V2 Oscillator Axes/Sync/Resize/Crosshair & Weinstein 4-Stage Ribbon/Legend/Guide",
        "OSC_UI_KEY" in cql2_js
        and "cql-v2-osc-resizer" in cql2_js
        and "cql-v2-osc-sync" in cql2_js
        and "data-osc-size" in cql2_js
        and "data-osc-expand" in cql2_js
        and "stageMeta" in cql2_js
        and "S1 바닥(매집)" in cql2_js
        and ".cql-v2-osc-resizer" in cs_css
        and "chart_quant_lab_v2.js?v=" in idx_html
        and "if (!ind) return;" in cs_js,
    )
    tvl_js = (DIST / "chart_tv_legends.js").read_text(encoding="utf-8")
    check(
        "v120 All Oscillators (V1/MTF/TV/V2) X-Date/Y-Value Axes, Current Pills, V2 Crosshair Sync & 2x2 Grid",
        "drawMiniAxesAndPill" in cql_js
        and "cql-xhair-tip" in cql_js
        and "drawTvAxesAndPill" in tvl_js
        and "syncCrosshairTime" in cql2_js
        and "ChartQuantLabV2.syncCrosshairTime" in cs_js
        and "repeat(2, minmax(0, 1fr))" in cs_css
        and ".cql-xhair-tip" in cs_css,
    )
    check(
        "v121 Split MTF RSI 3-Way Crosshair Sync, 1:1 Whitespace Alignment, 70/50/30 Axes & Size/Drag Resizer",
        "syncSplitRsiCrosshair" in cs_js
        and "updateSplitRsiHeaderReadout" in cs_js
        and "applySplitRsiHeight" in cs_js
        and "cs-split-mtf-rsi-resizer" in cs_js
        and "data-split-rsi-h" in cs_js
        and "rsiHeight: 150" in cs_js
        and ".cs-split-mtf-rsi-resizer" in cs_css,
    )
    guide_cs_txt = (DIST / "guide" / "chart-scanner.html").read_text(encoding="utf-8")
    check(
        "v122 Option C Full Master Package (7 Bug Fixes + 8 Upgrades: Replay V2, Intraday X-Axis, Light Theme, Vault 41, Backend SWR, V2 Presets/AI/Timeline/Guide, Ind-Bar Collapse, Direct Hover, SEO 33, Cross-Links)",
        "ChartQuantLabV2.onCandlesLoaded(slice" in cs_js
        and "/^(?:\\d+[mh]|minute)/" in cql2_js
        and "/^(?:\\d+[mh]|minute)/" in cql_js
        and "refreshTheme()" in cql2_js
        and "refreshTheme()" in cql_js
        and "body.light-theme .cs-chart-legend-bar" in cs_css
        and "dajavata_chart_quant_lab_v2_ui" in tr_js
        and "dajavata_split_mtf_prefs_v1" in tr_js
        and "cql-v2-osc-reopen" in cql2_js
        and "aria-hidden" in app_js
        and "_FAST_HTTP_SESSION" in main_py
        and "_is_kr_market_open_kst" in main_py
        and "v2_swing" in cs_js
        and "v2_orderflow" in cs_js
        and "cs-btn-toggle-ind-bar" in cs_js
        and "is-ind-bar-collapsed" in cs_css
        and "_cqlDirectHoverBound" in cql_js
        and "37대 퀀트" in llms_txt
        and "37대 퀀트 엔진" in guide_cs_txt
        and "max-age=60, stale-while-revalidate=300" in headers_txt
        and ("/*.js" in headers_txt or "/chart_quant_lab_v2.js" in headers_txt)
        and "btn-calc-open-chart" in tr_js
        and "btn-open-journal-chart" in tr_js,
    )
    cfe_path = DIST / "chart_formula_engine.js"
    cfv_path = DIST / "chart_formula_vault.js"
    cfs_path = DIST / "chart_formula_studio.js"
    cfs_css_path = DIST / "chart_formula_studio.css"
    lib_path = DIST / "data" / "formula_library.json"
    cfe_js = cfe_path.read_text(encoding="utf-8") if cfe_path.is_file() else ""
    cfv_js = cfv_path.read_text(encoding="utf-8") if cfv_path.is_file() else ""
    cfs_js = cfs_path.read_text(encoding="utf-8") if cfs_path.is_file() else ""
    check(
        "v123 Formula Studio Phase 1 (Safe AST Engine 0-eval, IndexedDB Vault 30-Active, Unified Search, Kiwoom Editor, Active Chip Bar, Lower Osc Drawer)",
        cfe_path.is_file() and cfv_path.is_file() and cfs_path.is_file() and cfs_css_path.is_file() and lib_path.is_file()
        and "eval(" not in cfe_js
        and "new Function(" not in cfe_js
        and "window.ChartFormulaEngine" in cfe_js
        and "window.ChartFormulaVault" in cfv_js
        and "total: 30" in cfv_js
        and "window.ChartFormulaStudio" in cfs_js
        and "cs-btn-indicator-search" in cs_js
        and "cs-custom-formula-active-bar" in cs_js
        and "ChartFormulaStudio.drawOnCanvas" in cs_js
        and "dajavata_formula_vault_v1" in tr_js
        and "chart_formula_engine.js?v=" in idx_html
        and ("/*.js" in headers_txt or "/chart_formula_studio.js" in headers_txt),
    )
    check(
        "v124 Formula Studio Phase 2 (Shading Background, User Functions & Cycle Guard, Cloud Fill, Pine Converter, Extensible Registry, Sidebar Vault Page)",
        "detectFunctionCycles" in cfe_js
        and "convertPineCoreToFormula" in cfe_js
        and "DajavataIndicatorRegistry" in cfs_js
        and "drawBackground" in cfs_js
        and "drawBetweenPlotsFill" in cfs_js
        and "renderVaultPage" in cfs_js
        and "ChartFormulaStudio.drawBackground" in cs_js
        and "formula-vault-container" in idx_html
        and "showFormulaVaultView" in app_js,
    )
    check(
        "v125 Formula Studio Phase 3 (Zero-Lookahead Bar Replay, Signal Timeline, 3Y Backtester, PNG/AI Prompt & Alpha Vault Formula Sharing)",
        "getTimelineSignals" in cfs_js
        and "getBacktestEntrySets" in cfs_js
        and "getCompactSummary" in cfs_js
        and "ChartFormulaStudio.onCandlesLoaded(slice" in cs_js
        and "ChartFormulaStudio.getTimelineSignals" in cs_js
        and "ChartFormulaStudio.getBacktestEntrySets" in cs_js
        and "cf_buy" in cs_js
        and "shareFormulaToVault" in ch_js
        and "handleImportVaultFormula" in ch_js
        and "formulaBundle" in main_py,
    )
    check(
        "v126 Formula Studio Dynamic Plots (+ 수식 추가 up to 20, 삭제, Dynamic Cloud Fill A/B, 20-Plot Pine Converter)",
        "const MAX_PLOTS = 20;" in cfv_js
        and "const MAX_PLOTS = 20;" in cfs_js
        and "cfs-add-plot" in cfs_js
        and "cfs-del-plot" in cfs_js
        and "plotExprs.slice(0, 20)" in cfe_js,
    )
    lib_data = json.loads(lib_path.read_text(encoding="utf-8")) if lib_path.is_file() else {}
    cfs_css = cfs_css_path.read_text(encoding="utf-8") if cfs_css_path.is_file() else ""
    check(
        "v127/v128 Kiwoom 95%+ Engine Spec, 45+ Formula Official Library, Subcat Filters & Scrollable Vault Container",
        "env.whiteline" in cfe_js
        and "env.amount" in cfe_js
        and "env.date" in cfe_js
        and "'만일'" in cfe_js
        and "reg(['lrl'" in cfe_js
        and "reg(['rvi'" in cfe_js
        and "reg(['vr'" in cfe_js
        and "collectSmartWarnings" in cfe_js
        and len(lib_data.get("items", [])) >= 45
        and "cfs-lib-subcats" in cfs_js
        and "cfs-vp-lib-subcats" in cfs_js
        and ".formula-vault-container" in cfs_css
        and "overflow-y: auto;" in cfs_css,
    )
    check(
        "v129 Signal Y-Scale Auto-Sync, Pattern Pill Badges, 2D Collision Guard, Chip Hover Highlight & Crosshair Detail Card",
        "scheduleYScaleSettleCheck" in cfs_js
        and "ensureChartYScaleSyncListeners" in cfs_js
        and "drawSignalPill" in cfs_js
        and "getShortSignalLabel" in cfs_js
        and "renderSignalHoverTip" in cfs_js
        and "cfs-bar-toggle-labels" in cfs_js
        and "cfs-sig-hover-tip" in cfs_css,
    )
    check(
        "v130 Smart Hollow Candles Toggle + Custom BarColor 5th Kind (1..10 Rules) + 3 Official Presets (48 Library Items)",
        "VERSION: '2.3.0'" in cfe_js
        and "formula.kind === 'barcolor'" in cfe_js
        and "barcolor: 6" in cfv_js
        and "hollowCandles: false" in cfv_js
        and "applyHollowCandleMode" in cfs_js
        and "cfs-btn-hollow-candles" in cfs_js
        and "cfs-add-rule" in cfs_js
        and len(lib_data.get("items", [])) >= 48
        and "lib_bc_macd_osc_4color" in lib_path.read_text(encoding="utf-8"),
    )
    check(
        "v131 BarColor Intuitive Legend Ribbon, Rule Hover Highlight, 1-Click Switcher, Live Readout, Guide Modal & Upgraded EVWMA/MFI Formulas",
        "hasLibraryUpdate" in cfv_js
        and "updateFromLibrary" in cfv_js
        and "renderLegendRibbon" in cfs_js
        and "openBarcolorGuideModal" in cfs_js
        and "updateLegendLiveReadout" in cfs_js
        and "highlightBarcolorRule" in cfs_js
        and "cfs-bc-tip" in cfs_js
        and "cfs-legend-ribbon" in cfs_css
        and "compiled-ir-v1" in lib_path.read_text(encoding="utf-8"),
    )
    check(
        "v132 Full-Site Master Stabilization & Option C Upgrades (P0/P1/P2 Fixes + Real-Stock Preview + Split MTF Custom Sync + Backend Security/SWR/RateLimit)",
        "resetAll" in cfv_js
        and "preserveParams" in cfv_js
        and "formula_library.json?v=" in cfv_js
        and "parsePinePlotCall" in cfe_js
        and "cfs-pine-drawer" in cfs_js
        and "cfs-leg-fold-btn" in cfs_js
        and "cfs-vp-body-host" in cfs_js
        and "cfs-btn-upd" in cfs_css
        and "customFormulas: false" in cs_js
        and "if (!combinedRaw.length)" in cs_js
        and "_djActiveThesisSyncHandler" in suite_js
        and "import_vault" in ch_js
        and "if (currentMode !== 'scanner'" in app_js
        and "'formula-vault', 'scanner', 'screener', 'watchlist'" in app_js
        and "formula-vault-container" in (DIST / "mobile_ux.js").read_text(encoding="utf-8")
        and "_check_rate_limit" in main_py
        and "_fetch_stock_briefing_uncached" in main_py
        and '@app.get("/api/chart/auto")' not in main_py
        and "concurrency:" in (ROOT / ".github" / "workflows" / "update-data.yml").read_text(encoding="utf-8"),
    )
    ut_py = (BACKEND / "update_themes.py").read_text(encoding="utf-8")
    uq_py = (BACKEND / "update_quant_hub.py").read_text(encoding="utf-8")
    unw_py = (BACKEND / "update_news_wire.py").read_text(encoding="utf-8")
    umn_py = (BACKEND / "update_market_note.py").read_text(encoding="utf-8")
    check(
        "v133 Post-v132 Master Package & Curated Indicator Library (Batchers, Backend XSS/Dedup, Stealth Owner Mode, Clean View, Replay, Parallel Loader, SW Cache-First, SEO Guide)",
        "isVersionedAsset" in sw_txt
        and "loadScriptsOrderedParallel" in idx_html
        and "보조지표 도서관" in idx_html
        and (DIST / "guide" / "formula-studio.html").is_file()
        and "dajavata_owner_studio_v1" in cfs_js
        and "closeAllModals" in cfs_js
        and "cfs-lib-swatches" in cfs_js
        and "cfs-vp-new" not in cfs_js
        and "cfs-vault-code-preview" not in cfs_js
        and "America/New_York" in cfe_js
        and "compareSeriesData" in cs_js
        and "state.replayCursor" not in cs_js
        and "_splitMtfHollowApplied" in cs_js
        and "oosInfo.status === 'is-warn'" in cs_js
        and "fedRateAlignedPts" in qh_js
        and "cryptoLeverage" in tr_js
        and "_wlInFlight" in pro_js
        and "prevVoteSnap" in (DIST / "market_note.js").read_text(encoding="utf-8")
        and "if (existing && existing.loading) return;" in nw_js
        and 'rrg_biz_dt.strftime("%Y-%m-%d")' in ut_py
        and "day1Pos" in ut_py
        and "krIpoMonthsByYear" in uq_py
        and "trendDeposit?page=" in uq_py
        and "trendDeposit?page=" in umn_py
        and "raw_xml_fname.split(\"/\")[-1]" in unw_py
        and "_IMPORT_DEDUP_SET" in main_py
        and "data:image/(?:png|jpe?g|gif|webp);base64," in main_py,
    )
    m_cal_render = re.search(r"function renderCalendarView\([\s\S]{0,400}", qh_js)
    check(
        "v134 Post-v133 Full Master Package (Zero Calendar Recursion, Backend List+Pooling+SVG Block, True Neglect52, Scanner Cache+HiDPI+Backtest V2/CF, RRG Breakouts, KR Calendar SEIBro/IPO, 6J Precision, Guide Hub)",
        "ignoreSearch: true" in sw_txt
        and "_urlPromises" in idx_html
        and (DIST / "guide" / "index.html").is_file()
        and "Content-Security-Policy" in read_text(DIST / "_headers")
        and bool(m_cal_render) and "render();" not in m_cal_render.group(0)
        and "ensureMarketNoteCacheLoaded" in qh_js
        and "seibro_api" in qh_js
        and "renderMainHomeDashboardSafe(true)" in ch_js
        and "mh-rrg-breakout-strip" in ch_js
        and "async function _fetchLiveChartDatasetNetwork(" in cs_js
        and "function getCanvasLogicalW(" in cs_js
        and "ChartQuantLabV2.getBacktestEntrySets" in cql_js
        and "ChartFormulaStudio.getBacktestEntrySets" in cql_js
        and "scheduleOscRedraw" in cfs_js
        and "cfs-owner-create-btn" in cfs_js
        and "deletedBeforeInit" in cfv_js
        and "reg(['ta.valuewhen']" in cfe_js
        and "priceDecimals" in tr_js
        and "btn-snap-krx-ticks" in tr_js
        and "dajavata:xray-updated" in pro_js
        and "xray.userEdited === true" in (DIST / "market_note.js").read_text(encoding="utf-8")
        and "from typing import Any, Dict, List, Optional" in main_py
        and "TRUST_CLOUDFLARE_PROXY" in main_py
        and "_ALLOWED_CHART_PERIODS" in main_py
        and "requests.get(" not in main_py
        and "high52 - current_price" in ut_py,
    )
    umi_py = (BACKEND / "update_market_indices.py").read_text(encoding="utf-8")
    cql2_js = (DIST / "chart_quant_lab_v2.js").read_text(encoding="utf-8")
    mn_css = (DIST / "market_note.css").read_text(encoding="utf-8")
    tr_css = (DIST / "trader_room.css").read_text(encoding="utf-8")
    check(
        "v135 External Cross-Audit Master Package (All 31 Fixes + 5 Upgrades: SW/Headers, Crypto Step/MinQty, Breakeven Tick, Tranche Fees, IDB Vault, Causal nz/Fingerprint/Sci, MTF 1Y/Replay, Weinstein RS, DCA Trading-Day, Popstate Compare Clear, News Freshness, Contrast, Backtest CSV, Save-Data)",
        "event.waitUntil(caches.open(SW_CACHE)" in sw_txt
        and "/guide/*" in headers_txt
        and "updateViaCache: 'none'" in idx_html
        and "/guide/chart-scanner.html" not in idx_html
        and "_dajavataModuleStatus" in idx_html
        and "isSaveData" in idx_html
        and "extractChartRows" in cql2_js
        and "rsAvailable: hasBench" in cql2_js
        and "if (targetTf === '1Y')" in cs_js
        and "cs-bt-export-csv" in cs_js
        and "fullTradeLog" in cs_js
        and "blownUp" in cs_js
        and "인과 지표만 종합" in cs_js
        and "computeCandlesFingerprint" in cfe_js
        and "_activeEvalCtx" in cfe_js
        and "idbCommitted" in cfv_js
        and "isPlausibleRaw" in cfv_js
        and "cfs-ed-lookahead-check" in cfs_js
        and "readFormulaVaultIdbFallback" in tr_js
        and "remainingRisk1R" in tr_js
        and "calc-1r-buffer-note" in tr_js
        and "const beTick = getKrxTickUnit(breakevenPrice, krxIsEtf)" in tr_js
        and "calcBlendedRoundTripFee" in tr_js
        and 'for="calc-capital"' in tr_js
        and 'aria-describedby="calc-risk-guide"' in tr_js
        and "background: #d92d3e;" in tr_css
        and "pendingDcaCash" in suite_js
        and "cancelPendingScannerRouteTimers" in app_js
        and "window.ChartScanner.applyCompare('');" in app_js
        and "liveIsFresher" in nw_js
        and "rrgHistoryFetching" in ch_js
        and "openColor = isLight ? '#047857'" in ch_js
        and "body.light-theme .mn-mq-odd-link" in mn_css
        and "indices_fallback" in umi_py
        and "raw_neg52 is not None" in ut_py
        and "rrg_biz_dt.weekday() == 5" in ut_py,
    )
    mn_js = (DIST / "market_note.js").read_text(encoding="utf-8")
    cfs_css = (DIST / "chart_formula_studio.css").read_text(encoding="utf-8")
    rss_xml = (DIST / "rss.xml").read_text(encoding="utf-8")
    check(
        "v136 Final Full-Site Audit & 10-Upgrade Master Package (P0-01 Backtest Crash Fix, U-01 Visitor Param Tuning w/ 0 Raw Code, U-02..U-10, 0 CSP Violations, IDB Full Clear/Restore, 2026 KRX Tax 0.20%/ETF 0%, Backend SWR + 6-Pass XSS + Auth Lock)",
        "dajavata-static-v255" in sw_txt
        and "warmingRefetchCount" in ch_js
        and "_themesBgRetryDone" in app_js
        and '"warming": True' in main_py
        and "caches.open(SW_CACHE)" in sw_txt and "'/manifest.json'" in sw_txt
        and "https://static.cloudflareinsights.com" in headers_txt
        and "https://cloudflareinsights.com" in headers_txt
        and "/llms-full.txt" in headers_txt
        and (DIST / "llms-full.txt").is_file()
        and "www.dajavata.com" not in rss_xml
        and 'hreflang="ko"' in idx_html
        and 'role="dialog" aria-modal="true" aria-labelledby="modal-legal-title"' in idx_html
        and "chart_quant_lab.js?v=" in idx_html
        and "chart_scanner.js?v=" in idx_html
        and "chart_formula_studio.js?v=" in idx_html
        and "trader_room.js?v=" in idx_html
        and "engineSpecs" not in cql_js
        and "cql-mtf-confluence-matrix" in cql_js
        and "atr_trail" in cql_js
        and "smcOosCache" in cql_js
        and "allSignals: signals" in cql_js
        and "ctx.clip();" in cql2_js
        and "cs-wl-signal-scan-btn" in cs_js
        and "state.showWilderRSI" in cs_js
        and "Array.isArray(raw.rules) && raw.rules.length > 0" in cfv_js
        and "cfs-pp-reset" in cfs_js
        and "owner_custom" in cfs_js
        and "body.light-theme .cfs-btn.active" in cfs_css
        and "clearIdbDatabaseStore" in tr_js
        and "writeFormulaVaultIdbFallback" in tr_js
        and "calc-krx-tax-mode" in tr_js
        and "j-from-watchlist-sel" in tr_js
        and "taxRate: 0.20" in tr_js
        and "e.target.closest" in pro_js
        and "nbp > 0 && tgt > nbp" in suite_js
        and "mh-my-pos-heat-bar" in ch_js
        and "qh-etf-compare-drawer" in qh_js
        and "qh-cal-surp-pills" in qh_js
        and "mn-regime-playbook-card" in mn_js
        and "nw-mat-filter-bar" in nw_js
        and "data-nw-ks-code" in nw_js
        and "_ADMIN_AUTH_LOCK" in main_py
        and "_load_freshest_json_with_raw" in main_py
        and "_heatmap_refresh_lock" in main_py
        and "_NEWS_WIRE_REFRESH_LOCK" in main_py
        and "for _ in range(6):" in main_py
        and "allow_nan=False" in uq_py
        and "formula_library.json" in read_text(WORKFLOW),
    )
    check(
        "v151 5-Item UX & Calendar Sync Upgrade (RRG zoom/quad, Lockup focus vs overview, IPO year/sort/withdrawn, Favorites in Settings & Library, Holiday ghost dedup & economic live sync)",
        "mh-rrg-zoom-bar" in ch_js
        and "data-rrg-focus-quad" in ch_js
        and "mn-panel-focus-lockup" in mn_js
        and "mn-badge-withdrawn" in mn_js
        and "mn-ipo-withdrawn-toggle" in mn_js
        and "fmtIpoPeriodHtml" in mn_js
        and "sortIpoItems" in mn_js
        and "cfs-pp-fav-btn" in cfs_js
        and "data-vp-fav-id" in cfs_js
        and "id: 'fav', label: '⭐ 즐겨찾기'" in cfs_js
        and "releasedByEv" in qh_js
        and "hasStalePastEconomic" in qh_js
        and "qh-cal-force-refresh" in qh_js
        and "released_ev_days" in main_py
        and "refresh: int = 0" in main_py
        and "released_ev_days" in uq_py,
    )
    check(
        "v152 Option C Full Master Package (33 Bugs Fixed P0 5 + P1 14 + P2 14 & 10 Zero-Cost Upgrades U-01~U-10 + Enforcing CSP)",
        "chartInstances[" not in read_text(DIST / "chart_multichart.js")
        and "activeNames.push(" not in read_text(DIST / "chart_multichart.js").split("function computeTileSignalsAndBacktest")[0]
        and "cs-mc-sig-badge" in read_text(DIST / "chart_multichart.js")
        and "mh-rrg-svg-scroll" in ch_js
        and "applyRrgSvgHighlight" in ch_js
        and "_SHARED_MF_KEYS" in main_py
        and "_SHARED_MF_KEYS" in uq_py
        and "_build_upcoming_ipo_lockup_estimates" in mn_py
        and "years_to_fetch" in mn_py
        and "mn-lockup-ics-btn" in mn_js
        and "mn-panel-upcoming-est" in mn_js
        and "cfs-fav-quick-bar" in cfs_js
        and "cfs-pp-stat-bar" in cfs_js
        and "getFavorites:" in cfv_js
        and "qh-cal-beat-summary" in qh_js
        and "_calReqSeq" in qh_js
        and "nw-btn-unread" in nw_js
        and "_nwKeyTriageBound" in nw_js
        and "book-pref-pin-checklist" in app_js
        and "data-book-pref-filter" in app_js
        and "Content-Security-Policy:" in headers_txt
        and "Content-Security-Policy-Report-Only:" not in headers_txt
        and "Cross-Origin-Opener-Policy:" in headers_txt
        and "dajavata-static-v255" in sw_txt,
    )

    # [v138] Python AST undefined-global check across core backend scripts (catches NameError like undefined KST at test time)
    import ast, builtins
    _py_builtins = set(dir(builtins)) | {"__file__", "__name__", "__doc__", "__package__", "__spec__", "__annotations__"}

    def _find_undefined_globals(py_path: Path) -> list[str]:
        tree = ast.parse(py_path.read_text(encoding="utf-8"), filename=str(py_path))
        undef: list[str] = []

        def _collect_targets(node, out: set[str]):
            if isinstance(node, ast.Name):
                out.add(node.id)
            elif isinstance(node, (ast.Tuple, ast.List)):
                for e in node.elts:
                    _collect_targets(e, out)
            elif isinstance(node, ast.Starred):
                _collect_targets(node.value, out)

        def _collect_block_bindings(stmts, out: set[str]):
            for st in stmts:
                if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    out.add(st.name)
                elif isinstance(st, ast.Import):
                    for a in st.names:
                        out.add(a.asname or a.name.split(".")[0])
                elif isinstance(st, ast.ImportFrom):
                    for a in st.names:
                        if a.name != "*":
                            out.add(a.asname or a.name)
                elif isinstance(st, ast.Assign):
                    for t in st.targets:
                        _collect_targets(t, out)
                elif isinstance(st, ast.AnnAssign) and st.target:
                    _collect_targets(st.target, out)
                elif isinstance(st, ast.AugAssign):
                    _collect_targets(st.target, out)
                elif isinstance(st, (ast.For, ast.AsyncFor)):
                    _collect_targets(st.target, out)
                    _collect_block_bindings(st.body, out)
                    _collect_block_bindings(st.orelse, out)
                elif isinstance(st, (ast.With, ast.AsyncWith)):
                    for item in st.items:
                        if item.optional_vars:
                            _collect_targets(item.optional_vars, out)
                    _collect_block_bindings(st.body, out)
                elif isinstance(st, ast.If):
                    _collect_block_bindings(st.body, out)
                    _collect_block_bindings(st.orelse, out)
                elif isinstance(st, ast.While):
                    _collect_block_bindings(st.body, out)
                    _collect_block_bindings(st.orelse, out)
                elif isinstance(st, ast.Try):
                    _collect_block_bindings(st.body, out)
                    for h in st.handlers:
                        if h.name:
                            out.add(h.name)
                        _collect_block_bindings(h.body, out)
                    _collect_block_bindings(st.orelse, out)
                    _collect_block_bindings(st.finalbody, out)
                elif isinstance(st, (ast.Global, ast.Nonlocal)):
                    out.update(st.names)
                elif isinstance(st, ast.Expr) and isinstance(st.value, ast.NamedExpr):
                    _collect_targets(st.value.target, out)

        def _collect_walrus(node, out: set[str]):
            for sub in ast.walk(node):
                if isinstance(sub, ast.NamedExpr):
                    _collect_targets(sub.target, out)

        mod_scope = set(_py_builtins)
        _collect_block_bindings(tree.body, mod_scope)
        _collect_walrus(tree, mod_scope)

        def _visit(node, scopes: list[set[str]]):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                for d in node.decorator_list:
                    _visit(d, scopes)
                for d in node.args.defaults + [x for x in node.args.kw_defaults if x is not None]:
                    _visit(d, scopes)
                if node.returns:
                    _visit(node.returns, scopes)
                local = set()
                for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs:
                    local.add(a.arg)
                    if a.annotation:
                        _visit(a.annotation, scopes)
                if node.args.vararg:
                    local.add(node.args.vararg.arg)
                if node.args.kwarg:
                    local.add(node.args.kwarg.arg)
                _collect_block_bindings(node.body, local)
                for st in node.body:
                    _collect_walrus(st, local)
                new_scopes = scopes + [local]
                for st in node.body:
                    _visit(st, new_scopes)
                return
            if isinstance(node, ast.Lambda):
                for d in node.args.defaults + [x for x in node.args.kw_defaults if x is not None]:
                    _visit(d, scopes)
                local = {a.arg for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs}
                if node.args.vararg:
                    local.add(node.args.vararg.arg)
                if node.args.kwarg:
                    local.add(node.args.kwarg.arg)
                _visit(node.body, scopes + [local])
                return
            if isinstance(node, ast.ClassDef):
                for d in node.decorator_list:
                    _visit(d, scopes)
                for b in node.bases:
                    _visit(b, scopes)
                for kw in node.keywords:
                    _visit(kw.value, scopes)
                cls_scope = set()
                _collect_block_bindings(node.body, cls_scope)
                for st in node.body:
                    _visit(st, scopes + [cls_scope])
                return
            if isinstance(node, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
                comp_scope = set()
                cur_scopes = scopes + [comp_scope]
                for gen in node.generators:
                    _visit(gen.iter, cur_scopes)
                    _collect_targets(gen.target, comp_scope)
                    for cond in gen.ifs:
                        _visit(cond, cur_scopes)
                if isinstance(node, ast.DictComp):
                    _visit(node.key, cur_scopes)
                    _visit(node.value, cur_scopes)
                else:
                    _visit(node.elt, cur_scopes)
                return
            if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
                if not any(node.id in sc for sc in scopes):
                    undef.append(f"{py_path.name}:{getattr(node, 'lineno', '?')}:{node.id}")
                return
            for child in ast.iter_child_nodes(node):
                _visit(child, scopes)

        for st in tree.body:
            _visit(st, [mod_scope])
        return sorted(set(undef))

    ast_undef_all = []
    for py_f in sorted(BACKEND.glob("*.py")):
        ast_undef_all.extend(_find_undefined_globals(py_f))
    check(
        "v138 Python AST zero undefined globals across all dajavata_backend/*.py",
        len(ast_undef_all) == 0,
        f"undefined={ast_undef_all[:10]}",
    )

    llms_full_txt = read_text(DIST / "llms-full.txt")
    llms_txt = read_text(DIST / "llms.txt")
    math_idx_txt = read_text(DIST / "math" / "index.html")
    check(
        "v138 Post-v137 Full Master Package (28 Fixes + 8 Upgrades U-01..U-08: Watchdog, Backend SWR+ETag, Visitor Vault Redaction, Watchlist 4x Parallel Scan, Consensus HLine/Alert, Backtest Confirm Combo, ETF 10Y Sim, Live FX Bus, Thesis Home Bar, PWA/Headers/LLMs)",
        "KST = datetime.timezone(datetime.timedelta(hours=9))" in uq_py
        and "merge_with_channel_safeguard" in unw_py
        and "_render_github_actions_watchdog" in main_py
        and "_RAW_JSON_ETAG_CACHE" in main_py
        and "_trigger_themes_bg_refresh" in main_py
        and "_trigger_quant_hub_bg_refresh" in main_py
        and "_load_theme_details_cached" in main_py
        and "live_indices_fetched" in main_py
        and "DefaultCookiePolicy" in main_py
        and "DATA_CHANGED=1" in read_text(WORKFLOW)
        and "cs-wl-only-hits-btn" in cs_js
        and "addHorizontalLevel(" in cs_js
        and "cfParamsById" in cs_js
        and "cs-mob-fs-lock" in cs_js
        and "allDiamonds: diamonds" in cql_js
        and "cql-bt-confirm-sel" in cql_js
        and "data-cons-hline" in cql_js
        and "statusTxt: '표본 부족'" in cql_js
        and "libraryRef: true" in cfv_js
        and "_paramPopPreviewTimer" in cfs_js
        and "cs-mob-fs-lock" in read_text(DIST / "mobile_ux.js")
        and "etfCompareTickersKR" in qh_js
        and "qh-etf-sim-box" in qh_js
        and "ChartScanner.applyCompare" in qh_js
        and "openThesisModal:" in pro_js
        and "riskMultiplier:" in mn_js
        and "redactFormulaVaultForVisitor" in tr_js
        and "tw-wl-select" in tr_js
        and "regimeRiskAppliedPct" in tr_js
        and "dajavata:fx-updated" in ch_js
        and "dajavata:fx-updated" in app_js
        and "data-mh-thesis-code" in ch_js
        and "isWarming" in nw_js
        and "applyQuantPreset: function (p, opts)" in idx_html
        and "!res.redirected" in sw_txt
        and "https://goodstock123.com" in headers_txt
        and "/books/*" in headers_txt
        and "기술적 분석 인터랙티브 학습 자료" in llms_full_txt
        and "기업개요 및 차트분석 심층 리포트" in llms_full_txt
        and "/guide/formula-studio" in llms_txt
        and "guide/index.html" not in rss_xml
        and 'name="robots" content="noindex, follow"' in math_idx_txt,
    )

    books_idx_txt = read_text(DIST / "books" / "index.html")
    pub_py_txt = read_text(ROOT / "article_studio" / "publisher.py")
    check(
        "v139 Phase 1 Investment Books Archive (/books/ UI, 4-Cat Filter, Book Meta Card, /api/books + /api/math Alias, /math/->/books/ Redirect, Article Studio Review Schema)",
        "투자 아카이브" in idx_html
        and "투자 서재 · 북리뷰" in idx_html
        and 'id="books-menu-list"' in idx_html
        and 'data-action="books"' in idx_html
        and "loadBookPosts" in app_js
        and "renderSingleBook" in app_js
        and "BOOK_CATEGORY_META" in app_js
        and "book-filter-pill" in app_js
        and "book-meta-card" in app_js
        and "const loadMathPosts = loadBookPosts" in app_js
        and '@app.get("/api/books")' in main_py
        and "BOOKS_DB_PATH" in main_py
        and "_sanitize_book_meta" in main_py
        and "books_db.json" in read_text(WORKFLOW)
        and (ROOT / "data" / "books_db.json").is_file()
        and (BACKEND / "data" / "books_db.json").is_file()
        and (DIST / "data" / "books_db.json").is_file()
        and "/books/*" in headers_txt
        and "투자 서재 · 북리뷰" in books_idx_txt
        and 'content="0; url=/books/"' in math_idx_txt
        and '"books": {' in pub_py_txt
        and '"@type": "Review"' in pub_py_txt
        and "dajavata-static-v255" in sw_txt,
    )

    mob_css_txt = read_text(DIST / "mobile.css")
    style_css_txt = read_text(DIST / "style.css")
    redir_txt = read_text(DIST / "_redirects")
    check(
        "v140 Track 1 Master (28 Bugs Fixed + 5-Module Lazy Load -58% + Split Quant Cache KR/US/Cal + 10s Onboarding + Security/OOM/60d Deposit)",
        "is-article-list" in app_js
        and "not(.is-article-list)" in mob_css_txt
        and "body.light-theme .read-book-btn" in style_css_txt
        and "body.light-theme .mh-rrg-list-row" in read_text(DIST / "community_hub.css")
        and "hitIndices" in cs_js
        and "getSplitMtfPrefs().tfMode" in cs_js
        and "isReplayTick: true" in cs_js
        and "eObj.id === 'v2_pocket'" in cql_js
        and "previewParamOverrides" in cfs_js
        and "sessionStorage.getItem('dajavata_admin') !== '1'" in cfs_js
        and "pendingLibRefs" in cfv_js
        and "ensureTraderRoomLoaded" in idx_html
        and "ensureQuantHubLoaded" in idx_html
        and "ensureMarketNoteLoaded" in idx_html
        and "ensureNewsWireLoaded" in idx_html
        and "ensureSuiteLoaded" in idx_html
        and "if (!window.openInDajavataScanner || window.openInDajavataScanner.__isStub)" in qh_js
        and "quant_hub_kr.json" in qh_js
        and "quant_hub_us.json" in qh_js
        and "quant_hub_calendar.json" in qh_js
        and (DIST / "data" / "quant_hub_kr.json").is_file()
        and (DIST / "data" / "quant_hub_us.json").is_file()
        and (DIST / "data" / "quant_hub_calendar.json").is_file()
        and "mh-onboard-bar" in ch_js
        and "dajavata:fx-updated" in tr_js
        and "dajavata:fx-updated" in suite_js
        and "trendDeposit?page=" in uq_py
        and "trendDeposit?page=" in read_text(BACKEND / "update_market_note.py")
        and "_slice_quant_hub_payload" in main_py
        and "non_blocking: bool = False" in main_py
        and 'periodType in ("dayCandle", "day")' in main_py
        and "열람권(Pass)이 부족합니다" in main_py
        and "json.loads(json.dumps(payload))" not in main_py
        and "/math/* /books/ 301" in redir_txt
        and "www.dajavata.com" not in read_text(DIST / "company" / "comp_20261223_326030.html")
        and "&amp;" not in read_text(DIST / "guide" / "accumulation.html").split('application/ld+json">')[1].split("</script>")[0],
    )

    mc_js = read_text(DIST / "chart_multichart.js")
    sc_js = read_text(DIST / "dajavata_scorecard.js")
    check(
        "v141 Track 2 Master (Standalone 4/6-Split Multi-Chart Watchboard + 0-LLM 5-Axis 100-Point SVG Radar Scorecard + Pointer Events Resizers)",
        (DIST / "chart_multichart.js").is_file()
        and (DIST / "chart_multichart.css").is_file()
        and (DIST / "dajavata_scorecard.js").is_file()
        and (DIST / "dajavata_scorecard.css").is_file()
        and "window.ChartMultiChart =" in mc_js
        and "layout-${state.layout}" in mc_js
        and "window.DajavataScorecard =" in sc_js
        and "buildSvgRadar" in sc_js
        and "매수·매도 권유가 아닙니다" in sc_js
        and 'id="cs-btn-multichart"' in cs_js
        and 'id="cs-btn-scorecard-pill"' in cs_js
        and "ChartMultiChart.hide" in cs_js
        and "setPointerCapture" in cs_js
        and "pointercancel" in cs_js
        and 'id="sb-scorecard-slot"' in app_js
        and "DajavataScorecard.renderInto" in app_js
        and "chart_multichart.js?v=" in idx_html
        and "dajavata_scorecard.js?v=" in idx_html
        and ("/*.js" in headers_txt or "/chart_multichart.js" in headers_txt)
        and ("/*.js" in headers_txt or "/dajavata_scorecard.js" in headers_txt)
        and "dajavata-static-v255" in sw_txt
        and "KAMA 효율비율 ER(10)" in read_text(DIST / "chart_quant_lab_v2.js")
        and "syncTileCrosshair" in mc_js
        and "setCrosshairPosition" in mc_js
        and "INDICATOR_COUNT:" in mc_js
        and "customFormulas" in mc_js
        and "calcIchimoku" in mc_js
        and "calcAutoFibLevels" in mc_js
        and "calcVrvpProfile" in mc_js
        and "data-mc-tile-tf=" in mc_js
        and 'id="cs-mc-resizer"' in mc_js
        and 'id="cs-mc-bulk-stock-inp"' in mc_js
        and 'id="cs-mc-btn-ind"' in mc_js
        and 'id="cs-mc-analysis-panel"' in mc_js
        and "computeTileSignalsAndBacktest" in mc_js
        and "MTF_PRESET_4" in mc_js
        and "cs-resizer-v" in mc_js,
    )

    suite_js = read_text(DIST / "dajavata_suite.js")
    sm_txt = read_text(DIST / "sitemap.xml")
    sm_count = sm_txt.count("<loc>")
    sm_theme_detail_cnt = len(re.findall(r"https://dajavata\.com/themes/theme-[A-Za-z0-9_-]+", sm_txt))
    theme_pages = list((DIST / "themes").glob("theme-*.html")) if (DIST / "themes").is_dir() else []
    sample_theme_html = read_text(theme_pages[0]) if theme_pages else ""
    sample_ld_clean = (
        'application/ld+json">' in sample_theme_html
        and "&amp;" not in sample_theme_html.split('application/ld+json">')[1].split("</script>")[0]
    )
    noindex_theme_cnt = sum(
        1 for tp in theme_pages if 'name="robots" content="noindex, follow"' in read_text(tp)
    )
    redirects_txt = read_text(DIST / "_redirects")
    check(
        "v142 Track 3 Master + v179.1 SEO Diet (264 Permanent HTTP-200 Themes, Top-20 Flagship Sitemap, 404 301 Redirects, 5 PNG Share Cards)",
        (BACKEND / "generate_seo_pages.py").is_file()
        and (DIST / "themes" / "index.html").is_file()
        and len(theme_pages) >= 250
        and sample_ld_clean
        and (DIST / "briefing" / "index.html").is_file()
        and 50 <= sm_count <= 90
        and 15 <= sm_theme_detail_cnt <= 25
        and noindex_theme_cnt >= 200
        and "https://dajavata.com/themes/" in sm_txt
        and "https://dajavata.com/company/" in sm_txt
        and "https://dajavata.com/themes/" in read_text(DIST / "llms.txt")
        and "https://dajavata.com/briefing/" in read_text(DIST / "llms.txt")
        and "<!-- COMPANY-ARCHIVE-START -->" in idx_html
        and "/dashboard / 301" in redirects_txt
        and "/pulse /?view=market-note 301" in redirects_txt
        and "/ufo / 301" in redirects_txt
        and "generate_seo_pages.py" in read_text(WORKFLOW)
        and "const DPR = 2;" in suite_js
        and "mode === 'scorecard'" in suite_js
        and "mode === 'etf10y'" in suite_js
        and "mode === 'rrg'" in suite_js
        and "mode === 'book'" in suite_js
        and 'data-sc-snap-btn="1"' in sc_js
        and 'id="qh-etf-cmp-snap-btn"' in read_text(DIST / "quant_hub.js")
        and 'id="mh-rrg-snap-btn"' in read_text(DIST / "community_hub.js")
        and 'id="snap-book-card-btn"' in app_js,
    )

    cfe_js = read_text(DIST / "chart_formula_engine.js")
    lib_dist = json.loads(read_text(DIST / "data" / "formula_library.json"))
    lib_root = json.loads(read_text(ROOT / "data" / "formula_library.json"))
    lib_back = json.loads(read_text(BACKEND / "data" / "formula_library.json"))
    lib_ids = {it.get("id") for it in lib_dist.get("items", [])}
    check(
        "v143 HTS 38-Formula Audit & Curated 69+ Indicator Library (5 Causal Builtins + Multi-Cloud extraFills + 21 Branded Upgrades + 3-Dir Sync)",
        len(lib_dist.get("items", [])) >= 69
        and len(lib_root.get("items", [])) == len(lib_dist.get("items", []))
        and len(lib_back.get("items", [])) == len(lib_dist.get("items", []))
        and "reg(['wad']" in cfe_js
        and "reg(['pvt']" in cfe_js
        and "reg(['sessionvwap']" in cfe_js
        and "reg(['countsince']" in cfe_js
        and "linearregressionvalue" in cfe_js
        and "base.extraFills" in cfv_js
        and "ef.extraFills" in cfs_js
        and "lib_hts_vol_shield_avsl" in lib_ids
        and "lib_hts_atr_eq_zone" in lib_ids
        and "lib_hts_dbb_sigma_cloud" in lib_ids
        and "lib_hts_session_vwap_bands" in lib_ids
        and "lib_hts_gann_qt_zones" in lib_ids
        and "lib_hts_donchian_bb_sr" in lib_ids
        and "lib_hts_sig_fvg_tsf_buy" in lib_ids
        and "lib_hts_sig_fvg_tsf_sell" in lib_ids
        and "lib_hts_triple_alpha_squeeze" in lib_ids
        and "lib_hts_sig_inst_disp_fvg_alpha" in lib_ids
        and "chart_formula_engine.js?v=" in idx_html
        and "chart_formula_vault.js?v=" in idx_html
        and "chart_formula_studio.js?v=" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v144/v145 Overlay Legend & Right-Edge Line Labels + KRX Histogram Colors + Full Visitor Style Customizer + Osc Zoom Modal & Dynamic Param Labels",
        "rightTagCandidates" in cfs_js
        and "cfs-leg-ov-row" in cfs_js
        and "cfs-st-style" in cfs_js
        and "cfs-st-col" in cfs_js
        and "cfs-st-width" in cfs_js
        and "openOscZoomModal" in cfs_js
        and "ensureRichTooltipSystem" in cfs_js
        and "negColor" in cfe_js
        and "negColor" in cfv_js
        and "userStyled" in cfv_js
        and "'dotted'" in cfv_js
        and "Math.max(300, hCur + 135)" in cql2_js
        and "cfs-rich-tooltip" in cfs_css
        and "cfs-osc-zoom-modal" in cfs_css
        and "resolveDynamicPlotName" in cfs_js
        and "resolveDynamicFormulaName" in cfs_js
        and "syncPopDynamicLabels" in cfs_js
        and "dajavata-static-v255" in sw_txt,
    )

    cql3_path = DIST / "chart_quant_lab_v3.js"
    cql3_js = read_text(cql3_path) if cql3_path.is_file() else ""
    check(
        "v146 TradingView Top 15 New Pack (Option A: 11 Causal Library Indicators -> 80 Total + Isolated Quant Lab V3 4 Engines + Korean Brand Names)",
        cql3_path.is_file()
        and len(lib_dist.get("items", [])) == 80
        and len(lib_root.get("items", [])) == 80
        and len(lib_back.get("items", [])) == 80
        and "lib_tv_wae_explosion" in lib_ids
        and "lib_tv_zlema_signals" in lib_ids
        and "lib_tv_ott_tracker" in lib_ids
        and "lib_tv_range_filter" in lib_ids
        and "lib_tv_mama_fama" in lib_ids
        and "lib_tv_connors_rsi" in lib_ids
        and "lib_tv_schaff_stc" in lib_ids
        and "lib_tv_klinger_kvo" in lib_ids
        and "lib_tv_pred_ranges" in lib_ids
        and "lib_tv_bxtrender" in lib_ids
        and "lib_tv_halftrend" in lib_ids
        and "reg(['zlema']" in cfe_js
        and "reg(['crsi']" in cfe_js
        and "reg(['stc']" in cfe_js
        and "reg(['kvo']" in cfe_js
        and "reg(['ott']" in cfe_js
        and "reg(['rangefilter']" in cfe_js
        and "reg(['mama']" in cfe_js
        and "reg(['halftrend']" in cfe_js
        and "reg(['predrange']" in cfe_js
        and "buySignalCode" in cfe_js
        and "buySignalCode" in cfv_js
        and "emitSignalGroup" in cfs_js
        and "window.ChartQuantLabV3 =" in cql3_js
        and "computeSuperTrendAI" in cql3_js
        and "computeTrendlinesWithBreaks" in cql3_js
        and "computeSSLHybrid" in cql3_js
        and "computeBreakoutProbability" in cql3_js
        and "cs-btn-ql3-pack" in cs_js
        and "ChartQuantLabV3.drawOnCanvas" in cs_js
        and "ChartQuantLabV3.getBacktestEntrySets" in cs_js
        and "ChartQuantLabV3.onCandlesLoaded(slice" in cs_js
        and "ChartQuantLabV3.getBacktestEntrySets" in cql_js
        and "chart_quant_lab_v3.js?v=" in idx_html
        and ("/*.js" in headers_txt or "/chart_quant_lab_v3.js" in headers_txt)
        and "dajavata_chart_quant_lab_v3" in tr_js
        and "formula_library.json?v=224" in cfv_js
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v147 Unified Bottom Summary Tables (V1+V2+V3+FormulaLibrary) & Consistent [전체 ON / 전체 OFF / ✕] Pack Popovers",
        "ChartQuantLabV3.getBottomAnalysisData" in cs_js
        and "ChartFormulaStudio.getBottomAnalysisData" in cs_js
        and "dajavata:ql3-changed" in cs_js
        and "dajavata:ql3-changed" in cql3_js
        and "getBottomAnalysisData," in cfs_js
        and 'data-ql3-all="on">전체 ON</button>' in cql3_js
        and 'data-ql3-all="off">전체 OFF</button>' in cql3_js
        and 'data-ql2-all="on">전체 ON</button>' in cql2_js
        and 'data-ql2-all="off">전체 OFF</button>' in cql2_js
        and "'cs-ql3-popover'" in cs_js,
    )

    # [v148] Option C Full Master One-Shot Package (36 Bugs + 10 Zero-Cost Upgrades)
    app_js = (DIST / "app.js").read_text(encoding="utf-8")
    qh_js = (DIST / "quant_hub.js").read_text(encoding="utf-8")
    suite_js = (DIST / "dajavata_suite.js").read_text(encoding="utf-8")
    ch_js = (DIST / "community_hub.js").read_text(encoding="utf-8")
    pro_js = (DIST / "dajavata_pro.js").read_text(encoding="utf-8")
    sc_js = (DIST / "dajavata_scorecard.js").read_text(encoding="utf-8")
    sc_css = (DIST / "dajavata_scorecard.css").read_text(encoding="utf-8")
    mc_js = (DIST / "chart_multichart.js").read_text(encoding="utf-8")
    mc_css = (DIST / "chart_multichart.css").read_text(encoding="utf-8")
    nw_css = (DIST / "news_wire.css").read_text(encoding="utf-8")
    main_py = (ROOT / "dajavata_backend" / "main.py").read_text(encoding="utf-8")
    gen_seo_py = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")
    check(
        "v148 Option C Full Master Package (36 Bug Fixes P0/P1/P2 + 10 Zero-Cost Upgrades U-01~U-10)",
        # P0-01..P0-03
        "return hay.includes(term);" in app_js
        and "ACTIVE_LIMITS.total" in cfv_js
        and "saveBackupShadowLs();" in cfv_js
        and "replaceAllInIdb(mem.formulas);" in cfv_js
        and "chgPct" in gen_seo_py
        # P1-01..P1-20
        and "enrichedSignals.sort((a, b) => (b._barIdx - a._barIdx))" in cs_js
        and "ql3Keys" in cs_js
        and "'v3_buy'" in cs_js
        and "searchParams.set('ql3'" in cs_js
        and "window.ChartQuantLabV3" in cql_js
        and "((state.cache || {}).etf_finder || {})" in qh_js
        and "parseThemeNum" in suite_js
        and "entryPrice * (1 + krxEntryRate)" in tr_js
        and "evaluateForCode" in sc_js
        and ".dj-sc-popover-hdr" in sc_css
        and "showVolSr" in mc_js
        and "opts.market" in qh_js
        and "dajavata_multichart_v1" in tr_js
        and "dajavata_books_prefs_v1" in tr_js
        and ".nw-mat-filter-bar" in nw_css
        and ".nw-preset-chip.active" in nw_css
        and "cs-mc-ind-pop.is-global" in mc_css
        and "_match_etag_304" in main_py
        and "_fetch_quant_calendar_month_locked" in main_py
        # U-01..U-10
        and "dajavata:osc-hover-time" in cfs_js
        and "v3StAi" in mc_js
        and "cql-bt-sens-btn" in cql_js
        and "openXrayWithHoldings" in suite_js
        and "qh-etf-cmp-xray-btn" in qh_js
        and "qh-guru-xray-btn" in qh_js
        and "tw-pretrade-guard" in tr_js
        and "book-reading-tracker" in app_js
        and "mh-portfolio-triage-strip" in ch_js
        and "rawTrim.startsWith('>')" in pro_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v149] External Cross-Audit 37-Bug Fix & 5-Upgrade Master Package (S1, S2, A1, A2, B1)
    tr_css = (DIST / "trader_room.css").read_text(encoding="utf-8")
    nw_js = (DIST / "news_wire.js").read_text(encoding="utf-8")
    wf_yml = (ROOT / ".github" / "workflows" / "update-data.yml").read_text(encoding="utf-8")
    check(
        "v149 External Audit 37-Bug Master Fix (P0 2 + P1 25 + P2 10) & 5 Zero-Cost Upgrades (S1/S2/A1/A2/B1)",
        # Track 1 (Backtester & Quant Math + S1)
        "resolveConfirmExecIdx" in cql_js
        and "simBarrierReturn" in cql_js
        and "시가갭 TP2 전량익절" in cql_js
        and "data-bt-audit=" in cql_js
        and "allFtdDays" in cql_js
        and "allCandidates" in cql_js
        and "rebuildConfirmIdxMap" in cql_js
        and "const baseLen = 60;" in cql3_js
        and "actualSample" in cql3_js
        and "const crsiStart = Math.min(rankLen, 10);" in cfe_js
        and "calcCausalProgressiveRma" in cfe_js
        # Track 2 (Scorecard, Alerts, Calc, X-Ray + S2 + A1)
        and "compute(st, {})" in sc_js
        and "_activeScorecardCloseFn" in sc_js
        and "getUnifiedAlertsForCode" in pro_js
        and "dajavata_watchlist_v1" in ch_js
        and "netRrRatio," in tr_js
        and "if (isEtf) return p < 2000 ? 1 : 5;" in tr_js
        and "krxEntryRate" in tr_js
        and ".tw-pretrade-guard" in tr_css
        and "state.cache || {}).peer || {}).kr" in qh_js
        and "state.selectedGuruCikUS" in qh_js
        and "normalizeWeightsTo100" in suite_js
        and "dj-xr-compare-banner" in suite_js
        and "#dj-xr-run" in suite_js
        # Track 3 (Routing, Crosshair, O(N), NewsWire + A2)
        and "'ql2', 'ql3'" in app_js
        and "initialQuery = null" in nw_js
        and "posBuckets" in cs_js
        and "_csOscHoverSyncBound" in cs_js
        and "source: 'v2'" in cql2_js
        and ("prefetchUrls" in idx_html or "idleQueue" in idx_html)
        # Track 4 (Backend ETag, SEO Atomic, CI, IndexNow + B1)
        and "_themes_payload_etag_seed" in main_py
        and "replace_themes" in gen_seo_py
        and "written_files" in gen_seo_py
        and "SEO_OK=1" in wf_yml
        and "LATEST_BRIEF" in wf_yml,
    )

    # [v150] Post-v149 41-Bug Master Fix (P0 4 + P1 24 + P2 13) & 10 Zero-Cost Upgrades (U-01~U-10)
    daily_wf_yml = (ROOT / ".github" / "workflows" / "daily-market-report.yml").read_text(encoding="utf-8")
    tvl_js = (DIST / "chart_tv_legends.js").read_text(encoding="utf-8")
    mc_js = (DIST / "chart_multichart.js").read_text(encoding="utf-8")
    ch_css = (DIST / "community_hub.css").read_text(encoding="utf-8")
    mn_js = (DIST / "market_note.js").read_text(encoding="utf-8")
    # AST guard: verify EVERY _check_rate_limit call in main.py uses valid kwargs (prevents max_requests typo forever)
    rl_kwargs_ok = True
    try:
        main_ast = ast.parse(main_py)
        for node in ast.walk(main_ast):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "_check_rate_limit":
                for kw in node.keywords:
                    if kw.arg not in ("bucket", "client_ip", "max_req", "window_sec"):
                        rl_kwargs_ok = False
    except Exception:
        rl_kwargs_ok = False
    check(
        "v150 Post-v149 41-Bug Master Fix (P0 4 + P1 24 + P2 13) & 10 Zero-Cost Upgrades (U-01~U-10)",
        # P0 4 checks
        rl_kwargs_ok
        and "max_requests=" not in main_py
        and "aiohttp" in daily_wf_yml
        and "state.chartInstance && state.candlestickSeries" in cs_js
        and "_syncingOscXhair" in cs_js
        and "recordReplayTrade(p.side, p.entry, lastC.close, '종료 자동 청산'" in cs_js
        # Track 1 & 2 & 3 checks
        and "const keepVisual = !cur.userStyled;" in cfv_js
        and "styleOverrides" in cfv_js
        and "getOscCanvasTargetHeight" in cql2_js
        and "SSL 숏눌림" in cql3_js
        and "upperBroken[j] = 0;" in cql3_js
        and "const startI = 28;" in tvl_js
        and "cumVolBars[i]" in tvl_js
        and "cql-bt-apply-combo-btn" in cql_js
        and "cql-cons-batch-plot" in cql_js
        and "cs-mc-btn-sig-sort" in mc_js
        and "cs-mc-btn-board-png" in mc_js
        and "let bookMatched = false;" in app_js
        and "window.dajavataResolveStockMeta" in app_js
        and "books-reading-summary-bar" in app_js
        and "short: '추세'" in sc_js
        and "aria-labelledby" in sc_js
        and "if (oldAsset !== currentAsset) {" in tr_js and "selectedStockCode = '';" in tr_js
        and "dj-xr-ab-delta" in suite_js
        and "dj-routine-book-principle" in suite_js
        and ".mh-cmd-strip" in ch_css
        and "mh-cmd-toggle-queue" in ch_js
        and "state.eventsSub === 'ipo'" in mn_js
        and "loadSingleUrl" in idx_html
        and "'focusin'" in idx_html
        # Track 4 Backend/CI/SEO checks
        and "update_llms_full_and_rss" in gen_seo_py
        and "class=\"pill-link\" href=\"/briefing/\"" in gen_seo_py
        and "periodFallback" in main_py
        and "dajavata-static-v255" in sw_txt,
    )

    # [v153] Option C Full Master Package (46 Audited Bugs Fixed + 12 Zero-Regression Upgrades U-01..U-12 + 264 Permanent Theme SEO)
    cfs_js = (DIST / "chart_formula_studio.js").read_text(encoding="utf-8")
    pro_js = (DIST / "dajavata_pro.js").read_text(encoding="utf-8")
    qh_js = (DIST / "quant_hub.js").read_text(encoding="utf-8")
    style_css = (DIST / "style.css").read_text(encoding="utf-8")
    mob_css = (DIST / "mobile.css").read_text(encoding="utf-8")
    hdr_txt = (DIST / "_headers").read_text(encoding="utf-8")
    nw_py_b = (ROOT / "dajavata_backend" / "update_news_wire.py").read_text(encoding="utf-8")
    nw_py_r = (ROOT / "update_news_wire.py").read_text(encoding="utf-8")
    mn_py_b = (ROOT / "dajavata_backend" / "update_market_note.py").read_text(encoding="utf-8")
    mn_py_r = (ROOT / "update_market_note.py").read_text(encoding="utf-8")
    req_txt = (ROOT / "dajavata_backend" / "requirements.txt").read_text(encoding="utf-8")
    theme_html_cnt = len(list((DIST / "themes").glob("theme-*.html")))
    check(
        "v153 Option C Master (46 Bugs Fixed + 12 Upgrades U-01~U-12 + 264 Permanent Theme SEO + Mirror Parity)",
        # P0 checks
        theme_html_cnt >= 250
        and nw_py_b == nw_py_r
        and mn_py_b == mn_py_r
        and "isBuiltinActive(b)" in cfs_js
        and "toggleBuiltin(b)" in cfs_js
        and "!!b.isOn()" not in cfs_js
        and "recomputeAll();" not in cql_js
        and "dajavata:user-presets-changed" in cql_js
        and "getCombinedLockupEntries" in pro_js
        and "upcomingEstimated" in ch_js
        and "upcomingEstimated" in qh_js
        and "x-goog-api-key" in main_py
        and "_TRADER_CLOUD_LOCK" in main_py
        and "_chart_negative_cache" in main_py
        and "data:image/(?:png|jpe?g|gif|webp);base64," in main_py
        # P1/P2 & U-01..U-12 checks
        and "state.results && state.results.get(formula.id)" in cfs_js
        and "cfs-vp-clear-all-active" in cfs_js
        and "dajavata_user_drawings_v1" in mc_js
        and "f.kind === 'shading'" in mc_js
        and "source: 'mtf', layout: 4" in cs_js
        and "cs-btn-multichart-mtf" not in cs_js
        and "formulaVaultContainer" in cs_js
        and "[data-nw-bookmark]" in nw_js
        and "nw-kbd-hint" in nw_js
        and "liveQ.chg ?? liveQ.day1" in app_js
        and "getAllStocksPromise" in app_js
        and "window.DajavataMarketNoteBus" in idx_html
        and "window._dajavataBumpNavSeq" in idx_html
        and "isKey: e.key !== undefined ? Boolean(e.key) : true" in qh_js
        and "mn-lockup-est-tbody" in mn_js
        and "body.light-theme .al-user-chip" in ch_css
        and "body.light-theme .dajavata-global-footer" in style_css
        and "pickStyleOverrides" in tr_js
        and "btn-clear-rollback-slots" in tr_js
        and "etfNameRe" in tr_js
        and "krxEntryRt" in tr_js
        and "www.dajavata.com" not in suite_js
        and "dj-snap-modal-overlay" in sc_js
        and "font-size: 16px !important;" in mob_css
        and "mimeOk" in sw_txt
        and "form-action 'self'" in hdr_txt
        and "lxml" in req_txt
        and "dajavata-static-v255" in sw_txt,
    )

    v154_css = (DIST / "design_tokens_v154.css").read_text(encoding="utf-8")
    fl_js = (DIST / "vendor" / "dajavata-floating.min.js").read_text(encoding="utf-8")
    check(
        "v154 Master (Phase 1 QA/Security Gate + Track A Quant/HRP/GARCH/Tearsheet + Track B FloatingUI/Tokens/Contrast)",
        "computePortfolioOptimizers" in suite_js
        and "dj-xray-tearsheet-ext" in suite_js
        and "dj-xray-opt-panel" in suite_js
        and "data-xr-apply-opt" in suite_js
        and "tw-garch-vol-card" in tr_js
        and 'aria-label="집중 종목 추가"' in tr_js
        and "DajavataFloating" in fl_js
        and "DajavataFloating.positionPopover" in cfs_js
        and "tabular-nums" in v154_css
        and "design_tokens_v154.css?v=11" in idx_html
        and "vendor/dajavata-floating.min.js?v=1" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v156 Package 1 (R-01 Backend CVE 0 + R-02 5-Resolution Layout Gate + B-04 WCAG Contrast & Depth)",
        "fastapi==0.168.5" in req_txt
        and "starlette==1.11.2" in req_txt
        and "anyio==4.16.0" in req_txt
        and (ROOT / "tests" / "layout_regression_gate.py").exists()
        and "nw-ticker-chart-btn" in v154_css
        and "cs-theme-badge" in v154_css
        and "dajavata-static-v255" in sw_txt,
    )

    vis_js = (DIST / "dajavata_visual_v157.js").read_text(encoding="utf-8")
    luc_js = (DIST / "vendor" / "lucide-icons.js").read_text(encoding="utf-8")
    check(
        "v157 Package 2 (B-01 Lucide SVGs + B-02 Lazy ECharts RRG/Treemap + B-03 uPlot Sparklines + B-06 Floating UI)",
        "window.DajavataIcons" in luc_js
        and (DIST / "vendor" / "echarts.min.js").exists()
        and (DIST / "vendor" / "uPlot.iife.min.js").exists()
        and "ensureECharts" in vis_js
        and "hydrateIndexSparklines" in vis_js
        and "renderRrgECharts" in vis_js
        and "renderTreemapECharts" in vis_js
        and "mh-rrg-echarts-toggle" in ch_js
        and "mh-tm-echarts-toggle" in ch_js
        and "data-uplot-series" in ch_js
        and "DajavataFloating.positionPopover" in cs_js
        and "DajavataFloating.positionPopover" in sc_js
        and "dajavata_visual_v157.js?v=11" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v158 Package 3 (A-01 US Options/Consensus + A-02 KR Peer Valuation + A-03 X-Ray DiscreteAllocation & Black-Litterman + A-04 4-Masters Checklist)",
        "_us_options_quote" in main_py
        and '"analystConsensus"' in main_py
        and '"optionsSnapshot"' in main_py
        and '"sectorValuation"' in main_py
        and "sb-us-consensus-strip" in app_js
        and "sb-kr-sector-val-strip" in app_js
        and "computeDiscreteAllocation" in suite_js
        and "computeBlackLittermanWeights" in suite_js
        and "dj-xr-bl-box" in suite_js
        and "dj-xr-discrete-box" in suite_js
        and "dj-xr-apply-bl" in suite_js
        and "buildMastersChecklistHtml" in sc_js
        and "dj-sc-masters-grid" in sc_js
        and "sb-quant-intel-strip" in v154_css
        and "dj-sc-masters-card" in v154_css
        and "dajavata_suite.js?v=60" in idx_html
        and "dajavata_scorecard.js?v=15" in idx_html
        and "app.js?v=153" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v159 Market Note Events Tab Fix (zero getUserLockupWatchSet) + Split MTF RSI Bottom Time Axis + Latent no-undef Fixes",
        "getUserLockupWatchSet" not in mn_js
        and "loadPersistedAlertStates" not in pro_js
        and "savePersistedAlertStates" not in pro_js
        and "Math.max(2, barSpan), cssH)" in mc_js
        and ("visible: true,\n                        borderColor: tOpts.timeScale.borderColor," in cs_js or "visible: !isBlindRsi,\n                        borderColor: tOpts.timeScale.borderColor," in cs_js)
        and "market_note.js?v=57" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "chart_multichart.js?v=43" in idx_html
        and "dajavata_pro.js?v=80" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v160 Stage 1 Master (All 7 P0s + 2027 Rollover/Holiday Guard + Home uPlot/Light Legend/ECharts/News/Pro/Scorecard/Backend P1s)",
        "nativeLastPrice" in suite_js
        and "while (rem < 0 && guard < 200)" in suite_js
        and "omittedHeavyKeys" in tr_js
        and "d.priceInfos || d.candles" in tr_js
        and "c.closePrice ?? c.close" in tr_js
        and "cfV.getActiveFormulas === 'function'" in cql_js
        and "cfV.getActiveIds" not in cql_js
        and "def _get_yahoo_crumb_auth(" in main_py
        and "def _cache_set(" in main_py
        and '.replace("배", "")' in main_py
        and "_ipHashes" in main_py
        and "krx_bizdate" in read_text(BACKEND / "update_market_indices.py")
        and "krx_bizdate" in gen_seo_py
        and "_fix_ipo_rollover_date" in read_text(BACKEND / "update_market_note.py")
        and read_text(BACKEND / "update_market_note.py") == read_text(ROOT / "update_market_note.py")
        and not (DIST / "briefing" / "2026-12-25.html").exists()
        and "getElementById('main-home-dashboard')" in vis_js
        and "ResizeObserver" in vis_js
        and "nodeClick: false" in vis_js
        and "window.DajavataApp.openTheme" in vis_js
        and "background-color: #dc2626 !important;" not in v154_css
        and "function isMainHomeVisible(" in ch_js
        and "height:${hmHeight}px;" in ch_js
        and ("const prevBrief = briefingData || {};" in app_js or "allorigins.win" not in app_js)
        and "if (state.liveRefreshing) return;" in nw_js
        and "if (state.focusedIdx < 0 || state.focusedIdx >= cards.length) return;" in nw_js
        and "'formula-vault-container'" in pro_js
        and "getElementById('formula-vault-container')" in tr_js
        and "candles.length >= 15 ? 18 : 10" in sc_js
        and 'id="dj-sc-pop-masters-grid"' in sc_js
        and "calc(100vw - 24px)" in sc_css
        and "dajavata-static-v255" in sw_txt,
    )

    cfs_js = read_text(DIST / "chart_formula_studio.js")
    cfs_css = read_text(DIST / "chart_formula_studio.css")
    cfe_js = read_text(DIST / "chart_formula_engine.js")
    cql2_js = read_text(DIST / "chart_quant_lab_v2.js")
    tvl_js = read_text(DIST / "chart_tv_legends.js")
    mc_css = read_text(DIST / "chart_multichart.css")
    cs_css = read_text(DIST / "chart_scanner.css")
    headers_txt = read_text(DIST / "_headers")
    req_txt = read_text(BACKEND / "requirements.txt")
    check(
        "v161 Stage 2 Master (Compare Header Fix + 2-6 Split Compare Buttons + Chart/Quant/Formula/SPA/Backend P1/P2 + U-15)",
        "cs-split-mtf-cmp-btn" in cs_js
        and "applySplitMtfCompareOverlay" in cs_js
        and "max-width: 152px;" in cs_css
        and "data-mc-cmp=" in mc_js
        and "openComparePopover" in mc_js
        and "applyTileCompareOverlay" in mc_js
        and ".cs-mc-cmp-pop" in mc_css
        and "cleanupActivePopovers" in mc_js
        and "_sigCacheKey" in mc_js
        and "extConsAll = [...v2ConsLevels, ...v3ConsLevels, ...cfsConsLevels]" in cql_js
        and "if (n < 21) return null;" in cql2_js
        and "ctx.clip();" in cfs_js
        and "isReplayTick" in cfs_js
        and "flex-shrink: 0;" in cfs_css
        and "isIntraSeries" in tvl_js
        and "shouldDeferAsyncRender" in qh_js
        and '<h2 class="qh-page-title">' in qh_js
        and '<h2 class="nw-title">' in nw_js
        and "book-read-btn" in app_js
        and "max-width: 1680px;" in v154_css
        and ("/*.js" in headers_txt or "/dajavata_visual_v157.js" in headers_txt)
        and "/vendor/*" in headers_txt
        and "matplotlib" not in req_txt
        and "notion-client" not in req_txt
        and "def setup_korean_font" not in main_py
        and "ThreadPoolExecutor(max_workers=7)" in read_text(BACKEND / "update_quant_hub.py")
        and read_text(BACKEND / "update_quant_hub.py") == read_text(ROOT / "update_quant_hub.py")
        and read_text(BACKEND / "update_news_wire.py") == read_text(ROOT / "update_news_wire.py")
        and read_text(BACKEND / "update_market_note.py") == read_text(ROOT / "update_market_note.py")
        and "html_escape" in read_text(BACKEND / "daily_market_report.py")
        and ("PLUS 우주항공&UAM" in read_text(BACKEND / "report_data" / "theme_etf.py") or "SOL 우주항공밸류체인" in read_text(BACKEND / "report_data" / "theme_etf.py"))
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v162 Stage 3 Master (All 14 Zero-Regression Upgrades U-01 through U-14)",
        "cs-wl-open-mc-btn" in cs_js
        and "cs-rprep-save-journal" in cs_js
        and "cs-mc-btn-sync" in mc_js
        and "customTickers" in mc_js
        and "cql-bt-wfa-mc-panel" in cql_js
        and "cfs-pp-grid-btn" in cfs_js
        and "cfs-pp-heatmap" in cfs_js
        and "dj-xr-frontier-box" in suite_js
        and "dj-xr-copy-rebal" in suite_js
        and "dj-xr-stress-box" in suite_js
        and "data-garch-stop=" in tr_js
        and "data-garch-scale-r=" in tr_js
        and "evaluateMastersSummary" in sc_js
        and "pro-wl-sort-score" in pro_js
        and "renderTreemapECharts" in vis_js
        and "syncEchartsTreemapIfOpen" in ch_js
        and "mn-copy-premarket-brief" in mn_js
        and "nw-btn-mark-all-read" in nw_js
        and "data-nw-plan-id=" in nw_js
        and "qh-guru-overlap-strip" in qh_js
        and "qh-cal-my-week-strip" in qh_js
        and "books-principles-drawer-btn" in app_js
        and "dajavata-static-v255" in sw_txt,
    )

    qh_css = read_text(DIST / "quant_hub.css")
    check(
        "v163 Option A Stage 1 Master (All 33 Confirmed Audit-1 Bugs Fixed + Mirror Parity + Behavioral E2E)",
        # RPL-01 & CMP-01 & SCN-01 & JRN-01/02 & PX-01 & SEO-01
        "splitMtfCompareRawRows" in cs_js
        and "renderSplitMtfCompareFromRows" in cs_js
        and "const mySeq = (state._splitCmpSeq = (state._splitCmpSeq || 0) + 1);" in cs_js
        and "state._wlSignalCounts" in cs_js
        and "isReplay: true" in cs_js
        and "db.journals" not in cs_js
        and "cs-main-h2" in cs_js
        and ".cs-title-wrap .cs-main-h2" in cs_css
        # VLT-01 & VLT-02 & RSK-01 & SEO-01 & A11Y-02
        and "const okF = await this.writeFormulaVaultIdbFallback(parsedF);" in tr_js
        and "#calc-entry-price" in tr_js
        and "#calc-stop-loss" in tr_js
        and "#calc-risk-val" in tr_js
        and "tw-calc-h2" in tr_js
        and ".tw-header-left .tw-calc-h2" in tr_css
        and "body.light-theme .tw-market-tab-btn.active .sub" in tr_css
        and "body.light-theme .tw-rp-fx b { color: #0369a1; }" in tr_css
        # QNT-01 & QNT-02 & QNT-03
        and "i + 5 < splitIdx" in cfs_js
        and "고정 전략 IS/OOS 비교" in cql_js
        and "Math.max(-99," in cql_js
        # MTF-01/02/03 & CMP-01 (MultiChart)
        and "MC_TO_SCANNER_TF" in mc_js
        and "inst._cmpReqToken = 0;" in mc_js
        and "sib.cSeries || sib.candleSeries" in mc_js
        and "sibMax < t0 || sibMin > t1" in mc_js
        # XRY-01/02 & PLS-01 & NWS-01/02 & BOK-01 & HOM-01/02 & CAL-01 & GUR-01 & YR-01/02/03 & A11Y-01 & OPS-01
        and "dajavata_pro_watchlist_v1" not in suite_js
        and "dajavata_pro_watchlist_v1" not in qh_js
        and "dajavata_pro_watchlist_v1" not in vis_js
        and "res.beta != null && Number.isFinite(Number(res.beta))" in suite_js
        and "d.overnight_board" in mn_js
        and "state.readIds = merged.slice(0, MAX_READ_IDS);" in nw_js
        and "status: '초안'" in nw_js
        and "db.focusList" in app_js
        and "KRX_HOLIDAYS_2026_2027" in ch_js
        and "highlightMyTickers" in ch_js
        and "hasMineFilter" in vis_js
        and "dynamicGuruHoldingsUS" in qh_js
        and "background: #0369a1 !important;" in qh_css
        and "krx_holidays" in read_text(BACKEND / "update_market_indices.py")
        and read_text(BACKEND / "fdr_fallback.py") == read_text(ROOT / "fdr_fallback.py")
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v164 Option A Stage 2 Master (5 Zero-Regression Trust Upgrades E-01 through E-05)",
        # E-01: Replay & 2D Explorer verification audit panels
        "cs-rprep-audit-panel" in cs_js
        and "cfs-pp-audit-panel" in cfs_js
        # E-02: Vault v3 storage-medium badges + post-restore verification receipt + retry failed
        and "tw-vdiff-med" in tr_js
        and "tw-vdiff-receipt" in tr_js
        and "btn-vdiff-retry-failed" in tr_js
        and "DajavataVaultReceiptLast" in tr_js
        # E-03: X-Ray collapsible rebalancing basis table & honest copy
        and "dj-xr-rebal-basis" in suite_js
        and "dj-xr-copy-basis" in suite_js
        # E-04: PULSE market basis date & collection time provenance bar
        and "resolvePulseProvenance" in mn_js
        and "mn-data-provenance-bar" in mn_js
        # E-05: Opt-in local-only performance diagnostics mini badge & popover
        and "footer-perf-btn" in idx_html
        and "dj-local-perf-popover" in app_js
        and "DajavataPerfDiag" in app_js
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v165 Post-v164 Deep Audit Option A Stage 1 (All 33 Confirmed Bugs Fixed: P0 2 + P1 17 + P2 10 + P3 4)",
        # P0-1 & P0-2
        "async collectAllStores()" in tr_js
        and 'pub_s.pop("_ipHashes", None)' in main_py
        # P1-01..P1-08
        and ".footer-link-btn[data-legal]" in app_js
        and ".menu-group li[data-action]" in app_js
        and "state.replayIndex" not in cs_js
        and "auditSnap = null" in cs_js
        and "params.riskMode === 'percent'" in tr_js
        and "params.riskType" not in tr_js
        and "Math.max(0, v2) * 252" not in suite_js
        and "drawRoundRect(ctx, 44, 508, 1112, 44, 12);" in suite_js
        and "expandTileToMainScanner" in mc_js
        and "ChartQuantLabV3.applyCustomKeys" in mc_js
        and "compareMatchedRaw" in cs_js
        and "_endDay" in cs_js
        and "grid-template-columns: minmax(0, 1fr) 340px;" in tr_css
        # P1-09..P1-17
        and "function syncProvenanceUi()" in mn_js
        and "US_HOLIDAYS_2026_2027" in ch_js
        and "'2027-12-27'" in ch_js
        and "US_MARKET_HOLIDAYS_2026_2027" in qh_js
        and "--pos: #be123c;" in style_css
        and "_RAW_JSON_ETAG_META" in main_py
        and "_COMMUNITY_READ_SNAP" in main_py
        and "_KRX_HOLIDAYS_2026_2027" in main_py
        and "trendDeposit?page=" in read_text(BACKEND / "update_quant_hub.py")
        and "trendDeposit?page=" in read_text(BACKEND / "update_market_note.py")
        and "timedelta(days=5)" in read_text(BACKEND / "update_news_wire.py")
        # P2/P3 & Mirror Parity & SEO Choice 1
        and "<h1" not in tr_js
        and "smaFallback" in cfe_js
        and "46종 큐레이션 보조지표" not in read_text(DIST / "rss.xml")
        and "https://dajavata.com/books/" not in read_text(DIST / "llms.txt")
        and read_text(BACKEND / "update_quant_hub.py") == read_text(ROOT / "update_quant_hub.py")
        and read_text(BACKEND / "update_market_note.py") == read_text(ROOT / "update_market_note.py")
        and read_text(BACKEND / "update_news_wire.py") == read_text(ROOT / "update_news_wire.py")
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v166 Post-v164 Deep Audit Option A Stage 2 (All 12 Zero-Regression Upgrades U-01..U-12)",
        # U-01: Reactive theme-changed event & Light-theme X-Ray overrides
        "dajavata:theme-changed" in app_js
        and "dajavata:theme-changed" in suite_js
        and "body.light-theme #dj-xr-frontier-box" in v154_css
        # U-02: 1-click audit log copy buttons in Replay & Backtest
        and "cs-rprep-copy-audit" in cs_js
        and "cql-bt-copy-audit" in cql_js
        # U-03: Formula heatmap current-param ring, stability ratio & buy/sell toggle
        and "data-hm-dir" in cfs_js
        and "is-current" in cfs_js
        and ".cfs-hm-cell.is-current" in v154_css
        # U-04: MultiChart expand compare carryover & 1..6 hotkey
        and "_csMcDigitKeyHandler" in mc_js
        and "applyCompare" in mc_js
        # U-05: Backtest equity curve hover tooltip & Bull/Bear regime split strip
        and "cql-bt-eq-tip" in cql_js
        and "cql-bt-regime-strip" in cql_js
        # U-06: GARCH all-5-asset resolution & 1-click 1.5sigma+1R combo
        and 'data-garch-combo="1.5"' in tr_js
        # U-07: Clickable Efficient Frontier markers -> DiscreteAllocation switch
        and "data-xr-frontier-mode" in suite_js
        # U-08: Vault preflight quota check & last receipt badge
        and "tw-vdiff-preflight" in tr_js
        and "dajavata_vault_last_receipt_v1" in tr_js
        # U-09: Holiday-aware market countdown & PULSE -> Trader sessionNotes
        and "mh-session-countdown-pill" in ch_js
        and "mn-save-brief-to-trader" in mn_js
        # U-10: News Wire saved ticker filter/note & Quant Hub 5-category 7-day .ics
        and "nw-saved-ticker-bar" in nw_js
        and "nw-saved-to-trader-note" in nw_js
        and "qh-cal-my-week-ics" in qh_js
        # U-11: Books drawer per-rule delete & Today Dashboard daily principle card
        and "data-book-rule-del" in app_js
        and "tw-today-book-principle" in tr_js
        # U-12: Dataset JSON-LD enrichment & standalone data quality CI gate
        and '"isAccessibleForFree": True' in read_text(BACKEND / "generate_seo_pages.py")
        and (ROOT / "tests" / "verify_data_quality.py").exists()
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v167 Final Freeze Option A (All 26 Verified Bugs Fixed: P0 1 + P1 11 + P2 11 + P3 3 + Regenerated SEO Dataset JSON-LD)",
        # P0-01: Quant Hub KR 2-arg buildKrCalendarForMonth + US event normalization
        "buildKrCalendarForMonth(yNum, mNum)" in qh_js
        and "const normCode = String(ev.code || ev.symbol" in qh_js
        # P1-01..P1-08: v166 edge fixes & Routine Desk memo fix
        and '<td><button type="button" class="cfs-hm-cell' in cfs_js
        and ".cfs-hm-dir-btn.is-active" in v154_css
        and "outline: 2px solid #f59e0b;" in v154_css
        and "(pt.label || pt.time" in cql_js
        and "Number.isFinite(t.idx)" in cql_js
        and "applyCompare(sym, displayLabel = '')" in cs_js
        and "Promise.resolve(selPromise).then" in mc_js
        and "xrayWrap.dataset.rendered = '';" in suite_js
        and "MYM: 'YM=F'" in tr_js
        and "getBookPrincipleText" in suite_js
        and "_keepBookPrinciplesDrawerOpen" in app_js
        and "if (nextTab !== 'saved') state.savedTickerFilter = 'all';" in nw_js
        # P1-09..P1-11: Regenerated Dataset JSON-LD + backend weekend fallback + Telegram FX sign
        and '"isAccessibleForFree":true' in read_text(DIST / "briefing" / "2026-12-24.html")
        and '"license":"https://dajavata.com/terms"' in read_text(DIST / "briefing" / "2026-12-24.html")
        and "interval=1d&range=5d" in (main_py + read_text(BACKEND / "market_indices_core.py"))
        and 'if ft_code in ("4", "5"):' in read_text(BACKEND / "report_data" / "index_summary.py")
        # P2/P3: case-sensitive 1M, single-pass combo, reset cleanup, CSAT 16:30, ETag lock, rate limit, 28s timeout
        and "if (!s || s === '1M') return false;" in mc_js
        and "종료 종가 청산" in cs_js
        and "applyGarchStopValue" in tr_js
        and "localStorage.removeItem('dajavata_vault_last_receipt_v1')" in tr_js
        and "KRX_CSAT_CLOSE_1630" in ch_js
        and "_djScorecardThemeBound" in sc_js
        and "def _get_raw_etag_cache(" in main_py
        and '"long_short_read"' in main_py
        and "fetchWith28s" in pro_js
        and 'rgba(30,41,59,0.55)' in qh_css
        and "dajavata-static-v255" in sw_txt,
    )

    cwp_js = read_text(DIST / "chart_workspace_pro.js")
    cwp_css = read_text(DIST / "chart_workspace_pro.css")
    wgx_js = read_text(DIST / "workspace_global_ux.js")
    check(
        "v168 Stage 1 Master (CS-01..06, CS-13, CS-LIVE: Multi-Tab, 4-Color Flags, Data Window/Object Tree, MultiChart 1+2/2+3 & 5-Way Sync, Ratio A/B & Heikin-Ashi, Macro Countdown, OLED/ColorFlip/Bookmarks, Presenter Laser, Intraday Live Tick)",
        "cwp-tab-strip" in cwp_js
        and "cwp-flag-bar" in cwp_js
        and "cwp-side-drawer" in cwp_js
        and "computeHeikinAshi" in cwp_js
        and "applyRatioModeFromCompare" in cwp_js
        and "startLaserMode" in cwp_js
        and "pollSingleActiveTick" in cwp_js
        and "dajavata:chart-rendered" in cs_js
        and "dajavata:compare-updated" in cs_js
        and "if (shape && shape.hidden) return;" in cs_js
        and "data-mc-sync" in mc_js
        and 'data-mc-layout="3"' in mc_js
        and 'data-mc-layout="5"' in mc_js
        and "dajavata_cs_tabs_v1" in tr_js
        and "dajavata_color_flags_v1" in tr_js
        and "dajavata_quick_bookmarks_v1" in tr_js
        and "dajavata_workspace_prefs_v1" in tr_js
        and "dj-macro-cd-pill" in wgx_js
        and "oled-black-theme" in wgx_js
        and "oled-black-theme" in cwp_css
        and "fresh: int = 0" in main_py
        and "chart_workspace_pro.css?v=208" in idx_html
        and "workspace_global_ux.js?v=199" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    qhp_js = read_text(DIST / "quant_hub_pro_v169.js")
    uqh_py = read_text(ROOT / "update_quant_hub.py")
    check(
        "v169 Stage 2 Master (CS-07 US Treasury 1M~30Y Yield Curve + CS-08 FOMC/CPI Market Reactions + CS-09 3-ETF Lump/DCA/FX Comparator + CS-10 Scanner Quick-Filter Chips)",
        "fetch_us_treasury_yield_curve" in uqh_py
        and "build_macro_event_reactions" in uqh_py
        and '"treasuryYieldCurve"' in main_py
        and "qhp-yield-curve-card" in qhp_js
        and "qhp-macro-reactions-card" in qhp_js
        and "qhp-etf-compare-card" in qhp_js
        and "dajavata:quant-rendered" in qh_js
        and "cwp-quick-filter-bar" in cwp_js
        and "quant_hub_pro_v169.js?v=199" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    cd_js = read_text(DIST / "crypto_desk_v170.js")
    hdr_txt = read_text(DIST / "_headers")
    check(
        "v170 Stage 3 Master (CS-11 Crypto Arbitrage Desk: Upbit USDT Kimp + 3-Exchange Funding Arb + KRW Radar + Upbit WS + Batch Scan Reset Button)",
        "cs-wl-scan-reset-btn" in cs_js
        and 'def _fetch_crypto_desk_live_sync' in main_py
        and '/api/crypto/desk' in main_py
        and "quant-crypto-desk" in qh_js
        and "qhp-crypto-desk-card" in cd_js
        and "wss://api.upbit.com" in cd_js
        and "wss://api.upbit.com" in hdr_txt
        and "crypto_desk_v170.js?v=200" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v171 Real-Time Scanner Crypto Tab + Upbit Sub-Second WS Candles + Deduplicated Hollow Candle Option",
        "def _fetch_upbit_candles_sync" in main_py
        and 'data-market="crypto"' in cs_js
        and "loadScannerCryptoUniverse" in cs_js
        and "dajavata:scanner-hidden" in cs_js
        and "syncUpbitCandleWs" in cwp_js
        and "applyLivePriceToActiveChart" in cwp_js
        and '<option value="hollow">' not in cwp_js
        and "code.startsWith('KRW-')" in app_js
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v172 Crypto Live Price/24h% Sync (List+Header+Candle+Sub-1000 Decimals) + Split/Multi-Chart Candle Type Switcher",
        "patchCryptoListCardDom" in cwp_js
        and "syncUpbitListWs" in cwp_js
        and "applyChartTypeToSplitMtf" in cwp_js
        and "dajavata:chart-type-changed" in cwp_js
        and "dajavata:chart-type-changed" in mc_js
        and "cs-mc-chart-type-sel" in mc_js
        and "dajavata:split-mtf-rendered" in cs_js
        and "업비트 24시간 대비" in cs_js
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    cwp_css = read_text(DIST / "chart_workspace_pro.css")
    wgu_js = read_text(DIST / "workspace_global_ux.js")
    check(
        "v174 Option A Stage 1 Master — 38 Bugs Fixed (Bitget 8h, Upbit Wall-Clock, WS Race, Bar Replay Causal, Ratio Scale, KRW Spot Crypto Calc/Watchlist, Non-Destructive Crypto Search, XIRR/Pure MDD, Global Color Flip Choice 1, OLED Tokens)",
        "_get_bitget_fund_intervals" in main_py
        and "_CRYPTO_DESK_REFRESH_LOCK" in main_py
        and "_UPBIT_KRW_RE" in main_py
        and "target_bucket_min" in main_py
        and "st.replayMode || st.isBarReplayActive" in cwp_js
        and "st.loadedStockCode" in cwp_js
        and "dajavata:replay-step" in cs_js
        and "crypto_krw" in tr_js
        and "UPBIT KRW" in tr_js
        and "qhp-kimp-tbody" in cd_js
        and "computeXirrPct" in qhp_js
        and "data-qhp-preserve" in qhp_js
        and "global-colors-theme" in wgu_js
        and "body.global-colors-theme" in cwp_css
        and "--bg-dark: #000000" in cwp_css
        and ("/*.js" in hdr_txt or "/crypto_desk_v170.js" in hdr_txt)
        and "update_crypto_desk.py" in read_text(ROOT / ".github" / "workflows" / "update-data.yml")
        and "dajavata-static-v255" in sw_txt,
    )

    check(
        "v175 Option A Stage 2 Master — All 10 Zero-Regression Upgrades (U-01..U-10: KRW Coin Picker, Kimchi Alerts, Unified Crypto Search, Watchlist WS, MultiChart Coin TOP6 WS, Crypto Micro-Strip, Home 4-Asset Strip, OLED Canvas, ETF Hover Crosshair, Crypto Desk ETag/304 + /guide/crypto-desk)",
        "calc-crypto-krw-pick" in tr_js
        and "dajavata_kimp_alerts_v1" in tr_js
        and "qhp-kimp-alert-bar" in cd_js
        and "evaluateKimpAlerts" in cd_js
        and "_dajavataSidebarCryptoPool" in app_js
        and "syncWlCryptoWs" in pro_js
        and "PRESET_CRYPTO_TOP6" in mc_js
        and "syncMultiChartUpbitWs" in mc_js
        and "cwp-crypto-micro-strip" in cwp_js
        and "applyOledChartBg" in cwp_js
        and "mountHomeCrossAssetChips" in wgu_js
        and "qhp-etf-hover-readout" in qhp_js
        and "if-none-match" in main_py
        and (DIST / "guide" / "crypto-desk.html").is_file()
        and "dajavata-static-v255" in sw_txt,
    )

    # [v176] External Post-v175 Deep Audit — All 32 Confirmed Bugs Fixed (D-01..D-32)
    wf_local = read_text(ROOT / ".github" / "workflows" / "update-data.yml")
    pro_css = read_text(DIST / "dajavata_pro.css")
    check(
        "v176 Option A Stage 1 Master — All 32 External Audit Bugs Fixed (D-01..D-32)",
        "function getReplayCompareEpochCap" in cs_js
        and "getReplayCompareEpochCap(state.currentCandles)" in cs_js
        and "function getUpbitKrwTickUnit" in tr_js
        and "function snapUpbitKrwPrice" in tr_js
        and "function formatTickPnlVal" in tr_js
        and "prevVaultRaw" in tr_js
        and "5,000원) 미만" in tr_js
        and "getFxAtOrBefore" in qhp_js
        and "미관측(" in qhp_js
        and "KST_RESAMPLED_CRYPTO_TFS" in cwp_js
        and "normalizeDayKey" in cwp_js
        and "scheduleCryptoRolloverReconcile" in cwp_js
        and "scheduleUpbitListBackoff" in cwp_js
        and "dajavataGetMarketSessionStatus" in ch_js
        and "dajavataGetMarketSessionStatus" in cwp_js
        and "liveKp = ((px / (gUsdt * uKrw))" in cwp_js
        and "MC_KST_RESAMPLED_TFS" in mc_js
        and "rec._lastHaBar" in mc_js
        and "'crypto6', 'custom'" in mc_js
        and "section_updated" in main_py
        and "section_stale" in main_py
        and "전일대비 등락" in cd_js
        and "_lastKimpEvalObsTs" in cd_js
        and "최대 8개까지 등록" in cd_js
        and "_homeKimpOk" in wgu_js
        and "_isComposing" in app_js
        and "ensureCryptoPoolLoaded" in pro_js
        and "cmd: '/crypto'" in pro_js
        and "flushWlCryptoPending" in pro_js
        and ".pro-header h2" in pro_css
        and "update_crypto_desk.py" in wf_local
        and "crypto_desk_cache.json" in wf_local
        and "dajavata-static-v255" in sw_txt,
    )

    # [v177] Option A Stage 2 Master — All 5 Zero-Regression Upgrades (N-01..N-05)
    check(
        "v177 Option A Stage 2 Master — All 5 Zero-Regression Upgrades (N-01 Audit Ledger, N-02 Replay Clock Panel, N-03 Provenance View, N-04 Vault Pre-Restore Diff Summary, N-05 ETF Common Observation Window)",
        "calc-audit-ledger" in tr_js
        and "tw-vdiff-action-summary" in tr_js
        and "refreshVdiffSummary" in tr_js
        and "tw-calc-audit-details" in tr_css
        and "updateSplitReplayClockPanel" in cs_js
        and "cs-split-replay-clock-chip" in cs_js
        and "qhp-crypto-provenance" in cd_js
        and "cwp-cms-prov-details" in cwp_js
        and "qhp-etf-common-window" in qhp_js
        and "qhp-etf-common-info" in qhp_js
        and "qhp-prov-details" in cwp_css
        and "dajavata-static-v255" in sw_txt,
    )

    # [v178] Option A Stage 1 Master — All 34 Post-v177 Audit Bugs Fixed (B-01..B-34)
    ucd_py = read_text(ROOT / "dajavata_backend" / "update_crypto_desk.py")
    llms_full_txt = read_text(DIST / "llms-full.txt")
    guide_idx_html = read_text(DIST / "guide" / "index.html")
    check(
        "v178 Option A Stage 1 Master — All 34 Post-v177 Confirmed Bugs Fixed (B-01..B-34)",
        "isCodeCoveredByListWs" in cwp_js
        and "scheduleUpbitCandleBackoff" in cwp_js
        and "normalizeCryptoRawBarKey" in cwp_js
        and "clearRatioModeState" in cwp_js
        and "function getSavedDrawingsForCode" in mc_js
        and r"/^minute(\d+)$/i" in mc_js
        and "tf === 'dayCandle' || tf === '1D'" in mc_js
        and "const destW = tw - 16;" in mc_js
        and "deleteDrawingAt(idx, expectedId" in cs_js
        and "state.calYear = Number(opts.calDate.slice(0, 4))" in qh_js
        and "isCryptoDeskTab" in qh_js
        and "qhp-prov-ws-clock" in cd_js
        and "const isFirstBar = !firstInvested;" in qhp_js
        and ".qh-mod-tab.active" in qhp_js
        and "currentAsset === 'crypto_krw'" in tr_js
        and "roundAssetPrice" in pro_js
        and "closeWlCryptoWs();" in pro_js
        and "--cs-up: #10b981;" in cwp_css
        and "--bg-main: #000000;" in cwp_css
        and "had_transient_err" in main_py
        and "1380.0" not in main_py
        and "1380.0" not in ucd_py
        and "dec_nc = re.sub" in main_py
        and "https://dajavata.com/guide/crypto-desk" in llms_full_txt
        and "https://dajavata.com/guide/crypto-desk" in read_text(DIST / "sitemap.xml")
        and "8대 핵심 기능 가이드" in guide_idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v179] Option A Stage 2 Master — All 12 Zero-Regression Upgrades (U-01..U-12)
    mob_css = read_text(DIST / "mobile.css")
    check(
        "v179 Option A Stage 2 Master — All 12 Zero-Regression Upgrades (U-01..U-12)",
        "window.dajavataFormatAssetPrice" in app_js
        and "cs-ql-latest-replay-btn" in cs_js
        and "data-mc-an-replay" in mc_js
        and "cs-mc-mtf-consensus" in mc_js
        and "updateMtfConsensusStrip" in mc_js
        and "inst.volSeries" in mc_js
        and 'data-qhp-td="upbit"' in cd_js
        and "dajavata:crypto-kimp-updated" in cd_js
        and "dajavata:crypto-kimp-updated" in wgu_js
        and "qhp-etf-open-compare-btn" in qhp_js
        and "업비트 호가맞춤" in tr_js
        and "evaluateWatchlistItemTpSl" in pro_js
        and "dajavata:drawings-changed" in cs_js
        and "dajavata:drawings-changed" in mc_js
        and "dajavata:vault-restored" in wgu_js
        and "M 읽음" in nw_js
        and "tw-mob-calc-sticky" in tr_js
        and ".tw-mob-calc-sticky" in mob_css
        and "Upbit 실시간 단건 조회" in main_py
        and "dajavata-static-v255" in sw_txt,
    )


    # [v180] Option A Stage 1 Master — All 36 Confirmed Post-v179.1 Defects Fixed (D-01..D-36)
    gseo_py = read_text(BACKEND / "generate_seo_pages.py")
    vis_js = read_text(DIST / "dajavata_visual_v157.js")
    tvl_js = read_text(DIST / "chart_tv_legends.js")
    suite_css = read_text(DIST / "dajavata_suite.css")
    ch_css = read_text(DIST / "community_hub.css")
    check(
        "v180 Option A Stage 1 Master — All 36 Post-v179.1 Confirmed Defects Fixed (D-01..D-36)",
        "if (parseFloat(riskInput.value)" not in tr_js
        and "const rv = parseFloat(riskValInput.value);" in tr_js
        and "mode === 'nearest'" in tr_js
        and "currentAsset === 'krx' || currentAsset === 'crypto_krw'" in tr_js
        and "const closeModal = () => {" in tr_js
        and "const closeDayModal = () => {" in tr_js
        and "Upbit KRW" in tr_js
        and "#dj-calc-orig-pane" in tr_js
        and "source: 'vault-restore'" in tr_js
        and "window.dajavataRoundAssetPrice" in app_js
        and "accumulatedTradingValue" in main_py
        and "api.hyperliquid.xyz" in main_py
        and "api.hyperliquid.xyz" in ucd_py
        and 'len(snap.get("kimp_rows") or []) < 20 or len(snap.get("funding_rows") or []) < 10' in ucd_py
        and "_LS_SETTLE_LOCK" in main_py
        and 'upbit_ep = "minutes/60"' in main_py
        and "cur_months[cur_ym]" in uq_py
        and "_merge_list_by_key" in umn_py
        and "([0-9][0-9A-Z]{5})" in unw_py
        and "effective_ymd" in gseo_py
        and "recomputeAllActive" in cwp_js
        and "_dajavataUpbitWsLastConnectTs" in cwp_js
        and "_dajavataUpbitWsLastConnectTs" in cd_js
        and "useAltHost" in cs_js
        and "isOled = !isLight && document.body.classList.contains('oled-black-theme')" in cs_js
        and "collectCausalVcpBreakouts(candles)" in cql_js
        and "lastResolvedEngines" in cql_js
        and "const dec = abs < 0.1 ? 5 : (abs < 10 ? 4 : 2);" in tvl_js
        and "body.light-theme.global-colors-theme" in cwp_css
        and ".pro-kpi-box" in cwp_css
        and ":has(#tw-mob-calc-sticky)" in mob_css
        and "body.global-colors-theme" in ch_css
        and "body.global-colors-theme" in suite_css
        and "global-colors-theme" in vis_js
        and "pendingRebal" in suite_js
        and "ensureCryptoPoolLoaded" in pro_js
        and "_renderSeq" in qh_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v181] Option A Stage 2 Master — All 10 Zero-Regression Upgrades (U-01..U-10)
    check(
        "v181 Option A Stage 2 Master — All 10 Zero-Regression Upgrades (U-01..U-10)",
        "window.DajavataUpbitWsHub = UpbitWsHub;" in wgu_js
        and "DajavataUpbitWsHub.subscribe" in cd_js
        and "DajavataUpbitWsHub.subscribe" in pro_js
        and "DajavataUpbitWsHub.subscribe" in cwp_js
        and "DajavataUpbitWsHub.subscribe" in mc_js
        and "qhp-net-kimp-toggle" in cd_js
        and "qhp-funding-countdown" in cd_js
        and "getReadoutValuesAt" in cfs_js
        and "ChartFormulaStudio.getReadoutValuesAt" in cwp_js
        and "cs-replay-eq-spark" in cs_js
        and "cs-replay-mdd-badge" in cs_js
        and "qhp-etf-mode-mdd" in qhp_js
        and "qhp-etf-share-url-btn" in qhp_js
        and "computeXrayXirrPct" in suite_js
        and "dj-xr-xirr-val" in suite_js
        and "calc-add-watchlist-tpsl" in tr_js
        and "liveUnrealizedKrw" in tr_js
        and "data-mn-pin-check" in mn_js
        and "data-nw-pin-check" in nw_js
        and "dj-home-regime-pill" in wgu_js
        and "tr[data-wl-editing]" in mob_css
        and '"logo": {"@type": "ImageObject"' in gseo_py
        and "GITHUB_STEP_SUMMARY" in wf_local
        and "dajavata-static-v255" in sw_txt,
    )

    # [v182] Learning Academy 4-article deep-guide refresh + 13 WebP charts + 3-dir parity + static SEO pages
    ldb_paths = [
        ROOT / "data" / "learning_db.json",
        ROOT / "dajavata_backend" / "data" / "learning_db.json",
        DIST / "data" / "learning_db.json",
    ]
    ldb_bytes = [p.read_bytes() for p in ldb_paths]
    ldb_obj = json.loads(ldb_bytes[2].decode("utf-8"))
    ldb_posts = ldb_obj.get("posts") or []
    ldb_imgs = [
        b.get("url")
        for p in ldb_posts
        for b in p.get("blocks", [])
        if b.get("type") == "image"
    ]
    ldb_txt_all = ldb_bytes[2].decode("utf-8")
    learn_html_ok = all(
        (DIST / "learning" / f"{p['id']}.html").exists()
        and "/images/learning/" in (DIST / "learning" / f"{p['id']}.html").read_text(encoding="utf-8")
        for p in ldb_posts
    )
    anatomy_embed_ok = (
        "embed_investor_accum?v=2" in (DIST / "learning" / "learn_20261213_investor_accum.html").read_text(encoding="utf-8")
        and "embed_ict_smc?v=2" in (DIST / "learning" / "learn_20261210_ict_smc.html").read_text(encoding="utf-8")
    )
    check(
        "v182 Learning Academy 4 deep guides + 13 WebP charts + 3-dir sync + static SEO embeds",
        len(set(ldb_bytes)) == 1
        and len(ldb_posts) >= 4
        and len(ldb_imgs) >= 13
        and all((DIST / u).exists() for u in ldb_imgs)
        and "[[IMG:" not in ldb_txt_all
        and "[[OMATH:" not in ldb_txt_all
        and learn_html_ok
        and anatomy_embed_ok
        and "white-space:normal; min-width:150px;" in app_js
        and "app.js?v=153" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v183] Article inner tables: direct-child outer td rule + crisp borders/padding (never nuke nested td borders)
    check(
        "v183 Article table crisp borders & padding (no descendant single-insight-table td clobber)",
        "#theme-table.single-insight-table > tbody > tr > td" in style_css
        and "#theme-table.single-insight-table td {" not in style_css
        and ".insight-body-content table th," in style_css
        and "border: 1px solid rgba(148, 163, 184, 0.28) !important;" in style_css
        and "style.css?v=38" in idx_html
        and "mobile.css?v=28" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v184] PC TradingView-style Top Mega-Menu covers 100% of all sidebar data-action items + context subnav bar
    sb_section = idx_html.split('<aside class="sidebar" id="sidebar">', 1)[-1].split('</aside>', 1)[0]
    tn_section = idx_html.split('<header id="dj-topnav"', 1)[-1].split('</header>', 1)[0] if '<header id="dj-topnav"' in idx_html else ""
    sb_actions = set(re.findall(r'<li[^>]*data-action="([^"]+)"', sb_section))
    tn_actions = set(re.findall(r'data-tn-action="([^"]+)"', tn_section))
    missing_tn = sorted(sb_actions - tn_actions)
    check(
        "v184 TradingView PC Top Mega-Menu (100% 41/41 sidebar action parity + subnav pill bar + OLED/Light)",
        len(sb_actions) >= 40
        and len(missing_tn) == 0
        and 'id="dj-subnav-bar"' in idx_html
        and "function initDajavataTopNav()" in app_js
        and "function isMovingTowardOpenMega(" in app_js
        and ".dj-tn-mega::before" in style_css
        and ".dj-topnav" in style_css
        and ".dj-subnav-bar" in style_css
        and "body.oled-black-theme:not(.light-theme) .dj-topnav," in cwp_css
        and "chart_workspace_pro.css?v=208" in idx_html
        and "style.css?v=38" in idx_html
        and "app.js?v=153" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v187] TradingView Stage 1 Power Module (TV-02 26-indicator Gauge, TV-03 Event Markers, TV-07 Power Shortcuts)
    tvp_js = read_text(DIST / "chart_tv_power_v187.js") if (DIST / "chart_tv_power_v187.js").exists() else ""
    check(
        "v187 TradingView Stage 1 (TV-02 26-Indicator Gauge + TV-03 Causal Event Markers + TV-07 Shortcuts & Fav Bar)",
        "window.DajavataTvPower" in tvp_js
        and "function computeTechnicals26(" in tvp_js
        and "async function renderEventMarkers(" in tvp_js
        and "function renderFavDrawingBar(" in tvp_js
        and "tvp-btn-gauge" in tvp_js
        and "tvp-btn-events" in tvp_js
        and "tvp-btn-fav-draw" in tvp_js
        and "tvp-gauge-grid" in cwp_css
        and "tvp-event-strip" in cwp_css
        and "tvp-fav-draw-bar" in cwp_css
        and "chart_tv_power_v187.js?v=13" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v188] Doji & Near-Doji Today Candle Visibility (borderVisible: true across all 4 candlestick engines)
    check(
        "v188 Doji/Today Candle Visibility (borderVisible: true across scanner/pro/studio/multichart)",
        "borderVisible: false" not in cs_js
        and "borderVisible: false" not in cwp_js
        and "borderVisible: false" not in cfs_js
        and "borderVisible: false" not in mc_js
        and "borderVisible: useHollowSp" not in cs_js
        and "borderVisible: isHollow" not in cwp_js
        and "borderVisible: isHollowTile" not in mc_js
        and "borderVisible: isHollowMc" not in mc_js
        and "borderVisible: true" in cs_js
        and "borderVisible: true" in cwp_js
        and "borderVisible: true" in cfs_js
        and "borderVisible: true" in mc_js
        and "chart_formula_studio.js?v=52" in idx_html
        and "chart_multichart.js?v=43" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v189] TV-03 Event Marker CSS Cache Bust + High-Contrast Pinned Glass Popover + Macro Noise Filter
    check(
        "v189 TV-03 Event Marker CSS Cache Bust (?v=183) + Pinned Scrollable Popover + Macro Filter",
        "noisySubMacroRe" in tvp_js
        and "pinnedEventAnchor" in tvp_js
        and "tvp-ev-tip-top" in tvp_js
        and "tvp-ev-tip-list" in cwp_css
        and "tvp-ev-tip-close" in cwp_css
        and "chart_workspace_pro.css?v=208" in idx_html
        and "chart_tv_power_v187.js?v=13" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v190] TradingView Stage 2 (TV-01 Right 42px Dock + TV-04 Crypto/ETF Heatmaps & Screener 3-View + TV-06 Y-Axis Alert Drag)
    tvd_js = read_text(DIST / "tv_right_dock_v190.js") if (DIST / "tv_right_dock_v190.js").exists() else ""
    qh_js = read_text(DIST / "quant_hub.js")
    cd_js = read_text(DIST / "crypto_desk_v170.js")
    pro_js = read_text(DIST / "dajavata_pro.js")
    check(
        "v190 TradingView Stage 2 (TV-01 Right Utility Dock + TV-04 Crypto/ETF/Screener Heatmaps & 3-View + TV-06 Y-Axis Alert Drag)",
        "window.DajavataRightDock" in tvd_js
        and "forwardRailWheel" in tvd_js
        and "findActiveWheelTarget" in tvd_js
        and "window.DajavataTreemap" in tvd_js
        and "tvd-rail" in tvd_js
        and "tvd-drawer" in tvd_js
        and "renderCryptoHeatmapSubTab" in cd_js
        and "data-cd-tab=\"heatmap\"" in cd_js
        and "etfViewMode" in qh_js
        and "qh-etf-heatmap-card" in qh_js
        and "screenerViewMode" in pro_js
        and "pro-scr-heatmap-wrap" in pro_js
        and "pro-scr-cards-wrap" in pro_js
        and "_alertsApi" in cs_js
        and "dajavata:alerts-changed" in cs_js
        and "bindYAxisAlertControls" in tvp_js
        and "renderAlertDragHandles" in tvp_js
        and "tvp-yaxis-plus-btn" in cwp_css
        and "tvp-al-handle" in cwp_css
        and ".tvd-rail" in cwp_css
        and ".tvtm-board" in cwp_css
        and "tv_right_dock_v190.js?v=27" in idx_html
        and "quant_hub.js?v=81" in idx_html
        and "crypto_desk_v170.js?v=200" in idx_html
        and "dajavata_pro.js?v=80" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "chart_tv_power_v187.js?v=13" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v192] TradingView Stage 3 (TV-05 Stock Seasonality + TV-08 Intraday Session Breaks + TV-09 4-Tab Calendar Hub + TV-10 Hover Preview)
    check(
        "v192 TradingView Stage 3 (TV-05 Seasonality + TV-08 Session Breaks + TV-09 4-Tab Calendar Hub + TV-10 Hover Sparkline Preview)",
        "function computeSeasonality(" in tvp_js
        and "openOrRefreshSeasonalsModal" in tvp_js
        and "tvp-btn-seasonals" in tvp_js
        and "function renderSessionBreaks(" in tvp_js
        and "tvp-btn-sessions" in tvp_js
        and "tvp-session-canvas" in tvp_js
        and "qh-tv09-hub-bar" in qh_js
        and "calImpactFilter" in qh_js
        and "qh-cal-imp-bar" in qh_js
        and "initSymbolHoverPreview" in tvd_js
        and "window.DajavataSymbolPreview" in tvd_js
        and "tvp-hover-preview" in cwp_css
        and "tvp-sea-table" in cwp_css
        and "qh-tv09-hub-bar" in cwp_css
        and "chart_workspace_pro.css?v=208" in idx_html
        and "chart_tv_power_v187.js?v=13" in idx_html
        and "quant_hub.js?v=81" in idx_html
        and "tv_right_dock_v190.js?v=27" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v193] TradingView Wave 2 Stage 1 (TV2-01 Right-Click Menu + TV2-02 FRVP/AVP + TV2-03 %/100/PrevClose/OHLC/Renko + TV2-04 Go-to-Date & Random/Blind Replay)
    tv2_js = read_text(DIST / "chart_tv_wave2_v193.js") if (DIST / "chart_tv_wave2_v193.js").exists() else ""
    check(
        "v193 TradingView Wave 2 Stage 1 (TV2-01 Context Menu + TV2-02 FRVP/AVP + TV2-03 Scales/PrevClose/OHLC/Renko + TV2-04 GoToDate/RandomReplay)",
        "window.DajavataTvWave2" in tv2_js
        and "function computeVolumeProfileRange(" in tv2_js
        and "function openContextMenu(" in tv2_js
        and "function jumpChartToDate(" in tv2_js
        and "tv2-rp-random-btn" in tv2_js
        and "tv2-rp-blind-btn" in tv2_js
        and "computeRenkoCandles" in cwp_js
        and "decoratePrevCloseColors" in cwp_js
        and "applyPriceScaleMode" in cwp_js
        and "cwp-scale-mode-sel" in cwp_js
        and "cwp-btn-prevclose" in cwp_js
        and ".tv2-ctx-menu" in cwp_css
        and ".tv2-vp-canvas" in cwp_css
        and "tv2-replay-blind" in cwp_css
        and "chart_tv_wave2_v193.js?v=31" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v194] TradingView Wave 2 Stage 2 (TV2-05 Watchlist Sections/Tabs + TV2-06 14 Patterns + TV2-07 4-Compare + TV2-08 Strategy Tester Pro)
    check(
        "v194 TradingView Wave 2 Stage 2 (TV2-05 WL Sections/Tabs + TV2-06 14 Patterns + TV2-07 4-Compare + TV2-08 Strategy Tester Pro)",
        "dajavata_wl_sections_v1" in pro_js
        and "pro-wl-tv2-bar" in pro_js
        and "data-wl-viewtab" in pro_js
        and "dajavata_wl_sections_v1" in tvd_js
        and "function detectCandlestickPatterns14(" in tv2_js
        and "function computeMultiCompareStats(" in tv2_js
        and "function computeStrategyBacktest(" in tv2_js
        and "tv2-btn-cpat" in tv2_js
        and "tv2-btn-multicmp" in tv2_js
        and "tv2-btn-strategy" in tv2_js
        and ".pro-wl-tv2-bar" in cwp_css
        and ".tv2-cpat-badge" in cwp_css
        and ".tv2-st-kpis" in cwp_css
        and "chart_tv_wave2_v193.js?v=31" in idx_html
        and "dajavata_pro.js?v=80" in idx_html
        and "tv_right_dock_v190.js?v=27" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v195] TradingView Wave 2 Stage 3 (TV2-09 Bars Pattern Ghost + Regression Channel + Pitchfork + TV2-10 Historical Yield Curve Multi-Date Comparator)
    qhp_js = read_text(DIST / "quant_hub_pro_v169.js") if (DIST / "quant_hub_pro_v169.js").exists() else ""
    uqh_py = read_text(ROOT / "update_quant_hub.py")
    uqh_be = read_text(ROOT / "dajavata_backend" / "update_quant_hub.py")
    check(
        "v195 TradingView Wave 2 Stage 3 (TV2-09 BarsPattern/Regression/Pitchfork + TV2-10 Historical Yield Curve Comparator)",
        "function computeBarsPatternGhost(" in tv2_js
        and "function computeRegressionChannel(" in tv2_js
        and "function computePitchforkGeometry(" in tv2_js
        and "tv2-btn-prodraw" in tv2_js
        and "tv2-prodraw-pop" in tv2_js
        and ".tv2-pro-chip" in cwp_css
        and "function classifyYieldCurveRegime(" in qhp_js
        and "function buildYieldCurveDiffSvg(" in qhp_js
        and "qhp-yc-regime-bar" in qhp_js
        and "qhp-yc-hist-table" in qhp_js
        and ".qhp-yc-regime-bar" in cwp_css
        and ".qhp-yc-table" in cwp_css
        and '"m3": m3' in uqh_py
        and '"m6": m6' in uqh_py
        and uqh_py == uqh_be
        and "chart_tv_wave2_v193.js?v=31" in idx_html
        and "quant_hub_pro_v169.js?v=199" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v196] Hybrid Smart Chart History Extension (5Y Default + On-Demand 10Y Daily + 20Y Weekly/Monthly + Crypto 1000d/400w)
    check(
        "v196 Hybrid Smart Chart History Extension (5Y default + 10Y on-demand + 20Y week/month + Crypto 1000d)",
        'range: str = ""' in main_py
        and '_kr_lookback_days = 3700 if chart_range == "10y" else 1850' in main_py
        and 'yf_range = "10y" if chart_range == "10y" else "5y"' in main_py
        and 'yf_range = "20y"' in main_py
        and "dailyRangeExt:" in cs_js
        and 'data-range-ext="10y"' in cs_js
        and 'data-bars="1260"' in cs_js
        and ".cs-range-btn-10y" in cs_css
        and "chart_scanner.js?v=175" in idx_html
        and "chart_scanner.css?v=68" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )


    # [v197] Phase 1 Audit Remediation (D01/D02 Yahoo 1mo+PeriodCoalesce, V02 SWR Pool, T01/T02 Currency+Upbit6Bands, R01~R03 Replay/Blind/IntradayCmp, B01~B05 StrategyLedger+XIRR, V01 CausalRenko)
    check(
        "v197 Phase 1 Audit Remediation (D01/D02/V02 + T01/T02 + R01~R03 + B01~B05 + V01)",
        "_get_chart_swr_pool" in main_py
        and 'actual_gran != "1mo"' in main_py
        and "cur_period_key" in main_py
        and "dajavataGetUpbitKrwTickUnit" in tr_js
        and "if (p >= 5000) return 5;" in tr_js
        and "if (p >= 0.00001) return 0.0000001;" in tr_js
        and "typeof opts === 'string'" in app_js
        and "isReplayActive" in cs_js
        and "restoreBlindDomMasks" in tv2_js
        and "baseIsIntraday" in tv2_js
        and "sharpeAnnualFactor" in tv2_js
        and "unitCagr" in qhp_js
        and "연환산 XIRR" in qhp_js
        and "for (let i = atrLen + 1; i < candles.length; i++)" in read_text(DIST / "chart_workspace_pro.js")
        and "dajavata-static-v255" in sw_txt,
    )


    # [v198] Phase 2 F01 Pre-Compiled AST/IR Formula Privacy (0 raw source code keys in public formula_library.json)
    _fl_pub_txt = (DIST / "data" / "formula_library.json").read_text(encoding="utf-8")
    _fl_pub = json.loads(_fl_pub_txt)
    _fl_forbidden = {'"code":', '"buySignalCode":', '"sellSignalCode":', '"bullCode":', '"bearCode":'}
    check(
        "v198 Phase 2 F01 Pre-Compiled AST/IR Formula Privacy (0 raw code keys in public formula_library.json)",
        _fl_pub.get("format") == "compiled-ir-v1"
        and len(_fl_pub.get("items", [])) >= 80
        and not any(fk in _fl_pub_txt for fk in _fl_forbidden)
        and "decodeIrToAst" in cfe_js
        and "compileExpressionToIr" in cfe_js
        and "hasLegacyRawCode" in cfv_js
        and "extractIdentNamesFromIr" in cfs_js
        and "formula_library.json?v=224" in cfv_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v199] Phase 3 Audit Remediation (P01-P03 CLS/Preload/429, U01-U03 MobileInert/LightContrast/2400x1260, I01-I02 FullICS/StableUID, S02 TitleDedup)
    check(
        "v199 Phase 3 Audit Remediation (P01~P03 + U01~U03 + I01~I02 + S02)",
        "dj_mh_h_daily" in ch_js
        and "_djAnalyticsBackoffUntil" in ch_js
        and ("usedScannerRecently" in idx_html or "prefetchUrls" in idx_html)
        and "syncSidebarA11y" in app_js
        and "fmtScannerTitleName" in app_js
        and "body.light-theme .cfs-vault-kpi-label" in cfs_css
        and "color: #0369a1;" in cs_css
        and "2400×1260 고해상도 브리핑 카드 PNG" in cs_js
        and "rows.slice(0, 120)" not in mn_js
        and "fnv1aHex" in mn_js
        and "foldIcsLine" in mn_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v200] Phase 4 Zero-Regression Upgrades (Q2 BarCount/Granularity Badge + Q1 30s Quick-Start & Restore + M1 Screener Delta Inbox + K1 Unified Replay Dock & Snapshot)
    check(
        "v200 Phase 4 Upgrades (Q2 Badge + Q1 30s Onboarding + M1 Screener Delta + K1 Replay Dock/PNG)",
        "loadedBarsCnt" in cs_js
        and "mh-ob-restore" in ch_js
        and 'data-ob-preset="replay"' in ch_js
        and "dajavata_scr_delta_v1" in pro_js
        and "pro-scr-delta-bar" in pro_js
        and "pro-scr-batch-multichart" in pro_js
        and "dajavata:replay-step" in tvd_js
        and "🙈 블라인드 종목" in tvd_js
        and "isBlindC" in suite_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v201] Brand-Safe Zero-PII Quick Profile ('닉네임 간편 시작' replacing mock Kakao login UI)
    _ch_css = read_text(DIST / "community_hub.css")
    check(
        "v201 Brand-Safe Zero-PII Quick Profile (zero mock Kakao login UI/yellow button)",
        "닉네임 간편 시작" in ch_js
        and "카카오 로그인" not in ch_js
        and "카카오 1초 로그인" not in ch_js
        and "#FEE500" not in _ch_css
        and "#FEE500" not in ch_js
        and "al-quick-profile-btn" in _ch_css
        and "body.light-theme .mh-sec-sub" in _ch_css
        and "dajavata-static-v255" in sw_txt,
    )

    # [v202] Phase 1 Audit Remediation (P0-1..3 + P1-1..11)
    _dart_col = read_text(ROOT / "posting_bot" / "collectors" / "dart_collector.py")
    _main_py = read_text(ROOT / "dajavata_backend" / "main.py")
    _cwp_js = read_text(DIST / "chart_workspace_pro.js")
    _qh_js = read_text(DIST / "quant_hub.js")
    _qhp_js = read_text(DIST / "quant_hub_pro_v169.js")
    _cd_js = read_text(DIST / "crypto_desk_v170.js")
    _pro_js = read_text(DIST / "dajavata_pro.js")
    _cfs_js = read_text(DIST / "chart_formula_studio.js")
    _mc_js = read_text(DIST / "chart_multichart.js")
    _cs_js = read_text(DIST / "chart_scanner.js")
    check(
        "v202 Phase 1 Remediation (P0 Heikin/10Y-30Y/Screener-Left + P1 2027-DART/BodyCap/ETF-null/HL-4col/UnitMDD/CalLow/Replay/MC-WS/Tick/DataWin)",
        "toHeikinAshi(" not in _cwp_js
        and "computeHeikinAshi(candles)" in _cwp_js
        and "latest30YVal" in _qh_js
        and "numOrNull" in _qh_js
        and "const isMedHigh = impStr.includes('high')" in _qh_js
        and 'data-fund-sort="hl_8h"' in _cd_js
        and "unitDd: dd" in _qhp_js
        and "merged._offHigh52 = calcOffHigh52(merged)" in _pro_js
        and "fallback_periods = [" in _dart_col
        and '(cur_year - 2, "11011")' in _dart_col
        and "async def _read_json_body_limited(" in _main_py
        and "reuseFull = state.replayMode" in _cs_js
        and "slotTf === 'dayCandle' && newK && curK && newK > curK" in _mc_js
        and "decorateLiveBar" in _cwp_js
        and "Array.isArray(res.rules)" in _cfs_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v203] Phase 2 Audit Remediation (P1-12..14 + P2 13 fixes + P3 6 hardening fixes)
    _dock_js = read_text(DIST / "tv_right_dock_v190.js")
    _wgux_js = read_text(DIST / "workspace_global_ux.js")
    _nw_css = read_text(DIST / "news_wire.css")
    _nw_js = read_text(DIST / "news_wire.js")
    _mn_js = read_text(DIST / "market_note.js")
    _hdrs_txt = read_text(DIST / "_headers")
    _tv2_js = read_text(DIST / "chart_tv_wave2_v193.js")
    _tr_js = read_text(DIST / "trader_room.js")
    _qh_css = read_text(DIST / "quant_hub.css")
    check(
        "v203 Phase 2 Remediation (Dock/Regime/offHigh52/Mobile-CLS/Headers/OLED/Blind/ProDraw/Vault/Sec)",
        "MarketNote.open('pulse', true)" in _wgux_js
        and "window.openInDajavataScanner(clean" in _dock_js
        and "dajavata:watchlist-updated" in _dock_js
        and "raw.focusList =" in _dock_js
        and "flex-wrap: wrap;" in _nw_css
        and "'formula-vault-container'" in _nw_js
        and "'formula-vault-container'" in _mn_js
        and "dj-deeplink-loading" in idx_html
        and ("/*.js" in _hdrs_txt or "/chart_tv_wave2_v193.js" in _hdrs_txt)
        and ("/*.js" in _hdrs_txt or "/tv_right_dock_v190.js" in _hdrs_txt)
        and ("/*.js" in _hdrs_txt or "/chart_tv_power_v187.js" in _hdrs_txt)
        and ".market-note-container," in cwp_css
        and ".news-wire-container," in cwp_css
        and 'td[style*="#34d399"]' in _qh_css
        and "dajavata_wl_sections_v1" in _tr_js
        and "cleanId(" in _tr_js
        and "buildSyncUid(" in ch_js
        and "safeCoordY" in _tv2_js
        and "startFundingCountdown();" in _cd_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v204] Phase 3 Zero-Regression Upgrades (Track A & B)
    check(
        "v204 Phase 3 Upgrades (MTF Matrix + WF/MonteCarlo + 2x PNG + Crypto Breakeven + ETF Risk Scorecard + K-Exports Live % + News Word-Boundary)",
        "toggleMtfConfluenceMatrix" in _tv2_js
        and "captureMultiLayerChartPng" in _tv2_js
        and "tv2-st-robust-strip" in _tv2_js
        and "qhp-fund-fee-inp" in _cd_js
        and "위험조정 (Sharpe/Calmar)" in _qhp_js
        and "DajavataLiveQuotes.getAllQuotes" in _mn_js
        and "buildSmartTermRegexPart" in _nw_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v205] Phase 4 Zero-Regression Upgrades (Track C & D)
    _umn_root = (ROOT / "update_market_note.py").read_bytes()
    _umn_be = (ROOT / "dajavata_backend" / "update_market_note.py").read_bytes()
    check(
        "v205 Phase 4 Upgrades (Dock 1-Click Watch & D-Day + Ctrl+K /oled /flip /dock /mtf + Home Portfolio Pill + Deposit Mirror)",
        "tvd-watch-add-cur" in _dock_js
        and "fmtDDayBadge" in _dock_js
        and "cmd: '/oled'" in _pro_js
        and "cmd: '/flip'" in _pro_js
        and "cmd: '/dock'" in _pro_js
        and "cmd: '/mtf'" in _pro_js
        and "dj-home-portfolio-pill" in _wgux_js
        and _umn_root == _umn_be
        and "dajavata-static-v255" in sw_txt,
    )

    # [v206] Post-v205 Audit Phase 1 (P0 3 + P1 10 Remediation)
    _spg_py = read_text(ROOT / "posting_bot" / "static_page_gen.py")
    check(
        "v206 Phase 1 Remediation (P0 LiveTick/fmtUsdPrice/static_page_gen + P1 BootstrapMC/DataWinTypedArray/ReplayPct/CmdK/Delta/WLSec/TV10/DockCal/Lockup/KrxTick)",
        "const candles = st.currentCandles;" in read_text(DIST / "chart_workspace_pro.js")
        and "fmtUsdPrice(" not in _pro_js
        and "from datetime import datetime" in _spg_py
        and "rSample = Math.max(-99, pnls[Math.floor(rand() * nTr)])" in _tv2_js
        and "ArrayBuffer.isView(a)" in cfs_js
        and "hist.slice().reverse().forEach" in cs_js
        and "toggleOled," in _wgux_js
        and "toggleGlobalColors," in _wgux_js
        and "'tvd-rail-hide-btn'" not in _pro_js
        and "resolveLivePriceChg(raw.code, raw.current_price, raw.day1)" in _pro_js
        and "tr[data-wl-code]" not in _pro_js
        and "((px - h52) / h52) * 100" not in _dock_js
        and "state.lockupMarket === '코스피' || state.lockupMarket === 'kospi'" in _mn_js
        and "window.dajavataGetKrxTickUnit = getKrxTickUnit;" in _tr_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v207] Post-v205 Audit Phase 2 (Remaining P1 6 + P2 16 + P3 8 Remediation)
    _uqh_root = (ROOT / "update_quant_hub.py").read_bytes()
    _uqh_be = (ROOT / "dajavata_backend" / "update_quant_hub.py").read_bytes()
    _unw_root = (ROOT / "update_news_wire.py").read_bytes()
    _unw_be = (ROOT / "dajavata_backend" / "update_news_wire.py").read_bytes()
    _ch_css = read_text(DIST / "community_hub.css")
    check(
        "v207 Phase 2 Remediation (ETF-Rf/5Y + Crypto-0%/Perps + 4-POST-Cap + KR-Guru-ETF + LightFlip + BlindXAxis + MTF-CSS + DeepLinks + NewsSpan + RenderRAM)",
        "etfRfMode: 'auto'" in _qhp_js
        and "state.etfYears > 5 ? 'weekCandle' : 'dayCandle'" in _qhp_js
        and "0회 (즉시)" in _cd_js
        and "EQUITY_PERP_DENY_RE" in _cd_js
        and 'sym.endswith(("STOCK", "XSTOCK", "ETF"))' in main_py
        and "await req.json()" not in main_py
        and "_ANALYTICS_LOCK = threading.RLock()" in main_py
        and "_STOCK_MARKET_MAP: Dict[str, str] = {}" in main_py
        and "def _is_etf_etn_spac(" in _uqh_be.decode("utf-8")
        and _uqh_root == _uqh_be
        and _unw_root == _unw_be
        and "body.light-theme.global-colors-theme .mh-bc-up" in _ch_css
        and "id=\"al-login-synccode\"" in ch_js
        and "timeScale: { visible: !active }" in _tv2_js
        and "tv2-mtf-matrix-bar" in cwp_css
        and "view === 'crypto-desk'" in app_js
        and "view === 'pro-watchlist'" in app_js
        and "dajavata:stock-notes-updated" in _nw_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v208] Phase 3 Zero-Regression Upgrades (Track A & B — 8 Pro Features)
    check(
        "v208 Phase 3 Upgrades (StrategyOverlay + MTF-EMA-Ribbon + BlindReveal + nPOC + ETF-XRay/CachedRf + CryptoPresets/7dCarry/Combo + CloudMeter/TicketCopy + CalMacroRx)",
        "tv2-st-overlay-btn" in _tv2_js
        and "data-mtf-ribbon" in _tv2_js
        and "openBlindRevealModal" in _tv2_js
        and "data-vp-npoc" in _tv2_js
        and "qhp-etf-open-xray-btn" in _qhp_js
        and "recomputeCachedEtfRf" in _qhp_js
        and "qhp-fund-rev-combo" in _cd_js
        and "data-fund-fee-preset" in _cd_js
        and "al-cloud-payload-meter" in ch_js
        and "btn-copy-order-ticket" in _tr_js
        and "qh-cal-macro-rx-strip" in _qh_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v209] Phase 4 Zero-Regression Upgrades (Track C: Cross-Tab Sync, /cal & /alert, Dock Cal Filter, Watchlist KRW Equiv, PWA Update Toast + CI Quality Assertions)
    check(
        "v209 Phase 4 Upgrades (CrossTabSync + /cal /alert + DockCalFilter + WatchlistKrwToggle + SwUpdateToast + CiQualityAssertions)",
        "source: 'cross-tab'" in _wgux_js
        and "cmd: '/cal'" in _pro_js
        and "cmd: '/alert'" in _pro_js
        and "pro-wl-krw-toggle" in _pro_js
        and "data-tvd-cal-filter" in _dock_js
        and "dj-sw-update-toast" in idx_html
        and "Data Quality Assertions" in read_text(WORKFLOW)
        and "dajavata-static-v255" in sw_txt,
    )

    # [v210] AdSense Readiness (ads.txt + Enforcing CSP allowlist + ca-pub-1550353566137169 site-wide + Footer mid-width fix + contact@dajavata.com + E-E-A-T)
    _ads_txt = (DIST / "ads.txt").read_text(encoding="utf-8") if (DIST / "ads.txt").exists() else ""
    _hdr_txt = (DIST / "_headers").read_text(encoding="utf-8")
    _about_html = (DIST / "about.html").read_text(encoding="utf-8")
    _contact_html = (DIST / "contact.html").read_text(encoding="utf-8")
    _privacy_html = (DIST / "privacy.html").read_text(encoding="utf-8")
    _style_css = (DIST / "style.css").read_text(encoding="utf-8")
    check(
        "v210 AdSense Readiness (ads.txt + CSP + ca-pub-1550353566137169 + Footer Mid-Width + contact@dajavata.com + E-E-A-T)",
        "google.com, pub-1550353566137169, DIRECT, f08c47fec0942fa0" in _ads_txt
        and "pagead2.googlesyndication.com" in _hdr_txt
        and "adtrafficquality.google" in _hdr_txt
        and "/ads.txt" in _hdr_txt
        and 'content="ca-pub-1550353566137169"' in idx_html
        and "contact@dajavata.com" in idx_html
        and "contact@dajavata.com" in _about_html
        and "contact@dajavata.com" in _contact_html
        and "contact@dajavata.com" in _privacy_html
        and "dkqk_485@naver.com" not in idx_html
        and "dkqk_485@naver.com" not in _about_html
        and "dkqk_485@naver.com" not in _contact_html
        and "dkqk_485@naver.com" not in _privacy_html
        and "audit-table" in _about_html
        and "@media (max-width: 1240px) and (min-width: 769px)" in _style_css
        and "style.css?v=38" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v211] Phase 1 Remediation (P0 OrderTicket/nPOC + P1 WatchlistFX/EtfRf3M/CryptoFocus-Sort/FocusStrId/StratOverlay/MtfCausal/SplitMtfReplay/Hurst/MultiEma200/WelfordVwap/HollowPrefs/BlindModal/UsEndDay)
    _mc_js = (DIST / "chart_multichart.js").read_text(encoding="utf-8")
    _ql2_js = (DIST / "chart_quant_lab_v2.js").read_text(encoding="utf-8")
    _cfe_js = (DIST / "chart_formula_engine.js").read_text(encoding="utf-8")
    _cwp_js = (DIST / "chart_workspace_pro.js").read_text(encoding="utf-8")
    _tr_css = (DIST / "trader_room.css").read_text(encoding="utf-8")
    check(
        "v211 Phase 1 Remediation (P0 Ticket/nPOC + P1 FX/3M-Rf/Crypto/FocusId/Overlay/Mtf/Hurst/Ema200/Welford/Hollow/Blind)",
        "stockNameInput" not in _tr_js
        and "String(f.id) === id" in _tr_js
        and ".tw-btn-outline" in _tr_css
        and "state.vpExtendNpoc && hiIdx < candles.length - 1" in _tv2_js
        and "strategyOverlayCode" in _tv2_js
        and "tvp-modal-box" not in _tv2_js
        and "const offset = candles.length % step;" not in _tv2_js
        and "d.indices.USDKRW" in _pro_js
        and "yc.maturities.indexOf('3M')" in _qhp_js
        and "getElementById('qhp-crypto-desk-root')" in _cd_js
        and 'data-fund-sort="net_7d_carry"' in _cd_js
        and "Math.log(hWin)" in _ql2_js and "Math.log(hWin * 0.5)" not in _ql2_js
        and "return out.slice(-300);" in _mc_js
        and "wM2 += vol * delta * (tp - wMean);" in _cfe_js
        and "window.ChartFormulaVault.updateUiPrefs({ hollowCandles: false })" in _cwp_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v212] Phase 2 Remediation (CrossTabTheme + DockSecCSS/Filter/Focus + Tablet769-920 + AdSense Noindex/Unfilled + RenderBriefing/CloudMem + NewsSK + BotIndexNow/Marcap)
    _seo_gen = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")
    _main_py = (ROOT / "dajavata_backend" / "main.py").read_text(encoding="utf-8")
    _unw_py = (ROOT / "dajavata_backend" / "update_news_wire.py").read_text(encoding="utf-8")
    _pub_py = (ROOT / "posting_bot" / "publisher.py").read_text(encoding="utf-8")
    _sel_py = (ROOT / "posting_bot" / "stock_selector.py").read_text(encoding="utf-8")
    _cwp_css = (DIST / "chart_workspace_pro.css").read_text(encoding="utf-8")
    _mob_css = (DIST / "mobile.css").read_text(encoding="utf-8")
    _noindex_ads_cnt = sum(
        1 for _tp in (DIST / "themes").glob("theme-*.html")
        if "noindex" in _tp.read_text(encoding="utf-8", errors="ignore").lower()
        and "ca-pub-1550353566137169" in _tp.read_text(encoding="utf-8", errors="ignore")
    )
    check(
        "v212 Phase 2 Remediation (CrossTabTheme + DockCSS/Focus + Tablet + 0-NoindexAds + RenderBrief/CloudMem + NewsSK + BotFix)",
        "source: 'cross-tab'" in _wgux_js
        and "document.body.classList.toggle('light-theme', isLight)" in _wgux_js
        and "isEditingInDock" in _dock_js
        and ".tvd-btn-sec.active" in _cwp_css
        and 'ins.adsbygoogle[data-ad-status="unfilled"]' in _style_css
        and "@media (max-width: 920px) and (min-width: 769px)" in _style_css
        and "padding-bottom: 148px !important" in _mob_css
        and "pagead2.googlesyndication.com" in _hdr_txt and "/images/*" in _hdr_txt
        and "dajavata_my_secret_tickets_v1" in ch_js
        and "window.DajavataRightDock.openTab('calendar')" in _pro_js
        and "is_noindex = bool(robots" in _seo_gen
        and _noindex_ads_cnt == 0
        and "_get_briefing_swr_pool" in _main_py
        and "_TRADER_CLOUD_MEM_CACHE" in _main_py
        and "with _ANALYTICS_LOCK:" in _main_py
        and "masked_text.replace(nm," in _unw_py
        and "spec_from_file_location" in _pub_py
        and 'it.get("marcap") or it.get("mc")' in _sel_py
        and "dajavata-static-v255" in sw_txt,
    )

    # [v213] Phase 3 Upgrades (Track A & B: 3x3 OOS SL/TP Matrix, MultiChart Tile Maximize, ETF-XRay Context, Crypto USDT Live Kimp & Net Alert, Suite Bidirectional Avg-Up, Calendar US FOMC/CPI Switcher)
    _suite_js = (DIST / "dajavata_suite.js").read_text(encoding="utf-8")
    _mc_css = (DIST / "chart_multichart.css").read_text(encoding="utf-8")
    check(
        "v213 Phase 3 Upgrades (3x3 OOS Matrix + MC Maximize + ETF-XRay Ctx + Crypto USDT Live Kimp + Suite Avg-Up + Cal FOMC/CPI Switch)",
        'id="tv2-st-grid-btn"' in _tv2_js
        and 'id="tv2-st-oos-grid"' in _tv2_js
        and 'data-mc-max="' in _mc_js
        and ".cs-mc-grid.has-maximized" in _mc_css
        and "openXrayWithHoldings(holdings, ctxOpts)" in _qhp_js
        and "evaluateKimpAlerts(sym, state.netKimpMode ? dispKimp : grossKimp" in _cd_js
        and "불타기·피라미딩(평단 상향)" in _suite_js
        and 'data-cal-macro-rx="fomc"' in _qh_js
        and 'data-cal-macro-rx="cpi"' in _qh_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v214] Phase 4 Upgrades (Track C & D: PC #dj-topnav Hover Prefetch, Fast Deep-Link Immediate Release + crypto-desk/pro-watchlist, Watchlist Full-Tab KRW Equiv, scanner_kb 5Y/10Y)
    _kb_py = (ROOT / "posting_bot" / "scanner_kb.py").read_text(encoding="utf-8")
    check(
        "v214 Phase 4 Upgrades (Topnav Prefetch + Fast Deep-Link Release + Watchlist Full-Tab KRW + KB 5Y/10Y)",
        '[data-tn-group="chart"]' in idx_html
        and '[data-tn-group="quant"]' in idx_html
        and "document.documentElement.classList.remove('dj-deeplink-loading')" in app_js
        and "'pro-watchlist', 'crypto-desk'" in app_js
        and "advKrwSub" in _pro_js
        and '"10년"' in _kb_py
        and "app.js?v=153" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v215] Phase 1 Remediation (P0-1/2 Strategy 3x3 OOS cfg & hoist + P0-3 Trader XSS + P0-4 Vault Raw-Code Purge + B1~B8 Backend OOM/IP/Zero-PII/Fail-Closed/HL k*/Briefing Guard/Pinned Reqs)
    _cfv_js = (DIST / "chart_formula_vault.js").read_text(encoding="utf-8")
    _ucd_py = (ROOT / "dajavata_backend" / "update_crypto_desk.py").read_text(encoding="utf-8")
    _gsp_py = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")
    _dma_py = (ROOT / "daily_market_analysis.py").read_text(encoding="utf-8")
    check(
        "v215 Phase 1 Remediation (Strategy 3x3 OOS/Hoist + Trader XSS + Formula Vault Purge + Backend OOM/IP/Zero-PII/Fail-Closed/HL k*/Briefing)",
        "function buildStrategyCfg(" in _tv2_js
        and "buildStrategyCfg({ slPct: slV, tpPct: tpV, evalStartIdx: oosStart })" in _tv2_js
        and "escTwHtml(calcRes.unitName" in tr_js
        and "escTwHtml(w)" in tr_js
        and "purgeHistory" in _cfv_js
        and "await init();" in _cfv_js
        and "_ANALYTICS_UV_SETS" in _main_py
        and 'if not os.getenv("RENDER"):' in _main_py
        and ('if os.getenv("TRUST_CLOUDFLARE_PROXY") == "1":' in _main_py or 'if os.getenv("TRUST_CLOUDFLARE_PROXY") == "1" or os.getenv("RENDER"):' in _main_py)
        and "def _norm_perp_sym(" in _main_py
        and "def _norm_perp_sym(" in _ucd_py
        and "_db_has_body" in _gsp_py
        and "upper_limit_alert.json" in _dma_py
        and "chart_tv_wave2_v193.js?v=31" in idx_html
        and "chart_formula_vault.js?v=24" in idx_html
        and "trader_room.js?v=92" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v216] Phase 2 Remediation (WS Throttle/Priority + Core SPA P1s + MultiChart Max/ESC + Replay/Blind + Formula O(N)/vwma/DoS + Stockbee/ZScore + ETF->XRay + Crypto/MN/NW + Trader/Pro/Suite/Scorecard)
    _sc_js = (DIST / "dajavata_scorecard.js").read_text(encoding="utf-8")
    _mn_js = (DIST / "market_note.js").read_text(encoding="utf-8")
    _nw_js = (DIST / "news_wire.js").read_text(encoding="utf-8")
    _cwp_js = (DIST / "chart_workspace_pro.js").read_text(encoding="utf-8")
    _wgu_js = (DIST / "workspace_global_ux.js").read_text(encoding="utf-8")
    _tvd_js = (DIST / "tv_right_dock_v190.js").read_text(encoding="utf-8")
    _cql2_js = (DIST / "chart_quant_lab_v2.js").read_text(encoding="utf-8")
    _cql3_js = (DIST / "chart_quant_lab_v3.js").read_text(encoding="utf-8")
    check(
        "v216 Phase 2 Remediation (WS Throttle/Priority + Core SPA + MultiChart Max/ESC + Formula 40x O(N)/vwma/IR DoS + ETF-XRay + Crypto/MN/NW + Trader/Pro/Suite/Scorecard)",
        "queueLiveQuoteUpsert(" in _wgu_js
        and "function consumerPriority(" in _wgu_js
        and "window.closeMobileSidebarDrawer = closeSidebar" in app_js
        and "_liveQuoteRefreshTimer" in _tvd_js
        and "mergeServerFirst" in ch_js
        and "getEffectiveTileHeight(" in _mc_js
        and ".tvp-modal-overlay" in cs_js
        and "MAX_IR_DEPTH = 96" in cfe_js
        and "posVolCnt" in cfe_js
        and "allEvents: events" in cql_js
        and "useRawVol" in _cql2_js
        and "_btV3WeakCache" in _cql3_js
        and "function openXrayWithHoldings(rawHoldings, labelOrOpts" in _suite_js
        and "hasCryptoAsset" in _suite_js
        and "upPx > 0 && gUsdt > 0 && usdtLive > 0" in _cd_js
        and "yoyNum(b) - yoyNum(a)" in _mn_js
        and "purchase order" in _nw_js
        and "_autoDetectEtfDelegated" in tr_js
        and "applySanitizedDb(" in tr_js
        and "c.startsWith('KRW-')" in _sc_js
        and "isBlindTime" in _cwp_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v217] Phase 3 Polish, AdSense/SEO/RSS Diet, Branded Offline SW & Split Quant Hub Payload Diet
    _rss_txt = (DIST / "rss.xml").read_text(encoding="utf-8")
    _priv_html = (DIST / "privacy.html").read_text(encoding="utf-8")
    _terms_html = (DIST / "terms.html").read_text(encoding="utf-8")
    _contact_html = (DIST / "contact.html").read_text(encoding="utf-8")
    _about_html = (DIST / "about.html").read_text(encoding="utf-8")
    _pub_py = (ROOT / "posting_bot" / "publisher.py").read_text(encoding="utf-8")
    _pro_css = (DIST / "dajavata_pro.css").read_text(encoding="utf-8")
    _tvp_js = (DIST / "chart_tv_power_v187.js").read_text(encoding="utf-8")
    _guide_cd = (DIST / "guide" / "crypto-desk.html").read_text(encoding="utf-8")
    check(
        "v217 Phase 3 Polish (AdSense/Guide/RSS Diet + SW Offline/LRU + Split Quant Hub + P2 Fixes)",
        len(_rss_txt.encode("utf-8")) < 80000
        and "adsbygoogle.js" not in _priv_html
        and "adsbygoogle.js" not in _terms_html
        and "adsbygoogle.js" not in _contact_html
        and 'href="/books/"' not in _about_html
        and "Hyperliquid" in _guide_cd
        and '"dajavata/dist/index.html"' in _pub_py
        and "SW_RUNTIME_CACHE" in sw_txt
        and "function buildOfflineResponse(" in sw_txt
        and "body.global-colors-theme .pro-pos" in _pro_css
        and "let _evRenderSeq = 0;" in _tvp_js
        and "America/New_York" in _tvp_js
        and "buildTimeIndexLookup(" in _tv2_js
        and "tv2-st-oos-grid" in _cwp_css
        and "basePreSurpFiltered" in _qh_js
        and "state._lastClusters = clustered" in _nw_js
        and "view === 'community-hub'" in app_js
        and "dajavata_scr_delta_v1" in tr_js
        and "up.includes('UPBIT')" in tr_js
        and "crypto24x7" in cs_js
        and "data/quant_hub_kr.json" in ch_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v218] Phase 4A Track B/C Core Pro Upgrades (6-Strategy Leaderboard, B&H + Wilson CI/Half-Kelly, Crypto vs BTC RS, MultiChart F/Arrows, OHLCV Legend, Dynamic 1R + 3-Tranche Ratios, Mobile WL Bottom Sheet, News Materiality Pills, Crypto Settle + Combo Strip)
    check(
        "v218 Phase 4A Track B/C Pro Upgrades (Leaderboard + B&H/Wilson/Kelly + Crypto BTC RS + MC Keys + OHLCV Legend + Dynamic 1R/Tranche + Mobile WL Sheet + News/Crypto Badges)",
        "tv2-st-leaderboard" in _tv2_js
        and "cql-bt-stat-conf-strip" in cql_js
        and "bhFinalPct" in cql_js
        and "BTC(KRW-BTC)" in _cql2_js
        and "setMaximizedSlot(" in _mc_js
        and "cwp-ohlcv-legend" in _cwp_js
        and "calc-use-live-equity" in tr_js
        and "TRANCHE_RATIO_MAP" in tr_js
        and "pro-wl-mob-sheet-ov" in _pro_js
        and "unifiedValKrw" in _pro_js
        and "nw-mat-pill" in _nw_js
        and "qhp-rev-fund-combo-strip" in _cd_js
        and "qhp-settle-tag" in _cd_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v219] Phase 4B Track A/B/C Advanced Upgrades (Pro Drawings Handle Drag + Complete Blind Drill + Yield Curve Regime->3-ETF + X-Ray Fee Toggle + K-Export Multi-Chart Handoff + DajavataUserUniverse + Offline Pill + Right Dock Alt+] & Memo Switcher)
    _qhp_js = (DIST / "quant_hub_pro_v169.js").read_text(encoding="utf-8")
    check(
        "v219 Phase 4B Advanced Upgrades (Pro Drag + Blind Drill + YC->ETF + XRay Fee + K-Export MC + UserUniverse + Net Pill + Dock Alt+]/Memo Switcher)",
        "_dragHandles" in _tv2_js
        and "tv2-btn-blind-drill" in _tv2_js
        and "qhp-yc-regime-etf-btn" in _qhp_js
        and "dj-xray-fee-toggle" in _suite_js
        and "data-mn-hs-mc" in _mn_js
        and "window.DajavataUserUniverse" in _wgu_js
        and "dj-net-status-pill" in _wgu_js
        and "tvd-memo-stock-sel" in _tvd_js
        and "e.key === ']'" in _tvd_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v220] Plan A SEO Crawl-Budget Optimization (robots.txt SPA query disallow + 0 un-nofollowed SPA links in static HTML + themes/index.html 244 long-tail nofollow)
    _robots_txt = (DIST / "robots.txt").read_text(encoding="utf-8")
    _themes_idx_html = (DIST / "themes" / "index.html").read_text(encoding="utf-8")
    _spg_py = (ROOT / "posting_bot" / "static_page_gen.py").read_text(encoding="utf-8")
    _spa_leak_re = re.compile(
        r"""<a\b[^>]*href=["'][^"']*\?view=(?:scanner|company-detail|trader|quant|market-note|news-wire|community|watchlist|screener|formula-vault)[^"']*["'][^>]*>""",
        re.I,
    )
    _spa_leaks = 0
    for _hf in DIST.rglob("*.html"):
        if _hf.name == "index.html" and _hf.parent == DIST:
            continue
        _ht = _hf.read_text(encoding="utf-8", errors="ignore")
        for _tag in _spa_leak_re.findall(_ht):
            if "nofollow" not in _tag.lower():
                _spa_leaks += 1
    _th_nf_cnt = len(re.findall(r'<a[^>]*href="/themes/theme-\d+"[^>]*nofollow', _themes_idx_html))
    check(
        "v220 Plan A SEO Crawl-Budget Optimization (robots.txt SPA Disallow + 0 SPA link leaks + themes/index long-tail nofollow)",
        "Disallow: /*?view=scanner" in _robots_txt
        and "Disallow: /*?view=company-detail" not in _robots_txt
        and _spa_leaks == 0
        and _th_nf_cnt >= 200
        and 'rel="nofollow"' in _spg_py
        and "rel='nofollow'" in _gsp_py,
    )

    # [v221] Lossless Pure Speed Package (Parallel LWC+Scanner Queue + Early Chart/Home Prefetch + 0-Dup theme_details/quant_hub_kr + Embedded Macro Snapshot + Upbit Parallel Daily)
    _mi_dist_obj = json.loads((DIST / "data" / "market_indices_cache.json").read_text(encoding="utf-8"))
    _mi_root_obj = json.loads((ROOT / "data" / "market_indices_cache.json").read_text(encoding="utf-8"))
    _mi_be_obj = json.loads((ROOT / "dajavata_backend" / "data" / "market_indices_cache.json").read_text(encoding="utf-8"))
    _uqh_be = (ROOT / "dajavata_backend" / "update_quant_hub.py").read_text(encoding="utf-8")
    _umi_be = (ROOT / "dajavata_backend" / "update_market_indices.py").read_text(encoding="utf-8")
    check(
        "v221 Lossless Speed Package (Parallel Scanner Queue + Early Prefetch + MacroEmbed + 0-Dup JSONs + Upbit Parallel Daily)",
        "_dajavataEarlyChartPrefetch" in idx_html
        and "_dajavataEarlyThemesPromise" in idx_html
        and "orderedBatch = window.LightweightCharts" in idx_html
        and 'dajavata_suite.css?v=15" media="print"' in idx_html
        and "_dajavataEarlyChartPrefetch" in cs_js
        and "window.dajavataGetThemeDetailsStore" in cs_js
        and "_dajavataQuantHubKrPromise" in cs_js
        and "_dajavataEarlyThemesPromise" in app_js
        and "getSharedMarketIndicesCache" in _wgu_js
        and "macro_next_events" in _wgu_js
        and "macro_snapshot" in _wgu_js
        and "_dajavataEarlyBriefingPromise" in ch_js
        and "_fetch_one_upbit_page" in main_py
        and "macro_next_events" in _uqh_be
        and "macro_next_events" in _umi_be
        and bool(_mi_dist_obj.get("macro_next_events"))
        and bool(_mi_root_obj.get("macro_next_events"))
        and bool(_mi_be_obj.get("macro_next_events"))
        and (_mi_dist_obj.get("macro_snapshot") or {}).get("spread_10y_2y") is not None
        and "dajavata-static-v255" in sw_txt,
    )

    # [v222] Universal Main Home & Chrome Wheel Forwarding (0 dead wheel zones on right rail, topnav, content-header, footer)
    check(
        "v222 Universal Main Home & Chrome Wheel Forwarding (main-home-dashboard + topnav/header/footer/rail)",
        "document.getElementById('main-home-dashboard')" in _tvd_js
        and "behavior: 'instant'" in _tvd_js
        and "'#default-view-container > .content-header'" in _tvd_js
        and "'footer.dajavata-global-footer'" in _tvd_js
        and "'#dj-topnav'" in _tvd_js
        and "tv_right_dock_v190.js?v=27" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v223] Audit-2 Option B Master (Wave 1 R01/R02/R03/B01 + Wave 2 D01/D02/D03/D04 + Wave 3 B02/B03/R04/M01/S02/S03/M02 + Wave 4 3 Upgrades)
    _learn_nf_leaks = 0
    for _lf in (DIST / "learning").glob("learn_*.html"):
        _lt = _lf.read_text(encoding="utf-8", errors="ignore")
        if re.search(r'<a class="app-open-link" href="/\?view=learning-detail&amp;id=[^"]+">', _lt):
            _learn_nf_leaks += 1
    check(
        "v223 Audit-2 Option B Master (Waves 1-4: 15 Fixes + 3 Upgrades)",
        "forceIntradayBase" in _tv2_js
        and "tv2-goto-bar-inp" in _tv2_js
        and ".cql-mtf-meta" in _tv2_js
        and "표본 부족" in _tv2_js
        and "tv2-st-ledger-wrap" in _tv2_js
        and "normLegendTimeKey" in _cwp_js
        and "cwp-data-status-chip" in _cwp_js
        and "cwp-renko-status-pill" in _cwp_js
        and "merged_v = max(prev_bar[\"volume\"], bar_obj[\"volume\"])" in main_py
        and "partialReason" in main_py
        and "if actual_gran != \"1mo\":" in main_py
        and "isShortSpan" in _qhp_js
        and "rawRf !== null" in _qhp_js
        and "qhp-etf-currency-notice" in _qhp_js
        and "US_EARLY_CLOSE_1PM_2026_2027" in ch_js
        and "uidSeed: `lockup-conf|" in _mn_js
        and "tr-calc-fee-rule-row" in tr_js
        and "mcLayout" in _pro_js
        and "_tSuffix" in cs_js
        and _learn_nf_leaks == 0
        and "dajavata-static-v255" in sw_txt,
    )

    # [v232] Final Full Master Audit & 10-Upgrade Package (53 Bug Fixes + UP-1..UP-10)
    _suite_js = read_text(DIST / "dajavata_suite.js")
    _cql_v2_js = read_text(DIST / "chart_quant_lab_v2.js")
    _cql_v3_js = read_text(DIST / "chart_quant_lab_v3.js")
    _mc_js = read_text(DIST / "chart_multichart.js")
    _cd_js = read_text(DIST / "crypto_desk_v170.js")
    _br_idx_html = read_text(DIST / "briefing" / "index.html")
    _hdrs_txt = read_text(DIST / "_headers")
    check(
        "v232 Final Full Master Package (53 Bugs + UP-1..UP-10: 0 no-undef, Pure-Py SMC, ETag, Duel % Axis, ProDraw Undo, Perm P-Val, X-Ray WL Sync)",
        "isUsMarketCode" not in cs_js
        and "saveXrayState" not in _suite_js
        and "dockState.calendarFilter" not in _tvd_js
        and "customTickers: finalPicked.map" in _pro_js
        and "cs-mc-bench-broadcast" in _mc_js
        and "getProDrawingsSummary" in _tv2_js
        and "undoLastProDrawing" in _tv2_js
        and "permBadgeHtml" in cql_js
        and "Math.exp(" in cql_js
        and "computeCalendarNakedPocs" in _cql_v2_js
        and "usedPillYs" in _cql_v3_js
        and "dj-xr-sync-wl-pos" in _suite_js
        and "qhp-fund-be24h" in _cd_js
        and "_admin_cms_preauth_guard" in main_py
        and "_encode_cached_json_payload" in main_py
        and "compute_hts_rsi" in main_py
        and "/*" in _hdrs_txt
        and "()" not in _br_idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v233] Pre-Audit Full Master Remediation & Upgrades (Waves 1-3: A01~A14 + U01~U10)
    _wf_txt = read_text(ROOT / ".github" / "workflows" / "update-data.yml")
    _pub_py = read_text(ROOT / "article_studio" / "publisher.py")
    _gsp_py = read_text(BACKEND / "generate_seo_pages.py")
    _mob_css = read_text(DIST / "mobile.css")
    _wux_js = read_text(DIST / "workspace_global_ux.js")
    check(
        "v233 Full Audit Remediation & Upgrades (A01~A14 + U01~U10: Causal Cross-Market, Unified Chart Cache, XIRR Guard, 0% Sort, SafeFrame CSP, 0-CLS Mobile, Focus Restore, Unified RSS, Handoff/ReviewQueue/Debrief)",
        ("getMarketSettleTs" in cs_js or "getMarketBarSettleTs" in cs_js)
        and "cs-duel-settle-badge" in cs_js
        and "cs-duel-cursor-prov" in cs_js
        and "cs-rprep-debrief-card" in cs_js
        and "_commit_chart_cache_entry" in main_py
        and "computeXirrWithMeta" in _qhp_js
        and "XIRR_UNAVAILABLE" in _qhp_js
        and "qhp-etf-audit-details" in _qhp_js
        and "finiteTotalRet" in _qhp_js
        and "https://*.safeframe.googlesyndication.com" in _hdrs_txt
        and "min-height: 100dvh;" in _mob_css
        and "_cmdkReturnFocusEl" in _pro_js
        and "val.trim() === ''" in app_js
        and "max_briefings: int = 5" in _pub_py
        and "brief_seen > 5" in _gsp_py
        and "START_SHA=" in _wf_txt
        and "git pull --rebase -X theirs" not in _wf_txt
        and "qh-data-status-pill" in qh_js
        and "saveHandoffContext" in _wux_js
        and "tvd-review-summary" in _tvd_js
        and "dajavata_review_ack_v1" in tr_js
        and "dajavata_replay_debrief_v1" in tr_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v234] Post-v233 Full Audit Remediation & Upgrades (B01~B26 + UP-01~UP-08)
    _mc_js = (DIST / "chart_multichart.js").read_text(encoding="utf-8")
    _mob_js = (DIST / "mobile_ux.js").read_text(encoding="utf-8")
    _comm_js = (DIST / "community_hub.js").read_text(encoding="utf-8")
    _cwp_js = (DIST / "chart_workspace_pro.js").read_text(encoding="utf-8")
    _cwp_css = (DIST / "chart_workspace_pro.css").read_text(encoding="utf-8")
    _tv2_js = (DIST / "chart_tv_wave2_v193.js").read_text(encoding="utf-8")
    _as_parser = (ROOT / "article_studio" / "parser.py").read_text(encoding="utf-8")
    _as_pub = (ROOT / "article_studio" / "publisher.py").read_text(encoding="utf-8")
    check(
        "v234 Master Audit Remediation & Upgrades (B01~B26 + UP-01~UP-08: Shared CausalClock 1W/1M/1Y, MultiChart Causal, Replay Audit Cut, SW Header ! Cache-Control, Speed Diet, Blind Mask, WCAG AA, Compare Basket)",
        "window.DajavataCausalClock" in cs_js
        and "getMarketBarSettleTs" in cs_js
        and "getMarketBarSettleTs" in _mc_js
        and "_rpCausalCmpRows" in cs_js
        and "fmtSaveCursorTs" in cs_js
        and "noopener,noreferrer" in cs_js
        and "! Cache-Control" in _hdrs_txt
        and "was_written" in main_py
        and "ipaddress.ip_address" in main_py
        and r"url\s*\(" in main_py
        and "is_relative_to" in _as_pub
        and ('".."' in _as_parser or "'..'" in _as_parser)
        and "_missingKrInFlight" in _comm_js
        and "<h2>다자바타 알파 라운지 & 집단지성 허브</h2>" in _comm_js
        and "isMobileOrTouch" in idx_html
        and "prefetchUrls" in idx_html
        and "dj-status-pill" in qh_js
        and "live_synced" in qh_js
        and "dj-ux-val-on" in app_js
        and "oled-black-theme" in app_js
        and "body.oled-black-theme:not(.light-theme) .tv2-drag-hud" in _cwp_css
        and "body.oled-black-theme:not(.light-theme) #formula-vault-container" in _cwp_css
        and ".sb-peer-chip.up b" in _cwp_css
        and "tv2-replay-blind" in _mob_js
        and "tv2-replay-blind" in _tvd_js
        and "ev.isEstimated === true" in _tvd_js
        and "dajavata:vault-restored" in _tvd_js
        and "dj_upbit_ws_cd_ts" in _wux_js
        and "captureCurrentViewForHandoff" in _wux_js
        and "cs-handoff-return-btn" in cs_js
        and "tw-debrief-archive" in tr_js
        and "v == null || v === ''" in tr_js
        and "if (document.hidden || !isScannerVisible()) return;" in _cwp_js
        and "/data/crypto_desk_cache.json" in sw_txt
        and "openMultiCompare: openMultiCmpModal" in _tv2_js
        and "pro-basket-bar" in _pro_js
        and "data-pro-basket-code" in _pro_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v235] Pure Stabilization Master Guard (Zero-New-Feature: S01~S26)
    _pro_css = (DIST / "dajavata_pro.css").read_text(encoding="utf-8")
    _mc_css = (DIST / "chart_multichart.css").read_text(encoding="utf-8")
    _suite_css = (DIST / "dajavata_suite.css").read_text(encoding="utf-8")
    _spg_py = (ROOT / "posting_bot" / "static_page_gen.py").read_text(encoding="utf-8")
    check(
        "v235 Pure Stabilization Master Guard (S01~S25: Dock Universe Fix, Screener MultiChart Obj Fix, Basket Races, Comm Dedup, Blind Leaks, Backend Cache/RAM/500/1M, Vault v3 7 Keys, Mobile Sidebar Z-Index, Light+Flip Index Cards)",
        "uni.codes.forEach" in _tvd_js
        and "isBlindWatch" in _tvd_js
        and "refreshIfOpen(['watch', 'gauge', 'alerts', 'notes'])" in _tvd_js
        and "selectedScrCodes.entries()" in _pro_js
        and "_clearScreenerSelection" in _pro_js
        and "proState._renderSeq" in _pro_js
        and "_commLoadPromise" in _comm_js
        and "skipUrlSync: true" in _tv2_js
        and "if (!state.blindPrep || !isScannerVisible())" in _tv2_js
        and "tv2-replay-blind" in cs_js
        and "dajavata_workspace_prefs_v1" in app_js
        and "dajavata_workspace_ux_v1" not in app_js
        and "dajavata_tv2_prodraw_v1" in tr_js
        and "dajavata_tv2_vp_v1" in tr_js
        and "so.fill.upColor" in tr_js
        and "fromAction" in _wux_js
        and "if (document.hidden || !isScannerVisible()) return;" in cs_js
        and "if (!container || container.style.display === 'none') return;" in qh_js
        and "is_crypto_brief" in main_py
        and "_live_fundamentals_cache" not in main_py
        and "requests.RequestException, ET.ParseError" in main_py
        and "_retry_after_lk" in main_py
        and 'period_clean == "1M"' in main_py
        and "max_briefing_items: int = 5" in _spg_py
        and "body.oled-black-theme:not(.light-theme) .pro-scr-delta-bar" in _pro_css
        and "body.light-theme.global-colors-theme .mh-idx-chg.up { color: #047857 !important; }" in _ch_css
        and "z-index: 1800 !important;" in _mob_css
        and "body.global-colors-theme .cs-mc-tile-chg.pos" in _mc_css
        and "body.light-theme .dj-mret-empty { background: #f8fafc; color: #64748b; }" in _suite_css
        and "Broken sitemap target (404)" in _wf_txt
        and ("git reset -q HEAD --" in _wf_txt or "/tmp/pipeline_out" in _wf_txt)
        and "dajavata-static-v255" in sw_txt,
    )

    # [v236] Crosshair Sync & Oscillator Stability Pass (C01~C04)
    check(
        "v236 Crosshair Sync & Oscillator Stability Guard (C01~C04: Weinstein benchEntry.map fix, V1/V2/V3 recompute isolation, V2 sibling hover sync, CFS/Scanner/MultiChart/WorkspacePro time-key & blind masking)",
        "benchEntry.get(" not in cql2_js
        and "const benchMap = benchEntry instanceof Map ? benchEntry : benchEntry.map;" in cql2_js
        and "const safeCalc = (key, fn) => {" in cql2_js
        and "function positionAndShowOscTip(" in cql2_js
        and "applySyncedCrosshairToOscs(o.id, relIdx, mx);" in cql2_js
        and "canvas[data-v2-osc]" not in cql2_js
        and "const safeV3 = (key, fn) => {" in cql3_js
        and "Causal <= fallback for higher-TF MTF" in cfs_js
        and "const normKey = (t) => {" in mc_js
        and "syncTileCrosshair(sib, null, sib.chart);" in mc_js
        and "const targetK = normLegendTimeKey(barTime);" in _cwp_js
        and "let matchedMainTime = tVal;" in cs_js
        and "dajavata-static-v255" in sw_txt,
    )


    # [v237] Post-v236 Deep Pure Stabilization Pass (R01~R28)
    _as_pub_py = (ROOT / "article_studio" / "publisher.py").read_text(encoding="utf-8")
    _as_par_py = (ROOT / "article_studio" / "parser.py").read_text(encoding="utf-8")
    _pb_pub_py = (ROOT / "posting_bot" / "publisher.py").read_text(encoding="utf-8")
    _umi_py = (ROOT / "dajavata_backend" / "update_market_indices.py").read_text(encoding="utf-8")
    _uqh_py = (ROOT / "dajavata_backend" / "update_quant_hub.py").read_text(encoding="utf-8")
    _umn_py = (ROOT / "dajavata_backend" / "update_market_note.py").read_text(encoding="utf-8")
    _ucd_py = (ROOT / "dajavata_backend" / "update_crypto_desk.py").read_text(encoding="utf-8")
    _unw_py = (ROOT / "dajavata_backend" / "update_news_wire.py").read_text(encoding="utf-8")
    _gsp_py = (ROOT / "dajavata_backend" / "generate_seo_pages.py").read_text(encoding="utf-8")
    _dmr_wf = (ROOT / ".github" / "workflows" / "daily-market-report.yml").read_text(encoding="utf-8")
    _nw_js = (DIST / "news_wire.js").read_text(encoding="utf-8")
    check(
        "v237 Deep Pure Stabilization Guard (R01~R28: CI Rebase/Holiday, Studio Import/XSS, Alt-Series Markers, US Index/CSV Classifier, 2027 FOMC/CPI/KRX Rollover, Blind 5-Modal Mask, Cal Dedup, Live FX & Mirror Parity)",
        'if [ "$REMOTE_SHA" != "${START_SHA:-}" ]' in _wf_txt
        and "2027-05-03" in _dmr_wf
        and "2027-07-19" in _dmr_wf
        and "if _THIS_STUDIO_DIR not in sys.path:" in _as_pub_py
        and 'replace("</", "<\\\\/")' in _as_pub_py
        and r"<\s*/?\s*script" in _as_par_py
        and "if _art_dir not in sys.path:" in _pb_pub_py
        and "/?view=" not in _spg_py.split("def build_llms_txt")[1].split("def ")[0]
        and "2027-05-03" in main_py
        and "2027-07-19" in main_py
        and "now_t - 180.0" in main_py
        and "now_ts - float(_qh_ttl)" in main_py
        and "def _col_mean(" in main_py
        and "2027-05-03" in _umi_py
        and 'payload["krx_bizdate"] = brief_ymd' in _umi_py
        and "2027-11-17" in _uqh_py
        and "2027-10-27" not in _uqh_py
        and "2027-12-08" not in _uqh_py
        and "2027-02-11" in _uqh_py
        and "2027-10-14" in _uqh_py
        and "ipoTotalAll" in _uqh_py
        and "deduped_economic_stage1" in _uqh_py
        and 'cur_vix["ratio"] = _ratio' in _umn_py
        and "DefaultCookiePolicy(allowed_domains=[])" in _ucd_py
        and "DefaultCookiePolicy(allowed_domains=[])" in _unw_py
        and "format_datetime(" in _gsp_py
        and "getChartType: () => ws.chartType || 'candle'" in _cwp_js
        and "wsChartType === 'bar'" in cs_js
        and "getSelectedCode()" in cs_js
        and "DajavataSuite.getLiveUsdKrw" in cs_js
        and "window.dajavataFormatAssetPrice(m.price" in cs_js
        and "window.dajavataIsUsStock = function (stockOrCode, marketHint)" in app_js
        and "#main-home-dashboard .mh-idx-top-grid" in app_js
        and "market = 'UPBIT KRW';" in tr_js
        and "2026 거래세 유형" not in tr_js
        and "#mh-treemap-search'" in _comm_js
        and "getElementById('formula-vault-container')" in _comm_js
        and "2027-05-03" in _comm_js
        and "supertrend: 'top5'" in mc_js
        and "volsr: 'vsr'" in _pro_js
        and "isBlindZoom" in cql_js
        and "isBlindTm" in cql_js
        and "isBlindBt" in cql_js
        and "_isBlindCons" in cql_js
        and "tv2-replay-blind" in _tv2_js
        and "v === 'crypto-desk'" in qh_js
        and "dajavata:trader-db-updated" in _nw_js
        and (ROOT / "update_quant_hub.py").read_bytes() == (ROOT / "dajavata_backend" / "update_quant_hub.py").read_bytes()
        and (ROOT / "update_market_note.py").read_bytes() == (ROOT / "dajavata_backend" / "update_market_note.py").read_bytes()
        and (ROOT / "update_news_wire.py").read_bytes() == (ROOT / "dajavata_backend" / "update_news_wire.py").read_bytes()
        and "dajavata-static-v255" in sw_txt,
    )


    # [v238] TV-10 Hover Preview Honest Auto-Scaled 3-Day Fallback + Async 60-Day Real Daily Sparkline
    check(
        "v238 TV-10 Hover Preview 60-Day Real Sparkline & Honest Auto-Scaled 3-Day Fallback (0 ceiling clip, 0 upward bias, LRU cache, AbortController, Blind Replay guard)",
        "const HOVER_SPARK_BARS = 60;" in _tvd_js
        and "function buildHonestFallbackSeries(" in _tvd_js
        and "function renderSparkBoxHtml(" in _tvd_js
        and "function cancelHoverSparkFetch(" in _tvd_js
        and "tv2-replay-blind" in _tvd_js
        and "Math.max(4, Math.min(32, 20 -" not in _tvd_js
        and ".tvp-hp-spark-meta" in _cwp_css
        and "body.light-theme .tvp-hp-spark-lbl" in _cwp_css
        and "tv_right_dock_v190.js?v=27" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )


    # [v239] Post-v238 5-Track Deep Pure Stabilization Pass (F01~F34)
    _ut_py = (ROOT / "dajavata_backend" / "update_themes.py").read_text(encoding="utf-8")
    _qg_py = (ROOT / "tests" / "quality_gate.py").read_text(encoding="utf-8")
    _qhp_js = (DIST / "quant_hub_pro_v169.js").read_text(encoding="utf-8")
    _cd_js = (DIST / "crypto_desk_v170.js").read_text(encoding="utf-8")
    _mn_js = (DIST / "market_note.js").read_text(encoding="utf-8")
    _suite_js = (DIST / "dajavata_suite.js").read_text(encoding="utf-8")
    _tvl_js = (DIST / "chart_tv_legends.js").read_text(encoding="utf-8")
    _st_css = (DIST / "style.css").read_text(encoding="utf-8")
    check(
        "v239 Deep Pure Stabilization Guard (F01~F34: Non-US Yahoo TZ, XSS Leading-0/EOF, Screener Sparkline, ActiveTF Cache, Replay PickStart, Crypto Calc, CSSOM Light Badges, Render /tmp Cache, Split MTF Lines, Blind 8-Path, Precision, Invert-Y, QualityGate Ruff)",
        "def _resolve_yahoo_bar_tz(" in main_py
        and "def _to_yahoo_symbol(" in main_py
        and "&#[xX]0*([0-9a-fA-F]+);?" in main_py
        and "[^>]*(?:>|$)" in main_py
        and "dajavata_all_stocks_raw.json" in main_py
        and 'data["periodFallback"] = True' in main_py
        and "import sys" in _pb_pub_py
        and "math.isfinite(current_price_f)" in _ut_py
        and "ipoTotalAll" in _uqh_py and '== 5265 and (prev_mf.get("ipoTotalAll")' not in _uqh_py
        and 'str(ROOT / "posting_bot")' in _qg_py
        and 'data-scr-spark="3d"' in _pro_js
        and "const tf = st && (st.activeTimeframe || st.timeframe);" in _tvd_js
        and "intensity > 0.65 ? '#ffffff' : '#0f172a'" in _tvd_js
        and "김프 ${meta.kimp" not in _tvd_js
        and "assetType: isCrypto ? 'crypto_krw'" in app_js
        and "sb-verdict-neutral" in app_js
        and "sb-verdict-neutral" in _st_css
        and "dajavata:split-chart-type-changed" in _cwp_js
        and "const lineHost = state._cwpSplitAltSeries || state.splitMtfSeries;" in cs_js
        and "_skipSplitBC" in cs_js
        and "isBlindRep" in cs_js
        and "const _minBoxPx =" in cs_js
        and "function isSeriesYInverted(" in cql_js
        and "_isBlindCsv" in cql_js
        and "_v2YSign" in cql2_js
        and "isBlindV3" in cql3_js
        and "#cs-shortcuts-modal-overlay" in cfs_js
        and "mcTimeKey" in mc_js
        and "upperResets" in _tvl_js
        and "Array.isArray(lastVix) ? lastVix[1]" in _wux_js
        and "isGlSpark" in _mn_js
        and "isGlYc" in _qhp_js
        and "ChartScanner.openStock" not in _cd_js
        and "ChartScanner.openStock" not in qh_js
        and 'value="1260"' in _suite_js
        and "#stock-briefing-modal-overlay.active" in _nw_js
        and (ROOT / "update_quant_hub.py").read_bytes() == (ROOT / "dajavata_backend" / "update_quant_hub.py").read_bytes()
        and "dajavata-static-v255" in sw_txt,
    )

    _umi_py = read_text(BACKEND / "update_market_indices.py")
    _gsp_py = read_text(BACKEND / "generate_seo_pages.py")
    _spg_py = read_text(ROOT / "posting_bot" / "static_page_gen.py")
    _gitu_py = read_text(ROOT / "posting_bot" / "git_utils.py")
    _aspub_py = read_text(ROOT / "article_studio" / "publisher.py")
    _tvp_js = read_text(DIST / "chart_tv_power_v187.js")
    _tvw2_js = read_text(DIST / "chart_tv_wave2_v193.js")
    check(
        "v240 Master Audit Remediation & Zero-Slowdown Upgrades (D01~D25 + UP-01~UP-10: 2027 krx_bizdate Fix, Price-Scale Overlay Sync, Blind V1/V2/CFS, Low-Px Crypto Precision, Ratio Wave2, Calc Handoff/Short/CSV, WS Kimp Sync, Render RAM/Pre-Encode, 10 Upgrades)",
        'for _mk in ("macro_next_events", "macro_snapshot"):' in _umi_py
        and "tz_meta: Optional[dict] = None" in main_py
        and "_ANALYTICS_UV_SETS.clear()" in main_py
        and 'enc_th = _themes_response_cache.get("encoded")' in main_py
        and 'enc_hm = _heatmap_live_cache.get("encoded")' in main_py
        and 'enc_map = _quant_hub_live_cache.setdefault("encoded", {})' in main_py
        and '"2027-12-15"' in _uqh_py
        and "def _inline_spark_svg(" in _gsp_py
        and "/guide/market-note" not in _spg_py
        and "AUTHORIZATION:" in _gitu_py
        and "_art_img_url" in _aspub_py and "is_dead_local" in _aspub_py
        and "dajavata:price-scale-changed" in _cwp_js
        and "const useHollow = isHollow && ws.chartType !== 'bar';" in _cwp_js
        and "dajavata:price-scale-changed" in _tvp_js and "dajavata:compare-updated" in _tvp_js
        and "dajavata:price-scale-changed" in _tvw2_js and 'data-tv2-act="calc1r"' in _tvw2_js and "tv2-st-calc-btn" in _tvw2_js
        and "tvd-al-sort-prox" in _tvd_js and "dajavata:alerts-changed" in _tvd_js
        and "cs-mc-btn-chg-sort" in mc_js
        and "pro-scr-share-url" in _pro_js and "pro-scr-top3-xray" in _pro_js and "rThesisPx" in _pro_js
        and "data-qhp-calc-coin" in _cd_js and "const liveUp =" in _cd_js
        and "earnD7Details" in ch_js
        and "data-mn-export-xray" in _mn_js
        and "dajavata:stock-notes-updated" in app_js and "source: 'book-checklist'" in app_js
        and "let isHandoffActive =" in tr_js and "heatBreakdown" in tr_js and "idxCompliance" in tr_js and "roundCsvPx" in tr_js
        and "getCausalAtr14" in cs_js and "dajavata:price-scale-changed" in cs_js
        and "__cqlV1BlindBound" in cql_js and "getUTCFullYear()" in cql_js
        and "__cqlV2BlindBound" in cql2_js
        and "dajavata:blind-changed" in cfs_js
        and "dajavata-static-v255" in sw_txt,
    )

    # [v240.1] Main Home Index Sparkline Monotonic Freshness Guard (blocks late static/GitHub-Raw snapshot from rolling back live US/KR intraday curves + 4500ms warming TTL)
    check(
        "v240.1 Main Home Index Sparkline Monotonic Freshness Guard (seriesTs & updated_at rollback shield + 4500ms warming TTL)",
        "function parseSnapshotEpochMs(" in ch_js
        and "_indicesLiveLocked: false" in ch_js
        and "liveLastTs < curLastTs" in ch_js
        and "incomingMs < currentMs" in ch_js
        and "wasWarming ? Math.min(ttlMs, 4500) : ttlMs" in app_js
        and "const isOlderWarming =" in app_js
        and "community_hub.js?v=113" in idx_html
        and "app.js?v=153" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v241] Full Audit Remediation & Zero-Slowdown Upgrades (V01~V30 + 3-A CORS Proxy Removal + UP241-01~UP241-10)
    _hdr_txt = read_text(DIST / "_headers")
    _mc_cal_py = read_text(BACKEND / "market_calendar.py")
    _tr_css = read_text(DIST / "trader_room.css")
    _mob_css = read_text(DIST / "mobile.css")
    _cwp_css = read_text(DIST / "chart_workspace_pro.css")
    _vis_js = read_text(DIST / "dajavata_visual_v157.js")
    check(
        "v241 Full Audit Remediation & Zero-Slowdown Upgrades (V01~V30 + 3-A CORS Proxy Removal + UP241-01~UP241-10)",
        "def is_krx_trading_day(" in _mc_cal_py
        and "localDateTimeTz" in main_py
        and 'dajavata_raw_{raw_filename}' in main_py
        and "def _inline_rrg_mini_svg(" in _gsp_py
        and "allorigins.win" not in _hdr_txt
        and "codetabs.com" not in _hdr_txt
        and "allorigins.win" not in app_js
        and "codetabs.com" not in app_js
        and (ROOT / "update_market_note.py").read_bytes() == (BACKEND / "update_market_note.py").read_bytes()
        and "dajavataMergeQuantSlices" in ch_js
        and "dajavataMergeQuantSlices" in _pro_js
        and "dajavataMergeQuantSlices" in _suite_js
        and "mergeSharedMarketIndicesSafely" in _wux_js
        and "q.current_price" in _cwp_js
        and "ATR(14)" in _cwp_js
        and "getPriceMagnetClusters" in cql_js
        and "tvd-price-magnet-ladder" in _tvd_js
        and "cs-dsb-snap-atr" in cs_js
        and "cs-rprep-mfe-strip" in cs_js
        and "upcomingEstimated" in cs_js
        and "upcomingEstimated" in app_js
        and "upcomingEstimated" in qh_js
        and "upcomingEstimated" in _suite_js
        and "parseRiskCapVal" in tr_js
        and "tw-guardrail-4light" in tr_js
        and "btn-guardrail-half-r" in tr_js
        and "refreshMcSignalRadar" in mc_js
        and "cs-mc-xhair-delta" in mc_js
        and "pro-wl-catalyst-radar" in _pro_js
        and "pro-scr-toggle-leader" in _pro_js
        and "nw-watch-digest-bar" in _nw_js
        and "dajavata:alerts-changed" in _cd_js
        and "dajavata:blind-changed" in cql3_js
        and "dajavata:xray-updated" in _suite_js
        and "dajavataFormatAssetPrice" in _vis_js
        and "body.global-colors-theme .tw-cal-stat-pill.pos" in _tr_css
        and "#dajavata-lazy-err-toast" in _mob_css
        and "var(--tvp-buy" in _cwp_css
        and "chart_workspace_pro.css?v=208" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "trader_room.js?v=92" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v242] Pure Stabilization Audit Remediation (S01~S36 — 7 P0 + 17 P1 + 12 P2)
    _v242_umi = read_text(BACKEND / "update_market_indices.py")
    _v242_pub = read_text(ROOT / "article_studio" / "publisher.py")
    _v242_wf = read_text(WORKFLOW)
    _v242_ctl = read_text(DIST / "chart_tv_legends.js")
    _v242_ctp = read_text(DIST / "chart_tv_power_v187.js")
    _v242_ctw = read_text(DIST / "chart_tv_wave2_v193.js")
    _v242_cfs = read_text(DIST / "chart_formula_studio.js")
    _v242_qhp = read_text(DIST / "quant_hub_pro_v169.js")
    _v242_mn = read_text(DIST / "market_note.js")
    _v242_mccss = read_text(DIST / "chart_multichart.css")
    check(
        "v242 Pure Stabilization Master Guard (S01~S36)",
        # S01 & S09: generate_seo_pages load_json default arg + actual days[].themes dict RRG sparkline
        "def load_json(path: Path, default=None):" in _gsp_py
        and 'isinstance(_day.get("themes"), dict)' in _gsp_py
        # S02 & S03: lockup_schedule + upcomingEstimated in Trader Room & Pro Watchlist
        and "mn.lockup_schedule || mn.lockup" in tr_js
        and "getCombinedLockupEntries" in _pro_js
        # S04: UpbitWsHub & DajavataLiveQuotes .source persistence
        and "source: 'upbit-ws'" in _wux_js
        and "source: best.source || extra.source || hmNorm.source || null" in app_js
        # S05: Quant Hub split KR+US deep merge
        and "_curQh.rising.kr && _curQh.rising.us" in ch_js
        and "dajavataMergeQuantSlices" in qh_js
        # S06: Cold Screener hydration + guru object + 0% Number.isFinite
        and "Number.isFinite(Number(st.day1))" in _pro_js
        and "await ensureIntelCaches({ need: _needScrIntel })" in _pro_js
        # S07: Multi-Chart slotIdx/tileEl + cross-tile syncTileCrosshair
        and "slotIdx," in mc_js
        and "syncTileCrosshair(sib, best.time, sib.chart)" in mc_js
        # S08: Direct Render origin ignores spoofable CF-Connecting-IP without explicit TRUST_CLOUDFLARE_PROXY=1
        and 'if os.getenv("TRUST_CLOUDFLARE_PROXY") == "1":' in main_py
        and 'or os.getenv("RENDER"):' not in main_py
        # S10: KRX index alias KR routing & localDateTimeTz === 'KST' pass-through
        and "KOSPI" in app_js
        and "const _isKstBar = String((metaExtra && metaExtra.localDateTimeTz)" in cs_js
        and "raw && String(raw.localDateTimeTz || '').toUpperCase() === 'KST'" in mc_js
        # S11: update-data.yml clean origin/main rebase & pipeline_out restore
        and "/tmp/pipeline_out" in _v242_wf
        # S12 & S26: article_studio/publisher.py rebase --abort & JSON-LD date (0 st_mtime)
        and "gp.stat().st_mtime" not in _v242_pub
        and _v242_pub.count('["rebase", "--abort"]') >= 4
        # S13: 2027-01-04 KRX open stale prior-session sparkline guard
        and "_naverKstDate" in main_py
        and "_naverKstDate" in _v242_umi
        # S14: _RAW_JSON_ETAG_CACHE tombstone pop & thread-unique tmp
        and "_RAW_JSON_ETAG_CACHE.pop(key, None)" in main_py
        and "threading.get_ident()" in main_py
        # S15: Price Magnet active-toggle & 4 exact Quant Lab schemas
        and "lastLowAvwap" in cql_js
        and "activeRes" in cql_js
        and "prevDay" in cql_js
        # S16: addHorizontalLevel options unwrap + clean signature + Ratio guard
        and "addHorizontalLevel(px, '', '#38bdf8')" in _v242_ctw
        # S17: Data Window atrPct null guard & tr >= 0
        and "atrPct != null" in _cwp_js
        # S18: ATR / R-Multiple snap Ratio guard & stop validation
        and "raw.stopPrice = persistedStop;" in cs_js
        # S19: Chart Events merges calendar.months buckets
        and "calendar.months" in _v242_ctp
        # S20: Crypto Desk gross kimp & 0% fee & live revFundComboHtml refresh
        and "function getGrossKimpVal(" in _cd_js
        and "function buildRevFundComboHtml(" in _cd_js
        # S21: KR Quant Hub rejects warming=true & preserves estimated lockups
        and "d1.warming === true" in qh_js
        # S22: Risk cap parseRiskCapVal on asset tab switch & lazy scanner await
        and "ensureChartScannerLoaded" in _pro_js
        # S23: Blind Replay leak guards across Dock, Formula Studio, Debrief & Journal
        and "tv2-replay-blind" in _tvd_js
        and "dajavata:blind-changed" in _v242_cfs
        # S24: Light/Dark/OLED semantic styling on Magnet, Catalyst, Coin actions, Radar
        and ".tvd-price-magnet-ladder" in _cwp_css
        and ".cs-mc-sig-radar" in _v242_mccss
        # S25: Holiday-aware get_effective_kst_slot
        and "_KRX_HOLIDAYS_2026_2027" in main_py
        # S27: Reset Calculator clears handoff state
        and "isHandoffActive = false" in tr_js
        # S28: Main Home Heat unset usdAccountBalance defaults to 10000
        and "10000" in ch_js
        # S29: MacroEventReactions never constructs calendar skeleton without months
        and "state.lastCache.calendar && state.lastCache.calendar.months" in _v242_qhp
        # S30: Market Note forwards force & resets liveSyncDone on warming
        and "state.liveSyncDone = !hmIsWarming" in _v242_mn
        # S31: Screener view aria-selected & filter signature
        and "aria-selected" in _pro_js
        # S32: Global Color Flip parity on Replay Deck, Formula Studio & Trader Room badges
        and "body.global-colors-theme .tw-badge-long" in _tr_css
        and "dajavata:candle-colors-changed" in _v242_cfs
        # S33: OLED #000000 canvas parity on Fan Chart, WT/QQE & Multi-Chart PNG
        and "oled-black-theme" in _v242_ctl
        and "oled-black-theme" in mc_js
        and "oled-black-theme" in cql_js
        # S34: X-Ray weight normalization & mobile toast clearance
        and "normalizeWeightsTo100" in _suite_js
        and "#tw-trader-toast" in _mob_css
        # S35: Split MTF / Crypto Blind masks & ratioPct fallback
        and "ratioPct" in _tvd_js
        # S36: Ratio Mode clears drawing bar & Osc Zoom bounds clamped dynamically
        and "clampOzBounds" in _v242_cfs
        # Cache busters & SW
        and "app.js?v=153" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "chart_quant_lab.js?v=84" in idx_html
        and "dajavata_pro.js?v=80" in idx_html
        and "chart_workspace_pro.css?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v243] Pure Stabilization Master Guard (Z01~Z31 — 0 P0, 18 P1 + 13 P2, 0 new features)
    _v243_mic = read_text(BACKEND / "market_indices_core.py")
    _v243_ict = read_text(ROOT / "posting_bot" / "ict_engine.py")
    _v243_cg = read_text(ROOT / "posting_bot" / "chart_gen.py")
    _v243_wr = read_text(ROOT / "posting_bot" / "writer.py")
    _v243_ch_css = read_text(DIST / "community_hub.css")
    _v243_st_css = read_text(DIST / "style.css")
    check(
        "v243 Pure Stabilization Master Guard (Z01~Z31)",
        # Z01: Multi-Chart canonical TF map for causal cross-market compare
        "dayCandle: '1D', weekCandle: '1W', monthCandle: '1M', yearCandle: '1Y'" in mc_js
        # Z02: US intraday Ratio Mode TZ offset & localDateTimeTz forwarding
        and "localDateTimeTz: (data && data.localDateTimeTz)" in cs_js
        and "const _cmpTzOffMs =" in _cwp_js
        # Z03: Ratio Mode state transition event fixing eager/lazy FIFO listener race
        and "dajavata:ratio-mode-changed" in _cwp_js
        and "dajavata:ratio-mode-changed" in _tvd_js
        # Z04: Case-sensitive 1M vs 1m (4 sites)
        and "/^\\d+[mhH]$/.test(tfCode)" in cql_js
        and "/^(?:1M|month|monthCandle)$/.test(curTfStr)" in cql_js
        and "/^(?:\\d+[mhH]|minute\\d*)$/.test(tfStrTpo)" in cql2_js
        # Z05: Ratio Mode guard on drawing overlay mousedown & #cs-dsb-send-calc
        and "비율(Ratio) 비교 모드에서는 차트 작도/선택이 잠겨 있습니다." in cs_js
        # Z06: Price-alert Blind/Replay/Ratio guards (addPriceAlert, checkLocalPriceAlerts, openLocalAlertsModal)
        and "const canAddAl = !!(st && !isBlindAl && !state.replayMode && !isRatioAl);" in cs_js
        # Z07: ChartQuantLab.sendToRiskCalculator Blind & Ratio guard
        and "const _cqlNotify = (msg) => {" in cql_js
        # Z08: Multi-Tab Strip Blind persistence & unmask guard
        and "🙈 자산 A (블라인드)" in _cwp_js
        # Z09: Split MTF new chart hides timeScale/crosshair date during Blind Replay
        and "visible: !isBlindSplit" in cs_js
        and "visible: !isBlindRsi" in cs_js
        # Z10: Right Dock Alerts refreshes on non-blind replay transitions
        and "_lastDockReplayActive" in _tvd_js
        # Z11: Watchlist & Routine Desk on-demand quant_hub_calendar.json hydration
        and "needList.includes('calendar')" in _pro_js
        and "data/quant_hub_calendar.json?t=${cb}" in _suite_js
        # Z12: Split cache fallback early-return & promise-poisoning fixes
        and "if (shared.rising[reqMktKey] && (!reqNeedCal || sharedHasCal))" in qh_js
        and "window._dajavataQuantHubPromise = null;" in ch_js
        and "themeDetailsStorePromise = null;" in app_js
        # Z13: Mobile floating toasts clear translateX(-50%)
        and "transform: none !important;" in _mob_css
        # Z14: Main Home manual refresh never force-applies stale warming seed
        and "{ force: !!forceFetch && !isWarmingSeed }" in ch_js
        # Z15: Crypto Desk onlyRevFundCombo uses gross kimp & removes empty strip
        and "const kp = getGrossKimpVal(kr);" in _cd_js
        and "oldStrip.remove();" in _cd_js
        # Z16: market_indices_core DST rebase validates both endpoints
        and "and cand_s0 - 600 <= pts_pair[-1][0] <= cand_s1 + 600" in _v243_mic
        # Z17: Lagging prior-day Naver intraday chart rejected on new KRX open
        and "_chart_is_prior" in main_py
        and "_chart_is_prior" in _v242_umi
        # Z18: update-data.yml replay_on_origin_main without clobbering briefing_archive.json
        and "replay_on_origin_main()" in _v242_wf
        and "/tmp/pipeline_out/briefing_archive.json" not in _v242_wf
        # Z19 & Z20: Event markers merge months[ym].splits & Y-axis alerts blindPrep guard
        and "mObj.splits" in _v242_ctp
        and "canUseYAxisAlerts()" in _v242_ctp
        # Z21: Wave2 & MultiChart guaranteed toast feedback (0 window.showToast dead calls)
        and "function mcToast(msg)" in mc_js
        and "window.showToast(" not in mc_js
        # Z22: Formula Studio Ratio hover & Blind PNG date mask
        and "isBlindSum ? `Bar #${lastIdxHit + 1}`" in _v242_cfs
        # Z23: False-positive completion guard on addHorizontalLevel/addPriceAlert
        and "addHorizontalLevel(px, lbl) !== false" in _tvd_js
        and "plottedCnt" in cql_js
        # Z24 & Z28: Light theme WCAG AA contrast tokens & modal #f8fafc override
        and "tvd-al-imminent" in _cwp_css
        and "body.light-theme .cs-mc-xhair-delta" in _v242_mccss
        and 'body.light-theme .al-modal-body div[style*="#f8fafc"]' in _v243_ch_css
        and "body.light-theme #sb-m-trval" in _v243_st_css
        # Z25: ICT table compares causally against refZonePx in Bar Replay
        and "const refZonePx =" in cs_js
        # Z26: Trader Room 1R guardrail lazy cache hydration
        and "_twMnHydrating" in tr_js
        # Z27: Stock Briefing fallback KRW-* crypto branch
        and "업비트 원화 일별 시세·거래량 추이" in app_js
        # Z29 & Z30: posting_bot multi-asset precision & context payload keys
        and "def _round_px(" in _v243_ict
        and "def _fmt_px(" in _v243_cg
        and '"v3_ai_pack"' in _v243_wr
        and '"crypto_desk_snapshot"' in _v243_wr
        # Z31: USDKRW series list copied before terminal mutation
        and 'fx_obj["series"] = list(fx_obj["series"])' in main_py
        # Cache busters & SW v251
        and "app.js?v=153" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "mobile.css?v=28" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v244] Trend-Based Fibonacci Extension & Drawing Canvas Y-Axis Sync Stabilization
    check(
        "v244 Trend-Based Fibonacci Extension & Drawing Canvas Y-Axis Sync Stabilization",
        "const FIB_EXT_LEVELS = [" in cs_js
        and "function computeFibExtensionLevels(" in cs_js
        and "function schedulePostAutoscaleRedraw()" in cs_js
        and "schedulePostAutoscaleRedraw();" in cs_js
        and "let psDragging = false;" in cs_js
        and "overlay.addEventListener('wheel'," in cs_js
        and "labels: ['시작(1)', '추세끝(2)', '되돌림(3)']" in cs_js
        and "selectTool('cursor');" in cs_js
        and "considerVertex(s.points[k].x, s.points[k].y, 'pt', k);" in cs_js
        and "dragSelectedInfo.mode === 'pt'" in cs_js
        and "추세 기반 피보나치 확장 (3핸들)" in cs_js
        and ".customColor = true;" in cs_js
        and "fib_extension: '추세 기반 피보나치 확장'" in _cwp_js
        and "const shouldSyncLog = !opts || opts.syncLogChk !== false;" in _cwp_js
        and "chart_scanner.js?v=175" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v245] Trend-Based Fibonacci Extension 15-Defect Audit Remediation & Direct Handle Editing (P1-01..P1-08, P2-01..P2-07)
    _v245_cs_css = read_text(DIST / "chart_scanner.css")
    check(
        "v245 Trend-Based Fibonacci Extension 15-Defect Audit Remediation & Direct Handle Editing",
        "function ensureDrawingId(" in cs_js
        and "function findDrawingIndexByKey(" in cs_js
        and "function positionDrawSelectionBar(" in cs_js
        and "function isDrawingVisible(" in cs_js
        and "function isDrawingAllowedInReplay(" in cs_js
        and "function buildChartAnchorFromLogicalPrice(" in cs_js
        and "function captureDragOriginInCurrentViewport(" in cs_js
        and "function getCurrentDrawSessionKey(" in cs_js
        and "function cancelActiveMultiDraft(" in cs_js
        and "function revertActiveSelectDrag(" in cs_js
        and "function getChartPlotBounds(" in cs_js
        and "function getFibExtLevelDash(" in cs_js
        and "function resolveAccessibleLabelStyle(" in cs_js
        and "toggleDrawingHidden(idx, expectedId" in cs_js
        and "saveLogScalePref(isLog)" in cs_js
        and "dajavata:ratio-mode-changed" in cs_js
        and "dajavata:blind-changed" in cs_js
        and "selectTool('cursor', null, { keepSelection: true })" in cs_js
        and "wsApi.saveLogScalePref(isLogNow)" in _cwp_js
        and "api.toggleDrawingHidden(idx, drawId)" in _cwp_js
        and "api.deleteDrawingAt(idx, drawId)" in _cwp_js
        and "touch-action: none;" in _v245_cs_css
        and ".cs-draw-sel-bar.cs-dsb-mobile-fixed" in _v245_cs_css
        and "chart_scanner.css?v=68" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v246] Full Scanner Audit Remediation (P1-01..P1-14, P2-01..P2-09) & Sec 6 Lossless Render Memoization
    check(
        "v246 Full Scanner Audit Remediation (P1-01..P1-14, P2-01..P2-09) & Lossless Render Optimization",
        "function syncGlobalKrUniverseIfNeeded(" in cs_js
        and "function getFibRetLevelDash(" in cs_js
        and "function getFibRetracementGeometry(" in cs_js
        and "function computeGannRect(" in cs_js
        and "function getMemoizedFibExtLevels(" in cs_js
        and "function syncCloudZoneChipsUi(" in cs_js
        and "function safeWriteLocalStorageJson(" in cs_js
        and "function computeCausalReplayMfeMae(" in cs_js
        and "function recomputeReplayPaperAt(" in cs_js
        and "function appendReplayPaperEvent(" in cs_js
        and "const MAX_ACTIVE_PRICE_ALERTS = 40;" in cs_js
        and "clearStaleRatioOnCompareFail" in cs_js
        and "VRVP 거래량 없음" in cs_js
        and "⚓ AVWAP 거래량 없음" in cs_js
        and "Gann Square 1:1 (Fixed)" in cs_js
        and "블라인드 리플레이 보호 모드" in cs_js
        and "되돌릴 편집 내역이 없습니다." in cs_js
        and "volume: (Number.isFinite(volNum) && volNum >= 0) ? volNum : null" in cs_js
        and "unfundedSignalsCount" in cs_js
        and "tf === '1Y' && lastStr && lastStr.slice(0, 4) === nowUtcYmd.slice(0, 4)" in cs_js
        and "dajavata:all-stocks-ready" in app_js
        and "dajavata:all-stocks-ready" in cs_js
        and "function matchesListFiltersForStock(" in _cwp_js
        and "matchesListFilters:" in _cwp_js
        and "return d >= 0 && d <= 5.0;" in _cwp_js
        and "return d <= 10.0;" in _cwp_js
        and "app.js?v=153" in idx_html
        and "chart_scanner.js?v=175" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    # [v247] Residual 4 Scanner Audit Fixes (Item 01 dual_buy SSOT, Item 02 Batch Scan viewFiltered, Item 03 Gann edges/handles, Item 04 WeakMap FibExt cache)
    _v247_tr_js = read_text(DIST / "trader_room.js")
    check(
        "v247 Residual 4 Scanner Fixes (dual_buy SSOT, Batch Scan alignment, Gann hit/handle, FibExt WeakMap)",
        "listContainer.dataset.cwpPreFiltered = '1';" in cs_js
        and "const isPreFiltered = listEl.dataset.cwpPreFiltered === '1';" in _cwp_js
        and "getActiveFilterSignature:" in _cwp_js
        and "getQuickFilterReason:" in _cwp_js
        and "const getCurrentListCriteriaKey = () => {" in cs_js
        and "for (let i = 0; i < viewFiltered.length && scanTargetsAll.length < scanCap; i++)" in cs_js
        and "state._wlLastScanStats = scanStats;" in cs_js
        and "if (!ds || ds.isUnavailable || !Array.isArray(ds.candles) || ds.candles.length === 0)" in cs_js
        and "function isGannShapeType(t)" in cs_js
        and "function getGannEffectiveHandles(shape)" in cs_js
        and "function getGannHitSegments(shape)" in cs_js
        and "function applyGannHandleDrag(sh, handleIdx, origHandles, totalDx, totalDy)" in cs_js
        and "const _fibExtLevelsWeakCache = new WeakMap();" in cs_js
        and "function stripLegacyFibCache(shape)" in cs_js
        and "rawShape._fibExtCache =" not in cs_js
        and "function stripLegacyFibCache(shape)" in _v247_tr_js
        and "chart_scanner.js?v=175" in idx_html
        and "chart_workspace_pro.js?v=208" in idx_html
        and "trader_room.js?v=92" in idx_html
        and "dajavata-static-v255" in sw_txt,
    )

    print(f"\nSummary: {checks - len(errors)}/{checks} checks passed.")
    if errors:
        print("STATIC_GUARD_FAILED")
        sys.exit(1)
    print("STATIC_GUARD_ALL_PASS")


if __name__ == "__main__":
    main()
