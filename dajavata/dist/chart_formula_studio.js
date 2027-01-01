/* ============================================================================
 * DAJAVATA Custom Formula Studio & Unified Indicator Search (v1.0.0)
 * - TradingView-style Unified Search Modal (31+ built-in + V2 15 + Custom + Library)
 * - Kiwoom HTS-style Formula Manager Modal (5 plots, params, lines, baselines, signals)
 * - Slim Active Chip Bar above main chart (hidden when 0 active)
 * - High-speed Canvas Overlay + Auto-Stacking Signal Renderer (up to 30 simultaneous)
 * - Lower Custom Oscillator Drawer (2x2 grid, X/Y axes, pills, crosshair sync, resize)
 * ============================================================================ */
(function () {
    'use strict';

    const OWNER_STUDIO_KEY = 'dajavata_owner_studio_v1';

    function isOwnerStudio() {
        try {
            // [v140 P0-05] Require authenticated admin session before exposing raw formula editor/code
            if (sessionStorage.getItem('dajavata_admin') !== '1') return false;
            return localStorage.getItem(OWNER_STUDIO_KEY) === '1';
        } catch (e) {
            return false;
        }
    }

    function showOwnerToast(msg) {
        try {
            const prev = document.getElementById('cfs-owner-toast');
            if (prev) prev.remove();
            const t = document.createElement('div');
            t.id = 'cfs-owner-toast';
            t.className = 'cfs-owner-toast';
            t.textContent = msg;
            document.body.appendChild(t);
            setTimeout(() => { if (t.parentNode) t.remove(); }, 2200);
        } catch (e) {}
    }

    function contrastTextColor(hex) {
        const s = String(hex || '').replace('#', '').trim();
        if (s.length !== 3 && s.length !== 6) return '#0f172a';
        const full = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
        const r = parseInt(full.slice(0, 2), 16);
        const g = parseInt(full.slice(2, 4), 16);
        const b = parseInt(full.slice(4, 6), 16);
        if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return '#0f172a';
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return lum > 0.56 ? '#0f172a' : '#ffffff';
    }

    const state = {
        candles: [],
        stock: null,
        isOverseas: false,
        tf: '1D',
        datasetKey: '',
        chartRef: null,
        seriesRef: null,
        redrawCb: null,
        results: new Map(), // formulaId -> eval result
        hoverTime: null,
        visibleRange: null,
        container: null,
        activeModal: null,
        activeParamPop: null,
        highlightFormulaId: null,
        highlightPlot: null,
        highlightBarcolorRule: null,
        previewParamOverrides: new Map(),
        previewStyleOverrides: new Map(),
        _lastYProbe: null,
        _ySettleRaf1: 0,
        _ySettleRaf2: 0,
        _hollowAppliedSeries: null,
        _hollowAppliedState: null
    };

    // Catalog of existing built-in indicators (maps cleanly to existing DOM controls)
    const BUILTIN_CATALOG = [
        { key: 'builtin:ict-zones', name: '🌐 ICT 구름대 (8대 스마트머니)', cat: '기본 차트', desc: 'Bullish/Bearish FVG, Order Block, IFVG, BPR 자동 작도', selector: 'button.cs-ind-btn[data-ind="ict-zones"]', type: 'btn' },
        { key: 'builtin:high-prob', name: '⚡ 고확률 구름대만', cat: '기본 차트', desc: '유동성 스윕(BSL/SSL) 검증 완료 구름대 필터', selector: '#cs-btn-high-prob', type: 'btn' },
        { key: 'builtin:ict-signals', name: '🎯 ICT 타점', cat: '기본 차트', desc: '유동성 스윕 후 기관 매수/매도 타점', selector: 'button.cs-ind-btn[data-ind="ict-signals"]', type: 'btn' },
        { key: 'builtin:hts-signals', name: '🧪 HTS 급소', cat: '기본 차트', desc: 'HTS 4대 급소 (상승/하락 FVG · SSL/BSL 스윕)', selector: 'button.cs-ind-btn[data-ind="hts-signals"]', type: 'btn' },
        { key: 'builtin:wilder-rsi', name: '📊 Wilder RSI', cat: '기본 차트', desc: 'Wilder RSI(14) 및 골든/데드 크로스', selector: 'button.cs-ind-btn[data-ind="wilder-rsi"]', type: 'btn' },
        { key: 'builtin:support-line', name: '🛡️ AI 지지선', cat: '기본 차트', desc: 'AI 실시간 자동 스윙 지지 추세선', selector: 'button.cs-ind-btn[data-ind="support-line"]', type: 'btn' },
        { key: 'builtin:accum', name: '🏦 외인·기관 매집대 / 미국 VPVR', cat: '기본 차트', desc: 'KRX 외국인·기관 추정 매집 평단가 (미장 대량거래 VPVR)', selector: '#cs-chk-investor-accum', type: 'chk' },
        { key: 'builtin:vrvp', name: '📊 매물대 VRVP', cat: '기본 차트', desc: '가시 구간 30레벨 거래량 매물대 + POC + 70% VA', selector: '#cs-chk-vrvp', type: 'chk' },
        { key: 'builtin:vcp', name: '📐 VCP 패턴 (미너비니)', cat: '퀀트 랩 V1', desc: '변동성 수축 패턴 및 Stage 2 돌파 피벗', selector: '#cs-chk-ql-vcp', type: 'chk' },
        { key: 'builtin:oneil', name: '🛡️ 오닐 FTD·분배일', cat: '퀀트 랩 V1', desc: '윌리엄 오닐 기관 분배일(D) 및 바닥 확인일(FTD)', selector: '#cs-chk-ql-oneil', type: 'chk' },
        { key: 'builtin:stockbee', name: '🚀 Stockbee MB·EP', cat: '퀀트 랩 V1', desc: '4% 모멘텀 버스트 및 에피소딕 피벗(EP)', selector: '#cs-chk-ql-stockbee', type: 'chk' },
        { key: 'builtin:score', name: '📊 4축 스코어', cat: '퀀트 랩 V1', desc: '추세·확인·변동성·참여도 4축 정량 관측', selector: '#cs-chk-ql-score', type: 'chk' },
        { key: 'builtin:fib', name: '🌀 자동 피보나치', cat: '퀀트 랩 V1', desc: 'ATR 자동 파동 및 3대 피보나치 풀백/반전 존', selector: '#cs-chk-ql-fib', type: 'chk' },
        { key: 'builtin:vsr', name: '🧱 볼륨 지지·저항', cat: '퀀트 랩 V1', desc: '거래량 집중 피벗 지지·저항 및 S/R Flip', selector: '#cs-chk-ql-vsr', type: 'chk' },
        { key: 'builtin:smc', name: '🏛️ SMC 구조·유동성', cat: '퀀트 랩 V1', desc: 'BOS·CHoCH 시장 구조 및 EQH/EQL 유동성', selector: '#cs-chk-ql-smc', type: 'chk' },
        { key: 'builtin:klc', name: '🎯 키레벨 합류존', cat: '퀀트 랩 V1', desc: '다중 근거 ATR 합류 점수화 지지·저항 존', selector: '#cs-chk-ql-klc', type: 'chk' },
        { key: 'builtin:mtf', name: '🧩 MTF 매트릭스 (6분할)', cat: '퀀트 랩 V1', desc: '상위봉 캔들·RSI·MACD·RTI·ASI·Range Osc 6분할', selector: '#cs-chk-ql-mtf', type: 'chk' },
        { key: 'builtin:acp', name: '🔺 오토 패턴 (13종)', cat: '퀀트 랩 V1', desc: '채널·쐐기·삼각형 13종 자동 식별 및 돌파 판정', selector: '#cs-chk-ql-acp', type: 'chk' },
        { key: 'builtin:top5', name: '⚡ 슈퍼트렌드·스퀴즈·VixFix', cat: '퀀트 랩 V1', desc: '슈퍼트렌드 + 스퀴즈 모멘텀 + 윌리엄스 Vix Fix', selector: '#cs-chk-ql-top5', type: 'chk' },
        { key: 'builtin:classic', name: '📚 클래식 팩 (일목·5EMA·BB·Stoch·ADX)', cat: '퀀트 랩 V1', desc: '일목구름 + 5-EMA + 볼린저밴드 + 스토캐스틱 + ADX', selector: '#cs-chk-ql-classic', type: 'chk' },
        { key: 'builtin:avwap', name: '⚓ 앵커드 VWAP', cat: '퀀트 랩 V1', desc: '브라이언 섀넌 Higher-Low 리앵커링 AVWAP', selector: '#cs-chk-ql-avwap', type: 'chk' },
        { key: 'builtin:ml', name: '🤖 로렌츠 ML', cat: '퀀트 랩 V1', desc: '로렌츠 거리 머신러닝 k-NN 분류 + RQ 커널', selector: '#cs-chk-ql-ml', type: 'chk' },
        { key: 'builtin:cipher', name: '🌊 웨이브·사이퍼B·QQE', cat: '퀀트 랩 V1', desc: 'WaveTrend + VuManChu Cipher B + QQE MOD', selector: '#cs-chk-ql-cipher', type: 'chk' },
        { key: 'builtin:mdiv', name: '🔀 10종 다이버전스', cat: '퀀트 랩 V1', desc: '10대 오실레이터 자동 합의 다이버전스', selector: '#cs-chk-ql-mdiv', type: 'chk' },
        { key: 'builtin:atrend', name: '🎯 알파·헐·샹들리에', cat: '퀀트 랩 V1', desc: 'AlphaTrend + Hull Suite + Chandelier + UT Bot', selector: '#cs-chk-ql-atrend', type: 'chk' },
        { key: 'builtin:nw', name: '📈 커널 회귀 밴드', cat: '퀀트 랩 V1', desc: '인과적 Nadaraya-Watson 커널 회귀 밴드', selector: '#cs-chk-ql-nw', type: 'chk' }
    ];

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function isLight() {
        return typeof document !== 'undefined' && document.body && document.body.classList.contains('light-theme');
    }

    function fmtNum(v) {
        if (!Number.isFinite(v)) return '-';
        const a = Math.abs(v);
        if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
        if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
        if (a >= 1e4) return Math.round(v).toLocaleString();
        if (a >= 100) return state.isOverseas ? v.toFixed(2) : v.toFixed(1);
        if (a >= 1) return v.toFixed(2);
        return v.toFixed(3);
    }

    function fmtAxisDate(t, isIntraday) {
        if (t == null) return '';
        if (typeof t === 'string') {
            return t.length >= 10 ? `${t.slice(2, 4)}.${t.slice(5, 7)}.${t.slice(8, 10)}` : t;
        }
        if (typeof t === 'object' && t.year) {
            return `${String(t.year).slice(-2)}.${String(t.month).padStart(2, '0')}.${String(t.day).padStart(2, '0')}`;
        }
        const num = Number(t);
        if (!Number.isFinite(num)) return '';
        const ms = num > 1e12 ? num : num * 1000;
        const d = new Date(ms + 9 * 3600 * 1000);
        if (isIntraday) {
            return `${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
        }
        return `${String(d.getUTCFullYear()).slice(-2)}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
    }

    function isIntradayTf(tf) {
        return /^(?:\d+[mh]|minute)/.test(String(tf || ''));
    }

    function isBuiltinActive(item) {
        if (item.v2Id) {
            const keys = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function')
                ? window.ChartQuantLabV2.getActiveKeys() : [];
            return keys.includes(item.v2Id);
        }
        if (item.v3Id) {
            const keys = (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getActiveKeys === 'function')
                ? window.ChartQuantLabV3.getActiveKeys() : [];
            return keys.includes(item.v3Id);
        }
        const el = document.querySelector(item.selector);
        if (!el) return false;
        return item.type === 'chk' ? !!el.checked : el.classList.contains('active');
    }

    function toggleBuiltin(item) {
        if (item.v2Id) {
            if (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function' && typeof window.ChartQuantLabV2.applyCustomKeys === 'function') {
                const cur = new Set(window.ChartQuantLabV2.getActiveKeys());
                if (cur.has(item.v2Id)) cur.delete(item.v2Id);
                else cur.add(item.v2Id);
                window.ChartQuantLabV2.applyCustomKeys(Array.from(cur));
            }
            return;
        }
        if (item.v3Id) {
            if (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getActiveKeys === 'function' && typeof window.ChartQuantLabV3.applyCustomKeys === 'function') {
                const cur = new Set(window.ChartQuantLabV3.getActiveKeys());
                if (cur.has(item.v3Id)) cur.delete(item.v3Id);
                else cur.add(item.v3Id);
                window.ChartQuantLabV3.applyCustomKeys(Array.from(cur));
            }
            return;
        }
        const el = document.querySelector(item.selector);
        if (!el) return;
        el.click();
    }

    const externalRegistry = [];
    window.DajavataIndicatorRegistry = {
        register(items) {
            if (!Array.isArray(items)) return;
            items.forEach(it => {
                if (!it || !it.key || externalRegistry.some(x => x.key === it.key)) return;
                externalRegistry.push(it);
            });
        },
        getAll() { return externalRegistry.slice(); }
    };

    function getAllBuiltins() {
        const list = BUILTIN_CATALOG.slice();
        if (window.ChartQuantLabV2 && Array.isArray(window.ChartQuantLabV2.ALL_ITEMS)) {
            window.ChartQuantLabV2.ALL_ITEMS.forEach(it => {
                list.push({
                    key: `v2:${it.id}`,
                    v2Id: it.id,
                    name: it.name,
                    cat: '퀀트 랩 V2 (TV TOP 15)',
                    desc: it.desc || '',
                    isV2: true
                });
            });
        }
        if (window.ChartQuantLabV3 && Array.isArray(window.ChartQuantLabV3.ALL_ITEMS)) {
            window.ChartQuantLabV3.ALL_ITEMS.forEach(it => {
                list.push({
                    key: `v3:${it.id}`,
                    v3Id: it.id,
                    name: `🧠 ${it.name}`,
                    cat: '퀀트 랩 V3 (AI·구조·확률)',
                    desc: it.desc || '',
                    isV3: true
                });
            });
        }
        externalRegistry.forEach(it => list.push(it));
        return list;
    }

    // ------------------------------------------------------------------------
    // Evaluation & Redraw Pipeline
    // ------------------------------------------------------------------------
    function fmtParamLabelNum(v) {
        const n = Number(v);
        if (!Number.isFinite(n)) return String(v);
        return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4)));
    }

    function replaceParamNumberInLabel(text, key, defVal, curVal) {
        const s = String(text || '');
        if (!s || !Number.isFinite(defVal) || !Number.isFinite(curVal) || defVal === curVal) return s;
        const kLow = String(key || '').toLowerCase();
        const isPctParam = kLow === 'pct' || kLow.endsWith('pct');
        const defStr = fmtParamLabelNum(defVal);
        const curStr = fmtParamLabelNum(curVal);
        const variants = new Set([defStr]);
        if (Number.isInteger(defVal)) variants.add(`${defStr}.0`);
        const pat = Array.from(variants)
            .sort((a, b) => b.length - a.length)
            .map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('|');
        const rx = new RegExp(`(?<![0-9.A-Za-z])(${pat})(?![0-9.])`, 'g');
        return s.replace(rx, (match, g1, offset, full) => {
            const prev = offset > 0 ? full[offset - 1] : '';
            const after = full.slice(offset + match.length);
            if (!isPctParam && after.startsWith('%')) return match;
            if (/^(차|단계|단|색|년|종|분할)/.test(after)) return match;
            if (prev === '팬' || prev === 'T' || prev === 't') return match;
            return curStr;
        });
    }

    function getDefaultParamsForFormula(formula) {
        const V = window.ChartFormulaVault;
        if (!V || !formula || !V.getLibrary) return null;
        const lib = V.getLibrary();
        if (!Array.isArray(lib) || !lib.length) return null;
        const m = lib.find(x => x && x.id === formula.id);
        return (m && m.params && typeof m.params === 'object') ? m.params : null;
    }

    function applySinglePassParamReplacements(text, changes) {
        const s = String(text || '');
        if (!s || !changes.length) return s;
        // Single-pass alternation prevents A->B then B->C cascading overwrites ([v150 P1-09] allow % params like OTT Pct)
        const map = new Map();
        const pctAllowed = new Set();
        const toks = [];
        changes.forEach(ch => {
            const ds = fmtParamLabelNum(ch.dv);
            if (!ds || map.has(ds)) return;
            map.set(ds, fmtParamLabelNum(ch.cv));
            const kLow = String(ch.key || '').toLowerCase();
            if (kLow === 'pct' || kLow.endsWith('pct') || kLow.includes('rate') || kLow.includes('ratio')) pctAllowed.add(ds);
            toks.push(ds.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        });
        if (!toks.length) return s;
        toks.sort((a, b) => b.length - a.length);
        const rx = new RegExp(`(?<![0-9A-Za-z_.])(${toks.join('|')})(?![0-9.A-Za-z_]|\\s*(?:단계|차|단|년|스팬))`, 'g');
        return s.replace(rx, (m, g1, offset, full) => {
            if (!map.has(g1)) return m;
            const after = full.slice(offset + m.length);
            if (after.startsWith('%') && !pctAllowed.has(g1)) return m;
            return map.get(g1);
        });
    }

    function resolveDynamicFormulaName(formula, effParams) {
        if (!formula) return '';
        const baseName = String(formula.name || '');
        const curP = effParams || formula.params;
        const defP = getDefaultParamsForFormula(formula);
        if (!curP || !defP) return baseName;
        const defVals = Object.values(defP).map(Number).filter(Number.isFinite);
        const changes = [];
        Object.keys(defP).forEach(k => {
            const dv = Number(defP[k]);
            const cv = Number(curP[k]);
            if (!Number.isFinite(dv) || !Number.isFinite(cv) || dv === cv) return;
            if (defVals.filter(v => v === dv).length > 1) return;
            changes.push({ key: k, dv, cv });
        });
        if (!changes.length) return baseName;
        return applySinglePassParamReplacements(baseName, changes);
    }

    function resolveDynamicPlotName(formula, plot, effParams) {
        const baseName = String((plot && plot.name) || '');
        if (!formula || !plot || !baseName) return baseName;
        const curP = effParams || formula.params;
        const defP = getDefaultParamsForFormula(formula);
        if (!curP || !defP) return baseName;
        const srcPlot = Array.isArray(formula.plots)
            ? (formula.plots[plot.index] || formula.plots.find(p => p && p.name === baseName))
            : null;
        const codeStr = String((plot.code || (srcPlot && srcPlot.code) || ''));
        const irNode = plot.ir || (srcPlot && srcPlot.ir) || null;
        const irIdents = (!codeStr && Array.isArray(irNode) && window.ChartFormulaEngine && typeof window.ChartFormulaEngine.extractIdentNamesFromIr === 'function')
            ? window.ChartFormulaEngine.extractIdentNamesFromIr(irNode)
            : null;
        const isParamUsed = (k) => {
            if (codeStr) {
                const kEsc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const refRx = new RegExp(`(?<![A-Za-z0-9_\\uAC00-\\uD7A3])${kEsc}(?![A-Za-z0-9_\\uAC00-\\uD7A3])`, 'i');
                return refRx.test(codeStr);
            }
            if (irIdents) return irIdents.has(String(k).toLowerCase());
            return true;
        };
        // Duplicate-default guard across params referenced by this plot (e.g. HalfTrend Amp=2, Dev=2)
        const refDefVals = [];
        Object.keys(defP).forEach(k => {
            if (!isParamUsed(k)) return;
            const dv = Number(defP[k]);
            if (Number.isFinite(dv)) refDefVals.push(dv);
        });
        const changes = [];
        Object.keys(defP).forEach(k => {
            const dv = Number(defP[k]);
            const cv = Number(curP[k]);
            if (!Number.isFinite(dv) || !Number.isFinite(cv) || dv === cv) return;
            if (!isParamUsed(k)) return;
            if (refDefVals.filter(v => v === dv).length > 1) return;
            changes.push({ key: k, dv, cv });
        });
        if (!changes.length) return baseName;
        return applySinglePassParamReplacements(baseName, changes);
    }

    function getEffectiveFormula(f) {
        if (!f) return f;
        const pMap = state.previewParamOverrides;
        const sMap = state.previewStyleOverrides;
        const ovP = pMap && pMap.get(f.id);
        const ovS = sMap && sMap.get(f.id);
        if (!ovP && !ovS) return f;
        return { ...f, ...(ovS || {}), ...(ovP ? { params: ovP } : {}) };
    }

    function recomputeAllActive() {
        state.results.clear();
        const V = window.ChartFormulaVault;
        const E = window.ChartFormulaEngine;
        if (V && state.highlightFormulaId && (!V.isActive(state.highlightFormulaId) || V.isHidden(state.highlightFormulaId))) {
            state.highlightFormulaId = null;
        }
        if (V && state.highlightPlot && (!V.isActive(state.highlightPlot.formulaId) || V.isHidden(state.highlightPlot.formulaId))) {
            state.highlightPlot = null;
        }
        if (!V || !E || !state.candles.length) {
            renderActiveChipBar();
            renderLegendRibbon();
            renderOscDrawer();
            return;
        }
        const actives = V.getActiveFormulas();
        const ufs = V.getUserFunctions();
        const previewMap = state.previewParamOverrides || (state.previewParamOverrides = new Map());
        const styleMap = state.previewStyleOverrides || (state.previewStyleOverrides = new Map());
        actives.forEach(f => {
            if (V.isHidden(f.id)) return;
            const ovParams = previewMap.get(f.id);
            const ovStyle = styleMap.get(f.id);
            const effF = (ovParams || ovStyle) ? { ...f, ...(ovStyle || {}), ...(ovParams ? { params: ovParams } : {}) } : f;
            const evalOpts = (ovParams || ovStyle) ? { isOverseas: state.isOverseas, skipCache: true } : { isOverseas: state.isOverseas };
            const res = E.evaluateFormula(effF, state.candles, ufs, state.datasetKey, evalOpts);
            if (res && res.ok && res.kind === 'indicator' && Array.isArray(res.plots)) {
                res.plots.forEach(pl => {
                    pl.displayName = resolveDynamicPlotName(effF, pl, effF.params);
                });
            }
            state.results.set(f.id, res);
        });
        applyHollowCandleMode(state.seriesRef);
        renderActiveChipBar();
        renderLegendRibbon();
        renderOscDrawer();
        triggerMainRedraw();
        try { window.dispatchEvent(new CustomEvent('dajavata:formula-recomputed')); } catch (e) {}
    }

    function applyHollowCandleMode(series) {
        const V = window.ChartFormulaVault;
        if (!V) return;
        const manualHollow = !!(V.getUiPrefs().hollowCandles);
        const hasBarcolor = V.getActiveFormulas().some(f => !V.isHidden(f.id) && f.kind === 'barcolor');
        const shouldHollow = manualHollow || hasBarcolor;
        const btn = document.getElementById('cfs-btn-hollow-candles');
        if (btn) {
            btn.classList.toggle('active', shouldHollow);
            btn.textContent = (hasBarcolor && !manualHollow) ? '🕯️ 속빈(자동)' : '🕯️ 속빈 캔들';
            btn.title = hasBarcolor && !manualHollow
                ? '캔들 색칠 수식이 활성화되어 자동으로 속빈 캔들(몸통 투명) 모드가 켜졌습니다. 클릭하면 수동 고정됩니다.'
                : (manualHollow ? '속빈 캔들(몸통 투명 · 테두리/꼬리 색 유지) ON — 클릭 시 일반 채움 캔들로 전환' : '속빈 캔들(몸통 투명 · 테두리/꼬리 색 유지) 전환');
        }
        const ser = series || state.seriesRef;
        if (!ser || typeof ser.applyOptions !== 'function') return;
        const uxColors = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
            ? window.DajavataWorkspaceUX.getCandleColors()
            : { up: '#ef4444', down: '#3b82f6', upBorder: '#ef4444', downBorder: '#3b82f6', mode: 'kr' };
        const colorKey = `${shouldHollow}|${uxColors.up}|${uxColors.down}`;
        if (state._hollowAppliedSeries === ser && state._hollowAppliedState === colorKey) return;
        try {
            if (shouldHollow) {
                ser.applyOptions({
                    upColor: 'rgba(0, 0, 0, 0)',
                    downColor: 'rgba(0, 0, 0, 0)',
                    borderVisible: true,
                    borderUpColor: uxColors.upBorder || uxColors.up,
                    borderDownColor: uxColors.downBorder || uxColors.down,
                    wickUpColor: uxColors.up,
                    wickDownColor: uxColors.down
                });
            } else {
                ser.applyOptions({
                    upColor: uxColors.up,
                    downColor: uxColors.down,
                    borderVisible: true,
                    borderUpColor: uxColors.upBorder || uxColors.up,
                    borderDownColor: uxColors.downBorder || uxColors.down,
                    wickUpColor: uxColors.up,
                    wickDownColor: uxColors.down
                });
            }
            state._hollowAppliedSeries = ser;
            state._hollowAppliedState = colorKey;
        } catch (e) {}
    }

    function triggerMainRedraw() {
        if (typeof state.redrawCb === 'function') {
            try { state.redrawCb(); } catch (e) {}
        }
    }

    function onCandlesLoaded(candles, stock, isOverseas, tf, opts) {
        const isReplayTick = !!(opts && opts.isReplayTick);
        state.candles = Array.isArray(candles) ? candles : [];
        state.stock = stock || null;
        state.isOverseas = !!isOverseas;
        state.tf = tf || '1D';
        state.datasetKey = `${stock ? stock.code : ''}|${state.tf}`;
        if (!isReplayTick) {
            state.visibleRange = null;
            recomputeAllActive();
            return;
        }
        // [v161 P1-13] Fast canvas-only recompute on Bar Replay tick (no full toolbar/ribbon/osc innerHTML rebuild)
        const V = window.ChartFormulaVault;
        const E = window.ChartFormulaEngine;
        if (!V || !E || !state.candles.length) return;
        const ufs = V.getUserFunctions();
        V.getActiveFormulas().forEach(f => {
            if (!V.isHidden(f.id)) {
                const ef = getEffectiveFormula(f);
                state.results.set(f.id, E.evaluateFormula(ef, state.candles, ufs, `${state.datasetKey}|rp${state.candles.length}`, { isOverseas: state.isOverseas, skipCache: true }));
            }
        });
        if (document.getElementById('cfs-osc-wrap')?.classList.contains('is-visible')) {
            scheduleOscRedraw();
        }
    }

    // ------------------------------------------------------------------------
    // Active Custom Chip Bar (#cs-custom-formula-active-bar)
    // ------------------------------------------------------------------------
    function closeParamPop(revertIfDirty = false) {
        if (state._paramPopPreviewTimer) {
            clearTimeout(state._paramPopPreviewTimer);
            state._paramPopPreviewTimer = null;
        }
        if (revertIfDirty && state._paramPopRevert) {
            try { state._paramPopRevert(); } catch (e) {}
        }
        state._paramPopRevert = null;
        if (state.activeParamPop) {
            state.activeParamPop.remove();
            state.activeParamPop = null;
        }
    }

    const PARAM_HINTS = {
        P1: '1차 기간', P2: '2차 기간', P3: '3차 기간', P4: '4차 기간',
        EMA_P: 'EMA 추세 기간', Period: '기준 기간', ATR_P: 'ATR 기간', ATR_Mult: 'ATR 배수',
        BuyTop: '매집존 상단(ATR)', BuyBot: '매집존 하단(ATR)', TP1_Mult: '1차 익절(ATR)',
        TP2_Mult: '극단 익절(ATR)', AddBuy_Mult: '2차 매수(ATR)',
        LenFast: '단기 기간', LenSlow: '장기 기간', Fast: '단기', Mid: '중기', Slow: '장기',
        Short: '단기', Long: '장기', Signal: '시그널', Sig: '시그널',
        Short_Period: '단기 EMA', Long_Period: '장기 EMA', Signal_Period: '시그널 EMA',
        RSI_Period: 'RSI 기간', RSI_P: 'RSI 기간', RSI_MA: 'RSI 이평', Base_P: '기준 체급 기간',
        Channel: '동적 채널 기간', EnvP: '경계 채널 기간',
        InnerD: '내측 σ 배수', OuterD: '외측 σ 배수', InnerSigma: '내측 σ 배수', OuterSigma: '외측 σ 배수',
        LongP: '장기 기간', ShortP: '중기 기간', BB_Mult: '볼린저 σ', KC_Mult: '켈트너 배수',
        Smooth: '평활 기간', ShiftBars: '전방 이동 봉', Tenkan: '전환선 기간', Kijun: '기준선 기간', SpanB: '선행스팬2 기간',
        SqueezeP: '압축 측정 기간', Threshold: '강한 응축 임계값',
        Tier1: '1단계 배수', Tier2: '2단계 배수', Tier3: '3단계 배수', HighDays: '신고가 기간',
        Mult: '배수', BodyRatio: '최소 몸통 비율', ADX_P: 'ADX 기간', ADX_Min: 'ADX 최소강도',
        TSF_P: '회귀 예측 기간', NormP: 'Z-Score 기간', DispMult: '변위봉 배수', VolMult: '거래량 배수',
        Lookback: '탐색 기간', Level: '기준선', Pct: '이격률(%)', T3_P: 'T3 기간', Vidya_P: 'VIDYA 기간', CMO_P: 'CMO 기간',
        Sens: '민감도 배수', BB_P: '볼린저 기간', BB_K: '볼린저 σ 배수', DZ_Mult: '데드존 배수',
        Len: '기준 기간', FastLimit: '고속 상한(α)', SlowLimit: '저속 하한(α)',
        Streak_P: '연속봉 RSI', Rank_P: '백분위 기간', Cycle: '사이클 기간',
        Short1: '단기 빠른선', Short2: '단기 느린선', Short3: '단기 RSI', Long1: '장기 EMA', Long2: '장기 RSI',
        Amp: '스윙 진폭', Dev: 'ATR 채널 배수'
    };

    function cssColorToHex(col, fallback) {
        const s = String(col || '').trim();
        if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + s.slice(1).split('').map(c => c + c).join('').toLowerCase();
        const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (m) {
            const h = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
            return `#${h(m[1])}${h(m[2])}${h(m[3])}`;
        }
        return fallback || '#38bdf8';
    }

    function hexToRgba(hex, origCss, defaultAlpha) {
        const clean = cssColorToHex(hex, '#38bdf8').slice(1);
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        const am = String(origCss || '').match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/i);
        const a = am ? Number(am[1]) : (defaultAlpha || 0.16);
        return `rgba(${r},${g},${b},${Number.isFinite(a) ? a : 0.16})`;
    }

    function lineStyleGlyph(style, color, negColor) {
        const c = esc(color || '#38bdf8');
        if (style === 'histogram') {
            if (negColor) {
                return `<span class="cfs-leg-hist-glyph"><i style="background:${c}"></i><i style="background:${esc(negColor)}"></i></span>`;
            }
            return `<span class="cfs-leg-hist-glyph"><i style="background:${c}"></i></span>`;
        }
        const bStyle = style === 'dashed' ? 'dashed' : (style === 'dotted' ? 'dotted' : 'solid');
        return `<span class="cfs-leg-line-glyph" style="border-top:2.5px ${bStyle} ${c};"></span>`;
    }

    function openQuickParamPop(formula, anchorEl) {
        closeParamPop(true);
        const V = window.ChartFormulaVault;
        if (!V || !formula) return;
        const ownerMode = isOwnerStudio();
        const origParams = { ...(formula.params || {}) };
        const params = { ...origParams };
        const keys = Object.keys(params);
        let libList = V.getLibrary ? V.getLibrary() : [];
        let libMatch = libList.find(x => x && x.id === formula.id) || null;
        let previewDirty = false;
        let committed = false;

        const revertToOrig = () => {
            if (state.previewParamOverrides) state.previewParamOverrides.delete(formula.id);
            if (state.previewStyleOverrides) state.previewStyleOverrides.delete(formula.id);
            if (!previewDirty || committed) return;
            previewDirty = false;
            recomputeAllActive();
        };
        state._paramPopRevert = revertToOrig;

        // Build Visual Style Customization HTML (100% safe for all visitors — ZERO raw code exposed!)
        let styleHtml = '';
        if (formula.kind === 'indicator' && Array.isArray(formula.plots)) {
            const plotRows = formula.plots.map((p, idx) => {
                if (!p || (!Array.isArray(p.ir) && !String(p.code || '').trim())) return '';
                const st = p.style || 'line';
                const colHex = cssColorToHex(p.color, '#38bdf8');
                const negHex = cssColorToHex(p.negColor || '#3b82f6', '#3b82f6');
                const wVal = Number(p.width) || 1.6;
                const wOpts = [1, 1.5, 2, 2.5, 3, 4].map(wv => `<option value="${wv}" ${Math.abs(wVal - wv) < 0.26 ? 'selected' : ''}>${wv}px</option>`).join('');
                const dynPlotName = resolveDynamicPlotName(formula, { ...p, index: idx }, params);
                return `
                    <div class="cfs-style-row" data-st-plot="${idx}">
                        <label class="cfs-style-chk-lbl" title="이 선 표시/숨김">
                            <input type="checkbox" class="cfs-st-en" ${p.enabled !== false ? 'checked' : ''}>
                            <span class="cfs-style-name">${esc(dynPlotName || `라인 ${idx + 1}`)}</span>
                        </label>
                        <div class="cfs-style-ctrls">
                            <input type="color" class="cfs-color-inp cfs-st-col" value="${esc(colHex)}" title="${st === 'histogram' ? '양수(+) 막대 색상' : '선 색상'}">
                            <input type="color" class="cfs-color-inp cfs-st-neg" value="${esc(negHex)}" title="음수(-) 막대 색상" style="display:${st === 'histogram' ? 'inline-block' : 'none'};">
                            <select class="cfs-style-sel cfs-st-style" title="선 형태 선택 (실선·긴점선·점선·막대)">
                                <option value="line" ${st === 'line' ? 'selected' : ''}>실선</option>
                                <option value="dashed" ${st === 'dashed' ? 'selected' : ''}>긴점선</option>
                                <option value="dotted" ${st === 'dotted' ? 'selected' : ''}>점선</option>
                                <option value="histogram" ${st === 'histogram' ? 'selected' : ''}>막대</option>
                            </select>
                            <select class="cfs-width-sel cfs-st-width" title="선 굵기 (px)">${wOpts}</select>
                        </div>
                    </div>
                `;
            }).join('');
            const fillBlock = (formula.fill && typeof formula.fill === 'object' && formula.plots.length >= 2) ? `
                <div class="cfs-style-row cfs-style-fill-row">
                    <label class="cfs-style-chk-lbl">
                        <input type="checkbox" id="cfs-st-fill-en" ${formula.fill.enabled ? 'checked' : ''}>
                        <span class="cfs-style-name">구름대 채우기</span>
                    </label>
                    <div class="cfs-style-ctrls">
                        <span class="cfs-st-mini-lbl">상승</span>
                        <input type="color" class="cfs-color-inp" id="cfs-st-fill-up" value="${esc(cssColorToHex(formula.fill.upColor, '#10b981'))}" title="상승 구름 색상">
                        <span class="cfs-st-mini-lbl">하락</span>
                        <input type="color" class="cfs-color-inp" id="cfs-st-fill-dn" value="${esc(cssColorToHex(formula.fill.downColor, '#f43f5e'))}" title="하락 구름 색상">
                    </div>
                </div>
            ` : '';
            const embSigBlock = (formula.buySignalCode || formula.sellSignalCode || formula.buySignalIr || formula.sellSignalIr) ? `
                <div class="cfs-style-row cfs-style-fill-row">
                    <label class="cfs-style-chk-lbl">
                        <input type="checkbox" id="cfs-st-embsig-en" ${formula.showSignals !== false ? 'checked' : ''}>
                        <span class="cfs-style-name">내장 매수·매도 신호</span>
                    </label>
                    <div class="cfs-style-ctrls">
                        <span class="cfs-st-mini-lbl">매수</span>
                        <input type="color" class="cfs-color-inp" id="cfs-st-embsig-buy" value="${esc(cssColorToHex(formula.buyColor, '#10b981'))}" title="매수 신호 색상">
                        <span class="cfs-st-mini-lbl">매도</span>
                        <input type="color" class="cfs-color-inp" id="cfs-st-embsig-sell" value="${esc(cssColorToHex(formula.sellColor, '#ef4444'))}" title="매도 신호 색상">
                    </div>
                </div>
            ` : '';
            styleHtml = `
                <div class="cfs-pp-sec-title">🎨 라인 · 색상 · 굵기 · 형태</div>
                <div class="cfs-style-list">${plotRows}${fillBlock}${embSigBlock}</div>
            `;
        } else if (formula.kind === 'shading') {
            const alphaPct = Math.round((Number(formula.alpha) || 0.14) * 100);
            styleHtml = `
                <div class="cfs-pp-sec-title">🎨 강세/약세 배경음영 스타일</div>
                <div class="cfs-style-list">
                    <div class="cfs-style-row">
                        <span class="cfs-style-name">강세 / 약세 색상</span>
                        <div class="cfs-style-ctrls">
                            <span class="cfs-st-mini-lbl">강세</span>
                            <input type="color" class="cfs-color-inp" id="cfs-st-sh-bull" value="${esc(cssColorToHex(formula.bullColor, '#f472b6'))}">
                            <span class="cfs-st-mini-lbl">약세</span>
                            <input type="color" class="cfs-color-inp" id="cfs-st-sh-bear" value="${esc(cssColorToHex(formula.bearColor, '#38bdf8'))}">
                        </div>
                    </div>
                    <div class="cfs-style-row">
                        <span class="cfs-style-name">음영 농도 (<span id="cfs-st-sh-alpha-lbl">${alphaPct}%</span>)</span>
                        <input type="range" id="cfs-st-sh-alpha" min="5" max="40" step="1" value="${alphaPct}" style="width:130px;">
                    </div>
                </div>
            `;
        } else if (formula.kind === 'signal') {
            const sh = formula.shape || 'arrow';
            styleHtml = `
                <div class="cfs-pp-sec-title">🎨 신호 마커 스타일</div>
                <div class="cfs-style-list">
                    <div class="cfs-style-row">
                        <span class="cfs-style-name">마커 색상 · 모양</span>
                        <div class="cfs-style-ctrls">
                            <input type="color" class="cfs-color-inp" id="cfs-st-sig-col" value="${esc(cssColorToHex(formula.color, '#10b981'))}">
                            <select class="cfs-style-sel" id="cfs-st-sig-shape">
                                <option value="arrow" ${sh === 'arrow' ? 'selected' : ''}>화살표</option>
                                <option value="diamond" ${sh === 'diamond' ? 'selected' : ''}>다이아몬드</option>
                                <option value="triangle" ${sh === 'triangle' ? 'selected' : ''}>삼각형</option>
                                <option value="circle" ${sh === 'circle' ? 'selected' : ''}>원형</option>
                            </select>
                        </div>
                    </div>
                </div>
            `;
        } else if (formula.kind === 'barcolor' && Array.isArray(formula.rules)) {
            const ruleRows = formula.rules.map((rl, idx) => {
                if (!rl || (!Array.isArray(rl.ir) && !String(rl.code || '').trim())) return '';
                return `
                    <div class="cfs-style-row" data-st-rule="${idx}">
                        <label class="cfs-style-chk-lbl">
                            <input type="checkbox" class="cfs-st-ren" ${rl.enabled !== false ? 'checked' : ''}>
                            <span class="cfs-style-name">${esc(rl.name || `조건 ${idx + 1}`)}</span>
                        </label>
                        <div class="cfs-style-ctrls">
                            <input type="color" class="cfs-color-inp cfs-st-rcol" value="${esc(cssColorToHex(rl.color, '#10b981'))}">
                        </div>
                    </div>
                `;
            }).join('');
            styleHtml = `
                <div class="cfs-pp-sec-title">🎨 캔들 색칠 국면 색상</div>
                <div class="cfs-style-list">${ruleRows}</div>
            `;
        }

        const pop = document.createElement('div');
        pop.className = 'cfs-param-pop';
        pop.id = 'cfs-param-pop-box';
        const dynTitle = resolveDynamicFormulaName(formula, params);
        const initFav = typeof V.isFavorite === 'function' ? V.isFavorite(formula.id) : false;
        pop.innerHTML = `
            <div class="cfs-param-pop-head">
                <strong id="cfs-pp-title">⚙ ${esc(dynTitle)} 설정</strong>
                <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                    <button type="button" class="cfs-fav-pill-btn ${initFav ? 'is-fav' : ''}" id="cfs-pp-fav-btn" aria-pressed="${initFav ? 'true' : 'false'}" data-cfs-tip="즐겨찾기 토글|통합 검색(/)과 보조지표 도서관의 ⭐ 즐겨찾기 탭에 고정합니다">${initFav ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}</button>
                    <button type="button" class="cfs-chip-btn" id="cfs-pp-close" aria-label="닫기" data-cfs-tip="닫기|변경사항을 취소하고 설정창을 닫습니다">✕</button>
                </div>
            </div>
            <div class="cfs-pp-scroll">
                ${keys.length ? `
                    <div class="cfs-pp-sec-title">🔢 숫자 변수 (실시간 미리보기)</div>
                    ${keys.map(k => {
                        const hint = PARAM_HINTS[k] ? ` <span class="cfs-pp-hint">${esc(PARAM_HINTS[k])}</span>` : '';
                        return `
                            <div class="cfs-param-row">
                                <label for="cfs-pp-inp-${esc(k)}">${esc(k)}${hint}</label>
                                <input type="number" step="any" id="cfs-pp-inp-${esc(k)}" data-pp-key="${esc(k)}" value="${esc(params[k])}">
                            </div>
                        `;
                    }).join('')}
                ` : ''}
                ${styleHtml}
                ${(formula.kind === 'signal' || (formula.kind === 'indicator' && (formula.buySignalCode || formula.sellSignalCode || formula.buySignalIr || formula.sellSignalIr))) ? '<div id="cfs-pp-stat-bar" class="cfs-pp-stat-bar">📊 현재 차트 인과 검증 계산 중...</div>' : ''}
                ${(keys.length >= 1 && (formula.kind === 'signal' || (formula.kind === 'indicator' && (formula.buySignalCode || formula.sellSignalCode || formula.buySignalIr || formula.sellSignalIr)))) ? `
                    <div class="cfs-pp-grid-wrap">
                        <button type="button" class="cfs-btn" id="cfs-pp-grid-btn" style="width:100%; justify-content:center; margin-top:6px;">🗺️ 2D 파라미터 안정성 탐색 (IS/OOS 평원)</button>
                        <div id="cfs-pp-grid-slot" class="cfs-pp-grid-slot" style="display:none;"></div>
                    </div>
                ` : ''}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:10px; padding-top:8px; border-top:1px solid rgba(148,163,184,0.16); flex-wrap:wrap;">
                <div style="display:flex; gap:6px;" id="cfs-pp-left-actions">
                    ${libMatch ? '<button type="button" class="cfs-btn" id="cfs-pp-reset" data-cfs-tip="기본값 복원|숫자 변수와 선 색상·굵기·형태를 공식 기본값으로 되돌립니다">↺ 기본값</button>' : ''}
                    ${ownerMode ? '<button type="button" class="cfs-btn" id="cfs-pp-edit">✏️ 전체 편집</button>' : ''}
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="cfs-btn" id="cfs-pp-cancel">취소</button>
                    <button type="button" class="cfs-btn primary" id="cfs-pp-apply">적용</button>
                </div>
            </div>
        `;
        document.body.appendChild(pop);
        state.activeParamPop = pop;

        const r = anchorEl.getBoundingClientRect();
        const popW = Math.min(365, window.innerWidth - 20);
        const popH = Math.min(pop.offsetHeight || 380, window.innerHeight - 24);
        const left = Math.min(window.innerWidth - popW - 10, Math.max(10, r.left));
        const top = Math.min(window.innerHeight - popH - 10, Math.max(10, r.bottom + 6));
        pop.style.left = `${left}px`;
        pop.style.top = `${top}px`;
        // [v154 Track B] Floating UI collision-free flip/shift auto-positioning (zero clipping on PC & Mobile)
        let _cleanupFloating = null;
        if (window.DajavataFloating && typeof window.DajavataFloating.positionPopover === 'function' && anchorEl) {
            _cleanupFloating = window.DajavataFloating.positionPopover(anchorEl, pop, { placement: 'bottom-start', padding: 12, offset: 8 });
            if (typeof _cleanupFloating === 'function') {
                const _origRemove = pop.remove.bind(pop);
                pop.remove = function () {
                    try { _cleanupFloating(); } catch (e) {}
                    return _origRemove();
                };
            }
        }

        const collectParams = () => {
            const nextParams = { ...origParams };
            pop.querySelectorAll('input[data-pp-key]').forEach(inp => {
                const k = inp.getAttribute('data-pp-key');
                const rawStr = String(inp.value == null ? '' : inp.value).trim();
                // [v138 P2-01] Never coerce blank input to 0
                if (rawStr === '') return;
                const v = Number(rawStr);
                if (Number.isFinite(v)) nextParams[k] = v;
            });
            return nextParams;
        };

        const collectStylePatch = () => {
            const patch = {};
            if (formula.kind === 'indicator' && Array.isArray(formula.plots)) {
                patch.plots = formula.plots.map((p, idx) => {
                    const row = pop.querySelector(`[data-st-plot="${idx}"]`);
                    if (!row) return { ...p };
                    const en = row.querySelector('.cfs-st-en')?.checked !== false;
                    const col = row.querySelector('.cfs-st-col')?.value || p.color;
                    const st = row.querySelector('.cfs-st-style')?.value || p.style || 'line';
                    const neg = row.querySelector('.cfs-st-neg')?.value || p.negColor || '';
                    const w = Number(row.querySelector('.cfs-st-width')?.value) || p.width || 1.6;
                    return { ...p, enabled: en, color: col, negColor: st === 'histogram' ? neg : (p.negColor || ''), style: st, width: w };
                });
                const fEnEl = pop.querySelector('#cfs-st-fill-en');
                if (fEnEl && formula.fill) {
                    patch.fill = {
                        ...formula.fill,
                        enabled: !!fEnEl.checked,
                        upColor: hexToRgba(pop.querySelector('#cfs-st-fill-up')?.value, formula.fill.upColor, 0.16),
                        downColor: hexToRgba(pop.querySelector('#cfs-st-fill-dn')?.value, formula.fill.downColor, 0.16)
                    };
                }
                const embEnEl = pop.querySelector('#cfs-st-embsig-en');
                if (embEnEl) {
                    patch.showSignals = !!embEnEl.checked;
                    patch.buyColor = pop.querySelector('#cfs-st-embsig-buy')?.value || '#10b981';
                    patch.sellColor = pop.querySelector('#cfs-st-embsig-sell')?.value || '#ef4444';
                }
            } else if (formula.kind === 'shading') {
                patch.bullColor = pop.querySelector('#cfs-st-sh-bull')?.value || formula.bullColor;
                patch.bearColor = pop.querySelector('#cfs-st-sh-bear')?.value || formula.bearColor;
                const aPct = Number(pop.querySelector('#cfs-st-sh-alpha')?.value);
                if (Number.isFinite(aPct)) patch.alpha = Math.max(0.05, Math.min(0.42, aPct / 100));
            } else if (formula.kind === 'signal') {
                patch.color = pop.querySelector('#cfs-st-sig-col')?.value || formula.color;
                patch.shape = pop.querySelector('#cfs-st-sig-shape')?.value || formula.shape;
            } else if (formula.kind === 'barcolor' && Array.isArray(formula.rules)) {
                patch.rules = formula.rules.map((rl, idx) => {
                    const row = pop.querySelector(`[data-st-rule="${idx}"]`);
                    if (!row) return { ...rl };
                    return {
                        ...rl,
                        enabled: row.querySelector('.cfs-st-ren')?.checked !== false,
                        color: row.querySelector('.cfs-st-rcol')?.value || rl.color
                    };
                });
            }
            return patch;
        };

        const syncPopDynamicLabels = (nextP) => {
            const tEl = pop.querySelector('#cfs-pp-title');
            if (tEl) tEl.textContent = `⚙ ${resolveDynamicFormulaName(formula, nextP)} 설정`;
            if (formula.kind === 'indicator' && Array.isArray(formula.plots)) {
                formula.plots.forEach((p, idx) => {
                    const nameEl = pop.querySelector(`[data-st-plot="${idx}"] .cfs-style-name`);
                    if (nameEl) nameEl.textContent = resolveDynamicPlotName(formula, { ...p, index: idx }, nextP) || `라인 ${idx + 1}`;
                });
            }
        };

        const updateCausalStatPreview = () => {
            const statEl = pop.querySelector('#cfs-pp-stat-bar');
            if (!statEl) return;
            // [v153 P1-01 / U-07] Use real state.results map, formula.side (not direction), and dual buy|sell +5-bar causal preview
            const res = state.results && state.results.get(formula.id);
            const cArr = state.candles || [];
            if (!res || cArr.length < 15) {
                statEl.textContent = '📊 인과 검증: 차트 데이터 15봉 이상 필요';
                return;
            }
            const maxEvalIdx = cArr.length - 6;
            const evalDirStats = (idxs, dirSign) => {
                const valid = (Array.isArray(idxs) ? idxs : []).filter(i => i >= 0 && i <= maxEvalIdx);
                if (!valid.length) return null;
                let wins = 0, sumPct = 0, cnt = 0;
                valid.forEach(i => {
                    const p0 = Number(cArr[i].close);
                    const p5 = Number(cArr[i + 5].close);
                    if (p0 > 0 && p5 > 0) {
                        const ret = ((p5 - p0) / p0) * 100 * dirSign;
                        if (ret > 0) wins++;
                        sumPct += ret;
                        cnt++;
                    }
                });
                if (!cnt) return null;
                return { cnt, wr: (wins / cnt) * 100, avg: sumPct / cnt };
            };
            if (formula.kind === 'signal') {
                const dirSign = (res.side || formula.side) === 'sell' ? -1 : 1;
                const raw = Array.isArray(res.indices) ? res.indices : [];
                const st = evalDirStats(raw, dirSign);
                if (!st) {
                    statEl.textContent = `📊 현재 차트 인과 검증: 최근 신호 ${raw.length}회 (+5봉 완료 표본 0회)`;
                    return;
                }
                const dirTxt = dirSign < 0 ? '매도' : '매수';
                statEl.innerHTML = `📊 ${dirTxt} 인과 검증(+5봉): <strong>${st.cnt}회</strong> · 승률 <strong style="color:${st.wr >= 50 ? '#10b981' : '#f59e0b'};">${st.wr.toFixed(1)}%</strong> · 평균 <strong style="color:${st.avg >= 0 ? '#10b981' : '#f87171'};">${st.avg >= 0 ? '+' : ''}${st.avg.toFixed(2)}%</strong>`;
                return;
            }
            const buySt = evalDirStats(res.buyIndices, 1);
            const sellSt = evalDirStats(res.sellIndices, -1);
            if (!buySt && !sellSt) {
                const totRaw = (Array.isArray(res.buyIndices) ? res.buyIndices.length : 0) + (Array.isArray(res.sellIndices) ? res.sellIndices.length : 0);
                statEl.textContent = `📊 현재 차트 인과 검증: 최근 신호 ${totRaw}회 (+5봉 완료 표본 0회)`;
                return;
            }
            const fmtPart = (lbl, st) => `${lbl} <strong>${st.cnt}회</strong> 승률 <strong style="color:${st.wr >= 50 ? '#10b981' : '#f59e0b'};">${st.wr.toFixed(1)}%</strong> (<span style="color:${st.avg >= 0 ? '#10b981' : '#f87171'};">${st.avg >= 0 ? '+' : ''}${st.avg.toFixed(2)}%</span>)`;
            if (buySt && sellSt) {
                statEl.innerHTML = `📊 +5봉 인과: ${fmtPart('매수', buySt)} &nbsp;|&nbsp; ${fmtPart('매도', sellSt)}`;
            } else if (buySt) {
                statEl.innerHTML = `📊 매수 인과 검증(+5봉): <strong>${buySt.cnt}회</strong> · 승률 <strong style="color:${buySt.wr >= 50 ? '#10b981' : '#f59e0b'};">${buySt.wr.toFixed(1)}%</strong> · 평균 <strong style="color:${buySt.avg >= 0 ? '#10b981' : '#f87171'};">${buySt.avg >= 0 ? '+' : ''}${buySt.avg.toFixed(2)}%</strong>`;
            } else {
                statEl.innerHTML = `📊 매도 인과 검증(+5봉): <strong>${sellSt.cnt}회</strong> · 승률 <strong style="color:${sellSt.wr >= 50 ? '#10b981' : '#f59e0b'};">${sellSt.wr.toFixed(1)}%</strong> · 평균 <strong style="color:${sellSt.avg >= 0 ? '#10b981' : '#f87171'};">${sellSt.avg >= 0 ? '+' : ''}${sellSt.avg.toFixed(2)}%</strong>`;
            }
        };
        setTimeout(updateCausalStatPreview, 30);

        const scheduleLivePreview = () => {
            if (state._paramPopPreviewTimer) clearTimeout(state._paramPopPreviewTimer);
            state._paramPopPreviewTimer = setTimeout(() => {
                if (!pop.isConnected) return;
                previewDirty = true;
                if (!state.previewParamOverrides) state.previewParamOverrides = new Map();
                if (!state.previewStyleOverrides) state.previewStyleOverrides = new Map();
                const nextP = keys.length ? collectParams() : params;
                if (keys.length) state.previewParamOverrides.set(formula.id, nextP);
                state.previewStyleOverrides.set(formula.id, collectStylePatch());
                syncPopDynamicLabels(nextP);
                recomputeAllActive();
                updateCausalStatPreview();
            }, 60);
        };

        const bindResetBtn = (btnEl, libItem) => {
            if (!btnEl || !libItem) return;
            btnEl.addEventListener('click', () => {
                committed = true;
                if (state.previewParamOverrides) state.previewParamOverrides.delete(formula.id);
                if (state.previewStyleOverrides) state.previewStyleOverrides.delete(formula.id);
                const resetCopy = JSON.parse(JSON.stringify(libItem));
                resetCopy.userStyled = false;
                resetCopy.history = (V.getById(formula.id)?.history) || [];
                V.saveFormula(resetCopy);
                closeParamPop(false);
                recomputeAllActive();
            });
        };

        if (!libMatch && typeof V.loadOfficialLibrary === 'function') {
            Promise.resolve(V.loadOfficialLibrary()).then((loaded) => {
                if (!pop.isConnected) return;
                const found = (Array.isArray(loaded) ? loaded : (V.getLibrary ? V.getLibrary() : [])).find(x => x && x.id === formula.id);
                if (found) {
                    libMatch = found;
                    const leftBox = pop.querySelector('#cfs-pp-left-actions');
                    if (leftBox && !pop.querySelector('#cfs-pp-reset')) {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'cfs-btn';
                        btn.id = 'cfs-pp-reset';
                        btn.setAttribute('data-cfs-tip', '기본값 복원|숫자 변수와 선 색상·굵기·형태를 공식 기본값으로 되돌립니다');
                        btn.textContent = '↺ 기본값';
                        leftBox.prepend(btn);
                        bindResetBtn(btn, libMatch);
                    }
                }
            }).catch(() => {});
        }

        // Toggle negative color picker visibility when plot style switches to/from histogram
        pop.querySelectorAll('.cfs-st-style').forEach(sel => {
            sel.addEventListener('change', () => {
                const row = sel.closest('[data-st-plot]');
                const negInp = row && row.querySelector('.cfs-st-neg');
                if (negInp) negInp.style.display = sel.value === 'histogram' ? 'inline-block' : 'none';
                scheduleLivePreview();
            });
        });
        const shAlpha = pop.querySelector('#cfs-st-sh-alpha');
        if (shAlpha) {
            shAlpha.addEventListener('input', () => {
                const lbl = pop.querySelector('#cfs-st-sh-alpha-lbl');
                if (lbl) lbl.textContent = `${shAlpha.value}%`;
                scheduleLivePreview();
            });
        }
        pop.querySelectorAll('input[data-pp-key], .cfs-st-en, .cfs-st-col, .cfs-st-neg, .cfs-st-width, #cfs-st-fill-en, #cfs-st-fill-up, #cfs-st-fill-dn, #cfs-st-embsig-en, #cfs-st-embsig-buy, #cfs-st-embsig-sell, #cfs-st-sh-bull, #cfs-st-sh-bear, #cfs-st-sig-col, #cfs-st-sig-shape, .cfs-st-ren, .cfs-st-rcol').forEach(el => {
            el.addEventListener('input', scheduleLivePreview);
            el.addEventListener('change', scheduleLivePreview);
        });

        pop.querySelector('#cfs-pp-close').addEventListener('click', () => closeParamPop(true));
        const ppFavBtn = pop.querySelector('#cfs-pp-fav-btn');
        if (ppFavBtn && typeof V.toggleFavorite === 'function') {
            ppFavBtn.addEventListener('click', () => {
                V.toggleFavorite(formula.id);
                const nowFav = typeof V.isFavorite === 'function' ? V.isFavorite(formula.id) : false;
                ppFavBtn.classList.toggle('is-fav', nowFav);
                ppFavBtn.setAttribute('aria-pressed', nowFav ? 'true' : 'false');
                ppFavBtn.textContent = nowFav ? '★ 즐겨찾기됨' : '☆ 즐겨찾기';
            });
        }
        const cancelBtn = pop.querySelector('#cfs-pp-cancel');
        if (cancelBtn) cancelBtn.addEventListener('click', () => closeParamPop(true));
        // [v162 U-04] Visitor 2D Parameter Stability Explorer (70/30 IS/OOS plateau heatmap, 0% raw formula code)
        const gridBtn = pop.querySelector('#cfs-pp-grid-btn');
        const gridSlot = pop.querySelector('#cfs-pp-grid-slot');
        if (gridBtn && gridSlot && keys.length >= 1) {
            gridBtn.addEventListener('click', () => {
                if (gridSlot.style.display !== 'none') {
                    gridSlot.style.display = 'none';
                    return;
                }
                const cArr = state.candles || [];
                const eng = window.ChartFormulaEngine;
                if (!eng || typeof eng.evaluateFormula !== 'function' || cArr.length < 40) {
                    gridSlot.style.display = 'block';
                    gridSlot.innerHTML = '<div style="font-size:11px; color:#94a3b8; padding:6px;">안정성 탐색을 위해 최소 40봉 이상의 차트 데이터가 필요합니다.</div>';
                    return;
                }
                const curP = collectParams();
                const k1 = keys[0];
                const k2 = keys.length >= 2 ? keys[1] : null;
                const makeSteps = (baseVal, count) => {
                    const b = Number(baseVal);
                    if (!Number.isFinite(b) || b === 0) return [1, 2, 3, 4, 5].slice(0, count);
                    const isInt = Math.abs(b - Math.round(b)) < 1e-6;
                    const mults = count === 5 ? [0.6, 0.8, 1.0, 1.25, 1.5] : [0.5, 0.7, 0.85, 1.0, 1.15, 1.35, 1.6];
                    const vals = mults.map(m => {
                        const v = b * m;
                        if (isInt) return b < 0 ? Math.min(-1, Math.round(v)) : Math.max(1, Math.round(v));
                        return Number(v.toFixed(2));
                    });
                    return Array.from(new Set(vals)).sort((a, c) => a - c);
                };
                const v1List = makeSteps(curP[k1], k2 ? 5 : 7);
                const v2List = k2 ? makeSteps(curP[k2], 5) : [null];
                const splitIdx = Math.floor(cArr.length * 0.7);
                const maxEval = cArr.length - 6;
                const userFns = typeof V.getUserFunctions === 'function' ? V.getUserFunctions() : [];
                const hasBuySig = !!(formula.buySignalCode || formula.buySignalIr);
                const hasSellSig = !!(formula.sellSignalCode || formula.sellSignalIr);
                const hasDualDir = formula.kind !== 'signal' && hasBuySig && hasSellSig;
                const defaultSellOnly = formula.kind !== 'signal' && !hasBuySig && hasSellSig;
                let activeHmDir = ((formula.kind === 'signal' && formula.side === 'sell') || defaultSellOnly) ? 'sell' : 'buy';
                const evalCell = (pObj, dirMode) => {
                    const testF = { ...formula, params: pObj };
                    const res = eng.evaluateFormula(testF, cArr, userFns, null, { isOverseas: !!state.isOverseas, skipCache: true });
                    if (!res) return { n: 0, isAvg: 0, oosAvg: 0, oosN: 0, boundaryExcl: 0 };
                    const useSell = dirMode === 'sell';
                    const idxs = formula.kind === 'signal'
                        ? (Array.isArray(res.indices) ? res.indices : [])
                        : (useSell ? (Array.isArray(res.sellIndices) ? res.sellIndices : []) : (Array.isArray(res.buyIndices) ? res.buyIndices : []));
                    const dirSign = ((formula.kind === 'signal' && (res.side || formula.side) === 'sell') || useSell) ? -1 : 1;
                    let isSum = 0, isN = 0, oosSum = 0, oosN = 0, boundaryExcl = 0;
                    idxs.forEach(i => {
                        if (i < 0 || i > maxEval) return;
                        const p0 = Number(cArr[i].close), p5 = Number(cArr[i + 5].close);
                        if (!(p0 > 0) || !(p5 > 0)) return;
                        const r = ((p5 - p0) / p0) * 100 * dirSign;
                        // [v163 QNT-01] Strict causal IS/OOS isolation: exclude signals whose +5 bar crosses splitIdx
                        if (i + 5 < splitIdx) { isSum += r; isN++; }
                        else if (i >= splitIdx) { oosSum += r; oosN++; }
                        else { boundaryExcl++; }
                    });
                    return { n: isN + oosN, isAvg: isN ? isSum / isN : 0, oosAvg: oosN ? oosSum / oosN : 0, oosN, boundaryExcl };
                };
                const fmtOosDate = (t) => {
                    if (document.body.classList.contains('tv2-replay-blind')) return 'BLIND';
                    if (!t) return '-';
                    if (typeof t === 'string') return t;
                    if (typeof t === 'number') {
                        const d = new Date((t > 1e11 ? t : t * 1000) + 9 * 3600 * 1000);
                        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} KST`;
                    }
                    if (typeof t === 'object' && t.year) return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
                    return String(t);
                };
                const firstOosDate = fmtOosDate(cArr[splitIdx] && cArr[splitIdx].time);
                const lastBarDate = fmtOosDate(cArr[cArr.length - 1] && cArr[cArr.length - 1].time);
                const renderHeatmap = () => {
                    const liveP = { ...curP };
                    const curInp1 = pop.querySelector(`input[data-pp-key="${k1}"]`);
                    if (curInp1 && Number.isFinite(Number(curInp1.value))) liveP[k1] = Number(curInp1.value);
                    if (k2) {
                        const curInp2 = pop.querySelector(`input[data-pp-key="${k2}"]`);
                        if (curInp2 && Number.isFinite(Number(curInp2.value))) liveP[k2] = Number(curInp2.value);
                    }
                    let totalBoundaryExcl = 0;
                    let totalCells = 0;
                    let stableCount = 0;
                    const rowsHtml = v2List.map(v2 => {
                        const cells = v1List.map(v1 => {
                            totalCells++;
                            const pTest = { ...curP, [k1]: v1 };
                            if (k2) pTest[k2] = v2;
                            const st = evalCell(pTest, activeHmDir);
                            totalBoundaryExcl += (st.boundaryExcl || 0);
                            const stable = st.n >= 3 && st.isAvg > 0 && st.oosAvg > 0;
                            if (stable) stableCount++;
                            const isCur = Math.abs(Number(v1) - Number(liveP[k1])) < 1e-6 && (!k2 || Math.abs(Number(v2) - Number(liveP[k2])) < 1e-6);
                            const cls = (st.n < 2 ? 'is-empty' : (stable ? 'is-stable' : (st.oosAvg > 0 ? 'is-pos' : 'is-neg'))) + (isCur ? ' is-current' : '');
                            const txt = st.n < 2 ? '-' : `${st.oosAvg >= 0 ? '+' : ''}${st.oosAvg.toFixed(1)}%`;
                            return `<td><button type="button" class="cfs-hm-cell ${cls}" data-hm-v1="${esc(v1)}"${k2 ? ` data-hm-v2="${esc(v2)}"` : ''} title="${esc(k1)}=${esc(v1)}${k2 ? `, ${esc(k2)}=${esc(v2)}` : ''}${isCur ? ' (현재값)' : ''} · ${activeHmDir === 'sell' ? '매도' : '매수'} IS ${st.isAvg.toFixed(2)}% / OOS ${st.oosAvg.toFixed(2)}% (${st.n}회) · 클릭 적용">${txt}</button></td>`;
                        }).join('');
                        return `<tr>${k2 ? `<th>${esc(v2)}</th>` : ''}${cells}</tr>`;
                    }).join('');
                    const stablePct = totalCells > 0 ? Math.round((stableCount / totalCells) * 100) : 0;
                    const dirToggleHtml = hasDualDir ? `
                        <span class="cfs-hm-dir-group" style="display:inline-flex; gap:4px; margin-left:auto;">
                            <button type="button" class="cfs-hm-dir-btn${activeHmDir === 'buy' ? ' is-active active' : ''}" data-hm-dir="buy" style="padding:2px 7px; border-radius:6px; font-size:10.5px; cursor:pointer;">매수</button>
                            <button type="button" class="cfs-hm-dir-btn${activeHmDir === 'sell' ? ' is-active active' : ''}" data-hm-dir="sell" style="padding:2px 7px; border-radius:6px; font-size:10.5px; cursor:pointer;">매도</button>
                        </span>` : '';
                    gridSlot.innerHTML = `
                        <div class="cfs-hm-caption" style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
                            <span>셀 클릭 즉시 적용 · 안정 평원 <b>${stableCount}/${totalCells}셀 (${stablePct}%)</b> · 황금테=현재값 (${activeHmDir === 'sell' ? '매도' : '매수'} OOS +5봉)</span>
                            ${dirToggleHtml}
                        </div>
                        <table class="cfs-hm-table" id="cfs-pp-heatmap">
                            <thead><tr>${k2 ? `<th>${esc(k2)}\\${esc(k1)}</th>` : ''}${v1List.map(v1 => `<th>${esc(v1)}</th>`).join('')}</tr></thead>
                            <tbody>${rowsHtml}</tbody>
                        </table>
                        <details id="cfs-pp-audit-panel" style="margin-top:8px; padding:6px 9px; border-radius:8px; border:1px solid rgba(148,163,184,0.22); font-size:11px;">
                            <summary style="cursor:pointer; font-weight:700; user-select:none;">🔍 검증 시점 확인창 (최초 OOS 날짜 · 경계 제외 ${totalBoundaryExcl}건)</summary>
                            <div style="margin-top:6px; line-height:1.55; opacity:0.9;">
                                • 전체 표본: <b>${cArr.length}봉</b> (IS 0~${splitIdx - 1} / OOS ${splitIdx}~${cArr.length - 1})<br>
                                • 최초 OOS 시작일: <b>${esc(firstOosDate)}</b> · 마지막 확정 봉: <b>${esc(lastBarDate)}</b><br>
                                • 안정 평원 비율: <b>${stableCount}/${totalCells}셀 (${stablePct}%)</b> · 방향: <b>${activeHmDir === 'sell' ? '매도(Short)' : '매수(Long)'}</b><br>
                                • IS/OOS 경계 걸침 제외: <b>${totalBoundaryExcl}건</b> (IS 시그널의 +5봉이 OOS에 걸치면 인과성 엄수 위해 제외)
                            </div>
                        </details>
                    `;
                    gridSlot.style.display = 'block';
                    gridSlot.querySelectorAll('[data-hm-dir]').forEach(dbtn => {
                        dbtn.addEventListener('click', () => {
                            const nextDir = dbtn.getAttribute('data-hm-dir') === 'sell' ? 'sell' : 'buy';
                            if (nextDir === activeHmDir) return;
                            activeHmDir = nextDir;
                            renderHeatmap();
                        });
                    });
                    gridSlot.querySelectorAll('.cfs-hm-cell').forEach(cell => {
                        cell.addEventListener('click', () => {
                            const inp1 = pop.querySelector(`input[data-pp-key="${k1}"]`);
                            if (inp1) inp1.value = cell.getAttribute('data-hm-v1');
                            if (k2) {
                                const inp2 = pop.querySelector(`input[data-pp-key="${k2}"]`);
                                if (inp2) inp2.value = cell.getAttribute('data-hm-v2');
                            }
                            gridSlot.querySelectorAll('.cfs-hm-cell.is-current').forEach(el => el.classList.remove('is-current'));
                            cell.classList.add('is-current');
                            scheduleLivePreview();
                        });
                    });
                };
                renderHeatmap();
            });
        }
        const editBtn = pop.querySelector('#cfs-pp-edit');
        if (editBtn && ownerMode) {
            editBtn.addEventListener('click', () => {
                closeParamPop(true);
                openEditorModal(formula);
            });
        }
        bindResetBtn(pop.querySelector('#cfs-pp-reset'), libMatch);
        const applyBtn = pop.querySelector('#cfs-pp-apply');
        if (applyBtn) {
            applyBtn.addEventListener('click', () => {
                committed = true;
                if (state.previewParamOverrides) state.previewParamOverrides.delete(formula.id);
                if (state.previewStyleOverrides) state.previewStyleOverrides.delete(formula.id);
                const nextParams = collectParams();
                const stylePatch = collectStylePatch();
                const curF = (V.getById && V.getById(formula.id)) || formula;
                V.saveFormula({ ...curF, ...stylePatch, params: nextParams, userStyled: true });
                closeParamPop(false);
                recomputeAllActive();
            });
        }
    }

    function ensureLegendRibbonHost() {
        let el = document.getElementById('cfs-legend-ribbon');
        if (el) return el;
        const bar = document.getElementById('cs-custom-formula-active-bar');
        if (!bar || !bar.parentNode) return null;
        el = document.createElement('div');
        el.id = 'cfs-legend-ribbon';
        el.className = 'cfs-legend-ribbon';
        bar.parentNode.insertBefore(el, bar.nextSibling);
        return el;
    }

    function shortFormulaTitle(name) {
        return String(name || '')
            .replace(/^\[[^\]]+\]\s*/, '')
            .replace(/\s*\([^)]*\)\s*$/, '')
            .trim() || String(name || '');
    }

    function openBarcolorGuideModal(barcolorList, shadingList) {
        closeActiveModal();
        closeParamPop();
        state._modalOpener = document.activeElement;
        const ownerMode = isOwnerStudio();
        const overlay = document.createElement('div');
        overlay.className = 'cfs-modal-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'cfs-guide-modal-title');
        const bcHtml = (barcolorList || []).map(f => {
            const rules = Array.isArray(f.rules) ? f.rules.filter(r => r && r.enabled !== false && (Array.isArray(r.ir) || String(r.code || '').trim())) : [];
            return `
                <div class="cfs-guide-section">
                    <div class="cfs-guide-sec-title">🕯️ ${esc(f.name)}</div>
                    ${f.desc ? `<div style="font-size:11.5px; color:#94a3b8; margin-bottom:8px;">${esc(f.desc)}</div>` : ''}
                    <div class="cfs-guide-table-wrap">
                    <table class="cfs-guide-table">
                        <thead>
                            <tr>
                                <th style="width:42px;">색상</th>
                                <th style="width:165px;">구간 / 조건명</th>
                                <th>해석 및 실전 활용 포인트</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rules.map(rl => `
                                <tr>
                                    <td><span class="cfs-guide-swatch" style="background:${esc(rl.color || '#10b981')};"></span></td>
                                    <td><strong>${esc(rl.name || '조건')}</strong></td>
                                    <td>
                                        <div>${esc(rl.tip || '조건이 참인 봉의 몸통을 해당 색상으로 표시합니다.')}</div>
                                        ${ownerMode && rl.code ? `<div style="font-size:10px; color:#64748b; margin-top:2px; font-family:monospace;">${esc(String(rl.code).replace(/\s+/g, ' ').slice(0, 120))}</div>` : ''}
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                    </div>
                </div>
            `;
        }).join('');

        const shHtml = (shadingList || []).map(f => `
            <div class="cfs-guide-section">
                <div class="cfs-guide-sec-title">🎨 ${esc(f.name)} (강세/약세 배경 음영)</div>
                ${f.desc ? `<div style="font-size:11.5px; color:#94a3b8; margin-bottom:8px;">${esc(f.desc)}</div>` : ''}
                <div class="cfs-guide-table-wrap">
                <table class="cfs-guide-table">
                    <thead><tr><th style="width:42px;">색상</th><th style="width:140px;">구간</th><th>${ownerMode ? '조건 수식' : '배경 음영 해석'}</th></tr></thead>
                    <tbody>
                        <tr>
                            <td><span class="cfs-guide-swatch" style="background:${esc(f.bullColor || '#38bdf8')}; opacity:0.75;"></span></td>
                            <td><strong>강세 구간 음영</strong></td>
                            <td ${ownerMode ? 'style="font-family:monospace; font-size:11px;"' : ''}>${ownerMode ? esc(f.bullCode || '-') : '상승 모멘텀·강세 국면 조건이 충족되는 구간을 배경 음영으로 표시합니다.'}</td>
                        </tr>
                        <tr>
                            <td><span class="cfs-guide-swatch" style="background:${esc(f.bearColor || '#f472b6')}; opacity:0.75;"></span></td>
                            <td><strong>약세 구간 음영</strong></td>
                            <td ${ownerMode ? 'style="font-family:monospace; font-size:11px;"' : ''}>${ownerMode ? esc(f.bearCode || '-') : '하락 압력·약세 국면 조건이 충족되는 구간을 배경 음영으로 표시합니다.'}</td>
                        </tr>
                    </tbody>
                </table>
                </div>
            </div>
        `).join('');

        overlay.innerHTML = `
            <div class="cfs-modal" style="max-width:760px;">
                <div class="cfs-modal-header">
                    <div class="cfs-modal-title" id="cfs-guide-modal-title">📖 캔들 색칠 · 강세약세 색상 해석 가이드</div>
                    <button type="button" class="cfs-btn" id="cfs-guide-close">✕ 닫기</button>
                </div>
                <div style="padding:14px 18px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
                    <div class="cfs-guide-tip-box">
                        <div style="font-weight:800; margin-bottom:4px;">💡 처음 보는 분을 위한 3초 읽는 법</div>
                        <div style="line-height:1.55;">
                            • <strong>캔들 테두리 &amp; 꼬리 색</strong> = 기본 가격 방향 유지 (🔴 <strong>빨간 테두리 = 양봉</strong>, 🔵 <strong>파란 테두리 = 음봉</strong>)<br>
                            • <strong>캔들 몸통 채우기 색</strong> = 현재 선택한 지표의 모멘텀·거래량·힘의 상태 (아래 색상표 참고)<br>
                            • <strong>팁:</strong> 차트 위 범례의 색상 칩에 마우스를 올리면 <strong>해당 색상에 속하는 캔들만</strong> 차트에서 단독 강조됩니다!
                        </div>
                    </div>
                    ${bcHtml}
                    ${shHtml}
                </div>
                <div class="cfs-modal-footer">
                    <span style="font-size:11.5px; color:#94a3b8;">※ 캔들 색칠 수식을 2개 이상 켰을 때는 상단 범례의 원클릭 전환 버튼으로 1개씩 번갈아 보세요.</span>
                    <button type="button" class="cfs-btn primary" id="cfs-guide-ok">확인</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        state.activeModal = overlay;
        overlay.querySelector('#cfs-guide-close').addEventListener('click', closeActiveModal);
        overlay.querySelector('#cfs-guide-ok').addEventListener('click', closeActiveModal);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeActiveModal(); });
    }

    function updateLegendLiveReadout(timeVal) {
        const el = document.getElementById('cfs-leg-live-readout');
        const V = window.ChartFormulaVault;
        if (!el || !V || !state.candles.length) return;
        let idx = timeVal != null ? findIndexByTime(timeVal) : -1;
        const isLatest = idx < 0;
        if (idx < 0) idx = state.candles.length - 1;
        const bar = state.candles[idx];
        if (!bar) { el.innerHTML = ''; return; }

        const isBlindLeg = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const isLightLeg = !!(document.body && document.body.classList.contains('light-theme'));
        const isFlipLeg = !!(document.body && document.body.classList.contains('global-colors-theme'));
        const dateStr = isBlindLeg ? `Bar #${idx + 1}` : fmtAxisDate(bar.time, isIntradayTf(state.tf));
        const isUp = bar.close >= bar.open;
        const upColLeg = isFlipLeg ? (isLightLeg ? '#047857' : '#34d399') : (isLightLeg ? '#dc2626' : '#f87171');
        const dnColLeg = isFlipLeg ? (isLightLeg ? '#dc2626' : '#f87171') : (isLightLeg ? '#1d4ed8' : '#60a5fa');
        const dirBadge = isUp
            ? `<span style="color:${upColLeg};font-weight:800;">${isFlipLeg ? '🟢' : '🔴'} 양봉</span>`
            : `<span style="color:${dnColLeg};font-weight:800;">${isFlipLeg ? '🔴' : '🔵'} 음봉</span>`;

        const visibleBC = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'barcolor');
        const visibleSH = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'shading');
        const visibleOV = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'indicator' && f.scale === 'price');
        const parts = [];

        // Update live numeric values on Price Overlay Legend pills
        if (visibleOV.length) {
            document.querySelectorAll('#cfs-legend-ribbon [data-leg-ov-val]').forEach(sp => {
                const key = sp.getAttribute('data-leg-ov-val') || '';
                const sep = key.lastIndexOf('::');
                if (sep < 0) return;
                const fid = key.slice(0, sep);
                const pIdx = Number(key.slice(sep + 2));
                const res = state.results.get(fid);
                const pl = res && res.ok && Array.isArray(res.plots) ? res.plots.find(p => p.index === pIdx) : null;
                const v = pl && pl.values ? pl.values[idx] : NaN;
                sp.textContent = Number.isFinite(v) ? fmtNum(v) : '-';
            });
        }

        if (visibleBC.length) {
            const topF = visibleBC[visibleBC.length - 1];
            const res = state.results.get(topF.id);
            let matched = null;
            if (res && res.ok && Array.isArray(res.rules)) {
                for (let r = 0; r < res.rules.length; r++) {
                    const vals = res.rules[r].values;
                    if (vals && vals[idx] !== 0 && Number.isFinite(vals[idx])) {
                        matched = res.rules[r];
                        break;
                    }
                }
            }
            if (matched) {
                parts.push(`
                    <span class="cfs-leg-cur-pill" style="border-color:${esc(matched.color)};">
                        <span class="cfs-leg-dot" style="background:${esc(matched.color)};"></span>
                        <strong>${esc(matched.name)}</strong>
                    </span>
                    ${matched.tip ? `<span class="cfs-leg-cur-tip">— ${esc(matched.tip)}</span>` : ''}
                `);
            } else {
                parts.push('<span class="cfs-leg-cur-tip">해당 봉 조건 미충족 (기본 속빈 캔들)</span>');
            }
        }

        if (visibleSH.length) {
            const shBadges = [];
            visibleSH.forEach(f => {
                const res = state.results.get(f.id);
                if (!res || !res.ok) return;
                const isBull = res.bull && res.bull[idx] !== 0 && Number.isFinite(res.bull[idx]);
                const isBear = res.bear && res.bear[idx] !== 0 && Number.isFinite(res.bear[idx]);
                if (isBull) {
                    shBadges.push(`<span class="cfs-leg-cur-pill" style="border-color:${esc(res.bullColor)};"><span class="cfs-leg-swatch" style="background:${esc(res.bullColor)};"></span>${esc(shortFormulaTitle(f.name))} 강세</span>`);
                } else if (isBear) {
                    shBadges.push(`<span class="cfs-leg-cur-pill" style="border-color:${esc(res.bearColor)};"><span class="cfs-leg-swatch" style="background:${esc(res.bearColor)};"></span>${esc(shortFormulaTitle(f.name))} 약세</span>`);
                }
            });
            if (shBadges.length) parts.push(shBadges.join(' '));
        }

        el.innerHTML = `
            <span class="cfs-leg-date">${isLatest ? '최근 봉' : '선택 봉'} ${esc(dateStr)}</span>
            ${dirBadge}
            ${parts.length ? parts.join(' ') : (visibleOV.length ? '<span class="cfs-leg-cur-tip">각 라인 칩에 마우스를 올리면 차트에서 해당 선만 강조되며, ⚙ 버튼으로 색상·굵기·점선을 변경할 수 있습니다.</span>' : '<span class="cfs-leg-cur-tip">위 전환 버튼에서 표시할 캔들 색칠 수식을 선택해 보세요.</span>')}
        `;
    }

    function renderLegendRibbon() {
        const host = ensureLegendRibbonHost();
        const V = window.ChartFormulaVault;
        if (!host || !V) return;
        const allBarcolors = V.getActiveFormulas().filter(f => f.kind === 'barcolor');
        const visibleBarcolors = allBarcolors.filter(f => !V.isHidden(f.id));
        const visibleShadings = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'shading');
        const visibleOverlays = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'indicator' && f.scale === 'price');

        if (!allBarcolors.length && !visibleShadings.length && !visibleOverlays.length) {
            state.highlightBarcolorRule = null;
            state.highlightPlot = null;
            host.classList.remove('is-visible');
            host.innerHTML = '';
            return;
        }

        // Clear stale highlight if formula was deactivated or hidden
        if (state.highlightBarcolorRule && !visibleBarcolors.some(f => f.id === state.highlightBarcolorRule.formulaId)) {
            state.highlightBarcolorRule = null;
        }
        if (state.highlightPlot && !visibleOverlays.some(f => f.id === state.highlightPlot.formulaId)) {
            state.highlightPlot = null;
        }

        const primaryBC = visibleBarcolors.length ? visibleBarcolors[visibleBarcolors.length - 1] : null;
        const switcherHtml = allBarcolors.length >= 2 ? `
            <div class="cfs-leg-switch" data-cfs-tip="캔들 색칠 단독 전환|캔들 색칠은 1개씩 보면 가장 명확합니다. 클릭해 즉시 전환하세요.">
                <span class="cfs-leg-switch-lbl">🎨 전환:</span>
                ${allBarcolors.map(f => {
                    const isVis = !V.isHidden(f.id);
                    const isTop = primaryBC && primaryBC.id === f.id;
                    return `<button type="button" class="cfs-leg-sw-btn ${isVis ? 'active' : ''}" data-leg-solo-bc="${esc(f.id)}" title="${esc(f.name)}만 단독 표시">${isTop && visibleBarcolors.length === 1 ? '✓ ' : ''}${esc(shortFormulaTitle(f.name))}</button>`;
                }).join('')}
                ${visibleBarcolors.length >= 2 ? '<span class="cfs-warn-pill" title="2개 이상 동시 표시 시 마지막 수식이 캔들을 덮어씁니다. 위 버튼으로 1개만 선택해 보세요.">겹침 주의</span>' : ''}
            </div>
        ` : '';

        const chips = [];
        if (primaryBC) {
            const rules = Array.isArray(primaryBC.rules) ? primaryBC.rules : [];
            let enabledIdx = 0;
            rules.forEach(rl => {
                if (!rl || rl.enabled === false || (!Array.isArray(rl.ir) && !String(rl.code || '').trim())) return;
                const rIdx = enabledIdx++;
                const isHl = !!(state.highlightBarcolorRule && state.highlightBarcolorRule.formulaId === primaryBC.id && state.highlightBarcolorRule.ruleIdx === rIdx);
                chips.push(`
                    <span class="cfs-leg-chip ${isHl ? 'is-hl' : ''}" data-leg-bc-fid="${esc(primaryBC.id)}" data-leg-rule-idx="${rIdx}" title="${esc(rl.tip ? `${rl.name}: ${rl.tip} (마우스 올리기 또는 탭으로 해당 캔들 단독 강조)` : `${rl.name} (마우스 올리기 또는 탭으로 해당 캔들 단독 강조)`)}">
                        <span class="cfs-leg-dot" style="background:${esc(rl.color || '#10b981')};"></span>
                        <span>${esc(rl.name || `조건 ${rIdx + 1}`)}</span>
                    </span>
                `);
            });
        }
        visibleShadings.forEach(f => {
            const ef = getEffectiveFormula(f);
            chips.push(`
                <span class="cfs-leg-chip" title="${esc(`${ef.name} 강세 배경 음영`)}">
                    <span class="cfs-leg-swatch" style="background:${esc(ef.bullColor || '#38bdf8')};"></span>
                    <span>${esc(shortFormulaTitle(ef.name))} 강세</span>
                </span>
                <span class="cfs-leg-chip" title="${esc(`${ef.name} 약세 배경 음영`)}">
                    <span class="cfs-leg-swatch" style="background:${esc(ef.bearColor || '#f472b6')};"></span>
                    <span>${esc(shortFormulaTitle(ef.name))} 약세</span>
                </span>
            `);
        });

        // Build per-indicator Price Overlay Line Legend rows (exact line name + color + style glyph + live price)
        const lastBarIdx = state.candles.length ? state.candles.length - 1 : -1;
        const overlayRowsHtml = visibleOverlays.map(f => {
            const ef = getEffectiveFormula(f);
            const res = state.results.get(f.id);
            const plots = (res && res.ok && Array.isArray(res.plots)) ? res.plots : [];
            if (!plots.length) return '';
            const pills = plots.map(pl => {
                const isHl = !!(state.highlightPlot && state.highlightPlot.formulaId === f.id && state.highlightPlot.plotIndex === pl.index);
                const val = lastBarIdx >= 0 && pl.values ? pl.values[lastBarIdx] : NaN;
                const dName = pl.displayName || resolveDynamicPlotName(ef, pl, ef.params);
                return `
                    <span class="cfs-leg-chip ${isHl ? 'is-hl' : ''}" data-leg-ov-fid="${esc(f.id)}" data-leg-ov-pidx="${pl.index}" data-cfs-tip="${esc(dName)}|마우스를 올리면 차트에서 이 선만 밝게 강조됩니다">
                        ${lineStyleGlyph(pl.style, pl.color, pl.negColor)}
                        <span>${esc(dName)}</span>
                        <strong class="cfs-leg-ov-val" data-leg-ov-val="${esc(f.id)}::${pl.index}">${Number.isFinite(val) ? fmtNum(val) : '-'}</strong>
                    </span>
                `;
            }).join('');
            const dTitle = resolveDynamicFormulaName(ef, ef.params);
            return `
                <div class="cfs-leg-ov-row">
                    <span class="cfs-leg-ov-title">
                        📈 ${esc(dTitle)}
                        <button type="button" class="cfs-chip-btn" data-cfs-cfg="${esc(f.id)}" data-cfs-tip="변수 · 색상 · 선 스타일 설정|기간 숫자, 각 선의 색상·굵기·점선/실선 형태를 자유롭게 변경합니다">⚙</button>
                    </span>
                    <div class="cfs-leg-chips">${pills}</div>
                </div>
            `;
        }).join('');

        const titleLabel = primaryBC
            ? `🕯️ ${shortFormulaTitle(primaryBC.name)}`
            : (visibleOverlays.length
                ? `📈 차트 오버레이 범례 (${visibleOverlays.length}종)`
                : (visibleShadings.length ? '🎨 배경 음영 범례' : '🕯️ 캔들 색칠 (숨김됨)'));
        const folded = !!(V.getUiPrefs().legendCollapsed);
        const showLineTags = V.getUiPrefs().showOverlayLineLabels !== false;

        host.classList.add('is-visible');
        host.classList.toggle('is-folded', folded);
        host.innerHTML = `
            <div class="cfs-leg-top">
                <span class="cfs-leg-title">${esc(titleLabel)}</span>
                ${switcherHtml}
                <div style="display:inline-flex; align-items:center; gap:6px; margin-left:auto;">
                    ${visibleOverlays.length ? `<button type="button" class="cfs-mini-btn ${showLineTags ? 'primary' : ''}" id="cfs-leg-linelbl-btn" data-cfs-tip="차트 끝 선이름 태그|각 선의 오른쪽 끝에 이름 라벨을 표시하거나 숨깁니다">🏷️ 선이름 ${showLineTags ? 'ON' : 'OFF'}</button>` : ''}
                    ${(allBarcolors.length || visibleShadings.length) ? '<button type="button" class="cfs-mini-btn primary" id="cfs-leg-guide-btn" data-cfs-tip="해석 가이드|캔들 색칠 및 배경 음영의 색상별 매매 해석표를 봅니다">? 해석 가이드</button>' : ''}
                    <button type="button" class="cfs-mini-btn" id="cfs-leg-fold-btn" data-cfs-tip="${folded ? '범례 펼치기|숨겨진 라인 범례를 다시 펼칩니다' : '범례 접기|차트 공간을 넓히기 위해 범례를 1줄로 접습니다'}">${folded ? '▼ 펼치기' : '▲ 접기'}</button>
                </div>
            </div>
            ${folded ? '' : `${chips.length ? `<div class="cfs-leg-chips">${chips.join('')}</div>` : ''}${overlayRowsHtml}<div class="cfs-leg-live" id="cfs-leg-live-readout"></div>`}
        `;

        const foldBtn = host.querySelector('#cfs-leg-fold-btn');
        if (foldBtn) {
            foldBtn.addEventListener('click', () => {
                V.updateUiPrefs({ legendCollapsed: !folded });
                renderLegendRibbon();
            });
        }
        const lineLblBtn = host.querySelector('#cfs-leg-linelbl-btn');
        if (lineLblBtn) {
            lineLblBtn.addEventListener('click', () => {
                V.updateUiPrefs({ showOverlayLineLabels: !showLineTags });
                renderLegendRibbon();
                triggerMainRedraw();
            });
        }
        host.querySelectorAll('[data-cfs-cfg]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const f = V.getById(btn.getAttribute('data-cfs-cfg'));
                if (f) openQuickParamPop(f, btn);
            });
        });
        host.querySelectorAll('[data-leg-ov-fid]').forEach(chip => {
            const fid = chip.getAttribute('data-leg-ov-fid');
            const pIdx = Number(chip.getAttribute('data-leg-ov-pidx'));
            chip.addEventListener('mouseenter', () => {
                state.highlightPlot = { formulaId: fid, plotIndex: pIdx };
                host.querySelectorAll('[data-leg-ov-fid]').forEach(c => c.classList.toggle('is-hl', c === chip));
                triggerMainRedraw();
            });
            chip.addEventListener('mouseleave', () => {
                if (state.highlightPlot && state.highlightPlot.formulaId === fid && state.highlightPlot.plotIndex === pIdx) {
                    state.highlightPlot = null;
                    chip.classList.remove('is-hl');
                    triggerMainRedraw();
                }
            });
        });

        host.querySelectorAll('[data-leg-solo-bc]').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.getAttribute('data-leg-solo-bc');
                allBarcolors.forEach(f => {
                    V.setHidden(f.id, f.id !== targetId);
                });
                state.highlightBarcolorRule = null;
                recomputeAllActive();
            });
        });

        host.querySelectorAll('[data-leg-bc-fid]').forEach(chip => {
            const fid = chip.getAttribute('data-leg-bc-fid');
            const rIdx = Number(chip.getAttribute('data-leg-rule-idx'));
            chip.addEventListener('mouseenter', () => {
                if (state.highlightBarcolorRule && state.highlightBarcolorRule.pinned) return;
                state.highlightBarcolorRule = { formulaId: fid, ruleIdx: rIdx, pinned: false };
                host.querySelectorAll('[data-leg-bc-fid]').forEach(c => c.classList.toggle('is-hl', c === chip));
                triggerMainRedraw();
            });
            chip.addEventListener('mouseleave', () => {
                if (state.highlightBarcolorRule && !state.highlightBarcolorRule.pinned && state.highlightBarcolorRule.formulaId === fid && state.highlightBarcolorRule.ruleIdx === rIdx) {
                    state.highlightBarcolorRule = null;
                    chip.classList.remove('is-hl');
                    triggerMainRedraw();
                }
            });
            chip.addEventListener('click', () => {
                const samePinned = !!(state.highlightBarcolorRule && state.highlightBarcolorRule.pinned && state.highlightBarcolorRule.formulaId === fid && state.highlightBarcolorRule.ruleIdx === rIdx);
                state.highlightBarcolorRule = samePinned ? null : { formulaId: fid, ruleIdx: rIdx, pinned: true };
                host.querySelectorAll('[data-leg-bc-fid]').forEach(c => c.classList.toggle('is-hl', !samePinned && c === chip));
                triggerMainRedraw();
            });
        });

        const guideBtn = host.querySelector('#cfs-leg-guide-btn');
        if (guideBtn) {
            guideBtn.addEventListener('click', () => openBarcolorGuideModal(allBarcolors, visibleShadings));
        }

        if (!folded) updateLegendLiveReadout(state.hoverTime);
    }

    function renderActiveChipBar() {
        const bar = document.getElementById('cs-custom-formula-active-bar');
        const V = window.ChartFormulaVault;
        if (!bar || !V) return;
        const actives = V.getActiveFormulas();
        if (!actives.length) {
            bar.classList.remove('is-visible');
            bar.innerHTML = '';
            return;
        }
        const ui = V.getUiPrefs();
        const ownerMode = isOwnerStudio();
        const maxShow = ui.chipBarExpanded ? actives.length : 8;
        const visibleList = actives.slice(0, maxShow);
        const hiddenOverflow = actives.length - visibleList.length;

        bar.classList.add('is-visible');
        bar.innerHTML = `
            <span class="cfs-active-bar-head">
                📚 보조지표 (${actives.length}/${V.ACTIVE_LIMITS.total})
                ${actives.length > V.ACTIVE_LIMITS.softWarn ? '<span class="cfs-warn-pill">고밀도 활성</span>' : ''}
            </span>
            <div class="cfs-active-chips">
                ${visibleList.map(f => {
                    const hidden = V.isHidden(f.id);
                    const res = state.results.get(f.id);
                    const isErr = !hidden && res && !res.ok;
                    const dotCol = f.kind === 'signal'
                        ? (f.color || '#3b82f6')
                        : (f.kind === 'shading'
                            ? (f.bullColor || '#38bdf8')
                            : (f.kind === 'barcolor'
                                ? ((f.rules && f.rules[0] && f.rules[0].color) || '#10b981')
                                : ((f.plots && f.plots[0] && f.plots[0].color) || '#38bdf8')));
                    const typeTag = f.kind === 'signal' ? '신호' : (f.kind === 'shading' ? '음영' : (f.kind === 'barcolor' ? '캔들색칠' : (f.scale === 'osc' ? '하단' : '차트')));
                    const hitCnt = (!hidden && f.kind === 'signal' && res && res.ok && Array.isArray(res.indices)) ? res.indices.length : null;
                    const laBadge = (!hidden && res && res.ok && res.hasLookahead) ? '<span class="cfs-warn-pill" title="음수 shift(미래 이동)가 포함된 수식입니다">⚠미래이동</span>' : '';
                    const efChip = getEffectiveFormula(f);
                    const chipDisplayName = resolveDynamicFormulaName(efChip, efChip.params);
                    return `
                        <span class="cfs-active-chip ${hidden ? 'is-hidden' : ''} ${isErr ? 'is-error' : ''}" data-cfs-chip-id="${esc(f.id)}" title="${esc(isErr ? `오류: ${res.error}` : `${chipDisplayName} (${typeTag}${hitCnt != null ? ` · ${hitCnt}회 포착` : ''}) — 마우스를 올리면 해당 신호만 강조됩니다`)}">
                            <span class="cfs-chip-dot" style="background:${esc(dotCol)}"></span>
                            <span class="cfs-chip-name">${esc(chipDisplayName)}</span>
                            ${hitCnt != null ? `<span class="cfs-chip-cnt">${hitCnt}회</span>` : ''}
                            ${laBadge}
                            <button type="button" class="cfs-chip-btn" data-cfs-eye="${esc(f.id)}" data-cfs-tip="${hidden ? '지표 다시 표시|숨겨둔 지표를 차트에 다시 표시합니다' : '일시 숨기기|제거하지 않고 차트에서만 잠시 숨깁니다'}">${hidden ? '🙈' : '👁'}</button>
                            <button type="button" class="cfs-chip-btn" data-cfs-cfg="${esc(f.id)}" data-cfs-tip="변수 · 색상 · 선 스타일 설정|기간 숫자, 각 선의 색상·굵기·점선/실선 형태를 변경합니다">⚙</button>
                            <button type="button" class="cfs-chip-btn is-del" data-cfs-off="${esc(f.id)}" data-cfs-tip="지표 제거|이 지표를 현재 차트에서 완전히 끕니다">×</button>
                        </span>
                    `;
                }).join('')}
                ${hiddenOverflow > 0 ? `<button type="button" class="cfs-mini-btn" id="cfs-bar-expand">+${hiddenOverflow}개 더보기</button>` : ''}
                ${ui.chipBarExpanded && actives.length > 8 ? `<button type="button" class="cfs-mini-btn" id="cfs-bar-collapse">접기</button>` : ''}
            </div>
            <div class="cfs-active-actions">
                ${actives.some(f => f.kind === 'signal' || f.buySignalCode || f.sellSignalCode || f.buySignalIr || f.sellSignalIr) ? `<button type="button" class="cfs-mini-btn ${ui.showSignalLabels !== false ? 'primary' : ''}" id="cfs-bar-toggle-labels" data-cfs-tip="신호 이름 배지 전환|차트 위 매수·매도 타점의 텍스트 이름 배지를 켜거나 끕니다">🏷️ 라벨 ${ui.showSignalLabels !== false ? 'ON' : 'OFF'}</button>` : ''}
                <button type="button" class="cfs-mini-btn primary" id="cfs-bar-add" data-cfs-tip="보조지표 추가|통합 검색창을 열어 보조지표·오실레이터·신호를 추가합니다">+ 추가</button>
                <button type="button" class="cfs-mini-btn" id="cfs-bar-clear" data-cfs-tip="보조지표 전체 끄기|활성화된 모든 커스텀 보조지표를 한 번에 해제합니다">전체 OFF</button>
            </div>
        `;

        bar.querySelectorAll('[data-cfs-chip-id]').forEach(chip => {
            chip.addEventListener('mouseenter', () => {
                const cid = chip.getAttribute('data-cfs-chip-id');
                if (state.highlightFormulaId !== cid) {
                    state.highlightFormulaId = cid;
                    triggerMainRedraw();
                }
            });
            chip.addEventListener('mouseleave', () => {
                if (state.highlightFormulaId) {
                    state.highlightFormulaId = null;
                    triggerMainRedraw();
                }
            });
        });
        const lblBtn = bar.querySelector('#cfs-bar-toggle-labels');
        if (lblBtn) {
            lblBtn.addEventListener('click', () => {
                const cur = V.getUiPrefs().showSignalLabels !== false;
                V.updateUiPrefs({ showSignalLabels: !cur });
                renderActiveChipBar();
                triggerMainRedraw();
            });
        }

        bar.querySelectorAll('[data-cfs-eye]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.highlightFormulaId = null;
                V.toggleHidden(btn.getAttribute('data-cfs-eye'));
                recomputeAllActive();
            });
        });
        bar.querySelectorAll('[data-cfs-cfg]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const f = V.getById(btn.getAttribute('data-cfs-cfg'));
                if (f) openQuickParamPop(f, btn);
            });
        });
        bar.querySelectorAll('[data-cfs-off]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.highlightFormulaId = null;
                V.setActive(btn.getAttribute('data-cfs-off'), false);
                recomputeAllActive();
            });
        });
        const expBtn = bar.querySelector('#cfs-bar-expand');
        if (expBtn) expBtn.addEventListener('click', () => { V.updateUiPrefs({ chipBarExpanded: true }); renderActiveChipBar(); });
        const colBtn = bar.querySelector('#cfs-bar-collapse');
        if (colBtn) colBtn.addEventListener('click', () => { V.updateUiPrefs({ chipBarExpanded: false }); renderActiveChipBar(); });
        const addBtn = bar.querySelector('#cfs-bar-add');
        if (addBtn) addBtn.addEventListener('click', () => openSearchModal('library'));
        const clrBtn = bar.querySelector('#cfs-bar-clear');
        if (clrBtn) clrBtn.addEventListener('click', () => { state.highlightFormulaId = null; state.highlightBarcolorRule = null; V.clearAllActive(); recomputeAllActive(); });
    }

    // ------------------------------------------------------------------------
    // High-Speed Main Chart Canvas Overlay & Signal Auto-Stacking Renderer
    // ------------------------------------------------------------------------
    const SHORT_LABEL_MAP = [
        [/상승\s*장악/, '상승장악'],
        [/하락\s*장악/, '하락장악'],
        [/샛별/, '샛별'],
        [/석별/, '석별'],
        [/적삼병/, '적삼병'],
        [/흑삼병/, '흑삼병'],
        [/해머/, '해머'],
        [/유성/, '유성'],
        [/상승\s*삼법/, '상승삼법'],
        [/하락\s*삼법/, '하락삼법'],
        [/1-2-3-4/, '1-2-3-4'],
        [/Gilligan/i, 'Gilligan'],
        [/Boomers/i, 'Boomers'],
        [/Lizards/i, 'Lizards'],
        [/Oops/i, 'Oops!'],
        [/SlingShot/i, 'SlingShot'],
        [/Inside\s*Day/i, 'Inside'],
        [/Outside\s*Day/i, 'Outside'],
        [/이격도.*투자심리/, '이격·심리'],
        [/TRIX.*SAR/i, 'TRIX·SAR'],
        [/RSI\s*50/, 'RSI50↑'],
        [/RSI\s*과매도/, 'RSI반등'],
        [/거래량.*신고가/, '거래량돌파'],
        [/모멘텀\s*채널/, '모멘텀이탈']
    ];

    function getShortSignalLabel(formula) {
        const raw = String((formula && formula.name) || '신호').trim();
        for (let i = 0; i < SHORT_LABEL_MAP.length; i++) {
            if (SHORT_LABEL_MAP[i][0].test(raw)) return SHORT_LABEL_MAP[i][1];
        }
        const cleaned = raw
            .replace(/^\[[^\]]+\]\s*/, '')
            .replace(/\([^)]*\)/g, '')
            .replace(/[·+].*$/, '')
            .trim();
        return (cleaned || raw).slice(0, 7);
    }

    function drawRoundedRectPath(ctx, x, y, w, h, r) {
        const rad = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.arcTo(x + w, y, x + w, y + h, rad);
        ctx.arcTo(x + w, y + h, x, y + h, rad);
        ctx.arcTo(x, y + h, x, y, rad);
        ctx.arcTo(x, y, x + w, y, rad);
        ctx.closePath();
    }

    function drawSignalPill(ctx, x, y, yAnchor, label, side, color, isHighlight, dimmed) {
        const light = isLight();
        const prefix = side === 'sell' ? '▼ ' : '▲ ';
        const text = `${prefix}${label}`;
        ctx.save();
        if (dimmed) ctx.globalAlpha = 0.22;
        ctx.font = `${isHighlight ? '800' : '700'} 10.5px Pretendard, system-ui, -apple-system, sans-serif`;
        const tw = ctx.measureText(text).width;
        const padX = 6;
        const w = Math.ceil(tw + padX * 2);
        const h = 17;
        const bx = Math.round(x - w / 2);
        const by = Math.round(y - h / 2);

        // Thin connector guide stem from candle wick to pill
        ctx.strokeStyle = color;
        ctx.globalAlpha = dimmed ? 0.14 : (isHighlight ? 0.9 : 0.55);
        ctx.lineWidth = isHighlight ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(x, yAnchor);
        ctx.lineTo(x, side === 'sell' ? (by + h) : by);
        ctx.stroke();

        // Pill background & crisp colored border
        ctx.globalAlpha = dimmed ? 0.24 : 0.96;
        drawRoundedRectPath(ctx, bx, by, w, h, 4.5);
        ctx.fillStyle = isHighlight
            ? color
            : (light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(11, 17, 32, 0.92)');
        ctx.fill();
        ctx.lineWidth = isHighlight ? 1.8 : 1.15;
        ctx.strokeStyle = isHighlight ? (light ? '#0f172a' : '#f8fafc') : color;
        ctx.stroke();

        // Label text
        ctx.fillStyle = isHighlight
            ? '#ffffff'
            : (light ? '#0f172a' : '#f8fafc');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y + 0.5);

        // Colored prefix triangle accent when not highlighted
        if (!isHighlight) {
            ctx.fillStyle = color;
            ctx.textAlign = 'left';
            ctx.fillText(prefix.trim(), bx + padX, y + 0.5);
        }
        ctx.restore();
        return { x1: bx - 2, y1: by - 2, x2: bx + w + 2, y2: by + h + 2 };
    }

    function scheduleYScaleSettleCheck() {
        if (!state.seriesRef || !state.redrawCb || !state._lastYProbe) return;
        const checkOnce = () => {
            const ser = state.seriesRef;
            const pr = state._lastYProbe;
            if (!ser || !pr) return false;
            const curY1 = ser.priceToCoordinate(pr.p1);
            const curY2 = ser.priceToCoordinate(pr.p2);
            if (curY1 == null || curY2 == null) return false;
            if (Math.abs(curY1 - pr.y1) >= 0.75 || Math.abs(curY2 - pr.y2) >= 0.75) {
                triggerMainRedraw();
                return true;
            }
            return false;
        };
        if (state._ySettleRaf1) cancelAnimationFrame(state._ySettleRaf1);
        if (state._ySettleRaf2) cancelAnimationFrame(state._ySettleRaf2);
        if (state._ySettleTimer) clearTimeout(state._ySettleTimer);
        state._ySettleRaf1 = requestAnimationFrame(() => {
            state._ySettleRaf1 = 0;
            if (!checkOnce()) {
                state._ySettleRaf2 = requestAnimationFrame(() => {
                    state._ySettleRaf2 = 0;
                    checkOnce();
                });
            }
        });
        state._ySettleTimer = setTimeout(() => {
            state._ySettleTimer = 0;
            checkOnce();
        }, 110);
    }

    function ensureChartYScaleSyncListeners() {
        const tvBox = document.getElementById('cs-tv-chart');
        if (!tvBox) return;
        if (!tvBox.dataset.cfsYsyncBound) {
            tvBox.dataset.cfsYsyncBound = '1';
            tvBox.addEventListener('pointerdown', () => { state._ySyncDragging = true; }, { passive: true });
            tvBox.addEventListener('wheel', () => scheduleYScaleSettleCheck(), { passive: true });
            tvBox.addEventListener('dblclick', () => scheduleYScaleSettleCheck(), { passive: true });
        }
        if (!state._ySyncWinBound) {
            state._ySyncWinBound = true;
            window.addEventListener('pointermove', () => {
                if (state._ySyncDragging) scheduleYScaleSettleCheck();
            }, { passive: true });
            const stopDrag = () => {
                if (state._ySyncDragging) {
                    state._ySyncDragging = false;
                    scheduleYScaleSettleCheck();
                }
            };
            window.addEventListener('pointerup', stopDrag, { passive: true });
            window.addEventListener('pointercancel', stopDrag, { passive: true });
        }
    }

    function drawShape(ctx, shape, x, y, side, color, isHighlight, dimmed) {
        ctx.save();
        if (dimmed) ctx.globalAlpha = 0.22;
        ctx.fillStyle = color;
        ctx.strokeStyle = isHighlight ? (isLight() ? '#0f172a' : '#ffffff') : (isLight() ? '#ffffff' : '#0f172a');
        ctx.lineWidth = isHighlight ? 2.0 : 1.2;
        ctx.beginPath();
        if (shape === 'diamond') {
            ctx.moveTo(x, y - 6);
            ctx.lineTo(x + 6, y);
            ctx.lineTo(x, y + 6);
            ctx.lineTo(x - 6, y);
            ctx.closePath();
        } else if (shape === 'circle') {
            ctx.arc(x, y, 5, 0, Math.PI * 2);
        } else if (shape === 'triangle') {
            if (side === 'sell') {
                ctx.moveTo(x, y + 6); ctx.lineTo(x - 6, y - 5); ctx.lineTo(x + 6, y - 5);
            } else {
                ctx.moveTo(x, y - 6); ctx.lineTo(x - 6, y + 5); ctx.lineTo(x + 6, y + 5);
            }
            ctx.closePath();
        } else {
            // Arrow (default Kiwoom style)
            if (side === 'sell') {
                ctx.moveTo(x, y + 7);
                ctx.lineTo(x - 6, y - 1);
                ctx.lineTo(x - 2.4, y - 1);
                ctx.lineTo(x - 2.4, y - 8);
                ctx.lineTo(x + 2.4, y - 8);
                ctx.lineTo(x + 2.4, y - 1);
                ctx.lineTo(x + 6, y - 1);
            } else {
                ctx.moveTo(x, y - 7);
                ctx.lineTo(x - 6, y + 1);
                ctx.lineTo(x - 2.4, y + 1);
                ctx.lineTo(x - 2.4, y + 8);
                ctx.lineTo(x + 2.4, y + 8);
                ctx.lineTo(x + 2.4, y + 1);
                ctx.lineTo(x + 6, y + 1);
            }
            ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    function drawBackground(ctx, chart, series) {
        state.chartRef = chart;
        state.seriesRef = series;
        applyHollowCandleMode(series);
        const V = window.ChartFormulaVault;
        if (!V || !ctx || !chart || !series || !state.candles.length) return;
        const shadingActives = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'shading');
        const barcolorActives = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && f.kind === 'barcolor');
        if (!shadingActives.length && !barcolorActives.length) return;

        const ts = chart.timeScale();
        const lr = ts.getVisibleLogicalRange();
        const N = state.candles.length;
        const fromIdx = lr ? Math.max(0, Math.floor(lr.from) - 2) : 0;
        const toIdx = lr ? Math.min(N - 1, Math.ceil(lr.to) + 2) : N - 1;
        const hPx = ctx.canvas.clientHeight || ctx.canvas.height || 600;
        const plotW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : Math.max(80, (ctx.canvas.clientWidth || ctx.canvas.width) - 72);
        const plotH = Math.max(40, hPx - 26);
        // [v161 P1-09] Clip background shading & barcolors strictly inside plot area (never bleed over price/time axes)
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotW, plotH);
        ctx.clip();

        let barSpan = 6;
        if (toIdx > fromIdx) {
            const xA = ts.timeToCoordinate(state.candles[fromIdx].time);
            const xB = ts.timeToCoordinate(state.candles[Math.min(toIdx, fromIdx + 1)].time);
            if (xA != null && xB != null) barSpan = Math.max(2, Math.abs(xB - xA));
        }
        const halfW = barSpan * 0.52;

        // 1) Shading vertical bands (lowest layer)
        if (shadingActives.length) {
            const normDiv = Math.sqrt(Math.max(1, shadingActives.length));
            shadingActives.forEach(f => {
                const res = state.results.get(f.id);
                if (!res || !res.ok || res.kind !== 'shading') return;
                const effAlpha = Math.max(0.03, Math.min(0.35, (res.alpha || 0.14) / normDiv));
                const paintBand = (arr, color) => {
                    if (!arr) return;
                    ctx.save();
                    ctx.fillStyle = color;
                    ctx.globalAlpha = effAlpha;
                    for (let i = fromIdx; i <= toIdx; i++) {
                        if (arr[i] === 0 || !Number.isFinite(arr[i])) continue;
                        const x = ts.timeToCoordinate(state.candles[i].time);
                        if (x == null || x < 0 || x > plotW) continue;
                        ctx.fillRect(x - halfW, 0, halfW * 2, hPx);
                    }
                    ctx.restore();
                };
                paintBand(res.bull, res.bullColor || '#38bdf8');
                paintBand(res.bear, res.bearColor || '#f472b6');
            });
        }

        // 2) Custom BarColor candle body fills (preserves crisp up/down border & wicks)
        if (barcolorActives.length) {
            const bodyW = Math.max(2, Math.min(28, Math.round(barSpan * 0.68)));
            const halfBody = bodyW / 2;
            const hlId = state.highlightFormulaId;
            const hlRule = state.highlightBarcolorRule;
            barcolorActives.forEach(f => {
                const res = state.results.get(f.id);
                if (!res || !res.ok || res.kind !== 'barcolor' || !Array.isArray(res.rules) || !res.rules.length) return;
                // [v180 D-10 / v203 P2] Skip painting barcolor candle bodies on line/area/baseline/OHLC bar/Renko modes
                const cwpSt = window.ChartWorkspacePro && typeof window.ChartWorkspacePro.getState === 'function' ? window.ChartWorkspacePro.getState() : null;
                if (cwpSt && (cwpSt.chartType === 'line' || cwpSt.chartType === 'area' || cwpSt.chartType === 'baseline' || cwpSt.chartType === 'bar' || cwpSt.chartType === 'renko')) return;
                const uxCols = (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.getCandleColors === 'function')
                    ? window.DajavataWorkspaceUX.getCandleColors()
                    : { up: '#ef4444', down: '#3b82f6' };
                const isDim = !!(hlId && hlId !== f.id);
                const hasRuleHl = !!(hlRule && hlRule.formulaId === f.id);
                const baseAlpha = isDim ? Math.min(0.25, res.alpha || 0.9) : (res.alpha || 0.9);
                ctx.save();
                for (let i = fromIdx; i <= toIdx; i++) {
                    let matchedColor = null;
                    let matchedRuleIdx = -1;
                    for (let r = 0; r < res.rules.length; r++) {
                        const vals = res.rules[r].values;
                        if (vals && vals[i] !== 0 && Number.isFinite(vals[i])) {
                            matchedColor = res.rules[r].color;
                            matchedRuleIdx = r;
                            break;
                        }
                    }
                    if (!matchedColor) continue;
                    const bar = state.candles[i];
                    const x = ts.timeToCoordinate(bar.time);
                    const yO = series.priceToCoordinate(bar.open);
                    const yC = series.priceToCoordinate(bar.close);
                    if (x == null || yO == null || yC == null || x < 0 || x > plotW) continue;
                    const yTop = Math.min(yO, yC);
                    const yBot = Math.max(yO, yC);
                    const bh = Math.max(1.5, yBot - yTop);
                    const bx = x - halfBody;

                    const isRuleMatch = hasRuleHl && matchedRuleIdx === hlRule.ruleIdx;
                    const isRuleDim = hasRuleHl && matchedRuleIdx !== hlRule.ruleIdx;
                    ctx.globalAlpha = isRuleMatch ? 0.98 : (isRuleDim ? 0.14 : baseAlpha);
                    ctx.fillStyle = matchedColor;
                    ctx.fillRect(bx, yTop, bodyW, bh);

                    // Keep crisp up/down border outline (high-contrast highlight when rule-highlighted, respects Global Color Flip)
                    if (bodyW >= 4) {
                        ctx.globalAlpha = isRuleMatch ? 1.0 : (isRuleDim ? 0.22 : (isDim ? 0.35 : 0.95));
                        ctx.strokeStyle = isRuleMatch ? (isLight() ? '#0f172a' : '#ffffff') : (bar.close >= bar.open ? uxCols.up : uxCols.down);
                        ctx.lineWidth = isRuleMatch ? 1.6 : 1;
                        ctx.strokeRect(Math.round(bx) + 0.5, Math.round(yTop) + 0.5, Math.max(1, Math.round(bodyW) - 1), Math.max(1, Math.round(bh) - 1));
                    }
                }
                ctx.restore();
            });
        }
        ctx.restore();
    }

    function drawBetweenPlotsFill(ctx, arrA, arrB, fromIdx, toIdx, xOf, yOf, upColor, downColor) {
        if (!arrA || !arrB) return;
        ctx.save();
        for (let i = fromIdx; i < toIdx; i++) {
            const a1 = arrA[i], b1 = arrB[i], a2 = arrA[i + 1], b2 = arrB[i + 1];
            if (!Number.isFinite(a1) || !Number.isFinite(b1) || !Number.isFinite(a2) || !Number.isFinite(b2)) continue;
            const x1 = xOf(i), x2 = xOf(i + 1);
            const ya1 = yOf(a1), yb1 = yOf(b1), ya2 = yOf(a2), yb2 = yOf(b2);
            if (x1 == null || x2 == null || ya1 == null || yb1 == null || ya2 == null || yb2 == null) continue;
            ctx.fillStyle = (a1 + a2 >= b1 + b2) ? (upColor || 'rgba(16,185,129,0.16)') : (downColor || 'rgba(244,63,94,0.16)');
            ctx.beginPath();
            ctx.moveTo(x1, ya1);
            ctx.lineTo(x2, ya2);
            ctx.lineTo(x2, yb2);
            ctx.lineTo(x1, yb1);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    function drawOnCanvas(ctx, chart, series) {
        state.chartRef = chart;
        state.seriesRef = series;
        applyHollowCandleMode(series);
        ensureChartYScaleSyncListeners();
        const V = window.ChartFormulaVault;
        if (!V || !ctx || !chart || !series || !state.candles.length) return;
        const actives = V.getActiveFormulas();
        if (!actives.length) return;

        const ts = chart.timeScale();
        const lr = ts.getVisibleLogicalRange();
        const N = state.candles.length;
        const fromIdx = lr ? Math.max(0, Math.floor(lr.from) - 2) : 0;
        const toIdx = lr ? Math.min(N - 1, Math.ceil(lr.to) + 2) : N - 1;
        state.visibleRange = { from: fromIdx, to: toIdx };

        // Record current Y-scale probe & verify after LightweightCharts' async rAF auto-scale completes
        const probeLoBar = state.candles[fromIdx] || state.candles[0];
        const probeHiBar = state.candles[toIdx] || state.candles[N - 1];
        if (probeLoBar && probeHiBar) {
            const p1 = probeLoBar.low;
            const p2 = probeHiBar.high !== p1 ? probeHiBar.high : p1 * 1.05;
            const y1 = series.priceToCoordinate(p1);
            const y2 = series.priceToCoordinate(p2);
            if (y1 != null && y2 != null) {
                state._lastYProbe = { p1, p2, y1, y2 };
                scheduleYScaleSettleCheck();
            }
        }

        const plotW = (typeof ts.width === 'function' && ts.width() > 60) ? ts.width() : Math.max(80, (ctx.canvas.clientWidth || ctx.canvas.width) - 72);
        const canvasH = ctx.canvas.clientHeight || ctx.canvas.height || 520;
        // [v161 P1-09] Clip overlay lines & clouds strictly inside plot area
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotW, Math.max(40, canvasH - 26));
        ctx.clip();

        // Sync lower custom oscillator range smoothly via rAF coalesce if visible range shifted
        const ui = V.getUiPrefs();
        if (ui.syncMainRange && document.getElementById('cfs-osc-wrap')?.classList.contains('is-visible')) {
            scheduleOscRedraw();
        }

        const buyStack = new Map();
        const sellStack = new Map();
        const placedRects = [];
        const showLabels = ui.showSignalLabels !== false;
        const hlId = state.highlightFormulaId;

        const rectsOverlap = (a, b) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

        const showLineTags = V.getUiPrefs().showOverlayLineLabels !== false;
        const rightTagCandidates = [];

        actives.forEach(f => {
            if (V.isHidden(f.id)) return;
            const res = state.results.get(f.id);
            if (!res || !res.ok) return;
            const ef = getEffectiveFormula(f);
            const isHl = hlId === f.id;
            const isDim = !!(hlId && hlId !== f.id);

            // 1) Price-scale Overlays
            if (res.kind === 'indicator' && res.scale === 'price') {
                const fillList = [];
                const mainFillOn = !(ef.fill && ef.fill.enabled === false);
                if (ef.fill && ef.fill.enabled) fillList.push(ef.fill);
                if (mainFillOn && Array.isArray(ef.extraFills) && ef.extraFills.length) {
                    ef.extraFills.forEach(efl => { if (efl && efl.enabled !== false) fillList.push(efl); });
                }
                fillList.forEach(fl => {
                    const pA = res.plots.find(p => p.index === Number(fl.plotA));
                    const pB = res.plots.find(p => p.index === Number(fl.plotB));
                    if (pA && pB) {
                        drawBetweenPlotsFill(
                            ctx, pA.values, pB.values, fromIdx, toIdx,
                            (idx) => ts.timeToCoordinate(state.candles[idx].time),
                            (val) => series.priceToCoordinate(val),
                            fl.upColor, fl.downColor
                        );
                    }
                });
                const hp = state.highlightPlot;
                res.plots.forEach(pl => {
                    const arr = pl.values;
                    const isPlotSpot = !!(hp && hp.formulaId === f.id && hp.plotIndex === pl.index);
                    const isPlotDim = !!(hp && !isPlotSpot);
                    ctx.save();
                    if (isDim || isPlotDim) ctx.globalAlpha = 0.18;
                    ctx.strokeStyle = pl.color;
                    ctx.fillStyle = pl.color;
                    ctx.lineWidth = (pl.width || 1.6) + (isHl ? 0.9 : 0) + (isPlotSpot ? 1.4 : 0);
                    if (pl.style === 'dashed') ctx.setLineDash([6, 4]);
                    else if (pl.style === 'dotted') ctx.setLineDash([2, 3]);

                    let lastVisX = null, lastVisY = null;
                    if (pl.style === 'histogram') {
                        const zeroY = series.priceToCoordinate(0);
                        const baseY = zeroY != null ? zeroY : canvasH;
                        for (let i = fromIdx; i <= toIdx; i++) {
                            const v = arr[i];
                            if (!Number.isFinite(v)) continue;
                            const x = ts.timeToCoordinate(state.candles[i].time);
                            const y = series.priceToCoordinate(v);
                            if (x == null || y == null || x < 0 || x > plotW) continue;
                            ctx.globalAlpha = (isDim || isPlotDim) ? 0.12 : 0.45;
                            ctx.fillStyle = v >= 0 ? pl.color : (pl.negColor || '#3b82f6');
                            ctx.fillRect(x - 2, Math.min(y, baseY), 4, Math.max(1, Math.abs(baseY - y)));
                            lastVisX = x; lastVisY = y;
                        }
                    } else {
                        ctx.beginPath();
                        let started = false;
                        for (let i = fromIdx; i <= toIdx; i++) {
                            const v = arr[i];
                            if (!Number.isFinite(v)) { started = false; continue; }
                            const x = ts.timeToCoordinate(state.candles[i].time);
                            const y = series.priceToCoordinate(v);
                            if (x == null || y == null || x < 0 || x > plotW) { started = false; continue; }
                            if (!started) { ctx.moveTo(x, y); started = true; }
                            else ctx.lineTo(x, y);
                            lastVisX = x; lastVisY = y;
                        }
                        ctx.stroke();
                    }
                    ctx.restore();
                    if (showLineTags && lastVisX != null && lastVisY != null && lastVisY >= 10 && lastVisY <= canvasH - 10) {
                        rightTagCandidates.push({
                            y: lastVisY,
                            x: lastVisX,
                            label: pl.displayName || resolveDynamicPlotName(ef, pl, ef.params) || pl.name || '라인',
                            color: pl.color || '#38bdf8',
                            spot: isPlotSpot || isHl,
                            dim: isDim || isPlotDim
                        });
                    }
                });
            }

            // 2) Signal Markers with Crisp Pattern Pill Labels + 2D Overlap Collision Guard + Y-Invert Support
            const emitSignalGroup = (indices, side, color, shape, shortLbl) => {
                if (!Array.isArray(indices) || !indices.length) return;
                const isSell = side === 'sell';
                for (let k = 0; k < indices.length; k++) {
                    const i = indices[k];
                    if (i < fromIdx || i > toIdx) continue;
                    const bar = state.candles[i];
                    const x = ts.timeToCoordinate(bar.time);
                    const yHigh = series.priceToCoordinate(bar.high);
                    const yLow = series.priceToCoordinate(bar.low);
                    const invY = (yHigh != null && yLow != null && yLow < yHigh);
                    const yBase = isSell ? yHigh : yLow;
                    if (x == null || yBase == null || x < 4 || x > plotW - 4) continue;
                    const stackMap = isSell ? sellStack : buyStack;
                    const tier = stackMap.get(i) || 0;
                    stackMap.set(i, tier + 1);
                    const dirSign = (isSell ? -1 : 1) * (invY ? -1 : 1);

                    if (showLabels) {
                        const estW = Math.max(44, shortLbl.length * 10 + 22);
                        let chosenY = null;
                        for (let step = tier; step < tier + 5; step++) {
                            const candY = yBase + dirSign * (18 + step * 20);
                            if (candY < 13 || candY > canvasH - 13) continue;
                            const candRect = { x1: x - estW / 2 - 2, y1: candY - 10, x2: x + estW / 2 + 2, y2: candY + 10 };
                            if (candRect.x1 < 2 || candRect.x2 > plotW - 2) continue;
                            let hit = false;
                            for (let r = 0; r < placedRects.length; r++) {
                                if (rectsOverlap(candRect, placedRects[r])) { hit = true; break; }
                            }
                            if (!hit) { chosenY = candY; break; }
                        }
                        if (chosenY != null) {
                            const box = drawSignalPill(ctx, x, chosenY, yBase, shortLbl, side, color, isHl, isDim);
                            placedRects.push(box);
                        } else {
                            const yFallback = Math.max(12, Math.min(canvasH - 12, yBase + dirSign * (11 + tier * 11)));
                            drawShape(ctx, 'triangle', x, yFallback, side, color, isHl, isDim);
                        }
                    } else {
                        const y = Math.max(12, Math.min(canvasH - 12, yBase + dirSign * (14 + tier * 15)));
                        drawShape(ctx, shape || 'arrow', x, y, side, color, isHl, isDim);
                    }
                }
            };
            if (res.kind === 'signal' && Array.isArray(res.indices)) {
                emitSignalGroup(res.indices, res.side, ef.color || res.color, ef.shape || res.shape, getShortSignalLabel(ef));
            } else if (res.kind === 'indicator' && ef.showSignals !== false) {
                if (Array.isArray(res.buyIndices) && res.buyIndices.length) {
                    emitSignalGroup(res.buyIndices, 'buy', ef.buyColor || '#10b981', 'arrow', res.buyLabel || '매수');
                }
                if (Array.isArray(res.sellIndices) && res.sellIndices.length) {
                    emitSignalGroup(res.sellIndices, 'sell', ef.sellColor || '#ef4444', 'arrow', res.sellLabel || '매도');
                }
            }
        });

        // 3) Crisp Right-Edge Inline Line Name Pills (Y-collision staggered so lines are 100% identifiable on chart!)
        if (rightTagCandidates.length) {
            rightTagCandidates.sort((a, b) => a.y - b.y);
            const minGap = 16;
            const lightMode = isLight();
            for (let i = 0; i < rightTagCandidates.length; i++) {
                const cur = rightTagCandidates[i];
                cur.drawY = Math.max(12, Math.min(canvasH - 12, cur.y));
                if (i > 0 && cur.drawY < rightTagCandidates[i - 1].drawY + minGap) {
                    cur.drawY = rightTagCandidates[i - 1].drawY + minGap;
                }
            }
            for (let i = rightTagCandidates.length - 1; i >= 0; i--) {
                const cur = rightTagCandidates[i];
                if (cur.drawY > canvasH - 11) cur.drawY = canvasH - 11;
                if (i < rightTagCandidates.length - 1 && cur.drawY > rightTagCandidates[i + 1].drawY - minGap) {
                    cur.drawY = rightTagCandidates[i + 1].drawY - minGap;
                }
            }
            ctx.save();
            rightTagCandidates.forEach(tag => {
                if (tag.drawY < 8 || tag.drawY > canvasH - 8) return;
                ctx.font = `${tag.spot ? '800' : '700'} 10px Pretendard, system-ui, sans-serif`;
                const txt = String(tag.label || '').slice(0, 14);
                const tw = ctx.measureText(txt).width;
                const pw = Math.ceil(tw + 10);
                const ph = 15;
                const bx = Math.max(6, Math.min(plotW - pw - 4, tag.x + 6));
                const by = Math.round(tag.drawY - ph / 2);
                ctx.globalAlpha = tag.dim ? 0.2 : 0.92;
                if (Math.abs(tag.drawY - tag.y) > 2 && tag.x + 4 < bx) {
                    ctx.strokeStyle = tag.color;
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(tag.x, tag.y);
                    ctx.lineTo(bx, tag.drawY);
                    ctx.stroke();
                }
                drawRoundedRectPath(ctx, bx, by, pw, ph, 3.5);
                ctx.fillStyle = tag.spot ? tag.color : (lightMode ? 'rgba(255,255,255,0.92)' : 'rgba(9,14,28,0.86)');
                ctx.fill();
                ctx.lineWidth = tag.spot ? 1.5 : 1;
                ctx.strokeStyle = tag.color;
                ctx.stroke();
                ctx.fillStyle = tag.spot ? contrastTextColor(tag.color) : (lightMode ? '#0f172a' : tag.color);
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(txt, bx + 5, tag.drawY + 0.5);
            });
            ctx.restore();
        }
        ctx.restore();
    }

    // ------------------------------------------------------------------------
    // Custom Lower Oscillator Drawer (#cfs-osc-wrap)
    // ------------------------------------------------------------------------
    function ensureOscHost() {
        let host = document.getElementById('cfs-osc-wrap');
        if (host) return host;
        const v2Wrap = document.getElementById('cql-v2-osc-wrap');
        const chartWrap = document.getElementById('cs-chart-wrapper');
        const anchor = v2Wrap || chartWrap;
        if (!anchor || !anchor.parentNode) return null;
        host = document.createElement('div');
        host.id = 'cfs-osc-wrap';
        host.className = 'cfs-osc-wrap';
        anchor.parentNode.insertBefore(host, anchor.nextSibling);
        return host;
    }

    function getActiveOscCards() {
        const V = window.ChartFormulaVault;
        if (!V) return [];
        const out = [];
        V.getActiveFormulas().forEach(f => {
            if (V.isHidden(f.id)) return;
            if (f.kind !== 'indicator' || f.scale !== 'osc') return;
            const res = state.results.get(f.id);
            if (!res || !res.ok || !res.plots || !res.plots.length) return;
            out.push({ formula: f, res });
        });
        return out;
    }

    function getOscSliceBounds() {
        const N = state.candles.length;
        const V = window.ChartFormulaVault;
        const ui = V ? V.getUiPrefs() : { syncMainRange: true };
        if (ui.syncMainRange && state.visibleRange && state.visibleRange.to > state.visibleRange.from) {
            return {
                start: Math.max(0, state.visibleRange.from),
                end: Math.min(N - 1, state.visibleRange.to)
            };
        }
        const win = Math.min(N, 150);
        return { start: Math.max(0, N - win), end: Math.max(0, N - 1) };
    }

    function drawOscCanvasRange(cv, item, start, end, hoverIdx = -1) {
        if (!cv || !item || !state.candles.length) return;
        const rect = cv.getBoundingClientRect();
        const w = Math.max(200, Math.floor(rect.width || cv.clientWidth || 400));
        const h = Math.max(90, Math.floor(rect.height || cv.clientHeight || 165));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (cv.width !== Math.floor(w * dpr) || cv.height !== Math.floor(h * dpr)) {
            cv.width = Math.floor(w * dpr);
            cv.height = Math.floor(h * dpr);
        }
        const ctx = cv.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const light = isLight();
        const padL = 8, padR = 58, padT = 12, padB = 22;
        const plotW = Math.max(40, w - padL - padR);
        const plotH = Math.max(30, h - padT - padB);
        const count = Math.max(1, end - start + 1);
        const ef = getEffectiveFormula(item.formula);

        // Compute min/max across all plots and baselines
        let mn = Infinity, mx = -Infinity;
        item.res.plots.forEach(pl => {
            for (let i = start; i <= end; i++) {
                const v = pl.values[i];
                if (Number.isFinite(v)) {
                    if (v < mn) mn = v;
                    if (v > mx) mx = v;
                }
            }
        });
        (ef.baselines || []).forEach(b => {
            if (Number.isFinite(b.value)) {
                if (b.value < mn) mn = b.value;
                if (b.value > mx) mx = b.value;
            }
        });
        if (!Number.isFinite(mn) || !Number.isFinite(mx)) { mn = -1; mx = 1; }
        if (Math.abs(mx - mn) < 1e-9) { mn -= 1; mx += 1; }
        const padVal = (mx - mn) * 0.08;
        mn -= padVal; mx += padVal;

        const xOf = (idx) => padL + ((idx - start + 0.5) / count) * plotW;
        const yOf = (val) => padT + (1 - (val - mn) / (mx - mn)) * plotH;

        // Grid & Y-axis ticks
        ctx.font = '10px Pretendard, sans-serif';
        const ticks = [mx - padVal, (mx + mn) / 2, mn + padVal];
        ticks.forEach(tv => {
            const y = yOf(tv);
            ctx.strokeStyle = light ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
            ctx.fillStyle = light ? '#475569' : '#94a3b8';
            ctx.fillText(fmtNum(tv), padL + plotW + 5, y + 3);
        });

        // User baselines (0, 30, 70, etc.)
        (ef.baselines || []).forEach(b => {
            const y = yOf(b.value);
            ctx.save();
            ctx.strokeStyle = b.color || '#64748b';
            ctx.lineWidth = 1;
            if (b.dashed !== false) ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
            ctx.restore();
        });

        // Plots (plus optional single or multi between-plot cloud fill; [v150 P2-04] respect fill.enabled === false)
        const mainFillOn = !(ef.fill && ef.fill.enabled === false);
        const oscFillList = [];
        if (ef.fill && ef.fill.enabled) oscFillList.push(ef.fill);
        if (mainFillOn && Array.isArray(ef.extraFills) && ef.extraFills.length) {
            ef.extraFills.forEach(efl => { if (efl && efl.enabled !== false) oscFillList.push(efl); });
        }
        oscFillList.forEach(fl => {
            const pA = item.res.plots.find(p => p.index === Number(fl.plotA));
            const pB = item.res.plots.find(p => p.index === Number(fl.plotB));
            if (pA && pB) {
                drawBetweenPlotsFill(ctx, pA.values, pB.values, start, end, xOf, yOf, fl.upColor, fl.downColor);
            }
        });
        const barW = Math.max(1.5, Math.min(10, (plotW / count) * 0.65));
        item.res.plots.forEach(pl => {
            const arr = pl.values;
            ctx.save();
            ctx.strokeStyle = pl.color;
            ctx.fillStyle = pl.color;
            ctx.lineWidth = pl.width || 1.6;
            if (pl.style === 'dashed') ctx.setLineDash([6, 4]);
            else if (pl.style === 'dotted') ctx.setLineDash([2, 3]);

            if (pl.style === 'histogram') {
                const zy = Math.min(padT + plotH, Math.max(padT, yOf(0)));
                const negCol = pl.negColor || '#3b82f6';
                for (let i = start; i <= end; i++) {
                    const v = arr[i];
                    if (!Number.isFinite(v)) continue;
                    const x = xOf(i), y = yOf(v);
                    ctx.fillStyle = v >= 0 ? pl.color : negCol;
                    ctx.globalAlpha = 0.78;
                    ctx.fillRect(x - barW / 2, Math.min(y, zy), barW, Math.max(1, Math.abs(zy - y)));
                }
            } else {
                ctx.beginPath();
                let started = false;
                for (let i = start; i <= end; i++) {
                    const v = arr[i];
                    if (!Number.isFinite(v)) { started = false; continue; }
                    const x = xOf(i), y = yOf(v);
                    if (!started) { ctx.moveTo(x, y); started = true; }
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
            ctx.restore();
        });

        // Right current-value pill for plot 0
        const mainPl = item.res.plots[0];
        if (mainPl) {
            let lastVal = NaN;
            for (let i = end; i >= start; i--) {
                if (Number.isFinite(mainPl.values[i])) { lastVal = mainPl.values[i]; break; }
            }
            if (Number.isFinite(lastVal)) {
                const py = Math.max(padT + 8, Math.min(padT + plotH - 8, yOf(lastVal)));
                const pillCol = (mainPl.style === 'histogram' && lastVal < 0) ? (mainPl.negColor || '#3b82f6') : (mainPl.color || '#38bdf8');
                ctx.fillStyle = pillCol;
                ctx.fillRect(padL + plotW + 2, py - 8, padR - 4, 16);
                ctx.fillStyle = contrastTextColor(pillCol);
                ctx.font = 'bold 10px Pretendard, sans-serif';
                ctx.fillText(fmtNum(lastVal), padL + plotW + 5, py + 3);
            }
        }

        // X-axis dates (3~6 evenly spaced ticks) — masked in Blind Replay Mode
        const isBlindNow = document.body.classList.contains('tv2-replay-blind');
        const intra = isIntradayTf(state.tf);
        ctx.fillStyle = light ? '#475569' : '#94a3b8';
        ctx.font = '10px Pretendard, sans-serif';
        const tickDiv = w > 720 ? 6 : 4;
        const step = Math.max(1, Math.floor(count / tickDiv));
        for (let i = start; i <= end; i += step) {
            const x = xOf(i);
            const lbl = isBlindNow ? `#${i + 1}` : fmtAxisDate(state.candles[i].time, intra);
            if (lbl && x < padL + plotW - 32) ctx.fillText(lbl, Math.max(padL, x - 18), h - 6);
        }

        // Crosshair line + tooltip
        const tipEl = cv.parentNode && cv.parentNode.querySelector('.cfs-osc-tip');
        if (hoverIdx >= start && hoverIdx <= end) {
            const hx = xOf(hoverIdx);
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, padT + plotH); ctx.stroke();
            ctx.restore();

            const parts = [isBlindNow ? `Bar #${hoverIdx + 1}` : fmtAxisDate(state.candles[hoverIdx].time, intra)];
            item.res.plots.slice(0, 6).forEach(pl => {
                const v = pl.values[hoverIdx];
                if (Number.isFinite(v)) {
                    const hy = yOf(v);
                    ctx.fillStyle = (pl.style === 'histogram' && v < 0) ? (pl.negColor || '#3b82f6') : pl.color;
                    ctx.beginPath(); ctx.arc(hx, hy, 3.2, 0, Math.PI * 2); ctx.fill();
                    parts.push(`${pl.displayName || pl.name} ${fmtNum(v)}`);
                }
            });
            if (tipEl) {
                tipEl.textContent = parts.join(' · ');
                tipEl.style.display = 'block';
            }
        } else if (tipEl) {
            tipEl.style.display = 'none';
        }
    }

    function drawSingleOscCanvas(cv, item, hoverIdx = -1) {
        const { start, end } = getOscSliceBounds();
        drawOscCanvasRange(cv, item, start, end, hoverIdx);
    }

    function openOscZoomModal(formula) {
        if (!formula || !state.candles.length) return;
        const res = state.results.get(formula.id);
        if (!res || !res.ok) return;
        closeActiveModal();
        const total = state.candles.length;
        const initSlice = getOscSliceBounds();
        let zStart = initSlice.start;
        let zEnd = initSlice.end;
        let zHover = -1;

        const overlay = document.createElement('div');
        overlay.className = 'cfs-modal-overlay';
        const isBlindOz = () => document.body.classList.contains('tv2-replay-blind');
        const getOzStockLabel = () => (isBlindOz() ? '🙈 자산 A (블라인드)' : (state.stock ? `${state.stock.name} (${state.stock.code})` : ''));
        const stockLabel = getOzStockLabel();
        const efZ = getEffectiveFormula(formula);
        const zTitle = resolveDynamicFormulaName(efZ, efZ.params);
        const legend = res.plots.map(p => `<span class="cfs-osc-z-leg">${lineStyleGlyph(p.style, p.color, p.style === 'histogram' ? (p.negColor || '#3b82f6') : '')}<span style="color:${esc(p.color)}; font-weight:700;">${esc(p.displayName || resolveDynamicPlotName(efZ, p, efZ.params))}</span></span>`).join(' ');
        overlay.innerHTML = `
            <div class="cfs-modal cfs-osc-zoom-modal" role="dialog" aria-modal="true" aria-label="오실레이터 확대 보기">
                <div class="cfs-modal-head">
                    <div>
                        <h3 id="cfs-oz-title" style="margin:0; font-size:15px;">🔍 ${esc(zTitle)} ${stockLabel ? `<span style="color:#94a3b8; font-weight:500; font-size:12px;">· ${esc(stockLabel)}</span>` : ''}</h3>
                        <div style="font-size:11px; color:#94a3b8; margin-top:3px;">마우스 휠로 확대/축소 · 좌우 드래그로 과거 이동 · 마우스 오버로 전 라인 정확한 날짜·수치 확인</div>
                    </div>
                    <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                        <button type="button" class="cfs-mini-btn" id="cfs-oz-in" data-cfs-tip="확대|표시 구간을 좁혀 최근 흐름을 더 자세히 봅니다">➕ 확대</button>
                        <button type="button" class="cfs-mini-btn" id="cfs-oz-out" data-cfs-tip="축소|표시 구간을 넓혀 더 긴 흐름을 봅니다">➖ 축소</button>
                        <button type="button" class="cfs-mini-btn" id="cfs-oz-all" data-cfs-tip="전체 기간 보기|로드된 전체 ${total}봉 데이터를 한 화면에 봅니다">🗺️ 전체(${total}봉)</button>
                        <button type="button" class="cfs-mini-btn primary" id="cfs-oz-cfg" data-cfs-cfg="${esc(formula.id)}" data-cfs-tip="변수 · 색상 · 선 스타일 설정|색상·선 굵기·점선/실선 형태와 숫자 변수를 조절합니다">⚙ 설정</button>
                        <button type="button" class="cfs-chip-btn" id="cfs-oz-close" aria-label="닫기" style="font-size:16px;">✕</button>
                    </div>
                </div>
                <div class="cfs-osc-z-legend-bar">${legend}</div>
                <div class="cfs-osc-cv-wrap" style="padding:8px 12px 12px;">
                    <canvas class="cfs-osc-cv cfs-osc-zoom-cv" id="cfs-oz-canvas"></canvas>
                    <div class="cfs-osc-tip" id="cfs-oz-tip"></div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        state.activeModal = overlay;

        const cv = overlay.querySelector('#cfs-oz-canvas');
        const clampOzBounds = () => {
            const curTotal = Math.max(1, state.candles.length);
            if (zEnd >= curTotal) zEnd = curTotal - 1;
            if (zStart > zEnd) zStart = Math.max(0, zEnd - 19);
            if (zStart < 0) zStart = 0;
            if (zHover >= curTotal) zHover = -1;
            const allBtn = overlay.querySelector('#cfs-oz-all');
            if (allBtn) allBtn.textContent = `🗺️ 전체(${curTotal}봉)`;
            return curTotal;
        };
        const redraw = () => {
            clampOzBounds();
            const curF = (window.ChartFormulaVault && window.ChartFormulaVault.getById(formula.id)) || formula;
            const curEf = getEffectiveFormula(curF);
            const curRes = state.results.get(formula.id) || res;
            const tH = overlay.querySelector('#cfs-oz-title');
            const curStockLbl = getOzStockLabel();
            if (tH) tH.innerHTML = `🔍 ${esc(resolveDynamicFormulaName(curEf, curEf.params))} ${curStockLbl ? `<span style="color:#94a3b8; font-weight:500; font-size:12px;">· ${esc(curStockLbl)}</span>` : ''}`;
            const legBar = overlay.querySelector('.cfs-osc-z-legend-bar');
            if (legBar && curRes && Array.isArray(curRes.plots)) {
                legBar.innerHTML = curRes.plots.map(p => `<span class="cfs-osc-z-leg">${lineStyleGlyph(p.style, p.color, p.style === 'histogram' ? (p.negColor || '#3b82f6') : '')}<span style="color:${esc(p.color)}; font-weight:700;">${esc(p.displayName || resolveDynamicPlotName(curEf, p, curEf.params))}</span></span>`).join(' ');
            }
            drawOscCanvasRange(cv, { formula: curF, res: curRes }, zStart, zEnd, zHover);
        };
        const zoomBy = (factor) => {
            const curTotal = clampOzBounds();
            const len = Math.max(20, zEnd - zStart + 1);
            const nextLen = Math.max(20, Math.min(curTotal, Math.round(len * factor)));
            const center = zHover >= zStart && zHover <= zEnd ? zHover : Math.round((zStart + zEnd) / 2);
            zStart = Math.max(0, Math.min(curTotal - nextLen, Math.round(center - nextLen / 2)));
            zEnd = Math.min(curTotal - 1, zStart + nextLen - 1);
            redraw();
        };

        overlay.querySelector('#cfs-oz-in').addEventListener('click', () => zoomBy(0.7));
        overlay.querySelector('#cfs-oz-out').addEventListener('click', () => zoomBy(1.4));
        overlay.querySelector('#cfs-oz-all').addEventListener('click', () => { const curTotal = clampOzBounds(); zStart = 0; zEnd = Math.max(0, curTotal - 1); redraw(); });
        overlay.querySelector('#cfs-oz-cfg').addEventListener('click', (e) => {
            e.stopPropagation();
            const curF = (window.ChartFormulaVault && window.ChartFormulaVault.getById(formula.id)) || formula;
            openQuickParamPop(curF, e.currentTarget);
        });
        overlay.querySelector('#cfs-oz-close').addEventListener('click', closeActiveModal);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeActiveModal(); });

        cv.addEventListener('wheel', (e) => {
            e.preventDefault();
            zoomBy(e.deltaY > 0 ? 1.2 : 0.82);
        }, { passive: false });

        let dragging = false, dragX = 0, dragStart = 0, dragEnd = 0;
        cv.addEventListener('pointerdown', (e) => {
            dragging = true;
            dragX = e.clientX;
            dragStart = zStart;
            dragEnd = zEnd;
            try { cv.setPointerCapture(e.pointerId); } catch (err) {}
        });
        cv.addEventListener('pointermove', (e) => {
            const r = cv.getBoundingClientRect();
            const padL = 8, padR = 58;
            const plotW = Math.max(20, r.width - padL - padR);
            if (dragging) {
                const curTotal = clampOzBounds();
                const span = Math.max(1, dragEnd - dragStart + 1);
                const deltaBars = Math.round(((dragX - e.clientX) / plotW) * span);
                const nextS = Math.max(0, Math.min(Math.max(0, curTotal - span), dragStart + deltaBars));
                zStart = nextS;
                zEnd = Math.min(curTotal - 1, nextS + span - 1);
                redraw();
                return;
            }
            const relX = e.clientX - r.left - padL;
            if (relX < 0 || relX > plotW) { zHover = -1; redraw(); return; }
            const cnt = Math.max(1, zEnd - zStart + 1);
            zHover = Math.max(zStart, Math.min(zEnd, zStart + Math.floor((relX / plotW) * cnt)));
            redraw();
        });
        const stopDrag = () => { dragging = false; };
        cv.addEventListener('pointerup', stopDrag);
        cv.addEventListener('pointercancel', stopDrag);
        cv.addEventListener('mouseleave', () => { dragging = false; zHover = -1; redraw(); });

        const onRecomp = () => { if (overlay.isConnected) redraw(); else { window.removeEventListener('dajavata:formula-recomputed', onRecomp); window.removeEventListener('dajavata:blind-changed', onRecomp); } };
        window.addEventListener('dajavata:formula-recomputed', onRecomp);
        window.addEventListener('dajavata:blind-changed', onRecomp);
        requestAnimationFrame(redraw);
    }

    function findIndexByTime(timeVal) {
        if (timeVal == null || !state.candles.length) return -1;
        const norm = (t) => {
            if (typeof t === 'number' && Number.isFinite(t)) return t > 1e12 ? Math.floor(t / 1000) : Math.floor(t);
            if (t && typeof t === 'object' && t.year) {
                return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
            }
            return String(t || '').slice(0, 10);
        };
        const target = norm(timeVal);
        for (let i = state.candles.length - 1; i >= 0; i--) {
            if (norm(state.candles[i].time) === target) return i;
        }
        // [v236 C03] Causal <= fallback for higher-TF MTF / cross-market hover sync
        if (typeof target === 'number') {
            for (let i = state.candles.length - 1; i >= 0; i--) {
                const k = norm(state.candles[i].time);
                if (typeof k === 'number' && k <= target) return i;
            }
        } else if (typeof target === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(target)) {
            for (let i = state.candles.length - 1; i >= 0; i--) {
                const bt = state.candles[i].time;
                const bk = typeof bt === 'number'
                    ? new Date((bt > 1e12 ? bt : bt * 1000) + 9 * 3600 * 1000).toISOString().slice(0, 10)
                    : String(norm(bt)).slice(0, 10);
                if (bk && bk <= target) return i;
            }
        }
        return -1;
    }

    let _oscRedrawRaf = 0;
    function scheduleOscRedraw() {
        if (_oscRedrawRaf) return;
        _oscRedrawRaf = requestAnimationFrame(() => {
            _oscRedrawRaf = 0;
            redrawOscCanvasesOnly();
        });
    }

    function redrawOscCanvasesOnly() {
        const cards = getActiveOscCards();
        const hoverIdx = state.hoverTime != null ? findIndexByTime(state.hoverTime) : -1;
        cards.forEach(item => {
            const cv = document.querySelector(`canvas.cfs-osc-cv[data-cfs-osc="${CSS.escape(item.formula.id)}"]`);
            if (cv) drawSingleOscCanvas(cv, item, hoverIdx);
        });
    }

    function renderOscDrawer() {
        const V = window.ChartFormulaVault;
        const host = ensureOscHost();
        if (!host || !V) return;
        const cards = getActiveOscCards();
        if (!cards.length) {
            host.classList.remove('is-visible');
            host.innerHTML = '';
            return;
        }
        const ui = V.getUiPrefs();
        host.classList.add('is-visible');

        if (ui.oscHidden) {
            host.innerHTML = `
                <div class="cfs-osc-collapsed-bar">
                    <span>🧩 커스텀 수식 하단 오실레이터 (${cards.length}종 활성 · 숨김 상태)</span>
                    <button type="button" class="cfs-mini-btn primary" id="cfs-osc-reopen">▼ 다시 열기</button>
                </div>
            `;
            host.querySelector('#cfs-osc-reopen').addEventListener('click', () => {
                V.updateUiPrefs({ oscHidden: false });
                renderOscDrawer();
            });
            return;
        }

        const hCur = Math.max(100, Math.min(340, Number(ui.oscHeight) || 165));
        const ownerMode = isOwnerStudio();
        host.innerHTML = `
            <div class="cfs-osc-head">
                <div class="cfs-osc-title">📚 보조지표 하단 오실레이터 (${cards.length}종 활성)</div>
                <div class="cfs-osc-tools">
                    <button type="button" class="cfs-mini-btn ${ui.syncMainRange ? 'primary' : ''}" id="cfs-osc-sync" data-cfs-tip="차트기간 동기화|위 캔들 차트를 확대·이동할 때 하단 오실레이터 구간도 1:1로 맞춰 보여줍니다">🔗 차트기간 동기화</button>
                    <button type="button" class="cfs-mini-btn ${hCur <= 125 ? 'primary' : ''}" data-cfs-h="120" data-cfs-tip="작은 높이 (120px)|오실레이터 창 높이를 컴팩트하게 줄입니다">소</button>
                    <button type="button" class="cfs-mini-btn ${hCur > 125 && hCur <= 190 ? 'primary' : ''}" data-cfs-h="165" data-cfs-tip="기본 높이 (165px)|오실레이터 창 높이를 표준 크기로 맞춥니다">중</button>
                    <button type="button" class="cfs-mini-btn ${hCur > 190 ? 'primary' : ''}" data-cfs-h="240" data-cfs-tip="큰 높이 (240px)|오실레이터 창 높이를 넓게 키웁니다">대</button>
                    <button type="button" class="cfs-mini-btn" id="cfs-osc-hide" data-cfs-tip="하단 오실레이터 접기|지표를 끄지 않고 하단 창만 임시로 접어둡니다">×</button>
                </div>
            </div>
            <div class="cfs-osc-grid ${cards.length === 1 ? 'is-single' : ''}">
                ${cards.map(({ formula, res }) => {
                    const isExp = ui.expandedOscId === formula.id;
                    const efOsc = getEffectiveFormula(formula);
                    const oscTitle = resolveDynamicFormulaName(efOsc, efOsc.params);
                    const legend = res.plots.map(p => `<span class="cfs-osc-leg-item">${lineStyleGlyph(p.style, p.color, p.style === 'histogram' ? (p.negColor || '#3b82f6') : '')}<span style="color:${esc(p.color)}; font-weight:700;">${esc(p.displayName || resolveDynamicPlotName(efOsc, p, efOsc.params))}</span></span>`).join(' ');
                    return `
                        <div class="cfs-osc-card ${isExp ? 'is-expanded' : ''}">
                            <div class="cfs-osc-card-hdr">
                                <div class="cfs-osc-card-hdr-left"><strong>${esc(oscTitle)}</strong> <span class="cfs-osc-leg-wrap">${legend}</span></div>
                                <div style="display:flex; gap:5px; align-items:center; flex-shrink:0;">
                                    <button type="button" class="cfs-chip-btn" data-cfs-cfg="${esc(formula.id)}" data-cfs-tip="변수 · 색상 · 선 스타일 설정|기간 숫자, 양수/음수 막대 색상, 선 굵기와 점선/실선 형태를 바꿉니다">⚙</button>
                                    <button type="button" class="cfs-chip-btn" data-cfs-exp="${esc(formula.id)}" data-cfs-tip="전체 화면 크게 확대 보기|클릭하면 대형 팝업 창으로 확대되어 휠 줌·드래그·전 라인 정밀 수치를 확인할 수 있습니다">⤢</button>
                                    ${ownerMode ? `<button type="button" class="cfs-chip-btn" data-cfs-edit="${esc(formula.id)}" data-cfs-tip="수식 전체 편집 (오너 전용)|원본 수식 코드를 직접 편집합니다">✏️</button>` : ''}
                                </div>
                            </div>
                            <div class="cfs-osc-cv-wrap">
                                <canvas class="cfs-osc-cv" data-cfs-osc="${esc(formula.id)}" style="height:${hCur}px;"></canvas>
                                <div class="cfs-osc-tip"></div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="cfs-osc-resizer" id="cfs-osc-resizer" data-cfs-tip="높이 자유 조절|위아래로 드래그해 하단 오실레이터 창 높이를 조절합니다"><span></span></div>
        `;

        host.querySelector('#cfs-osc-sync').addEventListener('click', () => {
            V.updateUiPrefs({ syncMainRange: !V.getUiPrefs().syncMainRange });
            renderOscDrawer();
        });
        host.querySelector('#cfs-osc-hide').addEventListener('click', () => {
            V.updateUiPrefs({ oscHidden: true });
            renderOscDrawer();
        });
        host.querySelectorAll('[data-cfs-h]').forEach(b => {
            b.addEventListener('click', () => {
                V.updateUiPrefs({ oscHeight: Number(b.getAttribute('data-cfs-h')) || 165 });
                renderOscDrawer();
            });
        });
        host.querySelectorAll('[data-cfs-cfg]').forEach(b => {
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                const f = V.getById(b.getAttribute('data-cfs-cfg'));
                if (f) openQuickParamPop(f, b);
            });
        });
        host.querySelectorAll('[data-cfs-exp]').forEach(b => {
            b.addEventListener('click', () => {
                const f = V.getById(b.getAttribute('data-cfs-exp'));
                if (f) openOscZoomModal(f);
            });
        });
        host.querySelectorAll('[data-cfs-edit]').forEach(b => {
            b.addEventListener('click', () => {
                const f = V.getById(b.getAttribute('data-cfs-edit'));
                if (f) openEditorModal(f);
            });
        });

        // Drag resizer (defer localStorage persistence until pointerup/pointercancel to avoid 60Hz writes)
        const resizer = host.querySelector('#cfs-osc-resizer');
        if (resizer) {
            resizer.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                const startY = e.clientY;
                const startH = V.getUiPrefs().oscHeight || 165;
                let latestH = startH;
                const onMove = (ev) => {
                    latestH = Math.max(100, Math.min(340, Math.round(startH + (ev.clientY - startY))));
                    host.querySelectorAll('canvas.cfs-osc-cv').forEach(cv => { cv.style.height = `${latestH}px`; });
                    redrawOscCanvasesOnly();
                };
                const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                    V.updateUiPrefs({ oscHeight: latestH });
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
            });
        }

        // Direct hover crosshair on custom oscillator canvases -> Bidirectional Sync across Main, V1, V2 & Legend (U-01)
        const broadcastOscHover = (bar) => {
            const tVal = bar ? bar.time : null;
            state.hoverTime = tVal;
            redrawOscCanvasesOnly();
            try { updateLegendLiveReadout(tVal); } catch (e) {}
            try { renderSignalHoverTip(tVal); } catch (e) {}
            try {
                window.dispatchEvent(new CustomEvent('dajavata:osc-hover-time', { detail: { time: tVal, price: bar ? bar.close : null, source: 'cfs' } }));
            } catch (e) {}
        };
        host.querySelectorAll('canvas.cfs-osc-cv').forEach(cv => {
            cv.addEventListener('mousemove', (e) => {
                const r = cv.getBoundingClientRect();
                const padL = 8, padR = 58;
                const plotW = Math.max(20, r.width - padL - padR);
                const relX = Math.max(0, Math.min(plotW - 0.001, e.clientX - r.left - padL));
                const { start, end } = getOscSliceBounds();
                const cnt = Math.max(1, end - start + 1);
                const idx = Math.max(start, Math.min(end, start + Math.floor((relX / plotW) * cnt)));
                const bar = state.candles[idx];
                if (bar) broadcastOscHover(bar);
            }, { passive: true });
            cv.addEventListener('mouseleave', () => {
                broadcastOscHover(null);
            });
        });

        requestAnimationFrame(redrawOscCanvasesOnly);
    }

    function renderSignalHoverTip(timeVal) {
        const box = document.getElementById('cs-chart-canvas-box');
        if (!box) return;
        let tip = document.getElementById('cfs-sig-hover-tip');
        // [v243 Z22] Suppress raw-price signal hover tooltip during dimensionless Ratio Mode (A/B)
        if (window.ChartWorkspacePro && typeof window.ChartWorkspacePro.isRatioMode === 'function' && window.ChartWorkspacePro.isRatioMode()) {
            if (tip) tip.style.display = 'none';
            return;
        }
        const V = window.ChartFormulaVault;
        if (timeVal == null || !V || !state.candles.length) {
            if (tip) tip.style.display = 'none';
            return;
        }
        const actives = V.getActiveFormulas().filter(f => !V.isHidden(f.id) && (f.kind === 'signal' || f.buySignalCode || f.sellSignalCode || f.buySignalIr || f.sellSignalIr));
        if (!actives.length) {
            if (tip) tip.style.display = 'none';
            return;
        }
        const targetKey = typeof timeVal === 'object' && timeVal.year
            ? `${timeVal.year}-${String(timeVal.month).padStart(2, '0')}-${String(timeVal.day).padStart(2, '0')}`
            : String(timeVal);
        let idx = -1;
        for (let i = state.candles.length - 1; i >= 0; i--) {
            const bt = state.candles[i].time;
            const bk = typeof bt === 'object' && bt.year
                ? `${bt.year}-${String(bt.month).padStart(2, '0')}-${String(bt.day).padStart(2, '0')}`
                : String(bt);
            if (bk === targetKey) { idx = i; break; }
        }
        if (idx < 0) {
            if (tip) tip.style.display = 'none';
            return;
        }
        const hits = [];
        actives.forEach(f => {
            const res = state.results.get(f.id);
            if (!res || !res.ok) return;
            if (res.kind === 'signal' && Array.isArray(res.indices) && res.indices.includes(idx)) {
                hits.push({ formula: f, res });
            } else if (res.kind === 'indicator' && f.showSignals !== false) {
                if (Array.isArray(res.buyIndices) && res.buyIndices.includes(idx)) {
                    hits.push({ formula: { ...f, name: `${f.name} · ${res.buyLabel || '매수'}` }, res: { side: 'buy', color: f.buyColor || '#10b981' } });
                }
                if (Array.isArray(res.sellIndices) && res.sellIndices.includes(idx)) {
                    hits.push({ formula: { ...f, name: `${f.name} · ${res.sellLabel || '매도'}` }, res: { side: 'sell', color: f.sellColor || '#ef4444' } });
                }
            }
        });
        if (!hits.length) {
            if (tip) tip.style.display = 'none';
            return;
        }
        if (!tip) {
            tip = document.createElement('div');
            tip.id = 'cfs-sig-hover-tip';
            tip.className = 'cfs-sig-hover-tip';
            box.appendChild(tip);
        }
        const bar = state.candles[idx];
        const isBlindSig = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
        const dateStr = isBlindSig ? `Bar #${idx + 1}` : fmtAxisDate(bar.time, isIntradayTf(state.tf));
        const fmtKrwSub = (v) => {
            const abs = Math.abs(v);
            if (abs > 0 && abs < 0.1) return `${v.toFixed(5)}원`;
            if (abs > 0 && abs < 10) return `${v.toFixed(4)}원`;
            if (abs > 0 && abs < 1000) return `${v.toFixed(2)}원`;
            return `${Math.round(v).toLocaleString()}원`;
        };
        const closeStr = Number.isFinite(bar.close)
            ? (state.isOverseas ? `$${Number(bar.close).toLocaleString(undefined, { maximumFractionDigits: Number(bar.close) < 1 ? 4 : 2 })}` : fmtKrwSub(Number(bar.close)))
            : '-';
        tip.style.display = 'block';
        tip.innerHTML = `
            <div class="cfs-sht-head">
                <span>🧩 포착 패턴 · 신호 (${hits.length}건)</span>
                <span class="cfs-sht-meta">${esc(dateStr)} · 종가 ${esc(closeStr)}</span>
            </div>
            ${hits.map(({ formula: f, res }) => `
                <div class="cfs-sht-row">
                    <span class="cfs-sht-badge" style="background:${esc(res.color)};">${res.side === 'sell' ? '▼ 매도' : '▲ 매수'}</span>
                    <div class="cfs-sht-body">
                        <div class="cfs-sht-name">${esc(f.name)}</div>
                        ${f.desc ? `<div class="cfs-sht-desc">${esc(f.desc)}</div>` : ''}
                    </div>
                </div>
            `).join('')}
        `;
    }

    function syncCrosshairTime(timeVal) {
        state.hoverTime = timeVal != null ? timeVal : null;
        renderSignalHoverTip(state.hoverTime);
        updateLegendLiveReadout(state.hoverTime);
        if (document.getElementById('cfs-osc-wrap')?.classList.contains('is-visible')) {
            redrawOscCanvasesOnly();
        }
    }

    function refreshTheme() {
        redrawOscCanvasesOnly();
        triggerMainRedraw();
    }

    // ------------------------------------------------------------------------
    // Unified Indicator & Formula Search Modal (TradingView-style)
    // ------------------------------------------------------------------------
    function closeActiveModal() {
        if (state.activeModal) {
            state.activeModal.remove();
            state.activeModal = null;
            if (state._modalOpener && typeof state._modalOpener.focus === 'function' && document.body.contains(state._modalOpener)) {
                try { state._modalOpener.focus(); } catch (e) {}
            }
            state._modalOpener = null;
        }
    }

    async function openSearchModal(initialTab = 'all') {
        closeActiveModal();
        closeParamPop();
        state._modalOpener = document.activeElement;
        const V = window.ChartFormulaVault;
        if (!V) return;
        await V.init();
        await V.loadOfficialLibrary();

        const LIB_SUBCATS = [
            { id: 'all', label: '전체' },
            { id: 'indicator', label: '📊 기술적지표' },
            { id: 'barcolor', label: '🕯️ 캔들색칠' },
            { id: 'strategy', label: '⚔️ 전략신호' },
            { id: 'candle', label: '🕯️ 캔들패턴' },
            { id: 'signal', label: '🎯 지표신호' },
            { id: 'shading', label: '🎨 강세약세' }
        ];
        const getLibSubCat = (f) => {
            if (!f) return 'indicator';
            if (f.kind === 'indicator') return 'indicator';
            if (f.kind === 'barcolor') return 'barcolor';
            if (f.kind === 'shading') return 'shading';
            const tags = Array.isArray(f.tags) ? f.tags : [];
            if (tags.includes('전략신호')) return 'strategy';
            if (tags.includes('캔들패턴')) return 'candle';
            return 'signal';
        };
        let activeTab = (initialTab === 'custom') ? 'library' : (initialTab || 'all');
        let libSubCat = 'all';
        let query = '';

        const overlay = document.createElement('div');
        overlay.className = 'cfs-modal-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        const initBuiltinsCnt = getAllBuiltins().length;
        const ownerMode = isOwnerStudio();
        overlay.setAttribute('aria-labelledby', 'cfs-search-modal-title');
        overlay.innerHTML = `
            <div class="cfs-modal">
                <div class="cfs-modal-header">
                    <div class="cfs-modal-title" id="cfs-search-modal-title">
                        🔍 통합 보조지표 검색
                        <span class="cfs-modal-sub">내장 ${initBuiltinsCnt}대 지표 + 보조지표 도서관 원클릭 적용</span>
                    </div>
                    <div style="display:flex; gap:8px; align-items:center;">
                        ${ownerMode ? '<button type="button" class="cfs-btn primary" id="cfs-owner-search-create">+ 새 수식 만들기</button>' : ''}
                        <button type="button" class="cfs-modal-close" id="cfs-search-close" aria-label="닫기">✕</button>
                    </div>
                </div>
                <div class="cfs-search-top">
                    <input type="text" class="cfs-search-input" id="cfs-search-input" placeholder="지표명·설명·태그 검색 (예: RSI, MACD, 캔들색칠, VCP, 슈퍼트렌드, 샛별)..." autocomplete="off">
                </div>
                <div class="cfs-search-layout">
                    <div class="cfs-search-sidebar" id="cfs-search-tabs"></div>
                    <div class="cfs-search-list" id="cfs-search-list"></div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        state.activeModal = overlay;

        const searchInp = overlay.querySelector('#cfs-search-input');
        const tabsBox = overlay.querySelector('#cfs-search-tabs');
        const listBox = overlay.querySelector('#cfs-search-list');

        const renderTabsAndList = () => {
            const visibleLib = V.getLibrary().filter(f => f && f.kind !== 'function');
            const builtins = getAllBuiltins();
            const ownerCustomList = ownerMode ? V.getAll().filter(f => f && !String(f.id || '').startsWith('lib_')) : [];
            const validFavKeys = new Set([
                ...visibleLib.map(f => f.id),
                ...ownerCustomList.map(f => f.id),
                ...builtins.map(it => it.key)
            ]);
            const favList = typeof V.getFavorites === 'function' ? V.getFavorites() : (V.exportAllSync().favorites || []);
            const favCount = favList.filter(k => validFavKeys.has(k)).length;
            const tabs = [
                { id: 'all', label: '🌐 전체 통합', cnt: visibleLib.length + builtins.length + ownerCustomList.length },
                { id: 'fav', label: '⭐ 즐겨찾기', cnt: favCount },
                ...(ownerMode ? [{ id: 'owner_custom', label: '🔧 내 커스텀 수식', cnt: ownerCustomList.length }] : []),
                { id: 'library', label: '📚 보조지표 도서관', cnt: visibleLib.length },
                { id: 'builtin', label: `📊 내장 ${builtins.length}대 지표`, cnt: builtins.length }
            ];
            tabsBox.innerHTML = tabs.map(t => `
                <button type="button" class="cfs-tab-btn ${activeTab === t.id ? 'active' : ''}" data-cfs-tab="${t.id}">
                    <span>${t.label}</span><span class="cfs-tab-cnt">${t.cnt}</span>
                </button>
            `).join('');
            tabsBox.querySelectorAll('[data-cfs-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeTab = btn.getAttribute('data-cfs-tab');
                    renderTabsAndList();
                });
            });

            const q = query.trim().toLowerCase();
            const matchQ = (name, desc, tags) => {
                if (!q) return true;
                return `${name} ${desc} ${(tags || []).join(' ')}`.toLowerCase().includes(q);
            };

            const rows = [];
            const showOwnerCustom = ownerMode && (activeTab === 'all' || activeTab === 'owner_custom' || activeTab === 'fav');
            const showLib = activeTab === 'all' || activeTab === 'library' || activeTab === 'fav';
            const showBuiltin = activeTab === 'all' || activeTab === 'builtin' || activeTab === 'fav';

            if (showOwnerCustom && ownerCustomList.length) {
                ownerCustomList.forEach(f => {
                    if (activeTab === 'fav' && !V.isFavorite(f.id)) return;
                    if (!matchQ(f.name, f.desc, f.tags)) return;
                    const act = f.kind !== 'function' && V.isActive(f.id);
                    const fav = V.isFavorite(f.id);
                    const kindCls = f.kind === 'signal' ? 'is-sig' : (f.kind === 'shading' ? 'is-shade' : (f.kind === 'barcolor' ? 'is-bc' : (f.scale === 'osc' ? 'is-osc' : '')));
                    const kindLbl = f.kind === 'function' ? '일반함수' : (f.kind === 'barcolor' ? '캔들색칠' : (f.kind === 'signal' ? '신호검색' : (f.kind === 'shading' ? '강세약세' : (f.scale === 'osc' ? '하단 오실레이터' : '기술적지표'))));
                    rows.push(`
                        <div class="cfs-item-row ${act ? 'is-active' : ''}">
                            <div class="cfs-item-left">
                                <button type="button" class="cfs-star-btn ${fav ? 'is-fav' : ''}" data-fav-key="${esc(f.id)}" title="즐겨찾기">★</button>
                                <div class="cfs-item-info">
                                    <div class="cfs-item-name">
                                        <span>${esc(f.name)}</span>
                                        <span class="cfs-kind-badge ${kindCls}">${kindLbl}</span>
                                        <span class="cfs-kind-badge" style="color:#fbbf24;">오너 수식</span>
                                    </div>
                                    <div class="cfs-item-desc">${esc(f.desc || '')}</div>
                                </div>
                            </div>
                            <div class="cfs-item-actions" style="display:flex; gap:6px;">
                                <button type="button" class="cfs-btn" data-owner-edit-id="${esc(f.id)}">✏️ 편집</button>
                                ${f.kind !== 'function' ? `<button type="button" class="cfs-btn ${act ? 'active' : 'primary'}" data-toggle-lib="${esc(f.id)}">${act ? '✓ 활성' : '+ 적용'}</button>` : ''}
                            </div>
                        </div>
                    `);
                });
            }

            if (showLib) {
                if (activeTab === 'library') {
                    const subCounts = { all: visibleLib.length };
                    visibleLib.forEach(f => {
                        const sc = getLibSubCat(f);
                        subCounts[sc] = (subCounts[sc] || 0) + 1;
                    });
                    rows.push(`
                        <div class="cfs-lib-subbar" id="cfs-lib-subcats">
                            ${LIB_SUBCATS.map(sc => `
                                <button type="button" class="cfs-lib-pill ${libSubCat === sc.id ? 'active' : ''}" data-lib-sub="${sc.id}">${sc.label} (${subCounts[sc.id] || 0})</button>
                            `).join('')}
                        </div>
                    `);
                }
                visibleLib.forEach(f => {
                    if (activeTab === 'library' && libSubCat !== 'all' && getLibSubCat(f) !== libSubCat) return;
                    if (activeTab === 'fav' && !V.isFavorite(f.id)) return;
                    if (!matchQ(f.name, f.desc, f.tags)) return;
                    const act = V.isActive(f.id);
                    const fav = V.isFavorite(f.id);
                    const subCat = getLibSubCat(f);
                    const kindCls = f.kind === 'signal' ? 'is-sig' : (f.kind === 'shading' ? 'is-shade' : (f.kind === 'barcolor' ? 'is-bc' : (f.scale === 'osc' ? 'is-osc' : '')));
                    const kindLbl = subCat === 'strategy' ? '전략신호' : (subCat === 'candle' ? '캔들패턴' : (f.kind === 'barcolor' ? '캔들색칠' : (f.kind === 'signal' ? '지표신호' : (f.kind === 'shading' ? '강세약세' : (f.scale === 'osc' ? '하단 오실레이터' : '차트 오버레이')))));
                    rows.push(`
                        <div class="cfs-item-row ${act ? 'is-active' : ''}">
                            <div class="cfs-item-left">
                                <button type="button" class="cfs-star-btn ${fav ? 'is-fav' : ''}" data-fav-key="${esc(f.id)}" title="즐겨찾기">★</button>
                                <div class="cfs-item-info">
                                    <div class="cfs-item-name">
                                        <span>${esc(f.name)}</span>
                                        <span class="cfs-kind-badge ${kindCls}">${kindLbl}</span>
                                        ${(f.tags || []).slice(0, 3).map(t => `<span class="cfs-kind-badge">#${esc(t)}</span>`).join('')}
                                    </div>
                                    <div class="cfs-item-desc">${esc(f.desc || '')}</div>
                                </div>
                            </div>
                            <div class="cfs-item-actions">
                                <button type="button" class="cfs-btn ${act ? 'active' : 'primary'}" data-toggle-lib="${esc(f.id)}">${act ? '✓ 활성' : '+ 적용'}</button>
                            </div>
                        </div>
                    `);
                });
            }

            if (showBuiltin) {
                builtins.forEach(it => {
                    if (activeTab === 'fav' && !V.isFavorite(it.key)) return;
                    if (!matchQ(it.name, it.desc, [it.cat])) return;
                    const act = isBuiltinActive(it);
                    const fav = V.isFavorite(it.key);
                    rows.push(`
                        <div class="cfs-item-row ${act ? 'is-active' : ''}">
                            <div class="cfs-item-left">
                                <button type="button" class="cfs-star-btn ${fav ? 'is-fav' : ''}" data-fav-key="${esc(it.key)}" title="즐겨찾기">★</button>
                                <div class="cfs-item-info">
                                    <div class="cfs-item-name">
                                        <span>${esc(it.name)}</span>
                                        <span class="cfs-kind-badge ${it.isV2 ? 'is-v2' : ''}">${esc(it.cat)}</span>
                                    </div>
                                    <div class="cfs-item-desc">${esc(it.desc)}</div>
                                </div>
                            </div>
                            <div class="cfs-item-actions">
                                <button type="button" class="cfs-btn ${act ? 'active' : ''}" data-toggle-builtin="${esc(it.key)}">${act ? '✓ ON' : 'OFF'}</button>
                            </div>
                        </div>
                    `);
                });
            }

            listBox.innerHTML = rows.length ? rows.join('') : `
                <div style="text-align:center; padding:44px 16px; color:#94a3b8; font-size:13px;">
                    ${activeTab === 'fav' ? '별표(★)로 즐겨찾기한 보조지표가 아직 없습니다.' : '검색 조건과 일치하는 보조지표가 없습니다.'}
                </div>
            `;

            // Bind list actions (read-only apply/remove + favorites)
            listBox.querySelectorAll('[data-lib-sub]').forEach(btn => {
                btn.addEventListener('click', () => {
                    libSubCat = btn.getAttribute('data-lib-sub') || 'all';
                    renderTabsAndList();
                });
            });
            listBox.querySelectorAll('[data-fav-key]').forEach(btn => {
                btn.addEventListener('click', () => {
                    V.toggleFavorite(btn.getAttribute('data-fav-key'));
                    renderTabsAndList();
                });
            });
            listBox.querySelectorAll('[data-owner-edit-id]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const f = V.getById(btn.getAttribute('data-owner-edit-id'));
                    if (f) openEditorModal(f);
                });
            });
            listBox.querySelectorAll('[data-toggle-lib]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-toggle-lib');
                    if (V.isActive(id)) {
                        V.setActive(id, false);
                    } else {
                        if (!V.getById(id)) V.installFromLibrary(id, false);
                        const res = V.setActive(id, true);
                        if (!res.ok) alert(res.error);
                    }
                    recomputeAllActive();
                    renderTabsAndList();
                });
            });
            listBox.querySelectorAll('[data-toggle-builtin]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const key = btn.getAttribute('data-toggle-builtin');
                    const target = getAllBuiltins().find(x => x.key === key);
                    if (target) {
                        toggleBuiltin(target);
                        setTimeout(renderTabsAndList, 60);
                    }
                });
            });
        };

        searchInp.addEventListener('input', (e) => {
            query = e.target.value || '';
            renderTabsAndList();
        });
        overlay.querySelector('#cfs-owner-search-create')?.addEventListener('click', () => {
            openEditorModal(null);
        });
        overlay.querySelector('#cfs-search-close').addEventListener('click', closeActiveModal);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeActiveModal(); });

        renderTabsAndList();
        setTimeout(() => searchInp.focus(), 40);
    }

    // ------------------------------------------------------------------------
    // Kiwoom HTS-Style Formula Manager Editor Modal
    // ------------------------------------------------------------------------
    const MAX_PLOTS = 20;
    const MAX_BARCOLOR_RULES = 10;
    const PLOT_PALETTE = ['#38bdf8', '#f59e0b', '#a78bfa', '#10b981', '#f43f5e', '#22d3ee', '#fb923c', '#e879f9', '#4ade80', '#fb7185', '#60a5fa', '#facc15'];
    const BARCOLOR_PALETTE = ['#10b981', '#86efac', '#e11d48', '#fbbf24', '#38bdf8', '#a78bfa', '#fb923c', '#22d3ee', '#e879f9', '#94a3b8'];

    function createEmptyDraft(kind = 'indicator') {
        const defCols = PLOT_PALETTE.slice(0, 5);
        return {
            id: window.ChartFormulaVault ? window.ChartFormulaVault.genId('cf') : `cf_${Date.now()}`,
            name: '',
            kind,
            scale: 'price',
            desc: '',
            tags: [],
            params: { Period: 20 },
            baselines: [{ value: 0, color: '#64748b', dashed: true }],
            plots: defCols.map((c, i) => ({
                name: `수식 ${i + 1}`,
                code: i === 0 ? 'eavg(C, Period)' : '',
                style: 'line',
                color: c,
                width: 1.6,
                enabled: true
            })),
            rules: [
                { name: '조건 1 (상승 가속)', code: 'O1 = macd(12, 26) - signal(12, 26, 9);\nO1 > 0 and O1 >= O1(1)', color: '#10b981', enabled: true },
                { name: '조건 2 (상승 둔화)', code: 'O1 = macd(12, 26) - signal(12, 26, 9);\nO1 > 0 and O1 < O1(1)', color: '#86efac', enabled: true },
                { name: '조건 3 (하락 가속)', code: 'O1 = macd(12, 26) - signal(12, 26, 9);\nO1 <= 0 and O1 <= O1(1)', color: '#e11d48', enabled: true },
                { name: '조건 4 (하락 둔화)', code: 'O1 = macd(12, 26) - signal(12, 26, 9);\nO1 <= 0 and O1 > O1(1)', color: '#fbbf24', enabled: true }
            ],
            code: 'crossup(C, ma(C, Period))',
            side: 'buy',
            shape: 'arrow',
            color: '#10b981',
            bullCode: 'eavg(C, 10) > eavg(C, 30)',
            bearCode: 'eavg(C, 10) < eavg(C, 30)',
            bullColor: '#38bdf8',
            bearColor: '#f472b6',
            alpha: kind === 'barcolor' ? 0.9 : 0.14,
            argNames: ['Period'],
            fill: { enabled: false, plotA: 0, plotB: 1, upColor: 'rgba(16,185,129,0.16)', downColor: 'rgba(244,63,94,0.16)' },
            history: []
        };
    }

    function openEditorModal(existingFormula, onSavedCb) {
        if (!isOwnerStudio()) {
            showOwnerToast('🔒 관리자 인증 후에만 수식 편집기를 열 수 있습니다.');
            return;
        }
        closeActiveModal();
        closeParamPop();
        state._modalOpener = document.activeElement;
        const V = window.ChartFormulaVault;
        const E = window.ChartFormulaEngine;
        if (!V || !E) return;

        const isEdit = !!(existingFormula && existingFormula.id);
        const draft = isEdit
            ? JSON.parse(JSON.stringify(existingFormula))
            : createEmptyDraft('indicator');
        let activePlotIdx = 0;
        let activeRuleIdx = 0;
        const ensureIndicatorPlots = () => {
            if (!Array.isArray(draft.plots) || !draft.plots.length) {
                draft.plots = [{ name: '수식 1', code: '', style: 'line', color: PLOT_PALETTE[0], width: 1.6, enabled: true }];
            }
            if (draft.plots.length > MAX_PLOTS) draft.plots = draft.plots.slice(0, MAX_PLOTS);
            activePlotIdx = Math.max(0, Math.min(activePlotIdx, draft.plots.length - 1));
        };
        const ensureBarcolorRules = () => {
            if (!Array.isArray(draft.rules) || !draft.rules.length) {
                draft.rules = createEmptyDraft('barcolor').rules;
            }
            if (draft.rules.length > MAX_BARCOLOR_RULES) draft.rules = draft.rules.slice(0, MAX_BARCOLOR_RULES);
            activeRuleIdx = Math.max(0, Math.min(activeRuleIdx, draft.rules.length - 1));
            if (!Number.isFinite(Number(draft.alpha)) || Number(draft.alpha) < 0.2) draft.alpha = 0.9;
        };
        if (draft.kind === 'indicator') ensureIndicatorPlots();
        if (draft.kind === 'barcolor') ensureBarcolorRules();

        const overlay = document.createElement('div');
        overlay.className = 'cfs-modal-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'cfs-ed-modal-title');
        overlay.innerHTML = `
            <div class="cfs-modal cfs-editor-modal">
                <div class="cfs-modal-header">
                    <div class="cfs-modal-title" id="cfs-ed-modal-title">
                        📐 다자바타 수식관리자
                        <span class="cfs-modal-sub">${isEdit ? '기존 수식 편집 (저장 시 이전 버전 자동 스냅샷)' : '새 커스텀 지표 · 신호검색 작성 (키움 영웅문 + Pine 핵심 함수 호환)'}</span>
                    </div>
                    <div style="display:flex; gap:8px; align-items:center;">
                        <button type="button" class="cfs-btn" id="cfs-ed-pine-conv" title="트레이딩뷰 Pine Script v5 여러 줄 코드를 다자바타 수식·변수로 자동 변환">🔄 Pine 코드 변환</button>
                        <button type="button" class="cfs-btn" id="cfs-ed-back">← 검색 목록</button>
                        <button type="button" class="cfs-modal-close" id="cfs-ed-close" aria-label="닫기">✕</button>
                    </div>
                </div>
                <div class="cfs-pine-drawer" id="cfs-pine-drawer" style="display:none;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                        <strong style="font-size:12px;">🔄 트레이딩뷰 Pine Script v5 코드 붙여넣기 (여러 줄 지원 · input / ta.* / plot)</strong>
                        <div style="display:flex; gap:6px;">
                            <button type="button" class="cfs-btn primary" id="cfs-pine-run">⚡ 변환 적용</button>
                            <button type="button" class="cfs-btn" id="cfs-pine-cancel">닫기</button>
                        </div>
                    </div>
                    <textarea class="cfs-code-area" id="cfs-pine-input" style="min-height:92px;" spellcheck="false" placeholder="len = input.int(20)&#10;e = ta.ema(close, len)&#10;plot(e, title=&quot;EMA 20&quot;)"></textarea>
                </div>
                <div class="cfs-editor-body">
                    <div class="cfs-editor-main" id="cfs-ed-main"></div>
                    <div class="cfs-editor-side">
                        <div class="cfs-hint-cyan" style="font-size:12.5px; font-weight:800;">📖 함수 설명 (클릭 시 삽입)</div>
                        <input type="text" class="cfs-search-input" id="cfs-doc-filter" placeholder="함수 검색 (eavg, rsi, crossup...)" style="padding:6px 9px; font-size:12px;">
                        <div id="cfs-doc-list" style="display:flex; flex-direction:column; gap:6px;"></div>
                    </div>
                </div>
                <div class="cfs-modal-footer">
                    <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
                        <button type="button" class="cfs-btn" id="cfs-ed-validate">✓ 수식검증</button>
                        <button type="button" class="cfs-btn" id="cfs-ed-lookahead-check" title="현재 차트 전체 vs 마지막 3봉 제외 표본을 비교해 과거 신호 변동(미래참조) 여부를 자가진단합니다">🔬 미래참조 검증</button>
                        ${(draft.history && draft.history.length) ? `
                            <select id="cfs-ed-history" class="cfs-btn" style="padding:5px 8px;">
                                <option value="">🕒 이전 버전 복원 (${draft.history.length})</option>
                                ${draft.history.map((h, idx) => `<option value="${idx}">${esc(String(h.savedAt || '').slice(0, 19).replace('T', ' '))}</option>`).join('')}
                            </select>
                        ` : ''}
                    </div>
                    <div style="display:flex; gap:8px;">
                        <button type="button" class="cfs-btn" id="cfs-ed-save-only">💾 저장만</button>
                        <button type="button" class="cfs-btn primary" id="cfs-ed-save-apply">⚡ 저장 및 차트 적용</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        state.activeModal = overlay;

        const mainBox = overlay.querySelector('#cfs-ed-main');
        const docList = overlay.querySelector('#cfs-doc-list');
        const docFilter = overlay.querySelector('#cfs-doc-filter');

        const syncDraftFromDom = () => {
            const nm = mainBox.querySelector('#cfs-f-name');
            const kd = mainBox.querySelector('#cfs-f-kind');
            const ds = mainBox.querySelector('#cfs-f-desc');
            if (nm) draft.name = nm.value.trim();
            if (kd) draft.kind = kd.value;
            if (ds) draft.desc = ds.value.trim();

            // Params
            const nextParams = {};
            mainBox.querySelectorAll('tr[data-param-row]').forEach(tr => {
                const k = tr.querySelector('.cfs-pk')?.value.trim();
                const v = Number(tr.querySelector('.cfs-pv')?.value);
                if (k && Number.isFinite(v)) nextParams[k] = v;
            });
            draft.params = nextParams;

            if (draft.kind === 'indicator') {
                const sc = mainBox.querySelector('#cfs-f-scale');
                if (sc) draft.scale = sc.value;
                const p = draft.plots[activePlotIdx];
                if (p) {
                    const pn = mainBox.querySelector('#cfs-p-name');
                    const pc = mainBox.querySelector('#cfs-p-code');
                    const ps = mainBox.querySelector('#cfs-p-style');
                    const pcol = mainBox.querySelector('#cfs-p-color');
                    const pw = mainBox.querySelector('#cfs-p-width');
                    const pen = mainBox.querySelector('#cfs-p-enabled');
                    if (pn) p.name = pn.value.trim() || `수식 ${activePlotIdx + 1}`;
                    if (pc) p.code = pc.value;
                    if (ps) p.style = ps.value;
                    if (pcol) p.color = pcol.value;
                    if (pw) p.width = Number(pw.value) || 1.6;
                    if (pen) p.enabled = pen.checked;
                }
                const blInp = mainBox.querySelector('#cfs-f-baselines');
                if (blInp) {
                    draft.baselines = blInp.value.split(',')
                        .map(x => Number(x.trim()))
                        .filter(v => Number.isFinite(v))
                        .map(v => ({ value: v, color: '#64748b', dashed: true }));
                }
                const fillEn = mainBox.querySelector('#cfs-fill-enabled');
                if (fillEn) {
                    draft.fill = {
                        enabled: !!fillEn.checked,
                        plotA: Number(mainBox.querySelector('#cfs-fill-a')?.value || 0),
                        plotB: Number(mainBox.querySelector('#cfs-fill-b')?.value || 1),
                        upColor: mainBox.querySelector('#cfs-fill-up')?.value || 'rgba(16,185,129,0.16)',
                        downColor: mainBox.querySelector('#cfs-fill-down')?.value || 'rgba(244,63,94,0.16)'
                    };
                }
            } else if (draft.kind === 'signal') {
                const scode = mainBox.querySelector('#cfs-s-code');
                const sside = mainBox.querySelector('#cfs-s-side');
                const sshape = mainBox.querySelector('#cfs-s-shape');
                const scol = mainBox.querySelector('#cfs-s-color');
                if (scode) draft.code = scode.value;
                if (sside) draft.side = sside.value;
                if (sshape) draft.shape = sshape.value;
                if (scol) draft.color = scol.value;
            } else if (draft.kind === 'shading') {
                const bc = mainBox.querySelector('#cfs-sh-bull');
                const rc = mainBox.querySelector('#cfs-sh-bear');
                const bcol = mainBox.querySelector('#cfs-sh-bcol');
                const rcol = mainBox.querySelector('#cfs-sh-rcol');
                const alp = mainBox.querySelector('#cfs-sh-alpha');
                if (bc) draft.bullCode = bc.value;
                if (rc) draft.bearCode = rc.value;
                if (bcol) draft.bullColor = bcol.value;
                if (rcol) draft.bearColor = rcol.value;
                if (alp) draft.alpha = Number(alp.value) || 0.14;
            } else if (draft.kind === 'barcolor') {
                const rl = draft.rules && draft.rules[activeRuleIdx];
                if (rl) {
                    const rn = mainBox.querySelector('#cfs-bc-name');
                    const rc = mainBox.querySelector('#cfs-bc-code');
                    const rcol = mainBox.querySelector('#cfs-bc-color');
                    const ren = mainBox.querySelector('#cfs-bc-enabled');
                    const rtip = mainBox.querySelector('#cfs-bc-tip');
                    if (rn) rl.name = rn.value.trim() || `조건 ${activeRuleIdx + 1}`;
                    if (rc) rl.code = rc.value;
                    if (rcol) rl.color = rcol.value;
                    if (ren) rl.enabled = ren.checked;
                    if (rtip) rl.tip = rtip.value.trim();
                }
                const alp = mainBox.querySelector('#cfs-bc-alpha');
                if (alp) draft.alpha = Math.max(0.2, Math.min(1.0, Number(alp.value) || 0.9));
            } else if (draft.kind === 'function') {
                const argsInp = mainBox.querySelector('#cfs-fn-args');
                const fnCode = mainBox.querySelector('#cfs-fn-code');
                if (argsInp) draft.argNames = argsInp.value.split(',').map(x => x.trim()).filter(Boolean);
                if (fnCode) draft.code = fnCode.value;
            }
        };

        const renderMain = () => {
            if (draft.kind === 'indicator') ensureIndicatorPlots();
            if (draft.kind === 'barcolor') ensureBarcolorRules();
            const pEntries = Object.entries(draft.params || {});
            const curPlot = draft.plots && draft.plots[activePlotIdx];
            const curRule = draft.rules && draft.rules[activeRuleIdx];
            const blText = (draft.baselines || []).map(b => b.value).join(', ');
            const plotCount = Array.isArray(draft.plots) ? draft.plots.length : 0;
            const ruleCount = Array.isArray(draft.rules) ? draft.rules.length : 0;

            mainBox.innerHTML = `
                <div class="cfs-form-row">
                    <div class="cfs-field" style="grid-column: span 2;">
                        <label>지표 / 신호명 *</label>
                        <input type="text" id="cfs-f-name" value="${esc(draft.name)}" placeholder="예: RSI-MACD 커스텀1, MACD 오실레이터 캔들">
                    </div>
                    <div class="cfs-field">
                        <label>수식 종류</label>
                        <select id="cfs-f-kind">
                            <option value="indicator" ${draft.kind === 'indicator' ? 'selected' : ''}>📊 기술적지표 (수식 1~20)</option>
                            <option value="barcolor" ${draft.kind === 'barcolor' ? 'selected' : ''}>🕯️ 캔들 색칠 (조건별 몸통 색상)</option>
                            <option value="signal" ${draft.kind === 'signal' ? 'selected' : ''}>🎯 신호검색 (화살표·마커)</option>
                            <option value="shading" ${draft.kind === 'shading' ? 'selected' : ''}>🎨 강세약세 (배경 세로 음영)</option>
                            <option value="function" ${draft.kind === 'function' ? 'selected' : ''}>⚙️ 일반함수 (재사용 사용자 함수)</option>
                        </select>
                    </div>
                    ${draft.kind === 'indicator' ? `
                        <div class="cfs-field">
                            <label>스케일 (출력 위치)</label>
                            <select id="cfs-f-scale">
                                <option value="price" ${draft.scale !== 'osc' ? 'selected' : ''}>가격 (본차트 오버레이)</option>
                                <option value="osc" ${draft.scale === 'osc' ? 'selected' : ''}>화면 (하단 오실레이터)</option>
                            </select>
                        </div>
                    ` : ''}
                </div>

                ${draft.kind === 'indicator' ? `
                    <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                            <div class="cfs-plot-tabs">
                                ${draft.plots.map((pl, idx) => `
                                    <button type="button" class="cfs-plot-tab ${idx === activePlotIdx ? 'active' : ''} ${String(pl.code || '').trim() ? 'has-code' : ''}" data-plot-tab="${idx}">수식 ${idx + 1}</button>
                                `).join('')}
                                <button type="button" class="cfs-plot-tab cfs-plot-add-btn" id="cfs-add-plot" ${plotCount >= MAX_PLOTS ? 'disabled title="수식은 최대 20개까지 추가할 수 있습니다"' : 'title="새 수식 탭 추가 (최대 20개)"'}>+ 수식 추가 (${plotCount}/${MAX_PLOTS})</button>
                            </div>
                            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                                <label style="font-size:11.5px; display:flex; align-items:center; gap:5px; cursor:pointer;">
                                    <input type="checkbox" id="cfs-p-enabled" ${curPlot.enabled !== false ? 'checked' : ''}> 이 수식 표시
                                </label>
                                ${plotCount > 1 ? `<button type="button" class="cfs-mini-btn cfs-plot-del-btn" id="cfs-del-plot" title="현재 선택된 수식 ${activePlotIdx + 1} 삭제">🗑 삭제</button>` : ''}
                            </div>
                        </div>
                        <div class="cfs-form-row" style="margin-bottom:8px;">
                            <div class="cfs-field"><label>수식 이름</label><input type="text" id="cfs-p-name" value="${esc(curPlot.name)}"></div>
                            <div class="cfs-field">
                                <label>라인 형태</label>
                                <select id="cfs-p-style">
                                    <option value="line" ${curPlot.style === 'line' ? 'selected' : ''}>실선 (Line)</option>
                                    <option value="dashed" ${curPlot.style === 'dashed' ? 'selected' : ''}>점선 (Dashed)</option>
                                    <option value="histogram" ${curPlot.style === 'histogram' ? 'selected' : ''}>막대 (Histogram)</option>
                                </select>
                            </div>
                            <div class="cfs-field"><label>색상</label><input type="color" id="cfs-p-color" value="${esc(curPlot.color || '#38bdf8')}" style="height:33px; width:100%; border-radius:6px; cursor:pointer;"></div>
                            <div class="cfs-field"><label>굵기</label><input type="number" id="cfs-p-width" min="1" max="4" step="0.2" value="${esc(curPlot.width || 1.6)}"></div>
                        </div>
                        <textarea class="cfs-code-area" id="cfs-p-code" spellcheck="false" placeholder="예:&#10;R = rsi(RSI_Period);&#10;M = eavg(R, Short_Period) - eavg(R, Long_Period);&#10;M">${esc(curPlot.code || '')}</textarea>
                    </div>
                    ${draft.scale === 'osc' ? `
                        <div class="cfs-field">
                            <label>기준선 설정 (쉼표로 구분 · 예: 0 또는 30, 50, 70)</label>
                            <input type="text" id="cfs-f-baselines" value="${esc(blText)}" placeholder="0, 30, 70">
                        </div>
                    ` : ''}
                    <div class="cfs-fill-box">
                        <label style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:700; cursor:pointer; margin-bottom:${(draft.fill && draft.fill.enabled) ? '8px' : '0'};">
                            <input type="checkbox" id="cfs-fill-enabled" ${(draft.fill && draft.fill.enabled) ? 'checked' : ''}> ☁️ 수식 간 구름대 채우기 (두 수식 사이 2색 영역)
                        </label>
                        <div class="cfs-form-row" style="${(draft.fill && draft.fill.enabled) ? '' : 'display:none;'}">
                            <div class="cfs-field">
                                <label>수식 A</label>
                                <select id="cfs-fill-a">${draft.plots.map((pl, i) => `<option value="${i}" ${Number(draft.fill?.plotA || 0) === i ? 'selected' : ''}>수식 ${i + 1}${pl.name && pl.name !== `수식 ${i + 1}` ? ` (${esc(pl.name)})` : ''}</option>`).join('')}</select>
                            </div>
                            <div class="cfs-field">
                                <label>수식 B</label>
                                <select id="cfs-fill-b">${draft.plots.map((pl, i) => `<option value="${i}" ${Number(draft.fill?.plotB ?? Math.min(1, plotCount - 1)) === i ? 'selected' : ''}>수식 ${i + 1}${pl.name && pl.name !== `수식 ${i + 1}` ? ` (${esc(pl.name)})` : ''}</option>`).join('')}</select>
                            </div>
                            <div class="cfs-field"><label>A≥B 상승 구름색 (CSS)</label><input type="text" id="cfs-fill-up" value="${esc(draft.fill?.upColor || 'rgba(16,185,129,0.16)')}"></div>
                            <div class="cfs-field"><label>A&lt;B 하락 구름색 (CSS)</label><input type="text" id="cfs-fill-down" value="${esc(draft.fill?.downColor || 'rgba(244,63,94,0.16)')}"></div>
                        </div>
                    </div>
                ` : draft.kind === 'signal' ? `
                    <div class="cfs-form-row">
                        <div class="cfs-field">
                            <label>표시 위치</label>
                            <select id="cfs-s-side">
                                <option value="buy" ${draft.side !== 'sell' ? 'selected' : ''}>매수 (캔들 하단)</option>
                                <option value="sell" ${draft.side === 'sell' ? 'selected' : ''}>매도 (캔들 상단)</option>
                            </select>
                        </div>
                        <div class="cfs-field">
                            <label>마커 모양</label>
                            <select id="cfs-s-shape">
                                <option value="arrow" ${draft.shape === 'arrow' ? 'selected' : ''}>화살표 (↑/↓)</option>
                                <option value="diamond" ${draft.shape === 'diamond' ? 'selected' : ''}>다이아몬드 (◆)</option>
                                <option value="circle" ${draft.shape === 'circle' ? 'selected' : ''}>원형 (●)</option>
                                <option value="triangle" ${draft.shape === 'triangle' ? 'selected' : ''}>삼각형 (▲/▼)</option>
                            </select>
                        </div>
                        <div class="cfs-field"><label>마커 색상</label><input type="color" id="cfs-s-color" value="${esc(draft.color || '#10b981')}" style="height:33px; width:100%; border-radius:6px; cursor:pointer;"></div>
                    </div>
                    <div>
                        <label style="display:block; font-size:11.5px; font-weight:700; color:#94a3b8; margin-bottom:4px;">신호 조건 수식 (참일 때 마커 표시)</label>
                        <textarea class="cfs-code-area" id="cfs-s-code" spellcheck="false" placeholder="예:&#10;R = rsi(RSI_Period);&#10;crossup(R, 50) and C > ma(C, 20)">${esc(draft.code || '')}</textarea>
                    </div>
                ` : draft.kind === 'shading' ? `
                    <div class="cfs-form-row">
                        <div class="cfs-field"><label>강세 배경색</label><input type="color" id="cfs-sh-bcol" value="${esc(draft.bullColor || '#38bdf8')}" style="height:33px; width:100%; border-radius:6px; cursor:pointer;"></div>
                        <div class="cfs-field"><label>약세 배경색</label><input type="color" id="cfs-sh-rcol" value="${esc(draft.bearColor || '#f472b6')}" style="height:33px; width:100%; border-radius:6px; cursor:pointer;"></div>
                        <div class="cfs-field"><label>투명도 (0.04 ~ 0.40)</label><input type="number" id="cfs-sh-alpha" min="0.04" max="0.40" step="0.02" value="${esc(draft.alpha || 0.14)}"></div>
                    </div>
                    <div>
                        <label style="display:block; font-size:11.5px; font-weight:700; color:#7dd3fc; margin-bottom:4px;">강세 패턴 수식 (참인 봉에 강세 세로 음영)</label>
                        <textarea class="cfs-code-area" id="cfs-sh-bull" style="min-height:95px;" spellcheck="false" placeholder="예: eavg(C, 10) > eavg(C, 30) and C > eavg(C, 10)">${esc(draft.bullCode || '')}</textarea>
                    </div>
                    <div>
                        <label style="display:block; font-size:11.5px; font-weight:700; color:#f9a8d4; margin-bottom:4px;">약세 패턴 수식 (참인 봉에 약세 세로 음영)</label>
                        <textarea class="cfs-code-area" id="cfs-sh-bear" style="min-height:95px;" spellcheck="false" placeholder="예: eavg(C, 10) < eavg(C, 30) and C < eavg(C, 10)">${esc(draft.bearCode || '')}</textarea>
                    </div>
                ` : draft.kind === 'barcolor' ? `
                    <div>
                        <div style="font-size:11.5px; color:#7dd3fc; margin-bottom:6px;">💡 조건 1부터 순서대로 평가해 먼저 참이 된 색상으로 캔들 몸통을 채웁니다 (활성화 시 기본 캔들은 자동으로 속빈 모드로 전환되며 양봉/음봉 테두리·꼬리는 유지됩니다).</div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                            <div class="cfs-plot-tabs">
                                ${draft.rules.map((rl, idx) => `
                                    <button type="button" class="cfs-plot-tab ${idx === activeRuleIdx ? 'active' : ''} ${String(rl.code || '').trim() ? 'has-code' : ''}" data-rule-tab="${idx}">
                                        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${esc(rl.color || '#10b981')};margin-right:4px;vertical-align:middle;"></span>조건 ${idx + 1}
                                    </button>
                                `).join('')}
                                <button type="button" class="cfs-plot-tab cfs-plot-add-btn" id="cfs-add-rule" ${ruleCount >= MAX_BARCOLOR_RULES ? 'disabled' : ''}>+ 조건 추가 (${ruleCount}/${MAX_BARCOLOR_RULES})</button>
                            </div>
                            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                                <label style="font-size:11.5px; display:flex; align-items:center; gap:5px; cursor:pointer;">
                                    <input type="checkbox" id="cfs-bc-enabled" ${curRule.enabled !== false ? 'checked' : ''}> 이 조건 사용
                                </label>
                                ${ruleCount > 1 ? `<button type="button" class="cfs-mini-btn cfs-plot-del-btn" id="cfs-del-rule">🗑 삭제</button>` : ''}
                            </div>
                        </div>
                        <div class="cfs-form-row" style="margin-bottom:8px;">
                            <div class="cfs-field" style="grid-column: span 2;"><label>조건 이름</label><input type="text" id="cfs-bc-name" value="${esc(curRule.name)}"></div>
                            <div class="cfs-field"><label>몸통 채우기 색상</label><input type="color" id="cfs-bc-color" value="${esc(curRule.color || '#10b981')}" style="height:33px; width:100%; border-radius:6px; cursor:pointer;"></div>
                            <div class="cfs-field"><label>투명도 (0.2 ~ 1.0)</label><input type="number" id="cfs-bc-alpha" min="0.2" max="1.0" step="0.05" value="${esc(draft.alpha || 0.9)}"></div>
                        </div>
                        <div class="cfs-field" style="margin-bottom:8px;">
                            <label>색상 의미 / 매매 해석 (상단 범례·가이드에 표시)</label>
                            <input type="text" id="cfs-bc-tip" value="${esc(curRule.tip || '')}" placeholder="예: 상승 추세 가속 + 거래량 폭발 — 돌파 추세 추종 구간">
                        </div>
                        <textarea class="cfs-code-area" id="cfs-bc-code" spellcheck="false" placeholder="예:&#10;O1 = macd(12, 26) - signal(12, 26, 9);&#10;O1 > 0 and O1 >= O1(1)">${esc(curRule.code || '')}</textarea>
                    </div>
                ` : `
                    <div class="cfs-field">
                        <label>매개변수 목록 (쉼표 구분 · 예: RSI_Period, Short_Period, Long_Period)</label>
                        <input type="text" id="cfs-fn-args" value="${esc((draft.argNames || []).join(', '))}" placeholder="RSI_Period, Short_Period, Long_Period">
                    </div>
                    <div>
                        <label style="display:block; font-size:11.5px; font-weight:700; color:#67e8f9; margin-bottom:4px;">일반함수 본문 (다른 지표·신호에서 ${esc(draft.name || '함수명')}(인자...)로 호출)</label>
                        <textarea class="cfs-code-area" id="cfs-fn-code" spellcheck="false" placeholder="예:&#10;R = rsi(RSI_Period);&#10;eavg(R, Short_Period) - eavg(R, Long_Period)">${esc(draft.code || '')}</textarea>
                    </div>
                    ${(() => {
                        const myLow = String(draft.name || '').trim().toLowerCase();
                        if (!myLow) return '';
                        const callers = V.getAll().filter(x => x.id !== draft.id).filter(x => {
                            return typeof E.extractReferencedFunctionsFromFormula === 'function'
                                ? E.extractReferencedFunctionsFromFormula(x).includes(myLow)
                                : false;
                        });
                        return callers.length ? `<div class="cfs-hint-cyan" style="font-size:11.5px;">🔗 이 함수를 호출 중인 수식 (${callers.length}): ${callers.map(c => esc(c.name)).join(', ')}</div>` : '';
                    })()}
                `}

                <div class="cfs-validate-box" id="cfs-validate-box"></div>

                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <strong style="font-size:12px;">지표조건설정 (변수 테이블)</strong>
                        <button type="button" class="cfs-mini-btn" id="cfs-add-param">+ 변수 추가</button>
                    </div>
                    <table class="cfs-param-table">
                        <thead><tr><th>변수명</th><th>기본값</th><th style="width:44px;">삭제</th></tr></thead>
                        <tbody id="cfs-param-tbody">
                            ${pEntries.map(([k, v]) => `
                                <tr data-param-row="1">
                                    <td><input type="text" class="cfs-pk" value="${esc(k)}"></td>
                                    <td><input type="number" step="any" class="cfs-pv" value="${esc(v)}"></td>
                                    <td><button type="button" class="cfs-chip-btn is-del cfs-del-param">✕</button></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>

                <div class="cfs-field">
                    <label>설명 / 매매 메모 (선택)</label>
                    <input type="text" id="cfs-f-desc" value="${esc(draft.desc || '')}" placeholder="이 지표/신호의 해석 기준이나 진입 원칙을 적어두세요.">
                </div>
            `;

            mainBox.querySelector('#cfs-f-kind').addEventListener('change', () => { syncDraftFromDom(); renderMain(); });
            const scaleEl = mainBox.querySelector('#cfs-f-scale');
            if (scaleEl) scaleEl.addEventListener('change', () => { syncDraftFromDom(); renderMain(); });
            const fillChk = mainBox.querySelector('#cfs-fill-enabled');
            if (fillChk) fillChk.addEventListener('change', () => { syncDraftFromDom(); renderMain(); });
            mainBox.querySelectorAll('[data-plot-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    syncDraftFromDom();
                    activePlotIdx = Number(btn.getAttribute('data-plot-tab')) || 0;
                    renderMain();
                });
            });
            mainBox.querySelectorAll('[data-rule-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    syncDraftFromDom();
                    activeRuleIdx = Number(btn.getAttribute('data-rule-tab')) || 0;
                    renderMain();
                });
            });
            const addRuleBtn = mainBox.querySelector('#cfs-add-rule');
            if (addRuleBtn) {
                addRuleBtn.addEventListener('click', () => {
                    syncDraftFromDom();
                    if (!Array.isArray(draft.rules)) draft.rules = [];
                    if (draft.rules.length >= MAX_BARCOLOR_RULES) return;
                    const nextIdx = draft.rules.length;
                    draft.rules.push({
                        name: `조건 ${nextIdx + 1}`,
                        code: '',
                        color: BARCOLOR_PALETTE[nextIdx % BARCOLOR_PALETTE.length],
                        tip: '',
                        enabled: true
                    });
                    activeRuleIdx = nextIdx;
                    renderMain();
                    const codeTa = mainBox.querySelector('#cfs-bc-code');
                    if (codeTa) codeTa.focus();
                });
            }
            const delRuleBtn = mainBox.querySelector('#cfs-del-rule');
            if (delRuleBtn) {
                delRuleBtn.addEventListener('click', () => {
                    syncDraftFromDom();
                    if (!Array.isArray(draft.rules) || draft.rules.length <= 1) return;
                    draft.rules.splice(activeRuleIdx, 1);
                    activeRuleIdx = Math.max(0, Math.min(activeRuleIdx, draft.rules.length - 1));
                    renderMain();
                });
            }
            const addPlotBtn = mainBox.querySelector('#cfs-add-plot');
            if (addPlotBtn) {
                addPlotBtn.addEventListener('click', () => {
                    syncDraftFromDom();
                    if (!Array.isArray(draft.plots)) draft.plots = [];
                    if (draft.plots.length >= MAX_PLOTS) return;
                    const nextIdx = draft.plots.length;
                    draft.plots.push({
                        name: `수식 ${nextIdx + 1}`,
                        code: '',
                        style: 'line',
                        color: PLOT_PALETTE[nextIdx % PLOT_PALETTE.length],
                        width: 1.6,
                        enabled: true
                    });
                    activePlotIdx = nextIdx;
                    renderMain();
                    const codeTa = mainBox.querySelector('#cfs-p-code');
                    if (codeTa) codeTa.focus();
                });
            }
            const delPlotBtn = mainBox.querySelector('#cfs-del-plot');
            if (delPlotBtn) {
                delPlotBtn.addEventListener('click', () => {
                    syncDraftFromDom();
                    if (!Array.isArray(draft.plots) || draft.plots.length <= 1) return;
                    const removedIdx = activePlotIdx;
                    draft.plots.splice(removedIdx, 1);
                    activePlotIdx = Math.max(0, Math.min(removedIdx, draft.plots.length - 1));
                    if (draft.fill) {
                        const maxIdx = Math.max(0, draft.plots.length - 1);
                        const adj = (v) => {
                            const n = Number(v) || 0;
                            return Math.max(0, Math.min(maxIdx, n > removedIdx ? n - 1 : n));
                        };
                        draft.fill.plotA = adj(draft.fill.plotA);
                        draft.fill.plotB = adj(draft.fill.plotB);
                    }
                    renderMain();
                });
            }
            mainBox.querySelector('#cfs-add-param').addEventListener('click', () => {
                syncDraftFromDom();
                let idx = Object.keys(draft.params).length + 1;
                while (`Param${idx}` in draft.params) idx++;
                draft.params[`Param${idx}`] = 14;
                renderMain();
            });
            mainBox.querySelectorAll('.cfs-del-param').forEach(btn => {
                btn.addEventListener('click', () => {
                    btn.closest('tr')?.remove();
                    syncDraftFromDom();
                });
            });
        };

        const renderDocs = () => {
            const q = (docFilter.value || '').trim().toLowerCase();
            const items = E.FUNCTION_DOCS.filter(d => !q || `${d.cat} ${d.sig} ${d.desc}`.toLowerCase().includes(q));
            docList.innerHTML = items.map(d => `
                <div class="cfs-doc-card" data-ins-sig="${esc(d.sig.split('/')[0].split(' ')[0].trim())}">
                    <div class="cfs-doc-sig">${esc(d.sig)}</div>
                    <div class="cfs-doc-desc">${esc(d.desc)}</div>
                </div>
            `).join('');
            docList.querySelectorAll('[data-ins-sig]').forEach(card => {
                card.addEventListener('click', () => {
                    const ta = mainBox.querySelector('.cfs-code-area');
                    if (!ta) return;
                    const ins = card.getAttribute('data-ins-sig');
                    const s = ta.selectionStart || 0, e = ta.selectionEnd || 0;
                    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(e);
                    ta.focus();
                    ta.selectionStart = ta.selectionEnd = s + ins.length;
                });
            });
        };

        const runValidationUi = () => {
            syncDraftFromDom();
            const box = mainBox.querySelector('#cfs-validate-box');
            const ufs = V.getUserFunctions();
            const res = E.validateFormula(draft, ufs);
            if (!box) return res;
            if (res.ok) {
                box.className = 'cfs-validate-box ok';
                const extras = [];
                // Real-stock live preview on currently loaded chart candles (skipCache prevents LRU pollution)
                if (state.candles.length >= 10 && draft.kind !== 'function') {
                    const liveEval = E.evaluateFormula(draft, state.candles, ufs, `edprev_${Date.now()}`, { isOverseas: state.isOverseas, skipCache: true });
                    const stkLbl = state.stock && state.stock.name ? `${state.stock.name}(${state.candles.length}봉)` : `현재 차트(${state.candles.length}봉)`;
                    if (liveEval && liveEval.ok) {
                        const lastIdx = state.candles.length - 1;
                        if (liveEval.kind === 'signal') {
                            const hits = liveEval.indices ? liveEval.indices.length : 0;
                            const lastHitStr = hits > 0 ? ` · 최근 ${fmtAxisDate(state.candles[liveEval.indices[hits - 1]].time, isIntradayTf(state.tf))}` : '';
                            extras.push(`📊 ${stkLbl}: 총 ${hits}회 포착${lastHitStr}`);
                        } else if (liveEval.kind === 'barcolor') {
                            const matched = (liveEval.rules || []).find(r => r.values && r.values[lastIdx] !== 0 && Number.isFinite(r.values[lastIdx]));
                            extras.push(`📊 ${stkLbl}: 최근 봉=${matched ? matched.name : '미충족'}`);
                        } else if (liveEval.kind === 'shading') {
                            const bCnt = liveEval.bull ? liveEval.bull.filter(x => x !== 0 && Number.isFinite(x)).length : 0;
                            const rCnt = liveEval.bear ? liveEval.bear.filter(x => x !== 0 && Number.isFinite(x)).length : 0;
                            extras.push(`📊 ${stkLbl}: 강세 ${bCnt}봉 · 약세 ${rCnt}봉`);
                        } else if (liveEval.plots && liveEval.plots.length) {
                            const pSummary = liveEval.plots.slice(0, 3).map(pl => `${pl.name}=${fmtNum(pl.values[lastIdx])}`).join(', ');
                            extras.push(`📊 ${stkLbl}: ${pSummary}`);
                        }
                    }
                }
                if (res.hasLookahead) extras.push('⚠️ 음수 shift(미래 이동)가 포함되어 있습니다.');
                if (Array.isArray(res.warnings) && res.warnings.length) {
                    res.warnings.forEach(w => extras.push(`💡 ${w}`));
                }
                box.textContent = `✓ 수식검증 통과!${extras.length ? ` · ${extras.join(' · ')}` : ' 정상적으로 계산됩니다.'}`;
            } else {
                box.className = 'cfs-validate-box err';
                box.textContent = `✕ 수식 오류: ${res.error}`;
            }
            return res;
        };

        const doSave = (applyToChart) => {
            const res = runValidationUi();
            if (!res.ok) return;
            if (!draft.name) {
                draft.name = draft.kind === 'signal' ? '내 커스텀 신호' : (draft.kind === 'shading' ? '내 강세약세 패턴' : (draft.kind === 'barcolor' ? '내 캔들 색칠 지표' : (draft.kind === 'function' ? 'f_custom_fn' : '내 커스텀 지표')));
            }
            const saved = V.saveFormula(draft);
            if (applyToChart && saved && saved.kind !== 'function') {
                const actRes = V.setActive(saved.id, true);
                if (!actRes.ok) alert(actRes.error);
            }
            recomputeAllActive();
            closeActiveModal();
            if (typeof onSavedCb === 'function') onSavedCb(saved);
        };

        const pineDrawer = overlay.querySelector('#cfs-pine-drawer');
        const pineTa = overlay.querySelector('#cfs-pine-input');
        overlay.querySelector('#cfs-ed-pine-conv').addEventListener('click', () => {
            if (!pineDrawer) return;
            const openNow = pineDrawer.style.display === 'none';
            pineDrawer.style.display = openNow ? 'block' : 'none';
            if (openNow && pineTa) {
                if (!pineTa.value.trim()) pineTa.value = 'len = input.int(20)\ne = ta.ema(close, len)\nplot(e, title="EMA 20")';
                pineTa.focus();
            }
        });
        overlay.querySelector('#cfs-pine-cancel')?.addEventListener('click', () => {
            if (pineDrawer) pineDrawer.style.display = 'none';
        });
        overlay.querySelector('#cfs-pine-run')?.addEventListener('click', () => {
            const sample = pineTa ? pineTa.value : '';
            if (!sample.trim()) return;
            const conv = E.convertPineCoreToFormula(sample);
            if (!conv.ok) { alert(conv.error); return; }
            draft.name = conv.name || draft.name;
            draft.kind = 'indicator';
            draft.scale = conv.scale || 'price';
            draft.params = { ...draft.params, ...conv.params };
            draft.plots = conv.plots.slice(0, MAX_PLOTS).map((pl, i) => ({
                name: pl.name || `수식 ${i + 1}`,
                code: pl.code || '',
                style: pl.style || 'line',
                color: pl.color || PLOT_PALETTE[i % PLOT_PALETTE.length],
                width: Number(pl.width) || 1.6,
                enabled: pl.enabled !== false
            }));
            activePlotIdx = 0;
            if (pineDrawer) pineDrawer.style.display = 'none';
            renderMain();
            const box = mainBox.querySelector('#cfs-validate-box');
            if (box) {
                box.className = 'cfs-validate-box ok';
                box.textContent = `🔄 Pine 코드 변환 완료 (${draft.plots.length}개 수식)! ${conv.warnings.length ? `(${conv.warnings.join(' ')})` : '[✓ 수식검증]으로 바로 확인해 보세요.'}`;
            }
        });

        docFilter.addEventListener('input', renderDocs);
        overlay.querySelector('#cfs-ed-validate').addEventListener('click', runValidationUi);
        overlay.querySelector('#cfs-ed-lookahead-check')?.addEventListener('click', () => {
            syncDraftFromDom();
            const box = mainBox.querySelector('#cfs-validate-box');
            if (!box) return;
            const ufs = V.getUserFunctions();
            if (draft.kind === 'function') {
                box.className = 'cfs-validate-box ok';
                box.textContent = 'ℹ️ 일반함수는 호출하는 지표·신호 수식에서 미래참조 검증을 실행하세요.';
                return;
            }
            if (state.candles.length < 25) {
                box.className = 'cfs-validate-box err';
                box.textContent = '✕ 미래참조 검증에는 최소 25봉 이상의 로드된 차트가 필요합니다.';
                return;
            }
            const fullBars = state.candles;
            const cutN = fullBars.length - 3;
            const prefBars = fullBars.slice(0, cutN);
            const rFull = E.evaluateFormula(draft, fullBars, ufs, `la_full_${Date.now()}`, { isOverseas: state.isOverseas, skipCache: true });
            const rPref = E.evaluateFormula(draft, prefBars, ufs, `la_pref_${Date.now()}`, { isOverseas: state.isOverseas, skipCache: true });
            if (!rFull.ok || !rPref.ok) {
                box.className = 'cfs-validate-box err';
                box.textContent = `✕ 수식 오류로 미래참조 검증 불가: ${rFull.error || rPref.error}`;
                return;
            }
            let firstDiffIdx = -1;
            let diffDesc = '';
            const cmpArr = (a, b, lbl) => {
                for (let i = 0; i < cutN; i++) {
                    const va = a ? a[i] : NaN;
                    const vb = b ? b[i] : NaN;
                    const na = !Number.isFinite(va), nb = !Number.isFinite(vb);
                    if (na !== nb || (!na && Math.abs(va - vb) > 1e-6)) {
                        firstDiffIdx = i;
                        diffDesc = `${lbl} (접두=${fmtNum(vb)} → 전체=${fmtNum(va)})`;
                        return true;
                    }
                }
                return false;
            };
            if (rFull.kind === 'signal') {
                cmpArr(rFull.series, rPref.series, '신호');
            } else if (rFull.kind === 'indicator') {
                for (let k = 0; k < (rFull.plots || []).length; k++) {
                    if (cmpArr(rFull.plots[k].values, rPref.plots[k]?.values, rFull.plots[k].name || `수식${k + 1}`)) break;
                }
            } else if (rFull.kind === 'barcolor') {
                for (let k = 0; k < (rFull.rules || []).length; k++) {
                    if (cmpArr(rFull.rules[k].values, rPref.rules[k]?.values, rFull.rules[k].name || `조건${k + 1}`)) break;
                }
            } else if (rFull.kind === 'shading') {
                if (!cmpArr(rFull.bull, rPref.bull, '강세음영')) cmpArr(rFull.bear, rPref.bear, '약세음영');
            }
            if (firstDiffIdx >= 0 || rFull.hasLookahead) {
                const dtLbl = firstDiffIdx >= 0 ? fmtAxisDate(fullBars[firstDiffIdx].time, isIntradayTf(state.tf)) : '';
                box.className = 'cfs-validate-box err';
                box.textContent = firstDiffIdx >= 0
                    ? `⚠️ 미래참조(접두 불일치) 감지! ${dtLbl}(${firstDiffIdx + 1}봉) ${diffDesc} — 끝 3봉 추가 시 과거 값이 변합니다.`
                    : `⚠️ 엔진 미래참조 플래그(음수 shift 또는 시계열 스칼라 변환)가 감지되었습니다.`;
            } else {
                box.className = 'cfs-validate-box ok';
                box.textContent = `✓ 미래참조 검증 통과! 앞 ${cutN}봉 vs 전체 ${fullBars.length}봉 모든 출력·신호 100% 일치 (접두 불변 확인)`;
            }
        });
        overlay.querySelector('#cfs-ed-save-only').addEventListener('click', () => doSave(false));
        overlay.querySelector('#cfs-ed-save-apply').addEventListener('click', () => doSave(true));
        overlay.querySelector('#cfs-ed-close').addEventListener('click', closeActiveModal);
        overlay.querySelector('#cfs-ed-back').addEventListener('click', () => openSearchModal('custom'));
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeActiveModal(); });

        const histSel = overlay.querySelector('#cfs-ed-history');
        if (histSel) {
            histSel.addEventListener('change', () => {
                const idx = Number(histSel.value);
                if (!Number.isFinite(idx) || !draft.history[idx]) return;
                const snap = draft.history[idx].snapshot;
                if (snap) {
                    Object.assign(draft, JSON.parse(JSON.stringify(snap)), { history: draft.history });
                    activePlotIdx = 0;
                    renderMain();
                    runValidationUi();
                }
            });
        }

        renderMain();
        renderDocs();
        setTimeout(() => { mainBox.querySelector('#cfs-f-name')?.focus(); }, 30);
    }

    // ------------------------------------------------------------------------
    // Toolbar Binding & Global `/` Shortcut
    // ------------------------------------------------------------------------
    function ensureRichTooltipSystem() {
        if (window._cfsRichTipBound) return;
        window._cfsRichTipBound = true;
        let tipEl = null;
        let timer = 0;
        let activeTarget = null;
        const hideTip = () => {
            if (timer) { clearTimeout(timer); timer = 0; }
            activeTarget = null;
            if (tipEl) tipEl.classList.remove('is-show');
        };
        const showTip = (el, rawSpec) => {
            if (!tipEl) {
                tipEl = document.createElement('div');
                tipEl.id = 'cfs-rich-tooltip';
                tipEl.className = 'cfs-rich-tooltip';
                document.body.appendChild(tipEl);
            }
            const sep = rawSpec.indexOf('|');
            const head = sep >= 0 ? rawSpec.slice(0, sep).trim() : rawSpec.trim();
            const desc = sep >= 0 ? rawSpec.slice(sep + 1).trim() : '';
            tipEl.innerHTML = `<div class="cfs-rt-title">${esc(head)}</div>${desc ? `<div class="cfs-rt-desc">${esc(desc)}</div>` : ''}`;
            tipEl.classList.add('is-show');
            const r = el.getBoundingClientRect();
            const tw = Math.min(280, tipEl.offsetWidth || 220);
            const th = tipEl.offsetHeight || 48;
            let left = r.left + r.width / 2 - tw / 2;
            left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
            let top = r.top - th - 8;
            if (top < 8) top = r.bottom + 8;
            tipEl.style.left = `${Math.round(left)}px`;
            tipEl.style.top = `${Math.round(top)}px`;
        };
        document.addEventListener('pointerover', (e) => {
            const target = e.target && e.target.closest ? e.target.closest('[data-cfs-tip], .cql-v2-osc-expand, .cql-zoom-btn, #cql-v2-osc-sync, #cql-v2-osc-hide, #cfs-btn-hollow-candles, #cs-btn-indicator-search') : null;
            if (!target) return;
            if (target === activeTarget) return;
            hideTip();
            const spec = target.getAttribute('data-cfs-tip')
                || (target.id === 'cfs-btn-hollow-candles' ? '속빈 캔들 모드|캔들 몸통 색을 투명하게 비워 캔들 색칠 지표가 선명히 보이도록 전환합니다' : '')
                || (target.id === 'cs-btn-indicator-search' ? '지표 · 수식 통합 검색 (단축키 /)|33대 기본·퀀트 엔진과 69종 보조지표 도서관을 검색해 차트에 적용합니다' : '')
                || (target.classList.contains('cql-v2-osc-expand') ? '오실레이터 크게 확대/축소|클릭하면 이 오실레이터 창을 전체 너비와 큰 높이로 확대하거나 원래 크기로 되돌립니다' : '')
                || (target.classList.contains('cql-zoom-btn') ? '미니 차트 확대 보기|클릭하면 대형 팝업에서 마우스 휠 줌·드래그·정밀 십자선으로 확대해 봅니다' : '')
                || (target.id === 'cql-v2-osc-sync' ? '차트기간 동기화|위 메인 캔들 차트의 확대·이동 구간과 하단 오실레이터 기간을 동기화합니다' : '')
                || (target.id === 'cql-v2-osc-hide' ? '하단 오실레이터 접기|지표 설정을 유지한 채 하단 오실레이터 영역만 잠시 접어둡니다' : '')
                || target.getAttribute('title') || '';
            if (!spec) return;
            activeTarget = target;
            timer = setTimeout(() => {
                if (activeTarget === target && target.isConnected) showTip(target, spec);
            }, 180);
        }, { passive: true });
        document.addEventListener('pointerout', (e) => {
            if (!activeTarget) return;
            const rel = e.relatedTarget;
            if (rel && activeTarget.contains && activeTarget.contains(rel)) return;
            hideTip();
        }, { passive: true });
        document.addEventListener('pointerdown', hideTip, { passive: true });
        window.addEventListener('scroll', hideTip, { passive: true, capture: true });
    }

    function ensureGlobalEventsBound() {
        ensureRichTooltipSystem();
        if (window._cfsGlobalEventsBound) return;
        window._cfsGlobalEventsBound = true;
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (state.activeParamPop) { e.preventDefault(); e.stopPropagation(); closeParamPop(true); return; }
                if (state.activeModal) { e.preventDefault(); e.stopPropagation(); closeActiveModal(); return; }
            }
            // [v133/v134/v140 P0-05] Owner-only stealth studio mode toggle: requires authenticated admin session
            if (e.ctrlKey && e.shiftKey && e.altKey && (e.key === 'E' || e.key === 'e')) {
                e.preventDefault();
                if (sessionStorage.getItem('dajavata_admin') !== '1') {
                    showOwnerToast('🔒 관리자 인증 후에만 스튜디오 편집 모드를 열 수 있습니다.');
                    return;
                }
                const nextOn = !isOwnerStudio();
                try {
                    if (nextOn) localStorage.setItem(OWNER_STUDIO_KEY, '1');
                    else localStorage.removeItem(OWNER_STUDIO_KEY);
                } catch (err) {}
                showOwnerToast(nextOn ? '🔧 오너 스튜디오 모드 ON (편집·새 수식·JSON 백업 표시)' : '📚 오너 스튜디오 모드 OFF (일반 방문자 뷰)');
                renderActiveChipBar();
                renderOscDrawer();
                if (state.activeModal && state.activeModal.querySelector('#cfs-search-modal-title')) {
                    openSearchModal('all');
                }
                const vaultHost = document.getElementById('formula-vault-container');
                if (vaultHost && getComputedStyle(vaultHost).display !== 'none') {
                    renderVaultPage(vaultHost);
                }
                return;
            }
            if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const tag = (e.target && e.target.tagName || '').toLowerCase();
                if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
                const mcOv = document.getElementById('cs-multichart-overlay');
                if (mcOv && mcOv.classList.contains('is-open')) return;
                if (document.querySelector('.cql-modal-overlay, .cfs-modal-overlay, .tvp-modal-overlay, .dajavata-modal-overlay.active, #cs-shortcut-modal, #cs-shortcuts-modal-overlay, #pro-cmdk-overlay.open, #al-dynamic-modal')) return;
                const scannerBox = document.getElementById('chart-scanner-container');
                if (scannerBox && getComputedStyle(scannerBox).display !== 'none') {
                    e.preventDefault();
                    e.stopPropagation();
                    openSearchModal('all');
                }
            }
        });
        let _cfsResizeTimer = 0;
        window.addEventListener('resize', () => {
            if (_cfsResizeTimer) clearTimeout(_cfsResizeTimer);
            _cfsResizeTimer = setTimeout(() => {
                _cfsResizeTimer = 0;
                if (document.getElementById('cfs-osc-wrap')?.classList.contains('is-visible')) {
                    redrawOscCanvasesOnly();
                }
            }, 100);
        }, { passive: true });
        document.addEventListener('click', (e) => {
            if (state.activeParamPop && !state.activeParamPop.contains(e.target) && !e.target.closest('[data-cfs-cfg]')) {
                closeParamPop(true);
            }
        });
        window.addEventListener('dajavata:blind-changed', () => {
            if (document.getElementById('cfs-osc-wrap')?.classList.contains('is-visible')) {
                requestAnimationFrame(() => redrawOscCanvasesOnly());
            }
            requestAnimationFrame(() => {
                updateLegendLiveReadout(state.hoverTime);
                if (typeof renderSignalHoverTip === 'function') renderSignalHoverTip(state.hoverTime);
            });
        });
        window.addEventListener('dajavata:vault-restored', (e) => {
            const V = window.ChartFormulaVault;
            if (!V) return;
            if (e && e.detail && e.detail.reset && typeof V.resetAll === 'function') {
                V.resetAll().then(recomputeAllActive);
            } else {
                V.init().then(recomputeAllActive);
            }
        });
        window.addEventListener('dajavata:formula-vault-changed', (ev) => {
            const r = ev && ev.detail && ev.detail.reason;
            if (r === 'init') return;
            if (r === 'favorite') {
                renderFavQuickBar();
                return;
            }
            if (state._vaultSyncTimer) clearTimeout(state._vaultSyncTimer);
            state._vaultSyncTimer = setTimeout(() => {
                state._vaultSyncTimer = 0;
                recomputeAllActive();
                renderFavQuickBar();
            }, 16);
        });
    }

    // [v152 U-01] 1-Click Favorites Quick-Toggle Strip in Chart Scanner
    function renderFavQuickBar() {
        const V = window.ChartFormulaVault;
        const barHost = document.getElementById('cs-custom-formula-active-bar');
        if (!V || !barHost || !barHost.parentNode) return;
        let el = document.getElementById('cfs-fav-quick-bar');
        const favKeys = typeof V.getFavorites === 'function' ? V.getFavorites() : [];
        if (!favKeys.length) {
            if (el) el.style.display = 'none';
            return;
        }
        const builtins = getAllBuiltins();
        const builtinMap = new Map(builtins.map(it => [it.key, it]));
        const libMap = new Map(V.getLibrary().map(f => [f.id, f]));
        const items = [];
        favKeys.forEach(key => {
            try {
                const b = builtinMap.get(key);
                if (b) {
                    // [v153 P0-03] Use isBuiltinActive(b) instead of non-existent b.isOn()
                    items.push({ key, name: b.name, isBuiltin: true, active: !!isBuiltinActive(b) });
                    return;
                }
                const f = V.getById(key) || libMap.get(key);
                if (f && f.kind !== 'function') {
                    items.push({ key: f.id, name: f.name, isBuiltin: false, active: V.isActive(f.id) });
                }
            } catch (e) {}
        });
        if (!items.length) {
            if (el) el.style.display = 'none';
            return;
        }
        if (!el) {
            el = document.createElement('div');
            el.id = 'cfs-fav-quick-bar';
            el.className = 'cfs-fav-quick-bar';
            barHost.parentNode.insertBefore(el, barHost);
        }
        el.style.display = 'flex';
        el.innerHTML = `
            <span class="cfs-fq-label" title="즐겨찾기한 보조지표를 1클릭으로 즉시 켜거나 끕니다">⭐ 즐겨찾기 (${items.length})</span>
            <div class="cfs-fq-chips">
                ${items.slice(0, 14).map(it => `
                    <button type="button" class="cfs-fq-chip ${it.active ? 'active' : ''}" data-fq-key="${esc(it.key)}" data-fq-bi="${it.isBuiltin ? '1' : '0'}" title="${esc(it.name)} ${it.active ? '해제' : '적용'}">${it.active ? '✓ ' : ''}${esc(shortFormulaTitle(it.name))}</button>
                `).join('')}
            </div>
        `;
        el.querySelectorAll('.cfs-fq-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const k = btn.getAttribute('data-fq-key');
                const isBi = btn.getAttribute('data-fq-bi') === '1';
                if (isBi) {
                    const b = builtinMap.get(k);
                    // [v153 P0-03] Use toggleBuiltin(b) instead of non-existent b.toggle()
                    if (b) { try { toggleBuiltin(b); } catch (e) {} }
                    setTimeout(renderFavQuickBar, 40);
                } else {
                    if (V.isActive(k)) {
                        V.setActive(k, false);
                    } else {
                        if (!V.getById(k)) V.installFromLibrary(k, false);
                        const r = V.setActive(k, true);
                        if (!r.ok) { alert(r.error); return; }
                    }
                    recomputeAllActive();
                    renderFavQuickBar();
                }
            });
        });
    }

    function bindToolbar(container, redrawCb) {
        state.container = container;
        state.redrawCb = redrawCb;
        const btn = container && container.querySelector('#cs-btn-indicator-search');
        if (btn && !btn.dataset.cfsBound) {
            btn.dataset.cfsBound = '1';
            btn.addEventListener('click', () => openSearchModal('all'));
        }
        if (btn && btn.parentNode && !container.querySelector('#cfs-btn-hollow-candles')) {
            const hBtn = document.createElement('button');
            hBtn.type = 'button';
            hBtn.id = 'cfs-btn-hollow-candles';
            hBtn.className = 'cs-ind-btn cfs-hollow-btn';
            hBtn.textContent = '🕯️ 속빈 캔들';
            hBtn.addEventListener('click', () => {
                const V = window.ChartFormulaVault;
                if (!V) return;
                const cur = !!(V.getUiPrefs().hollowCandles);
                V.updateUiPrefs({ hollowCandles: !cur });
                applyHollowCandleMode(state.seriesRef);
                triggerMainRedraw();
            });
            btn.parentNode.insertBefore(hBtn, btn.nextSibling);
            applyHollowCandleMode(state.seriesRef);
        }
        ensureGlobalEventsBound();
        renderFavQuickBar();
        renderActiveChipBar();
        renderLegendRibbon();
        renderOscDrawer();
        if (window.ChartFormulaVault && typeof window.ChartFormulaVault.loadOfficialLibrary === 'function') {
            window.ChartFormulaVault.loadOfficialLibrary().then(() => { recomputeAllActive(); renderFavQuickBar(); }).catch(() => {});
        }
    }

    // ------------------------------------------------------------------------
    // Dedicated Sidebar Curated Indicator Library (?view=formula-vault)
    // Clean visitor view: descriptions + visual color previews + 1-click Apply
    // Zero raw formula code, zero edit/duplicate/share/delete/JSON buttons.
    // ------------------------------------------------------------------------
    async function renderVaultPage(container) {
        if (!container) return;
        ensureGlobalEventsBound();
        const V = window.ChartFormulaVault;
        const E = window.ChartFormulaEngine;
        if (!V || !E) return;
        await V.init();
        await V.loadOfficialLibrary();

        let vpLibSubCat = 'all';
        let searchQ = '';
        const VP_LIB_SUBCATS = [
            { id: 'all', label: '전체' },
            { id: 'active', label: '✓ 현재 활성' },
            { id: 'fav', label: '⭐ 즐겨찾기' },
            { id: 'indicator', label: '📊 기술적지표' },
            { id: 'barcolor', label: '🕯️ 캔들색칠' },
            { id: 'strategy', label: '⚔️ 전략신호' },
            { id: 'candle', label: '🕯️ 캔들패턴' },
            { id: 'signal', label: '🎯 지표신호' },
            { id: 'shading', label: '🎨 강세약세' }
        ];
        const getVpLibSubCat = (f) => {
            if (!f) return 'indicator';
            if (f.kind === 'indicator') return 'indicator';
            if (f.kind === 'barcolor') return 'barcolor';
            if (f.kind === 'shading') return 'shading';
            const tags = Array.isArray(f.tags) ? f.tags : [];
            if (tags.includes('전략신호')) return 'strategy';
            if (tags.includes('캔들패턴')) return 'candle';
            return 'signal';
        };

        const jumpToScannerFromVault = () => {
            recomputeAllActive();
            if (window.ChartScanner && typeof window.ChartScanner.show === 'function') {
                window.ChartScanner.show();
                try {
                    const u = new URL(window.location.href);
                    u.searchParams.set('view', 'scanner');
                    history.replaceState(null, '', u.pathname + u.search);
                } catch (e) {}
            }
        };

        const renderVaultShell = () => {
            const ownerMode = isOwnerStudio();
            container.innerHTML = `
                <div class="cfs-vault-page">
                    <div class="cfs-vault-header">
                        <div>
                            <h2>📚 보조지표 도서관 (Indicator Library)</h2>
                            <p class="cfs-vault-sub">다자바타에 큐레이션·추가된 핵심 커스텀 보조지표, 캔들색칠, 전략·패턴 신호의 설명을 한눈에 확인하고 1클릭으로 AI 차트 스캐너에 바로 적용합니다.</p>
                        </div>
                        <div class="cfs-vault-actions">
                            ${ownerMode ? `
                                <button type="button" class="cfs-btn" id="cfs-owner-create-btn">+ 새 수식 만들기</button>
                                <button type="button" class="cfs-btn" id="cfs-owner-export-btn">📤 JSON 백업</button>
                                <button type="button" class="cfs-btn" id="cfs-owner-import-btn">📥 JSON 가져오기</button>
                            ` : ''}
                            <button type="button" class="cfs-btn primary" id="cfs-vp-go-scanner">📈 차트 스캐너로 이동</button>
                        </div>
                    </div>
                    <div class="cfs-vault-kpis" id="cfs-vp-kpis"></div>
                    <div class="cfs-vault-toolbar">
                        <div class="cfs-lib-subbar" id="cfs-vp-lib-subcats"></div>
                        <input type="text" class="cfs-search-input" id="cfs-vp-search" value="${esc(searchQ)}" placeholder="보조지표명·설명·태그 검색..." style="max-width:300px; padding:7px 11px; font-size:12.5px;">
                    </div>
                    <div id="cfs-vp-body-host"></div>
                </div>
            `;
            container.querySelector('#cfs-vp-go-scanner').addEventListener('click', jumpToScannerFromVault);
            container.querySelector('#cfs-owner-create-btn')?.addEventListener('click', () => {
                openEditorModal(null, () => drawBody(false));
            });
            container.querySelector('#cfs-owner-export-btn')?.addEventListener('click', () => {
                try {
                    const bundle = V.exportBundle();
                    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `dajavata_formulas_${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
                } catch (e) {}
            });
            container.querySelector('#cfs-owner-import-btn')?.addEventListener('click', () => {
                const inp = document.createElement('input');
                inp.type = 'file';
                inp.accept = '.json,application/json';
                inp.onchange = async () => {
                    const file = inp.files && inp.files[0];
                    if (!file) return;
                    try {
                        const txt = await file.text();
                        const parsed = JSON.parse(txt);
                        const res = V.importBundle(parsed);
                        if (res && res.ok) {
                            showOwnerToast(`📥 ${res.imported}개 수식을 가져왔습니다.`);
                            drawBody(false);
                        } else {
                            alert((res && res.error) || '가져오기에 실패했습니다.');
                        }
                    } catch (e) {
                        alert('유효한 JSON 수식 번들 파일이 아닙니다.');
                    }
                };
                inp.click();
            });
            const sInp = container.querySelector('#cfs-vp-search');
            if (sInp) {
                sInp.addEventListener('input', (e) => {
                    searchQ = e.target.value || '';
                    drawBody(false);
                });
            }
        };

        const drawBody = (resetScroll = false) => {
            const prevScroll = resetScroll ? 0 : (container.scrollTop || 0);
            const visibleLib = V.getLibrary().filter(f => f && f.kind !== 'function');
            const actCnt = V.getActiveCounts();
            const indCnt = visibleLib.filter(x => x.kind === 'indicator').length;
            const bcCnt = visibleLib.filter(x => x.kind === 'barcolor').length;
            const sigCnt = visibleLib.filter(x => x.kind === 'signal').length;
            const shdCnt = visibleLib.filter(x => x.kind === 'shading').length;

            const kpiBox = container.querySelector('#cfs-vp-kpis');
            if (kpiBox) {
                kpiBox.innerHTML = `
                    <div class="cfs-vault-kpi"><div class="cfs-vault-kpi-label">도서관 수록 보조지표</div><div class="cfs-vault-kpi-val">${visibleLib.length}종</div></div>
                    <div class="cfs-vault-kpi"><div class="cfs-vault-kpi-label">차트 동시 활성</div><div class="cfs-vault-kpi-val" style="color:#10b981;">${actCnt.total} / ${V.ACTIVE_LIMITS.total}</div></div>
                    <div class="cfs-vault-kpi"><div class="cfs-vault-kpi-label">기술적지표 · 캔들색칠</div><div class="cfs-vault-kpi-val">${indCnt} · ${bcCnt}</div></div>
                    <div class="cfs-vault-kpi"><div class="cfs-vault-kpi-label">전략·패턴 신호 · 강세약세</div><div class="cfs-vault-kpi-val">${sigCnt} · ${shdCnt}</div></div>
                `;
            }

            const ownerModeNow = isOwnerStudio();
            const libIdSet = new Set(V.getLibrary().map(x => x && x.id).filter(Boolean));
            const allOwnerCustom = ownerModeNow
                ? V.getAll().filter(f => f && (!libIdSet.has(f.id) || f.kind === 'function'))
                : [];
            const vpLibCounts = { all: visibleLib.length, active: 0, fav: 0 };
            visibleLib.forEach(f => {
                const sc = getVpLibSubCat(f);
                vpLibCounts[sc] = (vpLibCounts[sc] || 0) + 1;
                if (V.isActive(f.id)) vpLibCounts.active += 1;
                if (typeof V.isFavorite === 'function' && V.isFavorite(f.id)) vpLibCounts.fav += 1;
            });
            allOwnerCustom.forEach(f => {
                if (f.kind !== 'function' && V.isActive(f.id)) vpLibCounts.active += 1;
                if (f.kind !== 'function' && typeof V.isFavorite === 'function' && V.isFavorite(f.id)) {
                    vpLibCounts.fav += 1;
                }
            });

            const subcatBox = container.querySelector('#cfs-vp-lib-subcats');
            if (subcatBox) {
                const clearBtnHtml = actCnt.total > 0
                    ? `<button type="button" class="cfs-lib-pill" id="cfs-vp-clear-all-active" style="border-color:rgba(248,113,113,0.45); color:#f87171;" title="현재 차트에 켜둔 보조지표 도서관 지표를 한 번에 모두 해제합니다">✕ 전체 해제 (${actCnt.total})</button>`
                    : '';
                subcatBox.innerHTML = VP_LIB_SUBCATS.map(sc => `
                    <button type="button" class="cfs-lib-pill ${vpLibSubCat === sc.id ? 'active' : ''}" data-vp-lib-sub="${sc.id}">${sc.label} (${vpLibCounts[sc.id] || 0})</button>
                `).join('') + clearBtnHtml;
                subcatBox.querySelectorAll('[data-vp-lib-sub]').forEach(b => {
                    b.addEventListener('click', () => { vpLibSubCat = b.getAttribute('data-vp-lib-sub') || 'all'; drawBody(true); });
                });
                subcatBox.querySelector('#cfs-vp-clear-all-active')?.addEventListener('click', () => {
                    if (typeof V.clearAllActive === 'function') V.clearAllActive();
                    else V.getActiveIds().forEach(aid => V.setActive(aid, false));
                    recomputeAllActive();
                    renderFavQuickBar();
                    drawBody(false);
                });
            }

            const q = searchQ.trim().toLowerCase();
            const matchQ = (f) => !q || `${f.name} ${f.desc || ''} ${(f.tags || []).join(' ')}`.toLowerCase().includes(q);
            const matchSub = (f) => {
                if (vpLibSubCat === 'active') return V.isActive(f.id);
                if (vpLibSubCat === 'fav') return typeof V.isFavorite === 'function' && V.isFavorite(f.id);
                return vpLibSubCat === 'all' || getVpLibSubCat(f) === vpLibSubCat;
            };
            const items = visibleLib.filter(f => matchSub(f) && matchQ(f));

            const bodyHost = container.querySelector('#cfs-vp-body-host');
            if (!bodyHost) return;
            const ownerCustomItems = allOwnerCustom.filter(f => matchSub(f) && matchQ(f));
            const ownerSectionHtml = (ownerModeNow && ownerCustomItems.length > 0) ? `
                <div style="margin-bottom:18px; padding:12px 14px; border-radius:12px; border:1px dashed rgba(56,189,248,0.45); background:rgba(56,189,248,0.06);">
                    <div style="font-size:13px; font-weight:800; color:#38bdf8; margin-bottom:10px;">🔧 오너 전용 — 내 커스텀 수식 &amp; 일반함수 (${ownerCustomItems.length}개)</div>
                    <div class="cfs-vault-grid">
                        ${ownerCustomItems.map(f => {
                            const act = V.isActive(f.id);
                            const isFavOwn = typeof V.isFavorite === 'function' && V.isFavorite(f.id);
                            return `
                                <div class="cfs-vault-card ${act ? 'is-active' : ''}">
                                    <div class="cfs-item-name">
                                        <span>${esc(f.name)}</span>
                                        <span class="cfs-kind-badge ${f.kind === 'function' ? 'is-fn' : ''}">${esc(f.kind === 'function' ? '일반함수' : f.kind)}</span>
                                    </div>
                                    <div class="cfs-lib-desc">${esc(f.desc || '사용자 정의 커스텀 수식')}</div>
                                    <div class="cfs-vault-card-foot" style="display:flex; gap:6px; flex-wrap:wrap;">
                                        ${f.kind !== 'function' ? `<button type="button" class="cfs-btn ${act ? 'active' : 'primary'}" data-vp-owner-toggle="${esc(f.id)}">${act ? '✓ 해제' : '📈 적용'}</button>` : ''}
                                        ${f.kind !== 'function' ? `<button type="button" class="cfs-fav-pill-btn ${isFavOwn ? 'is-fav' : ''}" data-vp-fav-id="${esc(f.id)}" aria-pressed="${isFavOwn ? 'true' : 'false'}">${isFavOwn ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}</button>` : ''}
                                        <button type="button" class="cfs-btn" data-vp-owner-edit="${esc(f.id)}">✏️ 편집</button>
                                        <button type="button" class="cfs-btn" data-vp-owner-del="${esc(f.id)}">🗑 삭제</button>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            ` : '';
            bodyHost.innerHTML = ownerSectionHtml + (items.length ? `
                <div class="cfs-vault-grid">
                    ${items.map(f => {
                        const act = V.isActive(f.id);
                        const subCat = getVpLibSubCat(f);
                        const kindCls = f.kind === 'signal' ? 'is-sig' : (f.kind === 'shading' ? 'is-shade' : (f.kind === 'barcolor' ? 'is-bc' : (f.scale === 'osc' ? 'is-osc' : '')));
                        const kindLbl = subCat === 'strategy'
                            ? '전략신호'
                            : (subCat === 'candle'
                                ? '캔들패턴'
                                : (f.kind === 'barcolor'
                                    ? `캔들색칠 (${(f.rules || []).length}색)`
                                    : (f.kind === 'signal'
                                        ? '지표신호'
                                        : (f.kind === 'shading'
                                            ? '강세약세 음영'
                                            : (f.scale === 'osc' ? '하단 오실레이터' : '본차트 오버레이')))));
                        const visualPreview = f.kind === 'barcolor' && Array.isArray(f.rules) && f.rules.length
                            ? `<div class="cfs-lib-swatches">${f.rules.filter(r => r && r.enabled !== false).slice(0, 6).map(r => `<span class="cfs-lib-swatch-pill"><span class="cfs-leg-dot" style="background:${esc(r.color || '#10b981')};"></span>${esc(r.name || '구간')}</span>`).join('')}</div>`
                            : (f.kind === 'shading'
                                ? `<div class="cfs-lib-swatches"><span class="cfs-lib-swatch-pill"><span class="cfs-leg-swatch" style="background:${esc(f.bullColor || '#38bdf8')};"></span>강세 국면 음영</span><span class="cfs-lib-swatch-pill"><span class="cfs-leg-swatch" style="background:${esc(f.bearColor || '#f472b6')};"></span>약세 국면 음영</span></div>`
                                : '');
                        const tagsHtml = Array.isArray(f.tags) && f.tags.length
                            ? `<div class="cfs-lib-tags">${f.tags.slice(0, 4).map(t => `<span class="cfs-lib-tag">#${esc(t)}</span>`).join('')}</div>`
                            : '';
                        const isFavCard = typeof V.isFavorite === 'function' && V.isFavorite(f.id);
                        return `
                            <div class="cfs-vault-card cfs-lib-card ${act ? 'is-active' : ''}">
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                                    <div class="cfs-item-name">
                                        <span>${esc(f.name)}</span>
                                        <span class="cfs-kind-badge ${kindCls}">${esc(kindLbl)}</span>
                                        ${f.fill && f.fill.enabled ? '<span class="cfs-kind-badge">☁️ 구름대</span>' : ''}
                                    </div>
                                    ${act ? '<span class="cfs-kind-badge is-v2">✓ 차트 활성</span>' : ''}
                                </div>
                                <div class="cfs-lib-desc">${esc(f.desc || '다자바타 큐레이션 보조지표입니다.')}</div>
                                ${visualPreview}
                                ${tagsHtml}
                                <div class="cfs-vault-card-foot">
                                    <button type="button" class="cfs-btn ${act ? 'active' : 'primary'}" data-vp-toggle-lib="${esc(f.id)}">${act ? '✓ 활성 해제' : '📈 차트에 적용'}</button>
                                    <button type="button" class="cfs-fav-pill-btn ${isFavCard ? 'is-fav' : ''}" data-vp-fav-id="${esc(f.id)}" aria-pressed="${isFavCard ? 'true' : 'false'}" title="즐겨찾기 추가/해제">${isFavCard ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}</button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            ` : `
                <div style="text-align:center; padding:56px 20px; color:#94a3b8; border:1px dashed rgba(148,163,184,0.25); border-radius:12px;">
                    ${vpLibSubCat === 'fav'
                        ? '아직 즐겨찾기한 보조지표가 없습니다. 각 카드 또는 차트 설정(⚙)의 [☆ 즐겨찾기] 버튼을 눌러 자주 쓰는 지표를 모아보세요.'
                        : '검색 조건과 일치하는 보조지표가 없습니다. 다른 키워드나 카테고리를 선택해 보세요.'}
                </div>
            `);

            if (prevScroll > 0) container.scrollTop = prevScroll;

            if (ownerModeNow) {
                bodyHost.querySelectorAll('[data-vp-owner-toggle]').forEach(b => {
                    b.addEventListener('click', () => {
                        const id = b.getAttribute('data-vp-owner-toggle');
                        if (V.isActive(id)) { V.setActive(id, false); recomputeAllActive(); drawBody(false); }
                        else { const r = V.setActive(id, true); if (!r.ok) { alert(r.error); return; } jumpToScannerFromVault(); }
                    });
                });
                bodyHost.querySelectorAll('[data-vp-owner-edit]').forEach(b => {
                    b.addEventListener('click', () => {
                        const f = V.getById(b.getAttribute('data-vp-owner-edit'));
                        if (f) openEditorModal(f, () => drawBody(false));
                    });
                });
                bodyHost.querySelectorAll('[data-vp-owner-del]').forEach(b => {
                    b.addEventListener('click', () => {
                        const id = b.getAttribute('data-vp-owner-del');
                        const f = V.getById(id);
                        if (f && confirm(`'${f.name}' 수식을 삭제할까요?`)) {
                            V.deleteFormula(id);
                            recomputeAllActive();
                            drawBody(false);
                        }
                    });
                });
            }

            bodyHost.querySelectorAll('[data-vp-fav-id]').forEach(b => {
                b.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    const id = b.getAttribute('data-vp-fav-id');
                    if (id && typeof V.toggleFavorite === 'function') {
                        V.toggleFavorite(id);
                        drawBody(false);
                    }
                });
            });

            bodyHost.querySelectorAll('[data-vp-toggle-lib]').forEach(b => {
                b.addEventListener('click', () => {
                    const id = b.getAttribute('data-vp-toggle-lib');
                    if (V.isActive(id)) {
                        V.setActive(id, false);
                        recomputeAllActive();
                        drawBody(false);
                    } else {
                        if (!V.getById(id)) V.installFromLibrary(id, false);
                        const res = V.setActive(id, true);
                        if (!res.ok) { alert(res.error); return; }
                        jumpToScannerFromVault();
                    }
                });
            });
        };

        renderVaultShell();
        drawBody();
    }

    // ------------------------------------------------------------------------
    // Phase 3 Ecosystem Integration APIs (Timeline, Backtester, PNG, AI Prompt)
    // ------------------------------------------------------------------------
    function getTimelineSignals() {
        const V = window.ChartFormulaVault;
        if (!V || !state.candles.length) return [];
        const out = [];
        const pushList = (f, res, indices, dir, lblSuffix) => {
            if (!Array.isArray(indices) || !indices.length) return;
            const badgeClass = dir < 0 ? 'bearish' : 'bullish';
            indices.forEach(idx => {
                const bar = state.candles[idx];
                if (!bar) return;
                out.push({
                    time: bar.time,
                    price: bar.close,
                    type: `[커스텀] ${f.name}${lblSuffix ? ` · ${lblSuffix}` : ''}`,
                    reason: `${f.desc || '커스텀 신호검색'}${res.hasLookahead ? ' (⚠️ 미래이동 포함)' : ''}`,
                    badgeClass,
                    _cfDir: dir,
                    _cfLookahead: !!res.hasLookahead
                });
            });
        };
        V.getActiveFormulas().forEach(f => {
            if (V.isHidden(f.id)) return;
            const res = state.results.get(f.id);
            if (!res || !res.ok) return;
            if (f.kind === 'signal' && Array.isArray(res.indices)) {
                pushList(f, res, res.indices, res.side === 'sell' ? -1 : 1, '');
            } else if (f.kind === 'indicator') {
                if (Array.isArray(res.buyIndices) && res.buyIndices.length) pushList(f, res, res.buyIndices, 1, res.buyLabel || '매수');
                if (Array.isArray(res.sellIndices) && res.sellIndices.length) pushList(f, res, res.sellIndices, -1, res.sellLabel || '매도');
            }
        });
        return out;
    }

    function getBacktestEntrySets(mode = 'active', btDir = 'long') {
        const V = window.ChartFormulaVault;
        if (!V || !state.candles.length) return [];
        const isShort = String(btDir || 'long').toLowerCase() === 'short';
        const sets = [];
        V.getActiveFormulas().forEach(f => {
            if (V.isHidden(f.id)) return;
            const res = state.results.get(f.id);
            if (!res || !res.ok) return;
            if (f.kind === 'signal' && Array.isArray(res.indices)) {
                const matchesDir = isShort ? (res.side === 'sell') : (res.side !== 'sell');
                if (!matchesDir) return;
                const entries = res.indices.filter(idx => Number.isInteger(idx) && idx >= 0 && idx < state.candles.length);
                sets.push({
                    id: `cf_${f.id}`,
                    name: `🧩 [커스텀] ${f.name}${res.hasLookahead ? ' ⚠' : ''}`,
                    active: true,
                    isCustom: true,
                    hasLookahead: !!res.hasLookahead,
                    entries
                });
            } else if (f.kind === 'indicator') {
                const arr = isShort ? res.sellIndices : res.buyIndices;
                if (Array.isArray(arr) && arr.length) {
                    const entries = arr.filter(idx => Number.isInteger(idx) && idx >= 0 && idx < state.candles.length);
                    sets.push({
                        id: `cf_${f.id}_${isShort ? 's' : 'b'}`,
                        name: `🧩 [도서관] ${f.name} (${isShort ? (res.sellLabel || '매도') : (res.buyLabel || '매수')})`,
                        active: true,
                        isCustom: true,
                        hasLookahead: !!res.hasLookahead,
                        entries
                    });
                }
            }
        });
        return sets;
    }

    function getCompactSummary() {
        const V = window.ChartFormulaVault;
        if (!V) return { activeCount: 0, names: [], lines: [], summaryLine: '' };
        const actives = V.getActiveFormulas().filter(f => !V.isHidden(f.id));
        const names = actives.map(f => f.name);
        const lines = actives.map(f => {
            const res = state.results.get(f.id);
            if (f.kind === 'signal') {
                const hits = res && res.ok && Array.isArray(res.indices) ? res.indices.length : 0;
                const lastIdxHit = hits > 0 ? res.indices[hits - 1] : -1;
                const lastHit = lastIdxHit >= 0 ? state.candles[lastIdxHit] : null;
                // [v243 Z22] Mask real date in PNG KPI #4 during Blind Replay
                const isBlindSum = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                const lastHitLabel = lastHit ? (isBlindSum ? `Bar #${lastIdxHit + 1}` : fmtAxisDate(lastHit.time, isIntradayTf(state.tf))) : '';
                return `${f.name} [${f.side === 'sell' ? '매도신호' : '매수신호'}]: 총 ${hits}회 포착${lastHit ? ` (최근 ${lastHitLabel})` : ''}`;
            }
            if (f.kind === 'shading') {
                return `${f.name} [강세/약세 배경음영]`;
            }
            if (f.kind === 'barcolor') {
                const lastIdx = state.candles.length - 1;
                let curRule = '-';
                if (res && res.ok && Array.isArray(res.rules) && lastIdx >= 0) {
                    const hit = res.rules.find(r => r.values && r.values[lastIdx] !== 0 && Number.isFinite(r.values[lastIdx]));
                    if (hit) curRule = hit.name;
                }
                return `${f.name} [캔들색칠]: 현재=${curRule}`;
            }
            const vals = (res && res.ok && res.plots) ? res.plots.slice(0, 3).map(pl => {
                const v = pl.values[pl.values.length - 1];
                return `${pl.name}=${fmtNum(v)}`;
            }).join(', ') : '-';
            return `${f.name} [${f.scale === 'osc' ? '하단 오실레이터' : '본차트 오버레이'}]: ${vals}`;
        });
        return {
            activeCount: actives.length,
            names,
            lines,
            summaryLine: names.length ? `커스텀 ${names.length}종: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` 외 ${names.length - 3}` : ''}` : ''
        };
    }

    function getBottomAnalysisData() {
        const V = window.ChartFormulaVault;
        if (!V || !state.candles.length) return { activeCount: 0, engines: [], levels: [], allSignals: [], signals: [] };
        const actives = V.getActiveFormulas().filter(f => !V.isHidden(f.id));
        if (!actives.length) return { activeCount: 0, engines: [], levels: [], allSignals: [], signals: [] };

        const n = state.candles.length;
        const lastIdx = n - 1;
        const lastBar = state.candles[lastIdx];
        const lastClose = lastBar ? Number(lastBar.close) : NaN;
        const intra = isIntradayTf(state.tf);
        const fmtPxLocal = (p) => {
            const v = Number(p);
            if (!Number.isFinite(v)) return '-';
            if (state.isOverseas) return v >= 100 ? `$${v.toFixed(2)}` : (v < 1 ? `$${v.toFixed(4)}` : `$${v.toFixed(3)}`);
            const abs = Math.abs(v);
            if (abs > 0 && abs < 0.1) return `${v.toFixed(5)}원`;
            if (abs > 0 && abs < 10) return `${v.toFixed(4)}원`;
            if (abs > 0 && abs < 1000) return `${v.toFixed(2)}원`;
            return `${Math.round(v).toLocaleString()}원`;
        };
        const fmtDateStr = (t) => {
            if (t == null) return '';
            if (typeof t === 'string') return t.slice(0, 10);
            if (typeof t === 'object' && t.year) return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
            const num = Number(t);
            if (!Number.isFinite(num)) return '';
            const ms = num > 1e12 ? num : num * 1000;
            const d = new Date(ms + 9 * 3600 * 1000);
            const ymd = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
            if (!intra) return ymd;
            return `${ymd} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
        };

        const engines = [];
        const levels = [];
        const allSignals = [];

        actives.forEach(f => {
            const res = state.results.get(f.id);
            if (!res || !res.ok) return;
            const ef = getEffectiveFormula(f);
            const dynName = resolveDynamicFormulaName(ef, ef.params) || f.name;
            const engId = `cf_${f.id}`;
            const icon = f.kind === 'signal' ? '🎯' : (f.kind === 'barcolor' ? '🎨' : (f.kind === 'shading' ? '🌗' : (f.scale === 'osc' ? '📊' : '📚')));

            let bias = 'neutral';
            let statusText = '중립 관찰';
            let keyLevelsText = '-';
            let sigCnt = 0;

            if (f.kind === 'signal' && Array.isArray(res.indices)) {
                const dir = res.side === 'sell' ? -1 : 1;
                bias = dir > 0 ? 'bull' : 'bear';
                sigCnt = res.indices.length;
                statusText = sigCnt > 0 ? `${dir > 0 ? '매수' : '매도'} ${sigCnt}회 포착` : '포착 대기';
                const lastHitIdx = sigCnt > 0 ? res.indices[sigCnt - 1] : -1;
                const hitBar = lastHitIdx >= 0 ? state.candles[lastHitIdx] : null;
                const isBlindBt = !!(document.body && document.body.classList.contains('tv2-replay-blind'));
                keyLevelsText = hitBar ? `최근 ${isBlindBt ? `Bar #${lastHitIdx + 1}` : fmtDateStr(hitBar.time)} · ${fmtPxLocal(hitBar.close)}` : '최근 포착 없음';
                res.indices.forEach(idx => {
                    const bar = state.candles[idx];
                    if (!bar) return;
                    allSignals.push({
                        idx,
                        time: bar.time,
                        timeText: fmtDateStr(bar.time),
                        price: bar.close,
                        priceText: fmtPxLocal(bar.close),
                        dir,
                        engineId: engId,
                        engineIcon: icon,
                        engineName: dynName,
                        badgeText: `${dynName} (${dir > 0 ? '매수' : '매도'})`,
                        logic: f.desc || '보조지표 도서관 신호'
                    });
                });
            } else if (f.kind === 'barcolor' && Array.isArray(res.rules)) {
                const hit = res.rules.find(r => r.values && r.values[lastIdx] !== 0 && Number.isFinite(r.values[lastIdx]));
                statusText = hit ? hit.name : '일반 캔들 구간';
                keyLevelsText = hit && hit.tip ? String(hit.tip).slice(0, 48) : `캔들 색칠 규칙 ${res.rules.length}단계`;
                if (hit && /상승|강세|매수|가속|돌파/.test(hit.name)) bias = 'bull';
                else if (hit && /하락|약세|매도|경고|이탈/.test(hit.name)) bias = 'bear';
            } else if (f.kind === 'shading') {
                const isBull = !!(res.bull && res.bull[lastIdx] !== 0 && Number.isFinite(res.bull[lastIdx]));
                const isBear = !!(res.bear && res.bear[lastIdx] !== 0 && Number.isFinite(res.bear[lastIdx]));
                bias = isBull ? 'bull' : (isBear ? 'bear' : 'neutral');
                statusText = isBull ? '강세 국면' : (isBear ? '약세 국면' : '중립 구간');
                keyLevelsText = isBull ? '강세 배경음영 활성' : (isBear ? '약세 배경음영 활성' : '중립 관찰 구간');
            } else if (f.kind === 'indicator' && Array.isArray(res.plots)) {
                const readouts = res.plots.slice(0, 3).map(pl => {
                    const v = pl.values ? pl.values[lastIdx] : NaN;
                    const pName = resolveDynamicPlotName(ef, pl, ef.params) || pl.name || '선';
                    return `${pName} ${res.scale === 'price' ? fmtPxLocal(v) : fmtNum(v)}`;
                });
                keyLevelsText = readouts.join(' · ') || '-';
                const lastBuy = Array.isArray(res.buyIndices) && res.buyIndices.length ? res.buyIndices[res.buyIndices.length - 1] : -1;
                const lastSell = Array.isArray(res.sellIndices) && res.sellIndices.length ? res.sellIndices[res.sellIndices.length - 1] : -1;
                if (lastBuy >= 0 || lastSell >= 0) {
                    if (lastBuy > lastSell) { bias = 'bull'; statusText = '강세 우위'; }
                    else if (lastSell > lastBuy) { bias = 'bear'; statusText = '약세 경계'; }
                } else if (res.plots.length > 0 && res.plots[0].values) {
                    const v0 = res.plots[0].values[lastIdx];
                    if (Number.isFinite(v0)) {
                        if (res.scale === 'price' && Number.isFinite(lastClose)) {
                            bias = lastClose >= v0 ? 'bull' : 'bear';
                            statusText = lastClose >= v0 ? '기준선 상회' : '기준선 하회';
                        } else {
                            const has50 = Array.isArray(f.baselines) && f.baselines.some(b => Number(typeof b === 'number' ? b : (b && b.value)) === 50);
                            const mid = has50 ? 50 : 0;
                            bias = v0 > mid ? 'bull' : (v0 < mid ? 'bear' : 'neutral');
                            statusText = v0 > mid ? '강세 우위' : (v0 < mid ? '약세 경계' : '중립 관찰');
                        }
                    }
                }
                const pushIndSigs = (arr, dir, lbl) => {
                    if (!Array.isArray(arr) || !arr.length) return;
                    sigCnt += arr.length;
                    arr.forEach(idx => {
                        const bar = state.candles[idx];
                        if (!bar) return;
                        allSignals.push({
                            idx,
                            time: bar.time,
                            timeText: fmtDateStr(bar.time),
                            price: bar.close,
                            priceText: fmtPxLocal(bar.close),
                            dir,
                            engineId: engId,
                            engineIcon: icon,
                            engineName: dynName,
                            badgeText: `${dynName} · ${lbl}`,
                            logic: f.desc || '보조지표 도서관 신호'
                        });
                    });
                };
                pushIndSigs(res.buyIndices, 1, res.buyLabel || '매수');
                pushIndSigs(res.sellIndices, -1, res.sellLabel || '매도');
            }

            engines.push({
                id: engId,
                icon,
                name: dynName,
                summary: keyLevelsText,
                bias: bias === 'bull' ? 1 : (bias === 'bear' ? -1 : 0),
                signalCount: sigCnt
            });
            levels.push({
                engineId: engId,
                icon,
                name: dynName,
                bias,
                statusText,
                keyLevelsText,
                detailText: f.desc || ''
            });
        });

        return {
            activeCount: engines.length,
            engines,
            levels,
            allSignals,
            signals: allSignals.slice(-30)
        };
    }

    // [v181 U-04] Zero-recompute cursor readout for Workspace Pro Data Window (reads already-computed state.results at barIdx)
    function getReadoutValuesAt(barIdx) {
        const out = [];
        if (!window.ChartFormulaVault || typeof window.ChartFormulaVault.getActiveFormulas !== 'function') return out;
        const n = Array.isArray(state.candles) ? state.candles.length : 0;
        if (!n) return out;
        const idx = (Number.isInteger(barIdx) && barIdx >= 0 && barIdx < n) ? barIdx : (n - 1);
        const activeFs = window.ChartFormulaVault.getActiveFormulas().filter(f => f && !window.ChartFormulaVault.isHidden(f.id));
        const fmtVal = (v, isOverlay) => {
            if (!Number.isFinite(v)) return '-';
            if (isOverlay && typeof window.dajavataFormatAssetPrice === 'function' && state.stock) {
                return window.dajavataFormatAssetPrice(v, state.stock.code, state.stock.market);
            }
            const a = Math.abs(v);
            if (a >= 1000) return Math.round(v).toLocaleString('ko-KR');
            if (a >= 10) return v.toFixed(2);
            if (a >= 0.1) return v.toFixed(3);
            return v.toFixed(4);
        };
        activeFs.forEach(f => {
            const res = state.results.get(f.id);
            if (!res) {
                out.push({ id: f.id, name: f.name || f.id, kind: f.kind, valueText: 'ON', color: '' });
                return;
            }
            // [v202 P1-11] Match actual ChartFormulaVault / evaluateFormula schemas for overlay indicators, signals & barcolor rules
            const isOverlay = f.kind === 'overlay' || f.kind === 'band' || (f.kind === 'indicator' && f.scale !== 'osc');
            let valTxt = 'ON';
            let col = '';
            const isArrLike = (a) => Array.isArray(a) || ArrayBuffer.isView(a);
            const isTruthyAt = (a, i) => {
                if (!isArrLike(a) || i < 0 || i >= a.length) return false;
                const v = Number(a[i]);
                return Number.isFinite(v) && v !== 0;
            };
            if (Array.isArray(res.plots) && res.plots.length) {
                const parts = [];
                res.plots.slice(0, 3).forEach(pl => {
                    const arr = pl && pl.values;
                    const v = isArrLike(arr) && idx < arr.length ? Number(arr[idx]) : NaN;
                    if (Number.isFinite(v)) {
                        if (!col && pl.color) col = pl.color;
                        parts.push(fmtVal(v, isOverlay));
                    }
                });
                if (parts.length) valTxt = parts.join(' / ');
            } else if (f.kind === 'signal') {
                let isBuy = isTruthyAt(res.buy, idx);
                let isSell = isTruthyAt(res.sell, idx);
                if (!isBuy && !isSell) {
                    const fired = isTruthyAt(res.series, idx)
                        || (Array.isArray(res.indices) && res.indices.includes(idx));
                    if (fired) {
                        const side = String(res.side || f.side || 'buy').toLowerCase();
                        if (side === 'sell' || side === 'short') isSell = true;
                        else isBuy = true;
                    }
                }
                valTxt = isBuy ? '▲ 매수신호' : (isSell ? '▼ 매도신호' : '대기');
                col = isBuy ? '#10b981' : (isSell ? '#ef4444' : '');
            } else if (f.kind === 'shading') {
                const isBull = isTruthyAt(res.bull, idx);
                const isBear = isTruthyAt(res.bear, idx);
                valTxt = isBull ? '▲ 강세구간' : (isBear ? '▼ 약세구간' : '중립');
                col = isBull ? '#10b981' : (isBear ? '#ef4444' : '');
            } else if (f.kind === 'barcolor') {
                if (Array.isArray(res.ruleHits)) {
                    const hit = res.ruleHits[idx];
                    if (hit && hit.label) {
                        valTxt = hit.label;
                        col = hit.color || '';
                    } else {
                        valTxt = '중립';
                    }
                } else if (Array.isArray(res.rules) && res.rules.length) {
                    let matchedRule = null;
                    for (let ri = 0; ri < res.rules.length; ri++) {
                        const rule = res.rules[ri];
                        if (rule && isTruthyAt(rule.values, idx)) {
                            matchedRule = rule;
                            break;
                        }
                    }
                    if (matchedRule) {
                        valTxt = matchedRule.name || '강조';
                        col = matchedRule.color || '';
                    } else {
                        valTxt = '중립';
                    }
                } else {
                    valTxt = '중립';
                }
            }
            out.push({ id: f.id, name: f.name || f.id, kind: f.kind, valueText: valTxt, color: col });
        });
        return out;
    }

    function closeAllModals() {
        closeActiveModal();
        closeParamPop();
    }

    window.addEventListener('dajavata:candle-colors-changed', () => {
        if (state.seriesRef) applyHollowCandleMode(state.seriesRef);
        updateLegendLiveReadout(state.hoverTime);
    });

    window.ChartFormulaStudio = {
        VERSION: '3.8.0',
        isOwnerStudio,
        closeAllModals,
        bindToolbar,
        onCandlesLoaded,
        applyHollowCandleMode,
        renderLegendRibbon,
        openBarcolorGuideModal,
        updateLegendLiveReadout,
        drawBackground,
        drawOnCanvas,
        syncCrosshairTime,
        refreshTheme,
        openSearchModal,
        openEditorModal,
        renderVaultPage,
        recomputeAllActive,
        getTimelineSignals,
        getBacktestEntrySets,
        getBottomAnalysisData,
        getCompactSummary,
        getReadoutValuesAt,
        _debugState: state
    };
})();
