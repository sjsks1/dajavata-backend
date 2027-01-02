/**
 * DAJAVATA TRADER ROOM (트레이더 룸) - CORE LOGIC & VIEWS
 * 국내 주식(코스피/코스닥) 전용 리스크 계산기, 매매 시나리오, 매매일지, 성과 분석 및 Local-First 저장소
 */

(function () {
    'use strict';

    const DB_KEY = 'dajavata_trader_db_v1';

    // =========================================================================
    // [P0-12 / Extra 03 / Extra 07] DajavataDrawingsVault
    // - IndexedDB(dajavata_drawings_idb_v1) 종목별 독립 레코드 대용량 보관함
    // - 30개 절단 및 40종목 자동 삭제 전면 제거
    // - 10단계 안전 이전 (localStorage 원본 보존 -> 복사 -> 전수 검증 -> 경로 전환 -> 실패 시 자동 복귀)
    // - 다중 탭 종목별 비충돌 저장 & 동일 종목 동시 수정 충돌 감지
    // - v108/v109 Vault v3 백업/복원 100% 하위 호환 (손상 백업 시 원본 보호)
    // =========================================================================
    const DrawingsVault = (function createDrawingsVault() {
        const LEGACY_KEY = 'dajavata_user_drawings_v1';
        const SYNC_PING_KEY = 'dajavata_drawings_sync_ping_v1';
        const IDB_NAME = 'dajavata_drawings_idb_v1';
        const IDB_VERSION = 1;
        const STORE_DRAWINGS = 'drawings';
        const STORE_META = 'meta';
        const TAB_ID = 'tab_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);

        const memItems = Object.create(null); // code -> Array<shape>
        const memRevs = Object.create(null);  // code -> { rev, updatedAt, tabId }
        let memOrder = [];
        let dbPromise = null;
        let dbInstance = null;
        let idbVerified = false;
        let storageMode = 'localStorage-init';
        let lastError = null;
        let migrationPromise = null;
        let bc = null;

        function normCode(code) {
            return String(code || '').trim().toUpperCase();
        }

        // [v247 Item 04] Strip runtime-only _fibExtCache from fib_extension shapes across load/save/backup/restore/sync
        function stripLegacyFibCache(shape) {
            if (!shape || typeof shape !== 'object' || shape.type !== 'fib_extension'
                || !Object.prototype.hasOwnProperty.call(shape, '_fibExtCache')) {
                return shape;
            }
            const copy = Object.assign({}, shape);
            delete copy._fibExtCache;
            return copy;
        }

        function cloneShapes(list) {
            if (!Array.isArray(list)) return [];
            const sanitized = list.map(stripLegacyFibCache);
            try {
                return JSON.parse(JSON.stringify(sanitized));
            } catch (e) {
                return sanitized.slice();
            }
        }

        function normalizeRawPayload(rawObj) {
            if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return null;
            const itemsOut = Object.create(null);
            let orderOut = [];
            if (rawObj.items && typeof rawObj.items === 'object' && !Array.isArray(rawObj.items)) {
                const rawOrder = Array.isArray(rawObj.order) ? rawObj.order : Object.keys(rawObj.items);
                const seen = new Set();
                const pushKey = (k) => {
                    const nk = normCode(k);
                    if (!nk || seen.has(nk)) return;
                    const arr = rawObj.items[k];
                    if (Array.isArray(arr)) {
                        seen.add(nk);
                        if (arr.length > 0) {
                            itemsOut[nk] = cloneShapes(arr);
                            orderOut.push(nk);
                        }
                    }
                };
                rawOrder.forEach(pushKey);
                Object.keys(rawObj.items).forEach(pushKey);
                return { order: orderOut, items: itemsOut };
            }
            // Legacy flat map { "005930": [...] }
            let validCount = 0;
            Object.keys(rawObj).forEach((k) => {
                if (k === '_schema' || k === 'order' || k === 'items' || k === 'meta') return;
                const arr = rawObj[k];
                if (Array.isArray(arr)) {
                    validCount++;
                    const nk = normCode(k);
                    if (nk && arr.length > 0) {
                        itemsOut[nk] = cloneShapes(arr);
                        orderOut.push(nk);
                    }
                }
            });
            if (validCount === 0 && Object.keys(rawObj).length > 0) return null;
            return { order: orderOut, items: itemsOut };
        }

        function readLegacyLocalStorage() {
            try {
                const raw = localStorage.getItem(LEGACY_KEY);
                if (!raw) return { order: [], items: {} };
                const parsed = JSON.parse(raw);
                return normalizeRawPayload(parsed) || { order: [], items: {} };
            } catch (e) {
                return { order: [], items: {} };
            }
        }

        // Step 1~2: 동기 초기화 (localStorage 원본 삭제 없이 메모리 수화)
        (function hydrateSyncFromLegacy() {
            const legacy = readLegacyLocalStorage();
            memOrder = legacy.order.slice();
            Object.keys(legacy.items).forEach((k) => {
                memItems[k] = legacy.items[k];
                memRevs[k] = { rev: 1, updatedAt: 0, tabId: 'legacy' };
            });
        })();

        function writeLegacyMirrorBestEffort() {
            // 비권위적 하위 호환 미러 (IndexedDB를 절대 덮어쓰지 않으며 실패해도 IDB 저장에 영향 없음)
            try {
                const outItems = {};
                const outOrder = [];
                for (let i = 0; i < memOrder.length; i++) {
                    const k = memOrder[i];
                    if (Array.isArray(memItems[k]) && memItems[k].length > 0) {
                        outOrder.push(k);
                        outItems[k] = memItems[k];
                    }
                }
                localStorage.setItem(LEGACY_KEY, JSON.stringify({ order: outOrder, items: outItems }));
                return true;
            } catch (e) {
                // 용량 초과 시 기존 localStorage 원본을 파괴하지 않고 중단
                return false;
            }
        }

        function openIdb() {
            if (dbPromise) return dbPromise;
            dbPromise = new Promise((resolve, reject) => {
                if (typeof indexedDB === 'undefined') {
                    return reject(new Error('IndexedDB unavailable'));
                }
                try {
                    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
                    req.onupgradeneeded = (ev) => {
                        const db = ev.target.result;
                        if (!db.objectStoreNames.contains(STORE_DRAWINGS)) {
                            db.createObjectStore(STORE_DRAWINGS, { keyPath: 'code' });
                        }
                        if (!db.objectStoreNames.contains(STORE_META)) {
                            db.createObjectStore(STORE_META, { keyPath: 'key' });
                        }
                    };
                    req.onsuccess = (ev) => {
                        dbInstance = ev.target.result;
                        dbInstance.onversionchange = () => {
                            try { dbInstance.close(); } catch (e) {}
                            dbInstance = null;
                            dbPromise = null;
                        };
                        resolve(dbInstance);
                    };
                    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
                    req.onblocked = () => reject(new Error('IndexedDB open blocked'));
                } catch (e) {
                    reject(e);
                }
            });
            return dbPromise;
        }

        function idbGetAll(db, storeName) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readonly');
                    const req = tx.objectStore(storeName).getAll();
                    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
                    req.onerror = () => reject(req.error || new Error('idbGetAll failed'));
                } catch (e) {
                    reject(e);
                }
            });
        }

        function idbGetOne(db, storeName, key) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readonly');
                    const req = tx.objectStore(storeName).get(key);
                    req.onsuccess = () => resolve(req.result || null);
                    req.onerror = () => reject(req.error || new Error('idbGetOne failed'));
                } catch (e) {
                    reject(e);
                }
            });
        }

        function idbPutRecord(db, storeName, record) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readwrite');
                    tx.objectStore(storeName).put(record);
                    tx.oncomplete = () => resolve(true);
                    tx.onerror = () => reject(tx.error || new Error('idbPutRecord failed'));
                    tx.onabort = () => reject(tx.error || new Error('idbPutRecord aborted'));
                } catch (e) {
                    reject(e);
                }
            });
        }

        function idbDeleteRecord(db, storeName, key) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readwrite');
                    tx.objectStore(storeName).delete(key);
                    tx.oncomplete = () => resolve(true);
                    tx.onerror = () => reject(tx.error || new Error('idbDeleteRecord failed'));
                } catch (e) {
                    reject(e);
                }
            });
        }

        function notifyTabs(payload) {
            const msg = Object.assign({ tabId: TAB_ID, ts: Date.now() }, payload);
            try {
                if (bc) bc.postMessage(msg);
            } catch (e) {}
            try {
                localStorage.setItem(SYNC_PING_KEY, JSON.stringify(msg));
            } catch (e) {}
        }

        function handleRemoteSyncMessage(msg) {
            if (!msg || typeof msg !== 'object' || msg.tabId === TAB_ID) return;
            if (msg.type === 'stock-update' && msg.code) {
                const k = normCode(msg.code);
                if (!k) return;
                const localMeta = memRevs[k] || { rev: 0, updatedAt: 0, tabId: '' };
                const incomingRev = Number(msg.rev || 0);
                const incomingTs = Number(msg.updatedAt || msg.ts || 0);
                const hadLocalEdit = localMeta.tabId === TAB_ID && localMeta.updatedAt > 0 && Math.abs(incomingTs - localMeta.updatedAt) < 15000;
                const applyRemote = (drawingsArr) => {
                    const clean = cloneShapes(drawingsArr);
                    if (clean.length === 0) {
                        delete memItems[k];
                        memOrder = memOrder.filter((x) => x !== k);
                    } else {
                        memItems[k] = clean;
                        memOrder = [k, ...memOrder.filter((x) => x !== k)];
                    }
                    memRevs[k] = { rev: Math.max(localMeta.rev, incomingRev), updatedAt: incomingTs, tabId: msg.tabId };
                    try {
                        window.dispatchEvent(new CustomEvent('dajavata:drawings-remote-update', {
                            detail: { code: k, count: clean.length, conflict: hadLocalEdit, fromTab: msg.tabId }
                        }));
                    } catch (e) {}
                };
                if (idbVerified && dbInstance) {
                    idbGetOne(dbInstance, STORE_DRAWINGS, k).then((rec) => {
                        applyRemote(rec && Array.isArray(rec.drawings) ? rec.drawings : []);
                    }).catch(() => {});
                } else {
                    const leg = readLegacyLocalStorage();
                    applyRemote(leg.items[k] || []);
                }
            } else if (msg.type === 'bulk-import') {
                hydrateFromIdb().catch(() => {});
            }
        }

        try {
            if (typeof BroadcastChannel !== 'undefined') {
                bc = new BroadcastChannel('dajavata_drawings_sync_v1');
                bc.onmessage = (ev) => handleRemoteSyncMessage(ev.data);
            }
        } catch (e) {}
        try {
            window.addEventListener('storage', (ev) => {
                if (ev.key === SYNC_PING_KEY && ev.newValue) {
                    try { handleRemoteSyncMessage(JSON.parse(ev.newValue)); } catch (e) {}
                }
            });
        } catch (e) {}

        async function hydrateFromIdb() {
            const db = await openIdb();
            const records = await idbGetAll(db, STORE_DRAWINGS);
            records.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
            Object.keys(memItems).forEach((k) => { delete memItems[k]; });
            memOrder = [];
            records.forEach((rec) => {
                const k = normCode(rec && rec.code);
                if (!k || !Array.isArray(rec.drawings) || rec.drawings.length === 0) return;
                memItems[k] = cloneShapes(rec.drawings);
                memRevs[k] = { rev: Number(rec.rev || 1), updatedAt: Number(rec.updatedAt || 0), tabId: rec.tabId || 'idb' };
                memOrder.push(k);
            });
            try {
                window.dispatchEvent(new CustomEvent('dajavata:drawings-hydrated', {
                    detail: { mode: storageMode, stockCount: memOrder.length }
                }));
            } catch (e) {}
            return memOrder.length;
        }

        // Step 3~8: 안전한 IndexedDB 초기화 + 10단계 무손실 검증 이전
        function init() {
            if (migrationPromise) return migrationPromise;
            migrationPromise = (async () => {
                try {
                    const db = await openIdb();
                    const legacy = readLegacyLocalStorage();
                    const existingRecs = await idbGetAll(db, STORE_DRAWINGS);
                    const existingMap = Object.create(null);
                    existingRecs.forEach((r) => {
                        if (r && r.code) existingMap[normCode(r.code)] = r;
                    });
                    const migMeta = await idbGetOne(db, STORE_META, 'migration_v1');

                    // Step 4~5: localStorage 원본 중 IDB에 없는 종목 복사 + 종목별 개수·좌표·속성 일치 검증
                    const legacyKeys = Object.keys(legacy.items);
                    let copiedCount = 0;
                    for (let i = 0; i < legacyKeys.length; i++) {
                        const k = legacyKeys[i];
                        if (!existingMap[k] && Array.isArray(legacy.items[k]) && legacy.items[k].length > 0) {
                            const expected = cloneShapes(legacy.items[k]);
                            const rec = {
                                code: k,
                                drawings: expected,
                                updatedAt: Date.now() - i,
                                rev: 1,
                                tabId: 'migrated_v1'
                            };
                            await idbPutRecord(db, STORE_DRAWINGS, rec);
                            // 복사 직후 역조회하여 코드·개수·좌표·속성 전수 일치 검증
                            const verifyRec = await idbGetOne(db, STORE_DRAWINGS, k);
                            if (!verifyRec || verifyRec.code !== k || !Array.isArray(verifyRec.drawings)
                                || verifyRec.drawings.length !== expected.length
                                || JSON.stringify(verifyRec.drawings) !== JSON.stringify(expected)) {
                                throw new Error(`IDB verification mismatch for ${k}`);
                            }
                            existingMap[k] = verifyRec;
                            copiedCount++;
                        }
                    }

                    // Step 6: 검증 통과 후에만 IDB 읽기 경로 활성화
                    const allVerified = await idbGetAll(db, STORE_DRAWINGS);
                    if (!migMeta || migMeta.status !== 'verified' || copiedCount > 0) {
                        const totalDrawings = allVerified.reduce((sum, r) => sum + (Array.isArray(r.drawings) ? r.drawings.length : 0), 0);
                        await idbPutRecord(db, STORE_META, {
                            key: 'migration_v1',
                            status: 'verified',
                            migratedAt: new Date().toISOString(),
                            stockCount: allVerified.length,
                            totalDrawings,
                            legacyPreserved: true
                        });
                    }

                    idbVerified = true;
                    storageMode = 'indexeddb';
                    lastError = null;
                    await hydrateFromIdb();
                    return { ok: true, mode: storageMode, stockCount: memOrder.length };
                } catch (err) {
                    // Step 8: 실패 시 localStorage 원본을 건드리지 않고 안전 폴백
                    idbVerified = false;
                    storageMode = 'localStorage-fallback';
                    lastError = err ? String(err.message || err) : 'IDB error';
                    return { ok: false, mode: storageMode, error: lastError };
                }
            })();
            return migrationPromise;
        }

        function getForStock(code) {
            const k = normCode(code);
            if (!k) return [];
            const arr = memItems[k];
            return Array.isArray(arr) ? cloneShapes(arr) : [];
        }

        function saveForStock(code, list, opts = {}) {
            const k = normCode(code);
            if (!k) return Promise.resolve({ ok: false, reason: 'empty-code' });
            const clean = cloneShapes(Array.isArray(list) ? list : []);
            const prevMeta = memRevs[k] || { rev: 0, updatedAt: 0, tabId: '' };
            const nextRev = prevMeta.rev + 1;
            const nowTs = Date.now();

            // 메모리 즉시 반영 (30개 절단·40종목 삭제 없음)
            if (clean.length === 0) {
                delete memItems[k];
                memOrder = memOrder.filter((x) => x !== k);
            } else {
                memItems[k] = clean;
                memOrder = [k, ...memOrder.filter((x) => x !== k)];
            }
            memRevs[k] = { rev: nextRev, updatedAt: nowTs, tabId: TAB_ID };

            const onError = (err) => {
                lastError = err ? String(err.message || err) : 'save-failed';
                if (typeof opts.onError === 'function') opts.onError(lastError);
                return { ok: false, error: lastError, mode: storageMode };
            };

            return init().then(async () => {
                if (idbVerified && dbInstance) {
                    try {
                        // 다중 탭 동일 종목 충돌 감지: 저장 직전 IDB 최신 리비전 확인
                        let conflictDetected = false;
                        const remoteRec = await idbGetOne(dbInstance, STORE_DRAWINGS, k);
                        if (remoteRec && remoteRec.tabId && remoteRec.tabId !== TAB_ID && Number(remoteRec.rev || 0) > prevMeta.rev) {
                            conflictDetected = true;
                        }
                        const finalRev = Math.max(nextRev, Number(remoteRec && remoteRec.rev ? remoteRec.rev : 0) + 1);
                        memRevs[k].rev = finalRev;
                        if (clean.length === 0) {
                            await idbDeleteRecord(dbInstance, STORE_DRAWINGS, k);
                        } else {
                            await idbPutRecord(dbInstance, STORE_DRAWINGS, {
                                code: k,
                                drawings: clean,
                                updatedAt: nowTs,
                                rev: finalRev,
                                tabId: TAB_ID
                            });
                        }
                        writeLegacyMirrorBestEffort();
                        notifyTabs({ type: 'stock-update', code: k, rev: finalRev, updatedAt: nowTs });
                        return { ok: true, mode: 'indexeddb', count: clean.length, stockCount: memOrder.length, conflict: conflictDetected };
                    } catch (err) {
                        const mirOk = writeLegacyMirrorBestEffort();
                        if (mirOk) {
                            notifyTabs({ type: 'stock-update', code: k, rev: nextRev, updatedAt: nowTs });
                            return { ok: true, mode: 'localStorage-fallback', count: clean.length, warning: String(err && err.message || err) };
                        }
                        return onError(err);
                    }
                } else {
                    const ok = writeLegacyMirrorBestEffort();
                    if (!ok) {
                        return onError(new Error('브라우저 저장 공간이 부족합니다. 데이터 보관함에서 JSON 백업을 권장합니다.'));
                    }
                    notifyTabs({ type: 'stock-update', code: k, rev: nextRev, updatedAt: nowTs });
                    return { ok: true, mode: 'localStorage-fallback', count: clean.length, stockCount: memOrder.length };
                }
            }).catch(onError);
        }

        function exportAllSync() {
            const items = {};
            const order = [];
            memOrder.forEach((k) => {
                if (Array.isArray(memItems[k]) && memItems[k].length > 0) {
                    order.push(k);
                    items[k] = cloneShapes(memItems[k]);
                }
            });
            Object.keys(memItems).forEach((k) => {
                if (!items[k] && Array.isArray(memItems[k]) && memItems[k].length > 0) {
                    order.push(k);
                    items[k] = cloneShapes(memItems[k]);
                }
            });
            return { _schema: 'dajavata_drawings_v2', order, items };
        }

        function getDrawnCodes() {
            const set = new Set();
            Object.keys(memItems).forEach((k) => {
                if (Array.isArray(memItems[k]) && memItems[k].length > 0) set.add(k);
            });
            return set;
        }

        async function importAll(rawData, opts = {}) {
            let parsed = rawData;
            if (typeof parsed === 'string') {
                try { parsed = JSON.parse(parsed); } catch (e) {
                    return { ok: false, error: '손상된 작도 JSON 형식입니다 (기존 데이터 보존됨).' };
                }
            }
            const normalized = normalizeRawPayload(parsed);
            if (!normalized) {
                return { ok: false, error: '유효하지 않은 작도 백업 구조입니다 (기존 데이터 보존됨).' };
            }
            const merge = !!opts.merge;
            const prevSnapshot = exportAllSync();
            try {
                const nextItems = merge ? Object.assign(Object.create(null), prevSnapshot.items) : Object.create(null);
                const nextOrder = merge ? prevSnapshot.order.slice() : [];
                const nextSeen = new Set(nextOrder);
                normalized.order.forEach((k) => {
                    const arr = normalized.items[k];
                    if (Array.isArray(arr) && arr.length > 0) {
                        nextItems[k] = cloneShapes(arr);
                        if (!nextSeen.has(k)) {
                            nextSeen.add(k);
                            nextOrder.push(k);
                        }
                    }
                });

                await init();
                if (idbVerified && dbInstance) {
                    // 기존 IDB 중 제거 대상 삭제(비병합 시) + 전체 쓰기
                    if (!merge) {
                        const oldRecs = await idbGetAll(dbInstance, STORE_DRAWINGS);
                        for (const r of oldRecs) {
                            const rk = normCode(r && r.code);
                            if (rk && !nextItems[rk]) {
                                await idbDeleteRecord(dbInstance, STORE_DRAWINGS, rk);
                            }
                        }
                    }
                    const nowTs = Date.now();
                    for (let i = 0; i < nextOrder.length; i++) {
                        const k = nextOrder[i];
                        await idbPutRecord(dbInstance, STORE_DRAWINGS, {
                            code: k,
                            drawings: nextItems[k],
                            updatedAt: nowTs - i,
                            rev: ((memRevs[k] && memRevs[k].rev) || 0) + 1,
                            tabId: TAB_ID
                        });
                    }
                }

                Object.keys(memItems).forEach((k) => { delete memItems[k]; });
                nextOrder.forEach((k) => {
                    memItems[k] = cloneShapes(nextItems[k]);
                    memRevs[k] = { rev: ((memRevs[k] && memRevs[k].rev) || 0) + 1, updatedAt: Date.now(), tabId: TAB_ID };
                });
                memOrder = nextOrder;
                writeLegacyMirrorBestEffort();
                notifyTabs({ type: 'bulk-import', stockCount: memOrder.length });
                return { ok: true, stockCount: memOrder.length, totalDrawings: memOrder.reduce((s, k) => s + memItems[k].length, 0) };
            } catch (err) {
                // 복원 중 오류 시 기존 메모리/저장소 원본 보호
                Object.keys(memItems).forEach((k) => { delete memItems[k]; });
                prevSnapshot.order.forEach((k) => { memItems[k] = cloneShapes(prevSnapshot.items[k]); });
                memOrder = prevSnapshot.order.slice();
                return { ok: false, error: err ? String(err.message || err) : 'import-failed' };
            }
        }

        function getStatus() {
            let totalDrawings = 0;
            memOrder.forEach((k) => {
                if (Array.isArray(memItems[k])) totalDrawings += memItems[k].length;
            });
            return {
                mode: storageMode,
                idbVerified,
                stockCount: memOrder.length,
                totalDrawings,
                tabId: TAB_ID,
                lastError
            };
        }

        // 백그라운드 자동 안전 이전 시작
        init();

        return {
            init,
            ready: () => init(),
            getForStock,
            saveForStock,
            exportAllSync,
            importAll,
            getDrawnCodes,
            getStatus,
            normalizeRawPayload
        };
    })();
    window.DajavataDrawingsVault = DrawingsVault;

    function escHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getKstIsoDate(offsetDays = 0) {
        try {
            const dt = new Date(Date.now() + offsetDays * 86400000);
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            }).formatToParts(dt);
            const y = parts.find(p => p.type === 'year')?.value || String(new Date().getFullYear());
            const m = parts.find(p => p.type === 'month')?.value || '01';
            const d = parts.find(p => p.type === 'day')?.value || '01';
            return `${y}-${m}-${d}`;
        } catch (e) {
            const kstMs = Date.now() + (9 * 3600 + offsetDays * 86400) * 1000;
            return new Date(kstMs).toISOString().split('T')[0];
        }
    }

    function getKstTodayParts() {
        const iso = getKstIsoDate(0);
        const [y, m, d] = iso.split('-').map(Number);
        const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        return { year: y, month: m - 1, date: d, dow, iso };
    }

    function parseIsoUtcMs(iso) {
        const m = String(iso || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (!m) return NaN;
        return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }

    const SAMPLE_JOURNAL_TEMPLATE = {
        id: "journal-sample-1",
        isSample: true,
        entryDate: getKstIsoDate(-2),
        exitDate: getKstIsoDate(-1),
        stockName: "SK하이닉스",
        stockCode: "000660",
        market: "KOSPI",
        setup: "신고점 돌파",
        entryPrice: 185000,
        exitPrice: 194000,
        stopLoss: 181000,
        shares: 25,
        pnlAmount: 225000,
        realizedR: 2.25,
        ruleCompliance: "Yes",
        mistakes: [],
        notes: "HBM 수급 지속 확인 후 돌파 구간에 정석 진입. 1차 목표가 도달 시 계획대로 분할 익절 완료.",
        reviewed: true
    };

    const SAMPLE_SKIP_TEMPLATE = {
        id: "skip-sample-1",
        isSample: true,
        date: getKstIsoDate(0),
        stockName: "삼천당제약",
        intendedSetup: "시초가 갭상승 추격",
        reason: "시초 갭이 +7% 이상 과도하게 떠서 손절폭 대비 손익비가 1:1도 나오지 않아 뇌동매매를 참고 비진입함.",
        marketContext: "외인 선물 매도세 강한 장세"
    };

    function isUntouchedSampleJournal(j) {
        if (!j) return false;
        if (j.isSample === true) return true;
        return j.id === 'journal-sample-1'
            && String(j.stockName || '').trim() === 'SK하이닉스'
            && Number(j.entryPrice) === 185000
            && Number(j.exitPrice) === 194000
            && Number(j.stopLoss) === 181000
            && Number(j.shares) === 25;
    }

    function isUntouchedSampleSkip(s) {
        if (!s) return false;
        if (s.isSample === true) return true;
        return s.id === 'skip-sample-1'
            && String(s.stockName || '').trim() === '삼천당제약'
            && String(s.intendedSetup || '').trim() === '시초가 갭상승 추격';
    }

    function isReplayJournal(j) {
        if (!j || typeof j !== 'object') return false;
        const idStr = String(j.id || '');
        return j.isReplay === true || idStr.startsWith('blind_') || idStr.startsWith('journal-replay-');
    }

    function normalizeLegacyReplayJournal(j) {
        if (!isReplayJournal(j)) return j;
        const out = { ...j, isReplay: true, status: 'snapshot', shares: 0, pnlAmount: 0 };
        if (!out.stockName && out.ticker) {
            out.stockName = String(out.ticker).replace(/\s*\([^)]*\)\s*$/, '').trim() || String(out.ticker);
        }
        if (!out.stockCode && out.code) out.stockCode = String(out.code).trim();
        if (!out.notes && out.memo) out.notes = String(out.memo);
        if (!out.entryDate && out.date) out.entryDate = String(out.date);
        if (!out.exitDate && out.date) out.exitDate = String(out.date);
        if (!out.setup) out.setup = '블라인드 드릴 복기';
        if (out.realizedR === undefined || out.realizedR === 0) out.realizedR = null;
        return out;
    }

    function getRealJournal(db) {
        return ((db && db.journal) || []).filter(j => !isUntouchedSampleJournal(j)).map(normalizeLegacyReplayJournal);
    }

    function isClosedTrade(j) {
        return !!j
            && !isUntouchedSampleJournal(j)
            && !isReplayJournal(j)
            && j.status !== 'snapshot'
            && Number(j.shares || 0) > 0
            && String(j.exitDate || '').trim() !== '';
    }

    function getClosedJournal(db) {
        return ((db && db.journal) || []).filter(isClosedTrade);
    }

    function sortJournalChronological(list) {
        return (list || []).slice().reverse().sort((a, b) => {
            const da = String((a && (a.exitDate || a.entryDate)) || '');
            const db = String((b && (b.exitDate || b.entryDate)) || '');
            return da.localeCompare(db);
        });
    }

    function getRealSkipLogs(db) {
        return ((db && db.skipLogs) || []).filter(s => !isUntouchedSampleSkip(s));
    }

    const TRADER_KOSPI_NON_ZERO = new Set([
        '105560', '108670', '111770', '128940', '138040', '139480', '161390', '161890',
        '175330', '180640', '192080', '204320', '207940', '214320', '241560', '251270',
        '259960', '267250', '267260', '271560', '272210', '282330', '285130', '298040',
        '302440', '316140', '323410', '326030', '329180', '336260', '352820', '361610',
        '373220', '377300', '383220', '402340', '450080', '454910'
    ]);

    function resolveTraderKrMarket(stock) {
        const m = String((stock && stock.market) || '').trim().toUpperCase();
        if (m.includes('KOSPI')) return 'KOSPI';
        if (m.includes('KOSDAQ')) return 'KOSDAQ';
        const code = String((stock && stock.code) || '').trim();
        if (window.allStocks && Array.isArray(window.allStocks)) {
            const hit = window.allStocks.find(x => x && String(x.code) === code && x.market);
            if (hit && hit.market) return String(hit.market).toUpperCase();
        }
        if (TRADER_KOSPI_NON_ZERO.has(code)) return 'KOSPI';
        return 'KRX';
    }

    function isUsStockSafe(stockOrCode) {
        if (typeof window.dajavataIsUsStock === 'function') {
            try { return !!window.dajavataIsUsStock(stockOrCode); } catch (e) {}
        }
        if (!stockOrCode) return false;
        let code = '';
        let market = '';
        let currency = '';
        if (typeof stockOrCode === 'object') {
            code = String(stockOrCode.code || stockOrCode.symbol || stockOrCode.stockCode || '').trim().toUpperCase();
            market = String(stockOrCode.market || stockOrCode.exchange || '').trim().toUpperCase();
            currency = String(stockOrCode.currency || '').trim().toUpperCase();
        } else {
            code = String(stockOrCode).trim().toUpperCase();
        }
        if (currency === 'KRW' || /\b(KOSPI|KOSDAQ|KONEX|KRX)\b/.test(market)) return false;
        if (/^\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code)) return false;
        if (currency === 'USD' || /\b(NASDAQ|NYSE|AMEX|US|NMS|NYQ|ASE|ARCA|BATS)\b/.test(market)) return true;
        return /^[A-Z][A-Z0-9.\-^=]{0,11}$/.test(code);
    }

    function getLiveBusQuote(code) {
        try {
            const c = String(code || '').trim().toUpperCase();
            if (!c) return null;
            const q = window.DajavataLiveQuotes?.getStockQuote?.(c);
            if (!q || typeof q !== 'object') return null;
            const pxRaw = q.price != null ? q.price : q.current_price;
            const px = (pxRaw !== undefined && pxRaw !== null && pxRaw !== '') ? Number(pxRaw) : NaN;
            const chgRaw = q.chg != null ? q.chg : (q.day1 != null ? q.day1 : q.changeRate);
            const chg = (chgRaw !== undefined && chgRaw !== null && chgRaw !== '') ? Number(chgRaw) : NaN;
            if (!(Number.isFinite(px) && px > 0) && !Number.isFinite(chg)) return null;
            return {
                price: (Number.isFinite(px) && px > 0) ? px : null,
                chg: Number.isFinite(chg) ? chg : null
            };
        } catch (e) {
            return null;
        }
    }

    function normalizeCalcParams(raw = {}) {
        const p = (raw && typeof raw === 'object') ? raw : {};
        const code = String(p.code || p.symbol || '').trim();
        const stockName = String(p.stockName || p.name || p.symbol || p.code || '').trim();
        const market = String(p.market || '').trim().toUpperCase();
        const rawAsset = String(p.assetType || '').trim().toLowerCase();
        const isKr6Code = /^\d{6}$/.test(code) || /^[0-9][0-9A-Z]{5}$/.test(code.toUpperCase());
        const detectedUs = isUsStockSafe({ code, market, currency: p.currency });
        let assetType = rawAsset;
        if (isKr6Code && assetType === 'us') {
            assetType = 'krx';
        }
        // [v178 B-08/B-10] Preserve crypto_krw assetType & auto-detect KRW-* Upbit coins on handoff
        if (code.toUpperCase().startsWith('KRW-') && (!assetType || assetType === 'krx')) {
            assetType = 'crypto_krw';
        }
        if (!['krx', 'us', 'futures', 'crypto', 'crypto_krw', 'custom'].includes(assetType)) {
            assetType = detectedUs ? 'us' : 'krx';
        }
        const entryRaw = (p.entryPrice !== undefined && p.entryPrice !== '') ? p.entryPrice : p.entry;
        const stopRaw = (p.stopPrice !== undefined && p.stopPrice !== '') ? p.stopPrice : p.stop;
        const targetRaw = (p.targetPrice !== undefined && p.targetPrice !== '') ? p.targetPrice : p.target;
        const entryNum = Number(entryRaw);
        const stopNum = Number(stopRaw);
        const targetNum = Number(targetRaw);
        const hasValidEntry = Number.isFinite(entryNum) && entryNum > 0;
        const hasValidStop = Number.isFinite(stopNum) && stopNum > 0;
        const hasValidTarget = Number.isFinite(targetNum) && targetNum > 0;
        // [v138 P0-07] Only treat as stock/price external handoff when stock identity OR price fields are actually provided
        const hasStockIdentity = Boolean(code || stockName);
        const isExternalHandoff = hasStockIdentity || hasValidEntry || hasValidStop || hasValidTarget;
        const riskMultiplier = (Number.isFinite(Number(p.riskMultiplier)) && Number(p.riskMultiplier) > 0) ? Number(p.riskMultiplier) : '';
        const rawDir = String(p.direction || '').trim().toLowerCase();
        let direction = rawDir === 'short' ? 'Short' : (rawDir === 'long' ? 'Long' : '');
        if (!direction && assetType !== 'krx' && hasValidEntry && hasValidStop) {
            direction = stopNum > entryNum ? 'Short' : 'Long';
        }
        if (assetType === 'krx') direction = 'Long';
        return {
            assetType,
            code,
            symbol: code || stockName,
            stockName,
            market: market || (assetType === 'crypto_krw' ? 'UPBIT' : (assetType === 'us' ? 'NASDAQ' : 'KOSPI')),
            currency: assetType === 'us' ? 'USD' : (assetType === 'crypto' ? 'USDT' : 'KRW'),
            direction: direction || 'Long',
            timeframe: String(p.timeframe || '').trim(),
            requestedTimeframe: String(p.requestedTimeframe || '').trim(),
            source: String(p.source || '').trim(),
            entryPrice: hasValidEntry ? entryNum : '',
            stopPrice: hasValidStop ? stopNum : '',
            targetPrice: hasValidTarget ? targetNum : '',
            riskMultiplier,
            riskValue: (Number.isFinite(Number(p.riskValue)) && Number(p.riskValue) > 0) ? Number(p.riskValue) : '',
            isExternalHandoff,
            hasValidExternalPrices: hasValidEntry && hasValidStop,
        };
    }

    // 기본 초기 데이터 (최초 접속 시 빈 화면 대신 실전 가이드용 데이터 제공)
    const DEFAULT_DATA = {
        profile: {
            accountBalance: 10000000, // 기본 원화 예수금 1천만원
            usdAccountBalance: 10000, // 기본 달러 운용자산 $10,000
            defaultRiskPercent: 1.0,  // 거래당 1R = 1% (10만원)
            maxHeatPct: 5.0,          // 최대 Portfolio Heat 한도 (%)
            dailyLossLimitR: 2.0,     // 일일 최대 손실 한도 (R)
            taxRate: 0.20,            // 2026 국내 주식 거래세 0.20% (ETF 0.00%)
            feeRate: 0.015,           // 증권사 위탁수수료 0.015%
            nextFocusTask: "손절 원칙 엄수 및 1회 거래당 1R(10만원) 리스크 한도 준수하기"
        },
        focusList: [
            { id: 1, text: "장 시작 전 코스피/코스닥 지수 흐름 및 외인·기관 수급 확인", done: true },
            { id: 2, text: "진입 전 반드시 손절 기준가와 손익비(최소 1:2 이상) 먼저 계산", done: false },
            { id: 3, text: "돌파 매매 시 5분봉 거래대금 실린 거래 확인 후 진입", done: false },
            { id: 4, text: "1일 최대 허용 손실(2R) 도달 시 당일 모든 HTS/MTS 끄고 종료", done: false }
        ],
        sessionNotes: "코스피 2,600선 지지 테스트 중. 반도체 및 2차전지 주도 섹터 수급 전환 여부 관찰.",
        plans: [
            {
                id: "plan-sample-1",
                isSample: true,
                createdAt: new Date().toISOString(),
                market: "KOSDAQ",
                stockName: "원익IPS",
                stockCode: "240810",
                direction: "Long",
                timeframe: "스윙 (1~2주)",
                keyLevel: "32,500원 주요 지지대",
                setup: "눌림목 반등",
                invalidation: "31,800원 이탈 시 기계적 손절",
                entryTrigger: "32,800원 부근 거래량 실린 양봉 마감 시",
                thesis: "반도체 장비 사이클 턴어라운드 및 전고점 돌파 후 1차 지지선 테스트 구간",
                version: "v1",
                status: "진행중", // 초안, 진행중, 완료, 취소
                locked: true,
                checklist: [
                    { label: "상위 타임프레임(일봉/주봉) 추세 일치 여부", checked: true },
                    { label: "주요 매물대 및 지지/저항 라인 확인", checked: true },
                    { label: "손익비 최소 1:2 이상 확보", checked: true },
                    { label: "1회 거래당 1R 리스크 한도(10만원) 준수", checked: true }
                ],
                riskCalc: {
                    entryPrice: 32800,
                    stopLoss: 31800,
                    targetPrice: 35500,
                    capital: 10000000,
                    riskPercent: 1.0,
                    riskAmount: 100000,
                    shares: 100,
                    totalAmount: 3280000,
                    portfolioPercent: 32.8,
                    rrRatio: 2.7
                }
            }
        ],
        journal: [],
        skipLogs: []
    };

    // -------------------------------------------------------------
    // STORAGE ENGINE (Local-First via LocalStorage)
    // -------------------------------------------------------------
    function escTwHtml(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function csvTwSafe(v) {
        let s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
    }
    function cloneDefaultData() {
        return JSON.parse(JSON.stringify(DEFAULT_DATA));
    }

    const Storage = {
        load() {
            try {
                const raw = localStorage.getItem(DB_KEY);
                if (!raw) {
                    const fresh = cloneDefaultData();
                    this.save(fresh);
                    return fresh;
                }
                const parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return cloneDefaultData();
                }
                const base = cloneDefaultData();
                const mergedJournal = Array.isArray(parsed.journal) ? parsed.journal.slice() : base.journal.slice();
                if (Array.isArray(parsed.journals) && parsed.journals.length) {
                    const seenJ = new Set(mergedJournal.map(x => x && x.id));
                    parsed.journals.forEach(x => {
                        if (x && x.id && !seenJ.has(x.id) && String(x.id).startsWith('journal-replay-')) {
                            seenJ.add(x.id);
                            mergedJournal.unshift({ ...x, isReplay: true });
                        }
                    });
                }
                const mergedFocus = Array.isArray(parsed.focusList) ? parsed.focusList.slice() : base.focusList.slice();
                if (Array.isArray(parsed.checklist) && parsed.checklist.length) {
                    const seenF = new Set(mergedFocus.map(x => String(x && x.text || '').trim()));
                    parsed.checklist.forEach(x => {
                        const txt = String(x && x.text || '').trim();
                        if (txt && !seenF.has(txt) && String(x.id || '').startsWith('chk-book-')) {
                            seenF.add(txt);
                            mergedFocus.unshift({ id: x.id, text: txt, done: !!x.checked });
                        }
                    });
                }
                return Object.assign(base, parsed, {
                    profile: Object.assign(base.profile || {}, (parsed.profile && typeof parsed.profile === 'object') ? parsed.profile : {}),
                    plans: Array.isArray(parsed.plans) ? parsed.plans : base.plans,
                    journal: mergedJournal,
                    skipLogs: Array.isArray(parsed.skipLogs) ? parsed.skipLogs : base.skipLogs,
                    focusList: mergedFocus,
                });
            } catch (e) {
                console.error("Storage load error, returning default data:", e);
                return cloneDefaultData();
            }
        },
        save(data) {
            try {
                localStorage.setItem(DB_KEY, JSON.stringify(data));
                return true;
            } catch (e) {
                console.error("Storage save error:", e);
                alert("로컬 저장 공간이 부족하거나 저장이 제한되어 있습니다.");
                return false;
            }
        },
        exportJSON() {
            const data = this.load();
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const dateStr = getKstIsoDate(0).replace(/-/g, '');
            a.href = url;
            a.download = `dajavata_trading_backup_${dateStr}.json`;
            a.click();
            URL.revokeObjectURL(url);
            try { localStorage.setItem('dajavata_trader_last_backup_ts', String(Date.now())); } catch (e) {}
        },
        WORKSPACE_VAULT_KEYS: [
            { key: DB_KEY, label: '트레이더 룸 (시나리오·일지·체크)', type: 'json' },
            { key: 'dajavata_watchlist_v1', label: '실시간 워치리스트·TP/SL', type: 'json' },
            { key: 'dajavata_custom_screeners_v1', label: '나만의 조건검색식', type: 'json' },
            { key: 'dajavata_scr_delta_v1', label: '스크리너 전일 대비 스냅샷', type: 'json' },
            { key: 'dajavata_user_drawings_v1', label: 'AI 차트 스캐너 작도 전체', type: 'json' },
            { key: 'dajavata_ql_user_presets_v1', label: '차트 지표 커스텀 프리셋', type: 'json' },
            { key: 'dajavata_price_alerts_v1', label: '차트 로컬 가격 알림', type: 'json' },
            { key: 'dajavata_xray_state_v1', label: '포트폴리오 X-Ray 설정', type: 'json' },
            { key: 'dajavata_calc_suite_v1', label: '물타기·양도세·배당 계산기', type: 'json' },
            { key: 'dajavata_routine_prefs_v1', label: '1분 루틴 데스크 설정', type: 'json' },
            { key: 'dajavata_routine_check_v1', label: '데일리 루틴 체크 기록', type: 'json' },
            { key: 'dajavata_news_watch_v1', label: '실시간 속보 관심 키워드', type: 'json' },
            { key: 'dajavata_stock_notes_v1', label: '종목별 개인 메모 노트', type: 'json' },
            { key: 'dajavata_news_bookmarks_v1', label: '속보·공시 북마크', type: 'json' },
            { key: 'dajavata_news_pref_v1', label: '뉴스 와이어 필터 설정', type: 'json' },
            { key: 'dajavata_recent_stocks_v1', label: 'Ctrl+K 최근 조회 종목', type: 'json' },
            { key: 'dajavata_crypto_fund_cap_v1', label: '크립토 데스크 투입 원금', type: 'string' },
            { key: 'dajavata_crypto_fund_fee_v1', label: '크립토 데스크 왕복 수수료', type: 'string' },
            { key: 'dajavata_chart_quant_lab_v1', label: '차트 퀀트랩 활성 지표', type: 'json' },
            { key: 'dajavata_chart_quant_lab_v2', label: '차트 퀀트랩 V2 (TV TOP 15)', type: 'json' },
            { key: 'dajavata_chart_quant_lab_v2_ui', label: '차트 퀀트랩 V2 오실레이터 UI', type: 'json' },
            { key: 'dajavata_chart_quant_lab_v3', label: '차트 퀀트랩 V3 (AI·구조·확률)', type: 'json' },
            { key: 'dajavata_split_mtf_prefs_v1', label: '2분할 MTF 지표·RSI 설정', type: 'json' },
            { key: 'dajavata_chart_height_v1', label: '차트 캔버스 높이', type: 'raw' },
            { key: 'dajavata_log_scale_v1', label: '차트 로그 스케일 설정', type: 'raw' },
            { key: 'dajavata_show_vrvp_v1', label: '차트 매물대(VRVP) 표시', type: 'raw' },
            { key: 'dajavata_show_investor_accum_v1', label: '투자자 매집대 표시', type: 'raw' },
            { key: 'dajavata_accum_entities_v1', label: '투자자 매집 주체 선택', type: 'json' },
            { key: 'dajavata_accum_period_v1', label: '투자자 매집 기간', type: 'raw' },
            { key: 'dajavata_cloud_types_v1', label: '구름대 지표 타입 설정', type: 'json' },
            { key: 'dajavata_cloud_show_all_v1', label: '구름대 전체 표시 설정', type: 'raw' },
            { key: 'dajavata_read_articles_v1', label: '읽은 칼럼·인사이트 기록', type: 'json' },
            { key: 'dajavata_chart_workspace_v1', label: '차트 스캐너 워크스페이스 레이아웃', type: 'json' },
            { key: 'dajavata_reader_font_v1', label: '칼럼·인사이트 리더 글자 크기', type: 'raw' },
            { key: 'dajavata_news_read_v1', label: '읽은 실시간 속보·공시 기록', type: 'json' },
            { key: 'dajavata_theme', label: '다크 / 라이트 테마 설정', type: 'raw' },
            { key: 'dajavata_user_lang', label: 'UI 표시 언어 설정 (KR/EN)', type: 'raw' },
            { key: 'dajavata_alpha_user_v1', label: '알파 라운지 닉네임·프로필', type: 'json' },
            { key: 'dajavata_show_my_pos_v1', label: '차트 내 평단가·포지션 선 표시', type: 'raw' },
            { key: 'dajavata_recent_compares_v1', label: '차트 최근 비교 종목 기록', type: 'json' },
            { key: 'dajavata_unlocked_vault_ids_v1', label: '잠금 해제한 알파 볼트 기록', type: 'json' },
            { key: 'dajavata_liked_ids_v1', label: '알파 라운지 좋아요 기록', type: 'json' },
            { key: 'dajavata_visit_streak_v1', label: '연속 방문 스트릭 기록', type: 'json' },
            { key: 'dajavata_thesis_checks_v1', label: '종목별 투자 논리 · 킬스위치 규칙', type: 'json' },
            { key: 'dajavata_theme_cap_v1', label: '테마 집중도 한도 설정', type: 'raw' },
            { key: 'dajavata_ind_bar_collapsed_v1', label: '차트 보조지표 바 접기 설정', type: 'raw' },
            { key: 'dajavata_formula_vault_v1', label: '커스텀 수식 스튜디오 저장고 (IndexedDB)', type: 'json' },
            { key: 'dajavata_multichart_v1', label: '4·6분할 멀티차트 워크스페이스 설정', type: 'json' },
            { key: 'dajavata_books_prefs_v1', label: '투자 서재 독서 상태 · 별점 · 메모', type: 'json' },
            { key: 'dajavata_cs_tabs_v1', label: '차트 스캐너 열린 종목 멀티탭', type: 'json' },
            { key: 'dajavata_color_flags_v1', label: '관심종목 4색 우선순위 깃발', type: 'json' },
            { key: 'dajavata_quick_bookmarks_v1', label: '트레이더 퀵 바로가기 북마크', type: 'json' },
            { key: 'dajavata_workspace_prefs_v1', label: '화면 커스텀(OLED·차트색상·유형)', type: 'json' },
            { key: 'dajavata_kimp_alerts_v1', label: '크립토 로컬 김프 목표 알림', type: 'json' },
            { key: 'dajavata_wl_sections_v1', label: '워치리스트 사용자 섹션 폴더', type: 'json' },
            { key: 'dajavata_tv_dock_hidden_v1', label: '우측 유틸리티 독 표시 설정', type: 'raw' },
            { key: 'dajavata_review_ack_v1', label: '내 종목 오늘의 검토 큐 확인 기록', type: 'json' },
            { key: 'dajavata_replay_debrief_v1', label: '블라인드 리플레이 복기 카드 (실매매 분리)', type: 'json' },
            { key: 'dajavata_tv2_prodraw_v1', label: 'TV2 프로 작도 (피보나치·회귀채널·피치포크)', type: 'json' },
            { key: 'dajavata_tv2_vp_v1', label: 'FRVP / 앵커드 매물대(Volume Profile)', type: 'json' },
            { key: 'dajavata_blind_stats_v1', label: '블라인드 리플레이 훈련 누적 통계', type: 'json' },
            { key: 'dajavata_fav_draw_tools_v1', label: '즐겨찾기 드로잉 툴바 핀 설정', type: 'json' },
            { key: 'dajavata_tv_events_v1', label: '차트 이벤트 마커 표시 설정', type: 'raw' },
            { key: 'dajavata_tv_sessions_v1', label: '차트 장중 세션 구분선 설정', type: 'raw' },
            { key: 'dajavata_tv2_prevclose_v1', label: '차트 전일 종가 기준선 설정', type: 'raw' }
        ],
        ROLLBACK_KEY: 'dajavata_vault_rollback_v1',
        sanitizeTraderDb(rawObj) {
            // [v203 P2] Strip unsafe characters from record IDs on import/sync to block DOM attribute breakout
            const cleanId = (v, fallback) => {
                const s = String(v == null ? '' : v).replace(/[^A-Za-z0-9_:-]/g, '').slice(0, 64);
                return s || fallback;
            };
            const filterObjs = (arr, prefix) => Array.isArray(arr)
                ? arr.filter(x => x && typeof x === 'object' && !Array.isArray(x)).map((x, idx) => (
                    x.id !== undefined ? { ...x, id: cleanId(x.id, `${prefix}-${idx}`) } : x
                ))
                : [];
            const base = cloneDefaultData();
            if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return base;
            return Object.assign(base, rawObj, {
                profile: Object.assign(base.profile || {}, (rawObj.profile && typeof rawObj.profile === 'object' && !Array.isArray(rawObj.profile)) ? rawObj.profile : {}),
                plans: rawObj.plans !== undefined ? filterObjs(rawObj.plans, 'plan') : base.plans,
                journal: rawObj.journal !== undefined ? filterObjs(rawObj.journal, 'jrn').map(normalizeLegacyReplayJournal) : base.journal,
                skipLogs: rawObj.skipLogs !== undefined ? filterObjs(rawObj.skipLogs, 'skip') : base.skipLogs,
                focusList: rawObj.focusList !== undefined ? filterObjs(rawObj.focusList, 'chk') : base.focusList,
            });
        },
        redactFormulaVaultForVisitor(obj) {
            // [v138 P1-01 / v153 P1-14] Public Formula Privacy: zero raw formula code, while preserving safe visitor styleOverrides
            if (!obj || typeof obj !== 'object') return obj;
            const ownerMode = !!(window.ChartFormulaStudio && typeof window.ChartFormulaStudio.isOwnerStudio === 'function' && window.ChartFormulaStudio.isOwnerStudio());
            if (ownerMode) return obj;
            const arr = Array.isArray(obj.formulas) ? obj.formulas : (Array.isArray(obj) ? obj : null);
            if (!arr) return obj;
            const pickStyleOverrides = (f) => {
                if (f.styleOverrides && typeof f.styleOverrides === 'object') {
                    const so = f.styleOverrides;
                    const safeSo = {};
                    if (Array.isArray(so.plots)) safeSo.plots = so.plots.map(pl => pl ? ({ color: pl.color, negColor: pl.negColor, style: pl.style, width: pl.width, visible: pl.visible, enabled: pl.enabled }) : null);
                    if (so.fill && typeof so.fill === 'object') safeSo.fill = { enabled: so.fill.enabled, upColor: so.fill.upColor, downColor: so.fill.downColor };
                    ['fillColor', 'fillColor2', 'showSignals', 'color', 'bullColor', 'bearColor', 'buyColor', 'sellColor', 'shape', 'alpha'].forEach(k => { if (so[k] !== undefined) safeSo[k] = so[k]; });
                    if (Array.isArray(so.rules)) safeSo.rules = so.rules.map(r => r ? ({ color: r.color, enabled: r.enabled }) : null);
                    return Object.keys(safeSo).length ? safeSo : null;
                }
                if (f.userStyled) {
                    const safeSo = {};
                    if (Array.isArray(f.plots)) safeSo.plots = f.plots.map(pl => pl ? ({ color: pl.color, negColor: pl.negColor, style: pl.style, width: pl.width, visible: pl.visible, enabled: pl.enabled }) : null);
                    if (f.fill && typeof f.fill === 'object') safeSo.fill = { enabled: f.fill.enabled, upColor: f.fill.upColor, downColor: f.fill.downColor };
                    ['fillColor', 'fillColor2', 'showSignals', 'color', 'bullColor', 'bearColor', 'buyColor', 'sellColor', 'shape', 'alpha'].forEach(k => { if (f[k] !== undefined) safeSo[k] = f[k]; });
                    if (Array.isArray(f.rules)) safeSo.rules = f.rules.map(r => r ? ({ color: r.color, enabled: r.enabled }) : null);
                    return Object.keys(safeSo).length ? safeSo : null;
                }
                return null;
            };
            const safeList = arr.map(f => {
                if (!f || typeof f !== 'object' || !f.id) return null;
                const entry = {
                    id: f.id,
                    name: f.name || f.id,
                    kind: f.kind || 'indicator',
                    libraryRef: true,
                    params: (f.params && typeof f.params === 'object') ? { ...f.params } : {}
                };
                const so = pickStyleOverrides(f);
                if (so) entry.styleOverrides = so;
                return entry;
            }).filter(Boolean);
            return Array.isArray(obj) ? safeList : { ...obj, formulas: safeList };
        },
        collectWorkspaceStores() {
            const stores = {};
            this.WORKSPACE_VAULT_KEYS.forEach(({ key, type }) => {
                try {
                    if (key === 'dajavata_user_drawings_v1' && window.DajavataDrawingsVault) {
                        const exported = window.DajavataDrawingsVault.exportAllSync();
                        if (exported && exported.order && exported.order.length > 0) {
                            stores[key] = exported;
                            return;
                        }
                    }
                    if (key === 'dajavata_formula_vault_v1' && window.ChartFormulaVault) {
                        const exportedF = window.ChartFormulaVault.exportAllSync();
                        if (exportedF && ((exportedF.formulas && exportedF.formulas.length > 0) || (exportedF.favorites && exportedF.favorites.length > 0))) {
                            stores[key] = this.redactFormulaVaultForVisitor(exportedF);
                            return;
                        }
                    }
                    const raw = localStorage.getItem(key);
                    if (raw === null) return;
                    if (type === 'raw') {
                        stores[key] = raw;
                    } else {
                        try {
                            const parsed = JSON.parse(raw);
                            if (key === 'dajavata_formula_vault_v1' && Array.isArray(parsed)) {
                                let meta = {};
                                try { meta = JSON.parse(localStorage.getItem('dajavata_formula_meta_v1') || '{}') || {}; } catch (em) {}
                                stores[key] = this.redactFormulaVaultForVisitor({
                                    schema: 'dajavata_formula_vault_v1',
                                    formulas: parsed,
                                    activeIds: Array.isArray(meta.activeIds) ? meta.activeIds : [],
                                    hiddenIds: Array.isArray(meta.hiddenIds) ? meta.hiddenIds : [],
                                    favorites: Array.isArray(meta.favorites) ? meta.favorites : [],
                                    ui: (meta.ui && typeof meta.ui === 'object') ? meta.ui : {}
                                });
                            } else if (key === 'dajavata_formula_vault_v1') {
                                stores[key] = this.redactFormulaVaultForVisitor(parsed);
                            } else {
                                stores[key] = parsed;
                            }
                        } catch (e) { stores[key] = raw; }
                    }
                } catch (e) {}
            });
            return stores;
        },
        describeStoreValue(spec, val) {
            if (val === undefined || val === null || val === '') return '비어있음';
            if (spec && spec.key === DB_KEY && typeof val === 'object' && !Array.isArray(val)) {
                const pCnt = Array.isArray(val.plans) ? val.plans.length : 0;
                const jCnt = Array.isArray(val.journal) ? val.journal.filter(j => !isUntouchedSampleJournal(j)).length : 0;
                return `시나리오 ${pCnt} · 일지 ${jCnt}`;
            }
            if (spec && spec.key === 'dajavata_user_drawings_v1' && window.DajavataDrawingsVault) {
                const norm = window.DajavataDrawingsVault.normalizeRawPayload(typeof val === 'string' ? (() => { try { return JSON.parse(val); } catch (e) { return null; } })() : val);
                if (norm) {
                    const sCnt = norm.order.length;
                    const dCnt = norm.order.reduce((acc, k) => acc + (Array.isArray(norm.items[k]) ? norm.items[k].length : 0), 0);
                    return sCnt > 0 ? `${sCnt}종목 · ${dCnt}작도` : '비어있음';
                }
            }
            if (spec && spec.key === 'dajavata_formula_vault_v1') {
                const obj = typeof val === 'string' ? (() => { try { return JSON.parse(val); } catch (e) { return null; } })() : val;
                const fCnt = obj && Array.isArray(obj.formulas) ? obj.formulas.length : (Array.isArray(obj) ? obj.length : 0);
                return fCnt > 0 ? `커스텀 수식 ${fCnt}개` : '비어있음';
            }
            if (spec && spec.type === 'raw') {
                const s = String(val);
                return s.length > 16 ? s.slice(0, 16) + '…' : s;
            }
            if (Array.isArray(val)) return `${val.length}건`;
            if (typeof val === 'object') return `${Object.keys(val).length}항목`;
            return String(val);
        },
        loadRollbackSnapshots() {
            try {
                const raw = localStorage.getItem(this.ROLLBACK_KEY);
                const arr = raw ? JSON.parse(raw) : [];
                return Array.isArray(arr) ? arr : [];
            } catch (e) {
                return [];
            }
        },
        // [v165 P0-1] Async full-store collector (localStorage + Drawings IDB + Formula Vault IDB)
        async collectAllStores() {
            if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.ready === 'function') {
                try { await window.DajavataDrawingsVault.ready(); } catch (e) {}
            }
            const stores = this.collectWorkspaceStores();
            if (!stores['dajavata_formula_vault_v1'] && !window.ChartFormulaVault) {
                try {
                    const idbF = await this.readFormulaVaultIdbFallback();
                    if (idbF) stores['dajavata_formula_vault_v1'] = this.redactFormulaVaultForVisitor(idbF);
                } catch (e) {}
            }
            return stores;
        },
        async saveRollbackSnapshot(reason = '복원 전 자동 백업', preloadedStores = null) {
            try {
                if (!preloadedStores && window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.ready === 'function') {
                    try { await window.DajavataDrawingsVault.ready(); } catch (e) {}
                }
                const stores = preloadedStores ? { ...preloadedStores } : this.collectWorkspaceStores();
                // [v138 P0-09] Hydrate >450KB IDB-only formulas before saving rollback snapshot so rollback never wipes formulas
                if (!stores['dajavata_formula_vault_v1'] && !window.ChartFormulaVault) {
                    try {
                        const idbF = await this.readFormulaVaultIdbFallback();
                        if (idbF) stores['dajavata_formula_vault_v1'] = this.redactFormulaVaultForVisitor(idbF);
                    } catch (e) {}
                }
                // [v153 P1-14 / v160 P0-03] Record omittedHeavyKeys so rollbackLatest() never deletes >240KB drawings/formulas
                const compactStores = { ...stores };
                const omittedHeavyKeys = [];
                for (const heavyK of ['dajavata_user_drawings_v1', 'dajavata_formula_vault_v1']) {
                    if (heavyK in compactStores) {
                        try {
                            const sz = JSON.stringify(compactStores[heavyK]).length;
                            if (sz > 240000) {
                                delete compactStores[heavyK];
                                omittedHeavyKeys.push(heavyK);
                            }
                        } catch (e) {
                            delete compactStores[heavyK];
                            omittedHeavyKeys.push(heavyK);
                        }
                    }
                }
                const snap = {
                    id: 'rb_' + Date.now(),
                    createdAt: new Date().toISOString(),
                    reason,
                    stores: compactStores,
                    omittedHeavyKeys
                };
                const ring = this.loadRollbackSnapshots();
                ring.unshift(snap);
                const snapSz = JSON.stringify(snap).length;
                const trimmed = snapSz > 350000 ? [snap] : ring.slice(0, 3);
                try {
                    localStorage.setItem(this.ROLLBACK_KEY, JSON.stringify(trimmed));
                } catch (e) {
                    try { localStorage.removeItem(this.ROLLBACK_KEY); } catch (er) {}
                    localStorage.setItem(this.ROLLBACK_KEY, JSON.stringify([snap]));
                }
                return true;
            } catch (e) {
                return false;
            }
        },
        async applySelectedStores(storesObj, selectedKeys) {
            const specMap = new Map(this.WORKSPACE_VAULT_KEYS.map(s => [s.key, s]));
            const applied = [];
            for (const k of selectedKeys) {
                const spec = specMap.get(k);
                if (!spec || !(k in storesObj)) continue;
                const val = storesObj[k];
                try {
                    if (k === DB_KEY) {
                        const sanitized = this.sanitizeTraderDb(typeof val === 'string' ? JSON.parse(val) : val);
                        localStorage.setItem(k, JSON.stringify(sanitized));
                    } else if (k === 'dajavata_user_drawings_v1' && window.DajavataDrawingsVault) {
                        if (typeof window.DajavataDrawingsVault.ready === 'function') {
                            try { await window.DajavataDrawingsVault.ready(); } catch (e) {}
                        }
                        const parsedDraw = typeof val === 'string' ? JSON.parse(val) : val;
                        const normDraw = window.DajavataDrawingsVault.normalizeRawPayload(parsedDraw);
                        if (!normDraw) throw new Error('손상된 작도 데이터 형식');
                        const dRes = await window.DajavataDrawingsVault.importAll(normDraw, { merge: false });
                        if (dRes && dRes.ok === false) throw new Error(dRes.error || '작도 데이터 복원 실패');
                    } else if (k === 'dajavata_formula_vault_v1' && window.ChartFormulaVault) {
                        const fRes = window.ChartFormulaVault.importAllSync(val, { merge: false });
                        if (fRes && fRes.ok === false) throw new Error(fRes.error || '손상된 수식 보관함 데이터');
                    } else if (k === 'dajavata_formula_vault_v1') {
                        const parsedF = typeof val === 'string' ? JSON.parse(val) : val;
                        const okF = await this.writeFormulaVaultIdbFallback(parsedF);
                        if (!okF) throw new Error('수식 보관함 대체 복원 실패 (기존 사본 보존)');
                    } else if (spec.type === 'raw') {
                        let rawStr = typeof val === 'string' ? val : String(val);
                        if (/^".*"$/.test(rawStr)) {
                            try { rawStr = String(JSON.parse(rawStr)); } catch (e) {}
                        }
                        localStorage.setItem(k, rawStr);
                    } else {
                        const outStr = typeof val === 'string' ? val : JSON.stringify(val);
                        localStorage.setItem(k, outStr);
                    }
                    applied.push(k);
                } catch (err) { console.warn('[Vault Restore Skip]', k, err); }
            }
            if (applied.includes('dajavata_theme') || applied.includes('dajavata_workspace_prefs_v1')) {
                try {
                    const restoredTheme = localStorage.getItem('dajavata_theme');
                    const isLight = restoredTheme === 'light';
                    if (document.body) document.body.classList.toggle('light-theme', isLight);
                    if (document.documentElement) document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
                    const rawPrefs = localStorage.getItem('dajavata_workspace_prefs_v1');
                    if (rawPrefs && document.body) {
                        const wp = JSON.parse(rawPrefs);
                        document.body.classList.toggle('oled-black-theme', !!(wp && wp.oledBlack) && !isLight);
                        document.body.classList.toggle('global-colors-theme', !!(wp && wp.globalColors));
                    }
                    window.dispatchEvent(new CustomEvent('dajavata:theme-changed', { detail: { theme: isLight ? 'light' : 'dark', source: 'vault-restore' } }));
                    if (applied.includes('dajavata_workspace_prefs_v1')) {
                        window.dispatchEvent(new CustomEvent('dajavata:candle-colors-changed', { detail: { source: 'vault-restore' } }));
                    }
                } catch (e) {}
            }
            if (window.DajavataSuite && typeof window.DajavataSuite.reloadFromStorage === 'function') {
                window.DajavataSuite.reloadFromStorage();
            }
            if (window.DajavataPro && typeof window.DajavataPro.refreshWatchlist === 'function') {
                window.DajavataPro.refreshWatchlist(false);
            }
            try {
                window.dispatchEvent(new CustomEvent('dajavata:vault-restored', { detail: { keys: applied } }));
                window.dispatchEvent(new CustomEvent('dajavata:thesis-checks-updated', { detail: { source: 'vault-restore' } }));
                window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { source: 'vault-restore' } }));
                const restoredCap = Number(localStorage.getItem('dajavata_theme_cap_v1'));
                window.dispatchEvent(new CustomEvent('dajavata:theme-cap-updated', { detail: { cap: [30, 40, 50, 60].includes(restoredCap) ? restoredCap : 40, source: 'vault-restore' } }));
            } catch (e) {}
            return applied;
        },
        async rollbackLatest(onSuccess) {
            const ring = this.loadRollbackSnapshots();
            if (!ring.length || !ring[0] || !ring[0].stores) {
                alert('롤백할 직전 스냅샷이 없습니다. 백업 복원을 실행하면 복원 직전 상태가 자동으로 저장됩니다.');
                return;
            }
            const latest = ring[0];
            const tsLabel = new Date(latest.createdAt).toLocaleString();
            const keys = Object.keys(latest.stores);
            if (!confirm(`직전 자동 백업(${tsLabel} · ${keys.length}개 모듈) 상태로 롤백할까요?`)) {
                return;
            }
            const snapshotKeySet = new Set(keys);
            const omittedSet = new Set(Array.isArray(latest.omittedHeavyKeys) ? latest.omittedHeavyKeys : []);
            for (const { key } of this.WORKSPACE_VAULT_KEYS) {
                if (!snapshotKeySet.has(key) && !omittedSet.has(key)) {
                    try { localStorage.removeItem(key); } catch (e) {}
                    if (key === 'dajavata_user_drawings_v1') {
                        if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.importAll === 'function') {
                            try { await window.DajavataDrawingsVault.importAll({ _schema: 'dajavata_drawings_v2', order: [], items: {} }, { merge: false }); } catch (e) {}
                        }
                        await this.clearIdbDatabaseStore('dajavata_drawings_idb_v1', 'drawings');
                    }
                    if (key === 'dajavata_formula_vault_v1') {
                        try { localStorage.removeItem('dajavata_formula_meta_v1'); } catch (e) {}
                        if (window.ChartFormulaVault && typeof window.ChartFormulaVault.resetAll === 'function') {
                            try { window.ChartFormulaVault.resetAll(); } catch (e) {}
                        }
                        await this.clearIdbDatabaseStore('dajavata_formula_vault_idb_v1', 'formulas');
                    }
                }
            }
            const applied = await this.applySelectedStores(latest.stores, keys);
            // [v135 P0-05] Only consume rollback slot when all snapshot modules were restored without error
            if (applied.length === keys.length) {
                ring.shift();
                try { localStorage.setItem(this.ROLLBACK_KEY, JSON.stringify(ring)); } catch (e) {}
                alert(`↩ 직전 백업(${tsLabel})으로 안전하게 롤백되었습니다! (${applied.length}개 모듈)`);
            } else {
                alert(`⚠️ 일부 모듈(${applied.length}/${keys.length})만 롤백되었습니다. 추가 복구 시도를 위해 직전 스냅샷은 삭제하지 않고 유지했습니다.`);
            }
            if (onSuccess) onSuccess();
        },
        clearIdbDatabaseStore(dbName, storeName) {
            return new Promise((resolve) => {
                if (typeof indexedDB === 'undefined') { resolve(false); return; }
                let settled = false;
                const done = (v) => { if (!settled) { settled = true; resolve(v); } };
                try {
                    const req = indexedDB.open(dbName, 1);
                    req.onupgradeneeded = () => {};
                    req.onerror = () => done(false);
                    req.onsuccess = () => {
                        const db = req.result;
                        try {
                            if (!db.objectStoreNames.contains(storeName)) { db.close(); done(true); return; }
                            const tx = db.transaction(storeName, 'readwrite');
                            tx.objectStore(storeName).clear();
                            tx.oncomplete = () => { try { db.close(); } catch (e) {} done(true); };
                            tx.onerror = () => { try { db.close(); } catch (e) {} done(false); };
                        } catch (e) { try { db.close(); } catch (e2) {} done(false); }
                    };
                } catch (e) { done(false); }
            });
        },
        writeFormulaVaultIdbFallback(payload) {
            const obj = (payload && typeof payload === 'object') ? payload : {};
            const isArr = Array.isArray(obj);
            const formulas = isArr ? obj : (Array.isArray(obj.formulas) ? obj.formulas : []);
            const meta = {
                activeIds: Array.isArray(obj.activeIds) ? obj.activeIds : [],
                hiddenIds: Array.isArray(obj.hiddenIds) ? obj.hiddenIds : [],
                favorites: Array.isArray(obj.favorites) ? obj.favorites : [],
                ui: (obj.ui && typeof obj.ui === 'object') ? obj.ui : {}
            };
            // [v163 VLT-01/02] Preserve bundle object (including libraryRef & styleOverrides) and NEVER remove >450KB local copy before IDB commit succeeds
            const bundleToStore = isArr ? formulas : {
                version: obj.version || 3,
                formulas,
                activeIds: meta.activeIds,
                hiddenIds: meta.hiddenIds,
                favorites: meta.favorites,
                ui: meta.ui
            };
            const rawJson = JSON.stringify(bundleToStore);
            const fitsLocal = rawJson.length <= 450000;
            let localSaved = false;
            if (fitsLocal) {
                // [v176 D-08] Snapshot both keys before dual write and atomically roll back on partial failure
                const prevVaultRaw = localStorage.getItem('dajavata_formula_vault_v1');
                const prevMetaRaw = localStorage.getItem('dajavata_formula_meta_v1');
                try {
                    localStorage.setItem('dajavata_formula_vault_v1', rawJson);
                    localStorage.setItem('dajavata_formula_meta_v1', JSON.stringify(meta));
                    localSaved = true;
                } catch (e) {
                    localSaved = false;
                    try {
                        if (prevVaultRaw === null) localStorage.removeItem('dajavata_formula_vault_v1');
                        else localStorage.setItem('dajavata_formula_vault_v1', prevVaultRaw);
                        if (prevMetaRaw === null) localStorage.removeItem('dajavata_formula_meta_v1');
                        else localStorage.setItem('dajavata_formula_meta_v1', prevMetaRaw);
                    } catch (rbErr) {
                        console.error('[Vault Restore Rollback Failed]', rbErr);
                    }
                }
            }
            if (typeof indexedDB === 'undefined') {
                return Promise.resolve(localSaved);
            }
            return new Promise((resolve) => {
                let settled = false;
                const done = (v) => { if (!settled) { settled = true; resolve(v); } };
                try {
                    const req = indexedDB.open('dajavata_formula_vault_idb_v1', 1);
                    req.onupgradeneeded = () => {
                        const db = req.result;
                        if (!db.objectStoreNames.contains('formulas')) {
                            db.createObjectStore('formulas', { keyPath: 'id' });
                        }
                    };
                    req.onerror = () => done(localSaved);
                    req.onsuccess = () => {
                        const db = req.result;
                        try {
                            if (!db.objectStoreNames.contains('formulas')) { db.close(); done(localSaved); return; }
                            const tx = db.transaction('formulas', 'readwrite');
                            const st = tx.objectStore('formulas');
                            st.clear();
                            formulas.forEach((f) => { if (f && f.id) st.put(f); });
                            tx.oncomplete = () => {
                                try { db.close(); } catch (e) {}
                                try {
                                    localStorage.setItem('dajavata_formula_meta_v1', JSON.stringify(meta));
                                    if (!fitsLocal) localStorage.removeItem('dajavata_formula_vault_v1');
                                } catch (e) {}
                                done(true);
                            };
                            tx.onerror = () => { try { db.close(); } catch (e) {} done(localSaved); };
                            tx.onabort = () => { try { db.close(); } catch (e) {} done(localSaved); };
                        } catch (e) { try { db.close(); } catch (e2) {} done(localSaved); }
                    };
                } catch (e) { done(localSaved); }
            });
        },
        readFormulaVaultIdbFallback() {
            // [v135 P1-13] Read IndexedDB formula store directly when ChartFormulaVault is not yet loaded and >450KB shadow was cleared
            return new Promise((resolve) => {
                if (typeof indexedDB === 'undefined') { resolve(null); return; }
                let settled = false;
                const done = (v) => { if (!settled) { settled = true; resolve(v); } };
                try {
                    const req = indexedDB.open('dajavata_formula_vault_idb_v1', 1);
                    req.onupgradeneeded = () => {};
                    req.onerror = () => done(null);
                    req.onsuccess = () => {
                        const db = req.result;
                        try {
                            if (!db.objectStoreNames.contains('formulas')) { db.close(); done(null); return; }
                            const tx = db.transaction('formulas', 'readonly');
                            const getReq = tx.objectStore('formulas').getAll();
                            getReq.onsuccess = () => {
                                const formulas = Array.isArray(getReq.result) ? getReq.result : [];
                                db.close();
                                let meta = {};
                                try {
                                    const rawMeta = localStorage.getItem('dajavata_formula_meta_v1');
                                    if (rawMeta) meta = JSON.parse(rawMeta) || {};
                                } catch (e) {}
                                if (formulas.length > 0 || (Array.isArray(meta.favorites) && meta.favorites.length > 0)) {
                                    done({
                                        schema: 'dajavata_formula_vault_v1',
                                        formulas,
                                        activeIds: Array.isArray(meta.activeIds) ? meta.activeIds : [],
                                        hiddenIds: Array.isArray(meta.hiddenIds) ? meta.hiddenIds : [],
                                        favorites: Array.isArray(meta.favorites) ? meta.favorites : [],
                                        ui: (meta.ui && typeof meta.ui === 'object') ? meta.ui : {}
                                    });
                                } else {
                                    done(null);
                                }
                            };
                            getReq.onerror = () => { try { db.close(); } catch (e) {} done(null); };
                        } catch (e) { try { db.close(); } catch (e2) {} done(null); }
                    };
                } catch (e) { done(null); }
            });
        },
        async exportWorkspaceV2() {
            if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.ready === 'function') {
                try { await window.DajavataDrawingsVault.ready(); } catch (e) {}
            }
            const stores = this.collectWorkspaceStores();
            if (!stores['dajavata_formula_vault_v1'] && !window.ChartFormulaVault) {
                try {
                    const idbFormula = await this.readFormulaVaultIdbFallback();
                    if (idbFormula) stores['dajavata_formula_vault_v1'] = this.redactFormulaVaultForVisitor(idbFormula);
                } catch (e) {}
            }
            const payload = {
                schema: 'dajavata_workspace_v3',
                _format: 'dajavata_workspace_v3',
                exportedAt: new Date().toISOString(),
                stores
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const dateStr = getKstIsoDate(0).replace(/-/g, '');
            a.href = url;
            a.download = `dajavata_workspace_v3_${dateStr}.json`;
            a.click();
            URL.revokeObjectURL(url);
            try { localStorage.setItem('dajavata_trader_last_backup_ts', String(Date.now())); } catch (e) {}
        },
        async showVaultDiffModal(candidateStores, metaLabel, onSuccess) {
            const old = document.getElementById('tw-vault-diff-modal');
            if (old) old.remove();
            if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.ready === 'function') {
                try { await window.DajavataDrawingsVault.ready(); } catch (e) {}
            }
            const curStores = this.collectWorkspaceStores();
            // [v138 P0-09] Hydrate >450KB IDB-only formulas so Diff preview & rollback snapshot accurately preserve them
            if (!curStores['dajavata_formula_vault_v1'] && !window.ChartFormulaVault) {
                try {
                    const idbF = await this.readFormulaVaultIdbFallback();
                    if (idbF) curStores['dajavata_formula_vault_v1'] = this.redactFormulaVaultForVisitor(idbF);
                } catch (e) {}
            }
            const availableSpecs = this.WORKSPACE_VAULT_KEYS.filter(spec => Object.prototype.hasOwnProperty.call(candidateStores, spec.key));
            if (!availableSpecs.length) {
                alert('복원 가능한 워크스페이스 데이터가 없습니다.');
                return;
            }

            const modal = document.createElement('div');
            modal.id = 'tw-vault-diff-modal';
            modal.className = 'tw-modal-overlay';
            modal.innerHTML = `
                <div class="tw-modal tw-vault-diff-dialog" style="max-width:680px;">
                    <div class="tw-modal-header">
                        <div>
                            <h3><i class="ph ph-git-diff" style="color:#38bdf8;"></i> 워크스페이스 복원 미리보기 & 선택 복원</h3>
                            <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">${escTwHtml(metaLabel)} · 복원 직전 현재 데이터는 롤백 슬롯에 자동 백업됩니다.</div>
                        </div>
                        <button type="button" class="tw-icon-btn btn-close-modal"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="tw-modal-body" style="max-height:58vh; overflow-y:auto;">
                        ${(() => {
                            let usedBytes = 0;
                            try {
                                for (let i = 0; i < localStorage.length; i++) {
                                    const lk = localStorage.key(i);
                                    if (lk) usedBytes += (lk.length + (localStorage.getItem(lk) || '').length) * 2;
                                }
                            } catch (e) {}
                            let candBytes = 0;
                            try {
                                availableSpecs.forEach(sp => {
                                    if (sp.key === 'dajavata_user_drawings_v1' || sp.key === 'dajavata_formula_vault_v1') return;
                                    const v = candidateStores[sp.key];
                                    if (v != null) candBytes += (typeof v === 'string' ? v.length : JSON.stringify(v).length) * 2;
                                });
                            } catch (e) {}
                            const quotaBytes = 5 * 1024 * 1024;
                            const curPct = Math.min(100, (usedBytes / quotaBytes) * 100);
                            const estPct = Math.min(100, ((usedBytes + candBytes * 0.35) / quotaBytes) * 100);
                            const isHigh = estPct >= 85;
                            return `<div id="tw-vdiff-preflight" style="font-size:11.5px; padding:7px 10px; margin-bottom:10px; border-radius:8px; border:1px solid ${isHigh ? 'rgba(245,158,11,0.45)' : 'rgba(148,163,184,0.24)'}; background:${isHigh ? 'rgba(245,158,11,0.08)' : 'rgba(148,163,184,0.06)'}; color:var(--text-muted);">
                                💾 <b>복원 전 용량 프리플라이트</b>: 현재 LocalStorage <b>${Math.round(usedBytes / 1024).toLocaleString()} KB</b> (${curPct.toFixed(1)}%) · 백업 Local payload 약 <b>${Math.round(candBytes / 1024).toLocaleString()} KB</b> (예상 ~${estPct.toFixed(1)}%)${isHigh ? ' · <b>⚠️ 85% 초과 주의 (일부 모듈만 선택 권장)</b>' : ' · 여유 충분'}
                            </div>`;
                        })()}
                        ${(() => {
                            // [v177 N-04] Pure in-memory pre-restore diff classification (Add / Replace / Keep + KB, 0 writes before confirm)
                            const metaByKey = {};
                            let addN = 0, repN = 0, keepN = 0, totalKb = 0;
                            availableSpecs.forEach(spec => {
                                const hasCur = Object.prototype.hasOwnProperty.call(curStores, spec.key) && curStores[spec.key] != null;
                                const curSer = hasCur ? (typeof curStores[spec.key] === 'string' ? curStores[spec.key] : JSON.stringify(curStores[spec.key])) : '';
                                const bakVal = candidateStores[spec.key];
                                const bakSer = bakVal != null ? (typeof bakVal === 'string' ? bakVal : JSON.stringify(bakVal)) : '';
                                const kb = Math.max(0.1, Number(((bakSer.length * 2) / 1024).toFixed(1)));
                                const status = !hasCur ? 'add' : (curSer !== bakSer ? 'replace' : 'keep');
                                if (status === 'add') addN++;
                                else if (status === 'replace') repN++;
                                else keepN++;
                                totalKb += kb;
                                metaByKey[spec.key] = { status, kb };
                            });
                            modal._vdiffMeta = metaByKey;
                            return `<div id="tw-vdiff-action-summary" class="tw-vdiff-summary-bar" style="font-size:11.5px; padding:7px 10px; margin-bottom:10px; border-radius:8px; border:1px solid rgba(56,189,248,0.3); background:rgba(56,189,248,0.07); color:var(--text-main); display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                                <span>📊 <b>복원 전 변경 비교:</b> 신규 추가 <b data-vd-cnt="add">${addN}</b> · 기존 교체 <b data-vd-cnt="replace">${repN}</b> · 동일 유지 <b data-vd-cnt="keep">${keepN}</b></span>
                                <span>선택 용량 약 <b data-vd-cnt="kb">${totalKb.toFixed(1)}</b> KB (취소 시 원본 0B 변경)</span>
                            </div>`;
                        })()}
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:12px; color:var(--text-muted);">복원할 모듈을 선택하세요 (총 ${availableSpecs.length}개 모듈 감지됨)</span>
                            <div style="display:flex; gap:6px;">
                                <button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-vdiff-all">전체 선택</button>
                                <button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-vdiff-none">전체 해제</button>
                            </div>
                        </div>
                        <div class="tw-vdiff-list">
                            ${availableSpecs.map(spec => {
                                const curTxt = this.describeStoreValue(spec, curStores[spec.key]);
                                const bakTxt = this.describeStoreValue(spec, candidateStores[spec.key]);
                                const m = (modal._vdiffMeta && modal._vdiffMeta[spec.key]) || { status: 'replace', kb: 0.1 };
                                const isDiff = m.status !== 'keep' || curTxt !== bakTxt;
                                const isIdbStore = (spec.key === 'dajavata_user_drawings_v1' || spec.key === 'dajavata_formula_vault_v1');
                                const mediumTag = isIdbStore
                                    ? '<span class="tw-vdiff-med is-idb">IDB</span>'
                                    : '<span class="tw-vdiff-med is-ls">Local</span>';
                                const actTag = m.status === 'add'
                                    ? '<span class="tw-vdiff-act is-add">신규</span>'
                                    : (m.status === 'replace'
                                        ? '<span class="tw-vdiff-act is-replace">교체</span>'
                                        : '<span class="tw-vdiff-act is-keep">유지</span>');
                                return `
                                    <label class="tw-vdiff-row ${isDiff ? 'changed' : ''}">
                                        <input type="checkbox" class="tw-vdiff-chk" value="${escTwHtml(spec.key)}" data-vd-status="${m.status}" data-vd-kb="${m.kb}" checked>
                                        <span class="tw-vdiff-name">${escTwHtml(spec.label)}${mediumTag}${actTag}</span>
                                        <span class="tw-vdiff-diff">
                                            <span class="tw-vdiff-cur">${escTwHtml(curTxt)}</span>
                                            <span class="tw-vdiff-arrow">→</span>
                                            <span class="tw-vdiff-bak">${escTwHtml(bakTxt)}</span>
                                            <span class="tw-vdiff-kb">(${m.kb.toFixed(1)}KB)</span>
                                        </span>
                                    </label>
                                `;
                            }).join('')}
                        </div>
                    </div>
                    <div class="tw-modal-footer" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span style="font-size:11.5px; color:var(--text-muted);">🛡️ 복원 후 문제가 있으면 [↩ 직전 백업으로 롤백]으로 즉시 되돌릴 수 있습니다.</span>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="tw-btn tw-btn-secondary btn-close-modal">취소</button>
                            <button type="button" class="tw-btn tw-btn-primary" id="btn-vdiff-confirm">✅ 선택 모듈 복원 실행</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);

            const onEscClose = (ev) => { if (ev.key === 'Escape') close(); };
            const close = () => { document.removeEventListener('keydown', onEscClose); modal.remove(); };
            document.addEventListener('keydown', onEscClose);
            modal.addEventListener('click', (ev) => { if (ev.target === modal) close(); });
            modal.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', close));
            const refreshVdiffSummary = () => {
                let a = 0, r = 0, k = 0, kb = 0;
                modal.querySelectorAll('.tw-vdiff-chk:checked').forEach(c => {
                    const st = c.getAttribute('data-vd-status');
                    if (st === 'add') a++;
                    else if (st === 'replace') r++;
                    else k++;
                    kb += Number(c.getAttribute('data-vd-kb')) || 0;
                });
                const box = modal.querySelector('#tw-vdiff-action-summary');
                if (box) {
                    const sA = box.querySelector('[data-vd-cnt="add"]');
                    const sR = box.querySelector('[data-vd-cnt="replace"]');
                    const sK = box.querySelector('[data-vd-cnt="keep"]');
                    const sKb = box.querySelector('[data-vd-cnt="kb"]');
                    if (sA) sA.textContent = String(a);
                    if (sR) sR.textContent = String(r);
                    if (sK) sK.textContent = String(k);
                    if (sKb) sKb.textContent = kb.toFixed(1);
                }
            };
            modal.querySelectorAll('.tw-vdiff-chk').forEach(c => c.addEventListener('change', refreshVdiffSummary));
            modal.querySelector('#btn-vdiff-all')?.addEventListener('click', () => {
                modal.querySelectorAll('.tw-vdiff-chk').forEach(c => { c.checked = true; });
                refreshVdiffSummary();
            });
            modal.querySelector('#btn-vdiff-none')?.addEventListener('click', () => {
                modal.querySelectorAll('.tw-vdiff-chk').forEach(c => { c.checked = false; });
                refreshVdiffSummary();
            });
            modal.querySelector('#btn-vdiff-confirm')?.addEventListener('click', async () => {
                const selectedKeys = Array.from(modal.querySelectorAll('.tw-vdiff-chk:checked')).map(c => c.value);
                if (!selectedKeys.length) {
                    alert('최소 1개 이상의 모듈을 선택해 주세요.');
                    return;
                }
                const snapOk = await this.saveRollbackSnapshot(`복원 전 자동 스냅샷 (${metaLabel})`, curStores);
                // [v135 P0-05] Warn and require explicit confirmation if rollback snapshot could not be persisted
                if (!snapOk && !confirm('⚠️ 브라우저 저장 공간이 부족하여 복원 직전 롤백 스냅샷을 저장하지 못했습니다.\n스냅샷 없이 선택한 모듈 복원을 계속 진행할까요?')) {
                    return;
                }
                let restoreInFlight = false;
                const cumulativeMap = new Map();
                const runRestoreAndReceipt = async (keysToRestore) => {
                    if (restoreInFlight) return;
                    restoreInFlight = true;
                    const confirmBtn = modal.querySelector('#btn-vdiff-confirm');
                    const retryBtn = modal.querySelector('#btn-vdiff-retry-failed');
                    if (confirmBtn) confirmBtn.disabled = true;
                    if (retryBtn) retryBtn.disabled = true;
                    try {
                        const applied = await this.applySelectedStores(candidateStores, keysToRestore);
                        const postStores = await this.collectAllStores();
                        keysToRestore.forEach(k => {
                            const sp = availableSpecs.find(s => s.key === k) || { key: k, label: k };
                            const ok = applied.includes(k);
                            const isIdb = (k === 'dajavata_user_drawings_v1' || k === 'dajavata_formula_vault_v1');
                            const postTxt = this.describeStoreValue(sp, postStores[k]);
                            cumulativeMap.set(k, { key: k, label: sp.label, medium: isIdb ? 'IDB' : 'Local', ok, postTxt });
                        });
                        const receiptRows = selectedKeys.map(k => cumulativeMap.get(k)).filter(Boolean);
                        const totalApplied = receiptRows.filter(r => r.ok).length;
                        const failedKeys = receiptRows.filter(r => !r.ok).map(r => r.key);
                        window.DajavataVaultReceiptLast = {
                            at: new Date().toISOString(),
                            requested: receiptRows.length,
                            applied: totalApplied,
                            failedKeys,
                            snapOk,
                            rows: receiptRows
                        };
                        try {
                            localStorage.setItem('dajavata_vault_last_receipt_v1', JSON.stringify({
                                at: window.DajavataVaultReceiptLast.at,
                                applied: totalApplied,
                                requested: receiptRows.length,
                                failedCount: failedKeys.length
                            }));
                        } catch (er) {}
                        if (onSuccess) onSuccess();
                        const bodyEl = modal.querySelector('.tw-modal-body');
                        const footerEl = modal.querySelector('.tw-modal-footer');
                        const snapNote = snapOk
                            ? '🛡️ 직전 상태는 롤백 슬롯에 안전하게 보관되었습니다.'
                            : '⚠️ 저장공간 부족으로 직전 롤백 스냅샷은 생략되었습니다.';
                        if (bodyEl) {
                            bodyEl.innerHTML = `
                                <div id="tw-vdiff-receipt" class="tw-vdiff-receipt ${failedKeys.length ? 'has-warn' : 'is-ok'}">
                                    <div style="font-weight:800; font-size:13.5px; margin-bottom:4px;">
                                        ${failedKeys.length ? `⚠️ 복원 검증 영수증: ${totalApplied}/${receiptRows.length}개 성공 · ${failedKeys.length}개 보존/실패` : `✅ 복원 검증 영수증: ${totalApplied}/${receiptRows.length}개 모듈 재조회 확인 완료`}
                                    </div>
                                    <div style="font-size:11.5px; color:var(--text-muted);">${escTwHtml(snapNote)}</div>
                                </div>
                                <table style="min-width:0 !important; width:100% !important; border-collapse:collapse; font-size:12px;">
                                    <thead>
                                        <tr style="border-bottom:1px solid rgba(148,163,184,0.24); text-align:left;">
                                            <th style="padding:6px;">모듈</th>
                                            <th style="padding:6px;">매체</th>
                                            <th style="padding:6px;">결과</th>
                                            <th style="padding:6px; text-align:right;">복원 후 재조회</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${receiptRows.map(r => `
                                            <tr style="border-bottom:1px solid rgba(148,163,184,0.12);">
                                                <td style="padding:6px; font-weight:700;">${escTwHtml(r.label)}</td>
                                                <td style="padding:6px; font-family:monospace; font-size:11px;">${r.medium}</td>
                                                <td class="tw-vdiff-status ${r.ok ? 'is-ok' : 'is-fail'}" style="padding:6px; font-weight:700;">${r.ok ? '✅ 완료' : '⚠️ 실패(기존 보존)'}</td>
                                                <td style="padding:6px; text-align:right; font-family:monospace;">${escTwHtml(r.postTxt)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            `;
                        }
                        if (footerEl) {
                            footerEl.innerHTML = `
                                <span style="font-size:11.5px; color:var(--text-muted);">복원 직후 실제 저장소를 재조회해 검증한 영수증입니다.</span>
                                <div style="display:flex; gap:8px;">
                                    ${failedKeys.length ? '<button type="button" class="tw-btn tw-btn-secondary" id="btn-vdiff-retry-failed">🔄 실패 항목만 재시도</button>' : ''}
                                    <button type="button" class="tw-btn tw-btn-primary btn-close-modal">확인 · 닫기</button>
                                </div>
                            `;
                            footerEl.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', close));
                            footerEl.querySelector('#btn-vdiff-retry-failed')?.addEventListener('click', () => runRestoreAndReceipt(failedKeys));
                        }
                    } finally {
                        restoreInFlight = false;
                        const c2 = modal.querySelector('#btn-vdiff-confirm');
                        const r2 = modal.querySelector('#btn-vdiff-retry-failed');
                        if (c2) c2.disabled = false;
                        if (r2) r2.disabled = false;
                    }
                };
                await runRestoreAndReceipt(selectedKeys);
            });
        },
        importJSON(file, onSuccess) {
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const parsed = JSON.parse(e.target.result);
                    const isValidObj = parsed && typeof parsed === 'object' && !Array.isArray(parsed);
                    // Vault v3 & v2 통합 백업 자동 감지 및 모듈별 Diff 선택 복원
                    const isV3 = isValidObj && (parsed.schema === 'dajavata_workspace_v3' || parsed._format === 'dajavata_workspace_v3');
                    const isV2 = isValidObj && parsed._format === 'dajavata_workspace_v2';
                    if ((isV3 || isV2) && parsed.stores && typeof parsed.stores === 'object') {
                        const allowedKeys = new Set(this.WORKSPACE_VAULT_KEYS.map(x => x.key));
                        const candidateStores = {};
                        Object.keys(parsed.stores).forEach(k => {
                            if (allowedKeys.has(k)) candidateStores[k] = parsed.stores[k];
                        });
                        if (!Object.keys(candidateStores).length) {
                            alert("복원 가능한 워크스페이스 데이터가 없습니다.");
                            return;
                        }
                        const verTag = isV3 ? 'Vault v3 통합 백업' : 'Vault v2 통합 백업';
                        const expStr = parsed.exportedAt ? ` (${new Date(parsed.exportedAt).toLocaleDateString()})` : '';
                        this.showVaultDiffModal(candidateStores, `${verTag}${expStr}`, onSuccess);
                        return;
                    }
                    // Vault v1 (단독 트레이더 룸 백업) 호환 감지
                    const hasCoreKey = isValidObj && (parsed.plans || parsed.journal || parsed.profile);
                    const arraysOk = isValidObj
                        && (parsed.plans === undefined || Array.isArray(parsed.plans))
                        && (parsed.journal === undefined || Array.isArray(parsed.journal))
                        && (parsed.skipLogs === undefined || Array.isArray(parsed.skipLogs))
                        && (parsed.focusList === undefined || Array.isArray(parsed.focusList));
                    if (!hasCoreKey || !arraysOk) {
                        alert("올바른 다자바타 백업 파일 형식이 아니거나 데이터가 손상되었습니다.");
                        return;
                    }
                    const sanitizedV1 = this.sanitizeTraderDb(parsed);
                    this.showVaultDiffModal({ [DB_KEY]: sanitizedV1 }, 'Vault v1 트레이더 룸 단독 백업', onSuccess);
                } catch (err) {
                    alert("파일을 읽는 중 오류가 발생했습니다: " + err.message);
                }
            };
            reader.readAsText(file);
        },
        exportCSV() {
            const data = this.load();
            const list = getRealJournal(data).filter(j => !isReplayJournal(j));
            if (list.length === 0) {
                alert("내보낼 매매일지 기록이 없습니다.");
                return;
            }
            let csv = "\uFEFF진입일,청산일,종목명,종목코드,시장,통화,방향,매매기법,매수가,청산가,수량,실현손익,실현R값,원칙준수여부,복기노트\n";
            list.forEach(j => {
                const cur = detectTradeCurrency(j);
                const dir = j.direction || 'Long';
                const row = [
                    csvTwSafe(j.entryDate || ''),
                    csvTwSafe(j.exitDate || ''),
                    csvTwSafe(j.stockName || ''),
                    `"\t${String(j.stockCode || '').replace(/"/g, '""')}"`,
                    csvTwSafe(j.market || ''),
                    csvTwSafe(cur),
                    csvTwSafe(dir),
                    csvTwSafe(j.setup || ''),
                    j.entryPrice || 0,
                    j.exitPrice || 0,
                    j.shares || 0,
                    j.pnlAmount || 0,
                    j.realizedR || 0,
                    csvTwSafe(j.ruleCompliance || ''),
                    csvTwSafe(j.notes || '')
                ];
                csv += row.join(',') + '\n';
            });
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const dateStr = getKstIsoDate(0).replace(/-/g, '');
            a.href = url;
            a.download = `dajavata_trade_journal_${dateStr}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        },
        async requestPersist() {
            if (navigator.storage && navigator.storage.persist) {
                const isPersisted = await navigator.storage.persist();
                if (isPersisted) {
                    alert("✅ 브라우저 영구 저장소 권한이 허용되었습니다! (캐시 청소 시에도 데이터가 보호됩니다)");
                } else {
                    alert("ℹ️ 브라우저 정책에 의해 권한이 자동 유지되지 않을 수 있습니다. 중요한 기록은 주기적으로 [JSON 백업]을 다운로드하세요.");
                }
            } else {
                alert("현재 브라우저는 저장소 영구 유지 API를 지원하지 않습니다. 주기적인 JSON 백업을 권장합니다.");
            }
        }
    };

    // -------------------------------------------------------------
    // GLOBAL MULTI-ASSET SPECIFICATIONS & PRESETS
    // -------------------------------------------------------------
    const FUTURES_SPECS = {
        // 미국 지수선물 (CME / CBOT INDEX)
        NQ: {
            symbol: "NQ",
            name: "E-mini Nasdaq-100",
            category: "미국 지수선물 (INDEX)",
            pointValue: 20,
            tickSize: 0.25,
            tickValue: 5.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 20450,
            desc: "CME E-mini 나스닥 100 지수 ($20/pt, 0.25tick=$5)"
        },
        MNQ: {
            symbol: "MNQ",
            name: "Micro E-mini Nasdaq-100",
            category: "미국 지수선물 (INDEX)",
            pointValue: 2,
            tickSize: 0.25,
            tickValue: 0.5,
            currency: "USD",
            minContract: 1,
            samplePrice: 20450,
            desc: "CME Micro E-mini 나스닥 100 ($2/pt, 0.25tick=$0.5)"
        },
        ES: {
            symbol: "ES",
            name: "E-mini S&P 500",
            category: "미국 지수선물 (INDEX)",
            pointValue: 50,
            tickSize: 0.25,
            tickValue: 12.5,
            currency: "USD",
            minContract: 1,
            samplePrice: 5850,
            desc: "CME E-mini S&P 500 ($50/pt, 0.25tick=$12.5)"
        },
        MES: {
            symbol: "MES",
            name: "Micro E-mini S&P 500",
            category: "미국 지수선물 (INDEX)",
            pointValue: 5,
            tickSize: 0.25,
            tickValue: 1.25,
            currency: "USD",
            minContract: 1,
            samplePrice: 5850,
            desc: "CME Micro E-mini S&P 500 ($5/pt, 0.25tick=$1.25)"
        },
        YM: {
            symbol: "YM",
            name: "E-mini Dow Jones ($5)",
            category: "미국 지수선물 (INDEX)",
            pointValue: 5,
            tickSize: 1.0,
            tickValue: 5.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 43200,
            desc: "CBOT E-mini 다우존스 ($5/pt, 1.0tick=$5)"
        },
        MYM: {
            symbol: "MYM",
            name: "Micro E-mini Dow Jones",
            category: "미국 지수선물 (INDEX)",
            pointValue: 0.5,
            tickSize: 1.0,
            tickValue: 0.5,
            currency: "USD",
            minContract: 1,
            samplePrice: 43200,
            desc: "CBOT Micro E-mini 다우존스 ($0.5/pt, 1.0tick=$0.5)"
        },
        RTY: {
            symbol: "RTY",
            name: "E-mini Russell 2000",
            category: "미국 지수선물 (INDEX)",
            pointValue: 50,
            tickSize: 0.1,
            tickValue: 5.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 2260,
            desc: "CME E-mini 러셀 2000 ($50/pt, 0.1tick=$5)"
        },
        M2K: {
            symbol: "M2K",
            name: "Micro E-mini Russell 2000",
            category: "미국 지수선물 (INDEX)",
            pointValue: 5,
            tickSize: 0.1,
            tickValue: 0.5,
            currency: "USD",
            minContract: 1,
            samplePrice: 2260,
            desc: "CME Micro E-mini 러셀 ($5/pt, 0.1tick=$0.5)"
        },

        // 귀금속 및 원자재/에너지 (METALS & COMMODITY)
        GC: {
            symbol: "GC",
            name: "Gold (금 선물)",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 100,
            tickSize: 0.1,
            tickValue: 10.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 2720,
            desc: "COMEX 골드 선물 ($100/pt, 0.1tick=$10)"
        },
        MGC: {
            symbol: "MGC",
            name: "Micro Gold (마이크로 골드)",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 10,
            tickSize: 0.1,
            tickValue: 1.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 2720,
            desc: "COMEX 마이크로 골드 ($10/pt, 0.1tick=$1)"
        },
        SI: {
            symbol: "SI",
            name: "Silver (은 선물)",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 5000,
            tickSize: 0.005,
            tickValue: 25.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 33.5,
            desc: "COMEX 실버 선물 ($5,000/pt, 0.005tick=$25)"
        },
        SIL: {
            symbol: "SIL",
            name: "Micro Silver (마이크로 실버)",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 1000,
            tickSize: 0.005,
            tickValue: 5.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 33.5,
            desc: "COMEX 마이크로 실버 ($1,000/pt, 0.005tick=$5)"
        },
        CL: {
            symbol: "CL",
            name: "Crude Oil (WTI 원유)",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 1000,
            tickSize: 0.01,
            tickValue: 10.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 70.5,
            desc: "NYMEX WTI 크루드 오일 ($1,000/pt, 0.01tick=$10)"
        },
        MCL: {
            symbol: "MCL",
            name: "Micro WTI Crude Oil",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 100,
            tickSize: 0.01,
            tickValue: 1.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 70.5,
            desc: "NYMEX 마이크로 WTI 원유 ($100/pt, 0.01tick=$1)"
        },
        NG: {
            symbol: "NG",
            name: "Natural Gas (천연가스)",
            category: "귀금속 & 에너지 (METALS & ENERGY)",
            pointValue: 10000,
            tickSize: 0.001,
            tickValue: 10.0,
            currency: "USD",
            minContract: 1,
            samplePrice: 2.85,
            desc: "NYMEX 천연가스 ($10,000/pt, 0.001tick=$10)"
        },

        // 통화 선물 (FX CURRENCY)
        "6E": {
            symbol: "6E",
            name: "Euro FX Futures",
            category: "통화 선물 (FX CURRENCY)",
            pointValue: 125000,
            tickSize: 0.00005,
            tickValue: 6.25,
            currency: "USD",
            minContract: 1,
            samplePrice: 1.0850,
            desc: "CME 유로/달러 통화선물 (1pt = $125,000, 1tick = $6.25)"
        },
        M6E: {
            symbol: "M6E",
            name: "Micro Euro FX Futures",
            category: "통화 선물 (FX CURRENCY)",
            pointValue: 12500,
            tickSize: 0.0001,
            tickValue: 1.25,
            currency: "USD",
            minContract: 1,
            samplePrice: 1.0850,
            desc: "CME 마이크로 유로/달러 (1pt = $12,500, 1tick = $1.25)"
        },
        "6B": {
            symbol: "6B",
            name: "British Pound Futures",
            category: "통화 선물 (FX CURRENCY)",
            pointValue: 62500,
            tickSize: 0.0001,
            tickValue: 6.25,
            currency: "USD",
            minContract: 1,
            samplePrice: 1.3050,
            desc: "CME 영국 파운드/달러 (1pt = $62,500, 1tick = $6.25)"
        },
        M6B: {
            symbol: "M6B",
            name: "Micro British Pound",
            category: "통화 선물 (FX CURRENCY)",
            pointValue: 6250,
            tickSize: 0.0002,
            tickValue: 1.25,
            currency: "USD",
            minContract: 1,
            samplePrice: 1.3050,
            desc: "CME 마이크로 영국 파운드 (1pt = $6,250, 1tick = $1.25)"
        },
        "6J": {
            symbol: "6J",
            name: "Japanese Yen Futures",
            category: "통화 선물 (FX CURRENCY)",
            pointValue: 12500000,
            tickSize: 0.0000005,
            tickValue: 6.25,
            currency: "USD",
            minContract: 1,
            samplePrice: 0.006700,
            desc: "CME 일본 엔화/달러 (1pt = $12.5M, 1tick = $6.25)"
        },

        // 금리 & 채권 (TREASURY)
        ZN: {
            symbol: "ZN",
            name: "10-Year T-Note (10년물 국채)",
            category: "금리 & 국채 (TREASURY)",
            pointValue: 1000,
            tickSize: 0.015625,
            tickValue: 15.625,
            currency: "USD",
            minContract: 1,
            samplePrice: 110.5,
            desc: "CBOT 미국 10년물 국채선물 ($1,000/pt)"
        }
    };

    const CRYPTO_SPECS = {
        BTCUSDT: { symbol: "BTCUSDT", name: "Bitcoin (BTC/USDT)", step: 0.001, minQty: 0.001, tickSize: 0.1, samplePrice: 68500 },
        ETHUSDT: { symbol: "ETHUSDT", name: "Ethereum (ETH/USDT)", step: 0.01, minQty: 0.01, tickSize: 0.01, samplePrice: 2650 },
        SOLUSDT: { symbol: "SOLUSDT", name: "Solana (SOL/USDT)", step: 0.1, minQty: 0.1, tickSize: 0.01, samplePrice: 155 },
        XRPUSDT: { symbol: "XRPUSDT", name: "Ripple (XRP/USDT)", step: 1, minQty: 1, tickSize: 0.0001, samplePrice: 0.54 },
        DOGEUSDT: { symbol: "DOGEUSDT", name: "Dogecoin (DOGE/USDT)", step: 10, minQty: 10, tickSize: 0.00001, samplePrice: 0.14 }
    };

    // -------------------------------------------------------------
    // GLOBAL MULTI-ASSET RISK CALCULATOR ENGINE
    // -------------------------------------------------------------
    // [v176 D-02/D-05/D-06/D-07 / v197 T02] Official Upbit KRW market order price unit table (2025.07+ docs.upbit.com/kr/docs/krw-market-info)
    function getUpbitKrwTickUnit(px) {
        const p = Number(px);
        if (!Number.isFinite(p) || p <= 0) return 0.01;
        if (p >= 1000000) return 1000;
        if (p >= 500000) return 500;
        if (p >= 100000) return 100;
        if (p >= 50000) return 50;
        if (p >= 10000) return 10;
        if (p >= 5000) return 5;
        if (p >= 100) return 1;
        if (p >= 10) return 0.1;
        if (p >= 1) return 0.01;
        if (p >= 0.1) return 0.001;
        if (p >= 0.01) return 0.0001;
        if (p >= 0.001) return 0.00001;
        if (p >= 0.0001) return 0.000001;
        if (p >= 0.00001) return 0.0000001;
        return 0.00000001;
    }
    window.dajavataGetUpbitKrwTickUnit = getUpbitKrwTickUnit;

    // [v206 P1-13] Hoisted KRX official tick unit helper (ETF <2000: 1원 / >=2000: 5원; Stocks 7-tier KRX table)
    function getKrxTickUnit(px, isEtf = false) {
        const p = Number(px);
        if (!Number.isFinite(p) || p <= 0) return 1;
        if (isEtf) return p < 2000 ? 1 : 5;
        if (p < 2000) return 1;
        if (p < 5000) return 5;
        if (p < 20000) return 10;
        if (p < 50000) return 50;
        if (p < 200000) return 100;
        if (p < 500000) return 500;
        return 1000;
    }
    window.dajavataGetKrxTickUnit = getKrxTickUnit;

    function snapUpbitKrwPrice(rawPx, mode) {
        const p = Number(rawPx);
        if (!Number.isFinite(p) || p <= 0) return 0;
        let t = getUpbitKrwTickUnit(p);
        let snapped = mode === 'nearest'
            ? Math.round(p / t) * t
            : (mode === 'ceil' ? Math.ceil((p - 1e-12) / t) * t : Math.floor((p + 1e-12) / t) * t);
        // Re-check tick band after boundary crossing (e.g. 1000.0 -> 999.9 or 9.99 -> 10.0)
        const tAfter = getUpbitKrwTickUnit(snapped);
        if (tAfter !== t && snapped > 0) {
            t = tAfter;
            snapped = mode === 'nearest'
                ? Math.round(snapped / t) * t
                : (mode === 'ceil' ? Math.ceil((snapped - 1e-12) / t) * t : Math.floor((snapped + 1e-12) / t) * t);
        }
        const dec = t >= 1 ? 0 : Math.min(8, Math.max(0, Math.round(-Math.log10(t))));
        return Number(Math.max(t, snapped).toFixed(dec));
    }

    function formatTickPnlVal(val, assetType) {
        const n = Number(val);
        if (!Number.isFinite(n)) return '0';
        if (assetType === 'krx' || assetType === 'crypto_krw') {
            const abs = Math.abs(n);
            if (abs === 0) return '0원';
            if (abs < 1) return `${Number(abs.toPrecision(3))}원`;
            if (abs < 100) return `${Number(abs.toFixed(2))}원`;
            return `${Math.round(abs).toLocaleString()}원`;
        }
        return formatAssetVal(n, assetType);
    }

    const Calculator = {
        calculate(params) {
            const assetType = params.assetType || 'krx'; // 'krx', 'us', 'futures', 'crypto', 'custom'
            const capital = parseFloat(params.capital) || 0;
            const isPercent = params.riskMode === 'percent';
            const riskValue = parseFloat(params.riskValue) || 0;
            const entryPrice = parseFloat(params.entryPrice) || 0;
            const stopLoss = parseFloat(params.stopLoss) || 0;
            const targetPrice = parseFloat(params.targetPrice) || 0;
            const customMultiplier = parseFloat(params.customMultiplier) || 1;
            const customTickSize = parseFloat(params.customTickSize) || 0.01;
            const includeFees = !!params.includeFees;
            const userDirection = params.direction || 'auto'; // 'auto', 'Long', 'Short'

            if (capital <= 0 || entryPrice <= 0 || stopLoss <= 0) {
                return null;
            }

            // 포지션 방향 감지 (손절가가 진입가보다 낮으면 Long, 높으면 Short)
            let direction = 'Long';
            if (userDirection === 'Long' || userDirection === 'Short') {
                direction = userDirection;
            } else {
                direction = stopLoss < entryPrice ? 'Long' : 'Short';
            }

            // 방향 정합성 검증
            if (direction === 'Long' && stopLoss >= entryPrice) {
                return {
                    error: "롱(매수) 포지션은 원칙 손절가가 진입가보다 낮아야 합니다."
                };
            }
            if (direction === 'Short' && stopLoss <= entryPrice) {
                return {
                    error: "숏(매도) 포지션은 원칙 손절가가 진입가보다 높아야 합니다."
                };
            }

            // 1회 허용 손실금(1R)
            const allowedRisk = isPercent ? (capital * (riskValue / 100)) : riskValue;
            if (allowedRisk <= 0) return null;

            // 가격 변동폭
            const priceDiff = Math.abs(entryPrice - stopLoss);
            if (priceDiff <= 0) {
                return { error: "손절가는 진입 예정가와 동일할 수 없습니다." };
            }
            const lossPercent = (priceDiff / entryPrice) * 100;

            let multiplier = 1;
            let tickSize = 1;
            let tickValue = 1;
            let unitName = "주";

            if (assetType === 'krx') {
                multiplier = 1;
                tickSize = getKrxTickUnit(entryPrice, !!params.krxIsEtf);
                tickValue = tickSize;
                unitName = "주";
            } else if (assetType === 'us') {
                multiplier = 1;
                tickSize = 0.01;
                tickValue = 0.01;
                unitName = "주";
            } else if (assetType === 'futures') {
                const spec = FUTURES_SPECS[params.futuresSymbol] || FUTURES_SPECS['NQ'];
                multiplier = spec.pointValue;
                tickSize = spec.tickSize;
                tickValue = spec.tickValue || (spec.pointValue * spec.tickSize);
                unitName = "계약";
            } else if (assetType === 'crypto_krw') {
                multiplier = 1;
                tickSize = getUpbitKrwTickUnit(entryPrice);
                tickValue = tickSize;
                const rawSym = String(params.symbol || params.code || params.cryptoKrwSymbol || '').toUpperCase().replace(/^KRW-/, '').replace(/[^A-Z0-9._-]/g, '').slice(0, 12);
                unitName = rawSym || '코인';
            } else if (assetType === 'crypto') {
                const cSpec = CRYPTO_SPECS[params.cryptoSymbol] || CRYPTO_SPECS['BTCUSDT'];
                multiplier = 1;
                tickSize = cSpec.tickSize || 0.1;
                tickValue = tickSize;
                unitName = (params.cryptoSymbol || 'BTC').replace('USDT', '');
            } else if (assetType === 'custom') {
                multiplier = customMultiplier > 0 ? customMultiplier : 1;
                tickSize = customTickSize > 0 ? customTickSize : 0.01;
                tickValue = multiplier * tickSize;
                unitName = params.customUnit || "단위";
            }

            // 단위당(1주/1계약/1코인당) 가격 손실액
            const lossPerUnit = priceDiff * multiplier;
            if (lossPerUnit <= 0) return null;

            // [P0-05 / v136 P1-12 + U-05] 비용 포함 시 단위당 예상 손실 + 2026 KRX 거래세(일반 0.20% / ETF 0.00%) + 증권사 수수료율 반영
            const customFeePctRaw = parseFloat(params.customFeePct);
            const customFeeRate = (Number.isFinite(customFeePctRaw) && customFeePctRaw >= 0) ? (customFeePctRaw / 100) : 0.001;
            const krxIsEtf = !!params.krxIsEtf;
            const krxFeePctRaw = parseFloat(params.krxFeePct);
            const krxBuyFeeRate = (Number.isFinite(krxFeePctRaw) && krxFeePctRaw >= 0) ? (krxFeePctRaw / 100) : 0.00015;
            const krxSellTaxRate = krxIsEtf ? 0 : 0.0020; // 2026년 코스피·코스닥 증권거래세 0.20% (국내상장 ETF 0.00%)
            const krxSellTotalRate = krxBuyFeeRate + krxSellTaxRate;
            // [v149 P1-22] Direction-accurate KRX entry/exit fee legs (Long: buy->sell+tax, Short: sell+tax->buy)
            const krxEntryRate = direction === 'Short' ? krxSellTotalRate : krxBuyFeeRate;
            const krxExitRate = direction === 'Short' ? krxBuyFeeRate : krxSellTotalRate;

            const calcStopLossForQty = (q) => {
                if (!(q > 0)) return 0;
                const baseLoss = q * lossPerUnit;
                if (!includeFees) return baseLoss;
                const qNotional = q * entryPrice * multiplier;
                if (assetType === 'krx') {
                    return baseLoss + (qNotional * krxEntryRate) + (q * stopLoss * multiplier * krxExitRate);
                }
                if (assetType === 'futures') {
                    return baseLoss + (q * 4.5);
                }
                if (assetType === 'us') {
                    return baseLoss + Math.max(1, qNotional * 0.0005);
                }
                if (assetType === 'crypto_krw') {
                    return baseLoss + (qNotional * 0.0005) + (q * stopLoss * multiplier * 0.0005);
                }
                if (assetType === 'crypto') {
                    return baseLoss + (qNotional * 0.0008);
                }
                if (assetType === 'custom') {
                    return baseLoss + (qNotional * customFeeRate);
                }
                return baseLoss;
            };

            let effectiveRiskPerUnit = lossPerUnit;
            let rawMaxQty = allowedRisk / lossPerUnit;
            if (includeFees) {
                if (assetType === 'krx') {
                    effectiveRiskPerUnit = lossPerUnit + (entryPrice * multiplier * krxEntryRate) + (stopLoss * multiplier * krxExitRate);
                    rawMaxQty = allowedRisk / effectiveRiskPerUnit;
                } else if (assetType === 'futures') {
                    effectiveRiskPerUnit = lossPerUnit + 4.5;
                    rawMaxQty = allowedRisk / effectiveRiskPerUnit;
                } else if (assetType === 'us') {
                    const propUnit = lossPerUnit + (entryPrice * multiplier * 0.0005);
                    const qProp = allowedRisk / propUnit;
                    const qMinFee = allowedRisk > 1 ? ((allowedRisk - 1) / lossPerUnit) : 0;
                    rawMaxQty = Math.max(0, Math.min(qProp, qMinFee));
                    effectiveRiskPerUnit = propUnit;
                } else if (assetType === 'crypto_krw') {
                    effectiveRiskPerUnit = lossPerUnit + (entryPrice * multiplier * 0.0005) + (stopLoss * multiplier * 0.0005);
                    rawMaxQty = allowedRisk / effectiveRiskPerUnit;
                } else if (assetType === 'crypto') {
                    effectiveRiskPerUnit = lossPerUnit + (entryPrice * multiplier * 0.0008);
                    rawMaxQty = allowedRisk / effectiveRiskPerUnit;
                } else if (assetType === 'custom') {
                    effectiveRiskPerUnit = lossPerUnit + (entryPrice * multiplier * customFeeRate);
                    rawMaxQty = allowedRisk / effectiveRiskPerUnit;
                }
            }
            if (!Number.isFinite(rawMaxQty) || rawMaxQty < 0) rawMaxQty = 0;

            // 적정 매수/매도 수량 (반올림 상승 금지 -> 항상 내림 + 거래소 최소주문단위/스텝 준수 + 역검산 보정)
            let qty = 0;
            let qtyStep = 1;
            let minQty = 1;
            let qtyDecimals = 0;
            let isFractional = false;
            if (assetType === 'krx' || assetType === 'futures' || assetType === 'custom') {
                qty = Math.floor(rawMaxQty + 1e-12);
                qtyStep = 1;
                minQty = 1;
                qtyDecimals = 0;
            } else if (assetType === 'us') {
                if (params.allowFractional) {
                    qtyStep = 0.001;
                    minQty = 0.001;
                    qtyDecimals = 3;
                    qty = Math.floor((rawMaxQty + 1e-12) * 1000) / 1000;
                    isFractional = true;
                } else {
                    qty = Math.floor(rawMaxQty + 1e-12);
                    qtyStep = 1;
                    minQty = 1;
                    qtyDecimals = 0;
                }
            } else if (assetType === 'crypto_krw') {
                if (entryPrice >= 1000000) { qtyStep = 0.0001; minQty = 0.0001; qtyDecimals = 4; isFractional = true; }
                else if (entryPrice >= 10000) { qtyStep = 0.001; minQty = 0.001; qtyDecimals = 3; isFractional = true; }
                else if (entryPrice >= 100) { qtyStep = 0.01; minQty = 0.01; qtyDecimals = 2; isFractional = true; }
                else { qtyStep = 1; minQty = 1; qtyDecimals = 0; isFractional = false; }
                qty = Number((Math.floor((rawMaxQty + 1e-12) / qtyStep) * qtyStep).toFixed(qtyDecimals));
            } else if (assetType === 'crypto') {
                // [v135 P0-02] Enforce exchange CRYPTO_SPECS step & minQty (e.g. BTC 0.001, ETH 0.01, SOL 0.1, XRP 1, DOGE 10)
                const cSpec = CRYPTO_SPECS[params.cryptoSymbol] || CRYPTO_SPECS['BTCUSDT'];
                qtyStep = (cSpec && cSpec.step > 0) ? cSpec.step : 0.0001;
                minQty = (cSpec && cSpec.minQty > 0) ? cSpec.minQty : qtyStep;
                if (qtyStep >= 1) {
                    qtyDecimals = 0;
                    isFractional = false;
                } else {
                    const stepStr = qtyStep.toFixed(10).replace(/0+$/, '');
                    const dotIdx = stepStr.indexOf('.');
                    qtyDecimals = dotIdx >= 0 ? Math.min(8, stepStr.length - dotIdx - 1) : 4;
                    isFractional = true;
                }
                qty = Number((Math.floor((rawMaxQty + 1e-12) / qtyStep) * qtyStep).toFixed(qtyDecimals));
            }
            // 역검산 가드: 비용 포함 실제 예상 손실이 allowedRisk(1R)를 단 1원/센트도 초과하지 않도록 보정
            let guardIter = 0;
            while (qty > 0 && calcStopLossForQty(qty) > allowedRisk + 1e-9 && guardIter < 10) {
                qty = Number(Math.max(0, qty - qtyStep).toFixed(qtyDecimals));
                guardIter++;
            }
            if (qty < minQty - 1e-12) qty = 0;
            if (!isFractional && qty < 1) qty = 0;

            // 총 포지션 가치 (Notional Value)
            const notionalValue = qty * entryPrice * multiplier;
            const portfolioPercent = capital > 0 ? (notionalValue / capital) * 100 : 0;

            // 틱 계산
            const stopTicks = tickSize > 0 ? Math.round(priceDiff / tickSize) : 0;

            // 목표가 관련 손익비(RR Ratio)
            let gainPerUnit = 0;
            let gainPercent = 0;
            let targetProfit = 0;
            let rrRatio = 0;
            let targetTicks = 0;

            if (targetPrice > 0) {
                let targetDiff = 0;
                if (direction === 'Long') {
                    if (targetPrice > entryPrice) {
                        targetDiff = targetPrice - entryPrice;
                    }
                } else {
                    if (targetPrice < entryPrice) {
                        targetDiff = entryPrice - targetPrice;
                    }
                }

                if (targetDiff > 0) {
                    gainPerUnit = targetDiff * multiplier;
                    gainPercent = (targetDiff / entryPrice) * 100;
                    targetProfit = qty * gainPerUnit;
                    rrRatio = targetDiff / priceDiff;
                    targetTicks = tickSize > 0 ? Math.round(targetDiff / tickSize) : 0;
                }
            }

            // 수수료 및 거래세 계산
            let feeCost = 0;
            let stopFeeCost = 0;
            let netProfit = targetProfit;
            let netLoss = qty * lossPerUnit;

            if (includeFees && qty > 0) {
                if (assetType === 'krx') {
                    // [v149 P1-22] 2026 매수 수수료(기본 0.015%) + 매도(거래세 일반 0.20%/ETF 0.00% + 수수료), 숏은 진입 매도·청산 매수 적용
                    const entryFee = notionalValue * krxEntryRate;
                    const targetExitFee = (qty * (targetPrice || entryPrice)) * krxExitRate;
                    const stopExitFee = (qty * stopLoss) * krxExitRate;
                    feeCost = entryFee + targetExitFee;
                    stopFeeCost = entryFee + stopExitFee;
                    // [P1-04] 비용 차감 후 음수 순손익을 0으로 클램프하지 않고 정직하게 보존
                    netProfit = targetProfit - feeCost;
                    netLoss = (qty * lossPerUnit) + stopFeeCost;
                } else if (assetType === 'futures') {
                    // 선물 계약당 왕복 수수료 (약 $4.5)
                    feeCost = qty * 4.5;
                    stopFeeCost = feeCost;
                    netProfit = targetProfit - feeCost;
                    netLoss = (qty * lossPerUnit) + stopFeeCost;
                } else if (assetType === 'us') {
                    feeCost = Math.max(1, notionalValue * 0.0005);
                    stopFeeCost = feeCost;
                    netProfit = targetProfit - feeCost;
                    netLoss = (qty * lossPerUnit) + stopFeeCost;
                } else if (assetType === 'crypto_krw') {
                    // 업비트 원화 현물 수수료 (편도 0.05%, 증권거래세 0.00%)
                    const entryFeeCr = notionalValue * 0.0005;
                    feeCost = entryFeeCr + (qty * (targetPrice || entryPrice) * 0.0005);
                    stopFeeCost = entryFeeCr + (qty * stopLoss * 0.0005);
                    netProfit = targetProfit - feeCost;
                    netLoss = (qty * lossPerUnit) + stopFeeCost;
                } else if (assetType === 'crypto') {
                    // 코인 선물 거래 수수료 (왕복 0.08%)
                    feeCost = notionalValue * 0.0008;
                    stopFeeCost = feeCost;
                    netProfit = targetProfit - feeCost;
                    netLoss = (qty * lossPerUnit) + stopFeeCost;
                } else if (assetType === 'custom') {
                    // 사용자 정의 왕복 수수료 (기본 0.10%)
                    feeCost = notionalValue * customFeeRate;
                    stopFeeCost = feeCost;
                    netProfit = targetProfit - feeCost;
                    netLoss = (qty * lossPerUnit) + stopFeeCost;
                }
            }
            const netRrRatio = (includeFees && feeCost > 0 && netLoss > 0 && targetPrice > 0 && rrRatio > 0)
                ? (netProfit / netLoss)
                : rrRatio;

            // 안전 경고 체크
            const warnings = [];
            if (qty === 0) {
                const oneUnitStopLoss = calcStopLossForQty(minQty);
                const feeNote = includeFees ? ' (수수료·거래세 포함)' : '';
                if (assetType === 'futures') {
                    warnings.push(`⚠️ 최소 1계약 예상 손절액${feeNote}($${Math.round(oneUnitStopLoss).toLocaleString()})이 1회 허용 리스크($${Math.round(allowedRisk).toLocaleString()})를 초과합니다.`);
                    const curSym = params.futuresSymbol || 'NQ';
                    if (!curSym.startsWith('M')) {
                        warnings.push(`💡 조치 권장: 1/10 크기인 마이크로(Micro) 상품(예: MNQ, MES, MGC, MCL)으로 변경하시면 안전하게 진입하실 수 있습니다.`);
                    } else {
                        warnings.push(`💡 조치 권장: 손절 가격폭을 좁히거나, 계좌 허용 리스크(%)를 현실적으로 조정하세요.`);
                    }
                } else if (assetType === 'crypto') {
                    warnings.push(`⚠️ 거래소 최소 주문단위(${minQty.toLocaleString('en-US', { maximumFractionDigits: qtyDecimals })} ${unitName}) 예상 손절액${feeNote}(${oneUnitStopLoss.toFixed(2)} USDT)이 1회 허용 리스크(${allowedRisk.toFixed(2)} USDT)를 초과하여 0 ${unitName}으로 산출되었습니다.`);
                } else {
                    warnings.push(`⚠️ 최소 거래 단위 예상 손절액${feeNote}이 1회 허용 리스크를 초과하여 0${unitName}으로 산출되었습니다. 손절폭을 좁히거나 허용 리스크를 조정하세요.`);
                }
            }

            if (notionalValue > capital && (assetType === 'krx' || assetType === 'us' || assetType === 'crypto_krw')) {
                warnings.push("⚠️ 계좌 총 예수금을 초과하는 포지션 규모입니다! (미수/신용 위험 주의)");
            }
            if (assetType === 'crypto_krw' && qty > 0 && notionalValue > 0 && notionalValue < 5000) {
                warnings.push(`⚠️ 산출 주문금액(${Math.round(notionalValue).toLocaleString()}원)이 업비트 원화 마켓 최소 주문금액(5,000원) 미만입니다. 1R 리스크 한도를 지키기 위해 수량을 강제 증액하지 않았으니 손절폭 또는 허용 리스크를 점검하세요.`);
            }
            if (assetType === 'crypto') {
                const cryptoLev = Math.max(1, Number(params.cryptoLeverage) || 1);
                const requiredMargin = notionalValue / cryptoLev;
                if (requiredMargin > capital) {
                    warnings.push(`⚠️ ${cryptoLev}x 레버리지 필요 증거금($${Math.round(requiredMargin).toLocaleString()})이 계좌 잔고($${Math.round(capital).toLocaleString()})를 초과합니다.`);
                }
                const stopPct = entryPrice > 0 ? (priceDiff / entryPrice) * 100 : 0;
                const estLiqPct = (100 / cryptoLev) * 0.9;
                if (cryptoLev > 1 && stopPct >= estLiqPct) {
                    warnings.push(`🚨 손절폭(${stopPct.toFixed(1)}%)이 ${cryptoLev}x 추정 청산폭(약 ${estLiqPct.toFixed(1)}%)에 도달/초과합니다! 레버리지를 낮추세요.`);
                }
            }
            if (targetPrice > 0 && rrRatio > 0 && includeFees && feeCost > 0 && netProfit < 0) {
                warnings.push("⚠️ 목표가가 왕복 수수료·거래세 손익분기 미만입니다. 목표가 도달 시에도 실질 순손실이 발생하므로 목표가를 높이거나 진입 구조를 재검토하세요.");
            } else if (targetPrice > 0 && rrRatio > 0 && netRrRatio < 1.5) {
                warnings.push("⚠️ 목표 손익비가 1:1.5 미만입니다. 최소 1:2 이상의 유리한 자리를 기다리는 것을 권장합니다.");
            }
            if (lossPercent > 10 && (assetType === 'krx' || assetType === 'us')) {
                warnings.push("ℹ️ 1회 손절폭이 -10% 이상으로 큽니다. 진입 타점 및 변동성 대응을 점검해보세요.");
            }

            // [P3-09 / v149 P1-14 / v206 P1-13] 비용 포함 손익분기 가격 & 1호가(1틱) 민감도 (모듈 상단 getKrxTickUnit 재사용)
            const effectiveTick = assetType === 'krx'
                ? getKrxTickUnit(entryPrice, krxIsEtf)
                : (tickSize > 0 ? tickSize : (assetType === 'us' ? 0.01 : (entryPrice >= 100 ? 1 : 0.01)));
            const inferTickDecimals = (t) => {
                if (assetType === 'krx') return 0;
                if (!Number.isFinite(t) || t <= 0) return assetType === 'crypto' ? 4 : 2;
                if (t >= 1) return assetType === 'crypto_krw' ? 0 : 2;
                const s = t.toFixed(10).replace(/0+$/, '');
                const dot = s.indexOf('.');
                return dot >= 0 ? Math.min(8, Math.max(2, s.length - dot - 1)) : 2;
            };
            const priceDecimals = inferTickDecimals(effectiveTick);
            const oneTickPnl = qty > 0 ? (qty * effectiveTick * multiplier) : 0;
            let breakevenPrice = entryPrice;
            if (includeFees && qty > 0 && entryPrice > 0) {
                const dirSign = direction === 'Long' ? 1 : -1;
                let beOffsetPerUnit = 0;
                if (assetType === 'krx') {
                    // [v148 P1-15 / v149 P1-22] KRX ETF(거래세 0%) + 롱/숏 방향별 진입·청산 수수료/거래세 정확한 손익분기
                    breakevenPrice = direction === 'Long'
                        ? (entryPrice * (1 + krxEntryRate) / Math.max(0.5, 1 - krxExitRate))
                        : (entryPrice * (1 - krxEntryRate) / (1 + krxExitRate));
                } else if (assetType === 'crypto_krw') {
                    // [v176 D-07] Exact net-zero PnL root independent of targetPrice (Upbit 0.05% each leg)
                    const crLeg = 0.0005;
                    breakevenPrice = direction === 'Long'
                        ? (entryPrice * (1 + crLeg) / (1 - crLeg))
                        : (entryPrice * (1 - crLeg) / (1 + crLeg));
                } else {
                    beOffsetPerUnit = (feeCost / (qty * multiplier));
                    breakevenPrice = entryPrice + dirSign * beOffsetPerUnit;
                }
                if (assetType === 'krx') {
                    // [v135 P1-08 / v149 P1-14] Re-evaluate KRX tick band (equity or ETF 5-won) at the breakeven price itself
                    const beTick = getKrxTickUnit(breakevenPrice, krxIsEtf);
                    breakevenPrice = direction === 'Long'
                        ? Math.ceil((breakevenPrice - 1e-12) / beTick) * beTick
                        : Math.floor((breakevenPrice + 1e-12) / beTick) * beTick;
                } else if (assetType === 'crypto_krw') {
                    breakevenPrice = snapUpbitKrwPrice(breakevenPrice, direction === 'Long' ? 'ceil' : 'floor');
                } else if (effectiveTick > 0) {
                    // [v135 P1-08] Snap breakeven price to actual instrument tick grid (e.g., NQ 0.25, 6J 0.0000005)
                    const snapped = direction === 'Long'
                        ? Math.ceil((breakevenPrice - 1e-12) / effectiveTick) * effectiveTick
                        : Math.floor((breakevenPrice + 1e-12) / effectiveTick) * effectiveTick;
                    breakevenPrice = Number(snapped.toFixed(priceDecimals));
                } else {
                    breakevenPrice = Number(breakevenPrice.toFixed(priceDecimals));
                }
            }
            const breakevenPct = entryPrice > 0 ? (Math.abs(breakevenPrice - entryPrice) / entryPrice) * 100 : 0;
            // [v135 U-02] 1R remaining buffer & next-unit excess helper
            const nextStepQty = qty > 0 ? Number((qty + qtyStep).toFixed(qtyDecimals)) : minQty;
            const nextUnitRisk1R = calcStopLossForQty(nextStepQty);
            const remainingRisk1R = qty > 0 ? Math.max(0, allowedRisk - netLoss) : allowedRisk;
            const nextUnitExcess1R = Math.max(0, nextUnitRisk1R - allowedRisk);

            return {
                assetType,
                krxIsEtf,
                direction,
                entryPrice,
                stopLoss,
                targetPrice,
                allowedRisk,
                lossPerUnit,
                priceDiff,
                lossPercent,
                multiplier,
                tickSize,
                tickValue,
                effectiveTick,
                priceDecimals,
                oneTickPnl,
                breakevenPrice,
                breakevenPct,
                stopTicks,
                targetTicks,
                qty,
                qtyStep,
                qtyDecimals,
                minQty,
                unitName,
                isFractional,
                remainingRisk1R,
                nextUnitRisk1R,
                nextUnitExcess1R,
                notionalValue,
                portfolioPercent,
                gainPerUnit,
                gainPercent,
                targetProfit,
                netProfit,
                netLoss,
                rrRatio,
                netRrRatio,
                feeCost,
                stopFeeCost,
                effectiveRiskPerUnit,
                warnings
            };
        }
    };

    // -------------------------------------------------------------
    // UTILITIES
    // -------------------------------------------------------------
    function formatKRW(val) {
        if (isNaN(val) || val === null || val === undefined) return "0원";
        return Math.round(val).toLocaleString() + "원";
    }

    function formatUSD(val, decimals = 2) {
        if (isNaN(val) || val === null || val === undefined) return "$0";
        return "$" + Number(val).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }

    function formatAssetVal(val, assetType, decimals = null) {
        const effDec = (decimals === null || decimals === undefined) ? 2 : decimals;
        if (assetType === 'crypto_krw') {
            // [v178 B-08 / v216 TR2] Respect sub-1000 KRW adaptive decimals when decimals omitted (never truncate <10 KRW to 0.00원)
            const num = Number(val);
            if (!Number.isFinite(num)) return "0원";
            const absN = Math.abs(num);
            const autoDec = (absN > 0 && absN < 0.1 ? 5 : (absN > 0 && absN < 10 ? 4 : (absN > 0 && absN < 100 ? 2 : (absN < 1000 && !Number.isInteger(num) ? 1 : 0))));
            const useDec = (decimals !== null && decimals !== undefined && decimals > 0 && (absN < 1000 || !Number.isInteger(num)))
                ? decimals
                : autoDec;
            if (useDec > 0) {
                return num.toLocaleString('ko-KR', { minimumFractionDigits: useDec, maximumFractionDigits: useDec }) + "원";
            }
            return formatKRW(num);
        }
        if (assetType === 'krx' || assetType === 'custom') return formatKRW(val);
        if (assetType === 'crypto') return Number(val).toLocaleString('en-US', { minimumFractionDigits: effDec, maximumFractionDigits: effDec }) + " USDT";
        return formatUSD(val, effDec);
    }

    function detectTradeCurrency(tradeOrMarket) {
        const m = typeof tradeOrMarket === 'object' && tradeOrMarket ? String(tradeOrMarket.market || '') : String(tradeOrMarket || '');
        const c = typeof tradeOrMarket === 'object' && tradeOrMarket ? String(tradeOrMarket.stockCode || tradeOrMarket.code || '') : '';
        const up = m.toUpperCase();
        const cUp = c.trim().toUpperCase();
        if (up.includes('UPBIT') || up.includes('KRW') || cUp.startsWith('KRW-')) return 'KRW';
        if (up.includes('CRYPTO') || up.includes('USDT') || up.includes('BTC') || up.includes('COIN')) return 'USDT';
        if (up.includes('CME') || up.includes('FUT')) return 'USD';
        if (c && (/^\d{6}$/.test(c.trim()) || /^[0-9][0-9A-Z]{5}$/.test(c.trim().toUpperCase()))) return 'KRW';
        if (typeof tradeOrMarket === 'object' && tradeOrMarket) {
            return isUsStockSafe({ code: c, market: m, currency: tradeOrMarket.currency }) ? 'USD' : 'KRW';
        }
        if (up.includes('US') || up.includes('NASDAQ') || up.includes('NYSE') || up.includes('AMEX')) return 'USD';
        return isUsStockSafe(m) ? 'USD' : 'KRW';
    }

    function formatTradeMoney(val, tradeOrMarket, withSign = false) {
        const num = Number(val);
        if (!Number.isFinite(num)) return detectTradeCurrency(tradeOrMarket) === 'KRW' ? '0원' : '$0.00';
        const cur = detectTradeCurrency(tradeOrMarket);
        const sign = withSign ? (num > 0 ? '+' : (num < 0 ? '-' : '')) : (num < 0 ? '-' : '');
        const abs = Math.abs(num);
        const usdDec = (abs > 0 && abs < 1) ? 4 : 2;
        if (cur === 'USDT') return `${sign}${abs.toLocaleString('en-US', { minimumFractionDigits: usdDec, maximumFractionDigits: usdDec })} USDT`;
        if (cur === 'USD') return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: usdDec, maximumFractionDigits: usdDec })}`;
        if (abs > 0 && abs < 1000 && (String((tradeOrMarket && (tradeOrMarket.stockCode || tradeOrMarket.code)) || '').toUpperCase().startsWith('KRW-') || String((tradeOrMarket && tradeOrMarket.market) || '').toUpperCase().includes('UPBIT'))) {
            const dec = abs < 0.1 ? 5 : (abs < 10 ? 4 : 2);
            return `${sign}${abs.toFixed(dec)}원`;
        }
        return `${sign}${Math.round(abs).toLocaleString()}원`;
    }

    function getTradeQtyUnit(market) {
        const up = String(market || '').toUpperCase();
        if (up.includes('FUT') || up.includes('CME')) return '계약';
        if (up.includes('CRYPTO') || up.includes('COIN') || up.includes('UPBIT')) return '개';
        return '주';
    }

    function renderComplianceBadge(rule, compact = false) {
        if (rule === 'Yes') {
            return `<span class="tw-badge tw-badge-status-active">${compact ? '준수' : '원칙 준수'}</span>`;
        }
        if (rule === 'Partial') {
            return `<span class="tw-badge tw-badge-status-partial">${compact ? '일부 타협' : '일부 타협'}</span>`;
        }
        return `<span class="tw-badge tw-badge-status-cancel">${compact ? '미준수' : '원칙 미준수'}</span>`;
    }

    function formatNumber(val, decimals = 1) {
        if (isNaN(val) || val === null || val === undefined) return "0";
        return Number(val).toFixed(decimals);
    }

    const fxMetaState = {
        rate: 1380,
        source: 'fallback', // 'live' | 'cache' | 'manual' | 'fallback'
        updatedAt: null,
        hydratePromise: null,
    };

    function formatFxTimeHM(updatedAt) {
        if (!updatedAt) return '';
        const s = String(updatedAt).trim();
        const m = s.match(/(\d{2}):(\d{2})/);
        if (m) return `${m[1]}:${m[2]}`;
        try {
            const d = new Date(s);
            if (!isNaN(d.getTime())) {
                return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
            }
        } catch (e) {}
        return '';
    }

    function formatFxDateShort(updatedAt) {
        if (!updatedAt) return '';
        const s = String(updatedAt).trim();
        const m = s.match(/(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/);
        if (m) return m[2] ? `${m[1]} ${m[2]}` : m[1];
        return s.slice(0, 16);
    }

    function getUsdKrwMeta() {
        if (fxMetaState.source === 'manual' && Number(fxMetaState.rate) > 900) {
            return { rate: Number(fxMetaState.rate), source: 'manual', updatedAt: fxMetaState.updatedAt };
        }
        try {
            const winCache = window._dajavataMarketIndicesCache;
            const winMi = winCache && winCache.indices && winCache.indices.USDKRW;
            if (winMi && Number(winMi.price || winMi.val) > 900) {
                const isLive = !!(winCache._isLive || winCache.isLive || winCache.source === 'live' || winMi.isLive || winMi.source === 'live');
                fxMetaState.rate = Number(winMi.price || winMi.val);
                fxMetaState.source = isLive ? 'live' : 'cache';
                fxMetaState.updatedAt = winCache.updated_at || winCache.updatedAt || winMi.updated_at || winMi.updatedAt || fxMetaState.updatedAt || null;
                return { rate: fxMetaState.rate, source: fxMetaState.source, updatedAt: fxMetaState.updatedAt };
            }
            if (window.DajavataSuite && typeof window.DajavataSuite.getUsdKrwMeta === 'function') {
                const sm = window.DajavataSuite.getUsdKrwMeta();
                if (sm && Number(sm.rate) > 900 && sm.source && sm.source !== 'fallback') {
                    fxMetaState.rate = Number(sm.rate);
                    fxMetaState.source = sm.source;
                    fxMetaState.updatedAt = sm.updatedAt || null;
                    return { rate: fxMetaState.rate, source: fxMetaState.source, updatedAt: fxMetaState.updatedAt };
                }
            }
        } catch (e) {}
        if (fxMetaState.source !== 'fallback' && Number(fxMetaState.rate) > 900) {
            return { rate: Number(fxMetaState.rate), source: fxMetaState.source, updatedAt: fxMetaState.updatedAt };
        }
        return { rate: 1380, source: 'fallback', updatedAt: null };
    }

    function getLiveUsdKrw() {
        return getUsdKrwMeta().rate;
    }

    function formatFxBadgeHtml(meta) {
        const m = meta || getUsdKrwMeta();
        const rateStr = Math.round(Number(m.rate || 1380)).toLocaleString();
        if (m.source === 'live') {
            const hm = formatFxTimeHM(m.updatedAt);
            return `실시간 환율 기준 · <b>1$ = ${rateStr}원</b>${hm ? ` (${escTwHtml(hm)})` : ''}`;
        }
        if (m.source === 'cache') {
            const dt = formatFxDateShort(m.updatedAt);
            return `캐시 환율 기준 · <b>1$ = ${rateStr}원</b>${dt ? ` (${escTwHtml(dt)})` : ''}`;
        }
        if (m.source === 'manual') {
            return `사용자 입력 환율 · <b>1$ = ${rateStr}원</b>`;
        }
        return `기본 가정 환율 · <b>1$ = ${rateStr}원</b> <span style="opacity:0.85;">(실제 환율 동기화 중)</span>`;
    }

    function refreshRiskProfileFxBadges(scopeEl, meta) {
        const m = meta || getUsdKrwMeta();
        const html = formatFxBadgeHtml(m);
        const root = scopeEl || document;
        root.querySelectorAll('.tw-rp-fx').forEach(el => {
            el.setAttribute('data-fx-source', m.source);
            el.innerHTML = html;
        });
    }

    async function hydrateFxRateAsync(onHydrated) {
        const current = getUsdKrwMeta();
        if (current.source === 'manual') return current;
        if (current.source === 'live' || current.source === 'cache') {
            if (typeof onHydrated === 'function') onHydrated(current);
            return current;
        }
        if (!fxMetaState.hydratePromise) {
            const cb = Math.floor(Date.now() / 120000);
            fxMetaState.hydratePromise = (async () => {
                try {
                    const ctrl = new AbortController();
                    const tm = setTimeout(() => ctrl.abort(), 5000);
                    const res = await fetch(`data/market_indices_cache.json?t=${cb}`, { cache: 'no-cache', signal: ctrl.signal });
                    clearTimeout(tm);
                    if (res.ok) {
                        const d = await res.json();
                        const u = d && d.indices && d.indices.USDKRW;
                        const px = u ? Number(u.price || u.val) : 0;
                        if (px > 900 && px < 2500) {
                            if (!window._dajavataMarketIndicesCache) {
                                window._dajavataMarketIndicesCache = d;
                            }
                            if (fxMetaState.source !== 'manual') {
                                fxMetaState.rate = px;
                                fxMetaState.source = 'cache';
                                fxMetaState.updatedAt = d.updated_at || d.updatedAt || null;
                            }
                        }
                    }
                } catch (e) {}
                finally {
                    fxMetaState.hydratePromise = null;
                }
                return getUsdKrwMeta();
            })();
        }
        const hydrated = await fxMetaState.hydratePromise;
        refreshRiskProfileFxBadges(document, hydrated);
        if (typeof onHydrated === 'function') onHydrated(hydrated);
        return hydrated;
    }

    // [v140 P1-09] Subscribe to live USD/KRW FX broadcast so TraderRoom badges & USD capital update instantaneously
    window.addEventListener('dajavata:fx-updated', (ev) => {
        try {
            const det = ev && ev.detail;
            const px = det ? Number(det.rate || 0) : 0;
            if (px > 900 && px < 2500 && fxMetaState.source !== 'manual') {
                fxMetaState.rate = px;
                fxMetaState.source = det.source || 'live';
                fxMetaState.updatedAt = det.updatedAt || null;
                refreshRiskProfileFxBadges(document, getUsdKrwMeta());
            }
        } catch (e) {}
    });

    function summarizeMultiCurrencyTrades(trades) {
        let krwPnl = 0, usdPnl = 0, usdtPnl = 0;
        let hasKrw = false, hasUsd = false, hasUsdt = false;
        let netR = 0, wins = 0;
        (trades || []).forEach(t => {
            const cur = detectTradeCurrency(t);
            const pnl = parseFloat(t.pnlAmount) || 0;
            const r = parseFloat(t.realizedR) || 0;
            netR += r;
            if (pnl > 0) wins++;
            if (cur === 'USD') { usdPnl += pnl; hasUsd = true; }
            else if (cur === 'USDT') { usdtPnl += pnl; hasUsdt = true; }
            else { krwPnl += pnl; hasKrw = true; }
        });
        const parts = [];
        if (hasKrw) parts.push(formatTradeMoney(krwPnl, 'KOSPI', true));
        if (hasUsd) parts.push(formatTradeMoney(usdPnl, 'US', true));
        if (hasUsdt) parts.push(formatTradeMoney(usdtPnl, 'CRYPTO', true));
        const pnlText = parts.length ? parts.join(' · ') : '0원';
        return { krwPnl, usdPnl, usdtPnl, hasKrw, hasUsd, hasUsdt, netR, wins, pnlText };
    }

    function parseRiskCapVal(raw, defVal, minVal = 0) {
        if (raw === undefined || raw === null || raw === '') return defVal;
        const n = Number(raw);
        return (Number.isFinite(n) && n >= minVal) ? n : defVal;
    }

    function renderRiskProfileBarHtml(profile, idPrefix = 'rp') {
        // [v241 V11] Honor explicit $0 USD balance for KR-only traders (nullish fallback only)
        const krwCap = parseRiskCapVal(profile.accountBalance, 10000000, 0);
        const usdCap = parseRiskCapVal(profile.usdAccountBalance, 10000, 0);
        const defR = Number(profile.defaultRiskPercent || 1.0);
        const maxHeat = Number(profile.maxHeatPct || 5.0);
        const dailyLim = Number(profile.dailyLossLimitR || 2.0);
        const fxMeta = getUsdKrwMeta();
        return `
            <div class="tw-risk-profile-bar" id="tw-risk-profile-bar-${idPrefix}">
                <div class="tw-rp-head">
                    <span class="tw-rp-title"><i class="ph-fill ph-shield-check"></i> 계좌 리스크 가드레일 프로필</span>
                    <span class="tw-rp-fx" data-fx-source="${escTwHtml(fxMeta.source)}">${formatFxBadgeHtml(fxMeta)}</span>
                </div>
                <div class="tw-rp-fields">
                    <label class="tw-rp-field">
                        <span>KRW 자본금 (원)</span>
                        <input type="number" id="${idPrefix}-krw-cap" value="${krwCap}" step="500000">
                    </label>
                    <label class="tw-rp-field">
                        <span>USD 자본금 ($)</span>
                        <input type="number" id="${idPrefix}-usd-cap" value="${usdCap}" step="500">
                    </label>
                    <label class="tw-rp-field">
                        <span>기본 1R (%)</span>
                        <input type="number" id="${idPrefix}-def-r" value="${defR}" step="0.1" min="0.1" max="10">
                    </label>
                    <label class="tw-rp-field">
                        <span>최대 Heat (%)</span>
                        <input type="number" id="${idPrefix}-max-heat" value="${maxHeat}" step="0.5" min="1" max="30">
                    </label>
                    <label class="tw-rp-field">
                        <span>일일 손실한도 (R)</span>
                        <input type="number" id="${idPrefix}-daily-lim" value="${dailyLim}" step="0.5" min="0.5" max="10">
                    </label>
                    <button type="button" class="tw-btn tw-btn-primary tw-btn-sm tw-rp-save-btn" id="${idPrefix}-save-btn">
                        <i class="ph ph-floppy-disk"></i> 프로필 저장
                    </button>
                    <button type="button" class="tw-btn tw-btn-secondary tw-btn-sm tw-rp-sync-btn" id="tw-rp-sync-pnl" data-rp-prefix="${idPrefix}" title="매매일지 실현손익(KRW/USD)을 기준 자본금에 반영하여 1R 및 Portfolio Heat를 자동 동기화합니다">
                        <i class="ph ph-arrows-clockwise"></i> 매매일지 손익 → 자본금 반영
                    </button>
                </div>
            </div>
        `;
    }

    function showTraderToast(msg) {
        let el = document.getElementById('tw-trader-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'tw-trader-toast';
            el.style.cssText = 'position:fixed; bottom:24px; right:24px; z-index:99999; max-width:420px; padding:11px 16px; border-radius:10px; font-size:12.5px; font-weight:700; color:#fff; background:rgba(15,23,42,0.96); border:1px solid #38bdf8; box-shadow:0 12px 28px rgba(0,0,0,0.45); transition:opacity 0.25s ease; opacity:0; pointer-events:none;';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.opacity = '1';
        clearTimeout(el._tid);
        el._tid = setTimeout(() => { el.style.opacity = '0'; }, 3400);
    }

    function computeJournalRealizedTotals(db) {
        const list = getClosedJournal(db);
        let krwPnl = 0;
        let usdPnl = 0;
        list.forEach(j => {
            const amt = Number(j.pnlAmount) || 0;
            const cur = detectTradeCurrency(j);
            if (cur === 'KRW') krwPnl += amt;
            else usdPnl += amt;
        });
        return { krwPnl: Math.round(krwPnl), usdPnl: Number(usdPnl.toFixed(2)), count: list.length };
    }

    function bindRiskProfileSyncPnl(container, idPrefix, onSynced) {
        const syncBtn = container.querySelector('#tw-rp-sync-pnl');
        if (!syncBtn) return;
        syncBtn.addEventListener('click', () => {
            const dbNow = Storage.load();
            const p = dbNow.profile || {};
            const totals = computeJournalRealizedTotals(dbNow);
            if (totals.count === 0) {
                showTraderToast('ℹ️ 매매일지에 기록된 실전 청산 거래가 아직 없습니다.');
                return;
            }
            const curKrw = Math.max(100000, parseRiskCapVal(container.querySelector(`#${idPrefix}-krw-cap`)?.value, parseRiskCapVal(p.accountBalance, 10000000, 100000), 100000));
            const curUsd = Math.max(0, parseRiskCapVal(container.querySelector(`#${idPrefix}-usd-cap`)?.value, parseRiskCapVal(p.usdAccountBalance, 10000, 0), 0));
            const prevSyncedKrw = Number(p.syncedJournalPnlKrw || 0);
            const prevSyncedUsd = Number(p.syncedJournalPnlUsd || 0);
            const deltaKrw = Math.round(totals.krwPnl - prevSyncedKrw);
            const deltaUsd = Number((totals.usdPnl - prevSyncedUsd).toFixed(2));
            if (deltaKrw === 0 && deltaUsd === 0) {
                showTraderToast(`✅ 최신 매매일지 실현손익이 이미 반영되어 있습니다 (누적 KRW ${totals.krwPnl >= 0 ? '+' : ''}${formatKRW(totals.krwPnl)} · USD ${totals.usdPnl >= 0 ? '+' : ''}${formatUSD(totals.usdPnl)}).`);
                return;
            }
            const nextKrw = Math.max(100000, Math.round(curKrw + deltaKrw));
            const nextUsd = Math.max(0, Number((curUsd + deltaUsd).toFixed(2)));
            const previewMsg = [
                `매매일지 미반영 실현손익(${totals.count}건 누적 기준)을 자본금에 반영할까요?`,
                `• KRW 반영액: ${deltaKrw >= 0 ? '+' : ''}${formatKRW(deltaKrw)} (${formatKRW(curKrw)} → ${formatKRW(nextKrw)})`,
                `• USD 반영액: ${deltaUsd >= 0 ? '+' : ''}${formatUSD(deltaUsd)} (${formatUSD(curUsd, 0)} → ${formatUSD(nextUsd, 2)})`,
                '반영 시 1R 사이징 및 계좌 Portfolio Heat 한도가 즉시 동기화됩니다.'
            ].join('\n');
            if (!confirm(previewMsg)) return;
            dbNow.profile = Object.assign(p, {
                accountBalance: nextKrw,
                usdAccountBalance: nextUsd,
                syncedJournalPnlKrw: totals.krwPnl,
                syncedJournalPnlUsd: totals.usdPnl
            });
            Storage.save(dbNow);
            const krwInp = container.querySelector(`#${idPrefix}-krw-cap`);
            const usdInp = container.querySelector(`#${idPrefix}-usd-cap`);
            if (krwInp) krwInp.value = String(nextKrw);
            if (usdInp) usdInp.value = String(nextUsd);
            if (typeof onSynced === 'function') onSynced(nextKrw, nextUsd);
            showTraderToast(`✅ 매매일지 손익 반영 완료! KRW ${formatKRW(nextKrw)} · USD ${formatUSD(nextUsd, 2)}`);
        });
    }

    function computePortfolioHeatAndTilt() {
        const db = Storage.load();
        const profile = (db && db.profile) || {};
        const fx = getLiveUsdKrw();
        const krwCap = Number(profile.accountBalance) || 0;
        const usdCap = Number(profile.usdAccountBalance) || 0;
        const capKrw = krwCap + (usdCap * fx);
        const maxHeatPct = Number(profile.maxHeatPct) || 5.0;
        const dailyLossLimitR = Number(profile.dailyLossLimitR) || 2.0;
        const defaultRiskPercent = Number(profile.defaultRiskPercent) || 1.0;
        let openRiskKrw = 0;
        let liveUnrealizedKrw = 0;
        let wsSyncedCount = 0;
        let heldCount = 0;
        let noStopCount = 0;
        const heatBreakdown = [];
        const liveBus = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function')
            ? window.DajavataLiveQuotes.getAllQuotes()
            : null;
        try {
            const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            if (Array.isArray(wl)) {
                wl.forEach(it => {
                    const qty = Number(it.qty || 0);
                    const avg = Number(it.avgPrice || 0);
                    const sl = Number(it.stopPrice || 0);
                    const cd = String(it.code || '').trim().toUpperCase();
                    if (qty > 0 && avg > 0) {
                        heldCount++;
                        const isUs = isUsStockSafe(it);
                        const isCrKrw = cd.startsWith('KRW-');
                        const isShort = it.direction === 'Short';
                        const mult = isUs ? fx : 1;
                        const liveQ = liveBus && cd ? (liveBus[cd] || liveBus[cd.toLowerCase()]) : null;
                        const curPx = (liveQ && Number(liveQ.price) > 0) ? Number(liveQ.price) : Number(it.lastPrice || 0);
                        if (liveQ && Number(liveQ.price) > 0) wsSyncedCount++;
                        if (curPx > 0) {
                            liveUnrealizedKrw += (isShort ? (avg - curPx) : (curPx - avg)) * qty * mult;
                        }
                        let posRiskKrw = 0;
                        let unprotected = false;
                        if (isShort) {
                            if (sl > avg) {
                                posRiskKrw = (sl - avg) * qty * mult;
                                openRiskKrw += posRiskKrw;
                            } else if (!(sl > 0)) {
                                noStopCount++;
                                unprotected = true;
                            }
                        } else {
                            if (sl > 0 && sl < avg) {
                                posRiskKrw = (avg - sl) * qty * mult;
                                openRiskKrw += posRiskKrw;
                            } else if (!(sl > 0)) {
                                noStopCount++;
                                unprotected = true;
                            }
                        }
                        heatBreakdown.push({
                            code: cd,
                            name: String(it.name || cd),
                            riskKrw: posRiskKrw,
                            heatPct: capKrw > 0 ? (posRiskKrw / capKrw) * 100 : 0,
                            unprotected,
                            avg,
                            curPx: curPx || avg,
                            isUs,
                            isCryptoKrw: isCrKrw
                        });
                    }
                });
            }
        } catch (e) {}
        heatBreakdown.sort((a, b) => (Number(b.unprotected) - Number(a.unprotected)) || (b.riskKrw - a.riskKrw));
        const openHeatPct = capKrw > 0 ? (openRiskKrw / capKrw) * 100 : 0;
        const residualHeatPct = Math.max(0, maxHeatPct - openHeatPct);
        const residualRiskKrw = capKrw > 0 ? Math.max(0, (capKrw * (maxHeatPct / 100)) - openRiskKrw) : 0;
        const journal = getClosedJournal(db);
        const chronoJournal = sortJournalChronological(journal);
        const todayIso = getKstIsoDate(0);
        const todayNetR = chronoJournal
            .filter(j => (j.exitDate || j.entryDate) === todayIso)
            .reduce((acc, j) => acc + (parseFloat(j.realizedR) || 0), 0);
        let curLossStreak = 0;
        for (let i = chronoJournal.length - 1; i >= 0; i--) {
            const r = parseFloat(chronoJournal[i].realizedR) || 0;
            if (r < 0) curLossStreak++;
            else break;
        }
        return {
            capKrw,
            fx,
            maxHeatPct,
            dailyLossLimitR,
            defaultRiskPercent,
            openRiskKrw,
            liveUnrealizedKrw,
            wsSyncedCount,
            openHeatPct,
            residualHeatPct,
            residualRiskKrw,
            todayNetR,
            heldCount,
            noStopCount,
            curLossStreak,
            heatBreakdown
        };
    }

    function getGreeting() {
        const hour = new Date().getHours();
        if (hour >= 5 && hour < 11) return "상쾌한 아침입니다 ☀️";
        if (hour >= 11 && hour < 14) return "활기찬 점심시간입니다 🍱";
        if (hour >= 14 && hour < 18) return "장 마감 점검 시간입니다 📈";
        if (hour >= 18 && hour < 22) return "좋은 저녁입니다 🌙";
        return "차분한 심야 복기 시간입니다 🌌";
    }

    function getKSTDateString() {
        const kst = getKstTodayParts();
        const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
        return `${kst.year}년 ${kst.month + 1}월 ${kst.date}일 ${days[kst.dow]}`;
    }

    // -------------------------------------------------------------
    // VIEW RENDERERS
    // -------------------------------------------------------------
    const _initKst = getKstTodayParts();
    const Views = {
        calYear: _initKst.year,
        calMonth: _initKst.month,
        currentJournalTab: 'tab-all-journal',
        currentJournalFilter: 'all',

        // 1. 오늘의 매매 (Trading Room Dashboard)
        renderToday(container) {
            const db = Storage.load();
            const plans = db.plans || [];
            const activePlans = plans.filter(p => p.status === '진행중' || p.status === '초안');
            const journal = getClosedJournal(db);
            const unreviewedTrades = journal.filter(j => !j.reviewed);
            
            // 주간/전체 요약 통계 계산
            const totalTrades = journal.length;
            const netR = journal.reduce((acc, cur) => acc + (parseFloat(cur.realizedR) || 0), 0);
            const compliantTrades = journal.filter(j => j.ruleCompliance === 'Yes').length;
            const complianceRate = totalTrades > 0 ? Math.round((compliantTrades / totalTrades) * 100) : 100;
            
            // 가장 빈번한 실수 집계
            const mistakeCounts = {};
            journal.forEach(j => {
                (j.mistakes || []).forEach(m => {
                    mistakeCounts[m] = (mistakeCounts[m] || 0) + 1;
                });
            });
            let topMistake = "아직 기록된 실수 없음 (원칙 준수 중)";
            let maxCount = 0;
            for (let [k, v] of Object.entries(mistakeCounts)) {
                if (v > maxCount) {
                    maxCount = v;
                    topMistake = `${k} (${v}회)`;
                }
            }

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-shield-check"></i> DAJAVATA TRADING ROOM</div>
                        <h2 class="tw-calc-h2">${getGreeting()}</h2>
                        <p class="tw-desc">"계획하고, 리스크를 통제하고, 차분하게 복기하세요."</p>
                        ${(() => {
                            try {
                                const bp = JSON.parse(localStorage.getItem('dajavata_books_prefs_v1') || '{}') || {};
                                const rules = Object.values(bp)
                                    .map(v => v && String(v.memo || v.note || '').trim())
                                    .filter(Boolean);
                                if (!rules.length) return '';
                                const daySeed = Math.floor(Date.now() / 86400000);
                                const picked = rules[daySeed % rules.length].split(/\r?\n/)[0].slice(0, 110);
                                return `<div id="tw-today-book-principle" style="margin-top:6px; font-size:12px; padding:5px 10px; border-radius:7px; border-left:3px solid #f59e0b; background:rgba(245,158,11,0.08); color:var(--text-main);">📚 <b>오늘의 투자 원칙:</b> ${escTwHtml(picked)}</div>`;
                            } catch (e) { return ''; }
                        })()}
                    </div>
                    <div class="tw-header-right">
                        <div class="tw-date-badge"><i class="ph ph-calendar-blank"></i> ${getKSTDateString()}</div>
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-quick-new-plan">
                            <i class="ph ph-plus-circle"></i> 새 시나리오 작성
                        </button>
                    </div>
                </div>

                <!-- Next Step 가이드 배너 -->
                <div class="tw-next-step-card">
                    <div class="tw-next-step-info">
                        <h4>NEXT ACTION • 오늘의 핵심 원칙</h4>
                        <p>${escTwHtml(db.profile.nextFocusTask || "진입 전 손절 기준을 먼저 정하고, 1R 리스크 한도를 반드시 지키세요.")}</p>
                    </div>
                    <div>
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-edit-next-focus">과제 수정</button>
                    </div>
                </div>

                <!-- 퀵 액션 카드 4종 -->
                <div class="tw-quick-grid">
                    <div class="tw-quick-card" data-nav="trader-calc">
                        <div class="tw-quick-card-top">
                            <i class="ph ph-calculator icon"></i>
                            <i class="ph ph-arrow-up-right arrow"></i>
                        </div>
                        <div class="tw-quick-card-body">
                            <h3>포지션 & 비중 계산기</h3>
                            <p>계좌 예수금과 손절폭에 맞는 최적 매수 수량 및 손익비 산출</p>
                        </div>
                    </div>
                    <div class="tw-quick-card" data-nav="trader-plan">
                        <div class="tw-quick-card-top">
                            <i class="ph ph-notepad icon"></i>
                            <i class="ph ph-arrow-up-right arrow"></i>
                        </div>
                        <div class="tw-quick-card-body">
                            <h3>새 매매 시나리오</h3>
                            <p>진입 전 무효화(손절) 기준과 진입 트리거를 먼저 잠그세요</p>
                        </div>
                    </div>
                    <div class="tw-quick-card" data-nav="trader-plan">
                        <div class="tw-quick-card-top">
                            <i class="ph ph-clock-countdown icon"></i>
                            <i class="ph ph-arrow-up-right arrow"></i>
                        </div>
                        ${activePlans.length > 0 ? `<div class="tw-quick-card-badge">${activePlans.length}건</div>` : ''}
                        <div class="tw-quick-card-body">
                            <h3>진행 중 시나리오</h3>
                            <p>기획되어 감시 중이거나 체결을 기다리는 매매 계획</p>
                        </div>
                    </div>
                    <div class="tw-quick-card" data-nav="trader-journal">
                        <div class="tw-quick-card-top">
                            <i class="ph ph-book-open icon"></i>
                            <i class="ph ph-arrow-up-right arrow"></i>
                        </div>
                        ${unreviewedTrades.length > 0 ? `<div class="tw-quick-card-badge">${unreviewedTrades.length}건</div>` : ''}
                        <div class="tw-quick-card-body">
                            <h3>복기 대기 노트</h3>
                            <p>청산 완료 후 실전 피드백 및 배운 점 작성을 기다리는 거래</p>
                        </div>
                    </div>
                </div>

                <!-- 주간 핵심 KPI 바 -->
                <div class="tw-kpi-bar">
                    <div class="tw-kpi-item">
                        <div class="label"><i class="ph ph-trend-up"></i> 누적 Net R (손익비 합계)</div>
                        <div class="val ${netR >= 0 ? 'pos' : 'neg'}">${netR >= 0 ? '+' : ''}${formatNumber(netR, 2)} R</div>
                        <div class="sub">1R = ${formatKRW(db.profile.accountBalance * (db.profile.defaultRiskPercent / 100))}</div>
                    </div>
                    <div class="tw-kpi-item">
                        <div class="label"><i class="ph ph-check-circle"></i> 원칙 준수율</div>
                        <div class="val ${complianceRate >= 80 ? 'pos' : ''}">${complianceRate}%</div>
                        <div class="sub">평가된 거래 기준 (Yes 비율)</div>
                    </div>
                    <div class="tw-kpi-item">
                        <div class="label"><i class="ph ph-chart-bar"></i> 총 완료 매매</div>
                        <div class="val">${totalTrades}건</div>
                        <div class="sub">복기 완료 ${journal.filter(j=>j.reviewed).length}건</div>
                    </div>
                    <div class="tw-kpi-item">
                        <div class="label"><i class="ph ph-warning-circle"></i> 가장 반복된 실수</div>
                        <div class="val" style="font-size:15px; margin-top:4px;">${escTwHtml(topMistake)}</div>
                        <div class="sub">복기 노트에서 분석된 취약점</div>
                    </div>
                </div>

                <!-- 2단 메인 대시보드 레이아웃 -->
                <div class="tw-dashboard-split">
                    <!-- 좌측: 진행 중 시나리오 & 최근 거래 -->
                    <div class="tw-dashboard-main">
                        <div class="tw-section-card">
                            <div class="tw-section-title">
                                <h3><i class="ph ph-notepad"></i> 진행 중인 매매 시나리오</h3>
                                <button class="tw-btn-link" id="link-go-plan">전체보기 <i class="ph ph-caret-right"></i></button>
                            </div>
                            <div id="today-plans-container">
                                ${activePlans.length === 0 ? `
                                    <div class="tw-empty-box">
                                        <i class="ph ph-file-dashed"></i>
                                        현재 진행 중인 시나리오가 없습니다.<br>
                                        [새 시나리오 작성] 버튼을 눌러 다음 매매 계획을 먼저 수립하세요.
                                    </div>
                                ` : `
                                    <div class="tw-table-wrap"><table class="tw-table">
                                        <thead>
                                            <tr>
                                                <th>종목명</th>
                                                <th>셋업 기법</th>
                                                <th>타임프레임</th>
                                                <th>목표 손익비</th>
                                                <th>상태</th>
                                                <th>관리</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            ${activePlans.map(p => `
                                                <tr>
                                                    <td>
                                                        <strong style="color:#fff;">${escHtml(p.stockName)}</strong> 
                                                        <span style="font-size:11px; color:var(--text-muted);">${escHtml(p.stockCode || '')}</span>
                                                    </td>
                                                    <td>${escHtml(p.setup || '-')}</td>
                                                    <td>${escHtml(p.timeframe || '-')}</td>
                                                    <td><strong class="pos">1 : ${p.riskCalc ? formatNumber(p.riskCalc.rrRatio, 1) : '-'}</strong></td>
                                                    <td><span class="tw-badge tw-badge-status-active">${escHtml(p.status)}</span></td>
                                                    <td>
                                                        <button class="tw-btn tw-btn-secondary tw-btn-sm btn-open-plan" data-id="${p.id}">열기</button>
                                                    </td>
                                                </tr>
                                            `).join('')}
                                        </tbody>
                                    </table></div>
                                `}
                            </div>
                        </div>

                        <div class="tw-section-card">
                            <div class="tw-section-title">
                                <h3><i class="ph ph-clock-counter-clockwise"></i> 최근 매매일지</h3>
                                <button class="tw-btn-link" id="link-go-journal">매매일지 전체보기 <i class="ph ph-caret-right"></i></button>
                            </div>
                            <div id="today-recent-trades">
                                ${journal.length === 0 ? `
                                    <div class="tw-empty-box">
                                        <i class="ph ph-book-open"></i>
                                        아직 등록된 매매일지가 없습니다.
                                    </div>
                                ` : `
                                    <div class="tw-table-wrap"><table class="tw-table">
                                        <thead>
                                            <tr>
                                                <th>청산일</th>
                                                <th>종목명</th>
                                                <th>매매기법</th>
                                                <th>실현 손익</th>
                                                <th>실현 R</th>
                                                <th>원칙 준수</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            ${journal.slice(0, 4).map(j => `
                                                <tr>
                                                    <td>${escHtml(j.exitDate || j.entryDate)}</td>
                                                    <td><strong style="color:#fff;">${escHtml(j.stockName)}</strong></td>
                                                    <td>${escHtml(j.setup || '-')}</td>
                                                    <td class="${j.pnlAmount >= 0 ? 'pos' : 'neg'}"><strong>${formatTradeMoney(j.pnlAmount, j, true)}</strong></td>
                                                    <td class="${j.realizedR >= 0 ? 'pos' : 'neg'}"><strong>${j.realizedR >= 0 ? '+' : ''}${formatNumber(j.realizedR, 2)}R</strong></td>
                                                    <td>
                                                        ${renderComplianceBadge(j.ruleCompliance, false)}
                                                    </td>
                                                </tr>
                                            `).join('')}
                                        </tbody>
                                    </table></div>
                                `}
                            </div>
                        </div>
                    </div>

                    <!-- 우측: 오늘의 Focus & 비진입 기록 & 세션 노트 -->
                    <div class="tw-dashboard-sidebar">
                        <!-- 오늘의 Focus -->
                        <div class="tw-section-card">
                            <div class="tw-section-title">
                                <h3><i class="ph ph-check-square-offset"></i> 오늘의 매매 Focus</h3>
                            </div>
                            <div id="focus-checklist-container">
                                ${(db.focusList || []).map(f => `
                                    <div class="tw-focus-item ${f.done ? 'done' : ''}" data-id="${f.id}">
                                        <div class="tw-focus-item-left">
                                            <input type="checkbox" class="focus-chk" ${f.done ? 'checked' : ''}>
                                            <span>${escHtml(f.text)}</span>
                                        </div>
                                        <div class="tw-focus-item-actions">
                                            <button class="tw-icon-btn btn-del-focus" title="삭제"><i class="ph ph-trash"></i></button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                            <div class="tw-focus-add-box">
                                <input type="text" id="input-new-focus" placeholder="새 체크리스트 항목 입력...">
                                <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-add-focus" aria-label="집중 종목 추가" title="집중 종목 추가"><i class="ph ph-plus" aria-hidden="true"></i></button>
                            </div>
                        </div>

                        <!-- 비진입 기록 (뇌동방지) -->
                        <div class="tw-section-card">
                            <div class="tw-section-title">
                                <h3><i class="ph ph-hand-palm"></i> 비진입 기록 (뇌동 방지)</h3>
                            </div>
                            <p style="font-size:12px; color:var(--text-muted); line-height:1.45; margin-bottom:12px;">
                                "비진입도 훌륭한 투자 결정입니다. 뇌동매매를 참고 진입하지 않은 이유를 남겨보세요."
                            </p>
                            <button class="tw-btn tw-btn-secondary" style="width:100%;" id="btn-quick-skip-log">
                                <i class="ph ph-shield"></i> + 비진입 사유 기록하기
                            </button>
                        </div>

                        <!-- 장중 세션 노트 -->
                        <div class="tw-section-card">
                            <div class="tw-section-title">
                                <h3><i class="ph ph-pencil-simple-line"></i> 장중 관찰 노트</h3>
                                <span style="font-size:11px; color:var(--text-muted);" id="note-save-status">자동 저장됨</span>
                            </div>
                            <textarea class="tw-note-textarea" id="today-session-notes" placeholder="당일 주요 시장 변곡점, 섹터 흐름, 지지/저항 반응 등을 메모하세요...">${escTwHtml(db.sessionNotes || '')}</textarea>
                        </div>
                    </div>
                </div>
            `;

            // 이벤트 바인딩
            this.bindTodayEvents(container);
        },

        bindTodayEvents(container) {
            // 퀵 카드 클릭 네비게이션
            container.querySelectorAll('.tw-quick-card').forEach(card => {
                card.addEventListener('click', () => {
                    const nav = card.getAttribute('data-nav');
                    if (nav && window.TraderRoom) window.TraderRoom.navigate(nav);
                });
            });

            const linkPlan = container.querySelector('#link-go-plan');
            if (linkPlan) linkPlan.addEventListener('click', () => window.TraderRoom.navigate('trader-plan'));

            const linkJournal = container.querySelector('#link-go-journal');
            if (linkJournal) linkJournal.addEventListener('click', () => window.TraderRoom.navigate('trader-journal'));

            const btnNewPlan = container.querySelector('#btn-quick-new-plan');
            if (btnNewPlan) btnNewPlan.addEventListener('click', () => window.TraderRoom.navigate('trader-plan', { action: 'new' }));

            // 시나리오 열기
            container.querySelectorAll('.btn-open-plan').forEach(btn => {
                btn.addEventListener('click', () => {
                    const planId = btn.getAttribute('data-id');
                    window.TraderRoom.navigate('trader-plan', { viewPlanId: planId });
                });
            });

            // Focus 체크리스트 토글 & 추가 & 삭제
            const focusContainer = container.querySelector('#focus-checklist-container');
            if (focusContainer) {
                focusContainer.addEventListener('change', (e) => {
                    if (e.target.classList.contains('focus-chk')) {
                        const itemEl = e.target.closest('.tw-focus-item');
                        const id = String(itemEl.getAttribute('data-id') || '');
                        const db = Storage.load();
                        const target = (db.focusList || []).find(f => String(f.id) === id);
                        if (target) {
                            target.done = e.target.checked;
                            Storage.save(db);
                            itemEl.classList.toggle('done', target.done);
                        }
                    }
                });

                focusContainer.addEventListener('click', (e) => {
                    const delBtn = e.target.closest('.btn-del-focus');
                    if (delBtn) {
                        const itemEl = delBtn.closest('.tw-focus-item');
                        const id = String(itemEl.getAttribute('data-id') || '');
                        const db = Storage.load();
                        db.focusList = (db.focusList || []).filter(f => String(f.id) !== id);
                        Storage.save(db);
                        itemEl.remove();
                    }
                });
            }

            const inputNewFocus = container.querySelector('#input-new-focus');
            const btnAddFocus = container.querySelector('#btn-add-focus');
            const addFocusItem = () => {
                const text = (inputNewFocus.value || '').trim();
                if (!text) return;
                const db = Storage.load();
                db.focusList = db.focusList || [];
                const newItem = { id: Date.now(), text: text, done: false };
                db.focusList.push(newItem);
                Storage.save(db);
                inputNewFocus.value = '';
                this.renderToday(container);
            };
            if (btnAddFocus) btnAddFocus.addEventListener('click', addFocusItem);
            if (inputNewFocus) {
                inputNewFocus.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') addFocusItem();
                });
            }

            // 세션 노트 자동 저장
            const notesTextarea = container.querySelector('#today-session-notes');
            const saveStatus = container.querySelector('#note-save-status');
            let noteTimer = null;
            if (notesTextarea) {
                notesTextarea.addEventListener('input', () => {
                    if (saveStatus) saveStatus.textContent = "저장 중...";
                    clearTimeout(noteTimer);
                    noteTimer = setTimeout(() => {
                        const db = Storage.load();
                        db.sessionNotes = notesTextarea.value;
                        Storage.save(db);
                        if (saveStatus) saveStatus.textContent = "자동 저장됨";
                    }, 500);
                });
            }

            // 비진입 모달
            const btnSkipLog = container.querySelector('#btn-quick-skip-log');
            if (btnSkipLog) {
                btnSkipLog.addEventListener('click', () => {
                    this.showSkipLogModal(container);
                });
            }

            // 핵심 과제 수정
            const btnEditFocus = container.querySelector('#btn-edit-next-focus');
            if (btnEditFocus) {
                btnEditFocus.addEventListener('click', () => {
                    const db = Storage.load();
                    const current = db.profile.nextFocusTask || "";
                    const promptVal = prompt("오늘 집중할 단 하나의 원칙 과제를 입력하세요:", current);
                    if (promptVal !== null) {
                        db.profile.nextFocusTask = promptVal.trim();
                        Storage.save(db);
                        this.renderToday(container);
                    }
                });
            }
            if (window.DajavataSuite && typeof window.DajavataSuite.mountRoutineDesk === 'function') {
                window.DajavataSuite.mountRoutineDesk(container);
            }
        },

        // 비진입 기록 모달
        showSkipLogModal(container, onSaved = null) {
            const modal = document.createElement('div');
            modal.className = 'tw-modal-overlay';
            modal.innerHTML = `
                <div class="tw-modal">
                    <div class="tw-modal-header">
                        <h3><i class="ph ph-hand-palm" style="color:var(--pos);"></i> 뇌동 방지 비진입 기록</h3>
                        <button type="button" class="tw-icon-btn btn-close-modal" aria-label="닫기"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="tw-modal-body">
                        <p style="font-size:13px; color:var(--text-muted); margin-bottom:16px;">
                            충동적으로 매수하고 싶었지만 원칙에 의해 진입을 참은 이유를 기록하세요.
                        </p>
                        <div class="tw-form-group">
                            <label>종목명 <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="modal-skip-stock" placeholder="예: 삼천당제약">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>원래 진입하려 했던 유혹/이유</label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="modal-skip-intent" placeholder="예: 급등 vi 발동 후 호가창에 거래량이 몰려서">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>매수를 참아낸 원칙적 이유 <span class="req">*</span></label>
                            <textarea class="tw-note-textarea" id="modal-skip-reason" placeholder="예: 당일 손절폭 대비 기대 손익비가 1:1도 안 나오는 위험한 추격 자리였음."></textarea>
                        </div>
                    </div>
                    <div class="tw-modal-footer">
                        <button class="tw-btn tw-btn-secondary btn-close-modal">취소</button>
                        <button class="tw-btn tw-btn-primary" id="btn-save-skip">비진입 결정 저장</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);

            const onSkipEsc = (ev) => { if (ev.key === 'Escape') closeModal(); };
            const closeModal = () => { document.removeEventListener('keydown', onSkipEsc); modal.remove(); };
            document.addEventListener('keydown', onSkipEsc);
            modal.addEventListener('click', (ev) => { if (ev.target === modal) closeModal(); });
            modal.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', closeModal));

            const saveBtn = modal.querySelector('#btn-save-skip');
            saveBtn.addEventListener('click', () => {
                const stock = modal.querySelector('#modal-skip-stock').value.trim();
                const intent = modal.querySelector('#modal-skip-intent').value.trim();
                const reason = modal.querySelector('#modal-skip-reason').value.trim();

                if (!stock || !reason) {
                    alert("종목명과 참아낸 이유는 필수 입력입니다.");
                    return;
                }

                const db = Storage.load();
                db.skipLogs = db.skipLogs || [];
                db.skipLogs.unshift({
                    id: "skip-" + Date.now(),
                    date: getKstIsoDate(0),
                    stockName: stock,
                    intendedSetup: intent,
                    reason: reason,
                    marketContext: ""
                });
                Storage.save(db);
                alert("비진입 결정이 성공적으로 기록되었습니다! 원칙 준수 훌륭합니다.");
                closeModal();
                if (typeof onSaved === 'function') onSaved();
            });
        },

        // 2. 글로벌 멀티자산 포지션 & 리스크 계산기 (Multi-Asset Risk Calculator View)
        renderCalculator(container, rawInitialParams = {}) {
            const db = Storage.load();
            const profile = db.profile || {};
            const initialParams = normalizeCalcParams(rawInitialParams);
            const baseDefRiskPct = Math.max(0.1, Number(profile.defaultRiskPercent) || 1.0);
            const regimeRiskAppliedPct = initialParams.riskMultiplier
                ? Number((baseDefRiskPct * initialParams.riskMultiplier).toFixed(2))
                : (initialParams.riskValue && !initialParams.isExternalHandoff ? Number(initialParams.riskValue) : null);
            initialParams.regimeRiskAppliedPct = regimeRiskAppliedPct;

            // [v138 P1-08] Stock-only handoff (e.g. News Wire [계산기]): auto-hydrate live price & default -4%/+8% stop/target
            let autoHydratedFromLive = false;
            if (initialParams.isExternalHandoff && !initialParams.hasValidExternalPrices && (initialParams.code || initialParams.stockName)) {
                const lookupCode = String(initialParams.code || '').trim().toUpperCase();
                const lookupName = String(initialParams.stockName || '').trim().toLowerCase();
                let livePx = 0;
                const busQ = lookupCode ? getLiveBusQuote(lookupCode) : null;
                if (busQ && busQ.price > 0) livePx = Number(busQ.price);
                if (!(livePx > 0)) {
                    const scannerSt = typeof window.ChartScanner?.getState === 'function' ? window.ChartScanner.getState() : null;
                    const pools = [
                        ...(Array.isArray(window.allStocks) ? window.allStocks : []),
                        ...(Array.isArray(window.OVERSEAS_STOCKS) ? window.OVERSEAS_STOCKS : []),
                        ...(Array.isArray(scannerSt?.overseasUniverse) ? scannerSt.overseasUniverse : [])
                    ];
                    const hit = pools.find(s => s && ((lookupCode && String(s.code || '').toUpperCase() === lookupCode) || (lookupName && String(s.name || '').toLowerCase() === lookupName)));
                    if (hit) {
                        const candPx = Number(hit.current_price || hit.price || 0);
                        if (candPx > 0) livePx = candPx;
                        if (!initialParams.stockName && hit.name) initialParams.stockName = hit.name;
                    }
                }
                if (livePx > 0) {
                    const isOv = initialParams.assetType === 'us';
                    const isInitEtf = !isOv && /\b(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|TIMEFOLIO|ARIRANG|KOSEF|KBSTAR|KOACT|WON|1Q|ETF|ETN)\b|ETF|ETN/i.test(`${initialParams.stockName || ''} ${initialParams.market || ''}`);
                    const snapTick = (v, m = 'nearest') => {
                        if (initialParams.assetType === 'crypto_krw') return snapUpbitKrwPrice(v, m);
                        if (isOv) return Number(v.toFixed(v < 1 ? 4 : 2));
                        const u = isInitEtf
                            ? (v < 2000 ? 1 : 5)
                            : (v < 2000 ? 1 : (v < 5000 ? 5 : (v < 20000 ? 10 : (v < 50000 ? 50 : (v < 200000 ? 100 : (v < 500000 ? 500 : 1000))))));
                        if (m === 'floor') return Math.floor(v / u) * u;
                        if (m === 'ceil') return Math.ceil(v / u) * u;
                        return Math.round(v / u) * u;
                    };
                    const isShort = initialParams.direction === 'Short';
                    initialParams.entryPrice = snapTick(livePx, 'nearest');
                    initialParams.stopPrice = snapTick(livePx * (isShort ? 1.04 : 0.96), isShort ? 'ceil' : 'floor');
                    initialParams.targetPrice = snapTick(livePx * (isShort ? 0.92 : 1.08), isShort ? 'floor' : 'ceil');
                    initialParams.hasValidExternalPrices = true;
                    autoHydratedFromLive = true;
                }
            }

            let currentAsset = initialParams.assetType || 'krx'; // 'krx', 'us', 'futures', 'crypto', 'custom'

            const fmtHandoffPx = (v) => {
                if (v == null || v === '' || !Number.isFinite(Number(v))) return '-';
                const n = Number(v);
                if (initialParams.currency === 'USD') {
                    return `$${n.toLocaleString(undefined, { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 })}`;
                }
                if ((currentAsset === 'crypto_krw' || String(initialParams.symbol || '').toUpperCase().startsWith('KRW-')) && n > 0 && n < 1000) {
                    return `${n.toFixed(n < 0.1 ? 5 : (n < 10 ? 4 : 2))}원`;
                }
                return `${Math.round(n).toLocaleString()}원`;
            };
            let handoffBannerHtml = '';
            if (regimeRiskAppliedPct && !initialParams.isExternalHandoff) {
                const multTag = initialParams.riskMultiplier ? ` = ${initialParams.riskMultiplier}R` : '';
                handoffBannerHtml = `
                    <div class="tw-calc-handoff-banner ok" id="tw-calc-handoff-banner">
                        <span class="tw-ch-badge">🧭 장전 레짐 플레이북 적용됨</span>
                        <span class="tw-ch-summary">
                            권장 1회 리스크 <strong>${regimeRiskAppliedPct}%${multTag}</strong> (기본 ${baseDefRiskPct}% 기준)가 자동 세팅되었습니다. 원하는 종목을 검색하거나 진입·손절가를 입력해 주수를 산출하세요.
                        </span>
                    </div>
                `;
            } else if (initialParams.isExternalHandoff) {
                if (initialParams.hasValidExternalPrices) {
                    const tfTxt = initialParams.timeframe ? ` · 주기 ${escHtml(initialParams.timeframe)}` : '';
                    const srcTxt = initialParams.source ? `[${escHtml(initialParams.source)}] ` : '';
                    const codeTxt = initialParams.code && !initialParams.stockName.includes(initialParams.code) ? ` (${escHtml(initialParams.code)})` : '';
                    const badgeTxt = autoHydratedFromLive ? '📌 현재가 기준 자동 세팅' : '📥 차트 타점 수신';
                    const subNote = autoHydratedFromLive ? ' (기본 손절 -4% / 목표 +8%)' : '';
                    handoffBannerHtml = `
                        <div class="tw-calc-handoff-banner ok" id="tw-calc-handoff-banner">
                            <span class="tw-ch-badge">${badgeTxt}</span>
                            <span class="tw-ch-summary">
                                ${srcTxt}<strong>${escHtml(initialParams.stockName || initialParams.code || '종목')}</strong>${codeTxt}
                                · <b>${escHtml(initialParams.market)}</b> · <b>${escHtml(initialParams.currency)}</b>${tfTxt}
                                · 진입 <b>${fmtHandoffPx(initialParams.entryPrice)}</b>
                                / 손절 <b>${fmtHandoffPx(initialParams.stopPrice)}</b>
                                / 목표 <b>${fmtHandoffPx(initialParams.targetPrice)}</b>${subNote}
                            </span>
                        </div>
                    `;
                } else {
                    handoffBannerHtml = `
                        <div class="tw-calc-handoff-banner warn" id="tw-calc-handoff-banner">
                            <span class="tw-ch-badge">⚠️ 전송 가격 확인 필요</span>
                            <span class="tw-ch-summary">
                                <strong>${escHtml(initialParams.stockName || initialParams.code || '전송된 종목')}</strong> (${escHtml(initialParams.market)} · ${escHtml(initialParams.currency)})의 진입/손절 가격을 정상 수신하지 못해 예시 수량 산출을 중단했습니다. 가격을 직접 입력해 주세요.
                            </span>
                        </div>
                    `;
                }
            }

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-shield-check"></i> DAJAVATA RISK & SIZING ENGINE</div>
                        <h2 id="calc-main-title" class="tw-calc-h2">포지션 & 리스크 사이징 계산기</h2>
                        <p class="tw-desc">"진입 버튼을 누르기 전, 1회 거래에 감수할 최대 손실(1R)과 최적 계약/주수를 확정하세요."</p>
                    </div>
                    <div class="tw-header-right" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-calc-open-chart" type="button" title="입력된 종목의 AI 차트 스캐너 바로 열기">
                            <i class="ph ph-chart-line-up"></i> 📈 AI 차트 열기
                        </button>
                        <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-reset-calc">
                            <i class="ph ph-arrows-counter-clockwise"></i> 초기화
                        </button>
                    </div>
                </div>
                ${handoffBannerHtml}
                ${renderRiskProfileBarHtml(profile, 'calc-rp')}

                <!-- 자산군 선택 세그먼트 (복붙 방지 다자바타 독자 탭) -->
                <div class="tw-market-tabs" id="calc-market-tabs">
                    <button class="tw-market-tab-btn active" data-asset="krx">
                        <span class="flag">🇰🇷</span>
                        <span class="name">국내 주식</span>
                        <span class="sub">KRX · 원화</span>
                    </button>
                    <button class="tw-market-tab-btn" data-asset="us">
                        <span class="flag">🇺🇸</span>
                        <span class="name">미국 주식</span>
                        <span class="sub">US Equity · USD</span>
                    </button>
                    <button class="tw-market-tab-btn" data-asset="futures">
                        <span class="flag">🌐</span>
                        <span class="name">해외선물 (CME)</span>
                        <span class="sub">Futures · 승수/틱</span>
                    </button>
                    <button class="tw-market-tab-btn" data-asset="crypto_krw">
                        <span class="flag">🇰🇷🪙</span>
                        <span class="name">원화 코인</span>
                        <span class="sub">Upbit · KRW 현물</span>
                    </button>
                    <button class="tw-market-tab-btn" data-asset="crypto">
                        <span class="flag">🪙</span>
                        <span class="name">가상자산</span>
                        <span class="sub">Crypto · USDT</span>
                    </button>
                    <button class="tw-market-tab-btn" data-asset="custom">
                        <span class="flag">📐</span>
                        <span class="name">사용자 정의</span>
                        <span class="sub">Custom Multiplier</span>
                    </button>
                </div>

                <div class="tw-calc-grid">
                    <!-- 좌측 입력 폼 -->
                    <div class="tw-calc-form-container">
                        <div class="tw-section-card">
                            <!-- STEP 1: 시드 자산 & 허용 리스크 (1R) -->
                            <div class="tw-section-title">
                                <h3><i class="ph ph-wallet"></i> 1단계: 운용 자본금 & 1R 허용 리스크</h3>
                            </div>

                            <div class="tw-input-grid-2">
                                <div class="tw-form-group">
                                    <label id="label-calc-capital" for="calc-capital">총 계좌 운용 자산 <span class="req">*</span></label>
                                    <div class="tw-input-wrapper">
                                        <input type="number" id="calc-capital" value="${profile.accountBalance || 10000000}" step="100000">
                                        <span class="tw-input-unit" id="unit-calc-capital">원</span>
                                    </div>
                                    <label class="tw-eff-eq-toggle" title="워치리스트 보유 종목의 실시간 미실현 손익을 운용 자본금에 자동 가감해 1R 비중을 동적으로 산출합니다">
                                        <input type="checkbox" id="calc-use-live-equity">
                                        <span>⚡ 실시간 미실현 손익 반영 동적 자본금</span>
                                    </label>
                                </div>
                                <div class="tw-form-group">
                                    <label>1R 리스크 입력 모드</label>
                                    <div class="tw-toggle-group" style="margin-bottom:0;">
                                        <button class="tw-toggle-btn active" data-mode="percent" id="btn-mode-pct">자산 비율 (%)</button>
                                        <button class="tw-toggle-btn" data-mode="fixed" id="btn-mode-fixed">확정 금액</button>
                                    </div>
                                </div>
                            </div>

                            <div class="tw-form-group">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:7px;">
                                    <label for="calc-risk-val" style="margin-bottom:0;">1회 거래당 최대 감수 손실 (1R) <span class="req">*</span></label>
                                    <!-- 퀵 비율 버튼 -->
                                    <div class="tw-quick-risk-group" id="quick-risk-pills">
                                        <button type="button" class="tw-risk-pill" data-val="0.5">0.5%</button>
                                        <button type="button" class="tw-risk-pill active" data-val="1.0">1.0% (원칙)</button>
                                        <button type="button" class="tw-risk-pill" data-val="1.5">1.5%</button>
                                        <button type="button" class="tw-risk-pill" data-val="2.0">2.0%</button>
                                    </div>
                                </div>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="calc-risk-val" aria-describedby="calc-risk-guide" value="${profile.defaultRiskPercent || 1.0}" step="0.1">
                                    <span class="tw-input-unit" id="calc-risk-unit">%</span>
                                </div>
                                <div style="font-size:11px; color:var(--text-muted); margin-top:5px;" id="calc-risk-guide">
                                    * 실전 매매에서는 1회 거래당 총 자본의 1% ~ 2% 이내 손실 설정을 강력히 권장합니다.
                                </div>
                            </div>

                            <hr style="border:none; border-top:1px solid rgba(255,255,255,0.06); margin: 22px 0 18px;">

                            <!-- STEP 2: 대상 상품 & 계약 스펙 -->
                            <div class="tw-section-title">
                                <h3><i class="ph ph-cube"></i> 2단계: 거래 상품 & 계약 스펙</h3>
                            </div>

                            <!-- 동적 상품 영역 -->
                            <div id="calc-asset-dynamic-fields">
                                <!-- JS 동적 렌더링 -->
                            </div>

                            <hr style="border:none; border-top:1px solid rgba(255,255,255,0.06); margin: 22px 0 18px;">

                            <!-- STEP 3: 진입 전략 & 무효화(손절) 타점 -->
                            <div class="tw-section-title" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                                <h3><i class="ph ph-crosshair"></i> 3단계: 진입 호가 & 원칙 손절 타점</h3>
                                <!-- 포지션 방향 토글러 및 국내주식 전용 배지 -->
                                <div id="calc-dir-controls" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                    <button type="button" id="btn-snap-krx-ticks" class="tw-btn tw-btn-outline" style="padding:4px 10px; font-size:11.5px; ${(currentAsset === 'krx' || currentAsset === 'crypto_krw') ? 'display:inline-flex;' : 'display:none;'}" title="진입가·손절가·목표가를 공식 호가 단위(KRX/업비트)로 자동 반올림 맞춤">
                                        ${currentAsset === 'crypto_krw' ? '🎯 업비트 호가맞춤' : '🎯 호가 맞춤'}
                                    </button>
                                    <div class="tw-dir-badge-lock" id="calc-dir-lock" style="${currentAsset === 'krx' ? 'display:inline-flex;' : 'display:none;'}">
                                        <i class="ph ph-shield-check"></i> 현물 매수(롱) 전용 시장
                                    </div>
                                    <div class="tw-pos-direction-toggle" id="calc-dir-toggle" style="${currentAsset === 'krx' ? 'display:none;' : 'display:inline-flex;'}">
                                        <button type="button" class="tw-dir-btn active" data-dir="Long" id="btn-dir-long">
                                            <i class="ph ph-trend-up"></i> LONG (매수)
                                        </button>
                                        <button type="button" class="tw-dir-btn" data-dir="Short" id="btn-dir-short">
                                            <i class="ph ph-trend-down"></i> <span id="label-short-btn">${currentAsset === 'us' ? 'SHORT (공매도)' : 'SHORT (매도)'}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div class="tw-input-grid-3">
                                <div class="tw-form-group">
                                    <label>진입 예정가 <span class="req">*</span></label>
                                    <div class="tw-input-wrapper">
                                        <input type="number" id="calc-entry-price" placeholder="예: 32800" step="any">
                                        <span class="tw-input-unit" id="unit-entry">원</span>
                                    </div>
                                    <div class="tw-field-sub-note" id="note-entry">계획 진입 목표가</div>
                                </div>
                                <div class="tw-form-group">
                                    <label id="label-stop-loss">원칙 손절가 (무효화선) <span class="req">*</span></label>
                                    <div class="tw-input-wrapper">
                                        <input type="number" id="calc-stop-loss" placeholder="예: 31800" step="any">
                                        <span class="tw-input-unit" id="unit-stop">원</span>
                                    </div>
                                    <div class="tw-field-sub-note" id="note-stop" style="display:flex; align-items:center; justify-content:space-between;">
                                        <span id="badge-stop-ticks" class="tw-tick-pill">손절폭: 0</span>
                                        <span id="guide-stop-dir" style="color:var(--text-muted); font-size:11px;">(진입가 하방)</span>
                                    </div>
                                </div>
                                <div class="tw-form-group">
                                    <label id="label-target-price">목표 익절가 (1차 TP)</label>
                                    <div class="tw-input-wrapper">
                                        <input type="number" id="calc-target-price" placeholder="예: 35500" step="any">
                                        <span class="tw-input-unit" id="unit-target">원</span>
                                    </div>
                                    <div class="tw-field-sub-note" id="note-target" style="display:flex; align-items:center; justify-content:space-between;">
                                        <span id="badge-target-ticks" class="tw-tick-pill">기대폭: 0</span>
                                        <span id="guide-target-dir" style="color:var(--text-muted); font-size:11px;">(진입가 상방)</span>
                                    </div>
                                </div>
                            </div>

                            <!-- 세금 및 수수료 옵션 -->
                            <div class="tw-form-group" style="margin-bottom:0;" id="fee-option-wrapper">
                                <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
                                    <input type="checkbox" id="calc-include-fees" checked>
                                    <span id="calc-fee-label">거래 세금 및 위탁수수료 실질 반영</span>
                                </label>
                            </div>
                        </div>
                    </div>

                    <!-- 우측 결과창 (DAJAVATA POSITION MATRIX) -->
                    <div class="tw-calc-result-container">
                        <div class="tw-calc-result-card" id="calc-result-box">
                            <!-- JS 실시간 렌더링 -->
                        </div>
                    </div>
                </div>
            `;

            this.bindCalcEvents(container, initialParams);
        },

        bindCalcEvents(container, initialParams = {}) {
            let currentAsset = initialParams.assetType || 'krx';
            let riskMode = 'percent';
            let currentDirection = (currentAsset !== 'krx' && initialParams.direction === 'Short') ? 'Short' : 'Long';

            // [v240 D08] Mutable handoff state cleared cleanly on asset tab switch
            let passedName = initialParams.stockName || initialParams.symbol || '';
            let passedMarket = (initialParams.market || '').toUpperCase();
            let isHandoffActive = !!initialParams.isExternalHandoff;
            let selectedStockCode = String(initialParams.code || '').trim().toUpperCase();

            // 계좌 리스크 가드레일 프로필 바 저장 바인딩
            const rpSaveBtn = container.querySelector('#calc-rp-save-btn');
            if (rpSaveBtn) {
                rpSaveBtn.addEventListener('click', () => {
                    const dbNow = Storage.load();
                    const p = dbNow.profile || {};
                    const krwCap = Math.max(100000, parseRiskCapVal(container.querySelector('#calc-rp-krw-cap')?.value, 10000000, 100000));
                    const usdCap = Math.max(0, parseRiskCapVal(container.querySelector('#calc-rp-usd-cap')?.value, 10000, 0));
                    const defR = Math.max(0.1, Math.min(10, parseFloat(container.querySelector('#calc-rp-def-r')?.value) || 1.0));
                    const maxHeat = Math.max(1, Math.min(30, parseFloat(container.querySelector('#calc-rp-max-heat')?.value) || 5.0));
                    const dailyLim = Math.max(0.5, Math.min(10, parseFloat(container.querySelector('#calc-rp-daily-lim')?.value) || 2.0));
                    const totalsNow = computeJournalRealizedTotals(dbNow);
                    const capEdited = krwCap !== Number(p.accountBalance) || usdCap !== Number(p.usdAccountBalance);
                    dbNow.profile = Object.assign(p, {
                        accountBalance: krwCap,
                        usdAccountBalance: usdCap,
                        defaultRiskPercent: defR,
                        maxHeatPct: maxHeat,
                        dailyLossLimitR: dailyLim
                    }, capEdited ? {
                        syncedJournalPnlKrw: totalsNow.krwPnl,
                        syncedJournalPnlUsd: totalsNow.usdPnl
                    } : {});
                    Storage.save(dbNow);
                    if (currentAsset === 'krx' || currentAsset === 'crypto_krw' || currentAsset === 'custom') capitalInput.value = String(krwCap);
                    else if (currentAsset === 'us' || currentAsset === 'futures' || currentAsset === 'crypto') capitalInput.value = String(usdCap);
                    if (riskMode === 'percent') riskValInput.value = String(defR);
                    recalc();
                    alert('✅ 계좌 리스크 프로필이 저장되었습니다.');
                });
            }

            bindRiskProfileSyncPnl(container, 'calc-rp', (nextKrw, nextUsd) => {
                if (currentAsset === 'krx' || currentAsset === 'crypto_krw' || currentAsset === 'custom') capitalInput.value = String(nextKrw);
                else if (currentAsset === 'us' || currentAsset === 'futures' || currentAsset === 'crypto') capitalInput.value = String(nextUsd);
                recalc();
            });

            // 자산 탭 활성화 상태 동기화
            container.querySelectorAll('.tw-market-tab-btn').forEach(btn => {
                if (btn.getAttribute('data-asset') === currentAsset) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });

            const capitalInput = container.querySelector('#calc-capital');
            const capitalUnit = container.querySelector('#unit-calc-capital');
            const riskValInput = container.querySelector('#calc-risk-val');
            const riskUnit = container.querySelector('#calc-risk-unit');
            const entryInput = container.querySelector('#calc-entry-price');
            const stopInput = container.querySelector('#calc-stop-loss');
            const targetInput = container.querySelector('#calc-target-price');
            const unitEntry = container.querySelector('#unit-entry');
            const unitStop = container.querySelector('#unit-stop');
            const unitTarget = container.querySelector('#unit-target');
            const feeCheck = container.querySelector('#calc-include-fees');
            const feeLabel = container.querySelector('#calc-fee-label');
            const resultBox = container.querySelector('#calc-result-box');
            const dynamicFields = container.querySelector('#calc-asset-dynamic-fields');
            const badgeStopTicks = container.querySelector('#badge-stop-ticks');
            const badgeTargetTicks = container.querySelector('#badge-target-ticks');

            const btnPct = container.querySelector('#btn-mode-pct');
            const btnFixed = container.querySelector('#btn-mode-fixed');

            // 포지션 방향 제어 및 가이드 뱃지 요소
            const dirToggle = container.querySelector('#calc-dir-toggle');
            const dirLock = container.querySelector('#calc-dir-lock');
            const btnSnapKrxTicks = container.querySelector('#btn-snap-krx-ticks');
            const labelShortBtn = container.querySelector('#label-short-btn');

            const snapToKrxTick = (px, mode = 'nearest', isEtfOverride = null) => {
                const v = Number(px);
                if (!Number.isFinite(v) || v <= 0) return v;
                const isEtfMode = isEtfOverride !== null
                    ? !!isEtfOverride
                    : (container.querySelector('#calc-krx-tax-mode')?.value === 'etf');
                const u = isEtfMode
                    ? (v < 2000 ? 1 : 5)
                    : (v < 2000 ? 1 : (v < 5000 ? 5 : (v < 20000 ? 10 : (v < 50000 ? 50 : (v < 200000 ? 100 : (v < 500000 ? 500 : 1000))))));
                if (mode === 'floor') return Math.floor(v / u) * u;
                if (mode === 'ceil') return Math.ceil(v / u) * u;
                return Math.round(v / u) * u;
            };
            if (btnSnapKrxTicks) {
                btnSnapKrxTicks.addEventListener('click', () => {
                    if (currentAsset !== 'krx' && currentAsset !== 'crypto_krw') return;
                    const eV = parseFloat(entryInput?.value);
                    const sV = parseFloat(stopInput?.value);
                    const tV = parseFloat(targetInput?.value);
                    if (currentAsset === 'crypto_krw') {
                        // [v179 U-07] Snap Entry/Stop/Target to official Upbit KRW tick grid
                        const isShortCr = currentDirection === 'Short';
                        if (Number.isFinite(eV) && eV > 0) entryInput.value = snapUpbitKrwPrice(eV, 'nearest');
                        if (Number.isFinite(sV) && sV > 0) stopInput.value = snapUpbitKrwPrice(sV, isShortCr ? 'ceil' : 'floor');
                        if (Number.isFinite(tV) && tV > 0) targetInput.value = snapUpbitKrwPrice(tV, isShortCr ? 'floor' : 'ceil');
                    } else {
                        const isEtfMode = container.querySelector('#calc-krx-tax-mode')?.value === 'etf';
                        if (Number.isFinite(eV) && eV > 0) entryInput.value = snapToKrxTick(eV, 'nearest', isEtfMode);
                        if (Number.isFinite(sV) && sV > 0) stopInput.value = snapToKrxTick(sV, 'floor', isEtfMode);
                        if (Number.isFinite(tV) && tV > 0) targetInput.value = snapToKrxTick(tV, 'ceil', isEtfMode);
                    }
                    recalc();
                });
            }
            const guideStopDir = container.querySelector('#guide-stop-dir');
            const guideTargetDir = container.querySelector('#guide-target-dir');

            // 방향 가이드 텍스트 동적 업데이트 ([v135 P1-17] 라이트 테마 WCAG AA 대비 4.5:1+ 보장)
            const updateDirectionGuides = () => {
                const isLight = !!(document.body && document.body.classList.contains('light-theme'));
                const clrPos = isLight ? '#b91c1c' : 'var(--pos, #f94d5d)';
                const clrGreen = isLight ? '#047857' : '#00e676';
                if (guideStopDir) {
                    guideStopDir.textContent = currentDirection === 'Short' ? "(진입가 상방 무효화)" : "(진입가 하방 무효화)";
                    guideStopDir.style.color = currentDirection === 'Short' ? clrPos : clrGreen;
                }
                if (guideTargetDir) {
                    guideTargetDir.textContent = currentDirection === 'Short' ? "(진입가 하방 TP)" : "(진입가 상방 TP)";
                    guideTargetDir.style.color = currentDirection === 'Short' ? clrGreen : clrPos;
                }
            };

            // 자산별 실제 호가 틱 크기 및 동적 소수점 도우미
            const getActiveTickSize = (priceOverride) => {
                if (currentAsset === 'futures') {
                    const fSym = container.querySelector('#calc-futures-symbol')?.value || 'NQ';
                    return FUTURES_SPECS[fSym]?.tickSize || 0.25;
                }
                if (currentAsset === 'krx') {
                    const refPx = Number.isFinite(Number(priceOverride)) && Number(priceOverride) > 0
                        ? Number(priceOverride)
                        : parseFloat(container.querySelector('#calc-entry-price')?.value);
                    const isEtfMode = (container.querySelector('#calc-krx-tax-mode')?.value === 'etf');
                    return getKrxTickUnit(refPx, isEtfMode);
                }
                if (currentAsset === 'us') return 0.01;
                if (currentAsset === 'crypto_krw') {
                    const refPx = Number.isFinite(Number(priceOverride)) && Number(priceOverride) > 0
                        ? Number(priceOverride)
                        : parseFloat(container.querySelector('#calc-entry-price')?.value);
                    return getUpbitKrwTickUnit(refPx);
                }
                if (currentAsset === 'crypto') {
                    const cSym = container.querySelector('#calc-crypto-symbol')?.value || 'BTCUSDT';
                    return CRYPTO_SPECS[cSym]?.tickSize || 0.01;
                }
                if (currentAsset === 'custom') {
                    const cTick = parseFloat(container.querySelector('#calc-custom-tick')?.value);
                    return (Number.isFinite(cTick) && cTick > 0) ? cTick : 0.05;
                }
                return 1;
            };

            const getTickDecimals = (tickSz) => {
                if (!Number.isFinite(tickSz) || tickSz >= 1) return (currentAsset === 'krx' || currentAsset === 'crypto_krw') ? 0 : 2;
                const s = tickSz.toFixed(10).replace(/0+$/, '');
                const dot = s.indexOf('.');
                return dot >= 0 ? Math.min(8, s.length - dot - 1) : 0;
            };

            // 소수점 포맷팅 도우미
            const formatAutoDecimals = (v) => {
                if (currentAsset === 'krx') return Math.round(v);
                const tickSz = getActiveTickSize();
                const dec = getTickDecimals(tickSz);
                return parseFloat(v.toFixed(dec));
            };

            let isTypingStopInput = false; // 수동 손절가 타이핑 여부 플래그
            let userExplicitDir = (currentAsset !== 'krx' && initialParams.direction === 'Short') ? 'Short' : null; // 사용자가 버튼으로 명시 선택한 방향

            // 스마트 포지션 방향 전환 (LONG <-> SHORT) 함수
            const setDirection = (newDir, flipPrices = true) => {
                if (currentAsset === 'krx') newDir = 'Long'; // 국내 주식은 롱 전용 고정
                userExplicitDir = newDir;
                const oldDir = currentDirection;
                currentDirection = newDir;

                if (dirToggle) {
                    dirToggle.querySelectorAll('.tw-dir-btn').forEach(b => {
                        b.classList.toggle('active', b.getAttribute('data-dir') === currentDirection);
                    });
                }

                updateDirectionGuides();

                const entryVal = parseFloat(entryInput.value) || 0;
                let stopVal = parseFloat(stopInput.value) || 0;
                let targetVal = parseFloat(targetInput.value) || 0;

                // 방향이 반전될 때, 가격이 입력되어 있다면 똑똑하게 상/하방 반전(Smart Flip)
                if (flipPrices && entryVal > 0) {
                    let diff = Math.abs(entryVal - stopVal);
                    // 유효하지 않거나 진입가와 동일한 경우 시장 기본 손절폭 자동 산정
                    if (!diff || diff <= 0 || diff >= entryVal) {
                        diff = currentAsset === 'futures' ? (entryVal * 0.01) : (entryVal * 0.04);
                    }

                    let tDiff = Math.abs(targetVal - entryVal);
                    if (!tDiff || tDiff <= 0) {
                        tDiff = diff * 2; // 기본 1:2 손익비
                    }

                    if (newDir === 'Short') {
                        // 숏(공매도/매도) 포지션: 손절가는 무조건 진입가 상방, 익절가는 진입가 하방
                        stopInput.value = formatAutoDecimals(entryVal + diff);
                        const newT = entryVal - tDiff;
                        if (newT > 0) targetInput.value = formatAutoDecimals(newT);
                    } else {
                        // 롱(매수) 포지션: 손절가는 무조건 진입가 하방, 익절가는 진입가 상방
                        const newS = entryVal - diff;
                        if (newS > 0) stopInput.value = formatAutoDecimals(newS);
                        targetInput.value = formatAutoDecimals(entryVal + tDiff);
                    }
                }

                recalc();
            };

            // 자산별 기본값 세팅 함수
            const renderDynamicFields = (asset, forceResetPrices = false, prevAsset = null) => {
                const isKrwAsset = (a) => a === 'krx' || a === 'custom' || a === 'crypto_krw';
                const isUsdAsset = (a) => a === 'us' || a === 'futures' || a === 'crypto';
                const profNow = (Storage.load().profile || {});
                const profKrwVal = parseRiskCapVal(profNow.accountBalance, 10000000, 0);
                const profUsdVal = parseRiskCapVal(profNow.usdAccountBalance, 10000, 0);
                // 자산군별 숏 버튼 지원 여부 및 가이드 제어
                if (asset === 'krx') {
                    // 1. 국내 주식: 숏 버튼 완전 제거, 현물 매수(롱) 전용 시장 락 배지만 단독 표시
                    if (dirLock) dirLock.style.display = 'inline-flex';
                    if (btnSnapKrxTicks) {
                        btnSnapKrxTicks.style.display = 'inline-flex';
                        btnSnapKrxTicks.textContent = '🎯 호가 맞춤';
                    }
                    if (dirToggle) dirToggle.style.display = 'none';
                    currentDirection = 'Long';
                    userExplicitDir = 'Long';
                } else {
                    // 2. 해외선물/가상자산/미국주식/사용자정의: 롱/숏 양방향 버튼 활성화
                    if (dirLock) dirLock.style.display = 'none';
                    // [v179 U-07] Keep tick-snap button visible for crypto_krw as Upbit KRW tick snap
                    if (btnSnapKrxTicks) {
                        btnSnapKrxTicks.style.display = (asset === 'crypto_krw') ? 'inline-flex' : 'none';
                        if (asset === 'crypto_krw') btnSnapKrxTicks.textContent = '🎯 업비트 호가맞춤';
                    }
                    if (dirToggle) dirToggle.style.display = 'inline-flex';
                    if (labelShortBtn) {
                        labelShortBtn.textContent = (asset === 'us') ? "SHORT (공매도)" : "SHORT (매도)";
                    }
                    if (dirToggle) {
                        dirToggle.querySelectorAll('.tw-dir-btn').forEach(b => {
                            b.classList.toggle('active', b.getAttribute('data-dir') === currentDirection);
                        });
                    }
                }
                updateDirectionGuides();

                if (asset === 'krx') {
                    if (riskMode === 'fixed') {
                        riskUnit.textContent = "원";
                        if (parseFloat(riskValInput.value) > 0 && parseFloat(riskValInput.value) < 5000) {
                            riskValInput.value = "100000";
                        }
                    }
                    const isKospi = passedMarket.includes('KOSPI');
                    const isKrEtfDefault = /ETF|KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|TIMEFOLIO/i.test(`${passedName} ${passedMarket}`);
                    dynamicFields.innerHTML = `
                        <div class="tw-input-grid-2">
                            <div class="tw-form-group">
                                <label>시장 구분</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-market">
                                        <option value="KOSPI" ${isKospi ? 'selected' : ''}>코스피 (KOSPI)</option>
                                        <option value="KOSDAQ" ${!isKospi ? 'selected' : ''}>코스닥 (KOSDAQ)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group" style="position:relative;">
                                <label style="display:flex; justify-content:space-between; align-items:center;">
                                    <span>종목명 (또는 종목코드)</span>
                                    <span style="font-size:11px; color:#38bdf8; font-weight:normal;"><i class="ph ph-magnifying-glass"></i> 실시간 자동완성</span>
                                </label>
                                <div class="tw-input-wrapper">
                                    <input type="text" id="calc-item-name" value="${escTwHtml(passedName)}" placeholder="종목명 또는 코드 검색 (예: 원익, 삼성전자, 005930)" autocomplete="off">
                                </div>
                                <div id="calc-stock-autocomplete" class="tw-stock-autocomplete-dropdown" style="display:none;"></div>
                            </div>
                        </div>
                        <div class="tw-input-grid-2" style="margin-top:8px;">
                            <div class="tw-form-group">
                                <label>국내 거래세 유형 (일반 vs ETF)</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-krx-tax-mode">
                                        <option value="stock" ${!isKrEtfDefault ? 'selected' : ''}>KRX 일반주식 (매도 거래세 0.20%)</option>
                                        <option value="etf" ${isKrEtfDefault ? 'selected' : ''}>국내상장 ETF/ETN (거래세 0.00% 비과세)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>증권사 위탁수수료 (편도)</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-krx-fee-preset">
                                        <option value="0.015" selected>표준 온라인 (0.015%)</option>
                                        <option value="0.004">우대·유관기관 제비용 (0.004%)</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                    `;
                    feeLabel.textContent = isKrEtfDefault
                        ? "국내상장 ETF 거래세 비과세(0.00%) · 위탁수수료(0.015%) 실질 손익 반영"
                        : "국내주식 거래세(0.20%) 및 위탁수수료(0.015%) 실질 손익 반영";
                    capitalUnit.textContent = "원";
                    unitEntry.textContent = "원";
                    unitStop.textContent = "원";
                    unitTarget.textContent = "원";
                    const profKrw = profKrwVal;
                    const profUsd = profUsdVal;
                    if (!capitalInput.value || (prevAsset && isUsdAsset(prevAsset)) || Number(capitalInput.value) === profUsd || capitalInput.value === "10000" || capitalInput.value === "5000") {
                        capitalInput.value = String(profKrw);
                    }
                    entryInput.placeholder = "종목 선택 시 자동입력 (또는 직접 입력)";
                    stopInput.placeholder = "종목 선택 시 -4% 자동계산";
                    targetInput.placeholder = "종목 선택 시 +8% 자동계산";

                    if (forceResetPrices && !initialParams.isExternalHandoff) {
                        entryInput.value = "72000";
                        stopInput.value = "69100";
                        targetInput.value = "77800";
                    } else if (!initialParams.isExternalHandoff && (!entryInput.value || parseFloat(entryInput.value) < 1000)) {
                        entryInput.value = "72000";
                        stopInput.value = "69100";
                        targetInput.value = "77800";
                    }
                } else if (asset === 'us') {
                    if (riskMode === 'fixed') {
                        riskUnit.textContent = "$";
                        if (parseFloat(riskValInput.value) >= 10000) {
                            riskValInput.value = "100";
                        }
                    }
                    const isNyse = passedMarket.includes('NYSE');
                    const isEtf = passedMarket.includes('ETF');
                    dynamicFields.innerHTML = `
                        <div class="tw-input-grid-3">
                            <div class="tw-form-group">
                                <label>거래소</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-market">
                                        <option value="NASDAQ" ${!isNyse && !isEtf ? 'selected' : ''}>나스닥 (NASDAQ)</option>
                                        <option value="NYSE" ${isNyse ? 'selected' : ''}>뉴욕증권거래소 (NYSE)</option>
                                        <option value="ETF" ${isEtf ? 'selected' : ''}>미국 ETF</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group" style="position:relative;">
                                <label style="display:flex; justify-content:space-between; align-items:center;">
                                    <span>티커 / 종목명</span>
                                    <span style="font-size:11px; color:#38bdf8; font-weight:normal;"><i class="ph ph-magnifying-glass"></i> 실시간 검색</span>
                                </label>
                                <div class="tw-input-wrapper">
                                    <input type="text" id="calc-item-name" value="${escTwHtml(passedName || 'NVDA')}" placeholder="티커 또는 기업명 입력 (예: NVDA, AAPL, TSLA)" autocomplete="off">
                                </div>
                                <div id="calc-stock-autocomplete" class="tw-stock-autocomplete-dropdown" style="display:none;"></div>
                            </div>
                            <div class="tw-form-group">
                                <label>주수 계산 단위</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-us-fractional">
                                        <option value="int" selected>1주 단위 정수 (기본)</option>
                                        <option value="frac">소수점 주수 (소수 3자리)</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                    `;
                    feeLabel.textContent = "미국 주식 현지 거래 수수료 및 SEC Fee 반영";
                    capitalUnit.textContent = "$";
                    unitEntry.textContent = "$";
                    unitStop.textContent = "$";
                    unitTarget.textContent = "$";
                    const profKrwUs = profKrwVal;
                    const profUsdUs = profUsdVal;
                    if (!capitalInput.value || (prevAsset && isKrwAsset(prevAsset)) || Number(capitalInput.value) === profKrwUs || capitalInput.value === "10000000") {
                        capitalInput.value = String(profUsdUs);
                    }
                    entryInput.placeholder = "예: 135.50";
                    stopInput.placeholder = "예: 130.00";
                    targetInput.placeholder = "예: 148.00";

                    if (!initialParams.isExternalHandoff && (forceResetPrices || !entryInput.value || parseFloat(entryInput.value) > 2000)) {
                        entryInput.value = "135.50";
                        if (currentDirection === 'Short') {
                            stopInput.value = "141.00";
                            targetInput.value = "123.00";
                        } else {
                            stopInput.value = "130.00";
                            targetInput.value = "148.00";
                        }
                    }
                } else if (asset === 'futures') {
                    // 해외선물 카테고리별 옵션 구성
                    dynamicFields.innerHTML = `
                        <div class="tw-form-group">
                            <label>CME / 글로벌 선물 종목 선택 <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <select id="calc-futures-symbol" style="font-weight:600;">
                                    <optgroup label="🇺🇸 미국 대표 지수선물 (INDEX)">
                                        <option value="NQ" selected>NQ · E-mini Nasdaq-100 ($20/pt, 0.25tick=$5)</option>
                                        <option value="MNQ">MNQ · Micro E-mini Nasdaq-100 ($2/pt, 0.25tick=$0.5)</option>
                                        <option value="ES">ES · E-mini S&P 500 ($50/pt, 0.25tick=$12.5)</option>
                                        <option value="MES">MES · Micro E-mini S&P 500 ($5/pt, 0.25tick=$1.25)</option>
                                        <option value="YM">YM · E-mini Dow Jones ($5/pt, 1.0tick=$5)</option>
                                        <option value="MYM">MYM · Micro E-mini Dow Jones ($0.5/pt, 1.0tick=$0.5)</option>
                                        <option value="RTY">RTY · E-mini Russell 2000 ($50/pt, 0.1tick=$5)</option>
                                        <option value="M2K">M2K · Micro E-mini Russell 2000 ($5/pt, 0.1tick=$0.5)</option>
                                    </optgroup>
                                    <optgroup label="🥇 귀금속 및 원자재/에너지 (METALS & ENERGY)">
                                        <option value="GC">GC · Gold (금 선물) ($100/pt, 0.1tick=$10)</option>
                                        <option value="MGC">MGC · Micro Gold ($10/pt, 0.1tick=$1)</option>
                                        <option value="SI">SI · Silver (은 선물) ($5,000/pt, 0.005tick=$25)</option>
                                        <option value="SIL">SIL · Micro Silver ($1,000/pt, 0.005tick=$5)</option>
                                        <option value="CL">CL · WTI Crude Oil (크루드 오일) ($1,000/pt, 0.01tick=$10)</option>
                                        <option value="MCL">MCL · Micro WTI Crude Oil ($100/pt, 0.01tick=$1)</option>
                                        <option value="NG">NG · Natural Gas (천연가스) ($10,000/pt, 0.001tick=$10)</option>
                                    </optgroup>
                                    <optgroup label="💱 통화 선물 (FX CURRENCY)">
                                        <option value="6E">6E · Euro FX (유로/달러) ($125,000/pt, 0.00005tick=$6.25)</option>
                                        <option value="M6E">M6E · Micro Euro FX ($12,500/pt, 0.0001tick=$1.25)</option>
                                        <option value="6B">6B · British Pound (영국 파운드) ($62,500/pt, 0.0001tick=$6.25)</option>
                                        <option value="M6B">M6B · Micro British Pound ($6,250/pt, 0.0002tick=$1.25)</option>
                                        <option value="6J">6J · Japanese Yen (일본 엔화) ($12.5M/pt, tick=$6.25)</option>
                                    </optgroup>
                                    <optgroup label="🏛️ 금리 및 국채 (TREASURY)">
                                        <option value="ZN">ZN · 10-Year T-Note (미국 10년물 국채) ($1,000/pt)</option>
                                    </optgroup>
                                </select>
                            </div>
                        </div>

                        <!-- 선택된 선물 계약 스펙 배너 (다자바타 독창적 퀀트 카드) -->
                        <div class="tw-spec-banner" id="futures-spec-banner">
                            <!-- 동적 스펙 바인딩 -->
                        </div>
                    `;
                    feeLabel.textContent = "CME 브로커 선물 왕복 수수료 (계약당 약 $4.50) 반영";
                    capitalUnit.textContent = "$";
                    if (riskMode === 'fixed') {
                        riskUnit.textContent = "$";
                        if (parseFloat(riskValInput.value) >= 10000) riskValInput.value = "100";
                    }
                    unitEntry.textContent = "pt";
                    unitStop.textContent = "pt";
                    unitTarget.textContent = "pt";
                    const profKrwFut = profKrwVal;
                    const profUsdFut = profUsdVal;
                    if (!capitalInput.value || (prevAsset && isKrwAsset(prevAsset)) || Number(capitalInput.value) === profKrwFut || capitalInput.value === "10000000") {
                        capitalInput.value = String(profUsdFut);
                    }

                    // 선물 스펙 배너 갱신 및 샘플 가격 주입 (외부 전송 타점 보호)
                    updateFuturesSpecBanner(!initialParams.isExternalHandoff && (forceResetPrices || !entryInput.value || parseFloat(entryInput.value) > 30000 || parseFloat(entryInput.value) === 32800));
                } else if (asset === 'crypto_krw') {
                    const initCode = String(selectedStockCode || initialParams.symbol || 'KRW-BTC').toUpperCase();
                    const initName = String(initialParams.stockName || initialParams.name || initCode);
                    dynamicFields.innerHTML = `
                        <div class="tw-input-grid-2">
                            <div class="tw-form-group">
                                <label>업비트 원화 코인 빠른 선택 (실시간 스냅샷 연동)</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-crypto-krw-pick" style="font-weight:600;">
                                        <option value="">🪙 코인 선택 시 현재가·손절(-4%)·목표(+8%) 자동 입력...</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>선택 코인명 (업비트 0.05% · 거래세 0%)</label>
                                <div class="tw-input-wrapper">
                                    <input type="text" id="calc-item-name" value="${escHtml(initName)}" placeholder="예: 비트코인 (KRW-BTC)">
                                </div>
                            </div>
                        </div>
                    `;
                    const pickSel = dynamicFields.querySelector('#calc-crypto-krw-pick');
                    if (pickSel) {
                        const populateCoins = (rows) => {
                            const top = (Array.isArray(rows) ? rows : []).filter(r => r && r.symbol && Number(r.upbit_krw) > 0).slice(0, 35);
                            top.forEach(r => {
                                const cd = `KRW-${String(r.symbol).toUpperCase()}`;
                                const px = Number(r.upbit_krw);
                                const pxTxt = px >= 1000 ? `${Math.round(px).toLocaleString()}원` : `${px.toFixed(px < 0.1 ? 5 : (px < 10 ? 4 : 2))}원`;
                                const opt = document.createElement('option');
                                opt.value = cd;
                                opt.dataset.px = String(px);
                                opt.dataset.name = `${r.name_ko || r.symbol} (${r.symbol})`;
                                opt.textContent = `${r.name_ko || r.symbol} (${r.symbol}) · ${pxTxt}`;
                                if (cd === initCode) opt.selected = true;
                                pickSel.appendChild(opt);
                            });
                        };
                        if (Array.isArray(window._twCryptoKrwSnap)) {
                            populateCoins(window._twCryptoKrwSnap);
                        } else {
                            fetch('data/crypto_desk_cache.json', { cache: 'default' })
                                .then(r => (r.ok ? r.json() : null))
                                .then(d => {
                                    window._twCryptoKrwSnap = (d && Array.isArray(d.kimp_rows)) ? d.kimp_rows : [];
                                    populateCoins(window._twCryptoKrwSnap);
                                })
                                .catch(() => {});
                        }
                        pickSel.addEventListener('change', () => {
                            const opt = pickSel.options[pickSel.selectedIndex];
                            if (!opt || !opt.value) return;
                            const px = Number(opt.dataset.px);
                            selectedStockCode = opt.value;
                            const nmInp = container.querySelector('#calc-item-name');
                            if (nmInp) nmInp.value = opt.dataset.name || opt.value;
                            if (Number.isFinite(px) && px > 0) {
                                // [v176 D-06] Align auto-filled stop & target prices to official Upbit KRW order price units
                                const eTick = getUpbitKrwTickUnit(px);
                                const eDec = eTick >= 1 ? 0 : Math.min(8, Math.round(-Math.log10(eTick)));
                                entryInput.value = eDec === 0 ? String(Math.round(px)) : String(Number(px.toFixed(eDec)));
                                const rawStop = currentDirection === 'Short' ? px * 1.04 : px * 0.96;
                                const rawTarget = currentDirection === 'Short' ? px * 0.92 : px * 1.08;
                                stopInput.value = String(snapUpbitKrwPrice(rawStop, currentDirection === 'Short' ? 'ceil' : 'floor'));
                                targetInput.value = String(snapUpbitKrwPrice(rawTarget, currentDirection === 'Short' ? 'floor' : 'ceil'));
                            }
                            recalc();
                        });
                    }
                    feeLabel.textContent = "업비트 원화 현물 수수료(편도 0.05% · 거래세 0%) 및 소수 수량 반영";
                    capitalUnit.textContent = "원";
                    if (riskMode === 'fixed') {
                        riskUnit.textContent = "원";
                        const rv = parseFloat(riskValInput.value);
                        if (rv > 0 && rv < 5000) riskValInput.value = "100000";
                    }
                    unitEntry.textContent = "원";
                    unitStop.textContent = "원";
                    unitTarget.textContent = "원";
                    if (!capitalInput.value || (prevAsset && !isKrwAsset(prevAsset))) {
                        capitalInput.value = String(profKrwVal || 10000000);
                    }
                    entryInput.placeholder = "예: 67500000 또는 6.71";
                    stopInput.placeholder = "예: 64800000 또는 6.44";
                    targetInput.placeholder = "예: 72900000 또는 7.25";
                    if (!isHandoffActive && (forceResetPrices || !entryInput.value)) {
                        entryInput.value = "100000000";
                        if (currentDirection === 'Short') {
                            stopInput.value = "104000000";
                            targetInput.value = "92000000";
                        } else {
                            stopInput.value = "96000000";
                            targetInput.value = "108000000";
                        }
                    }
                } else if (asset === 'crypto') {
                    dynamicFields.innerHTML = `
                        <div class="tw-input-grid-2">
                            <div class="tw-form-group">
                                <label>가상자산 페어 (USDT 마진)</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-crypto-symbol" style="font-weight:600;">
                                        <option value="BTCUSDT" selected>BTC/USDT · 비트코인</option>
                                        <option value="ETHUSDT">ETH/USDT · 이더리움</option>
                                        <option value="SOLUSDT">SOL/USDT · 솔라나</option>
                                        <option value="XRPUSDT">XRP/USDT · 리플</option>
                                        <option value="DOGEUSDT">DOGE/USDT · 도지코인</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>레버리지 참고 설정</label>
                                <div class="tw-input-wrapper">
                                    <select id="calc-crypto-lev">
                                        <option value="1">1x (현물/무레버리지)</option>
                                        <option value="3">3x (보수적)</option>
                                        <option value="5" selected>5x (권장 안전 마진)</option>
                                        <option value="10">10x (주의)</option>
                                        <option value="20">20x (고위험)</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                    `;
                    feeLabel.textContent = "가상자산 무기한 선물 메이커/테이커 수수료(약 0.08%) 반영";
                    capitalUnit.textContent = "USDT";
                    if (riskMode === 'fixed') {
                        riskUnit.textContent = "USDT";
                        if (parseFloat(riskValInput.value) >= 10000) riskValInput.value = "100";
                    }
                    unitEntry.textContent = "$";
                    unitStop.textContent = "$";
                    unitTarget.textContent = "$";
                    const cryptoDefCap = profUsdVal > 0 ? profUsdVal : 5000;
                    if (!capitalInput.value || (prevAsset && isKrwAsset(prevAsset)) || Number(capitalInput.value) === profKrwVal || capitalInput.value === "10000000") {
                        capitalInput.value = String(cryptoDefCap);
                    }
                    entryInput.placeholder = "예: 68500";
                    stopInput.placeholder = "예: 67200";
                    targetInput.placeholder = "예: 72000";

                    if (!initialParams.isExternalHandoff && (forceResetPrices || !entryInput.value || parseFloat(entryInput.value) < 1000)) {
                        entryInput.value = "68500";
                        if (currentDirection === 'Short') {
                            stopInput.value = "69870";
                            targetInput.value = "65760";
                        } else {
                            stopInput.value = "67130";
                            targetInput.value = "71240";
                        }
                    }
                } else if (asset === 'custom') {
                    const isKrStockSim = initialParams.isExternalHandoff && initialParams.currency === 'KRW';
                    dynamicFields.innerHTML = `
                        <div class="tw-input-grid-3">
                            <div class="tw-form-group">
                                <label>상품명</label>
                                <div class="tw-input-wrapper">
                                    <input type="text" id="calc-custom-name" value="${escTwHtml(passedName || 'Custom Asset')}" placeholder="예: 원유 CFD, 코스피200선물">
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>승수 (1포인트당 가치) <span class="req">*</span></label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="calc-custom-mult" value="${isKrStockSim ? '1' : '250000'}" step="1">
                                    <span class="tw-input-unit">원/pt</span>
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>최소 호가 틱 크기 (Tick Size)</label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="calc-custom-tick" value="${isKrStockSim ? '1' : '0.05'}" step="0.0001">
                                    <span class="tw-input-unit">${isKrStockSim ? '원' : 'pt'}</span>
                                </div>
                            </div>
                        </div>
                    `;
                    feeLabel.textContent = "사용자 정의 왕복 수수료 (기본 0.10%) 반영";
                    capitalUnit.textContent = "원";
                    if (riskMode === 'fixed') {
                        riskUnit.textContent = "원";
                        if (parseFloat(riskValInput.value) > 0 && parseFloat(riskValInput.value) < 5000) {
                            riskValInput.value = "100000";
                        }
                    }
                    if (!capitalInput.value || (prevAsset && isUsdAsset(prevAsset)) || Number(capitalInput.value) === profUsdVal || capitalInput.value === "5000" || capitalInput.value === "10000") {
                        capitalInput.value = String(profKrwVal);
                    }
                    unitEntry.textContent = isKrStockSim ? "원" : "pt";
                    unitStop.textContent = isKrStockSim ? "원" : "pt";
                    unitTarget.textContent = isKrStockSim ? "원" : "pt";

                    if (!initialParams.isExternalHandoff && (forceResetPrices || !entryInput.value)) {
                        entryInput.value = "350.00";
                        if (currentDirection === 'Short') {
                            stopInput.value = "353.50";
                            targetInput.value = "343.00";
                        } else {
                            stopInput.value = "346.50";
                            targetInput.value = "357.00";
                        }
                    }
                }

                // 이벤트 재바인딩
                bindDynamicEvents();
                recalc();
            };

            const updateFuturesSpecBanner = (force = false) => {
                const fSelect = container.querySelector('#calc-futures-symbol');
                const banner = container.querySelector('#futures-spec-banner');
                if (!fSelect || !banner) return;

                const sym = fSelect.value;
                const spec = FUTURES_SPECS[sym] || FUTURES_SPECS['NQ'];

                banner.innerHTML = `
                    <div class="tw-spec-item">
                        <span class="lbl">1포인트(pt) 가치</span>
                        <span class="val">$${spec.pointValue.toLocaleString()}</span>
                    </div>
                    <div class="tw-spec-item">
                        <span class="lbl">최소 틱 단위</span>
                        <span class="val">${spec.tickSize} pt</span>
                    </div>
                    <div class="tw-spec-item">
                        <span class="lbl">1틱(Tick) 가치</span>
                        <span class="val highlight">$${spec.tickValue ? spec.tickValue.toFixed(2) : (spec.pointValue * spec.tickSize).toFixed(2)}</span>
                    </div>
                    <div class="tw-spec-item">
                        <span class="lbl">최소 주문 단위</span>
                        <span class="val">1 계약 (승수 ${spec.pointValue})</span>
                    </div>
                    <div class="tw-spec-desc">
                        <i class="ph ph-info"></i> ${spec.desc}
                    </div>
                `;

                // 입력 예시 가이드 (종목 변경 또는 가격 초기화 시 적정 손절/익절폭 자동 산출)
                if (force || !entryInput.value || entryInput.value === "32800" || parseFloat(entryInput.value) > 30000) {
                    entryInput.value = spec.samplePrice || "";
                    if (spec.samplePrice) {
                        const defaultStopDiff = spec.samplePrice * 0.01;
                        if (currentDirection === 'Short') {
                            stopInput.value = formatAutoDecimals(spec.samplePrice + defaultStopDiff);
                            targetInput.value = formatAutoDecimals(spec.samplePrice - (defaultStopDiff * 2));
                        } else {
                            stopInput.value = formatAutoDecimals(spec.samplePrice - defaultStopDiff);
                            targetInput.value = formatAutoDecimals(spec.samplePrice + (defaultStopDiff * 2));
                        }
                    }
                }
            };

            const setupStockAutocomplete = () => {
                const nameInput = container.querySelector('#calc-item-name');
                const dropdown = container.querySelector('#calc-stock-autocomplete');
                if (!nameInput || !dropdown) return;

                let debounceTimer = null;
                let activeIndex = -1;
                let currentMatches = [];

                const closeDropdown = () => {
                    dropdown.style.display = 'none';
                    dropdown.innerHTML = '';
                    activeIndex = -1;
                    currentMatches = [];
                };

                const selectStock = (stock) => {
                    nameInput.value = stock.name;
                    selectedStockCode = String(stock.code || '').trim().toUpperCase();
                    
                    const isOverseas = isUsStockSafe(stock);
                    const marketSelect = container.querySelector('#calc-market');
                    if (marketSelect) {
                        if (stock.market) {
                            const mUpper = stock.market.toUpperCase();
                            if (mUpper.includes('KOSPI')) marketSelect.value = 'KOSPI';
                            else if (mUpper.includes('KOSDAQ')) marketSelect.value = 'KOSDAQ';
                            else if (mUpper.includes('NYSE')) marketSelect.value = 'NYSE';
                            else if (mUpper.includes('NASDAQ')) marketSelect.value = 'NASDAQ';
                            else if (mUpper.includes('ETF')) marketSelect.value = 'ETF';
                        } else if (!isOverseas && stock.code) {
                            const rm = resolveTraderKrMarket(stock);
                            if (rm === 'KOSPI' || rm === 'KOSDAQ') marketSelect.value = rm;
                        }
                    }
                    // [v138 P1-08 / v150 U-07] Auto-toggle KRX ETF 0% tax + 5원 tick & live price hydration
                    const krxTaxSel = container.querySelector('#calc-krx-tax-mode');
                    let isKrEtfSel = false;
                    if (krxTaxSel && !isOverseas) {
                        isKrEtfSel = /\b(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|TIMEFOLIO|ARIRANG|KOSEF|KBSTAR|KOACT|WON|1Q|ETF|ETN)\b|ETF|ETN/i.test(`${stock.name || ''} ${stock.market || ''}`);
                        const wasEtf = krxTaxSel.value === 'etf';
                        krxTaxSel.value = isKrEtfSel ? 'etf' : 'stock';
                        if (feeLabel) {
                            feeLabel.textContent = isKrEtfSel
                                ? "국내상장 ETF 거래세 비과세(0.00%) · 위탁수수료(0.015%) 실질 손익 반영"
                                : "국내주식 거래세(0.20%) 및 위탁수수료(0.015%) 실질 손익 반영";
                        }
                        if (isKrEtfSel && !wasEtf && typeof window.showToast === 'function') {
                            window.showToast('📌 국내 ETF 감지: 거래세 0% · 5원 호가 단위가 자동 적용되었습니다.');
                        }
                    }

                    // 당일 현재가 기준 3단계 가격 자동 주입 (롱/숏 방향에 맞게 손절·목표 자동 배치 + KRX/ETF 호가 스냅)
                    const liveBus = getLiveBusQuote(stock.code);
                    const livePrice = (liveBus && liveBus.price !== null)
                        ? liveBus.price
                        : parseFloat(stock.current_price || stock.price || 0);
                    if (livePrice > 0) {
                        entryInput.value = isOverseas ? parseFloat(livePrice.toFixed(2)) : snapToKrxTick(livePrice, 'nearest', isKrEtfSel);
                        const isShortDir = currentDirection === 'Short';
                        const stopMult = isShortDir ? 1.04 : 0.96;
                        const tgtMult = isShortDir ? 0.92 : 1.08;
                        if (isOverseas) {
                            stopInput.value = parseFloat((livePrice * stopMult).toFixed(2));
                            targetInput.value = parseFloat((livePrice * tgtMult).toFixed(2));
                        } else {
                            stopInput.value = snapToKrxTick(livePrice * stopMult, isShortDir ? 'ceil' : 'floor', isKrEtfSel);
                            targetInput.value = snapToKrxTick(livePrice * tgtMult, isShortDir ? 'floor' : 'ceil', isKrEtfSel);
                        }
                    }

                    closeDropdown();
                    recalc();
                };

                nameInput.addEventListener('input', (e) => {
                    clearTimeout(debounceTimer);
                    const query = e.target.value.trim().toLowerCase();
                    if (!query || query.length < 1) {
                        closeDropdown();
                        return;
                    }

                    debounceTimer = setTimeout(async () => {
                        const scannerState = typeof window.ChartScanner?.getState === 'function' ? window.ChartScanner.getState() : null;
                        let pool = [];
                        if (window.allStocks && window.allStocks.length > 0) {
                            pool = window.allStocks;
                        } else if (window.loadAllStocks) {
                            pool = await window.loadAllStocks();
                        } else if (scannerState?.universeStocks?.length > 0) {
                            pool = scannerState.universeStocks;
                        }

                        const overseasList = window.OVERSEAS_STOCKS || scannerState?.overseasUniverse || scannerState?.overseasStocks || [];

                        // 1. 국내 종목 필터링 (코드 일치 및 이름 일치 우선 정렬)
                        const krxMatches = pool.filter(s => {
                            const name = (s.name || '').toLowerCase();
                            const code = (s.code || '').toLowerCase();
                            return name.includes(query) || code.includes(query);
                        }).sort((a, b) => {
                            const aStarts = (a.name || '').toLowerCase().startsWith(query);
                            const bStarts = (b.name || '').toLowerCase().startsWith(query);
                            if (aStarts && !bStarts) return -1;
                            if (!aStarts && bStarts) return 1;
                            return 0;
                        }).slice(0, 15);

                        // 2. 해외 종목 필터링
                        const overseasMatches = overseasList.filter(s => {
                            const name = (s.name || '').toLowerCase();
                            const code = (s.code || '').toLowerCase();
                            return name.includes(query) || code.includes(query);
                        }).slice(0, 5);

                        currentMatches = currentAsset === 'us' 
                            ? [...overseasMatches, ...krxMatches].slice(0, 15) 
                            : [...krxMatches, ...overseasMatches].slice(0, 15);

                        if (currentMatches.length === 0) {
                            dropdown.innerHTML = `<div class="tw-stock-autocomplete-empty">일치하는 종목이 없습니다.</div>`;
                            dropdown.style.display = 'block';
                            return;
                        }

                        dropdown.innerHTML = `
                            <div class="tw-stock-autocomplete-header">
                                <span><i class="ph ph-magnifying-glass"></i> 검색 결과 (${currentMatches.length}건)</span>
                                <span>클릭 시 현재가·손절가 자동 입력</span>
                            </div>
                            ${currentMatches.map((s, idx) => {
                                const liveBus = getLiveBusQuote(s.code);
                                const price = (liveBus && liveBus.price !== null)
                                    ? liveBus.price
                                    : parseFloat(s.current_price || s.price || 0);
                                const chg = (liveBus && liveBus.chg !== null)
                                    ? liveBus.chg
                                    : (s.day1 !== undefined && s.day1 !== null ? parseFloat(s.day1) : (s.changeRate !== undefined ? parseFloat(s.changeRate) : 0));
                                const isUp = chg >= 0;
                                const chgClass = isUp ? 'up' : 'down';
                                const sign = isUp ? '+' : '';
                                const isOverseas = isUsStockSafe(s);
                                const mkt = s.market || (isOverseas ? 'NASDAQ' : resolveTraderKrMarket(s));
                                const mktClass = mkt.toLowerCase();
                                const formattedPrice = isOverseas ? `$${price.toLocaleString()}` : `${price.toLocaleString()}원`;

                                return `
                                    <div class="tw-stock-autocomplete-item" data-index="${idx}">
                                        <div class="tw-stock-autocomplete-left">
                                            <span class="tw-stock-autocomplete-name">${escTwHtml(s.name)}</span>
                                            <span class="tw-stock-autocomplete-code">${escTwHtml(s.code)}</span>
                                            <span class="tw-stock-autocomplete-badge ${escTwHtml(mktClass)}">${escTwHtml(mkt)}</span>
                                        </div>
                                        <div class="tw-stock-autocomplete-right">
                                            <span class="tw-stock-autocomplete-price">${formattedPrice}</span>
                                            <span class="tw-stock-autocomplete-chg ${chgClass}">${sign}${chg.toFixed(2)}%</span>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        `;
                        dropdown.style.display = 'block';

                        dropdown.querySelectorAll('.tw-stock-autocomplete-item').forEach(itemEl => {
                            itemEl.addEventListener('click', (ev) => {
                                ev.stopPropagation();
                                const idx = parseInt(itemEl.getAttribute('data-index'), 10);
                                if (currentMatches[idx]) {
                                    selectStock(currentMatches[idx]);
                                }
                            });
                        });
                    }, 100);
                });

                nameInput.addEventListener('keydown', (e) => {
                    if (dropdown.style.display === 'none' || currentMatches.length === 0) return;

                    const items = dropdown.querySelectorAll('.tw-stock-autocomplete-item');
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        activeIndex = (activeIndex + 1) % items.length;
                        items.forEach((el, i) => el.classList.toggle('active', i === activeIndex));
                        items[activeIndex]?.scrollIntoView({ block: 'nearest' });
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        activeIndex = (activeIndex - 1 + items.length) % items.length;
                        items.forEach((el, i) => el.classList.toggle('active', i === activeIndex));
                        items[activeIndex]?.scrollIntoView({ block: 'nearest' });
                    } else if (e.key === 'Enter') {
                        if (activeIndex >= 0 && currentMatches[activeIndex]) {
                            e.preventDefault();
                            selectStock(currentMatches[activeIndex]);
                        }
                    } else if (e.key === 'Escape') {
                        closeDropdown();
                    }
                });

                if (window._twCalcAcOutsideClick) {
                    document.removeEventListener('click', window._twCalcAcOutsideClick);
                }
                window._twCalcAcOutsideClick = (e) => {
                    if (!nameInput.contains(e.target) && !dropdown.contains(e.target)) {
                        closeDropdown();
                    }
                };
                document.addEventListener('click', window._twCalcAcOutsideClick);
            };

            const bindDynamicEvents = () => {
                const fSelect = container.querySelector('#calc-futures-symbol');
                if (fSelect) {
                    fSelect.addEventListener('change', () => {
                        updateFuturesSpecBanner(true);
                        recalc();
                    });
                }
                const cSelect = container.querySelector('#calc-crypto-symbol');
                if (cSelect) {
                    cSelect.addEventListener('change', () => {
                        const sym = cSelect.value;
                        const spec = CRYPTO_SPECS[sym];
                        if (spec) {
                            const cDec = getTickDecimals(spec.tickSize || 0.01);
                            entryInput.value = spec.samplePrice;
                            if (currentDirection === 'Short') {
                                stopInput.value = (spec.samplePrice * 1.02).toFixed(cDec);
                                targetInput.value = (spec.samplePrice * 0.96).toFixed(cDec);
                            } else {
                                stopInput.value = (spec.samplePrice * 0.98).toFixed(cDec);
                                targetInput.value = (spec.samplePrice * 1.04).toFixed(cDec);
                            }
                        }
                        recalc();
                    });
                }
                const dynamicInputs = container.querySelectorAll('#calc-item-name, #calc-custom-name, #calc-custom-mult, #calc-custom-tick');
                dynamicInputs.forEach(inp => {
                    inp.addEventListener('input', () => {
                        if (inp.id === 'calc-item-name') selectedStockCode = '';
                        recalc();
                    });
                    inp.addEventListener('change', recalc);
                });
                const dynamicSelects = container.querySelectorAll('#calc-market, #calc-us-fractional, #calc-crypto-lev, #calc-krx-tax-mode, #calc-krx-fee-preset');
                dynamicSelects.forEach(sel => {
                    sel.addEventListener('change', recalc);
                });

                // 실시간 종목 자동완성 검색 바인딩
                setupStockAutocomplete();
            };

            // 자산 탭 클릭 이벤트 (자산군 변경 시 해당 시장에 맞는 샘플 가격으로 똑똑하게 갱신 + [v150 P1-11] selectedStockCode 초기화)
            container.querySelectorAll('.tw-market-tab-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    container.querySelectorAll('.tw-market-tab-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const oldAsset = currentAsset;
                    currentAsset = btn.getAttribute('data-asset');
                    if (oldAsset !== currentAsset) {
                        selectedStockCode = '';
                        isHandoffActive = false;
                        passedName = '';
                        passedMarket = '';
                        initialParams = {};
                    }
                    renderDynamicFields(currentAsset, oldAsset !== currentAsset, oldAsset);
                });
            });

            // 포지션 방향 토글러 (LONG <-> SHORT) 클릭 이벤트
            if (dirToggle) {
                dirToggle.querySelectorAll('.tw-dir-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const targetDir = btn.getAttribute('data-dir');
                        setDirection(targetDir, true);
                    });
                });
            }

            // 1R 리스크 모드 토글 (비율 % vs 고정금액)
            btnPct.addEventListener('click', () => {
                riskMode = 'percent';
                btnPct.classList.add('active');
                btnFixed.classList.remove('active');
                riskUnit.textContent = "%";
                riskValInput.value = "1.0";
                recalc();
            });

            btnFixed.addEventListener('click', () => {
                riskMode = 'fixed';
                btnFixed.classList.add('active');
                btnPct.classList.remove('active');
                riskUnit.textContent = (currentAsset === 'krx' || currentAsset === 'custom' || currentAsset === 'crypto_krw') ? "원" : (currentAsset === 'crypto' ? "USDT" : "$");
                const cap = parseFloat(capitalInput.value) || 10000;
                riskValInput.value = (currentAsset === 'krx' || currentAsset === 'custom' || currentAsset === 'crypto_krw') ? Math.round(cap * 0.01).toString() : (cap * 0.01).toFixed(0);
                recalc();
            });

            // 퀵 리스크 % 버튼 (0.5%, 1.0%, 1.5%, 2.0%)
            container.querySelectorAll('.tw-risk-pill').forEach(pill => {
                pill.addEventListener('click', () => {
                    container.querySelectorAll('.tw-risk-pill').forEach(p => p.classList.remove('active'));
                    pill.classList.add('active');
                    if (riskMode !== 'percent') {
                        riskMode = 'percent';
                        btnPct.classList.add('active');
                        btnFixed.classList.remove('active');
                        riskUnit.textContent = "%";
                    }
                    riskValInput.value = pill.getAttribute('data-val');
                    recalc();
                });
            });

            let trancheLadderOpen = false;
            let trancheRatioKey = '50/30/20';
            const TRANCHE_RATIO_MAP = {
                '50/30/20': [0.50, 0.30, 0.20],
                '40/30/30': [0.40, 0.30, 0.30],
                '33/33/34': [0.3333, 0.3333, 0.3334],
                '20/30/50': [0.20, 0.30, 0.50]
            };
            const liveEqChk = container.querySelector('#calc-use-live-equity');
            if (liveEqChk) liveEqChk.addEventListener('change', () => recalc());

            // 핵심 실시간 계산 로직
            const recalc = () => {
                const entryVal = parseFloat(entryInput.value) || 0;
                const stopVal = parseFloat(stopInput.value) || 0;
                const targetVal = parseFloat(targetInput.value) || 0;

                // 수동 타이핑 시 방향 자동 감지 (사용자가 직접 손절가를 타이핑 중일 때만 위치에 따라 방향 연동)
                if (currentAsset !== 'krx' && entryVal > 0 && stopVal > 0) {
                    if (isTypingStopInput) {
                        const naturalDir = stopVal < entryVal ? 'Long' : 'Short';
                        if (naturalDir !== currentDirection) {
                            currentDirection = naturalDir;
                            userExplicitDir = naturalDir;
                            if (dirToggle) {
                                dirToggle.querySelectorAll('.tw-dir-btn').forEach(b => {
                                    b.classList.toggle('active', b.getAttribute('data-dir') === currentDirection);
                                });
                            }
                            updateDirectionGuides();
                        }
                    }
                }

                // 틱/포인트 차이 뱃지 업데이트 (선물·미국·가상자산·사용자정의 실제 tickSize & 동적 소수점 반영)
                const activeTickSz = getActiveTickSize(entryVal);
                const activeDec = getTickDecimals(activeTickSz);
                if (entryVal > 0 && stopVal > 0) {
                    const diff = Math.abs(entryVal - stopVal);
                    const ticks = activeTickSz > 0 ? Math.round(diff / activeTickSz) : 0;
                    badgeStopTicks.textContent = `손절폭: ${diff.toFixed(activeDec)} (${ticks.toLocaleString()} 틱)`;
                } else {
                    badgeStopTicks.textContent = `손절폭: 0`;
                }

                if (entryVal > 0 && targetVal > 0) {
                    const diff = Math.abs(targetVal - entryVal);
                    const ticks = activeTickSz > 0 ? Math.round(diff / activeTickSz) : 0;
                    badgeTargetTicks.textContent = `기대폭: ${diff.toFixed(activeDec)} (${ticks.toLocaleString()} 틱)`;
                } else {
                    badgeTargetTicks.textContent = `기대폭: 0`;
                }

                const krxTaxModeVal = container.querySelector('#calc-krx-tax-mode')?.value || 'stock';
                const krxFeePctVal = parseFloat(container.querySelector('#calc-krx-fee-preset')?.value);
                if (currentAsset === 'krx' && feeLabel) {
                    const fPctTxt = Number.isFinite(krxFeePctVal) ? krxFeePctVal.toFixed(3) : '0.015';
                    feeLabel.textContent = krxTaxModeVal === 'etf'
                        ? `국내상장 ETF 거래세 비과세(0.00%) · 위탁수수료(${fPctTxt}%) 실질 손익 반영`
                        : `국내주식 거래세(0.20%) 및 위탁수수료(${fPctTxt}%) 실질 손익 반영`;
                }

                const _useLiveEq = !!(liveEqChk && liveEqChk.checked);
                const _htForCap = _useLiveEq ? computePortfolioHeatAndTilt() : null;
                const _baseCapNum = parseFloat(capitalInput.value) || 0;
                const _deltaCap = (_useLiveEq && _htForCap && Number.isFinite(_htForCap.liveUnrealizedKrw))
                    ? ((currentAsset === 'krx' || currentAsset === 'custom' || currentAsset === 'crypto_krw')
                        ? _htForCap.liveUnrealizedKrw
                        : (_htForCap.fx > 0 ? (_htForCap.liveUnrealizedKrw / _htForCap.fx) : 0))
                    : 0;
                const _effCapitalVal = _useLiveEq ? Math.max(1, _baseCapNum + _deltaCap) : capitalInput.value;

                const params = {
                    assetType: currentAsset,
                    symbol: selectedStockCode || (isHandoffActive ? (initialParams.symbol || '') : ''),
                    code: selectedStockCode || (isHandoffActive ? (initialParams.code || '') : ''),
                    capital: _effCapitalVal,
                    riskMode: riskMode,
                    riskValue: riskValInput.value,
                    entryPrice: entryInput.value,
                    stopLoss: stopInput.value,
                    targetPrice: targetInput.value,
                    direction: currentDirection,
                    includeFees: feeCheck.checked,
                    krxIsEtf: krxTaxModeVal === 'etf',
                    krxFeePct: Number.isFinite(krxFeePctVal) ? krxFeePctVal : 0.015,
                    futuresSymbol: container.querySelector('#calc-futures-symbol')?.value || 'NQ',
                    cryptoSymbol: container.querySelector('#calc-crypto-symbol')?.value || 'BTCUSDT',
                    cryptoLeverage: parseFloat(container.querySelector('#calc-crypto-lev')?.value) || 1,
                    customMultiplier: container.querySelector('#calc-custom-mult')?.value || 1,
                    customTickSize: container.querySelector('#calc-custom-tick')?.value || 0.01,
                    allowFractional: container.querySelector('#calc-us-fractional')?.value === 'frac'
                };

                const updateMobileCalcSticky = (calcRes) => {
                    let bar = container.querySelector('#tw-mob-calc-sticky');
                    if (!calcRes || calcRes.error || !(calcRes.qty > 0)) {
                        if (bar) bar.remove();
                        return;
                    }
                    if (!bar) {
                        bar = document.createElement('div');
                        bar.id = 'tw-mob-calc-sticky';
                        bar.className = 'tw-mob-calc-sticky';
                        (container.querySelector('#dj-calc-orig-pane') || container).appendChild(bar);
                    }
                    const qtyStr = calcRes.isFractional
                        ? Number(calcRes.qty).toLocaleString('en-US', { maximumFractionDigits: calcRes.qtyDecimals || 4 })
                        : Number(calcRes.qty).toLocaleString('ko-KR');
                    const lossStr = formatAssetVal(calcRes.netLoss, currentAsset);
                    const effRrMob = Number.isFinite(calcRes.netRrRatio) ? calcRes.netRrRatio : calcRes.rrRatio;
                    const rrStr = effRrMob > 0 ? `1:${effRrMob.toFixed(2)}` : '-';
                    bar.innerHTML = `
                        <div class="tw-mob-calc-sticky-metrics">
                            <span>수량 <strong>${qtyStr} ${escTwHtml(calcRes.unitName || '')}</strong></span>
                            <span>1R <strong class="is-loss">-${lossStr}</strong></span>
                            <span>순 R:R <strong>${rrStr}</strong></span>
                        </div>
                        <button type="button" class="tw-mob-calc-sticky-btn" id="tw-mob-calc-jump-btn">결과 ↓</button>
                    `;
                    const jBtn = bar.querySelector('#tw-mob-calc-jump-btn');
                    if (jBtn) {
                        jBtn.onclick = () => {
                            if (resultBox && typeof resultBox.scrollIntoView === 'function') {
                                resultBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }
                        };
                    }
                };
                const res = Calculator.calculate(params);
                updateMobileCalcSticky(res);
                if (!res || res.error) {
                    resultBox.innerHTML = `
                        <div style="text-align:center; padding: 40px 15px;">
                            <div class="tw-calc-hero-badge"><i class="ph ph-shield"></i> RISK MANAGEMENT</div>
                            <h3 style="font-size:17px; margin: 14px 0 8px; color:#fff;">진입보다 먼저, 1R 리스크를 정하세요</h3>
                            <p style="font-size:13px; color:var(--text-muted); line-height:1.6;">
                                ${res && res.error ? `<span style="color:var(--pos); font-weight:600;">${res.error}</span>` : '운용 자본금, 진입가, 원칙 손절가를 입력하시면 1R 기준 최적의 진입 포지션과 손익비를 계산합니다.'}
                            </p>
                            <div style="margin-top:24px; font-size:12px; color:var(--text-muted); background:rgba(255,255,255,0.03); padding:12px; border-radius:8px; line-height:1.5;">
                                💡 <strong>핵심 공식:</strong> 1R 허용 손실금 ÷ (1단위당 손절폭 × 승수) = 적정 진입 수량
                            </div>
                        </div>
                    `;
                    return;
                }

                // 상품 표시 이름
                let displayName = "선택 종목";
                if (currentAsset === 'krx') {
                    displayName = container.querySelector('#calc-item-name')?.value?.trim() || '국내주식';
                } else if (currentAsset === 'us') {
                    const uName = container.querySelector('#calc-item-name')?.value?.trim() || 'NVDA';
                    displayName = uName + " (US)";
                } else if (currentAsset === 'futures') {
                    const fSym = container.querySelector('#calc-futures-symbol')?.value || 'NQ';
                    displayName = (FUTURES_SPECS[fSym]?.name || fSym) + ` [${fSym}]`;
                } else if (currentAsset === 'crypto_krw') {
                    displayName = container.querySelector('#calc-item-name')?.value?.trim() || '업비트 원화 코인';
                } else if (currentAsset === 'crypto') {
                    displayName = (container.querySelector('#calc-crypto-symbol')?.value || 'BTCUSDT');
                } else if (currentAsset === 'custom') {
                    displayName = container.querySelector('#calc-custom-name')?.value?.trim() || 'Custom Asset';
                }

                resultBox.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                        <div class="tw-calc-hero-badge">
                            <i class="ph ph-check-circle"></i> DAJAVATA RISK REPORT
                        </div>
                        <span class="tw-badge ${res.direction === 'Long' ? 'tw-badge-status-active' : 'tw-badge-status-cancel'}">
                            ${res.direction === 'Long' ? '🟢 LONG 매수' : '🔴 SHORT 매도'}
                        </span>
                    </div>

                    <h3 style="font-size:18px; color:#fff; margin-bottom:14px; display:flex; align-items:center; gap:8px;">
                        ${escTwHtml(displayName)}
                    </h3>

                    <!-- 히어로 카드: 추천 진입 수량 -->
                    <div class="tw-calc-hero-qty-box">
                        <div class="lbl">추천 최적 포지션 규모</div>
                        <div class="qty-val">${res.qty.toLocaleString('en-US', { maximumFractionDigits: Number.isFinite(res.qtyDecimals) ? res.qtyDecimals : 4 })} <span class="unit">${escTwHtml(res.unitName)} (${res.direction === 'Long' ? '롱' : '숏'})</span></div>
                        <div class="sub-val">총 포지션 가치: ${formatAssetVal(res.notionalValue, currentAsset)} (${formatNumber(res.portfolioPercent, 1)}%)</div>
                        <div class="sub-val" id="calc-1r-buffer-note" style="margin-top:4px; font-size:11.5px; opacity:0.88;">
                            ${res.qty > 0
                                ? `1R 한도 내 잔여 버퍼: ${formatAssetVal(res.remainingRisk1R, currentAsset)} · +${res.qtyStep.toLocaleString('en-US', { maximumFractionDigits: res.qtyDecimals })}${escTwHtml(res.unitName)} 추가 시 1R +${formatAssetVal(res.nextUnitExcess1R, currentAsset)} 초과`
                                : `최소단위(${res.minQty.toLocaleString('en-US', { maximumFractionDigits: res.qtyDecimals })}${escTwHtml(res.unitName)}) 진입 필요 1R: ${formatAssetVal(res.nextUnitRisk1R, currentAsset)}`}
                        </div>
                    </div>

                    <div class="tw-calc-result-row">
                        <span class="k">${res.feeCost > 0 ? '수수료 포함 예상 최대 손실' : '실제 예상 최대 손실 (수량 기준)'}</span>
                        <span class="v neg">-${formatAssetVal(res.qty > 0 ? res.netLoss : 0, currentAsset)}</span>
                    </div>

                    ${(() => {
                        const ht = computePortfolioHeatAndTilt();
                        // [v178 B-07] crypto_krw netLoss is already in KRW (never multiply by USD/KRW FX)
                        const addRiskKrw = (currentAsset === 'krx' || currentAsset === 'custom' || currentAsset === 'crypto_krw')
                            ? (res.qty > 0 ? res.netLoss : 0)
                            : (res.qty > 0 ? res.netLoss * ht.fx : 0);
                        const _useLiveEq = !!(document.getElementById('calc-use-live-equity') && document.getElementById('calc-use-live-equity').checked);
                        const _effCapKrw = _useLiveEq ? Math.max(1, ht.capKrw + (Number(ht.liveUnrealizedKrw) || 0)) : ht.capKrw;
                        const nextHeatPct = _effCapKrw > 0 ? ((ht.openRiskKrw + addRiskKrw) / _effCapKrw) * 100 : 0;
                        const heatWarn = nextHeatPct >= ht.maxHeatPct;
                        const dailyBreached = ht.todayNetR <= -ht.dailyLossLimitR;
                        const htmlParts = [];
                        if (ht.capKrw > 0) {
                            htmlParts.push(`
                                <div class="tw-calc-result-row tw-heat-summary-row ${heatWarn ? 'warn' : 'ok'}">
                                    <span class="k">🔥 계좌 오픈 리스크 (Portfolio Heat)</span>
                                    <span class="v ${heatWarn ? 'neg' : ''}" style="font-size:12.5px; text-align:right;">
                                        ${ht.openHeatPct.toFixed(1)}% → <strong>${nextHeatPct.toFixed(1)}%</strong> / 한도 ${ht.maxHeatPct}% ${heatWarn ? '⚠️ 초과' : '✓ 적정'}
                                        <small class="tw-heat-residual-note">신규 잔여 한도: <b>${ht.residualHeatPct.toFixed(1)}%</b> (약 ${formatKRW(ht.residualRiskKrw)})</small>
                                        ${ht.heldCount > 0 ? `<small class="tw-heat-residual-note">실시간 미실현 손익: <b class="${ht.liveUnrealizedKrw >= 0 ? 'pos' : 'neg'}">${ht.liveUnrealizedKrw >= 0 ? '+' : ''}${formatKRW(ht.liveUnrealizedKrw)}</b>${ht.wsSyncedCount > 0 ? ` (실시간 ${ht.wsSyncedCount}종목)` : ''}${_useLiveEq ? ' · 동적 1R 적용 중' : ''}</small>` : ''}
                                        ${ht.noStopCount > 0 ? `<small class="tw-heat-nostop-note">(손절가 미설정 보유 ${ht.noStopCount}종목)</small>` : ''}
                                        ${Array.isArray(ht.heatBreakdown) && ht.heatBreakdown.length > 0 ? `
                                            <details class="tw-heat-breakdown" style="margin-top:6px;text-align:left;font-size:11.5px;">
                                                <summary style="cursor:pointer;color:var(--accent-blue,#38bdf8);font-weight:700;">📋 종목별 오픈 리스크 분해 (${ht.heatBreakdown.length}종목)</summary>
                                                <div style="display:flex;flex-direction:column;gap:4px;margin-top:5px;">
                                                    ${ht.heatBreakdown.slice(0, 8).map(hb => `
                                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:3px 6px;border-radius:6px;background:rgba(148,163,184,0.08);">
                                                            <span><strong>${escHtml(hb.name)}</strong> ${hb.unprotected ? '<span style="color:#f59e0b;font-weight:700;">⚠️ 손절 미설정</span>' : `<span>${hb.heatPct.toFixed(2)}% (${formatKRW(hb.riskKrw)})</span>`}</span>
                                                            <button type="button" class="tw-mini-btn" data-tw-heat-calc="${escHtml(hb.code)}" data-tw-heat-name="${escHtml(hb.name)}" data-tw-heat-px="${Number(hb.curPx) || 0}" data-tw-heat-asset="${hb.isCryptoKrw ? 'crypto_krw' : (hb.isUs ? 'us' : 'krx')}" style="padding:2px 6px;font-size:10.5px;cursor:pointer;">📐 손절 설정</button>
                                                        </div>
                                                    `).join('')}
                                                </div>
                                            </details>
                                        ` : ''}
                                    </span>
                                </div>
                            `);
                        }
                        if (dailyBreached) {
                            htmlParts.push(`
                                <div class="tw-tilt-alert danger">
                                    🚨 <strong>일일 손실한도 도달 (${ht.todayNetR.toFixed(2)}R / 한도 -${ht.dailyLossLimitR}R):</strong> 오늘은 추가 신규 진입을 중단하고 장마감 복기를 권장합니다.
                                </div>
                            `);
                        }
                        if (ht.curLossStreak >= 2) {
                            const halfR = Number((ht.defaultRiskPercent * 0.5).toFixed(2));
                            htmlParts.push(`
                                <div class="tw-tilt-alert">
                                    <div style="flex:1;">🛡️ <strong>틸트 방어 모드:</strong> 최근 ${ht.curLossStreak}연패 구간입니다. 1R 비중을 절반(${halfR}%)으로 축소해 방어하세요.</div>
                                    <button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-apply-tilt-half-r" data-half-r="${halfR}">🛡️ 틸트 0.5R 자동 적용</button>
                                </div>
                            `);
                        }
                        // [v241 UP241-05 / v242 S02+S27] 4-Light Pre-Trade Guardrail Gate (reads actual lockup_schedule schema & clears after reset)
                        const curSymUp = String(selectedStockCode || (isHandoffActive && initialParams && initialParams.code) || '').trim().toUpperCase();
                        let catHit = null;
                        let catCachePending = false;
                        if (curSymUp) {
                            const todayIso = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                            const tMs = Date.parse(todayIso + 'T00:00:00Z');
                            const isUsSym = !curSymUp.startsWith('KRW-') && (typeof window.dajavataIsUsStock === 'function' ? window.dajavataIsUsStock(curSymUp) : (currentAsset === 'us'));
                            const isKrSym = !curSymUp.startsWith('KRW-') && !isUsSym;
                            const mn = window._dajavataMarketNoteCache;
                            const lkNode = mn && (mn.lockup_schedule || mn.lockup);
                            const calObj = window._dajavataQuantHubCache && window._dajavataQuantHubCache.calendar;
                            const hasCalMonths = !!(calObj && calObj.months && Object.keys(calObj.months).length > 0);
                            // [v243 Z26] Lazily hydrate lockup / calendar caches on direct Trader Calc entry so guardrail never stays stuck or false-green
                            if (isKrSym && !lkNode) {
                                catCachePending = true;
                                if (!window._twMnHydrating) {
                                    window._twMnHydrating = true;
                                    const mnJob = (window.DajavataMarketNoteBus && typeof window.DajavataMarketNoteBus.getOrFetch === 'function')
                                        ? window.DajavataMarketNoteBus.getOrFetch(5500)
                                        : fetch(`data/market_note_cache.json?t=${Math.floor(Date.now() / 120000)}`, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
                                    Promise.resolve(mnJob).then(d => {
                                        if (d && typeof d === 'object') window._dajavataMarketNoteCache = d;
                                    }).catch(() => {}).finally(() => {
                                        window._twMnHydrating = false;
                                        if (document.getElementById('tw-guardrail-4light')) { try { recalc(); } catch (e) {} }
                                    });
                                }
                            } else if (isUsSym && !hasCalMonths) {
                                catCachePending = true;
                                if (!window._twCalHydrating) {
                                    window._twCalHydrating = true;
                                    fetch(`data/quant_hub_calendar.json?t=${Math.floor(Date.now() / 120000)}`, { cache: 'no-cache' })
                                        .then(r => (r.ok ? r.json() : null))
                                        .then(calD => {
                                            if (calD && calD.calendar) {
                                                window._dajavataQuantHubCache = (typeof window.dajavataMergeQuantSlices === 'function')
                                                    ? window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, calD)
                                                    : Object.assign({}, window._dajavataQuantHubCache || {}, { calendar: calD.calendar });
                                            }
                                        }).catch(() => {}).finally(() => {
                                            window._twCalHydrating = false;
                                            if (document.getElementById('tw-guardrail-4light')) { try { recalc(); } catch (e) {} }
                                        });
                                }
                            }
                            if (lkNode) {
                                const lkAll = []
                                    .concat(Array.isArray(lkNode.items) ? lkNode.items : [])
                                    .concat(Array.isArray(lkNode.upcoming) ? lkNode.upcoming : [])
                                    .concat(Array.isArray(lkNode.upcomingEstimated) ? lkNode.upcomingEstimated : []);
                                for (const it of lkAll) {
                                    if (!it || String(it.code || '').toUpperCase() !== curSymUp) continue;
                                    const dt = String(it.releaseDate || it.date || '').slice(0, 10);
                                    const diffD = Math.round((Date.parse(dt + 'T00:00:00Z') - tMs) / 86400000);
                                    if (Number.isFinite(diffD) && diffD >= 0 && diffD <= 14) {
                                        catHit = `보호예수 D-${diffD}`;
                                        break;
                                    }
                                }
                            }
                            if (!catHit && calObj) {
                                const earnPool = Array.isArray(calObj.us_earnings) ? calObj.us_earnings.slice() : [];
                                if (calObj.months && typeof calObj.months === 'object') {
                                    Object.values(calObj.months).forEach(m => {
                                        if (m && Array.isArray(m.earnings)) earnPool.push(...m.earnings);
                                    });
                                }
                                for (const eIt of earnPool) {
                                    if (!eIt || String(eIt.symbol || '').toUpperCase() !== curSymUp) continue;
                                    const dt = String(eIt.date || '').slice(0, 10);
                                    const diffD = Math.round((Date.parse(dt + 'T00:00:00Z') - tMs) / 86400000);
                                    if (Number.isFinite(diffD) && diffD >= 0 && diffD <= 14) {
                                        catHit = `실적발표 D-${diffD}`;
                                        break;
                                    }
                                }
                            }
                        }
                        const gLights = [
                            { lbl: '일일 한도', ok: !dailyBreached, txt: dailyBreached ? '초과' : '안전' },
                            { lbl: '계좌 Heat', ok: !heatWarn, txt: heatWarn ? `${nextHeatPct.toFixed(1)}%` : '적정' },
                            { lbl: '연패 틸트', ok: ht.curLossStreak < 2, txt: ht.curLossStreak >= 2 ? `${ht.curLossStreak}연패` : '정상' },
                            { lbl: 'D-14 일정', ok: !catHit, pending: (!catHit && catCachePending), txt: catHit || (catCachePending ? '확인중' : '특이없음') }
                        ];
                        const warnCount = gLights.filter(g => !g.ok).length;
                        const defHalfR = Number(Math.max(0.1, (ht.defaultRiskPercent || 1) * 0.5).toFixed(2));
                        htmlParts.push(`
                            <div id="tw-guardrail-4light" style="margin:8px 0;padding:8px 10px;border-radius:8px;border:1px solid ${warnCount > 0 ? 'rgba(245,158,11,0.38)' : 'rgba(16,185,129,0.28)'};background:${warnCount > 0 ? 'rgba(245,158,11,0.08)' : 'rgba(16,185,129,0.06)'};font-size:11.5px;">
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                                    <strong>🚦 진입 전 4-신호등 가드레일 (${warnCount === 0 ? (catCachePending ? '일정 확인중' : '전 항목 통과') : `주의 ${warnCount}건`})</strong>
                                    ${warnCount > 0 ? `<button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-guardrail-half-r" data-half-r="${defHalfR}" style="padding:2px 8px;font-size:11px;">🛡️ 0.5R 방어 사이징 (${defHalfR}%)</button>` : ''}
                                </div>
                                <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;">
                                    ${gLights.map(g => `<div style="display:flex;justify-content:space-between;padding:3px 7px;border-radius:6px;background:rgba(148,163,184,0.09);"><span>${g.pending ? '⏳' : (g.ok ? '🟢' : '🟠')} ${g.lbl}</span><strong>${escTwHtml(g.txt)}</strong></div>`).join('')}
                                </div>
                            </div>
                        `);
                        return htmlParts.join('');
                    })()}

                    <div class="tw-calc-result-row">
                        <span class="k">단위당 손절 가격폭</span>
                        <span class="v neg">-${formatNumber(res.priceDiff, Number.isFinite(res.priceDecimals) ? res.priceDecimals : 2)} (${formatNumber(res.lossPercent, 2)}%)</span>
                    </div>

                    ${currentAsset === 'futures' ? `
                        <div class="tw-calc-result-row">
                            <span class="k">1계약당 틱 손실 / 틱 가치</span>
                            <span class="v" style="color:#fff;">${res.stopTicks} Ticks ($${(res.lossPerUnit).toLocaleString()})</span>
                        </div>
                    ` : ''}

                    ${res.rrRatio > 0 ? (() => {
                        const effRr = (res.feeCost > 0 && res.netLoss > 0) ? (res.netProfit / res.netLoss) : res.rrRatio;
                        const dispNet = res.feeCost > 0 ? res.netProfit : res.targetProfit;
                        const isNegNet = dispNet < 0;
                        const netSign = isNegNet ? '-' : '+';
                        const rSign = effRr < 0 ? '-' : '+';
                        return `
                        <div class="tw-calc-result-row">
                            <span class="k">${res.feeCost > 0 ? '실질 손익비 (수수료 차감)' : '목표 손익비 (Risk/Reward)'}</span>
                            <span class="v ${effRr >= 2 ? 'pos' : (effRr >= 1.5 ? '' : 'neg')}">
                                <strong>1 : ${formatNumber(effRr, 2)}</strong>
                                ${effRr >= 2 ? '<span style="font-size:11px; margin-left:4px;" class="tw-badge tw-badge-status-active">우수</span>' : (isNegNet ? '<span style="font-size:11px; margin-left:4px;" class="tw-badge tw-badge-status-cancel">손익분기 미달</span>' : '')}
                            </span>
                        </div>
                        <div class="tw-calc-result-row">
                            <span class="k">${res.feeCost > 0 ? '목표 익절 시 실질 순손익 (세후)' : '목표 익절 시 기대 수익'}</span>
                            <span class="v ${isNegNet ? 'neg' : 'pos'}">${netSign}${formatAssetVal(Math.abs(dispNet), currentAsset)} (${rSign}${formatNumber(Math.abs(effRr), 2)}R)</span>
                        </div>
                        `;
                    })() : ''}

                    ${res.feeCost > 0 ? `
                        <div class="tw-calc-result-row">
                            <span class="k">예상 수수료 / 거래세</span>
                            <span class="v" style="color:var(--text-muted); font-size:12px;">약 ${formatAssetVal(res.feeCost, currentAsset)}</span>
                        </div>
                    ` : ''}
                    ${res.qty > 0 && res.breakevenPrice > 0 ? `
                        <div class="tw-calc-result-row" id="calc-breakeven-box">
                            <span class="k">⚖️ 비용 손익분기 가격 · 1호가 민감도</span>
                            <span class="v" style="font-size:12px; text-align:right;">
                                <strong>${formatAssetVal(res.breakevenPrice, currentAsset, res.priceDecimals)}</strong> (${res.breakevenPct > 0 ? `${res.direction === 'Long' ? '+' : '-'}${res.breakevenPct.toFixed(2)}%` : '0.00%'})
                                · 1호가(${res.effectiveTick})당 <b>±${formatTickPnlVal(res.oneTickPnl, currentAsset)}</b>
                            </span>
                        </div>
                    ` : ''}
                    ${res.entryPrice > 0 ? `
                        <details class="tw-calc-audit-details" id="calc-audit-ledger">
                            <summary class="tw-calc-audit-summary">🧮 손절·주문 계산 검산표 (입력가 → 유효 호가 → 수량 → 비용 → 손절 순손실)</summary>
                            <div class="tw-calc-audit-grid">
                                <div class="tw-ca-row"><span class="tw-ca-k">입력 진입가 · 방향</span><span class="tw-ca-v">${formatAssetVal(res.entryPrice, currentAsset, res.priceDecimals)} (${res.direction === 'Short' ? '숏' : '롱'})</span></div>
                                <div class="tw-ca-row"><span class="tw-ca-k">입력 손절가 · 손절폭</span><span class="tw-ca-v">${formatAssetVal(res.stopLoss, currentAsset, res.priceDecimals)} (-${formatNumber(res.lossPercent, 2)}%)</span></div>
                                <div class="tw-ca-row"><span class="tw-ca-k">유효 호가 · 1호가 민감도</span><span class="tw-ca-v">${res.effectiveTick} · ±${formatTickPnlVal(res.oneTickPnl, currentAsset)}</span></div>
                                <div class="tw-ca-row" id="tr-calc-fee-rule-row"><span class="tw-ca-k">적용 시장 · 수수료/거래세 기준</span><span class="tw-ca-v">${currentAsset === 'krx' ? (res.krxIsEtf ? 'KRX ETF (거래세 0% · 매매수수료)' : 'KRX 일반주 (거래세 0.20% · 매매수수료)') : (currentAsset === 'crypto_krw' ? '업비트 KRW (편도 0.05% · 최소주문 5,000원)' : (currentAsset === 'us' ? '미국 주식 (USD · 호가 $0.01)' : (currentAsset === 'crypto' ? '글로벌 크립토 (USDT)' : '해외선물 (계약/틱 기준)')))}</span></div>
                                <div class="tw-ca-row"><span class="tw-ca-k">최종 산출 수량 · 포지션액</span><span class="tw-ca-v">${formatNumber(res.qty, res.qtyDecimals || 0)} ${escTwHtml(res.unitName || '')} · ${formatAssetVal(res.notionalValue, currentAsset)}</span></div>
                                <div class="tw-ca-row"><span class="tw-ca-k">1R 허용 한도 · 손절 시 순손실</span><span class="tw-ca-v">${formatAssetVal(res.allowedRisk, currentAsset)} / <b>-${formatAssetVal(res.netLoss, currentAsset)}</b>${res.stopFeeCost > 0 ? ` (비용 ${formatAssetVal(res.stopFeeCost, currentAsset)} 포함)` : ''}</span></div>
                                <div class="tw-ca-row"><span class="tw-ca-k">비용 손익분기 · 목표 순손익</span><span class="tw-ca-v">${res.qty > 0 ? formatAssetVal(res.breakevenPrice, currentAsset, res.priceDecimals) : '-'} · ${res.targetPrice > 0 && res.rrRatio > 0 ? `${res.netProfit < 0 ? '-' : '+'}${formatAssetVal(Math.abs(res.netProfit), currentAsset)}` : '목표가 미입력'}</span></div>
                            </div>
                        </details>
                    ` : ''}

                    <!-- 경고 및 퀀트 인사이트 박스 -->
                    ${res.warnings.map(w => `
                        <div class="tw-alert-box tw-alert-warning" style="margin-top:10px;">
                            <div>${escTwHtml(w)}</div>
                        </div>
                    `).join('')}

                    ${(() => {
                        // [v148 U-07 / v149 P1-11·12·13 / P2-07 / S2 / Bonus] 통합 경보 원천 + WCAG 고대비 라이트/다크 안전 가드
                        let ksTriggered = false;
                        let ksCount = 0;
                        let lockupState = { loaded: false, hit: null };
                        const stObj = selectedStockCode
                            ? ((Array.isArray(window.allStocks) ? window.allStocks.find(s => s && String(s.code || '').toUpperCase() === selectedStockCode) : null) || { code: selectedStockCode, name: passedName, current_price: entryVal })
                            : null;
                        if (selectedStockCode) {
                            try {
                                if (window.DajavataPro && typeof window.DajavataPro.getUnifiedAlertsForCode === 'function') {
                                    const ua = window.DajavataPro.getUnifiedAlertsForCode(selectedStockCode, stObj, 7);
                                    ksCount = ua.killSwitch ? (ua.killSwitch.triggeredCount || 0) : 0;
                                    ksTriggered = ksCount > 0;
                                    lockupState = ua.lockup || { loaded: false, hit: null };
                                } else if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                                    const ev = window.DajavataThesisChecks.evaluateForCode(selectedStockCode, stObj);
                                    ksCount = ev ? (ev.triggeredCount || 0) : 0;
                                    ksTriggered = ksCount > 0;
                                }
                            } catch (e) {}
                        }
                        const effRr = Number.isFinite(res.netRrRatio) ? res.netRrRatio : res.rrRatio;
                        const hasTarget = targetVal > 0 && res.rrRatio > 0;
                        const rrOk = !hasTarget || (effRr >= 1.5);
                        const capNum = Number(params.capital) || 0;
                        // [v178 B-07] Include crypto_krw in both capital cap check and KRW-native heat accumulation
                        const capOk = !(capNum > 0 && res.notionalValue > capNum && (currentAsset === 'krx' || currentAsset === 'us' || currentAsset === 'crypto_krw'));
                        const effRiskPct = capNum > 0 ? (res.allowedRisk / capNum) * 100 : 0;
                        const dbCur = Storage.load();
                        const htGuard = computePortfolioHeatAndTilt();
                        const maxHeat = Number((dbCur.profile && dbCur.profile.maxHeatPct) || htGuard.maxHeatPct || 5.0);
                        const addRiskKrwG = (currentAsset === 'krx' || currentAsset === 'custom' || currentAsset === 'crypto_krw')
                            ? (res.qty > 0 ? res.netLoss : 0)
                            : (res.qty > 0 ? res.netLoss * htGuard.fx : 0);
                        const curOpenHeatPct = htGuard.capKrw > 0 ? (htGuard.openRiskKrw / htGuard.capKrw) * 100 : 0;
                        const nextCumHeatPct = htGuard.capKrw > 0 ? ((htGuard.openRiskKrw + addRiskKrwG) / htGuard.capKrw) * 100 : effRiskPct;
                        const heatOk = (effRiskPct <= maxHeat) && (nextCumHeatPct <= maxHeat);
                        const heatLabel = htGuard.capKrw > 0 && curOpenHeatPct > 0.05
                            ? (heatOk ? `누적 Heat ${curOpenHeatPct.toFixed(1)}%→${nextCumHeatPct.toFixed(1)}% / ${maxHeat}%` : `누적 Heat 초과 (${nextCumHeatPct.toFixed(1)}% > ${maxHeat}%)`)
                            : (heatOk ? `단일 1R ${effRiskPct.toFixed(1)}% ≤ 한도 ${maxHeat}%` : `단일 1R 한도 초과`);
                        const chip = (tone, icon, txt) => `<span class="tw-ptg-chip is-${tone}">${icon} ${txt}</span>`;
                        const lockupChip = !selectedStockCode
                            ? chip('muted', '⚪', '종목 미선택 (일정 대기)')
                            : (!lockupState.loaded
                                ? chip('muted', '⏳', 'D-7 의무보유 확인중')
                                : (lockupState.hit
                                    ? chip('warn', '🟡', `D-${lockupState.hit.dDiff} 의무보유${lockupState.hit.isEstimated ? '(추정)' : ''} 주의`)
                                    : chip('ok', '🟢', 'D-7 의무보유 무특이')));
                        return `
                            <div id="tw-pretrade-guard" class="tw-pretrade-guard">
                                <div class="tw-ptg-title">🚦 진입 전 4단계 안전 가드 (Pre-Trade Check)</div>
                                <div class="tw-ptg-row">
                                    ${chip(ksTriggered ? 'bad' : 'ok', ksTriggered ? '🔴' : '🟢', ksTriggered ? `킬스위치 발동(${ksCount}건)` : '킬스위치 정상')}
                                    ${lockupChip}
                                    ${chip(!capOk ? 'bad' : (!rrOk ? 'warn' : 'ok'), !capOk ? '🔴' : (!rrOk ? '🟡' : '🟢'), !capOk ? '예수금 초과' : (!rrOk ? `실질 R:R ${effRr.toFixed(2)} (1.5 미만)` : (hasTarget ? `비중·실질 R:R 1:${effRr.toFixed(2)} 적정` : '비중 적정')))}
                                    ${chip(heatOk ? 'ok' : 'bad', heatOk ? '🟢' : '🔴', heatLabel)}
                                </div>
                            </div>
                        `;
                    })()}

                    ${(() => {
                        // [v154 Track A / v166 U-06] Causal GARCH(1,1) Volatility Regime across all 5 asset classes (KR, US, Crypto, CME Futures)
                        let gSymRaw = selectedStockCode;
                        if (!gSymRaw && currentAsset === 'krx') {
                            const typedKr = (container.querySelector('#calc-item-name')?.value || '').trim();
                            if (/^[0-9][0-9A-Za-z]{5}$/.test(typedKr)) {
                                gSymRaw = typedKr.toUpperCase();
                            } else if (typedKr && Array.isArray(window.allStocks)) {
                                const hitKr = window.allStocks.find(s => s && (s.name === typedKr || String(s.code || '').toUpperCase() === typedKr.toUpperCase()));
                                if (hitKr && hitKr.code) gSymRaw = String(hitKr.code).toUpperCase();
                            }
                        } else if (!gSymRaw && currentAsset === 'us') {
                            const typedUs = (container.querySelector('#calc-item-name')?.value || '').trim();
                            if (/^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(typedUs)) gSymRaw = typedUs.toUpperCase();
                        } else if (!gSymRaw && currentAsset === 'crypto') {
                            const cRaw = (container.querySelector('#calc-crypto-symbol')?.value || container.querySelector('#calc-item-name')?.value || '').trim().toUpperCase().replace(/USDT$|USD$|KRW$/i, '');
                            if (/^[A-Z0-9]{2,8}$/.test(cRaw)) gSymRaw = `${cRaw}-USD`;
                        } else if (!gSymRaw && currentAsset === 'futures') {
                            const fSel = (container.querySelector('#calc-futures-symbol')?.value || '').trim().toUpperCase();
                            const futMap = {
                                NQ: 'NQ=F', MNQ: 'NQ=F', ES: 'ES=F', MES: 'ES=F', YM: 'YM=F', MYM: 'YM=F',
                                RTY: 'RTY=F', M2K: 'RTY=F', GC: 'GC=F', MGC: 'GC=F', SI: 'SI=F', SIL: 'SI=F',
                                CL: 'CL=F', MCL: 'CL=F', NG: 'NG=F', '6J': '6J=F', '6E': '6E=F', M6E: '6E=F',
                                '6B': '6B=F', M6B: '6B=F', ZN: 'ZN=F'
                            };
                            if (futMap[fSel]) gSymRaw = futMap[fSel];
                        }
                        if (!gSymRaw || !(entryVal > 0)) return '';
                        const gCache = window._twGarchVolCache || (window._twGarchVolCache = {});
                        const gKey = String(gSymRaw).toUpperCase();
                        let cached = gCache[gKey];
                        if (cached && cached.unavailable && cached.ts && (Date.now() - cached.ts > 60000)) {
                            delete gCache[gKey];
                            cached = null;
                        }
                        if (!cached && !gCache[`__loading_${gKey}`]) {
                            gCache[`__loading_${gKey}`] = true;
                            const computeGarchFromCandles = (candles) => {
                                const closes = (Array.isArray(candles) ? candles : [])
                                    .map(c => Number(c && (c.closePrice ?? c.close ?? c.c)))
                                    .filter(v => Number.isFinite(v) && v > 0);
                                if (closes.length < 25) return null;
                                const rets = [];
                                for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
                                const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
                                const sampleVar = rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / Math.max(1, rets.length - 1);
                                const alpha = 0.09, beta = 0.88, omega = (1 - alpha - beta) * sampleVar;
                                let h = sampleVar;
                                for (let i = 0; i < rets.length; i++) {
                                    const e = rets[i] - mean;
                                    h = omega + alpha * (e * e) + beta * h;
                                }
                                const dailySigmaPct = Math.sqrt(Math.max(0, h)) * 100;
                                const annDays = (String(gKey || '').toUpperCase().startsWith('KRW-') || currentAsset === 'crypto' || currentAsset === 'crypto_krw') ? 365 : 252;
                                const annVolPct = dailySigmaPct * Math.sqrt(annDays);
                                const sampleAnnPct = Math.sqrt(Math.max(0, sampleVar)) * Math.sqrt(annDays) * 100;
                                const volRatio = sampleAnnPct > 0.1 ? (annVolPct / sampleAnnPct) : 1.0;
                                return { dailySigmaPct, annVolPct, sampleAnnPct, volRatio, bars: closes.length };
                            };
                            const isLocalHost = (location.hostname === 'localhost' || location.hostname === '127.0.0.1');
                            const apiBase = (window.DAJAVATA_API_BASE || (isLocalHost ? 'http://localhost:8001' : 'https://dajavata-backend.onrender.com')).replace(/\/+$/, '');
                            const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
                            const tm = ac ? setTimeout(() => ac.abort(), 28000) : null;
                            fetch(`${apiBase}/api/chart/${encodeURIComponent(gKey)}?periodType=dayCandle&count=120`, ac ? { signal: ac.signal } : {})
                                .then(r => r && r.ok ? r.json() : null)
                                .then(d => {
                                    const arr = Array.isArray(d) ? d : (d && (d.priceInfos || d.candles || d.data || d.items));
                                    const g = computeGarchFromCandles(arr);
                                    gCache[gKey] = g || { unavailable: true, ts: Date.now() };
                                })
                                .catch(() => { gCache[gKey] = { unavailable: true, ts: Date.now() }; })
                                .finally(() => {
                                    if (tm) clearTimeout(tm);
                                    delete gCache[`__loading_${gKey}`];
                                    const host = document.getElementById('tw-garch-vol-card');
                                    if (host && typeof recalc === 'function') recalc();
                                });
                        }
                        if (!cached) {
                            return `<div id="tw-garch-vol-card" class="tw-garch-card" style="margin-top:10px; padding:9px 12px; border-radius:9px; border:1px solid rgba(148,163,184,0.22); font-size:11.5px; color:var(--text-muted);">📐 GARCH(1,1) 변동성 국면 분석 로딩 중 (${escTwHtml(gKey)})...</div>`;
                        }
                        if (cached.unavailable) return '';
                        const stopDistPct = (stopVal > 0 && entryVal > 0) ? (Math.abs(entryVal - stopVal) / entryVal) * 100 : 0;
                        const sigmaMult = cached.dailySigmaPct > 0.01 ? (stopDistPct / cached.dailySigmaPct) : 0;
                        const regime = cached.annVolPct >= 48 || cached.volRatio >= 1.35
                            ? { cls: 'bad', txt: '🔴 고변동 경계 (포지션 축소 권장)' }
                            : (cached.annVolPct >= 28 || cached.volRatio >= 1.12
                                ? { cls: 'warn', txt: '🟡 보통 변동성' }
                                : { cls: 'ok', txt: '🟢 안정 저변동' });
                        const stopAdvice = stopDistPct <= 0
                            ? '손절가 미입력'
                            : (sigmaMult < 1.0
                                ? `⚠️ 손절폭(${stopDistPct.toFixed(2)}%)이 일일 1σ(${cached.dailySigmaPct.toFixed(2)}%) 미만 — 장중 노이즈 손절(휩소) 위험 높음`
                                : (sigmaMult <= 2.5
                                    ? `✅ 손절폭 ${sigmaMult.toFixed(2)}σ — 일간 변동성 대비 적정 완충 구간`
                                    : `ℹ️ 손절폭 ${sigmaMult.toFixed(2)}σ — 넓은 스윙 손절 구간`));
                        return `
                            <div id="tw-garch-vol-card" class="tw-garch-card" style="margin-top:10px; padding:10px 12px; border-radius:9px; border:1px solid rgba(56,189,248,0.28); background:rgba(56,189,248,0.06); font-size:11.5px; line-height:1.55;">
                                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">
                                    <strong style="font-size:12px;">📐 GARCH(1,1) 변동성 국면 진단 (${escTwHtml(gKey)} · ${cached.bars}일봉)</strong>
                                    <span class="tw-ptg-chip is-${regime.cls}">${regime.txt}</span>
                                </div>
                                <div style="display:flex; gap:12px; flex-wrap:wrap; font-variant-numeric:tabular-nums;">
                                    <span>연환산 σ: <b>${cached.annVolPct.toFixed(1)}%</b></span>
                                    <span>일간 1σ: <b>±${cached.dailySigmaPct.toFixed(2)}%</b></span>
                                    <span>장기평균 대비: <b>${cached.volRatio.toFixed(2)}x</b></span>
                                </div>
                                <div style="margin-top:4px; font-size:11px; opacity:0.92;">${stopAdvice}</div>
                                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:7px;">
                                    <button type="button" class="tw-btn tw-btn-ghost" data-garch-stop="1.5" data-garch-sigma="${cached.dailySigmaPct.toFixed(4)}" style="padding:3px 8px; font-size:11px; font-weight:700;" title="현재 진입가 기준 GARCH 일간 1.5σ 거리로 손절가 자동 설정">🎯 1.5σ 손절 적용</button>
                                    <button type="button" class="tw-btn tw-btn-ghost" data-garch-stop="2.0" data-garch-sigma="${cached.dailySigmaPct.toFixed(4)}" style="padding:3px 8px; font-size:11px; font-weight:700;" title="현재 진입가 기준 GARCH 일간 2.0σ 거리로 여유 손절가 자동 설정">🛡️ 2.0σ 손절 적용</button>
                                    <button type="button" class="tw-btn tw-btn-ghost" data-garch-scale-r="${cached.annVolPct.toFixed(2)}" style="padding:3px 8px; font-size:11px; font-weight:700;" title="고변동성 구간 변동성 타겟팅(목표 연 25% 기준) 1R 리스크 비중 자동 축소">⚖️ 고변동 1R 축소</button>
                                    <button type="button" class="tw-btn tw-btn-ghost" data-garch-combo="1.5" data-garch-sigma="${cached.dailySigmaPct.toFixed(4)}" data-garch-ann="${cached.annVolPct.toFixed(2)}" style="padding:3px 8px; font-size:11px; font-weight:700;" title="1.5σ 손절가와 변동성 타겟팅 1R 축소를 한 번에 동시 적용">⚡ 1.5σ+1R 동시적용</button>
                                </div>
                            </div>
                        `;
                    })()}

                    <div style="margin-top:16px; display:flex; gap:8px; flex-wrap:wrap;">
                        <button class="tw-btn tw-btn-primary" style="flex:1 1 200px;" id="btn-apply-to-plan">
                            <i class="ph ph-file-plus"></i> 이 조건으로 매매 시나리오 수립하기
                        </button>
                        <button type="button" class="tw-btn tw-btn-secondary" style="flex:1 1 170px;" id="calc-add-watchlist-tpsl" title="산출된 진입가·손절가(SL)·목표가(TP)·수량을 워치리스트 실시간 TP/SL 감시에 즉시 등록합니다">
                            ⭐ 워치리스트 TP/SL 등록
                        </button>
                        <button type="button" class="tw-btn tw-btn-outline" style="flex:0 1 auto;" id="btn-copy-order-ticket" title="산출된 종목·진입가·손절가(틱)·목표가·1R 권장수량 주문 티켓을 클립보드로 복사합니다">
                            📋 주문 티켓 복사
                        </button>
                    </div>

                    ${(() => {
                        if (!(res.qty > 0)) return '';
                        const isLongDir = res.direction === 'Long';
                        const e1 = entryVal;
                        const e2 = formatAutoDecimals(entryVal + (stopVal - entryVal) * 0.35);
                        const e3 = formatAutoDecimals(entryVal + (stopVal - entryVal) * 0.65);
                        const qStep = (res.qtyStep > 0) ? res.qtyStep : 1;
                        const qDecs = Number.isFinite(res.qtyDecimals) ? res.qtyDecimals : (res.isFractional ? 3 : 0);
                        const quantizeQ = (v) => Number((Math.floor((Math.max(0, v) + 1e-12) / qStep) * qStep).toFixed(qDecs));
                        const rWeights = TRANCHE_RATIO_MAP[trancheRatioKey] || [0.5, 0.3, 0.2];
                        let q1 = quantizeQ(res.qty * rWeights[0]);
                        if (q1 <= 0 && res.qty >= qStep) q1 = qStep;
                        let q2 = quantizeQ(res.qty * rWeights[1]);
                        let q3 = Number(Math.max(0, res.qty - q1 - q2).toFixed(qDecs));
                        if (q1 + q2 > res.qty + 1e-12) { q2 = Number(Math.max(0, res.qty - q1).toFixed(qDecs)); q3 = 0; }
                        const totQ = Number((q1 + q2 + q3).toFixed(qDecs));
                        const blendedAvg = totQ > 0 ? ((e1 * q1 + e2 * q2 + e3 * q3) / totQ) : entryVal;
                        const blendedRiskUnit = Math.abs(blendedAvg - stopVal);
                        // [v135 P1-09] Include fees consistently in 3-tranche blended risk & R:R when includeFees is active
                        const customFeePctVal = parseFloat(params.customFeePct);
                        const customFeeRt = (Number.isFinite(customFeePctVal) && customFeePctVal >= 0) ? (customFeePctVal / 100) : 0.001;
                        const krxFeePctParsed = parseFloat(params.krxFeePct);
                        const krxBuyRt = (Number.isFinite(krxFeePctParsed) && krxFeePctParsed >= 0 ? krxFeePctParsed : 0.015) / 100;
                        const krxSellRt = krxBuyRt + (params.krxIsEtf ? 0 : 0.0020);
                        const krxEntryRt = isLongDir ? krxBuyRt : krxSellRt;
                        const krxExitRt = isLongDir ? krxSellRt : krxBuyRt;
                        const calcBlendedRoundTripFee = (qUse, avgIn, pxOut) => {
                            if (!params.includeFees || !(qUse > 0)) return 0;
                            const inNotional = qUse * avgIn * res.multiplier;
                            if (currentAsset === 'krx') return (inNotional * krxEntryRt) + (qUse * pxOut * res.multiplier * krxExitRt);
                            if (currentAsset === 'futures') return qUse * 4.5;
                            if (currentAsset === 'us') return Math.max(1, inNotional * 0.0005);
                            // [v178 B-09] Upbit KRW spot 0.05% per leg fee on blended tranche ladder
                            if (currentAsset === 'crypto_krw') return (inNotional * 0.0005) + (qUse * pxOut * res.multiplier * 0.0005);
                            if (currentAsset === 'crypto') return inNotional * 0.0008;
                            if (currentAsset === 'custom') return inNotional * customFeeRt;
                            return 0;
                        };
                        const blendedStopFee = calcBlendedRoundTripFee(totQ, blendedAvg, stopVal);
                        const blendedRiskTotal = (blendedRiskUnit * totQ * res.multiplier) + blendedStopFee;
                        const singleRiskTotal = (params.includeFees && res.netLoss > 0) ? res.netLoss : (res.lossPerUnit * totQ);
                        const riskSavedPct = singleRiskTotal > 0 ? Math.max(0, ((singleRiskTotal - blendedRiskTotal) / singleRiskTotal) * 100) : 0;
                        const hasUserTarget = targetVal > 0 && ((isLongDir && targetVal > blendedAvg) || (!isLongDir && targetVal < blendedAvg));
                        const tp2Raw = hasUserTarget
                            ? targetVal
                            : formatAutoDecimals(isLongDir ? (blendedAvg + 3.0 * blendedRiskUnit) : (blendedAvg - 3.0 * blendedRiskUnit));
                        const tp2R = blendedRiskUnit > 0 ? Math.abs(tp2Raw - blendedAvg) / blendedRiskUnit : 0;
                        const tp1R = (hasUserTarget && tp2R > 0 && tp2R < 1.5) ? Math.min(1.5, tp2R * 0.6) : 1.5;
                        const tp1Px = formatAutoDecimals(isLongDir ? (blendedAvg + tp1R * blendedRiskUnit) : (blendedAvg - tp1R * blendedRiskUnit));
                        let netBlendedRR = 0.5 * tp1R + 0.5 * tp2R;
                        if (params.includeFees && blendedRiskTotal > 0) {
                            const halfQ = totQ * 0.5;
                            const tp1Gross = Math.abs(tp1Px - blendedAvg) * halfQ * res.multiplier;
                            const tp2Gross = Math.abs(tp2Raw - blendedAvg) * halfQ * res.multiplier;
                            const tp1Fee = currentAsset === 'us'
                                ? (Math.max(1, totQ * blendedAvg * res.multiplier * 0.0005) * 0.5)
                                : calcBlendedRoundTripFee(halfQ, blendedAvg, tp1Px);
                            const tp2Fee = currentAsset === 'us'
                                ? (Math.max(1, totQ * blendedAvg * res.multiplier * 0.0005) * 0.5)
                                : calcBlendedRoundTripFee(halfQ, blendedAvg, tp2Raw);
                            netBlendedRR = ((tp1Gross - tp1Fee) + (tp2Gross - tp2Fee)) / blendedRiskTotal;
                        }
                        const fmtQ = (q) => q.toLocaleString('en-US', { maximumFractionDigits: qDecs });
                        const tp1RLbl = tp1R === 1.5 ? '1.5' : tp1R.toFixed(2);
                        const pDec = Number.isFinite(res.priceDecimals) ? res.priceDecimals : 2;
                        const fmtP = (v) => currentAsset === 'krx'
                            ? `${Math.round(v).toLocaleString()}원`
                            : (currentAsset === 'crypto_krw'
                                ? `${Number(v).toLocaleString('ko-KR', { minimumFractionDigits: pDec, maximumFractionDigits: pDec })}원`
                                : (currentAsset === 'custom'
                                    ? `${Number(v).toLocaleString('en-US', { minimumFractionDigits: Math.min(2, pDec), maximumFractionDigits: Math.max(2, pDec) })}pt`
                                    : `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: Math.min(2, pDec), maximumFractionDigits: Math.max(2, pDec) })}`));
                        return `
                            <details id="tw-tranche-ladder-box" class="tw-tranche-ladder-box" ${trancheLadderOpen ? 'open' : ''}>
                                <summary class="tw-tranche-summary">
                                    <span>🪜 3단계 분할 진입·익절 래더 (${trancheRatioKey}%)</span>
                                    <span class="tw-tranche-pill">평균단가 ${fmtP(blendedAvg)} · ${params.includeFees ? '세후 순' : '순'} R:R 1:${netBlendedRR.toFixed(2)}</span>
                                </summary>
                                <div class="tw-tranche-body">
                                    <div class="tw-tranche-ratio-bar">
                                        <span>분할 비율:</span>
                                        ${Object.keys(TRANCHE_RATIO_MAP).map(rk => `<button type="button" class="tw-tranche-ratio-btn${rk === trancheRatioKey ? ' active' : ''}" data-tranche-ratio="${rk}">${rk}</button>`).join('')}
                                    </div>
                                    <div class="tw-tranche-grid">
                                        <div class="tw-tranche-step">
                                            <span class="t-lbl">1차 진입 (${Math.round(rWeights[0] * 100)}%)</span>
                                            <strong class="t-px">${fmtP(e1)}</strong>
                                            <span class="t-qty">${fmtQ(q1)} ${escTwHtml(res.unitName)}</span>
                                        </div>
                                        <div class="tw-tranche-step">
                                            <span class="t-lbl">2차 눌림 (${Math.round(rWeights[1] * 100)}%)</span>
                                            <strong class="t-px">${fmtP(e2)}</strong>
                                            <span class="t-qty">${fmtQ(q2)} ${escTwHtml(res.unitName)}</span>
                                        </div>
                                        <div class="tw-tranche-step">
                                            <span class="t-lbl">3차 방어 (${Math.round(rWeights[2] * 100)}%)</span>
                                            <strong class="t-px">${fmtP(e3)}</strong>
                                            <span class="t-qty">${fmtQ(q3)} ${escTwHtml(res.unitName)}</span>
                                        </div>
                                    </div>
                                    <div class="tw-tranche-meta">
                                        <div><span>분할 평균 진입가 (Blended Avg)</span><strong>${fmtP(blendedAvg)}</strong></div>
                                        <div><span>분할 완료 시 실손실 (${params.includeFees ? '수수료·세금 포함' : '손절가 기준'})</span><strong class="neg">-${formatAssetVal(blendedRiskTotal, currentAsset)} <small>(단일 대비 -${riskSavedPct.toFixed(0)}% 절감)</small></strong></div>
                                        <div><span>TP1 (+${tp1RLbl}R · 50% 익절 후 본절 스탑)</span><strong class="pos">${fmtP(tp1Px)} → 잔여 50% 스탑 ${fmtP(blendedAvg)} (무위험 0R)</strong></div>
                                        <div><span>TP2 최종 목표 &amp; ${params.includeFees ? '세후 순' : '순'} 블렌디드 R:R</span><strong class="pos">${fmtP(tp2Raw)} (순 1 : ${netBlendedRR.toFixed(2)})</strong></div>
                                    </div>
                                </div>
                            </details>
                        `;
                    })()}
                `;

                const ladderEl = resultBox.querySelector('#tw-tranche-ladder-box');
                if (ladderEl) {
                    ladderEl.addEventListener('toggle', () => { trancheLadderOpen = !!ladderEl.open; });
                }
                resultBox.querySelectorAll('[data-tranche-ratio]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const rk = btn.getAttribute('data-tranche-ratio');
                        if (rk && TRANCHE_RATIO_MAP[rk]) {
                            trancheRatioKey = rk;
                            trancheLadderOpen = true;
                            recalc();
                        }
                    });
                });

                // 틸트·가드레일 0.5R 자동 적용 버튼 바인딩
                resultBox.querySelectorAll('#btn-apply-tilt-half-r, #btn-guardrail-half-r').forEach((halfBtn) => {
                    halfBtn.addEventListener('click', () => {
                        const halfR = halfBtn.getAttribute('data-half-r') || '0.5';
                        riskMode = 'percent';
                        btnPct.classList.add('active');
                        btnFixed.classList.remove('active');
                        riskUnit.textContent = "%";
                        riskValInput.value = halfR;
                        container.querySelectorAll('.tw-risk-pill').forEach(p => {
                            p.classList.toggle('active', p.getAttribute('data-val') === String(halfR));
                        });
                        recalc();
                    });
                });

                // 시나리오 연계 버튼 클릭 이벤트 (B-04: 깔끔한 stockCode & stockName 유지, '(US)' 접미사 오염 차단)
                // [v162 U-08 / v163 RSK-01] GARCH(1,1) 1.5σ / 2.0σ Auto-Stop & High-Vol 1R Auto-Scale (exact IDs, KRX tick & non-increasing 1R)
                const applyGarchStopValue = (mult, sigPct) => {
                    const entryEl = container.querySelector('#calc-entry-price');
                    const stopEl = container.querySelector('#calc-stop-loss');
                    const entryPx = parseFloat(entryEl && entryEl.value);
                    if (!(entryPx > 0) || !(sigPct > 0) || !stopEl) return null;
                    const isShortDir = res.direction === 'Short';
                    const rawStop = isShortDir
                        ? entryPx * (1 + (sigPct * mult) / 100)
                        : entryPx * (1 - (sigPct * mult) / 100);
                    let finalStop;
                    if (currentAsset === 'crypto_krw' || (isHandoffActive && String(selectedStockCode || initialParams.symbol || '').toUpperCase().startsWith('KRW-'))) {
                        // [v176 D-02] Official Upbit KRW tick grid with boundary re-check
                        finalStop = snapUpbitKrwPrice(rawStop, isShortDir ? 'ceil' : 'floor');
                    } else if (currentAsset === 'krx') {
                        const p = Math.max(1, rawStop);
                        const isEtf = !!(params && params.krxIsEtf);
                        const tick = isEtf
                            ? (p < 2000 ? 1 : 5)
                            : (p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000);
                        finalStop = Math.max(tick, (isShortDir ? Math.ceil(p / tick) : Math.floor(p / tick)) * tick);
                    } else {
                        const activeTick = (typeof getActiveTickSize === 'function' ? Number(getActiveTickSize(rawStop)) : 0) || (rawStop < 1 ? 0.0001 : 0.01);
                        const tickDec = (typeof getTickDecimals === 'function' ? getTickDecimals(activeTick) : (rawStop < 1 ? 4 : 2));
                        const snapped = (isShortDir ? Math.ceil(rawStop / activeTick) : Math.floor(rawStop / activeTick)) * activeTick;
                        finalStop = Number(Math.max(activeTick, snapped).toFixed(Math.min(8, Math.max(0, tickDec))));
                    }
                    stopEl.value = String(finalStop);
                    return stopEl;
                };
                const applyGarchScaleRValue = (annVol) => {
                    const riskEl = container.querySelector('#calc-risk-val');
                    if (!riskEl) return null;
                    const curR = parseFloat(riskEl.value);
                    if (!(curR > 0)) return null;
                    const factor = annVol > 25 ? Math.max(0.35, Math.min(0.85, 25 / annVol)) : 0.75;
                    const scaled = curR * factor;
                    // [v165 P1-03] Real key on params is riskMode ('percent' | 'fixed'), NOT riskType
                    const isPctMode = (params && params.riskMode === 'percent');
                    const nextR = isPctMode
                        ? Math.min(curR, Math.max(0.05, Number(scaled.toFixed(2))))
                        : Math.min(curR, Math.max(1, Math.round(scaled)));
                    riskEl.value = String(nextR);
                    container.querySelectorAll('.tw-risk-pill').forEach(p => {
                        p.classList.toggle('active', Number(p.dataset.val) === nextR);
                    });
                    return riskEl;
                };
                resultBox.querySelectorAll('[data-garch-stop]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const stopEl = applyGarchStopValue(Number(btn.getAttribute('data-garch-stop') || 1.5), Number(btn.getAttribute('data-garch-sigma') || 0));
                        if (stopEl) stopEl.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                });
                const scaleRBtn = resultBox.querySelector('[data-garch-scale-r]');
                if (scaleRBtn) {
                    scaleRBtn.addEventListener('click', () => {
                        const riskEl = applyGarchScaleRValue(Number(scaleRBtn.getAttribute('data-garch-scale-r') || 30));
                        if (riskEl) riskEl.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                }

                // [v167 P2-04] Single-pass 1.5sigma + 1R apply (avoids detached DOM re-click & double recalc)
                const comboBtn = resultBox.querySelector('[data-garch-combo]');
                if (comboBtn) {
                    comboBtn.addEventListener('click', () => {
                        const stop15 = resultBox.querySelector('[data-garch-stop="1.5"]');
                        const scale1R = resultBox.querySelector('[data-garch-scale-r]');
                        let triggerEl = null;
                        if (stop15) triggerEl = applyGarchStopValue(1.5, Number(stop15.getAttribute('data-garch-sigma') || 0)) || triggerEl;
                        if (scale1R) triggerEl = applyGarchScaleRValue(Number(scale1R.getAttribute('data-garch-scale-r') || 30)) || triggerEl;
                        if (triggerEl) triggerEl.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                }
                const copyTicketBtn = resultBox.querySelector('#btn-copy-order-ticket');
                if (copyTicketBtn) {
                    copyTicketBtn.addEventListener('click', async () => {
                        const nameEl = container.querySelector('#calc-item-name');
                        const nm = String((nameEl && nameEl.value) || displayName || selectedStockCode || currentAsset.toUpperCase()).trim();
                        const ep = parseFloat(String(entryInput.value || '').replace(/,/g, '')) || 0;
                        const sp = parseFloat(String(stopInput.value || '').replace(/,/g, '')) || 0;
                        const tp = parseFloat(String(targetInput.value || '').replace(/,/g, '')) || 0;
                        const fmtPx = (v) => formatAssetVal(v, currentAsset, Number.isFinite(res.priceDecimals) ? res.priceDecimals : null);
                        const riskVal = (params.includeFees && Number.isFinite(res.netLoss) && res.netLoss > 0)
                            ? res.netLoss
                            : (Number.isFinite(res.allowedRisk) ? res.allowedRisk : (Number.isFinite(res.netLoss) ? res.netLoss : 0));
                        const rrVal = (params.includeFees && Number.isFinite(res.netRrRatio) && res.netRrRatio > 0)
                            ? res.netRrRatio
                            : (Number.isFinite(res.rrRatio) ? res.rrRatio : (Number.isFinite(res.rewardRiskRatio) ? res.rewardRiskRatio : 0));
                        const dirTxt = res.direction === 'Short' ? '숏(매도)' : '롱(매수)';
                        const tickStop = Number.isFinite(res.stopTicks) ? ` (${res.stopTicks}틱)` : '';
                        const ticket = [
                            `[DAJAVATA 주문 티켓 · ${dirTxt}]`,
                            `종목: ${nm}${selectedStockCode ? ` (${selectedStockCode})` : ''}`,
                            `진입가: ${fmtPx(ep)} | 손절가(SL): ${fmtPx(sp)}${tickStop} | 목표가(TP): ${tp > 0 ? fmtPx(tp) : '-'}`,
                            `1R 권장수량: ${res.qty.toLocaleString('en-US', { maximumFractionDigits: Number.isFinite(res.qtyDecimals) ? res.qtyDecimals : 0 })} ${res.unitName || '주'} (허용리스크 ${fmtPx(riskVal)} / 기대손익비 ${rrVal > 0 ? rrVal.toFixed(2) + 'R' : '-'})`
                        ].join('\n');
                        let copiedOk = false;
                        try {
                            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                                await navigator.clipboard.writeText(ticket);
                                copiedOk = true;
                            }
                        } catch (err) {}
                        if (!copiedOk) {
                            try {
                                const ta = document.createElement('textarea');
                                ta.value = ticket;
                                ta.setAttribute('readonly', '');
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                copiedOk = document.execCommand('copy');
                                ta.remove();
                            } catch (err2) {}
                        }
                        window.__dajavataLastOrderTicket = ticket;
                        copyTicketBtn.textContent = copiedOk ? '✅ 티켓 복사됨' : '📋 티켓 준비됨';
                        setTimeout(() => { if (copyTicketBtn) copyTicketBtn.textContent = '📋 주문 티켓 복사'; }, 2000);
                    });
                }
                const wlRegBtn = resultBox.querySelector('#calc-add-watchlist-tpsl');
                if (wlRegBtn) {
                    wlRegBtn.addEventListener('click', () => {
                        const rawItemName = (container.querySelector('#calc-item-name')?.value || '').trim();
                        let cleanName = rawItemName || displayName;
                        let cleanCode = selectedStockCode;
                        if (currentAsset === 'crypto_krw') {
                            const pickSel = container.querySelector('#calc-crypto-krw-pick');
                            if (!cleanCode && pickSel && pickSel.value) cleanCode = String(pickSel.value).trim().toUpperCase();
                            if (!cleanCode) cleanCode = 'KRW-BTC';
                            if (!cleanName || cleanName === displayName) {
                                const opt = pickSel && pickSel.selectedOptions && pickSel.selectedOptions[0];
                                cleanName = (opt && opt.dataset && opt.dataset.name) || cleanCode;
                            }
                        } else if (currentAsset === 'us') {
                            cleanName = rawItemName || 'NVDA';
                            if (!cleanCode && /^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(cleanName)) cleanCode = cleanName.toUpperCase();
                        } else if (currentAsset === 'krx' && !cleanCode && rawItemName) {
                            const hitKr = (window.allStocks || []).find(s => s && (s.name === rawItemName || String(s.code || '').toUpperCase() === rawItemName.toUpperCase()));
                            if (hitKr) { cleanCode = String(hitKr.code).toUpperCase(); cleanName = hitKr.name; }
                        }
                        if (!cleanCode) {
                            showTraderToast('⚠️ 종목 코드(예: 005930, NVDA, KRW-BTC)를 먼저 선택하거나 입력해 주세요.');
                            return;
                        }
                        try {
                            const WL_KEY = 'dajavata_watchlist_v1';
                            const curList = JSON.parse(localStorage.getItem(WL_KEY) || '[]');
                            const list = Array.isArray(curList) ? curList : [];
                            const normCode = String(cleanCode).trim().toUpperCase();
                            const idx = list.findIndex(x => x && String(x.code || '').trim().toUpperCase() === normCode);
                            const payload = {
                                code: normCode,
                                name: cleanName || normCode,
                                avgPrice: Number(entryVal) || 0,
                                qty: Number(res.qty) || 0,
                                stopPrice: Number(stopVal) || 0,
                                targetPrice: Number(targetVal) || 0,
                                direction: res.direction === 'Short' ? 'Short' : 'Long',
                                lastPrice: Number(entryVal) || 0,
                                memo: `[계산기 1R] ${res.direction} · ${res.qty}${res.unitName || ''}`,
                                updatedAt: Date.now()
                            };
                            if (idx >= 0) {
                                list[idx] = Object.assign({}, list[idx], payload);
                            } else {
                                list.unshift(Object.assign({ addedAt: Date.now() }, payload));
                            }
                            localStorage.setItem(WL_KEY, JSON.stringify(list));
                            window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { code: normCode, source: 'risk-calc' } }));
                            if (window.DajavataPro && typeof window.DajavataPro.refreshWatchlist === 'function') {
                                window.DajavataPro.refreshWatchlist(false);
                            }
                            wlRegBtn.textContent = '✅ 워치리스트 등록됨';
                            setTimeout(() => { if (wlRegBtn) wlRegBtn.textContent = '⭐ 워치리스트 TP/SL 등록'; }, 2200);
                            showTraderToast(`⭐ [${cleanName || normCode}] 워치리스트 TP/SL 실시간 감시 등록 완료!`);
                        } catch (e) {
                            showTraderToast('⚠️ 워치리스트 저장 중 오류가 발생했습니다.');
                        }
                    });
                }
                resultBox.querySelectorAll('[data-tw-heat-calc]').forEach(hbBtn => {
                    hbBtn.addEventListener('click', () => {
                        const cd = hbBtn.getAttribute('data-tw-heat-calc') || '';
                        const nm = hbBtn.getAttribute('data-tw-heat-name') || cd;
                        const px = Number(hbBtn.getAttribute('data-tw-heat-px') || 0);
                        const at = hbBtn.getAttribute('data-tw-heat-asset') || 'krx';
                        const rnd = (v) => (typeof window.dajavataRoundAssetPrice === 'function'
                            ? window.dajavataRoundAssetPrice(v, { code: cd, isUs: at === 'us', isCryptoKrw: at === 'crypto_krw' }) : v);
                        window.TraderRoom.navigate('trader-calc', {
                            isExternalHandoff: true,
                            assetType: at,
                            code: cd,
                            symbol: cd,
                            stockName: nm,
                            entryPrice: px > 0 ? rnd(px) : undefined,
                            stopPrice: px > 0 ? rnd(px * 0.95) : undefined,
                            targetPrice: px > 0 ? rnd(px * 1.10) : undefined
                        });
                    });
                });
                const applyBtn = resultBox.querySelector('#btn-apply-to-plan');
                if (applyBtn) {
                    applyBtn.addEventListener('click', () => {
                        const rawItemName = (container.querySelector('#calc-item-name')?.value || '').trim();
                        let cleanName = rawItemName || displayName;
                        let cleanCode = selectedStockCode;
                        if (currentAsset === 'us') {
                            cleanName = rawItemName || 'NVDA';
                            if (!cleanCode && /^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(cleanName)) cleanCode = cleanName.toUpperCase();
                        } else if (currentAsset === 'futures') {
                            const fSym = container.querySelector('#calc-futures-symbol')?.value || 'NQ';
                            cleanCode = fSym;
                            cleanName = FUTURES_SPECS[fSym]?.name || fSym;
                        } else if (currentAsset === 'crypto_krw') {
                            const pickC = container.querySelector('#calc-crypto-krw-pick')?.value || '';
                            if (!cleanCode && pickC) cleanCode = String(pickC).trim().toUpperCase();
                            if (!cleanCode && rawItemName) {
                                const mSym = rawItemName.toUpperCase().match(/(?:KRW-)?([A-Z0-9]{2,10})/);
                                if (mSym) cleanCode = `KRW-${mSym[1]}`;
                            }
                            if (!cleanCode) cleanCode = 'KRW-BTC';
                            if (!cleanName) cleanName = cleanCode;
                        } else if (currentAsset === 'crypto') {
                            const cSym = container.querySelector('#calc-crypto-symbol')?.value || 'BTCUSDT';
                            cleanCode = cSym;
                            cleanName = cSym;
                        } else if (currentAsset === 'custom') {
                            cleanName = (container.querySelector('#calc-custom-name')?.value || '').trim() || 'Custom Asset';
                            cleanCode = cleanName.slice(0, 12).toUpperCase();
                        } else if (currentAsset === 'krx' && !cleanCode && rawItemName) {
                            const hitKr = (window.allStocks || []).find(s => s.name === rawItemName || s.code === rawItemName);
                            if (hitKr) { cleanCode = hitKr.code; cleanName = hitKr.name; }
                        }
                        const resolvedMarket = currentAsset === 'krx'
                            ? (container.querySelector('#calc-market')?.value || 'KOSDAQ')
                            : (currentAsset === 'crypto_krw' ? 'Upbit KRW'
                                : (currentAsset === 'futures' ? 'CME Futures'
                                    : (currentAsset === 'us' ? 'US Equity'
                                        : (currentAsset === 'custom' ? 'Custom' : 'Crypto'))));
                        window.TraderRoom.navigate('trader-plan', {
                            action: 'newFromCalc',
                            calcData: {
                                assetType: currentAsset,
                                stockName: cleanName,
                                stockCode: cleanCode,
                                market: resolvedMarket,
                                direction: res.direction,
                                entryPrice: parseFloat(entryInput.value),
                                stopLoss: parseFloat(stopInput.value),
                                targetPrice: parseFloat(targetInput.value) || 0,
                                shares: res.qty,
                                unitName: res.unitName,
                                pointValue: res.multiplier || 1,
                                capital: parseFloat(capitalInput.value),
                                riskAmount: res.allowedRisk,
                                totalAmount: res.notionalValue,
                                portfolioPercent: res.portfolioPercent,
                                rrRatio: res.rrRatio
                            }
                        });
                    });
                }
            };

            // [v153 U-09 / v216 TR1] 국내 ETF 종목명 입력 시 2026 증권거래세 0.00%(ETF) 자동 감지 (동적 필드 위임)
            const etfNameRe = /(?:^|\s)(?:KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|PLUS|ARIRANG|TIMEFOLIO|KOSEF|TREX|WOORI|BNK|FOCUS|HK|ETF)\b|ETF$/i;
            const _autoDetectEtfDelegated = (ev) => {
                if (currentAsset !== 'krx') return;
                if (!ev || !ev.target || ev.target.id !== 'calc-item-name') return;
                const _etfTaxEl = container.querySelector('#calc-krx-tax-mode');
                const nm = String(ev.target.value || '').trim();
                if (_etfTaxEl && nm && etfNameRe.test(nm) && _etfTaxEl.value !== 'etf') {
                    _etfTaxEl.value = 'etf';
                    recalc();
                }
            };
            if (dynamicFields) {
                dynamicFields.addEventListener('change', _autoDetectEtfDelegated);
                dynamicFields.addEventListener('focusout', _autoDetectEtfDelegated);
            }
            // 입력 변경 시 실시간 재계산 이벤트 연결
            [capitalInput, riskValInput, entryInput, targetInput].forEach(inp => {
                inp.addEventListener('input', recalc);
            });
            // 손절가 직접 타이핑 시에만 방향 자동 감지 허용
            stopInput.addEventListener('input', () => {
                isTypingStopInput = true;
                recalc();
                isTypingStopInput = false;
            });
            feeCheck.addEventListener('change', recalc);

            // 동적 필드 영역 이벤트 위임 (종목명 입력, 시장 선택 등 즉각 재계산 반영)
            if (dynamicFields) {
                dynamicFields.addEventListener('input', recalc);
                dynamicFields.addEventListener('change', recalc);
            }

            // AI 차트 스캐너 또는 장전 레짐 플레이북에서 전달된 리스크/타점 파라미터 우선 주입
            const effectiveInitRisk = initialParams.regimeRiskAppliedPct || (initialParams.riskValue !== '' && Number(initialParams.riskValue) > 0 ? Number(initialParams.riskValue) : null);
            if (effectiveInitRisk && effectiveInitRisk > 0) {
                riskMode = 'percent';
                riskValInput.value = String(effectiveInitRisk);
                container.querySelectorAll('.tw-risk-pill').forEach(p => {
                    p.classList.toggle('active', Math.abs(Number(p.getAttribute('data-val')) - effectiveInitRisk) < 1e-6);
                });
            }
            if (initialParams.entryPrice !== '' && initialParams.entryPrice !== undefined) entryInput.value = initialParams.entryPrice;
            else entryInput.value = "";
            if (initialParams.stopPrice !== '' && initialParams.stopPrice !== undefined) stopInput.value = initialParams.stopPrice;
            else stopInput.value = "";
            if (initialParams.targetPrice !== '' && initialParams.targetPrice !== undefined) targetInput.value = initialParams.targetPrice;
            else targetInput.value = "";

            // 초기 렌더링 (외부 파라미터가 있거나 외부 전송 실패 시 예시 가격 강제 주입 방지)
            const hasExternalPrices = !!initialParams.hasValidExternalPrices;
            renderDynamicFields(currentAsset, !hasExternalPrices && !initialParams.isExternalHandoff);

            const itemNameInput = container.querySelector('#calc-item-name');
            if (passedName) {
                if (itemNameInput) itemNameInput.value = passedName;
            } else {
                if (itemNameInput && !hasExternalPrices) itemNameInput.value = "";
            }

            if (passedMarket) {
                const marketSelect = container.querySelector('#calc-market');
                if (marketSelect) {
                    if (passedMarket.includes('KOSPI')) marketSelect.value = 'KOSPI';
                    else if (passedMarket.includes('KOSDAQ')) marketSelect.value = 'KOSDAQ';
                    else if (passedMarket.includes('NYSE')) marketSelect.value = 'NYSE';
                    else if (passedMarket.includes('NASDAQ')) marketSelect.value = 'NASDAQ';
                    else if (passedMarket.includes('ETF')) marketSelect.value = 'ETF';
                }
            }
            recalc();

            // [H-11 & U-01] URL 직접 진입(?view=trader&tab=trader-calc) 시에도 실제 환율 캐시 비동기 자동 수화
            hydrateFxRateAsync((meta) => {
                refreshRiskProfileFxBadges(container, meta);
                if (container && container.isConnected && container.querySelector('#calc-result-box')) {
                    recalc();
                }
            });

            // [v122 IMP-8] 리스크 계산기 -> 1클릭 AI 차트 스캐너 열기
            const openChartBtn = container.querySelector('#btn-calc-open-chart');
            if (openChartBtn) {
                openChartBtn.addEventListener('click', () => {
                    const rawName = String(container.querySelector('#calc-item-name')?.value || '').trim();
                    let targetCode = String(selectedStockCode || '').trim().toUpperCase();
                    let targetName = rawName || targetCode;
                    const scannerSt = typeof window.ChartScanner?.getState === 'function' ? window.ChartScanner.getState() : null;
                    const pool = [
                        ...(Array.isArray(window.allStocks) ? window.allStocks : []),
                        ...(Array.isArray(window.OVERSEAS_STOCKS) ? window.OVERSEAS_STOCKS : []),
                        ...(Array.isArray(scannerSt?.overseasUniverse) ? scannerSt.overseasUniverse : [])
                    ];
                    if (!targetCode && rawName) {
                        const q = rawName.toLowerCase();
                        const exact = pool.find(s => String(s.code || '').toLowerCase() === q || String(s.name || '').toLowerCase() === q);
                        const partial = exact || pool.find(s => String(s.name || '').toLowerCase().includes(q));
                        if (partial && partial.code) {
                            targetCode = String(partial.code).trim().toUpperCase();
                            targetName = partial.name || rawName;
                        } else if (/^(\d{6}|[0-9][0-9A-Za-z]{5}|[A-Za-z][A-Za-z0-9.\-]{0,9})$/.test(rawName)) {
                            targetCode = rawName.toUpperCase();
                        }
                    }
                    if (!targetCode) {
                        alert('차트로 열 국내 종목명/코드 또는 미국 티커를 먼저 입력·선택해 주세요.');
                        return;
                    }
                    if (typeof window.openInDajavataScanner === 'function') {
                        window.openInDajavataScanner(targetCode, targetName);
                    }
                });
            }

            // 초기화 버튼 이벤트 ([v150 P1-11] selectedStockCode 초기화 포함)
            const resetBtn = container.querySelector('#btn-reset-calc');
            if (resetBtn) {
                resetBtn.addEventListener('click', () => {
                    selectedStockCode = '';
                    isHandoffActive = false;
                    passedName = '';
                    passedMarket = '';
                    initialParams = {};
                    const itemName = container.querySelector('#calc-item-name');
                    if (itemName) itemName.value = "";
                    entryInput.value = "";
                    stopInput.value = "";
                    targetInput.value = "";
                    const dropdown = container.querySelector('#calc-stock-autocomplete');
                    if (dropdown) dropdown.style.display = 'none';
                    const hb = container.querySelector('#tw-calc-handoff-banner');
                    if (hb) hb.remove();
                    recalc();
                });
            }
        },

        // 3. 매매 시나리오 (Trade Plan View)
        renderPlan(container, options = {}) {
            const db = Storage.load();
            const plans = db.plans || [];

            // 작성 모달/화면 토글
            if (options.action === 'new' || options.action === 'newFromCalc') {
                this.renderPlanEditor(container, options.calcData || null);
                return;
            }

            if (options.viewPlanId) {
                const target = plans.find(p => p.id === options.viewPlanId);
                if (target) {
                    this.renderPlanDetail(container, target);
                    return;
                }
            }

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-notepad"></i> TRADE PLAN</div>
                        <h2 class="tw-calc-h2">매매 시나리오 수립</h2>
                        <p class="tw-desc">"시나리오와 무효화(손절) 기준을 정하고, 실행 전 계획을 먼저 잠그세요."</p>
                    </div>
                    <div class="tw-header-right">
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-create-plan">
                            <i class="ph ph-plus-circle"></i> + 새 매매 시나리오
                        </button>
                    </div>
                </div>

                <div class="tw-section-card">
                    <div class="tw-section-title">
                        <h3><i class="ph ph-list-dashes"></i> 작성된 매매 시나리오 목록 (${plans.length}건)</h3>
                    </div>

                    ${plans.length === 0 ? `
                        <div class="tw-empty-box">
                            <i class="ph ph-notepad"></i>
                            아직 작성된 매매 시나리오가 없습니다.<br>
                            우측 상단의 [+ 새 매매 시나리오] 버튼을 눌러 첫 계획을 작성해보세요.
                        </div>
                    ` : `
                        <div class="tw-table-wrap"><table class="tw-table">
                            <thead>
                                <tr>
                                    <th>종목명</th>
                                    <th>시장</th>
                                    <th>셋업 전략</th>
                                    <th>포지션</th>
                                    <th>목표 손익비</th>
                                    <th>버전</th>
                                    <th>상태</th>
                                    <th>관리</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${plans.map(p => `
                                    <tr>
                                        <td>
                                            <strong style="color:#fff;">${escHtml(p.stockName)}</strong>
                                            <div style="font-size:11px; color:var(--text-muted);">${escHtml(p.stockCode || '')}</div>
                                        </td>
                                        <td>${escHtml(p.market || '국내주식')}</td>
                                        <td>${escHtml(p.setup || '-')}</td>
                                        <td><span class="tw-badge ${(p.direction || 'Long') === 'Short' ? 'tw-badge-short' : 'tw-badge-long'}">${escHtml(p.direction || 'Long')}</span></td>
                                        <td><strong class="pos">1 : ${p.riskCalc ? formatNumber(p.riskCalc.rrRatio, 1) : '-'}</strong></td>
                                        <td><span style="font-size:12px; color:var(--text-muted);">${p.version || 'v1'}</span></td>
                                        <td>
                                            <select class="plan-status-select tw-input-wrapper" data-id="${p.id}" style="padding:4px 8px; font-size:12px; width:auto; display:inline-block;">
                                                <option value="초안" ${p.status === '초안' ? 'selected' : ''}>초안</option>
                                                <option value="진행중" ${p.status === '진행중' ? 'selected' : ''}>진행중</option>
                                                <option value="완료" ${p.status === '완료' ? 'selected' : ''}>완료</option>
                                                <option value="취소" ${p.status === '취소' ? 'selected' : ''}>취소</option>
                                            </select>
                                        </td>
                                        <td>
                                            <button class="tw-btn tw-btn-secondary tw-btn-sm btn-view-plan" data-id="${p.id}">상세보기</button>
                                            <button class="tw-btn tw-btn-danger tw-btn-sm btn-del-plan" data-id="${p.id}"><i class="ph ph-trash"></i></button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table></div>
                    `}
                </div>
            `;

            // 이벤트 바인딩
            const createBtn = container.querySelector('#btn-create-plan');
            if (createBtn) {
                createBtn.addEventListener('click', () => {
                    this.renderPlanEditor(container);
                });
            }

            container.querySelectorAll('.btn-view-plan').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const target = plans.find(p => p.id === id);
                    if (target) this.renderPlanDetail(container, target);
                });
            });

            container.querySelectorAll('.btn-del-plan').forEach(btn => {
                btn.addEventListener('click', () => {
                    if (confirm("이 매매 시나리오를 삭제하시겠습니까?")) {
                        const id = btn.getAttribute('data-id');
                        const updated = Storage.load();
                        updated.plans = (updated.plans || []).filter(p => p.id !== id);
                        Storage.save(updated);
                        this.renderPlan(container);
                    }
                });
            });

            container.querySelectorAll('.plan-status-select').forEach(sel => {
                sel.addEventListener('change', () => {
                    const id = sel.getAttribute('data-id');
                    const updated = Storage.load();
                    const target = (updated.plans || []).find(p => p.id === id);
                    if (target) {
                        target.status = sel.value;
                        Storage.save(updated);
                    }
                });
            });
        },

        // 시나리오 작성기 (3단계 프로세스)
        renderPlanEditor(container, calcData = null) {
            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-arrow-left"></i> <a href="#" id="link-back-plans" style="color:inherit; text-decoration:none;">시나리오 목록으로</a></div>
                        <h2 class="tw-calc-h2">새 매매 시나리오 수립</h2>
                        <p class="tw-desc">"감정을 배제하고 진입 조건과 무효화 기준을 먼저 문서화하세요."</p>
                    </div>
                </div>

                <div class="tw-section-card">
                    <div class="tw-tab-nav" id="editor-tab-nav">
                        <div class="tw-tab-item active" data-tab="tab-plan-info">01. 시나리오 및 조건</div>
                        <div class="tw-tab-item" data-tab="tab-plan-risk">02. 리스크 & 비중 요약</div>
                        <div class="tw-tab-item" data-tab="tab-plan-lock">03. 원칙 체크 및 시나리오 잠금</div>
                    </div>

                    <!-- 탭 1: 시나리오 조건 -->
                    <div class="editor-tab-content" id="tab-plan-info">
                        <div class="tw-input-grid-3">
                            <div class="tw-form-group">
                                <label>시장 구분</label>
                                <div class="tw-input-wrapper">
                                    <select id="plan-market">
                                        <option value="KOSPI" ${calcData && calcData.market === 'KOSPI' ? 'selected' : ''}>코스피 (KOSPI)</option>
                                        <option value="KOSDAQ" ${calcData && calcData.market === 'KOSDAQ' ? 'selected' : ''}>코스닥 (KOSDAQ)</option>
                                        <option value="US Equity" ${calcData && (calcData.market === 'US Equity' || calcData.market === 'NASDAQ' || calcData.market === 'NYSE') ? 'selected' : ''}>미국 주식 (US Equity)</option>
                                        <option value="CME Futures" ${calcData && calcData.market === 'CME Futures' ? 'selected' : ''}>해외선물 (CME Futures)</option>
                                        <option value="Upbit KRW" ${calcData && (calcData.market === 'Upbit KRW' || calcData.market === 'UPBIT KRW') ? 'selected' : ''}>업비트 원화 코인 (Upbit KRW)</option>
                                        <option value="Crypto" ${calcData && calcData.market === 'Crypto' ? 'selected' : ''}>가상자산 (Crypto)</option>
                                        <option value="Custom" ${calcData && calcData.market === 'Custom' ? 'selected' : ''}>사용자 정의 (Custom)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group" style="position:relative;">
                                <label>종목명 / 상품명 <span class="req">*</span></label>
                                <div class="tw-input-wrapper">
                                    <input type="text" id="plan-stock-name" value="${escHtml(calcData ? (calcData.stockName || '') : '')}" placeholder="예: 원익IPS, 삼성전자, NVDA" autocomplete="off">
                                </div>
                                <div id="plan-stock-autocomplete" class="tw-stock-autocomplete-dropdown" style="display:none;"></div>
                            </div>
                            <div class="tw-form-group">
                                <label>종목코드 / 티커 (워치리스트 연동용)</label>
                                <div class="tw-input-wrapper">
                                    <input type="text" id="plan-stock-code" value="${escHtml(calcData ? (calcData.stockCode || calcData.code || '') : '')}" placeholder="예: 240810, 005930, NVDA" autocomplete="off">
                                </div>
                            </div>
                        </div>

                        <div class="tw-input-grid-3">
                            <div class="tw-form-group">
                                <label>포지션 방향</label>
                                <div class="tw-input-wrapper">
                                    <select id="plan-direction">
                                        <option value="Long" ${calcData && calcData.direction === 'Long' ? 'selected' : ''}>🟢 LONG (매수)</option>
                                        <option value="Short" ${calcData && calcData.direction === 'Short' ? 'selected' : ''}>🔴 SHORT (매도)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>매매 타임프레임</label>
                                <div class="tw-input-wrapper">
                                    <select id="plan-timeframe">
                                        <option value="스윙 (1~2주)">스윙 (1~2주)</option>
                                        <option value="단기 데이트레이딩">단기 데이트레이딩</option>
                                        <option value="초단타 스캘핑">초단타 스캘핑</option>
                                        <option value="중장기 포지션">중장기 포지션</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>셋업 기법 모델</label>
                                <div class="tw-input-wrapper">
                                    <select id="plan-setup">
                                        <option value="눌림목 반등">눌림목 반등</option>
                                        <option value="신고가 돌파">신고가 돌파</option>
                                        <option value="박스권 하단 매수">박스권 하단 매수</option>
                                        <option value="유동성 소탕 (ICT Liquidity Sweep)">유동성 소탕 (Liquidity Sweep)</option>
                                        <option value="FVG 공정가치갭 반등">FVG (공정가치갭) 매매</option>
                                        <option value="거래대금 주도주 매매">거래대금 주도주 매매</option>
                                        <option value="52주 소외 테마 반등">52주 소외 테마 반등</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div class="tw-form-group">
                            <label>주요 가격대 (Key Level)</label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="plan-key-level" placeholder="예: 주요 지지/저항선, 전일 고점/저점">
                            </div>
                        </div>

                        <div class="tw-form-group">
                            <label>원칙 손절 기준 (무효화 조건) <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="plan-invalidation" value="${calcData && calcData.stopLoss ? calcData.stopLoss + ' 이탈 시 즉시 기계적 손절' : ''}" placeholder="어떤 조건이나 가격을 이탈하면 시나리오를 폐기하고 손절할 것인가?">
                            </div>
                        </div>

                        <div class="tw-form-group">
                            <label>진입 확정 타점 (트리거) <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="plan-trigger" placeholder="예: 5분봉 거래량 실린 변곡 캔들 마감 시">
                            </div>
                        </div>

                        <div class="tw-form-group">
                            <label>매매 근거 / Thesis</label>
                            <textarea class="tw-note-textarea" id="plan-thesis" placeholder="진입 배경, 섹터 수급 동향, 기대 상승 요인 등을 구체적으로 서술하세요..."></textarea>
                        </div>
                    </div>

                    <!-- 탭 2: 리스크 요약 -->
                    <div class="editor-tab-content" id="tab-plan-risk" style="display:none;">
                        <p style="font-size:13px; color:var(--text-muted); margin-bottom:16px;">
                            리스크 계산기에서 계산된 포지션 사이징 결과입니다. 필요 시 수치를 직접 조정할 수 있습니다.
                        </p>
                        <div class="tw-input-grid-3">
                            <div class="tw-form-group">
                                <label>진입 예정가</label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="plan-calc-entry" value="${calcData ? calcData.entryPrice : ''}" step="any">
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>원칙 손절가</label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="plan-calc-stop" value="${calcData ? calcData.stopLoss : ''}" step="any">
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>목표 익절가</label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="plan-calc-target" value="${calcData ? calcData.targetPrice : ''}" step="any">
                                </div>
                            </div>
                        </div>
                        <div class="tw-input-grid-2">
                            <div class="tw-form-group">
                                <label>추천 진입 수량 (${escTwHtml(calcData && calcData.unitName ? calcData.unitName : '주/계약')})</label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="plan-calc-shares" value="${calcData ? calcData.shares : ''}" step="any">
                                </div>
                            </div>
                            <div class="tw-form-group">
                                <label>목표 손익비 (RR)</label>
                                <div class="tw-input-wrapper">
                                    <input type="number" id="plan-calc-rr" step="0.1" value="${calcData ? formatNumber(calcData.rrRatio, 1) : '2.0'}">
                                    <input type="hidden" id="plan-calc-point-value" value="${calcData && calcData.pointValue ? calcData.pointValue : 1}">
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 탭 3: 시나리오 잠금 -->
                    <div class="editor-tab-content" id="tab-plan-lock" style="display:none;">
                        <div class="tw-alert-box tw-alert-warning" style="margin-bottom:20px;">
                            <div>
                                <strong>🔒 시나리오 불변성(Lock) 규칙</strong><br>
                                작성 완료 후 시나리오를 잠그면 원본 조건이 고정됩니다. 뇌동매매를 방지하기 위해 장중 임의 수정은 금지되며, 조건이 바뀌면 수정본(v2)을 생성해야 합니다.
                            </div>
                        </div>

                        <div class="tw-form-group">
                            <label>진입 전 필수 원칙 체크리스트</label>
                            <div style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:16px;">
                                <label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; cursor:pointer;">
                                    <input type="checkbox" id="chk-rule-1" checked>
                                    <span>상위 타임프레임(일봉/주봉) 추세와 순방향인가?</span>
                                </label>
                                <label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; cursor:pointer;">
                                    <input type="checkbox" id="chk-rule-2" checked>
                                    <span>손익비가 최소 1:2 이상 보장되는 자리인가?</span>
                                </label>
                                <label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; cursor:pointer;">
                                    <input type="checkbox" id="chk-rule-3" checked>
                                    <span>1회 거래 허용 손실(1R)을 초과하지 않는 비중인가?</span>
                                </label>
                                <label style="display:flex; align-items:center; gap:10px; cursor:pointer;">
                                    <input type="checkbox" id="chk-rule-4" checked>
                                    <span>충동이나 조급함이 아닌, 사전에 준비된 타점인가?</span>
                                </label>
                            </div>
                        </div>
                    </div>

                    <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:24px; padding-top:16px; border-top:1px solid rgba(255,255,255,0.08);">
                        <button class="tw-btn tw-btn-secondary" id="btn-cancel-editor">취소</button>
                        <button class="tw-btn tw-btn-primary" id="btn-save-plan">
                            <i class="ph ph-lock-key"></i> 계획 확정 및 잠금(Commit)
                        </button>
                    </div>
                </div>
            `;

            // 탭 전환
            const nav = container.querySelector('#editor-tab-nav');
            nav.querySelectorAll('.tw-tab-item').forEach(tab => {
                tab.addEventListener('click', () => {
                    nav.querySelectorAll('.tw-tab-item').forEach(t => t.classList.remove('active'));
                    tab.classList.add('active');
                    const targetId = tab.getAttribute('data-tab');
                    container.querySelectorAll('.editor-tab-content').forEach(c => c.style.display = 'none');
                    container.querySelector('#' + targetId).style.display = 'block';
                });
            });

            // 뒤로가기 & 취소
            const backBtn = container.querySelector('#link-back-plans');
            const cancelBtn = container.querySelector('#btn-cancel-editor');
            const goBack = () => this.renderPlan(container);
            if (backBtn) backBtn.addEventListener('click', (e) => { e.preventDefault(); goBack(); });
            if (cancelBtn) cancelBtn.addEventListener('click', goBack);

            // 시나리오 작성기 종목 자동완성 (종목코드/티커 자동 보존)
            const planNameInp = container.querySelector('#plan-stock-name');
            const planCodeInp = container.querySelector('#plan-stock-code');
            const planMarketSel = container.querySelector('#plan-market');
            const planAcBox = container.querySelector('#plan-stock-autocomplete');
            if (planNameInp && planAcBox) {
                let pTimer = null;
                const hidePlanAc = () => { planAcBox.style.display = 'none'; planAcBox.innerHTML = ''; };
                planNameInp.addEventListener('input', () => {
                    clearTimeout(pTimer);
                    const q = planNameInp.value.trim().toLowerCase();
                    if (!q) { hidePlanAc(); return; }
                    pTimer = setTimeout(() => {
                        const krPool = Array.isArray(window.allStocks) ? window.allStocks : [];
                        const krHits = krPool.filter(s =>
                            String(s.name || '').toLowerCase().includes(q) || String(s.code || '').toLowerCase().includes(q)
                        ).slice(0, 7).map(s => {
                            const liveBus = getLiveBusQuote(s.code);
                            const px = (liveBus && liveBus.price !== null) ? liveBus.price : Number(s.current_price || s.price || 0);
                            const chg = (liveBus && liveBus.chg !== null) ? liveBus.chg : (s.day1 !== undefined && s.day1 !== null ? Number(s.day1) : null);
                            return { code: String(s.code), name: String(s.name), market: resolveTraderKrMarket(s), price: px, chg, isOverseas: false };
                        });
                        const scannerState = typeof window.ChartScanner?.getState === 'function' ? window.ChartScanner.getState() : null;
                        const usPool = window.OVERSEAS_STOCKS || scannerState?.overseasUniverse || scannerState?.overseasStocks || [];
                        const usHits = usPool.filter(u =>
                            String(u.code || '').toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)
                        ).slice(0, 5).map(u => {
                            const codeUp = String(u.code).toUpperCase();
                            const liveBus = getLiveBusQuote(codeUp);
                            const px = (liveBus && liveBus.price !== null) ? liveBus.price : Number(u.price || u.current_price || 0);
                            const chg = (liveBus && liveBus.chg !== null) ? liveBus.chg : (u.changeRate !== undefined && u.changeRate !== null ? Number(u.changeRate) : (u.day1 !== undefined && u.day1 !== null ? Number(u.day1) : null));
                            return { code: codeUp, name: String(u.name || u.code), market: 'US Equity', price: px, chg, isOverseas: true };
                        });
                        const list = [...krHits, ...usHits].slice(0, 10);
                        if (!list.length) { hidePlanAc(); return; }
                        planAcBox.innerHTML = list.map((it, idx) => {
                            const pxHtml = it.price > 0
                                ? `<span class="tw-stock-autocomplete-price">${it.isOverseas ? `$${it.price.toLocaleString()}` : `${it.price.toLocaleString()}원`}</span>`
                                : '';
                            const chgHtml = (it.chg !== null && Number.isFinite(it.chg))
                                ? `<span class="tw-stock-autocomplete-chg ${it.chg >= 0 ? 'up' : 'down'}">${it.chg >= 0 ? '+' : ''}${it.chg.toFixed(2)}%</span>`
                                : '';
                            return `
                            <div class="tw-stock-autocomplete-item" data-pac-idx="${idx}">
                                <div class="tw-stock-autocomplete-left">
                                    <span class="tw-stock-autocomplete-name">${escTwHtml(it.name)}</span>
                                    <span class="tw-stock-autocomplete-code">${escTwHtml(it.code)}</span>
                                    <span class="tw-stock-autocomplete-badge">${escTwHtml(it.market)}</span>
                                </div>
                                <div class="tw-stock-autocomplete-right">
                                    ${pxHtml}${chgHtml}
                                </div>
                            </div>
                        `;
                        }).join('');
                        planAcBox.style.display = 'block';
                        planAcBox.querySelectorAll('[data-pac-idx]').forEach(el => {
                            el.addEventListener('click', (ev) => {
                                ev.stopPropagation();
                                const picked = list[Number(el.getAttribute('data-pac-idx'))];
                                if (!picked) return;
                                planNameInp.value = picked.name;
                                if (planCodeInp) planCodeInp.value = picked.code;
                                if (planMarketSel) {
                                    if (picked.market === 'KOSPI' || picked.market === 'KOSDAQ' || picked.market === 'US Equity') {
                                        planMarketSel.value = picked.market;
                                    }
                                }
                                const planEntryInp = container.querySelector('#plan-calc-entry');
                                if (planEntryInp && !planEntryInp.value && picked.price > 0) {
                                    planEntryInp.value = picked.price;
                                }
                                hidePlanAc();
                            });
                        });
                    }, 100);
                });
                if (window._twPlanAcOutside) document.removeEventListener('click', window._twPlanAcOutside);
                window._twPlanAcOutside = (ev) => {
                    if (!planAcBox.contains(ev.target) && ev.target !== planNameInp) hidePlanAc();
                };
                document.addEventListener('click', window._twPlanAcOutside);
            }

            // 계획 저장
            const saveBtn = container.querySelector('#btn-save-plan');
            saveBtn.addEventListener('click', () => {
                const stockName = container.querySelector('#plan-stock-name').value.trim();
                let stockCode = (container.querySelector('#plan-stock-code')?.value || '').trim().toUpperCase().replace(/\s*\(US\)\s*$/i, '');
                if (!stockCode && stockName) {
                    const hitKr = (window.allStocks || []).find(s => s.name === stockName || s.code === stockName);
                    if (hitKr) stockCode = String(hitKr.code).toUpperCase();
                    else if (/^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(stockName)) stockCode = stockName.toUpperCase();
                }
                const invalidation = container.querySelector('#plan-invalidation').value.trim();
                const trigger = container.querySelector('#plan-trigger').value.trim();

                if (!stockName || !invalidation || !trigger) {
                    alert("종목명, 손절 기준(무효화), 매수 타점은 필수 입력 항목입니다.");
                    return;
                }

                const newPlan = {
                    id: "plan-" + Date.now(),
                    createdAt: new Date().toISOString(),
                    market: container.querySelector('#plan-market').value,
                    stockName: stockName,
                    stockCode: stockCode,
                    direction: (container.querySelector('#plan-direction')?.value) || "Long",
                    timeframe: container.querySelector('#plan-timeframe').value,
                    setup: container.querySelector('#plan-setup').value,
                    keyLevel: container.querySelector('#plan-key-level').value,
                    invalidation: invalidation,
                    entryTrigger: trigger,
                    thesis: container.querySelector('#plan-thesis').value,
                    version: "v1",
                    status: "진행중",
                    locked: true,
                    checklist: [
                        { label: "상위 추세 순방향", checked: container.querySelector('#chk-rule-1').checked },
                        { label: "손익비 1:2 이상", checked: container.querySelector('#chk-rule-2').checked },
                        { label: "1R 리스크 한도 준수", checked: container.querySelector('#chk-rule-3').checked },
                        { label: "충동 배제 타점", checked: container.querySelector('#chk-rule-4').checked }
                    ],
                    pointValue: parseFloat(container.querySelector('#plan-calc-point-value')?.value) || 1,
                    riskCalc: {
                        entryPrice: parseFloat(container.querySelector('#plan-calc-entry').value) || 0,
                        stopLoss: parseFloat(container.querySelector('#plan-calc-stop').value) || 0,
                        targetPrice: parseFloat(container.querySelector('#plan-calc-target').value) || 0,
                        shares: parseFloat(container.querySelector('#plan-calc-shares').value) || 0,
                        pointValue: parseFloat(container.querySelector('#plan-calc-point-value')?.value) || 1,
                        rrRatio: parseFloat(container.querySelector('#plan-calc-rr').value) || 0
                    }
                };

                const db = Storage.load();
                db.plans = db.plans || [];
                db.plans.unshift(newPlan);
                Storage.save(db);

                alert("매매 시나리오가 확정 및 잠금되었습니다! 원칙대로 차분하게 대응하세요.");
                this.renderPlan(container);
            });
        },

        // 시나리오 상세 보기
        renderPlanDetail(container, plan) {
            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-arrow-left"></i> <a href="#" id="link-back-plans" style="color:inherit; text-decoration:none;">시나리오 목록으로</a></div>
                        <h2 class="tw-calc-h2">${escHtml(plan.stockName)} 매매 시나리오 상세 (${escHtml(plan.version || 'v1')})</h2>
                        <p class="tw-desc">작성일시: ${new Date(plan.createdAt).toLocaleString()} | 상태: <strong style="color:#fff;">${escHtml(plan.status)}</strong></p>
                    </div>
                    <div class="tw-header-right" style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-plan-to-watchlist">
                            <i class="ph ph-bell-ringing"></i> 워치리스트 감시 등록
                        </button>
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-convert-to-journal">
                            <i class="ph ph-arrow-fat-right"></i> 실제 체결 및 일지 기록으로 전환
                        </button>
                    </div>
                </div>

                <div class="tw-section-card">
                    <div class="tw-alert-box tw-alert-success" style="margin-bottom:20px;">
                        <div>🔒 <strong>계획 잠금 활성화됨:</strong> 뇌동매매 방지를 위해 원본 시나리오는 수정할 수 없습니다.</div>
                    </div>

                    <div class="tw-calc-result-row">
                        <span class="k">시장 / 전략 기법</span>
                        <span class="v">${escHtml(plan.market)} | ${escHtml(plan.setup)}</span>
                    </div>
                    <div class="tw-calc-result-row">
                        <span class="k">타임프레임</span>
                        <span class="v">${escHtml(plan.timeframe)}</span>
                    </div>
                    <div class="tw-calc-result-row">
                        <span class="k">주요 가격대 (Key Level)</span>
                        <span class="v">${escHtml(plan.keyLevel || '-')}</span>
                    </div>
                    <div class="tw-calc-result-row highlight">
                        <span class="k" style="color:#fff; font-weight:700;">원칙 손절 기준 (무효화 조건)</span>
                        <span class="v" style="color:var(--pos);">${escHtml(plan.invalidation)}</span>
                    </div>
                    <div class="tw-calc-result-row">
                        <span class="k">매수 확정 타점 (진입 트리거)</span>
                        <span class="v">${escHtml(plan.entryTrigger)}</span>
                    </div>
                    ${plan.riskCalc ? `
                        <div class="tw-calc-result-row">
                            <span class="k">계획 수량 및 손익비</span>
                            <span class="v">${plan.riskCalc.shares ? plan.riskCalc.shares.toLocaleString() + '주' : '-'} (목표 손익비 1 : ${formatNumber(plan.riskCalc.rrRatio, 1)})</span>
                        </div>
                    ` : ''}

                    <div style="margin-top:20px;">
                        <h4 style="font-size:13px; color:var(--text-muted); margin-bottom:8px;">매매 근거 / Thesis</h4>
                        <div style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.06); padding:14px; border-radius:8px; font-size:13px; line-height:1.5;">
                            ${(plan.thesis || plan.catalyst) ? escTwHtml(plan.thesis || plan.catalyst).replace(/\n/g, '<br>') : '기록된 근거 없음'}
                        </div>
                    </div>
                </div>
            `;

            const backBtn = container.querySelector('#link-back-plans');
            if (backBtn) backBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.renderPlan(container);
            });

            const wlRegBtn = container.querySelector('#btn-plan-to-watchlist');
            if (wlRegBtn) {
                wlRegBtn.addEventListener('click', () => {
                    const rc = plan.riskCalc || {};
                    let stCode = String(plan.stockCode || plan.code || '').trim().toUpperCase().replace(/\s*\(US\)\s*$/i, '');
                    if (!stCode && plan.stockName) {
                        const hitKr = (window.allStocks || []).find(s => s.name === plan.stockName || s.code === plan.stockName);
                        if (hitKr) stCode = String(hitKr.code).toUpperCase();
                        else stCode = String(plan.stockName).replace(/\s*\(US\)\s*$/i, '').trim().toUpperCase();
                    }
                    if (window.DajavataPro && typeof window.DajavataPro.addToWatchlist === 'function') {
                        const entryPx = Number(rc.entryPrice || 0);
                        window.DajavataPro.addToWatchlist(
                            {
                                code: stCode,
                                name: plan.stockName,
                                price: entryPx,
                                direction: plan.direction || 'Long'
                            },
                            {
                                avgPrice: entryPx,
                                qty: Number(rc.shares || 0),
                                targetPrice: Number(rc.targetPrice || 0),
                                stopPrice: Number(rc.stopLoss || 0),
                                direction: plan.direction || 'Long',
                                memo: `[시나리오] ${plan.setup || ''}`.trim()
                            }
                        );
                        alert(`🔔 [${plan.stockName}(${stCode})] 실시간 워치리스트(진입·손절·목표가)에 등록되었습니다!`);
                    }
                });
            }

            const convertBtn = container.querySelector('#btn-convert-to-journal');
            if (convertBtn) {
                convertBtn.addEventListener('click', () => {
                    window.TraderRoom.navigate('trader-journal', {
                        action: 'newFromPlan',
                        plan: plan
                    });
                });
            }
        },

        // 4. 매매일지 & 복기노트 (Trading Journal View)
        renderJournal(container, options = {}) {
            const db = Storage.load();
            const journal = getRealJournal(db);
            const closedJournal = journal.filter(isClosedTrade);
            const replayJournal = journal.filter(isReplayJournal);
            const snapshotJournal = journal.filter(j => !isClosedTrade(j) && !isReplayJournal(j));
            const skipLogs = getRealSkipLogs(db);

            if (options.action === 'new' || options.action === 'newFromPlan') {
                this.renderJournalEditor(container, options.plan || null);
                return;
            }
            if (options.action === 'edit' && options.trade) {
                this.renderJournalEditor(container, null, null, options.trade);
                return;
            }

            const filterMode = options.journalFilter || this.currentJournalFilter || 'all';
            this.currentJournalFilter = filterMode;
            const visibleJournal = filterMode === 'closed'
                ? closedJournal
                : (filterMode === 'snapshot' ? snapshotJournal : (filterMode === 'replay' ? replayJournal : journal));

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-book-open"></i> JOURNAL & REVIEW</div>
                        <h2 class="tw-calc-h2">매매일지 & 복기노트</h2>
                        <p class="tw-desc">"솔직하게 기록하고, 차분하게 복기해야 비로소 성장합니다." <span style="font-size:11.5px; color:var(--text-muted);">(거래일 기본값: KST · 예시 및 차트 스냅샷은 성과 통계에서 자동 제외)</span></p>
                    </div>
                    <div class="tw-header-right" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                        <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-journal-csv-import" type="button">
                            <i class="ph ph-upload-simple"></i> 📥 CSV 일괄 가져오기
                        </button>
                        <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-toggle-journal-sample" type="button">
                            <i class="ph ph-eye"></i> 예시 보기
                        </button>
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-create-journal">
                            <i class="ph ph-plus-circle"></i> + 새 매매 기록
                        </button>
                    </div>
                </div>

                <div id="tw-journal-sample-box" class="tw-sample-preview-box" style="display:none;">
                    <div class="tw-sample-head">
                        <strong>📖 작성 예시 (내 성과 통계에는 포함되지 않습니다)</strong>
                        <button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-close-journal-sample">닫기</button>
                    </div>
                    <div class="tw-sample-grid">
                        <div class="tw-sample-item">
                            <span class="tw-sample-tag">매매일지 예시</span>
                            <div><strong>${escHtml(SAMPLE_JOURNAL_TEMPLATE.stockName)}</strong> (${escHtml(SAMPLE_JOURNAL_TEMPLATE.market)} · ${escHtml(SAMPLE_JOURNAL_TEMPLATE.setup)})</div>
                            <div class="tw-sample-meta">${formatKRW(SAMPLE_JOURNAL_TEMPLATE.entryPrice)} → ${formatKRW(SAMPLE_JOURNAL_TEMPLATE.exitPrice)} · ${SAMPLE_JOURNAL_TEMPLATE.shares}주 · <b class="pos">+${formatNumber(SAMPLE_JOURNAL_TEMPLATE.realizedR, 2)}R</b></div>
                            <div class="tw-sample-note">${escHtml(SAMPLE_JOURNAL_TEMPLATE.notes)}</div>
                        </div>
                        <div class="tw-sample-item">
                            <span class="tw-sample-tag">비진입 예시</span>
                            <div><strong>${escHtml(SAMPLE_SKIP_TEMPLATE.stockName)}</strong> · ${escHtml(SAMPLE_SKIP_TEMPLATE.intendedSetup)}</div>
                            <div class="tw-sample-note">${escHtml(SAMPLE_SKIP_TEMPLATE.reason)}</div>
                        </div>
                    </div>
                </div>

                <div class="tw-tab-nav" id="journal-tab-nav">
                    <div class="tw-tab-item active" data-tab="tab-all-journal">전체 기록 (${journal.length}건)</div>
                    <div class="tw-tab-item" data-tab="tab-unreviewed">복기 대기 (${closedJournal.filter(j => !j.reviewed).length}건)</div>
                    <div class="tw-tab-item" data-tab="tab-skip-logs">비진입 기록 (${skipLogs.length}건)</div>
                    <div class="tw-tab-item" data-tab="tab-calendar">매매 캘린더</div>
                </div>

                <!-- 탭 1: 전체 매매 -->
                <div class="journal-tab-content" id="tab-all-journal">
                    <div class="tw-section-card">
                        ${journal.length > 0 ? `
                            <div class="tw-journal-filter-bar" id="tw-journal-filter-bar">
                                <button type="button" class="tw-jf-pill ${filterMode === 'all' ? 'active' : ''}" data-jfilter="all">전체 (${journal.length})</button>
                                <button type="button" class="tw-jf-pill ${filterMode === 'closed' ? 'active' : ''}" data-jfilter="closed">✅ 완료 매매 (${closedJournal.length})</button>
                                <button type="button" class="tw-jf-pill ${filterMode === 'snapshot' ? 'active' : ''}" data-jfilter="snapshot">📸 차트 스냅샷 (${snapshotJournal.length})</button>
                                <button type="button" class="tw-jf-pill ${filterMode === 'replay' ? 'active' : ''}" data-jfilter="replay">⏪ 모의/블라인드 드릴 (${replayJournal.length})</button>
                            </div>
                        ` : ''}
                        ${visibleJournal.length === 0 ? `
                            <div class="tw-empty-box">
                                <i class="ph ph-book-open"></i>
                                ${filterMode === 'snapshot'
                                    ? '저장된 차트 스냅샷 기록이 없습니다.'
                                    : (filterMode === 'closed'
                                        ? '완료된 실전 매매 기록이 없습니다. 스냅샷 기록의 [✏️ 수정]을 눌러 수량과 청산일을 입력하면 완료 매매로 전환됩니다.'
                                        : '아직 기록된 매매일지가 없습니다.<br>[+ 새 매매 기록] 버튼을 눌러 첫 거래를 복기해보세요.')}
                            </div>
                        ` : `
                            <div class="tw-table-wrap"><table class="tw-table">
                                <thead>
                                    <tr>
                                        <th>진입일 / 청산일</th>
                                        <th>종목명</th>
                                        <th>시장/셋업</th>
                                        <th>매수가 / 청산가</th>
                                        <th>수량</th>
                                        <th>실현 손익</th>
                                        <th>실현 R</th>
                                        <th>원칙 준수</th>
                                        <th>복기</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${visibleJournal.map(j => {
                                        const isRep = isReplayJournal(j);
                                        const isSnap = !isRep && (j.status === 'snapshot' || !isClosedTrade(j));
                                        const isNonReal = isRep || isSnap;
                                        const _repRaw = (j.pnlPct != null && j.pnlPct !== '') ? Number(j.pnlPct) : (j.replayStats && j.replayStats.realizedPct != null && j.replayStats.realizedPct !== '' ? Number(j.replayStats.realizedPct) : NaN);
                                        const repRetStr = Number.isFinite(_repRaw) ? `${_repRaw >= 0 ? '+' : ''}${_repRaw.toFixed(2)}%` : '-';
                                        return `
                                        <tr>
                                            <td>${escHtml(j.entryDate)} ~ ${escHtml(j.exitDate || '-')}</td>
                                            <td>
                                                <strong style="color:#fff;">${escHtml(j.stockName)}</strong>
                                                ${isRep ? `<div style="margin-top:4px;"><span class="tw-badge tw-badge-snapshot" style="border-color:rgba(168,85,247,0.45); color:#c084fc;">🙈 블라인드/리플레이 (실매매 격리)</span></div>` : (isSnap ? `<div style="margin-top:4px;"><span class="tw-badge tw-badge-snapshot">📸 차트 스냅샷 (통계 미포함)</span></div>` : '')}
                                            </td>
                                            <td>${escHtml(j.setup || '-')}</td>
                                            <td>${formatTradeMoney(j.entryPrice, j)} → ${isSnap && !j.exitDate ? '-' : formatTradeMoney(j.exitPrice, j)}</td>
                                            <td>${isRep ? '<span style="color:var(--text-muted);">모의</span>' : `${(j.shares || 0).toLocaleString()}${getTradeQtyUnit(j.market)}`}</td>
                                            <td class="${isNonReal ? '' : (j.pnlAmount >= 0 ? 'pos' : 'neg')}">${isRep ? `<span style="color:#c084fc; font-weight:700;">모의 ${repRetStr}</span>` : (isSnap ? '<span style="color:var(--text-muted); font-size:11.5px;">미체결/스냅샷</span>' : `<strong>${formatTradeMoney(j.pnlAmount, j, true)}</strong>`)}</td>
                                            <td class="${isNonReal ? '' : (j.realizedR >= 0 ? 'pos' : 'neg')}">${isNonReal ? '<span style="color:var(--text-muted); font-size:11.5px;">-</span>' : `<strong>${j.realizedR >= 0 ? '+' : ''}${formatNumber(j.realizedR, 2)}R</strong>`}</td>
                                            <td>
                                                ${isRep ? '<span class="tw-badge tw-badge-status-draft">훈련 복기</span>' : (isSnap ? '<span class="tw-badge tw-badge-status-draft">관찰 기록</span>' : renderComplianceBadge(j.ruleCompliance, true))}
                                            </td>
                                            <td style="white-space:nowrap;">
                                                <button class="tw-btn tw-btn-secondary tw-btn-sm btn-open-journal-chart" data-id="${j.id}" title="AI 차트 스캐너에서 종목 열기">📈 차트</button>
                                                <button class="tw-btn tw-btn-secondary tw-btn-sm btn-view-review" data-id="${j.id}">
                                                    ${j.reviewed ? '복기 보기' : '복기 작성'}
                                                </button>
                                                ${isRep ? '' : `<button class="tw-btn tw-btn-secondary tw-btn-sm btn-edit-journal" data-id="${j.id}" title="${isSnap ? '수량·청산가 입력 후 완료 매매로 전환' : '매매일지 수정'}">${isSnap ? '✏️ 거래로 전환' : '✏️ 수정'}</button>`}
                                                <button class="tw-btn tw-btn-danger tw-btn-sm btn-del-journal" data-id="${j.id}" title="매매일지 삭제">🗑️ 삭제</button>
                                            </td>
                                        </tr>
                                    `;
                                    }).join('')}
                                </tbody>
                            </table></div>
                        `}
                    </div>
                </div>

                <!-- 탭 2: 복기 대기 -->
                <div class="journal-tab-content" id="tab-unreviewed" style="display:none;">
                    <div class="tw-section-card">
                        ${closedJournal.filter(j => !j.reviewed).length === 0 ? `
                            <div class="tw-empty-box">
                                <i class="ph ph-check-circle" style="color:var(--pos);"></i>
                                모든 완료 매매의 복기가 완료되었습니다! 성실한 복기는 트레이더의 가장 강력한 무기입니다.
                            </div>
                        ` : `
                            <div class="tw-table-wrap"><table class="tw-table">
                                <thead>
                                    <tr>
                                        <th>청산일</th>
                                        <th>종목명</th>
                                        <th>실현 손익</th>
                                        <th>상태</th>
                                        <th>관리</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${closedJournal.filter(j => !j.reviewed).map(j => `
                                        <tr>
                                            <td>${escHtml(j.exitDate)}</td>
                                            <td><strong style="color:#fff;">${escHtml(j.stockName)}</strong></td>
                                            <td class="${j.pnlAmount >= 0 ? 'pos' : 'neg'}">${formatTradeMoney(j.pnlAmount, j, true)}</td>
                                            <td><span class="tw-badge tw-badge-status-draft">복기 필요</span></td>
                                            <td style="white-space:nowrap;">
                                                <button class="tw-btn tw-btn-secondary tw-btn-sm btn-open-journal-chart" data-id="${j.id}" title="AI 차트 스캐너에서 종목 열기">📈 차트</button>
                                                <button class="tw-btn tw-btn-primary tw-btn-sm btn-view-review" data-id="${j.id}">지금 복기하기</button>
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table></div>
                        `}
                    </div>
                </div>

                <!-- 탭 3: 비진입 기록 -->
                <div class="journal-tab-content" id="tab-skip-logs" style="display:none;">
                    <div class="tw-section-card">
                        <div class="tw-section-title">
                            <h3><i class="ph ph-hand-palm"></i> 뇌동매매 방지 비진입 기록</h3>
                            <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-add-skip-journal">+ 비진입 기록</button>
                        </div>
                        ${skipLogs.length === 0 ? `
                            <div class="tw-empty-box">
                                <i class="ph ph-shield"></i>
                                아직 기록된 비진입 사유가 없습니다.
                            </div>
                        ` : `
                            <div class="tw-table-wrap"><table class="tw-table">
                                <thead>
                                    <tr>
                                        <th>일자</th>
                                        <th>종목명</th>
                                        <th>사려 했던 이유</th>
                                        <th>매수를 참은 원칙적 이유</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${skipLogs.map(s => `
                                        <tr>
                                            <td>${escHtml(s.date)}</td>
                                            <td><strong style="color:#fff;">${escHtml(s.stockName)}</strong></td>
                                            <td style="color:var(--text-muted);">${escHtml(s.intendedSetup || '-')}</td>
                                            <td><strong>${escHtml(s.reason)}</strong></td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table></div>
                        `}
                    </div>
                </div>

                <!-- 탭 4: 매매 캘린더 -->
                <div class="journal-tab-content" id="tab-calendar" style="display:none;">
                    <div class="tw-section-card">
                        <div class="tw-calendar-header">
                            <div class="tw-cal-header-left">
                                <div class="tw-cal-nav-group">
                                    <button class="tw-cal-nav-btn" id="btn-cal-prev" title="이전 달">
                                        <i class="ph ph-caret-left"></i>
                                    </button>
                                    <div class="tw-cal-picker-group">
                                        <select id="cal-year-select" class="tw-cal-select tw-cal-year-select"></select>
                                        <select id="cal-month-select" class="tw-cal-select tw-cal-month-select"></select>
                                    </div>
                                    <button class="tw-cal-nav-btn" id="btn-cal-next" title="다음 달">
                                        <i class="ph ph-caret-right"></i>
                                    </button>
                                    <button class="tw-cal-today-btn" id="btn-cal-today" title="이번 달로 바로 이동">오늘</button>
                                </div>
                            </div>
                            <div class="tw-cal-header-right">
                                <div id="cal-month-stat-badge" class="tw-cal-month-stat"></div>
                                <div class="tw-cal-subtext">일자별 실현 손익 및 거래 횟수 (날짜 클릭 시 상세 복기)</div>
                            </div>
                        </div>
                        <div class="tw-calendar-grid" id="calendar-grid-box">
                            <!-- 캘린더 동적 생성 -->
                        </div>
                    </div>
                </div>
            `;

            // [v234 B13 + UP-04] 블라인드 리플레이 복기 아카이브 (실전 매매일지 통계와 100% 분리)
            try {
                const allTabEl = container.querySelector('#tab-all-journal');
                if (allTabEl && !allTabEl.querySelector('#tw-debrief-archive')) {
                    const renderDebriefArchive = (blindOnly = false) => {
                        let rawList = [];
                        try {
                            const parsed = JSON.parse(localStorage.getItem('dajavata_replay_debrief_v1') || '[]');
                            if (Array.isArray(parsed)) rawList = parsed;
                        } catch (e) {}
                        const shown = blindOnly ? rawList.filter(x => x && x.isBlind) : rawList;
                        let panel = allTabEl.querySelector('#tw-debrief-archive');
                        if (!panel) {
                            panel = document.createElement('details');
                            panel.id = 'tw-debrief-archive';
                            panel.className = 'tw-debrief-panel';
                            if (rawList.length > 0) panel.open = true;
                            allTabEl.appendChild(panel);
                        }
                        const escD = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
                        panel.innerHTML = `
                            <summary style="cursor:pointer; font-weight:800; font-size:13px; display:flex; align-items:center; justify-content:space-between; gap:8px; list-style:none;">
                                <span>🧠 블라인드·리플레이 복기 아카이브 <strong style="color:#38bdf8;">(${rawList.length}건)</strong> <span style="font-size:11px; font-weight:600; opacity:0.78;">· 실전 매매 통계 완전 분리</span></span>
                                <span style="font-size:11px; opacity:0.72;">펼치기/접기 ▾</span>
                            </summary>
                            <div style="margin-top:10px;">
                                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                                    <span style="font-size:11.5px; opacity:0.82;">차트 스캐너 바 리플레이 종료 리포트에서 <b>[🗂️ 복기 카드 로컬 저장]</b>한 연습 기록입니다.</span>
                                    <button type="button" class="tw-btn-sm ${blindOnly ? 'primary' : ''}" id="tw-debrief-blind-filter">${blindOnly ? '🙈 블라인드만 보기 ON' : '🙈 블라인드만 보기'}</button>
                                </div>
                                ${shown.length === 0 ? `<div style="padding:14px; text-align:center; font-size:12px; opacity:0.72;">${rawList.length ? '블라인드 모드로 저장된 복기 카드가 없습니다.' : '저장된 리플레이 복기 카드가 없습니다. 차트 스캐너에서 바 리플레이를 마친 뒤 [복기 카드 로컬 저장]을 눌러보세요.'}</div>` : shown.slice(0, 20).map(item => `
                                    <div class="tw-debrief-card" data-debrief-id="${escD(item.id)}">
                                        <div style="min-width:200px; flex:1;">
                                            <div style="font-weight:800; font-size:12.5px;">
                                                ${escD(item.name || item.code || '리플레이 종목')} <span style="font-family:monospace; font-size:11px; opacity:0.75;">${escD(item.code)}</span>
                                                <span style="font-size:10.5px; padding:1px 6px; border-radius:999px; border:1px solid rgba(56,189,248,0.4); margin-left:4px;">${escD(item.tf || '1D')}</span>
                                                ${item.isBlind ? '<span style="font-size:10.5px; padding:1px 6px; border-radius:999px; background:rgba(139,92,246,0.2); color:#a78bfa; margin-left:4px;">🙈 블라인드</span>' : ''}
                                            </div>
                                            <div style="font-size:11px; opacity:0.8; margin-top:3px;">
                                                커서 <code>${escD(item.cursorTime || '-')}</code> · 미래 <b>${Number(item.excludedFutureBars || 0)}봉</b> 차단${item.cmpName ? ` · 비교 ${escD(item.cmpName)}${item.cmpDate ? `(${escD(item.cmpDate)})` : ''}` : ''} · 저장 ${escD(item.savedAt || '')}
                                            </div>
                                            <div style="font-size:11.5px; margin-top:3px; font-weight:700;">
                                                ${Number(item.trades || 0)}회 · 승률 ${Number(item.winRate || 0).toFixed(1)}% · 누적 <span class="${Number(item.realizedPct || 0) >= 0 ? 'tw-pos' : 'tw-neg'}">${Number(item.realizedPct || 0) >= 0 ? '+' : ''}${Number(item.realizedPct || 0).toFixed(2)}%</span> · MDD -${Number(item.maxDd || 0).toFixed(2)}%
                                            </div>
                                        </div>
                                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                            ${item.code ? `<button type="button" class="tw-btn-sm" data-debrief-chart="${escD(item.code)}" data-debrief-name="${escD(item.name || item.code)}" data-debrief-tf="${escD(item.tf || '1D')}">📈 차트</button>` : ''}
                                            <button type="button" class="tw-btn-sm" data-debrief-copy="${escD(item.id)}">📋 복사</button>
                                            <button type="button" class="tw-btn-sm" data-debrief-del="${escD(item.id)}" aria-label="복기 카드 삭제">✕</button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        `;
                        const fBtn = panel.querySelector('#tw-debrief-blind-filter');
                        if (fBtn) fBtn.addEventListener('click', () => renderDebriefArchive(!blindOnly));
                        panel.querySelectorAll('[data-debrief-chart]').forEach(btn => {
                            btn.addEventListener('click', () => {
                                const cd = btn.getAttribute('data-debrief-chart');
                                const nm = btn.getAttribute('data-debrief-name') || cd;
                                const tf = btn.getAttribute('data-debrief-tf') || '1D';
                                if (typeof window.openInDajavataScanner === 'function') {
                                    window.openInDajavataScanner(cd, nm, { timeframe: tf });
                                }
                            });
                        });
                        panel.querySelectorAll('[data-debrief-copy]').forEach(btn => {
                            btn.addEventListener('click', async () => {
                                const id = btn.getAttribute('data-debrief-copy');
                                const hit = rawList.find(x => String(x && x.id) === String(id));
                                if (!hit) return;
                                const md = `### 🧠 DAJAVATA 리플레이 복기 — ${hit.name} (${hit.code})
- 기준 시각: ${hit.cursorTime} (${hit.tf}) · 미래 ${hit.excludedFutureBars}봉 차단${hit.isBlind ? ' · 블라인드 ON' : ''}
- 성과: ${hit.trades}회 · 승률 ${hit.winRate}% · 누적 ${hit.realizedPct >= 0 ? '+' : ''}${hit.realizedPct}% · MDD -${hit.maxDd}%`;
                                try {
                                    await navigator.clipboard.writeText(md);
                                    btn.textContent = '✓ 복사됨';
                                    setTimeout(() => { btn.textContent = '📋 복사'; }, 1200);
                                } catch (e) {}
                            });
                        });
                        panel.querySelectorAll('[data-debrief-del]').forEach(btn => {
                            btn.addEventListener('click', () => {
                                const id = btn.getAttribute('data-debrief-del');
                                const next = rawList.filter(x => String(x && x.id) !== String(id));
                                try { localStorage.setItem('dajavata_replay_debrief_v1', JSON.stringify(next)); } catch (e) {}
                                renderDebriefArchive(blindOnly);
                            });
                        });
                    };
                    renderDebriefArchive(false);
                }
            } catch (e) {}

            // 탭 상태 동기화 및 탭 이벤트
            const activeTabId = options.activeTab || this.currentJournalTab || 'tab-all-journal';
            this.currentJournalTab = activeTabId;

            const nav = container.querySelector('#journal-tab-nav');
            nav.querySelectorAll('.tw-tab-item').forEach(tab => {
                tab.addEventListener('click', () => {
                    nav.querySelectorAll('.tw-tab-item').forEach(t => t.classList.remove('active'));
                    tab.classList.add('active');
                    const targetId = tab.getAttribute('data-tab');
                    this.currentJournalTab = targetId;
                    container.querySelectorAll('.journal-tab-content').forEach(c => c.style.display = 'none');
                    container.querySelector('#' + targetId).style.display = 'block';

                    if (targetId === 'tab-calendar') {
                        this.updateCalendarView(container, closedJournal);
                    }
                });
            });

            // 필터 필 바인딩 (전체 / 완료 매매 / 차트 스냅샷)
            container.querySelectorAll('#tw-journal-filter-bar [data-jfilter]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const nextF = btn.getAttribute('data-jfilter') || 'all';
                    this.renderJournal(container, { activeTab: 'tab-all-journal', journalFilter: nextF });
                });
            });

            // 캘린더 네비게이션 컨트롤러 세팅
            this.setupCalendarControls(container, closedJournal);

            // 초기 탭 활성화 적용
            if (activeTabId && activeTabId !== 'tab-all-journal') {
                const initialTab = nav.querySelector(`.tw-tab-item[data-tab="${activeTabId}"]`);
                if (initialTab) {
                    nav.querySelectorAll('.tw-tab-item').forEach(t => t.classList.remove('active'));
                    initialTab.classList.add('active');
                    container.querySelectorAll('.journal-tab-content').forEach(c => c.style.display = 'none');
                    const content = container.querySelector('#' + activeTabId);
                    if (content) content.style.display = 'block';
                    if (activeTabId === 'tab-calendar') {
                        this.updateCalendarView(container, closedJournal);
                    }
                }
            }

            const createBtn = container.querySelector('#btn-create-journal');
            if (createBtn) createBtn.addEventListener('click', () => this.renderJournalEditor(container));

            const csvImportBtn = container.querySelector('#btn-journal-csv-import');
            if (csvImportBtn) csvImportBtn.addEventListener('click', () => this.showCsvImportModal(container));

            const skipBtn = container.querySelector('#btn-add-skip-journal');
            if (skipBtn) skipBtn.addEventListener('click', () => this.showSkipLogModal(container, () => this.renderJournal(container, { activeTab: 'tab-skip-logs' })));

            // 예시 보기 토글
            const btnSample = container.querySelector('#btn-toggle-journal-sample');
            const sampleBox = container.querySelector('#tw-journal-sample-box');
            const btnSampleClose = container.querySelector('#btn-close-journal-sample');
            if (btnSample && sampleBox) {
                btnSample.addEventListener('click', () => {
                    sampleBox.style.display = sampleBox.style.display === 'none' ? 'block' : 'none';
                });
            }
            if (btnSampleClose && sampleBox) {
                btnSampleClose.addEventListener('click', () => { sampleBox.style.display = 'none'; });
            }

            // [v122 IMP-8] 매매일지 -> 1클릭 AI 차트 스캐너 열기
            container.querySelectorAll('.btn-open-journal-chart').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const target = journal.find(j => j.id === id);
                    if (!target) return;
                    let code = String(target.stockCode || target.code || '').trim().toUpperCase();
                    let name = String(target.stockName || '').trim();
                    if (!code && name) {
                        const scannerSt = typeof window.ChartScanner?.getState === 'function' ? window.ChartScanner.getState() : null;
                        const pool = [
                            ...(Array.isArray(window.allStocks) ? window.allStocks : []),
                            ...(Array.isArray(window.OVERSEAS_STOCKS) ? window.OVERSEAS_STOCKS : []),
                            ...(Array.isArray(scannerSt?.overseasUniverse) ? scannerSt.overseasUniverse : [])
                        ];
                        const q = name.toLowerCase();
                        const hit = pool.find(s => String(s.name || '').toLowerCase() === q || String(s.code || '').toLowerCase() === q)
                            || pool.find(s => String(s.name || '').toLowerCase().includes(q));
                        if (hit && hit.code) {
                            code = String(hit.code).trim().toUpperCase();
                            name = hit.name || name;
                        } else if (/^(\d{6}|[0-9][0-9A-Za-z]{5}|[A-Za-z][A-Za-z0-9.\-]{0,9})$/.test(name)) {
                            code = name.toUpperCase();
                        }
                    }
                    if (!code) {
                        alert(`'${name || '종목'}'의 종목코드를 찾을 수 없어 차트를 열 수 없습니다.`);
                        return;
                    }
                    if (typeof window.openInDajavataScanner === 'function') {
                        window.openInDajavataScanner(code, name || code);
                    }
                });
            });

            // 복기 버튼
            container.querySelectorAll('.btn-view-review').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const target = journal.find(j => j.id === id);
                    if (target) this.showReviewModal(container, target);
                });
            });

            // 인라인 수정 버튼
            container.querySelectorAll('.btn-edit-journal').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const target = journal.find(j => j.id === id);
                    if (target) this.renderJournalEditor(container, null, null, target);
                });
            });

            // 인라인 삭제 버튼
            container.querySelectorAll('.btn-del-journal').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const target = journal.find(j => j.id === id);
                    if (!target) return;
                    if (!confirm(`[${target.stockName}] (${target.exitDate || target.entryDate}) 매매일지 기록을 삭제하시겠습니까?`)) return;
                    const dbNow = Storage.load();
                    dbNow.journal = (dbNow.journal || []).filter(j => j.id !== id);
                    if (Array.isArray(dbNow.journals)) dbNow.journals = dbNow.journals.filter(j => !j || j.id !== id);
                    Storage.save(dbNow);
                    this.renderJournal(container, { activeTab: this.currentJournalTab });
                });
            });
        },

        // 로컬 증권사 CSV 일괄 가져오기 모달 (100% 브라우저 파싱 · UTF-8/EUC-KR 자동 감지)
        showCsvImportModal(container) {
            const old = document.getElementById('tw-csv-import-modal');
            if (old) old.remove();

            const dbCur = Storage.load();
            const prof = dbCur.profile || {};
            const krw1R = Math.max(1000, (Number(prof.accountBalance) || 10000000) * ((Number(prof.defaultRiskPercent) || 1.0) / 100));
            const usd1R = Math.max(10, (Number(prof.usdAccountBalance) || 10000) * ((Number(prof.defaultRiskPercent) || 1.0) / 100));

            const modal = document.createElement('div');
            modal.id = 'tw-csv-import-modal';
            modal.className = 'tw-modal-overlay';
            modal.innerHTML = `
                <div class="tw-modal tw-csv-modal-dialog" style="max-width:780px;">
                    <div class="tw-modal-header">
                        <div>
                            <h3><i class="ph ph-file-csv" style="color:#38bdf8;"></i> 로컬 증권사 CSV 매매일지 일괄 가져오기</h3>
                            <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">100% 브라우저 내부 파싱 (서버 전송 없음) · UTF-8 / EUC-KR 자동 감지 · 리스크 프로필 기반 실현 R 자동 산출</div>
                        </div>
                        <button type="button" class="tw-icon-btn btn-close-modal"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="tw-modal-body" style="max-height:66vh; overflow-y:auto;">
                        <div class="tw-input-grid-2" style="margin-bottom:12px;">
                            <div class="tw-form-group" style="margin-bottom:0;">
                                <label>증권사 / CSV 포맷 프리셋</label>
                                <div class="tw-input-wrapper">
                                    <select id="csv-broker-preset">
                                        <option value="auto" selected>🔍 자동 감지 (추천 · 한/영 헤더 자동 매핑)</option>
                                        <option value="kiwoom">키움증권 (영웅문 실현손익/체결 CSV)</option>
                                        <option value="mirae">미래에셋증권 (M-STOCK/카이로스)</option>
                                        <option value="nh">NH투자증권 (나무/QV)</option>
                                        <option value="toss">토스증권 (국내·해외 거래내역)</option>
                                        <option value="ibkr">IBKR (Interactive Brokers Trades)</option>
                                        <option value="generic">다자바타 내보내기 / 범용 CSV</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tw-form-group" style="margin-bottom:0;">
                                <label>CSV / TSV 파일 선택 (.csv, .txt)</label>
                                <div class="tw-input-wrapper" style="padding:5px 8px;">
                                    <input type="file" id="csv-file-input" accept=".csv,.txt,.tsv" style="width:100%; font-size:12px;">
                                </div>
                            </div>
                        </div>
                        <div class="tw-form-group" style="margin-bottom:12px;">
                            <label style="display:flex; justify-content:space-between; align-items:center;">
                                <span>또는 CSV/엑셀 복사 텍스트 직접 붙여넣기</span>
                                <span style="font-size:11px; color:var(--text-muted);">1R 기준: KRW ${formatKRW(krw1R)} · USD ${formatUSD(usd1R, 0)}</span>
                            </label>
                            <textarea class="tw-note-textarea" id="csv-paste-input" style="min-height:76px; font-family:monospace; font-size:11.5px;" placeholder="일자,종목명,종목코드,시장,매수가,청산가,수량,실현손익&#10;${new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 4)}-04-10,삼성전자,005930,KOSPI,72000,76500,50,225000&#10;${new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 4)}-04-12,NVDA,NVDA,US Equity,130.5,142.0,20,230"></textarea>
                        </div>
                        <div id="csv-preview-status" style="font-size:12px; color:var(--text-muted); margin-bottom:8px;">파일을 선택하거나 텍스트를 붙여넣으면 미리보기가 표시됩니다.</div>
                        <div id="csv-preview-wrap" class="tw-csv-preview-wrap"></div>
                    </div>
                    <div class="tw-modal-footer" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span id="csv-import-summary" style="font-size:12px; font-weight:700; color:#38bdf8;"></span>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="tw-btn tw-btn-secondary btn-close-modal">취소</button>
                            <button type="button" class="tw-btn tw-btn-primary" id="btn-csv-confirm-import" disabled>✅ 매매일지로 일괄 가져오기</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);

            let parsedRows = [];

            const parseCsvLines = (text) => {
                const cleaned = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
                const firstLine = cleaned.split('\n').find(l => l.trim().length > 0) || '';
                const delim = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';
                const rows = [];
                let row = [], cell = '', inQ = false;
                for (let i = 0; i < cleaned.length; i++) {
                    const ch = cleaned[i];
                    if (inQ) {
                        if (ch === '"' && cleaned[i + 1] === '"') { cell += '"'; i++; }
                        else if (ch === '"') inQ = false;
                        else cell += ch;
                    } else {
                        if (ch === '"') inQ = true;
                        else if (ch === delim) { row.push(cell.trim()); cell = ''; }
                        else if (ch === '\n') {
                            row.push(cell.trim());
                            if (row.some(c => c !== '')) rows.push(row);
                            row = []; cell = '';
                        } else {
                            cell += ch;
                        }
                    }
                }
                row.push(cell.trim());
                if (row.some(c => c !== '')) rows.push(row);
                return rows;
            };

            const parseNum = (v) => {
                let raw = String(v == null ? '' : v).trim();
                if (!raw || raw === '-') return NaN;
                const isParenNeg = /^\(.*\)$/.test(raw);
                if (isParenNeg) raw = raw.slice(1, -1).trim();
                const s = raw.replace(/[,원$₩%\s"']/g, '').replace(/^\+/, '');
                if (!s || s === '-') return NaN;
                const n = Number(s);
                if (!Number.isFinite(n)) return NaN;
                return isParenNeg ? -Math.abs(n) : n;
            };

            const isValidYmd = (y, m, d) => {
                if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
                if (y < 1990 || y > 2099 || m < 1 || m > 12 || d < 1 || d > 31) return false;
                const dt = new Date(Date.UTC(y, m - 1, d));
                return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === m && dt.getUTCDate() === d;
            };

            const normDateStrict = (v) => {
                const s = String(v == null ? '' : v).trim();
                if (!s) return '';
                // YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD (with optional time)
                let m = s.match(/(?:^|\D)(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})(?:\D|$)/);
                if (m) {
                    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
                    if (isValidYmd(y, mo, d)) return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                }
                // MM/DD/YYYY (US broker format)
                m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D|$)/);
                if (m) {
                    const mo = Number(m[1]), d = Number(m[2]), y = Number(m[3]);
                    if (isValidYmd(y, mo, d)) return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                }
                // YY.MM.DD, YY-MM-DD, YY/MM/DD
                m = s.match(/^(\d{2})[.\-\/](\d{1,2})[.\-\/](\d{1,2})(?:\D|$)/);
                if (m) {
                    const y = 2000 + Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
                    if (isValidYmd(y, mo, d)) return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                }
                // YYYYMMDD
                m = s.match(/^(\d{4})(\d{2})(\d{2})(?:\D|$)/);
                if (m) {
                    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
                    if (isValidYmd(y, mo, d)) return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                }
                return '';
            };

            const makeTradeFingerprint = (t) => {
                const dt = String(t.exitDate || t.entryDate || '').trim();
                const cd = String(t.stockCode || t.stockName || '').trim().toUpperCase();
                const ep = Number(t.entryPrice || 0).toFixed(4);
                const xp = Number(t.exitPrice || 0).toFixed(4);
                const sh = Number(t.shares || 0).toFixed(4);
                const pn = Number(t.pnlAmount || 0).toFixed(2);
                return `${dt}|${cd}|${ep}|${xp}|${sh}|${pn}`;
            };

            const buildTradesFromText = (text, preset) => {
                const matrix = parseCsvLines(text);
                if (matrix.length < 2) return { rows: [], dupCount: 0, invalidDateRows: [] };

                // IBKR 멀티섹션 CSV 자동 감지 (Trades,Header,...)
                let headerRowIdx = 0;
                let dataRows = [];
                let effectivePreset = preset;
                const ibkrHeaderIdx = matrix.findIndex(cols =>
                    cols.length >= 4
                    && String(cols[0] || '').trim().toLowerCase() === 'trades'
                    && String(cols[1] || '').trim().toLowerCase() === 'header'
                );
                if (ibkrHeaderIdx >= 0) {
                    headerRowIdx = ibkrHeaderIdx;
                    effectivePreset = 'ibkr';
                    for (let r = ibkrHeaderIdx + 1; r < matrix.length; r++) {
                        const cols = matrix[r];
                        if (!cols || cols.length < 4) continue;
                        const sec = String(cols[0] || '').trim().toLowerCase();
                        const kind = String(cols[1] || '').trim().toLowerCase();
                        if (sec === 'trades' && kind === 'data') {
                            dataRows.push({ rowNum: r + 1, cols });
                        }
                    }
                } else {
                    for (let r = 1; r < matrix.length; r++) {
                        if (matrix[r] && matrix[r].length >= 2) {
                            dataRows.push({ rowNum: r + 1, cols: matrix[r] });
                        }
                    }
                }

                const headers = matrix[headerRowIdx].map(h => h.replace(/\s+/g, '').toLowerCase());
                const findCol = (patterns) => {
                    for (const pat of patterns) {
                        const idx = headers.findIndex(h => pat.test(h));
                        if (idx !== -1) return idx;
                    }
                    return -1;
                };
                const idxEntryDate = findCol([/^진입일/, /매수일/, /entrydate/, /opendate/, /일자|거래일|체결일|매매일|정산일|date\/time|datetime|date|time/i]);
                const idxExitDate = findCol([/^청산일/, /매도일/, /exitdate/, /closedate/, /일자|거래일|체결일|매매일|정산일|date\/time|datetime|date|time/i]);
                const idxName = findCol([/종목명|상품명|name|description|symbol/i, /종목(?!코드)/i, /ticker|stock/i]);
                const idxCode = findCol([/종목코드|단축코드|티커|코드/i, /^code$|^symbol$|^ticker$/i]);
                const idxMarket = findCol([/시장|거래소|통화|market|exchange|currency/i]);
                const idxSide = findCol([/방향|매매구분|구분|포지션|side|direction|action|buysell/i]);
                const idxEntry = findCol([/매수가|매입단가|매입가|평균매입|entry|buyprice|openprice|avgcost/i]);
                const idxExit = findCol([/청산가|매도단가|매도가|체결단가|체결가|exit|sellprice|closeprice|t\.price|c\.price|price/i]);
                const idxStop = findCol([/손절가|stop/i]);
                const idxQty = findCol([/수량|체결수량|매도수량|주수|qty|quantity|shares/i]);
                const idxPnl = findCol([/실현손익|손익금액|순손익|매매손익|손익|realizedp\/l|realizedpnl|pnl|profit/i]);
                const idxR = findCol([/실현r|realizedr|^r$/i]);
                const idxSetup = findCol([/매매기법|셋업|전략|setup/i]);
                const idxNotes = findCol([/복기노트|메모|비고|notes|memo/i]);
                const idxCompliance = findCol([/원칙준수|준수여부|compliance|rule/i]);

                const existingSet = new Set(getRealJournal(Storage.load()).map(makeTradeFingerprint));
                const seenBatchSet = new Set();
                const out = [];
                let dupCount = 0;
                const invalidDateRows = [];

                for (let idx = 0; idx < dataRows.length; idx++) {
                    const { rowNum, cols } = dataRows[idx];
                    const rawName = (idxName >= 0 ? cols[idxName] : cols[1] || '').replace(/^'+/, '').trim();
                    const rawCode = (idxCode >= 0 ? cols[idxCode] : '').replace(/^['\t]+/, '').trim().toUpperCase();
                    if (!rawName && !rawCode) continue;
                    if (/합계|총계|소계|subtotal|total/i.test(rawName)) continue;

                    const stockName = rawName || rawCode;
                    let stockCode = rawCode;
                    if (!stockCode && /^[A-Z][A-Z0-9.\-]{0,9}$/.test(stockName.toUpperCase())) {
                        stockCode = stockName.toUpperCase();
                    }
                    const rawMkt = idxMarket >= 0 ? cols[idxMarket] : '';
                    let market = 'KOSPI';
                    if (/^KRW-/i.test(stockCode) || /UPBIT|업비트/i.test(rawMkt)) {
                        market = 'UPBIT KRW';
                    } else if (/\b(?:CRYPTO|USDT|USDC)\b|코인|가상/i.test(rawMkt)) {
                        market = 'Crypto';
                    } else if (/CME|FUT|선물/i.test(rawMkt) || /=F$/i.test(stockCode)) {
                        market = 'CME Futures';
                    } else if (effectivePreset === 'ibkr' || /\b(?:US|USD|NASDAQ|NYSE|AMEX)\b|미국/i.test(rawMkt) || (stockCode && !stockCode.startsWith('KRW-') && /^[A-Z][A-Z0-9.\-]{0,9}$/.test(stockCode))) {
                        market = 'US Equity';
                    } else if (/KOSDAQ|코스닥/i.test(rawMkt)) {
                        market = 'KOSDAQ';
                    }

                    const rawEntryDate = idxEntryDate >= 0 ? cols[idxEntryDate] : (idxExitDate >= 0 ? cols[idxExitDate] : '');
                    const rawExitDate = idxExitDate >= 0 ? cols[idxExitDate] : rawEntryDate;
                    const parsedEntryDate = normDateStrict(rawEntryDate);
                    const parsedExitDate = normDateStrict(rawExitDate);
                    const entryDate = parsedEntryDate || parsedExitDate;
                    const exitDate = parsedExitDate || parsedEntryDate;
                    const hasInvalidDate = !entryDate && !exitDate;

                    let entryPrice = idxEntry >= 0 ? parseNum(cols[idxEntry]) : NaN;
                    let exitPrice = idxExit >= 0 ? parseNum(cols[idxExit]) : NaN;
                    let stopLoss = idxStop >= 0 ? parseNum(cols[idxStop]) : NaN;
                    const rawQtySigned = idxQty >= 0 ? parseNum(cols[idxQty]) : NaN;
                    let shares = Number.isFinite(rawQtySigned) ? Math.abs(rawQtySigned) : NaN;
                    let pnlAmount = idxPnl >= 0 ? parseNum(cols[idxPnl]) : NaN;

                    const rawSide = idxSide >= 0 ? String(cols[idxSide] || '').trim() : '';
                    let direction = 'Long';
                    if (/short|매도|공매도|sell|^s$/i.test(rawSide)) {
                        direction = 'Short';
                    } else if (/long|매수|buy|^b$|^l$/i.test(rawSide)) {
                        direction = 'Long';
                    } else if (Number.isFinite(stopLoss) && Number.isFinite(entryPrice) && stopLoss > entryPrice) {
                        direction = 'Short';
                    }

                    if (!Number.isFinite(shares) || shares <= 0) shares = 1;
                    if (!Number.isFinite(pnlAmount)) {
                        if (Number.isFinite(entryPrice) && Number.isFinite(exitPrice)) {
                            pnlAmount = direction === 'Short'
                                ? (entryPrice - exitPrice) * shares
                                : (exitPrice - entryPrice) * shares;
                        } else {
                            continue;
                        }
                    }
                    if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
                        if (Number.isFinite(exitPrice) && exitPrice > 0) {
                            entryPrice = direction === 'Short'
                                ? Math.max(0.01, exitPrice + (pnlAmount / shares))
                                : Math.max(0.01, exitPrice - (pnlAmount / shares));
                        } else {
                            entryPrice = Math.max(1, Math.abs(pnlAmount / shares));
                        }
                    }
                    if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
                        exitPrice = direction === 'Short'
                            ? Math.max(0.01, entryPrice - (pnlAmount / shares))
                            : Math.max(0.01, entryPrice + (pnlAmount / shares));
                    }
                    const cur = detectTradeCurrency({ market, stockCode });
                    const isCsvCrKrw = market === 'UPBIT KRW' || stockCode.startsWith('KRW-');
                    const roundCsvPx = (v) => {
                        if (typeof window.dajavataRoundAssetPrice === 'function') {
                            return window.dajavataRoundAssetPrice(v, { code: stockCode, isUs: cur !== 'KRW', isCryptoKrw: isCsvCrKrw });
                        }
                        return cur === 'KRW' && !isCsvCrKrw ? Math.round(v) : Number(Number(v).toFixed(4));
                    };
                    const base1R = cur === 'KRW' ? krw1R : usd1R;
                    if (!Number.isFinite(stopLoss) || stopLoss <= 0) {
                        const stopMult = direction === 'Short' ? 1.04 : 0.96;
                        stopLoss = roundCsvPx(Math.max(isCsvCrKrw ? 1e-6 : 0.01, entryPrice * stopMult));
                    } else if (isCsvCrKrw) {
                        stopLoss = roundCsvPx(stopLoss);
                    }
                    let realizedR = idxR >= 0 ? parseNum(cols[idxR]) : NaN;
                    if (!Number.isFinite(realizedR)) {
                        realizedR = base1R > 0 ? Number((pnlAmount / base1R).toFixed(2)) : 0;
                    }

                    if (hasInvalidDate) {
                        invalidDateRows.push({
                            rowNum,
                            stockName,
                            rawDate: String(rawExitDate || rawEntryDate || '(빈값)').trim()
                        });
                        continue;
                    }

                    const tradeObj = {
                        id: `journal-csv-${Date.now()}-${rowNum}`,
                        entryDate,
                        exitDate,
                        stockName,
                        stockCode,
                        direction,
                        market,
                        currency: cur,
                        pointValue: 1,
                        setup: (idxSetup >= 0 && cols[idxSetup]) ? cols[idxSetup] : `CSV 가져오기 (${effectivePreset.toUpperCase()})`,
                        entryPrice: roundCsvPx(entryPrice),
                        exitPrice: roundCsvPx(exitPrice),
                        stopLoss,
                        shares,
                        pnlAmount: cur === 'KRW' ? Math.round(pnlAmount) : Number(pnlAmount.toFixed(2)),
                        realizedR: Number(realizedR.toFixed(2)),
                        ruleCompliance: (() => {
                            const rawC = idxCompliance >= 0 ? String(cols[idxCompliance] || '').trim().toLowerCase() : '';
                            if (/^(no|n|false|0|위반|미준수|x)$/.test(rawC)) return 'No';
                            if (/^(partial|part|부분|일부)$/.test(rawC)) return 'Partial';
                            return 'Yes';
                        })(),
                        mistakes: [],
                        notes: (idxNotes >= 0 && cols[idxNotes]) ? cols[idxNotes] : '증권사 CSV 일괄 가져오기',
                        reviewed: false
                    };

                    const fp = makeTradeFingerprint(tradeObj);
                    if (existingSet.has(fp) || seenBatchSet.has(fp)) {
                        dupCount += 1;
                        continue;
                    }
                    seenBatchSet.add(fp);
                    out.push(tradeObj);
                }
                return { rows: out, dupCount, invalidDateRows };
            };

            let lastDupCount = 0;
            let lastInvalidDates = [];

            const renderPreview = () => {
                const txt = modal.querySelector('#csv-paste-input').value;
                const preset = modal.querySelector('#csv-broker-preset').value;
                const parsed = buildTradesFromText(txt, preset);
                parsedRows = parsed.rows;
                lastDupCount = parsed.dupCount;
                lastInvalidDates = parsed.invalidDateRows;
                const statusEl = modal.querySelector('#csv-preview-status');
                const wrapEl = modal.querySelector('#csv-preview-wrap');
                const sumEl = modal.querySelector('#csv-import-summary');
                const btnImp = modal.querySelector('#btn-csv-confirm-import');

                const notes = [];
                if (lastDupCount > 0) notes.push(`중복 ${lastDupCount}건 자동 건너뜀`);
                if (lastInvalidDates.length > 0) {
                    const sampleRows = lastInvalidDates.slice(0, 3).map(x => `${x.rowNum}행(${x.stockName}: ${x.rawDate})`).join(', ');
                    notes.push(`⚠️ 날짜 형식 오류 ${lastInvalidDates.length}건 제외 [${sampleRows}${lastInvalidDates.length > 3 ? ' 외' : ''}]`);
                }

                if (!parsedRows.length) {
                    if (txt.trim() && (lastDupCount > 0 || lastInvalidDates.length > 0)) {
                        statusEl.textContent = `ℹ️ 신규 등록할 거래가 없습니다. (${notes.join(' · ')})`;
                    } else {
                        statusEl.textContent = txt.trim()
                            ? '⚠️ 유효한 거래 행을 찾지 못했습니다. 헤더(일자, 종목명, 실현손익 또는 매수가/청산가)가 포함되어 있는지 확인해 주세요.'
                            : '파일을 선택하거나 텍스트를 붙여넣으면 미리보기가 표시됩니다.';
                    }
                    wrapEl.innerHTML = '';
                    sumEl.textContent = '';
                    btnImp.disabled = true;
                    return;
                }
                const totalR = parsedRows.reduce((s, r) => s + (Number(r.realizedR) || 0), 0);
                statusEl.textContent = `✅ 총 ${parsedRows.length}건 파싱 완료 (상위 30건 미리보기)${notes.length ? ` · ${notes.join(' · ')}` : ''}`;
                sumEl.textContent = `가져올 거래: ${parsedRows.length}건 · 합산 ${totalR >= 0 ? '+' : ''}${totalR.toFixed(2)}R${lastDupCount > 0 ? ` · 중복 ${lastDupCount}건 건너뜀` : ''}`;
                btnImp.disabled = false;
                wrapEl.innerHTML = `
                    <div class="tw-table-wrap"><table class="tw-table" style="font-size:11.5px;">
                        <thead>
                            <tr>
                                <th>청산일</th>
                                <th>종목명</th>
                                <th>방향/시장</th>
                                <th>매수가 → 청산가</th>
                                <th>수량</th>
                                <th>실현손익</th>
                                <th>추정 R</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${parsedRows.slice(0, 30).map(t => `
                                <tr>
                                    <td>${escHtml(t.exitDate)}</td>
                                    <td><strong>${escHtml(t.stockName)}</strong> <small style="color:var(--text-muted);">${escHtml(t.stockCode)}</small></td>
                                    <td><span class="tw-badge ${t.direction === 'Short' ? 'tw-badge-short' : 'tw-badge-long'}">${escHtml(t.direction)}</span> ${escHtml(t.market)}</td>
                                    <td>${formatTradeMoney(t.entryPrice, t)} → ${formatTradeMoney(t.exitPrice, t)}</td>
                                    <td>${t.shares.toLocaleString()}</td>
                                    <td class="${t.pnlAmount >= 0 ? 'pos' : 'neg'}"><strong>${formatTradeMoney(t.pnlAmount, t, true)}</strong></td>
                                    <td class="${t.realizedR >= 0 ? 'pos' : 'neg'}"><strong>${t.realizedR >= 0 ? '+' : ''}${t.realizedR.toFixed(2)}R</strong></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table></div>
                `;
            };

            const close = () => modal.remove();
            modal.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', close));

            modal.querySelector('#csv-file-input').addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                    const buf = await file.arrayBuffer();
                    let decoded = new TextDecoder('utf-8').decode(buf);
                    if (decoded.includes('\uFFFD')) {
                        try {
                            decoded = new TextDecoder('euc-kr').decode(buf);
                        } catch (decErr) {}
                    }
                    modal.querySelector('#csv-paste-input').value = decoded;
                    renderPreview();
                } catch (err) {
                    alert('CSV 파일 읽기 오류: ' + err.message);
                }
            });

            modal.querySelector('#csv-paste-input').addEventListener('input', renderPreview);
            modal.querySelector('#csv-broker-preset').addEventListener('change', renderPreview);

            modal.querySelector('#btn-csv-confirm-import').addEventListener('click', () => {
                if (!parsedRows.length) return;
                const dbNow = Storage.load();
                dbNow.journal = dbNow.journal || [];
                const liveFpSet = new Set(getRealJournal(dbNow).map(makeTradeFingerprint));
                const freshRows = parsedRows.filter(item => {
                    const fp = makeTradeFingerprint(item);
                    if (liveFpSet.has(fp)) return false;
                    liveFpSet.add(fp);
                    return true;
                });
                const skippedTotal = lastDupCount + (parsedRows.length - freshRows.length);
                // 시간순 정렬 후 최신순으로 unshift
                const ordered = freshRows.slice().sort((a, b) => String(a.exitDate).localeCompare(String(b.exitDate)));
                ordered.forEach(item => dbNow.journal.unshift(item));
                Storage.save(dbNow);
                close();
                const extraParts = [];
                if (skippedTotal > 0) extraParts.push(`중복 ${skippedTotal}건 자동 건너뜀`);
                if (lastInvalidDates.length > 0) extraParts.push(`날짜 오류 ${lastInvalidDates.length}건 제외`);
                alert(`✅ 총 ${freshRows.length}건의 거래가 매매일지에 일괄 등록되었습니다!${extraParts.length ? ` (${extraParts.join(', ')})` : ''}`);
                this.renderJournal(container, { activeTab: 'tab-all-journal' });
            });
        },

        // 매매일지 작성기 & 수정기 (U2 #7 Closed-Loop + U4 Full Edit 지원)
        renderJournalEditor(container, plan = null, defaultDate = null, editTrade = null) {
            const isEdit = !!(editTrade && editTrade.id);
            const isPromotingSnapshot = isEdit && editTrade.status === 'snapshot';
            const src = isEdit ? editTrade : plan;
            const todayStr = defaultDate || getKstIsoDate(0);
            const entryDateVal = isEdit ? (editTrade.entryDate || todayStr) : todayStr;
            const exitDateVal = isEdit ? (editTrade.exitDate || todayStr) : todayStr;
            const dbCur = Storage.load();
            const profCur = dbCur.profile || {};
            const planCodeNorm = String((!isEdit && plan && (plan.stockCode || plan.code)) || '').trim().toUpperCase();
            const planNameNorm = String((!isEdit && plan && plan.stockName) || '').trim();
            const matchedPlan = isEdit ? null : ((plan && plan.id)
                ? (dbCur.plans || []).find(p => p && p.id === plan.id && p.status !== '완료')
                : ((planCodeNorm || planNameNorm)
                    ? (dbCur.plans || []).find(p => p && (p.status === '진행중' || p.status === '초안')
                        && ((planCodeNorm && String(p.stockCode || '').toUpperCase() === planCodeNorm) || (planNameNorm && p.stockName === planNameNorm)))
                    : null));
            const plannedShares = Number((matchedPlan && matchedPlan.riskCalc && matchedPlan.riskCalc.shares) || (matchedPlan && matchedPlan.shares) || 0);
            let matchedWl = null;
            let activeWlHoldings = [];
            if (!isEdit) {
                try {
                    const wlArr = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                    if (Array.isArray(wlArr)) {
                        activeWlHoldings = wlArr.filter(w => w && Number(w.qty || 0) > 0);
                        if (planCodeNorm || planNameNorm) {
                            matchedWl = activeWlHoldings.find(w =>
                                (planCodeNorm && String(w.code || '').toUpperCase() === planCodeNorm) || (planNameNorm && w.name === planNameNorm)) || null;
                        }
                    }
                } catch (e) {}
            }
            const srcCodeUpper = String((src && (src.stockCode || src.code)) || '').trim().toUpperCase();
            const inferredPointVal = Number(
                (src && (src.pointValue || (src.riskCalc && src.riskCalc.pointValue)))
                || (srcCodeUpper && FUTURES_SPECS[srcCodeUpper] ? FUTURES_SPECS[srcCodeUpper].pointValue : 1)
            ) || 1;
            const initRule = isEdit ? (editTrade.ruleCompliance || 'Yes') : 'Yes';
            const srcMarket = src ? (src.market || '') : '';
            const srcEntryPx = isEdit ? editTrade.entryPrice : (plan && plan.riskCalc ? (plan.riskCalc.entryPrice || '') : (plan && plan.entryPrice ? plan.entryPrice : ''));
            const srcStopPx = isEdit ? editTrade.stopLoss : (plan && plan.riskCalc ? (plan.riskCalc.stopLoss || '') : (plan && plan.stopLoss ? plan.stopLoss : ''));
            const srcExitPx = isEdit ? editTrade.exitPrice : (plan && plan.exitPrice ? plan.exitPrice : '');
            const srcSharesRaw = isEdit ? editTrade.shares : (plan && plan.riskCalc ? (plan.riskCalc.shares || '') : (plan && plan.shares ? plan.shares : ''));
            const srcShares = (isPromotingSnapshot && !(Number(srcSharesRaw) > 0)) ? '' : srcSharesRaw;
            const initAutoCompleteChecked = !(plannedShares > 0) || (Number(srcShares || 0) >= plannedShares);

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-arrow-left"></i> <a href="#" id="link-back-journal" style="color:inherit; text-decoration:none;">매매일지 목록으로</a></div>
                        <h2 class="tw-calc-h2">${isPromotingSnapshot ? `스냅샷 → 완료 매매 전환: ${escHtml(editTrade.stockName)}` : (isEdit ? `매매일지 수정: ${escHtml(editTrade.stockName)}` : '실전 매매 기록 등록')}</h2>
                        <p class="tw-desc">${isPromotingSnapshot ? '실제 체결 수량과 청산가·청산일을 입력하고 저장하면 스냅샷 상태가 해제되어 성과 통계에 정식 반영됩니다.' : (isEdit ? '체결 가격·손절가·수량·메모를 수정하면 실현손익과 R값이 자동으로 재계산됩니다.' : '체결된 거래의 매수가, 손절가, 청산가를 솔직하게 기록하세요.')}</p>
                    </div>
                </div>

                ${isPromotingSnapshot ? `
                    <div class="tw-calc-handoff-banner ok" style="margin-bottom:14px;">
                        <span class="tw-ch-badge">📸 스냅샷 전환 모드</span>
                        <span class="tw-ch-summary">수량(&gt; 0)과 청산일자를 저장하면 <strong>📸 차트 스냅샷</strong> 배지가 해제되고 누적 R·승률·몬테카를로 통계에 반영됩니다.</span>
                    </div>
                ` : ''}

                ${(!isEdit && activeWlHoldings.length > 0) ? `
                    <div class="tw-calc-handoff-banner ok" style="margin-bottom:14px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                        <span class="tw-ch-badge">⭐ 워치리스트 → 청산 일지 1클릭 연동</span>
                        <select id="j-from-watchlist-sel" class="tw-wl-select" aria-label="보유 워치리스트에서 청산 불러오기">
                            <option value="">⭐ 보유 워치리스트에서 청산 불러오기 (${activeWlHoldings.length}종목)...</option>
                            ${activeWlHoldings.map((w, idx) => {
                                const liveQ = getLiveBusQuote(w.code);
                                const curPx = (liveQ && liveQ.price) || Number(w.lastPrice || w.avgPrice || 0);
                                const unit = isUsStockSafe(w) ? '$' : '원';
                                const pxStr = curPx > 0 ? (typeof window.dajavataFormatAssetPrice === 'function' ? window.dajavataFormatAssetPrice(curPx, { code: w.code, isUs: unit === '$', isCryptoKrw: String(w.code || '').toUpperCase().startsWith('KRW-') }) : (unit === '$' ? `$${curPx.toFixed(2)}` : `${Math.round(curPx).toLocaleString()}원`)) : '-';
                                return `<option value="${idx}">${escHtml(w.name || w.code)} (${escHtml(w.code)}) · 보유 ${Number(w.qty).toLocaleString()}주 · 현재가 ${pxStr}</option>`;
                            }).join('')}
                        </select>
                    </div>
                ` : ''}

                <div class="tw-section-card">
                    <div class="tw-input-grid-3">
                        <div class="tw-form-group">
                            <label>종목명 <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="j-stock-name" value="${escHtml(src ? (src.stockName || '') : '')}" placeholder="예: SK하이닉스 / NVDA">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>종목코드 / 티커</label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="j-stock-code" value="${escHtml(src ? (src.stockCode || src.code || '') : '')}" placeholder="예: 000660 / NVDA">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>시장 구분</label>
                            <div class="tw-input-wrapper">
                                <select id="j-market">
                                    <option value="KOSPI" ${(!srcMarket || srcMarket === 'KOSPI') ? 'selected' : ''}>코스피 (KOSPI · 원)</option>
                                    <option value="KOSDAQ" ${(srcMarket === 'KOSDAQ') ? 'selected' : ''}>코스닥 (KOSDAQ · 원)</option>
                                    <option value="US Equity" ${(/US|NASDAQ|NYSE|AMEX/i.test(srcMarket)) ? 'selected' : ''}>미국주식 (US · $)</option>
                                    <option value="CME Futures" ${(/CME|FUT/i.test(srcMarket)) ? 'selected' : ''}>해외선물 (CME · $)</option>
                                    <option value="UPBIT KRW" ${(/UPBIT|KRW/i.test(srcMarket)) ? 'selected' : ''}>업비트 원화 코인 (UPBIT · 원)</option>
                                    <option value="Crypto" ${(/CRYPTO|COIN/i.test(srcMarket) && !/UPBIT|KRW/i.test(srcMarket)) ? 'selected' : ''}>가상자산 (Crypto · USDT)</option>
                                    <option value="Custom" ${(srcMarket === 'Custom') ? 'selected' : ''}>사용자 정의 (Custom · 원)</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div class="tw-input-grid-2">
                        <div class="tw-form-group">
                            <label>진입일자</label>
                            <div class="tw-input-wrapper">
                                <input type="date" id="j-entry-date" value="${escHtml(entryDateVal)}">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>청산일자</label>
                            <div class="tw-input-wrapper">
                                <input type="date" id="j-exit-date" value="${escHtml(exitDateVal)}">
                            </div>
                        </div>
                    </div>

                    <div class="tw-input-grid-3">
                        <div class="tw-form-group">
                            <label id="j-lbl-entry">실제 매수가 <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="number" step="any" id="j-entry-price" value="${srcEntryPx}" placeholder="예: 185000 또는 141.5">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>원칙 손절가 (1R 기준) <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="number" step="any" id="j-stop-loss" value="${srcStopPx}" placeholder="예: 181000 또는 136.0">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label id="j-lbl-exit">실제 청산가 <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="number" step="any" id="j-exit-price" value="${srcExitPx}" placeholder="예: 194000 또는 152.0">
                            </div>
                        </div>
                    </div>

                    <div class="tw-input-grid-3">
                        <div class="tw-form-group">
                            <label id="j-lbl-shares">체결 수량 (주/계약) <span class="req">*</span></label>
                            <div class="tw-input-wrapper">
                                <input type="number" step="any" id="j-shares" value="${srcShares}" placeholder="예: 25">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>선물 승수 (선물 거래 시 1pt=$)</label>
                            <div class="tw-input-wrapper">
                                <input type="number" step="any" id="j-multiplier" value="${inferredPointVal}" min="0.01" placeholder="주식=1, MNQ=2, NQ=20">
                            </div>
                        </div>
                        <div class="tw-form-group">
                            <label>적용된 셋업 전략</label>
                            <div class="tw-input-wrapper">
                                <input type="text" id="j-setup" value="${escHtml(src ? (src.setup || '') : '')}" placeholder="예: 신고점 돌파">
                            </div>
                        </div>
                    </div>

                    <!-- H-03: 실시간 듀얼 R 미리보기 (가격 배수 R + 계좌 1R 기준) -->
                    <div class="tw-dual-r-preview" id="j-dual-r-preview">
                        <div class="tw-dual-r-item">
                            <span class="dr-lbl">가격 배수 R (gain / risk)</span>
                            <strong class="dr-val" id="j-prev-price-r">-</strong>
                            <span class="dr-sub" id="j-prev-price-sub">매수가·손절가·청산가 기준</span>
                        </div>
                        <div class="tw-dual-r-item">
                            <span class="dr-lbl">계좌 1R 기준 (순손익 / 기본 1R)</span>
                            <strong class="dr-val" id="j-prev-acct-r">-</strong>
                            <span class="dr-sub" id="j-prev-acct-sub">계좌 리스크 프로필 기준</span>
                        </div>
                        <div class="tw-dual-r-item">
                            <span class="dr-lbl">예상 실현 순손익</span>
                            <strong class="dr-val" id="j-prev-pnl">-</strong>
                            <span class="dr-sub" id="j-prev-dir-sub">롱/숏 자동 인식</span>
                        </div>
                    </div>

                    <!-- U-5: 접이식 분할 청산(Scale-Out) 1R 계산기 -->
                    <details class="tw-scaleout-box" id="j-scaleout-box">
                        <summary class="tw-scaleout-summary">
                            <span>⚖️ 분할 청산(Scale-Out) 1R 계산기 (선택 · 1~3차 가중평균)</span>
                            <span class="tw-tranche-pill" id="j-scaleout-pill">펼쳐서 분할 청산 입력</span>
                        </summary>
                        <div class="tw-scaleout-body">
                            <div class="tw-scaleout-rows">
                                <div class="tw-scaleout-row">
                                    <span class="tw-scaleout-tag">1차 청산</span>
                                    <div class="tw-input-wrapper"><input type="number" step="any" id="j-so-p1" placeholder="1차 청산가"></div>
                                    <div class="tw-input-wrapper"><input type="number" step="any" id="j-so-q1" placeholder="1차 수량"></div>
                                </div>
                                <div class="tw-scaleout-row">
                                    <span class="tw-scaleout-tag">2차 청산</span>
                                    <div class="tw-input-wrapper"><input type="number" step="any" id="j-so-p2" placeholder="2차 청산가"></div>
                                    <div class="tw-input-wrapper"><input type="number" step="any" id="j-so-q2" placeholder="2차 수량"></div>
                                </div>
                                <div class="tw-scaleout-row">
                                    <span class="tw-scaleout-tag">3차 (선택)</span>
                                    <div class="tw-input-wrapper"><input type="number" step="any" id="j-so-p3" placeholder="3차 청산가 (선택)"></div>
                                    <div class="tw-input-wrapper"><input type="number" step="any" id="j-so-q3" placeholder="3차 수량 (선택)"></div>
                                </div>
                            </div>
                            <div class="tw-scaleout-result">
                                <div id="j-scaleout-summary-text">1~3차 청산가와 수량을 입력하면 가중평균 청산가와 계좌 1R 배수가 즉시 계산됩니다.</div>
                                <button type="button" class="tw-btn tw-btn-primary tw-btn-sm" id="j-scaleout-apply" disabled>✅ 가중평균 청산가·수량 적용</button>
                            </div>
                        </div>
                    </details>

                    <div class="tw-form-group">
                        <label>원칙 준수 평가</label>
                        <div class="tw-toggle-group">
                            <button class="tw-toggle-btn ${initRule === 'Yes' ? 'active' : ''}" data-rule="Yes" id="btn-rule-yes">원칙 완벽 준수 (Yes)</button>
                            <button class="tw-toggle-btn ${initRule === 'Partial' ? 'active' : ''}" data-rule="Partial" id="btn-rule-partial">일부 타협 (Partial)</button>
                            <button class="tw-toggle-btn ${initRule === 'No' ? 'active' : ''}" data-rule="No" id="btn-rule-no">원칙 미준수/뇌동 (No)</button>
                        </div>
                    </div>

                    <div class="tw-form-group">
                        <label>복기 메모 & 배운 점</label>
                        <textarea class="tw-note-textarea" id="j-notes" placeholder="진입 및 청산 과정에서의 심리 상태, 개선점 등을 기록하세요...">${escHtml(isEdit ? (editTrade.notes || '') : '')}</textarea>
                    </div>

                    <div class="tw-lifecycle-box" id="j-lifecycle-box" style="${(matchedPlan || matchedWl) ? '' : 'display:none;'}">
                        <div class="tw-lifecycle-title"><i class="ph-fill ph-arrows-clockwise"></i> 트레이딩 루프 자동 연동</div>
                        ${matchedPlan ? `
                            <label class="tw-lifecycle-chk">
                                <input type="checkbox" id="j-auto-complete-plan" data-plan-id="${escHtml(matchedPlan.id)}" ${initAutoCompleteChecked ? 'checked' : ''}>
                                <span>연결 시나리오 <strong>[${escHtml(matchedPlan.stockName)}]</strong> 상태를 <b>'완료'</b>로 자동 전환${plannedShares > 0 ? ` <small style="color:var(--text-muted);">(계획 ${plannedShares.toLocaleString()}주 이상 전량 청산 시 자동 체크)</small>` : ''}</span>
                            </label>
                        ` : ''}
                        <label class="tw-lifecycle-chk" id="j-auto-deduct-wl-row" style="${matchedWl ? '' : 'display:none;'}">
                            <input type="checkbox" id="j-auto-deduct-watchlist" data-wl-code="${escHtml(matchedWl ? matchedWl.code : '')}" ${matchedWl ? 'checked' : ''}>
                            <span id="j-auto-deduct-wl-label">${matchedWl ? `워치리스트 <strong>[${escHtml(matchedWl.name || matchedWl.code)}]</strong> 보유 수량(현재 ${Number(matchedWl.qty).toLocaleString()}주)에서 청산 수량 자동 차감 (분할/전량 청산)` : ''}</span>
                        </label>
                    </div>

                    <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:24px; padding-top:16px; border-top:1px solid rgba(255,255,255,0.08);">
                        <button class="tw-btn tw-btn-secondary" id="btn-cancel-journal">취소</button>
                        <button class="tw-btn tw-btn-primary" id="btn-save-journal">
                            <i class="ph ph-check"></i> ${isPromotingSnapshot ? '완료 매매로 전환 저장' : (isEdit ? '수정 내용 저장 (R 재계산)' : '매매일지 저장')}
                        </button>
                    </div>
                </div>
            `;

            let ruleCompliance = initRule;
            const btnYes = container.querySelector('#btn-rule-yes');
            const btnPart = container.querySelector('#btn-rule-partial');
            const btnNo = container.querySelector('#btn-rule-no');

            [btnYes, btnPart, btnNo].forEach(btn => {
                btn.addEventListener('click', () => {
                    [btnYes, btnPart, btnNo].forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    ruleCompliance = btn.getAttribute('data-rule');
                });
            });

            // H-03: 라이브 듀얼 R 미리보기 & 부분 청산 시나리오 자동 완료 제어
            let userToggledAutoComplete = false;
            const autoCompleteChkEl = container.querySelector('#j-auto-complete-plan');
            if (autoCompleteChkEl) {
                autoCompleteChkEl.addEventListener('change', () => { userToggledAutoComplete = true; });
            }

            const getEditorBase1R = (mkt, codeStr) => {
                const cur = detectTradeCurrency({ market: mkt, stockCode: codeStr });
                const defRPct = Math.max(0.1, Number(profCur.defaultRiskPercent || 1.0));
                if (cur === 'KRW') {
                    const cap = Math.max(100000, Number(profCur.accountBalance || 10000000));
                    return { cur, oneR: cap * (defRPct / 100), defRPct };
                }
                const capUsd = Math.max(100, Number(profCur.usdAccountBalance || 10000));
                return { cur, oneR: capUsd * (defRPct / 100), defRPct };
            };

            const updateDualRPreview = () => {
                const marketVal = container.querySelector('#j-market')?.value || 'KOSPI';
                const codeVal = container.querySelector('#j-stock-code')?.value.trim().toUpperCase() || '';
                const ep = parseFloat(container.querySelector('#j-entry-price')?.value) || 0;
                const sl = parseFloat(container.querySelector('#j-stop-loss')?.value) || 0;
                const xp = parseFloat(container.querySelector('#j-exit-price')?.value) || 0;
                const sh = parseFloat(container.querySelector('#j-shares')?.value) || 0;
                const multIn = parseFloat(container.querySelector('#j-multiplier')?.value);
                const mult = ((marketVal === 'CME Futures' || marketVal === 'Custom') && Number.isFinite(multIn) && multIn > 0) ? multIn : 1;

                if (autoCompleteChkEl && !userToggledAutoComplete && plannedShares > 0) {
                    autoCompleteChkEl.checked = sh >= plannedShares;
                }

                const priceREl = container.querySelector('#j-prev-price-r');
                const priceSubEl = container.querySelector('#j-prev-price-sub');
                const acctREl = container.querySelector('#j-prev-acct-r');
                const acctSubEl = container.querySelector('#j-prev-acct-sub');
                const pnlEl = container.querySelector('#j-prev-pnl');
                const dirSubEl = container.querySelector('#j-prev-dir-sub');
                const { cur, oneR, defRPct } = getEditorBase1R(marketVal, codeVal);
                const tradeMeta = { market: marketVal, stockCode: codeVal, currency: cur };

                if (acctSubEl) {
                    acctSubEl.textContent = `기본 1R (${defRPct}%) = ${formatTradeMoney(oneR, tradeMeta)}`;
                }
                if (ep > 0 && sl > 0 && xp > 0) {
                    const isShort = sl > ep;
                    const riskPer = Math.abs(ep - sl);
                    const gainPer = isShort ? (ep - xp) : (xp - ep);
                    const pR = riskPer > 0 ? (gainPer / riskPer) : 0;
                    if (priceREl) {
                        priceREl.textContent = `${pR >= 0 ? '+' : ''}${pR.toFixed(2)} R`;
                        priceREl.className = `dr-val ${pR >= 0 ? 'pos' : 'neg'}`;
                    }
                    if (priceSubEl) {
                        priceSubEl.textContent = `손절폭 ${formatTradeMoney(riskPer, tradeMeta)} / 실현폭 ${formatTradeMoney(gainPer, tradeMeta, true)}`;
                    }
                    if (sh > 0) {
                        const pnl = sh * gainPer * mult;
                        const acctR = oneR > 0 ? (pnl / oneR) : 0;
                        if (acctREl) {
                            acctREl.textContent = `${acctR >= 0 ? '+' : ''}${acctR.toFixed(2)} R`;
                            acctREl.className = `dr-val ${acctR >= 0 ? 'pos' : 'neg'}`;
                        }
                        if (pnlEl) {
                            pnlEl.textContent = formatTradeMoney(pnl, tradeMeta, true);
                            pnlEl.className = `dr-val ${pnl >= 0 ? 'pos' : 'neg'}`;
                        }
                        if (dirSubEl) {
                            dirSubEl.textContent = `${isShort ? 'SHORT (매도)' : 'LONG (매수)'} · ${sh.toLocaleString()}${getTradeQtyUnit(marketVal)}`;
                        }
                    } else {
                        if (acctREl) { acctREl.textContent = '-'; acctREl.className = 'dr-val'; }
                        if (pnlEl) { pnlEl.textContent = '수량 입력 필요'; pnlEl.className = 'dr-val'; }
                        if (dirSubEl) dirSubEl.textContent = isShort ? 'SHORT (매도) 인식' : 'LONG (매수) 인식';
                    }
                } else {
                    if (priceREl) { priceREl.textContent = '-'; priceREl.className = 'dr-val'; }
                    if (priceSubEl) priceSubEl.textContent = '매수가·손절가·청산가 기준';
                    if (acctREl) { acctREl.textContent = '-'; acctREl.className = 'dr-val'; }
                    if (pnlEl) { pnlEl.textContent = '-'; pnlEl.className = 'dr-val'; }
                    if (dirSubEl) dirSubEl.textContent = '롱/숏 자동 인식';
                }
            };

            // U-5: 분할 청산(Scale-Out) 1R 계산기 바인딩
            let lastScaleOut = null;
            const updateScaleOutCalc = () => {
                const marketVal = container.querySelector('#j-market')?.value || 'KOSPI';
                const codeVal = container.querySelector('#j-stock-code')?.value.trim().toUpperCase() || '';
                const ep = parseFloat(container.querySelector('#j-entry-price')?.value) || 0;
                const sl = parseFloat(container.querySelector('#j-stop-loss')?.value) || 0;
                const multIn = parseFloat(container.querySelector('#j-multiplier')?.value);
                const mult = ((marketVal === 'CME Futures' || marketVal === 'Custom') && Number.isFinite(multIn) && multIn > 0) ? multIn : 1;
                const legs = [1, 2, 3].map(n => ({
                    p: parseFloat(container.querySelector(`#j-so-p${n}`)?.value) || 0,
                    q: parseFloat(container.querySelector(`#j-so-q${n}`)?.value) || 0
                })).filter(x => x.p > 0 && x.q > 0);
                const sumTxtEl = container.querySelector('#j-scaleout-summary-text');
                const pillEl = container.querySelector('#j-scaleout-pill');
                const applyBtn = container.querySelector('#j-scaleout-apply');
                if (!legs.length) {
                    lastScaleOut = null;
                    if (sumTxtEl) sumTxtEl.textContent = '1~3차 청산가와 수량을 입력하면 가중평균 청산가와 계좌 1R 배수가 즉시 계산됩니다.';
                    if (pillEl) pillEl.textContent = '펼쳐서 분할 청산 입력';
                    if (applyBtn) applyBtn.disabled = true;
                    return;
                }
                const totQ = legs.reduce((s, x) => s + x.q, 0);
                const wAvg = legs.reduce((s, x) => s + x.p * x.q, 0) / totQ;
                const { cur, oneR } = getEditorBase1R(marketVal, codeVal);
                const tradeMeta = { market: marketVal, stockCode: codeVal, currency: cur };
                const _isCryptoKrwSo = String(marketVal || '').toUpperCase().includes('UPBIT') || String(codeVal || '').toUpperCase().startsWith('KRW-');

                const fmtAvg = cur === 'KRW' ? (_isCryptoKrwSo && wAvg < 1000 ? snapUpbitKrwPrice(wAvg, 'nearest') : Math.round(wAvg)) : Number(wAvg.toFixed(4));
                const fmtQty = Number(totQ.toFixed(4));
                let extra = '';
                if (ep > 0 && sl > 0) {
                    const isShort = sl > ep;
                    const riskPer = Math.abs(ep - sl);
                    const gainPer = isShort ? (ep - wAvg) : (wAvg - ep);
                    const priceR = riskPer > 0 ? (gainPer / riskPer) : 0;
                    const pnl = totQ * gainPer * mult;
                    const acctR = oneR > 0 ? (pnl / oneR) : 0;
                    extra = ` · 가격배수 <strong>${priceR >= 0 ? '+' : ''}${priceR.toFixed(2)}R</strong> · 계좌 1R <strong>${acctR >= 0 ? '+' : ''}${acctR.toFixed(2)}R</strong> (${formatTradeMoney(pnl, tradeMeta, true)})`;
                }
                lastScaleOut = { avgExit: fmtAvg, totalQty: fmtQty };
                if (sumTxtEl) {
                    sumTxtEl.innerHTML = `가중평균 청산가 <strong>${formatTradeMoney(fmtAvg, tradeMeta)}</strong> · 총 수량 <strong>${fmtQty.toLocaleString()}${getTradeQtyUnit(marketVal)}</strong>${extra}`;
                }
                if (pillEl) {
                    pillEl.textContent = `평균 ${formatTradeMoney(fmtAvg, tradeMeta)} · ${fmtQty.toLocaleString()}${getTradeQtyUnit(marketVal)}`;
                }
                if (applyBtn) applyBtn.disabled = false;
            };

            const autoDetectUsMarketForCode = () => {
                const codeInp = container.querySelector('#j-stock-code');
                const mktSel = container.querySelector('#j-market');
                if (!codeInp || !mktSel) return;
                const codeVal = String(codeInp.value || '').trim().toUpperCase();
                if (!codeVal) return;
                if (codeVal.startsWith('KRW-')) {
                    if (mktSel.value !== 'UPBIT KRW') {
                        const hasOpt = Array.from(mktSel.options || []).some(o => o.value === 'UPBIT KRW');
                        if (hasOpt) mktSel.value = 'UPBIT KRW';
                    }
                    return;
                }
                const isKr6 = /^[0-9][0-9A-Z]{5}$/.test(codeVal);
                const isUs = !isKr6 && (typeof window.dajavataIsUsStock === 'function'
                    ? !!window.dajavataIsUsStock(codeVal)
                    : (/^[A-Z][A-Z0-9.\-]{0,9}$/.test(codeVal)));
                if (isUs && (mktSel.value === 'KOSPI' || mktSel.value === 'KOSDAQ' || mktSel.value === 'UPBIT KRW')) {
                    mktSel.value = 'US Equity';
                } else if (isKr6 && mktSel.value === 'US Equity') {
                    let nextKrMkt = 'KOSPI';
                    try {
                        const hit = Array.isArray(window.allStocks)
                            ? window.allStocks.find(s => s && String(s.code || '').trim().toUpperCase() === codeVal)
                            : null;
                        if (hit && /KOSDAQ/i.test(String(hit.market || hit.exchange || ''))) {
                            nextKrMkt = 'KOSDAQ';
                        }
                    } catch (e) {}
                    mktSel.value = nextKrMkt;
                }
            };

            ['#j-entry-price', '#j-stop-loss', '#j-exit-price', '#j-shares', '#j-multiplier', '#j-stock-code', '#j-market'].forEach(sel => {
                const inp = container.querySelector(sel);
                if (inp) {
                    const onChangeFn = () => {
                        if (sel === '#j-stock-code') autoDetectUsMarketForCode();
                        updateDualRPreview();
                        updateScaleOutCalc();
                    };
                    inp.addEventListener('input', onChangeFn);
                    inp.addEventListener('change', onChangeFn);
                }
            });
            autoDetectUsMarketForCode();
            ['#j-so-p1', '#j-so-q1', '#j-so-p2', '#j-so-q2', '#j-so-p3', '#j-so-q3'].forEach(sel => {
                const inp = container.querySelector(sel);
                if (inp) inp.addEventListener('input', updateScaleOutCalc);
            });
            const applyScaleBtn = container.querySelector('#j-scaleout-apply');
            if (applyScaleBtn) {
                applyScaleBtn.addEventListener('click', () => {
                    if (!lastScaleOut) return;
                    const xpInp = container.querySelector('#j-exit-price');
                    const shInp = container.querySelector('#j-shares');
                    if (xpInp) xpInp.value = String(lastScaleOut.avgExit);
                    if (shInp) shInp.value = String(lastScaleOut.totalQty);
                    updateDualRPreview();
                    showTraderToast(`✅ 분할 청산 가중평균(${lastScaleOut.avgExit}) · 총 ${lastScaleOut.totalQty} 적용 완료`);
                });
            }
            const wlPickSel = container.querySelector('#j-from-watchlist-sel');
            if (wlPickSel) {
                wlPickSel.addEventListener('change', () => {
                    const idx = Number(wlPickSel.value);
                    if (!Number.isInteger(idx) || idx < 0 || !activeWlHoldings[idx]) return;
                    const w = activeWlHoldings[idx];
                    const code = String(w.code || '').trim().toUpperCase();
                    const isCryptoKrw = code.startsWith('KRW-');
                    const isUs = !isCryptoKrw && isUsStockSafe(w);
                    const liveQ = getLiveBusQuote(code);
                    const livePx = (liveQ && liveQ.price) || Number(w.lastPrice || w.avgPrice || 0);
                    const avgPx = Number(w.avgPrice || livePx || 0);
                    const slPx = Number(w.stopPrice || 0) || (avgPx > 0
                        ? (isCryptoKrw
                            ? snapUpbitKrwPrice(w.direction === 'Short' ? avgPx * 1.04 : avgPx * 0.96, w.direction === 'Short' ? 'ceil' : 'floor')
                            : (w.direction === 'Short' ? Number((avgPx * 1.04).toFixed(isUs ? 2 : 0)) : Number((avgPx * 0.96).toFixed(isUs ? 2 : 0))))
                        : 0);
                    const setVal = (sel, val) => { const el = container.querySelector(sel); if (el && val !== '' && val !== null && val !== undefined) el.value = String(val); };
                    setVal('#j-stock-name', w.name || code);
                    setVal('#j-stock-code', code);
                    setVal('#j-market', isCryptoKrw ? 'UPBIT KRW' : (isUs ? 'US Equity' : (resolveTraderKrMarket(w) === 'KOSDAQ' ? 'KOSDAQ' : 'KOSPI')));
                    if (avgPx > 0) setVal('#j-entry-price', avgPx);
                    if (slPx > 0) setVal('#j-stop-loss', slPx);
                    if (livePx > 0) setVal('#j-exit-price', livePx);
                    if (Number(w.qty || 0) > 0) setVal('#j-shares', Number(w.qty));
                    if (FUTURES_SPECS[code]) {
                        setVal('#j-market', 'CME Futures');
                        setVal('#j-multiplier', FUTURES_SPECS[code].pointValue);
                    }
                    const lcBox = container.querySelector('#j-lifecycle-box');
                    const wlRow = container.querySelector('#j-auto-deduct-wl-row');
                    const wlChk = container.querySelector('#j-auto-deduct-watchlist');
                    const wlLbl = container.querySelector('#j-auto-deduct-wl-label');
                    if (lcBox) lcBox.style.display = '';
                    if (wlRow) wlRow.style.display = '';
                    if (wlChk) { wlChk.setAttribute('data-wl-code', code); wlChk.checked = true; }
                    if (wlLbl) wlLbl.innerHTML = `워치리스트 <strong>[${escHtml(w.name || code)}]</strong> 보유 수량(현재 ${Number(w.qty).toLocaleString()}주)에서 청산 수량 자동 차감 (분할/전량 청산)`;
                    updateDualRPreview();
                    updateScaleOutCalc();
                    showTraderToast(`⭐ [${w.name || code}] 보유 포지션 불러오기 완료`);
                });
            }

            updateDualRPreview();
            updateScaleOutCalc();

            const goBack = () => this.renderJournal(container);
            container.querySelector('#link-back-journal').addEventListener('click', (e) => { e.preventDefault(); goBack(); });
            container.querySelector('#btn-cancel-journal').addEventListener('click', goBack);

            container.querySelector('#btn-save-journal').addEventListener('click', () => {
                const stockName = container.querySelector('#j-stock-name').value.trim();
                const stockCode = (container.querySelector('#j-stock-code') ? container.querySelector('#j-stock-code').value.trim().toUpperCase() : '');
                const marketVal = container.querySelector('#j-market').value;
                const entryPrice = parseFloat(container.querySelector('#j-entry-price').value) || 0;
                const stopLoss = parseFloat(container.querySelector('#j-stop-loss').value) || 0;
                const exitPrice = parseFloat(container.querySelector('#j-exit-price').value) || 0;
                const shares = parseFloat(container.querySelector('#j-shares').value) || 0;
                const multInput = container.querySelector('#j-multiplier') ? parseFloat(container.querySelector('#j-multiplier').value) : 1;
                const pointMultiplier = ((marketVal === 'CME Futures' || marketVal === 'Custom') && Number.isFinite(multInput) && multInput > 0) ? multInput : 1;

                if (!stockName || entryPrice <= 0 || stopLoss <= 0 || exitPrice <= 0 || shares <= 0) {
                    alert("모든 필수 가격(매수가, 손절가, 청산가)과 수량을 올바르게 입력해주세요.");
                    return;
                }

                // 손절가가 진입가보다 높으면 숏(매도/공매도) 포지션으로 자동 인식하여 손익·실현R 부호 정밀 산출
                const isShort = stopLoss > entryPrice;
                const riskPerShare = Math.abs(entryPrice - stopLoss);
                const gainPerShare = isShort ? (entryPrice - exitPrice) : (exitPrice - entryPrice);
                const pnlAmount = shares * gainPerShare * pointMultiplier;
                // [v207 P3-6] When stop is trailed to break-even (riskPerShare === 0), preserve planned/initial risk denominator
                const fallbackRiskAmt = Number(isEdit && editTrade ? (editTrade.plannedRiskAmount || editTrade.initialRiskAmount || 0) : 0);
                const realizedR = riskPerShare > 0
                    ? Number((gainPerShare / riskPerShare).toFixed(2))
                    : (fallbackRiskAmt > 0 ? Number((pnlAmount / fallbackRiskAmt).toFixed(2)) : 0);
                let exitDateInputVal = String(container.querySelector('#j-exit-date').value || '').trim();
                if (!exitDateInputVal && shares > 0) {
                    exitDateInputVal = (typeof getKstIsoDate === 'function')
                        ? getKstIsoDate(0)
                        : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
                }

                const db = Storage.load();
                db.journal = db.journal || [];

                if (isEdit) {
                    const idx = db.journal.findIndex(j => j.id === editTrade.id);
                    if (idx !== -1) {
                        const updatedTrade = Object.assign({}, db.journal[idx], {
                            entryDate: container.querySelector('#j-entry-date').value,
                            exitDate: exitDateInputVal,
                            stockName,
                            stockCode,
                            direction: isShort ? "Short" : "Long",
                            market: marketVal,
                            currency: detectTradeCurrency({ market: marketVal, stockCode }),
                            pointValue: pointMultiplier,
                            setup: container.querySelector('#j-setup').value,
                            entryPrice,
                            exitPrice,
                            stopLoss,
                            shares,
                            pnlAmount,
                            realizedR,
                            ruleCompliance,
                            notes: container.querySelector('#j-notes').value,
                            reviewed: true
                        });
                        if (shares > 0 && exitDateInputVal !== '' && updatedTrade.status === 'snapshot') {
                            delete updatedTrade.status;
                        }
                        db.journal[idx] = updatedTrade;
                        Storage.save(db);
                        alert(isPromotingSnapshot
                            ? "✅ 차트 스냅샷이 완료 매매로 정식 전환되었습니다! (성과 통계 반영)"
                            : "✅ 매매일지가 수정되었습니다! (실현손익 및 R값 재계산 완료)");
                        this.renderJournal(container, { activeTab: this.currentJournalTab });
                        return;
                    }
                }

                const newTrade = {
                    id: "journal-" + Date.now(),
                    entryDate: container.querySelector('#j-entry-date').value,
                    exitDate: exitDateInputVal,
                    stockName: stockName,
                    stockCode: stockCode,
                    direction: isShort ? "Short" : "Long",
                    market: marketVal,
                    currency: detectTradeCurrency({ market: marketVal, stockCode }),
                    pointValue: pointMultiplier,
                    setup: container.querySelector('#j-setup').value,
                    entryPrice: entryPrice,
                    exitPrice: exitPrice,
                    stopLoss: stopLoss,
                    shares: shares,
                    pnlAmount: pnlAmount,
                    realizedR: realizedR,
                    ruleCompliance: ruleCompliance,
                    mistakes: [],
                    notes: container.querySelector('#j-notes').value,
                    reviewed: true
                };

                db.journal.unshift(newTrade);

                // U2 #7: Closed-Loop Trade Lifecycle — 연결 시나리오 '완료' 처리
                const autoPlanChk = container.querySelector('#j-auto-complete-plan');
                const lifecycleMsgs = [];
                if (autoPlanChk && autoPlanChk.checked) {
                    const pid = autoPlanChk.getAttribute('data-plan-id');
                    const targetP = (db.plans || []).find(p => p && p.id === pid);
                    if (targetP) {
                        targetP.status = '완료';
                        lifecycleMsgs.push(`시나리오 [${targetP.stockName}] 완료 처리`);
                    }
                }
                Storage.save(db);

                // U2 #7 + M-04: 워치리스트 보유 수량 자동 차감 (분할/전량 청산) + 커스텀 이벤트 전파
                const autoWlChk = container.querySelector('#j-auto-deduct-watchlist');
                if (autoWlChk && autoWlChk.checked) {
                    try {
                        const wlCode = String(autoWlChk.getAttribute('data-wl-code') || stockCode || '').toUpperCase();
                        const wlArr = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                        if (Array.isArray(wlArr) && wlCode) {
                            const hitWl = wlArr.find(w => String(w.code || '').toUpperCase() === wlCode);
                            if (hitWl && Number(hitWl.qty || 0) > 0) {
                                const prevQty = Number(hitWl.qty);
                                const nextQty = Math.max(0, Number((prevQty - shares).toFixed(4)));
                                hitWl.qty = nextQty;
                                localStorage.setItem('dajavata_watchlist_v1', JSON.stringify(wlArr));
                                try {
                                    window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { source: 'trader-room', code: wlCode } }));
                                } catch (evErr) {}
                                lifecycleMsgs.push(nextQty === 0
                                    ? `워치리스트 [${hitWl.name || wlCode}] 전량 청산(0주) 반영`
                                    : `워치리스트 [${hitWl.name || wlCode}] 잔여 ${nextQty}주 반영`);
                            }
                        }
                    } catch (e) {}
                }

                alert(lifecycleMsgs.length
                    ? `매매일지가 저장되었습니다!\n• ${lifecycleMsgs.join('\n• ')}`
                    : "매매일지가 성공적으로 저장되었습니다!");
                this.renderJournal(container);
            });
        },

        // 복기 상세/작성 모달
        showReviewModal(container, trade) {
            const modal = document.createElement('div');
            modal.className = 'tw-modal-overlay';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            const closeModal = () => {
                document.removeEventListener('keydown', onRevEsc, true);
                modal.remove();
            };
            const onRevEsc = (ev) => {
                if (ev.key === 'Escape') {
                    ev.preventDefault();
                    ev.stopPropagation();
                    closeModal();
                }
            };
            document.addEventListener('keydown', onRevEsc, true);
            modal.addEventListener('click', (ev) => {
                if (ev.target === modal) closeModal();
            });
            modal.innerHTML = `
                <div class="tw-modal">
                    <div class="tw-modal-header">
                        <h3><i class="ph ph-note-pencil" style="color:var(--pos);"></i> 매매 복기: ${escHtml(trade.stockName)}</h3>
                        <button type="button" class="tw-icon-btn btn-close-modal" aria-label="닫기"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="tw-modal-body">
                        ${(() => {
                            const isRepModal = isReplayJournal(trade);
                            if (isRepModal) {
                                const rVal = (trade.pnlPct != null && trade.pnlPct !== '' && Number.isFinite(Number(trade.pnlPct)))
                                    ? Number(trade.pnlPct)
                                    : (trade.replayStats && Number.isFinite(Number(trade.replayStats.realizedPct)) ? Number(trade.replayStats.realizedPct) : 0);
                                const aTxt = (trade.alphaPct != null && trade.alphaPct !== '' && Number.isFinite(Number(trade.alphaPct)))
                                    ? ` · 알파 ${Number(trade.alphaPct) >= 0 ? '+' : ''}${Number(trade.alphaPct).toFixed(2)}%p` : '';
                                return `
                                    <div class="tw-calc-result-row">
                                        <span class="k">모의 훈련 수익률 (실매매 격리)</span>
                                        <span class="v" style="color:#c084fc;font-weight:800;">${rVal >= 0 ? '+' : ''}${rVal.toFixed(2)}%${aTxt}</span>
                                    </div>
                                    <div class="tw-calc-result-row">
                                        <span class="k">진입가 → 청산가 (모의)</span>
                                        <span class="v">${formatTradeMoney(trade.entryPrice, trade)} → ${formatTradeMoney(trade.exitPrice, trade)}</span>
                                    </div>`;
                            }
                            return `
                                <div class="tw-calc-result-row">
                                    <span class="k">실현 손익 / 실현 R</span>
                                    <span class="v ${trade.pnlAmount >= 0 ? 'pos' : 'neg'}">
                                        ${formatTradeMoney(trade.pnlAmount, trade, true)} (${formatNumber(trade.realizedR, 2)}R)
                                    </span>
                                </div>
                                <div class="tw-calc-result-row">
                                    <span class="k">매수가 → 청산가 (수량)</span>
                                    <span class="v">${formatTradeMoney(trade.entryPrice, trade)} → ${formatTradeMoney(trade.exitPrice, trade)} (${trade.shares}${getTradeQtyUnit(trade.market)})</span>
                                </div>`;
                        })()}

                        <div class="tw-form-group" style="margin-top:16px;">
                            <label>반복된 실수 태그 (해당 사항 선택)</label>
                            <div style="display:flex; flex-wrap:wrap; gap:8px;" id="review-mistake-tags">
                                ${['추격 매수', '손절 지연', '조기 익절(공포)', '과도한 비중', '원칙 없는 뇌동진입', '장마감 전 충동매매', '물타기'].map(tag => `
                                    <button class="tw-btn tw-btn-secondary tw-btn-sm btn-tag ${(trade.mistakes || []).includes(tag) ? 'active' : ''}" data-tag="${tag}">
                                        ${tag}
                                    </button>
                                `).join('')}
                            </div>
                        </div>

                        <div class="tw-form-group">
                            <label>이번 거래에서 배운 핵심 교훈 (Key Takeaway)</label>
                            <textarea class="tw-note-textarea" id="review-notes-input" placeholder="다음 매매를 위해 개선할 점을 솔직하게 기록하세요...">${escHtml(trade.notes || '')}</textarea>
                        </div>
                    </div>
                    <div class="tw-modal-footer" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div style="display:flex; gap:6px;">
                            ${isReplayJournal(trade) ? '' : '<button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-review-edit-trade">✏️ 가격·수량 수정</button>'}
                            <button class="tw-btn tw-btn-danger tw-btn-sm" id="btn-review-del-trade">🗑️ 삭제</button>
                        </div>
                        <div style="display:flex; gap:8px;">
                            <button class="tw-btn tw-btn-secondary btn-close-modal">닫기</button>
                            <button class="tw-btn tw-btn-primary" id="btn-save-review-detail">복기 완료 저장</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);

            modal.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', closeModal));

            modal.querySelector('#btn-review-edit-trade')?.addEventListener('click', () => {
                closeModal();
                this.renderJournalEditor(container, null, null, trade);
            });
            modal.querySelector('#btn-review-del-trade')?.addEventListener('click', () => {
                if (!confirm(`[${trade.stockName}] 매매일지 기록을 삭제하시겠습니까?`)) return;
                const dbNow = Storage.load();
                dbNow.journal = (dbNow.journal || []).filter(j => j.id !== trade.id);
                if (Array.isArray(dbNow.journals)) dbNow.journals = dbNow.journals.filter(j => !j || j.id !== trade.id);
                Storage.save(dbNow);
                closeModal();
                this.renderJournal(container, { activeTab: this.currentJournalTab });
            });

            // 태그 토글
            modal.querySelectorAll('.btn-tag').forEach(tagBtn => {
                tagBtn.addEventListener('click', () => {
                    tagBtn.classList.toggle('active');
                    if (tagBtn.classList.contains('active')) {
                        tagBtn.style.background = 'rgba(249, 77, 93, 0.2)';
                        tagBtn.style.borderColor = 'var(--pos)';
                    } else {
                        tagBtn.style.background = '';
                        tagBtn.style.borderColor = '';
                    }
                });
            });

            modal.querySelector('#btn-save-review-detail').addEventListener('click', () => {
                const activeTags = [];
                modal.querySelectorAll('.btn-tag.active').forEach(b => activeTags.push(b.getAttribute('data-tag')));
                const notes = modal.querySelector('#review-notes-input').value;

                const db = Storage.load();
                const target = (db.journal || []).find(j => j.id === trade.id);
                if (target) {
                    target.mistakes = activeTags;
                    target.notes = notes;
                    target.reviewed = true;
                    Storage.save(db);
                }
                closeModal();
                this.renderJournal(container, { activeTab: this.currentJournalTab });
            });
        },

        // 매매 캘린더 네비게이션 컨트롤러 초기화
        setupCalendarControls(container, journal) {
            const calBox = container.querySelector('#tab-calendar');
            if (!calBox) return;

            const prevBtn = calBox.querySelector('#btn-cal-prev');
            const nextBtn = calBox.querySelector('#btn-cal-next');
            const todayBtn = calBox.querySelector('#btn-cal-today');
            const yearSelect = calBox.querySelector('#cal-year-select');
            const monthSelect = calBox.querySelector('#cal-month-select');

            // 연도 셀렉트 동적 채우기 (KST 현재 연도 기준 과거 3년 ~ 미래 8년 등 넉넉하게 생성)
            if (yearSelect) {
                const currentRealYear = getKstTodayParts().year;
                const startYear = Math.min(2023, currentRealYear - 2);
                const endYear = Math.max(2035, currentRealYear + 8);
                let yearHtml = '';
                for (let y = startYear; y <= endYear; y++) {
                    yearHtml += `<option value="${y}">${y}년</option>`;
                }
                yearSelect.innerHTML = yearHtml;
                yearSelect.value = this.calYear;

                yearSelect.addEventListener('change', () => {
                    this.calYear = parseInt(yearSelect.value, 10);
                    this.updateCalendarView(container, journal);
                });
            }

            // 월 셀렉트 동적 채우기 (1월 ~ 12월)
            if (monthSelect) {
                let monthHtml = '';
                for (let m = 0; m < 12; m++) {
                    monthHtml += `<option value="${m}">${m + 1}월</option>`;
                }
                monthSelect.innerHTML = monthHtml;
                monthSelect.value = this.calMonth;

                monthSelect.addEventListener('change', () => {
                    this.calMonth = parseInt(monthSelect.value, 10);
                    this.updateCalendarView(container, journal);
                });
            }

            if (prevBtn) {
                prevBtn.addEventListener('click', () => {
                    if (this.calMonth === 0) {
                        this.calMonth = 11;
                        this.calYear -= 1;
                    } else {
                        this.calMonth -= 1;
                    }
                    this.updateCalendarView(container, journal);
                });
            }

            if (nextBtn) {
                nextBtn.addEventListener('click', () => {
                    if (this.calMonth === 11) {
                        this.calMonth = 0;
                        this.calYear += 1;
                    } else {
                        this.calMonth += 1;
                    }
                    this.updateCalendarView(container, journal);
                });
            }

            if (todayBtn) {
                todayBtn.addEventListener('click', () => {
                    const nowKst = getKstTodayParts();
                    this.calYear = nowKst.year;
                    this.calMonth = nowKst.month;
                    this.updateCalendarView(container, journal);
                });
            }
        },

        // 매매 캘린더 뷰 갱신 및 월별 종합 통계 계산
        updateCalendarView(container, journal) {
            const calBox = container.querySelector('#tab-calendar');
            if (!calBox) return;

            const yearSelect = calBox.querySelector('#cal-year-select');
            const monthSelect = calBox.querySelector('#cal-month-select');

            if (yearSelect) {
                if (!yearSelect.querySelector(`option[value="${this.calYear}"]`)) {
                    const opt = document.createElement('option');
                    opt.value = this.calYear;
                    opt.textContent = `${this.calYear}년`;
                    yearSelect.appendChild(opt);
                }
                yearSelect.value = this.calYear;
            }
            if (monthSelect) {
                monthSelect.value = this.calMonth;
            }

            // 당월 매매 종합 집계
            const statBadge = calBox.querySelector('#cal-month-stat-badge');
            if (statBadge) {
                const monthPrefix = `${this.calYear}-${String(this.calMonth + 1).padStart(2, '0')}`;
                const monthTrades = journal.filter(j => {
                    const d = j.exitDate || j.entryDate;
                    return d && d.startsWith(monthPrefix);
                });

                if (monthTrades.length === 0) {
                    statBadge.innerHTML = `<span class="tw-cal-stat-pill neutral"><i class="ph ph-calendar"></i> ${this.calYear}년 ${this.calMonth + 1}월 매매 기록 없음</span>`;
                } else {
                    const ms = summarizeMultiCurrencyTrades(monthTrades);
                    const winRate = Math.round((ms.wins / monthTrades.length) * 100);
                    const isWin = ms.netR >= 0;
                    statBadge.innerHTML = `
                        <span class="tw-cal-stat-pill ${isWin ? 'pos' : 'neg'}">
                            <strong>${this.calYear}년 ${this.calMonth + 1}월 종합</strong>: 
                            총 ${monthTrades.length}건 | ${ms.wins}승 (${winRate}%) | 
                            ${escHtml(ms.pnlText)} | 
                            <strong>${ms.netR >= 0 ? '+' : ''}${formatNumber(ms.netR, 2)}R</strong>
                        </span>
                    `;
                }
            }

            const gridBox = calBox.querySelector('#calendar-grid-box');
            if (gridBox) {
                this.renderCalendarGrid(gridBox, journal, this.calYear, this.calMonth, container);
            }
        },

        // 매매 캘린더 그리드 렌더러 (연도/월 동적 계산 및 무한 달력 자동 생성 · KST/UTC 안전)
        renderCalendarGrid(container, journal, year = null, month = null, rootContainer = null) {
            const realNowKst = getKstTodayParts();
            const realYear = realNowKst.year;
            const realMonth = realNowKst.month;
            const realDate = realNowKst.date;

            const targetYear = (year !== null && year !== undefined) ? year : realYear;
            const targetMonth = (month !== null && month !== undefined) ? month : realMonth;

            // UTC 기준 해당 연/월의 1일 시작 요일 및 말일 계산 (비-KST 타임존 시프트 원천 차단)
            const firstDay = new Date(Date.UTC(targetYear, targetMonth, 1)).getUTCDay(); // 0(일) ~ 6(토)
            const lastDate = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate(); // 28 ~ 31일 (윤년 자동 반영)
            const prevMonthLastDate = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();

            // 일별 거래 맵 매핑
            const dateMap = {};
            journal.forEach(j => {
                const dateKey = j.exitDate || j.entryDate;
                if (dateKey) {
                    if (!dateMap[dateKey]) dateMap[dateKey] = [];
                    dateMap[dateKey].push(j);
                }
            });

            const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
            let html = dayNames.map((d, idx) => `<div class="tw-cal-day-name ${idx === 0 ? 'sun' : (idx === 6 ? 'sat' : '')}">${d}</div>`).join('');

            // 1. 이전 달 날짜 채우기 (빈칸 대신 이전 달 말일 표시로 격자 완성)
            for (let i = firstDay - 1; i >= 0; i--) {
                const prevD = prevMonthLastDate - i;
                html += `
                    <div class="tw-cal-cell other-month">
                        <div class="tw-cal-cell-header">
                            <span class="tw-cal-date-num">${prevD}</span>
                        </div>
                    </div>
                `;
            }

            // 2. 이번 달 날짜들 동적 렌더링
            for (let d = 1; d <= lastDate; d++) {
                const monthStr = String(targetMonth + 1).padStart(2, '0');
                const dateStr = String(d).padStart(2, '0');
                const fullKey = `${targetYear}-${monthStr}-${dateStr}`;
                const trades = dateMap[fullKey] || [];
                const isToday = (targetYear === realYear && targetMonth === realMonth && d === realDate);

                const ds = summarizeMultiCurrencyTrades(trades);
                const dayNetR = ds.netR;

                const dayOfWeek = (firstDay + d - 1) % 7;
                const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);

                html += `
                    <div class="tw-cal-cell ${isToday ? 'today' : ''} ${trades.length > 0 ? 'has-trades' : ''}" data-date="${fullKey}">
                        <div class="tw-cal-cell-header">
                            <span class="tw-cal-date-num ${isWeekend ? 'weekend' : ''}">${d}</span>
                            ${isToday ? '<span class="tw-cal-today-badge">TODAY</span>' : ''}
                        </div>
                        ${trades.length > 0 ? `
                            <div class="tw-cal-trades-badge ${dayNetR >= 0 ? 'win' : 'loss'}" title="${trades.length}건 / ${escHtml(ds.pnlText)}">
                                <span>${trades.length}건</span>
                                <span>(${dayNetR >= 0 ? '+' : ''}${formatNumber(dayNetR, 1)}R)</span>
                            </div>
                        ` : ''}
                    </div>
                `;
            }

            // 3. 다음 달 날짜 채우기 (전체 7열 배수 맞춰 35 or 42칸 완성)
            const filledCount = firstDay + lastDate;
            const totalSlots = Math.ceil(filledCount / 7) * 7;
            const nextDaysCount = totalSlots - filledCount;
            for (let d = 1; d <= nextDaysCount; d++) {
                html += `
                    <div class="tw-cal-cell other-month">
                        <div class="tw-cal-cell-header">
                            <span class="tw-cal-date-num">${d}</span>
                        </div>
                    </div>
                `;
            }

            container.innerHTML = html;

            // 4. 셀 클릭 이벤트 바인딩 (매매 있는 날은 상세 복기 모달, 없는 날은 새 매매 작성 연동)
            const targetRoot = rootContainer || document.getElementById('trader-workspace-container');
            container.querySelectorAll('.tw-cal-cell:not(.other-month)').forEach(cell => {
                cell.addEventListener('click', () => {
                    const dateKey = cell.getAttribute('data-date');
                    if (!dateKey) return;
                    const trades = dateMap[dateKey] || [];
                    if (trades.length > 0) {
                        this.showDayTradesModal(targetRoot, dateKey, trades);
                    } else {
                        this.showEmptyDayModal(targetRoot, dateKey);
                    }
                });
            });
        },

        // 일자별 매매 상세 복기 모달
        showDayTradesModal(container, dateKey, trades) {
            const ds = summarizeMultiCurrencyTrades(trades);
            const dayNetR = ds.netR;
            const isWin = dayNetR >= 0;
            const modal = document.createElement('div');
            modal.className = 'tw-modal-overlay';
            modal.innerHTML = `
                <div class="tw-modal" style="max-width: 640px;">
                    <div class="tw-modal-header">
                        <div>
                            <h3><i class="ph ph-calendar-check" style="color:${isWin ? 'var(--pos, #f94d5d)' : 'var(--neg, #2e8af6)'};"></i> ${dateKey} 매매 복기 상세</h3>
                            <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">
                                당일 총 ${trades.length}건 | 실현 손익: <span class="${isWin ? 'pos' : 'neg'}"><strong>${escHtml(ds.pnlText)}</strong> (${dayNetR >= 0 ? '+' : ''}${formatNumber(dayNetR, 2)}R)</span>
                            </div>
                        </div>
                        <button type="button" class="tw-icon-btn btn-close-modal" aria-label="닫기"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="tw-modal-body" style="max-height:60vh; overflow-y:auto;">
                        <div style="display:flex; flex-direction:column; gap:12px;">
                            ${trades.map(t => `
                                <div class="tw-section-card tw-day-trade-card" style="margin-bottom:0; padding:14px;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                        <div style="display:flex; align-items:center; gap:8px;">
                                            <strong class="tw-day-trade-title" style="font-size:15px;">${escHtml(t.stockName)}</strong>
                                            ${renderComplianceBadge(t.ruleCompliance, false)}
                                            <span style="font-size:11px; color:var(--text-muted);">${escHtml(t.setup || '일반 매매')}</span>
                                        </div>
                                        <div class="${t.pnlAmount >= 0 ? 'pos' : 'neg'}" style="font-size:14px; font-weight:700;">
                                            ${formatTradeMoney(t.pnlAmount, t, true)} (${t.realizedR >= 0 ? '+' : ''}${formatNumber(t.realizedR, 2)}R)
                                        </div>
                                    </div>
                                    <div style="font-size:12px; color:var(--text-muted); display:flex; gap:14px; margin-bottom:8px;">
                                        <span>매수가: <strong>${formatTradeMoney(t.entryPrice, t)}</strong></span>
                                        <span>청산가: <strong>${formatTradeMoney(t.exitPrice, t)}</strong></span>
                                        <span>수량: <strong>${(t.shares || 0).toLocaleString()}${getTradeQtyUnit(t.market)}</strong></span>
                                    </div>
                                    ${(t.mistakes && t.mistakes.length > 0) ? `
                                        <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:8px;">
                                            ${t.mistakes.map(m => `<span class="tw-badge" style="background:rgba(249,77,93,0.15); color:var(--pos); font-size:10px;">${escHtml(m)}</span>`).join('')}
                                        </div>
                                    ` : ''}
                                    ${t.notes ? `
                                        <div class="tw-day-trade-note">
                                            ${escHtml(t.notes)}
                                        </div>
                                    ` : ''}
                                    <div style="display:flex; justify-content:flex-end; gap:6px; flex-wrap:wrap;">
                                        <button class="tw-btn tw-btn-secondary tw-btn-sm btn-open-review-detail" data-trade-id="${t.id}">
                                            <i class="ph ph-note-pencil"></i> 복기 상세 / 실수 수정
                                        </button>
                                        <button class="tw-btn tw-btn-secondary tw-btn-sm btn-edit-day-trade" data-trade-id="${t.id}">✏️ 수정</button>
                                        <button class="tw-btn tw-btn-danger tw-btn-sm btn-del-day-trade" data-trade-id="${t.id}">🗑️ 삭제</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    <div class="tw-modal-footer" style="display:flex; justify-content:space-between;">
                        <button class="tw-btn tw-btn-primary tw-btn-sm" id="btn-add-trade-this-day">
                            <i class="ph ph-plus"></i> 이 날짜로 새 매매 추가
                        </button>
                        <button class="tw-btn tw-btn-secondary btn-close-modal">닫기</button>
                    </div>
                </div>
            `;
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            const closeDayModal = () => {
                document.removeEventListener('keydown', onDayEsc, true);
                modal.remove();
            };
            const onDayEsc = (ev) => {
                if (ev.key === 'Escape') {
                    ev.preventDefault();
                    ev.stopPropagation();
                    closeDayModal();
                }
            };
            document.addEventListener('keydown', onDayEsc, true);
            modal.addEventListener('click', (ev) => {
                if (ev.target === modal) closeDayModal();
            });
            document.body.appendChild(modal);

            modal.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', closeDayModal));
            modal.querySelectorAll('.btn-open-review-detail').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tradeId = btn.getAttribute('data-trade-id');
                    const target = trades.find(t => t.id === tradeId);
                    closeDayModal();
                    if (target) {
                        this.showReviewModal(container, target);
                    }
                });
            });
            modal.querySelectorAll('.btn-edit-day-trade').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tradeId = btn.getAttribute('data-trade-id');
                    const target = trades.find(t => t.id === tradeId);
                    closeDayModal();
                    if (target) this.renderJournalEditor(container, null, null, target);
                });
            });
            modal.querySelectorAll('.btn-del-day-trade').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tradeId = btn.getAttribute('data-trade-id');
                    const target = trades.find(t => t.id === tradeId);
                    if (!target) return;
                    if (!confirm(`[${target.stockName}] 매매일지 기록을 삭제하시겠습니까?`)) return;
                    const dbNow = Storage.load();
                    dbNow.journal = (dbNow.journal || []).filter(j => j.id !== tradeId);
                    Storage.save(dbNow);
                    closeDayModal();
                    this.renderJournal(container, { activeTab: 'tab-calendar' });
                });
            });
            const addBtn = modal.querySelector('#btn-add-trade-this-day');
            if (addBtn) {
                addBtn.addEventListener('click', () => {
                    closeDayModal();
                    this.renderJournalEditor(container, null, dateKey);
                });
            }
        },

        // 거래 없는 날짜 클릭 시 작성 유도 모달
        showEmptyDayModal(container, dateKey) {
            const modal = document.createElement('div');
            modal.className = 'tw-modal-overlay';
            modal.innerHTML = `
                <div class="tw-modal" style="max-width: 440px;">
                    <div class="tw-modal-header">
                        <h3><i class="ph ph-calendar-plus" style="color:var(--pos);"></i> ${dateKey}</h3>
                        <button type="button" class="tw-icon-btn btn-close-modal" aria-label="닫기"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="tw-modal-body" style="text-align:center; padding:24px 16px;">
                        <p style="color:var(--text-muted); font-size:13px; line-height:1.6; margin-bottom:20px;">
                            <strong>${dateKey}</strong>에는 아직 등록된 매매 기록이 없습니다.<br>
                            과거 또는 당일 매매일지를 새로 작성하시겠습니까?
                        </p>
                        <button class="tw-btn tw-btn-primary" id="btn-create-for-date" style="width:100%;">
                            <i class="ph ph-plus-circle"></i> ${dateKey} 매매일지 작성하기
                        </button>
                    </div>
                    <div class="tw-modal-footer">
                        <button class="tw-btn tw-btn-secondary btn-close-modal" style="width:100%;">닫기</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            const onEmptyEsc = (ev) => { if (ev.key === 'Escape') closeEmpty(); };
            const closeEmpty = () => { document.removeEventListener('keydown', onEmptyEsc); modal.remove(); };
            document.addEventListener('keydown', onEmptyEsc);
            modal.addEventListener('click', (ev) => { if (ev.target === modal) closeEmpty(); });
            modal.querySelectorAll('.btn-close-modal').forEach(b => b.addEventListener('click', closeEmpty));
            const createBtn = modal.querySelector('#btn-create-for-date');
            if (createBtn) {
                createBtn.addEventListener('click', () => {
                    closeEmpty();
                    this.renderJournalEditor(container, null, dateKey);
                });
            }
        },

        // 5. 성과 분석실 (Performance Analytics View)
        renderAnalytics(container) {
            const db = Storage.load();
            const journal = getClosedJournal(db);

            const totalTrades = journal.length;
            const wins = journal.filter(j => (j.pnlAmount || 0) > 0);
            const losses = journal.filter(j => (j.pnlAmount || 0) < 0);
            const winRate = totalTrades > 0 ? Math.round((wins.length / totalTrades) * 100) : 0;

            const netR = journal.reduce((acc, cur) => acc + (parseFloat(cur.realizedR) || 0), 0);
            const hasMixedCurrency = new Set(journal.map(j => detectTradeCurrency(j))).size > 1;
            const winR = journal.filter(j => (parseFloat(j.realizedR) || 0) > 0).reduce((acc, cur) => acc + (parseFloat(cur.realizedR) || 0), 0);
            const lossR = Math.abs(journal.filter(j => (parseFloat(j.realizedR) || 0) < 0).reduce((acc, cur) => acc + (parseFloat(cur.realizedR) || 0), 0));
            const totalProfit = wins.reduce((acc, cur) => acc + (parseFloat(cur.pnlAmount) || 0), 0);
            const totalLoss = Math.abs(losses.reduce((acc, cur) => acc + (parseFloat(cur.pnlAmount) || 0), 0));
            const profitFactor = hasMixedCurrency
                ? (lossR > 0 ? (winR / lossR).toFixed(2) + ' (R)' : (winR > 0 ? "∞ (R)" : "0.00"))
                : (totalLoss > 0 ? (totalProfit / totalLoss).toFixed(2) : (totalProfit > 0 ? "∞" : "0.00"));
            const expectancy = totalTrades > 0 ? (netR / totalTrades).toFixed(2) : "0.00";

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-chart-line-up"></i> PERFORMANCE & AUDIT</div>
                        <h2 class="tw-calc-h2">매매 원칙 & 성과 분석실</h2>
                        <p class="tw-desc">"단순 손익을 넘어, 원칙 준수율과 기대값을 과학적으로 분석합니다."</p>
                    </div>
                    <div class="tw-header-right">
                        <button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-analytics-ronly-card">
                            📸 R-Only 월간 성과 카드 (금액 숨김)
                        </button>
                    </div>
                </div>

                ${(() => {
                    const drills = getRealJournal(db).filter(isReplayJournal);
                    if (!drills.length) return '';
                    const dCnt = drills.length;
                    const _getRepRet = (x) => {
                        if (x && x.pnlPct != null && x.pnlPct !== '' && Number.isFinite(Number(x.pnlPct))) return Number(x.pnlPct);
                        if (x && x.replayStats && x.replayStats.realizedPct != null && x.replayStats.realizedPct !== '' && Number.isFinite(Number(x.replayStats.realizedPct))) return Number(x.replayStats.realizedPct);
                        return 0;
                    };
                    const dWins = drills.filter(x => _getRepRet(x) > 0).length;
                    const dWr = Math.round((dWins / dCnt) * 100);
                    const avgAlpha = drills.reduce((s, x) => {
                        const hasAlp = x && x.alphaPct != null && x.alphaPct !== '' && Number.isFinite(Number(x.alphaPct));
                        return s + (hasAlp ? Number(x.alphaPct) : _getRepRet(x));
                    }, 0) / dCnt;
                    const gapTxt = totalTrades > 0 ? ` · 실전 승률(${winRate}%) vs 드릴(${dWr}%) 격차 <b>${winRate - dWr >= 0 ? '+' : ''}${winRate - dWr}%p</b>` : '';
                    return `<div id="tw-analytics-drill-strip" style="display:flex; flex-wrap:wrap; align-items:center; gap:10px; padding:9px 14px; margin-bottom:14px; border-radius:10px; border:1px solid rgba(168,85,247,0.35); background:rgba(168,85,247,0.09); font-size:12px;">
                        <span>🙈 <strong>블라인드 드릴 훈련 요약 (실매매 손익 격리):</strong> 누적 <b>${dCnt}회</b> · 드릴 승률 <b>${dWr}%</b> · 평균 알파 <b>${avgAlpha >= 0 ? '+' : ''}${avgAlpha.toFixed(2)}%p</b>${gapTxt}</span>
                    </div>`;
                })()}

                <!-- 6대 고정 KPI 카드 -->
                <div class="tw-analytics-grid-6">
                    <div class="tw-analytics-card">
                        <div class="title">누적 Net R</div>
                        <div class="number ${netR >= 0 ? 'pos' : 'neg'}">${netR >= 0 ? '+' : ''}${formatNumber(netR, 2)} R</div>
                    </div>
                    <div class="tw-analytics-card">
                        <div class="title">승률 (Win Rate)</div>
                        <div class="number">${winRate}%</div>
                    </div>
                    <div class="tw-analytics-card">
                        <div class="title">거래당 기대값 (Expectancy)</div>
                        <div class="number">${expectancy} R</div>
                    </div>
                    <div class="tw-analytics-card">
                        <div class="title">수익 팩터 (Profit Factor)</div>
                        <div class="number">${profitFactor}</div>
                    </div>
                    <div class="tw-analytics-card">
                        <div class="title">원칙 준수율</div>
                        <div class="number">${totalTrades > 0 ? Math.round((journal.filter(j=>j.ruleCompliance==='Yes').length / totalTrades)*100) : 100}%</div>
                    </div>
                    <div class="tw-analytics-card">
                        <div class="title">총 완료 매매</div>
                        <div class="number">${totalTrades}건</div>
                    </div>
                </div>

                ${(() => {
                    // Upgrade ⑤: SVG 누적 R-커브 · 셋업별 승률 · 실수 태그별 손실 R 비용 카드 (당일 복수 매매도 시간순 보존)
                    const sortedJ = journal.slice().reverse().sort((a, b) => String(a.exitDate || a.entryDate || '').localeCompare(String(b.exitDate || b.entryDate || '')));
                    const rPts = [0];
                    let accR = 0, peakR = 0, maxDdR = 0;
                    sortedJ.forEach(j => {
                        accR += (parseFloat(j.realizedR) || 0);
                        rPts.push(Number(accR.toFixed(2)));
                        if (accR > peakR) peakR = accR;
                        if (accR - peakR < maxDdR) maxDdR = accR - peakR;
                    });
                    const W = 720, H = 165, padL = 44, padR = 16, padT = 16, padB = 22;
                    const minY = Math.min(-1, ...rPts);
                    const maxY = Math.max(1, ...rPts);
                    const xOf = (i) => padL + (i / Math.max(1, rPts.length - 1)) * (W - padL - padR);
                    const yOf = (v) => padT + (1 - (v - minY) / Math.max(1e-6, maxY - minY)) * (H - padT - padB);
                    const yZero = yOf(0);
                    const showZeroLbl = Math.abs(yZero - (padT + 5)) > 12 && Math.abs(yZero - (H - padB)) > 12;
                    const axisFill = document.body.classList.contains('light-theme') ? '#475569' : '#94a3b8';
                    const polyPts = rPts.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
                    const areaPts = `${padL},${yZero.toFixed(1)} ${polyPts} ${xOf(rPts.length - 1).toFixed(1)},${yZero.toFixed(1)}`;
                    const curveColor = accR >= 0 ? '#10b981' : '#ef4444';
                    const curveFill = accR >= 0 ? 'rgba(16,185,129,0.20)' : 'rgba(239,68,68,0.20)';

                    const setupMap = {};
                    sortedJ.forEach(j => {
                        const k = (j.setup || '기타 기법').trim();
                        if (!setupMap[k]) setupMap[k] = { name: k, total: 0, wins: 0, sumR: 0 };
                        setupMap[k].total += 1;
                        if ((parseFloat(j.pnlAmount) || 0) > 0 || (parseFloat(j.realizedR) || 0) > 0) setupMap[k].wins += 1;
                        setupMap[k].sumR += (parseFloat(j.realizedR) || 0);
                    });
                    const setupRows = Object.values(setupMap).sort((a, b) => b.sumR - a.sumR);

                    const mistakeMap = {};
                    sortedJ.forEach(j => {
                        const tags = Array.isArray(j.mistakes) ? j.mistakes : [];
                        const rVal = parseFloat(j.realizedR) || 0;
                        tags.forEach(t => {
                            const k = String(t || '').trim();
                            if (!k) return;
                            if (!mistakeMap[k]) mistakeMap[k] = { tag: k, count: 0, netR: 0 };
                            mistakeMap[k].count += 1;
                            mistakeMap[k].netR += rVal;
                        });
                    });
                    const mistakeRows = Object.values(mistakeMap).sort((a, b) => a.netR - b.netR);

                    return `
                        <div class="tw-section-card" id="tw-analytics-rcurve-card" style="margin-bottom:16px;">
                            <div class="tw-section-title" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                                <h3><i class="ph ph-trend-up" style="color:${curveColor};"></i> 누적 R-커브 (Equity R-Curve)</h3>
                                <span style="font-size:12px; color:var(--text-muted); font-family:monospace;">최고 +${peakR.toFixed(2)}R · 최대 R낙폭 ${maxDdR.toFixed(2)}R</span>
                            </div>
                            ${sortedJ.length > 0 ? `
                                <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:175px; display:block;" aria-label="누적 R 커브">
                                    <line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="rgba(148,163,184,0.4)" stroke-dasharray="4 3"/>
                                    <polygon points="${areaPts}" fill="${curveFill}"/>
                                    <polyline points="${polyPts}" fill="none" stroke="${curveColor}" stroke-width="2.4" stroke-linejoin="round"/>
                                    ${rPts.map((v, i) => i === 0 ? '' : `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.2" fill="${v >= rPts[i - 1] ? '#10b981' : '#ef4444'}"/>`).join('')}
                                    <text x="${padL - 6}" y="${padT + 5}" text-anchor="end" font-size="10" fill="${axisFill}">${maxY.toFixed(1)}R</text>
                                    ${showZeroLbl ? `<text x="${padL - 6}" y="${yZero + 3}" text-anchor="end" font-size="10" fill="${axisFill}">0R</text>` : ''}
                                    <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="${axisFill}">${minY.toFixed(1)}R</text>
                                    <text x="${padL}" y="${H - 5}" font-size="10" fill="${axisFill}">시작 (0건)</text>
                                    <text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="10" fill="${curveColor}" font-weight="700">${sortedJ.length}건 누적 ${accR >= 0 ? '+' : ''}${accR.toFixed(2)}R</text>
                                </svg>
                            ` : `<div style="padding:18px; text-align:center; color:var(--text-muted); font-size:12.5px;">매매일지에 완료된 거래를 1건 이상 등록하면 누적 R-커브가 자동으로 그려집니다.</div>`}
                        </div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(290px, 100%), 1fr)); gap:14px; margin-bottom:16px;">
                            <div class="tw-section-card" id="tw-analytics-setup-card" style="margin-bottom:0;">
                                <div class="tw-section-title">
                                    <h3><i class="ph ph-target" style="color:#38bdf8;"></i> 셋업(기법)별 승률 &amp; 누적 R</h3>
                                </div>
                                ${setupRows.length > 0 ? setupRows.map(s => {
                                    const wr = Math.round((s.wins / s.total) * 100);
                                    return `
                                        <div style="margin-bottom:10px;">
                                            <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
                                                <strong>${escTwHtml(s.name)} <span style="color:var(--text-muted); font-weight:500;">(${s.total}건)</span></strong>
                                                <span style="font-family:monospace; font-weight:700; color:${s.sumR >= 0 ? '#10b981' : '#ef4444'};">승률 ${wr}% · ${s.sumR >= 0 ? '+' : ''}${s.sumR.toFixed(2)}R</span>
                                            </div>
                                            <div style="height:7px; border-radius:999px; background:rgba(148,163,184,0.16); overflow:hidden;">
                                                <div style="width:${wr}%; height:100%; background:${wr >= 50 ? '#10b981' : '#f59e0b'};"></div>
                                            </div>
                                        </div>
                                    `;
                                }).join('') : `<div style="font-size:12px; color:var(--text-muted);">등록된 셋업 데이터가 없습니다.</div>`}
                            </div>

                            <div class="tw-section-card" id="tw-analytics-mistake-card" style="margin-bottom:0;">
                                <div class="tw-section-title">
                                    <h3><i class="ph ph-warning-octagon" style="color:#f87171;"></i> 실수 태그별 손실 R 비용</h3>
                                </div>
                                ${mistakeRows.length > 0 ? mistakeRows.map(m => `
                                    <div style="display:flex; justify-content:space-between; align-items:center; padding:7px 10px; border-radius:8px; background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.22); margin-bottom:7px; font-size:12.5px;">
                                        <span><strong>#${escTwHtml(m.tag)}</strong> <small style="color:var(--text-muted);">(${m.count}회 발생)</small></span>
                                        <span style="font-family:monospace; font-weight:800; color:${m.netR < 0 ? '#f87171' : '#10b981'};">${m.netR >= 0 ? '+' : ''}${m.netR.toFixed(2)}R</span>
                                    </div>
                                `).join('') : `<div style="font-size:12px; color:var(--text-muted);">아직 기록된 실수 태그가 없습니다. 매매일지 복기에서 실수 태그(뇌동매매·추격매수 등)를 체크하면 습관별 R 비용을 자동 집계합니다.</div>`}
                            </div>
                        </div>
                    `;
                })()}

                <!-- [Package T-4] R-배수 행동 코치 & 엣지 진단 (원칙준수 대조 · 보유기간/요일 · 연승/틸트 가드) -->
                ${(() => {
                    const skipLogs = getRealSkipLogs(db);
                    const buckets = [
                        { key: 'Yes', label: '✅ 원칙 완벽 준수 (Yes)', list: journal.filter(j => j.ruleCompliance === 'Yes') },
                        { key: 'Partial', label: '⚠️ 일부 타협 (Partial)', list: journal.filter(j => j.ruleCompliance === 'Partial') },
                        { key: 'No', label: '🚨 원칙 미준수/뇌동 (No)', list: journal.filter(j => j.ruleCompliance !== 'Yes' && j.ruleCompliance !== 'Partial') }
                    ];
                    const calcStat = (arr) => {
                        const n = arr.length;
                        if (!n) return { n: 0, wr: 0, avgR: 0, netR: 0 };
                        const w = arr.filter(x => (parseFloat(x.realizedR) || 0) > 0).length;
                        const s = arr.reduce((a, x) => a + (parseFloat(x.realizedR) || 0), 0);
                        return { n, wr: Math.round((w / n) * 100), avgR: s / n, netR: s };
                    };
                    const holdGroups = { '당일(0일)': [], '단기(1~5일)': [], '스윙(6일+)': [] };
                    const dowNames = ['일', '월', '화', '수', '목', '금', '토'];
                    const dowStats = dowNames.map(d => ({ d, n: 0, sumR: 0 }));
                    let maxWinStreak = 0, maxLossStreak = 0, curW = 0, curL = 0;
                    sortJournalChronological(journal).forEach(j => {
                        const r = parseFloat(j.realizedR) || 0;
                        if (r > 0) { curW++; curL = 0; if (curW > maxWinStreak) maxWinStreak = curW; }
                        else if (r < 0) { curL++; curW = 0; if (curL > maxLossStreak) maxLossStreak = curL; }
                        if (j.entryDate && j.exitDate) {
                            const entMs = parseIsoUtcMs(j.entryDate);
                            const extMs = parseIsoUtcMs(j.exitDate);
                            if (Number.isFinite(entMs) && Number.isFinite(extMs)) {
                                const diff = Math.round((extMs - entMs) / 86400000);
                                if (diff <= 0) holdGroups['당일(0일)'].push(j);
                                else if (diff <= 5) holdGroups['단기(1~5일)'].push(j);
                                else holdGroups['스윙(6일+)'].push(j);
                            }
                        }
                        const dRef = j.exitDate || j.entryDate;
                        if (dRef) {
                            const utcMs = parseIsoUtcMs(dRef);
                            if (Number.isFinite(utcMs)) {
                                const dow = new Date(utcMs).getUTCDay();
                                if (dow >= 0 && dow <= 6) { dowStats[dow].n++; dowStats[dow].sumR += r; }
                            }
                        }
                    });
                    const ht = computePortfolioHeatAndTilt();
                    return `
                        <div class="tw-section-card" id="tw-behavior-coach-card">
                            <div class="tw-section-title" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                                <h3><i class="ph ph-brain" style="color:#a78bfa;"></i> R-배수 행동 코치 & 엣지 진단</h3>
                                <span style="font-size:11.5px; color:var(--text-muted);">최대 연승 <b>${maxWinStreak}연승</b> · 최대 연패 <b>${maxLossStreak}연패</b> · 비진입 방어 <b>${skipLogs.length}회</b></span>
                            </div>
                            ${ht.curLossStreak >= 2 ? `
                                <div class="tw-tilt-alert" style="margin-bottom:12px;">
                                    🛡️ 틸트(Tilt) 방어 경보: 최근 ${ht.curLossStreak}연속 손실 중입니다. 1R 리스크 비중을 50%로 낮추고 A+ 셋업만 선별하세요.
                                </div>
                            ` : ''}
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:14px;">
                                <div>
                                    <div style="font-size:12px; font-weight:800; color:var(--text-muted); margin-bottom:8px;">① 원칙 준수 엣지 대조표 (뇌동매매 비용)</div>
                                    ${buckets.map(b => {
                                        const st = calcStat(b.list);
                                        return `
                                            <div class="tw-coach-row">
                                                <span>${b.label} <small style="color:var(--text-muted);">(${st.n}건)</small></span>
                                                <span class="${st.netR >= 0 ? 'tw-coach-pos' : 'tw-coach-neg'}" style="font-family:monospace; font-weight:800;">승률 ${st.wr}% · ${st.netR >= 0 ? '+' : ''}${st.netR.toFixed(2)}R</span>
                                            </div>
                                        `;
                                    }).join('')}
                                </div>
                                <div>
                                    <div style="font-size:12px; font-weight:800; color:var(--text-muted); margin-bottom:8px;">② 보유기간별 · 요일별 평균 R 성과</div>
                                    <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; margin-bottom:8px;">
                                        ${Object.entries(holdGroups).map(([lbl, arr]) => {
                                            const st = calcStat(arr);
                                            return `
                                                <div class="tw-coach-box">
                                                    <div style="font-size:11px; color:var(--text-muted);">${lbl}</div>
                                                    <div class="${st.avgR >= 0 ? 'tw-coach-pos' : 'tw-coach-neg'}" style="font-size:12.5px; font-weight:800; margin-top:2px;">${st.n ? (st.avgR >= 0 ? '+' : '') + st.avgR.toFixed(2) + 'R' : '-'}</div>
                                                    <div style="font-size:10.5px; color:var(--text-muted);">${st.n}건 · ${st.wr}%</div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                    ${(() => {
                                        const _hasWknd = (dowStats[0] && dowStats[0].n > 0) || (dowStats[6] && dowStats[6].n > 0);
                                        const _dowList = _hasWknd ? [dowStats[1], dowStats[2], dowStats[3], dowStats[4], dowStats[5], dowStats[6], dowStats[0]] : dowStats.slice(1, 6);
                                        return `<div style="display:grid; grid-template-columns:repeat(${_dowList.length}, 1fr); gap:5px;">` + _dowList.map(x => `
                                            <div class="tw-coach-dow-box ${x.n ? (x.sumR >= 0 ? 'pos' : 'neg') : 'empty'}">
                                                <div style="font-weight:700;">${x.d}</div>
                                                <div class="${x.n ? (x.sumR >= 0 ? 'tw-coach-pos' : 'tw-coach-neg') : ''}" style="font-family:monospace; font-weight:800;">${x.n ? (x.sumR >= 0 ? '+' : '') + x.sumR.toFixed(1) + 'R' : '-'}</div>
                                            </div>
                                        `).join('') + '</div>';
                                    })()}
                                </div>
                            </div>
                        </div>
                    `;
                })()}

                <!-- [U4] 1,000회 몬테카를로 파산확률(Risk-of-Ruin) & Half-Kelly 최적 1R 비중 카드 -->
                <div class="tw-section-card" id="tw-mc-ruin-card">
                    <div class="tw-section-title" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <h3><i class="ph ph-dice-five" style="color:#38bdf8;"></i> 몬테카를로 파산확률(Risk-of-Ruin) &amp; Half-Kelly 최적 1R 진단</h3>
                        ${totalTrades >= 5 ? `<button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-mc-rerun"><i class="ph ph-arrows-clockwise"></i> 1,000회 재시뮬레이션</button>` : `<span class="tw-badge tw-badge-status-draft">${totalTrades} / 5건 누적 중</span>`}
                    </div>
                    <div id="tw-mc-ruin-body"></div>
                </div>

                <!-- 분석 인사이트 & 피드백 루프 -->
                <div class="tw-section-card">
                    <div class="tw-section-title">
                        <h3><i class="ph ph-lightbulb"></i> 핵심 인사이트 & 다음 집중 과제</h3>
                    </div>

                    <div class="tw-alert-box tw-alert-success" style="margin-bottom:20px;">
                        <div>
                            <strong>💡 다자바타 매매 진단:</strong>
                            ${totalTrades >= 3 ? 
                                `현재 ${totalTrades}건의 기록 분석 결과, 원칙 준수 거래(Yes)의 평균 손익비가 우수합니다. 실수를 줄이고 진입 전 1R 손익비를 사전 계산하는 루틴을 계속 유지하세요.` : 
                                `기록이 누적되면(최소 5건 이상) 반복된 실수 패턴과 유리한 셋업 기법을 자동으로 진단해 드립니다.`}
                        </div>
                    </div>

                    <div class="tw-form-group">
                        <label>다음 매매에서 반드시 개선할 단 하나의 과제 (Refine)</label>
                        <div style="display:flex; gap:10px; flex-wrap:wrap;">
                            <div class="tw-input-wrapper" style="flex:1; min-width:220px;">
                                <input type="text" id="analytics-next-focus" value="${escTwHtml(db.profile.nextFocusTask || '')}" placeholder="예: 뇌동 추격 매수 금지, 손절가 무조건 지키기">
                            </div>
                            <button class="tw-btn tw-btn-primary" id="btn-save-analytics-focus">집중 과제 저장</button>
                        </div>
                        <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">
                            * 여기에 저장된 과제는 '트레이딩 룸' 메인 상단 배너에 실시간으로 표시됩니다.
                        </div>
                    </div>
                </div>
            `;

            // [U4] 몬테카를로 1,000회 파산확률(20% DD) & Half-Kelly 카드 렌더러
            const renderMonteCarloCard = () => {
                const mcBody = container.querySelector('#tw-mc-ruin-body');
                if (!mcBody) return;
                if (totalTrades < 5) {
                    const pct = Math.min(100, Math.round((totalTrades / 5) * 100));
                    mcBody.innerHTML = `
                        <div class="tw-mc-guide-box">
                            <p style="margin:0 0 8px; font-size:13px; line-height:1.55;">
                                <strong>최소 5건 이상의 실전 매매일지</strong>가 누적되면, 고객님의 실제 승률과 R-배수 분포를 바탕으로
                                <strong>1,000회 부트스트랩 몬테카를로 시뮬레이션(향후 50회 매매)</strong>과 <strong>Half-Kelly 최적 1R%</strong>를 자동 산출합니다.
                            </p>
                            <div class="tw-mc-prog-track"><div class="tw-mc-prog-fill" style="width:${pct}%;"></div></div>
                            <div style="font-size:11.5px; color:var(--text-muted); margin-top:6px;">현재 실전 완료 매매: <strong>${totalTrades}건</strong> (남은 필요 기록: ${5 - totalTrades}건)</div>
                        </div>
                    `;
                    return;
                }
                const rSeries = sortJournalChronological(journal).map(j => parseFloat(j.realizedR) || 0);
                const winRs = rSeries.filter(r => r > 0);
                const lossRs = rSeries.filter(r => r < 0).map(r => Math.abs(r));
                const pWin = winRs.length / rSeries.length;
                const pLoss = lossRs.length / rSeries.length;
                const pActive = pWin + pLoss;
                const avgWinR = winRs.length > 0 ? (winRs.reduce((a, b) => a + b, 0) / winRs.length) : 0;
                const avgLossR = lossRs.length > 0 ? (lossRs.reduce((a, b) => a + b, 0) / lossRs.length) : 0;
                const curRiskPct = Math.max(0.1, Number((db.profile && db.profile.defaultRiskPercent) || 1.0));
                const riskFrac = curRiskPct / 100;

                // H-02: 본절(0R) 거래는 패배로 페널티하지 않으며, 손실 표본 0건 시 -1.0R 가상 손실 대신 보수적 상한 적용
                let fullKellyPct = 0;
                let halfKellyPct = 0;
                let kellySubText = '';
                if (lossRs.length === 0) {
                    const cappedFrac = Math.min(0.02, pWin * 0.02);
                    halfKellyPct = Number((cappedFrac * 100).toFixed(2));
                    fullKellyPct = Number((cappedFrac * 200).toFixed(2));
                    kellySubText = `손실 표본 0건 → 보수적 상한 적용 · 승률 ${(pWin * 100).toFixed(0)}% · 평균 +${avgWinR.toFixed(2)}R`;
                } else {
                    if (avgWinR > 0 && avgLossR > 0 && pActive > 0) {
                        const rawK = ((pWin * avgWinR) - (pLoss * avgLossR)) / (pActive * avgWinR * avgLossR);
                        fullKellyPct = Math.max(0, Math.min(25, rawK * 100));
                    }
                    halfKellyPct = Number((fullKellyPct / 2).toFixed(2));
                    kellySubText = `Full-Kelly ${fullKellyPct.toFixed(2)}% · 승률 ${(pWin * 100).toFixed(0)}% · 평균 +${avgWinR.toFixed(2)}R / -${avgLossR.toFixed(2)}R`;
                }

                // 1,000회 부트스트랩 몬테카를로 (향후 50회 매매, 현재 1R 비중 기준) + 분위수 팬 차트(p10/p50/p90)
                const TRIALS = 1000;
                const HORIZON = 50;
                const maxDDs = [];
                const finalRets = [];
                const stepBuckets = Array.from({ length: HORIZON + 1 }, () => []);
                let ruin20Cnt = 0;
                for (let t = 0; t < TRIALS; t++) {
                    let eq = 1.0, peak = 1.0, maxDd = 0;
                    stepBuckets[0].push(0);
                    for (let s = 0; s < HORIZON; s++) {
                        const sampledR = rSeries[Math.floor(Math.random() * rSeries.length)];
                        eq *= Math.max(0.01, 1 + sampledR * riskFrac);
                        if (eq > peak) peak = eq;
                        const dd = (peak - eq) / peak;
                        if (dd > maxDd) maxDd = dd;
                        stepBuckets[s + 1].push((eq - 1) * 100);
                    }
                    if (maxDd >= 0.20) ruin20Cnt++;
                    maxDDs.push(maxDd * 100);
                    finalRets.push((eq - 1) * 100);
                }
                const p10Curve = [], p50Curve = [], p90Curve = [];
                for (let s = 0; s <= HORIZON; s++) {
                    stepBuckets[s].sort((a, b) => a - b);
                    p10Curve.push(stepBuckets[s][Math.floor(TRIALS * 0.10)]);
                    p50Curve.push(stepBuckets[s][Math.floor(TRIALS * 0.50)]);
                    p90Curve.push(stepBuckets[s][Math.floor(TRIALS * 0.90)]);
                }
                const fanW = 680, fanH = 138, fPadL = 46, fPadR = 14, fPadT = 12, fPadB = 20;
                const fMin = Math.min(-10, ...p10Curve);
                const fMax = Math.max(10, ...p90Curve);
                const fxOf = (i) => fPadL + (i / HORIZON) * (fanW - fPadL - fPadR);
                const fyOf = (v) => fPadT + (1 - (v - fMin) / Math.max(1e-6, fMax - fMin)) * (fanH - fPadT - fPadB);
                const fAxis = document.body.classList.contains('light-theme') ? '#475569' : '#94a3b8';
                const pts90 = p90Curve.map((v, i) => `${fxOf(i).toFixed(1)},${fyOf(v).toFixed(1)}`).join(' ');
                const pts50 = p50Curve.map((v, i) => `${fxOf(i).toFixed(1)},${fyOf(v).toFixed(1)}`).join(' ');
                const pts10 = p10Curve.map((v, i) => `${fxOf(i).toFixed(1)},${fyOf(v).toFixed(1)}`).join(' ');
                const fanPoly = `${pts90} ${p10Curve.slice().reverse().map((v, i) => `${fxOf(HORIZON - i).toFixed(1)},${fyOf(v).toFixed(1)}`).join(' ')}`;

                maxDDs.sort((a, b) => a - b);
                finalRets.sort((a, b) => a - b);
                const ruin20Prob = (ruin20Cnt / TRIALS) * 100;
                const medDd = maxDDs[Math.floor(TRIALS * 0.5)];
                const p95Dd = maxDDs[Math.floor(TRIALS * 0.95)];
                const medRet = finalRets[Math.floor(TRIALS * 0.5)];
                const riskStatus = halfKellyPct <= 0
                    ? '기대값이 음수(-)입니다. 비중 확대 대신 셋업·원칙 점검이 우선입니다.'
                    : (curRiskPct > halfKellyPct
                        ? `현재 1R(${curRiskPct}%)이 Half-Kelly 권장(${halfKellyPct}%)보다 높습니다. 비중을 ${halfKellyPct}% 이하로 낮추면 파산 리스크가 급감합니다.`
                        : `현재 1R(${curRiskPct}%)은 Half-Kelly 권장(${halfKellyPct}%) 이내의 안전한 복리 성장 구간입니다.`);

                mcBody.innerHTML = `
                    <div class="tw-mc-kpi-grid">
                        <div class="tw-mc-kpi">
                            <span class="mc-lbl">20% 낙폭(Ruin) 도달 확률</span>
                            <strong class="mc-val ${ruin20Prob >= 20 ? 'neg' : (ruin20Prob >= 5 ? 'tw-mc-warn' : 'pos')}">${ruin20Prob.toFixed(1)}%</strong>
                            <span class="mc-sub">향후 50회 매매 · 1R=${curRiskPct}% 기준</span>
                        </div>
                        <div class="tw-mc-kpi">
                            <span class="mc-lbl">예상 최대낙폭 (중앙값 / 최악 5%)</span>
                            <strong class="mc-val neg">-${medDd.toFixed(1)}% / -${p95Dd.toFixed(1)}%</strong>
                            <span class="mc-sub">1,000회 부트스트랩 분포</span>
                        </div>
                        <div class="tw-mc-kpi">
                            <span class="mc-lbl">Half-Kelly 권장 1R 비중</span>
                            <strong class="mc-val pos">${halfKellyPct.toFixed(2)}%</strong>
                            <span class="mc-sub">${kellySubText}</span>
                        </div>
                        <div class="tw-mc-kpi">
                            <span class="mc-lbl">50회 매매 후 중앙값 수익률</span>
                            <strong class="mc-val ${medRet >= 0 ? 'pos' : 'neg'}">${medRet >= 0 ? '+' : ''}${medRet.toFixed(1)}%</strong>
                            <span class="mc-sub">실제 R 분포 복원추출 시뮬레이션</span>
                        </div>
                    </div>
                    <div class="tw-mc-fan-wrap">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px; font-size:11px; color:${fAxis};">
                            <strong>📈 향후 50회 매매 자산 경로 분위수 (P90 상위 · P50 중앙 · P10 하위)</strong>
                            <span style="font-family:monospace;">P90 ${p90Curve[HORIZON] >= 0 ? '+' : ''}${p90Curve[HORIZON].toFixed(1)}% · P50 ${p50Curve[HORIZON] >= 0 ? '+' : ''}${p50Curve[HORIZON].toFixed(1)}% · P10 ${p10Curve[HORIZON] >= 0 ? '+' : ''}${p10Curve[HORIZON].toFixed(1)}%</span>
                        </div>
                        <svg viewBox="0 0 ${fanW} ${fanH}" width="100%" style="max-height:142px; display:block;" aria-label="몬테카를로 50회 자산 경로 팬 차트">
                            <line x1="${fPadL}" y1="${fyOf(0).toFixed(1)}" x2="${fanW - fPadR}" y2="${fyOf(0).toFixed(1)}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="4 3"/>
                            <polygon points="${fanPoly}" fill="rgba(56,189,248,0.14)"/>
                            <polyline points="${pts90}" fill="none" stroke="#10b981" stroke-width="1.6" stroke-dasharray="4 3"/>
                            <polyline points="${pts50}" fill="none" stroke="#38bdf8" stroke-width="2.4"/>
                            <polyline points="${pts10}" fill="none" stroke="#f87171" stroke-width="1.6" stroke-dasharray="4 3"/>
                            <text x="${fPadL - 5}" y="${fPadT + 5}" text-anchor="end" font-size="9.5" fill="${fAxis}">${fMax.toFixed(0)}%</text>
                            <text x="${fPadL - 5}" y="${fyOf(0) + 3}" text-anchor="end" font-size="9.5" fill="${fAxis}">0%</text>
                            <text x="${fPadL - 5}" y="${fanH - fPadB}" text-anchor="end" font-size="9.5" fill="${fAxis}">${fMin.toFixed(0)}%</text>
                            <text x="${fPadL}" y="${fanH - 4}" font-size="9.5" fill="${fAxis}">현재 (0회)</text>
                            <text x="${fanW - fPadR}" y="${fanH - 4}" text-anchor="end" font-size="9.5" fill="${fAxis}">50회 매매 후</text>
                        </svg>
                    </div>
                    <div class="tw-mc-advice">${escTwHtml(riskStatus)}</div>
                `;
            };
            renderMonteCarloCard();
            const mcRerunBtn = container.querySelector('#btn-mc-rerun');
            if (mcRerunBtn) mcRerunBtn.addEventListener('click', renderMonteCarloCard);

            const rCardBtn = container.querySelector('#btn-analytics-ronly-card');
            if (rCardBtn) {
                rCardBtn.addEventListener('click', () => {
                    if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                        const compliantCnt = journal.filter(j => j.ruleCompliance === 'Yes').length;
                        const compRate = totalTrades > 0 ? Math.round((compliantCnt / totalTrades) * 100) : 100;
                        const setupSums = {};
                        journal.forEach(j => {
                            const k = j.setup || '일반';
                            setupSums[k] = (setupSums[k] || 0) + (parseFloat(j.realizedR) || 0);
                        });
                        const bestSetup = Object.entries(setupSums).sort((a, b) => b[1] - a[1])[0];
                        let acc = 0;
                        const rCurve = [0, ...sortJournalChronological(journal).map(j => { acc += (parseFloat(j.realizedR) || 0); return Number(acc.toFixed(2)); })];
                        window.DajavataSuite.openSnapshotModal('analytics', {
                            totalTrades,
                            winRate,
                            netR: Number(netR.toFixed(2)),
                            expectancy,
                            profitFactor,
                            complianceRate: compRate,
                            bestSetup: bestSetup ? `${bestSetup[0]} (${bestSetup[1] >= 0 ? '+' : ''}${bestSetup[1].toFixed(1)}R)` : '데이터 축적 중',
                            rCurve
                        });
                    } else {
                        alert('스냅샷 스튜디오를 불러오는 중입니다.');
                    }
                });
            }

            container.querySelector('#btn-save-analytics-focus').addEventListener('click', () => {
                const val = container.querySelector('#analytics-next-focus').value.trim();
                const db = Storage.load();
                db.profile.nextFocusTask = val;
                Storage.save(db);
                alert("다음 집중 과제가 성공적으로 저장되었습니다!");
            });
        },

        // 6. 데이터 보관함 & 설정 (Local-First Data Vault)
        renderVault(container) {
            const db = Storage.load();
            const plansCount = (db.plans || []).length;
            const journalCount = getRealJournal(db).length;
            const skipCount = getRealSkipLogs(db).length;

            container.innerHTML = `
                <div class="tw-header">
                    <div class="tw-header-left">
                        <div class="tw-eyebrow"><i class="ph ph-hard-drive"></i> DATA VAULT</div>
                        <h2 class="tw-calc-h2">데이터 보관함 & 백업 설정</h2>
                        <p class="tw-desc">"기록은 오직 고객님의 브라우저 내부에만 안전하게 저장됩니다."</p>
                    </div>
                </div>

                ${renderRiskProfileBarHtml(db.profile || {}, 'vault-rp')}

                <div class="tw-section-card">
                    <div class="tw-section-title">
                        <h3><i class="ph ph-shield-check"></i> 로컬 퍼스트(Local-First) 저장 상태</h3>
                    </div>

                    <p style="font-size:13px; color:var(--text-muted); line-height:1.6; margin-bottom:12px;">
                        다자바타 트레이더 룸은 개인의 민감한 자산 및 매매 내역을 외부 서버로 전송하지 않습니다.<br>
                        모든 데이터는 브라우저 내부 독립 저장소(LocalStorage)에 안전하게 보관됩니다.
                    </p>
                    ${(() => {
                        try {
                            const lr = JSON.parse(localStorage.getItem('dajavata_vault_last_receipt_v1') || 'null');
                            if (!lr || !lr.at) return '';
                            let dtStr = '';
                            try {
                                const dObj = new Date(lr.at);
                                if (!isNaN(dObj.getTime())) {
                                    const kst = new Date(dObj.getTime() + 9 * 3600000);
                                    dtStr = `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}-${String(kst.getUTCDate()).padStart(2, '0')} ${String(kst.getUTCHours()).padStart(2, '0')}:${String(kst.getUTCMinutes()).padStart(2, '0')} KST`;
                                }
                            } catch (e) {}
                            if (!dtStr) dtStr = String(lr.at).replace('T', ' ').slice(0, 16) + ' UTC';
                            return `<div id="tw-vault-last-receipt-badge" style="margin-bottom:14px; font-size:11.5px; padding:6px 10px; border-radius:7px; border:1px solid rgba(16,185,129,0.32); background:rgba(16,185,129,0.07); color:var(--text-main);">🧾 <b>최근 복원 검증 영수증:</b> ${escTwHtml(dtStr)} · ${lr.applied}/${lr.requested}개 모듈 재조회 확인${lr.failedCount ? ` (실패 ${lr.failedCount}개 보존)` : ' 완료'}</div>`;
                        } catch (e) { return ''; }
                    })()}

                    <div class="tw-calc-result-row">
                        <span class="k">저장된 매매 시나리오</span>
                        <span class="v">${plansCount} 건</span>
                    </div>
                    <div class="tw-calc-result-row">
                        <span class="k">저장된 실전 매매일지</span>
                        <span class="v">${journalCount} 건</span>
                    </div>
                    <div class="tw-calc-result-row">
                        <span class="k">저장된 뇌동 방지 비진입 기록</span>
                        <span class="v">${skipCount} 건</span>
                    </div>

                    <div style="margin-top:16px; border-top:1px solid rgba(148,163,184,0.16); padding-top:12px;">
                        <div style="font-size:12.5px; font-weight:800; margin-bottom:8px;">📦 전체 워크스페이스 모듈별 저장 현황 (Vault v3 · ${Storage.WORKSPACE_VAULT_KEYS.length}개 저장소)</div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:6px;">
                            ${(() => {
                                const liveStores = Storage.collectWorkspaceStores();
                                return Storage.WORKSPACE_VAULT_KEYS.map((spec) => {
                                    let cntTxt = '비어있음';
                                    let kb = '0 KB';
                                    try {
                                        if (Object.prototype.hasOwnProperty.call(liveStores, spec.key)) {
                                            const val = liveStores[spec.key];
                                            cntTxt = Storage.describeStoreValue(spec, val);
                                            const serialized = typeof val === 'string' ? val : JSON.stringify(val);
                                            kb = serialized ? (new Blob([serialized]).size / 1024).toFixed(1) + ' KB' : '0 KB';
                                        }
                                    } catch (e) { cntTxt = '저장됨'; }
                                    return `<div data-vault-stat-key="${escHtml(spec.key)}" style="display:flex; justify-content:space-between; gap:8px; font-size:11.5px; padding:6px 9px; border-radius:7px; border:1px solid rgba(148,163,184,0.16);"><span>${escHtml(spec.label)}</span><span class="tw-vault-stat-val" style="font-family:monospace; color:var(--text-muted); white-space:nowrap;">${escHtml(cntTxt)} · ${kb}</span></div>`;
                                }).join('');
                            })()}
                        </div>
                    </div>

                    ${(() => {
                        let lsBytes = 0;
                        try {
                            for (let i = 0; i < localStorage.length; i++) {
                                const k = localStorage.key(i);
                                const v = localStorage.getItem(k);
                                lsBytes += ((k ? k.length : 0) + (v ? v.length : 0)) * 2;
                            }
                        } catch (e) {}
                        const lsKb = (lsBytes / 1024).toFixed(1);
                        const quotaPct = Math.min(100, Math.round((lsBytes / (5 * 1024 * 1024)) * 100));
                        const barCol = quotaPct >= 80 ? '#ef4444' : (quotaPct >= 55 ? '#f59e0b' : '#10b981');
                        const rbCnt = Storage.loadRollbackSnapshots().length;
                        return `
                            <div style="margin-top:14px; padding:10px 12px; border-radius:9px; border:1px solid rgba(148,163,184,0.2); background:rgba(148,163,184,0.06);">
                                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:12px; margin-bottom:6px;">
                                    <span><strong>💾 로컬 저장공간 헬스 미터</strong> (localStorage ${lsKb} KB / ~5,120 KB · ${quotaPct}%)</span>
                                    ${rbCnt > 0 ? `<button type="button" class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-clear-rollback-slots" style="padding:3px 9px; font-size:11px;">🧹 롤백 슬롯 정리 (${rbCnt})</button>` : '<span style="font-size:11px; color:var(--text-muted);">롤백 슬롯 0/3</span>'}
                                </div>
                                <div style="height:6px; border-radius:999px; background:rgba(148,163,184,0.22); overflow:hidden;">
                                    <div style="height:100%; width:${quotaPct}%; background:${barCol}; border-radius:999px;"></div>
                                </div>
                            </div>
                        `;
                    })()}
                    <div style="margin-top:16px;">
                        <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-request-persist">
                            <i class="ph ph-lock-key"></i> 브라우저 영구 저장소 권한 요청
                        </button>
                    </div>
                </div>

                <div class="tw-section-card">
                    <div class="tw-section-title">
                        <h3><i class="ph ph-floppy-disk"></i> 데이터 백업 및 복구 (Vault v3 · Diff 선택 복원 · 3슬롯 자동 롤백)</h3>
                    </div>

                    <p style="font-size:13px; color:var(--text-muted); line-height:1.6; margin-bottom:16px;">
                        인터넷 사용 기록 삭제나 기기 변경 시에도 기록을 잃어버리지 않도록 정기적으로 JSON 백업 파일을 다운로드하세요.<br>
                        <strong>[전체 워크스페이스 통합 백업 (v3)]</strong>는 매매일지·워치리스트·차트 작도·퀀트랩 지표·조건검색식·X-Ray·루틴·종목메모·북마크 등 전체 ${Storage.WORKSPACE_VAULT_KEYS.length}개 저장소를 1개 파일로 백업하며, 복원 시 모듈별 Diff 비교와 직전 자동 롤백을 지원합니다.
                    </p>

                    <div style="display:flex; flex-wrap:wrap; gap:12px;">
                        <button class="tw-btn tw-btn-primary" id="btn-export-workspace-v2">
                            <i class="ph ph-package"></i> 전체 워크스페이스 통합 백업 (Vault v3)
                        </button>

                        <button class="tw-btn tw-btn-secondary" id="btn-export-json">
                            <i class="ph ph-download-simple"></i> 매매일지 단독 백업 (v1)
                        </button>

                        <button class="tw-btn tw-btn-secondary" id="btn-export-csv">
                            <i class="ph ph-file-csv"></i> 엑셀용 CSV 매매일지 내보내기
                        </button>

                        <button type="button" class="tw-btn tw-btn-secondary" id="btn-export-notes-md">
                            <i class="ph ph-file-md"></i> 📥 종목 노트 Obsidian(.md) 내보내기
                        </button>

                        <label class="tw-btn tw-btn-secondary" style="margin:0; cursor:pointer;">
                            <i class="ph ph-upload-simple"></i> JSON 백업 파일 복원 (v1·v2·v3 호환)
                            <input type="file" id="input-import-json" accept=".json" style="display:none;">
                        </label>

                        ${(() => {
                            const rbList = Storage.loadRollbackSnapshots();
                            const latestRb = rbList[0];
                            const rbTitle = latestRb ? `최근 자동 스냅샷: ${new Date(latestRb.createdAt).toLocaleString()} (총 ${rbList.length}/3 슬롯)` : '백업 복원 실행 시 직전 상태가 자동 보관됩니다';
                            return `
                                <button type="button" class="tw-btn tw-btn-secondary" id="btn-vault-rollback" title="${escHtml(rbTitle)}" ${latestRb ? '' : 'disabled style="opacity:0.55; cursor:not-allowed;"'}>
                                    <i class="ph ph-arrow-u-up-left"></i> ↩ 직전 백업으로 롤백${rbList.length ? ` (${rbList.length})` : ''}
                                </button>
                            `;
                        })()}
                    </div>
                </div>

                <div class="tw-section-card" style="border-color: rgba(249, 77, 93, 0.3);">
                    <div class="tw-section-title">
                        <h3 style="color:var(--pos);"><i class="ph ph-warning-octagon"></i> 데이터 초기화</h3>
                    </div>
                    <p style="font-size:13px; color:var(--text-muted); margin-bottom:16px;">
                        트레이더 룸(매매 시나리오·일지·체크리스트)만 초기화하거나, 워치리스트·차트 작도·조건검색식·X-Ray까지 포함한 전체 워크스페이스를 선택적으로 초기화할 수 있습니다.
                    </p>
                    <div style="display:flex; flex-wrap:wrap; gap:10px;">
                        <button class="tw-btn tw-btn-danger tw-btn-sm" id="btn-reset-all">
                            <i class="ph ph-trash"></i> 트레이더 룸 데이터만 초기화
                        </button>
                        <button class="tw-btn tw-btn-secondary tw-btn-sm" id="btn-reset-workspace-all" style="border-color:rgba(249,77,93,0.4); color:var(--pos);">
                            <i class="ph ph-bomb"></i> 전체 워크스페이스(Vault v3 전체) 초기화
                        </button>
                    </div>
                </div>
            `;

            // [v136 P1-11] Hydrate IDB-only formula vault stat cell asynchronously when ChartFormulaVault is unloaded
            if (!window.ChartFormulaVault) {
                const fStatCell = container.querySelector('[data-vault-stat-key="dajavata_formula_vault_v1"] .tw-vault-stat-val');
                if (fStatCell && fStatCell.textContent.includes('비어있음')) {
                    Storage.readFormulaVaultIdbFallback().then((idbObj) => {
                        if (!idbObj) return;
                        const spec = Storage.WORKSPACE_VAULT_KEYS.find(s => s.key === 'dajavata_formula_vault_v1');
                        const txt = Storage.describeStoreValue(spec, idbObj);
                        const kb = (new Blob([JSON.stringify(idbObj)]).size / 1024).toFixed(1) + ' KB';
                        fStatCell.textContent = `${txt} · ${kb}`;
                    }).catch(() => {});
                }
            }

            const vRpSaveBtn = container.querySelector('#vault-rp-save-btn');
            hydrateFxRateAsync((meta) => refreshRiskProfileFxBadges(container, meta));
            if (vRpSaveBtn) {
                vRpSaveBtn.addEventListener('click', () => {
                    const dbNow = Storage.load();
                    const p = dbNow.profile || {};
                    const krwCap = Math.max(100000, parseRiskCapVal(container.querySelector('#vault-rp-krw-cap')?.value, 10000000, 100000));
                    const usdCap = Math.max(0, parseRiskCapVal(container.querySelector('#vault-rp-usd-cap')?.value, 10000, 0));
                    const totalsNow = computeJournalRealizedTotals(dbNow);
                    const capEdited = krwCap !== Number(p.accountBalance) || usdCap !== Number(p.usdAccountBalance);
                    dbNow.profile = Object.assign(p, {
                        accountBalance: krwCap,
                        usdAccountBalance: usdCap,
                        defaultRiskPercent: Math.max(0.1, Math.min(10, parseFloat(container.querySelector('#vault-rp-def-r')?.value) || 1.0)),
                        maxHeatPct: Math.max(1, Math.min(30, parseFloat(container.querySelector('#vault-rp-max-heat')?.value) || 5.0)),
                        dailyLossLimitR: Math.max(0.5, Math.min(10, parseFloat(container.querySelector('#vault-rp-daily-lim')?.value) || 2.0))
                    }, capEdited ? {
                        syncedJournalPnlKrw: totalsNow.krwPnl,
                        syncedJournalPnlUsd: totalsNow.usdPnl
                    } : {});
                    Storage.save(dbNow);
                    alert('✅ 계좌 리스크 가드레일 프로필이 저장되었습니다.');
                });
            }
            bindRiskProfileSyncPnl(container, 'vault-rp');

            const btnClearRb = container.querySelector('#btn-clear-rollback-slots');
            if (btnClearRb) {
                btnClearRb.addEventListener('click', () => {
                    if (!confirm('저장된 복원 전 자동 롤백 슬롯을 비워 브라우저 저장공간을 확보할까요?')) return;
                    try { localStorage.removeItem(Storage.ROLLBACK_KEY); } catch (e) {}
                    this.renderVault(container);
                });
            }
            container.querySelector('#btn-request-persist').addEventListener('click', () => Storage.requestPersist());
            const v2Btn = container.querySelector('#btn-export-workspace-v2');
            if (v2Btn) v2Btn.addEventListener('click', () => Storage.exportWorkspaceV2());
            const rbBtn = container.querySelector('#btn-vault-rollback');
            if (rbBtn) rbBtn.addEventListener('click', () => Storage.rollbackLatest(() => this.renderVault(container)));
            container.querySelector('#btn-export-json').addEventListener('click', () => Storage.exportJSON());
            container.querySelector('#btn-export-csv').addEventListener('click', () => Storage.exportCSV());
            const exportMdBtn = container.querySelector('#btn-export-notes-md');
            if (exportMdBtn) {
                exportMdBtn.addEventListener('click', () => {
                    if (typeof window.dajavataExportNotesMarkdown === 'function') {
                        window.dajavataExportNotesMarkdown();
                    } else {
                        alert('종목 노트 내보내기 모듈을 불러오는 중입니다. 잠시 후 다시 시도해주세요.');
                    }
                });
            }

            const fileInp = container.querySelector('#input-import-json');
            fileInp.addEventListener('change', (e) => {
                if (e.target.files && e.target.files[0]) {
                    Storage.importJSON(e.target.files[0], () => {
                        this.renderVault(container);
                    });
                }
                e.target.value = '';
            });

            container.querySelector('#btn-reset-all').addEventListener('click', () => {
                if (confirm("트레이더 룸의 매매 시나리오·매매일지·체크리스트 데이터를 삭제하고 초기화하시겠습니까? (워치리스트·차트작도는 유지됩니다)")) {
                    localStorage.removeItem(DB_KEY);
                    alert("트레이더 룸 데이터가 초기화되었습니다.");
                    this.renderVault(container);
                }
            });

            const resetWsBtn = container.querySelector('#btn-reset-workspace-all');
            if (resetWsBtn) {
                resetWsBtn.addEventListener('click', async () => {
                    if (confirm("경고: 매매일지·워치리스트·차트 작도·조건검색식·X-Ray·계산기·루틴 설정 등 전체 워크스페이스 데이터를 모두 삭제하시겠습니까?")) {
                        Storage.WORKSPACE_VAULT_KEYS.forEach(({ key }) => {
                            try { localStorage.removeItem(key); } catch (e) {}
                        });
                        try { localStorage.removeItem('dajavata_formula_meta_v1'); } catch (e) {}
                        try { localStorage.removeItem('dajavata_vault_last_receipt_v1'); } catch (e) {}
                        try { localStorage.removeItem(Storage.ROLLBACK_KEY); } catch (e) {}
                        try { localStorage.removeItem('dajavata_trader_last_backup_ts'); } catch (e) {}
                        window.DajavataVaultReceiptLast = null;
                        if (window.DajavataDrawingsVault && typeof window.DajavataDrawingsVault.importAll === 'function') {
                            try { await window.DajavataDrawingsVault.importAll({ _schema: 'dajavata_drawings_v2', order: [], items: {} }, { merge: false }); } catch (e) {}
                        }
                        if (window.ChartFormulaVault && typeof window.ChartFormulaVault.resetAll === 'function') {
                            try { window.ChartFormulaVault.resetAll(); } catch (e) {}
                        }
                        try {
                            await Promise.all([
                                Storage.clearIdbDatabaseStore('dajavata_drawings_idb_v1', 'drawings'),
                                Storage.clearIdbDatabaseStore('dajavata_formula_vault_idb_v1', 'formulas')
                            ]);
                        } catch (e) {}
                        if (window.DajavataSuite && typeof window.DajavataSuite.reloadFromStorage === 'function') {
                            window.DajavataSuite.reloadFromStorage();
                        }
                        try {
                            window.dispatchEvent(new CustomEvent('dajavata:vault-restored', { detail: { keys: [], reset: true } }));
                            window.dispatchEvent(new CustomEvent('dajavata:thesis-checks-updated', { detail: { source: 'vault-reset' } }));
                            window.dispatchEvent(new CustomEvent('dajavata:watchlist-updated', { detail: { source: 'vault-reset' } }));
                            window.dispatchEvent(new CustomEvent('dajavata:theme-cap-updated', { detail: { cap: 40, source: 'vault-reset' } }));
                        } catch (e) {}
                        alert("전체 워크스페이스 데이터가 초기화되었습니다.");
                        this.renderVault(container);
                    }
                });
            }
        }
    };

    // -------------------------------------------------------------
    // CONTROLLER & ROUTER
    // -------------------------------------------------------------
    window.TraderRoom = {
        currentView: 'trader-today',

        exportWorkspaceV2() { Storage.exportWorkspaceV2(); },
        getLiveUsdKrw() { return getLiveUsdKrw(); },
        getUsdKrwMeta() { return getUsdKrwMeta(); },
        hydrateFxRateAsync(cb) { return hydrateFxRateAsync(cb); },

        // [P1-03] 차트/브리핑→리스크 계산기 전송 핸드오프 세션 저장/복원 (민감 수치 URL 미노출)
        _saveCalcHandoff(params) {
            if (!params || typeof params !== 'object') return null;
            const hasPayload = Number(params.entryPrice) > 0 || Number(params.stopPrice || params.stopLoss) > 0 || Number(params.targetPrice) > 0 || Number(params.riskMultiplier) > 0 || Number(params.riskValue) > 0 || !!(params.stockName || params.symbol || params.code);
            if (!hasPayload) return null;
            const token = 'ho_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
            const safePayload = {
                assetType: params.assetType || '',
                currency: params.currency || '',
                stockName: params.stockName || params.name || '',
                symbol: params.symbol || params.code || '',
                code: params.code || params.symbol || '',
                market: params.market || '',
                direction: params.direction || 'Long',
                timeframe: params.timeframe || '',
                source: params.source || '',
                atrEstimated: !!params.atrEstimated,
                entryPrice: Number(params.entryPrice) || 0,
                stopPrice: Number(params.stopPrice != null ? params.stopPrice : params.stopLoss) || 0,
                targetPrice: Number(params.targetPrice) || 0,
                riskMultiplier: Number(params.riskMultiplier) || 0,
                riskValue: Number(params.riskValue) || 0,
                savedAt: Date.now()
            };
            try {
                const raw = sessionStorage.getItem('dajavata_calc_handoff_v1');
                const map = (raw ? JSON.parse(raw) : {}) || {};
                map[token] = safePayload;
                const keys = Object.keys(map);
                if (keys.length > 12) {
                    keys.sort((a, b) => (Number(map[a] && map[a].savedAt) || 0) - (Number(map[b] && map[b].savedAt) || 0));
                    for (let i = 0; i < keys.length - 12; i++) delete map[keys[i]];
                }
                sessionStorage.setItem('dajavata_calc_handoff_v1', JSON.stringify(map));
            } catch (e) {}
            return { token, payload: safePayload };
        },
        resolveCalcHandoff(histState, codeFallback) {
            try {
                const token = histState && histState.calcHandoffToken;
                const raw = sessionStorage.getItem('dajavata_calc_handoff_v1');
                const map = (raw ? JSON.parse(raw) : {}) || {};
                if (token && map[token]) return { ...map[token] };
                if (histState && histState.calcParams && typeof histState.calcParams === 'object') {
                    return { ...histState.calcParams };
                }
                if (codeFallback) {
                    const norm = String(codeFallback).trim().toUpperCase();
                    const candidates = Object.values(map)
                        .filter(p => p && String(p.code || p.symbol || '').trim().toUpperCase() === norm)
                        .sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));
                    if (candidates.length) return { ...candidates[0] };
                }
            } catch (e) {}
            return {};
        },

        navigate(viewAction, params = {}, navOptions = {}) {
            // [v150 P1-13] Cold deep-link (?view=trader&tab=trader-calc&code=XXX) auto-hydration when params is empty
            if (viewAction === 'trader-calc' && (!params || (!params.code && !params.symbol && !params.stockName && !params.entryPrice))) {
                try {
                    const spUrl = new URLSearchParams(window.location.search);
                    const urlCode = (spUrl.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9._\-^=]/g, '').slice(0, 24);
                    if (urlCode) {
                        const restored = this.resolveCalcHandoff(window.history.state, urlCode);
                        if (restored && (restored.code || restored.symbol || restored.stockName)) {
                            params = { ...restored, ...params };
                        } else {
                            const meta = typeof window.dajavataResolveStockMeta === 'function' ? window.dajavataResolveStockMeta(urlCode) : null;
                            params = {
                                code: urlCode,
                                stockName: (meta && meta.name) || urlCode,
                                market: (meta && meta.market) || '',
                                entryPrice: (meta && meta.price > 0) ? meta.price : undefined,
                                isExternalHandoff: true,
                                source: 'URL 딥링크'
                            };
                        }
                    }
                } catch (e) {}
            }
            this.currentView = viewAction;
            const handoffInfo = (viewAction === 'trader-calc') ? this._saveCalcHandoff(params) : null;

            // 주소창 URL & 뒤로가기 히스토리 동기화 (차트 스캐너/타임머신 → 계산기 전환 포함)
            try {
                if (!navOptions || !navOptions.skipUrlPush) {
                    const curParams = new URLSearchParams(window.location.search);
                    const curView = curParams.get('view') || '';
                    const curTab = curParams.get('tab') || '';
                    const curCode = (curParams.get('code') || '').trim().toUpperCase();
                    const normCode = params && (params.code || params.symbol) ? String(params.code || params.symbol).trim() : '';
                    const alreadySame = (curView === 'trader' && curTab === viewAction) || (curView === viewAction);
                    const sameCode = !normCode || curCode === normCode.toUpperCase();
                    if (window.history && typeof window.history.pushState === 'function') {
                        const nextUrl = new URL(window.location.href);
                        nextUrl.search = '';
                        nextUrl.searchParams.set('view', 'trader');
                        nextUrl.searchParams.set('tab', viewAction);
                        const reqSub = (params && params.sub) || curParams.get('sub') || '';
                        if (viewAction === 'trader-analytics' && reqSub === 'xray') {
                            nextUrl.searchParams.set('sub', 'xray');
                        } else if (viewAction === 'trader-calc' && ['avg', 'tax', 'div'].includes(reqSub)) {
                            nextUrl.searchParams.set('sub', reqSub);
                        }
                        if (viewAction === 'trader-calc' && normCode) {
                            nextUrl.searchParams.set('code', normCode);
                        }
                        const histObj = { view: 'trader', tab: viewAction };
                        if (handoffInfo) {
                            histObj.calcHandoffToken = handoffInfo.token;
                            histObj.calcParams = handoffInfo.payload;
                        }
                        if (!alreadySame || !sameCode) {
                            window.history.pushState(histObj, '', nextUrl.pathname + nextUrl.search);
                        } else if (handoffInfo && typeof window.history.replaceState === 'function') {
                            window.history.replaceState(histObj, '', nextUrl.pathname + nextUrl.search);
                        }
                    }
                }
                if (typeof window.dajavataUpdateSeoMeta === 'function') {
                    const cNm = params && (params.stockName || params.symbol || params.code);
                    if (viewAction === 'trader-calc') {
                        window.dajavataUpdateSeoMeta(
                            cNm ? `리스크 계산기 · ${cNm}` : '리스크 · 포지션 사이징 계산기',
                            '다자바타 트레이더 포지션 사이징 및 리스크 계산기'
                        );
                    } else if (viewAction === 'trader-plan') {
                        window.dajavataUpdateSeoMeta('매매 시나리오 · 관심종목 플랜', '다자바타 트레이더 룸 매매 시나리오 및 관심종목 플랜');
                    } else if (viewAction === 'trader-journal') {
                        window.dajavataUpdateSeoMeta('트레이딩 매매일지 · 복기', '다자바타 트레이더 룸 매매일지 및 R-성과 복기');
                    } else if (viewAction === 'trader-analytics') {
                        window.dajavataUpdateSeoMeta('매매 성과 분석 · 포트폴리오 X-Ray', '다자바타 R-배수 성과 분석 및 포트폴리오 X-Ray');
                    } else {
                        window.dajavataUpdateSeoMeta('트레이더 룸', '다자바타 트레이더 맞춤형 매매 시나리오 및 리스크 관리 도구');
                    }
                }
            } catch (e) {}

            const workspace = document.getElementById('trader-workspace-container');
            const defaultView = document.getElementById('default-view-container');
            const scannerView = document.getElementById('chart-scanner-container');
            const quantHubView = document.getElementById('quant-hub-container');
            const communityView = document.getElementById('community-hub-container');
            const proView = document.getElementById('pro-workspace-container');
            const marketNoteView = document.getElementById('market-note-container');

            if (!workspace || !defaultView) return;

            // 기존 테마 테이블 뷰, 차트 스캐너 뷰, 퀀트 허브 뷰, 커뮤니티 뷰, 프로 뷰는 감추고 트레이더 룸 표시
            defaultView.style.display = 'none';
            if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
            else if (scannerView) scannerView.style.display = 'none';
            const fvView = document.getElementById('formula-vault-container');
            if (fvView) fvView.style.display = 'none';
            if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
            else if (quantHubView) quantHubView.style.display = 'none';
            if (communityView) communityView.style.display = 'none';
            if (proView) proView.style.display = 'none';
            if (marketNoteView) marketNoteView.style.display = 'none';
            if (document.body) document.body.style.overflow = '';
            if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
            else {
                const nwEl = document.getElementById('news-wire-container');
                if (nwEl) nwEl.style.display = 'none';
            }
            workspace.style.display = 'flex';
            const sbEl = document.getElementById('sidebar');
            const sbOv = document.getElementById('sidebar-overlay');
            if (sbEl) sbEl.classList.remove('open', 'mobile-open');
            if (sbOv) sbOv.classList.remove('visible');

            // 사이드바 활성 상태 동기화
            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            const activeMenuItem = document.querySelector(`.menu-section li[data-action="${viewAction}"]`);
            if (activeMenuItem) activeMenuItem.classList.add('active');

            // 뷰 렌더링
            switch (viewAction) {
                case 'trader-today':
                    Views.renderToday(workspace);
                    break;
                case 'trader-plan':
                    Views.renderPlan(workspace, params);
                    break;
                case 'trader-calc':
                    Views.renderCalculator(workspace, params);
                    if (window.DajavataSuite && typeof window.DajavataSuite.attachCalculatorSuiteTabs === 'function') {
                        window.DajavataSuite.attachCalculatorSuiteTabs(workspace);
                    }
                    break;
                case 'trader-journal':
                    Views.renderJournal(workspace, params);
                    break;
                case 'trader-analytics':
                    Views.renderAnalytics(workspace);
                    if (window.DajavataSuite && typeof window.DajavataSuite.attachAnalyticsXRayTabs === 'function') {
                        window.DajavataSuite.attachAnalyticsXRayTabs(workspace);
                    }
                    break;
                case 'trader-vault':
                    Views.renderVault(workspace);
                    break;
                default:
                    Views.renderToday(workspace);
            }

            // 로컬 데이터 유실 방지용 부드러운 자체 백업 리마인더 배너 (데이터 보관함 제외, 닫기 가능)
            if (viewAction !== 'trader-vault') {
                try {
                    const dismissed = sessionStorage.getItem('dajavata_backup_banner_dismissed') === '1';
                    const hasSavedDb = !!localStorage.getItem(DB_KEY);
                    const db = Storage.load();
                    const userPlans = (db.plans && db.plans.filter(p => p && p.id !== 'plan-sample-1').length) || 0;
                    const userJournals = getRealJournal(db).length;
                    const totalRecs = userPlans + userJournals;
                    const lastTs = Number(localStorage.getItem('dajavata_trader_last_backup_ts') || 0);
                    const daysSince = lastTs > 0 ? Math.floor((Date.now() - lastTs) / 86400000) : null;
                    const needsRemind = !dismissed && hasSavedDb && totalRecs >= 3 && (daysSince === null || daysSince >= 7);
                    const oldBanner = workspace.querySelector('#tw-backup-reminder-banner');
                    if (oldBanner) oldBanner.remove();
                    if (needsRemind) {
                        const banner = document.createElement('div');
                        banner.id = 'tw-backup-reminder-banner';
                        banner.className = 'tw-backup-reminder-banner';
                        const statusTxt = daysSince === null
                            ? `저장된 매매기록 ${totalRecs}건 · 아직 JSON 백업 이력이 없습니다.`
                            : `마지막 백업 후 ${daysSince}일 경과 (저장된 매매기록 ${totalRecs}건)`;
                        banner.innerHTML = `
                            <div class="tw-br-text">
                                <span>💾</span>
                                <span><strong>로컬 데이터 안전 백업 안내:</strong> ${statusTxt} 브라우저 캐시 삭제 전 1클릭 JSON 백업을 권장합니다.</span>
                            </div>
                            <div class="tw-br-actions">
                                <button type="button" class="tw-br-btn-save" id="tw-br-btn-export">📥 통합 백업 (Vault v3 JSON)</button>
                                <button type="button" class="tw-br-btn-close" id="tw-br-btn-dismiss" aria-label="안내 닫기">×</button>
                            </div>
                        `;
                        workspace.insertBefore(banner, workspace.firstChild);
                        const expBtn = banner.querySelector('#tw-br-btn-export');
                        if (expBtn) {
                            expBtn.addEventListener('click', () => {
                                Storage.exportWorkspaceV2();
                                banner.remove();
                            });
                        }
                        const clsBtn = banner.querySelector('#tw-br-btn-dismiss');
                        if (clsBtn) {
                            clsBtn.addEventListener('click', () => {
                                try { sessionStorage.setItem('dajavata_backup_banner_dismissed', '1'); } catch (e) {}
                                banner.remove();
                            });
                        }
                    }
                } catch (e) {}
            }
        },
        applySanitizedDb(rawDb) {
            // [v224 P1-14] Capture pre-pull snapshot synchronously BEFORE overwriting localStorage
            let preStores = null;
            try {
                if (typeof Storage.collectWorkspaceStores === 'function') preStores = Storage.collectWorkspaceStores();
                if (typeof Storage.saveRollbackSnapshot === 'function') Storage.saveRollbackSnapshot('cloud-sync-pull', preStores);
            } catch (e) {}
            const clean = typeof Storage.sanitizeTraderDb === 'function' ? Storage.sanitizeTraderDb(rawDb) : rawDb;
            localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(clean));
            return clean;
        },
        _RiskEngine: Calculator
    };
    const _refreshVisibleTraderView = () => {
        const ws = document.getElementById('trader-workspace-container');
        if (ws && ws.style.display !== 'none' && window.TraderRoom && window.TraderRoom.currentView) {
            window.TraderRoom.navigate(window.TraderRoom.currentView, {}, { skipUrlPush: true });
        }
    };
    window.addEventListener('dajavata:vault-restored', _refreshVisibleTraderView);
    window.addEventListener('dajavata:trader-db-updated', _refreshVisibleTraderView);
    window.addEventListener('dajavata:theme-changed', () => {
        const ws = document.getElementById('trader-workspace-container');
        const xrayPane = document.getElementById('dj-analytics-xray-pane');
        if (xrayPane && xrayPane.offsetParent !== null) return; // [v232 P1-14] Let DajavataSuite re-render X-Ray in place
        if (ws && ws.style.display !== 'none' && window.TraderRoom && window.TraderRoom.currentView === 'trader-analytics') {
            window.TraderRoom.navigate('trader-analytics', {}, { skipUrlPush: true });
        }
    });

    const _bootTraderDeepLink = () => {
        try {
            const sp = new URLSearchParams(window.location.search);
            const v = sp.get('view');
            if (v === 'trader' || v === 'trader-room') {
                const tab = sp.get('tab') || 'trader-today';
                const bootSeq = Number(window._dajavataNavSeq || 0);
                setTimeout(() => {
                    // [v234.1] 지연 로드 직후 다른 뷰로 빠르게 전환한 경우 80ms 타이머가 화면을 탈취하지 않도록 _dajavataNavSeq + URL 이중 가드
                    if (Number(window._dajavataNavSeq || 0) !== bootSeq) return;
                    const curV = new URLSearchParams(window.location.search).get('view');
                    if (curV !== 'trader' && curV !== 'trader-room') return;
                    const ws = document.getElementById('trader-workspace-container');
                    if (window.TraderRoom.currentView === tab && ws && ws.style.display !== 'none') return;
                    window.TraderRoom.navigate(tab, {}, { skipUrlPush: true });
                }, 80);
            }
        } catch (e) {}
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootTraderDeepLink);
    } else {
        _bootTraderDeepLink();
    }

})();
