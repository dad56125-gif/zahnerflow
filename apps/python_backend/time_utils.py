"""UTC 时间辅助函数，统一使用 timezone-aware datetime。"""

from __future__ import annotations

from datetime import datetime, timezone


def utc_now() -> datetime:
    """返回当前 UTC 时间（timezone-aware）。"""
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    """返回标准 ISO-8601 UTC 时间字符串（Z 结尾）。"""
    return utc_now().isoformat().replace("+00:00", "Z")
