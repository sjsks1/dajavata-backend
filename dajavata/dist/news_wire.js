/* =========================================================================
   DAJAVATA 실시간 속보 · 공시 와이어 (window.NewsWire)
   - Phase 1: KR(네이버 flashnews/mainnews, 구글 특징주/단독, DART) + US(CNBC/구글 외신 한글번역)
   - Phase 2: 종목 자동 태깅 -> 브리핑 모달/AI 차트 스캐너 1클릭 연동 + Zero-PII 관심 종목/키워드 필터 & Opt-in 알림
   - Phase 3: 미국 SEC EDGAR 공식 무료 API (8-K / Form 4 내부자) + 온디맨드 AI 3줄 요약
   - Zero Cold-Load Impact: 사용자가 메뉴를 열기 전까지 네트워크 요청 0건
   ========================================================================= */
(function () {
    'use strict';

    const API_BASE = (window.DAJAVATA_API_BASE || 'https://dajavata-backend.onrender.com').replace(/\/$/, '');
    const WATCH_STORAGE_KEY = 'dajavata_news_watch_v1';
    const PREF_STORAGE_KEY = 'dajavata_news_pref_v1';
    const BOOKMARK_STORAGE_KEY = 'dajavata_news_bookmarks_v1';
    const READ_STORAGE_KEY = 'dajavata_news_read_v1';
    const STOCK_NOTES_KEY = 'dajavata_stock_notes_v1';
    const MAX_WATCH_TERMS = 30;
    const MAX_BOOKMARKS = 80;
    const MAX_READ_IDS = 300;
    const POLL_INTERVAL_MS = 75000;
    const INITIAL_VISIBLE = 50;

    const PRESET_KEYWORDS = ['삼성전자', 'SK하이닉스', 'NVDA', 'TSLA', 'FOMC', '공급계약', 'HBM', '관세'];

    const state = {
        items: [],
        counts: {},
        updatedAt: '',
        dataSource: '',
        loading: false,
        liveRefreshing: false,
        activeTab: 'all',          // all | kr | us | disc | watch | saved
        discSub: 'all',            // all | dart | sec_8k | sec_form4
        materialityFilter: 'all',  // [v136 U-08b] all | earnings | dilution | shareholder | insider
        highOnly: false,
        unreadOnly: false,
        focusedIdx: -1,
        dedupeEnabled: true,
        autoSyncHoldings: true,
        searchQuery: '',
        visibleLimit: INITIAL_VISIBLE,
        watchTerms: [],
        bookmarks: [],
        bookmarkIdSet: new Set(),
        readIds: [],
        readIdSet: new Set(),
        expandedClusters: new Set(),
        autoRefresh: true,
        notifyEnabled: false,
        compactMode: false,
        seenIds: new Set(),
        newIds: new Set(),
        aiSummaries: {},           // id -> { loading, data, open }
        pollTimer: null,
        hasInitializedFeed: false,
        imeComposing: false,
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeHttpUrl(u) {
        const s = String(u || '').trim();
        return /^https?:\/\//i.test(s) ? s : '';
    }

    function getStockNotesMap() {
        try {
            const raw = localStorage.getItem(STOCK_NOTES_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function appendNewsClipToStockNote(item) {
        if (!item || !Array.isArray(item.tickers) || !item.tickers.length) return false;
        const primary = item.tickers[0];
        const code = String((primary && primary.code) || '').trim().toUpperCase();
        if (!code) return false;
        try {
            const all = getStockNotesMap();
            const cur = all[code] || { memo: '', tags: [] };
            const dtPart = String(item.publishedAt || '').slice(5, 10) || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' }).format(new Date());
            const digest = `[${dtPart}] ${String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 62)}`;
            const prevMemo = String(cur.memo || cur.text || '').trim();
            let nextMemo = prevMemo ? (prevMemo.includes(digest.slice(0, 24)) ? prevMemo : `${prevMemo} | ${digest}`) : digest;
            if (nextMemo.length > 2000) nextMemo = nextMemo.slice(nextMemo.length - 2000);
            all[code] = {
                ...cur,
                name: cur.name || primary.name || code,
                memo: nextMemo,
                text: nextMemo,
                tags: Array.isArray(cur.tags) ? cur.tags.slice(0, 8) : [],
                updatedAt: Date.now(),
            };
            localStorage.setItem(STOCK_NOTES_KEY, JSON.stringify(all));
            try { window.dispatchEvent(new CustomEvent('dajavata:stock-notes-updated', { detail: { code } })); } catch (e) {}
            return primary.name || code;
        } catch (e) {
            return false;
        }
    }

    function loadSavedPrefs() {
        try {
            const rawW = localStorage.getItem(WATCH_STORAGE_KEY);
            if (rawW) {
                const arr = JSON.parse(rawW);
                if (Array.isArray(arr)) {
                    state.watchTerms = arr.map((x) => String(x || '').trim()).filter(Boolean).slice(0, MAX_WATCH_TERMS);
                }
            }
            const rawP = localStorage.getItem(PREF_STORAGE_KEY);
            if (rawP) {
                const p = JSON.parse(rawP);
                if (typeof p.autoRefresh === 'boolean') state.autoRefresh = p.autoRefresh;
                if (typeof p.compactMode === 'boolean') state.compactMode = p.compactMode;
                if (typeof p.dedupeEnabled === 'boolean') state.dedupeEnabled = p.dedupeEnabled;
                if (typeof p.autoSyncHoldings === 'boolean') state.autoSyncHoldings = p.autoSyncHoldings;
                if (typeof p.notifyEnabled === 'boolean' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                    state.notifyEnabled = p.notifyEnabled;
                }
            }
            const rawB = localStorage.getItem(BOOKMARK_STORAGE_KEY);
            if (rawB) {
                const arr = JSON.parse(rawB);
                if (Array.isArray(arr)) {
                    state.bookmarks = arr.filter((x) => x && x.id && x.title).slice(0, MAX_BOOKMARKS);
                    state.bookmarkIdSet = new Set(state.bookmarks.map((x) => x.id));
                }
            }
            const rawR = localStorage.getItem(READ_STORAGE_KEY);
            if (rawR) {
                const arr = JSON.parse(rawR);
                if (Array.isArray(arr)) {
                    state.readIds = arr.map((x) => String(x || '')).filter(Boolean).slice(0, MAX_READ_IDS);
                    state.readIdSet = new Set(state.readIds);
                }
            }
        } catch (e) {
            // ignore storage errors
        }
    }

    function saveWatchTerms() {
        try {
            localStorage.setItem(WATCH_STORAGE_KEY, JSON.stringify(state.watchTerms));
        } catch (e) {}
    }

    function savePrefs() {
        try {
            localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify({
                autoRefresh: state.autoRefresh,
                notifyEnabled: state.notifyEnabled,
                compactMode: state.compactMode,
                dedupeEnabled: state.dedupeEnabled,
                autoSyncHoldings: state.autoSyncHoldings,
            }));
        } catch (e) {}
    }

    function saveBookmarks() {
        try {
            localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(state.bookmarks.slice(0, MAX_BOOKMARKS)));
        } catch (e) {}
    }

    function saveReadIds() {
        try {
            localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(state.readIds.slice(0, MAX_READ_IDS)));
        } catch (e) {}
    }

    function markItemRead(itemId) {
        const id = String(itemId || '');
        if (!id) return;
        const idsToMark = [id];
        // [v217 P2] Cluster-aware read: if dismissing a collapsed cluster card in unreadOnly mode, mark its hidden dupes read too
        if (state.dedupeEnabled && !state.expandedClusters.has(id) && Array.isArray(state._lastClusters)) {
            const cl = state._lastClusters.find((c) => c && c.item && String(c.item.id) === id);
            if (cl && Array.isArray(cl.dupes)) {
                cl.dupes.forEach((d) => { if (d && d.id) idsToMark.push(String(d.id)); });
            }
        }
        let changed = false;
        idsToMark.forEach((mid) => {
            if (!mid || state.readIdSet.has(mid)) return;
            state.readIdSet.add(mid);
            state.readIds.unshift(mid);
            changed = true;
        });
        if (!changed) return;
        if (state.readIds.length > MAX_READ_IDS) {
            const removed = state.readIds.splice(MAX_READ_IDS);
            removed.forEach((r) => state.readIdSet.delete(r));
        }
        saveReadIds();
        const cardEl = document.querySelector(`.nw-card[data-nw-card-id="${CSS.escape ? CSS.escape(id) : id.replace(/"/g, '\\"')}"]`);
        if (cardEl) cardEl.classList.add('is-read');
        // [v178 B-31] Keep unread filter counter live on individual read actions
        const unreadBtnEl = document.getElementById('nw-btn-unread');
        if (unreadBtnEl && Array.isArray(state.items)) {
            const unreadCnt = state.items.filter((x) => !state.readIdSet.has(x.id)).length;
            unreadBtnEl.textContent = `👁️ 미열람만 (${unreadCnt})`;
        }
    }

    function toggleBookmark(itemId) {
        const id = String(itemId || '');
        if (!id) return;
        if (state.bookmarkIdSet.has(id)) {
            state.bookmarks = state.bookmarks.filter((x) => x.id !== id);
            state.bookmarkIdSet.delete(id);
        } else {
            const item = state.items.find((x) => x.id === id);
            if (!item) return;
            const snap = {
                id: item.id,
                title: item.title,
                titleOrig: item.titleOrig || '',
                summary: item.summary || '',
                source: item.source || '',
                url: item.url || '',
                market: item.market || 'KR',
                kind: item.kind || 'news',
                signal: item.signal || 'normal',
                badge: item.badge || '실시간 속보',
                importance: item.importance || 'normal',
                publishedAt: item.publishedAt || '',
                publishedTs: item.publishedTs || 0,
                tickers: Array.isArray(item.tickers) ? item.tickers.slice(0, 6) : [],
                savedAt: Date.now(),
            };
            state.bookmarks.unshift(snap);
            if (state.bookmarks.length > MAX_BOOKMARKS) {
                const dropped = state.bookmarks.splice(MAX_BOOKMARKS);
                dropped.forEach((d) => state.bookmarkIdSet.delete(d.id));
            }
            state.bookmarkIdSet.add(id);
        }
        saveBookmarks();
        if (state.activeTab === 'saved') {
            if (state.savedTickerFilter && state.savedTickerFilter !== 'all') {
                const ftk = String(state.savedTickerFilter).toUpperCase();
                const stillHas = state.bookmarks.some((b) => (b.tickers || []).some((t) => t && (String(t.code || '').toUpperCase() === ftk || String(t.name || '').toUpperCase() === ftk)));
                if (!stillHas) state.savedTickerFilter = 'all';
            }
            render();
        } else {
            renderFeedOnly();
            updateCountersAndHotBar();
        }
    }

    function escapeRegExp(s) {
        return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function getActiveHighlightTerms() {
        const set = new Set();
        const q = (state.searchQuery || '').trim();
        if (q.length >= 2) set.add(q);
        state.watchTerms.forEach((t) => {
            const c = String(t || '').trim();
            if (c.length >= 2) set.add(c);
        });
        return Array.from(set).sort((a, b) => b.length - a.length).slice(0, 20);
    }

    function buildSmartTermRegexPart(term) {
        const t = String(term || '').trim();
        const escaped = escapeRegExp(t);
        // [v204 Track B-4] Word-boundary guard for short ASCII tickers (e.g. AI, MU, ON, T, F, O) to block false matches in ordinary words
        if (/^[A-Za-z0-9]{1,3}$/.test(t)) {
            return `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`;
        }
        return escaped;
    }

    function highlightTextSafe(rawText) {
        const text = String(rawText == null ? '' : rawText);
        if (!text) return '';
        const terms = getActiveHighlightTerms();
        if (!terms.length) return esc(text);
        try {
            const re = new RegExp(`(${terms.map(buildSmartTermRegexPart).join('|')})`, 'gi');
            const parts = text.split(re);
            if (parts.length <= 1) return esc(text);
            return parts.map((part, idx) => (idx % 2 === 1 ? `<mark class="nw-hl">${esc(part)}</mark>` : esc(part))).join('');
        } catch (e) {
            return esc(text);
        }
    }

    function tokenizeHeadline(title) {
        const norm = String(title || '')
            .replace(/\[[^\]]{1,18}\]/g, ' ')
            .replace(/\((종합|상보|속보|1보|2보|3보|재송|특징주|단독|마켓인|공시)[^)]*\)/gi, ' ')
            .replace(/[^\uAC00-\uD7A3a-zA-Z0-9\s]/g, ' ')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
        const tokens = new Set(norm.split(' ').filter((w) => w.length >= 2));
        return { norm, tokens };
    }

    function jaccardSim(setA, setB) {
        if (!setA.size || !setB.size) return 0;
        let inter = 0;
        const small = setA.size <= setB.size ? setA : setB;
        const big = setA.size <= setB.size ? setB : setA;
        small.forEach((tok) => { if (big.has(tok)) inter += 1; });
        const union = setA.size + setB.size - inter;
        return union > 0 ? inter / union : 0;
    }

    function isDisclosureKind(item) {
        return !!(item && (item.kind === 'dart' || item.kind === 'sec_8k' || item.kind === 'sec_form4'));
    }

    function getDisclosureEntityKey(item) {
        if (!item) return '';
        if (Array.isArray(item.tickers) && item.tickers.length > 0) {
            const t0 = item.tickers[0];
            const k = String((t0 && (t0.code || t0.name)) || '').trim().toUpperCase();
            if (k) return k;
        }
        const title = String(item.title || '');
        const emIdx = title.indexOf('—');
        if (emIdx > 0) {
            const pref = title.slice(0, emIdx).replace(/^\[[^\]]*\]\s*/, '').trim().toUpperCase();
            if (pref) return pref;
        }
        return '';
    }

    function clusterDuplicateItems(list) {
        if (!state.dedupeEnabled || state.activeTab === 'saved') {
            return list.map((it) => ({ item: it, dupes: [] }));
        }
        const clusters = [];
        const WINDOW_SEC = 6 * 3600;
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            const { norm, tokens } = tokenizeHeadline(it.title);
            const ts = Number(it.publishedTs || 0);
            const itIsDisc = isDisclosureKind(it);
            const itEntity = itIsDisc ? getDisclosureEntityKey(it) : '';
            let matchedCluster = null;
            if (norm.length >= 6) {
                for (let j = clusters.length - 1; j >= Math.max(0, clusters.length - 45); j--) {
                    const cl = clusters[j];
                    if (cl.item.market !== it.market) continue;
                    if (cl.isDisc !== itIsDisc) continue;
                    if (itIsDisc) {
                        if (!itEntity || !cl.entityKey || cl.entityKey !== itEntity) continue;
                    }
                    const clTs = Number(cl.item.publishedTs || 0);
                    if (ts && clTs && Math.abs(ts - clTs) > WINDOW_SEC) continue;
                    if (cl.norm === norm || jaccardSim(cl.tokens, tokens) >= 0.62) {
                        matchedCluster = cl;
                        break;
                    }
                }
            }
            if (matchedCluster) {
                matchedCluster.dupes.push(it);
            } else {
                clusters.push({ item: it, norm, tokens, isDisc: itIsDisc, entityKey: itEntity, dupes: [] });
            }
        }
        return clusters;
    }

    function isContainerVisible() {
        const el = document.getElementById('news-wire-container');
        return !!(el && el.style.display !== 'none');
    }

    function formatRelativeTime(publishedTs, publishedAt) {
        const ts = Number(publishedTs || 0);
        if (!ts) return String(publishedAt || '').slice(5, 16);
        const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - ts);
        let rel = '';
        if (diffSec < 60) rel = '방금 전';
        else if (diffSec < 3600) rel = `${Math.floor(diffSec / 60)}분 전`;
        else if (diffSec < 86400) rel = `${Math.floor(diffSec / 3600)}시간 전`;
        else rel = `${Math.floor(diffSec / 86400)}일 전`;

        const shortDt = String(publishedAt || '').slice(5, 16);
        return shortDt ? `${rel} · ${shortDt}` : rel;
    }

    function getSyncedPortfolioTerms() {
        const codes = new Set();
        const krNames = new Set();
        const stockKeys = new Set();
        const nameToCode = new Map();
        const displayTerms = [];
        const seenDisplay = new Set();

        const addPair = (rawCode, rawName) => {
            const c = String(rawCode || '').trim().toUpperCase();
            const n = String(rawName || '').trim();
            const nLow = n.toLowerCase();
            if (c) codes.add(c);
            if (n.length >= 2 && /[가-힣]/.test(n)) {
                krNames.add(nLow);
            }
            if (c && nLow) {
                nameToCode.set(nLow, c);
                if (stockKeys.has(nLow)) stockKeys.delete(nLow);
                stockKeys.add(c);
            } else if (c) {
                stockKeys.add(c);
            } else if (nLow) {
                const resolvedCode = nameToCode.get(nLow);
                stockKeys.add(resolvedCode || nLow);
            }
            const disp = (n || c).slice(0, 24);
            if (disp && !seenDisplay.has(disp.toLowerCase())) {
                seenDisplay.add(disp.toLowerCase());
                displayTerms.push(disp);
            }
        };

        // 1) PRO 실시간 워치리스트 (dajavata_watchlist_v1)
        try {
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            if (Array.isArray(wl)) {
                wl.forEach((w) => {
                    if (w && typeof w === 'object') addPair(w.code || w.symbol, w.name || w.stockName);
                });
            }
        } catch (e) {}

        // 2) 포트폴리오 X-Ray 보유 종목 (dajavata_xray_state_v1.holdings — [P1-11] 사용자가 직접 편집·저장한 경우에만 연동)
        try {
            const xray = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
            if (xray && xray.userEdited === true && Array.isArray(xray.holdings)) {
                xray.holdings.forEach((h) => {
                    if (h && typeof h === 'object') addPair(h.code || h.symbol, h.name || h.stockName);
                });
            }
        } catch (e) {}

        // 3) 트레이더 룸 오늘의 매매 관심종목 (dajavata_trader_db_v1.focusList)
        // 4) 트레이더 룸 진행 중 매매 시나리오 (dajavata_trader_db_v1.plans — [P1-11] plan-sample-1 기본 예시 제외)
        try {
            const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
            if (tdb && Array.isArray(tdb.focusList)) {
                tdb.focusList.forEach((f) => {
                    if (!f || typeof f !== 'object') return;
                    addPair(f.code || f.symbol || f.stockCode, f.name || f.stockName);
                    if (typeof f.text === 'string' && f.text) {
                        const m = f.text.match(/(?:\[관심종목\]\s*)?([가-힣A-Za-z0-9&.\-\s]{2,24}?)\s*\(([0-9][0-9A-Z]{5}|[A-Z][A-Z0-9.\-]{0,5})\)/i);
                        if (m) addPair(m[2], m[1]);
                    }
                });
            }
            if (tdb && Array.isArray(tdb.plans)) {
                tdb.plans.forEach((pl) => {
                    if (!pl || typeof pl !== 'object') return;
                    if (pl.id === 'plan-sample-1' || pl.isSample === true) return;
                    if (!pl.status || pl.status === '진행중' || pl.status === '초안') {
                        addPair(pl.code || pl.symbol || pl.stockCode, pl.stockName || pl.name);
                    }
                });
            }
        } catch (e) {}

        return { codes, krNames, totalCount: stockKeys.size, displayTerms };
    }

    function matchesManualWatchlist(item) {
        if (!state.watchTerms.length) return false;
        const tickerCodes = new Set((item.tickers || []).map((t) => String((t && t.code) || '').trim().toUpperCase()).filter(Boolean));
        const hay = (
            (item.title || '') + ' ' +
            (item.titleOrig || '') + ' ' +
            (item.summary || '') + ' ' +
            (item.tickers || []).map((t) => `${t.code} ${t.name}`).join(' ')
        );
        const hayLow = hay.toLowerCase();
        return state.watchTerms.some((term) => {
            const clean = String(term || '').trim();
            if (!clean) return false;
            if (/^[A-Za-z0-9]{1,3}$/.test(clean)) {
                if (tickerCodes.has(clean.toUpperCase())) return true;
                try {
                    return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(clean)}(?![A-Za-z0-9])`, 'i').test(hay);
                } catch (e) {
                    return false;
                }
            }
            return hayLow.includes(clean.toLowerCase());
        });
    }

    function matchesSyncedPortfolio(item, syncedTerms) {
        if (!state.autoSyncHoldings) return false;
        const synced = syncedTerms || getSyncedPortfolioTerms();
        if (!synced || (synced.codes.size === 0 && synced.krNames.size === 0)) return false;

        // 1) 엄격한 ticker code 일치 (1~2글자 미국 티커 F, T, MU, AI 등 본문 오탐 원천 차단)
        const tickers = Array.isArray(item.tickers) ? item.tickers : [];
        if (synced.codes.size > 0 && tickers.some((t) => t && t.code && synced.codes.has(String(t.code).trim().toUpperCase()))) {
            return true;
        }
        // 2) 한글 종목명 (2글자 이상) 부분일치
        if (synced.krNames.size > 0) {
            if (tickers.some((t) => t && t.name && synced.krNames.has(String(t.name).trim().toLowerCase()))) {
                return true;
            }
            const krHay = ((item.title || '') + ' ' + (item.summary || '')).toLowerCase();
            for (const krName of synced.krNames) {
                if (krName.length >= 2 && krHay.includes(krName)) return true;
            }
        }
        return false;
    }

    function matchesWatchlist(item, syncedTerms) {
        return matchesManualWatchlist(item) || matchesSyncedPortfolio(item, syncedTerms);
    }

    function classifyMaterialityTags(item) {
        const hay = `${item.title || ''} ${item.titleOrig || ''} ${item.summary || ''} ${item.badge || ''}`;
        const tags = [];
        // [v216 NW1] Word-bounded English & case-sensitive Korean-market bond acronyms (prevents ECB/PCB/Web/Feb/debt/rebound/border/Fed split false positives)
        if (/(실적|잠정실적|영업이익|매출|어닝|서프라이즈|수주|공급계약|단일판매|계약체결|\bearnings\b|\bguidance\b|\brevenue\b|\bcontract\b|\bpurchase order\b|\border backlog\b)/i.test(hay)) tags.push('earnings');
        if (/(유상증자|유증|전환사채|신주인수권|감자|관리종목|상장폐지|투자주의|거래정지|\bdilution\b|\boffering\b|\bbankruptcy\b)/i.test(hay)
            || /(?:^|[^A-Za-z])(?:CB|BW|EB)(?:$|[^A-Za-z])/.test(hay)) tags.push('dilution');
        if (/(자사주|자기주식|소각|배당|현금배당|중간배당|무상증자|액면분할|밸류업|\bbuyback\b|\brepurchase\b|\bdividend\b|\bstock split\b|\breverse split\b)/i.test(hay)) tags.push('shareholder');
        if (item.kind === 'sec_form4' || /(Form 4|내부자|임원|최대주주|대량보유|5%보고|\binsider\b|\bchief executive\b|\bdirector\b)/i.test(hay)) tags.push('insider');
        return tags;
    }

    function getItemsBeforeMaterialityFilter() {
        const q = (state.searchQuery || '').trim().toLowerCase();
        const sourceList = state.activeTab === 'saved' ? state.bookmarks : state.items;
        const syncedTerms = (state.activeTab === 'watch' && state.autoSyncHoldings) ? getSyncedPortfolioTerms() : null;
        return (sourceList || []).filter((item) => {
            if (!item) return false;
            if (state.activeTab === 'kr' && !(item.market === 'KR' && item.kind === 'news')) return false;
            if (state.activeTab === 'us' && !(item.market === 'US' && item.kind === 'news')) return false;
            if (state.activeTab === 'disc') {
                if (item.kind === 'news') return false;
                if (state.discSub === 'sec_form4_buy') {
                    if (!(item.kind === 'sec_form4' && item.insiderMeta && item.insiderMeta.action === 'BUY')) return false;
                } else if (state.discSub !== 'all' && item.kind !== state.discSub) return false;
            }
            if (state.activeTab === 'watch' && !matchesWatchlist(item, syncedTerms)) return false;
            if (state.activeTab === 'saved' && state.savedTickerFilter && state.savedTickerFilter !== 'all') {
                const ftk = String(state.savedTickerFilter).toUpperCase();
                const hitTk = (item.tickers || []).some((t) => t && (String(t.code || '').toUpperCase() === ftk || String(t.name || '').toUpperCase() === ftk));
                if (!hitTk) return false;
            }
            if (state.highOnly && item.importance !== 'high') return false;
            if (state.unreadOnly && state.readIdSet.has(item.id) && !(state.aiSummaries && state.aiSummaries[item.id] && state.aiSummaries[item.id].open)) return false;
            if (q) {
                const hay = (
                    (item.title || '') + ' ' +
                    (item.titleOrig || '') + ' ' +
                    (item.summary || '') + ' ' +
                    (item.source || '') + ' ' +
                    (item.badge || '') + ' ' +
                    (item.tickers || []).map((t) => `${t.code} ${t.name}`).join(' ')
                ).toLowerCase();
                if (/^[a-z0-9]{1,3}$/i.test(q)) {
                    const escQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    const wbRe = new RegExp(`(?<![a-z0-9])${escQ}(?![a-z0-9])`, 'i');
                    if (!wbRe.test(hay)) return false;
                } else if (!hay.includes(q)) {
                    return false;
                }
            }
            return true;
        });
    }

    function computeMaterialityCounts() {
        const matCounts = { earnings: 0, dilution: 0, shareholder: 0, insider: 0 };
        getItemsBeforeMaterialityFilter().forEach((it) => {
            classifyMaterialityTags(it).forEach((tk) => { if (tk in matCounts) matCounts[tk]++; });
        });
        return matCounts;
    }

    function getFilteredItems() {
        const base = getItemsBeforeMaterialityFilter();
        if (!state.materialityFilter || state.materialityFilter === 'all') return base;
        return base.filter((item) => classifyMaterialityTags(item).includes(state.materialityFilter));
    }

    function applyPayload(payload, sourceLabel, isPollUpdate) {
        if (!payload || !Array.isArray(payload.items) || !payload.items.length) return false;

        const arrivedNew = [];
        if (state.hasInitializedFeed) {
            payload.items.forEach((it) => {
                if (it.id && !state.seenIds.has(it.id)) {
                    state.newIds.add(it.id);
                    arrivedNew.push(it);
                }
            });
        }
        payload.items.forEach((it) => {
            if (it.id) state.seenIds.add(it.id);
        });

        state.items = payload.items;
        state.counts = payload.counts || {};
        state.updatedAt = payload.updatedAt || '';
        state.updatedTs = Number(payload.updatedTs || 0);
        state.dataSource = sourceLabel || '';
        state.hasInitializedFeed = true;

        // Opt-in desktop notification ONLY on subsequent live polls for truly new items
        if (isPollUpdate && state.notifyEnabled && arrivedNew.length && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            const synced = state.autoSyncHoldings ? getSyncedPortfolioTerms() : { codes: new Set(), krNames: new Set() };
            const hasWatchSource = state.watchTerms.length > 0 || (state.autoSyncHoldings && (synced.codes.size > 0 || synced.krNames.size > 0));
            const matched = hasWatchSource
                ? arrivedNew.filter((it) => matchesWatchlist(it, synced))
                : arrivedNew.filter((it) => it.importance === 'high');
            if (matched.length) {
                const top = matched[0];
                try {
                    const n = new Notification(`DAJAVATA 속보 · ${top.source || top.market}`, {
                        body: top.title,
                        tag: top.id,
                    });
                    n.onclick = () => {
                        window.focus();
                        n.close();
                    };
                } catch (e) {}
            }
        }
        return true;
    }

    async function fetchStaticCache() {
        const t = Date.now();
        const urls = [
            `data/news_wire_cache.json?t=${t}`,
            `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/news_wire_cache.json?t=${t}`,
        ];
        for (const u of urls) {
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 5000);
                const r = await fetch(u, { signal: ctrl.signal, cache: 'no-store' });
                clearTimeout(timer);
                if (!r.ok) continue;
                const d = await r.json();
                if (d && Array.isArray(d.items) && d.items.length) {
                    return d;
                }
            } catch (e) {}
        }
        return null;
    }

    async function fetchLiveApi(forceRefresh) {
        const tryOnce = async (useRefresh, timeoutMs) => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
                const url = `${API_BASE}/api/news/wire${useRefresh ? '?refresh=true' : ''}${useRefresh ? '&' : '?'}t=${Date.now()}`;
                const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
                clearTimeout(timer);
                if (!r.ok) return null;
                const d = await r.json();
                if (d && Array.isArray(d.items) && d.items.length) return d;
            } catch (e) {
                clearTimeout(timer);
            }
            return null;
        };

        // 1차 시도: Render 콜드 부팅 + 실시간 수집 여유 타임아웃 (수동 38초 / 자동 28초)
        const first = await tryOnce(forceRefresh, forceRefresh ? 38000 : 28000);
        if (first) return first;

        // 2차 자동 재시도: 방금 깨어난 Render 메모리 캐시에서 0.5초 내 즉시 수신
        return await tryOnce(false, 15000);
    }

    let slowNoticeTimer = null;

    async function loadData(opts) {
        const options = opts || {};
        const forceRefresh = !!options.forceRefresh;
        const isPoll = !!options.isPoll;

        if (state.liveRefreshing) return;

        // 1. Fast paint from static cache on first open
        if (!state.items.length && !forceRefresh) {
            state.loading = true;
            render();
            const staticData = await fetchStaticCache();
            if (staticData) {
                applyPayload(staticData, '정적 스냅샷', false);
                state.loading = false;
                render();
            }
        }

        // 2. Live backend sync (non-blocking if static already painted)
        state.liveRefreshing = true;
        state.liveSlow = false;
        state.liveError = false;
        updateSyncIndicator();
        if (slowNoticeTimer) clearTimeout(slowNoticeTimer);
        slowNoticeTimer = setTimeout(() => {
            if (state.liveRefreshing) {
                state.liveSlow = true;
                updateSyncIndicator();
            }
        }, 4000);

        const liveData = await fetchLiveApi(forceRefresh);
        if (slowNoticeTimer) { clearTimeout(slowNoticeTimer); slowNoticeTimer = null; }
        state.liveRefreshing = false;
        state.liveSlow = false;
        state.loading = false;

        if (liveData) {
            const isWarming = liveData.warming === true;
            // [v135 P1-12 / v138 P1-03] Prevent stale Render live response from overwriting newer static snapshot, and auto-refetch warming seeds
            const curTs = Number(state.updatedTs || 0);
            const liveUpdTs = Number(liveData.updatedTs || 0);
            const curItemTs = state.items.length ? Math.max(...state.items.slice(0, 5).map((x) => Number(x.publishedTs || 0))) : 0;
            const liveItemTs = liveData.items.length ? Math.max(...liveData.items.slice(0, 5).map((x) => Number(x.publishedTs || 0))) : 0;
            const liveIsFresher = (liveUpdTs > 0 && curTs > 0)
                ? (liveUpdTs > curTs || (liveUpdTs === curTs && liveData.items.length >= state.items.length))
                : (liveItemTs > curItemTs);
            // [v241 V09 / E01] Never let a cold-boot warming:true seed overwrite fresher news on manual refresh, and keep 5.5s auto-retry active
            if ((!isWarming && forceRefresh) || !state.items.length || liveIsFresher) {
                state.updatedTs = liveUpdTs || curTs;
                applyPayload(liveData, isWarming ? '캐시 시드 (실시간 갱신 중)' : '실시간 LIVE API', isPoll);
            }
            if (isWarming && (state._warmingRetryCnt || 0) < 2) {
                state._warmingRetryCnt = (state._warmingRetryCnt || 0) + 1;
                if (state._warmingTimer) clearTimeout(state._warmingTimer);
                state._warmingTimer = setTimeout(() => {
                    state._warmingTimer = null;
                    if (isContainerVisible()) loadData({ isPoll: true });
                }, 5500);
            } else if (!isWarming) {
                state._warmingRetryCnt = 0;
                if (state._warmingTimer) { clearTimeout(state._warmingTimer); state._warmingTimer = null; }
            }
        } else if (forceRefresh) {
            state.liveError = true;
        }
        // 실시간 갱신 중 사용자가 검색창/관심종목 입력창에 포커스 중이면 입력·커서를 보존하고 피드 리스트만 부분 갱신
        const rootEl = document.getElementById('news-wire-container');
        const activeEl = document.activeElement;
        if (rootEl && activeEl && rootEl.contains(activeEl) && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
            renderFeedOnly();
            updateCountersAndHotBar();
            updateSyncIndicator();
        } else {
            render();
        }
    }

    function startPolling() {
        stopPolling();
        if (!state.autoRefresh) return;
        state.pollTimer = setInterval(() => {
            if (isContainerVisible() && document.visibilityState !== 'hidden') {
                loadData({ isPoll: true });
            }
        }, POLL_INTERVAL_MS);
    }

    function stopPolling() {
        if (state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
        }
        if (state._warmingTimer) {
            clearTimeout(state._warmingTimer);
            state._warmingTimer = null;
        }
        if (slowNoticeTimer) {
            clearTimeout(slowNoticeTimer);
            slowNoticeTimer = null;
        }
    }

    function getSyncStatusText() {
        if (state.liveRefreshing) {
            return state.liveSlow ? 'Render 서버 연결 · 실시간 수집 중...' : '실시간 동기화 중...';
        }
        if (state.liveError && state.updatedAt) {
            return `기준: ${state.updatedAt.replace(' KST', '')} KST (서버 지연 · 재시도 가능)`;
        }
        if (state.updatedAt) {
            const liveTag = state.dataSource === '실시간 LIVE API' ? ' · LIVE' : '';
            return `기준: ${state.updatedAt.replace(' KST', '')} KST${liveTag}`;
        }
        return '불러오는 중...';
    }

    function updateSyncIndicator() {
        const el = document.getElementById('nw-sync-status');
        const btn = document.getElementById('nw-btn-refresh');
        if (btn) {
            btn.disabled = !!state.liveRefreshing;
            btn.textContent = state.liveRefreshing ? '⏳ 갱신 중...' : '↻ 지금 갱신';
        }
        if (!el) return;
        el.textContent = getSyncStatusText();
    }

    function openTickerTarget(code, name, market, mode) {
        const c = String(code || '').trim();
        const n = String(name || c).trim();
        if (!c) return;

        if (mode === 'briefing' && market === 'KR' && typeof window.openStockBriefingModal === 'function') {
            window.openStockBriefingModal({ code: c, name: n });
            return;
        }
        if (typeof window.openInDajavataScanner === 'function') {
            window.openInDajavataScanner(c, n);
        } else if (typeof window.openStockBriefingModal === 'function' && market === 'KR') {
            window.openStockBriefingModal({ code: c, name: n });
        }
    }

    function buildLocalFallbackSummary(item) {
        const bullets = [`핵심 이슈: ${item.title}`];
        if (item.summary && item.summary.trim() && item.summary.trim() !== item.title.trim()) {
            const s = item.summary.replace(/\s+/g, ' ').trim();
            bullets.push(`세부 내용: ${s.slice(0, 145)}${s.length > 145 ? '…' : ''}`);
        } else if (item.titleOrig) {
            bullets.push(`원문 헤드라인: ${item.titleOrig.slice(0, 140)}`);
        } else {
            bullets.push(`출처: ${item.source || '속보'} (${item.market === 'US' ? '미국·글로벌' : '국내'})`);
        }
        bullets.push('확인 포인트: 원문 링크에서 세부 수치와 공시 첨부 서류를 직접 교차 확인하세요.');
        return {
            ok: true,
            mode: 'extractive',
            bullets,
            impact: '속보·공시 직후 단기 변동성에 유의하며 차트 수급 및 관련 업종 흐름을 함께 점검하시기 바랍니다.',
            disclaimer: '정보 제공 목적의 자동 요약이며 특정 종목의 매수·매도 권유가 아닙니다.',
        };
    }

    async function toggleAiSummary(itemId) {
        const existing = state.aiSummaries[itemId];
        if (existing && existing.loading) return;
        if (existing && existing.data) {
            existing.open = !existing.open;
            renderFeedOnly();
            return;
        }
        const item = state.items.find((x) => x.id === itemId) || state.bookmarks.find((x) => x.id === itemId);
        if (!item) return;

        state.aiSummaries[itemId] = { loading: true, data: null, open: true };
        renderFeedOnly();

        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 28000);
            const resp = await fetch(`${API_BASE}/api/news/summarize`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: item.id,
                    title: item.title,
                    titleOrig: item.titleOrig || '',
                    summary: item.summary || '',
                    source: item.source || '',
                    market: item.market || 'KR',
                    kind: item.kind || 'news',
                }),
                signal: ctrl.signal,
            });
            clearTimeout(timer);
            if (resp.ok) {
                const data = await resp.json();
                if (data && Array.isArray(data.bullets) && data.bullets.length) {
                    state.aiSummaries[itemId] = { loading: false, data, open: true };
                    renderFeedOnly();
                    return;
                }
            }
        } catch (e) {}

        state.aiSummaries[itemId] = {
            loading: false,
            data: buildLocalFallbackSummary(item),
            open: true,
        };
        renderFeedOnly();
    }

    async function toggleNotifications() {
        if (typeof Notification === 'undefined') {
            alert('현재 브라우저는 데스크톱 알림을 지원하지 않습니다.');
            return;
        }
        if (state.notifyEnabled) {
            state.notifyEnabled = false;
            savePrefs();
            render();
            return;
        }
        try {
            let perm = Notification.permission;
            if (perm === 'default') {
                perm = await Notification.requestPermission();
            }
            if (perm === 'granted') {
                state.notifyEnabled = true;
                savePrefs();
                render();
            } else {
                alert('브라우저 설정에서 알림 권한이 차단되어 있습니다. 주소창 좌측 권한 설정에서 허용 후 다시 켜주세요.');
            }
        } catch (e) {}
    }

    function addWatchTerm(rawTerm) {
        const term = String(rawTerm || '').trim().slice(0, 24);
        if (!term) return;
        if (!state.watchTerms.some((t) => t.toLowerCase() === term.toLowerCase())) {
            state.watchTerms.unshift(term);
            state.watchTerms = state.watchTerms.slice(0, MAX_WATCH_TERMS);
            saveWatchTerms();
        }
        render();
    }

    function removeWatchTerm(term) {
        state.watchTerms = state.watchTerms.filter((t) => t !== term);
        saveWatchTerms();
        render();
    }

    function renderCardHtml(entry, syncedTerms, preloadedNotesMap) {
        const item = entry && entry.item ? entry.item : entry;
        const dupes = (entry && Array.isArray(entry.dupes)) ? entry.dupes : [];
        const isManualWatchHit = matchesManualWatchlist(item);
        const isPortfolioHit = matchesSyncedPortfolio(item, syncedTerms);
        const isWatchHit = isManualWatchHit || isPortfolioHit;
        const isNew = state.newIds.has(item.id);
        const isBookmarked = state.bookmarkIdSet.has(item.id);
        const isRead = state.readIdSet.has(item.id);
        const isClusterOpen = state.expandedClusters.has(item.id);
        const sigCls = item.signal || 'normal';
        const url = safeHttpUrl(item.url);
        const mktCls = item.market === 'US' ? 'us' : 'kr';
        const mktLabel = item.market === 'US' ? '🇺🇸 US' : '🇰🇷 KR';
        const aiState = state.aiSummaries[item.id];

        const notesMap = preloadedNotesMap || getStockNotesMap();
        const tickersHtml = (item.tickers || []).map((t) => {
            const isKr = t.market === 'KR';
            const chipLabel = isKr ? `${esc(t.name)} ${esc(t.code)}` : `$${esc(t.code)}`;
            const primaryMode = isKr ? 'briefing' : 'scanner';
            const primaryTitle = isKr ? '종목 트레이딩 브리핑 열기' : 'AI 차트 스캐너에서 열기';
            const noteRec = notesMap[String(t.code || '').trim().toUpperCase()];
            const hasNote = !!(noteRec && (String(noteRec.memo || '').trim() || (Array.isArray(noteRec.tags) && noteRec.tags.length)));
            const firstTag = hasNote && Array.isArray(noteRec.tags) && noteRec.tags.length ? noteRec.tags[0] : '';
            const noteTip = hasNote ? `내 종목 메모: ${(noteRec.tags || []).join(' ')} ${noteRec.memo || ''}`.trim() : '';
            const notePillHtml = hasNote
                ? `<button type="button" class="nw-note-pill" data-nw-note-code="${esc(t.code)}" data-nw-note-name="${esc(t.name)}" title="${esc(noteTip)}">📝${firstTag ? ` ${esc(firstTag)}` : ''}</button>`
                : '';
            return `
                <span class="nw-ticker-group">
                    <button type="button" class="nw-ticker-btn"
                        data-nw-ticker="${esc(t.code)}" data-nw-name="${esc(t.name)}"
                        data-nw-mkt="${esc(t.market)}" data-nw-mode="${primaryMode}"
                        title="${primaryTitle}">
                        ${chipLabel}
                    </button>
                    <button type="button" class="nw-ticker-chart-btn"
                        data-nw-ticker="${esc(t.code)}" data-nw-name="${esc(t.name)}"
                        data-nw-mkt="${esc(t.market)}" data-nw-mode="scanner"
                        title="AI 차트 스캐너 바로가기">차트</button>
                </span>${notePillHtml}
            `;
        }).join('');

        let aiBoxHtml = '';
        if (aiState && aiState.open) {
            if (aiState.loading) {
                aiBoxHtml = `
                    <div class="nw-ai-box">
                        <div class="nw-ai-head"><span>🤖 AI 3줄 요약 생성 중...</span></div>
                        <div style="color:#94a3b8;">핵심 사실과 시장 체크포인트를 정리하고 있습니다.</div>
                    </div>
                `;
            } else if (aiState.data) {
                const d = aiState.data;
                const modeLabel = d.mode === 'ai' ? 'Gemini AI 리서치 요약' : '핵심 구조화 요약';
                aiBoxHtml = `
                    <div class="nw-ai-box">
                        <div class="nw-ai-head">
                            <span>🤖 ${esc(modeLabel)}</span>
                            <span>정보 제공 · 중립 요약</span>
                        </div>
                        <ul class="nw-ai-bullets">
                            ${(d.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}
                        </ul>
                        ${d.impact ? `<div class="nw-ai-impact">💡 ${esc(d.impact)}</div>` : ''}
                        <div class="nw-ai-disclaimer">※ ${esc(d.disclaimer || '정보 제공 목적이며 매수·매도 권유가 아닙니다.')}</div>
                    </div>
                `;
            }
        }

        const clusterHtml = (dupes.length && isClusterOpen) ? `
            <div class="nw-cluster-list">
                ${dupes.map((dItem) => {
                    const dUrl = safeHttpUrl(dItem.url);
                    return `
                        <div class="nw-cluster-row">
                            <span class="nw-cluster-src">${esc(dItem.source || '유사보도')}</span>
                            <span class="nw-cluster-title">
                                ${dUrl ? `<a href="${esc(dUrl)}" target="_blank" rel="noopener noreferrer" data-nw-read-id="${esc(dItem.id)}">${highlightTextSafe(dItem.title)}</a>` : highlightTextSafe(dItem.title)}
                            </span>
                            <span class="nw-cluster-time">${esc(formatRelativeTime(dItem.publishedTs, dItem.publishedAt))}</span>
                        </div>
                    `;
                }).join('')}
            </div>
        ` : '';

        const matMeta = {
            earnings: { cls: 'mat-earnings', txt: '💰 실적·수주' },
            dilution: { cls: 'mat-dilution', txt: '⚠️ 유증·CB' },
            shareholder: { cls: 'mat-shareholder', txt: '🏛️ 자사주·배당' },
            insider: { cls: 'mat-insider', txt: '👤 내부자' }
        };
        const matPillsHtml = classifyMaterialityTags(item).slice(0, 2).map((tk) => {
            const m = matMeta[tk];
            return m ? `<span class="nw-mat-pill ${m.cls}">${m.txt}</span>` : '';
        }).join('');

        return `
            <article class="nw-card sig-${esc(sigCls)}${isWatchHit ? ' watch-hit' : ''}${isRead ? ' is-read' : ''}" data-nw-card-id="${esc(item.id)}">
                <div class="nw-card-meta">
                    <span class="nw-time">${esc(formatRelativeTime(item.publishedTs, item.publishedAt))}</span>
                    <span class="nw-mkt-badge ${mktCls}">${mktLabel}</span>
                    <span class="nw-sig-badge ${esc(sigCls)}">${esc(item.badge || '실시간 속보')}</span>
                    ${matPillsHtml}
                    ${isNew ? '<span class="nw-new-badge">NEW</span>' : ''}
                    ${isPortfolioHit ? '<span class="nw-portfolio-badge" title="내 워치리스트·포트폴리오 X-Ray·트레이더 룸 관심종목 자동 연동 매칭">💼 내 보유/관심</span>' : ''}
                    ${isManualWatchHit ? '<span class="nw-watch-badge">⭐ 내 관심</span>' : ''}
                    ${isRead ? '<span class="nw-read-badge">읽음</span>' : ''}
                    ${dupes.length ? `<button type="button" class="nw-dupe-pill${isClusterOpen ? ' open' : ''}" data-nw-expand-cluster="${esc(item.id)}" title="유사·중복 보도 펼쳐보기">+${dupes.length} 유사 보도 ${isClusterOpen ? '▴' : '▾'}</button>` : ''}
                    <span class="nw-source">${esc(item.source || '')}</span>
                </div>
                <h3 class="nw-headline">
                    ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-nw-read-id="${esc(item.id)}">${highlightTextSafe(item.title)}</a>` : highlightTextSafe(item.title)}
                </h3>
                ${item.titleOrig ? `<p class="nw-orig-title">${highlightTextSafe(item.titleOrig)}</p>` : ''}
                ${item.summary ? `<p class="nw-excerpt">${highlightTextSafe(item.summary)}</p>` : ''}
                <div class="nw-card-footer">
                    <div class="nw-tickers">${tickersHtml}</div>
                    <div class="nw-actions">
                        ${item.tickers && item.tickers.length ? `
                            <button type="button" class="nw-bm-btn" data-nw-ks-code="${esc(item.tickers[0].code)}" data-nw-ks-name="${esc(item.tickers[0].name || item.tickers[0].code)}" title="종목 투자 논리·킬스위치 모달 열기">🛡️ 킬스위치</button>
                            <button type="button" class="nw-bm-btn" data-nw-calc-code="${esc(item.tickers[0].code)}" data-nw-calc-name="${esc(item.tickers[0].name || item.tickers[0].code)}" data-nw-calc-mkt="${esc(item.tickers[0].market || item.market || 'KR')}" title="이 종목으로 리스크 계산기 열기">📐 계산기</button>
                            <button type="button" class="nw-bm-btn" data-nw-plan-id="${esc(item.id)}" title="이 속보·공시 요약을 트레이더 룸 매매 시나리오에 첨부">📌 시나리오</button>
                        ` : ''}
                        ${state.activeTab === 'saved' && item.tickers && item.tickers.length ? `
                            <button type="button" class="nw-memo-clip-btn" data-nw-add-memo="${esc(item.id)}" title="이 속보의 날짜와 제목 요약을 해당 종목 로컬 메모에 1줄 추가">
                                📝 종목 메모에 추가
                            </button>
                        ` : ''}
                        <button type="button" class="nw-bm-btn" data-nw-pin-check="${esc(item.id)}" title="이 속보·공시를 트레이더 룸 매매 체크리스트에 고정">📌 체크리스트</button>
                        <button type="button" class="nw-bm-btn${isBookmarked ? ' active' : ''}" data-nw-bookmark="${esc(item.id)}" title="${isBookmarked ? '저장함에서 해제' : '저장함에 보관 (로컬 저장)'}" aria-label="북마크">
                            ${isBookmarked ? '★ 저장됨' : '☆ 저장'}
                        </button>
                        <button type="button" class="nw-ai-btn${aiState && aiState.open ? ' open' : ''}" data-nw-ai="${esc(item.id)}">
                            🤖 ${aiState && aiState.open ? '요약 닫기' : 'AI 3줄 요약'}
                        </button>
                        ${url ? `<a class="nw-ext-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-nw-read-id="${esc(item.id)}">원문 ↗</a>` : ''}
                    </div>
                </div>
                ${clusterHtml}
                ${aiBoxHtml}
            </article>
        `;
    }

    function updateCountersAndHotBar() {
        const root = document.getElementById('news-wire-container');
        if (!root) return;
        const krNewsCnt = state.items.filter((x) => x.market === 'KR' && x.kind === 'news').length;
        const usNewsCnt = state.items.filter((x) => x.market === 'US' && x.kind === 'news').length;
        const dartCnt = state.items.filter((x) => x.kind === 'dart').length;
        const sec8kCnt = state.items.filter((x) => x.kind === 'sec_8k').length;
        const secF4Cnt = state.items.filter((x) => x.kind === 'sec_form4').length;
        const secF4BuyCnt = state.items.filter((x) => x.kind === 'sec_form4' && x.insiderMeta && x.insiderMeta.action === 'BUY').length;
        const discCnt = dartCnt + sec8kCnt + secF4Cnt;
        const highCnt = state.items.filter((x) => x.importance === 'high').length;
        const synced = state.autoSyncHoldings ? getSyncedPortfolioTerms() : { codes: new Set(), krNames: new Set() };
        const hasWatchSource = state.watchTerms.length > 0 || (state.autoSyncHoldings && (synced.codes.size > 0 || synced.krNames.size > 0));
        const watchCnt = hasWatchSource ? state.items.filter((it) => matchesWatchlist(it, synced)).length : 0;

        const statVals = root.querySelectorAll('.nw-stats-grid .nw-stat-val');
        const statsArr = [`${state.items.length}건`, `${highCnt}건`, `${krNewsCnt}건`, `${usNewsCnt}건`, `${discCnt}건`];
        statVals.forEach((el, i) => { if (statsArr[i] !== undefined) el.textContent = statsArr[i]; });

        const tabCounts = { all: state.items.length, kr: krNewsCnt, us: usNewsCnt, disc: discCnt, watch: watchCnt, saved: state.bookmarks.length };
        root.querySelectorAll('.nw-tabs [data-nw-tab]').forEach((btn) => {
            const t = btn.getAttribute('data-nw-tab');
            const cntEl = btn.querySelector('.nw-tab-cnt');
            if (cntEl && tabCounts[t] !== undefined) cntEl.textContent = String(tabCounts[t]);
        });

        const subMap = {
            all: `전체 공시 (${discCnt})`,
            dart: `🇰🇷 국내 DART (${dartCnt})`,
            sec_8k: `🇺🇸 SEC 8-K 주요공시 (${sec8kCnt})`,
            sec_form4: `🇺🇸 SEC Form 4 내부자 (${secF4Cnt})`,
            sec_form4_buy: `🟢 내부자 직접매수만 (${secF4BuyCnt})`
        };
        root.querySelectorAll('.nw-subfilters [data-nw-disc]').forEach((btn) => {
            const k = btn.getAttribute('data-nw-disc');
            if (subMap[k]) btn.textContent = subMap[k];
        });

        const unreadCntNow = state.items.filter((x) => !state.readIdSet.has(x.id)).length;
        const unreadBtnEl = root.querySelector('#nw-btn-unread');
        if (unreadBtnEl) unreadBtnEl.textContent = `👁️ 미열람만 (${unreadCntNow})`;

        // [v229 P0-1] Keep materiality pill counts live-synced with active tab, search & filters
        const matCountsNow = computeMaterialityCounts();
        const matLabels = {
            earnings: `💰 실적·수주 (${matCountsNow.earnings})`,
            dilution: `⚠️ 유증·CB·감자 (${matCountsNow.dilution})`,
            shareholder: `🏛️ 자사주·배당 (${matCountsNow.shareholder})`,
            insider: `👤 내부자 Form 4 (${matCountsNow.insider})`,
        };
        root.querySelectorAll('#nw-mat-filter-bar [data-nw-mat]').forEach((btn) => {
            const k = btn.getAttribute('data-nw-mat');
            if (k && matLabels[k]) {
                btn.textContent = matLabels[k];
                btn.style.opacity = (matCountsNow[k] === 0 && state.materialityFilter !== k) ? '0.52' : '';
            }
        });

        const hotBar = root.querySelector('.nw-hot-bar');
        if (hotBar) {
            const hotTickers = computeHotTickers();
            hotBar.innerHTML = `
                <span class="nw-hot-label">🔥 최다 언급</span>
                ${hotTickers.map((ht) => {
                    const label = ht.market === 'KR' ? ht.name : `$${ht.code}`;
                    const qVal = ht.market === 'KR' ? ht.name : ht.code;
                    const isAct = (state.searchQuery || '').trim().toLowerCase() === qVal.toLowerCase();
                    return `<button type="button" class="nw-hot-chip${isAct ? ' active' : ''}" data-nw-hot="${esc(qVal)}">${esc(label)} <span class="nw-hot-cnt">${ht.count}</span></button>`;
                }).join('')}
                ${state.searchQuery ? `<button type="button" class="nw-hot-clear" id="nw-hot-clear">필터 해제 ×</button>` : ''}
            `;
        }
    }

    function renderFeedOnly() {
        const listEl = document.getElementById('nw-feed-list');
        if (!listEl) return;

        if (state.loading && !state.items.length) {
            listEl.innerHTML = `<div class="nw-empty">⚡ 실시간 국내·미국 속보 및 DART·SEC 공시를 불러오는 중입니다...</div>`;
            return;
        }

        const filtered = getFilteredItems();
        const syncedForRender = state.autoSyncHoldings ? getSyncedPortfolioTerms() : { codes: new Set(), krNames: new Set() };
        if (!filtered.length) {
            let msg = '선택한 필터 조건에 일치하는 속보·공시가 없습니다.';
            const hasWatchSource = state.watchTerms.length > 0 || (state.autoSyncHoldings && (syncedForRender.codes.size > 0 || syncedForRender.krNames.size > 0));
            if (state.activeTab === 'watch' && !hasWatchSource) {
                msg = '상단 "내 관심 종목·키워드"에 종목명이나 키워드(예: 삼성전자, NVDA, FOMC)를 추가하거나 워치리스트·포트폴리오를 등록하면 맞춤 속보만 모아볼 수 있습니다.';
            } else if (state.activeTab === 'saved' && !state.bookmarks.length) {
                msg = '저장된 속보가 없습니다. 각 뉴스 카드 우측 하단의 "☆ 저장" 버튼을 눌러 보관해 보세요. (브라우저 로컬 저장 · 최대 80건)';
            }
            listEl.innerHTML = `<div class="nw-empty">${esc(msg)}</div>`;
            return;
        }

        const clustered = clusterDuplicateItems(filtered);
        state._lastClusters = clustered;
        const visible = clustered.slice(0, state.visibleLimit);
        const savedExportBar = (state.activeTab === 'saved' && filtered.length > 0) ? `
            <div class="nw-saved-bar">
                <span>⭐ 저장된 리서치 클립 <b>${filtered.length}건</b> (Zero-PII 로컬 보관)</span>
                <button type="button" class="nw-ctrl-btn primary" id="nw-btn-export-saved-md">📋 마크다운 리서치 복사</button>
            </div>
        ` : '';
        const notesMapForFeed = getStockNotesMap();
        let htmlStr = savedExportBar + visible.map((en) => renderCardHtml(en, syncedForRender, notesMapForFeed)).join('');
        if (clustered.length > visible.length) {
            htmlStr += `
                <div class="nw-load-more-wrap">
                    <button type="button" class="nw-ctrl-btn" id="nw-btn-load-more">
                        더 보기 (+40건 · 남은 ${clustered.length - visible.length}건)
                    </button>
                </div>
            `;
        }
        listEl.innerHTML = htmlStr;
        // [v179 U-11] Preserve visual keyboard triage focus outline across bookmark/AI/read re-renders
        if (state.focusedIdx >= 0) {
            const cards = Array.from(listEl.querySelectorAll('.nw-card'));
            if (cards.length) {
                const clamped = Math.max(0, Math.min(cards.length - 1, state.focusedIdx));
                state.focusedIdx = clamped;
                cards.forEach((c, i) => {
                    c.classList.toggle('is-kbd-focus', i === clamped);
                    c.style.outline = i === clamped ? '2px solid #38bdf8' : '';
                });
            } else {
                state.focusedIdx = -1;
            }
        }
    }

    function computeHotTickers() {
        const counts = new Map();
        state.items.forEach((it) => {
            (it.tickers || []).forEach((t) => {
                const key = `${t.market}:${t.code}`;
                const prev = counts.get(key);
                if (prev) prev.count += 1;
                else counts.set(key, { code: t.code, name: t.name, market: t.market, count: 1 });
            });
        });
        return Array.from(counts.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);
    }

    function render() {
        const root = document.getElementById('news-wire-container');
        if (!root) return;

        const krNewsCnt = state.items.filter((x) => x.market === 'KR' && x.kind === 'news').length;
        const usNewsCnt = state.items.filter((x) => x.market === 'US' && x.kind === 'news').length;
        const dartCnt = state.items.filter((x) => x.kind === 'dart').length;
        const secCnt = state.items.filter((x) => x.kind === 'sec_8k' || x.kind === 'sec_form4').length;
        const discCnt = dartCnt + secCnt;
        const highCnt = state.items.filter((x) => x.importance === 'high').length;
        const syncedPortfolio = getSyncedPortfolioTerms();
        const syncedTotalCnt = syncedPortfolio.totalCount;
        const hasWatchSource = state.watchTerms.length > 0 || (state.autoSyncHoldings && (syncedPortfolio.codes.size > 0 || syncedPortfolio.krNames.size > 0));
        const watchCnt = hasWatchSource ? state.items.filter((it) => matchesWatchlist(it, syncedPortfolio)).length : 0;
        const hotTickers = computeHotTickers();

        const unusedPresets = PRESET_KEYWORDS.filter(
            (p) => !state.watchTerms.some((t) => t.toLowerCase() === p.toLowerCase())
        );

        root.innerHTML = `
            <div class="nw-shell">
                <section class="nw-header">
                    <div class="nw-title-wrap">
                        <div class="nw-title-row">
                            <h2 class="nw-title">⚡ 실시간 속보 · 공시 와이어</h2>
                            <span class="nw-live-pill"><span class="nw-live-dot"></span>LIVE</span>
                        </div>
                        <p class="nw-subtitle">
                            국내 속보(네이버·특징주·DART)와 미국 외신(CNBC·구글 한글번역·SEC EDGAR 8-K/Form 4)을 한 화면에서 모니터링하고 차트·브리핑으로 1클릭 이동합니다.
                        </p>
                    </div>
                    <div class="nw-header-controls">
                        <span class="nw-meta-time" id="nw-sync-status">
                            ${esc(getSyncStatusText())}
                        </span>
                        <button type="button" class="nw-ctrl-btn${state.compactMode ? ' active' : ''}" id="nw-btn-compact" title="한 화면에 더 많은 속보를 빠르게 스캔">
                            ☰ 컴팩트 ${state.compactMode ? 'ON' : 'OFF'}
                        </button>
                        <button type="button" class="nw-ctrl-btn${state.autoRefresh ? ' active' : ''}" id="nw-btn-auto">
                            🔄 자동갱신 ${state.autoRefresh ? 'ON' : 'OFF'}
                        </button>
                        <button type="button" class="nw-ctrl-btn${state.notifyEnabled ? ' active' : ''}" id="nw-btn-notify" title="관심 키워드 또는 긴급 속보 도착 시 브라우저 알림 (선택형)">
                            🔔 알림 ${state.notifyEnabled ? 'ON' : 'OFF'}
                        </button>
                        <button type="button" class="nw-ctrl-btn primary" id="nw-btn-refresh"${state.liveRefreshing ? ' disabled' : ''}>
                            ${state.liveRefreshing ? '⏳ 갱신 중...' : '↻ 지금 갱신'}
                        </button>
                    </div>
                </section>

                <section class="nw-stats-grid" aria-label="실시간 속보 요약 통계">
                    <div class="nw-stat-card">
                        <span class="nw-stat-label">전체 수신 피드</span>
                        <span class="nw-stat-val">${state.items.length}건</span>
                    </div>
                    <div class="nw-stat-card">
                        <span class="nw-stat-label">🔴 긴급 · 핵심 시그널</span>
                        <span class="nw-stat-val accent-red">${highCnt}건</span>
                    </div>
                    <div class="nw-stat-card">
                        <span class="nw-stat-label">🇰🇷 국내 속보</span>
                        <span class="nw-stat-val accent-cyan">${krNewsCnt}건</span>
                    </div>
                    <div class="nw-stat-card">
                        <span class="nw-stat-label">🇺🇸 미국 외신 (한글번역)</span>
                        <span class="nw-stat-val accent-amber">${usNewsCnt}건</span>
                    </div>
                    <div class="nw-stat-card">
                        <span class="nw-stat-label">📋 DART · SEC 공시</span>
                        <span class="nw-stat-val accent-emerald">${discCnt}건</span>
                    </div>
                </section>

                <section class="nw-watch-bar">
                    <div class="nw-watch-top">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <span class="nw-watch-title">⭐ 내 관심 종목 · 키워드 필터</span>
                            <span class="nw-watch-privacy">🔒 Zero-PII · 브라우저 로컬 저장</span>
                            <button type="button" class="nw-ctrl-btn" id="nw-btn-sync-wl" title="실시간 워치리스트·진행 중 매매 시나리오 종목을 관심 키워드로 일괄 동기화">📥 워치리스트 동기화</button>
                        </div>
                        <form class="nw-watch-form" id="nw-watch-form">
                            <input type="text" class="nw-watch-input" id="nw-watch-input" placeholder="종목명·티커·키워드 추가" maxlength="24" autocomplete="off">
                            <button type="submit" class="nw-ctrl-btn">+ 추가</button>
                        </form>
                    </div>
                    <div class="nw-watch-chips">
                        ${state.watchTerms.map((t) => `
                            <span class="nw-watch-chip">
                                ${esc(t)}
                                <button type="button" data-nw-del-watch="${esc(t)}" aria-label="${esc(t)} 삭제">×</button>
                            </span>
                        `).join('')}
                        ${unusedPresets.slice(0, 6).map((p) => `
                            <button type="button" class="nw-preset-chip" data-nw-add-preset="${esc(p)}">+ ${esc(p)}</button>
                        `).join('')}
                    </div>
                </section>

                <section class="nw-toolbar">
                    <div class="nw-tabs" role="tablist">
                        <button type="button" role="tab" aria-selected="${state.activeTab === 'all' ? 'true' : 'false'}" class="nw-tab-btn${state.activeTab === 'all' ? ' active' : ''}" data-nw-tab="all">
                            전체 <span class="nw-tab-cnt">${state.items.length}</span>
                        </button>
                        <button type="button" role="tab" aria-selected="${state.activeTab === 'kr' ? 'true' : 'false'}" class="nw-tab-btn${state.activeTab === 'kr' ? ' active' : ''}" data-nw-tab="kr">
                            🇰🇷 국내 속보 <span class="nw-tab-cnt">${krNewsCnt}</span>
                        </button>
                        <button type="button" role="tab" aria-selected="${state.activeTab === 'us' ? 'true' : 'false'}" class="nw-tab-btn${state.activeTab === 'us' ? ' active' : ''}" data-nw-tab="us">
                            🇺🇸 미국 외신 <span class="nw-tab-cnt">${usNewsCnt}</span>
                        </button>
                        <button type="button" role="tab" aria-selected="${state.activeTab === 'disc' ? 'true' : 'false'}" class="nw-tab-btn${state.activeTab === 'disc' ? ' active' : ''}" data-nw-tab="disc">
                            📋 DART·SEC 공시 <span class="nw-tab-cnt">${discCnt}</span>
                        </button>
                        <button type="button" role="tab" aria-selected="${state.activeTab === 'watch' ? 'true' : 'false'}" class="nw-tab-btn${state.activeTab === 'watch' ? ' active' : ''}" data-nw-tab="watch">
                            ⭐ 내 관심만 <span class="nw-tab-cnt">${watchCnt}</span>
                        </button>
                        <button type="button" role="tab" aria-selected="${state.activeTab === 'saved' ? 'true' : 'false'}" class="nw-tab-btn${state.activeTab === 'saved' ? ' active' : ''}" data-nw-tab="saved">
                            ⭐ 저장함 <span class="nw-tab-cnt">${state.bookmarks.length}</span>
                        </button>
                    </div>
                    <div class="nw-toolbar-right">
                        <button type="button" class="nw-ctrl-btn nw-auto-sync-btn${state.autoSyncHoldings ? ' active' : ''}" id="nw-btn-auto-sync" title="워치리스트·포트폴리오 X-Ray·트레이더 룸 관심종목을 속보·공시와 자동 연동">
                            🔗 내 보유·관심 자동 연동${syncedTotalCnt > 0 ? ` (${syncedTotalCnt})` : ''}
                        </button>
                        <button type="button" class="nw-ctrl-btn${state.dedupeEnabled ? ' active' : ''}" id="nw-btn-dedupe" title="6시간 내 유사 헤드라인 자동 묶기">
                            🧩 중복묶기 ${state.dedupeEnabled ? 'ON' : 'OFF'}
                        </button>
                        <button type="button" class="nw-ctrl-btn${state.highOnly ? ' active' : ''}" id="nw-btn-high">
                            🔴 긴급·핵심만
                        </button>
                        <button type="button" class="nw-ctrl-btn${state.unreadOnly ? ' active' : ''}" id="nw-btn-unread" title="아직 읽지 않은 미열람 속보·공시만 표시">
                            👁️ 미열람만 (${state.items.filter((x) => !state.readIdSet.has(x.id)).length})
                        </button>
                        <button type="button" class="nw-ctrl-btn" id="nw-btn-mark-all-read" title="현재 수신된 모든 속보·공시를 읽음으로 일괄 처리">
                            ✓ 모두 읽음
                        </button>
                        <div class="nw-search-wrap">
                            <input type="search" class="nw-search-input" id="nw-search-input"
                                value="${esc(state.searchQuery)}"
                                placeholder="종목명, 티커, 키워드 검색..." autocomplete="off">
                        </div>
                    </div>
                </section>

                ${(() => {
                    // [v226 U4 / v229 P0-1] Real-time materiality tag counts unified with getFilteredItems() (fixes savedIdSet crash)
                    const matCounts = computeMaterialityCounts();
                    const dim = (k) => (matCounts[k] === 0 && state.materialityFilter !== k) ? ' style="opacity:0.52;"' : '';
                    return `
                <section class="nw-mat-filter-bar" id="nw-mat-filter-bar">
                    <span class="nw-mat-filter-label">🏷️ 핵심 공시·재료 필터:</span>
                    <button type="button" class="nw-preset-chip${state.materialityFilter === 'all' ? ' active' : ''}" data-nw-mat="all">전체</button>
                    <button type="button" class="nw-preset-chip${state.materialityFilter === 'earnings' ? ' active' : ''}" data-nw-mat="earnings"${dim('earnings')}>💰 실적·수주 (${matCounts.earnings})</button>
                    <button type="button" class="nw-preset-chip${state.materialityFilter === 'dilution' ? ' active' : ''}" data-nw-mat="dilution"${dim('dilution')}>⚠️ 유증·CB·감자 (${matCounts.dilution})</button>
                    <button type="button" class="nw-preset-chip${state.materialityFilter === 'shareholder' ? ' active' : ''}" data-nw-mat="shareholder"${dim('shareholder')}>🏛️ 자사주·배당 (${matCounts.shareholder})</button>
                    <button type="button" class="nw-preset-chip${state.materialityFilter === 'insider' ? ' active' : ''}" data-nw-mat="insider"${dim('insider')}>👤 내부자 Form 4 (${matCounts.insider})</button>
                    <span class="nw-kbd-hint" style="margin-left:auto; font-size:11px; color:var(--text-muted); opacity:0.85;" title="키보드 트리아지 단축키">⌨️ J/K 이동 · M 읽음 · S 저장 · A AI요약 · O 원문 · / 검색</span>
                </section>`;
                })()}

                ${state.activeTab === 'disc' ? `
                    <div class="nw-subfilters">
                        <button type="button" class="nw-sub-btn${state.discSub === 'all' ? ' active' : ''}" data-nw-disc="all">전체 공시 (${discCnt})</button>
                        <button type="button" class="nw-sub-btn${state.discSub === 'dart' ? ' active' : ''}" data-nw-disc="dart">🇰🇷 국내 DART (${dartCnt})</button>
                        <button type="button" class="nw-sub-btn${state.discSub === 'sec_8k' ? ' active' : ''}" data-nw-disc="sec_8k">🇺🇸 SEC 8-K 주요공시 (${state.items.filter((x) => x.kind === 'sec_8k').length})</button>
                        <button type="button" class="nw-sub-btn${state.discSub === 'sec_form4' ? ' active' : ''}" data-nw-disc="sec_form4">🇺🇸 SEC Form 4 내부자 (${state.items.filter((x) => x.kind === 'sec_form4').length})</button>
                        <button type="button" class="nw-sub-btn${state.discSub === 'sec_form4_buy' ? ' active' : ''}" data-nw-disc="sec_form4_buy">🟢 내부자 직접매수만 (${state.items.filter((x) => x.kind === 'sec_form4' && x.insiderMeta && x.insiderMeta.action === 'BUY').length})</button>
                    </div>
                ` : ''}

                ${state.activeTab === 'watch' ? (() => {
                    // [v241 UP241-09] 0-LLM Daily Research Digest for My Holdings/Watchlist + 1-click Trader Memo copy
                    const watchItems = getFilteredItems().slice(0, 12);
                    const gEarn = [], gDil = [], gSh = [], gIns = [];
                    watchItems.forEach((it) => {
                        const tags = classifyMaterialityTags(it);
                        if (tags.includes('earnings')) gEarn.push(it);
                        if (tags.includes('dilution')) gDil.push(it);
                        if (tags.includes('shareholder')) gSh.push(it);
                        if (tags.includes('insider')) gIns.push(it);
                    });
                    return `
                        <div class="nw-subfilters" id="nw-watch-digest-bar" style="justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 12px;">
                            <span style="font-size:12px;font-weight:800;">📝 내 관심종목 데일리 다이제스트: <span style="font-weight:600;">💰실적 ${gEarn.length} · ⚠️유증/CB ${gDil.length} · 🏛️자사주 ${gSh.length} · 👤내부자 ${gIns.length}</span></span>
                            <button type="button" class="nw-sub-btn" id="nw-watch-digest-copy" style="font-weight:800;" title="관심종목 핵심 속보·공시 요약을 트레이더 룸 시황 메모와 클립보드에 1클릭 복사">📝 트레이더 메모로 복사</button>
                        </div>
                    `;
                })() : ''}

                ${state.activeTab === 'saved' ? (() => {
                    const tkCounts = new Map();
                    (state.bookmarks || []).forEach((b) => {
                        (b.tickers || []).forEach((t) => {
                            if (!t || !t.code) return;
                            const codeU = String(t.code).toUpperCase();
                            const cur = tkCounts.get(codeU) || { code: codeU, name: t.name || codeU, cnt: 0 };
                            cur.cnt += 1;
                            tkCounts.set(codeU, cur);
                        });
                    });
                    const topSavedTks = Array.from(tkCounts.values()).sort((a, b) => b.cnt - a.cnt).slice(0, 12);
                    const curTk = state.savedTickerFilter || 'all';
                    return `
                        <div class="nw-subfilters" id="nw-saved-ticker-bar">
                            <span style="font-size:11.5px; font-weight:800; color:var(--text-muted); margin-right:4px;">⭐ 저장함 종목 필터:</span>
                            <button type="button" class="nw-sub-btn${curTk === 'all' ? ' active' : ''}" data-nw-saved-tk="all">전체 (${state.bookmarks.length})</button>
                            ${topSavedTks.map((tk) => `<button type="button" class="nw-sub-btn${curTk === tk.code ? ' active' : ''}" data-nw-saved-tk="${esc(tk.code)}">${esc(tk.name)} (${tk.cnt})</button>`).join('')}
                            ${state.bookmarks.length ? `<button type="button" class="nw-sub-btn" id="nw-saved-to-trader-note" style="margin-left:auto; font-weight:800;" title="현재 필터된 저장 속보를 트레이더 룸 시황 메모에 1클릭 첨부">📝 트레이더 메모 첨부</button>` : ''}
                        </div>
                    `;
                })() : ''}

                ${hotTickers.length ? `
                    <div class="nw-hot-bar" aria-label="실시간 최다 언급 종목">
                        <span class="nw-hot-label">🔥 최다 언급</span>
                        ${hotTickers.map((ht) => {
                            const label = ht.market === 'KR' ? ht.name : `$${ht.code}`;
                            const qVal = ht.market === 'KR' ? ht.name : ht.code;
                            const isAct = (state.searchQuery || '').trim().toLowerCase() === qVal.toLowerCase();
                            return `<button type="button" class="nw-hot-chip${isAct ? ' active' : ''}" data-nw-hot="${esc(qVal)}">${esc(label)} <span class="nw-hot-cnt">${ht.count}</span></button>`;
                        }).join('')}
                        ${state.searchQuery ? `<button type="button" class="nw-hot-clear" id="nw-hot-clear">필터 해제 ×</button>` : ''}
                    </div>
                ` : ''}

                <section class="nw-feed-list${state.compactMode ? ' nw-compact' : ''}" id="nw-feed-list"></section>

                <div class="nw-footer-note">
                    출처: 네이버 금융·구글 뉴스·CNBC·금융감독원 OpenDART·미국 SEC EDGAR 공식 공개 데이터 | 본 서비스는 정보 제공 목적이며 특정 종목의 매수·매도 권유가 아닙니다.
                </div>
            </div>
        `;

        bindEvents(root);
        renderFeedOnly();
    }

    function bindEvents(root) {
        const compactBtn = root.querySelector('#nw-btn-compact');
        if (compactBtn) {
            compactBtn.addEventListener('click', () => {
                state.compactMode = !state.compactMode;
                savePrefs();
                render();
            });
        }

        const autoBtn = root.querySelector('#nw-btn-auto');
        if (autoBtn) {
            autoBtn.addEventListener('click', () => {
                state.autoRefresh = !state.autoRefresh;
                savePrefs();
                if (state.autoRefresh) startPolling();
                else stopPolling();
                render();
            });
        }

        const notifyBtn = root.querySelector('#nw-btn-notify');
        if (notifyBtn) notifyBtn.addEventListener('click', toggleNotifications);

        const refreshBtn = root.querySelector('#nw-btn-refresh');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                loadData({ forceRefresh: true, isPoll: false });
            });
        }

        const autoSyncBtn = root.querySelector('#nw-btn-auto-sync');
        if (autoSyncBtn) {
            autoSyncBtn.addEventListener('click', () => {
                state.autoSyncHoldings = !state.autoSyncHoldings;
                state.visibleLimit = INITIAL_VISIBLE;
                savePrefs();
                render();
            });
        }

        const dedupeBtn = root.querySelector('#nw-btn-dedupe');
        if (dedupeBtn) {
            dedupeBtn.addEventListener('click', () => {
                state.dedupeEnabled = !state.dedupeEnabled;
                state.visibleLimit = INITIAL_VISIBLE;
                savePrefs();
                render();
            });
        }

        const highBtn = root.querySelector('#nw-btn-high');
        if (highBtn) {
            highBtn.addEventListener('click', () => {
                state.highOnly = !state.highOnly;
                state.focusedIdx = -1;
                state.visibleLimit = INITIAL_VISIBLE;
                render();
            });
        }
        const unreadBtn = root.querySelector('#nw-btn-unread');
        if (unreadBtn) {
            unreadBtn.addEventListener('click', () => {
                state.unreadOnly = !state.unreadOnly;
                state.focusedIdx = -1;
                state.visibleLimit = INITIAL_VISIBLE;
                render();
            });
        }
        // [v162 U-12 / v163 NWS-01] Mark all currently loaded news/disclosures as read (sync BOTH state.readIds array & Set before save)
        const markAllReadBtn = root.querySelector('#nw-btn-mark-all-read');
        if (markAllReadBtn) {
            markAllReadBtn.addEventListener('click', () => {
                const merged = [];
                const seen = new Set();
                state.items.forEach(it => {
                    if (it && it.id && !seen.has(it.id)) { seen.add(it.id); merged.push(it.id); }
                });
                (state.readIds || []).forEach(id => {
                    if (id && !seen.has(id)) { seen.add(id); merged.push(id); }
                });
                state.readIds = merged.slice(0, MAX_READ_IDS);
                state.readIdSet = new Set(state.readIds);
                try { saveReadIds(); } catch (e) {}
                render();
            });
        }
        // [v152 U-08] Pro Terminal Keyboard Triage (j/k navigate, s bookmark, a AI summary, o open link, / search)
        if (!window._nwKeyTriageBound) {
            window._nwKeyTriageBound = true;
            window.addEventListener('keydown', (e) => {
                if (!isContainerVisible()) return;
                if (document.querySelector('#pro-cmdk-overlay.open, #stock-briefing-modal-overlay.active, .dajavata-modal-overlay.active, #dj-snap-modal-overlay, #dj-sc-popover-backdrop, #al-dynamic-modal, #pro-thesis-modal-overlay, .tvp-modal-overlay, dialog[open]')) return;
                const _legalNwM = document.getElementById('dajavata-legal-modal');
                if (_legalNwM && getComputedStyle(_legalNwM).display !== 'none') return;
                const ae = document.activeElement;
                const typing = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable));
                if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
                const cards = Array.from(document.querySelectorAll('#nw-feed-list .nw-card'));
                if (e.key === '/') {
                    const si = document.getElementById('nw-search-input');
                    if (si) { e.preventDefault(); si.focus(); }
                    return;
                }
                if (!cards.length) return;
                const setFocus = (nextIdx) => {
                    const clamped = Math.max(0, Math.min(cards.length - 1, nextIdx));
                    state.focusedIdx = clamped;
                    cards.forEach((c, i) => {
                        c.classList.toggle('is-kbd-focus', i === clamped);
                        c.style.outline = i === clamped ? '2px solid #38bdf8' : '';
                    });
                    cards[clamped].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                };
                if (e.key === 'j' || e.key === 'J') { e.preventDefault(); setFocus(state.focusedIdx + 1); return; }
                if (e.key === 'k' || e.key === 'K') { e.preventDefault(); setFocus(state.focusedIdx <= 0 ? 0 : state.focusedIdx - 1); return; }
                if (state.focusedIdx < 0 || state.focusedIdx >= cards.length) return;
                const curCard = cards[state.focusedIdx];
                if (!curCard) return;
                if (e.key === 's' || e.key === 'S') {
                    // [v153 P1-06] Query real bookmark attribute [data-nw-bookmark]
                    const sb = curCard.querySelector('[data-nw-bookmark]');
                    if (sb) { e.preventDefault(); sb.click(); }
                } else if (e.key === 'a' || e.key === 'A') {
                    const ab = curCard.querySelector('[data-nw-ai]');
                    if (ab) { e.preventDefault(); ab.click(); }
                } else if (e.key === 'm' || e.key === 'M') {
                    // [v179 U-11] Quick read-toggle & advance in unread triage mode
                    const cid = curCard.getAttribute('data-nw-card-id');
                    if (cid) {
                        e.preventDefault();
                        if (state.readIdSet.has(cid)) {
                            state.readIdSet.delete(cid);
                            state.readIds = state.readIds.filter(x => x !== cid);
                            saveReadIds();
                            curCard.classList.remove('is-read');
                            const rb = curCard.querySelector('.nw-read-badge');
                            if (rb) rb.remove();
                            const ub = document.getElementById('nw-btn-unread');
                            if (ub) ub.textContent = `👁️ 미열람만 (${state.items.filter((x) => !state.readIdSet.has(x.id)).length})`;
                        } else {
                            markItemRead(cid);
                            if (state.unreadOnly) {
                                renderFeedOnly();
                            } else if (state.focusedIdx + 1 < cards.length) {
                                setFocus(state.focusedIdx + 1);
                            }
                        }
                    }
                } else if (e.key === 'o' || e.key === 'O') {
                    const lnk = curCard.querySelector('a[href^="http"]');
                    if (lnk) {
                        e.preventDefault();
                        const cid = curCard.getAttribute('data-nw-card-id');
                        if (cid) markItemRead(cid);
                        window.open(lnk.href, '_blank', 'noopener');
                    }
                }
            });
        }

        const watchForm = root.querySelector('#nw-watch-form');
        const watchInput = root.querySelector('#nw-watch-input');
        if (watchForm && watchInput) {
            watchForm.addEventListener('submit', (e) => {
                e.preventDefault();
                addWatchTerm(watchInput.value);
            });
        }

        const syncWlBtn = root.querySelector('#nw-btn-sync-wl');
        if (syncWlBtn) {
            syncWlBtn.addEventListener('click', () => {
                const synced = getSyncedPortfolioTerms();
                const terms = Array.isArray(synced.displayTerms) ? synced.displayTerms : [];
                let added = 0;
                terms.forEach(t => {
                    const clean = String(t || '').trim().slice(0, 24);
                    if (clean && !state.watchTerms.some(x => x.toLowerCase() === clean.toLowerCase()) && state.watchTerms.length < MAX_WATCH_TERMS) {
                        state.watchTerms.push(clean);
                        added++;
                    }
                });
                if (added > 0) {
                    saveWatchTerms();
                    render();
                } else {
                    alert('새로 동기화할 워치리스트/포트폴리오/시나리오 종목이 없거나 이미 모두 등록되어 있습니다.');
                }
            });
        }

        const searchInput = root.querySelector('#nw-search-input');
        if (searchInput) {
            searchInput.addEventListener('compositionstart', () => { state.imeComposing = true; });
            searchInput.addEventListener('compositionend', () => {
                state.imeComposing = false;
                state.searchQuery = searchInput.value;
                state.visibleLimit = INITIAL_VISIBLE;
                renderFeedOnly();
                updateCountersAndHotBar();
            });
            searchInput.addEventListener('input', () => {
                if (state.imeComposing) return;
                state.searchQuery = searchInput.value;
                state.visibleLimit = INITIAL_VISIBLE;
                renderFeedOnly();
                updateCountersAndHotBar();
            });
        }

        // Delegated clicks inside root
        root.onclick = (e) => {
            const tabBtn = e.target.closest('[data-nw-tab]');
            if (tabBtn) {
                const nextTab = tabBtn.getAttribute('data-nw-tab') || 'all';
                if (nextTab === state.activeTab) return;
                state.activeTab = nextTab;
                if (nextTab !== 'saved') state.savedTickerFilter = 'all';
                state.visibleLimit = INITIAL_VISIBLE;
                state.focusedIdx = -1;
                try {
                    const url = new URL(window.location.href);
                    const curView = url.searchParams.get('view');
                    if (curView === 'news-wire' || curView === 'news') {
                        url.searchParams.set('tab', state.activeTab);
                        window.history.pushState({ view: 'news-wire', tab: state.activeTab }, '', url.pathname + url.search);
                    }
                } catch (err) {}
                render();
                return;
            }
            const matBtn = e.target.closest('[data-nw-mat]');
            if (matBtn) {
                state.materialityFilter = matBtn.getAttribute('data-nw-mat') || 'all';
                state.visibleLimit = INITIAL_VISIBLE;
                state.focusedIdx = -1;
                render();
                return;
            }
            // [v166 U-10a] Saved tab ticker filter & 1-click Trader Room sessionNotes export
            const savedTkBtn = e.target.closest('[data-nw-saved-tk]');
            if (savedTkBtn) {
                state.savedTickerFilter = savedTkBtn.getAttribute('data-nw-saved-tk') || 'all';
                state.visibleLimit = INITIAL_VISIBLE;
                state.focusedIdx = -1;
                render();
                return;
            }
            const watchDigestBtn = e.target.closest('#nw-watch-digest-copy');
            if (watchDigestBtn) {
                try {
                    const matched = getFilteredItems().slice(0, 10);
                    const kstDay = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                    const lines = [`[DAJAVATA 내 관심종목 리서치 다이제스트 · ${kstDay}]`];
                    if (matched.length) {
                        matched.forEach((it) => lines.push(`• [${it.source || it.market || '속보'}] ${it.title}`));
                    } else {
                        lines.push('• 당일 매칭된 핵심 속보·공시 없음');
                    }
                    const block = lines.join('\n');
                    const DB_KEY = 'dajavata_trader_db_v1';
                    const raw = localStorage.getItem(DB_KEY);
                    const db = raw ? JSON.parse(raw) : { sessionNotes: '' };
                    const prev = String(db.sessionNotes || '').trim();
                    if (!prev.includes(block)) {
                        db.sessionNotes = prev ? `${block}\n\n${prev}` : block;
                        localStorage.setItem(DB_KEY, JSON.stringify(db));
                        window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated', { detail: { source: 'news-digest' } }));
                    }
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        navigator.clipboard.writeText(block).catch(() => {});
                    }
                    watchDigestBtn.textContent = '✅ 메모 저장·복사됨';
                    setTimeout(() => { watchDigestBtn.textContent = '📝 트레이더 메모로 복사'; }, 2000);
                } catch (err) {
                    watchDigestBtn.textContent = '⚠️ 저장 실패';
                    setTimeout(() => { watchDigestBtn.textContent = '📝 트레이더 메모로 복사'; }, 2000);
                }
                return;
            }
            const savedToNoteBtn = e.target.closest('#nw-saved-to-trader-note');
            if (savedToNoteBtn) {
                try {
                    const filteredSaved = getFilteredItems().slice(0, 8);
                    if (!filteredSaved.length) {
                        savedToNoteBtn.textContent = '⚠️ 첨부할 저장 항목 없음';
                        setTimeout(() => { savedToNoteBtn.textContent = '📝 트레이더 메모 첨부'; }, 2000);
                        return;
                    }
                    const DB_KEY = 'dajavata_trader_db_v1';
                    const raw = localStorage.getItem(DB_KEY);
                    const db = raw ? JSON.parse(raw) : { sessionNotes: '' };
                    const kstDay = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                    const tagLabel = (state.savedTickerFilter && state.savedTickerFilter !== 'all') ? ` · ${state.savedTickerFilter}` : '';
                    const hdr = `[DAJAVATA 저장 속보·공시 · ${kstDay}${tagLabel}]`;
                    const body = filteredSaved.map((it) => `• [${it.source || it.market || '속보'}] ${it.title}`).join('\n');
                    const block = `${hdr}\n${body}`;
                    const prev = String(db.sessionNotes || '').trim();
                    if (!prev.includes(block)) {
                        db.sessionNotes = prev ? `${block}\n\n${prev}` : block;
                        localStorage.setItem(DB_KEY, JSON.stringify(db));
                        try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated')); } catch (ev2) {}
                    }
                    savedToNoteBtn.textContent = `✅ ${filteredSaved.length}건 메모 첨부됨`;
                    setTimeout(() => { savedToNoteBtn.textContent = '📝 트레이더 메모 첨부'; }, 2200);
                } catch (err) {
                    savedToNoteBtn.textContent = '⚠️ 첨부 실패';
                    setTimeout(() => { savedToNoteBtn.textContent = '📝 트레이더 메모 첨부'; }, 2000);
                }
                return;
            }
            const pinCheckBtn = e.target.closest('[data-nw-pin-check]');
            if (pinCheckBtn) {
                const nid = pinCheckBtn.getAttribute('data-nw-pin-check');
                const found = (state.items || []).find(x => String(x.id) === String(nid))
                    || (state.bookmarks || []).find(x => String(x.id) === String(nid));
                if (found) {
                    try {
                        const DB_KEY = 'dajavata_trader_db_v1';
                        const raw = localStorage.getItem(DB_KEY);
                        const db = raw ? JSON.parse(raw) : { profile: {}, plans: [], journal: [], skipLogs: [], focusList: [] };
                        if (!Array.isArray(db.focusList)) db.focusList = [];
                        const kstDay = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                        const txt = `[속보 체크 · ${kstDay}] ${found.title}`;
                        if (!db.focusList.some(f => f && String(f.text || '') === txt)) {
                            db.focusList.unshift({ id: `nw-pin-${Date.now()}`, text: txt, done: false, createdAt: Date.now() });
                            localStorage.setItem(DB_KEY, JSON.stringify(db));
                            try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated')); } catch (ev2) {}
                        }
                        pinCheckBtn.textContent = '✓ 체크고정';
                        setTimeout(() => { if (pinCheckBtn) pinCheckBtn.textContent = '📌 체크리스트'; }, 2000);
                    } catch (err) {}
                }
                return;
            }

            const ksBtn = e.target.closest('[data-nw-ks-code]');
            if (ksBtn) {
                const c = ksBtn.getAttribute('data-nw-ks-code');
                const n = ksBtn.getAttribute('data-nw-ks-name') || c;
                if (c && window.DajavataPro && typeof window.DajavataPro.openThesisModal === 'function') {
                    window.DajavataPro.openThesisModal(c, n);
                } else if (c && typeof window.openStockBriefingModal === 'function') {
                    window.openStockBriefingModal({ code: c, name: n });
                }
                return;
            }
            const calcBtn = e.target.closest('[data-nw-calc-code]');
            if (calcBtn) {
                const c = calcBtn.getAttribute('data-nw-calc-code');
                const n = calcBtn.getAttribute('data-nw-calc-name') || c;
                const m = calcBtn.getAttribute('data-nw-calc-mkt') || 'KR';
                if (c && window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                    window.TraderRoom.navigate('trader-calc', { code: c, stockName: n, assetType: m === 'US' ? 'us' : 'krx' });
                }
                return;
            }
            const planBtn = e.target.closest('[data-nw-plan-id]');
            if (planBtn) {
                const pid = planBtn.getAttribute('data-nw-plan-id');
                const found = state.items.find(x => String(x.id) === String(pid)) || (state.bookmarks || []).find(x => String(x.id) === String(pid));
                if (found) {
                    try {
                        const DB_KEY = 'dajavata_trader_db_v1';
                        const raw = localStorage.getItem(DB_KEY);
                        const db = raw ? JSON.parse(raw) : { profile: {}, plans: [], journal: [], skipLogs: [], focusList: [] };
                        if (!Array.isArray(db.plans)) db.plans = [];
                        const tk = (found.tickers && found.tickers[0]) || { code: '', name: found.source || '속보' };
                        const kstDay = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                        const existing = db.plans.find(p => p && !p.isSample && String(p.stockCode || '').toUpperCase() === String(tk.code || '').toUpperCase());
                        const snippet = `[${kstDay} ${found.badge || '속보'}] ${found.title}`;
                        if (existing) {
                            // [v163 NWS-02] Append to real TraderRoom plan.thesis field (preserving existing thesis)
                            const prevTh = String(existing.thesis || existing.catalyst || '').trim();
                            if (!prevTh.includes(found.title)) {
                                existing.thesis = prevTh ? `${prevTh}\n${snippet}` : snippet;
                            }
                            existing.catalyst = existing.thesis;
                        } else {
                            db.plans.unshift({
                                id: 'plan-nw-' + Date.now(),
                                date: kstDay,
                                stockName: tk.name || tk.code,
                                stockCode: tk.code || '',
                                market: tk.market || found.market || 'KR',
                                setup: '공시·속보 모멘텀',
                                status: '초안',
                                thesis: found.summary ? `${snippet}\n${found.summary}` : snippet,
                                catalyst: snippet,
                                notes: found.summary || ''
                            });
                        }
                        localStorage.setItem(DB_KEY, JSON.stringify(db));
                        try { window.dispatchEvent(new CustomEvent('dajavata:trader-db-updated')); } catch (ev) {}
                        try { window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated')); } catch (ev) {}
                        planBtn.textContent = '✅ 시나리오 첨부됨';
                        planBtn.disabled = true;
                    } catch (err) {}
                }
                return;
            }
            const discBtn = e.target.closest('[data-nw-disc]');
            if (discBtn) {
                state.discSub = discBtn.getAttribute('data-nw-disc') || 'all';
                state.visibleLimit = INITIAL_VISIBLE;
                render();
                return;
            }
            const delWatch = e.target.closest('[data-nw-del-watch]');
            if (delWatch) {
                removeWatchTerm(delWatch.getAttribute('data-nw-del-watch'));
                return;
            }
            const presetBtn = e.target.closest('[data-nw-add-preset]');
            if (presetBtn) {
                addWatchTerm(presetBtn.getAttribute('data-nw-add-preset'));
                return;
            }
            const tkBtn = e.target.closest('[data-nw-ticker]');
            if (tkBtn) {
                openTickerTarget(
                    tkBtn.getAttribute('data-nw-ticker'),
                    tkBtn.getAttribute('data-nw-name'),
                    tkBtn.getAttribute('data-nw-mkt'),
                    tkBtn.getAttribute('data-nw-mode')
                );
                return;
            }
            const notePillBtn = e.target.closest('[data-nw-note-code]');
            if (notePillBtn) {
                const c = notePillBtn.getAttribute('data-nw-note-code');
                const n = notePillBtn.getAttribute('data-nw-note-name') || c;
                if (c && typeof window.openStockBriefingModal === 'function') {
                    window.openStockBriefingModal({ code: c, name: n });
                } else if (c && typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(c, n);
                }
                return;
            }
            const addMemoBtn = e.target.closest('[data-nw-add-memo]');
            if (addMemoBtn) {
                const mid = addMemoBtn.getAttribute('data-nw-add-memo');
                const targetItem = state.bookmarks.find((x) => x.id === mid) || state.items.find((x) => x.id === mid);
                if (targetItem) {
                    const addedLabel = appendNewsClipToStockNote(targetItem);
                    if (addedLabel) {
                        addMemoBtn.textContent = `✓ ${addedLabel} 메모 반영됨`;
                        setTimeout(() => renderFeedOnly(), 900);
                    }
                }
                return;
            }
            const exportMdBtn = e.target.closest('#nw-btn-export-saved-md');
            if (exportMdBtn) {
                const list = getFilteredItems();
                if (!list.length) return;
                const todayKst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
                const lines = [`## DAJAVATA 저장 속보·공시 리서치 클립 (${todayKst} · ${list.length}건)`, ''];
                list.forEach((it) => {
                    const dt = it.publishedAt || '';
                    const tks = (it.tickers || []).map((t) => (t.market === 'KR' ? `${t.name}(${t.code})` : `$${t.code}`)).join(', ');
                    const tkStr = tks ? ` [${tks}]` : '';
                    const u = safeHttpUrl(it.url);
                    const titleMd = u ? `[${it.title}](${u})` : it.title;
                    lines.push(`- **${dt || '최신'}** (${it.source || it.market || '속보'})${tkStr} — ${titleMd}`);
                });
                const mdText = lines.join('\n');
                const finishCopy = () => {
                    exportMdBtn.textContent = '✓ 마크다운 복사 완료!';
                    setTimeout(() => { exportMdBtn.textContent = '📋 마크다운 리서치 복사'; }, 1800);
                };
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(mdText).then(finishCopy).catch(() => {
                        try {
                            const ta = document.createElement('textarea');
                            ta.value = mdText;
                            ta.style.position = 'fixed';
                            ta.style.opacity = '0';
                            document.body.appendChild(ta);
                            ta.select();
                            document.execCommand('copy');
                            ta.remove();
                            finishCopy();
                        } catch (err) {}
                    });
                } else {
                    try {
                        const ta = document.createElement('textarea');
                        ta.value = mdText;
                        ta.style.position = 'fixed';
                        ta.style.opacity = '0';
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand('copy');
                        ta.remove();
                        finishCopy();
                    } catch (err) {}
                }
                return;
            }
            const bmBtn = e.target.closest('[data-nw-bookmark]');
            if (bmBtn) {
                toggleBookmark(bmBtn.getAttribute('data-nw-bookmark'));
                return;
            }
            const clBtn = e.target.closest('[data-nw-expand-cluster]');
            if (clBtn) {
                const cid = clBtn.getAttribute('data-nw-expand-cluster');
                if (cid) {
                    if (state.expandedClusters.has(cid)) state.expandedClusters.delete(cid);
                    else state.expandedClusters.add(cid);
                    renderFeedOnly();
                }
                return;
            }
            const readLink = e.target.closest('[data-nw-read-id]');
            if (readLink) {
                markItemRead(readLink.getAttribute('data-nw-read-id'));
                return;
            }
            const aiBtn = e.target.closest('[data-nw-ai]');
            if (aiBtn) {
                const aid = aiBtn.getAttribute('data-nw-ai');
                markItemRead(aid);
                toggleAiSummary(aid);
                return;
            }
            const hotBtn = e.target.closest('[data-nw-hot]');
            if (hotBtn) {
                const qv = hotBtn.getAttribute('data-nw-hot') || '';
                state.searchQuery = (state.searchQuery || '').trim().toLowerCase() === qv.toLowerCase() ? '' : qv;
                state.visibleLimit = INITIAL_VISIBLE;
                render();
                return;
            }
            if (e.target.closest('#nw-hot-clear')) {
                state.searchQuery = '';
                state.visibleLimit = INITIAL_VISIBLE;
                render();
                return;
            }
            if (e.target.closest('#nw-btn-load-more')) {
                state.visibleLimit += 40;
                renderFeedOnly();
            }
        };
    }

    function hideAllOtherContainers() {
        if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
        if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
        const ids = [
            'default-view-container',
            'chart-scanner-container',
            'formula-vault-container',
            'trader-workspace-container',
            'quant-hub-container',
            'community-hub-container',
            'pro-workspace-container',
            'market-note-container',
        ];
        ids.forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }

    function closeMobileSidebar() {
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebar-overlay');
        if (sb) {
            sb.classList.remove('open');
            sb.classList.remove('mobile-open');
        }
        if (ov) {
            ov.classList.remove('visible');
            ov.classList.remove('active');
        }
        if (document.body) document.body.style.overflow = '';
    }

    window.NewsWire = {
        async open(tab, pushUrl = true, initialQuery = null) {
            const validTab = (tab && ['all', 'kr', 'us', 'disc', 'watch', 'saved'].includes(tab)) ? tab : null;
            const hasInitQ = typeof initialQuery === 'string' && initialQuery.trim().length > 0;
            // Prevent duplicate initial dispatchRouteFromUrl() from resetting user's selected tab,
            // and on popstate Back/Forward switch tab immediately from cached items without network flicker.
            if (!pushUrl && !hasInitQ && isContainerVisible() && state.hasInitializedFeed) {
                if (!validTab || validTab === state.activeTab) {
                    return;
                }
                state.activeTab = validTab;
                state.visibleLimit = INITIAL_VISIBLE;
                render();
                return;
            }
            loadSavedPrefs();
            closeMobileSidebar();
            if (validTab) {
                state.activeTab = validTab;
            }
            if (hasInitQ) {
                state.searchQuery = initialQuery.trim();
                state.visibleLimit = INITIAL_VISIBLE;
            }
            hideAllOtherContainers();

            const root = document.getElementById('news-wire-container');
            if (!root) return;
            root.style.display = 'flex';
            root.scrollTop = 0;

            // Update sidebar active state
            document.querySelectorAll('.menu-group li, .menu-section li').forEach((li) => li.classList.remove('active'));
            const nwLi = document.querySelector('#home-menu-list li[data-action="news-wire"]');
            if (nwLi) nwLi.classList.add('active');

            if (pushUrl) {
                try {
                    const url = new URL(window.location.href);
                    url.search = '';
                    url.searchParams.set('view', 'news-wire');
                    url.searchParams.set('tab', state.activeTab);
                    window.history.pushState({ view: 'news-wire', tab: state.activeTab }, '', url.pathname + url.search);
                } catch (e) {}
            }

            if (typeof window.dajavataUpdateSeoMeta === 'function') {
                window.dajavataUpdateSeoMeta(
                    '실시간 속보 · 공시 와이어 (LIVE)',
                    '국내 실시간 주식 속보·특징주·DART 전자공시와 미국 외신 한글번역·SEC EDGAR(8-K/Form 4) 공시를 한곳에서 확인하세요.',
                    'https://dajavata.com/'
                );
            }

            render();
            if (!(!pushUrl && state.hasInitializedFeed && Array.isArray(state.items) && state.items.length > 0)) {
                await loadData({ forceRefresh: false, isPoll: false });
            }
            // [v216 NW1] Never leak 75s polling timer if user navigated away during initial fetch
            if (!isContainerVisible()) return;
            startPolling();
        },
        hide() {
            stopPolling();
            const root = document.getElementById('news-wire-container');
            if (root) root.style.display = 'none';
        },
        refresh() {
            return loadData({ forceRefresh: true, isPoll: false });
        },
    };

    // 워치리스트/보유종목 변경 시 자동 연동 배지 카운트 및 관심 탭 즉시 반영
    window.addEventListener('dajavata:watchlist-updated', () => {
        if (!isContainerVisible()) return;
        const synced = getSyncedPortfolioTerms();
        const autoSyncBtn = document.getElementById('nw-btn-auto-sync');
        if (autoSyncBtn) {
            autoSyncBtn.textContent = `🔗 내 보유·관심 자동 연동${synced.totalCount > 0 ? ` (${synced.totalCount})` : ''}`;
        }
        updateCountersAndHotBar();
        if (state.activeTab === 'watch' || state.autoSyncHoldings) {
            renderFeedOnly();
        }
    });

    // Vault/백업 복원 시 저장함·관심 키워드·자동 연동 카운트 즉시 리로드
    window.addEventListener('dajavata:vault-restored', () => {
        loadSavedPrefs();
        if (isContainerVisible()) render();
    });

    // Deep-link auto-open ONLY when URL explicitly requests ?view=news-wire (ZERO cost on Main Home!)
    const _bootNewsWireDeepLink = () => {
        try {
            const sp = new URLSearchParams(window.location.search);
            const v = (sp.get('view') || '').toLowerCase();
            if (v === 'news-wire' || v === 'news') {
                const tab = sp.get('tab') || 'all';
                const qParam = sp.get('q') || null;
                setTimeout(() => {
                    if (window._dajavataUserNavigated) return;
                    const curV = (new URLSearchParams(window.location.search).get('view') || '').toLowerCase();
                    if (curV !== 'news-wire' && curV !== 'news') return;
                    if (state.hasInitializedFeed || state.loading || state.liveRefreshing) return;
                    window.NewsWire.open(tab, false, qParam);
                }, 60);
            }
        } catch (e) {}
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootNewsWireDeepLink);
    } else {
        _bootNewsWireDeepLink();
    }
})();
