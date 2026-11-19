from __future__ import annotations

import httpx

from app.main import app

from .conftest import join_ticket, login, setup_org


async def test_ticket_numbering_and_positions(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]

    first = await join_ticket(api, org["slug"], service_id)
    second = await join_ticket(api, org["slug"], service_id)
    third = await join_ticket(api, org["slug"], service_id)

    numbers = [first["ticket"]["number"], second["ticket"]["number"], third["ticket"]["number"]]
    assert numbers == ["A001", "A002", "A003"]
    assert first["ticket"]["position"] == 1
    assert second["ticket"]["position"] == 2
    assert third["ticket"]["position"] == 3
    assert len({item["tracking_token"] for item in (first, second, third)}) == 3

    fetched = await api.get(f"/api/public/tickets/{second['tracking_token']}")
    assert fetched.status_code == 200
    assert fetched.json()["people_ahead"] == 1
    assert fetched.json()["can_cancel"] is True


async def test_full_staff_flow(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]
    counter_id = org["counters"][0]["id"]
    joined = await join_ticket(api, org["slug"], service_id, customer_name="Ada")
    token = joined["tracking_token"]

    staff = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
    try:
        await login(staff, org["staff_email"], org["staff_password"])
        called = await staff.post(
            f"/api/orgs/{org['slug']}/staff/call-next", json={"counter_id": counter_id}
        )
        assert called.status_code == 200, called.text
        ticket = called.json()["ticket"]
        assert ticket["number"] == "A001"
        assert ticket["status"] == "called"
        assert ticket["counter"]["name"] == "Counter 1"

        tracking = await api.get(f"/api/public/tickets/{token}")
        assert tracking.json()["status"] == "called"
        assert tracking.json()["counter"]["name"] == "Counter 1"

        assert (await staff.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket['id']}/recall")).status_code == 200
        assert (await staff.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket['id']}/start")).status_code == 200
        completed = await staff.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket['id']}/complete")
        assert completed.status_code == 200
        assert completed.json()["ticket"]["status"] == "completed"

        dashboard = await api.get(f"/api/orgs/{org['slug']}/dashboard")
        metrics = dashboard.json()["metrics"]
        assert metrics["served_today"] == 1
        assert metrics["tokens_today"] == 1
        assert metrics["completion_rate"] == 100.0
    finally:
        await staff.aclose()


async def test_invalid_state_transitions(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]
    joined = await join_ticket(api, org["slug"], service_id)
    ticket_id = joined["ticket"]["id"]

    response = await api.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket_id}/complete")
    assert response.status_code == 409
    response = await api.post(f"/api/orgs/{org['slug']}/staff/tickets/{ticket_id}/start")
    assert response.status_code == 409


async def test_priority_ordering(api: httpx.AsyncClient):
    org = await setup_org(api)
    pharmacy_id = org["services"][1]["id"]
    counter2 = org["counters"][1]["id"]

    await join_ticket(api, org["slug"], pharmacy_id, customer_name="Normal")
    priority = await join_ticket(api, org["slug"], pharmacy_id, priority="priority", customer_name="Priority")

    response = await api.post(
        f"/api/orgs/{org['slug']}/staff/call-next",
        json={"counter_id": counter2, "service_id": pharmacy_id},
    )
    assert response.status_code == 200, response.text
    assert response.json()["ticket"]["number"] == priority["ticket"]["number"]


async def test_priority_not_allowed_on_service(api: httpx.AsyncClient):
    org = await setup_org(api)
    response = await api.post(
        f"/api/public/orgs/{org['slug']}/tickets",
        json={"service_id": org["services"][0]["id"], "priority": "priority"},
    )
    assert response.status_code == 400


async def test_customer_cancel_and_transfer(api: httpx.AsyncClient):
    org = await setup_org(api)
    first_service = org["services"][0]
    second_service = org["services"][1]
    counter_id = org["counters"][0]["id"]
    first = await join_ticket(api, org["slug"], first_service["id"])
    second = await join_ticket(api, org["slug"], first_service["id"])

    cancelled = await api.post(f"/api/public/tickets/{first['tracking_token']}/cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["can_cancel"] is False
    again = await api.post(f"/api/public/tickets/{first['tracking_token']}/cancel")
    assert again.status_code == 409

    called = await api.post(
        f"/api/orgs/{org['slug']}/staff/call-next", json={"counter_id": counter_id}
    )
    assert called.status_code == 200, called.text
    called_ticket = called.json()["ticket"]
    assert called_ticket["number"] == second["ticket"]["number"]

    transferred = await api.post(
        f"/api/orgs/{org['slug']}/staff/tickets/{called_ticket['id']}/transfer",
        json={"service_id": second_service["id"]},
    )
    assert transferred.status_code == 200, transferred.text
    assert transferred.json()["ticket"]["number"] == "B001"
    assert transferred.json()["ticket"]["status"] == "waiting"
    assert transferred.json()["ticket"]["counter"] is None


async def test_skip_marks_no_show(api: httpx.AsyncClient):
    org = await setup_org(api)
    joined = await join_ticket(api, org["slug"], org["services"][0]["id"])
    await api.post(
        f"/api/orgs/{org['slug']}/staff/call-next",
        json={"counter_id": org["counters"][0]["id"]},
    )
    response = await api.post(
        f"/api/orgs/{org['slug']}/staff/tickets/{joined['ticket']['id']}/skip",
        json={"reason": "did not respond"},
    )
    assert response.status_code == 200
    assert response.json()["ticket"]["status"] == "no_show"
    dashboard = await api.get(f"/api/orgs/{org['slug']}/dashboard")
    assert dashboard.json()["metrics"]["no_show_today"] == 1
