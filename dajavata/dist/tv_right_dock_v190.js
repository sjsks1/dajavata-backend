/**
 * DAJAVATA TradingView Stage 2 — Shared Treemap Engine & TV-01 Right 42px Collapsible Utility Dock (v190)
 * - window.DajavataTreemap: Pure-JS squarified treemap & Global-Color-Flip/Light/Dark/OLED colorizer (used by TV-04)
 * - window.DajavataRightDock: PC (>=1280px) fixed 42px right rail + 320px slide drawer
 *   (5 Tabs: Watchlist · Price/Kimchi Alerts · 26-Indicator Gauge · Mini Calendar Radar · Stock Memo & Checklist)
 * Zero-PII, Zero extra backend API load, 0% mobile impact, 0px horizontal overflow.
 */
(function () {
    'use strict';

    if (window.DajavataRightDock && window.DajavataRightDock.__loaded) return;

    const WATCHLIST_KEY = 'dajavata_watchlist_v1';
    const PRICE_ALERTS_KEY = 'dajavata_price_alerts_v1';
    const KIMP_ALERTS_KEY = 'dajavata_kimp_alerts_v1';
    const STOCK_NOTES_KEY = 'dajavata_stock_notes_v1';
    const TRADER_DB_KEY = 'dajavata_trader_db_v1';
    const DOCK_HIDDEN_KEY = 'dajavata_tv_dock_hidden_v1';

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // =========================================================================
    // Shared Squarified Treemap & Colorizer (TV-04 Crypto / ETF / Screener)
    // =========================================================================
    function computeTreemapRects(items, x, y, w, h) {
        const valid = (Array.isArray(items) ? items : [])
            .map(it => ({ ...it, _w: Math.max(0.0001, Number(it.weight) || 0.0001) }))
            .sort((a, b) => b._w - a._w);
        if (!valid.length || w <= 1 || h <= 1) return [];
        const out = [];

        function slice(arr, rx, ry, rw, rh) {
            if (!arr.length || rw <= 0.5 || rh <= 0.5) return;
            if (arr.length === 1) {
                out.push({ item: arr[0], x: rx, y: ry, w: rw, h: rh });
                return;
            }
            const total = arr.reduce((s, a) => s + a._w, 0);
            if (total <= 0) return;
            let acc = 0;
            let split = 1;
            const half = total / 2;
            for (let i = 0; i < arr.length - 1; i++) {
                acc += arr[i]._w;
                split = i + 1;
                if (acc >= half) break;
            }
            const ratio = Math.max(0.05, Math.min(0.95, acc / total));
            if (rw >= rh) {
                const w1 = rw * ratio;
                slice(arr.slice(0, split), rx, ry, w1, rh);
                slice(arr.slice(split), rx + w1, ry, rw - w1, rh);
            } else {
                const h1 = rh * ratio;
                slice(arr.slice(0, split), rx, ry, rw, h1);
                slice(arr.slice(split), rx, ry + h1, rw, rh - h1);
            }
        }

        slice(valid, x, y, w, h);
        return out;
    }

    function getHeatColor(pct, maxScale) {
        const v = Number(pct);
        const isGlobal = document.body && document.body.classList.contains('global-colors-theme');
        const isLight = document.body && document.body.classList.contains('light-theme');
        if (!Number.isFinite(v) || Math.abs(v) < 0.05) {
            return isLight
                ? { bg: '#e2e8f0', border: '#cbd5e1', fg: '#0f172a' }
                : { bg: '#1e293b', border: 'rgba(148,163,184,0.28)', fg: '#e2e8f0' };
        }
        const scale = Math.max(1, Number(maxScale) || 5);
        const intensity = Math.min(1, Math.abs(v) / scale);
        const isUp = v > 0;
        // KR default: up=red, down=blue; Global flip: up=green, down=red
        let rgb;
        if (isLight) {
            if (isGlobal) {
                rgb = isUp ? [4, 120, 87] : [185, 28, 28];
            } else {
                rgb = isUp ? [185, 28, 28] : [29, 78, 216];
            }
            const alpha = (0.16 + intensity * 0.74).toFixed(2);
            const fg = intensity > 0.65 ? '#ffffff' : '#0f172a';
            return {
                bg: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`,
                border: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.45)`,
                fg
            };
        }
        if (isGlobal) {
            rgb = isUp ? [16, 185, 129] : [239, 68, 68];
        } else {
            rgb = isUp ? [239, 68, 68] : [59, 130, 246];
        }
        const alpha = (0.24 + intensity * 0.66).toFixed(2);
        return {
            bg: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`,
            border: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.55)`,
            fg: '#f8fafc'
        };
    }

    function renderTreemapHtml(items, opts) {
        const cfg = opts || {};
        const height = Math.max(260, Number(cfg.height) || 440);
        const maxScale = Number(cfg.maxScale) || 5;
        const unit = cfg.unit || '%';
        const emptyMsg = cfg.emptyMsg || '표시할 히트맵 데이터가 없습니다.';
        const clean = (Array.isArray(items) ? items : []).filter(it => it && it.code);
        if (!clean.length) {
            return `<div class="tvtm-empty">${esc(emptyMsg)}</div>`;
        }
        // Compute in normalized 1000 x 1000 space -> responsive percentage boxes!
        const rects = computeTreemapRects(clean, 0, 0, 1000, 1000);
        const tilesHtml = rects.map(r => {
            const it = r.item;
            const leftPct = (r.x / 10).toFixed(3);
            const topPct = (r.y / 10).toFixed(3);
            const wPct = (r.w / 10).toFixed(3);
            const hPct = (r.h / 10).toFixed(3);
            const areaPct = (r.w * r.h) / 10000;
            const col = getHeatColor(it.pct, maxScale);
            const pctNum = Number(it.pct);
            const pctStr = Number.isFinite(pctNum)
                ? `${pctNum > 0 ? '+' : ''}${pctNum.toFixed(2)}${unit}`
                : '-';
            const sizeCls = areaPct >= 3.5 ? 'is-lg' : (areaPct >= 1.1 ? 'is-md' : 'is-sm');
            const showSub = areaPct >= 1.8 && it.sub;
            const showVal = areaPct >= 0.42;
            const showName = areaPct >= 0.22;
            const titleAttr = `${it.name || it.code} (${it.code}) · ${pctStr}${it.meta ? ' · ' + it.meta : ''}`;
            return `
                <button type="button" class="tvtm-tile ${sizeCls}"
                    data-tvtm-code="${esc(it.code)}"
                    data-tvtm-name="${esc(it.name || it.code)}"
                    data-tvtm-market="${esc(it.market || '')}"
                    title="${esc(titleAttr)}"
                    style="left:${leftPct}%;top:${topPct}%;width:${wPct}%;height:${hPct}%;background:${col.bg};border-color:${col.border};color:${col.fg};">
                    ${showName ? `<span class="tvtm-name">${esc(it.shortName || it.name || it.code)}</span>` : ''}
                    ${showVal ? `<span class="tvtm-pct">${esc(pctStr)}</span>` : ''}
                    ${showSub ? `<span class="tvtm-sub">${esc(it.sub)}</span>` : ''}
                </button>
            `;
        }).join('');
        return `<div class="tvtm-board" style="height:${height}px;">${tilesHtml}</div>`;
    }

    window.DajavataTreemap = {
        compute: computeTreemapRects,
        getHeatColor,
        renderHtml: renderTreemapHtml,
    };

    // =========================================================================
    // TV-01: Right 42px Collapsible Utility Dock
    // =========================================================================
    const dockState = {
        activeTab: null, // null = drawer closed; 'watch' | 'alerts' | 'gauge' | 'calendar' | 'notes'
        railHidden: (() => {
            try { return localStorage.getItem(DOCK_HIDDEN_KEY) === '1'; } catch (e) { return false; }
        })(),
        watchQuery: '',
        calendarCache: null,
        calendarLoading: false,
        noteSelectedCode: '',
    };

    const TABS = [
        { id: 'watch', icon: 'ph-star', label: '워치리스트', title: '미니 워치리스트 (실시간 시세 연동)' },
        { id: 'alerts', icon: 'ph-bell-ringing', label: '알림', title: '가격·김프 알림 로그 & 빠른 등록' },
        { id: 'gauge', icon: 'ph-gauge', label: '기술 합의', title: '26지표 테크니컬 속도계 게이지' },
        { id: 'calendar', icon: 'ph-calendar-dots', label: '일정', title: '미니 일정 레이더 (FOMC·CPI·보호예수)' },
        { id: 'notes', icon: 'ph-note-pencil', label: '메모·체크', title: '빠른 종목 메모 & 매매 체크리스트' },
    ];

    function isDesktopDockViewport() {
        return window.innerWidth >= 1280;
    }

    function openInScanner(code, name) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean) return;
        // [v203 P1-12] Use SPA navigation (openInDajavataScanner) instead of full window.location.href reload
        if (typeof window.openInDajavataScanner === 'function') {
            window.openInDajavataScanner(clean, name || clean);
        } else if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
            window.ChartScanner.show();
            if (typeof window.ChartScanner.selectStock === 'function') window.ChartScanner.selectStock(clean, name || clean);
        } else {
            window.location.href = `/?view=scanner&code=${encodeURIComponent(clean)}`;
        }
    }

    function getCurrentScannerStock() {
        try {
            const st = window.ChartScanner && window.ChartScanner._p0TestHooks && window.ChartScanner._p0TestHooks.getState();
            if (st && st.currentStock && st.currentStock.code) {
                const candles = Array.isArray(st.currentCandles) ? st.currentCandles : [];
                const lastC = candles.length ? candles[candles.length - 1] : null;
                return {
                    code: String(st.currentStock.code).toUpperCase(),
                    name: st.currentStock.name || st.currentStock.code,
                    price: lastC ? Number(lastC.close) : Number(st.currentStock.price || 0),
                    tf: st.activeTimeframe || '1D',
                    replayMode: !!st.replayMode,
                    candles
                };
            }
        } catch (e) {}
        return null;
    }

    function fmtAssetPx(price, code) {
        const n = Number(price);
        if (!Number.isFinite(n) || n <= 0) return '-';
        if (typeof window.dajavataFormatAssetPrice === 'function') {
            return window.dajavataFormatAssetPrice(n, code);
        }
        const isUs = typeof window.dajavataIsUsStock === 'function'
            ? window.dajavataIsUsStock(code)
            : /^[A-Z][A-Z0-9.-]{0,6}$/.test(String(code || ''));
        if (isUs) return `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;
        if (String(code || '').toUpperCase().startsWith('KRW-') && n < 1000) {
            return `${n < 10 ? n.toFixed(3) : n.toFixed(1)}원`;
        }
        return `${Math.round(n).toLocaleString()}원`;
    }

    function loadWatchlist() {
        try {
            const arr = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }
    function loadPriceAlerts() {
        try {
            const arr = JSON.parse(localStorage.getItem(PRICE_ALERTS_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }
    function loadKimpAlerts() {
        try {
            const arr = JSON.parse(localStorage.getItem(KIMP_ALERTS_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }
    function loadStockNotes() {
        try {
            const obj = JSON.parse(localStorage.getItem(STOCK_NOTES_KEY) || '{}');
            return obj && typeof obj === 'object' ? obj : {};
        } catch (e) { return {}; }
    }
    function saveStockNotes(obj) {
        try { localStorage.setItem(STOCK_NOTES_KEY, JSON.stringify(obj || {})); } catch (e) {}
    }
    function loadTraderChecklist() {
        try {
            const db = JSON.parse(localStorage.getItem(TRADER_DB_KEY) || '{}');
            // [v203 P1-12] Sync with Trader Room canonical db.focusList (fallback to legacy db.checklist)
            if (db && Array.isArray(db.focusList) && db.focusList.length) return db.focusList;
            if (db && Array.isArray(db.checklist) && db.checklist.length) return db.checklist;
        } catch (e) {}
        return [
            { id: 'c1', text: '손절가 및 1R 포지션 크기 계산 완료', done: false },
            { id: 'c2', text: '상위 타임프레임(일봉/주봉) 추세 방향 일치 확인', done: false },
            { id: 'c3', text: '실적·FOMC·보호예수 등 주요 이벤트 일정 점검', done: false },
        ];
    }
    function toggleTraderChecklistItem(id) {
        try {
            const raw = JSON.parse(localStorage.getItem(TRADER_DB_KEY) || '{}') || {};
            const src = (Array.isArray(raw.focusList) && raw.focusList.length) ? raw.focusList : loadTraderChecklist();
            raw.focusList = src.map(it => (String(it.id) === String(id) ? { ...it, done: !it.done } : it));
            localStorage.setItem(TRADER_DB_KEY, JSON.stringify(raw));
            try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated')); } catch (err) {}
        } catch (e) {}
    }

    // [v226 U2 / v229 P1-03] Collect all user-tracked codes (Watchlist + Trader Plans + X-Ray + News Watch)
    function collectUserUniverseCodes() {
        const myCodes = new Set();
        try {
            if (window.DajavataUserUniverse && typeof window.DajavataUserUniverse.getUniverse === 'function') {
                const uni = window.DajavataUserUniverse.getUniverse();
                if (uni && uni.codes) uni.codes.forEach(c => myCodes.add(String(c || '').toUpperCase()));
            }
            const wl = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
            if (Array.isArray(wl)) wl.forEach(x => { if (x && x.code) myCodes.add(String(x.code).toUpperCase()); });
        } catch (e) {}
        return myCodes;
    }

    function updateRailCalBadge() {
        const badge = document.getElementById('tvd-rail-cal-badge');
        const pool = Array.isArray(dockState.calendarFullCache) ? dockState.calendarFullCache : dockState.calendarCache;
        if (!badge || !Array.isArray(pool)) return;
        const myCodes = collectUserUniverseCodes();
        if (!myCodes.size) { badge.style.display = 'none'; dockState.calD3Hits = 0; return; }
        const todayMs = Date.parse(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10) + 'T00:00:00Z');
        const hits = [];
        pool.forEach(ev => {
            if (!ev || !ev.code || !ev.date) return;
            const c = String(ev.code).toUpperCase();
            if (!myCodes.has(c)) return;
            const evMs = Date.parse(String(ev.date).slice(0, 10) + 'T00:00:00Z');
            const diffD = Math.round((evMs - todayMs) / 86400000);
            if (diffD >= 0 && diffD <= 3) hits.push(`${c}(D-${diffD})`);
        });
        dockState.calD3Hits = hits.length;
        if (hits.length > 0) {
            badge.textContent = String(Math.min(9, hits.length));
            badge.title = `D-3 내 종목 임박 일정: ${hits.slice(0, 4).join(', ')}`;
            badge.style.display = 'inline-flex';
        } else {
            badge.style.display = 'none';
        }
    }

    function updateRailAlertBadge() {
        const badge = document.getElementById('tvd-rail-alert-badge');
        if (!badge) return;
        const activeP = loadPriceAlerts().filter(a => a && !a.triggered).length;
        const activeK = loadKimpAlerts().length;
        const total = activeP + activeK;
        badge.textContent = total > 99 ? '99+' : String(total);
        badge.style.display = total > 0 ? 'inline-flex' : 'none';
    }

    function renderWatchTab() {
        const list = loadWatchlist();
        let secCfg = { sections: [], map: {}, collapsed: {} };
        try {
            const raw = JSON.parse(localStorage.getItem('dajavata_wl_sections_v1') || '{}');
            if (raw && typeof raw === 'object') {
                secCfg = {
                    sections: Array.isArray(raw.sections) ? raw.sections.filter(Boolean) : [],
                    map: raw.map && typeof raw.map === 'object' ? raw.map : {},
                    collapsed: raw.collapsed && typeof raw.collapsed === 'object' ? raw.collapsed : {},
                };
            }
        } catch (e) {}
        const quotes = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function')
            ? window.DajavataLiveQuotes.getAllQuotes()
            : {};
        const q = dockState.watchQuery.trim().toLowerCase();
        const filtered = list.filter(it => {
            if (!q) return true;
            return String(it.name || '').toLowerCase().includes(q) || String(it.code || '').toLowerCase().includes(q);
        });
        const renderRow = (it) => {
            const code = String(it.code || '').toUpperCase();
            const live = quotes[code] || quotes[String(it.code || '')] || null;
            // [v203 P1-12] Read canonical DajavataLiveQuotes (.chg/.price) & Watchlist (.lastPrice/.lastDay1) fields
            const px = (live && Number(live.price) > 0) ? Number(live.price) : Number(it.lastPrice || it.price || it.current_price || 0);
            const liveChg = live != null ? (live.chg != null ? live.chg : live.changeRate) : null;
            const itemChg = it.lastDay1 != null ? it.lastDay1 : it.day1;
            const chg = (liveChg != null && Number.isFinite(Number(liveChg)))
                ? Number(liveChg)
                : ((itemChg != null && Number.isFinite(Number(itemChg))) ? Number(itemChg) : null);
            const cls = chg == null ? '' : (chg > 0 ? 'is-up' : (chg < 0 ? 'is-down' : ''));
            const chgStr = chg == null ? '-' : `${chg > 0 ? '+' : ''}${chg.toFixed(2)}%`;
            return `
                <div class="tvd-watch-row" data-tvd-open="${esc(code)}" data-tvd-name="${esc(it.name || code)}">
                    <div class="tvd-watch-left">
                        <span class="tvd-watch-name">${esc(it.name || code)}</span>
                        <span class="tvd-watch-code">${esc(code)}</span>
                    </div>
                    <div class="tvd-watch-right">
                        <span class="tvd-watch-px">${esc(fmtAssetPx(px, code))}</span>
                        <span class="tvd-watch-chg ${cls}">${esc(chgStr)}</span>
                    </div>
                    <button type="button" class="tvd-mini-x" data-tvd-rm-watch="${esc(code)}" title="워치리스트에서 제거" aria-label="제거">✕</button>
                </div>
            `;
        };
        let rowsHtml = '';
        if (!filtered.length) {
            rowsHtml = `<div class="tvd-empty">
                ${list.length ? '검색 조건에 맞는 종목이 없습니다.' : '등록된 관심종목이 없습니다.<br/>차트 스캐너에서 ⭐ 관심종목을 추가해 보세요.'}
               </div>`;
        } else if (secCfg.sections.length && !q) {
            const groups = [];
            secCfg.sections.forEach(sn => {
                const items = filtered.filter(it => secCfg.map[String(it.code || '').toUpperCase()] === sn);
                if (items.length) groups.push({ title: sn, items });
            });
            const unassigned = filtered.filter(it => !secCfg.map[String(it.code || '').toUpperCase()] || !secCfg.sections.includes(secCfg.map[String(it.code || '').toUpperCase()]));
            if (unassigned.length) groups.push({ title: '기타 종목', items: unassigned });
            rowsHtml = groups.map(g => `
                <div class="tvd-sec-hdr">📂 ${esc(g.title)} <span>(${g.items.length})</span></div>
                ${g.items.map(renderRow).join('')}
            `).join('');
        } else {
            rowsHtml = filtered.map(renderRow).join('');
        }
        const isBlindWatch = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const curChart = isBlindWatch ? null : getCurrentScannerStock();
        const curWatched = curChart && list.some(it => String(it.code || '').toUpperCase() === curChart.code);
        const curQuickBtn = curChart
            ? `<button type="button" class="tvd-btn-pri" id="tvd-watch-add-cur" style="margin-top:6px;width:100%;font-size:11.5px;padding:5px 8px;" title="현재 열린 차트 종목을 관심종목에 추가/해제">${curWatched ? `★ ${esc(curChart.name)} 관심 해제` : `⭐ ${esc(curChart.name)} 관심 추가`}</button>`
            : '';
        return `
            <div class="tvd-section-bar">
                <input type="text" class="tvd-inp" id="tvd-watch-search" value="${esc(dockState.watchQuery)}" placeholder="관심종목 필터 (종목명/티커)..." aria-label="관심종목 필터">
                ${curQuickBtn}
            </div>
            <div class="tvd-list">${rowsHtml}</div>
            <div class="tvd-foot-actions">
                <button type="button" class="tvd-btn-full" id="tvd-open-full-watch">⭐ 전체 워치리스트 관리 열기</button>
            </div>
        `;
    }

    function renderAlertsTab() {
        const pAlerts = loadPriceAlerts();
        const kAlerts = loadKimpAlerts();
        const isBlind = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const cur = isBlind ? null : getCurrentScannerStock();
        const isRatioAl = !!(window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode());
        const isNonBlindRep = !!(cur && cur.replayMode);
        const quickAddHtml = isBlind ? `
            <div class="tvd-quick-box">
                <div class="tvd-quick-title">🙈 블라인드 리플레이 중</div>
                <div class="tvd-empty" style="padding:6px 0;">종목명·현재가 유출 방지를 위해 빠른 가격 알림이 잠시 숨겨집니다.</div>
            </div>
        ` : ((isRatioAl || isNonBlindRep) ? `
            <div class="tvd-quick-box">
                <div class="tvd-quick-title">⏸️ ${isRatioAl ? '비율(Ratio) 비교 모드' : '바 리플레이 진행 중'}</div>
                <div class="tvd-empty" style="padding:6px 0;">과거·비율 가격 오등록 방지를 위해 일반 실시간 차트 복귀 후 빠른 가격 알림을 등록할 수 있습니다.</div>
            </div>
        ` : (cur ? `
            <div class="tvd-quick-box">
                <div class="tvd-quick-title">🔔 빠른 가격 알림 (${esc(cur.name)})</div>
                <div class="tvd-quick-row">
                    <input type="number" class="tvd-inp" id="tvd-al-px" step="any" value="${cur.price > 0 ? esc(cur.price) : ''}" placeholder="목표가">
                    <select class="tvd-sel" id="tvd-al-dir" aria-label="돌파 방향">
                        <option value="above">이상 돌파</option>
                        <option value="below">이하 이탈</option>
                    </select>
                    <button type="button" class="tvd-btn-pri" id="tvd-al-add">등록</button>
                </div>
            </div>
        ` : ''));

        // [v240 UP-02] Live Proximity Radar: compute distance % from DajavataLiveQuotes & optional imminent-first sort
        const isBlindAl = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const getAlertDistPct = (a) => {
            if (isBlindAl || !a || a.triggered) return null;
            const tPx = Number(a.price || 0);
            if (!(tPx > 0)) return null;
            const lq = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
                ? window.DajavataLiveQuotes.getStockQuote(a.code) : null;
            const curP = Number((lq && lq.price > 0) ? lq.price : 0);
            if (!(curP > 0)) return null;
            return ((tPx - curP) / curP) * 100;
        };
        const enrichedAlerts = pAlerts.map(a => ({ a, dist: getAlertDistPct(a) }));
        if (dockState.alertSortByProx) {
            enrichedAlerts.sort((x, y) => {
                const ax = x.dist != null ? Math.abs(x.dist) : Infinity;
                const ay = y.dist != null ? Math.abs(y.dist) : Infinity;
                return ax - ay;
            });
        }
        const pHtml = enrichedAlerts.length
            ? enrichedAlerts.slice(0, 20).map(({ a, dist }) => {
                const isImminent = dist != null && Math.abs(dist) <= 2.5;
                const distHtml = dist != null
                    ? `<span class="tvd-badge ${isImminent ? 'is-hit tvd-al-imminent' : 'is-wait'}" style="margin-left:4px;">${isImminent ? '🔥 ' : ''}${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%${isImminent ? ' 임박' : ''}</span>`
                    : '';
                return `
                <div class="tvd-alert-row ${a.triggered ? 'is-hit' : ''}">
                    <div class="tvd-alert-main" data-tvd-open="${esc(a.code)}" data-tvd-name="${esc(a.name || a.code)}">
                        <div class="tvd-alert-top">
                            <strong>${esc(a.name || a.code)}</strong>
                            <span><span class="tvd-badge ${a.triggered ? 'is-hit' : 'is-wait'}">${a.triggered ? '도달 완료' : (a.dir === 'below' ? '≤ 이하' : '≥ 이상')}</span>${distHtml}</span>
                        </div>
                        <div class="tvd-alert-sub">${esc(fmtAssetPx(a.price, a.code))} · ${esc(a.note || '가격 도달')}</div>
                    </div>
                    <button type="button" class="tvd-mini-x" data-tvd-del-al="${esc(a.id)}" aria-label="알림 삭제">✕</button>
                </div>`;
            }).join('')
            : '<div class="tvd-empty">등록된 가격 알림이 없습니다.<br/>차트 우측 가격축(Y축)의 <b>+</b> 버튼으로도 즉시 등록할 수 있습니다.</div>';

        const kHtml = kAlerts.length
            ? `<div class="tvd-sub-hdr">🪙 김치프리미엄 로컬 알림 (${kAlerts.length})</div>` + kAlerts.map((ka, idx) => `
                <div class="tvd-alert-row">
                    <div class="tvd-alert-main" data-tvd-open="KRW-${esc(ka.sym || 'BTC')}" data-tvd-name="${esc(ka.sym || 'BTC')}">
                        <div class="tvd-alert-top"><strong>${esc(ka.sym)} 김프</strong><span class="tvd-badge is-wait">${esc(ka.op || '>=')} ${esc(ka.targetPct != null ? ka.targetPct : ka.val)}%</span></div>
                    </div>
                    <button type="button" class="tvd-mini-x" data-tvd-del-kal="${idx}" aria-label="김프 알림 삭제">✕</button>
                </div>
            `).join('')
            : '';

        const sortProxBtn = pAlerts.length > 1
            ? `<button type="button" id="tvd-al-sort-prox" class="tvd-badge ${dockState.alertSortByProx ? 'is-hit' : 'is-wait'}" style="cursor:pointer;border:none;float:right;" title="현재가와 목표가 차이가 가장 가까운 순으로 정렬">${dockState.alertSortByProx ? '🔥 임박순 ON' : '🔥 임박순'}</button>`
            : '';
        return `${quickAddHtml}<div class="tvd-sub-hdr">📈 종목·코인 가격 알림 (${pAlerts.length})${sortProxBtn}</div><div class="tvd-list">${pHtml}</div>${kHtml}`;
    }

    function renderGaugeTab() {
        const cur = getCurrentScannerStock();
        if (!cur || !cur.candles || cur.candles.length < 30 || !window.DajavataTvPower || typeof window.DajavataTvPower.computeTechnicals26 !== 'function') {
            return `
                <div class="tvd-empty">
                    현재 열려 있는 차트 데이터가 없습니다.<br/>
                    AI 차트 스캐너를 열면 26개 표준 지표 실시간 합의를 여기에서 바로 확인할 수 있습니다.
                    <div style="margin-top:12px;">
                        <button type="button" class="tvd-btn-pri" id="tvd-go-scanner-btn">📈 AI 차트 스캐너 열기</button>
                    </div>
                </div>
            `;
        }
        const res = window.DajavataTvPower.computeTechnicals26(cur.candles);
        if (!res) return '<div class="tvd-empty">캔들 데이터가 부족합니다(최소 30봉 필요).</div>';
        const s = res.allSummary;
        const osc = res.oscSummary;
        const ma = res.maSummary;
        const deg = Math.max(-75, Math.min(75, (s.score || 0) * 75));
        const rad = ((deg - 90) * Math.PI) / 180;
        const nx = (100 + 60 * Math.cos(rad)).toFixed(1);
        const ny = (96 + 60 * Math.sin(rad)).toFixed(1);
        const isBlind = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const lastC = cur.candles[cur.candles.length - 1];
        const repDateTxt = (cur.replayMode && lastC)
            ? (typeof lastC.time === 'string' ? lastC.time.slice(0, 10) : (typeof lastC.time === 'number' ? new Date((lastC.time > 1e12 ? lastC.time : lastC.time * 1000) + 9 * 3600000).toISOString().slice(0, 10) : ''))
            : '';
        return `
            <div class="tvd-gauge-card">
                <div class="tvd-gauge-hdr">
                    <strong>${esc(isBlind ? '🙈 블라인드 종목' : cur.name)}</strong>
                    <span class="tvd-badge is-wait">${esc(cur.tf)}${cur.replayMode ? (isBlind ? ' · 블라인드' : ` · 리플레이 ${esc(repDateTxt)}`) : ''}</span>
                </div>
                <svg class="tvd-gauge-svg" viewBox="0 0 200 116" aria-hidden="true">
                    <path d="M 22 96 A 78 78 0 0 1 56 32" fill="none" stroke="var(--tvp-sell-strong, #3b82f6)" stroke-width="10" stroke-linecap="round"/>
                    <path d="M 60 30 A 78 78 0 0 1 98 18" fill="none" stroke="var(--tvp-sell, #60a5fa)" stroke-width="10"/>
                    <path d="M 102 18 A 78 78 0 0 1 140 30" fill="none" stroke="var(--tvp-buy, #fb7185)" stroke-width="10"/>
                    <path d="M 144 32 A 78 78 0 0 1 178 96" fill="none" stroke="var(--tvp-buy-strong, #f43f5e)" stroke-width="10" stroke-linecap="round"/>
                    <line x1="100" y1="96" x2="${nx}" y2="${ny}" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
                    <circle cx="100" cy="96" r="5.5" fill="currentColor"/>
                </svg>
                <div class="tvd-gauge-rating">${esc(s.ratingLabel || s.label || '')}</div>
                <div class="tvd-gauge-counts">
                    <span>매도 <b>${s.sell}</b></span>
                    <span>중립 <b>${s.neutral}</b></span>
                    <span>매수 <b>${s.buy}</b></span>
                </div>
            </div>
            <div class="tvd-gauge-split">
                <div class="tvd-gs-box">
                    <div class="tvd-gs-t">오실레이터 (11)</div>
                    <div class="tvd-gs-v">${esc(osc.ratingLabel || osc.label || '')}</div>
                    <div class="tvd-gs-c">매도 ${osc.sell} · 중립 ${osc.neutral} · 매수 ${osc.buy}</div>
                </div>
                <div class="tvd-gs-box">
                    <div class="tvd-gs-t">이동평균선 (15)</div>
                    <div class="tvd-gs-v">${esc(ma.ratingLabel || ma.label || '')}</div>
                    <div class="tvd-gs-c">매도 ${ma.sell} · 중립 ${ma.neutral} · 매수 ${ma.buy}</div>
                </div>
            </div>
            ${(() => {
                // [v241 UP241-01] Live 3-Tier Support/Resistance Price-Magnet Ladder (reuses ChartQuantLab confluence engine, 0 API)
                const isRatio = !!(window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode());
                if (isBlind || isRatio || !window.ChartQuantLab || typeof window.ChartQuantLab.getPriceMagnetClusters !== 'function') return '';
                const pm = window.ChartQuantLab.getPriceMagnetClusters(cur.candles, { maxDistPct: 20 });
                if (!pm || (!pm.resistances.length && !pm.supports.length)) return '';
                const fmtP = (v) => (typeof window.dajavataFormatAssetPrice === 'function')
                    ? window.dajavataFormatAssetPrice(v, cur.code)
                    : Number(v).toLocaleString('ko-KR');
                const rowHtml = (cl, isRes) => `
                    <div class="tvd-pm-row">
                        <span class="tvd-pm-lbl">
                            <b style="color:${isRes ? 'var(--tvp-buy,#f43f5e)' : 'var(--tvp-sell,#38bdf8)'};">${isRes ? '▲저항' : '▼지지'}</b>
                            <strong>${esc(fmtP(cl.avgPrice))}</strong>
                            <span class="tvd-pm-meta">(${cl.distPct >= 0 ? '+' : ''}${cl.distPct.toFixed(1)}% · ${cl.count}중)</span>
                        </span>
                        <button type="button" class="tvd-btn-sec" data-tvd-magnet-hline="${cl.avgPrice}" data-tvd-magnet-lbl="${esc(cl.topLabel || (isRes ? '합류 저항' : '합류 지지'))}" style="padding:1px 6px;font-size:10px;flex-shrink:0;" title="차트에 수평선 추가">➖ 선</button>
                    </div>
                `;
                return `
                    <div id="tvd-price-magnet-ladder" class="tvd-price-magnet-ladder">
                        <div class="tvd-pm-hdr">🎯 근접 지지·저항 3단 합류 레이더</div>
                        <div style="display:flex;flex-direction:column;gap:4px;">
                            ${pm.resistances.slice(0, 3).map(cl => rowHtml(cl, true)).join('')}
                            ${pm.supports.slice(0, 3).map(cl => rowHtml(cl, false)).join('')}
                        </div>
                    </div>
                `;
            })()}
            <div class="tvd-foot-actions">
                <button type="button" class="tvd-btn-full" id="tvd-open-full-gauge">🧭 26개 세부 지표 전체 표 열기</button>
            </div>
        `;
    }

    async function ensureCalendarCache() {
        if (dockState.calendarCache || dockState.calendarLoading) return;
        dockState.calendarLoading = true;
        try {
            const mnPromise = (window._dajavataMarketNoteCache && typeof window._dajavataMarketNoteCache === 'object')
                ? Promise.resolve(window._dajavataMarketNoteCache)
                : ((window.DajavataMarketNoteBus && typeof window.DajavataMarketNoteBus.getOrFetch === 'function')
                    ? window.DajavataMarketNoteBus.getOrFetch().catch(() => null)
                    : fetch('data/market_note_cache.json').then(r => (r.ok ? r.json() : null)).catch(() => null));
            const [cal, mn] = await Promise.all([
                fetch('data/quant_hub_calendar.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
                mnPromise,
            ]);
            const events = [];
            const highMacroRe = /(FOMC|Fed Interest Rate|Federal Funds|CPI\b|Core CPI|PCE Price|Nonfarm Payroll|Non-Farm|GDP\b|Unemployment Rate)/i;
            const noisyRe = /(\bn\.s\.a\b|\bs\.a\b|Cleveland\s+CPI|Index\b)/i;
            const todayIso = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
            if (cal && cal.calendar) {
                // [v224 P1-02] Merge us_economic + all months[ym].economic (deduped) so 2027-01+ macro rollover never goes blank
                const macroSeen = new Set();
                const pushMacroEv = (it) => {
                    if (!it || !it.event) return;
                    const rawT = it.t || it.date || '';
                    if (!rawT) return;
                    if (!highMacroRe.test(it.event) || noisyRe.test(it.event)) return;
                    const tsMs = Date.parse(String(rawT));
                    const kstDate = Number.isFinite(tsMs)
                        ? new Date(tsMs + 9 * 3600000).toISOString().slice(0, 10)
                        : String(rawT).slice(0, 10);
                    const mk = `${kstDate}|${String(it.event).trim().toLowerCase()}`;
                    if (macroSeen.has(mk)) return;
                    macroSeen.add(mk);
                    events.push({
                        date: kstDate,
                        badge: '🏛️',
                        title: it.event,
                        sub: [it.estimate != null ? `예상 ${it.estimate}` : '', it.actual != null ? `실제 ${it.actual}` : '발표 예정'].filter(Boolean).join(' · '),
                        code: '',
                        isEstimated: false
                    });
                };
                (cal.calendar.us_economic || []).forEach(pushMacroEv);
                if (cal.calendar.months && typeof cal.calendar.months === 'object') {
                    Object.keys(cal.calendar.months).sort().forEach(ym => {
                        const mObj = cal.calendar.months[ym];
                        const eList = (mObj && Array.isArray(mObj.economic)) ? mObj.economic : [];
                        eList.forEach(pushMacroEv);
                    });
                }
                // [v206 P1-8] Gather upcoming key US earnings across all cached months (avoid slicing past Dec-01 items first)
                const earnSeen = new Set();
                const allEarn = [];
                if (cal.calendar.months && typeof cal.calendar.months === 'object') {
                    Object.keys(cal.calendar.months).sort().forEach(ym => {
                        const mObj = cal.calendar.months[ym];
                        const list = (mObj && Array.isArray(mObj.earnings)) ? mObj.earnings : [];
                        list.forEach(it => {
                            if (!it || !it.date || !it.symbol) return;
                            const dt = String(it.date).slice(0, 10);
                            if (dt < todayIso) return;
                            const sym = String(it.symbol).toUpperCase();
                            const k = `${dt}|${sym}`;
                            if (earnSeen.has(k)) return;
                            earnSeen.add(k);
                            allEarn.push({ ...it, date: dt, symbol: sym });
                        });
                    });
                }
                (cal.calendar.us_earnings || []).forEach(it => {
                    if (!it || !it.date || !it.symbol) return;
                    const dt = String(it.date).slice(0, 10);
                    if (dt < todayIso) return;
                    const sym = String(it.symbol).toUpperCase();
                    const k = `${dt}|${sym}`;
                    if (earnSeen.has(k)) return;
                    earnSeen.add(k);
                    allEarn.push({ ...it, date: dt, symbol: sym });
                });
                allEarn.sort((a, b) => a.date.localeCompare(b.date) || (Number(b.key ? 1 : 0) - Number(a.key ? 1 : 0)));
                const keyEarn = allEarn.filter(x => x.key);
                const fullEarn = [];
                allEarn.slice(0, 120).forEach(it => {
                    fullEarn.push({
                        date: it.date,
                        badge: 'E',
                        title: `${it.symbol} 실적발표`,
                        sub: it.epsEst != null ? `예상 EPS ${Number(it.epsEst).toFixed(2)}` : '실적 예정',
                        code: it.symbol,
                        _isKey: !!it.key,
                        isEstimated: false
                    });
                });
                (keyEarn.length >= 5 ? fullEarn.filter(x => x._isKey) : fullEarn).slice(0, 20).forEach(it => events.push(it));
                dockState.calendarAllEvents = events.concat(fullEarn);
            }
            if (mn && mn.lockup_schedule) {
                const lockups = [];
                // [v234 B10 + UP-05] 확정 의무보유(SEIBro items)는 isEstimated:false, 추정 마일스톤만 isEstimated:true
                (mn.lockup_schedule.items || []).slice(0, 80).forEach(it => {
                    if (!it || !it.date || (!it.code && !it.name)) return;
                    const dt = String(it.date).slice(0, 10);
                    if (dt < todayIso) return;
                    const _rPct = it.ratioPct != null ? it.ratioPct : it.ratio;
                    lockups.push({
                        date: dt,
                        badge: '🔒',
                        title: `${it.name || it.code} 의무보유 해제(확정)`,
                        sub: _rPct != null && Number.isFinite(Number(_rPct)) ? `해제비율 ${Number(_rPct).toFixed(1)}% · SEIBro 확정` : 'SEIBro 의무보유 해제 확정',
                        code: String(it.code || '').toUpperCase(),
                        isEstimated: false
                    });
                });
                (mn.lockup_schedule.upcomingEstimated || []).slice(0, 80).forEach(it => {
                    if (!it || !it.date || !it.code) return;
                    lockups.push({
                        date: String(it.date).slice(0, 10),
                        badge: '🔒',
                        title: `${it.name || it.code} 보호예수(${it.milestone || '추정'})`,
                        sub: '신규상장 보호예수 도래 추정',
                        code: String(it.code).toUpperCase(),
                        isEstimated: true
                    });
                });
                lockups.slice(0, 15).forEach(it => events.push(it));
                dockState.calendarAllEvents = (dockState.calendarAllEvents || events).concat(lockups);
            }
            // [v203 P2 / v212 P1-15] Deduplicate full pool for 'mine' filter while keeping default radar concise (45 items)
            const dedup = (arr) => {
                const seen = new Set();
                return arr.filter(ev => {
                    const dk = `${ev.date}|${ev.code}|${ev.title}`;
                    if (seen.has(dk)) return false;
                    seen.add(dk);
                    return true;
                });
            };
            const upcoming = dedup(events.filter(ev => ev.date && ev.date >= todayIso));
            const finalEvs = upcoming.length ? upcoming.sort((a, b) => a.date.localeCompare(b.date)) : dedup(events).sort((a, b) => b.date.localeCompare(a.date));
            dockState.calendarCache = finalEvs.slice(0, 45);
            const fullUp = dedup((dockState.calendarAllEvents || events).filter(ev => ev.date && ev.date >= todayIso)).sort((a, b) => a.date.localeCompare(b.date));
            dockState.calendarFullCache = fullUp.length ? fullUp : finalEvs;
            dockState.calendarCacheDate = todayIso;
            updateRailCalBadge();
        } catch (e) {
            dockState.calendarCache = [];
        } finally {
            dockState.calendarLoading = false;
            if (dockState.activeTab === 'calendar') renderDrawerBody();
        }
    }

    function renderCalendarTab() {
        if (!dockState.calendarCache) {
            ensureCalendarCache();
            return '<div class="tvd-empty">일정 레이더 데이터를 불러오는 중...</div>';
        }
        const rawList = dockState.calendarCache;
        if (!rawList.length) return '<div class="tvd-empty">표시할 주요 일정이 없습니다.</div>';
        const calFilter = dockState.calFilter || 'all'; // [v209 Track C-2 / v212 P1-15 / v233 U06] 'all' | 'macro' | 'mine' | 'review'
        const sourcePool = ((calFilter === 'mine' || calFilter === 'review') && Array.isArray(dockState.calendarFullCache) && dockState.calendarFullCache.length)
            ? dockState.calendarFullCache
            : rawList;
        const myCodes = new Set();
        const myNames = new Set();
        if (calFilter === 'mine' || calFilter === 'review') {
            if (window.DajavataUserUniverse && typeof window.DajavataUserUniverse.getUniverse === 'function') {
                try {
                    // [v235 S01] DajavataUserUniverse.getUniverse() returns { codes: Set, names: Set, items: Array }
                    const uni = window.DajavataUserUniverse.getUniverse();
                    if (uni && uni.codes && typeof uni.codes.forEach === 'function') {
                        uni.codes.forEach(c => { if (c) myCodes.add(String(c).toUpperCase()); });
                    }
                    if (uni && uni.names && typeof uni.names.forEach === 'function') {
                        uni.names.forEach(n => { if (n) myNames.add(String(n).trim().toUpperCase()); });
                    }
                    const uniArr = Array.isArray(uni) ? uni : (Array.isArray(uni && uni.items) ? uni.items : []);
                    uniArr.forEach(u => {
                        if (u && u.code) myCodes.add(String(u.code).toUpperCase());
                        if (u && u.name) myNames.add(String(u.name).trim().toUpperCase());
                    });
                } catch (e) {}
            } else {
                loadWatchlist().forEach(w => {
                    if (w && w.code) myCodes.add(String(w.code).toUpperCase());
                    if (w && w.name) myNames.add(String(w.name).trim().toUpperCase());
                });
                try {
                    const tdb = JSON.parse(localStorage.getItem(TRADER_DB_KEY) || '{}');
                    (Array.isArray(tdb && tdb.plans) ? tdb.plans : []).forEach(p => {
                        if (!p || p.isSample === true || p.id === 'plan-sample-1') return;
                        if (p.status && p.status !== '진행중' && p.status !== '초안') return;
                        if (p.stockCode) myCodes.add(String(p.stockCode).toUpperCase());
                        if (p.stockName) myNames.add(String(p.stockName).trim().toUpperCase());
                    });
                } catch (e) {}
            }
        }
        const REVIEW_ACK_KEY = 'dajavata_review_ack_v1';
        let reviewAckMap = {};
        try {
            const rawAck = JSON.parse(localStorage.getItem(REVIEW_ACK_KEY) || '{}');
            if (rawAck && typeof rawAck === 'object' && !Array.isArray(rawAck)) reviewAckMap = rawAck;
        } catch (e) {}
        const makeEvAckId = (ev) => `${String(ev.date || '').slice(0, 10)}|${String(ev.code || ev.badge || '').toUpperCase()}|${String(ev.title || '').slice(0, 32)}`;

        const todayKstIso = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        const todayUtcMs = Date.parse(todayKstIso + 'T00:00:00Z');
        const calHorizon = dockState.calHorizon || 'all'; // 'all' | '7d'
        const extraTriggeredAlerts = calFilter === 'review'
            ? loadPriceAlerts().filter(a => a && a.triggered).slice(0, 10).map(a => ({
                date: String(a.triggeredAt || a.createdAt || todayKstIso).slice(0, 10),
                badge: '🔔',
                title: `${a.name || a.code} 가격 알림 도달`,
                sub: `${fmtAssetPx(a.price, a.code)} · ${a.note || '로컬 알림 트리거'}`,
                code: String(a.code || '').toUpperCase(),
                isEstimated: false
            }))
            : [];
        const list = extraTriggeredAlerts.concat(sourcePool).filter(ev => {
            if (calHorizon === '7d') {
                const tMs = Date.parse(String(ev.date || '').slice(0, 10) + 'T00:00:00Z');
                if (Number.isFinite(tMs)) {
                    const dd = Math.round((tMs - todayUtcMs) / 86400000);
                    if (dd < 0 || dd > 7) return false;
                }
            }
            if (calFilter === 'macro') return ev.badge === '🏛️' || !ev.code;
            if (calFilter === 'mine' || calFilter === 'review') {
                if (calFilter === 'review' && (ev.badge === '🏛️' || ev.badge === '🔔')) return true;
                const c = String(ev.code || '').toUpperCase();
                if (!c) return false;
                if (myCodes.has(c)) return true;
                const t = String(ev.title || '').toUpperCase();
                return Array.from(myNames).some(nm => nm.length >= 3 && t.includes(nm));
            }
            return true;
        });
        const reviewUncheckedCnt = calFilter === 'review' ? list.filter(ev => !reviewAckMap[makeEvAckId(ev)]).length : 0;
        const reviewCheckedCnt = calFilter === 'review' ? (list.length - reviewUncheckedCnt) : 0;
        const fmtDDayBadge = (dtStr) => {
            const tMs = Date.parse(String(dtStr || '').slice(0, 10) + 'T00:00:00Z');
            if (!Number.isFinite(tMs)) return '';
            const diffD = Math.round((tMs - todayUtcMs) / 86400000);
            if (diffD === 0) return '<span class="tvd-badge is-hit" style="font-size:10px;padding:1px 5px;">D-DAY</span>';
            if (diffD > 0 && diffD <= 7) return `<span class="tvd-badge is-wait" style="font-size:10px;padding:1px 5px;">D-${diffD}</span>`;
            return '';
        };
        return `
            <div style="display:flex;gap:5px;margin-bottom:6px;flex-wrap:wrap;" id="tvd-cal-filter-bar">
                ${[
                    { id: 'all', lbl: '전체' },
                    { id: 'macro', lbl: '🏛️ 거시·FOMC' },
                    { id: 'mine', lbl: '⭐ 내 종목' },
                    { id: 'review', lbl: '✅ 오늘 검토' }
                ].map(f => `<button type="button" class="tvd-btn-sec${calFilter === f.id ? ' active' : ''}" data-tvd-cal-filter="${f.id}" style="padding:4px 9px;font-size:11px;">${f.lbl}</button>`).join('')}
                <button type="button" class="tvd-btn-sec${calHorizon === '7d' ? ' active' : ''}" data-tvd-cal-horizon="${calHorizon === '7d' ? 'all' : '7d'}" style="padding:4px 8px;font-size:10.5px;margin-left:auto;" title="오늘~7일 이내 임박 일정만 빠르게 보기">${calHorizon === '7d' ? '📅 7일 이내 ON' : '📅 7일 필터'}</button>
            </div>
            ${calFilter === 'review' ? `<div id="tvd-review-summary" style="font-size:11px;opacity:0.86;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;"><span>미확인 <b>${reviewUncheckedCnt}건</b> · 확인 완료 <b>${reviewCheckedCnt}건</b></span><span style="font-size:10px;opacity:0.75;">로컬 저장 · Vault v3 연동</span></div>` : ''}
            <div class="tvd-list">
                ${list.length ? list.map(ev => {
                    const ackId = makeEvAckId(ev);
                    const isAck = !!reviewAckMap[ackId];
                    // [v234 B10] 오분류 방지: 명시적 isEstimated 플래그만 '추정' 표기 (거시 예상치·실적 EPS 예상은 '확정' 일정)
                    const isEst = ev.isEstimated === true;
                    const kindPill = calFilter === 'review'
                        ? `<span class="tvd-kind-pill ${isEst ? 'is-est' : 'is-conf'}" style="margin-left:4px;">${isEst ? '추정' : '확정'}</span>`
                        : '';
                    const ackBtnHtml = calFilter === 'review'
                        ? `<button type="button" class="tvd-btn-sec${isAck ? ' active' : ''}" data-tvd-ack-id="${esc(ackId)}" style="margin-top:4px;padding:2px 7px;font-size:10.5px;">${isAck ? '✓ 확인함' : '○ 확인 체크'}</button>`
                        : '';
                    return `
                    <div class="tvd-cal-row"${ev.code ? ` data-tvd-open="${esc(ev.code)}" data-tvd-name="${esc(ev.title)}" style="cursor:pointer;${isAck && calFilter === 'review' ? 'opacity:0.6;' : ''}"` : (isAck && calFilter === 'review' ? ' style="opacity:0.6;"' : '')}>
                        <div class="tvd-cal-top">
                            <span class="tvd-cal-ico">${esc(ev.badge)}</span>
                            <strong class="tvd-cal-t">${esc(ev.title)}${kindPill}</strong>
                            ${fmtDDayBadge(ev.date)}
                            <span class="tvd-cal-dt">${esc(ev.date)}</span>
                        </div>
                        ${ev.sub ? `<div class="tvd-cal-sub">${esc(ev.sub)}</div>` : ''}
                        ${ackBtnHtml}
                    </div>
                `;
                }).join('') : '<div class="tvd-empty" style="padding:16px;">해당 조건에 맞는 임박 일정이 없습니다.</div>'}
            </div>
            <div class="tvd-foot-actions">
                <button type="button" class="tvd-btn-full" id="tvd-open-full-cal">📅 증시 일정 캘린더 전체 열기</button>
            </div>
        `;
    }

    function renderNotesTab() {
        const isBlind = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        if (isBlind) {
            return `
                <div class="tvd-sub-hdr">🙈 블라인드 리플레이 중</div>
                <div class="tvd-empty" style="padding:18px 10px;">
                    종목명·메모 스포일러 방지를 위해 블라인드 리플레이가 끝날 때까지 빠른 종목 메모가 가려집니다.
                </div>
            `;
        }
        const cur = getCurrentScannerStock();
        const notes = loadStockNotes();
        const noteCodes = Object.keys(notes).filter(k => notes[k] && (typeof notes[k] === 'string' ? notes[k].trim() : String(notes[k].memo || notes[k].text || '').trim()));
        const curCode = (cur && cur.code) ? String(cur.code).trim().toUpperCase() : '';
        const activeCode = dockState.noteSelectedCode || curCode || noteCodes[0] || '';
        const activeName = (cur && curCode === activeCode) ? cur.name : (notes[activeCode] && notes[activeCode].name) || activeCode;
        const noteText = (notes[activeCode] && typeof notes[activeCode] === 'object')
            ? (notes[activeCode].memo || notes[activeCode].text || '')
            : (typeof notes[activeCode] === 'string' ? notes[activeCode] : '');
        const checklist = loadTraderChecklist();
        const switcherCodes = Array.from(new Set([curCode, ...noteCodes].filter(Boolean)));
        return `
            <div class="tvd-sub-hdr">📝 빠른 종목 메모 ${activeCode ? `(${esc(activeName)})` : ''}</div>
            ${switcherCodes.length > 0 ? `
                <div class="tvd-section-bar">
                    <select id="tvd-memo-stock-sel" class="tvd-sel" aria-label="메모 종목 전환">
                        ${switcherCodes.map(cd => {
                            const nm = (cur && curCode === cd) ? cur.name : ((notes[cd] && notes[cd].name) || cd);
                            return `<option value="${esc(cd)}"${cd === activeCode ? ' selected' : ''}>${esc(nm)} (${esc(cd)})${cd === curCode ? ' · 현재 차트' : ''}</option>`;
                        }).join('')}
                    </select>
                </div>
            ` : ''}
            ${activeCode ? `
                <textarea class="tvd-textarea" id="tvd-memo-ta" rows="5" placeholder="${esc(activeName)} 매매 시나리오·핵심 지지/저항 메모...">${esc(noteText)}</textarea>
                <div style="display:flex;justify-content:space-between;align-items:center;margin:6px 0 12px;">
                    <span class="tvd-muted-sm" id="tvd-memo-status">로컬 자동 저장 (Zero-PII)</span>
                    <button type="button" class="tvd-btn-pri" id="tvd-memo-save">저장</button>
                </div>
            ` : '<div class="tvd-empty" style="padding:12px;">차트에서 종목을 열면 해당 종목 메모를 바로 기록할 수 있습니다.</div>'}
            <div class="tvd-sub-hdr">✅ 매매 전 체크리스트 (트레이더 룸 연동)</div>
            <div class="tvd-check-list">
                ${checklist.slice(0, 10).map(ch => `
                    <label class="tvd-chk-row ${ch.done ? 'is-done' : ''}">
                        <input type="checkbox" data-tvd-chk="${esc(ch.id)}"${ch.done ? ' checked' : ''}>
                        <span>${esc(ch.text || ch.title || '')}</span>
                    </label>
                `).join('')}
            </div>
        `;
    }

    function renderDrawerBody() {
        const body = document.getElementById('tvd-drawer-body');
        const titleEl = document.getElementById('tvd-drawer-title');
        if (!body || !titleEl) return;
        const tabMeta = TABS.find(t => t.id === dockState.activeTab);
        titleEl.textContent = tabMeta ? tabMeta.label : '';

        if (dockState.activeTab === 'watch') body.innerHTML = renderWatchTab();
        else if (dockState.activeTab === 'alerts') body.innerHTML = renderAlertsTab();
        else if (dockState.activeTab === 'gauge') body.innerHTML = renderGaugeTab();
        else if (dockState.activeTab === 'calendar') body.innerHTML = renderCalendarTab();
        else if (dockState.activeTab === 'notes') body.innerHTML = renderNotesTab();

        bindDrawerBodyEvents(body);
    }

    function bindDrawerBodyEvents(body) {
        body.querySelectorAll('[data-tvd-open]').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target && e.target.closest('button')) return;
                openInScanner(el.getAttribute('data-tvd-open'), el.getAttribute('data-tvd-name'));
            });
        });
        const wSearch = body.querySelector('#tvd-watch-search');
        if (wSearch) {
            // [v203 P1-12] Guard Korean IME composition so Hangul input never breaks
            let _imeComposing = false;
            const applyWatchFilter = () => {
                dockState.watchQuery = wSearch.value;
                const pos = wSearch.selectionStart;
                renderDrawerBody();
                const next = document.getElementById('tvd-watch-search');
                if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch (e) {} }
            };
            wSearch.addEventListener('compositionstart', () => { _imeComposing = true; });
            wSearch.addEventListener('compositionend', () => { _imeComposing = false; applyWatchFilter(); });
            wSearch.addEventListener('input', (ev) => {
                if (_imeComposing || (ev && ev.isComposing)) return;
                applyWatchFilter();
            });
        }
        body.querySelectorAll('[data-tvd-rm-watch]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const rmCode = String(btn.getAttribute('data-tvd-rm-watch') || '').toUpperCase();
                const next = loadWatchlist().filter(it => String(it.code || '').toUpperCase() !== rmCode);
                try { localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next)); } catch (err) {}
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated'));
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-changed'));
                renderDrawerBody();
            });
        });
        const addCurBtn = body.querySelector('#tvd-watch-add-cur');
        if (addCurBtn) {
            addCurBtn.addEventListener('click', () => {
                const cur = getCurrentScannerStock();
                if (!cur || !cur.code) return;
                const curList = loadWatchlist();
                const exists = curList.some(it => String(it.code || '').toUpperCase() === cur.code);
                let initDay1 = 0;
                try {
                    const lq = window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function'
                        ? window.DajavataLiveQuotes.getStockQuote(cur.code) : null;
                    if (lq && Number.isFinite(Number(lq.chg ?? lq.changeRate))) {
                        initDay1 = Number(lq.chg ?? lq.changeRate);
                    } else if (Array.isArray(cur.candles) && cur.candles.length >= 2) {
                        const prevC = Number(cur.candles[cur.candles.length - 2].close);
                        const lastC = Number(cur.candles[cur.candles.length - 1].close);
                        if (prevC > 0 && lastC > 0) initDay1 = Number((((lastC - prevC) / prevC) * 100).toFixed(2));
                    }
                } catch (e) {}
                const next = exists
                    ? curList.filter(it => String(it.code || '').toUpperCase() !== cur.code)
                    : [{
                        id: 'wl-' + cur.code + '-' + Date.now(),
                        code: cur.code,
                        name: cur.name || cur.code,
                        lastPrice: cur.price || 0,
                        lastDay1: initDay1,
                        price: cur.price || 0,
                        day1: initDay1,
                        direction: 'long',
                        targetPrice: 0,
                        stopPrice: 0,
                        addedAt: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
                    }, ...curList];
                try { localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next.slice(0, 60))); } catch (err) {}
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated'));
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-changed'));
                renderDrawerBody();
            });
        }
        const fullW = body.querySelector('#tvd-open-full-watch');
        if (fullW) {
            fullW.addEventListener('click', () => {
                const li = document.querySelector('#sidebar li[data-action="pro-watchlist"]');
                if (li) li.click();
            });
        }
        const addAlBtn = body.querySelector('#tvd-al-add');
        if (addAlBtn) {
            addAlBtn.addEventListener('click', () => {
                const cur = getCurrentScannerStock();
                const pxInp = body.querySelector('#tvd-al-px');
                const dirSel = body.querySelector('#tvd-al-dir');
                const px = Number(pxInp && pxInp.value);
                const isRatioNow = !!(window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode());
                if (!cur || cur.replayMode || isRatioNow || !(px > 0)) return;
                if (window.ChartScanner && window.ChartScanner._alertsApi && typeof window.ChartScanner._alertsApi.add === 'function') {
                    window.ChartScanner._alertsApi.add({
                        code: cur.code,
                        name: cur.name,
                        price: px,
                        dir: dirSel ? dirSel.value : 'above',
                        note: '퀵 독 등록'
                    });
                } else {
                    const list = loadPriceAlerts();
                    list.unshift({
                        id: 'al-' + Date.now(),
                        code: cur.code,
                        name: cur.name,
                        price: px,
                        dir: dirSel ? dirSel.value : 'above',
                        note: '퀵 독 등록',
                        triggered: false,
                        createdAt: new Date().toISOString().slice(0, 16).replace('T', ' ')
                    });
                    try { localStorage.setItem(PRICE_ALERTS_KEY, JSON.stringify(list.slice(0, 40))); } catch (e) {}
                    try { window.dispatchEvent(new CustomEvent('dajavata:alerts-changed')); } catch (e) {}
                }
                updateRailAlertBadge();
                renderDrawerBody();
            });
        }
        body.querySelectorAll('[data-tvd-del-al]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.getAttribute('data-tvd-del-al');
                if (window.ChartScanner && window.ChartScanner._alertsApi && typeof window.ChartScanner._alertsApi.removeById === 'function') {
                    window.ChartScanner._alertsApi.removeById(id);
                } else {
                    const next = loadPriceAlerts().filter(x => x.id !== id);
                    try { localStorage.setItem(PRICE_ALERTS_KEY, JSON.stringify(next)); } catch (err) {}
                    try { window.dispatchEvent(new CustomEvent('dajavata:alerts-changed')); } catch (err) {}
                }
                updateRailAlertBadge();
                renderDrawerBody();
            });
        });
        const sortProxEl = body.querySelector('#tvd-al-sort-prox');
        if (sortProxEl) {
            sortProxEl.addEventListener('click', () => {
                dockState.alertSortByProx = !dockState.alertSortByProx;
                renderDrawerBody();
            });
        }
        body.querySelectorAll('[data-tvd-del-kal]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = Number(btn.getAttribute('data-tvd-del-kal'));
                const list = loadKimpAlerts();
                list.splice(idx, 1);
                try { localStorage.setItem(KIMP_ALERTS_KEY, JSON.stringify(list)); } catch (err) {}
                // [v240 D17] Sync Home Portfolio Pill badge count immediately
                try { window.dispatchEvent(new CustomEvent('dajavata:alerts-changed')); } catch (err) {}
                updateRailAlertBadge();
                renderDrawerBody();
            });
        });
        const goSc = body.querySelector('#tvd-go-scanner-btn');
        if (goSc) {
            goSc.addEventListener('click', () => {
                const li = document.querySelector('#sidebar li[data-action="chart-scanner"]');
                if (li) li.click();
            });
        }
        body.querySelectorAll('[data-tvd-magnet-hline]').forEach(btn => {
            btn.addEventListener('click', () => {
                const px = Number(btn.getAttribute('data-tvd-magnet-hline'));
                const lbl = btn.getAttribute('data-tvd-magnet-lbl') || '합류 레벨';
                if (Number.isFinite(px) && px > 0 && window.ChartScanner && typeof window.ChartScanner.addHorizontalLevel === 'function') {
                    // [v243 Z23] Only mark button added when addHorizontalLevel actually succeeds
                    if (window.ChartScanner.addHorizontalLevel(px, lbl) !== false) {
                        btn.textContent = '✓ 추가됨';
                        setTimeout(() => { btn.textContent = '➖ 선'; }, 1400);
                    }
                }
            });
        });
        const fullG = body.querySelector('#tvd-open-full-gauge');
        if (fullG) {
            fullG.addEventListener('click', () => {
                if (window.DajavataTvPower && typeof window.DajavataTvPower.openGauge === 'function') {
                    window.DajavataTvPower.openGauge();
                }
            });
        }
        body.querySelectorAll('[data-tvd-cal-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                dockState.calFilter = btn.getAttribute('data-tvd-cal-filter') || 'all';
                renderDrawerBody();
            });
        });
        body.querySelectorAll('[data-tvd-cal-horizon]').forEach(btn => {
            btn.addEventListener('click', () => {
                dockState.calHorizon = btn.getAttribute('data-tvd-cal-horizon') || 'all';
                renderDrawerBody();
            });
        });
        body.querySelectorAll('[data-tvd-ack-id]').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const ackId = btn.getAttribute('data-tvd-ack-id');
                if (!ackId) return;
                try {
                    const key = 'dajavata_review_ack_v1';
                    const raw = JSON.parse(localStorage.getItem(key) || '{}');
                    const map = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
                    if (map[ackId]) delete map[ackId];
                    else map[ackId] = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                    // Prune entries older than 30 days to keep localStorage tiny
                    const cutoff = Date.now() - 30 * 86400000;
                    Object.keys(map).forEach(k => {
                        const t = Date.parse(String(map[k] || '') + 'T00:00:00Z');
                        if (Number.isFinite(t) && t < cutoff) delete map[k];
                    });
                    localStorage.setItem(key, JSON.stringify(map));
                } catch (e) {}
                renderDrawerBody();
            });
        });
        const fullCal = body.querySelector('#tvd-open-full-cal');
        if (fullCal) {
            fullCal.addEventListener('click', () => {
                const li = document.querySelector('#sidebar li[data-action="quant-calendar"]');
                if (li) li.click();
            });
        }
        const persistDockMemo = (quiet) => {
            const cur = getCurrentScannerStock();
            const ta = body.querySelector('#tvd-memo-ta');
            const stEl = body.querySelector('#tvd-memo-status');
            const code = dockState.noteSelectedCode || (cur && cur.code) || '';
            if (!code || !ta) return;
            const notes = loadStockNotes();
            // [v203 P1-12] Write canonical .memo (and mirror .text) so Briefing, /note & Heatmap share 100% same note
            notes[code] = {
                ...(typeof notes[code] === 'object' ? notes[code] : {}),
                name: (cur && cur.code === code) ? cur.name : ((notes[code] && notes[code].name) || code),
                memo: ta.value,
                text: ta.value,
                updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ')
            };
            saveStockNotes(notes);
            if (stEl) stEl.textContent = quiet ? '✓ 자동 저장됨' : '✓ 저장 완료!';
        };
        const memoTa = body.querySelector('#tvd-memo-ta');
        if (memoTa) {
            let _memoDeb = null;
            memoTa.addEventListener('input', () => {
                clearTimeout(_memoDeb);
                _memoDeb = setTimeout(() => persistDockMemo(true), 450);
            });
        }
        const memoSave = body.querySelector('#tvd-memo-save');
        if (memoSave) {
            memoSave.addEventListener('click', () => persistDockMemo(false));
        }
        const memoSel = body.querySelector('#tvd-memo-stock-sel');
        if (memoSel) {
            memoSel.addEventListener('change', () => {
                dockState.noteSelectedCode = memoSel.value || '';
                renderDrawerBody();
            });
        }
        body.querySelectorAll('[data-tvd-chk]').forEach(chk => {
            chk.addEventListener('change', () => {
                toggleTraderChecklistItem(chk.getAttribute('data-tvd-chk'));
                const lbl = chk.closest('.tvd-chk-row');
                if (lbl) lbl.classList.toggle('is-done', chk.checked);
            });
        });
    }

    function syncDockVisibility() {
        const rail = document.getElementById('tvd-rail');
        const drawer = document.getElementById('tvd-drawer');
        const restore = document.getElementById('tvd-restore-tab');
        if (!rail || !drawer || !restore) return;
        const desktop = isDesktopDockViewport();
        if (!desktop) {
            rail.style.display = 'none';
            drawer.style.display = 'none';
            restore.style.display = 'none';
            document.body.classList.remove('tvd-rail-visible');
            return;
        }
        const hadRail = document.body.classList.contains('tvd-rail-visible');
        if (dockState.railHidden) {
            rail.style.display = 'none';
            drawer.style.display = 'none';
            restore.style.display = 'flex';
            document.body.classList.remove('tvd-rail-visible');
        } else {
            rail.style.display = 'flex';
            restore.style.display = 'none';
            document.body.classList.add('tvd-rail-visible');
            drawer.style.display = dockState.activeTab ? 'flex' : 'none';
        }
        const hasRail = document.body.classList.contains('tvd-rail-visible');
        if (hadRail !== hasRail) {
            setTimeout(() => { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }, 60);
        }
        rail.querySelectorAll('.tvd-rail-btn[data-tvd-tab]').forEach(b => {
            const isAct = b.getAttribute('data-tvd-tab') === dockState.activeTab;
            b.classList.toggle('active', isAct);
            b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });
    }

    function toggleTab(tabId) {
        if (dockState.railHidden) {
            dockState.railHidden = false;
            try { localStorage.setItem(DOCK_HIDDEN_KEY, '0'); } catch (e) {}
        }
        dockState.activeTab = (dockState.activeTab === tabId) ? null : tabId;
        if (dockState.activeTab === 'calendar' && dockState.calD3Hits > 0) {
            dockState.calFilter = 'mine';
        }
        if (dockState.activeTab === 'notes') {
            const cur = getCurrentScannerStock();
            if (cur && cur.code) dockState.noteSelectedCode = cur.code;
        }
        syncDockVisibility();
        if (dockState.activeTab) renderDrawerBody();
    }

    function closeDrawer() {
        if (!dockState.activeTab) return;
        dockState.activeTab = null;
        syncDockVisibility();
    }

    function mountRightDock() {
        if (document.getElementById('tvd-rail')) return;
        const rail = document.createElement('aside');
        rail.id = 'tvd-rail';
        rail.className = 'tvd-rail';
        rail.setAttribute('aria-label', '우측 퀵 유틸리티 독');
        rail.innerHTML = `
            <div class="tvd-rail-top">
                ${TABS.map(t => `
                    <button type="button" class="tvd-rail-btn" data-tvd-tab="${t.id}" title="${esc(t.title)}" aria-label="${esc(t.label)}">
                        <i class="ph ${t.icon}"></i>
                        ${t.id === 'alerts' ? '<span class="tvd-rail-badge" id="tvd-rail-alert-badge" style="display:none;">0</span>' : ''}${t.id === 'calendar' ? '<span class="tvd-rail-badge" id="tvd-rail-cal-badge" style="display:none;background:#f59e0b;color:#0f172a;" title="D-3 내 보유·관심종목 실적/의무보유 일정">0</span>' : ''}
                    </button>
                `).join('')}
            </div>
            <div class="tvd-rail-bottom">
                <button type="button" class="tvd-rail-btn tvd-rail-hide-btn" id="tvd-rail-hide" title="우측 퀵 독 숨기기" aria-label="우측 퀵 독 숨기기">
                    <i class="ph ph-caret-line-right"></i>
                </button>
            </div>
        `;

        const drawer = document.createElement('div');
        drawer.id = 'tvd-drawer';
        drawer.className = 'tvd-drawer';
        drawer.setAttribute('role', 'complementary');
        drawer.setAttribute('aria-label', '퀵 유틸리티 패널');
        drawer.innerHTML = `
            <div class="tvd-drawer-hdr">
                <strong id="tvd-drawer-title"></strong>
                <button type="button" class="tvd-drawer-close" id="tvd-drawer-close" aria-label="패널 닫기">✕</button>
            </div>
            <div class="tvd-drawer-body" id="tvd-drawer-body"></div>
        `;

        const restore = document.createElement('button');
        restore.type = 'button';
        restore.id = 'tvd-restore-tab';
        restore.className = 'tvd-restore-tab';
        restore.title = '우측 퀵 유틸리티 독 열기';
        restore.setAttribute('aria-label', '우측 퀵 유틸리티 독 열기');
        restore.innerHTML = '<i class="ph ph-caret-line-left"></i>';

        document.body.appendChild(rail);
        document.body.appendChild(drawer);
        document.body.appendChild(restore);

        rail.querySelectorAll('.tvd-rail-btn[data-tvd-tab]').forEach(btn => {
            btn.addEventListener('click', () => toggleTab(btn.getAttribute('data-tvd-tab')));
        });
        rail.querySelector('#tvd-rail-hide').addEventListener('click', () => {
            dockState.activeTab = null;
            dockState.railHidden = true;
            try { localStorage.setItem(DOCK_HIDDEN_KEY, '1'); } catch (e) {}
            syncDockVisibility();
        });
        drawer.querySelector('#tvd-drawer-close').addEventListener('click', closeDrawer);
        restore.addEventListener('click', () => {
            dockState.railHidden = false;
            try { localStorage.setItem(DOCK_HIDDEN_KEY, '0'); } catch (e) {}
            syncDockVisibility();
        });

        // [v190.1 / v222] Forward mouse wheel on fixed/non-scrolling chrome (right 42px rail, restore tab,
        // top nav, subnav, content header, global footer) to the active page/home/scanner scroll container
        // so rolling the wheel anywhere on screen scrolls smoothly instead of getting blocked.
        const findActiveWheelTarget = (dy) => {
            const isVisibleEl = (el) => {
                if (!el || el.nodeType !== 1) return false;
                if (el === document.documentElement || el === document.body) return true;
                if (el.offsetParent === null) return false;
                return getComputedStyle(el).display !== 'none';
            };
            const isScrollable = (el) => {
                if (!isVisibleEl(el)) return false;
                const st = getComputedStyle(el);
                const oy = st.overflowY;
                if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay' && el !== document.scrollingElement) return false;
                return el.scrollHeight > el.clientHeight + 2;
            };
            const canMove = (el) => {
                if (!isScrollable(el)) return false;
                if (dy > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
                if (dy < 0) return el.scrollTop > 0;
                return true;
            };
            const candidates = [];
            const scannerEl = document.getElementById('chart-scanner-container');
            if (scannerEl && isVisibleEl(scannerEl)) {
                const csPanel = scannerEl.querySelector('.cs-chart-panel');
                if (csPanel) candidates.push(csPanel);
            }
            const nwEl = document.getElementById('news-wire-container');
            if (nwEl && isVisibleEl(nwEl)) {
                const nwFeed = nwEl.querySelector('.nw-feed-list, .nw-main-col');
                if (nwFeed) candidates.push(nwFeed);
                candidates.push(nwEl);
            }
            const defEl = document.getElementById('default-view-container');
            if (defEl && isVisibleEl(defEl)) {
                const mhEl = document.getElementById('main-home-dashboard');
                if (mhEl && isVisibleEl(mhEl)) candidates.push(mhEl);
                const tblEl = defEl.querySelector('.table-container');
                if (tblEl && isVisibleEl(tblEl)) candidates.push(tblEl);
            }
            [
                '#community-hub-container',
                '#quant-hub-container',
                '#trader-workspace-container .tw-main',
                '#trader-workspace-container',
                '#pro-workspace-container',
                '#market-note-container',
                '#formula-vault-container',
                '#default-view-container',
                '.main-content'
            ].forEach(sel => {
                const el = document.querySelector(sel);
                if (el && isVisibleEl(el)) candidates.push(el);
            });
            if (document.scrollingElement) candidates.push(document.scrollingElement);

            const movable = candidates.find(canMove);
            if (movable) return movable;
            return candidates.find(isScrollable) || document.scrollingElement || document.documentElement;
        };

        const hasOpenBlockingModal = () => {
            try {
                if (document.querySelector('#pro-cmdk-overlay.open, #stock-briefing-modal-overlay.active, .dajavata-modal-overlay.active')) return true;
                const legal = document.getElementById('dajavata-legal-modal');
                if (legal && getComputedStyle(legal).display !== 'none') return true;
            } catch (e) {}
            return false;
        };

        const hasInnerScrollableBetween = (node, boundary) => {
            let cur = node;
            while (cur && cur !== boundary && cur !== document.body && cur !== document.documentElement) {
                if (cur.nodeType === 1) {
                    const st = getComputedStyle(cur);
                    const oy = st.overflowY;
                    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && cur.scrollHeight > cur.clientHeight + 2) {
                        return true;
                    }
                }
                cur = cur.parentNode;
            }
            return false;
        };

        const forwardRailWheel = (e) => {
            if (!e || e.ctrlKey || e.defaultPrevented) return;
            const rawY = Number(e.deltaY) || 0;
            const rawX = Number(e.deltaX) || 0;
            if (rawY === 0 || Math.abs(rawX) > Math.abs(rawY)) return;
            if (hasOpenBlockingModal()) return;
            if (e.currentTarget && e.target && hasInnerScrollableBetween(e.target, e.currentTarget)) return;
            const target = findActiveWheelTarget(rawY);
            if (!target || target.scrollHeight <= target.clientHeight + 2) return;
            const dy = e.deltaMode === 1
                ? rawY * 40
                : (e.deltaMode === 2 ? rawY * (target.clientHeight || window.innerHeight) : rawY);
            e.preventDefault();
            if (typeof target.scrollBy === 'function') {
                target.scrollBy({ top: dy, behavior: 'instant' });
            } else {
                target.scrollTop += dy;
            }
        };
        rail.addEventListener('wheel', forwardRailWheel, { passive: false });
        restore.addEventListener('wheel', forwardRailWheel, { passive: false });
        [
            '#dj-topnav',
            '#dj-subnav-bar',
            '#default-view-container > .content-header',
            'footer.dajavata-global-footer'
        ].forEach(sel => {
            const el = document.querySelector(sel);
            if (el) el.addEventListener('wheel', forwardRailWheel, { passive: false });
        });

        window.addEventListener('resize', syncDockVisibility);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && dockState.activeTab) {
                if (hasOpenBlockingModal() || document.getElementById('al-dynamic-modal')) return;
                closeDrawer();
            }
        });

        const isEditingInDock = () => {
            const ae = document.activeElement;
            const dr = document.getElementById('tvd-drawer');
            return !!(ae && dr && dr.contains(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT'));
        };
        const refreshIfOpen = (tabs) => {
            updateRailAlertBadge();
            updateRailCalBadge();
            if (isDesktopDockViewport() && collectUserUniverseCodes().size > 0 && !dockState.calendarCache && !dockState.calendarLoading) {
                ensureCalendarCache();
            }
            if (!dockState.activeTab || (tabs && !tabs.includes(dockState.activeTab))) return;
            if (isEditingInDock()) return; // [v212 P1-15] Never wipe unsaved memo/search/alert input
            const body = document.getElementById('tvd-drawer-body');
            const prevScroll = body ? body.scrollTop : 0;
            renderDrawerBody();
            if (body && prevScroll > 0) body.scrollTop = prevScroll;
        };
        const onScannerChartSync = () => {
            const cur = getCurrentScannerStock();
            if (dockState.activeTab === 'notes') {
                if (isEditingInDock()) return;
                if (cur && cur.code) dockState.noteSelectedCode = cur.code;
            }
            refreshIfOpen(['watch', 'gauge', 'alerts', 'notes']);
        };
        window.addEventListener('dajavata:alerts-changed', () => refreshIfOpen(['alerts']));
        window.addEventListener('dajavata:watchlist-updated', () => refreshIfOpen(['watch', 'calendar']));
        window.addEventListener('dajavata:stock-notes-updated', () => refreshIfOpen(['notes']));
        window.addEventListener('dajavata:trader-db-updated', () => refreshIfOpen(['notes', 'calendar']));
        window.addEventListener('dajavata:watchlist-changed', () => refreshIfOpen(['watch', 'calendar']));
        window.addEventListener('dajavata:chart-rendered', onScannerChartSync);
        window.addEventListener('dajavata:scanner-chart-rendered', onScannerChartSync);
        let _lastDockReplayActive = false;
        window.addEventListener('dajavata:replay-step', () => {
            // [v243 Z10] Refresh Alerts tab whenever non-blind replay mode transitions (false <-> true) without flickering every bar step
            const _stRp = (window.ChartScanner && typeof window.ChartScanner.getState === 'function') ? window.ChartScanner.getState() : null;
            const _nowRp = !!(_stRp && _stRp.replayMode);
            if (_nowRp !== _lastDockReplayActive) {
                _lastDockReplayActive = _nowRp;
                refreshIfOpen(['gauge', 'alerts']);
            } else {
                refreshIfOpen(['gauge']);
            }
        });
        window.addEventListener('dajavata:blind-changed', () => refreshIfOpen(['watch', 'gauge', 'alerts', 'notes']));
        window.addEventListener('dajavata:compare-updated', () => refreshIfOpen(['gauge', 'alerts']));
        // [v243 Z03] Refresh after ChartWorkspacePro finishes updating ws.ratioActive (fixes eager/lazy FIFO order race)
        window.addEventListener('dajavata:ratio-mode-changed', () => refreshIfOpen(['gauge', 'alerts']));
        window.addEventListener('dajavata:ql-updated', () => refreshIfOpen(['gauge']));
        // [v234 B14] Vault v3 복원 즉시 우측 독 숨김 상태·배지·열린 패널 재동기화
        window.addEventListener('dajavata:vault-restored', () => {
            try { dockState.railHidden = localStorage.getItem(DOCK_HIDDEN_KEY) === '1'; } catch (e) {}
            syncDockVisibility();
            refreshIfOpen(null);
        });
        let _liveQuoteRefreshTimer = null;
        window.addEventListener('dajavata:live-quotes-updated', () => {
            // [v216 C1] Coalesce high-frequency WS quote bursts to <=2Hz so Right Dock Watchlist stays responsive
            if (_liveQuoteRefreshTimer) return;
            _liveQuoteRefreshTimer = setTimeout(() => {
                _liveQuoteRefreshTimer = null;
                refreshIfOpen(['watch']);
            }, 500);
        });
        window.addEventListener('storage', () => refreshIfOpen(null));

        updateRailAlertBadge();
        updateRailCalBadge();
        syncDockVisibility();
        // [v229 P1-03 / U-C] Proactively load D-3 calendar badge on idle ONLY when user has saved stocks (0KB cost for new visitors)
        const scheduleProactiveCalBadge = () => {
            if (!isDesktopDockViewport()) return;
            if (collectUserUniverseCodes().size > 0 && !dockState.calendarCache && !dockState.calendarLoading) {
                ensureCalendarCache();
            }
        };
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(() => setTimeout(scheduleProactiveCalBadge, 1800), { timeout: 4000 });
        } else {
            setTimeout(scheduleProactiveCalBadge, 2200);
        }
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) return;
            const todayNow = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
            if (dockState.calendarCacheDate && dockState.calendarCacheDate !== todayNow) {
                dockState.calendarCache = null;
                dockState.calendarFullCache = null;
                if (collectUserUniverseCodes().size > 0 || dockState.activeTab === 'calendar') ensureCalendarCache();
            } else {
                updateRailCalBadge();
            }
        });
    }

    function boot() {
        mountRightDock();
        initSymbolHoverPreview();
    }

    // =========================================================================
    // [v192 / v238] TV-10: Symbol Hover 0.3s Quick Preview Card (Honest 3D Fallback + Async 60-Day Real Daily Sparkline)
    // =========================================================================
    let _hoverAllStocksMap = null;
    let _hoverLoadingStocks = false;
    let _hoverOnStocksReady = null;
    const _hoverSparkCache = new Map();
    const HOVER_SPARK_BARS = 60;
    const HOVER_SPARK_TTL_MS = 10 * 60 * 1000;
    const HOVER_SPARK_NEG_TTL_MS = 90 * 1000;
    const HOVER_SPARK_MAX_CACHE = 120;
    let _hoverSparkAbort = null;
    let _hoverSparkFetchTimer = null;

    function getHoverApiBase() {
        const isLocal = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
        const raw = window.DAJAVATA_API_BASE || (isLocal ? 'http://localhost:8001' : 'https://dajavata-backend.onrender.com');
        return String(raw).replace(/\/+$/, '');
    }

    function extractValidCloses(rawPayload, maxBars) {
        const arr = Array.isArray(rawPayload)
            ? rawPayload
            : (rawPayload && (rawPayload.candles || rawPayload.data || rawPayload.priceInfos || rawPayload.items));
        if (!Array.isArray(arr) || !arr.length) return [];
        const out = [];
        for (let i = 0; i < arr.length; i++) {
            const item = arr[i];
            const v = (item && typeof item === 'object')
                ? Number(item.close != null ? item.close : (item.closePrice != null ? item.closePrice : item.c))
                : Number(item);
            if (Number.isFinite(v) && v > 0) out.push(v);
        }
        return out.length > maxBars ? out.slice(-maxBars) : out;
    }

    function getScannerCachedDailyCloses(code) {
        try {
            const cs = window.ChartScanner;
            if (!cs || typeof cs.getSelectedCode !== 'function') return null;
            const curCode = String(cs.getSelectedCode() || '').trim().toUpperCase();
            if (!curCode || curCode !== code) return null;
            const st = cs._debugState || (typeof cs.getState === 'function' ? cs.getState() : null);
            const tf = st && (st.activeTimeframe || st.timeframe);
            const loadedCode = st && String(st.loadedStockCode || '').trim().toUpperCase();
            if (!st || !tf || (tf !== '1D' && tf !== 'dayCandle') || st.replayMode || st.isLoadingChart || (loadedCode && loadedCode !== code)) return null;
            const closes = extractValidCloses(st.currentCandles || st.candles, HOVER_SPARK_BARS);
            return closes.length >= 5 ? closes : null;
        } catch (e) {
            return null;
        }
    }

    function setHoverSparkCache(code, entry) {
        if (_hoverSparkCache.has(code)) _hoverSparkCache.delete(code);
        _hoverSparkCache.set(code, entry);
        while (_hoverSparkCache.size > HOVER_SPARK_MAX_CACHE) {
            const oldestKey = _hoverSparkCache.keys().next().value;
            if (oldestKey === undefined) break;
            _hoverSparkCache.delete(oldestKey);
        }
    }

    function getFreshHoverSpark(code) {
        const scCloses = getScannerCachedDailyCloses(code);
        if (scCloses) return { closes: scCloses, unavailable: false, ts: Date.now() };
        const hit = _hoverSparkCache.get(code);
        if (!hit) return null;
        const ttl = hit.unavailable ? HOVER_SPARK_NEG_TTL_MS : HOVER_SPARK_TTL_MS;
        if (Date.now() - hit.ts > ttl) {
            _hoverSparkCache.delete(code);
            return null;
        }
        return hit;
    }

    function buildHonestFallbackSeries(d1Val, d3Val, isCrypto) {
        const d1 = Number.isFinite(d1Val) ? d1Val : 0;
        const d3 = Number.isFinite(d3Val) ? d3Val : d1;
        const p0 = 100;
        if (isCrypto && Math.abs(d3 - d1) < 1e-6) {
            const pEnd = Math.max(0.01, 100 * (1 + d1 / 100));
            return { series: [p0, pEnd], pct: d1, baseLabel: '24H 추세' };
        }
        const p2 = Math.max(0.01, 100 * (1 + d3 / 100));
        const denom = 1 + d1 / 100;
        const p1 = denom > 0.05 ? Math.max(0.01, p2 / denom) : p0;
        return { series: [p0, p1, p2], pct: d3, baseLabel: '3일 추세' };
    }

    function renderSparkBoxHtml(series, pct, labelText, isReal60d) {
        const pts = (Array.isArray(series) && series.length >= 2) ? series : [100, 100];
        const safePct = Number.isFinite(pct) ? pct : 0;
        const pctCls = safePct > 0.005 ? 'is-up' : (safePct < -0.005 ? 'is-down' : '');
        const pctStr = `${safePct > 0 ? '+' : ''}${safePct.toFixed(1)}%`;
        const strokeCol = safePct > 0.005
            ? 'var(--tvp-buy, #ef4444)'
            : (safePct < -0.005 ? 'var(--tvp-sell, #3b82f6)' : '#94a3b8');

        const W = 180;
        const H = 44;
        const padL = 4;
        const padR = 5;
        const padT = 5;
        const padB = 5;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            if (pts[i] < minV) minV = pts[i];
            if (pts[i] > maxV) maxV = pts[i];
        }
        const span = maxV - minV;
        const toX = (i) => padL + (i / (pts.length - 1)) * plotW;
        const toY = (v) => (span > 1e-9 ? (padT + (1 - (v - minV) / span) * plotH) : (padT + plotH / 2));

        const coords = [];
        for (let i = 0; i < pts.length; i++) {
            coords.push(`${toX(i).toFixed(1)},${toY(pts[i]).toFixed(1)}`);
        }
        const polyPts = coords.join(' ');
        const baseY = toY(pts[0]).toFixed(1);
        const lastX = toX(pts.length - 1).toFixed(1);
        const lastY = toY(pts[pts.length - 1]).toFixed(1);
        const botY = (padT + plotH).toFixed(1);
        const areaPts = `${padL.toFixed(1)},${botY} ${polyPts} ${lastX},${botY}`;

        return `
            <div class="tvp-hp-spark-meta">
                <span class="tvp-hp-spark-lbl ${isReal60d ? 'is-real' : ''}">${esc(labelText)}</span>
                <span class="tvp-hp-spark-pct ${pctCls}">${esc(pctStr)}</span>
            </div>
            <svg class="tvp-hp-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" data-spark-mode="${isReal60d ? '60d' : '3d'}" data-spark-pts="${pts.length}">
                <defs>
                    <linearGradient id="tvp-hp-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="${strokeCol}" stop-opacity="0.24" />
                        <stop offset="100%" stop-color="${strokeCol}" stop-opacity="0.01" />
                    </linearGradient>
                </defs>
                <line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="rgba(148,163,184,0.34)" stroke-width="1" stroke-dasharray="2.5 2.5" />
                <polygon fill="url(#tvp-hp-grad)" points="${areaPts}" />
                <polyline fill="none" stroke="${strokeCol}" stroke-width="${isReal60d ? '1.85' : '2.1'}" stroke-linecap="round" stroke-linejoin="round" points="${polyPts}" />
                <circle cx="${lastX}" cy="${lastY}" r="2.8" fill="${strokeCol}" />
            </svg>
        `;
    }

    function cancelHoverSparkFetch() {
        if (_hoverSparkFetchTimer) {
            clearTimeout(_hoverSparkFetchTimer);
            _hoverSparkFetchTimer = null;
        }
        if (_hoverSparkAbort) {
            try { _hoverSparkAbort.abort(); } catch (e) {}
            _hoverSparkAbort = null;
        }
    }
    function ensureHoverStockLookup() {
        if (_hoverAllStocksMap || _hoverLoadingStocks) return;
        _hoverLoadingStocks = true;
        const pAll = (Array.isArray(window.allStocks) && window.allStocks.length > 50)
            ? Promise.resolve(window.allStocks)
            : fetch('data/all_stocks.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
        const pCr = (window._dajavataCryptoDeskCache && Array.isArray(window._dajavataCryptoDeskCache.kimp_rows))
            ? Promise.resolve(window._dajavataCryptoDeskCache)
            : fetch('data/crypto_desk_cache.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
        Promise.all([pAll, pCr]).then(([allD, crD]) => {
            const map = new Map();
            const arr = Array.isArray(allD) ? allD : (allD && Array.isArray(allD.stocks) ? allD.stocks : []);
            arr.forEach(s => {
                if (!s || !s.code) return;
                map.set(String(s.code).toUpperCase(), s);
            });
            const kRows = (crD && Array.isArray(crD.kimp_rows)) ? crD.kimp_rows : [];
            kRows.forEach(r => {
                if (!r || !r.symbol) return;
                const sym = String(r.symbol).toUpperCase();
                map.set(`KRW-${sym}`, {
                    code: `KRW-${sym}`,
                    name: r.name_ko || sym,
                    market: 'UPBIT',
                    current_price: Number(r.upbit_krw || 0),
                    day1: Number(r.chg_24h || 0),
                    day3: Number(r.chg_24h || 0),
                    kimp: Number(r.kimp_pct)
                });
            });
            _hoverAllStocksMap = map;
            if (typeof _hoverOnStocksReady === 'function') {
                try { _hoverOnStocksReady(); } catch (e) {}
            }
        }).finally(() => { _hoverLoadingStocks = false; });
    }

    function initSymbolHoverPreview() {
        if (document.getElementById('tvp-hover-preview')) return;
        const card = document.createElement('div');
        card.id = 'tvp-hover-preview';
        card.className = 'tvp-hover-preview';
        card.setAttribute('role', 'tooltip');
        card.style.display = 'none';
        document.body.appendChild(card);

        let showTimer = null;
        let hideTimer = null;
        let activeAnchor = null;
        let activeMeta = null;

        const hidePreview = () => {
            clearTimeout(showTimer);
            clearTimeout(hideTimer);
            cancelHoverSparkFetch();
            activeAnchor = null;
            activeMeta = null;
            card.style.display = 'none';
        };
        const scheduleHide = () => {
            clearTimeout(showTimer);
            clearTimeout(hideTimer);
            hideTimer = setTimeout(hidePreview, 170);
        };

        const resolveTrigger = (el) => {
            if (!el || !el.closest) return null;
            if (el.closest('#tvp-hover-preview, #cs-chart-canvas-box, #tvd-rail, #tvd-drawer, #dj-topnav')) return null;
            const hit = el.closest('[data-qh-chart-code], [data-scr-code], [data-scr-card-code], [data-stock-code], [data-tvtm-code], [data-mh-tri-code], .stock-link[data-code], tr[data-code]');
            if (!hit) return null;
            const code = String(
                hit.getAttribute('data-qh-chart-code')
                || hit.getAttribute('data-scr-code')
                || hit.getAttribute('data-scr-card-code')
                || hit.getAttribute('data-stock-code')
                || hit.getAttribute('data-tvtm-code')
                || hit.getAttribute('data-mh-tri-code')
                || hit.getAttribute('data-code')
                || ''
            ).trim().toUpperCase();
            if (!code || code.length > 14) return null;
            const name = String(
                hit.getAttribute('data-qh-chart-name')
                || hit.getAttribute('data-scr-name')
                || hit.getAttribute('data-scr-card-name')
                || hit.getAttribute('data-stock-name')
                || hit.getAttribute('data-tvtm-name')
                || hit.getAttribute('data-name')
                || ''
            ).trim();
            return { el: hit, code, name };
        };

        const showForAnchor = (anchorEl, code, fallbackName) => {
            if (!anchorEl || !code) return;
            if (document.body && document.body.classList.contains('tv2-replay-blind')) return;
            activeMeta = { anchorEl, code, fallbackName };
            _hoverOnStocksReady = () => {
                if (activeMeta && card.style.display !== 'none' && activeMeta.anchorEl && activeMeta.anchorEl.isConnected) {
                    showForAnchor(activeMeta.anchorEl, activeMeta.code, activeMeta.fallbackName);
                }
            };
            ensureHoverStockLookup();
            const quotes = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function')
                ? window.DajavataLiveQuotes.getAllQuotes()
                : {};
            const live = quotes[code] || null;
            const meta = (_hoverAllStocksMap && _hoverAllStocksMap.get(code)) || null;
            const name = fallbackName || (meta && meta.name) || (live && live.name) || code;
            const px = (live && Number(live.price) > 0) ? Number(live.price) : Number((meta && (meta.current_price || meta.price)) || 0);
            const liveChg = live != null ? (live.chg != null ? live.chg : live.changeRate) : null;
            const d1 = (liveChg != null && Number.isFinite(Number(liveChg)))
                ? Number(liveChg)
                : (meta && meta.day1 != null && Number.isFinite(Number(meta.day1)) ? Number(meta.day1) : null);
            const d3 = (meta && meta.day3 != null && Number.isFinite(Number(meta.day3))) ? Number(meta.day3) : (d1 != null ? d1 : 0);
            // [v206 P1-7] Derive 52W drawdown properly: all_stocks.json stores high52 as upside % to 52W high (not KRW price)
            const off52 = (() => {
                if (meta && meta.offHigh52 != null && Number.isFinite(Number(meta.offHigh52))) return Number(meta.offHigh52);
                const h52Px = meta ? Number(meta.high52_price || meta.yearHigh || 0) : 0;
                if (h52Px > 0 && px > 0) return ((px - h52Px) / h52Px) * 100;
                if (meta && meta.high52 != null && Number.isFinite(Number(meta.high52))) {
                    const h52 = Number(meta.high52);
                    if (h52 >= 0) return -(100 * h52) / (100 + h52);
                    if (h52 < 0 && h52 > -99.5) return h52;
                }
                return null;
            })();
            const isCrypto = code.startsWith('KRW-');
            const isUs = !isCrypto && (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(code) : /^[A-Z][A-Z0-9.-]{0,6}$/.test(code));
            const mktTag = isCrypto ? 'UPBIT' : (meta && meta.market ? meta.market : (isUs ? 'US' : 'KRX'));

            const d1Num = d1 != null ? d1 : 0;
            const d1Cls = d1 == null ? '' : (d1 > 0 ? 'is-up' : (d1 < 0 ? 'is-down' : ''));
            const d1Str = d1 == null ? '-' : `${d1 > 0 ? '+' : ''}${d1.toFixed(2)}%`;
            const pos52 = off52 == null ? 50 : Math.max(4, Math.min(98, 100 + off52 * 1.45));
            const pos52Title = off52 == null ? '' : `52주 고점 대비 ${off52.toFixed(1)}%`;

            // [v238] Honest auto-scaled 3-day fallback + async 60-trading-day real closing price sparkline
            const cachedSpark = getFreshHoverSpark(code);
            const fb = buildHonestFallbackSeries(d1Num, d3, isCrypto);
            let sparkHtml = '';
            if (cachedSpark && !cachedSpark.unavailable && cachedSpark.closes.length >= 5) {
                const cl = cachedSpark.closes;
                const pct60 = cl[0] > 0 ? ((cl[cl.length - 1] - cl[0]) / cl[0]) * 100 : 0;
                sparkHtml = renderSparkBoxHtml(cl, pct60, `최근 ${cl.length}거래일 종가`, true);
            } else {
                const initLbl = cachedSpark ? fb.baseLabel : `${fb.baseLabel} · 60일 로딩…`;
                sparkHtml = renderSparkBoxHtml(fb.series, fb.pct, initLbl, false);
            }

            const wl = loadWatchlist();
            const isWatched = wl.some(w => String(w.code || '').toUpperCase() === code);
            const perStr = (meta && Number(meta.PER) > 0) ? `${Number(meta.PER).toFixed(1)}x` : '-';
            const pbrStr = (meta && Number(meta.PBR) > 0) ? `${Number(meta.PBR).toFixed(2)}x` : '-';
            const mcStr = (meta && Number(meta.marcap) > 0)
                ? (meta.marcap >= 1e12 ? `${(meta.marcap / 1e12).toFixed(1)}조` : `${Math.round(meta.marcap / 1e8).toLocaleString()}억`)
                : (isCrypto && meta && Number.isFinite(meta.kimp) ? `${meta.kimp >= 0 ? '+' : ''}${meta.kimp.toFixed(2)}%` : '-');

            card.innerHTML = `
                <div class="tvp-hp-head">
                    <div class="tvp-hp-title-wrap">
                        <strong class="tvp-hp-name">${esc(name)}</strong>
                        <span class="tvp-hp-sub">${esc(code)} · ${esc(mktTag)}</span>
                    </div>
                    <div class="tvp-hp-px-wrap">
                        <div class="tvp-hp-px">${esc(fmtAssetPx(px, code))}</div>
                        <div class="tvp-hp-chg ${d1Cls}">${esc(d1Str)}</div>
                    </div>
                </div>
                <div id="tvp-hp-spark-box" class="tvp-hp-spark-box">${sparkHtml}</div>
                ${off52 != null ? `<div class="tvp-hp-52w" title="${esc(pos52Title)}"><div class="tvp-hp-52w-fill" style="width:${pos52.toFixed(0)}%;"></div></div>` : ''}
                <div class="tvp-hp-metrics">
                    <span>${isCrypto ? '김프' : '시총'} <b>${esc(mcStr)}</b></span>
                    <span>PER <b>${esc(perStr)}</b></span>
                    <span>PBR <b>${esc(pbrStr)}</b></span>
                </div>
                <div class="tvp-hp-acts">
                    <button type="button" class="tvp-hp-btn is-pri" id="tvp-hp-open-chart">📈 차트 열기</button>
                    <button type="button" class="tvp-hp-btn" id="tvp-hp-toggle-watch">${isWatched ? '★ 관심 해제' : '⭐ 관심 추가'}</button>
                </div>
            `;

            // Trigger 60-day real candle upgrade only if not yet cached and user dwells >=120ms beyond reveal (420ms total)
            cancelHoverSparkFetch();
            if (!cachedSpark) {
                _hoverSparkFetchTimer = setTimeout(() => {
                    _hoverSparkFetchTimer = null;
                    if (!activeMeta || activeMeta.code !== code || card.style.display === 'none') return;
                    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
                    _hoverSparkAbort = ac;
                    const toId = ac ? setTimeout(() => { try { ac.abort(); } catch (e) {} }, 12000) : null;
                    fetch(`${getHoverApiBase()}/api/chart/${encodeURIComponent(code)}?periodType=dayCandle`, ac ? { signal: ac.signal } : {})
                        .then(r => (r && r.ok ? r.json() : null))
                        .then(payload => {
                            const closes = extractValidCloses(payload, HOVER_SPARK_BARS);
                            if (closes.length >= 5) {
                                setHoverSparkCache(code, { closes, unavailable: false, ts: Date.now() });
                                if (activeMeta && activeMeta.code === code && card.style.display !== 'none') {
                                    const box = card.querySelector('#tvp-hp-spark-box');
                                    if (box) {
                                        const pct60 = closes[0] > 0 ? ((closes[closes.length - 1] - closes[0]) / closes[0]) * 100 : 0;
                                        box.innerHTML = renderSparkBoxHtml(closes, pct60, `최근 ${closes.length}거래일 종가`, true);
                                    }
                                }
                            } else {
                                setHoverSparkCache(code, { closes: [], unavailable: true, ts: Date.now() });
                                if (activeMeta && activeMeta.code === code && card.style.display !== 'none') {
                                    const lbl = card.querySelector('.tvp-hp-spark-lbl');
                                    if (lbl) lbl.textContent = fb.baseLabel;
                                }
                            }
                        })
                        .catch((err) => {
                            if (err && err.name === 'AbortError') return;
                            setHoverSparkCache(code, { closes: [], unavailable: true, ts: Date.now() });
                            if (activeMeta && activeMeta.code === code && card.style.display !== 'none') {
                                const lbl = card.querySelector('.tvp-hp-spark-lbl');
                                if (lbl) lbl.textContent = fb.baseLabel;
                            }
                        })
                        .finally(() => {
                            if (toId) clearTimeout(toId);
                            if (_hoverSparkAbort === ac) _hoverSparkAbort = null;
                        });
                }, 120);
            }

            card.querySelector('#tvp-hp-open-chart').addEventListener('click', (ev) => {
                ev.stopPropagation();
                hidePreview();
                openInScanner(code, name);
            });
            card.querySelector('#tvp-hp-toggle-watch').addEventListener('click', (ev) => {
                ev.stopPropagation();
                const curList = loadWatchlist();
                const exists = curList.some(w => String(w.code || '').toUpperCase() === code);
                const next = exists
                    ? curList.filter(w => String(w.code || '').toUpperCase() !== code)
                    : [{
                        id: 'wl-' + code + '-' + Date.now(),
                        code,
                        name,
                        market: mktTag,
                        lastPrice: px || 0,
                        lastDay1: d1 != null ? d1 : 0,
                        price: px || 0,
                        day1: d1 != null ? d1 : 0,
                        direction: 'long',
                        targetPrice: 0,
                        stopPrice: 0,
                        addedAt: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
                    }, ...curList];
                try { localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next.slice(0, 60))); } catch (e) {}
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated'));
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-changed'));
                ev.currentTarget.textContent = exists ? '⭐ 관심 추가' : '★ 관심 해제';
            });

            card.style.display = 'block';
            const aRect = anchorEl.getBoundingClientRect();
            const cW = card.offsetWidth || 256;
            const cH = card.offsetHeight || 168;
            const maxRight = window.innerWidth - (document.body.classList.contains('tvd-rail-visible') ? 54 : 12);
            let left = aRect.left + Math.min(24, aRect.width * 0.2);
            if (left + cW > maxRight) left = Math.max(12, maxRight - cW);
            let top = aRect.bottom + 8;
            if (top + cH > window.innerHeight - 12) top = Math.max(60, aRect.top - cH - 8);
            card.style.left = `${Math.round(left)}px`;
            card.style.top = `${Math.round(top)}px`;
        };

        card.addEventListener('mouseenter', () => clearTimeout(hideTimer));
        card.addEventListener('mouseleave', scheduleHide);

        document.addEventListener('mouseover', (e) => {
            if (window.innerWidth < 1024) return;
            if (document.body && document.body.classList.contains('tv2-replay-blind')) return;
            const trig = resolveTrigger(e.target);
            if (!trig) return;
            if (activeAnchor === trig.el) {
                clearTimeout(hideTimer);
                return;
            }
            activeAnchor = trig.el;
            clearTimeout(showTimer);
            clearTimeout(hideTimer);
            showTimer = setTimeout(() => {
                if (activeAnchor === trig.el && trig.el.isConnected) {
                    showForAnchor(trig.el, trig.code, trig.name);
                }
            }, 300);
        });
        document.addEventListener('mouseout', (e) => {
            if (!activeAnchor) return;
            const rel = e.relatedTarget;
            if (rel && (card.contains(rel) || activeAnchor.contains(rel))) return;
            scheduleHide();
        });
        window.addEventListener('scroll', hidePreview, true);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && card.style.display !== 'none') hidePreview();
            // [v219 Track A/C] Alt+] toggles Right Dock drawer cleanly on PC (>=1280px)
            if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === ']') {
                const ae = document.activeElement;
                if (ae && (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable)) return;
                if (!isDesktopDockViewport()) return;
                e.preventDefault();
                if (dockState.railHidden) {
                    dockState.railHidden = false;
                    try { localStorage.setItem(DOCK_HIDDEN_KEY, '0'); } catch (err) {}
                    syncDockVisibility();
                    toggleTab('watch');
                } else if (dockState.activeTab) {
                    closeDrawer();
                } else {
                    toggleTab('watch');
                }
            }
        });

        window.DajavataSymbolPreview = {
            showForElement: (el, code, name) => showForAnchor(el, code, name),
            hide: hidePreview,
            isOpen: () => card.style.display !== 'none',
            buildFallbackSeries: buildHonestFallbackSeries,
            renderSparkHtml: renderSparkBoxHtml,
            getCacheSize: () => _hoverSparkCache.size,
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.DajavataRightDock = {
        __loaded: true,
        openTab: (tabId) => {
            dockState.activeTab = null;
            toggleTab(tabId);
        },
        close: closeDrawer,
        refresh: () => {
            updateRailAlertBadge();
            updateRailCalBadge();
            if (dockState.activeTab) renderDrawerBody();
        },
        getState: () => ({ ...dockState }),
    };
})();
