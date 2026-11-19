from __future__ import annotations

import json
import uuid

import httpx
from app.realtime import hub
from app.services.queue import build_snapshot, display_payload
from app.db import SessionLocal
from app.models import Organization, Ticket
from sqlalchemy import select

from .conftest import join_ticket, setup_org


class FakeSocket:
    def __init__(self) -> None:
        self.messages: list[dict] = []

    async def send_text(self, text: str) -> None:
        self.messages.append(json.loads(text))


async def test_queue_events_fan_out_to_org_display_and_ticket(api: httpx.AsyncClient):
    org = await setup_org(api)
    me = (await api.get("/api/auth/me")).json()
    org_id = me["organizations"][0]["id"]
    counter_id = org["counters"][0]["id"]

    org_socket = FakeSocket()
    display_socket = FakeSocket()
    await hub.connect("org", org_id, org_socket)
    await hub.connect("display", org_id, display_socket)

    joined = await join_ticket(api, org["slug"], org["services"][0]["id"])
    ticket_id = joined["ticket"]["id"]
    ticket_socket = FakeSocket()
    await hub.connect("ticket", ticket_id, ticket_socket)

    assert any(message["type"] == "queue.updated" for message in org_socket.messages)
    assert any(message["type"] == "display.updated" for message in display_socket.messages)

    called = await api.post(
        f"/api/orgs/{org['slug']}/staff/call-next", json={"counter_id": counter_id}
    )
    assert called.status_code == 200

    updates = [message for message in ticket_socket.messages if message["type"] == "ticket.updated"]
    assert updates, "ticket watcher should receive an update"
    assert updates[-1]["ticket"]["status"] == "called"
    assert updates[-1]["ticket"]["counter"]["name"] == "Counter 1"

    display_payloads = [
        message for message in display_socket.messages if message["type"] == "display.updated"
    ]
    assert display_payloads
    recent = display_payloads[-1]["payload"]["recent"]
    assert any(item["number"] == joined["ticket"]["number"] for item in recent)


async def test_ticket_snapshot_and_display_payload(api: httpx.AsyncClient):
    org = await setup_org(api)
    joined = await join_ticket(api, org["slug"], org["services"][0]["id"])

    async with SessionLocal() as session:
        organization = (
            await session.execute(select(Organization).where(Organization.slug == org["slug"]))
        ).scalar_one()
        ticket = (
            await session.execute(select(Ticket).where(Ticket.id == uuid.UUID(joined["ticket"]["id"])))
        ).scalar_one()
        snapshot = await build_snapshot(session, organization, ticket)
        assert snapshot["number"] == "A001"
        assert snapshot["status"] == "waiting"
        assert snapshot["almost_your_turn"] is True
        assert snapshot["org"]["slug"] == org["slug"]

        display = await display_payload(session, organization)
        assert display["waiting_count"] == 1
        assert display["org"]["name"]
        assert display["recent"] == []
