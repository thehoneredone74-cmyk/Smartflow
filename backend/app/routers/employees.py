from __future__ import annotations

import uuid
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..deps import OrgContext, admin_context
from ..models import (
    ROLE_ADMIN,
    ROLE_OWNER,
    ROLE_STAFF,
    Counter,
    EmployeeAssignment,
    Membership,
    Notification,
    User,
)
from ..schemas import EmployeeCreate, EmployeeOut, EmployeeUpdate
from ..security import hash_password
from ..services.queue import audit

router = APIRouter(prefix="/api/orgs/{slug}/employees", tags=["Employees"])


def _employee(membership: Membership, counter_ids: list[uuid.UUID]) -> dict:
    user = membership.user
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": membership.role,
        "is_active": user.is_active and membership.is_active,
        "counter_ids": counter_ids,
        "created_at": (user.created_at.isoformat() + "Z") if user.created_at else None,
    }


async def _assignments_map(session: AsyncSession, org_id: uuid.UUID):
    rows = (
        await session.execute(
            select(EmployeeAssignment).where(EmployeeAssignment.org_id == org_id)
        )
    ).scalars().all()
    mapping: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for row in rows:
        mapping[row.user_id].append(row.counter_id)
    return mapping, rows


async def _counter_names(session: AsyncSession, org_id: uuid.UUID) -> dict[uuid.UUID, str]:
    rows = (
        await session.execute(select(Counter).where(Counter.org_id == org_id))
    ).scalars().all()
    return {row.id: row.name for row in rows}


@router.get("", response_model=list[EmployeeOut])
async def list_employees(
    ctx: OrgContext = Depends(admin_context), session: AsyncSession = Depends(get_session)
):
    memberships = (
        await session.execute(
            select(Membership).where(Membership.org_id == ctx.org.id).order_by(Membership.created_at)
        )
    ).scalars().all()
    mapping, _ = await _assignments_map(session, ctx.org.id)
    return [_employee(m, mapping.get(m.user_id, [])) for m in memberships]


@router.post("", response_model=EmployeeOut, status_code=201)
async def create_employee(
    payload: EmployeeCreate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    email = payload.email.lower().strip()
    existing = (
        await session.execute(select(User).where(User.email == email))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(409, "A user with this email already exists on SmartFlow")

    counters = (
        await session.execute(
            select(Counter).where(Counter.org_id == ctx.org.id, Counter.id.in_(payload.counter_ids))
        )
    ).scalars().all() if payload.counter_ids else []
    if len(counters) != len(set(payload.counter_ids)):
        raise HTTPException(400, "One or more counters do not belong to this organization")
    if payload.role == ROLE_STAFF and not counters:
        raise HTTPException(400, "Assign at least one counter to a staff member")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
    )
    session.add(user)
    await session.flush()
    membership = Membership(org_id=ctx.org.id, user_id=user.id, role=payload.role)
    session.add(membership)
    for counter in counters:
        session.add(
            EmployeeAssignment(org_id=ctx.org.id, user_id=user.id, counter_id=counter.id)
        )
        session.add(
            Notification(
                org_id=ctx.org.id,
                user_id=user.id,
                type="assignment",
                title="Counter assignment",
                body=f"You have been assigned to {counter.name}.",
            )
        )
    audit(
        session,
        ctx.org.id,
        ctx.user,
        "employee.created",
        "user",
        str(user.id),
        {"email": email, "role": payload.role, "counters": [c.name for c in counters]},
    )
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "This employee could not be created")
    await session.refresh(membership)
    return _employee(membership, [c.id for c in counters])


@router.patch("/{user_id}", response_model=EmployeeOut)
async def update_employee(
    user_id: uuid.UUID,
    payload: EmployeeUpdate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    user = await session.get(User, user_id)
    membership = (
        await session.execute(
            select(Membership).where(
                Membership.org_id == ctx.org.id, Membership.user_id == user_id
            )
        )
    ).scalar_one_or_none()
    if user is None or membership is None:
        raise HTTPException(404, "Employee not found")
    if membership.role == ROLE_OWNER:
        raise HTTPException(403, "The organization owner cannot be modified here")
    if user.id == ctx.user.id:
        raise HTTPException(400, "You cannot modify your own membership")

    data = payload.model_dump(exclude_unset=True)

    other_org_count = int(
        (
            await session.execute(
                select(func.count(Membership.id)).where(
                    Membership.user_id == user_id,
                    Membership.org_id != ctx.org.id,
                    Membership.is_active.is_(True),
                )
            )
        ).scalar_one()
    )
    is_multi_org = other_org_count > 0

    if "full_name" in data and data["full_name"]:
        if is_multi_org:
            raise HTTPException(403, "Cannot modify global profile of a user who belongs to other organizations")
        user.full_name = data["full_name"].strip()
    if data.get("password"):
        if is_multi_org:
            raise HTTPException(403, "Cannot change password of a user who belongs to other organizations")
        user.password_hash = hash_password(data["password"])
    if data.get("role") in (ROLE_STAFF, ROLE_ADMIN):
        membership.role = data["role"]
    if "is_active" in data:
        membership.is_active = bool(data["is_active"])

    mapping, _ = await _assignments_map(session, ctx.org.id)
    current_counter_ids = set(mapping.get(user_id, []))
    new_counter_ids = current_counter_ids
    if payload.counter_ids is not None:
        new_counter_ids = set(payload.counter_ids)
        if new_counter_ids:
            counters = (
                await session.execute(
                    select(Counter).where(
                        Counter.org_id == ctx.org.id, Counter.id.in_(new_counter_ids)
                    )
                )
            ).scalars().all()
            if len(counters) != len(new_counter_ids):
                raise HTTPException(400, "One or more counters do not belong to this organization")
        if membership.role == ROLE_STAFF and not new_counter_ids:
            raise HTTPException(400, "Assign at least one counter to a staff member")
        if new_counter_ids:
            await session.execute(
                EmployeeAssignment.__table__.delete().where(
                    EmployeeAssignment.org_id == ctx.org.id,
                    EmployeeAssignment.user_id == user_id,
                    EmployeeAssignment.counter_id.notin_(new_counter_ids),
                )
            )
        else:
            await session.execute(
                EmployeeAssignment.__table__.delete().where(
                    EmployeeAssignment.org_id == ctx.org.id,
                    EmployeeAssignment.user_id == user_id,
                )
            )
        for counter_id in new_counter_ids - current_counter_ids:
            session.add(
                EmployeeAssignment(org_id=ctx.org.id, user_id=user_id, counter_id=counter_id)
            )
        names = await _counter_names(session, ctx.org.id)
        for counter_id in new_counter_ids - current_counter_ids:
            session.add(
                Notification(
                    org_id=ctx.org.id,
                    user_id=user_id,
                    type="assignment",
                    title="Counter assignment",
                    body=f"You have been assigned to {names.get(counter_id, 'a counter')}.",
                )
            )

    if membership.role == ROLE_STAFF and not new_counter_ids:
        raise HTTPException(400, "Assign at least one counter to a staff member")
    if payload.is_active is False:
        await session.execute(
            EmployeeAssignment.__table__.delete().where(
                EmployeeAssignment.org_id == ctx.org.id,
                EmployeeAssignment.user_id == user_id,
            )
        )
        new_counter_ids = set()

    audit(
        session,
        ctx.org.id,
        ctx.user,
        "employee.updated",
        "user",
        str(user.id),
        {key: value for key, value in data.items() if key != "password"},
    )
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "This change conflicts with an existing record")
    await session.refresh(membership)
    return _employee(membership, sorted(new_counter_ids, key=str))
