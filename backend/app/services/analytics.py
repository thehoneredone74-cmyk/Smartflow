from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import (
    STATUS_CANCELLED,
    STATUS_COMPLETED,
    STATUS_NO_SHOW,
    STATUS_WAITING,
    AuditLog,
    Counter,
    Organization,
    Service,
    Ticket,
)
from ..utils import UTC, day_start_utc, local_today, minutes_between, org_tz, utcnow


def _pct_change(current: float, previous: float) -> float | None:
    if previous <= 0:
        return None if current <= 0 else 100.0
    return round(((current - previous) / previous) * 100, 1)


def _mean(values: list[float]) -> float:
    return round(sum(values) / len(values), 1) if values else 0.0


async def _load_window(session: AsyncSession, org: Organization, start_day: date, end_day: date):
    start = day_start_utc(start_day, org.timezone)
    end = day_start_utc(end_day + timedelta(days=1), org.timezone)
    result = await session.execute(
        select(Ticket).where(
            Ticket.org_id == org.id,
            Ticket.created_at < end,
            or_(
                Ticket.created_at >= start,
                Ticket.called_at >= start,
                Ticket.completed_at >= start,
            ),
        )
    )
    return result.scalars().unique().all()


def _local(value, tz):
    if value is None:
        return None
    return value.replace(tzinfo=UTC).astimezone(tz)


async def analytics_overview(session: AsyncSession, org: Organization, days: int = 1) -> dict:
    tz = org_tz(org.timezone)
    today = local_today(org.timezone)
    start_day = today - timedelta(days=max(0, days - 1))
    rows = await _load_window(session, org, start_day - timedelta(days=1), today)
    yesterday = today - timedelta(days=1)

    today_tokens = [t for t in rows if _local(t.created_at, tz).date() == today]
    yesterday_tokens = [t for t in rows if _local(t.created_at, tz).date() == yesterday]
    served_today = [
        t for t in rows if t.completed_at and _local(t.completed_at, tz).date() == today
    ]
    served_yesterday = [
        t for t in rows if t.completed_at and _local(t.completed_at, tz).date() == yesterday
    ]
    cancelled_today = [
        t
        for t in rows
        if t.status == STATUS_CANCELLED and t.closed_at and _local(t.closed_at, tz).date() == today
    ]
    no_show_today = [
        t
        for t in rows
        if t.status == STATUS_NO_SHOW and t.closed_at and _local(t.closed_at, tz).date() == today
    ]
    called_today = [
        t for t in rows if t.called_at and _local(t.called_at, tz).date() == today
    ]

    waiting_result = await session.execute(
        select(func.count(Ticket.id)).where(
            Ticket.org_id == org.id, Ticket.status == STATUS_WAITING
        )
    )
    waiting_now = int(waiting_result.scalar_one() or 0)

    counters_result = await session.execute(
        select(func.count(Counter.id), func.count(Counter.id).filter(Counter.is_open.is_(True))).where(
            Counter.org_id == org.id
        )
    )
    total_counters, open_counters = counters_result.one()

    waits_today = [
        minutes_between(t.created_at, t.called_at) for t in called_today if t.called_at
    ]
    waits_today = [w for w in waits_today if w is not None]
    service_today = [
        minutes_between(t.serving_started_at, t.completed_at)
        for t in served_today
        if t.serving_started_at
    ]
    service_today = [s for s in service_today if s is not None]
    closed_today = len(served_today) + len(cancelled_today) + len(no_show_today)

    services_result = await session.execute(
        select(Service).where(Service.org_id == org.id).order_by(Service.sort_order, Service.name)
    )
    services = services_result.scalars().unique().all()
    counters = (
        (await session.execute(select(Counter).where(Counter.org_id == org.id))).scalars().unique().all()
    )
    counter_by_id = {c.id: c for c in counters}

    service_stats = []
    for service in services:
        waiting_count = sum(
            1 for t in rows if t.service_id == service.id and t.status == STATUS_WAITING
        )
        service_waiting_now = 0
        if days == 1:
            service_waiting_now = waiting_count
        served = [t for t in served_today if t.service_id == service.id]
        svc_waits = [
            minutes_between(t.created_at, t.called_at)
            for t in called_today
            if t.service_id == service.id and t.called_at
        ]
        svc_waits = [w for w in svc_waits if w is not None]
        svc_durations = [
            minutes_between(t.serving_started_at, t.completed_at)
            for t in served
            if t.serving_started_at
        ]
        svc_durations = [d for d in svc_durations if d is not None]
        service_stats.append(
            {
                "id": str(service.id),
                "name": service.name,
                "prefix": service.prefix,
                "is_active": service.is_active,
                "waiting": service_waiting_now if days == 1 else 0,
                "served": len(served),
                "avg_wait_minutes": _mean(svc_waits),
                "avg_service_minutes": _mean(svc_durations) or service.avg_duration_minutes,
            }
        )

    hourly_map = {hour: {"hour": hour, "tokens": 0, "served": 0, "cancelled": 0} for hour in range(24)}
    for ticket in rows:
        created = _local(ticket.created_at, tz)
        if created and created.date() == today:
            hourly_map[created.hour]["tokens"] += 1
        if ticket.completed_at:
            completed = _local(ticket.completed_at, tz)
            if completed and completed.date() == today:
                hourly_map[completed.hour]["served"] += 1
        if ticket.status in (STATUS_CANCELLED, STATUS_NO_SHOW) and ticket.closed_at:
            closed = _local(ticket.closed_at, tz)
            if closed and closed.date() == today:
                hourly_map[closed.hour]["cancelled"] += 1

    distribution: dict[str, int] = defaultdict(int)
    for ticket in today_tokens:
        name = next((s.name for s in services if s.id == ticket.service_id), "Other")
        distribution[name] += 1
    distribution_total = sum(distribution.values()) or 1
    service_distribution = [
        {"service": name, "count": count, "percentage": round(count * 100 / distribution_total, 1)}
        for name, count in sorted(distribution.items(), key=lambda item: -item[1])
    ]

    live_rows = (
        await session.execute(
            select(Ticket)
            .where(Ticket.org_id == org.id, Ticket.status == STATUS_WAITING)
            .order_by(Ticket.priority.desc(), Ticket.created_at.asc())
            .limit(8)
        )
    ).scalars().unique().all()
    live_queue = [
        {
            "id": str(t.id),
            "number": t.number,
            "service": t.service.name,
            "counter": t.counter.name if t.counter else None,
            "wait_minutes": int(round(minutes_between(t.created_at, utcnow()) or 0)),
            "priority": {0: "normal", 1: "priority", 2: "emergency"}.get(t.priority, "normal"),
            "status": t.status,
        }
        for t in live_rows
    ]

    peak_start = max(start_day, today - timedelta(days=27))
    peak_rows = [t for t in rows if t.created_at >= day_start_utc(peak_start, org.timezone)]
    heatmap: dict[tuple[int, int], int] = defaultdict(int)
    for ticket in peak_rows:
        local = _local(ticket.created_at, tz)
        if local:
            heatmap[(local.weekday(), local.hour)] += 1
    peak_hours = [
        {"dow": dow, "hour": hour, "count": count} for (dow, hour), count in sorted(heatmap.items())
    ]

    activity = (
        await session.execute(
            select(AuditLog)
            .where(AuditLog.org_id == org.id)
            .order_by(AuditLog.created_at.desc())
            .limit(8)
        )
    ).scalars().all()
    recent_activity = [
        {
            "action": log.action,
            "actor": log.actor_name,
            "entity_type": log.entity_type,
            "meta": log.meta,
            "created_at": log.created_at.isoformat() + "Z",
        }
        for log in activity
    ]

    wait_by_service = [
        {"service": stat["name"], "minutes": stat["avg_wait_minutes"] or 0}
        for stat in service_stats
        if stat["is_active"]
    ][:6]

    return {
        "period_days": days,
        "today": today.isoformat(),
        "metrics": {
            "tokens_today": len(today_tokens),
            "served_today": len(served_today),
            "waiting_now": waiting_now,
            "avg_wait_minutes": _mean(waits_today),
            "avg_service_minutes": _mean(service_today),
            "active_counters": int(open_counters or 0),
            "total_counters": int(total_counters or 0),
            "cancelled_today": len(cancelled_today),
            "no_show_today": len(no_show_today),
            "completion_rate": round(
                (len(served_today) / closed_today) * 100 if closed_today else 0, 1
            ),
            "peak_queue": waiting_now,
        },
        "deltas": {
            "tokens": _pct_change(len(today_tokens), len(yesterday_tokens)),
            "served": _pct_change(len(served_today), len(served_yesterday)),
        },
        "hourly": [hourly_map[h] for h in range(24)],
        "service_distribution": service_distribution,
        "live_queue": live_queue,
        "services": service_stats,
        "recent_activity": recent_activity,
        "peak_hours": peak_hours,
        "wait_by_service": wait_by_service,
    }


async def counter_performance(session: AsyncSession, org: Organization, days: int = 7) -> list[dict]:
    tz = org_tz(org.timezone)
    today = local_today(org.timezone)
    start = day_start_utc(today - timedelta(days=max(0, days - 1)), org.timezone)
    rows = (
        await session.execute(
            select(Ticket).where(
                Ticket.org_id == org.id,
                Ticket.counter_id.is_not(None),
                Ticket.created_at >= start,
            )
        )
    ).scalars().unique().all()
    counters = (
        (await session.execute(select(Counter).where(Counter.org_id == org.id)))
        .scalars()
        .unique()
        .all()
    )
    stats = {
        c.id: {"counter": c.name, "completed": 0, "no_show": 0, "durations": [], "wait_times": []}
        for c in counters
    }
    for ticket in rows:
        if ticket.counter_id not in stats:
            continue
        entry = stats[ticket.counter_id]
        if ticket.status == STATUS_COMPLETED and ticket.completed_at:
            entry["completed"] += 1
            duration = minutes_between(ticket.serving_started_at, ticket.completed_at)
            if duration is not None:
                entry["durations"].append(duration)
        elif ticket.status == STATUS_NO_SHOW:
            entry["no_show"] += 1
        wait = minutes_between(ticket.created_at, ticket.called_at)
        if wait is not None:
            entry["wait_times"].append(wait)
    return [
        {
            "counter": entry["counter"],
            "completed": entry["completed"],
            "no_show": entry["no_show"],
            "avg_service_minutes": _mean(entry["durations"]),
            "avg_wait_minutes": _mean(entry["wait_times"]),
        }
        for entry in stats.values()
    ]


async def daily_trend(session: AsyncSession, org: Organization, days: int = 14) -> list[dict]:
    tz = org_tz(org.timezone)
    today = local_today(org.timezone)
    start = day_start_utc(today - timedelta(days=max(0, days - 1)), org.timezone)
    rows = (
        await session.execute(
            select(Ticket).where(Ticket.org_id == org.id, Ticket.created_at >= start)
        )
    ).scalars().unique().all()
    buckets = {
        (today - timedelta(days=offset)).isoformat(): {
            "date": (today - timedelta(days=offset)).isoformat(),
            "tokens": 0,
            "served": 0,
        }
        for offset in range(days - 1, -1, -1)
    }
    for ticket in rows:
        created = _local(ticket.created_at, tz)
        if created and created.date().isoformat() in buckets:
            buckets[created.date().isoformat()]["tokens"] += 1
        if ticket.completed_at:
            completed = _local(ticket.completed_at, tz)
            if completed and completed.date().isoformat() in buckets:
                buckets[completed.date().isoformat()]["served"] += 1
    return list(buckets.values())
