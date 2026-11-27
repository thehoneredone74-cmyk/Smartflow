from __future__ import annotations

import uuid
from datetime import timedelta

import httpx
import pytest
from fastapi import WebSocketDisconnect
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Membership, Organization, User
from app.realtime import hub
from app.routers.ws import display_socket, org_socket, ticket_socket
from app.security import ACCESS_COOKIE, create_token

from .conftest import join_ticket, register_org, setup_org, unique
from .test_realtime import FakeSocket


class FakeWebSocket:
    """Minimal stand-in for the Starlette WebSocket interface used by the routes."""

    def __init__(self, cookies: dict | None = None, fail_send: bool = False) -> None:
        self.cookies = cookies or {}
        self.fail_send = fail_send
        self.accepted = False
        self.closed: tuple[int, str | None] | None = None
        self.messages: list[dict] = []
        self.hub_counts_at_receive: dict | None = None

    async def accept(self) -> None:
        self.accepted = True

    async def close(self, code: int = 1000, reason: str | None = None) -> None:
        self.closed = (code, reason)

    async def send_json(self, data: dict) -> None:
        if self.fail_send:
            raise RuntimeError("simulated send failure")
        self.messages.append(data)

    async def receive_text(self) -> str:
        self.hub_counts_at_receive = hub.counts()
        raise WebSocketDisconnect(code=1000)


def token_for(user_id) -> dict:
    token = create_token(uuid.UUID(str(user_id)), "access", timedelta(minutes=30))
    return {ACCESS_COOKIE: token}


async def admin_token(api: httpx.AsyncClient) -> dict:
    me = (await api.get("/api/auth/me")).json()
    return token_for(me["user"]["id"])


async def _set_org_active(slug: str, active: bool) -> None:
    async with SessionLocal() as session:
        org = (
            await session.execute(select(Organization).where(Organization.slug == slug))
        ).scalar_one()
        org.is_active = active
        await session.commit()


# --- Organization route: authentication and authorization ---


async def test_org_no_cookie_rejected(api: httpx.AsyncClient):
    org = await setup_org(api)
    ws = FakeWebSocket(cookies={})
    await org_socket(ws, org["slug"])
    assert ws.closed is not None and ws.closed[0] == 4401
    assert hub.counts()["org"] == 0


async def test_org_invalid_token_rejected(api: httpx.AsyncClient):
    org = await setup_org(api)
    ws = FakeWebSocket(cookies={ACCESS_COOKIE: "not-a-valid-token"})
    await org_socket(ws, org["slug"])
    assert ws.closed is not None and ws.closed[0] == 4401
    assert hub.counts()["org"] == 0


async def test_org_unknown_slug_rejected(api: httpx.AsyncClient):
    await setup_org(api)
    ws = FakeWebSocket()
    await org_socket(ws, unique("missing"))
    assert ws.closed is not None and ws.closed[0] == 4404
    assert hub.counts()["org"] == 0


async def test_org_non_member_rejected(api: httpx.AsyncClient):
    org_a = await setup_org(api)
    await register_org(api, f"Other {unique('z')}")
    ws = FakeWebSocket(cookies=await admin_token(api))
    await org_socket(ws, org_a["slug"])
    assert ws.closed is not None and ws.closed[0] == 4403
    assert hub.counts()["org"] == 0


async def test_org_inactive_membership_rejected(api: httpx.AsyncClient):
    org = await setup_org(api)
    staff_id = uuid.UUID(org["staff"]["id"])
    async with SessionLocal() as session:
        membership = (
            await session.execute(select(Membership).where(Membership.user_id == staff_id))
        ).scalar_one()
        membership.is_active = False
        await session.commit()
    ws = FakeWebSocket(cookies=token_for(staff_id))
    await org_socket(ws, org["slug"])
    assert ws.closed is not None and ws.closed[0] == 4403
    assert hub.counts()["org"] == 0


async def test_org_inactive_user_rejected(api: httpx.AsyncClient):
    org = await setup_org(api)
    staff_id = uuid.UUID(org["staff"]["id"])
    async with SessionLocal() as session:
        user = await session.get(User, staff_id)
        user.is_active = False
        await session.commit()
    ws = FakeWebSocket(cookies=token_for(staff_id))
    await org_socket(ws, org["slug"])
    assert ws.closed is not None and ws.closed[0] == 4401
    assert hub.counts()["org"] == 0


async def test_org_inactive_org_rejected(api: httpx.AsyncClient):
    org = await setup_org(api)
    await _set_org_active(org["slug"], False)
    ws = FakeWebSocket(cookies=await admin_token(api))
    await org_socket(ws, org["slug"])
    assert ws.closed is not None and ws.closed[0] == 4404
    assert hub.counts()["org"] == 0


# --- Organization route: lifecycle ---


async def test_org_authorized_connects_and_cleans_up(api: httpx.AsyncClient):
    org = await setup_org(api)
    ws = FakeWebSocket(cookies=await admin_token(api))
    await org_socket(ws, org["slug"])
    assert ws.closed is None
    assert ws.messages[0]["type"] == "connected"
    assert ws.messages[0]["channel"] == "org"
    assert ws.messages[0]["role"] == "owner"
    assert ws.hub_counts_at_receive["org"] == 1
    assert hub.counts()["org"] == 0


async def test_org_initial_send_failure_cleans_up(api: httpx.AsyncClient):
    org = await setup_org(api)
    ws = FakeWebSocket(cookies=await admin_token(api), fail_send=True)
    with pytest.raises(RuntimeError):
        await org_socket(ws, org["slug"])
    assert hub.counts()["org"] == 0


# --- Ticket route (public) ---


async def test_ticket_invalid_token_rejected(api: httpx.AsyncClient):
    await setup_org(api)
    ws = FakeWebSocket()
    await ticket_socket(ws, "nonexistent-tracking-token")
    assert ws.closed is not None and ws.closed[0] == 4404
    assert hub.counts()["ticket"] == 0


async def test_ticket_valid_connects_and_cleans_up(api: httpx.AsyncClient):
    org = await setup_org(api)
    joined = await join_ticket(api, org["slug"], org["services"][0]["id"])
    ws = FakeWebSocket()
    await ticket_socket(ws, joined["tracking_token"])
    assert ws.closed is None
    assert ws.messages[0]["type"] == "ticket.updated"
    assert ws.messages[0]["ticket"]["number"] == joined["ticket"]["number"]
    assert ws.hub_counts_at_receive["ticket"] == 1
    assert hub.counts()["ticket"] == 0


async def test_ticket_initial_send_failure_cleans_up(api: httpx.AsyncClient):
    org = await setup_org(api)
    joined = await join_ticket(api, org["slug"], org["services"][0]["id"])
    ws = FakeWebSocket(fail_send=True)
    with pytest.raises(RuntimeError):
        await ticket_socket(ws, joined["tracking_token"])
    assert hub.counts()["ticket"] == 0


# --- Display route (public) ---


async def test_display_unknown_slug_rejected(api: httpx.AsyncClient):
    await setup_org(api)
    ws = FakeWebSocket()
    await display_socket(ws, unique("missing"))
    assert ws.closed is not None and ws.closed[0] == 4404
    assert hub.counts()["display"] == 0


async def test_display_inactive_org_rejected(api: httpx.AsyncClient):
    org = await setup_org(api)
    await _set_org_active(org["slug"], False)
    ws = FakeWebSocket()
    await display_socket(ws, org["slug"])
    assert ws.closed is not None and ws.closed[0] == 4404
    assert hub.counts()["display"] == 0


async def test_display_public_connects_and_cleans_up(api: httpx.AsyncClient):
    org = await setup_org(api)
    ws = FakeWebSocket()
    await display_socket(ws, org["slug"])
    assert ws.closed is None
    assert ws.messages[0]["type"] == "display.updated"
    assert ws.messages[0]["payload"]["org"]["slug"] == org["slug"]
    assert ws.hub_counts_at_receive["display"] == 1
    assert hub.counts()["display"] == 0


async def test_display_initial_send_failure_cleans_up(api: httpx.AsyncClient):
    org = await setup_org(api)
    ws = FakeWebSocket(fail_send=True)
    with pytest.raises(RuntimeError):
        await display_socket(ws, org["slug"])
    assert hub.counts()["display"] == 0


# --- Cross-organization isolation ---


async def test_cross_org_isolation(api: httpx.AsyncClient):
    org_a = await setup_org(api)
    token_a = await admin_token(api)
    org_b_info = await register_org(api, f"Other {unique('z')}")
    slug_b = org_b_info["slug"]

    ws = FakeWebSocket(cookies=token_a)
    await org_socket(ws, slug_b)
    assert ws.closed is not None and ws.closed[0] == 4403

    async with SessionLocal() as session:
        org_a_row = (
            await session.execute(select(Organization).where(Organization.slug == org_a["slug"]))
        ).scalar_one()
        org_b_row = (
            await session.execute(select(Organization).where(Organization.slug == slug_b))
        ).scalar_one()

    socket_a = FakeSocket()
    await hub.connect("org", str(org_a_row.id), socket_a)
    try:
        await hub.publish_org(org_b_row.id, {"type": "queue.updated", "service_ids": []})
        assert socket_a.messages == []
        await hub.publish_org(org_a_row.id, {"type": "queue.updated", "service_ids": []})
        assert len(socket_a.messages) == 1
    finally:
        await hub.disconnect("org", str(org_a_row.id), socket_a)