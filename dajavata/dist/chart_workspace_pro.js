/* ==========================================================================
   DAJAVATA v168 Chart Workspace Pro (chart_workspace_pro.js)
   - CS-01: Scanner Multi-Tab Strip (up to 6 tabs) + 4-Color Priority Flags
   - CS-02: Floating Cursor Data Window + Drawings/Indicators Object Tree
   - CS-04: Ratio Expression Candles (A/B) + Heikin-Ashi / Line / Area / Baseline + Visible High/Low Callouts
   - CS-13: Presenter Laser Pointer Mode (auto-fading crimson beam canvas)
   - CS-LIVE: Intraday Main Chart Lightweight Live Tick + 1s Bar-Close Countdown
   ========================================================================== */
(function () {
    'use strict';

    const FLAG_ORDER = ['none', 'red', 'orange', 'green', 'blue'];
    const FLAG_META = {
        red: { label: '🔴 즉시매매', emoji: '🔴', color: '#ef4444' },
        orange: { label: '🟠 돌파대기', emoji: '🟠', color: '#f97316' },
        green: { label: '🟢 보유중', emoji: '🟢', color: '#10b981' },
        blue: { label: '🔵 장기관찰', emoji: '🔵', color: '#3b82f6' }
    };

    const DRAW_TYPE_KO = {
        trendline: '추세선',
        horizontal: '수평선',
        vertical: '수직선',
        ray: '반직선',
        channel: '평행채널',
        fibonacci: '피보나치 되돌림',
        fib_extension: '추세 기반 피보나치 확장',
        fib_channel: '피보나치 채널',
        fib_time_trend: '추세 기반 피보나치 시간',
        fib_timezone: '피보나치 시간대',
        fib_fan: '피보나치 부채꼴',
        fib_circles: '피보나치 원',
        fib_spiral: '피보나치 나선',
        fib_arcs: '피보나치 호',
        fib_wedge: '피보나치 쐐기',
        pitchfan: '피치팬',
        gann_box: '간 박스',
        gann_square: '간 정사각형',
        gann_square_fixed: '간 정사각형(고정)',
        gann_fan: '간 팬',
        xabcd: 'XABCD 패턴',
        cypher: '사이퍼 패턴',
        abcd: 'ABCD 패턴',
        head_shoulders: '헤드앤숄더',
        triangle_pattern: '삼각형 패턴',
        three_drives: '쓰리 드라이브',
        elliott_15: '엘리엇 충격파',
        elliott_abc: '엘리엇 조정파',
        elliott_triangle: '엘리엇 삼각 파동',
        elliott_double: '엘리엇 이중 조합',
        elliott_triple: '엘리엇 삼중 조합',
        cycle_lines: '주기선',
        time_cycles: '시간 주기',
        sine_line: '사인지선',
        box: '매물대 박스',
        rect: '박스영역',
        circle: '원형',
        text: '텍스트 메모',
        brush: '자유 브러시',
        long_pos: '롱 포지션',
        short_pos: '숏 포지션',
        ruler: '가격·기간 측정',
        measure: '가격·기간 측정',
        avwap_anchor: '앵커드 VWAP'
    };

    const ws = {
        activeFlagFilter: 'all',
        activeQuickFilter: 'all', // 'all' | 'near_high52' | 'near_low52' | 'big_move5' | 'large_cap' | 'dual_buy'
        drawerOpen: false,
        drawerTab: 'data', // 'data' | 'objects'
        lastHoverBar: null,
        chartType: 'candle', // 'candle' | 'hollow' | 'heikin' | 'bar' | 'renko' | 'line' | 'area' | 'baseline'
        prevCloseColor: (() => {
            try { return localStorage.getItem('dajavata_tv2_prevclose_v1') === '1'; } catch (e) { return false; }
        })(),
        priceScaleMode: 0, // 0=Normal, 1=Log, 2=Percentage, 3=IndexedTo100
        altSeries: null,
        altSeriesChart: null,
        splitAltSeries: null,
        splitAltChart: null,
        ratioActive: false,
        ratioLabel: '',
        ratioOriginalCandles: null,
        showVisibleHL: true,
        hlBoundChart: null,
        hlRaf: 0,
        laserActive: false,
        laserPoints: [],
        laserRaf: 0,
        livePaused: false,
        livePollTimer: null,
        liveCountdownTimer: null,
        liveInFlight: false,
        lastLivePrice: null,
        upbitWs: null,
        upbitWsCode: '',
        upbitWsConnected: false,
        upbitListWs: null,
        crosshairBoundChart: null,
        uiMounted: false
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getUx() {
        return window.DajavataWorkspaceUX || null;
    }

    function getCandleColors() {
        const ux = getUx();
        if (ux && typeof ux.getCandleColors === 'function') return ux.getCandleColors();
        return { up: '#ef4444', down: '#3b82f6', upBorder: '#ef4444', downBorder: '#3b82f6', upText: '#ef4444', downText: '#3b82f6', mode: 'kr' };
    }

    function getScannerState() {
        try {
            if (window.ChartScanner && window.ChartScanner._p0TestHooks && typeof window.ChartScanner._p0TestHooks.getState === 'function') {
                return window.ChartScanner._p0TestHooks.getState();
            }
        } catch (e) {}
        return null;
    }

    function isScannerVisible() {
        const fv = document.getElementById('formula-vault-container');
        if (fv && fv.style.display !== 'none' && fv.offsetParent !== null) return false;
        const el = document.getElementById('chart-scanner-container');
        return !!(el && el.style.display !== 'none' && el.offsetParent !== null);
    }

    function isUsCode(code) {
        if (typeof window.dajavataIsUsStock === 'function') return window.dajavataIsUsStock(code);
        const c = String(code || '').trim().toUpperCase();
        if (/^\d{6}$/.test(c) || /^Q\d{6}$/.test(c) || /^[0-9][0-9A-Z]{5}$/.test(c)) return false;
        return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c);
    }

    function isCryptoCode(code) {
        return String(code || '').trim().toUpperCase().startsWith('KRW-');
    }

    function fmtPrice(v, isUs) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '-';
        if (ws.ratioActive) return n.toFixed(4);
        if (n > 0 && n < 1 && typeof window.dajavataFormatAssetPrice === 'function') {
            const stNow = getScannerState();
            const cd = stNow && stNow.currentStock ? stNow.currentStock.code : '';
            if (cd) return window.dajavataFormatAssetPrice(n, cd, stNow.currentStock.market);
        }
        if (isUs) {
            return n < 1 ? `$${n.toFixed(4)}` : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
        if (n > 0 && n < 10) return `${n.toFixed(4)}원`;
        if (n > 0 && n < 1000) return `${n.toFixed(2)}원`;
        return `${Math.round(n).toLocaleString('ko-KR')}원`;
    }

    function fmtNum(v, dec = 2) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '-';
        return n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }

    function fmtTime(t) {
        if (t == null) return '-';
        if (typeof t === 'string') return t;
        if (typeof t === 'number' && Number.isFinite(t)) {
            const d = new Date(t * 1000 + 9 * 3600 * 1000);
            const y = d.getUTCFullYear();
            const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
            const da = String(d.getUTCDate()).padStart(2, '0');
            const hh = String(d.getUTCHours()).padStart(2, '0');
            const mm = String(d.getUTCMinutes()).padStart(2, '0');
            return `${y}-${mo}-${da} ${hh}:${mm} KST`;
        }
        if (typeof t === 'object' && t.year && t.month && t.day) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t);
    }

    function getApiHost() {
        return (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
            ? 'http://localhost:8001'
            : 'https://dajavata-backend.onrender.com';
    }

    // =========================================================================
    // CS-01: Multi-Tab Strip & 4-Color Priority Flags
    // =========================================================================
    function syncActiveStockIntoTabs(stock) {
        // [v243 Z08] Never persist secret blind drill stock into user's localStorage tab list
        if (document.body && document.body.classList.contains('tv2-replay-blind')) return;
        const ux = getUx();
        if (!ux || !stock || !stock.code) return;
        const code = String(stock.code).trim().toUpperCase();
        const name = String(stock.name || code).trim();
        let tabs = ux.getTabs();
        const existing = tabs.find(t => t.code === code);
        if (existing) {
            existing.name = name;
        } else {
            if (tabs.length >= 6) {
                const unpinnedIdx = tabs.findIndex(t => !t.pinned);
                if (unpinnedIdx >= 0) tabs.splice(unpinnedIdx, 1);
                else tabs.shift();
            }
            tabs.push({ code, name, pinned: false });
        }
        ux.setTabs(tabs);
        renderTabStrip();
    }

    function renderTabStrip() {
        const headerEl = document.getElementById('cs-stock-header');
        if (!headerEl || !headerEl.parentNode) return;
        let strip = document.getElementById('cwp-tab-strip');
        if (!strip) {
            strip = document.createElement('div');
            strip.id = 'cwp-tab-strip';
            strip.className = 'cwp-tab-strip';
            strip.setAttribute('role', 'tablist');
            strip.setAttribute('aria-label', '열린 차트 종목 멀티탭');
            headerEl.parentNode.insertBefore(strip, headerEl);
        }
        const ux = getUx();
        if (!ux) return;
        // [v243 Z08] Keep multi-tab strip blind-safe across theme toggles / re-renders
        if (document.body && document.body.classList.contains('tv2-replay-blind')) {
            strip.style.display = 'flex';
            strip.innerHTML = `<div class="cwp-tab-chip active" role="tab" aria-selected="true" title="블라인드 리플레이 훈련 중"><span>🙈 자산 A (블라인드)</span></div>`;
            return;
        }
        const tabs = ux.getTabs();
        const st = getScannerState();
        const activeCode = String((st && st.currentStock && st.currentStock.code) || (st && st.selectedStockCode) || '').trim().toUpperCase();
        const flags = ux.getFlags();

        if (!tabs.length && activeCode) {
            syncActiveStockIntoTabs(st.currentStock || { code: activeCode, name: activeCode });
            return;
        }
        if (!tabs.length) {
            strip.style.display = 'none';
            return;
        }
        strip.style.display = 'flex';
        strip.innerHTML = tabs.map(t => {
            const isActive = t.code === activeCode;
            const flag = flags[t.code];
            const flagDot = flag ? `<span class="cwp-flag-dot-inline ${esc(flag)}" title="${esc(FLAG_META[flag] ? FLAG_META[flag].label : flag)}"></span>` : '';
            const pinBadge = t.pinned ? `<span class="cwp-tab-pin-ico" title="고정된 탭 (다시 '+ 탭 고정' 클릭 시 해제)">📌</span>` : '';
            return `
                <div class="cwp-tab-chip${isActive ? ' active' : ''}${t.pinned ? ' is-pinned' : ''}" role="tab" aria-selected="${isActive ? 'true' : 'false'}" data-cwp-tab="${esc(t.code)}" title="${esc(t.name)} (${esc(t.code)}) · 클릭 시 즉시 전환">
                    ${pinBadge}${flagDot}
                    <span>${esc(t.name)}</span>
                    ${tabs.length > 1 ? `<button type="button" class="cwp-tab-close" data-cwp-tab-close="${esc(t.code)}" aria-label="${esc(t.name)} 탭 닫기">×</button>` : ''}
                </div>
            `;
        }).join('') + `
            <button type="button" class="cwp-tab-add" id="cwp-tab-pin-btn" title="현재 종목 멀티탭 고정/해제">+ 탭 고정</button>
        `;

        strip.querySelectorAll('[data-cwp-tab]').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target && e.target.closest('[data-cwp-tab-close]')) return;
                const cd = el.getAttribute('data-cwp-tab');
                if (cd && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                    window.ChartScanner.selectStock(cd);
                }
            });
        });

        strip.querySelectorAll('[data-cwp-tab-close]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const cd = btn.getAttribute('data-cwp-tab-close');
                const next = ux.getTabs().filter(t => t.code !== cd);
                ux.setTabs(next);
                if (cd === activeCode && next.length > 0 && window.ChartScanner && typeof window.ChartScanner.selectStock === 'function') {
                    window.ChartScanner.selectStock(next[next.length - 1].code);
                } else {
                    renderTabStrip();
                }
            });
        });

        const pinBtn = document.getElementById('cwp-tab-pin-btn');
        if (pinBtn) {
            pinBtn.addEventListener('click', () => {
                const cur = getScannerState();
                const curStock = cur && cur.currentStock;
                if (!curStock || !curStock.code) return;
                const list = ux.getTabs();
                const cd = String(curStock.code).trim().toUpperCase();
                const found = list.find(t => t.code === cd);
                if (found) found.pinned = !found.pinned;
                else list.push({ code: cd, name: curStock.name || cd, pinned: true });
                ux.setTabs(list);
                renderTabStrip();
            });
        }
    }

    function mountFlagFilterBar() {
        const stockList = document.getElementById('cs-stock-list');
        if (!stockList || !stockList.parentNode) return;
        let bar = document.getElementById('cwp-flag-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'cwp-flag-bar';
            bar.className = 'cwp-flag-bar';
            bar.setAttribute('aria-label', '관심종목 색상 깃발 필터');
            stockList.parentNode.insertBefore(bar, stockList);
        }
        const ux = getUx();
        const flags = ux ? ux.getFlags() : {};
        const counts = { red: 0, orange: 0, green: 0, blue: 0 };
        Object.values(flags).forEach(c => { if (counts[c] != null) counts[c]++; });

        const btns = [
            { k: 'all', lbl: '깃발 전체' },
            { k: 'red', lbl: `🔴 ${counts.red}` },
            { k: 'orange', lbl: `🟠 ${counts.orange}` },
            { k: 'green', lbl: `🟢 ${counts.green}` },
            { k: 'blue', lbl: `🔵 ${counts.blue}` }
        ];
        bar.innerHTML = btns.map(b => `
            <button type="button" class="cwp-flag-filter-btn${ws.activeFlagFilter === b.k ? ' active' : ''}" data-cwp-flag-filter="${b.k}" title="${b.k === 'all' ? '모든 종목 표시' : (FLAG_META[b.k].label + ' 필터 (종목 우클릭으로 깃발 지정)')}">${b.lbl}</button>
        `).join('');

        bar.querySelectorAll('[data-cwp-flag-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                ws.activeFlagFilter = btn.getAttribute('data-cwp-flag-filter') || 'all';
                mountFlagFilterBar();
                if (window.ChartScanner && typeof window.ChartScanner.refreshStockList === 'function') {
                    window.ChartScanner.refreshStockList();
                }
                decorateStockListFlags();
            });
        });

        // [v169 CS-10] 1-Click Practical Screener Quick-Filter Chips
        let qbar = document.getElementById('cwp-quick-filter-bar');
        if (!qbar && bar.parentNode) {
            qbar = document.createElement('div');
            qbar.id = 'cwp-quick-filter-bar';
            qbar.className = 'cwp-quick-filter-bar';
            qbar.setAttribute('aria-label', '스캐너 1클릭 실전 퀵 필터');
            bar.parentNode.insertBefore(qbar, bar.nextSibling);
        }
        if (qbar) {
            const qBtns = [
                { k: 'all', lbl: '퀵필터 전체', tip: '퀵 필터 해제' },
                { k: 'near_high52', lbl: '🔥 52주고가-5%', tip: '52주 신고가 대비 5% 이내 근접 종목' },
                { k: 'near_low52', lbl: '🧊 52주저점+10%', tip: '52주 신저가 대비 10% 이내 바닥권 종목' },
                { k: 'big_move5', lbl: '⚡ ±5%급변동', tip: '당일 등락률 절대값 5% 이상 강변동 종목' },
                { k: 'large_cap', lbl: '💰 대형주', tip: '시가총액 상위 대형주(KR 3조↑ / US 대형)' },
                { k: 'dual_buy', lbl: '🤝 수급·강세', tip: '쌍끌이 수급 또는 강세 시그널 표기 종목' }
            ];
            qbar.innerHTML = qBtns.map(b => `
                <button type="button" class="cwp-qfilter-btn${ws.activeQuickFilter === b.k ? ' active' : ''}" data-cwp-qf="${b.k}" title="${b.tip}">${b.lbl}</button>
            `).join('');
            qbar.querySelectorAll('[data-cwp-qf]').forEach(btn => {
                btn.addEventListener('click', () => {
                    ws.activeQuickFilter = btn.getAttribute('data-cwp-qf') || 'all';
                    mountFlagFilterBar();
                    if (window.ChartScanner && typeof window.ChartScanner.refreshStockList === 'function') {
                        window.ChartScanner.refreshStockList();
                    }
                    decorateStockListFlags();
                });
            });
        }
    }

    let _poolMapRef = null;
    let _poolMapLen = -1;
    let _poolByCode = new Map();
    function getGlobalStockObjByCode(code) {
        const pool = Array.isArray(window.allStocks) ? window.allStocks : [];
        if (pool !== _poolMapRef || pool.length !== _poolMapLen) {
            _poolMapRef = pool;
            _poolMapLen = pool.length;
            _poolByCode = new Map();
            for (let i = 0; i < pool.length; i++) {
                const s = pool[i];
                if (!s || !s.code) continue;
                const k = String(s.code).trim().toUpperCase();
                if (k && !_poolByCode.has(k)) _poolByCode.set(k, s);
            }
        }
        return _poolByCode.get(code) || null;
    }

    function matchesQuickFilter(code, itemEl, stockHint = null) {
        if (ws.activeQuickFilter === 'all') return true;
        const stObj = getGlobalStockObjByCode(code);
        const txt = itemEl
            ? (itemEl.textContent || '')
            : (stockHint ? `${stockHint.name || ''} ${stockHint.signalText || ''} ${stockHint.strategyName || ''} ${stockHint.theme || ''} ${stockHint.tradeAmount || ''}` : '');
        const pctMatch = itemEl ? txt.match(/([+-]?\d+(?:\.\d+)?)%/) : null;
        const domChg = pctMatch ? parseFloat(pctMatch[1]) : NaN;
        const hintChg = stockHint
            ? (stockHint.dailyChangeRate !== undefined && stockHint.dailyChangeRate !== null && stockHint.dailyChangeRate !== ''
                ? Number(stockHint.dailyChangeRate)
                : (stockHint.changeRate !== undefined && stockHint.changeRate !== null && stockHint.changeRate !== '' ? Number(stockHint.changeRate) : NaN))
            : NaN;
        const day1 = (stObj && stObj.day1 !== null && stObj.day1 !== undefined && stObj.day1 !== '' && Number.isFinite(Number(stObj.day1)))
            ? Number(stObj.day1)
            : (Number.isFinite(hintChg) ? hintChg : domChg);

        if (ws.activeQuickFilter === 'near_high52') {
            // [v246 P2-02] Strict exact 0~5.0% boundary (never 5.5%)
            const rawP = Number((stObj && stObj.current_price) || (stockHint && stockHint.price) || 0);
            const rawH52 = Number((stObj && (stObj.high52_price || stObj.w52_high)) || 0);
            if (rawP > 0 && rawH52 > 0) {
                const dist = 100 * (rawH52 - rawP) / rawH52;
                return dist >= 0 && dist <= 5.0;
            }
            if (stObj && stObj.high52 !== null && stObj.high52 !== undefined && stObj.high52 !== '' && Number.isFinite(Number(stObj.high52))) {
                const d = Number(stObj.high52);
                return d >= 0 && d <= 5.0;
            }
            if (stObj && stObj.neglect52 !== null && stObj.neglect52 !== undefined && stObj.neglect52 !== '' && Number.isFinite(Number(stObj.neglect52))) {
                const d = Number(stObj.neglect52);
                return d >= 0 && d <= 5.0;
            }
            return /52주\s*신고가|전고점\s*돌파/.test(txt);
        }
        if (ws.activeQuickFilter === 'near_low52') {
            // [v246 P2-02] Strict exact 0~10.0% boundary (never 10.5%)
            const rawP = Number((stObj && stObj.current_price) || (stockHint && stockHint.price) || 0);
            const rawL52 = Number((stObj && (stObj.low52_price || stObj.w52_low)) || 0);
            if (rawP > 0 && rawL52 > 0) {
                const dist = 100 * (rawP - rawL52) / rawL52;
                return dist >= 0 && dist <= 10.0;
            }
            if (stObj && stObj.low52 !== null && stObj.low52 !== undefined && stObj.low52 !== '' && Number.isFinite(Number(stObj.low52))) {
                const d = Math.abs(Number(stObj.low52));
                return d <= 10.0;
            }
            return /바닥|저점|과매도/.test(txt);
        }
        if (ws.activeQuickFilter === 'big_move5') {
            return Number.isFinite(day1) && Math.abs(day1) >= 5.0;
        }
        if (ws.activeQuickFilter === 'large_cap') {
            if (stObj && stObj.marcap !== null && stObj.marcap !== undefined && stObj.marcap !== '' && Number.isFinite(Number(stObj.marcap))) return Number(stObj.marcap) >= 3e12;
            if (stockHint && Number(stockHint.marcap) > 0) return Number(stockHint.marcap) >= 3e12;
            const capMatch = txt.match(/시총\s*([\d.]+)\s*조/);
            return !!(capMatch && parseFloat(capMatch[1]) >= 3.0);
        }
        if (ws.activeQuickFilter === 'dual_buy') {
            return /쌍끌이|외인|기관|강세|매수|돌파/.test(txt);
        }
        return true;
    }

    function getQuickFilterReason(code, stockHint = null) {
        const qf = ws.activeQuickFilter || 'all';
        if (qf === 'all') return '';
        if (qf === 'dual_buy') {
            const sig = String((stockHint && stockHint.signalText) || '');
            const strat = String((stockHint && stockHint.strategyName) || '');
            const name = String((stockHint && stockHint.name) || '');
            const theme = String((stockHint && stockHint.theme) || '');
            const rx = /쌍끌이|외인|기관|강세|매수|돌파/;
            if (rx.test(sig)) return `수급·강세 통과: 신호 문구(${sig.slice(0, 32)})`;
            if (rx.test(strat)) return `수급·강세 통과: 전략명(${strat})`;
            if (rx.test(theme)) return `수급·강세 통과: 테마(${theme})`;
            if (rx.test(name)) return `수급·강세 통과: 종목명(${name})`;
            return '수급·강세 필터 통과';
        }
        return '';
    }

    function matchesListFiltersForStock(stock) {
        if (!stock || !stock.code) return true;
        const code = String(stock.code).trim().toUpperCase();
        if (ws.activeFlagFilter !== 'all') {
            const ux = getUx();
            const flags = ux ? ux.getFlags() : {};
            const flag = flags[code] || 'none';
            if (flag !== ws.activeFlagFilter) return false;
        }
        return matchesQuickFilter(code, null, stock);
    }

    function cycleStockFlag(code) {
        const ux = getUx();
        if (!ux || !code) return;
        const key = String(code).trim().toUpperCase();
        const cur = ux.getFlags()[key] || 'none';
        const nextIdx = (FLAG_ORDER.indexOf(cur) + 1) % FLAG_ORDER.length;
        const nextColor = FLAG_ORDER[nextIdx];
        ux.setFlag(key, nextColor);
        mountFlagFilterBar();
        if (window.ChartScanner && typeof window.ChartScanner.refreshStockList === 'function') {
            window.ChartScanner.refreshStockList();
        }
        decorateStockListFlags();
        renderTabStrip();
    }

    function decorateStockListFlags() {
        const listEl = document.getElementById('cs-stock-list');
        if (!listEl) return;
        const isPreFiltered = listEl.dataset.cwpPreFiltered === '1';
        const ux = getUx();
        const flags = ux ? ux.getFlags() : {};
        const items = listEl.querySelectorAll('.cs-stock-item');
        items.forEach(item => {
            const code = String(item.getAttribute('data-code') || '').trim().toUpperCase();
            if (!code) return;
            const flag = flags[code] || 'none';

            // Attach clickable flag dot button once
            let dotBtn = item.querySelector('.cwp-flag-dot-btn');
            if (!dotBtn) {
                const nameEl = item.querySelector('.cs-stock-name, .cs-item-name, strong');
                if (nameEl && nameEl.parentNode) {
                    dotBtn = document.createElement('button');
                    dotBtn.type = 'button';
                    dotBtn.className = 'cwp-flag-dot-btn';
                    dotBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        cycleStockFlag(code);
                    });
                    nameEl.parentNode.insertBefore(dotBtn, nameEl);
                }
            }
            if (dotBtn) {
                dotBtn.setAttribute('data-flag', flag);
                dotBtn.textContent = flag === 'none' ? '○' : '';
                dotBtn.title = flag === 'none'
                    ? '클릭하여 색상 깃발 지정 (🔴즉시매매 · 🟠돌파대기 · 🟢보유중 · 🔵장기관찰)'
                    : `${FLAG_META[flag].label} (클릭하여 변경/해제)`;
                dotBtn.setAttribute('aria-label', dotBtn.title);
            }

            if (!item.dataset.cwpCtxBound) {
                item.dataset.cwpCtxBound = '1';
                item.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    cycleStockFlag(code);
                });
            }

            // [v247 Item 01] When ChartScanner.updateStockList() already filtered using full stock objects
            // (including strategyName), NEVER re-evaluate against stripped DOM textContent and hide rows.
            if (isPreFiltered) {
                if (item.style.display !== '') item.style.display = '';
            } else {
                const flagOk = (ws.activeFlagFilter === 'all') || (flag === ws.activeFlagFilter);
                const qfOk = matchesQuickFilter(code, item);
                item.style.display = (flagOk && qfOk) ? '' : 'none';
            }
        });
    }

    // =========================================================================
    // CS-04: Chart Types (Heikin-Ashi, Line, Area, Baseline), Ratio A/B & Visible H/L
    // =========================================================================
    function computeHeikinAshi(candles) {
        if (!Array.isArray(candles) || !candles.length) return [];
        const out = [];
        let prevHaOpen = null;
        let prevHaClose = null;
        for (let i = 0; i < candles.length; i++) {
            const c = candles[i];
            const o = Number(c.open);
            const h = Number(c.high);
            const l = Number(c.low);
            const cl = Number(c.close);
            if (![o, h, l, cl].every(Number.isFinite)) continue;
            const haClose = (o + h + l + cl) / 4;
            const haOpen = (prevHaOpen == null) ? (o + cl) / 2 : (prevHaOpen + prevHaClose) / 2;
            const haHigh = Math.max(h, haOpen, haClose);
            const haLow = Math.min(l, haOpen, haClose);
            out.push({
                ...c,
                open: haOpen,
                high: haHigh,
                low: haLow,
                close: haClose
            });
            prevHaOpen = haOpen;
            prevHaClose = haClose;
        }
        return out;
    }

    function clearAltSeries() {
        if (ws.altSeries && ws.altSeriesChart) {
            try { ws.altSeriesChart.removeSeries(ws.altSeries); } catch (e) {}
        }
        ws.altSeries = null;
        ws.altSeriesChart = null;
        const st = getScannerState();
        if (st) st._cwpAltSeries = null;
    }

    function getActiveSourceCandles() {
        const st = getScannerState();
        if (!st) return [];
        if (ws.ratioActive && Array.isArray(st._cwpRatioCandles) && st._cwpRatioCandles.length) {
            // [v178 B-04] Zero-lookahead replay slice guard for A/B ratio candles
            if (st.replayMode && Array.isArray(st.currentCandles) && st.currentCandles.length) {
                const toTs = (t) => {
                    if (typeof t === 'number') return t;
                    if (t && typeof t === 'object' && t.year) return Date.UTC(t.year, t.month - 1, t.day) / 1000;
                    const p = Date.parse(String(t || ''));
                    return Number.isFinite(p) ? p / 1000 : 0;
                };
                const capTs = toTs(st.currentCandles[st.currentCandles.length - 1].time);
                return st._cwpRatioCandles.filter(b => toTs(b.time) <= capTs);
            }
            return st._cwpRatioCandles;
        }
        return Array.isArray(st.currentCandles) ? st.currentCandles : [];
    }

    function clearSplitAltSeries() {
        if (ws.splitAltSeries && ws.splitAltChart) {
            try { ws.splitAltChart.removeSeries(ws.splitAltSeries); } catch (e) {}
        }
        ws.splitAltSeries = null;
        ws.splitAltChart = null;
    }

    function getSeriesPriceFormat(code, samplePx, isRatio) {
        if (isRatio) return { type: 'price', precision: 4, minMove: 0.0001 };
        const px = Number(samplePx) || 0;
        if (isUsCode(code)) {
            if (px > 0 && px < 1) return { type: 'price', precision: 4, minMove: 0.0001 };
            return { type: 'price', precision: 2, minMove: 0.01 };
        }
        if (isCryptoCode(code)) {
            if (px > 0 && px < 0.1) return { type: 'price', precision: 5, minMove: 0.00001 };
            if (px > 0 && px < 10) return { type: 'price', precision: 4, minMove: 0.0001 };
            if (px > 0 && px < 1000) return { type: 'price', precision: 2, minMove: 0.01 };
        }
        return { type: 'price', precision: 0, minMove: 1 };
    }

    // [v193 TV2-03 / v197 V01] Strictly causal ATR-14 Renko brick builder (emits bricks only after ATR-14 is established)
    function computeRenkoCandles(candles, mutateState = true) {
        if (!Array.isArray(candles) || candles.length < 16) return candles || [];
        let trSum = 0;
        const atrLen = Math.min(14, candles.length - 2);
        for (let i = 1; i <= atrLen; i++) {
            const h = Number(candles[i].high), l = Number(candles[i].low), pc = Number(candles[i - 1].close);
            const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
            if (Number.isFinite(tr) && tr > 0) trSum += tr;
        }
        const anchorClose = Number(candles[atrLen].close) || Number(candles[0].close) || 1;
        const brick = Math.max(trSum / Math.max(1, atrLen), anchorClose * 0.008);
        if (!(brick > 0)) return candles;
        const out = [];
        let base = anchorClose;
        for (let i = atrLen + 1; i < candles.length; i++) {
            const c = Number(candles[i].close);
            if (!Number.isFinite(c)) continue;
            const diff = c - base;
            if (Math.abs(diff) >= brick) {
                const steps = Math.floor(Math.abs(diff) / brick) * (diff > 0 ? 1 : -1);
                const nextBase = base + steps * brick;
                out.push({
                    time: candles[i].time,
                    open: base,
                    high: Math.max(base, nextBase),
                    low: Math.min(base, nextBase),
                    close: nextBase
                });
                base = nextBase;
            }
        }
        if (out.length >= 2) {
            if (mutateState) {
                ws.renkoFallbackActive = false;
                ws.renkoBrickCount = out.length;
            }
            return out;
        }
        if (mutateState) {
            ws.renkoFallbackActive = true;
            ws.renkoBrickCount = out.length;
        }
        return candles;
    }

    function syncRenkoStatusPill(isRenkoMode) {
        const host = document.getElementById('cs-chart-canvas-box');
        let pill = document.getElementById('cwp-renko-status-pill');
        if (!isRenkoMode || !ws.renkoFallbackActive || !host) {
            if (pill) pill.style.display = 'none';
            return;
        }
        if (!pill) {
            pill = document.createElement('div');
            pill.id = 'cwp-renko-status-pill';
            pill.style.cssText = 'position:absolute;top:40px;left:10px;z-index:26;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(15,23,42,0.88);color:#fbbf24;border:1px solid rgba(251,191,36,0.45);pointer-events:none;box-shadow:0 4px 12px rgba(0,0,0,0.3);';
            host.appendChild(pill);
        }
        pill.textContent = `🧱 렌코 벽돌 형성 대기 (${ws.renkoBrickCount || 0}/2) · 원본 캔들 표시 중`;
        pill.style.display = 'inline-flex';
    }

    // [v193 TV2-03] Color Bars Based on Previous Close (optional toggle)
    function decoratePrevCloseColors(bars, colors, isHollow) {
        if (!ws.prevCloseColor || !Array.isArray(bars) || !bars.length) return bars;
        return bars.map((b, i) => {
            const prevC = i > 0 ? Number(bars[i - 1].close) : Number(b.open);
            const isUp = Number(b.close) >= prevC;
            const col = isUp ? colors.up : colors.down;
            const brd = isUp ? (colors.upBorder || colors.up) : (colors.downBorder || colors.down);
            return {
                ...b,
                color: isHollow ? 'rgba(0,0,0,0)' : col,
                borderColor: brd,
                wickColor: col
            };
        });
    }

    function applyPriceScaleMode(modeVal, opts) {
        const m = [0, 1, 2, 3].includes(Number(modeVal)) ? Number(modeVal) : 0;
        ws.priceScaleMode = m;
        const st = getScannerState();
        const shouldSyncLog = !opts || opts.syncLogChk !== false;
        const isLogNow = (m === 1);
        if (st && st.chartInstance) {
            try { st.chartInstance.priceScale('right').applyOptions({ mode: m }); } catch (e) {}
            if (isLogNow) st.logScale = true;
            else if (shouldSyncLog) st.logScale = false;
        }
        if (shouldSyncLog) {
            const lChk = document.getElementById('cs-chk-log-scale');
            if (lChk) lChk.checked = isLogNow;
            const lLbl = document.getElementById('cs-log-master-label');
            if (lLbl) lLbl.classList.toggle('active', isLogNow);
            // [v245 P2-01] Persist unified logScale preference (global + per-stock) so reload/stock switch never reverts to stale Log
            try { localStorage.setItem('dajavata_log_scale_v1', isLogNow ? '1' : '0'); } catch (e) {}
            const wsApi = window.ChartScanner && window.ChartScanner._workspaceApi;
            if (wsApi && typeof wsApi.saveLogScalePref === 'function') {
                wsApi.saveLogScalePref(isLogNow);
            }
        }
        const sel = document.getElementById('cwp-scale-mode-sel');
        if (sel && String(sel.value) !== String(m)) sel.value = String(m);
        // [v240 D02] Notify all chart overlay canvases (drawings, visible H/L, FRVP/Pro, patterns, alert handles)
        scheduleVisibleHLDraw();
        if (window.ChartScanner && typeof window.ChartScanner.redrawDrawings === 'function') {
            requestAnimationFrame(() => window.ChartScanner.redrawDrawings());
        }
        try {
            window.dispatchEvent(new CustomEvent('dajavata:price-scale-changed', { detail: { mode: m, source: 'workspace-pro' } }));
        } catch (err) {}
    }

    function applyChartTypeToSplitMtf() {
        const st = getScannerState();
        if (!st || !st.splitMtfChart || !st.splitMtfSeries || !Array.isArray(st.splitMtfCandles) || !st.splitMtfCandles.length) return;
        const chart = st.splitMtfChart;
        const cSer = st.splitMtfSeries;
        const colors = getCandleColors();
        const baseCandles = st.splitMtfCandles;
        const code = st.currentStock && st.currentStock.code;
        const lastPx = Number(baseCandles[baseCandles.length - 1].close || 0);
        const pf = getSeriesPriceFormat(code, lastPx, false);
        clearSplitAltSeries();

        const t = (ws.chartType === 'hollow') ? 'candle' : (ws.chartType || 'candle');
        const hollowBtn = document.getElementById('cfs-btn-hollow-candles');
        const isHollow = !!(hollowBtn && hollowBtn.classList.contains('active'));

        if (t === 'candle' || t === 'heikin' || t === 'renko') {
            const rawPlot = (t === 'heikin')
                ? computeHeikinAshi(baseCandles)
                : (t === 'renko' ? computeRenkoCandles(baseCandles, false) : baseCandles);
            const plotData = decoratePrevCloseColors(rawPlot, colors, isHollow);
            try {
                cSer.applyOptions({
                    visible: true,
                    priceFormat: pf,
                    upColor: isHollow ? 'rgba(0,0,0,0)' : colors.up,
                    downColor: isHollow ? 'rgba(0,0,0,0)' : colors.down,
                    borderVisible: true,
                    borderUpColor: colors.upBorder || colors.up,
                    borderDownColor: colors.downBorder || colors.down,
                    wickUpColor: colors.up,
                    wickDownColor: colors.down
                });
                cSer.setData(plotData);
            } catch (e) {}
        } else if (t === 'bar') {
            syncRenkoStatusPill(false);
            try { cSer.applyOptions({ visible: false }); } catch (e) {}
            try {
                ws.splitAltSeries = chart.addBarSeries({
                    upColor: colors.up,
                    downColor: colors.down,
                    openVisible: true,
                    thinBars: false,
                    priceFormat: pf
                });
                const barData = ws.prevCloseColor
                    ? baseCandles.map((b, i) => ({
                        time: b.time, open: b.open, high: b.high, low: b.low, close: b.close,
                        color: Number(b.close) >= (i > 0 ? Number(baseCandles[i - 1].close) : Number(b.open)) ? colors.up : colors.down
                    }))
                    : baseCandles;
                ws.splitAltSeries.setData(barData);
                ws.splitAltChart = chart;
            } catch (e) {}
        } else {
            syncRenkoStatusPill(false);
            try { cSer.applyOptions({ visible: false }); } catch (e) {}
            const lineData = baseCandles
                .filter(c => c && c.time != null && Number.isFinite(Number(c.close)))
                .map(c => ({ time: c.time, value: Number(c.close) }));
            if (lineData.length) {
                try {
                    const topFill = colors.mode === 'global' ? 'rgba(16,185,129,0.22)' : 'rgba(239,68,68,0.22)';
                    const botFill = colors.mode === 'global' ? 'rgba(239,68,68,0.22)' : 'rgba(59,130,246,0.22)';
                    if (t === 'line') {
                        ws.splitAltSeries = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceFormat: pf });
                    } else if (t === 'area') {
                        ws.splitAltSeries = chart.addAreaSeries({ lineColor: '#38bdf8', topColor: 'rgba(56,189,248,0.3)', bottomColor: 'rgba(56,189,248,0.02)', lineWidth: 2, priceFormat: pf });
                    } else if (t === 'baseline') {
                        const midVal = lineData[Math.max(0, lineData.length - 60)].value;
                        ws.splitAltSeries = chart.addBaselineSeries({
                            baseValue: { type: 'price', price: midVal },
                            topLineColor: colors.up,
                            topFillColor1: topFill,
                            topFillColor2: 'rgba(0,0,0,0)',
                            bottomLineColor: colors.down,
                            bottomFillColor1: 'rgba(0,0,0,0)',
                            bottomFillColor2: botFill,
                            lineWidth: 2,
                            priceFormat: pf
                        });
                    }
                    if (ws.splitAltSeries) {
                        ws.splitAltSeries.setData(lineData);
                        ws.splitAltChart = chart;
                    }
                } catch (e) {}
            }
        }
        st._cwpSplitAltSeries = ws.splitAltSeries || null;
        // [v237 R03 / v239 F12] Transfer split MTF markers onto active split alt series & notify horizontal price line sync
        try {
            const origSplitMarkers = (typeof cSer.markers === 'function' ? cSer.markers() : []) || [];
            if (ws.splitAltSeries && origSplitMarkers.length) {
                ws.splitAltSeries.setMarkers(origSplitMarkers);
            }
        } catch (e) {}
        try {
            st._splitMtfHorizSig = '';
            window.dispatchEvent(new CustomEvent('dajavata:split-chart-type-changed', { detail: { chartType: t } }));
        } catch (e) {}
    }

    function applyChartTypeAndColors() {
        const st = getScannerState();
        if (!st || !st.chartInstance || !st.candlestickSeries) return;
        const chart = st.chartInstance;
        const cSer = st.candlestickSeries;
        const colors = getCandleColors();
        const baseCandles = getActiveSourceCandles();
        if (!baseCandles.length) return;
        const code = st.currentStock && st.currentStock.code;
        const lastPx = Number(baseCandles[baseCandles.length - 1].close || 0);
        const pf = getSeriesPriceFormat(code, lastPx, ws.ratioActive);

        clearAltSeries();

        const t = (ws.chartType === 'hollow') ? 'candle' : (ws.chartType || 'candle');
        const hollowBtn = document.getElementById('cfs-btn-hollow-candles');
        const isHollow = !!(hollowBtn && hollowBtn.classList.contains('active'));

        if (t === 'candle' || t === 'heikin' || t === 'renko') {
            const rawPlot = (t === 'heikin')
                ? computeHeikinAshi(baseCandles)
                : (t === 'renko' ? computeRenkoCandles(baseCandles) : baseCandles);
            syncRenkoStatusPill(t === 'renko');
            const dataToPlot = decoratePrevCloseColors(rawPlot, colors, isHollow);
            ws._lastHaBar = (t === 'heikin' && rawPlot.length >= 2) ? rawPlot[rawPlot.length - 2] : null;
            if (t === 'renko') {
                const lb = dataToPlot.length ? dataToPlot[dataToPlot.length - 1] : null;
                ws._lastRenkoCount = dataToPlot.length;
                ws._lastRenkoSig = `${dataToPlot.length}|${lb ? `${lb.time}:${lb.close}` : ''}`;
                ws._lastRenkoSetMs = Date.now();
                ws._lastRenkoBase = lb ? Number(lb.close || 0) : 0;
                ws._lastRenkoBrick = lb ? Math.abs(Number(lb.close || 0) - Number(lb.open || 0)) : 0;
            }
            try {
                cSer.applyOptions({
                    visible: true,
                    priceFormat: pf,
                    upColor: isHollow ? 'rgba(0,0,0,0)' : colors.up,
                    downColor: isHollow ? 'rgba(0,0,0,0)' : colors.down,
                    borderVisible: true,
                    borderUpColor: colors.upBorder || colors.up,
                    borderDownColor: colors.downBorder || colors.down,
                    wickUpColor: colors.up,
                    wickDownColor: colors.down
                });
                cSer.setData(dataToPlot);
            } catch (e) {}
        } else if (t === 'bar') {
            syncRenkoStatusPill(false);
            try { cSer.applyOptions({ visible: false }); } catch (e) {}
            try {
                ws.altSeries = chart.addBarSeries({
                    upColor: colors.up,
                    downColor: colors.down,
                    openVisible: true,
                    thinBars: false,
                    priceFormat: pf
                });
                const barData = ws.prevCloseColor
                    ? baseCandles.map((b, i) => ({
                        time: b.time, open: b.open, high: b.high, low: b.low, close: b.close,
                        color: Number(b.close) >= (i > 0 ? Number(baseCandles[i - 1].close) : Number(b.open)) ? colors.up : colors.down
                    }))
                    : baseCandles;
                ws.altSeries.setData(barData);
                ws.altSeriesChart = chart;
            } catch (e) {}
        } else {
            syncRenkoStatusPill(false);
            try { cSer.applyOptions({ visible: false }); } catch (e) {}
            const lineData = baseCandles
                .filter(c => c && c.time != null && Number.isFinite(Number(c.close)))
                .map(c => ({ time: c.time, value: Number(c.close) }));
            if (lineData.length) {
                try {
                    if (t === 'line') {
                        ws.altSeries = chart.addLineSeries({
                            color: '#38bdf8',
                            lineWidth: 2,
                            priceLineVisible: true,
                            priceFormat: pf
                        });
                    } else if (t === 'area') {
                        ws.altSeries = chart.addAreaSeries({
                            lineColor: '#38bdf8',
                            topColor: 'rgba(56, 189, 248, 0.34)',
                            bottomColor: 'rgba(56, 189, 248, 0.02)',
                            lineWidth: 2,
                            priceFormat: pf
                        });
                    } else if (t === 'baseline') {
                        const midVal = lineData[Math.max(0, lineData.length - 60)].value;
                        ws.altSeries = chart.addBaselineSeries({
                            baseValue: { type: 'price', price: midVal },
                            topLineColor: colors.up,
                            topFillColor1: colors.mode === 'global' ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)',
                            topFillColor2: 'rgba(0, 0, 0, 0)',
                            bottomLineColor: colors.down,
                            bottomFillColor1: 'rgba(0, 0, 0, 0)',
                            bottomFillColor2: colors.mode === 'global' ? 'rgba(239, 68, 68, 0.28)' : 'rgba(59, 130, 246, 0.28)',
                            lineWidth: 2,
                            priceFormat: pf
                        });
                    }
                    if (ws.altSeries) {
                        ws.altSeries.setData(lineData);
                        ws.altSeriesChart = chart;
                    }
                } catch (e) {}
            }
        }
        st._cwpAltSeries = ws.altSeries || null;
        scheduleVisibleHLDraw();
        applyChartTypeToSplitMtf();
        if (ws.priceScaleMode !== 0) {
            applyPriceScaleMode(ws.priceScaleMode, { syncLogChk: false });
        }
        // [v237 R03] Re-attach buy/sell/ICT markers whenever alt series (line/area/baseline/bar) is rebuilt
        try {
            window.dispatchEvent(new CustomEvent('dajavata:chart-type-changed', { detail: { chartType: ws.chartType || 'candle' } }));
        } catch (e) {}
    }

    // Ratio Expression Candles (A / B)
    function normDateKey(rawTime, tzOffsetMs = 9 * 3600000) {
        if (typeof rawTime === 'number') return String(rawTime);
        if (rawTime && typeof rawTime === 'object' && rawTime.year) {
            return `${rawTime.year}-${String(rawTime.month).padStart(2, '0')}-${String(rawTime.day).padStart(2, '0')}`;
        }
        const s = String(rawTime || '').trim();
        // [v178 B-04 / v243 Z02] Normalize 12- or 14-digit intraday localDateTime using authoritative TZ offset (KST -9h vs US UTC 0)
        if (/^\d{12,14}$/.test(s)) {
            const p = s.padEnd(14, '0');
            const ms = Date.UTC(
                Number(p.slice(0, 4)), Number(p.slice(4, 6)) - 1, Number(p.slice(6, 8)),
                Number(p.slice(8, 10)), Number(p.slice(10, 12)), Number(p.slice(12, 14))
            ) - tzOffsetMs;
            if (Number.isFinite(ms)) return String(Math.floor(ms / 1000));
        }
        if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
        return s.slice(0, 10);
    }

    function clearRatioModeState(st, rerender) {
        const existingBanner = document.getElementById('cwp-ratio-banner');
        if (existingBanner) existingBanner.remove();
        if (!ws.ratioActive && !(st && st._cwpRatioCandles)) return;
        ws.ratioActive = false;
        ws.ratioLabel = '';
        if (st) {
            st._cwpRatioCandles = null;
            try {
                const lastP = st.currentCandles && st.currentCandles.length ? Number(st.currentCandles[st.currentCandles.length - 1].close || 0) : 0;
                if (st.candlestickSeries) {
                    st.candlestickSeries.applyOptions({
                        priceFormat: getSeriesPriceFormat(st.currentStock && st.currentStock.code, lastP, false)
                    });
                }
                if (st.supportLineSeries) st.supportLineSeries.applyOptions({ visible: !!st.showSupportLine });
                if (st.stoplossLineSeries) st.stoplossLineSeries.applyOptions({ visible: true });
            } catch (e) {}
        }
        if (rerender !== false) {
            applyChartTypeAndColors();
            syncUpbitCandleWs();
            try { requestAnimationFrame(() => { if (window.ChartScanner && typeof window.ChartScanner.redrawDrawings === 'function') window.ChartScanner.redrawDrawings(); }); } catch (e) {}
        }
        // [v243 Z03] Notify Right Dock & observers AFTER ws.ratioActive transitions to false
        try { window.dispatchEvent(new CustomEvent('dajavata:ratio-mode-changed', { detail: { active: false } })); } catch (e) {}
    }

    function applyRatioModeFromCompare(detail) {
        const st = getScannerState();
        if (!st || !st.chartInstance || !st.candlestickSeries) return;
        // [v246 P1-08] Request sequence guard + atomic cleanup on failed/insufficient compare transition
        if (detail && Number.isFinite(Number(detail.reqSeq))) {
            const seq = Number(detail.reqSeq);
            if (ws._lastRatioReqSeq && seq < ws._lastRatioReqSeq) return;
            ws._lastRatioReqSeq = seq;
        }
        if (detail && detail.failed) {
            st._cwpLastCompareRaw = null;
            clearRatioModeState(st, true);
            return;
        }
        const basis = (detail && detail.basis) || st.compareBasis || 'abs';
        const cmpRaw = (detail && Array.isArray(detail.raw)) ? detail.raw : (st._cwpLastCompareRaw || []);
        const cmpSym = (detail && detail.symbol !== undefined) ? detail.symbol : (st.compareSymbol || '');
        const cmpLbl = (detail && detail.label) || st.lastCompareLabel || cmpSym;

        if (basis !== 'ratio' || !cmpSym || !Array.isArray(cmpRaw) || cmpRaw.length < 5) {
            if (detail && detail.symbol === '') st._cwpLastCompareRaw = null;
            clearRatioModeState(st, true);
            return;
        }

        st._cwpLastCompareRaw = cmpRaw;
        if (detail && detail.localDateTimeTz !== undefined) st._cwpLastCompareTz = detail.localDateTimeTz;
        if (detail && detail.isCompareOverseas !== undefined) st._cwpLastCompareOv = !!detail.isCompareOverseas;
        const _cmpTz = String((detail && detail.localDateTimeTz) || st._cwpLastCompareTz || '').toUpperCase();
        const _cmpIsOv = (detail && detail.isCompareOverseas !== undefined)
            ? !!detail.isCompareOverseas
            : (st._cwpLastCompareOv !== undefined
                ? !!st._cwpLastCompareOv
                : (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(cmpSym) : false));
        const _cmpTzOffMs = (_cmpTz === 'KST') ? (9 * 3600000) : (_cmpIsOv ? 0 : (9 * 3600000));
        const mapB = new Map();
        cmpRaw.forEach(item => {
            if (!item) return;
            const k = normDateKey(item.localDateTime || item.localDate || item.time || item.date, _cmpTzOffMs);
            const o = Number(item.openPrice ?? item.open ?? item.closePrice ?? item.close);
            const h = Number(item.highPrice ?? item.high ?? o);
            const l = Number(item.lowPrice ?? item.low ?? o);
            const c = Number(item.closePrice ?? item.close ?? o);
            if (k && Number.isFinite(c) && c > 0) {
                mapB.set(k, { o: o > 0 ? o : c, h: h > 0 ? h : c, l: l > 0 ? l : c, c });
            }
        });

        const mainCandles = Array.isArray(st.currentCandles) ? st.currentCandles : [];
        const ratioBars = [];
        for (let i = 0; i < mainCandles.length; i++) {
            const a = mainCandles[i];
            const k = normDateKey(a.time);
            const b = mapB.get(k);
            if (!b) continue;
            const ro = Number(a.open) / b.o;
            const rc = Number(a.close) / b.c;
            const rh = Math.max(ro, rc, Number(a.high) / b.h);
            const rl = Math.min(ro, rc, Number(a.low) / b.l);
            if ([ro, rh, rl, rc].every(x => Number.isFinite(x) && x > 0)) {
                ratioBars.push({ time: a.time, open: ro, high: rh, low: rl, close: rc, volume: a.volume || 0 });
            }
        }
        // [v178 B-04] Never leave stale ratio candles/banner stuck when TF/stock overlap < 5 bars
        if (ratioBars.length < 5) {
            clearRatioModeState(st, true);
            return;
        }

        ws.ratioActive = true;
        ws.ratioLabel = `${(st.currentStock && st.currentStock.name) || st.selectedStockCode} ÷ ${cmpLbl}`;
        st._cwpRatioCandles = ratioBars;
        // [v242 S36] Dismiss floating drawing selection bar when entering Ratio Mode
        st.selectedDrawingIdx = -1;
        const _dsbRatio = document.getElementById('cs-draw-sel-bar');
        if (_dsbRatio) { _dsbRatio.style.display = 'none'; _dsbRatio.innerHTML = ''; }

        // Hide raw-price overlay lines (compare / AI support / stoploss) while viewing pure A/B ratio candles so Y-axis never squashes
        if (st.compareSeries) {
            try { st.compareSeries.applyOptions({ visible: false }); } catch (e) {}
        }
        if (st.supportLineSeries) {
            try { st.supportLineSeries.applyOptions({ visible: false }); } catch (e) {}
        }
        if (st.stoplossLineSeries) {
            try { st.stoplossLineSeries.applyOptions({ visible: false }); } catch (e) {}
        }
        try {
            st.candlestickSeries.applyOptions({
                priceFormat: { type: 'price', precision: 4, minMove: 0.0001 }
            });
        } catch (e) {}

        applyChartTypeAndColors();
        try { requestAnimationFrame(() => { if (window.ChartScanner && typeof window.ChartScanner.redrawDrawings === 'function') window.ChartScanner.redrawDrawings(); }); } catch (e) {}
        // [v243 Z03] Notify Right Dock & observers AFTER ws.ratioActive transitions to true
        try { window.dispatchEvent(new CustomEvent('dajavata:ratio-mode-changed', { detail: { active: true, label: ws.ratioLabel } })); } catch (e) {}

        // Render ratio banner above legend bar
        const anchor = document.getElementById('cs-compare-duel-bar') || document.getElementById('cs-chart-legend-bar');
        if (anchor && anchor.parentNode) {
            let banner = document.getElementById('cwp-ratio-banner');
            if (!banner) {
                banner = document.createElement('div');
                banner.id = 'cwp-ratio-banner';
                banner.className = 'cwp-ratio-banner';
                anchor.parentNode.insertBefore(banner, anchor);
            }
            const firstC = ratioBars[0].close;
            const lastC = ratioBars[ratioBars.length - 1].close;
            const pct = firstC > 0 ? ((lastC - firstC) / firstC) * 100 : 0;
            const ratioDispLbl = document.body.classList.contains('tv2-replay-blind') ? '🙈 블라인드 비율 캔들' : ws.ratioLabel;
            banner.innerHTML = `
                <span>📐 상대강도 비율 캔들: <strong>${esc(ratioDispLbl)}</strong> (${ratioBars.length}봉 · 현재 비율 ${lastC.toFixed(4)} / 구간 ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)</span>
                <button type="button" class="cwp-obj-btn" id="cwp-exit-ratio-btn">일반 캔들 복귀</button>
            `;
            const exitBtn = document.getElementById('cwp-exit-ratio-btn');
            if (exitBtn) {
                exitBtn.addEventListener('click', () => {
                    const sel = document.getElementById('cs-compare-basis-sel');
                    if (sel) {
                        sel.value = 'abs';
                        sel.dispatchEvent(new Event('change'));
                    }
                });
            }
        }
    }

    // Visible-Range High / Low Callout Canvas
    function ensureHLCanvas() {
        const host = document.getElementById('cs-chart-container') || document.getElementById('cs-chart-wrapper');
        if (!host) return null;
        let canvas = host.querySelector('.cwp-hl-canvas');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'cwp-hl-canvas';
            host.appendChild(canvas);
        }
        return canvas;
    }

    function drawVisibleHLCallouts() {
        ws.hlRaf = 0;
        const canvas = ensureHLCanvas();
        if (!canvas) return;
        const host = canvas.parentElement;
        const dpr = window.devicePixelRatio || 1;
        const w = host ? host.clientWidth : 0;
        const h = host ? host.clientHeight : 0;
        if (!w || !h) return;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            canvas.style.width = `${w}px`;
            canvas.style.height = `${h}px`;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (!ws.showVisibleHL) return;
        const st = getScannerState();
        if (!st || !st.chartInstance || !st.candlestickSeries) return;
        const candles = getActiveSourceCandles();
        if (!candles.length) return;
        const series = ws.altSeries || st.candlestickSeries;
        const ts = st.chartInstance.timeScale();
        const lr = ts.getVisibleLogicalRange();
        if (!lr) return;

        // [v202 P0-1 / P1-10 / v224 P3-3] Cache transformed HA/Renko per candle version for 60fps pan/zoom
        const isLineLike = (ws.chartType === 'line' || ws.chartType === 'area' || ws.chartType === 'baseline');
        let plotCandles = candles;
        if (ws.chartType === 'heikin' || ws.chartType === 'renko') {
            const lastC = candles[candles.length - 1];
            const cacheKey = `${ws.chartType}|${candles.length}|${lastC ? lastC.time : ''}|${lastC ? lastC.close : ''}`;
            if (ws._hlTransformKey === cacheKey && Array.isArray(ws._hlTransformBars)) {
                plotCandles = ws._hlTransformBars;
            } else {
                plotCandles = ws.chartType === 'heikin' ? computeHeikinAshi(candles) : computeRenkoCandles(candles, false);
                ws._hlTransformKey = cacheKey;
                ws._hlTransformBars = plotCandles;
            }
        }
        const fromIdx = Math.max(0, Math.floor(lr.from));
        const toIdx = Math.min(plotCandles.length - 1, Math.ceil(lr.to));
        if (toIdx - fromIdx < 3) return;
        let maxBar = null;
        let minBar = null;
        for (let i = fromIdx; i <= toIdx; i++) {
            const c = plotCandles[i];
            if (!c) continue;
            const hi = isLineLike ? Number(c.close) : Number(c.high);
            const lo = isLineLike ? Number(c.close) : Number(c.low);
            if (Number.isFinite(hi) && (!maxBar || hi > maxBar.val)) maxBar = { val: hi, time: c.time };
            if (Number.isFinite(lo) && (!minBar || lo < minBar.val)) minBar = { val: lo, time: c.time };
        }
        const isUs = isUsCode(st.currentStock && st.currentStock.code);
        const isLight = document.body.classList.contains('light-theme');
        const colors = getCandleColors();

        const drawTag = (bar, isHigh) => {
            if (!bar) return;
            const x = ts.timeToCoordinate(bar.time);
            const y = series.priceToCoordinate(bar.val);
            if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return;
            if (x < 40 || x > w - 85 || y < 14 || y > h - 30) return;

            const invY = (st && st.invertPriceScale) ? true : false;
            const placeAbove = invY ? !isHigh : isHigh;
            const text = `${isHigh ? '▲' : '▼'} ${fmtPrice(bar.val, isUs)}`;
            ctx.font = '700 11px Pretendard, sans-serif';
            const tw = ctx.measureText(text).width + 12;
            const bx = Math.min(Math.max(x + 8, 8), w - tw - 76);
            const by = placeAbove ? Math.max(6, y - 22) : Math.min(h - 46, y + 6);

            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(bx + 4, placeAbove ? by + 17 : by);
            ctx.strokeStyle = isHigh ? colors.up : colors.down;
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.beginPath();
            ctx.fillStyle = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.88)';
            ctx.strokeStyle = isHigh ? colors.up : colors.down;
            ctx.lineWidth = 1;
            if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(bx, by, tw, 18, 5);
            } else {
                ctx.rect(bx, by, tw, 18);
            }
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, bx + 6, by + 9.5);
        };

        drawTag(maxBar, true);
        drawTag(minBar, false);
    }

    function scheduleVisibleHLDraw() {
        if (ws.hlRaf) return;
        ws.hlRaf = requestAnimationFrame(drawVisibleHLCallouts);
    }

    function normLegendTimeKey(t) {
        if (t == null) return '';
        if (typeof t === 'object' && Number.isFinite(Number(t.year))) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t);
    }

    // [v218 Track B-3 / v223 R01] Persistent top-left inline OHLCV crosshair legend bar (strictly causal on active replay candles)
    function updateOhlcvLegendBar(bar, candles) {
        const host = document.getElementById('cs-chart-canvas-box');
        if (!host) return;
        let el = document.getElementById('cwp-ohlcv-legend');
        if (!el) {
            el = document.createElement('div');
            el.id = 'cwp-ohlcv-legend';
            el.className = 'cwp-ohlcv-legend';
            el.setAttribute('aria-live', 'off');
            host.appendChild(el);
        }
        const list = Array.isArray(candles) ? candles : getActiveSourceCandles();
        if (!list.length) {
            el.style.display = 'none';
            return;
        }
        // [v223 R01] Verify bar belongs to active causal list; drop stale future hover bar immediately on replay/stock change
        let idx = -1;
        let b = null;
        if (bar && bar.time != null) {
            const bk = normLegendTimeKey(bar.time);
            idx = list.findIndex(c => normLegendTimeKey(c.time) === bk);
            if (idx >= 0) {
                b = list[idx];
            } else {
                ws.lastHoverBar = null;
            }
        }
        if (!b) {
            idx = list.length - 1;
            b = list[idx];
        }
        if (!b) {
            el.style.display = 'none';
            return;
        }
        const st = getScannerState();
        const code = (st && st.currentStock && st.currentStock.code) || (st && st.selectedStockCode) || '';
        const isUs = isUsCode(code);
        const isBlind = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const prev = idx > 0 ? list[idx - 1] : null;
        const baseClose = prev && Number(prev.close) > 0 ? Number(prev.close) : Number(b.open || 0);
        const chgPct = baseClose > 0 ? ((Number(b.close) - baseClose) / baseClose) * 100 : 0;
        const up = Number(b.close) >= Number(b.open);
        const dtStr = isBlind ? `Bar #${idx >= 0 ? idx + 1 : list.length}` : fmtTime(b.time);
        const volNum = Number(b.volume || 0);
        const volTxt = volNum >= 1e8 ? `${(volNum / 1e8).toFixed(2)}억` : (volNum >= 1e4 ? `${(volNum / 1e4).toFixed(1)}만` : (volNum > 0 ? Math.round(volNum).toLocaleString() : '-'));
        const cls = chgPct >= 0 ? 'is-up' : 'is-down';
        // [v223 Wave 4-1 / v224 P1-05] Data freshness / reliability chip (확정 / 진행중 / 일부 누락 / 리플레이)
        const dsMeta = (st && (st.currentDatasetMeta || st.currentDataMeta)) || {};
        const isPartial = !!dsMeta.partial;
        const isReplayNow = !!(st && st.replayMode);
        const isForming = !!(st && st.lastCandleIsForming);
        const statusLabel = isPartial
            ? '⚠️ 일부누락'
            : (isReplayNow ? '⏪ 리플레이' : (isForming ? '🟡 진행중' : '🟢 확정'));
        const statusColor = isPartial ? '#fbbf24' : (isReplayNow ? '#c084fc' : (isForming ? '#fbbf24' : '#34d399'));
        const statusTip = isBlind
            ? '블라인드 훈련 모드 (절대 날짜·원천 숨김)'
            : `${dsMeta.provider || '실시간 API'} · ${st && st.activeTimeframe ? st.activeTimeframe : '1D'}${dsMeta.actualGranularity ? ' (' + dsMeta.actualGranularity + ')' : ''} · ${list.length}봉${dsMeta.partialReason ? ' · ' + dsMeta.partialReason : ''} (클릭하여 상세 보기)`;
        el.style.display = 'inline-flex';
        el.innerHTML = `<span class="cwp-leg-dt">${esc(dtStr)}</span><span>시 <b>${esc(fmtPrice(b.open, isUs))}</b></span><span>고 <b>${esc(fmtPrice(b.high, isUs))}</b></span><span>저 <b>${esc(fmtPrice(b.low, isUs))}</b></span><span>종 <b class="${up ? 'is-up' : 'is-down'}">${esc(fmtPrice(b.close, isUs))}</b></span><span class="cwp-leg-chg ${cls}">${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%</span><span class="cwp-leg-vol">거래 ${esc(volTxt)}</span><button type="button" id="cwp-data-status-chip" class="cwp-data-status-chip" title="${esc(statusTip)}" style="margin-left:4px;padding:1px 6px;border-radius:999px;border:1px solid ${statusColor}66;background:rgba(15,23,42,0.72);color:${statusColor};font-size:10.5px;font-weight:700;cursor:pointer;line-height:1.35;pointer-events:auto;">${statusLabel}</button>`;
        const stChip = el.querySelector('#cwp-data-status-chip');
        if (stChip) {
            stChip.addEventListener('click', (ev) => {
                ev.stopPropagation();
                let pop = document.getElementById('cwp-data-status-pop');
                if (pop) { pop.remove(); return; }
                pop = document.createElement('div');
                pop.id = 'cwp-data-status-pop';
                pop.style.cssText = 'position:absolute;top:36px;left:10px;z-index:45;min-width:250px;max-width:340px;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.96);color:#e2e8f0;border:1px solid rgba(56,189,248,0.38);box-shadow:0 12px 28px rgba(0,0,0,0.45);font-size:11.5px;line-height:1.55;pointer-events:auto;';
                const lastB = list[list.length - 1];
                pop.innerHTML = isBlind
                    ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><strong>🙈 블라인드 훈련 데이터</strong><button type="button" id="cwp-ds-pop-x" style="background:none;border:none;color:#94a3b8;cursor:pointer;">✕</button></div><div>표시 구간: <b>Bar #1 ~ Bar #${list.length}</b></div><div>절대 날짜·종목·원천 정보는 정답 공개 전까지 보호됩니다.</div>`
                    : `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><strong>📡 데이터 상태 · ${statusLabel}</strong><button type="button" id="cwp-ds-pop-x" style="background:none;border:none;color:#94a3b8;cursor:pointer;">✕</button></div><div>기준 마지막 봉: <b>${esc(fmtTime(lastB.time))}</b></div><div>주기 / 실제 간격: <b>${esc((st && st.activeTimeframe) || '1D')}</b>${dsMeta.actualGranularity ? ` (${esc(dsMeta.actualGranularity)})` : ''} · 총 <b>${list.length.toLocaleString()}봉</b></div><div>데이터 원천: <b>${esc(dsMeta.provider || '실시간 API')}</b></div>${dsMeta.partialReason ? `<div style="color:#fbbf24;margin-top:4px;">⚠️ ${esc(dsMeta.partialReason)}</div>` : ''}`;
                host.appendChild(pop);
                const xBtn = pop.querySelector('#cwp-ds-pop-x');
                if (xBtn) xBtn.addEventListener('click', () => pop.remove());
                const closeOut = (e2) => {
                    if (!pop.isConnected) { document.removeEventListener('click', closeOut); return; }
                    if (!pop.contains(e2.target) && e2.target !== stChip) {
                        pop.remove();
                        document.removeEventListener('click', closeOut);
                    }
                };
                setTimeout(() => document.addEventListener('click', closeOut), 0);
            });
        }
    }

    function bindChartSubscriptions() {
        const st = getScannerState();
        if (!st || !st.chartInstance) return;
        const chart = st.chartInstance;

        if (ws.hlBoundChart !== chart) {
            ws.hlBoundChart = chart;
            try {
                chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleVisibleHLDraw);
            } catch (e) {}
        }
        updateOhlcvLegendBar(ws.lastHoverBar, getActiveSourceCandles());
        if (ws.crosshairBoundChart !== chart) {
            ws.crosshairBoundChart = chart;
            try {
                chart.subscribeCrosshairMove((param) => {
                    const candles = getActiveSourceCandles();
                    if (!candles.length) return;
                    if (!param || param.time == null) {
                        updateOhlcvLegendBar(candles[candles.length - 1], candles);
                        return;
                    }
                    const pk = normLegendTimeKey(param.time);
                    const hit = candles.find(c => normLegendTimeKey(c.time) === pk);
                    if (hit) {
                        ws.lastHoverBar = hit;
                        updateOhlcvLegendBar(hit, candles);
                        if (ws.drawerOpen && ws.drawerTab === 'data') {
                            renderDrawerBody();
                        }
                    }
                });
            } catch (e) {}
        }
    }

    // =========================================================================
    // CS-02: Floating Cursor Data Window & Object Tree Drawer
    // =========================================================================
    function computeQuickIndicatorsAt(candles, barTime) {
        if (!Array.isArray(candles) || !candles.length) return {};
        const targetK = normLegendTimeKey(barTime);
        const idx = candles.findIndex(c => normLegendTimeKey(c.time) === targetK);
        const end = idx >= 0 ? idx : candles.length - 1;
        const calcSma = (n) => {
            if (end + 1 < n) return null;
            let sum = 0;
            for (let i = end - n + 1; i <= end; i++) sum += Number(candles[i].close || 0);
            return sum / n;
        };
        const calcRsi14 = () => {
            if (end < 14) return null;
            let gains = 0;
            let losses = 0;
            for (let i = 1; i <= 14; i++) {
                const diff = Number(candles[i].close) - Number(candles[i - 1].close);
                if (diff >= 0) gains += diff;
                else losses -= diff;
            }
            let avgG = gains / 14;
            let avgL = losses / 14;
            for (let i = 15; i <= end; i++) {
                const diff = Number(candles[i].close) - Number(candles[i - 1].close);
                avgG = (avgG * 13 + (diff > 0 ? diff : 0)) / 14;
                avgL = (avgL * 13 + (diff < 0 ? -diff : 0)) / 14;
            }
            if (avgL === 0) return avgG === 0 ? 50 : 100;
            const rs = avgG / avgL;
            return 100 - (100 / (1 + rs));
        };
        const prev = end > 0 ? candles[end - 1] : null;
        return {
            barIdx: end,
            prevClose: prev ? Number(prev.close) : null,
            ma20: calcSma(20),
            ma60: calcSma(60),
            ma120: calcSma(120),
            rsi14: calcRsi14()
        };
    }

    function renderDrawerBody() {
        const body = document.getElementById('cwp-drawer-body');
        if (!body) return;
        const st = getScannerState();
        const isUs = isUsCode(st && st.currentStock && st.currentStock.code);

        if (ws.drawerTab === 'data') {
            const candles = getActiveSourceCandles();
            const bar = ws.lastHoverBar || (candles.length ? candles[candles.length - 1] : null);
            if (!bar) {
                body.innerHTML = '<div style="opacity:0.75; padding:8px 0;">차트에 마우스를 올리면 시·고·저·종·지표 값이 실시간 표시됩니다.</div>';
                return;
            }
            const ind = computeQuickIndicatorsAt(candles, bar.time);
            const chgPct = (ind.prevClose && ind.prevClose > 0)
                ? ((Number(bar.close) - ind.prevClose) / ind.prevClose) * 100
                : (Number(bar.open) > 0 ? ((Number(bar.close) - Number(bar.open)) / Number(bar.open)) * 100 : 0);
            const colors = getCandleColors();
            const chgColor = chgPct >= 0 ? colors.upText : colors.downText;

            // [v181 U-04] Real-time computed formula & indicator numeric readouts at cursor barIdx (0 extra API/eval)
            let extraRows = '';
            if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.getReadoutValuesAt === 'function') {
                const readouts = window.ChartFormulaStudio.getReadoutValuesAt(ind.barIdx);
                if (readouts.length) {
                    extraRows += `<div class="cwp-obj-sec-title">활성 수식 실시간 수치 (${readouts.length}개)</div>` +
                        readouts.slice(0, 8).map(r => `<div class="cwp-dw-row"><span class="cwp-dw-k">${esc(r.name)}</span><span class="cwp-dw-v"${r.color ? ` style="color:${esc(r.color)};"` : ''}>${esc(r.valueText)}</span></div>`).join('');
                }
            } else if (window.ChartFormulaVault && typeof window.ChartFormulaVault.getActiveFormulas === 'function') {
                const activeFs = window.ChartFormulaVault.getActiveFormulas().filter(f => !window.ChartFormulaVault.isHidden(f.id));
                if (activeFs.length) {
                    extraRows += `<div class="cwp-obj-sec-title">활성 수식 지표 (${activeFs.length}개)</div>` +
                        activeFs.slice(0, 6).map(f => `<div class="cwp-dw-row"><span class="cwp-dw-k">${esc(f.name || f.id)}</span><span class="cwp-dw-v">ON</span></div>`).join('');
                }
            }
            if (window.ChartQuantLab && typeof window.ChartQuantLab.getActiveKeys === 'function') {
                const qKeys = window.ChartQuantLab.getActiveKeys();
                if (Array.isArray(qKeys) && qKeys.length) {
                    extraRows += `<div class="cwp-obj-sec-title">퀀트랩 엔진 (${qKeys.length}개)</div>` +
                        `<div class="cwp-dw-row"><span class="cwp-dw-k">활성</span><span class="cwp-dw-v" style="font-size:10.5px;">${esc(qKeys.slice(0, 5).join(' · '))}</span></div>`;
                }
            }

            // [v241 UP241-04 / v242 S17] Zero-cost Data Window volatility & relative-volume rows (include flat/0-vol bars & guard atrPct null)
            const dwVolRows = (() => {
                if (!Array.isArray(candles) || ind.barIdx < 1 || ind.barIdx >= candles.length) return '';
                const bIdx = ind.barIdx;
                const atrStart = Math.max(1, bIdx - 13);
                let trSum = 0, trCnt = 0;
                for (let k = atrStart; k <= bIdx; k++) {
                    const hi = Number(candles[k].high || 0), lo = Number(candles[k].low || 0), pc = Number(candles[k - 1].close || 0);
                    const tr = Math.max(hi - lo, Math.abs(hi - pc), Math.abs(lo - pc));
                    if (Number.isFinite(tr) && tr >= 0) { trSum += tr; trCnt++; }
                }
                const atr14 = trCnt > 0 ? (trSum / trCnt) : 0;
                const atrPct = (atr14 > 0 && Number(bar.close) > 0) ? (atr14 / Number(bar.close)) * 100 : null;
                const vStart = Math.max(0, bIdx - 20);
                let vSum = 0, vCnt = 0;
                for (let k = vStart; k < bIdx; k++) {
                    const vv = Number(candles[k].volume || 0);
                    if (Number.isFinite(vv) && vv >= 0) { vSum += vv; vCnt++; }
                }
                const avgV20 = vCnt > 0 ? (vSum / vCnt) : 0;
                const rvol = (avgV20 > 0 && Number(bar.volume) >= 0) ? (Number(bar.volume) / avgV20) : null;
                let hiPeak = 0;
                for (let k = Math.max(0, bIdx - 251); k <= bIdx; k++) {
                    const hh = Number(candles[k].high || candles[k].close || 0);
                    if (hh > hiPeak) hiPeak = hh;
                }
                const offHi = (hiPeak > 0 && Number(bar.close) > 0) ? ((Number(bar.close) - hiPeak) / hiPeak) * 100 : null;
                return `
                    <div class="cwp-obj-sec-title">변동성 · 거래량 스냅샷</div>
                    <div class="cwp-dw-row"><span class="cwp-dw-k">ATR(14) / %</span><span class="cwp-dw-v">${(atr14 > 0 && atrPct != null) ? `${esc(fmtPrice(atr14, isUs))} (${atrPct.toFixed(2)}%)` : (atr14 > 0 ? esc(fmtPrice(atr14, isUs)) : '-')}</span></div>
                    <div class="cwp-dw-row"><span class="cwp-dw-k">20봉 RVOL</span><span class="cwp-dw-v">${rvol != null ? `${rvol.toFixed(2)}x` : '-'}</span></div>
                    <div class="cwp-dw-row"><span class="cwp-dw-k">구간 고점 대비</span><span class="cwp-dw-v">${offHi != null ? `${offHi >= 0 ? '+' : ''}${offHi.toFixed(1)}%` : '-'}</span></div>
                `;
            })();

            const isBlindTime = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
            body.innerHTML = `
                <div class="cwp-dw-row"><span class="cwp-dw-k">시점</span><span class="cwp-dw-v">${isBlindTime ? '🙈 BLIND' : esc(fmtTime(bar.time))}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">시가 (O)</span><span class="cwp-dw-v">${esc(fmtPrice(bar.open, isUs))}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">고가 (H)</span><span class="cwp-dw-v">${esc(fmtPrice(bar.high, isUs))}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">저가 (L)</span><span class="cwp-dw-v">${esc(fmtPrice(bar.low, isUs))}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">종가 (C)</span><span class="cwp-dw-v" style="color:${chgColor};">${esc(fmtPrice(bar.close, isUs))}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">등락률</span><span class="cwp-dw-v" style="color:${chgColor};">${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">거래량</span><span class="cwp-dw-v">${Number(bar.volume || 0).toLocaleString('ko-KR')}</span></div>
                <div class="cwp-obj-sec-title">핵심 지표 값</div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">MA20</span><span class="cwp-dw-v">${ind.ma20 != null ? esc(fmtPrice(ind.ma20, isUs)) : '-'}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">MA60</span><span class="cwp-dw-v">${ind.ma60 != null ? esc(fmtPrice(ind.ma60, isUs)) : '-'}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">MA120</span><span class="cwp-dw-v">${ind.ma120 != null ? esc(fmtPrice(ind.ma120, isUs)) : '-'}</span></div>
                <div class="cwp-dw-row"><span class="cwp-dw-k">Wilder RSI(14)</span><span class="cwp-dw-v">${ind.rsi14 != null ? fmtNum(ind.rsi14, 1) : '-'}</span></div>
                ${dwVolRows}
                ${extraRows}
            `;
            return;
        }

        // Tab 2: Object Tree (Drawings + Active Indicators)
        const drawings = (st && Array.isArray(st.userDrawings)) ? st.userDrawings : [];
        const drawHtml = drawings.length
            ? drawings.map((d, idx) => {
                const nm = DRAW_TYPE_KO[d.type] || d.type || '작도';
                const pVal = Number(d.price ?? (d.p1 && d.p1.price));
                const sub = Number.isFinite(pVal) ? ` (${fmtPrice(pVal, isUs)})` : '';
                return `
                    <div class="cwp-obj-row" style="${d.hidden ? 'opacity:0.55;' : ''}">
                        <span class="cwp-obj-label" title="${esc(nm + sub)}">${idx + 1}. ${esc(nm + sub)}</span>
                        <button type="button" class="cwp-obj-btn" data-cwp-draw-eye="${idx}" data-cwp-draw-id="${esc(d.id || '')}" title="${d.hidden ? '표시하기' : '숨기기'}">${d.hidden ? '🙈' : '👁️'}</button>
                        <button type="button" class="cwp-obj-btn" data-cwp-draw-del="${idx}" data-cwp-draw-id="${esc(d.id || '')}" title="삭제">🗑</button>
                    </div>
                `;
            }).join('')
            : '<div style="opacity:0.7; padding:4px 0;">현재 종목에 수동 작도가 없습니다.</div>';

        const activeFormulas = (window.ChartFormulaVault && typeof window.ChartFormulaVault.getActiveFormulas === 'function')
            ? window.ChartFormulaVault.getActiveFormulas()
            : [];
        const formulaHtml = activeFormulas.length
            ? activeFormulas.map(f => {
                const hidden = window.ChartFormulaVault.isHidden(f.id);
                return `
                    <div class="cwp-obj-row" style="${hidden ? 'opacity:0.55;' : ''}">
                        <span class="cwp-obj-label">${esc(f.name || f.id)}</span>
                        <button type="button" class="cwp-obj-btn" data-cwp-f-eye="${esc(f.id)}" title="표시/숨김">${hidden ? '🙈' : '👁️'}</button>
                    </div>
                `;
            }).join('')
            : '<div style="opacity:0.7; padding:4px 0;">활성 커스텀 수식이 없습니다.</div>';

        const wave2ProItems = (window.DajavataTvWave2 && typeof window.DajavataTvWave2.getProDrawingsSummary === 'function')
            ? window.DajavataTvWave2.getProDrawingsSummary()
            : [];
        const wave2Html = wave2ProItems.length
            ? wave2ProItems.map((it, idx) => `
                <div class="cwp-obj-row" style="${it.hidden ? 'opacity:0.55;' : ''}">
                    <span class="cwp-obj-label" title="${esc(it.label)}">${idx + 1}. ${esc(it.label)}</span>
                    <button type="button" class="cwp-obj-btn" data-cwp-w2-eye="${esc(it.kind)}|${esc(it.id)}" title="${it.hidden ? '표시하기' : '숨기기'}">${it.hidden ? '🙈' : '👁️'}</button>
                    <button type="button" class="cwp-obj-btn" data-cwp-w2-del="${esc(it.kind)}|${esc(it.id)}" title="삭제">🗑</button>
                </div>
            `).join('')
            : '<div style="opacity:0.7; padding:4px 0;">활성 Pro 작도(FRVP·회귀채널·피치포크)가 없습니다.</div>';
        const canUndoW2 = !!(window.DajavataTvWave2 && typeof window.DajavataTvWave2.canUndoProDrawing === 'function' && window.DajavataTvWave2.canUndoProDrawing());

        body.innerHTML = `
            <div class="cwp-obj-sec-title">✏️ 수동 작도 목록 (${drawings.length}개)</div>
            ${drawHtml}
            <div class="cwp-obj-sec-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <span>📐 Pro 작도 (FRVP·채널·피치포크 ${wave2ProItems.length}개)</span>
                ${canUndoW2 ? '<button type="button" class="cwp-obj-btn" id="cwp-w2-undo-btn" title="직전 Pro 작도 실행취소 (Ctrl+Z)" style="font-size:11px;padding:1px 6px;">↩ 실행취소</button>' : ''}
            </div>
            ${wave2Html}
            <div class="cwp-obj-sec-title">🧩 활성 수식 지표 (${activeFormulas.length}개)</div>
            ${formulaHtml}
        `;

        const api = window.ChartScanner && window.ChartScanner._workspaceApi;
        body.querySelectorAll('[data-cwp-draw-eye]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-cwp-draw-eye'));
                const drawId = String(btn.getAttribute('data-cwp-draw-id') || '');
                if (!st || !Array.isArray(st.userDrawings)) return;
                if (api && typeof api.toggleDrawingHidden === 'function') {
                    api.toggleDrawingHidden(idx, drawId);
                } else if (st.userDrawings[idx]) {
                    st.userDrawings[idx].hidden = !st.userDrawings[idx].hidden;
                    if (api && typeof api.persistAndRedrawDrawings === 'function') api.persistAndRedrawDrawings();
                }
                renderDrawerBody();
            });
        });

        body.querySelectorAll('[data-cwp-draw-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-cwp-draw-del'));
                const drawId = String(btn.getAttribute('data-cwp-draw-id') || '');
                if (!st || !Array.isArray(st.userDrawings)) return;
                // [v178 B-29 / v245 P1-01] Route Object Tree deletion through ID-verified undo-aware helper
                if (api && typeof api.deleteDrawingAt === 'function') {
                    api.deleteDrawingAt(idx, drawId);
                } else if (st.userDrawings[idx]) {
                    st.userDrawings.splice(idx, 1);
                    if (api && typeof api.persistAndRedrawDrawings === 'function') api.persistAndRedrawDrawings();
                }
                renderDrawerBody();
            });
        });
        body.querySelectorAll('[data-cwp-w2-eye]').forEach(btn => {
            btn.addEventListener('click', () => {
                const [kind, id] = String(btn.getAttribute('data-cwp-w2-eye') || '').split('|');
                if (window.DajavataTvWave2 && typeof window.DajavataTvWave2.toggleProDrawingHidden === 'function') {
                    window.DajavataTvWave2.toggleProDrawingHidden(kind, id);
                    renderDrawerBody();
                }
            });
        });
        body.querySelectorAll('[data-cwp-w2-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                const [kind, id] = String(btn.getAttribute('data-cwp-w2-del') || '').split('|');
                if (window.DajavataTvWave2 && typeof window.DajavataTvWave2.deleteProDrawingById === 'function') {
                    window.DajavataTvWave2.deleteProDrawingById(kind, id);
                    renderDrawerBody();
                }
            });
        });
        const undoW2Btn = body.querySelector('#cwp-w2-undo-btn');
        if (undoW2Btn) {
            undoW2Btn.addEventListener('click', () => {
                if (window.DajavataTvWave2 && typeof window.DajavataTvWave2.undoLastProDrawing === 'function') {
                    window.DajavataTvWave2.undoLastProDrawing();
                    renderDrawerBody();
                }
            });
        }
        body.querySelectorAll('[data-cwp-f-eye]').forEach(btn => {
            btn.addEventListener('click', () => {
                const fid = btn.getAttribute('data-cwp-f-eye');
                if (fid && window.ChartFormulaVault && typeof window.ChartFormulaVault.toggleHidden === 'function') {
                    window.ChartFormulaVault.toggleHidden(fid);
                    if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.recomputeAllActive === 'function') {
                        window.ChartFormulaStudio.recomputeAllActive();
                    } else if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.recompute === 'function') {
                        window.ChartFormulaStudio.recompute();
                    }
                    renderDrawerBody();
                }
            });
        });
    }

    function toggleSideDrawer(forceState) {
        ws.drawerOpen = (typeof forceState === 'boolean') ? forceState : !ws.drawerOpen;
        const wrapper = document.getElementById('cs-chart-wrapper');
        const toggleBtn = document.getElementById('cwp-btn-drawer');
        if (toggleBtn) toggleBtn.classList.toggle('active', ws.drawerOpen);

        const existing = document.getElementById('cwp-side-drawer');
        if (!ws.drawerOpen) {
            if (existing) existing.remove();
            return;
        }
        if (!wrapper) return;
        let drawer = existing;
        if (!drawer) {
            drawer = document.createElement('aside');
            drawer.id = 'cwp-side-drawer';
            drawer.className = 'cwp-side-drawer';
            drawer.setAttribute('aria-label', '커서 데이터 창 및 오브젝트 트리');
            drawer.innerHTML = `
                <div class="cwp-drawer-tabs">
                    <button type="button" class="cwp-drawer-tab${ws.drawerTab === 'data' ? ' active' : ''}" data-cwp-dtab="data">📊 데이터 창</button>
                    <button type="button" class="cwp-drawer-tab${ws.drawerTab === 'objects' ? ' active' : ''}" data-cwp-dtab="objects">🌳 오브젝트</button>
                    <button type="button" class="cwp-drawer-close" id="cwp-drawer-close" aria-label="패널 닫기">✕</button>
                </div>
                <div class="cwp-drawer-body" id="cwp-drawer-body"></div>
            `;
            wrapper.appendChild(drawer);
            drawer.querySelectorAll('[data-cwp-dtab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    ws.drawerTab = btn.getAttribute('data-cwp-dtab') || 'data';
                    drawer.querySelectorAll('[data-cwp-dtab]').forEach(b => b.classList.toggle('active', b === btn));
                    renderDrawerBody();
                });
            });
            const closeBtn = drawer.querySelector('#cwp-drawer-close');
            if (closeBtn) closeBtn.addEventListener('click', () => toggleSideDrawer(false));
        }
        renderDrawerBody();
    }

    // =========================================================================
    // CS-13: Presenter Laser Pointer Mode
    // =========================================================================
    function stopLaserMode() {
        ws.laserActive = false;
        ws.laserPoints = [];
        if (ws.laserRaf) {
            cancelAnimationFrame(ws.laserRaf);
            ws.laserRaf = 0;
        }
        if (ws._laserResizeHandler) {
            window.removeEventListener('resize', ws._laserResizeHandler);
            ws._laserResizeHandler = null;
        }
        const cv = document.getElementById('cwp-laser-canvas');
        if (cv) cv.remove();
        const btn = document.getElementById('cwp-btn-laser');
        if (btn) {
            btn.classList.remove('active');
            btn.setAttribute('aria-pressed', 'false');
        }
    }

    function startLaserMode() {
        const host = document.getElementById('cs-chart-container') || document.getElementById('cs-chart-wrapper');
        if (!host) return;
        ws.laserActive = true;
        const btn = document.getElementById('cwp-btn-laser');
        if (btn) {
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
        }

        let cv = document.getElementById('cwp-laser-canvas');
        if (!cv) {
            cv = document.createElement('canvas');
            cv.id = 'cwp-laser-canvas';
            cv.className = 'cwp-laser-canvas';
            host.appendChild(cv);
        }
        const syncSize = () => {
            const dpr = window.devicePixelRatio || 1;
            const w = host.clientWidth || 1;
            const h = host.clientHeight || 1;
            cv.width = Math.round(w * dpr);
            cv.height = Math.round(h * dpr);
            cv.style.width = `${w}px`;
            cv.style.height = `${h}px`;
        };
        syncSize();
        ws._laserResizeHandler = syncSize;
        window.addEventListener('resize', syncSize);

        let drawing = false;
        const addPt = (e, brk) => {
            const r = cv.getBoundingClientRect();
            ws.laserPoints.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now(), brk: !!brk });
            if (ws.laserPoints.length > 600) ws.laserPoints.shift();
        };
        cv.onpointerdown = (e) => {
            drawing = true;
            try { cv.setPointerCapture(e.pointerId); } catch (err) {}
            addPt(e, true);
        };
        cv.onpointermove = (e) => {
            if (!drawing) return;
            addPt(e, false);
        };
        cv.onpointerup = () => { drawing = false; };
        cv.onpointercancel = () => { drawing = false; };

        const loop = () => {
            if (!ws.laserActive) return;
            const dpr = window.devicePixelRatio || 1;
            const ctx = cv.getContext('2d');
            if (ctx) {
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
                const now = performance.now();
                ws.laserPoints = ws.laserPoints.filter(p => now - p.t < 2400);
                for (let i = 1; i < ws.laserPoints.length; i++) {
                    const p0 = ws.laserPoints[i - 1];
                    const p1 = ws.laserPoints[i];
                    if (p1.brk) continue;
                    const alpha = Math.max(0, 1 - (now - p1.t) / 2400);
                    ctx.beginPath();
                    ctx.moveTo(p0.x, p0.y);
                    ctx.lineTo(p1.x, p1.y);
                    ctx.strokeStyle = `rgba(239, 68, 68, ${(alpha * 0.92).toFixed(3)})`;
                    ctx.lineWidth = 4.5 * alpha + 1.5;
                    ctx.lineCap = 'round';
                    ctx.shadowColor = 'rgba(248, 113, 113, 0.95)';
                    ctx.shadowBlur = 12;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.moveTo(p0.x, p0.y);
                    ctx.lineTo(p1.x, p1.y);
                    ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.85).toFixed(3)})`;
                    ctx.lineWidth = 1.6 * alpha + 0.5;
                    ctx.shadowBlur = 0;
                    ctx.stroke();
                }
            }
            ws.laserRaf = requestAnimationFrame(loop);
        };
        ws.laserRaf = requestAnimationFrame(loop);
    }

    function mountLaserButton() {
        const tb = document.getElementById('cs-drawing-toolbar');
        if (!tb || document.getElementById('cwp-btn-laser')) return;
        const clearBtn = tb.querySelector('.cs-draw-btn[data-tool="clear"]');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'cwp-btn-laser';
        btn.className = 'cs-draw-btn';
        btn.setAttribute('data-tool', 'laser');
        btn.setAttribute('data-tip', '발표자 레이저 포인터 (3초 뒤 자동 소멸)');
        btn.setAttribute('aria-label', '발표자 레이저 포인터');
        btn.setAttribute('aria-pressed', 'false');
        btn.innerHTML = '<span style="font-size:13px; line-height:1;">🔴</span>';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (ws.laserActive) stopLaserMode();
            else startLaserMode();
        });
        if (clearBtn && clearBtn.parentNode === tb) {
            tb.insertBefore(btn, clearBtn);
        } else {
            tb.appendChild(btn);
        }

        // Turn off laser when user clicks another drawing tool
        tb.addEventListener('click', (e) => {
            const other = e.target && e.target.closest('.cs-draw-btn');
            if (other && other.id !== 'cwp-btn-laser' && ws.laserActive) {
                stopLaserMode();
            }
        });
    }

    // =========================================================================
    // CS-LIVE: Intraday Main Chart Lightweight Live Tick + Bar-Close Countdown
    // =========================================================================
    function getKstParts() {
        const now = new Date();
        const kst = new Date(now.getTime() + (9 * 60 + now.getTimezoneOffset()) * 60000);
        return {
            dow: kst.getDay(), // 0 Sun .. 6 Sat
            hm: kst.getHours() * 60 + kst.getMinutes(),
            sec: kst.getSeconds(),
            ms: now.getTime()
        };
    }

    function closeUpbitCandleWs() {
        ws.upbitWsConnected = false;
        ws.upbitWsCode = '';
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.unsubscribe === 'function') {
            window.DajavataUpbitWsHub.unsubscribe('scanner_candle');
        }
        if (ws.upbitWs) {
            try { ws.upbitWs.onclose = null; ws.upbitWs.close(); } catch (e) {}
            ws.upbitWs = null;
        }
    }

    const KST_RESAMPLED_CRYPTO_TFS = new Set(['2m', '45m', '90m', '2h', '8h']);

    function normalizeDayKey(t) {
        if (typeof t === 'string') return t.slice(0, 10);
        if (t && typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return '';
    }

    function formatDayLike(isoYmd, sampleTime) {
        if (sampleTime && typeof sampleTime === 'object' && sampleTime.year) {
            const p = String(isoYmd).split('-').map(Number);
            if (p.length === 3 && p[0]) return { year: p[0], month: p[1], day: p[2] };
        }
        return String(isoYmd).slice(0, 10);
    }

    function computeCryptoBarTime(tradeTsMs, tf) {
        const secSpan = getTfSeconds(tf);
        const ms = Number.isFinite(tradeTsMs) && tradeTsMs > 0 ? tradeTsMs : Date.now();
        if (secSpan > 0) {
            const tfKey = String(tf || '').trim();
            if (KST_RESAMPLED_CRYPTO_TFS.has(tfKey)) {
                // [v176 D-09] Match backend KST-midnight wall-clock resampling for 2m/45m/90m/2h/8h
                const kstMs = ms + 9 * 3600000;
                const kstDayIndex = Math.floor(kstMs / 86400000);
                const kstMidnightUtcSec = kstDayIndex * 86400 - 9 * 3600;
                const kstSecOfDay = Math.floor(kstMs / 1000) - kstDayIndex * 86400;
                return kstMidnightUtcSec + Math.floor(kstSecOfDay / secSpan) * secSpan;
            }
            // Native Upbit minute/4h candles are UTC-epoch anchored
            const sec = Math.floor(ms / 1000);
            return Math.floor(sec / secSpan) * secSpan;
        }
        // Upbit daily candle rolls over at 00:00 UTC (09:00 KST)
        return new Date(ms).toISOString().slice(0, 10);
    }

    // [v176 D-11 / v178 B-03] Lightweight official REST reconcile right after a crypto WS bar rolls over
    // Strictly verifies timestamp match so cached prior-bar OHLC/volume never overwrites the newly opened bar.
    const _reconcileTimers = {};
    function normalizeCryptoRawBarKey(latest, sampleTime) {
        if (!latest) return '';
        const ldt = String(latest.localDateTime || '').trim();
        if (/^\d{14}$/.test(ldt)) {
            const ms = Date.UTC(
                Number(ldt.slice(0, 4)), Number(ldt.slice(4, 6)) - 1, Number(ldt.slice(6, 8)),
                Number(ldt.slice(8, 10)), Number(ldt.slice(10, 12)), Number(ldt.slice(12, 14))
            ) - 9 * 3600000;
            if (typeof sampleTime === 'number' && Number.isFinite(ms)) return String(Math.floor(ms / 1000));
            return `${ldt.slice(0, 4)}-${ldt.slice(4, 6)}-${ldt.slice(6, 8)}`;
        }
        const ld = String(latest.localDate || latest.time || '').trim();
        if (/^\d{8}$/.test(ld)) return `${ld.slice(0, 4)}-${ld.slice(4, 6)}-${ld.slice(6, 8)}`;
        return ld.slice(0, 10);
    }
    function normalizeCandleTimeKey(t) {
        if (typeof t === 'number') return String(t);
        if (t && typeof t === 'object' && t.year) {
            return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
        }
        return String(t || '').slice(0, 10);
    }
    function scheduleCryptoRolloverReconcile(code, tf, attempt) {
        const tryNo = Number(attempt) || 0;
        const key = `${code}:${tf}`;
        clearTimeout(_reconcileTimers[key]);
        _reconcileTimers[key] = setTimeout(async () => {
            try {
                if (document.hidden || !isScannerVisible()) return;
                const st = getScannerState();
                if (!st || !st.currentStock || String(st.currentStock.code || '').toUpperCase() !== code) return;
                if ((st.activeTimeframe || '1D') !== tf || st.replayMode || st.isBarReplayActive || ws.ratioActive) return;
                const ptMap = { '1D': 'dayCandle', '1W': 'weekCandle', '1M': 'monthCandle', '1Y': 'yearCandle' };
                const pt = ptMap[tf] || tf;
                const ctrl = new AbortController();
                const tid = setTimeout(() => ctrl.abort(), 10000);
                const res = await fetch(`${getApiHost()}/api/chart/${encodeURIComponent(code)}?periodType=${encodeURIComponent(pt)}`, { signal: ctrl.signal });
                clearTimeout(tid);
                if (!res.ok) return;
                const j = await res.json();
                const raw = (j && (j.priceInfos || j.candles)) || [];
                if (!Array.isArray(raw) || !raw.length || !Array.isArray(st.currentCandles) || !st.currentCandles.length) return;
                if (String((st.currentStock && st.currentStock.code) || '').toUpperCase() !== code
                    || (st.activeTimeframe || '1D') !== tf
                    || st.replayMode || st.isBarReplayActive || ws.ratioActive) return;
                const lastC = st.currentCandles[st.currentCandles.length - 1];
                if (!lastC) return;
                const targetKey = normalizeCandleTimeKey(lastC.time);
                const latest = raw[raw.length - 1];
                const latestKey = normalizeCryptoRawBarKey(latest, lastC.time);
                if (!targetKey || latestKey !== targetKey) {
                    // Backend 15s cache still returned the previous completed bar — abort & retry once after cache TTL
                    if (tryNo === 0) scheduleCryptoRolloverReconcile(code, tf, 1);
                    return;
                }
                const vol = Number(latest.accumulatedTradingVolume ?? latest.volume ?? latest.v ?? 0);
                const o = Number(latest.openPrice ?? latest.open ?? latest.o ?? 0);
                const h = Number(latest.highPrice ?? latest.high ?? latest.h ?? 0);
                const l = Number(latest.lowPrice ?? latest.low ?? latest.l ?? 0);
                if (Number.isFinite(vol) && vol >= 0) {
                    if (vol > (Number(lastC.volume) || 0)) lastC.volume = vol;
                    if (o > 0) lastC.open = o;
                    if (h > Number(lastC.high)) lastC.high = h;
                    if (l > 0 && l < Number(lastC.low)) lastC.low = l;
                    if (st.candlestickSeries && !ws.altSeries && ws.chartType !== 'heikin' && ws.chartType !== 'renko') {
                        try { st.candlestickSeries.update(lastC); } catch (e) {}
                    } else if (ws.chartType === 'heikin' || ws.chartType === 'renko') {
                        try { applyChartTypeAndColors(); } catch (e) {}
                    }
                    if (st.volumeSeries && typeof st.volumeSeries.update === 'function') {
                        try {
                            const ux = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                                ? window.DajavataWorkspaceUX.getCandleColors() : { up: '#ef4444', down: '#3b82f6' };
                            st.volumeSeries.update({ time: lastC.time, value: lastC.volume, color: lastC.close >= lastC.open ? `${ux.up}88` : `${ux.down}88` });
                        } catch (e) {}
                    }
                }
            } catch (e) {}
        }, tryNo === 0 ? 2500 : 16500);
    }

    const _lastAlertCheckByCode = {};
    function maybeTriggerLiveAlerts(code, livePrice) {
        if (!code || !(livePrice > 0)) return;
        const now = Date.now();
        if (_lastAlertCheckByCode[code] && now - _lastAlertCheckByCode[code] < 2500) return;
        _lastAlertCheckByCode[code] = now;
        try {
            if (window.ChartScanner && typeof window.ChartScanner.checkPriceAlerts === 'function') {
                window.ChartScanner.checkPriceAlerts(code, livePrice);
            }
        } catch (e) {}
    }

    const _lastCryptoSeqByCode = {};

    function applyLivePriceToActiveChart(expectedCode, livePrice, liveChg, tradeTsMs, isCryptoTick, tradeVol, seqId) {
        const st = getScannerState();
        if (!st || !st.currentStock || !st.currentStock.code) return;
        if (st.replayMode || st.isBarReplayActive || ws.ratioActive || st.isLoadingChart) return;
        if (!Array.isArray(st.currentCandles) || !st.currentCandles.length) return;
        const candles = st.currentCandles;

        const code = String(st.currentStock.code).trim().toUpperCase();
        const expUp = String(expectedCode || code).trim().toUpperCase();
        if (code !== expUp) return;
        if (st.loadedStockCode && String(st.loadedStockCode).trim().toUpperCase() !== expUp) return;

        const isUs = isUsCode(code);
        const tf = st.activeTimeframe || '1D';
        const isIntraday = getTfSeconds(tf) > 0;
        let last = st.currentCandles[st.currentCandles.length - 1];
        if (!last || last.time == null) return;

        const prevClose = Number(last.close);
        const volAdd = (isCryptoTick && Number.isFinite(Number(tradeVol)) && Number(tradeVol) > 0 && (!seqId || _lastCryptoSeqByCode[code] !== seqId))
            ? Number(tradeVol) : 0;
        if (isCryptoTick && seqId) _lastCryptoSeqByCode[code] = seqId;
        let rolledOver = false;

        // [v176 D-09/D-10/D-11] Live 24/7 crypto rollover with KST/UTC anchor parity, BusinessDay 1D support & live trade volume
        if (isCryptoTick && isIntraday && typeof last.time === 'number') {
            const bucketSec = computeCryptoBarTime(tradeTsMs, tf);
            if (typeof bucketSec === 'number' && bucketSec > last.time) {
                const newBar = { time: bucketSec, open: livePrice, high: livePrice, low: livePrice, close: livePrice, volume: volAdd };
                st.currentCandles.push(newBar);
                if (ws.chartType === 'heikin') {
                    const prevHa = ws._lastHaBar;
                    const prevRaw = last;
                    const hC = (Number(prevRaw.open) + Number(prevRaw.high) + Number(prevRaw.low) + Number(prevRaw.close)) / 4;
                    const hO = prevHa ? (prevHa.open + prevHa.close) / 2 : (Number(prevRaw.open) + Number(prevRaw.close)) / 2;
                    ws._lastHaBar = { time: prevRaw.time, open: hO, high: Math.max(Number(prevRaw.high), hO, hC), low: Math.min(Number(prevRaw.low), hO, hC), close: hC };
                }
                last = newBar;
                rolledOver = true;
            } else if (typeof bucketSec === 'number' && typeof last.time === 'number' && bucketSec < last.time) {
                return; // [v180 D-19] Guard stale out-of-order SNAPSHOT bucket from throwing in LightweightCharts
            }
        } else if (isCryptoTick && tf === '1D') {
            const lastDayKey = normalizeDayKey(last.time);
            const utcDay = computeCryptoBarTime(tradeTsMs, '1D');
            if (lastDayKey && utcDay > lastDayKey) {
                const newBar = { time: formatDayLike(utcDay, last.time), open: livePrice, high: livePrice, low: livePrice, close: livePrice, volume: volAdd };
                st.currentCandles.push(newBar);
                if (ws.chartType === 'heikin') {
                    const prevHa = ws._lastHaBar;
                    const prevRaw = last;
                    const hC = (Number(prevRaw.open) + Number(prevRaw.high) + Number(prevRaw.low) + Number(prevRaw.close)) / 4;
                    const hO = prevHa ? (prevHa.open + prevHa.close) / 2 : (Number(prevRaw.open) + Number(prevRaw.close)) / 2;
                    ws._lastHaBar = { time: prevRaw.time, open: hO, high: Math.max(Number(prevRaw.high), hO, hC), low: Math.min(Number(prevRaw.low), hO, hC), close: hC };
                }
                last = newBar;
                rolledOver = true;
            }
        }

        last.close = livePrice;
        if (livePrice > Number(last.high)) last.high = livePrice;
        if (livePrice < Number(last.low)) last.low = livePrice;
        if (!rolledOver && volAdd > 0) {
            last.volume = (Number(last.volume) || 0) + volAdd;
        }
        if (rolledOver) {
            scheduleCryptoRolloverReconcile(code, tf);
        }
        if (isCryptoTick && st.volumeSeries && typeof st.volumeSeries.update === 'function' && (rolledOver || volAdd > 0)) {
            try {
                const ux = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                    ? window.DajavataWorkspaceUX.getCandleColors() : { up: '#ef4444', down: '#3b82f6' };
                st.volumeSeries.update({ time: last.time, value: Number(last.volume) || 0, color: last.close >= last.open ? `${ux.up}88` : `${ux.down}88` });
            } catch (e) {}
        }

        // [v202 P1-10 / v240 D15] Safe live tick updates for OHLC Bar, ATR Renko, Heikin-Ashi, and Prev-Close bar coloring
        const decorateLiveBar = (barObj, prevCloseVal) => {
            if (!ws.prevCloseColor) return barObj;
            const colors = getCandleColors();
            const isHollow = !!(window.ChartFormulaVault && typeof window.ChartFormulaVault.getUiPrefs === 'function' && window.ChartFormulaVault.getUiPrefs().hollowCandles);
            const useHollow = isHollow && ws.chartType !== 'bar';
            const isUp = Number(barObj.close) >= (Number.isFinite(prevCloseVal) ? prevCloseVal : Number(barObj.open));
            const col = isUp ? colors.up : colors.down;
            const brd = isUp ? (colors.upBorder || colors.up) : (colors.downBorder || colors.down);
            if (ws.chartType === 'bar') return { ...barObj, color: col };
            return { ...barObj, color: useHollow ? 'rgba(0,0,0,0)' : col, borderColor: brd, wickColor: col };
        };
        const prevRawClose = candles.length >= 2 ? Number(candles[candles.length - 2].close) : Number(last.open);

        if (ws.altSeries && ws.chartType === 'bar') {
            try { ws.altSeries.update(decorateLiveBar(last, prevRawClose)); } catch (e) {}
        } else if (ws.altSeries && ws.chartType !== 'candle' && ws.chartType !== 'heikin' && ws.chartType !== 'renko') {
            try { ws.altSeries.update({ time: last.time, value: livePrice }); } catch (e) {}
        } else if (st.candlestickSeries) {
            if (ws.chartType === 'renko') {
                try {
                    const nowMs = Date.now();
                    const lastBase = Number(ws._lastRenkoBase || 0);
                    const lastBrickSz = Number(ws._lastRenkoBrick || 0);
                    const crossedBrick = lastBrickSz > 0 && lastBase > 0 && Math.abs(livePrice - lastBase) >= lastBrickSz;
                    if (!crossedBrick && nowMs - (ws._lastRenkoEvalMs || 0) < 250) return;
                    ws._lastRenkoEvalMs = nowMs;
                    const colors = getCandleColors();
                    const isHollow = !!(window.ChartFormulaVault && typeof window.ChartFormulaVault.getUiPrefs === 'function' && window.ChartFormulaVault.getUiPrefs().hollowCandles);
                    const rawRenko = computeRenkoCandles(candles);
                    const renkoBars = decoratePrevCloseColors(rawRenko, colors, isHollow);
                    const lastBrick = renkoBars.length ? renkoBars[renkoBars.length - 1] : null;
                    if (lastBrick) {
                        ws._lastRenkoBase = Number(lastBrick.close || livePrice);
                        ws._lastRenkoBrick = Math.abs(Number(lastBrick.close || 0) - Number(lastBrick.open || 0)) || ws._lastRenkoBrick || 0;
                    }
                    const renkoSig = `${renkoBars.length}|${lastBrick ? `${lastBrick.time}:${lastBrick.close}` : ''}`;
                    const countChanged = renkoBars.length !== (ws._lastRenkoCount || 0);
                    if (countChanged || (renkoSig !== ws._lastRenkoSig && nowMs - (ws._lastRenkoSetMs || 0) >= 1000)) {
                        ws._lastRenkoCount = renkoBars.length;
                        ws._lastRenkoSig = renkoSig;
                        ws._lastRenkoSetMs = nowMs;
                        st.candlestickSeries.setData(renkoBars);
                        syncRenkoStatusPill(true);
                    }
                } catch (e) {}
            } else if (ws.chartType === 'heikin') {
                const prevHa = ws._lastHaBar;
                const hC = (Number(last.open) + Number(last.high) + Number(last.low) + Number(last.close)) / 4;
                const hO = prevHa ? (prevHa.open + prevHa.close) / 2 : (Number(last.open) + Number(last.close)) / 2;
                const haLast = { time: last.time, open: hO, high: Math.max(Number(last.high), hO, hC), low: Math.min(Number(last.low), hO, hC), close: hC };
                const prevHaClose = prevHa ? Number(prevHa.close) : Number(haLast.open);
                try { st.candlestickSeries.update(decorateLiveBar(haLast, prevHaClose)); } catch (e) {}
            } else {
                try { st.candlestickSeries.update(decorateLiveBar(last, prevRawClose)); } catch (e) {}
            }
        }

        // Sync stock object + header (.cs-sh-price / .cs-sh-change) + left list item (.cs-stock-item-price / .cs-stock-item-chg)
        // [v197 R01] Never leak live future price/change into header while Bar Replay is active
        if (st.replayMode || st.isBarReplayActive) {
            patchCryptoListCardDom(code, livePrice, liveChg);
            maybeTriggerLiveAlerts(code, livePrice);
            return;
        }
        st.currentStock.price = livePrice;
        if (Number.isFinite(liveChg)) {
            st.currentStock.dailyChangeRate = liveChg;
            st.currentStock.changeRate = liveChg;
        }
        const upDownCls = Number.isFinite(liveChg) ? (liveChg >= 0 ? 'text-up' : 'text-down') : '';
        const formattedPx = fmtPrice(livePrice, isUs);
        const signStr = (Number.isFinite(liveChg) && liveChg >= 0) ? '+' : '';

        const priceEl = document.querySelector('#cs-stock-header .cs-sh-price, #cs-stock-header .cs-stock-price');
        if (priceEl) {
            priceEl.textContent = formattedPx;
            if (upDownCls) {
                priceEl.classList.remove('text-up', 'text-down');
                priceEl.classList.add(upDownCls);
            }
            if (Number.isFinite(prevClose) && livePrice !== prevClose) {
                priceEl.classList.remove('cwp-flash-up', 'cwp-flash-down');
                void priceEl.offsetWidth;
                priceEl.classList.add(livePrice > prevClose ? 'cwp-flash-up' : 'cwp-flash-down');
            }
        }
        if (Number.isFinite(liveChg)) {
            const chgEl = document.querySelector('#cs-stock-header .cs-sh-change, #cs-stock-header .cs-stock-chg');
            if (chgEl) {
                chgEl.textContent = `(${signStr}${liveChg.toFixed(2)}%)`;
                chgEl.classList.remove('text-up', 'text-down');
                chgEl.classList.add(upDownCls);
            }
        }
        // Keep matching left-list card 100% synced in real time
        patchCryptoListCardDom(code, livePrice, liveChg);
        maybeTriggerLiveAlerts(code, livePrice);
        ws.lastLivePrice = livePrice;
        scheduleVisibleHLDraw();
    }

    function patchCryptoListCardDom(code, livePrice, liveChg) {
        const upCode = String(code || '').trim().toUpperCase();
        if (!upCode) return;
        const st = getScannerState();
        if (st && Array.isArray(st.cryptoUniverse)) {
            const obj = st.cryptoUniverse.find(s => s && s.code === upCode);
            if (obj) {
                obj.price = livePrice;
                if (Number.isFinite(liveChg)) {
                    obj.dailyChangeRate = liveChg;
                    obj.changeRate = liveChg;
                }
            }
        }
        const card = document.querySelector(`#cs-stock-list .cs-stock-item[data-code="${upCode}"]`);
        if (!card) return;
        const upDownCls = Number.isFinite(liveChg) ? (liveChg >= 0 ? 'text-up' : 'text-down') : '';
        const pxEl = card.querySelector('.cs-stock-item-price');
        if (pxEl) {
            pxEl.textContent = fmtPrice(livePrice, false);
            if (upDownCls) pxEl.className = `cs-stock-item-price ${upDownCls}`;
        }
        const chgEl = card.querySelector('.cs-stock-item-chg');
        if (chgEl && Number.isFinite(liveChg)) {
            chgEl.textContent = `${liveChg >= 0 ? '+' : ''}${liveChg.toFixed(2)}%`;
            chgEl.className = `cs-stock-item-chg ${upDownCls}`;
        }
    }

    function closeUpbitListWs() {
        ws.upbitListCodesKey = '';
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.unsubscribe === 'function') {
            window.DajavataUpbitWsHub.unsubscribe('scanner_list');
        }
        if (ws.upbitListWs) {
            try { ws.upbitListWs.onclose = null; ws.upbitListWs.onerror = null; ws.upbitListWs.close(); } catch (e) {}
            ws.upbitListWs = null;
        }
    }

    function scheduleUpbitListBackoff() {
        const cur = Number(ws.upbitListBackoffMs) || 1500;
        const jitter = Math.floor(Math.random() * 500);
        ws.upbitListNextRetryTs = Date.now() + cur + jitter;
        ws.upbitListBackoffMs = Math.min(30000, cur * 2);
    }

    function scheduleUpbitCandleBackoff() {
        const cur = Number(ws.upbitCandleBackoffMs) || 2000;
        const jitter = Math.floor(Math.random() * 600);
        ws.upbitCandleNextRetryTs = Date.now() + cur + jitter;
        ws.upbitCandleBackoffMs = Math.min(30000, cur * 2);
    }

    function isCodeCoveredByListWs(code) {
        if (!code || !ws.upbitListCodesKey) return false;
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.getStatus === 'function') {
            const hs = window.DajavataUpbitWsHub.getStatus();
            if (hs && hs.consumers.indexOf('scanner_list') !== -1) {
                return (`,${ws.upbitListCodesKey},`).indexOf(`,${code},`) !== -1;
            }
        }
        if (!ws.upbitListWs) return false;
        const rs = ws.upbitListWs.readyState;
        if (rs !== WebSocket.OPEN && rs !== WebSocket.CONNECTING) return false;
        return (`,${ws.upbitListCodesKey},`).indexOf(`,${code},`) !== -1;
    }

    function handleScannerListHubTick(tick) {
        if (!isScannerVisible()) return;
        const cd = tick.code;
        const px = tick.price;
        const chg = tick.chgPct;
        if (!cd.startsWith('KRW-') || !Number.isFinite(px) || px <= 0) return;
        patchCryptoListCardDom(cd, px, chg);
        maybeTriggerLiveAlerts(cd, px);
        const mcOpenNow = !!(document.getElementById('cs-multichart-overlay') && document.getElementById('cs-multichart-overlay').classList.contains('is-open'));
        if (mcOpenNow) return;
        const curSt = getScannerState();
        const curCd = String((curSt && curSt.currentStock && curSt.currentStock.code) || '').trim().toUpperCase();
        if (cd === curCd && !ws.livePaused && !(curSt && (curSt.replayMode || curSt.isBarReplayActive)) && !ws.ratioActive) {
            const msg = tick.raw || {};
            ws.upbitWsConnected = true;
            ws._cryptoWsMeta = {
                code: cd,
                high24: Number(msg.high_price) || 0,
                low24: Number(msg.low_price) || 0,
                vol24Eok: (Number(msg.acc_trade_price_24h) || 0) / 1e8,
                px,
                tsMs: tick.tsMs
            };
            applyLivePriceToActiveChart(cd, px, chg, tick.tsMs, true, tick.tradeVol, tick.seqId || null);
            updateCryptoMicroStrip(cd);
            const _nowLeg = Date.now();
            if (!ws.lastHoverBar && (_nowLeg - (ws._lastWsLegTs || 0) > 250)) {
                ws._lastWsLegTs = _nowLeg;
                updateOhlcvLegendBar(null, getActiveSourceCandles());
            }
        }
    }

    function syncUpbitListWs() {
        const st = getScannerState();
        const isCryptoTab = !!(st && st.marketFilter === 'crypto' && isScannerVisible() && !document.hidden);
        if (!isCryptoTab || typeof WebSocket === 'undefined') {
            closeUpbitListWs();
            ws.upbitListBackoffMs = 0;
            ws.upbitListNextRetryTs = 0;
            return;
        }
        const codes = Array.from(document.querySelectorAll('#cs-stock-list .cs-stock-item[data-code^="KRW-"]'))
            .slice(0, 35)
            .map(el => String(el.getAttribute('data-code') || '').trim().toUpperCase())
            .filter(Boolean);
        // [v178 B-01] Multiplex active KRW-* coin onto the single list socket to prevent duplicate Upbit WS 429 bursts
        const activeCode = String((st && st.currentStock && st.currentStock.code) || '').trim().toUpperCase();
        if (isCryptoCode(activeCode) && codes.indexOf(activeCode) === -1) {
            codes.unshift(activeCode);
        }
        if (!codes.length) return;
        const codesKey = codes.join(',');
        // [v181 U-02] Route through shared DajavataUpbitWsHub (1 socket across SPA -> 0 HTTP 429)
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.subscribe === 'function') {
            if (ws.upbitListCodesKey === codesKey) return;
            ws.upbitListCodesKey = codesKey;
            window.DajavataUpbitWsHub.subscribe('scanner_list', codes, handleScannerListHubTick, {
                onStatus: (isConn) => {
        const curSt = getScannerState();
                    const curCd = String((curSt && curSt.currentStock && curSt.currentStock.code) || '').trim().toUpperCase();
                    if (isCryptoCode(curCd) && isCodeCoveredByListWs(curCd)) {
                        closeUpbitCandleWs();
                        ws.upbitWsConnected = !!isConn;
                        updateLivePillUi();
                    }
                }
            });
            return;
        }
        // [v176 D-28 / v178 B-01] Reuse live socket; when code set expands (e.g. list finishes loading), resubscribe in-place over the SAME open socket (0 extra handshakes -> 0 HTTP 429)
        if (ws.upbitListWs && ws.upbitListCodesKey === codesKey) return;
        if (ws.upbitListWs && ws.upbitListWs.readyState === WebSocket.OPEN) {
            ws.upbitListCodesKey = codesKey;
            try {
                ws.upbitListWs.send(JSON.stringify([
                    { ticket: 'dajavata-scanner-list' },
                    { type: 'ticker', codes, isOnlyRealtime: false }
                ]));
                return;
            } catch (e) {}
        }
        if (ws.upbitListWs && ws.upbitListWs.readyState === WebSocket.CONNECTING) {
            ws.upbitListPendingCodes = codes;
            ws.upbitListCodesKey = codesKey;
            return;
        }
        if (!ws.upbitListWs && ws.upbitListNextRetryTs && Date.now() < ws.upbitListNextRetryTs) return;
        if (ws.upbitListWs) closeUpbitListWs();
        try {
            window._dajavataUpbitWsLastConnectTs = Date.now();
            const sock = new WebSocket('wss://api.upbit.com/websocket/v1');
            sock.binaryType = 'arraybuffer';
            ws.upbitListWs = sock;
            ws.upbitListCodesKey = codesKey;
            ws.upbitListPendingCodes = codes;
            sock.onopen = () => {
                if (ws.upbitListWs !== sock) { try { sock.close(); } catch (e) {} return; }
                const subCodes = (Array.isArray(ws.upbitListPendingCodes) && ws.upbitListPendingCodes.length) ? ws.upbitListPendingCodes : codes;
                ws.upbitListCodesKey = subCodes.join(',');
                try {
                    sock.send(JSON.stringify([
                        { ticket: 'dajavata-scanner-list' },
                        { type: 'ticker', codes: subCodes, isOnlyRealtime: false }
                    ]));
                } catch (e) {}
        const curSt = getScannerState();
                const curCd = String((curSt && curSt.currentStock && curSt.currentStock.code) || '').trim().toUpperCase();
                if (isCryptoCode(curCd) && isCodeCoveredByListWs(curCd)) {
                    closeUpbitCandleWs();
                    ws.upbitWsConnected = true;
                    updateLivePillUi();
                }
            };
            sock.onmessage = (ev) => {
                if (ws.upbitListWs !== sock || !isScannerVisible()) return;
                ws.upbitListBackoffMs = 0;
                ws.upbitListNextRetryTs = 0;
                try {
                    const txt = ev.data instanceof ArrayBuffer ? new TextDecoder('utf-8').decode(ev.data) : String(ev.data || '');
                    if (!txt) return;
                    const msg = JSON.parse(txt);
                    const cd = String(msg.code || '').toUpperCase();
                    const px = Number(msg.trade_price);
                    const chg = Number(msg.signed_change_rate) * 100;
                    if (cd.startsWith('KRW-') && Number.isFinite(px) && px > 0) {
                        patchCryptoListCardDom(cd, px, chg);
                        maybeTriggerLiveAlerts(cd, px);
                        // [v178 B-01] Multiplex live candle update for active KRW-* coin directly from shared socket
        const curSt = getScannerState();
                        const curCd = String((curSt && curSt.currentStock && curSt.currentStock.code) || '').trim().toUpperCase();
                        if (cd === curCd && !ws.livePaused && !(curSt && (curSt.replayMode || curSt.isBarReplayActive)) && !ws.ratioActive) {
                            const tsMs = Number(msg.trade_timestamp || msg.timestamp || Date.now());
                            // [v180 D-19] Never double-count Upbit initial SNAPSHOT volume into existing REST candle
                            const tradeVol = String(msg.stream_type || '').toUpperCase() === 'SNAPSHOT' ? 0 : (Number(msg.trade_volume) || 0);
                            const seqId = msg.sequential_id || null;
                            ws.upbitWsConnected = true;
                            ws._cryptoWsMeta = {
                                code: cd,
                                high24: Number(msg.high_price) || 0,
                                low24: Number(msg.low_price) || 0,
                                vol24Eok: (Number(msg.acc_trade_price_24h) || 0) / 1e8,
                                px,
                                tsMs
                            };
                            applyLivePriceToActiveChart(cd, px, chg, tsMs, true, tradeVol, seqId);
                            updateCryptoMicroStrip(cd);
                        }
                    }
                } catch (e) {}
            };
            sock.onclose = () => {
                if (ws.upbitListWs === sock) {
                    ws.upbitListWs = null;
                    ws.upbitListCodesKey = '';
                    if (!ws.upbitWs) {
                        ws.upbitWsConnected = false;
                        updateLivePillUi();
                    }
                    scheduleUpbitListBackoff();
                }
            };
            sock.onerror = () => {
                if (ws.upbitListWs === sock) {
                    closeUpbitListWs();
                    if (!ws.upbitWs) {
                        ws.upbitWsConnected = false;
                        updateLivePillUi();
                    }
                    scheduleUpbitListBackoff();
                }
            };
        } catch (e) {
            scheduleUpbitListBackoff();
        }
    }

    function syncUpbitCandleWs() {
        const st = getScannerState();
        const code = String((st && st.currentStock && st.currentStock.code) || '').trim().toUpperCase();
        const mcOvEl = document.getElementById('cs-multichart-overlay');
        const isMcOpen = !!(mcOvEl && mcOvEl.style.display !== 'none' && getComputedStyle(mcOvEl).display !== 'none');
        const shouldRun = !!(
            isScannerVisible() &&
            !isMcOpen &&
            !document.hidden &&
            isCryptoCode(code) &&
            !ws.livePaused &&
            !(st && (st.replayMode || st.isBarReplayActive)) &&
            !ws.ratioActive &&
            typeof WebSocket !== 'undefined'
        );

        if (!shouldRun) {
            closeUpbitCandleWs();
            ws.upbitCandleBackoffMs = 0;
            ws.upbitCandleNextRetryTs = 0;
            return;
        }
        // [v178 B-01] When on Crypto tab, route through the single shared list socket (resubscribes in-place, never opens 2 sockets)
        if (st && st.marketFilter === 'crypto') {
            syncUpbitListWs();
            if (isCodeCoveredByListWs(code)) {
                closeUpbitCandleWs();
                ws.upbitWsConnected = window.DajavataUpbitWsHub ? !!window.DajavataUpbitWsHub.getStatus().connected : !!(ws.upbitListWs && ws.upbitListWs.readyState === WebSocket.OPEN);
                updateLivePillUi();
                return;
            }
        }
        // [v178 B-01] Reuse multiplexed list socket when it already subscribes to this active coin
        if (isCodeCoveredByListWs(code)) {
            closeUpbitCandleWs();
            ws.upbitWsConnected = window.DajavataUpbitWsHub ? !!window.DajavataUpbitWsHub.getStatus().connected : !!(ws.upbitListWs && ws.upbitListWs.readyState === WebSocket.OPEN);
            updateLivePillUi();
            return;
        }
        // [v181 U-02] Route standalone active crypto coin through shared DajavataUpbitWsHub
        if (window.DajavataUpbitWsHub && typeof window.DajavataUpbitWsHub.subscribe === 'function') {
            if (ws.upbitWsCode === code) return;
            ws.upbitWsCode = code;
            window.DajavataUpbitWsHub.subscribe('scanner_candle', [code], (tick) => {
                const latestSt = getScannerState();
                const latestCd = String((latestSt && latestSt.currentStock && latestSt.currentStock.code) || '').trim().toUpperCase();
                if (tick.code !== latestCd || !isScannerVisible() || ws.livePaused || ws.ratioActive || (latestSt && (latestSt.replayMode || latestSt.isBarReplayActive))) return;
                const msg = tick.raw || {};
                ws.upbitWsConnected = true;
                ws._cryptoWsMeta = {
                    code: tick.code,
                    high24: Number(msg.high_price) || 0,
                    low24: Number(msg.low_price) || 0,
                    vol24Eok: (Number(msg.acc_trade_price_24h) || 0) / 1e8,
                    px: tick.price,
                    tsMs: tick.tsMs
                };
                applyLivePriceToActiveChart(tick.code, tick.price, tick.chgPct, tick.tsMs, true, tick.tradeVol, tick.seqId || null);
                updateCryptoMicroStrip(tick.code);
            }, {
                onStatus: (isConn) => {
                    ws.upbitWsConnected = !!isConn;
                    updateLivePillUi();
                }
            });
            return;
        }
        if (ws.upbitWs && ws.upbitWsCode === code) return;
        if (!ws.upbitWs && ws.upbitCandleNextRetryTs && Date.now() < ws.upbitCandleNextRetryTs) return;

        closeUpbitCandleWs();
        try {
            window._dajavataUpbitWsLastConnectTs = Date.now();
            const sock = new WebSocket('wss://api.upbit.com/websocket/v1');
            sock.binaryType = 'arraybuffer';
            ws.upbitWs = sock;
            ws.upbitWsCode = code;

            sock.onopen = () => {
                if (ws.upbitWs !== sock) {
                    try { sock.close(); } catch (e) {}
                    return;
                }
                ws.upbitCandleBackoffMs = 0;
                ws.upbitCandleNextRetryTs = 0;
                ws.upbitWsConnected = true;
                try {
                    sock.send(JSON.stringify([
                        { ticket: 'dajavata-scanner-live' },
                        { type: 'ticker', codes: [code], isOnlyRealtime: false }
                    ]));
                } catch (e) {}
                updateLivePillUi();
            };

            sock.onmessage = (ev) => {
                if (ws.upbitWs !== sock || ws.livePaused || !isScannerVisible()) return;
                ws.upbitCandleBackoffMs = 0;
                ws.upbitCandleNextRetryTs = 0;
                try {
                    let txt = '';
                    if (ev.data instanceof ArrayBuffer) {
                        txt = new TextDecoder('utf-8').decode(ev.data);
                    } else if (typeof ev.data === 'string') {
                        txt = ev.data;
                    }
                    if (!txt) return;
                    const msg = JSON.parse(txt);
                    if (String(msg.code || '').toUpperCase() !== code) return;
                    const px = Number(msg.trade_price);
                    const chg = Number(msg.signed_change_rate) * 100;
                    const tsMs = Number(msg.trade_timestamp || msg.timestamp || Date.now());
                    // [v230 P2-7] Guard Upbit initial SNAPSHOT trade_volume against double-counting REST candle volume
                    const tradeVol = String(msg.stream_type || '').toUpperCase() === 'SNAPSHOT' ? 0 : (Number(msg.trade_volume) || 0);
                    const seqId = msg.sequential_id || null;
                    if (Number.isFinite(px) && px > 0) {
                        ws._cryptoWsMeta = {
                            code,
                            high24: Number(msg.high_price) || 0,
                            low24: Number(msg.low_price) || 0,
                            vol24Eok: (Number(msg.acc_trade_price_24h) || 0) / 1e8,
                            px,
                            tsMs
                        };
                        applyLivePriceToActiveChart(code, px, chg, tsMs, true, tradeVol, seqId);
                        updateCryptoMicroStrip(code);
                    }
                } catch (e) {}
            };

            sock.onerror = () => {
                ws.upbitWsConnected = false;
                scheduleUpbitCandleBackoff();
                updateLivePillUi();
            };
            sock.onclose = () => {
                if (ws.upbitWs === sock) {
                    ws.upbitWs = null;
                    ws.upbitWsCode = '';
                    ws.upbitWsConnected = false;
                    scheduleUpbitCandleBackoff();
                    updateLivePillUi();
                }
            };
        } catch (e) {
            ws.upbitWsConnected = false;
            scheduleUpbitCandleBackoff();
        }
    }

    // [v176 D-17] Share official KRX/US holiday & delayed-open (2027-01-04 / 2027-11-18 10:00 KST) calendar with Home
    const CWP_KRX_HOLIDAYS = new Set([
        '2026-12-25', '2026-12-31',
        '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
        '2027-03-01', '2027-05-05', '2027-05-13', '2027-06-06',
        '2027-08-15', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16',
        '2027-10-03', '2027-10-04', '2027-10-09', '2027-10-11', '2027-12-25', '2027-12-27', '2027-12-31'
    ]);
    const CWP_KRX_DELAYED_10AM = new Set(['2027-01-04', '2027-11-18']);
    const CWP_KRX_CSAT_CLOSE_1630 = new Set(['2027-11-18']);

    function getKstYmd() {
        try {
            const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
            const y = (parts.find(p => p.type === 'year') || {}).value || '';
            const m = (parts.find(p => p.type === 'month') || {}).value || '';
            const d = (parts.find(p => p.type === 'day') || {}).value || '';
            if (y && m && d) return `${y}-${m}-${d}`;
        } catch (e) {}
        return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    }

    function isMarketOpenNow(code) {
        if (isCryptoCode(code)) return true; // 24/7/365 live crypto market
        if (isUsCode(code)) {
            if (typeof window.dajavataGetMarketSessionStatus === 'function') {
                const st = window.dajavataGetMarketSessionStatus('US');
                if (st && typeof st.isOpen === 'boolean') return st.isOpen;
                if (st && st.isHoliday) return false;
            }
            const { dow, hm } = getKstParts();
            if (dow === 0) return false;
            if (dow === 6) return hm <= 390; // Sat until 06:30 KST
            if (dow === 1) return hm >= 1320; // Mon from 22:00 KST
            return hm >= 1320 || hm <= 390;
        }
        // KRX Regular session synced with Home holiday & delayed-open (10:00 KST) table
        if (typeof window.dajavataGetMarketSessionStatus === 'function') {
            const st = window.dajavataGetMarketSessionStatus('KR');
            if (st && typeof st.isOpen === 'boolean') return st.isOpen;
        }
        const { dow, hm } = getKstParts();
        const ymd = getKstYmd();
        if (dow === 0 || dow === 6 || CWP_KRX_HOLIDAYS.has(ymd)) return false;
        const openMin = CWP_KRX_DELAYED_10AM.has(ymd) ? 600 : 540;
        const closeMin = CWP_KRX_CSAT_CLOSE_1630.has(ymd) ? 995 : 935;
        return hm >= openMin && hm <= closeMin;
    }

    function getTfSeconds(tf) {
        const s = String(tf || '');
        if (/^(\d+)m$/.test(s)) return parseInt(s, 10) * 60;
        if (/^(\d+)h$/.test(s)) return parseInt(s, 10) * 3600;
        return 0;
    }

    function formatBarCountdown(tf, code) {
        const secSpan = getTfSeconds(tf);
        if (!secSpan) return '';
        const nowMs = Date.now();
        const nowSec = Math.floor(nowMs / 1000);
        // [v178 B-18] Align KST-resampled crypto TFs (2m/45m/90m/2h/8h) to KST midnight bar boundary
        let rem;
        if (isCryptoCode(code) && KST_RESAMPLED_CRYPTO_TFS.has(String(tf || '').trim())) {
            const barStart = computeCryptoBarTime(nowMs, tf);
            rem = typeof barStart === 'number' ? Math.max(1, (barStart + secSpan) - nowSec) : (secSpan - (nowSec % secSpan));
        } else {
            rem = secSpan - (nowSec % secSpan);
        }
        const h = Math.floor(rem / 3600);
        const m = Math.floor((rem % 3600) / 60);
        const s = rem % 60;
        if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    function mountLiveTickPill() {
        const hdr = document.getElementById('cs-stock-header');
        if (!hdr) return;
        const st = getScannerState();
        const stock = st && st.currentStock;
        if (!stock || !stock.code) return;

        let pill = document.getElementById('cwp-live-tick-pill');
        if (!pill) {
            pill = document.createElement('button');
            pill.type = 'button';
            pill.id = 'cwp-live-tick-pill';
            pill.className = 'cwp-live-pill';
            pill.addEventListener('click', () => {
        const curSt = getScannerState();
                const cd = curSt && curSt.currentStock && curSt.currentStock.code;
                if (!cd) return;
                if (!isMarketOpenNow(cd)) {
                    pollSingleActiveTick(true);
                    return;
                }
                ws.livePaused = !ws.livePaused;
                updateLivePillUi();
                if (isCryptoCode(cd)) {
                    syncUpbitCandleWs();
                } else if (!ws.livePaused) {
                    pollSingleActiveTick(true);
                }
            });
            const metaRow = hdr.querySelector('.cs-sh-meta, .cs-sh-actions, .cs-sh-left') || hdr;
            metaRow.appendChild(pill);
        }
        updateLivePillUi();
    }

    function updateLivePillUi() {
        const pill = document.getElementById('cwp-live-tick-pill');
        if (!pill) return;
        const st = getScannerState();
        const code = st && st.currentStock && st.currentStock.code;
        if (!code) return;
        const openNow = isMarketOpenNow(code);
        const tf = (st && st.activeTimeframe) || '1D';
        const cdTxt = openNow ? formatBarCountdown(tf, code) : '';

        pill.classList.remove('is-idle', 'is-paused');
        if (st && (st.replayMode || st.isBarReplayActive)) {
            pill.classList.add('is-paused');
            pill.textContent = '⏯ 리플레이 훈련 중';
            pill.title = '바 리플레이 진행 중에는 미래 실시간 틱 표시가 일시 차단됩니다';
        } else if (!openNow) {
            pill.classList.add('is-idle');
            pill.textContent = '⚪ 장외 대기 · ↻ 수동 갱신';
            pill.title = '정규장 개장 시 자동으로 경량 실시간 틱 갱신이 켜집니다. 클릭 시 최신 시세를 즉시 1회 조회합니다.';
        } else if (ws.livePaused) {
            pill.classList.add('is-paused');
            pill.textContent = '⏸ LIVE 틱 일시정지';
            pill.title = '클릭하여 장중 실시간 틱 자동 갱신 재개';
        } else if (isCryptoCode(code)) {
            const wsTag = ws.upbitWsConnected ? '업비트 실시간(WS)' : '업비트 연결 중';
            pill.textContent = cdTxt ? `🟢 ${wsTag} · ⏱ ${cdTxt}` : `🟢 ${wsTag}`;
            pill.title = '업비트 공개 WebSocket 직연결: 체결 시마다 캔들·가격선이 24시간 실시간으로 움직입니다 (클릭 시 일시정지)';
        } else {
            const cadence = isUsCode(code) ? '15s' : '10s';
            pill.textContent = cdTxt ? `🟢 LIVE 틱(${cadence}) · ⏱ ${cdTxt}` : `🟢 LIVE 틱(${cadence})`;
            pill.title = '장중 활성 메인 차트 경량 실시간 틱 갱신 중 (클릭하여 일시정지)';
        }
    }

    async function pollSingleActiveTick(forceManual) {
        if (ws.liveInFlight) return;
        if (document.hidden || !isScannerVisible()) return;
        const st = getScannerState();
        if (!st || !st.currentStock || !st.currentStock.code) return;
        if (st.replayMode || st.isBarReplayActive || ws.ratioActive) return;

        const code = String(st.currentStock.code).trim().toUpperCase();
        if (isCryptoCode(code)) {
            syncUpbitCandleWs();
            return;
        }
        if (!forceManual && (ws.livePaused || !isMarketOpenNow(code))) return;

        ws.liveInFlight = true;
        try {
            const isUs = isUsCode(code);
            const ep = isUs ? '/api/stocks/realtime-us' : '/api/stocks/realtime';
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 12000);
            const res = await fetch(`${getApiHost()}${ep}?codes=${encodeURIComponent(code)}&fresh=1`, { signal: ctrl.signal });
            clearTimeout(tid);
            if (!res.ok) return;
            const json = await res.json();
            const q = json && json.realtime && (json.realtime[code] || json.realtime[code.toLowerCase()]);
            if (!q) return;

            // [v241 V01 / E02] /api/stocks/realtime (KR) returns current_price & day1 (while /realtime-us also returns price/changeRate)
            const livePrice = Number(q.current_price ?? q.price ?? q.close ?? q.last);
            const liveChg = Number(q.day1 ?? q.changeRate ?? q.chg ?? q.change_pct);
            if (!Number.isFinite(livePrice) || livePrice <= 0) return;

            // Update shared quote bus
            if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                const payload = {};
                payload[code] = { price: livePrice, chg: Number.isFinite(liveChg) ? liveChg : undefined };
                window.DajavataLiveQuotes.upsertQuotes(payload);
            }

            const latestSt = getScannerState();
            const curCodeNow = String((latestSt && latestSt.currentStock && latestSt.currentStock.code) || '').trim().toUpperCase();
            if (curCodeNow !== code) return;

            // Smoothly update last candle in place (zero synthetic candles — only live price on existing last bar!)
            applyLivePriceToActiveChart(code, livePrice, liveChg, Date.now(), false);
        } catch (e) {
            // Silent resilience on transient network abort
        } finally {
            ws.liveInFlight = false;
        }
    }

    function startLiveTickLoops() {
        if (!ws.liveCountdownTimer) {
            ws.liveCountdownTimer = setInterval(() => {
                if (!document.hidden && isScannerVisible()) {
                    updateLivePillUi();
                }
            }, 1000);
        }
        if (!ws.livePollTimer) {
            let tickCounter = 0;
            ws.livePollTimer = setInterval(() => {
                if (document.hidden || !isScannerVisible()) return;
                const st = getScannerState();
                const code = st && st.currentStock && st.currentStock.code;
                if (!code) return;
                tickCounter++;
                const isUs = isUsCode(code);
                // KR: every 10s (2 * 5s), US: every 15s (3 * 5s)
                if ((!isUs && tickCounter % 2 === 0) || (isUs && tickCounter % 3 === 0)) {
                    pollSingleActiveTick(false);
                }
            }, 5000);
        }
    }

    // =========================================================================
    // UI Mount inside Indicator Bar (Zero impact on QHD 1-line header!)
    // =========================================================================
    function mountWorkspaceInlineControls() {
        const hollowBtn = document.getElementById('cfs-btn-hollow-candles');
        const hostParent = (hollowBtn && hollowBtn.parentNode) || document.querySelector('#cs-chart-legend-bar .cs-ind-row:last-child');
        if (!hostParent) return;
        if (document.getElementById('cwp-inline-ctrl')) return;

        const ux = getUx();
        if (ux) {
            const prefs = ux.getPrefs();
            ws.chartType = prefs.chartType || 'candle';
            ws.showVisibleHL = prefs.showVisibleHL !== false;
        }

        const wrap = document.createElement('span');
        wrap.id = 'cwp-inline-ctrl';
        wrap.className = 'cwp-inline-ctrl';
        wrap.innerHTML = `
            <select id="cwp-chart-type-sel" class="cwp-type-select" aria-label="차트 유형 선택" title="차트 유형 전환 (표준 캔들 · 하이킨아시 · OHLC 바 · 렌코 ATR · 라인 · 영역 · 베이스라인)">
                <option value="candle">📊 표준 캔들</option>
                <option value="heikin">📈 하이킨아시</option>
                <option value="bar">▮ OHLC 바</option>
                <option value="renko">🧱 렌코 (ATR)</option>
                <option value="line">〰️ 라인 차트</option>
                <option value="area">🏔️ 영역 차트</option>
                <option value="baseline">⚖️ 베이스라인</option>
            </select>
            <select id="cwp-scale-mode-sel" class="cwp-type-select" aria-label="Y축 스케일 모드" title="가격축 스케일 모드 (일반 · 로그 · % 변화율 · 100 기준선)">
                <option value="0">축: 일반</option>
                <option value="1">축: 로그</option>
                <option value="2">축: %</option>
                <option value="3">축: 100</option>
            </select>
            <button type="button" id="cwp-btn-prevclose" class="cwp-mini-pill-btn${ws.prevCloseColor ? ' active' : ''}" title="직전 종가 기준 봉 색상 (시가 갭상승 음봉 착시 제거)">🎨 전일기준색</button>
            <button type="button" id="cwp-btn-hl" class="cwp-mini-pill-btn${ws.showVisibleHL ? ' active' : ''}" title="화면 가시 구간 최고가·최저가 깃발 표시">📍 고저가</button>
            <button type="button" id="cwp-btn-drawer" class="cwp-mini-pill-btn${ws.drawerOpen ? ' active' : ''}" title="커서 데이터 창 · 그림/지표 오브젝트 트리 열기 (Alt+Shift+D)">🎛️ 데이터·트리</button>
        `;

        if (hollowBtn && !hollowBtn.dataset.cwpHollowSync) {
            hollowBtn.dataset.cwpHollowSync = '1';
            hollowBtn.addEventListener('click', () => {
                setTimeout(() => {
                    const isH = hollowBtn.classList.contains('active');
                    if (isH && ws.chartType !== 'candle' && ws.chartType !== 'heikin') {
                        ws.chartType = 'candle';
                        const selEl = document.getElementById('cwp-chart-type-sel');
                        if (selEl) selEl.value = 'candle';
                        if (ux) ux.setPrefs({ chartType: 'candle' });
                    }
                    applyChartTypeAndColors();
                    try { window.dispatchEvent(new CustomEvent('dajavata:chart-type-changed', { detail: { chartType: isH ? 'hollow' : (ws.chartType || 'candle') } })); } catch (e) {}
                }, 30);
            });
        }

        if (hollowBtn && hollowBtn.parentNode === hostParent) {
            hostParent.insertBefore(wrap, hollowBtn.nextSibling);
        } else {
            hostParent.appendChild(wrap);
        }

        const sel = document.getElementById('cwp-chart-type-sel');
        if (sel) {
            sel.value = ws.chartType;
            sel.addEventListener('change', () => {
                ws.chartType = sel.value || 'candle';
                // [v180 D-10] Cleanly deactivate Hollow Candle button when switching to Line/Area/Baseline
                if (ws.chartType !== 'candle' && ws.chartType !== 'heikin' && hollowBtn && hollowBtn.classList.contains('active')) {
                    hollowBtn.classList.remove('active');
                    if (window.ChartFormulaVault && typeof window.ChartFormulaVault.updateUiPrefs === 'function') {
                        window.ChartFormulaVault.updateUiPrefs({ hollowCandles: false });
                    }
                }
                if (ux) ux.setPrefs({ chartType: ws.chartType });
                applyChartTypeAndColors();
                try { window.dispatchEvent(new CustomEvent('dajavata:chart-type-changed', { detail: { chartType: ws.chartType } })); } catch (e) {}
            });
        }

        const hlBtn = document.getElementById('cwp-btn-hl');
        if (hlBtn) {
            hlBtn.addEventListener('click', () => {
                ws.showVisibleHL = !ws.showVisibleHL;
                hlBtn.classList.toggle('active', ws.showVisibleHL);
                if (ux) ux.setPrefs({ showVisibleHL: ws.showVisibleHL });
                scheduleVisibleHLDraw();
            });
        }
        const scaleSel = document.getElementById('cwp-scale-mode-sel');
        if (scaleSel) {
            const stCur = getScannerState();
            if (stCur && stCur.logScale && ws.priceScaleMode === 0) ws.priceScaleMode = 1;
            scaleSel.value = String(ws.priceScaleMode);
            scaleSel.addEventListener('change', () => {
                applyPriceScaleMode(Number(scaleSel.value));
            });
        }
        const logChkEl = document.getElementById('cs-chk-log-scale');
        if (logChkEl && !logChkEl.dataset.cwpScaleSync) {
            logChkEl.dataset.cwpScaleSync = '1';
            logChkEl.addEventListener('change', () => {
                ws.priceScaleMode = logChkEl.checked ? 1 : (ws.priceScaleMode === 1 ? 0 : ws.priceScaleMode);
                const sEl = document.getElementById('cwp-scale-mode-sel');
                if (sEl) sEl.value = String(ws.priceScaleMode);
            });
        }
        const prevBtn = document.getElementById('cwp-btn-prevclose');
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                ws.prevCloseColor = !ws.prevCloseColor;
                prevBtn.classList.toggle('active', ws.prevCloseColor);
                try { localStorage.setItem('dajavata_tv2_prevclose_v1', ws.prevCloseColor ? '1' : '0'); } catch (e) {}
                applyChartTypeAndColors();
            });
        }

        const drawerBtn = document.getElementById('cwp-btn-drawer');
        if (drawerBtn) {
            drawerBtn.addEventListener('click', () => toggleSideDrawer());
        }

        // Add Ratio option into #cs-compare-basis-sel cleanly (without changing select width)
        const basisSel = document.getElementById('cs-compare-basis-sel');
        if (basisSel && !basisSel.querySelector('option[value="ratio"]')) {
            const opt = document.createElement('option');
            opt.value = 'ratio';
            opt.textContent = '비교: 비율 캔들(A÷B)';
            basisSel.appendChild(opt);
        }
    }

    // [v175 U-06] Scanner Crypto Micro-Strip (24h High/Low Range Bar · 24h KRW Volume · Live Kimchi Premium % · Zero extra APIs)
    function updateCryptoMicroStrip(expectedCode) {
        const hdr = document.getElementById('cs-stock-header');
        if (!hdr) return;
        const st = getScannerState();
        const code = String(expectedCode || (st && st.currentStock && st.currentStock.code) || '').trim().toUpperCase();
        let strip = document.getElementById('cwp-crypto-micro-strip');
        if (!isCryptoCode(code)) {
            if (strip) strip.style.display = 'none';
            return;
        }
        if (!strip) {
            strip = document.createElement('div');
            strip.id = 'cwp-crypto-micro-strip';
            strip.className = 'cwp-crypto-micro-strip';
            hdr.parentNode.insertBefore(strip, hdr.nextSibling);
        }
        const meta = (ws._cryptoWsMeta && ws._cryptoWsMeta.code === code) ? ws._cryptoWsMeta : null;
        const crObj = (st && Array.isArray(st.cryptoUniverse)) ? st.cryptoUniverse.find(x => x && x.code === code) : null;
        const px = (meta && meta.px > 0) ? meta.px : Number((st && st.currentStock && st.currentStock.price) || (crObj && crObj.price) || 0);
        const hi24 = meta && meta.high24 > 0 ? meta.high24 : 0;
        const lo24 = meta && meta.low24 > 0 ? meta.low24 : 0;
        const volEok = (meta && meta.vol24Eok > 0) ? meta.vol24Eok : ((crObj && crObj.marcap > 0) ? (crObj.marcap / 1e8) : 0);
        // [v176 D-27] Compute live Kimchi Premium from live KRW price + structured globalUsdt * usdtKrw (fallback to snapshot with basis time)
        const gUsdt = Number((crObj && crObj.globalUsdt) || (st && st.currentStock && st.currentStock.globalUsdt) || 0);
        const uKrw = Number((crObj && crObj.usdtKrw) || (st && st.currentStock && st.currentStock.usdtKrw) || 0);
        const kimpUpd = String((crObj && crObj.kimpUpdatedAt) || (st && st.currentStock && st.currentStock.kimpUpdatedAt) || '');
        let kimpBadge = '-';
        let kimpTitle = '실질 김프 (업비트 USDT 기준)';
        if (px > 0 && gUsdt > 0 && uKrw > 0) {
            const liveKp = ((px / (gUsdt * uKrw)) - 1) * 100;
            if (Number.isFinite(liveKp) && liveKp >= -60 && liveKp <= 150) {
                kimpBadge = `${liveKp >= 0 ? '+' : ''}${liveKp.toFixed(2)}%`;
                kimpTitle = kimpUpd ? `실시간 원화가 반영 · 해외가/USDT 기준 ${kimpUpd}` : '실시간 원화가 반영 실질 김프';
            }
        } else {
            const themeStr = String((crObj && crObj.theme) || (st && st.currentStock && st.currentStock.theme) || '');
            const kimpMatch = themeStr.match(/김프\s*([+-]?\d+(?:\.\d+)?%)/);
            if (kimpMatch) {
                kimpBadge = kimpMatch[1];
                kimpTitle = kimpUpd ? `스냅샷 기준 ${kimpUpd}` : '스냅샷 기준 실질 김프';
            }
        }
        const kimpCls = kimpBadge.startsWith('+') ? 'text-up' : (kimpBadge.startsWith('-') ? 'text-down' : '');
        let rangeHtml = '<span class="cwp-cms-muted">24h 고저 WS 수신 중...</span>';
        if (hi24 > lo24 && px > 0) {
            const pct = Math.max(0, Math.min(100, ((px - lo24) / (hi24 - lo24)) * 100));
            rangeHtml = `
                <span class="cwp-cms-k">24h 레인지</span>
                <span class="cwp-cms-v">${fmtPrice(lo24, false)}</span>
                <span class="cwp-cms-bar" title="현재 위치 ${pct.toFixed(0)}%"><span class="cwp-cms-dot" style="left:${pct.toFixed(1)}%;"></span></span>
                <span class="cwp-cms-v">${fmtPrice(hi24, false)}</span>
            `;
        }
        const wasProvOpen = !!(strip.querySelector('#cwp-cms-prov-details') && strip.querySelector('#cwp-cms-prov-details').open);
        const wsTsMs = (meta && meta.tsMs > 0) ? meta.tsMs : 0;
        const wsClockTxt = wsTsMs > 0 ? `${new Date(wsTsMs + 9 * 3600000).toISOString().slice(11, 19)} KST` : '대기 중';
        const snapEpoch = (() => {
            const raw = String(kimpUpd || '').replace(' KST', '').replace(' ', 'T');
            const p = raw ? Date.parse(`${raw}+09:00`) : NaN;
            return Number.isFinite(p) ? p : 0;
        })();
        const deltaSec = (wsTsMs > 0 && snapEpoch > 0) ? Math.max(0, Math.round((wsTsMs - snapEpoch) / 1000)) : null;
        const deltaTxt = deltaSec == null ? '-' : (deltaSec >= 60 ? `${Math.floor(deltaSec / 60)}분 ${deltaSec % 60}초` : `${deltaSec}초`);

        strip.style.display = 'flex';
        strip.innerHTML = `
            <span class="cwp-cms-chip">🪙 <strong>${esc(code)}</strong></span>
            <span class="cwp-cms-chip">${rangeHtml}</span>
            <span class="cwp-cms-chip"><span class="cwp-cms-k">24h 거래대금</span> <strong>${volEok > 0 ? Math.round(volEok).toLocaleString('ko-KR') + '억' : '-'}</strong></span>
            <span class="cwp-cms-chip" title="${esc(kimpTitle)}"><span class="cwp-cms-k">실질 김프</span> <strong class="${kimpCls}">${esc(kimpBadge)}</strong></span>
            <details class="cwp-cms-prov" id="cwp-cms-prov-details"${wasProvOpen ? ' open' : ''}>
                <summary class="cwp-cms-prov-sum" title="현재가·김프 기준 시각 및 출처 확인 (추가 호출 0건)">🕒 출처</summary>
                <div class="cwp-cms-prov-body">
                    <span>원화가: Upbit WS (${esc(wsClockTxt)})</span>
                    <span>해외/USDT 기준: ${esc(kimpUpd || '스냅샷')}</span>
                    <span>시각차(Δ): ${esc(deltaTxt)}</span>
                </div>
            </details>
            <a href="/?view=quant-crypto-desk" rel="nofollow" class="cwp-cms-link" id="cwp-cms-desk-link" title="크립토 차익 데스크(김프·펀딩비) 열기">⚡ 차익 데스크 ↗</a>
        `;
        const dl = strip.querySelector('#cwp-cms-desk-link');
        if (dl) {
            dl.addEventListener('click', (e) => {
                e.preventDefault();
                const go = () => { if (window.QuantHub && typeof window.QuantHub.navigate === 'function') window.QuantHub.navigate('quant-crypto-desk'); };
                if (typeof window.ensureQuantHubLoaded === 'function') Promise.resolve(window.ensureQuantHubLoaded()).then(go);
                else go();
            });
        }
    }

    // [v175 U-08] Sync OLED Pure Black into Lightweight Charts canvas background
    function applyOledChartBg() {
        const st = getScannerState();
        if (!st) return;
        const isLight = !!(document.body && document.body.classList.contains('light-theme'));
        const isOled = !isLight && !!(document.body && document.body.classList.contains('oled-black-theme'));
        const bgCol = isLight ? '#ffffff' : (isOled ? '#000000' : '#0f172a');
        [st.chartInstance, st.splitMtfChart].forEach(ch => {
            if (ch && typeof ch.applyOptions === 'function') {
                try { ch.applyOptions({ layout: { background: { type: 'solid', color: bgCol } } }); } catch (e) {}
            }
        });
    }

    function refreshAllWorkspaceUi() {
        mountWorkspaceInlineControls();
        mountFlagFilterBar();
        decorateStockListFlags();
        renderTabStrip();
        mountLaserButton();
        mountLiveTickPill();
        updateCryptoMicroStrip();
        applyOledChartBg();
        bindChartSubscriptions();
        applyChartTypeAndColors();
        syncUpbitCandleWs();
        if (ws.drawerOpen) renderDrawerBody();
    }

    function boot() {
        if (ws.uiMounted) return;
        ws.uiMounted = true;

        window.addEventListener('dajavata:chart-rendered', () => {
            ws.lastHoverBar = null;
            const st = getScannerState();
            if (st && st.currentStock) syncActiveStockIntoTabs(st.currentStock);
            refreshAllWorkspaceUi();
            if (ws.ratioActive && st && st.compareBasis === 'ratio' && st.compareSymbol) {
                applyRatioModeFromCompare({ symbol: st.compareSymbol, basis: 'ratio', raw: st._cwpLastCompareRaw });
            }
        });

        window.addEventListener('dajavata:compare-updated', (ev) => {
            applyRatioModeFromCompare((ev && ev.detail) || {});
        });

        window.addEventListener('dajavata:candle-colors-changed', () => {
            applyOledChartBg();
            applyChartTypeAndColors();
        });
        window.addEventListener('dajavata:theme-changed', () => {
            applyOledChartBg();
            renderTabStrip();
            if (typeof scheduleVisibleHLDraw === 'function') scheduleVisibleHLDraw();
        });
        // [v243 Z08] Immediately mask/unmask Multi-Tab Strip when entering or exiting Blind Replay
        window.addEventListener('dajavata:blind-changed', () => {
            renderTabStrip();
        });
        window.addEventListener('dajavata:price-scale-changed', (ev) => {
            const det = (ev && ev.detail) || {};
            if (det.source !== 'workspace-pro' && Number.isFinite(Number(det.mode))) {
                ws.priceScaleMode = Number(det.mode);
                const sel = document.getElementById('cwp-scale-mode-sel');
                if (sel && String(sel.value) !== String(ws.priceScaleMode)) sel.value = String(ws.priceScaleMode);
            }
            if (typeof scheduleVisibleHLDraw === 'function') scheduleVisibleHLDraw();
        });

        window.addEventListener('dajavata:color-flags-changed', () => {
            mountFlagFilterBar();
            decorateStockListFlags();
            renderTabStrip();
        });

        window.addEventListener('dajavata:split-mtf-rendered', () => {
            applyChartTypeToSplitMtf();
        });

        window.addEventListener('dajavata:stock-changing', () => {
            ws.lastHoverBar = null;
            closeUpbitCandleWs();
            clearRatioModeState(getScannerState(), false);
        });

        window.addEventListener('dajavata:multichart-opened', () => {
            closeUpbitCandleWs();
        });
        window.addEventListener('dajavata:multichart-closed', () => {
            syncUpbitCandleWs();
        });

        window.addEventListener('dajavata:blind-changed', () => {
            ws.lastHoverBar = null;
            const dsPop = document.getElementById('cwp-data-status-pop');
            if (dsPop) dsPop.remove();
            updateOhlcvLegendBar(null, getActiveSourceCandles());
            if (ws.drawerOpen) renderDrawerBody();
            if (ws.ratioActive) {
                const bEl = document.getElementById('cwp-ratio-banner');
                const slicedR = getActiveSourceCandles();
                if (bEl && slicedR && slicedR.length >= 2) {
                    const firstC = Number(slicedR[0].close || 0);
                    const lastC = Number(slicedR[slicedR.length - 1].close || 0);
                    const pct = firstC > 0 ? ((lastC - firstC) / firstC) * 100 : 0;
                    const sp = bEl.querySelector('span');
                    const rLbl = document.body.classList.contains('tv2-replay-blind') ? '🙈 블라인드 비율 캔들' : ws.ratioLabel;
                    if (sp) sp.innerHTML = `📐 상대강도 비율 캔들: <strong>${esc(rLbl)}</strong> (${slicedR.length}봉 · 현재 비율 ${lastC.toFixed(4)} / 구간 ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
                }
            }
        });

        window.addEventListener('dajavata:replay-step', () => {
            ws.lastHoverBar = null;
            const dsPop = document.getElementById('cwp-data-status-pop');
            if (dsPop) dsPop.remove();
            const st = getScannerState();
            if (st && st.replayMode) {
                closeUpbitCandleWs();
                applyChartTypeAndColors();
            } else {
                applyChartTypeAndColors();
                syncUpbitCandleWs();
            }
            updateOhlcvLegendBar(null, getActiveSourceCandles());
            if (ws.drawerOpen) renderDrawerBody();
            // [v180 D-08] Keep #cwp-ratio-banner strictly causal on the sliced replay range (0 future ratio leak)
            if (ws.ratioActive) {
                const bEl = document.getElementById('cwp-ratio-banner');
                const slicedR = getActiveSourceCandles();
                if (bEl && slicedR && slicedR.length >= 2) {
                    const firstC = Number(slicedR[0].close || 0);
                    const lastC = Number(slicedR[slicedR.length - 1].close || 0);
                    const pct = firstC > 0 ? ((lastC - firstC) / firstC) * 100 : 0;
                    const sp = bEl.querySelector('span');
                    const rLbl = document.body.classList.contains('tv2-replay-blind') ? '🙈 블라인드 비율 캔들' : ws.ratioLabel;
                    if (sp) sp.innerHTML = `📐 상대강도 비율 캔들: <strong>${esc(rLbl)}</strong> (${slicedR.length}봉 · 현재 비율 ${lastC.toFixed(4)} / 구간 ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
                }
            }
        });

        window.addEventListener('dajavata:vault-restored', () => {
            const ux = getUx();
            if (ux) {
                const prefs = ux.getPrefs();
                ws.chartType = prefs.chartType || 'candle';
                ws.showVisibleHL = prefs.showVisibleHL !== false;
                const selEl = document.getElementById('cwp-chart-type-sel');
                if (selEl) selEl.value = ws.chartType;
                const hlBtn = document.getElementById('cwp-btn-hl');
                if (hlBtn) hlBtn.classList.toggle('active', ws.showVisibleHL);
            }
            refreshAllWorkspaceUi();
        });

        window.addEventListener('dajavata:scanner-hidden', () => {
            closeUpbitCandleWs();
            closeUpbitListWs();
            if (ws.laserActive) stopLaserMode();
        });
        window.addEventListener('beforeunload', () => {
            closeUpbitCandleWs();
            closeUpbitListWs();
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                closeUpbitCandleWs();
                closeUpbitListWs();
                if (ws.laserActive) stopLaserMode();
            } else {
                syncUpbitCandleWs();
                syncUpbitListWs();
            }
        });

        // Keyboard shortcut Alt+Shift+D for Data Window / Object Tree (avoids Windows Alt+D address bar), ESC to exit Laser
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && ws.laserActive) {
                stopLaserMode();
            }
            if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'd' || e.key === 'D')) {
                const activeEl = document.activeElement;
                const tag = (activeEl && activeEl.tagName) || '';
                const isTyping = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || !!(activeEl && activeEl.isContentEditable);
                const mcOv = document.getElementById('cs-multichart-overlay');
                if (!isTyping && !(mcOv && mcOv.classList.contains('is-open')) && isScannerVisible()) {
                    e.preventDefault();
                    toggleSideDrawer();
                }
            }
        });

        // Observe left stock list re-renders to attach flag dots cleanly
        const observeList = () => {
            const listEl = document.getElementById('cs-stock-list');
            if (!listEl || listEl.dataset.cwpObserved) return;
            listEl.dataset.cwpObserved = '1';
            const mo = new MutationObserver(() => decorateStockListFlags());
            mo.observe(listEl, { childList: true });
        };

        setInterval(() => {
            if (document.hidden || !isScannerVisible()) return;
            observeList();
            if (!document.getElementById('cwp-inline-ctrl')) mountWorkspaceInlineControls();
            if (!document.getElementById('cwp-flag-bar')) mountFlagFilterBar();
            if (!document.getElementById('cwp-btn-laser')) mountLaserButton();
            if (!document.getElementById('cwp-live-tick-pill')) mountLiveTickPill();
            syncUpbitListWs();
        }, 700);

        startLiveTickLoops();
        setTimeout(refreshAllWorkspaceUi, 250);
    }

    window.ChartWorkspacePro = {
        refreshAll: refreshAllWorkspaceUi,
        toggleSideDrawer,
        setChartType(t) {
            ws.chartType = t || 'candle';
            const sel = document.getElementById('cwp-chart-type-sel');
            if (sel) sel.value = ws.chartType;
            applyChartTypeAndColors();
        },
        getChartType: () => ws.chartType || 'candle',
        setPriceScaleMode(m) {
            applyPriceScaleMode(m);
        },
        getPriceScaleMode: () => Number(ws.priceScaleMode || 0),
        togglePrevCloseColor() {
            const btn = document.getElementById('cwp-btn-prevclose');
            if (btn) btn.click();
            else {
                ws.prevCloseColor = !ws.prevCloseColor;
                applyChartTypeAndColors();
            }
        },
        isRatioMode: () => !!ws.ratioActive,
        hasActiveListFilters: () => (ws.activeFlagFilter !== 'all' || ws.activeQuickFilter !== 'all'),
        getActiveFilterSignature: () => `${ws.activeFlagFilter || 'all'}|${ws.activeQuickFilter || 'all'}`,
        getActiveQuickFilter: () => ws.activeQuickFilter || 'all',
        getQuickFilterReason: (code, stock) => getQuickFilterReason(code, stock),
        matchesListFilters: (stock) => matchesListFiltersForStock(stock),
        computeRenkoCandles,
        toggleLaser() {
            if (ws.laserActive) stopLaserMode();
            else startLaserMode();
        },
        pollLiveTickNow: () => pollSingleActiveTick(true),
        getState: () => ({ ...ws })
    };

    if (document.readyState !== 'loading') boot();
    else document.addEventListener('DOMContentLoaded', boot);
})();
