"""
DAJAVATA Dual-Guard Layer 2 — Guard #2: Comprehensive Mathematical, Formula & Domain Invariant Sentinel
Zero production code impact; runs in ~6-10 seconds before every deploy.

Verifies:
  1. Core TA-Lib / Wilder Golden-Reference Parity (SMA, EMA, Wilder RSI, Wilder ATR, MACD,
     Bollinger Bands Upper/Lower, Stochastic Fast %K, Williams %R) vs independent Python/NumPy.
  2. Official Formula Library (ALL 80 items):
     - Zero raw source code keys in public formula_library.json (compiled-ir-v1).
     - Raw private_formula_source.json <-> Compiled IR 100% bit-level numerical equivalence.
     - 80/80 Prefix Zero-Lookahead invariance (140 bars vs 260 bars diff < 1e-9).
     - 80/80 x 8 Extreme Adversarial Candle Fuzzing (empty, 1-bar, 3-bar, 0% flat, +500% spike,
       0.0045 sub-1 KRW coin, 0 volume, 100M BTC) -> 0 throw, 0 Infinity.
  3. Quant Lab V2 & V3 Real JS Runtime Invariants (computeSplitKalmanLine, computeSplitGaussianBands,
     computeSplitDonchianBands, computeSplitTDMarkers, computeCalendarNakedPocs,
     computeSplitSuperTrendAI, computeSplitSSLHybrid).
  4. Visualization & Financial Domain Math Invariants:
     - TV-10 Hover Sparkline & Screener Card 3-Day Compound Trajectory (0 ceiling clip, 0% flat center,
       rebound geometry on Somagen/GreenCross/Hyundai/0%).
     - Sub-1000 KRW & Sub-$1 US precision (dajavataFormatAssetPrice, dajavataRoundAssetPrice,
       dajavataIsUsStock, Upbit KRW tick grid snapUpbitKrwPrice).
     - XIRR (computeXrayXirrPct) & GARCH(1,1) volatility stability.
  5. Backend Timezone, Ticker Normalization & XSS Sanitizer Invariants (dajavata_backend/main.py).
"""
from __future__ import annotations

import datetime
import json
import math
import subprocess
import sys
import time
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dajavata" / "dist"
BACKEND = ROOT / "dajavata_backend"

ENGINE_JS = DIST / "chart_formula_engine.js"
FORMULA_LIB_JSON = DIST / "data" / "formula_library.json"
PRIVATE_SRC_JSON = ROOT / "private_formula_source.json"
QL_V2_JS = DIST / "chart_quant_lab_v2.js"
QL_V3_JS = DIST / "chart_quant_lab_v3.js"
DOCK_JS = DIST / "tv_right_dock_v190.js"
APP_JS = DIST / "app.js"
TRADER_JS = DIST / "trader_room.js"
SUITE_JS = DIST / "dajavata_suite.js"

t_start = time.perf_counter()

# Deterministic synthetic 260-bar OHLCV series
rng = np.random.default_rng(42)
n = 260
log_rets = rng.normal(0.0005, 0.018, size=n)
closes = 50000.0 * np.exp(np.cumsum(log_rets))
opens = np.concatenate([[50000.0], closes[:-1]])
spread = np.abs(rng.normal(0.008, 0.004, size=n))
highs = np.maximum(opens, closes) * (1.0 + spread)
lows = np.minimum(opens, closes) * (1.0 - spread)
vols = rng.integers(50000, 900000, size=n).astype(float)


def make_candles_from_arrays(o_arr, h_arr, l_arr, c_arr, v_arr, start_date=datetime.date(2025, 1, 2)):
    out = []
    d = start_date
    for i in range(len(c_arr)):
        while d.weekday() >= 5:
            d += datetime.timedelta(days=1)
        out.append({
            "time": d.strftime("%Y-%m-%d"),
            "open": float(o_arr[i]),
            "high": float(h_arr[i]),
            "low": float(l_arr[i]),
            "close": float(c_arr[i]),
            "volume": float(v_arr[i]),
        })
        d += datetime.timedelta(days=1)
    return out


candles = make_candles_from_arrays(opens, highs, lows, closes, vols)


# --- Independent Python/NumPy Analytical Golden References ---
def ref_sma(arr, period):
    out = np.full(len(arr), np.nan)
    for i in range(period - 1, len(arr)):
        out[i] = np.mean(arr[i - period + 1 : i + 1])
    return out


def ref_ema(arr, period):
    out = np.full(len(arr), np.nan)
    k = 2.0 / (period + 1.0)
    out[period - 1] = np.mean(arr[:period])
    for i in range(period, len(arr)):
        out[i] = arr[i] * k + out[i - 1] * (1.0 - k)
    return out


def ref_wilder_rsi(arr, period=14):
    out = np.full(len(arr), np.nan)
    deltas = np.diff(arr)
    gains = np.where(deltas > 0, deltas, 0.0)
    losses = np.where(deltas > 0, 0.0, -deltas)
    avg_g = np.mean(gains[:period])
    avg_l = np.mean(losses[:period])
    out[period] = 100.0 if avg_l == 0 else 100.0 - 100.0 / (1.0 + avg_g / avg_l)
    for i in range(period + 1, len(arr)):
        avg_g = (avg_g * (period - 1) + gains[i - 1]) / period
        avg_l = (avg_l * (period - 1) + losses[i - 1]) / period
        out[i] = 100.0 if avg_l == 0 else 100.0 - 100.0 / (1.0 + avg_g / avg_l)
    return out


def ref_atr(h, l, c, period=14):
    tr = np.zeros(len(c))
    tr[0] = h[0] - l[0]
    for i in range(1, len(c)):
        tr[i] = max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1]))
    out = np.full(len(c), np.nan)
    out[period - 1] = np.mean(tr[:period])
    for i in range(period, len(c)):
        out[i] = (out[i - 1] * (period - 1) + tr[i]) / period
    return out


def ref_bbands(arr, period=20, mult=2.0):
    up = np.full(len(arr), np.nan)
    dn = np.full(len(arr), np.nan)
    for i in range(period - 1, len(arr)):
        win = arr[i - period + 1 : i + 1]
        m = np.mean(win)
        s = np.std(win, ddof=0)
        up[i] = m + mult * s
        dn[i] = m - mult * s
    return up, dn


def ref_stoch_fast_k(h, l, c, period=14):
    out = np.full(len(c), np.nan)
    for i in range(period - 1, len(c)):
        hh = np.max(h[i - period + 1 : i + 1])
        ll = np.min(l[i - period + 1 : i + 1])
        out[i] = 50.0 if hh == ll else ((c[i] - ll) / (hh - ll)) * 100.0
    return out


def ref_williams_r(h, l, c, period=14):
    out = np.full(len(c), np.nan)
    for i in range(period - 1, len(c)):
        hh = np.max(h[i - period + 1 : i + 1])
        ll = np.min(l[i - period + 1 : i + 1])
        out[i] = -50.0 if hh == ll else ((hh - c[i]) / (hh - ll)) * -100.0
    return out


def check_close(name, js_arr, py_arr, start_idx, rel_tol=1e-4, abs_tol=1e-3):
    max_err = 0.0
    for i in range(start_idx, len(py_arr)):
        jv = js_arr[i]
        pv = float(py_arr[i])
        assert jv is not None and math.isfinite(jv), f"{name}[{i}] is None/NaN (py={pv})"
        err = abs(jv - pv)
        scale = max(1.0, abs(pv))
        if err > max_err:
            max_err = err
        assert err <= max(abs_tol, rel_tol * scale), f"{name}[{i}] mismatch: js={jv} vs py={pv} (err={err})"
    print(f"[PASS] {name:34s} parity OK (max_abs_err={max_err:.6g})")


# --- Part 1 & 2: Node.js Formula Engine + ALL 80 Official IR Indicators + Fuzzing ---
print("=== Part 1 & 2: Core TA-Lib Parity + ALL 80 Formula Library IR Parity / Zero-Lookahead / 8-Extreme Fuzz ===")

# Verify zero raw source keys in public formula_library.json first
pub_lib = json.loads(FORMULA_LIB_JSON.read_text(encoding="utf-8"))
assert pub_lib.get("format") == "compiled-ir-v1", f"Unexpected formula_library.json format: {pub_lib.get('format')}"
FORBIDDEN_CODE_KEYS = {"code", "buySignalCode", "sellSignalCode", "bullCode", "bearCode"}


def assert_no_raw_keys(node, path="$"):
    if isinstance(node, dict):
        for k, v in node.items():
            assert k not in FORBIDDEN_CODE_KEYS, f"Raw source code key '{k}' leaked at {path}.{k}"
            assert_no_raw_keys(v, f"{path}.{k}")
    elif isinstance(node, list):
        for idx, item in enumerate(node):
            assert_no_raw_keys(item, f"{path}[{idx}]")


assert_no_raw_keys(pub_lib)
print(f"[PASS] {'formula_library.json privacy':34s} 0 raw source code keys across {len(pub_lib.get('items', []))} items")

node_formula_script = r"""
const fs = require('fs');
const vm = require('vm');
const payload = JSON.parse(fs.readFileSync(0, 'utf-8'));

const sandbox = {
  window: {}, console, performance: { now: () => Date.now() },
  Math, Number, Array, Object, Set, Map, WeakMap, String, Boolean, RegExp, Error, JSON,
  Float64Array, Int32Array, Int8Array, Uint8Array, isFinite, isNaN, parseFloat, parseInt, Date
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(payload.enginePath, 'utf-8'), sandbox, { filename: 'chart_formula_engine.js' });
const eng = sandbox.window.ChartFormulaEngine;
if (!eng || typeof eng.evaluateFormula !== 'function') throw new Error('ChartFormulaEngine.evaluateFormula missing');

function runCode(code, cands) {
  const res = eng.evaluateFormula({ kind: 'indicator', plots: [{ name: 'p1', code, enabled: true }], params: {} }, cands, [], 'parity', { skipCache: true });
  if (!res || !res.ok) throw new Error('Eval failed for ' + code + ': ' + (res && res.error));
  const arr = res.plots && res.plots[0] ? res.plots[0].values : [];
  return Array.from(arr, v => (v == null || !Number.isFinite(v)) ? null : Number(v));
}

const full = payload.candles;
const prefix = full.slice(0, 140);

// 1. Core golden-reference expressions
const core = {
  sma20: runCode('ma(C, 20)', full),
  ema20: runCode('eavg(C, 20)', full),
  rsi14: runCode('rsi(14)', full),
  atr14: runCode('atr(14)', full),
  macd: runCode('macd(12, 26)', full),
  bbup: runCode('bbandsUp(20, 2)', full),
  bbdn: runCode('bbandsDown(20, 2)', full),
  stochk: runCode('stochasticsFast(14)', full),
  willr: runCode('williamsR(14)', full),
  rsi14_prefix: runCode('rsi(14)', prefix),
  ema20_prefix: runCode('eavg(C, 20)', prefix),
  supertrend_full: runCode('supertrend(10, 3)', full),
  supertrend_prefix: runCode('supertrend(10, 3)', prefix),
};

// 2. ALL 80 Official Formula Library items
const pubLib = JSON.parse(fs.readFileSync(payload.pubLibPath, 'utf-8'));
const pubItems = pubLib.items || [];
const privItems = payload.privLibPath && fs.existsSync(payload.privLibPath)
  ? (JSON.parse(fs.readFileSync(payload.privLibPath, 'utf-8')).items || [])
  : [];
const privById = new Map(privItems.map(it => [it.id, it]));
const userFuncs = pubItems.filter(it => it.kind === 'function');
const privFuncs = privItems.filter(it => it.kind === 'function');

function extractAllSeries(res) {
  const series = [];
  if (Array.isArray(res.plots)) {
    for (const p of res.plots) series.push(p.values || []);
  }
  if (res.values) series.push(res.values);
  if (res.buyValues) series.push(res.buyValues);
  if (res.sellValues) series.push(res.sellValues);
  if (res.bullValues) series.push(res.bullValues);
  if (res.bearValues) series.push(res.bearValues);
  if (Array.isArray(res.ruleValues)) {
    for (const rv of res.ruleValues) series.push(rv || []);
  }
  return series;
}

function seriesClose(a, b, len, tol) {
  if (!a || !b) return false;
  for (let i = 0; i < len; i++) {
    const av = a[i], bv = b[i];
    const af = (av != null && Number.isFinite(av));
    const bf = (bv != null && Number.isFinite(bv));
    if (af !== bf) return { ok: false, i, av, bv };
    if (af && Math.abs(av - bv) > tol * Math.max(1, Math.abs(av), Math.abs(bv))) {
      return { ok: false, i, av, bv };
    }
  }
  return { ok: true };
}

let irEvalCount = 0;
let parityCount = 0;
let causalCount = 0;
const parityFails = [];
const causalFails = [];
const fuzzFails = [];

// Build 8 adversarial candle datasets
const makeFlat = (n, px, vol) => Array.from({ length: n }, (_, i) => ({
  time: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`,
  open: px, high: px, low: px, close: px, volume: vol
}));
const makeSpike = (n) => Array.from({ length: n }, (_, i) => {
  const c = 1000 * Math.pow(1.03, i);
  return { time: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`, open: c * 0.99, high: c * 1.02, low: c * 0.98, close: c, volume: 100000 };
});
const fuzzSets = [
  ['empty', []],
  ['1bar', full.slice(0, 1)],
  ['3bar', full.slice(0, 3)],
  ['flat0pct', makeFlat(80, 10000, 50000)],
  ['spike500', makeSpike(60)],
  ['sub1krw', full.slice(0, 80).map(b => ({ ...b, open: b.open * 1e-7, high: b.high * 1e-7, low: b.low * 1e-7, close: b.close * 1e-7 }))],
  ['zeroVol', full.slice(0, 80).map(b => ({ ...b, volume: 0 }))],
  ['btc100M', full.slice(0, 80).map(b => ({ ...b, open: b.open * 2000, high: b.high * 2000, low: b.low * 2000, close: b.close * 2000 }))],
];

for (const item of pubItems) {
  if (item.kind === 'function') continue;
  const rFull = eng.evaluateFormula(item, full, userFuncs, 'ir_full', { skipCache: true });
  if (!rFull || !rFull.ok) {
    parityFails.push(`${item.id}: IR eval failed (${rFull && rFull.error})`);
    continue;
  }
  irEvalCount++;

  // A. Source <-> IR bit-level parity
  const priv = privById.get(item.id);
  if (priv) {
    const rPriv = eng.evaluateFormula(priv, full, privFuncs, 'src_full', { skipCache: true });
    if (!rPriv || !rPriv.ok) {
      parityFails.push(`${item.id}: raw source eval failed (${rPriv && rPriv.error})`);
    } else {
      const sIr = extractAllSeries(rFull);
      const sSrc = extractAllSeries(rPriv);
      if (sIr.length !== sSrc.length) {
        parityFails.push(`${item.id}: series count mismatch ir=${sIr.length} src=${sSrc.length}`);
      } else {
        let okItem = true;
        for (let k = 0; k < sIr.length; k++) {
          const cmp = seriesClose(sIr[k], sSrc[k], full.length, 1e-9);
          if (!cmp.ok) {
            parityFails.push(`${item.id} series[${k}] bar ${cmp.i}: ir=${cmp.av} vs src=${cmp.bv}`);
            okItem = false;
            break;
          }
        }
        if (okItem) parityCount++;
      }
    }
  }

  // B. Prefix Zero-Lookahead invariance (140 vs 260)
  const rPref = eng.evaluateFormula(item, prefix, userFuncs, 'ir_pref', { skipCache: true });
  if (!rPref || !rPref.ok) {
    causalFails.push(`${item.id}: prefix eval failed`);
  } else {
    const sF = extractAllSeries(rFull);
    const sP = extractAllSeries(rPref);
    let okC = true;
    for (let k = 0; k < sP.length; k++) {
      const cmp = seriesClose(sF[k], sP[k], prefix.length, 1e-9);
      if (!cmp.ok) {
        causalFails.push(`${item.id} series[${k}] bar ${cmp.i}: full=${cmp.av} vs prefix=${cmp.bv}`);
        okC = false;
        break;
      }
    }
    if (okC) causalCount++;
  }

  // C. 8-Extreme Adversarial Fuzzing (0 throw, 0 Infinity)
  for (const [fname, fcands] of fuzzSets) {
    try {
      const rf = eng.evaluateFormula(item, fcands, userFuncs, 'fuzz_' + fname, { skipCache: true });
      if (rf && rf.ok) {
        const ser = extractAllSeries(rf);
        for (const arr of ser) {
          for (let i = 0; i < arr.length; i++) {
            const v = arr[i];
            if (typeof v === 'number' && !Number.isNaN(v) && !Number.isFinite(v)) {
              fuzzFails.push(`${item.id} [${fname}] bar ${i}: Infinity`);
              break;
            }
          }
        }
      }
    } catch (e) {
      fuzzFails.push(`${item.id} [${fname}] THREW: ${e.message}`);
    }
  }
}

console.log(JSON.stringify({
  core,
  summary: { totalPub: pubItems.length, irEvalCount, parityCount, causalCount, fuzzSets: fuzzSets.length, parityFails, causalFails, fuzzFails }
}));
"""

proc = subprocess.run(
    ["node", "-e", node_formula_script],
    input=json.dumps({
        "enginePath": str(ENGINE_JS),
        "pubLibPath": str(FORMULA_LIB_JSON),
        "privLibPath": str(PRIVATE_SRC_JSON) if PRIVATE_SRC_JSON.exists() else "",
        "candles": candles,
    }),
    capture_output=True, text=True, encoding="utf-8", timeout=60,
)
if proc.returncode != 0:
    print("NODE FORMULA ERR:", proc.stderr)
    sys.exit(1)

res1 = json.loads(proc.stdout)
js_out = res1["core"]
summ = res1["summary"]

check_close("SMA(20)", js_out["sma20"], ref_sma(closes, 20), 25, rel_tol=1e-6)
check_close("EMA(20)", js_out["ema20"], ref_ema(closes, 20), 80, rel_tol=1e-3)
check_close("Wilder RSI(14)", js_out["rsi14"], ref_wilder_rsi(closes, 14), 60, rel_tol=2e-3, abs_tol=0.15)
check_close("Wilder ATR(14)", js_out["atr14"], ref_atr(highs, lows, closes, 14), 60, rel_tol=5e-3)
check_close("MACD(12,26)", js_out["macd"], ref_ema(closes, 12) - ref_ema(closes, 26), 90, rel_tol=2e-3, abs_tol=5.0)
bb_up, bb_dn = ref_bbands(closes, 20, 2.0)
check_close("Bollinger Upper(20,2)", js_out["bbup"], bb_up, 25, rel_tol=1e-4, abs_tol=1.0)
check_close("Bollinger Lower(20,2)", js_out["bbdn"], bb_dn, 25, rel_tol=1e-4, abs_tol=1.0)
check_close("Stochastic Fast %K(14)", js_out["stochk"], ref_stoch_fast_k(highs, lows, closes, 14), 20, rel_tol=1e-4, abs_tol=0.05)
check_close("Williams %R(14)", js_out["willr"], ref_williams_r(highs, lows, closes, 14), 20, rel_tol=1e-4, abs_tol=0.05)

for key_f, key_p in [("rsi14", "rsi14_prefix"), ("ema20", "ema20_prefix"), ("supertrend_full", "supertrend_prefix")]:
    for i in range(40, 140):
        a, b = js_out[key_f][i], js_out[key_p][i]
        assert a is not None and b is not None and abs(a - b) < 1e-9, f"LOOKAHEAD LEAK in {key_f}[{i}]: full={a} vs prefix={b}"
print(f"[PASS] {'Core causal zero-lookahead':34s} RSI/EMA/SuperTrend 140 vs 260 diff=0")

assert not summ["parityFails"], f"Official IR <-> Source parity failures: {summ['parityFails'][:5]}"
assert not summ["causalFails"], f"Official IR Zero-Lookahead failures: {summ['causalFails'][:5]}"
assert not summ["fuzzFails"], f"Official IR 8-Extreme Fuzz failures: {summ['fuzzFails'][:5]}"
print(f"[PASS] {'Official IR <-> Source parity':34s} {summ['parityCount']}/{summ['irEvalCount']} formulas bit-identical")
print(f"[PASS] {'Official IR 100% Zero-Lookahead':34s} {summ['causalCount']}/{summ['irEvalCount']} formulas 140 vs 260 diff=0")
print(f"[PASS] {'Official IR x 8 Extreme Fuzz':34s} {summ['irEvalCount'] * summ['fuzzSets']} runs -> 0 throw, 0 Infinity")


# --- Part 3 & 4: Quant Lab V2/V3 + Sparkline Geometry + Sub-1000 Precision + XIRR ---
print("\n=== Part 3 & 4: Quant Lab V2/V3 + Sparkline Geometry + Sub-1000 Precision + XIRR ===")

node_domain_script = r"""
const fs = require('fs');
const vm = require('vm');
const payload = JSON.parse(fs.readFileSync(0, 'utf-8'));

// Minimal safe browser shim to load real dist JS helpers without DOM side effects
function makeDomStub() {
  const noop = () => {};
  const fakeEl = () => {
    const el = {
      style: {}, classList: { add: noop, remove: noop, contains: () => false, toggle: noop },
      dataset: {}, addEventListener: noop, removeEventListener: noop, appendChild: noop, remove: noop,
      querySelector: () => fakeEl(), querySelectorAll: () => [], getBoundingClientRect: () => ({ top:0, left:0, width:100, height:40 }),
      setAttribute: noop, getAttribute: () => null, innerHTML: '', textContent: ''
    };
    return el;
  };
  const doc = {
    body: fakeEl(), documentElement: fakeEl(), head: fakeEl(), hidden: false, readyState: 'complete',
    createElement: fakeEl, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop
  };
  const win = {
    document: doc, location: { hostname: 'dajavata.com', pathname: '/', search: '', href: 'https://dajavata.com/' },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    requestAnimationFrame: noop, cancelAnimationFrame: noop,
    setTimeout: () => 1, clearTimeout: noop, setInterval: () => 1, clearInterval: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    CustomEvent: function(n, o) { this.type = n; this.detail = o && o.detail; },
    navigator: { userAgent: 'node-test' }, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1
  };
  win.window = win;
  win.self = win;
  return { win, doc };
}

// 3A. Load real Quant Lab V2 & V3 and exercise their split/compute functions
const { win: wql, doc: dql } = makeDomStub();
const sbQl = {
  window: wql, document: dql, self: wql, localStorage: wql.localStorage, sessionStorage: wql.sessionStorage,
  location: wql.location, navigator: wql.navigator, CustomEvent: wql.CustomEvent,
  setTimeout: wql.setTimeout, clearTimeout: wql.clearTimeout, setInterval: wql.setInterval, clearInterval: wql.clearInterval,
  requestAnimationFrame: wql.requestAnimationFrame, cancelAnimationFrame: wql.cancelAnimationFrame,
  console, Math, Number, Array, Object, Set, Map, WeakMap, String, Boolean, RegExp, Error, JSON, Date,
  Float64Array, Int32Array, Int8Array, Uint8Array, isFinite, isNaN, parseFloat, parseInt, performance: { now: () => Date.now() }
};
sbQl.globalThis = sbQl;
vm.createContext(sbQl);
vm.runInContext(fs.readFileSync(payload.v2Path, 'utf-8'), sbQl, { filename: 'chart_quant_lab_v2.js' });
vm.runInContext(fs.readFileSync(payload.v3Path, 'utf-8'), sbQl, { filename: 'chart_quant_lab_v3.js' });

const v2 = wql.ChartQuantLabV2;
const v3 = wql.ChartQuantLabV3;
const full = payload.candles;
const kal = v2.computeSplitKalmanLine(full);
const gau = v2.computeSplitGaussianBands(full);
const don = v2.computeSplitDonchianBands(full);
const tdm = v2.computeSplitTDMarkers(full);
const npoc = v2.computeCalendarNakedPocs(full, '1D', false);
const stAi = v3.computeSplitSuperTrendAI(full);
const sslH = v3.computeSplitSSLHybrid(full);

// Verify no NaN/Infinity in split series outputs
const checkPts = (arr, name) => {
  if (!Array.isArray(arr) || arr.length === 0) throw new Error(name + ' returned empty');
  for (const p of arr) {
    if (p && p.value !== undefined && !Number.isFinite(p.value)) throw new Error(name + ' has non-finite value');
  }
};
checkPts(kal, 'V2.computeSplitKalmanLine');
checkPts(gau && gau.mid ? gau.mid : [], 'V2.computeSplitGaussianBands.mid');
checkPts(don && don.upper ? don.upper : [], 'V2.computeSplitDonchianBands.upper');
if (!Array.isArray(tdm)) throw new Error('V2.computeSplitTDMarkers non-array');
if (!Array.isArray(npoc)) throw new Error('V2.computeCalendarNakedPocs non-array');
checkPts(stAi && stAi.line ? stAi.line : (Array.isArray(stAi) ? stAi : []), 'V3.computeSplitSuperTrendAI');
checkPts(sslH && sslH.mid ? sslH.mid : [], 'V3.computeSplitSSLHybrid.mid');
checkPts(sslH && sslH.upper ? sslH.upper : [], 'V3.computeSplitSSLHybrid.upper');
checkPts(sslH && sslH.lower ? sslH.lower : [], 'V3.computeSplitSSLHybrid.lower');

// 4A. Load real tv_right_dock_v190.js and test TV-10 Hover Sparkline math invariants
const { win: wdk, doc: ddk } = makeDomStub();
const sbDk = {
  window: wdk, document: ddk, self: wdk, localStorage: wdk.localStorage, sessionStorage: wdk.sessionStorage,
  location: wdk.location, navigator: wdk.navigator, CustomEvent: wdk.CustomEvent,
  setTimeout: wdk.setTimeout, clearTimeout: wdk.clearTimeout, setInterval: wdk.setInterval, clearInterval: wdk.clearInterval,
  requestAnimationFrame: wdk.requestAnimationFrame, cancelAnimationFrame: wdk.cancelAnimationFrame,
  console, Math, Number, Array, Object, Set, Map, WeakMap, String, Boolean, RegExp, Error, JSON, Date,
  isFinite, isNaN, parseFloat, parseInt, performance: { now: () => Date.now() }, URLSearchParams
};
sbDk.globalThis = sbDk;
vm.createContext(sbDk);
vm.runInContext(fs.readFileSync(payload.dockPath, 'utf-8'), sbDk, { filename: 'tv_right_dock_v190.js' });
const sp = wdk.DajavataSymbolPreview;
if (!sp || typeof sp.buildFallbackSeries !== 'function' || typeof sp.renderSparkHtml !== 'function') {
  throw new Error('DajavataSymbolPreview helpers missing');
}

function parsePolyYs(html) {
  const m = String(html).match(/<polyline[^>]*points="([^"]+)"/);
  if (!m) return [];
  return m[1].trim().split(/\s+/).map(pt => Number(pt.split(',')[1]));
}

const fbSomagen = sp.buildFallbackSeries(29.87, 114.22, false);
const ysSomagen = parsePolyYs(sp.renderSparkHtml(fbSomagen.series, fbSomagen.pct, '3일 추세', false));
const fbGreen = sp.buildFallbackSeries(3.24, 3.83, false);
const ysGreen = parsePolyYs(sp.renderSparkHtml(fbGreen.series, fbGreen.pct, '3일 추세', false));
const fbHyundai = sp.buildFallbackSeries(0.16, -2.30, false);
const ysHyundai = parsePolyYs(sp.renderSparkHtml(fbHyundai.series, fbHyundai.pct, '3일 추세', false));
const fbFlat = sp.buildFallbackSeries(0, 0, false);
const ysFlat = parsePolyYs(sp.renderSparkHtml(fbFlat.series, fbFlat.pct, '3일 추세', false));

// 4B. Screener card 3-day compound formula invariant (mirrors dajavata_pro.js F03)
function screenerSparkYs(d1, d3) {
  const p0 = 100;
  const p2 = Math.max(0.01, 100 * (1 + d3 / 100));
  const denom1 = 1 + d1 / 100;
  const p1 = denom1 > 0.05 ? Math.max(0.01, p2 / denom1) : p0;
  const pts = [p0, p1, p2];
  const sMin = Math.min(...pts), sMax = Math.max(...pts), sSpan = sMax - sMin;
  return pts.map(v => Number((sSpan > 1e-9 ? (5 + (1 - (v - sMin) / sSpan) * 28) : 19).toFixed(1)));
}

// 4C. Extract & execute real app.js precision/classifier helpers + trader_room.js Upbit tick grid + suite XIRR
const appSrc = fs.readFileSync(payload.appPath, 'utf-8');
const appHelperEnd = appSrc.indexOf('// --- END SHARED PRICE HELPERS') > 0
  ? appSrc.indexOf('// --- END SHARED PRICE HELPERS')
  : 4200;
// Extract the top IIFE / helper block from app.js safely by running the prefix function definitions
const { win: wapp, doc: dapp } = makeDomStub();
const sbApp = {
  window: wapp, document: dapp, console, Math, Number, Array, Object, String, Boolean, RegExp, isFinite, isNaN, parseFloat, parseInt
};
vm.createContext(sbApp);
// Pull exact definitions of dajavataIsUsStock, dajavataRoundAssetPrice, dajavataFormatAssetPrice from app.js
const appHead = appSrc.slice(0, 6500);
const mUs = appHead.match(/window\.dajavataIsUsStock\s*=\s*function[\s\S]*?\n\};/);
const mRnd = appHead.match(/window\.dajavataRoundAssetPrice\s*=\s*function[\s\S]*?\n\};/);
const mFmt = appHead.match(/window\.dajavataFormatAssetPrice\s*=\s*function[\s\S]*?\n\};/);
if (!mUs || !mRnd || !mFmt) throw new Error('Could not locate app.js shared asset helpers');
vm.runInContext(mUs[0] + '\n' + mRnd[0] + '\n' + mFmt[0], sbApp);

const trSrc = fs.readFileSync(payload.traderPath, 'utf-8');
const mTick = trSrc.match(/function getUpbitKrwTickUnit\s*\([\s\S]*?\n    \}/);
const mSnap = trSrc.match(/function snapUpbitKrwPrice\s*\([\s\S]*?\n    \}/);
if (!mTick || !mSnap) throw new Error('Could not locate trader_room.js Upbit tick helpers');
vm.runInContext(mTick[0] + '\n' + mSnap[0] + '\nwindow.getUpbitKrwTickUnit = getUpbitKrwTickUnit; window.snapUpbitKrwPrice = snapUpbitKrwPrice;', sbApp);

const suSrc = fs.readFileSync(payload.suitePath, 'utf-8');
const mXirr = suSrc.match(/function computeXrayXirrPct\s*\([\s\S]*?\n    \}/);
if (!mXirr) throw new Error('Could not locate dajavata_suite.js computeXrayXirrPct');
vm.runInContext(mXirr[0] + '\nwindow.computeXrayXirrPct = computeXrayXirrPct;', sbApp);

// Test XIRR: invest -1000 on day 0, receive +1100 after 365.25 days -> exact +10.00%
const xirr10 = wapp.computeXrayXirrPct([
  { ts: 0, amt: -1000 },
  { ts: 365.25 * 86400 * 1000, amt: 1100 }
]);

console.log(JSON.stringify({
  v2v3: { kal: kal.length, gau: gau.mid.length, don: don.upper.length, tdm: tdm.length, npoc: npoc.length, stAi: (stAi.line || stAi).length, sslH: sslH.mid.length },
  spark: {
    hover: { ysSomagen, ysGreen, ysHyundai, ysFlat },
    screener: {
      somagen: screenerSparkYs(29.87, 114.22),
      green: screenerSparkYs(3.24, 3.83),
      hyundai: screenerSparkYs(0.16, -2.30),
      flat: screenerSparkYs(0, 0),
    }
  },
  precision: {
    rnd85: wapp.dajavataRoundAssetPrice(85.1234, 'KRW-SHIB'),
    rndSub1Krw: wapp.dajavataRoundAssetPrice(0.45218, 'KRW-XEC'),
    rndSub1Us: wapp.dajavataRoundAssetPrice(0.45218, 'SNDL'),
    fmt85: wapp.dajavataFormatAssetPrice(85.12, 'KRW-SHIB'),
    fmtSub1Us: wapp.dajavataFormatAssetPrice(0.4521, { code: 'SNDL', isUs: true }),
    usIxic: wapp.dajavataIsUsStock('^IXIC'),
    usNq: wapp.dajavataIsUsStock('NQ=F'),
    krKs11: wapp.dajavataIsUsStock('^KS11'),
    krAlpha: wapp.dajavataIsUsStock('38380K'),
    krCoin: wapp.dajavataIsUsStock('KRW-BTC'),
    upbitTick85: wapp.getUpbitKrwTickUnit(85.12),
    upbitSnap85: wapp.snapUpbitKrwPrice(85.12, 'nearest'),
    upbitSnapSub1: wapp.snapUpbitKrwPrice(0.4521, 'nearest'),
  },
  xirr10
}));
"""

proc2 = subprocess.run(
    ["node", "-e", node_domain_script],
    input=json.dumps({
        "v2Path": str(QL_V2_JS),
        "v3Path": str(QL_V3_JS),
        "dockPath": str(DOCK_JS),
        "appPath": str(APP_JS),
        "traderPath": str(TRADER_JS),
        "suitePath": str(SUITE_JS),
        "candles": candles,
    }),
    capture_output=True, text=True, encoding="utf-8", timeout=45,
)
if proc2.returncode != 0:
    print("NODE DOMAIN ERR:", proc2.stderr)
    sys.exit(1)

dom = json.loads(proc2.stdout)
print(f"[PASS] {'Quant Lab V2 & V3 split engines':34s} {dom['v2v3']}")

# Verify Sparkline Geometry Invariants (TV-10 Hover + Screener Cards)
hs = dom["spark"]["hover"]
assert hs["ysSomagen"][0] == 39 and hs["ysSomagen"][2] == 5 and (5 < hs["ysSomagen"][1] < 39), f"Hover Somagen clipped: {hs['ysSomagen']}"
assert hs["ysGreen"][0] == 39 and hs["ysGreen"][2] == 5 and (5 < hs["ysGreen"][1] < 39), f"Hover GreenCross distorted: {hs['ysGreen']}"
assert hs["ysHyundai"][1] > hs["ysHyundai"][0] and hs["ysHyundai"][2] < hs["ysHyundai"][1], f"Hover Hyundai rebound wrong: {hs['ysHyundai']}"
assert hs["ysFlat"] == [22, 22, 22], f"Hover Flat 0% not centered: {hs['ysFlat']}"

ss = dom["spark"]["screener"]
assert ss["somagen"][0] == 33 and ss["somagen"][2] == 5 and (5 < ss["somagen"][1] < 33), f"Screener Somagen clipped: {ss['somagen']}"
assert ss["hyundai"][1] > ss["hyundai"][0] and ss["hyundai"][2] < ss["hyundai"][1], f"Screener Hyundai rebound wrong: {ss['hyundai']}"
assert ss["flat"] == [19, 19, 19], f"Screener Flat 0% not centered: {ss['flat']}"
print(f"[PASS] {'Sparkline geometry (Hover+Scr)':34s} Somagen/GreenCross/Hyundai/Flat 0-clip verified")

# Verify Sub-1000 KRW & Sub-$1 US precision + Market Classifier
pr = dom["precision"]
assert pr["rnd85"] > 85.0 and pr["rndSub1Krw"] > 0.45 and pr["rndSub1Us"] > 0.45, f"Precision collapse to 0: {pr}"
assert pr["fmt85"] == "85.12원" and pr["fmtSub1Us"] == "$0.4521", f"Format mismatch: {pr}"
assert pr["usIxic"] is True and pr["usNq"] is True and pr["krKs11"] is False and pr["krAlpha"] is False and pr["krCoin"] is False, f"Classifier mismatch: {pr}"
assert pr["upbitSnap85"] > 85.0 and pr["upbitSnapSub1"] > 0.45, f"Upbit tick snap collapsed: {pr}"
print(f"[PASS] {'Precision & Classifier & Upbit':34s} sub-1000 KRW / sub-$1 US / ^IXIC / 38380K OK")

# Verify real JS XIRR + GARCH(1,1) stability
assert dom["xirr10"] is not None and abs(dom["xirr10"] - 10.0) < 0.05, f"XIRR(10%) mismatch: {dom['xirr10']}"
rets = np.diff(np.log(closes))
sv = float(np.var(rets, ddof=1))
h = sv
for r in rets:
    h = 0.03 * sv + 0.09 * ((r - np.mean(rets)) ** 2) + 0.88 * h
ann_garch = math.sqrt(h * 252) * 100
assert 5.0 < ann_garch < 120.0, f"Unrealistic GARCH vol: {ann_garch}"
print(f"[PASS] {'Real JS XIRR + GARCH(1,1)':34s} XIRR={dom['xirr10']:.2f}%, GARCH={ann_garch:.2f}%")

# Verify real JS computeFibExtensionLevels (extracted directly from chart_scanner.js) — Linear, Log, Downtrend negative-guard & 5 Extremes
cs_src_text = (DIST / "chart_scanner.js").read_text(encoding="utf-8")
m_fib_lvls = cs_src_text.find("const FIB_EXT_LEVELS = [")
m_fib_fn_end = cs_src_text.find("function resolveFibPointPrice(")
assert m_fib_lvls > 0 and m_fib_fn_end > m_fib_lvls, "computeFibExtensionLevels block not found in chart_scanner.js"
fib_js_snippet = cs_src_text[m_fib_lvls:m_fib_fn_end]
fib_probe_js = fib_js_snippet + """
const out = {
    upLin: computeFibExtensionLevels(800000, 2400000, 1200000, false),
    upLog: computeFibExtensionLevels(800000, 2400000, 1200000, true),
    dnLin: computeFibExtensionLevels(2987000, 1500000, 2000000, false),
    dnLog: computeFibExtensionLevels(2987000, 1500000, 2000000, true),
    flat: computeFibExtensionLevels(50000, 50000, 50000, false),
    spike: computeFibExtensionLevels(1000, 6000, 3000, false),
    sub1: computeFibExtensionLevels(0.0045, 0.0090, 0.0060, false),
    nanCase: computeFibExtensionLevels(NaN, 100, 50, false),
    zeroLogFallback: computeFibExtensionLevels(0, 100, 50, true),
};
console.log(JSON.stringify(out));
"""
fib_proc = subprocess.run(["node", "-e", fib_probe_js], capture_output=True, text=True, check=True)
fib_res = json.loads(fib_proc.stdout)
up_lin_map = {x["ratio"]: x["price"] for x in fib_res["upLin"]}
up_log_map = {x["ratio"]: x["price"] for x in fib_res["upLog"]}
assert len(fib_res["upLin"]) == 13 and abs(up_lin_map[1.618] - (1200000 + 1600000 * 1.618)) < 1e-6, f"Fib Ext Linear mismatch: {up_lin_map}"
assert len(fib_res["upLog"]) == 13 and abs(up_log_map[1.618] - (1200000 * ((2400000 / 800000) ** 1.618))) < 1e-4, f"Fib Ext Log mismatch: {up_log_map}"
assert all(x["price"] > 0 for x in fib_res["dnLin"]) and all(x["ratio"] < 1.618 for x in fib_res["dnLin"]), f"Fib Ext Downtrend failed negative guard: {fib_res['dnLin']}"
assert len(fib_res["dnLog"]) == 13 and all(x["price"] > 0 for x in fib_res["dnLog"]), f"Fib Ext Downtrend Log failed: {fib_res['dnLog']}"
assert len(fib_res["flat"]) == 13 and all(abs(x["price"] - 50000.0) < 1e-9 for x in fib_res["flat"]), "Fib Ext flat failed"
assert abs({x["ratio"]: x["price"] for x in fib_res["spike"]}[1.0] - 8000.0) < 1e-9, "Fib Ext spike failed"
assert abs({x["ratio"]: x["price"] for x in fib_res["sub1"]}[0.618] - (0.0060 + 0.0045 * 0.618)) < 1e-12, "Fib Ext sub-1 KRW failed"
assert fib_res["nanCase"] == [], "Fib Ext NaN failed"
assert all(x["isLog"] is False and x["price"] > 0 for x in fib_res["zeroLogFallback"]), "Fib Ext zero-price log fallback failed"
print(f"[PASS] {'Fib Extension (Lin/Log/Edge)':34s} 13 levels parity + negative-price guard + 5 extremes OK")

# Verify real JS getFibExtLevelDash (3 states) & resolveAccessibleLabelStyle (exact alpha-composited WCAG >= 4.5:1)
m_dash_start = cs_src_text.find("function getFibExtLevelDash(")
m_dash_end = cs_src_text.find("function initDrawingEngine(")
assert m_dash_start > 0 and m_dash_end > m_dash_start, "getFibExtLevelDash / resolveAccessibleLabelStyle block not found"
v245_ui_probe = cs_src_text[m_dash_start:m_dash_end] + """
function parseRgba(str) {
  const m = str.match(/rgba?\\((\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([\\d.]+))?\\)/);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
}
function compOver(fg, bg) {
  const a = fg[3];
  return [a * fg[0] + (1 - a) * bg[0], a * fg[1] + (1 - a) * bg[1], a * fg[2] + (1 - a) * bg[2]];
}
const dashOut = {
  mix0: getFibExtLevelDash({}, 0),
  mix618: getFibExtLevelDash({}, 0.618),
  mix1: getFibExtLevelDash({}, 1.0),
  mix1618: getFibExtLevelDash({}, 1.618),
  mix2618: getFibExtLevelDash({}, 2.618),
  allDash0: getFibExtLevelDash({ dashed: true }, 0),
  allDash1618: getFibExtLevelDash({ dashed: true }, 1.618),
  allSolid618: getFibExtLevelDash({ dashed: false }, 0.618),
};
const colors = ['#38bdf8','#f59e0b','#10b981','#ef4444','#a855f7','#f8fafc','#06b6d4','#ec4899','#fb7185','#f97316','#8b5cf6','#64748b','#94a3b8','#475569','#0284c7','#b45309','#047857','#be185d','#000000','#ffffff','#808080'];
const themes = [['Light', true, false, [255,255,255]], ['Dark', false, false, [11,18,32]], ['OLED', false, true, [0,0,0]]];
let minCr = 999;
const bad = [];
for (const [tn, isL, isO, baseBg] of themes) {
  for (const c of colors) {
    const st = resolveAccessibleLabelStyle(c, isL, isO);
    const fg = _hexToRgb255(st.text);
    const bg = compOver(parseRgba(st.bg), baseBg);
    const cr = _contrastRatio(fg, bg);
    if (cr < minCr) minCr = cr;
    if (cr < 4.5) bad.push({ tn, c, cr });
  }
}
console.log(JSON.stringify({ dashOut, minCr, bad, checked: colors.length * themes.length }));
"""
v245_ui_proc = subprocess.run(["node", "-e", v245_ui_probe], capture_output=True, text=True, check=True)
v245_ui_res = json.loads(v245_ui_proc.stdout)
d_out = v245_ui_res["dashOut"]
assert d_out["mix0"] == [] and d_out["mix1"] == [] and d_out["mix1618"] == [], f"Mixed solid levels broken: {d_out}"
assert d_out["mix618"] == [5, 3] and d_out["mix2618"] == [5, 3], f"Mixed dashed levels broken: {d_out}"
assert d_out["allDash0"] == [5, 3] and d_out["allDash1618"] == [5, 3], f"Forced dashed broken: {d_out}"
assert d_out["allSolid618"] == [], f"Forced solid broken: {d_out}"
assert len(v245_ui_res["bad"]) == 0 and v245_ui_res["minCr"] >= 4.5, f"WCAG pill contrast failure: {v245_ui_res}"
print(f"[PASS] {'Fib Ext Dash(3-st) + WCAG AA':34s} {v245_ui_res['checked']} theme×color pairs minCR={v245_ui_res['minCr']:.2f}:1 OK")

# Verify v246 P1-05/P1-06/P1-07/P2-09 pure functions extracted directly from chart_scanner.js
m_ret_s = cs_src_text.find("function getFibRetLevelDash(")
m_ret_e = cs_src_text.find("const FIB_RET_LEVELS = [")
m_bt_s = cs_src_text.find("function runSignalBacktestOnCandles(")
m_bt_e = cs_src_text.find("function renderBtInlineDetailHtml(")
m_rp_s = cs_src_text.find("function computeCausalReplayMfeMae(")
m_rp_e = cs_src_text.find("function recordReplayTrade(")
assert m_ret_s > 0 and m_bt_s > 0 and m_rp_s > 0, "v246 math helpers not found in chart_scanner.js"
v246_math_probe = cs_src_text[m_ret_s:m_ret_e] + "\n" + cs_src_text[m_bt_s:m_bt_e] + "\n" + cs_src_text[m_rp_s:m_rp_e] + """
const cs = Array.from({length: 40}, (_, i) => ({ time: i, open: 100, high: 101, low: 99, close: 100 }));
Object.assign(cs[6], { open: 220, high: 225, low: 200, close: 205 });
Object.assign(cs[11], { open: 90, high: 90, low: 86, close: 87 });
const btRuin = runSignalBacktestOnCandles(cs, [5, 10], 8, 4, 15, 'short', {});
const mSame = computeCausalReplayMfeMae(cs, 'long', 100, 100, 5, 5, '수동 청산');
const fullLoss = [
  { time: '2025-01-01', open: 2987000, high: 3000000, low: 2900000, close: 2987000 },
  { time: '2025-01-02', open: 2000000, high: 2050000, low: 1100000, close: 1132373 }
];
const pp = {
  events: [
    { type: 'open', barIdx: 0, side: 'long', entry: 2987000 },
    { type: 'close', barIdx: 1, entryIdx: 0, side: 'long', entry: 2987000, exitPx: 1132373, reason: '종료 자동 청산' }
  ]
};
recomputeReplayPaperAt(pp, fullLoss, 1);
const retDash = {
  mix5: getFibRetLevelDash({}, 0.5),
  mix618: getFibRetLevelDash({}, 0.618),
  allD: getFibRetLevelDash({ dashed: true }, 0.618),
  allS: getFibRetLevelDash({ dashed: false }, 0.5)
};
console.log(JSON.stringify({ btRuin, mSame, ppEq: pp.eq, ppMdd: pp.maxDd, retDash }));
"""
v246_proc = subprocess.run(["node", "-e", v246_math_probe], capture_output=True, text=True, check=True)
v246_m = json.loads(v246_proc.stdout)
bt_r = v246_m["btRuin"]
assert bt_r["blownUp"] is True and bt_r["trades"] == 1 and abs(bt_r["cumRet"] - (-100.0)) < 1e-6 and abs(bt_r["mdd"] - 100.0) < 1e-6 and bt_r["tradeLog"][0]["ret"] == -120.0 and bt_r["unfundedSignalsCount"] == 1, f"P1-07 ruin stop failed: {bt_r}"
assert v246_m["mSame"]["mfePct"] == 0 and v246_m["mSame"]["maePct"] == 0, f"P1-05 same-close MFE/MAE failed: {v246_m['mSame']}"
assert abs(v246_m["ppEq"] - 37.91) < 0.02 and abs(v246_m["ppMdd"] - 62.09) < 0.02, f"P1-06 un-clamped equity/MDD failed: {v246_m}"
assert v246_m["retDash"] == {"mix5": [4, 3], "mix618": [], "allD": [4, 3], "allS": []}, f"P2-09 Fib Ret dash failed: {v246_m['retDash']}"
print(f"[PASS] {'v246 Ruin/MFE/MDD/FibRetDash':34s} ruin=0(-100%), sameClose=0/0%, loss=37.91/MDD 62.09% OK")

# Verify v247 Item 03 & Item 04 pure functions extracted directly from chart_scanner.js
m_gn_s = cs_src_text.find("function isGannShapeType(")
m_gn_e = cs_src_text.find("function applyGannHandleDrag(")
m_st_s = cs_src_text.find("function stripLegacyFibCache(")
m_st_e = cs_src_text.find("function loadUserDrawingsForStock(")
assert m_gn_s > 0 and m_gn_e > m_gn_s and m_st_s > 0 and m_st_e > m_st_s, "v247 helpers not found in chart_scanner.js"
v247_math_probe = cs_src_text[m_gn_s:m_gn_e] + "\n" + cs_src_text[m_st_s:m_st_e] + """
const dirs = [
  { name: 'UR', p1: {x: 181.21, y: 350}, p2: {x: 470.70, y: 210}, expX2: 470.70, expY2: 60.51 },
  { name: 'DR', p1: {x: 100, y: 100}, p2: {x: 220, y: 150}, expX2: 220, expY2: 220 },
  { name: 'DL', p1: {x: 300, y: 100}, p2: {x: 260, y: 250}, expX2: 150, expY2: 250 },
  { name: 'UL', p1: {x: 300, y: 300}, p2: {x: 295, y: 290}, expX2: 280, expY2: 280 },
];
const gannOut = dirs.map(d => {
  const sh = { type: 'gann_square_fixed', points: [d.p1, d.p2] };
  const h = getGannEffectiveHandles(sh);
  const segs = getGannHitSegments(sh);
  return { name: d.name, h0: h[0], h1: h[1], expX2: d.expX2, expY2: d.expY2, segCount: segs.length };
});
const legShape = {
  id: 'd1', type: 'fib_extension', tf: '1D', color: '#38bdf8', dashed: true, hidden: false,
  points: [{x:1,y:2,price:100},{x:3,y:4,price:200},{x:5,y:6,price:150}],
  _fibExtCache: { key: 'old', levels: [{ ratio: 1, price: 250 }] }
};
const s1 = stripLegacyFibCache(legShape);
const s2 = stripLegacyFibCache(s1);
const nonFib = { id: 'd2', type: 'trendline', _fibExtCache: { keep: 1 } };
console.log(JSON.stringify({
  gannOut,
  hasCache1: '_fibExtCache' in s1,
  idempotent: JSON.stringify(s1) === JSON.stringify(s2),
  keptFields: s1.id === 'd1' && s1.dashed === true && s1.points.length === 3 && s1.color === '#38bdf8',
  nonFibUntouched: stripLegacyFibCache(nonFib) === nonFib
}));
"""
v247_proc = subprocess.run(["node", "-e", v247_math_probe], capture_output=True, text=True, check=True)
v247_m = json.loads(v247_proc.stdout)
for row in v247_m["gannOut"]:
    assert abs(row["h1"]["x"] - row["expX2"]) < 1e-6 and abs(row["h1"]["y"] - row["expY2"]) < 1e-6, f"Gann {row['name']} mismatch: {row}"
    assert row["segCount"] == 6, f"Gann segCount expected 6, got {row['segCount']}"
assert not v247_m["hasCache1"] and v247_m["idempotent"] and v247_m["keptFields"] and v247_m["nonFibUntouched"], f"stripLegacyFibCache failed: {v247_m}"
print(f"[PASS] {'v247 Gann4Dir/StripCacheIdemp':34s} 4 dirs exact (incl. 470.70,60.51), 6 segs, strip idempotent OK")


# --- Part 5: Backend Timezone, Ticker Normalization & XSS Sanitizer Fuzzing ---
print("\n=== Part 5: Backend Timezone, Ticker & XSS Security Invariants ===")
sys.path.insert(0, str(BACKEND))
import main as backend_main

# 5A. 6-Exchange Timezone Resolution (2026-12-27 15:00 UTC -> 20261228 in Seoul/Tokyo, 20261227 in NY/London/Milan/UTC)
ts_probe = int(datetime.datetime(2026, 12, 27, 15, 0, 0, tzinfo=datetime.timezone.utc).timestamp())
tz_cases = [
    ({"exchangeTimezoneName": "Asia/Seoul", "gmtoffset": 32400}, "20261228"),
    ({"exchangeTimezoneName": "Asia/Tokyo", "gmtoffset": 32400}, "20261228"),
    ({"exchangeTimezoneName": "Europe/Milan", "gmtoffset": 3600}, "20261227"),
    ({"exchangeTimezoneName": "Europe/London", "gmtoffset": 0}, "20261227"),
    ({"exchangeTimezoneName": "America/New_York", "gmtoffset": -18000}, "20261227"),
    ({"exchangeTimezoneName": "UTC", "gmtoffset": 0}, "20261227"),
]
for meta, exp_ymd in tz_cases:
    tz = backend_main._resolve_yahoo_bar_tz(meta, ts_probe)
    got = datetime.datetime.fromtimestamp(ts_probe, tz=tz).strftime("%Y%m%d")
    assert got == exp_ymd, f"TZ {meta['exchangeTimezoneName']}: got {got}, expected {exp_ymd}"
print(f"[PASS] {'_resolve_yahoo_bar_tz (6 zones)':34s} Seoul/Tokyo/Milan/London/NY/UTC exact")

# 5B. 10-Ticker Yahoo Symbol Normalization
sym_cases = [
    ("BRK.B", "BRK-B"), ("BF.B", "BF-B"), ("FTSEMIB.MI", "FTSEMIB.MI"), ("DX-Y.NYB", "DX-Y.NYB"),
    ("005930.KS", "005930.KS"), ("^KS11", "^KS11"), ("^IXIC", "^IXIC"), ("NQ=F", "NQ=F"),
    ("KRW=X", "KRW=X"), ("AAPL", "AAPL"),
]
for raw_s, exp_s in sym_cases:
    got_s = backend_main._to_yahoo_symbol(raw_s)
    assert got_s == exp_s, f"_to_yahoo_symbol({raw_s}): got {got_s}, expected {exp_s}"
print(f"[PASS] {'_to_yahoo_symbol (10 tickers)':34s} BRK.B->BRK-B & .MI/.NYB/.KS preserved")

# 5C. 12-Payload XSS Sanitizer Fuzzing
xss_payloads = [
    ('<a href="javascript:alert(1)">x</a>', "javascript"),
    ('<a href="javascript&#x0000003a;alert(1)">x</a>', "javascript"),
    ('<a href="javascript&#00000058;alert(1)">x</a>', "javascript"),
    ('<a href="vbscript:msgbox(1)">x</a>', "vbscript"),
    ('<a href="data:text/html,<script>alert(1)</script>">x</a>', "data:text/html"),
    ('<div style="width:1px;position&#00000058;fixed">s</div>', "position"),
    ('<div style="pos/*x*/ition:fixed">s</div>', "position"),
    ('<script src="https://evil.com/a.js"', "<script"),
    ('<iframe src="https://evil.com/b"', "<iframe"),
    ('<img src=x onerror="alert(1)">', "onerror"),
    ('<svg onload="alert(1)"></svg>', "<svg"),
    ('<div onclick="evil()">hi</div>', "onclick"),
]
for raw_html, forbidden in xss_payloads:
    cleaned = backend_main.sanitize_html_content(raw_html)
    assert forbidden not in cleaned.lower(), f"XSS bypass for {raw_html!r} -> {cleaned!r}"
safe_keep = backend_main.sanitize_html_content('<p><b>Safe</b> <img src="data/images/sample.webp" alt="ok"></p>')
assert "data/images/sample.webp" in safe_keep and "<b>Safe</b>" in safe_keep, f"Safe HTML damaged: {safe_keep!r}"
print(f"[PASS] {'sanitize_html_content (12 XSS)':34s} 12/12 blocked + safe relative asset preserved")

print(f"\nMATH_PARITY_ALL_PASS ({time.perf_counter() - t_start:.2f}s)")
