from __future__ import annotations

import httpx

from .conftest import login, register_org, setup_org, unique


async def test_register_login_logout(api: httpx.AsyncClient):
    info = await register_org(api, "Northwind Clinic")
    me = await api.get("/api/auth/me")
    assert me.status_code == 200
    body = me.json()
    assert body["user"]["email"] == info["email"]
    assert body["organizations"][0]["slug"] == info["slug"]
    assert body["organizations"][0]["role"] == "owner"

    logout = await api.post("/api/auth/logout")
    assert logout.status_code == 200
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_duplicate_email_rejected(api: httpx.AsyncClient):
    info = await register_org(api, "First Org")
    response = await api.post(
        "/api/auth/register",
        json={
            "org_name": "Second Org",
            "admin_name": "Someone",
            "email": info["email"],
            "password": "SecurePass123",
            "timezone": "UTC",
        },
    )
    assert response.status_code == 409


async def test_invalid_credentials(api: httpx.AsyncClient):
    info = await register_org(api, "Bad Login Org")
    response = await api.post(
        "/api/auth/login", json={"email": info["email"], "password": "WrongPassword1"}
    )
    assert response.status_code == 401


async def test_password_is_hashed_in_database(api: httpx.AsyncClient):
    info = await register_org(api, "Hash Check Org")
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import User

    async with SessionLocal() as session:
        rows = (await session.execute(select(User))).scalars().all()
        user = next(u for u in rows if u.email == info["email"])
        assert user.password_hash.startswith("scrypt$")
        assert info["password"] not in user.password_hash


async def test_tenant_isolation(api: httpx.AsyncClient):
    first = await register_org(api, "Tenant One")
    second = await register_org(api, "Tenant Two")
    assert first["slug"] != second["slug"]

    # The same browser session is now Tenant Two's admin; Tenant One must be inaccessible.
    response = await api.get(f"/api/orgs/{first['slug']}/dashboard")
    assert response.status_code == 403

    services = await api.get(f"/api/orgs/{second['slug']}/services")
    assert services.status_code == 200
    assert services.json() == []


async def test_staff_cannot_use_admin_endpoints(api: httpx.AsyncClient):
    org = await setup_org(api)
    admin_info = await api.get("/api/auth/me")
    assert admin_info.status_code == 200

    from app.main import app

    staff_client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
    try:
        await login(staff_client, org["staff_email"], org["staff_password"])
        response = await staff_client.get(f"/api/orgs/{org['slug']}/employees")
        assert response.status_code == 403
        response = await staff_client.post(
            f"/api/orgs/{org['slug']}/services",
            json={"name": "Unauthorized", "prefix": "Z"},
        )
        assert response.status_code == 403
        state = await staff_client.get(f"/api/orgs/{org['slug']}/staff/state")
        assert state.status_code == 200
        assert len(state.json()["counters"]) == 1
    finally:
        await staff_client.aclose()


async def test_unknown_organization_returns_404(api: httpx.AsyncClient):
    response = await api.get(f"/api/public/orgs/{unique('missing')}")
    assert response.status_code == 404
