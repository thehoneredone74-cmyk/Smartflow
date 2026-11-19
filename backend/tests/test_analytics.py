from __future__ import annotations

import httpx
import pytest

from .conftest import join_ticket, login, setup_org


async def _complete_one(api: httpx.AsyncClient, slug: str, counter_id: str) -> dict:
    called = await api.post(
        f"/api/orgs/{slug}/staff/call-next", json={"counter_id": counter_id}
    )
    assert called.status_code == 200, called.text
    ticket_id = called.json()["ticket"]["id"]
    assert (
        await api.post(f"/api/orgs/{slug}/staff/tickets/{ticket_id}/start")
    ).status_code == 200
    completed = await api.post(f"/api/orgs/{slug}/staff/tickets/{ticket_id}/complete")
    assert completed.status_code == 200, completed.text
    return completed.json()["ticket"]


async def test_dashboard_uses_database_records(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]
    counter_id = org["counters"][0]["id"]
    joined = [await join_ticket(api, org["slug"], service_id) for _ in range(4)]

    first = await _complete_one(api, org["slug"], counter_id)
    second = await _complete_one(api, org["slug"], counter_id)
    assert first["status"] == "completed"
    assert second["status"] == "completed"

    cancelled = await api.post(f"/api/public/tickets/{joined[2]['tracking_token']}/cancel")
    assert cancelled.status_code == 200

    dashboard = (await api.get(f"/api/orgs/{org['slug']}/dashboard")).json()
    metrics = dashboard["metrics"]
    assert metrics["tokens_today"] == 4
    assert metrics["served_today"] == 2
    assert metrics["waiting_now"] == 1
    assert metrics["cancelled_today"] == 1
    assert metrics["completion_rate"] == pytest.approx(66.7, abs=0.1)
    assert metrics["avg_service_minutes"] >= 0

    assert sum(item["count"] for item in dashboard["service_distribution"]) == 4
    assert dashboard["service_distribution"][0]["service"] == "Consultation"
    consultation = next(s for s in dashboard["services"] if s["name"] == "Consultation")
    assert consultation["served"] == 2
    assert consultation["waiting"] == 1
    assert 0 <= consultation["avg_wait_minutes"] < 60

    assert len(dashboard["hourly"]) == 24
    assert sum(row["tokens"] for row in dashboard["hourly"]) == 4
    assert dashboard["recent_activity"], "audit trail should be exposed"


async def test_analytics_endpoints(api: httpx.AsyncClient):
    org = await setup_org(api)
    service_id = org["services"][0]["id"]
    counter_id = org["counters"][0]["id"]
    await join_ticket(api, org["slug"], service_id)
    await join_ticket(api, org["slug"], service_id)
    await _complete_one(api, org["slug"], counter_id)

    response = await api.get(f"/api/orgs/{org['slug']}/analytics?days=7")
    assert response.status_code == 200
    data = response.json()
    assert data["period_days"] == 7
    assert len(data["daily"]) == 7
    assert data["daily"][-1]["tokens"] == 2
    assert data["daily"][-1]["served"] == 1
    counter_stats = data["counters"][0]
    assert counter_stats["counter"] == "Counter 1"
    assert counter_stats["completed"] == 1
    assert len(data["peak_hours"]) >= 1


async def test_audit_log_records_actions(api: httpx.AsyncClient):
    org = await setup_org(api)
    log = await api.get(f"/api/orgs/{org['slug']}/audit?limit=100")
    assert log.status_code == 200
    actions = {row["action"] for row in log.json()}
    assert "service.created" in actions
    assert "counter.created" in actions
    assert "employee.created" in actions
