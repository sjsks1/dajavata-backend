"""DAJAVATA Chart Quant Lab Python Engine for posting_bot.

Implements quantitative calculations mirroring the DAJAVATA AI Chart Scanner
(13 Quant Lab engines + institutional accumulation + 1:1 comparison overlay)
purely from local OHLCV / Naver Finance data, without modifying any homepage code.

All functions safely handle newly listed stocks (down to 1 flat bar).
"""

from __future__ import annotations

import hashlib
import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd


def _safe_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    try:
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> Optional[float]:
    """[v243 Z29] Adaptive price precision: exact int for >=1000 KRW, fractional for US/sub-1000 crypto."""
    f = _safe_float(val)
    if f is None:
        return None
    af = abs(f)
    if af >= 1000.0:
        return int(round(f))
    if af >= 100.0:
        return round(f, 2)
    if af >= 1.0:
        return round(f, 3)
    return round(f, 6)


def _parse_kr_num(val: Any) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace(",", "").replace("+", "")
    try:
        return float(s)
    except ValueError:
        return 0.0


def fmt_asset_price(val: Any, asset_type: str = "krx", include_unit: bool = True) -> str:
    """Format price consistently across KRX, Upbit KRW (sub-1,000 precision), and US equities."""
    v = _safe_float(val)
    if v is None:
        return "-"
    atype = (asset_type or "krx").strip().lower()
    if atype == "us":
        s = f"{v:,.4f}" if abs(v) < 1.0 else f"{v:,.2f}"
        return f"${s}" if include_unit else s
    if atype in ("crypto", "crypto_krw", "upbit"):
        av = abs(v)
        if av < 10.0:
            s = f"{v:,.4f}"
        elif av < 100.0:
            s = f"{v:,.2f}"
        elif av < 1000.0:
            s = f"{v:,.1f}"
        else:
            s = f"{int(round(v)):,}"
        return f"{s}원" if include_unit else s
    s = f"{int(round(v)):,}"
    return f"{s}원" if include_unit else s


def _wilder_rma(values: np.ndarray, period: int) -> np.ndarray:
    """Exact SMA-seeded Wilder RMA matching ict_engine.py and DAJAVATA chart_quant_lab.js."""
    arr = np.asarray(values, dtype=float)
    n = len(arr)
    out = np.full(n, np.nan, dtype=float)
    if n == 0 or period <= 0:
        return out
    valid_idx = np.where(np.isfinite(arr))[0]
    if len(valid_idx) == 0:
        return out
    first = int(valid_idx[0])
    if n - first < period:
        # Short series fallback: running mean from first valid bar
        acc = 0.0
        cnt = 0
        for i in range(first, n):
            if np.isfinite(arr[i]):
                acc += arr[i]
                cnt += 1
                out[i] = acc / cnt
        return out
    seed_end = first + period
    seed = float(np.nanmean(arr[first:seed_end]))
    out[seed_end - 1] = seed
    prev = seed
    for i in range(seed_end, n):
        x = arr[i]
        if np.isfinite(x):
            prev = (prev * (period - 1) + x) / period
        out[i] = prev
    return out


def _compute_atr(df: pd.DataFrame, period: int = 14) -> pd.Series:
    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    close = df["Close"].astype(float)
    prev_close = close.shift(1)
    tr = pd.concat(
        [(high - low).abs(), (high - prev_close).abs(), (low - prev_close).abs()],
        axis=1,
    ).max(axis=1)
    tr_arr = tr.to_numpy(dtype=float)
    rma = _wilder_rma(tr_arr, period=period)
    s = pd.Series(rma, index=df.index)
    # Fill leading warmup bars with expanding TR mean so downstream callers never break on short series
    if s.isna().any():
        s = s.fillna(tr.expanding(min_periods=1).mean())
    return s


def _compute_adx_di(df: pd.DataFrame, period: int = 14) -> Tuple[pd.Series, pd.Series, pd.Series]:
    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    up_move = high.diff()
    down_move = -low.diff()

    plus_dm = np.where((up_move > down_move) & (up_move > 0), up_move, 0.0)
    minus_dm = np.where((down_move > up_move) & (down_move > 0), down_move, 0.0)

    atr = _compute_atr(df, period=period).replace(0.0, np.nan)
    sm_plus = pd.Series(_wilder_rma(plus_dm, period=period), index=df.index).fillna(
        pd.Series(plus_dm, index=df.index).expanding(min_periods=1).mean()
    )
    sm_minus = pd.Series(_wilder_rma(minus_dm, period=period), index=df.index).fillna(
        pd.Series(minus_dm, index=df.index).expanding(min_periods=1).mean()
    )

    plus_di = (100.0 * sm_plus / atr).fillna(0.0).clip(0.0, 100.0)
    minus_di = (100.0 * sm_minus / atr).fillna(0.0).clip(0.0, 100.0)
    denom = (plus_di + minus_di).replace(0.0, np.nan)
    dx = (100.0 * (plus_di - minus_di).abs() / denom).fillna(0.0)
    adx_arr = _wilder_rma(dx.to_numpy(dtype=float), period=period)
    adx = pd.Series(adx_arr, index=df.index).fillna(dx.expanding(min_periods=1).mean())
    return adx, plus_di, minus_di


def _compute_rsi_series(close: pd.Series, period: int = 14) -> pd.Series:
    vals = close.astype(float).to_numpy()
    n = len(vals)
    out = np.full(n, np.nan, dtype=float)
    if n <= period:
        return pd.Series(out, index=close.index)
    deltas = np.diff(vals)
    gains = np.where(deltas > 0.0, deltas, 0.0)
    losses = np.where(deltas < 0.0, -deltas, 0.0)
    avg_g = float(np.mean(gains[:period]))
    avg_l = float(np.mean(losses[:period]))
    out[period] = 100.0 if (avg_l == 0.0 and avg_g > 0.0) else (50.0 if (avg_l == 0.0 and avg_g == 0.0) else 100.0 - 100.0 / (1.0 + avg_g / avg_l))
    for i in range(period + 1, n):
        g = gains[i - 1]
        l = losses[i - 1]
        avg_g = (avg_g * (period - 1) + g) / period
        avg_l = (avg_l * (period - 1) + l) / period
        if avg_l == 0.0:
            out[i] = 100.0 if avg_g > 0.0 else 50.0
        else:
            out[i] = 100.0 - 100.0 / (1.0 + avg_g / avg_l)
    return pd.Series(out, index=close.index)


# ---------------------------------------------------------------------------
# 1. VCP Pattern (Mark Minervini Stage 2 & Contractions)
# ---------------------------------------------------------------------------
def compute_vcp(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 30:
        return {"available": False, "stage2_pass": False, "checks": {}, "contractions": []}

    close = df["Close"].astype(float)
    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    vol = df["Volume"].astype(float)
    cur = float(close.iloc[-1])

    ma50 = float(close.rolling(50).mean().iloc[-1]) if n >= 50 else None
    ma150 = float(close.rolling(150).mean().iloc[-1]) if n >= 150 else None
    ma200_s = close.rolling(200).mean() if n >= 200 else pd.Series(dtype=float)
    ma200 = float(ma200_s.iloc[-1]) if n >= 200 else None
    ma200_20ago = float(ma200_s.iloc[-21]) if n >= 221 and pd.notna(ma200_s.iloc[-21]) else None

    w52 = df.tail(min(n, 252))
    high_52 = float(w52["High"].max())
    low_52 = float(w52["Low"].min())

    checks = {
        "price_above_ma50": bool(ma50 is not None and cur > ma50),
        "ma50_above_ma150_200": bool(
            ma50 is not None and ma150 is not None and ma200 is not None and ma50 > ma150 > ma200
        ),
        "ma200_rising": bool(ma200 is not None and ma200_20ago is not None and ma200 > ma200_20ago),
        "above_52w_low_30pct": bool(low_52 > 0 and cur >= low_52 * 1.30),
        "within_52w_high_25pct": bool(high_52 > 0 and cur >= high_52 * 0.75),
    }
    passed_cnt = sum(1 for v in checks.values() if v)
    stage2_pass = passed_cnt >= 4

    # Measure volatility contraction across 3 recent progressive windows (60 -> 30 -> 15 bars)
    contractions: List[Dict[str, Any]] = []
    specs = [("T1 (60~30봉)", 60, 30), ("T2 (30~12봉)", 30, 12), ("T3 (최근 12봉)", 12, 0)]
    for label, start_ago, end_ago in specs:
        if n < start_ago:
            continue
        seg = df.iloc[n - start_ago : (n - end_ago if end_ago > 0 else n)]
        if seg.empty:
            continue
        sh = float(seg["High"].max())
        sl = float(seg["Low"].min())
        depth = round((sh - sl) / sh * 100.0, 2) if sh > 0 else 0.0
        contractions.append(
            {
                "label": label,
                "high": int(round(sh)),
                "low": int(round(sl)),
                "depth_pct": depth,
                "start_idx": int(n - start_ago),
                "end_idx": int(n - end_ago - 1 if end_ago > 0 else n - 1),
            }
        )

    is_contracting = (
        len(contractions) >= 2
        and contractions[-1]["depth_pct"] < contractions[0]["depth_pct"]
        and contractions[-1]["depth_pct"] <= 16.0
    )
    vol_5 = float(vol.tail(5).mean()) if n >= 5 else 0.0
    vol_50 = float(vol.tail(min(n, 50)).mean()) if n >= 10 else 0.0
    vol_dryup_ratio = round(vol_5 / vol_50, 2) if vol_50 > 0 else None
    pivot_price = _safe_int(float(high.tail(min(n, 20)).max())) or 0

    return {
        "available": True,
        "stage2_pass": stage2_pass,
        "stage2_score": f"{passed_cnt}/5",
        "checks": checks,
        "is_contracting": is_contracting,
        "contractions": contractions,
        "pivot_price": pivot_price,
        "distance_to_pivot_pct": round((cur - pivot_price) / pivot_price * 100.0, 2) if pivot_price > 0 else None,
        "vol_dryup_ratio": vol_dryup_ratio,
        "high_52w": int(round(high_52)),
        "low_52w": int(round(low_52)),
    }


# ---------------------------------------------------------------------------
# 2. O'Neil Distribution Days (D) & Follow-Through Day (★ FTD)
# ---------------------------------------------------------------------------
def compute_oneil_ftd(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 15:
        return {"available": False, "dist_days_25": 0, "dist_markers": [], "ftd_markers": []}

    close = df["Close"].astype(float).to_numpy()
    low = df["Low"].astype(float).to_numpy()
    vol = df["Volume"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    dist_markers: List[Dict[str, Any]] = []
    ftd_markers: List[Dict[str, Any]] = []
    scan_start = max(1, n - 120)

    for i in range(scan_start, n):
        if close[i - 1] <= 0:
            continue
        chg = (close[i] - close[i - 1]) / close[i - 1] * 100.0
        if chg <= -0.2 and vol[i] > vol[i - 1]:
            dist_markers.append(
                {"idx": i, "date": dates[i], "price": int(round(close[i])), "chg_pct": round(chg, 2)}
            )

    # FTD: 4~10 bars after a 20-bar swing low with >= +1.5% close gain & higher volume
    for i in range(max(20, scan_start), n):
        win_low_pos = int(np.argmin(low[i - 10 : i - 3])) + (i - 10)
        is_local_low = low[win_low_pos] <= float(np.min(low[max(0, win_low_pos - 10) : win_low_pos + 1]))
        if not is_local_low or close[i - 1] <= 0:
            continue
        chg = (close[i] - close[i - 1]) / close[i - 1] * 100.0
        if chg >= 1.5 and vol[i] > vol[i - 1] and close[i] > low[win_low_pos]:
            if not ftd_markers or (i - ftd_markers[-1]["idx"]) >= 8:
                ftd_markers.append(
                    {
                        "idx": i,
                        "date": dates[i],
                        "price": int(round(close[i])),
                        "chg_pct": round(chg, 2),
                        "days_from_low": int(i - win_low_pos),
                    }
                )

    dist_25 = sum(1 for d in dist_markers if d["idx"] >= n - 25)
    return {
        "available": True,
        "dist_days_25": dist_25,
        "dist_pressure": "주의 (5일 이상 누적)" if dist_25 >= 5 else ("보통 (3~4일)" if dist_25 >= 3 else "양호 (2일 이하)"),
        "dist_markers": dist_markers[-10:],
        "ftd_markers": ftd_markers[-4:],
        "_all_dist_markers": dist_markers,
        "_all_ftd_markers": ftd_markers,
    }


# ---------------------------------------------------------------------------
# 3. Stockbee 4% Momentum Burst (MB) & Episodic Pivot (EP) + Historical 5d/20d Stats
# ---------------------------------------------------------------------------
def compute_stockbee_mb_ep(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 25:
        return {"available": False, "mb_count": 0, "ep_count": 0, "events": []}

    open_p = df["Open"].astype(float).to_numpy()
    close = df["Close"].astype(float).to_numpy()
    vol = df["Volume"].astype(float).to_numpy()
    vol_ma20 = df["Volume"].astype(float).rolling(20, min_periods=5).mean().to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    events: List[Dict[str, Any]] = []
    ret5_list: List[float] = []
    ret20_list: List[float] = []

    for i in range(1, n):
        if close[i - 1] <= 0:
            continue
        chg = (close[i] - close[i - 1]) / close[i - 1] * 100.0
        gap = (open_p[i] - close[i - 1]) / close[i - 1] * 100.0
        v_ratio = (vol[i] / vol_ma20[i]) if (vol_ma20[i] and vol_ma20[i] > 0) else 1.0

        ev_type: Optional[str] = None
        if (gap >= 4.0 and chg >= 4.0 and v_ratio >= 1.8) or (chg >= 8.0 and v_ratio >= 2.0):
            ev_type = "EP"
        elif chg >= 4.0 and vol[i] > vol[i - 1] * 1.15:
            ev_type = "MB"

        if ev_type:
            r5 = round((close[i + 5] - close[i]) / close[i] * 100.0, 2) if i + 5 < n else None
            r20 = round((close[i + 20] - close[i]) / close[i] * 100.0, 2) if i + 20 < n else None
            if r5 is not None:
                ret5_list.append(r5)
            if r20 is not None:
                ret20_list.append(r20)
            events.append(
                {
                    "type": ev_type,
                    "idx": i,
                    "date": dates[i],
                    "price": int(round(close[i])),
                    "chg_pct": round(chg, 2),
                    "vol_ratio": round(float(v_ratio), 2),
                    "fwd_5d_pct": r5,
                    "fwd_20d_pct": r20,
                }
            )

    return {
        "available": True,
        "mb_count": sum(1 for e in events if e["type"] == "MB"),
        "ep_count": sum(1 for e in events if e["type"] == "EP"),
        "avg_5d_pct": round(float(np.mean(ret5_list)), 2) if ret5_list else None,
        "win_5d_pct": round(sum(1 for x in ret5_list if x > 0) / len(ret5_list) * 100.0, 1) if ret5_list else None,
        "avg_20d_pct": round(float(np.mean(ret20_list)), 2) if ret20_list else None,
        "win_20d_pct": round(sum(1 for x in ret20_list if x > 0) / len(ret20_list) * 100.0, 1) if ret20_list else None,
        "recent_events": events[-6:],
        "_all_events": events,
    }


# ---------------------------------------------------------------------------
# 4. Auto Fibonacci (ATR-based Wave + 3 Pullback/Reversal Zones)
# ---------------------------------------------------------------------------
def compute_auto_fibo(df: pd.DataFrame, lookback: int = 160) -> Dict[str, Any]:
    n = len(df)
    if n < 15:
        return {"available": False, "levels": {}}

    sub = df.tail(min(n, lookback))
    hi_pos = int(np.argmax(sub["High"].to_numpy()))
    lo_pos = int(np.argmin(sub["Low"].to_numpy()))
    hi_val = float(sub["High"].iloc[hi_pos])
    lo_val = float(sub["Low"].iloc[lo_pos])
    rng = hi_val - lo_val
    if rng <= 0:
        return {"available": False, "levels": {}}

    # If swing low happened before swing high -> upswing pullback; else downswing rebound
    direction = "상승 파동 되돌림" if lo_pos < hi_pos else "하락 파동 반등"
    cur = float(sub["Close"].iloc[-1])

    ratios = [0.236, 0.382, 0.500, 0.618, 0.786]
    levels: Dict[str, int] = {}
    for r in ratios:
        if lo_pos < hi_pos:
            lvl = hi_val - rng * r
        else:
            lvl = lo_val + rng * r
        levels[f"{r:.3f}"] = int(round(lvl))

    ext_1272 = int(round(hi_val + rng * 0.272)) if lo_pos < hi_pos else int(round(lo_val - rng * 0.272))
    ext_1618 = int(round(hi_val + rng * 0.618)) if lo_pos < hi_pos else int(round(lo_val - rng * 0.618))

    z1_top, z1_bot = max(levels["0.382"], levels["0.500"]), min(levels["0.382"], levels["0.500"])
    z2_top, z2_bot = max(levels["0.500"], levels["0.618"]), min(levels["0.500"], levels["0.618"])
    z3_top, z3_bot = max(levels["0.618"], levels["0.786"]), min(levels["0.618"], levels["0.786"])

    active_zone = "파동 외곽 구간"
    if z1_bot <= cur <= z1_top:
        active_zone = "1차 풀백 존 (0.382~0.500)"
    elif z2_bot <= cur <= z2_top:
        active_zone = "황금 되돌림 존 (0.500~0.618)"
    elif z3_bot <= cur <= z3_top:
        active_zone = "심층 반전 점검 존 (0.618~0.786)"

    return {
        "available": True,
        "direction": direction,
        "swing_high": _safe_int(hi_val),
        "swing_high_date": sub.index[hi_pos].strftime("%Y-%m-%d"),
        "swing_low": _safe_int(lo_val),
        "swing_low_date": sub.index[lo_pos].strftime("%Y-%m-%d"),
        "levels": levels,
        "extensions": {"1.272": ext_1272, "1.618": ext_1618},
        "zones": [
            {"name": "1차 풀백 존 (0.382~0.500)", "top": z1_top, "bottom": z1_bot},
            {"name": "황금 존 (0.500~0.618)", "top": z2_top, "bottom": z2_bot},
            {"name": "심층 반전 존 (0.618~0.786)", "top": z3_top, "bottom": z3_bot},
        ],
        "active_zone": active_zone,
        "atr14": _safe_int(_compute_atr(df, 14).iloc[-1]),
    }


# ---------------------------------------------------------------------------
# 5. Volume Pivot S/R (+ S/R Flip + MTF Weekly/Monthly Wick Zones)
# ---------------------------------------------------------------------------
def compute_volume_sr_and_mtf_wicks(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 20:
        return {"available": False, "resistances": [], "supports": [], "flips": [], "mtf_wicks": []}

    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    vols = df["Volume"].astype(float).to_numpy()
    vol_ma20 = df["Volume"].astype(float).rolling(20, min_periods=5).mean().to_numpy()
    atr = _compute_atr(df, 14).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    cur = float(closes[-1])

    left, right = (6, 4) if n >= 30 else (3, 2)
    vol_piv_hi: List[Dict[str, Any]] = []
    vol_piv_lo: List[Dict[str, Any]] = []

    for i in range(left, n - right):
        vr = (vols[i] / vol_ma20[i]) if (vol_ma20[i] and vol_ma20[i] > 0) else 1.0
        if vr < 1.25:
            continue
        band_half = max(atr[i] * 0.28, closes[i] * 0.005)
        if highs[i] == np.max(highs[i - left : i + right + 1]):
            vol_piv_hi.append(
                {
                    "idx": i,
                    "date": dates[i],
                    "price": int(round(highs[i])),
                    "top": int(round(highs[i] + band_half * 0.35)),
                    "bottom": int(round(highs[i] - band_half)),
                    "vol_ratio": round(float(vr), 2),
                }
            )
        if lows[i] == np.min(lows[i - left : i + right + 1]):
            vol_piv_lo.append(
                {
                    "idx": i,
                    "date": dates[i],
                    "price": int(round(lows[i])),
                    "top": int(round(lows[i] + band_half)),
                    "bottom": int(round(lows[i] - band_half * 0.35)),
                    "vol_ratio": round(float(vr), 2),
                }
            )

    # Identify S/R Flip (former volume resistance now below close, or former support now above close)
    flips: List[Dict[str, Any]] = []
    for p in reversed(vol_piv_hi):
        if p["price"] < cur * 0.99:
            flips.append({**p, "flip_type": "저항→지지 전환 (S/R Flip)"})
            break
    for p in reversed(vol_piv_lo):
        if p["price"] > cur * 1.01:
            flips.append({**p, "flip_type": "지지→저항 전환 (S/R Flip)"})
            break

    resistances = sorted(
        [p for p in vol_piv_hi if p["price"] >= cur * 0.995],
        key=lambda x: x["price"] - cur,
    )[:2]
    supports = sorted(
        [p for p in vol_piv_lo if p["price"] <= cur * 1.005],
        key=lambda x: cur - x["price"],
    )[:2]

    # MTF Weekly & Monthly Wick Zones
    mtf_wicks: List[Dict[str, Any]] = []
    for tf_label, rule in (("주봉 꼬리존", "W-FRI"), ("월봉 꼬리존", "ME")):
        try:
            agg = df.resample(rule).agg(
                {"Open": "first", "High": "max", "Low": "min", "Close": "last", "Volume": "sum"}
            ).dropna()
            if len(agg) < 5:
                continue
            v_med = float(agg["Volume"].median()) or 1.0
            for idx_dt, row in agg.tail(16).iterrows():
                if float(row["Volume"]) < v_med * 1.1:
                    continue
                body_top = max(float(row["Open"]), float(row["Close"]))
                body_bot = min(float(row["Open"]), float(row["Close"]))
                upper_w = float(row["High"]) - body_top
                lower_w = body_bot - float(row["Low"])
                bar_rng = max(float(row["High"]) - float(row["Low"]), 1e-6)
                if upper_w / bar_rng >= 0.32 and float(row["High"]) > cur:
                    mtf_wicks.append(
                        {
                            "tf": tf_label,
                            "side": "상단 매물 꼬리",
                            "date": pd.Timestamp(str(idx_dt)).strftime("%Y-%m-%d"),
                            "top": int(round(float(row["High"]))),
                            "bottom": int(round(body_top)),
                        }
                    )
                if lower_w / bar_rng >= 0.32 and float(row["Low"]) < cur:
                    mtf_wicks.append(
                        {
                            "tf": tf_label,
                            "side": "하단 지지 꼬리",
                            "date": pd.Timestamp(str(idx_dt)).strftime("%Y-%m-%d"),
                            "top": int(round(body_bot)),
                            "bottom": int(round(float(row["Low"]))),
                        }
                    )
        except Exception:
            continue

    mtf_wicks.sort(key=lambda z: abs(0.5 * (z["top"] + z["bottom"]) - cur))
    return {
        "available": True,
        "resistances": resistances,
        "supports": supports,
        "flips": flips,
        "mtf_wicks": mtf_wicks[:4],
        "_all_vol_piv_hi": vol_piv_hi,
        "_all_vol_piv_lo": vol_piv_lo,
    }


# ---------------------------------------------------------------------------
# 6. SMC Market Structure (BOS/CHoCH, EQH/EQL, Premium/Discount, PDH/PWH/PMH, Sweeps, AI Support)
# ---------------------------------------------------------------------------
def compute_smc_structure(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 15:
        return {"available": False, "events": [], "sweeps": [], "eq_pools": []}

    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    opens = df["Open"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    cur = float(closes[-1])

    # Swing pivots (5, 3)
    left, right = (5, 3) if n >= 25 else (2, 1)
    sh_list: List[Tuple[int, float]] = []
    sl_list: List[Tuple[int, float]] = []
    for i in range(left, n - right):
        if highs[i] == np.max(highs[i - left : i + right + 1]):
            sh_list.append((i, float(highs[i])))
        if lows[i] == np.min(lows[i - left : i + right + 1]):
            sl_list.append((i, float(lows[i])))

    # BOS / CHoCH tracking
    events: List[Dict[str, Any]] = []
    trend = 0  # +1 bullish, -1 bearish
    last_sh = sh_list[0] if sh_list else None
    last_sl = sl_list[0] if sl_list else None
    sh_ptr, sl_ptr = 0, 0
    broken_sh = False
    broken_sl = False

    for i in range(n):
        while sh_ptr < len(sh_list) and sh_list[sh_ptr][0] + right <= i:
            last_sh = sh_list[sh_ptr]
            broken_sh = False
            sh_ptr += 1
        while sl_ptr < len(sl_list) and sl_list[sl_ptr][0] + right <= i:
            last_sl = sl_list[sl_ptr]
            broken_sl = False
            sl_ptr += 1

        if last_sh and not broken_sh and closes[i] > last_sh[1]:
            ev = "CHoCH" if trend == -1 else "BOS"
            events.append(
                {
                    "type": ev,
                    "direction": "상승",
                    "idx": i,
                    "date": dates[i],
                    "level": int(round(last_sh[1])),
                }
            )
            trend = 1
            broken_sh = True
        elif last_sl and not broken_sl and closes[i] < last_sl[1]:
            ev = "CHoCH" if trend == 1 else "BOS"
            events.append(
                {
                    "type": ev,
                    "direction": "하락",
                    "idx": i,
                    "date": dates[i],
                    "level": int(round(last_sl[1])),
                }
            )
            trend = -1
            broken_sl = True

    # EQH / EQL liquidity pools (two swing highs/lows within 0.8%)
    eq_pools: List[Dict[str, Any]] = []
    for k in range(max(0, len(sh_list) - 8), len(sh_list) - 1):
        p1, p2 = sh_list[k][1], sh_list[k + 1][1]
        if p1 > 0 and abs(p1 - p2) / p1 <= 0.008:
            eq_pools.append({"type": "EQH", "price": int(round((p1 + p2) * 0.5)), "idx": sh_list[k + 1][0]})
    for k in range(max(0, len(sl_list) - 8), len(sl_list) - 1):
        p1, p2 = sl_list[k][1], sl_list[k + 1][1]
        if p1 > 0 and abs(p1 - p2) / p1 <= 0.008:
            eq_pools.append({"type": "EQL", "price": int(round((p1 + p2) * 0.5)), "idx": sl_list[k + 1][0]})

    # BSL / SSL Sweeps (wick pierces prior 20-bar high/low and closes back inside)
    sweeps: List[Dict[str, Any]] = []
    for i in range(max(20, n - 120), n):
        prior_hi = float(np.max(highs[i - 20 : i]))
        prior_lo = float(np.min(lows[i - 20 : i]))
        rng = max(highs[i] - lows[i], 1e-6)
        if lows[i] < prior_lo and closes[i] > prior_lo:
            lower_wick_pct = (min(opens[i], closes[i]) - lows[i]) / rng * 100.0
            score = int(min(100, max(45, round(50 + lower_wick_pct * 0.6))))
            sweeps.append(
                {
                    "type": "SSL Sweep",
                    "label": "SSL Sweep (저점 스윕 반등)",
                    "idx": i,
                    "date": dates[i],
                    "price": int(round(lows[i])),
                    "absorption_score": score,
                }
            )
        elif highs[i] > prior_hi and closes[i] < prior_hi:
            upper_wick_pct = (highs[i] - max(opens[i], closes[i])) / rng * 100.0
            score = int(min(100, max(45, round(50 + upper_wick_pct * 0.6))))
            sweeps.append(
                {
                    "type": "BSL Sweep",
                    "label": "BSL Sweep (고점 휩소)",
                    "idx": i,
                    "date": dates[i],
                    "price": int(round(highs[i])),
                    "absorption_score": score,
                }
            )

    # Premium / Equilibrium / Discount (recent 120-bar dealing range)
    sub_rng = df.tail(min(n, 120))
    rng_hi = float(sub_rng["High"].max())
    rng_lo = float(sub_rng["Low"].min())
    eq_price = 0.5 * (rng_hi + rng_lo)
    pd_zone = "프리미엄 구간 (50% 상단)" if cur > eq_price * 1.01 else (
        "디스카운트 구간 (50% 하단)" if cur < eq_price * 0.99 else "균형 구간 (Equilibrium 50%)"
    )

    # Prior Day / Week / Month High-Low (PDH/PDL, PWH/PWL, PMH/PML)
    pdh = int(round(float(df["High"].iloc[-2]))) if n >= 2 else None
    pdl = int(round(float(df["Low"].iloc[-2]))) if n >= 2 else None
    pwh = pwl = pmh = pml = None
    try:
        wk = df.resample("W-FRI").agg({"High": "max", "Low": "min"}).dropna()
        if len(wk) >= 2:
            pwh, pwl = int(round(float(wk["High"].iloc[-2]))), int(round(float(wk["Low"].iloc[-2])))
        mo = df.resample("ME").agg({"High": "max", "Low": "min"}).dropna()
        if len(mo) >= 2:
            pmh, pml = int(round(float(mo["High"].iloc[-2]))), int(round(float(mo["Low"].iloc[-2])))
    except Exception:
        pass

    # AI Support trendline from last two rising swing lows (or lowest support)
    ai_support_line: Optional[Dict[str, Any]] = None
    recent_sl = [s for s in sl_list if s[0] >= max(0, n - 250)]
    if len(recent_sl) >= 2:
        p1, p2 = recent_sl[-2], recent_sl[-1]
        if p2[0] > p1[0]:
            slope = (p2[1] - p1[1]) / (p2[0] - p1[0])
            proj = p2[1] + slope * ((n - 1) - p2[0])
            if proj > 0 and proj < cur * 1.15:
                ai_support_line = {
                    "idx1": p1[0],
                    "price1": int(round(p1[1])),
                    "idx2": n - 1,
                    "price2": int(round(proj)),
                    "current_level": int(round(proj)),
                }

    return {
        "available": True,
        "bias": "강세 구조" if trend == 1 else ("약세 구조" if trend == -1 else "중립 구조"),
        "latest_event": events[-1]["type"] if events else None,
        "latest_event_detail": events[-1] if events else None,
        "recent_events": events[-5:],
        "eq_pools": eq_pools[-4:],
        "sweeps": sweeps[-4:],
        "_all_sweeps": sweeps,
        "dealing_range": {
            "high": int(round(rng_hi)),
            "equilibrium": int(round(eq_price)),
            "low": int(round(rng_lo)),
            "position": pd_zone,
        },
        "session_levels": {
            "PDH": pdh, "PDL": pdl,
            "PWH": pwh, "PWL": pwl,
            "PMH": pmh, "PML": pml,
        },
        "ai_support_line": ai_support_line,
    }


# ---------------------------------------------------------------------------
# 7. Key Level Confluence (Traditional/Fibonacci/Camarilla Pivots + Round Numbers + ATR Clustering)
# ---------------------------------------------------------------------------
def compute_keylevel_confluence(
    df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    smc: Dict[str, Any],
    vol_sr: Dict[str, Any],
    fibo: Dict[str, Any],
) -> Dict[str, Any]:
    n = len(df)
    if n < 10:
        return {"available": False, "zones": []}

    cur = float(df["Close"].iloc[-1])
    atr = float(_compute_atr(df, 14).iloc[-1])
    tol = max(atr * 0.85, cur * 0.015)

    # Prior 20-bar H/L/C for Traditional, Fibonacci, Camarilla pivots
    win = df.iloc[max(0, n - 40) : max(1, n - 1)]
    ph, pl, pc = float(win["High"].max()), float(win["Low"].min()), float(win["Close"].iloc[-1])
    pr = max(ph - pl, 1e-6)
    pp = (ph + pl + pc) / 3.0

    candidates: List[Tuple[float, str, float]] = [
        (pp, "Traditional PP", 1.2),
        (2 * pp - pl, "Traditional R1", 1.1),
        (2 * pp - ph, "Traditional S1", 1.1),
        (pp + 0.618 * pr, "Fibonacci R2", 1.1),
        (pp - 0.618 * pr, "Fibonacci S2", 1.1),
        (pc + pr * 1.1 / 4.0, "Camarilla R3", 1.0),
        (pc - pr * 1.1 / 4.0, "Camarilla S3", 1.0),
    ]

    # Adaptive round numbers around current price
    step = 100000 if cur >= 500000 else (50000 if cur >= 200000 else (10000 if cur >= 50000 else (5000 if cur >= 15000 else 1000)))
    base_rn = round(cur / step) * step
    for mult in (-2, -1, 0, 1, 2):
        rn = base_rn + mult * step
        if rn > 0:
            candidates.append((float(rn), f"라운드넘버({int(rn):,})", 0.9))

    # Add ICT zones, Volume S/R, Fibo levels, Session levels
    for z in (ict_summary.get("display_zones") or []):
        mid = 0.5 * (float(z["top"]) + float(z["bottom"]))
        candidates.append((mid, z["type"], 1.5))
    for r in (vol_sr.get("resistances") or []) + (vol_sr.get("supports") or []):
        candidates.append((float(r["price"]), "볼륨 S/R", 1.5))
    for k, v in (fibo.get("levels") or {}).items():
        if k in ("0.382", "0.500", "0.618"):
            candidates.append((float(v), f"피보나치 {k}", 1.3))
    for k, v in (smc.get("session_levels") or {}).items():
        if v and k in ("PWH", "PWL", "PMH", "PML"):
            candidates.append((float(v), k, 1.1))

    # Cluster candidates within ATR tolerance
    candidates = [c for c in candidates if cur * 0.70 <= c[0] <= cur * 1.35]
    candidates.sort(key=lambda x: x[0])

    clusters: List[List[Tuple[float, str, float]]] = []
    for item in candidates:
        if not clusters or abs(item[0] - clusters[-1][-1][0]) > tol:
            clusters.append([item])
        else:
            clusters[-1].append(item)

    zones: List[Dict[str, Any]] = []
    for cl in clusters:
        unique_srcs = list(dict.fromkeys(x[1] for x in cl))
        if len(unique_srcs) < 2:
            continue
        prices = [x[0] for x in cl]
        raw_score = sum(x[2] for x in cl)
        score = int(min(99, round(raw_score * 16)))
        center = float(np.mean(prices))
        zones.append(
            {
                "price_low": int(round(min(prices))),
                "price_high": int(round(max(prices))),
                "center": int(round(center)),
                "score": score,
                "evidence_count": len(unique_srcs),
                "sources": unique_srcs[:4],
                "side": "상단 저항 합류존" if center > cur * 1.005 else ("하단 지지 합류존" if center < cur * 0.995 else "현재가 핵심 분수령"),
            }
        )

    zones.sort(key=lambda z: (z["score"], -abs(z["center"] - cur)), reverse=True)
    return {"available": True, "zones": zones[:5]}


# ---------------------------------------------------------------------------
# 8. MTF Matrix (6-Panel Dashboard + Linear Regression Channel & EMA 89)
# ---------------------------------------------------------------------------
def compute_mtf_matrix(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 15:
        return {"available": False, "tf_label": "일봉", "panels": {}}

    # Choose Weekly if >= 120 daily bars, else Daily
    if n >= 120:
        htf = df.resample("W-FRI").agg(
            {"Open": "first", "High": "max", "Low": "min", "Close": "last", "Volume": "sum"}
        ).dropna()
        tf_label = "주봉 (Weekly MTF)"
    else:
        htf = df.copy()
        tf_label = "일봉 (단기 상장)"

    if len(htf) < 10:
        htf = df.copy()
        tf_label = "일봉"

    close = htf["Close"].astype(float)
    high = htf["High"].astype(float)
    low = htf["Low"].astype(float)
    vol = htf["Volume"].astype(float)

    sma20 = close.rolling(20, min_periods=5).mean()
    sma50 = close.rolling(50, min_periods=10).mean()
    sma200 = close.rolling(200, min_periods=20).mean()

    # Swing Anchored VWAP from lowest low of recent 40 HTF bars
    tail_n = min(len(htf), 40)
    anchor_pos = len(htf) - tail_n + int(np.argmin(low.tail(tail_n).to_numpy()))
    tp = (high + low + close) / 3.0
    avwap = pd.Series(np.nan, index=htf.index, dtype=float)
    cum_pv = (tp.iloc[anchor_pos:] * vol.iloc[anchor_pos:]).cumsum()
    cum_v = vol.iloc[anchor_pos:].cumsum().replace(0.0, np.nan)
    avwap.iloc[anchor_pos:] = cum_pv / cum_v

    # Panel 2: RSI(14) + MA(9) + simple divergence check
    rsi = _compute_rsi_series(close, 14)
    rsi_ma = rsi.rolling(9, min_periods=3).mean()
    rsi_div = None
    if len(htf) >= 20 and pd.notna(rsi.iloc[-1]) and pd.notna(rsi.iloc[-10]):
        if close.iloc[-1] < close.iloc[-10] and rsi.iloc[-1] > rsi.iloc[-10] + 3:
            rsi_div = "상승 다이버전스 감지"
        elif close.iloc[-1] > close.iloc[-10] and rsi.iloc[-1] < rsi.iloc[-10] - 3:
            rsi_div = "하락 다이버전스 감지"

    # Panel 3: 4-color MACD (12, 26, 9)
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    macd_line = ema12 - ema26
    macd_sig = macd_line.ewm(span=9, adjust=False).mean()
    macd_hist = macd_line - macd_sig

    # Panel 4: RTI (Statistical Range Position 0~100 over 20 bars)
    r_hi = high.rolling(20, min_periods=5).max()
    r_lo = low.rolling(20, min_periods=5).min()
    rti = ((close - r_lo) / (r_hi - r_lo).replace(0.0, np.nan) * 100.0).fillna(50.0).clip(0.0, 100.0)

    # Panel 5: ASI (Return Z-score strength over 20 bars)
    rets = close.pct_change().fillna(0.0)
    r_mean = rets.rolling(20, min_periods=5).mean()
    r_std = rets.rolling(20, min_periods=5).std().replace(0.0, np.nan)
    asi = ((rets - r_mean) / r_std).fillna(0.0).clip(-3.5, 3.5)

    # Panel 6: Range Oscillator (deviation from 20-bar midpoint %)
    mid20 = 0.5 * (r_hi + r_lo)
    range_osc = ((close - mid20) / mid20.replace(0.0, np.nan) * 100.0).fillna(0.0)

    # Main chart Linear Regression Channel (100 bars +- 2 std) & EMA 89
    reg_n = min(len(df), 100)
    y_reg = df["Close"].astype(float).tail(reg_n).to_numpy()
    x_reg = np.arange(reg_n, dtype=float)
    slope, intercept = np.polyfit(x_reg, y_reg, 1) if reg_n >= 5 else (0.0, float(y_reg[-1]))
    reg_mid = slope * x_reg + intercept
    reg_std = float(np.std(y_reg - reg_mid)) if reg_n >= 5 else 0.0
    ema89_val = _safe_int(df["Close"].astype(float).ewm(span=89, adjust=False).mean().iloc[-1])

    htf_cur = float(close.iloc[-1])
    s20 = _safe_float(sma20.iloc[-1])
    s50 = _safe_float(sma50.iloc[-1])
    align_str = "상위 추세 강세" if (s20 and s50 and htf_cur > s20 > s50) else (
        "상위 추세 약세" if (s20 and s50 and htf_cur < s20 < s50) else "상위 추세 혼조/전환"
    )

    return {
        "available": True,
        "tf_label": tf_label,
        "alignment_summary": align_str,
        "htf_close": int(round(htf_cur)),
        "htf_sma20": _safe_int(s20),
        "htf_sma50": _safe_int(s50),
        "htf_avwap": _safe_int(avwap.iloc[-1]),
        "htf_rsi14": round(float(rsi.iloc[-1]), 1) if pd.notna(rsi.iloc[-1]) else None,
        "rsi_divergence": rsi_div,
        "macd_hist_now": round(float(macd_hist.iloc[-1]), 1) if pd.notna(macd_hist.iloc[-1]) else None,
        "macd_state": "강세 우위" if float(macd_hist.iloc[-1]) > 0 else "약세 우위",
        "rti_now": round(float(rti.iloc[-1]), 1),
        "asi_now": round(float(asi.iloc[-1]), 2),
        "range_osc_now": round(float(range_osc.iloc[-1]), 2),
        "ema89_daily": ema89_val,
        "reg_channel_upper": int(round(reg_mid[-1] + 2.0 * reg_std)),
        "reg_channel_lower": int(round(reg_mid[-1] - 2.0 * reg_std)),
        "_series": {
            "htf": htf,
            "sma20": sma20,
            "sma50": sma50,
            "sma200": sma200,
            "avwap": avwap,
            "rsi": rsi,
            "rsi_ma": rsi_ma,
            "macd_line": macd_line,
            "macd_sig": macd_sig,
            "macd_hist": macd_hist,
            "rti": rti,
            "asi": asi,
            "range_osc": range_osc,
        },
    }


# ---------------------------------------------------------------------------
# 9. Auto Pattern (13 Classic Geometric Patterns via Alternating ZigZag + EMA 200)
# ---------------------------------------------------------------------------
def compute_auto_pattern(df: pd.DataFrame, lookback: int = 120) -> Dict[str, Any]:
    n = len(df)
    if n < 30:
        return {"available": False, "detected_pattern": None}

    sub = df.tail(min(n, lookback)).copy()
    m = len(sub)
    highs = sub["High"].astype(float).to_numpy()
    lows = sub["Low"].astype(float).to_numpy()
    closes = sub["Close"].astype(float).to_numpy()
    ema200 = float(df["Close"].astype(float).ewm(span=200, adjust=False).mean().iloc[-1])

    # Alternating pivot highs & lows (non-repainting confirmed window 4,3)
    piv_hi: List[Tuple[int, float]] = []
    piv_lo: List[Tuple[int, float]] = []
    for i in range(4, m - 3):
        if highs[i] == np.max(highs[i - 4 : i + 4]):
            piv_hi.append((i, float(highs[i])))
        if lows[i] == np.min(lows[i - 4 : i + 4]):
            piv_lo.append((i, float(lows[i])))

    if len(piv_hi) < 2 or len(piv_lo) < 2:
        return {"available": True, "detected_pattern": None, "ema200": int(round(ema200))}

    h_pts = piv_hi[-3:] if len(piv_hi) >= 3 else piv_hi[-2:]
    l_pts = piv_lo[-3:] if len(piv_lo) >= 3 else piv_lo[-2:]
    hx, hy = np.array([p[0] for p in h_pts], dtype=float), np.array([p[1] for p in h_pts], dtype=float)
    lx, ly = np.array([p[0] for p in l_pts], dtype=float), np.array([p[1] for p in l_pts], dtype=float)

    h_slope, h_int = np.polyfit(hx, hy, 1)
    l_slope, l_int = np.polyfit(lx, ly, 1)

    cur = float(closes[-1])
    norm_h = (h_slope / cur) * 100.0 if cur > 0 else 0.0
    norm_l = (l_slope / cur) * 100.0 if cur > 0 else 0.0
    flat_th = 0.04

    if abs(norm_h) <= flat_th and norm_l > flat_th:
        pattern_name = "상승 삼각형 (Ascending Triangle)"
    elif norm_h < -flat_th and abs(norm_l) <= flat_th:
        pattern_name = "하락 삼각형 (Descending Triangle)"
    elif norm_h < -flat_th and norm_l > flat_th:
        pattern_name = "대칭 삼각형 (Symmetrical Triangle)"
    elif norm_h > flat_th and norm_l < -flat_th:
        pattern_name = "확산 삼각형 (Broadening Triangle)"
    elif norm_h > flat_th and norm_l > flat_th:
        if norm_l > norm_h * 1.25:
            pattern_name = "상승 수렴 쐐기 (Rising Wedge)"
        elif norm_h > norm_l * 1.25:
            pattern_name = "상승 확산 쐐기 (Expanding Rising Wedge)"
        else:
            pattern_name = "상승 채널 (Ascending Channel)"
    elif norm_h < -flat_th and norm_l < -flat_th:
        if norm_h < norm_l * 1.25:
            pattern_name = "하락 수렴 쐐기 (Falling Wedge)"
        elif norm_l < norm_h * 1.25:
            pattern_name = "하락 확산 쐐기 (Expanding Falling Wedge)"
        else:
            pattern_name = "하락 채널 (Descending Channel)"
    else:
        pattern_name = "횡보 채널 (Horizontal Channel)"

    start_x = int(min(hx[0], lx[0]))
    end_x = m - 1
    upper_end = float(h_slope * end_x + h_int)
    lower_end = float(l_slope * end_x + l_int)
    status = "상단 경계선 돌파" if cur > upper_end * 1.005 else (
        "하단 경계선 이탈" if cur < lower_end * 0.995 else "패턴 내부 진행 중"
    )

    return {
        "available": True,
        "detected_pattern": pattern_name,
        "status": status,
        "upper_end": int(round(upper_end)),
        "lower_end": int(round(lower_end)),
        "ema200": int(round(ema200)),
        "ema200_filter": "EMA 200 상회 (장기 상승 우위)" if cur >= ema200 else "EMA 200 하회 (장기 조정 구간)",
        "_line": {
            "start_x": start_x,
            "end_x": end_x,
            "upper_start": float(h_slope * start_x + h_int),
            "upper_end": upper_end,
            "lower_start": float(l_slope * start_x + l_int),
            "lower_end": lower_end,
            "lookback_len": m,
        },
    }


# ---------------------------------------------------------------------------
# 10. SuperTrend + LazyBear Squeeze Momentum + Williams Vix Fix (TOP 5 Pack)
# ---------------------------------------------------------------------------
def compute_supertrend_squeeze_vixfix(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 20:
        return {"available": False}

    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    close = df["Close"].astype(float)
    hl2 = 0.5 * (high + low)
    atr10 = _compute_atr(df, 10)
    upper_basic = (hl2 + 3.0 * atr10).to_numpy()
    lower_basic = (hl2 - 3.0 * atr10).to_numpy()
    c_arr = close.to_numpy()

    st_upper = np.copy(upper_basic)
    st_lower = np.copy(lower_basic)
    st_dir = np.ones(n, dtype=int)
    st_line = np.full(n, np.nan)

    for i in range(1, n):
        st_upper[i] = upper_basic[i] if (upper_basic[i] < st_upper[i - 1] or c_arr[i - 1] > st_upper[i - 1]) else st_upper[i - 1]
        st_lower[i] = lower_basic[i] if (lower_basic[i] > st_lower[i - 1] or c_arr[i - 1] < st_lower[i - 1]) else st_lower[i - 1]
        if st_dir[i - 1] == 1:
            st_dir[i] = -1 if c_arr[i] < st_lower[i] else 1
        else:
            st_dir[i] = 1 if c_arr[i] > st_upper[i] else -1
        st_line[i] = st_lower[i] if st_dir[i] == 1 else st_upper[i]

    adx, _, _ = _compute_adx_di(df, 14)
    adx_now = round(float(adx.iloc[-1]), 1)

    # LazyBear Squeeze Momentum (BB 20,2.0 vs KC 20,1.5)
    bb_mid = close.rolling(20, min_periods=5).mean()
    bb_std = close.rolling(20, min_periods=5).std(ddof=0)
    bb_up, bb_lo = bb_mid + 2.0 * bb_std, bb_mid - 2.0 * bb_std

    atr20 = _compute_atr(df, 20)
    kc_up, kc_lo = bb_mid + 1.5 * atr20, bb_mid - 1.5 * atr20
    squeeze_on = (bb_lo > kc_lo) & (bb_up < kc_up)

    hh20 = high.rolling(20, min_periods=5).max()
    ll20 = low.rolling(20, min_periods=5).min()
    mid_hl_sma = 0.5 * (0.5 * (hh20 + ll20) + bb_mid)
    delta_sq = (close - mid_hl_sma).fillna(0.0).to_numpy()
    sq_mom = np.zeros(n, dtype=float)
    x20 = np.arange(20, dtype=float)
    for i in range(19, n):
        seg = delta_sq[i - 19 : i + 1]
        m_s, b_s = np.polyfit(x20, seg, 1)
        sq_mom[i] = m_s * 19.0 + b_s

    # Williams Vix Fix (22)
    hc22 = close.rolling(22, min_periods=5).max().replace(0.0, np.nan)
    wvf = ((hc22 - low) / hc22 * 100.0).fillna(0.0)
    wvf_mid = wvf.rolling(20, min_periods=5).mean()
    wvf_std = wvf.rolling(20, min_periods=5).std(ddof=0)
    wvf_upper = (wvf_mid + 2.0 * wvf_std).fillna(0.0)
    wvf_range_hi = (wvf.rolling(50, min_periods=10).max() * 0.85).fillna(0.0)
    wvf_spike = (wvf >= wvf_upper) | (wvf >= wvf_range_hi)

    return {
        "available": True,
        "supertrend_state": "상승 추세 (Bullish)" if st_dir[-1] == 1 else "하락 추세 (Bearish)",
        "supertrend_level": _safe_int(st_line[-1]),
        "adx14": adx_now,
        "adx_sideways_warning": bool(adx_now < 20.0),
        "squeeze_on": bool(squeeze_on.iloc[-1]),
        "squeeze_state": "압축 진행 (BB⊂KC 스퀴즈 ON)" if bool(squeeze_on.iloc[-1]) else "변동성 해제/확장 (스퀴즈 OFF)",
        "squeeze_mom_now": round(float(sq_mom[-1]), 1),
        "vix_fix_now": round(float(wvf.iloc[-1]), 2),
        "vix_fix_spike": bool(wvf_spike.iloc[-1]),
        "vix_fix_state": "단기 투매 공포 과열 구간 감지" if bool(wvf_spike.iloc[-1]) else "일반 변동성 구간",
        "_series": {
            "st_line": pd.Series(st_line, index=df.index),
            "st_dir": pd.Series(st_dir, index=df.index),
            "squeeze_on": squeeze_on,
            "sq_mom": pd.Series(sq_mom, index=df.index),
            "wvf": wvf,
            "wvf_upper": wvf_upper,
            "wvf_spike": wvf_spike,
        },
    }


# ---------------------------------------------------------------------------
# 11. Classic Pack (Ichimoku 9/26/52 + 26-bar Cloud + 5-EMA Ribbon + BB + Slow Stoch + ADX)
# ---------------------------------------------------------------------------
def compute_classic_pack(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 20:
        return {"available": False}

    high = df["High"].astype(float)
    low = df["Low"].astype(float)
    close = df["Close"].astype(float)
    cur = float(close.iloc[-1])

    # Ichimoku (9, 26, 52)
    tenkan = 0.5 * (high.rolling(9, min_periods=3).max() + low.rolling(9, min_periods=3).min())
    kijun = 0.5 * (high.rolling(26, min_periods=5).max() + low.rolling(26, min_periods=5).min())
    span_a_raw = 0.5 * (tenkan + kijun)
    span_b_raw = 0.5 * (high.rolling(52, min_periods=10).max() + low.rolling(52, min_periods=10).min())
    span_a = span_a_raw.shift(26)
    span_b = span_b_raw.shift(26)

    # Future 26-bar projected cloud values (last 26 raw values)
    fut_a = span_a_raw.tail(min(26, n)).to_numpy()
    fut_b = span_b_raw.tail(min(26, n)).to_numpy()

    sa_now = _safe_float(span_a.iloc[-1])
    sb_now = _safe_float(span_b.iloc[-1])
    ichi_pos = "구름대 형성 전"
    if sa_now is not None and sb_now is not None:
        top_c, bot_c = max(sa_now, sb_now), min(sa_now, sb_now)
        if cur > top_c:
            ichi_pos = "구름대 상단 (강세 영역)"
        elif cur < bot_c:
            ichi_pos = "구름대 하단 (약세 영역)"
        else:
            ichi_pos = "구름대 내부 (방향성 탐색)"

    # 5-EMA Ribbon (9, 21, 50, 100, 200)
    emas = {p: close.ewm(span=p, adjust=False).mean() for p in (9, 21, 50, 100, 200)}
    e_vals = {f"ema{p}": _safe_int(emas[p].iloc[-1]) for p in (9, 21, 50, 100, 200)}
    if emas[9].iloc[-1] > emas[21].iloc[-1] > emas[50].iloc[-1] > emas[100].iloc[-1] > emas[200].iloc[-1]:
        ema_align = "완전 정배열"
    elif emas[9].iloc[-1] < emas[21].iloc[-1] < emas[50].iloc[-1] < emas[100].iloc[-1] < emas[200].iloc[-1]:
        ema_align = "완전 역배열"
    else:
        ema_align = "혼조 배열"

    # Slow Stochastic (14, 3, 3)
    ll14 = low.rolling(14, min_periods=5).min()
    hh14 = high.rolling(14, min_periods=5).max()
    fast_k = ((close - ll14) / (hh14 - ll14).replace(0.0, np.nan) * 100.0).fillna(50.0).clip(0.0, 100.0)
    slow_k = fast_k.rolling(3, min_periods=1).mean()
    slow_d = slow_k.rolling(3, min_periods=1).mean()

    adx, plus_di, minus_di = _compute_adx_di(df, 14)

    return {
        "available": True,
        "ichimoku_position": ichi_pos,
        "tenkan": _safe_int(tenkan.iloc[-1]),
        "kijun": _safe_int(kijun.iloc[-1]),
        "cloud_span_a": _safe_int(sa_now),
        "cloud_span_b": _safe_int(sb_now),
        "ema_ribbon": e_vals,
        "ema_alignment": ema_align,
        "stoch_k": round(float(slow_k.iloc[-1]), 1),
        "stoch_d": round(float(slow_d.iloc[-1]), 1),
        "stoch_state": "과매수 (80↑)" if float(slow_k.iloc[-1]) >= 80 else ("과매도 (20↓)" if float(slow_k.iloc[-1]) <= 20 else "중립 구간"),
        "adx14": round(float(adx.iloc[-1]), 1),
        "plus_di": round(float(plus_di.iloc[-1]), 1),
        "minus_di": round(float(minus_di.iloc[-1]), 1),
        "_series": {
            "tenkan": tenkan,
            "kijun": kijun,
            "span_a": span_a,
            "span_b": span_b,
            "fut_a": fut_a,
            "fut_b": fut_b,
            "emas": emas,
            "slow_k": slow_k,
            "slow_d": slow_d,
            "adx": adx,
            "plus_di": plus_di,
            "minus_di": minus_di,
        },
    }


# ---------------------------------------------------------------------------
# 12. Institutional / Foreign Accumulation Zone (KRX Net-Buy Avg Price or VPVR Fallback)
# ---------------------------------------------------------------------------
def compute_inst_accumulation(
    df: pd.DataFrame,
    deal_trends: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    n = len(df)
    if n < 5:
        return {"available": False, "mode": "none", "bins": []}

    cur = float(df["Close"].iloc[-1])
    rows = deal_trends or []

    # Chronological Running Inventory average cost (matches DAJAVATA chart_scanner.js)
    rows_sorted = sorted(
        [r for r in rows if isinstance(r, dict)],
        key=lambda r: str(r.get("date") or ""),
    )

    def _run_inventory(flow_key: str) -> Tuple[float, float, float, float]:
        inv = 0.0
        cost = 0.0
        pos_qty = 0.0
        pos_val = 0.0
        for r in rows_sorted:
            prc = _parse_kr_num(r.get("close"))
            qty = _parse_kr_num(r.get(flow_key))
            if prc <= 0:
                continue
            if qty > 0:
                pos_qty += qty
                pos_val += qty * prc
                new_inv = inv + qty
                cost = prc if inv <= 0.0 else (inv * cost + qty * prc) / new_inv
                inv = new_inv
            elif qty < 0 and inv > 0:
                inv = max(0.0, inv + qty)
                if inv == 0.0:
                    cost = 0.0
        return inv, cost, pos_qty, pos_val

    f_inv, f_cost, f_qty_sum, f_val_sum = _run_inventory("foreign_net")
    o_inv, o_cost, o_qty_sum, o_val_sum = _run_inventory("organ_net")

    net_samples: List[Tuple[float, float]] = []
    for r in rows_sorted:
        prc = _parse_kr_num(r.get("close"))
        fn = _parse_kr_num(r.get("foreign_net"))
        on = _parse_kr_num(r.get("organ_net"))
        if prc <= 0:
            continue
        comb = fn + on
        if comb > 0:
            net_samples.append((prc, comb))

    if len(net_samples) >= 8 and (f_qty_sum > 0 or o_qty_sum > 0):
        f_avg_raw = f_cost if f_inv > 0 and f_cost > 0 else (f_val_sum / f_qty_sum if f_qty_sum > 0 else None)
        o_avg_raw = o_cost if o_inv > 0 and o_cost > 0 else (o_val_sum / o_qty_sum if o_qty_sum > 0 else None)
        f_avg = int(round(f_avg_raw)) if f_avg_raw else None
        o_avg = int(round(o_avg_raw)) if o_avg_raw else None
        if (f_inv + o_inv) > 0 and (f_inv * f_cost + o_inv * o_cost) > 0:
            combined_avg = int(round((f_inv * f_cost + o_inv * o_cost) / (f_inv + o_inv)))
        else:
            combined_avg = int(round((f_val_sum + o_val_sum) / (f_qty_sum + o_qty_sum)))
        prices = [p for p, _ in net_samples]
        lo, hi = min(prices), max(prices)
        if hi <= lo:
            hi = lo * 1.02
        edges = np.linspace(lo, hi, 13)
        bins_out: List[Dict[str, Any]] = []
        for b in range(len(edges) - 1):
            b_lo, b_hi = float(edges[b]), float(edges[b + 1])
            q = sum(wt for p, wt in net_samples if b_lo <= p <= b_hi)
            bins_out.append({"low": int(round(b_lo)), "high": int(round(b_hi)), "mid": int(round(0.5 * (b_lo + b_hi))), "weight": float(q)})
        poc = max(bins_out, key=lambda x: x["weight"])["mid"] if bins_out else combined_avg
        return {
            "available": True,
            "mode": "KRX 외인·기관 순매수 매집대 (Running Inventory)",
            "sample_days": len(rows_sorted),
            "foreign_avg_price": f_avg,
            "organ_avg_price": o_avg,
            "foreign_net_inv": int(round(f_inv)),
            "organ_net_inv": int(round(o_inv)),
            "combined_avg_price": combined_avg,
            "poc_price": poc,
            "vs_avg_pct": round((cur - combined_avg) / combined_avg * 100.0, 2) if combined_avg else None,
            "bins": bins_out,
        }

    # VPVR fallback from recent 180-bar OHLCV volume profile
    sub = df.tail(min(n, 180))
    lo, hi = float(sub["Low"].min()), float(sub["High"].max())
    if hi <= lo:
        return {"available": False, "mode": "none", "bins": []}
    edges = np.linspace(lo, hi, 15)
    tp = ((sub["High"] + sub["Low"] + sub["Close"]) / 3.0).to_numpy()
    vs = sub["Volume"].astype(float).to_numpy()
    bins_out = []
    for b in range(len(edges) - 1):
        b_lo, b_hi = float(edges[b]), float(edges[b + 1])
        mask = (tp >= b_lo) & (tp <= b_hi)
        bins_out.append({"low": int(round(b_lo)), "high": int(round(b_hi)), "mid": int(round(0.5 * (b_lo + b_hi))), "weight": float(vs[mask].sum())})
    poc = max(bins_out, key=lambda x: x["weight"])["mid"]
    return {
        "available": True,
        "mode": "대량거래 VPVR 매물대 (폴백)",
        "sample_days": len(sub),
        "foreign_avg_price": None,
        "organ_avg_price": None,
        "combined_avg_price": poc,
        "poc_price": poc,
        "vs_avg_pct": round((cur - poc) / poc * 100.0, 2) if poc else None,
        "bins": bins_out,
    }


# ---------------------------------------------------------------------------
# 13. Time Machine (3,000-run Monte Carlo Bootstrap)
# ---------------------------------------------------------------------------
def compute_timemachine_bootstrap(
    df: pd.DataFrame,
    stock_code: str = "",
    n_sims: int = 3000,
    horizon: int = 40,
) -> Dict[str, Any]:
    rets = df["Close"].astype(float).pct_change().dropna().to_numpy()
    rets = rets[np.isfinite(rets)]
    if len(rets) < 20:
        return {"available": False, "profiles": []}

    seed_src = f"{stock_code}_{len(rets)}_{df.index[-1].strftime('%Y%m%d')}".encode("utf-8")
    seed = int(hashlib.sha256(seed_src).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)

    # Sample (n_sims, horizon) daily returns with replacement
    sampled = rng.choice(rets, size=(n_sims, horizon), replace=True)
    cum_paths = np.cumprod(1.0 + sampled, axis=1)  # shape (n_sims, horizon)

    profiles_spec = [
        ("단기 (+5% / -3%)", 1.05, 0.97),
        ("스윙 (+8% / -4%)", 1.08, 0.96),
        ("추세 (+15% / -6%)", 1.15, 0.94),
    ]
    profiles: List[Dict[str, Any]] = []
    swing_terminal = (cum_paths[:, -1] - 1.0) * 100.0

    for label, up_th, dn_th in profiles_spec:
        hit_up = cum_paths >= up_th
        hit_dn = cum_paths <= dn_th
        any_up = hit_up.any(axis=1)
        any_dn = hit_dn.any(axis=1)
        first_up = np.where(any_up, np.argmax(hit_up, axis=1), horizon + 1)
        first_dn = np.where(any_dn, np.argmax(hit_dn, axis=1), horizon + 1)

        up_first = int(np.sum((first_up < first_dn) & any_up))
        dn_first = int(np.sum((first_dn < first_up) & any_dn))
        undecided = n_sims - up_first - dn_first
        profiles.append(
            {
                "profile": label,
                "target_first_pct": round(up_first / n_sims * 100.0, 1),
                "stop_first_pct": round(dn_first / n_sims * 100.0, 1),
                "undecided_pct": round(undecided / n_sims * 100.0, 1),
            }
        )

    return {
        "available": True,
        "simulations": n_sims,
        "horizon_days": horizon,
        "daily_vol_pct": round(float(np.std(rets) * 100.0), 2),
        "median_40d_return_pct": round(float(np.median(swing_terminal)), 2),
        "p10_40d_return_pct": round(float(np.percentile(swing_terminal, 10)), 2),
        "p90_40d_return_pct": round(float(np.percentile(swing_terminal, 90)), 2),
        "profiles": profiles,
        "_terminal_returns": swing_terminal,
    }


# ---------------------------------------------------------------------------
# 14. 1:1 Comparison Overlay (RS Alpha & Correlation r vs Benchmark / Peer)
# ---------------------------------------------------------------------------
def compute_compare_overlay(
    df: pd.DataFrame,
    compare_dfs: Optional[Dict[str, Dict[str, Any]]] = None,
    lookback: int = 180,
) -> Dict[str, Any]:
    if not compare_dfs or len(df) < 15:
        return {"available": False, "comparisons": []}

    stock_close = df["Close"].astype(float).tail(min(len(df), lookback))
    comparisons: List[Dict[str, Any]] = []
    curves: Dict[str, pd.Series] = {}

    if not stock_close.empty and stock_close.iloc[0] > 0:
        curves["target"] = (stock_close / stock_close.iloc[0]) * 100.0

    for key, info in compare_dfs.items():
        cdf = info.get("df")
        label = str(info.get("label") or key)
        if cdf is None or not isinstance(cdf, pd.DataFrame) or cdf.empty:
            continue
        joined = pd.concat(
            [stock_close.rename("target"), cdf["Close"].astype(float).rename("bench")],
            axis=1,
            join="inner",
        ).dropna()
        if len(joined) < 10 or joined["target"].iloc[0] <= 0 or joined["bench"].iloc[0] <= 0:
            continue

        t_ret = (joined["target"].iloc[-1] / joined["target"].iloc[0] - 1.0) * 100.0
        b_ret = (joined["bench"].iloc[-1] / joined["bench"].iloc[0] - 1.0) * 100.0
        rs_alpha = round(float(t_ret - b_ret), 2)
        rets_j = joined.pct_change().dropna()
        corr = round(float(rets_j["target"].corr(rets_j["bench"])), 2) if len(rets_j) >= 5 else None
        if corr is not None and math.isnan(corr):
            corr = None

        norm_b = (joined["bench"] / joined["bench"].iloc[0]) * 100.0
        curves[label] = norm_b
        comparisons.append(
            {
                "key": key,
                "label": label,
                "bars": len(joined),
                "target_return_pct": round(float(t_ret), 2),
                "bench_return_pct": round(float(b_ret), 2),
                "rs_alpha_pctp": rs_alpha,
                "correlation_r": corr,
                "meta": info.get("meta") or {},
            }
        )

    return {
        "available": bool(comparisons),
        "comparisons": comparisons,
        "_curves": curves,
    }


# ---------------------------------------------------------------------------
# 15. 4-Axis Quantitative Observation Scorecard (Trend / Confirmation / Volatility / Participation)
# ---------------------------------------------------------------------------
def compute_four_axis_score(
    df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    vcp: Dict[str, Any],
    smc: Dict[str, Any],
    st_sq: Dict[str, Any],
    classic: Dict[str, Any],
) -> Dict[str, Any]:
    if len(df) < 15:
        return {"available": False, "total": 50, "axes": {}}

    # 1. Trend (0~100)
    trend_pts = 50
    if vcp.get("stage2_pass"):
        trend_pts += 20
    if smc.get("bias") == "강세 구조":
        trend_pts += 15
    elif smc.get("bias") == "약세 구조":
        trend_pts -= 15
    if st_sq.get("supertrend_state", "").startswith("상승"):
        trend_pts += 10
    elif st_sq.get("supertrend_state", "").startswith("하락"):
        trend_pts -= 10
    if classic.get("ema_alignment") == "완전 정배열":
        trend_pts += 10
    elif classic.get("ema_alignment") == "완전 역배열":
        trend_pts -= 10
    trend_pts = int(max(10, min(98, trend_pts)))

    # 2. Confirmation (0~100)
    rsi = (ict_summary.get("rsi") or {}).get("rsi14")
    conf_pts = 50
    if isinstance(rsi, (int, float)):
        if 50 <= rsi <= 68:
            conf_pts += 18
        elif rsi > 75:
            conf_pts -= 8
        elif rsi < 30:
            conf_pts -= 12
    if classic.get("ichimoku_position", "").startswith("구름대 상단"):
        conf_pts += 15
    elif classic.get("ichimoku_position", "").startswith("구름대 하단"):
        conf_pts -= 12
    if (classic.get("adx14") or 0) >= 22:
        conf_pts += 10
    conf_pts = int(max(10, min(98, conf_pts)))

    # 3. Volatility (0~100 — higher means healthy controlled/squeezed volatility)
    vol_pts = 55
    if vcp.get("is_contracting"):
        vol_pts += 22
    if st_sq.get("squeeze_on"):
        vol_pts += 15
    bw = (ict_summary.get("bollinger") or {}).get("bandwidth_pct")
    if isinstance(bw, (int, float)):
        if bw <= 15.0:
            vol_pts += 10
        elif bw >= 40.0:
            vol_pts -= 15
    vol_pts = int(max(10, min(98, vol_pts)))

    # 4. Participation (0~100 — volume & institutional balance)
    vol_s = df["Volume"].astype(float)
    v5 = float(vol_s.tail(5).mean())
    v20 = float(vol_s.tail(min(len(df), 20)).mean()) or 1.0
    vr = v5 / v20
    part_pts = 55
    if 0.85 <= vr <= 2.2:
        part_pts += 15
    elif vr > 2.2:
        part_pts += 22
    elif vr < 0.6:
        part_pts -= 10
    if (ict_summary.get("active_counts") or {}).get("bullish_ob", 0) > 0:
        part_pts += 8
    part_pts = int(max(10, min(98, part_pts)))

    total = int(round((trend_pts + conf_pts + vol_pts + part_pts) / 4.0))
    return {
        "available": True,
        "total": total,
        "axes": {
            "추세 (Trend)": trend_pts,
            "확인 (Confirmation)": conf_pts,
            "변동성 (Volatility)": vol_pts,
            "참여도 (Participation)": part_pts,
        },
    }


# ===========================================================================
# 2차 업그레이드 신규 6대 퀀트 랩 엔진 (#14 ~ #19) + VRVP + 19대 컨센서스 + 18대 백테스터
# (100% 인과적 · Zero-Lookahead · 경계값 방어 · 홈페이지 정본 수식 1:1 정합)
# ===========================================================================

def _compute_wma_arr(arr: np.ndarray, length: int) -> np.ndarray:
    n = len(arr)
    out = np.full(n, np.nan, dtype=float)
    if length < 1 or n < length:
        return out
    weights = np.arange(1, length + 1, dtype=float)
    w_sum = float(weights.sum())
    for i in range(length - 1, n):
        seg = arr[i - length + 1 : i + 1]
        if np.isfinite(seg).all():
            out[i] = float(np.dot(seg, weights)) / w_sum
    return out


def _compute_cci_arr(df: pd.DataFrame, length: int = 20) -> np.ndarray:
    tp = ((df["High"].astype(float) + df["Low"].astype(float) + df["Close"].astype(float)) / 3.0).to_numpy()
    n = len(tp)
    out = np.full(n, np.nan, dtype=float)
    if n < length:
        return out
    for i in range(length - 1, n):
        seg = tp[i - length + 1 : i + 1]
        mu = float(np.mean(seg))
        mad = float(np.mean(np.abs(seg - mu)))
        out[i] = (tp[i] - mu) / (0.015 * mad) if mad > 1e-9 else 0.0
    return out


def _compute_mfi_arr(df: pd.DataFrame, length: int = 14) -> np.ndarray:
    high = df["High"].astype(float).to_numpy()
    low = df["Low"].astype(float).to_numpy()
    close = df["Close"].astype(float).to_numpy()
    vol = np.maximum(df["Volume"].astype(float).to_numpy(), 0.0)
    n = len(close)
    out = np.full(n, np.nan, dtype=float)
    if n <= length:
        return out
    tp = (high + low + close) / 3.0
    pos_mf = np.zeros(n, dtype=float)
    neg_mf = np.zeros(n, dtype=float)
    for i in range(1, n):
        raw = tp[i] * vol[i]
        if tp[i] > tp[i - 1]:
            pos_mf[i] = raw
        elif tp[i] < tp[i - 1]:
            neg_mf[i] = raw
    for i in range(length, n):
        ps = float(np.sum(pos_mf[i - length + 1 : i + 1]))
        ns = float(np.sum(neg_mf[i - length + 1 : i + 1]))
        if ps + ns <= 1e-9:
            out[i] = 50.0
        elif ns <= 1e-9:
            out[i] = 100.0
        else:
            out[i] = 100.0 - (100.0 / (1.0 + ps / ns))
    return out


def _compute_wavetrend_core(df: pd.DataFrame, ch_len: int = 10, avg_len: int = 21) -> Tuple[np.ndarray, np.ndarray]:
    hlc3 = (df["High"].astype(float) + df["Low"].astype(float) + df["Close"].astype(float)) / 3.0
    esa = hlc3.ewm(span=ch_len, adjust=False).mean()
    d = (hlc3 - esa).abs().ewm(span=ch_len, adjust=False).mean()
    ci = ((hlc3 - esa) / (0.015 * d).replace(0.0, np.nan)).fillna(0.0).clip(-150.0, 150.0)
    wt1 = ci.ewm(span=avg_len, adjust=False).mean()
    wt2 = wt1.rolling(4, min_periods=1).mean()
    return wt1.to_numpy(dtype=float), wt2.to_numpy(dtype=float)


def _compute_causal_rq_kernel(closes: np.ndarray, h: float = 8.0, r: float = 8.0, lookback: int = 48) -> np.ndarray:
    """100% causal endpoint Rational Quadratic Kernel: bar i uses ONLY closes[i-d] (d>=0)."""
    n = len(closes)
    out = np.copy(closes).astype(float)
    if n == 0:
        return out
    dists = np.arange(lookback + 1, dtype=float)
    weights = np.power(1.0 + (dists * dists) / (2.0 * r * h * h), -r)
    for i in range(n):
        max_d = min(i, lookback)
        w = weights[: max_d + 1]
        seg = closes[i - max_d : i + 1][::-1]
        out[i] = float(np.dot(seg, w)) / float(w.sum())
    return out


# ---------------------------------------------------------------------------
# Engine 14: Brian Shannon Anchored VWAP (Higher-Low Re-anchoring + +-1/2 sigma + SMA20)
# ---------------------------------------------------------------------------
def compute_anchored_vwap(df: pd.DataFrame, swing_len: int = 7) -> Dict[str, Any]:
    n = len(df)
    if n < 30:
        return {"available": False, "signals": []}

    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    opens = df["Open"].astype(float).to_numpy()
    vols = np.maximum(df["Volume"].astype(float).to_numpy(), 0.0)
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    cur = float(closes[-1])
    if cur <= 0:
        return {"available": False, "signals": []}

    atr14 = _compute_atr(df, 14).to_numpy()
    sma20 = df["Close"].astype(float).rolling(20, min_periods=5).mean().to_numpy()
    avg_vol20 = pd.Series(vols).rolling(20, min_periods=1).mean().to_numpy()

    # Causal confirmed swing lows & highs (confirmed at i = p + swing_len)
    low_confirm: Dict[int, Dict[str, Any]] = {}
    high_confirm: Dict[int, Dict[str, Any]] = {}
    for i in range(swing_len * 2, n):
        p = i - swing_len
        p_lo, p_hi = lows[p], highs[p]
        is_l = p_lo > 0 and p_lo <= float(np.min(lows[p - swing_len : p + swing_len + 1]))
        is_h = p_hi > 0 and p_hi >= float(np.max(highs[p - swing_len : p + swing_len + 1]))
        if is_l:
            low_confirm[i] = {"idx": p, "price": p_lo, "date": dates[p]}
        if is_h:
            high_confirm[i] = {"idx": p, "price": p_hi, "date": dates[p]}

    def _calc_avwap_line(anchor_idx: int) -> np.ndarray:
        out = np.full(n, np.nan, dtype=float)
        pv = vv = 0.0
        for k in range(anchor_idx, n):
            typ = (highs[k] + lows[k] + closes[k]) / 3.0
            v = vols[k] if vols[k] > 0 else 1.0
            pv += typ * v
            vv += v
            out[k] = pv / vv if vv > 0 else typ
        return out

    def _calc_avwap_with_bands(anchor_idx: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        out = np.full(n, np.nan, dtype=float)
        u1 = np.full(n, np.nan, dtype=float)
        l1 = np.full(n, np.nan, dtype=float)
        u2 = np.full(n, np.nan, dtype=float)
        l2 = np.full(n, np.nan, dtype=float)
        pv = pv2 = vv = 0.0
        for k in range(anchor_idx, n):
            typ = (highs[k] + lows[k] + closes[k]) / 3.0
            v = vols[k] if vols[k] > 0 else 1.0
            pv += typ * v
            pv2 += typ * typ * v
            vv += v
            vwap = pv / vv if vv > 0 else typ
            out[k] = vwap
            var = max(0.0, (pv2 / vv) - (vwap * vwap)) if vv > 0 else 0.0
            sd = math.sqrt(var)
            u1[k] = vwap + sd
            l1[k] = max(1e-4, vwap - sd)
            u2[k] = vwap + 2.0 * sd
            l2[k] = max(1e-4, vwap - 2.0 * sd)
        return out, u1, l1, u2, l2

    # Seed initial anchors from first window
    init_win = min(n, max(swing_len * 2, 20))
    init_lo = int(np.argmin(lows[:init_win]))
    init_hi = int(np.argmax(highs[:init_win]))
    cur_lo_anchor = {"idx": init_lo, "price": float(lows[init_lo]), "date": dates[init_lo]}
    cur_hi_anchor = {"idx": init_hi, "price": float(highs[init_hi]), "date": dates[init_hi]}
    prev_lo_price = cur_lo_anchor["price"]
    cur_lo_ser = _calc_avwap_line(init_lo)
    cur_hi_ser = _calc_avwap_line(init_hi)

    active_lo = np.full(n, np.nan, dtype=float)
    active_hi = np.full(n, np.nan, dtype=float)
    signals: List[Dict[str, Any]] = []
    reanchor_cnt = 0

    for i in range(swing_len * 2, n):
        if i in high_confirm:
            sh = high_confirm[i]
            if sh["price"] >= cur_hi_anchor["price"] * 0.96 or (sh["idx"] - cur_hi_anchor["idx"]) >= 35:
                cur_hi_anchor = sh
                cur_hi_ser = _calc_avwap_line(sh["idx"])
        if i in low_confirm:
            sl = low_confirm[i]
            is_hl = sl["price"] > prev_lo_price * 1.003
            stale = (sl["idx"] - cur_lo_anchor["idx"]) >= 55
            lower_reset = sl["price"] < cur_lo_anchor["price"] * 0.97
            if is_hl or stale or lower_reset:
                cur_lo_anchor = sl
                cur_lo_ser = _calc_avwap_line(sl["idx"])
                if is_hl:
                    reanchor_cnt += 1
            prev_lo_price = sl["price"]

        v_lo = float(cur_lo_ser[i])
        v_hi = float(cur_hi_ser[i])
        active_lo[i] = v_lo
        active_hi[i] = v_hi
        if not np.isfinite(v_lo) or v_lo <= 0:
            continue

        atr = atr14[i] if (np.isfinite(atr14[i]) and atr14[i] > 0) else cur * 0.02
        v_prev = float(cur_lo_ser[i - 5]) if (i >= 5 and np.isfinite(cur_lo_ser[i - 5])) else v_lo
        slope_norm = (v_lo - v_prev) / max(atr, 1e-9)
        prev_c = closes[i - 1]
        prev_lo_v = active_lo[i - 1] if np.isfinite(active_lo[i - 1]) else v_lo

        # 5-step Shannon observational signals (100% causal)
        if lows[i] <= v_lo * 1.006 and closes[i] > v_lo and closes[i] > opens[i] and slope_norm >= 0.04:
            if not signals or (i - signals[-1]["idx"]) >= 5:
                signals.append({"idx": i, "date": dates[i], "dir": 1, "kind": "pullback", "price": int(round(closes[i])), "label": "AVWAP 눌림 지지 관찰"})
        elif prev_c < prev_lo_v and closes[i] > v_lo and (avg_vol20[i] <= 0 or vols[i] >= avg_vol20[i] * 1.1):
            if not signals or (i - signals[-1]["idx"]) >= 5:
                signals.append({"idx": i, "date": dates[i], "dir": 1, "kind": "reclaim", "price": int(round(closes[i])), "label": "AVWAP 재안착 관찰"})
        elif np.isfinite(v_hi) and prev_c <= v_hi and closes[i] > v_hi:
            if not signals or (i - signals[-1]["idx"]) >= 5:
                signals.append({"idx": i, "date": dates[i], "dir": 1, "kind": "breakout", "price": int(round(closes[i])), "label": "고점 AVWAP 돌파 관찰"})
        elif prev_c >= prev_lo_v and closes[i] < v_lo:
            if not signals or (i - signals[-1]["idx"]) >= 5:
                signals.append({"idx": i, "date": dates[i], "dir": -1, "kind": "exit", "price": int(round(closes[i])), "label": "지지 AVWAP 이탈 관찰"})

    # Final bands from latest low anchor + cycle high within ~180 bars + max volume bar in last 20 bars
    lo_vwap, u1, l1, u2, l2 = _calc_avwap_with_bands(int(cur_lo_anchor["idx"]))
    cyc_start = max(0, n - 180)
    cyc_hi_idx = cyc_start + int(np.argmax(highs[cyc_start:]))
    cyc_hi_ser = _calc_avwap_line(cyc_hi_idx)
    v20_start = max(0, n - 20)
    max_vol_idx = v20_start + int(np.argmax(vols[v20_start:]))
    vol_ser = _calc_avwap_line(max_vol_idx)

    last_lo = _safe_float(lo_vwap[-1]) or cur
    last_hi = _safe_float(cyc_hi_ser[-1]) or cur
    last_vol = _safe_float(vol_ser[-1]) or cur
    prev5_lo = _safe_float(lo_vwap[max(0, n - 6)]) or last_lo
    atr_last = float(atr14[-1]) if np.isfinite(atr14[-1]) and atr14[-1] > 0 else cur * 0.02
    s_norm = (last_lo - prev5_lo) / max(atr_last, 1e-9)
    slope_now = "rising" if s_norm >= 0.06 else ("falling" if s_norm <= -0.06 else "flat")
    slope_label = "우상향 지지" if slope_now == "rising" else ("우하향 약화" if slope_now == "falling" else "횡보 수렴")
    dist_pct = round((cur - last_lo) / last_lo * 100.0, 2) if last_lo > 0 else 0.0

    return {
        "available": True,
        "swing_len": swing_len,
        "low_anchor_date": cur_lo_anchor["date"],
        "low_avwap": int(round(last_lo)),
        "high_anchor_date": dates[cyc_hi_idx],
        "high_avwap": int(round(last_hi)),
        "vol_anchor_date": dates[max_vol_idx],
        "vol_avwap": int(round(last_vol)),
        "sma20": _safe_int(sma20[-1]),
        "upper_1sigma": _safe_int(u1[-1]),
        "lower_1sigma": _safe_int(l1[-1]),
        "upper_2sigma": _safe_int(u2[-1]),
        "lower_2sigma": _safe_int(l2[-1]),
        "slope_now": slope_now,
        "slope_label": slope_label,
        "dist_pct": dist_pct,
        "reanchor_count": reanchor_cnt,
        "latest_signal": signals[-1] if signals else None,
        "recent_signals": signals[-8:],
        "_all_signals": signals,
        "_series": {
            "low_avwap": pd.Series(lo_vwap, index=df.index),
            "upper1": pd.Series(u1, index=df.index),
            "lower1": pd.Series(l1, index=df.index),
            "upper2": pd.Series(u2, index=df.index),
            "lower2": pd.Series(l2, index=df.index),
            "high_avwap": pd.Series(cyc_hi_ser, index=df.index),
            "vol_avwap": pd.Series(vol_ser, index=df.index),
            "sma20": pd.Series(sma20, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# Engine 15: Lorentzian ML Classification (jdehorty k-NN, 100% Causal j <= i - 4)
# ---------------------------------------------------------------------------
def compute_lorentzian_ml(df: pd.DataFrame, k: int = 8, use_kernel: bool = True, max_bars_back: int = 380) -> Dict[str, Any]:
    n = len(df)
    if n < 40:
        return {"available": False, "signals": []}

    closes = df["Close"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    rsi14 = _compute_rsi_series(df["Close"].astype(float), 14).fillna(50.0).to_numpy()
    wt1, _ = _compute_wavetrend_core(df, 10, 11)
    cci20 = np.nan_to_num(_compute_cci_arr(df, 20), nan=0.0)
    adx20, _, _ = _compute_adx_di(df, 20)
    adx20_arr = adx20.fillna(20.0).to_numpy()
    rsi9 = _compute_rsi_series(df["Close"].astype(float), 9).fillna(50.0).to_numpy()
    kernel_line = _compute_causal_rq_kernel(closes, h=8.0, r=8.0, lookback=48)

    feats = np.column_stack(
        [
            np.clip(rsi14 / 100.0, 0.0, 1.0),
            np.clip((wt1 + 100.0) / 200.0, 0.0, 1.0),
            np.clip((cci20 + 200.0) / 400.0, 0.0, 1.0),
            np.clip(adx20_arr / 100.0, 0.0, 1.0),
            np.clip(rsi9 / 100.0, 0.0, 1.0),
        ]
    )

    # Strict causal labels: ONLY read at j <= i - 4
    y_label = np.zeros(n, dtype=np.int8)
    for j in range(n - 4):
        diff = closes[j + 4] - closes[j]
        th = closes[j] * 0.002
        y_label[j] = 1 if diff > th else (-1 if diff < -th else 0)

    preds = np.zeros(n, dtype=int)
    dirs = np.zeros(n, dtype=np.int8)
    signals: List[Dict[str, Any]] = []
    cur_dir = 0
    start_i = 28

    for i in range(start_i, n):
        j_min = max(20, i - min(max_bars_back, n))
        j_max = i - 4  # STRICT ZERO-LOOKAHEAD BOUNDARY
        if j_max < j_min:
            dirs[i] = cur_dir
            continue
        js = np.arange(j_min, j_max + 1, 4)
        dists = np.sum(np.log1p(np.abs(feats[js] - feats[i])), axis=1)
        if len(js) > k:
            top_idx = np.argpartition(dists, k - 1)[:k]
        else:
            top_idx = np.arange(len(js))
        sum_lab = int(np.sum(y_label[js[top_idx]]))
        preds[i] = sum_lab

        k_bull = (not use_kernel) or (i >= 1 and kernel_line[i] >= kernel_line[i - 1])
        k_bear = (not use_kernel) or (i >= 1 and kernel_line[i] <= kernel_line[i - 1])
        next_dir = cur_dir
        if sum_lab >= 2 and k_bull:
            next_dir = 1
        elif sum_lab <= -2 and k_bear:
            next_dir = -1

        if next_dir != 0 and next_dir != cur_dir:
            cur_dir = next_dir
            signals.append(
                {
                    "idx": i,
                    "date": dates[i],
                    "dir": int(cur_dir),
                    "score": sum_lab,
                    "price": int(round(closes[i])),
                    "label": f"ML 강세전환 (+{sum_lab})" if cur_dir > 0 else f"ML 약세전환 ({sum_lab})",
                }
            )
        dirs[i] = cur_dir

    last_dir = int(dirs[-1])
    last_pred = int(preds[-1])
    kernel_rising = bool(n >= 2 and kernel_line[-1] >= kernel_line[-2])
    bias_label = "강세 분류 우위" if last_dir > 0 else ("약세 분류 우위" if last_dir < 0 else "중립 분류")

    return {
        "available": True,
        "k_neighbors": k,
        "last_pred": last_pred,
        "last_dir": last_dir,
        "bias_label": bias_label,
        "last_kernel": int(round(kernel_line[-1])),
        "kernel_rising": kernel_rising,
        "total_signals": len(signals),
        "latest_signal": signals[-1] if signals else None,
        "recent_signals": signals[-8:],
        "_all_signals": signals,
        "_series": {
            "kernel_line": pd.Series(kernel_line, index=df.index),
            "predictions": pd.Series(preds, index=df.index),
            "dirs": pd.Series(dirs, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# Engine 16: WaveTrend + VuManChu Cipher B MFI Cloud + QQE MOD (100% Causal)
# ---------------------------------------------------------------------------
def compute_wave_cipher_qqe(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 30:
        return {"available": False, "signals": []}

    opens = df["Open"].astype(float).to_numpy()
    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    wt1, wt2 = _compute_wavetrend_core(df, 10, 21)
    wt_vwap = wt1 - wt2

    # VuManChu Money Flow Cloud (SMA 60)
    rng = np.maximum(1e-9, highs - lows)
    raw_mf = ((closes - opens) / rng) * 60.0
    mf_len = min(60, max(14, n // 3))
    mf_cloud = pd.Series(raw_mf).rolling(mf_len, min_periods=1).mean().to_numpy() - 2.5

    # Mihkel00 QQE MOD (RSI 6 -> EMA 5 - 50, BB 50 x 0.35 deadband)
    rsi6 = _compute_rsi_series(df["Close"].astype(float), 6).fillna(50.0)
    qqe_zero = (rsi6.ewm(span=5, adjust=False).mean() - 50.0).to_numpy()
    bb_len = min(50, max(14, n // 3))
    qqe_s = pd.Series(qqe_zero)
    bb_mid = qqe_s.rolling(bb_len, min_periods=1).mean().to_numpy()
    bb_sd = qqe_s.rolling(bb_len, min_periods=1).std(ddof=0).fillna(0.0).to_numpy()
    bb_up = bb_mid + 0.35 * bb_sd
    bb_lo = bb_mid - 0.35 * bb_sd
    qqe_state = np.where(qqe_zero > bb_up, 1, np.where(qqe_zero < bb_lo, -1, 0))

    signals: List[Dict[str, Any]] = []
    for i in range(2, n):
        if wt1[i - 1] <= wt2[i - 1] and wt1[i] > wt2[i] and wt2[i] <= -40.0:
            lbl = "WT 바닥+자금유입 관찰" if mf_cloud[i] >= 0 else "WT 과매도 반등 관찰"
            signals.append({"idx": i, "date": dates[i], "dir": 1, "wt": round(float(wt2[i]), 1), "price": int(round(closes[i])), "label": lbl})
        elif wt1[i - 1] >= wt2[i - 1] and wt1[i] < wt2[i] and wt2[i] >= 40.0:
            signals.append({"idx": i, "date": dates[i], "dir": -1, "wt": round(float(wt2[i]), 1), "price": int(round(closes[i])), "label": "WT 과매수 전환 관찰"})

    last_qqe_dir = int(qqe_state[-1])
    qqe_label = "상승 모멘텀 영역" if last_qqe_dir > 0 else ("하락 모멘텀 영역" if last_qqe_dir < 0 else "중립 데드밴드")

    return {
        "available": True,
        "last_wt1": round(float(wt1[-1]), 1),
        "last_wt2": round(float(wt2[-1]), 1),
        "last_mf": round(float(mf_cloud[-1]), 2),
        "mf_state": "자금 유입 우위(+)" if mf_cloud[-1] >= 0 else "자금 유출 우위(-)",
        "last_qqe": round(float(qqe_zero[-1]), 2),
        "last_qqe_dir": last_qqe_dir,
        "qqe_label": qqe_label,
        "latest_signal": signals[-1] if signals else None,
        "recent_signals": signals[-6:],
        "_all_signals": signals,
        "_series": {
            "wt1": pd.Series(wt1, index=df.index),
            "wt2": pd.Series(wt2, index=df.index),
            "wt_vwap": pd.Series(wt_vwap, index=df.index),
            "mf_cloud": pd.Series(mf_cloud, index=df.index),
            "qqe_zero": pd.Series(qqe_zero, index=df.index),
            "bb_up": pd.Series(bb_up, index=df.index),
            "bb_lo": pd.Series(bb_lo, index=df.index),
            "qqe_state": pd.Series(qqe_state, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# Engine 17: 10-Oscillator Multi-Divergence Consensus (LonesomeTheBlue, Causal)
# ---------------------------------------------------------------------------
def compute_multi_divergence(df: pd.DataFrame, prd: int = 5, min_div: int = 2, show_hidden: bool = True) -> Dict[str, Any]:
    n = len(df)
    if n < 35:
        return {"available": False, "divergences": []}

    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    vols = np.maximum(df["Volume"].astype(float).to_numpy(), 0.0)
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    close_s = df["Close"].astype(float)
    rsi = _compute_rsi_series(close_s, 14).to_numpy()
    ema12 = close_s.ewm(span=12, adjust=False).mean()
    ema26 = close_s.ewm(span=26, adjust=False).mean()
    macd_s = ema12 - ema26
    macd = macd_s.to_numpy()
    macd_hist = (macd_s - macd_s.ewm(span=9, adjust=False).mean()).to_numpy()

    lo14 = df["Low"].astype(float).rolling(14, min_periods=5).min()
    hi14 = df["High"].astype(float).rolling(14, min_periods=5).max()
    stoch_k = (((close_s - lo14) / (hi14 - lo14).replace(0.0, np.nan)) * 100.0).fillna(50.0).to_numpy()
    cci10 = _compute_cci_arr(df, 10)
    mom10 = (close_s - close_s.shift(10)).to_numpy()

    obv = np.zeros(n, dtype=float)
    for i in range(1, n):
        obv[i] = obv[i - 1] + (vols[i] if closes[i] > closes[i - 1] else (-vols[i] if closes[i] < closes[i - 1] else 0.0))

    vv = np.where(vols > 0, vols, 1.0)
    pv_s = pd.Series(closes * vv)
    vv_s = pd.Series(vv)
    vw_macd = (
        pv_s.ewm(span=12, adjust=False).mean() / vv_s.ewm(span=12, adjust=False).mean().replace(0.0, np.nan)
        - pv_s.ewm(span=26, adjust=False).mean() / vv_s.ewm(span=26, adjust=False).mean().replace(0.0, np.nan)
    ).to_numpy()

    rng = np.maximum(1e-9, highs - lows)
    mfm = ((closes - lows) - (highs - closes)) / rng
    cmf = (pd.Series(mfm * vv).rolling(20, min_periods=5).sum() / pd.Series(vv).rolling(20, min_periods=5).sum().replace(0.0, np.nan)).fillna(0.0).to_numpy()
    mfi = _compute_mfi_arr(df, 14)

    oscs = [
        ("RSI", rsi), ("MACD", macd), ("Hist", macd_hist), ("Stoch", stoch_k), ("CCI", cci10),
        ("Mom", mom10), ("OBV", obv), ("VW-MACD", vw_macd), ("CMF", cmf), ("MFI", mfi),
    ]

    piv_lows: List[Tuple[int, float]] = []
    piv_highs: List[Tuple[int, float]] = []
    divergences: List[Dict[str, Any]] = []

    for i in range(prd * 2, n):
        p = i - prd
        is_l = lows[p] <= float(np.min(lows[p - prd : p + prd + 1])) and lows[p] < float(np.max(lows[p - prd : p + prd + 1]))
        is_h = highs[p] >= float(np.max(highs[p - prd : p + prd + 1])) and highs[p] > float(np.min(highs[p - prd : p + prd + 1]))

        if is_l:
            for prev_idx, prev_px in reversed(piv_lows[-3:]):
                if not (5 <= p - prev_idx <= 95):
                    continue
                is_reg = lows[p] < prev_px * 0.998
                is_hid = show_hidden and lows[p] > prev_px * 1.003
                if not (is_reg or is_hid):
                    continue
                matched = [
                    name for name, arr in oscs
                    if np.isfinite(arr[prev_idx]) and np.isfinite(arr[p])
                    and ((is_reg and arr[p] > arr[prev_idx]) or (is_hid and arr[p] < arr[prev_idx]))
                ]
                if len(matched) >= min_div:
                    divergences.append(
                        {
                            "idx": i,
                            "pivot_idx": p,
                            "prev_idx": prev_idx,
                            "date": dates[i],
                            "price": int(round(lows[p])),
                            "prev_price": int(round(prev_px)),
                            "dir": 1,
                            "is_hidden": bool(is_hid),
                            "count": len(matched),
                            "names": matched,
                            "label": f"{'히든' if is_hid else ''}상승 {len(matched)}종 ({'·'.join(matched[:3])})",
                        }
                    )
                    break
            piv_lows.append((p, float(lows[p])))

        if is_h:
            for prev_idx, prev_px in reversed(piv_highs[-3:]):
                if not (5 <= p - prev_idx <= 95):
                    continue
                is_reg = highs[p] > prev_px * 1.002
                is_hid = show_hidden and highs[p] < prev_px * 0.997
                if not (is_reg or is_hid):
                    continue
                matched = [
                    name for name, arr in oscs
                    if np.isfinite(arr[prev_idx]) and np.isfinite(arr[p])
                    and ((is_reg and arr[p] < arr[prev_idx]) or (is_hid and arr[p] > arr[prev_idx]))
                ]
                if len(matched) >= min_div:
                    divergences.append(
                        {
                            "idx": i,
                            "pivot_idx": p,
                            "prev_idx": prev_idx,
                            "date": dates[i],
                            "price": int(round(highs[p])),
                            "prev_price": int(round(prev_px)),
                            "dir": -1,
                            "is_hidden": bool(is_hid),
                            "count": len(matched),
                            "names": matched,
                            "label": f"{'히든' if is_hid else ''}하락 {len(matched)}종 ({'·'.join(matched[:3])})",
                        }
                    )
                    break
            piv_highs.append((p, float(highs[p])))

    return {
        "available": True,
        "prd": prd,
        "min_div": min_div,
        "total_count": len(divergences),
        "bull_count": sum(1 for d in divergences if d["dir"] > 0),
        "bear_count": sum(1 for d in divergences if d["dir"] < 0),
        "latest": divergences[-1] if divergences else None,
        "recent_divergences": divergences[-6:],
        "_all_signals": divergences,
    }


# ---------------------------------------------------------------------------
# Engine 18: AlphaTrend + Hull Suite + Chandelier Exit + Pivot SuperTrend + UT Bot
# ---------------------------------------------------------------------------
def compute_alphatrend_pack(df: pd.DataFrame) -> Dict[str, Any]:
    n = len(df)
    if n < 30:
        return {"available": False, "signals": []}

    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    vols = np.maximum(df["Volume"].astype(float).to_numpy(), 0.0)
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    atr14 = _compute_atr(df, 14).to_numpy()
    atr22 = _compute_atr(df, 22).to_numpy()
    atr10 = _compute_atr(df, 10).to_numpy()
    mfi14 = _compute_mfi_arr(df, 14)
    rsi14 = _compute_rsi_series(df["Close"].astype(float), 14).fillna(50.0).to_numpy()

    vol_bars = int(np.sum(vols > 0))
    has_reliable_vol = vol_bars >= n * 0.5
    vol_sum14 = pd.Series(vols).rolling(14, min_periods=1).sum().to_numpy()

    # 1) AlphaTrend (coeff=1.0, period=14, MFI with RSI fallback for 0-volume stocks)
    alpha = np.full(n, np.nan, dtype=float)
    alpha_signals: List[Dict[str, Any]] = []
    at_dir = 0
    for i in range(14, n):
        atr = atr14[i] if (np.isfinite(atr14[i]) and atr14[i] > 0) else closes[i] * 0.02
        up_t = lows[i] - atr
        dn_t = highs[i] + atr
        prev = alpha[i - 1] if np.isfinite(alpha[i - 1]) else closes[i]
        use_mfi = has_reliable_vol and vol_sum14[i] > 0 and np.isfinite(mfi14[i])
        mom = mfi14[i] if use_mfi else rsi14[i]
        alpha[i] = max(up_t, prev) if mom >= 50.0 else min(dn_t, prev)
        if i >= 17 and np.isfinite(alpha[i - 2]) and np.isfinite(alpha[i - 3]):
            if alpha[i - 1] <= alpha[i - 3] and alpha[i] > alpha[i - 2] and at_dir != 1:
                at_dir = 1
                alpha_signals.append({"idx": i, "date": dates[i], "dir": 1, "price": int(round(closes[i])), "label": "AlphaTrend 강세전환"})
            elif alpha[i - 1] >= alpha[i - 3] and alpha[i] < alpha[i - 2] and at_dir != -1:
                at_dir = -1
                alpha_signals.append({"idx": i, "date": dates[i], "dir": -1, "price": int(round(closes[i])), "label": "AlphaTrend 약세전환"})

    # 2) Hull Suite (HMA 55)
    h_len = min(55, max(16, n // 3))
    w_half = _compute_wma_arr(closes, max(2, round(h_len / 2)))
    w_full = _compute_wma_arr(closes, h_len)
    diff_w = 2.0 * w_half - w_full
    hull = _compute_wma_arr(diff_w, max(2, round(math.sqrt(h_len))))

    # 3) Chandelier Exit (22, mult=3.0)
    chand_lo = np.full(n, np.nan, dtype=float)
    chand_sh = np.full(n, np.nan, dtype=float)
    chand_dir = np.ones(n, dtype=np.int8)
    c_dir = 1
    for i in range(22, n):
        hh = float(np.max(highs[i - 21 : i + 1]))
        ll = float(np.min(lows[i - 21 : i + 1]))
        a = (atr22[i] if (np.isfinite(atr22[i]) and atr22[i] > 0) else closes[i] * 0.02) * 3.0
        ls, ss = hh - a, ll + a
        if np.isfinite(chand_lo[i - 1]) and closes[i - 1] > chand_lo[i - 1]:
            ls = max(ls, chand_lo[i - 1])
        if np.isfinite(chand_sh[i - 1]) and closes[i - 1] < chand_sh[i - 1]:
            ss = min(ss, chand_sh[i - 1])
        chand_lo[i], chand_sh[i] = ls, ss
        if closes[i] > (chand_sh[i - 1] if np.isfinite(chand_sh[i - 1]) else ss):
            c_dir = 1
        elif closes[i] < (chand_lo[i - 1] if np.isfinite(chand_lo[i - 1]) else ls):
            c_dir = -1
        chand_dir[i] = c_dir
    chand_line = np.where(chand_dir >= 0, chand_lo, chand_sh)

    # 4) Pivot Point SuperTrend (prd=2, factor=3.0)
    pp_st = np.full(n, np.nan, dtype=float)
    pp_dir = np.ones(n, dtype=np.int8)
    center = t_up = t_dn = None
    p_dir = 1
    for i in range(4, n):
        p = i - 2
        is_h = highs[p] > highs[p - 1] and highs[p] > highs[p - 2] and highs[p] > highs[p + 1] and highs[p] > highs[p + 2]
        is_l = lows[p] < lows[p - 1] and lows[p] < lows[p - 2] and lows[p] < lows[p + 1] and lows[p] < lows[p + 2]
        last_p = highs[p] if is_h else (lows[p] if is_l else None)
        if last_p is not None:
            center = last_p if center is None else (center * 2.0 + last_p) / 3.0
        if center is None:
            continue
        a = (atr10[i] if (np.isfinite(atr10[i]) and atr10[i] > 0) else closes[i] * 0.02) * 3.0
        up, dn = center - a, center + a
        t_up = max(up, t_up) if (t_up is not None and closes[i - 1] > t_up) else up
        t_dn = min(dn, t_dn) if (t_dn is not None and closes[i - 1] < t_dn) else dn
        if closes[i] > t_dn:
            p_dir = 1
        elif closes[i] < t_up:
            p_dir = -1
        pp_dir[i] = p_dir
        pp_st[i] = t_up if p_dir >= 0 else t_dn

    # 5) UT Bot Alerts (keyVal=1.5, atr=10)
    ut_stop = np.full(n, np.nan, dtype=float)
    ut_signals: List[Dict[str, Any]] = []
    for i in range(10, n):
        n_loss = (atr10[i] if (np.isfinite(atr10[i]) and atr10[i] > 0) else closes[i] * 0.02) * 1.5
        prev = ut_stop[i - 1] if np.isfinite(ut_stop[i - 1]) else closes[i] - n_loss
        c, pc = closes[i], closes[i - 1]
        if c > prev and pc > prev:
            nxt = max(prev, c - n_loss)
        elif c < prev and pc < prev:
            nxt = min(prev, c + n_loss)
        else:
            nxt = c - n_loss if c > prev else c + n_loss
        ut_stop[i] = nxt
        if i >= 12 and pc <= prev and c > nxt:
            ut_signals.append({"idx": i, "date": dates[i], "dir": 1, "price": int(round(c)), "label": "UT 상방전환"})
        elif i >= 12 and pc >= prev and c < nxt:
            ut_signals.append({"idx": i, "date": dates[i], "dir": -1, "price": int(round(c)), "label": "UT 하방전환"})

    alpha_bull = bool(np.isfinite(alpha[-1]) and np.isfinite(alpha[-3]) and alpha[-1] >= alpha[-3])
    hull_bull = bool(np.isfinite(hull[-1]) and np.isfinite(hull[-3]) and hull[-1] >= hull[-3])

    return {
        "available": True,
        "alpha_level": _safe_int(alpha[-1]),
        "alpha_bull": alpha_bull,
        "alpha_source": "MFI(14)" if has_reliable_vol else "RSI(14) 폴백",
        "hull_level": _safe_int(hull[-1]),
        "hull_bull": hull_bull,
        "chandelier_level": _safe_int(chand_line[-1]),
        "chandelier_dir": int(chand_dir[-1]),
        "pivot_st_level": _safe_int(pp_st[-1]),
        "pivot_st_dir": int(pp_dir[-1]),
        "ut_stop_level": _safe_int(ut_stop[-1]),
        "latest_alpha_signal": alpha_signals[-1] if alpha_signals else None,
        "latest_ut_signal": ut_signals[-1] if ut_signals else None,
        "_all_signals": alpha_signals,
        "_series": {
            "alpha": pd.Series(alpha, index=df.index),
            "hull": pd.Series(hull, index=df.index),
            "chand_line": pd.Series(chand_line, index=df.index),
            "chand_dir": pd.Series(chand_dir, index=df.index),
            "pp_st": pd.Series(pp_st, index=df.index),
            "ut_stop": pd.Series(ut_stop, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# Engine 19: Non-Repainting Nadaraya-Watson Kernel Envelope + Trendlines with Breaks
# ---------------------------------------------------------------------------
def compute_kernel_bands(df: pd.DataFrame, mult: float = 2.8) -> Dict[str, Any]:
    n = len(df)
    if n < 30:
        return {"available": False, "signals": [], "breaks": []}

    opens = df["Open"].astype(float).to_numpy()
    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    mid = _compute_causal_rq_kernel(closes, h=8.0, r=8.0, lookback=55)
    abs_err = np.abs(closes - mid)
    mae_len = min(120, max(20, n // 2))
    mae = pd.Series(abs_err).rolling(mae_len, min_periods=1).mean().to_numpy()

    upper = np.full(n, np.nan, dtype=float)
    lower = np.full(n, np.nan, dtype=float)
    signals: List[Dict[str, Any]] = []
    for i in range(20, n):
        e = mae[i] * mult
        upper[i] = mid[i] + e
        lower[i] = max(1e-4, mid[i] - e)
        if i >= 22 and np.isfinite(upper[i - 1]) and np.isfinite(lower[i - 1]):
            if lows[i - 1] <= lower[i - 1] and closes[i] > lower[i] and closes[i] > opens[i]:
                signals.append({"idx": i, "date": dates[i], "dir": 1, "price": int(round(closes[i])), "label": "커널 하단 과매도 반전 관찰"})
            elif highs[i - 1] >= upper[i - 1] and closes[i] < upper[i] and closes[i] < opens[i]:
                signals.append({"idx": i, "date": dates[i], "dir": -1, "price": int(round(closes[i])), "label": "커널 상단 과열 반전 관찰"})

    # Trendlines with Breaks (LuxAlgo causal pivot len=14 + ATR14/14 slope)
    tl_len = 14
    atr14 = _compute_atr(df, 14).to_numpy()
    up_line = np.full(n, np.nan, dtype=float)
    dn_line = np.full(n, np.nan, dtype=float)
    breaks: List[Dict[str, Any]] = []
    up_val = dn_val = None
    up_slp = dn_slp = 0.0
    up_broken = dn_broken = False

    for i in range(tl_len * 2, n):
        p = i - tl_len
        is_h = highs[p] >= float(np.max(highs[p - tl_len : p + tl_len + 1])) and highs[p] > float(np.min(highs[p - tl_len : p + tl_len + 1]))
        is_l = lows[p] <= float(np.min(lows[p - tl_len : p + tl_len + 1])) and lows[p] < float(np.max(lows[p - tl_len : p + tl_len + 1]))
        slp = (atr14[i] if (np.isfinite(atr14[i]) and atr14[i] > 0) else closes[i] * 0.02) / tl_len
        if is_h:
            up_slp = slp
            up_val = max(0.0, highs[p] - up_slp * tl_len)
            up_broken = False
        elif up_val is not None:
            up_val = max(0.0, up_val - up_slp)
        if is_l:
            dn_slp = slp
            dn_val = max(0.0, lows[p] + dn_slp * tl_len)
            dn_broken = False
        elif dn_val is not None:
            dn_val = max(0.0, dn_val + dn_slp)

        up_line[i] = up_val if up_val is not None else np.nan
        dn_line[i] = dn_val if dn_val is not None else np.nan

        if not is_h and up_val is not None and not up_broken and np.isfinite(up_line[i - 1]) and closes[i] > up_val and closes[i - 1] <= up_line[i - 1]:
            up_broken = True
            breaks.append({"idx": i, "date": dates[i], "dir": 1, "price": int(round(closes[i])), "label": "B 추세선 상방 돌파"})
        if not is_l and dn_val is not None and not dn_broken and np.isfinite(dn_line[i - 1]) and closes[i] < dn_val and closes[i - 1] >= dn_line[i - 1]:
            dn_broken = True
            breaks.append({"idx": i, "date": dates[i], "dir": -1, "price": int(round(closes[i])), "label": "B 추세선 하방 이탈"})

    cur = float(closes[-1])
    lu, ll, lm = _safe_float(upper[-1]), _safe_float(lower[-1]), _safe_float(mid[-1])
    pos_label = "상단 과열권" if (lu and cur >= lu * 0.99) else (
        "하단 과매도권" if (ll and cur <= ll * 1.01) else ("중심 상단" if (lm and cur >= lm) else "중심 하단")
    )

    return {
        "available": True,
        "mult": mult,
        "mid": _safe_int(lm),
        "upper": _safe_int(lu),
        "lower": _safe_int(ll),
        "pos_label": pos_label,
        "latest_signal": signals[-1] if signals else None,
        "latest_break": breaks[-1] if breaks else None,
        "recent_signals": signals[-6:],
        "recent_breaks": breaks[-6:],
        "_all_signals": signals,
        "_series": {
            "mid": pd.Series(mid, index=df.index),
            "upper": pd.Series(upper, index=df.index),
            "lower": pd.Series(lower, index=df.index),
            "upper_line": pd.Series(up_line, index=df.index),
            "lower_line": pd.Series(dn_line, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# VRVP: Visible Range Volume Profile (30 Bins, POC Gold Line, 70% VAH/VAL)
# ---------------------------------------------------------------------------
def compute_vrvp(df: pd.DataFrame, lookback: int = 135, num_bins: int = 30) -> Dict[str, Any]:
    n = len(df)
    if n < 10:
        return {"available": False, "bins": []}

    sub = df.tail(min(n, lookback))
    highs = sub["High"].astype(float).to_numpy()
    lows = sub["Low"].astype(float).to_numpy()
    opens = sub["Open"].astype(float).to_numpy()
    closes = sub["Close"].astype(float).to_numpy()
    vols = np.maximum(sub["Volume"].astype(float).to_numpy(), 0.0)

    min_lo = float(np.min(lows[lows > 0])) if np.any(lows > 0) else 0.0
    max_hi = float(np.max(highs))
    if not (max_hi > min_lo and min_lo > 0):
        return {"available": False, "bins": []}

    step = (max_hi - min_lo) / num_bins
    up_vol = np.zeros(num_bins, dtype=float)
    dn_vol = np.zeros(num_bins, dtype=float)
    tot_vol = 0.0

    for i in range(len(sub)):
        v = vols[i] if vols[i] > 0 else 1.0
        b0 = max(0, min(num_bins - 1, int(math.floor((lows[i] - min_lo) / step))))
        b1 = max(0, min(num_bins - 1, int(math.floor((highs[i] - min_lo) / step))))
        share = v / max(1, b1 - b0 + 1)
        if closes[i] >= opens[i]:
            up_vol[b0 : b1 + 1] += share
        else:
            dn_vol[b0 : b1 + 1] += share
        tot_vol += v

    totals = up_vol + dn_vol
    if tot_vol <= 0 or float(np.max(totals)) <= 0:
        return {"available": False, "bins": []}

    poc_idx = int(np.argmax(totals))
    va_lo, va_hi = poc_idx, poc_idx
    va_sum = float(totals[poc_idx])
    va_target = tot_vol * 0.70
    while va_sum < va_target and (va_lo > 0 or va_hi < num_bins - 1):
        up_n = float(totals[va_hi + 1]) if va_hi < num_bins - 1 else -1.0
        dn_n = float(totals[va_lo - 1]) if va_lo > 0 else -1.0
        if up_n >= dn_n and va_hi < num_bins - 1:
            va_hi += 1
            va_sum += float(totals[va_hi])
        elif va_lo > 0:
            va_lo -= 1
            va_sum += float(totals[va_lo])
        else:
            break

    poc = int(round(min_lo + (poc_idx + 0.5) * step))
    vah = int(round(min_lo + (va_hi + 1) * step))
    val = int(round(min_lo + va_lo * step))
    cur = float(closes[-1])
    va_pos = "VA 상단 돌파 (매물대 위)" if cur > vah else ("VA 하단 이탈 (매물대 아래)" if cur < val else "70% 가치 영역(VA) 내부 균형")

    bins_out = [
        {
            "lo": int(round(min_lo + b * step)),
            "hi": int(round(min_lo + (b + 1) * step)),
            "mid": int(round(min_lo + (b + 0.5) * step)),
            "up_vol": float(up_vol[b]),
            "dn_vol": float(dn_vol[b]),
            "total": float(totals[b]),
        }
        for b in range(num_bins)
    ]
    return {
        "available": True,
        "lookback_bars": len(sub),
        "num_bins": num_bins,
        "poc": poc,
        "vah": vah,
        "val": val,
        "vs_poc_pct": round((cur - poc) / poc * 100.0, 2) if poc > 0 else 0.0,
        "va_position": va_pos,
        "_bins": bins_out,
    }


# ---------------------------------------------------------------------------
# 19-Engine 4-Pillar Consensus Radar & Unified S/R Magnet Ladder
# ---------------------------------------------------------------------------
def compute_consensus_radar_and_ladder(
    df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    suite: Dict[str, Any],
) -> Dict[str, Any]:
    n = len(df)
    if n < 20:
        return {"available": False, "items": [], "magnet_supports": [], "magnet_resistances": []}

    cur = float(df["Close"].iloc[-1])
    if cur <= 0:
        return {"available": False, "items": [], "magnet_supports": [], "magnet_resistances": []}

    items: List[Dict[str, str]] = []

    def add_item(pillar: str, name: str, bias: str, detail: str) -> None:
        items.append({"pillar": pillar, "name": name, "bias": bias, "detail": detail})

    # Pillar 1: Trend (7)
    vcp = suite.get("vcp") or {}
    if vcp.get("available"):
        sc_int = int(str(vcp.get("stage2_score", "0/5")).split("/")[0])
        add_item("추세", "VCP Stage 2", "bull" if sc_int >= 4 else ("bear" if sc_int <= 2 else "neutral"), f"{vcp.get('stage2_score')} 충족")
    st_sq = suite.get("supertrend_squeeze") or {}
    if st_sq.get("available"):
        sb = "bull" if str(st_sq.get("supertrend_state", "")).startswith("상승") else "bear"
        add_item("추세", "슈퍼트렌드", sb, str(st_sq.get("supertrend_state")))
    av = suite.get("avwap") or {}
    if av.get("available"):
        above_lo = cur >= float(av.get("low_avwap") or 0)
        ab = "bull" if (av.get("slope_now") == "rising" and above_lo) else ("bear" if (av.get("slope_now") == "falling" or not above_lo) else "neutral")
        add_item("추세", "앵커드 VWAP", ab, f"{av.get('slope_label')} ({av.get('dist_pct'):+.1f}%)")
    cl = suite.get("classic_pack") or {}
    if cl.get("available"):
        al = str(cl.get("ema_alignment", ""))
        add_item("추세", "5-EMA 리본", "bull" if "정배열" in al else ("bear" if "역배열" in al else "neutral"), al)
        ip = str(cl.get("ichimoku_position", ""))
        add_item("추세", "일목 구름대", "bull" if "상단" in ip else ("bear" if "하단" in ip else "neutral"), ip)
    ml = suite.get("lorentzian_ml") or {}
    if ml.get("available"):
        mb = "bull" if ml.get("last_dir", 0) > 0 else ("bear" if ml.get("last_dir", 0) < 0 else "neutral")
        add_item("추세", "로렌츠 ML", mb, f"{ml.get('bias_label')} ({ml.get('last_pred'):+d})")
    at = suite.get("alphatrend_pack") or {}
    if at.get("available"):
        tb = "bull" if (at.get("alpha_bull") and at.get("hull_bull")) else ("bear" if (not at.get("alpha_bull") and not at.get("hull_bull")) else "neutral")
        add_item("추세", "알파·헐 추세", tb, f"Alpha {'상승' if at.get('alpha_bull') else '하락'} / Hull {'상승' if at.get('hull_bull') else '하락'}")

    # Pillar 2: Structure (3)
    smc = suite.get("smc_structure") or {}
    if smc.get("available"):
        sm_b = "bull" if smc.get("bias") == "강세 구조" else ("bear" if smc.get("bias") == "약세 구조" else "neutral")
        add_item("구조", "SMC 구조", sm_b, str(smc.get("bias")))
    fibo = suite.get("auto_fibo") or {}
    if fibo.get("available"):
        fb = "bull" if "상승" in str(fibo.get("direction", "")) else "bear"
        add_item("구조", "자동 피보나치", fb, str(fibo.get("active_zone")))
    ap = suite.get("auto_pattern") or {}
    if ap.get("available"):
        e_bull = "상회" in str(ap.get("ema200_filter", ""))
        st_txt = str(ap.get("status", ""))
        ab = "bull" if "돌파" in st_txt else ("bear" if "이탈" in st_txt else ("bull" if e_bull else "bear"))
        add_item("구조", "오토 패턴", ab, str(ap.get("detected_pattern") or ap.get("ema200_filter")))

    # Pillar 3: Momentum (6)
    oneil = suite.get("oneil_ftd") or {}
    if oneil.get("available"):
        d25 = int(oneil.get("dist_days_25") or 0)
        ob = "bear" if d25 >= 5 else ("bull" if d25 <= 2 else "neutral")
        add_item("모멘텀", "오닐 분배·FTD", ob, f"분배일 {d25}일")
    sb = suite.get("stockbee") or {}
    if sb.get("available"):
        rec = [e for e in (sb.get("recent_events") or []) if (n - 1 - int(e.get("idx", 0))) <= 15]
        add_item("모멘텀", "Stockbee MB·EP", "bull" if rec else "neutral", f"최근 15봉 {len(rec)}건")
    if st_sq.get("available"):
        smv = float(st_sq.get("squeeze_mom_now") or 0.0)
        add_item("모멘텀", "스퀴즈 모멘텀", "bull" if smv > 0 else ("bear" if smv < 0 else "neutral"), str(st_sq.get("squeeze_state")))
    fa = suite.get("four_axis_score") or {}
    if fa.get("available"):
        tot = int(fa.get("total") or 50)
        add_item("모멘텀", "4축 스코어", "bull" if tot >= 65 else ("bear" if tot <= 40 else "neutral"), f"{tot}/100점")
    cip = suite.get("cipher_qqe") or {}
    if cip.get("available"):
        cb = "bull" if (cip.get("last_qqe_dir", 0) > 0 or (cip.get("last_wt1", 0) > cip.get("last_wt2", 0) and cip.get("last_mf", 0) >= 0)) else (
            "bear" if (cip.get("last_qqe_dir", 0) < 0 or (cip.get("last_wt1", 0) < cip.get("last_wt2", 0) and cip.get("last_mf", 0) < 0)) else "neutral"
        )
        add_item("모멘텀", "사이퍼B·QQE", cb, f"WT {cip.get('last_wt1')} / MF {cip.get('last_mf'):+.1f}")
    mdiv = suite.get("multi_divergence") or {}
    if mdiv.get("available") and mdiv.get("latest") and (n - 1 - int(mdiv["latest"]["idx"])) <= 25:
        add_item("모멘텀", "10종 다이버전스", "bull" if mdiv["latest"]["dir"] > 0 else "bear", str(mdiv["latest"]["label"]))

    # Pillar 4: Levels (3)
    vsr = suite.get("volume_sr") or {}
    if vsr.get("available"):
        sup_near = any(abs(cur - s["price"]) / cur <= 0.035 for s in (vsr.get("supports") or []))
        res_near = any(abs(r["price"] - cur) / cur <= 0.035 for r in (vsr.get("resistances") or []))
        add_item("가격대", "볼륨 S/R", "bull" if sup_near else ("bear" if res_near else "neutral"), "지지대 근접" if sup_near else ("저항대 근접" if res_near else "중립 구간"))
    kl = suite.get("keylevel_confluence") or {}
    if kl.get("available"):
        zlist = kl.get("zones") or []
        sup_k = any(z["center"] < cur and (cur - z["center"]) / cur <= 0.035 for z in zlist)
        res_k = any(z["center"] > cur and (z["center"] - cur) / cur <= 0.035 for z in zlist)
        add_item("가격대", "키레벨 합류존", "bull" if sup_k else ("bear" if res_k else "neutral"), f"활성 {len(zlist)}존")
    nw = suite.get("kernel_bands") or {}
    if nw.get("available"):
        pl = str(nw.get("pos_label", ""))
        add_item("가격대", "커널 회귀 밴드", "bull" if "과매도" in pl else ("bear" if "과열" in pl else "neutral"), pl)

    # V3 AI Pack & V2 Orderflow/Regime Pack signals (v179)
    v3 = suite.get("v3_ai_pack") or {}
    if v3.get("available"):
        st_ai = v3.get("supertrend_ai") or {}
        if st_ai.get("available"):
            add_item("추세", "V3 슈퍼트렌드 AI", "bull" if int(st_ai.get("dir", 0)) > 0 else "bear", f"F={st_ai.get('opt_factor')} · 점수 {st_ai.get('perf_score')}/10")
        ssl = v3.get("ssl_hybrid") or {}
        if ssl.get("available"):
            s_dir = int(ssl.get("dir", 0))
            add_item("추세", "V3 SSL 하이브리드", "bull" if s_dir > 0 else ("bear" if s_dir < 0 else "neutral"), str(ssl.get("state_label", "")))
        bp = v3.get("breakout_prob") or {}
        if bp.get("available"):
            prob = float(bp.get("prob_pct") or 50.0)
            add_item("모멘텀", "V3 조건부 돌파확률", "bull" if prob >= 58.0 else ("bear" if prob <= 40.0 else "neutral"), f"{prob:.1f}% ({bp.get('tier', '-')})")

    v2 = suite.get("v2_orderflow_regime") or {}
    if v2.get("available"):
        cvd = v2.get("cvd") or {}
        if cvd.get("available"):
            add_item("모멘텀", "V2 오더플로우 CVD", "bull" if cvd.get("trend") == "매수 우위" else ("bear" if cvd.get("trend") == "매도 우위" else "neutral"), str(cvd.get("trend", "")))
        reg = v2.get("regime") or {}
        if reg.get("available"):
            stg = int(reg.get("weinstein_stage") or 0)
            add_item("구조", "V2 와인스타인·RS", "bull" if stg == 2 else ("bear" if stg == 4 else "neutral"), f"Stage {stg} · CHOP {reg.get('chop14')}")
        dsp = v2.get("kalman_gaussian") or {}
        if dsp.get("available"):
            add_item("추세", "V2 칼만·가우시안", "bull" if dsp.get("gaussian_bull") else "bear", "상승 필터" if dsp.get("gaussian_bull") else "하락 필터")

    bull_c = sum(1 for x in items if x["bias"] == "bull")
    neut_c = sum(1 for x in items if x["bias"] == "neutral")
    bear_c = sum(1 for x in items if x["bias"] == "bear")
    tot_c = max(1, len(items))

    # Build Unified S/R Magnet Ladder within +-35% of current price
    raw_lvls: List[Tuple[float, str]] = []

    def add_lvl(px: Any, tag: str) -> None:
        v = _safe_float(px)
        if v and v > 0 and abs((v - cur) / cur) <= 0.35:
            raw_lvls.append((v, tag))

    if av.get("available"):
        add_lvl(av.get("low_avwap"), "지지 AVWAP")
        add_lvl(av.get("high_avwap"), "고점 AVWAP")
    vrvp = suite.get("vrvp") or {}
    if vrvp.get("available"):
        add_lvl(vrvp.get("poc"), "VRVP POC")
        add_lvl(vrvp.get("vah"), "VRVP VAH")
        add_lvl(vrvp.get("val"), "VRVP VAL")
    if at.get("available"):
        add_lvl(at.get("alpha_level"), "AlphaTrend")
        add_lvl(at.get("chandelier_level"), "샹들리에")
    if nw.get("available"):
        add_lvl(nw.get("upper"), "커널 상단")
        add_lvl(nw.get("lower"), "커널 하단")
    if st_sq.get("available"):
        add_lvl(st_sq.get("supertrend_level"), "슈퍼트렌드")
    if v3.get("available"):
        st_ai = v3.get("supertrend_ai") or {}
        add_lvl(st_ai.get("st_level"), "V3 슈퍼트렌드AI")
        add_lvl(st_ai.get("ama_level"), "V3 AMA")
        ssl = v3.get("ssl_hybrid") or {}
        add_lvl(ssl.get("baseline"), "V3 SSL 기준선")
    if v2.get("available"):
        td = v2.get("td_sequential") or {}
        add_lvl(td.get("tdst_support"), "TDST 지지")
        add_lvl(td.get("tdst_resistance"), "TDST 저항")
    for z in (kl.get("zones") or [])[:4]:
        add_lvl(z.get("center"), "키레벨")
    for z in (ict_summary.get("display_zones") or [])[:6]:
        add_lvl(0.5 * (float(z["top"]) + float(z["bottom"])), z["type"])

    # Cluster nearby levels within 1.8% into magnet rungs
    raw_lvls.sort(key=lambda x: x[0])
    rungs: List[Dict[str, Any]] = []
    for px, tag in raw_lvls:
        if rungs and abs(px - rungs[-1]["price"]) / max(rungs[-1]["price"], 1.0) <= 0.018:
            rungs[-1]["_prices"].append(px)
            if tag not in rungs[-1]["engines"]:
                rungs[-1]["engines"].append(tag)
            rungs[-1]["price"] = int(round(float(np.mean(rungs[-1]["_prices"]))))
        else:
            rungs.append({"price": int(round(px)), "engines": [tag], "_prices": [px]})

    for rg in rungs:
        rg["count"] = len(rg["engines"])
        rg["dist_pct"] = round((rg["price"] - cur) / cur * 100.0, 2)
        rg.pop("_prices", None)

    resistances = sorted([r for r in rungs if r["price"] > cur * 1.004], key=lambda x: (-x["count"], x["price"] - cur))[:4]
    supports = sorted([r for r in rungs if r["price"] < cur * 0.996], key=lambda x: (-x["count"], cur - x["price"]))[:4]

    pillar_summary: Dict[str, Dict[str, int]] = {}
    for p_name in ("추세", "구조", "모멘텀", "가격대"):
        sub_p = [x for x in items if x["pillar"] == p_name]
        pillar_summary[p_name] = {
            "bull": sum(1 for x in sub_p if x["bias"] == "bull"),
            "neutral": sum(1 for x in sub_p if x["bias"] == "neutral"),
            "bear": sum(1 for x in sub_p if x["bias"] == "bear"),
            "total": len(sub_p),
        }

    overall_label = "강세 합의 우위" if bull_c > bear_c + 2 else ("약세 합의 우위" if bear_c > bull_c + 2 else "혼조/균형 합의")
    return {
        "available": True,
        "engine_count": len(items),
        "overall_label": overall_label,
        "bull_count": bull_c,
        "neutral_count": neut_c,
        "bear_count": bear_c,
        "bull_pct": round(bull_c / tot_c * 100.0, 1),
        "neutral_pct": round(neut_c / tot_c * 100.0, 1),
        "bear_pct": round(bear_c / tot_c * 100.0, 1),
        "pillars": pillar_summary,
        "items": items,
        "magnet_resistances": resistances,
        "magnet_supports": supports,
    }


# ---------------------------------------------------------------------------
# V3 AI Engines Pack (v179): K-Means SuperTrend AI, Pivot Trendlines, SSL Hybrid, Conditional Breakout Prob
# ---------------------------------------------------------------------------
def compute_v3_ai_pack(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute DAJAVATA v179 Quant Lab V3 4 AI Engines (100% causal, zero lookahead)."""
    n = len(df)
    if n < 35:
        return {"available": False, "supertrend_ai": {"available": False}, "pivot_trendlines": {"available": False}, "ssl_hybrid": {"available": False}, "breakout_prob": {"available": False}}

    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    vols = df["Volume"].astype(float).to_numpy()
    hl2 = 0.5 * (highs + lows)
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    # --- V3-1: K-Means SuperTrend AI (9 factors 1.0..5.0 step 0.5, ATR10) ---
    atr10 = _compute_atr(df, period=10).to_numpy()
    factors = [1.0 + 0.5 * k for k in range(9)]
    n_f = len(factors)
    st_grid = np.zeros((n_f, n), dtype=float)
    dir_grid = np.ones((n_f, n), dtype=np.int8)
    perf_grid = np.zeros((n_f, n), dtype=float)
    perf_alpha = 2.0 / (10.0 + 1.0)

    for fi, fac in enumerate(factors):
        upper = hl2 + fac * atr10
        lower = hl2 - fac * atr10
        fu = np.copy(upper)
        fl = np.copy(lower)
        st = np.copy(lower)
        dr = np.ones(n, dtype=np.int8)
        pf = np.zeros(n, dtype=float)
        for i in range(1, n):
            fu[i] = upper[i] if (upper[i] < fu[i - 1] or closes[i - 1] > fu[i - 1]) else fu[i - 1]
            fl[i] = lower[i] if (lower[i] > fl[i - 1] or closes[i - 1] < fl[i - 1]) else fl[i - 1]
            if dr[i - 1] == 1:
                dr[i] = -1 if closes[i] < fl[i] else 1
            else:
                dr[i] = 1 if closes[i] > fu[i] else -1
            st[i] = fl[i] if dr[i] == 1 else fu[i]
            # Strictly causal performance update using prior bar direction * current close delta
            diff = closes[i] - closes[i - 1]
            pf[i] = pf[i - 1] + perf_alpha * ((diff * dr[i - 1]) - pf[i - 1])
        st_grid[fi] = st
        dir_grid[fi] = dr
        perf_grid[fi] = pf

    # Causal 1D 3-centroid K-Means at each bar to pick Best-cluster optimal factor
    st_ai_line = np.copy(st_grid[3])
    st_ai_dir = np.ones(n, dtype=np.int8)
    st_ai_ama = np.copy(closes)
    opt_fac_arr = np.full(n, 2.5, dtype=float)
    perf_score_arr = np.full(n, 5.0, dtype=float)
    st_ai_signals: List[Dict[str, Any]] = []

    abs_chg_ema = pd.Series(np.abs(np.diff(closes, prepend=closes[0]))).ewm(span=10, adjust=False).mean().to_numpy()
    for i in range(1, n):
        p_vec = perf_grid[:, i]
        p_min, p_max = float(np.min(p_vec)), float(np.max(p_vec))
        if p_max - p_min < 1e-9:
            best_fi = 3
            best_perf = float(p_vec[best_fi])
        else:
            c0, c1, c2 = p_min, 0.5 * (p_min + p_max), p_max
            for _ in range(6):
                d0 = np.abs(p_vec - c0)
                d1 = np.abs(p_vec - c1)
                d2 = np.abs(p_vec - c2)
                lbl = np.argmin(np.vstack([d0, d1, d2]), axis=0)
                if np.any(lbl == 0):
                    c0 = float(np.mean(p_vec[lbl == 0]))
                if np.any(lbl == 1):
                    c1 = float(np.mean(p_vec[lbl == 1]))
                if np.any(lbl == 2):
                    c2 = float(np.mean(p_vec[lbl == 2]))
            best_mask = np.argmin(np.vstack([np.abs(p_vec - c0), np.abs(p_vec - c1), np.abs(p_vec - c2)]), axis=0) == 2
            best_idxs = np.where(best_mask)[0]
            best_fi = int(best_idxs[int(np.argmax(p_vec[best_idxs]))]) if len(best_idxs) > 0 else int(np.argmax(p_vec))
            best_perf = float(p_vec[best_fi])

        opt_fac_arr[i] = factors[best_fi]
        st_ai_line[i] = st_grid[best_fi, i]
        st_ai_dir[i] = dir_grid[best_fi, i]
        denom = max(float(abs_chg_ema[i]), closes[i] * 0.002, 1e-6)
        raw_idx = float(np.clip(best_perf / denom, 0.0, 1.0))
        perf_score_arr[i] = round(raw_idx * 10.0, 1)
        ama_alpha = 0.08 + 0.42 * raw_idx
        st_ai_ama[i] = st_ai_ama[i - 1] + ama_alpha * (st_ai_line[i] - st_ai_ama[i - 1])
        if i >= 12 and st_ai_dir[i] != st_ai_dir[i - 1]:
            st_ai_signals.append(
                {
                    "idx": i,
                    "date": dates[i],
                    "dir": int(st_ai_dir[i]),
                    "label": "SuperTrend AI 강세 전환" if st_ai_dir[i] > 0 else "SuperTrend AI 약세 전환",
                    "price": int(round(closes[i])),
                    "score": float(perf_score_arr[i]),
                }
            )

    supertrend_ai = {
        "available": True,
        "dir": int(st_ai_dir[-1]),
        "state_label": "강세 추세 (Best Cluster)" if st_ai_dir[-1] > 0 else "약세 추세 (Best Cluster)",
        "opt_factor": round(float(opt_fac_arr[-1]), 1),
        "st_level": int(round(float(st_ai_line[-1]))),
        "ama_level": int(round(float(st_ai_ama[-1]))),
        "perf_score": round(float(perf_score_arr[-1]), 1),
        "latest_signal": st_ai_signals[-1] if st_ai_signals else None,
        "recent_signals": st_ai_signals[-4:],
        "_all_signals": st_ai_signals,
    }

    # --- V3-2: Causal Pivot Trendlines with Breaks (left=7, right=4 confirmed at piv+4) ---
    p_left, p_right = 7, 4
    ph_pts: List[Tuple[int, float]] = []
    pl_pts: List[Tuple[int, float]] = []
    tl_breaks: List[Dict[str, Any]] = []
    res_tl_line = np.full(n, np.nan, dtype=float)
    sup_tl_line = np.full(n, np.nan, dtype=float)
    active_res: Optional[Tuple[int, float, float]] = None  # (x2, y2, slope)
    active_sup: Optional[Tuple[int, float, float]] = None

    for i in range(p_left + p_right, n):
        piv = i - p_right
        if highs[piv] == float(np.max(highs[piv - p_left : piv + p_right + 1])):
            ph_pts.append((piv, float(highs[piv])))
            if len(ph_pts) >= 2 and ph_pts[-1][1] < ph_pts[-2][1]:
                dx = ph_pts[-1][0] - ph_pts[-2][0]
                if dx > 0:
                    active_res = (ph_pts[-1][0], ph_pts[-1][1], (ph_pts[-1][1] - ph_pts[-2][1]) / dx)
        if lows[piv] == float(np.min(lows[piv - p_left : piv + p_right + 1])):
            pl_pts.append((piv, float(lows[piv])))
            if len(pl_pts) >= 2 and pl_pts[-1][1] > pl_pts[-2][1]:
                dx = pl_pts[-1][0] - pl_pts[-2][0]
                if dx > 0:
                    active_sup = (pl_pts[-1][0], pl_pts[-1][1], (pl_pts[-1][1] - pl_pts[-2][1]) / dx)

        if active_res is not None:
            r_val = active_res[1] + active_res[2] * (i - active_res[0])
            if r_val > 0:
                res_tl_line[i] = r_val
                prev_r = active_res[1] + active_res[2] * ((i - 1) - active_res[0])
                if closes[i] > r_val and closes[i - 1] <= prev_r:
                    tl_breaks.append({"idx": i, "date": dates[i], "dir": 1, "label": "하락 추세선 상향 돌파", "price": int(round(closes[i])), "line_price": int(round(r_val))})
        if active_sup is not None:
            s_val = active_sup[1] + active_sup[2] * (i - active_sup[0])
            if s_val > 0:
                sup_tl_line[i] = s_val
                prev_s = active_sup[1] + active_sup[2] * ((i - 1) - active_sup[0])
                if closes[i] < s_val and closes[i - 1] >= prev_s:
                    tl_breaks.append({"idx": i, "date": dates[i], "dir": -1, "label": "상승 추세선 하향 이탈", "price": int(round(closes[i])), "line_price": int(round(s_val))})

    pivot_trendlines = {
        "available": True,
        "res_level": int(round(float(res_tl_line[-1]))) if np.isfinite(res_tl_line[-1]) else None,
        "sup_level": int(round(float(sup_tl_line[-1]))) if np.isfinite(sup_tl_line[-1]) else None,
        "latest_break": tl_breaks[-1] if tl_breaks else None,
        "recent_breaks": tl_breaks[-4:],
        "_all_signals": tl_breaks,
    }

    # --- V3-3: SSL Hybrid (HMA60 baseline + ATR(14)*0.2 channel + Keltner exit) ---
    def _wma_arr(arr: np.ndarray, length: int) -> np.ndarray:
        out = np.full(len(arr), np.nan, dtype=float)
        if length <= 1:
            return np.copy(arr)
        w = np.arange(1, length + 1, dtype=float)
        w_sum = float(np.sum(w))
        for idx in range(length - 1, len(arr)):
            out[idx] = float(np.dot(arr[idx - length + 1 : idx + 1], w)) / w_sum
        return out

    def _hma_arr(arr: np.ndarray, length: int) -> np.ndarray:
        half = max(2, length // 2)
        sq = max(2, int(round(math.sqrt(length))))
        raw = 2.0 * _wma_arr(arr, half) - _wma_arr(arr, length)
        # Fill leading NaNs with close to keep warmup smooth
        raw_clean = np.where(np.isfinite(raw), raw, arr)
        hma = _wma_arr(raw_clean, sq)
        return np.where(np.isfinite(hma), hma, arr)

    ssl_len = min(60, max(20, n // 3))
    ssl_base = _hma_arr(closes, ssl_len)
    atr14 = _compute_atr(df, period=14).to_numpy()
    ssl_upper = ssl_base + atr14 * 0.2
    ssl_lower = ssl_base - atr14 * 0.2
    ssl_dir = np.zeros(n, dtype=np.int8)
    ssl_signals: List[Dict[str, Any]] = []
    for i in range(1, n):
        if closes[i] > ssl_upper[i]:
            ssl_dir[i] = 1
        elif closes[i] < ssl_lower[i]:
            ssl_dir[i] = -1
        else:
            ssl_dir[i] = 0
        if i >= 20 and ssl_dir[i] != 0 and ssl_dir[i - 1] != ssl_dir[i]:
            ssl_signals.append(
                {
                    "idx": i,
                    "date": dates[i],
                    "dir": int(ssl_dir[i]),
                    "label": "SSL Hybrid 상방 돌파" if ssl_dir[i] > 0 else "SSL Hybrid 하방 이탈",
                    "price": int(round(closes[i])),
                }
            )

    ssl_state_lbl = "상방 채널 우위" if ssl_dir[-1] > 0 else ("하방 채널 이탈" if ssl_dir[-1] < 0 else "중립 채널 내부")
    ssl_hybrid = {
        "available": True,
        "dir": int(ssl_dir[-1]),
        "state_label": ssl_state_lbl,
        "baseline": int(round(float(ssl_base[-1]))),
        "upper": int(round(float(ssl_upper[-1]))),
        "lower": int(round(float(ssl_lower[-1]))),
        "latest_signal": ssl_signals[-1] if ssl_signals else None,
        "_all_signals": ssl_signals,
    }

    # --- V3-4: Empirical Conditional 5-Tier Breakout Probability (Strictly Causal j <= i - 20) ---
    rsi14 = _compute_rsi_series(df["Close"].astype(float), 14).fillna(50.0).to_numpy()
    ma20 = pd.Series(closes).rolling(20, min_periods=5).mean().to_numpy()
    ma60 = pd.Series(closes).rolling(60, min_periods=10).mean().to_numpy()
    vol_ma20 = pd.Series(vols).rolling(20, min_periods=5).mean().replace(0.0, np.nan).to_numpy()
    v_ratio = np.where(np.isfinite(vol_ma20) & (vol_ma20 > 0), vols / vol_ma20, 1.0)
    hi20_prev = pd.Series(highs).shift(1).rolling(20, min_periods=10).max().to_numpy()

    def _state_bucket(idx: int) -> Tuple[int, int, int]:
        trend_b = 1 if (np.isfinite(ma20[idx]) and np.isfinite(ma60[idx]) and closes[idx] > ma20[idx] and ma20[idx] >= ma60[idx]) else 0
        rsi_b = 2 if rsi14[idx] >= 60 else (1 if rsi14[idx] >= 45 else 0)
        vol_b = 1 if v_ratio[idx] >= 1.25 else 0
        return (trend_b, rsi_b, vol_b)

    cur_bucket = _state_bucket(n - 1)
    matched_rets: List[float] = []
    matched_hits: List[int] = []
    horizon_bp = 20
    for j in range(60, n - horizon_bp):
        if _state_bucket(j) == cur_bucket and closes[j] > 0:
            fwd_max = float(np.max(highs[j + 1 : j + horizon_bp + 1]))
            fwd_ret = (closes[j + horizon_bp] - closes[j]) / closes[j] * 100.0
            matched_rets.append(fwd_ret)
            matched_hits.append(1 if fwd_max >= closes[j] * 1.05 else 0)

    # Smooth fallback to broader trend+RSI bucket if exact bucket has < 10 samples
    if len(matched_hits) < 10:
        for j in range(60, n - horizon_bp):
            b = _state_bucket(j)
            if b[0] == cur_bucket[0] and b[1] == cur_bucket[1] and closes[j] > 0:
                fwd_max = float(np.max(highs[j + 1 : j + horizon_bp + 1]))
                fwd_ret = (closes[j + horizon_bp] - closes[j]) / closes[j] * 100.0
                matched_rets.append(fwd_ret)
                matched_hits.append(1 if fwd_max >= closes[j] * 1.05 else 0)

    sample_cnt = len(matched_hits)
    prob_pct = round(float(np.mean(matched_hits)) * 100.0, 1) if sample_cnt >= 5 else 50.0
    med_20d = round(float(np.median(matched_rets)), 2) if sample_cnt >= 5 else 0.0
    tier = (
        "Tier 1 (최상위 돌파 우위)" if prob_pct >= 70.0 else
        "Tier 2 (상위 돌파 우위)" if prob_pct >= 58.0 else
        "Tier 3 (중립·혼조)" if prob_pct >= 45.0 else
        "Tier 4 (하위·주의)" if prob_pct >= 32.0 else
        "Tier 5 (돌파 열위)"
    )
    near_20hi = bool(np.isfinite(hi20_prev[-1]) and closes[-1] >= hi20_prev[-1] * 0.97)
    breakout_prob = {
        "available": sample_cnt >= 5,
        "prob_pct": prob_pct,
        "tier": tier,
        "sample_count": sample_cnt,
        "median_20d_pct": med_20d,
        "near_20d_high": near_20hi,
        "condition_desc": f"추세={'정배열' if cur_bucket[0] else '비정배열'} · RSI구간={cur_bucket[1]} · 거래량={'증가' if cur_bucket[2] else '보통'}",
    }

    return {
        "available": True,
        "supertrend_ai": supertrend_ai,
        "pivot_trendlines": pivot_trendlines,
        "ssl_hybrid": ssl_hybrid,
        "breakout_prob": breakout_prob,
        "_series": {
            "st_ai_line": pd.Series(st_ai_line, index=df.index),
            "st_ai_dir": pd.Series(st_ai_dir, index=df.index),
            "st_ai_ama": pd.Series(st_ai_ama, index=df.index),
            "res_tl": pd.Series(res_tl_line, index=df.index),
            "sup_tl": pd.Series(sup_tl_line, index=df.index),
            "ssl_base": pd.Series(ssl_base, index=df.index),
            "ssl_upper": pd.Series(ssl_upper, index=df.index),
            "ssl_lower": pd.Series(ssl_lower, index=df.index),
            "ssl_dir": pd.Series(ssl_dir, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# V2 Orderflow, Regime, Exhaustion & DSP Filter Pack (v179)
# ---------------------------------------------------------------------------
def compute_v2_orderflow_regime(
    df: pd.DataFrame,
    bench_df: Optional[pd.DataFrame] = None,
) -> Dict[str, Any]:
    """Compute DAJAVATA v179 Quant Lab V2 Core Packs: CVD, Pocket Pivot/RVOL, Weinstein 4-Stage+Mansfield RS+CHOP, TD Sequential 1~9, Adaptive Kalman + 4-Pole Gaussian."""
    n = len(df)
    if n < 35:
        return {"available": False}

    opens = df["Open"].astype(float).to_numpy()
    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    vols = df["Volume"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    # --- V2-1: Bar-Proxy CVD & Absorption ---
    rng = np.maximum(highs - lows, 1e-6)
    buy_frac = np.clip((closes - lows) / rng, 0.0, 1.0)
    delta_vol = vols * (2.0 * buy_frac - 1.0)
    cvd = np.cumsum(delta_vol)
    cvd_ma20 = pd.Series(cvd).rolling(20, min_periods=5).mean().to_numpy()
    cvd_slope = float(cvd[-1] - cvd[max(0, n - 21)])
    cvd_trend = "매수 우위" if cvd[-1] > cvd_ma20[-1] and cvd_slope > 0 else ("매도 우위" if cvd[-1] < cvd_ma20[-1] and cvd_slope < 0 else "중립/혼조")

    vol_ma20 = pd.Series(vols).rolling(20, min_periods=5).mean().replace(0.0, np.nan).to_numpy()
    rvol_arr = np.where(np.isfinite(vol_ma20) & (vol_ma20 > 0), vols / vol_ma20, 1.0)
    body_ratio = np.abs(closes - opens) / rng
    absorption_bars: List[Dict[str, Any]] = []
    for i in range(max(20, n - 60), n):
        if rvol_arr[i] >= 1.8 and body_ratio[i] <= 0.30:
            side = "매수 흡수" if buy_frac[i] >= 0.55 else ("매도 흡수" if buy_frac[i] <= 0.45 else "양방향 흡수")
            absorption_bars.append({"idx": i, "date": dates[i], "side": side, "rvol": round(float(rvol_arr[i]), 2), "price": int(round(closes[i]))})

    # --- V2-2: Gil Morales Pocket Pivot & RVOL ---
    ma10 = pd.Series(closes).rolling(10, min_periods=5).mean().to_numpy()
    ma50 = pd.Series(closes).rolling(50, min_periods=10).mean().to_numpy()
    pocket_pivots: List[Dict[str, Any]] = []
    for i in range(11, n):
        if closes[i] > closes[i - 1]:
            down_vols = [vols[k] for k in range(i - 10, i) if closes[k] < closes[k - 1]]
            max_down_v = max(down_vols) if down_vols else 0.0
            near_ma = (np.isfinite(ma10[i]) and lows[i] <= ma10[i] * 1.035) or (np.isfinite(ma50[i]) and lows[i] <= ma50[i] * 1.04)
            if vols[i] > max_down_v and max_down_v > 0 and near_ma and rvol_arr[i] >= 1.1:
                pocket_pivots.append(
                    {"idx": i, "date": dates[i], "dir": 1, "label": "Pocket Pivot", "price": int(round(closes[i])), "rvol": round(float(rvol_arr[i]), 2)}
                )

    # --- V2-3: Weinstein 4-Stage (150MA) + Mansfield RS + CHOP(14) ---
    ma150_s = pd.Series(closes).rolling(150, min_periods=30).mean()
    ma150 = ma150_s.to_numpy()
    ma150_slope = float((ma150[-1] - ma150[max(0, n - 21)]) / max(ma150[max(0, n - 21)], 1.0) * 100.0) if np.isfinite(ma150[-1]) else 0.0
    if closes[-1] > ma150[-1] * 1.01 and ma150_slope > 0.4:
        w_stage, w_label = 2, "Stage 2 (상승 주도 국면)"
    elif closes[-1] < ma150[-1] * 0.99 and ma150_slope < -0.4:
        w_stage, w_label = 4, "Stage 4 (하락 추세 국면)"
    elif closes[-1] >= ma150[-1] * 0.98 and abs(ma150_slope) <= 0.8:
        w_stage, w_label = 3, "Stage 3 (고점 천장/분산)"
    else:
        w_stage, w_label = 1, "Stage 1 (바닥 다지기/매집)"

    # Mansfield RS vs benchmark (or self 150MA fallback)
    mansfield_rs: Optional[float] = None
    if bench_df is not None and not bench_df.empty and "Close" in bench_df.columns:
        joined = pd.DataFrame({"s": df["Close"].astype(float), "b": bench_df["Close"].astype(float)}).dropna()
        if len(joined) >= 60:
            rs_ratio = (joined["s"] / joined["b"].replace(0.0, np.nan)).dropna()
            rs_base = rs_ratio.rolling(min(252, max(52, len(rs_ratio) // 2)), min_periods=30).mean()
            if pd.notna(rs_base.iloc[-1]) and float(rs_base.iloc[-1]) > 0:
                mansfield_rs = round((float(rs_ratio.iloc[-1]) / float(rs_base.iloc[-1]) - 1.0) * 100.0, 2)
    if mansfield_rs is None and np.isfinite(ma150[-1]) and ma150[-1] > 0:
        mansfield_rs = round((closes[-1] / ma150[-1] - 1.0) * 100.0, 2)

    # Choppiness Index CHOP(14)
    prev_c = np.roll(closes, 1)
    prev_c[0] = closes[0]
    tr1 = np.maximum.reduce([highs - lows, np.abs(highs - prev_c), np.abs(lows - prev_c)])
    chop_arr = np.full(n, 50.0, dtype=float)
    for i in range(14, n):
        sum_tr = float(np.sum(tr1[i - 13 : i + 1]))
        hh = float(np.max(highs[i - 13 : i + 1]))
        ll = float(np.min(lows[i - 13 : i + 1]))
        span = hh - ll
        if span > 1e-9 and sum_tr > 0:
            chop_arr[i] = float(np.clip(100.0 * math.log10(sum_tr / span) / math.log10(14.0), 0.0, 100.0))
    chop_now = round(float(chop_arr[-1]), 1)
    chop_label = "강한 추세장 (<38.2)" if chop_now < 38.2 else ("횡보·박스권 (>61.8)" if chop_now > 61.8 else "전환·중립 구간")

    # --- V2-4: DeMark TD Sequential (1~9) & TDST ---
    td_buy = np.zeros(n, dtype=int)
    td_sell = np.zeros(n, dtype=int)
    td_signals: List[Dict[str, Any]] = []
    tdst_sup: Optional[float] = None
    tdst_res: Optional[float] = None
    for i in range(4, n):
        if closes[i] < closes[i - 4]:
            td_buy[i] = td_buy[i - 1] + 1
            td_sell[i] = 0
            if td_buy[i] == 9:
                tdst_res = float(np.max(highs[i - 8 : i + 1]))
                td_signals.append({"idx": i, "date": dates[i], "dir": 1, "label": "TD 매수 소진 9 완성", "price": int(round(closes[i]))})
                td_buy[i] = 9
        elif closes[i] > closes[i - 4]:
            td_sell[i] = td_sell[i - 1] + 1
            td_buy[i] = 0
            if td_sell[i] == 9:
                tdst_sup = float(np.min(lows[i - 8 : i + 1]))
                td_signals.append({"idx": i, "date": dates[i], "dir": -1, "label": "TD 매도 소진 9 완성", "price": int(round(closes[i]))})
                td_sell[i] = 9
        else:
            td_buy[i] = 0
            td_sell[i] = 0

    # --- V2-5: Adaptive Kalman Filter & 4-Pole Ehlers Gaussian Filter ---
    kalman = np.zeros(n, dtype=float)
    kalman[0] = closes[0]
    p_est = 1.0
    q_proc = 0.015
    r_meas = 0.12
    for i in range(1, n):
        p_pred = p_est + q_proc
        k_gain = p_pred / (p_pred + r_meas)
        kalman[i] = kalman[i - 1] + k_gain * (closes[i] - kalman[i - 1])
        p_est = (1.0 - k_gain) * p_pred

    # 4-Pole Ehlers Gaussian Filter (period=20)
    per_g = 20.0
    beta = (1.0 - math.cos(2.0 * math.pi / per_g)) / (math.pow(1.41421356, 2.0 / 4.0) - 1.0)
    alpha_g = -beta + math.sqrt(beta * beta + 2.0 * beta)
    a1 = 1.0 - alpha_g
    g4 = np.copy(closes)
    for i in range(4, n):
        g4[i] = (
            (alpha_g ** 4) * closes[i]
            + 4.0 * a1 * g4[i - 1]
            - 6.0 * (a1 ** 2) * g4[i - 2]
            + 4.0 * (a1 ** 3) * g4[i - 3]
            - (a1 ** 4) * g4[i - 4]
        )
    g4_bull = bool(g4[-1] >= g4[-2])
    kalman_bull = bool(kalman[-1] >= kalman[-2])

    return {
        "available": True,
        "cvd": {
            "available": True,
            "trend": cvd_trend,
            "latest_rvol": round(float(rvol_arr[-1]), 2),
            "absorption_count_60d": len(absorption_bars),
            "recent_absorptions": absorption_bars[-3:],
        },
        "pocket_pivot": {
            "available": True,
            "count_total": len(pocket_pivots),
            "latest": pocket_pivots[-1] if pocket_pivots else None,
            "recent": pocket_pivots[-4:],
            "_all_signals": pocket_pivots,
        },
        "regime": {
            "available": True,
            "weinstein_stage": w_stage,
            "weinstein_label": w_label,
            "ma150_level": int(round(float(ma150[-1]))) if np.isfinite(ma150[-1]) else None,
            "mansfield_rs": mansfield_rs,
            "chop14": chop_now,
            "chop_label": chop_label,
        },
        "td_sequential": {
            "available": True,
            "buy_count": int(td_buy[-1]),
            "sell_count": int(td_sell[-1]),
            "tdst_support": int(round(tdst_sup)) if tdst_sup else None,
            "tdst_resistance": int(round(tdst_res)) if tdst_res else None,
            "latest_signal": td_signals[-1] if td_signals else None,
            "_all_signals": td_signals,
        },
        "kalman_gaussian": {
            "available": True,
            "kalman_level": int(round(float(kalman[-1]))),
            "kalman_bull": kalman_bull,
            "gaussian_level": int(round(float(g4[-1]))),
            "gaussian_bull": g4_bull,
            "spread_pct": round((closes[-1] - g4[-1]) / max(g4[-1], 1.0) * 100.0, 2),
        },
        "_series": {
            "cvd": pd.Series(cvd, index=df.index),
            "cvd_ma20": pd.Series(cvd_ma20, index=df.index),
            "rvol": pd.Series(rvol_arr, index=df.index),
            "ma150": pd.Series(ma150, index=df.index),
            "chop14": pd.Series(chop_arr, index=df.index),
            "kalman": pd.Series(kalman, index=df.index),
            "gaussian4": pd.Series(g4, index=df.index),
        },
    }


# ---------------------------------------------------------------------------
# 5-Axis 100-pt Scorecard & 4-Masters Checklist (v179, preserves legacy 4-axis)
# ---------------------------------------------------------------------------
def compute_five_axis_scorecard(
    df: pd.DataFrame,
    suite: Dict[str, Any],
    market_data: Optional[Dict[str, Any]] = None,
    dart_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compute DAJAVATA v179 5-Axis 100pt Scorecard (S/A/B/C/D) + 4-Masters Checklist (Buffett, Lynch, O'Neil, Marks)."""
    n = len(df)
    if n < 20:
        return {"available": False, "total": 50, "grade": "C", "axes": {}, "masters": []}

    vcp = suite.get("vcp") or {}
    smc = suite.get("smc_structure") or {}
    st_sq = suite.get("supertrend_squeeze") or {}
    v3 = suite.get("v3_ai_pack") or {}
    v2 = suite.get("v2_orderflow_regime") or {}
    accum = suite.get("inst_accumulation") or {}
    cons = suite.get("consensus_radar") or {}
    ml = suite.get("lorentzian_ml") or {}

    # Axis 1: 추세·구조 (0~20)
    a1 = 8
    if vcp.get("stage2_pass"):
        a1 += 4
    if "강세" in str(smc.get("bias", "")):
        a1 += 3
    elif "약세" in str(smc.get("bias", "")):
        a1 -= 3
    if (v2.get("regime") or {}).get("weinstein_stage") == 2:
        a1 += 3
    elif (v2.get("regime") or {}).get("weinstein_stage") == 4:
        a1 -= 3
    if (v3.get("ssl_hybrid") or {}).get("dir", 0) > 0:
        a1 += 2
    a1 = int(max(0, min(20, a1)))

    # Axis 2: 모멘텀·AI (0~20)
    a2 = 8
    st_ai = v3.get("supertrend_ai") or {}
    if st_ai.get("available"):
        a2 += 4 if int(st_ai.get("dir", 0)) > 0 else -3
        a2 += min(2, int(round(float(st_ai.get("perf_score") or 0) / 5.0)))
    if int(ml.get("last_dir", 0)) > 0:
        a2 += 3
    elif int(ml.get("last_dir", 0)) < 0:
        a2 -= 2
    bp_prob = float((v3.get("breakout_prob") or {}).get("prob_pct") or 50.0)
    if bp_prob >= 58.0:
        a2 += 3
    elif bp_prob <= 40.0:
        a2 -= 2
    a2 = int(max(0, min(20, a2)))

    # Axis 3: 수급·거래량 (0~20)
    a3 = 10
    cvd_t = (v2.get("cvd") or {}).get("trend", "")
    if cvd_t == "매수 우위":
        a3 += 4
    elif cvd_t == "매도 우위":
        a3 -= 4
    pp = v2.get("pocket_pivot") or {}
    if pp.get("latest") and (n - 1 - int(pp["latest"].get("idx", 0))) <= 15:
        a3 += 3
    vs_avg = accum.get("vs_avg_pct")
    if isinstance(vs_avg, (int, float)):
        if -5.0 <= vs_avg <= 12.0:
            a3 += 3
        elif vs_avg < -15.0:
            a3 -= 2
    a3 = int(max(0, min(20, a3)))

    # Axis 4: 변동성·리스크 (0~20)
    a4 = 10
    chop = float((v2.get("regime") or {}).get("chop14") or 50.0)
    if chop < 42.0:
        a4 += 3
    elif chop > 62.0:
        a4 -= 2
    vix_fix = float(st_sq.get("vix_fix_now") or 10.0)
    if vix_fix <= 12.0:
        a4 += 3
    elif vix_fix >= 24.0:
        a4 -= 3
    d25 = int((suite.get("oneil_ftd") or {}).get("dist_days_25") or 0)
    if d25 <= 2:
        a4 += 4
    elif d25 >= 5:
        a4 -= 4
    a4 = int(max(0, min(20, a4)))

    # Axis 5: 밸류·실적 (0~20, parses both numeric and Naver valuation dict {'value': '5.85배'} + naver_financials ROE)
    a5 = 10
    md = market_data or {}
    val_info = md.get("valuation") or {}

    def _extract_metric(raw: Any) -> Optional[float]:
        if isinstance(raw, dict):
            raw = raw.get("value")
        if raw is None:
            return None
        s = str(raw).strip().replace(",", "").replace("배", "").replace("%", "").replace("원", "")
        if not s or s.upper() in ("N/A", "-", "NONE"):
            return None
        return _safe_float(s)

    per = _extract_metric(val_info.get("per") or val_info.get("PER") or md.get("per"))
    pbr = _extract_metric(val_info.get("pbr") or val_info.get("PBR") or md.get("pbr"))
    roe = _extract_metric(val_info.get("roe") or val_info.get("ROE") or md.get("roe"))
    if roe is None:
        ann = (md.get("naver_financials") or {}).get("annual") or []
        for row in reversed(ann):
            if isinstance(row, dict) and "컨센서스" not in str(row.get("period") or ""):
                for rk, rv in row.items():
                    if str(rk).upper().startswith("ROE"):
                        roe = _extract_metric(rv)
                        if roe is not None:
                            break
                if roe is not None:
                    break
    if per is not None and per > 0:
        if per <= 15.0:
            a5 += 4
        elif per <= 25.0:
            a5 += 2
        elif per >= 60.0:
            a5 -= 3
    if pbr is not None and pbr > 0:
        if pbr <= 1.5:
            a5 += 3
        elif pbr >= 6.0:
            a5 -= 2
    if roe is not None:
        if roe >= 12.0:
            a5 += 3
        elif roe < 0:
            a5 -= 4
    elif cons.get("available"):
        # Fallback when market fundamentals aren't passed (e.g. chart-only unit test)
        bpct = float(cons.get("bull_pct") or 50.0)
        a5 += 3 if bpct >= 60 else (-2 if bpct <= 35 else 0)
    a5 = int(max(0, min(20, a5)))

    total = a1 + a2 + a3 + a4 + a5
    grade = "S" if total >= 85 else ("A" if total >= 70 else ("B" if total >= 55 else ("C" if total >= 40 else "D")))

    # 4-Masters Checklist
    mrs = (v2.get("regime") or {}).get("mansfield_rs")
    buffett_ok = (per is not None and 0 < per <= 22) and (roe is None or roe >= 10)
    lynch_ok = (per is not None and 0 < per <= 30) and (pbr is None or pbr <= 4.0)
    oneil_ok = bool(vcp.get("stage2_pass")) or ((v2.get("regime") or {}).get("weinstein_stage") == 2 and (mrs is None or mrs > 0))
    marks_ok = (vix_fix <= 18.0) and (d25 <= 4) and (pbr is None or pbr <= 3.0)

    def _m_entry(name: str, ok: bool, partial: bool, detail: str) -> Dict[str, Any]:
        return {
            "master": name,
            "status": "충족" if ok else ("부분충족" if partial else "주의"),
            "detail": detail,
        }

    masters = [
        _m_entry(
            "워렌 버핏 (가치·해자)",
            buffett_ok,
            (per is None and a5 >= 10) or (per is not None and per <= 30),
            f"PER {per:.1f}배 · ROE {roe:.1f}%" if (per and roe is not None) else (f"PER {per:.1f}배 기준 점검" if per else "재무 밸류 중립 평가"),
        ),
        _m_entry(
            "피터 린치 (성장·적정가)",
            lynch_ok,
            a1 >= 12 and a5 >= 10,
            f"PBR {pbr:.2f}배 · 추세축 {a1}/20" if pbr else f"추세·밸류 균형 ({a1}/20 · {a5}/20)",
        ),
        _m_entry(
            "윌리엄 오닐 (주도주·CAN SLIM)",
            oneil_ok,
            a2 >= 12 or d25 <= 3,
            f"Stage {(v2.get('regime') or {}).get('weinstein_stage', '-')} · RS {mrs:+.1f}% · 분배일 {d25}일" if mrs is not None else f"VCP Stage2={'충족' if vcp.get('stage2_pass') else '미충족'} · 분배일 {d25}일",
        ),
        _m_entry(
            "하워드 막스 (리스크·안전마진)",
            marks_ok,
            a4 >= 10,
            f"VixFix {vix_fix:.1f} · CHOP {chop:.1f} · 리스크축 {a4}/20",
        ),
    ]

    return {
        "available": True,
        "total": total,
        "grade": grade,
        "axes": {
            "추세·구조": a1,
            "모멘텀·AI": a2,
            "수급·거래량": a3,
            "변동성·리스크": a4,
            "밸류·실적": a5,
        },
        "masters": masters,
        "masters_pass_count": sum(1 for m in masters if m["status"] == "충족"),
    }


# ---------------------------------------------------------------------------
# 18-Engine Bidirectional Long/Short Non-Overlapping Backtester (Causal Open-Gap-First + 70/30 OOS Split)
# ---------------------------------------------------------------------------
def compute_backtest_18_long_short(
    df: pd.DataFrame,
    suite: Dict[str, Any],
    tp_pct: float = 8.0,
    sl_pct: float = 4.0,
    horizon: int = 40,
    cooldown: int = 10,
) -> Dict[str, Any]:
    n = len(df)
    if n < 40:
        return {"available": False, "long_results": [], "short_results": [], "confluence_2plus": []}

    opens = df["Open"].astype(float).to_numpy()
    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    split_idx = max(25, int(round(n * 0.70)))

    def _sim_entries(indices: List[int], direction: int) -> Dict[str, Any]:
        uniq = sorted({int(i) for i in indices if 0 <= int(i) < n - 2})
        wins = losses = 0
        gross_win = gross_loss = 0.0
        is_wins = is_total = 0
        oos_wins = oos_total = 0
        oos_gw = oos_gl = 0.0
        mfes: List[float] = []
        maes: List[float] = []
        last_exit = -cooldown - 1

        for idx in uniq:
            if idx < last_exit + cooldown:
                continue
            entry = closes[idx]
            if entry <= 0:
                continue
            end_i = min(n - 1, idx + horizon)
            ret = 0.0
            exit_i = end_i
            mfe = 0.0
            mae = 0.0
            for j in range(idx + 1, end_i + 1):
                if direction > 0:
                    # Open-Gap-First barrier fill (matches v179 simBarrierReturn)
                    open_ret = (opens[j] - entry) / entry * 100.0
                    if open_ret <= -sl_pct:
                        mae = min(mae, open_ret)
                        ret, exit_i = open_ret, j
                        break
                    if open_ret >= tp_pct:
                        mfe = max(mfe, open_ret)
                        ret, exit_i = open_ret, j
                        break
                    fav = (highs[j] - entry) / entry * 100.0
                    adv = (lows[j] - entry) / entry * 100.0
                    mfe = max(mfe, fav)
                    mae = min(mae, adv)
                    if adv <= -sl_pct:
                        ret, exit_i = -sl_pct, j
                        break
                    if fav >= tp_pct:
                        ret, exit_i = tp_pct, j
                        break
                else:
                    open_ret = (entry - opens[j]) / entry * 100.0
                    if open_ret <= -sl_pct:
                        mae = min(mae, open_ret)
                        ret, exit_i = open_ret, j
                        break
                    if open_ret >= tp_pct:
                        mfe = max(mfe, open_ret)
                        ret, exit_i = open_ret, j
                        break
                    fav = (entry - lows[j]) / entry * 100.0
                    adv = (entry - highs[j]) / entry * 100.0
                    mfe = max(mfe, fav)
                    mae = min(mae, adv)
                    if adv <= -sl_pct:
                        ret, exit_i = -sl_pct, j
                        break
                    if fav >= tp_pct:
                        ret, exit_i = tp_pct, j
                        break
            else:
                raw = ((closes[end_i] - entry) / entry * 100.0) * (1.0 if direction > 0 else -1.0)
                ret = float(raw)

            last_exit = exit_i
            mfes.append(mfe)
            maes.append(mae)
            if idx < split_idx:
                is_total += 1
                if ret > 0:
                    is_wins += 1
            else:
                oos_total += 1
                if ret > 0:
                    oos_wins += 1
                    oos_gw += ret
                else:
                    oos_gl += abs(ret)
            if ret > 0:
                wins += 1
                gross_win += ret
            else:
                losses += 1
                gross_loss += abs(ret)

        total = wins + losses
        if total == 0:
            return {
                "trades": 0, "win_rate_pct": None, "profit_factor": None,
                "avg_mfe_pct": None, "avg_mae_pct": None,
                "is_trades": 0, "is_win_rate_pct": None,
                "oos_trades": 0, "oos_win_rate_pct": None, "oos_pf": None,
            }
        pf = round(gross_win / gross_loss, 2) if gross_loss > 1e-6 else (9.99 if gross_win > 0 else 0.0)
        oos_pf = (round(oos_gw / oos_gl, 2) if oos_gl > 1e-6 else (9.99 if oos_gw > 0 else 0.0)) if oos_total > 0 else None
        return {
            "trades": total,
            "win_rate_pct": round(wins / total * 100.0, 1),
            "profit_factor": pf,
            "avg_mfe_pct": round(float(np.mean(mfes)), 2),
            "avg_mae_pct": round(float(np.mean(maes)), 2),
            "is_trades": is_total,
            "is_win_rate_pct": round(is_wins / is_total * 100.0, 1) if is_total > 0 else None,
            "oos_trades": oos_total,
            "oos_win_rate_pct": round(oos_wins / oos_total * 100.0, 1) if oos_total > 0 else None,
            "oos_pf": oos_pf,
        }

    # Collect 100% causal entry bar indices across 18+ engines (zero lookahead, uncapped history)
    long_map: Dict[str, List[int]] = {}
    short_map: Dict[str, List[int]] = {}

    # 1. VCP pivot breakout / breakdown (20-bar high/low cross)
    hi20 = pd.Series(highs).shift(1).rolling(20, min_periods=10).max().to_numpy()
    lo20 = pd.Series(lows).shift(1).rolling(20, min_periods=10).min().to_numpy()
    long_map["VCP 피벗 돌파"] = [i for i in range(25, n) if np.isfinite(hi20[i]) and closes[i] > hi20[i] and closes[i - 1] <= hi20[i]]
    short_map["VCP 하단 이탈"] = [i for i in range(25, n) if np.isfinite(lo20[i]) and closes[i] < lo20[i] and closes[i - 1] >= lo20[i]]

    # 2. O'Neil FTD / Dist (uncapped history)
    oneil = suite.get("oneil_ftd") or {}
    long_map["오닐 FTD"] = [int(x["idx"]) for x in (oneil.get("_all_ftd_markers") or oneil.get("ftd_markers") or [])]
    short_map["오닐 분배일(D)"] = [int(x["idx"]) for x in (oneil.get("_all_dist_markers") or oneil.get("dist_markers") or [])]

    # 3. Stockbee MB/EP & 4% down (uncapped history)
    sb = suite.get("stockbee") or {}
    long_map["Stockbee MB·EP"] = [int(x["idx"]) for x in (sb.get("_all_events") or sb.get("recent_events") or [])]
    short_map["Stockbee -4% 이탈"] = [i for i in range(1, n) if closes[i - 1] > 0 and (closes[i] - closes[i - 1]) / closes[i - 1] <= -0.04]

    # 4. 4-Axis EMA20/60 cross proxy
    e20 = df["Close"].astype(float).ewm(span=20, adjust=False).mean().to_numpy()
    e60 = df["Close"].astype(float).ewm(span=60, adjust=False).mean().to_numpy()
    long_map["4축 강세전환"] = [i for i in range(25, n) if e20[i] > e60[i] and e20[i - 1] <= e60[i - 1]]
    short_map["4축 약세전환"] = [i for i in range(25, n) if e20[i] < e60[i] and e20[i - 1] >= e60[i - 1]]

    # 5. Causal Rolling Auto Fibo 0.618 / 0.382 (zero lookahead — computed strictly from highs/lows[:i])
    roll_hi120 = pd.Series(highs).shift(1).rolling(120, min_periods=30).max().to_numpy()
    roll_lo120 = pd.Series(lows).shift(1).rolling(120, min_periods=30).min().to_numpy()
    fibo_l: List[int] = []
    fibo_s: List[int] = []
    for i in range(32, n):
        if np.isfinite(roll_hi120[i]) and np.isfinite(roll_lo120[i]) and roll_hi120[i] > roll_lo120[i]:
            rng_f = roll_hi120[i] - roll_lo120[i]
            lvl618 = roll_hi120[i] - rng_f * 0.618
            lvl382 = roll_lo120[i] + rng_f * 0.382
            if lows[i] <= lvl618 * 1.01 and closes[i] > lvl618:
                fibo_l.append(i)
            if highs[i] >= lvl382 * 0.99 and closes[i] < lvl382:
                fibo_s.append(i)
    long_map["자동 피보나치"] = fibo_l
    short_map["자동 피보나치"] = fibo_s

    # 6. Volume S/R (uncapped, shifted by +4 right-confirmation bars for zero lookahead)
    vsr = suite.get("volume_sr") or {}
    long_map["볼륨 지지"] = [int(s["idx"]) + 4 for s in (vsr.get("_all_vol_piv_lo") or vsr.get("supports") or []) if "idx" in s and int(s["idx"]) + 4 < n]
    short_map["볼륨 저항"] = [int(r["idx"]) + 4 for r in (vsr.get("_all_vol_piv_hi") or vsr.get("resistances") or []) if "idx" in r and int(r["idx"]) + 4 < n]

    # 7. SMC Sweep (uncapped history)
    smc = suite.get("smc_structure") or {}
    all_sw = smc.get("_all_sweeps") or smc.get("sweeps") or []
    long_map["SMC SSL 스윕"] = [int(s["idx"]) for s in all_sw if s.get("type") == "SSL Sweep"]
    short_map["SMC BSL 스윕"] = [int(s["idx"]) for s in all_sw if s.get("type") == "BSL Sweep"]

    # 8. Causal Rolling Key Level Pivot Confluence (zero lookahead — prior 60-bar H/L/C classic pivot S1/R1)
    kl_l: List[int] = []
    kl_s: List[int] = []
    roll_hi60 = pd.Series(highs).shift(1).rolling(60, min_periods=20).max().to_numpy()
    roll_lo60 = pd.Series(lows).shift(1).rolling(60, min_periods=20).min().to_numpy()
    for i in range(22, n):
        if np.isfinite(roll_hi60[i]) and np.isfinite(roll_lo60[i]) and roll_hi60[i] > roll_lo60[i]:
            pp_v = (roll_hi60[i] + roll_lo60[i] + closes[i - 1]) / 3.0
            s1_v = 2.0 * pp_v - roll_hi60[i]
            r1_v = 2.0 * pp_v - roll_lo60[i]
            if s1_v > 0 and lows[i] <= s1_v * 1.012 and closes[i] > s1_v:
                kl_l.append(i)
            if r1_v > 0 and highs[i] >= r1_v * 0.988 and closes[i] < r1_v:
                kl_s.append(i)
    long_map["키레벨 합류존"] = kl_l
    short_map["키레벨 합류존"] = kl_s

    # 9. MTF MACD cross (daily EMA12/26)
    m_line = df["Close"].astype(float).ewm(span=12, adjust=False).mean() - df["Close"].astype(float).ewm(span=26, adjust=False).mean()
    m_sig = m_line.ewm(span=9, adjust=False).mean()
    mh = (m_line - m_sig).to_numpy()
    long_map["MTF MACD"] = [i for i in range(26, n) if mh[i] > 0 and mh[i - 1] <= 0]
    short_map["MTF MACD"] = [i for i in range(26, n) if mh[i] < 0 and mh[i - 1] >= 0]

    # 10. Auto Pattern EMA200 cross
    e200 = df["Close"].astype(float).ewm(span=200, adjust=False).mean().to_numpy()
    long_map["오토 패턴·EMA200"] = [i for i in range(30, n) if closes[i] > e200[i] and closes[i - 1] <= e200[i - 1]]
    short_map["오토 패턴·EMA200"] = [i for i in range(30, n) if closes[i] < e200[i] and closes[i - 1] >= e200[i - 1]]

    # 11. SuperTrend flip
    st_ser = (suite.get("supertrend_squeeze") or {}).get("_series") or {}
    if "st_dir" in st_ser:
        sd = st_ser["st_dir"].to_numpy()
        long_map["슈퍼트렌드"] = [i for i in range(1, n) if sd[i] > 0 and sd[i - 1] < 0]
        short_map["슈퍼트렌드"] = [i for i in range(1, n) if sd[i] < 0 and sd[i - 1] > 0]
    else:
        long_map["슈퍼트렌드"], short_map["슈퍼트렌드"] = [], []

    # 12. Classic Stochastic
    cl_ser = (suite.get("classic_pack") or {}).get("_series") or {}
    if "slow_k" in cl_ser and "slow_d" in cl_ser:
        sk, sd_c = cl_ser["slow_k"].to_numpy(), cl_ser["slow_d"].to_numpy()
        long_map["클래식 스토캐스틱"] = [i for i in range(2, n) if sk[i - 1] <= sd_c[i - 1] and sk[i] > sd_c[i] and sk[i] <= 35]
        short_map["클래식 스토캐스틱"] = [i for i in range(2, n) if sk[i - 1] >= sd_c[i - 1] and sk[i] < sd_c[i] and sk[i] >= 65]
    else:
        long_map["클래식 스토캐스틱"], short_map["클래식 스토캐스틱"] = [], []

    # 13~18. V1 New 6 Engines
    for key_suite, label in (
        ("avwap", "섀넌 AVWAP"),
        ("lorentzian_ml", "로렌츠 ML"),
        ("cipher_qqe", "사이퍼B·QQE"),
        ("multi_divergence", "10종 다이버전스"),
        ("alphatrend_pack", "알파트렌드"),
        ("kernel_bands", "커널 회귀 밴드"),
    ):
        sigs = (suite.get(key_suite) or {}).get("_all_signals") or []
        long_map[label] = [int(s["idx"]) for s in sigs if int(s.get("dir", 0)) > 0]
        short_map[label] = [int(s["idx"]) for s in sigs if int(s.get("dir", 0)) < 0]

    # 19~20. V3 SuperTrend AI & V2 Pocket Pivot / TD9 (v179 causal additions)
    v3_st_sigs = ((suite.get("v3_ai_pack") or {}).get("supertrend_ai") or {}).get("_all_signals") or []
    if v3_st_sigs:
        long_map["V3 슈퍼트렌드 AI"] = [int(s["idx"]) for s in v3_st_sigs if int(s.get("dir", 0)) > 0]
        short_map["V3 슈퍼트렌드 AI"] = [int(s["idx"]) for s in v3_st_sigs if int(s.get("dir", 0)) < 0]
    v2_pp_sigs = ((suite.get("v2_orderflow_regime") or {}).get("pocket_pivot") or {}).get("_all_signals") or []
    v2_td_sigs = ((suite.get("v2_orderflow_regime") or {}).get("td_sequential") or {}).get("_all_signals") or []
    if v2_pp_sigs or v2_td_sigs:
        long_map["V2 포켓피벗·TD9"] = [int(s["idx"]) for s in v2_pp_sigs] + [int(s["idx"]) for s in v2_td_sigs if int(s.get("dir", 0)) > 0]
        short_map["V2 포켓피벗·TD9"] = [int(s["idx"]) for s in v2_td_sigs if int(s.get("dir", 0)) < 0]

    long_results: List[Dict[str, Any]] = [{"engine": k, **_sim_entries(v, 1)} for k, v in long_map.items()]
    short_results: List[Dict[str, Any]] = [{"engine": k, **_sim_entries(v, -1)} for k, v in short_map.items()]

    # Detect recent 2+ engine confluence signals in last 30 bars
    recent_start = max(0, n - 30)
    confluence_2plus: List[Dict[str, Any]] = []
    for side_lbl, emap in (("상방 합의", long_map), ("하방 합의", short_map)):
        for i in range(recent_start, n):
            hits = [eng for eng, idxs in emap.items() if any(abs(idx - i) <= 1 for idx in idxs)]
            if len(hits) >= 2:
                if not confluence_2plus or confluence_2plus[-1]["side"] != side_lbl or abs(confluence_2plus[-1]["idx"] - i) > 2:
                    confluence_2plus.append(
                        {"idx": i, "date": dates[i], "side": side_lbl, "count": len(hits), "engines": hits[:4], "price": int(round(closes[i]))}
                    )

    active_long = [r for r in long_results if (r["trades"] or 0) >= 2 and r["win_rate_pct"] is not None]
    active_short = [r for r in short_results if (r["trades"] or 0) >= 2 and r["win_rate_pct"] is not None]
    active_long.sort(key=lambda r: (r["profit_factor"] or 0, r["win_rate_pct"] or 0), reverse=True)
    active_short.sort(key=lambda r: (r["profit_factor"] or 0, r["win_rate_pct"] or 0), reverse=True)

    oos_valid_long = [r for r in active_long if (r.get("oos_trades") or 0) >= 1 and r.get("oos_win_rate_pct") is not None]
    oos_summary = {
        "split_ratio": "70/30 OOS",
        "split_date": dates[split_idx] if split_idx < n else dates[-1],
        "oos_active_long_engines": len(oos_valid_long),
        "oos_avg_long_win_rate_pct": round(float(np.mean([r["oos_win_rate_pct"] for r in oos_valid_long])), 1) if oos_valid_long else None,
        "gap_fill_model": "Open-Gap-First (시가 갭 우선 체결)",
    }

    return {
        "available": True,
        "engine_count": len(long_results),
        "rule": f"비중첩 {cooldown}봉 · 시가갭 우선 +{int(tp_pct)}% / -{int(sl_pct)}% · 70/30 OOS 검증 (최대 {horizon}봉)",
        "oos_summary": oos_summary,
        "top_long": active_long[:6],
        "top_short": active_short[:6],
        "long_results": long_results,
        "short_results": short_results,
        "confluence_2plus": confluence_2plus[-5:],
    }


def analyze_full_quant_suite(
    df: pd.DataFrame,
    ict_summary: Optional[Dict[str, Any]] = None,
    stock_code: str = "",
    deal_trends: Optional[List[Dict[str, Any]]] = None,
    compare_dfs: Optional[Dict[str, Dict[str, Any]]] = None,
    market_data: Optional[Dict[str, Any]] = None,
    dart_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run all DAJAVATA v179 Chart Quant Lab engines (V1 + V2 + V3 + VRVP + 5-Axis/4-Masters Scorecard + Consensus + Causal OOS Backtest)."""
    ict_summary = ict_summary or {}
    vcp = compute_vcp(df)
    oneil = compute_oneil_ftd(df)
    stockbee = compute_stockbee_mb_ep(df)
    fibo = compute_auto_fibo(df)
    vol_sr = compute_volume_sr_and_mtf_wicks(df)
    smc = compute_smc_structure(df)
    keylevel = compute_keylevel_confluence(df, ict_summary, smc, vol_sr, fibo)
    mtf = compute_mtf_matrix(df)
    auto_pat = compute_auto_pattern(df)
    st_sq = compute_supertrend_squeeze_vixfix(df)
    classic = compute_classic_pack(df)
    accum = compute_inst_accumulation(df, deal_trends=deal_trends)
    timemachine = compute_timemachine_bootstrap(df, stock_code=stock_code)
    compare = compute_compare_overlay(df, compare_dfs=compare_dfs)
    four_axis = compute_four_axis_score(df, ict_summary, vcp, smc, st_sq, classic)

    # V1 Extended Engines + VRVP
    avwap = compute_anchored_vwap(df)
    ml_res = compute_lorentzian_ml(df)
    cipher_qqe = compute_wave_cipher_qqe(df)
    mdiv = compute_multi_divergence(df)
    atrend = compute_alphatrend_pack(df)
    nw = compute_kernel_bands(df)
    vrvp = compute_vrvp(df)

    # v179 Upgrades: V3 AI Pack & V2 Orderflow/Regime Pack
    bench_df = None
    if isinstance(compare_dfs, dict) and isinstance(compare_dfs.get("index"), dict):
        bench_df = compare_dfs["index"].get("df")
    v3_ai = compute_v3_ai_pack(df)
    v2_of = compute_v2_orderflow_regime(df, bench_df=bench_df)

    suite: Dict[str, Any] = {
        "vcp": vcp,
        "oneil_ftd": oneil,
        "stockbee": stockbee,
        "auto_fibo": fibo,
        "volume_sr": vol_sr,
        "smc_structure": smc,
        "keylevel_confluence": keylevel,
        "mtf_matrix": mtf,
        "auto_pattern": auto_pat,
        "supertrend_squeeze": st_sq,
        "classic_pack": classic,
        "inst_accumulation": accum,
        "timemachine": timemachine,
        "compare_overlay": compare,
        "four_axis_score": four_axis,
        "avwap": avwap,
        "lorentzian_ml": ml_res,
        "cipher_qqe": cipher_qqe,
        "multi_divergence": mdiv,
        "alphatrend_pack": atrend,
        "kernel_bands": nw,
        "vrvp": vrvp,
        "v3_ai_pack": v3_ai,
        "v2_orderflow_regime": v2_of,
    }
    suite["consensus_radar"] = compute_consensus_radar_and_ladder(df, ict_summary, suite)
    suite["five_axis_scorecard"] = compute_five_axis_scorecard(df, suite, market_data=market_data, dart_data=dart_data)
    suite["backtest_18"] = compute_backtest_18_long_short(df, suite)
    suite["bullish_signals"] = select_bullish_triggered_engines(df, ict_summary, suite, max_charts=3)
    return suite


def select_bullish_triggered_engines(
    df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    suite: Dict[str, Any],
    max_charts: int = 3,
) -> Dict[str, Any]:
    """Identify which Quant Lab engines fired actual recent buy/bullish-turn signals on this stock.

    Ranks triggered engines by recency and signal strength, then picks the top dedicated chart keys
    (default 3, paired with Base 3 + Consensus/Backtest18 = 7 total body charts) so each post
    automatically spotlights the exact indicators showing active bullish signals on that stock.
    """
    n = len(df)
    cur = float(df["Close"].iloc[-1]) if n > 0 else 0.0
    triggers: List[Dict[str, Any]] = []

    def _add(
        engine_id: str,
        engine_name: str,
        chart_key: str,
        score: float,
        signal_date: Optional[str],
        summary: str,
    ) -> None:
        triggers.append(
            {
                "engine_id": engine_id,
                "engine_name": engine_name,
                "chart_key": chart_key,
                "score": round(float(score), 1),
                "signal_date": signal_date or "",
                "summary": summary,
            }
        )

    def _recency_bonus(idx: int, window: int = 25) -> float:
        age = max(0, (n - 1) - int(idx))
        if age > window:
            return 0.0
        return max(10.0, 45.0 - age * 1.4)

    # 1. Lorentzian ML (k-NN buy/bullish flip)
    ml = suite.get("lorentzian_ml") or {}
    if ml.get("available"):
        lat = ml.get("latest_signal")
        if lat and int(lat.get("dir", 0)) > 0 and (n - 1 - int(lat.get("idx", 0))) <= 25:
            _add("ml", "로렌츠 ML 분류", "lorentzian_ml", 60 + _recency_bonus(lat["idx"]), lat.get("date"), f"{lat.get('label')} (커널 {'상승' if ml.get('kernel_rising') else '횡보'})")
        elif int(ml.get("last_dir", 0)) > 0:
            _add("ml", "로렌츠 ML 분류", "lorentzian_ml", 52, lat.get("date") if lat else "", f"강세 분류 우위 (점수 {ml.get('last_pred'):+d})")

    # 2. Brian Shannon Anchored VWAP + VRVP
    av = suite.get("avwap") or {}
    vrvp = suite.get("vrvp") or {}
    if av.get("available"):
        lat = av.get("latest_signal")
        if lat and int(lat.get("dir", 0)) > 0 and (n - 1 - int(lat.get("idx", 0))) <= 25:
            _add("avwap", "섀넌 앵커드 VWAP · VRVP", "avwap_vrvp", 58 + _recency_bonus(lat["idx"]), lat.get("date"), f"{lat.get('label')} (지지 AVWAP 대비 {av.get('dist_pct'):+.1f}%)")
        elif av.get("slope_now") == "rising" and cur >= float(av.get("low_avwap") or 0):
            poc_s = f", VRVP POC {vrvp.get('poc'):,}원" if vrvp.get("available") and vrvp.get("poc") else ""
            _add("avwap", "섀넌 앵커드 VWAP · VRVP", "avwap_vrvp", 48, av.get("low_anchor_date"), f"우상향 지지 AVWAP({av.get('low_avwap'):,}원) 상회{poc_s}")

    # 3. AlphaTrend + Hull Suite + Chandelier + Pivot ST + UT Bot
    at = suite.get("alphatrend_pack") or {}
    if at.get("available"):
        la = at.get("latest_alpha_signal")
        lu = at.get("latest_ut_signal")
        if la and int(la.get("dir", 0)) > 0 and (n - 1 - int(la.get("idx", 0))) <= 25:
            _add("atrend", "알파트렌드 · 헐 · 샹들리에 팩", "alphatrend_pack", 56 + _recency_bonus(la["idx"]), la.get("date"), f"{la.get('label')} (Hull {'상승' if at.get('hull_bull') else '전환'})")
        elif lu and int(lu.get("dir", 0)) > 0 and (n - 1 - int(lu.get("idx", 0))) <= 20:
            _add("atrend", "알파트렌드 · 헐 · 샹들리에 팩", "alphatrend_pack", 52 + _recency_bonus(lu["idx"]), lu.get("date"), f"{lu.get('label')} · AlphaTrend {'상승' if at.get('alpha_bull') else '전환'}")
        elif at.get("alpha_bull") and at.get("hull_bull"):
            _add("atrend", "알파트렌드 · 헐 · 샹들리에 팩", "alphatrend_pack", 46, "", "AlphaTrend·Hull Suite 동시 상승 정렬")

    # 4. WaveTrend + VuManChu Cipher B + QQE MOD
    cip = suite.get("cipher_qqe") or {}
    if cip.get("available"):
        lat = cip.get("latest_signal")
        if lat and int(lat.get("dir", 0)) > 0 and (n - 1 - int(lat.get("idx", 0))) <= 25:
            _add("cipher", "웨이브·사이퍼B·QQE MOD", "cipher_qqe", 55 + _recency_bonus(lat["idx"]), lat.get("date"), f"{lat.get('label')} (QQE {cip.get('qqe_label')})")
        elif int(cip.get("last_qqe_dir", 0)) > 0 and float(cip.get("last_mf") or 0) >= 0:
            _add("cipher", "웨이브·사이퍼B·QQE MOD", "cipher_qqe", 45, "", f"QQE MOD 상방 모멘텀 + 머니플로우 유입({cip.get('last_mf'):+.1f})")

    # 5. 10-Oscillator Multi-Divergence Consensus
    mdiv = suite.get("multi_divergence") or {}
    if mdiv.get("available"):
        bull_divs = [d for d in (mdiv.get("recent_divergences") or []) if int(d.get("dir", 0)) > 0 and (n - 1 - int(d.get("idx", 0))) <= 30]
        if bull_divs:
            bd = bull_divs[-1]
            _add("mdiv", "10종 다중 합의 다이버전스", "multi_divergence", 54 + _recency_bonus(bd["idx"], 30) + min(12, bd.get("count", 2) * 2), bd.get("date"), f"{bd.get('label')} 합의 포착")

    # 6. Non-Repainting Nadaraya-Watson Kernel Bands + Trendlines with Breaks
    nw = suite.get("kernel_bands") or {}
    if nw.get("available"):
        ls = nw.get("latest_signal")
        lb = nw.get("latest_break")
        if ls and int(ls.get("dir", 0)) > 0 and (n - 1 - int(ls.get("idx", 0))) <= 25:
            _add("nw", "비리페인팅 커널 회귀 밴드", "kernel_bands", 54 + _recency_bonus(ls["idx"]), ls.get("date"), f"{ls.get('label')} ({nw.get('pos_label')})")
        elif lb and int(lb.get("dir", 0)) > 0 and (n - 1 - int(lb.get("idx", 0))) <= 25:
            _add("nw", "비리페인팅 커널 회귀 밴드", "kernel_bands", 52 + _recency_bonus(lb["idx"]), lb.get("date"), f"{lb.get('label')} ({nw.get('pos_label')})")

    # 7. VCP Pattern (Stage 2 / Contracting)
    vcp = suite.get("vcp") or {}
    if vcp.get("available"):
        if vcp.get("stage2_pass") and vcp.get("is_contracting"):
            _add("vcp", "마크 미너비니 VCP 패턴", "vcp_pattern", 86, "", f"Stage 2({vcp.get('stage2_score')}) 충족 + 변동성 수축 진행 (피벗 {vcp.get('pivot_price'):,}원)")
        elif vcp.get("stage2_pass"):
            _add("vcp", "마크 미너비니 VCP 패턴", "vcp_pattern", 50, "", f"Stage 2 상승 추세({vcp.get('stage2_score')}) 유지 (피벗 {vcp.get('pivot_price'):,}원)")

    # 8. O'Neil FTD & Stockbee MB/EP
    oneil = suite.get("oneil_ftd") or {}
    sb = suite.get("stockbee") or {}
    ftds = [f for f in (oneil.get("ftd_markers") or []) if (n - 1 - int(f.get("idx", 0))) <= 30]
    sbs = [e for e in (sb.get("recent_events") or []) if (n - 1 - int(e.get("idx", 0))) <= 20]
    if ftds or sbs:
        best_ev = sbs[-1] if sbs else ftds[-1]
        desc = f"Stockbee {best_ev['type']} (+{best_ev['chg_pct']}%)" if sbs else f"오닐 바닥 확인일 FTD (+{best_ev['chg_pct']}%)"
        _add("oneil_stockbee", "오닐 FTD · Stockbee MB/EP", "oneil_stockbee", 55 + _recency_bonus(best_ev["idx"], 30), best_ev.get("date"), desc)

    # 9. Auto Fibonacci pullback support zone
    fibo = suite.get("auto_fibo") or {}
    if fibo.get("available") and "상승" in str(fibo.get("direction", "")) and "존" in str(fibo.get("active_zone", "")):
        _add("auto_fibo", "ATR 자동 피보나치", "auto_fibo", 52, fibo.get("swing_low_date"), f"{fibo.get('direction')} · {fibo.get('active_zone')} 지지 테스트")

    # 10. Volume S/R & Key Level Confluence Support
    vsr = suite.get("volume_sr") or {}
    kl = suite.get("keylevel_confluence") or {}
    if cur > 0 and (vsr.get("available") or kl.get("available")):
        sup_near = any(abs(cur - s["price"]) / cur <= 0.04 for s in (vsr.get("supports") or []))
        k_near = any(z["center"] <= cur and (cur - z["center"]) / cur <= 0.04 for z in (kl.get("zones") or []))
        if sup_near or k_near:
            _add("volume_sr_keylevel", "볼륨 지지·저항 & 키레벨 합류존", "volume_sr_keylevel", 51, "", "거래량 지지선·키레벨 하단 합류존 근접 지지 구간")

    # 11. Auto Pattern breakout / EMA 200 filter
    ap = suite.get("auto_pattern") or {}
    if ap.get("available") and ap.get("detected_pattern"):
        if "돌파" in str(ap.get("status", "")):
            _add("auto_pattern", "비리페인팅 오토 패턴 13종", "auto_pattern", 74, "", f"{ap.get('detected_pattern')} {ap.get('status')}")
        elif "상회" in str(ap.get("ema200_filter", "")) and ("상승" in str(ap.get("detected_pattern")) or "대칭" in str(ap.get("detected_pattern"))):
            _add("auto_pattern", "비리페인팅 오토 패턴 13종", "auto_pattern", 44, "", f"{ap.get('detected_pattern')} · {ap.get('ema200_filter')}")

    # 12. Classic Pack (Ichimoku above cloud + 5-EMA bullish alignment)
    cl = suite.get("classic_pack") or {}
    if cl.get("available"):
        if "상단" in str(cl.get("ichimoku_position", "")) and "정배열" in str(cl.get("ema_alignment", "")):
            _add("classic_pack", "클래식 팩 5종 풀세트", "classic_pack", 49, "", f"일목 구름대 상단 + {cl.get('ema_alignment')}")

    # 13. MTF Matrix higher timeframe alignment (fixed actual key: alignment_summary)
    mtf = suite.get("mtf_matrix") or {}
    mtf_align = str(mtf.get("alignment_summary") or mtf.get("trend_state") or "")
    if mtf.get("available") and ("강세" in mtf_align or "상승" in mtf_align):
        _add("mtf_matrix", "MTF 매트릭스 6분할", "mtf_matrix", 43, "", f"상위 주봉 추세 정렬 ({mtf_align})")

    # 14. 1:1 Compare Overlay RS Alpha outperformance (fixed actual key: rs_alpha_pctp)
    cmp_ov = suite.get("compare_overlay") or {}
    if cmp_ov.get("available"):
        comps = cmp_ov.get("comparisons")
        idx_c: Dict[str, Any] = {}
        if isinstance(comps, dict):
            idx_c = comps.get("index") or {}
        elif isinstance(comps, list) and comps:
            idx_c = next((c for c in comps if isinstance(c, dict) and c.get("key") == "index"), comps[0] if isinstance(comps[0], dict) else {})
        rs_a = idx_c.get("rs_alpha_pctp") if isinstance(idx_c, dict) else None
        if rs_a is None and isinstance(idx_c, dict):
            rs_a = idx_c.get("rs_alpha_pct")
        if isinstance(rs_a, (int, float)) and rs_a >= 3.0:
            _add("compare_timemachine", "1:1 비교 오버레이 · 타임머신", "compare_timemachine", 42, "", f"소속 지수 대비 상대수익률 RS Alpha {rs_a:+.1f}%p 우위")

    # 15. V3 AI Pack (K-Means SuperTrend AI + SSL Hybrid + Breakout Probability)
    v3 = suite.get("v3_ai_pack") or {}
    if v3.get("available"):
        st_ai = v3.get("supertrend_ai") or {}
        bp = v3.get("breakout_prob") or {}
        lat = st_ai.get("latest_signal")
        if lat and int(lat.get("dir", 0)) > 0 and (n - 1 - int(lat.get("idx", 0))) <= 25:
            _add("v3_ai_pack", "V3 AI 4대 엔진 (SuperTrend AI·SSL·돌파확률)", "v3_ai_pack", 62 + _recency_bonus(lat["idx"]), lat.get("date"), f"SuperTrend AI 강세 전환 (F={st_ai.get('opt_factor')}, 점수 {st_ai.get('perf_score')}/10)")
        elif int(st_ai.get("dir", 0)) > 0 and float(bp.get("prob_pct") or 0) >= 58.0:
            _add("v3_ai_pack", "V3 AI 4대 엔진 (SuperTrend AI·SSL·돌파확률)", "v3_ai_pack", 56, lat.get("date") if lat else "", f"SuperTrend AI 강세 + 조건부 돌파확률 {bp.get('prob_pct')}% ({bp.get('tier')})")

    # 16. V2 Orderflow & Regime Pack (CVD + Pocket Pivot + Weinstein Stage 2 + TD9)
    v2 = suite.get("v2_orderflow_regime") or {}
    if v2.get("available"):
        pp_lat = (v2.get("pocket_pivot") or {}).get("latest")
        td_lat = (v2.get("td_sequential") or {}).get("latest_signal")
        reg = v2.get("regime") or {}
        if pp_lat and (n - 1 - int(pp_lat.get("idx", 0))) <= 20:
            _add("v2_orderflow_regime", "V2 오더플로우·국면 팩 (CVD·포켓피벗·와인스타인·TD9)", "v2_orderflow_regime", 58 + _recency_bonus(pp_lat["idx"], 20), pp_lat.get("date"), f"포켓 피벗 포착 (RVOL {pp_lat.get('rvol')}x · Stage {reg.get('weinstein_stage')})")
        elif td_lat and int(td_lat.get("dir", 0)) > 0 and (n - 1 - int(td_lat.get("idx", 0))) <= 20:
            _add("v2_orderflow_regime", "V2 오더플로우·국면 팩 (CVD·포켓피벗·와인스타인·TD9)", "v2_orderflow_regime", 55 + _recency_bonus(td_lat["idx"], 20), td_lat.get("date"), f"{td_lat.get('label')} · CVD {(v2.get('cvd') or {}).get('trend')}")
        elif reg.get("weinstein_stage") == 2 and (v2.get("cvd") or {}).get("trend") == "매수 우위":
            _add("v2_orderflow_regime", "V2 오더플로우·국면 팩 (CVD·포켓피벗·와인스타인·TD9)", "v2_orderflow_regime", 50, "", f"와인스타인 Stage 2 + CVD 매수 우위 (CHOP {reg.get('chop14')})")

    # Sort strongest & most recent bullish triggers first, deduplicating by chart_key
    triggers.sort(key=lambda x: x["score"], reverse=True)
    selected_keys: List[str] = []
    for tr in triggers:
        ck = tr["chart_key"]
        if ck not in selected_keys:
            selected_keys.append(ck)
        if len(selected_keys) >= max_charts:
            break

    # Safe fallback fill if stock is in deep downtrend with fewer than max_charts bullish triggers
    fallback_order = ["avwap_vrvp", "classic_pack", "compare_timemachine", "mtf_matrix"]
    fallback_used: List[str] = []
    for fk in fallback_order:
        if len(selected_keys) >= max_charts:
            break
        if fk not in selected_keys:
            selected_keys.append(fk)
            fallback_used.append(fk)

    return {
        "triggered_count": len(triggers),
        "triggered_engines": triggers[:8],
        "selected_chart_keys": selected_keys,
        "fallback_chart_keys": fallback_used,
    }


# Alias requested in spec
analyze_quant_lab = analyze_full_quant_suite


def serialize_quant_for_prompt(quant_suite: Dict[str, Any]) -> Dict[str, Any]:
    """Strip internal arrays and trim bulky raw tables so Gemini JSON prompts stay fast (<22K tokens)."""
    def _clean(obj: Any) -> Any:
        if isinstance(obj, dict):
            return {k: _clean(v) for k, v in obj.items() if not str(k).startswith("_")}
        if isinstance(obj, list):
            return [_clean(x) for x in obj]
        if isinstance(obj, (np.floating, np.integer)):
            return obj.item()
        if isinstance(obj, np.bool_):
            return bool(obj)
        return obj

    cleaned = _clean(quant_suite)
    # Trim oversized raw arrays that caused 43K-token 504 timeouts while keeping all key summary numbers
    bt = cleaned.get("backtest_18")
    if isinstance(bt, dict):
        bt.pop("long_results", None)
        bt.pop("short_results", None)
        if isinstance(bt.get("top_long"), list):
            bt["top_long"] = bt["top_long"][:4]
        if isinstance(bt.get("top_short"), list):
            bt["top_short"] = bt["top_short"][:4]
        if isinstance(bt.get("confluence_2plus"), list):
            bt["confluence_2plus"] = bt["confluence_2plus"][-3:]

    cons = cleaned.get("consensus_radar")
    if isinstance(cons, dict):
        cons.pop("items", None)
        if isinstance(cons.get("magnet_resistances"), list):
            cons["magnet_resistances"] = cons["magnet_resistances"][:3]
        if isinstance(cons.get("magnet_supports"), list):
            cons["magnet_supports"] = cons["magnet_supports"][:3]

    for k_sig in ("avwap", "lorentzian_ml", "cipher_qqe", "multi_divergence", "kernel_bands", "stockbee"):
        sec = cleaned.get(k_sig)
        if isinstance(sec, dict):
            for lk in ("recent_signals", "recent_divergences", "recent_breaks", "recent_events"):
                if isinstance(sec.get(lk), list) and len(sec[lk]) > 3:
                    sec[lk] = sec[lk][-3:]

    v3_c = cleaned.get("v3_ai_pack")
    if isinstance(v3_c, dict):
        for subk in ("supertrend_ai", "pivot_trendlines"):
            sub = v3_c.get(subk)
            if isinstance(sub, dict):
                for lk in ("recent_signals", "recent_breaks"):
                    if isinstance(sub.get(lk), list) and len(sub[lk]) > 2:
                        sub[lk] = sub[lk][-2:]

    v2_c = cleaned.get("v2_orderflow_regime")
    if isinstance(v2_c, dict):
        pp_c = v2_c.get("pocket_pivot")
        if isinstance(pp_c, dict) and isinstance(pp_c.get("recent"), list) and len(pp_c["recent"]) > 2:
            pp_c["recent"] = pp_c["recent"][-2:]
        cvd_c = v2_c.get("cvd")
        if isinstance(cvd_c, dict) and isinstance(cvd_c.get("recent_absorptions"), list) and len(cvd_c["recent_absorptions"]) > 2:
            cvd_c["recent_absorptions"] = cvd_c["recent_absorptions"][-2:]

    return cleaned
