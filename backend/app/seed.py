from __future__ import annotations

import asyncio
import random
import secrets
from datetime import date, datetime, timedelta

from sqlalchemy import func, select

from .db import SessionLocal, init_db
from .models import (
    ROLE_OWNER,
    ROLE_STAFF,
    STATUS_CALLED,
    STATUS_CANCELLED,
    STATUS_COMPLETED,
    STATUS_NO_SHOW,
    STATUS_SERVING,
    STATUS_WAITING,
    AuditLog,
    Counter,
    EmployeeAssignment,
    Membership,
    OperatingHours,
    Organization,
    QueueConfiguration,
    Service,
    Ticket,
    TicketSequence,
    User,
)
from .security import hash_password
from .utils import local_today, utcnow

DEMO_SLUG = "meridian-bank"
DEMO_ADMIN_EMAIL = "admin@smartflow.demo"
DEMO_ADMIN_PASSWORD = "SmartFlow!2026"
DEMO_STAFF_EMAIL = "staff@smartflow.demo"
DEMO_STAFF_PASSWORD = "StaffFlow!2026"

SERVICE_DEFS = [
    ("General Consultation", "Everyday banking guidance and account support.", "A", 12, False, 0),
    ("Cash Deposit", "Deposits and cash handling at the teller.", "B", 8, False, 1),
    ("Loan Services", "Loan applications, reviews and disbursements.", "C", 20, True, 2),
    ("Account Opening", "New personal and business account onboarding.", "D", 15, False, 3),
    ("Customer Support", "Card issues, disputes and general assistance.", "E", 6, False, 4),
]


async def seed() -> None:
    await init_db()
    async with SessionLocal() as session:
        existing = await session.execute(select(Organization).where(Organization.slug == DEMO_SLUG))
        if existing.scalar_one_or_none() is not None:
            print(f"Demo organization '{DEMO_SLUG}' already exists — skipping seed.")
            return

        org = Organization(
            slug=DEMO_SLUG,
            name="Meridian Bank",
            description="A full-service retail bank serving people and businesses since 1994.",
            contact_email="hello@meridian.example",
            contact_phone="+1 (555) 010-2400",
            address="88 Harbor Street, Downtown",
            timezone="UTC",
        )
        session.add(org)
        await session.flush()

        admin = User(
            email=DEMO_ADMIN_EMAIL,
            full_name="Amina Okafor",
            password_hash=hash_password(DEMO_ADMIN_PASSWORD),
        )
        staff = User(
            email=DEMO_STAFF_EMAIL,
            full_name="Daniel Mensah",
            password_hash=hash_password(DEMO_STAFF_PASSWORD),
        )
        session.add_all([admin, staff])
        await session.flush()
        session.add(Membership(org_id=org.id, user_id=admin.id, role=ROLE_OWNER))
        session.add(Membership(org_id=org.id, user_id=staff.id, role=ROLE_STAFF))
        session.add(QueueConfiguration(org_id=org.id, almost_turn_threshold=2, alert_threshold=15))
        for weekday in range(7):
            session.add(
                OperatingHours(
                    org_id=org.id,
                    weekday=weekday,
                    open_time="08:00",
                    close_time="17:00",
                    is_closed=weekday == 6,
                )
            )

        services: list[Service] = []
        for name, description, prefix, duration, priority, order in SERVICE_DEFS:
            service = Service(
                org_id=org.id,
                name=name,
                description=description,
                prefix=prefix,
                avg_duration_minutes=duration,
                allow_priority=priority,
                sort_order=order,
            )
            session.add(service)
            services.append(service)
        await session.flush()

        counter_defs = [
            ("Counter 1", [0, 1], True),
            ("Counter 2", [2, 3], True),
            ("Counter 3", [1, 4], True),
            ("Counter 4", [0, 4], False),
        ]
        counters: list[Counter] = []
        for name, service_indexes, is_open in counter_defs:
            counter = Counter(org_id=org.id, name=name, is_open=is_open)
            counter.services = [services[i] for i in service_indexes]
            session.add(counter)
            counters.append(counter)
        await session.flush()

        session.add(EmployeeAssignment(org_id=org.id, user_id=staff.id, counter_id=counters[0].id))
        session.add(EmployeeAssignment(org_id=org.id, user_id=staff.id, counter_id=counters[2].id))

        rng = random.Random(42)
        now = utcnow()
        today = local_today(org.timezone)
        weights = [0.34, 0.24, 0.13, 0.14, 0.15]
        staff_pool = [staff, admin]
        today_last: dict[int, int] = {i: 0 for i in range(len(services))}

        def make_ticket(
            service_index: int,
            sequence: int,
            created_at: datetime,
            status: str,
            called_at: datetime | None,
            served_at: datetime | None,
            completed_at: datetime | None,
            counter: Counter | None,
            priority: int = 0,
            service_day: date | None = None,
        ) -> Ticket:
            service = services[service_index]
            return Ticket(
                org_id=org.id,
                service_id=service.id,
                counter_id=counter.id if counter else None,
                number=f"{service.prefix}{sequence:03d}",
                service_day=service_day or today_of(created_at),
                priority=priority,
                status=status,
                tracking_token=secrets.token_urlsafe(24),
                source="online",
                created_at=created_at,
                called_at=called_at,
                serving_started_at=served_at,
                completed_at=completed_at,
                closed_at=completed_at
                if status in (STATUS_COMPLETED, STATUS_CANCELLED, STATUS_NO_SHOW)
                else None,
                served_by_user_id=rng.choice(staff_pool).id if called_at else None,
            )

        def today_of(value: datetime) -> date:
            return value.date()

        # Historical tickets across the last 27 days (deterministic).
        for offset in range(27, 0, -1):
            day = today - timedelta(days=offset)
            weekday_factor = 0.75 if day.weekday() >= 5 else 1.0
            volume = int((62 + rng.randint(-12, 22)) * weekday_factor)
            sequences = {i: 0 for i in range(len(services))}
            for _ in range(volume):
                service_index = rng.choices(range(len(services)), weights=weights)[0]
                sequences[service_index] += 1
                base = datetime(day.year, day.month, day.day, 8, 0) + timedelta(
                    minutes=rng.randint(0, 8 * 60)
                )
                wait = max(2, int(rng.gauss(14, 9)))
                called_at = base + timedelta(minutes=wait)
                served_at = called_at + timedelta(minutes=rng.randint(1, 3))
                duration = max(3, int(rng.gauss(services[service_index].avg_duration_minutes, 4)))
                completed_at = served_at + timedelta(minutes=duration)
                roll = rng.random()
                if roll < 0.06:
                    status = STATUS_NO_SHOW
                    completed_at = None
                    called_at = base + timedelta(minutes=max(8, wait))
                    served_at = None
                elif roll < 0.11:
                    status = STATUS_CANCELLED
                    completed_at = base + timedelta(minutes=rng.randint(4, 18))
                    called_at = None
                    served_at = None
                else:
                    status = STATUS_COMPLETED
                counter = rng.choice(counters)
                session.add(
                    make_ticket(
                        service_index,
                        sequences[service_index],
                        base,
                        status,
                        called_at,
                        served_at,
                        completed_at,
                        counter if called_at else None,
                    )
                )
            for service_index, last in sequences.items():
                session.add(
                    TicketSequence(
                        org_id=org.id,
                        service_id=services[service_index].id,
                        service_day=day,
                        last_number=last,
                    )
                )

        # Today: a mix of completed, live waiters and a called ticket.
        day_floor = datetime(today.year, today.month, today.day, 0, 5)
        sequences = {i: 0 for i in range(len(services))}
        today_volume = 58
        for _ in range(today_volume):
            service_index = rng.choices(range(len(services)), weights=weights)[0]
            sequences[service_index] += 1
            created_at = max(day_floor, now - timedelta(minutes=rng.randint(25, 320)))
            roll = rng.random()
            if roll < 0.52:
                wait = max(3, int(rng.gauss(12, 7)))
                called_at = min(now - timedelta(minutes=2), created_at + timedelta(minutes=wait))
                served_at = called_at + timedelta(minutes=1)
                completed_at = min(
                    now, served_at + timedelta(minutes=services[service_index].avg_duration_minutes)
                )
                session.add(
                    make_ticket(
                        service_index,
                        sequences[service_index],
                        created_at,
                        STATUS_COMPLETED,
                        called_at,
                        served_at,
                        completed_at,
                        rng.choice(counters),
                        service_day=today,
                    )
                )
            elif roll < 0.62:
                session.add(
                    make_ticket(
                        service_index,
                        sequences[service_index],
                        created_at,
                        STATUS_CANCELLED,
                        None,
                        None,
                        created_at + timedelta(minutes=rng.randint(3, 15)),
                        None,
                        service_day=today,
                    )
                )
            elif roll < 0.68:
                called_at = created_at + timedelta(minutes=rng.randint(5, 20))
                session.add(
                    make_ticket(
                        service_index,
                        sequences[service_index],
                        created_at,
                        STATUS_NO_SHOW,
                        called_at,
                        None,
                        called_at + timedelta(minutes=10),
                        rng.choice(counters),
                        service_day=today,
                    )
                )
            else:
                session.add(
                    make_ticket(
                        service_index,
                        sequences[service_index],
                        created_at,
                        STATUS_WAITING,
                        None,
                        None,
                        None,
                        None,
                        service_day=today,
                    )
                )

        # Two live tickets already with staff so the display screen is populated.
        live_calls = [
            (0, STATUS_CALLED, counters[0], now - timedelta(minutes=3)),
            (4, STATUS_SERVING, counters[2], now - timedelta(minutes=6)),
        ]
        for service_index, status, counter, called_at in live_calls:
            sequences[service_index] += 1
            ticket = make_ticket(
                service_index,
                sequences[service_index],
                called_at - timedelta(minutes=11),
                status,
                called_at,
                called_at + timedelta(minutes=1) if status == STATUS_SERVING else None,
                None,
                counter,
                service_day=today,
            )
            session.add(ticket)

        # A few audit entries for the dashboard activity feed.
        for action, entity in [
            ("counter.opened", "counter"),
            ("service.updated", "service"),
            ("employee.updated", "user"),
            ("queue.settings_updated", "queue_configuration"),
        ]:
            session.add(
                AuditLog(
                    org_id=org.id,
                    actor_user_id=admin.id,
                    actor_name=admin.full_name,
                    action=action,
                    entity_type=entity,
                    entity_id=str(org.id),
                    meta=None,
                )
            )

        for service_index, last in sequences.items():
            session.add(
                TicketSequence(
                    org_id=org.id,
                    service_id=services[service_index].id,
                    service_day=today,
                    last_number=last,
                )
            )

        await session.commit()
        print("Seeded demo organization:", DEMO_SLUG)
        print("  Admin:", DEMO_ADMIN_EMAIL, "/", DEMO_ADMIN_PASSWORD)
        print("  Staff:", DEMO_STAFF_EMAIL, "/", DEMO_STAFF_PASSWORD)


async def seed_demo_if_empty() -> None:
    async with SessionLocal() as session:
        count = await session.execute(select(func.count(Organization.id)))
        if int(count.scalar_one() or 0) == 0:
            await seed()


if __name__ == "__main__":
    asyncio.run(seed())
