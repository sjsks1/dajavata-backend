"""
Shared KRX & US Market Calendar Utility (v241 UP241-10 / V28).
Single source of truth for KRX holidays (2026-2027), market-open checks,
and trading-day gap calculations across backend & pipeline scripts.
"""
from __future__ import annotations

import datetime
from typing import Optional

KST = datetime.timezone(datetime.timedelta(hours=9))

KRX_HOLIDAYS_2026_2027: frozenset[str] = frozenset({
    "2026-12-25",
    "2026-12-31",
    "2027-01-01",
    "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09",
    "2027-03-01",
    "2027-05-03", "2027-05-05", "2027-05-13",
    "2027-06-06",
    "2027-07-19",
    "2027-08-15", "2027-08-16",
    "2027-09-14", "2027-09-15", "2027-09-16",
    "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11",
    "2027-12-25", "2027-12-27", "2027-12-31",
})


def is_krx_trading_day(d: datetime.date) -> bool:
    if d.weekday() >= 5:
        return False
    return d.strftime("%Y-%m-%d") not in KRX_HOLIDAYS_2026_2027


def is_krx_market_open_kst(dt: Optional[datetime.datetime] = None) -> bool:
    now = dt if dt is not None else datetime.datetime.now(KST)
    if not is_krx_trading_day(now.date()):
        return False
    hm = now.hour * 100 + now.minute
    return 830 <= hm <= 2015


def count_missing_krx_trading_days(d1: datetime.date, d2: datetime.date) -> int:
    if d2 <= d1:
        return 0
    cur = d1 + datetime.timedelta(days=1)
    biz = 0
    while cur < d2:
        if is_krx_trading_day(cur):
            biz += 1
        cur += datetime.timedelta(days=1)
    return biz
