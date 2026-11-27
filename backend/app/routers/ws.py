from __future__ import annotations

import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from ..db import SessionLocal
from ..models import Membership, Organization, Ticket, User
from ..realtime import hub
from ..security import ACCESS_COOKIE, decode_token
from ..services import queue as queue_service

router = APIRouter(tags=["Realtime"])


@router.websocket("/ws/org/{slug}")
async def org_socket(ws: WebSocket, slug: str):
    await ws.accept()
    async with SessionLocal() as session:
        org = (
            await session.execute(
                select(Organization).where(Organization.slug == slug.lower())
            )
        ).scalar_one_or_none()
        if org is None or not org.is_active:
            await ws.close(code=4404, reason="Organization not found")
            return
        token = ws.cookies.get(ACCESS_COOKIE)
        user_id = decode_token(token, "access") if token else None
        if user_id is None:
            await ws.close(code=4401, reason="Authentication required")
            return
        user = await session.get(User, user_id)
        if user is None or not user.is_active:
            await ws.close(code=4401, reason="Account is inactive")
            return
        membership = (
            await session.execute(
                select(Membership).where(
                    Membership.org_id == org.id,
                    Membership.user_id == user_id,
                    Membership.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if membership is None:
            await ws.close(code=4403, reason="Not a member of this organization")
            return
        org_id = org.id
        role = membership.role

    await hub.connect("org", str(org_id), ws)
    try:
        await ws.send_json({"type": "connected", "channel": "org", "role": role})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await hub.disconnect("org", str(org_id), ws)


@router.websocket("/ws/ticket/{token}")
async def ticket_socket(ws: WebSocket, token: str):
    await ws.accept()
    async with SessionLocal() as session:
        ticket = (
            await session.execute(select(Ticket).where(Ticket.tracking_token == token))
        ).scalar_one_or_none()
        if ticket is None:
            await ws.close(code=4404, reason="Ticket not found")
            return
        org = ticket.organization
        config = await queue_service.get_config(session, org.id)
        snapshot = await queue_service.build_snapshot(session, org, ticket, config)
        ticket_id = ticket.id

    await hub.connect("ticket", str(ticket_id), ws)
    try:
        await ws.send_json({"type": "ticket.updated", "ticket": snapshot})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await hub.disconnect("ticket", str(ticket_id), ws)


@router.websocket("/ws/display/{slug}")
async def display_socket(ws: WebSocket, slug: str):
    await ws.accept()
    async with SessionLocal() as session:
        org = (
            await session.execute(
                select(Organization).where(Organization.slug == slug.lower())
            )
        ).scalar_one_or_none()
        if org is None or not org.is_active:
            await ws.close(code=4404, reason="Organization not found")
            return
        org_id = org.id
        payload = await queue_service.display_payload(session, org)
        payload["org"]["logo_url"] = org.logo_url

    await hub.connect("display", str(org_id), ws)
    try:
        await ws.send_json({"type": "display.updated", "payload": payload})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await hub.disconnect("display", str(org_id), ws)
