from __future__ import annotations

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

UTC = timezone.utc


def utcnow() -> datetime:
    """Naive UTC timestamp. All persisted datetimes are naive UTC for portability."""
    return datetime.now(UTC).replace(tzinfo=None)


def org_tz(name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(name or "UTC")
    except Exception:
        return ZoneInfo("UTC")


def to_local(value: datetime | None, tz_name: str | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=UTC).astimezone(org_tz(tz_name))


def local_now(tz_name: str | None) -> datetime:
    return datetime.now(org_tz(tz_name))


def local_today(tz_name: str | None) -> "date":
    return local_now(tz_name).date()


def day_start_utc(day, tz_name: str | None) -> datetime:
    tz = org_tz(tz_name)
    local = datetime(day.year, day.month, day.day, tzinfo=tz)
    return local.astimezone(UTC).replace(tzinfo=None)


def minutes_between(start: datetime | None, end: datetime | None) -> float | None:
    if start is None or end is None:
        return None
    return max(0.0, (end - start).total_seconds() / 60.0)


def resolve_tracking_day(created_at: datetime | None, tz_name: str | None) -> "date":
    base = created_at or utcnow()
    return base.replace(tzinfo=UTC).astimezone(org_tz(tz_name)).date()
