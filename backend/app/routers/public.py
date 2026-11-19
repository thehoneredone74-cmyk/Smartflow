from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..deps import require_org_by_slug
from ..models import (
    PRIORITY_VALUES,
    STATUS_WAITING,
    OperatingHours,
    Service,
    Ticket,
)
from ..schemas import JoinTicketRequest
from ..services import queue as queue_service
from ..utils import local_now, org_tz

router = APIRouter(prefix="/api/public", tags=["Public"])


async def _open_now(session: AsyncSession, org) -> bool:
    rows = (
        await session.execute(
            select(OperatingHours).where(OperatingHours.org_id == org.id)
        )
    ).scalars().all()
    if not rows:
        return True
    now = local_now(org.timezone)
    row = next((r for r in rows if r.weekday == now.weekday()), None)
    if row is None or row.is_closed:
        return False
    try:
        open_time = datetime.strptime(row.open_time, "%H:%M").time()
        close_time = datetime.strptime(row.close_time, "%H:%M").time()
    except ValueError:
        return True
    return open_time <= now.time() <= close_time


async def _service_waiting(
    session: AsyncSession, org_id: uuid.UUID, service: Service
) -> tuple[int, float]:
    count = (
        await session.execute(
            select(func.count(Ticket.id)).where(
                Ticket.org_id == org_id,
                Ticket.service_id == service.id,
                Ticket.status == STATUS_WAITING,
            )
        )
    ).scalar_one()
    config = await queue_service.get_config(session, org_id)
    avg = await queue_service.average_service_minutes(session, service, config.eta_history_days)
    return int(count or 0), round(int(count or 0) * avg, 0)


@router.get("/orgs/{slug}")
async def public_organization(
    slug: str,
    session: AsyncSession = Depends(get_session),
):
    org = await require_org_by_slug(slug, session)
    services = (
        await session.execute(
            select(Service)
            .where(Service.org_id == org.id, Service.is_active.is_(True))
            .order_by(Service.sort_order, Service.name)
        )
    ).scalars().all()
    config = await queue_service.get_config(session, org.id)
    hours = (
        await session.execute(
            select(OperatingHours).where(OperatingHours.org_id == org.id).order_by(OperatingHours.weekday)
        )
    ).scalars().all()
    service_payload = []
    for service in services:
        waiting, eta = await _service_waiting(session, org.id, service)
        service_payload.append(
            {
                "id": str(service.id),
                "name": service.name,
                "description": service.description,
                "prefix": service.prefix,
                "avg_duration_minutes": service.avg_duration_minutes,
                "allow_priority": service.allow_priority and config.priority_enabled,
                "waiting": waiting,
                "estimated_wait_minutes": int(eta),
            }
        )
    return {
        "organization": {
            "name": org.name,
            "slug": org.slug,
            "description": org.description,
            "logo_url": org.logo_url,
            "contact_email": org.contact_email,
            "contact_phone": org.contact_phone,
            "address": org.address,
            "timezone": org.timezone,
        },
        "is_open": await _open_now(session, org),
        "allow_public_cancel": config.allow_public_cancel,
        "services": service_payload,
        "operating_hours": [
            {
                "weekday": row.weekday,
                "open_time": row.open_time,
                "close_time": row.close_time,
                "is_closed": row.is_closed,
            }
            for row in hours
        ],
    }


@router.post("/orgs/{slug}/tickets", status_code=201)
async def join_queue(
    slug: str,
    payload: JoinTicketRequest,
    session: AsyncSession = Depends(get_session),
):
    org = await require_org_by_slug(slug, session)
    if payload.priority == "emergency":
        raise HTTPException(400, "Emergency priority can only be assigned by staff")
    service = await session.get(Service, payload.service_id)
    if service is None or service.org_id != org.id:
        raise HTTPException(404, "Service not found")
    priority = PRIORITY_VALUES.get(payload.priority, 0)
    try:
        ticket = await queue_service.create_ticket(
            session,
            org,
            service,
            priority=priority,
            customer_name=payload.customer_name,
            customer_phone=payload.customer_phone,
            source="online",
        )
    except queue_service.QueueError as exc:
        raise HTTPException(exc.status_code, exc.message)
    config = await queue_service.get_config(session, org.id)
    snapshot = await queue_service.build_snapshot(session, org, ticket, config)
    return {"ticket": snapshot, "tracking_token": ticket.tracking_token}


async def _ticket_by_token(session: AsyncSession, token: str) -> Ticket:
    result = await session.execute(select(Ticket).where(Ticket.tracking_token == token))
    ticket = result.scalar_one_or_none()
    if ticket is None:
        raise HTTPException(404, "Ticket not found")
    return ticket


@router.get("/tickets/{token}")
async def get_ticket(token: str, session: AsyncSession = Depends(get_session)):
    ticket = await _ticket_by_token(session, token)
    org = ticket.organization
    config = await queue_service.get_config(session, org.id)
    snapshot = await queue_service.build_snapshot(session, org, ticket, config)
    snapshot["can_cancel"] = (
        config.allow_public_cancel
        and ticket.status in ("waiting", "called")
    )
    return snapshot


@router.post("/tickets/{token}/cancel")
async def cancel_ticket(token: str, session: AsyncSession = Depends(get_session)):
    ticket = await _ticket_by_token(session, token)
    org = ticket.organization
    try:
        ticket = await queue_service.cancel_ticket(
            session, org, ticket.id, None, by_customer=True
        )
    except queue_service.QueueError as exc:
        raise HTTPException(exc.status_code, exc.message)
    config = await queue_service.get_config(session, org.id)
    snapshot = await queue_service.build_snapshot(session, org, ticket, config)
    snapshot["can_cancel"] = False
    return snapshot


@router.get("/orgs/{slug}/display")
async def public_display(slug: str, session: AsyncSession = Depends(get_session)):
    org = await require_org_by_slug(slug, session)
    payload = await queue_service.display_payload(session, org)
    payload["org"]["logo_url"] = org.logo_url
    return payload
