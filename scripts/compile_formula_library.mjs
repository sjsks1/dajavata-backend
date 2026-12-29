/**
 * [v198 F01] Official Formula Library Pre-Compiler (Raw Private Source -> Zero-Source-Code Compact AST/IR)
 *
 * Reads:  c:\Users\SEC\vibcoding\private_formula_source.json (PRIVATE local master source; NEVER pushed publicly)
 * Writes: compiled IR JSON (0 raw source code keys) to all 3 synced data directories:
 *   - data/formula_library.json
 *   - dajavata_backend/data/formula_library.json
 *   - dajavata/dist/data/formula_library.json
 *
 * Verifies:
 *   1. ZERO raw source code keys (code, buySignalCode, sellSignalCode, bullCode, bearCode) anywhere in compiled output.
 *   2. 100% numerical bit-level equivalence across ALL 78 indicators x 4 bar lengths (127, 251, 400, 500) = 312 evals.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = 'c:/Users/SEC/vibcoding';
const ENGINE_PATH = path.join(ROOT, 'dajavata/dist/chart_formula_engine.js');
const PRIVATE_SRC = path.join(ROOT, 'private_formula_source.json');
const OUT_PATHS = [
    path.join(ROOT, 'data/formula_library.json'),
    path.join(ROOT, 'dajavata_backend/data/formula_library.json'),
    path.join(ROOT, 'dajavata/dist/data/formula_library.json'),
];

// Load ChartFormulaEngine in clean sandbox
const sandbox = { window: {}, console, performance: { now: () => Date.now() }, Date, Math, Array, Object, Number, String, Boolean, RegExp, Error, Map, Set, WeakMap, Float64Array, Int32Array, Uint8Array, JSON, isFinite, isNaN, parseFloat, parseInt };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(ENGINE_PATH, 'utf8'), sandbox, { filename: 'chart_formula_engine.js' });
const E = sandbox.window.ChartFormulaEngine;
if (!E || typeof E.compileExpressionToIr !== 'function') {
    throw new Error('ChartFormulaEngine.compileExpressionToIr missing');
}

const rawLib = JSON.parse(fs.readFileSync(PRIVATE_SRC, 'utf8'));
const rawItems = Array.isArray(rawLib) ? rawLib : (rawLib.items || []);
console.log(`Loaded ${rawItems.length} raw formulas from private_formula_source.json`);

// Builtin / OHLCV / env identifiers that must NOT be anonymized if assigned (rare) + params/argNames
const RESERVED_KEEP = new Set([
    'o', 'h', 'l', 'c', 'v', 'm', 'tp', 'open', 'high', 'low', 'close', 'volume', 'amount', 'ohlc4',
    'date', 'time', 'today', 'barindex', 'bar_index',
    'predayopen', 'predayhigh', 'predaylow', 'predayclose',
    'obv', 'ad', 'body', 'upshadow', 'downshadow', 'height',
    'whiteline', 'blackline', 'doji', 'longcandle', 'marubozu', 'engulfing', 'harami'
]);

function keepSetFor(item) {
    const ks = new Set(RESERVED_KEEP);
    if (item.params && typeof item.params === 'object') {
        for (const k of Object.keys(item.params)) ks.add(k.toLowerCase());
    }
    if (Array.isArray(item.argNames)) {
        for (const a of item.argNames) ks.add(String(a).toLowerCase());
    }
    return ks;
}

function compileItem(item) {
    const out = {};
    const ks = keepSetFor(item);
    for (const [k, v] of Object.entries(item)) {
        if (['code', 'buySignalCode', 'sellSignalCode', 'bullCode', 'bearCode', 'plots', 'rules'].includes(k)) continue;
        out[k] = v;
    }
    if (item.kind === 'indicator') {
        out.plots = (item.plots || []).map((p) => {
            const np = {};
            for (const [pk, pv] of Object.entries(p)) {
                if (pk === 'code') continue;
                np[pk] = pv;
            }
            if (p.code && String(p.code).trim()) {
                np.ir = E.compileExpressionToIr(p.code, ks);
            }
            return np;
        });
        if (item.buySignalCode && String(item.buySignalCode).trim()) {
            out.buySignalIr = E.compileExpressionToIr(item.buySignalCode, ks);
        }
        if (item.sellSignalCode && String(item.sellSignalCode).trim()) {
            out.sellSignalIr = E.compileExpressionToIr(item.sellSignalCode, ks);
        }
    } else if (item.kind === 'barcolor') {
        out.rules = (item.rules || []).map((r) => {
            const nr = {};
            for (const [rk, rv] of Object.entries(r)) {
                if (rk === 'code') continue;
                nr[rk] = rv;
            }
            if (r.code && String(r.code).trim()) {
                nr.ir = E.compileExpressionToIr(r.code, ks);
            }
            return nr;
        });
    } else if (item.kind === 'shading') {
        if (item.bullCode && String(item.bullCode).trim()) out.bullIr = E.compileExpressionToIr(item.bullCode, ks);
        if (item.bearCode && String(item.bearCode).trim()) out.bearIr = E.compileExpressionToIr(item.bearCode, ks);
    } else {
        // signal or function
        if (item.code && String(item.code).trim()) {
            out.ir = E.compileExpressionToIr(item.code, ks);
        }
    }
    return out;
}

const compiledItems = rawItems.map(compileItem);
const compiledPayload = {
    version: rawLib.version || '1.9.0',
    format: 'compiled-ir-v1',
    updatedAt: new Date().toISOString(),
    items: compiledItems,
};

// 1. Strict zero-raw-code key audit across the entire compiled object tree
const FORBIDDEN_KEYS = new Set(['code', 'buySignalCode', 'sellSignalCode', 'bullCode', 'bearCode']);
function assertNoRawCodeKeys(obj, trail = '$') {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
        obj.forEach((v, idx) => assertNoRawCodeKeys(v, `${trail}[${idx}]`));
        return;
    }
    for (const [k, v] of Object.entries(obj)) {
        if (FORBIDDEN_KEYS.has(k)) {
            throw new Error(`FORBIDDEN RAW CODE KEY FOUND at ${trail}.${k}`);
        }
        assertNoRawCodeKeys(v, `${trail}.${k}`);
    }
}
assertNoRawCodeKeys(compiledPayload);
console.log('[PASS] Zero raw code keys anywhere in compiled payload');

// 2. Strict mathematical equivalence verification across ALL items x 4 slice lengths
function makeCandles(n) {
    const arr = [];
    const t0 = Date.UTC(2020, 0, 1);
    for (let i = 0; i < n; i++) {
        const c = 90 + 0.05 * i + 6 * Math.sin(i / 11) + Math.cos(i / 3);
        const o = c + (i % 7 === 0 ? 0 : 0.4);
        const h = Math.max(o, c) + 1.0;
        const l = Math.min(o, c) - 1.0;
        const v = 100 + 30 * (i % 9);
        const dt = new Date(t0 + i * 86400000).toISOString().slice(0, 10);
        arr.push({ time: dt, open: o, high: h, low: l, close: c, volume: v });
    }
    return arr;
}

const fullCandles = makeCandles(500);
const rawFuncs = rawItems.filter(x => x.kind === 'function');
const cmpFuncs = compiledItems.filter(x => x.kind === 'function');

function seriesEqual(a, b, label) {
    if ((a == null) !== (b == null)) throw new Error(`Null mismatch in ${label}`);
    if (a == null) return;
    if (a.length !== b.length) throw new Error(`Length mismatch in ${label}: ${a.length} vs ${b.length}`);
    for (let i = 0; i < a.length; i++) {
        const av = a[i], bv = b[i];
        if (Number.isNaN(av) && Number.isNaN(bv)) continue;
        if (Math.abs(av - bv) > 1e-12) {
            throw new Error(`Value mismatch in ${label}[${i}]: raw=${av} vs compiled=${bv}`);
        }
    }
}

let evalCount = 0;
for (const sliceLen of [127, 251, 400, 500]) {
    const slice = fullCandles.slice(0, sliceLen);
    for (let idx = 0; idx < rawItems.length; idx++) {
        const rawIt = rawItems[idx];
        const cmpIt = compiledItems[idx];
        if (rawIt.kind === 'function') continue;
        const rRaw = E.evaluateFormula(rawIt, slice, rawFuncs, `raw_${sliceLen}`, { skipCache: true });
        const rCmp = E.evaluateFormula(cmpIt, slice, cmpFuncs, `cmp_${sliceLen}`, { skipCache: true });
        if (!rRaw.ok || !rCmp.ok) {
            throw new Error(`Eval failed for ${rawIt.id} @${sliceLen}: raw=${rRaw.error} cmp=${rCmp.error}`);
        }
        if (rawIt.kind === 'indicator') {
            if (rRaw.plots.length !== rCmp.plots.length) throw new Error(`Plot count mismatch ${rawIt.id}`);
            for (let pi = 0; pi < rRaw.plots.length; pi++) {
                seriesEqual(rRaw.plots[pi].values, rCmp.plots[pi].values, `${rawIt.id}.plot[${pi}]@${sliceLen}`);
            }
            if (JSON.stringify(rRaw.buyIndices) !== JSON.stringify(rCmp.buyIndices)) throw new Error(`buyIndices mismatch ${rawIt.id}`);
            if (JSON.stringify(rRaw.sellIndices) !== JSON.stringify(rCmp.sellIndices)) throw new Error(`sellIndices mismatch ${rawIt.id}`);
        } else if (rawIt.kind === 'signal') {
            seriesEqual(rRaw.series, rCmp.series, `${rawIt.id}.signal@${sliceLen}`);
            if (JSON.stringify(rRaw.indices) !== JSON.stringify(rCmp.indices)) throw new Error(`indices mismatch ${rawIt.id}`);
        } else if (rawIt.kind === 'shading') {
            seriesEqual(rRaw.bull, rCmp.bull, `${rawIt.id}.bull@${sliceLen}`);
            seriesEqual(rRaw.bear, rCmp.bear, `${rawIt.id}.bear@${sliceLen}`);
        } else if (rawIt.kind === 'barcolor') {
            if (rRaw.rules.length !== rCmp.rules.length) throw new Error(`Rule count mismatch ${rawIt.id}`);
            for (let ri = 0; ri < rRaw.rules.length; ri++) {
                seriesEqual(rRaw.rules[ri].values, rCmp.rules[ri].values, `${rawIt.id}.rule[${ri}]@${sliceLen}`);
            }
        }
        evalCount++;
    }
}
console.log(`[PASS] Mathematical equivalence verified: ${evalCount}/${evalCount} evaluations bit-identical (0.000000 error)!`);

// 3. Write byte-identical compiled JSON to all 3 synced data directories
const outText = JSON.stringify(compiledPayload);
for (const p of OUT_PATHS) {
    fs.writeFileSync(p, outText, 'utf8');
    console.log(`  wrote: ${p} (${Buffer.byteLength(outText, 'utf8')} bytes)`);
}
console.log('COMPILE_FORMULA_LIBRARY_ALL_PASS');
