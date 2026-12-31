/* ==========================================================================
   DAJAVATA v168 Global Workspace UX Module (workspace_global_ux.js)
   - CS-05: Real-Time Next High-Impact Macro Event Countdown Pill (Home + Quant Hub)
   - CS-06: OLED Pure Black Theme + Global Candle Color Flip + Quick Trader Bookmarks
   - Shared Local-First Preferences & Vault v3 Store Helpers (Zero-PII)
   ========================================================================== */
(function () {
    'use strict';

    const PREFS_KEY = 'dajavata_workspace_prefs_v1';
    const BOOKMARKS_KEY = 'dajavata_quick_bookmarks_v1';
    const FLAGS_KEY = 'dajavata_color_flags_v1';
    const TABS_KEY = 'dajavata_cs_tabs_v1';

    const DEFAULT_BOOKMARKS = [
        { name: 'DART 공시', url: 'https://dart.fss.or.kr/' },
        { name: '네이버 금융', url: 'https://finance.naver.com/' },
        { name: 'Finviz', url: 'https://finviz.com/' },
        { name: 'FRED 거시', url: 'https://fred.stlouisfed.org/' },
        { name: '업비트', url: 'https://upbit.com/' },
        { name: '바이낸스', url: 'https://www.binance.com/' }
    ];

    const HIGH_EVENT_KO = [
        [/fomc.*minutes/i, 'FOMC 의사록'],
        [/fomc|fed interest rate|federal funds/i, 'FOMC 금리결정'],
        [/core cpi/i, '미국 근원 CPI'],
        [/\bcpi\b|consumer price index/i, '미국 CPI 물가'],
        [/core pce/i, '미국 근원 PCE'],
        [/\bpce\b/i, '미국 PCE 물가'],
        [/nonfarm payroll|non-farm payroll|\bnfp\b/i, '미국 비농업고용'],
        [/unemployment rate/i, '미국 실업률'],
        [/\bppi\b|producer price/i, '미국 PPI 물가'],
        [/\bgdp\b/i, '미국 GDP'],
        [/ism manufacturing/i, '미국 ISM 제조업'],
        [/ism services|ism non-manufacturing/i, '미국 ISM 서비스'],
        [/retail sales/i, '미국 소매판매'],
        [/powell/i, '파월 의장 연설']
    ];

    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function safeReadJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            return parsed != null ? parsed : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function safeWriteJson(key, val) {
        try {
            localStorage.setItem(key, JSON.stringify(val));
        } catch (e) {}
    }

    function sanitizeExternalUrl(raw) {
        const s = String(raw || '').trim();
        if (!s) return '';
        const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
        try {
            const u = new URL(withProto);
            if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
            return u.href;
        } catch (e) {
            return '';
        }
    }

    function getPrefs() {
        const p = safeReadJson(PREFS_KEY, {});
        return {
            oledBlack: !!p.oledBlack,
            globalColors: !!p.globalColors,
            chartType: typeof p.chartType === 'string' ? p.chartType : 'candle',
            showVisibleHL: p.showVisibleHL !== false
        };
    }

    function setPrefs(patch) {
        const next = { ...getPrefs(), ...(patch || {}) };
        safeWriteJson(PREFS_KEY, next);
        applyThemeAndColorPrefs(next);
        try {
            window.dispatchEvent(new CustomEvent('dajavata:workspace-prefs-changed', { detail: next }));
        } catch (e) {}
        return next;
    }

    function getCandleColors() {
        const prefs = getPrefs();
        if (prefs.globalColors) {
            return {
                up: '#10b981',
                down: '#ef4444',
                upBorder: '#10b981',
                downBorder: '#ef4444',
                upText: '#10b981',
                downText: '#ef4444',
                mode: 'global'
            };
        }
        return {
            up: '#ef4444',
            down: '#3b82f6',
            upBorder: '#ef4444',
            downBorder: '#3b82f6',
            upText: '#ef4444',
            downText: '#3b82f6',
            mode: 'kr'
        };
    }

    function applyThemeAndColorPrefs(prefs) {
        const p = prefs || getPrefs();
        if (!document.body) return;
        const isLight = document.body.classList.contains('light-theme');
        if (p.oledBlack && !isLight) {
            document.body.classList.add('oled-black-theme');
        } else {
            document.body.classList.remove('oled-black-theme');
        }
        const metaTc = document.querySelector('meta[name="theme-color"]');
        if (metaTc) metaTc.setAttribute('content', isLight ? '#f8fafc' : (p.oledBlack ? '#000000' : '#0a0b10'));
        document.body.classList.toggle('global-colors-theme', !!p.globalColors);
        try {
            window.dispatchEvent(new CustomEvent('dajavata:candle-colors-changed', { detail: getCandleColors() }));
        } catch (e) {}
    }

    function getBookmarks() {
        const raw = localStorage.getItem(BOOKMARKS_KEY);
        if (raw === null) return DEFAULT_BOOKMARKS.slice();
        const list = safeReadJson(BOOKMARKS_KEY, []);
        if (!Array.isArray(list)) return DEFAULT_BOOKMARKS.slice();
        return list.filter(x => x && x.name && sanitizeExternalUrl(x.url)).slice(0, 16);
    }

    function setBookmarks(list) {
        const clean = (Array.isArray(list) ? list : [])
            .map(x => ({ name: String(x.name || '').trim().slice(0, 20), url: sanitizeExternalUrl(x.url) }))
            .filter(x => x.name && x.url)
            .slice(0, 16);
        safeWriteJson(BOOKMARKS_KEY, clean);
        return clean;
    }

    function getFlags() {
        const obj = safeReadJson(FLAGS_KEY, {});
        return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    }

    function setFlag(code, color) {
        const key = String(code || '').trim().toUpperCase();
        if (!key) return {};
        const flags = getFlags();
        if (!color || color === 'none') {
            delete flags[key];
        } else if (['red', 'orange', 'green', 'blue'].includes(color)) {
            flags[key] = color;
        }
        safeWriteJson(FLAGS_KEY, flags);
        try {
            window.dispatchEvent(new CustomEvent('dajavata:color-flags-changed', { detail: { code: key, color: flags[key] || null, flags } }));
        } catch (e) {}
        return flags;
    }

    function getTabs() {
        const arr = safeReadJson(TABS_KEY, []);
        return Array.isArray(arr) ? arr.filter(x => x && x.code).slice(0, 6) : [];
    }

    function setTabs(arr) {
        const clean = (Array.isArray(arr) ? arr : [])
            .filter(x => x && x.code)
            .slice(0, 6)
            .map(x => ({
                code: String(x.code).trim().toUpperCase(),
                name: String(x.name || x.code).trim().slice(0, 24),
                pinned: !!x.pinned
            }));
        safeWriteJson(TABS_KEY, clean);
        return clean;
    }

    // ---------- CS-05: Macro Event Live Countdown ----------
    let _macroEventsCache = null;
    let _macroFetchPromise = null;
    let _macroCountdownTimer = null;

    function translateMacroTitle(raw) {
        const title = String(raw || '').trim();
        for (const [re, ko] of HIGH_EVENT_KO) {
            if (re.test(title)) return ko;
        }
        return title.length > 22 ? `${title.slice(0, 20)}…` : title;
    }

    function isHighImpactEvent(ev) {
        if (!ev) return false;
        const imp = String(ev.impact || '').toLowerCase();
        const title = String(ev.event || '');
        if (imp === 'high' || imp === '3') return true;
        return HIGH_EVENT_KO.some(([re]) => re.test(title));
    }

    function mergeSharedMarketIndicesSafely(d) {
        if (!d || typeof d !== 'object') return window._dajavataMarketIndicesCache || null;
        const prev = window._dajavataMarketIndicesCache;
        const prevLive = !!(prev && prev._isLive);
        const prevUpd = String((prev && prev.updated_at) || '');
        const nextUpd = String(d.updated_at || '');
        // [v241 V02 / E01] Never let static market_indices_cache.json overwrite live _isLive USD/KRW FX & indices
        if (prevLive && prev) {
            if (d.macro_snapshot) prev.macro_snapshot = d.macro_snapshot;
            if (d.macro_next_events) prev.macro_next_events = d.macro_next_events;
            return prev;
        }
        if (!prev || !prevUpd || !nextUpd || nextUpd >= prevUpd) {
            window._dajavataMarketIndicesCache = d;
            return d;
        }
        return prev;
    }

    function getSharedMarketIndicesCache(forceRefresh) {
        if (!forceRefresh && window._dajavataMarketIndicesCache && typeof window._dajavataMarketIndicesCache === 'object') {
            return Promise.resolve(window._dajavataMarketIndicesCache);
        }
        if (!forceRefresh && window._dajavataMarketIndicesPromise) {
            return window._dajavataMarketIndicesPromise.then(d => mergeSharedMarketIndicesSafely(d)).catch(() => null);
        }
        const p = fetch('data/market_indices_cache.json', { cache: forceRefresh ? 'no-cache' : 'default' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => mergeSharedMarketIndicesSafely(d))
            .catch(() => null);
        if (!forceRefresh) window._dajavataMarketIndicesPromise = p;
        return p;
    }

    function parseCompactMacroEvents(rawList) {
        const seen = new Set();
        return (Array.isArray(rawList) ? rawList : [])
            .filter(ev => ev && ev.t && isHighImpactEvent(ev))
            .map(ev => ({
                ts: Date.parse(ev.t),
                dateStr: String(ev.t).slice(0, 10),
                rawTitle: String(ev.event || ''),
                koTitle: translateMacroTitle(ev.event)
            }))
            .filter(x => {
                if (!Number.isFinite(x.ts)) return false;
                const k = `${x.ts}|${x.rawTitle}`;
                if (seen.has(k)) return false;
                seen.add(k);
                return true;
            })
            .sort((a, b) => a.ts - b.ts);
    }

    function fetchMacroCalendarOnce() {
        if (_macroEventsCache && _macroEventsCache.length) return Promise.resolve(_macroEventsCache);
        if (_macroFetchPromise) return _macroFetchPromise;
        // [v221 Lossless Speed] Use compact macro_next_events embedded in market_indices_cache.json (0KB extra vs 976KB quant_hub_calendar.json); seamless fallback if absent/expired
        _macroFetchPromise = getSharedMarketIndicesCache(false)
            .then(mi => {
                const compactRaw = mi && Array.isArray(mi.macro_next_events) ? mi.macro_next_events : null;
                if (compactRaw && compactRaw.length) {
                    const parsedCompact = parseCompactMacroEvents(compactRaw);
                    const nowMs = Date.now();
                    if (parsedCompact.some(x => x.ts > nowMs - 3600000)) {
                        _macroEventsCache = parsedCompact;
                        return _macroEventsCache;
                    }
                }
                return fetch('data/quant_hub_calendar.json', { cache: 'default' })
                    .then(r => (r.ok ? r.json() : null))
                    .then(data => {
                        const cal = (data && data.calendar) || {};
                        const rawList = [];
                        if (Array.isArray(cal.us_economic)) rawList.push(...cal.us_economic);
                        if (cal.months && typeof cal.months === 'object') {
                            Object.values(cal.months).forEach(mObj => {
                                if (mObj && Array.isArray(mObj.economic)) rawList.push(...mObj.economic);
                            });
                        }
                        _macroEventsCache = parseCompactMacroEvents(rawList);
                        if (!_macroEventsCache.length) _macroFetchPromise = null;
                        return _macroEventsCache;
                    });
            })
            .catch(() => {
                _macroFetchPromise = null;
                return [];
            });
        return _macroFetchPromise;
    }

    function getNextMacroEvent(events) {
        const list = Array.isArray(events) ? events : _macroEventsCache;
        if (!list || !list.length) return null;
        const now = Date.now();
        for (let i = 0; i < list.length; i++) {
            if (list[i].ts > now) return list[i];
        }
        return null;
    }

    function formatCountdown(ms) {
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const d = Math.floor(totalSec / 86400);
        const h = Math.floor((totalSec % 86400) / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        const hh = String(h).padStart(2, '0');
        const mm = String(m).padStart(2, '0');
        const ss = String(s).padStart(2, '0');
        return d > 0 ? `${d}일 ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
    }

    function openMacroCalendarForEvent(dateStr) {
        const go = () => {
            if (window.QuantHub && typeof window.QuantHub.navigate === 'function') {
                // [v178 B-05] calDate already selects the date in QuantHub.navigate; only scroll into view (never toggle-click off)
                window.QuantHub.navigate('quant-calendar', { market: 'US', calCategory: 'economic', calDate: dateStr });
                if (dateStr) {
                    setTimeout(() => {
                        const cell = document.querySelector(`.qh-cal-cell[data-cal-date="${dateStr}"]`);
                        if (cell && typeof cell.scrollIntoView === 'function') {
                            try { cell.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
                        }
                    }, 420);
                }
            }
        };
        if (window.ensureQuantHubLoaded && typeof window.ensureQuantHubLoaded === 'function') {
            Promise.resolve(window.ensureQuantHubLoaded()).then(go).catch(() => {});
        } else {
            go();
        }
    }

    function mountMacroPillNextTo(anchorEl, pillId) {
        if (!anchorEl || !anchorEl.parentNode) return null;
        let pill = document.getElementById(pillId);
        if (!pill) {
            pill = document.createElement('button');
            pill.type = 'button';
            pill.id = pillId;
            pill.className = 'dj-macro-cd-pill';
            pill.addEventListener('click', () => {
                const ds = pill.getAttribute('data-cal-date') || '';
                openMacroCalendarForEvent(ds);
            });
            anchorEl.parentNode.insertBefore(pill, anchorEl.nextSibling);
        }
        return pill;
    }

    function updateMacroCountdownPills() {
        if (document.hidden) return;
        const nextEv = getNextMacroEvent();
        const homeAnchor = document.getElementById('mh-session-countdown-pill');
        const qhAnchor = document.querySelector('#quant-hub-container .qh-market-switch, #quant-hub-container .qh-controls-right');

        if (homeAnchor && !document.getElementById('dj-home-yc-pill') && !document.getElementById('dj-home-regime-pill')) {
            mountHomeCrossAssetChips();
        }

        if (!nextEv) {
            ['dj-macro-cd-home', 'dj-macro-cd-qh'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });
            return;
        }

        const rem = nextEv.ts - Date.now();
        const cdStr = formatCountdown(rem);
        const lblTxt = `🇺🇸 ${nextEv.koTitle}`;
        const tip = `다음 핵심 거시 일정: ${nextEv.rawTitle} (${nextEv.dateStr}) · 클릭하여 경제 캘린더 열기`;

        const syncPillDom = (p) => {
            if (!p) return;
            p.style.display = 'inline-flex';
            if (p.getAttribute('data-cal-date') !== nextEv.dateStr) {
                p.setAttribute('data-cal-date', nextEv.dateStr);
            }
            if (p.title !== tip) p.title = tip;
            let lblEl = p.querySelector('.dj-macro-cd-lbl');
            let timeEl = p.querySelector('.dj-macro-cd-time');
            if (!lblEl || !timeEl) {
                p.innerHTML = `<span class="dj-macro-cd-lbl"></span><span class="dj-macro-cd-time"></span>`;
                lblEl = p.querySelector('.dj-macro-cd-lbl');
                timeEl = p.querySelector('.dj-macro-cd-time');
            }
            if (lblEl && lblEl.textContent !== lblTxt) lblEl.textContent = lblTxt;
            if (timeEl && timeEl.textContent !== cdStr) timeEl.textContent = cdStr;
        };

        const isVisibleFast = (el) => {
            if (!el || !el.isConnected) return false;
            const host = el.closest('#default-view-container, #quant-hub-container');
            return !host || host.style.display !== 'none';
        };

        if (homeAnchor && isVisibleFast(homeAnchor)) {
            const p = mountMacroPillNextTo(homeAnchor, 'dj-macro-cd-home');
            syncPillDom(p);
        }
        if (qhAnchor && isVisibleFast(qhAnchor)) {
            const p = mountMacroPillNextTo(qhAnchor, 'dj-macro-cd-qh');
            syncPillDom(p);
        }
    }

    function startMacroCountdown() {
        fetchMacroCalendarOnce().then(() => {
            updateMacroCountdownPills();
            if (!_macroCountdownTimer) {
                _macroCountdownTimer = setInterval(() => {
                    if (document.hidden) return;
                    updateMacroCountdownPills();
                }, 1000);
            }
        });
        if (!window._djMainHomeRenderedChipBound) {
            window._djMainHomeRenderedChipBound = true;
            window.addEventListener('dajavata:main-home-rendered', () => {
                try {
                    mountHomeCrossAssetChips();
                    updateMacroCountdownPills();
                } catch (e) {}
            });
        }
    }

    // ---------- CS-06: Footer Workspace Prefs & Quick Bookmarks Popover ----------
    function renderUxPopover() {
        let pop = document.getElementById('dj-ux-prefs-pop');
        if (pop) {
            pop.remove();
            return;
        }
        const prefs = getPrefs();
        const isLight = document.body.classList.contains('light-theme');
        const bms = getBookmarks();

        pop = document.createElement('div');
        pop.id = 'dj-ux-prefs-pop';
        pop.className = 'dj-ux-pop';
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-label', '화면 설정 및 트레이더 바로가기');
        pop.innerHTML = `
            <div class="dj-ux-pop-head">
                <span class="dj-ux-pop-title">🎨 화면 커스텀 · 트레이더 바로가기</span>
                <button type="button" class="dj-ux-pop-close" id="dj-ux-pop-close" aria-label="닫기">✕</button>
            </div>
            <div class="dj-ux-sec">
                <span class="dj-ux-sec-lbl">화면 · 차트 색상</span>
                <div class="dj-ux-toggle-row">
                    <span>🌑 OLED 순수 블랙 배경</span>
                    <button type="button" class="dj-ux-switch-btn${prefs.oledBlack && !isLight ? ' active' : ''}" id="dj-ux-oled-btn">${prefs.oledBlack && !isLight ? 'ON' : 'OFF'}</button>
                </div>
                <div class="dj-ux-toggle-row">
                    <span>🌍 차트·시세 색상 (한국 빨강↑ ↔ 글로벌 초록↑)</span>
                    <button type="button" class="dj-ux-switch-btn${prefs.globalColors ? ' active' : ''}" id="dj-ux-color-btn">${prefs.globalColors ? '글로벌 초록↑' : '한국 빨강↑'}</button>
                </div>
            </div>
            <div class="dj-ux-sec" style="margin-bottom:0;">
                <span class="dj-ux-sec-lbl">🔗 트레이더 바로가기 (새 탭 열기 · 볼트 v3 백업 연동)</span>
                <div class="dj-ux-bm-list" id="dj-ux-bm-list"></div>
                <form class="dj-ux-bm-add" id="dj-ux-bm-form">
                    <input type="text" id="dj-ux-bm-name" placeholder="이름 (예: 인베스팅)" maxlength="20" aria-label="바로가기 이름">
                    <input type="text" id="dj-ux-bm-url" placeholder="https://..." aria-label="바로가기 주소">
                    <button type="submit">+ 추가</button>
                </form>
            </div>
        `;
        document.body.appendChild(pop);

        const renderBmChips = () => {
            const box = document.getElementById('dj-ux-bm-list');
            if (!box) return;
            const cur = getBookmarks();
            box.innerHTML = cur.length
                ? cur.map((b, idx) => `
                    <span class="dj-ux-bm-chip">
                        <a href="${escHtml(b.url)}" target="_blank" rel="noopener noreferrer" style="color:inherit; text-decoration:none;">${escHtml(b.name)} ↗</a>
                        <button type="button" class="dj-ux-bm-del" data-bm-del="${idx}" title="삭제" aria-label="${escHtml(b.name)} 삭제">×</button>
                    </span>
                `).join('')
                : `<span style="font-size:11.5px; color:#94a3b8;">바로가기가 비어 있습니다. <button type="button" id="dj-ux-bm-reset" style="background:none;border:none;color:#38bdf8;cursor:pointer;font-size:11.5px;text-decoration:underline;padding:0;">기본 6종 복원</button></span>`;
            const resetBm = document.getElementById('dj-ux-bm-reset');
            if (resetBm) {
                resetBm.addEventListener('click', () => {
                    setBookmarks(DEFAULT_BOOKMARKS.slice());
                    renderBmChips();
                });
            }
            box.querySelectorAll('[data-bm-del]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const i = Number(btn.getAttribute('data-bm-del'));
                    const next = getBookmarks().filter((_, idx) => idx !== i);
                    setBookmarks(next);
                    renderBmChips();
                });
            });
        };
        renderBmChips();

        const closeBtn = document.getElementById('dj-ux-pop-close');
        if (closeBtn) closeBtn.addEventListener('click', () => pop.remove());

        const oledBtn = document.getElementById('dj-ux-oled-btn');
        if (oledBtn) {
            oledBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const cur = getPrefs();
                const isLightNow = document.body.classList.contains('light-theme');
                const currentlyActive = cur.oledBlack && !isLightNow;
                const nextOled = !currentlyActive;
                if (nextOled && isLightNow) {
                    const themeBtn = document.getElementById('footer-theme-toggle');
                    if (themeBtn) {
                        window._djSuppressUxPopClose = true;
                        themeBtn.click();
                        setTimeout(() => { window._djSuppressUxPopClose = false; }, 0);
                    }
                }
                const updated = setPrefs({ oledBlack: nextOled });
                const activeNow = updated.oledBlack && !document.body.classList.contains('light-theme');
                oledBtn.classList.toggle('active', activeNow);
                oledBtn.textContent = activeNow ? 'ON' : 'OFF';
            });
        }

        const colorBtn = document.getElementById('dj-ux-color-btn');
        if (colorBtn) {
            colorBtn.addEventListener('click', () => {
                const cur = getPrefs();
                const updated = setPrefs({ globalColors: !cur.globalColors });
                colorBtn.classList.toggle('active', updated.globalColors);
                colorBtn.textContent = updated.globalColors ? '글로벌 초록↑' : '한국 빨강↑';
            });
        }

        const form = document.getElementById('dj-ux-bm-form');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const nameEl = document.getElementById('dj-ux-bm-name');
                const urlEl = document.getElementById('dj-ux-bm-url');
                const nm = String(nameEl && nameEl.value || '').trim();
                const url = sanitizeExternalUrl(urlEl && urlEl.value || '');
                if (!nm || !url) {
                    if (urlEl) { urlEl.placeholder = 'https:// 로 시작하는 유효한 주소를 입력'; urlEl.focus(); }
                    return;
                }
                const next = getBookmarks();
                if (next.length >= 16) {
                    if (nameEl) { nameEl.value = ''; nameEl.placeholder = '최대 16개까지 등록 가능'; }
                    return;
                }
                next.push({ name: nm, url });
                setBookmarks(next);
                if (nameEl) nameEl.value = '';
                if (urlEl) urlEl.value = '';
                renderBmChips();
            });
        }
    }

    function mountFooterUxButton() {
        const themeBtn = document.getElementById('footer-theme-toggle');
        if (!themeBtn || !themeBtn.parentNode) return;
        if (document.getElementById('footer-ux-prefs-btn')) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'footer-ux-prefs-btn';
        btn.className = 'footer-ux-btn';
        btn.title = 'OLED 순수 블랙 · 차트 색상 반전 · 트레이더 바로가기';
        btn.innerHTML = '<span>🎨 화면·바로가기</span>';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            renderUxPopover();
        });
        themeBtn.parentNode.insertBefore(btn, themeBtn);

        // Close popover on outside click / ESC
        document.addEventListener('click', (e) => {
            if (window._djSuppressUxPopClose) return;
            const pop = document.getElementById('dj-ux-prefs-pop');
            if (!pop) return;
            if (pop.contains(e.target) || btn.contains(e.target)) return;
            pop.remove();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const pop = document.getElementById('dj-ux-prefs-pop');
                if (pop) pop.remove();
            }
        });

        // Keep OLED class strictly off whenever light-theme is toggled ON
        themeBtn.addEventListener('click', () => {
            setTimeout(() => {
                if (document.body.classList.contains('light-theme')) {
                    document.body.classList.remove('oled-black-theme');
                } else if (getPrefs().oledBlack) {
                    document.body.classList.add('oled-black-theme');
                }
            }, 40);
        });
    }

    // [v175 U-07 / v176 D-30 / v179 U-05] Main Home 4-Asset Command Strip chips with per-source retry & live WS/5m refresh
    let _homeXAssetLoading = false;
    let _homeKimpOk = false;
    let _homeYcOk = false;
    let _homeXAssetRetryAfterTs = 0;
    let _homeXAssetCache = { btcKimp: null, spread10_2: null, vix: null, ts: 0 };
    function computeHomeCrossAssetRegime() {
        const sp = _homeXAssetCache.spread10_2;
        const vix = _homeXAssetCache.vix;
        const kp = _homeXAssetCache.btcKimp;
        if (sp == null && vix == null && kp == null) return null;
        if ((vix != null && vix >= 25) || (sp != null && sp < -0.15)) {
            return { label: '방어 · 변동성 주의', cls: 'text-down', tip: `VIX ${vix != null ? vix.toFixed(1) : '-'} · 10Y-2Y ${sp != null ? (sp >= 0 ? '+' : '') + sp.toFixed(2) + '%p' : '-'} · BTC김프 ${kp != null ? (kp >= 0 ? '+' : '') + kp.toFixed(2) + '%' : '-'}` };
        }
        if ((vix == null || vix < 18) && (sp == null || sp >= 0) && (kp == null || (kp >= -1 && kp <= 4.5))) {
            return { label: '리스크온 · 안정', cls: 'text-up', tip: `VIX ${vix != null ? vix.toFixed(1) : '-'} · 10Y-2Y ${sp != null ? (sp >= 0 ? '+' : '') + sp.toFixed(2) + '%p' : '-'} · BTC김프 ${kp != null ? (kp >= 0 ? '+' : '') + kp.toFixed(2) + '%' : '-'}` };
        }
        if (kp != null && kp > 4.5) {
            return { label: '과열 주의 (고김프)', cls: 'text-down', tip: `BTC김프 +${kp.toFixed(2)}% 과열 구간 · VIX ${vix != null ? vix.toFixed(1) : '-'}` };
        }
        return { label: '중립 · 혼조', cls: '', tip: `VIX ${vix != null ? vix.toFixed(1) : '-'} · 10Y-2Y ${sp != null ? (sp >= 0 ? '+' : '') + sp.toFixed(2) + '%p' : '-'} · BTC김프 ${kp != null ? (kp >= 0 ? '+' : '') + kp.toFixed(2) + '%' : '-'}` };
    }
    function updateHomeKimpPillDom(kpVal) {
        if (!Number.isFinite(kpVal)) return;
        _homeXAssetCache.btcKimp = kpVal;
        _homeXAssetCache.ts = Date.now();
        _homeKimpOk = true;
        const existing = document.getElementById('dj-home-kimp-pill');
        if (existing) {
            existing.innerHTML = `<span>🪙 BTC 김프</span><strong class="${kpVal >= 0 ? 'text-up' : 'text-down'}">${kpVal >= 0 ? '+' : ''}${kpVal.toFixed(2)}%</strong>`;
        } else {
            mountHomeCrossAssetChips(false);
        }
    }
    function mountHomeCrossAssetChips(forceRefresh) {
        const renderChips = () => {
            const curAnchor = document.getElementById('dj-macro-cd-home') || document.getElementById('mh-session-countdown-pill');
            if (!curAnchor || !curAnchor.parentNode) return;
            const parent = curAnchor.parentNode;
            if (_homeXAssetCache.btcKimp != null) {
                const kp = Number(_homeXAssetCache.btcKimp);
                let btn = document.getElementById('dj-home-kimp-pill');
                if (!btn) {
                    btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'dj-home-kimp-pill';
                    btn.className = 'dj-home-xasset-pill';
                    btn.title = '업비트 USDT 기준 비트코인 실질 김치 프리미엄 · 클릭 시 크립토 차익 데스크 이동';
                    btn.addEventListener('click', () => {
                        const go = () => { if (window.QuantHub && typeof window.QuantHub.navigate === 'function') window.QuantHub.navigate('quant-crypto-desk'); };
                        if (typeof window.ensureQuantHubLoaded === 'function') Promise.resolve(window.ensureQuantHubLoaded()).then(go);
                        else go();
                    });
                    parent.appendChild(btn);
                }
                btn.innerHTML = `<span>🪙 BTC 김프</span><strong class="${kp >= 0 ? 'text-up' : 'text-down'}">${kp >= 0 ? '+' : ''}${kp.toFixed(2)}%</strong>`;
            }
            if (_homeXAssetCache.spread10_2 != null) {
                const sp = Number(_homeXAssetCache.spread10_2);
                let btn = document.getElementById('dj-home-yc-pill');
                if (!btn) {
                    btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'dj-home-yc-pill';
                    btn.className = 'dj-home-xasset-pill';
                    btn.title = '미국 국채 10년-2년 장단기 금리 스프레드 · 클릭 시 1M~30Y 수익률 곡선 열기';
                    btn.addEventListener('click', () => {
                        const go = () => { if (window.QuantHub && typeof window.QuantHub.navigate === 'function') window.QuantHub.navigate('quant-money-flow'); };
                        if (typeof window.ensureQuantHubLoaded === 'function') Promise.resolve(window.ensureQuantHubLoaded()).then(go);
                        else go();
                    });
                    parent.appendChild(btn);
                }
                btn.innerHTML = `<span>🏛️ 美 10Y-2Y</span><strong class="${sp < 0 ? 'text-down' : 'text-up'}">${sp >= 0 ? '+' : ''}${sp.toFixed(2)}%p</strong>`;
            }
            // [v181 U-09] 0-LLM Cross-Asset Regime summary pill from existing cached VIX + 10Y-2Y + BTC Kimchi
            const regime = computeHomeCrossAssetRegime();
            if (regime) {
                let rBtn = document.getElementById('dj-home-regime-pill');
                if (!rBtn) {
                    rBtn = document.createElement('button');
                    rBtn.type = 'button';
                    rBtn.id = 'dj-home-regime-pill';
                    rBtn.className = 'dj-home-xasset-pill';
                    rBtn.addEventListener('click', () => {
                        // [v203 P1-12] Call canonical MarketNote.open('pulse', true)
                        const go = () => {
                            if (window.MarketNote && typeof window.MarketNote.open === 'function') window.MarketNote.open('pulse', true);
                            else {
                                const li = document.querySelector('#sidebar li[data-action="market-note"]');
                                if (li) li.click();
                            }
                        };
                        if (typeof window.ensureMarketNoteLoaded === 'function') Promise.resolve(window.ensureMarketNoteLoaded()).then(go);
                        else go();
                    });
                    parent.appendChild(rBtn);
                }
                rBtn.title = `크로스자산 매크로 레짐 요약 (${regime.tip}) · 클릭 시 마켓 인텔 이동`;
                rBtn.innerHTML = `<span>🧭 레짐</span><strong class="${regime.cls}">${regime.label}</strong>`;
            }
            // [v205 Track C-3] Conditional Zero-PII "My Portfolio Pulse" pill (hidden for new visitors; shown when watchlist/plans exist)
            try {
                const wlArr = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                const alArr = JSON.parse(localStorage.getItem('dajavata_price_alerts_v1') || '[]');
                const wlCnt = Array.isArray(wlArr) ? wlArr.length : 0;
                const hitAlCnt = Array.isArray(alArr) ? alArr.filter(a => a && a.triggered).length : 0;
                const actAlCnt = Array.isArray(alArr) ? alArr.filter(a => a && !a.triggered).length : 0;
                let pBtn = document.getElementById('dj-home-portfolio-pill');
                if (wlCnt > 0 || actAlCnt > 0 || hitAlCnt > 0) {
                    if (!pBtn) {
                        pBtn = document.createElement('button');
                        pBtn.type = 'button';
                        pBtn.id = 'dj-home-portfolio-pill';
                        pBtn.className = 'dj-home-xasset-pill';
                        pBtn.addEventListener('click', () => {
                            const li = document.querySelector('#sidebar li[data-action="pro-watchlist"]');
                            if (li) li.click();
                        });
                        parent.appendChild(pBtn);
                    }
                    pBtn.title = `내 로컬 워치리스트 ${wlCnt}종목 · 활성 알림 ${actAlCnt}건 (클릭 시 워치리스트 이동)`;
                    pBtn.innerHTML = `<span>🛡️ 내 관심</span><strong class="${hitAlCnt > 0 ? 'text-up' : ''}">${wlCnt}종${hitAlCnt > 0 ? ` · 🔔${hitAlCnt}` : (actAlCnt > 0 ? ` · 알림 ${actAlCnt}` : '')}</strong>`;
                } else if (pBtn) {
                    pBtn.remove();
                }
            } catch (e) {}
        };

        renderChips();
        if (!forceRefresh && _homeKimpOk && _homeYcOk) return;
        if (_homeXAssetLoading) return;
        if (!forceRefresh && _homeXAssetRetryAfterTs && Date.now() < _homeXAssetRetryAfterTs) return;
        // [v221 Lossless Speed] Skip home-only cross-asset strip fetches while Main Home is hidden (e.g. ?view=scanner deep link)
        const _defWrap = document.getElementById('default-view-container');
        const _mhWrap = document.getElementById('main-home-dashboard');
        if (!forceRefresh && ((_defWrap && _defWrap.style.display === 'none') || (_mhWrap && _mhWrap.style.display === 'none'))) return;
        _homeXAssetLoading = true;
        const pKimp = (!forceRefresh && _homeKimpOk)
            ? Promise.resolve(null)
            : fetch('data/crypto_desk_cache.json', { cache: forceRefresh ? 'no-cache' : 'default' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
        // [v221 Lossless Speed] Read spread_10y_2y & vix from already-loaded market_indices_cache.json macro_snapshot (0KB extra vs 1.17MB quant_hub_kr.json); fallback to quant_hub_kr.json if absent
        const pYc = (!forceRefresh && _homeYcOk)
            ? Promise.resolve(null)
            : getSharedMarketIndicesCache(forceRefresh).then(mi => {
                const ms = mi && mi.macro_snapshot;
                if (ms && ms.spread_10y_2y != null && Number.isFinite(Number(ms.spread_10y_2y))) {
                    return { __macroSnapshot: ms };
                }
                return fetch('data/quant_hub_kr.json', { cache: forceRefresh ? 'no-cache' : 'default' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
            });
        Promise.all([pKimp, pYc]).then(([cd, qh]) => {
            _homeXAssetLoading = false;
            if (cd && cd.btc_kimp != null && Number.isFinite(Number(cd.btc_kimp))) {
                _homeXAssetCache.btcKimp = Number(cd.btc_kimp);
                _homeKimpOk = true;
            }
            if (qh && qh.__macroSnapshot) {
                const ms = qh.__macroSnapshot;
                if (ms.spread_10y_2y != null && Number.isFinite(Number(ms.spread_10y_2y))) {
                    _homeXAssetCache.spread10_2 = Number(ms.spread_10y_2y);
                    _homeYcOk = true;
                }
                if (ms.vix != null && Number.isFinite(Number(ms.vix)) && Number(ms.vix) > 0) {
                    _homeXAssetCache.vix = Number(ms.vix);
                }
            } else {
                const yc = qh && qh.money_flow && qh.money_flow.treasuryYieldCurve;
                if (yc && yc.spread_10y_2y != null && Number.isFinite(Number(yc.spread_10y_2y))) {
                    _homeXAssetCache.spread10_2 = Number(yc.spread_10y_2y);
                    _homeYcOk = true;
                }
                const vixArr = qh && qh.money_flow && Array.isArray(qh.money_flow.vixSeries) ? qh.money_flow.vixSeries : null;
                if (vixArr && vixArr.length) {
                    const lastVix = vixArr[vixArr.length - 1];
                    const rawV = Array.isArray(lastVix) ? lastVix[1] : (lastVix && (lastVix.value ?? lastVix.close ?? lastVix.vix));
                    const vVal = Number(rawV);
                    if (Number.isFinite(vVal) && vVal > 0) _homeXAssetCache.vix = vVal;
                }
            }
            if (_homeKimpOk && _homeYcOk) {
                _homeXAssetCache.ts = Date.now();
            } else {
                _homeXAssetRetryAfterTs = Date.now() + 15000;
            }
            renderChips();
        }).catch(() => {
            _homeXAssetLoading = false;
            _homeXAssetRetryAfterTs = Date.now() + 15000;
        });
    }

    function boot() {
        applyThemeAndColorPrefs(getPrefs());
        mountFooterUxButton();
        startMacroCountdown();
        if (document.getElementById('mh-session-countdown-pill')) {
            mountHomeCrossAssetChips(false);
        } else {
            setTimeout(() => mountHomeCrossAssetChips(false), 700);
        }
        // Event-driven mounting & theme/vault sync (replaces heavy document.body subtree MutationObserver)
        window.addEventListener('dajavata:quant-rendered', () => updateMacroCountdownPills());
        // [v179 U-05] Live BTC Kimchi sync from Crypto Desk WS & 5-minute visibility refresh
        window.addEventListener('dajavata:crypto-kimp-updated', (ev) => {
            const kp = ev && ev.detail && Number(ev.detail.btcKimp);
            if (Number.isFinite(kp)) updateHomeKimpPillDom(kp);
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && _homeXAssetCache.ts > 0 && (Date.now() - _homeXAssetCache.ts > 300000)) {
                const defWrap = document.getElementById('default-view-container');
                const mhWrap = document.getElementById('main-home-dashboard');
                if ((!defWrap || defWrap.style.display !== 'none') && mhWrap && mhWrap.style.display !== 'none') {
                    mountHomeCrossAssetChips(true);
                }
            }
        });
        // [v179 U-10 / v180 D-29 / v207 P2-7 / v209 Track C-1] Cross-tab storage sync bus + live Home Portfolio Pulse refresh
        const refreshHomePortfolioPill = () => { try { mountHomeCrossAssetChips(false); } catch (e) {} };
        window.addEventListener('dajavata:watchlist-updated', refreshHomePortfolioPill);
        window.addEventListener('dajavata:watchlist-changed', refreshHomePortfolioPill);
        window.addEventListener('dajavata:alerts-changed', refreshHomePortfolioPill);
        window.addEventListener('dajavata:theme-changed', () => applyThemeAndColorPrefs(getPrefs()));
        window.addEventListener('dajavata:vault-restored', () => { applyThemeAndColorPrefs(getPrefs()); refreshHomePortfolioPill(); });
        window.addEventListener('storage', (ev) => {
            const k = ev && ev.key;
            if (!k) return;
            try {
                if (k === 'dajavata_watchlist_v1' || k === 'dajavata_wl_sections_v1') {
                    window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { source: 'cross-tab' } }));
                } else if (k === 'dajavata_price_alerts_v1' || k === 'dajavata_kimp_alerts_v1') {
                    window.dispatchEvent(new CustomEvent('dajavata:alerts-changed', { detail: { source: 'cross-tab' } }));
                } else if (k === 'dajavata_stock_notes_v1') {
                    window.dispatchEvent(new CustomEvent('dajavata:stock-notes-updated', { detail: { source: 'cross-tab' } }));
                } else if (k === 'dajavata_trader_db_v1') {
                    window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated', { detail: { source: 'cross-tab' } }));
                } else if (k === 'dajavata_theme') {
                    const isLight = ev.newValue === 'light';
                    document.body.classList.toggle('light-theme', isLight);
                    if (isLight) document.documentElement.setAttribute('data-theme', 'light');
                    else document.documentElement.removeAttribute('data-theme');
                    const lbl = document.getElementById('footer-theme-label');
                    if (lbl) lbl.textContent = isLight ? '다크 테마로' : '라이트 테마로';
                    const metaTc = document.querySelector('meta[name="theme-color"]');
                    if (metaTc) metaTc.setAttribute('content', isLight ? '#ffffff' : '#0a0b10');
                    applyThemeAndColorPrefs(getPrefs());
                    window.dispatchEvent(new CustomEvent('dajavata:theme-changed', { detail: { isLight, source: 'cross-tab' } }));
                } else if (k === 'dajavata_workspace_prefs_v1') {
                    applyThemeAndColorPrefs(getPrefs());
                }
            } catch (e) {}
        });
    }

    // [v181 U-02] Singleton Upbit WebSocket Multiplexer Hub (1 socket across Scanner/MultiChart/Watchlist/CryptoDesk -> 0 HTTP 429)
    const UpbitWsHub = (() => {
        const consumers = new Map(); // id -> { codes: Set<string>, onTick: fn, onStatus?: fn }
        let sock = null;
        let sentCodesKey = '';
        let pendingCodes = [];
        let retryTimer = null;
        let closeGraceTimer = null;
        let backoffMs = 0;
        let connected = false;

        let _lqPendingBatch = null;
        let _lqFlushTimer = null;

        function flushLiveQuotesBatch() {
            if (_lqFlushTimer) { clearTimeout(_lqFlushTimer); _lqFlushTimer = null; }
            const batch = _lqPendingBatch;
            _lqPendingBatch = null;
            if (batch && window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                // [v242 S04] Tag Upbit WS source so Watchlist REST poll never overwrites fresher sub-second ticks
                window.DajavataLiveQuotes.upsertQuotes(batch, { source: 'upbit-ws', market: 'CRYPTO' });
            }
        }

        function queueLiveQuoteUpsert(code, price, chgPct) {
            if (!_lqPendingBatch) _lqPendingBatch = {};
            _lqPendingBatch[code] = { price, chg: chgPct, source: 'upbit-ws' };
            if (!_lqFlushTimer) {
                _lqFlushTimer = setTimeout(flushLiveQuotesBatch, 400);
            }
        }

        function consumerPriority(id) {
            const k = String(id || '').toLowerCase();
            if (k.includes('scanner_candle') || k.includes('candle')) return 1;
            if (k.includes('multichart') || k.includes('mc')) return 2;
            if (k.includes('scanner')) return 3;
            if (k.includes('crypto')) return 4;
            if (k.includes('watchlist') || k.includes('wl')) return 5;
            return 6;
        }

        function computeUnionCodes() {
            // [v216 CH2] Priority-tiered 60-code cap so active scanner/multichart coins (KRW-SOL/USDT/XRP) are never dropped alphabetically
            const ordered = [];
            const seen = new Set();
            const entries = Array.from(consumers.entries()).sort((a, b) => consumerPriority(a[0]) - consumerPriority(b[0]));
            for (let i = 0; i < entries.length && ordered.length < 60; i++) {
                const c = entries[i][1];
                for (const cd of c.codes) {
                    if (!seen.has(cd)) {
                        seen.add(cd);
                        ordered.push(cd);
                        if (ordered.length >= 60) break;
                    }
                }
            }
            return ordered.sort();
        }

        function notifyStatus(isConn) {
            connected = !!isConn;
            consumers.forEach((c) => {
                if (typeof c.onStatus === 'function') {
                    try { c.onStatus(connected); } catch (e) {}
                }
            });
        }

        function hardClose() {
            if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
            if (closeGraceTimer) { clearTimeout(closeGraceTimer); closeGraceTimer = null; }
            sentCodesKey = '';
            pendingCodes = [];
            if (sock) {
                try { sock.onopen = null; sock.onmessage = null; sock.onclose = null; sock.onerror = null; sock.close(); } catch (e) {}
                sock = null;
            }
            if (connected) notifyStatus(false);
        }

        function scheduleReconnect() {
            if (document.hidden || consumers.size === 0 || retryTimer) return;
            // [v212 P2-5] Stronger backoff (min 3.5s) prevents Upbit WS 429 burst during rapid view switches
            backoffMs = backoffMs ? Math.min(30000, Math.round(backoffMs * 1.85)) : 3500;
            retryTimer = setTimeout(() => {
                retryTimer = null;
                syncSocket();
            }, backoffMs);
        }

        function syncSocket() {
            if (typeof WebSocket === 'undefined') return;
            if (document.hidden || consumers.size === 0) {
                if (consumers.size === 0 && sock && !closeGraceTimer && !document.hidden) {
                    // 450ms grace window keeps the single socket alive across rapid SPA view switches (0 extra handshakes!)
                    closeGraceTimer = setTimeout(() => {
                        closeGraceTimer = null;
                        if (consumers.size === 0) hardClose();
                    }, 450);
                    return;
                }
                if (document.hidden) hardClose();
                return;
            }
            if (closeGraceTimer) { clearTimeout(closeGraceTimer); closeGraceTimer = null; }
            const unionCodes = computeUnionCodes();
            if (!unionCodes.length) { hardClose(); return; }
            const unionKey = unionCodes.join(',');

            if (sock && sock.readyState === WebSocket.OPEN) {
                if (sentCodesKey !== unionKey) {
                    sentCodesKey = unionKey;
                    try {
                        sock.send(JSON.stringify([
                            { ticket: 'dajavata-upbit-hub' },
                            { type: 'ticker', codes: unionCodes, isOnlyRealtime: false }
                        ]));
                    } catch (e) {}
                }
                return;
            }
            if (sock && sock.readyState === WebSocket.CONNECTING) {
                pendingCodes = unionCodes;
                return;
            }
            if (retryTimer) return;

            // [v234 B16] 페이지 이동/새로고침 간에도 Upbit WS 쿨다운을 sessionStorage로 공유해 429 차단 예방
            const WS_CD_STORAGE = 'dj_upbit_ws_cd_ts';
            let storedTs = 0;
            try { storedTs = Number(sessionStorage.getItem(WS_CD_STORAGE) || 0); } catch (e) {}
            const lastTs = Math.max(Number(window._dajavataUpbitWsLastConnectTs || 0), storedTs);
            const minGapMs = backoffMs > 0 ? Math.min(8000, Math.max(3000, backoffMs)) : 2500;
            const waitMs = minGapMs - (Date.now() - lastTs);
            if (waitMs > 0) {
                retryTimer = setTimeout(() => {
                    retryTimer = null;
                    syncSocket();
                }, waitMs);
                return;
            }

            const nowWsTs = Date.now();
            window._dajavataUpbitWsLastConnectTs = nowWsTs;
            try { sessionStorage.setItem(WS_CD_STORAGE, String(nowWsTs)); } catch (e) {}
            pendingCodes = unionCodes;
            try {
                const ws = new WebSocket('wss://api.upbit.com/websocket/v1');
                ws.binaryType = 'arraybuffer';
                sock = ws;
                ws.onopen = () => {
                    if (sock !== ws) { try { ws.close(); } catch (e) {} return; }
                    backoffMs = 0;
                    const sendCodes = computeUnionCodes();
                    if (!sendCodes.length || document.hidden) { hardClose(); return; }
                    sentCodesKey = sendCodes.join(',');
                    try {
                        ws.send(JSON.stringify([
                            { ticket: 'dajavata-upbit-hub' },
                            { type: 'ticker', codes: sendCodes, isOnlyRealtime: false }
                        ]));
                    } catch (e) {}
                    notifyStatus(true);
                };
                ws.onmessage = (ev) => {
                    if (sock !== ws || document.hidden) return;
                    try {
                        const txt = ev.data instanceof ArrayBuffer ? new TextDecoder('utf-8').decode(ev.data) : String(ev.data || '');
                        if (!txt) return;
                        const msg = JSON.parse(txt);
                        const code = String(msg.code || '').trim().toUpperCase();
                        const price = Number(msg.trade_price);
                        if (!code.startsWith('KRW-') || !Number.isFinite(price) || price <= 0) return;
                        const rawChg = Number(msg.signed_change_rate);
                        const chgPct = Number.isFinite(rawChg) ? rawChg * 100 : undefined;
                        const tsMs = Number(msg.trade_timestamp || msg.timestamp) > 0
                            ? Number(msg.trade_timestamp || msg.timestamp)
                            : Date.now();
                        const isSnapshot = String(msg.stream_type || '').toUpperCase() === 'SNAPSHOT';
                        const tradeVol = isSnapshot ? 0 : (Number(msg.trade_volume) || 0);
                        const seqId = msg.sequential_id != null ? String(msg.sequential_id) : '';
                        // [v216 C1] 400ms batched LiveQuotes upsert eliminates 10-40Hz main-thread scans while keeping 0ms direct onTick
                        queueLiveQuoteUpsert(code, price, chgPct);
                        const tick = { code, price, chgPct, tsMs, tradeVol, isSnapshot, seqId, raw: msg };
                        consumers.forEach((c) => {
                            if (c.codes.has(code)) {
                                try { c.onTick(tick); } catch (e) {}
                            }
                        });
                    } catch (e) {}
                };
                ws.onerror = () => {
                    if (sock === ws) {
                        try { sessionStorage.setItem('dj_upbit_ws_cd_ts', String(Date.now() + 3500)); } catch (e) {}
                        notifyStatus(false);
                    }
                };
                ws.onclose = (ev) => {
                    if (sock === ws) {
                        if (ev && ev.code && ev.code !== 1000) {
                            try { sessionStorage.setItem('dj_upbit_ws_cd_ts', String(Date.now() + 3500)); } catch (e) {}
                        }
                        sock = null;
                        sentCodesKey = '';
                        notifyStatus(false);
                        scheduleReconnect();
                    }
                };
            } catch (e) {
                sock = null;
                notifyStatus(false);
                scheduleReconnect();
            }
        }

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) hardClose();
            else if (consumers.size > 0) syncSocket();
        });
        window.addEventListener('beforeunload', hardClose);

        return {
            subscribe(consumerId, codes, onTick, opts = {}) {
                const id = String(consumerId || '').trim();
                if (!id || typeof onTick !== 'function') return false;
                const clean = Array.from(new Set(
                    (Array.isArray(codes) ? codes : []).map(c => String(c || '').trim().toUpperCase()).filter(c => c.startsWith('KRW-'))
                ));
                if (!clean.length) {
                    this.unsubscribe(id);
                    return false;
                }
                consumers.set(id, { codes: new Set(clean), onTick, onStatus: opts && opts.onStatus });
                if (typeof (opts && opts.onStatus) === 'function') {
                    try { opts.onStatus(connected); } catch (e) {}
                }
                syncSocket();
                return true;
            },
            unsubscribe(consumerId) {
                const id = String(consumerId || '').trim();
                if (!id) return;
                consumers.delete(id);
                syncSocket();
            },
            getStatus() {
                return {
                    connected,
                    consumerCount: consumers.size,
                    consumers: Array.from(consumers.keys()),
                    codeCount: computeUnionCodes().length,
                    socketState: sock ? sock.readyState : -1
                };
            }
        };
    })();
    window.DajavataUpbitWsHub = UpbitWsHub;

    // [v219 Track C-3] Unified Cross-Desk User Stock Universe Helper (Watchlist + Active Plans + X-Ray + News Watch)
    const UserUniverse = (() => {
        let _cache = null;
        let _cacheTs = 0;
        const invalidate = () => { _cache = null; _cacheTs = 0; };
        ['dajavata:watchlist-updated', 'dajavata:watchlist-changed', 'dajavata:vault-restored', 'storage'].forEach(ev => {
            window.addEventListener(ev, invalidate);
        });
        function build() {
            const now = Date.now();
            if (_cache && now - _cacheTs < 2000) return _cache;
            const codes = new Set();
            const names = new Set();
            const items = [];
            const seen = new Set();
            const add = (c, n, src) => {
                const cu = String(c || '').trim().toUpperCase();
                const nu = String(n || '').trim().toUpperCase();
                if (cu) codes.add(cu);
                if (nu && nu.length >= 2) names.add(nu);
                const k = cu || nu;
                if (k && !seen.has(k)) {
                    seen.add(k);
                    items.push({ code: cu, name: String(n || c || '').trim(), source: src });
                }
            };
            try {
                const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                if (Array.isArray(wl)) wl.forEach(w => w && add(w.code, w.name, 'watchlist'));
            } catch (e) {}
            try {
                const db = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                if (db && Array.isArray(db.plans)) {
                    db.plans.forEach(p => {
                        if (!p || p.isSample === true || p.id === 'plan-sample-1') return;
                        if (p.status && p.status !== '진행중' && p.status !== '초안') return;
                        add(p.stockCode || p.code, p.stockName || p.name, 'plan');
                    });
                }
            } catch (e) {}
            try {
                const xr = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
                if (xr && Array.isArray(xr.holdings)) xr.holdings.forEach(h => h && add(h.code, h.name, 'xray'));
            } catch (e) {}
            try {
                const nw = JSON.parse(localStorage.getItem('dajavata_news_watch_v1') || '[]');
                if (Array.isArray(nw)) nw.forEach(t => add(t, t, 'news'));
            } catch (e) {}
            _cache = { codes, names, items };
            _cacheTs = now;
            return _cache;
        }
        return {
            getUniverse: build,
            has(code, name) {
                const u = build();
                const cu = String(code || '').trim().toUpperCase();
                const nu = String(name || '').trim().toUpperCase();
                return (!!cu && u.codes.has(cu)) || (nu.length >= 2 && u.names.has(nu));
            },
            invalidate
        };
    })();
    window.DajavataUserUniverse = UserUniverse;

    // [v219 Track D-2] Global Offline / Reconnect Status Pill (zero footprint while online)
    (function initNetworkStatusPill() {
        let hideTimer = null;
        const showNetBanner = (offline) => {
            try {
                let pill = document.getElementById('dj-net-status-pill');
                if (!pill) {
                    pill = document.createElement('div');
                    pill.id = 'dj-net-status-pill';
                    pill.className = 'dj-net-status-pill';
                    pill.setAttribute('role', 'status');
                    document.body.appendChild(pill);
                }
                clearTimeout(hideTimer);
                if (offline) {
                    pill.classList.remove('is-online');
                    pill.classList.add('is-offline');
                    pill.textContent = '📡 오프라인 상태 — 로컬 캐시로 열람 중입니다';
                    pill.style.display = 'inline-flex';
                } else {
                    pill.classList.remove('is-offline');
                    pill.classList.add('is-online');
                    pill.textContent = '🟢 온라인 재연결됨 — 실시간 시세를 재동기화합니다';
                    pill.style.display = 'inline-flex';
                    if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function') {
                        window.DajavataLiveQuotes.fetchOrReuse(true).catch(() => {});
                    }
                    hideTimer = setTimeout(() => { if (pill) pill.style.display = 'none'; }, 3600);
                }
            } catch (e) {}
        };
        window.addEventListener('offline', () => showNetBanner(true));
        window.addEventListener('online', () => showNetBanner(false));
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            if (document.readyState !== 'loading') showNetBanner(true);
            else document.addEventListener('DOMContentLoaded', () => showNetBanner(true));
        }
    })();

    // [v206 P1-4] Canonical toggle helpers for Ctrl+K /oled and /flip commands
    function toggleOled() {
        const cur = getPrefs();
        const isLight = document.body.classList.contains('light-theme');
        const nextOled = isLight ? true : !cur.oledBlack;
        if (nextOled && isLight) {
            const themeBtn = document.getElementById('footer-theme-toggle');
            if (themeBtn) themeBtn.click();
            else {
                document.body.classList.remove('light-theme');
                document.documentElement.removeAttribute('data-theme');
                try { localStorage.setItem('dajavata_theme', 'dark'); } catch (e) {}
            }
        }
        const updated = setPrefs({ oledBlack: nextOled });
        const activeNow = !!(updated.oledBlack && !document.body.classList.contains('light-theme'));
        const oledBtn = document.getElementById('dj-ux-oled-btn');
        if (oledBtn) {
            oledBtn.classList.toggle('active', activeNow);
            oledBtn.textContent = activeNow ? 'ON' : 'OFF';
        }
        return activeNow;
    }

    function toggleGlobalColors() {
        const cur = getPrefs();
        const updated = setPrefs({ globalColors: !cur.globalColors });
        const colorBtn = document.getElementById('dj-ux-color-btn');
        if (colorBtn) {
            colorBtn.classList.toggle('active', !!updated.globalColors);
            colorBtn.textContent = updated.globalColors ? '글로벌 초록↑' : '한국 빨강↑';
        }
        return !!updated.globalColors;
    }

    // [v233 U03] Lightweight Context-Preserving Cross-View Handoff (sessionStorage only, 0 extra GETs, Zero-PII)
    const HANDOFF_STORAGE_ID = 'dj_handoff_ctx_v1';
    function saveHandoffContext(ctx) {
        if (!ctx || typeof ctx !== 'object') return null;
        try {
            const prev = getHandoffContext() || {};
            const merged = {
                code: String(ctx.code || prev.code || '').trim().toUpperCase(),
                name: String(ctx.name || prev.name || '').trim(),
                tf: String(ctx.tf || prev.tf || '').trim(),
                compareSym: ctx.compareSym !== undefined ? String(ctx.compareSym || '').trim() : (prev.compareSym || ''),
                compareLabel: ctx.compareLabel !== undefined ? String(ctx.compareLabel || '').trim() : (prev.compareLabel || ''),
                fromView: ctx.fromView !== undefined ? String(ctx.fromView || '').trim() : (prev.fromView || ''),
                fromLabel: ctx.fromLabel !== undefined ? String(ctx.fromLabel || '').trim() : (prev.fromLabel || ''),
                fromAction: ctx.fromAction !== undefined ? String(ctx.fromAction || '').trim() : (prev.fromAction || ''),
                scrollY: (ctx.scrollY !== undefined && ctx.scrollY !== null && ctx.scrollY !== '' && Number.isFinite(Number(ctx.scrollY)))
                    ? Math.max(0, Math.round(Number(ctx.scrollY)))
                    : (prev.scrollY || 0),
                ts: Date.now()
            };
            sessionStorage.setItem(HANDOFF_STORAGE_ID, JSON.stringify(merged));
            try { window.dispatchEvent(new CustomEvent('dajavata:handoff-updated', { detail: merged })); } catch (e) {}
            return merged;
        } catch (e) {
            return null;
        }
    }
    function getHandoffContext() {
        try {
            const raw = sessionStorage.getItem(HANDOFF_STORAGE_ID);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;
            if (Date.now() - Number(parsed.ts || 0) > 30 * 60 * 1000) return null;
            return parsed;
        } catch (e) {
            return null;
        }
    }
    function clearHandoffContext() {
        try { sessionStorage.removeItem(HANDOFF_STORAGE_ID); } catch (e) {}
    }
    function restoreReturnScroll() {
        const ctx = getHandoffContext();
        const sy = ctx && Number.isFinite(Number(ctx.scrollY)) ? Number(ctx.scrollY) : 0;
        if (sy > 0) {
            setTimeout(() => {
                try {
                    const mh = document.getElementById('main-home-dashboard');
                    if (mh && getComputedStyle(mh).display !== 'none' && mh.scrollHeight > mh.clientHeight + 20) {
                        mh.scrollTop = sy;
                    } else {
                        window.scrollTo({ top: sy, behavior: 'auto' });
                    }
                } catch (e) {}
            }, 80);
            return true;
        }
        return false;
    }

    window.DajavataWorkspaceUX = {
        getPrefs,
        setPrefs,
        toggleOled,
        toggleOledBlack: toggleOled,
        toggleGlobalColors,
        getCandleColors,
        getBookmarks,
        setBookmarks,
        getFlags,
        setFlag,
        getTabs,
        setTabs,
        saveHandoffContext,
        getHandoffContext,
        clearHandoffContext,
        restoreReturnScroll,
        captureCurrentViewForHandoff: function () {
            const isVis = (id) => {
                const el = document.getElementById(id);
                return !!(el && getComputedStyle(el).display !== 'none');
            };
            let fromView = 'home';
            let fromLabel = '메인 홈';
            let scrollY = Math.round(window.scrollY || document.documentElement.scrollTop || 0);
            if (isVis('quant-hub-container')) {
                fromView = 'quant-hub';
                fromLabel = '퀀트 허브';
            } else if (isVis('pro-workspace-container')) {
                fromView = 'pro-workspace';
                fromLabel = '워치리스트·스크리너';
            } else if (isVis('trader-workspace-container')) {
                fromView = 'trader-workspace';
                fromLabel = '트레이더 룸';
            } else if (isVis('market-note-container')) {
                fromView = 'market-note';
                fromLabel = '마켓 노트';
            } else if (isVis('news-wire-container')) {
                fromView = 'news-wire';
                fromLabel = '뉴스 와이어';
            } else if (isVis('community-hub-container')) {
                fromView = 'community-hub';
                fromLabel = '알파 라운지';
            } else {
                const mh = document.getElementById('main-home-dashboard');
                if (mh && mh.scrollTop > 0) scrollY = Math.round(mh.scrollTop);
            }
            const activeLi = document.querySelector('#sidebar li.active[data-action]');
            const fromAction = activeLi ? String(activeLi.getAttribute('data-action') || '').trim() : '';
            if (fromAction === 'custom-screener') fromLabel = '조건검색식';
            else if (fromAction === 'pro-watchlist') fromLabel = '워치리스트';
            else if (fromAction === 'quant-crypto-desk') fromLabel = '크립토 데스크';
            else if (fromAction === 'quant-calendar') fromLabel = '증시 캘린더';
            else if (fromAction === 'trader-journal') fromLabel = '매매일지';
            return { fromView, fromLabel, fromAction, scrollY };
        },
        updateMacroCountdownPills,
        openPrefsPopover: renderUxPopover
    };

    if (document.readyState !== 'loading') {
        boot();
    } else {
        document.addEventListener('DOMContentLoaded', boot);
    }
})();
