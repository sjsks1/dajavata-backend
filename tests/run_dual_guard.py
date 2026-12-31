"""
DAJAVATA Dual-Guard Layer 2 — Unified Runner
Executes all 3 automated independent guards in one command (~30s total):
  1. tests/verify_contracts_ast.py   (Cross-module API, localStorage keys, DOM IDs, dead CSSOM)
  2. tests/verify_math_parity.py     (9 TA-Lib core + 80 official IR parity/0-lookahead/624 fuzz + V2/V3 + sparkline/precision/XIRR/TZ/XSS)
  3. tests/verify_matrix_invariants.py (Bad URL trap, 0 pageerror/CSP, 4-theme polarity, 5-chart-type, Blind spoiler, 4-asset matrix)
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent


def run_guard(name: str, cmd: list[str]) -> bool:
    t0 = time.perf_counter()
    print(f"\n{'=' * 72}\n[RUN] {name}\n{'=' * 72}")
    r = subprocess.run(cmd, cwd=str(TESTS_DIR.parent))
    dt = time.perf_counter() - t0
    ok = (r.returncode == 0)
    print(f"[{'PASS' if ok else 'FAIL'}] {name} ({dt:.2f}s, rc={r.returncode})")
    return ok


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", default="", help="Optional live base URL for matrix guard (e.g. https://dajavata.com)")
    args = ap.parse_args()

    t_all = time.perf_counter()
    guards = [
        ("Guard #1: Contract, Key, DOM ID & CSSOM AST", [sys.executable, str(TESTS_DIR / "verify_contracts_ast.py")]),
        ("Guard #2: Math Parity, 80-Formula IR & Domain Invariants", [sys.executable, str(TESTS_DIR / "verify_math_parity.py")]),
        (
            "Guard #3/#4: Matrix, Blind Spoiler & Runtime Trap",
            [sys.executable, str(TESTS_DIR / "verify_matrix_invariants.py")] + (["--live", args.live] if args.live else []),
        ),
    ]

    results = [(name, run_guard(name, cmd)) for name, cmd in guards]
    passed = sum(1 for _, ok in results if ok)
    print(f"\n{'#' * 72}")
    print(f"DUAL-GUARD SUMMARY: {passed}/{len(results)} PASS ({time.perf_counter() - t_all:.2f}s total)")
    for name, ok in results:
        print(f"  - [{'PASS' if ok else 'FAIL'}] {name}")
    print(f"{'#' * 72}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
