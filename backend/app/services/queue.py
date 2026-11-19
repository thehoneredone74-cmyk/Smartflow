from __future__ import annotations

import asyncio
import secrets
import uuid
import weakref
from contextlib import asynccontextmanager
from datetime import datetime, timedelta

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models import (
    ROLE_ADMIN,
    ROLE_OWNER,
    STATUS_CALLED,
    STATUS_CANCELLED,
    STATUS_COMPLETED,
    STATUS_NO_SHOW,
    STATUS_SERVING,
    STATUS_WAITING,
    AuditLog,
    Counter,
    Membership,
    Notification,
    Organization,
    QueueConfiguration,
    Service,
    Ticket,
    TicketEvent,
    TicketSequence,
    User,
)
from ..realtime import hub
from ..utils import day_start_utc, local_today, minutes_between, utcnow

_sqlite_locks: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock]" = (
    weakref.WeakKeyDictionary()
)


def _sqlite_lock() -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    lock = _sqlite_locks.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _sqlite_locks[loop] = lock
    return lock


class QueueError(Exception):
    def __init__(self, message: str, status_code: int = 409) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@asynccontextmanager
async def serialized_mutation():
    """SQLite has a single writer and no row locks; serialize queue mutations there.
    PostgreSQL path relies on row-level locks (FOR UPDATE SKIP LOCKED)."""
    if settings.database_is_sqlite:
        async with _sqlite_lock():
            yield
    else:
        yield


def iso(value: datetime | None) -> str | None:
    return value.isoformat() + "Z" if value else None


def priority_label(value: int) -> str:
    return {0: "normal", 1: "priority", 2: "emergency"}.get(value, "normal")


def format_number(prefix: str, value: int) -> str:
    return f"{prefix}{value:03d}" if value < 1000 else f"{prefix}{value}"


async def get_config(session: AsyncSession, org_id: uuid.UUID) -> QueueConfiguration:
    config = await session.get(QueueConfiguration, org_id)
    if config is None:
        config = QueueConfiguration(org_id=org_id)
        session.add(config)
        await session.flush()
    return config


def audit(
    session: AsyncSession,
    org_id: uuid.UUID,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    meta: dict | None = None,
) -> None:
    session.add(
        AuditLog(
            org_id=org_id,
            actor_user_id=actor.id if actor else None,
            actor_name=actor.full_name if actor else "system",
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            meta=meta,
        )
    )


def add_event(
    session: AsyncSession,
    ticket: Ticket,
    event_type: str,
    actor: User | None = None,
    meta: dict | None = None,
) -> None:
    session.add(
        TicketEvent(
            org_id=ticket.org_id,
            ticket_id=ticket.id,
            type=event_type,
            actor_user_id=actor.id if actor else None,
            counter_id=ticket.counter_id,
            meta=meta,
        )
    )


async def _next_number(session: AsyncSession, org: Organization, service: Service) -> tuple[str, "date"]:
    day = local_today(org.timezone)
    for _ in range(8):
        result = await session.execute(
            update(TicketSequence)
            .where(
                TicketSequence.org_id == org.id,
                TicketSequence.service_id == service.id,
                TicketSequence.service_day == day,
            )
            .values(last_number=TicketSequence.last_number + 1)
            .returning(TicketSequence.last_number)
        )
        value = result.scalar_one_or_none()
        if value is not None:
            return format_number(service.prefix.upper(), value), day
        try:
            async with session.begin_nested():
                session.add(
                    TicketSequence(
                        org_id=org.id, service_id=service.id, service_day=day, last_number=1
                    )
                )
            return format_number(service.prefix.upper(), 1), day
        except IntegrityError:
            continue
    raise QueueError("Could not allocate a ticket number, please retry", 503)


async def position_ahead(session: AsyncSession, ticket: Ticket) -> int:
    if ticket.status != STATUS_WAITING:
        return 0
    condition = or_(
        Ticket.priority > ticket.priority,
        and_(
            Ticket.priority == ticket.priority,
            or_(
                Ticket.created_at < ticket.created_at,
                and_(Ticket.created_at == ticket.created_at, Ticket.id < ticket.id),
            ),
        ),
    )
    result = await session.execute(
        select(func.count(Ticket.id)).where(
            Ticket.org_id == ticket.org_id,
            Ticket.service_id == ticket.service_id,
            Ticket.status == STATUS_WAITING,
            Ticket.id != ticket.id,
            condition,
        )
    )
    return int(result.scalar_one() or 0)


async def average_service_minutes(
    session: AsyncSession, service: Service, history_days: int = 30
) -> float:
    since = utcnow() - timedelta(days=history_days)
    result = await session.execute(
        select(Ticket.serving_started_at, Ticket.completed_at)
        .where(
            Ticket.service_id == service.id,
            Ticket.status == STATUS_COMPLETED,
            Ticket.serving_started_at.is_not(None),
            Ticket.completed_at >= since,
        )
        .order_by(Ticket.completed_at.desc())
        .limit(400)
    )
    durations = [
        minutes_between(started, completed)
        for started, completed in result.all()
        if minutes_between(started, completed) is not None
    ]
    if len(durations) >= 3:
        return max(1.0, round(sum(durations) / len(durations), 1))
    return float(service.avg_duration_minutes)


async def build_snapshot(
    session: AsyncSession,
    org: Organization,
    ticket: Ticket,
    config: QueueConfiguration | None = None,
) -> dict:
    config = config or await get_config(session, org.id)
    ahead = await position_ahead(session, ticket)
    avg = await average_service_minutes(session, ticket.service, config.eta_history_days)
    eta_minutes = 0
    if ticket.status == STATUS_WAITING:
        eta_minutes = int(round(ahead * avg))
    waiting_so_far = minutes_between(ticket.created_at, utcnow()) or 0
    return {
        "id": str(ticket.id),
        "number": ticket.number,
        "status": ticket.status,
        "priority": priority_label(ticket.priority),
        "service_id": str(ticket.service_id),
        "service_name": ticket.service.name,
        "service_prefix": ticket.service.prefix,
        "counter": {"id": str(ticket.counter.id), "name": ticket.counter.name}
        if ticket.counter
        else None,
        "position": ahead + 1 if ticket.status == STATUS_WAITING else 0,
        "people_ahead": ahead,
        "estimated_wait_minutes": eta_minutes,
        "waiting_minutes": int(round(waiting_so_far)),
        "almost_your_turn": ticket.status == STATUS_WAITING and ahead <= config.almost_turn_threshold,
        "customer_name": ticket.customer_name,
        "created_at": iso(ticket.created_at),
        "called_at": iso(ticket.called_at),
        "serving_started_at": iso(ticket.serving_started_at),
        "completed_at": iso(ticket.completed_at),
        "org": {"name": org.name, "slug": org.slug, "timezone": org.timezone},
    }


async def push_display(session: AsyncSession, org: Organization) -> None:
    payload = await display_payload(session, org)
    await hub.publish_display(org.id, {"type": "display.updated", "payload": payload})


async def push_tracked(session: AsyncSession, org: Organization, service_ids: list[uuid.UUID]) -> None:
    watched = hub.watched_ticket_ids()
    if not watched:
        return
    try:
        ids = [uuid.UUID(value) for value in watched]
    except ValueError:
        ids = []
    if not ids:
        return
    result = await session.execute(
        select(Ticket).where(
            Ticket.org_id == org.id, Ticket.service_id.in_(service_ids), Ticket.id.in_(ids)
        )
    )
    config = await get_config(session, org.id)
    for ticket in result.scalars().unique().all():
        snapshot = await build_snapshot(session, org, ticket, config)
        await hub.publish_ticket(ticket.id, {"type": "ticket.updated", "ticket": snapshot})


async def broadcast_queue_change(
    session: AsyncSession, org: Organization, service_ids: list[uuid.UUID]
) -> None:
    service_ids = list({sid for sid in service_ids})
    await hub.publish_org(
        org.id, {"type": "queue.updated", "service_ids": [str(sid) for sid in service_ids]}
    )
    await push_display(session, org)
    await push_tracked(session, org, service_ids)


async def display_payload(session: AsyncSession, org: Organization) -> dict:
    since = utcnow() - timedelta(hours=12)
    result = await session.execute(
        select(Ticket)
        .where(
            Ticket.org_id == org.id,
            Ticket.status.in_([STATUS_CALLED, STATUS_SERVING]),
            Ticket.called_at.is_not(None),
            Ticket.called_at >= since,
        )
        .order_by(Ticket.called_at.desc())
        .limit(6)
    )
    recent = result.scalars().unique().all()
    waiting = await session.execute(
        select(func.count(Ticket.id)).where(
            Ticket.org_id == org.id, Ticket.status == STATUS_WAITING
        )
    )
    return {
        "org": {"name": org.name, "slug": org.slug, "timezone": org.timezone},
        "now": iso(utcnow()),
        "waiting_count": int(waiting.scalar_one() or 0),
        "recent": [
            {
                "id": str(t.id),
                "number": t.number,
                "counter": t.counter.name if t.counter else None,
                "service": t.service.name,
                "status": t.status,
                "called_at": iso(t.called_at),
            }
            for t in recent
        ],
    }


async def _notify_threshold(
    session: AsyncSession, org: Organization, config: QueueConfiguration
) -> None:
    waiting = await session.execute(
        select(func.count(Ticket.id)).where(
            Ticket.org_id == org.id, Ticket.status == STATUS_WAITING
        )
    )
    total = int(waiting.scalar_one() or 0)
    if total < config.alert_threshold:
        return
    throttle_since = utcnow() - timedelta(minutes=30)
    recent = await session.execute(
        select(func.count(Notification.id)).where(
            Notification.org_id == org.id,
            Notification.type == "queue_threshold",
            Notification.created_at >= throttle_since,
        )
    )
    if int(recent.scalar_one() or 0) > 0:
        return
    admins = await session.execute(
        select(Membership.user_id).where(
            Membership.org_id == org.id,
            Membership.role.in_([ROLE_OWNER, ROLE_ADMIN]),
            Membership.is_active.is_(True),
        )
    )
    for (user_id,) in admins.all():
        session.add(
            Notification(
                org_id=org.id,
                user_id=user_id,
                type="queue_threshold",
                title="Queue volume rising",
                body=f"{total} customers are waiting. Consider opening another counter.",
            )
        )


async def create_ticket(
    session: AsyncSession,
    org: Organization,
    service: Service,
    *,
    priority: int = 0,
    customer_name: str | None = None,
    customer_phone: str | None = None,
    source: str = "online",
) -> Ticket:
    if not service.is_active:
        raise QueueError("This service is currently unavailable", 400)
    async with serialized_mutation():
        config = await get_config(session, org.id)
        if priority > 0 and (not config.priority_enabled or not service.allow_priority):
            raise QueueError("Priority is not available for this service", 400)
        number, day = await _next_number(session, org, service)
        ticket = Ticket(
            org_id=org.id,
            service_id=service.id,
            number=number,
            service_day=day,
            priority=priority,
            status=STATUS_WAITING,
            tracking_token=secrets.token_urlsafe(24),
            customer_name=(customer_name or "").strip() or None,
            customer_phone=(customer_phone or "").strip() or None,
            source=source,
        )
        session.add(ticket)
        await session.flush()
        add_event(session, ticket, "created", meta={"source": source})
        audit(
            session,
            org.id,
            None,
            "ticket.created",
            "ticket",
            str(ticket.id),
            {"number": ticket.number, "service": service.name, "priority": priority_label(priority)},
        )
        await _notify_threshold(session, org, config)
        await session.commit()
    await broadcast_queue_change(session, org, [service.id])
    return ticket


async def _load_ticket(session: AsyncSession, org: Organization, ticket_id: uuid.UUID) -> Ticket:
    result = await session.execute(
        select(Ticket).where(Ticket.id == ticket_id, Ticket.org_id == org.id)
    )
    ticket = result.scalar_one_or_none()
    if ticket is None:
        raise QueueError("Ticket not found", 404)
    return ticket


async def _locked_ticket(session: AsyncSession, org: Organization, ticket_id: uuid.UUID) -> Ticket:
    result = await session.execute(
        select(Ticket)
        .where(Ticket.id == ticket_id, Ticket.org_id == org.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    ticket = result.scalars().unique().first()
    if ticket is None:
        raise QueueError("Ticket not found", 404)
    return ticket


async def _authorize_staff(
    session: AsyncSession, org: Organization, actor: User, ticket: Ticket, counter_id: uuid.UUID | None
) -> None:
    result = await session.execute(
        select(Membership).where(Membership.org_id == org.id, Membership.user_id == actor.id)
    )
    membership = result.scalar_one_or_none()
    if membership is None or not membership.is_active:
        raise QueueError("Not authorized for this organization", 403)
    if membership.role in (ROLE_OWNER, ROLE_ADMIN):
        return
    target_counter = counter_id or ticket.counter_id
    if target_counter is None:
        raise QueueError("No counter is assigned to this ticket", 400)
    from ..models import EmployeeAssignment

    assignment = await session.execute(
        select(EmployeeAssignment.id).where(
            EmployeeAssignment.org_id == org.id,
            EmployeeAssignment.user_id == actor.id,
            EmployeeAssignment.counter_id == target_counter,
        )
    )
    if assignment.scalar_one_or_none() is None:
        raise QueueError("You are not assigned to this counter", 403)


async def call_next(
    session: AsyncSession,
    org: Organization,
    counter: Counter,
    actor: User,
    *,
    service_id: uuid.UUID | None = None,
) -> Ticket:
    if not counter.is_open:
        raise QueueError("This counter is closed", 400)
    available_services = [s.id for s in counter.services if s.is_active]
    if service_id:
        if service_id not in available_services:
            raise QueueError("That service is not handled at this counter", 400)
        available_services = [service_id]
    if not available_services:
        raise QueueError("No services are assigned to this counter", 400)

    async with serialized_mutation():
        locked = await session.execute(
            select(Counter)
            .where(Counter.id == counter.id, Counter.org_id == org.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        counter = locked.scalars().first()
        if counter is None or not counter.is_open:
            raise QueueError("This counter is closed", 400)
        active = await session.execute(
            select(Ticket).where(
                Ticket.org_id == org.id,
                Ticket.counter_id == counter.id,
                Ticket.status.in_([STATUS_CALLED, STATUS_SERVING]),
            )
        )
        current = active.scalars().unique().first()
        if current is not None:
            raise QueueError(
                f"{current.number} is still active at this counter. Finish it before calling next.",
                409,
            )
        result = await session.execute(
            select(Ticket)
            .where(
                Ticket.org_id == org.id,
                Ticket.service_id.in_(available_services),
                Ticket.status == STATUS_WAITING,
            )
            .order_by(Ticket.priority.desc(), Ticket.created_at.asc(), Ticket.id.asc())
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        ticket = result.scalars().unique().first()
        if ticket is None:
            raise QueueError("No customers are waiting", 409)
        ticket.status = STATUS_CALLED
        ticket.counter = counter
        ticket.called_at = utcnow()
        ticket.served_by_user_id = actor.id
        add_event(session, ticket, "called", actor)
        audit(
            session,
            org.id,
            actor,
            "ticket.called",
            "ticket",
            str(ticket.id),
            {"number": ticket.number, "counter": counter.name},
        )
        await session.commit()
    await broadcast_queue_change(session, org, [ticket.service_id])
    return ticket


async def recall_ticket(
    session: AsyncSession, org: Organization, ticket_id: uuid.UUID, actor: User
) -> Ticket:
    original = await _load_ticket(session, org, ticket_id)
    await _authorize_staff(session, org, actor, original, original.counter_id)
    async with serialized_mutation():
        ticket = await _locked_ticket(session, org, ticket_id)
        if ticket.status != STATUS_CALLED:
            raise QueueError("Only a called ticket can be recalled", 409)
        ticket.recall_count += 1
        add_event(session, ticket, "recalled", actor, {"recall_count": ticket.recall_count})
        audit(session, org.id, actor, "ticket.recalled", "ticket", str(ticket.id))
        await session.commit()
    await broadcast_queue_change(session, org, [ticket.service_id])
    return ticket


async def start_ticket(
    session: AsyncSession, org: Organization, ticket_id: uuid.UUID, actor: User
) -> Ticket:
    original = await _load_ticket(session, org, ticket_id)
    await _authorize_staff(session, org, actor, original, original.counter_id)
    async with serialized_mutation():
        ticket = await _locked_ticket(session, org, ticket_id)
        if ticket.status != STATUS_CALLED:
            raise QueueError("Only a called ticket can be started", 409)
        ticket.status = STATUS_SERVING
        ticket.serving_started_at = utcnow()
        add_event(session, ticket, "started", actor)
        audit(session, org.id, actor, "ticket.started", "ticket", str(ticket.id))
        await session.commit()
    await broadcast_queue_change(session, org, [ticket.service_id])
    return ticket


async def complete_ticket(
    session: AsyncSession, org: Organization, ticket_id: uuid.UUID, actor: User
) -> Ticket:
    original = await _load_ticket(session, org, ticket_id)
    await _authorize_staff(session, org, actor, original, original.counter_id)
    async with serialized_mutation():
        ticket = await _locked_ticket(session, org, ticket_id)
        if ticket.status != STATUS_SERVING:
            raise QueueError("Only a ticket being served can be completed", 409)
        ticket.status = STATUS_COMPLETED
        ticket.completed_at = utcnow()
        ticket.closed_at = ticket.completed_at
        add_event(session, ticket, "completed", actor)
        audit(session, org.id, actor, "ticket.completed", "ticket", str(ticket.id))
        await session.commit()
    await broadcast_queue_change(session, org, [ticket.service_id])
    return ticket


async def no_show_ticket(
    session: AsyncSession,
    org: Organization,
    ticket_id: uuid.UUID,
    actor: User | None,
    *,
    reason: str = "skipped",
) -> Ticket:
    original = await _load_ticket(session, org, ticket_id)
    if actor is not None:
        await _authorize_staff(session, org, actor, original, original.counter_id)
    async with serialized_mutation():
        ticket = await _locked_ticket(session, org, ticket_id)
        if ticket.status not in (STATUS_CALLED, STATUS_WAITING):
            raise QueueError("Only a waiting or called ticket can be closed as no-show", 409)
        ticket.status = STATUS_NO_SHOW
        ticket.closed_at = utcnow()
        add_event(session, ticket, "no_show", actor, {"reason": reason})
        audit(
            session, org.id, actor, "ticket.no_show", "ticket", str(ticket.id), {"reason": reason}
        )
        await session.commit()
    await broadcast_queue_change(session, org, [ticket.service_id])
    return ticket


async def cancel_ticket(
    session: AsyncSession,
    org: Organization,
    ticket_id: uuid.UUID,
    actor: User | None,
    *,
    by_customer: bool = False,
) -> Ticket:
    original = await _load_ticket(session, org, ticket_id)
    if actor is not None:
        await _authorize_staff(session, org, actor, original, original.counter_id)
    config = await get_config(session, org.id)
    if by_customer and not config.allow_public_cancel:
        raise QueueError("Online cancellation is disabled for this organization", 403)
    async with serialized_mutation():
        ticket = await _locked_ticket(session, org, ticket_id)
        if ticket.status not in (STATUS_WAITING, STATUS_CALLED):
            raise QueueError("This ticket can no longer be cancelled", 409)
        ticket.status = STATUS_CANCELLED
        ticket.closed_at = utcnow()
        add_event(session, ticket, "cancelled", actor, {"by_customer": by_customer})
        audit(
            session,
            org.id,
            actor,
            "ticket.cancelled",
            "ticket",
            str(ticket.id),
            {"by_customer": by_customer},
        )
        await session.commit()
    await broadcast_queue_change(session, org, [ticket.service_id])
    return ticket


async def transfer_ticket(
    session: AsyncSession,
    org: Organization,
    ticket_id: uuid.UUID,
    target_service_id: uuid.UUID,
    actor: User,
) -> Ticket:
    original = await _load_ticket(session, org, ticket_id)
    await _authorize_staff(session, org, actor, original, original.counter_id)
    target = await session.get(Service, target_service_id)
    if target is None or target.org_id != org.id or not target.is_active:
        raise QueueError("Target service not found", 404)
    if target.id == original.service_id:
        raise QueueError("Ticket already belongs to that service", 400)
    async with serialized_mutation():
        ticket = await _locked_ticket(session, org, ticket_id)
        if ticket.status not in (STATUS_WAITING, STATUS_CALLED):
            raise QueueError("Only a waiting or called ticket can be transferred", 409)
        old_service_id = ticket.service_id
        old_number = ticket.number
        number, day = await _next_number(session, org, target)
        ticket.service_id = target.id
        ticket.number = number
        ticket.service_day = day
        ticket.status = STATUS_WAITING
        ticket.counter = None
        ticket.called_at = None
        ticket.serving_started_at = None
        ticket.served_by_user_id = None
        add_event(
            session,
            ticket,
            "transferred",
            actor,
            {"from": old_number, "to": number, "target_service": target.name},
        )
        audit(
            session,
            org.id,
            actor,
            "ticket.transferred",
            "ticket",
            str(ticket.id),
            {"from_number": old_number, "to_number": number, "target_service": target.name},
        )
        await session.commit()
    await broadcast_queue_change(session, org, [old_service_id, target.id])
    return ticket


async def tickets_served_by(
    session: AsyncSession, org: Organization, user_id: uuid.UUID, day=None, limit: int = 50
):
    day = day or local_today(org.timezone)
    since = day_start_utc(day, org.timezone)
    until = since + timedelta(days=1)
    result = await session.execute(
        select(Ticket)
        .where(
            Ticket.org_id == org.id,
            Ticket.served_by_user_id == user_id,
            Ticket.status.in_([STATUS_COMPLETED, STATUS_NO_SHOW]),
            Ticket.created_at >= since,
            Ticket.created_at < until,
        )
        .order_by(Ticket.called_at.desc().nullslast())
        .limit(limit)
    )
    return result.scalars().unique().all()
