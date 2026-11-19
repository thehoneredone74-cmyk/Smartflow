import os
import uuid
from pathlib import Path

os.environ.setdefault("ENV", "test")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test_smartflow.db")
os.environ.setdefault("SECRET_KEY", "test-secret-key-not-for-production")
os.environ.setdefault("AUTO_CREATE_TABLES", "true")
os.environ.setdefault("COOKIE_SECURE", "false")

import httpx
import pytest
import pytest_asyncio

TEST_DB = Path("test_smartflow.db")


@pytest_asyncio.fixture(autouse=True)
async def clean_db():
    from app.db import Base, engine

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield
    from app.realtime import hub

    hub._org.clear()
    hub._display.clear()
    hub._tickets.clear()


@pytest_asyncio.fixture
async def api():
    from app.main import app

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


def unique(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


async def register_org(client: httpx.AsyncClient, org_name: str, email: str | None = None):
    email = email or f"{unique('admin')}@example.com"
    response = await client.post(
        "/api/auth/register",
        json={
            "org_name": org_name,
            "admin_name": "Test Admin",
            "email": email,
            "password": "SecurePass123",
            "timezone": "UTC",
        },
    )
    assert response.status_code == 201, response.text
    data = response.json()
    org = data["organizations"][0]
    return {"email": email, "password": "SecurePass123", "slug": org["slug"], "org": data}


async def setup_org(client: httpx.AsyncClient):
    """Registers an org and creates two services, two counters, and a staff login."""
    info = await register_org(client, f"Clinic {unique('x')}")
    slug = info["slug"]
    headers = {"Content-Type": "application/json"}
    services = []
    for name, prefix, priority in [("Consultation", "A", False), ("Pharmacy", "B", True)]:
        response = await client.post(
            f"/api/orgs/{slug}/services",
            json={
                "name": name,
                "prefix": prefix,
                "avg_duration_minutes": 10,
                "allow_priority": priority,
            },
        )
        assert response.status_code == 201, response.text
        services.append(response.json())
    counter = await client.post(
        f"/api/orgs/{slug}/counters",
        json={"name": "Counter 1", "service_ids": [services[0]["id"]]},
    )
    assert counter.status_code == 201, counter.text
    counter2 = await client.post(
        f"/api/orgs/{slug}/counters",
        json={"name": "Counter 2", "service_ids": [services[0]["id"], services[1]["id"]]},
    )
    assert counter2.status_code == 201, counter2.text
    staff_email = f"{unique('staff')}@example.com"
    employee = await client.post(
        f"/api/orgs/{slug}/employees",
        json={
            "full_name": "Test Staff",
            "email": staff_email,
            "password": "StaffPass123",
            "role": "staff",
            "counter_ids": [counter.json()["id"]],
        },
    )
    assert employee.status_code == 201, employee.text
    return {
        "slug": slug,
        "services": services,
        "counters": [counter.json(), counter2.json()],
        "staff_email": staff_email,
        "staff_password": "StaffPass123",
        "staff": employee.json(),
    }


async def login(client: httpx.AsyncClient, email: str, password: str):
    response = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()


async def join_ticket(public: httpx.AsyncClient, slug: str, service_id: str, **extra):
    response = await public.post(
        f"/api/public/orgs/{slug}/tickets", json={"service_id": service_id, **extra}
    )
    assert response.status_code == 201, response.text
    return response.json()
