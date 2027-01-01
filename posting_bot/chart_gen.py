"""3-Chart DAJAVATA Dark-Theme WebP Generator (2-Year Trend / 2-Year 8-Zone ICT·SMC / 1-Year Momentum).

Generates 3 lightweight WebP charts per post (never base64):
  1. *_1_trend.webp    : 2-year (~500 bars) Daily candles + MA(5/20/60/120/240) + Volume (with unit)
  2. *_2_ict_smc.webp  : 2-year (~500 bars) DAJAVATA 8-Zone ICT · SMC (OB, FVG, IFVG, BPR + Swing S&R)
  3. *_3_momentum.webp : 1-year (~250 bars) Bollinger Bands(20, 2) + Wilder RSI(14) & RSI MA(9) + Cross markers
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import matplotlib
matplotlib.use("Agg")

import matplotlib.font_manager as fm
import matplotlib.patches as patches
import matplotlib.pyplot as plt
from matplotlib.ticker import FuncFormatter
import mplfinance as mpf
import pandas as pd
from PIL import Image

import chart_quant_gen
import ict_engine
import quant_engine


def _select_korean_font() -> Optional[str]:
    preferred = ["Malgun Gothic", "NanumGothic", "AppleGothic", "DejaVu Sans"]
    available = {f.name for f in fm.fontManager.ttflist}
    for name in preferred:
        if name in available:
            return name
    return None


def _make_dajavata_style(font_name: Optional[str]):
    if font_name:
        plt.rcParams["font.family"] = font_name
    plt.rcParams["axes.unicode_minus"] = False

    mc = mpf.make_marketcolors(
        up="#ef4444",
        down="#3b82f6",
        edge={"up": "#ef4444", "down": "#3b82f6"},
        wick={"up": "#f87171", "down": "#60a5fa"},
        volume={"up": "#ef444488", "down": "#3b82f688"},
        ohlc="inherit",
    )
    rc = {
        "axes.labelcolor": "#94a3b8",
        "xtick.color": "#94a3b8",
        "ytick.color": "#94a3b8",
        "text.color": "#e2e8f0",
        "axes.edgecolor": "#253047",
    }
    if font_name:
        rc["font.family"] = font_name

    return mpf.make_mpf_style(
        base_mpf_style="nightclouds",
        marketcolors=mc,
        facecolor="#0f141e",
        figcolor="#0b0f17",
        gridcolor="#1e293b",
        gridstyle="--",
        gridaxis="both",
        rc=rc,
    )


def _save_fig_webp(fig: plt.Figure, output_path: Path, dpi: int = 132, quality: int = 86) -> Path:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=dpi, facecolor=fig.get_facecolor())
    plt.close(fig)
    buf.seek(0)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(buf) as img:
        img.convert("RGB").save(output_path, format="WEBP", quality=quality, method=6)
    return output_path


def _infer_asset_type(stock_code: str) -> str:
    c = str(stock_code or "").strip().upper()
    if c.startswith("KRW-"):
        return "crypto_krw"
    if c and not c[0].isdigit() and all(ch.isalnum() or ch in ".-" for ch in c):
        return "us"
    return "krx"


def _fmt_px(val: Any, stock_code: str = "", include_unit: bool = True) -> str:
    """[v243 Z29] Multi-asset adaptive price formatter (KRX / US $ / sub-1,000 KRW crypto)."""
    import quant_engine
    return quant_engine.fmt_asset_price(val, asset_type=_infer_asset_type(stock_code), include_unit=include_unit)


def _format_price_axis(ax, stock_code: str = "") -> None:
    atype = _infer_asset_type(stock_code)
    ax.set_ylabel("가격 ($)" if atype == "us" else "가격 (원)", fontsize=9.5)
    y0, y1 = ax.get_ylim()
    top = max(abs(y0), abs(y1))
    if top < 1.0:
        ax.yaxis.set_major_formatter(FuncFormatter(lambda x, _pos: f"{x:,.4f}"))
    elif top < 100.0:
        ax.yaxis.set_major_formatter(FuncFormatter(lambda x, _pos: f"{x:,.2f}"))
    elif top < 1000.0:
        ax.yaxis.set_major_formatter(FuncFormatter(lambda x, _pos: f"{x:,.1f}"))
    else:
        ax.yaxis.set_major_formatter(FuncFormatter(lambda x, _pos: f"{x:,.0f}"))


def _resolve_label_collisions(
    items: List[Tuple[float, str, str, float]],
    y_lo: float,
    y_hi: float,
    min_gap_ratio: float = 0.056,
) -> List[Tuple[float, str, str, float]]:
    """Two-pass upward + downward relaxation so right-edge labels never collide or overflow."""
    if not items:
        return []
    sorted_items = sorted(items, key=lambda x: x[0])
    min_gap = (y_hi - y_lo) * min_gap_ratio
    pad = min_gap * 0.45

    ys = [max(y_lo + pad, min(y_hi - pad, it[0])) for it in sorted_items]

    # Pass 1: push upward
    for i in range(1, len(ys)):
        if ys[i] - ys[i - 1] < min_gap:
            ys[i] = ys[i - 1] + min_gap

    # Pass 2: clamp top and push downward if needed
    if ys[-1] > y_hi - pad:
        ys[-1] = y_hi - pad
        for i in range(len(ys) - 2, -1, -1):
            if ys[i + 1] - ys[i] < min_gap:
                ys[i] = ys[i + 1] - min_gap

    # Clamp bottom safely
    ys = [max(y_lo + pad * 0.5, min(y_hi - pad * 0.5, y)) for y in ys]
    return [(ys[i], sorted_items[i][1], sorted_items[i][2], sorted_items[i][3]) for i in range(len(ys))]


# ----------------------------------------------------------------------
# Chart 1: 2-Year Trend / Moving Averages (5/20/60/120/240) / Volume
# ----------------------------------------------------------------------
def generate_trend_chart(
    enriched_df: pd.DataFrame,
    stock_name: str,
    stock_code: str,
    ref_date_str: str,
    output_path: Path,
    bars: int = 500,
    quant_summary: Optional[Dict[str, Any]] = None,
) -> Path:
    plot_df = enriched_df.tail(bars)
    n_plot = len(plot_df)
    font_name = _select_korean_font()
    style = _make_dajavata_style(font_name)

    ma_specs = [
        ("MA5", "#f59e0b", "MA5"),
        ("MA20", "#10b981", "MA20"),
        ("MA60", "#a855f7", "MA60"),
        ("MA120", "#94a3b8", "MA120"),
        ("MA240", "#06b6d4", "MA240 (1년선)"),
    ]
    addplots = []
    legend_labels = []
    for col, color, label in ma_specs:
        if col in plot_df.columns and plot_df[col].notna().any():
            lw = 1.25 if col in ("MA20", "MA60", "MA240") else 0.95
            addplots.append(mpf.make_addplot(plot_df[col], color=color, width=lw, panel=0))
            legend_labels.append((label, color))

    plot_kwargs: Dict[str, Any] = {
        "type": "candle",
        "style": style,
        "volume": True,
        "figsize": (13.2, 6.6),
        "panel_ratios": (3.4, 1.0),
        "datetime_format": "%y.%m.%d" if n_plot < 25 else "%y.%m",
        "xrotation": 15,
        "update_width_config": {"candle_linewidth": 0.55, "candle_width": 0.62, "volume_width": 0.7},
        "tight_layout": False,
        "returnfig": True,
    }
    if addplots:
        plot_kwargs["addplot"] = addplots

    _mpf_res = mpf.plot(
        plot_df[["Open", "High", "Low", "Close", "Volume"]],
        **plot_kwargs,
    )
    assert _mpf_res is not None
    fig, axes = _mpf_res
    assert fig is not None

    ax_price = axes[0]
    ax_vol = axes[2] if len(axes) > 2 else None
    latest_close = float(plot_df["Close"].iloc[-1])

    if n_plot < 20:
        x_pad = max(2.0, n_plot * 0.4)
        ax_price.set_xlim(-x_pad, n_plot - 1 + x_pad)
        if ax_vol is not None:
            ax_vol.set_xlim(-x_pad, n_plot - 1 + x_pad)
    if n_plot <= 5:
        p_lo = float(plot_df["Low"].min())
        p_hi = float(plot_df["High"].max())
        span = max(p_hi - p_lo, p_hi * 0.08, max(p_hi * 1e-4, 1e-6))
        ax_price.set_ylim(max(0.0, p_lo - span * 0.14), p_hi + span * 0.24)
        tick_ax = ax_vol if ax_vol is not None else ax_price
        tick_ax.set_xticks(list(range(n_plot)))
        tick_ax.set_xticklabels([d.strftime("%y.%m.%d") for d in plot_df.index], rotation=15, ha="right")

    # Optional overlays from Chart Quant Lab: VCP pivot & Foreign/Inst Accumulation Avg Price
    if quant_summary and n_plot >= 20:
        vcp = quant_summary.get("vcp") or {}
        if vcp.get("available") and vcp.get("pivot_price"):
            pv = float(vcp["pivot_price"])
            ax_price.axhline(pv, color="#fbbf24", linestyle="--", linewidth=1.1, alpha=0.82, zorder=4)
            ax_price.text(
                n_plot - 1,
                pv,
                f" VCP 피벗 {_fmt_px(pv, stock_code, include_unit=False)} (Stage2 {vcp.get('stage2_score')})",
                color="#fde68a",
                fontsize=7.6,
                va="bottom",
                ha="right",
                bbox=dict(boxstyle="round,pad=0.16", facecolor="#0b0f17", edgecolor="#fbbf24", alpha=0.85, lw=0.6),
                zorder=6,
            )
        accum = quant_summary.get("inst_accumulation") or {}
        if accum.get("available") and accum.get("combined_avg_price"):
            avg_p = float(accum["combined_avg_price"])
            ax_price.axhline(avg_p, color="#22d3ee", linestyle="-.", linewidth=1.15, alpha=0.85, zorder=4)
            ax_price.text(
                0.015,
                0.06,
                f"[매집대] {accum.get('mode')}: 추정 평단/POC {_fmt_px(avg_p, stock_code)} (현재가 대비 {accum.get('vs_avg_pct'):+.1f}%)",
                transform=ax_price.transAxes,
                color="#67e8f9",
                fontsize=8.0,
                va="bottom",
                ha="left",
                bbox=dict(boxstyle="round,pad=0.25", facecolor="#0b0f17", edgecolor="#0891b2", alpha=0.88, lw=0.7),
                zorder=6,
            )

    if n_plot >= 240:
        trend_title_prefix = "2년 추세 · 이동평균선(5~240) · VCP · 외인/기관 매집대"
    elif n_plot >= 5:
        trend_title_prefix = f"상장 이후 ({n_plot}거래일) 주가 추세 · 이동평균선 & 거래량"
    else:
        trend_title_prefix = f"신규 상장 초기 ({n_plot}거래일) 주가 · 거래량 차트"

    fig.suptitle(
        f"{stock_name} ({stock_code}) {trend_title_prefix}  |  종가 {_fmt_px(latest_close, stock_code)} ({ref_date_str})",
        color="#f8fafc",
        fontsize=12.3,
        fontweight="bold",
        y=0.965,
    )

    if legend_labels:
        handles = [plt.Line2D([0], [0], color=c, lw=1.6, label=l) for l, c in legend_labels]
        leg = ax_price.legend(
            handles=handles,
            loc="upper left",
            ncol=len(handles),
            frameon=True,
            facecolor="#0b0f17",
            edgecolor="#253047",
            fontsize=8.2,
        )
        for txt in leg.get_texts():
            txt.set_color("#cbd5e1")
    else:
        ax_price.text(
            0.02,
            0.93,
            f"신규 상장 초기 ({n_plot}거래일) — 이동평균선(MA5~240)은 5거래일 이상 축적 시 순차 표출",
            transform=ax_price.transAxes,
            color="#cbd5e1",
            fontsize=8.5,
            va="top",
            ha="left",
            bbox=dict(boxstyle="round,pad=0.35", facecolor="#0b0f17", edgecolor="#334155", alpha=0.9),
            zorder=6,
        )

    _format_price_axis(ax_price, stock_code)

    if ax_vol is not None:
        max_vol = float(plot_df["Volume"].max()) if len(plot_df) else 0.0
        if max_vol >= 1_000_000:
            ax_vol.set_ylabel("거래량 (백만주)", fontsize=9)
            ax_vol.yaxis.set_major_formatter(
                FuncFormatter(lambda v, _pos: f"{v / 1e6:,.1f}" if v < 1e7 else f"{v / 1e6:,.0f}")
            )
        elif max_vol >= 10_000:
            ax_vol.set_ylabel("거래량 (만주)", fontsize=9)
            ax_vol.yaxis.set_major_formatter(
                FuncFormatter(lambda v, _pos: f"{v / 1e4:,.1f}" if v < 1e5 else f"{v / 1e4:,.0f}")
            )
        else:
            ax_vol.set_ylabel("거래량 (주)", fontsize=9)
            ax_vol.yaxis.set_major_formatter(FuncFormatter(lambda v, _pos: f"{v:,.0f}"))

    fig.text(
        0.928,
        0.022,
        "DAJAVATA",
        ha="right",
        va="bottom",
        fontsize=10.5,
        fontweight="bold",
        color="#94a3b8",
        alpha=0.32,
    )

    fig.subplots_adjust(left=0.09, right=0.93, top=0.90, bottom=0.12, hspace=0.06)
    return _save_fig_webp(fig, output_path)


# ----------------------------------------------------------------------
# Chart 2: 2-Year DAJAVATA 8-Zone ICT · SMC Smart Money Chart
# ----------------------------------------------------------------------
def generate_ict_smc_chart(
    enriched_df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    stock_name: str,
    stock_code: str,
    ref_date_str: str,
    output_path: Path,
    bars: int = 500,
    quant_summary: Optional[Dict[str, Any]] = None,
) -> Path:
    total_len = len(enriched_df)
    start_offset = max(0, total_len - bars)
    plot_df = enriched_df.iloc[start_offset:]
    n_plot = len(plot_df)

    font_name = _select_korean_font()
    style = _make_dajavata_style(font_name)

    _mpf_res = mpf.plot(
        plot_df[["Open", "High", "Low", "Close", "Volume"]],
        type="candle",
        style=style,
        volume=False,
        figsize=(13.2, 6.6),
        datetime_format="%y.%m.%d" if n_plot < 25 else "%y.%m",
        xrotation=15,
        update_width_config={"candle_linewidth": 0.55, "candle_width": 0.62},
        tight_layout=False,
        returnfig=True,
    )
    assert _mpf_res is not None
    fig, axes = _mpf_res
    assert fig is not None
    ax = axes[0]
    latest_close = float(plot_df["Close"].iloc[-1])

    # Generous right X margin so all 8-zone & Swing S&R badges fit 100% inside chart frame
    if n_plot < 20:
        x_left_pad = max(2.0, n_plot * 0.35)
        x_right_pad = max(4.0, n_plot * 0.65)
        ax.set_xlim(-x_left_pad, n_plot - 1 + x_right_pad)
        label_x = n_plot - 0.25 + max(0.8, x_right_pad * 0.20)
    else:
        x_right_pad = max(95, int(n_plot * 0.24))
        ax.set_xlim(-3, n_plot - 1 + x_right_pad)
        label_x = n_plot + 6.0

    p_min = float(plot_df["Low"].min())
    p_max = float(plot_df["High"].max())
    if p_max <= p_min:
        pad_p = max(p_max * 0.08, max(p_max * 1e-4, 1e-6))
        y_lo, y_hi = max(0.0, p_min - pad_p), p_max + pad_p
    else:
        y_lo, y_hi = p_min * 0.95, p_max * 1.05

    display_zones: List[Dict[str, Any]] = ict_summary.get("display_zones") or []
    for z in display_zones:
        if z["bottom"] >= p_min * 0.70 and z["top"] <= p_max * 1.30:
            y_lo = min(y_lo, z["bottom"] * 0.97)
            y_hi = max(y_hi, z["top"] * 1.03)
    ax.set_ylim(y_lo, y_hi)

    label_candidates: List[Tuple[float, str, str, float]] = []
    sr = ict_summary.get("swing_sr") or {}
    for sup in sr.get("supports", [])[:2]:
        pr = sup["price"]
        if y_lo <= pr <= y_hi:
            ax.axhline(pr, color="#10b981", linestyle=":", linewidth=0.9, alpha=0.45, zorder=1)
            label_candidates.append((float(pr), f"Swing 지지 {_fmt_px(pr, stock_code, include_unit=False)}", "#34d399", 7.1))
    for res in sr.get("resistances", [])[:2]:
        pr = res["price"]
        if y_lo <= pr <= y_hi:
            ax.axhline(pr, color="#ef4444", linestyle=":", linewidth=0.9, alpha=0.45, zorder=1)
            label_candidates.append((float(pr), f"Swing 저항 {_fmt_px(pr, stock_code, include_unit=False)}", "#f87171", 7.1))

    if not display_zones and not label_candidates:
        # Short-history / newly listed stock: mark period High / Close / Low reference lines
        ax.axhline(p_max, color="#ef4444", linestyle=":", linewidth=0.95, alpha=0.55, zorder=1)
        ax.axhline(p_min, color="#10b981", linestyle=":", linewidth=0.95, alpha=0.55, zorder=1)
        label_candidates.append((p_max, f"상장 고가 {_fmt_px(p_max, stock_code, include_unit=False)}", "#f87171", 7.4))
        label_candidates.append((p_min, f"상장 저가 {_fmt_px(p_min, stock_code, include_unit=False)}", "#34d399", 7.4))
        if abs(p_max - latest_close) > 1e-9 and abs(p_min - latest_close) > 1e-9:
            ax.axhline(latest_close, color="#f59e0b", linestyle="--", linewidth=0.9, alpha=0.55, zorder=1)
            label_candidates.append((float(latest_close), f"최근 종가 {_fmt_px(latest_close, stock_code, include_unit=False)}", "#fbbf24", 7.4))
        if n_plot <= 5:
            span = max(p_max - p_min, p_max * 0.08, max(p_max * 1e-4, 1e-6))
            y_lo = max(0.0, p_min - span * 0.24)
            y_hi = p_max + span * 0.24
            ax.set_ylim(y_lo, y_hi)
            ax.set_xticks(list(range(n_plot)))
            ax.set_xticklabels([d.strftime("%y.%m.%d") for d in plot_df.index], rotation=15, ha="right")
        ax.text(
            0.02,
            0.04,
            f"신규 상장 초기 ({n_plot}거래일) — ICT·SMC 오더블록/FVG 구조 형성 초기 단계 (기간 고·저가 기준선 표시)",
            transform=ax.transAxes,
            color="#cbd5e1",
            fontsize=8.3,
            va="bottom",
            ha="left",
            bbox=dict(boxstyle="round,pad=0.35", facecolor="#0b0f17", edgecolor="#334155", alpha=0.92),
            zorder=6,
        )

    for z in display_zones:
        ztype = z["type"]
        color = ict_engine.ICT_COLORS.get(ztype, "#94a3b8")
        short = ict_engine.ICT_SHORT_LABELS.get(ztype, ztype)
        is_dashed = ("FVG" in ztype) or ("BPR" in ztype)

        x0 = max(0, int(z["start_idx"]) - start_offset)
        width = (n_plot - 1 - x0) + (1.2 if n_plot < 20 else 4.0)
        height = max(z["top"] - z["bottom"], (y_hi - y_lo) * 0.004)

        rect = patches.Rectangle(
            (x0, z["bottom"]),
            width,
            height,
            linewidth=0.9,
            linestyle="--" if is_dashed else "-",
            edgecolor=color,
            facecolor=color,
            alpha=0.14,
            zorder=2,
        )
        ax.add_patch(rect)
        border = patches.Rectangle(
            (x0, z["bottom"]),
            width,
            height,
            linewidth=0.85,
            linestyle="--" if is_dashed else "-",
            edgecolor=color,
            facecolor="none",
            alpha=0.72,
            zorder=3,
        )
        ax.add_patch(border)

        mid_y = 0.5 * (z["top"] + z["bottom"])
        if y_lo <= mid_y <= y_hi:
            lbl = f"{short} {_fmt_px(z['bottom'], stock_code, include_unit=False)}~{_fmt_px(z['top'], stock_code, include_unit=False)}"
            label_candidates.append((mid_y, lbl, color, 7.3))

    # Optional SMC Structure, Premium/Discount 50%, Sweeps & AI Support overlays
    if quant_summary and n_plot >= 15:
        smc = quant_summary.get("smc_structure") or {}
        if smc.get("available"):
            dr = smc.get("dealing_range") or {}
            eq_p = dr.get("equilibrium")
            if eq_p and y_lo <= eq_p <= y_hi:
                ax.axhline(eq_p, color="#94a3b8", linestyle="-.", linewidth=0.95, alpha=0.65, zorder=2)
                label_candidates.append((float(eq_p), f"EQ 50% {eq_p:,}", "#cbd5e1", 7.0))
            for ev in (smc.get("recent_events") or [])[-3:]:
                ex = ev["idx"] - start_offset
                if 0 <= ex < n_plot:
                    ecol = "#10b981" if ev["direction"] == "상승" else "#f43f5e"
                    ax.text(
                        ex,
                        ev["level"],
                        ev["type"],
                        color=ecol,
                        fontsize=7.3,
                        fontweight="bold",
                        ha="center",
                        va="bottom" if ev["direction"] == "상승" else "top",
                        bbox=dict(boxstyle="round,pad=0.14", facecolor="#0b0f17", edgecolor=ecol, alpha=0.85, lw=0.6),
                        zorder=6,
                    )
            for sw in (smc.get("sweeps") or [])[-2:]:
                sx = sw["idx"] - start_offset
                if 0 <= sx < n_plot:
                    scol = "#22d3ee" if sw["type"] == "SSL Sweep" else "#fb7185"
                    ax.scatter([sx], [sw["price"]], marker="D", s=34, color=scol, edgecolor="#ffffff", lw=0.4, zorder=6)
            ai_sup = smc.get("ai_support_line")
            if ai_sup:
                x1 = max(0, ai_sup["idx1"] - start_offset)
                x2 = max(0, ai_sup["idx2"] - start_offset)
                if x2 > x1:
                    ax.plot([x1, x2], [ai_sup["price1"], ai_sup["price2"]], color="#2dd4bf", lw=1.45, ls="--", alpha=0.88, zorder=5)
                    if y_lo <= ai_sup["price2"] <= y_hi:
                        label_candidates.append((float(ai_sup["price2"]), f"AI 지지선 {ai_sup['price2']:,}", "#2dd4bf", 7.1))

    resolved = _resolve_label_collisions(label_candidates, y_lo, y_hi, min_gap_ratio=0.056)
    for y_pos, lbl, color, fsize in resolved:
        ax.text(
            label_x,
            y_pos,
            lbl,
            color=color,
            fontsize=fsize,
            fontweight="bold",
            va="center",
            ha="left",
            bbox=dict(boxstyle="round,pad=0.18", facecolor="#0b0f17", edgecolor=color, alpha=0.88, lw=0.7),
            zorder=6,
        )

    ict_title_prefix = (
        "2년 DAJAVATA 8대 ICT · SMC 스마트머니 차트"
        if n_plot >= 240
        else f"상장 이후 ({n_plot}거래일) DAJAVATA 8대 ICT · SMC 차트"
    )
    fig.suptitle(
        f"{stock_name} ({stock_code}) {ict_title_prefix}  |  종가 {_fmt_px(latest_close, stock_code)} ({ref_date_str})",
        color="#f8fafc",
        fontsize=12.3,
        fontweight="bold",
        y=0.965,
    )

    legend_handles = [
        patches.Patch(facecolor="#f59e0b", edgecolor="#f59e0b", alpha=0.55, label="Bull OB"),
        patches.Patch(facecolor="#3b82f6", edgecolor="#3b82f6", alpha=0.55, label="Bear OB"),
        patches.Patch(facecolor="#10b981", edgecolor="#10b981", alpha=0.45, linestyle="--", label="Bull FVG"),
        patches.Patch(facecolor="#ef4444", edgecolor="#ef4444", alpha=0.45, linestyle="--", label="Bear FVG"),
        patches.Patch(facecolor="#06b6d4", edgecolor="#06b6d4", alpha=0.45, linestyle="--", label="Bull IFVG"),
        patches.Patch(facecolor="#ec4899", edgecolor="#ec4899", alpha=0.45, linestyle="--", label="Bear IFVG"),
        patches.Patch(facecolor="#a855f7", edgecolor="#a855f7", alpha=0.45, linestyle="--", label="BPR"),
    ]
    leg = ax.legend(
        handles=legend_handles,
        loc="upper left",
        ncol=4,
        frameon=True,
        facecolor="#0b0f17",
        edgecolor="#253047",
        fontsize=7.8,
    )
    for txt in leg.get_texts():
        txt.set_color("#cbd5e1")

    _format_price_axis(ax, stock_code)

    fig.text(
        0.928,
        0.022,
        "DAJAVATA ICT·SMC",
        ha="right",
        va="bottom",
        fontsize=10.5,
        fontweight="bold",
        color="#94a3b8",
        alpha=0.32,
    )

    fig.subplots_adjust(left=0.09, right=0.935, top=0.90, bottom=0.12)
    return _save_fig_webp(fig, output_path)


# ----------------------------------------------------------------------
# Chart 3: 1-Year Bollinger Bands (20, 2) + Wilder RSI(14) & RSI MA(9)
# ----------------------------------------------------------------------
def generate_momentum_chart(
    enriched_df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    stock_name: str,
    stock_code: str,
    ref_date_str: str,
    output_path: Path,
    bars: int = 250,
) -> Path:
    plot_df = enriched_df.tail(bars).copy()
    n_plot = len(plot_df)
    font_name = _select_korean_font()
    style = _make_dajavata_style(font_name)

    has_bb_upper = "BB_UPPER" in plot_df.columns and plot_df["BB_UPPER"].notna().any()
    has_bb_mid = "BB_MID" in plot_df.columns and plot_df["BB_MID"].notna().any()
    has_bb_lower = "BB_LOWER" in plot_df.columns and plot_df["BB_LOWER"].notna().any()
    has_bb = has_bb_upper and has_bb_lower
    has_rsi = "RSI14" in plot_df.columns and plot_df["RSI14"].notna().any()
    has_rsi_ma = "RSI_MA9" in plot_df.columns and plot_df["RSI_MA9"].notna().any()

    addplots = []
    if has_bb_upper:
        addplots.append(mpf.make_addplot(plot_df["BB_UPPER"], color="#38bdf8", width=0.95, panel=0))
    if has_bb_mid:
        addplots.append(mpf.make_addplot(plot_df["BB_MID"], color="#f59e0b", width=0.95, linestyle="--", panel=0))
    if has_bb_lower:
        addplots.append(mpf.make_addplot(plot_df["BB_LOWER"], color="#38bdf8", width=0.95, panel=0))

    if has_rsi:
        addplots.append(mpf.make_addplot(plot_df["RSI14"], color="#a855f7", width=1.4, panel=1, ylabel="Wilder RSI(14)"))
    if has_rsi_ma:
        addplots.append(mpf.make_addplot(plot_df["RSI_MA9"], color="#f59e0b", width=1.05, panel=1))
    if not has_rsi and not has_rsi_ma:
        # Invisible anchor keeps panel=1 alive safely for newly listed stocks (<=14 bars) without all-NaN nanmax crash
        anchor_rsi = pd.Series(50.0, index=plot_df.index, dtype=float)
        addplots.append(
            mpf.make_addplot(anchor_rsi, color="#0f141e", width=0.01, alpha=0.0, panel=1, ylabel="Wilder RSI(14)")
        )

    _mpf_res = mpf.plot(
        plot_df[["Open", "High", "Low", "Close", "Volume"]],
        type="candle",
        style=style,
        volume=False,
        addplot=addplots,
        figsize=(13.2, 6.6),
        panel_ratios=(2.8, 1.3),
        datetime_format="%y.%m.%d" if n_plot < 25 else "%y.%m",
        xrotation=15,
        update_width_config={"candle_linewidth": 0.65, "candle_width": 0.65},
        tight_layout=False,
        returnfig=True,
    )
    assert _mpf_res is not None
    fig, axes = _mpf_res
    assert fig is not None

    ax_price = axes[0]
    ax_rsi = axes[2] if len(axes) > 2 else axes[1]
    latest_close = float(plot_df["Close"].iloc[-1])
    rsi_now = (ict_summary.get("rsi") or {}).get("rsi14")

    if n_plot < 20:
        x_pad = max(2.0, n_plot * 0.4)
        ax_price.set_xlim(-x_pad, n_plot - 1 + x_pad)
        ax_rsi.set_xlim(-x_pad, n_plot - 1 + x_pad)
    if n_plot <= 5:
        p_lo = float(plot_df["Low"].min())
        p_hi = float(plot_df["High"].max())
        span = max(p_hi - p_lo, p_hi * 0.08, max(p_hi * 1e-4, 1e-6))
        ax_price.set_ylim(max(0.0, p_lo - span * 0.14), p_hi + span * 0.24)
        ax_rsi.set_xticks(list(range(n_plot)))
        ax_rsi.set_xticklabels([d.strftime("%y.%m.%d") for d in plot_df.index], rotation=15, ha="right")

    if has_bb:
        x_idx = range(len(plot_df))
        ax_price.fill_between(
            x_idx,
            plot_df["BB_LOWER"].to_numpy(),
            plot_df["BB_UPPER"].to_numpy(),
            color="#38bdf8",
            alpha=0.07,
            zorder=1,
        )

    ax_rsi.set_ylim(5, 95)
    ax_rsi.axhline(70, color="#ef4444", linestyle="--", linewidth=0.9, alpha=0.65)
    ax_rsi.axhline(50, color="#475569", linestyle=":", linewidth=0.8, alpha=0.6)
    ax_rsi.axhline(30, color="#10b981", linestyle="--", linewidth=0.9, alpha=0.65)
    ax_rsi.axhspan(70, 95, color="#ef4444", alpha=0.06)
    ax_rsi.axhspan(5, 30, color="#10b981", alpha=0.06)
    ax_rsi.set_yticks([30, 50, 70])

    if not has_rsi:
        ax_rsi.text(
            0.5,
            0.5,
            f"신규 상장 초기 ({n_plot}거래일) — Wilder RSI(14)는 15거래일 이상부터 산출",
            transform=ax_rsi.transAxes,
            color="#94a3b8",
            fontsize=8.8,
            va="center",
            ha="center",
            bbox=dict(boxstyle="round,pad=0.35", facecolor="#0b0f17", edgecolor="#334155", alpha=0.92),
            zorder=6,
        )

    crosses = (ict_summary.get("rsi") or {}).get("recent_crosses") or []
    for c in crosses:
        pos = c.get("bar_pos")
        val = c.get("rsi")
        if pos is None or val is None or not (0 <= pos < len(plot_df)):
            continue
        if c["type"] == "golden_cross":
            ax_rsi.scatter([pos], [val], marker="^", s=54, color="#10b981", edgecolor="#ffffff", linewidth=0.5, zorder=6)
        else:
            ax_rsi.scatter([pos], [val], marker="v", s=54, color="#ef4444", edgecolor="#ffffff", linewidth=0.5, zorder=6)

    rsi_title_part = f"RSI(14) {rsi_now:.1f}" if isinstance(rsi_now, (int, float)) else "RSI(14) 산출 대기"
    mom_period_prefix = (
        "1년 모멘텀 · 변동성 차트"
        if n_plot >= 180
        else f"상장 이후 ({n_plot}거래일) 모멘텀 · 변동성 차트"
    )
    fig.suptitle(
        f"{stock_name} ({stock_code}) {mom_period_prefix} (볼린저밴드 & {rsi_title_part})  |  종가 {_fmt_px(latest_close, stock_code)} ({ref_date_str})",
        color="#f8fafc",
        fontsize=12.1,
        fontweight="bold",
        y=0.965,
    )

    if has_bb:
        price_handles = [
            plt.Line2D([0], [0], color="#38bdf8", lw=1.4, label="볼린저밴드 상·하단 (20,2)"),
            plt.Line2D([0], [0], color="#f59e0b", lw=1.2, ls="--", label="중심선 (MA20)"),
        ]
        leg_p = ax_price.legend(
            handles=price_handles,
            loc="upper left",
            ncol=2,
            frameon=True,
            facecolor="#0b0f17",
            edgecolor="#253047",
            fontsize=8.3,
        )
        for txt in leg_p.get_texts():
            txt.set_color("#cbd5e1")
    else:
        ax_price.text(
            0.02,
            0.93,
            f"신규 상장 초기 ({n_plot}거래일) — 볼린저밴드(20, 2)는 20거래일 이상부터 산출",
            transform=ax_price.transAxes,
            color="#cbd5e1",
            fontsize=8.5,
            va="top",
            ha="left",
            bbox=dict(boxstyle="round,pad=0.35", facecolor="#0b0f17", edgecolor="#334155", alpha=0.9),
            zorder=6,
        )

    rsi_handles = [
        plt.Line2D([0], [0], color="#a855f7", lw=1.6, label="Wilder RSI(14)"),
        plt.Line2D([0], [0], color="#f59e0b", lw=1.2, label="RSI MA(9)"),
        plt.Line2D([0], [0], marker="^", color="w", markerfacecolor="#10b981", markersize=7, lw=0, label="골든크로스"),
        plt.Line2D([0], [0], marker="v", color="w", markerfacecolor="#ef4444", markersize=7, lw=0, label="데드크로스"),
    ]
    leg_r = ax_rsi.legend(
        handles=rsi_handles,
        loc="upper left",
        ncol=4,
        frameon=True,
        facecolor="#0b0f17",
        edgecolor="#253047",
        fontsize=7.8,
    )
    for txt in leg_r.get_texts():
        txt.set_color("#cbd5e1")

    _format_price_axis(ax_price, stock_code)

    fig.text(
        0.928,
        0.022,
        "DAJAVATA",
        ha="right",
        va="bottom",
        fontsize=10.5,
        fontweight="bold",
        color="#94a3b8",
        alpha=0.32,
    )

    fig.subplots_adjust(left=0.09, right=0.93, top=0.90, bottom=0.12, hspace=0.07)
    return _save_fig_webp(fig, output_path)


def _render_chart_by_key(
    key: str,
    out: Path,
    enriched_df: pd.DataFrame,
    ict_summary: Dict[str, Any],
    quant_suite: Dict[str, Any],
    stock_name: str,
    stock_code: str,
    ref_date_str: str,
    trend_bars: int = 500,
    ict_bars: int = 500,
    momentum_bars: int = 250,
) -> bool:
    """Dispatch any single chart key to its dedicated renderer."""
    if key in ("trend", "trend_vcp"):
        generate_trend_chart(enriched_df, stock_name, stock_code, ref_date_str, out, bars=trend_bars, quant_summary=quant_suite)
    elif key == "ict_smc":
        generate_ict_smc_chart(enriched_df, ict_summary, stock_name, stock_code, ref_date_str, out, bars=ict_bars, quant_summary=quant_suite)
    elif key == "vcp_pattern":
        chart_quant_gen.render_vcp_pattern_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(180, momentum_bars))
    elif key == "oneil_stockbee":
        chart_quant_gen.render_oneil_stockbee_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "auto_fibo":
        chart_quant_gen.render_auto_fibo_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "volume_sr_keylevel":
        chart_quant_gen.render_volume_sr_keylevel_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "auto_pattern":
        chart_quant_gen.render_auto_pattern_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(140, momentum_bars))
    elif key in ("momentum", "supertrend_squeeze"):
        chart_quant_gen.render_supertrend_fibo_squeeze_chart(enriched_df, ict_summary, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(220, momentum_bars))
    elif key == "classic_pack":
        chart_quant_gen.render_classic_pack_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(200, momentum_bars))
    elif key == "volume_pattern":
        chart_quant_gen.render_volume_keylevel_pattern_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(180, momentum_bars))
    elif key == "mtf_matrix":
        chart_quant_gen.render_mtf_matrix_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out)
    elif key == "compare_timemachine":
        chart_quant_gen.render_compare_score_timemachine_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out)
    elif key == "avwap_vrvp":
        chart_quant_gen.render_avwap_vrvp_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "lorentzian_ml":
        chart_quant_gen.render_lorentzian_ml_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "cipher_qqe":
        chart_quant_gen.render_cipher_qqe_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "multi_divergence":
        chart_quant_gen.render_multi_divergence_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "alphatrend_pack":
        chart_quant_gen.render_alphatrend_pack_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "kernel_bands":
        chart_quant_gen.render_kernel_bands_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "tv_top20":
        chart_quant_gen.render_tv_top20_legends_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "consensus_backtest18":
        chart_quant_gen.render_consensus_backtest18_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out)
    elif key == "invert_y_compare":
        chart_quant_gen.render_invert_y_compare_chart(enriched_df, stock_name, stock_code, ref_date_str, out, bars=120)
    elif key == "v3_ai_pack":
        chart_quant_gen.render_v3_ai_pack_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "v2_orderflow_regime":
        chart_quant_gen.render_v2_orderflow_regime_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out, bars=min(160, momentum_bars))
    elif key == "scorecard_5axis_oos":
        chart_quant_gen.render_scorecard_5axis_oos_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out)
    elif key == "multichart_formula_pack":
        chart_quant_gen.render_multichart_formula_pack_chart(enriched_df, quant_suite, stock_name, stock_code, ref_date_str, out)
    else:
        return False
    return True


def generate_all_charts(
    df: pd.DataFrame,
    stock_name: str,
    stock_code: str,
    ref_date_str: str,
    post_id: str,
    output_dir: Path,
    trend_bars: int = 500,
    ict_bars: int = 500,
    momentum_bars: int = 250,
    deal_trends: Optional[List[Dict[str, Any]]] = None,
    compare_dfs: Optional[Dict[str, Dict[str, Any]]] = None,
    fluctuations_ratio: Optional[Any] = None,
    market_data: Optional[Dict[str, Any]] = None,
    dart_data: Optional[Dict[str, Any]] = None,
    chart_profile: str = "v179_master",
    extra_charts: Optional[List[str]] = None,
) -> Tuple[Dict[str, Path], Dict[str, Any]]:
    """Compute full v179 Chart Quant Lab suite (V1+V2+V3+5-Axis/4-Masters) and render tailored body charts + 1200x630 Chart Card:
      - v179_master (default, 10 body charts): Core 3 + V3 AI + V2 Orderflow + 4-Split MTF/Formula + Dynamic TOP-2 + 5-Axis/4-Masters/OOS + Consensus/Backtest
      - v179_signature (9 body charts): Core 3 + V3 AI + V2 Orderflow + Dynamic TOP-2 + 5-Axis/4-Masters/OOS + Consensus/Backtest
      - legacy_7 (7 body charts): Core 3 + Dynamic TOP-3 + Consensus/Backtest
      - custom: Core 3 + extra_charts + Consensus/Backtest
      In all non-custom profiles, any valid keys in `extra_charts` are appended on top without duplicating.
    """
    if df.empty:
        raise ValueError("차트를 생성할 주가 데이터가 비어 있습니다.")

    enriched_df, ict_summary = ict_engine.analyze_ict_and_momentum(
        df, ict_bars=ict_bars, momentum_bars=momentum_bars
    )
    quant_suite = quant_engine.analyze_full_quant_suite(
        df=enriched_df,
        ict_summary=ict_summary,
        stock_code=stock_code,
        deal_trends=deal_trends,
        compare_dfs=compare_dfs,
        market_data=market_data,
        dart_data=dart_data,
    )
    ict_summary["quant_lab"] = quant_engine.serialize_quant_for_prompt(quant_suite)

    bull_info = quant_suite.get("bullish_signals") or {}
    raw_dyn = list(bull_info.get("selected_chart_keys") or [])
    fallback_dyn = ["avwap_vrvp", "lorentzian_ml", "oneil_stockbee", "classic_pack", "compare_timemachine", "mtf_matrix"]

    prof = (chart_profile or "v179_master").strip().lower()
    extras = [str(k).strip() for k in (extra_charts or []) if str(k).strip()]

    ordered_body_keys: List[str] = ["trend", "ict_smc", "momentum"]
    if prof == "custom":
        for ek in extras:
            if ek not in ordered_body_keys:
                ordered_body_keys.append(ek)
    elif prof == "legacy_7":
        for dk in (raw_dyn + fallback_dyn):
            if dk not in ordered_body_keys:
                ordered_body_keys.append(dk)
            if len(ordered_body_keys) >= 6:
                break
        for ek in extras:
            if ek not in ordered_body_keys:
                ordered_body_keys.append(ek)
    elif prof == "v179_signature":
        for fk in ("v3_ai_pack", "v2_orderflow_regime"):
            if fk not in ordered_body_keys:
                ordered_body_keys.append(fk)
        dyn_added = 0
        for dk in (raw_dyn + fallback_dyn):
            if dk not in ordered_body_keys:
                ordered_body_keys.append(dk)
                dyn_added += 1
            if dyn_added >= 2:
                break
        for ek in extras:
            if ek not in ordered_body_keys:
                ordered_body_keys.append(ek)
        if "scorecard_5axis_oos" not in ordered_body_keys:
            ordered_body_keys.append("scorecard_5axis_oos")
    else:
        # Default: v179_master (10 body charts: Core 3 + V3 AI + V2 Orderflow + 4-Split MTF/Formula + Dynamic TOP-2 + 5-Axis/4-Masters/OOS + Consensus/Backtest)
        for fk in ("v3_ai_pack", "v2_orderflow_regime", "multichart_formula_pack"):
            if fk not in ordered_body_keys:
                ordered_body_keys.append(fk)
        dyn_added = 0
        for dk in (raw_dyn + fallback_dyn):
            if dk not in ordered_body_keys:
                ordered_body_keys.append(dk)
                dyn_added += 1
            if dyn_added >= 2:
                break
        for ek in extras:
            if ek not in ordered_body_keys:
                ordered_body_keys.append(ek)
        if "scorecard_5axis_oos" not in ordered_body_keys:
            ordered_body_keys.append("scorecard_5axis_oos")

    if "consensus_backtest18" not in ordered_body_keys:
        ordered_body_keys.append("consensus_backtest18")

    paths: Dict[str, Path] = {}
    for idx, key in enumerate(ordered_body_keys, 1):
        out = output_dir / f"{post_id}_{idx}_{key}.webp"
        if _render_chart_by_key(
            key, out, enriched_df, ict_summary, quant_suite, stock_name, stock_code, ref_date_str,
            trend_bars=trend_bars, ict_bars=ict_bars, momentum_bars=momentum_bars,
        ):
            paths[key] = out

    card_path = output_dir / f"{post_id}_0_chart_card.webp"
    chart_quant_gen.render_briefing_chart_card(
        enriched_df, quant_suite, stock_name, stock_code, ref_date_str,
        card_path, fluctuations_ratio=fluctuations_ratio,
    )
    paths["chart_card"] = card_path
    return paths, ict_summary


def generate_topic_charts(
    df: pd.DataFrame,
    stock_name: str,
    stock_code: str,
    ref_date_str: str,
    post_id: str,
    output_dir: Path,
    chart_keys: List[str],
    deal_trends: Optional[List[Dict[str, Any]]] = None,
    compare_dfs: Optional[Dict[str, Dict[str, Any]]] = None,
    headline: Optional[str] = None,
    market_data: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Path], Dict[str, Any]]:
    """Generate fast, targeted showcase charts (3 charts + 1200x630 card) for guide & painpoint posts."""
    if df.empty:
        raise ValueError("가이드 시범 차트를 생성할 주가 데이터가 비어 있습니다.")

    enriched_df, ict_summary = ict_engine.analyze_ict_and_momentum(df, ict_bars=500, momentum_bars=250)
    quant_suite = quant_engine.analyze_full_quant_suite(
        df=enriched_df,
        ict_summary=ict_summary,
        stock_code=stock_code,
        deal_trends=deal_trends,
        compare_dfs=compare_dfs,
        market_data=market_data,
    )
    ict_summary["quant_lab"] = quant_engine.serialize_quant_for_prompt(quant_suite)

    paths: Dict[str, Path] = {}
    for idx, key in enumerate(chart_keys, 1):
        out = output_dir / f"{post_id}_{idx}_{key}.webp"
        if _render_chart_by_key(
            key, out, enriched_df, ict_summary, quant_suite, stock_name, stock_code, ref_date_str,
            trend_bars=500, ict_bars=500, momentum_bars=220,
        ):
            paths[key] = out

    card_path = output_dir / f"{post_id}_0_chart_card.webp"
    chart_quant_gen.render_briefing_chart_card(
        enriched_df, quant_suite, stock_name, stock_code, ref_date_str, card_path, headline=headline
    )
    paths["chart_card"] = card_path
    return paths, ict_summary
