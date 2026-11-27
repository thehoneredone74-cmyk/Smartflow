from __future__ import annotations

import uuid

import httpx
from sqlalchemy import select

from app.db import SessionLocal
from app.main import app
from app.models import EmployeeAssignment, Membership, Organization, User

from .conftest import login, register_org, setup_org, unique


async def _setup_multi_org(api: httpx.AsyncClient):
    """Org A has a staff employee; the same user is also a staff member of Org B.

    The cross-org membership is inserted directly because the create-employee
    endpoint rejects emails that already exist globally.
    """
    org_a = await setup_org(api)
    staff_user_id = uuid.UUID(org_a["staff"]["id"])

    org_b_info = await register_org(api, f"Clinic {unique('y')}")
    slug_b = org_b_info["slug"]
    counter_b = await api.post(
        f"/api/orgs/{slug_b}/counters",
        json={"name": "Counter B1", "service_ids": []},
    )
    assert counter_b.status_code == 201, counter_b.text
    counter_b_id = uuid.UUID(counter_b.json()["id"])

    async with SessionLocal() as session:
        org_b = (
            await session.execute(select(Organization).where(Organization.slug == slug_b))
        ).scalar_one()
        session.add(
            Membership(org_id=org_b.id, user_id=staff_user_id, role="staff", is_active=True)
        )
        session.add(
            EmployeeAssignment(org_id=org_b.id, user_id=staff_user_id, counter_id=counter_b_id)
        )
        await session.commit()

    return {
        "org_a": org_a,
        "slug_b": slug_b,
        "staff_user_id": staff_user_id,
        "counter_b_id": counter_b_id,
    }


async def test_multi_org_deactivation_does_not_touch_global_user(api: httpx.AsyncClient):
    ctx = await _setup_multi_org(api)
    staff_id = ctx["staff_user_id"]
    slug_b = ctx["slug_b"]

    resp = await api.patch(
        f"/api/orgs/{slug_b}/employees/{staff_id}", json={"is_active": False}
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["is_active"] is False

    async with SessionLocal() as session:
        user = await session.get(User, staff_id)
        assert user.is_active is True

        memberships = (
            await session.execute(select(Membership).where(Membership.user_id == staff_id))
        ).scalars().all()
        by_org = {m.org_id: m for m in memberships}
        org_a = (
            await session.execute(
                select(Organization).where(Organization.slug == ctx["org_a"]["slug"])
            )
        ).scalar_one()
        org_b = (
            await session.execute(select(Organization).where(Organization.slug == slug_b))
        ).scalar_one()
        assert by_org[org_a.id].is_active is True
        assert by_org[org_b.id].is_active is False

    staff_client = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )
    try:
        await login(staff_client, ctx["org_a"]["staff_email"], ctx["org_a"]["staff_password"])
        state = await staff_client.get(f"/api/orgs/{ctx['org_a']['slug']}/staff/state")
        assert state.status_code == 200
    finally:
        await staff_client.aclose()


async def test_multi_org_password_change_rejected(api: httpx.AsyncClient):
    ctx = await _setup_multi_org(api)
    staff_id = ctx["staff_user_id"]

    async with SessionLocal() as session:
        original_hash = (await session.get(User, staff_id)).password_hash

    resp = await api.patch(
        f"/api/orgs/{ctx['slug_b']}/employees/{staff_id}",
        json={"password": "HackedPass123"},
    )
    assert resp.status_code == 403

    async with SessionLocal() as session:
        assert (await session.get(User, staff_id)).password_hash == original_hash


async def test_multi_org_full_name_change_rejected(api: httpx.AsyncClient):
    ctx = await _setup_multi_org(api)
    staff_id = ctx["staff_user_id"]

    async with SessionLocal() as session:
        original_name = (await session.get(User, staff_id)).full_name

    resp = await api.patch(
        f"/api/orgs/{ctx['slug_b']}/employees/{staff_id}",
        json={"full_name": "Hacked Name"},
    )
    assert resp.status_code == 403

    async with SessionLocal() as session:
        assert (await session.get(User, staff_id)).full_name == original_name


async def test_multi_org_role_change_allowed(api: httpx.AsyncClient):
    ctx = await _setup_multi_org(api)
    staff_id = ctx["staff_user_id"]

    resp = await api.patch(
        f"/api/orgs/{ctx['slug_b']}/employees/{staff_id}",
        json={"role": "admin", "counter_ids": []},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["role"] == "admin"


async def test_single_org_deactivation_only_affects_membership(api: httpx.AsyncClient):
    org = await setup_org(api)
    staff_id = uuid.UUID(org["staff"]["id"])

    resp = await api.patch(
        f"/api/orgs/{org['slug']}/employees/{staff_id}", json={"is_active": False}
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["is_active"] is False

    async with SessionLocal() as session:
        user = await session.get(User, staff_id)
        assert user.is_active is True
        membership = (
            await session.execute(
                select(Membership).where(Membership.user_id == staff_id)
            )
        ).scalar_one()
        assert membership.is_active is False


async def test_single_org_password_change_works(api: httpx.AsyncClient):
    org = await setup_org(api)
    staff_id = uuid.UUID(org["staff"]["id"])

    resp = await api.patch(
        f"/api/orgs/{org['slug']}/employees/{staff_id}",
        json={"password": "NewStaffPass123"},
    )
    assert resp.status_code == 200, resp.text

    staff_client = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )
    try:
        await login(staff_client, org["staff_email"], "NewStaffPass123")
    finally:
        await staff_client.aclose()


async def test_single_org_full_name_change_works(api: httpx.AsyncClient):
    org = await setup_org(api)
    staff_id = uuid.UUID(org["staff"]["id"])

    resp = await api.patch(
        f"/api/orgs/{org['slug']}/employees/{staff_id}",
        json={"full_name": "Renamed Staff"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["full_name"] == "Renamed Staff"


async def test_inactive_other_org_membership_treated_as_single_org(api: httpx.AsyncClient):
    ctx = await _setup_multi_org(api)
    staff_id = ctx["staff_user_id"]
    slug_b = ctx["slug_b"]

    async with SessionLocal() as session:
        org_a = (
            await session.execute(
                select(Organization).where(Organization.slug == ctx["org_a"]["slug"])
            )
        ).scalar_one()
        membership_a = (
            await session.execute(
                select(Membership).where(
                    Membership.org_id == org_a.id, Membership.user_id == staff_id
                )
            )
        ).scalar_one()
        membership_a.is_active = False
        await session.commit()

    resp = await api.patch(
        f"/api/orgs/{slug_b}/employees/{staff_id}",
        json={"full_name": "Allowed Rename"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["full_name"] == "Allowed Rename"