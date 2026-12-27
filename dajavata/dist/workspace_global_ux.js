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

    function fetchMacroCalendarOnce() {
        if (_macroEventsCache && _macroEventsCache.length) return Promise.resolve(_macroEventsCache);
        if (_macroFetchPromise) return _macroFetchPromise;
        _macroFetchPromise = fetch('data/quant_hub_calendar.json', { cache: 'default' })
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
                const seen = new Set();
                _macroEventsCache = rawList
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
                if (!_macroEventsCache.length) _macroFetchPromise = null;
                return _macroEventsCache;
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

        if (homeAnchor && (!document.getElementById('dj-home-kimp-pill') || !document.getElementById('dj-home-yc-pill'))) {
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
        const labelHtml = `<span>🇺🇸 ${escHtml(nextEv.koTitle)}</span><span class="dj-macro-cd-time">${escHtml(cdStr)}</span>`;
        const tip = `다음 핵심 거시 일정: ${nextEv.rawTitle} (${nextEv.dateStr}) · 클릭하여 경제 캘린더 열기`;

        if (homeAnchor) {
            const p = mountMacroPillNextTo(homeAnchor, 'dj-macro-cd-home');
            if (p) {
                p.style.display = 'inline-flex';
                p.setAttribute('data-cal-date', nextEv.dateStr);
                p.title = tip;
                p.innerHTML = labelHtml;
            }
        }
        if (qhAnchor) {
            const p = mountMacroPillNextTo(qhAnchor, 'dj-macro-cd-qh');
            if (p) {
                p.style.display = 'inline-flex';
                p.setAttribute('data-cal-date', nextEv.dateStr);
                p.title = tip;
                p.innerHTML = labelHtml;
            }
        }
    }

    function startMacroCountdown() {
        fetchMacroCalendarOnce().then(() => {
            updateMacroCountdownPills();
            if (!_macroCountdownTimer) {
                _macroCountdownTimer = setInterval(updateMacroCountdownPills, 1000);
            }
        });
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
            oledBtn.addEventListener('click', () => {
                const cur = getPrefs();
                const isLightNow = document.body.classList.contains('light-theme');
                const currentlyActive = cur.oledBlack && !isLightNow;
                const nextOled = !currentlyActive;
                if (nextOled && isLightNow) {
                    const themeBtn = document.getElementById('footer-theme-toggle');
                    if (themeBtn) themeBtn.click();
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
    let _homeXAssetCache = { btcKimp: null, spread10_2: null, ts: 0 };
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
        };

        renderChips();
        if (!forceRefresh && _homeKimpOk && _homeYcOk) return;
        if (_homeXAssetLoading) return;
        if (!forceRefresh && _homeXAssetRetryAfterTs && Date.now() < _homeXAssetRetryAfterTs) return;
        _homeXAssetLoading = true;
        const pKimp = (!forceRefresh && _homeKimpOk)
            ? Promise.resolve(null)
            : fetch('data/crypto_desk_cache.json', { cache: forceRefresh ? 'no-cache' : 'default' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
        const pYc = (!forceRefresh && _homeYcOk)
            ? Promise.resolve(null)
            : fetch('data/quant_hub_kr.json', { cache: forceRefresh ? 'no-cache' : 'default' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
        Promise.all([pKimp, pYc]).then(([cd, qh]) => {
            _homeXAssetLoading = false;
            if (cd && cd.btc_kimp != null && Number.isFinite(Number(cd.btc_kimp))) {
                _homeXAssetCache.btcKimp = Number(cd.btc_kimp);
                _homeKimpOk = true;
            }
            const yc = qh && qh.money_flow && qh.money_flow.treasuryYieldCurve;
            if (yc && yc.spread_10y_2y != null && Number.isFinite(Number(yc.spread_10y_2y))) {
                _homeXAssetCache.spread10_2 = Number(yc.spread_10y_2y);
                _homeYcOk = true;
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
        setTimeout(() => mountHomeCrossAssetChips(false), 700);
        // Event-driven mounting & theme/vault sync (replaces heavy document.body subtree MutationObserver)
        window.addEventListener('dajavata:quant-rendered', () => updateMacroCountdownPills());
        // [v179 U-05] Live BTC Kimchi sync from Crypto Desk WS & 5-minute visibility refresh
        window.addEventListener('dajavata:crypto-kimp-updated', (ev) => {
            const kp = ev && ev.detail && Number(ev.detail.btcKimp);
            if (Number.isFinite(kp)) updateHomeKimpPillDom(kp);
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && _homeXAssetCache.ts > 0 && (Date.now() - _homeXAssetCache.ts > 300000)) {
                mountHomeCrossAssetChips(true);
            }
        });
        // [v179 U-10] Re-apply restored OLED & Global Color Flip prefs immediately after Vault v3 restore
        window.addEventListener('dajavata:vault-restored', () => {
            const restored = getPrefs();
            applyThemeAndColorPrefs(restored);
            try {
                window.dispatchEvent(new CustomEvent('dajavata:candle-colors-changed', { detail: { mode: restored.globalColors ? 'global' : 'kr' } }));
            } catch (e) {}
        });
        window.addEventListener('dajavata:theme-changed', () => applyThemeAndColorPrefs(getPrefs()));
        window.addEventListener('dajavata:vault-restored', () => applyThemeAndColorPrefs(getPrefs()));
    }

    window.DajavataWorkspaceUX = {
        getPrefs,
        setPrefs,
        getCandleColors,
        getBookmarks,
        setBookmarks,
        getFlags,
        setFlag,
        getTabs,
        setTabs,
        updateMacroCountdownPills,
        openPrefsPopover: renderUxPopover
    };

    if (document.readyState !== 'loading') {
        boot();
    } else {
        document.addEventListener('DOMContentLoaded', boot);
    }
})();
