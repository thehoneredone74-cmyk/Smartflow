from __future__ import annotations

import uuid

import httpx
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Membership, Organization

from .conftest import register_org, unique


async def test_me_empty_when_all_memberships_inactive(api: httpx.AsyncClient):
    await register_org(api, f"Clinic {unique('x')}")
    me = (await api.get("/api/auth/me")).json()
    user_id = uuid.UUID(me["user"]["id"])
    assert len(me["organizations"]) == 1

    async with SessionLocal() as session:
        memberships = (
            await session.execute(select(Membership).where(Membership.user_id == user_id))
        ).scalars().all()
        assert memberships
        for membership in memberships:
            membership.is_active = False
        await session.commit()

    response = await api.get("/api/auth/me")
    assert response.status_code == 200
    body = response.json()
    assert body["organizations"] == []
    assert body["user"]["is_active"] is True


async def test_me_empty_when_organization_inactive(api: httpx.AsyncClient):
    info = await register_org(api, f"Clinic {unique('x')}")
    me = (await api.get("/api/auth/me")).json()
    assert len(me["organizations"]) == 1

    async with SessionLocal() as session:
        org = (
            await session.execute(select(Organization).where(Organization.slug == info["slug"]))
        ).scalar_one()
        org.is_active = False
        await session.commit()

    response = await api.get("/api/auth/me")
    assert response.status_code == 200
    body = response.json()
    assert body["organizations"] == []
    assert body["user"]["is_active"] is True