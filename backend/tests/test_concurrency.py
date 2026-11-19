from __future__ import annotations

import asyncio

import httpx

from .conftest import join_ticket, login, setup_org


async def test_concurrent_ticket_registration(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]

    responses = await asyncio.gather(
        *[join_ticket(api, org["slug"], service_id) for _ in range(25)]
    )
    assert len(responses) == 25
    numbers = [item["ticket"]["number"] for item in responses]
    assert len(set(numbers)) == 25, f"duplicate ticket numbers: {numbers}"
    assert sorted(numbers) == [f"A{index:03d}" for index in range(1, 26)]

    tracking = responses[0]["tracking_token"]
    snapshot = (await api.get(f"/api/public/tickets/{tracking}")).json()
    assert snapshot["people_ahead"] >= 0
    assert snapshot["position"] <= 25

    from app.db import SessionLocal
    from app.models import STATUS_WAITING, Ticket

    from sqlalchemy import func, select

    async with SessionLocal() as session:
        count = (
            await session.execute(
                select(func.count(Ticket.id)).where(Ticket.status == STATUS_WAITING)
            )
        ).scalar_one()
    assert count == 25


async def test_concurrent_call_next_never_double_assigns(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]
    for _ in range(4):
        await join_ticket(api, org["slug"], service_id)

    counter_a, counter_b = org["counters"][0]["id"], org["counters"][1]["id"]
    results = await asyncio.gather(
        api.post(f"/api/orgs/{org['slug']}/staff/call-next", json={"counter_id": counter_a}),
        api.post(f"/api/orgs/{org['slug']}/staff/call-next", json={"counter_id": counter_b}),
    )
    assert all(response.status_code == 200 for response in results), [r.text for r in results]
    numbers = {response.json()["ticket"]["number"] for response in results}
    assert len(numbers) == 2, f"same ticket assigned twice: {numbers}"

    third = await api.post(
        f"/api/orgs/{org['slug']}/staff/call-next", json={"counter_id": counter_a}
    )
    assert third.status_code == 409
    assert "still active" in third.json()["detail"]

    from app.db import SessionLocal
    from app.models import STATUS_CALLED, Ticket
    from sqlalchemy import func, select

    async with SessionLocal() as session:
        called = (
            await session.execute(
                select(func.count(Ticket.id)).where(Ticket.status == STATUS_CALLED)
            )
        ).scalar_one()
    assert called == 2


async def test_concurrent_staff_completion_is_safe(api: httpx.AsyncClient):
    org = await setup_org(api)
    joined = await join_ticket(api, org["slug"], org["services"][0]["id"])
    called = await api.post(
        f"/api/orgs/{org['slug']}/staff/call-next",
        json={"counter_id": org["counters"][0]["id"]},
    )
    ticket_id = called.json()["ticket"]["id"]
    await api.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket_id}/start")

    results = await asyncio.gather(
        *[
            api.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket_id}/complete")
            for _ in range(3)
        ]
    )
    statuses = sorted(response.status_code for response in results)
    assert statuses.count(200) == 1
    assert statuses.count(409) == 2

    snapshot = (await api.get(f"/api/public/tickets/{joined['tracking_token']}")).json()
    assert snapshot["status"] == "completed"
