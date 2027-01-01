/**
 * ============================================================================
 * DAJAVATA ALPHA LOUNGE & COLLECTIVE INTELLIGENCE NETWORK + ADMIN ANALYTICS v1.0
 * - 100% 다자바타 고유의 핀테크 터미널 아키텍처 (기존 기능과 완전 격리)
 * - 5대 핵심 시스템:
 *   1. Zero-PII 닉네임 간편 시작 & 5단계 알파 티어(루키~알파 마스터) + 인사이트 패스 지갑
 *   2. [알파 차트·시나리오 볼트] — AI 차트 스캐너 작도 & 트레이더 룸 플랜 공유 및 1클릭 가져오기
 *   3. [마켓 라운지] — 8대 주식·경제 채널, 추천 3+ 베스트 인사이트 상단 고정, 종목 태그 연동
 *   4. [종목·차트 리서치 의뢰소] — 인사이트 패스 리워드 현상금 & 베스트 리서치 채택 시스템
 *   5. [고객센터 & 파트너십 데스크] — 비밀글(🔒) 지원 및 운영 데스크 공식 답변 + 클라우드 백업
 *   6. [관리자 전용 방문자 & 유입경로 통계 센터] — Ctrl+Shift+A 관리자 로그인 시에만 독점 노출
 * ============================================================================
 */
(function () {
    'use strict';

    // [v241 V03] Shared deep-merge helper for split Quant Hub JSONs (preserves peer.kr/etf_finder.kr/guru.kr/money_flow/calendar/live_synced)
    if (typeof window.dajavataMergeQuantSlices !== 'function') {
        window.dajavataMergeQuantSlices = (base, incoming) => {
            if (!base && !incoming) return null;
            if (!base) return incoming;
            if (!incoming) return base;
            const out = Object.assign({}, base, incoming);
            const bUpd = String(base.updated_at || '');
            const iUpd = String(incoming.updated_at || '');
            out.updated_at = (iUpd && (!bUpd || iUpd >= bUpd)) ? iUpd : (bUpd || iUpd);
            if (base.live_synced || incoming.live_synced) out.live_synced = true;
            ['market_view', 'rising', 'promising', 'ranking', 'peer', 'etf_finder', 'guru'].forEach((sec) => {
                if (base[sec] || incoming[sec]) {
                    out[sec] = Object.assign({}, base[sec] || {}, incoming[sec] || {});
                }
            });
            if (base.money_flow || incoming.money_flow) {
                const bMf = base.money_flow || {};
                const iMf = incoming.money_flow || {};
                const mergedMf = Object.assign({}, bMf, iMf);
                Object.keys(bMf).forEach((k) => {
                    if (k.startsWith('kr') && (mergedMf[k] === undefined || mergedMf[k] === null)) {
                        mergedMf[k] = bMf[k];
                    }
                });
                out.money_flow = mergedMf;
            }
            if (base.calendar && (!incoming.calendar || !Object.keys(incoming.calendar).length)) {
                out.calendar = base.calendar;
            } else if (base.calendar && incoming.calendar) {
                out.calendar = Object.assign({}, base.calendar, incoming.calendar);
            }
            return out;
        };
    }

    const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:8001'
        : 'https://dajavata-backend.onrender.com';

    const USER_STORAGE_KEY = 'dajavata_alpha_user_v1';
    const COMMUNITY_CACHE_KEY = 'dajavata_alpha_community_db_clean_v2';
    const UNLOCKED_VAULT_KEY = 'dajavata_unlocked_vault_ids_v1';
    const LOCAL_ANALYTICS_KEY = 'dajavata_admin_analytics_real_v2';

    // 5단계 다자바타 알파 티어 정의 (전용 커스텀 벡터 엠블럼)
    const TIER_META = {
        1: { name: '루키 (Rookie)', minAp: 0, desc: '첫 트레이더 프로필 설정 완료', color: '#34d399', bg: 'rgba(16,185,129,0.16)' },
        2: { name: '애널리스트 (Analyst)', minAp: 5, desc: '알파 기여 5 AP 이상 달성', color: '#38bdf8', bg: 'rgba(56,189,248,0.16)' },
        3: { name: '스트래티지스트 (Strategist)', minAp: 15, desc: '알파 기여 15 AP 이상 달성', color: '#60a5fa', bg: 'rgba(59,130,246,0.2)' },
        4: { name: '펀드매니저 (Fund Manager)', minAp: 40, desc: '알파 기여 40 AP 이상 달성', color: '#c084fc', bg: 'rgba(168,85,247,0.2)' },
        5: { name: '알파 마스터 (Alpha Master)', minAp: 40, desc: '전체 상위 10% 톱티어 (40 AP 이상)', color: '#fbbf24', bg: 'rgba(245,158,11,0.22)' },
        9: { name: 'DAJAVATA 공식데스크', minAp: 999, desc: '다자바타 공식 리서치 & 운영 데스크', color: '#f43f5e', bg: 'rgba(244,63,94,0.22)' }
    };

    const LOUNGE_CHANNELS = [
        { id: 'ALL', label: '전체 라운지' },
        { id: 'kr-theme', label: '🇰🇷 국내 테마·수급' },
        { id: 'us-quant', label: '🇺🇸 미국 빅테크·퀀트' },
        { id: 'chart-setup', label: '📐 실전 차트·작도' },
        { id: 'macro', label: '🏦 매크로·금리·환율' },
        { id: 'journal', label: '💰 수익·복기 일지' },
        { id: 'qna', label: '💡 초보 투자 Q&A' },
        { id: 'free', label: '☕ 자유·멘탈 라운지' }
    ];

    const SUPPORT_CATEGORIES = {
        feature: '기능·테마 추가 제안',
        bug: '데이터·오류 제보',
        partner: '파트너십·광고 제휴',
        etc: '기타 이용 문의'
    };

    const state = {
        currentTab: 'community-vault', // 'community-vault' | 'community-lounge' | 'community-research' | 'community-support'
        db: null,
        user: null,
        unlockedIds: new Set(),
        // Vault filters
        vaultKind: 'ALL', // 'ALL' | 'chart' | 'scenario'
        vaultMarket: 'ALL', // 'ALL' | 'KR' | 'US'
        vaultSort: 'imports', // 'imports' | 'latest' | 'likes'
        vaultSearch: '',
        // Lounge filters
        loungeChannel: 'ALL',
        loungeSearch: '',
        // Research filters
        researchFilter: 'open', // 'open' | 'fulfilled' | 'mine'
        // Support filters
        supportFilter: 'ALL' // 'ALL' | 'feature' | 'bug' | 'partner' | 'mine'
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function notify(msg) {
        let toast = document.getElementById('dajavata-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'dajavata-toast';
            toast.style.cssText = 'position:fixed; bottom:30px; left:50%; transform:translateX(-50%); background:rgba(15,23,42,0.96); color:#fff; border:1px solid #3b82f6; padding:10px 22px; border-radius:8px; font-size:13px; font-weight:700; z-index:99999; box-shadow:0 8px 24px rgba(0,0,0,0.5); opacity:0; transition:opacity 0.2s ease; pointer-events:none;';
            document.body.appendChild(toast);
        }
        toast.textContent = msg;
        toast.style.opacity = '1';
        setTimeout(() => { toast.style.opacity = '0'; }, 2400);
    }

    // 커스텀 SVG 티어 엠블럼 렌더러
    function renderTierEmblem(tierNum, size = 18) {
        const t = Number(tierNum) || 1;
        const meta = TIER_META[t] || TIER_META[1];
        let innerSvg = '';
        if (t === 1) {
            innerSvg = `<circle cx="12" cy="12" r="9" fill="#064e3b" stroke="#34d399" stroke-width="2"/><path d="M12 7v10M8 11c2-2 6-2 8 0" stroke="#34d399" stroke-width="2" stroke-linecap="round"/>`;
        } else if (t === 2) {
            innerSvg = `<rect x="3" y="3" width="18" height="18" rx="5" fill="#0c4a6e" stroke="#38bdf8" stroke-width="2"/><path d="M7 15v-3M12 15V9M17 15V7" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>`;
        } else if (t === 3) {
            innerSvg = `<polygon points="12,2 22,12 12,22 2,12" fill="#1e3a8a" stroke="#60a5fa" stroke-width="2"/><path d="M13 7l-4 5h3l-1 5 5-6h-3l0-4z" fill="#93c5fd"/>`;
        } else if (t === 4) {
            innerSvg = `<polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="#3b0764" stroke="#c084fc" stroke-width="2"/><polygon points="12,6 17,12 12,18 7,12" fill="#e9d5ff"/>`;
        } else if (t === 5) {
            innerSvg = `<rect x="2" y="2" width="20" height="20" rx="6" fill="#451a03" stroke="#fbbf24" stroke-width="2"/><path d="M5 16l2-7 5 4 5-4 2 7H5z" fill="#fbbf24"/>`;
        } else {
            innerSvg = `<rect x="2" y="2" width="20" height="20" rx="6" fill="#4c0519" stroke="#f43f5e" stroke-width="2"/><path d="M12 5l2.2 4.5 5 .7-3.6 3.5.9 4.9-4.5-2.4-4.5 2.4.9-4.9-3.6-3.5 5-.7L12 5z" fill="#fb7185"/>`;
        }
        return `<span style="display:inline-flex; align-items:center; vertical-align:middle;" title="${esc(meta.name)}"><svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${innerSvg}</svg></span>`;
    }

    function renderTierBadge(tierNum) {
        const t = Number(tierNum) || 1;
        const meta = TIER_META[t] || TIER_META[1];
        return `<span style="display:inline-flex; align-items:center; gap:4px; padding:2px 7px; border-radius:5px; font-size:11px; font-weight:700; background:${meta.bg}; color:${meta.color}; border:1px solid ${meta.color}44;">${renderTierEmblem(t, 13)}<span>${esc(meta.name.split(' ')[0])}</span></span>`;
    }

    function getKstTodayIso() {
        try {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
            }).format(new Date());
        } catch (e) {
            return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        }
    }

    function getKstNowStamp() {
        try {
            const d = new Date();
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', hour12: false
            }).formatToParts(d);
            const g = (k) => parts.find(p => p.type === k)?.value || '00';
            const hh = String(Number(g('hour')) % 24).padStart(2, '0');
            return `${g('year')}-${g('month')}-${g('day')} ${hh}:${g('minute')}`;
        } catch (e) {
            return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
        }
    }

    // 로컬 유저 로드 및 일일 무료 패스(3개) 자동 리필
    function loadCurrentUser() {
        try {
            const raw = localStorage.getItem(USER_STORAGE_KEY);
            if (raw) {
                const u = JSON.parse(raw);
                const today = getKstTodayIso();
                if (u.lastRefillDate !== today) {
                    u.lastRefillDate = today;
                    if ((Number(u.passes) || 0) < 3) u.passes = 3;
                    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(u));
                }
                state.user = u;
            }
            const unl = localStorage.getItem(UNLOCKED_VAULT_KEY);
            if (unl) {
                state.unlockedIds = new Set(JSON.parse(unl));
            }
        } catch (e) {}
    }

    function saveCurrentUser(u) {
        state.user = u;
        try {
            if (u) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(u));
            else localStorage.removeItem(USER_STORAGE_KEY);
        } catch (e) {}
        syncHeaderAuthWidget();
    }

    // 기기 고유 256비트 소유권 시크릿 (비밀 문의·클라우드 백업 본인 검증용, 로컬에만 보관)
    function getDeviceOwnerSecret() {
        const KEY = 'dajavata_owner_secret_v1';
        try {
            let s = localStorage.getItem(KEY);
            if (s && s.length >= 32) return s;
            const buf = new Uint8Array(24);
            if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
                window.crypto.getRandomValues(buf);
            } else {
                for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
            }
            s = Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
            localStorage.setItem(KEY, s);
            return s;
        } catch (e) {
            return '';
        }
    }

    function setDeviceOwnerSecret(newSecret) {
        const KEY = 'dajavata_owner_secret_v1';
        const clean = String(newSecret || '').trim();
        if (clean.length < 16) return false;
        try {
            localStorage.setItem(KEY, clean);
            return true;
        } catch (e) {
            return false;
        }
    }

    // [v235 S04] In-flight Promise 공유 + 10초 단기 캐시로 /api/community/data 3중 동시 호출 차단
    let _commLoadPromise = null;
    let _commLoadedAt = 0;

    // 커뮤니티 DB 로드 (백엔드 -> 로컬 정적 JSON -> GitHub Raw -> localStorage 오버레이)
    async function ensureCommunityDataLoaded(force = false) {
        if (!force && state.db && _commLoadedAt > 0 && (Date.now() - _commLoadedAt) < 10000) {
            return state.db;
        }
        if (!force && _commLoadPromise) {
            return _commLoadPromise;
        }
        const runLoad = (async () => {
        let localOverride = null;
        try {
            localStorage.removeItem('dajavata_alpha_community_db_v1');
            const saved = localStorage.getItem(COMMUNITY_CACHE_KEY);
            if (saved) localOverride = JSON.parse(saved);
        } catch (e) {}

        const cb = Math.floor(Date.now() / 60000);
        const isAdm = sessionStorage.getItem('dajavata_admin') === '1';
        const admToken = isAdm ? (sessionStorage.getItem('dajavata_admin_token') || '') : '';
        const ownerSecret = getDeviceOwnerSecret();
        const uid = state.user ? state.user.id : '';
        const urls = [
            `${API_BASE}/api/community/data?user_id=${encodeURIComponent(uid)}`,
            `data/community_db.json?t=${cb}`,
            `https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/community_db.json?t=${cb}`
        ];

        for (const u of urls) {
            try {
                const ctrl = new AbortController();
                const tid = setTimeout(() => ctrl.abort(), u.startsWith(API_BASE) ? 8000 : 3500);
                const fetchOpts = { cache: 'no-cache', signal: ctrl.signal };
                if (u.startsWith(API_BASE)) {
                    const hdrs = {};
                    if (admToken) hdrs['X-Admin-Token'] = admToken;
                    if (ownerSecret) hdrs['X-Owner-Secret'] = ownerSecret;
                    if (Object.keys(hdrs).length > 0) fetchOpts.headers = hdrs;
                }
                const r = await fetch(u, fetchOpts);
                clearTimeout(tid);
                if (r.ok) {
                    const d = await r.json();
                    if (d && Array.isArray(d.vaultItems)) {
                        state.db = d;
                        break;
                    }
                }
            } catch (e) {}
        }

        if (!state.db && localOverride) {
            state.db = localOverride;
        }
        if (!state.db) {
            state.db = { profiles: {}, vaultItems: [], loungePosts: [], researchRequests: [], supportTickets: [] };
        }

        // [v216 C2] 서버 응답이 성공한 경우 서버를 권위 원본으로 유지하고, 미전송(_localPending) 로컬 항목만 보조 병합
        if (localOverride && state.db !== localOverride) {
            const mergeServerFirst = (serverArr, localArr) => {
                const map = new Map();
                (serverArr || []).forEach(x => { if (x && x.id) map.set(x.id, x); });
                (localArr || []).forEach(x => {
                    if (x && x.id && x._localPending && !map.has(x.id)) map.set(x.id, x);
                });
                return Array.from(map.values());
            };
            state.db.vaultItems = mergeServerFirst(state.db.vaultItems, localOverride.vaultItems);
            state.db.loungePosts = mergeServerFirst(state.db.loungePosts, localOverride.loungePosts);
            state.db.researchRequests = mergeServerFirst(state.db.researchRequests, localOverride.researchRequests);
            state.db.supportTickets = mergeServerFirst(state.db.supportTickets, localOverride.supportTickets);
            if (!state.db.profiles || typeof state.db.profiles !== 'object') state.db.profiles = {};
        }

        if (state.user) {
            state.db.profiles[state.user.id] = {
                ...(state.db.profiles[state.user.id] || {}),
                ...state.user
            };
        }
        recomputeAllTiers();
        saveLocalCommunityDb();
        _commLoadedAt = Date.now();
        return state.db;
        })();
        _commLoadPromise = runLoad;
        try {
            return await runLoad;
        } finally {
            if (_commLoadPromise === runLoad) _commLoadPromise = null;
        }
    }

    function saveLocalCommunityDb() {
        if (!state.db) return;
        try {
            localStorage.setItem(COMMUNITY_CACHE_KEY, JSON.stringify(state.db));
        } catch (e) {}
    }

    function recomputeAllTiers() {
        if (!state.db || !state.db.profiles) return;
        const pmap = state.db.profiles;
        const candidates = [];
        Object.keys(pmap).forEach(uid => {
            const p = pmap[uid];
            if (uid === 'official_desk' || Number(p.tier) === 9) {
                p.tier = 9;
                return;
            }
            const ap = Number(p.ap) || 0;
            if (ap >= 40) {
                p.tier = 4;
                candidates.push({ uid, ap });
            } else if (ap >= 15) p.tier = 3;
            else if (ap >= 5) p.tier = 2;
            else p.tier = 1;
        });
        candidates.sort((a, b) => b.ap - a.ap);
        const totalRegular = Math.max(1, Object.values(pmap).filter(p => Number(p.tier) !== 9).length);
        const topCount = Math.max(1, Math.round(totalRegular * 0.10));
        candidates.slice(0, topCount).forEach(c => {
            pmap[c.uid].tier = 5;
        });
        if (state.user && pmap[state.user.id]) {
            state.user.tier = pmap[state.user.id].tier;
            state.user.ap = pmap[state.user.id].ap;
            state.user.passes = pmap[state.user.id].passes;
        }
    }

    async function postCommunityApi(payload) {
        try {
            const ownerSecret = getDeviceOwnerSecret();
            const headers = { 'Content-Type': 'application/json' };
            if (ownerSecret) headers['X-Owner-Secret'] = ownerSecret;
            const r = await fetch(`${API_BASE}/api/community/action`, {
                method: 'POST',
                headers,
                body: JSON.stringify(payload)
            });
            if (r.ok) return await r.json();
            let detail = '';
            try {
                const errJson = await r.json();
                if (errJson && (errJson.detail || errJson.error || errJson.message)) {
                    detail = String(errJson.detail || errJson.error || errJson.message);
                }
            } catch (e) {}
            if (r.status === 403) {
                return {
                    ok: false,
                    status: 403,
                    detail: detail || '다른 기기에서 등록된 동기화 코드입니다. 복구 키를 입력해 주세요.',
                    error: detail || '다른 기기에서 등록된 동기화 코드입니다. 복구 키를 입력해 주세요.'
                };
            }
            if (r.status >= 400 && r.status < 500) {
                return {
                    ok: false,
                    status: r.status,
                    detail: detail || `요청 처리에 실패했습니다. (HTTP ${r.status})`
                };
            }
        } catch (e) {}
        return null;
    }

    function handleCrossDevice403(res) {
        if (res && res.status === 403) {
            notify('이 동기화 코드는 다른 기기의 보안 키로 보호되고 있습니다. [클라우드 백업/복구]에서 기존 기기의 복구 키를 입력해 연동해 주세요.');
            openCloudSyncModal();
            return true;
        }
        return false;
    }

    // 공통 모달 빌더
    function openModal(title, bodyHtml, isWide = false) {
        const existing = document.getElementById('al-dynamic-modal');
        if (existing) {
            if (typeof existing.close === 'function') existing.close();
            else existing.remove();
        }

        const backdrop = document.createElement('div');
        backdrop.id = 'al-dynamic-modal';
        backdrop.className = 'al-modal-backdrop';
        backdrop.innerHTML = `
            <div class="al-modal-box ${isWide ? 'wide' : ''}" role="dialog" aria-modal="true">
                <div class="al-modal-header">
                    <strong class="al-modal-title">${esc(title)}</strong>
                    <button type="button" class="al-ghost-btn" data-al-close>닫기 ✕</button>
                </div>
                <div class="al-modal-body">${bodyHtml}</div>
            </div>
        `;
        document.body.appendChild(backdrop);

        const onKeyEsc = (ev) => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                close();
            }
        };
        const close = () => {
            document.removeEventListener('keydown', onKeyEsc, true);
            backdrop.remove();
        };
        document.addEventListener('keydown', onKeyEsc, true);
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop || e.target.closest('[data-al-close]')) close();
        });
        backdrop.close = close;
        return backdrop;
    }

    // =========================================================================
    // 1. 닉네임 간편 시작 & 트레이더 익명 프로필/클라우드 동기화 모달 (Zero-PII)
    // =========================================================================
    function openKakaoLoginModal(onSuccessCallback) {
        const cur = state.user;
        const modal = openModal(
            cur ? '내 트레이더 익명 프로필 관리' : '닉네임 1초 간편 시작 · 트레이더 프로필 설정',
            `
                <div style="background:rgba(16,185,129,0.12); border:1.5px solid rgba(16,185,129,0.55); border-radius:10px; padding:13px 16px; display:flex; align-items:flex-start; gap:11px; box-shadow:0 4px 16px rgba(16,185,129,0.12);">
                    <i class="ph-fill ph-shield-check" style="color:#34d399; font-size:22px; flex-shrink:0; margin-top:1px;"></i>
                    <div style="font-size:13px; color:#ecfdf5; line-height:1.55;">
                        <strong style="color:#34d399; font-size:13.5px; display:block; margin-bottom:2px;">🔒 다자바타는 실명·이메일·전화번호·비밀번호 등 어떠한 개인정보도 수집하거나 서버에 저장하지 않습니다 (익명 닉네임 기반)</strong>
                        <span style="color:#a7f3d0; font-size:12px;">오직 회원님이 직접 정한 <b>익명 별명(닉네임)</b>과 활동 포인트만 사용하므로 개인정보 유출이나 해킹 위험으로부터 100% 안전합니다.</span>
                    </div>
                </div>

                <div style="background:rgba(14,165,233,0.1); border:1px solid rgba(56,189,248,0.34); border-radius:10px; padding:12px 16px; display:flex; align-items:center; gap:12px;">
                    <div style="width:36px; height:36px; border-radius:9px; background:linear-gradient(135deg,#0369a1,#0ea5e9); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:900; flex-shrink:0;"><i class="ph-fill ph-user-circle-check"></i></div>
                    <div style="font-size:12.5px; color:#e2e8f0; line-height:1.5;">
                        <strong>무회원 1초 익명 프로필 연결로 알파 라운지 & 트레이더 룸 동기화를 즉시 활성화합니다.</strong><br>
                        <span style="color:#94a3b8;">시작 즉시 <b>기본 3 패스(Pass)</b>가 지급되며, 매일 자정 무료 패스 3개가 자동 충전됩니다.</span>
                    </div>
                </div>

                <form id="al-kakao-login-form" style="display:flex; flex-direction:column; gap:12px; margin-top:4px;">
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:5px;">트레이더 익명 활동 닉네임 (필수 · 2~16자)</label>
                        <input type="text" id="al-login-nick" class="al-search-input" style="width:100%;" maxlength="16" required placeholder="예: 여의도퀀트킴, 반도체스나이퍼" value="${esc(cur ? cur.nickname : '')}">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:5px;">기기 간 동기화용 익명 식별코드 (선택 — 개인정보가 아닌 나만의 영문/숫자 코드)</label>
                        <input type="text" id="al-login-synccode" autocomplete="off" autocapitalize="off" spellcheck="false" class="al-search-input" style="width:100%;" maxlength="40" placeholder="예: alpha777 (집 PC·모바일에서 동일한 코드 입력 시 내 패스/백업 연동)" value="${esc(cur && cur.syncCode ? cur.syncCode : '')}">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:5px;">주력 투자 분야 태그</label>
                        <select id="al-login-specialty" class="al-search-input" style="width:100%;">
                            ${[
                                ['국내 테마·수급 트레이더', '🇰🇷 국내 테마·수급 트레이더'],
                                ['미국 빅테크·퀀트 투자자', '🇺🇸 미국 빅테크·퀀트 투자자'],
                                ['ICT·엘리엇 차트 작도 전문가', '📐 ICT·엘리엇 차트 작도 전문가'],
                                ['배당·매크로 장기 투자자', '🏦 배당·매크로 장기 투자자']
                            ].map(([v, l]) => `<option value="${esc(v)}"${cur && cur.specialty === v ? ' selected' : ''}>${l}</option>`).join('')}
                        </select>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:8px;">
                        ${cur ? `<button type="button" class="al-ghost-btn" id="al-btn-logout" style="color:#f87171; border-color:rgba(248,113,113,0.35);">프로필 연결 해제</button>` : `<span></span>`}
                        <button type="submit" class="al-quick-profile-btn al-kakao-btn" style="padding:10px 20px; font-size:13.5px;">
                            <i class="ph-fill ph-user-circle-check"></i> ${cur ? '익명 프로필 저장 및 동기화' : '닉네임으로 1초 간편 시작'}
                        </button>
                    </div>
                </form>
            `
        );

        const logoutBtn = modal.querySelector('#al-btn-logout');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                saveCurrentUser(null);
                modal.close();
                render();
                notify('로그아웃되었습니다.');
            });
        }

        modal.querySelector('#al-kakao-login-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const nick = modal.querySelector('#al-login-nick').value.trim();
            const syncCode = (modal.querySelector('#al-login-synccode') || modal.querySelector('#al-login-email')).value.trim();
            const spec = modal.querySelector('#al-login-specialty').value;
            if (nick.length < 2) {
                notify('닉네임을 2글자 이상 입력해 주세요.');
                return;
            }
            // [v203 P2] Preserve 100% backward compatibility for ASCII sync codes while preventing non-ASCII (Korean) UID collisions via FNV-1a hash
            const buildSyncUid = (rawCode) => {
                const asciiClean = rawCode.toLowerCase().replace(/[^a-z0-9]/g, '_');
                if (/[a-z0-9]/.test(asciiClean) && !/[^\x00-\x7f]/.test(rawCode)) {
                    return 'kakao_' + asciiClean;
                }
                let h = 2166136261;
                const s = rawCode.toLowerCase();
                for (let i = 0; i < s.length; i++) {
                    h ^= s.charCodeAt(i);
                    h = Math.imul(h, 16777619);
                }
                const hex = (h >>> 0).toString(16).padStart(8, '0');
                return 'kakao_u_' + hex + (asciiClean.replace(/_+/g, '') ? '_' + asciiClean.replace(/_+/g, '').slice(0, 12) : '');
            };
            const randomUidSuffix = () => {
                try {
                    const buf = new Uint8Array(4);
                    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
                        window.crypto.getRandomValues(buf);
                        return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
                    }
                } catch (e) {}
                return Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
            };
            const uid = syncCode ? buildSyncUid(syncCode) : (cur ? cur.id : ('kakao_' + nick.replace(/\s+/g, '_') + '_' + randomUidSuffix()));
            const today = getKstTodayIso();
            const newProfile = {
                id: uid,
                nickname: nick,
                syncCode: syncCode,
                specialty: spec,
                provider: 'kakao',
                ap: cur ? (Number(cur.ap) || 1) : 1,
                passes: cur ? (Number(cur.passes) || 3) : 3,
                tier: cur ? (Number(cur.tier) || 1) : 1,
                lastRefillDate: today,
                joined_at: cur ? cur.joined_at : today
            };

            const regRes = await postCommunityApi({
                action: 'register_profile',
                userId: uid,
                nickname: nick,
                provider: 'kakao'
            });
            if (regRes && regRes.status === 403) {
                saveCurrentUser(newProfile);
                modal.close();
                render();
                handleCrossDevice403(regRes);
                return;
            }

            saveCurrentUser(newProfile);
            if (state.db) {
                state.db.profiles[uid] = newProfile;
                recomputeAllTiers();
                saveLocalCommunityDb();
            }

            modal.close();
            render();
            notify(`환영합니다, ${nick}님! (보유 패스: ${newProfile.passes}개 · 알파 포인트: ${newProfile.ap} AP)`);
            if (typeof onSuccessCallback === 'function') onSuccessCallback(newProfile);
        });
    }

    // 5단계 알파 티어 & 인사이트 패스 안내 모달
    function openTierGuideModal() {
        const tierCards = [1, 2, 3, 4, 5].map(t => {
            const m = TIER_META[t];
            return `
                <div class="al-tier-card ${t === 5 ? 'master' : ''}">
                    ${renderTierEmblem(t, 38)}
                    <strong style="font-size:13px; color:${m.color};">${esc(m.name.split(' ')[0])}</strong>
                    <span style="font-size:11px; color:#94a3b8; line-height:1.35;">${esc(m.desc)}</span>
                </div>
            `;
        }).join('');

        openModal('다자바타 5단계 알파 티어 & 인사이트 패스 시스템 안내', `
            <div class="al-tier-grid">${tierCards}</div>
            <div style="background:rgba(15,23,42,0.7); border:1px solid rgba(148,163,184,0.16); border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:10px; font-size:13px; line-height:1.65; color:#cbd5e1;">
                <div><strong style="color:#fbbf24;">👑 알파 마스터 (Alpha Master · 상위 10%)</strong>: 고정 점수가 아니라 펀드매니저 기준(40 AP) 이상 달성자 중 <b>실시간 알파 기여도 상위 10%</b>에게만 부여되는 최고 영예 등급입니다.</div>
                <div><strong style="color:#38bdf8;">⚡ 알파 포인트 (AP · Alpha Point)</strong>: 차트 작도나 매매 시나리오를 볼트에 공유하면 <b>+1 AP</b>, 다른 투자자가 내 작도/시나리오를 스캐너나 트레이더 룸으로 가져갈 때마다 <b>+1 AP</b>, 리서치 의뢰소에서 내 분석이 베스트로 채택되면 <b>+3 AP</b>가 누적됩니다.</div>
                <div><strong style="color:#fcd34d;">🎯 인사이트 패스 (Insight Pass)</strong>: 첫 프로필 등록 시 <b>3 패스</b>가 기본 지급되며, <b>매일 자정 무료 패스 3개가 자동 충전</b>됩니다(최대 3개까지). 내가 작도·시나리오를 공유할 때마다 <b>+1 패스</b>가 한도 없이 추가 적립되고, 리서치 의뢰 채택 보상으로 <b>+1~5 패스</b>를 획득할 수 있습니다.</div>
                <div><strong style="color:#34d399;">📥 스캐너 작도 적용 & 플랜 담기</strong>: 다른 투자자의 공유 작도나 시나리오를 처음 가져올 때만 <b>1 패스</b>가 사용되며, <b>한 번 잠금 해제한 자료는 다시 가져올 때 평생 무료</b>입니다.</div>
                <div style="display:flex; align-items:center; gap:8px; padding-top:6px; border-top:1px solid rgba(148,163,184,0.14);">
                    ${renderTierEmblem(9, 22)}
                    <span><strong style="color:#fb7185;">DAJAVATA 공식데스크</strong>: 다자바타 운영진 및 공식 리서치 데스크 전용 엠블럼이며 일반 회원 상위 10% 랭킹 산정에서는 제외됩니다.</span>
                </div>
            </div>
        `);
    }

    // 트레이더 룸 & 차트 작도 클라우드 백업/복원 모달
    function openCloudSyncModal() {
        if (!state.user) {
            openKakaoLoginModal(() => openCloudSyncModal());
            return;
        }
        const curSecret = getDeviceOwnerSecret();
        // [v208 Track B-3] Live UTF-8 payload size meter (XX KB / 250 KB cap) before Cloud Sync push
        let payloadKb = 0;
        try {
            const rawTr = localStorage.getItem('dajavata_trader_db_v1') || '{}';
            const byteLen = typeof TextEncoder === 'function' ? new TextEncoder().encode(rawTr).length : rawTr.length;
            payloadKb = Number((byteLen / 1024).toFixed(1));
        } catch (e) {}
        const pctUsed = Math.min(100, Math.round((payloadKb / 250) * 100));
        const meterCol = pctUsed >= 90 ? '#ef4444' : (pctUsed >= 70 ? '#f59e0b' : '#34d399');
        const modal = openModal('☁️ 내 트레이더 룸 & 차트 작도 클라우드 동기화', `
            <div style="font-size:13px; color:#cbd5e1; line-height:1.6;">
                현재 연결된 계정(<strong style="color:#fbbf24;">${esc(state.user.nickname)}</strong> · ID: <code>${esc(state.user.id)}</code>)으로 브라우저의 <b>트레이더 룸 데이터(오늘의 관심종목, 매매 시나리오, 매매일지)</b>를 클라우드에 백업하거나, 아래 <b>소유권 복원 키</b>를 이용해 다른 기기(집 PC·회사 PC·모바일)에서도 안전하게 복원할 수 있습니다.
            </div>
            <div id="al-cloud-payload-meter" style="margin-top:8px; padding:8px 12px; border-radius:9px; background:rgba(15,23,42,0.65); border:1px solid rgba(148,163,184,0.2); font-size:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                    <span style="color:#cbd5e1; font-weight:700;">📦 현재 클라우드 백업 크기</span>
                    <strong style="color:${meterCol}; font-variant-numeric:tabular-nums;">${payloadKb.toFixed(1)} KB / 250.0 KB (${pctUsed}%)</strong>
                </div>
                <div style="height:6px; border-radius:999px; background:rgba(148,163,184,0.18); overflow:hidden;">
                    <div style="height:100%; width:${pctUsed}%; background:${meterCol}; border-radius:999px;"></div>
                </div>
            </div>
            <div style="margin-top:8px; padding:11px 12px; border-radius:10px; background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.2); display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                    <span style="font-size:12px; font-weight:700; color:#93c5fd;">🔐 기기 소유권 복원 키 (타 기기 복원 시 필요 · 외부 유출 금지)</span>
                    <button type="button" class="al-ghost-btn" id="al-copy-secret-btn" style="padding:4px 10px; font-size:11.5px;">
                        <i class="ph-bold ph-copy"></i> 내 복원 키 복사
                    </button>
                </div>
                <div style="display:flex; gap:6px; align-items:center;">
                    <input type="password" id="al-owner-secret-input" value="${esc(curSecret)}" autocomplete="off" spellcheck="false"
                        placeholder="다른 기기에서 복사한 복원 키를 붙여넣으세요"
                        style="flex:1; min-width:0; padding:7px 10px; border-radius:8px; border:1px solid rgba(148,163,184,0.28); background:rgba(2,6,23,0.75); color:#e2e8f0; font-family:monospace; font-size:12px;" />
                    <button type="button" class="al-ghost-btn" id="al-toggle-secret-btn" style="padding:7px 10px; font-size:11.5px; white-space:nowrap;">보기</button>
                    <button type="button" class="al-ghost-btn" id="al-apply-secret-btn" style="padding:7px 10px; font-size:11.5px; white-space:nowrap; border-color:#34d399; color:#34d399;">적용</button>
                </div>
                <div style="font-size:11.5px; color:#94a3b8; line-height:1.45;">
                    · 같은 기기에서는 별도 입력 없이 바로 백업/복원됩니다. 다른 기기에서 복원할 때는 백업한 기기의 <b>[내 복원 키 복사]</b> 값을 위 칸에 붙여넣고 <b>[복원]</b>을 누르세요.
                </div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:8px;">
                <button type="button" class="al-primary-btn" id="al-cloud-push-btn" style="justify-content:center; padding:14px;">
                    <i class="ph-bold ph-cloud-arrow-up"></i> 현재 기기 데이터 클라우드 백업
                </button>
                <button type="button" class="al-ghost-btn" id="al-cloud-pull-btn" style="justify-content:center; padding:14px; border-color:#38bdf8; color:#38bdf8;">
                    <i class="ph-bold ph-cloud-arrow-down"></i> 클라우드 백업본 이 기기로 복원
                </button>
            </div>
            <div id="al-cloud-status" style="font-size:12.5px; color:#94a3b8; text-align:center; margin-top:4px;"></div>
        `);

        const statusEl = modal.querySelector('#al-cloud-status');
        const secretInput = modal.querySelector('#al-owner-secret-input');
        const toggleSecretBtn = modal.querySelector('#al-toggle-secret-btn');
        const copySecretBtn = modal.querySelector('#al-copy-secret-btn');
        const applySecretBtn = modal.querySelector('#al-apply-secret-btn');

        const resolveActiveSecret = () => {
            const typed = String(secretInput ? secretInput.value : '').trim();
            return typed.length >= 16 ? typed : getDeviceOwnerSecret();
        };

        if (toggleSecretBtn && secretInput) {
            toggleSecretBtn.addEventListener('click', () => {
                const isPwd = secretInput.type === 'password';
                secretInput.type = isPwd ? 'text' : 'password';
                toggleSecretBtn.textContent = isPwd ? '숨김' : '보기';
            });
        }

        if (copySecretBtn && secretInput) {
            copySecretBtn.addEventListener('click', async () => {
                const val = resolveActiveSecret();
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(val);
                    } else {
                        const prevType = secretInput.type;
                        secretInput.type = 'text';
                        secretInput.select();
                        document.execCommand('copy');
                        secretInput.type = prevType;
                    }
                    statusEl.innerHTML = `<span style="color:#34d399; font-weight:700;">✓ 소유권 복원 키가 클립보드에 복사되었습니다. 다른 기기에 붙여넣어 복원하세요.</span>`;
                    notify('소유권 복원 키가 복사되었습니다.');
                } catch (e) {
                    secretInput.type = 'text';
                    if (toggleSecretBtn) toggleSecretBtn.textContent = '숨김';
                    secretInput.select();
                    statusEl.innerHTML = `<span style="color:#fbbf24;">자동 복사가 제한되었습니다. 선택된 키를 직접 복사(Ctrl+C)해 주세요.</span>`;
                }
            });
        }

        if (applySecretBtn && secretInput) {
            applySecretBtn.addEventListener('click', () => {
                const typed = String(secretInput.value || '').trim();
                if (typed.length < 16) {
                    statusEl.innerHTML = `<span style="color:#f87171;">유효한 복원 키(16자 이상)를 입력해 주세요.</span>`;
                    return;
                }
                setDeviceOwnerSecret(typed);
                statusEl.innerHTML = `<span style="color:#34d399; font-weight:700;">✓ 복원 키가 이 기기에 적용되었습니다. 이제 [복원] 또는 [백업]을 실행할 수 있습니다.</span>`;
                notify('소유권 복원 키가 이 기기에 저장되었습니다.');
            });
        }

        modal.querySelector('#al-cloud-push-btn').addEventListener('click', async () => {
            statusEl.textContent = '클라우드 서버에 안전하게 백업 중입니다...';
            let traderDb = {};
            try {
                const traderRaw = localStorage.getItem('dajavata_trader_db_v1');
                traderDb = traderRaw ? JSON.parse(traderRaw) : {};
            } catch (e) { traderDb = {}; }
            const ownerSecret = resolveActiveSecret();
            const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
            const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 30000) : null;
            try {
                const r = await fetch(`${API_BASE}/api/trader/cloud-sync`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Owner-Secret': ownerSecret },
                    signal: ctrl ? ctrl.signal : undefined,
                    body: JSON.stringify({
                        mode: 'push',
                        userId: state.user.id,
                        ownerSecret,
                        nickname: state.user.nickname,
                        traderDb: traderDb
                    })
                });
                if (r.ok) {
                    const d = await r.json();
                    if (d && d.ok) {
                        setDeviceOwnerSecret(ownerSecret);
                        statusEl.innerHTML = `<span style="color:#34d399; font-weight:700;">✓ 클라우드 서버 백업 완료! (${esc(d.updated_at)})</span>`;
                        notify('트레이더 룸 데이터가 클라우드 서버에 백업되었습니다!');
                        return;
                    }
                } else if (r.status === 403) {
                    statusEl.innerHTML = `<span style="color:#f87171; font-weight:700;">⚠ 소유권 인증 불일치: 다른 기기에서 생성된 백업입니다. 기존 기기의 [내 복원 키 복사] 값을 위 입력란에 붙여넣고 다시 시도해 주세요.</span>`;
                    return;
                } else if (r.status === 413) {
                    const errBody = await r.json().catch(() => null);
                    const det = (errBody && errBody.detail) ? ` (${esc(errBody.detail)})` : '';
                    statusEl.innerHTML = `<span style="color:#f87171; font-weight:700;">⚠ 백업 용량 초과(250KB 한도)${det}: 트레이더 룸의 [통합 JSON 백업(Vault v3)]을 이용해 주세요.</span>`;
                    return;
                } else if (r.status === 429) {
                    const errBody = await r.json().catch(() => null);
                    const det = (errBody && errBody.detail) ? ` (${esc(errBody.detail)})` : '';
                    statusEl.innerHTML = `<span style="color:#fbbf24; font-weight:700;">⚠ 요청 한도 일시 초과${det}: 잠시 후 다시 시도해 주세요.</span>`;
                    return;
                }
            } catch (e) {} finally {
                if (tid) clearTimeout(tid);
            }
            try {
                localStorage.setItem('dajavata_cloud_backup_' + state.user.id, JSON.stringify({ updated_at: new Date().toLocaleString('ko-KR'), traderDb }));
                statusEl.innerHTML = `<span style="color:#fbbf24; font-weight:700;">⚠ 클라우드 서버 연결 실패 — 이 기기(브라우저)에만 임시 백업되었습니다.</span>`;
                notify('서버 연결 실패로 현재 브라우저에만 임시 백업되었습니다.');
            } catch (e) {
                statusEl.innerHTML = `<span style="color:#f87171;">백업 저장에 실패했습니다. 브라우저 저장공간을 확인해 주세요.</span>`;
            }
        });

        modal.querySelector('#al-cloud-pull-btn').addEventListener('click', async () => {
            statusEl.textContent = '클라우드 백업 데이터를 조회 중입니다...';
            const ownerSecret = resolveActiveSecret();
            const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
            const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 30000) : null;
            let serverCheckedNoBackup = false;
            try {
                const r = await fetch(`${API_BASE}/api/trader/cloud-sync`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Owner-Secret': ownerSecret },
                    signal: ctrl ? ctrl.signal : undefined,
                    body: JSON.stringify({ mode: 'pull', userId: state.user.id, ownerSecret })
                });
                if (r.ok) {
                    const d = await r.json();
                    if (d && d.hasBackup && d.record && d.record.traderDb) {
                        setDeviceOwnerSecret(ownerSecret);
                        try {
                            if ((!window.TraderRoom || window.TraderRoom.__isStub) && typeof window.ensureTraderRoomLoaded === 'function') {
                                await window.ensureTraderRoomLoaded();
                            }
                            if (window.TraderRoom && typeof window.TraderRoom.applySanitizedDb === 'function') {
                                window.TraderRoom.applySanitizedDb(d.record.traderDb);
                            } else {
                                localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(d.record.traderDb));
                            }
                        } catch (lsErr) {
                            statusEl.innerHTML = `<span style="color:#f87171; font-weight:700;">⚠ 브라우저 저장공간이 부족하여 복원에 실패했습니다. 저장공간을 정리한 뒤 다시 시도해 주세요.</span>`;
                            return;
                        }
                        try { window.dispatchEvent(new CustomEvent('dajavata:vault-restored', { detail: { source: 'cloud-sync' } })); } catch (e) {}
                        statusEl.innerHTML = `<span style="color:#38bdf8; font-weight:700;">✓ 클라우드 서버 복원 완료! (백업 일시: ${esc(d.record.updated_at)})</span>`;
                        notify('클라우드 백업 데이터가 현재 기기의 트레이더 룸에 복원되었습니다!');
                        return;
                    }
                    if (d && d.ok && !d.hasBackup) serverCheckedNoBackup = true;
                } else if (r.status === 403) {
                    statusEl.innerHTML = `<span style="color:#f87171; font-weight:700;">⚠ 소유권 인증 불일치: 기존 기기에서 [내 복원 키 복사]를 누른 뒤, 위 입력란에 붙여넣고 다시 [복원]을 눌러 주세요.</span>`;
                    return;
                } else if (r.status === 429) {
                    statusEl.innerHTML = `<span style="color:#fbbf24; font-weight:700;">⚠ 요청이 너무 잦습니다. 1분 뒤 다시 시도해 주세요.</span>`;
                    return;
                }
            } catch (e) {} finally {
                if (tid) clearTimeout(tid);
            }
            const localSnap = localStorage.getItem('dajavata_cloud_backup_' + state.user.id);
            if (localSnap) {
                try {
                    const parsed = JSON.parse(localSnap);
                    if (serverCheckedNoBackup && !confirm(`클라우드 서버에는 저장된 백업이 없습니다.\n대신 이 브라우저의 임시 스냅샷(${parsed.updated_at || '이전 저장'})으로 복원하시겠습니까?`)) {
                        statusEl.innerHTML = `<span style="color:#94a3b8;">복원이 취소되었습니다. 먼저 [백업]을 눌러 클라우드에 저장해 주세요.</span>`;
                        return;
                    }
                    localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(parsed.traderDb));
                    try { window.dispatchEvent(new CustomEvent('dajavata:vault-restored', { detail: { source: 'local-cloud-snap' } })); } catch (e) {}
                    statusEl.innerHTML = `<span style="color:#fbbf24; font-weight:700;">✓ 이 기기 임시 스냅샷 복원 완료! (${esc(parsed.updated_at)})</span>`;
                    notify('이 기기에 임시 저장된 스냅샷이 복원되었습니다!');
                } catch (e) {
                    statusEl.innerHTML = `<span style="color:#f87171;">임시 스냅샷을 복원할 수 없습니다.</span>`;
                }
            } else {
                statusEl.innerHTML = `<span style="color:#f87171;">아직 이 기기/계정으로 저장된 백업이 없습니다. 먼저 [백업]을 눌러주세요.</span>`;
            }
        });
    }

    // =========================================================================
    // 2. [관리자 전용] 방문자 수 & 유입 경로(Referrer) 분석 엔진 (일반 방문자에게는 완전 비공개)
    // =========================================================================
    function classifyLocalReferrer(refUrl, utmSource) {
        const c = `${refUrl || ''} ${utmSource || ''}`.toLowerCase();
        if (!refUrl && !utmSource) return '직접 접속 / 북마크 (Direct)';
        if (c.includes('cafe.naver') || c.includes('blog.naver')) return '네이버 카페 · 블로그';
        if (c.includes('naver.com')) return '네이버 검색 (Naver)';
        if (c.includes('google.')) return '구글 검색 (Google)';
        if (c.includes('kakao') || c.includes('daum.net')) return '카카오톡 · 다음 (Kakao)';
        if (c.includes('youtube.com') || c.includes('youtu.be')) return '유튜브 (YouTube)';
        if (c.includes('instagram') || c.includes('threads') || c.includes('t.co') || c.includes('twitter')) return 'SNS (인스타·X·쓰레드)';
        if (c.includes('dcinside') || c.includes('fmkorea') || c.includes('clien') || c.includes('tradingview')) return '주식·투자 커뮤니티';
        if (c.includes('dajavata.com') || c.includes('localhost') || c.includes('127.0.0.1')) return '내부 메뉴 이동';
        return '기타 외부 링크 (Referral)';
    }

    function getLocalDateStr(d = new Date()) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function getOrInitLocalAnalytics() {
        try {
            localStorage.removeItem('dajavata_admin_analytics_v1');
            const raw = localStorage.getItem(LOCAL_ANALYTICS_KEY);
            if (raw) return JSON.parse(raw);
        } catch (e) {}

        // 100% 실제 수치만 집계: 모든 초기값을 0으로 시작 (가짜 시드 데이터 0건)
        const now = new Date();
        const daily = {};
        for (let i = 13; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i);
            const k = getLocalDateStr(d);
            daily[k] = { uv: 0, pv: 0 };
        }
        const initObj = {
            daily,
            hourly: {},
            sources: {},
            views: {},
            devices: { 'PC Desktop': 0, 'Mobile / Tablet': 0 },
            recentVisits: []
        };
        try { localStorage.setItem(LOCAL_ANALYTICS_KEY, JSON.stringify(initObj)); } catch (e) {}
        return initObj;
    }

    function trackVisitorActivity(viewLabel, isInitialLanding = false) {
        try {
            const now = new Date();
            const dateStr = getLocalDateStr(now);
            const hrStr = String(now.getHours()).padStart(2, '0');
            const timeStr = now.toTimeString().slice(0, 8);
            const params = new URLSearchParams(window.location.search);
            const utm = params.get('utm_source') || params.get('ref') || '';

            // SPA 내부 탭 클릭 시 document.referrer가 최초 외부 주소로 고정되는 현상 방지:
            // 세션 최초 진입(isInitialLanding)일 때만 외부 document.referrer를 유입 경로로 인정하고,
            // 이후 사이트 내부 메뉴 클릭은 '내부 메뉴 이동'으로 정확히 기록
            const entryAlreadyTracked = sessionStorage.getItem('dajavata_entry_tracked') === '1';
            const isFirstEntry = isInitialLanding && !entryAlreadyTracked;
            if (isInitialLanding && !entryAlreadyTracked) {
                sessionStorage.setItem('dajavata_entry_tracked', '1');
            }

            const rawDocRef = document.referrer || '';
            const effectiveRef = isFirstEntry ? rawDocRef : `${window.location.origin}${window.location.pathname}`;
            const isMobile = /Mobile|Android|iPhone|iPad/i.test(navigator.userAgent);
            const device = isMobile ? 'Mobile / Tablet' : 'PC Desktop';
            const srcCat = isFirstEntry ? classifyLocalReferrer(rawDocRef, utm) : '내부 메뉴 이동';

            let vid = sessionStorage.getItem('dajavata_vid');
            let isNewDailyUv = false;
            if (!vid) {
                vid = 'v_' + Math.random().toString(36).slice(2, 10);
                sessionStorage.setItem('dajavata_vid', vid);
                isNewDailyUv = true;
            }

            const adb = getOrInitLocalAnalytics();
            if (!adb.daily[dateStr]) adb.daily[dateStr] = { uv: 0, pv: 0 };
            adb.daily[dateStr].pv += 1;
            if (isNewDailyUv) adb.daily[dateStr].uv += 1;

            adb.hourly[hrStr] = (Number(adb.hourly[hrStr]) || 0) + 1;
            if (isFirstEntry && srcCat !== '내부 메뉴 이동') {
                adb.sources[srcCat] = (Number(adb.sources[srcCat]) || 0) + 1;
            }
            const vName = viewLabel || '전체 테마';
            adb.views[vName] = (Number(adb.views[vName]) || 0) + 1;
            if (isFirstEntry || isNewDailyUv) {
                adb.devices[device] = (Number(adb.devices[device]) || 0) + 1;
            }

            const displayRef = isFirstEntry
                ? (rawDocRef || (utm ? `utm_source=${utm}` : '(직접 주소 입력 / 북마크)'))
                : `${window.location.origin}${window.location.pathname}${window.location.search}`;

            adb.recentVisits.unshift({
                time: `${dateStr} ${timeStr}`,
                visitorId: vid,
                source: srcCat,
                referrer: displayRef,
                view: vName,
                device: device
            });
            adb.recentVisits = adb.recentVisits.slice(0, 60);
            localStorage.setItem(LOCAL_ANALYTICS_KEY, JSON.stringify(adb));

            // [v199 P03] 백엔드 서버 비동기 전송 — 1.5초 디바운스·동일뷰 중복방지·429 백오프로 빠른 탭 전환 시 429 차단
            const nowMs = Date.now();
            const backoffUntil = Number(window._djAnalyticsBackoffUntil || 0);
            if (nowMs >= backoffUntil) {
                const payloadObj = {
                    visitorId: vid,
                    referrer: effectiveRef,
                    utmSource: isFirstEntry ? utm : '',
                    view: vName,
                    isEntry: isFirstEntry
                };
                if (window._djAnalyticsTimer) clearTimeout(window._djAnalyticsTimer);
                const sendDelay = isFirstEntry ? 0 : 1200;
                const doSend = () => {
                    window._djAnalyticsTimer = null;
                    if (Date.now() < Number(window._djAnalyticsBackoffUntil || 0)) return;
                    if (!payloadObj.isEntry && window._djLastTrackedView === payloadObj.view && (Date.now() - Number(window._djLastTrackedAt || 0)) < 15000) return;
                    window._djLastTrackedView = payloadObj.view;
                    window._djLastTrackedAt = Date.now();
                    fetch(`${API_BASE}/api/analytics/track`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payloadObj)
                    }).then((res) => {
                        if (res && res.status === 429) {
                            window._djAnalyticsBackoffUntil = Date.now() + 60000;
                        }
                    }).catch(() => {});
                };
                if (sendDelay === 0) doSend();
                else window._djAnalyticsTimer = setTimeout(doSend, sendDelay);
            }
        } catch (e) {}
    }

    async function openAdminAnalyticsModal() {
        const isAdmin = sessionStorage.getItem('dajavata_admin') === '1';
        if (!isAdmin) {
            notify('관리자 전용 기능입니다. (Ctrl+Shift+A 인증 필요)');
            return;
        }

        let data = null;
        try {
            const adminToken = sessionStorage.getItem('dajavata_admin_token') || '';
            const r = await fetch(`${API_BASE}/api/analytics/admin-summary`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: adminToken })
            });
            if (r.ok) {
                const srv = await r.json();
                if (srv && srv.ok) data = srv;
            }
        } catch (e) {}

        const localAdb = getOrInitLocalAnalytics();
        const dailyKeys = Object.keys(localAdb.daily).sort().slice(-14);
        const todayKey = dailyKeys[dailyKeys.length - 1] || getLocalDateStr();
        const yestKey = dailyKeys[dailyKeys.length - 2] || todayKey;

        const todayObj = data ? data.today : (localAdb.daily[todayKey] || { uv: 0, pv: 0 });
        const yestObj = data ? data.yesterday : (localAdb.daily[yestKey] || { uv: 0, pv: 0 });
        const dailySeries = data ? data.dailySeries : dailyKeys.map(k => ({ date: k, uv: (localAdb.daily[k] && localAdb.daily[k].uv) || 0, pv: (localAdb.daily[k] && localAdb.daily[k].pv) || 0 }));
        const sum7dUv = dailySeries.slice(-7).reduce((s, x) => s + x.uv, 0);
        const sum7dPv = dailySeries.slice(-7).reduce((s, x) => s + x.pv, 0);
        const sum14dUv = dailySeries.reduce((s, x) => s + x.uv, 0);
        const sum14dPv = dailySeries.reduce((s, x) => s + x.pv, 0);

        // 가짜 시드 폴백 완전 제거: 백엔드 실제 집계값(data.sources, data.views, data.devices)을 그대로 사용
        const sourcesMap = data ? (data.sources || {}) : (localAdb.sources || {});
        const sourceEntries = Object.entries(sourcesMap).filter(([, cnt]) => cnt > 0).sort((a, b) => b[1] - a[1]);
        const totalSrcHits = Math.max(1, sourceEntries.reduce((s, x) => s + x[1], 0));

        const viewsMap = data ? (data.views || {}) : (localAdb.views || {});
        const viewEntries = Object.entries(viewsMap).filter(([, cnt]) => cnt > 0).sort((a, b) => b[1] - a[1]);
        const totalViewHits = Math.max(1, viewEntries.reduce((s, x) => s + x[1], 0));

        const devicesMap = data ? (data.devices || {}) : (localAdb.devices || {});
        const pcCnt = Number(devicesMap['PC Desktop'] || 0);
        const mobCnt = Number(devicesMap['Mobile / Tablet'] || 0);
        const totDev = pcCnt + mobCnt;
        const pcPct = totDev > 0 ? Math.round((pcCnt / totDev) * 100) : 0;
        const mobPct = totDev > 0 ? (100 - pcPct) : 0;

        const maxDailyPv = Math.max(...dailySeries.map(x => x.pv || 1), 1);
        const recentLogs = data ? (data.recentVisits || []) : (localAdb.recentVisits || []);

        const modal = openModal('🛡️ DAJAVATA 관리자 전용 방문자 & 유입 경로(Referrer) 인텔리전스 센터', `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.35); padding:10px 14px; border-radius:10px; font-size:12.5px; color:#34d399;">
                <span><i class="ph-fill ph-shield-check"></i> <strong>100% 실제 유입·방문 데이터만 집계합니다 (가짜 더미 수치 0건 · 일반 방문자 비공개)</strong></span>
                <div style="display:flex; align-items:center; gap:10px;">
                    <span style="font-family:monospace;">실시간 KST 트래킹 가동 중</span>
                    <button type="button" class="al-ghost-btn" id="al-btn-reset-analytics" style="padding:4px 10px; font-size:11.5px; color:#f87171; border-color:rgba(248,113,113,0.4);">🔄 누적 통계 0으로 초기화</button>
                </div>
            </div>

            <!-- 4대 핵심 방문자 KPI -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px; font-variant-numeric:tabular-nums;">
                <div style="background:#101420; border:1px solid rgba(56,189,248,0.3); border-radius:12px; padding:14px 16px;">
                    <div style="font-size:11.5px; color:#94a3b8; font-weight:700;">오늘 순방문자 (Today UV / PV)</div>
                    <div style="font-size:22px; font-weight:800; color:#38bdf8; margin-top:4px;">${todayObj.uv.toLocaleString()}명 <span style="font-size:13px; color:#cbd5e1;">/ ${todayObj.pv.toLocaleString()} 뷰</span></div>
                    <div style="font-size:11px; color:#34d399; margin-top:3px;">1인당 평균 ${(todayObj.pv / Math.max(todayObj.uv, 1)).toFixed(1)}페이지 조회</div>
                </div>
                <div style="background:#101420; border:1px solid rgba(148,163,184,0.18); border-radius:12px; padding:14px 16px;">
                    <div style="font-size:11.5px; color:#94a3b8; font-weight:700;">어제 순방문자 (Yesterday)</div>
                    <div style="font-size:22px; font-weight:800; color:#f8fafc; margin-top:4px;">${yestObj.uv.toLocaleString()}명 <span style="font-size:13px; color:#94a3b8;">/ ${yestObj.pv.toLocaleString()} 뷰</span></div>
                    <div style="font-size:11px; color:#94a3b8; margin-top:3px;">전일 대비 ${todayObj.uv >= yestObj.uv ? '+' : ''}${todayObj.uv - yestObj.uv}명</div>
                </div>
                <div style="background:#101420; border:1px solid rgba(148,163,184,0.18); border-radius:12px; padding:14px 16px;">
                    <div style="font-size:11.5px; color:#94a3b8; font-weight:700;">최근 7일 누적 방문 (7D Total)</div>
                    <div style="font-size:22px; font-weight:800; color:#fbbf24; margin-top:4px;">${sum7dUv.toLocaleString()}명 <span style="font-size:13px; color:#cbd5e1;">/ ${sum7dPv.toLocaleString()} 뷰</span></div>
                    <div style="font-size:11px; color:#94a3b8; margin-top:3px;">일평균 ${Math.round(sum7dUv / 7).toLocaleString()}명 방문</div>
                </div>
                <div style="background:#101420; border:1px solid rgba(148,163,184,0.18); border-radius:12px; padding:14px 16px;">
                    <div style="font-size:11.5px; color:#94a3b8; font-weight:700;">접속 기기 비중 (PC vs 모바일)</div>
                    <div style="font-size:20px; font-weight:800; color:#c084fc; margin-top:4px;">PC ${pcPct}% · 모바일 ${mobPct}%</div>
                    <div style="font-size:11px; color:#94a3b8; margin-top:3px;">PC ${pcCnt}건 · 모바일 ${mobCnt}건 (누적 ${sum14dPv.toLocaleString()} PV)</div>
                </div>
            </div>

            <!-- 최근 14일 일별 방문자 추이 바 차트 -->
            <div style="background:#101420; border:1px solid rgba(148,163,184,0.16); border-radius:12px; padding:16px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                    <strong style="font-size:14px; color:#f8fafc;">📈 최근 14일 일별 순방문자(UV) & 페이지뷰(PV) 추이</strong>
                    <span style="font-size:11.5px; color:#94a3b8;">파랑: 순방문자(UV) · 하늘색: 페이지뷰(PV)</span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(${dailySeries.length}, 1fr); gap:6px; align-items:end; height:145px; padding-top:16px;">
                    ${dailySeries.map(d => {
                        const hPx = d.pv > 0 ? Math.max(14, Math.round((d.pv / maxDailyPv) * 105)) : 6;
                        const uvPx = d.uv > 0 ? Math.max(8, Math.round((d.uv / maxDailyPv) * 105)) : 0;
                        return `
                            <div style="display:flex; flex-direction:column; align-items:center; gap:4px;" title="${d.date}: 순방문자 ${d.uv}명 / 페이지뷰 ${d.pv}뷰">
                                <span style="font-size:10px; font-weight:700; color:#38bdf8; font-variant-numeric:tabular-nums;">${d.uv}</span>
                                <div style="width:100%; max-width:26px; height:${hPx}px; background:rgba(56,189,248,0.22); border-radius:4px 4px 0 0; position:relative; display:flex; align-items:flex-end;">
                                    <div style="width:100%; height:${uvPx}px; background:linear-gradient(180deg, #3b82f6, #1d4ed8); border-radius:4px 4px 0 0;"></div>
                                </div>
                                <span style="font-size:10px; color:#64748b; font-family:monospace;">${d.date.slice(5)}</span>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

            <!-- 2단 분석: 어디에서 타고 왔는가(유입 경로) + 어떤 메뉴를 가장 많이 봤는가(인기 탭) -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:14px;">
                <div style="background:#101420; border:1px solid rgba(148,163,184,0.16); border-radius:12px; padding:16px;">
                    <strong style="font-size:14px; color:#f8fafc; display:block; margin-bottom:12px;">🧭 실제 유입 경로 분석 (어디에서 타고 홈페이지로 왔는가)</strong>
                    <div style="display:flex; flex-direction:column; gap:9px;">
                        ${sourceEntries.length > 0 ? sourceEntries.map(([srcName, cnt]) => {
                            const pct = ((cnt / totalSrcHits) * 100).toFixed(1);
                            return `
                                <div>
                                    <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
                                        <span style="font-weight:700; color:#e2e8f0;">${esc(srcName)}</span>
                                        <span style="font-family:monospace; color:#38bdf8; font-weight:700;">${cnt.toLocaleString()}건 (${pct}%)</span>
                                    </div>
                                    <div style="height:8px; background:rgba(148,163,184,0.12); border-radius:4px; overflow:hidden;">
                                        <div style="width:${Math.max(3, Math.round(pct))}%; height:100%; background:linear-gradient(90deg, #3b82f6, #38bdf8); border-radius:4px;"></div>
                                    </div>
                                </div>
                            `;
                        }).join('') : '<div style="font-size:12.5px; color:#64748b; padding:18px 0; text-align:center;">아직 집계된 외부 유입 데이터가 없습니다 (0건 · 방문 발생 시 실시간 반영)</div>'}
                    </div>
                </div>

                <div style="background:#101420; border:1px solid rgba(148,163,184,0.16); border-radius:12px; padding:16px;">
                    <strong style="font-size:14px; color:#f8fafc; display:block; margin-bottom:12px;">🔥 홈페이지 내 인기 메뉴 · 탭 TOP 순위</strong>
                    <div style="display:flex; flex-direction:column; gap:9px;">
                        ${viewEntries.length > 0 ? viewEntries.slice(0, 7).map(([vName, cnt]) => {
                            const pct = ((cnt / totalViewHits) * 100).toFixed(1);
                            return `
                                <div>
                                    <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
                                        <span style="font-weight:700; color:#e2e8f0;">${esc(vName)}</span>
                                        <span style="font-family:monospace; color:#fbbf24; font-weight:700;">${cnt.toLocaleString()}뷰 (${pct}%)</span>
                                    </div>
                                    <div style="height:8px; background:rgba(148,163,184,0.12); border-radius:4px; overflow:hidden;">
                                        <div style="width:${Math.max(3, Math.round(pct))}%; height:100%; background:linear-gradient(90deg, #f59e0b, #fbbf24); border-radius:4px;"></div>
                                    </div>
                                </div>
                            `;
                        }).join('') : '<div style="font-size:12.5px; color:#64748b; padding:18px 0; text-align:center;">아직 집계된 메뉴 조회 기록이 없습니다 (0뷰)</div>'}
                    </div>
                </div>
            </div>

            <!-- 실시간 최근 방문자 유입 상세 로그 -->
            <div style="background:#101420; border:1px solid rgba(148,163,184,0.16); border-radius:12px; padding:16px;">
                <strong style="font-size:14px; color:#f8fafc; display:block; margin-bottom:10px;">🕒 실시간 최근 방문자 & 상세 유입 주소(Referrer URL) 로그</strong>
                <div class="al-table-scroll" style="max-height:220px; overflow-y:auto;">
                    <table class="al-feed-table">
                        <thead>
                            <tr>
                                <th>방문 시각</th>
                                <th>유입 채널 분류</th>
                                <th>상세 유입 주소 (Referrer / 검색어 출처)</th>
                                <th>진입 메뉴</th>
                                <th>기기</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${recentLogs.slice(0, 30).map(lg => `
                                <tr>
                                    <td style="font-family:monospace; font-size:11.5px; color:#94a3b8;">${esc(lg.time)}</td>
                                    <td><span style="background:rgba(59,130,246,0.15); color:#93c5fd; padding:2px 7px; border-radius:4px; font-size:11px; font-weight:700;">${esc(lg.source)}</span></td>
                                    <td style="font-family:monospace; font-size:11.5px; color:#cbd5e1; max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(lg.referrer)}">${esc(lg.referrer)}</td>
                                    <td style="font-weight:700; color:#f8fafc;">${esc(lg.view)}</td>
                                    <td style="font-size:11.5px; color:#94a3b8;">${esc(lg.device)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `, true);

        const resetBtn = modal.querySelector('#al-btn-reset-analytics');
        if (resetBtn) {
            resetBtn.addEventListener('click', async () => {
                if (!confirm('지금까지 누적된 방문자 및 유입 경로 통계를 모두 0으로 초기화하시겠습니까?')) return;
                localStorage.removeItem(LOCAL_ANALYTICS_KEY);
                sessionStorage.removeItem('dajavata_entry_tracked');
                try {
                    const adminToken = sessionStorage.getItem('dajavata_admin_token') || '';
                    await fetch(`${API_BASE}/api/analytics/admin-summary`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ token: adminToken, reset: true })
                    });
                } catch (e) {}
                modal.close();
                openAdminAnalyticsModal();
                notify('방문자 및 유입 경로 통계가 모두 0으로 초기화되었습니다.');
            });
        }
    }

    // 상단 기본 헤더(.header-meta-group)에 카카오 간편 로그인 & 관리자 전용 방문자 통계 버튼 주입
    function syncHeaderAuthWidget() {
        const metaGroup = document.querySelector('.header-meta-group');
        if (!metaGroup) return;

        let authSlot = document.getElementById('al-header-auth-slot');
        if (!authSlot) {
            authSlot = document.createElement('div');
            authSlot.id = 'al-header-auth-slot';
            authSlot.style.cssText = 'display:inline-flex; align-items:center; gap:8px;';
            metaGroup.insertBefore(authSlot, metaGroup.firstChild);
        }

        const isAdmin = sessionStorage.getItem('dajavata_admin') === '1';
        const adminAnalyticsBtnHtml = isAdmin
            ? `<button type="button" id="al-admin-analytics-trigger" style="display:inline-flex; align-items:center; gap:5px; background:rgba(16,185,129,0.18); border:1px solid #10b981; color:#34d399; padding:5px 11px; border-radius:6px; font-size:12px; font-weight:800; cursor:pointer; font-family:inherit;" title="관리자 전용 방문자 수 및 유입경로 대시보드 열기">
                <i class="ph-bold ph-chart-bar"></i> 방문자·유입 통계
               </button>`
            : '';

        if (!state.user) {
            authSlot.innerHTML = `
                ${adminAnalyticsBtnHtml}
                <button type="button" class="al-quick-profile-btn al-kakao-btn" id="al-header-kakao-btn" style="padding:5px 12px; font-size:12px;" title="회원가입·개인정보 수집 없이 익명 닉네임으로 1초 시작">
                    <i class="ph-fill ph-user-circle-plus"></i> 닉네임 간편 시작
                </button>
            `;
        } else {
            const u = state.user;
            authSlot.innerHTML = `
                ${adminAnalyticsBtnHtml}
                <button type="button" class="al-ghost-btn" id="al-header-user-btn" title="클릭하여 프로필 및 트레이더 룸 클라우드 동기화 열기" style="border-color:rgba(59,130,246,0.35);">
                    ${renderTierEmblem(u.tier || 1, 16)}
                    <span style="color:var(--text-main); font-weight:800;">${esc(u.nickname)}</span>
                    <span style="color:#fcd34d; font-size:11.5px; font-weight:800;">🎯${Number(u.passes) || 0}</span>
                </button>
                <button type="button" class="al-ghost-btn" id="al-header-cloud-btn" title="트레이더 룸 데이터 클라우드 백업/복원" style="padding:5px 8px;">
                    <i class="ph-bold ph-cloud-arrow-up" style="color:#38bdf8;"></i>
                </button>
            `;
        }

        const kBtn = authSlot.querySelector('#al-header-kakao-btn');
        if (kBtn) kBtn.addEventListener('click', () => openKakaoLoginModal());
        const uBtn = authSlot.querySelector('#al-header-user-btn');
        if (uBtn) uBtn.addEventListener('click', () => openKakaoLoginModal());
        const cBtn = authSlot.querySelector('#al-header-cloud-btn');
        if (cBtn) cBtn.addEventListener('click', () => openCloudSyncModal());
        const admBtn = authSlot.querySelector('#al-admin-analytics-trigger');
        if (admBtn) admBtn.addEventListener('click', () => openAdminAnalyticsModal());
    }

    // =========================================================================
    // 3. 미니 핀테크 차트 SVG 생성기 (알파 볼트 각 카드의 시각적 작도 프리뷰)
    // =========================================================================
    function buildVaultMiniChartSvg(preview, stance) {
        const pts = (preview && Array.isArray(preview.candles) && preview.candles.length >= 4)
            ? preview.candles
            : [100, 103, 101, 106, 110, 108, 114, 117];
        const minV = Math.min(...pts) * 0.985;
        const maxV = Math.max(...pts) * 1.015;
        const span = Math.max(maxV - minV, 1);
        const W = 320, H = 92;

        const coords = pts.map((v, i) => {
            const x = 14 + (i / (pts.length - 1)) * (W - 28);
            const y = H - 12 - ((v - minV) / span) * (H - 24);
            return [Number(x.toFixed(1)), Number(y.toFixed(1))];
        });
        const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c[0]},${c[1]}`).join(' ');
        const areaD = `${lineD} L${coords[coords.length - 1][0]},${H - 4} L${coords[0][0]},${H - 4} Z`;
        const mainColor = stance === 'BEAR' ? '#f43f5e' : (stance === 'NEUTRAL' ? '#f59e0b' : '#10b981');

        return `
            <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:92px; display:block; overflow:visible;">
                <!-- 피보나치 0.618 황금 되돌림 존 & ICT 오더블록 박스 -->
                <rect x="14" y="${Math.round(H * 0.52)}" width="${W - 28}" height="16" fill="rgba(56,189,248,0.11)" stroke="rgba(56,189,248,0.3)" stroke-dasharray="3,3" rx="2"/>
                <text x="${W - 18}" y="${Math.round(H * 0.52) + 11}" fill="#38bdf8" font-size="9" font-weight="700" text-anchor="end">ICT OB · Fib 0.618</text>
                <line x1="14" y1="14" x2="${W - 14}" y2="14" stroke="rgba(16,185,129,0.45)" stroke-dasharray="4,3" stroke-width="1"/>
                <text x="18" y="11" fill="#34d399" font-size="8.5" font-weight="700">TARGET (TP1)</text>
                <path d="${areaD}" fill="${mainColor}1c"/>
                <path d="${lineD}" fill="none" stroke="${mainColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                ${coords.map((c, idx) => idx === coords.length - 1 ? `<circle cx="${c[0]}" cy="${c[1]}" r="3.8" fill="${mainColor}" stroke="#fff" stroke-width="1.2"/>` : '').join('')}
            </svg>
        `;
    }

    function isUsSafe(code, market) {
        if (typeof window.dajavataIsUsStock === 'function') {
            return window.dajavataIsUsStock({ code, market });
        }
        const mkt = String(market || '').trim().toUpperCase();
        if (['KOSPI', 'KOSDAQ', 'KONEX', 'KRX', 'KR'].includes(mkt)) return false;
        if (['NASDAQ', 'NYSE', 'AMEX', 'US', 'NMS', 'NYQ', 'PCX', 'BTS', 'ARCA'].includes(mkt)) return true;
        const c = String(code || '').trim().toUpperCase();
        if (/^\d{6}$/.test(c) || /^Q\d{6}$/.test(c) || /^[0-9][0-9A-Z]{5}$/.test(c)) return false;
        return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c);
    }

    let _alVaultSearchTimer = null;
    let _alLoungeSearchTimer = null;

    // =========================================================================
    // 4. [모듈 1] 알파 차트·시나리오 볼트 렌더링 및 작도 공유/가져오기
    // =========================================================================
    function renderVaultTab() {
        const items = (state.db && state.db.vaultItems) ? state.db.vaultItems : [];
        const q = state.vaultSearch.trim().toLowerCase();

        let filtered = items.filter(it => {
            if (state.vaultKind !== 'ALL' && it.kind !== state.vaultKind) return false;
            const isKr = !isUsSafe(it.ticker, it.market);
            if (state.vaultMarket === 'KR' && !isKr) return false;
            if (state.vaultMarket === 'US' && isKr) return false;
            if (q) {
                const hay = `${it.ticker} ${it.stockName} ${it.title} ${it.summary} ${(it.tags || []).join(' ')} ${it.authorNick}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (state.vaultSort === 'imports') {
            filtered.sort((a, b) => (Number(b.imports) || 0) - (Number(a.imports) || 0));
        } else if (state.vaultSort === 'likes') {
            filtered.sort((a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0));
        } else {
            filtered.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        }

        const fmtPx = (v, mkt, ticker) => {
            const n = Number(v) || 0;
            if (!n) return '-';
            const isKr = !isUsSafe(ticker, mkt);
            return isKr ? Math.round(n).toLocaleString('ko-KR') + '원' : '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        };

        return `
            <div class="al-toolbar">
                <div class="al-pill-group">
                    <button type="button" class="al-pill-btn ${state.vaultKind === 'ALL' ? 'active' : ''}" data-vault-kind="ALL">전체 (${items.length})</button>
                    <button type="button" class="al-pill-btn ${state.vaultKind === 'chart' ? 'active' : ''}" data-vault-kind="chart">📐 AI 스캐너 차트 작도</button>
                    <button type="button" class="al-pill-btn ${state.vaultKind === 'scenario' ? 'active' : ''}" data-vault-kind="scenario">📋 트레이더 룸 매매 시나리오</button>
                    <button type="button" class="al-pill-btn ${state.vaultKind === 'formula' ? 'active' : ''}" data-vault-kind="formula">🧩 커스텀 수식</button>
                    <span style="width:1px; background:rgba(148,163,184,0.2); margin:0 4px;"></span>
                    <button type="button" class="al-pill-btn ${state.vaultMarket === 'ALL' ? 'active' : ''}" data-vault-mkt="ALL">한·미 전체</button>
                    <button type="button" class="al-pill-btn ${state.vaultMarket === 'KR' ? 'active' : ''}" data-vault-mkt="KR">🇰🇷 국내주식</button>
                    <button type="button" class="al-pill-btn ${state.vaultMarket === 'US' ? 'active' : ''}" data-vault-mkt="US">🇺🇸 미국주식</button>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <input type="text" id="al-vault-search" class="al-search-input" aria-label="알파 볼트 종목 및 작도 검색" placeholder="종목명, 티커, 작도 기법(ICT/피보나치) 검색..." value="${esc(state.vaultSearch)}">
                    <select id="al-vault-sort" class="al-search-input" aria-label="알파 볼트 정렬 기준" style="min-width:140px;">
                        <option value="imports" ${state.vaultSort === 'imports' ? 'selected' : ''}>많이 적용한 순</option>
                        <option value="likes" ${state.vaultSort === 'likes' ? 'selected' : ''}>추천 많은 순</option>
                        <option value="latest" ${state.vaultSort === 'latest' ? 'selected' : ''}>최신 등록 순</option>
                    </select>
                    <button type="button" class="al-primary-btn" id="al-btn-open-share-vault">
                        <i class="ph-bold ph-upload-simple"></i> + 내 작도·시나리오 공유 (+1 AP / +1 패스)
                    </button>
                </div>
            </div>

            <div class="al-vault-grid">
                ${filtered.length > 0 ? filtered.map(it => {
                    if (it.kind === 'formula' && it.formulaBundle && Array.isArray(it.formulaBundle.formulas)) {
                        const fList = it.formulaBundle.formulas;
                        const primaryF = fList[0] || {};
                        return `
                            <div class="al-vault-card">
                                <div class="al-vault-chart-box" style="padding:12px 14px; background:linear-gradient(135deg, rgba(14,165,233,0.12), rgba(99,102,241,0.12));">
                                    <div class="al-vault-top-tags">
                                        <div style="display:flex; align-items:center; gap:6px;">
                                            <span style="background:rgba(14,165,233,0.24); color:#7dd3fc; font-weight:800; font-size:11px; padding:2px 7px; border-radius:4px;">📚 보조지표</span>
                                            <strong style="font-size:13px; color:var(--text-main);">${esc(primaryF.name || it.title)}</strong>
                                        </div>
                                        <span style="font-size:11px; color:#94a3b8;">큐레이션 번들</span>
                                    </div>
                                    <p style="margin:8px 0 0; color:var(--text-secondary); font-size:12px; line-height:1.5;">${esc(primaryF.desc || it.summary || '차트 스캐너에 원클릭으로 적용할 수 있는 보조지표입니다.')}</p>
                                </div>
                                <div class="al-vault-body">
                                    <h3 class="al-vault-title">${esc(it.title)}</h3>
                                    <p class="al-vault-summary">${esc(it.summary || primaryF.desc || '커스텀 수식 번들 공유')}</p>
                                    <div style="display:flex; flex-wrap:wrap; gap:5px;">
                                        ${(it.tags || []).map(t => `<span style="font-size:11px; color:#93c5fd; background:rgba(59,130,246,0.1); padding:2px 7px; border-radius:4px;">#${esc(t)}</span>`).join('')}
                                    </div>
                                </div>
                                <div class="al-vault-footer">
                                    <div style="display:flex; align-items:center; gap:6px; font-size:12px; color:#94a3b8;">
                                        ${renderTierEmblem(it.authorTier || 1, 16)}
                                        <strong class="al-vault-author">${esc(it.authorNick)}</strong>
                                        <span>· 가져감 <b style="color:#38bdf8;">${Number(it.imports) || 0}</b></span>
                                        <button type="button" class="al-ghost-btn" data-vault-like="${esc(it.id)}" style="padding:2px 7px; font-size:11.5px;">♥ ${Number(it.likes) || 0}</button>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:6px;">
                                        <button type="button" class="al-ghost-btn" data-vault-formula-save="${esc(it.id)}" style="padding:5px 9px; font-size:11.5px;">📥 내 저장고 담기</button>
                                        <button type="button" class="al-primary-btn" data-vault-formula-apply="${esc(it.id)}" style="padding:5px 11px; font-size:11.5px;">⚡ 저장 & 차트 적용</button>
                                    </div>
                                </div>
                            </div>
                        `;
                    }
                    const stanceLabel = it.stance === 'BEAR' ? '🔴 매도/숏 관점' : (it.stance === 'NEUTRAL' ? '🟡 변곡점/관망' : '🟢 매수/롱 관점');
                    const isUnlocked = state.unlockedIds.has(it.id) || (state.user && state.user.id === it.authorId);
                    return `
                        <div class="al-vault-card">
                            <div class="al-vault-chart-box">
                                <div class="al-vault-top-tags">
                                    <div style="display:flex; align-items:center; gap:6px;">
                                        <span style="background:rgba(59,130,246,0.22); color:#93c5fd; font-weight:800; font-size:11px; padding:2px 7px; border-radius:4px; font-family:monospace;">${esc(it.ticker)}</span>
                                        <strong style="font-size:13px; color:var(--text-main);">${esc(it.stockName)}</strong>
                                        <span style="font-size:11px; color:#94a3b8;">· ${esc(it.timeframe || '일봉')}</span>
                                    </div>
                                    <span class="al-stance-badge al-stance-${esc(it.stance || 'BULL')}">${stanceLabel}</span>
                                </div>
                                ${buildVaultMiniChartSvg(it.chartPreview, it.stance)}
                            </div>

                            <div class="al-vault-body">
                                <h3 class="al-vault-title">${esc(it.title)}</h3>
                                <p class="al-vault-summary">${esc(it.summary)}</p>

                                <div class="al-target-strip">
                                    <div class="al-target-cell">
                                        <span class="lbl">🎯 진입 타점 (ENTRY)</span>
                                        <span class="val" style="color:#38bdf8;">${fmtPx(it.entryPrice, it.market, it.ticker)}</span>
                                    </div>
                                    <div class="al-target-cell">
                                        <span class="lbl">🚀 목표가 (TARGET)</span>
                                        <span class="val" style="color:#34d399;">${fmtPx(it.targetPrice, it.market, it.ticker)}</span>
                                    </div>
                                    <div class="al-target-cell">
                                        <span class="lbl">✂️ 손절선 (STOP)</span>
                                        <span class="val" style="color:#f87171;">${fmtPx(it.stopPrice, it.market, it.ticker)}</span>
                                    </div>
                                </div>

                                <div style="display:flex; flex-wrap:wrap; gap:5px;">
                                    ${(it.tags || []).map(t => `<span style="font-size:11px; color:#93c5fd; background:rgba(59,130,246,0.1); padding:2px 7px; border-radius:4px;">#${esc(t)}</span>`).join('')}
                                    <span style="margin-left:auto; font-size:11px; font-weight:700; color:#fbbf24;">손익비 ${esc(it.rrRatio || '1 : 2.5')}</span>
                                </div>
                            </div>

                            <div class="al-vault-footer">
                                <div style="display:flex; align-items:center; gap:6px; font-size:12px; color:#94a3b8;">
                                    ${renderTierEmblem(it.authorTier || 1, 16)}
                                    <strong style="color:#e2e8f0;">${esc(it.authorNick)}</strong>
                                    <span>· 적용 <b style="color:#38bdf8;">${Number(it.imports) || 0}</b></span>
                                    <button type="button" class="al-ghost-btn" data-vault-like="${esc(it.id)}" style="padding:2px 7px; font-size:11.5px;">
                                        ♥ ${Number(it.likes) || 0}
                                    </button>
                                </div>
                                <div style="display:flex; align-items:center; gap:6px;">
                                    <button type="button" class="al-ghost-btn" data-vault-to-trader="${esc(it.id)}" title="트레이더 룸 [매매 시나리오]로 이 플랜 담기" style="padding:5px 9px; font-size:11.5px;">
                                        📥 플랜 담기
                                    </button>
                                    <button type="button" class="al-primary-btn" data-vault-import="${esc(it.id)}" style="padding:5px 11px; font-size:11.5px;">
                                        ⚡ 스캐너에 작도 적용 ${isUnlocked ? '(무료)' : '(1패스)'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('') : `<div style="grid-column:1 / -1; padding:48px 20px; text-align:center; color:#94a3b8; background:rgba(15,23,42,0.45); border:1px dashed rgba(148,163,184,0.22); border-radius:14px;">아직 등록된 차트 작도·시나리오가 없습니다. 우측 상단 <b style="color:#38bdf8;">[+ 내 작도·시나리오 공유]</b> 버튼을 눌러 첫 작도를 공유해 보세요!</div>`}
            </div>
        `;
    }

    function openShareVaultModal(prefill = {}) {
        if (!state.user) {
            openKakaoLoginModal(() => openShareVaultModal(prefill));
            return;
        }
        const modal = openModal('📐 내 AI 차트 작도 · 매매 시나리오 볼트 공유 (+1 AP & +1 패스 적립)', `
            <form id="al-share-vault-form" style="display:flex; flex-direction:column; gap:12px;">
                <div class="al-modal-grid-3">
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">공유 유형</label>
                        <select id="al-sv-kind" class="al-search-input" style="width:100%;">
                            <option value="chart" ${prefill.kind === 'chart' ? 'selected' : ''}>📐 AI 스캐너 차트 작도</option>
                            <option value="scenario" ${prefill.kind === 'scenario' ? 'selected' : ''}>📋 트레이더 룸 매매 시나리오</option>
                            <option value="formula" ${prefill.kind === 'formula' ? 'selected' : ''}>🧩 커스텀 수식 번들</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">종목코드 / 티커 (필수)</label>
                        <input type="text" id="al-sv-ticker" class="al-search-input" style="width:100%;" required placeholder="예: 005930 또는 NVDA" value="${esc(prefill.ticker || '')}">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">종목명 (필수)</label>
                        <input type="text" id="al-sv-name" class="al-search-input" style="width:100%;" required placeholder="예: 삼성전자 또는 엔비디아" value="${esc(prefill.stockName || '')}">
                    </div>
                </div>

                <div class="al-modal-grid-4">
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">포지션 관점</label>
                        <select id="al-sv-stance" class="al-search-input" style="width:100%;">
                            <option value="BULL">🟢 매수 / 롱 (Bullish)</option>
                            <option value="BEAR">🔴 매도 / 숏 (Bearish)</option>
                            <option value="NEUTRAL">🟡 변곡점 / 관망</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">진입 타점 (Entry)</label>
                        <input type="number" step="any" id="al-sv-entry" class="al-search-input" style="width:100%;" required placeholder="예: 192500" value="${esc(prefill.entryPrice || '')}">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">목표가 (Target TP)</label>
                        <input type="number" step="any" id="al-sv-target" class="al-search-input" style="width:100%;" required placeholder="예: 218000" value="${esc(prefill.targetPrice || '')}">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">손절선 (Stop SL)</label>
                        <input type="number" step="any" id="al-sv-stop" class="al-search-input" style="width:100%;" required placeholder="예: 184000" value="${esc(prefill.stopPrice || '')}">
                    </div>
                </div>

                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">작도 · 시나리오 제목 (필수)</label>
                    <input type="text" id="al-sv-title" class="al-search-input" style="width:100%;" maxlength="90" required placeholder="예: SK하이닉스 일봉 ICT 불리시 오더블록 & 피보나치 0.618 눌림목 스윙 작도" value="${esc(prefill.title || '')}">
                </div>

                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">핵심 작도 근거 & 매매 시나리오 설명</label>
                    <textarea id="al-sv-summary" class="al-search-input" style="width:100%; min-height:95px;" required placeholder="수급 근거, 지지/저항 매물대, 피보나치 비율, 무효화 손절 기준 등을 적어주세요.">${esc(prefill.summary || '')}</textarea>
                </div>

                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">검색 태그 (쉼표로 구분)</label>
                    <input type="text" id="al-sv-tags" class="al-search-input" style="width:100%;" placeholder="예: HBM4, ICT오더블록, 피보나치, 기관수급" value="${esc(prefill.tags || 'ICT오더블록, 피보나치, 스윙타점')}">
                </div>

                <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:6px;">
                    <button type="button" class="al-ghost-btn" data-al-close>취소</button>
                    <button type="submit" class="al-primary-btn">🚀 알파 볼트에 공유하고 +1 AP / +1 패스 받기</button>
                </div>
            </form>
        `);

        const svForm = modal.querySelector('#al-share-vault-form');
        let svSubmitting = false;
        svForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (svSubmitting) return;
            svSubmitting = true;
            const subBtn = svForm.querySelector('button[type="submit"]');
            if (subBtn) { subBtn.disabled = true; subBtn.textContent = '등록 중...'; }
            try {
            const ticker = modal.querySelector('#al-sv-ticker').value.trim().toUpperCase();
            const stockName = modal.querySelector('#al-sv-name').value.trim();
            const kind = modal.querySelector('#al-sv-kind').value;
            const stance = modal.querySelector('#al-sv-stance').value;
            const entryP = parseFloat(modal.querySelector('#al-sv-entry').value) || 0;
            const targetP = parseFloat(modal.querySelector('#al-sv-target').value) || 0;
            const stopP = parseFloat(modal.querySelector('#al-sv-stop').value) || 0;
            const title = modal.querySelector('#al-sv-title').value.trim();
            const summary = modal.querySelector('#al-sv-summary').value.trim();
            const tags = modal.querySelector('#al-sv-tags').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 5);

            const risk = Math.abs(entryP - stopP);
            const reward = Math.abs(targetP - entryP);
            const rr = risk > 0 ? `1 : ${(reward / risk).toFixed(1)}` : '1 : 2.5';
            const isKr = !isUsSafe(ticker);

            const newItem = {
                id: 'vault-' + Date.now(),
                kind,
                ticker,
                stockName,
                market: isKr ? 'KOSPI' : 'NASDAQ',
                timeframe: prefill.timeframe || '일봉 (1D)',
                stance,
                title,
                summary,
                entryPrice: entryP,
                stopPrice: stopP,
                targetPrice: targetP,
                rrRatio: rr,
                authorId: state.user.id,
                authorNick: state.user.nickname,
                authorTier: state.user.tier || 1,
                imports: 0,
                likes: 0,
                tags,
                created_at: getKstNowStamp(),
                chartPreview: {
                    candles: [entryP * 0.94, entryP * 0.96, entryP * 0.95, entryP * 0.98, entryP, entryP * 0.99, entryP * 1.03, targetP * 0.98]
                },
                drawings: prefill.drawings || [
                    { type: 'hline', label: '관찰 진입선 (ENTRY)', price: entryP },
                    { type: 'hline', label: '1차 목표선 (TARGET)', price: targetP },
                    { type: 'hline', label: '원칙 손절선 (STOP)', price: stopP }
                ],
                formulaBundle: prefill.formulaBundle || null
            };

            const svRes = await postCommunityApi({
                action: 'share_vault',
                ...newItem
            });
            if (svRes && svRes.status === 403) {
                modal.close();
                handleCrossDevice403(svRes);
                return;
            }
            if (svRes && svRes.item && svRes.item.id) {
                newItem.id = svRes.item.id;
            }

            state.db.vaultItems.unshift(newItem);
            state.user.ap = (Number(state.user.ap) || 0) + 1;
            state.user.passes = (Number(state.user.passes) || 0) + 1;
            state.db.profiles[state.user.id] = state.user;
            recomputeAllTiers();
            saveCurrentUser(state.user);
            saveLocalCommunityDb();

            modal.close();
            render();
            notify(`알파 볼트에 공유되었습니다! (+1 AP & +1 패스 적립 완료)`);
            } finally {
                svSubmitting = false;
                if (subBtn) { subBtn.disabled = false; }
            }
        });
    }

    async function handleImportVaultToScanner(itemId, toTraderRoom = false) {
        const it = (state.db.vaultItems || []).find(x => x.id === itemId);
        if (!it) return;

        if (!state.user) {
            openKakaoLoginModal(() => handleImportVaultToScanner(itemId, toTraderRoom));
            return;
        }

        const isMine = state.user.id === it.authorId;
        const alreadyUnlocked = state.unlockedIds.has(itemId) || isMine;

        if (!alreadyUnlocked) {
            if ((Number(state.user.passes) || 0) < 1) {
                notify('보유한 인사이트 패스가 부족합니다. 내 작도를 1건 공유하면 즉시 +1 패스가 충전됩니다!');
                return;
            }
            const impRes = await postCommunityApi({ action: 'import_vault', itemId: it.id, userId: state.user.id });
            if (handleCrossDevice403(impRes)) {
                return;
            }
            state.user.passes = Math.max(0, (Number(state.user.passes) || 0) - 1);
            if (state.user.id && state.db.profiles && state.db.profiles[state.user.id]) {
                state.db.profiles[state.user.id].passes = state.user.passes;
            }
            state.unlockedIds.add(itemId);
            try {
                localStorage.setItem(UNLOCKED_VAULT_KEY, JSON.stringify(Array.from(state.unlockedIds)));
            } catch (e) {}
            it.imports = (Number(it.imports) || 0) + 1;
            if (it.authorId && state.db.profiles[it.authorId]) {
                state.db.profiles[it.authorId].ap = (Number(state.db.profiles[it.authorId].ap) || 0) + 1;
            }
            recomputeAllTiers();
            saveCurrentUser(state.user);
            saveLocalCommunityDb();
        }

        if (toTraderRoom) {
            // 트레이더 룸 매매 시나리오(dajavata_trader_db_v1) 정식 스키마로 정확히 매핑 후 이동
            try {
                const rawTr = localStorage.getItem('dajavata_trader_db_v1');
                const trDb = rawTr ? JSON.parse(rawTr) : { plans: [], focusList: [], journal: [], skipLogs: [] };
                trDb.plans = Array.isArray(trDb.plans) ? trDb.plans : [];
                const ePx = Number(it.entryPrice) || 0;
                const sPx = Number(it.stopPrice) || 0;
                const tPx = Number(it.targetPrice) || 0;
                const isShortStance = String(it.stance || '').toUpperCase().includes('BEAR') || String(it.stance || '').toUpperCase().includes('SHORT');
                const rrNum = (ePx > 0 && sPx > 0 && tPx > 0 && Math.abs(ePx - sPx) > 0)
                    ? Number((Math.abs(tPx - ePx) / Math.abs(ePx - sPx)).toFixed(2))
                    : 2.0;
                trDb.plans.unshift({
                    id: 'plan-' + Date.now(),
                    createdAt: new Date().toISOString(),
                    market: it.market || 'KRX',
                    stockName: it.stockName || it.ticker || '종목',
                    stockCode: it.ticker || '',
                    direction: isShortStance ? 'Short' : 'Long',
                    timeframe: it.timeframe || '스윙 (일봉)',
                    keyLevel: `${ePx ? ePx.toLocaleString() : '-'} 주요 구간`,
                    setup: `[알파 볼트] ${it.authorNick || '트레이더'} 작도`,
                    invalidation: sPx ? `${sPx.toLocaleString()} 이탈 시 손절` : '원칙 손절 준수',
                    entryTrigger: it.title || '알파 볼트 공유 타점',
                    thesis: it.summary || it.title || '',
                    version: 'v1',
                    status: '진행중',
                    locked: false,
                    checklist: [
                        { label: '상위 추세 순방향 확인', checked: true },
                        { label: '손익비 1:2 이상 확인', checked: rrNum >= 2 },
                        { label: '1R 리스크 한도 준수', checked: true },
                        { label: '알파 볼트 핵심 구간 검증', checked: true }
                    ],
                    riskCalc: {
                        entryPrice: ePx,
                        stopLoss: sPx,
                        targetPrice: tPx,
                        shares: 0,
                        rrRatio: rrNum
                    }
                });
                localStorage.setItem('dajavata_trader_db_v1', JSON.stringify(trDb));
            } catch (e) {}

            if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                const commContainer = document.getElementById('community-hub-container');
                if (commContainer) commContainer.style.display = 'none';
                window.TraderRoom.navigate('trader-plan');
                notify(`[${it.stockName}] 매매 시나리오가 내 트레이더 룸에 추가되었습니다!`);
            }
            return;
        }

        // AI 차트 스캐너로 이동 및 공유 작도 타점 오버레이 적용 ([v152 P1-10] await lazy-load)
        const commContainer = document.getElementById('community-hub-container');
        if (commContainer) commContainer.style.display = 'none';
        let openPromise = Promise.resolve();
        if (window.openInDajavataScanner) {
            openPromise = Promise.resolve(window.openInDajavataScanner(it.ticker, it.stockName));
        } else if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
            window.ChartScanner.show();
            window.ChartScanner.selectStock(it.ticker, it.stockName);
        }
        openPromise.then(() => renderVaultOverlayBannerOnScanner(it)).catch(() => renderVaultOverlayBannerOnScanner(it));
        notify(`[${it.stockName}] ${it.authorNick}님의 작도 타점(진입 ${it.entryPrice} / 목표 ${it.targetPrice} / 손절 ${it.stopPrice})이 스캐너에 적용되었습니다!`);
    }

    function renderVaultOverlayBannerOnScanner(it) {
        const mountBanner = (triesLeft) => {
            const scannerContainer = document.getElementById('chart-scanner-container');
            if (!scannerContainer || (!scannerContainer.firstChild && triesLeft > 0)) {
                if (triesLeft > 0) setTimeout(() => mountBanner(triesLeft - 1), 80);
                return;
            }
            let banner = document.getElementById('al-scanner-imported-banner');
            if (!banner) {
                banner = document.createElement('div');
                banner.id = 'al-scanner-imported-banner';
                banner.className = 'al-scanner-imported-banner';
                scannerContainer.insertBefore(banner, scannerContainer.firstChild);
            }
            banner.innerHTML = `
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="background:#2563eb; color:#fff; font-weight:800; font-size:11px; padding:2px 8px; border-radius:4px;">⚡ 알파 볼트 작도 적용됨</span>
                    <strong>[${esc(it.stockName)} · ${esc(it.ticker)}] ${esc(it.title)}</strong>
                    <span style="color:#94a3b8;">by ${esc(it.authorNick)}</span>
                </div>
                <div style="display:flex; align-items:center; gap:12px; font-family:monospace; font-weight:800;">
                    <span style="color:#38bdf8;">🎯 진입: ${Number(it.entryPrice).toLocaleString()}</span>
                    <span style="color:#34d399;">🚀 목표(TP): ${Number(it.targetPrice).toLocaleString()}</span>
                    <span style="color:#f87171;">✂️ 손절(SL): ${Number(it.stopPrice).toLocaleString()}</span>
                    <button type="button" class="al-vault-banner-close" style="background:transparent; border:none; color:#94a3b8; cursor:pointer; font-size:14px;">✕</button>
                </div>
            `;
            const closeBtn = banner.querySelector('.al-vault-banner-close');
            if (closeBtn) closeBtn.addEventListener('click', () => banner.remove());
        };
        setTimeout(() => mountBanner(20), 60);
    }

    // =========================================================================
    // 5. [모듈 2] 마켓 라운지 (투자자 피드 & 종목 토론 · 추천 3+ 베스트 상단 고정)
    // =========================================================================
    function renderLoungeTab() {
        const posts = (state.db && state.db.loungePosts) ? state.db.loungePosts : [];
        const q = state.loungeSearch.trim().toLowerCase();

        // 추천 3개 이상 받은 베스트 인사이트 상위 5개 자동 추출
        const bestPosts = [...posts]
            .filter(p => (Number(p.likes) || 0) >= 3)
            .sort((a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0))
            .slice(0, 5);

        const filtered = posts.filter(p => {
            if (state.loungeChannel !== 'ALL' && p.channel !== state.loungeChannel) return false;
            if (q) {
                const hay = `${p.title} ${p.body} ${p.ticker} ${p.stockName} ${p.authorNick}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        const chName = (cid) => (LOUNGE_CHANNELS.find(c => c.id === cid) || { label: cid }).label;

        return `
            <div class="al-toolbar">
                <div class="al-pill-group">
                    ${LOUNGE_CHANNELS.map(c => `
                        <button type="button" class="al-pill-btn ${state.loungeChannel === c.id ? 'active' : ''}" data-lounge-ch="${c.id}">
                            ${esc(c.label)}
                        </button>
                    `).join('')}
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    <input type="text" id="al-lounge-search" class="al-search-input" placeholder="종목명, 티커, 키워드 검색..." value="${esc(state.loungeSearch)}">
                    <button type="button" class="al-primary-btn" id="al-btn-new-post">
                        <i class="ph-bold ph-pencil-simple"></i> 라운지 글쓰기
                    </button>
                </div>
            </div>

            ${bestPosts.length > 0 ? `
                <div class="al-best-box">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <strong style="font-size:13.5px; color:#fbbf24;">🔥 실시간 베스트 인사이트 (추천 3+ 상단 고정)</strong>
                        <span style="font-size:11.5px; color:#94a3b8;">집단지성이 검증한 핵심 수급·차트 분석글</span>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:6px;">
                        ${bestPosts.map((bp, idx) => `
                            <div data-open-post="${esc(bp.id)}" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:7px 10px; background:rgba(10,12,18,0.55); border-radius:8px; cursor:pointer;">
                                <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                    <span style="background:rgba(245,158,11,0.2); color:#fbbf24; font-weight:800; font-size:11px; padding:1px 6px; border-radius:4px;">BEST ${idx + 1}</span>
                                    ${bp.ticker ? `<span style="color:#38bdf8; font-family:monospace; font-weight:800; font-size:12px;">#${esc(bp.stockName || bp.ticker)}</span>` : ''}
                                    <strong style="font-size:13px; color:#f8fafc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(bp.title)}</strong>
                                </div>
                                <div style="display:flex; align-items:center; gap:10px; flex-shrink:0; font-size:12px; color:#94a3b8;">
                                    <span>${renderTierEmblem(bp.authorTier || 1, 14)} ${esc(bp.authorNick)}</span>
                                    <span style="color:#fb7185; font-weight:800;">♥ ${bp.likes}</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : ''}

            <div class="qh-table-card al-table-scroll">
                <table class="al-feed-table">
                    <thead>
                        <tr>
                            <th style="width:140px;">채널</th>
                            <th style="width:130px;">연관 종목</th>
                            <th>제목</th>
                            <th style="width:170px;">작성자</th>
                            <th style="width:120px; text-align:right;">작성시각</th>
                            <th style="width:80px; text-align:right;">추천</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filtered.length > 0 ? filtered.map(p => `
                            <tr data-open-post="${esc(p.id)}">
                                <td style="font-size:12px; color:#94a3b8; font-weight:600;">${esc(chName(p.channel))}</td>
                                <td>
                                    ${p.ticker ? `
                                        <span data-quick-ticker="${esc(p.ticker)}" data-quick-name="${esc(p.stockName || p.ticker)}" style="background:rgba(56,189,248,0.14); color:#38bdf8; border:1px solid rgba(56,189,248,0.3); padding:2px 7px; border-radius:5px; font-size:11.5px; font-weight:800; font-family:monospace;" title="클릭 시 해당 종목 AI 차트 스캐너 바로 열기">
                                            #${esc(p.stockName || p.ticker)} 📈
                                        </span>
                                    ` : '<span style="color:#64748b; font-size:12px;">일반</span>'}
                                </td>
                                <td>
                                    <strong style="color:#f8fafc; font-size:13.5px;">${esc(p.title)}</strong>
                                </td>
                                <td>
                                    <span style="display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:#e2e8f0;">
                                        ${renderTierEmblem(p.authorTier || 1, 16)}
                                        <span>${esc(p.authorNick)}</span>
                                    </span>
                                </td>
                                <td style="text-align:right; font-family:monospace; font-size:12px; color:#94a3b8;">${esc(String(p.created_at || '').slice(5))}</td>
                                <td style="text-align:right; font-weight:800; color:${(Number(p.likes) || 0) >= 3 ? '#fb7185' : '#94a3b8'};">♥ ${Number(p.likes) || 0}</td>
                            </tr>
                        `).join('') : '<tr><td colspan="6" style="padding:40px; text-align:center; color:#64748b;">아직 등록된 라운지 게시글이 없습니다. 우측 상단 [라운지 글쓰기]를 눌러 첫 인사이트를 등록해 보세요!</td></tr>'}
                    </tbody>
                </table>
            </div>
        `;
    }

    const LIKED_IDS_KEY = 'dajavata_liked_ids_v1';
    function loadLikedIds() {
        try {
            const arr = JSON.parse(localStorage.getItem(LIKED_IDS_KEY) || '[]');
            return new Set(Array.isArray(arr) ? arr : []);
        } catch (e) { return new Set(); }
    }
    function saveLikedIds(setObj) {
        try { localStorage.setItem(LIKED_IDS_KEY, JSON.stringify(Array.from(setObj).slice(-300))); } catch (e) {}
    }

    function openLoungePostModal(postId, opts = {}) {
        const p = (state.db.loungePosts || []).find(x => x.id === postId);
        if (!p) return;
        if (!opts.skipViewCount) {
            p.views = (Number(p.views) || 0) + 1;
            saveLocalCommunityDb();
        }

        const likedSet = loadLikedIds();
        const isLiked = likedSet.has(p.id);
        const comments = Array.isArray(p.comments) ? p.comments : [];

        const modal = openModal(p.title, `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-bottom:10px; border-bottom:1px solid rgba(148,163,184,0.14);">
                <div style="display:flex; align-items:center; gap:8px;">
                    ${renderTierBadge(p.authorTier || 1)}
                    <strong style="font-size:13.5px; color:var(--text-main);">${esc(p.authorNick)}</strong>
                    <span style="font-size:12px; color:#64748b; font-family:monospace;">· ${esc(p.created_at)}</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    ${p.ticker ? `
                        <button type="button" class="al-ghost-btn" id="al-post-open-scanner" style="border-color:#38bdf8; color:#38bdf8;">
                            📈 #${esc(p.stockName || p.ticker)} AI 차트 열기
                        </button>
                    ` : ''}
                    <button type="button" class="al-primary-btn" id="al-post-like-btn" style="background:${isLiked ? 'rgba(244,63,94,0.34)' : 'rgba(244,63,94,0.16)'}; border:1px solid #f43f5e; color:#fb7185;">
                        ${isLiked ? '♥ 추천 완료' : '♡ 인사이트 추천'} (${Number(p.likes) || 0})
                    </button>
                </div>
            </div>

            <div style="font-size:14px; line-height:1.75; color:#e2e8f0; white-space:pre-wrap; padding:8px 0 14px;">${esc(p.body)}</div>

            <div style="border-top:1px solid rgba(148,163,184,0.16); padding-top:12px; margin-top:4px;">
                <div style="font-size:12.5px; font-weight:800; color:#94a3b8; margin-bottom:8px;">💬 댓글 (${comments.length})</div>
                <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:10px; max-height:220px; overflow-y:auto;">
                    ${comments.length > 0 ? comments.map(c => `
                        <div style="padding:8px 11px; border-radius:8px; background:rgba(148,163,184,0.08); border:1px solid rgba(148,163,184,0.14);">
                            <div style="display:flex; justify-content:space-between; font-size:11.5px; color:#94a3b8; margin-bottom:3px;">
                                <strong>${renderTierBadge(c.authorTier || 1)} ${esc(c.authorNick || '트레이더')}</strong>
                                <span style="font-family:monospace;">${esc(c.created_at || '')}</span>
                            </div>
                            <div style="font-size:13px; color:#e2e8f0; white-space:pre-wrap;">${esc(c.body || '')}</div>
                        </div>
                    `).join('') : '<div style="font-size:12px; color:#64748b;">아직 댓글이 없습니다. 첫 의견을 남겨보세요.</div>'}
                </div>
                <form id="al-post-comment-form" style="display:flex; gap:8px;">
                    <input type="text" id="al-post-comment-inp" class="al-search-input" style="flex:1;" maxlength="500" required placeholder="인사이트에 대한 의견을 남겨보세요...">
                    <button type="submit" class="al-primary-btn">댓글 등록</button>
                </form>
            </div>
        `);

        const scBtn = modal.querySelector('#al-post-open-scanner');
        if (scBtn) {
            scBtn.addEventListener('click', () => {
                modal.close();
                const commContainer = document.getElementById('community-hub-container');
                if (commContainer) commContainer.style.display = 'none';
                window.openInDajavataScanner(p.ticker, p.stockName);
            });
        }

        modal.querySelector('#al-post-like-btn').addEventListener('click', async () => {
            const curLiked = loadLikedIds();
            const unlike = curLiked.has(p.id);
            if (unlike) {
                curLiked.delete(p.id);
                p.likes = Math.max(0, (Number(p.likes) || 0) - 1);
            } else {
                curLiked.add(p.id);
                p.likes = (Number(p.likes) || 0) + 1;
            }
            saveLikedIds(curLiked);
            saveLocalCommunityDb();
            postCommunityApi({ action: 'like_item', targetType: 'lounge', targetId: p.id, unlike });
            modal.close();
            openLoungePostModal(p.id, { skipViewCount: true });
            render();
        });

        const cForm = modal.querySelector('#al-post-comment-form');
        if (cForm) {
            let cSubmitting = false;
            cForm.addEventListener('submit', async (ev) => {
                ev.preventDefault();
                if (cSubmitting) return;
                if (!state.user) {
                    modal.close();
                    openKakaoLoginModal(() => openLoungePostModal(p.id, { skipViewCount: true }));
                    return;
                }
                const cBody = modal.querySelector('#al-post-comment-inp').value.trim();
                if (!cBody) return;
                cSubmitting = true;
                const cBtn = cForm.querySelector('button[type="submit"]');
                if (cBtn) { cBtn.disabled = true; cBtn.textContent = '등록 중...'; }
                try {
                    const newC = {
                        id: 'c-' + Date.now(),
                        authorNick: state.user.nickname || '트레이더',
                        authorTier: state.user.tier || 1,
                        body: cBody,
                        created_at: getKstNowStamp()
                    };
                    p.comments = Array.isArray(p.comments) ? p.comments : [];
                    p.comments.push(newC);
                    saveLocalCommunityDb();
                    const cRes = await postCommunityApi({ action: 'add_comment', targetId: p.id, authorId: state.user.id, authorNick: newC.authorNick, authorTier: newC.authorTier, body: cBody });
                    if (cRes && cRes.comment && cRes.comment.id) {
                        newC.id = cRes.comment.id;
                        saveLocalCommunityDb();
                    }
                    modal.close();
                    openLoungePostModal(p.id, { skipViewCount: true });
                    render();
                    notify('댓글이 등록되었습니다.');
                } finally {
                    cSubmitting = false;
                    if (cBtn) cBtn.disabled = false;
                }
            });
        }
    }

    function openNewLoungePostModal() {
        if (!state.user) {
            openKakaoLoginModal(() => openNewLoungePostModal());
            return;
        }
        const modal = openModal('💬 마켓 라운지 새 인사이트 작성', `
            <form id="al-new-post-form" style="display:flex; flex-direction:column; gap:12px;">
                <div class="al-modal-grid-3">
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">라운지 채널</label>
                        <select id="al-np-channel" class="al-search-input" style="width:100%;">
                            ${LOUNGE_CHANNELS.filter(c => c.id !== 'ALL').map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">연관 종목코드/티커 (선택)</label>
                        <input type="text" id="al-np-ticker" class="al-search-input" style="width:100%;" placeholder="예: 000660 또는 NVDA">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">연관 종목명 (선택)</label>
                        <input type="text" id="al-np-name" class="al-search-input" style="width:100%;" placeholder="예: SK하이닉스">
                    </div>
                </div>
                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">제목 (필수)</label>
                    <input type="text" id="al-np-title" class="al-search-input" style="width:100%;" maxlength="100" required placeholder="핵심 수급 분석, 차트 관점, 매매 복기 제목을 입력하세요">
                </div>
                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">본문 내용</label>
                    <textarea id="al-np-body" class="al-search-input" style="width:100%; min-height:150px;" required placeholder="투자 인사이트와 근거를 자유롭게 공유해 주세요. (추천 3개 이상 획득 시 상단 BEST에 자동 고정됩니다)"></textarea>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:10px;">
                    <button type="button" class="al-ghost-btn" data-al-close>취소</button>
                    <button type="submit" class="al-primary-btn">라운지에 등록하기</button>
                </div>
            </form>
        `);

        const npForm = modal.querySelector('#al-new-post-form');
        let npSubmitting = false;
        npForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (npSubmitting) return;
            npSubmitting = true;
            const subBtn = npForm.querySelector('button[type="submit"]');
            if (subBtn) { subBtn.disabled = true; subBtn.textContent = '등록 중...'; }
            try {
            const ch = modal.querySelector('#al-np-channel').value;
            const ticker = modal.querySelector('#al-np-ticker').value.trim().toUpperCase();
            const stockName = modal.querySelector('#al-np-name').value.trim();
            const title = modal.querySelector('#al-np-title').value.trim();
            const body = modal.querySelector('#al-np-body').value.trim();

            const newP = {
                id: 'post-' + Date.now(),
                channel: ch,
                ticker,
                stockName,
                stance: 'BULL',
                title,
                body,
                authorId: state.user.id,
                authorNick: state.user.nickname,
                authorTier: state.user.tier || 1,
                likes: 0,
                views: 1,
                created_at: getKstNowStamp(),
                comments: []
            };
            const postRes = await postCommunityApi({ action: 'create_post', ...newP });
            if (postRes && postRes.status === 403) {
                modal.close();
                handleCrossDevice403(postRes);
                return;
            }
            if (postRes && postRes.post && postRes.post.id) {
                newP.id = postRes.post.id;
            }
            state.db.loungePosts.unshift(newP);
            saveLocalCommunityDb();
            modal.close();
            render();
            notify('마켓 라운지에 새 글이 등록되었습니다!');
            } finally {
                npSubmitting = false;
                if (subBtn) subBtn.disabled = false;
            }
        });
    }

    // =========================================================================
    // 6. [모듈 3] 종목·차트 리서치 의뢰소 (인사이트 패스 현상금 & 채택 시스템)
    // =========================================================================
    function renderResearchTab() {
        const reqs = (state.db && state.db.researchRequests) ? state.db.researchRequests : [];
        const filtered = reqs.filter(r => {
            if (state.researchFilter === 'mine') return state.user && r.authorId === state.user.id;
            return r.status === state.researchFilter;
        });

        return `
            <div class="al-toolbar">
                <div class="al-pill-group">
                    <button type="button" class="al-pill-btn ${state.researchFilter === 'open' ? 'active' : ''}" data-req-filter="open">🔥 진행 중인 리서치 의뢰</button>
                    <button type="button" class="al-pill-btn ${state.researchFilter === 'fulfilled' ? 'active' : ''}" data-req-filter="fulfilled">🏆 채택 완료된 의뢰</button>
                    <button type="button" class="al-pill-btn ${state.researchFilter === 'mine' ? 'active' : ''}" data-req-filter="mine">📋 내가 올린 의뢰</button>
                </div>
                <button type="button" class="al-primary-btn" id="al-btn-new-request">
                    <i class="ph-bold ph-target"></i> + 종목·차트 분석 의뢰하기 (패스 현상금)
                </button>
            </div>

            <div style="display:flex; flex-direction:column; gap:12px;">
                ${filtered.map(r => `
                    <div class="al-vault-card" data-open-req="${esc(r.id)}" style="padding:16px 20px; cursor:pointer; flex-direction:row; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap;">
                        <div style="display:flex; flex-direction:column; gap:6px; flex:1; min-width:260px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span style="padding:2px 8px; border-radius:5px; font-size:11px; font-weight:800; background:${r.status === 'open' ? 'rgba(56,189,248,0.18)' : 'rgba(16,185,129,0.18)'}; color:${r.status === 'open' ? '#38bdf8' : '#34d399'};">
                                    ${r.status === 'open' ? '의뢰 진행 중' : '✓ 베스트 채택 완료'}
                                </span>
                                <span style="padding:2px 9px; border-radius:5px; font-size:11.5px; font-weight:800; background:rgba(245,158,11,0.2); color:#fbbf24; border:1px solid rgba(245,158,11,0.4);">
                                    🎯 리워드 현상금 ${Number(r.rewardPass) || 1} 패스 (+3 AP)
                                </span>
                                ${r.ticker ? `<span style="color:#93c5fd; font-family:monospace; font-weight:800; font-size:12px;">#${esc(r.stockName || r.ticker)}</span>` : ''}
                            </div>
                            <strong style="font-size:15px; color:#f8fafc;">${esc(r.title)}</strong>
                            <div style="font-size:12px; color:#94a3b8; display:flex; align-items:center; gap:8px;">
                                <span>의뢰인: ${renderTierEmblem(r.authorTier || 1, 14)} <b style="color:#cbd5e1;">${esc(r.authorNick)}</b></span>
                                <span>· ${esc(r.created_at)}</span>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:12px;">
                            <span class="al-stat-pill">제출된 리서치 답변 ${(r.answers || []).length}건</span>
                        </div>
                    </div>
                `).join('') || '<div style="padding:40px; text-align:center; color:#64748b;">해당 조건의 리서치 의뢰가 없습니다.</div>'}
            </div>
        `;
    }

    function openResearchDetailModal(reqId) {
        const r = (state.db.researchRequests || []).find(x => x.id === reqId);
        if (!r) return;
        const isMine = state.user && state.user.id === r.authorId;
        const isOpen = r.status === 'open';
        const myVaults = (state.db.vaultItems || []).filter(v => state.user && v.authorId === state.user.id);

        const modal = openModal(`🎯 리서치 의뢰 상세 — ${r.title}`, `
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="padding:3px 9px; border-radius:5px; font-size:11.5px; font-weight:800; background:${isOpen ? 'rgba(56,189,248,0.18)' : 'rgba(16,185,129,0.18)'}; color:${isOpen ? '#38bdf8' : '#34d399'};">
                    ${isOpen ? '의뢰 진행 중' : '✓ 채택 완료'}
                </span>
                <span style="padding:3px 10px; border-radius:5px; font-size:12px; font-weight:800; background:rgba(245,158,11,0.2); color:#fbbf24;">
                    🎯 채택 리워드: ${Number(r.rewardPass) || 1} 패스 + 3 AP
                </span>
                <span style="font-size:12px; color:#94a3b8; margin-left:auto;">의뢰인: ${renderTierEmblem(r.authorTier || 1, 15)} ${esc(r.authorNick)} (${esc(r.created_at)})</span>
            </div>

            <div style="background:rgba(10,12,18,0.6); border:1px solid rgba(148,163,184,0.16); border-radius:10px; padding:14px 16px; font-size:13.5px; color:#e2e8f0; line-height:1.7; white-space:pre-wrap;">${esc(r.body)}</div>

            <div>
                <strong style="font-size:14px; color:#f8fafc; display:block; margin-bottom:10px;">📊 제출된 애널리스트 답변 (${(r.answers || []).length}건)</strong>
                <div style="display:flex; flex-direction:column; gap:10px;">
                    ${(r.answers || []).map(ans => `
                        <div style="background:${ans.isAccepted ? 'rgba(16,185,129,0.1)' : 'rgba(15,23,42,0.7)'}; border:1px solid ${ans.isAccepted ? '#10b981' : 'rgba(148,163,184,0.18)'}; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                            <div style="flex:1; min-width:240px;">
                                <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
                                    ${ans.isAccepted ? '<span style="background:#10b981; color:#000; font-size:11px; font-weight:800; padding:1px 7px; border-radius:4px;">🏆 베스트 채택됨</span>' : ''}
                                    <strong style="font-size:13.5px; color:#38bdf8;">${esc(ans.vaultTitle)}</strong>
                                </div>
                                <div style="font-size:12.5px; color:#cbd5e1; margin-bottom:4px;">${esc(ans.comment)}</div>
                                <div style="font-size:11.5px; color:#94a3b8;">답변자: ${renderTierEmblem(ans.authorTier || 1, 14)} <b>${esc(ans.authorNick)}</b> · ${esc(ans.created_at)}</div>
                            </div>
                            <div style="display:flex; gap:8px;">
                                ${ans.vaultItemId ? `<button type="button" class="al-ghost-btn" data-ans-import="${esc(ans.vaultItemId)}">⚡ 작도 적용</button>` : ''}
                                ${(isMine && isOpen) ? `<button type="button" class="al-primary-btn" data-ans-accept="${esc(ans.id)}">🏆 이 답변 채택하기</button>` : ''}
                            </div>
                        </div>
                    `).join('') || '<div style="font-size:12.5px; color:#64748b;">아직 제출된 답변이 없습니다. 첫 리서치 답변을 등록해 현상금 패스를 획득하세요!</div>'}
                </div>
            </div>

            ${isOpen ? `
                <form id="al-req-answer-form" style="border-top:1px solid rgba(148,163,184,0.16); padding-top:14px; display:flex; flex-direction:column; gap:10px;">
                    <strong style="font-size:13.5px; color:#fbbf24;">✍️ 이 의뢰에 내 작도·리서치 답변 제출하기</strong>
                    <select id="al-ans-vault-id" class="al-search-input" style="width:100%;">
                        <option value="">(선택) 내가 알파 볼트에 공유한 차트 작도 연결하기</option>
                        ${myVaults.map(v => `<option value="${esc(v.id)}" data-title="${esc(v.title)}">[${esc(v.stockName)}] ${esc(v.title)}</option>`).join('')}
                    </select>
                    <textarea id="al-ans-comment" class="al-search-input" style="width:100%; min-height:75px;" required placeholder="핵심 지지/저항 타점 및 분석 요약을 작성해 주세요."></textarea>
                    <div style="display:flex; justify-content:flex-end;">
                        <button type="submit" class="al-primary-btn">리서치 답변 등록</button>
                    </div>
                </form>
            ` : ''}
        `);

        modal.querySelectorAll('[data-ans-import]').forEach(btn => {
            btn.addEventListener('click', () => {
                const vid = btn.getAttribute('data-ans-import');
                modal.close();
                handleImportVaultToScanner(vid, false);
            });
        });

        modal.querySelectorAll('[data-ans-accept]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const aid = btn.getAttribute('data-ans-accept');
                const ans = (r.answers || []).find(a => a.id === aid);
                if (!ans) return;
                if (btn.disabled) return;
                btn.disabled = true;
                try {
                    const accRes = await postCommunityApi({
                        action: 'accept_research_answer',
                        requestId: r.id,
                        answerId: aid,
                        requesterId: state.user ? state.user.id : ''
                    });
                    if (handleCrossDevice403(accRes)) {
                        btn.disabled = false;
                        return;
                    }
                    if (accRes && accRes.ok === false) {
                        notify(accRes.detail || '채택 처리에 실패했습니다.', 'error');
                        btn.disabled = false;
                        return;
                    }
                    ans.isAccepted = true;
                    r.status = 'fulfilled';
                    r.acceptedAnswerId = aid;
                    if (ans.authorId && state.db.profiles[ans.authorId]) {
                        state.db.profiles[ans.authorId].ap = (Number(state.db.profiles[ans.authorId].ap) || 0) + 3;
                        state.db.profiles[ans.authorId].passes = (Number(state.db.profiles[ans.authorId].passes) || 0) + (Number(r.rewardPass) || 1);
                    }
                    recomputeAllTiers();
                    saveLocalCommunityDb();
                    modal.close();
                    render();
                    notify(`답변이 채택되어 ${ans.authorNick}님에게 현상금 ${r.rewardPass} 패스와 +3 AP가 지급되었습니다!`);
                } catch (e) {
                    btn.disabled = false;
                    notify('채택 처리 중 오류가 발생했습니다.', 'error');
                }
            });
        });

        const ansForm = modal.querySelector('#al-req-answer-form');
        if (ansForm) {
            let ansSubmitting = false;
            ansForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (ansSubmitting) return;
                if (!state.user) {
                    modal.close();
                    openKakaoLoginModal(() => openResearchDetailModal(r.id));
                    return;
                }
                ansSubmitting = true;
                const subBtn = ansForm.querySelector('button[type="submit"]');
                if (subBtn) { subBtn.disabled = true; subBtn.textContent = '등록 중...'; }
                try {
                const sel = modal.querySelector('#al-ans-vault-id');
                const vid = sel.value;
                const vTitle = vid ? sel.options[sel.selectedIndex].getAttribute('data-title') : `${r.stockName || r.ticker || '종목'} 맞춤 타점 리서치 답변`;
                const comment = modal.querySelector('#al-ans-comment').value.trim();
                const newAns = {
                    id: 'ans-' + Date.now(),
                    vaultItemId: vid,
                    vaultTitle: vTitle,
                    comment,
                    authorId: state.user.id,
                    authorNick: state.user.nickname,
                    authorTier: state.user.tier || 1,
                    created_at: getKstNowStamp(),
                    isAccepted: false
                };
                r.answers = r.answers || [];
                r.answers.push(newAns);
                saveLocalCommunityDb();
                const ansRes = await postCommunityApi({ action: 'submit_research_answer', requestId: r.id, ...newAns });
                if (ansRes && ansRes.answer && ansRes.answer.id) {
                    newAns.id = ansRes.answer.id;
                    saveLocalCommunityDb();
                }
                modal.close();
                openResearchDetailModal(r.id);
                render();
                notify('리서치 답변이 등록되었습니다!');
                } finally {
                    ansSubmitting = false;
                    if (subBtn) subBtn.disabled = false;
                }
            });
        }
    }

    function openNewResearchRequestModal() {
        if (!state.user) {
            openKakaoLoginModal(() => openNewResearchRequestModal());
            return;
        }
        const maxReward = Math.min(5, Math.max(1, Number(state.user.passes) || 1));
        const modal = openModal('🎯 종목·차트 리서치 분석 의뢰 올리기', `
            <form id="al-new-req-form" style="display:flex; flex-direction:column; gap:12px;">
                <div class="al-modal-grid-3">
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">의뢰 종목코드/티커</label>
                        <input type="text" id="al-rq-ticker" class="al-search-input" style="width:100%;" required placeholder="예: 035420 또는 TSLA">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">종목명</label>
                        <input type="text" id="al-rq-name" class="al-search-input" style="width:100%;" required placeholder="예: NAVER 또는 테슬라">
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">리워드 현상금 (보유 ${state.user.passes} 패스)</label>
                        <select id="al-rq-reward" class="al-search-input" style="width:100%;">
                            ${Array.from({ length: maxReward }, (_, i) => `<option value="${i + 1}">🎯 ${i + 1} 인사이트 패스</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">의뢰 제목</label>
                    <input type="text" id="al-rq-title" class="al-search-input" style="width:100%;" required placeholder="예: 삼성전자 주봉 엘리엇 파동 카운팅 및 1차 지지 관찰 타점 작도 의뢰합니다">
                </div>
                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">상세 요청 내용 (궁금한 타임프레임, 매수가격대 등)</label>
                    <textarea id="al-rq-body" class="al-search-input" style="width:100%; min-height:110px;" required placeholder="원하시는 분석 방향(ICT 오더블록, 피보나치 목표가, 동종업계 비교 등)을 구체적으로 적어주세요."></textarea>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:10px;">
                    <button type="button" class="al-ghost-btn" data-al-close>취소</button>
                    <button type="submit" class="al-primary-btn">의뢰 등록하기</button>
                </div>
            </form>
        `);

        const nrForm = modal.querySelector('#al-new-req-form');
        let nrSubmitting = false;
        nrForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (nrSubmitting) return;
            const reward = parseInt(modal.querySelector('#al-rq-reward').value, 10) || 1;
            const curPasses = Number(state.user.passes) || 0;
            if (curPasses < reward) {
                notify(`보유 알파 패스(${curPasses}개)가 부족합니다. 알파 볼트에 작도를 1건 공유하면 즉시 +1 패스가 충전됩니다.`);
                return;
            }
            nrSubmitting = true;
            const subBtn = nrForm.querySelector('button[type="submit"]');
            if (subBtn) { subBtn.disabled = true; subBtn.textContent = '등록 중...'; }
            try {
            const ticker = modal.querySelector('#al-rq-ticker').value.trim().toUpperCase();
            const stockName = modal.querySelector('#al-rq-name').value.trim();
            const title = modal.querySelector('#al-rq-title').value.trim();
            const body = modal.querySelector('#al-rq-body').value.trim();

            const newRq = {
                id: 'req-' + Date.now(),
                status: 'open',
                ticker,
                stockName,
                title,
                body,
                tags: [stockName, ticker, '리서치의뢰'],
                rewardPass: reward,
                authorId: state.user.id,
                authorNick: state.user.nickname,
                authorTier: state.user.tier || 1,
                created_at: getKstNowStamp(),
                acceptedAnswerId: null,
                answers: []
            };
            const rqRes = await postCommunityApi({ action: 'create_request', ...newRq });
            if (rqRes && rqRes.status === 403) {
                modal.close();
                handleCrossDevice403(rqRes);
                return;
            }
            if (rqRes && rqRes.request && rqRes.request.id) {
                newRq.id = rqRes.request.id;
            }
            state.user.passes = Math.max(0, curPasses - reward);
            if (state.user.id && state.db.profiles && state.db.profiles[state.user.id]) {
                state.db.profiles[state.user.id].passes = state.user.passes;
            }
            saveCurrentUser(state.user);
            state.db.researchRequests.unshift(newRq);
            saveLocalCommunityDb();
            modal.close();
            render();
            notify('리서치 의뢰가 등록되었습니다!');
            } finally {
                nrSubmitting = false;
                if (subBtn) subBtn.disabled = false;
            }
        });
    }

    // =========================================================================
    // 7. [모듈 4] 고객센터 & 파트너십 데스크 (비밀글 🔒 지원 & 운영자 공식 답변)
    // =========================================================================
    function renderSupportTab() {
        const tickets = (state.db && state.db.supportTickets) ? state.db.supportTickets : [];
        const filtered = tickets.filter(t => {
            if (state.supportFilter === 'mine') return state.user && t.authorId === state.user.id;
            if (state.supportFilter !== 'ALL' && t.category !== state.supportFilter) return false;
            return true;
        });

        return `
            <div class="al-toolbar">
                <div class="al-pill-group">
                    <button type="button" class="al-pill-btn ${state.supportFilter === 'ALL' ? 'active' : ''}" data-sup-filter="ALL">전체 문의</button>
                    <button type="button" class="al-pill-btn ${state.supportFilter === 'feature' ? 'active' : ''}" data-sup-filter="feature">💡 기능·테마 추가 제안</button>
                    <button type="button" class="al-pill-btn ${state.supportFilter === 'bug' ? 'active' : ''}" data-sup-filter="bug">🛠️ 데이터·오류 제보</button>
                    <button type="button" class="al-pill-btn ${state.supportFilter === 'partner' ? 'active' : ''}" data-sup-filter="partner">🤝 파트너십·광고 제휴</button>
                    <button type="button" class="al-pill-btn ${state.supportFilter === 'mine' ? 'active' : ''}" data-sup-filter="mine">📋 내 문의 내역</button>
                </div>
                <button type="button" class="al-primary-btn" id="al-btn-new-ticket">
                    <i class="ph-bold ph-lock-key"></i> + 문의 · 제안 등록하기 (비밀글 지원)
                </button>
            </div>

            <div class="qh-table-card al-table-scroll">
                <table class="al-feed-table">
                    <thead>
                        <tr>
                            <th style="width:110px;">상태</th>
                            <th style="width:160px;">분류</th>
                            <th>제목</th>
                            <th style="width:150px;">작성자</th>
                            <th style="width:130px; text-align:right;">등록일시</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filtered.length > 0 ? filtered.map(t => `
                            <tr data-open-ticket="${esc(t.id)}">
                                <td>
                                    <span style="padding:2px 8px; border-radius:5px; font-size:11px; font-weight:800; background:${t.status === 'answered' ? 'rgba(16,185,129,0.18)' : 'rgba(148,163,184,0.15)'}; color:${t.status === 'answered' ? '#34d399' : '#94a3b8'};">
                                        ${t.status === 'answered' ? '✓ 답변완료' : '검토 중'}
                                    </span>
                                </td>
                                <td style="font-size:12px; color:#93c5fd; font-weight:700;">${esc(SUPPORT_CATEGORIES[t.category] || '기타 문의')}</td>
                                <td>
                                    ${t.isSecret ? '<i class="ph-fill ph-lock-key" style="color:#fbbf24; margin-right:5px;"></i>' : ''}
                                    <strong style="color:#f8fafc;">${esc(t.title)}</strong>
                                </td>
                                <td style="font-size:12.5px; color:#cbd5e1;">${renderTierEmblem(t.authorTier || 1, 15)} ${esc(t.authorNick)}</td>
                                <td style="text-align:right; font-family:monospace; font-size:12px; color:#94a3b8;">${esc(t.created_at)}</td>
                            </tr>
                        `).join('') : '<tr><td colspan="5" style="padding:40px; text-align:center; color:#64748b;">등록된 문의나 제안 내역이 없습니다.</td></tr>'}
                    </tbody>
                </table>
            </div>
        `;
    }

    function openSupportTicketModal(tktId) {
        const t = (state.db.supportTickets || []).find(x => x.id === tktId);
        if (!t) return;
        const isAdmin = sessionStorage.getItem('dajavata_admin') === '1';
        let myGuestTickets = [];
        try { myGuestTickets = JSON.parse(localStorage.getItem('dajavata_my_secret_tickets_v1') || '[]'); } catch (e) {}
        const isMine = (state.user && state.user.id === t.authorId) || (Array.isArray(myGuestTickets) && myGuestTickets.includes(String(t.id)));

        if (t.isSecret && !isAdmin && !isMine) {
            notify('🔒 비밀 문의글은 작성자와 다자바타 운영 데스크만 열람할 수 있습니다.');
            return;
        }

        const modal = openModal(`${t.isSecret ? '🔒 ' : ''}${t.title}`, `
            <div style="display:flex; justify-content:space-between; font-size:12.5px; color:#94a3b8; padding-bottom:10px; border-bottom:1px solid rgba(148,163,184,0.14);">
                <span>분류: <strong style="color:#93c5fd;">${esc(SUPPORT_CATEGORIES[t.category] || '문의')}</strong> · 작성자: <strong style="color:var(--text-main);">${esc(t.authorNick)}</strong></span>
                <span style="font-family:monospace;">${esc(t.created_at)}</span>
            </div>
            <div style="font-size:14px; color:#e2e8f0; line-height:1.75; white-space:pre-wrap; padding:10px 0;">${esc(t.body)}</div>

            ${t.staffReply ? `
                <div style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.35); border-left:4px solid #fbbf24; border-radius:10px; padding:14px 16px;">
                    <div style="display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:800; color:#fbbf24; margin-bottom:6px;">
                        ${renderTierEmblem(9, 18)} <span>DAJAVATA 공식 운영 데스크 답변 · ${esc(t.staffReplyAt || '')}</span>
                    </div>
                    <div style="font-size:13.5px; color:#f8fafc; line-height:1.65; white-space:pre-wrap;">${esc(t.staffReply)}</div>
                </div>
            ` : '<div style="font-size:12.5px; color:#94a3b8; padding:10px; background:rgba(255,255,255,0.03); border-radius:8px;">운영 데스크에서 내용을 확인 중입니다.</div>'}

            ${isAdmin ? `
                <form id="al-admin-reply-form" style="border-top:1px solid rgba(148,163,184,0.18); padding-top:12px; display:flex; flex-direction:column; gap:8px;">
                    <strong style="font-size:13px; color:#34d399;">🛡️ [관리자 전용] 공식 답변 작성 / 수정</strong>
                    <textarea id="al-admin-reply-text" class="al-search-input" style="width:100%; min-height:80px;" required placeholder="공식 답변 내용을 입력하세요...">${esc(t.staffReply || '')}</textarea>
                    <div style="display:flex; justify-content:flex-end;">
                        <button type="submit" class="al-primary-btn">공식 답변 저장</button>
                    </div>
                </form>
            ` : ''}
        `);

        const admForm = modal.querySelector('#al-admin-reply-form');
        if (admForm) {
            admForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const rep = modal.querySelector('#al-admin-reply-text').value.trim();
                t.staffReply = rep;
                const nowLoc = new Date();
                t.staffReplyAt = `${getLocalDateStr(nowLoc)} ${String(nowLoc.getHours()).padStart(2, '0')}:${String(nowLoc.getMinutes()).padStart(2, '0')}`;
                t.status = 'answered';
                saveLocalCommunityDb();
                postCommunityApi({
                    action: 'admin_reply_ticket',
                    ticketId: t.id,
                    reply: rep,
                    token: sessionStorage.getItem('dajavata_admin_token') || ''
                });
                modal.close();
                openSupportTicketModal(t.id);
                render();
                notify('공식 답변이 등록되었습니다.');
            });
        }
    }

    function openNewSupportTicketModal() {
        const modal = openModal('🔒 고객센터 문의 & 파트너십 제안 등록', `
            <form id="al-new-tkt-form" style="display:flex; flex-direction:column; gap:12px;">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">문의 분류</label>
                        <select id="al-tk-cat" class="al-search-input" style="width:100%;">
                            <option value="feature">💡 기능·테마 추가 제안</option>
                            <option value="bug">🛠️ 데이터·오류 제보</option>
                            <option value="partner">🤝 파트너십·광고 제휴</option>
                            <option value="etc">기타 이용 문의</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">문의 확인용 익명 메모 (선택 · Zero-PII 개인정보 입력 금지)</label>
                        <input type="text" id="al-tk-contact" class="al-search-input" style="width:100%;" placeholder="실명·전화번호·이메일 없이 게시판 답변으로 확인">
                    </div>
                </div>
                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">제목 (필수)</label>
                    <input type="text" id="al-tk-title" class="al-search-input" style="width:100%;" required placeholder="문의 또는 제안 제목을 입력해 주세요">
                </div>
                <div>
                    <label style="display:block; font-size:12px; font-weight:700; color:#94a3b8; margin-bottom:4px;">상세 내용</label>
                    <textarea id="al-tk-body" class="al-search-input" style="width:100%; min-height:130px;" required placeholder="추가되었으면 하는 신규 테마나 기능, 제휴 제안 내용을 적어주세요."></textarea>
                </div>
                <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; font-weight:700; color:#fbbf24; cursor:pointer;">
                    <input type="checkbox" id="al-tk-secret" checked style="width:16px; height:16px; accent-color:#f59e0b;">
                    <span>🔒 비밀글로 등록 (나와 다자바타 운영 데스크만 볼 수 있습니다)</span>
                </label>
                <div style="display:flex; justify-content:flex-end; gap:10px;">
                    <button type="button" class="al-ghost-btn" data-al-close>취소</button>
                    <button type="submit" class="al-primary-btn">문의 등록하기</button>
                </div>
            </form>
        `);

        const tkForm = modal.querySelector('#al-new-tkt-form');
        let tkSubmitting = false;
        tkForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (tkSubmitting) return;
            tkSubmitting = true;
            const subBtn = tkForm.querySelector('button[type="submit"]');
            if (subBtn) { subBtn.disabled = true; subBtn.textContent = '접수 중...'; }
            try {
            const cat = modal.querySelector('#al-tk-cat').value;
            const contact = modal.querySelector('#al-tk-contact').value.trim();
            const title = modal.querySelector('#al-tk-title').value.trim();
            const body = modal.querySelector('#al-tk-body').value.trim();
            const isSecret = modal.querySelector('#al-tk-secret').checked;

            const newTkt = {
                id: 'tkt-' + Date.now(),
                category: cat,
                contact,
                title,
                body,
                isSecret,
                authorId: state.user ? state.user.id : 'guest',
                authorNick: state.user ? state.user.nickname : '방문투자자',
                authorTier: state.user ? (state.user.tier || 1) : 1,
                status: 'open',
                created_at: getKstNowStamp(),
                staffReply: null,
                staffReplyAt: null
            };
            state.db.supportTickets.unshift(newTkt);
            saveLocalCommunityDb();
            const tktRes = await postCommunityApi({ action: 'create_ticket', ...newTkt, ownerSecret: getDeviceOwnerSecret() });
            if (tktRes && tktRes.ticket && tktRes.ticket.id) {
                newTkt.id = tktRes.ticket.id;
                saveLocalCommunityDb();
            }
            if (isSecret) {
                try {
                    const prevTks = JSON.parse(localStorage.getItem('dajavata_my_secret_tickets_v1') || '[]');
                    const nextTks = Array.isArray(prevTks) ? prevTks : [];
                    if (!nextTks.includes(String(newTkt.id))) nextTks.unshift(String(newTkt.id));
                    localStorage.setItem('dajavata_my_secret_tickets_v1', JSON.stringify(nextTks.slice(0, 50)));
                } catch (e) {}
            }
            modal.close();
            render();
            notify('문의가 접수되었습니다.');
            } finally {
                tkSubmitting = false;
                if (subBtn) subBtn.disabled = false;
            }
        });
    }

    // =========================================================================
    // 8. 메인 컨테이너 렌더링 및 이벤트 바인딩
    // =========================================================================
    async function render() {
        const container = document.getElementById('community-hub-container');
        if (!container) return;

        if (!state.db) {
            await ensureCommunityDataLoaded();
        }

        const u = state.user;
        const isAdmin = sessionStorage.getItem('dajavata_admin') === '1';
        const totalMembers = Object.keys(state.db.profiles || {}).length;

        let tabContent = '';
        if (state.currentTab === 'community-vault') tabContent = renderVaultTab();
        else if (state.currentTab === 'community-lounge') tabContent = renderLoungeTab();
        else if (state.currentTab === 'community-research') tabContent = renderResearchTab();
        else if (state.currentTab === 'community-support') tabContent = renderSupportTab();
        else tabContent = renderVaultTab();

        container.innerHTML = `
            <div class="al-top-banner">
                <div class="al-title-area">
                    <span class="al-eyebrow"><i class="ph-fill ph-sparkle"></i> DAJAVATA COLLECTIVE ALPHA NETWORK</span>
                    <h2>다자바타 알파 라운지 & 집단지성 허브</h2>
                    <p>AI 차트 스캐너 작도와 트레이더 룸 매매 시나리오를 원클릭으로 공유·적용하고, 알파 포인트(AP)와 인사이트 패스를 적립하세요.</p>
                    <div style="margin-top:6px; display:inline-flex; align-items:center; gap:6px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.45); color:#34d399; padding:5px 11px; border-radius:7px; font-size:12px; font-weight:700;">
                        <i class="ph-fill ph-shield-check"></i>
                        <span>🔒 다자바타는 실명·이메일·전화번호·비밀번호 등 어떠한 개인정보도 수집하거나 서버에 저장하지 않습니다 (익명 닉네임 기반)</span>
                    </div>
                </div>

                <div class="al-wallet-box">
                    ${u ? `
                        <div class="al-user-chip">
                            ${renderTierEmblem(u.tier || 1, 22)}
                            <span>${esc(u.nickname)}</span>
                            ${renderTierBadge(u.tier || 1)}
                        </div>
                        <span class="al-stat-pill">⚡ 기여 ${Number(u.ap) || 0} AP</span>
                        <span class="al-stat-pill pass">🎯 보유 ${Number(u.passes) || 0} 패스</span>
                        <button type="button" class="al-ghost-btn" id="al-btn-cloud-sync">☁️ 트레이더 룸 동기화</button>
                        <button type="button" class="al-ghost-btn" id="al-btn-profile-edit">계정</button>
                    ` : `
                        <span style="font-size:12.5px; color:#cbd5e1;">익명 닉네임을 설정하면 매일 <b>무료 패스 3개</b>와 클라우드 동기화가 제공됩니다.</span>
                        <button type="button" class="al-quick-profile-btn al-kakao-btn" id="al-btn-kakao-login" title="회원가입·개인정보 없이 익명 닉네임으로 1초 시작">
                            <i class="ph-fill ph-user-circle-plus"></i> 닉네임 1초 간편 시작
                        </button>
                    `}
                    <button type="button" class="al-ghost-btn" id="al-btn-tier-guide">🏆 등급·패스 안내</button>
                    ${isAdmin ? `
                        <button type="button" class="al-ghost-btn" id="al-btn-admin-analytics" style="border-color:#10b981; color:#34d399; background:rgba(16,185,129,0.15);">
                            📊 방문자·유입 통계 (Admin)
                        </button>
                    ` : ''}
                </div>
            </div>

            <div class="al-nav-tabs">
                <div class="al-nav-left">
                    <button type="button" class="al-tab-btn ${state.currentTab === 'community-vault' ? 'active' : ''}" data-al-tab="community-vault">
                        📈 알파 차트·시나리오 볼트 (${(state.db.vaultItems || []).length})
                    </button>
                    <button type="button" class="al-tab-btn ${state.currentTab === 'community-lounge' ? 'active' : ''}" data-al-tab="community-lounge">
                        💬 마켓 라운지 · 종목토론 (${(state.db.loungePosts || []).length})
                    </button>
                    <button type="button" class="al-tab-btn ${state.currentTab === 'community-research' ? 'active' : ''}" data-al-tab="community-research">
                        🎯 종목·차트 리서치 의뢰소 (${(state.db.researchRequests || []).length})
                    </button>
                    <button type="button" class="al-tab-btn ${state.currentTab === 'community-support' ? 'active' : ''}" data-al-tab="community-support">
                        🔒 고객센터 & 파트너십 (${(state.db.supportTickets || []).length})
                    </button>
                </div>
                <span style="font-size:12px; color:#94a3b8;">활동 트레이더 <strong style="color:#38bdf8;">${totalMembers}명</strong> 참여 중</span>
            </div>

            ${tabContent}
        `;

        bindLoungeEvents(container);
        syncHeaderAuthWidget();
    }

    function bindLoungeEvents(container) {
        const kLogin = container.querySelector('#al-btn-kakao-login');
        if (kLogin) kLogin.addEventListener('click', () => openKakaoLoginModal());
        const pEdit = container.querySelector('#al-btn-profile-edit');
        if (pEdit) pEdit.addEventListener('click', () => openKakaoLoginModal());
        const cSync = container.querySelector('#al-btn-cloud-sync');
        if (cSync) cSync.addEventListener('click', () => openCloudSyncModal());
        const tGuide = container.querySelector('#al-btn-tier-guide');
        if (tGuide) tGuide.addEventListener('click', () => openTierGuideModal());
        const admAn = container.querySelector('#al-btn-admin-analytics');
        if (admAn) admAn.addEventListener('click', () => openAdminAnalyticsModal());

        container.querySelectorAll('[data-al-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                window.CommunityHub.navigate(btn.getAttribute('data-al-tab'));
            });
        });

        // Vault events
        container.querySelectorAll('[data-vault-kind]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.vaultKind = btn.getAttribute('data-vault-kind');
                render();
            });
        });
        container.querySelectorAll('[data-vault-mkt]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.vaultMarket = btn.getAttribute('data-vault-mkt');
                render();
            });
        });
        const vSort = container.querySelector('#al-vault-sort');
        if (vSort) {
            vSort.addEventListener('change', (e) => {
                state.vaultSort = e.target.value;
                render();
            });
        }
        const vSearch = container.querySelector('#al-vault-search');
        if (vSearch) {
            let vComposing = false;
            const applyVaultSearch = (inputEl) => {
                const selStart = inputEl.selectionStart != null ? inputEl.selectionStart : inputEl.value.length;
                const selEnd = inputEl.selectionEnd != null ? inputEl.selectionEnd : selStart;
                render();
                const el = container.querySelector('#al-vault-search');
                if (el) {
                    el.focus();
                    try { el.setSelectionRange(selStart, selEnd); } catch (err) {}
                }
            };
            vSearch.addEventListener('compositionstart', () => { vComposing = true; });
            vSearch.addEventListener('compositionend', (e) => {
                vComposing = false;
                state.vaultSearch = e.target.value;
                if (_alVaultSearchTimer) clearTimeout(_alVaultSearchTimer);
                _alVaultSearchTimer = setTimeout(() => applyVaultSearch(e.target), 150);
            });
            vSearch.addEventListener('input', (e) => {
                state.vaultSearch = e.target.value;
                if (vComposing || e.isComposing) return;
                if (_alVaultSearchTimer) clearTimeout(_alVaultSearchTimer);
                _alVaultSearchTimer = setTimeout(() => applyVaultSearch(e.target), 150);
            });
        }
        const shareBtn = container.querySelector('#al-btn-open-share-vault');
        if (shareBtn) shareBtn.addEventListener('click', () => openShareVaultModal());

        container.querySelectorAll('[data-vault-import]').forEach(btn => {
            btn.addEventListener('click', () => handleImportVaultToScanner(btn.getAttribute('data-vault-import'), false));
        });
        container.querySelectorAll('[data-vault-formula-save]').forEach(btn => {
            btn.addEventListener('click', () => handleImportVaultFormula(btn.getAttribute('data-vault-formula-save'), false));
        });
        container.querySelectorAll('[data-vault-formula-apply]').forEach(btn => {
            btn.addEventListener('click', () => handleImportVaultFormula(btn.getAttribute('data-vault-formula-apply'), true));
        });
        container.querySelectorAll('[data-vault-to-trader]').forEach(btn => {
            btn.addEventListener('click', () => handleImportVaultToScanner(btn.getAttribute('data-vault-to-trader'), true));
        });
        container.querySelectorAll('[data-vault-like]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-vault-like');
                const it = (state.db.vaultItems || []).find(x => x.id === id);
                if (it) {
                    const liked = loadLikedIds();
                    const likeKey = `vault:${id}`;
                    const already = liked.has(likeKey);
                    if (already) {
                        liked.delete(likeKey);
                        it.likes = Math.max(0, (Number(it.likes) || 0) - 1);
                    } else {
                        liked.add(likeKey);
                        it.likes = (Number(it.likes) || 0) + 1;
                    }
                    saveLikedIds(liked);
                    saveLocalCommunityDb();
                    postCommunityApi({ action: 'like_item', targetType: 'vault', targetId: id, unlike: already });
                    render();
                }
            });
        });

        // Lounge events
        container.querySelectorAll('[data-lounge-ch]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.loungeChannel = btn.getAttribute('data-lounge-ch');
                render();
            });
        });
        const lSearch = container.querySelector('#al-lounge-search');
        if (lSearch) {
            let lComposing = false;
            const applyLoungeSearch = (inputEl) => {
                const selStart = inputEl.selectionStart != null ? inputEl.selectionStart : inputEl.value.length;
                const selEnd = inputEl.selectionEnd != null ? inputEl.selectionEnd : selStart;
                render();
                const el = container.querySelector('#al-lounge-search');
                if (el) {
                    el.focus();
                    try { el.setSelectionRange(selStart, selEnd); } catch (err) {}
                }
            };
            lSearch.addEventListener('compositionstart', () => { lComposing = true; });
            lSearch.addEventListener('compositionend', (e) => {
                lComposing = false;
                state.loungeSearch = e.target.value;
                if (_alLoungeSearchTimer) clearTimeout(_alLoungeSearchTimer);
                _alLoungeSearchTimer = setTimeout(() => applyLoungeSearch(e.target), 150);
            });
            lSearch.addEventListener('input', (e) => {
                state.loungeSearch = e.target.value;
                if (lComposing || e.isComposing) return;
                if (_alLoungeSearchTimer) clearTimeout(_alLoungeSearchTimer);
                _alLoungeSearchTimer = setTimeout(() => applyLoungeSearch(e.target), 150);
            });
        }
        const npBtn = container.querySelector('#al-btn-new-post');
        if (npBtn) npBtn.addEventListener('click', () => openNewLoungePostModal());

        container.querySelectorAll('[data-quick-ticker]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                const code = el.getAttribute('data-quick-ticker');
                const nm = el.getAttribute('data-quick-name');
                container.style.display = 'none';
                window.openInDajavataScanner(code, nm);
            });
        });
        container.querySelectorAll('[data-open-post]').forEach(row => {
            row.addEventListener('click', () => openLoungePostModal(row.getAttribute('data-open-post')));
        });

        // Research events
        container.querySelectorAll('[data-req-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.researchFilter = btn.getAttribute('data-req-filter');
                render();
            });
        });
        const nrBtn = container.querySelector('#al-btn-new-request');
        if (nrBtn) nrBtn.addEventListener('click', () => openNewResearchRequestModal());
        container.querySelectorAll('[data-open-req]').forEach(card => {
            card.addEventListener('click', () => openResearchDetailModal(card.getAttribute('data-open-req')));
        });

        // Support events
        container.querySelectorAll('[data-sup-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.supportFilter = btn.getAttribute('data-sup-filter');
                render();
            });
        });
        const ntBtn = container.querySelector('#al-btn-new-ticket');
        if (ntBtn) ntBtn.addEventListener('click', () => openNewSupportTicketModal());
        container.querySelectorAll('[data-open-ticket]').forEach(row => {
            row.addEventListener('click', () => openSupportTicketModal(row.getAttribute('data-open-ticket')));
        });
    }

    // 외부 공개 API
    window.CommunityHub = {
        navigate(tabAction, opts = {}) {
            state.currentTab = tabAction || 'community-vault';

            const defaultView = document.getElementById('default-view-container');
            const traderWorkspace = document.getElementById('trader-workspace-container');
            const scannerContainer = document.getElementById('chart-scanner-container');
            const quantHubContainer = document.getElementById('quant-hub-container');
            const communityContainer = document.getElementById('community-hub-container');
            const proContainer = document.getElementById('pro-workspace-container');
            const marketNoteContainer = document.getElementById('market-note-container');

            if (!communityContainer) return;

            if (defaultView) defaultView.style.display = 'none';
            if (traderWorkspace) traderWorkspace.style.display = 'none';
            if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
            else if (scannerContainer) scannerContainer.style.display = 'none';
            if (window.QuantHub && typeof window.QuantHub.hide === 'function') window.QuantHub.hide();
            else if (quantHubContainer) quantHubContainer.style.display = 'none';
            if (proContainer) proContainer.style.display = 'none';
            if (marketNoteContainer) marketNoteContainer.style.display = 'none';
            const fvContainer = document.getElementById('formula-vault-container');
            if (fvContainer) fvContainer.style.display = 'none';
            if (window.NewsWire && typeof window.NewsWire.hide === 'function') window.NewsWire.hide();
            else {
                const nwEl = document.getElementById('news-wire-container');
                if (nwEl) nwEl.style.display = 'none';
            }
            communityContainer.style.display = 'flex';

            document.querySelectorAll('.menu-section li').forEach(li => li.classList.remove('active'));
            const activeLi = document.querySelector(`.menu-section li[data-action="${state.currentTab}"]`);
            if (activeLi) activeLi.classList.add('active');

            if (typeof window.closeMobileSidebarDrawer === 'function') {
                try { window.closeMobileSidebarDrawer(); } catch (e) {}
            } else {
                const sb = document.querySelector('.sidebar');
                const bd = document.getElementById('sidebar-overlay');
                if (sb) sb.classList.remove('mobile-open');
                if (bd) bd.classList.remove('visible');
            }
            if (!opts || !opts.skipUrlPush) {
                try {
                    const nextUrl = `?view=community&tab=${encodeURIComponent(state.currentTab)}`;
                    if (window.location.search !== nextUrl) {
                        window.history.pushState({ view: 'community', tab: state.currentTab }, '', window.location.pathname + nextUrl);
                    }
                } catch (e) {}
            }

            trackVisitorActivity('알파 라운지 (' + state.currentTab.replace('community-', '') + ')');
            render();
        },

        hide() {
            const communityContainer = document.getElementById('community-hub-container');
            if (communityContainer) communityContainer.style.display = 'none';
        },

        openKakaoLoginModal,
        openTierGuideModal,
        openCloudSyncModal,
        openAdminAnalyticsModal,
        openShareVaultModal,
        shareFormulaToVault(bundle, primaryFormula) {
            if (!bundle || !Array.isArray(bundle.formulas) || !bundle.formulas.length) return;
            const pf = primaryFormula || bundle.formulas[0];
            openShareVaultModal({
                kind: 'formula',
                ticker: 'FORMULA',
                stockName: '커스텀 수식',
                title: `[수식] ${pf.name || '커스텀 지표'}`,
                summary: pf.desc || `영웅문/Pine 호환 커스텀 수식 번들 (${bundle.formulas.length}개 수식 포함)`,
                tags: (pf.tags && pf.tags.length) ? pf.tags : ['커스텀수식', '영웅문'],
                entryPrice: 1,
                targetPrice: 2,
                stopPrice: 1,
                formulaBundle: bundle
            });
        },
        syncHeaderAuthWidget,
        trackVisitorActivity
    };

    async function handleImportVaultFormula(itemId, applyToChart = false) {
        const it = (state.db.vaultItems || []).find(x => x.id === itemId);
        if (!it || !it.formulaBundle || !Array.isArray(it.formulaBundle.formulas)) return;
        if (!window.ChartFormulaVault && typeof window.ensureChartScannerLoaded === 'function') {
            await window.ensureChartScannerLoaded();
        }
        if (!window.ChartFormulaVault) {
            notify('커스텀 수식 스튜디오를 불러오지 못했습니다.');
            return;
        }
        if (typeof window.ChartFormulaVault.init === 'function') {
            await window.ChartFormulaVault.init();
        }
        const res = window.ChartFormulaVault.importBundle(it.formulaBundle, { merge: true });
        it.imports = (Number(it.imports) || 0) + 1;
        saveLocalCommunityDb();
        postCommunityApi({
            action: 'import_vault',
            id: itemId,
            authorId: it.authorId || '',
            importerId: state.user ? state.user.id : ''
        }).catch(() => {});
        if (applyToChart) {
            it.formulaBundle.formulas.forEach(f => {
                if (f && f.id && f.kind !== 'function') window.ChartFormulaVault.setActive(f.id, true);
            });
            if (window.ChartFormulaStudio && typeof window.ChartFormulaStudio.recomputeAllActive === 'function') {
                window.ChartFormulaStudio.recomputeAllActive();
            }
            if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
                window.ChartScanner.show();
            }
            notify(`커스텀 수식 ${res.imported}건(의존함수 포함)을 저장하고 차트에 적용했습니다!`);
        } else {
            notify(`커스텀 수식 ${res.imported}건을 내 [📐 수식 저장고]에 저장했습니다!`);
            render();
        }
    }

    // =========================================================================
    // 9. [🏠 다자바타 메인 홈] — 심플 2단 구성 (① 실시간 글로벌·국내 증시 상황판 + ② 218 국장 / 198 미장 / 140 테마 히트맵)
    //    * 국가별 현지 거래소 타임존(KST / 미 동부 ET / 유럽 CET·CEST 서머타임 자동 계산) 기반 실시간 개장·마감 판별 탑재
    // =========================================================================
    const homeState = {
        indexRegion: 'GLOBAL', // 'GLOBAL' | 'EUROPE'
        heatmapTab: 'KR',      // 'KR' (218종목) | 'US' (198종목) | 'THEME' (150테마)
        heatmapHeight: 1280,   // 920 | 1280 | 1680
        liveSyncStarted: false,
        liveSyncInFlight: false,
        liveRetryCount: 0,
        staticIndicesLoaded: false,
        _indicesLiveLocked: false,
        indicesUpdatedAt: '',
        autoRefreshTimer: null,
        quantCache: null,
        highlightMyNotes: false,
        rrgSearchQuery: '',
        rrgExpandedQuads: {},
        rrgExpandAll: false,
        rrgMobileFit: true,
        rrgZoomScale: 1.65,
        rrgFocusQuad: 'ALL',
        rrgHistoryDays: null,
        rrgHistoryFetching: false,
        rrgHistoryLoaded: false,
        treemapComposing: false,
        rrgComposing: false,
        pendingMainHomeRefresh: false
    };

    function getSavedStockNotesMap() {
        try {
            const raw = localStorage.getItem('dajavata_stock_notes_v1');
            const parsed = raw ? JSON.parse(raw) : {};
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function isMainHomeSearchFocused() {
        const act = document.activeElement;
        if (homeState.treemapComposing || homeState.rrgComposing) return true;
        if (!act) return false;
        return act.id === 'mh-treemap-search' || act.id === 'mh-rrg-list-search';
    }

    function renderMainHomeDashboardSafe(isBackground = false) {
        if (isBackground && isMainHomeSearchFocused()) {
            homeState.pendingMainHomeRefresh = true;
            return;
        }
        homeState.pendingMainHomeRefresh = false;
        renderMainHomeDashboard();
    }

    const INDEX_GROUPS = {"GLOBAL": {"featured": [{"id": "KOSPI", "flag": "🇰🇷", "name": "코스피 (KOSPI)", "mktType": "KR", "price": 5518.27, "chg": 169.41, "chgPct": 3.17, "high52": "9,385.59", "low52": "3,975.50", "prev": "5,348.86", "high": "5,548.02", "low": "5,351.82", "ticks": ["09:00", "11:30", "14:00", "15:30"], "series": [5386.57, 5388.39, 5404.79, 5457.09, 5483.99, 5464.93, 5486.85, 5516.58, 5509.04, 5542.21, 5534.98, 5518.27]}, {"id": "KOSDAQ", "flag": "🇰🇷", "name": "코스닥 (KOSDAQ)", "mktType": "KR", "price": 756.13, "chg": 23.93, "chgPct": 3.27, "high52": "1,229.42", "low52": "618.74", "prev": "732.20", "high": "756.19", "low": "734.28", "ticks": ["09:00", "11:30", "14:00", "15:30"], "series": [741.94, 741.31, 746.8, 748.87, 749.79, 747.68, 749.97, 751.87, 750.58, 753.77, 755.97, 756.13]}, {"id": "NASDAQ", "flag": "🇺🇸", "name": "나스닥 종합 (NASDAQ)", "mktType": "US", "price": 24689.01, "chg": -111.03, "chgPct": -0.45, "high52": "27,722.75", "low52": "20,690.25", "prev": "24,800.05", "high": "24,782.67", "low": "24,551.68", "ticks": ["23:30", "01:30", "03:30", "06:00"], "series": [24625.16, 24671.99, 24582.78, 24685.15, 24636.7, 24648.2, 24742.69, 24718.88, 24725.49, 24744.47, 24737.73, 24689.01]}, {"id": "SP500", "flag": "🇺🇸", "name": "S&P 500", "mktType": "US", "price": 7401.26, "chg": -2.94, "chgPct": -0.04, "high52": "7,844.52", "low52": "6,316.91", "prev": "7,404.20", "high": "7,427.36", "low": "7,381.75", "ticks": ["23:30", "01:30", "03:30", "06:00"], "series": [7399.25, 7405.03, 7393.4, 7412.27, 7400.45, 7401.88, 7421.8, 7417.11, 7413.55, 7419.39, 7414.05, 7401.26]}], "bottomLeft": {"id": "SOX", "flag": "🇺🇸", "name": "필라델피아 반도체", "mktType": "US", "price": 9626.8, "chg": -256.39, "chgPct": -2.59, "high52": "14,655.29", "low52": "6,680.68", "prev": "9,883.19", "high": "9,786.01", "low": "9,498.89", "ticks": ["23:30", "02:00", "05:00"], "series": [9647.36, 9631.07, 9567.82, 9662.44, 9634.84, 9652.28, 9728.92, 9707.98, 9710.53, 9718.12, 9703.88, 9626.8]}, "pairs": [[{"id": "DOW", "flag": "🇺🇸", "name": "다우존스 산업", "mktType": "US", "prefix": "", "suffix": "", "price": "51,257.32", "chgText": "▲ 322.02(+0.63%)", "up": true, "sub": "52주 최고 54,744.33"}, {"id": "N225", "flag": "🇯🇵", "name": "일본 닛케이 225", "mktType": "JP", "prefix": "", "suffix": "", "price": "61,609.90", "chgText": "▲ 977.17(+1.61%)", "up": true, "sub": "52주 최고 72,831.73"}, {"id": "RUT", "flag": "🇺🇸", "name": "러셀 2000", "mktType": "US", "prefix": "", "suffix": "", "price": "2,781.24", "chgText": "▲ 15.18(+0.55%)", "up": true, "sub": "52주 최고 3,069.71"}, {"id": "TWII", "flag": "🇹🇼", "name": "대만 가권", "mktType": "TW", "prefix": "", "suffix": "", "price": "42,043.09", "chgText": "▲ 503.09(+1.21%)", "up": true, "sub": "52주 최고 49,968.92"}], [{"id": "STOXX50", "flag": "🇪🇺", "name": "유로스톡스 50", "mktType": "EU", "prefix": "", "suffix": "", "price": "6,182.18", "chgText": "▼ 28.41(-0.46%)", "up": false, "sub": "52주 최고 6,577.20"}, {"id": "DAX", "flag": "🇩🇪", "name": "독일 DAX", "mktType": "EU", "prefix": "", "suffix": "", "price": "25,721.69", "chgText": "▼ 79.55(-0.31%)", "up": false, "sub": "52주 최고 27,001.67"}, {"id": "FTSE100", "flag": "🇬🇧", "name": "영국 FTSE 100", "mktType": "EU", "prefix": "", "suffix": "", "price": "10,928.53", "chgText": "▲ 4.43(+0.04%)", "up": true, "sub": "52주 최고 10,989.50"}, {"id": "CAC40", "flag": "🇫🇷", "name": "프랑스 CAC 40", "mktType": "EU", "prefix": "", "suffix": "", "price": "8,358.61", "chgText": "▼ 0.48(-0.01%)", "up": false, "sub": "52주 최고 8,755.03"}], [{"id": "USDKRW", "flag": "💵", "name": "원/달러 환율", "mktType": "FX24", "prefix": "", "suffix": "", "price": "1,322.38", "chgText": "▼ 3.92(-0.30%)", "up": false, "sub": "52주 최고 1,587.70"}, {"id": "US10Y", "flag": "🏦", "name": "미 국채 10년물", "mktType": "FX24", "prefix": "", "suffix": "%", "price": "5.08%", "chgText": "▲ 0.02(+0.40%)", "up": true, "sub": "52주 최고 5.36%"}, {"id": "GOLD", "flag": "🪙", "name": "국제 금 (Gold)", "mktType": "FX24", "prefix": "$", "suffix": "", "price": "$3,772.90", "chgText": "▲ 93.40(+2.54%)", "up": true, "sub": "52주 최고 $5,586.20"}, {"id": "WTI", "flag": "🛢️", "name": "WTI 원유 선물", "mktType": "FX24", "prefix": "$", "suffix": "", "price": "$85.64", "chgText": "▼ 1.35(-1.55%)", "up": false, "sub": "52주 최고 $119.48"}]]}, "EUROPE": {"featured": [{"id": "STOXX50", "flag": "🇪🇺", "name": "유로스톡스 50", "mktType": "EU", "price": 6182.18, "chg": -28.41, "chgPct": -0.46, "high52": "6,577.20", "low52": "5,376.81", "prev": "6,210.59", "high": "6,234.23", "low": "6,181.62", "ticks": ["10:45", "13:30", "16:15"], "series": [6231.35, 6227.87, 6223.02, 6212.62, 6223.54, 6220.73, 6219.32, 6197.09, 6208.62, 6216.61, 6207.65, 6182.18]}, {"id": "STOXX50F", "flag": "🇪🇺", "name": "유로스톡스 50 선물", "mktType": "EU_FUT", "isSpotProxy": true, "spotRefName": "STOXX50", "price": 6182.18, "chg": -28.41, "chgPct": -0.46, "high52": "6,577.20", "low52": "5,376.81", "prev": "6,210.59", "high": "6,234.23", "low": "6,181.62", "ticks": ["06:30", "11:45", "17:45"], "series": [6231.35, 6227.87, 6223.02, 6212.62, 6223.54, 6220.73, 6219.32, 6197.09, 6208.62, 6216.61, 6207.65, 6182.18]}, {"id": "DAX", "flag": "🇩🇪", "name": "독일 DAX", "mktType": "EU", "price": 25721.69, "chg": -79.55, "chgPct": -0.31, "high52": "27,001.67", "low52": "21,863.81", "prev": "25,801.24", "high": "25,940.45", "low": "25,721.69", "ticks": ["10:45", "13:15", "15:45"], "series": [25917.88, 25929.85, 25905.64, 25850.41, 25898.85, 25916.99, 25908.55, 25830.72, 25837.07, 25848.24, 25839.24, 25721.69]}, {"id": "DAXF", "flag": "🇩🇪", "name": "독일 DAX 선물", "mktType": "EU_FUT", "isSpotProxy": true, "spotRefName": "DAX", "price": 25721.69, "chg": -79.55, "chgPct": -0.31, "high52": "27,001.67", "low52": "21,863.81", "prev": "25,801.24", "high": "25,940.45", "low": "25,721.69", "ticks": ["06:30", "11:45", "17:45"], "series": [25917.88, 25929.85, 25905.64, 25850.41, 25898.85, 25916.99, 25908.55, 25830.72, 25837.07, 25848.24, 25839.24, 25721.69]}], "bottomLeft": {"id": "FTSE100", "flag": "🇬🇧", "name": "영국 FTSE 100", "mktType": "EU", "price": 10928.53, "chg": 4.43, "chgPct": 0.04, "high52": "10,989.50", "low52": "9,622.70", "prev": "10,924.10", "high": "10,974.68", "low": "10,916.14", "ticks": ["09:45", "12:15", "14:45"], "series": [10957.45, 10954.07, 10951.24, 10950.09, 10958.81, 10968.58, 10963.95, 10952.74, 10955.44, 10961.13, 10948.49, 10928.53]}, "pairs": [[{"id": "CAC40", "flag": "🇫🇷", "name": "프랑스 CAC 40", "mktType": "EU", "prefix": "", "suffix": "", "price": "8,358.61", "chgText": "▼ 0.48(-0.01%)", "up": false, "sub": "52주 최고 8,755.03"}, {"id": "FTSEMIB", "flag": "🇮🇹", "name": "이탈리아 FTSE MIB", "mktType": "EU", "prefix": "", "suffix": "", "price": "49,779.20", "chgText": "▼ 648.95(-1.29%)", "up": false, "sub": "52주 최고 54,042.00"}, {"id": "AEX", "flag": "🇳🇱", "name": "네덜란드 AEX", "mktType": "EU", "prefix": "", "suffix": "", "price": "1,112.36", "chgText": "▼ 3.64(-0.33%)", "up": false, "sub": "52주 최고 1,147.35"}, {"id": "BEL20", "flag": "🇧🇪", "name": "벨기에 BEL 20", "mktType": "EU", "prefix": "", "suffix": "", "price": "6,234.37", "chgText": "▲ 10.57(+0.17%)", "up": true, "sub": "52주 최고 6,251.58"}], [{"id": "IBEX35", "flag": "🇪🇸", "name": "스페인 IBEX 35", "mktType": "EU", "prefix": "", "suffix": "", "price": "19,481.40", "chgText": "▼ 165.70(-0.84%)", "up": false, "sub": "52주 최고 20,356.50"}, {"id": "PSI20", "flag": "🇵🇹", "name": "포르투갈 PSI 20", "mktType": "EU", "prefix": "", "suffix": "", "price": "9,566.30", "chgText": "▼ 159.04(-1.64%)", "up": false, "sub": "52주 최고 9,759.12"}, {"id": "ISEQ", "flag": "🇮🇪", "name": "아일랜드 ISEQ", "mktType": "EU", "prefix": "", "suffix": "", "price": "14,568.06", "chgText": "▼ 119.55(-0.81%)", "up": false, "sub": "52주 최고 15,144.35"}, {"id": "OMXC", "flag": "🇩🇰", "name": "덴마크 OMXC", "mktType": "EU", "prefix": "", "suffix": "", "price": "2,036.82", "chgText": "▲ 26.29(+1.31%)", "up": true, "sub": "52주 최고 2,046.25"}], [{"id": "OMXS", "flag": "🇸🇪", "name": "스웨덴 OMXS", "mktType": "EU", "prefix": "", "suffix": "", "price": "3,342.12", "chgText": "▲ 6.81(+0.20%)", "up": true, "sub": "52주 최고 3,373.51"}, {"id": "OMXH", "flag": "🇫🇮", "name": "핀란드 OMXH", "mktType": "EU", "prefix": "", "suffix": "", "price": "6,169.90", "chgText": "▼ 10.51(-0.17%)", "up": false, "sub": "52주 최고 6,663.46"}, {"id": "ATG", "flag": "🇬🇷", "name": "그리스 ATG", "mktType": "EU", "prefix": "", "suffix": "", "price": "2,595.93", "chgText": "▼ 31.00(-1.18%)", "up": false, "sub": "52주 최고 2,745.54"}, {"id": "BUX", "flag": "🇭🇺", "name": "헝가리 BUX", "mktType": "EU", "prefix": "", "suffix": "", "price": "140,690.16", "chgText": "▼ 1,736.14(-1.22%)", "up": false, "sub": "52주 최고 143,711.31"}]]}};

    const KR_SECTOR_TREE = [{"sector": "전기·전자 · 반도체", "weight": 288901.09, "stocks": [{"code": "005930", "name": "삼성전자", "weight": 122714.2, "chg": 2.3, "price": 200000.0, "marcapEok": 11692557.0}, {"code": "000660", "name": "SK하이닉스", "weight": 104987.15, "chg": 3.18, "price": 1332000.0, "marcapEok": 9414564.0}, {"code": "009150", "name": "삼성전기", "weight": 17767.59, "chg": 7.44, "price": 1069000.0, "marcapEok": 798476.0}, {"code": "066570", "name": "LG전자", "weight": 8027.12, "chg": 7.19, "price": 162600.0, "marcapEok": 264850.0}, {"code": "042700", "name": "한미반도체", "weight": 5930.57, "chg": 3.4, "price": 182500.0, "marcapEok": 173945.0}, {"code": "011070", "name": "LG이노텍", "weight": 3397.0, "chg": 9.0, "price": 339000.0, "marcapEok": 80223.0}, {"code": "036930", "name": "주성엔지니어링", "weight": 3371.56, "chg": 3.2, "price": 170800.0, "marcapEok": 79390.0}, {"code": "007660", "name": "이수페타시스", "weight": 2844.38, "chg": 7.29, "price": 85400.0, "marcapEok": 62691.0}, {"code": "058470", "name": "리노공업", "weight": 2153.72, "chg": 4.29, "price": 55900.0, "marcapEok": 42602.0}, {"code": "039030", "name": "이오테크닉스", "weight": 2086.92, "chg": 1.85, "price": 331000.0, "marcapEok": 40778.0}, {"code": "240810", "name": "원익IPS", "weight": 1996.13, "chg": 4.83, "price": 78100.0, "marcapEok": 38335.0}, {"code": "403870", "name": "HPSP", "weight": 1939.35, "chg": 2.29, "price": 44750.0, "marcapEok": 36829.0}, {"code": "000990", "name": "DB하이텍", "weight": 1882.04, "chg": 5.18, "price": 81200.0, "marcapEok": 35326.0}, {"code": "095340", "name": "ISC", "weight": 1648.96, "chg": 2.66, "price": 138700.0, "marcapEok": 29400.0}, {"code": "357780", "name": "솔브레인", "weight": 1289.08, "chg": 1.9, "price": 268500.0, "marcapEok": 20885.0}, {"code": "084370", "name": "유진테크", "weight": 1246.68, "chg": 4.44, "price": 87000.0, "marcapEok": 19937.0}, {"code": "078600", "name": "대주전자재료", "weight": 1108.94, "chg": 5.47, "price": 107900.0, "marcapEok": 16945.0}, {"code": "131970", "name": "두산테스나", "weight": 1011.89, "chg": 3.76, "price": 77200.0, "marcapEok": 14921.0}, {"code": "036540", "name": "SFA반도체", "weight": 1011.7, "chg": 0.44, "price": 9070.0, "marcapEok": 14917.0}, {"code": "089030", "name": "테크윙", "weight": 980.6, "chg": 3.63, "price": 38550.0, "marcapEok": 14284.0}, {"code": "001820", "name": "삼화콘덴서", "weight": 695.07, "chg": 3.78, "price": 76800.0, "marcapEok": 8857.0}, {"code": "108320", "name": "LX세미콘", "weight": 380.7, "chg": 2.2, "price": 23200.0, "marcapEok": 3838.0}, {"code": "200710", "name": "에이디테크놀로지", "weight": 258.56, "chg": -1.27, "price": 16390.0, "marcapEok": 2243.0}, {"code": "092070", "name": "디엔에프", "weight": 171.18, "chg": 0.29, "price": 10450.0, "marcapEok": 1265.0}], "marcapEok": 22908057.0}, {"sector": "기타금융 · 지주사", "weight": 64203.22, "stocks": [{"code": "402340", "name": "SK스퀘어", "weight": 22765.8, "chg": 2.15, "price": 854000.0, "marcapEok": 1126631.0}, {"code": "034730", "name": "SK", "weight": 10960.26, "chg": 1.62, "price": 563000.0, "marcapEok": 408190.0}, {"code": "180640", "name": "한진칼", "weight": 6003.43, "chg": -3.28, "price": 265000.0, "marcapEok": 176920.0}, {"code": "003550", "name": "LG", "weight": 5252.68, "chg": 4.07, "price": 97200.0, "marcapEok": 146959.0}, {"code": "267250", "name": "HD현대", "weight": 4176.38, "chg": 4.48, "price": 135300.0, "marcapEok": 106878.0}, {"code": "078930", "name": "GS", "weight": 3278.41, "chg": 7.45, "price": 82200.0, "marcapEok": 76360.0}, {"code": "006260", "name": "LS", "weight": 3159.48, "chg": 9.41, "price": 232500.0, "marcapEok": 72540.0}, {"code": "000880", "name": "한화", "weight": 2297.73, "chg": 9.11, "price": 87400.0, "marcapEok": 46609.0}, {"code": "001040", "name": "CJ", "weight": 1985.32, "chg": 0.0, "price": 130400.0, "marcapEok": 38047.0}, {"code": "004990", "name": "롯데지주", "weight": 1374.13, "chg": 0.44, "price": 22900.0, "marcapEok": 22823.0}, {"code": "012630", "name": "HDC", "weight": 864.89, "chg": 0.71, "price": 21300.0, "marcapEok": 11998.0}], "marcapEok": 2274673.0}, {"sector": "은행 · 금융지주", "weight": 63744.35, "stocks": [{"code": "105560", "name": "KB금융", "weight": 13257.65, "chg": 1.08, "price": 149900.0, "marcapEok": 531677.0}, {"code": "055550", "name": "신한지주", "weight": 10899.45, "chg": 0.0, "price": 87500.0, "marcapEok": 405048.0}, {"code": "086790", "name": "하나금융지주", "weight": 9330.38, "chg": 0.41, "price": 121300.0, "marcapEok": 326399.0}, {"code": "316140", "name": "우리금융지주", "weight": 7332.03, "chg": 0.63, "price": 31700.0, "marcapEok": 233543.0}, {"code": "138040", "name": "메리츠금융지주", "weight": 7120.66, "chg": -1.4, "price": 134000.0, "marcapEok": 224245.0}, {"code": "024110", "name": "기업은행", "weight": 5377.46, "chg": 0.0, "price": 19040.0, "marcapEok": 151830.0}, {"code": "323410", "name": "카카오뱅크", "weight": 4236.53, "chg": -1.3, "price": 22850.0, "marcapEok": 109022.0}, {"code": "175330", "name": "JB금융지주", "weight": 2251.97, "chg": 1.25, "price": 24300.0, "marcapEok": 45325.0}, {"code": "138930", "name": "BNK금융지주", "weight": 2085.82, "chg": 0.53, "price": 13280.0, "marcapEok": 40748.0}, {"code": "139130", "name": "iM금융지주", "weight": 1502.83, "chg": 0.31, "price": 16320.0, "marcapEok": 25845.0}, {"code": "006220", "name": "제주은행", "weight": 349.57, "chg": -1.31, "price": 8290.0, "marcapEok": 3409.0}], "marcapEok": 2097091.0}, {"sector": "제약 · 바이오 · 헬스케어", "weight": 59525.56, "stocks": [{"code": "207940", "name": "삼성바이오로직스", "weight": 15052.4, "chg": 0.08, "price": 1306000.0, "marcapEok": 634206.0}, {"code": "068270", "name": "셀트리온", "weight": 12794.24, "chg": -2.02, "price": 218000.0, "marcapEok": 506042.0}, {"code": "196170", "name": "알테오젠", "weight": 4919.79, "chg": 1.48, "price": 192600.0, "marcapEok": 134185.0}, {"code": "326030", "name": "SK바이오팜", "weight": 3153.87, "chg": -0.22, "price": 92400.0, "marcapEok": 72361.0}, {"code": "128940", "name": "한미약품", "weight": 2833.43, "chg": -0.81, "price": 490000.0, "marcapEok": 62356.0}, {"code": "000100", "name": "유한양행", "weight": 2697.15, "chg": -0.75, "price": 79100.0, "marcapEok": 58230.0}, {"code": "000250", "name": "삼천당제약", "weight": 2333.47, "chg": 4.86, "price": 203000.0, "marcapEok": 47619.0}, {"code": "028300", "name": "HLB", "weight": 2062.51, "chg": 2.56, "price": 30100.0, "marcapEok": 40117.0}, {"code": "009420", "name": "한올바이오파마", "weight": 1798.73, "chg": 5.48, "price": 63500.0, "marcapEok": 33173.0}, {"code": "298380", "name": "에이비엘바이오", "weight": 1546.84, "chg": 2.89, "price": 48050.0, "marcapEok": 26902.0}, {"code": "141080", "name": "리가켐바이오", "weight": 1506.1, "chg": 3.7, "price": 70000.0, "marcapEok": 25923.0}, {"code": "145020", "name": "휴젤", "weight": 1453.53, "chg": -1.94, "price": 202000.0, "marcapEok": 24675.0}, {"code": "237690", "name": "에스티팜", "weight": 1131.8, "chg": 0.85, "price": 83500.0, "marcapEok": 17432.0}, {"code": "214150", "name": "클래시스", "weight": 1034.98, "chg": 2.61, "price": 23600.0, "marcapEok": 15396.0}, {"code": "006280", "name": "녹십자", "weight": 1006.91, "chg": 1.12, "price": 126800.0, "marcapEok": 14819.0}, {"code": "039200", "name": "오스코텍", "weight": 903.07, "chg": 5.21, "price": 33300.0, "marcapEok": 12740.0}, {"code": "096530", "name": "씨젠", "weight": 880.04, "chg": 1.54, "price": 26300.0, "marcapEok": 12291.0}, {"code": "069620", "name": "대웅제약", "weight": 803.56, "chg": 1.08, "price": 93500.0, "marcapEok": 10833.0}, {"code": "185750", "name": "종근당", "weight": 674.16, "chg": -2.76, "price": 59800.0, "marcapEok": 8489.0}, {"code": "084990", "name": "헬릭스미스", "weight": 186.89, "chg": 0.77, "price": 3275.0, "marcapEok": 1429.0}, {"code": "314130", "name": "지놈앤컴퍼니", "weight": 172.58, "chg": 2.74, "price": 3000.0, "marcapEok": 1279.0}, {"code": "008490", "name": "서흥", "weight": 221.53, "chg": -1.55, "price": 15220.0, "marcapEok": 1809.0}], "marcapEok": 1767377.0}, {"sector": "2차전지 · 에너지소재", "weight": 50914.04, "stocks": [{"code": "373220", "name": "LG에너지솔루션", "weight": 17174.03, "chg": 1.88, "price": 325500.0, "marcapEok": 761670.0}, {"code": "006400", "name": "삼성SDI", "weight": 10496.35, "chg": 2.69, "price": 477000.0, "marcapEok": 384393.0}, {"code": "003670", "name": "포스코퓨처엠", "weight": 5793.22, "chg": 2.6, "price": 189300.0, "marcapEok": 168375.0}, {"code": "247540", "name": "에코프로비엠", "weight": 4054.19, "chg": 4.16, "price": 95200.0, "marcapEok": 102560.0}, {"code": "086520", "name": "에코프로", "weight": 4037.33, "chg": 3.59, "price": 75100.0, "marcapEok": 101968.0}, {"code": "066970", "name": "엘앤에프", "weight": 1638.12, "chg": 6.71, "price": 71600.0, "marcapEok": 29132.0}, {"code": "020150", "name": "롯데에너지머티리얼즈", "weight": 1418.46, "chg": 5.07, "price": 45550.0, "marcapEok": 23852.0}, {"code": "450080", "name": "에코프로머티", "weight": 1336.17, "chg": 4.38, "price": 31000.0, "marcapEok": 21952.0}, {"code": "014680", "name": "한솔케미칼", "weight": 1315.42, "chg": 1.89, "price": 199000.0, "marcapEok": 21480.0}, {"code": "005070", "name": "코스모신소재", "weight": 859.32, "chg": 5.76, "price": 35800.0, "marcapEok": 11891.0}, {"code": "093370", "name": "후성", "weight": 789.36, "chg": 6.38, "price": 9840.0, "marcapEok": 10568.0}, {"code": "361610", "name": "SK아이이테크놀로지", "weight": 711.69, "chg": 1.26, "price": 12100.0, "marcapEok": 9152.0}, {"code": "278280", "name": "천보", "weight": 358.35, "chg": 2.31, "price": 28800.0, "marcapEok": 3529.0}, {"code": "117730", "name": "티로보틱스", "weight": 345.69, "chg": 1.85, "price": 14880.0, "marcapEok": 3357.0}, {"code": "005420", "name": "코스모화학", "weight": 331.9, "chg": 0.12, "price": 8270.0, "marcapEok": 3173.0}, {"code": "348370", "name": "엔켐", "weight": 254.44, "chg": -7.43, "price": 13090.0, "marcapEok": 2193.0}, {"code": "004490", "name": "세방전지", "weight": 535.66, "chg": -0.52, "price": 47600.0, "marcapEok": 6168.0}], "marcapEok": 1659245.0}, {"sector": "조선 · 방산 · 우주항공", "weight": 54297.59, "stocks": [{"code": "012450", "name": "한화에어로스페이스", "weight": 10542.18, "chg": 7.91, "price": 750000.0, "marcapEok": 386726.0}, {"code": "329180", "name": "HD현대중공업", "weight": 8495.28, "chg": 4.4, "price": 273000.0, "marcapEok": 286544.0}, {"code": "009540", "name": "HD한국조선해양", "weight": 6072.76, "chg": 4.74, "price": 254000.0, "marcapEok": 179764.0}, {"code": "042660", "name": "한화오션", "weight": 5582.96, "chg": 6.21, "price": 52200.0, "marcapEok": 159948.0}, {"code": "010140", "name": "삼성중공업", "weight": 5223.24, "chg": 2.28, "price": 16570.0, "marcapEok": 145816.0}, {"code": "272210", "name": "한화시스템", "weight": 4777.97, "chg": 9.65, "price": 68200.0, "marcapEok": 128843.0}, {"code": "047810", "name": "한국항공우주", "weight": 4286.97, "chg": 4.41, "price": 113700.0, "marcapEok": 110829.0}, {"code": "079550", "name": "LIG디펜스앤에어로스페이스", "weight": 4193.02, "chg": 5.17, "price": 488500.0, "marcapEok": 107470.0}, {"code": "064350", "name": "현대로템", "weight": 3466.51, "chg": 10.69, "price": 75600.0, "marcapEok": 82512.0}, {"code": "103140", "name": "풍산", "weight": 1019.5, "chg": 6.96, "price": 53800.0, "marcapEok": 15077.0}, {"code": "003570", "name": "SNT다이내믹스", "weight": 637.2, "chg": -2.38, "price": 28700.0, "marcapEok": 7849.0}, {"code": "443060", "name": "HD현대마린솔루션", "weight": 3568.44, "chg": 2.41, "price": 191600.0, "marcapEok": 85901.0}], "marcapEok": 1611378.0}, {"sector": "기계 · 원전 · 전력설비", "weight": 50275.36, "stocks": [{"code": "034020", "name": "두산에너빌리티", "weight": 9870.81, "chg": 13.14, "price": 55100.0, "marcapEok": 352949.0}, {"code": "010120", "name": "LS ELECTRIC", "weight": 7916.63, "chg": 14.17, "price": 173200.0, "marcapEok": 259800.0}, {"code": "298040", "name": "효성중공업", "weight": 7182.61, "chg": 15.03, "price": 2434000.0, "marcapEok": 226959.0}, {"code": "267260", "name": "HD현대일렉트릭", "weight": 6962.66, "chg": 22.31, "price": 603000.0, "marcapEok": 217364.0}, {"code": "277810", "name": "레인보우로보틱스", "weight": 4409.01, "chg": 4.76, "price": 594000.0, "marcapEok": 115235.0}, {"code": "000150", "name": "두산", "weight": 4153.59, "chg": 11.36, "price": 745000.0, "marcapEok": 106069.0}, {"code": "241560", "name": "두산밥캣", "weight": 2322.38, "chg": 1.54, "price": 49350.0, "marcapEok": 47305.0}, {"code": "454910", "name": "두산로보틱스", "weight": 2053.14, "chg": 4.77, "price": 61500.0, "marcapEok": 39864.0}, {"code": "052690", "name": "한전기술", "weight": 1731.16, "chg": 16.41, "price": 82300.0, "marcapEok": 31455.0}, {"code": "112610", "name": "씨에스윈드", "weight": 1222.37, "chg": 11.52, "price": 46000.0, "marcapEok": 19399.0}, {"code": "071970", "name": "HD현대마린엔진", "weight": 962.79, "chg": 4.32, "price": 41050.0, "marcapEok": 13925.0}, {"code": "033500", "name": "동성화인텍", "weight": 379.25, "chg": 3.16, "price": 12730.0, "marcapEok": 3818.0}, {"code": "103590", "name": "일진전기", "weight": 1797.48, "chg": 9.79, "price": 69500.0, "marcapEok": 33141.0}], "marcapEok": 1447087.0}, {"sector": "운송장비 · 자동차 · 부품", "weight": 43294.89, "stocks": [{"code": "005380", "name": "현대차", "weight": 13897.93, "chg": 2.01, "price": 279000.0, "marcapEok": 567672.0}, {"code": "000270", "name": "기아", "weight": 10514.92, "chg": 0.51, "price": 98700.0, "marcapEok": 385338.0}, {"code": "012330", "name": "현대모비스", "weight": 9184.07, "chg": 5.8, "price": 355500.0, "marcapEok": 319312.0}, {"code": "161390", "name": "한국타이어앤테크놀로지", "weight": 3106.53, "chg": 0.18, "price": 57200.0, "marcapEok": 70857.0}, {"code": "018880", "name": "한온시스템", "weight": 1976.67, "chg": 0.41, "price": 3685.0, "marcapEok": 37817.0}, {"code": "005850", "name": "에스엘", "weight": 1194.52, "chg": 1.0, "price": 40450.0, "marcapEok": 18788.0}, {"code": "204320", "name": "HL만도", "weight": 1159.72, "chg": 2.54, "price": 38400.0, "marcapEok": 18032.0}, {"code": "011210", "name": "현대위아", "weight": 958.66, "chg": 1.6, "price": 50900.0, "marcapEok": 13842.0}, {"code": "003620", "name": "KG모빌리티", "weight": 390.82, "chg": 1.66, "price": 2025.0, "marcapEok": 3981.0}, {"code": "009900", "name": "명신산업", "weight": 344.21, "chg": 0.0, "price": 6580.0, "marcapEok": 3337.0}, {"code": "060980", "name": "HL홀딩스", "weight": 311.26, "chg": 1.38, "price": 33100.0, "marcapEok": 2902.0}, {"code": "010690", "name": "화신", "weight": 255.58, "chg": 2.26, "price": 5870.0, "marcapEok": 2207.0}], "marcapEok": 1444085.0}, {"sector": "보험", "weight": 30473.11, "stocks": [{"code": "032830", "name": "삼성생명", "weight": 13709.31, "chg": -0.54, "price": 278500.0, "marcapEok": 557000.0}, {"code": "000810", "name": "삼성화재", "weight": 7760.36, "chg": -0.7, "price": 566000.0, "marcapEok": 252705.0}, {"code": "005830", "name": "DB손해보험", "weight": 4147.39, "chg": -0.19, "price": 161600.0, "marcapEok": 105849.0}, {"code": "088350", "name": "한화생명", "weight": 1847.81, "chg": 2.19, "price": 3965.0, "marcapEok": 34437.0}, {"code": "001450", "name": "현대해상", "weight": 1704.13, "chg": 1.4, "price": 36100.0, "marcapEok": 30775.0}, {"code": "003690", "name": "코리안리", "weight": 1304.11, "chg": 0.5, "price": 12010.0, "marcapEok": 21224.0}], "marcapEok": 1001990.0}, {"sector": "IT 서비스 · 플랫폼 · AI", "weight": 30407.0, "stocks": [{"code": "035420", "name": "NAVER", "weight": 8106.51, "chg": 1.81, "price": 169200.0, "marcapEok": 268495.0}, {"code": "018260", "name": "삼성에스디에스", "weight": 6085.55, "chg": 7.87, "price": 233000.0, "marcapEok": 180290.0}, {"code": "035720", "name": "카카오", "weight": 5077.86, "chg": 0.96, "price": 31650.0, "marcapEok": 140210.0}, {"code": "377300", "name": "카카오페이", "weight": 2384.03, "chg": 3.87, "price": 36250.0, "marcapEok": 49058.0}, {"code": "053800", "name": "안랩", "weight": 1215.55, "chg": 1.65, "price": 173000.0, "marcapEok": 19249.0}, {"code": "030520", "name": "한컴", "weight": 417.76, "chg": 12.59, "price": 18060.0, "marcapEok": 4367.0}, {"code": "067160", "name": "SOOP", "weight": 380.25, "chg": 2.24, "price": 34250.0, "marcapEok": 3832.0}, {"code": "304100", "name": "솔트룩스", "weight": 197.15, "chg": 2.15, "price": 10950.0, "marcapEok": 1539.0}], "marcapEok": 815848.0}, {"sector": "통신 · 전기가스 · 건설", "weight": 31425.33, "stocks": [{"code": "015760", "name": "한국전력", "weight": 5883.88, "chg": 2.1, "price": 26800.0, "marcapEok": 172046.0}, {"code": "017670", "name": "SK텔레콤", "weight": 5394.56, "chg": 2.45, "price": 71000.0, "marcapEok": 152501.0}, {"code": "028050", "name": "삼성E&A", "weight": 4770.84, "chg": 6.32, "price": 65600.0, "marcapEok": 128576.0}, {"code": "030200", "name": "KT", "weight": 4295.68, "chg": 0.0, "price": 44100.0, "marcapEok": 111142.0}, {"code": "000720", "name": "현대건설", "weight": 3787.64, "chg": 8.97, "price": 83800.0, "marcapEok": 93316.0}, {"code": "047040", "name": "대우건설", "weight": 2459.8, "chg": 8.06, "price": 12470.0, "marcapEok": 51237.0}, {"code": "036460", "name": "한국가스공사", "weight": 1779.4, "chg": 0.85, "price": 35400.0, "marcapEok": 32679.0}, {"code": "006360", "name": "GS건설", "weight": 1561.55, "chg": 9.26, "price": 31850.0, "marcapEok": 27258.0}, {"code": "375500", "name": "DL이앤씨", "weight": 1187.33, "chg": 5.02, "price": 48150.0, "marcapEok": 18631.0}, {"code": "017390", "name": "서울가스", "weight": 304.65, "chg": -0.18, "price": 55000.0, "marcapEok": 2817.0}, {"code": "032640", "name": "LG유플러스", "weight": 2813.71, "chg": 0.14, "price": 14550.0, "marcapEok": 61754.0}], "marcapEok": 790203.0}, {"sector": "유통 · 상사 · 소비재", "weight": 27944.74, "stocks": [{"code": "028260", "name": "삼성물산", "weight": 12481.33, "chg": 4.15, "price": 301500.0, "marcapEok": 488935.0}, {"code": "047050", "name": "포스코인터내셔널", "weight": 3666.39, "chg": 2.63, "price": 50700.0, "marcapEok": 89193.0}, {"code": "021240", "name": "코웨이", "weight": 3072.37, "chg": 0.82, "price": 98600.0, "marcapEok": 69777.0}, {"code": "004170", "name": "신세계", "weight": 1476.54, "chg": 2.5, "price": 267000.0, "marcapEok": 25219.0}, {"code": "023530", "name": "롯데쇼핑", "weight": 1365.8, "chg": 2.3, "price": 80000.0, "marcapEok": 22631.0}, {"code": "069960", "name": "현대백화점", "weight": 1161.52, "chg": 2.7, "price": 83800.0, "marcapEok": 18071.0}, {"code": "139480", "name": "이마트", "weight": 1147.93, "chg": 2.33, "price": 65800.0, "marcapEok": 17778.0}, {"code": "007070", "name": "GS리테일", "weight": 1125.95, "chg": 1.97, "price": 20700.0, "marcapEok": 17307.0}, {"code": "081660", "name": "미스토홀딩스", "weight": 1114.78, "chg": 1.42, "price": 32150.0, "marcapEok": 17069.0}, {"code": "008770", "name": "호텔신라", "weight": 985.54, "chg": 1.1, "price": 36650.0, "marcapEok": 14384.0}, {"code": "031430", "name": "신세계인터내셔날", "weight": 346.59, "chg": 1.13, "price": 9850.0, "marcapEok": 3369.0}], "marcapEok": 783733.0}, {"sector": "화학 · 정유", "weight": 26430.88, "stocks": [{"code": "096770", "name": "SK이노베이션", "weight": 5759.71, "chg": 2.07, "price": 98800.0, "marcapEok": 167024.0}, {"code": "051910", "name": "LG화학", "weight": 5643.5, "chg": 3.6, "price": 230000.0, "marcapEok": 162362.0}, {"code": "010950", "name": "S-Oil", "weight": 4394.87, "chg": 0.99, "price": 101900.0, "marcapEok": 114722.0}, {"code": "009830", "name": "한화솔루션", "weight": 2607.12, "chg": 6.01, "price": 24700.0, "marcapEok": 55548.0}, {"code": "011790", "name": "SKC", "weight": 1972.08, "chg": 6.29, "price": 76000.0, "marcapEok": 37695.0}, {"code": "011780", "name": "금호석유화학", "weight": 1432.14, "chg": 2.21, "price": 97000.0, "marcapEok": 24172.0}, {"code": "011170", "name": "롯데케미칼", "weight": 1244.61, "chg": 4.49, "price": 46500.0, "marcapEok": 19891.0}, {"code": "006120", "name": "SK디스커버리", "weight": 834.84, "chg": 0.46, "price": 65600.0, "marcapEok": 11423.0}, {"code": "120110", "name": "코오롱인더", "weight": 819.89, "chg": 3.91, "price": 37200.0, "marcapEok": 11140.0}, {"code": "004000", "name": "롯데정밀화학", "weight": 656.34, "chg": -0.15, "price": 32300.0, "marcapEok": 8179.0}, {"code": "285130", "name": "SK케미칼", "weight": 590.78, "chg": 0.0, "price": 38150.0, "marcapEok": 7067.0}, {"code": "006650", "name": "대한유화", "weight": 475.0, "chg": 2.91, "price": 88400.0, "marcapEok": 5220.0}], "marcapEok": 624442.0}, {"sector": "음식료 · 담배 · 화장품", "weight": 26183.45, "stocks": [{"code": "033780", "name": "KT&G", "weight": 5967.23, "chg": -0.82, "price": 169000.0, "marcapEok": 175440.0}, {"code": "003230", "name": "삼양식품", "weight": 3836.47, "chg": -1.64, "price": 1261000.0, "marcapEok": 94991.0}, {"code": "090430", "name": "아모레퍼시픽", "weight": 3472.47, "chg": -1.05, "price": 141400.0, "marcapEok": 82709.0}, {"code": "271560", "name": "오리온", "weight": 2228.42, "chg": 0.44, "price": 113000.0, "marcapEok": 44668.0}, {"code": "192820", "name": "코스맥스", "weight": 1977.95, "chg": -0.6, "price": 333500.0, "marcapEok": 37851.0}, {"code": "051900", "name": "LG생활건강", "weight": 1945.45, "chg": -1.4, "price": 247000.0, "marcapEok": 36990.0}, {"code": "097950", "name": "CJ제일제당", "weight": 1603.77, "chg": -0.11, "price": 187900.0, "marcapEok": 28287.0}, {"code": "002790", "name": "아모레퍼시픽홀딩스", "weight": 1357.49, "chg": -0.17, "price": 29350.0, "marcapEok": 22440.0}, {"code": "004370", "name": "농심", "weight": 1301.64, "chg": 0.14, "price": 348000.0, "marcapEok": 21168.0}, {"code": "241710", "name": "코스메카코리아", "weight": 911.27, "chg": -1.39, "price": 120800.0, "marcapEok": 12901.0}, {"code": "000080", "name": "하이트진로", "weight": 832.73, "chg": -0.43, "price": 16230.0, "marcapEok": 11383.0}, {"code": "005300", "name": "롯데칠성", "weight": 748.56, "chg": 1.26, "price": 104100.0, "marcapEok": 9817.0}, {"code": "214420", "name": "토니모리", "weight": 160.19, "chg": 7.28, "price": 4200.0, "marcapEok": 1153.0}], "marcapEok": 578645.0}, {"sector": "운송 · 해운 · 항공", "weight": 21248.87, "stocks": [{"code": "011200", "name": "HMM", "weight": 6974.74, "chg": -0.86, "price": 23100.0, "marcapEok": 217888.0}, {"code": "086280", "name": "현대글로비스", "weight": 5511.84, "chg": 0.96, "price": 209500.0, "marcapEok": 157125.0}, {"code": "003490", "name": "대한항공", "weight": 4389.21, "chg": 0.48, "price": 31100.0, "marcapEok": 114517.0}, {"code": "028670", "name": "팬오션", "weight": 1614.33, "chg": 0.19, "price": 5340.0, "marcapEok": 28546.0}, {"code": "020560", "name": "아시아나항공", "weight": 1120.94, "chg": 1.09, "price": 8350.0, "marcapEok": 17200.0}, {"code": "000120", "name": "CJ대한통운", "weight": 1081.05, "chg": 4.22, "price": 71700.0, "marcapEok": 16356.0}, {"code": "089590", "name": "제주항공", "weight": 556.76, "chg": 1.61, "price": 7570.0, "marcapEok": 6508.0}, {"code": "005880", "name": "대한해운", "weight": 573.3, "chg": 3.78, "price": 1978.0, "marcapEok": 6778.0}], "marcapEok": 558140.0}, {"sector": "증권", "weight": 20039.93, "stocks": [{"code": "006800", "name": "미래에셋증권", "weight": 5348.31, "chg": 9.25, "price": 27750.0, "marcapEok": 150688.0}, {"code": "005940", "name": "NH투자증권", "weight": 3757.96, "chg": 2.25, "price": 25000.0, "marcapEok": 92302.0}, {"code": "071050", "name": "한국금융지주", "weight": 3681.94, "chg": 1.77, "price": 161000.0, "marcapEok": 89719.0}, {"code": "016360", "name": "삼성증권", "weight": 3189.34, "chg": 1.48, "price": 82300.0, "marcapEok": 73494.0}, {"code": "039490", "name": "키움증권", "weight": 2848.5, "chg": 1.7, "price": 239500.0, "marcapEok": 62817.0}, {"code": "003540", "name": "대신증권", "weight": 785.21, "chg": 2.71, "price": 22750.0, "marcapEok": 10491.0}, {"code": "001500", "name": "현대차증권", "weight": 428.67, "chg": 1.28, "price": 7140.0, "marcapEok": 4526.0}], "marcapEok": 484037.0}, {"sector": "철강 · 비철금속", "weight": 17859.04, "stocks": [{"code": "005490", "name": "POSCO홀딩스", "weight": 6856.23, "chg": 3.67, "price": 268500.0, "marcapEok": 212763.0}, {"code": "010130", "name": "고려아연", "weight": 6152.63, "chg": 6.43, "price": 877000.0, "marcapEok": 183056.0}, {"code": "004020", "name": "현대제철", "weight": 1947.01, "chg": 3.93, "price": 27750.0, "marcapEok": 37031.0}, {"code": "016380", "name": "KG스틸", "weight": 403.44, "chg": -1.13, "price": 4365.0, "marcapEok": 4160.0}, {"code": "001230", "name": "동국홀딩스", "weight": 286.11, "chg": 0.24, "price": 1645.0, "marcapEok": 2581.0}, {"code": "005010", "name": "휴스틸", "weight": 194.61, "chg": 0.38, "price": 2670.0, "marcapEok": 1511.0}], "marcapEok": 476054.0}, {"sector": "엔터 · 게임 · 미디어", "weight": 16615.91, "stocks": [{"code": "259960", "name": "크래프톤", "weight": 3691.89, "chg": -1.98, "price": 198000.0, "marcapEok": 90056.0}, {"code": "352820", "name": "하이브", "weight": 3336.3, "chg": -1.94, "price": 181500.0, "marcapEok": 78239.0}, {"code": "251270", "name": "넷마블", "weight": 1491.81, "chg": 0.96, "price": 31450.0, "marcapEok": 25582.0}, {"code": "041510", "name": "에스엠", "weight": 1347.37, "chg": -1.42, "price": 97000.0, "marcapEok": 22208.0}, {"code": "263750", "name": "펄어비스", "weight": 1276.97, "chg": 1.71, "price": 32800.0, "marcapEok": 20613.0}, {"code": "030000", "name": "제일기획", "weight": 1240.96, "chg": 0.2, "price": 19560.0, "marcapEok": 19810.0}, {"code": "035900", "name": "JYP Ent.", "weight": 1136.61, "chg": -1.69, "price": 49350.0, "marcapEok": 17535.0}, {"code": "293490", "name": "카카오게임즈", "weight": 917.47, "chg": 0.99, "price": 12200.0, "marcapEok": 13023.0}, {"code": "122870", "name": "와이지엔터테인먼트", "weight": 725.64, "chg": -1.18, "price": 50300.0, "marcapEok": 9402.0}, {"code": "079160", "name": "CJ CGV", "weight": 698.0, "chg": 2.53, "price": 5070.0, "marcapEok": 8908.0}, {"code": "112040", "name": "위메이드", "weight": 471.75, "chg": 2.35, "price": 15230.0, "marcapEok": 5170.0}, {"code": "034120", "name": "SBS", "weight": 281.14, "chg": 3.31, "price": 12170.0, "marcapEok": 2519.0}, {"code": "214320", "name": "이노션", "weight": 579.51, "chg": -1.66, "price": 17160.0, "marcapEok": 6880.0}, {"code": "036570", "name": "NC", "weight": 2084.71, "chg": 0.05, "price": 189000.0, "marcapEok": 40718.0}], "marcapEok": 313066.0}];

    const US_SECTOR_TREE = [{"sector": "빅테크 · 소프트웨어 · 클라우드", "weight": 1547.35, "stocks": [{"code": "AAPL", "name": "AAPL", "fullName": "Apple Inc.", "weight": 467.38, "chg": -0.85, "price": 351.07, "marcapB": 5103.6}, {"code": "MSFT", "name": "MSFT", "fullName": "MSFT", "weight": 358.49, "chg": -4.68, "price": 472.92, "marcapB": 3530.9}, {"code": "PLTR", "name": "PLTR", "fullName": "PLTR", "weight": 76.93, "chg": 12.95, "price": 182.05, "marcapB": 416.5}, {"code": "ORCL", "name": "ORCL", "fullName": "ORCL", "weight": 66.43, "chg": -2.29, "price": 106.99, "marcapB": 339.7}, {"code": "PANW", "name": "PANW", "fullName": "PANW", "weight": 64.55, "chg": 12.06, "price": 395.55, "marcapB": 326.4}, {"code": "ANET", "name": "ANET", "fullName": "Arista Networks, Inc.", "weight": 52.85, "chg": 7.46, "price": 195.71, "marcapB": 247.3}, {"code": "CRWD", "name": "CRWD", "fullName": "CrowdStrike Holdings, Inc.", "weight": 51.75, "chg": -0.96, "price": 232.97, "marcapB": 240.1}, {"code": "IBM", "name": "IBM", "fullName": "International Business Machines Corporation", "weight": 50.64, "chg": 0.53, "price": 246.54, "marcapB": 233.0}, {"code": "DELL", "name": "DELL", "fullName": "Dell Technologies Inc.", "weight": 49.3, "chg": 7.49, "price": 353.01, "marcapB": 224.4}, {"code": "CRM", "name": "CRM", "fullName": "Salesforce, Inc.", "weight": 38.65, "chg": 0.48, "price": 194.49, "marcapB": 160.1}, {"code": "ADP", "name": "ADP", "fullName": "Automatic Data Processing, Inc.", "weight": 32.03, "chg": -0.87, "price": 312.42, "marcapB": 123.3}, {"code": "FTNT", "name": "FTNT", "fullName": "Fortinet, Inc.", "weight": 28.9, "chg": 0.75, "price": 145.5, "marcapB": 106.9}, {"code": "SNOW", "name": "SNOW", "fullName": "SNOW", "weight": 28.67, "chg": 2.92, "price": 299.72, "marcapB": 105.7}, {"code": "NOW", "name": "NOW", "fullName": "NOW", "weight": 26.35, "chg": -0.11, "price": 90.58, "marcapB": 94.0}, {"code": "ADBE", "name": "ADBE", "fullName": "Adobe Inc.", "weight": 24.88, "chg": -1.45, "price": 223.14, "marcapB": 86.8}, {"code": "CDNS", "name": "CDNS", "fullName": "Cadence Design Systems, Inc.", "weight": 24.63, "chg": 1.7, "price": 312.13, "marcapB": 85.6}, {"code": "SNPS", "name": "SNPS", "fullName": "SNPS", "weight": 24.2, "chg": 2.0, "price": 435.92, "marcapB": 83.5}, {"code": "INTU", "name": "INTU", "fullName": "Intuit Inc.", "weight": 21.77, "chg": 1.18, "price": 273.72, "marcapB": 72.1}, {"code": "DDOG", "name": "DDOG", "fullName": "Datadog, Inc.", "weight": 20.59, "chg": 8.2, "price": 184.87, "marcapB": 66.7}, {"code": "ZS", "name": "ZS", "fullName": "ZS", "weight": 14.83, "chg": -0.99, "price": 257.89, "marcapB": 42.3}, {"code": "WDAY", "name": "WDAY", "fullName": "WDAY", "weight": 14.55, "chg": -2.48, "price": 173.2, "marcapB": 41.2}, {"code": "TEAM", "name": "TEAM", "fullName": "TEAM", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}], "marcapB": 11751.4}, {"sector": "반도체 · AI 하드웨어", "weight": 1679.56, "stocks": [{"code": "NVDA", "name": "NVDA", "fullName": "NVDA", "weight": 376.22, "chg": -2.62, "price": 151.31, "marcapB": 3775.7}, {"code": "TSM", "name": "TSM", "fullName": "TSM", "weight": 234.84, "chg": 6.11, "price": 370.54, "marcapB": 1962.1}, {"code": "AVGO", "name": "AVGO", "fullName": "Broadcom Inc.", "weight": 205.66, "chg": 12.54, "price": 338.85, "marcapB": 1631.9}, {"code": "MU", "name": "MU", "fullName": "MU", "weight": 126.43, "chg": 16.41, "price": 733.16, "marcapB": 830.3}, {"code": "AMD", "name": "AMD", "fullName": "Advanced Micro Devices, Inc.", "weight": 118.68, "chg": 11.11, "price": 459.17, "marcapB": 760.5}, {"code": "ASML", "name": "ASML", "fullName": "ASML Holding N.V.", "weight": 89.46, "chg": -2.01, "price": 1309.21, "marcapB": 513.6}, {"code": "INTC", "name": "INTC", "fullName": "Intel Corp.", "weight": 65.4, "chg": 8.87, "price": 59.66, "marcapB": 332.4}, {"code": "AMAT", "name": "AMAT", "fullName": "Applied Materials, Inc.", "weight": 56.94, "chg": 2.31, "price": 331.23, "marcapB": 274.2}, {"code": "TXN", "name": "TXN", "fullName": "TXN", "weight": 56.24, "chg": 11.23, "price": 287.46, "marcapB": 269.6}, {"code": "LRCX", "name": "LRCX", "fullName": "LRCX", "weight": 54.61, "chg": 1.2, "price": 198.51, "marcapB": 258.8}, {"code": "KLAC", "name": "KLAC", "fullName": "KLAC", "weight": 45.19, "chg": 4.58, "price": 152.66, "marcapB": 198.9}, {"code": "ARM", "name": "ARM", "fullName": "Arm Holdings plc American Depositary Shares", "weight": 43.83, "chg": 4.76, "price": 179.48, "marcapB": 190.6}, {"code": "QCOM", "name": "QCOM", "fullName": "QCOM", "weight": 42.49, "chg": -0.04, "price": 170.67, "marcapB": 182.6}, {"code": "ADI", "name": "ADI", "fullName": "Analog Devices, Inc.", "weight": 41.75, "chg": 5.22, "price": 369.19, "marcapB": 178.2}, {"code": "MRVL", "name": "MRVL", "fullName": "MRVL", "weight": 34.11, "chg": 6.03, "price": 153.67, "marcapB": 134.6}, {"code": "MPWR", "name": "MPWR", "fullName": "MPWR", "weight": 21.2, "chg": 8.35, "price": 1425.77, "marcapB": 69.5}, {"code": "NXPI", "name": "NXPI", "fullName": "NXPI", "weight": 20.89, "chg": 4.86, "price": 270.27, "marcapB": 68.1}, {"code": "TER", "name": "TER", "fullName": "TER", "weight": 13.94, "chg": 5.1, "price": 248.67, "marcapB": 38.8}, {"code": "MCHP", "name": "MCHP", "fullName": "MCHP", "weight": 12.95, "chg": 4.0, "price": 64.42, "marcapB": 35.1}, {"code": "ON", "name": "ON", "fullName": "ON", "weight": 11.07, "chg": 6.05, "price": 72.42, "marcapB": 28.2}, {"code": "SMCI", "name": "SMCI", "fullName": "SMCI", "weight": 7.66, "chg": 7.78, "price": 25.63, "marcapB": 16.9}], "marcapB": 11750.7}, {"sector": "인터넷 · 플랫폼 · 미디어", "weight": 1069.35, "stocks": [{"code": "GOOGL", "name": "GOOGL", "fullName": "Alphabet Inc.", "weight": 367.26, "chg": 5.04, "price": 293.11, "marcapB": 3651.5}, {"code": "META", "name": "META", "fullName": "META", "weight": 207.87, "chg": 8.29, "price": 638.73, "marcapB": 1656.4}, {"code": "NFLX", "name": "NFLX", "fullName": "NFLX", "weight": 53.36, "chg": -0.91, "price": 61.02, "marcapB": 250.6}, {"code": "DIS", "name": "DIS", "fullName": "The Walt Disney Company", "weight": 49.18, "chg": 1.86, "price": 130.98, "marcapB": 223.7}, {"code": "VZ", "name": "VZ", "fullName": "VZ", "weight": 44.38, "chg": -0.95, "price": 46.8, "marcapB": 194.0}, {"code": "TMUS", "name": "TMUS", "fullName": "TMUS", "weight": 42.12, "chg": 0.72, "price": 170.31, "marcapB": 180.4}, {"code": "T", "name": "T", "fullName": "T", "weight": 37.48, "chg": -1.43, "price": 22.77, "marcapB": 153.4}, {"code": "UBER", "name": "UBER", "fullName": "UBER", "weight": 34.13, "chg": 0.18, "price": 65.96, "marcapB": 134.7}, {"code": "APP", "name": "APP", "fullName": "AppLovin Corporation", "weight": 33.06, "chg": 4.63, "price": 427.82, "marcapB": 128.9}, {"code": "SPOT", "name": "SPOT", "fullName": "SPOT", "weight": 32.99, "chg": 0.42, "price": 625.15, "marcapB": 128.5}, {"code": "BKNG", "name": "BKNG", "fullName": "Booking Holdings Inc.", "weight": 29.91, "chg": 0.59, "price": 150.78, "marcapB": 112.1}, {"code": "ABNB", "name": "ABNB", "fullName": "Airbnb, Inc.", "weight": 29.52, "chg": 3.61, "price": 184.54, "marcapB": 110.1}, {"code": "CMCSA", "name": "CMCSA", "fullName": "Comcast Corporation", "weight": 25.48, "chg": -0.98, "price": 25.35, "marcapB": 89.8}, {"code": "DASH", "name": "DASH", "fullName": "DoorDash, Inc.", "weight": 22.12, "chg": 0.62, "price": 169.16, "marcapB": 73.7}, {"code": "TTWO", "name": "TTWO", "fullName": "TTWO", "weight": 15.52, "chg": 1.33, "price": 240.78, "marcapB": 45.1}, {"code": "RBLX", "name": "RBLX", "fullName": "RBLX", "weight": 13.97, "chg": 2.36, "price": 58.03, "marcapB": 39.0}, {"code": "PINS", "name": "PINS", "fullName": "PINS", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}, {"code": "SNAP", "name": "SNAP", "fullName": "SNAP", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}, {"code": "EA", "name": "EA", "fullName": "EA", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}, {"code": "TTD", "name": "TTD", "fullName": "TTD", "weight": 4.06, "chg": 1.3, "price": 14.79, "marcapB": 7.0}], "marcapB": 7242.0}, {"sector": "금융 · 은행 · 결제", "weight": 1173.26, "stocks": [{"code": "BRK.B", "name": "BRK.B", "fullName": "BRK.B", "weight": 165.76, "chg": -0.83, "price": 572.42, "marcapB": 1209.5}, {"code": "JPM", "name": "JPM", "fullName": "JPM", "weight": 129.75, "chg": 3.0, "price": 326.61, "marcapB": 860.7}, {"code": "V", "name": "V", "fullName": "V", "weight": 122.3, "chg": 3.44, "price": 431.12, "marcapB": 792.9}, {"code": "MA", "name": "MA", "fullName": "MA", "weight": 97.19, "chg": 3.88, "price": 672.57, "marcapB": 576.2}, {"code": "BAC", "name": "BAC", "fullName": "Bank of America Corporation", "weight": 65.92, "chg": 0.91, "price": 49.0, "marcapB": 336.0}, {"code": "MS", "name": "MS", "fullName": "MS", "weight": 57.17, "chg": 4.33, "price": 176.1, "marcapB": 275.7}, {"code": "GS", "name": "GS", "fullName": "The Goldman Sachs Group, Inc.", "weight": 52.49, "chg": 2.23, "price": 849.02, "marcapB": 244.9}, {"code": "WFC", "name": "WFC", "fullName": "WFC", "weight": 52.45, "chg": 0.14, "price": 81.49, "marcapB": 244.6}, {"code": "AXP", "name": "AXP", "fullName": "American Express Company", "weight": 47.13, "chg": -0.42, "price": 314.51, "marcapB": 210.9}, {"code": "C", "name": "C", "fullName": "Citigroup Inc.", "weight": 44.9, "chg": 1.68, "price": 119.09, "marcapB": 197.1}, {"code": "BLK", "name": "BLK", "fullName": "BlackRock, Inc.", "weight": 42.07, "chg": 0.23, "price": 1166.45, "marcapB": 180.1}, {"code": "SCHW", "name": "SCHW", "fullName": "SCHW", "weight": 38.87, "chg": -0.34, "price": 93.5, "marcapB": 161.4}, {"code": "CB", "name": "CB", "fullName": "Chubb Limited", "weight": 35.59, "chg": -0.95, "price": 373.67, "marcapB": 142.8}, {"code": "BX", "name": "BX", "fullName": "Blackstone Inc.", "weight": 34.94, "chg": -0.75, "price": 120.8, "marcapB": 139.1}, {"code": "SPGI", "name": "SPGI", "fullName": "SPGI", "weight": 33.91, "chg": -0.34, "price": 460.46, "marcapB": 133.5}, {"code": "PGR", "name": "PGR", "fullName": "PGR", "weight": 33.43, "chg": -2.2, "price": 226.57, "marcapB": 130.9}, {"code": "CME", "name": "CME", "fullName": "CME Group Inc.", "weight": 30.29, "chg": 0.52, "price": 318.83, "marcapB": 114.1}, {"code": "ICE", "name": "ICE", "fullName": "Intercontinental Exchange, Inc.", "weight": 27.52, "chg": 0.34, "price": 178.76, "marcapB": 99.9}, {"code": "KKR", "name": "KKR", "fullName": "KKR", "weight": 24.69, "chg": -0.11, "price": 96.32, "marcapB": 85.9}, {"code": "PYPL", "name": "PYPL", "fullName": "PYPL", "weight": 16.61, "chg": 0.81, "price": 59.64, "marcapB": 49.5}, {"code": "COIN", "name": "COIN", "fullName": "Coinbase Global, Inc.", "weight": 11.3, "chg": 5.47, "price": 109.59, "marcapB": 29.0}, {"code": "MMC", "name": "MMC", "fullName": "MMC", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}], "marcapB": 6236.0}, {"sector": "전자상거래 · 전기차 · 소비재", "weight": 961.25, "stocks": [{"code": "AMZN", "name": "AMZN", "fullName": "Amazon.com, Inc.", "weight": 306.33, "chg": 4.29, "price": 263.12, "marcapB": 2838.2}, {"code": "TSLA", "name": "TSLA", "fullName": "TSLA", "weight": 209.8, "chg": 9.97, "price": 423.02, "marcapB": 1677.8}, {"code": "HD", "name": "HD", "fullName": "The Home Depot, Inc.", "weight": 68.51, "chg": 0.51, "price": 355.49, "marcapB": 354.5}, {"code": "MCD", "name": "MCD", "fullName": "MCD", "weight": 44.03, "chg": -2.37, "price": 271.82, "marcapB": 191.8}, {"code": "TJX", "name": "TJX", "fullName": "TJX", "weight": 36.87, "chg": -1.74, "price": 136.33, "marcapB": 150.0}, {"code": "LOW", "name": "LOW", "fullName": "LOW", "weight": 33.78, "chg": 0.01, "price": 236.7, "marcapB": 132.8}, {"code": "SBUX", "name": "SBUX", "fullName": "SBUX", "weight": 32.31, "chg": 0.19, "price": 109.47, "marcapB": 124.8}, {"code": "MAR", "name": "MAR", "fullName": "MAR", "weight": 29.52, "chg": 1.59, "price": 427.64, "marcapB": 110.1}, {"code": "HLT", "name": "HLT", "fullName": "Hilton Worldwide Holdings Inc.", "weight": 24.07, "chg": 1.06, "price": 372.75, "marcapB": 82.9}, {"code": "ORLY", "name": "ORLY", "fullName": "ORLY", "weight": 22.24, "chg": -2.06, "price": 92.65, "marcapB": 74.3}, {"code": "GM", "name": "GM", "fullName": "General Motors Company", "weight": 21.79, "chg": 1.41, "price": 85.62, "marcapB": 72.2}, {"code": "ROST", "name": "ROST", "fullName": "ROST", "weight": 20.92, "chg": -1.72, "price": 212.78, "marcapB": 68.3}, {"code": "NKE", "name": "NKE", "fullName": "NKE", "weight": 17.32, "chg": -2.51, "price": 35.36, "marcapB": 52.5}, {"code": "AZO", "name": "AZO", "fullName": "AutoZone, Inc.", "weight": 17.16, "chg": -1.39, "price": 3220.99, "marcapB": 51.8}, {"code": "F", "name": "F", "fullName": "Ford Motor Company", "weight": 16.53, "chg": 0.08, "price": 12.32, "marcapB": 49.2}, {"code": "CMG", "name": "CMG", "fullName": "Chipotle Mexican Grill, Inc.", "weight": 16.36, "chg": 3.01, "price": 38.34, "marcapB": 48.5}, {"code": "YUM", "name": "YUM", "fullName": "YUM", "weight": 15.2, "chg": -0.81, "price": 163.28, "marcapB": 43.8}, {"code": "DHI", "name": "DHI", "fullName": "D.R. Horton, Inc.", "weight": 14.15, "chg": -2.35, "price": 148.16, "marcapB": 39.6}, {"code": "LEN", "name": "LEN", "fullName": "LEN", "weight": 8.36, "chg": -2.46, "price": 80.26, "marcapB": 19.1}, {"code": "LULU", "name": "LULU", "fullName": "LULU", "weight": 6.0, "chg": 2.8, "price": 103.89, "marcapB": 12.0}], "marcapB": 6194.4}, {"sector": "헬스케어 · 제약 · 바이오", "weight": 1070.17, "stocks": [{"code": "LLY", "name": "LLY", "fullName": "LLY", "weight": 174.25, "chg": 0.78, "price": 1418.63, "marcapB": 1296.4}, {"code": "JNJ", "name": "JNJ", "fullName": "JNJ", "weight": 104.81, "chg": -2.44, "price": 269.73, "marcapB": 639.9}, {"code": "ABBV", "name": "ABBV", "fullName": "AbbVie Inc.", "weight": 88.19, "chg": -3.6, "price": 289.46, "marcapB": 503.5}, {"code": "MRK", "name": "MRK", "fullName": "MRK", "weight": 67.58, "chg": 2.53, "price": 145.15, "marcapB": 347.8}, {"code": "UNH", "name": "UNH", "fullName": "UNH", "weight": 62.8, "chg": 4.57, "price": 357.51, "marcapB": 314.1}, {"code": "AMGN", "name": "AMGN", "fullName": "Amgen Inc.", "weight": 53.64, "chg": 0.02, "price": 466.63, "marcapB": 252.4}, {"code": "TMO", "name": "TMO", "fullName": "TMO", "weight": 53.4, "chg": -1.59, "price": 676.96, "marcapB": 250.8}, {"code": "GILD", "name": "GILD", "fullName": "Gilead Sciences, Inc.", "weight": 47.99, "chg": -0.4, "price": 174.36, "marcapB": 216.3}, {"code": "ABT", "name": "ABT", "fullName": "Abbott Laboratories", "weight": 42.32, "chg": -1.3, "price": 104.85, "marcapB": 181.6}, {"code": "PFE", "name": "PFE", "fullName": "PFE", "weight": 38.83, "chg": -1.12, "price": 28.27, "marcapB": 161.1}, {"code": "DHR", "name": "DHR", "fullName": "Danaher Corporation", "weight": 38.31, "chg": -1.83, "price": 224.79, "marcapB": 158.1}, {"code": "ISRG", "name": "ISRG", "fullName": "Intuitive Surgical, Inc.", "weight": 35.88, "chg": -2.88, "price": 416.49, "marcapB": 144.4}, {"code": "VRTX", "name": "VRTX", "fullName": "VRTX", "weight": 33.59, "chg": 0.39, "price": 519.73, "marcapB": 131.8}, {"code": "BMY", "name": "BMY", "fullName": "Bristol-Myers Squibb Company", "weight": 32.54, "chg": -0.77, "price": 61.67, "marcapB": 126.1}, {"code": "SYK", "name": "SYK", "fullName": "SYK", "weight": 31.43, "chg": -3.43, "price": 315.59, "marcapB": 120.1}, {"code": "MDT", "name": "MDT", "fullName": "MDT", "weight": 31.24, "chg": -1.72, "price": 93.11, "marcapB": 119.1}, {"code": "CVS", "name": "CVS", "fullName": "CVS Health Corp.", "weight": 28.26, "chg": -1.88, "price": 81.0, "marcapB": 103.6}, {"code": "REGN", "name": "REGN", "fullName": "REGN", "weight": 27.77, "chg": 0.85, "price": 977.83, "marcapB": 101.1}, {"code": "ELV", "name": "ELV", "fullName": "Elevance Health Inc.", "weight": 23.74, "chg": -3.51, "price": 376.65, "marcapB": 81.4}, {"code": "CI", "name": "CI", "fullName": "Cigna Corporation", "weight": 21.41, "chg": -1.4, "price": 267.48, "marcapB": 70.5}, {"code": "BSX", "name": "BSX", "fullName": "Boston Scientific Corporation", "weight": 20.03, "chg": -1.07, "price": 44.32, "marcapB": 64.2}, {"code": "ZTS", "name": "ZTS", "fullName": "ZTS", "weight": 12.16, "chg": -2.84, "price": 79.04, "marcapB": 32.1}], "marcapB": 5416.6}, {"sector": "필수소비재 · 유통", "weight": 693.04, "stocks": [{"code": "WMT", "name": "WMT", "fullName": "WMT", "weight": 145.94, "chg": -3.16, "price": 128.13, "marcapB": 1013.5}, {"code": "COST", "name": "COST", "fullName": "Costco Wholesale Corporation", "weight": 84.86, "chg": -0.43, "price": 1086.98, "marcapB": 477.3}, {"code": "KO", "name": "KO", "fullName": "KO", "weight": 75.3, "chg": -2.48, "price": 95.19, "marcapB": 404.3}, {"code": "PG", "name": "PG", "fullName": "PG", "weight": 74.55, "chg": 0.35, "price": 173.07, "marcapB": 398.7}, {"code": "PM", "name": "PM", "fullName": "PM", "weight": 57.83, "chg": 0.27, "price": 184.44, "marcapB": 280.2}, {"code": "PEP", "name": "PEP", "fullName": "PEP", "weight": 44.14, "chg": -0.64, "price": 141.28, "marcapB": 192.5}, {"code": "MO", "name": "MO", "fullName": "MO", "weight": 32.5, "chg": -1.03, "price": 75.64, "marcapB": 125.8}, {"code": "MDLZ", "name": "MDLZ", "fullName": "MDLZ", "weight": 24.33, "chg": -0.67, "price": 66.51, "marcapB": 84.2}, {"code": "MNST", "name": "MNST", "fullName": "MNST", "weight": 24.11, "chg": 0.21, "price": 42.46, "marcapB": 83.1}, {"code": "TGT", "name": "TGT", "fullName": "TGT", "weight": 22.93, "chg": 0.17, "price": 171.28, "marcapB": 77.5}, {"code": "CL", "name": "CL", "fullName": "Colgate-Palmolive Company", "weight": 22.86, "chg": -1.6, "price": 97.12, "marcapB": 77.2}, {"code": "SYY", "name": "SYY", "fullName": "SYY", "weight": 14.17, "chg": -0.85, "price": 80.69, "marcapB": 39.7}, {"code": "KR", "name": "KR", "fullName": "KR", "weight": 14.02, "chg": -1.12, "price": 66.31, "marcapB": 39.2}, {"code": "KMB", "name": "KMB", "fullName": "KMB", "weight": 13.13, "chg": -0.33, "price": 107.44, "marcapB": 35.7}, {"code": "HSY", "name": "HSY", "fullName": "The Hershey Company", "weight": 13.02, "chg": -1.34, "price": 175.68, "marcapB": 35.3}, {"code": "KHC", "name": "KHC", "fullName": "KHC", "weight": 11.4, "chg": -2.13, "price": 24.81, "marcapB": 29.4}, {"code": "STZ", "name": "STZ", "fullName": "STZ", "weight": 9.95, "chg": 3.04, "price": 143.6, "marcapB": 24.3}, {"code": "GIS", "name": "GIS", "fullName": "General Mills, Inc.", "weight": 8.0, "chg": -2.3, "price": 33.6, "marcapB": 18.0}], "marcapB": 3435.8}, {"sector": "산업재 · 항공우주 · 방산", "weight": 692.54, "stocks": [{"code": "GE", "name": "GE", "fullName": "GE Aerospace", "weight": 67.63, "chg": 6.24, "price": 337.86, "marcapB": 348.2}, {"code": "RTX", "name": "RTX", "fullName": "RTX", "weight": 56.34, "chg": 3.84, "price": 202.83, "marcapB": 270.2}, {"code": "CAT", "name": "CAT", "fullName": "Caterpillar Inc.", "weight": 56.31, "chg": 9.46, "price": 591.79, "marcapB": 270.0}, {"code": "GEV", "name": "GEV", "fullName": "GE Vernova Inc.", "weight": 47.39, "chg": 3.41, "price": 802.72, "marcapB": 212.5}, {"code": "UNP", "name": "UNP", "fullName": "UNP", "weight": 42.03, "chg": 1.21, "price": 302.67, "marcapB": 179.9}, {"code": "DE", "name": "DE", "fullName": "Deere & Company", "weight": 41.4, "chg": -0.88, "price": 653.14, "marcapB": 176.1}, {"code": "LMT", "name": "LMT", "fullName": "LMT", "weight": 34.81, "chg": -1.87, "price": 599.25, "marcapB": 138.4}, {"code": "BA", "name": "BA", "fullName": "The Boeing Company", "weight": 34.65, "chg": 1.49, "price": 173.57, "marcapB": 137.5}, {"code": "ETN", "name": "ETN", "fullName": "Eaton Corporation plc", "weight": 34.46, "chg": 6.32, "price": 351.36, "marcapB": 136.5}, {"code": "PH", "name": "PH", "fullName": "PH", "weight": 31.58, "chg": 3.0, "price": 958.78, "marcapB": 120.9}, {"code": "GD", "name": "GD", "fullName": "General Dynamics Corporation", "weight": 27.45, "chg": 1.42, "price": 368.25, "marcapB": 99.5}, {"code": "WM", "name": "WM", "fullName": "WM", "weight": 26.8, "chg": -1.2, "price": 242.16, "marcapB": 96.3}, {"code": "CSX", "name": "CSX", "fullName": "CSX Corporation", "weight": 26.73, "chg": 1.52, "price": 52.04, "marcapB": 95.9}, {"code": "EMR", "name": "EMR", "fullName": "Emerson Electric Co.", "weight": 26.22, "chg": 4.6, "price": 170.2, "marcapB": 93.4}, {"code": "UPS", "name": "UPS", "fullName": "UPS", "weight": 24.85, "chg": 1.52, "price": 115.3, "marcapB": 86.7}, {"code": "ITW", "name": "ITW", "fullName": "Illinois Tool Works Inc.", "weight": 23.71, "chg": 0.27, "price": 285.71, "marcapB": 81.2}, {"code": "NOC", "name": "NOC", "fullName": "NOC", "weight": 23.21, "chg": -0.65, "price": 554.95, "marcapB": 78.8}, {"code": "FDX", "name": "FDX", "fullName": "FedEx Corporation", "weight": 22.5, "chg": 2.04, "price": 322.5, "marcapB": 75.5}, {"code": "NSC", "name": "NSC", "fullName": "NSC", "weight": 22.25, "chg": 1.25, "price": 331.01, "marcapB": 74.4}, {"code": "HON", "name": "HON", "fullName": "Honeywell International Inc.", "weight": 22.22, "chg": 2.49, "price": 233.86, "marcapB": 74.2}], "marcapB": 2846.1}, {"sector": "에너지 · 정유 · 천연가스", "weight": 462.14, "stocks": [{"code": "XOM", "name": "XOM", "fullName": "XOM", "weight": 107.32, "chg": 3.91, "price": 164.42, "marcapB": 661.3}, {"code": "CVX", "name": "CVX", "fullName": "Chevron Corporation", "weight": 76.98, "chg": 4.04, "price": 217.16, "marcapB": 416.8}, {"code": "COP", "name": "COP", "fullName": "ConocoPhillips", "weight": 39.59, "chg": 1.1, "price": 140.0, "marcapB": 165.5}, {"code": "MPC", "name": "MPC", "fullName": "MPC", "weight": 28.22, "chg": 2.21, "price": 379.86, "marcapB": 103.4}, {"code": "VLO", "name": "VLO", "fullName": "VLO", "weight": 27.15, "chg": 3.47, "price": 351.43, "marcapB": 98.0}, {"code": "PSX", "name": "PSX", "fullName": "PSX", "weight": 27.11, "chg": 2.0, "price": 250.83, "marcapB": 97.8}, {"code": "WMB", "name": "WMB", "fullName": "WMB", "weight": 25.13, "chg": 4.11, "price": 70.44, "marcapB": 88.1}, {"code": "EOG", "name": "EOG", "fullName": "EOG Resources, Inc.", "weight": 23.27, "chg": 0.75, "price": 152.65, "marcapB": 79.1}, {"code": "SLB", "name": "SLB", "fullName": "SLB", "weight": 22.0, "chg": 0.32, "price": 49.58, "marcapB": 73.2}, {"code": "KMI", "name": "KMI", "fullName": "KMI", "weight": 21.98, "chg": 2.63, "price": 32.82, "marcapB": 73.1}, {"code": "OXY", "name": "OXY", "fullName": "OXY", "weight": 18.11, "chg": 1.32, "price": 55.86, "marcapB": 55.9}, {"code": "BKR", "name": "BKR", "fullName": "Baker Hughes Company", "weight": 16.52, "chg": 3.4, "price": 49.52, "marcapB": 49.2}, {"code": "HAL", "name": "HAL", "fullName": "Halliburton Company", "weight": 10.8, "chg": 1.6, "price": 32.96, "marcapB": 27.3}, {"code": "OKE", "name": "OKE", "fullName": "ONEOK, Inc.", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}, {"code": "HES", "name": "HES", "fullName": "HES", "weight": 8.98, "chg": 0.45, "price": 120.0, "marcapB": 21.1}], "marcapB": 2030.8}, {"sector": "유틸리티 · 리츠 · 소재", "weight": 514.82, "stocks": [{"code": "LIN", "name": "LIN", "fullName": "LIN", "weight": 51.8, "chg": -1.24, "price": 523.75, "marcapB": 240.4}, {"code": "NEE", "name": "NEE", "fullName": "NEE", "weight": 42.02, "chg": 0.86, "price": 85.73, "marcapB": 179.8}, {"code": "WELL", "name": "WELL", "fullName": "WELL", "weight": 41.64, "chg": -1.37, "price": 241.99, "marcapB": 177.5}, {"code": "SCCO", "name": "SCCO", "fullName": "SCCO", "weight": 32.71, "chg": 2.08, "price": 148.78, "marcapB": 127.0}, {"code": "PLD", "name": "PLD", "fullName": "PLD", "weight": 31.74, "chg": 1.12, "price": 128.1, "marcapB": 121.8}, {"code": "NEM", "name": "NEM", "fullName": "NEM", "weight": 29.54, "chg": 0.48, "price": 106.07, "marcapB": 110.2}, {"code": "SO", "name": "SO", "fullName": "SO", "weight": 29.41, "chg": -0.34, "price": 94.08, "marcapB": 109.5}, {"code": "DUK", "name": "DUK", "fullName": "Duke Energy Corporation", "weight": 27.88, "chg": -0.34, "price": 130.44, "marcapB": 101.7}, {"code": "EQIX", "name": "EQIX", "fullName": "Equinix, Inc.", "weight": 27.54, "chg": 2.71, "price": 1009.92, "marcapB": 100.0}, {"code": "CEG", "name": "CEG", "fullName": "Constellation Energy Corporation", "weight": 25.35, "chg": 5.73, "price": 253.43, "marcapB": 89.1}, {"code": "ECL", "name": "ECL", "fullName": "Ecolab Inc.", "weight": 24.77, "chg": -0.65, "price": 307.72, "marcapB": 86.3}, {"code": "SHW", "name": "SHW", "fullName": "SHW", "weight": 24.7, "chg": -1.04, "price": 355.83, "marcapB": 86.0}, {"code": "AMT", "name": "AMT", "fullName": "American Tower Corporation", "weight": 24.39, "chg": -1.3, "price": 182.17, "marcapB": 84.5}, {"code": "FCX", "name": "FCX", "fullName": "Freeport-McMoRan Inc.", "weight": 22.47, "chg": 3.37, "price": 52.42, "marcapB": 75.4}, {"code": "APD", "name": "APD", "fullName": "Air Products and Chemicals, Inc.", "weight": 21.32, "chg": -1.08, "price": 314.77, "marcapB": 70.1}, {"code": "DLR", "name": "DLR", "fullName": "Digital Realty Trust, Inc.", "weight": 20.04, "chg": 3.57, "price": 169.93, "marcapB": 64.3}, {"code": "PSA", "name": "PSA", "fullName": "PSA", "weight": 19.38, "chg": -1.37, "price": 328.57, "marcapB": 61.4}, {"code": "O", "name": "O", "fullName": "O", "weight": 18.12, "chg": -1.41, "price": 58.78, "marcapB": 55.9}], "marcapB": 1940.8}];

    /**
     * 국가별 거래소 현지 시각(Intl.DateTimeFormat, 서머타임 자동 반영)을 계산하여
     * 실제 개장 중일 때만 '🟢 장중 · 실시간', 마감 후에는 '⚪ 장마감' / '🟡 프리마켓'으로 정확히 표시
     */
    function getTzParts(timeZone) {
        try {
            const fmt = new Intl.DateTimeFormat('en-US', {
                timeZone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });
            const parts = fmt.formatToParts(new Date());
            const map = {};
            parts.forEach(p => { map[p.type] = p.value; });
            const wd = map.weekday || 'Mon'; // Sun, Mon, Tue, Wed, Thu, Fri, Sat
            const hr = parseInt(map.hour || '0', 10) % 24;
            const mi = parseInt(map.minute || '0', 10);
            const ymd = (map.year && map.month && map.day) ? `${map.year}-${map.month}-${map.day}` : '';
            const isWeekend = (wd === 'Sat' || wd === 'Sun');
            return { wd, hr, mi, mins: hr * 60 + mi, ymd, isWeekend };
        } catch (e) {
            const now = new Date();
            const hr = now.getHours();
            const mi = now.getMinutes();
            const d = now.getDay();
            return { wd: 'Mon', hr, mi, mins: hr * 60 + mi, ymd: '', isWeekend: (d === 0 || d === 6) };
        }
    }

    // [v163 YR-01 / v165 P1-10] Official KRX & US Holidays + New-Year/CSAT Delayed Open (10:00 KST) Calendar
    const KRX_HOLIDAYS_2026_2027 = new Set([
        '2026-12-25', '2026-12-31',
        '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
        '2027-03-01', '2027-05-03', '2027-05-05', '2027-05-13', '2027-06-06', '2027-07-19',
        '2027-08-15', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16',
        '2027-10-03', '2027-10-04', '2027-10-09', '2027-10-11', '2027-12-25', '2027-12-27', '2027-12-31'
    ]);
    const KRX_DELAYED_OPEN_10AM = new Set(['2027-01-04', '2027-11-18']);
    const KRX_CSAT_CLOSE_1630 = new Set(['2027-11-18']);
    const US_HOLIDAYS_2026_2027 = new Set([
        '2026-12-25',
        '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
        '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'
    ]);
    // [v223 M01] Official NYSE/NASDAQ 13:00 ET (780m) early-close half-days
    const US_EARLY_CLOSE_1PM_2026_2027 = new Set([
        '2026-11-27', '2026-12-24', '2027-07-02', '2027-11-26'
    ]);

    // [v166 U-09a / v167 P2-10] Holiday-aware next-open / close countdown pill (CSAT 16:30 close + US DST offset + 60s refresh)
    function getTzUtcOffsetMin(tz, ymdStr) {
        try {
            const p = String(ymdStr || '').split('-').map(Number);
            if (p.length !== 3 || !p[0]) return 0;
            const probe = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
            const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(probe);
            const raw = (parts.find(x => x.type === 'timeZoneName') || {}).value || '';
            const m = raw.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
            if (!m) return 0;
            const sign = m[1] === '-' ? -1 : 1;
            return sign * (Number(m[2]) * 60 + Number(m[3] || 0));
        } catch (e) { return 0; }
    }

    function buildHolidayAwareCountdownText() {
        const fmtDur = (totalMins) => {
            const safe = Math.max(1, Math.round(totalMins));
            const d = Math.floor(safe / 1440);
            const h = Math.floor((safe % 1440) / 60);
            const m = safe % 60;
            if (d >= 1) return `${d}일 ${h}시간`;
            if (h >= 1) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
            return `${m}분`;
        };
        const shiftYmd = (ymd, addDays) => {
            const parts = String(ymd || '').split('-').map(Number);
            if (parts.length !== 3 || !parts[0]) return { ymd: '', dow: 1 };
            const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + addDays));
            const outYmd = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
            return { ymd: outYmd, dow: dt.getUTCDay() };
        };
        const calcOne = (tz, holidays, delayedSet, csatSet, defaultOpen, closeMin, earlyCloseSet, earlyCloseMin) => {
            const t = getTzParts(tz);
            if (!t.ymd) return '';
            const isHolToday = t.isWeekend || holidays.has(t.ymd);
            const todayOpen = (delayedSet && delayedSet.has(t.ymd)) ? 600 : defaultOpen;
            const todayClose = (earlyCloseSet && earlyCloseSet.has(t.ymd) && earlyCloseMin)
                ? earlyCloseMin
                : ((csatSet && csatSet.has(t.ymd)) ? 990 : closeMin);
            if (!isHolToday) {
                if (t.mins >= todayOpen && t.mins < todayClose) {
                    return `장중·마감 ${fmtDur(todayClose - t.mins)}`;
                }
                if (t.mins < todayOpen) {
                    return `개장 ${fmtDur(todayOpen - t.mins)}전`;
                }
            }
            const curOff = getTzUtcOffsetMin(tz, t.ymd);
            for (let d = 1; d <= 10; d++) {
                const nxt = shiftYmd(t.ymd, d);
                if (nxt.dow !== 0 && nxt.dow !== 6 && !holidays.has(nxt.ymd)) {
                    const nxtOpen = (delayedSet && delayedSet.has(nxt.ymd)) ? 600 : defaultOpen;
                    const nxtOff = getTzUtcOffsetMin(tz, nxt.ymd);
                    const dstDelta = curOff - nxtOff;
                    const diffMin = d * 1440 - t.mins + nxtOpen + dstDelta;
                    return `개장 ${fmtDur(diffMin)}전${nxtOpen === 600 ? '(10시)' : ''}`;
                }
            }
            return '휴장';
        };
        try {
            const kr = calcOne('Asia/Seoul', KRX_HOLIDAYS_2026_2027, KRX_DELAYED_OPEN_10AM, KRX_CSAT_CLOSE_1630, 540, 930, null, null);
            const us = calcOne('America/New_York', US_HOLIDAYS_2026_2027, null, null, 570, 960, US_EARLY_CLOSE_1PM_2026_2027, 780);
            if (!kr && !us) return '';
            return `⏱️ 🇰🇷 ${kr} · 🇺🇸 ${us}`;
        } catch (e) {
            return '';
        }
    }
    if (!window._mhCountdownTicker) {
        window._mhCountdownTicker = setInterval(() => {
            try {
                if (document.hidden || !isMainHomeVisible()) return;
                const el = document.getElementById('mh-session-countdown-pill');
                if (el) {
                    const txt = buildHolidayAwareCountdownText();
                    if (txt && el.textContent !== txt) el.textContent = txt;
                }
            } catch (e) {}
        }, 60000);
    }

    function getLiveMarketStatus(mktType, apiStatus) {
        // 주의: 과거 장중에 저장된 정적 스냅샷의 apiStatus='OPEN'이 장마감 이후까지 남아 '장중·실시간'으로 오표기되지 않도록
        //       항상 현지 거래소 실시간 시각을 1차 기준으로 판정하고, 공휴일/특별개장 캘린더 및 apiStatus==='CLOSE'를 반영합니다.
        // [v135 P1-17] 라이트 테마 WCAG AA 대비(>= 4.5:1) 색상 자동 분기
        const isLight = !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('light-theme'));
        const openColor = isLight ? '#047857' : '#34d399';
        const openDot = isLight ? '#059669' : '#10b981';
        const warnColor = isLight ? '#b45309' : '#fbbf24';
        const warnDot = isLight ? '#d97706' : '#f59e0b';
        const closedColor = isLight ? '#475569' : '#94a3b8';
        const closedDot = '#64748b';

        if (mktType === 'KR') {
            const t = getTzParts('Asia/Seoul');
            if (t.isWeekend || (t.ymd && KRX_HOLIDAYS_2026_2027.has(t.ymd))) {
                return { label: '장마감 (휴장일)', color: closedColor, dot: closedDot, isOpen: false };
            }
            const openMin = (t.ymd && KRX_DELAYED_OPEN_10AM.has(t.ymd)) ? 600 : 540; // 10:00 (개장식/수능일) or 09:00 KST
            const closeMin = (t.ymd && KRX_CSAT_CLOSE_1630.has(t.ymd)) ? 990 : 930; // 16:30 (수능일) or 15:30 KST
            if (t.mins >= openMin && t.mins <= closeMin) {
                if (apiStatus === 'CLOSE') {
                    return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
                }
                return { label: '장중 · 실시간', color: openColor, dot: openDot, isOpen: true };
            }
            if ((t.mins >= 480 && t.mins < openMin) || (t.mins > closeMin && t.mins <= 1080)) {
                return { label: openMin === 600 && t.mins >= 540 ? '개장 대기 (10:00 개장)' : '장마감 (시간외)', color: warnColor, dot: warnDot, isOpen: false };
            }
            return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
        }

        if (mktType === 'US') {
            // 미국 동부시간(America/New_York) 기준: 서머타임(EDT)과 동절기(EST)를 브라우저가 자동 변환 + NYSE/NASDAQ 공식 공휴일 및 13:00 ET 조기 폐장일 반영
            const t = getTzParts('America/New_York');
            if (t.ymd && US_HOLIDAYS_2026_2027.has(t.ymd)) return { label: '장마감 (휴장일)', color: closedColor, dot: closedDot, isOpen: false };
            if (t.isWeekend) return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
            const isEarlyClose = !!(t.ymd && US_EARLY_CLOSE_1PM_2026_2027.has(t.ymd));
            const usCloseMin = isEarlyClose ? 780 : 960; // 13:00 ET (조기폐장) or 16:00 ET
            if (t.mins >= 570 && t.mins < usCloseMin) {
                return { label: isEarlyClose ? '장중 · 조기폐장일(13시 ET)' : '장중 · 실시간', color: openColor, dot: openDot, isOpen: true };
            }
            if (t.mins >= 240 && t.mins < 570) { // 04:00 ~ 09:30 ET (한국시간 오후 17:00/18:00 ~ 22:30/23:30)
                return { label: '프리마켓', color: warnColor, dot: warnDot, isOpen: false };
            }
            if (t.mins >= usCloseMin && t.mins < 1200) { // 13:00/16:00 ~ 20:00 ET
                return { label: isEarlyClose ? '장마감 (조기폐장)' : '애프터마켓 · 정규장마감', color: closedColor, dot: closedDot, isOpen: false };
            }
            return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
        }

        if (mktType === 'EU') {
            // 유럽 중부시간(Europe/Berlin) 기준: 09:00 ~ 17:35 CET/CEST (한국시간 오후 16:00/17:00 ~ 새벽 00:35/01:35)
            const t = getTzParts('Europe/Berlin');
            if (t.isWeekend) return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
            if (t.mins >= 540 && t.mins <= 1055) {
                return { label: '장중 · 실시간', color: openColor, dot: openDot, isOpen: true };
            }
            return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
        }

        if (mktType === 'EU_FUT') {
            // 유럽 지수 선물(Eurex): 평일 01:15 ~ 22:00 CET (한국시간 09:15 ~ 익일 06:00)
            const t = getTzParts('Europe/Berlin');
            if (t.isWeekend) return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
            if (t.mins >= 75 && t.mins <= 1320) {
                return { label: '선물 실시간', color: openColor, dot: openDot, isOpen: true };
            }
            return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
        }

        if (mktType === 'JP') {
            const t = getTzParts('Asia/Tokyo');
            if (t.isWeekend) return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
            if (t.mins >= 690 && t.mins < 750) { // 도쿄거래소 점심 휴장 11:30 ~ 12:30 JST
                return { label: '점심 휴장', color: warnColor, dot: warnDot, isOpen: false };
            }
            if (t.mins >= 540 && t.mins <= 930) {
                return { label: '장중 · 실시간', color: openColor, dot: openDot, isOpen: true };
            }
            return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
        }

        if (mktType === 'TW') {
            const t = getTzParts('Asia/Seoul'); // 대만 09:00~13:30 CST = 한국 10:00~14:30 KST
            if (t.isWeekend) return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
            if (t.mins >= 600 && t.mins <= 870) {
                return { label: '장중 · 실시간', color: openColor, dot: openDot, isOpen: true };
            }
            return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
        }

        if (mktType === 'FX24') {
            const t = getTzParts('America/New_York');
            if (t.wd === 'Sat' || (t.wd === 'Fri' && t.mins >= 1020) || (t.wd === 'Sun' && t.mins < 1020)) {
                return { label: '주말 마감', color: closedColor, dot: closedDot, isOpen: false };
            }
            return { label: '24H 실시간', color: openColor, dot: openDot, isOpen: true };
        }

        return { label: '장마감', color: closedColor, dot: closedDot, isOpen: false };
    }

    // [v176 D-17] Share official KRX/US holiday & delayed-open session state with Chart Scanner
    window.dajavataGetMarketSessionStatus = function (mktType) {
        const res = getLiveMarketStatus(mktType);
        if (mktType === 'KR') {
            const t = getTzParts('Asia/Seoul');
            const isHol = !!(t.isWeekend || (t.ymd && KRX_HOLIDAYS_2026_2027.has(t.ymd)));
            return { ...res, isHoliday: isHol, ymd: t.ymd, delayedOpen10am: !!(t.ymd && KRX_DELAYED_OPEN_10AM.has(t.ymd)) };
        }
        if (mktType === 'US') {
            const t = getTzParts('America/New_York');
            const isHol = !!(t.isWeekend || (t.ymd && US_HOLIDAYS_2026_2027.has(t.ymd)));
            return { ...res, isHoliday: isHol, ymd: t.ymd };
        }
        return res;
    };

    function renderStatusBadgeHtml(mktType, apiStatus, compact = false) {
        const st = getLiveMarketStatus(mktType, apiStatus);
        const dotSize = compact ? 5 : 6;
        const fontSize = compact ? '10px' : '11px';
        const stateCls = st.isOpen ? 'is-open' : (st.dot === '#f59e0b' || st.dot === '#d97706' ? 'is-warn' : 'is-closed');
        return `
            <span class="mh-mkt-status-badge ${stateCls}" style="display:inline-flex; align-items:center; gap:4px; font-size:${fontSize}; font-weight:700; color:${st.color}; margin-left:2px;">
                <span style="width:${dotSize}px; height:${dotSize}px; border-radius:50%; background:${st.dot}; ${st.isOpen ? 'box-shadow:0 0 6px ' + st.dot + ';' : ''}"></span>
                <span>${esc(st.label)}</span>
            </span>
        `;
    }

    function getHeatmapColor(chg) {
        const v = Number(chg) || 0;
        if (v === 0) return '#2c3242';
        // [v178 B-26] Respect Global Color Flip (Green Up / Red Down) on Home Treemap tiles
        const isGlobal = !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('global-colors-theme'));
        if (isGlobal) {
            if (v >= 3.5) return '#059669';
            if (v >= 2.0) return '#0d9488';
            if (v >= 1.0) return '#0f766e';
            if (v >= 0.25) return '#115e59';
            if (v > 0.0) return '#134e4a';
            if (v <= -3.5) return '#dc2626';
            if (v <= -2.0) return '#b91c1c';
            if (v <= -1.0) return '#991b1b';
            if (v <= -0.25) return '#7f1d1d';
            return '#5c1f24';
        }
        if (v >= 3.5) return '#e92928';
        if (v >= 2.0) return '#d82b2b';
        if (v >= 1.0) return '#bd292a';
        if (v >= 0.25) return '#91292d';
        if (v > 0.0) return '#662831';
        if (v <= -3.5) return '#1565c0';
        if (v <= -2.0) return '#1859aa';
        if (v <= -1.0) return '#1d4c91';
        if (v <= -0.25) return '#223e73';
        return '#263457';
    }

    function computePixelTreemap(items, xPx, yPx, wPx, hPx) {
        const valid = (items || []).filter(it => (Number(it.weight) || 0) > 0);
        if (valid.length === 0) return [];
        if (valid.length === 1) {
            return [{ ...valid[0], xPx, yPx, wPx, hPx }];
        }
        const total = valid.reduce((s, it) => s + Number(it.weight), 0);
        let acc = 0;
        let splitIdx = 0;
        for (let i = 0; i < valid.length - 1; i++) {
            acc += Number(valid[i].weight);
            splitIdx = i + 1;
            if (acc >= total * 0.5) break;
        }
        const leftSum = valid.slice(0, splitIdx).reduce((s, it) => s + Number(it.weight), 0);
        const ratio = total > 0 ? (leftSum / total) : 0.5;

        if (wPx >= hPx) {
            const w1 = wPx * ratio;
            return [
                ...computePixelTreemap(valid.slice(0, splitIdx), xPx, yPx, w1, hPx),
                ...computePixelTreemap(valid.slice(splitIdx), xPx + w1, yPx, wPx - w1, hPx)
            ];
        } else {
            const h1 = hPx * ratio;
            return [
                ...computePixelTreemap(valid.slice(0, splitIdx), xPx, yPx, wPx, h1),
                ...computePixelTreemap(valid.slice(splitIdx), xPx, yPx + h1, wPx, hPx - h1)
            ];
        }
    }

    function formatKstHm(sec) {
        const d = new Date(Number(sec) * 1000);
        if (!Number.isFinite(d.getTime())) return '';
        try {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Asia/Seoul',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
            }).formatToParts(d);
            const h = (parts.find(p => p.type === 'hour')?.value || '00').replace(/^24$/, '00');
            const m = parts.find(p => p.type === 'minute')?.value || '00';
            return `${h}:${m}`;
        } catch (e) {
            const k = new Date(d.getTime() + 9 * 3600000);
            return `${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
        }
    }

    function buildSessionKstTicks(sessionStart, sessionEnd, fallbackTicks) {
        const s0 = Number(sessionStart);
        const s1 = Number(sessionEnd);
        if (Number.isFinite(s0) && Number.isFinite(s1) && s1 > s0 + 1800) {
            const span = s1 - s0;
            return [0, 1 / 3, 2 / 3, 1].map(f => formatKstHm(Math.round((s0 + span * f) / 60) * 60));
        }
        return Array.isArray(fallbackTicks) ? fallbackTicks : [];
    }

    function buildIndexSparklineSvg(series, isUp, seriesTs, sessionStart, sessionEnd) {
        const pts = (Array.isArray(series) && series.length >= 2) ? series : [100, 101, 102];
        const s0 = Number(sessionStart);
        const s1 = Number(sessionEnd);
        const hasSessionTs = Array.isArray(seriesTs) && seriesTs.length === pts.length
            && Number.isFinite(s0) && Number.isFinite(s1) && s1 > s0;
        const minV = Math.min(...pts);
        const maxV = Math.max(...pts);
        const span = Math.max(0.0001, maxV - minV);
        const W = 200;
        const H = 52;
        const xyPts = pts.map((v, i) => {
            const frac = hasSessionTs
                ? Math.max(0, Math.min(1, (Number(seriesTs[i]) - s0) / (s1 - s0)))
                : (i / (pts.length - 1));
            const px = Math.round(frac * (W - 4)) + 2;
            const py = Math.round(H - 6 - ((v - minV) / span) * (H - 14));
            return { px, py, frac };
        });
        const coords = xyPts.map(p => `${p.px},${p.py}`);
        const firstPx = xyPts[0].px;
        const lastP = xyPts[xyPts.length - 1];
        const isGlSpark = document.body.classList.contains('global-colors-theme');
        const strokeColor = isUp ? (isGlSpark ? '#10b981' : '#f43f5e') : (isGlSpark ? '#ef4444' : '#3b82f6');
        const gradId = 'idxGrad_' + Math.random().toString(36).slice(2, 8);
        const areaPath = `M ${firstPx},${H} L ${coords.join(' L ')} L ${lastP.px},${H} Z`;
        const linePath = `M ${coords.join(' L ')}`;
        const showLiveTip = hasSessionTs && lastP.frac < 0.96;

        return `
            <svg viewBox="0 0 ${W} ${H}" width="100%" height="52" preserveAspectRatio="none" style="display:block;">
                <defs>
                    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.32"/>
                        <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.02"/>
                    </linearGradient>
                </defs>
                <line x1="0" y1="${Math.round(H / 2)}" x2="${W}" y2="${Math.round(H / 2)}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="2 2"/>
                ${showLiveTip ? `<line x1="${lastP.px}" y1="4" x2="${lastP.px}" y2="${H}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="2 2"/>` : ''}
                <path d="${areaPath}" fill="url(#${gradId})"/>
                <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                ${showLiveTip ? `<circle cx="${lastP.px}" cy="${lastP.py}" r="3" fill="${strokeColor}" stroke="#ffffff" stroke-width="1.2"/>` : ''}
            </svg>
        `;
    }

    function renderFeaturedIndexCard(item) {
        const isUp = Number(item.chgPct) >= 0;
        const signSym = isUp ? '▲' : '▼';
        const signPlus = isUp ? '+' : '';
        const series = item.series || [item.price * 0.99, item.price];
        const maxY = Math.max(...series);
        const minY = Math.min(...series);
        const midY = (maxY + minY) / 2;
        const fmtN = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const parseDisp = (v) => {
            if (v === null || v === undefined || v === '') return NaN;
            const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
            return Number.isFinite(n) ? n : NaN;
        };
        const pNum = Number(item.price);
        let dispHighNum = parseDisp(item.high);
        let dispLowNum = parseDisp(item.low);
        if (Number.isFinite(dispHighNum) && dispHighNum > 0 && Number.isFinite(dispLowNum) && dispLowNum > 0 && dispLowNum > dispHighNum) {
            const t = dispHighNum; dispHighNum = dispLowNum; dispLowNum = t;
        }
        if (Number.isFinite(pNum) && pNum > 0) {
            if (Number.isFinite(dispHighNum) && dispHighNum > 0 && pNum > dispHighNum) dispHighNum = pNum;
            if (Number.isFinite(dispLowNum) && dispLowNum > 0 && pNum < dispLowNum) dispLowNum = pNum;
        }
        const dispHigh = (Number.isFinite(dispHighNum) && dispHighNum > 0) ? fmtN(dispHighNum) : item.high;
        const dispLow = (Number.isFinite(dispLowNum) && dispLowNum > 0) ? fmtN(dispLowNum) : item.low;

        const isSpotProxy = !!item.isSpotProxy;
        const effectiveMktType = isSpotProxy ? 'EU' : item.mktType;
        const spotProxyBadge = isSpotProxy
            ? `<span style="display:inline-flex; align-items:center; gap:3px; padding:1px 6px; border-radius:4px; font-size:10px; font-weight:700; background:rgba(245,158,11,0.16); border:1px solid rgba(245,158,11,0.45); color:#fbbf24;" title="실시간 유럽 선물 호가 미수신으로 기초 현물 지수(${esc(item.spotRefName || item.id.replace(/F$/, ''))})를 참조 표시합니다">현물 지수 참조(선물 미수신)</span>`
            : '';

        const idxDrillAttr = (item.id && ({ KOSPI: '069500', KOSDAQ: '229200', NASDAQ: 'QQQ', SP500: 'SPY', SOX: 'SOXX' }[item.id]))
            ? ` data-mh-drill-chart="${({ KOSPI: '069500', KOSDAQ: '229200', NASDAQ: 'QQQ', SP500: 'SPY', SOX: 'SOXX' }[item.id])}" data-mh-drill-name="${esc(item.name)}" title="클릭하여 대표 ETF(${({ KOSPI: '069500', KOSDAQ: '229200', NASDAQ: 'QQQ', SP500: 'SPY', SOX: 'SOXX' }[item.id])}) AI 차트 열기"`
            : '';

        return `
            <div class="mh-idx-card" data-spot-proxy="${isSpotProxy ? '1' : '0'}"${idxDrillAttr}>
                <div>
                    <div class="mh-idx-name-row" style="justify-content:space-between; flex-wrap:wrap; gap:4px;">
                        <div style="display:inline-flex; align-items:center; gap:5px;">
                            <span>${item.flag}</span>
                            <span>${esc(item.name)}</span>
                        </div>
                        <div style="display:inline-flex; align-items:center; gap:4px; flex-wrap:wrap;">
                            ${spotProxyBadge}
                            ${renderStatusBadgeHtml(effectiveMktType, item.apiStatus, false)}
                        </div>
                    </div>
                    <div class="mh-idx-val-row" style="margin-top:3px;">
                        <span class="mh-idx-price">${fmtN(item.price)}</span>
                        <span class="mh-idx-chg ${isUp ? 'up' : 'down'}">${signSym} ${fmtN(Math.abs(item.chg))}(${signPlus}${Number(item.chgPct).toFixed(2)}%)</span>
                    </div>
                </div>

                <div class="mh-idx-chart-row">
                    <div class="mh-idx-svg-wrap" data-uplot-series="${series.map(v => Number(v).toFixed(2)).join(',')}" data-uplot-ts="${(Array.isArray(item.seriesTs) && item.seriesTs.length === series.length) ? item.seriesTs.join(',') : ''}" data-uplot-sstart="${Number.isFinite(Number(item.sessionStart)) ? Number(item.sessionStart) : ''}" data-uplot-send="${Number.isFinite(Number(item.sessionEnd)) ? Number(item.sessionEnd) : ''}" data-uplot-up="${isUp ? '1' : '0'}" data-uplot-name="${esc(item.name)}">
                        ${buildIndexSparklineSvg(series, isUp, item.seriesTs, item.sessionStart, item.sessionEnd)}
                        <div class="mh-idx-time-ticks">
                            ${buildSessionKstTicks(item.sessionStart, item.sessionEnd, item.ticks).map(t => `<span>${esc(t)}</span>`).join('')}
                        </div>
                    </div>
                    <div class="mh-idx-yaxis">
                        <span>${fmtN(maxY)}</span>
                        <span>${fmtN(midY)}</span>
                        <span>${fmtN(minY)}</span>
                    </div>
                </div>

                <div class="mh-idx-meta-table">
                    <div class="mh-idx-meta-col">
                        <div class="mh-idx-meta-line"><span>52주 기준</span><span></span></div>
                        <div class="mh-idx-meta-line"><span>최고</span><b>${esc(item.high52)}</b></div>
                        <div class="mh-idx-meta-line"><span>최저</span><b>${esc(item.low52)}</b></div>
                    </div>
                    <div class="mh-idx-meta-col">
                        <div class="mh-idx-meta-line"><span>전일</span><b>${esc(item.prev)}</b></div>
                        <div class="mh-idx-meta-line"><span>고가</span><b class="up">${esc(dispHigh)}</b></div>
                        <div class="mh-idx-meta-line"><span>저가</span><b class="${isUp ? 'up' : 'down'}">${esc(dispLow)}</b></div>
                    </div>
                </div>
            </div>
        `;
    }

    function parseSnapshotEpochMs(tsStr) {
        if (!tsStr) return NaN;
        const raw = String(tsStr).trim();
        if (!raw) return NaN;
        const iso = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(raw)
            ? raw.replace(' ', 'T') + '+09:00'
            : raw;
        const ms = Date.parse(iso);
        return Number.isFinite(ms) ? ms : NaN;
    }

    // 백엔드에서 받아온 28대 글로벌 실시간 지수(indices)를 INDEX_GROUPS의 모든 대형/미니 카드에 반영
    function applyLiveIndicesToGroups(idxMap, opts = {}) {
        if (!idxMap || typeof idxMap !== 'object') return false;
        const forceOverwrite = !!(opts && opts.force);
        const incomingUpdatedMs = (opts && Number.isFinite(Number(opts.updatedMs))) ? Number(opts.updatedMs) : NaN;
        const fmtN = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const parseIdxNum = (v) => {
            if (v === null || v === undefined || v === '') return NaN;
            const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
            return Number.isFinite(n) ? n : NaN;
        };
        let changed = false;

        const patchFeatured = (item) => {
            if (!item || !item.id) return;
            const hasDirectKey = !!(idxMap[item.id] && Number(idxMap[item.id].price) > 0);
            const isFuturesSlot = item.id.endsWith('F');
            const baseId = (isFuturesSlot && !hasDirectKey) ? item.id.slice(0, -1) : item.id;
            const live = hasDirectKey ? idxMap[item.id] : idxMap[baseId];
            if (!live || !live.price) return;
            const price = Number(live.price);
            if (!Number.isFinite(price) || price <= 0) return;
            const hasLiveTs = Array.isArray(live.seriesTs) && Array.isArray(live.series) && live.seriesTs.length === live.series.length;
            const curLastTs = (Array.isArray(item.seriesTs) && item.seriesTs.length > 0)
                ? Number(item.seriesTs[item.seriesTs.length - 1])
                : 0;
            const liveLastTs = (hasLiveTs && live.seriesTs.length > 0)
                ? Number(live.seriesTs[live.seriesTs.length - 1])
                : 0;
            // [v240.1] Monotonic freshness guard: never let a late stale static snapshot roll back a newer intraday curve
            if (!forceOverwrite) {
                if (Number.isFinite(curLastTs) && curLastTs > 0) {
                    if (!Number.isFinite(liveLastTs) || liveLastTs <= 0 || liveLastTs < curLastTs) return;
                    if (liveLastTs === curLastTs && Array.isArray(item.series) && Array.isArray(live.series) && live.series.length < item.series.length) return;
                }
                if (Number.isFinite(item._lastUpdatedMs) && item._lastUpdatedMs > 0 && Number.isFinite(incomingUpdatedMs) && incomingUpdatedMs < item._lastUpdatedMs) {
                    return;
                }
            }
            // [P0-09] 선물 실측 키(STOXX50F/DAXF 등) 부재 시 현물 참조임을 명시 (선물 실측 위장 금지)
            if (isFuturesSlot && !hasDirectKey) {
                item.isSpotProxy = true;
                item.spotRefName = baseId;
            } else {
                item.isSpotProxy = false;
                item.spotRefName = '';
            }
            item.price = price;
            item.chg = Number(live.chg || 0);
            item.chgPct = Number(live.chgPct || 0);
            if (live.prev) item.prev = fmtN(live.prev);

            let high = live.high ? Number(live.high) : parseIdxNum(item.high);
            let low = live.low ? Number(live.low) : parseIdxNum(item.low);
            if (Number.isFinite(high) && high > 0 && Number.isFinite(low) && low > 0 && low > high) {
                const t = high; high = low; low = t;
            }
            if (Number.isFinite(high) && high > 0 && price > high) high = price;
            if (Number.isFinite(low) && low > 0 && price < low) low = price;
            if (Number.isFinite(high) && high > 0) item.high = fmtN(high);
            if (Number.isFinite(low) && low > 0) item.low = fmtN(low);

            if (live.high52) item.high52 = fmtN(live.high52);
            if (live.low52) item.low52 = fmtN(live.low52);
            // [v227/v228/v229 P2-1] Preserve rich curve & sync real session timestamps/bounds without stale metadata skew
            const liveS0 = Number(live.sessionStart);
            const liveS1 = Number(live.sessionEnd);
            const hasLiveBounds = Number.isFinite(liveS0) && liveS0 > 0 && Number.isFinite(liveS1) && liveS1 > liveS0;
            if (Array.isArray(live.series) && live.series.length >= 2) {
                if (live.series.length >= 3 || (hasLiveTs && hasLiveBounds)) {
                    item.series = live.series;
                    item.seriesTs = hasLiveTs ? live.seriesTs : null;
                    item.sessionStart = hasLiveBounds ? liveS0 : null;
                    item.sessionEnd = hasLiveBounds ? liveS1 : null;
                } else if (Array.isArray(item.series) && item.series.length >= 4) {
                    item.series = item.series.slice(-11).concat([price]);
                    item.seriesTs = null;
                    item.sessionStart = null;
                    item.sessionEnd = null;
                } else {
                    item.series = live.series;
                    item.seriesTs = null;
                    item.sessionStart = null;
                    item.sessionEnd = null;
                }
            }
            if (live.marketStatus) item.apiStatus = live.marketStatus;
            if (Number.isFinite(incomingUpdatedMs) && incomingUpdatedMs > 0) {
                item._lastUpdatedMs = Math.max(Number(item._lastUpdatedMs || 0), incomingUpdatedMs);
            }
            changed = true;
        };

        const patchMini = (p) => {
            if (!p || !p.id) return;
            const live = idxMap[p.id];
            if (!live || !live.price) return;
            if (!forceOverwrite && Number.isFinite(p._lastUpdatedMs) && p._lastUpdatedMs > 0 && Number.isFinite(incomingUpdatedMs) && incomingUpdatedMs < p._lastUpdatedMs) {
                return;
            }
            const pref = p.prefix || '';
            const suff = p.suffix || '';
            const isUp = Number(live.chg) >= 0;
            const sym = isUp ? '▲' : '▼';
            const plus = isUp ? '+' : '';
            p.price = `${pref}${fmtN(live.price)}${suff}`;
            p.chgText = `${sym} ${fmtN(Math.abs(live.chg))}(${plus}${Number(live.chgPct).toFixed(2)}%)`;
            p.up = isUp;
            if (live.high52) p.sub = `52주 최고 ${pref}${fmtN(live.high52)}${suff}`;
            if (live.marketStatus) p.apiStatus = live.marketStatus;
            if (Number.isFinite(incomingUpdatedMs) && incomingUpdatedMs > 0) {
                p._lastUpdatedMs = Math.max(Number(p._lastUpdatedMs || 0), incomingUpdatedMs);
            }
            changed = true;
        };

        ['GLOBAL', 'EUROPE'].forEach(gKey => {
            const grp = INDEX_GROUPS[gKey];
            if (!grp) return;
            (grp.featured || []).forEach(patchFeatured);
            if (grp.bottomLeft) patchFeatured(grp.bottomLeft);
            (grp.pairs || []).forEach(pairArr => pairArr.forEach(patchMini));
        });
        return changed;
    }

    // 실시간 시세 동기화 (구버전 all_stocks.json이 최신 실시간 데이터를 덮어쓰지 못하도록 _liveLocked 보호)
    function syncMainHomeLivePrices(forceFetch = false) {
        // 0. 통합 시세 버스(DajavataLiveQuotes)에 이미 확보된 스캐너·타탭 실시간 시세 즉시 선반영
        if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function') {
            applyBusQuotesToSectorTrees(window.DajavataLiveQuotes.getAllQuotes());
        }
        // 1. window.allStocks 에도 히트맵의 최신 내장 시세를 역동기화하여 브리핑 모달과 100% 일치 보장
        if (Array.isArray(window.allStocks) && window.allStocks.length > 50) {
            const smap = new Map();
            window.allStocks.forEach(s => { if (s && s.code) smap.set(String(s.code), s); });
            KR_SECTOR_TREE.forEach(sec => {
                sec.stocks.forEach(st => {
                    const found = smap.get(st.code);
                    if (found) {
                        if (st._liveLocked) {
                            found.current_price = st.price;
                            found.day1 = st.chg;
                        } else if (found.current_price > 0 && found.day1 != null) {
                            st.price = found.current_price;
                            st.chg = Number(found.day1);
                        }
                        if (found.marcap > 0) {
                            const eok = Math.round(found.marcap / 1e8);
                            st.marcapEok = eok;
                            st.weight = Number(Math.pow(Math.max(eok, 300), 0.72).toFixed(2));
                        }
                    }
                });
            });
        }

        // 2. quant_hub_cache.json의 market_view.us가 있으면 US_SECTOR_TREE 시세 + 실시간 시가총액 반영
        if (homeState.quantCache && homeState.quantCache.market_view && Array.isArray(homeState.quantCache.market_view.us)) {
            const umap = new Map();
            homeState.quantCache.market_view.us.forEach(u => {
                if (u && u.ticker) umap.set(String(u.ticker).toUpperCase(), u);
            });
            US_SECTOR_TREE.forEach(sec => {
                sec.stocks.forEach(st => {
                    const found = umap.get(st.code) || umap.get(String(st.code || '').replace('.', '-'));
                    if (found) {
                        if (!st._liveLocked) {
                            if (found.price > 0) st.price = Number(found.price);
                            if (found.chg !== null && found.chg !== undefined && !isNaN(Number(found.chg))) {
                                st.chg = Number(found.chg);
                            }
                        }
                        if (found.marketCap && Number(found.marketCap) > 0) {
                            const capB = Number(found.marketCap) / 1e9;
                            st.marcapB = Number(capB.toFixed(1));
                            st.weight = Number(Math.pow(Math.max(capB, 5), 0.72).toFixed(2));
                        }
                    }
                });
            });
        }

        const applySnapshotPayload = (data, isLiveBackend = false, opts = {}) => {
            if (!data || !data.ok) return false;
            const isWarmingPayload = data.warming === true;
            // [v243 Z14] Never allow manual force flag to bypass monotonicity when Render returns a stale warming seed
            const forceApply = !!(opts && opts.force) && !isWarmingPayload;
            const incomingMs = parseSnapshotEpochMs(data.updated_at);
            const currentMs = parseSnapshotEpochMs(homeState.indicesUpdatedAt);
            // [v240.1] Race-condition shield: never let a late static/stale snapshot clobber newer live indices or themes
            if (!forceApply && !isLiveBackend) {
                if (homeState._indicesLiveLocked) return false;
                if (Number.isFinite(incomingMs) && Number.isFinite(currentMs) && incomingMs < currentMs) {
                    return false;
                }
            }
            let updated = false;
            if (data.stocks && Object.keys(data.stocks).length > 10) {
                const rmap = data.stocks;
                KR_SECTOR_TREE.forEach(sec => {
                    sec.stocks.forEach(st => {
                        if (st._liveLocked && !isLiveBackend) return;
                        const info = rmap[st.code];
                        if (info) {
                            if (info.price > 0) st.price = info.price;
                            if (info.chg !== null && info.chg !== undefined) {
                                st.chg = Number(info.chg);
                                if (isLiveBackend) st._liveLocked = true;
                                updated = true;
                            }
                            if (Number(info.marcap_eok) > 0) {
                                const eok = Math.round(Number(info.marcap_eok));
                                st.marcapEok = eok;
                                st.weight = Number(Math.pow(Math.max(eok, 300), 0.72).toFixed(2));
                            }
                        }
                    });
                });
            }
            if (data.indices && applyLiveIndicesToGroups(data.indices, { force: forceApply || (isLiveBackend && !isWarmingPayload), updatedMs: incomingMs })) {
                updated = true;
            }
            if (isLiveBackend && !isWarmingPayload && data.indices && Object.keys(data.indices).length > 0) {
                homeState._indicesLiveLocked = true;
            }
            // [v138 U-02] Broadcast live USD/KRW FX snapshot globally so TraderRoom / Pro / Suite never fall back to 1,380원
            if (data.indices && data.indices.USDKRW && Number(data.indices.USDKRW.price) >= 900) {
                const prevFxCache = window._dajavataMarketIndicesCache;
                const prevIsLive = !!(prevFxCache && prevFxCache._isLive);
                const prevFxMs = parseSnapshotEpochMs(prevFxCache && prevFxCache.updated_at);
                const isNewerFx = !Number.isFinite(prevFxMs) || !Number.isFinite(incomingMs) || incomingMs >= prevFxMs;
                if ((isLiveBackend && !isWarmingPayload) || (!prevIsLive && isNewerFx)) {
                    window._dajavataMarketIndicesCache = {
                        ...(prevFxCache || {}),
                        indices: { ...((prevFxCache && prevFxCache.indices) || {}), ...data.indices },
                        updated_at: data.updated_at || (prevFxCache && prevFxCache.updated_at) || '',
                        _isLive: !!(isLiveBackend && !isWarmingPayload)
                    };
                    try {
                        window.dispatchEvent(new CustomEvent('dajavata:fx-updated', {
                            detail: { rate: Number(data.indices.USDKRW.price), updatedAt: data.updated_at || '', isLive: !!(isLiveBackend && !isWarmingPayload) }
                        }));
                    } catch (e) {}
                }
            }
            if (Array.isArray(data.topThemes) && data.topThemes.length >= 2 && (isLiveBackend || !homeState._indicesLiveLocked)) {
                homeState.liveTopThemes = data.topThemes.slice(0, 4);
                updated = true;
            }
            const isNewerUpdatedAt = !homeState.indicesUpdatedAt
                || (Number.isFinite(incomingMs) && Number.isFinite(currentMs) ? incomingMs >= currentMs : String(data.updated_at) >= String(homeState.indicesUpdatedAt));
            if (data.updated_at && isNewerUpdatedAt) {
                homeState.indicesUpdatedAt = String(data.updated_at);
                if (isLiveBackend && !isWarmingPayload) {
                    window._mainHomeLiveUpdatedAt = String(data.updated_at);
                    if (typeof window.updateDajavataHeaderBadge === 'function') {
                        window.updateDajavataHeaderBadge();
                    }
                }
            }
            return updated;
        };

        // 2-B. 초고속 정적 스냅샷 캐시 Same-Origin Fresh-First (동일 출처 우선 -> 오래됐거나 실패 시에만 GitHub Raw 폴백)
        if (!homeState.staticIndicesLoaded || forceFetch) {
            homeState.staticIndicesLoaded = true;
            const cbIdx = Math.floor(Date.now() / 60000);
            const isLocalHost = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
            const isSnapFresh = (snap) => {
                if (!snap || !snap.indices || !snap.updated_at) return false;
                const ts = parseSnapshotEpochMs(snap.updated_at);
                return Number.isFinite(ts) && (Date.now() - ts) < (90 * 60 * 1000);
            };
            const localFetchP = (!forceFetch && window._dajavataMarketIndicesPromise)
                ? window._dajavataMarketIndicesPromise
                : fetch(`data/market_indices_cache.json?t=${cbIdx}`, { cache: 'no-cache' })
                    .then(r => r.ok ? r.json() : null)
                    .catch(() => null);
            if (!forceFetch && !window._dajavataMarketIndicesPromise) window._dajavataMarketIndicesPromise = localFetchP;
            localFetchP
                .then(async (localSnap) => {
                    if (localSnap && localSnap.indices) {
                        const prevGlobalIdx = window._dajavataMarketIndicesCache;
                        const prevMs = parseSnapshotEpochMs(prevGlobalIdx && prevGlobalIdx.updated_at);
                        const locMs = parseSnapshotEpochMs(localSnap.updated_at);
                        if (!(prevGlobalIdx && prevGlobalIdx._isLive) && (!Number.isFinite(prevMs) || !Number.isFinite(locMs) || locMs >= prevMs)) {
                            window._dajavataMarketIndicesCache = localSnap;
                        }
                    }
                    let bestSnap = (localSnap && localSnap.indices) ? localSnap : null;
                    const curLiveFresh = homeState._indicesLiveLocked
                        || (Number.isFinite(parseSnapshotEpochMs(homeState.indicesUpdatedAt)) && (Date.now() - parseSnapshotEpochMs(homeState.indicesUpdatedAt)) < (90 * 60 * 1000));
                    if (!isLocalHost && !curLiveFresh && (!bestSnap || !isSnapFresh(bestSnap))) {
                        const rawSnap = await fetch(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/market_indices_cache.json?t=${cbIdx}`, { cache: 'no-cache' })
                            .then(r => r.ok ? r.json() : null).catch(() => null);
                        if (rawSnap && rawSnap.indices && (!bestSnap || String(rawSnap.updated_at || '') > String(bestSnap.updated_at || ''))) {
                            bestSnap = rawSnap;
                        }
                    }
                    if (bestSnap && !homeState._indicesLiveLocked && applySnapshotPayload(bestSnap, false)) {
                        const box = document.getElementById('main-home-dashboard');
                        if (isMainHomeVisible(box)) {
                            renderMainHomeDashboardSafe(true);
                        }
                    }
                }).catch(() => {});
        }

        if ((homeState.liveSyncStarted || homeState.liveSyncInFlight) && !forceFetch) {
            if (homeState.heatmapTab === 'US') {
                if (!homeState.quantCache && typeof window.dajavataLoadQuantHubCache === 'function') {
                    window.dajavataLoadQuantHubCache().then(d => {
                        if (!d) return;
                        homeState.quantCache = d;
                        syncMainHomeLivePrices(false);
                        const bUs = document.getElementById('main-home-dashboard');
                        if (isMainHomeVisible(bUs) && homeState.heatmapTab === 'US') {
                            renderMainHomeDashboardSafe(true);
                        }
                    }).catch(() => {});
                }
                if (!homeState.usLiveSyncStarted) {
                    syncUsHeatmapLivePrices(false);
                }
            }
            return;
        }
        homeState.liveSyncInFlight = true;

        // 3. 백엔드 일괄 실시간 히트맵 & 28대 글로벌 지수 API (/api/market/heatmap-live) 호출
        //    [U-1] 통합 시세 버스(window.DajavataLiveQuotes) 우선 재사용 + forceFetch도 버스 경유로 BroadcastChannel·스토어 자동 전파
        let ctrlLive = null;
        let tidLive = null;
        const usedQuoteBus = !!(window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.fetchOrReuse === 'function');
        const liveFetchPromise = usedQuoteBus
            ? window.DajavataLiveQuotes.fetchOrReuse(!!forceFetch, 60000)
            : (() => {
                ctrlLive = new AbortController();
                tidLive = setTimeout(() => ctrlLive.abort(), 35000);
                const liveUrl = `${API_BASE}/api/market/heatmap-live${forceFetch ? '?refresh=true&t=' + Date.now() : '?t=' + Math.floor(Date.now() / 60000)}`;
                return fetch(liveUrl, { signal: ctrlLive.signal, cache: 'no-store' })
                    .then(r => {
                        clearTimeout(tidLive);
                        return r.ok ? r.json() : null;
                    });
            })();
        liveFetchPromise
            .then(data => {
                homeState.liveSyncInFlight = false;
                if (!data || !data.ok) {
                    throw new Error('empty heatmap-live');
                }
                const isWarmingSeed = data.warming === true;
                const warmingDelays = [6000, 9000, 12000, 15000];
                const warmCnt = homeState.warmingRefetchCount || 0;
                if (isWarmingSeed && warmCnt < warmingDelays.length) {
                    // [v136.1 / v138 P1-09] SWR warming seed: paint immediately without locking _liveLocked, poll up to 4 times with backoff
                    homeState.liveSyncStarted = false;
                    homeState.warmingRefetchCount = warmCnt + 1;
                    if (homeState.warmingRefetchTimer) clearTimeout(homeState.warmingRefetchTimer);
                    homeState.warmingRefetchTimer = setTimeout(() => {
                        homeState.warmingRefetchTimer = null;
                        syncMainHomeLivePrices(false);
                    }, warmingDelays[warmCnt]);
                } else {
                    homeState.liveSyncStarted = true;
                    homeState.warmingRefetchCount = 0;
                    if (homeState.warmingRefetchTimer) {
                        clearTimeout(homeState.warmingRefetchTimer);
                        homeState.warmingRefetchTimer = null;
                    }
                }
                homeState.liveRetryCount = 0;
                if (!usedQuoteBus) {
                    window._dajavataHeatmapLiveCache = { ts: Date.now(), data };
                    if (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.applyToGlobalPools === 'function') {
                        window.DajavataLiveQuotes.applyToGlobalPools(data);
                    }
                    if (forceFetch) {
                        const cnt = (data.stocks && typeof data.stocks === 'object') ? Object.keys(data.stocks).length : 0;
                        try {
                            window.dispatchEvent(new CustomEvent('dajavata:live-quotes-updated', { detail: { ts: Date.now(), count: cnt, quotes: data.stocks || {} } }));
                        } catch (e) {}
                    }
                }
                const updated = applySnapshotPayload(data, !isWarmingSeed, { force: !!forceFetch && !isWarmingSeed });
                const box = document.getElementById('main-home-dashboard');
                if (updated && isMainHomeVisible(box)) {
                    renderMainHomeDashboardSafe(!forceFetch);
                } else {
                    const btnR = document.getElementById('mh-btn-live-refresh');
                    if (btnR) { btnR.disabled = false; btnR.textContent = '↻ 실시간 갱신'; }
                }

                // 4. 누락된 소수 KR 종목(시총 600위 밖)만 최대 40개 단위로 경량 보강 ([v234 B06] 워밍업/in-flight/30초 쿨다운 가드)
                const missingKr = [];
                KR_SECTOR_TREE.forEach(sec => sec.stocks.forEach(s => {
                    if (!s._liveLocked && s.code) missingKr.push(s.code);
                }));
                const nowMsKr = Date.now();
                if (!isWarmingSeed && missingKr.length > 0 && missingKr.length <= 60 && !homeState._missingKrInFlight && (nowMsKr - Number(homeState._missingKrLastTs || 0) > 30000)) {
                    homeState._missingKrInFlight = true;
                    homeState._missingKrLastTs = nowMsKr;
                    fetch(`${API_BASE}/api/stocks/realtime?codes=${missingKr.slice(0, 40).join(',')}`)
                        .then(r => r.ok ? r.json() : null)
                        .then(res => {
                            const rt = res && res.realtime;
                            if (!rt || Object.keys(rt).length === 0) return;
                            let patchUpdated = false;
                            KR_SECTOR_TREE.forEach(sec => {
                                sec.stocks.forEach(st => {
                                    const info = rt[st.code];
                                    if (info && info.current_price > 0) {
                                        st.price = info.current_price;
                                        if (info.day1 !== null && info.day1 !== undefined) st.chg = Number(info.day1);
                                        st._liveLocked = true;
                                        patchUpdated = true;
                                    }
                                });
                            });
                            const b2 = document.getElementById('main-home-dashboard');
                            if (patchUpdated && window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                                window.DajavataLiveQuotes.upsertQuotes(rt, { source: 'heatmap-kr35', market: 'KR' });
                            }
                            if (patchUpdated && b2 && b2.style.display !== 'none' && homeState.heatmapTab === 'KR') {
                                renderMainHomeDashboardSafe(true);
                            }
                        }).catch(() => {}).finally(() => {
                            homeState._missingKrInFlight = false;
                        });
                }
            })
            .catch(() => {
                if (tidLive) clearTimeout(tidLive);
                homeState.liveSyncInFlight = false;
                const btnR = document.getElementById('mh-btn-live-refresh');
                if (btnR) { btnR.disabled = false; btnR.textContent = '↻ 실시간 갱신'; }
                if (homeState.liveRetryCount < 2) {
                    homeState.liveRetryCount += 1;
                    const delayMs = homeState.liveRetryCount === 1 ? 8000 : 18000;
                    setTimeout(() => {
                        const bRetry = document.getElementById('main-home-dashboard');
                        if (isMainHomeVisible(bRetry) && !homeState.liveSyncStarted) {
                            syncMainHomeLivePrices(true);
                        }
                    }, delayMs);
                }
            });

        // 5. quant_hub_cache.json 통합 싱글톤 로더 (동일 출처 Fresh-First + 구버전/장애 시에만 GitHub Raw 폴백)
        if (!window.dajavataLoadQuantHubCache) {
            window.dajavataLoadQuantHubCache = function () {
                const _curQh = window._dajavataQuantHubCache;
                if (_curQh && _curQh.rising && _curQh.rising.kr && _curQh.rising.us) return Promise.resolve(_curQh);
                if (window._dajavataQuantHubPromise) return window._dajavataQuantHubPromise;
                const cb = Math.floor(Date.now() / 180000);
                const isFreshKst = (ts) => {
                    if (!ts) return false;
                    const m = String(ts).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
                    if (!m) return false;
                    const dtMs = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`);
                    if (isNaN(dtMs)) return false;
                    const ageMin = (Date.now() - dtMs) / 60000;
                    const kstNow = new Date(Date.now() + 9 * 3600000);
                    const day = kstNow.getUTCDay();
                    const mins = kstNow.getUTCHours() * 60 + kstNow.getUTCMinutes();
                    const isMarketWindow = (day >= 1 && day <= 5 && mins >= 480 && mins <= 1290);
                    return ageMin <= (isMarketWindow ? 75 : 840);
                };
                const fetchQ = (u, ms = 4000) => {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), ms);
                    return fetch(u, { cache: 'no-cache', signal: ctrl.signal })
                        .then(r => r.ok ? r.json() : null)
                        .then(p => (p && (p.market_view || p.rising)) ? p : null)
                        .catch(() => null)
                        .finally(() => clearTimeout(tid));
                };
                // [v241 V03] Shared deep-merge helper for split Quant Hub JSONs (preserves peer.kr/etf_finder.kr/guru.kr/money_flow/calendar/live_synced)
                if (typeof window.dajavataMergeQuantSlices !== 'function') {
                    window.dajavataMergeQuantSlices = (base, incoming) => {
                        if (!base && !incoming) return null;
                        if (!base) return incoming;
                        if (!incoming) return base;
                        const out = Object.assign({}, base, incoming);
                        const bUpd = String(base.updated_at || '');
                        const iUpd = String(incoming.updated_at || '');
                        out.updated_at = (iUpd && (!bUpd || iUpd >= bUpd)) ? iUpd : (bUpd || iUpd);
                        if (base.live_synced || incoming.live_synced) out.live_synced = true;
                        ['market_view', 'rising', 'promising', 'ranking', 'peer', 'etf_finder', 'guru'].forEach((sec) => {
                            if (base[sec] || incoming[sec]) {
                                out[sec] = Object.assign({}, base[sec] || {}, incoming[sec] || {});
                            }
                        });
                        if (base.money_flow || incoming.money_flow) {
                            const bMf = base.money_flow || {};
                            const iMf = incoming.money_flow || {};
                            const mergedMf = Object.assign({}, bMf, iMf);
                            Object.keys(bMf).forEach((k) => {
                                if (k.startsWith('kr') && (mergedMf[k] === undefined || mergedMf[k] === null)) {
                                    mergedMf[k] = bMf[k];
                                }
                            });
                            out.money_flow = mergedMf;
                        }
                        if (base.calendar && (!incoming.calendar || !Object.keys(incoming.calendar).length)) {
                            out.calendar = base.calendar;
                        } else if (base.calendar && incoming.calendar) {
                            out.calendar = Object.assign({}, base.calendar, incoming.calendar);
                        }
                        return out;
                    };
                }
                window._dajavataQuantHubPromise = (async () => {
                    // [v217 Payload Diet / v241 V03] 분할 경량 JSON(kr + us)을 딥머지로 병렬 로드 (peer.kr/etf_finder.kr/guru.kr 완전 보존)
                    const mergeSplit = (kr, us) => {
                        let merged = window.dajavataMergeQuantSlices(kr, us);
                        if (merged && window._dajavataQuantHubCache) {
                            merged = window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, merged);
                        }
                        return merged;
                    };
                    const [krD, usD] = await Promise.all([
                        fetchQ(`data/quant_hub_kr.json?t=${cb}`, 3500),
                        fetchQ(`data/quant_hub_us.json?t=${cb}`, 3500)
                    ]);
                    const splitMerged = mergeSplit(krD, usD);
                    const splitHasBothMkts = !!(splitMerged && splitMerged.rising && splitMerged.rising.kr && splitMerged.rising.us);
                    const splitHasMf = !!(splitMerged && splitMerged.money_flow && ((splitMerged.money_flow.mmf && splitMerged.money_flow.mmf.length) || (splitMerged.money_flow.krDepositSeries && splitMerged.money_flow.krDepositSeries.length)));
                    // [v243 Z12] Require BOTH kr & us slices before short-circuiting so a timed-out US fetch never poisons the session
                    if (splitHasBothMkts && isFreshKst(splitMerged.updated_at) && splitHasMf) {
                        window._dajavataQuantHubCache = splitMerged;
                        return splitMerged;
                    }
                    if (splitMerged) {
                        window._dajavataQuantHubCache = window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, splitMerged);
                    }
                    const fullLocal = await fetchQ(`data/quant_hub_cache.json?t=${cb}`, 3500);
                    const localD = fullLocal ? window.dajavataMergeQuantSlices(splitMerged, fullLocal) : splitMerged;
                    const localHasBoth = !!(localD && localD.rising && localD.rising.kr && localD.rising.us);
                    const localHasMf = !!(localD && localD.money_flow && ((localD.money_flow.mmf && localD.money_flow.mmf.length) || (localD.money_flow.krDepositSeries && localD.money_flow.krDepositSeries.length)));
                    if (localHasBoth && isFreshKst(localD.updated_at) && localHasMf) {
                        window._dajavataQuantHubCache = window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, localD);
                        return window._dajavataQuantHubCache;
                    }
                    const rawD = await fetchQ(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/quant_hub_cache.json?t=${cb}`, 4500);
                    const valid = [rawD, localD].filter(Boolean);
                    if (!valid.length) return null;
                    valid.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
                    window._dajavataQuantHubCache = window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, valid[0]);
                    return window._dajavataQuantHubCache;
                })().catch(() => null).finally(() => {
                    window._dajavataQuantHubPromise = null;
                });
                return window._dajavataQuantHubPromise;
            };
        }

        if (!homeState.quantCache || (homeState.heatmapTab === 'US' && !(homeState.quantCache.market_view && homeState.quantCache.market_view.us && homeState.quantCache.market_view.us.length))) {
            const applyQuantCache = (d) => {
                if (!d) return;
                const mergedHomeQh = (typeof window.dajavataMergeQuantSlices === 'function')
                    ? window.dajavataMergeQuantSlices(window._dajavataQuantHubCache, d)
                    : d;
                window._dajavataQuantHubCache = mergedHomeQh;
                homeState.quantCache = mergedHomeQh;
                syncMainHomeLivePrices(false);
                const box = document.getElementById('main-home-dashboard');
                if (isMainHomeVisible(box) && homeState.heatmapTab === 'US') {
                    renderMainHomeDashboardSafe(true);
                }
            };
            const triggerQuantUsLoad = () => {
                // [v140 Upgrade 1] 미국 히트맵 전용 경량 quant_hub_us.json(745KB) 우선 로드 (미장 탭 진입 시에만 실행)
                const cbUs = Math.floor(Date.now() / 180000);
                fetch(`data/quant_hub_us.json?t=${cbUs}`, { cache: 'no-cache' })
                    .then(r => r.ok ? r.json() : null)
                    .then(d => d && d.market_view ? applyQuantCache(d) : window.dajavataLoadQuantHubCache().then(applyQuantCache))
                    .catch(() => window.dajavataLoadQuantHubCache().then(applyQuantCache).catch(() => {}));
            };
            const _gQhHome = window._dajavataQuantHubCache;
            const _hasUsHome = !!(_gQhHome && _gQhHome.market_view && _gQhHome.market_view.us && _gQhHome.market_view.us.length);
            if (_gQhHome && (homeState.heatmapTab !== 'US' || _hasUsHome)) {
                applyQuantCache(_gQhHome);
            } else if (homeState.heatmapTab === 'US') {
                triggerQuantUsLoad();
            }
        }

        // 5-B. 미국 히트맵 실시간 동기화는 사용자가 '🇺🇸 미장 섹터별' 탭을 열었을 때만 지연 실행
        if (homeState.heatmapTab === 'US') {
            syncUsHeatmapLivePrices(forceFetch);
        }

        // 6. 3분 주기로 현재 보고 있는 탭만 경량 자동 갱신 (비활성 백그라운드 탭·검색 입력 중·중복 실행 일시 정지)
        if (!homeState.autoRefreshTimer) {
            homeState.autoRefreshTimer = setInterval(() => {
                if (document.hidden || homeState.liveSyncInFlight) return;
                if (isMainHomeSearchFocused()) {
                    homeState.pendingMainHomeRefresh = true;
                    return;
                }
                const box = document.getElementById('main-home-dashboard');
                if (isMainHomeVisible(box)) {
                    homeState.liveSyncStarted = false;
                    syncMainHomeLivePrices(false);
                    loadDailyAiBriefingBanner(false);
                }
            }, 180000);
        }
    }

    async function syncUsHeatmapLivePrices(forceFetch = false) {
        if (homeState.usLiveSyncInFlight) return;
        if (homeState.usLiveSyncStarted && !forceFetch) return;
        homeState.usLiveSyncInFlight = true;
        let fetchedCount = 0;
        let abortedByTab = false;
        try {
            const allUsCodes = [];
            US_SECTOR_TREE.forEach(sec => sec.stocks.forEach(s => {
                if (s && s.code) allUsCodes.push(s.code);
            }));
            // 서버 과부하 방지를 위해 60종목씩 순차 호출 (청크별 12초 타임아웃 + 실패 시 자동 재시도)
            for (let i = 0; i < allUsCodes.length; i += 60) {
                const boxCheck = document.getElementById('main-home-dashboard');
                if (!isMainHomeVisible(boxCheck) || homeState.heatmapTab !== 'US') {
                    abortedByTab = true;
                    break;
                }
                const ch = allUsCodes.slice(i, i + 60);
                const ctrl = new AbortController();
                const tid = setTimeout(() => ctrl.abort(), 18000);
                const res = await fetch(`${API_BASE}/api/stocks/realtime-us?codes=${encodeURIComponent(ch.join(','))}`, {
                    cache: 'no-cache',
                    signal: ctrl.signal
                })
                    .then(r => r.ok ? r.json() : null)
                    .catch(() => null)
                    .finally(() => clearTimeout(tid));
                const rt = res && res.realtime;
                if (rt && Object.keys(rt).length > 0) {
                    let usUpdated = false;
                    US_SECTOR_TREE.forEach(sec => {
                        sec.stocks.forEach(st => {
                            const info = rt[st.code];
                            if (info && info.price > 0) {
                                st.price = Number(info.price);
                                if (info.day1 !== null && info.day1 !== undefined) st.chg = Number(info.day1);
                                st._liveLocked = true;
                                usUpdated = true;
                                fetchedCount += 1;
                            }
                        });
                    });
                    const bNow = document.getElementById('main-home-dashboard');
                    if (usUpdated && window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.upsertQuotes === 'function') {
                        window.DajavataLiveQuotes.upsertQuotes(rt, { source: 'heatmap-us', market: 'US' });
                    }
                    if (usUpdated && bNow && bNow.style.display !== 'none' && homeState.heatmapTab === 'US') {
                        renderMainHomeDashboardSafe(true);
                    }
                }
            }
            if (!abortedByTab && fetchedCount >= 80) {
                homeState.usLiveSyncStarted = true;
                homeState.usLiveRetryCount = 0;
            } else if (!abortedByTab && (homeState.usLiveRetryCount || 0) < 2) {
                homeState.usLiveRetryCount = (homeState.usLiveRetryCount || 0) + 1;
                const delayMs = homeState.usLiveRetryCount === 1 ? 10000 : 20000;
                setTimeout(() => {
                    const bRetry = document.getElementById('main-home-dashboard');
                    if (isMainHomeVisible(bRetry) && homeState.heatmapTab === 'US' && !homeState.usLiveSyncStarted) {
                        syncUsHeatmapLivePrices(true);
                    }
                }, delayMs);
            }
        } catch (e) {
        } finally {
            homeState.usLiveSyncInFlight = false;
        }
    }

    function sortSectorTreeByMarketCap(tree, isUs) {
        return (tree || []).map(sec => {
            const sortedStocks = [...(sec.stocks || [])].sort((a, b) => {
                const ca = isUs ? (Number(a.marcapB) || Number(a.weight) || 0) : (Number(a.marcapEok) || Number(a.weight) || 0);
                const cb = isUs ? (Number(b.marcapB) || Number(b.weight) || 0) : (Number(b.marcapEok) || Number(b.weight) || 0);
                return cb - ca;
            });
            const totalCap = sortedStocks.reduce((acc, s) => acc + (isUs ? (Number(s.marcapB) || 0) : (Number(s.marcapEok) || 0)), 0);
            const totalW = sortedStocks.reduce((acc, s) => acc + (Number(s.weight) || 10), 0);
            return { ...sec, stocks: sortedStocks, _totalCap: totalCap, weight: Number(totalW.toFixed(2)) };
        }).sort((a, b) => (b._totalCap || b.weight) - (a._totalCap || a.weight));
    }

    function renderRrgRotationHtml() {
        const themes = Array.isArray(window.allThemes) && window.allThemes.length > 0 ? window.allThemes : [];
        const pNum = (v) => {
            const n = parseFloat(String(v == null ? '0' : v).replace(/[%+,]/g, ''));
            return isNaN(n) ? 0 : n;
        };

        // 1. 각 테마의 원시 중기 강도(rawX) 및 단기 모멘텀(rawY) 계산
        const rawPts = themes.map(t => {
            const d1 = pNum(t.day1);
            const d3 = pNum(t.day3);
            const neg52 = pNum(t.neglect52); // 높을수록 바닥권, 낮을수록 고점권
            const rsiD = pNum(t.rsi_d);
            const basePos = 100 - neg52;
            const rawX = rsiD > 10 ? (basePos * 0.65 + rsiD * 0.35) : basePos;
            const rawY = d1 * 0.6 + d3 * 0.4;
            const cnt = Number(t.count || t.stock_count || (window.globalThemeDetailsStore && Array.isArray(window.globalThemeDetailsStore[t.name]) ? window.globalThemeDetailsStore[t.name].length : 0) || 0);
            return { name: t.name, d1, d3, neg52, rawX, rawY, cnt };
        });

        if (rawPts.length === 0) {
            return `<div style="padding:40px; text-align:center; color:#64748b;">테마 데이터를 불러오는 중입니다...</div>`;
        }

        // 2. 진정한 기관식 상대 로테이션(RRG): 시장 중앙값/표준편차 대비 상대 Z-Score 정규화
        //    (시장 전체가 +3% 급등한 날에도 천장에 몰리지 않고 4사분면에 균형 있게 분산)
        const calcStats = (arr) => {
            const sorted = [...arr].sort((a, b) => a - b);
            const med = sorted[Math.floor(sorted.length / 2)] || 0;
            const mean = arr.reduce((s, v) => s + v, 0) / (arr.length || 1);
            const variance = arr.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / (arr.length || 1);
            const std = Math.max(0.25, Math.sqrt(variance));
            return { med, mean, std };
        };
        const xStats = calcStats(rawPts.map(p => p.rawX));
        const yStats = calcStats(rawPts.map(p => p.rawY));

        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        const pts = rawPts.map(p => {
            const zX = clamp((p.rawX - xStats.med) / xStats.std, -2.2, 2.2);
            const zY = clamp((p.rawY - yStats.med) / yStats.std, -2.2, 2.2);
            const xNorm = 50 + (zX / 2.2) * 44; // 6 ~ 94
            const yNorm = 50 + (zY / 2.2) * 42; // 8 ~ 92 (상단/하단 헤더 여백 확보)
            let quad = 'LAGGING';
            if (zX >= 0 && zY >= 0) quad = 'LEADING';
            else if (zX < 0 && zY >= 0) quad = 'IMPROVING';
            else if (zX >= 0 && zY < 0) quad = 'WEAKENING';
            const dist = Math.hypot(zX, zY);
            return {
                ...p,
                relMom: p.rawY - yStats.med,
                zX,
                zY,
                xNorm,
                yNorm,
                quad,
                dist
            };
        });

        const byQuad = {
            LEADING: pts.filter(p => p.quad === 'LEADING').sort((a, b) => (b.zY + b.zX * 0.6) - (a.zY + a.zX * 0.6)),
            IMPROVING: pts.filter(p => p.quad === 'IMPROVING').sort((a, b) => b.zY - a.zY),
            WEAKENING: pts.filter(p => p.quad === 'WEAKENING').sort((a, b) => a.zY - b.zY),
            LAGGING: pts.filter(p => p.quad === 'LAGGING').sort((a, b) => (a.zY + a.zX * 0.5) - (b.zY + b.zX * 0.5))
        };

        // 4사분면 각 상위 26개(총 최대 104개) 대표 테마 플롯
        const plotPts = [
            ...byQuad.LEADING.slice(0, 26),
            ...byQuad.IMPROVING.slice(0, 26),
            ...byQuad.WEAKENING.slice(0, 26),
            ...byQuad.LAGGING.slice(0, 26)
        ];

        const W = 980, H = 520, padL = 58, padR = 36, padT = 44, padB = 46;
        const innerW = W - padL - padR;
        const innerH = H - padT - padB;
        const midX = padL + innerW / 2;
        const midY = padT + innerH / 2;
        const xOf = (v) => padL + (clamp(v, 4, 96) / 100) * innerW;
        const yOf = (v) => padT + (1 - clamp(v, 6, 94) / 100) * innerH;
        const qColor = { LEADING: '#10b981', IMPROVING: '#38bdf8', WEAKENING: '#f59e0b', LAGGING: '#94a3b8' };
        const qKo = { LEADING: '🚀 선도', IMPROVING: '🌱 개선', WEAKENING: '⚠️ 약화', LAGGING: '❄️ 침체' };

        // 3. 2D 충돌 회피 라벨 배치 엔진 (4개 사분면 헤더 + 기존 라벨과 0% 겹침 보장)
        const placedBoxes = [
            // 사분면 코너 헤더 보호 영역
            { x1: padL, y1: padT, x2: padL + 280, y2: padT + 30 },
            { x1: W - padR - 270, y1: padT, x2: W - padR, y2: padT + 30 },
            { x1: padL, y1: H - padB - 30, x2: padL + 270, y2: H - padB },
            { x1: W - padR - 270, y1: H - padB - 30, x2: W - padR, y2: H - padB }
        ];
        const boxesOverlap = (a, b) => !(a.x2 + 4 < b.x1 || a.x1 - 4 > b.x2 || a.y2 + 3 < b.y1 || a.y1 - 3 > b.y2);

        const labelCandidates = new Set();
        ['LEADING', 'IMPROVING', 'WEAKENING', 'LAGGING'].forEach(qk => {
            byQuad[qk].slice(0, 6).forEach(p => labelCandidates.add(p.name));
        });

        const dotsOnly = [];
        const trailsOnly = [];
        const labelsOnly = [];

        // 먼저 대표 라벨 후보(중요도 높은 순)에 충돌 없는 좌표 배정 + 3일 이동 화살표 궤적 ([v135 P2-08] 실패 시 재시도 허용)
        if (!homeState.rrgHistoryLoaded && !homeState.rrgHistoryFetching) {
            homeState.rrgHistoryFetching = true;
            fetch('data/rrg_history.json', { cache: 'no-cache' })
                .then(r => (r.ok ? r.json() : null))
                .then(j => {
                    const days = (j && Array.isArray(j.days)) ? j.days : (Array.isArray(j) ? j : []);
                    if (days.length >= 2) {
                        homeState.rrgHistoryDays = days;
                        homeState.rrgHistoryLoaded = true;
                        if (homeState.heatmapTab === 'RRG') renderMainHomeDashboardSafe(true);
                    }
                })
                .catch(() => {})
                .finally(() => {
                    homeState.rrgHistoryFetching = false;
                });
        }
        const realHistDays = Array.isArray(homeState.rrgHistoryDays) && homeState.rrgHistoryDays.length >= 2 ? homeState.rrgHistoryDays : null;
        let usedRealTrailCount = 0;

        // [v134 Upgrade #4] Detect fresh Leading Quadrant breakouts (previous trading day in IMPROVING/LAGGING/WEAKENING -> today LEADING)
        const breakoutThemes = [];
        if (realHistDays) {
            const prevDayThemes = (realHistDays[realHistDays.length - 2] && realHistDays[realHistDays.length - 2].themes) || {};
            const prevXs = [];
            const prevYs = [];
            Object.values(prevDayThemes).forEach(t => {
                if (t && Number.isFinite(Number(t.rawX)) && Number.isFinite(Number(t.rawY))) {
                    prevXs.push(Number(t.rawX));
                    prevYs.push(Number(t.rawY));
                }
            });
            const calcMed = (arr) => {
                if (!arr.length) return 0;
                const s = arr.slice().sort((a, b) => a - b);
                return s[Math.floor(s.length / 2)];
            };
            const pMedX = calcMed(prevXs);
            const pMedY = calcMed(prevYs);
            byQuad.LEADING.forEach(p => {
                const prev = prevDayThemes[p.name];
                if (!prev || !Number.isFinite(Number(prev.rawX)) || !Number.isFinite(Number(prev.rawY))) return;
                const wasLeading = Number(prev.rawX) >= pMedX && Number(prev.rawY) >= pMedY;
                if (!wasLeading) {
                    const prevQuadLabel = (Number(prev.rawX) < pMedX && Number(prev.rawY) >= pMedY)
                        ? '개선→선도'
                        : (Number(prev.rawX) < pMedX ? '침체→선도' : '약화→선도');
                    breakoutThemes.push({ name: p.name, d1: p.d1, from: prevQuadLabel });
                }
            });
        }

        plotPts.forEach(p => {
            const cx = xOf(p.xNorm);
            const cy = yOf(p.yNorm);
            const c = qColor[p.quad];
            const isMajor = labelCandidates.has(p.name);
            const r = isMajor ? 6 : 4.2;

            if (isMajor) {
                let xPrev2, yPrev2, xPrev1, yPrev1;
                let isRealTrail = false;
                if (realHistDays) {
                    const hPts = [];
                    for (let di = Math.max(0, realHistDays.length - 3); di < realHistDays.length; di++) {
                        const thObj = realHistDays[di] && realHistDays[di].themes && realHistDays[di].themes[p.name];
                        if (thObj && Number.isFinite(Number(thObj.rawX)) && Number.isFinite(Number(thObj.rawY))) {
                            const hzX = clamp((Number(thObj.rawX) - xStats.med) / xStats.std, -2.2, 2.2);
                            const hzY = clamp((Number(thObj.rawY) - yStats.med) / yStats.std, -2.2, 2.2);
                            hPts.push({ x: xOf(50 + (hzX / 2.2) * 44), y: yOf(50 + (hzY / 2.2) * 42) });
                        }
                    }
                    if (hPts.length >= 2) {
                        xPrev2 = hPts[0].x;
                        yPrev2 = hPts[0].y;
                        xPrev1 = hPts.length >= 3 ? hPts[1].x : (hPts[0].x + cx) / 2;
                        yPrev1 = hPts.length >= 3 ? hPts[1].y : (hPts[0].y + cy) / 2;
                        isRealTrail = true;
                        usedRealTrailCount++;
                    }
                }
                if (!isRealTrail) {
                    const relD1 = Number(p.zY || 0);
                    const relD3 = Number(p.zX || 0);
                    const momStepX = clamp((relD1 - relD3 * 0.45) * 6.5, -14, 14);
                    const momStepY = clamp(relD1 * 7.5, -16, 16);
                    xPrev2 = xOf(clamp(p.xNorm - momStepX, 5, 95));
                    yPrev2 = yOf(clamp(p.yNorm - momStepY, 7, 93));
                    xPrev1 = xOf(clamp(p.xNorm - momStepX * 0.48, 5, 95));
                    yPrev1 = yOf(clamp(p.yNorm - momStepY * 0.48, 7, 93));
                }
                const vdx = cx - xPrev1, vdy = cy - yPrev1;
                const vLen = Math.hypot(vdx, vdy);
                const totalLen = Math.hypot(cx - xPrev2, cy - yPrev2);
                if (totalLen >= 10 && vLen > r + 2) {
                    const endGap = r + 3.5;
                    const xEnd = cx - (vdx / vLen) * endGap;
                    const yEnd = cy - (vdy / vLen) * endGap;
                    trailsOnly.push(`
                        <polyline class="mh-rrg-trail" data-rrg-theme="${esc(p.name)}" data-trail-mode="${isRealTrail ? 'real' : 'estimated'}"
                            points="${xPrev2.toFixed(1)},${yPrev2.toFixed(1)} ${xPrev1.toFixed(1)},${yPrev1.toFixed(1)} ${xEnd.toFixed(1)},${yEnd.toFixed(1)}"
                            fill="none" stroke="${c}" stroke-width="${isRealTrail ? '2.0' : '1.6'}" stroke-opacity="0.78"
                            ${isRealTrail ? '' : 'stroke-dasharray="3 2"'} marker-end="url(#rrg-arrow-${p.quad})"/>
                        <circle class="mh-rrg-trail-pt" data-rrg-theme="${esc(p.name)}" cx="${xPrev2.toFixed(1)}" cy="${yPrev2.toFixed(1)}" r="2.2" fill="${c}" fill-opacity="0.45"/>
                        <circle class="mh-rrg-trail-pt" data-rrg-theme="${esc(p.name)}" cx="${xPrev1.toFixed(1)}" cy="${yPrev1.toFixed(1)}" r="2.8" fill="${c}" fill-opacity="0.65"/>
                    `);
                }
            }

            dotsOnly.push(`
                <circle class="mh-rrg-dot"
                    cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}"
                    fill="${c}" fill-opacity="${isMajor ? '0.94' : '0.52'}"
                    stroke="#0b0f19" stroke-width="1.3"
                    data-rrg-theme="${esc(p.name)}"
                    data-rrg-quad="${esc(qKo[p.quad])}"
                    data-rrg-d1="${p.d1 >= 0 ? '+' : ''}${p.d1.toFixed(2)}%"
                    data-rrg-d3="${p.d3 >= 0 ? '+' : ''}${p.d3.toFixed(2)}%"
                    data-rrg-rel="${p.relMom >= 0 ? '+' : ''}${p.relMom.toFixed(2)}%p"
                    style="cursor:pointer;"/>
            `);

            if (isMajor) {
                const shortTxt = p.name.length > 10 ? p.name.slice(0, 10) + '…' : p.name;
                const estW = shortTxt.length * 10.2 + 14;
                const estH = 20;
                // 10개 방향(가까운 위치 -> 약간 먼 위치) 순회하며 겹치지 않는 첫 자리 선택
                const offsets = [
                    [10, -10], [-estW - 10, -10], [10, 14], [-estW - 10, 14],
                    [-estW / 2, -26], [-estW / 2, 16],
                    [16, -24], [-estW - 16, -24], [16, 24], [-estW - 16, 24]
                ];
                let chosen = null;
                for (const [ox, oy] of offsets) {
                    const bx1 = cx + ox;
                    const by1 = cy + oy;
                    const box = { x1: bx1, y1: by1, x2: bx1 + estW, y2: by1 + estH };
                    if (box.x1 < padL + 4 || box.x2 > W - padR - 4 || box.y1 < padT + 4 || box.y2 > H - padB - 4) continue;
                    if (!placedBoxes.some(pb => boxesOverlap(box, pb))) {
                        chosen = box;
                        placedBoxes.push(box);
                        break;
                    }
                }
                if (chosen) {
                    const lx = (chosen.x1 + chosen.x2) / 2;
                    const ly = (chosen.y1 + chosen.y2) / 2;
                    labelsOnly.push(`
                        <g class="mh-rrg-label" data-rrg-theme="${esc(p.name)}" style="cursor:pointer;">
                            <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${c}" stroke-opacity="0.45" stroke-width="1"/>
                            <rect x="${chosen.x1.toFixed(1)}" y="${chosen.y1.toFixed(1)}" width="${estW.toFixed(1)}" height="${estH}" rx="4" fill="rgba(11,15,25,0.92)" stroke="${c}" stroke-opacity="0.55" stroke-width="1"/>
                            <text x="${(chosen.x1 + 7).toFixed(1)}" y="${(chosen.y1 + 13.8).toFixed(1)}" fill="#f1f5f9" font-size="10.8" font-weight="700">${esc(shortTxt)}</text>
                        </g>
                    `);
                }
            }
        });

        const renderQuadCard = (qKey, title, sub, color, list) => {
            const isExp = !!(homeState.rrgExpandAll || (homeState.rrgExpandedQuads && homeState.rrgExpandedQuads[qKey]));
            return `
            <div class="mh-rrg-quad-card" data-rrg-quad-card="${qKey}" style="background:rgba(15,23,42,0.72); border:1px solid ${color}44; border-top:3px solid ${color}; border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <strong style="font-size:13px; color:${color};">${title} (<span data-rrg-qcount="${qKey}">${list.length}</span>)</strong>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <span style="font-size:11px; color:#94a3b8;">${sub}</span>
                        <button type="button" data-rrg-expand="${qKey}" style="font-size:10.5px; font-weight:700; color:#cbd5e1; background:rgba(148,163,184,0.14); border:1px solid rgba(148,163,184,0.28); border-radius:5px; padding:2px 7px; cursor:pointer;">${isExp ? '접기' : '펼치기'}</button>
                    </div>
                </div>
                <div class="mh-rrg-quad-list" data-rrg-list="${qKey}" data-expanded="${isExp ? '1' : '0'}" style="display:flex; flex-direction:column; gap:5px; max-height:${isExp ? 'none' : '340px'}; overflow-y:${isExp ? 'visible' : 'auto'}; padding-right:4px;">
                    ${list.map((p, idx) => `
                        <button type="button" class="mh-rrg-list-row" data-rrg-theme="${esc(p.name)}" data-rrg-search-key="${esc(p.name.toLowerCase())}"
                            style="display:flex; justify-content:space-between; align-items:center; gap:6px; background:rgba(30,41,59,0.65); border:1px solid rgba(148,163,184,0.14); border-radius:6px; padding:6px 9px; color:#e2e8f0; font-size:12px; cursor:pointer; text-align:left; flex-shrink:0;">
                            <span style="display:flex; align-items:center; gap:6px; min-width:0; overflow:hidden;">
                                <span style="font-family:monospace; font-size:10.5px; color:#64748b; min-width:18px;">${idx + 1}</span>
                                <span style="font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(p.name)}">${esc(p.name)}</span>
                            </span>
                            <span style="display:flex; align-items:center; gap:6px; flex-shrink:0; font-family:monospace; font-size:11.5px;">
                                <span class="${p.d1 >= 0 ? 'mh-rrg-ret-up' : 'mh-rrg-ret-dn'}" style="font-weight:800;">${p.d1 >= 0 ? '+' : ''}${p.d1.toFixed(2)}%</span>
                                <span class="mh-rrg-ret-d3" style="font-size:10.5px;" title="3일 등락률">(${p.d3 >= 0 ? '+' : ''}${p.d3.toFixed(1)}%)</span>
                            </span>
                        </button>
                    `).join('') || '<span style="font-size:12px; color:#64748b;">해당 테마 없음</span>'}
                </div>
            </div>
        `;
        };

        const rrgFitMode = homeState.rrgMobileFit !== false;
        const rrgScale = Number(homeState.rrgZoomScale) || 1.65;
        const rrgQuad = homeState.rrgFocusQuad || 'ALL';
        const rrgViewBoxes = {
            ALL: `0 0 ${W} ${H}`,
            LEADING: `460 0 520 295`,
            IMPROVING: `0 0 545 295`,
            WEAKENING: `460 225 520 295`,
            LAGGING: `0 225 545 295`
        };
        const activeViewBox = rrgFitMode ? rrgViewBoxes.ALL : (rrgViewBoxes[rrgQuad] || rrgViewBoxes.ALL);
        const svgWidthCss = rrgFitMode ? '100%' : (rrgQuad === 'ALL' ? `${Math.round(rrgScale * 100)}%` : '100%');
        const svgMinWidthCss = rrgFitMode ? '0px' : (rrgQuad === 'ALL' ? `${Math.round(W * rrgScale)}px` : '760px');
        const breakoutStripHtml = breakoutThemes.length > 0 ? `
            <div id="mh-rrg-breakout-strip" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; background:rgba(16,185,129,0.09); border:1px solid rgba(16,185,129,0.28); border-radius:10px; padding:8px 12px;">
                <span style="font-size:11.5px; font-weight:800; color:#34d399; white-space:nowrap;">⚡ 신규 선도 진입 (${breakoutThemes.length})</span>
                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    ${breakoutThemes.slice(0, 8).map(b => `
                        <button type="button" class="mh-rrg-list-row" data-rrg-theme="${esc(b.name)}"
                            style="display:inline-flex; align-items:center; gap:5px; background:rgba(15,23,42,0.82); border:1px solid rgba(16,185,129,0.4); border-radius:999px; padding:3px 9px; color:#f1f5f9; font-size:11.5px; font-weight:700; cursor:pointer;">
                            <span>${esc(b.name)}</span>
                            <span style="font-size:10px; color:#38bdf8; font-weight:700;">${esc(b.from)}</span>
                            <span class="${b.d1 >= 0 ? 'mh-rrg-ret-up' : 'mh-rrg-ret-dn'}" style="font-family:monospace;">${b.d1 >= 0 ? '+' : ''}${b.d1.toFixed(1)}%</span>
                        </button>
                    `).join('')}
                </div>
            </div>
        ` : '';
        window._dajavataLastRrgData = {
            pts: plotPts.map(p => ({
                name: p.name,
                quad: p.quad,
                xNorm: p.xNorm,
                yNorm: p.yNorm,
                d1: p.d1,
                d3: p.d3,
                cnt: p.cnt,
                isMajor: labelCandidates.has(p.name)
            })),
            xStats,
            yStats
        };
        return `
            <div style="padding:14px; display:flex; flex-direction:column; gap:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="font-size:11.5px; color:#94a3b8;">4사분면 상대 로테이션 레이더</span>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <button type="button" id="mh-rrg-echarts-toggle" class="mh-rrg-fit-btn mh-ec-toggle-btn" aria-pressed="false" title="Apache ECharts 60fps 인터랙티브 줌·팬·고해상도 저장 모드로 전환">⚡ ECharts 60fps</button>
                        <button type="button" id="mh-rrg-snap-btn" class="mh-rrg-snap-btn" title="RRG 4사분면 자금 순환 레이더를 고해상도 PNG 카드로 저장">📸 RRG 카드</button>
                        <button type="button" id="mh-rrg-fit-toggle" class="mh-rrg-fit-btn ${rrgFitMode ? '' : 'is-zoomed'}" data-fit="${rrgFitMode ? '1' : '0'}" title="${rrgFitMode ? '밀집된 테마 구간을 확대하거나 특정 사분면만 크게 확대해 탐색합니다' : '4사분면 전체가 한 화면에 들어오는 기본 뷰로 되돌립니다'}">${rrgFitMode ? '🔍 확대 탐색 전환' : '📐 4분면 맞춤 보기'}</button>
                    </div>
                </div>
                ${breakoutStripHtml}
                <div id="mh-rrg-zoom-bar" class="mh-rrg-zoom-bar" style="display:${rrgFitMode ? 'none' : 'flex'};">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span class="mh-rrg-zoom-title">🔍 확대 탐색 모드</span>
                        <span class="mh-rrg-zoom-sub">사분면 집중 확대 또는 마우스 드래그로 밀집 테마를 정밀 탐색하세요</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        ${[
                            { id: 'ALL', label: '전체 4분면' },
                            { id: 'LEADING', label: '🚀 선도 확대' },
                            { id: 'IMPROVING', label: '🌱 개선 확대' },
                            { id: 'WEAKENING', label: '⚠️ 약화 확대' },
                            { id: 'LAGGING', label: '❄️ 침체 확대' }
                        ].map(q => `
                            <button type="button" class="mh-rrg-quad-btn ${rrgQuad === q.id ? 'active' : ''}" data-rrg-focus-quad="${q.id}">${q.label}</button>
                        `).join('')}
                        <span class="mh-rrg-zoom-sep"></span>
                        ${[1.35, 1.65, 2.1].map(sc => `
                            <button type="button" class="mh-rrg-scale-btn ${(rrgQuad === 'ALL' && Math.abs(rrgScale - sc) < 0.05) ? 'active' : ''}" data-rrg-zoom-scale="${sc}">${Math.round(sc * 100)}%</button>
                        `).join('')}
                    </div>
                </div>
                <div id="mh-rrg-stage-frame" style="position:relative; background:rgba(11,15,25,0.88); border:1px solid ${rrgFitMode ? 'rgba(148,163,184,0.16)' : 'rgba(56,189,248,0.45)'}; border-radius:12px; padding:12px;">
                    <div id="mh-rrg-hover-tip" style="display:none; position:absolute; pointer-events:none; z-index:20; background:rgba(15,23,42,0.96); border:1px solid rgba(56,189,248,0.5); border-radius:8px; padding:8px 11px; font-size:11.5px; color:#f8fafc; box-shadow:0 8px 24px rgba(0,0,0,0.45); white-space:nowrap;"></div>
                    <div id="mh-rrg-echarts-box" style="display:none; width:100%; height:520px; border-radius:8px; overflow:hidden;"></div>
                    <div id="mh-rrg-svg-scroll" style="overflow:${rrgFitMode ? 'hidden' : 'auto'}; max-height:${rrgFitMode ? 'none' : '580px'}; cursor:${rrgFitMode ? 'default' : 'grab'}; border-radius:8px;">
                    <svg id="mh-rrg-svg" viewBox="${activeViewBox}" style="width:${svgWidthCss}; min-width:${svgMinWidthCss}; height:auto; display:block; transition:width 0.18s ease;">
                        <defs>
                            ${Object.entries(qColor).map(([qk, col]) => `
                                <marker id="rrg-arrow-${qk}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${col}" fill-opacity="0.9"/>
                                </marker>
                            `).join('')}
                        </defs>
                        <!-- 4사분면 배경 영역 -->
                        <rect x="${padL}" y="${padT}" width="${innerW / 2}" height="${innerH / 2}" fill="rgba(56,189,248,0.06)"/>
                        <rect x="${midX}" y="${padT}" width="${innerW / 2}" height="${innerH / 2}" fill="rgba(16,185,129,0.08)"/>
                        <rect x="${padL}" y="${midY}" width="${innerW / 2}" height="${innerH / 2}" fill="rgba(100,116,139,0.07)"/>
                        <rect x="${midX}" y="${midY}" width="${innerW / 2}" height="${innerH / 2}" fill="rgba(245,158,11,0.06)"/>

                        <!-- 중심 십자선 (시장 중앙값 기준선) -->
                        <line x1="${midX}" y1="${padT}" x2="${midX}" y2="${H - padB}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="4 4"/>
                        <line x1="${padL}" y1="${midY}" x2="${W - padR}" y2="${midY}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="4 4"/>
                        <rect x="${padL}" y="${padT}" width="${innerW}" height="${innerH}" fill="none" stroke="rgba(148,163,184,0.22)"/>

                        <!-- 사분면 라벨 -->
                        <text x="${padL + 12}" y="${padT + 20}" fill="#38bdf8" font-size="12.5" font-weight="800">🌱 개선 (Improving · 바닥 탈출 수급 유입)</text>
                        <text x="${W - padR - 12}" y="${padT + 20}" fill="#10b981" font-size="12.5" font-weight="800" text-anchor="end">🚀 선도 (Leading · 시장 대비 주도 강세)</text>
                        <text x="${padL + 12}" y="${H - padB - 10}" fill="#94a3b8" font-size="12.5" font-weight="800">❄️ 침체 (Lagging · 과매도 소외 구간)</text>
                        <text x="${W - padR - 12}" y="${H - padB - 10}" fill="#f59e0b" font-size="12.5" font-weight="800" text-anchor="end">⚠️ 약화 (Weakening · 고점 숨고르기)</text>

                        <!-- 축 라벨 ([P1-15] 실제 산식 정직 표기: 당일 60% + 3일 40% 중앙값 기준) -->
                        <text x="${midX}" y="${H - 14}" fill="#94a3b8" font-size="11.5" font-weight="700" text-anchor="middle">중기 상대강도 (시장 중앙값 대비 52주 위치 · RSI) →</text>
                        <text x="18" y="${midY}" fill="#94a3b8" font-size="11.5" font-weight="700" text-anchor="middle" transform="rotate(-90, 18, ${midY})">단기 상대 모멘텀 (당일 60% + 3일 40% · 중앙값 기준) →</text>

                        ${trailsOnly.join('')}
                        ${dotsOnly.join('')}
                        ${labelsOnly.join('')}
                    </svg>
                    </div>
                    <div style="margin-top:6px; font-size:11px; color:#64748b; text-align:right;">
                        * ${usedRealTrailCount > 0 ? `실선 화살표는 <b>실측 과거 거래일 궤적 (${realHistDays.length}일 누적)</b> · 점선은 <b>모멘텀 기반 추정 궤적</b>` : `점선 화살표는 <b>모멘텀 기반 추정 궤적</b>(실측 과거 일별 궤적 아님)`}이며, Y축은 당일 등락 60% + 3일 등락 40%의 시장 중앙값 대비 상대 Z-Score입니다 · 클릭 시 테마 구성종목으로 이동
                    </div>
                </div>

                <!-- 4사분면 전체 테마 검색 및 전체 펼치기 툴바 -->
                <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:220px; max-width:420px;">
                        <input type="text" id="mh-rrg-list-search" class="mh-rrg-search-inp" value="${esc(homeState.rrgSearchQuery || '')}" placeholder="🔍 4사분면 전체 ${pts.length}개 테마 검색 (예: 반도체, 바이오, 엔터)">
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:11.5px; color:#94a3b8;">각 박스 안에서 스크롤하거나 [전체 펼치기]로 ${pts.length}개 테마 모두 확인 · 괄호는 3일 등락률</span>
                        <button type="button" id="mh-rrg-expand-all" data-expanded="${homeState.rrgExpandAll ? '1' : '0'}" style="font-size:11.5px; font-weight:700; color:#38bdf8; background:rgba(56,189,248,0.14); border:1px solid rgba(56,189,248,0.35); border-radius:7px; padding:5px 11px; cursor:pointer;">${homeState.rrgExpandAll ? '전체 접기 (스크롤 보기)' : '전체 펼치기'}</button>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:12px; align-items:start;">
                    ${renderQuadCard('LEADING', '🚀 선도 (Leading)', '시장 대비 주도 강세', '#10b981', byQuad.LEADING)}
                    ${renderQuadCard('IMPROVING', '🌱 개선 (Improving)', '바닥 탈출 · 수급 유입', '#38bdf8', byQuad.IMPROVING)}
                    ${renderQuadCard('WEAKENING', '⚠️ 약화 (Weakening)', '고점 숨고르기', '#f59e0b', byQuad.WEAKENING)}
                    ${renderQuadCard('LAGGING', '❄️ 침체 (Lagging)', '과매도 소외 구간', '#94a3b8', byQuad.LAGGING)}
                </div>
            </div>
        `;
    }

    function buildActiveSectorTree() {
        if (homeState.heatmapTab === 'US') {
            return sortSectorTreeByMarketCap(US_SECTOR_TREE, true);
        }
        if (homeState.heatmapTab === 'THEME') {
            const themes = Array.isArray(window.allThemes) && window.allThemes.length > 0 ? window.allThemes : [];
            if (themes.length > 0) {
                const parseD1 = (t) => {
                    const n = parseFloat(String(t.day1 || '0').replace(/[%+,]/g, ''));
                    return isNaN(n) ? 0 : n;
                };
                // 265개 전체 테마를 단 1개도 누락하지 않고 등락률 구간별 6개 섹터로 완전 매핑 (0.00% 보합 포함)
                const sorted = [...themes].sort((a, b) => parseD1(b) - parseD1(a));
                const g1 = sorted.filter(t => parseD1(t) >= 3.0).map((t, i) => ({
                    code: t.name, name: t.name, weight: Math.max(12, 28 - i * 0.4), chg: parseD1(t), isTheme: true
                }));
                const g2 = sorted.filter(t => parseD1(t) >= 1.2 && parseD1(t) < 3.0).map((t, i) => ({
                    code: t.name, name: t.name, weight: Math.max(10, 22 - i * 0.3), chg: parseD1(t), isTheme: true
                }));
                const g3 = sorted.filter(t => parseD1(t) > 0 && parseD1(t) < 1.2).map((t, i) => ({
                    code: t.name, name: t.name, weight: Math.max(9, 18 - i * 0.15), chg: parseD1(t), isTheme: true
                }));
                const g4 = sorted.filter(t => parseD1(t) >= -1.0 && parseD1(t) <= 0).map((t, i) => ({
                    code: t.name, name: t.name, weight: Math.max(9, 17 - i * 0.1), chg: parseD1(t), isTheme: true
                }));
                const g5 = sorted.filter(t => parseD1(t) >= -2.5 && parseD1(t) < -1.0).map((t, i) => ({
                    code: t.name, name: t.name, weight: Math.max(9, 18 - i * 0.12), chg: parseD1(t), isTheme: true
                }));
                const g6 = sorted.filter(t => parseD1(t) < -2.5).sort((a, b) => parseD1(a) - parseD1(b)).map((t, i) => ({
                    code: t.name, name: t.name, weight: Math.max(10, 22 - i * 0.25), chg: parseD1(t), isTheme: true
                }));
                const groups = [];
                if (g1.length) groups.push({ sector: `🚀 초강세 급등 주도 테마 (${g1.length}개)`, weight: sumWeights(g1), stocks: g1 });
                if (g2.length) groups.push({ sector: `🔥 강세 수급 유입 테마 (${g2.length}개)`, weight: sumWeights(g2), stocks: g2 });
                if (g3.length) groups.push({ sector: `📈 완만한 상승 테마 (${g3.length}개)`, weight: sumWeights(g3), stocks: g3 });
                if (g4.length) groups.push({ sector: `⚖️ 보합 · 소폭 조정 테마 (${g4.length}개)`, weight: sumWeights(g4), stocks: g4 });
                if (g5.length) groups.push({ sector: `📉 약세 · 차익실현 테마 (${g5.length}개)`, weight: sumWeights(g5), stocks: g5 });
                if (g6.length) groups.push({ sector: `🔻 급락 · 과매도 조정 테마 (${g6.length}개)`, weight: sumWeights(g6), stocks: g6 });
                if (groups.length > 0) return groups;
            }
        }
        return sortSectorTreeByMarketCap(KR_SECTOR_TREE, false);
    }

    function sumWeights(arr) {
        return Math.round((arr || []).reduce((s, x) => s + (Number(x.weight) || 10), 0));
    }

    function renderTreemapHtml(containerWidthPx, containerHeightPx) {
        const isCompactView = window.innerWidth <= 768;
        const W_PX = Math.max(isCompactView ? 320 : 960, Number(containerWidthPx) || (isCompactView ? 360 : 1520));
        const H_PX = isCompactView
            ? Math.max(460, Number(containerHeightPx) || 560)
            : Math.max(760, Number(containerHeightPx) || homeState.heatmapHeight || 1280);
        const tree = buildActiveSectorTree();
        const notesMap = getSavedStockNotesMap();

        const sectorRects = computePixelTreemap(tree, 0, 0, W_PX, H_PX);

        return sectorRects.map(sec => {
            const secLeftPct = (sec.xPx / W_PX) * 100;
            const secTopPct = (sec.yPx / H_PX) * 100;
            const secWidthPct = (sec.wPx / W_PX) * 100;
            const secHeightPct = (sec.hPx / H_PX) * 100;

            const innerW = Math.max(40, sec.wPx);
            const innerH = Math.max(24, sec.hPx - 16);
            const stockRects = computePixelTreemap(sec.stocks || [], 0, 0, innerW, innerH);

            const tilesHtml = stockRects.map(st => {
                const bg = getHeatmapColor(st.chg);
                const sign = Number(st.chg) > 0 ? '+' : '';
                const chgStr = `${sign}${Number(st.chg).toFixed(2)}%`;

                const stLeftPct = (st.xPx / innerW) * 100;
                const stTopPct = (st.yPx / innerH) * 100;
                const stWidthPct = (st.wPx / innerW) * 100;
                const stHeightPct = (st.hPx / innerH) * 100;

                const minDim = Math.min(st.wPx, st.hPx);
                const tileArea = st.wPx * st.hPx;
                let nameSize = 11;
                let chgSize = 10;
                let showName = true;
                let showChg = true;

                if (minDim >= 115 && tileArea >= 18000) { nameSize = 19; chgSize = 14.5; }
                else if (minDim >= 80 && tileArea >= 8500) { nameSize = 15; chgSize = 12.5; }
                else if (minDim >= 56 && tileArea >= 4200) { nameSize = 12.5; chgSize = 10.5; }
                else if (minDim >= 38 && tileArea >= 2000) { nameSize = 11; chgSize = 9.5; }
                else if (st.wPx >= 42 && st.hPx >= 26) { nameSize = 9.8; chgSize = 8.6; }
                else if (st.wPx >= 32 && st.hPx >= 15) { nameSize = 9; showChg = false; }
                else { showName = false; showChg = false; }

                const priceLabel = st.isTheme
                    ? ''
                    : (homeState.heatmapTab === 'US'
                        ? (Number(st.price) > 0 ? `$${Number(st.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '')
                        : (Number(st.price) > 0 ? `${Math.round(Number(st.price)).toLocaleString()}원` : ''));
                const capLabel = st.isTheme
                    ? ''
                    : (homeState.heatmapTab === 'US'
                        ? (st.marcapB >= 1000 ? `$${(st.marcapB / 1000).toFixed(2)}T` : (st.marcapB > 0 ? `$${Math.round(st.marcapB)}B` : ''))
                        : (st.marcapEok >= 10000 ? `${(st.marcapEok / 10000).toFixed(1)}조` : (st.marcapEok > 0 ? `${Math.round(st.marcapEok).toLocaleString()}억` : '')));
                const pxInfo = priceLabel ? ` · 주가 ${priceLabel}` : '';
                const capInfo = capLabel ? ` · 시총 ${capLabel}` : '';
                const fullLabel = st.fullName ? `${st.fullName} (${st.name})` : st.name;
                const noteRec = !st.isTheme ? notesMap[String(st.code || '').trim().toUpperCase()] : null;
                const noteTags = (noteRec && Array.isArray(noteRec.tags)) ? noteRec.tags.filter(Boolean) : [];
                const noteMemo = (noteRec && noteRec.memo) ? String(noteRec.memo).trim() : '';
                const hasNote = Boolean(noteMemo || noteTags.length);
                const noteTipPart = hasNote ? ` · 📝 ${noteTags.join(' ')}${noteMemo ? (noteTags.length ? ' ' : '') + noteMemo : ''}` : '';
                const tip = `[${sec.sector}] ${fullLabel} · ${chgStr}${pxInfo}${capInfo}${noteTipPart}`;
                const showPriceInside = !st.isTheme && priceLabel && minDim >= 76 && tileArea >= 8500;
                const showCapInside = !st.isTheme && capLabel && minDim >= 104 && tileArea >= 14500;

                return `
                    <div class="mh-tm-tile"
                         data-tm-code="${esc(st.code)}"
                         data-tm-name="${esc(st.fullName || st.name)}"
                         data-tm-short="${esc(st.name)}"
                         data-tm-sector="${esc(sec.sector)}"
                         data-tm-theme="${st.isTheme ? '1' : '0'}"
                         data-tm-has-note="${hasNote ? '1' : '0'}"
                         title="${esc(tip)}"
                         style="left:${stLeftPct.toFixed(2)}%; top:${stTopPct.toFixed(2)}%; width:${stWidthPct.toFixed(2)}%; height:${stHeightPct.toFixed(2)}%; background:${bg};">
                        ${hasNote && st.wPx >= 36 && st.hPx >= 24 ? `<span class="mh-tm-note-dot" aria-hidden="true">📝</span>` : ''}
                        ${showName ? `<span class="tm-name" style="font-size:${nameSize}px;">${esc(st.name)}</span>` : ''}
                        ${showChg ? `<span class="tm-chg" style="font-size:${chgSize}px;">${chgStr}</span>` : ''}
                        ${showPriceInside ? `<span class="tm-px" style="font-size:10.5px; font-weight:700; opacity:0.92; font-family:monospace; margin-top:2px;">${esc(priceLabel)}</span>` : ''}
                        ${showCapInside ? `<span style="font-size:9.5px; opacity:0.74; font-family:monospace; margin-top:1px;">시총 ${esc(capLabel)}</span>` : ''}
                    </div>
                `;
            }).join('');

            return `
                <div class="mh-tm-sector" style="left:${secLeftPct.toFixed(2)}%; top:${secTopPct.toFixed(2)}%; width:${secWidthPct.toFixed(2)}%; height:${secHeightPct.toFixed(2)}%;">
                    <div class="mh-tm-sector-label">${esc(sec.sector)}</div>
                    <div class="mh-tm-sector-body">${tilesHtml}</div>
                </div>
            `;
        }).join('');
    }

    function extractCompanySummary(blocks) {
        if (!Array.isArray(blocks)) return '';
        const parts = [];
        for (let i = 0; i < blocks.length; i++) {
            const b = blocks[i];
            if (b && (b.type === 'paragraph' || b.type === 'callout') && b.text) {
                parts.push(String(b.text).trim());
                if (parts.join(' ').length >= 110) break;
            }
        }
        const s = parts.join(' ').replace(/\s+/g, ' ').trim();
        return s.length > 105 ? s.slice(0, 105) + '...' : s;
    }

    function renderCompanyReportsIntoSlot(posts) {
        const slot = document.getElementById('mh-company-reports-slot');
        if (!slot) return;
        if (!Array.isArray(posts) || posts.length === 0) {
            slot.style.display = 'none';
            return;
        }
        slot.style.display = '';
        const topPosts = posts.slice(0, 4);
        slot.innerHTML = `
            <div class="mh-sec-header">
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                    <h2 class="mh-sec-title">
                        <i class="ph-fill ph-article" style="color:#60a5fa;"></i>
                        <span>최신 심층 기업개요 · ICT/SMC 차트분석 리포트</span>
                    </h2>
                    <span class="mh-sec-sub">OpenDART 공시 재무 · 동종 피어 밸류에이션 · 2년 8대 스마트머니 차트</span>
                </div>
                <a href="/company/" class="al-pill-btn mh-open-company-all" style="text-decoration:none; display:inline-flex; align-items:center; gap:5px;">
                    전체 리포트 보기 (${posts.length}편) →
                </a>
            </div>
            <div class="mh-company-grid">
                ${topPosts.map(p => {
                    const pid = String(p.id || '');
                    const href = `/company/${encodeURIComponent(pid)}`;
                    const excerpt = extractCompanySummary(p.blocks);
                    return `
                        <a href="${href}" class="mh-company-card" data-comp-id="${esc(pid)}">
                            <div class="mh-company-card-meta">
                                <span class="mh-company-card-badge">기업분석</span>
                                <span>${esc(p.date || '')}</span>
                            </div>
                            <div class="mh-company-card-title">${esc(p.title || '')}</div>
                            <div class="mh-company-card-excerpt">${esc(excerpt)}</div>
                            <div class="mh-company-card-more">심층 리포트 읽기 →</div>
                        </a>
                    `;
                }).join('')}
            </div>
        `;
        slot.querySelectorAll('a.mh-company-card').forEach(a => {
            a.addEventListener('click', (e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                if (window.DajavataApp && typeof window.DajavataApp.openArticle === 'function') {
                    e.preventDefault();
                    window.DajavataApp.openArticle('company', a.getAttribute('data-comp-id'));
                }
            });
        });
        const allBtn = slot.querySelector('a.mh-open-company-all');
        if (allBtn) {
            allBtn.addEventListener('click', (e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                const li = document.querySelector('#insight-menu-list li[data-action="company"]');
                if (li) {
                    e.preventDefault();
                    li.click();
                }
            });
        }
    }

    function hydrateMainHomeCompanyReports() {
        if (Array.isArray(homeState.companyReportsCache) && homeState.companyReportsCache.length > 0) {
            renderCompanyReportsIntoSlot(homeState.companyReportsCache);
            return;
        }
        if (Array.isArray(window.allCompanyPosts) && window.allCompanyPosts.length > 0) {
            homeState.companyReportsCache = window.allCompanyPosts;
            renderCompanyReportsIntoSlot(homeState.companyReportsCache);
            return;
        }
        if (homeState.companyReportsFetching) return;
        homeState.companyReportsFetching = true;
        const doFetchCompanyReports = () => {
            fetch('data/company_db.json', { cache: 'no-cache' })
                .then(res => (res && res.ok ? res.json() : null))
                .then(data => {
                    homeState.companyReportsFetching = false;
                    if (data && Array.isArray(data.posts) && data.posts.length > 0) {
                        homeState.companyReportsCache = data.posts;
                        renderCompanyReportsIntoSlot(data.posts);
                    }
                })
                .catch(() => { homeState.companyReportsFetching = false; });
        };
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(doFetchCompanyReports, { timeout: 1200 });
        } else {
            setTimeout(doFetchCompanyReports, 350);
        }
    }

    function renderTreemapBreadthBarHtml(activeTree) {
        if (!Array.isArray(activeTree) || activeTree.length === 0) return '';
        let adv = 0, flat = 0, dec = 0;
        const secStats = [];
        activeTree.forEach(sec => {
            const list = Array.isArray(sec.stocks) ? sec.stocks : [];
            if (!list.length) return;
            let wSum = 0, chgWSum = 0;
            list.forEach(st => {
                const c = Number(st.chg) || 0;
                if (c > 0.05) adv += 1;
                else if (c < -0.05) dec += 1;
                else flat += 1;
                const w = Math.max(1, Number(st.weight) || 10);
                wSum += w;
                chgWSum += c * w;
            });
            secStats.push({
                sector: sec.sector || '',
                avgChg: wSum > 0 ? chgWSum / wSum : 0,
                count: list.length
            });
        });
        const total = adv + flat + dec;
        if (total === 0) return '';
        const advPct = (adv / total) * 100;
        const flatPct = (flat / total) * 100;
        const decPct = Math.max(0, 100 - advPct - flatPct);
        const sortedDesc = [...secStats].sort((a, b) => b.avgChg - a.avgChg);
        const topStrong = sortedDesc.slice(0, 2);
        const topWeak = [...secStats].sort((a, b) => a.avgChg - b.avgChg).slice(0, 2).filter(w => !topStrong.some(s => s.sector === w.sector));
        const fmtS = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

        return `
            <div class="mh-breadth-bar" id="mh-breadth-bar">
                <div class="mh-breadth-left">
                    <span class="mh-breadth-counts">
                        <b class="mh-bc-up">상승 ${adv}</b>
                        <span class="mh-bc-sep">·</span>
                        <b class="mh-bc-flat">보합 ${flat}</b>
                        <span class="mh-bc-sep">·</span>
                        <b class="mh-bc-dn">하락 ${dec}</b>
                    </span>
                    <div class="mh-breadth-track" title="상승 ${advPct.toFixed(1)}% · 보합 ${flatPct.toFixed(1)}% · 하락 ${decPct.toFixed(1)}%">
                        <span class="mh-bt-up" style="width:${advPct.toFixed(1)}%;"></span>
                        <span class="mh-bt-flat" style="width:${flatPct.toFixed(1)}%;"></span>
                        <span class="mh-bt-dn" style="width:${decPct.toFixed(1)}%;"></span>
                    </div>
                </div>
                <div class="mh-breadth-sectors">
                    ${topStrong.map(s => `<button type="button" class="mh-bs-pill strong" data-mh-sec-pick="${esc(s.sector)}" title="클릭하여 히트맵에서 해당 업종 강조">🔥 ${esc(s.sector)} <b>${fmtS(s.avgChg)}</b></button>`).join('')}
                    ${topWeak.map(s => `<button type="button" class="mh-bs-pill weak" data-mh-sec-pick="${esc(s.sector)}" title="클릭하여 히트맵에서 해당 업종 강조">🧊 ${esc(s.sector)} <b>${fmtS(s.avgChg)}</b></button>`).join('')}
                </div>
            </div>
        `;
    }

    function applyTreemapSearchHighlight(box) {
        const vp = box && box.querySelector('#mh-treemap-viewport');
        if (!vp) return;
        const q = String(homeState.treemapSearch || '').trim().toLowerCase();
        const cntEl = box.querySelector('#mh-treemap-search-cnt');
        const clrBtn = box.querySelector('#mh-treemap-search-clear');
        if (clrBtn) clrBtn.style.display = q ? 'inline-flex' : 'none';
        if (!q) {
            vp.classList.remove('mh-tm-search-mode');
            vp.querySelectorAll('.mh-tm-tile.mh-tm-match').forEach(t => t.classList.remove('mh-tm-match'));
            if (cntEl) cntEl.textContent = '';
            return;
        }
        vp.classList.add('mh-tm-search-mode');
        let matched = 0;
        vp.querySelectorAll('.mh-tm-tile').forEach(t => {
            const hay = (
                (t.getAttribute('data-tm-code') || '') + ' ' +
                (t.getAttribute('data-tm-name') || '') + ' ' +
                (t.getAttribute('data-tm-short') || '') + ' ' +
                (t.getAttribute('data-tm-sector') || '')
            ).toLowerCase();
            if (hay.includes(q)) {
                t.classList.add('mh-tm-match');
                matched += 1;
            } else {
                t.classList.remove('mh-tm-match');
            }
        });
        if (cntEl) cntEl.textContent = `${matched}건`;
    }

    // [v160 P1-04] True visibility check: #main-home-dashboard AND its parent #default-view-container must both be visible
    function isMainHomeVisible(elArg) {
        const box = elArg || document.getElementById('main-home-dashboard');
        if (!box || box.style.display === 'none') return false;
        const def = document.getElementById('default-view-container');
        if (def && def.style.display === 'none') return false;
        return true;
    }

    function renderMainHomeDashboard() {
        const box = document.getElementById('main-home-dashboard');
        if (!box) return;

        syncMainHomeLivePrices(false);

        const grp = INDEX_GROUPS[homeState.indexRegion] || INDEX_GROUPS.GLOBAL;
        const activeTree = buildActiveSectorTree();
        const totalTilesCount = activeTree.reduce((s, sec) => s + (sec.stocks ? sec.stocks.length : 0), 0);
        const isCompactView = window.innerWidth <= 768;
        const estWidth = isCompactView
            ? Math.max(320, (box.clientWidth || window.innerWidth) - 24)
            : Math.max(1050, (box.clientWidth || window.innerWidth - 310) - 44);
        const hmHeight = isCompactView ? 560 : (homeState.heatmapHeight || 1280);
        const syncLiveTag = homeState.liveSyncStarted ? ' · LIVE' : '';
        const syncTimeBadge = homeState.indicesUpdatedAt
            ? `<span style="font-size:11px; color:#34d399; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.3); padding:2px 8px; border-radius:999px; font-family:monospace;">기준 ${esc(homeState.indicesUpdatedAt.slice(0, 16))} KST${syncLiveTag}</span>`
            : '';
        const liveRefreshBtn = `<button type="button" id="mh-btn-live-refresh" class="al-pill-btn" style="padding:3px 10px; font-size:11px; border:1px solid rgba(56,189,248,0.35); border-radius:999px;" ${homeState.liveSyncInFlight ? 'disabled' : ''}>${homeState.liveSyncInFlight ? '⏳ 동기화 중...' : '↻ 실시간 갱신'}</button>`;

        const getSavedSlotH = (k, defH) => {
            try {
                const v = Number(sessionStorage.getItem(k));
                if (Number.isFinite(v) && v >= 24 && v <= 420) return Math.round(v);
            } catch (e) {}
            return defH;
        };
        const isMobView = window.innerWidth <= 768;
        const tickerReserveH = getSavedSlotH('dj_mh_h_ticker', isMobView ? 64 : 54);
        const dailyReserveH = getSavedSlotH('dj_mh_h_daily', isMobView ? 128 : 84);
        const pulseReserveH = getSavedSlotH('dj_mh_h_pulse', isMobView ? 74 : 57);
        let isObDismissedSync = false;
        try { isObDismissedSync = localStorage.getItem('dajavata_onboarded_v1') === '1'; } catch (e) {}
        const onboardReserveH = isObDismissedSync
            ? 32
            : getSavedSlotH('dj_mh_h_onboard', isMobView ? 172 : 44);

        box.innerHTML = `
            <!-- [0-A단 / v199 P01] 초경량 실시간 속보 1줄 티커 바 (사전 높이 예약으로 초기 CLS 방지) -->
            <div id="mh-news-ticker-slot" style="min-height:${tickerReserveH}px;"></div>

            <!-- [0단 / v199 P01] AI 데일리 마감/모닝 시황 브리핑 배너 (사전 높이 예약으로 초기 CLS 방지) -->
            <div id="mh-daily-ai-slot" style="min-height:${dailyReserveH}px;"></div>

            <!-- [0-B단 / v199 P01] 거시 국면 펄스 바 + 연속 마켓체크 스트릭 (사전 높이 예약) -->
            <div id="mh-macro-pulse-slot" style="min-height:${pulseReserveH}px;"></div>

            <!-- [0-C단] 오늘의 우선 점검 큐 (U-6 · 관찰 항목 0건 시 완전 숨김) -->
            <div id="mh-morning-triage-slot" style="display:none;"></div>

            <!-- [0-D단 / v140 Upgrade 2 / v233 A06] 첫 방문자 30초 빠른 시작 온보딩 바 (사전 높이 예약으로 모바일 CLS 방지) -->
            <div id="mh-onboarding-slot" style="min-height:${onboardReserveH}px;"></div>

            <!-- [1단] 당일 실시간 국내·글로벌 주요 증시 상황판 (참고 이미지 2 스타일) -->
            <div class="mh-section-block">
                <div class="mh-sec-header" style="flex-direction:column; align-items:stretch; gap:8px;">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                            <h2 class="mh-sec-title">
                                <i class="ph-fill ph-chart-line-up" style="color:#38bdf8;"></i>
                                <span>실시간 글로벌 · 국내 주요 증시 상황판</span>
                            </h2>
                            <span class="mh-sec-sub" style="font-size:11.5px; color:#94a3b8;">한국(KST) · 미국(ET) · 유럽(CET) 현지 거래소 개장 시간 자동 연동</span>
                        </div>
                        <div class="al-pill-group">
                            <button type="button" class="al-pill-btn ${homeState.indexRegion === 'GLOBAL' ? 'active' : ''}" data-mh-idx-region="GLOBAL">
                                🇰🇷·🇺🇸 한·미·글로벌 대표 지수
                            </button>
                            <button type="button" class="al-pill-btn ${homeState.indexRegion === 'EUROPE' ? 'active' : ''}" data-mh-idx-region="EUROPE">
                                🇪🇺 유럽 주요 증시 상황판
                            </button>
                        </div>
                    </div>
                    <div class="mh-sec-status-row" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-height:28px;">
                        ${syncTimeBadge}
                        ${(() => {
                            const cdTxt = buildHolidayAwareCountdownText();
                            return cdTxt ? `<span id="mh-session-countdown-pill" class="mh-cmd-chip is-info" title="KRX·NYSE 2026~2027 공식 휴장일 및 특별개장(10:00) 자동 반영">${esc(cdTxt)}</span>` : '';
                        })()}
                        ${liveRefreshBtn}
                    </div>
                </div>

                <!-- 상단 4대 미니 스파크라인 지수 카드 -->
                <div class="mh-idx-top-grid">
                    ${grp.featured.map(item => renderFeaturedIndexCard(item)).join('')}
                </div>

                <!-- 하단 1대 미니 스파크라인 카드 + 3대 2x2 페어 지수 카드 (총 12개 세부 지수) -->
                <div class="mh-idx-bottom-grid">
                    ${renderFeaturedIndexCard(grp.bottomLeft)}
                    ${grp.pairs.map(pairArr => `
                        <div class="mh-idx-card" style="padding:10px;">
                            <div class="mh-idx-pair-grid">
                                ${pairArr.map(p => {
                                    const miniChartMap = { DOW: 'DIA', RUT: 'IWM', GOLD: 'GLD', WTI: 'USO' };
                                    const miniMacroSet = { US10Y: 1, USDKRW: 1 };
                                    const mAttr = (p.id && miniChartMap[p.id])
                                        ? ` data-mh-drill-chart="${miniChartMap[p.id]}" data-mh-drill-name="${esc(p.name)}" title="클릭하여 대표 ETF(${miniChartMap[p.id]}) AI 차트 열기"`
                                        : ((p.id && miniMacroSet[p.id])
                                            ? ` data-mh-drill-macro="1" title="클릭하여 퀀트 허브 거시·금리·환율(Money Flow) 대시보드 열기"`
                                            : '');
                                    return `
                                    <div class="mh-idx-mini-cell"${mAttr}>
                                        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                                            <span style="font-size:11.5px; font-weight:800; color:#e2e8f0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                                ${p.flag} ${esc(p.name)}
                                            </span>
                                            ${renderStatusBadgeHtml(p.mktType, p.apiStatus, true)}
                                        </div>
                                        <div style="font-size:15.5px; font-weight:900; color:#f8fafc;">${esc(p.price)}</div>
                                        <div style="font-size:11px; font-weight:800; color:${p.up ? (document.body.classList.contains('global-colors-theme') ? '#10b981' : '#f43f5e') : (document.body.classList.contains('global-colors-theme') ? '#ef4444' : '#38bdf8')};">${esc(p.chgText)}</div>
                                        <div style="font-size:10px; color:#64748b;">${esc(p.sub)}</div>
                                    </div>
                                `;
                                }).join('')}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>

            <!-- [U-05 / v149 P1-11·12·15 / S2] 내 포트폴리오 모닝 트리아지 (공식 워치리스트 키 + 단일 킬스위치·의무보유 평가기 연동) -->
            <div id="mh-portfolio-triage-slot"></div>

            <!-- [2단] 당일 실시간 업종별 시가총액 히트맵 (참고 이미지 1 스타일 · 마우스 스크롤 대형 화면) -->
            <div class="mh-section-block">
                <div class="mh-sec-header">
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <h2 class="mh-sec-title">
                            <i class="ph-fill ${homeState.heatmapTab === 'RRG' ? 'ph-compass' : 'ph-squares-four'}" style="color:${homeState.heatmapTab === 'RRG' ? '#10b981' : '#f43f5e'};"></i>
                            <span>${homeState.heatmapTab === 'RRG'
                                ? '4사분면 자금 순환 레이더 (RRG · 선도/개선/약화/침체)'
                                : `당일 실시간 업종별 시가총액 히트맵 · 시총순 정렬 (총 ${totalTilesCount}개 ${homeState.heatmapTab === 'THEME' ? '테마' : '종목'})`}</span>
                        </h2>
                        <span style="font-size:12px; color:#94a3b8;">${homeState.heatmapTab === 'RRG'
                            ? '중기 상대강도(X축) × 단기 수급 모멘텀(Y축)으로 자금 이동 방향을 포착합니다 · 점/카드를 클릭하면 해당 테마로 이동합니다'
                            : '업종별 + 시가총액순 자동 정렬 · 박스를 클릭하면 상세 차트·수급 브리핑이 즉시 열립니다'}</span>
                    </div>

                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        ${homeState.heatmapTab !== 'RRG' ? `
                            <div class="mh-legend-bar">
                                <span class="mh-legend-chip" style="background:${document.body.classList.contains('global-colors-theme') ? '#dc2626' : '#1565c0'};">-3%↓</span>
                                <span class="mh-legend-chip" style="background:${document.body.classList.contains('global-colors-theme') ? '#991b1b' : '#1d4c91'};">-1%</span>
                                <span class="mh-legend-chip" style="background:#2c3242;">0%</span>
                                <span class="mh-legend-chip" style="background:${document.body.classList.contains('global-colors-theme') ? '#0f766e' : '#bd292a'};">+1%</span>
                                <span class="mh-legend-chip" style="background:${document.body.classList.contains('global-colors-theme') ? '#059669' : '#e92928'};">+3%↑</span>
                            </div>

                            <div class="al-pill-group" title="히트맵 세로 높이 조절">
                                <button type="button" class="al-pill-btn ${hmHeight === 920 ? 'active' : ''}" data-mh-hm-height="920" style="padding:4px 9px; font-size:11.5px;">한눈에 (920px)</button>
                                <button type="button" class="al-pill-btn ${hmHeight === 1280 ? 'active' : ''}" data-mh-hm-height="1280" style="padding:4px 9px; font-size:11.5px;">대형 (1,280px)</button>
                                <button type="button" class="al-pill-btn ${hmHeight === 1680 ? 'active' : ''}" data-mh-hm-height="1680" style="padding:4px 9px; font-size:11.5px;">초대형 (1,680px)</button>
                            </div>
                            <button type="button" class="al-pill-btn ${homeState.highlightMyTickers ? 'active' : ''}" id="mh-btn-my-highlight" style="padding:4px 10px; font-size:11.5px; border:1px solid rgba(245,158,11,0.45);" title="워치리스트·시나리오·관심종목에 등록된 타일만 금색 테두리로 강조">
                                ⭐ 내 종목 강조
                            </button>
                            <button type="button" class="al-pill-btn ${homeState.highlightMyNotes ? 'active' : ''}" id="mh-btn-my-notes" style="padding:4px 10px; font-size:11.5px; border:1px solid rgba(16,185,129,0.45);" title="종목 브리핑에서 내 메모·태그를 남긴 타일만 에메랄드 테두리로 강조">
                                📝 내 메모 종목
                            </button>
                            <button type="button" class="al-pill-btn mh-ec-toggle-btn" id="mh-tm-echarts-toggle" aria-pressed="false" style="padding:4px 10px; font-size:11.5px; border:1px solid rgba(56,189,248,0.45);" title="Apache ECharts 60fps 업종 드릴다운 트리맵 모드로 전환">
                                ⚡ ECharts 드릴다운
                            </button>
                            <div class="mh-tm-search-wrap">
                                <input type="text" id="mh-treemap-search" class="mh-tm-search-input" value="${esc(homeState.treemapSearch || '')}" placeholder="🔍 히트맵 검색 (종목·티커·업종)" autocomplete="off">
                                <span id="mh-treemap-search-cnt" class="mh-tm-search-cnt"></span>
                                <button type="button" id="mh-treemap-search-clear" class="mh-tm-search-clear" style="display:${homeState.treemapSearch ? 'inline-flex' : 'none'};" aria-label="검색 지우기">×</button>
                            </div>
                        ` : ''}

                        <div class="al-pill-group">
                            <button type="button" class="al-pill-btn ${homeState.heatmapTab === 'KR' ? 'active' : ''}" data-mh-hm-tab="KR">
                                🇰🇷 국장 업종별 (시총순)
                            </button>
                            <button type="button" class="al-pill-btn ${homeState.heatmapTab === 'US' ? 'active' : ''}" data-mh-hm-tab="US">
                                🇺🇸 미장 섹터별 (시총순)
                            </button>
                            <button type="button" class="al-pill-btn ${homeState.heatmapTab === 'THEME' ? 'active' : ''}" data-mh-hm-tab="THEME">
                                🔥 주도 테마별 (${Array.isArray(window.allThemes) && window.allThemes.length > 0 ? window.allThemes.length : 265})
                            </button>
                            <button type="button" class="al-pill-btn ${homeState.heatmapTab === 'RRG' ? 'active' : ''}" data-mh-hm-tab="RRG">
                                🧭 자금 순환 레이더 (RRG)
                            </button>
                        </div>
                    </div>
                </div>

                ${homeState.heatmapTab === 'RRG'
                    ? `<div id="mh-rrg-viewport">${renderRrgRotationHtml()}</div>`
                    : `${(() => { window._dajavataLastTreemapData = { tab: homeState.heatmapTab, tree: activeTree, searchQuery: homeState.treemapSearch || '', highlightMine: !!homeState.highlightMyTickers, highlightNotes: !!homeState.highlightMyNotes }; return ''; })()}${renderTreemapBreadthBarHtml(activeTree)}<div id="mh-tm-echarts-box" style="display:none; width:100%; height:${hmHeight}px; border-radius:10px; overflow:hidden; margin-top:6px;"></div><div class="mh-treemap-viewport" id="mh-treemap-viewport" style="height:${hmHeight}px;">${renderTreemapHtml(estWidth, hmHeight)}</div>`
                }
            </div>

            <!-- [3단] 최신 심층 기업개요 및 ICT·SMC 차트분석 리포트 (홈 → 리포트 직통 내부 링크) -->
            <div class="mh-section-block" id="mh-company-reports-slot"></div>
        `;

        hydrateMainHomeCompanyReports();
        renderMainHomePortfolioTriageStrip();

        // 이벤트 바인딩
        const mhRefreshBtn = box.querySelector('#mh-btn-live-refresh');
        if (mhRefreshBtn) {
            mhRefreshBtn.addEventListener('click', () => {
                mhRefreshBtn.disabled = true;
                mhRefreshBtn.textContent = '⏳ 동기화 중...';
                homeState.liveSyncStarted = false;
                homeState.liveRetryCount = 0;
                syncMainHomeLivePrices(true);
                loadDailyAiBriefingBanner(true);
            });
        }

        box.querySelectorAll('[data-mh-idx-region]').forEach(btn => {
            btn.addEventListener('click', () => {
                homeState.indexRegion = btn.getAttribute('data-mh-idx-region');
                renderMainHomeDashboard();
            });
        });

        box.querySelectorAll('[data-mh-hm-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                homeState.heatmapTab = btn.getAttribute('data-mh-hm-tab');
                renderMainHomeDashboard();
            });
        });

        box.querySelectorAll('[data-mh-hm-height]').forEach(btn => {
            btn.addEventListener('click', () => {
                homeState.heatmapHeight = Number(btn.getAttribute('data-mh-hm-height')) || 1280;
                renderMainHomeDashboard();
            });
        });

        // [Package H-2] 히트맵 내 관심종목 강조 토글
        const myHlBtn = box.querySelector('#mh-btn-my-highlight');
        // [v232 UP-9] 1-click drill-in on Main Home Featured & Mini Index Cards
        box.querySelectorAll('[data-mh-drill-chart]').forEach(cardEl => {
            cardEl.addEventListener('click', (ev) => {
                if (ev.target && ev.target.closest('button, a')) return;
                const sym = cardEl.getAttribute('data-mh-drill-chart');
                const nm = cardEl.getAttribute('data-mh-drill-name') || sym;
                if (sym && typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(sym, nm);
                }
            });
        });
        box.querySelectorAll('[data-mh-drill-macro="1"]').forEach(cellEl => {
            cellEl.addEventListener('click', (ev) => {
                if (ev.target && ev.target.closest('button, a')) return;
                const go = () => {
                    if (window.QuantHub && typeof window.QuantHub.navigate === 'function') window.QuantHub.navigate('quant-money-flow');
                };
                if (typeof window.ensureQuantHubLoaded === 'function') Promise.resolve(window.ensureQuantHubLoaded()).then(go);
                else go();
            });
        });
        if (myHlBtn) {
            myHlBtn.addEventListener('click', () => {
                homeState.highlightMyTickers = !homeState.highlightMyTickers;
                if (homeState.highlightMyTickers) homeState.highlightMyNotes = false;
                renderMainHomeDashboard();
            });
        }
        // [U6] 히트맵 내 메모·태그 종목 강조 토글
        const myNotesBtn = box.querySelector('#mh-btn-my-notes');
        if (myNotesBtn) {
            myNotesBtn.addEventListener('click', () => {
                homeState.highlightMyNotes = !homeState.highlightMyNotes;
                if (homeState.highlightMyNotes) homeState.highlightMyTickers = false;
                renderMainHomeDashboard();
            });
        }
        if (homeState.highlightMyNotes) {
            const vpN = box.querySelector('#mh-treemap-viewport');
            if (vpN) {
                const notedTiles = vpN.querySelectorAll('.mh-tm-tile[data-tm-has-note="1"]');
                if (notedTiles.length > 0) {
                    vpN.classList.add('mh-tm-notes-mode');
                    notedTiles.forEach(t => t.classList.add('mh-tm-is-noted'));
                } else {
                    notify('저장된 종목 메모가 아직 없습니다. 종목을 클릭해 브리핑 모달에서 한 줄 메모/태그를 남겨보세요.');
                }
            }
        }
        if (homeState.highlightMyTickers) {
            const vp = box.querySelector('#mh-treemap-viewport');
            if (vp) {
                const mySet = new Set();
                try {
                    const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                    if (Array.isArray(wl)) wl.forEach(w => { if (w.code) mySet.add(String(w.code).toUpperCase()); if (w.name) mySet.add(String(w.name).toUpperCase()); });
                } catch (e) {}
                try {
                    const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                    if (tdb && Array.isArray(tdb.plans)) {
                        tdb.plans.forEach(p => {
                            if (!p || p.isSample === true || p.id === 'plan-sample-1') return;
                            if (p.status && p.status !== '진행중' && p.status !== '초안') return;
                            if (p.stockCode) mySet.add(String(p.stockCode).toUpperCase());
                            if (p.stockName) mySet.add(String(p.stockName).toUpperCase());
                        });
                    }
                } catch (e) {}
                try {
                    const nw = JSON.parse(localStorage.getItem('dajavata_news_watch_v1') || '[]');
                    if (Array.isArray(nw)) nw.forEach(t => mySet.add(String(t).toUpperCase()));
                } catch (e) {}
                if (mySet.size > 0) {
                    vp.classList.add('mh-tm-my-mode');
                    vp.querySelectorAll('.mh-tm-tile').forEach(t => {
                        const cd = String(t.getAttribute('data-tm-code') || '').toUpperCase();
                        const nm = String(t.getAttribute('data-tm-name') || '').toUpperCase();
                        if (mySet.has(cd) || mySet.has(nm)) t.classList.add('mh-tm-is-mine');
                    });
                }
            }
        }
        // [v140 Upgrade 2 / v200 Q1] 첫 방문자 30초 목적별 빠른 시작 가이드 (오늘 급등 배경 · 내 종목 진단 · 블라인드 리플레이 · 접기/복원 기억)
        const obSlot = box.querySelector('#mh-onboarding-slot');
        if (obSlot) {
            const renderOnboardingSlot = () => {
                let dismissed = false;
                try { dismissed = localStorage.getItem('dajavata_onboarded_v1') === '1'; } catch (e) {}
                if (dismissed) {
                    obSlot.innerHTML = `
                        <div style="display:flex; justify-content:flex-end; margin-bottom:6px;">
                            <button type="button" class="mh-onboard-chip" id="mh-ob-restore" style="font-size:11px; padding:3px 9px;" title="첫 30초 빠른 시작 가이드 다시 열기">⚡ 30초 빠른 시작 다시 열기</button>
                        </div>
                    `;
                    const resBtn = obSlot.querySelector('#mh-ob-restore');
                    obSlot.style.minHeight = '32px';
                    if (resBtn) resBtn.addEventListener('click', () => {
                        try { localStorage.removeItem('dajavata_onboarded_v1'); } catch (e) {}
                        renderOnboardingSlot();
                    });
                    return;
                }
                obSlot.innerHTML = `
                    <div class="mh-onboard-bar" id="mh-onboard-bar" role="region" aria-label="30초 빠른 시작 가이드">
                        <div class="mh-onboard-left">
                            <span class="mh-onboard-badge">⚡ 30초 빠른 시작</span>
                            <span class="mh-onboard-title">무회원·무료로 오늘 급등 배경·내 종목 진단·블라인드 차트 연습을 바로 시작하세요</span>
                        </div>
                        <div class="mh-onboard-actions">
                            <button type="button" class="mh-onboard-chip primary" id="mh-ob-quick-diag">🔎 내 종목 10초 진단 (Ctrl+K)</button>
                            <button type="button" class="mh-onboard-chip" data-ob-preset="theme">🔥 오늘 급등 배경·주도테마</button>
                            <button type="button" class="mh-onboard-chip" data-ob-preset="replay">🙈 블라인드 리플레이 체험</button>
                            <button type="button" class="mh-onboard-chip" data-ob-preset="swing">⚡ 단타·스윙 차트</button>
                            <button type="button" class="mh-onboard-chip" data-ob-preset="us">💎 미국주식·ETF</button>
                            <button type="button" class="mh-onboard-close" id="mh-ob-dismiss" title="닫기 (나중에 다시 열기 가능)" aria-label="온보딩 가이드 닫기">✕</button>
                        </div>
                    </div>
                `;
                const saveHomeScroll = () => {
                    try { sessionStorage.setItem('dj_mh_return_scroll', String(Math.round(window.scrollY || 0))); } catch (e) {}
                };
                try {
                    const obH = Math.round(obSlot.getBoundingClientRect().height || 0);
                    if (obH >= 40 && obH <= 420) sessionStorage.setItem('dj_mh_h_onboard', String(obH));
                } catch (e) {}
                const diagBtn = obSlot.querySelector('#mh-ob-quick-diag');
                if (diagBtn) diagBtn.addEventListener('click', () => {
                    saveHomeScroll();
                    if (window.DajavataPro && typeof window.DajavataPro.openCommandPalette === 'function') {
                        window.DajavataPro.openCommandPalette();
                    }
                });
                obSlot.querySelectorAll('[data-ob-preset]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        saveHomeScroll();
                        const mode = btn.getAttribute('data-ob-preset');
                        if (mode === 'replay') {
                            const li = document.querySelector('#scanner-menu-list li[data-action="chart-scanner"]');
                            if (li) li.click();
                            const rpNavSeq = Number(window._dajavataNavSeq || 0);
                            let tries = 0;
                            const waitRp = setInterval(() => {
                                tries++;
                                const scBox = document.getElementById('chart-scanner-container');
                                const scVis = !!(scBox && getComputedStyle(scBox).display !== 'none');
                                if (Number(window._dajavataNavSeq || 0) !== rpNavSeq || (tries > 2 && !scVis)) {
                                    clearInterval(waitRp);
                                    return;
                                }
                                const st = window.ChartScanner && typeof window.ChartScanner.getState === 'function' ? window.ChartScanner.getState() : null;
                                if (scVis && st && Array.isArray(st.currentCandles) && st.currentCandles.length >= 60 && typeof window.ChartScanner.startBarReplay === 'function') {
                                    clearInterval(waitRp);
                                    const lo = Math.floor(st.currentCandles.length * 0.35);
                                    const hi = Math.floor(st.currentCandles.length * 0.72);
                                    const idx = lo + Math.floor(Math.random() * Math.max(1, hi - lo));
                                    window.ChartScanner.startBarReplay(idx);
                                    setTimeout(() => {
                                        if (Number(window._dajavataNavSeq || 0) !== rpNavSeq) return;
                                        const sc2 = document.getElementById('chart-scanner-container');
                                        if (!sc2 || getComputedStyle(sc2).display === 'none') return;
                                        const bBtn = document.getElementById('tv2-rp-blind-btn');
                                        if (bBtn && !document.body.classList.contains('tv2-replay-blind')) bBtn.click();
                                    }, 220);
                                } else if (tries >= 30) {
                                    clearInterval(waitRp);
                                }
                            }, 350);
                        } else if (mode === 'swing') {
                            const li = document.querySelector('#scanner-menu-list li[data-action="chart-scanner"]');
                            if (li) li.click();
                        } else if (mode === 'theme') {
                            const li = document.querySelector('#theme-menu-list li[data-action="rising"]');
                            if (li) li.click();
                        } else if (mode === 'us') {
                            // [v153 P2-09] Navigate directly to US ETF Finder without triggering a wasted 1.15MB KR fetch first
                            if (window.ChartScanner && typeof window.ChartScanner.hide === 'function') window.ChartScanner.hide();
                            if (window.QuantHub && typeof window.QuantHub.navigate === 'function') {
                                window.QuantHub.navigate('quant-etf-finder', { market: 'US' });
                            } else {
                                const li = document.querySelector('#quant-menu-list li[data-action="quant-etf-finder"]');
                                if (li) li.click();
                            }
                        }
                    });
                });
                const disBtn = obSlot.querySelector('#mh-ob-dismiss');
                if (disBtn) disBtn.addEventListener('click', () => {
                    try { localStorage.setItem('dajavata_onboarded_v1', '1'); } catch (e) {}
                    renderOnboardingSlot();
                });
            };
            renderOnboardingSlot();
        }

        // [U3 #10] 히트맵 즉시 검색 하이라이터 + 업종 펄스 클릭 연동
        const tmSearchInput = box.querySelector('#mh-treemap-search');
        const tmSearchClear = box.querySelector('#mh-treemap-search-clear');
        const syncEchartsTreemapIfOpen = (focusSec) => {
            try {
                const ecBox = box.querySelector('#mh-tm-echarts-box');
                if (window._dajavataLastTreemapData) {
                    window._dajavataLastTreemapData.searchQuery = homeState.treemapSearch || '';
                    window._dajavataLastTreemapData.highlightMine = !!homeState.highlightMyTickers;
                    window._dajavataLastTreemapData.highlightNotes = !!homeState.highlightMyNotes;
                    if (focusSec !== undefined) window._dajavataLastTreemapData.focusSector = focusSec || '';
                }
                if (ecBox && ecBox.style.display !== 'none' && window.DajavataVisualV157 && typeof window.DajavataVisualV157.renderTreemapECharts === 'function') {
                    window.DajavataVisualV157.renderTreemapECharts(ecBox);
                }
            } catch (e) {}
        };
        if (tmSearchInput) {
            tmSearchInput.addEventListener('compositionstart', () => { homeState.treemapComposing = true; });
            tmSearchInput.addEventListener('compositionend', () => {
                homeState.treemapComposing = false;
                homeState.treemapSearch = tmSearchInput.value;
                applyTreemapSearchHighlight(box);
                syncEchartsTreemapIfOpen('');
            });
            tmSearchInput.addEventListener('input', () => {
                homeState.treemapSearch = tmSearchInput.value;
                if (homeState.treemapComposing) return;
                applyTreemapSearchHighlight(box);
                syncEchartsTreemapIfOpen('');
            });
        }
        if (tmSearchInput) {
            tmSearchInput.addEventListener('blur', () => {
                homeState.treemapComposing = false;
                if (homeState.pendingMainHomeRefresh) {
                    setTimeout(() => {
                        if (!isMainHomeSearchFocused() && homeState.pendingMainHomeRefresh) {
                            renderMainHomeDashboardSafe(false);
                        }
                    }, 120);
                }
            });
            tmSearchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    const firstMatch = box.querySelector('#mh-treemap-viewport .mh-tm-tile.mh-tm-match');
                    if (firstMatch) {
                        e.preventDefault();
                        firstMatch.click();
                    }
                } else if (e.key === 'Escape') {
                    homeState.treemapSearch = '';
                    tmSearchInput.value = '';
                    applyTreemapSearchHighlight(box);
                    syncEchartsTreemapIfOpen('');
                }
            });
            if (homeState.treemapSearch) applyTreemapSearchHighlight(box);
        }
        if (tmSearchClear && tmSearchInput) {
            tmSearchClear.addEventListener('click', () => {
                homeState.treemapSearch = '';
                tmSearchInput.value = '';
                applyTreemapSearchHighlight(box);
                syncEchartsTreemapIfOpen('');
                tmSearchInput.focus();
            });
        }
        // [v163 HOM-02] Bind real [data-mh-sec-pick] chips to BOTH CSS treemap and ECharts drilldown
        box.querySelectorAll('[data-mh-sec-pick]').forEach(btn => {
            btn.addEventListener('click', () => {
                const secName = btn.getAttribute('data-mh-sec-pick') || '';
                const nextQ = (homeState.treemapSearch || '').trim() === secName ? '' : secName;
                homeState.treemapSearch = nextQ;
                if (tmSearchInput) tmSearchInput.value = nextQ;
                applyTreemapSearchHighlight(box);
                syncEchartsTreemapIfOpen(nextQ);
            });
        });

        scheduleMainHomeMacroPulse();
        scheduleMainHomeMorningTriage();

        box.querySelectorAll('.mh-tm-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                const code = tile.getAttribute('data-tm-code');
                const name = tile.getAttribute('data-tm-name');
                const isTheme = tile.getAttribute('data-tm-theme') === '1';

                if (isTheme) {
                    if (window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                        window.DajavataApp.openTheme(name);
                    }
                    return;
                }

                if (typeof window.openStockBriefingModal === 'function') {
                    if (!isUsSafe(code)) {
                        let found = (window.allStocks || []).find(s => s && s.code === code);
                        let hmStock = null;
                        KR_SECTOR_TREE.forEach(sec => {
                            sec.stocks.forEach(st => { if (st.code === code) hmStock = st; });
                        });
                        if (found || hmStock) {
                            const mergedStock = {
                                ...(found || { code, name }),
                                code,
                                name: (found && found.name) || name,
                                current_price: (hmStock && hmStock.price) || (found && found.current_price) || 0,
                                day1: (hmStock && hmStock.chg != null) ? hmStock.chg : (found ? found.day1 : 0)
                            };
                            window.openStockBriefingModal(mergedStock);
                            return;
                        }
                    } else {
                        let usStock = null;
                        US_SECTOR_TREE.forEach(sec => {
                            sec.stocks.forEach(st => { if (st.code === code) usStock = st; });
                        });
                        window.openStockBriefingModal({
                            code,
                            name: (usStock && (usStock.fullName || usStock.name)) || name || code,
                            market: 'US MARKET',
                            isOverseas: true,
                            current_price: (usStock && usStock.price) || 0,
                            day1: (usStock && usStock.chg != null) ? usStock.chg : 0
                        });
                        return;
                    }
                }
                if (typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(code, name);
                }
            });
        });

        box.querySelectorAll('[data-rrg-theme]').forEach(el => {
            el.addEventListener('click', () => {
                const tName = el.getAttribute('data-rrg-theme');
                if (tName && window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                    window.DajavataApp.openTheme(tName);
                }
            });
        });

        const rrgTip = box.querySelector('#mh-rrg-hover-tip');
        if (rrgTip) {
            const tipParent = rrgTip.parentElement;
            const positionTip = (ev) => {
                if (!ev || !tipParent) return;
                const rect = tipParent.getBoundingClientRect();
                const tipW = rrgTip.offsetWidth || 260;
                const x = Math.min(Math.max(8, rect.width - tipW - 8), Math.max(8, ev.clientX - rect.left + 14));
                const y = Math.max(8, ev.clientY - rect.top - 52);
                rrgTip.style.left = `${x}px`;
                rrgTip.style.top = `${y}px`;
            };
            box.querySelectorAll('circle.mh-rrg-dot').forEach(dot => {
                dot.addEventListener('mouseenter', (ev) => {
                    const nm = dot.getAttribute('data-rrg-theme') || '';
                    const qd = dot.getAttribute('data-rrg-quad') || '';
                    const d1 = dot.getAttribute('data-rrg-d1') || '';
                    const d3 = dot.getAttribute('data-rrg-d3') || '';
                    const rel = dot.getAttribute('data-rrg-rel') || '';
                    rrgTip.innerHTML = `<div style="font-weight:800; color:#f8fafc; margin-bottom:3px;">${esc(qd)} · ${esc(nm)}</div><div style="font-family:monospace; color:#cbd5e1;">1일 <b>${esc(d1)}</b> · 3일 <b>${esc(d3)}</b> · 시장대비 <b style="color:#38bdf8;">${esc(rel)}</b></div>`;
                    rrgTip.style.display = 'block';
                    positionTip(ev);
                });
                dot.addEventListener('mousemove', positionTip);
                dot.addEventListener('mouseleave', () => {
                    rrgTip.style.display = 'none';
                });
            });
        }

        // [v152 U-05] Bidirectional RRG List <-> SVG Cross-Highlight helper
        const applyRrgSvgHighlight = (matchSet) => {
            const svgEl = box.querySelector('#mh-rrg-svg');
            if (!svgEl) return;
            const hasFilter = matchSet && matchSet.size > 0;
            svgEl.querySelectorAll('.mh-rrg-dot, .mh-rrg-trail, .mh-rrg-trail-pt, .mh-rrg-label').forEach(el => {
                const nm = el.getAttribute('data-rrg-theme') || '';
                if (!hasFilter) {
                    el.classList.remove('is-active', 'is-dimmed');
                } else if (matchSet.has(nm)) {
                    el.classList.add('is-active');
                    el.classList.remove('is-dimmed');
                } else {
                    el.classList.add('is-dimmed');
                    el.classList.remove('is-active');
                }
            });
        };
        box.querySelectorAll('.mh-rrg-list-row').forEach(row => {
            const tNm = row.getAttribute('data-rrg-theme') || '';
            if (!tNm) return;
            row.addEventListener('mouseenter', () => applyRrgSvgHighlight(new Set([tNm])));
            row.addEventListener('mouseleave', () => {
                const qNow = (box.querySelector('#mh-rrg-list-search')?.value || '').trim().toLowerCase();
                if (!qNow) applyRrgSvgHighlight(null);
                else {
                    const mSet = new Set();
                    box.querySelectorAll('.mh-rrg-list-row').forEach(r => {
                        if ((r.getAttribute('data-rrg-search-key') || '').includes(qNow)) mSet.add(r.getAttribute('data-rrg-theme') || '');
                    });
                    applyRrgSvgHighlight(mSet.size ? mSet : null);
                }
            });
        });

        // 4사분면 전체 테마 검색(DOM 보존형) 및 개별/전체 펼치기 토글 (상태 보존 + IME 보호)
        const rrgSearchInp = box.querySelector('#mh-rrg-list-search');
        if (rrgSearchInp) {
            const applyRrgFilter = () => {
                const q = rrgSearchInp.value.trim().toLowerCase();
                const matchedThemes = new Set();
                box.querySelectorAll('[data-rrg-quad-card]').forEach(card => {
                    const qKey = card.getAttribute('data-rrg-quad-card');
                    let visCount = 0;
                    card.querySelectorAll('.mh-rrg-list-row').forEach(row => {
                        const key = row.getAttribute('data-rrg-search-key') || '';
                        const match = !q || key.includes(q);
                        row.style.display = match ? 'flex' : 'none';
                        if (match) {
                            visCount++;
                            if (q) matchedThemes.add(row.getAttribute('data-rrg-theme') || '');
                        }
                    });
                    const cntEl = card.querySelector(`[data-rrg-qcount="${qKey}"]`);
                    if (cntEl) cntEl.textContent = String(visCount);
                });
                applyRrgSvgHighlight(q && matchedThemes.size ? matchedThemes : null);
            };
            rrgSearchInp.addEventListener('compositionstart', () => { homeState.rrgComposing = true; });
            rrgSearchInp.addEventListener('compositionend', () => {
                homeState.rrgComposing = false;
                homeState.rrgSearchQuery = rrgSearchInp.value;
                applyRrgFilter();
            });
            rrgSearchInp.addEventListener('input', () => {
                homeState.rrgSearchQuery = rrgSearchInp.value;
                if (homeState.rrgComposing) return;
                applyRrgFilter();
            });
            rrgSearchInp.addEventListener('blur', () => {
                homeState.rrgComposing = false;
                if (homeState.pendingMainHomeRefresh) {
                    setTimeout(() => {
                        if (!isMainHomeSearchFocused() && homeState.pendingMainHomeRefresh) {
                            renderMainHomeDashboardSafe(false);
                        }
                    }, 120);
                }
            });
            if (homeState.rrgSearchQuery) applyRrgFilter();
        }

        box.querySelectorAll('[data-rrg-expand]').forEach(btn => {
            btn.addEventListener('click', () => {
                const qKey = btn.getAttribute('data-rrg-expand');
                const listEl = box.querySelector(`[data-rrg-list="${qKey}"]`);
                if (!listEl) return;
                const isExpanded = listEl.dataset.expanded === '1';
                const nextState = !isExpanded;
                homeState.rrgExpandedQuads[qKey] = nextState;
                listEl.dataset.expanded = nextState ? '1' : '0';
                listEl.style.maxHeight = nextState ? 'none' : '340px';
                listEl.style.overflowY = nextState ? 'visible' : 'auto';
                btn.textContent = nextState ? '접기' : '펼치기';
            });
        });

        const rrgSnapBtn = box.querySelector('#mh-rrg-snap-btn');
        if (rrgSnapBtn) {
            rrgSnapBtn.addEventListener('click', () => {
                if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                    window.DajavataSuite.openSnapshotModal('rrg', { themes: window.allThemes || [] });
                }
            });
        }

        const rrgFitBtn = box.querySelector('#mh-rrg-fit-toggle');
        const applyRrgZoomVisual = () => {
            const fit = homeState.rrgMobileFit !== false;
            const sc = Number(homeState.rrgZoomScale) || 1.65;
            const quad = homeState.rrgFocusQuad || 'ALL';
            const vbMap = {
                ALL: '0 0 980 520',
                LEADING: '460 0 520 295',
                IMPROVING: '0 0 545 295',
                WEAKENING: '460 225 520 295',
                LAGGING: '0 225 545 295'
            };
            if (rrgFitBtn) {
                rrgFitBtn.dataset.fit = fit ? '1' : '0';
                rrgFitBtn.textContent = fit ? '🔍 확대 탐색 전환' : '📐 4분면 맞춤 보기';
                rrgFitBtn.classList.toggle('is-zoomed', !fit);
            }
            const zoomBar = box.querySelector('#mh-rrg-zoom-bar');
            if (zoomBar) zoomBar.style.display = fit ? 'none' : 'flex';
            const vp = box.querySelector('#mh-rrg-svg-scroll');
            const stageFrame = box.querySelector('#mh-rrg-stage-frame');
            const svgEl = box.querySelector('#mh-rrg-svg');
            if (vp) {
                vp.style.overflow = fit ? 'hidden' : 'auto';
                vp.style.maxHeight = fit ? 'none' : '580px';
                vp.style.cursor = fit ? 'default' : 'grab';
            }
            if (stageFrame) {
                stageFrame.style.borderColor = fit ? 'rgba(148,163,184,0.16)' : 'rgba(56,189,248,0.45)';
            }
            if (svgEl) {
                svgEl.setAttribute('viewBox', fit ? vbMap.ALL : (vbMap[quad] || vbMap.ALL));
                svgEl.style.width = fit ? '100%' : (quad === 'ALL' ? `${Math.round(sc * 100)}%` : '100%');
                svgEl.style.minWidth = fit ? '0px' : (quad === 'ALL' ? `${Math.round(980 * sc)}px` : '760px');
            }
            box.querySelectorAll('[data-rrg-focus-quad]').forEach(qb => {
                qb.classList.toggle('active', qb.getAttribute('data-rrg-focus-quad') === quad);
            });
            box.querySelectorAll('[data-rrg-zoom-scale]').forEach(sb => {
                const sv = Number(sb.getAttribute('data-rrg-zoom-scale'));
                sb.classList.toggle('active', quad === 'ALL' && Math.abs(sc - sv) < 0.05);
            });
            if (vp && !fit && quad === 'ALL') {
                requestAnimationFrame(() => {
                    vp.scrollLeft = Math.max(0, (vp.scrollWidth - vp.clientWidth) / 2);
                    vp.scrollTop = Math.max(0, (vp.scrollHeight - vp.clientHeight) / 2);
                });
            } else if (vp && fit) {
                vp.scrollLeft = 0;
                vp.scrollTop = 0;
            }
        };
        if (rrgFitBtn) {
            rrgFitBtn.addEventListener('click', () => {
                const nextFit = rrgFitBtn.dataset.fit !== '1';
                homeState.rrgMobileFit = nextFit;
                if (nextFit) homeState.rrgFocusQuad = 'ALL';
                applyRrgZoomVisual();
            });
        }
        box.querySelectorAll('[data-rrg-focus-quad]').forEach(qb => {
            qb.addEventListener('click', () => {
                homeState.rrgMobileFit = false;
                homeState.rrgFocusQuad = qb.getAttribute('data-rrg-focus-quad') || 'ALL';
                applyRrgZoomVisual();
            });
        });
        box.querySelectorAll('[data-rrg-zoom-scale]').forEach(sb => {
            sb.addEventListener('click', () => {
                homeState.rrgMobileFit = false;
                homeState.rrgFocusQuad = 'ALL';
                homeState.rrgZoomScale = Number(sb.getAttribute('data-rrg-zoom-scale')) || 1.65;
                applyRrgZoomVisual();
            });
        });
        const rrgVp = box.querySelector('#mh-rrg-svg-scroll');
        if (rrgVp) {
            let dragPan = null;
            const onWinMove = (e) => {
                if (!dragPan) return;
                rrgVp.scrollLeft = dragPan.sl - (e.clientX - dragPan.x);
                rrgVp.scrollTop = dragPan.st - (e.clientY - dragPan.y);
            };
            const onWinUp = () => {
                if (!dragPan) return;
                dragPan = null;
                rrgVp.style.cursor = homeState.rrgMobileFit !== false ? 'default' : 'grab';
                window.removeEventListener('mousemove', onWinMove);
                window.removeEventListener('mouseup', onWinUp);
            };
            rrgVp.addEventListener('mousedown', (e) => {
                if (homeState.rrgMobileFit !== false) return;
                if (e.target && e.target.closest('.mh-rrg-dot, .mh-rrg-label')) return;
                e.preventDefault();
                dragPan = { x: e.clientX, y: e.clientY, sl: rrgVp.scrollLeft, st: rrgVp.scrollTop };
                rrgVp.style.cursor = 'grabbing';
                window.addEventListener('mousemove', onWinMove);
                window.addEventListener('mouseup', onWinUp);
            });
        }

        const expandAllBtn = box.querySelector('#mh-rrg-expand-all');
        if (expandAllBtn) {
            expandAllBtn.addEventListener('click', () => {
                const nextExpand = expandAllBtn.dataset.expanded !== '1';
                homeState.rrgExpandAll = nextExpand;
                ['LEADING', 'IMPROVING', 'WEAKENING', 'LAGGING'].forEach(k => {
                    homeState.rrgExpandedQuads[k] = nextExpand;
                });
                expandAllBtn.dataset.expanded = nextExpand ? '1' : '0';
                expandAllBtn.textContent = nextExpand ? '전체 접기 (스크롤 보기)' : '전체 펼치기';
                box.querySelectorAll('.mh-rrg-quad-list').forEach(listEl => {
                    listEl.dataset.expanded = nextExpand ? '1' : '0';
                    listEl.style.maxHeight = nextExpand ? 'none' : '340px';
                    listEl.style.overflowY = nextExpand ? 'visible' : 'auto';
                });
                box.querySelectorAll('[data-rrg-expand]').forEach(b => {
                    b.textContent = nextExpand ? '접기' : '펼치기';
                });
            });
        }

        loadDailyAiBriefingBanner();
        scheduleMainHomeNewsTicker();
        if (window.DajavataVisualV157 && typeof window.DajavataVisualV157.hydrateHome === 'function') {
            window.DajavataVisualV157.hydrateHome(box);
        }
        try { window.dispatchEvent(new CustomEvent('dajavata:main-home-rendered')); } catch (e) {}
    }

    let dailyBriefingCache = undefined;
    let dailyBriefingFetchedAt = 0;
    let dailyBriefingInFlight = null;
    async function loadDailyAiBriefingBanner(forceRefresh = false) {
        const slot = document.getElementById('mh-daily-ai-slot');
        if (!slot) return;
        const needFetch = (dailyBriefingCache === undefined) || forceRefresh || (Date.now() - dailyBriefingFetchedAt > 180000);
        if (needFetch) {
            if (!dailyBriefingInFlight) {
                const cb = Math.floor(Date.now() / 60000);
                const fetchOne = async (u) => {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), 3500);
                    try {
                        const r = await fetch(u, { cache: 'no-cache', signal: ctrl.signal });
                        if (!r.ok) return null;
                        const d = await r.json();
                        if (d && (d.summary || d.headline) && d.available !== false) return d;
                    } catch (e) {
                    } finally {
                        clearTimeout(tid);
                    }
                    return null;
                };
                // Same-Origin Fresh-First: 동일 출처 JSON 우선 조회, 실패 시에만 GitHub Raw/API 폴백
                dailyBriefingInFlight = (async () => {
                    let localRes = null;
                    if (!forceRefresh && window._dajavataEarlyBriefingPromise) {
                        const earlyP = window._dajavataEarlyBriefingPromise;
                        window._dajavataEarlyBriefingPromise = null;
                        const earlyD = await earlyP.catch(() => null);
                        if (earlyD && (earlyD.summary || earlyD.headline) && earlyD.available !== false) localRes = earlyD;
                    }
                    if (!localRes) localRes = await fetchOne(`data/daily_briefing.json?t=${cb}`);
                    if (localRes) return [localRes];
                    return Promise.all([
                        fetchOne(`https://raw.githubusercontent.com/sjsks1/dajavata-backend/main/data/daily_briefing.json?t=${cb}`),
                        fetchOne(`${API_BASE}/api/market/daily-briefing?t=${cb}`),
                    ]);
                })()
                    .then((results) => {
                        const valid = results.filter(Boolean);
                        if (valid.length > 0) {
                            const stamp = (x) => {
                                const ds = String(x.date || '');
                                const us = String(x.updated_at || '');
                                const dm = ds.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/) || us.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
                                const tm = us.match(/(\d{1,2}):(\d{2})/);
                                const ymd = dm ? `${dm[1]}${dm[2].padStart(2, '0')}${dm[3].padStart(2, '0')}` : '00000000';
                                const hm = tm ? `${tm[1].padStart(2, '0')}${tm[2]}` : '0000';
                                return `${ymd}${hm}`;
                            };
                            valid.sort((a, b) => stamp(b).localeCompare(stamp(a)));
                            dailyBriefingCache = valid[0];
                        } else if (dailyBriefingCache === undefined) {
                            dailyBriefingCache = null;
                        }
                        dailyBriefingFetchedAt = Date.now();
                    })
                    .catch(() => {
                        if (dailyBriefingCache === undefined) dailyBriefingCache = null;
                    })
                    .finally(() => {
                        dailyBriefingInFlight = null;
                    });
            }
            await dailyBriefingInFlight;
        }
        if (!dailyBriefingCache) {
            slot.style.display = 'none';
            return;
        }
        const b = dailyBriefingCache;
        const bullets = Array.isArray(b.bullets) ? b.bullets.slice(0, 4) : [];
        // 당일 주도 테마 TOP 4 우선순위: ① /api/market/heatmap-live 실시간 네이버 테마 -> ② window.allThemes 최신 상위 4개 -> ③ daily_briefing.json 정적 폴백
        let topThemes = [];
        if (Array.isArray(homeState.liveTopThemes) && homeState.liveTopThemes.length >= 2) {
            topThemes = homeState.liveTopThemes.slice(0, 4);
        } else if (Array.isArray(window.allThemes) && window.allThemes.length >= 4) {
            const parseD1 = (t) => {
                const raw = (typeof t.day1Pos === 'number') ? t.day1Pos : t.day1;
                const v = parseFloat(String(raw == null ? '' : raw).replace(/[%+,]/g, ''));
                return Number.isFinite(v) ? v : -999;
            };
            topThemes = [...window.allThemes]
                .sort((a, b2) => parseD1(b2) - parseD1(a))
                .slice(0, 4)
                .map(t => ({ name: t.name, day1: Number(parseD1(t).toFixed(2)) }))
                .filter(t => t.name && t.day1 > -900);
        }
        if (!topThemes.length && Array.isArray(b.topThemes)) {
            topThemes = b.topThemes.slice(0, 4);
        }

        // 메인 홈 실시간 동기화 시세가 daily_briefing.json 스냅샷보다 최신이면 상단 헤드라인·요약·시각을 실시간 시세/테마로 자동 보정
        // 주말(토·일) 및 평일 장전(09:00 이전)에는 생성 시각과 실제 거래일(직전 거래일 주도 테마)을 구분 표기
        const kstNowForBrief = (() => {
            try {
                const t = getTzParts('Asia/Seoul');
                const isHol = !!(t.ymd && KRX_HOLIDAYS_2026_2027.has(t.ymd));
                const openMin = (t.ymd && KRX_DELAYED_OPEN_10AM.has(t.ymd)) ? 600 : 540;
                return { isWeekend: !!t.isWeekend, isHoliday: isHol, isPreMarket: t.mins < openMin };
            } catch (e) {
                return { isWeekend: false, isHoliday: false, isPreMarket: false };
            }
        })();
        const isOffSession = kstNowForBrief.isWeekend || kstNowForBrief.isHoliday || kstNowForBrief.isPreMarket;
        const themeDayLabel = isOffSession ? '직전 거래일 주도 테마' : '당일 주도 테마';

        let dispHeadline = b.headline || (isOffSession ? '직전 거래일 증시 마감 핵심 요약' : '오늘의 증시 마감 핵심 요약');
        let dispSummary = b.summary || '';
        let dispTime = `${b.date || ''} ${b.updated_at || ''}`.trim();
        if (topThemes.length >= 2 && dispSummary) {
            const liveThemePhrase = topThemes.slice(0, 3).map(t => `${t.name}(${Number(t.day1) >= 0 ? '+' : ''}${Number(t.day1).toFixed(2)}%)`).join(', ');
            if (/(당일|직전 거래일) 주도 테마는 .*? 순으로 수급이 집중되고 있습니다\./.test(dispSummary)) {
                dispSummary = dispSummary.replace(
                    /(당일|직전 거래일) 주도 테마는 .*? 순으로 수급이 집중되고 있습니다\./,
                    `${themeDayLabel}는 ${liveThemePhrase} 순으로 수급이 집중되고 있습니다.`
                );
            }
        }
        if (isOffSession && dispSummary && dispSummary.includes('당일 주도 테마')) {
            dispSummary = dispSummary.replace(/당일 주도 테마/g, '직전 거래일 주도 테마');
        }
        if (homeState.liveSyncStarted && homeState.indicesUpdatedAt) {
            const kp = INDEX_GROUPS.GLOBAL.featured.find(x => x.id === 'KOSPI' || x.key === 'KOSPI');
            const kq = INDEX_GROUPS.GLOBAL.featured.find(x => x.id === 'KOSDAQ' || x.key === 'KOSDAQ');
            if (kp && kq && kp.price > 0 && kq.price > 0) {
                const kpS = kp.chgPct >= 0 ? `+${Number(kp.chgPct).toFixed(2)}%` : `${Number(kp.chgPct).toFixed(2)}%`;
                const kqS = kq.chgPct >= 0 ? `+${Number(kq.chgPct).toFixed(2)}%` : `${Number(kq.chgPct).toFixed(2)}%`;
                const mood = (kp.chgPct >= 0.3 && kq.chgPct >= 0.3) ? '코스피·코스닥 동반 강세 흐름'
                    : (kp.chgPct <= -0.3 && kq.chgPct <= -0.3) ? '코스피·코스닥 동반 약세 흐름'
                    : '코스피·코스닥 혼조 장세 흐름';
                dispHeadline = `${mood} (KOSPI ${Number(kp.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${kpS}) · KOSDAQ ${Number(kq.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${kqS}))`;
                dispTime = isOffSession
                    ? `생성 ${homeState.indicesUpdatedAt.slice(0, 16)} KST · 직전 거래일 마감 기준`
                    : `${homeState.indicesUpdatedAt.slice(0, 16)} KST · LIVE`;
            }
        } else if (isOffSession && dispTime && !dispTime.includes('직전 거래일')) {
            dispTime = `생성 ${dispTime} · 직전 거래일 마감 기준`;
        }
        slot.style.display = 'block';
        slot.innerHTML = `
            <div class="mh-daily-ai-banner">
                <div class="mh-daily-ai-head">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span class="mh-daily-ai-badge"><i class="ph-fill ph-sparkle"></i> DAJAVATA AI 데일리 시황</span>
                        <strong style="font-size:14px; color:#f8fafc;">${esc(dispHeadline)}</strong>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span style="font-size:11.5px; color:#94a3b8; font-family:monospace;">${esc(dispTime)}</span>
                        <button type="button" class="dj-snap-trigger-btn" id="mh-btn-open-routine" title="장전·장중·장마감 1분 원스크린 루틴 데스크 열기">🧭 1분 루틴</button>
                        <button type="button" class="dj-snap-trigger-btn" id="mh-btn-daily-snapshot" title="오늘의 시황 · 주도 테마 1200x630 브리핑 카드 저장/복사">📸 시황 카드</button>
                    </div>
                </div>
                ${dispSummary ? `<div style="font-size:12.5px; color:#cbd5e1; line-height:1.55;">${esc(dispSummary)}</div>` : ''}
                ${topThemes.length > 0
                    ? `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:2px;">${topThemes.map(t => `<button type="button" data-ai-brief-theme="${esc(t.name)}" style="font-size:11.5px; font-weight:700; color:#93c5fd; background:rgba(59,130,246,0.14); border:1px solid rgba(59,130,246,0.34); padding:3px 10px; border-radius:6px; cursor:pointer;">🔥 ${esc(t.name)} ${Number(t.day1) >= 0 ? '+' : ''}${Number(t.day1).toFixed(2)}%</button>`).join('')}</div>`
                    : (bullets.length > 0 ? `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:2px;">${bullets.map(x => `<span style="font-size:11.5px; color:#93c5fd; background:rgba(59,130,246,0.12); border:1px solid rgba(59,130,246,0.28); padding:3px 9px; border-radius:6px;">${esc(x)}</span>`).join('')}</div>` : '')}
            </div>
        `;
        const routineBtn = slot.querySelector('#mh-btn-open-routine');
        if (routineBtn) {
            routineBtn.addEventListener('click', () => {
                const li = document.querySelector('#trader-menu-list li[data-action="trader-today"]');
                if (li) li.click();
                else if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                    window.TraderRoom.navigate('trader-today');
                }
            });
        }
        const snapDailyBtn = slot.querySelector('#mh-btn-daily-snapshot');
        if (snapDailyBtn) {
            snapDailyBtn.addEventListener('click', () => {
                if (window.DajavataSuite && typeof window.DajavataSuite.openSnapshotModal === 'function') {
                    window.DajavataSuite.openSnapshotModal('daily', {
                        headline: dispHeadline,
                        summary: dispSummary,
                        themes: topThemes
                    });
                }
            });
        }
        slot.querySelectorAll('[data-ai-brief-theme]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tn = btn.getAttribute('data-ai-brief-theme');
                if (tn && window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                    window.DajavataApp.openTheme(tn);
                }
            });
        });
        try {
            slot.style.minHeight = '';
            const h = Math.round(slot.getBoundingClientRect().height);
            if (h >= 24 && h <= 420) sessionStorage.setItem('dj_mh_h_daily', String(h));
        } catch (e) {}
    }

    // 메인 홈 초경량 실시간 속보 1줄 티커 바 (유휴 시간 지연 로드 — 초기 렌더링 지연 0ms)
    // [Package H-3] 메인홈 거시 국면 펄스 바 + 연속 마켓체크 스트릭 (Idle-Loaded, 0ms LCP)
    let mhMacroPulseLoaded = false;
    function getKstVisitStreak() {
        try {
            const kst = new Date(Date.now() + 9 * 3600 * 1000);
            const today = kst.toISOString().slice(0, 10);
            const yest = new Date(kst.getTime() - 86400000).toISOString().slice(0, 10);
            const raw = JSON.parse(localStorage.getItem('dajavata_visit_streak_v1') || '{}');
            let streak = Number(raw.streak || 0);
            if (raw.lastDate === today) return Math.max(1, streak);
            streak = (raw.lastDate === yest) ? (streak + 1) : 1;
            localStorage.setItem('dajavata_visit_streak_v1', JSON.stringify({ lastDate: today, streak }));
            return streak;
        } catch (e) { return 1; }
    }
    function calcKstDDay(dateStr) {
        if (!dateStr || String(dateStr).length < 10) return null;
        try {
            const todayIso = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
            }).format(new Date());
            const t0 = new Date(`${todayIso}T00:00:00+09:00`).getTime();
            const t1 = new Date(`${String(dateStr).slice(0, 10)}T00:00:00+09:00`).getTime();
            if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
            return Math.round((t1 - t0) / 86400000);
        } catch (e) {
            return null;
        }
    }
    function renderMainHomeMacroPulse(mn) {
        const slot = document.getElementById('mh-macro-pulse-slot');
        if (!slot || !mn) return;
        const streak = getKstVisitStreak();
        const sent = mn.sentiment_adr || {};
        const krFg = sent.kr_fear_greed || sent.krFearGreed || {};
        const fgScore = krFg.score != null ? Math.round(Number(krFg.score)) : null;
        const fgLabel = krFg.label || '';
        const kpAdrRaw = sent.kospiAdrNow != null ? sent.kospiAdrNow : (sent.kospi_adr != null ? sent.kospi_adr : sent.adr20);
        const kqAdrRaw = sent.kosdaqAdrNow != null ? sent.kosdaqAdrNow : sent.kosdaq_adr;
        const adrVal = kpAdrRaw != null && Number.isFinite(Number(kpAdrRaw)) ? Number(kpAdrRaw).toFixed(0) : null;
        const kqAdrVal = kqAdrRaw != null && Number.isFinite(Number(kqAdrRaw)) ? Number(kqAdrRaw).toFixed(0) : null;
        const mqp = mn.macro_quant_pulse || {};
        const vixT = mqp.vixTerm || {};
        const fred = mqp.fredRegime || {};
        const lockConf = (mn.lockup_schedule && Array.isArray(mn.lockup_schedule.items)) ? mn.lockup_schedule.items : [];
        const lockEst = (mn.lockup_schedule && Array.isArray(mn.lockup_schedule.upcomingEstimated)) ? mn.lockup_schedule.upcomingEstimated : [];
        // [v153 P0-05] Aggregate both confirmed SEIBro releases and upcoming 60d IPO milestone estimates
        const lockItems = [...lockConf, ...lockEst];
        const d7Items = lockItems.filter(it => {
            const d = calcKstDDay(it && it.date);
            return d != null && d >= 0 && d <= 7;
        });
        const d7Lock = d7Items.length;
        const d7High = d7Items.filter(it => Number(it.ratioPct || 0) >= 5.0).length;

        const pills = [];
        if (fgScore != null) {
            const adrTxt = adrVal ? ` · ADR ${adrVal}%${kqAdrVal ? `/${kqAdrVal}%` : ''}` : '';
            pills.push(`<button type="button" class="mh-mp-pill" data-mp-act="pulse">🇰🇷 공포·탐욕 <b>${fgScore}</b> ${esc(fgLabel)}${adrTxt}</button>`);
        }
        if (vixT && vixT.ratio != null) {
            pills.push(`<button type="button" class="mh-mp-pill" data-mp-act="pulse">📉 VIX 기간구조 <b>${Number(vixT.ratio).toFixed(2)}</b> (${esc(vixT.structure || '정상')})</button>`);
        }
        if (fred && fred.overall) {
            pills.push(`<button type="button" class="mh-mp-pill" data-mp-act="pulse">🏛️ FRED 거시국면: <b>${esc(fred.overall)}</b></button>`);
        }
        pills.push(`<button type="button" class="mh-mp-pill${d7Lock > 0 ? ' warn' : ''}" data-mp-act="lockup">🚨 D-7 의무보유 해제 <b>${d7Lock}건</b>${d7High > 0 ? ` (5%↑ ${d7High})` : ''}</button>`);
        pills.push(`<button type="button" class="mh-mp-pill streak" data-mp-act="routine">🔥 연속 마켓체크 <b>${streak}일</b> · 1분 루틴 →</button>`);

        // [v136 U-06 / v138 P1-11/U-08] Conditional 1-line My Positions & Portfolio Heat Strip + Thesis Kill-Switch Alerts
        let myPosHtml = '';
        try {
            const wlRaw = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            const wlArr = Array.isArray(wlRaw) ? wlRaw : [];
            const activeHoldings = wlArr
                .filter(w => w && (Number(w.qty || 0) > 0 || Number(w.stopPrice || 0) > 0 || Number(w.targetPrice || 0) > 0))
                .sort((a, b) => {
                    const qa = Number(a.qty || 0) > 0 ? 1 : 0;
                    const qb = Number(b.qty || 0) > 0 ? 1 : 0;
                    if (qb !== qa) return qb - qa;
                    return (Number(b.qty || 0) * Number(b.avgPrice || 0)) - (Number(a.qty || 0) * Number(a.avgPrice || 0));
                });
            if (activeHoldings.length > 0) {
                const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                const prof = (tdb && tdb.profile) || {};
                const fx = (() => {
                try {
                    const u = window._dajavataMarketIndicesCache && window._dajavataMarketIndicesCache.indices && window._dajavataMarketIndicesCache.indices.USDKRW;
                    const livePx = u ? Number(u.price || u.val || 0) : 0;
                    if (livePx > 900 && livePx < 2500) return livePx;
                    if (window.TraderRoom && typeof window.TraderRoom.getLiveUsdKrw === 'function') return Number(window.TraderRoom.getLiveUsdKrw()) || 1380;
                } catch (e) {}
                return 1380;
            })();
                const _parseCapHome = (val, defVal) => {
                    if (val === undefined || val === null || val === '') return defVal;
                    const n = Number(val);
                    return Number.isFinite(n) && n >= 0 ? n : defVal;
                };
                const capKrw = _parseCapHome(prof.accountBalance, 10000000) + _parseCapHome(prof.usdAccountBalance, 10000) * fx;
                const maxHeatPct = Number(prof.maxHeatPct) || 5.0;
                let openRiskKrw = 0, heldCnt = 0;
                const chips = [];
                const thesisBreachByCode = new Map();
                try {
                    if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateAll === 'function') {
                        const evalRes = window.DajavataThesisChecks.evaluateAll() || {};
                        const trigCodes = Array.isArray(evalRes.triggeredCodes) ? evalRes.triggeredCodes : [];
                        trigCodes.forEach(cRaw => {
                            const c = String(cRaw || '').trim().toUpperCase();
                            if (c) thesisBreachByCode.set(c, (evalRes.byCode && evalRes.byCode[c]) || { triggered: true });
                        });
                    }
                } catch (te) {}
                activeHoldings.forEach((w) => {
                    const code = String(w.code || '').trim().toUpperCase();
                    const isUs = (typeof window.dajavataIsUsStock === 'function')
                        ? window.dajavataIsUsStock(code, w.market)
                        : (!code.startsWith('KRW-') && /^[A-Z][A-Z0-9.\-]{0,9}$/.test(code) && !/^[0-9][0-9A-Z]{5}$/.test(code));
                    const qty = Number(w.qty || 0);
                    const avg = Number(w.avgPrice || 0);
                    const sl = Number(w.stopPrice || 0);
                    const tp = Number(w.targetPrice || 0);
                    const liveQ = window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function' ? window.DajavataLiveQuotes.getStockQuote(code) : null;
                    const px = (liveQ && Number(liveQ.price) > 0) ? Number(liveQ.price) : Number(w.lastPrice || avg || 0);
                    if (qty > 0 && avg > 0) {
                        heldCnt++;
                        const isShort = w.direction === 'Short';
                        if (isShort && sl > avg) openRiskKrw += (sl - avg) * qty * (isUs ? fx : 1);
                        else if (!isShort && sl > 0 && sl < avg) openRiskKrw += (avg - sl) * qty * (isUs ? fx : 1);
                    }
                    if (chips.length < 4) {
                        const pnlPct = (avg > 0 && px > 0) ? (((w.direction === 'Short' ? (avg - px) : (px - avg)) / avg) * 100) : null;
                        const hitSl = sl > 0 && px > 0 && (w.direction === 'Short' ? px >= sl : px <= sl);
                        const hitTp = tp > 0 && px > 0 && (w.direction === 'Short' ? px <= tp : px >= tp);
                        const hasThesisBreach = thesisBreachByCode.has(code);
                        const flag = hasThesisBreach ? '🛡️🚨' : (hitSl ? '🚨SL' : (hitTp ? '🎯TP' : ''));
                        const pctTxt = pnlPct != null ? ` ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%` : '';
                        const cls = hasThesisBreach ? 'thesis-breach' : (hitSl ? 'warn' : (pnlPct != null && pnlPct >= 0 ? 'pos' : ''));
                        const clickAttr = hasThesisBreach
                            ? `data-mh-thesis-code="${esc(code)}" data-mh-thesis-name="${esc(w.name || code)}" title="보유 가설 킬스위치 경보 발동 — 클릭하여 가설 점검 모달 열기"`
                            : `data-mh-pos-code="${esc(code)}" data-mh-pos-name="${esc(w.name || code)}"`;
                        chips.push(`<button type="button" class="mh-mp-pill ${cls}" ${clickAttr}>${flag ? flag + ' ' : ''}${esc(w.name || code)}<b>${pctTxt}</b></button>`);
                    }
                });
                const heatPct = capKrw > 0 ? (openRiskKrw / capKrw) * 100 : 0;
                const heatWarn = heatPct > maxHeatPct;
                myPosHtml = `
                    <div id="mh-my-pos-heat-bar" class="mh-macro-pulse-bar" style="margin-top:6px; border-color:${heatWarn ? 'rgba(244,63,94,0.45)' : 'rgba(56,189,248,0.28)'};">
                        <button type="button" class="mh-mp-pill ${heatWarn ? 'warn' : ''}" data-mp-act="watchlist" title="실시간 워치리스트 · Portfolio Heat 상세 보기">
                            📌 내 포지션 <b>${heldCnt || activeHoldings.length}종목</b> · Heat <b>${heatPct.toFixed(2)}%</b> / ${maxHeatPct.toFixed(1)}%
                        </button>
                        ${chips.join('')}
                        <button type="button" class="mh-mp-pill right-edge" data-mp-act="watchlist">워치리스트 전체 →</button>
                    </div>
                `;
            }
        } catch (e) {}

        slot.style.display = 'block';
        slot.innerHTML = `<div class="mh-macro-pulse-bar">${pills.join('')}</div>${myPosHtml}`;
        try {
            slot.style.minHeight = '';
            const h = Math.round(slot.getBoundingClientRect().height);
            if (h >= 24 && h <= 420) sessionStorage.setItem('dj_mh_h_pulse', String(h));
        } catch (e) {}
        slot.querySelectorAll('[data-mh-thesis-code]').forEach(b => {
            b.addEventListener('click', () => {
                const c = b.getAttribute('data-mh-thesis-code');
                const n = b.getAttribute('data-mh-thesis-name') || c;
                if (c && window.DajavataPro && typeof window.DajavataPro.openThesisModal === 'function') {
                    window.DajavataPro.openThesisModal(c, n, () => {
                        if (window._dajavataMarketNoteCache) renderMainHomeMacroPulse(window._dajavataMarketNoteCache);
                    });
                } else if (c && typeof window.openInDajavataScanner === 'function') {
                    window.openInDajavataScanner(c, n);
                }
            });
        });
        slot.querySelectorAll('[data-mh-pos-code]').forEach(b => {
            b.addEventListener('click', () => {
                const c = b.getAttribute('data-mh-pos-code');
                const n = b.getAttribute('data-mh-pos-name') || c;
                if (c && typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(c, n);
            });
        });
        slot.querySelectorAll('[data-mp-act]').forEach(b => {
            b.addEventListener('click', () => {
                const a = b.getAttribute('data-mp-act');
                if (a === 'watchlist') {
                    if (window.DajavataPro && typeof window.DajavataPro.navigate === 'function') window.DajavataPro.navigate('pro-watchlist');
                    else if (window.TraderRoom) window.TraderRoom.navigate('trader-today');
                } else if (a === 'routine') {
                    const rt = document.getElementById('dj-routine-desk-mount');
                    if (rt && rt.offsetParent !== null) rt.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    else if (window.TraderRoom) window.TraderRoom.navigate('trader-today');
                } else if (window.MarketNote && typeof window.MarketNote.open === 'function') {
                    window.MarketNote.open(a);
                }
            });
        });
    }
    function renderMainHomePortfolioTriageStrip() {
        const slot = document.getElementById('mh-portfolio-triage-slot');
        if (!slot) return;
        try {
            const wl = (window.DajavataPro && typeof window.DajavataPro.getWatchlist === 'function')
                ? window.DajavataPro.getWatchlist()
                : JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
            const xr = JSON.parse(localStorage.getItem('dajavata_xray_state_v1') || '{}');
            const codeNameMap = new Map();
            const slHits = [], tpHits = [];
            const stockLookup = new Map();
            if (Array.isArray(window.allStocks)) {
                window.allStocks.forEach(s => { if (s && s.code) stockLookup.set(String(s.code).toUpperCase(), s); });
            }
            if (Array.isArray(wl)) {
                wl.forEach(w => {
                    if (!w || !w.code) return;
                    const c = String(w.code).trim().toUpperCase();
                    codeNameMap.set(c, w.name || c);
                    const stRef = stockLookup.get(c);
                    // [v150 P1-19 / U-01] Pull live quote from DajavataLiveQuotes first so US & live KR prices never contradict
                    const liveQ = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
                        ? window.DajavataLiveQuotes.getStockQuote(c) : null;
                    const px = Number((liveQ && liveQ.price > 0 ? liveQ.price : 0) || (stRef && stRef.current_price) || w.lastPrice || 0);
                    if (px > 0 && w.stopPrice > 0 && (w.direction === 'Short' ? px >= w.stopPrice : px <= w.stopPrice)) slHits.push(w.name || c);
                    if (px > 0 && w.targetPrice > 0 && (w.direction === 'Short' ? px <= w.targetPrice : px >= w.targetPrice)) tpHits.push(w.name || c);
                });
            }
            if (xr && xr.userEdited && Array.isArray(xr.holdings)) {
                xr.holdings.forEach(h => {
                    if (h && h.code) {
                        const c = String(h.code).trim().toUpperCase();
                        if (!codeNameMap.has(c)) codeNameMap.set(c, h.name || c);
                    }
                });
            }
            if (!codeNameMap.size) {
                slot.innerHTML = '';
                return;
            }
            const ksDetails = [];
            const lockupDetails = [];
            let lockupLoaded = false;
            codeNameMap.forEach((nm, c) => {
                const liveQ = (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getStockQuote === 'function')
                    ? window.DajavataLiveQuotes.getStockQuote(c) : null;
                const baseObj = stockLookup.get(c) || { code: c, name: nm };
                const stObj = (liveQ && liveQ.price > 0) ? { ...baseObj, current_price: liveQ.price } : baseObj;
                if (window.DajavataPro && typeof window.DajavataPro.getUnifiedAlertsForCode === 'function') {
                    const ua = window.DajavataPro.getUnifiedAlertsForCode(c, stObj, 14);
                    if (ua.killSwitch && ua.killSwitch.triggeredCount > 0) {
                        ksDetails.push({ code: c, name: nm, cnt: ua.killSwitch.triggeredCount });
                    }
                    if (ua.lockup && ua.lockup.loaded) {
                        lockupLoaded = true;
                        if (ua.lockup.hit) lockupDetails.push({ code: c, name: nm, dDiff: ua.lockup.hit.dDiff, date: ua.lockup.hit.date });
                    }
                } else if (window.DajavataThesisChecks && typeof window.DajavataThesisChecks.evaluateForCode === 'function') {
                    const ev = window.DajavataThesisChecks.evaluateForCode(c, stObj);
                    if (ev && ev.triggeredCount > 0) ksDetails.push({ code: c, name: nm, cnt: ev.triggeredCount });
                }
            });
            const ksCnt = ksDetails.reduce((a, b) => a + b.cnt, 0);
            const lockupCnt = lockupDetails.length;
            // [v240 UP-07] D-7 Earnings Catalyst Radar for tracked holdings (0 initial fetch — uses cached calendar if present)
            const earnD7Details = [];
            try {
                const calRoot = (window._dajavataQuantHubCache && window._dajavataQuantHubCache.calendar)
                    || (window._dajavataCalCache && window._dajavataCalCache.calendar) || null;
                if (calRoot && codeNameMap.size) {
                    const todayMs = Date.now() + 9 * 3600000;
                    const todayIso = new Date(todayMs).toISOString().slice(0, 10);
                    const limIso = new Date(todayMs + 7 * 86400000).toISOString().slice(0, 10);
                    const eSeen = new Set();
                    const pushE = (it) => {
                        if (!it || !it.symbol || !it.date) return;
                        const sym = String(it.symbol).trim().toUpperCase();
                        const dt = String(it.date).slice(0, 10);
                        if (!codeNameMap.has(sym) || dt < todayIso || dt > limIso || eSeen.has(sym)) return;
                        eSeen.add(sym);
                        const dDiff = Math.max(0, Math.round((Date.parse(dt + 'T00:00:00Z') - Date.parse(todayIso + 'T00:00:00Z')) / 86400000));
                        earnD7Details.push({ code: sym, name: codeNameMap.get(sym) || sym, dDiff, date: dt });
                    };
                    (calRoot.us_earnings || []).forEach(pushE);
                    if (calRoot.months && typeof calRoot.months === 'object') {
                        Object.values(calRoot.months).forEach(mo => { if (mo && Array.isArray(mo.earnings)) mo.earnings.forEach(pushE); });
                    }
                    earnD7Details.sort((a, b) => a.dDiff - b.dDiff);
                }
            } catch (e) {}
            const earnD7Cnt = earnD7Details.length;
            const triageItems = (typeof window.dajavataBuildMorningTriageItems === 'function')
                ? (window.dajavataBuildMorningTriageItems() || []) : [];
            const hasAlert = ksCnt > 0 || slHits.length > 0;
            // [v150 P1-19 / U-01] CSS-class-driven theme-aware Unified Portfolio Command Strip (replaces broken inline isLight + empty <details>)
            slot.innerHTML = `
                <div id="mh-portfolio-triage-strip" class="mh-cmd-strip ${hasAlert ? 'is-alert' : ''}">
                    <div class="mh-cmd-strip-head">
                        <div class="mh-cmd-strip-badges">
                            <strong class="mh-cmd-strip-title">☀️ 내 포트폴리오 모닝 트리아지</strong>
                            <span class="mh-cmd-chip is-info">추적 ${codeNameMap.size}종목</span>
                            ${ksCnt > 0 ? `<button type="button" class="mh-cmd-chip is-danger" data-mh-triage-ks="${esc(ksDetails[0].code)}" title="클릭해 킬스위치 발동 종목(${esc(ksDetails.map(x => x.name).join(', '))}) 점검">🚨 킬스위치 ${ksCnt}건 (${esc(ksDetails[0].name)})</button>` : ''}
                            ${slHits.length > 0 ? `<span class="mh-cmd-chip is-danger">⚠️ 손절가 터치 ${slHits.length}종목</span>` : ''}
                            ${tpHits.length > 0 ? `<span class="mh-cmd-chip is-ok">🎯 목표가 도달 ${tpHits.length}종목</span>` : ''}
                            ${lockupCnt > 0 ? `<button type="button" class="mh-cmd-chip is-warn" data-mh-triage-act="lockup" title="클릭해 의무보유 해제 레이더 열기">🔓 D-${lockupDetails[0].dDiff} 의무보유 ${lockupCnt}건 (${esc(lockupDetails[0].name)})</button>` : (!lockupLoaded ? `<span class="mh-cmd-chip is-muted">⏳ 의무보유 일정 확인중</span>` : '')}
                            ${earnD7Cnt > 0 ? `<button type="button" class="mh-cmd-chip is-warn" data-mh-triage-act="wl" title="7일 내 실적 발표 예정 보유·관심종목: ${esc(earnD7Details.map(x => x.name + '(D-' + x.dDiff + ')').join(', '))}">📅 D-${earnD7Details[0].dDiff} 실적 ${earnD7Cnt}건 (${esc(earnD7Details[0].name)})</button>` : ''}
                            ${!ksCnt && !slHits.length && !tpHits.length && !lockupCnt && !earnD7Cnt && lockupLoaded ? `<span class="mh-cmd-chip is-ok">🟢 특이 경보 없음 · 정상 관측 중</span>` : ''}
                        </div>
                        <div class="mh-cmd-strip-actions">
                            ${triageItems.length > 0 ? `<button type="button" class="al-pill-btn" id="mh-cmd-toggle-queue" style="padding:3px 9px; font-size:11px;">🎯 점검 큐 (${triageItems.length}) ${mhTriageCollapsed ? '▼' : '▲'}</button>` : ''}
                            <button type="button" class="al-pill-btn" data-mh-triage-act="wl" style="padding:3px 9px; font-size:11px;">🔔 워치리스트</button>
                            <button type="button" class="al-pill-btn" data-mh-triage-act="news" style="padding:3px 9px; font-size:11px;">⚡ 내 종목 공시·속보</button>
                            <button type="button" class="al-pill-btn" data-mh-triage-act="xray" style="padding:3px 9px; font-size:11px;">🧬 X-Ray</button>
                        </div>
                    </div>
                    ${triageItems.length > 0 && !mhTriageCollapsed ? `
                        <div class="mh-triage-list" style="margin-top:8px;">
                            ${triageItems.slice(0, 5).map(ti => `
                                <div class="mh-triage-row tone-${esc(ti.tone || 'info')}">
                                    <div class="mh-triage-main">
                                        <span class="mh-triage-badge tone-${esc(ti.tone || 'info')}">${esc(ti.badge)}</span>
                                        <strong class="mh-triage-stock">${esc(ti.name)}</strong>
                                        <span class="mh-triage-detail">${esc(ti.detail)}</span>
                                    </div>
                                    <div class="mh-triage-actions">
                                        <button type="button" class="mh-triage-act" data-mh-tri-act="brief" data-mh-tri-code="${esc(ti.code)}" data-mh-tri-name="${esc(ti.name)}">브리핑</button>
                                        <button type="button" class="mh-triage-act" data-mh-tri-act="chart" data-mh-tri-code="${esc(ti.code)}" data-mh-tri-name="${esc(ti.name)}">차트</button>
                                        <button type="button" class="mh-triage-act" data-mh-tri-act="journal" data-mh-tri-code="${esc(ti.code)}" data-mh-tri-name="${esc(ti.name)}">일지</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
            `;
            const qToggle = slot.querySelector('#mh-cmd-toggle-queue');
            if (qToggle) {
                qToggle.addEventListener('click', () => {
                    mhTriageCollapsed = !mhTriageCollapsed;
                    renderMainHomePortfolioTriageStrip();
                });
            }
            slot.querySelectorAll('[data-mh-tri-act]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const act = btn.getAttribute('data-mh-tri-act');
                    const cd = btn.getAttribute('data-mh-tri-code') || '';
                    const nm = btn.getAttribute('data-mh-tri-name') || cd;
                    if (!cd) return;
                    const meta = typeof window.dajavataResolveStockMeta === 'function' ? window.dajavataResolveStockMeta(cd) : null;
                    if (act === 'brief') {
                        const found = (Array.isArray(window.allStocks) && window.allStocks.find(s => s && String(s.code).toUpperCase() === cd.toUpperCase()))
                            || { code: cd, name: nm, isOverseas: isUsSafe(cd), market: (meta && meta.market) || (isUsSafe(cd) ? 'US MARKET' : 'KRX') };
                        if (typeof window.openStockBriefingModal === 'function') window.openStockBriefingModal(found);
                        else if (typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(cd, nm);
                    } else if (act === 'chart') {
                        if (typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(cd, nm);
                    } else if (act === 'journal') {
                        if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                            window.TraderRoom.navigate('trader-journal', {
                                action: 'newFromPlan',
                                plan: {
                                    stockCode: cd,
                                    stockName: nm,
                                    market: (meta && meta.market) || (isUsSafe(cd) ? 'US Equity' : 'KOSPI'),
                                    setup: '모닝 트리아지 점검'
                                }
                            });
                        }
                    }
                });
            });
            slot.querySelectorAll('[data-mh-triage-act]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const act = btn.getAttribute('data-mh-triage-act');
                    if (act === 'wl' && window.DajavataPro && typeof window.DajavataPro.navigate === 'function') window.DajavataPro.navigate('pro-watchlist');
                    else if (act === 'news' && window.NewsWire) window.NewsWire.open('watch', true);
                    else if (act === 'lockup' && window.MarketNote) window.MarketNote.open('lockup');
                    else if (act === 'xray' && window.TraderRoom) {
                        Promise.resolve(window.TraderRoom.navigate('trader-analytics')).then(() => {
                            let tries = 20;
                            const clickXray = () => {
                                const xb = document.querySelector('#dj-analytics-tabs [data-atab="xray"]');
                                if (xb) { xb.click(); return; }
                                if (tries-- > 0) setTimeout(clickXray, 80);
                            };
                            clickXray();
                        });
                    }
                });
            });
            slot.querySelectorAll('[data-mh-triage-ks]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const c = btn.getAttribute('data-mh-triage-ks');
                    const st = (Array.isArray(window.allStocks) ? window.allStocks.find(x => x && String(x.code).toUpperCase() === c) : null) || { code: c, name: c };
                    if (typeof window.openStockBriefingModal === 'function') window.openStockBriefingModal(st);
                    else if (window.DajavataPro && typeof window.DajavataPro.navigate === 'function') window.DajavataPro.navigate('pro-watchlist');
                });
            });
        } catch (e) {}
    }

    function scheduleMainHomeMacroPulse() {
        if (window._dajavataMarketNoteCache) {
            renderMainHomeMacroPulse(window._dajavataMarketNoteCache);
            renderMainHomePortfolioTriageStrip();
            return;
        }
        if (mhMacroPulseLoaded) return;
        mhMacroPulseLoaded = true;
        const doFetch = () => {
            const loader = (window.DajavataMarketNoteBus && typeof window.DajavataMarketNoteBus.getOrFetch === 'function')
                ? window.DajavataMarketNoteBus.getOrFetch(5500)
                : fetch(`data/market_note_cache.json?t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-cache' }).then(r => (r && r.ok ? r.json() : null));
            loader
                .then(d => {
                    if (d) {
                        window._dajavataMarketNoteCache = d;
                        renderMainHomeMacroPulse(d);
                        renderMainHomePortfolioTriageStrip();
                    }
                })
                .catch(() => { mhMacroPulseLoaded = false; });
        };
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(doFetch, { timeout: 2200 });
        else setTimeout(doFetch, 900);
    }

    let mhTriageCollapsed = false;
    let mhTriageScheduled = false;

    function renderMainHomeMorningTriage() {
        const slot = document.getElementById('mh-morning-triage-slot');
        if (!slot) return;
        // [v150 U-01] When Unified Portfolio Command Strip is mounted, keep queue embedded there to prevent duplicate bars
        if (document.getElementById('mh-portfolio-triage-strip')) {
            slot.style.display = 'none';
            slot.innerHTML = '';
            renderMainHomePortfolioTriageStrip();
            return;
        }
        const items = (typeof window.dajavataBuildMorningTriageItems === 'function')
            ? window.dajavataBuildMorningTriageItems()
            : [];
        if (!Array.isArray(items) || items.length === 0) {
            slot.style.display = 'none';
            slot.innerHTML = '';
            return;
        }
        slot.style.display = 'block';
        slot.innerHTML = `
            <div class="mh-triage-card">
                <div class="mh-triage-head">
                    <div class="mh-triage-title">
                        <span>🎯 오늘의 우선 점검 큐 (0-LLM)</span>
                        <span class="mh-triage-cnt">${items.length}건 관찰</span>
                    </div>
                    <button type="button" class="mh-triage-toggle" id="mh-triage-toggle-btn">${mhTriageCollapsed ? '▼ 펼치기' : '▲ 접기'}</button>
                </div>
                ${mhTriageCollapsed ? '' : `
                    <div class="mh-triage-list">
                        ${items.slice(0, 5).map(ti => `
                            <div class="mh-triage-row tone-${esc(ti.tone || 'info')}">
                                <div class="mh-triage-main">
                                    <span class="mh-triage-badge tone-${esc(ti.tone || 'info')}">${esc(ti.badge)}</span>
                                    <strong class="mh-triage-stock">${esc(ti.name)}</strong>
                                    <span class="mh-triage-detail">${esc(ti.detail)}</span>
                                </div>
                                <div class="mh-triage-actions">
                                    <button type="button" class="mh-triage-act" data-mh-tri-act="brief" data-mh-tri-code="${esc(ti.code)}" data-mh-tri-name="${esc(ti.name)}">브리핑</button>
                                    <button type="button" class="mh-triage-act" data-mh-tri-act="chart" data-mh-tri-code="${esc(ti.code)}" data-mh-tri-name="${esc(ti.name)}">차트</button>
                                    <button type="button" class="mh-triage-act" data-mh-tri-act="journal" data-mh-tri-code="${esc(ti.code)}" data-mh-tri-name="${esc(ti.name)}">일지</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                `}
            </div>
        `;
        const tglBtn = slot.querySelector('#mh-triage-toggle-btn');
        if (tglBtn) {
            tglBtn.addEventListener('click', () => {
                mhTriageCollapsed = !mhTriageCollapsed;
                renderMainHomeMorningTriage();
            });
        }
        slot.querySelectorAll('[data-mh-tri-act]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.getAttribute('data-mh-tri-act');
                const cd = btn.getAttribute('data-mh-tri-code') || '';
                const nm = btn.getAttribute('data-mh-tri-name') || cd;
                if (!cd) return;
                if (act === 'brief') {
                    const found = (Array.isArray(window.allStocks) && window.allStocks.find(s => s && String(s.code).toUpperCase() === cd.toUpperCase()))
                        || { code: cd, name: nm, isOverseas: isUsSafe(cd), market: isUsSafe(cd) ? 'US MARKET' : 'KRX' };
                    if (typeof window.openStockBriefingModal === 'function') window.openStockBriefingModal(found);
                    else if (typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(cd, nm);
                } else if (act === 'chart') {
                    if (typeof window.openInDajavataScanner === 'function') window.openInDajavataScanner(cd, nm);
                } else if (act === 'journal') {
                    if (window.TraderRoom && typeof window.TraderRoom.navigate === 'function') {
                        const meta = typeof window.dajavataResolveStockMeta === 'function' ? window.dajavataResolveStockMeta(cd) : null;
                        window.TraderRoom.navigate('trader-journal', {
                            action: 'newFromPlan',
                            plan: {
                                stockCode: cd,
                                stockName: nm,
                                market: (meta && meta.market) || (isUsSafe(cd) ? 'US Equity' : 'KOSPI'),
                                setup: '모닝 트리아지 점검'
                            }
                        });
                    }
                }
            });
        });
    }

    function scheduleMainHomeMorningTriage() {
        renderMainHomeMorningTriage();
        if (!window._mhTriageListenersBound) {
            window._mhTriageListenersBound = true;
            ['dajavata:intel-caches-ready', 'dajavata:thesis-checks-updated', 'dajavata:watchlist-updated', 'dajavata:vault-restored'].forEach(evName => {
                window.addEventListener(evName, () => {
                    const b = document.getElementById('main-home-dashboard');
                    if (isMainHomeVisible(b)) renderMainHomeMorningTriage();
                });
            });
        }
        if (mhTriageScheduled) return;
        mhTriageScheduled = true;
        const doHydrate = () => {
            if (typeof window.dajavataEnsureIntelCaches === 'function') {
                // [v140 Upgrade 1] 첫 방문자 메인 홈에서 불필요한 2.6MB quant_hub_cache.json 자동 다운로드 차단 (관심종목/플랜 보유 시에만 필요)
                let hasUserPortfolio = false;
                try {
                    const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                    const tdb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                    const plans = Array.isArray(tdb && tdb.plans) ? tdb.plans.filter(p => p && !p.isSample && p.id !== 'plan-sample-1') : [];
                    hasUserPortfolio = (Array.isArray(wl) && wl.length > 0) || plans.length > 0;
                } catch (e) {}
                const needList = hasUserPortfolio ? ['marketNote', 'quantHub', 'newsWire'] : ['marketNote', 'newsWire'];
                window.dajavataEnsureIntelCaches({ need: needList })
                    .then(() => renderMainHomeMorningTriage())
                    .catch(() => { mhTriageScheduled = false; });
            } else {
                mhTriageScheduled = false;
            }
        };
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(doHydrate, { timeout: 2400 });
        else setTimeout(doHydrate, 1100);
    }

    let mhNewsTickerItems = null;
    let mhNewsTickerIdx = 0;
    let mhNewsTickerTimer = null;
    let mhNewsTickerScheduled = false;

    function renderMainHomeNewsTicker() {
        const slot = document.getElementById('mh-news-ticker-slot');
        if (!slot || !Array.isArray(mhNewsTickerItems) || !mhNewsTickerItems.length) return;
        const idx = ((mhNewsTickerIdx % mhNewsTickerItems.length) + mhNewsTickerItems.length) % mhNewsTickerItems.length;
        const item = mhNewsTickerItems[idx];
        const mktTag = item.market === 'US' ? '🇺🇸' : '🇰🇷';
        const isRisk = item.signal === 'risk';
        slot.style.display = 'block';
        slot.innerHTML = `
            <div class="mh-news-ticker${isRisk ? ' is-risk' : ''}">
                <span class="mh-nt-live"><span class="mh-nt-dot"></span>LIVE 속보</span>
                <button type="button" class="mh-nt-headline" id="mh-nt-open-wire" title="${esc(item.title)}">
                    <span class="mh-nt-badge">${mktTag} ${esc(item.badge || '속보')}</span>
                    <span class="mh-nt-text">${esc(item.title)}</span>
                </button>
                <div class="mh-nt-controls">
                    <span class="mh-nt-idx">${idx + 1}/${mhNewsTickerItems.length}</span>
                    <button type="button" class="mh-nt-nav" id="mh-nt-prev" aria-label="이전 속보">‹</button>
                    <button type="button" class="mh-nt-nav" id="mh-nt-next" aria-label="다음 속보">›</button>
                    <button type="button" class="mh-nt-more" id="mh-nt-all">전체 보기 →</button>
                </div>
            </div>
        `;
        const openWire = () => {
            if (window.NewsWire && typeof window.NewsWire.open === 'function') {
                window.NewsWire.open('all', true);
            }
        };
        const hBtn = slot.querySelector('#mh-nt-open-wire');
        const allBtn = slot.querySelector('#mh-nt-all');
        const prevBtn = slot.querySelector('#mh-nt-prev');
        const nextBtn = slot.querySelector('#mh-nt-next');
        if (hBtn) hBtn.addEventListener('click', openWire);
        if (allBtn) allBtn.addEventListener('click', openWire);
        if (prevBtn) prevBtn.addEventListener('click', () => { mhNewsTickerIdx -= 1; renderMainHomeNewsTicker(); });
        if (nextBtn) nextBtn.addEventListener('click', () => { mhNewsTickerIdx += 1; renderMainHomeNewsTicker(); });
        try {
            slot.style.minHeight = '';
            const h = Math.round(slot.getBoundingClientRect().height);
            if (h >= 24 && h <= 120) sessionStorage.setItem('dj_mh_h_ticker', String(h));
        } catch (e) {}
    }

    function scheduleMainHomeNewsTicker() {
        if (Array.isArray(mhNewsTickerItems) && mhNewsTickerItems.length) {
            renderMainHomeNewsTicker();
            return;
        }
        if (mhNewsTickerScheduled) return;
        mhNewsTickerScheduled = true;

        const runFetch = () => {
            const box = document.getElementById('main-home-dashboard');
            if (!isMainHomeVisible(box)) {
                mhNewsTickerScheduled = false;
                return;
            }
            const cb = Math.floor(Date.now() / 120000);
            fetch(`data/news_ticker.json?t=${cb}`, { cache: 'no-cache' })
                .then(r => (r && r.ok ? r.json() : null))
                .then(d => {
                    if (d && Array.isArray(d.items) && d.items.length) return d;
                    return fetch(`data/news_wire_cache.json?t=${cb}`, { cache: 'no-cache' })
                        .then(r2 => (r2 && r2.ok ? r2.json() : null))
                        .catch(() => null);
                })
                .then(d => {
                    if (!d || !Array.isArray(d.items) || !d.items.length) return;
                    const highs = d.items.filter(x => x.importance === 'high').slice(0, 6);
                    mhNewsTickerItems = highs.length >= 3 ? highs : d.items.slice(0, 6);
                    renderMainHomeNewsTicker();
                    if (!mhNewsTickerTimer) {
                        mhNewsTickerTimer = setInterval(() => {
                            const b = document.getElementById('main-home-dashboard');
                            if (isMainHomeVisible(b) && document.visibilityState !== 'hidden') {
                                mhNewsTickerIdx += 1;
                                renderMainHomeNewsTicker();
                            }
                        }, 5500);
                    }
                })
                .catch(() => {});
        };

        setTimeout(() => {
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(runFetch, { timeout: 2000 });
            } else {
                runFetch();
            }
        }, 1500);
    }

    // [v104] 양방향 시세 버스 구독: 차트 스캐너·타 탭에서 갱신된 KR/US 시세를 메인 히트맵에 즉시 반영
    function applyBusQuotesToSectorTrees(qMap) {
        if (!qMap || typeof qMap !== 'object') return false;
        let krChanged = false;
        let usChanged = false;
        KR_SECTOR_TREE.forEach(sec => {
            sec.stocks.forEach(st => {
                const info = qMap[st.code] || qMap[String(st.code || '').toUpperCase()];
                if (!info || !(Number(info.price) > 0)) return;
                const px = Number(info.price);
                const chg = (info.chg !== null && info.chg !== undefined && Number.isFinite(Number(info.chg))) ? Number(info.chg) : null;
                if (Math.abs(Number(st.price || 0) - px) > 1e-6 || (chg !== null && Math.abs(Number(st.chg || 0) - chg) > 1e-4)) {
                    krChanged = true;
                }
                st.price = px;
                if (chg !== null) st.chg = chg;
                if (Number(info.marcap_eok) > 0) {
                    const eok = Math.round(Number(info.marcap_eok));
                    if (Math.abs(Number(st.marcapEok || 0) - eok) >= 1) krChanged = true;
                    st.marcapEok = eok;
                    st.weight = Number(Math.pow(Math.max(eok, 300), 0.72).toFixed(2));
                }
                st._liveLocked = true;
            });
        });
        US_SECTOR_TREE.forEach(sec => {
            sec.stocks.forEach(st => {
                const up = String(st.code || '').toUpperCase();
                const info = qMap[up] || qMap[up.replace('.', '-')];
                if (!info || !(Number(info.price) > 0)) return;
                const px = Number(info.price);
                const chg = (info.chg !== null && info.chg !== undefined && Number.isFinite(Number(info.chg))) ? Number(info.chg) : null;
                if (Math.abs(Number(st.price || 0) - px) > 1e-6 || (chg !== null && Math.abs(Number(st.chg || 0) - chg) > 1e-4)) {
                    usChanged = true;
                }
                st.price = px;
                if (chg !== null) st.chg = chg;
                st._liveLocked = true;
            });
        });
        return (homeState.heatmapTab === 'US') ? usChanged : krChanged;
    }

    if (!window._mhLiveQuotesBusBound) {
        window._mhLiveQuotesBusBound = true;
        window.addEventListener('dajavata:live-quotes-updated', (ev) => {
            try {
                const detail = (ev && ev.detail) || {};
                const box = document.getElementById('main-home-dashboard');
                if (isMainHomeVisible(box) && window._dajavataMarketNoteCache) {
                    renderMainHomeMacroPulse(window._dajavataMarketNoteCache);
                }
                if (detail.source === 'heatmap-kr35' || detail.source === 'heatmap-us') return;
                const qMap = (detail.quotes && typeof detail.quotes === 'object')
                    ? detail.quotes
                    : (window.DajavataLiveQuotes && typeof window.DajavataLiveQuotes.getAllQuotes === 'function' ? window.DajavataLiveQuotes.getAllQuotes() : null);
                const changed = applyBusQuotesToSectorTrees(qMap);
                if (changed && isMainHomeVisible(box)) {
                    // [v226 U5 / v229 P1-02] True differential in-place treemap tile patch (data-tm-code, .tm-chg, .tm-px, getHeatmapColor)
                    const isStockHmTab = (homeState.heatmapTab === 'KR' || homeState.heatmapTab === 'US');
                    const echartsBox = document.getElementById('mh-tm-echarts-box');
                    const echartsVisible = !!(echartsBox && echartsBox.style.display !== 'none');
                    const tiles = isStockHmTab ? box.querySelectorAll('.mh-tm-tile[data-tm-code][data-tm-theme="0"]') : [];
                    if (isStockHmTab && !echartsVisible && tiles.length > 0 && qMap) {
                        tiles.forEach(tile => {
                            const cd = String(tile.getAttribute('data-tm-code') || '').trim().toUpperCase();
                            const q = qMap[cd] || qMap[cd.replace('.', '-')];
                            if (!q) return;
                            const hasChg = q.chg != null && Number.isFinite(Number(q.chg));
                            const hasPx = Number(q.price) > 0;
                            if (!hasChg && !hasPx) return;
                            let chgStr = '';
                            if (hasChg) {
                                const chgNum = Number(q.chg);
                                chgStr = `${chgNum > 0 ? '+' : ''}${chgNum.toFixed(2)}%`;
                                const chgEl = tile.querySelector('.tm-chg');
                                if (chgEl) chgEl.textContent = chgStr;
                                tile.style.background = getHeatmapColor(chgNum);
                            }
                            let pxStr = '';
                            if (hasPx) {
                                const pxNum = Number(q.price);
                                pxStr = homeState.heatmapTab === 'US'
                                    ? `$${pxNum.toLocaleString('en-US', { minimumFractionDigits: pxNum < 1 ? 4 : 2, maximumFractionDigits: pxNum < 1 ? 4 : 2 })}`
                                    : `${Math.round(pxNum).toLocaleString()}원`;
                                const pxEl = tile.querySelector('.tm-px');
                                if (pxEl) pxEl.textContent = pxStr;
                            }
                            if (tile.title) {
                                const nm = tile.getAttribute('data-tm-name') || cd;
                                const curChgTxt = chgStr || (tile.querySelector('.tm-chg') ? tile.querySelector('.tm-chg').textContent : '');
                                const curPxTxt = pxStr || (tile.querySelector('.tm-px') ? tile.querySelector('.tm-px').textContent : '');
                                tile.title = `${nm} (${cd}) · ${curPxTxt} (${curChgTxt}) — 클릭 시 상세 브리핑`;
                            }
                        });
                        // [v232 P2-1] Refresh breadth bar counts & sector averages in place without rebuilding treemap DOM
                        const oldBreadth = box.querySelector('#mh-breadth-bar');
                        if (oldBreadth && typeof renderTreemapBreadthBarHtml === 'function') {
                            const freshHtml = renderTreemapBreadthBarHtml(buildActiveSectorTree());
                            if (freshHtml) {
                                const tmp = document.createElement('div');
                                tmp.innerHTML = freshHtml.trim();
                                const nextBreadth = tmp.firstElementChild;
                                if (nextBreadth) {
                                    oldBreadth.replaceWith(nextBreadth);
                                    nextBreadth.querySelectorAll('[data-mh-sec-pick]').forEach(btn => {
                                        btn.addEventListener('click', () => {
                                            const sec = btn.getAttribute('data-mh-sec-pick') || '';
                                            const inp = box.querySelector('#mh-treemap-search');
                                            if (inp) {
                                                homeState.treemapSearch = (homeState.treemapSearch === sec) ? '' : sec;
                                                inp.value = homeState.treemapSearch;
                                                applyTreemapSearchHighlight(box);
                                            }
                                        });
                                    });
                                }
                            }
                        }
                    } else if (isStockHmTab) {
                        renderMainHomeDashboardSafe(true);
                    }
                }
            } catch (e) {}
        });
        // [v138 P1-11 / U-08 / v149 S2] Live-sync Home My Positions & Portfolio Triage Strip when watchlist/thesis/vault updates
        ['dajavata:watchlist-updated', 'dajavata:thesis-checks-updated', 'dajavata:vault-restored', 'dajavata:fx-updated'].forEach(evName => {
            window.addEventListener(evName, () => {
                try {
                    const box = document.getElementById('main-home-dashboard');
                    if (isMainHomeVisible(box)) {
                        if (window._dajavataMarketNoteCache) renderMainHomeMacroPulse(window._dajavataMarketNoteCache);
                        renderMainHomePortfolioTriageStrip();
                    }
                } catch (e) {}
            });
        });
        // [v178 B-26] Immediately re-paint Home Treemap tiles when Global Color Flip toggles
        window.addEventListener('dajavata:candle-colors-changed', () => {
            try {
                const box = document.getElementById('main-home-dashboard');
                if (isMainHomeVisible(box)) renderMainHomeDashboardSafe(true);
            } catch (e) {}
        });
    }

    window.MainHome = {
        render: renderMainHomeDashboard,
        renderSafe: renderMainHomeDashboardSafe,
        getHeatmapTab: () => homeState.heatmapTab,
        syncLivePrices: syncMainHomeLivePrices,
        refreshBriefing: () => loadDailyAiBriefingBanner(false),
        getSectorTrees: () => ({ kr: KR_SECTOR_TREE, us: US_SECTOR_TREE })
    };

    document.addEventListener('DOMContentLoaded', () => {
        loadCurrentUser();
        let hasDeepLink = false;
        try {
            const spInit = new URLSearchParams(window.location.search);
            const pathInit = String(window.location.pathname || '/');
            const isPathDeepLink = /^\/(books|company|insight|insights|learning|math|theme)\b/i.test(pathInit);
            hasDeepLink = !!(spInit.get('view') || spInit.get('action') || isPathDeepLink);
        } catch (e) {}
        if (!hasDeepLink) {
            renderMainHomeDashboard();
            // [v234 B20 + UP-02] 미로그인(익명) 홈 진입 시 /api/community/data를 idle 후 지연 로드하여 초기 렌더 부하 축소
            let hasSavedCommUser = false;
            try {
                hasSavedCommUser = !!(localStorage.getItem(USER_STORAGE_KEY) || (state.user && state.user.id));
            } catch (e) {}
            if (hasSavedCommUser) {
                ensureCommunityDataLoaded().then(() => {
                    syncHeaderAuthWidget();
                });
            } else {
                const _deferHomeComm = () => {
                    const ric = window.requestIdleCallback || ((cb) => setTimeout(cb, 1600));
                    ric(() => {
                        ensureCommunityDataLoaded().then(() => { syncHeaderAuthWidget(); });
                    }, { timeout: 3200 });
                };
                if (document.readyState === 'complete') _deferHomeComm();
                else window.addEventListener('load', _deferHomeComm, { once: true });
            }
        } else {
            // [v221 Lossless Speed] On non-community deep links (?view=scanner etc.), defer /api/community/data (1.1s Render API) until after load idle so chart/target view renders immediately
            const _vDeep = (new URLSearchParams(window.location.search).get('view') || '').toLowerCase();
            if (_vDeep === 'community' || _vDeep === 'community-hub') {
                ensureCommunityDataLoaded().then(() => { syncHeaderAuthWidget(); });
            } else {
                const _deferComm = () => {
                    const ric = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
                    ric(() => {
                        ensureCommunityDataLoaded().then(() => { syncHeaderAuthWidget(); });
                    }, { timeout: 3500 });
                };
                if (document.readyState === 'complete') _deferComm();
                else window.addEventListener('load', _deferComm, { once: true });
            }
        }

        trackVisitorActivity('홈페이지 메인 진입', true);

        document.querySelectorAll('.menu-section li').forEach(li => {
            li.addEventListener('click', () => {
                const act = li.getAttribute('data-action') || '';
                if (!act.startsWith('community-')) {
                    window.CommunityHub.hide();
                    trackVisitorActivity(li.textContent.trim().slice(0, 24));
                }
            });
        });

        try {
            const params = new URLSearchParams(window.location.search);
            const vParam = params.get('view');
            if ((vParam === 'community' || vParam === 'community-hub') && !window._dajavataUserNavigated) {
                const box = document.getElementById('community-hub-container');
                if (!box || box.style.display === 'none') {
                    window.CommunityHub.navigate(params.get('tab') || 'community-vault', { skipUrlPush: true });
                }
            }
        } catch (e) {}
    });
})();
