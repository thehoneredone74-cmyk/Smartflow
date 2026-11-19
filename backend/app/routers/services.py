from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..deps import OrgContext, admin_context, staff_context
from ..models import STATUS_WAITING, Service, Ticket
from ..schemas import ServiceCreate, ServiceOut, ServiceUpdate
from ..services.queue import audit

router = APIRouter(prefix="/api/orgs/{slug}/services", tags=["Services"])


@router.get("", response_model=list[ServiceOut])
async def list_services(
    ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)
):
    rows = (
        await session.execute(
            select(Service)
            .where(Service.org_id == ctx.org.id)
            .order_by(Service.sort_order, Service.name)
        )
    ).scalars().all()
    return rows


@router.post("", response_model=ServiceOut, status_code=201)
async def create_service(
    payload: ServiceCreate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    service = Service(
        org_id=ctx.org.id,
        name=payload.name.strip(),
        description=(payload.description or "").strip() or None,
        prefix=payload.prefix,
        avg_duration_minutes=payload.avg_duration_minutes,
        allow_priority=payload.allow_priority,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    session.add(service)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A service with that name or ticket prefix already exists")
    audit(
        session,
        ctx.org.id,
        ctx.user,
        "service.created",
        "service",
        str(service.id),
        {"name": service.name, "prefix": service.prefix},
    )
    await session.commit()
    await session.refresh(service)
    return service


@router.patch("/{service_id}", response_model=ServiceOut)
async def update_service(
    service_id: uuid.UUID,
    payload: ServiceUpdate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    service = await session.get(Service, service_id)
    if service is None or service.org_id != ctx.org.id:
        raise HTTPException(404, "Service not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_active") is False:
        waiting = (
            await session.execute(
                select(func.count(Ticket.id)).where(
                    Ticket.service_id == service.id, Ticket.status == STATUS_WAITING
                )
            )
        ).scalar_one()
        if int(waiting or 0) > 0:
            raise HTTPException(
                409, f"{waiting} customers are still waiting for this service. Serve or transfer them first."
            )
    if "name" in data and data["name"]:
        data["name"] = data["name"].strip()
    if "description" in data:
        data["description"] = (data["description"] or "").strip() or None
    for key, value in data.items():
        setattr(service, key, value)
    audit(session, ctx.org.id, ctx.user, "service.updated", "service", str(service.id), data)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A service with that name or ticket prefix already exists")
    await session.refresh(service)
    return service


@router.delete("/{service_id}", status_code=204)
async def delete_service(
    service_id: uuid.UUID,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    service = await session.get(Service, service_id)
    if service is None or service.org_id != ctx.org.id:
        raise HTTPException(404, "Service not found")
    used = (
        await session.execute(select(func.count(Ticket.id)).where(Ticket.service_id == service.id))
    ).scalar_one()
    if int(used or 0) > 0:
        raise HTTPException(409, "This service has ticket history. Deactivate it instead of deleting.")
    audit(
        session,
        ctx.org.id,
        ctx.user,
        "service.deleted",
        "service",
        str(service.id),
        {"name": service.name},
    )
    await session.delete(service)
    await session.commit()
