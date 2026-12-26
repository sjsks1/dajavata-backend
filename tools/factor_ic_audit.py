"""
DAJAVATA Track A Local Factor IC & Quintile Spread Audit (Alphalens-inspired)
Read-only diagnostic on local theme_cache.json & all_stocks.json.
Never modifies any production file.
"""
import json, math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "dajavata" / "dist" / "data"

def rankdata(vals):
    idx = sorted(range(len(vals)), key=lambda i: vals[i])
    ranks = [0.0] * len(vals)
    for pos, i in enumerate(idx):
        ranks[i] = pos + 1.0
    return ranks

def spearman(x, y):
    n = len(x)
    if n < 5:
        return None
    rx, ry = rankdata(x), rankdata(y)
    mx, my = sum(rx) / n, sum(ry) / n
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = math.sqrt(sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry))
    return num / den if den > 1e-12 else 0.0

def main():
    themes = json.loads((DATA / "theme_cache.json").read_text(encoding="utf-8"))
    if isinstance(themes, dict):
        themes = themes.get("items") or themes.get("themes") or []
    valid_t = [t for t in themes if isinstance(t, dict) and t.get("score") is not None and t.get("day1") is not None]
    if valid_t:
        scores = [float(t["score"]) for t in valid_t]
        d1 = [float(t["day1"]) for t in valid_t]
        d3 = [float(t.get("day3") or 0) for t in valid_t]
        ic1 = spearman(scores, d1)
        ic3 = spearman(scores, d3)
        ordered = sorted(valid_t, key=lambda t: float(t["score"]))
        q = max(1, len(ordered) // 5)
        q1_avg = sum(float(t["day1"]) for t in ordered[:q]) / q
        q5_avg = sum(float(t["day1"]) for t in ordered[-q:]) / q
        print(f"[Theme Composite Score] N={len(valid_t)} | Spearman IC(score vs 1D)={ic1:.3f}, IC(vs 3D)={ic3:.3f}")
        print(f"  Quintile Spread: Q5(Top 20%)={q5_avg:+.2f}% vs Q1(Bottom 20%)={q1_avg:+.2f}% -> Spread={q5_avg - q1_avg:+.2f}%p")
    stocks = json.loads((DATA / "all_stocks.json").read_text(encoding="utf-8"))
    if isinstance(stocks, dict):
        stocks = stocks.get("stocks") or stocks.get("items") or []
    print(f"[All Stocks Universe] N={len(stocks)} loaded cleanly.")

if __name__ == "__main__":
    main()
