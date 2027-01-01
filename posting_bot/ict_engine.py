"""DAJAVATA 8-Zone ICT / SMC Smart Money & Momentum Technical Engine.

Faithfully mirrors calculateICTConcepts() and selectDisplayICTZones() from
dajavata/dist/chart_scanner.js across 2-year (~500 bar) daily OHLCV data:
  1. Bullish OB (#f59e0b) & Bearish OB (#3b82f6) with true SMC mitigation
  2. Bullish FVG (#10b981) & Bearish FVG (#ef4444)
  3. Bullish IFVG (#06b6d4) & Bearish IFVG (#ec4899) (Inversion FVG)
  4. Bullish BPR (#a855f7) & Bearish BPR (#9333ea) (Balanced Price Range)
  5. Swing High / Low Support & Resistance
  6. MA(5/20/60/120/240), Bollinger Bands(20, 2), Wilder RSI(14), RSI MA(9), Golden/Dead Crosses
"""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd

# Exact DAJAVATA 8-zone color palette
ICT_COLORS: Dict[str, str] = {
    "Bullish OB": "#f59e0b",    # Amber / Orange
    "Bearish OB": "#3b82f6",    # Blue
    "Bullish FVG": "#10b981",   # Emerald
    "Bearish FVG": "#ef4444",   # Red
    "Bullish IFVG": "#06b6d4",  # Cyan
    "Bearish IFVG": "#ec4899",  # Pink
    "Bullish BPR": "#a855f7",   # Purple
    "Bearish BPR": "#a855f7",   # Purple
}

ICT_SHORT_LABELS: Dict[str, str] = {
    "Bullish OB": "Bull OB",
    "Bearish OB": "Bear OB",
    "Bullish FVG": "Bull FVG",
    "Bearish FVG": "Bear FVG",
    "Bullish IFVG": "Bull IFVG",
    "Bearish IFVG": "Bear IFVG",
    "Bullish BPR": "Bull BPR",
    "Bearish BPR": "Bear BPR",
}

ALL_ICT_TYPES: List[str] = [
    "Bullish OB",
    "Bearish OB",
    "Bullish FVG",
    "Bearish FVG",
    "Bullish IFVG",
    "Bearish IFVG",
    "Bullish BPR",
    "Bearish BPR",
]


def compute_bollinger_and_rsi(df: pd.DataFrame) -> pd.DataFrame:
    """Return copy of df enriched with MA5/20/60/120/240, BB(20,2), Wilder RSI(14), and RSI MA(9)."""
    out = df.copy()
    close = out["Close"].astype(float)

    for w in (5, 20, 60, 120, 240):
        out[f"MA{w}"] = close.rolling(w).mean()

    # Bollinger Bands (20, 2)
    bb_mid = close.rolling(20).mean()
    bb_std = close.rolling(20).std(ddof=0)
    out["BB_MID"] = bb_mid
    out["BB_UPPER"] = bb_mid + 2.0 * bb_std
    out["BB_LOWER"] = bb_mid - 2.0 * bb_std

    # Wilder RSI(14)
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)

    period = 14
    avg_gain = pd.Series(np.nan, index=out.index, dtype=float)
    avg_loss = pd.Series(np.nan, index=out.index, dtype=float)

    if len(out) > period:
        first_g = gain.iloc[1 : period + 1].mean()
        first_l = loss.iloc[1 : period + 1].mean()
        avg_gain.iloc[period] = first_g
        avg_loss.iloc[period] = first_l
        for i in range(period + 1, len(out)):
            avg_gain.iloc[i] = (avg_gain.iloc[i - 1] * (period - 1) + gain.iloc[i]) / period
            avg_loss.iloc[i] = (avg_loss.iloc[i - 1] * (period - 1) + loss.iloc[i]) / period

    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    rsi = rsi.where(avg_loss != 0.0, pd.Series(np.where(avg_gain > 0.0, 100.0, 50.0), index=out.index))
    rsi.iloc[:period] = np.nan

    out["RSI14"] = rsi
    out["RSI_MA9"] = rsi.rolling(9).mean()
    return out


def calculate_ict_zones(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """Detect all 8 ICT/SMC zone types (OB, FVG, IFVG, BPR) with true SMC mitigation."""
    n = len(df)
    if n < 5:
        return []

    opens = df["Open"].astype(float).to_numpy()
    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    closes = df["Close"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]

    zones: List[Dict[str, Any]] = []

    for i in range(2, n):
        h1, l1 = highs[i - 2], lows[i - 2]
        h3, l3 = highs[i], lows[i]

        # Bullish FVG + Bullish OB
        if h1 < l3:
            zones.append(
                {
                    "type": "Bullish FVG",
                    "top": float(l3),
                    "bottom": float(h1),
                    "date": dates[i - 1],
                    "start_idx": i - 1,
                    "origin_idx": i,
                    "active": True,
                }
            )
            for j in range(i - 2, max(-1, i - 11), -1):
                if closes[j] < opens[j]:
                    zones.append(
                        {
                            "type": "Bullish OB",
                            "top": float(highs[j]),
                            "bottom": float(lows[j]),
                            "date": dates[j],
                            "start_idx": j,
                            "origin_idx": i,
                            "active": True,
                        }
                    )
                    break

        # Bearish FVG + Bearish OB
        elif l1 > h3:
            zones.append(
                {
                    "type": "Bearish FVG",
                    "top": float(l1),
                    "bottom": float(h3),
                    "date": dates[i - 1],
                    "start_idx": i - 1,
                    "origin_idx": i,
                    "active": True,
                }
            )
            for j in range(i - 2, max(-1, i - 11), -1):
                if closes[j] > opens[j]:
                    zones.append(
                        {
                            "type": "Bearish OB",
                            "top": float(highs[j]),
                            "bottom": float(lows[j]),
                            "date": dates[j],
                            "start_idx": j,
                            "origin_idx": i,
                            "active": True,
                        }
                    )
                    break

    # True SMC Mitigation + Inversion FVG (IFVG) spawning (mirrors chart_scanner.js lines 860-916)
    new_ifvgs: List[Dict[str, Any]] = []
    for z in zones:
        start = z["origin_idx"]
        ztype = z["type"]
        if ztype == "Bullish FVG":
            for k in range(start + 1, n):
                if closes[k] < z["bottom"]:
                    z["active"] = False
                    # Spawn Bearish IFVG (support flipped to resistance), mitigated if later close > top
                    ifvg_active = True
                    for m in range(k + 1, n):
                        if closes[m] > z["top"]:
                            ifvg_active = False
                            break
                    new_ifvgs.append(
                        {
                            "type": "Bearish IFVG",
                            "top": z["top"],
                            "bottom": z["bottom"],
                            "date": dates[k],
                            "start_idx": k,
                            "origin_idx": k,
                            "active": ifvg_active,
                        }
                    )
                    break
        elif ztype == "Bearish FVG":
            for k in range(start + 1, n):
                if closes[k] > z["top"]:
                    z["active"] = False
                    # Spawn Bullish IFVG (resistance flipped to support), mitigated if later close < bottom
                    ifvg_active = True
                    for m in range(k + 1, n):
                        if closes[m] < z["bottom"]:
                            ifvg_active = False
                            break
                    new_ifvgs.append(
                        {
                            "type": "Bullish IFVG",
                            "top": z["top"],
                            "bottom": z["bottom"],
                            "date": dates[k],
                            "start_idx": k,
                            "origin_idx": k,
                            "active": ifvg_active,
                        }
                    )
                    break
        elif ztype == "Bullish OB":
            for k in range(start + 1, n):
                if closes[k] < z["bottom"]:
                    z["active"] = False
                    break
        elif ztype == "Bearish OB":
            for k in range(start + 1, n):
                if closes[k] > z["top"]:
                    z["active"] = False
                    break

    zones.extend(new_ifvgs)

    # BPR (Balanced Price Range): overlapping Bullish + Bearish FVG within 120 bars
    bull_fvgs = [z for z in zones if z["type"] == "Bullish FVG"]
    bear_fvgs = [z for z in zones if z["type"] == "Bearish FVG"]
    for bf in bull_fvgs:
        for brf in bear_fvgs:
            if abs(bf["origin_idx"] - brf["origin_idx"]) > 120:
                continue
            ov_top = min(bf["top"], brf["top"])
            ov_bot = max(bf["bottom"], brf["bottom"])
            if ov_top > ov_bot:
                bf_idx = bf["origin_idx"]
                brf_idx = brf["origin_idx"]
                newer_idx = max(bf_idx, brf_idx)
                zones.append(
                    {
                        "type": "Bearish BPR" if bf_idx < brf_idx else "Bullish BPR",
                        "top": ov_top,
                        "bottom": ov_bot,
                        "date": dates[newer_idx],
                        "start_idx": newer_idx,
                        "origin_idx": newer_idx,
                        "active": True,
                    }
                )

    return zones


def _zones_overlap_or_close(a: Dict[str, Any], b: Dict[str, Any], mid_tol: float = 0.015, overlap_tol: float = 0.70) -> bool:
    """Return True if two zones (even of different types) represent virtually the same price band."""
    mid_a = 0.5 * (a["top"] + a["bottom"])
    mid_b = 0.5 * (b["top"] + b["bottom"])
    denom = max(mid_a, mid_b, 1.0)
    if abs(mid_a - mid_b) / denom <= mid_tol:
        return True
    ov = max(0.0, min(a["top"], b["top"]) - max(a["bottom"], b["bottom"]))
    min_h = min(max(a["top"] - a["bottom"], 1e-6), max(b["top"] - b["bottom"], 1e-6))
    return (ov / min_h) >= overlap_tol


def select_display_ict_zones(
    zones: List[Dict[str, Any]],
    cur_price: float,
    max_total: int = 8,
    proximity_pct: float = 0.35,
) -> List[Dict[str, Any]]:
    """Fair quota across all 8 ICT/SMC types + cross-type price-band deduplication (1.5% / 70% overlap)."""
    quota_by_type: Dict[str, int] = {
        "Bullish OB": 2,
        "Bearish OB": 2,
        "Bullish FVG": 1,
        "Bearish FVG": 1,
        "Bullish IFVG": 1,
        "Bearish IFVG": 1,
        "Bullish BPR": 1,
        "Bearish BPR": 1,
    }
    type_priority: Dict[str, int] = {
        "Bullish OB": 4,
        "Bearish OB": 4,
        "Bullish FVG": 3,
        "Bearish FVG": 3,
        "Bullish IFVG": 2,
        "Bearish IFVG": 2,
        "Bullish BPR": 1,
        "Bearish BPR": 1,
    }

    by_type: Dict[str, List[Dict[str, Any]]] = {t: [] for t in ALL_ICT_TYPES}
    for z in zones:
        if z.get("active") and z.get("type") in by_type:
            by_type[z["type"]].append(z)

    # First pass: per-type selection (priority order: OB -> FVG -> IFVG -> BPR)
    # Cross-type dedup ensures overlapping zones at the same price band keep 1 clean representative
    selected: List[Dict[str, Any]] = []
    for ztype in ALL_ICT_TYPES:
        zlist = by_type[ztype]
        if not zlist:
            continue

        def sort_key(z: Dict[str, Any]) -> Tuple[int, int]:
            mid = 0.5 * (z["top"] + z["bottom"])
            near = 1 if (cur_price > 0 and abs(mid - cur_price) / cur_price <= proximity_pct) else 0
            return (near, z["start_idx"])

        zlist.sort(key=sort_key, reverse=True)

        limit = quota_by_type.get(ztype, 1)
        taken = 0
        for cand in zlist:
            if taken >= limit or len(selected) >= max_total:
                break
            if any(_zones_overlap_or_close(cand, ex) for ex in selected):
                continue
            selected.append(cand)
            taken += 1

    selected.sort(
        key=lambda z: (
            1 if (cur_price > 0 and abs(0.5 * (z["top"] + z["bottom"]) - cur_price) / cur_price <= proximity_pct) else 0,
            type_priority.get(z["type"], 0),
            z["start_idx"],
        ),
        reverse=True,
    )
    return selected[:max_total]


def _round_px(val: float) -> float:
    """[v243 Z29] Adaptive price precision: exact int for >=1000 KRW, fractional for US/sub-1000 crypto."""
    f = float(val)
    af = abs(f)
    if af >= 1000.0:
        return int(round(f))
    if af >= 100.0:
        return round(f, 2)
    if af >= 1.0:
        return round(f, 3)
    return round(f, 6)


def find_swing_support_resistance(
    df: pd.DataFrame,
    cur_price: float,
    left: int = 8,
    right: int = 5,
) -> Dict[str, List[Dict[str, Any]]]:
    """Identify key swing-low support and swing-high resistance levels near current price."""
    highs = df["High"].astype(float).to_numpy()
    lows = df["Low"].astype(float).to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    n = len(df)
    if n < left + right + 2:
        left, right = 3, 2

    swing_highs: List[Dict[str, Any]] = []
    swing_lows: List[Dict[str, Any]] = []

    for i in range(left, n - right):
        win_h = highs[i - left : i + right + 1]
        win_l = lows[i - left : i + right + 1]
        if highs[i] == win_h.max():
            swing_highs.append({"price": _round_px(highs[i]), "date": dates[i], "idx": i})
        if lows[i] == win_l.min():
            swing_lows.append({"price": _round_px(lows[i]), "date": dates[i], "idx": i})

    resistances: List[Dict[str, Any]] = []
    for sh in sorted(
        [x for x in swing_highs if x["price"] > cur_price],
        key=lambda x: x["price"] - cur_price,
    ):
        if not any(abs(sh["price"] - r["price"]) / max(r["price"], 1e-9) < 0.02 for r in resistances):
            resistances.append({"price": sh["price"], "date": sh["date"]})
        if len(resistances) >= 2:
            break

    supports: List[Dict[str, Any]] = []
    for sl in sorted(
        [x for x in swing_lows if x["price"] < cur_price],
        key=lambda x: cur_price - x["price"],
    ):
        if not any(abs(sl["price"] - s["price"]) / max(s["price"], 1e-9) < 0.02 for s in supports):
            supports.append({"price": sl["price"], "date": sl["date"]})
        if len(supports) >= 2:
            break

    return {"supports": supports, "resistances": resistances}


def detect_rsi_crosses(df_enriched: pd.DataFrame, lookback: int = 250) -> List[Dict[str, Any]]:
    """Detect Wilder RSI(14) vs RSI MA(9) golden/dead crosses in the recent window."""
    sub = df_enriched.tail(lookback)
    rsi = sub["RSI14"].to_numpy()
    rma = sub["RSI_MA9"].to_numpy()
    dates = [d.strftime("%Y-%m-%d") for d in sub.index]

    crosses: List[Dict[str, Any]] = []
    for i in range(1, len(sub)):
        if np.isnan(rsi[i - 1]) or np.isnan(rma[i - 1]) or np.isnan(rsi[i]) or np.isnan(rma[i]):
            continue
        prev_diff = rsi[i - 1] - rma[i - 1]
        curr_diff = rsi[i] - rma[i]
        if prev_diff <= 0 and curr_diff > 0:
            crosses.append(
                {
                    "type": "golden_cross",
                    "label": "RSI 골든크로스",
                    "date": dates[i],
                    "bar_pos": i,
                    "rsi": round(float(rsi[i]), 2),
                }
            )
        elif prev_diff >= 0 and curr_diff < 0:
            crosses.append(
                {
                    "type": "dead_cross",
                    "label": "RSI 데드크로스",
                    "date": dates[i],
                    "bar_pos": i,
                    "rsi": round(float(rsi[i]), 2),
                }
            )
    return crosses


def analyze_ict_and_momentum(
    df: pd.DataFrame,
    ict_bars: int = 500,
    momentum_bars: int = 250,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Run full 2-year 8-zone ICT/SMC + 1-year Bollinger/Wilder RSI analysis."""
    enriched = compute_bollinger_and_rsi(df)
    cur_price = float(enriched["Close"].iloc[-1])

    all_zones = calculate_ict_zones(enriched)
    display_zones = select_display_ict_zones(all_zones, cur_price=cur_price, max_total=8)
    sr = find_swing_support_resistance(enriched.tail(ict_bars), cur_price=cur_price)
    crosses = detect_rsi_crosses(enriched, lookback=momentum_bars)

    def _fmt_zone(z: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "type": z["type"],
            "bottom": _round_px(z["bottom"]),
            "top": _round_px(z["top"]),
            "date": z["date"],
            "start_idx": z["start_idx"],
        }

    key_map = {
        "Bullish OB": "bullish_ob",
        "Bearish OB": "bearish_ob",
        "Bullish FVG": "bullish_fvg",
        "Bearish FVG": "bearish_fvg",
        "Bullish IFVG": "bullish_ifvg",
        "Bearish IFVG": "bearish_ifvg",
        "Bullish BPR": "bullish_bpr",
        "Bearish BPR": "bearish_bpr",
    }
    zones_by_type: Dict[str, List[Dict[str, Any]]] = {v: [] for v in key_map.values()}
    for z in display_zones:
        zones_by_type[key_map[z["type"]]].append(_fmt_zone(z))

    bb_up = enriched["BB_UPPER"].iloc[-1]
    bb_mid = enriched["BB_MID"].iloc[-1]
    bb_lo = enriched["BB_LOWER"].iloc[-1]
    bb_pct_b = None
    bb_bw = None
    if pd.notna(bb_up) and pd.notna(bb_lo) and (bb_up - bb_lo) > 0:
        bb_pct_b = round(float((cur_price - bb_lo) / (bb_up - bb_lo) * 100.0), 1)
        bb_bw = round(float((bb_up - bb_lo) / bb_mid * 100.0), 2) if bb_mid else None

    rsi_now = round(float(enriched["RSI14"].iloc[-1]), 2) if pd.notna(enriched["RSI14"].iloc[-1]) else None
    rsi_ma_now = round(float(enriched["RSI_MA9"].iloc[-1]), 2) if pd.notna(enriched["RSI_MA9"].iloc[-1]) else None

    if rsi_now is None:
        rsi_zone = "산출 불가"
    elif rsi_now >= 70:
        rsi_zone = "과매수 구간 (70 이상)"
    elif rsi_now <= 30:
        rsi_zone = "과매도 구간 (30 이하)"
    elif rsi_now >= 50:
        rsi_zone = "중립 상단 / 모멘텀 우위 (50~70)"
    else:
        rsi_zone = "중립 하단 / 모멘텀 약세 (30~50)"

    summary: Dict[str, Any] = {
        "latest_close": _round_px(cur_price),
        "display_zones": display_zones,
        "ict_zones": zones_by_type,
        "active_counts": {
            k: sum(1 for z in all_zones if z["active"] and z["type"] == label)
            for label, k in key_map.items()
        },
        "swing_sr": sr,
        "bollinger": {
            "upper": _round_px(float(bb_up)) if pd.notna(bb_up) else None,
            "middle": _round_px(float(bb_mid)) if pd.notna(bb_mid) else None,
            "lower": _round_px(float(bb_lo)) if pd.notna(bb_lo) else None,
            "percent_b": bb_pct_b,
            "bandwidth_pct": bb_bw,
        },
        "rsi": {
            "rsi14": rsi_now,
            "rsi_ma9": rsi_ma_now,
            "state": rsi_zone,
            "recent_crosses": crosses[-5:],
            "latest_cross": crosses[-1] if crosses else None,
        },
    }
    return enriched, summary
