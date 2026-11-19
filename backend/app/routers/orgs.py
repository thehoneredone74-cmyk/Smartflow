from __future__ import annotations

import uuid
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..deps import OrgContext, admin_context, staff_context
from ..models import (
    AuditLog,
    Notification,
    OperatingHours,
    Organization,
    QueueConfiguration,
)
from ..schemas import (
    OperatingHoursUpdate,
    OrganizationUpdate,
    OrgOut,
    SettingsUpdate,
)
from ..services.analytics import analytics_overview, counter_performance, daily_trend
from ..services.queue import audit, get_config
from ..utils import utcnow

router = APIRouter(prefix="/api/orgs/{slug}", tags=["Organization"])


async def _settings_payload(session: AsyncSession, org_id: uuid.UUID) -> dict:
    config = await get_config(session, org_id)
    return {
        "almost_turn_threshold": config.almost_turn_threshold,
        "alert_threshold": config.alert_threshold,
        "eta_history_days": config.eta_history_days,
        "priority_enabled": config.priority_enabled,
        "allow_public_cancel": config.allow_public_cancel,
    }


async def _hours_payload(session: AsyncSession, org_id: uuid.UUID) -> list[dict]:
    rows = (
        await session.execute(
            select(OperatingHours).where(OperatingHours.org_id == org_id).order_by(OperatingHours.weekday)
        )
    ).scalars().all()
    return [
        {
            "weekday": row.weekday,
            "open_time": row.open_time,
            "close_time": row.close_time,
            "is_closed": row.is_closed,
        }
        for row in rows
    ]


@router.get("")
async def get_organization(ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)):
    return {
        "organization": OrgOut.model_validate(ctx.org).model_dump(mode="json"),
        "settings": await _settings_payload(session, ctx.org.id),
        "operating_hours": await _hours_payload(session, ctx.org.id),
        "role": ctx.role,
    }


@router.patch("")
async def update_organization(
    payload: OrganizationUpdate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    data = payload.model_dump(exclude_unset=True)
    if "timezone" in data and data["timezone"]:
        try:
            ZoneInfo(data["timezone"])
        except Exception:
            raise HTTPException(400, "Unknown timezone")
    if "name" in data and data["name"]:
        data["name"] = data["name"].strip()
    for key, value in data.items():
        setattr(ctx.org, key, value)
    audit(session, ctx.org.id, ctx.user, "organization.updated", "organization", str(ctx.org.id), data)
    await session.commit()
    return {"organization": OrgOut.model_validate(ctx.org).model_dump(mode="json")}


@router.get("/settings")
async def get_settings(ctx: OrgContext = Depends(admin_context), session: AsyncSession = Depends(get_session)):
    return {
        "settings": await _settings_payload(session, ctx.org.id),
        "operating_hours": await _hours_payload(session, ctx.org.id),
    }


@router.put("/settings")
async def update_settings(
    payload: SettingsUpdate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    config = await get_config(session, ctx.org.id)
    for key, value in payload.model_dump().items():
        setattr(config, key, value)
    audit(session, ctx.org.id, ctx.user, "settings.updated", "queue_configuration", str(ctx.org.id))
    await session.commit()
    return {"settings": payload.model_dump()}


@router.put("/operating-hours")
async def update_operating_hours(
    payload: OperatingHoursUpdate,
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    existing = (
        await session.execute(select(OperatingHours).where(OperatingHours.org_id == ctx.org.id))
    ).scalars().all()
    by_weekday = {row.weekday: row for row in existing}
    for day in payload.days:
        row = by_weekday.get(day.weekday)
        if row is None:
            row = OperatingHours(org_id=ctx.org.id, weekday=day.weekday)
            session.add(row)
        row.open_time = day.open_time
        row.close_time = day.close_time
        row.is_closed = day.is_closed
    audit(session, ctx.org.id, ctx.user, "hours.updated", "operating_hours", str(ctx.org.id))
    await session.commit()
    return {"operating_hours": await _hours_payload(session, ctx.org.id)}


@router.get("/dashboard")
async def dashboard(
    days: int = Query(default=1, ge=1, le=90),
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    return await analytics_overview(session, ctx.org, days)


@router.get("/analytics")
async def analytics(
    days: int = Query(default=7, ge=1, le=90),
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    overview = await analytics_overview(session, ctx.org, days)
    overview["counters"] = await counter_performance(session, ctx.org, days)
    overview["daily"] = await daily_trend(session, ctx.org, min(days, 30))
    return overview


@router.get("/audit")
async def audit_log(
    limit: int = Query(default=50, ge=1, le=200),
    ctx: OrgContext = Depends(admin_context),
    session: AsyncSession = Depends(get_session),
):
    rows = (
        await session.execute(
            select(AuditLog)
            .where(AuditLog.org_id == ctx.org.id)
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    return [
        {
            "id": str(row.id),
            "action": row.action,
            "actor": row.actor_name,
            "entity_type": row.entity_type,
            "entity_id": row.entity_id,
            "meta": row.meta,
            "created_at": row.created_at.isoformat() + "Z",
        }
        for row in rows
    ]


@router.get("/notifications")
async def notifications(
    ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)
):
    rows = (
        await session.execute(
            select(Notification)
            .where(Notification.org_id == ctx.org.id, Notification.user_id == ctx.user.id)
            .order_by(Notification.created_at.desc())
            .limit(30)
        )
    ).scalars().all()
    unread = (
        await session.execute(
            select(func.count(Notification.id)).where(
                Notification.org_id == ctx.org.id,
                Notification.user_id == ctx.user.id,
                Notification.read_at.is_(None),
            )
        )
    ).scalar_one()
    return {
        "unread": int(unread or 0),
        "items": [
            {
                "id": str(row.id),
                "type": row.type,
                "title": row.title,
                "body": row.body,
                "read": row.read_at is not None,
                "created_at": row.created_at.isoformat() + "Z",
            }
            for row in rows
        ],
    }


@router.post("/notifications/{notification_id}/read")
async def read_notification(
    notification_id: uuid.UUID,
    ctx: OrgContext = Depends(staff_context),
    session: AsyncSession = Depends(get_session),
):
    row = await session.get(Notification, notification_id)
    if row is None or row.org_id != ctx.org.id or row.user_id != ctx.user.id:
        raise HTTPException(404, "Notification not found")
    if row.read_at is None:
        row.read_at = utcnow()
        await session.commit()
    return {"ok": True}


@router.post("/notifications/read-all")
async def read_all_notifications(
    ctx: OrgContext = Depends(staff_context), session: AsyncSession = Depends(get_session)
):
    rows = (
        await session.execute(
            select(Notification).where(
                Notification.org_id == ctx.org.id,
                Notification.user_id == ctx.user.id,
                Notification.read_at.is_(None),
            )
        )
    ).scalars().all()
    for row in rows:
        row.read_at = utcnow()
    await session.commit()
    return {"ok": True, "count": len(rows)}
