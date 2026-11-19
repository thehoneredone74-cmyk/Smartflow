from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..deps import OrgContext, admin_context, staff_context
from ..models import Counter, EmployeeAssignment, Service, Ticket
from ..schemas import CounterCreate, CounterOut, CounterUpdate
from ..services.queue import audit

router = APIRouter(prefix="/api/orgs/{slug}/counters", tags=["Counters"])


async def _load_services(
    session: AsyncSession, org_id: uuid.UUID, service_ids: list[uuid.UUID]
) -> list[Service]:
    if not service_ids:
        return []
    rows = (
        await session.execute(
            select(Service).where(Service.org_id == org_id, Service.id.in_(service_ids))
        )
    ).scalars().all()
    found = {row.id for row in rows}
    missing = [str(sid) for sid in service_ids if sid not in found]
    if missing:
        raise HTTPException(400, "One or more services do not belong to this organization")
    return list(rows)


@router.get("", response_model=list[CounterOut])
async def list_counters(
    ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)
):
    rows = (
        await session.execute(
            select(Counter).where(Counter.org_id == ctx.org.id).order_by(Counter.name)
        )
    ).scalars().unique().all()
    return rows


@router.post("", response_model=CounterOut, status_code=201)
async def create_counter(
    payload: CounterCreate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    services = await _load_services(session, ctx.org.id, payload.service_ids)
    counter = Counter(org_id=ctx.org.id, name=payload.name.strip(), is_open=payload.is_open)
    counter.services = services
    session.add(counter)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A counter with that name already exists")
    audit(
        session,
        ctx.org.id,
        ctx.user,
        "counter.created",
        "counter",
        str(counter.id),
        {"name": counter.name},
    )
    await session.commit()
    await session.refresh(counter)
    return counter


@router.patch("/{counter_id}", response_model=CounterOut)
async def update_counter(
    counter_id: uuid.UUID,
    payload: CounterUpdate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    counter = await session.get(Counter, counter_id)
    if counter is None or counter.org_id != ctx.org.id:
        raise HTTPException(404, "Counter not found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"]:
        counter.name = data.pop("name").strip()
    if "is_open" in data:
        counter.is_open = bool(data.pop("is_open"))
    if payload.service_ids is not None:
        services = await _load_services(session, ctx.org.id, payload.service_ids)
        counter.services = services
    audit(session, ctx.org.id, ctx.user, "counter.updated", "counter", str(counter.id), payload.model_dump(exclude_unset=True))
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A counter with that name already exists")
    await session.refresh(counter)
    return counter


@router.delete("/{counter_id}", status_code=204)
async def delete_counter(
    counter_id: uuid.UUID,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    counter = await session.get(Counter, counter_id)
    if counter is None or counter.org_id != ctx.org.id:
        raise HTTPException(404, "Counter not found")
    used = (
        await session.execute(
            select(func.count(Ticket.id)).where(Ticket.counter_id == counter.id)
        )
    ).scalar_one()
    if int(used or 0) > 0:
        raise HTTPException(
            409, "This counter has ticket history. Close it instead of deleting it."
        )
    active_assignments = (
        await session.execute(
            select(func.count(EmployeeAssignment.id)).where(
                EmployeeAssignment.counter_id == counter.id
            )
        )
    ).scalar_one()
    if int(active_assignments or 0) > 0:
        raise HTTPException(409, "Unassign employees from this counter before deleting it.")
    audit(
        session,
        ctx.org.id,
        ctx.user,
        "counter.deleted",
        "counter",
        str(counter.id),
        {"name": counter.name},
    )
    await session.delete(counter)
    await session.commit()
