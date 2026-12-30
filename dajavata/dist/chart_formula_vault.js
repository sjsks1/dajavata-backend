/* ============================================================================
 * DAJAVATA Custom Formula Vault (chart_formula_vault.js) — v1.0.0
 * Local-First IndexedDB unlimited custom formula storage + 5-revision history
 * + Dependency auto-bundler + Power-user 30-active state + Vault v3 sync
 * + Curated Official Library loader (data/formula_library.json).
 * ============================================================================ */
(function () {
    'use strict';

    const IDB_NAME = 'dajavata_formula_vault_idb_v1';
    const IDB_STORE = 'formulas';
    const LS_META_KEY = 'dajavata_formula_meta_v1';
    const LS_BACKUP_KEY = 'dajavata_formula_vault_v1';
    const MAX_HISTORY_PER_ITEM = 5;

    const ACTIVE_LIMITS = {
        total: 30,
        overlay: 20,
        osc: 12,
        signal: 15,
        shading: 6,
        barcolor: 6,
        softWarn: 15
    };

    const mem = {
        ready: false,
        formulas: [],        // Array<FormulaRecord>
        activeIds: [],       // Array<string> (ordered)
        hiddenIds: [],       // Array<string> (temporarily eye-hidden)
        favorites: [],       // Array<string> (builtin:xxx or custom formula id)
        library: [],         // Official curated library items
        libraryLoaded: false,
        ui: {
            oscHeight: 165,
            syncMainRange: true,
            expandedOscId: '',
            oscHidden: false,
            chipBarExpanded: false,
            hollowCandles: false,
            showSignalLabels: true,
            legendCollapsed: false
        }
    };

    let idbPromise = null;
    let idbAvailable = false;
    const deletedBeforeInit = new Set();

    function genId(prefix = 'cf') {
        return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    }

    function cloneDeep(obj) {
        try { return JSON.parse(JSON.stringify(obj)); } catch (e) { return obj; }
    }

    function normalizeFormula(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const kind = ['indicator', 'signal', 'shading', 'barcolor', 'function'].includes(raw.kind) ? raw.kind : 'indicator';
        const now = new Date().toISOString();
        const base = {
            id: String(raw.id || genId('cf')).trim(),
            name: String(raw.name || '새 커스텀 수식').trim().slice(0, 80),
            kind,
            desc: String(raw.desc || '').slice(0, 400),
            tags: Array.isArray(raw.tags) ? raw.tags.map(t => String(t).trim()).filter(Boolean).slice(0, 8) : [],
            params: (raw.params && typeof raw.params === 'object') ? { ...raw.params } : {},
            createdAt: raw.createdAt || now,
            updatedAt: raw.updatedAt || now,
            userStyled: !!raw.userStyled,
            history: Array.isArray(raw.history) ? raw.history.slice(0, MAX_HISTORY_PER_ITEM) : []
        };
        if (kind === 'indicator') {
            base.scale = raw.scale === 'osc' ? 'osc' : 'price';
            base.baselines = Array.isArray(raw.baselines) ? raw.baselines.slice(0, 8).map(b => {
                if (typeof b === 'number' || typeof b === 'string') {
                    return { value: Number(b), color: '#64748b', dashed: true };
                }
                return {
                    value: Number(b && b.value),
                    color: String((b && b.color) || '#64748b'),
                    dashed: !b || b.dashed !== false
                };
            }).filter(b => Number.isFinite(b.value)) : [];
            const MAX_PLOTS = 20;
            const defCols = ['#38bdf8', '#f59e0b', '#a78bfa', '#10b981', '#f43f5e', '#22d3ee', '#fb923c', '#e879f9', '#4ade80', '#fb7185', '#60a5fa', '#facc15'];
            const srcPlots = Array.isArray(raw.plots) ? raw.plots : [];
            const plotCount = Math.max(1, Math.min(MAX_PLOTS, srcPlots.length || 5));
            base.plots = [];
            for (let i = 0; i < plotCount; i++) {
                const p = srcPlots[i] || {};
                const plotRec = {
                    name: String(p.name || `수식 ${i + 1}`).slice(0, 40),
                    style: ['line', 'dashed', 'dotted', 'histogram'].includes(p.style) ? p.style : 'line',
                    color: String(p.color || defCols[i % defCols.length]),
                    negColor: p.negColor ? String(p.negColor) : '',
                    width: Math.max(1, Math.min(4, Number(p.width) || 1.6)),
                    enabled: p.enabled !== false
                };
                if (Array.isArray(p.ir)) plotRec.ir = p.ir;
                if (typeof p.code === 'string' && p.code.trim()) plotRec.code = p.code;
                else if (!Array.isArray(p.ir)) plotRec.code = '';
                base.plots.push(plotRec);
            }
            const maxFillIdx = Math.max(0, plotCount - 1);
            if (raw.fill && typeof raw.fill === 'object') {
                const rawA = Number(raw.fill.plotA);
                const rawB = (raw.fill.plotB === undefined || raw.fill.plotB === null) ? Math.min(1, maxFillIdx) : Number(raw.fill.plotB);
                base.fill = {
                    enabled: !!raw.fill.enabled,
                    plotA: Math.max(0, Math.min(maxFillIdx, Number.isFinite(rawA) ? rawA : 0)),
                    plotB: Math.max(0, Math.min(maxFillIdx, Number.isFinite(rawB) ? rawB : Math.min(1, maxFillIdx))),
                    upColor: String(raw.fill.upColor || 'rgba(16,185,129,0.16)'),
                    downColor: String(raw.fill.downColor || 'rgba(244,63,94,0.16)')
                };
            } else {
                base.fill = { enabled: false, plotA: 0, plotB: Math.min(1, maxFillIdx), upColor: 'rgba(16,185,129,0.16)', downColor: 'rgba(244,63,94,0.16)' };
            }
            base.extraFills = Array.isArray(raw.extraFills)
                ? raw.extraFills.slice(0, 6).filter(ef => ef && typeof ef === 'object').map(ef => {
                    const eA = Number(ef.plotA);
                    const eB = Number(ef.plotB);
                    return {
                        plotA: Math.max(0, Math.min(maxFillIdx, Number.isFinite(eA) ? eA : 0)),
                        plotB: Math.max(0, Math.min(maxFillIdx, Number.isFinite(eB) ? eB : Math.min(1, maxFillIdx))),
                        upColor: String(ef.upColor || 'rgba(56,189,248,0.14)'),
                        downColor: String(ef.downColor || 'rgba(244,63,94,0.14)')
                    };
                })
                : [];
            if (raw.buySignalCode) base.buySignalCode = String(raw.buySignalCode);
            if (Array.isArray(raw.buySignalIr)) base.buySignalIr = raw.buySignalIr;
            if (raw.sellSignalCode) base.sellSignalCode = String(raw.sellSignalCode);
            if (Array.isArray(raw.sellSignalIr)) base.sellSignalIr = raw.sellSignalIr;
            if (raw.buyLabel) base.buyLabel = String(raw.buyLabel).slice(0, 24);
            if (raw.sellLabel) base.sellLabel = String(raw.sellLabel).slice(0, 24);
            if (raw.showSignals === false) base.showSignals = false;
            if (raw.buyColor) base.buyColor = String(raw.buyColor);
            if (raw.sellColor) base.sellColor = String(raw.sellColor);
        } else if (kind === 'signal') {
            if (Array.isArray(raw.ir)) base.ir = raw.ir;
            if (typeof raw.code === 'string' && raw.code.trim()) base.code = raw.code;
            else if (!Array.isArray(raw.ir)) base.code = '';
            base.side = raw.side === 'sell' ? 'sell' : 'buy';
            base.shape = ['arrow', 'diamond', 'circle', 'triangle'].includes(raw.shape) ? raw.shape : 'arrow';
            base.color = String(raw.color || (base.side === 'sell' ? '#ef4444' : '#3b82f6'));
        } else if (kind === 'shading') {
            if (Array.isArray(raw.bullIr)) base.bullIr = raw.bullIr;
            if (Array.isArray(raw.bearIr)) base.bearIr = raw.bearIr;
            if (typeof raw.bullCode === 'string' && raw.bullCode.trim()) base.bullCode = raw.bullCode;
            else if (!Array.isArray(raw.bullIr)) base.bullCode = '';
            if (typeof raw.bearCode === 'string' && raw.bearCode.trim()) base.bearCode = raw.bearCode;
            else if (!Array.isArray(raw.bearIr)) base.bearCode = '';
            base.bullColor = String(raw.bullColor || '#38bdf8');
            base.bearColor = String(raw.bearColor || '#f472b6');
            base.alpha = Math.max(0.04, Math.min(0.45, Number(raw.alpha) || 0.14));
        } else if (kind === 'barcolor') {
            const MAX_RULES = 10;
            const bcPal = ['#10b981', '#86efac', '#e11d48', '#fbbf24', '#38bdf8', '#a78bfa', '#fb923c', '#22d3ee', '#e879f9', '#94a3b8'];
            const srcRules = Array.isArray(raw.rules) ? raw.rules : [];
            const rCount = Math.max(1, Math.min(MAX_RULES, srcRules.length || 4));
            base.rules = [];
            for (let i = 0; i < rCount; i++) {
                const r = srcRules[i] || {};
                const ruleRec = {
                    name: String(r.name || `조건 ${i + 1}`).slice(0, 48),
                    color: String(r.color || bcPal[i % bcPal.length]),
                    tip: String(r.tip || '').slice(0, 180),
                    enabled: r.enabled !== false
                };
                if (Array.isArray(r.ir)) ruleRec.ir = r.ir;
                if (typeof r.code === 'string' && r.code.trim()) ruleRec.code = r.code;
                else if (!Array.isArray(r.ir)) ruleRec.code = '';
                base.rules.push(ruleRec);
            }
            base.alpha = Math.max(0.2, Math.min(1.0, Number(raw.alpha) || 0.9));
        } else if (kind === 'function') {
            base.argNames = Array.isArray(raw.argNames) ? raw.argNames.map(a => String(a).trim()).filter(Boolean) : [];
            if (Array.isArray(raw.ir)) base.ir = raw.ir;
            if (typeof raw.code === 'string' && raw.code.trim()) base.code = raw.code;
            else if (!Array.isArray(raw.ir)) base.code = '';
        }
        return base;
    }

    // ------------------------------------------------------------------------
    // IndexedDB persistence + lightweight localStorage meta sync
    // ------------------------------------------------------------------------
    function openIdb() {
        if (idbPromise) return idbPromise;
        idbPromise = new Promise((resolve) => {
            if (typeof indexedDB === 'undefined') { resolve(null); return; }
            try {
                const req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) {
                        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
                    }
                };
                req.onsuccess = () => { idbAvailable = true; resolve(req.result); };
                req.onerror = () => { idbAvailable = false; resolve(null); };
            } catch (e) {
                idbAvailable = false;
                resolve(null);
            }
        });
        return idbPromise;
    }

    function saveMetaToLs() {
        try {
            localStorage.setItem(LS_META_KEY, JSON.stringify({
                activeIds: mem.activeIds,
                hiddenIds: mem.hiddenIds,
                favorites: mem.favorites,
                ui: mem.ui
            }));
        } catch (e) {}
    }

    function saveBackupShadowLs(opts = {}) {
        // Keep a compact shadow copy in localStorage if under 450KB for instant synchronous boot;
        // [v135 P0-04] Only clear shadow copy above 450KB when IndexedDB persistence is actually committed.
        // When IndexedDB is unavailable, attempt full localStorage persistence (catching QuotaExceeded without wiping existing data).
        try {
            const str = JSON.stringify(mem.formulas);
            if (str.length < 450000) {
                localStorage.setItem(LS_BACKUP_KEY, str);
                return true;
            }
            if (opts && opts.idbCommitted === true && idbAvailable) {
                localStorage.removeItem(LS_BACKUP_KEY);
                return true;
            }
            if (!idbAvailable) {
                localStorage.setItem(LS_BACKUP_KEY, str);
                return true;
            }
            return false;
        } catch (e) {
            return false;
        }
    }

    async function writeFormulaToIdb(rec) {
        const db = await openIdb();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).put(rec);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (e) { resolve(false); }
        });
    }

    async function deleteFormulaFromIdb(id) {
        const db = await openIdb();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).delete(id);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (e) { resolve(false); }
        });
    }

    async function replaceAllInIdb(list) {
        const db = await openIdb();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                store.clear();
                list.forEach(item => store.put(item));
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (e) { resolve(false); }
        });
    }

    function emitVaultChange(reason) {
        try {
            window.dispatchEvent(new CustomEvent('dajavata:formula-vault-changed', {
                detail: { reason: reason || 'update', count: mem.formulas.length, activeCount: mem.activeIds.length }
            }));
        } catch (e) {}
    }

    function loadMetaSync() {
        try {
            const raw = localStorage.getItem(LS_META_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed.activeIds)) mem.activeIds = parsed.activeIds.filter(Boolean);
                if (Array.isArray(parsed.hiddenIds)) mem.hiddenIds = parsed.hiddenIds.filter(Boolean);
                if (Array.isArray(parsed.favorites)) mem.favorites = parsed.favorites.filter(Boolean);
                if (parsed.ui && typeof parsed.ui === 'object') mem.ui = { ...mem.ui, ...parsed.ui };
            }
        } catch (e) {}
        try {
            const shadow = localStorage.getItem(LS_BACKUP_KEY);
            if (shadow) {
                const parsed = JSON.parse(shadow);
                if (Array.isArray(parsed)) {
                    mem.formulas = parsed.map(normalizeFormula).filter(Boolean);
                } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.formulas)) {
                    // [v153 P2-07] Preserve Vault v3 pre-load visitor bundle (including styleOverrides) for importBundle() in init()
                    const hasLibRefs = parsed.formulas.some(f => f && (f.libraryRef || f.styleOverrides));
                    if (hasLibRefs) {
                        mem._pendingVaultV3Bundle = parsed;
                        if (Array.isArray(parsed.activeIds)) mem.activeIds = parsed.activeIds.filter(Boolean);
                        if (Array.isArray(parsed.hiddenIds)) mem.hiddenIds = parsed.hiddenIds.filter(Boolean);
                        if (Array.isArray(parsed.favorites)) mem.favorites = parsed.favorites.filter(Boolean);
                        if (parsed.ui && typeof parsed.ui === 'object') mem.ui = { ...mem.ui, ...parsed.ui };
                    } else {
                        mem.formulas = parsed.formulas.map(normalizeFormula).filter(Boolean);
                        if (Array.isArray(parsed.activeIds)) mem.activeIds = parsed.activeIds.filter(Boolean);
                        if (Array.isArray(parsed.hiddenIds)) mem.hiddenIds = parsed.hiddenIds.filter(Boolean);
                        if (Array.isArray(parsed.favorites)) mem.favorites = parsed.favorites.filter(Boolean);
                        if (parsed.ui && typeof parsed.ui === 'object') mem.ui = { ...mem.ui, ...parsed.ui };
                    }
                }
            }
        } catch (e) {}
    }

    let _initPromise = null;
    async function init() {
        if (mem.ready) return mem.formulas;
        if (_initPromise) return _initPromise;
        _initPromise = (async () => {
        if (!mem.formulas.length && !mem._pendingVaultV3Bundle) loadMetaSync();
        const db = await openIdb();
        if (db) {
            const rows = await new Promise((resolve) => {
                try {
                    const tx = db.transaction(IDB_STORE, 'readonly');
                    const req = tx.objectStore(IDB_STORE).getAll();
                    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
                    req.onerror = () => resolve([]);
                } catch (e) { resolve([]); }
            });
            if (rows.length > 0) {
                // [v134] Merge IDB rows with any formulas mutated or deleted in-memory before init() resolved
                const mergedMap = new Map();
                rows.map(normalizeFormula).filter(Boolean).forEach(r => {
                    if (!deletedBeforeInit.has(r.id)) mergedMap.set(r.id, r);
                });
                mem.formulas.forEach(cur => {
                    if (deletedBeforeInit.has(cur.id)) return;
                    const prev = mergedMap.get(cur.id);
                    if (!prev || String(cur.updatedAt || '') >= String(prev.updatedAt || '')) {
                        mergedMap.set(cur.id, cur);
                    }
                });
                mem.formulas = Array.from(mergedMap.values())
                    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
                deletedBeforeInit.clear();
            } else if (mem.formulas.length > 0) {
                // Migrate shadow LS entries into IndexedDB
                await replaceAllInIdb(mem.formulas);
            }
        }
        if (mem._pendingVaultV3Bundle) {
            const pendingB = mem._pendingVaultV3Bundle;
            mem._pendingVaultV3Bundle = null;
            try {
                await loadOfficialLibrary();
                importBundle(pendingB, { merge: false });
            } catch (e) {}
        }
        // Clean dangling activeIds
        const validSet = new Set(mem.formulas.map(f => f.id));
        mem.activeIds = mem.activeIds.filter(id => validSet.has(id));
        mem.hiddenIds = mem.hiddenIds.filter(id => validSet.has(id));
        mem.ready = true;
        saveMetaToLs();
        emitVaultChange('init');
        return mem.formulas;
        })();
        try {
            return await _initPromise;
        } finally {
            if (!mem.ready) _initPromise = null;
        }
    }

    function _isOwnerStudioMode() {
        try {
            if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.isOwnerStudio === 'function') {
                return !!window.ChartFormulaStudio.isOwnerStudio();
            }
            return sessionStorage.getItem('dajavata_admin') === '1' && localStorage.getItem('dajavata_owner_studio_v1') === '1';
        } catch (e) {
            return false;
        }
    }

    async function loadOfficialLibrary() {
        await init();
        if (mem.libraryLoaded && mem.library.length) return mem.library;
        try {
            const res = await fetch('data/formula_library.json?v=224', { cache: 'default' });
            if (res.ok) {
                const data = await res.json();
                const items = Array.isArray(data) ? data : (Array.isArray(data.items) ? data.items : []);
                mem.library = items.map(normalizeFormula).filter(Boolean);
                mem.libraryLoaded = true;
                // [v133 / v198 F01 / v215 P0-4] Silently keep installed library indicators synced with compiled IR & purge legacy raw code + history snapshots
                let syncedAny = false;
                const hasLegacyRawCode = (f) => {
                    if (!f || typeof f !== 'object') return false;
                    if (f.code || f.buySignalCode || f.sellSignalCode || f.bullCode || f.bearCode) return true;
                    if (Array.isArray(f.plots) && f.plots.some(p => p && p.code)) return true;
                    if (Array.isArray(f.rules) && f.rules.some(r => r && r.code)) return true;
                    if (Array.isArray(f.history) && f.history.some(h => h && hasLegacyRawCode(h.snapshot))) return true;
                    return false;
                };
                mem.library.forEach(libItem => {
                    const installed = mem.formulas.find(f => f.id === libItem.id);
                    if (installed && (hasLegacyRawCode(installed) || hasLibraryUpdate(libItem.id))) {
                        updateFromLibrary(libItem.id, { preserveParams: true });
                        syncedAny = true;
                    }
                });
                if (syncedAny && window.ChartFormulaEngine) {
                    window.ChartFormulaEngine.clearCache();
                }
            }
        } catch (e) {}
        return mem.library;
    }

    // ------------------------------------------------------------------------
    // CRUD & Active State Management (Power-User 30-Active Limits)
    // ------------------------------------------------------------------------
    function getAll() {
        return mem.formulas.slice();
    }

    function getById(id) {
        return mem.formulas.find(f => f.id === id) || null;
    }

    function getUserFunctions() {
        return mem.formulas.filter(f => f.kind === 'function');
    }

    function getActiveFormulas() {
        const byId = new Map(mem.formulas.map(f => [f.id, f]));
        return mem.activeIds.map(id => byId.get(id)).filter(Boolean);
    }

    function isActive(id) {
        return mem.activeIds.includes(id);
    }

    function isHidden(id) {
        return mem.hiddenIds.includes(id);
    }

    function isFavorite(key) {
        return mem.favorites.includes(key);
    }

    function toggleFavorite(key) {
        const idx = mem.favorites.indexOf(key);
        if (idx >= 0) mem.favorites.splice(idx, 1);
        else mem.favorites.push(key);
        saveMetaToLs();
        emitVaultChange('favorite');
        return idx < 0;
    }

    function getActiveCounts() {
        const actives = getActiveFormulas();
        let overlay = 0, osc = 0, signal = 0, shading = 0, barcolor = 0;
        actives.forEach(f => {
            if (f.kind === 'indicator') {
                if (f.scale === 'osc') osc++;
                else overlay++;
            } else if (f.kind === 'signal') signal++;
            else if (f.kind === 'shading') shading++;
            else if (f.kind === 'barcolor') barcolor++;
        });
        return { total: actives.length, overlay, osc, signal, shading, barcolor };
    }

    function setActive(id, enable) {
        const f = getById(id);
        if (!f) return { ok: false, error: '수식을 찾을 수 없습니다.' };
        if (f.kind === 'function') return { ok: false, error: '일반함수는 다른 수식에서 호출해 사용합니다.' };

        const already = mem.activeIds.includes(id);
        if (enable && !already) {
            const cnt = getActiveCounts();
            if (cnt.total >= ACTIVE_LIMITS.total) {
                return { ok: false, error: `동시 활성 커스텀 수식은 최대 ${ACTIVE_LIMITS.total}개까지 가능합니다.` };
            }
            if (f.kind === 'indicator' && f.scale !== 'osc' && cnt.overlay >= ACTIVE_LIMITS.overlay) {
                return { ok: false, error: `본차트 오버레이 수식은 최대 ${ACTIVE_LIMITS.overlay}개까지 동시 활성 가능합니다.` };
            }
            if (f.kind === 'indicator' && f.scale === 'osc' && cnt.osc >= ACTIVE_LIMITS.osc) {
                return { ok: false, error: `하단 오실레이터 수식은 최대 ${ACTIVE_LIMITS.osc}개까지 동시 활성 가능합니다.` };
            }
            if (f.kind === 'signal' && cnt.signal >= ACTIVE_LIMITS.signal) {
                return { ok: false, error: `신호검색 수식은 최대 ${ACTIVE_LIMITS.signal}개까지 동시 활성 가능합니다.` };
            }
            if (f.kind === 'shading' && cnt.shading >= ACTIVE_LIMITS.shading) {
                return { ok: false, error: `강세/약세 배경음영은 최대 ${ACTIVE_LIMITS.shading}개까지 동시 활성 가능합니다.` };
            }
            if (f.kind === 'barcolor' && cnt.barcolor >= ACTIVE_LIMITS.barcolor) {
                return { ok: false, error: `캔들 색칠 수식은 최대 ${ACTIVE_LIMITS.barcolor}개까지 동시 활성 가능합니다.` };
            }
            mem.activeIds.push(id);
            mem.hiddenIds = mem.hiddenIds.filter(x => x !== id);
        } else if (!enable && already) {
            mem.activeIds = mem.activeIds.filter(x => x !== id);
            mem.hiddenIds = mem.hiddenIds.filter(x => x !== id);
        }
        saveMetaToLs();
        emitVaultChange('active');
        return { ok: true, active: mem.activeIds.includes(id), counts: getActiveCounts() };
    }

    function toggleHidden(id) {
        if (!mem.activeIds.includes(id)) return false;
        const idx = mem.hiddenIds.indexOf(id);
        if (idx >= 0) mem.hiddenIds.splice(idx, 1);
        else mem.hiddenIds.push(id);
        saveMetaToLs();
        emitVaultChange('hidden');
        return idx < 0;
    }

    function setHidden(id, hide, opts) {
        if (!mem.activeIds.includes(id)) return false;
        const wantHide = !!hide;
        const persist = !opts || opts.persist !== false;
        const idx = mem.hiddenIds.indexOf(id);
        if (wantHide && idx < 0) {
            mem.hiddenIds.push(id);
            if (persist) saveMetaToLs();
            emitVaultChange('hidden');
        } else if (!wantHide && idx >= 0) {
            mem.hiddenIds.splice(idx, 1);
            if (persist) saveMetaToLs();
            emitVaultChange('hidden');
        }
        return wantHide;
    }

    function clearAllActive() {
        mem.activeIds = [];
        mem.hiddenIds = [];
        saveMetaToLs();
        emitVaultChange('clear-active');
    }

    function saveFormula(raw, saveOpts) {
        const norm = normalizeFormula(raw);
        if (!norm) return null;
        deletedBeforeInit.delete(norm.id);
        const existingIdx = mem.formulas.findIndex(f => f.id === norm.id);
        const purgeHistory = !!(saveOpts && saveOpts.purgeHistory) || !_isOwnerStudioMode();
        norm.updatedAt = new Date().toISOString();
        if (existingIdx >= 0) {
            const prev = mem.formulas[existingIdx];
            norm.createdAt = prev.createdAt || norm.createdAt;
            if (purgeHistory) {
                norm.history = [];
            } else {
                const snap = cloneDeep(prev);
                delete snap.history;
                const prevHist = Array.isArray(prev.history) ? prev.history : [];
                norm.history = [{ savedAt: prev.updatedAt || norm.updatedAt, snapshot: snap }, ...prevHist].slice(0, MAX_HISTORY_PER_ITEM);
            }
            mem.formulas[existingIdx] = norm;
        } else {
            if (purgeHistory) norm.history = [];
            mem.formulas.unshift(norm);
        }
        if (window.ChartFormulaEngine) window.ChartFormulaEngine.clearCache();
        saveBackupShadowLs();
        writeFormulaToIdb(norm).then((ok) => {
            if (ok) saveBackupShadowLs({ idbCommitted: true });
        });
        emitVaultChange('save');
        return norm;
    }

    function deleteFormula(id) {
        if (!mem.ready) deletedBeforeInit.add(id);
        mem.formulas = mem.formulas.filter(f => f.id !== id);
        mem.activeIds = mem.activeIds.filter(x => x !== id);
        mem.hiddenIds = mem.hiddenIds.filter(x => x !== id);
        mem.favorites = mem.favorites.filter(x => x !== id);
        if (window.ChartFormulaEngine) window.ChartFormulaEngine.clearCache();
        saveMetaToLs();
        saveBackupShadowLs();
        deleteFormulaFromIdb(id).then((ok) => {
            if (ok) saveBackupShadowLs({ idbCommitted: true });
        });
        emitVaultChange('delete');
        return true;
    }

    function duplicateFormula(id) {
        const src = getById(id);
        if (!src) return null;
        const copy = cloneDeep(src);
        copy.id = genId('cf');
        copy.name = `${src.name} (복사본)`.slice(0, 80);
        copy.history = [];
        copy.createdAt = new Date().toISOString();
        copy.updatedAt = copy.createdAt;
        return saveFormula(copy);
    }

    function installFromLibrary(libId, activate = false) {
        const src = mem.library.find(x => x.id === libId);
        if (!src) return null;
        // Transitive auto-install of any library 일반함수 referenced by this formula
        if (window.ChartFormulaEngine) {
            const queue = [src];
            const seen = new Set([src.id]);
            while (queue.length) {
                const cur = queue.shift();
                const refs = typeof window.ChartFormulaEngine.extractReferencedFunctionsFromFormula === 'function'
                    ? window.ChartFormulaEngine.extractReferencedFunctionsFromFormula(cur)
                    : window.ChartFormulaEngine.extractReferencedFunctions(cur.code || '');
                refs.forEach(fnLow => {
                    const libFn = mem.library.find(x => x.kind === 'function' && String(x.name || '').toLowerCase() === fnLow);
                    if (libFn && !seen.has(libFn.id)) {
                        seen.add(libFn.id);
                        queue.push(libFn);
                        if (!mem.formulas.some(f => f.kind === 'function' && String(f.name || '').toLowerCase() === fnLow)) {
                            const fnCopy = cloneDeep(libFn);
                            fnCopy.history = [];
                            saveFormula(fnCopy);
                        }
                    }
                });
            }
        }
        let target = mem.formulas.find(f => f.id === src.id);
        if (!target) {
            const copy = cloneDeep(src);
            copy.history = [];
            target = saveFormula(copy);
        }
        if (activate && target && target.kind !== 'function') {
            setActive(target.id, true);
        }
        return target;
    }

    function hasLibraryUpdate(libId) {
        const src = mem.library.find(x => x.id === libId);
        const cur = mem.formulas.find(x => x.id === libId);
        if (!src || !cur) return false;
        // [v150 P1-01] When visitor customized styles (userStyled), ignore purely visual overrides so reload never loops IDB re-saves
        const keepVisual = !cur.userStyled;
        const sig = (f) => JSON.stringify({
            kind: f.kind,
            scale: f.scale || '',
            desc: f.desc || '',
            code: f.code || '',
            ir: f.ir || null,
            bullCode: f.bullCode || '',
            bullIr: f.bullIr || null,
            bearCode: f.bearCode || '',
            bearIr: f.bearIr || null,
            bullColor: keepVisual ? (f.bullColor || '') : '',
            bearColor: keepVisual ? (f.bearColor || '') : '',
            fill: keepVisual ? (f.fill || null) : (f.fill ? { plotA: f.fill.plotA, plotB: f.fill.plotB } : null),
            extraFills: (f.extraFills || []).map(ef => ({ plotA: ef.plotA, plotB: ef.plotB })),
            baselines: f.baselines || [],
            buySignalCode: f.buySignalCode || '',
            buySignalIr: f.buySignalIr || null,
            sellSignalCode: f.sellSignalCode || '',
            sellSignalIr: f.sellSignalIr || null,
            buyLabel: f.buyLabel || '',
            sellLabel: f.sellLabel || '',
            argNames: f.argNames || [],
            paramKeys: Object.keys(f.params || {}).sort(),
            plots: (f.plots || []).map(p => keepVisual
                ? ({ n: p.name, c: p.code || '', ir: p.ir || null, col: p.color, nc: p.negColor || '', st: p.style, w: p.width })
                : ({ n: p.name, c: p.code || '', ir: p.ir || null })),
            rules: (f.rules || []).map(r => keepVisual
                ? ({ n: r.name, c: r.code || '', ir: r.ir || null, col: r.color, t: r.tip || '' })
                : ({ n: r.name, c: r.code || '', ir: r.ir || null, t: r.tip || '' }))
        });
        return sig(src) !== sig(cur);
    }

    function updateFromLibrary(libId, opts = { preserveParams: true }) {
        const src = mem.library.find(x => x.id === libId);
        if (!src) return null;
        // Transitively install or update any library 일반함수 referenced by src
        if (window.ChartFormulaEngine) {
            const queue = [src];
            const seen = new Set([src.id]);
            while (queue.length) {
                const cur = queue.shift();
                const refs = typeof window.ChartFormulaEngine.extractReferencedFunctionsFromFormula === 'function'
                    ? window.ChartFormulaEngine.extractReferencedFunctionsFromFormula(cur)
                    : window.ChartFormulaEngine.extractReferencedFunctions(cur.code || '');
                refs.forEach(fnLow => {
                    const libFn = mem.library.find(x => x.kind === 'function' && String(x.name || '').toLowerCase() === fnLow);
                    if (libFn && !seen.has(libFn.id)) {
                        seen.add(libFn.id);
                        queue.push(libFn);
                        const fnCopy = cloneDeep(libFn);
                        fnCopy.history = [];
                        saveFormula(fnCopy, { purgeHistory: true });
                    }
                });
            }
        }
        const curItem = mem.formulas.find(f => f.id === libId);
        const copy = cloneDeep(src);
        copy.history = [];
        if (opts && opts.preserveParams !== false && curItem && curItem.params && typeof curItem.params === 'object') {
            copy.params = { ...(src.params || {}), ...curItem.params };
        }
        if (opts && opts.preserveParams !== false && curItem && curItem.userStyled) {
            copy.userStyled = true;
            if (copy.kind === 'indicator' && Array.isArray(copy.plots) && Array.isArray(curItem.plots)) {
                copy.plots = copy.plots.map((p, idx) => {
                    const prevP = curItem.plots[idx];
                    if (!prevP) return p;
                    return { ...p, color: prevP.color || p.color, negColor: prevP.negColor !== undefined ? prevP.negColor : p.negColor, style: prevP.style || p.style, width: prevP.width || p.width, enabled: prevP.enabled !== false };
                });
                if (curItem.fill && copy.fill) copy.fill = { ...copy.fill, enabled: !!curItem.fill.enabled, upColor: curItem.fill.upColor || copy.fill.upColor, downColor: curItem.fill.downColor || copy.fill.downColor };
                if (typeof curItem.showSignals === 'boolean') copy.showSignals = curItem.showSignals;
                if (curItem.buyColor) copy.buyColor = curItem.buyColor;
                if (curItem.sellColor) copy.sellColor = curItem.sellColor;
            } else if (copy.kind === 'shading') {
                copy.bullColor = curItem.bullColor || copy.bullColor;
                copy.bearColor = curItem.bearColor || copy.bearColor;
                if (Number.isFinite(curItem.alpha)) copy.alpha = curItem.alpha;
            } else if (copy.kind === 'signal') {
                copy.color = curItem.color || copy.color;
                copy.shape = curItem.shape || copy.shape;
            } else if (copy.kind === 'barcolor' && Array.isArray(copy.rules) && Array.isArray(curItem.rules)) {
                copy.rules = copy.rules.map((r, idx) => {
                    const prevR = curItem.rules[idx];
                    return prevR ? { ...r, color: prevR.color || r.color, enabled: prevR.enabled !== false } : r;
                });
                if (Number.isFinite(curItem.alpha)) copy.alpha = curItem.alpha;
            }
        }
        return saveFormula(copy, { purgeHistory: true });
    }

    // Dependency Auto-Bundler (for exporting/importing formulas referencing 일반함수)
    function exportBundle(ids) {
        const isOwner = (() => {
            try { return sessionStorage.getItem('dajavata_admin') === '1' && localStorage.getItem('dajavata_owner_studio_v1') === '1'; } catch (e) { return false; }
        })();
        if (!isOwner) {
            // [v140 P0-05] Never expose raw official formula source code to unauthenticated visitors
            const safeAll = exportAllSync();
            return {
                schema: 'dajavata_formula_bundle_v1',
                exportedAt: new Date().toISOString(),
                count: (safeAll.formulas || []).length,
                formulas: safeAll.formulas || []
            };
        }
        const idSet = new Set(Array.isArray(ids) && ids.length ? ids : mem.formulas.map(f => f.id));
        const picked = mem.formulas.filter(f => idSet.has(f.id));
        const ufByName = new Map(getUserFunctions().map(u => [u.name.toLowerCase(), u]));
        const includedIds = new Set(picked.map(f => f.id));
        const queue = picked.slice();

        while (queue.length && window.ChartFormulaEngine) {
            const cur = queue.shift();
            const codeBlob = cur.kind === 'indicator'
                ? `${(cur.plots || []).map(p => p.code || '').join('\n')}\n${cur.buySignalCode || ''}\n${cur.sellSignalCode || ''}`
                : (cur.kind === 'barcolor'
                    ? (cur.rules || []).map(r => r.code || '').join('\n')
                    : (cur.kind === 'shading' ? `${cur.bullCode || ''}\n${cur.bearCode || ''}` : (cur.code || '')));
            const refs = window.ChartFormulaEngine.extractReferencedFunctions(codeBlob);
            refs.forEach(fnName => {
                const uf = ufByName.get(fnName);
                if (uf && !includedIds.has(uf.id)) {
                    includedIds.add(uf.id);
                    picked.push(uf);
                    queue.push(uf);
                }
            });
        }

        return {
            schema: 'dajavata_formula_bundle_v1',
            exportedAt: new Date().toISOString(),
            count: picked.length,
            formulas: cloneDeep(picked)
        };
    }

    function importBundle(payload, opts = { merge: true }) {
        // [v135 P0-06] Strictly validate bundle schema before mutating memory or IndexedDB
        if (!payload || typeof payload !== 'object') {
            return { ok: false, imported: 0, error: '유효한 수식 번들 객체가 아닙니다.' };
        }
        let arr = null;
        if (Array.isArray(payload)) {
            arr = payload;
        } else if (Object.prototype.hasOwnProperty.call(payload, 'formulas')) {
            if (!Array.isArray(payload.formulas)) {
                return { ok: false, imported: 0, error: '손상된 수식 번들(formulas 배열 누락) — 기존 보관함을 보존했습니다.' };
            }
            arr = payload.formulas;
        } else {
            return { ok: false, imported: 0, error: '수식 목록(formulas)이 없는 백업 형식입니다.' };
        }
        const isPlausibleRaw = (raw) => {
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
            if (raw.libraryRef && typeof raw.id === 'string' && raw.id.trim().length > 0) return true;
            const hasName = typeof raw.name === 'string' && raw.name.trim().length > 0;
            const hasCode = (Array.isArray(raw.plots) && raw.plots.length > 0)
                || (Array.isArray(raw.rules) && raw.rules.length > 0)
                || (Array.isArray(raw.barColorRules) && raw.barColorRules.length > 0)
                || (Array.isArray(raw.conditions) && raw.conditions.length > 0)
                || (typeof raw.signalCode === 'string' && raw.signalCode.trim().length > 0)
                || (typeof raw.bullCode === 'string' && raw.bullCode.trim().length > 0)
                || (typeof raw.bearCode === 'string' && raw.bearCode.trim().length > 0)
                || (typeof raw.code === 'string' && raw.code.trim().length > 0)
                || Array.isArray(raw.ir)
                || Array.isArray(raw.bullIr)
                || Array.isArray(raw.bearIr)
                || (typeof raw.body === 'string' && raw.body.trim().length > 0);
            return hasName || hasCode;
        };
        const applyStyleOverrides = (copy, ov) => {
            if (!ov || typeof ov !== 'object') return;
            copy.userStyled = true;
            if (copy.kind === 'indicator' && Array.isArray(copy.plots) && Array.isArray(ov.plots)) {
                copy.plots = copy.plots.map((p, idx) => {
                    const s = ov.plots[idx];
                    if (!s) return p;
                    return { ...p, color: s.color || p.color, negColor: s.negColor !== undefined ? s.negColor : p.negColor, style: s.style || p.style, width: s.width || p.width, enabled: s.enabled !== false };
                });
                if (ov.fill && copy.fill) copy.fill = { ...copy.fill, enabled: !!ov.fill.enabled, upColor: ov.fill.upColor || copy.fill.upColor, downColor: ov.fill.downColor || copy.fill.downColor };
                if (typeof ov.showSignals === 'boolean') copy.showSignals = ov.showSignals;
                if (ov.buyColor) copy.buyColor = ov.buyColor;
                if (ov.sellColor) copy.sellColor = ov.sellColor;
            } else if (copy.kind === 'shading') {
                if (ov.bullColor) copy.bullColor = ov.bullColor;
                if (ov.bearColor) copy.bearColor = ov.bearColor;
                if (Number.isFinite(ov.alpha)) copy.alpha = ov.alpha;
            } else if (copy.kind === 'signal') {
                if (ov.color) copy.color = ov.color;
                if (ov.shape) copy.shape = ov.shape;
            } else if (copy.kind === 'barcolor' && Array.isArray(copy.rules) && Array.isArray(ov.rules)) {
                copy.rules = copy.rules.map((r, idx) => ov.rules[idx] ? { ...r, color: ov.rules[idx].color || r.color, enabled: ov.rules[idx].enabled !== false } : r);
                if (Number.isFinite(ov.alpha)) copy.alpha = ov.alpha;
            }
        };
        const hydrateEntry = (raw) => {
            // [v138 P1-01 / v150 P1-01] Re-hydrate redacted libraryRef entries while preserving visitor params & safe styleOverrides
            if (raw && raw.libraryRef && raw.id) {
                const libSrc = mem.library.find(x => x && x.id === raw.id) || mem.formulas.find(x => x && x.id === raw.id);
                if (libSrc) {
                    const copy = cloneDeep(libSrc);
                    if (raw.params && typeof raw.params === 'object') {
                        copy.params = { ...(libSrc.params || {}), ...raw.params };
                    }
                    if (raw.styleOverrides) applyStyleOverrides(copy, raw.styleOverrides);
                    return normalizeFormula(copy);
                }
                return null;
            }
            return normalizeFormula(raw);
        };
        const normList = arr.filter(isPlausibleRaw).map(hydrateEntry).filter(Boolean);
        // [v140 P0-05] If redacted libraryRef entries arrived before official library loaded, auto-hydrate asynchronously once loaded
        const pendingLibRefs = arr.filter(r => r && r.libraryRef && r.id && !normList.some(n => n.id === r.id));
        if (pendingLibRefs.length > 0 && typeof loadOfficialLibrary === 'function') {
            // [v152 P1-04] Restore favorites & UI prefs immediately even when formulas await library hydration
            if (!opts.merge) {
                if (Array.isArray(payload.favorites)) mem.favorites = payload.favorites.slice();
                if (payload.ui && typeof payload.ui === 'object') mem.ui = { ...mem.ui, ...payload.ui };
                saveMetaToLs();
            }
            loadOfficialLibrary().then(() => {
                const hydratedItems = [];
                pendingLibRefs.forEach(raw => {
                    const libSrc = mem.library.find(x => x && x.id === raw.id);
                    if (!libSrc) return;
                    const copy = cloneDeep(libSrc);
                    if (raw.params && typeof raw.params === 'object') {
                        copy.params = { ...(libSrc.params || {}), ...raw.params };
                    }
                    if (raw.styleOverrides) applyStyleOverrides(copy, raw.styleOverrides);
                    const norm = normalizeFormula(copy);
                    if (norm) hydratedItems.push(norm);
                });
                if (hydratedItems.length > 0) {
                    if (!opts.merge && normList.length === 0) {
                        mem.formulas = hydratedItems.slice();
                        mem.activeIds = [];
                    } else {
                        hydratedItems.forEach(norm => {
                            const idx = mem.formulas.findIndex(f => f.id === norm.id);
                            if (idx >= 0) mem.formulas[idx] = norm;
                            else mem.formulas.unshift(norm);
                        });
                    }
                    if (Array.isArray(payload.activeIds)) {
                        const byId = new Map(mem.formulas.map(f => [f.id, f]));
                        payload.activeIds.forEach(aid => {
                            if (byId.has(aid) && !mem.activeIds.includes(aid) && mem.activeIds.length < ACTIVE_LIMITS.total) {
                                mem.activeIds.push(aid);
                            }
                        });
                    }
                    if (!opts.merge) {
                        const actSet = new Set(mem.activeIds);
                        mem.hiddenIds = Array.isArray(payload.hiddenIds) ? payload.hiddenIds.filter(id => actSet.has(id)) : [];
                        if (Array.isArray(payload.favorites)) mem.favorites = payload.favorites.slice();
                        if (payload.ui && typeof payload.ui === 'object') mem.ui = { ...mem.ui, ...payload.ui };
                    }
                    if (window.ChartFormulaEngine) window.ChartFormulaEngine.clearCache();
                    saveMetaToLs();
                    saveBackupShadowLs();
                    replaceAllInIdb(mem.formulas);
                    try { window.dispatchEvent(new CustomEvent('dajavata:formula-vault-changed', { detail: { reason: 'hydrate-lib-ref' } })); } catch (e) {}
                }
            }).catch(() => {});
            if (normList.length === 0) {
                return { ok: true, imported: pendingLibRefs.length, pendingHydration: true };
            }
        }
        if (arr.length > 0 && normList.length === 0) {
            return { ok: false, imported: 0, error: '유효한 수식 항목을 파싱할 수 없어 기존 보관함을 보존했습니다.' };
        }
        if (!opts.merge) {
            mem.formulas = normList;
            const byId = new Map(normList.map(f => [f.id, f]));
            const rawAct = Array.isArray(payload.activeIds) ? payload.activeIds : [];
            const validAct = [];
            const cnt = { overlay: 0, osc: 0, signal: 0, shading: 0, barcolor: 0 };
            for (let i = 0; i < rawAct.length; i++) {
                const id = rawAct[i];
                const f = byId.get(id);
                if (!f || f.kind === 'function' || validAct.includes(id)) continue;
                if (validAct.length >= ACTIVE_LIMITS.total) break;
                if (f.kind === 'indicator' && f.scale !== 'osc' && cnt.overlay >= ACTIVE_LIMITS.overlay) continue;
                if (f.kind === 'indicator' && f.scale === 'osc' && cnt.osc >= ACTIVE_LIMITS.osc) continue;
                if (f.kind === 'signal' && cnt.signal >= ACTIVE_LIMITS.signal) continue;
                if (f.kind === 'shading' && cnt.shading >= ACTIVE_LIMITS.shading) continue;
                if (f.kind === 'barcolor' && cnt.barcolor >= ACTIVE_LIMITS.barcolor) continue;
                validAct.push(id);
                if (f.kind === 'indicator' && f.scale !== 'osc') cnt.overlay++;
                else if (f.kind === 'indicator' && f.scale === 'osc') cnt.osc++;
                else if (f.kind === 'signal') cnt.signal++;
                else if (f.kind === 'shading') cnt.shading++;
                else if (f.kind === 'barcolor') cnt.barcolor++;
            }
            mem.activeIds = validAct;
            const actSet = new Set(validAct);
            mem.hiddenIds = Array.isArray(payload.hiddenIds) ? payload.hiddenIds.filter(id => actSet.has(id)) : [];
            if (Array.isArray(payload.favorites)) mem.favorites = payload.favorites.slice();
            if (payload.ui && typeof payload.ui === 'object') mem.ui = { ...mem.ui, ...payload.ui };
        } else {
            const byId = new Map(mem.formulas.map(f => [f.id, f]));
            normList.forEach(item => { byId.set(item.id, item); });
            mem.formulas = Array.from(byId.values());
        }
        if (window.ChartFormulaEngine) window.ChartFormulaEngine.clearCache();
        saveMetaToLs();
        saveBackupShadowLs();
        replaceAllInIdb(mem.formulas).then((ok) => {
            if (ok) saveBackupShadowLs({ idbCommitted: true });
        });
        emitVaultChange('import');
        return { ok: true, imported: normList.length };
    }

    async function resetAll() {
        mem.formulas = [];
        mem.activeIds = [];
        mem.hiddenIds = [];
        mem.favorites = [];
        mem.ui = {
            oscHeight: 165,
            syncMainRange: true,
            expandedOscId: '',
            oscHidden: false,
            chipBarExpanded: false,
            hollowCandles: false,
            showSignalLabels: true,
            legendCollapsed: false
        };
        try { localStorage.removeItem(LS_META_KEY); } catch (e) {}
        try { localStorage.removeItem(LS_BACKUP_KEY); } catch (e) {}
        if (window.ChartFormulaEngine) window.ChartFormulaEngine.clearCache();
        await replaceAllInIdb([]);
        emitVaultChange('reset');
        return true;
    }

    // Synchronous Vault v3 compatibility (mirrors DajavataDrawingsVault)
    // [v138 P1-01] Public Formula Privacy: redact official library code for general visitors (export { id, name, kind, libraryRef: true, params })
    function exportAllSync() {
        const ownerMode = !!(window.ChartFormulaStudio && typeof window.ChartFormulaStudio.isOwnerStudio === 'function' && window.ChartFormulaStudio.isOwnerStudio());
        const libIds = new Set((mem.library || []).map(x => x && x.id).filter(Boolean));
        const safeFormulas = ownerMode
            ? cloneDeep(mem.formulas)
            : mem.formulas.map(f => {
                if (!f || !f.id) return null;
                const isOfficial = libIds.has(f.id) || String(f.id).startsWith('lib_') || f.source === 'library';
                if (isOfficial) {
                    const entry = {
                        id: f.id,
                        name: f.name,
                        kind: f.kind,
                        libraryRef: true,
                        params: (f.params && typeof f.params === 'object') ? cloneDeep(f.params) : {}
                    };
                    // [v150 P1-01] Preserve visitor visual style overrides without leaking any raw formula code
                    if (f.userStyled) {
                        const ov = {};
                        if (f.kind === 'indicator') {
                            ov.plots = (f.plots || []).map(p => ({ color: p.color, negColor: p.negColor || '', style: p.style, width: p.width, enabled: p.enabled !== false }));
                            if (f.fill) ov.fill = { enabled: !!f.fill.enabled, upColor: f.fill.upColor, downColor: f.fill.downColor };
                            if (typeof f.showSignals === 'boolean') ov.showSignals = f.showSignals;
                            if (f.buyColor) ov.buyColor = f.buyColor;
                            if (f.sellColor) ov.sellColor = f.sellColor;
                        } else if (f.kind === 'shading') {
                            ov.bullColor = f.bullColor; ov.bearColor = f.bearColor; ov.alpha = f.alpha;
                        } else if (f.kind === 'signal') {
                            ov.color = f.color; ov.shape = f.shape;
                        } else if (f.kind === 'barcolor') {
                            ov.rules = (f.rules || []).map(r => ({ color: r.color, enabled: r.enabled !== false }));
                            ov.alpha = f.alpha;
                        }
                        entry.styleOverrides = ov;
                    }
                    return entry;
                }
                return {
                    id: f.id,
                    name: f.name,
                    kind: f.kind,
                    libraryRef: true,
                    params: (f.params && typeof f.params === 'object') ? cloneDeep(f.params) : {}
                };
            }).filter(Boolean);
        return {
            schema: 'dajavata_formula_vault_v1',
            formulas: safeFormulas,
            activeIds: mem.activeIds.slice(),
            hiddenIds: mem.hiddenIds.slice(),
            favorites: mem.favorites.slice(),
            ui: { ...mem.ui }
        };
    }

    function importAllSync(raw, opts = { merge: false }) {
        if (!raw) return { ok: false, imported: 0 };
        const obj = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch (e) { return null; } })() : raw;
        if (!obj) return { ok: false, imported: 0 };
        return importBundle(obj, opts);
    }

    function updateUiPrefs(patch) {
        if (!patch || typeof patch !== 'object') return;
        mem.ui = { ...mem.ui, ...patch };
        saveMetaToLs();
    }

    function getUiPrefs() {
        return { ...mem.ui };
    }

    // Auto-hydrate immediately on load
    loadMetaSync();
    init();

    window.ChartFormulaVault = {
        VERSION: '1.0.0',
        ACTIVE_LIMITS,
        init,
        loadOfficialLibrary,
        getAll,
        getById,
        getUserFunctions,
        getActiveFormulas,
        getActiveCounts,
        getLibrary: () => mem.library.slice(),
        isActive,
        isHidden,
        isFavorite,
        getFavorites: () => mem.favorites.slice(),
        toggleFavorite,
        setActive,
        toggleHidden,
        setHidden,
        clearAllActive,
        saveFormula,
        deleteFormula,
        duplicateFormula,
        installFromLibrary,
        hasLibraryUpdate,
        updateFromLibrary,
        exportBundle,
        importBundle,
        exportAllSync,
        importAllSync,
        resetAll,
        updateUiPrefs,
        getUiPrefs,
        genId
    };
})();
