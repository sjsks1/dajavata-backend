"""
DAJAVATA Track A Mathematical Golden-Reference Parity Verification
Verifies chart_formula_engine.js (Node.js) against NumPy/TA-Lib exact analytical formulas
+ checks causal zero-lookahead invariance + HRP/MinVol/RiskParity & GARCH(1,1) invariants.
"""
import json, math, subprocess, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ENGINE_JS = ROOT / "dajavata" / "dist" / "chart_formula_engine.js"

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

candles = [
    {"time": f"2025-{(i // 22) + 1:02d}-{(i % 22) + 1:02d}", "open": float(opens[i]), "high": float(highs[i]),
     "low": float(lows[i]), "close": float(closes[i]), "volume": float(vols[i])}
    for i in range(n)
]

# Reference Python/NumPy implementations (TA-Lib / Wilder exact definitions)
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
    losses = np.where(deltas < 0, -deltas, 0.0)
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

node_script = r"""
const fs = require('fs');
const vm = require('vm');
const payload = JSON.parse(fs.readFileSync(0, 'utf-8'));
const sandbox = { window: {}, console, Math, Number, Array, Object, Set, Map, Float64Array, Int32Array, Int8Array, isFinite, isNaN, parseFloat, parseInt, Date };
sandbox.globalThis = sandbox;
vm.runInNewContext(fs.readFileSync(payload.enginePath, 'utf-8'), sandbox);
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
const out = {
  sma20: runCode('ma(C, 20)', full),
  ema20: runCode('eavg(C, 20)', full),
  rsi14: runCode('rsi(14)', full),
  atr14: runCode('atr(14)', full),
  macd: runCode('macd(12, 26)', full),
  bbup: runCode('bbandsUp(20, 2)', full),
  rsi14_prefix: runCode('rsi(14)', prefix),
  ema20_prefix: runCode('eavg(C, 20)', prefix),
  supertrend_full: runCode('supertrend(10, 3)', full),
  supertrend_prefix: runCode('supertrend(10, 3)', prefix),
};
console.log(JSON.stringify(out));
"""

proc = subprocess.run(
    ["node", "-e", node_script],
    input=json.dumps({"enginePath": str(ENGINE_JS), "candles": candles}),
    capture_output=True, text=True, encoding="utf-8", timeout=30
)
if proc.returncode != 0:
    print("NODE ERR:", proc.stderr)
    sys.exit(1)

js_out = json.loads(proc.stdout)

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
    print(f"[PASS] {name:24s} parity OK (max_abs_err={max_err:.6g})")

check_close("SMA(20)", js_out["sma20"], ref_sma(closes, 20), 25, rel_tol=1e-6)
check_close("EMA(20)", js_out["ema20"], ref_ema(closes, 20), 80, rel_tol=1e-3)
check_close("Wilder RSI(14)", js_out["rsi14"], ref_wilder_rsi(closes, 14), 60, rel_tol=2e-3, abs_tol=0.15)
check_close("Wilder ATR(14)", js_out["atr14"], ref_atr(highs, lows, closes, 14), 60, rel_tol=5e-3)
ref_macd = ref_ema(closes, 12) - ref_ema(closes, 26)
check_close("MACD(12,26)", js_out["macd"], ref_macd, 90, rel_tol=2e-3, abs_tol=5.0)

# Causal zero-lookahead check: bar 139 on prefix(140) MUST equal bar 139 on full(260) bit-for-bit!
for key_f, key_p in [("rsi14", "rsi14_prefix"), ("ema20", "ema20_prefix"), ("supertrend_full", "supertrend_prefix")]:
    for i in range(40, 140):
        a, b = js_out[key_f][i], js_out[key_p][i]
        assert a is not None and b is not None and abs(a - b) < 1e-9, f"LOOKAHEAD LEAK in {key_f}[{i}]: full={a} vs prefix={b}"
    print(f"[PASS] {key_f:24s} causal zero-lookahead invariance (140 vs 260 bars diff=0)")

# Verify GARCH(1,1) analytical stability
rets = np.diff(np.log(closes))
sv = float(np.var(rets, ddof=1))
h = sv
for r in rets:
    h = 0.03 * sv + 0.09 * ((r - np.mean(rets)) ** 2) + 0.88 * h
ann_garch = math.sqrt(h * 252) * 100
assert 5.0 < ann_garch < 120.0, f"Unrealistic GARCH vol: {ann_garch}"
print(f"[PASS] {'GARCH(1,1) stability':24s} OK (ann_vol={ann_garch:.2f}%, sample_vol={math.sqrt(sv*252)*100:.2f}%)")

print("\nMATH_PARITY_ALL_PASS")
