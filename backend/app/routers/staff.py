from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..deps import OrgContext, staff_context
from ..models import (
    ROLE_STAFF,
    STATUS_CALLED,
    STATUS_NO_SHOW,
    STATUS_SERVING,
    STATUS_WAITING,
    Counter,
    EmployeeAssignment,
    Ticket,
)
from ..schemas import CallNextRequest, TicketActionRequest, TransferRequest
from ..services import queue as queue_service
from ..services.queue import audit
from ..utils import local_today, minutes_between, utcnow

router = APIRouter(prefix="/api/orgs/{slug}/staff", tags=["Staff"])


async def _snapshot(session: AsyncSession, org, ticket: Ticket) -> dict:
    config = await queue_service.get_config(session, org.id)
    return await queue_service.build_snapshot(session, org, ticket, config)


async def _my_counters(session: AsyncSession, ctx: OrgContext) -> list[Counter]:
    if ctx.role != ROLE_STAFF:
        rows = (
            await session.execute(
                select(Counter).where(Counter.org_id == ctx.org.id).order_by(Counter.name)
            )
        ).scalars().unique().all()
        return list(rows)
    assignments = (
        await session.execute(
            select(EmployeeAssignment).where(
                EmployeeAssignment.org_id == ctx.org.id,
                EmployeeAssignment.user_id == ctx.user.id,
            )
        )
    ).scalars().all()
    if not assignments:
        return []
    ids = [row.counter_id for row in assignments]
    rows = (
        await session.execute(
            select(Counter).where(Counter.org_id == ctx.org.id, Counter.id.in_(ids)).order_by(Counter.name)
        )
    ).scalars().unique().all()
    return list(rows)


@router.get("/state")
async def staff_state(
    ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)
):
    counters = await _my_counters(session, ctx)
    counter_ids = [c.id for c in counters]
    service_ids = sorted({s.id for c in counters for s in c.services})

    active_rows = (
        await session.execute(
            select(Ticket).where(
                Ticket.org_id == ctx.org.id,
                Ticket.counter_id.in_(counter_ids) if counter_ids else Ticket.id.is_(None),
                Ticket.status.in_([STATUS_CALLED, STATUS_SERVING]),
            )
        )
    ).scalars().unique().all() if counter_ids else []

    waiting_rows = (
        await session.execute(
            select(Ticket)
            .where(
                Ticket.org_id == ctx.org.id,
                Ticket.service_id.in_(service_ids) if service_ids else Ticket.id.is_(None),
                Ticket.status == STATUS_WAITING,
            )
            .order_by(Ticket.priority.desc(), Ticket.created_at.asc())
            .limit(60)
        )
    ).scalars().unique().all() if service_ids else []

    served_today = await queue_service.tickets_served_by(session, ctx.org, ctx.user.id)
    completed = [t for t in served_today if t.status == "completed"]
    durations = [
        minutes_between(t.serving_started_at, t.completed_at)
        for t in completed
        if t.serving_started_at
    ]
    durations = [d for d in durations if d is not None]

    config = await queue_service.get_config(session, ctx.org.id)

    def counter_payload(counter: Counter) -> dict:
        return {
            "id": str(counter.id),
            "name": counter.name,
            "is_open": counter.is_open,
            "services": [{"id": str(s.id), "name": s.name, "prefix": s.prefix} for s in counter.services],
        }

    def ticket_row(ticket: Ticket) -> dict:
        return {
            "id": str(ticket.id),
            "number": ticket.number,
            "service_id": str(ticket.service_id),
            "service": ticket.service.name,
            "counter": ticket.counter.name if ticket.counter else None,
            "counter_id": str(ticket.counter_id) if ticket.counter_id else None,
            "status": ticket.status,
            "priority": queue_service.priority_label(ticket.priority),
            "wait_minutes": int(round(minutes_between(ticket.created_at, utcnow()) or 0)),
            "created_at": ticket.created_at.isoformat() + "Z",
            "customer_name": ticket.customer_name,
        }

    active = [ticket_row(t) for t in active_rows]
    waiting = [ticket_row(t) for t in waiting_rows]
    next_ticket = next(
        (row for row in waiting if row["counter_id"] is None), waiting[0] if waiting else None
    )
    return {
        "role": ctx.role,
        "counters": [counter_payload(c) for c in counters],
        "active": active,
        "waiting": waiting,
        "next_ticket": next_ticket,
        "metrics": {
            "waiting_total": len(waiting),
            "served_today": len(completed),
            "no_show_today": sum(1 for t in served_today if t.status == STATUS_NO_SHOW),
            "avg_service_minutes": round(sum(durations) / len(durations), 1) if durations else 0,
            "almost_turn_threshold": config.almost_turn_threshold,
        },
        "today": local_today(ctx.org.timezone).isoformat(),
    }


@router.post("/call-next")
async def call_next(
    payload: CallNextRequest,
    ctx: OrgContext = Depends(staff_context),
    session: AsyncSession = Depends(get_session),
):
    counter = await session.get(Counter, payload.counter_id)
    if counter is None or counter.org_id != ctx.org.id:
        raise HTTPException(404, "Counter not found")
    if ctx.role == ROLE_STAFF:
        assignment = (
            await session.execute(
                select(EmployeeAssignment.id).where(
                    EmployeeAssignment.org_id == ctx.org.id,
                    EmployeeAssignment.user_id == ctx.user.id,
                    EmployeeAssignment.counter_id == counter.id,
                )
            )
        ).scalar_one_or_none()
        if assignment is None:
            raise HTTPException(403, "You are not assigned to this counter")
    try:
        ticket = await queue_service.call_next(
            session, ctx.org, counter, ctx.user, service_id=payload.service_id
        )
    except queue_service.QueueError as exc:
        raise HTTPException(exc.status_code, exc.message)
    return {"ticket": await _snapshot(session, ctx.org, ticket)}


async def _action(
    session: AsyncSession,
    ctx: OrgContext,
    ticket_id: uuid.UUID,
    action: str,
    payload: TicketActionRequest | None = None,
):
    handlers = {
        "recall": queue_service.recall_ticket,
        "start": queue_service.start_ticket,
        "complete": queue_service.complete_ticket,
    }
    if action in handlers:
        try:
            ticket = await handlers[action](session, ctx.org, ticket_id, ctx.user)
        except queue_service.QueueError as exc:
            raise HTTPException(exc.status_code, exc.message)
        return {"ticket": await _snapshot(session, ctx.org, ticket)}

    if action == "skip":
        try:
            ticket = await queue_service.no_show_ticket(
                session,
                ctx.org,
                ticket_id,
                ctx.user,
                reason=(payload.reason if payload else None) or "skipped",
            )
        except queue_service.QueueError as exc:
            raise HTTPException(exc.status_code, exc.message)
        return {"ticket": await _snapshot(session, ctx.org, ticket)}

    if action == "cancel":
        try:
            ticket = await queue_service.cancel_ticket(session, ctx.org, ticket_id, ctx.user)
        except queue_service.QueueError as exc:
            raise HTTPException(exc.status_code, exc.message)
        return {"ticket": await _snapshot(session, ctx.org, ticket)}

    raise HTTPException(400, "Unknown action")


@router.post("/tickets/{ticket_id}/recall")
async def recall(ticket_id: uuid.UUID, ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)):
    return await _action(session, ctx, ticket_id, "recall")


@router.post("/tickets/{ticket_id}/start")
async def start(ticket_id: uuid.UUID, ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)):
    return await _action(session, ctx, ticket_id, "start")


@router.post("/tickets/{ticket_id}/complete")
async def complete(ticket_id: uuid.UUID, ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)):
    return await _action(session, ctx, ticket_id, "complete")


@router.post("/tickets/{ticket_id}/skip")
async def skip(
    ticket_id: uuid.UUID,
    payload: TicketActionRequest | None = None,
    ctx: OrgContext = Depends(staff_context),
    session: AsyncSession = Depends(get_session),
):
    return await _action(session, ctx, ticket_id, "skip", payload)


@router.post("/tickets/{ticket_id}/cancel")
async def staff_cancel(ticket_id: uuid.UUID, ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)):
    return await _action(session, ctx, ticket_id, "cancel")


@router.post("/tickets/{ticket_id}/transfer")
async def transfer(
    ticket_id: uuid.UUID,
    payload: TransferRequest,
    ctx: OrgContext = Depends(staff_context),
    session: AsyncSession = Depends(get_session),
):
    try:
        ticket = await queue_service.transfer_ticket(
            session, ctx.org, ticket_id, payload.service_id, ctx.user
        )
    except queue_service.QueueError as exc:
        raise HTTPException(exc.status_code, exc.message)
    return {"ticket": await _snapshot(session, ctx.org, ticket)}


@router.get("/history")
async def history(
    day: date | None = Query(default=None),
    ctx: OrgContext = Depends(staff_context),
    session: AsyncSession = Depends(get_session),
):
    target = day or local_today(ctx.org.timezone)
    rows = await queue_service.tickets_served_by(session, ctx.org, ctx.user.id, target)
    result = []
    for ticket in rows:
        result.append(
            {
                "id": str(ticket.id),
                "number": ticket.number,
                "service": ticket.service.name,
                "status": ticket.status,
                "priority": queue_service.priority_label(ticket.priority),
                "created_at": ticket.created_at.isoformat() + "Z",
                "called_at": ticket.called_at.isoformat() + "Z" if ticket.called_at else None,
                "completed_at": ticket.completed_at.isoformat() + "Z" if ticket.completed_at else None,
                "wait_minutes": int(round(minutes_between(ticket.created_at, ticket.called_at) or 0)),
                "service_minutes": int(
                    round(minutes_between(ticket.serving_started_at, ticket.completed_at) or 0)
                ),
            }
        )
    return {"date": target.isoformat(), "items": result}
